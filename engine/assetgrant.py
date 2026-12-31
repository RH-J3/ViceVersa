# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json
import os
import re
import subprocess
import threading
import time

URL = os.environ.get('SAVEGARAGE_ASSET_GRANT_URL') or 'https://savegarage.dev/relay/grant'
MESSAGE = b'sg-assets-grant-v1'
GRANT_RE = re.compile(r'[0-9]{10}\.[A-Za-z0-9_-]{22}\Z')
TIMEOUT = 10
CONNECT_TIMEOUT = 5
RETRY_AFTER = 300
FORCE_EVERY = 30
NOWIN = getattr(subprocess, 'CREATE_NO_WINDOW', 0)
STATES = ('no_token', 'refused', 'clock', 'busy', 'unavailable', 'network')

class GrantError(Exception):
    def __init__(self, state):
        super().__init__(state)
        self.state = state if state in STATES else 'unavailable'

def off():
    return (os.environ.get('SAVEGARAGE_ASSET_GRANT_URL') or '').strip().lower() == 'off'

def ask(token, version='', url=None, curl=None):
    import garlic
    import relayworker
    curl = curl or (os.path.join(os.environ.get('SystemRoot') or r'C:\Windows', 'System32', 'curl.exe')
                    if os.name == 'nt' else __import__('shutil').which('curl') or 'curl')
    when = int(time.time())
    auth = relayworker.sign(token, MESSAGE, when)
    ver = ''.join(c for c in (version or '')[:16] if c.isalnum() or c in '.-')
    cmd = [curl, '-q', '-sS'] + garlic.revoke_args(curl) + [
           '-m', str(TIMEOUT), '--connect-timeout', str(CONNECT_TIMEOUT), '-X', 'POST',
           '-H', 'Content-Type: application/octet-stream', '-H', 'X-SG-Time: %d' % when, '-H', 'X-SG-Auth: ' + auth,
           '-H', 'X-SG-Ver: ' + ver, '--data-binary', '@-', '-o', '-'] + list(garlic.ANSWER_ARGS) + [url or URL]
    try:
        r = subprocess.run(cmd, input=b'', capture_output=True, timeout=TIMEOUT + 10, creationflags=NOWIN,
                           env=garlic.curl_env())
    except (subprocess.SubprocessError, OSError):
        raise GrantError('network')
    if garlic.curl_exit(r.returncode, r.stdout, cmd) != 0:
        raise GrantError('network')
    status, _headers, out = garlic.parse_response(r.stdout)
    return answer(status, out)

def answer(status, body):
    if status == 403:
        raise GrantError('refused')
    if status == 401:
        raise GrantError('clock')
    if status == 429:
        raise GrantError('busy')
    if status != 200:
        raise GrantError('unavailable')
    try:
        j = json.loads(body[:4096])
        grant, expires, window = j['grant'], int(j['expires']), int(j.get('window') or 86400)
    except (ValueError, KeyError, TypeError, AttributeError):
        raise GrantError('unavailable')
    if not isinstance(grant, str) or not GRANT_RE.match(grant) or grant.split('.')[0] != str(expires):
        raise GrantError('unavailable')
    return grant, expires, max(600, min(window, 7 * 86400))

class Grants:

    def __init__(self, version='', token=None, asker=None, clock=time.time):
        self.version = version
        self._token = token
        self.asker = asker or ask
        self.clock = clock
        self.lock = threading.Lock()
        self.cur = None
        self.failed = None
        self.forced = 0.0

    def token(self):
        if self._token is None:
            import relayworker
            self._token = relayworker.load_token() or ''
        return self._token

    def get(self, force=False):
        if off():
            return None
        with self.lock:
            now = self.clock()
            cur = self.cur if self.cur and now < self.cur['expires'] - 60 else None
            if force and now - self.forced >= FORCE_EVERY:
                self.forced, self.failed = now, None
            elif cur and now < cur['renewAt']:
                return dict(cur)
            if not self.token():
                return {'state': 'no_token'}
            if self.failed and now - self.failed[0] < RETRY_AFTER:
                return dict(cur) if cur else {'state': self.failed[1]}
            try:
                grant, expires, window = self.asker(self.token(), self.version)
            except GrantError as e:
                self.failed = (now, e.state)
                return dict(cur) if cur else {'state': e.state}
            except Exception:
                self.failed = (now, 'unavailable')
                return dict(cur) if cur else {'state': 'unavailable'}
            if expires <= now + 60:
                self.failed = (now, 'clock')
                return {'state': 'clock'}
            self.failed = None
            self.cur = {'grant': grant, 'expires': expires, 'renewAt': max(now + 60, expires - window // 2)}
            return dict(self.cur)
