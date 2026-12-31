# Save Garage - Copyright (C) 2026 CoreyLyu76 (gta6-save-editor) and NotHGM - GNU GPL v3; NotHGM's parts also carry
# the additional terms in NOTICE. See LICENSE.
# The sign-in is adapted from GarlicTransfer by earthonion (https://github.com/earthonion/GarlicTransfer, GPL-3.0).
import email.utils, errno, ipaddress, json, math, select, subprocess, sys, tempfile, time, urllib.request, urllib.parse, shutil, os, re, socket, threading, unicodedata, uuid, zipfile
from datetime import datetime, timezone
from pathlib import Path
import curlshim
import winpath
subprocess = curlshim.subprocess_for_curl()

DEFAULT_SERVER = 'https://garlicsaves.com'
DEV_KEY_ENV = 'SAVEGARAGE_DEV_WORKER_KEY'
PROJECT_URL = 'https://github.com/NotHGM/save-garage'
USER_AGENT = 'SaveGarage (+%s)' % PROJECT_URL
NOWIN = 0x08000000 if os.name == 'nt' else 0
RATE_WINDOW = 60
INSTALL_HEADER = 'X-Installation-Id'
CLIENT_HEADER = 'X-Client'

DEVICE_NAME = 'Save Garage'
SIGNIN_LIMIT = 600
SIGNIN_EVERY = 3
SIGNIN_SLOWER = 5
SIGNIN_MISSES = 3
SIGNIN_RETRY_MAX = 60
CODE_PATH = '/api/v1/device/code'
ACCOUNT_PATH = '/api/v1/account'
TOKEN_RE = re.compile(r'[!#-\[\]-~]{16,512}')
DEVICE_CODE_RE = re.compile(r'[!#-\[\]-~]{1,512}')
USER_CODE_RE = re.compile(r'[A-Za-z0-9](?:[A-Za-z0-9 -]{0,30}[A-Za-z0-9])?')
INSTALL_RE = re.compile(r'[A-Za-z0-9][A-Za-z0-9._:-]{0,127}')
PENDING = {'authorization_pending', 'pending'}
SLOW_DOWN = {'slow_down'}
EXPIRED = {'expired_token', 'expired', 'token_expired', 'code_expired', 'expired_code'}
DENIED = {'access_denied', 'denied', 'authorization_denied', 'rejected', 'declined'}

def valid_key(v):
    return isinstance(v, str) and TOKEN_RE.fullmatch(v) is not None

def user_agent(version):
    v = str(version or '')
    return 'SaveGarage/%s (+%s)' % (v, PROJECT_URL) if re.fullmatch(r'[0-9A-Za-z.+-]{1,32}', v) else USER_AGENT

_PROXY_BAD = re.compile(r'[\s\x00-\x1f\x7f]')

def clean_proxy(v):
    s = str(v or '').strip()
    if not s or _PROXY_BAD.search(s):
        return ''
    scheme, sep, rest = s.partition('://')
    if not sep:
        scheme, rest = '', s
    elif scheme.lower() not in PROXY_SCHEMES:
        return ''
    user, at, where = rest.rpartition('@')
    host, slash, path = where.partition('/')
    if not host or host[0] == ':':
        return ''
    if host.startswith('['):
        end = host.find(']')
        if end < 2 or host[end + 1:] and not host[end + 1:].startswith(':'):
            return ''
        port = host[end + 2:] if host[end + 1:] else None
    else:
        port = host.split(':', 1)[1] if ':' in host else None
        if '[' in host or ']' in host:
            return ''
    if port is not None and not (port.isdigit() and 0 < int(port) < 65536):
        return ''
    if at:
        user = _USERINFO_ESC.sub(lambda m: urllib.parse.quote(m.group(0), safe=''), user)
    return (scheme + '://' if sep else '') + user + at + host + slash + path

PROXY_SCHEMES = ('http', 'https', 'socks', 'socks4', 'socks4a', 'socks5', 'socks5h')
_USERINFO_ESC = re.compile(r'[@#/?\[\]]|%(?![0-9A-Fa-f]{2})')
PROXY_VARS = ('http_proxy', 'https_proxy', 'HTTPS_PROXY', 'all_proxy', 'ALL_PROXY')

def proxy_env_problems(env=None):
    env = os.environ if env is None else env
    out = {}
    for n in PROXY_VARS:
        if n in env and env[n]:
            v = clean_proxy(env[n])
            if v != env[n]:
                out[n] = v
    return out

def curl_env():
    bad = proxy_env_problems()
    if not bad and not (sys.platform.startswith('linux') and getattr(sys, 'frozen', False)):
        return None
    e = dict(os.environ)
    if sys.platform.startswith('linux') and getattr(sys, 'frozen', False):
        orig = e.get('LD_LIBRARY_PATH_ORIG')
        if orig:
            e['LD_LIBRARY_PATH'] = orig
        else:
            e.pop('LD_LIBRARY_PATH', None)
    for n, v in bad.items():
        if v:
            e[n] = v
        else:
            e.pop(n, None)
    return e

REVOKE_FLAG = '--ssl-revoke-best-effort'
REVOKE_SINCE = (7, 70)
_REVOKE = {}
_REVOKE_LOCK = threading.Lock()
_REVOKE_FAIL = re.compile(r'CRYPT_E_NO_REVOCATION_CHECK|CRYPT_E_REVOCATION_OFFLINE|0x8009201[23]', re.I)

def schannel():
    return os.name == 'nt'

def _takes_revoke_flag(curl):
    try:
        r = subprocess.run([curl, '--version'], stdin=subprocess.DEVNULL, capture_output=True, timeout=10, env=curl_env(),
                           creationflags=NOWIN)
    except (subprocess.SubprocessError, OSError):
        return False
    m = re.match(rb'\s*curl ([0-9]+)\.([0-9]+)', r.stdout or b'')
    return bool(m) and (int(m.group(1)), int(m.group(2))) >= REVOKE_SINCE

def revoke_args(curl):
    if not schannel():
        return []
    with _REVOKE_LOCK:
        ok = _REVOKE.get(curl)
        if ok is None:
            ok = _REVOKE[curl] = _takes_revoke_flag(curl)
    return [REVOKE_FLAG] if ok else []

def revocation_failure(exit, text):
    return exit == 35 and _REVOKE_FAIL.search(str(text or '')) is not None

def revocation_error(e):
    return isinstance(e, NetworkError) and revocation_failure(e.exit, e.stderr)

ANSWER_ARGS = ('-D', '-')
HEAD = re.compile(rb'HTTP/[^\r\n]*\r?\n(?:[^\r\n]+\r?\n)*\r?\n')
_STATUS = re.compile(rb'HTTP/[0-9.]+[ \t]+([1-5][0-9][0-9])(?![0-9])')

def parse_response(out):
    status, headers, m = 0, {}, HEAD.match(out)
    while m:
        lines = m.group(0).splitlines()
        s = _STATUS.match(lines[0])
        status, headers = (int(s.group(1)) if s else 0), {}
        for line in lines[1:]:
            name, colon, value = line.partition(b':')
            if colon:
                headers[name.strip().lower().decode('latin-1')] = value.strip().decode('latin-1')
        out = out[m.end():]
        m = HEAD.match(out)
    return status, headers, out

EXIT43_USED = 'curl exit 43 after a complete response, used'
_NOTES, _NOTES_LOCK = [], threading.Lock()

def note_http(what):
    with _NOTES_LOCK:
        if what not in _NOTES:
            _NOTES.append(what)

def http_notes():
    with _NOTES_LOCK:
        return list(_NOTES)

def complete_response(out, body_file=None):
    status, headers, body = parse_response(out)
    if not 200 <= status <= 599 or not HEAD.search(out):
        return False
    if body_file is not None:
        if os.path.normcase(str(body_file)) == os.path.normcase(os.devnull):
            return True
        try:
            with open(body_file, 'rb') as f:
                body = f.read()
        except OSError:
            return False
    length = headers.get('content-length', '').strip()
    if length:
        return length.isdigit() and int(length) == len(body)
    if not body:
        return status in (204, 304)
    try:
        json.loads(body)
    except ValueError:
        return False
    return True

def curl_exit(returncode, out, cmd=(), cwd=None):
    if returncode != 43:
        return returncode
    cmd = [str(a) for a in cmd]
    where = [i for i, a in enumerate(cmd[:-1]) if a in ('-o', '--output')]
    body_file = cmd[where[-1] + 1] if where else '-'
    body_file = None if body_file == '-' else os.path.join(cwd, body_file) if cwd else body_file
    if complete_response(out, body_file):
        note_http(EXIT43_USED)
        return 0
    return returncode

CUT_EXITS = (16, 55, 56, 92)
CUT_USED = 'curl exit %d after GarlicSaves answered HTTP %d before taking the whole request, used'

def cut_answer(returncode, out):
    if returncode not in CUT_EXITS or not HEAD.search(out or b''):
        return None
    status = parse_response(out)[0]
    return status if status == 429 or 500 <= status <= 599 else None

_IPV4 = re.compile(r'(?<![\w.])(?:[0-9]{1,3}\.){3}[0-9]{1,3}(?![\w.])')
_IPV6 = re.compile(r'(?<![\w:])(?=[0-9A-Fa-f:]*[0-9A-Fa-f])(?:[0-9A-Fa-f]{0,4}:){2,7}[0-9A-Fa-f]{0,4}(?:%[\w.-]+)?(?![\w:])')
_HOST = re.compile(r'(?<![\w./-])(?:(?<!\\)|(?<=\\\\)|(?<=\\UNC\\)|(?<=\\unc\\))((?:[A-Za-z0-9-]+\.)+[A-Za-z][A-Za-z0-9-]*[A-Za-z])(?![\w-])')
_USERINFO = re.compile(r'(://)[^/\s@]*@')

def scrub_net(text, secrets=()):
    s = str(text)
    for t in secrets:
        if t:
            s = s.replace(t, '<token>')
    s = _USERINFO.sub(r'\1<user>@', s)
    home = os.path.expanduser('~')
    if len(home) > 3:
        s = s.replace(home, '~')
    s = _IPV4.sub('<address>', s)
    s = _IPV6.sub('<address>', s)
    s = _HOST.sub(lambda m: m.group(1) if re.fullmatch(r'(?:[\w-]+\.)*garlicsaves\.com', m.group(1), re.I) else '<host>', s)
    return s

def clean_username(v):
    if not isinstance(v, str):
        return ''
    return ''.join(c for c in v if c == ' ' or unicodedata.category(c)[0] not in 'CZ').strip()[:64]

def web_link(v):
    if not isinstance(v, str) or not 0 < len(v) <= 2048 or any(not 0x21 <= ord(c) <= 0x7e for c in v) or '\\' in v:
        return False
    try:
        u = urllib.parse.urlsplit(v)
        host = u.hostname
    except ValueError:
        return False
    return u.scheme.lower() in ('http', 'https') and bool(host) and '@' not in u.netloc

class GarlicError(Exception):
    pass

class ClockRefused(GarlicError):
    pass

_CLOCK = {'at': None, 'error': None}
_CLOCK_LOCK = threading.Lock()

def note_clock(error):
    with _CLOCK_LOCK:
        _CLOCK['at'], _CLOCK['error'] = time.monotonic(), error
    return error

def clock_refused_since(t0):
    with _CLOCK_LOCK:
        return _CLOCK['error'] if _CLOCK['at'] is not None and _CLOCK['at'] >= t0 else None

class NotSignedIn(GarlicError):

    def __init__(self):
        super().__init__('not signed in to GarlicSaves')

class SignInError(GarlicError):

    def __init__(self, code, status=None, detail=None, wait=None):
        self.code, self.status, self.detail, self.wait = code, status, detail, wait
        super().__init__('GarlicSaves sign-in: %s%s' % (code, ' (HTTP %d)' % status if status is not None else ''))

class GarlicRefused(GarlicError):
    reason = what = None

    def __init__(self, status, retry_after=None):
        self.status, self.retry_after = status, retry_after
        wait = ', retry after %d s' % retry_after if retry_after is not None else ''
        super().__init__('GarlicSaves %s (HTTP %d%s)' % (self.what, status, wait))

class RateLimited(GarlicRefused):
    reason, what = 'rate_limited', 'is limiting requests'

    def __init__(self, status, retry_after=None, word=None):
        super().__init__(status, retry_after)
        self.word = word
        if word:
            self.args = ('%s: %s' % (self.args[0], word),)

class KeyDisabled(GarlicRefused):
    reason, what = 'key_disabled', 'turned the request down for this worker key'

class BadRequest(GarlicRefused):
    reason, what = 'bad_request', 'called the request invalid'

    def __init__(self, status, word=None):
        super().__init__(status)
        self.word = word
        if word:
            self.args = ('%s: %s' % (self.args[0], word),)

class Unavailable(GarlicError):

    def __init__(self, status):
        self.status = status
        super().__init__('GarlicSaves is unavailable (HTTP %d)' % status)

class FrontDown(Unavailable):

    def __init__(self, status, seconds=None):
        self.status, self.seconds = status, seconds
        minutes = round(seconds / 60) if seconds is not None and seconds >= 60 else 0
        GarlicError.__init__(self, "Save Garage's backup service couldn't be reached (HTTP %d from the web server)%s"
                             % (status, ' for %d minute%s' % (minutes, '' if minutes == 1 else 's') if minutes else ''))

FRONT_SAID = re.compile(r"(?:backup service|Save Garage pool) couldn't be reached \(HTTP (\d{3}) from the web server\)")

HEALTH_DOWN = frozenset(('offline', 'down', 'maintenance', 'outage', 'unavailable'))

def stats_health(body):
    try:
        d = json.loads((body or b'{}').decode('utf-8', 'replace'))
    except ValueError:
        return True
    if not isinstance(d, dict):
        return True
    h = d.get('health')
    if isinstance(h, str) and h.strip():
        h = h.strip().lower()
        if h == 'online':
            return True
        if h in HEALTH_DOWN:
            return False
    w = d.get('workers_online')
    return w > 0 if isinstance(w, (int, float)) and not isinstance(w, bool) else True

class Challenged(Unavailable):

    def __init__(self, status):
        GarlicError.__init__(self, "GarlicSaves' Cloudflare protection is blocking apps right now (HTTP %d browser check)" % status)
        self.status = status

class UploadFailed(Unavailable):

    def __init__(self, status, what=None):
        GarlicError.__init__(self, "GarlicSaves' upload didn't take the save (%s)" % (what or 'HTTP %d' % status))
        self.status = status

class UploadConflict(UploadFailed):
    pass

REACH_PATH = '/api/v1/stats'

def _challenge(status, headers):
    h = headers or {}
    if str(h.get('cf-mitigated', '')).lower().strip() == 'challenge':
        return True
    return status == 403 and 'text/html' in str(h.get('content-type', '')).lower()

class JobFailed(GarlicError):
    pass

class JobTimedOut(GarlicError):
    pass

RESULT_MAX_ENTRIES = 4096
RESULT_MAX_UNPACKED = 1 << 30

class BadResult(GarlicError):
    pass

class ResultRefused(BadResult):

    def __init__(self, service, error):
        super().__init__('%s: its result was refused (%s)' % (service, type(error).__name__))
        self.service, self.error = service, error

class QueueWaitOver(JobTimedOut):

    def __init__(self, seconds):
        self.seconds = seconds
        super().__init__("waited %d min in GarlicSaves' queue, the most Save Garage is set to wait" % max(1, round(seconds / 60)))

class QueueBusy(GarlicError):
    pass

class FreeWait(QueueBusy):
    pass

class FreeWaitOver(QueueWaitOver):

    def __init__(self, seconds, why='closed'):
        QueueWaitOver.__init__(self, seconds)
        what = "GarlicSaves' free queue to reopen" if why == 'closed' else "GarlicSaves' limit to pass"
        GarlicError.__init__(self, "waited %d min for %s and for Save Garage's backup service, which stayed busy, the most "
                                   "Save Garage is set to wait" % (max(1, round(seconds / 60)), what))
        self.why = why

class ResultPending(GarlicError):

    def __init__(self, job_id, cause):
        super().__init__("GarlicSaves finished job %s, but its result didn't come through (%s)" % (job_text(job_id), cause))
        self.job_id, self.cause, self.garlic_job = job_id, cause, job_id

class JobGone(GarlicError):
    pass

def _rate_text(per_second):
    return '%g KB/s' % round(per_second / 1024, 1) if per_second >= 1024 else '%d bytes/s' % per_second

def _span_text(seconds):
    return '%g min' % round(seconds / 60, 1) if seconds >= 120 else '%g s' % round(seconds)

def job_text(job_id):
    return re.sub(r'[^A-Za-z0-9._-]', '', str(job_id or ''))[:64] or '?'

def _short_error(e):
    if isinstance(e, Unavailable):
        return 'HTTP %d' % e.status
    if isinstance(e, NetworkError) and e.exit is not None:
        return 'curl %d' % e.exit
    return str(e)[:80]

def _fingerprint(path, members=False):
    import hashlib
    h = hashlib.sha256()
    try:
        p = winpath.long_path(os.fspath(path))
        st = os.stat(p)
        seen = (os.path.abspath(p), st.st_size, st.st_mtime_ns, members)
        with _FP_LOCK:
            if seen in _FP_SEEN:
                return _FP_SEEN[seen]
        if members and zipfile.is_zipfile(p):
            with zipfile.ZipFile(p) as zf:
                for i in sorted(zf.infolist(), key=lambda i: i.filename):
                    h.update(('%s\0%d\0%08x\n' % (i.filename, i.file_size, i.CRC)).encode('utf-8', 'replace'))
        else:
            with open(p, 'rb') as f:
                for part in iter(lambda: f.read(1 << 20), b''):
                    h.update(part)
    except (OSError, ValueError, zipfile.BadZipFile, TypeError):
        return None
    with _FP_LOCK:
        if len(_FP_SEEN) >= 64:
            _FP_SEEN.clear()
        _FP_SEEN[seen] = h.hexdigest()
    return h.hexdigest()

_RESULT_NOTES = threading.local()
_FP_SEEN = {}
_FP_LOCK = threading.Lock()

class Cancelled(Exception):
    pass

