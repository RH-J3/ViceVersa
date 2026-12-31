import base64
import json
import ntpath
import os
import re
import subprocess
import sys
import time
from pathlib import Path

RULE_TCP = 'Save Garage PS5 TCP 1004-1005'
RULE_UDP = 'Save Garage PS5 UDP 1006'
RULE_TCP_PUBLIC = RULE_TCP + ' Public'
RULE_UDP_PUBLIC = RULE_UDP + ' Public'
MAX_DISABLE = 24
NEEDED = (('TCP', 1004), ('TCP', 1005), ('UDP', 1006))
NOWIN = 0x08000000 if os.name == 'nt' else 0
CANCELLED = 1223
NO_CODE = 5
RECHECK = (1.5, 3.0)

PS_STATUS = r"""
$ErrorActionPreference = 'SilentlyContinue'
$o = [ordered]@{}
$o.profiles = @(Get-NetConnectionProfile | ForEach-Object { [ordered]@{alias = [string]$_.InterfaceAlias; category = [string]$_.NetworkCategory} })
$o.firewall = @(Get-NetFirewallProfile | ForEach-Object { [ordered]@{name = [string]$_.Name; enabled = [string]$_.Enabled} })
$ports = @{}; Get-NetFirewallPortFilter -All | ForEach-Object { $ports[$_.InstanceID] = $_ }
$apps = @{}; Get-NetFirewallApplicationFilter -All | ForEach-Object { $apps[$_.InstanceID] = $_ }
$fwErr = $null
$o.rules = @(Get-NetFirewallRule -Direction Inbound -Enabled True -ErrorVariable fwErr | ForEach-Object {
  $p = $ports[$_.InstanceID]; $a = $apps[$_.InstanceID]
  [ordered]@{name = [string]$_.DisplayName; action = [string]$_.Action; profile = [string]$_.Profile;
             protocol = [string]$p.Protocol; port = (@($p.LocalPort) -join ','); program = [string]$a.Program;
             id = [string]$_.Name; group = [string]$_.DisplayGroup; grp = [string]$_.Group; source = [string]$_.PolicyStoreSource;
             sourceType = [string]$_.PolicyStoreSourceType} })
$o.rulesError = [string](@($fwErr) | Select-Object -First 1)
$o.thirdParty = @(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName FirewallProduct | ForEach-Object {
  $x = [Environment]::ExpandEnvironmentVariables([string]$_.pathToSignedProductExe)
  [ordered]@{name = [string]$_.displayName; state = [string]$_.productState; exe = [string]$_.pathToSignedProductExe;
             found = $(if ($x -match '^[A-Za-z]:\\') { [string](Test-Path -LiteralPath $x) } else { '' })} })
$o.localRules = @(Get-NetFirewallProfile -PolicyStore ActiveStore | ForEach-Object { [ordered]@{name = [string]$_.Name; allow = [string]$_.AllowLocalFirewallRules} })
$o.service = [string](Get-Service -Name mpssvc).Status
$j = ConvertTo-Json -InputObject $o -Depth 4 -Compress
[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($j))
"""

def supported():
    return sys.platform == 'win32'

def _long(path):
    path = str(path)
    if sys.platform != 'win32' or '~' not in path:
        return path
    try:
        import ctypes
        buf = ctypes.create_unicode_buffer(32768)
        n = ctypes.windll.kernel32.GetLongPathNameW(path, buf, len(buf))
        return buf.value if 0 < n < len(buf) else path
    except Exception:
        return path

def this_program():
    exe = sys.executable
    if sys.platform == 'win32':
        try:
            import ctypes
            buf = ctypes.create_unicode_buffer(32768)
            n = ctypes.windll.kernel32.GetModuleFileNameW(None, buf, len(buf))
            if 0 < n < len(buf):
                exe = buf.value
        except Exception:
            pass
        if exe.startswith('\\\\?\\') and not exe.startswith('\\\\?\\UNC\\'):
            exe = exe[4:]
    return _long(os.path.abspath(exe)) if exe else exe

def _as_list(v):
    if v is None:
        return []
    return v if isinstance(v, list) else [v]

def _proto_ok(rule_proto, proto):
    p = str(rule_proto or 'Any').strip().upper()
    return p in ('ANY', '') or p == proto or p == {'TCP': '6', 'UDP': '17'}[proto]

def _port_ok(rule_port, port):
    for part in str(rule_port or 'Any').split(','):
        part = part.strip()
        if part.lower() in ('any', ''):
            return True
        m = re.fullmatch(r'(\d+)(?:-(\d+))?', part)
        if m and int(m[1]) <= port <= int(m[2] or m[1]):
            return True
    return False

