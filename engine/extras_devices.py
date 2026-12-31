# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import hmac
import ipaddress
import os
import re
import secrets
import threading
import time

PHONE = re.compile(r'iPhone|iPod|Android|Windows Phone')
ON = os.environ.get('SAVEGARAGE_EXTRAS_DEVICES') == '1'
LAN = os.environ.get('SAVEGARAGE_EXTRAS_LAN', '').strip()
XBOX_OK = {'signin', 'confirm', 'download', 'editor', 'upload', 'backups', 'restore', 'putback', 'leave'}
NEVER_PREFIX = ('/api/local-', '/api/worker/', '/api/xbox/', '/api/update/', '/api/mymods/hq')
NEVER = {'/api/open-history', '/api/recover-slot', '/api/offline-backups', '/api/open-backup-slot', '/api/quit',
         '/api/firewall/disable', '/api/extras/devices', '/api/extras/ownhair/make', '/api/extras/owntattoo/use', '/api/signout'}

def _lan():
    try:
        ip = ipaddress.ip_address(LAN)
    except ValueError:
        return None
    return LAN if ip.is_private and not ip.is_loopback else None

def extra_hosts():
    h = _lan() if ON else None
    return [h] if h else []

def never(path):
    return path != '/api/update/ok' and (path.startswith(NEVER_PREFIX) or path in NEVER)

def device_ok(client, path, method, allow_nets, token_set, has_token):
    if not (ON and token_set) or client.is_loopback or not client.is_private:
        return False
    if not any(client in n for n in allow_nets) or not has_token():
        return False
    if never(path):
        return False
    if method == 'POST' and path.startswith('/api/outfit-art'):
        return False
    if path.startswith('/api/xbox-cloud/'):
        return path[len('/api/xbox-cloud/'):] in XBOX_OK
    return True

def is_phone(agent):
    return bool(PHONE.search(agent or ''))

def away(client):
    return ON and not ipaddress.ip_address(client).is_loopback

def link(port, token):
    h = _lan()
    if not (ON and token and h):
        return {'on': False, 'reason': 'off' if not ON else 'no_token' if not token else 'no_lan'}
    return {'on': True, 'url': 'http://%s:%d/?sg_token=%s&extras=1' % (h, port, token), 'host': h, 'port': port}

PAIR = {'code': '', 'until': 0.0, 'tries': 0}
PAIR_LOCK = threading.Lock()
PAIR_SECONDS, PAIR_TRIES = 600, 5
PAIR_PAGE = """<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Vice Versa: pair this device</title><style>:root{color-scheme:light dark}body{font:18px system-ui;max-width:26em;margin:3em auto;padding:0 1em}
h1{font-size:24px}input{font:28px ui-monospace,monospace;width:9em;max-width:100%%;padding:.3em;box-sizing:border-box}button{font:18px system-ui;padding:.6em 1.2em;margin-top:.8em;display:block}</style>
<h1>Pair this device</h1>%s<p>Type the 8 digits Vice Versa shows on your PC, under <b>Use it from a Mac</b>.</p>
<form method="get" action="/pair"><input name="code" aria-label="8-digit code" inputmode="numeric" autocomplete="off" maxlength="9" autofocus required>
<button type="submit">Pair</button></form></html>"""

PHONE_PAGE = b"""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Vice Versa</title><body style="font:18px system-ui;margin:3em auto;max-width:26em;padding:0 1em"><h1>Open this on a computer</h1>
<p>Vice Versa works in the browser of a computer, not on a phone.</p></body></html>"""

def pair_new():
    with PAIR_LOCK:
        PAIR.update(code='%08d' % secrets.randbelow(10 ** 8), until=time.time() + PAIR_SECONDS, tries=0)
        return {'code': PAIR['code'], 'seconds': PAIR_SECONDS}

def pair_check(code):
    with PAIR_LOCK:
        if not PAIR['code'] or time.time() > PAIR['until']:
            PAIR['code'] = ''
            return False
        ok = hmac.compare_digest(str(code).replace(' ', '').encode('utf-8', 'replace'), PAIR['code'].encode())
        PAIR['tries'] += 1
        if ok or PAIR['tries'] >= PAIR_TRIES:
            PAIR['code'] = ''
        return ok

def pair_page(wrong=False):
    return (PAIR_PAGE % ('<p role="alert"><b>That code is not right, or it ran out.</b> Make a new one on the PC.</p>' if wrong else '')).encode()
