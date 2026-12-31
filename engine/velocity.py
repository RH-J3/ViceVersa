# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import hashlib
import io
import json
import os
import re
import shutil
import tempfile
import time
import urllib.error
import urllib.request
import zipfile

try:
    import winpath
    _long = winpath.long_path
except Exception:
    def _long(p):
        return p

DEFAULT_BASE_URL = 'https://api.vty.dev'
ENV_FLAG = 'SAVEGARAGE_CRYPT'
ENV_VALUE = 'velocity'
ENV_URL = 'SAVEGARAGE_VELOCITY_URL'
ENV_FAILOVER = 'SAVEGARAGE_VELOCITY'
_OFF = ('off', '0', 'false', 'no', 'disable', 'disabled')

_NAME_BAD = re.compile(r'[^A-Za-z0-9._-]')
_ACCOUNT_RE = re.compile(r'\A[0-9a-fA-F]{16}\Z')

RESULT_MAX_ENTRIES = 4096
RESULT_MAX_UNPACKED = 1 << 30
MAX_RESPONSE = 512 << 20
MAX_ERROR_BODY = 64 << 10

POLL_EVERY = 1.0
POLL_TIMEOUT = 600.0
HTTP_TIMEOUT = 120.0

class VelocityError(Exception):
    pass

class VelocityRateLimited(VelocityError):
    pass

class VelocityAuthError(VelocityError):
    pass

class VelocityBadRequest(VelocityError):
    pass

class VelocityJobFailed(VelocityError):
    pass

class VelocityTimeout(VelocityError):
    pass

def enabled(env=None):
    env = os.environ if env is None else env
    return (env.get(ENV_FLAG, '') or '').strip().lower() == ENV_VALUE

def failover_on(env=None):
    env = os.environ if env is None else env
    return (env.get(ENV_FAILOVER, '') or '').strip().lower() not in _OFF

def base_url(env=None):
    env = os.environ if env is None else env
    return (env.get(ENV_URL, '') or '').strip().rstrip('/') or DEFAULT_BASE_URL

def from_env(env=None, **kw):
    return VelocityCrypt(base_url=base_url(env), **kw)

def _safe_name(name):
    base = os.path.basename(str(name or '')).strip() or 'save'
    base = _NAME_BAD.sub('_', base)
    return base[-60:] if len(base) > 60 else base

def _account(account_id_hex):
    a = str(account_id_hex or '').strip()
    if not _ACCOUNT_RE.fullmatch(a):
        raise VelocityBadRequest('account_id must be 16 hex characters, got %r' % account_id_hex)
    return a.lower()

class _NoRedirect(urllib.request.HTTPRedirectHandler):

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def _read_capped(stream, cap):
    buf = bytearray()
    while len(buf) <= cap:
        chunk = stream.read(cap + 1 - len(buf))
        if not chunk:
            return bytes(buf)
        buf += chunk
    raise VelocityError('the Velocity API sent more than %d bytes' % cap)

