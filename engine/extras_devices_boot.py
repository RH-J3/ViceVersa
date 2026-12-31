# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import ipaddress
import json
import os
import re
import secrets
import socket

FILE = 'extras-devices.json'
MARK = 'SAVEGARAGE_EXTRAS_BOOT'
OURS = ('SAVEGARAGE_HOST', 'SAVEGARAGE_ALLOW', 'SAVEGARAGE_EXTRAS_DEVICES', 'SAVEGARAGE_EXTRAS_LAN')
TOKEN_RE = re.compile(r'[A-Za-z0-9_-]{32,128}')

def load(data):
    try:
        c = json.loads((data / FILE).read_text('utf-8'))
        return c if isinstance(c, dict) else {}
    except (OSError, ValueError):
        return {}

def save(data, on):
    f = data / FILE
    if not on:
        f.unlink(missing_ok=True)
        return {'on': False}
    old = str(load(data).get('token') or '')
    c = {'on': True, 'token': old if TOKEN_RE.fullmatch(old) else secrets.token_hex(32)}
    data.mkdir(parents=True, exist_ok=True)
    f.unlink(missing_ok=True)
    with os.fdopen(os.open(f, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w', encoding='utf-8') as out:
        out.write(json.dumps(c))
    return c

def lan_address():
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(('192.0.2.1', 9))
            ip = s.getsockname()[0]
        a = ipaddress.ip_address(ip)
    except (OSError, ValueError):
        return None
    return ip if a.is_private and not a.is_loopback and not a.is_link_local else None

def _clear(env):
    if env.get(MARK):
        for k in OURS:
            env.pop(k, None)
        if env.get(MARK) == 'token':
            env.pop('SAVEGARAGE_TOKEN', None)
        env.pop(MARK, None)

def run(data, env=None, lan=lan_address):
    env = os.environ if env is None else env
    try:
        if env.get('SAVEGARAGE_EXTRAS_DEVICES') and not env.get(MARK):
            return False
        _clear(env)
        c = load(data)
        if c.get('on') is not True or not TOKEN_RE.fullmatch(str(c.get('token') or '')):
            return False
        if env.get('SAVEGARAGE_HOST') or env.get('SAVEGARAGE_ALLOW'):
            return False
        ip = lan()
        if not ip:
            return False
        env['SAVEGARAGE_HOST'] = '0.0.0.0'
        env['SAVEGARAGE_ALLOW'] = '127.0.0.0/8,%s' % ipaddress.ip_network(ip + '/24', strict=False)
        env['SAVEGARAGE_EXTRAS_DEVICES'] = '1'
        env['SAVEGARAGE_EXTRAS_LAN'] = ip
        if env.get('SAVEGARAGE_TOKEN'):
            env[MARK] = '1'
        else:
            env['SAVEGARAGE_TOKEN'] = c['token']
            env[MARK] = 'token'
        return True
    except Exception:
        _clear(env)
        return False

RULE = 'Vice Versa on the home network'

def firewall_script(program, port):
    from winfirewall import _ps_quote as q
    return ("$p = %s; try { Get-NetFirewallApplicationFilter -Program $p -PolicyStore PersistentStore -ErrorAction SilentlyContinue | "
            "Get-NetFirewallRule | Where-Object { \"$($_.Direction)\" -eq 'Inbound' -and \"$($_.Action)\" -eq 'Block' } | "
            "Disable-NetFirewallRule -ErrorAction Stop; "
            "Get-NetFirewallRule -DisplayName %s -ErrorAction SilentlyContinue | Remove-NetFirewallRule; "
            "New-NetFirewallRule -DisplayName %s -Direction Inbound -Action Allow -Program $p -Profile Private "
            "-Protocol TCP -LocalPort %d -RemoteAddress LocalSubnet -Enabled True -ErrorAction Stop | Out-Null "
            "} catch { exit 4 }; exit 0") % (q(program), q(RULE), q(RULE), int(port))

def firewall(program, port):
    import base64
    import subprocess
    import winfirewall as w
    if not w.supported() or any(c in program for c in '"\r\n'):
        return 'failed'
    enc = base64.b64encode(firewall_script(program, port).encode('utf-16-le')).decode('ascii')
    try:
        code = w._powershell(w._elevated(w.powershell_exe('powershell.exe', inner=True),
                                         ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc]),
                             subprocess.run, 300)
    except (OSError, subprocess.SubprocessError):
        return 'failed'
    return 'added' if code in (0, w.NO_CODE) else 'cancelled' if code == w.CANCELLED else 'failed'