class NetworkError(GarlicError):

    def __init__(self, text, exit=None, stderr=''):
        super().__init__(text)
        self.exit, self.stderr = exit, stderr

class Redirected(NetworkError):

    def __init__(self, status, where):
        self.status, self.where = status, where
        said = 'redirected (HTTP %d) to %s, not followed' % (status, where)
        super().__init__('network: something on this network ' + said, None, said)

def redirected(status):
    return 300 <= status <= 399 and status != 304

_PLAIN_HOST = re.compile(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*')

def redirect_target(location):
    loc = str(location or '').strip()
    if not loc:
        return 'no Location header'
    if '://' not in loc and not loc.startswith('//'):
        return 'the same host'
    try:
        host = urllib.parse.urlsplit(loc).hostname
    except ValueError:
        return '<host>'
    if not host:
        return '<host>'
    host = host.rstrip('.').lower()
    try:
        ip = ipaddress.ip_address(host.split('%', 1)[0])
    except ValueError:
        ip = None
    if ip is not None:
        return '<address> (local network)' if ip.is_private or ip.is_link_local or ip.is_loopback else '<address>'
    return host if len(host) <= 253 and _PLAIN_HOST.fullmatch(host) else '<host>'

class LocalFileError(FileNotFoundError):

    def __init__(self, exit, path, stderr=''):
        what = 'write' if exit == 23 else 'read'
        super().__init__(errno.ENOENT, "curl couldn't %s a file on this computer (curl exit %d)" % (what, exit), path)
        self.exit, self.stderr, self.writing = exit, stderr, exit == 23

LOCAL_FILE_EXITS = (23, 26)
CURL_RELATIVE = os.name == 'nt' and not curlshim.wanted()
CWD_MAX = 258

def curl_file(path, cwd=None):
    path = os.fspath(path)
    if not CURL_RELATIVE:
        return path, None
    full = os.path.abspath(winpath.strip(path))
    folder = cwd or os.path.dirname(full)
    try:
        name = os.path.relpath(full, folder)
    except ValueError:
        return path, None
    if not folder or name in ('', '.') or len(folder) > CWD_MAX or not all(32 < ord(c) < 127 for c in name) \
            or any(c in name for c in ';,"'):
        return path, None
    return name, folder

DOWN_TRIES = 4

def retry_after(value, dates=False, now=None):
    v = (value or '').strip()
    if re.fullmatch(r'[0-9]{1,7}', v):
        return int(v)
    if not dates or not v or len(v) > 64:
        return None
    try:
        t = email.utils.parsedate_to_datetime(v)
    except (TypeError, ValueError, IndexError, OverflowError):
        return None
    if t is None:
        return None
    if t.tzinfo is None:
        t = t.replace(tzinfo=timezone.utc)
    return max(0, math.ceil(t.timestamp() - (time.time() if now is None else now)))

class Backoff:

    def __init__(self, base, cap, jitter=0.25, rand=None):
        import random
        self.base, self.cap, self.jitter = float(base), float(max(base, cap)), max(0.0, float(jitter))
        self.rand = rand or random.random
        self.n = 0

    def nominal(self):
        return min(self.cap, self.base * 2 ** min(self.n, 32))

    def next(self):
        gap = self.nominal()
        self.n += 1
        return gap * (1 + self.jitter * min(1.0, max(0.0, float(self.rand()))))

    def reset(self):
        self.n = 0

def _json_object(body):
    try:
        return isinstance(json.loads(body), dict)
    except ValueError:
        return False

def limit_word(body):
    try:
        ans = json.loads(body)
    except ValueError:
        return None
    for k in ('code', 'error'):
        v = ans.get(k) if isinstance(ans, dict) else None
        if isinstance(v, str) and re.fullmatch(r"[A-Za-z][A-Za-z _,.'-]{2,79}", v.strip()):
            return v.strip()
    return None

def _word(ans):
    for k in ('error', 'status'):
        v = ans.get(k) if isinstance(ans, dict) else None
        if isinstance(v, str) and v.strip():
            return v.strip().lower()[:64]
    return ''

def _seconds(ans, key, low, high, default):
    v = ans.get(key)
    if v is None:
        return float(default)
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v or not low <= v <= high:
        return None
    return float(v)

def _credentials(ans, status):
    key, inst = ans.get('worker_key'), ans.get('installation_id')
    if isinstance(inst, int) and not isinstance(inst, bool) and inst >= 0:
        inst = str(inst)
    if not valid_key(key) or not isinstance(inst, str) or not INSTALL_RE.fullmatch(inst):
        raise SignInError('bad_answer', status)
    return {'worker_key': key, 'installation_id': inst, 'username': clean_username(ans.get('username')),
            'priority': account_priority(ans), 'until': account_until(ans)}

ACCOUNT_FIELDS = ('username', 'supporter', 'supporter_until', 'subscription_type', 'auto_renew', 'next_renewal')
ACCOUNT_NESTS = ('account', 'user', 'data')
_YES, _NO = ('true', 'yes', '1'), ('false', 'no', '0')
_BAD = object()
_ISO_RE = re.compile(r'(\d{4})-(\d{2})-(\d{2})(?:[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?)?\s*'
                     r'([Zz]|[+-]\d{2}(?::?\d{2})?|UTC|GMT)?')

def _account_flag(v):
    if v is None:
        return None
    if isinstance(v, bool):
        return v
    if isinstance(v, int) and v in (0, 1):
        return bool(v)
    if isinstance(v, str) and len(v) <= 8:
        w = v.strip().lower()
        if w in _YES or w in _NO:
            return w in _YES
    return _BAD

def _account_time(v):
    if v is None:
        return None
    if isinstance(v, bool):
        return _BAD
    if isinstance(v, str):
        v = v.strip()
        if not v:
            return None
        if len(v) > 64:
            return _BAD
        if re.fullmatch(r'\d{9,13}(\.\d+)?', v):
            v = float(v)
    if isinstance(v, (int, float)):
        if v != v or not 1e8 < v < 1e14:
            return _BAD
        return v / 1000.0 if v >= 1e11 else float(v)
    if not isinstance(v, str):
        return _BAD
    m = _ISO_RE.fullmatch(v)
    if m:
        y, mo, d, h, mi, sec, frac, zone = m.groups()
        try:
            t = datetime(int(y), int(mo), int(d), int(h or 0), int(mi or 0), int(sec or 0),
                         int((frac or '0')[:6].ljust(6, '0')), tzinfo=timezone.utc)
        except ValueError:
            return _BAD
        off = 0
        if zone and zone[0] in '+-':
            digits = zone[1:].replace(':', '')
            off = (int(digits[:2]) * 60 + int(digits[2:4] or 0)) * (1 if zone[0] == '+' else -1)
        return t.timestamp() - off * 60
    try:
        t = email.utils.parsedate_to_datetime(v)
    except (TypeError, ValueError, IndexError):
        return _BAD
    if t is None:
        return _BAD
    return (t if t.tzinfo else t.replace(tzinfo=timezone.utc)).timestamp()

def _account_object(ans):
    if not isinstance(ans, dict):
        return None
    if any(k in ans for k in ACCOUNT_FIELDS):
        return ans
    for k in ACCOUNT_NESTS:
        inner = ans.get(k)
        if isinstance(inner, dict) and any(f in inner for f in ACCOUNT_FIELDS):
            return inner
    return ans

def account_priority(ans, now=None):
    a = _account_object(ans)
    if a is None:
        return None
    flag, until = _account_flag(a.get('supporter')), _account_time(a.get('supporter_until'))
    now = time.time() if now is None else now
    if flag is _BAD:
        return None
    if flag is False:
        return False
    if flag is True:
        return None if until is _BAD else until is None or until > now
    if until is None or until is _BAD:
        return None
    return until > now

def account_until(ans, now=None):
    a = _account_object(ans)
    if a is None or account_priority(a, now) is not True:
        return None
    until = _account_time(a.get('supporter_until'))
    return until if isinstance(until, float) else None

def parse_account(ans, now=None):
    a = _account_object(ans)
    if a is None:
        return None
    name, prio = clean_username(a.get('username')), account_priority(a, now)
    if not name and prio is None:
        return None
    until = account_until(a, now)
    return dict({'username': name, 'priority': prio}, **({'until': until} if until is not None else {}))

def account_report(status, ans=None, error=None, now=None):
    if status is None:
        why = ''.join(c if c.isprintable() else ' ' for c in scrub_net(error or 'no reply'))
        return 'GarlicSaves account check: no answer (%s); Priority not known' % why[:120]
    head = 'GarlicSaves account check: HTTP %d' % status
    if status != 200:
        return head + ('; GarlicSaves refused the key' if status in (401, 403) else '') + '; Priority not known'
    a = _account_object(ans)
    if a is None:
        return head + "; the answer isn't a JSON object; Priority not known"
    where = next((' (under "%s")' % k for k in ACCOUNT_NESTS if a is not ans and ans.get(k) is a), '')
    now = time.time() if now is None else now
    parts = []
    for k in ACCOUNT_FIELDS:
        if k not in a:
            continue
        v = a[k]
        if k == 'username':
            parts.append('username' + ('' if clean_username(v) else ' (empty)'))
        elif k == 'supporter':
            f = _account_flag(v)
            parts.append('supporter %s' % ('unreadable (%s)' % type(v).__name__ if f is _BAD else
                                           'null' if f is None else str(f).lower()))
        elif k in ('supporter_until', 'next_renewal'):
            t = _account_time(v)
            parts.append('%s %s' % (k, 'unreadable' if t is _BAD else 'null' if t is None else
                                    'still to come' if t > now else 'past'))
        else:
            parts.append(k)
    others = sorted(k for k in a if k not in ACCOUNT_FIELDS and isinstance(k, str) and re.fullmatch(r'[A-Za-z0-9_]{1,32}', k))
    tier = a.get('tier')
    if isinstance(tier, str) and re.fullmatch(r'[A-Za-z][A-Za-z_ -]{0,19}', tier) and 'tier' in others:
        others[others.index('tier')] = 'tier "%s"' % tier
    also = '; also %s%s' % (', '.join(others[:12]), ' and more' if len(others) > 12 else '') if others else ''
    found = {True: 'Priority found', False: 'no Priority', None: 'Priority not known'}[account_priority(a, now)]
    return '%s%s; fields: %s%s; %s' % (head, where, ', '.join(parts) or 'none', also, found)

class Derivation:

    def __init__(self):
        self._lock = threading.Lock()
        self.started = time.monotonic()
        self.requests = 0
        self.statuses = {}
        self.retry_after = None
        self.held_for = None
        self.by_local = False
        self.by_first = False
        self.local_name = None
        self.limited_at = None
        self.asks = None
        self.answered = None
        self.seconds = None
        self.reported = False
        self.position = self.eta = None

    def queue(self, n, position, eta):
        with self._lock:
            self.position, self.eta = position, eta

    LIVE = ('running', 'queued', 'rate_limited', 'held')

    def live(self):
        with self._lock:
            if self.answered is not None or self.by_local:
                return None
            seen = set(self.statuses.values())
            status = next((x for x in self.LIVE if x in seen), None)
            if status is None:
                return None
            return {'status': status, 'started': self.started, 'position': self.position, 'eta': self.eta}

    def sent(self):
        with self._lock:
            self.requests += 1

    def saw(self, n, status, retry_after=None):
        with self._lock:
            self.statuses[n] = status
            if status == 'rate_limited':
                self.retry_after, self.limited_at = retry_after, time.monotonic()
            elif status == 'held':
                self.held_for = retry_after
            elif status in ('local', 'first'):
                self.by_local = True
                self.by_first = self.by_first or status == 'first'
                if isinstance(retry_after, str):
                    self.local_name = retry_after

    WHY = (('key_disabled', 'key_disabled'), ('rate_limited', 'rate_limited'), ('bad_request', 'bad_request'),
           ('running', 'worker_slow'), ('failed', 'worker_failed'), ('queued', 'no_worker'), ('network', 'network'),
           ('held', 'held'))

    def reason(self, wait=None):
        with self._lock:
            return self._reason(wait)

    def _reason(self, wait=None):
        if self.answered:
            return 'late' if wait is not None and self.seconds >= wait else None
        seen = set(self.statuses.values())
        return next((why for status, why in self.WHY if status in seen), None)

    def limit_left(self, default):
        with self._lock:
            if self.limited_at is None:
                return None
            wait = self.retry_after if self.retry_after is not None else default
            return max(0.0, self.limited_at + wait - time.monotonic())

    def end(self, answered):
        with self._lock:
            if self.answered is None:
                self.answered, self.seconds = bool(answered), time.monotonic() - self.started
            return not self.reported

    def late(self, wait):
        with self._lock:
            return self.answered is not True or self.seconds >= wait

    STARVED = 20

    def starved(self):
        with self._lock:
            return self.answered is False or (self.answered is None and time.monotonic() - self.started >= self.STARVED)

    def report_unanswered(self):
        with self._lock:
            if self.answered is not None or self.reported:
                return None
            self.reported = True
            return self._summary()

    def summary(self, wait=None):
        with self._lock:
            return self._summary(wait)

    def _summary(self, wait=None):
        def count(k):
            return '%d request%s' % (k, '' if k == 1 else 's')
        n = count(self.requests)
        secs = self.seconds if self.seconds is not None else time.monotonic() - self.started
        if self.by_local and self.answered:
            if self.by_first:
                return 'Key service: your PS5 answered in %.1f s (asked first)' % secs
            if self.local_name == 'the Save Garage relay':
                return 'Key service: Save Garage\'s backup key service answered in %.1f s (GarlicSaves was busy or unreachable)' % secs
            if self.local_name and 'pool' in self.local_name:
                return 'Key service: a community console in the Save Garage pool answered in %.1f s (GarlicSaves was busy or unreachable)' % secs
            return 'Key service: your PS5 answered in %.1f s (GarlicSaves was busy)' % secs
        why = self._reason(wait)
        if self.answered:
            return 'Key service: %s %.1f s (%s)' % ('answered too late, after' if why == 'late' else 'answered in', secs, n)
        if why == 'rate_limited':
            return 'Key service: rate limited by GarlicSaves (%s)' % (
                ('retry after %d s' % self.retry_after if self.retry_after is not None else 'no retry time given')
                + ('; ' + word if (word := getattr(self.asks, 'limit_word', None)) else ''))
        if why == 'key_disabled':
            return 'Key service: refused (key requests turned off for this key)'
        if why == 'bad_request':
            return 'Key service: refused (GarlicSaves called the request invalid)'
        if why == 'no_worker':
            q = sum(1 for s in self.statuses.values() if s == 'queued')
            return 'Key service: no worker free after %d s (%s queued)' % (round(secs), count(q) if q == self.requests else '%d of %s' % (q, n))
        if why == 'worker_slow':
            return 'Key service: worker took too long (running after %d s, %s)' % (round(secs), n)
        if why == 'worker_failed':
            return 'Key service: worker failed (no keys after %d s, %s)' % (round(secs), n)
        if why == 'network':
            return 'Key service: could not reach GarlicSaves (no keys after %d s, %s)' % (round(secs), n)
        if why == 'held':
            return ('Key service: not asked, GarlicSaves was too busy for the last tries (Save Garage pauses its key '
                    'requests for %d s)' % (self.held_for or 0))
        return 'Key service: no answer after %d s (%s)' % (round(secs), n)

class Derivations:

    def __init__(self, keep=50):
        self._lock = threading.Lock(); self._items = []; self.keep = keep

    def start(self):
        d = Derivation()
        with self._lock:
            self._items.append(d)
            del self._items[:-self.keep]
        return d

    def since(self, t):
        with self._lock:
            return [d for d in self._items if d.started >= t]

class Health:
    WINDOW = 900
    KEYS_SLOW = 10
    JOB_SLOW, JOB_BUSY = 60, 180
    ORDER = ('ok', 'slow', 'busy')

    def __init__(self, clock=time.monotonic):
        self._lock = threading.Lock(); self._clock = clock; self._newest = {}

    def _note(self, kind, state, seconds):
        with self._lock:
            self._newest[kind] = (self._clock(), state, float(seconds))

    def keys(self, seconds, in_time):
        self._note('keys', 'busy' if not in_time else 'slow' if seconds >= self.KEYS_SLOW else 'ok', seconds)

    def job(self, queued, left_queue=True):
        state = 'busy' if not left_queue or queued >= self.JOB_BUSY else 'slow' if queued >= self.JOB_SLOW else 'ok'
        self._note('job', state, queued)

    def recent(self, kind):
        now = self._clock()
        with self._lock:
            got = self._newest.get(kind)
        if not got or now - got[0] > self.WINDOW:
            return None
        return {'state': got[1], 'seconds': int(round(got[2])), 'ago': int(now - got[0])}

    def state(self):
        now = self._clock()
        with self._lock:
            seen = [(self.ORDER.index(st), k, s, now - t) for k, (t, st, s) in self._newest.items() if now - t <= self.WINDOW]
        if not seen:
            return None
        rank, kind, secs, ago = max(seen)
        return {'state': self.ORDER[rank], 'kind': kind, 'seconds': int(round(secs)), 'ago': int(ago)}

class KeyCount:
    SPAN = 12 * 3600
    MOST = 500

    def __init__(self, path, wall=time.time):
        self.path, self.wall = Path(path), wall
        self._lock = threading.Lock()
        try:
            got = json.loads(self.path.read_text('utf-8'))
        except (OSError, ValueError):
            got = None
        got = got.get('at') if isinstance(got, dict) else None
        self._at = [float(t) for t in got if isinstance(t, (int, float)) and not isinstance(t, bool) and math.isfinite(t)] \
            if isinstance(got, list) else []

    def _recent(self):
        now = self.wall()
        return [t for t in self._at if now - self.SPAN < t <= now + 60][-self.MOST:]

    def count(self):
        with self._lock:
            return len(self._recent())

    def add(self):
        with self._lock:
            self._at = self._recent() + [round(self.wall(), 1)]
            self._write()

    def clear(self):
        with self._lock:
            self._at = []
            self._write()

    def _write(self):
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_name(self.path.name + '.tmp')
            with os.fdopen(os.open(str(tmp), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w', encoding='utf-8') as fh:
                fh.write(json.dumps({'at': self._at}))
            os.replace(tmp, self.path)
        except OSError:
            pass

class LimitStore:
    MAX = {'limited': 3600, 'queueBusy': 600, 'relayPause': 30}

    def __init__(self, path, wall=time.time, mono=time.monotonic):
        self.path = Path(path)
        self.wall, self.mono = wall, mono
        self._lock = threading.Lock()

    def _read(self):
        try:
            got = json.loads(self.path.read_text('utf-8'))
        except (OSError, ValueError):
            return {}
        if not isinstance(got, dict):
            return {}
        return {k: float(v) for k, v in got.items() if k in self.MAX and not isinstance(v, bool)
                and isinstance(v, (int, float)) and math.isfinite(v)}

    def load(self):
        with self._lock:
            kept = self._read()
        now_w, now_m, out = self.wall(), self.mono(), {}
        for k, end in kept.items():
            left = min(end - now_w, self.MAX[k])
            if left > 0:
                out[k] = now_m + left
        return out

    def put(self, name, until):
        if name not in self.MAX:
            raise KeyError(name)
        with self._lock:
            kept = self._read()
            now_w = self.wall()
            kept = {k: v for k, v in kept.items() if v > now_w}
            left = until - self.mono()
            if left > 0:
                kept[name] = round(now_w + min(left, self.MAX[name]), 1)
            else:
                kept.pop(name, None)
            try:
                self.path.parent.mkdir(parents=True, exist_ok=True)
                tmp = self.path.with_name(self.path.name + '.tmp')
                fd = os.open(str(tmp), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
                with os.fdopen(fd, 'w', encoding='utf-8') as fh:
                    fh.write(json.dumps(kept, sort_keys=True))
                os.replace(tmp, self.path)
                return True
            except OSError:
                return False

class Garlic:
    SAVE_JOB_TIMEOUT = 20 * 60
    QUEUE_BACKOFF = 120
    OUTAGE_BACKOFF = 600
    queue_wait = 0
    HOLD_DOWN = (5, 10, 20, 30)

    def holds(self):
        return self.queue_wait != 0

    def hold_limit(self):
        return math.inf if self.queue_wait is None else max(0.0, float(self.queue_wait))

    def __init__(self, server=None, key=None, proxy=None, install_id=None):
        self.server = (server or DEFAULT_SERVER).rstrip('/')
        self.key = key or None
        self.install_id = install_id if (install_id and INSTALL_RE.fullmatch(install_id)) else None
        if proxy is None:
            proxy, self.proxy_from = self.detect_proxy(self.server, with_source=True)
        else:
            proxy = clean_proxy(proxy)
            self.proxy_from = 'config.json' if proxy else None
        self.proxy = proxy
        self.user_agent = USER_AGENT
        self._curl_version = None
        self.tls_revocation = False
        self.reach_stats = None
        self.curl = (os.path.join(os.environ.get('SystemRoot') or r'C:\Windows', 'System32', 'curl.exe') if os.name == 'nt'
                     else shutil.which('curl') or 'curl')
        self.limited_until = 0.0
        self.limit_word = None
        self.limit_seen = None
        self.queue_busy_until = 0.0
        self._queue_lock = threading.Lock()
        self.stop = None
        self.refused_key = None
        self.health = Health()
        self.limits = None
        self.line = None
        self.line_lane = 'normal'
        self.priority = None
        self._kept = {}
        self._kept_lock = threading.Lock()

    KEEP_FOR = 6 * 3600
    KEEP_MAX = 64
    key_count = None

    def job_key(self, fields, src):
        fp = _fingerprint(src, members=fields.get('operation') == 'encrypt')
        if fp is None or not self.key:
            return None
        import hashlib
        who = hashlib.sha256(str(self.key).encode('utf-8', 'replace')).hexdigest()[:16]
        return '%s|%s|%s|%s' % (who, fields.get('operation'), ','.join('%s=%s' % kv for kv in sorted(fields.items())), fp)

    def kept_job(self, key):
        if key is None:
            return None
        with self._kept_lock:
            k = self._kept.get(key)
            if k is not None and time.monotonic() - k['at'] > self.KEEP_FOR:
                self._kept.pop(key, None)
                k = None
            return dict(k) if k else None

    def _keep_job(self, key, job_id, state, status=None):
        if key is None:
            return
        with self._kept_lock:
            old = self._kept.get(key)
            at = old['at'] if old and old['job'] == job_id else time.monotonic()
            self._kept[key] = {'job': job_id, 'state': state, 'status': status or (old or {}).get('status'), 'at': at}
            while len(self._kept) > self.KEEP_MAX:
                self._kept.pop(min(self._kept, key=lambda k: self._kept[k]['at']), None)

    def _forget_job(self, key, job_id=None):
        if key is None:
            return
        with self._kept_lock:
            k = self._kept.get(key)
            if k is not None and (job_id is None or k['job'] == job_id):
                self._kept.pop(key, None)

    def holds_job(self, job_id):
        now = time.monotonic()
        with self._kept_lock:
            return any(k['job'] == job_id and now - k['at'] <= self.KEEP_FOR for k in self._kept.values())

    def _request(self, op, args):
        if op == 'decrypt':
            return {'operation': 'decrypt', 'include_sce_sys': 'true', 'platform': 'ps5'}, args[0]
        return {'operation': op, 'account_id': args[1], 'platform': 'ps5'}, args[0]

    def kept_for(self, op, args):
        try:
            fields, src = self._request(op, args)
            return self.kept_job(self.job_key(fields, src))
        except Exception:
            return None

    def drop_kept(self, op, args):
        try:
            fields, src = self._request(op, args)
            self._forget_job(self.job_key(fields, src))
        except Exception:
            pass

    def keep_limits(self, store):
        self.limits = store
        got = store.load()
        self.limited_until = max(self.limited_until, got.get('limited', 0.0))
        with self._queue_lock:
            self.queue_busy_until = max(self.queue_busy_until, got.get('queueBusy', 0.0))
        return got

    def _keep(self, name, until):
        store = self.limits
        if store is not None:
            try:
                store.put(name, until)
            except Exception:
                pass

    def set_signin(self, key, install_id=None):
        self.key = key or None
        self.install_id = install_id if (self.key and install_id and INSTALL_RE.fullmatch(install_id)) else None

    def _note_limit(self, wait):
        self.limit_seen = time.monotonic()
        self.limited_until = self.limit_seen + (RATE_WINDOW if wait is None else wait)
        self._keep('limited', self.limited_until)

    def forget_limit(self):
        if self.limited():
            self.limited_until = 0.0
            self._keep('limited', 0.0)

    @staticmethod
    def detect_proxy(server=DEFAULT_SERVER, with_source=False):
        scheme = 'http' if str(server).lower().startswith('http://') else 'https'
        v = clean_proxy(urllib.request.getproxies().get(scheme) or '')
        if v and '://' not in v:
            v = 'http://' + v
        src = next((n for n in (scheme + '_proxy', scheme.upper() + '_PROXY') if os.environ.get(n)), scheme + '_proxy') if v else None
        return (v, src) if with_source else v

    def _curl(self, args, timeout=320, key=True, data=None, stall=None, cwd=None, floor=1, stop=None, signed_url=None):
        conf, k = [], None
        if signed_url is not None:
            if key or not re.fullmatch(r'https://[A-Za-z0-9._:/?=&%+~-]+', signed_url):
                raise ValueError('Invalid storage request')
            conf.append('url = "%s"' % signed_url)
        if key:
            k = self.key
            if not valid_key(k):
                raise NotSignedIn()
            conf.append('header = "X-Worker-Key: %s"' % k)
            if self.install_id:
                conf.append('header = "%s: %s"' % (INSTALL_HEADER, self.install_id))
        if data is not None:
            conf.append('data-raw = "%s"' % data.replace('\\', '\\\\').replace('"', '\\"').replace('\n', '\\n'))
        cmd = [self.curl, '-q', '-sS'] + revoke_args(self.curl) + ['-m', str(timeout if stall else timeout - 10)] + list(
               ANSWER_ARGS) + ['-K', '-', '-A', self.user_agent, '-H', self.client_header()]
        if stall:
            cmd += ['--connect-timeout', str(min(self.CONNECT_TIMEOUT, timeout)), '--speed-limit', str(max(1, int(floor))),
                    '--speed-time', str(int(stall))]
        if self.proxy:
            cmd += ['-x', self.proxy]
        cmd += args
        given = ''.join(c + '\n' for c in conf).encode('utf-8')
        kw = dict(env=curl_env(), creationflags=NOWIN, **({'cwd': cwd} if cwd else {}))
        stop = tuple(ev for ev in (stop or ()) if ev is not None)
        try:
            if stop:
                r = self._run_stoppable(cmd, given, timeout + 5, stop, kw)
            else:
                r = subprocess.run(cmd, input=given, capture_output=True, timeout=timeout + 5, **kw)
        except subprocess.TimeoutExpired:
            raise NetworkError('network: no answer in %g s' % timeout, stderr='no answer in %g s' % timeout) from None
        rc = curl_exit(r.returncode, r.stdout, cmd, cwd)
        cut = cut_answer(rc, r.stdout)
        if cut is not None:
            note_http(CUT_USED % (rc, cut))
            rc = 0
        if rc != 0:
            err = 'Storage transfer failed' if signed_url else r.stderr.decode('utf-8', 'replace').strip()
            err = (err.replace(k, '<worker key>') if k else err)[:400]
            e = NetworkError('network: ' + err[:200], rc, err)
            e.headers = parse_response(r.stdout or b'')[1]
            raise e
        status, headers, body = parse_response(r.stdout)
        if redirected(status):
            raise Redirected(status, '' if signed_url else redirect_target(headers.get('location')))
        return status, headers, body

    CANCEL_TICK = 0.5

    def _run_stoppable(self, cmd, given, timeout, stop, kw):
        p = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, **kw)
        end, feed = time.monotonic() + timeout, given
        while True:
            try:
                out, err = p.communicate(feed, timeout=max(0.01, min(self.CANCEL_TICK, end - time.monotonic())))
                return subprocess.CompletedProcess(cmd, p.returncode, out, err)
            except subprocess.TimeoutExpired:
                feed = None
            cancelled = any(ev.is_set() for ev in stop)
            if cancelled or time.monotonic() >= end:
                p.kill()
                try:
                    p.communicate(timeout=10)
                except Exception:
                    pass
                if cancelled:
                    raise Cancelled()
                raise subprocess.TimeoutExpired(cmd, timeout)

    def _refusal(self, status, headers, body):
        if status == 429:
            wait = retry_after(headers.get('retry-after'))
            self._note_limit(wait)
            self.limit_word = limit_word(body)
            raise RateLimited(status, wait, self.limit_word)
        if status == 401 or status == 403 and _json_object(body):
            self.refused_key = self.key
            raise KeyDisabled(status)
        if status == 400:
            raise BadRequest(status, limit_word(body))
        if 200 <= status < 300:
            self.refused_key = None

    def limited(self):
        return time.monotonic() < self.limited_until

    def limit_left(self):
        left = self.limited_until - time.monotonic()
        return max(1, int(left + 0.999)) if left > 0 else 0

    def refused(self):
        return self.key is not None and self.refused_key == self.key

    def _json(self, args, gone=False, **kw):
        status, headers, body = self._curl(args, **kw)
        if gone and status in (404, 410):
            raise JobGone('HTTP %d' % status)
        if _challenge(status, headers):
            raise Challenged(status)
        self._refusal(status, headers, body)
        if 500 <= status <= 599:
            raise Unavailable(status)
        try:
            return json.loads(body)
        except ValueError:
            raise GarlicError('bad response: HTTP %d, %s' % (status, headers.get('content-type', 'no content type')[:40]))

    def client_header(self):
        name = str(self.user_agent or '').split(' ', 1)[0]
        return '%s: %s' % (CLIENT_HEADER, name if re.fullmatch(r'SaveGarage/[0-9A-Za-z.+-]{1,32}', name) else 'SaveGarage')

    def reachable(self):
        self.tls_revocation = False
        try:
            cmd = [self.curl, '-q', '-sS'] + revoke_args(self.curl) + ['-m', '10'] + list(
                   ANSWER_ARGS) + ['-A', self.user_agent, '-H', self.client_header()]
            if self.proxy:
                cmd += ['-x', self.proxy]
            cmd += [self.server + REACH_PATH]
            r = subprocess.run(cmd, stdin=subprocess.DEVNULL, capture_output=True, timeout=15, env=curl_env(), creationflags=NOWIN)
        except Exception:
            return False
        rc = curl_exit(r.returncode, r.stdout, cmd)
        if rc == 43 and complete_response(r.stdout, os.devnull):
            note_http(EXIT43_USED)
            rc = 0
        if rc != 0:
            self.tls_revocation = revocation_failure(r.returncode, (r.stderr or b'').decode('utf-8', 'replace'))
            return False
        status, headers, body = parse_response(r.stdout)
        if _challenge(status, headers):
            return False
        if status == 429:
            self._note_limit(retry_after(headers.get('retry-after')))
            return True
        if redirected(status):
            note_http('a request to GarlicSaves was redirected (HTTP %d) by something on this network, not followed' % status)
            return False
        if status == 200:
            self.reach_stats = (time.monotonic(), body)
        return status == 200 and stats_health(body)

    CHECK_EVERY = ((30, 1.5), (120, 3.0), (None, 5.0))
    RUNNING_EVERY = 1.5
    CONNECT_TIMEOUT = 10
    POLL_TIMEOUT = 10
    SEND_TIMEOUT = 320
    STALL_TIME = 15
    RESULT_TIMEOUT = 30 * 60
    RESULT_FLOOR = 1024
    RESULT_STALL_TIME = 60
    DOWN_WAITS = (3, 6, 9)
    NO_ANSWER_LIMIT = 1800

    def check_every(self, waited, running=False):
        if running:
            return self.RUNNING_EVERY
        return next(every for until, every in self.CHECK_EVERY if until is None or waited < until)

    def queue_busy(self):
        with self._queue_lock:
            until = self.queue_busy_until
        return valid_key(self.key) and not self.refused() and time.monotonic() < until

    def set_queue_busy(self, busy, seconds=None):
        with self._queue_lock:
            self.queue_busy_until = time.monotonic() + (self.QUEUE_BACKOFF if seconds is None else seconds) if busy else 0.0
            until = self.queue_busy_until
        self._keep('queueBusy', until)

    def _stopped(self, stop=None):
        for ev in (self.stop, stop):
            if ev is not None and ev.is_set():
                raise Cancelled()

    def _pause(self, seconds, stop=None):
        if stop is None:
            if self.stop is None:
                time.sleep(seconds)
            elif self.stop.wait(seconds):
                raise Cancelled()
            return
        end = time.monotonic() + seconds
        while True:
            self._stopped(stop)
            left = end - time.monotonic()
            if left <= 0:
                return
            stop.wait(min(left, 0.25))

    @staticmethod
    def _queue_info(j):
        def num(*keys, high):
            for k in keys:
                v = j.get(k)
                if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v or not 0 <= v <= high:
                    continue
                return int(v)
            return None
        return (num('queue_position', 'position', 'queuePosition', high=100000),
                num('eta_seconds', 'eta', 'etaSeconds', 'estimated_wait', high=86400))

    GONE_STATUSES = ('cancelled', 'canceled', 'expired', 'deleted')

    def _wait(self, job_id, timeout=None, on_status=None, stop=None, on_progress=None, on_trouble=None, known=False):
        seen = {'last': None}
        try:
            return self._wait_on(job_id, timeout, on_status, stop, on_progress, on_trouble, known, seen)
        except GarlicError as e:
            if getattr(e, 'garlic_job', None) is None:
                e.garlic_job = job_id
            e.garlic_status = seen['last']
            raise

    def _wait_on(self, job_id, timeout, on_status, stop, on_progress, on_trouble, known, seen):
        hold = self.holds()
        if timeout is None:
            timeout = self.hold_limit() if hold else self.SAVE_JOB_TIMEOUT
        t0 = time.monotonic()
        deadline = t0 + timeout
        last, down, queued, ran, busy = None, 0, True, None, 0

        def given_up():
            if queued:
                self.health.job(time.monotonic() - t0, left_queue=False)

        def tell_waiting(status, **more):
            if on_progress:
                on_progress(dict({'job': job_id, 'status': status, 'waited': time.monotonic() - t0, 'running': None,
                                  'position': None, 'eta': None}, **more))

        while (remaining := deadline - time.monotonic()) > 0:
            self._stopped(stop)
            try:
                j = self._json([self.server + '/api/v1/jobs/' + job_id], timeout=min(self.POLL_TIMEOUT, max(1, remaining)),
                               stall=self.STALL_TIME, **({'gone': True} if known else {}))
                other = j.get('job_id') if isinstance(j, dict) else None
                if not isinstance(j, dict) or isinstance(other, str) and other and other != job_id:
                    raise NetworkError('network: an answer about another job')
            except RateLimited as e:
                if not hold:
                    raise
                wait = RATE_WINDOW if e.retry_after is None else e.retry_after
                if on_trouble:
                    on_trouble(e)
                if on_status:
                    on_status('GarlicSaves is limiting requests, checking again in %d s' % wait)
                tell_waiting(last or 'queued', limited=wait)
                self._pause(min(max(1, wait), max(0, deadline - time.monotonic())), stop)
                continue
            except Unavailable as e:
                if not (hold and e.status == 503):
                    down += 1
                    if down == DOWN_TRIES:
                        given_up()
                        raise
                    if on_trouble:
                        on_trouble(e)
                    self._pause(min(self.DOWN_WAITS[min(down, len(self.DOWN_WAITS)) - 1], max(0, deadline - time.monotonic())), stop)
                    continue
                busy += 1
                if on_trouble:
                    on_trouble(e)
                if on_status and busy == 1:
                    on_status('GarlicSaves is busy (HTTP 503), still waiting in its queue')
                tell_waiting(last or 'queued')
                self._pause(min(self.HOLD_DOWN[min(busy, len(self.HOLD_DOWN)) - 1], max(0, deadline - time.monotonic())), stop)
                continue
            except NetworkError as e:
                down += 1
                if down == DOWN_TRIES:
                    given_up()
                    raise
                if on_trouble:
                    on_trouble(e)
                if on_status and isinstance(e, NetworkError):
                    on_status('no answer from GarlicSaves, asking again')
                self._pause(min(self.DOWN_WAITS[min(down, len(self.DOWN_WAITS)) - 1], max(0, deadline - time.monotonic())), stop)
                continue
            down = busy = 0
            if j.get('status') != last and on_status:
                on_status(j.get('status'))
            last = seen['last'] = j.get('status')
            if known and last in self.GONE_STATUSES:
                raise JobGone('status %s' % job_text(last))
            now = time.monotonic()
            waited = now - t0
            if queued and last not in (None, 'queued', 'pending'):
                queued = False
                ran = now
                self.set_queue_busy(False)
                self.health.job(waited)
            if on_progress:
                pos, eta = self._queue_info(j) if queued else (None, None)
                on_progress({'job': job_id, 'status': last, 'waited': waited, 'running': None if ran is None else now - ran,
                             'position': pos, 'eta': eta})
            if last == 'done':
                return j
            if last == 'failed':
                raise JobFailed(j.get('error') or 'job failed')
            self._pause(min(self.check_every(waited, not queued), max(0, deadline - time.monotonic())), stop)
        given_up()
        if hold:
            raise QueueWaitOver(timeout)
        raise JobTimedOut('the save job timed out after %g s' % timeout)

    def _wait_limit(self, t0, stop=None, on_trouble=None, on_progress=None, limit=None):
        left = self.limit_left()
        if not self.holds() or time.monotonic() - t0 + left > (self.hold_limit() if limit is None else limit):
            raise RateLimited(429, left)
        if on_trouble:
            on_trouble(RateLimited(429, left))
        if on_progress:
            on_progress({'job': None, 'status': 'limited', 'waited': time.monotonic() - t0, 'running': None,
                         'position': None, 'eta': None, 'limited': left})
        self._pause(left, stop)

    CHUNK_SIZE = 10 * 1024 * 1024
    UPLOAD_ID = re.compile(r'[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}')

    def _try_again(self, attempt, last, t0, stop=None, on_trouble=None, on_status=None, limit=None):
        more = attempt >= DOWN_TRIES
        wait = self.DOWN_WAITS[min(attempt - 1, len(self.DOWN_WAITS) - 1)]
        if more:
            allowed = min(self.hold_limit() if limit is None else limit, self.NO_ANSWER_LIMIT)
            wait *= min(attempt - DOWN_TRIES + 1, 4)
            if not (isinstance(last, NetworkError) and self.holds() and self._has_priority() and
                    time.monotonic() - t0 + wait <= allowed):
                raise last
        trouble = isinstance(last, (Unavailable, NetworkError))
        if on_trouble and trouble:
            on_trouble(last)
        if on_status and trouble:
            on_status('%s, sending again in %d s (try %d)' % (
                'GarlicSaves answered HTTP %d' % last.status if isinstance(last, Unavailable) else
                'no answer from GarlicSaves' + (' (curl %d)' % last.exit if getattr(last, 'exit', None) else ''),
                math.ceil(wait), attempt + 1))
        self._pause(wait, stop)

    def _upload_step(self, args, t0, stop=None, on_trouble=None, on_progress=None, data=None, cwd=None, part=None, limit=None,
                     on_status=None):
        attempt, last, unanswered = 0, None, False
        while True:
            self._stopped(stop)
            while self.limited():
                self._wait_limit(t0, stop, on_trouble, on_progress, limit)
            try:
                status, headers, body = self._curl(args, timeout=self.SEND_TIMEOUT, stall=self.STALL_TIME,
                                                   **({'data': data} if data is not None else {}), **({'cwd': cwd} if cwd else {}))
                if _challenge(status, headers):
                    raise Challenged(status)
                if status == 409 and part is not None and unanswered:
                    return {}
                if status in (404, 409, 410):
                    raise UploadConflict(status)
                try:
                    self._refusal(status, headers, body)
                except BadRequest:
                    raise UploadFailed(status) from None
                if 500 <= status <= 599:
                    raise Unavailable(status)
                if not 200 <= status < 300:
                    raise UploadFailed(status)
                try:
                    j = json.loads(body) if body.strip() else {}
                except ValueError:
                    j = {}
                return j if isinstance(j, dict) else {}
            except NetworkError as e:
                if e.exit == 26 and part is not None:
                    raise LocalFileError(26, os.fspath(part), e.stderr) from None
                last, unanswered = e, True
            except RateLimited:
                if not self.holds():
                    raise
                self._wait_limit(t0, stop, on_trouble, on_progress, limit)
                continue
            except (GarlicRefused, UploadConflict):
                raise
            except UploadFailed as e:
                if e.status == 400:
                    raise
                last = e
            except Challenged as e:
                last = e
            except Unavailable as e:
                last, unanswered = e, True
            except GarlicError as e:
                last = e
            attempt += 1
            self._try_again(attempt, last, t0, stop, on_trouble, on_status, limit)

    def _upload_chunks(self, file_path, filename, size, t0, stop=None, on_trouble=None, on_progress=None, limit=None, on_status=None):
        init = self._upload_step(
            ['-X', 'POST', self.server + '/api/upload/init',
             '-H', 'Content-Type: application/json', '-H', 'Accept: application/json'],
            t0, stop, on_trouble, on_progress,
            data=json.dumps({'filename': filename, 'total_size': size, 'chunk_size': self.CHUNK_SIZE}), limit=limit,
            on_status=on_status)
        upload_id = init.get('upload_id')
        if not isinstance(upload_id, str) or not self.UPLOAD_ID.fullmatch(upload_id):
            raise UploadFailed(200, 'no upload ID')
        base = self.server + '/api/upload/' + upload_id
        folder = tempfile.mkdtemp(prefix='sg-upload-')
        try:
            part = os.path.join(folder, 'part.bin')
            sent = 0
            with open(file_path, 'rb') as source:
                index = 0
                while True:
                    self._stopped(stop)
                    chunk = source.read(self.CHUNK_SIZE)
                    if not chunk:
                        break
                    with open(part, 'wb') as out:
                        out.write(chunk)
                    given, cwd = curl_file(part)
                    given = given if cwd else Path(part).as_posix()
                    self._upload_step(['-X', 'POST', '%s/chunk/%d' % (base, index),
                                       '-H', 'Content-Type: application/octet-stream', '--data-binary', '@' + given],
                                      t0, stop, on_trouble, on_progress, cwd=cwd, part=part, limit=limit, on_status=on_status)
                    sent += len(chunk)
                    index += 1
                    if on_progress:
                        on_progress({'job': None, 'status': 'sending', 'waited': time.monotonic() - t0, 'running': None,
                                     'position': None, 'eta': None, 'sent': sent, 'size': size})
        finally:
            shutil.rmtree(folder, ignore_errors=True)
        self._upload_step(['-X', 'POST', base + '/complete'], t0, stop, on_trouble, on_progress, limit=limit, on_status=on_status)
        return upload_id

    def _submit(self, fields, file_path, filename, stop=None, on_trouble=None, on_progress=None, limit=None, on_status=None):
        t0 = time.monotonic()
        while self.limited():
            self._wait_limit(t0, stop, on_trouble, on_progress, limit)
        try:
            size = os.path.getsize(file_path)
        except OSError:
            size = None
        fields = dict(fields)
        if size is not None and size > self.CHUNK_SIZE:
            fields['upload_ids'] = json.dumps([self._upload_chunks(file_path, filename, size, t0, stop, on_trouble, on_progress, limit,
                                                                    on_status=on_status)])
            given = cwd = None
        else:
            given, cwd = curl_file(file_path)
            given = given if cwd else Path(file_path).as_posix()
        args = ['-X', 'POST', self.server + '/api/v1/jobs']
        for k, v in fields.items():
            args += ['--form-string', '%s=%s' % (k, v)]
        if given is not None:
            args += ['-F', 'files=@%s;filename=%s;type=application/octet-stream' % (given, filename)]
        last = None
        attempt = 0
        while True:
            self._stopped(stop)
            try:
                j = self._json(args, timeout=self.SEND_TIMEOUT, stall=self.STALL_TIME, **({'cwd': cwd} if cwd else {}))
                if j.get('job_id'):
                    return j['job_id']
                last = GarlicError(j.get('error') or 'no job id')
            except NetworkError as e:
                if e.exit == 26:
                    raise LocalFileError(26, os.fspath(file_path), e.stderr) from None
                last = e
            except RateLimited:
                if not self.holds():
                    raise
                if on_progress:
                    on_progress({'job': None, 'status': 'sending', 'waited': time.monotonic() - t0, 'running': None,
                                 'position': None, 'eta': None})
                self._wait_limit(t0, stop, on_trouble, on_progress, limit)
                continue
            except GarlicRefused:
                raise
            except GarlicError as e:
                last = e
            attempt += 1
            self._try_again(attempt, last, t0, stop, on_trouble, on_status, limit)

    _upload_go = _upload_chunks

    def _upload_chunks(self, file_path, filename, size, t0, stop=None, on_trouble=None, on_progress=None, *more, **kw):
        go = (file_path, filename, size, t0, stop, on_trouble, on_progress) + more
        try:
            return self._upload_go(*go, **kw)
        except UploadConflict as e:
            if on_trouble:
                on_trouble(e)
            return self._upload_go(*go, **kw)

    RESULT_TRIES = 6
    RESULT_WAITS = (3, 6, 10, 15, 20)

    def _result(self, job_id, path, stop=None, on_status=None):
        on_status = on_status or getattr(_RESULT_NOTES, 'on_status', None)
        end = time.monotonic() + self.RESULT_TIMEOUT
        for attempt in range(1, self.RESULT_TRIES + 1):
            self._stopped(stop)
            try:
                return self._fetch_result(job_id, path, max(1, int(end - time.monotonic())), stop)
            except (Unavailable, NetworkError) as e:
                if attempt == self.RESULT_TRIES:
                    raise
                wait = self.RESULT_WAITS[min(attempt, len(self.RESULT_WAITS)) - 1]
                if end - time.monotonic() - wait < self.RESULT_STALL_TIME:
                    raise
                if on_status:
                    on_status("GarlicSaves finished job %s, but its result didn't come through (%s), downloading it again "
                              "in %g s (try %d of %d)" % (job_text(job_id), _short_error(e), wait, attempt + 1, self.RESULT_TRIES))
                self._pause(wait, stop)

    def _fetch_result(self, job_id, path, timeout=None, stop=None):
        timeout = self.RESULT_TIMEOUT if timeout is None else timeout
        folder = os.path.dirname(os.path.abspath(path))
        if folder:
            os.makedirs(winpath.long_path(folder), exist_ok=True)
        given, cwd = curl_file(path)
        t0 = time.monotonic()
        try:
            status, headers, _ = self._curl([self.server + '/api/v1/jobs/%s/result' % job_id, '-o', given],
                                            timeout=timeout, stall=self.RESULT_STALL_TIME, floor=self.RESULT_FLOOR,
                                            stop=(self.stop, stop), **({'cwd': cwd} if cwd else {}))
        except NetworkError as e:
            try:
                got = os.path.getsize(path)
            except OSError:
                got = 0
            try:
                os.remove(path)
            except OSError:
                pass
            if e.exit == 23:
                raise LocalFileError(23, os.fspath(path), e.stderr) from None
            late = self.stalled_error(e, got, time.monotonic() - t0, timeout)
            if late is not None:
                raise late from None
            raise
        except BaseException:
            try:
                os.remove(path)
            except OSError:
                pass
            raise
        if 200 <= status < 300:
            self.refused_key = None
            return
        body = b''
        try:
            with open(path, 'rb') as f:
                body = f.read(4096)
            os.remove(path)
        except OSError:
            pass
        if _challenge(status, headers):
            raise Challenged(status)
        self._refusal(status, headers, body)
        if 500 <= status <= 599:
            raise Unavailable(status)
        raise GarlicError('result: HTTP %d' % status)

    def stalled_error(self, e, got, took, timeout):
        words = (e.stderr or '').lower()
        if e.exit == 28 and 'too slow' in words:
            what = 'the download stalled (under %s for %g s)' % (_rate_text(self.RESULT_FLOOR), self.RESULT_STALL_TIME)
        elif (e.exit == 28 or e.exit is None) and took >= timeout - 1:
            what = 'the download ran out of time after %s (%s at most for a result, its tries together)' % (
                _span_text(took), _span_text(self.RESULT_TIMEOUT))
        else:
            return None
        size = str(getattr(e, 'headers', {}).get('content-length', '')).strip()
        of = ' of {:,}'.format(int(size)) if size.isdigit() else ''
        late = NetworkError('network: %s with %s%s bytes received' % (what, '{:,}'.format(got), of), e.exit, e.stderr)
        late.headers = getattr(e, 'headers', {})
        return late

    def _job(self, fields, src, filename, on_status, stop, on_progress, on_trouble, hold_left=None):
        key = self.job_key(fields, src)
        kept = self.kept_job(key)
        limit = self.hold_limit() if hold_left is None or not self.holds() else min(self.hold_limit(), max(0.0, hold_left))
        left0 = None if math.isinf(limit) or hold_left is None or not self.holds() else limit
        if kept is not None:
            jid = self._resume(key, kept, left0, on_status, stop, on_progress, on_trouble)
            if jid is not None:
                return jid
        gate = self.line
        if gate is not None and self._has_priority():
            gate = None
        if gate is None or not self.holds() or not gate.usable():
            return self._job_direct(fields, src, filename, on_status, stop, on_progress, on_trouble, hold_left=left0,
                                    key=key)
        t0 = time.monotonic()
        stop = stop if stop is not None else self.stop

        def waiting(view):
            if on_progress:
                on_progress({'job': None, 'status': 'sending', 'waited': time.monotonic() - t0, 'running': None,
                             'position': None, 'eta': None, 'line': view})
        while True:
            left = limit - (time.monotonic() - t0)
            if left <= 0:
                raise QueueWaitOver(limit)
            turn = gate.wait_turn(self.line_lane if self.line_lane in ('quick', 'normal', 'low') else 'normal',
                                  fields.get('operation') or 'decrypt', stop=stop, on_wait=waiting,
                                  limit=None if math.isinf(left) else max(0.0, left))
            left = limit - (time.monotonic() - t0)
            if left <= 0:
                turn.done('unused')
                raise QueueWaitOver(limit)

            def progress(info, turn=turn):
                turn.progress(info)
                if on_progress:
                    on_progress(info)
            try:
                try:
                    jid = self._job_direct(fields, src, filename, on_status, stop, progress, on_trouble,
                                           hold_left=None if math.isinf(left) else left, key=key)
                except QueueWaitOver:
                    raise QueueWaitOver(limit) from None
            except BaseException as e:
                outcome = gate.outcome_of(e)
                again = (turn.real and outcome in ('down', 'busy') and not isinstance(e, JobTimedOut)
                         and time.monotonic() - t0 < limit and not self._stopped_now(stop))
                turn.done(outcome, retry_after=getattr(e, 'retry_after', None), again=again)
                if not again:
                    raise
                if on_trouble:
                    on_trouble(e)
                if on_status:
                    on_status('GarlicSaves did not take the job (%s): back in the Save Garage line, keeping its place'
                              % outcome)
                continue
            turn.done('ok')
            return jid

    def _has_priority(self):
        try:
            return self.priority is not None and self.priority() is True
        except Exception:
            return False

    def priority_note(self):
        try:
            said = self.priority() if self.priority is not None else None
        except Exception:
            said = None
        head = ("sent with this sign-in's own GarlicSaves key" + (' and installation ID' if self.install_id else '') +
                ', as GarlicSaves\' own app sends jobs (GarlicSaves gives no priority field)')
        if said is True:
            return head + ': the account has Priority, so GarlicSaves runs it as a Priority job'
        if said is False:
            return head + ': GarlicSaves says this account has no Priority'
        return head + ": whether the account has Priority isn't known (no answer from the account check yet), " \
                      "GarlicSaves still applies it by the key"

    def _stopped_now(self, stop):
        return (stop is not None and stop.is_set()) or (self.stop is not None and self.stop.is_set())

    def _job_direct(self, fields, src, filename, on_status, stop, on_progress, on_trouble, hold_left=None, key=None):
        timeout = hold_left if (hold_left is not None and self.holds()) else None
        kept = self.kept_job(key)
        if kept is not None:
            jid = self._resume(key, kept, timeout, on_status, stop, on_progress, on_trouble)
            if jid is not None:
                return jid
        if on_progress:
            on_progress({'job': None, 'status': 'sending', 'waited': 0.0, 'running': None, 'position': None, 'eta': None})
        jid = self._submit(fields, src, filename, stop=stop, on_trouble=on_trouble, on_progress=on_progress, limit=timeout,
                           on_status=on_status)
        self._keep_job(key, jid, 'sent')
        if on_status:
            on_status('sent to GarlicSaves as job %s' % job_text(jid))
            on_status(self.priority_note())
        self._watch(key, jid, timeout, on_status, stop, on_progress, on_trouble)
        return jid

    def _watch(self, key, jid, timeout, on_status, stop, on_progress, on_trouble, known=False):
        try:
            self._wait(jid, timeout=timeout, on_status=on_status, stop=stop, on_progress=on_progress,
                       on_trouble=on_trouble, **({'known': True} if known else {}))
        except Cancelled:
            self._abandon(key, jid, on_status)
            raise
        except (JobFailed, JobGone):
            self._forget_job(key, jid)
            raise
        except BaseException as e:
            status = getattr(e, 'garlic_status', None)
            self._keep_job(key, jid, 'waiting', status)
            if key is not None and on_status:
                on_status('GarlicSaves job %s kept (last status: %s): the next try checks it first, no new job'
                          % (job_text(jid), job_text(status) if status else 'none yet'))
            raise
        self._keep_job(key, jid, 'done', 'done')
        try:
            self._stopped(stop)
        except Cancelled:
            self._abandon(key, jid, on_status)
            raise

    def _resume(self, key, kept, timeout, on_status, stop, on_progress, on_trouble):
        jid = kept['job']
        if on_status:
            on_status('GarlicSaves job %s from an earlier try (last status: %s): checking it first, no new job'
                      % (job_text(jid), job_text(kept.get('status')) if kept.get('status') else 'none yet'))
        try:
            self._watch(key, jid, timeout, on_status, stop, on_progress, on_trouble, known=True)
        except JobGone:
            if on_status:
                on_status('GarlicSaves no longer has job %s, so the save is sent again' % job_text(jid))
            return None
        except JobFailed as e:
            if on_status:
                on_status('GarlicSaves job %s had failed (%s), so the save is sent again' % (job_text(jid), str(e)[:120]))
            return None
        return jid

    def _abandon(self, key, jid, on_status=None):
        if self.stop is not None and self.stop.is_set():
            if key is not None and on_status:
                on_status('GarlicSaves job %s kept after Cancel: Try again checks it first, no new job' % job_text(jid))
            return
        kept = self.kept_job(key)
        self._forget_job(key, jid)
        if not (kept and kept['state'] == 'done'):
            self.cancel_job(jid)

    def _fetch(self, key, jid, path, stop, on_status):
        try:
            _RESULT_NOTES.on_status = on_status
            try:
                self._result(jid, path, stop)
            finally:
                _RESULT_NOTES.on_status = None
        except Cancelled:
            self._abandon(key, jid, on_status)
            raise
        except (Unavailable, NetworkError) as e:
            self._keep_job(key, jid, 'done', 'done')
            if on_status:
                on_status("GarlicSaves finished job %s, but its result didn't come through (%s): kept, so Try again fetches "
                          "it with no new job" % (job_text(jid), _short_error(e)))
            raise ResultPending(jid, e) from None
        except RateLimited:
            self._keep_job(key, jid, 'done', 'done')
            raise
        except BaseException:
            self._forget_job(key, jid)
            raise
        self._forget_job(key, jid)
        if on_status:
            on_status('result of GarlicSaves job %s downloaded' % job_text(jid))

    cancel_supported = os.environ.get('SAVEGARAGE_GARLIC_CANCEL', '1') != '0'
    CANCEL_UNSUPPORTED = (404, 405, 501)

    def cancel_job(self, job_id):
        if not job_id or not self.key or not Garlic.cancel_supported:
            return

        def run():
            try:
                status, _, _ = self._curl(['-X', 'DELETE', self.server + '/api/v1/jobs/%s' % job_id], timeout=15)
            except Exception:
                return
            if status in self.CANCEL_UNSUPPORTED:
                Garlic.cancel_supported = False
            elif 200 <= status < 300:
                self.cancelled_jobs = getattr(self, 'cancelled_jobs', 0) + 1
        threading.Thread(target=run, daemon=True).start()

    def decrypt(self, image_path, out_dir, on_status=None, *, stop=None, on_progress=None, on_trouble=None, hold_left=None):
        fields, _src = self._request('decrypt', (image_path,))
        jid = self._job(fields, image_path, os.path.basename(image_path), on_status, stop, on_progress, on_trouble,
                        **({'hold_left': hold_left} if hold_left is not None else {}))
        z = os.path.join(out_dir, os.path.basename(image_path) + '.zip')
        os.makedirs(winpath.long_path(out_dir), exist_ok=True)
        self._fetch(self.job_key(fields, image_path), jid, z, stop, on_status)
        try:
            with zipfile.ZipFile(winpath.long_path(z)) as zf:
                infos = zf.infolist()
                if not infos:
                    raise BadResult('decrypt result is empty')
                if len(infos) > RESULT_MAX_ENTRIES or sum(i.file_size for i in infos) > RESULT_MAX_UNPACKED:
                    raise BadResult('decrypt result is too big')
                for i in infos:
                    n = i.filename.replace('\\', '/')
                    if n.startswith('/') or '..' in n.split('/') or ':' in n:
                        raise GarlicError('unsafe archive')
                zf.extractall(winpath.long_path(out_dir))
                top = infos[0].filename.split('/')[0]
        except zipfile.BadZipFile:
            raise BadResult('decrypt result is not a ZIP') from None
        finally:
            try:
                os.remove(winpath.long_path(z))
            except OSError:
                pass
        return os.path.join(out_dir, top)

    def _image_result(self, op, z, out_path):
        try:
            with zipfile.ZipFile(z) as zf:
                files = [i for i in zf.infolist() if not i.is_dir()]
                if len(files) != 1:
                    raise BadResult('unexpected %s result' % op)
                if files[0].file_size > RESULT_MAX_UNPACKED:
                    raise BadResult('%s result is too big' % op)
                data = zf.read(files[0])
        except zipfile.BadZipFile:
            raise BadResult('%s result is not a ZIP' % op) from None
        finally:
            try:
                os.remove(z)
            except OSError:
                pass
        if len(data) < 0x1000 or data[:2] == b'PK':
            raise BadResult('%s result is not a save image' % op)
        with open(out_path, 'wb') as f:
            f.write(data)
        return out_path

    def encrypt(self, workspace_zip, account_id_hex, out_path, on_status=None, *, stop=None, on_progress=None,
                on_trouble=None, hold_left=None):
        fields, _src = self._request('encrypt', (workspace_zip, account_id_hex))
        jid = self._job(fields, workspace_zip, 'workspace.zip', on_status, stop, on_progress, on_trouble,
                        **({'hold_left': hold_left} if hold_left is not None else {}))
        z = out_path + '.zip'
        self._fetch(self.job_key(fields, workspace_zip), jid, z, stop, on_status)
        return self._image_result('encrypt', z, out_path)

    def resign(self, image_path, account_id_hex, out_path, on_status=None, *, stop=None, on_progress=None, on_trouble=None,
               hold_left=None):
        fields, _src = self._request('resign', (image_path, account_id_hex))
        jid = self._job(fields, image_path, os.path.basename(image_path), on_status, stop, on_progress, on_trouble,
                        **({'hold_left': hold_left} if hold_left is not None else {}))
        z = out_path + '.zip'
        self._fetch(self.job_key(fields, image_path), jid, z, stop, on_status)
        return self._image_result('resign', z, out_path)

    def curl_version(self):
        if self._curl_version is None:
            try:
                r = subprocess.run([self.curl, '--version'], stdin=subprocess.DEVNULL, capture_output=True, timeout=10,
                                   env=curl_env(), creationflags=NOWIN)
                line = r.stdout.decode('utf-8', 'replace').strip().splitlines()[0] if r.stdout.strip() else ''
                self._curl_version = line if len(line) <= 240 else line[:240].rsplit(' ', 1)[0] + ' ...'
            except (subprocess.SubprocessError, OSError, IndexError):
                self._curl_version = ''
        return self._curl_version

    def diagnose(self, e, secrets=()):
        if isinstance(e, Redirected):
            said = 'curl exit code: 0, answer HTTP %d: a redirect, not followed (Save Garage never follows one)' % e.status
        elif isinstance(e, NetworkError) and e.exit is not None:
            said = 'curl exit code: %d' % e.exit
        elif isinstance(e, NetworkError):
            said = 'curl exit code: none (curl did not finish)'
        elif isinstance(e, OSError):
            said = 'curl exit code: none (curl could not be started: %s)' % (e.strerror or type(e).__name__)
        elif isinstance(e, subprocess.TimeoutExpired):
            said = 'curl exit code: none (curl did not finish in time)'
        elif e is None:
            said = 'curl exit code: 0, but no HTTP status in what it printed'
        else:
            said = 'curl exit code: none (%s)' % type(e).__name__
        lines = [said]
        err = '' if isinstance(e, Redirected) else (getattr(e, 'stderr', '') or '').strip()
        if err:
            lines.append('curl said: ' + ' / '.join(x.strip() for x in err.splitlines() if x.strip()))
        if isinstance(e, NetworkError) and e.exit == 43:
            lines.append('curl refused: ' + self.rejected_argument())
        ver = self.curl_version()
        lines.append('curl: %s (%s)' % (self.curl, ver or 'curl --version gave nothing'))
        lines += ['http: ' + n for n in http_notes()]
        said = scrub_net('\n'.join(x[:300] for x in lines), (self.key,) + tuple(secrets))
        if isinstance(e, Redirected):
            said = 'redirected to: %s\n%s' % (e.where, said)
        if self.proxy:
            scheme = self.proxy.split('://', 1)[0].lower() if '://' in self.proxy else 'http'
            how = 'yes, %s, from %s' % (re.sub(r'[^a-z0-9]', '', scheme)[:10] or '?', self.proxy_from or 'the environment')
        else:
            how = 'none' + (', ALL_PROXY is set (curl uses it)' if os.environ.get('ALL_PROXY') or os.environ.get('all_proxy') else '')
        bad = proxy_env_problems()
        if bad:
            how += '; ' + ', '.join('%s %s' % (n, 'cleaned for curl' if v else 'unusable, left out for curl') for n, v in sorted(bad.items()))
        return said + '\nproxy: ' + how

    def rejected_argument(self):
        key = (self.curl, self.user_agent, self.proxy)
        if getattr(self, '_rejected', (None,))[0] == key:
            return self._rejected[1]
        url = self.server + '/'
        rv = ' '.join(revoke_args(self.curl))
        stages = [('curl itself, before any option of Save Garage\'s%s' % (' but %s, which every request has' % rv if rv else ''), [], None),
                  ('the User-Agent (-A)', ['-A', self.user_agent], None)]
        if self.proxy:
            stages.append(('the proxy (-x; where it is set: the proxy line below)', ['-x', self.proxy], None))
        stages += [('the output options (-D)', list(ANSWER_ARGS), None),
                   ('the request headers (-X, -H)', ['-X', 'POST', '-H', 'Content-Type: application/json', '-H', 'Accept: application/json'], None),
                   ('the request body (-K)', ['-K', '-'], 'data-raw = "%s"\n' % json.dumps({'name': DEVICE_NAME}).replace('"', '\\"'))]
        args, conf, said = [], None, None
        for i, (what, more, c) in enumerate(stages):
            if i and not more:
                continue
            args, conf = args + more, c or conf
            if self._exit(args, url, conf) == 43:
                said = what
                if i == 0:
                    names = [n for n in PROXY_VARS if os.environ.get(n)]
                    env = dict(curl_env() or os.environ)
                    for n in names:
                        env.pop(n, None)
                    if names and self._exit(args, url, conf, env) != 43:
                        said = 'a proxy variable curl reads itself (%s)' % ', '.join(names)
                break
        said = said or 'none of the sign-in\'s arguments alone (exit 43 did not come back when they were tried again)'
        self._rejected = (key, said)
        return said

    def _exit(self, args, url, conf=None, env=None):
        cmd = [self.curl, '-q', '-sS'] + revoke_args(self.curl) + ['-o', os.devnull, '-m', '8', '--connect-timeout', '5'] + args + [url]
        try:
            return subprocess.run(cmd, input=(conf or '').encode('utf-8'), capture_output=True, timeout=12,
                                  env=env if env is not None else curl_env(), creationflags=NOWIN).returncode
        except (subprocess.SubprocessError, OSError):
            return None

    def _device(self, path, obj):
        secrets = [v for v in obj.values() if isinstance(v, str) and v != DEVICE_NAME]
        try:
            status, headers, body = self._curl(['-X', 'POST', '-H', 'Content-Type: application/json', '-H', 'Accept: application/json',
                                                self.server + path], timeout=40, key=False, data=json.dumps(obj))
        except Redirected as e:
            raise SignInError('redirected', e.status, detail=self.diagnose(e, secrets)) from None
        except (GarlicError, subprocess.SubprocessError, OSError) as e:
            why = 'tls_revocation_check' if revocation_error(e) else 'unreachable'
            raise SignInError(why, detail=self.diagnose(e, secrets)) from None
        if not 100 <= status <= 599:
            raise SignInError('unreachable', detail=self.diagnose(None, secrets))
        try:
            ans = json.loads(body)
        except ValueError:
            ans = None
        return status, headers, ans if isinstance(ans, dict) else None

    def sign_in(self, on_code, stop, name=DEVICE_NAME, limit=None, clock=time.monotonic, on_wait=None):
        limit = SIGNIN_LIMIT if limit is None else limit
        body = {'name': str(name)[:64]}
        status, headers, ans = self._device(CODE_PATH, body)
        if status == 429:
            wait = retry_after(headers.get('retry-after'), dates=True)
            if wait is None or wait > SIGNIN_RETRY_MAX:
                raise SignInError('rate_limited', status, wait=wait)
            if on_wait is not None:
                on_wait(wait)
            if stop.wait(wait):
                raise SignInError('cancelled')
            status, headers, ans = self._device(CODE_PATH, body)
            if status == 429:
                raise SignInError('rate_limited', status, wait=retry_after(headers.get('retry-after'), dates=True))
        start = clock()
        if not 200 <= status < 300:
            raise SignInError('rate_limited' if status == 429 else 'unavailable' if status >= 500 or _challenge(status, headers)
                              else 'bad_answer', status)
        a = ans or {}
        dc, uc, link = a.get('device_code'), a.get('user_code'), a.get('verification_uri')
        expires, interval = _seconds(a, 'expires_in', 1, 86400, SIGNIN_LIMIT), _seconds(a, 'interval', 0, 3600, SIGNIN_EVERY)
        if (ans is None or not isinstance(dc, str) or not DEVICE_CODE_RE.fullmatch(dc) or not isinstance(uc, str)
                or not USER_CODE_RE.fullmatch(uc) or not isinstance(link, str) or not link or expires is None or interval is None):
            raise SignInError('bad_answer', status)
        if not web_link(link):
            raise SignInError('bad_link', status)
        deadline = min(start + limit, clock() + expires)
        on_code(uc, link, max(0.0, deadline - clock()))
        interval, misses = max(SIGNIN_EVERY, interval), 0
        while True:
            if stop.wait(max(0.0, min(interval, deadline - clock()))):
                raise SignInError('cancelled')
            if clock() >= deadline:
                raise SignInError('expired')
            try:
                status, headers, ans = self._device('/api/v1/device/token', {'device_code': dc})
            except SignInError:
                misses += 1
                if misses >= SIGNIN_MISSES:
                    raise
                continue
            if stop.is_set():
                raise SignInError('cancelled')
            word = _word(ans)
            if status == 429 or word in SLOW_DOWN:
                interval, misses = max(interval + SIGNIN_SLOWER, retry_after(headers.get('retry-after')) or 0), 0
                continue
            if status >= 500:
                misses += 1
                if misses >= SIGNIN_MISSES:
                    raise SignInError('unavailable', status)
                continue
            misses = 0
            if word in PENDING:
                continue
            if 200 <= status < 300 and word == 'authorized':
                return _credentials(ans, status)
            if word in EXPIRED or status == 410:
                raise SignInError('expired', status)
            if word in DENIED or status == 403 and ans is not None:
                raise SignInError('refused', status)
            raise SignInError('bad_answer', status)

    def account(self, now=None, report=None):
        def tell(*a):
            if report is not None:
                try:
                    report.append(account_report(*a, now=now))
                except Exception:
                    pass
        try:
            status, _headers, body = self._curl(['-H', 'Accept: application/json', self.server + ACCOUNT_PATH], timeout=30)
        except NotSignedIn:
            raise
        except (GarlicError, subprocess.SubprocessError, OSError) as e:
            tell(None, None, e)
            return None
        if status != 200:
            tell(status)
            return None
        if len(body) > 65536:
            tell(None, None, 'an answer of %d bytes, more than an account takes' % len(body))
            return None
        try:
            ans = json.loads(body)
        except ValueError:
            tell(status, None)
            return None
        tell(status, ans)
        return parse_account(ans, now)

    HEDGES, HEDGE_AFTER, HEDGE_LAST, RETRY_AFTER = 2, 7, 20, 3
    ANSWER, RESEND_AFTER, SILENT = 5, 0.5, 2
    POLL = 1.0
    TICK = 0.25
    DERIVE_LIMIT = 42
    STATUSES = ('queued', 'running', 'done', 'failed')
    HOLD_FAST, HOLD_SILENT = 30, 45

    def key_poll(self, waited):
        return self.POLL if waited < self.HOLD_FAST else max(self.POLL, self.check_every(waited))

    def derive(self, client_hex, server_hex, timeout=None, on_request=None, on_status=None, wanted=None, hedges=None,
               on_queue=None):
        if not self.key:
            raise NotSignedIn()
        turn = self.line.current('transfer') if self.line is not None else None
        if turn is not None:
            turn.mark_started()
        hold = self.holds()
        hedges = self.HEDGES if hedges is None else max(1, int(hedges))
        if self.limited():
            left = self.limit_left()
            if on_status:
                on_status(0, 'rate_limited', left)
            raise RateLimited(429, left)
        start = time.monotonic()
        deadline = start + ((self.hold_limit() if hold else self.DERIVE_LIMIT) if timeout is None else timeout)
        result = {}; done = threading.Event(); stop = threading.Event(); lock = threading.Lock()
        reqs = []

        def tell(n, status, retry_after=None):
            with lock:
                r, now = reqs[n], time.monotonic()
                if status != r['status']:
                    r['status'], r['since'] = status, now
                if status == 'running' and r['running'] is None:
                    r['running'] = now
                elif status == 'queued':
                    r['running'] = None
            if on_status:
                on_status(n, status, retry_after)

        def check(args):
            return self._json(args, timeout=min(self.ANSWER + 10, max(11, deadline - time.monotonic() + 10)))

        def post(n):
            while True:
                try:
                    made = self._json(['-X', 'POST', self.server + '/api/v1/jobs', '-F', 'operation=ppr_derive',
                                       '-F', 'client_value=' + client_hex, '-F', 'server_value=' + server_hex],
                                      timeout=min(40, max(11, deadline - time.monotonic() + 10)))
                    if self.key_count is not None:
                        self.key_count.add()
                    return made
                except RateLimited as e:
                    wait = RATE_WINDOW if e.retry_after is None else e.retry_after
                    if not hold or time.monotonic() + wait >= deadline:
                        raise
                    with lock:
                        reqs[n]['answered'] = True
                    tell(n, 'rate_limited', e.retry_after)
                    if stop.wait(max(1, wait)):
                        return None

        def one(n):
            try:
                answered = False
                try:
                    j = post(n)
                    answered = True
                except NetworkError:
                    raise
                except Exception:
                    answered = True
                    raise
                finally:
                    with lock:
                        reqs[n]['answered'] = answered
                if j is None or stop.is_set():
                    return
                jid = j['job_id']
                tell(n, j.get('status') if j.get('status') in self.STATUSES else 'queued')
                made = heard = time.monotonic()
                every = self.POLL
                while not stop.wait(every):
                    every = self.POLL
                    try:
                        j = check([self.server + '/api/v1/jobs/' + jid])
                        s = j.get('status')
                        heard = time.monotonic()
                        if s == 'done':
                            tell(n, s)
                            if stop.is_set():
                                return
                            r = check([self.server + '/api/v1/jobs/%s/result' % jid])
                            out = bytes.fromhex(r['key1'] + r['key2'] + r['nonce1'] + r['nonce2'])
                            if len(out) != 40:
                                raise GarlicError('derive: keys of the wrong length')
                            with lock:
                                result.setdefault('v', out)
                            done.set()
                            return
                    except RateLimited as e:
                        if not hold:
                            raise
                        every = max(self.POLL, RATE_WINDOW if e.retry_after is None else e.retry_after)
                        continue
                    except (Unavailable, NetworkError) as e:
                        if hold and isinstance(e, Unavailable):
                            heard = time.monotonic()
                            every = max(self.POLL, self.HOLD_DOWN[0])
                            continue
                        tell(n, 'network')
                        if hold and time.monotonic() - heard >= self.HOLD_SILENT:
                            return
                        continue
                    if s in self.STATUSES:
                        tell(n, s)
                    if s == 'failed':
                        return
                    if hold and s == 'queued':
                        if on_queue:
                            pos, eta = self._queue_info(j)
                            if pos is not None or eta is not None:
                                on_queue(n, pos, eta)
                        every = self.key_poll(time.monotonic() - made)
            except GarlicRefused as e:
                with lock:
                    result.setdefault('refused', e)
                tell(n, e.reason, e.retry_after)
            except Exception as e:
                with lock:
                    result.setdefault('err', repr(e))
                tell(n, 'network')
            finally:
                with lock:
                    reqs[n]['over'] = time.monotonic()
                    if 'refused' in result and all(r['over'] for r in reqs):
                        done.set()

        def send():
            with lock:
                n = len(reqs)
                now = time.monotonic()
                reqs.append({'sent': now, 'status': None, 'since': now, 'running': None, 'over': None, 'answered': None})
            if on_request:
                on_request()
            threading.Thread(target=one, args=(n,), daemon=True).start()

        def silent_since(r):
            if r['answered']:
                return None
            since = r['sent'] + self.ANSWER
            return min(since, r['over']) if r['over'] else since

        def another(now):
            with lock:
                heard = any(r['answered'] for r in reqs)
                quiet = [] if heard else [s for s in map(silent_since, reqs) if s is not None and s <= now]
                if (len(reqs) - min(len(quiet), self.SILENT) >= hedges or now - start > self.HEDGE_LAST
                        or 'refused' in result or 'v' in result or self.limited()):
                    return None
                last = reqs[-1]
                since = silent_since(last) if not heard else None
                if since is not None and since <= now:
                    if deadline - now < self.ANSWER:
                        return None
                    return 'now' if now - since >= self.RESEND_AFTER else 'later'
                if last['over']:
                    return 'now' if now - last['over'] >= self.RETRY_AFTER else 'later'
                return 'now' if last['running'] is not None and now - last['running'] >= self.HEDGE_AFTER else 'later'
        send()
        try:
            while not done.is_set():
                now = time.monotonic()
                if now >= deadline or (wanted is not None and not wanted()):
                    break
                more = another(now)
                if more == 'now':
                    send()
                else:
                    with lock:
                        over = all(r['over'] for r in reqs)
                    if over and more is None:
                        break
                done.wait(min(self.TICK, max(0.01, deadline - now)))
        finally:
            stop.set()
        with lock:
            keys, refused, err = result.get('v'), result.get('refused'), result.get('err')
        if keys:
            return keys
        if refused:
            raise refused
        raise GarlicError('derive failed: ' + (err or 'timeout'))

def _first_why(e):
    text = str(e)
    if type(e).__module__ == 'localworker' and text:
        return text[len('network: '):] if text.startswith('network: ') else text
    return type(e).__name__

def still_waiting(c):
    try:
        ready, _, _ = select.select([c], [], [], 0)
        return not ready or c.recv(1, socket.MSG_PEEK) != b''
    except (OSError, ValueError):
        return False

NOT_CAPACITY = ('rate_limited', 'key_disabled', 'bad_request')

class OracleRelay:
    BUSY_IN_A_ROW, PAUSE = 2, 30
    FAILOVER_PRIMARY_WAIT = 12
    KEY_HEDGE_AFTER = 4
    HEDGES_WITH_FALLBACK = 1
    TICK = 0.05
    LOCAL_BUSY_FOR = 60
    garlic_up = None

    def __init__(self, garlic, log=lambda m: None, wait=None, local=None, local_allowed=None, first=None,
                 first_allowed=None):
        self.g = garlic; self.log = log; self.wait = wait
        self.local = local
        self.local_allowed = local_allowed
        self.first, self.first_allowed = first, first_allowed
        self.first_keys = 0
        self.derivations = Derivations()
        self._lock = threading.Lock(); self._busy = 0; self._paused_until = 0.0
        self._local_busy_until = 0.0
        self.local_keys = 0
        self.limits = getattr(garlic, 'limits', None)
        if self.limits is not None:
            try:
                self._paused_until = self.limits.load().get('relayPause', 0.0)
            except Exception:
                pass
        self.sock = socket.socket(); self.sock.bind(('127.0.0.1', 0)); self.sock.listen(8)
        self.port = self.sock.getsockname()[1]
        threading.Thread(target=self._loop, daemon=True).start()

    def _loop(self):
        while True:
            c, _ = self.sock.accept()
            threading.Thread(target=self._handle, args=(c,), daemon=True).start()

    def paused(self):
        with self._lock:
            return max(0.0, self._paused_until - time.monotonic())

    def _holds(self):
        try:
            return bool(self.g.holds())
        except Exception:
            return False

    def _asker_wait(self):
        w = self.wait
        return w() if callable(w) else w

    def _held(self, limit_only=False):
        left = 0 if limit_only else self.paused()
        if left:
            return 'held', left
        if self._holds() and self.g.limited():
            return 'rate_limited', self.g.limit_left()
        return None, 0

    def _hold(self, c, rec, limit_only=False):
        why, left = self._held(limit_only)
        if not why:
            return True
        rec.saw(0, why, math.ceil(left))
        while self._held(limit_only)[0]:
            if not still_waiting(c):
                return False
            time.sleep(Garlic.TICK)
        return still_waiting(c)

    def _queue_kw(self, rec):
        return {'on_queue': rec.queue} if self._holds() else {}

    def live(self, since):
        waiting = [x for x in (d.live() for d in self.derivations.since(since)) if x]
        return min(waiting, key=lambda x: x['started']) if waiting else None

    def _handle(self, c):
        try:
            d = b''
            while len(d) < 32:
                x = c.recv(32 - len(d))
                if not x:
                    return
                d += x
            rec = self.derivations.start()
            rec.asks = getattr(self, 'g', None)
            try:
                key = self._keys(c, d, rec)
            except Exception:
                if rec.end(False):
                    self.log(rec.summary())
                self._after(rec, False)
                return
            if rec.end(True):
                self.log(rec.summary(self._asker_wait()))
            self._after(rec, True)
            c.sendall(key)
        except Exception as e:
            self.log('key relay: %s' % type(e).__name__)
        finally:
            c.close()

    def _degraded(self):
        g = self.g
        if g.limited():
            return True
        health = getattr(g, 'health', None)
        state = health.state() if health is not None else None
        return bool(state and state['state'] == 'busy')

    def _local_ok(self):
        if self.local is None:
            return False
        try:
            return self.local_allowed is None or bool(self.local_allowed())
        except Exception:
            return False

    def _keep_pause(self, until):
        if self.limits is not None:
            try:
                self.limits.put('relayPause', until)
            except Exception:
                pass

    def _served_by_local(self, rec):
        rec.saw(0, 'local', getattr(self.local, 'SERVICE', None))
        with self._lock:
            self.local_keys += 1
            was = self._paused_until
            self._busy = 0; self._paused_until = 0.0
        if was:
            self._keep_pause(0.0)

    def _derive_local(self, c, d, rec, wanted=None):
        key = self.local.derive(d[:16].hex(), d[16:].hex(), wanted=wanted or (lambda: still_waiting(c)))
        self._served_by_local(rec)
        return key

    def _mark_busy(self, start):
        health = getattr(self.g, 'health', None)
        if health is not None:
            health.keys(max(Health.KEYS_SLOW, time.monotonic() - start), in_time=False)

    def _first_ok(self):
        if self.first is None:
            return False
        try:
            return self.first_allowed is None or bool(self.first_allowed())
        except Exception:
            return False

    def _derive_first(self, c, d, rec):
        key = self.first.derive(d[:16].hex(), d[16:].hex(), wanted=lambda: still_waiting(c))
        rec.saw(0, 'first', getattr(self.first, 'SERVICE', None))
        with self._lock:
            self.first_keys += 1
        return key

    def _keys(self, c, d, rec):
        if self._first_ok():
            try:
                return self._derive_first(c, d, rec)
            except Exception as e:
                self.log('Your PS5 gave no keys (%s), so %s' % (
                    _first_why(e), 'GarlicSaves is asked' if still_waiting(c) else 'the request ends'))
                if not still_waiting(c):
                    raise
                if self.local is self.first:
                    if not self._hold(c, rec):
                        raise GarlicError('held while GarlicSaves was busy')
                    return self.g.derive(d[:16].hex(), d[16:].hex(), on_request=rec.sent, on_status=rec.saw,
                                         wanted=lambda: still_waiting(c), **self._queue_kw(rec))
        if not self._local_ok():
            if not self._hold(c, rec):
                raise GarlicError('held while GarlicSaves was busy')
            return self.g.derive(d[:16].hex(), d[16:].hex(), on_request=rec.sent, on_status=rec.saw,
                                 wanted=lambda: still_waiting(c), **self._queue_kw(rec))
        if self.paused() or self._degraded():
            try:
                return self._derive_local(c, d, rec)
            except Exception as e:
                self._local_failed(e)
                if not still_waiting(c):
                    raise
        if self._holds() and self.g.limited():
            if not self._hold(c, rec, limit_only=True):
                raise GarlicError('held while GarlicSaves was busy')
        return self._race(c, d, rec)

    def _local_failed(self, error):
        if isinstance(error, (Unavailable, RateLimited)):
            with self._lock:
                self._local_busy_until = time.monotonic() + self.LOCAL_BUSY_FOR
        if isinstance(error, ClockRefused):
            self.log('Key service: %s' % error)

    def _skip_busy_local(self):
        with self._lock:
            busy = time.monotonic() < self._local_busy_until
        if not busy or self.garlic_up is None:
            return False
        try:
            return bool(self.garlic_up())
        except Exception:
            return False

    def _race(self, c, d, rec):
        start = time.monotonic()
        lock = threading.Lock()
        box = {}
        hedge = threading.Event()

        def wanted():
            with lock:
                return 'key' not in box and still_waiting(c)

        def saw(n, status, retry_after=None):
            rec.saw(n, status, retry_after)
            if status in ('network', 'failed') + NOT_CAPACITY:
                hedge.set()

        def run(which, fn):
            try:
                k = fn()
                with lock:
                    if 'key' not in box:
                        box['key'], box['by'] = k, which
            except BaseException as e:
                with lock:
                    box[which[0] + 'err'] = e
            finally:
                with lock:
                    box[which[0] + 'done'] = True

        hold = self._holds()
        threading.Thread(target=run, daemon=True, args=('garlic', lambda: self.g.derive(
            d[:16].hex(), d[16:].hex(), timeout=None if hold else self.FAILOVER_PRIMARY_WAIT, on_request=rec.sent,
            on_status=saw, wanted=wanted, hedges=self.HEDGES_WITH_FALLBACK,
            **self._queue_kw(rec)))).start()
        local_started = skipped = False
        while True:
            with lock:
                got, gdone, ldone = 'key' in box, box.get('gdone'), box.get('ldone')
            if got or (gdone and (ldone or not local_started and not self._local_ok())) or (local_started and gdone and ldone):
                break
            if not still_waiting(c):
                break
            slow_only = not gdone and not hedge.is_set()
            if (not local_started and (gdone or hedge.is_set() or time.monotonic() - start >= self.KEY_HEDGE_AFTER)
                    and slow_only and not skipped and self._local_ok() and self._skip_busy_local()):
                skipped = True
                self.log('Key service: no keys from GarlicSaves after %d s, but %s was busy a moment ago and GarlicSaves '
                         'is taking jobs, so only GarlicSaves is asked unless it fails'
                         % (self.KEY_HEDGE_AFTER, getattr(self.local, 'SERVICE', 'the fallback')))
            if (not local_started and (gdone or hedge.is_set() or time.monotonic() - start >= self.KEY_HEDGE_AFTER)
                    and not (slow_only and skipped) and self._local_ok()):
                local_started = True
                why = ('GarlicSaves gave no keys' if gdone else "GarlicSaves' request failed" if hedge.is_set()
                       else 'no keys from GarlicSaves after %d s' % self.KEY_HEDGE_AFTER)
                self.log('Key service: %s, so %s is asked too' % (why, getattr(self.local, 'SERVICE', 'the fallback')))
                threading.Thread(target=run, daemon=True, args=('local', lambda: self.local.derive(
                    d[:16].hex(), d[16:].hex(), wanted=wanted))).start()
            time.sleep(self.TICK)
        with lock:
            key, by, gerr, lerr = box.get('key'), box.get('by'), box.get('gerr'), box.get('lerr')
        if lerr is not None:
            self._local_failed(lerr)
        if key is not None and by == 'garlic':
            return key
        self._mark_busy(start)
        if key is not None:
            self._served_by_local(rec)
            return key
        raise gerr or lerr or GarlicError('derive: no keys before the asker gave up')

    def _after(self, rec, answered):
        if rec.by_local:
            return
        wait = self._asker_wait()
        in_time = answered and (wait is None or rec.seconds < wait)
        busy = not in_time and (answered or rec.reason() not in NOT_CAPACITY + ('held',)) and rec.seconds >= Health.KEYS_SLOW
        health = getattr(self.g, 'health', None)
        if health is not None and (in_time or busy):
            health.keys(rec.seconds, in_time)
        if in_time:
            self.g.limit_seen = None
        paused = None
        with self._lock:
            if in_time:
                self._busy = 0
            elif busy:
                self._busy += 1
                if self._busy >= self.BUSY_IN_A_ROW:
                    self._busy, self._paused_until = 0, time.monotonic() + self.PAUSE
                    paused = self._paused_until
        if paused is not None:
            self._keep_pause(paused)
            self.log('Key service: GarlicSaves was too busy for %d tries in a row, so Save Garage asks it nothing '
                     'for %d s' % (self.BUSY_IN_A_ROW, self.PAUSE))

class _Runner:

    def __init__(self, name, private, reason=None, early=False):
        self.name, self.private, self.reason, self.early = name, private, reason, early
        self.stop = threading.Event()
        self.started = time.monotonic()
        self.outcome = None
        self.checked = None
        self.handled = False
        self.parked = False

def _discard(path):
    if not path:
        return
    for p in (path, path + '.zip'):
        try:
            if os.path.isdir(p) and not os.path.islink(p):
                shutil.rmtree(p, ignore_errors=True)
            else:
                os.remove(p)
        except OSError:
            pass

BACK_WHY = {'kept': 'to check its job from before (no new job)',
            'open': 'which is taking jobs again',
            'priority': "where your account's Priority still applies (GarlicSaves' workers are online)",
            'workers': "whose workers are online (whether the account has Priority isn't known yet)"}

AGAIN_WHY = {'priority': "asking GarlicSaves again: its limit is over and the account has Priority",
             'open': 'asking GarlicSaves again: its limit is over and its free queue is open',
             'reopening': 'asking GarlicSaves again: its limit is over and its free queue is due to reopen',
             'closed': "asking GarlicSaves again: its free queue still reads closed, but it hasn't been asked for %d min",
             'unknown': "asking GarlicSaves again: its limit is over (its stats can't be read right now)"}

class FailoverGarlic:
    RETRYABLE = (RateLimited, Unavailable, NetworkError, JobTimedOut, BadResult, ResultPending)
    WORKER_FAILED = ('populated CoW image',)
    EARLY_HOLD = 300
    HEDGE_AFTER = 15
    SEND_HEDGE = 30
    EARLY_AFTER = 60
    LONG_QUEUE = 3
    LONG_ETA = 45
    RUN_HEDGE = 120
    PRIMARY_DELAY = 30
    STATUS_EVERY = 10
    TICK = 0.1
    BACKUP_TRIES = 2
    NOT_FREE = ('busy', 'queued', 'down', 'off')
    SWITCH_AFTER = 45
    SWITCH_UNKNOWN = 180
    MIN_SIDE = 30
    BACKS = 2
    UP_EVERY = 30
    ROUTES = ('open', 'priority', 'workers')
    FRONT_EVERY_MAX = 300
    BACKUP_EVERY = 30
    BACKUP_CAP = 8
    BACKUP_JITTER = 0.25
    LIMIT_GAP = RATE_WINDOW
    CLOSED_EVERY = 300
    UNKNOWN_EVERY = 120

    def __init__(self, primary, fallback, allowed=None, notify=None, first=None, garlic_up=None, priority=None,
                 garlic_stats=None):
        self.primary, self.fallback = primary, fallback
        self.garlic_stats = garlic_stats
        self._stats = {'value': None, 'at': None, 'busy': False}
        self.allowed, self.notify = allowed, notify
        self.first = first
        self.garlic_up = garlic_up
        self.priority = priority
        self._up = {'value': None, 'at': None, 'busy': False}
        self.failovers = {'decrypt': 0, 'encrypt': 0, 'resign': 0}
        self.early_hold_until = 0.0
        self._silent = None
        self._lock = threading.Lock()
        self._gate = threading.Semaphore(1)
        self._status = {'value': None, 'at': None, 'busy': False}

    def _tell(self, op, phase, error):
        if self.notify is not None:
            try:
                self.notify(op, phase, error)
            except Exception:
                pass

    def _can_failover(self):
        return self.fallback is not None and (self.allowed is None or self.allowed())

    def _early_ok(self):
        with self._lock:
            held = time.monotonic() < self.early_hold_until
        return not held and self._can_failover()

    def _hold_early(self):
        with self._lock:
            self.early_hold_until = time.monotonic() + self.EARLY_HOLD

    def backup_state(self):
        fn = getattr(self.fallback, 'status', None)
        if fn is None:
            return 'unknown'
        now = time.monotonic()
        with self._lock:
            st = self._status
            fresh = st['at'] is not None and now - st['at'] < self.STATUS_EVERY
            if fresh or st['busy']:
                return st['value']
            st['busy'] = True

        def ask():
            try:
                v = fn()
            except Exception:
                v = 'unknown'
            with self._lock:
                self._status.update(value=v if v in self.NOT_FREE + ('idle', 'unknown') else 'unknown',
                                    at=time.monotonic(), busy=False)
        threading.Thread(target=ask, daemon=True).start()
        return st['value']

    @classmethod
    def _route(cls, v):
        if v is True:
            return 'open'
        return v if isinstance(v, str) and v in cls.ROUTES else None

    def _garlic_looks_up(self):
        fn = self.garlic_up
        if fn is None:
            return None
        now = time.monotonic()
        with self._lock:
            st = self._up
            if st['busy'] or (st['at'] is not None and now - st['at'] < self.UP_EVERY):
                return st['value']
            st['busy'] = True

        def ask():
            try:
                v = self._route(fn())
            except Exception:
                v = None
            with self._lock:
                self._up.update(value=v, at=time.monotonic(), busy=False)
        threading.Thread(target=ask, daemon=True).start()
        return st['value']

    def _garlic_route_now(self):
        fn = self.garlic_up
        if fn is None:
            return None
        with self._lock:
            st = dict(self._up)
        if st['at'] is not None and time.monotonic() - st['at'] < self.UP_EVERY:
            return st['value']
        try:
            v = self._route(fn())
        except Exception:
            v = None
        with self._lock:
            self._up.update(value=v, at=time.monotonic())
        return v

    def _garlic_first(self):
        fn = self.priority
        if fn is None:
            return False
        try:
            p = fn()
        except Exception:
            return False
        if p is True:
            return True
        return p is None and self._garlic_route_now() is not None

    def _has_priority(self):
        try:
            return self.priority is not None and self.priority() is True
        except Exception:
            return False

    def _fallback_names(self):
        try:
            names = getattr(self.fallback, 'SERVICES', None)
            if names is not None:
                return [n for n in names if n]
        except Exception:
            pass
        one = getattr(self.fallback, 'SERVICE', None)
        return [one] if one else []

    @staticmethod
    def _name_list(names):
        names = [n for n in names if n]
        if not names:
            return "Save Garage's backup service"
        if len(names) == 1:
            return names[0]
        return ', then '.join(names)

    def _holds(self):
        try:
            return isinstance(self.primary, Garlic) and bool(self.primary.holds())
        except Exception:
            return False

    def _limited(self):
        try:
            return bool(self.primary.limited())
        except Exception:
            return False

    @staticmethod
    def _queue_view(d, at):
        if not isinstance(d, dict) or not d.get('ok') or d.get('closed') is None:
            return None
        closed = d.get('closed') is True or d.get('cooldown') is True
        reopen = d.get('reopenIn')
        age = d.get('age') if isinstance(d.get('age'), (int, float)) else 0
        return {'closed': closed, 'waiting': d.get('freeQueued') if isinstance(d.get('freeQueued'), int) else None,
                'reopen_at': at - age + reopen if closed and isinstance(reopen, (int, float)) else None}

    def free_queue(self, now=False):
        fn = self.garlic_stats
        if fn is None:
            return None
        t = time.monotonic()
        with self._lock:
            st = dict(self._stats)
            fresh = st['at'] is not None and t - st['at'] < self.UP_EVERY
            go = not fresh and not st['busy']
            if go and not now:
                self._stats['busy'] = True
        if fresh or (not go and not now):
            return self._queue_view(st['value'], st['at']) if st['at'] is not None else None

        def ask():
            try:
                v = fn()
            except Exception:
                v = None
            with self._lock:
                self._stats.update(value=v, at=time.monotonic(), busy=False)
            return v
        if now:
            v = ask()
            return self._queue_view(v, time.monotonic())
        threading.Thread(target=ask, daemon=True).start()
        return self._queue_view(st['value'], st['at']) if st['at'] is not None else None

    def _garlic_again(self, now, last_end, fq):
        if self._limited():
            return None
        since = math.inf if last_end is None else now - last_end
        if since < self.LIMIT_GAP:
            return None
        if self._has_priority():
            return 'priority'
        if fq is None:
            return 'unknown' if since >= self.UNKNOWN_EVERY else None
        if not fq['closed']:
            return 'open'
        if fq['reopen_at'] is not None and now >= fq['reopen_at']:
            return 'reopening'
        return 'closed' if since >= self.CLOSED_EVERY else None

    def _kept(self, op, args):
        fn = getattr(self.primary, 'kept_for', None) if isinstance(self.primary, Garlic) else None
        try:
            return fn(op, args) if fn is not None else None
        except Exception:
            return None

    def _prefer_backup(self, outage):
        seconds = getattr(self.primary, 'OUTAGE_BACKOFF', None) if outage else None
        if seconds is not None:
            try:
                return self.primary.set_queue_busy(True, seconds)
            except TypeError:
                pass
        self.primary.set_queue_busy(True)

    def _worker_failed(self, e):
        return isinstance(e, JobFailed) and any(t in str(e) for t in self.WORKER_FAILED)

    @staticmethod
    def _key_refused(e):
        return isinstance(e, KeyDisabled)

    def _failover_error(self, e):
        return isinstance(e, self.RETRYABLE) or self._worker_failed(e) or self._key_refused(e)

    GARLIC_WAIT = (RateLimited, Unavailable, NetworkError, JobTimedOut, ResultPending)
    PRIO_SILENT = 300
    PRIO_GAP = 600

    def _heard(self, e=None):
        now = time.monotonic()
        with self._lock:
            if not isinstance(e, NetworkError):
                self._silent = None
            elif not isinstance(e, Redirected):
                old = self._silent
                since = old['since'] if old is not None and now - old['last'] < self.PRIO_GAP else now
                self._silent = {'since': since, 'last': now}

    def _unreachable(self):
        with self._lock:
            s = self._silent
        return s is not None and s['last'] - s['since'] >= self.PRIO_SILENT

    def _garlic_only(self, e):
        return self._has_priority() and (e is None or isinstance(e, self.GARLIC_WAIT)) and not (
            isinstance(e, NetworkError) and self._unreachable())

    def _backup_for(self, e):
        return self._can_failover() and not self._garlic_only(e)

    def _run_simple(self, op, args, kw):
        try:
            return getattr(self.primary, op)(*args, **kw)
        except self.RETRYABLE as e:
            if not self._can_failover():
                raise
            return self._run_fallback(op, args, kw, e)
        except (JobFailed, KeyDisabled) as e:
            if not self._can_failover() or not (self._key_refused(e) or any(t in str(e) for t in self.WORKER_FAILED)):
                raise
            try:
                return self._run_fallback(op, args, kw, e)
            except Cancelled:
                raise
            except Exception:
                raise e from None

    def _run_fallback(self, op, args, kw, reason):
        with self._lock:
            self.failovers[op] += 1
        self._tell(op, 'start', reason)
        try:
            out = getattr(self.fallback, op)(*args, **kw)
        except Exception as e:
            self._tell(op, 'failed', e)
            raise
        self._tell(op, 'done', None)
        return out

    def _run(self, op, args, kw):
        kw = dict(kw)
        check = kw.pop('check', None)
        progress = kw.pop('on_progress', None)
        if self.first:
            return self._run_first(op, list(args), kw, check, progress)
        if not isinstance(self.primary, Garlic):
            return self._run_simple(op, args, kw)
        if not self._can_failover():
            if progress is not None:
                kw['on_progress'] = lambda info: self._report(progress, 'garlic', info)
            out = getattr(self.primary, op)(*args, **kw)
            if check is not None:
                check(out)
            return out
        return self._race(op, list(args), kw, check, progress)

    def _first_now(self):
        if self.first is True:
            return True
        try:
            return callable(self.first) and bool(self.first())
        except Exception:
            return False

    def _to_fallback(self, op, args, kw, check, progress):
        kw = dict(kw)
        fb = self.fallback
        if isinstance(fb, FailoverGarlic):
            if check is not None:
                kw['check'] = check
            if progress is not None:
                kw['on_progress'] = progress
            return getattr(fb, op)(*args, **kw)
        if isinstance(fb, Garlic) and progress is not None:
            kw['on_progress'] = lambda info: self._report(progress, 'garlic', info)
        out = getattr(fb, op)(*args, **kw)
        if check is not None:
            check(out)
        return out

    def _run_first(self, op, args, kw, check, progress):
        at = 1 if op == 'decrypt' else 2
        name = 'out_dir' if op == 'decrypt' else 'out_path'
        if len(args) <= at:
            args += [None] * (at + 1 - len(args))
            args[at] = kw.pop(name)
        if not self._first_now():
            return self._to_fallback(op, args, kw, check, progress)
        final = str(args[at])
        tag = uuid.uuid4().hex[:12]
        if op == 'decrypt':
            private = os.path.join(final, '.sg-own-%s' % tag)
        else:
            folder, base = os.path.split(final)
            private = os.path.join(folder, '.%s.sg-own-%s' % (base, tag))
        a = list(args); a[at] = private
        own_kw = {k: v for k, v in kw.items() if k == 'on_status'}
        if progress is not None:
            self._report(progress, 'worker', {'status': 'running'})
        box, lock, done = {'gone': False}, threading.Lock(), threading.Event()

        def run():
            try:
                box['val'] = getattr(self.primary, op)(*a, **own_kw)
            except BaseException as e:
                box['err'] = e
            finally:
                with lock:
                    done.set()
                    gone = box['gone']
                if gone:
                    _discard(private)
        threading.Thread(target=run, daemon=True).start()
        stop = getattr(self.fallback, 'stop', None)
        while not done.wait(self.TICK):
            if isinstance(stop, threading.Event) and stop.is_set():
                with lock:
                    box['gone'] = True
                    finished = done.is_set()
                if finished:
                    _discard(private)
                raise Cancelled()
        error, checked = box.get('err'), None
        if error is None:
            val = box['val']
            try:
                if check is not None:
                    check(val)
            except Cancelled:
                _discard(private)
                raise
            except BaseException as e:
                checked, error = e, ResultRefused('worker', e)
            else:
                try:
                    val = self._place(op, val, final)
                finally:
                    _discard(private)
                self._tell(op, 'own', None)
                return val
        _discard(private)
        if not isinstance(error, Exception) or isinstance(error, Cancelled):
            raise error
        if not self._can_failover():
            raise checked if checked is not None else error
        with self._lock:
            self.failovers[op] += 1
        self._tell(op, 'start', error)
        try:
            out = self._to_fallback(op, args, kw, check, progress)
        except Exception as e:
            self._tell(op, 'failed', e)
            raise
        self._tell(op, 'done', None)
        return out

    @staticmethod
    def _place(op, val, final):
        if op == 'decrypt':
            top = os.path.basename(os.path.normpath(val))
            dest = os.path.join(final, top)
            if os.path.isdir(dest):
                shutil.copytree(val, dest, dirs_exist_ok=True)
            else:
                os.replace(val, dest)
            return dest
        os.replace(val, final)
        return final

    @staticmethod
    def _report(progress, service, info, backup=False, back=False, wait=None, again=None):
        try:
            progress(dict({'service': service, 'status': (info or {}).get('status'), 'position': (info or {}).get('position'),
                           'eta': (info or {}).get('eta'), 'waited': (info or {}).get('waited'), 'backup': backup},
                          **({'back': True} if back else {}),
                          **({'backWhy': back} if back in ('priority', 'workers') else {}),
                          **({'wait': dict(wait)} if wait else {}),
                          **({'backupIn': again} if wait and again is not None else {})))
        except Exception:
            pass

    def _race(self, op, args, kw, check, progress):
        at = 1 if op == 'decrypt' else 2
        name = 'out_dir' if op == 'decrypt' else 'out_path'
        if len(args) <= at:
            args += [None] * (at + 1 - len(args))
            args[at] = kw.pop(name)
        final = str(args[at])
        tag = uuid.uuid4().hex[:12]

        def private(who):
            if op == 'decrypt':
                return os.path.join(final, '.sg-%s-%s' % (who, tag))
            folder, base = os.path.split(final)
            return os.path.join(folder, '.%s.sg-%s-%s' % (base, who, tag))

        lock, changed = threading.Lock(), threading.Event()
        race = {'closed': False, 'winner': None, 'progress': {}, 'trouble': None, 'order': [], 'tries': 0, 'all': [],
                'backs': 0, 'primary_end': None, 'backup_busy': False, 'back_why': None, 'wait': None, 'front': None,
                'prio_said': False, 'fallback_now': None,
                'backoff': Backoff(self.BACKUP_EVERY, self.BACKUP_EVERY * self.BACKUP_CAP, self.BACKUP_JITTER)}
        runners = {}
        user_stop = getattr(self.primary, 'stop', None)
        backup_kw = {k: v for k, v in kw.items() if k == 'on_status'}
        say = kw.get('on_status')

        def prio_kept():
            if say is not None and not race['prio_said']:
                race['prio_said'] = True
                say("your account has GarlicSaves Priority, so this %s stays on GarlicSaves and does not use Save "
                    "Garage's backup service (that backup pool is kept for players without Priority); GarlicSaves "
                    "waits out a busy or slow queue within the wait you allow. Only when GarlicSaves gives no answer at all "
                    "for %d min does the backup service help" % (op, max(1, round(self.PRIO_SILENT / 60))))

        def backup_status(text):
            if 'busy' in str(text):
                race['backup_busy'] = True
            m = FRONT_SAID.search(str(text))
            if m:
                race['backup_busy'] = True
                front_seen(int(m.group(1)))
            if say is not None:
                say(text)

        def front_seen(status):
            with lock:
                f = race['front']
                race['front'] = {'status': status, 'since': f['since'] if f else time.monotonic(), 'n': f['n'] if f else 0}

        def front_over(now):
            with lock:
                f = race['front']
            return FrontDown(f['status'], now - f['since']) if f else None

        backup_kw['on_status'] = backup_status
        stoppable = getattr(self.fallback, 'STOPPABLE', False)
        is_chain = hasattr(self.fallback, 'SERVICES')

        def on_member(name):
            with lock:
                race['fallback_now'] = name
            changed.set()

        def finish(r, outcome):
            with lock:
                r.outcome = outcome
                race['order'].append(r)
                closed = race['closed']
                if r.name == 'garlic':
                    race['primary_end'] = time.monotonic()
            if closed:
                _discard(r.private)
            changed.set()

        def run(r, call):
            try:
                val = call()
            except BaseException as e:
                if r.name == 'garlic' and isinstance(e, GarlicError) and not isinstance(e, ResultPending):
                    self._heard(e)
                return finish(r, ('err', e))
            if r.name == 'garlic':
                self._heard()
            if check is not None:
                try:
                    check(val)
                except Cancelled:
                    return finish(r, ('err', Cancelled()))
                except BaseException as e:
                    r.checked = e
                    return finish(r, ('err', ResultRefused(r.name, e)))
            finish(r, ('ok', val))

        def start_primary(hold_left=None):
            r = runners['primary'] = _Runner('garlic', private('garlic'))
            race['all'].append(r)
            a = list(args); a[at] = r.private
            with lock:
                race['progress'], race['trouble'] = {}, None

            def prog(info):
                if info.get('job') or info.get('sent'):
                    self._heard()
                with lock:
                    race['progress'] = dict(info)
                changed.set()

            def trouble(e):
                self._heard(e)
                with lock:
                    race['trouble'] = e
                changed.set()
            pkw = dict(kw, stop=r.stop, on_progress=prog, on_trouble=trouble)
            if hold_left is not None and not math.isinf(hold_left):
                pkw['hold_left'] = max(1.0, hold_left)
            threading.Thread(target=run, args=(r, lambda: getattr(self.primary, op)(*a, **pkw)), daemon=True).start()

        def start_backup(reason, early, once=False):
            race['tries'] += 1
            r = runners['backup'] = _Runner('backup', private('backup') + '-%d' % race['tries'], reason, early)
            race['all'].append(r)
            with self._lock:
                self.failovers[op] += 1
            self._tell(op, 'start', reason)
            a = list(args); a[at] = r.private
            bkw = dict(backup_kw)
            if (early or once) and getattr(self.fallback, 'BUSY_TRIES', None):
                bkw['busy_tries'] = 1
            if stoppable:
                bkw['stop'] = r.stop
            if is_chain:
                bkw['on_member'] = on_member

            def call():
                try:
                    return getattr(self.fallback, op)(*a, **bkw)
                finally:
                    self._gate.release()
            threading.Thread(target=run, args=(r, call), daemon=True).start()

        def gate(blocking):
            if not blocking:
                return self._gate.acquire(blocking=False)
            while not self._gate.acquire(timeout=self.TICK):
                if user_stop is not None and user_stop.is_set():
                    raise Cancelled()
            return True

        def win(r):
            with lock:
                race['closed'], race['winner'] = True, r
                done = [x for x in runners.values() if x is not r and x.outcome is not None]
                still = [x for x in runners.values() if x is not r and x.outcome is None]
            for x in runners.values():
                if x is not r:
                    x.stop.set()
            for x in done:
                _discard(x.private)
            val = r.outcome[1]
            try:
                val = self._place(op, val, final)
            finally:
                _discard(r.private)
            if r.name == 'backup':
                self._tell(op, 'done', None)
                primary = runners.get('primary')
                if primary is None or primary.outcome is not None:
                    drop = getattr(self.primary, 'drop_kept', None)
                    if drop is not None and isinstance(self.primary, Garlic):
                        drop(op, args)
                down = race['trouble'] is not None or (primary is not None and primary.outcome is not None and
                                                        isinstance(primary.outcome[1], (Unavailable, NetworkError, ResultPending)))
                if r.early and primary is not None and race['progress'].get('status') in ('queued', 'pending', 'sending', None):
                    self._prefer_backup(down or race['progress'].get('status') in ('sending', None))
                elif not r.early and down:
                    self._prefer_backup(True)
            elif any(x.name == 'backup' for x in still):
                self._tell(op, 'superseded', None)
            return val

        def hedge_reason(now, t0):
            with lock:
                prog, trouble = dict(race['progress']), race['trouble']
            st, waited = prog.get('status'), prog.get('waited') or 0
            found = []
            if trouble is not None:
                why = ('GarlicSaves answered HTTP %d' % trouble.status if isinstance(trouble, Unavailable)
                       else 'GarlicSaves is limiting requests' if isinstance(trouble, RateLimited)
                       else 'no answer from GarlicSaves')
                found.append((QueueBusy(why + ', asking it again meanwhile'), 'free'))
            if st in (None, 'sending'):
                sending = now - t0
                if sending >= self.SEND_HEDGE:
                    found.append((QueueBusy('no job ID from GarlicSaves after %d s' % round(sending)),
                                  'free' if sending >= self.EARLY_AFTER else 'idle'))
            elif st in ('queued', 'pending'):
                pos, eta = prog.get('position'), prog.get('eta')
                if pos is not None and pos >= self.LONG_QUEUE:
                    found.append((QueueBusy('number %d in its queue' % pos), 'free'))
                elif eta is not None and eta >= self.LONG_ETA:
                    found.append((QueueBusy('about %d s before it starts' % eta), 'free'))
                if waited >= self.HEDGE_AFTER:
                    found.append((QueueBusy('still queued after %d s' % round(waited)),
                                  'free' if waited >= self.EARLY_AFTER else 'idle'))
            elif st == 'running' and (prog.get('running') or 0) >= self.RUN_HEDGE:
                found.append((QueueBusy('still on its worker after %d s' % round(prog['running'])), 'idle'))
            if not found:
                return None
            state = self.backup_state()
            return next((why for why, need in found if state == 'idle' or (need == 'free' and state == 'unknown')), None)

        def failure(r):
            e = r.outcome[1]
            return r.checked if r.checked is not None else e

        def lost(e):
            return isinstance(e, (NetworkError, Unavailable, ResultPending)) and not isinstance(e, RateLimited)

        def key_off():
            primary = runners.get('primary')
            return primary is not None and primary.outcome is not None and self._key_refused(primary.outcome[1])

        def back_reason(now):
            backup, primary = runners.get('backup'), runners.get('primary')
            if backup is None or backup.outcome is not None or backup.early or race['backs'] >= self.BACKS:
                return None
            if primary is not None and primary.outcome is None:
                return None
            if key_off():
                return None
            if now - backup.started < self.SWITCH_AFTER:
                return None
            if primary is not None and race['primary_end'] is not None and now - race['primary_end'] < self.MIN_SIDE:
                return None
            if not (race['backup_busy'] or self.backup_state() in ('busy', 'queued', 'down')):
                return None
            if self._kept(op, args) is not None:
                return 'kept'
            route = self._garlic_looks_up()
            if route in ('open', 'priority'):
                return route
            if route == 'workers' and now - backup.started >= self.SWITCH_UNKNOWN:
                return 'workers'
            return None

        def held_why(e, fq):
            if not hold or isinstance(e, (ResultPending, JobTimedOut)):
                return None
            if self._worker_failed(e) or self._key_refused(e):
                return 'worker'
            if e is not None and not isinstance(e, (RateLimited, Unavailable, NetworkError)):
                return None
            if fq is not None and fq['closed'] and not self._has_priority():
                return 'closed'
            if isinstance(e, RateLimited) or self._limited():
                return 'limited'
            return None

        def backup_busy(r, e):
            return (isinstance(e, (Unavailable, NetworkError)) and r.checked is None and 'switched off' not in str(e)
                    and self._can_failover())

        def waited_for(why, fq):
            if why == 'closed':
                n = fq.get('waiting') if fq else None
                return "GarlicSaves' free queue to reopen" + (', %d waiting in it' % n if n is not None else '')
            if why == 'worker':
                if key_off():
                    return "the backup service to be free, as GarlicSaves turned down the sign-in for this %s" % op
                return "the backup service to be free, as GarlicSaves' worker couldn't finish this %s" % op
            return "GarlicSaves' limit to pass"

        def wait_words(why, fq):
            if why == 'closed':
                n = fq.get('waiting') if fq else None
                return "GarlicSaves' free queue is closed" + (' (%d waiting)' % n if n is not None else '')
            left = self.primary.limit_left() if self._limited() else 0
            return 'GarlicSaves is limiting requests' + (' (for about %d s more)' % left if left else '')

        def start_wait(why, fq, now):
            gap = backup_gap(runners.get('backup'))
            if race['wait'] is None:
                race['wait'] = {'why': why, 'since': now, 'backup_next': now + gap,
                                'waiting': (fq or {}).get('waiting')}
                until = ('until you cancel (the queue-wait setting has no limit)' if math.isinf(limit) else
                         'for up to %d min in all (the queue-wait setting)' % max(1, round(limit / 60)))
                every = ('checking its status every %d s at first, then less often while it stays busy, and sending '
                         'the save only once it has a free place' % self.BACKUP_EVERY)
                if why == 'worker':
                    first = ("GarlicSaves turned down the sign-in for this %s (HTTP %d)" % (op, failure(
                        runners['primary']).status) if key_off() else
                        "GarlicSaves' worker couldn't finish this %s (its last step)" % op)
                    return self._tell(op, 'wait', FreeWait(
                        "%s and Save Garage's backup service is busy, so this %s keeps waiting for the backup service "
                        "%s, %s" % (first, op, until, every)))
                names = self._fallback_names()
                if len(names) > 1:
                    self._tell(op, 'wait', FreeWait(
                        "%s and Save Garage's other save services are busy too, so this %s keeps waiting and Save "
                        "Garage keeps trying them in turn (%s) and cycling back to the first %s: %s, and GarlicSaves "
                        "is asked again once its limit is over and its free queue is open; the first good result is "
                        "used" % (wait_words(why, fq), op, self._name_list(names), until, every)))
                else:
                    self._tell(op, 'wait', FreeWait(
                        "%s and Save Garage's backup service is busy too, so this %s keeps waiting and Save Garage tries both "
                        "%s: GarlicSaves again once its limit is over and its free queue is open, the backup service %s; "
                        "the first good result is used" % (wait_words(why, fq), op, until, every)))
            else:
                race['wait'].update(why=why, backup_next=now + gap)

        def backup_gap(r):
            e = r.outcome[1] if r is not None and r.outcome is not None else None
            if getattr(e, 'after_free', False):
                race['backoff'].reset()
            gap = race['backoff'].next()
            least = getattr(e, 'retry_after', None)
            return max(gap, least) if isinstance(least, (int, float)) and not isinstance(least, bool) else gap

        def go_back(why):
            race['backs'] += 1
            race['back_why'] = why
            text = "Save Garage's backup service is busy, so Save Garage went back to GarlicSaves, " + BACK_WHY[why]
            self._tell(op, 'back', QueueBusy(text))
            start_primary()

        t0 = time.monotonic()
        hold = self._holds()
        limit = self.primary.hold_limit() if hold else 0.0
        deadline = t0 + limit
        last_emit = (None, 0.0)
        if self._kept(op, args) is None and self.primary.queue_busy() and self._early_ok() and not self._garlic_first() \
                and self.backup_state() not in self.NOT_FREE and gate(False):
            start_backup(QueueBusy('its queue was backed up a moment ago'), early=True)
        else:
            start_primary()
        try:
            while True:
                if user_stop is not None and user_stop.is_set():
                    raise Cancelled()
                with lock:
                    ended = sorted((r for r in race['order'] if not r.handled), key=lambda r: r.name != 'backup')
                for r in ended:
                    r.handled = True
                    kind, e = r.outcome
                    if kind == 'ok':
                        return win(r)
                    backup, primary = runners.get('backup'), runners.get('primary')
                    if isinstance(e, Cancelled) and (user_stop is not None and user_stop.is_set()):
                        raise Cancelled()
                    if r is primary and r.parked and isinstance(e, Cancelled):
                        continue
                    if r is primary:
                        if not self._failover_error(e):
                            raise failure(r)
                        if race['wait'] is not None:
                            self._tell(op, 'held', e)
                            continue
                        if backup is not None:
                            outcome = backup.outcome
                            if outcome is None:
                                continue
                            if outcome[0] == 'ok':
                                return win(backup)
                        if (backup is None or (isinstance(outcome[1], self.RETRYABLE) and backup.checked is None
                                                and race['tries'] < self.BACKUP_TRIES)) \
                                and self._can_failover():
                            if not self._backup_for(e):
                                prio_kept()
                            else:
                                gate(True)
                                start_backup(e, early=False)
                                continue
                        if hold and backup is not None and backup_busy(backup, outcome[1]) and time.monotonic() < deadline:
                            fq = self.free_queue(now=True)
                            why = held_why(e, fq)
                            if why is not None:
                                start_wait(why, fq, time.monotonic())
                                continue
                        raise failure(r)
                    if r is backup:
                        if isinstance(e, FrontDown):
                            front_seen(e.status)
                        elif r.checked is None and not isinstance(e, Cancelled):
                            race['front'] = None
                    if r is backup and race['wait'] is not None and backup_busy(r, e):
                        if isinstance(e, FrontDown):
                            with lock:
                                race['front']['n'] += 1
                                n = race['front']['n']
                            gap = min(self.FRONT_EVERY_MAX, self.BACKUP_EVERY * 2 ** min(n - 1, 16))
                            race['wait']['backup_next'] = time.monotonic() + gap
                            self._tell(op, 'unreachable', FreeWait('%s, trying it again in %d s' % (e, round(gap))))
                        else:
                            gap = backup_gap(r)
                            race['wait']['backup_next'] = time.monotonic() + gap
                            try:
                                e.again_in = math.ceil(gap)
                            except Exception:
                                pass
                            self._tell(op, 'busy', e)
                        if primary is not None and primary.outcome is not None and primary.outcome[0] == 'ok':
                            return win(primary)
                        continue
                    if r is backup and hold and primary is not None and primary.outcome is None and backup_busy(r, e) \
                            and time.monotonic() < deadline:
                        with lock:
                            trouble, st = race['trouble'], race['progress'].get('status')
                        lim = isinstance(trouble, RateLimited) or st == 'limited'
                        if lim or st in (None, 'sending'):
                            fq = self.free_queue(now=True)
                            why = held_why(RateLimited(429) if lim else None, fq) if lim or (fq and fq['closed']) else None
                            if why is not None:
                                self._tell(op, 'failed', e)
                                start_wait(why, fq, time.monotonic())
                                continue
                    self._tell(op, 'failed', e)
                    if r is not backup:
                        continue
                    if r.early and isinstance(e, self.RETRYABLE) and r.checked is None:
                        self._hold_early()
                    if primary is None:
                        self._tell(op, 'resume', None)
                        start_primary()
                        continue
                    outcome = primary.outcome
                    if outcome is None:
                        self._tell(op, 'resume', None)
                    elif outcome[0] == 'ok':
                        return win(primary)
                    else:
                        pe = failure(primary)
                        if lost(primary.outcome[1]) and race['backs'] < self.BACKS and self._kept(op, args) is not None:
                            go_back('kept')
                            continue
                        if isinstance(primary.outcome[1], ResultPending):
                            raise pe
                        if r.early and isinstance(e, self.RETRYABLE) and r.checked is None \
                                and self._failover_error(primary.outcome[1]) and race['tries'] < self.BACKUP_TRIES \
                                and self._backup_for(primary.outcome[1]):
                            gate(True)
                            start_backup(primary.outcome[1], early=False)
                            continue
                        if hold and backup_busy(r, e) and primary.checked is None and time.monotonic() < deadline:
                            fq = self.free_queue(now=True)
                            why = held_why(primary.outcome[1], fq)
                            if why is not None:
                                start_wait(why, fq, time.monotonic())
                                continue
                        answered = isinstance(e, NetworkError) and not isinstance(primary.outcome[1], NetworkError)
                        if isinstance(primary.outcome[1], (JobFailed, KeyDisabled)) or r.early or answered or \
                                (primary.checked is not None and r.checked is None):
                            raise pe
                        raise failure(r)
                now = time.monotonic()
                backup, primary = runners.get('backup'), runners.get('primary')
                backup_stuck = (backup is not None and backup.outcome is not None
                                and backup_busy(backup, backup.outcome[1]))
                wait = race['wait']
                if wait is not None:
                    p_on = primary is not None and primary.outcome is None
                    b_on = backup is not None and backup.outcome is None
                    with lock:
                        st = race['progress'].get('status')
                    fq = self.free_queue() if wait['why'] != 'worker' else None
                    if fq is not None:
                        if fq['closed'] and not self._has_priority():
                            wait['why'] = 'closed'
                        elif self._limited() or wait['why'] == 'closed':
                            wait['why'] = 'limited'
                        wait['waiting'] = fq['waiting']
                    if now >= deadline and wait['why'] == 'worker':
                        self._tell(op, 'waitover', FreeWait(
                            "waited %d min for Save Garage's backup service, which stayed busy, the most Save Garage is "
                            "set to wait" % max(1, round(limit / 60))))
                        raise failure(primary)
                    if now >= deadline and not (p_on and st in ('queued', 'pending', 'running')):
                        over = front_over(now) or FreeWaitOver(limit, wait['why'])
                        self._tell(op, 'waitover', over)
                        raise over
                    if p_on and st == 'limited' and wait['why'] == 'closed' and not primary.parked:
                        primary.parked = True
                        primary.stop.set()
                        self._tell(op, 'park', FreeWait(
                            "GarlicSaves' free queue is closed, so Save Garage stops asking it until its stats say it is "
                            "open or due to reopen (or %d min have passed)" % max(1, round(self.CLOSED_EVERY / 60))))
                    if now < deadline:
                        if not b_on and now >= wait['backup_next'] and self._can_failover() \
                                and (wait['why'] == 'worker' or not self._has_priority()) and gate(False):
                            start_backup(FreeWait('still waiting for %s' % waited_for(wait['why'], fq or wait)), early=False,
                                         once=True)
                            backup = runners.get('backup')
                        if not p_on and wait['why'] != 'worker':
                            again = self._garlic_again(now, race['primary_end'], fq)
                            if again is not None:
                                text = AGAIN_WHY[again]
                                self._tell(op, 'again', FreeWait(text % max(1, round(self.CLOSED_EVERY / 60))
                                                                 if '%d' in text else text))
                                start_primary(deadline - now)
                                primary = runners.get('primary')
                elif hold and (backup is None or backup_stuck) and primary is not None and primary.outcome is None \
                        and not self._has_priority() and now < deadline:
                    with lock:
                        trouble, st = race['trouble'], race['progress'].get('status')
                    if (isinstance(trouble, RateLimited) or st == 'limited') and (
                            backup_stuck or (self._early_ok() and self.backup_state() in ('busy', 'queued'))):
                        fq = self.free_queue(now=True)
                        why = held_why(RateLimited(429), fq)
                        if why is not None:
                            start_wait(why, fq, now)
                            race['wait']['backup_next'] = now
                why = back_reason(now) if (primary is None or primary.outcome is not None) and wait is None else None
                if why is not None:
                    go_back(why)
                    backup, primary = runners.get('backup'), runners.get('primary')
                elif primary is None and now - t0 >= self.PRIMARY_DELAY:
                    start_primary()
                elif backup is None and primary is not None and primary.outcome is None and self._early_ok():
                    if self._has_priority():
                        with lock:
                            trouble = race['trouble']
                        if trouble is not None:
                            if not self._backup_for(trouble):
                                prio_kept()
                            elif self.backup_state() in ('idle', 'unknown') and gate(False):
                                start_backup(QueueBusy('no answer at all from GarlicSaves for %d min, asking it again '
                                                       'meanwhile' % max(1, round(self.PRIO_SILENT / 60))), early=False)
                    else:
                        reason = hedge_reason(now, t0)
                        if reason is not None and gate(False):
                            start_backup(reason, early=True)
                if progress is not None:
                    b_on = backup is not None and backup.outcome is None
                    p_on = primary is not None and primary.outcome is None
                    w = race['wait']
                    service = 'both' if b_on and p_on else 'backup' if b_on or (w and w['why'] == 'worker') else 'garlic'
                    with lock:
                        info = dict(race['progress'])
                    again = (max(0, math.ceil(race['wait']['backup_next'] - now)) if w is not None and not b_on
                             and now < deadline else None)
                    w = {'why': w['why'], 'waiting': w.get('waiting')} if w is not None and not (
                        p_on and info.get('status') in ('queued', 'pending', 'running')) else None
                    if w is not None:
                        names = self._fallback_names()
                        if len(names) > 1:
                            w['services'] = tuple(names)
                            w['now'] = race['fallback_now'] if b_on else None
                    again = again if w is not None else None
                    key = (service, info.get('status'), info.get('position'), info.get('eta'), w and tuple(sorted(w.items())),
                           again)
                    if key != last_emit[0] or now - last_emit[1] >= 1:
                        last_emit = (key, now)
                        self._report(progress, service, info, b_on,
                                     back=(race['back_why'] or True) if p_on and race['backs'] > 0 else False, wait=w,
                                     again=again)
                changed.wait(self.TICK)
                changed.clear()
        except GarlicError as e:
            kept = self._kept(op, args)
            if kept is not None and getattr(e, 'garlic_job', None) is None:
                try:
                    e.garlic_job = kept['job']
                except Exception:
                    pass
            raise
        finally:
            with lock:
                race['closed'] = True
                left = [r for r in race['all'] if r.outcome is not None and r is not race['winner']]
            for r in race['all']:
                r.stop.set()
            for r in left:
                _discard(r.private)

    def decrypt(self, *a, **k):
        return self._run('decrypt', a, k)

    def encrypt(self, *a, **k):
        return self._run('encrypt', a, k)

    def resign(self, *a, **k):
        return self._run('resign', a, k)

    def __getattr__(self, name):
        if name in ('primary', 'fallback', 'first'):
            raise AttributeError(name)
        return getattr(self.fallback if self.first else self.primary, name)