def _profile_ok(rule_profile, profile='Private'):
    p = str(rule_profile or 'Any')
    return 'any' in p.lower() or profile.lower() in [x.strip().lower() for x in p.split(',')]

def _norm_path(x):
    x = ntpath.expandvars(str(x).strip().strip('"')).replace('/', '\\')
    for pre, keep in (('\\\\?\\UNC\\', '\\\\'), ('\\??\\UNC\\', '\\\\'), ('\\\\?\\', ''), ('\\??\\', '')):
        if x[:len(pre)].upper() == pre:
            x = keep + x[len(pre):]
            break
    head = '\\\\' if x.startswith('\\\\') else ''
    parts = []
    for part in x[len(head):].split('\\'):
        if part in ('', '.'):
            continue
        if part == '..' and parts:
            parts.pop()
            continue
        parts.append(part)
    return _long(head + '\\'.join(parts)).lower()

def _any_program(rule_program):
    return str(rule_program or 'Any').strip().strip('"').lower() in ('any', '')

def _program_ok(rule_program, program):
    if _any_program(rule_program):
        return True
    a, b = _norm_path(rule_program), _norm_path(program)
    return a == b or (a.rsplit('\\', 1)[-1] == b.rsplit('\\', 1)[-1] and _same_file(rule_program, program))

def _same_file(a, b):
    try:
        return os.path.samefile(ntpath.expandvars(str(a).strip().strip('"')), ntpath.expandvars(str(b).strip().strip('"')))
    except (OSError, ValueError):
        return False

OUR_PROGRAMS = ('python.exe', 'pythonw.exe', 'savegarage.exe')

def _ours_elsewhere(rule, program):
    if not _is(rule, 'allow') or _any_program(rule.get('program')) or _program_ok(rule.get('program'), program):
        return False
    name = str(rule.get('name') or '')
    base = _norm_path(rule.get('program')).rsplit('\\', 1)[-1]
    return name.startswith('Save Garage PS5') or base in OUR_PROGRAMS

DISCOVERY_GROUPS = ('@firewallapi.dll,-32752',)
SHARING_GROUPS = ('@firewallapi.dll,-28502', '@firewallapi.dll,-28672')
BUILTIN_GROUP = '@firewallapi.dll,'

CATEGORY = {'public': 'Public', 'private': 'Private', 'domainauthenticated': 'Domain'}

VENDORS = (('avast', 'avast'), ('avg', 'avg'), ('norton', 'norton'), ('symantec', 'norton'), ('mcafee', 'mcafee'),
           ('bitdefender', 'bitdefender'), ('eset', 'eset'), ('kaspersky', 'kaspersky'), ('comodo', 'comodo'),
           ('zonealarm', 'zonealarm'))

def vendor_of(name):
    words = re.findall(r'[a-z0-9]+', str(name).lower())
    joined = ''.join(words)
    for key, vendor in VENDORS:
        if key in words or (len(key) > 4 and key in joined):
            return vendor
    return ''

STATE_MASK, STATE_ON = 0xF000, 0x1000
OWNER_MASK, OWNER_MS = 0x0F00, 0x0100
MS_WORDS = ('windows', 'microsoft')

def _state_int(state):
    s = str(state if state is not None else '').strip()
    for base in (10, 16):
        try:
            return int(s, base)
        except ValueError:
            pass
    return None

def _state_enabled(state):
    v = _state_int(state)
    return v is not None and v & STATE_MASK == STATE_ON

def _is_microsoft(name, state=None, exe=''):
    v = _state_int(state)
    if v is not None and v & OWNER_MASK == OWNER_MS:
        return True
    if any(w in MS_WORDS for w in re.findall(r'[^\W_]+', str(name).lower())):
        return True
    e = str(exe or '').strip().strip('"').lower().replace('/', '\\')
    return e.startswith('windowsdefender:') or '\\windows defender' in e

def _fw_product(entry):
    if isinstance(entry, dict):
        name, state, exe = str(entry.get('name') or '').strip(), entry.get('state'), entry.get('exe') or ''
        if _is_microsoft(name, state, exe):
            return {'name': name, 'state': 'microsoft'}
        if not _state_enabled(state):
            return {'name': name, 'state': 'off'}
        if str(entry.get('found') or '').strip().lower() == 'false':
            return {'name': name, 'state': 'missing'}
        return {'name': name, 'state': 'on'}
    name = str(entry).strip()
    return {'name': name, 'state': 'microsoft' if _is_microsoft(name) else 'on'}