class VelocityCrypt:

    SERVICE = 'the Velocity service'
    STOPPABLE = True

    def __init__(self, base_url=DEFAULT_BASE_URL, *, version=None, opener=None, poll_every=POLL_EVERY,
                 poll_timeout=POLL_TIMEOUT, http_timeout=HTTP_TIMEOUT, on_note=None):
        self.base_url = base_url.rstrip('/')
        self.user_agent = 'SaveGarage-Velocity/%s' % (version or 'test')
        self._opener = opener or urllib.request.build_opener(_NoRedirect)
        self.poll_every = poll_every
        self.poll_timeout = poll_timeout
        self.http_timeout = http_timeout
        self._on_note = on_note
        self.first = None
        self.fallback = None
        self.failovers = {'decrypt': 0, 'encrypt': 0, 'resign': 0}

    def _http(self, method, path, *, token=None, headers=None, data=None):
        req = urllib.request.Request(self.base_url + path, data=data, method=method)
        req.add_header('User-Agent', self.user_agent)
        if token is not None:
            req.add_header('Authorization', 'Bearer ' + token)
        for k, v in (headers or {}).items():
            req.add_header(k, v)
        try:
            resp = self._opener.open(req, timeout=self.http_timeout)
            return resp.getcode(), _read_capped(resp, MAX_RESPONSE), dict(resp.headers)
        except urllib.error.HTTPError as e:
            return e.code, _read_capped(e, MAX_ERROR_BODY), dict(e.headers or {})
        except urllib.error.URLError as e:
            raise VelocityError('could not reach the Velocity API at %s: %s' % (self.base_url, e.reason))
        except OSError as e:
            raise VelocityError('could not reach the Velocity API at %s: %s' % (self.base_url, e))

    @staticmethod
    def _error_text(body):
        try:
            j = json.loads(body.decode('utf-8'))
            m = j.get('error')
            if isinstance(m, dict):
                return str(m.get('message') or m)
            return str(m or j)
        except (ValueError, UnicodeDecodeError, AttributeError):
            return (body[:200].decode('utf-8', 'replace') if body else '') or 'no detail'

    def _check(self, status, body):
        if status == 200:
            return
        msg = self._error_text(body)
        if status == 429:
            raise VelocityRateLimited('Velocity is rate limiting requests (HTTP 429): %s' % msg)
        if status == 401:
            raise VelocityAuthError('Velocity refused the job token (HTTP 401): %s' % msg)
        if status == 400:
            raise VelocityBadRequest('Velocity rejected the request (HTTP 400): %s' % msg)
        raise VelocityError('Velocity returned HTTP %d: %s' % (status, msg))

    def _json(self, method, path, *, token=None, headers=None, data=None):
        status, body, _ = self._http(method, path, token=token, headers=headers, data=data)
        self._check(status, body)
        try:
            return json.loads(body.decode('utf-8'))
        except (ValueError, UnicodeDecodeError):
            raise VelocityError('Velocity sent a reply that is not JSON to %s' % path)

    def _submit(self, operation, options=None):
        payload = {'platform': 'ps5', 'operation': operation,
                   'inputs': [{'id': 'save', 'artifact_id': 'pending'}]}
        if options:
            payload['options'] = options
        data = json.dumps(payload, separators=(',', ':')).encode('utf-8')
        j = self._json('POST', '/v1/jobs', headers={'Content-Type': 'application/json'}, data=data)
        job_id, token = j.get('job_id'), j.get('read_token')
        if not job_id or not token:
            raise VelocityError('Velocity accepted the %s job but gave no job_id or read_token' % operation)
        return job_id, token

    def _attach(self, job_id, token, name, raw):
        headers = {'Content-Type': 'application/octet-stream',
                   'X-Velocity-Job': job_id,
                   'X-Velocity-Name': _safe_name(name),
                   'X-Velocity-Sha256': hashlib.sha256(raw).hexdigest()}
        return self._json('POST', '/v1/artifacts', token=token, headers=headers, data=raw)

    def _poll(self, job_id, token, operation, on_status=None, stop=None):
        deadline = time.monotonic() + self.poll_timeout
        last = None
        while True:
            if stop is not None and getattr(stop, 'is_set', lambda: False)():
                self._cancel(job_id, token)
                raise VelocityError('the Velocity %s job was cancelled' % operation)
            try:
                j = self._json('GET', '/v1/jobs/%s/result' % job_id, token=token)
            except VelocityRateLimited:
                if time.monotonic() > deadline:
                    raise
                time.sleep(self.poll_every)
                continue
            state = j.get('state')
            if state != last:
                self._note(on_status, 'Velocity %s job %s: %s' % (operation, job_id, state))
                last = state
            if state == 'completed':
                return j
            if state == 'failed':
                raise VelocityJobFailed('the Velocity %s worker failed: %s'
                                        % (operation, self._result_error(j)))
            if state == 'cancelled':
                raise VelocityJobFailed('the Velocity %s job was cancelled' % operation)
            if state not in ('holding', 'queued', 'claimed'):
                raise VelocityError('the Velocity %s job is in an unexpected state %r' % (operation, state))
            if time.monotonic() > deadline:
                raise VelocityTimeout('the Velocity %s job did not finish in %d s (last state: %s)'
                                      % (operation, self.poll_timeout, state))
            time.sleep(self.poll_every)

    @staticmethod
    def _result_error(j):
        r = j.get('result')
        if isinstance(r, dict):
            return str(r.get('error') or r.get('message') or r)
        return str(r) if r else 'no detail'

    def _cancel(self, job_id, token):
        try:
            self._http('POST', '/v1/jobs/%s/cancel' % job_id, token=token, data=b'')
        except VelocityError:
            pass

    def _download(self, job_id, token, output):
        status, body, _ = self._http('GET', '/v1/jobs/%s/outputs/%s' % (job_id, output), token=token)
        self._check(status, body)
        return body

    def _note(self, on_status, text):
        for fn in (on_status, self._on_note):
            if fn is not None:
                try:
                    fn(text)
                except Exception:
                    pass

    def decrypt(self, image_path, out_dir, on_status=None, *, stop=None, on_progress=None, on_trouble=None,
                hold_left=None, check=None, **_ignored):
        raw = _read(image_path)
        self._note(on_status, 'Velocity test path: submitting the decrypt job')
        job_id, token = self._submit('decrypt')
        self._attach(job_id, token, os.path.basename(str(image_path)), raw)
        self._poll(job_id, token, 'decrypt', on_status, stop)
        z = self._download(job_id, token, 'save-tree')
        top = self._extract_tree(z, out_dir, image_path)
        if check is not None:
            check(top)
        return top

    def encrypt(self, workspace_zip, account_id_hex, out_path, on_status=None, *, stop=None, on_progress=None,
                on_trouble=None, hold_left=None, check=None, **_ignored):
        account = _account(account_id_hex)
        stored = self._stored_zip(workspace_zip)
        self._note(on_status, 'Velocity test path: submitting the encrypt job (account %s)' % account)
        job_id, token = self._submit('encrypt', options={'account_id': account})
        self._attach(job_id, token, 'workspace.zip', stored)
        self._poll(job_id, token, 'encrypt', on_status, stop)
        img = self._download(job_id, token, 'save-image')
        if len(img) < 0x1000 or img[:2] == b'PK':
            raise VelocityError('Velocity encrypt output is not a save image (%d bytes)' % len(img))
        _write(out_path, img)
        if check is not None:
            check(out_path)
        return out_path

    def resign(self, image_path, account_id_hex, out_path, on_status=None, *, stop=None, on_progress=None,
               on_trouble=None, hold_left=None, check=None, **_ignored):
        account = _account(account_id_hex)
        raw = _read(image_path)
        self._note(on_status, 'Velocity test path: submitting the resign job (account %s)' % account)
        job_id, token = self._submit('resign', options={'account_id': account, 'output_image': 'true'})
        self._attach(job_id, token, os.path.basename(str(image_path)), raw)
        self._poll(job_id, token, 'resign', on_status, stop)
        img = self._download(job_id, token, 'save-image')
        if len(img) < 0x1000 or img[:2] == b'PK':
            raise VelocityError('Velocity resign output is not a save image (%d bytes)' % len(img))
        _write(out_path, img)
        if check is not None:
            check(out_path)
        return out_path

    def _extract_tree(self, data, out_dir, image_path):
        os.makedirs(_long(str(out_dir)), exist_ok=True)
        folder = _folder_name(image_path)
        dest = os.path.join(str(out_dir), folder)
        tmp = tempfile.mkdtemp(prefix='.velocity-', dir=str(out_dir))
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as zf:
                infos = zf.infolist()
                if not infos:
                    raise VelocityError('the Velocity decrypt result is empty')
                if len(infos) > RESULT_MAX_ENTRIES or sum(i.file_size for i in infos) > RESULT_MAX_UNPACKED:
                    raise VelocityError('the Velocity decrypt result is too big')
                for i in infos:
                    n = i.filename.replace('\\', '/')
                    if n.startswith('/') or '..' in n.split('/') or ':' in n:
                        raise VelocityError('the Velocity decrypt result has an unsafe path: %r' % i.filename)
                zf.extractall(_long(tmp))
        except zipfile.BadZipFile:
            shutil.rmtree(tmp, ignore_errors=True)
            raise VelocityError('the Velocity decrypt result is not a ZIP') from None
        except Exception:
            shutil.rmtree(tmp, ignore_errors=True)
            raise
        try:
            src = _tree_root(tmp)
            if os.path.isdir(_long(dest)):
                shutil.rmtree(_long(dest))
            os.makedirs(_long(dest), exist_ok=True)
            for name in os.listdir(src):
                shutil.move(os.path.join(src, name), os.path.join(dest, name))
            _ensure_chives_json(dest)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
        return dest

    @staticmethod
    def _stored_zip(src_zip):
        buf = io.BytesIO()
        with zipfile.ZipFile(src_zip) as zin, zipfile.ZipFile(buf, 'w', zipfile.ZIP_STORED) as zout:
            prefix = _shared_folder(zin.namelist())
            wrote_chives = False
            vty_bytes = None
            for info in zin.infolist():
                name = info.filename.replace('\\', '/')
                if prefix:
                    if name == prefix or name == prefix + '/':
                        continue
                    if not name.startswith(prefix + '/'):
                        raise VelocityError('the encrypt zip has a file outside %s: %r' % (prefix, info.filename))
                    name = name[len(prefix) + 1:]
                if not name or name.endswith('/'):
                    continue
                data = zin.read(info)
                if name == 'vty.json':
                    vty_bytes = data
                if name == 'chives.json':
                    wrote_chives = True
                zi = zipfile.ZipInfo(name, date_time=info.date_time)
                zi.compress_type = zipfile.ZIP_STORED
                zi.external_attr = info.external_attr
                zout.writestr(zi, data)
            if vty_bytes is not None and not wrote_chives:
                zi = zipfile.ZipInfo('chives.json')
                zi.compress_type = zipfile.ZIP_STORED
                zout.writestr(zi, vty_bytes)
        return buf.getvalue()

def _folder_name(image_path):
    base = os.path.basename(str(image_path or '')).strip() or 'save'
    base = _NAME_BAD.sub('_', base)
    return 'save' if base in ('.', '..') else base

def _tree_root(extracted):
    names = [n for n in os.listdir(extracted) if n not in ('.', '..')]
    if len(names) == 1:
        only = os.path.join(extracted, names[0])
        if os.path.isdir(only):
            return only
    return extracted

def _ensure_chives_json(folder):
    chives = os.path.join(folder, 'chives.json')
    vty = os.path.join(folder, 'vty.json')
    if not os.path.isfile(chives) and os.path.isfile(vty):
        shutil.copyfile(vty, chives)

def _shared_folder(names):
    tops = set()
    nested = False
    for raw in names:
        name = str(raw or '').replace('\\', '/').strip('/')
        if not name:
            continue
        tops.add(name.split('/')[0])
        if '/' in name:
            nested = True
    if nested and len(tops) == 1:
        return next(iter(tops))
    return None

def _read(path):
    with open(_long(str(path)), 'rb') as f:
        return f.read()

def _write(path, data):
    with open(_long(str(path)), 'wb') as f:
        f.write(data)