def _source(rule):
    t = str(rule.get('sourceType') or '').strip().lower()
    if t in ('', 'local', 'none', 'hostfirewalllocal'):
        return 'local'
    if 'grouppolicy' in t or 'mdm' in t:
        return 'policy'
    return 'system'

def _matches(rule, proto, port, profile, program):
    return (_proto_ok(rule.get('protocol'), proto) and _port_ok(rule.get('port'), port)
            and _profile_ok(rule.get('profile'), profile) and _program_ok(rule.get('program'), program))

def _is(rule, action):
    return str(rule.get('action', '')).lower() == action

def sharing_off(rules, in_use, private_on, managed):
    if managed or not private_on or not in_use & {'Private', 'Public'}:
        return []
    grp = lambda r: str(r.get('grp') or '').strip().lower()
    if not any(grp(r).startswith(BUILTIN_GROUP) for r in rules):
        return []
    on = lambda groups: any(grp(r) in groups and _is(r, 'allow') and _profile_ok(r.get('profile'), 'Private') for r in rules)
    return [name for name, groups in (('discovery', DISCOVERY_GROUPS), ('sharing', SHARING_GROUPS)) if not on(groups)]

def evaluate(raw, program):
    rules = [r for r in _as_list(raw.get('rules')) if isinstance(r, dict)]
    fw = {str(f.get('name', '')).lower(): str(f.get('enabled', '')) for f in _as_list(raw.get('firewall')) if isinstance(f, dict)}
    on = lambda prof: fw.get(prof.lower(), 'True').lower() != 'false'
    firewall_on = on('Private')
    profiles = [p for p in _as_list(raw.get('profiles')) if isinstance(p, dict)]
    in_use = {CATEGORY.get(str(p.get('category', '')).lower()) for p in profiles} - {None}
    public = sorted({str(p.get('alias', '')) for p in profiles if str(p.get('category', '')).lower() == 'public'})
    watch = [prof for prof in ('Private', 'Public', 'Domain') if (prof == 'Private' or prof in in_use) and on(prof)]

    missing, public_missing, blocked, block_rules = [], [], [], {}
    for proto, port in NEEDED:
        what = '%s %d' % (proto, port)
        hit = False
        for prof in watch:
            for r in rules:
                if _is(r, 'block') and _matches(r, proto, port, prof, program):
                    hit = True
                    key = r.get('id') or (r.get('name'), r.get('protocol'), r.get('port'), r.get('profile'), r.get('program'))
                    entry = block_rules.setdefault(str(key), {'rule': r, 'ports': []})
                    if what not in entry['ports']:
                        entry['ports'].append(what)
        if hit:
            blocked.append(what)
        elif firewall_on and not any(_is(r, 'allow') and _matches(r, proto, port, 'Private', program) for r in rules):
            missing.append(what)
        if public and on('Public') and not hit and not any(_is(r, 'allow') and _matches(r, proto, port, 'Public', program) for r in rules):
            public_missing.append(what)

    listed = []
    for entry in block_rules.values():
        r, src = entry['rule'], _source(entry['rule'])
        prog = str(r.get('program') or 'Any').strip().strip('"') or 'Any'
        listed.append({'id': str(r.get('id') or ''), 'name': str(r.get('name') or ''), 'group': str(r.get('group') or ''),
                       'program': prog, 'protocol': str(r.get('protocol') or 'Any'), 'port': str(r.get('port') or 'Any'),
                       'profile': str(r.get('profile') or 'Any'), 'source': str(r.get('source') or ''),
                       'sourceType': str(r.get('sourceType') or ''), 'from': src,
                       'local': src == 'local' and bool(r.get('id')), 'anyProgram': prog.lower() in ('any', ''),
                       'ports': entry['ports']})
    products = [_fw_product(n) for n in _as_list(raw.get('thirdParty')) if n]
    third = sorted({x['name'] for x in products if x['name'] and x['state'] == 'on'})
    ignored = sorted({(x['name'], x['state']) for x in products if x['name'] and x['state'] != 'on'})
    local = {str(x.get('name', '')).lower(): str(x.get('allow', '')) for x in _as_list(raw.get('localRules')) if isinstance(x, dict)}
    service = str(raw.get('service') or '')
    elsewhere = sorted({str(r.get('program')).strip().strip('"') for r in rules if _ours_elsewhere(r, program)})
    local_off = local.get('private', '').lower() == 'false'
    rules_error = str(raw.get('rulesError') or '').strip()
    rules_read = bool(rules) or not rules_error
    ours = [{'name': str(r.get('name') or ''), 'profile': str(r.get('profile') or 'Any'), 'protocol': str(r.get('protocol') or 'Any'),
             'port': str(r.get('port') or 'Any'), 'program': str(r.get('program') or 'Any').strip().strip('"') or 'Any',
             'action': str(r.get('action') or '')}
            for r in rules if str(r.get('name') or '').startswith('Save Garage PS5')][:8]
    return {'sharingOff': sharing_off(rules, in_use, firewall_on, local_off),'supported': True, 'checked': True, 'firewallOn': firewall_on, 'program': str(program),
            'needed': ['%s %d' % x for x in NEEDED], 'elsewhere': elsewhere,
            'localRulesOff': local_off, 'rulesRead': rules_read, 'rulesError': rules_error[:300], 'ourRules': ours,
            'serviceOff': bool(service) and service.lower() != 'running',
            'missing': missing, 'blocked': blocked, 'blockRules': listed,
            'needsRules': bool(missing or blocked),
            'public': public, 'publicMissing': public_missing,
            'thirdParty': third, 'thirdPartyInfo': [{'name': n, 'vendor': vendor_of(n)} for n in third],
            'thirdPartyIgnored': [{'name': n, 'why': w} for n, w in ignored]}

def status(program=None, run=subprocess.run):
    if not supported() and run is subprocess.run:
        return {'supported': False}
    program = program or this_program()
    try:
        out = run([powershell_exe(), '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS_STATUS],
                  capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=60, creationflags=NOWIN)
        raw = parse_status(out.stdout)
    except (OSError, subprocess.SubprocessError, ValueError):
        return {'supported': True, 'checked': False}
    if not isinstance(raw, dict):
        return {'supported': True, 'checked': False}
    return evaluate(raw, program)

def parse_status(stdout):
    lines = [x.strip() for x in str(stdout or '').splitlines() if x.strip()]
    if not lines:
        return {}
    last = lines[-1]
    if last.startswith(('{', '[')):
        return json.loads(last)
    try:
        text = base64.b64decode(last, validate=True).decode('utf-8-sig')
    except (ValueError, UnicodeDecodeError) as e:
        raise ValueError('not base64 JSON') from e
    return json.loads(text)

PS_SINGLE_QUOTES = "'\u2018\u2019\u201a\u201b"

def _ps_quote(s):
    return "'" + ''.join(c + c if c in PS_SINGLE_QUOTES else c for c in str(s)) + "'"

def powershell_exe(name='powershell', inner=False):
    if os.name != 'nt':
        return name
    root = os.environ.get('SystemRoot') or r'C:\Windows'
    tail = os.path.join('WindowsPowerShell', 'v1.0', 'powershell.exe')
    for d in (['Sysnative'] if sys.maxsize <= 2 ** 32 and not inner else []) + ['System32']:
        exe = os.path.join(root, d, tail)
        if os.path.isfile(exe):
            return exe
    return name

def _elevated(exe, args):
    return ("try { $p = Start-Process -FilePath %s -ArgumentList @(%s) -Verb RunAs -WindowStyle Hidden "
            "-Wait -PassThru -ErrorAction Stop; if ($null -eq $p.ExitCode) { exit %d }; exit $p.ExitCode } catch { $e = $_.Exception; "
            "while ($e -and -not $e.NativeErrorCode) { $e = $e.InnerException }; "
            "if ($e -and $e.NativeErrorCode -eq 1223) { exit 1223 }; exit 2 }") % (_ps_quote(exe), ', '.join(_ps_quote(x) for x in args), NO_CODE)

def _rules(program, private=True, public=False):
    out = []
    for want, profile, tcp, udp in ((private, 'Private', RULE_TCP, RULE_UDP), (public, 'Public', RULE_TCP_PUBLIC, RULE_UDP_PUBLIC)):
        if want:
            out += [(tcp, 'TCP', '1004-1005', profile), (udp, 'UDP', '1006', profile)]
    return out

def add_script(program, private=True, public=False):
    adds = '; '.join("New-NetFirewallRule -DisplayName %s -Direction Inbound -Action Allow -Program $p -Profile %s "
                     "-Protocol %s -LocalPort %s -RemoteAddress LocalSubnet -Enabled True -ErrorAction Stop | Out-Null"
                     % (_ps_quote(name), profile, proto, ports) for name, proto, ports, profile in _rules(program, private, public))
    return "$p = %s; try { %s } catch { exit 4 }; exit 0" % (_ps_quote(program), adds)

def elevate_command(program, private=True, public=False):
    enc = base64.b64encode(add_script(program, private, public).encode('utf-16-le')).decode('ascii')
    return _elevated(powershell_exe('powershell.exe', inner=True), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc])

def disable_script(ids):
    return ("$ids = @(%s); try { $r = @(Get-NetFirewallRule -PolicyStore PersistentStore -ErrorAction Stop | "
            "Where-Object { $ids -contains $_.Name }) } catch { exit 3 }; $bad = $ids.Count - $r.Count; "
            "foreach ($x in $r) { try { $x | Disable-NetFirewallRule -ErrorAction Stop } catch { $bad++ } }; "
            "if ($bad) { exit 3 }; exit 0") % ', '.join(_ps_quote(i) for i in ids)

def disable_command(ids):
    enc = base64.b64encode(disable_script(ids).encode('utf-16-le')).decode('ascii')
    return _elevated(powershell_exe('powershell.exe', inner=True), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc])

def _powershell(command, run, timeout):
    out = run([powershell_exe(), '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command],
              capture_output=True, text=True, timeout=timeout, creationflags=NOWIN)
    return out.returncode

FAIL_ELEVATION = 2

def allow(data_dir, program=None, run=subprocess.run, public=False, private=True, wait=None):
    if not supported() and run is subprocess.run:
        return {'result': 'failed', 'reason': 'powershell', 'status': {'supported': False}}
    program = program or this_program()
    if '"' in program or '\n' in program or '\r' in program or not (private or public):
        return {'result': 'failed', 'reason': 'path', 'status': status(program, run)}
    reason = None
    try:
        code = _powershell(elevate_command(program, private, public), run, 300)
    except subprocess.TimeoutExpired:
        reason, code = 'timeout', -1
    except (OSError, subprocess.SubprocessError):
        reason, code = 'powershell', -1
    try:
        (Path(data_dir) / 'firewall_rules.txt').unlink()
    except OSError:
        pass
    now = status(program, run)
    if code == CANCELLED:
        return {'result': 'cancelled', 'status': now}
    ok = lambda st: (st.get('checked') and st.get('rulesRead') is not False and not st.get('missing') and not st.get('blocked')
                     and not (public and st.get('publicMissing')) and not st.get('localRulesOff'))
    if wait is None:
        wait = time.sleep if run is subprocess.run else (lambda s: None)
    for pause in RECHECK:
        if reason or code not in (0, NO_CODE) or ok(now) or fail_reason(None, code, now) not in ('missing', 'program', 'unchecked', 'third_party'):
            break
        wait(pause)
        now = status(program, run)
    if code in (0, NO_CODE) and ok(now):
        return {'result': 'added', 'status': now}
    return {'result': 'failed', 'reason': fail_reason(reason, code, now), 'code': code, 'status': now}

def fail_reason(reason, code, now):
    if reason:
        return reason
    if code == FAIL_ELEVATION:
        return 'elevation'
    if now.get('localRulesOff'):
        return 'policy'
    if now.get('serviceOff'):
        return 'service'
    if not now.get('checked') or now.get('rulesRead') is False:
        return 'unchecked'
    if code not in (0, NO_CODE):
        return 'refused'
    if now.get('blocked'):
        return 'blocked'
    if now.get('thirdParty'):
        return 'third_party'
    return 'program' if now.get('elsewhere') else 'missing'

def disable_blocks(ids, program=None, run=subprocess.run):
    if not supported() and run is subprocess.run:
        return {'result': 'failed', 'status': {'supported': False}}
    program = program or this_program()
    before = status(program, run)
    if not before.get('checked'):
        return {'result': 'failed', 'status': before, 'skipped': []}
    wanted = {str(i) for i in (ids or []) if isinstance(i, str) and i}
    shown = [r for r in before.get('blockRules', []) if r['id'] in wanted]
    targets = [r['id'] for r in shown if r['local']][:MAX_DISABLE]
    skipped = [r['name'] for r in shown if not r['local']]
    if not targets:
        return {'result': 'failed' if before.get('blockRules') else 'disabled', 'status': before, 'skipped': skipped}
    try:
        code = _powershell(disable_command(targets), run, 300)
    except (OSError, subprocess.SubprocessError):
        code = -1
    now = status(program, run)
    if code == CANCELLED:
        return {'result': 'cancelled', 'status': now, 'skipped': skipped}
    left = {r['id'] for r in now.get('blockRules', [])} & set(targets)
    ok = code in (0, NO_CODE) and now.get('checked') and not left
    return {'result': 'disabled' if ok else 'failed', 'status': now, 'skipped': skipped}
