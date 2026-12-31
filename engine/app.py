# Save Garage - Copyright (C) 2026 CoreyLyu76 (gta6-save-editor) and NotHGM - GNU GPL v3; NotHGM's parts also carry
# the additional terms in NOTICE. See LICENSE.
import atexit, errno, json, os, sys, subprocess, threading, time, shutil, struct, zipfile, sqlite3, mimetypes, re, traceback, ipaddress, math, secrets, hashlib, queue, filecmp, tempfile
from contextlib import closing
from functools import lru_cache
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit, parse_qs, quote, unquote
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import textcodecs
import money, garlic, garlicstats, savedit, updater, slotreuse, savetimes, gtatitles, drafts, myoutfits, slotnotes
import garlicbackups
import removedsaves
import poolrouting
import velocity
import winpath
import saveline
import winfirewall
import stdfds
import sendtool
import privports
import models3d
import assetcache
import pagecheck
import assetgrant
import keepawake
import bootstrap

MAX_RECOVERY = 32 * 1024 * 1024
MAX_BODY = 256 * 1024 * 1024
MAX_JSON_BODY = 64 * 1024 * 1024
FORM_TYPES = ('text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data')

FROZEN = getattr(sys, 'frozen', False)
DESKTOP = FROZEN or os.environ.get('SAVEGARAGE_DESKTOP') == '1'
ROOT = Path(getattr(sys, 'vv_live', None) or getattr(sys, '_MEIPASS', None) or Path(__file__).resolve().parent.parent)
VENDOR, UI = ROOT / 'vendor', ROOT / 'ui'
HQ_UI = Path(getattr(sys, 'vv_base', None) or ROOT) / 'ui'
MAC = sys.platform == 'darwin'
if MAC:
    APP_SUPPORT = Path.home() / 'Library' / 'Application Support'
elif os.name == 'nt':
    APP_SUPPORT = Path(os.environ.get('LOCALAPPDATA', str(Path.home())))
else:
    APP_SUPPORT = Path(os.environ.get('XDG_DATA_HOME') or Path.home() / '.local' / 'share')
DATA = APP_SUPPORT / 'SaveGarage' if DESKTOP else ROOT / 'data'
if os.environ.get('SAVEGARAGE_DATA'):
    DATA = Path(os.environ['SAVEGARAGE_DATA'])
if MAC:
    GT_DIR = Path.home() / 'Library' / 'Application Support' / 'garlic-transfer'
elif os.name == 'nt':
    GT_DIR = Path(os.environ.get('APPDATA', '')) / 'garlic-transfer'
else:
    GT_DIR = Path(os.environ.get('XDG_CONFIG_HOME') or Path.home() / '.config') / 'garlic-transfer'
VERSION = '1.70.0'
ASSET_GRANTS = assetgrant.Grants(version=VERSION)
DT_PORTS = {k: int(os.environ.get(v, d)) for k, v, d in (('command', 'SAVEGARAGE_DT_PORT', '1004'),
                                                          ('data', 'SAVEGARAGE_DT_DATA_PORT', '1005'),
                                                          ('discovery', 'SAVEGARAGE_DT_DISCOVERY_PORT', '1006'))}
DT_ANNOUNCE = MAC or DT_PORTS['discovery'] != 1006 or os.environ.get('SAVEGARAGE_DT_ANNOUNCE') == '1'
DT_ANNOUNCE_AFTER = 10 if os.name == 'nt' and not DT_ANNOUNCE else 0
FRESH_REVISION_SETTING = 'freshRevision'
REACH_OUT_SETTING = 'reachOut'
OLD_MAC_PORTS = privports.old_mac_ports()
DT_ADVERTISE = os.environ.get('SAVEGARAGE_DT_ADVERTISE', '').strip()
try:
    DT_ADVERTISE = str(ipaddress.ip_address(DT_ADVERTISE)) if DT_ADVERTISE else ''
except ValueError:
    print('SAVEGARAGE_DT_ADVERTISE is not an IP address, ignored: %r' % DT_ADVERTISE, flush=True)
    DT_ADVERTISE = ''
NETIFS = os.environ.get('SAVEGARAGE_NETIFS') == '1' or sys.platform in ('android', 'ios')
PORT =int(os.environ.get('SAVEGARAGE_PORT', '7283'))
import extras_native
extras_native.install()
import extras_memo
extras_memo.install()
import extras_warm
import extras_devices_boot
extras_devices_boot.run(DATA)
BIND = os.environ.get('SAVEGARAGE_HOST', '127.0.0.1')
ALLOW_NETS = [ipaddress.ip_network(n.strip(), strict=False) for n in os.environ.get('SAVEGARAGE_ALLOW', '127.0.0.0/8').split(',') if n.strip()]
OK_HOSTS = ['127.0.0.1', 'localhost'] + ([BIND] if BIND not in ('', '0.0.0.0', '127.0.0.1', 'localhost') else [])
import extras_devices
OK_HOSTS += [h for h in extras_devices.extra_hosts() if h not in OK_HOSTS]
TOKEN = os.environ.get('SAVEGARAGE_TOKEN', '')
if TOKEN and not re.fullmatch(r'[A-Za-z0-9_-]{32,128}', TOKEN):
    raise SystemExit('SAVEGARAGE_TOKEN must be 32 to 128 letters, digits, - or _')
COOKIE = 'sg_session_%d' % PORT
SHELL = os.environ.get('SAVEGARAGE_SHELL', '')
SHELL = SHELL if re.fullmatch(r'[a-z][a-z-]{0,15}/[0-9][0-9.]{0,15}', SHELL) else ''
CLOSED_PAGE = ('<!doctype html><meta charset="utf-8"><meta name="color-scheme" content="dark"><title>Save Garage</title>'
               '<body style="font:16px system-ui,sans-serif;background:#100f27;color:#f8f0e8;margin:3em">'
               '<h1>This Save Garage page has closed</h1><p>Open Save Garage again from its app.</p></body>').encode('utf-8')
WEBEDIT = os.environ.get('SAVEGARAGE_WEBEDIT') == '1'
WEBEDIT_BLOCK = ('/api/pair', '/api/download', '/api/upload', '/api/send-prep', '/api/retry-decrypt', '/api/decrypt-slot',
                 '/api/cloud-fix', '/api/signin', '/api/network', '/api/recover-slot', '/api/open-history', '/api/quit',
                 '/api/xbox-cloud/', '/api/xbox/', '/api/platform/', '/api/vodka/', '/api/local-enc/', '/api/mymods/hq')
WEBEDIT_ALLOW = frozenset((
    '/api/state', '/api/drafts', '/api/slot', '/api/slot-note', '/api/savedata', '/api/world', '/api/teleport/ground',
    '/api/completion', '/api/completion/reapply', '/api/progress-export', '/api/trophies', '/api/missions',
    '/api/items', '/api/items/catalog', '/api/garments', '/api/garment-names', '/api/models3d', '/api/outfit-art',
    '/api/player-pieces', '/api/player-pieces/look', '/api/wear-outfit/check', '/api/extras/outfits/plan', '/api/extras/play', '/api/outfit-editor', '/api/item-code', '/api/equip', '/api/story-hair', '/api/modded-looks', '/api/wardrobe-check',
    '/api/garage', '/api/mymods/char', '/api/mymods/origwords', '/api/local-open', '/api/local-close', '/api/local-file',
    '/api/preview', '/api/patch', '/api/patch-many', '/api/stash-edits', '/api/stunt-edits', '/api/cancel',
    '/api/webedit/download', '/api/webedit/guide',
))
WEBEDIT_ALLOW_PREFIX = ('/api/charlooks/', '/api/garage/', '/api/outfit-art/', '/api/webedit/')

def webedit_blocked(path):
    return any(path == p or path.startswith(p) for p in WEBEDIT_BLOCK)

def webedit_allowed(path):
    return path in WEBEDIT_ALLOW or path.startswith(WEBEDIT_ALLOW_PREFIX)

def webedit_refused(path):
    return path.startswith('/api/') and (webedit_blocked(path) or not webedit_allowed(path))
STATIC_TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
                '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2',
                '.gz': 'application/octet-stream'}

MAP_ART_DIR = Path(os.environ['SAVEGARAGE_MAP_ART_DIR']).resolve() if os.environ.get('SAVEGARAGE_MAP_ART_DIR') else None
MAP_ART_TYPES = {'.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.jpg': 'image/jpeg',
                 '.jpeg': 'image/jpeg', '.png': 'image/png', '.bin': 'application/octet-stream', '.gz': 'application/octet-stream'}

GTA_TITLES = list(gtatitles.KNOWN)
WORLD_KEYS = ('time', 'health', 'armour', 'lucia', 'jason', 'relationship', 'relationshipForce', 'levels', 'growth',
              'needs', 'relHold', 'fog', 'radio', 'contacts', 'news', 'season', 'builder') + (('teleport',) if savedit.TELEPORT else ())
NOWIN = 0x08000000 if os.name == 'nt' else 0
PY = sys.executable
INPROC = os.environ.get('SAVEGARAGE_INPROC') == '1'
if INPROC:
    import inproc
    inproc.install()
    PY = inproc.PYTHON
FW_PROGRAM = PY if INPROC else winfirewall.this_program()
LAST_SEEN ={'t': time.time()}

def py_cmd(mod, *args):
    head = [PY, '--mod'] if FROZEN else [PY, '-u', str(ROOT / 'engine' / 'main.py'), '--mod']
    return head + [mod, *map(str, args)]
LOCK = threading.RLock()

CFG = {}
try:
    CFG = json.loads((DATA / 'config.json').read_text('utf-8'))
except Exception:
    pass
if not isinstance(CFG, dict):
    CFG = {}

SIGNED_IN = 'garlicSaves'
DEV_KEY = os.environ.get(garlic.DEV_KEY_ENV) if garlic.valid_key(os.environ.get(garlic.DEV_KEY_ENV)) else None

PRIORITY_KEPT = 'priority'
PRIORITY_KEEP_FOR = 7 * 86400
PRIORITY_SKEW = 300

def kept_priority(v):
    if not isinstance(v, dict) or not isinstance(v.get('supporter'), bool):
        return None
    at, until = v.get('checkedAt'), v.get('supporterUntil')
    num = lambda x: isinstance(x, (int, float)) and not isinstance(x, bool) and x == x and 1e8 < x < 1e11
    if not num(at) or not (until is None or num(until)):
        return None
    return {'supporter': v['supporter'], 'until': float(until) if until is not None and v['supporter'] else None,
            'at': float(at), 'username': garlic.clean_username(v.get('username'))}

def priority_entry(prio, until, username, now=None):
    if not isinstance(prio, bool):
        return None
    until = until if prio and isinstance(until, (int, float)) and not isinstance(until, bool) else None
    return {'supporter': prio, 'supporterUntil': int(until) if until is not None else None,
            'checkedAt': int(time.time() if now is None else now), 'username': username or ''}

def remembered_priority(a, now=None):
    k = (a or {}).get('kept')
    if not k or k['username'] != ((a or {}).get('username') or ''):
        return None
    now = time.time() if now is None else now
    if k['at'] > now + PRIORITY_SKEW:
        return None
    if k['supporter'] and k['until'] is not None:
        return k if k['until'] > now else None
    return k if now - k['at'] <= PRIORITY_KEEP_FOR else None

def stored_signin(cfg):
    a = cfg.get(SIGNED_IN) if isinstance(cfg, dict) else None
    if not isinstance(a, dict) or not garlic.valid_key(a.get('workerKey')):
        return None
    inst = a.get('installationId')
    return {'key': a['workerKey'], 'installation': inst if isinstance(inst, str) and garlic.INSTALL_RE.fullmatch(inst) else '',
            'username': garlic.clean_username(a.get('username')), 'kept': kept_priority(a.get(PRIORITY_KEPT))}

ACCOUNT = {'signin': stored_signin(CFG)}
G = garlic.Garlic(CFG.get('serverUrl'), DEV_KEY or (ACCOUNT['signin'] or {}).get('key'), CFG.get('proxy'),
                  install_id=None if DEV_KEY else (ACCOUNT['signin'] or {}).get('installation'))
G.user_agent = garlic.user_agent(VERSION)
G.priority = lambda: account_priority()
GARLIC_STATS = garlicstats.Stats(lambda: G)

def garlic_route():
    d = GARLIC_STATS.get()
    if not d.get('ok') or not (d.get('workers') or 0) > 0:
        return None
    if d.get('closed') is False and not d.get('cooldown'):
        return 'open'
    prio = account_priority()
    return 'priority' if prio is True else 'workers' if prio is None else None

def garlic_usable():
    return garlic_route() in ('open', 'priority')

QUEUE_SETTING = 'queueWait'
QUEUE_WAIT_DEFAULT = None
QUEUE_WAIT_OLD_DEFAULT = 30
QUEUE_WAIT_MAX = 24 * 60

def queue_wait_minutes():
    if QUEUE_SETTING not in CFG:
        return QUEUE_WAIT_DEFAULT
    v = CFG.get(QUEUE_SETTING)
    if v is None:
        return None
    if isinstance(v, int) and not isinstance(v, bool) and 0 <= v <= QUEUE_WAIT_MAX:
        return v
    return QUEUE_WAIT_DEFAULT

def apply_queue_wait():
    m = queue_wait_minutes()
    G.queue_wait = None if m is None else m * 60

def queue_state():
    m = queue_wait_minutes()
    return {'on': m != 0, 'minutes': m, 'default': QUEUE_WAIT_DEFAULT}

def set_queue_wait(body):
    if 'minutes' not in body:
        raise ValueError('minutes must be given')
    m = body.get('minutes')
    if m is not None and (not isinstance(m, int) or isinstance(m, bool) or not 0 <= m <= QUEUE_WAIT_MAX):
        raise ValueError('minutes must be a whole number from 0 to %d, or null' % QUEUE_WAIT_MAX)
    save_config(**{QUEUE_SETTING: m})
    apply_queue_wait()
    return queue_state()

apply_queue_wait()

def _codec_keys():
    try:
        import xboxsave
        return xboxsave.parse_keys((DATA / 'xbox' / 'keys.json').read_bytes())
    except Exception:
        return None

OWN_STATS = {'keys': 0, 'decrypt': 0, 'encrypt': 0, 'resign': 0}
OWN_CHECK = {'result': None, 'at': None, 'setting': None}

def _own_worker():
    w = CFG.get('worker') if isinstance(CFG, dict) else None
    if isinstance(w, dict) and w.get('host'):
        try:
            import localworker, relayworker
            keys = _codec_keys() if relayworker.load_token() else None
            return (localworker.LocalWorker(w['host'], w.get('keyPort', localworker.KEY_PORT),
                                            w.get('jobPort', localworker.JOB_PORT), keys=keys), localworker.use_of(w))
        except Exception:
            return None, None
    return None, None

def _relay_keys():
    try:
        import relayworker
        r = relayworker.RelayWorker(version=VERSION)
        return r if r.available() else None
    except Exception:
        return None

def _failover_backend(own=None, use=None):
    if own is None and use is None:
        w = CFG.get('worker') if isinstance(CFG, dict) else None
        if isinstance(w, dict) and w.get('host'):
            own, use = _own_worker()
            if own is None:
                return None
    if own is not None and use != 'first':
        return own
    return _relay_keys()

def _backup_service(use=None):
    w = CFG.get('worker') if isinstance(CFG, dict) else None
    if isinstance(w, dict) and w.get('host'):
        import localworker
        if (use or localworker.use_of(w)) != 'first':
            return None
    try:
        import relayworker
        b = relayworker.RelayCrypto(version=VERSION)
        return b if b.available() else None
    except Exception:
        return None

def backup_on():
    return CFG.get(BACKUP_SETTING, True) is not False

BACKUP_SETTING = 'backupService'

def velocity_on():
    return CFG.get(VELOCITY_SETTING, True) is not False

VELOCITY_SETTING = 'velocityService'

def _garlic_side():
    return W.fallback if isinstance(W, garlic.FailoverGarlic) and W.first else W

POOL_SETTING = 'pool'

def _pool_cfg():
    p = CFG.get(POOL_SETTING) if isinstance(CFG, dict) else None
    return p if isinstance(p, dict) else {}

def pool_keys_allowed():
    return _pool_cfg().get('keys') is True

def pool_crypt_allowed():
    return _pool_cfg().get('crypt') is True

def _token_provider():
    try:
        import relayworker, installtoken
        return installtoken.TokenProvider(relayworker.load_token(), DATA)
    except Exception:
        return None

TOKEN_PROVIDER = _token_provider()

def _pool_keys_service():
    if TOKEN_PROVIDER is None or not TOKEN_PROVIDER.available():
        return None
    try:
        import relayworker
        p = relayworker.PoolWorker(version=VERSION, signer=TOKEN_PROVIDER.signer())
        return p if p.available() else None
    except Exception:
        return None

def _pool_crypt_service():
    if TOKEN_PROVIDER is None or not TOKEN_PROVIDER.available():
        return None
    try:
        import relayworker
        p = relayworker.PoolCrypto(version=VERSION, signer=TOKEN_PROVIDER.signer())
        return p if p.available() else None
    except Exception:
        return None

POOL_KEYS = _pool_keys_service()
POOL_CRYPT = _pool_crypt_service()

def velocity_failover_on():
    return velocity.failover_on()

class _VelocityChainMember:

    def __init__(self, inner):
        self._inner = inner

    def __getattr__(self, name):
        return getattr(self._inner, name)

    def _call(self, op, args, kw):
        try:
            return getattr(self._inner, op)(*args, **kw)
        except velocity.VelocityError as e:
            raise garlic.Unavailable(503) from e

    def decrypt(self, *a, **k):
        return self._call('decrypt', a, k)

    def encrypt(self, *a, **k):
        return self._call('encrypt', a, k)

    def resign(self, *a, **k):
        return self._call('resign', a, k)

def _velocity_crypt():
    if not velocity_failover_on():
        return None
    try:
        return _VelocityChainMember(velocity.from_env(version=VERSION))
    except Exception:
        return None

def velocity_allowed():
    try:
        return velocity_on() and account_priority() is not True
    except Exception:
        return False

VELOCITY_CRYPT = _velocity_crypt()

def crypto_failover(op, phase, error):
    fallback = getattr(_garlic_side(), 'fallback', None)
    service = getattr(fallback, 'SERVICE', 'the worker')
    refused = error.error if isinstance(error, garlic.ResultRefused) else None
    if phase in ('start', 'back') and offdevice_service(service):
        with LOCK:
            said = JOB.get('accountSaid')
            JOB['accountSaid'] = True
        if not said:
            log(account_line())
    if phase == 'start' and isinstance(refused, DamagedCopy):
        log('GarlicSaves sent back a damaged copy (%s), so %s is decrypting it' % (refused, service))
    elif phase == 'start' and refused is not None:
        log("GarlicSaves sent back a result that failed Save Garage's check, so %s is doing the %s" % (service, op))
    elif phase == 'start' and isinstance(error, garlic.FreeWait):
        log('Trying %s again for this %s (%s)' % (service, op, error))
    elif phase == 'start' and isinstance(error, garlic.QueueBusy):
        log("GarlicSaves hasn't finished this %s yet (%s), so %s is trying it too; the first good result is used, and "
            "only that one" % (op, error, service))
    elif phase == 'start':
        log("GarlicSaves couldn't %s this save (%s), so %s is doing it" % (op, garlic_why(error), service))
    elif phase in ('wait', 'again', 'park', 'unreachable'):
        log('%s (%s)' % (str(error)[:1].upper() + str(error)[1:], op))
    elif phase == 'held':
        log("GarlicSaves couldn't take this %s yet (%s), so Save Garage keeps waiting" % (op, garlic_why(error)))
    elif phase == 'busy':
        again = getattr(error, 'again_in', None)
        log('%s is busy too (%s), trying it again in %d s' % (service, str(error)[:120], again if isinstance(again, int)
                                                                and again > 0 else garlic.FailoverGarlic.BACKUP_EVERY))
    elif phase == 'waitover':
        log('Stopped waiting: %s (%s)' % (error, op))
    elif phase == 'done':
        log('%s: %s finished' % (service, op))
        if offdevice_service(service):
            with LOCK:
                if JOB.get('status') == 'running':
                    if op not in JOB.setdefault('backup', []):
                        JOB['backup'].append(op)
                    JOB['backupBy'] = service
        elif fallback is not None and (fallback is OWN or service == getattr(OWN, 'SERVICE', None)):
            own_did(op)
    elif phase == 'resume':
        log('Waiting for GarlicSaves to %s it instead' % op)
    elif phase == 'back':
        log('%s (%s)' % (error, op))
    elif phase == 'superseded':
        log("GarlicSaves finished the %s first, so %s's try was stopped and not used" % (op, service))
    elif isinstance(refused, DamagedCopy):
        log('%s sent back a damaged copy too (%s)' % (service, refused))
    elif refused is not None:
        log("%s's result failed Save Garage's check too" % service)
    else:
        log("%s couldn't %s it either: %s" % (service, op, str(error)[:200]))

def garlic_why(error):
    if isinstance(error, garlic.JobTimedOut):
        why = str(error)
    elif isinstance(error, garlic.JobFailed):
        why = "its worker couldn't finish the image: %s" % str(error)[:120]
    elif isinstance(error, garlic.BadResult):
        why = "what it sent back isn't a save image"
    elif isinstance(error, garlic.RateLimited) or (isinstance(error, (garlic.NetworkError, garlic.Unavailable))
                                                   and not isinstance(error, garlic.Challenged) and G.limited()):
        left = G.limit_left()
        why = 'it is limiting requests' + (', for about %d s more' % left if left else '')
    elif isinstance(error, garlic.KeyDisabled):
        why = 'it turned the request down for this sign-in (HTTP %s)' % error.status
    elif isinstance(error, garlic.Unavailable):
        why = 'it is down or overloaded (HTTP %s)' % error.status
    else:
        why = 'no answer from it'
    if account_priority() is not True:
        try:
            d = GARLIC_STATS.peek()
        except Exception:
            d = {}
        if d.get('ok') and (d.get('closed') or d.get('cooldown')):
            n = d.get('freeQueued')
            why += "; its free queue is closed" + (' (%d waiting)' % n if isinstance(n, int) else '')
    return why

def relayworker_pool_service():
    try:
        import relayworker
        return relayworker.POOL_SERVICE
    except Exception:
        return 'a community console in the Save Garage pool'

OFFDEVICE_SERVICES = ("Save Garage's backup service", relayworker_pool_service(), velocity.VelocityCrypt.SERVICE)

def offdevice_service(name):
    return bool(name) and name in OFFDEVICE_SERVICES

def crypt_service_key(service, by):
    if service in ('worker', 'bothWorker'):
        return 'worker'
    if service in ('backup', 'both'):
        if by == velocity.VelocityCrypt.SERVICE:
            return 'velocity'
        if by and 'pool' in by:
            return 'pool'
        return 'backup'
    return 'garlic'

def own_did(what):
    with LOCK:
        OWN_STATS[what] = OWN_STATS.get(what, 0) + 1
        if JOB.get('status') == 'running' and what not in JOB.setdefault('worker', []):
            JOB['worker'].append(what)

def _own_why(error):
    refused = error.error if isinstance(error, garlic.ResultRefused) else None
    if isinstance(refused, DamagedCopy):
        return 'it sent back a damaged copy (%s)' % refused
    if refused is not None:
        return "what it sent back failed Save Garage's check"
    text = str(error)
    if type(error).__module__ == 'localworker' and text:
        return (text[len('network: '):] if text.startswith('network: ') else text)[:200]
    return type(error).__name__

def own_first_notify(op, phase, error):
    if phase == 'own':
        log('Your PS5: %s finished' % op)
        own_did(op)
    elif phase == 'start':
        log("Your PS5 couldn't %s this save (%s), so GarlicSaves is doing it" % (op, _own_why(error)))
    elif phase == 'done':
        log('GarlicSaves: %s finished' % op)
    elif phase == 'failed':
        log("GarlicSaves couldn't %s it either: %s" % (op, str(error)[:200]))

def own_first_now():
    return OWN is not None and (OWN_USE == 'first' or not G.key)

def _key_fallback(local):
    if POOL_KEYS is None:
        return local
    is_relay = getattr(local, 'SERVICE', '') == 'the Save Garage relay'
    ms = []
    if local is not None and not is_relay:
        ms.append(poolrouting.Member(local))
    ms.append(poolrouting.Member(POOL_KEYS, pool_keys_allowed))
    if local is not None and is_relay:
        ms.append(poolrouting.Member(local, backup_on))
    return poolrouting.KeyChain(ms, default_service=ms[0].service.SERVICE)

def _crypt_fallback(fallback, backup):
    velo = VELOCITY_CRYPT
    if POOL_CRYPT is None and velo is None:
        return fallback
    own_fb = fallback if (fallback is not None and fallback is not backup) else None
    ms = []
    if own_fb is not None:
        ms.append(poolrouting.Member(own_fb))
    if velo is not None:
        ms.append(poolrouting.Member(velo, velocity_allowed))
    if POOL_CRYPT is not None:
        ms.append(poolrouting.Member(POOL_CRYPT, pool_crypt_allowed))
    if backup is not None:
        ms.append(poolrouting.Member(backup, backup_on))
    return poolrouting.CryptChain(ms, default_service=ms[0].service.SERVICE)

def build_backends():
    own, use = _own_worker()
    first = own is not None and use == 'first'
    local = _failover_backend(own, use) if own is not None else _failover_backend()
    crypto = own if getattr(own, 'keys', None) is not None else None
    backup = _backup_service(use) if crypto is None or first else None
    fallback = crypto if crypto is not None and not first else backup
    crypt_fb = _crypt_fallback(fallback, backup)
    if isinstance(crypt_fb, poolrouting.CryptChain):
        wg = garlic.FailoverGarlic(G, crypt_fb, allowed=crypt_fb.any_allowed, notify=crypto_failover,
                                   garlic_stats=GARLIC_STATS.get,
                                   garlic_up=garlic_route, priority=lambda: account_priority())
    elif crypt_fb is not None:
        wg = garlic.FailoverGarlic(G, crypt_fb, allowed=(backup_on if crypt_fb is backup else None),
                                   notify=crypto_failover, garlic_stats=GARLIC_STATS.get,
                                   garlic_up=garlic_route, priority=lambda: account_priority())
    else:
        wg = G
    w = garlic.FailoverGarlic(crypto, wg, notify=own_first_notify, first=own_first_now) if crypto is not None else wg
    return {'own': own, 'use': use, 'local': local, 'crypto': crypto, 'backup': backup, 'fallback': fallback, 'W': w}

def _use_backends(b):
    global OWN, OWN_USE, LOCAL_WORKER, _CRYPTO_FALLBACK, BACKUP, _FALLBACK, W
    OWN, OWN_USE, LOCAL_WORKER, _CRYPTO_FALLBACK = b['own'], b['use'], b['local'], b['crypto']
    BACKUP, _FALLBACK, W = b['backup'], b['fallback'], b['W']
    r = RELAY.get('r') if 'RELAY' in globals() else None
    if r is not None:
        key_fb = _key_fallback(LOCAL_WORKER)
        r.local = key_fb
        r.local_allowed = key_fb.any_allowed if isinstance(key_fb, poolrouting.KeyChain) else key_backup_allowed
        r.first, r.first_allowed = OWN, own_first_now

def key_fallback_ready():
    if LOCAL_WORKER is not None and LOCAL_WORKER is not OWN and key_backup_allowed():
        return True
    return False

OWN = OWN_USE = LOCAL_WORKER = _CRYPTO_FALLBACK = BACKUP = _FALLBACK = W = None
_use_backends(build_backends())

def backup_state():
    return {'available': BACKUP is not None, 'on': backup_on()}

def velocity_state():
    return {'available': VELOCITY_CRYPT is not None, 'on': velocity_on()}

def pool_state():
    return {'available': (POOL_KEYS is not None or POOL_CRYPT is not None),
            'keys': pool_keys_allowed(), 'crypt': pool_crypt_allowed()}

def backend_reachable():
    if _CRYPTO_FALLBACK is not None and own_first_now():
        return _CRYPTO_FALLBACK.reachable() or G.reachable()
    return G.reachable() or (_CRYPTO_FALLBACK is not None and _CRYPTO_FALLBACK.reachable())

def unreachable_code():
    return 'tls_revocation_check' if getattr(G, 'tls_revocation', False) else 'garlic_unreachable'

def _open_new(tmp):
    flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, 'O_BINARY', 0)
    try:
        return os.open(str(tmp), flags, 0o600)
    except FileNotFoundError as e:
        if not tmp.parent.is_dir():
            tmp.parent.mkdir(parents=True, exist_ok=True)
            return os.open(str(tmp), flags, 0o600)
        raise PermissionError(errno.EACCES, os.strerror(errno.EACCES), str(tmp)) from e

def write_private(path, text):
    path = Path(path)
    tmp = path.with_name('%s.%s.tmp' % (path.name, secrets.token_hex(4)))
    stdfds.repair()
    fd = _open_new(tmp)
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(text if isinstance(text, bytes) else text.encode('utf-8'))
            f.flush()
            os.fsync(f.fileno())
        if os.name != 'nt':
            os.chmod(str(tmp), 0o600)
        os.replace(str(tmp), str(path))
    except BaseException:
        try:
            os.unlink(str(tmp))
        except OSError:
            pass
        raise
    if os.name != 'nt':
        try:
            d = os.open(str(path.parent), os.O_RDONLY)
            try:
                os.fsync(d)
            finally:
                os.close(d)
        except OSError:
            pass

CONFIG_BROKEN_KEEP = 3
CONFIG_NOTE = {'line': None}

def set_aside_config(path, why):
    def order(q):
        m = re.search(r'\.broken-(\d{8}-\d{6})(?:-(\d+))?$', q.name)
        return (m.group(1), int(m.group(2) or 1)) if m else ('', 0)
    stamp = time.strftime('%Y%m%d-%H%M%S')
    had = sorted(path.parent.glob(path.name + '.broken-*'), key=order)
    n = max([order(q)[1] + 1 for q in had if order(q)[0] == stamp] or [1])
    dest = path.with_name('%s.broken-%s%s' % (path.name, stamp, '-%d' % n if n > 1 else ''))
    while os.path.lexists(str(dest)):
        n += 1
        dest = path.with_name('%s.broken-%s-%d' % (path.name, stamp, n))
    os.replace(str(path), str(dest))
    for old in sorted(path.parent.glob(path.name + '.broken-*'), key=order)[:-CONFIG_BROKEN_KEEP]:
        try:
            old.unlink()
        except OSError:
            pass
    line = ('Settings: the old settings file (config.json in the Save Garage data folder) was unreadable (%s), so it '
            'was set aside as %s and a new one was written with the %d settings Save Garage still had.'
            % (why, dest.name, len(CFG)))
    CONFIG_NOTE['line'] = line
    log(line)
    print(line, file=sys.stderr, flush=True)
    return dest.name

def config_write_cause(e, path=None):
    path = Path(path or DATA / 'config.json')
    folder = path.parent
    name = errno.errorcode.get(e.errno, 'errno %s' % e.errno) if isinstance(e.errno, int) else type(e).__name__
    cause, why = 'other', 'an error the system gave'
    uid = os.getuid() if hasattr(os, 'getuid') else None
    if e.errno in DISK_FULL_ERRNO or getattr(e, 'winerror', None) in DISK_FULL_WINERROR:
        cause, why = 'disk_full', 'the drive that holds the Save Garage data folder is full'
    elif e.errno == errno.EROFS:
        cause, why = 'read_only', 'the drive that holds the Save Garage data folder is read-only'
    elif e.errno in (errno.ENOENT, errno.ENOTDIR):
        cause, why = 'path_not_found', ('the Save Garage data folder could not be found (it may have been moved or '
                                        'deleted, or Save Garage is running from inside a zip)')
    elif e.errno in DENIED_ERRNO or isinstance(e, PermissionError):
        cause, why = 'denied', 'the system refused it (an antivirus or a privacy setting can do that)'
        for p, what in ((folder, 'the Save Garage data folder'), (path, 'its settings file (config.json)')):
            try:
                st = p.stat()
            except OSError:
                continue
            if uid is not None and st.st_uid != uid:
                cause = 'not_owner'
                why = ('%s belongs to another user (uid %d, Save Garage runs as uid %d), as when Save Garage was '
                       'started once with sudo or as an administrator' % (what, st.st_uid, uid))
                break
        else:
            if folder.exists() and not os.access(str(folder), os.W_OK):
                cause, why = 'folder_not_writable', 'the Save Garage data folder isn\'t writable'
            elif path.exists() and not os.access(str(path), os.R_OK | os.W_OK):
                cause, why = 'file_not_writable', 'its settings file (config.json) isn\'t readable and writable'
    return {'cause': cause, 'line': 'Settings: config.json in the Save Garage data folder couldn\'t be saved (%s): %s.'
            % (name, why)}

def save_config(remove=(), **changes):
    path = DATA / 'config.json'
    with LOCK:
        bad = None
        try:
            cur = json.loads(path.read_text('utf-8'))
        except FileNotFoundError:
            cur = {}
        except ValueError:
            bad = 'not valid JSON'
        else:
            if not isinstance(cur, dict):
                bad = 'not a JSON object'
        if bad:
            set_aside_config(path, bad)
            cur = dict(CFG)
        elif not changes and not any(k in cur for k in remove):
            return
        cur.update(changes)
        for k in remove:
            cur.pop(k, None)
        DATA.mkdir(parents=True, exist_ok=True)
        write_private(path, json.dumps(cur, indent=2))
        give_back_data([DATA, path], recurse=False)
        CFG.update(changes)
        for k in remove:
            CFG.pop(k, None)

def give_back_data(paths=None, recurse=True):
    try:
        n = privports.give_back(DATA, paths=paths, recurse=recurse)
    except Exception:
        return 0
    if n and paths is None:
        say_log('Started with administrator rights (sudo): %d file%s in the data folder given back to the user who '
                'started Save Garage.' % (n, '' if n == 1 else 's'))
    return n

GIVE_BACK_EVERY = 60

def give_back_watch():
    while True:
        time.sleep(GIVE_BACK_EVERY)
        give_back_data()

def private_data_folder(folder=None):
    folder = Path(folder or DATA)
    if os.name == 'nt':
        return False
    try:
        st = folder.stat()
        if folder.is_symlink() or st.st_uid != os.geteuid() or not st.st_mode & 0o077:
            return False
        os.chmod(str(folder), 0o700)
        return True
    except (OSError, AttributeError):
        return False

def load_signin():
    path = DATA / 'config.json'
    try:
        cfg = json.loads(path.read_text('utf-8'))
    except (OSError, ValueError):
        cfg = {}
    a = stored_signin(cfg)
    if a and os.name != 'nt':
        try:
            if path.stat().st_mode & 0o077:
                os.chmod(str(path), 0o600)
        except OSError:
            pass
    with LOCK:
        ACCOUNT['signin'] = a
        G.set_signin(DEV_KEY or (a or {}).get('key'), None if DEV_KEY else (a or {}).get('installation'))
    return a

import extras_live

def use_page(folder):
    global UI
    UI = Path(folder)
    CACHE.clear()

UPDATER = extras_live.Live(VERSION, ROOT, proxy=G.proxy, config=lambda: CFG, use_page=use_page)
RESTART = threading.Event()
SRV = {'s': None}

STATE = {'console': None, 'paired': False, 'pairingStatus': 'unpaired', 'session': None, 'user': None, 'entryId': None, 'title': None, 'fileCount': 0,
         'slots': [], 'skipped': [], 'users': [], 'readyToUpload': False, 'network': None, 'reuseSummary': None,
         'platform': None, 'encrypted': None, 'titleCopy': None, 'removedSaves': [], 'localFrom': None}
JOB = {'id': 0, 'kind': None, 'status': 'idle', 'stage': None, 'needPower': False, 'progress': None, 'error': None, 'hint': None, 'accounts': None,
       'wait': None, 'log': [], 'backup': [], 'crypto': {}}
CHOICE = {'event': threading.Event(), 'owner': None, 'title': None}
CANCEL = threading.Event()
G.stop = CANCEL
PROC = {'p': None}
RELAY = {'r': None}
CHARLOOKS_CUSTOM = {'folder': None, 'items': {}}

LINE_SETTING = 'saveLine'

def line_on():
    forced = saveline.env_setting()
    return forced if forced is not None else CFG.get(LINE_SETTING) is True

def _line_signer():
    if TOKEN_PROVIDER is None or not TOKEN_PROVIDER.available():
        return None
    import installtoken
    return installtoken.Signer(TOKEN_PROVIDER.shared)

def _line_install_signer():
    if TOKEN_PROVIDER is None or not TOKEN_PROVIDER.enrolled():
        return None
    return TOKEN_PROVIDER.signer()

def _garlic_fine():
    st = G.health.state()
    return bool(st and st.get('state') == 'ok')

def _key_seconds():
    k = G.health.recent('keys')
    return k['seconds'] if k else None

def keys_slow():
    k = G.health.recent('keys')
    return bool(k and (k['seconds'] >= garlic.Health.KEYS_SLOW or k['state'] != 'ok')) or LINE.keys_slow()

LINE = saveline.Line(_line_signer, lambda: TOKEN_PROVIDER.install_id() if TOKEN_PROVIDER is not None else None,
                     data_dir=DATA, enabled=line_on, version=VERSION, per_install=_line_install_signer,
                     healthy=_garlic_fine, key_seconds=_key_seconds)
G.line = LINE
TURN = {'p': None, 'since': None}

def line_state():
    return {'on': line_on(), 'available': _line_signer() is not None, 'forced': saveline.env_setting() is not None,
            'needsQueueWait': line_on() and not G.holds()}

def reach_out_after():
    return DT_ANNOUNCE_AFTER if DT_ANNOUNCE_AFTER and CFG.get(REACH_OUT_SETTING) is True else 0

def reach_out_state():
    return {'available': bool(DT_ANNOUNCE_AFTER), 'on': bool(reach_out_after()), 'after': DT_ANNOUNCE_AFTER}

def set_reach_out(body):
    on = body.get('on')
    if not isinstance(on, bool):
        raise ValueError('on must be true or false')
    if on and not DT_ANNOUNCE_AFTER:
        raise Fail('bad_request', 'reaching out to the PS5 is a Windows setting')
    if on:
        save_config(**{REACH_OUT_SETTING: True})
    else:
        save_config(remove=(REACH_OUT_SETTING,))
    return reach_out_state()

def set_line(body):
    on = body.get('on')
    if not isinstance(on, bool):
        raise ValueError('on must be true or false')
    if on:
        save_config(**{LINE_SETTING: True})
    else:
        save_config(remove=(LINE_SETTING,))
    return line_state()

def line_can_skip(lane):
    try:
        if lane == 'transfer':
            return OWN is not None or bool(key_fallback_ready())
        side = _garlic_side()
        return isinstance(side, garlic.FailoverGarlic) and side._can_failover()
    except Exception:
        return False

def line_reserve(kind):
    if not (LINE.usable() and G.holds()) or own_first_now():
        return None
    if keys_slow() and line_can_skip('transfer'):
        log('GarlicSaves\' transfer keys are slow right now, so Save Garage asks its other key sources first.')
        with LOCK:
            JOB['keyNote'] = 'sources'
        return None
    stage('line_wait')
    limit = G.hold_limit()
    TURN['since'] = time.monotonic()
    try:
        turn = LINE.wait_turn('transfer', 'keys', stop=CANCEL, limit=None if math.isinf(limit) else limit)
    except saveline.LineSkipped:
        log('Not waiting in the Save Garage line: going ahead now.')
        return None
    if not turn.real and not math.isinf(limit) and time.monotonic() - TURN['since'] >= limit:
        raise Fail('key_queue_cap', "waited %d min in the Save Garage line, the most Save Garage is set to wait"
                   % max(1, round(limit / 60)))
    if turn.express or turn.ticket is not None:
        TURN['p'] = turn
        log('Your turn in the Save Garage line: %s.'
            % ('start Data Transfer on the PS5 now' if kind == 'upload' else 'connecting to the PS5'))
    else:
        log('The Save Garage line is off or can\'t be reached: going to GarlicSaves directly.')
    return turn

TURN_OUTCOMES = {'key_timeout': 'timeout', 'key_queue_cap': 'timeout', 'key_rate_limited': 'rate_limited',
                 'send_keys_late': 'timeout',
                 'garlic_unreachable': 'down', 'garlic_unavailable': 'down', 'garlic_result_pending': 'down',
                 'cancelled': 'cancelled'}

def line_turn_end():
    turn, TURN['p'], TURN['since'] = TURN['p'], None, None
    if turn is None:
        return
    try:
        err = JOB.get('error') or {}
        outcome = 'ok' if JOB.get('status') == 'done' else TURN_OUTCOMES.get(err.get('code'), 'unused')
        if outcome == 'ok' and not turn.started:
            outcome = 'unused'
        turn.done(outcome, key_seconds=_key_seconds())
    except Exception:
        pass

HOME = os.path.expanduser('~')
CONSOLE_DIR_RE = re.compile(r'(consoles[\\/]+)[0-9A-Fa-f]{12}(?![0-9A-Fa-f])')

def scrub(msg):
    s = str(msg)
    for path, short in ((str(DATA), '<data>'), (HOME, '~')):
        if len(path) > 3:
            for p in dict.fromkeys((path, path.replace('\\', '\\\\'))):
                s = s.replace(p, short)
    s = USER_DIR_RE.sub(r'\1<user>', s)
    return CONSOLE_DIR_RE.sub(r'\1<console>', s)

USER_DIR_RE = re.compile(r'(?i)((?:\b[A-Z]:(?:\\\\|\\|/)+(?:Users|Documents and Settings)|/home|/Users)(?:\\\\|\\|/)+)'
                         r'(?!<user>)[^\\/\s"\'<>]+')

def internal_detail(e, step):
    where = ''
    try:
        tb = traceback.extract_tb(e.__traceback__) if e.__traceback__ is not None else []
        if tb:
            where = ' in %s (%s:%d)' % (tb[-1].name, os.path.basename(tb[-1].filename), tb[-1].lineno or 0)
    except Exception:
        pass
    return scrub('%s: %s%s: %r' % (step, type(e).__name__, where, e))[:300]

def log(msg):
    with LOCK:
        JOB['log'].append({'t': round(time.time(), 1), 'm': scrub(msg)[:300]})
        del JOB['log'][:-200]
        JOB['activeMono'] = time.monotonic()

def log_lines(msg, limit=300):
    msg = msg.strip()
    while len(msg) > limit:
        cut = max(msg.rfind('. ', 0, limit), msg.rfind(', ', 0, limit))
        cut = cut + 1 if cut > 0 else limit
        log(msg[:cut].strip())
        msg = msg[cut:].strip()
    if msg:
        log(msg)

def key_line(msg):
    log(msg)
    if msg.startswith('Key service: your PS5 answered'):
        own_did('keys')
        return
    late = re.match(r'Key service: answered in ([0-9.]+) s', msg)
    if msg.startswith('Key service:') and (not late or float(late.group(1)) > KEY_WAIT):
        with LOCK:
            if JOB.get('kind') == 'upload' and JOB.get('status') == 'running':
                JOB['keyBusy'] = True

TRACE_PART = 2000

def log_traceback(e):
    parts = [scrub(p) for p in traceback.format_exception(type(e), e, e.__traceback__)]
    text = ''.join(p if len(p) <= TRACE_PART else p[:TRACE_PART] + '…\n' for p in parts).rstrip()
    with LOCK:
        JOB['log'].append({'t': round(time.time(), 1), 'm': text})
        del JOB['log'][:-200]

LIMITS_FILE = 'garlic-limits.json'

KEYS_FILE = 'garlic-keys.json'

def keep_limits():
    G.key_count = garlic.KeyCount(DATA / KEYS_FILE)
    got = G.keep_limits(garlic.LimitStore(DATA / LIMITS_FILE))
    now = time.monotonic()
    words = {'limited': 'GarlicSaves rate limit', 'queueBusy': 'backup first', 'relayPause': 'key relay pause'}
    for k, until in sorted(got.items()):
        log('Kept from before the restart: %s, %d s left' % (words[k], math.ceil(until - now)))
    return got

def key_backup_allowed():
    return getattr(LOCAL_WORKER, 'SERVICE', '') != 'the Save Garage relay' or backup_on()

KEY_BUSY_RECENT = 180

def _own_answers():
    c = OWN_CHECK
    if OWN is None or c['result'] is None or c['setting'] != own_setting_key(OWN) \
            or time.monotonic() - c['at'] > KEY_BUSY_RECENT:
        return None
    return bool(c['result'].get('keys'))

def key_service_state():
    if OWN is not None:
        answers = _own_answers()
        if answers is not False:
            return {'ready': True, 'why': None, 'seconds': None}
        if not G.key:
            return {'ready': False, 'why': 'worker', 'seconds': None}
    if key_fallback_ready():
        return {'ready': True, 'why': None, 'seconds': None}
    if G.limited():
        return {'ready': False, 'why': 'limited', 'seconds': G.limit_left()}
    r = RELAY['r']
    left = r.paused() if r is not None else 0
    if left:
        return {'ready': False, 'why': 'paused', 'seconds': math.ceil(left)}
    why, left = free_queue_block(garlic_stats_known())
    if why:
        return {'ready': False, 'why': why, 'seconds': left}
    keys = G.health.recent('keys')
    if keys and keys['state'] == 'busy' and keys['ago'] <= KEY_BUSY_RECENT:
        return {'ready': False, 'why': 'busy', 'seconds': None}
    return {'ready': True, 'why': None, 'seconds': None}

KEY_REFUSED_RECENT = 2 * 3600

def key_service_page():
    st = key_service_state()
    seen = G.limit_seen
    ago = None if seen is None or not st['ready'] or _keys_elsewhere() else int(time.monotonic() - seen)
    return dict(st, refusedAgo=ago if ago is not None and ago <= KEY_REFUSED_RECENT else None)

def key_service_check():
    if OWN is not None:
        if own_check(OWN)['keys']:
            return {'ready': True, 'why': None, 'seconds': None, 'worker': True}
        st = dict(key_service_state(), worker=False)
    else:
        st = key_service_state()
    if st['ready'] and not key_fallback_ready():
        if not G.reachable():
            return dict(st, ready=False, why='unreachable', seconds=None)
        if G.limited():
            return dict(st, ready=False, why='limited', seconds=G.limit_left())
        why, left = free_queue_block(garlic_stats_known())
        if why:
            return dict(st, ready=False, why=why, seconds=left)
    return st

PS5_KEY_MINUTES = 8
KEY_GATE_EVERY = 2
KEY_GATE_PROBE = 30
KEY_STATS_FRESH = 120
KEY_GATE_WAITS = ('limited', 'paused', 'closed', 'busy', 'down', 'unreachable')
KEY_GATE_WORDS = {'limited': "this sign-in reached GarlicSaves' limit", 'paused': "Save Garage's pause after slow key "
                  'requests', 'closed': "GarlicSaves' free queue is closed", 'busy': 'GarlicSaves is very busy',
                  'down': 'GarlicSaves has no workers online', 'unreachable': "GarlicSaves can't be reached"}
KEYS_GAVE_UP = 180

def garlic_stats_known():
    best = GARLIC_STATS.peek()
    kept = getattr(G, 'reach_stats', None)
    if kept:
        try:
            at, body = kept
            d = garlicstats.normalize(json.loads(body))
            age = max(0, int(time.monotonic() - at))
            if d is not None and (not best.get('ok') or age < (best.get('age') or 0)):
                best = dict(d, ok=True, age=age)
        except (ValueError, TypeError, UnicodeDecodeError):
            pass
    return best

def free_queue_block(d):
    if not isinstance(d, dict) or not d.get('ok') or (d.get('age') or 0) > KEY_STATS_FRESH:
        return None, None
    if d.get('workers') == 0:
        return 'down', None
    if d.get('closed') is True or d.get('cooldown') is True:
        prio = account_priority()
        if prio is True:
            return None, None
        r, age = d.get('reopenIn'), d.get('age') or 0
        left = math.ceil(r - age) if isinstance(r, (int, float)) and r - age > 0 else None
        return ('closed' if prio is False else 'busy'), left
    return None, None

def _keys_elsewhere():
    return key_fallback_ready() or (OWN is not None and _own_answers() is not False)

def key_gate(probe=False):
    if probe and G.key and not _keys_elsewhere() and not G.reachable():
        return {'why': 'unreachable', 'seconds': None}
    st = key_service_state()
    return None if st['ready'] else {'why': st['why'], 'seconds': st['seconds']}

def key_gate_wait():
    known = garlic_stats_known()
    g = key_gate(probe=not known.get('ok') or (known.get('age') or 0) > KEY_STATS_FRESH)
    if g is None:
        return 0.0
    if not (G.holds() and g['why'] in KEY_GATE_WAITS):
        raise Fail('key_service_busy', g['why'] + (' %d s' % g['seconds'] if g['seconds'] else ''))
    limit = G.hold_limit()
    t0 = probed = time.monotonic()
    log('Waiting for GarlicSaves before the PS5 step: %s. A PS5 waits only about %d minutes for its transfer keys, so '
        'Save Garage starts the PS5 step once a key request can go out at once. Nothing is sent meanwhile.'
        % (KEY_GATE_WORDS.get(g['why'], g['why']), PS5_KEY_MINUTES))
    stage('key_gate')
    last = g['why']
    try:
        while g is not None:
            with LOCK:
                JOB['keyGate'] = {'why': g['why'], 'seconds': g['seconds'], 'since': t0, 'limit': queue_wait_minutes()}
                JOB['activeMono'] = time.monotonic()
            if g['why'] != last:
                last = g['why']
                log('Still waiting for GarlicSaves before the PS5 step: %s.' % KEY_GATE_WORDS.get(last, last))
            waited = time.monotonic() - t0
            if waited >= limit:
                raise Fail('key_gate_cap', "waited %d min for GarlicSaves before the PS5 step (%s), the most Save "
                           "Garage is set to wait; the PS5 step didn't start"
                           % (max(1, round(waited / 60)), KEY_GATE_WORDS.get(last, last)))
            if CANCEL.wait(KEY_GATE_EVERY):
                raise Fail('cancelled', 'cancelled while waiting for GarlicSaves before the PS5 step')
            now = time.monotonic()
            probe = now - probed >= KEY_GATE_PROBE
            if probe:
                probed = now
            g = key_gate(probe)
    finally:
        with LOCK:
            JOB.pop('keyGate', None)
    waited = time.monotonic() - t0
    log('GarlicSaves can take a key request at once now (after %d min %d s), so the PS5 step starts.'
        % (waited // 60, waited % 60))
    stage('preparing')
    return waited

def relay():
    if RELAY['r'] is None:
        key_fb = _key_fallback(LOCAL_WORKER)
        RELAY['r'] = garlic.OracleRelay(
            G, key_line, wait=key_wait, local=key_fb,
            local_allowed=(key_fb.any_allowed if isinstance(key_fb, poolrouting.KeyChain) else key_backup_allowed),
            first=OWN, first_allowed=own_first_now)
        RELAY['r'].garlic_up = garlic_usable
    return RELAY['r']

def vendor_env(extra=None):
    e = dict(os.environ, PYTHONIOENCODING='utf-8', PYTHONUNBUFFERED='1')
    e.pop(garlic.DEV_KEY_ENV, None)
    e.update(extra or {})
    return e

PAIRING_TMP = {'dir': None}
FW_PAIR_RE = re.compile(r'^pairing-([0-9a-fA-F]{8})\.bin$')
GT_PAIR_RE = re.compile(r'^([0-9a-fA-F]{12})-([0-9a-fA-F]{8})$')

def remember_pairing():
    return CFG.get('rememberPairing', True) is not False

def session_pairing_dir():
    if PAIRING_TMP['dir'] is None:
        d = Path(tempfile.mkdtemp(prefix='savegarage-pairing-'))
        if os.name != 'nt':
            os.chmod(str(d), 0o700)
        PAIRING_TMP['dir'] = d
    return PAIRING_TMP['dir']

def cleanup_session_pairings():
    d = PAIRING_TMP.get('dir')
    PAIRING_TMP['dir'] = None
    if d is not None:
        shutil.rmtree(d, ignore_errors=True)

atexit.register(cleanup_session_pairings)

AWAKE = keepawake.KeepAwake(log=lambda m: log(m), enabled=False)
atexit.register(AWAKE.shutdown)

def awake_off():
    AWAKE.shutdown()

def _valid_prefix(path):
    try:
        return path.exists() and not path.is_symlink() and path.is_file() and path.stat().st_size == 32
    except OSError:
        return False

def console_dir():
    return DATA / 'consoles' / STATE['console']['hostId']

def prefix_path(persistent=None):
    c = STATE['console']
    keep = remember_pairing() if persistent is None else persistent
    if keep:
        return console_dir() / ('pairing-%s.bin' % c['firmware'])
    return session_pairing_dir() / c['hostId'] / ('pairing-%s.bin' % c['firmware'])

def _existing_prefix(c, persistent=None):
    keep = remember_pairing() if persistent is None else persistent
    if keep:
        p = DATA / 'consoles' / c['hostId'] / ('pairing-%s.bin' % c['firmware'])
    else:
        root = PAIRING_TMP.get('dir')
        if root is None:
            return None
        p = root / c['hostId'] / ('pairing-%s.bin' % c['firmware'])
    return p if _valid_prefix(p) else None

def _has_previous_pairing(c):
    fw = c['firmware'].upper()
    host = c['hostId'].upper()
    keep = remember_pairing()
    cdir = (DATA / 'consoles' / c['hostId']) if keep else (PAIRING_TMP['dir'] / c['hostId'] if PAIRING_TMP.get('dir') else None)
    if cdir is not None and cdir.is_dir() and not cdir.is_symlink():
        try:
            for entry in cdir.iterdir():
                m = FW_PAIR_RE.match(entry.name)
                if m and m.group(1).upper() != fw and _valid_prefix(entry):
                    return True
        except OSError:
            pass
    if keep:
        gt_root = GT_DIR / 'pairings'
        if gt_root.is_dir() and not gt_root.is_symlink():
            try:
                for entry in gt_root.iterdir():
                    m = GT_PAIR_RE.match(entry.name)
                    if m and m.group(1).upper() == host and m.group(2).upper() != fw and not entry.is_symlink():
                        if _valid_prefix(entry / 'pairing-prefix.bin'):
                            return True
            except OSError:
                pass
    return False

def account_registry(sess, user_id):
    name = Path('lib', 'Transfer-Metadata', 'user-registry.json')
    others = sorted((console_dir() / 'sessions').glob('*/' + name.as_posix()), reverse=True)
    for path in [Path(sess) / name] + others:
        try:
            if json.loads(path.read_text('utf-8')).get(str(user_id).lower()):
                return path
        except (OSError, ValueError, AttributeError):
            continue
    return None

def account_prefix(account_id):
    v = str(account_id or '').strip()
    if not re.fullmatch(r'[0-9]{1,20}', v) or int(v) >= 1 << 64:
        return None
    return hashlib.sha256(int(v).to_bytes(8, 'big')).digest()

def transfer_account(lib):
    try:
        prefix = prefix_path().read_bytes()
        db = sqlite3.connect((Path(lib) / 'Transfer-Metadata' / 'metadata.db').as_uri() + '?mode=ro', uri=True)
        try:
            rows = db.execute('SELECT user_id, account_id FROM user_info_tbl').fetchall()
        finally:
            db.close()
    except (OSError, sqlite3.Error):
        return None
    if not isinstance(prefix, bytes) or len(prefix) != 32:
        return None
    accounts = {'%08x' % u: account_prefix(a & 0xffffffffffffffff) for u, a in rows
                if isinstance(u, int) and isinstance(a, int) and a}
    user = next((u for u in ps5_users(lib) if accounts.get(u['id']) == prefix), {})
    return user, set(accounts)

PSN_ACCOUNT_PREFIX = account_prefix(os.environ.get('SAVEGARAGE_PSN_ACCOUNT_ID'))

def refresh_paired():
    c = STATE['console']
    if not c:
        STATE['paired'] = False
        STATE['pairingStatus'] = 'unpaired'
        return
    if remember_pairing():
        p = prefix_path(persistent=True)
        if not _valid_prefix(p):
            old = GT_DIR / 'pairings' / ('%s-%s' % (c['hostId'].upper(), c['firmware'].upper())) / 'pairing-prefix.bin'
            if _valid_prefix(old) and not old.parent.is_symlink():
                p.parent.mkdir(parents=True, exist_ok=True)
                write_private(p, old.read_bytes())
        if not _valid_prefix(p) and PSN_ACCOUNT_PREFIX:
            p.parent.mkdir(parents=True, exist_ok=True)
            write_private(p, PSN_ACCOUNT_PREFIX)
            log('Paired from the PSN account ID given in the app (Experimental): no pairing connection was needed.')
    paired = _existing_prefix(c) is not None
    STATE['paired'] = paired
    STATE['pairingStatus'] = 'paired' if paired else ('previous' if _has_previous_pairing(c) else 'unpaired')

def set_remember_pairing(remember):
    if not isinstance(remember, bool):
        raise ValueError('remember must be true or false')
    with LOCK:
        if JOB['status'] == 'running':
            raise Fail('busy')
    save_config(rememberPairing=remember)
    with LOCK:
        refresh_paired()

def forget_pairing():
    with LOCK:
        if JOB['status'] == 'running':
            raise Fail('busy')
        c = STATE['console']
        if not c:
            raise Fail('no_console')
        for root in (DATA / 'consoles', PAIRING_TMP.get('dir')):
            if root is None:
                continue
            p = root / c['hostId'] / ('pairing-%s.bin' % c['firmware'])
            try:
                if p.exists() or p.is_symlink():
                    p.unlink()
            except OSError:
                pass
        STATE['paired'] = False
        STATE['pairingStatus'] = 'previous' if _has_previous_pairing(c) else 'unpaired'

class Fail(Exception):
    def __init__(self, code, detail='', part=None, field=None, slot=None, info=None):
        super().__init__(code); self.code, self.detail, self.part, self.field, self.slot = code, detail, part, field, slot
        self.info = info or {}

DISK_FULL_ERRNO = {errno.ENOSPC} | ({errno.EDQUOT} if hasattr(errno, 'EDQUOT') else set())
DISK_FULL_WINERROR = {112, 39}
DENIED_ERRNO = {errno.EACCES, errno.EPERM}
DISK_MIN_FREE = 500 * 1024 * 1024
EDIT_MIN_FREE = 100 * 1024 * 1024

def disk_free(path=None):
    p = Path(path or DATA)
    try:
        while not p.exists() and p.parent != p:
            p = p.parent
        return shutil.disk_usage(str(p)).free
    except (OSError, ValueError):
        return None

def _in_data(name, root=None):
    if not name:
        return False
    try:
        path, data = Path(os.path.abspath(winpath.strip(os.fsdecode(name)))), Path(os.path.abspath(str(root or DATA)))
    except (TypeError, ValueError):
        return False
    return path == data or data in path.parents

def os_error_kind(e):
    seen = set()
    while e is not None and id(e) not in seen:
        seen.add(id(e))
        if isinstance(e, OSError):
            if e.errno in DISK_FULL_ERRNO or getattr(e, 'winerror', None) in DISK_FULL_WINERROR:
                return 'disk_full'
            if e.errno in DENIED_ERRNO | {errno.EEXIST} and (_in_data(e.filename) or _in_data(getattr(e, 'filename2', None))):
                return 'data_folder_denied'
        e = e.__cause__ or e.__context__
    return None

def disk_full_fail(what='', free=None, need=DISK_MIN_FREE):
    free = disk_free() if free is None else free
    said = '%s; ' % what if what else ''
    room = 'free on the data folder\'s drive: %s' % ('unknown' if free is None else '%d MB' % (free // (1024 * 1024)))
    return Fail('disk_full', '%s%s (%s)' % (said, room, DATA), info={'free': free, 'need': need})

def os_fail(e):
    kind = os_error_kind(e)
    if kind == 'disk_full':
        return disk_full_fail(repr(e))
    if kind == 'data_folder_denied':
        return Fail('data_folder_denied', '%r (%s)' % (e, DATA))
    return None

PATH_ERRNO = {errno.ENOENT, errno.ENAMETOOLONG}
PATH_WINERROR = {3, 206}
PATH_JOBS = ('download', 'enc-open', 'redecrypt', 'recover')

def path_error(e, broad=True):
    seen = set()
    while e is not None and id(e) not in seen:
        seen.add(id(e))
        if isinstance(e, garlic.LocalFileError):
            return e
        if broad and isinstance(e, OSError):
            win = getattr(e, 'winerror', None)
            if e.errno in PATH_ERRNO or win in PATH_WINERROR:
                names = [n for n in (e.filename, getattr(e, 'filename2', None)) if n]
                if any(_in_data(n) or _in_data(n, tempfile.gettempdir()) for n in names) or (not names and win in PATH_WINERROR):
                    return e
        e = e.__cause__ or e.__context__
    return None

def path_fail(e, broad=True):
    err = path_error(e, broad)
    if err is None:
        return None
    name = err.filename or getattr(err, 'filename2', None) or ''
    name = winpath.strip(os.fsdecode(name)) if name else ''
    if isinstance(err, garlic.LocalFileError) and err.writing:
        free = disk_free()
        if free is not None and free < DISK_MIN_FREE:
            return disk_full_fail(repr(err), free)
    long = (getattr(err, 'winerror', None) == 206 or err.errno == errno.ENAMETOOLONG
            or bool(name) and winpath.WINDOWS and winpath.too_long(name))
    folder = scrub(os.path.dirname(name)) if name else ''
    detail = '%r: %s' % (err, scrub(name) if name else 'no file named')
    return Fail('data_path_missing', detail, info={'folder': folder[:240], 'length': len(name) if name else None,
                                                   'long': bool(long)})

PATH_INFO = ('folder', 'length', 'long')

def need_room(what, need=DISK_MIN_FREE):
    free = disk_free()
    if free is not None and free < need:
        log('Only %d MB free on the data folder\'s drive, %d MB needed: %s not started' % (free // 2 ** 20, need // 2 ** 20, what))
        raise disk_full_fail('not enough room for ' + what, free, need)

TOOL_FULL = re.compile(r'\[Errno (?:%s)\]|\[WinError (?:%s)\]|OSError\((?:%s),|\bENOSPC\b|\bEDQUOT\b|No space left on device'
                       r'|Disk quota exceeded|not enough space on the disk|The disk is full|database or disk is full'
                       % ('|'.join(map(str, sorted(DISK_FULL_ERRNO))), '|'.join(map(str, sorted(DISK_FULL_WINERROR))),
                          '|'.join(map(str, sorted(DISK_FULL_ERRNO)))), re.I)
TOOL_DENIED = re.compile(r'\[Errno (?:%s)\]|\[WinError 5\]' % '|'.join(map(str, sorted(DENIED_ERRNO))))
TOOL_NAME = re.compile(r"""'((?:[^'\\\n]|\\.)+)'|"((?:[^"\\\n]|\\.)+)\"""")

def _tool_names(line):
    names = []
    for m in TOOL_NAME.finditer(line):
        name = m.group(1) if m.group(1) is not None else m.group(2)
        names.append(os.path.join(str(DATA), name.replace('\\\\', '\\')))
    return names

def tool_os_fail(text):
    lines = [s.strip() for s in (text or '').splitlines() if s.strip()]
    full = [s for s in lines if TOOL_FULL.search(s)]
    if full:
        return disk_full_fail(full[-1][-200:])
    for s in reversed(lines):
        if TOOL_DENIED.search(s) and any(_in_data(n) for n in _tool_names(s)):
            return Fail('data_folder_denied', '%s (%s)' % (s[-200:], DATA))
    return None

DT_SETUP = '[setup] '
DENIED_WINERROR = {5, 10013}
SEND_DENIED = re.compile(r'\bPermissionError\b|\[Errno (?:%s)\]|\[WinError (?:5|10013)\]'
                         % '|'.join(map(str, sorted(DENIED_ERRNO))))
DT_PROMPT = re.compile(r'^(?:\[dt\] )+')
DT_ROLES = {'command': 'the command port', 'data': 'the data port', 'discovery': 'the search port', 'log': 'its log file'}

def send_denied(line):
    line = DT_PROMPT.sub('', line.strip())
    if line.startswith(DT_SETUP):
        try:
            got = json.loads(line[len(DT_SETUP):])
        except ValueError:
            return None
        if not isinstance(got, dict):
            return None
        refused = got.get('errno') in DENIED_ERRNO or got.get('winerror') in DENIED_WINERROR or got.get('type') == 'PermissionError'
        if not refused:
            return None
        out = {k: got[k] for k in ('op', 'role', 'proto', 'errno', 'winerror') if isinstance(got.get(k), (str, int))}
        if isinstance(got.get('port'), int):
            out['port'] = got['port']
        if isinstance(got.get('path'), str) and got['path']:
            out['path'] = scrub(got['path'])[:200]
        if isinstance(got.get('message'), str):
            out['message'] = scrub(got['message'])[:160]
        out['kind'] = 'file' if 'path' in out else 'port' if 'port' in out else 'unknown'
        return out
    if not SEND_DENIED.search(line):
        return None
    names = _tool_names(line)
    m = re.search(r'\[(Errno|WinError) (\d+)\]', line)
    out = {'kind': 'file', 'op': 'open', 'path': scrub(names[-1])[:200]} if names else {'kind': 'unknown'}
    if m:
        out['errno' if m[1] == 'Errno' else 'winerror'] = int(m[2])
    return out

ADDR_IN_USE = {errno.EADDRINUSE, 98, 48, 10048}
SESSION_ENDS = ('[data] connection ended', '[data] session ended', '[cmd] session ended')

def setup_busy(line):
    line = DT_PROMPT.sub('', line.strip())
    if not line.startswith(DT_SETUP):
        return None
    try:
        got = json.loads(line[len(DT_SETUP):])
    except ValueError:
        return None
    if not isinstance(got, dict) or not (got.get('errno') in ADDR_IN_USE or got.get('winerror') == 10048):
        return None
    out = {k: got[k] for k in ('op', 'role', 'proto') if isinstance(got.get(k), str)}
    if isinstance(got.get('port'), int):
        out['port'] = got['port']
    return out

def port_words(d):
    return ('port %s %d (%s)' % (d.get('proto', 'tcp').upper(), d['port'], DT_ROLES.get(d.get('role'), d.get('role') or 'a port'))
            if isinstance(d.get('port'), int) else DT_ROLES.get(d.get('role'), 'a port it needs'))

def port_in_use_fail(line, busy=None):
    info = {}
    if busy and isinstance(busy.get('port'), int):
        info['port'] = busy['port']
    left = leftover_send_tools()
    if left:
        info['ownTool'] = {'pid': left[0].pid}
        log('The PS5 connection is held by a send tool Save Garage started for an earlier send-back (process %d), still '
            'running.' % left[0].pid)
    return Fail('port_in_use', line, info=info)

def denied_words(d):
    what = ('port %s %d (%s)' % (d.get('proto', 'tcp').upper(), d['port'], DT_ROLES.get(d.get('role'), d.get('role') or 'a port'))
            if d['kind'] == 'port' else 'file %s' % d['path'] if d['kind'] == 'file' else 'something it needed (the error did not say what)')
    op = d.get('op')
    code = ', '.join(x for x in ('[Errno %d]' % d['errno'] if 'errno' in d else '',
                                 '[WinError %d]' % d['winerror'] if 'winerror' in d else '') if x)
    return '%s%s%s%s' % ('%s refused on ' % op if op else 'refused: ', what, (': ' + code) if code else '',
                         (' ' + d['message']) if d.get('message') else '')

def write_whole(path, data, sync=False):
    path = Path(path)
    tmp = path.with_name('.%s.%s.part' % (path.name, secrets.token_hex(4)))
    try:
        with open(tmp, 'wb') as f:
            f.write(data if isinstance(data, bytes) else data.encode('utf-8'))
            if sync:
                f.flush()
                os.fsync(f.fileno())
        os.replace(tmp, path)
    except BaseException:
        try:
            tmp.unlink(missing_ok=True)
        except OSError:
            pass
        raise
    if sync:
        sync_dir(path.parent)

def sync_dir(path):
    if os.name == 'nt':
        return
    try:
        fd = os.open(path, os.O_RDONLY)
    except OSError:
        return
    try:
        os.fsync(fd)
    except OSError:
        pass
    finally:
        os.close(fd)

def sync_tree(path):
    for root, dirs, names in os.walk(path):
        for name in names:
            try:
                fd = os.open(os.path.join(root, name), os.O_RDWR if os.name == 'nt' else os.O_RDONLY)
            except OSError:
                continue
            try:
                os.fsync(fd)
            except OSError:
                pass
            finally:
                os.close(fd)
        sync_dir(root)

def _beside(path, tag):
    return path.with_name('.%s.%s' % (path.name, tag))

def _remove(path):
    if path.is_dir() and not path.is_symlink():
        shutil.rmtree(path)
    elif path.exists() or path.is_symlink():
        path.unlink()

def stage_folder(src, dest, fill=None):
    dest = Path(dest)
    dest.parent.mkdir(exist_ok=True)
    settle_swaps(dest.parent)
    work = _beside(dest, 'part')
    try:
        shutil.copytree(src, work)
        return fill(work) if fill else None
    except BaseException:
        shutil.rmtree(work, ignore_errors=True)
        raise

def swap_in(folder, files, mark):
    folder = Path(folder)
    parts = [folder] + list(files) + [mark]
    plan = _beside(folder, 'swap.json')
    try:
        sync_tree(_beside(folder, 'part'))
        for path, text in files.items():
            if text is not None:
                write_whole(_beside(path, 'part'), text, sync=True)
        write_whole(_beside(mark, 'part'), '1', sync=True)
        write_whole(plan, json.dumps({'parts': [p.name for p in parts],
                                      'put': [p.name for p in parts if files.get(p, '') is not None],
                                      'had': [p.name for p in parts if p.exists() or p.is_symlink()]}), sync=True)
    except BaseException:
        for path in [plan] + [_beside(path, 'part') for path in parts]:
            try:
                _remove(path)
            except OSError:
                pass
        raise
    try:
        _put_in(plan)
    except BaseException:
        try:
            undo_swap(plan)
        except OSError as e:
            log('Could not undo an unfinished save of %s: %s' % (folder.name, e))
        raise
    _drop_old(plan)

class BadPlan(ValueError):
    pass

def _swap_plan(plan):
    try:
        p = json.loads(plan.read_text('utf-8'))
        parts, put, had = p['parts'], p['put'], p['had']
        names = [*parts, *put, *had]
        if not parts or not all(isinstance(n, str) and n and n not in ('.', '..') and '/' not in n and '\\' not in n
                                for n in names):
            raise ValueError('names it cannot have')
    except (ValueError, KeyError, TypeError) as e:
        raise BadPlan('%s: %s' % (plan.name, e)) from e
    return [plan.parent / n for n in parts], set(put), set(had)

def _put_in(plan):
    parts, put, _ = _swap_plan(plan)

    def retire(path):
        if path.exists() or path.is_symlink():
            old = _beside(path, 'old')
            _remove(old)
            path.rename(old)
    mark = parts[-1]
    if _beside(mark, 'part').exists():
        retire(mark)
    for path in parts:
        new = _beside(path, 'part')
        if path.name not in put:
            retire(path)
        elif new.exists():
            retire(path)
            new.rename(path)

def _drop_old(plan):
    try:
        parts = _swap_plan(plan)[0]
        sync_dir(plan.parent)
        left = []
        for path in parts:
            try:
                _remove(_beside(path, 'old'))
            except OSError as e:
                left.append('%s (%s)' % (path.name, e))
        if not left:
            plan.unlink()
            sync_dir(plan.parent)
            return True
        log('Could not clear what the save of %s set aside, left for the next start: %s' % (parts[0].name, ', '.join(left)))
    except OSError as e:
        log('Could not clear the plan of a finished save, left for the next start: %s' % e)
    return False

def finish_swap(plan):
    _put_in(plan)
    _drop_old(plan)

def undo_swap(plan):
    undo = plan.with_name('.%s.unswap.json' % plan.name[1:].rsplit('.', 2)[0])
    if plan != undo and plan.exists():
        os.replace(plan, undo)
        sync_dir(plan.parent)
    parts, _, had = _swap_plan(undo)
    for path in reversed(parts):
        old = _beside(path, 'old')
        if old.exists() or old.is_symlink():
            _remove(path)
            old.rename(path)
        elif path.name not in had:
            _remove(path)
        _remove(_beside(path, 'part'))
    sync_dir(plan.parent)
    undo.unlink()

def _settle_bad_plan(plan, err):
    name = plan.name[1:].rsplit('.', 2)[0]
    mine = [p for p in plan.parent.iterdir() if p.name.startswith('.%s.' % name) and p.name.endswith(('.old', '.part'))]
    staged = [p for p in mine if p.name.endswith('.part')]
    for old in mine:
        if old.name.endswith('.old'):
            path = old.with_name(old.name[1:-len('.old')])
            if staged:
                _remove(path)
                old.rename(path)
            else:
                _remove(old)
    for left in staged:
        _remove(left)
    plan.unlink()
    sync_dir(plan.parent)
    log('A save plan for %s could not be read (%s); %s.' % (name, err, 'the earlier save was put back' if staged
                                                                     else 'its save was already in, set-aside copies cleared'))
    return ('put back %s as it was before (its plan could not be read)' % name if staged
            else 'finished saving the edits of %s (its plan could not be read)' % name)

def settle_swaps(mod):
    done = []
    mod = Path(mod)
    if not mod.is_dir() or mod.is_symlink():
        return done
    plans = [(p, undo_swap, 'put back %s as it was before') for p in sorted(mod.glob('.*.unswap.json'))]
    plans += [(p, finish_swap, 'finished saving the edits of %s') for p in sorted(mod.glob('.*.swap.json'))]
    for plan, settle, said in plans:
        if not plan.is_file():
            _remove(plan)
            continue
        try:
            settle(plan)
            done.append(said % plan.name[1:].rsplit('.', 2)[0])
        except BadPlan as e:
            done.append(_settle_bad_plan(plan, e))
    for old in sorted(mod.glob('.*.old')):
        path = old.with_name(old.name[1:-len('.old')])
        if path.exists() or path.is_symlink():
            _remove(old)
        else:
            old.rename(path)
            done.append('put back %s as it was before' % path.name)
    for left in sorted(mod.glob('.*.part')):
        _remove(left)
    return done

def settle_all_swaps():
    for mod in sorted([*DATA.glob('consoles/*/sessions/*/mod'), *DATA.glob('consoles/*/sessions/*/recoveries/*/mod')]):
        try:
            for line in settle_swaps(mod):
                log('Save cut short in %s: %s.' % (mod.parent.name, line))
        except (OSError, ValueError, KeyError) as e:
            log('Could not settle a save cut short in %s: %s' % (mod.parent.name, e))

def copy_whole(src, dst):
    dst = Path(dst)
    tmp = dst.with_name('.%s.%s.part' % (dst.name, secrets.token_hex(4)))
    try:
        shutil.copyfile(src, tmp)
        os.replace(tmp, dst)
    except BaseException:
        try:
            tmp.unlink(missing_ok=True)
        except OSError:
            pass
        raise

GARLIC_REFUSED = {'rate_limited': 'garlic_rate_limited', 'key_disabled': 'garlic_key_disabled', 'bad_request': 'garlic_bad_request'}
JOB_FAILED_CODES = (('populated CoW image', 'enc_cow_failed'),)
KEPT_CODES = ('garlic_result_pending', 'garlic_queue_cap', 'garlic_unavailable', 'garlic_unreachable', 'backup_unreachable')

def kept_info(e):
    jid = getattr(e, 'garlic_job', None)
    if not jid:
        return None
    holds = getattr(G, 'holds_job', None)
    try:
        if holds is None or not holds(jid):
            return None
    except Exception:
        return None
    return {'kept': garlic.job_text(jid)}

def job_failed_code(error):
    text = str(error)
    return next((code for known, code in JOB_FAILED_CODES if known in text), None)

CLOCK_KEEPS = ('cancelled', 'backup_clock', 'busy', 'not_signed_in', 'not_paired', 'no_console', 'no_session', 'no_change',
               'nothing_to_upload', 'no_gta_save', 'no_story_slot', 'no_pending_download', 'disk_full', 'data_folder_denied',
               'data_path_missing', 'send_permission', 'console_settings_ticked')

def start_job(kind, fn, slots=None, target=None):
    with LOCK:
        if JOB['status'] == 'running' or RESTART.is_set():
            raise Fail('busy')
        JOB.update(id=JOB['id'] + 1, kind=kind, status='running', stage='starting', needPower=False, progress=None, error=None, hint=None, accounts=None,
                   wait=None, log=[], accountSaid=False, slotFile=None, slotFiles=list(slots) if slots else None, target=target, slotIndex=None, slotCount=None, keyBusy=False, backup=[], crypto={},
                   skipped=None, saved=None,
                   started=time.time(), stageSince=time.time(), timings=[], startedMono=time.monotonic(), queueWait=None,
                   ps5=None, ps5Answer=None, stopWhy=None, activeMono=time.monotonic())
        JOB.pop('worker', None)
        JOB.pop('keyNote', None)
        CANCEL.clear()
        job_id = JOB['id']
    if kind != 'garlic-backup':
        LINE.warm()
        if account_priority() is not True:
            account_recheck()
    t0 = time.monotonic()

    def clock_first(code, detail):
        keep = code in CLOCK_KEEPS or code.startswith('save_')
        clock = garlic.clock_refused_since(t0) if not keep else None
        if clock is None:
            return code, detail
        log('Ended with %s %s; a refusal for this computer\'s clock came first' % (code, detail))
        return 'backup_clock', '%s; then %s' % (clock, code)

    def failed(code, detail, part=None, field=None, slot=None, info=None):
        with LOCK:
            if not mine():
                return
        code, detail = clock_first(code, detail)
        log('FAIL %s %s' % (code, detail))
        error = {'code': code, 'detail': scrub(detail)[:300]}
        if code == 'disk_full' and info:
            error.update({k: info[k] for k in ('free', 'need') if k in info})
        if code == 'save_autosave_too_big' and info:
            error.update({k: info[k] for k in ('size', 'limit', 'before') if isinstance(info.get(k), int)})
        if code == 'data_path_missing' and info:
            error.update({k: info[k] for k in PATH_INFO if k in info})
        if code == 'port_in_use' and info:
            if isinstance(info.get('port'), int):
                error['port'] = info['port']
            if isinstance(info.get('ownTool'), dict) and isinstance(info['ownTool'].get('pid'), int):
                error['ownTool'] = {'pid': info['ownTool']['pid']}
        if code == 'send_permission' and info and isinstance(info.get('refused'), dict):
            error['refused'] = {k: v for k, v in info['refused'].items() if k in ('kind', 'op', 'port', 'proto', 'role', 'path', 'errno', 'winerror')}
        if code == 'console_settings_ticked' and info:
            error['afterFiles'] = bool(info.get('afterFiles'))
            error.update({k: info[k] for k in ('files', 'total') if isinstance(info.get(k), int)})
        if slot:
            error['slot'] = str(slot)[:80]
        if info and info.get('kept'):
            error['kept'] = True
            log('GarlicSaves job %s is kept: Try again checks it first and sends no new job' % info['kept'])
        if part:
            error['part'] = str(part)[:80]
            if field:
                error['field'] = scrub(field)[:120]
        if code in LIMIT_CODES and G.limited():
            error['until'] = round(time.time() + G.limit_left())
        with LOCK:
            if mine():
                JOB.update(status='error', error=error, needPower=False, accounts=None, wait=None)

    def mine():
        return JOB['id'] == job_id and JOB['status'] == 'running'

    def internal(e):
        log_traceback(e)
        if garlic.clock_refused_since(t0) is not None:
            return failed('internal', internal_detail(e, kind))
        with LOCK:
            if mine():
                JOB.update(status='error', error={'code': 'internal', 'detail': internal_detail(e, kind)}, needPower=False, accounts=None)

    def run():
        try:
            with AWAKE.keep():
                run_job()
        finally:
            scans_changed()
            line_turn_end()
            give_back_data()

    def run_job():
        try:
            fn()
            with LOCK:
                _stage_ended(time.time())
            remember_stage_times()
            with LOCK:
                if mine():
                    JOB.update(status='done', needPower=False, accounts=None)
        except garlicbackups.BackupError as e:
            failed('garlic_backup', str(e))
        except Fail as e:
            failed(e.code, e.detail, e.part, e.field, e.slot, e.info)
        except garlic.NotSignedIn:
            failed('not_signed_in', '')
        except garlic.Cancelled:
            failed('cancelled', '')
        except garlic.GarlicRefused as e:
            failed(GARLIC_REFUSED.get(e.reason, 'internal'), e)
        except garlic.ResultPending as e:
            failed('garlic_result_pending', e, info=kept_info(e))
        except garlic.FrontDown as e:
            failed('backup_unreachable', e, info=kept_info(e))
        except garlic.QueueWaitOver as e:
            failed('garlic_queue_cap', e, info=kept_info(e))
        except (garlic.Unavailable, garlic.JobTimedOut) as e:
            failed('garlic_unavailable', e, info=kept_info(e))
        except garlic.Redirected as e:
            failed('garlic_redirected', e)
        except garlic.NetworkError as e:
            failed('tls_revocation_check' if garlic.revocation_error(e) else 'garlic_unreachable', e, info=kept_info(e))
        except garlic.JobFailed as e:
            code = job_failed_code(e)
            if code is None:
                internal(e)
            else:
                failed(code, str(e))
        except Exception as e:
            coded = os_fail(e)
            if coded is None:
                coded = path_fail(e, broad=kind in PATH_JOBS)
            if coded is None:
                internal(e)
            else:
                log_traceback(e)
                failed(coded.code, coded.detail, info=coded.info)
        except BaseException as e:
            failed('job_lost', 'the task stopped (%s)' % type(e).__name__)
        finally:
            with LOCK:
                current = JOB['id'] == job_id
            if current:
                kill_proc()
    worker = threading.Thread(target=run, daemon=True)
    worker.start()
    with LOCK:
        JOB_THREAD.update(t=worker, id=job_id)
    return job_id

JOB_THREAD = {'t': None, 'id': None}
STALE_GRACE = 600

def reap_stale_job(now=None):
    now = time.monotonic() if now is None else now
    with LOCK:
        if JOB['status'] != 'running':
            return None
        t = JOB_THREAD['t'] if JOB_THREAD['id'] == JOB['id'] else None
        quiet = now - (JOB.get('activeMono') or now)
        if t is not None and not t.is_alive():
            code, detail = 'job_lost', 'the task stopped without finishing (at %s)' % (JOB.get('stage') or 'its start')
        elif JOB.get('kind') == 'upload' and JOB.get('stage') in UPLOAD_WAITS and quiet > UPLOAD_IDLE + STALE_GRACE:
            code, detail = 'upload_no_ps5', idle_detail(int(quiet // 60), JOB.get('ps5'))
        else:
            return None
        JOB['log'].append({'t': round(time.time(), 1), 'm': 'FAIL %s %s (ended by the stale-task check)' % (code, detail)})
        JOB.update(status='error', error={'code': code, 'detail': detail[:300]}, needPower=False, accounts=None, wait=None)
    CANCEL.set()
    kill_proc()
    return code

def stage(s, **kw):
    with LOCK:
        now = time.time()
        if s != JOB.get('stage') or kw.get('slotIndex', JOB.get('slotIndex')) != JOB.get('slotIndex'):
            _stage_ended(now)
            JOB['stageSince'] = now
        JOB.update(stage=s, **kw)
    log('stage: ' + s)

STAGE_TIMES = None
STAGE_TIMES_KEEP = 8
TIMED_STAGES = ('patching', 'encrypting', 'importing')

def _stage_ended(now):
    if JOB.get('kind') == 'patch' and JOB.get('stage') in TIMED_STAGES and (JOB.get('slotCount') or 1) == 1 \
            and JOB.get('stageSince'):
        JOB.setdefault('timings', []).append((JOB['stage'], max(0.0, now - JOB['stageSince'])))

def stage_times():
    global STAGE_TIMES
    if STAGE_TIMES is None:
        try:
            got = json.loads((DATA / 'stage-times.json').read_text('utf-8'))
            STAGE_TIMES = {k: [float(x) for x in got.get(k, [])][-STAGE_TIMES_KEEP:] for k in TIMED_STAGES}
        except (OSError, ValueError, TypeError, AttributeError):
            STAGE_TIMES = {k: [] for k in TIMED_STAGES}
    return STAGE_TIMES

def remember_stage_times():
    with LOCK:
        done = list(JOB.get('timings') or [])
    if {k for k, _ in done} != set(TIMED_STAGES):
        return
    times = stage_times()
    for k, secs in done:
        times[k] = (times[k] + [round(secs, 2)])[-STAGE_TIMES_KEEP:]
    try:
        write_private(DATA / 'stage-times.json', json.dumps(times))
    except OSError:
        pass

def job_estimate(job, now):
    if job.get('kind') != 'patch' or job.get('status') != 'running' or (job.get('slotCount') or 1) != 1:
        return None
    cur = job.get('stage')
    if cur in ('starting', 'patching'):
        return None
    if cur not in TIMED_STAGES:
        return None
    times = stage_times()
    if not all(times[k] for k in TIMED_STAGES):
        return None
    med = {k: sorted(v)[len(v) // 2] for k, v in times.items()}
    spent = max(0.0, now - (job.get('stageSince') or now))
    left = med[cur] - spent
    late = spent > max(2 * med[cur], med[cur] + 15)
    etas = [c.get('eta') for c in (job.get('crypto') or {}).values() if c.get('eta') is not None]
    if cur == 'encrypting' and etas:
        left = max(etas)
        late = False
    rest = TIMED_STAGES[TIMED_STAGES.index(cur) + 1:]
    return {'seconds': int(round(max(1.0, left) + sum(med[k] for k in rest))), 'late': late}

def kill_proc():
    p = PROC['p']; PROC['p'] = None
    if not p:
        return
    if p.poll() is None:
        if os.name == 'nt':
            try:
                subprocess.run(['taskkill', '/PID', str(p.pid), '/T', '/F'], stdin=subprocess.DEVNULL, capture_output=True,
                               creationflags=NOWIN, timeout=15)
            except Exception:
                pass
        try:
            if p.poll() is None:
                p.kill()
        except Exception:
            pass
        sendtool.wait_gone(p)
    sendtool.forget(DATA, getattr(p, 'pid', None))

def send_tool_owner():
    return sendtool.Owner((PY, sys.executable, FW_PROGRAM), None if FROZEN else ROOT / 'engine' / 'main.py', DATA)

def send_ports():
    return {'tcp': [DT_PORTS['command'], DT_PORTS['data']], 'udp': [DT_PORTS['discovery']]}

def current_tool_pids():
    p = PROC['p']
    return {p.pid} if p is not None and isinstance(getattr(p, 'pid', None), int) else set()

def leftover_send_tools():
    if INPROC:
        return []
    try:
        return sendtool.leftovers(send_tool_owner(), send_ports(), current_tool_pids())
    except Exception:
        return []

def end_leftover_send_tools(procs=None):
    procs = leftover_send_tools() if procs is None else procs
    if not procs:
        return []
    try:
        gone = sendtool.end(procs, send_tool_owner(), current_tool_pids())
    except Exception:
        gone = []
    for pid in gone:
        log('A send tool Save Garage started for an earlier send-back was still running (process %d) and held the PS5 '
            'connection. Save Garage ended it.' % pid)
    for p in procs:
        if p.pid not in gone:
            log('A send tool Save Garage started for an earlier send-back is still running (process %d) and could not '
                'be ended.' % p.pid)
    return gone

def spawn(args, env=None, stdin_text=None):
    p = subprocess.Popen(py_cmd(*args), cwd=str(DATA), env=vendor_env(env), stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                         stdin=subprocess.PIPE, text=True, encoding='utf-8', errors='replace', creationflags=NOWIN)
    PROC['p'] = p
    if stdin_text is not None:
        p.stdin.write(stdin_text); p.stdin.flush()
    return p

def run_tool(args, timeout=120):
    r = subprocess.run(py_cmd(*args), cwd=str(DATA), env=vendor_env(), stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=timeout, creationflags=NOWIN)
    if r.returncode != 0:
        raise tool_os_fail(r.stdout + r.stderr) or Fail('tool_failed', (r.stdout + r.stderr)[-300:])
    return r.stdout

SIGNIN = {'run': 0, 'status': 'idle', 'code': None, 'link': None, 'until': None, 'error': None, 'http': None, 'detail': None,
          'stop': None, 'retryAt': None, 'cause': None}
SIGNIN_RATE_GUARD = 60
NEEDS_SIGNIN = ('/api/pair', '/api/download', '/api/retry-decrypt', '/api/patch', '/api/patch-many', '/api/upload', '/api/cloud-fix',
                '/api/decrypt-slot', '/api/send-prep')

def signin_start():
    with LOCK:
        if SIGNIN['status'] in ('starting', 'waiting', 'cooling'):
            return
        if SIGNIN['status'] == 'error' and SIGNIN['retryAt'] and time.monotonic() < SIGNIN['retryAt']:
            return
        stop = threading.Event()
        SIGNIN.update(run=SIGNIN['run'] + 1, status='starting', code=None, link=None, until=None, error=None, http=None, detail=None,
                      stop=stop, retryAt=None)
        run = SIGNIN['run']
    threading.Thread(target=signin_run, args=(run, stop), daemon=True).start()

def signin_end(run, status, error=None, http=None, detail=None, wait=None, cause=None):
    with LOCK:
        if SIGNIN['run'] == run:
            SIGNIN.update(status=status, code=None, link=None, until=None, error=error, http=http, cause=cause,
                          detail=scrub(detail)[:1200] if detail else None,
                          retryAt=time.monotonic() + (SIGNIN_RATE_GUARD if wait is None else wait) if error == 'rate_limited' else None)

def signin_run(run, stop):
    def mine():
        return SIGNIN['run'] == run and not stop.is_set()

    def on_code(code, link, seconds):
        with LOCK:
            if mine():
                SIGNIN.update(status='waiting', code=code, link=link, until=time.monotonic() + seconds)

    def on_wait(seconds):
        with LOCK:
            if mine():
                SIGNIN.update(status='cooling', code=None, link=None, until=time.monotonic() + seconds)
    try:
        got = G.sign_in(on_code, stop, on_wait=on_wait)
    except garlic.SignInError as e:
        if e.code == 'cancelled':
            signin_end(run, 'idle')
        else:
            signin_end(run, 'error', e.code, e.status, e.detail, e.wait)
            if e.detail:
                print('GarlicSaves sign-in: %s\n%s' % (e.code, scrub(e.detail)), file=sys.stderr, flush=True)
        return
    except Exception:
        signin_end(run, 'error', 'internal')
        return
    with LOCK:
        if not mine():
            return
        try:
            keep_signin(got)
        except (Fail, OSError) as e:
            why = config_write_cause(e) if isinstance(e, OSError) else {'cause': 'other', 'line': None}
            if why['line']:
                log(why['line'])
                print(why['line'], file=sys.stderr, flush=True)
            signin_end(run, 'error', 'not_saved', detail=why['line'], cause=why['cause'])
            return
        SIGNIN.update(status='done', code=None, link=None, until=None, error=None, http=None, detail=None)
    account_check()

def keep_signin(got):
    with LOCK:
        prio = got.get('priority')
        entry = {'workerKey': got['worker_key'], 'installationId': got['installation_id'], 'username': got['username']}
        kept = priority_entry(prio, got.get('until'), got['username']) if not DEV_KEY else None
        if kept:
            entry[PRIORITY_KEPT] = kept
        save_config(**{SIGNED_IN: entry})
        ACCOUNT['signin'] = {'key': got['worker_key'], 'installation': got['installation_id'], 'username': got['username'],
                             'kept': kept_priority(kept)}
        G.set_signin(DEV_KEY or got['worker_key'], None if DEV_KEY else got['installation_id'])
        ACCOUNT_INFO.update(info={'username': got['username'], 'priority': prio} if isinstance(prio, bool) else None,
                            ok=False, check=('GarlicSaves sign-in: its answer says %s' % ACCOUNT_SAYS[prio])
                            if isinstance(prio, bool) else None)

def signin_cancel():
    with LOCK:
        if SIGNIN['status'] in ('starting', 'waiting', 'cooling'):
            SIGNIN['stop'].set()
            SIGNIN.update(run=SIGNIN['run'] + 1, status='idle', code=None, link=None, until=None, error=None, http=None, detail=None)

def key_in_use():
    return JOB['status'] == 'running' or bool(DECRYPTS['workers'] or DECRYPTS['queue'])

def sign_out():
    with LOCK:
        if key_in_use():
            raise Fail('busy')
        signin_cancel()
        save_config(remove=(SIGNED_IN,))
        ACCOUNT['signin'] = None
        G.set_signin(DEV_KEY, None)
        SIGNIN.update(status='idle', error=None, http=None, detail=None)
        ACCOUNT_INFO.update(run=ACCOUNT_INFO['run'] + 1, info=None, at=None, busy=False, ok=False, check=None)
        if G.key_count is not None:
            G.key_count.clear()

ACCOUNT_INFO = {'run': 0, 'info': None, 'at': None, 'busy': False, 'live': False, 'ok': False, 'check': None}
ACCOUNT_EVERY, ACCOUNT_RETRY = 6 * 3600, 15 * 60
ACCOUNT_ASKED_GAP = 15
ACCOUNT_SAYS = {True: 'Priority found', False: 'no Priority', None: 'Priority not known'}

def priority_status(now=None):
    with LOCK:
        a, info = ACCOUNT['signin'], ACCOUNT_INFO['info']
    if not a or DEV_KEY or G.refused():
        return None, None, None
    p = (info or {}).get('priority')
    if isinstance(p, bool):
        return p, 'check', None
    k = remembered_priority(a, now)
    if k:
        return k['supporter'], 'kept', k['at']
    return None, 'unknown', None

def account_priority():
    return priority_status()[0]

def remember_priority(prio, until):
    a = ACCOUNT['signin']
    entry = CFG.get(SIGNED_IN)
    kept = priority_entry(prio, until, (a or {}).get('username'))
    if not a or DEV_KEY or not kept or not isinstance(entry, dict) or entry.get('workerKey') != a['key']:
        return
    try:
        save_config(**{SIGNED_IN: dict(entry, **{PRIORITY_KEPT: kept})})
    except (Fail, OSError) as e:
        log('GarlicSaves account: what it said of Priority could not be kept in config.json (%s)' % type(e).__name__)
        return
    a['kept'] = kept_priority(kept)

def forget_priority():
    a, entry = ACCOUNT['signin'], CFG.get(SIGNED_IN)
    if a:
        a['kept'] = None
    if isinstance(entry, dict) and PRIORITY_KEPT in entry:
        try:
            save_config(**{SIGNED_IN: {k: v for k, v in entry.items() if k != PRIORITY_KEPT}})
        except (Fail, OSError):
            pass

def priority_from(source, at):
    if source == 'kept' and at:
        return 'remembered from %s' % time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime(at))
    return 'this check' if source == 'check' else 'unknown'

def account_line():
    with LOCK:
        check = ACCOUNT_INFO.get('check')
    value, source, at = priority_status()
    said = ACCOUNT_SAYS[value] + (', ' + priority_from(source, at) if source == 'kept' else '')
    return 'GarlicSaves account: %s for this sign-in (%s)' % (said, check or 'no account check yet')

def account_check(force=True, waiting=False):
    with LOCK:
        a = ACCOUNT['signin']
        if ACCOUNT_INFO['busy'] or not a or DEV_KEY or not G.key:
            return
        at = ACCOUNT_INFO['at']
        soon = not ACCOUNT_INFO['ok'] or waiting and (ACCOUNT_INFO['info'] or {}).get('priority') is False
        if not force and at is not None and time.monotonic() - at < (ACCOUNT_RETRY if soon else ACCOUNT_EVERY):
            return
        ACCOUNT_INFO.update(busy=True, at=time.monotonic())
        run, key = ACCOUNT_INFO['run'], G.key

    def go():
        lines = []
        try:
            info = G.account(report=lines)
        except Exception as e:
            info = None
            lines.append(garlic.account_report(None, error=type(e).__name__))
        line = lines[-1] if lines else None
        with LOCK:
            if ACCOUNT_INFO['run'] != run:
                return
            if G.key != key:
                ACCOUNT_INFO['busy'] = False
                return
            before = priority_status()[0]
            said = info is not None and isinstance(info.get('priority'), bool)
            if said:
                ACCOUNT_INFO['info'] = info
            elif info is not None and ACCOUNT_INFO['info'] is None:
                ACCOUNT_INFO['info'] = info
            ACCOUNT_INFO.update(ok=said, at=time.monotonic(), check=line)
        try:
            if said and info['priority'] and before is False:
                G.forget_limit()
            if line:
                log(line)
            with LOCK:
                if ACCOUNT_INFO['run'] == run and G.key == key:
                    if said:
                        remember_priority(info['priority'], info.get('until'))
                    elif info is not None and info.get('username') and (a.get('username') or '') not in ('', info['username']):
                        forget_priority()
        finally:
            with LOCK:
                if ACCOUNT_INFO['run'] == run:
                    ACCOUNT_INFO['busy'] = False
    threading.Thread(target=go, daemon=True).start()

def account_recheck():
    with LOCK:
        at = ACCOUNT_INFO['at']
        soon = at is not None and time.monotonic() - at < ACCOUNT_ASKED_GAP
    if not soon:
        account_check()

def garlic_state():
    with LOCK:
        a, s, info = ACCOUNT['signin'], dict(SIGNIN), ACCOUNT_INFO['info']
        in_use = key_in_use()
    if ACCOUNT_INFO['live'] and a:
        account_check(force=False, waiting=in_use)
    waiting, cooling, now = s['status'] == 'waiting', s['status'] == 'cooling', time.monotonic()
    prio, source, prio_at = priority_status()
    keys = getattr(G, 'key_count', None)
    return {'signedIn': bool(G.key), 'username': (a['username'] or (info or {}).get('username') or None) if a and not DEV_KEY else None,
            'stored': bool(a), 'devKey': bool(DEV_KEY), 'refused': G.refused(),
            'priority': prio,
            'prioritySource': source, 'priorityAt': int(prio_at) if prio_at else None,
            'accountCheck': ACCOUNT_INFO.get('check') if a and not DEV_KEY else None,
            'keysAsked': keys.count() if keys is not None and a and not DEV_KEY else None,
            'checking': bool(ACCOUNT_INFO['busy']),
            'inUse': in_use,
            'here': bool(getattr(REQUEST, 'loopback', False)),
            'signin': {'status': s['status'], 'code': s['code'] if waiting else None, 'link': s['link'] if waiting else None,
                       'expiresIn': max(0, math.ceil(s['until'] - now)) if waiting and s['until'] else None,
                       'waitLeft': max(0, math.ceil(s['until'] - now)) if cooling and s['until'] else None,
                       'retryIn': max(0, math.ceil(s['retryAt'] - now)) or None
                       if s['status'] == 'error' and s['error'] == 'rate_limited' and s['retryAt'] else None,
                       'error': s['error'], 'http': s['http'], 'detail': s['detail'] if s['status'] == 'error' else None,
                       'cause': s.get('cause') if s['status'] == 'error' else None},
            'configNote': CONFIG_NOTE['line']}

def garlic_health():
    if G.limited():
        return {'state': 'limited', 'minutes': max(1, math.ceil(G.limit_left() / 60))}
    h = G.health.state()
    if not h:
        return None
    return {'state': h['state'], 'kind': h['kind'], 'seconds': h['seconds'], 'minutes': h['ago'] // 60}

def failover_state():
    if OWN is not None:
        r = RELAY['r']
        out = {'worker': True, 'kind': 'worker', 'use': OWN_USE, 'localKeys': OWN_STATS['keys'], 'garlic': garlic_health(),
               'host': OWN.host, 'own': dict(OWN_STATS), 'crypto': _CRYPTO_FALLBACK is not None}
        if OWN_USE == 'first' and LOCAL_WORKER is not None:
            out['relayKeys'] = getattr(r, 'local_keys', 0) if r else 0
        side = _garlic_side()
        if isinstance(side, garlic.FailoverGarlic) and side.fallback is OWN:
            out['saveJobs'] = dict(side.failovers)
        if isinstance(W, garlic.FailoverGarlic) and W.first:
            out['toGarlic'] = dict(W.failovers)
        return out
    if LOCAL_WORKER is None:
        return None
    r = RELAY['r']
    kind = 'relay' if getattr(LOCAL_WORKER, 'SERVICE', '') == 'the Save Garage relay' else 'worker'
    out = {'worker': True, 'kind': kind, 'localKeys': getattr(r, 'local_keys', 0) if r else 0,
           'garlic': garlic_health(), 'host': (CFG.get('worker') or {}).get('host') if kind == 'worker' else None}
    if isinstance(W, garlic.FailoverGarlic):
        out['saveJobs'] = dict(W.failovers)
    return out

WORKER_SETTING, WORKER_LAST = 'worker', 'workerLast'

def own_setting_key(w):
    return (getattr(w, 'host', None), getattr(w, 'key_port', None), getattr(w, 'job_port', None))

def worker_form(body, use=True):
    import localworker
    host = body.get('host')
    host = host.strip() if isinstance(host, str) else ''
    if not host:
        raise Fail('worker_host', 'empty')
    if '://' in host or '/' in host or host.lower().startswith(('http:', 'https:')):
        raise Fail('worker_host', 'url')
    if not localworker.valid_host(host):
        raise Fail('worker_host', 'invalid')
    if not localworker.lan_address(host):
        raise Fail('worker_host', 'not_lan')
    out = {'host': host}
    for name, default in (('keyPort', localworker.KEY_PORT), ('jobPort', localworker.JOB_PORT)):
        v = body.get(name, default)
        if isinstance(v, bool) or not isinstance(v, int) or not 1 <= v <= 65535:
            raise Fail('worker_port', name)
        out[name] = v
    if use:
        u = body.get('use', 'first')
        if u not in localworker.USES:
            raise Fail('worker_use', 'first or busy')
        out['use'] = u
    return out

def own_check(worker):
    import localworker
    host, kp, jp = own_setting_key(worker)
    names = localworker.lan_names(host, jp)
    if names is False:
        raise Fail('worker_host', 'not_lan')
    if names is None:
        res = {'ok': False, 'jobs': False, 'keys': False, 'jobsWhy': 'not_found', 'keysWhy': 'not_found', 'hello': None,
               'error': "network: no connection to the local worker's job port (address not found)"}
    else:
        res = localworker.diagnose(host, kp, jp)
    if OWN is not None and own_setting_key(OWN) == (host, kp, jp):
        with LOCK:
            OWN_CHECK.update(result=res, at=time.monotonic(), setting=(host, kp, jp))
    return res

def worker_test(body):
    import localworker
    f = worker_form(body, use=False)
    res = own_check(localworker.LocalWorker(f['host'], f['keyPort'], f['jobPort']))
    return {k: res[k] for k in ('ok', 'jobs', 'keys', 'jobsWhy', 'keysWhy', 'hello')}

def apply_worker_setting():
    b = build_backends()
    with LOCK:
        _use_backends(b)
        OWN_CHECK.update(result=None, at=None, setting=None)

def set_worker(body):
    on = body.get('on')
    if not isinstance(on, bool):
        raise ValueError('on must be true or false')
    f = worker_form(body) if on else None
    with LOCK:
        if JOB['status'] == 'running' or DECRYPTS['workers'] or DECRYPTS['queue']:
            raise Fail('busy')
        if on:
            save_config(remove=(WORKER_LAST,), **{WORKER_SETTING: dict({'mode': 'local'}, **f)})
        else:
            cur = CFG.get(WORKER_SETTING)
            last = {k: cur[k] for k in ('host', 'keyPort', 'jobPort', 'use') if k in cur} if isinstance(cur, dict) else None
            save_config(remove=(WORKER_SETTING,), **({WORKER_LAST: last} if last else {}))
        apply_worker_setting()
    log('Your own PS5: %s' % ('set, asked %s' % ('first' if f['use'] == 'first' else 'only when GarlicSaves is busy')
                              if on else 'switched off'))
    return own_state()

def own_state():
    import localworker
    if OWN is not None:
        cur = CFG.get(WORKER_SETTING) or {}
        out = {'on': True, 'host': OWN.host, 'keyPort': OWN.key_port, 'jobPort': OWN.job_port,
               'use': localworker.use_of(cur), 'crypto': _CRYPTO_FALLBACK is not None,
               'alone': _CRYPTO_FALLBACK is not None}
        c = OWN_CHECK
        out['last'] = None if c['result'] is None or c['setting'] != own_setting_key(OWN) else dict(
            {k: c['result'][k] for k in ('ok', 'jobs', 'keys', 'jobsWhy', 'keysWhy')}, ago=int(time.monotonic() - c['at']))
        return out
    last = CFG.get(WORKER_LAST) if isinstance(CFG.get(WORKER_LAST), dict) else {}
    return {'on': False, 'host': last.get('host') if isinstance(last.get('host'), str) else None,
            'keyPort': last.get('keyPort', localworker.KEY_PORT), 'jobPort': last.get('jobPort', localworker.JOB_PORT),
            'use': localworker.use_of(last) if last else 'first', 'crypto': None, 'alone': False, 'last': None}

def own_alone():
    return OWN is not None and _CRYPTO_FALLBACK is not None

def local_ipv4s():
    import socket
    if NETIFS:
        try:
            import netifs
            found = netifs.ipv4_with_broadcast()
        except OSError:
            found = []
        if found:
            return found
        try:
            return [(ip, ip.rsplit('.', 1)[0] + '.255') for ip in set(socket.gethostbyname_ex(socket.gethostname())[2])]
        except OSError:
            return []
    if MAC:
        txt = subprocess.run(['/sbin/ifconfig'], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=5).stdout
        return re.findall(r'inet (\d+\.\d+\.\d+\.\d+) netmask \S+ broadcast (\d+\.\d+\.\d+\.\d+)', txt)
    return [(ip, ip.rsplit('.', 1)[0] + '.255') for ip in set(socket.gethostbyname_ex(socket.gethostname())[2])]

def sweep(timeout=2.5):
    import socket, select
    from poc.dt_discovery import SRCH, parse_response
    found, socks = {}, []
    try:
        for ip, _ in local_ipv4s():
            if ip.startswith(('127.', '169.254.', '198.18.')):
                continue
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); socks.append(s)
            s.bind((ip, 0)); s.setblocking(False)
            for n in range(1, 255):
                host = ip.rsplit('.', 1)[0] + '.%d' % n
                if host != ip:
                    try:
                        s.sendto(SRCH, (host, 1006))
                    except OSError:
                        pass
        end = time.time() + timeout
        while socks and time.time() < end:
            for s in select.select(socks, [], [], 0.2)[0]:
                try:
                    d, a = s.recvfrom(4096)
                except OSError:
                    continue
                if d.startswith(b'HTTP/1.1'):
                    found[a[0]] = parse_response(d, a)
    finally:
        for s in socks:
            s.close()
    return list(found.values())

def discover():
    routes = [{'bind': '', 'target': '255.255.255.255'}]
    try:
        for ip, bc in local_ipv4s():
            if not ip.startswith(('127.', '169.254.', '198.18.')):
                routes.append({'bind': ip, 'target': bc})
    except (OSError, subprocess.SubprocessError):
        pass
    out = run_tool(['poc.dt_discovery', '--timeout', '3', '--routes', json.dumps(routes)], timeout=30)
    cons = json.loads(out.strip().splitlines()[-1])['consoles']
    try:
        last = json.loads((DATA / 'last_console.json').read_text('utf-8'))['host']
        if not any(c['host'] == last for c in cons):
            c = probe_host(last)
            if c:
                cons.append(c)
    except Exception:
        pass
    if not cons:
        try:
            cons = sweep()
        except (OSError, subprocess.SubprocessError):
            pass
    cons = [c for c in map(console_answer, cons) if c]
    cons = [c for c in cons if not c['hostId'].startswith('0200000000') and not c['host'].startswith('127.')]
    FOUND.clear()
    FOUND.update({c['host']: (time.monotonic(), c) for c in cons})
    return cons

FOUND, FOUND_FOR = {}, 600

def picked_host(host):
    c = probe_host(host)
    if c:
        return c
    at, seen = FOUND.get(host, (None, None)) if isinstance(host, str) else (None, None)
    if seen and time.monotonic() - at <= FOUND_FOR:
        return dict(seen)
    return probe_host(host)

CONSOLE_ID_RE = re.compile(r'[0-9A-Fa-f]{12}')
CONSOLE_FW_RE = re.compile(r'[0-9A-Fa-f]{8}|unknown')
CONSOLE_NAME_BAD = re.compile('[\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]')

def console_answer(c):
    if not isinstance(c, dict):
        return None
    host, hid, fw, name = (c.get(k) for k in ('host', 'hostId', 'firmware', 'name'))
    if not all(isinstance(v, str) for v in (host, hid, fw)):
        return None
    hid, fw = hid.strip(), fw.strip()
    try:
        ipaddress.ip_address(host)
    except ValueError:
        return None
    if not CONSOLE_ID_RE.fullmatch(hid) or not CONSOLE_FW_RE.fullmatch(fw):
        return None
    name = CONSOLE_NAME_BAD.sub('', name if isinstance(name, str) else '').strip()[:64] or 'PS5'
    return {'host': host, 'name': name, 'hostId': hid, 'firmware': fw}

def probe_host(host):
    out = run_tool(['poc.dt_discovery', '--broadcast', host, '--timeout', '3'], timeout=30)
    cons = json.loads(out.strip().splitlines()[-1])['consoles']
    return console_answer(cons[0]) if cons else None

def _select_console(c):
    c = console_answer(c)
    if c is None:
        raise Fail('console_not_found')
    with LOCK:
        STATE['console'] = {'host': c['host'], 'name': c['name'], 'hostId': c['hostId'], 'firmware': c['firmware']}
        STATE.update(session=None, slots=[], skipped=[], users=[], readyToUpload=False, user=None, entryId=None, reuseSummary=None,
                     titleCopy=None, removedSaves=[])
        remember_console(STATE['console'])
        refresh_paired()
        try:
            restore_session()
        except Exception as e:
            log('restore skipped: %r' % e)
        if JOB['status'] != 'running':
            sweep_recoveries(console_dir() / 'sessions')
        (DATA / 'last_console.json').write_text(json.dumps({'host': c['host']}), 'utf-8')

def refused_key_request(t0, upload=False):
    for d in relay().derivations.since(t0):
        why = d.reason()
        if d.answered is False and why in KEY_REFUSED:
            if upload and why == 'rate_limited':
                raise Fail('send_keys_late', d.summary())
            raise Fail(KEY_REFUSED[why], d.summary())

def job_pair():
    c = STATE['console']; prefix_path().parent.mkdir(parents=True, exist_ok=True)
    opts = {'ps5Ip': c['host'], 'hostId': c['hostId'], 'systemVersion': c['firmware'], 'oracleHost': '127.0.0.1', 'oraclePort': relay().port,
            'prefixPath': str(prefix_path()), 'duration': 300}
    if DT_PORTS['command'] != 1004 or DT_PORTS['discovery'] != 1006:
        opts.update(commandPort=DT_PORTS['command'], discoveryPort=DT_PORTS['discovery'])
    if DT_ANNOUNCE and not MAC:
        opts['announce'] = True
    elif reach_out_after():
        opts['announceAfter'] = reach_out_after()
    if G.holds():
        opts['keyRetry'] = min(G.hold_limit(), QUEUE_WAIT_MAX * 60)
    t0 = time.monotonic()
    p = spawn(['poc.dt_pair', '-'], env=oracle_env(), stdin_text=json.dumps(opts) + '\n')
    stage('pair_waiting_console')
    ok = False
    for line in p.stdout:
        line = line.strip(); log(line)
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        if ev.get('type') == 'status' and 'connected' in ev.get('message', ''):
            stage('pair_reading')
        if ev.get('type') == 'keywait':
            with LOCK:
                JOB['queueWait'] = {'since': (JOB.get('queueWait') or {}).get('since') or t0}
            stage('pair_key_retry')
        if ev.get('type') == 'paired':
            ok = True
        if ev.get('type') == 'error':
            refused_key_request(t0)
            raise Fail('pair_failed', ev.get('message'))
    p.wait()
    if not ok:
        refused_key_request(t0)
        raise Fail('pair_failed')
    refresh_paired(); stage('paired')

def sfo_fields(path):
    p = Path(path).read_bytes(); out = {}
    magic, ver, kt, dt, n = struct.unpack_from('<4sIIII', p, 0)
    for i in range(n):
        ko, fmt, ln, mx, do = struct.unpack_from('<HHIII', p, 20 + 16 * i)
        k = p[kt + ko:p.index(b'\0', kt + ko)].decode()
        d = p[dt + do:dt + do + ln]
        out[k] = d.rstrip(b'\0').decode('utf-8', 'replace') if fmt == 0x204 else d
    acct = b''
    for off in (0x1b8, 0x15c):
        v = p[off:off + 8]
        if any(v):
            acct = v; break
    out['_account'] = acct.hex()
    return out

DECRYPT_TRIES = 3

class Unreadable(Exception):

    def __init__(self, name, why, detail='', backup=False):
        super().__init__('%s: %s %s' % (name, why, detail))
        self.why, self.backup = why, backup

class DamagedCopy(Exception):

    def __init__(self, problem, path):
        super().__init__(problem)
        self.path = path

def inner_name(name):
    return 'memory.dat' if name == 'sdimg_sce_sdmemory' else name.replace('sdimg_SAVEDATA', '')

EMPTY_HEAD = 0x170

def empty_copy(name, top):
    f = top / inner_name(name)
    if not f.is_file() or not (top / 'sce_sys' / 'param.sfo').is_file():
        return False
    with open(f, 'rb') as fh:
        head = fh.read(EMPTY_HEAD)
    if not head or any(head):
        return False
    chives = top / 'chives.dat'
    if chives.is_file():
        try:
            with open(chives, 'rb') as fh:
                wrapped = fh.read(xboxsave.MAX_FILE + xboxsave.PS5_AUTOSAVE_SIZE + 64)
        except OSError:
            return False
        if xboxsave.unwrap_slayer(wrapped) is not None:
            return False
    return True

def extract_marker(top):
    return top.parent / ('.%s.extracting' % top.name)

def extracting(top):
    return extract_marker(top).exists()

def damaged(name, top):
    if extracting(top):
        return 'it is being written, or its decrypt was cut short'
    return copy_problem(name, top)

def copy_problem(name, top):
    f = top / inner_name(name)
    if not f.is_file():
        return 'no %s in it' % inner_name(name)
    if not (top / 'sce_sys' / 'param.sfo').is_file():
        return 'no param.sfo in it'
    with open(f, 'rb') as fh:
        head = fh.read(4)
    if head != b'JSAV':
        if empty_copy(name, top):
            return None
        return 'its save file starts with %r, not JSAV' % head
    return None

def load_slot(sess, name, enc_path, backend=None, progress=True, report=None):
    dec_root = sess / 'dec'
    via = backend or W
    def say(news):
        if report is not None:
            try:
                report(news)
            except Exception:
                pass
    for n in range(1, DECRYPT_TRIES + 1):
        refused = []
        say({'try': n, 'tries': DECRYPT_TRIES})

        def check(path, refused=refused):
            problem = copy_problem(name, Path(path))
            if problem:
                refused.append(problem)
                raise DamagedCopy(problem, path)
        try:
            try:
                top = Path(via.decrypt(str(enc_path), str(dec_root), on_status=lambda s: log('decrypt %s: %s' % (name, s)),
                                       **(crypto_kw(name, 'decrypt', check=check, progress=progress, report=report)
                                          if via is W else {})))
            finally:
                if progress:
                    crypto_end(name)
        except DamagedCopy as e:
            problem, top = str(e), Path(e.path)
        except garlic.JobFailed as e:
            log('decrypt %s: the decrypt job failed (%s)' % (name, scrub(str(e))[:200]))
            raise Unreadable(name, 'decrypt', scrub(str(e))[:200])
        else:
            say({'stage': 'opening'})
            problem = copy_problem(name, top)
            if not problem and empty_copy(name, top):
                log('decrypt %s: the slot is empty, the game hasn\'t saved anything in it' % name)
                raise Unreadable(name, 'empty')
            if not problem:
                try:
                    return read_slot(name, top)
                except Exception as e:
                    raise Unreadable(name, 'layout', repr(e))
        if top.parent == dec_root and top.is_dir():
            shutil.rmtree(top)
        if len(refused) > 1:
            service = getattr(getattr(W, 'fallback', None), 'SERVICE', 'the worker')
            log('decrypt %s: GarlicSaves and %s both sent back a damaged copy (%s)' % (name, service, problem))
            raise Unreadable(name, 'damaged', problem, backup=offdevice_service(service))
        log('decrypt %s: GarlicSaves sent back a damaged copy (%s)%s' % (name, problem, '; asking again' if n < DECRYPT_TRIES else ''))
    raise Unreadable(name, 'damaged')

def skipped_slot(sess, name, why):
    try:
        sfo = sfo_fields(sess / 'dec' / name / 'sce_sys' / 'param.sfo')
    except Exception:
        sfo = {}
    subtitle = sfo.get('SUBTITLE', '')
    return {'file': name, 'subtitle': subtitle if isinstance(subtitle, str) else '', 'why': why,
            'savedAt': savetimes.from_params(sfo.get('PARAMS'))}

def ps5_users(lib):
    try:
        db = sqlite3.connect((Path(lib) / 'Transfer-Metadata' / 'metadata.db').as_uri() + '?mode=ro', uri=True)
        try:
            rows = db.execute('SELECT user_id, user_name, login_id, online_id FROM user_info_tbl ORDER BY user_id').fetchall()
        finally:
            db.close()
    except sqlite3.Error:
        return []
    return [{'id': '%08x' % u, 'name': n or l or o or 'user'} for u, n, l, o in rows if isinstance(u, int)]

def sfo_account_of(metadata, user_id):
    db = sqlite3.connect(Path(metadata).as_uri() + '?mode=ro', uri=True)
    try:
        row = db.execute('SELECT account_id FROM user_info_tbl WHERE user_id = ?', (int(user_id, 16),)).fetchone()
    finally:
        db.close()
    if not row or not isinstance(row[0], int) or not row[0]:
        raise Fail('resign_failed', 'no account ID for that user')
    return (row[0] & 0xffffffffffffffff).to_bytes(8, 'big')[::-1].hex()

RESIGN_TRIES = 3

def copy_to_user(sess, lib, entry_id, target):
    users = {u['id']: u for u in ps5_users(lib)}
    if target not in users:
        raise Fail('bad_request')
    meta = Path(lib) / 'Transfer-Metadata' / 'metadata.db'
    account = sfo_account_of(meta, target)
    root_manifest = Path(lib) / 'Transfer-Metadata' / 'manifest.json'
    doc = json.loads(root_manifest.read_text('utf-8'))
    entry = doc[str(entry_id)]
    owner, title = STATE['user']['id'], STATE['title']
    src_dir = Path(lib) / 'Saves' / owner / title
    sources = [src_dir / it['file'] for it in entry['files']]
    if not sources or not all(s.is_file() for s in sources):
        raise Fail('resign_failed', 'a save file of the entry is missing')
    digests = [slotreuse.digest(src) for src in sources]
    work = sess / 'copies' / target
    marker = work / 'copy.json'
    if marker.is_file():
        try:
            m = json.loads(marker.read_text('utf-8'))
            target_entry = doc.get(str(m.get('entry')), {})
            if (m.get('source') == digests and m.get('account') == account
                    and len(target_entry.get('files', [])) == len(sources)
                    and all(slotreuse.digest(lib / 'Saves' / target / title / f['file']) == f['sha256']
                            for f in target_entry['files'])):
                log('copy for %s: using the one made earlier in this session' % users[target]['name'])
                entry_row(meta, int(m['entry']), target, title, int(m.get('size') or 0))
                return int(m['entry']), dict(users[target])
        except (OSError, ValueError, KeyError, TypeError):
            pass
    if work.exists():
        shutil.rmtree(work)
    work.mkdir(parents=True)
    out = []
    fresh = []
    account_cache = slotreuse.cache_scope(console_dir(), 'resigned-cache', slotreuse.account_key(owner), title,
                                         slotreuse.account_key(target), slotreuse.account_key(account))
    for i, src in enumerate(sources):
        with LOCK:
            JOB['progress'] = {'files': i, 'total': len(sources)}
        stage('resigning')
        dest = work / src.name
        cached = account_cache / digests[i] / src.name
        try:
            if cached.is_file() and slotreuse.digest(cached) == cached.with_suffix('.sha256').read_text('utf-8'):
                shutil.copyfile(cached, dest)
                out.append(dest)
                continue
        except (OSError, ValueError):
            pass
        for attempt in range(RESIGN_TRIES + 1):
            try:
                try:
                    W.resign(str(src), account, str(dest), on_status=lambda s, n=src.name: log('resign %s: %s' % (n, s)),
                             **crypto_kw(src.name, 'resign'))
                finally:
                    crypto_end(src.name)
                break
            except garlic.RateLimited as e:
                if attempt == RESIGN_TRIES:
                    raise
                wait = min(e.retry_after or 60, 75)
                log('resign %s: GarlicSaves is limiting this sign-in (its own per-sign-in limit), trying again in %d s' % (src.name, wait))
                if pause(wait):
                    raise Fail('cancelled')
            except (garlic.GarlicRefused, garlic.Unavailable, garlic.NetworkError, garlic.JobTimedOut):
                raise
            except garlic.GarlicError as e:
                raise Fail('resign_failed', '%s: %s' % (src.name, e))
        if dest.stat().st_size != src.stat().st_size:
            log('Image allocation of %s: unchecked; the re-signed copy is %d bytes, the original %d.'
                % (src.name, dest.stat().st_size, src.stat().st_size))
        fresh.append((dest, cached))
        out.append(dest)
    with LOCK:
        JOB['progress'] = {'files': len(sources), 'total': len(sources)}
    if fresh:
        created = [src for src, _ in fresh]
        probe = min((d for d in created if SLOT_RE.fullmatch(d.name)), key=lambda d: d.stat().st_size, default=created[0])
        stage('resign_check')

        def readable(path):
            problem = damaged(probe.name, Path(path)) if SLOT_RE.fullmatch(probe.name) else None
            if problem:
                raise DamagedCopy(problem, path)
        try:
            G.line_lane = 'quick'
            try:
                top = Path(W.decrypt(str(probe), str(work / 'check'), on_status=lambda s: log('check %s: %s' % (probe.name, s)),
                                     **crypto_kw(probe.name, 'decrypt', check=readable)))
            finally:
                G.line_lane = 'normal'
                crypto_end(probe.name)
        except DamagedCopy as e:
            log('check %s: the decrypted copy is damaged (%s)' % (probe.name, e))
            raise Fail('resign_failed', "the copy couldn't be checked: its decrypted copy is damaged")
        got = sfo_fields(top / 'sce_sys' / 'param.sfo').get('_account')
        if got != account:
            raise Fail('resign_failed', 'the copy is still signed for another account')
        resign_allocation_check(top, probe)
    for src, cachefile in fresh:
        try:
            slotreuse.private_dir(cachefile.parent)
            with tempfile.TemporaryDirectory(dir=cachefile.parent) as tmp:
                staged = Path(tmp) / 'image'
                shutil.copyfile(src, staged)
                checksum = Path(tmp) / 'hash'
                checksum.write_text(slotreuse.digest(staged), 'utf-8')
                os.replace(staged, cachefile)
                os.replace(checksum, cachefile.with_suffix('.sha256'))
            slotreuse.prune_cache(console_dir() / 'resigned-cache' / 'v2')
        except OSError:
            log('Could not cache a re-signed slot.')
    new_id = register_copy(lib, entry_id, entry, target, title, out)
    marker.write_text(json.dumps({'source': digests, 'account': account, 'entry': new_id, 'size': sum(f.stat().st_size for f in out)}), 'utf-8')
    log('copy for %s: %d files re-signed and checked, entry %d' % (users[target]['name'], len(out), new_id))
    return new_id, dict(users[target])

def register_copy(lib, entry_id, entry, target, title, files):
    lib = Path(lib)
    meta = lib / 'Transfer-Metadata' / 'metadata.db'
    root_manifest = lib / 'Transfer-Metadata' / 'manifest.json'
    doc = json.loads(root_manifest.read_text('utf-8'))
    db = sqlite3.connect(str(meta))
    try:
        used = {int(k) for k in doc if k.isdigit()} | {r[0] for r in db.execute('SELECT id FROM dir_entry_info_tbl')}
        new_id = max(used | {99999}) + 1
        dest = lib / 'Saves' / target / title
        dest.mkdir(parents=True, exist_ok=True)
        items, total = [], 0
        for it, f in zip(entry['files'], files):
            data = f.read_bytes()
            (dest / it['file']).write_bytes(data)
            path = '/user/home/%s/savedata_prospero/%s/%s' % (target, title, it['file'])
            header = bytearray.fromhex(it['header'])
            if len(header) != 1304 or header[276:1300].split(b'\0', 1)[0].decode() != it['path']:
                raise Fail('resign_failed', 'unexpected transfer header for ' + it['file'])
            struct.pack_into('<I', header, 4, new_id)
            header[276:1300] = bytes(1024)
            header[276:276 + len(path)] = path.encode()
            struct.pack_into('<Q', header, 0x20, len(data))
            struct.pack_into('<Q', header, 0xF0, len(data))
            items.append({'path': path, 'file': it['file'], 'size': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
                          'header': header.hex()})
            total += len(data)
        final = bytearray.fromhex(entry['final_header'])
        struct.pack_into('<I', final, 4, new_id)
        new_entry = {'files': items, 'final_header': final.hex()}
        doc[str(new_id)] = new_entry
        tmp = root_manifest.with_name(root_manifest.name + '.copy.tmp')
        tmp.write_text(json.dumps(doc, indent=2) + '\n', 'utf-8')
        os.replace(tmp, root_manifest)
        em = lib / 'Transfer-Metadata' / str(new_id)
        em.mkdir(parents=True, exist_ok=True)
        (em / 'manifest.json').write_text(json.dumps({'entry_id': new_id, 'files': items, str(new_id): new_entry}, indent=2) + '\n', 'utf-8')
    finally:
        db.close()
    entry_row(meta, new_id, target, title, total)
    return new_id

def entry_row(meta, new_id, target, title, total):
    path = '/user/home/%s/savedata_prospero/%s/' % (target, title)
    db = sqlite3.connect(str(meta))
    try:
        rows = [r[0] for r in db.execute('SELECT id FROM dir_entry_info_tbl WHERE target_type = 3 AND lower(path) = lower(?)', (path,))]
        console = [r for r in rows if r != new_id]
        if console:
            db.execute('DELETE FROM dir_entry_info_tbl WHERE id = ?', (new_id,))
        elif not rows:
            db.execute('INSERT INTO dir_entry_info_tbl (id, path, partition, target_type, target_subtype, title_id, content_id, actual_size, '
                       'transfer_size, required_size, required_zone_size) VALUES (?, ?, 1, 3, 0, \'\', \'\', ?, ?, ?, 0)',
                       (new_id, path, total, total, total))
        db.commit()
    finally:
        db.close()

SLOT_RE = re.compile(r'sdimg_(SAVEDATASARC\d+|sce_sdmemory)')

def in_first_chapter(data):
    try:
        import featurelib as fl
        import socialposts
        now = socialposts.chapter(fl.Save(data))
        return bool(now) and now[0] == 1
    except Exception:
        return False

def read_slot(name, top, standalone=False):
    inner = inner_name(name)
    f = top / inner
    if not f.is_file():
        raise Fail('unexpected_save_layout', name)
    sfo = {'_account': None, 'SUBTITLE': inner} if standalone else sfo_fields(top / 'sce_sys' / 'param.sfo')
    data = f.read_bytes()
    info = money.scan(data)
    try:
        ammo = savedit.ammo(savedit.section(data, money.SEC_INV))
    except Exception:
        ammo = []
    try:
        played = savedit.time_played(savedit.section(data, money.SEC_STAT))
    except Exception:
        played = None
    import buckmeearly
    return {'file': name, 'inner': inner, 'firstChapter': in_first_chapter(data), 'buckMeEarly': buckmeearly.read(data), 'playedMs': played, 'subtitle': sfo.get('SUBTITLE', ''), 'revision': sfo.get('SAVEDATA_REVISION', b'').hex() if isinstance(sfo.get('SAVEDATA_REVISION'), bytes) else '',
            'dir': str(top), 'account': sfo['_account'], 'items': info['items'], 'ledger': info['ledger'], 'ammo': ammo,
            'size': len(data), 'sizeLimit': savedit.AUTOSAVE_MAX if name == savedit.AUTOSAVE_FILE else None,
            'savedAt': savetimes.from_params(sfo.get('PARAMS')), 'modified': False, 'changes': [], 'applied': None,
            'draftBase': drafts.base_key(name, data)}

def draft_store():
    return drafts.Store(DATA / 'drafts')

def my_outfits():
    return myoutfits.Store(DATA)

def draft_scope():
    sess = STATE.get('session')
    if not sess or STATE.get('localEdit'):
        return None
    host = (STATE.get('console') or {}).get('hostId') or ''
    owner = (STATE.get('user') or {}).get('id') or ''
    return 'ps5|%s|%s|%s' % (host, owner, source_snapshot(Path(sess)).name)

def scoped_draft_key(slot):
    base = slot.get('draftBase')
    return drafts.key_for(draft_scope(), base) if base else None

def build_preset_store():
    import buildpreset
    return buildpreset.Store(DATA)

def build_presets_list():
    import buildpreset
    return {'presets': build_preset_store().all(), 'kinds': list(buildpreset.KINDS), 'experimental': True,
            'tested': False, 'note': buildpreset.NOTE}

def build_presets_post(path, body):
    import buildpreset
    import featurelib as _fl
    if not isinstance(body, dict):
        raise Fail('bad_request')
    store = build_preset_store()
    try:
        if path == '/api/garage/buildpreset-preview':
            slot = slot_by_file(body.get('file') or '') if STATE['session'] else None
            if not slot:
                raise Fail('bad_slot')
            p = store.get(body.get('id'))
            if p is None:
                raise _fl.FeatureError('preset_gone')
            return buildpreset.plan(slot_bytes(slot), p, body.get('keys'), body.get('kinds'))
        act = body.get('action')
        if act == 'save':
            slot = slot_by_file(body.get('file') or '') if STATE['session'] else None
            if not slot:
                raise Fail('bad_slot')
            got = buildpreset.take(slot_bytes(slot), body.get('key'), body.get('name'), body.get('pending'))
            try:
                store.put(got['preset'])
            except OSError as e:
                raise _fl.FeatureError('preset_not_kept', repr(e)[:200])
            return dict(build_presets_list(), saved=got['preset'], left=got['left'])
        if act in ('delete', 'rename'):
            pid = body.get('id')
            if not isinstance(pid, str) or not buildpreset.ID.fullmatch(pid):
                raise _fl.FeatureError('bad_request')
            try:
                store.drop(pid) if act == 'delete' else store.rename(pid, body.get('name'))
            except OSError as e:
                raise _fl.FeatureError('preset_not_kept', repr(e)[:200])
            return build_presets_list()
        raise _fl.FeatureError('bad_request')
    except _fl.FeatureError as e:
        return {'refused': str(e), 'detail': getattr(e, 'detail', None)}

_NOTE_STORES = {}

def note_store():
    with LOCK:
        return _NOTE_STORES.setdefault(str(DATA), slotnotes.Store(DATA))

def download_owner(sess):
    saves = sess / 'lib' / 'Saves'
    try:
        owners = sorted({p.parent.name for p in saves.glob('*/*') if p.name in GTA_TITLES and p.is_dir()})
    except OSError:
        return None
    if len(owners) < 2:
        return owners[0] if owners else None
    try:
        entry = int((sess / 'download-entry.txt').read_text('utf-8').strip())
        db = sqlite3.connect((sess / 'lib' / 'Transfer-Metadata' / 'metadata.db').as_uri() + '?mode=ro', uri=True)
        try:
            row = db.execute('SELECT path FROM dir_entry_info_tbl WHERE id = ?', (entry,)).fetchone()
        finally:
            db.close()
    except (OSError, ValueError, sqlite3.Error):
        return None
    parts = str(row[0]).strip('/').split('/') if row and row[0] else []
    return parts[2] if len(parts) > 2 and parts[2] in owners else None

def download_note_key(sess, slot, owner=None):
    orig = source_snapshot(Path(sess))
    host = orig.parent.parent.name if orig.parent.name == 'sessions' else ''
    if not re.fullmatch(r'[0-9a-fA-F]{12}', host):
        host = (STATE.get('console') or {}).get('hostId') or ''
    owner = owner or download_owner(orig)
    if host and owner:
        return slotnotes.key_for('ps5', host + '/' + owner, slot)
    return slotnotes.key_for('ps5-download', (host + '/' if host else '') + str(orig.resolve() if not host else orig.name), slot)

def file_note_key(folder, slot):
    return slotnotes.read_key_file(folder) or slotnotes.key_for('file', Path(folder).name, slot)

def slot_note_key(slot):
    if slot.get('noteKey'):
        return slot['noteKey']
    sess = STATE.get('session')
    if not sess:
        return None
    if STATE.get('localEdit'):
        return file_note_key(sess, slot.get('inner') or slot.get('file'))
    name, owner = slot.get('inner') or slot.get('file'), (STATE.get('user') or {}).get('id')
    k = (str(sess), name, owner, (STATE.get('console') or {}).get('hostId'))
    if k not in _NOTE_KEYS:
        if len(_NOTE_KEYS) > 512:
            _NOTE_KEYS.clear()
        _NOTE_KEYS[k] = download_note_key(sess, name, owner)
    return _NOTE_KEYS[k]

_NOTE_KEYS = {}

def set_slot_note(body):
    if not isinstance(body, dict) or not isinstance(body.get('key'), str):
        raise Fail('bad_request')
    with LOCK:
        open_now = set()
        for sl in STATE.get('slots') or []:
            try:
                open_now.add(slot_note_key(sl))
            except (OSError, ValueError):
                pass
    if body['key'] not in open_now:
        raise Fail('selection_changed')
    try:
        kept = note_store().put(body['key'], body.get('name'), body.get('note'))
    except slotnotes.NoteError as e:
        raise Fail('bad_request', str(e))
    except OSError as e:
        raise os_fail(e) or Fail('internal', repr(e))
    return {'ok': True, 'key': body['key'], 'note': kept}

def draft_keys():
    with LOCK:
        return {k for k in (scoped_draft_key(s) for s in STATE.get('slots') or []) if k}

CACHE = {}

def slot_by_file(name):
    return next((s for s in STATE['slots'] if s['file'] == name and not s.get('decrypt')), None)

def any_slot(name):
    return next((s for s in STATE['slots'] if s['file'] == name), None)

def ready_slots():
    return [s for s in STATE['slots'] if not s.get('decrypt')]

MM_BASE = {}

def mm_base_words(slot):
    import glob as _gl
    import json as _js
    import garage as _g
    try:
        sess = Path(slot['dir']).parents[2]
    except (IndexError, KeyError, TypeError):
        return {}
    dirs = sorted(d for d in sess.iterdir() if d.is_dir())
    pre = []
    for d in dirs:
        pre.append(d)
        hit = False
        for f in _gl.glob(str(d / 'mod' / '*.edits.json')):
            try:
                ga = _js.load(open(f, encoding='utf-8')).get('garage') or {}
                if ga.get('mmSwaps') or any(isinstance(x, dict) and ('put' in x or 'drop' in x) for x in ga.get('partSwaps') or ()):
                    hit = True
            except Exception:
                pass
        if hit:
            break
    key = tuple(str(d) for d in pre)
    if key in MM_BASE:
        return MM_BASE[key]
    out = {}
    for d in pre:
        for f in _gl.glob(str(d / 'dec' / '*' / 'SARC*')):
            try:
                for v in _g.read(Path(f).read_bytes())['vehicles']:
                    w = (v.get('mods') or {}).get('words')
                    if v.get('key') and w:
                        out.setdefault(v['key'], set()).update(w)
            except Exception:
                continue
    MM_BASE[key] = res = {k: sorted(v) for k, v in out.items()}
    return res

def slot_bytes(slot):
    return (Path(slot['dir']) / slot['inner']).read_bytes()

CACHE_BUILDING = {}
_MISSING = object()

def cached(key, fn):
    k = (STATE['session'],) + key
    got = CACHE.get(k, _MISSING)
    if got is not _MISSING:
        return got
    with LOCK:
        building = CACHE_BUILDING.setdefault(k, threading.Lock())
    with building:
        try:
            got = CACHE.get(k, _MISSING)
            if got is _MISSING:
                got = CACHE[k] = fn()
        finally:
            with LOCK:
                CACHE_BUILDING.pop(k, None)
    return got

def is_ps5_session():
    if STATE.get('xboxCloudSession'):
        return False
    plat = STATE.get('platform')
    if not isinstance(plat, dict):
        return True
    return str(plat.get('source') or 'ps5').lower() == 'ps5'

def completion_readers(b, parts=None):
    import compendium, discovery, challenges, gyms, activities, checklist, tasks, gangs, robberies, fencing, activities2, hoops, vehicles_compendium, socialposts, storyfixes, sidemissions, hideoutwatches, heistprep, shopintros, rangerewards, storyblock, encounters, waink, restock, racetrials, trackraces, stylescans, houserepairs
    import collectibles2 as collectibles
    readers = [('stunts', lambda: savedit.stunts(savedit.section(b, money.SEC_STAT))), ('compendium', lambda: compendium.read(b)),
               ('discovery', lambda: discovery.read(b)), ('challenges', lambda: challenges.read(b)), ('gyms', lambda: gyms.read(b)),
               ('activities', lambda: activities.read(b)), ('tasks', lambda: tasks.read(b)),
               ('gangs', lambda: gangs.read(b)), ('robberies', lambda: robberies.read(b)), ('fencing', lambda: fencing.read(b)),
               ('activities2', lambda: activities2.read(b)), ('hoops', lambda: hoops.read(b)), ('vehicles', lambda: vehicles_compendium.read(b)),
               ('collectibles', lambda: collectibles.read(b)), ('waink', lambda: waink.read(b)), ('missedEvents', lambda: socialposts.read(b)), ('storyFixes', lambda: storyfixes.read(b)),
               ('hideoutWatches', lambda: hideoutwatches.read(b)), ('heistPrep', lambda: heistprep.read(b)),
               ('raceTrials', lambda: racetrials.read(b)),
               ('trackRaces', lambda: trackraces.read(b)),
               ('styleScans', lambda: stylescans.read(b)),
               ('shopIntros', lambda: shopintros.read(b)),
               ('rangeRewards', lambda: rangerewards.read(b)), ('storyBlock', lambda: storyblock.read(b)),
               ('encounters', lambda: encounters.read(b)), ('restock', lambda: restock.read(b)),
               ('houseRepairs', lambda: houserepairs.read(b)),
               ('cheats', lambda: challenges.read_cheats(b))]
    if is_ps5_session():
        readers.append(('sidemissions', lambda: sidemissions.read(b)))
    readers.append(('checklist', lambda: checklist.read(b, parts=parts)))
    return readers

def progress_export(b):
    import progexport
    parts = {}
    for key, fn in completion_readers(b, parts):
        try:
            parts[key] = fn()
        except Exception:
            parts[key] = None
    places = cached(('places', 'map'), lambda: progexport.load_places(UI / 'map' / 'places.json'))
    return progexport.build(b, parts, places, app_version=VERSION)

def completion_preview(slot, body):
    import checklist
    c = body.get('completion') or {}
    if not isinstance(c, dict) or not isinstance(body.get('stats') or [], list) or not isinstance(body.get('guns') or {}, dict) \
            or not isinstance(body.get('items') or {}, dict) or not isinstance(body.get('garage') or {}, dict):
        raise ValueError('completion, guns, items and garage must be objects and stats a list')
    if c.get('sidemissions') and not is_ps5_session():
        return {'ok': False, 'failed': ['sidemissions'], 'detail': 'ps5_only'}
    edits = {'stats': body.get('stats') or [], 'completion': {k: c[k] for k in savedit.COMPLETION_KEYS if c.get(k)}}
    for part in ('guns', 'items', 'garage'):
        if body.get(part):
            edits[part] = body[part]
    for part in ('removeItems', 'removeClothing', 'slotsCleanup'):
        if isinstance(body.get(part), dict) and body[part]:
            edits[part] = body[part]
    b = slot_bytes(slot)
    try:
        nb, _ = savedit.apply(b, edits)
    except Exception as e:
        failed = []
        for k, v in edits['completion'].items():
            try:
                savedit.apply(b, {'completion': {k: v}})
            except Exception:
                failed.append(k)
        rooms = {k: edits[k] for k in ('removeItems', 'removeClothing', 'slotsCleanup') if k in edits}
        for part in ('guns', 'items', 'garage'):
            if edits.get(part):
                try:
                    savedit.apply(b, dict(rooms, **{part: edits[part]}))
                except Exception:
                    failed.append(part)
        if edits['stats']:
            try:
                savedit.apply(b, {'stats': edits['stats']})
            except Exception:
                failed.append('stats')
        more = getattr(e, 'detail', None)
        if more and str(e) == 'item_limit':
            more = item_limit_groups(b, more)
        return {'ok': False, 'failed': failed, 'detail': (repr(e)[:200] + (' %s' % more if more else ''))[:300]}
    r = checklist.read(nb, items=False)
    return {'ok': True, 'overall': r['overall'],
            'lines': [{'key': l['key'], 'value': l.get('value'), 'of': l.get('of'), 'percent': l.get('percent'), 'done': l.get('done')} for l in r['lines']]}

def slot_featured(slot):
    return cached(('featured', slot['file']), lambda: savedit.featured(savedit.section(slot_bytes(slot), money.SEC_STAT)))

def varying_keys():
    slots = ready_slots()

    def build():
        vals = {}
        for s in slots:
            groups, _ = savedit.stat_rows(savedit.section(slot_bytes(s), money.SEC_STAT))
            for g, G in groups.items():
                for b, q, o, v in zip(G['base'], G['qual'], G['owner'], G['value']):
                    vals.setdefault((g, b, q, o), set()).add(repr(v))
        return {k for k, v in vals.items() if len(v) > 1}
    return cached(('varies',) + tuple(x['file'] for x in slots), build)

def slot_weapons(slot):
    return cached(('weapons', slot['file']), lambda: savedit.weapons(savedit.section(slot_bytes(slot), money.SEC_INV)))

def slot_guns(slot):
    def build():
        import guns
        try:
            return guns.read(slot_bytes(slot)), None
        except Exception as e:
            return None, repr(e)[:200]
    return cached(('guns', slot['file']), build)

def slot_consumables(slot):
    def build():
        import consumables
        try:
            return consumables.read(slot_bytes(slot)), None
        except Exception as e:
            return None, repr(e)[:200]
    return cached(('consumables', slot['file']), build)

def slot_missing_ammo(slot):
    def build():
        import ammo as ammo_add
        try:
            return ammo_add.read(slot_bytes(slot)), None
        except Exception as e:
            return None, repr(e)[:200]
    return cached(('missingAmmo', slot['file']), build)

def slot_items(slot):
    def build():
        import items
        b = slot_bytes(slot)
        out = items.read(b)
        out['sizeLimit'] = slot.get('sizeLimit')
        out['removable'] = items.removable_status(b)
        try:
            out['salonReport'] = items.salon_report(b)
        except Exception:
            out['salonReport'] = {'problem': 'items_layout', 'characters': {}}
        try:
            import removeclothes
            out['removableClothing'] = removeclothes.status(b)
        except Exception as e:
            out['removableClothing'] = {'lucia': {'problem': 'items_layout'}, 'jason': {'problem': 'items_layout'}}
        try:
            import invslots
            out['slots'] = invslots.status(b)
        except Exception:
            out['slots'] = {'lucia': {'problem': 'items_layout'}, 'jason': {'problem': 'items_layout'}}
        try:
            import trunkoutfits
            out['trunkOutfits'] = trunkoutfits.read(b)
        except Exception:
            out['trunkOutfits'] = None
        try:
            import gungear
            out['gunGear'] = gungear.read(b)
        except Exception:
            out['gunGear'] = {'lucia': {'problem': 'items_layout'}, 'jason': {'problem': 'items_layout'}}
        try:
            import storyblock
            out['storyBlock'] = storyblock.read(b)
        except Exception:
            out['storyBlock'] = None
        import weaponunlocks
        out['variantStates'] = weaponunlocks.status(b)
        import givetools
        out['giveTools'] = givetools.read(b)
        try:
            import outfits
            out['outfits'], out['errors'] = outfits.read(b), {}
        except Exception as e:
            out['outfits'], out['errors'] = None, {'outfits': repr(e)[:200]}
        try:
            import invrepair
            out['invRepair'] = invrepair.read(b)
        except Exception as e:
            out['invRepair'] = None
            out['errors']['invRepair'] = repr(e)[:200]
        try:
            import lookmend
            import lookwas
            with lookwas.scope(looks_before(slot)):
                seen = lookmend.whole(b)
        except Exception:
            seen = b
        try:
            import storyhair
            out['storyHair'] = storyhair.read(seen)
        except Exception as e:
            out['storyHair'] = None
            out['errors']['storyHair'] = repr(e)[:200]
        try:
            import tattoos
            out['tattoos'] = tattoos.read(seen)
        except Exception as e:
            out['tattoos'] = None
            out['errors']['tattoos'] = repr(e)[:200]
        try:
            import barber
            out['barber'] = barber.read(seen)
        except Exception as e:
            out['barber'] = None
            out['errors']['barber'] = repr(e)[:200]
        try:
            import nails
            out['nails'] = nails.read(b)
        except Exception as e:
            out['nails'] = None
            out['errors']['nails'] = repr(e)[:200]
        try:
            import fursuit
            out['fursuit'] = fursuit.read(b)
        except Exception as e:
            out['fursuit'] = None
            out['errors']['fursuit'] = repr(e)[:200]
        try:
            import eyecolour
            out['eyeColour'] = eyecolour.read(seen)
        except Exception as e:
            out['eyeColour'] = None
            out['errors']['eyeColour'] = repr(e)[:200]
        try:
            import npcwear
            out['npcWear'] = npcwear.read(b)
        except Exception as e:
            out['npcWear'] = None
            out['errors']['npcWear'] = repr(e)[:200]
        try:
            import outfitdrawing
            out['outfitDraw'] = outfitdrawing.missing(b)
        except Exception as e:
            out['outfitDraw'] = None
            out['errors']['outfitDraw'] = repr(e)[:200]
        try:
            import charlooks
            import lookwas
            with charlooks.session_scope(charlooks_customs()), lookwas.scope(looks_before(slot)):
                out['charLooks'] = charlooks.read(b, lazy=True)
        except Exception as e:
            out['charLooks'] = None
            out['errors']['charLooks'] = repr(e)[:200]
        return out
    return cached(('items', slot['file']), build)

def written_path(slot):
    if slot.get('modified') and STATE.get('session'):
        sess = Path(STATE['session'])
        p = sess / 'edited' / slot['inner'] if STATE.get('localEdit') else sess / 'mod' / Path(slot['dir']).name / slot['inner']
        if p.is_file():
            return p, True
    return Path(slot['dir']) / slot['inner'], False

WAS_FILES = 60

def looks_before(slot):
    sess, here = Path(STATE['session']) if STATE['session'] else None, Path(slot['dir']) / slot['inner']

    def around():
        roots = [sess] if sess else []
        if not WEBEDIT:
            downloads = DATA / 'consoles'
            roots += [*downloads.glob('*/sessions/*'), *downloads.glob('*/sessions/*/recoveries/*'), *(DATA / 'decrypted-edits').glob('*')]
        found = {}
        for root in roots:
            for p in [*root.glob('dec/*/*'), *root.glob('mod/*/*'), *root.glob('edited/*')]:
                if p in found or p == here or p.is_symlink() or not re.fullmatch(r'SARC[0-9]{4}|memory\.dat', p.name):
                    continue
                try:
                    when = savetimes.from_params(sfo_fields(p.parent / 'sce_sys' / 'param.sfo').get('PARAMS'))
                except (OSError, ValueError, struct.error, IndexError):
                    when = None
                try:
                    found[p] = (when or savetimes.iso(int(p.stat().st_mtime)) or '', root == sess or p.name == here.name)
                except OSError:
                    continue
        newest = sorted(found, key=lambda p: found[p][0], reverse=True)[:WAS_FILES]
        return [(p, found[p][1]) for p in newest]

    def seen(who):
        import lookwas
        return cached(('looks-before', slot['file'], who), lambda: lookwas.others(around(), who))
    return seen

def slot_looks_now(slot):
    path, written = written_path(slot)
    st = path.stat()

    def build():
        import charlooks
        import lookwas
        with charlooks.session_scope(charlooks_customs()), lookwas.scope(looks_before(slot)):
            r = charlooks.read(path.read_bytes(), lazy=True)
        return {'written': written, 'characters': {w: {'now': c.get('now'), 'cacheMissing': bool(c.get('cacheMissing')),
                                                       'problem': c.get('problem'), 'shape': c.get('shape') or {},
                                                       'shapeAny': bool(c.get('shapeAny')),
                                                       **{k: c[k] for k in ('mend', 'was') if c.get(k)},
                                                       **({'skin': c['skin']} if (c.get('skin') or {}).get('face') is not None else {}),
                                                       **({'build': c['build']} if c.get('build') is not None else {})}
                                                   for w, c in (r.get('characters') or {}).items()}}
    return cached(('looksnow', slot['file'], str(path), st.st_size, st.st_mtime_ns), build)

def slot_garage(slot):
    def build():
        import garage
        import safehouse
        out = garage.read(slot_bytes(slot))
        out['house'] = safehouse.read(slot_bytes(slot))
        out['sizeLimit'] = slot.get('sizeLimit')
        return json.dumps(out, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    return cached(('garage', slot['file']), build)

ITEM_CATALOG = {}

def item_catalog():
    if 'b' not in ITEM_CATALOG:
        import items
        ITEM_CATALOG['b'] = json.dumps(items.catalog(), ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    return ITEM_CATALOG['b']

def garment_catalog():
    if 'g' not in ITEM_CATALOG:
        import garments
        ITEM_CATALOG['g'] = json.dumps(garments.build(), ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    return ITEM_CATALOG['g']

def garment_names(lang):
    key = 'n:' + lang
    if key not in ITEM_CATALOG:
        ITEM_CATALOG[key] = json.dumps({'lang': 'en', 'names': {}, 'types': {}, 'gameText': False}, separators=(',', ':')).encode('utf-8')
    return ITEM_CATALOG[key]

OUTFIT_ART_EXTS = {'.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg'}
OUTFIT_ART_ORDER = {'.webp': 0, '.png': 1, '.jpg': 2, '.jpeg': 3}
OUTFIT_ART_MAX = 16 * 1024 * 1024
_OUTFIT_ART_NAME = re.compile(r'^[A-Za-z0-9][A-Za-z0-9._ -]{0,95}\.(?:webp|png|jpe?g)$', re.IGNORECASE)
_OUTFIT_ART_KEY = re.compile(r'^[a-z0-9][a-z0-9-]{0,63}$')

def _sniff_image_ext(data):
    if not data or len(data) < 12:
        return None
    if data.startswith(b'\x89PNG\r\n\x1a\n'):
        return '.png'
    if data.startswith(b'\xff\xd8\xff'):
        return '.jpg'
    if data[:4] == b'RIFF' and data[8:12] == b'WEBP':
        return '.webp'
    return None

def outfit_art_save(key, data):
    clean = (key or '').strip().lower()
    if not _OUTFIT_ART_KEY.fullmatch(clean):
        raise Fail('bad_request')
    if not data or len(data) > OUTFIT_ART_MAX:
        raise Fail('bad_request')
    ext = _sniff_image_ext(data)
    if not ext:
        raise Fail('bad_image')
    folder = DATA / 'outfit-art'
    folder.mkdir(parents=True, exist_ok=True)
    target = (folder / f'{clean}{ext}').resolve()
    if folder.resolve() not in target.parents:
        raise Fail('bad_request')
    for old_ext in OUTFIT_ART_EXTS:
        old = (folder / f'{clean}{old_ext}').resolve()
        if folder.resolve() in old.parents and old != target:
            old.unlink(missing_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix='.tmp-art-', dir=str(folder))
    try:
        with os.fdopen(fd, 'wb') as out:
            out.write(data)
        os.replace(tmp_name, target)
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise
    return outfit_art_manifest()

def outfit_art_remove(key):
    clean = (key or '').strip().lower()
    if not _OUTFIT_ART_KEY.fullmatch(clean):
        raise Fail('bad_request')
    folder = DATA / 'outfit-art'
    if folder.is_dir():
        root = folder.resolve()
        for ext in OUTFIT_ART_EXTS:
            p = (folder / f'{clean}{ext}').resolve()
            if root in p.parents and p.is_file():
                p.unlink(missing_ok=True)
    return outfit_art_manifest()

def outfit_art_manifest():
    items = {}
    sources = ((UI / 'art' / 'outfits', 'art/outfits/'), (DATA / 'outfit-art', '/api/outfit-art/'))
    for folder, prefix in sources:
        if not folder.is_dir():
            continue
        found = {}
        try:
            entries = sorted(folder.iterdir(), key=lambda p: (OUTFIT_ART_ORDER.get(p.suffix.lower(), 9), p.name.lower()))
        except OSError:
            continue
        for f in entries:
            if not f.is_file() or not _OUTFIT_ART_NAME.fullmatch(f.name):
                continue
            ext = f.suffix.lower()
            if ext not in OUTFIT_ART_EXTS:
                continue
            try:
                st = f.stat()
            except OSError:
                continue
            if st.st_size <= 0 or st.st_size > OUTFIT_ART_MAX:
                continue
            stem = f.stem.lower()
            if stem not in found:
                found[stem] = f'{prefix}{quote(f.name)}?m={int(st.st_mtime)}'
        items.update(found)
    return {'items': items}

def outfit_art_file(name):
    clean = unquote(name or '')
    if not _OUTFIT_ART_NAME.fullmatch(clean):
        return None
    ext = Path(clean).suffix.lower()
    ctype = OUTFIT_ART_EXTS.get(ext)
    if not ctype:
        return None
    folder = (DATA / 'outfit-art').resolve()
    if not folder.is_dir():
        return None
    target = (folder / clean).resolve()
    if folder not in target.parents or not target.is_file():
        return None
    try:
        st = target.stat()
        if st.st_size <= 0 or st.st_size > OUTFIT_ART_MAX:
            return None
        data = target.read_bytes()
    except OSError:
        return None
    if OUTFIT_ART_EXTS.get(_sniff_image_ext(data) or '') != ctype:
        return None
    return data, ctype

def slot_storyblock(slot):
    def build():
        import storyblock
        try:
            return storyblock.read(slot_bytes(slot))
        except Exception:
            return None
    return cached(('storyBlock', slot['file']), build)

def slot_detail(slot):
    guns, err = slot_guns(slot)
    cons, cerr = slot_consumables(slot)
    mammo, merr = slot_missing_ammo(slot)
    errors = {k: v for k, v in (('guns', err), ('consumables', cerr), ('missingAmmo', merr)) if v}
    return {'file': slot['file'], 'storyBlock': slot_storyblock(slot), 'featured': slot_featured(slot), 'ammo': slot.get('ammo') or [], 'weapons': slot_weapons(slot),
            'guns': guns, 'consumables': cons, 'missingAmmo': mammo, 'errors': errors, 'applied': slot.get('applied'), 'modified': slot['modified']}

def slot_stats(slot):
    def build():
        t = savedit.stats_table(savedit.section(slot_bytes(slot), money.SEC_STAT))
        vk = varying_keys()
        for G in t['groups']:
            G['varies'] = [r for r in range(len(G['value'])) if (G['key'], G['base'][r], G['qual'][r], G['owner'][r]) in vk]
        return json.dumps(t, ensure_ascii=False).encode('utf-8')
    return cached(('stats', slot['file']), build)

def _completion_label(x):
    if x.get('gym'):
        return 'Gym membership added'
    if x.get('title') or x.get('category') and x.get('n'):
        return 'Challenge completed: ' + str(x.get('category', '')).capitalize()
    if 'added' in x and x.get('group'):
        return 'Compendium: %s added' % x['group']
    if x.get('step') == 'compendium_vehicles':
        return 'Vehicle compendium'
    if 'score' in str(x.get('step', '')):
        return 'Challenge progress kept in step'
    return str(x.get('category') or x.get('feature') or 'Change')

def summarize(plog):
    out = []
    overall = None
    guns = {}
    for x in plog:
        if x.get('step') == 'guneffects' and 'to' in x:
            guns.setdefault(x.get('character'), []).append(x)
    guns = {w: 0 for w, rows in guns.items() if len(rows) > 6}
    for x in plog:
        w = x.get('what')
        if w == 'extras' and x.get('step') == 'guneffects' and 'to' in x and x.get('character') in guns:
            if not guns[x['character']]:
                guns[x['character']] = {'kind': 'stat', 'label': 'Silent guns and endless ammo (%s)' % x['character'].capitalize(),
                                        'from': x['from'], 'to': x['to'], 'count': 0}
                out.append(guns[x['character']])
            guns[x['character']]['count'] += 1
            continue
        if w == 'money':
            out.append({'kind': x.get('kind'), 'from': x.get('from'), 'to': x.get('to')})
        elif w == 'ammo':
            out.append({'kind': 'ammo', 'label': '%s (%s)' % (x.get('label') or x['type'] + ' ammo', 'Lucia' if x['inv'] == 0 else 'Jason'),
                        'from': x['from'], 'to': x['to']})
        elif w in ('world', 'raw', 'completion', 'guns', 'items', 'consumables', 'missing_ammo', 'outfits', 'equip', 'garage', 'storyhair', 'tattoos', 'barber', 'charlooks', 'mmchar') or w == 'extras' and x.get('label'):
            label = str(x.get('label') or _completion_label(x))
            if w == 'completion' and x.get('step') == 'stat' and label in ('100% completion (overall figure)', '100% completion'):
                if overall is None:
                    overall = {'kind': 'stat', 'label': label, 'from': x['from'], 'to': x['to']}
                    out.append(overall)
                else:
                    overall['to'] = x['to']
                continue
            same = next((c for c in out if c.get('kind') == 'stat' and c['label'] == label), None)
            if same and w == 'completion':
                same['count'] = same.get('count', 1) + 1
            else:
                to = x.get('to', ('%s added' % x['added']) if 'added' in x else 'done')
                was = x.get('from', '')
                if isinstance(was, dict) or isinstance(to, dict):
                    was, to = '', 'done'
                out.append({'kind': 'stat', 'label': label, 'from': was, 'to': to})
                if w == 'charlooks':
                    out[-1].update({k: x[k] for k in ('feature', 'character', 'look', 'parts', 'tested', 'players',
                                                      'cacheSkipped', 'styleRow',
                                                      'sliders', 'reset', 'custom', 'confirmed', 'noDrawing', 'noRoom')
                                    if x.get(k) is not None})
                elif x.get('step') == 'drawn':
                    out[-1].update({k: x[k] for k in ('step', 'character', 'noRoom') if x.get(k) is not None})
                elif w == 'items' and x.get('step') == 'gun_full':
                    out[-1].update({k: x[k] for k in ('step', 'character', 'leftOut', 'kitsFull', 'partsLeft')
                                    if x.get(k) is not None})
                elif w == 'garage' and x.get('step') == 'trunk' and x.get('skipped') in ('qty_over', 'no_trunk', 'trunk16'):
                    out[-1].update({k: x[k] for k in ('step', 'skipped', 'vehicle', 'over', 'qtyMax')
                                    if x.get(k) is not None})
        elif w == 'stat':
            label = x.get('label') or 'Stat'
            same = next((c for c in out if c.get('kind') == 'stat' and c['label'] == label), None)
            if same:
                same['count'] = same.get('count', 1) + 1
            else:
                out.append({'kind': 'stat', 'label': label, 'from': x['from'], 'to': x['to']})
    return out

RESTORE_HOURS = float(os.environ.get('SAVEGARAGE_RESTORE_HOURS', 6))
SEND_MARK = 'send-ready'
SEND_RESTORE_DAYS = 7

def restorable(made, snapshot):
    hours = SEND_RESTORE_DAYS * 24 if (snapshot / SEND_MARK).exists() else RESTORE_HOURS
    return (0 <= time.time() - made <= hours * 3600 and not (snapshot / 'uploaded').exists()
            and not (snapshot / 'reused-from.txt').exists())

def mark_send_ready(sess):
    try:
        (source_snapshot(sess) / SEND_MARK).touch()
    except OSError as exc:
        log('Could not mark the download as ready to send: %r' % exc)

def has_story_saves(path):
    try:
        return any(SLOT_RE.fullmatch(p.name) for p in (path / 'orig').iterdir())
    except OSError:
        return False

def edited_copy(path):
    try:
        mod = path / 'mod'
        if mod.is_dir() and (any(mod.glob('*' + SAVED_EDITS[0])) or any(mod.glob('*' + ENCRYPT_PENDING))):
            return True
        before = path / 'before-recovery'
        return before.is_dir() and any(before.iterdir())
    except OSError:
        return False

def edits_sent(sess, slots):
    try:
        sent = (source_snapshot(sess) / 'uploaded').stat().st_mtime_ns
    except OSError:
        return []
    out = []
    for s in slots:
        try:
            if s.get('modified') and (sess / 'mod' / (s['file'] + SAVED_EDITS[0])).stat().st_mtime_ns <= sent:
                out.append(s)
        except OSError:
            pass
    return out

def kept_send(wait=True):
    with LOCK:
        if not STATE.get('console') or STATE.get('localEdit'):
            return None
        active = STATE.get('session')
        host = STATE['console'].get('hostId')
        root = console_dir() / 'sessions'
    history = snapshot_history(cached=True, wait=wait)
    open_snap = source_snapshot(Path(active)).name if active else None
    value = scan_cached('keptSend', (host, str(root), open_snap), tuple(sorted(history)),
                        lambda: _kept_send_of(history, open_snap), wait=wait)
    return dict(value) if value else None

def _kept_send_of(history, open_snap):
    edited = fallback = None
    for name, path in sorted(history.items(), reverse=True):
        if name == open_snap or not has_story_saves(path):
            continue
        sent = (path / 'uploaded').exists()
        if fallback is None and not (path / 'cloud-restore').exists():
            fallback = {'id': name, 'date': name, 'edited': False, 'sent': sent}
        if sent:
            break
        copies = recovery_copies(path)
        if copies:
            edited = {'id': recovery_key(copies[0]), 'date': name, 'edited': True, 'sent': False}
            break
        if edited_copy(path):
            edited = {'id': name, 'date': name, 'edited': True, 'sent': False}
            break
    return edited or fallback

SAVED_EDITS = ('.edits.json', '.changes.json')
SAVED_EDIT_DATE = '.edited-at.txt'

def saved_edits(sess, name):
    def kept(suffix, kind):
        try:
            v = json.loads((sess / 'mod' / (name + suffix)).read_text('utf-8'))
        except (OSError, ValueError):
            return None
        return v if isinstance(v, kind) else None
    return kept(SAVED_EDITS[0], dict), kept(SAVED_EDITS[1], list) or []

def saved_edit_date(sess, name):
    try:
        return savetimes.checked((sess / 'mod' / (name + SAVED_EDIT_DATE)).read_text('utf-8').strip())
    except (OSError, UnicodeError):
        return None

def title_copy(lib, title):
    try:
        with closing(sqlite3.connect((Path(lib) / 'Transfer-Metadata' / 'metadata.db').resolve().as_uri() + '?mode=ro', uri=True)) as db:
            info = gtatitles.read(db)
            found = {t for _, _, t in gtatitles.save_entries(db, info['titles'])}
    except (sqlite3.Error, OSError, ValueError):
        return None
    return {'title': title, 'region': gtatitles.region_of(info['content'].get(title)), 'several': len(found | {title}) > 1}

def _session_download_entry(sess):
    lib = sess / 'lib'
    meta = lib / 'Transfer-Metadata' / 'metadata.db'
    if not meta.is_file():
        return None
    try:
        db = sqlite3.connect(meta.as_uri() + '?mode=ro', uri=True)
        try:
            rows = db.execute('SELECT id, path FROM dir_entry_info_tbl ORDER BY id').fetchall()
            names = {'%08x' % u: n or l or o for u, n, l, o in db.execute('SELECT user_id, user_name, login_id, online_id FROM user_info_tbl')}
            titles = gtatitles.read(db)['titles']
        finally:
            db.close()
    except sqlite3.Error:
        return None
    candidates = []
    for entry_id, path in rows:
        parts = path.strip('/').split('/')
        if len(parts) > 2 and parts[-1] in titles and (lib / 'Saves' / parts[2] / parts[-1]).is_dir():
            candidates.append((entry_id, parts[2], parts[-1]))
    selected = sess / 'download-entry.txt'
    if selected.is_file():
        try:
            picked = selected.read_text('utf-8').strip()
        except OSError:
            return None
        candidates = [c for c in candidates if str(c[0]) == picked]
    elif len(candidates) != 1:
        return None
    if not candidates:
        return None
    entry_id, owner, title = candidates[0]
    return entry_id, owner, title, names.get(owner.lower(), 'user')

def _pending_decrypt():
    with LOCK:
        console = dict(STATE['console']) if STATE.get('console') else None
        active = STATE.get('session')
        local_edit = bool(STATE.get('localEdit'))
    if not console or local_edit:
        return None
    sess_root = DATA / 'consoles' / console['hostId'] / 'sessions'
    if not sess_root.is_dir():
        return None
    active_snap = source_snapshot(Path(active)) if active else None
    sessions = sorted(p for p in sess_root.glob('*') if p.is_dir() and re.fullmatch(r'[0-9]{8}-[0-9]{6}', p.name))
    for sess in reversed(sessions):
        try:
            made = time.mktime(time.strptime(sess.name, '%Y%m%d-%H%M%S'))
        except ValueError:
            continue
        if time.time() - made > RESTORE_HOURS * 3600:
            break
        if time.time() < made:
            continue
        if not (sess / 'orig').is_dir():
            continue
        if (sess / 'cloud-restore').exists():
            continue
        if (sess / 'uploaded').exists() or (sess / 'reused-from.txt').exists():
            return None
        if active_snap and active_snap == sess:
            return None
        p = _decrypt_left(sess)
        if p is None:
            continue
        if not p['waiting']:
            return None
        return p
    return None

def _has_copy(sess, f):
    return (sess / 'dec' / f.name).is_dir() and not damaged(f.name, sess / 'dec' / f.name)

def _decrypt_left(sess):
    found = _session_download_entry(sess)
    if not found:
        return None
    entry_id, owner, title, uname = found
    save_dir = sess / 'lib' / 'Saves' / owner / title
    imgs = transfer_files(save_dir) if save_dir.is_dir() else []
    slot_imgs = [f for f in imgs if SLOT_RE.fullmatch(f.name)]
    if not slot_imgs:
        return None
    waiting = [f for f in slot_imgs if not _has_copy(sess, f)]
    return {'session': sess, 'date': sess.name, 'entryId': entry_id, 'owner': owner, 'userName': uname,
            'title': title, 'imgs': imgs, 'slotImgs': slot_imgs, 'decryptedCount': len(slot_imgs) - len(waiting),
            'waiting': waiting}

def pending_decrypt_public():
    p = _pending_decrypt()
    if not p:
        return None
    return {'date': p['date'], 'user': p['userName'], 'slotCount': len(p['slotImgs']), 'decryptedCount': p['decryptedCount']}

def page_order(names):
    return sorted(sorted(names, reverse=True), key=lambda n: n != savedit.AUTOSAVE_FILE)

def waiting_slot(name):
    return {'file': name, 'inner': inner_name(name), 'subtitle': '', 'revision': '', 'dir': None, 'account': None,
            'items': [], 'ledger': None, 'ammo': [], 'size': None,
            'sizeLimit': savedit.AUTOSAVE_MAX if name == savedit.AUTOSAVE_FILE else None, 'savedAt': None,
            'modified': False, 'changes': [], 'applied': None, 'draftKey': None, 'decrypt': 'waiting'}

def reuse_slot(sess, f, cache):
    dest = sess / 'dec' / f.name
    if dest.is_dir() and not damaged(f.name, dest) and empty_copy(f.name, dest):
        raise Unreadable(f.name, 'empty')
    if dest.is_dir() and not damaged(f.name, dest):
        try:
            return read_slot(f.name, dest)
        except Exception as exc:
            log('Reading the already-decrypted slot failed; retrying the downloaded image: %r' % exc)
    try:
        if slotreuse.cached_dec(cache, f, dest) and not damaged(f.name, dest):
            return read_slot(f.name, dest)
    except Exception as exc:
        log('Reading the cached slot failed; retrying the downloaded image: %r' % exc)
    return None

def decrypt_now(sess, f, cache, progress=True, report=None):
    dest = sess / 'dec' / f.name
    mark = extract_marker(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    mark.touch()
    try:
        if dest.exists():
            shutil.rmtree(dest)
        slot = load_slot(sess, f.name, f, progress=progress, report=report)
    except Unreadable:
        mark.unlink(missing_ok=True)
        raise
    except BaseException:
        if not dest.exists():
            mark.unlink(missing_ok=True)
        raise
    mark.unlink(missing_ok=True)
    try:
        slotreuse.remember_pair(cache, f, Path(slot['dir']), slot['account'])
    except Exception as exc:
        log('Could not cache the decrypted slot: %r' % exc)
    return slot

def prefetch_choice(slots):
    waiting = [s for s in slots if s.get('decrypt') == 'waiting']
    if not waiting:
        return None
    order = page_order([s['file'] for s in slots])
    first = next(s for s in slots if s['file'] == order[0])
    if first.get('decrypt') == 'waiting':
        return first['file']
    if sum(1 for s in slots if not s.get('decrypt')) > 1:
        return None
    ranked = sorted(waiting, key=lambda s: order.index(s['file']))
    return max(ranked, key=lambda s: s.get('savedAt') or '')['file']

def _left_out(f_name, u):
    if u.why == 'empty':
        log('%s: left out, the game hasn\'t saved anything in it yet' % f_name)
    else:
        log('%s: left out, it can\'t be read (%s)' % (f_name, u))

def _decrypt_first(sess, imgs, owner, title, cdir, want=None):
    reused = 0
    stage('decrypting')
    by_name = {f.name: f for f in imgs if SLOT_RE.fullmatch(f.name)}
    order = page_order(by_name)
    ready, skipped = {}, []
    backup_bad = False
    cache_of = {n: slotreuse.scope(cdir, owner, title, n) for n in order}
    for n in order:
        try:
            got = reuse_slot(sess, by_name[n], cache_of[n])
        except Unreadable as u:
            _left_out(n, u)
            skipped.append(skipped_slot(sess, n, u.why))
            continue
        if got is not None:
            ready[n] = got
            reused += 1
    left_out = {x['file'] for x in skipped}
    if want is not None and want not in ready and want not in left_out:
        tries = [want]
    else:
        tries = [] if ready or want is not None else order
    for n in tries:
        if n in left_out:
            continue
        try:
            ready[n] = decrypt_now(sess, by_name[n], cache_of[n])
            break
        except Unreadable as u:
            _left_out(n, u)
            skipped.append(skipped_slot(sess, n, u.why))
            left_out.add(n)
            backup_bad = backup_bad or u.backup
    if not ready or (want is not None and want not in ready):
        failed = [s for s in skipped if want is None or s['file'] == want]
        if failed:
            whys = {s['why'] for s in failed}
            bad = 'decrypt_bad_backup' if backup_bad else 'decrypt_bad'
            raise Fail(bad if 'damaged' in whys else 'decrypt_failed' if 'decrypt' in whys
                       else 'save_layout_changed' if 'layout' in whys else 'story_slots_empty',
                       ', '.join(s['file'] for s in failed))
        raise Fail('no_story_slot')
    return order, ready, skipped, reused

def _decrypt_download(sess, lib, entry_id, owner, uname, title, imgs, reuse_source=None, local_group=False):
    order, ready, skipped, reused = _decrypt_first(sess, imgs, owner, title, console_dir())
    left_out = {x['file'] for x in skipped}
    slots = list(ready.values()) + [waiting_slot(n) for n in order if n not in ready and n not in left_out]
    slots.sort(key=lambda s: s['file'])
    try:
        savetimes.fill_from_headers(slots + skipped, lib, entry_id)
    except Exception as exc:
        log('Could not read when the saves were written: %r' % exc)
    waiting = len(slots) - len(ready)
    if waiting:
        log('%d of %d saves decrypted; the others are decrypted when you open them' % (len(ready), len(slots)))
    slots, skipped, removed = split_removed(sess, slots, skipped)
    with LOCK:
        STATE['reuseSummary'] = {'decrypted': reused, 'total': len(slots) + len(skipped),
                                 'sourceDate': reuse_source, 'localGroup': bool(local_group)}
        STATE.update(selectionId=secrets.token_hex(12), session=str(sess), user={'id': owner, 'name': uname}, entryId=entry_id, title=title, slots=slots, skipped=skipped,
                     users=ps5_users(lib), readyToUpload=bool(removed), fileCount=len(imgs), titleCopy=title_copy(lib, title),
                     removedSaves=removed)
    remember_recovery(None)
    stage('ready')
    nxt = prefetch_choice(slots)
    if nxt:
        request_decrypt(nxt, prefetch=True)

DECRYPT_AT_ONCE = 2
DECRYPTS = {'queue': [], 'workers': 0, 'running': [], 'moved': {}}
DECRYPT_STALE = 25 * 60

def decrypt_error(e, t0=None):
    info = {}
    if not isinstance(e, Fail) and os_fail(e) is not None:
        e = os_fail(e)
    elif not isinstance(e, (Fail, garlic.GarlicError, garlic.Cancelled)) and path_fail(e) is not None:
        e = path_fail(e)
    if isinstance(e, Fail):
        code, detail, info = e.code, e.detail, e.info
    elif isinstance(e, garlic.NotSignedIn):
        code, detail = 'not_signed_in', ''
    elif isinstance(e, garlic.Cancelled):
        code, detail = 'cancelled', ''
    elif isinstance(e, garlic.GarlicRefused):
        code, detail = GARLIC_REFUSED.get(e.reason, 'internal'), str(e)
    elif isinstance(e, garlic.ResultPending):
        code, detail = 'garlic_result_pending', str(e)
    elif isinstance(e, garlic.FrontDown):
        code, detail = 'backup_unreachable', str(e)
    elif isinstance(e, garlic.QueueWaitOver):
        code, detail = 'garlic_queue_cap', str(e)
    elif isinstance(e, (garlic.Unavailable, garlic.JobTimedOut)):
        code, detail = 'garlic_unavailable', str(e)
    elif isinstance(e, garlic.Redirected):
        code, detail = 'garlic_redirected', str(e)
    elif isinstance(e, garlic.NetworkError):
        code, detail = 'tls_revocation_check' if garlic.revocation_error(e) else 'garlic_unreachable', str(e)
    elif isinstance(e, garlic.JobFailed):
        code, detail = job_failed_code(e) or 'internal', str(e)
    else:
        code, detail = 'internal', repr(e)
    if t0 is not None and code not in CLOCK_KEEPS and garlic.clock_refused_since(t0) is not None:
        code, detail = 'backup_clock', str(garlic.clock_refused_since(t0))
    out = {'code': code, 'detail': scrub(str(detail))[:300]}
    if code in KEPT_CODES and kept_info(e):
        out['kept'] = True
    if code == 'disk_full':
        out.update({k: info[k] for k in ('free', 'need') if k in info})
    if code == 'data_path_missing':
        out.update({k: info[k] for k in PATH_INFO if k in info})
    if code in LIMIT_CODES and G.limited():
        out['until'] = round(time.time() + G.limit_left())
    return out

def _moved_to(session):
    seen = set()
    while session in DECRYPTS['moved'] and session not in seen:
        seen.add(session)
        session = DECRYPTS['moved'][session]
    return session

def _item_slot(item):
    if not STATE.get('session') or STATE.get('localEdit') or _moved_to(item['session']) != STATE['session']:
        return None
    slot = any_slot(item['file'])
    return slot if slot is not None and slot.get('decryptRun') == item['id'] else None

def _decrypt_live(slot):
    run = slot.get('decryptRun')
    return any(it['id'] == run and _moved_to(it['session']) == STATE.get('session')
               for it in DECRYPTS['queue'] + DECRYPTS['running'])

def decrypt_stale(slot):
    if slot.get('decrypt') not in ('queued', 'running'):
        return False
    return not _decrypt_live(slot) or time.monotonic() - slot.get('decryptSince', time.monotonic()) > DECRYPT_STALE

def decrypt_note(info, news):
    if 'try' in news:
        info.update(attempt=news['try'], tries=news.get('tries'), stage=None, position=None, pool=False,
                    garlic=False if news['try'] == 1 else info.get('garlic', False), said=False)
        return
    if news.get('stage') == 'opening':
        info.update(stage='opening', position=None)
        return
    service, status = news.get('service') or 'garlic', news.get('status')
    if service in ('both', 'bothWorker') or (service == 'garlic' and info.get('said')):
        info['garlic'] = True
    info['said'] = True
    if service == 'garlic' and status is None:
        stage = info.get('stage') if info.get('stage') in ('sending', 'queue', 'limited', 'working') else 'sending'
    elif service == 'garlic':
        stage = ('sending' if status == 'sending' else 'limited' if status == 'limited'
                 else 'queue' if status in ('queued', 'pending') else 'working')
    elif service == 'backup':
        stage = 'fallback' if info.get('garlic') else 'backup'
    else:
        stage = service if service in ('both', 'worker', 'bothWorker') else 'working'
    if news.get('back') and service in ('garlic', 'both'):
        stage = {'priority': 'backPrio', 'workers': 'backWorkers'}.get(news.get('backWhy'), 'back')
    wait = news.get('wait') if isinstance(news.get('wait'), dict) else None
    if wait is not None and wait.get('why') in ('closed', 'limited'):
        stage = 'waitClosed' if wait['why'] == 'closed' else 'waitLimited'
    pos = info.get('position') if service == 'garlic' and status is None else news.get('position')
    svcs = wait.get('services') if wait is not None else None
    info.update(stage=stage, position=pos if stage == 'queue' and isinstance(pos, int) and pos > 0 else None,
                pool=bool(news.get('by')) and 'pool' in str(news.get('by')),
                waiting=wait.get('waiting') if wait is not None and isinstance(wait.get('waiting'), int) else None,
                services=[str(s) for s in svcs if s] if isinstance(svcs, (list, tuple)) and len(svcs) > 1 else None)

def decrypt_info(slot, now=None):
    state = slot.get('decrypt')
    if state not in ('queued', 'running'):
        return None
    info = slot.get('decryptInfo') or {}
    now = time.monotonic() if now is None else now
    asked = slot.get('decryptAsked')
    if state == 'queued':
        hold = JOB.get('kind') == 'recover' and JOB.get('status') == 'running'
        stage, pos, pool = ('hold' if hold else 'turn'), None, False
    else:
        stage, pos, pool = info.get('stage'), info.get('position'), bool(info.get('pool'))
    return {'stage': stage, 'position': pos, 'pool': pool, 'try': info.get('attempt') or 1,
            'tries': info.get('tries') or DECRYPT_TRIES, 'garlic': bool(info.get('garlic')),
            'waited': max(0, int(now - asked)) if asked is not None else None,
            **({'waiting': info.get('waiting')} if state == 'running' and stage in ('waitClosed', 'waitLimited') else {}),
            **({'services': info.get('services')} if state == 'running' and stage in ('waitClosed', 'waitLimited')
               and info.get('services') else {})}

def _decrypt_done(slot):
    slot.pop('decryptInfo', None)
    slot.pop('decryptAsked', None)

def _queue_decrypt(slot, prefetch, front=None):
    user = STATE.get('user') or {}
    item = {'id': secrets.token_hex(8), 'session': STATE['session'], 'file': slot['file'], 'owner': user.get('id'),
            'title': STATE.get('title'), 'console': str(console_dir()), 'entry': STATE.get('entryId'), 'prefetch': prefetch}
    if slot.get('decrypt') not in ('queued', 'running') or 'decryptAsked' not in slot:
        slot['decryptAsked'] = time.monotonic()
    slot.update(decrypt='queued', decryptRun=item['id'], decryptSince=time.monotonic(), decryptInfo={})
    slot.pop('decryptError', None)
    if prefetch and not front:
        DECRYPTS['queue'].append(item)
    else:
        DECRYPTS['queue'].insert(0, item)
    return item

def request_decrypt(name, prefetch=False, retry=False):
    with LOCK:
        slot = any_slot(name) if STATE.get('session') and not STATE.get('localEdit') else None
        state = slot.get('decrypt') if slot else None
        extra = False
        if state in ('queued', 'running') and _decrypt_live(slot):
            if not (retry and decrypt_stale(slot)):
                if state == 'queued' and not prefetch:
                    q = DECRYPTS['queue']
                    i = next((k for k, it in enumerate(q) if it['id'] == slot.get('decryptRun')), None)
                    if i:
                        q.insert(0, q.pop(i))
                return True
            extra = True
        elif state not in ('waiting', 'failed', 'queued', 'running'):
            return False
        _queue_decrypt(slot, prefetch, front=extra)
        start = extra or DECRYPTS['workers'] < DECRYPT_AT_ONCE
        if start:
            DECRYPTS['workers'] += 1
    if start:
        threading.Thread(target=_decrypt_worker, daemon=True).start()
    return True

def requeue_lost_decrypts():
    with LOCK:
        if not STATE.get('session') or STATE.get('localEdit'):
            return
        lost = [s['file'] for s in STATE.get('slots') or []
                if s.get('decrypt') in ('queued', 'running') and not _decrypt_live(s)]
    for name in lost:
        log('%s: shown as being decrypted with nothing at work for it; asking for it again' % name)
        request_decrypt(name)

def decrypts_idle(timeout=None):
    end = None if timeout is None else time.monotonic() + timeout
    while True:
        with LOCK:
            if not DECRYPTS['workers'] and not DECRYPTS['queue']:
                return True
        if end is not None and time.monotonic() >= end:
            return False
        time.sleep(0.02)

def _decrypt_worker():
    with AWAKE.keep():
        _decrypt_worker_loop()

def _decrypt_worker_loop():
    while True:
        with LOCK:
            if not DECRYPTS['queue']:
                DECRYPTS['workers'] -= 1
                return
            hold = JOB.get('kind') == 'recover' and JOB.get('status') == 'running'
            if not hold:
                item = DECRYPTS['queue'].pop(0)
                slot = _item_slot(item)
                if not slot or slot.get('decrypt') != 'queued':
                    continue
                item['session'] = STATE['session']
                slot.update(decrypt='running', decryptSince=time.monotonic())
                DECRYPTS['running'].append(item)
                if JOB['status'] != 'running':
                    CANCEL.clear()
        if hold:
            time.sleep(0.1)
            continue
        try:
            _decrypt_item(item)
        except Exception as e:
            with LOCK:
                slot = _item_slot(item)
                if slot is not None and slot.get('decrypt') == 'running':
                    slot.update(decrypt='failed', decryptError=decrypt_error(e))
                    _decrypt_done(slot)
        finally:
            with LOCK:
                DECRYPTS['running'] = [it for it in DECRYPTS['running'] if it is not item]

def _decrypt_item(item):
    sess, name = Path(item['session']), item['file']
    f = sess / 'lib' / 'Saves' / str(item['owner']) / str(item['title']) / name
    log('Decrypting %s (%s)' % (name, 'likely to be opened next' if item['prefetch'] else 'opened on the page'))
    t0 = time.monotonic()
    got = why = error = None

    def report(news):
        with LOCK:
            slot = _item_slot(item)
            if slot is not None and slot.get('decrypt') == 'running':
                decrypt_note(slot.setdefault('decryptInfo', {}), news)
    try:
        cache = slotreuse.scope(Path(item['console']), item['owner'], item['title'], name)
        if item.get('copyFrom'):
            take_decrypted(Path(item['copyFrom']), sess / 'dec' / name)
        got = reuse_slot(sess, f, cache)
        if got is None:
            got = decrypt_now(sess, f, cache, progress=False, report=report)
    except Unreadable as u:
        _left_out(name, u)
        why = u.why
    except Exception as e:
        error = decrypt_error(e, t0)
        if error['code'] == 'internal':
            log_traceback(e)
        log('Decrypting %s failed: %s %s' % (name, error['code'], error['detail']))
    with LOCK:
        slot = _item_slot(item)
        if not slot or slot.get('decrypt') != 'running':
            return
        if STATE['session'] != item['session'] and why is None:
            again = _queue_decrypt(slot, item['prefetch'])
            if got is not None:
                again['copyFrom'] = str(sess / 'dec' / name)
            log('%s: a recovery was made meanwhile; doing it again for the recovery copy' % name)
            return
        if got is not None:
            if got.get('savedAt') is None:
                got['savedAt'] = slot.get('savedAt')
            STATE['slots'] = [got if s is slot else s for s in STATE['slots']]
        elif why is not None:
            left = skipped_slot(sess, name, why)
            if left.get('savedAt') is None:
                left['savedAt'] = slot.get('savedAt')
            STATE['slots'] = [s for s in STATE['slots'] if s is not slot]
            STATE['skipped'] = sorted((STATE.get('skipped') or []) + [left], key=lambda x: x['file'])
        else:
            slot.update(decrypt='failed', decryptError=error)
            _decrypt_done(slot)
    if got is not None:
        log('%s is decrypted' % name)

def take_decrypted(src, dest):
    try:
        if dest.exists() or not src.is_dir() or damaged(dest.name, src):
            return
        dest.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=dest.parent, prefix='.take-') as tmp:
            staged = Path(tmp) / 'dec'
            shutil.copytree(src, staged)
            staged.rename(dest)
    except (OSError, shutil.Error) as e:
        log('Could not take the decrypted copy over: %s' % e)

def kept_decrypt_target(backup, name=None):
    if not isinstance(backup, str) or not re.fullmatch(r'[0-9a-fA-F]{12}/[0-9]{8}-[0-9]{6}', backup):
        raise Fail('bad_slot')
    sess = offline_backups().get(backup)
    with LOCK:
        active = STATE.get('session') if not STATE.get('localEdit') else None
    if sess is None or (active and source_snapshot(Path(active)) == sess):
        raise Fail('bad_slot')
    p = _decrypt_left(sess)
    if p is None:
        raise Fail('no_pending_download')
    want = None
    if name is not None:
        if not isinstance(name, str) or not re.fullmatch(r'SARC[0-9]{4}|memory\.dat', name):
            raise Fail('bad_slot')
        want = next((f for f in p['slotImgs'] if inner_name(f.name) == name), None)
        if want is None:
            raise Fail('bad_slot')
        if want not in p['waiting']:
            raise Fail('no_pending_download')
    elif not p['waiting']:
        raise Fail('no_pending_download')
    return dict(p, console=sess.parent.parent, want=want)

def job_retry_decrypt(backup=None, name=None):
    if not backend_reachable():
        raise Fail(unreachable_code())
    p = _pending_decrypt() if backup is None else kept_decrypt_target(backup, name)
    if not p:
        raise Fail('no_pending_download')
    sess, lib, imgs = p['session'], p['session'] / 'lib', p['imgs']
    need_room('decrypting the download')
    log('Retrying decryption of the downloaded save')
    orig = sess / 'orig'
    orig.mkdir(exist_ok=True)
    for f in imgs:
        dst = orig / f.name
        if not dst.is_file():
            copy_whole(f, dst)
    if not (orig / 'hashes.json').is_file():
        write_whole(orig / 'hashes.json', json.dumps({f.name: backup_digest(orig / f.name) for f in imgs}))
    if not (orig / 'sizes.json').is_file():
        write_whole(orig / 'sizes.json', json.dumps({f.name: f.stat().st_size for f in imgs}))
    if not (sess / 'download-entry.txt').is_file():
        (sess / 'download-entry.txt').write_text(str(p['entryId']), 'utf-8')
    if backup is None:
        _decrypt_download(sess, lib, p['entryId'], p['owner'], p['userName'], p['title'], imgs)
        return
    want = p['want'].name if p['want'] is not None else None
    _, ready, _, _ = _decrypt_first(sess, imgs, p['owner'], p['title'], p['console'], want=want)
    log('%s decrypted; its saves open from the list on this computer' % ', '.join(sorted(ready)))
    stage('decrypted')

def split_removed(sess, slots, skipped):
    recs = {r['file']: r for r in removedsaves.records(sess)}
    if not recs:
        return slots, skipped, []
    removed = []
    for kind, rows in (('slot', slots), ('skip', skipped)):
        for x in rows:
            if x.get('file') in recs:
                removed.append({'file': x['file'], 'removedAt': recs[x['file']].get('removedAt'), kind: x})
    out = {r['file'] for r in removed}
    removed.sort(key=lambda r: r['file'])
    return [x for x in slots if x.get('file') not in out], [x for x in skipped if x.get('file') not in out], removed

def removed_public(removed):
    out = []
    for r in removed or []:
        x = r.get('slot') or r.get('skip') or {}
        out.append({'file': r['file'], 'inner': x.get('inner') or inner_name(r['file']), 'subtitle': x.get('subtitle') or '',
                    'savedAt': x.get('savedAt'), 'removedAt': r.get('removedAt'), 'skipped': 'skip' in r})
    return out

def _removal_open(selection_id):
    if JOB['status'] == 'running':
        raise Fail('busy')
    if not STATE.get('session') or STATE.get('localEdit') or not STATE.get('user'):
        raise Fail('no_session')
    if selection_id != STATE.get('selectionId'):
        raise Fail('selection_changed')
    return Path(STATE['session'])

def remove_save(name, selection_id):
    with LOCK:
        sess = _removal_open(selection_id)
        story = [x['file'] for x in STATE['slots']] + [x['file'] for x in STATE.get('skipped') or []]
        entry = any_slot(name) if isinstance(name, str) else None
        kind = 'slot' if entry else 'skip'
        entry = entry or next((x for x in STATE.get('skipped') or [] if x.get('file') == name), None)
        try:
            rec = removedsaves.remove(sess, name, story if entry else [],
                                      {'inner': (entry or {}).get('inner'), 'title': (entry or {}).get('subtitle'),
                                       'savedAt': (entry or {}).get('savedAt')})
        except removedsaves.Refused as e:
            raise Fail(e.code, e.detail)
        if kind == 'slot':
            STATE['slots'] = [x for x in STATE['slots'] if x is not entry]
            if entry.get('decrypt'):
                entry = dict(waiting_slot(name), savedAt=entry.get('savedAt'))
        else:
            STATE['skipped'] = [x for x in STATE['skipped'] if x is not entry]
        STATE['removedSaves'] = sorted((STATE.get('removedSaves') or []) + [{'file': name, 'removedAt': rec['removedAt'],
                                                                              kind: entry}], key=lambda r: r['file'])
        STATE['readyToUpload'] = True
        CACHE.clear()
    log('%s taken out of the send-back of this download (kept on this computer; Put it back undoes it).' % name)

def put_back_save(name, selection_id):
    with LOCK:
        sess = _removal_open(selection_id)
        r = next((x for x in STATE.get('removedSaves') or [] if x['file'] == name), None) if isinstance(name, str) else None
        if r is None:
            raise Fail('bad_slot')
        try:
            removedsaves.put_back(sess, name)
        except removedsaves.Refused as e:
            raise Fail(e.code, e.detail)
        STATE['removedSaves'] = [x for x in STATE['removedSaves'] if x is not r]
        if r.get('slot'):
            STATE['slots'] = sorted(STATE['slots'] + [r['slot']], key=lambda x: x['file'])
        elif r.get('skip'):
            STATE['skipped'] = sorted((STATE.get('skipped') or []) + [r['skip']], key=lambda x: x['file'])
        CACHE.clear()
        try:
            os.utime(sess / 'mod' / (name + SAVED_EDITS[0]))
        except OSError:
            pass
    log('%s put back in the send-back of this download.' % name)

def send_assets(sess, lib, entry_id, up):
    out = removedsaves.names(sess)
    if not out:
        return lib
    try:
        assets, left = removedsaves.send_library(lib, entry_id, out, Path(up) / 'send-lib')
    except removedsaves.Refused as e:
        raise Fail(e.code, e.detail)
    if left:
        log('Left out of this send-back, as you chose: %s. The PS5 gets the other saves; delete the GTA VI save on the '
            'PS5 first, as always, so the save left out isn\'t kept there.' % ', '.join(left))
    return assets

def restore_session(selected_session=None):
    sessions = sorted(p for p in (console_dir() / 'sessions').glob('*') if re.fullmatch(r'[0-9]{8}-[0-9]{6}', p.name))
    recovery = None
    automatic = not selected_session
    if selected_session and '/' in selected_session:
        recovery = resolve_recovery(selected_session, history_entry(selected_session))
        if not recovery:
            return
        selected_session = source_snapshot(recovery).name
    elif not selected_session:
        key = active_recovery()
        recovery = resolve_recovery(key, history_entry(key))
        if recovery and not restorable(recovery_made(recovery), source_snapshot(recovery)):
            recovery = None
        if recovery:
            selected_session = source_snapshot(recovery).name
    if selected_session:
        sessions = [s for s in sessions if s.name == selected_session]
    if automatic and not recovery:
        sessions = [p for p in sessions if not (p / 'cloud-restore').exists()]
    sess = next((p for p in reversed(sessions)
                 if (kept_download(p) and has_story_saves(p) if automatic else p.is_dir())), None)
    if sess is None:
        return
    try:
        made = time.mktime(time.strptime(sess.name, '%Y%m%d-%H%M%S'))
    except ValueError:
        return
    if automatic and not recovery and not restorable(made, sess):
        return
    if recovery:
        sess = recovery
    lib = sess / 'lib'
    db = sqlite3.connect((lib / 'Transfer-Metadata' / 'metadata.db').as_uri() + '?mode=ro', uri=True)
    try:
        rows = db.execute('SELECT id, path FROM dir_entry_info_tbl ORDER BY id').fetchall()
        names = {'%08x' % u: n or l or o for u, n, l, o in db.execute('SELECT user_id, user_name, login_id, online_id FROM user_info_tbl')}
        titles = gtatitles.read(db)['titles']
    finally:
        db.close()
    candidates = []
    for entry_id, path in rows:
        parts = path.strip('/').split('/')
        if len(parts) > 2 and parts[-1] in titles and (lib / 'Saves' / parts[2] / parts[-1]).is_dir():
            candidates.append((entry_id, parts[2], parts[-1]))
    selected = sess / 'download-entry.txt'
    if selected.is_file():
        picked = selected.read_text('utf-8').strip()
        candidates = [c for c in candidates if str(c[0]) == picked]
    elif len(candidates) > 1:
        return
    if not candidates:
        return
    entry_id, owner, title = candidates[0]
    slots, skipped = [], []
    for f in sorted((lib / 'Saves' / owner / title).glob('sdimg_*')):
        top = sess / 'dec' / f.name
        if SLOT_RE.fullmatch(f.name) and (not top.is_dir() or extracting(top)):
            slots.append(waiting_slot(f.name))
            continue
        if SLOT_RE.fullmatch(f.name) and top.is_dir():
            why = 'damaged' if damaged(f.name, top) else 'empty' if empty_copy(f.name, top) else None
            if not why:
                try:
                    s = read_slot(f.name, top)
                except Exception:
                    why = 'layout'
            if why:
                skipped.append(skipped_slot(sess, f.name, why))
                continue
            orig = sess / 'orig' / f.name
            pending = encrypt_pending_path(sess, f.name).is_file()
            s['modified'] = pending or orig.is_file() and orig.read_bytes() != f.read_bytes()
            s['recovered'] = (sess / 'before-recovery' / f.name).is_file()
            s['modified'] |= s['recovered']
            if s['modified']:
                made_from = sess / 'mod' / f.name
                s['cloudRisk'] = False if pending else cloud_risk(f, made_from if made_from.is_dir() else top)
            if s['modified']:
                s['applied'], s['changes'] = saved_edits(sess, f.name)
                s['editedAt'] = saved_edit_date(sess, f.name)
            slots.append(s)
    if not slots and not skipped and not automatic:
        raise Fail('no_story_slot')
    if automatic and not any(not s.get('decrypt') for s in slots):
        return
    try:
        savetimes.fill_from_headers(slots + skipped, lib, entry_id)
    except Exception as exc:
        log('Could not read when the saves were written: %r' % exc)
    slots, skipped, removed = split_removed(sess, slots, skipped)
    with LOCK:
        STATE.update(selectionId=secrets.token_hex(12), session=str(sess), user={'id': owner, 'name': names.get(owner.lower(), 'user')}, entryId=entry_id, title=title,
                     slots=slots, skipped=skipped, users=ps5_users(lib),
                     readyToUpload=any(s['modified'] for s in slots) or bool(removed),
                     fileCount=len(list((lib / 'Saves' / owner / title).glob('sdimg_*'))), reuseSummary=None,
                     titleCopy=title_copy(lib, title), removedSaves=removed)
    if selected_session:
        remember_recovery(recovery)
    log('restored session ' + sess.name)
    return True

KEY_WAIT = 30
KEY_RETRY_WAIT = 5
KEY_HOLD = 120
SEND_KEY_HOLD = 240
QUEUE_RETRY_WAITS = (5, 15, 30, 60)

def key_wait():
    if not G.holds():
        return KEY_WAIT
    with LOCK:
        send = JOB.get('kind') == 'upload' and JOB.get('status') == 'running'
    return max(KEY_WAIT, min(SEND_KEY_HOLD if send else KEY_HOLD, G.hold_limit()))

def oracle_env():
    return {'DT_ORACLE_WAIT': str(int(key_wait()))} if G.holds() else {}
KEY_LIMIT_WAIT, KEY_LIMIT_MAX = garlic.RATE_WINDOW, 75
KEY_REFUSED = {'key_disabled': 'key_disabled', 'rate_limited': 'key_rate_limited'}
LIMIT_CODES = ('key_rate_limited', 'garlic_rate_limited')

def download_try(opts):
    p = spawn(['dl_worker', json.dumps(opts)], env=oracle_env())
    r = {'entries': [], 'users': [], 'nosave': False, 'err': None, 'files': 0, 'chosen': None, 'stage': None}

    def at(s, **kw):
        r['stage'] = s; stage(s, **kw)
    at('connecting')
    for line in p.stdout:
        line = line.rstrip()
        if line.startswith('[file] saved'):
            r['files'] += 1
            with LOCK:
                JOB['progress'] = {'files': r['files']}
            log('saved file %d' % r['files']); continue
        try:
            ev = json.loads(line)
        except ValueError:
            if line and not line.startswith(('[ddp]', 'host-', 'device-', 'system-', '[file]')):
                log(line)
            continue
        t = ev.get('type')
        if t == 'powerRequired':
            at('need_power', needPower=True)
        elif t == 'status' and ev.get('step') == 3:
            at('reading_list', needPower=False)
        elif t == 'status' and ev.get('step') == 4:
            at('downloading', needPower=False)
        elif t == 'entries':
            r['entries'], r['users'] = ev['entries'], ev.get('users') or []
        elif t == 'accounts':
            CHOICE['owner'] = CHOICE['title'] = None; CHOICE['event'].clear()
            at('choose_account', accounts=ev.get('accounts') or [])
            while not CHOICE['event'].wait(0.5):
                if p.poll() is not None:
                    break
            if p.poll() is not None or not CHOICE['owner']:
                raise Fail('download_failed', 'cancelled while choosing the account')
            p.stdin.write(json.dumps({'owner': CHOICE['owner'], 'title': CHOICE['title']}) + '\n'); p.stdin.flush()
            at('downloading', accounts=None)
        elif t == 'reused':
            r.setdefault('reusedEntries', []).append(ev['entryId'])
            r.setdefault('reuseDates', {})[ev['entryId']] = ev.get('sourceDate')
        elif t == 'owner':
            r['chosen'], r['chosenTitle'] = ev.get('owner'), ev.get('title')
        elif t == 'nosave':
            r['nosave'] = True
        elif t == 'error':
            r['err'] = ev.get('message')
        elif t == 'log':
            msg = ev.get('message') or ''
            log('Encrypted channel: open' if msg.startswith('Encrypted channel:') else msg)
    p.wait()
    return r

def queue_retry(tries, held, code, refused, detail):
    if code == 'key_rate_limited' and refused is not None:
        wait = refused.limit_left(KEY_LIMIT_WAIT) or KEY_LIMIT_WAIT
    else:
        wait = QUEUE_RETRY_WAITS[min(tries, len(QUEUE_RETRY_WAITS)) - 1]
    limit = G.hold_limit()
    waited = time.monotonic() - held
    if waited + wait > limit:
        log('Stopped waiting in GarlicSaves\' queue after %d min (the queue-wait setting)' % max(1, round(waited / 60)))
        raise Fail('key_queue_cap', "%s; waited %d min in GarlicSaves' queue, the most Save Garage is set to wait"
                   % (detail, max(1, round(limit / 60))))
    log('GarlicSaves is very busy: still waiting in its queue (%d min %d s so far), trying again in %d s'
        % (waited // 60, waited % 60, math.ceil(wait)))
    with LOCK:
        JOB['queueWait'] = {'since': held, 'tries': tries}
    stage('key_queue_wait')
    return wait

def download_error(err, reached, late, refused=None, starved=False):
    if refused in KEY_REFUSED:
        return KEY_REFUSED[refused]
    m = err.lower()
    if 'rejected' in m:
        return 'console_rejected'
    if reached == 'need_power' and (m.startswith(('eoferror', 'connectionreseterror', 'connectionabortederror', 'brokenpipeerror'))
                                    or 'connection closed' in m):
        return 'power_closed'
    if 'timed out' not in m and 'timeout' not in m:
        return 'key_timeout' if starved and reached != 'need_power' else 'download_failed'
    if reached == 'need_power':
        return 'power_timeout'
    return 'key_timeout' if late else 'console_timeout'

def pause(seconds):
    end = time.monotonic() + seconds
    try:
        while True:
            left = end - time.monotonic()
            if left <= 0:
                return False
            with LOCK:
                JOB['wait'] = math.ceil(left)
            if CANCEL.wait(min(1.0, left)):
                return True
    finally:
        with LOCK:
            JOB['wait'] = None

def chosen_entry(entries, owner, title):
    if owner:
        found = [x for x in entries if x['owner'].lower() == owner.lower() and (not title or x['title'] == title)]
    else:
        found = list(entries)
    if len(found) != 1:
        raise Fail('download_failed', 'the chosen save is not in the download')
    return found[0]

def keep_originals(sess, imgs):
    part = sess / 'orig.part'
    if part.exists():
        shutil.rmtree(part)
    try:
        part.mkdir()
        for f in imgs:
            shutil.copyfile(f, part / f.name)
        (part / 'hashes.json').write_text(json.dumps({f.name: backup_digest(part / f.name) for f in imgs}), 'utf-8')
        (part / 'sizes.json').write_text(json.dumps({f.name: f.stat().st_size for f in imgs}), 'utf-8')
        part.rename(sess / 'orig')
    except BaseException:
        shutil.rmtree(part, ignore_errors=True)
        raise

def job_download(reuse=False):
    c = STATE['console']
    if not STATE['paired']:
        raise Fail('not_paired')
    if not backend_reachable():
        raise Fail(unreachable_code())
    need_room('a download')
    timestamp = time.time()
    while True:
        sess = (console_dir() / 'sessions') / time.strftime('%Y%m%d-%H%M%S', time.localtime(timestamp))
        try:
            sess.mkdir(parents=True)
            break
        except FileExistsError:
            timestamp += 1
    lib = sess / 'lib'
    lib.mkdir()
    keys = relay()
    line_reserve('download')
    opts = {'oracleHost': '127.0.0.1', 'oraclePort': keys.port, 'clientHost': c['host'], 'output': str(lib), 'interface': '',
            'hostId': c['hostId'], 'systemVersion': c['firmware'], 'hardware': 0, 'approvalPrefixPath': str(prefix_path()),
            'waitForSelection': True, 'reuseDownloads': reuse, 'titles': GTA_TITLES}
    tries = 0
    held = TURN.get('since') if TURN.get('p') is not None else None
    while True:
        first = tries == 0
        tries += 1
        t0 = time.monotonic()
        r = download_try(opts)
        if not r['err']:
            break
        coded = tool_os_fail(r['err'])
        if coded is not None:
            raise coded
        tried = keys.derivations.since(t0)
        late = [d for d in tried if d.late(key_wait())]
        for d in late:
            line = d.report_unanswered()
            if line:
                log(line)
        refused = why = None; detail = r['err']
        for d in tried:
            w = d.reason()
            if w in KEY_REFUSED:
                refused, why, detail = d, w, d.summary()
                break
        starved = [d for d in late if d.starved()]
        code = download_error(r['err'], r['stage'], late, why, bool(starved))
        if code == 'key_timeout' and starved and 'timed out' not in detail.lower() and 'timeout' not in detail.lower():
            detail = '%s; %s' % (starved[-1].summary(key_wait()), detail)
        early = r['stage'] == 'connecting' and not (r['files'] or r['entries'])
        again = first and early
        if G.holds() and early and code in ('key_timeout', 'key_rate_limited'):
            held = t0 if held is None else held
            wait = queue_retry(tries, held, code, refused, detail)
        elif again and code == 'key_timeout':
            log('The key service was slow, trying again')
            stage('key_retry')
            wait = KEY_RETRY_WAIT
        elif again and code == 'key_rate_limited' and (refused.limit_left(KEY_LIMIT_WAIT) or 0) <= KEY_LIMIT_MAX:
            left = refused.limit_left(KEY_LIMIT_WAIT)
            wait = min(KEY_LIMIT_WAIT if left is None else left, KEY_LIMIT_MAX)
            log('GarlicSaves is limiting this sign-in (its own per-sign-in limit), trying again in %d s' % math.ceil(wait))
            stage('key_rate_wait')
        else:
            if code == 'download_failed' and early and prefix_path().name in detail and _existing_prefix(c) is None:
                refresh_paired()
                if not STATE['paired']:
                    raise Fail('not_paired', 'the pairing with this PS5 is no longer on this computer')
            raise Fail(code, detail)
        if pause(wait):
            raise Fail('cancelled' if held is not None else code, detail)
    entries, users, chosen = r['entries'], r['users'], r['chosen']
    if r['nosave']:
        raise Fail('no_gta_save')
    if not entries:
        if CANCEL.is_set():
            raise Fail('cancelled')
        raise Fail('download_failed', 'the transfer ended before the PS5 sent its list of saves')
    e = chosen_entry(entries, chosen, r.get('chosenTitle')); owner = e['owner']
    uname = next((u['name'] for u in users if u['id'].lower() == owner.lower()), 'user')
    save_dir = lib / 'Saves' / owner / e['title']
    imgs = transfer_files(save_dir) if save_dir.is_dir() else []
    if not imgs:
        raise Fail('download_failed', 'no files')
    keep_originals(sess, imgs)
    (sess / 'download-entry.txt').write_text(str(e['id']), 'utf-8')
    try:
        if e['id'] not in r.get('reusedEntries', []):
            slotreuse.remember_download(sess, e['id'], owner, e['title'])
        else:
            (sess / 'reused-from.txt').write_text(r['reuseDates'][e['id']], 'utf-8')
    except (OSError, ValueError, KeyError, sqlite3.Error):
        log('This download has no reusable metadata snapshot.')
    _decrypt_download(sess, lib, e['id'], owner, uname, e['title'], imgs,
                      reuse_source=r.get('reuseDates', {}).get(e['id']),
                      local_group=e['id'] in r.get('reusedEntries', []))

def choose_account(owner, title=None):
    with LOCK:
        if JOB['status'] != 'running' or JOB['stage'] != 'choose_account':
            raise Fail('bad_request')
        if title is not None and not isinstance(title, str):
            raise Fail('bad_request')
        found = [a for a in JOB['accounts'] or [] if str(a.get('id')).lower() == str(owner or '').lower()
                 and (title is None or a.get('title') == title)]
        if len(found) != 1:
            raise Fail('bad_request')
        CHOICE['owner'], CHOICE['title'] = str(found[0]['id']), found[0].get('title')
    CHOICE['event'].set()

def patch_edits(body):
    if not isinstance(body, dict):
        raise ValueError('edits must be an object')
    edits = {'money': body.get('money', body.get('changes')) or [], 'ammo': body.get('ammo') or [], 'stats': body.get('stats') or []}
    if not all(isinstance(v, list) for v in edits.values()):
        raise ValueError('edits must be lists')
    if any(isinstance(c, dict) and not isinstance(c.get('stacks', False), bool) for c in edits['money']):
        raise ValueError('stacks must be true or false')
    if any(isinstance(c, dict) and not isinstance(c.get('repair', False), bool) for c in edits['money']):
        raise ValueError('repair must be true or false')
    if any(isinstance(c, dict) and c.get('tier') not in (None, *money.TIERS) for c in edits['money']):
        raise ValueError('tier must be one of ' + ', '.join(money.TIERS))
    if body.get('completion'):
        c = body['completion']
        if not isinstance(c, dict):
            raise ValueError('completion must be an object')
        edits['completion'] = {k: c[k] for k in savedit.COMPLETION_KEYS if c.get(k)}
    if body.get('guns'):
        if not isinstance(body['guns'], dict):
            raise ValueError('guns must be an object')
        edits['guns'] = body['guns']
    if body.get('items'):
        if not isinstance(body['items'], dict):
            raise ValueError('items must be an object')
        edits['items'] = body['items']
    if body.get('removeItems'):
        if not isinstance(body['removeItems'], dict):
            raise ValueError('removeItems must be an object')
        edits['removeItems'] = body['removeItems']
    if body.get('gunGear'):
        if not isinstance(body['gunGear'], dict):
            raise ValueError('gunGear must be an object')
        edits['gunGear'] = body['gunGear']
    if body.get('removeClothing'):
        if not isinstance(body['removeClothing'], dict):
            raise ValueError('removeClothing must be an object')
        edits['removeClothing'] = body['removeClothing']
    if body.get('slotsCleanup'):
        if not isinstance(body['slotsCleanup'], dict):
            raise ValueError('slotsCleanup must be an object')
        edits['slotsCleanup'] = body['slotsCleanup']
    if body.get('trunkOutfits'):
        if not isinstance(body['trunkOutfits'], dict):
            raise ValueError('trunkOutfits must be an object')
        edits['trunkOutfits'] = body['trunkOutfits']
    if body.get('fixVariants') is not None:
        if body['fixVariants'] is not True and body['fixVariants'] is not False:
            raise ValueError('fixVariants must be true or false')
        if body['fixVariants']:
            edits['fixVariants'] = True
    if body.get('buckMeEarly'):
        if not isinstance(body['buckMeEarly'], dict):
            raise ValueError('buckMeEarly must be an object')
        edits['buckMeEarly'] = body['buckMeEarly']
    if body.get('giveTools'):
        if not isinstance(body['giveTools'], dict):
            raise ValueError('giveTools must be an object')
        edits['giveTools'] = body['giveTools']
    if body.get('consumables'):
        if not isinstance(body['consumables'], dict):
            raise ValueError('consumables must be an object')
        edits['consumables'] = body['consumables']
    if body.get('missingAmmo'):
        if not isinstance(body['missingAmmo'], dict):
            raise ValueError('missingAmmo must be an object')
        edits['missingAmmo'] = body['missingAmmo']
    if body.get('outfits'):
        if not isinstance(body['outfits'], dict):
            raise ValueError('outfits must be an object')
        edits['outfits'] = body['outfits']
    if body.get('outfitEditor'):
        if not isinstance(body['outfitEditor'], dict):
            raise ValueError('outfitEditor must be an object')
        edits['outfitEditor'] = {**body['outfitEditor'], 'xbox': not is_ps5_session()}
    if body.get('equip'):
        if not isinstance(body['equip'], dict):
            raise ValueError('equip must be an object')
        edits['equip'] = body['equip']
    if body.get('fixInventory'):
        if not isinstance(body['fixInventory'], dict):
            raise ValueError('fixInventory must be an object')
        edits['fixInventory'] = body['fixInventory']
    if body.get('storyHair'):
        if not isinstance(body['storyHair'], dict):
            raise ValueError('storyHair must be an object')
        edits['storyHair'] = body['storyHair']
    if body.get('tattoos'):
        if not isinstance(body['tattoos'], dict):
            raise ValueError('tattoos must be an object')
        edits['tattoos'] = body['tattoos']
    if body.get('barber'):
        if not isinstance(body['barber'], dict):
            raise ValueError('barber must be an object')
        edits['barber'] = body['barber']
    if body.get('charLooks'):
        if not isinstance(body['charLooks'], dict):
            raise ValueError('charLooks must be an object')
        edits['charLooks'] = body['charLooks']
    if body.get('lookPiercings'):
        if not isinstance(body['lookPiercings'], dict):
            raise ValueError('lookPiercings must be an object')
        edits['lookPiercings'] = body['lookPiercings']
    if body.get('npcDress'):
        if not isinstance(body['npcDress'], dict):
            raise ValueError('npcDress must be an object')
        edits['npcDress'] = {**body['npcDress'], 'xbox': not is_ps5_session()}
    if body.get('npcWear'):
        if not isinstance(body['npcWear'], dict):
            raise ValueError('npcWear must be an object')
        edits['npcWear'] = body['npcWear']
    if body.get('wearOutfit'):
        if not isinstance(body['wearOutfit'], dict):
            raise ValueError('wearOutfit must be an object')
        edits['wearOutfit'] = {**body['wearOutfit'], 'xbox': not is_ps5_session()}
    if body.get('outfitDraw'):
        ask = body['outfitDraw']
        if not isinstance(ask, dict) or set(ask) != {'characters'} or not isinstance(ask['characters'], list) \
                or not ask['characters'] or any(w not in ('lucia', 'jason') for w in ask['characters']):
            raise ValueError('outfitDraw must name the characters')
        edits['outfitDraw'] = ask
    if body.get('eyeColour'):
        if not isinstance(body['eyeColour'], dict):
            raise ValueError('eyeColour must be an object')
        edits['eyeColour'] = body['eyeColour']
    if body.get('fursuit'):
        if not isinstance(body['fursuit'], dict):
            raise ValueError('fursuit must be an object')
        edits['fursuit'] = body['fursuit']
    if body.get('nails'):
        if not isinstance(body['nails'], dict):
            raise ValueError('nails must be an object')
        edits['nails'] = body['nails']
    if body.get('mmChar'):
        if not isinstance(body['mmChar'], dict):
            raise ValueError('mmChar must be an object')
        edits['mmChar'] = body['mmChar']
    if body.get('extrasGameSlots'):
        if not isinstance(body['extrasGameSlots'], dict):
            raise ValueError('extrasGameSlots must be an object')
        edits['extrasGameSlots'] = body['extrasGameSlots']
    if body.get('extras'):
        if not isinstance(body['extras'], dict):
            raise ValueError('extras must be an object')
        edits['extras'] = body['extras']
    if body.get('garage'):
        if not isinstance(body['garage'], dict):
            raise ValueError('garage must be an object')
        edits['garage'] = body['garage']
    if body.get('restoreSafehouse'):
        if not isinstance(body['restoreSafehouse'], dict):
            raise ValueError('restoreSafehouse must be an object')
        edits['restoreSafehouse'] = body['restoreSafehouse']
    if body.get('raw'):
        if not isinstance(body['raw'], list):
            raise ValueError('raw must be a list')
        edits['raw'] = body['raw']
    if body.get('world'):
        if not isinstance(body['world'], dict):
            raise ValueError('world must be an object')
        edits['world'] = {k: body['world'][k] for k in WORLD_KEYS if body['world'].get(k) is not None}
    return edits

ENCRYPT_AT_ONCE = 2

def job_patch_many(items):
    if len(items) == 1:
        return _patch_one_of_many(items)
    done, local, too_big, failure = [], False, None, None

    def where(e, n, slot_file):
        return Fail(e.code, (e.detail + ' ' if e.detail else '') + '(save %d of %d: %s)' % (n, len(items), slot_file),
                    e.part, e.field, slot_file, e.info)
    for n, (slot_file, edits) in enumerate(items, 1):
        stage('patching', slotFile=slot_file, slotIndex=n, slotCount=len(items))
        try:
            ready = patch_prepare(slot_file, edits)
            if ready is None:
                local = True
            else:
                patch_finish(ready)
        except Fail as e:
            if e.code == 'no_change':
                continue
            f = where(e, n, slot_file)
            if e.code == 'save_autosave_too_big':
                log('The Autosave would get too big, so its edits were not saved; the other saves go on.')
                too_big = f
                continue
            failure = f
            break
        done.append(slot_file)
    if local:
        xbox_sync()
    if failure is not None:
        raise failure
    if too_big and not done:
        stage('patching', slotFile=None, slotIndex=None)
        raise too_big
    if not done:
        raise Fail('no_change')
    if too_big:
        skipped = {'file': too_big.slot, 'code': too_big.code, 'detail': scrub(too_big.detail)[:300],
                   'size': too_big.info.get('size'), 'limit': too_big.info.get('limit', savedit.AUTOSAVE_MAX),
                   'before': too_big.info.get('before')}
        for f in done:
            log('Saved: %s' % f)
        log('Not saved: %s, %s (%s); its edits stay unsaved on the page, and it is sent without them'
            % (too_big.slot, too_big.code, too_big.detail))
        with LOCK:
            JOB.update(skipped=[skipped], saved=list(done))
    stage('ready_to_upload', slotFile=None, slotIndex=None, slotCount=None)

def _patch_one_of_many(items):
    (slot_file, edits), = items
    stage('patching', slotFile=slot_file, slotIndex=1, slotCount=1)
    try:
        ready = patch_prepare(slot_file, edits)
    except Fail as e:
        if e.code == 'no_change':
            raise Fail('no_change')
        raise Fail(e.code, (e.detail + ' ' if e.detail else '') + '(save 1 of 1: %s)' % slot_file, e.part, e.field, slot_file, e.info)
    if ready is None:
        xbox_sync()
    else:
        try:
            patch_finish(ready)
        except Fail as e:
            raise Fail(e.code, (e.detail + ' ' if e.detail else '') + '(save 1 of 1: %s)' % slot_file, e.part, e.field, slot_file, e.info)
    stage('ready_to_upload', slotFile=None, slotIndex=None, slotCount=None)

def job_patch(slot_file, edits):
    ready = patch_prepare(slot_file, edits)
    if ready is None:
        xbox_sync()
        return
    patch_finish(ready)
    stage('ready_to_upload')

def item_limit_groups(b, detail):
    m = re.match(r'(lucia|jason): ', detail or '')
    if not m:
        return detail
    try:
        import invslots
        groups = (invslots.status(b).get(m.group(1)) or {}).get('groups')
    except Exception:
        return detail
    if not groups:
        return detail
    return '%s; clothing %d, weapons %d' % (detail, groups.get('clothing', 0), groups.get('weapons', 0))

def _charlooks_custom_store():
    import charlooksadd
    with LOCK:
        if CHARLOOKS_CUSTOM['folder'] != DATA:
            CHARLOOKS_CUSTOM['folder'] = DATA
            CHARLOOKS_CUSTOM['items'] = charlooksadd.Kept(DATA).load()
        return CHARLOOKS_CUSTOM['items']

def charlooks_customs():
    return {tuple(k.split(':', 1)): p for k, p in _charlooks_custom_store().items()}

def _charlooks_custom_entry(p):
    import charlooks
    return {**charlooks._short(p), 'custom': True, 'who': p['who']}

def _charlooks_custom_list(store):
    out = {w: [] for w in ('lucia', 'jason')}
    for key, p in store.items():
        out[p['who']].append(_charlooks_custom_entry(p))
    return out

def patch_prepare(slot_file, edits):
    sess = Path(STATE['session'])
    slot = slot_by_file(slot_file)
    if not slot:
        raise Fail('bad_slot')
    if (edits.get('completion') or {}).get('sidemissions') and not is_ps5_session():
        raise Fail('save_ps5_only', 'recording optional tasks is offered on PS5 saves only')
    need_room('saving the edits', EDIT_MIN_FREE)
    stage('patching')
    src = Path(slot['dir']) / slot['inner']
    orig = src.read_bytes()
    try:
        import charlooks
        import lookwas
        with charlooks.session_scope(charlooks_customs()), lookwas.scope(looks_before(slot)):
            data, plog = savedit.apply(orig, edits)
    except money.SaveError as e:
        detail = str(getattr(e, 'detail', '') or '')
        if str(e) == 'item_limit':
            detail = item_limit_groups(orig, detail)
        raise Fail('save_' + str(e), detail, getattr(e, 'part', None), getattr(e, 'field', None))
    for x in plog:
        if x.get('skippedPicks'):
            log('Skipped: %s' % x['label'])
        if x.get('what') == 'charlooks' and x.get('note'):
            log_lines(str(x['note']))
    if not plog:
        raise Fail('no_change')
    if slot['file'] == savedit.AUTOSAVE_FILE and len(data) > savedit.AUTOSAVE_MAX:
        data = savedit.autosave_trim(data)
        if len(data) > savedit.AUTOSAVE_MAX:
            before = savedit.autosave_size(orig)
            raise Fail('save_autosave_too_big', '%d bytes, at most %d' % (len(data), savedit.AUTOSAVE_MAX)
                       + (' (already %d before the edits)' % before if before > savedit.AUTOSAVE_MAX else ''),
                       slot=slot['file'], info={'size': len(data), 'limit': savedit.AUTOSAVE_MAX, 'before': before})
        log('The Autosave is written %d bytes long: it ends where its data does, without the zero bytes kept from its '
            'original length.' % len(data))
    if STATE.get('localEdit'):
        folder = sess / 'edited'
        folder.mkdir(exist_ok=True)
        tmp = folder / 'pending.tmp'
        data = money.repad(data)
        try:
            tmp.write_bytes(data)
            os.replace(tmp, folder / slot['inner'])
        except BaseException:
            tmp.unlink(missing_ok=True)
            raise
        with LOCK:
            slot.update(modified=True, applied=edits, changes=summarize(plog))
            enc_refresh()
        stage('local_saved')
        return None
    mod = sess / 'mod' / Path(slot['dir']).name

    def fill(work):
        (work / slot['inner']).write_bytes(data)
        when = date_edited(work, slot['file'])
        fresh_revision(work, slot['file'], when)
        prepare_encrypt(work, slot)
        return when
    dated = stage_folder(slot['dir'], mod, fill)
    if slot['file'] == savedit.AUTOSAVE_FILE:
        log('This is the Autosave: start the game with Continue and load nothing else first, or the game autosaves over '
            'these edits. A manual save keeps them for sure.')
    return {'slot': slot, 'mod': mod, 'edits': edits, 'plog': plog, 'dated': dated}

def date_edited(mod, name):
    path = mod / 'chives.dat'
    try:
        out, when = encsave.newer_chives(path.read_bytes())
    except (OSError, encsave.EncSaveError) as e:
        log('Could not date the edited save %s now (%s); it keeps the time of the save it came from.'
            % (name, getattr(e, 'detail', None) or type(e).__name__))
        return None
    write_whole(path, out)
    log('Edited save %s dated %s, so the game lists it as the newest save.' % (name, savetimes.iso(when) or when))
    return when

def fresh_revision_state():
    return {'on': encsave.fresh_revision_on(), 'forced': encsave.fresh_revision_env() is not None}

def set_fresh_revision(body):
    on = body.get('on')
    if not isinstance(on, bool):
        raise ValueError('on must be true or false')
    if on:
        save_config(**{FRESH_REVISION_SETTING: True})
    else:
        save_config(remove=(FRESH_REVISION_SETTING,))
    return fresh_revision_state()

def fresh_revision(mod, name, when):
    if not encsave.fresh_revision_on():
        return None
    try:
        info = encsave.refresh_revision(str(mod), when)
    except (OSError, encsave.EncSaveError) as e:
        log('Save revision of %s: kept as it was (%s).' % (name, getattr(e, 'detail', None) or type(e).__name__))
        return None
    log(encsave.revision_line(name, info))
    return info

ENCRYPT_PENDING = '.encrypt-pending'

def encrypt_pending_path(sess, name):
    return sess / 'mod' / (name + ENCRYPT_PENDING)

def prepare_encrypt(mod, slot):
    make_room(mod, slot['inner'], slot['file'])
    normalize_allocation(mod, slot['file'])

def saved_edit_files(sess, slot, edits, changes, edited_at):
    mod = sess / 'mod'
    return {mod / (slot['file'] + SAVED_EDITS[0]): json.dumps(edits), mod / (slot['file'] + SAVED_EDITS[1]): json.dumps(changes),
            mod / (slot['file'] + SAVED_EDIT_DATE): edited_at or None}

def mark_encrypt(sess, slot):
    path = encrypt_pending_path(sess, slot['file'])
    path.parent.mkdir(exist_ok=True)
    write_whole(path, '1')

def patch_finish(ready):
    sess, slot, edits = Path(STATE['session']), ready['slot'], ready['edits']
    changes = summarize(ready['plog'])
    edited_at = savetimes.iso(ready.get('dated'))
    swap_in(ready['mod'], saved_edit_files(sess, slot, edits, changes, edited_at), encrypt_pending_path(sess, slot['file']))
    with LOCK:
        slot['modified'] = True; slot['applied'] = edits; slot['changes'] = changes
        slot['editedAt'] = edited_at
        slot['cloudRisk'] = False
        STATE['readyToUpload'] = True

LOCAL_PREVIOUS = {}
SAVED_AT = 'saved-at.txt'
FROM_DOWNLOAD = 'from-download.txt'
FROM_DOWNLOAD_RE = re.compile(r'([0-9a-fA-F]{12})/([0-9]{8}-[0-9]{6}(?:/[0-9a-f]{24})?)')
SESSION_FIELDS = ('session', 'slots', 'user', 'users', 'title', 'fileCount', 'selectionId',
                  'entryId', 'readyToUpload', 'skipped', 'reuseSummary', 'platform', 'encrypted', 'titleCopy', 'removedSaves',
                  'localFrom')

def local_from(key):
    m = FROM_DOWNLOAD_RE.fullmatch(key) if isinstance(key, str) else None
    return {'host': m.group(1).upper(), 'session': m.group(2)} if m else None

def read_from_download(folder):
    try:
        key = (Path(folder) / FROM_DOWNLOAD).read_text('utf-8').strip()
    except (OSError, UnicodeError):
        return None
    return key if local_from(key) else None

def open_decrypted(filename, data, subtitle='', platform=None, saved_at=None, encrypted=None, in_job=False, note_key=None,
                   from_download=None):
    if not re.fullmatch(r'SARC[0-9]{4}|memory\.dat', filename):
        raise Fail('invalid_recovery_file')
    validate_recovery(data)
    opened = data
    if len(data) - len(data.rstrip(b'\0')) > 17:
        data = money.repad(data)
    name = 'sdimg_sce_sdmemory' if filename == 'memory.dat' else 'sdimg_SAVEDATA' + filename
    with LOCK:
        if (JOB['status'] == 'running' and not in_job) or STATE.get('localEdit'):
            raise Fail('busy')
        dest = DATA / 'decrypted-edits' / secrets.token_hex(12)
        folder = dest / 'dec' / name
        folder.mkdir(parents=True)
        (folder / filename).write_bytes(data)
        slotnotes.write_key_file(dest, note_key)
        came_from = local_from(from_download)
        if came_from:
            try:
                (dest / FROM_DOWNLOAD).write_text(from_download, 'utf-8')
            except OSError:
                came_from = None
        slot = read_slot(name, folder, standalone=True)
        if subtitle:
            slot['subtitle'] = subtitle
        slot['savedAt'] = savetimes.checked(saved_at)
        if slot['savedAt']:
            try:
                (dest / SAVED_AT).write_text(slot['savedAt'], 'utf-8')
            except OSError:
                pass
        public = platform_keep(dest, filename, opened, platform) if platform else None
        enc = None
        if encrypted is not None:
            shutil.copytree(encrypted, dest / ENC_DIR, ignore=shutil.ignore_patterns(*ENC_TRANSIENT))
            enc = enc_public(dest)
        LOCAL_PREVIOUS.update({key: STATE.get(key) for key in SESSION_FIELDS})
        STATE.update(localEdit=True, session=str(dest), slots=[slot], user=None, users=[], title=None, fileCount=1,
                     selectionId=secrets.token_hex(12), entryId=None, readyToUpload=False, skipped=[], reuseSummary=None,
                     platform=public, encrypted=enc, titleCopy=None, removedSaves=[], localFrom=came_from)
        CACHE.clear()

def kept_download(path):
    try:
        return (re.fullmatch(r'[0-9]{8}-[0-9]{6}', path.name) is not None and not path.is_symlink() and path.is_dir()
                and (path / 'orig').is_dir())
    except OSError:
        return False

def has_decrypted(path):
    try:
        return any(p.is_dir() for p in (path / 'dec').glob('sdimg_*'))
    except OSError:
        return False

def offline_backups():
    sessions = {}
    for path in (DATA / 'consoles').glob('*/sessions/*'):
        device = path.parent.parent.name
        if re.fullmatch(r'[0-9a-fA-F]{12}', device) and kept_download(path):
            sessions[device + '/' + path.name] = path
    return sessions

def console_names():
    names = {}
    for path in (DATA / 'consoles').glob('*/console.json'):
        try:
            name = json.loads(path.read_text('utf-8')).get('name')
        except (OSError, ValueError, AttributeError):
            continue
        if isinstance(name, str) and name.strip() and re.fullmatch(r'[0-9a-fA-F]{12}', path.parent.name):
            names[path.parent.name.upper()] = name.strip()[:64]
    return names

def remember_console(c):
    try:
        folder = DATA / 'consoles' / c['hostId']
        folder.mkdir(parents=True, exist_ok=True)
        (folder / 'console.json').write_text(json.dumps({'hostId': c['hostId'], 'name': c.get('name') or ''}), 'utf-8')
    except (OSError, KeyError, TypeError):
        pass

def saves_folder():
    root = DATA / 'consoles'
    return root if root.is_dir() else DATA

def downloads_listing(exclude=None):
    backups = offline_backups()
    if exclude:
        backups = {k: v for k, v in backups.items() if k.split('/')[0].upper() != exclude.upper()}
    ordered = sorted(backups, key=lambda key: (key.split('/')[1], key), reverse=True)
    recoveries = [{'id': key + '/' + copy.name, 'date': key.split('/')[1], 'created': int(recovery_made(copy))}
                  for key in ordered for copy in recovery_copies(backups[key])]
    return {'backups': ordered, 'recoveries': recoveries,
            'sent': [key.split('/')[1] for key in ordered if (backups[key] / 'uploaded').exists()],
            'sentIds': [key for key in ordered if (backups[key] / 'uploaded').exists()],
            'notDecrypted': [key for key in ordered if not has_decrypted(backups[key])],
            'restored': [key for key in ordered if (backups[key] / 'cloud-restore').exists()],
            'consoles': console_names()}

def newest_folder():
    kept = offline_backups()
    own = [key for key in kept if not (kept[key] / 'cloud-restore').exists()] or list(kept)
    return kept[max(own, key=lambda key: (key.split('/')[1], key))] if own else saves_folder()

def kept_folder(item):
    if item is None or item == '':
        return saves_folder()
    if item == 'newest':
        return newest_folder()
    if item == 'data':
        return DATA
    if not isinstance(item, str):
        raise Fail('bad_slot')
    if item == 'open':
        if not STATE.get('session') or STATE.get('localEdit'):
            raise Fail('no_session')
        return source_snapshot(Path(STATE['session']))
    found = None
    if STATE.get('console') and re.fullmatch(r'[0-9]{8}-[0-9]{6}', item):
        found = snapshot_history().get(item)
    elif STATE.get('console') and re.fullmatch(r'[0-9]{8}-[0-9]{6}/[0-9a-f]{24}', item):
        found = resolve_recovery(item, snapshot_history())
    elif re.fullmatch(r'[0-9a-fA-F]{12}/[0-9]{8}-[0-9]{6}(?:/[0-9a-f]{24})?', item):
        found = _resolve_offline_session(item)
    if found is None:
        raise Fail('bad_slot')
    return found

SHELL_OPEN = None

def open_folder(path):
    path = str(path)
    try:
        if SHELL_OPEN is not None:
            SHELL_OPEN(path)
            return
        opener = getattr(os, 'startfile', None)
        if opener is not None:
            opener(path)
            return
        env = dict(os.environ)
        if sys.platform.startswith('linux') and FROZEN:
            orig = env.get('LD_LIBRARY_PATH_ORIG')
            if orig:
                env['LD_LIBRARY_PATH'] = orig
            else:
                env.pop('LD_LIBRARY_PATH', None)
        subprocess.run(['open', path] if MAC else ['xdg-open', path], check=True, timeout=30, env=env,
                       stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except Exception as e:
        raise Fail('open_folder_failed', path) from e

def _resolve_offline_recovery(key):
    if not isinstance(key, str) or not re.fullmatch(r'[0-9a-fA-F]{12}/[0-9]{8}-[0-9]{6}/[0-9a-f]{24}', key):
        return None
    device, date, rec_id = key.split('/')
    base = offline_backups().get(device + '/' + date)
    return next((p for p in recovery_copies(base) if p.name == rec_id), None) if base else None

def _resolve_offline_session(key):
    if not isinstance(key, str):
        return None
    return offline_backups().get(key) or _resolve_offline_recovery(key)

def backup_saves(session):
    saves = {}
    for folder in sorted((session / 'dec').glob('sdimg_*')):
        if not re.fullmatch(r'sdimg_(?:SAVEDATASARC[0-9]{4}|sce_sdmemory)', folder.name):
            continue
        name = inner_name(folder.name)
        if not (folder / name).is_file():
            continue
        try:
            sfo = sfo_fields(folder / 'sce_sys/param.sfo')
        except (OSError, ValueError, IndexError, struct.error):
            sfo = {}
        title = sfo.get('SUBTITLE', '')
        saves[name] = {'file': folder.name, 'title': title if isinstance(title, str) else '',
                       'savedAt': savetimes.from_params(sfo.get('PARAMS'))}
    try:
        savetimes.fill_from_headers(list(saves.values()), session / 'lib', (session / 'download-entry.txt').read_text('utf-8').strip())
    except (OSError, ValueError):
        pass
    return {name: {'title': s['title'], 'savedAt': s['savedAt']} for name, s in saves.items()}

def kept_waiting(key, session):
    if not isinstance(key, str) or not re.fullmatch(r'[0-9a-fA-F]{12}/[0-9]{8}-[0-9]{6}', key):
        return {}
    p = _decrypt_left(session)
    if not p or not p['waiting']:
        return {}
    rows = [{'file': f.name, 'savedAt': None} for f in p['waiting']]
    try:
        savetimes.fill_from_headers(rows, session / 'lib', p['entryId'])
    except Exception as exc:
        log('Could not read when the saves were written: %r' % exc)
    return {inner_name(r['file']): r['savedAt'] for r in rows}

def backup_slots(session):
    return {name: s['title'] for name, s in backup_saves(session).items()}

def local_edit_files():
    entries = []
    for f in (DATA / 'decrypted-edits').glob('*/edited/*'):
        if re.fullmatch(r'SARC[0-9]{4}|memory\.dat', f.name) and re.fullmatch('[0-9a-f]{24}', f.parents[1].name):
            try:
                source = json.loads((f.parents[1] / 'platform' / 'info.json').read_text('utf-8')).get('source')
            except (OSError, ValueError, AttributeError):
                source = None
            try:
                saved = savetimes.checked((f.parents[1] / SAVED_AT).read_text('utf-8').strip())
            except (OSError, ValueError):
                saved = None
            key = file_note_key(f.parents[1], f.name)
            entries.append({'id': f.parents[1].name, 'name': f.name, 'modified': int(f.stat().st_mtime),
                            'platform': source if source in ('ps5', 'xbox', 'victory', 'whiplash', 'pcport', 'vodka') else None, 'savedAt': saved,
                            'encrypted': (f.parents[1] / ENC_DIR / 'info.json').is_file(),
                            'noteKey': key, 'note': note_store().get(key)})
    return sorted(entries, key=lambda e: e['modified'], reverse=True)

def close_decrypted(selection):
    with LOCK:
        if JOB['status'] == 'running':
            raise Fail('busy')
        if not STATE.get('localEdit') or selection != STATE['selectionId']:
            raise Fail('selection_changed')
        if STATE.get('xboxCloudSession'):
            xbox_cloud().leave_editor()
            return
        STATE.update(LOCAL_PREVIOUS, localEdit=False)
        LOCAL_PREVIOUS.clear()
        STATE['selectionId'] = secrets.token_hex(12)
        CACHE.clear()

def _clear_session_fields(target):
    target.update(session=None, slots=[], skipped=[], readyToUpload=False, user=None, entryId=None,
                  title=None, fileCount=0, reuseSummary=None, selectionId=secrets.token_hex(12), titleCopy=None,
                  removedSaves=[])

def _inside(target, root):
    try:
        rel = target.relative_to(root)
        p = root
        for part in rel.parts:
            p = p / part
            if p.is_symlink() or (hasattr(p, 'is_junction') and p.is_junction()):
                return False
        real, top = target.resolve(), root.resolve()
        return real != top and real.is_relative_to(top) and real.is_dir()
    except (OSError, ValueError):
        return False

def delete_local_item(kind, item_id):
    if kind not in ('edited', 'download', 'recovery') or not isinstance(item_id, str):
        raise Fail('bad_slot')
    with LOCK:
        if JOB['status'] == 'running':
            raise Fail('busy')
        device_dir = None
        if kind == 'edited':
            if not re.fullmatch(r'[0-9a-f]{24}', item_id) or not any(e['id'] == item_id for e in local_edit_files()):
                raise Fail('bad_slot')
            root = (DATA / 'decrypted-edits').resolve()
            target = DATA / 'decrypted-edits' / item_id
            if target.is_symlink() or not target.is_dir() or target.resolve().parent != root:
                raise Fail('bad_slot')
            if not _inside(target, DATA / ('decrypted-edits' if kind == 'edited' else 'consoles')):
                raise Fail('bad_slot')
            target_res = target.resolve()
            if STATE.get('localEdit') and STATE.get('session') and Path(STATE['session']).resolve() == target_res:
                STATE.update(LOCAL_PREVIOUS, localEdit=False)
                LOCAL_PREVIOUS.clear()
                STATE['selectionId'] = secrets.token_hex(12)
                CACHE.clear()
        elif kind == 'download':
            target = None
            if STATE.get('console') and re.fullmatch(r'[0-9]{8}-[0-9]{6}', item_id):
                target = snapshot_history().get(item_id)
                device_dir = console_dir()
            elif re.fullmatch(r'[0-9a-fA-F]{12}/[0-9]{8}-[0-9]{6}', item_id):
                target = offline_backups().get(item_id)
                device_dir = target.parent.parent if target else None
            if target is None or target.is_symlink() or target.resolve().parent != (device_dir / 'sessions').resolve():
                raise Fail('bad_slot')
            if not _inside(target, DATA / ('decrypted-edits' if kind == 'edited' else 'consoles')):
                raise Fail('bad_slot')
            target_res = target.resolve()
            if not STATE.get('localEdit') and STATE.get('session') and source_snapshot(Path(STATE['session'])).resolve() == target_res:
                _clear_session_fields(STATE)
                JOB.update(id=JOB['id'] + 1, kind=None, stage=None, status='idle', progress=None,
                           error=None, hint=None, log=[], accountSaid=False, needPower=False, accounts=None, wait=None)
                CACHE.clear()
            elif STATE.get('localEdit') and LOCAL_PREVIOUS.get('session') and source_snapshot(Path(LOCAL_PREVIOUS['session'])).resolve() == target_res:
                _clear_session_fields(LOCAL_PREVIOUS)
            ptr = device_dir / 'active-recovery.txt'
            try:
                if ptr.is_file() and ptr.read_text('utf-8').strip().startswith(target.name + '/'):
                    ptr.unlink(missing_ok=True)
            except (OSError, UnicodeError):
                pass
        else:
            target = None
            if STATE.get('console') and re.fullmatch(r'[0-9]{8}-[0-9]{6}/[0-9a-f]{24}', item_id):
                target = resolve_recovery(item_id, snapshot_history())
                device_dir = console_dir()
            elif re.fullmatch(r'[0-9a-fA-F]{12}/[0-9]{8}-[0-9]{6}/[0-9a-f]{24}', item_id):
                target = _resolve_offline_recovery(item_id)
                device_dir = source_snapshot(target).parent.parent if target else None
            if target is None or target.is_symlink() or target.resolve().parent != (source_snapshot(target) / 'recoveries').resolve():
                raise Fail('bad_slot')
            if not _inside(target, DATA / ('decrypted-edits' if kind == 'edited' else 'consoles')):
                raise Fail('bad_slot')
            target_res = target.resolve()
            if not STATE.get('localEdit') and STATE.get('session') and Path(STATE['session']).resolve() == target_res:
                _clear_session_fields(STATE)
                JOB.update(id=JOB['id'] + 1, kind=None, stage=None, status='idle', progress=None,
                           error=None, hint=None, log=[], accountSaid=False, needPower=False, accounts=None, wait=None)
                CACHE.clear()
            elif STATE.get('localEdit') and LOCAL_PREVIOUS.get('session') and Path(LOCAL_PREVIOUS['session']).resolve() == target_res:
                _clear_session_fields(LOCAL_PREVIOUS)
            ptr = device_dir / 'active-recovery.txt'
            try:
                if ptr.is_file() and ptr.read_text('utf-8').strip() == recovery_key(target):
                    ptr.unlink(missing_ok=True)
            except (OSError, UnicodeError):
                pass
        try:
            shutil.rmtree(target)
        except OSError as exc:
            raise Fail('delete_failed', str(exc)) from exc

def local_result(slot):
    output = Path(STATE['session']) / 'edited' / slot['inner']
    return output if output.exists() else Path(slot['dir']) / slot['inner']

def make_room(mod, inner, name=None):
    path = mod / 'chives.dat'
    try:
        chives, jsav = path.read_bytes(), (mod / inner).read_bytes()
        out, before, after = encsave.roomy_chives(chives, jsav, inner)
    except (OSError, ValueError, struct.error, xboxsave.XboxSaveError):
        return
    if out != chives:
        write_whole(path, out)
        log('Re-pack room: the save file of %s goes from %d to %d bytes.' % (name or mod.name, before, after))

def image_size_note(sess, name, out):
    try:
        want, got = (source_snapshot(sess) / 'orig' / name).stat().st_size, out.stat().st_size
    except OSError:
        return
    if got != want:
        log('Encrypted image size: %s is %d bytes, the downloaded image and its param.sfo say %d.' % (name, got, want))

def resign_allocation_check(top, probe):
    try:
        report = encsave.check_allocation(str(top))
    except encsave.EncSaveError as e:
        log('Image allocation of %s: refused (%s).' % (probe.name, e.detail))
        raise Fail(e.code, e.detail)
    log(encsave.allocation_line(probe.name, report))
    if report['status'] in ('ok', 'repair', 'mismatch'):
        declared = (report['savedata'] + report['system']) * encsave.PFS_BLOCK
        if probe.stat().st_size != declared:
            log('Image allocation of %s: the re-signed copy is %d bytes, its param.sfo declares %d; a PS Plus cloud copy '
                'of it may not download back (CE-100028-1).' % (probe.name, probe.stat().st_size, declared))

def normalize_allocation(mod, name):
    try:
        report = encsave.normalize_allocation(str(mod))
    except encsave.EncSaveError as e:
        log('Image allocation of %s: refused (%s).' % (name, e.detail))
        raise Fail(e.code, e.detail)
    except (OSError, ValueError) as e:
        raise os_fail(e) or Fail('enc_bad_layout', '%s: %s' % (name, type(e).__name__))
    log(encsave.allocation_line(name, report))
    return report

def allocation_warning(path, report, name=None):
    try:
        warning = encsave.check_allocation_result(str(path), report)
    except encsave.EncSaveError as e:
        if name:
            log('Image allocation of %s: the encrypted image is refused (%s).' % (name, e.detail))
        raise Fail(e.code, e.detail)
    if warning and name:
        log('Image allocation of %s: %s; sent as it is, but a PS Plus cloud copy of it may not download back '
            '(CE-100028-1).' % (name, warning))
    return warning

def cloud_risk(image, folder):
    try:
        report = encsave.check_allocation(str(folder))
        return bool(encsave.check_allocation_result(str(image), report)) if report['status'] != 'repair' else False
    except (encsave.EncSaveError, OSError, ValueError):
        return False

def encrypt_and_import(sess, slot, mod):
    return import_slot(sess, slot, encrypt_slot(sess, slot, mod))

def crypto_kw(key, op, check=None, progress=True, report=None):
    since = time.time()
    if not progress and report is None:
        fn = getattr(getattr(W, op, None), '__func__', None)
        own = isinstance(W, garlic.FailoverGarlic) and fn is getattr(garlic.FailoverGarlic, op)
        return {'check': check} if own and check is not None else {}

    def tell(info):
        service = info.get('service') or 'garlic'
        fb = getattr(_garlic_side(), 'fallback', None)
        own_fb = OWN is not None and (fb is OWN or getattr(fb, 'SERVICE', None) == getattr(OWN, 'SERVICE', None))
        if own_fb and service in ('backup', 'both'):
            service = {'backup': 'worker', 'both': 'bothWorker'}[service]
        by = getattr(fb, 'SERVICE', None) if service in ('backup', 'both') else None
        entry = {'op': op, 'service': service, 'by': by, 'at': crypt_service_key(service, by),
                 'status': info.get('status'), 'position': info.get('position'), 'eta': info.get('eta')}
        if info.get('back') and service in ('garlic', 'both'):
            entry['back'] = True
            if info.get('backWhy') in ('priority', 'workers'):
                entry['backWhy'] = info['backWhy']
        w = info.get('wait')
        if isinstance(w, dict) and w.get('why') in ('closed', 'limited'):
            entry['wait'] = {'why': w['why'], 'waiting': w['waiting'] if isinstance(w.get('waiting'), int) else None}
            svcs = w.get('services')
            if isinstance(svcs, (list, tuple)) and len(svcs) > 1:
                entry['wait']['services'] = [str(s) for s in svcs if s]
                if w.get('now'):
                    entry['wait']['now'] = str(w['now'])
        again = info.get('backupIn')
        if isinstance(w, dict) and isinstance(again, int) and not isinstance(again, bool) and again >= 0:
            entry['backupIn'] = again
        if not progress:
            try:
                report(entry)
            except Exception:
                pass
            return
        with LOCK:
            if JOB.get('status') != 'running':
                return
            JOB.setdefault('crypto', {})[key] = dict(entry, since=since)
    kw = {}
    fn = getattr(getattr(W, op, None), '__func__', None)
    if isinstance(W, garlic.FailoverGarlic) and fn is getattr(garlic.FailoverGarlic, op):
        kw['on_progress'] = tell
        if check is not None:
            kw['check'] = check
    elif isinstance(W, garlic.Garlic) and fn is getattr(garlic.Garlic, op):
        kw['on_progress'] = lambda info: tell(dict(info, service='garlic'))
    if progress or 'on_progress' in kw:
        tell({'service': 'garlic', 'status': 'sending'})
    return kw

def crypto_end(key):
    with LOCK:
        (JOB.get('crypto') or {}).pop(key, None)

def encrypt_slot(sess, slot, mod, announce=True):
    make_room(mod, slot['inner'])

    alloc = normalize_allocation(mod, slot['file'])
    cache = slotreuse.scope(console_dir(), STATE['user']['id'], STATE['title'], slot['file'])
    try:
        saved = slotreuse.cached_image(cache, mod, slot['account'])
    except (OSError, ValueError):
        saved = None
    if saved:
        try:
            stale = allocation_warning(saved, alloc)
        except Fail:
            stale = True
        if stale:
            log('The packaged slot cached for %s is not the size its param.sfo declares; encrypting it again.' % slot['file'])
            saved = None
    if saved:
        slot['cloudRisk'] = False
        return {'path': Path(saved), 'reused': True, 'alloc': alloc, 'cache': cache, 'mod': mod}
    (sess / 'mod').mkdir(exist_ok=True)
    z = sess / 'mod' / (slot['file'] + '.zip')
    with zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for root, ds, fs in os.walk(mod):
            ds.sort()
            for f in sorted(fs):
                fp = Path(root) / f
                zf.write(fp, fp.relative_to(mod.parent).as_posix())
    if announce:
        stage('encrypting')
    enc = sess / 'enc'; enc.mkdir(exist_ok=True)
    many = (JOB.get('slotCount') or 1) > 1
    try:
        out = W.encrypt(str(z), slot['account'], str(enc / slot['file']),
                        on_status=lambda s: log('encrypt%s: %s' % (' ' + slot['file'] if many else '', s)),
                        **crypto_kw(slot['file'], 'encrypt', check=lambda p: allocation_warning(p, alloc)))
    finally:
        crypto_end(slot['file'])
    image_size_note(sess, slot['file'], Path(out))
    slot['cloudRisk'] = bool(allocation_warning(out, alloc, slot['file']))
    return {'path': Path(out), 'reused': False, 'alloc': alloc, 'cache': cache, 'mod': mod}

def import_slot(sess, slot, enc):
    stage('importing')
    run_tool(['poc.dt_local_saves', 'import', str(sess / 'lib'), str(STATE['entryId']), slot['file'], str(enc['path'])])
    if enc['reused']:
        log('Reused packaged slot ' + slot['file'])
        return enc['path']
    try:
        slotreuse.remember_pair(enc['cache'], enc['path'], enc['mod'], slot['account'])
    except Exception as exc:
        log('Could not cache the packaged slot: %r' % exc)
    return enc['path']

def pending_encrypts(sess):
    return [s for s in ready_slots() if encrypt_pending_path(sess, s['file']).is_file()]

def encrypt_pending(sess):
    todo = pending_encrypts(sess)
    if not todo:
        return 0
    results = [None] * len(todo)
    ended = [threading.Event() for _ in todo]
    at, lock = {'next': 0, 'stop': False}, threading.Lock()

    def worker():
        while True:
            with lock:
                if at['stop'] or at['next'] >= len(todo):
                    return
                i = at['next']
                at['next'] += 1
            try:
                slot = todo[i]
                results[i] = ('ok', encrypt_slot(sess, slot, sess / 'mod' / Path(slot['dir']).name, announce=False))
            except BaseException as e:
                results[i] = ('err', e)
                with lock:
                    at['stop'] = True
            finally:
                ended[i].set()

    def step(name, i):
        kw = {'slotFile': todo[i]['file']}
        if len(todo) > 1:
            kw.update(slotIndex=i + 1, slotCount=len(todo))
        stage(name, **kw)
    step('encrypting', 0)
    threads = [threading.Thread(target=worker, daemon=True) for _ in range(min(ENCRYPT_AT_ONCE, len(todo)))]
    for t in threads:
        t.start()
    try:
        for i, slot in enumerate(todo):
            while not ended[i].wait(0.2):
                if not any(t.is_alive() for t in threads):
                    break
            kind, val = results[i] or ('err', None)
            if kind == 'err':
                if isinstance(val, Fail):
                    raise Fail(val.code, (val.detail + ' ' if val.detail else '') + '(%s)' % slot['file'],
                               val.part, val.field, slot['file'])
                raise val if val is not None else Fail('internal', 'the encrypt of %s did not run' % slot['file'])
            step('importing', i)
            if slot.get('recovered'):
                most = max((sess / 'orig' / slot['file']).stat().st_size, MAX_RECOVERY)
                size = Path(val['path']).stat().st_size
                if not 0 < size <= most:
                    log('recovery import rejected: encrypted image size %d out of range (max %d)' % (size, most))
                    raise Fail('recovery_import_failed')
            import_slot(sess, slot, val)
            encrypt_pending_path(sess, slot['file']).unlink(missing_ok=True)
            if i + 1 < len(todo):
                step('encrypting', i + 1)
    finally:
        with lock:
            at['stop'] = True
        for t in threads:
            t.join()
    return len(todo)

REPACK_LABEL = 'Re-packed for PS Plus cloud'

def cloud_check():
    if not STATE.get('session') or STATE.get('localEdit') or not STATE.get('slots'):
        raise Fail('no_slot')
    sess = Path(STATE['session'])
    title = sess / 'lib' / 'Saves' / str((STATE.get('user') or {}).get('id', '')) / str(STATE.get('title') or '')
    slots = [(s['file'], s['dir'], bool(s.get('modified'))) for s in ready_slots()]
    import cloudcheck
    report = cloudcheck.public(cloudcheck.check(slots, str(source_snapshot(sess) / 'orig'), str(title)))
    for row in report['slots']:
        s = slot_by_file(row['file'])
        if row['repacked'] and s and s.get('cloudRisk'):
            row['problems'].append('allocation_mismatch')
            row['unfixable'].append('allocation_mismatch')
            row['flagged'] = True
    report['flagged'] = sum(r['flagged'] for r in report['slots'])
    report['waiting'] = len(STATE['slots']) - len(slots)
    return report

def earlier_wardrobe_edit(sess, uid):
    import wardrobecheck
    for name, path in sorted(snapshot_history().items(), reverse=True):
        if name >= sess.name or (uid and not (path / 'lib' / 'Saves' / uid).is_dir()):
            continue
        found = []
        for root in [path] + sorted(recovery_copies(path), key=recovery_made):
            mod = root / 'mod'
            for f in (sorted(mod.glob('*' + SAVED_EDITS[0])) if mod.is_dir() and not mod.is_symlink() else []):
                image = f.name[:-len(SAVED_EDITS[0])]
                edits, _ = saved_edits(root, image)
                if wardrobecheck.total(wardrobecheck.added(edits)) < wardrobecheck.MIN_GARMENTS:
                    continue
                before = _jsav_in(root / 'dec' / image) or _jsav_in(path / 'dec' / image)
                g = wardrobecheck.given(edits, before, _jsav_in(mod / image))
                if wardrobecheck.total(g) >= wardrobecheck.MIN_GARMENTS:
                    found.append((f.stat().st_mtime, image, g))
        if found:
            _, file, g = max(found, key=lambda x: x[0])
            return {'file': file, 'download': name, 'garments': g}
    return None

def _jsav_in(folder):
    try:
        for f in sorted(folder.iterdir()):
            if f.is_file() and not f.is_symlink():
                with f.open('rb') as fh:
                    if fh.read(4) == b'JSAV':
                        return f.read_bytes()
    except OSError:
        pass
    return None

def wardrobe_check():
    if not STATE.get('session') or STATE.get('localEdit') or not STATE.get('slots') or not STATE.get('console'):
        raise Fail('no_slot')
    import wardrobecheck
    sess = source_snapshot(Path(STATE['session']))
    slots = ready_slots()
    key = ('wardrobe-check', str(sess), STATE.get('selectionId'), len(slots))
    if key not in CACHE:
        uid = str((STATE.get('user') or {}).get('id', '') or '')
        earlier = earlier_wardrobe_edit(sess, uid)
        saves = [(s['file'], (lambda s=s: slot_bytes(s))) for s in slots] if earlier else []
        CACHE[key] = wardrobecheck.check(earlier, saves, incomplete=bool(STATE.get('skipped')) or len(slots) < len(STATE['slots']))
    return CACHE[key]

def job_repack(files, selection):
    if selection != STATE.get('selectionId'):
        raise Fail('selection_changed')
    report = cloud_check()
    rows = {r['file']: r for r in report['slots']}
    if not files or any(f not in rows or not rows[f]['fixable'] for f in files):
        raise Fail('cloud_not_fixable')
    sess = Path(STATE['session'])
    for n, name in enumerate(files, 1):
        stage('repacking', slotFile=name, slotIndex=n, slotCount=len(files))
        slot = slot_by_file(name)
        mod = sess / 'mod' / Path(slot['dir']).name
        log('Re-pack for PS Plus cloud: %s (%s).' % (name, ', '.join(rows[name]['problems'])))

        def fill(work):
            fresh_revision(work, name, encsave.container_time(str(work)))
            prepare_encrypt(work, slot)
        stage_folder(slot['dir'], mod, fill)
        changes = [{'kind': 'stat', 'label': REPACK_LABEL, 'from': '', 'to': 'done'}]
        swap_in(mod, saved_edit_files(sess, slot, {}, changes, None), encrypt_pending_path(sess, slot['file']))
        with LOCK:
            slot['modified'] = True; slot['applied'] = {}; slot['changes'] = changes
            slot['editedAt'] = None; slot['cloudRisk'] = False
            STATE['readyToUpload'] = True
    stage('ready_to_upload', slotFile=None, slotIndex=None, slotCount=None)

def backup_digest(path):
    with path.open('rb') as stream:
        result = hashlib.sha256()
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            result.update(chunk)
        return result.hexdigest()

@lru_cache(maxsize=256)
def _poll_digest(path, signature):
    return backup_digest(path)

def poll_digest(path):
    status = path.stat()
    return _poll_digest(path, (status.st_ino, status.st_size, status.st_mtime_ns, status.st_ctime_ns))

def snapshot_history(cached=False, wait=True):
    if not STATE.get('console') or STATE.get('localEdit'):
        return {}
    root = console_dir() / 'sessions'
    if cached:
        return dict(scan_cached('history', str(root), folder_stamp(root), lambda: _history_of(root), wait=wait))
    return _history_of(root)

def _history_of(root):
    history = {}
    for path in root.glob('????????-??????'):
        if kept_download(path):
            history.setdefault(path.name, path)
    return history

def history_entry(key):
    if not STATE.get('console') or STATE.get('localEdit') or not isinstance(key, str):
        return {}
    date = key.split('/')[0]
    if not re.fullmatch(r'[0-9]{8}-[0-9]{6}', date):
        return {}
    path = console_dir() / 'sessions' / date
    return {date: path} if kept_download(path) else {}

SCAN_TTL = 15.0
SCANS = {'gen': 0, 'entries': {}, 'busy': set()}
SCAN_GATE = threading.Lock()
_SCAN_ONE = {}

def scans_changed():
    with SCAN_GATE:
        SCANS['gen'] += 1

def folder_stamp(path):
    try:
        return path.stat().st_mtime_ns
    except OSError:
        return None

def scan_cached(name, ident, version, compute, wait=True):
    now = time.monotonic()
    with SCAN_GATE:
        gen = SCANS['gen']
        e = SCANS['entries'].get(name)
        mine = e is not None and e['ident'] == ident
        same = mine and e['version'] == version and e['gen'] == gen
        if same and now - e['at'] < SCAN_TTL:
            return e['value']
        if same or (mine and not wait):
            if name not in SCANS['busy']:
                SCANS['busy'].add(name)
                threading.Thread(target=_scan_again, args=(name, ident, version, gen, compute), name='scan-' + name,
                                 daemon=True).start()
            return e['value']
        one = _SCAN_ONE.setdefault(name, threading.Lock())
    with one:
        with SCAN_GATE:
            e, gen = SCANS['entries'].get(name), SCANS['gen']
            if (e is not None and (e['ident'], e['version'], e['gen']) == (ident, version, gen)
                    and time.monotonic() - e['at'] < SCAN_TTL):
                return e['value']
        value = compute()
        _scan_keep(name, ident, version, gen, value)
    return value

def _scan_keep(name, ident, version, gen, value):
    with SCAN_GATE:
        if SCANS['gen'] == gen:
            SCANS['entries'][name] = {'ident': ident, 'version': version, 'gen': gen, 'at': time.monotonic(), 'value': value}

def _scan_again(name, ident, version, gen, compute):
    try:
        _scan_keep(name, ident, version, gen, compute())
    except Exception as e:
        print('scan %s failed: %r' % (name, e), flush=True)
    finally:
        with SCAN_GATE:
            SCANS['busy'].discard(name)

def recovery_copies(original):
    root = original / 'recoveries'
    if root.is_symlink() or not root.is_dir():
        return []
    return sorted((p for p in root.iterdir() if re.fullmatch('[0-9a-f]{24}', p.name)
                   and not p.is_symlink() and p.resolve().parent == root.resolve()
                   and (p / 'before-recovery').is_dir() and (p / 'lib').is_dir()),
                  key=recovery_made, reverse=True)

def recovery_made(path):
    try:
        made = json.loads((path / 'recovery-source.json').read_text('utf-8'))['created']
        if isinstance(made, (int, float)) and not isinstance(made, bool) and math.isfinite(made):
            return float(made)
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return path.stat().st_mtime

def recovery_key(path):
    return source_snapshot(path).name + '/' + path.name

def active_recovery():
    try:
        return (console_dir() / 'active-recovery.txt').read_text('utf-8').strip()
    except (OSError, UnicodeError):
        return ''

def remember_recovery(path):
    pointer = console_dir() / 'active-recovery.txt'
    if path is None:
        pointer.unlink(missing_ok=True)
        return
    pointer.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode='w', dir=pointer.parent, delete=False) as tmp:
        tmp.write(recovery_key(path))
    os.replace(tmp.name, pointer)

def resolve_recovery(key, history):
    if not isinstance(key, str) or not re.fullmatch(r'[0-9]{8}-[0-9]{6}/[0-9a-f]{24}', key):
        return None
    date, name = key.split('/')
    original = history.get(date)
    return next((p for p in recovery_copies(original) if p.name == name), None) if original else None

def source_snapshot(session):
    return session.parent.parent if session.parent.name == 'recoveries' else session

BACKUP_MIGRATION = threading.Lock()

def transfer_file(name):
    return isinstance(name, str) and re.fullmatch(r'(?:sdimg_[A-Za-z0-9_]+|sce_bu_[A-Za-z0-9_.-]+\.bin)', name) is not None

def transfer_files(folder):
    return sorted(p for p in folder.iterdir() if transfer_file(p.name) and p.is_file())

def cloud_download(key):
    if not isinstance(key, str):
        raise Fail('bad_slot')
    session = offline_backups().get(key) if '/' in key else history_entry(key).get(key)
    if session is None or session.resolve() != session.absolute():
        raise Fail('bad_slot')
    meta, original = session / 'lib' / 'Transfer-Metadata', session / 'orig'
    if any(p.is_symlink() for p in (session / 'lib', meta, meta / 'metadata.db', meta / 'manifest.json',
                                    original, original / 'hashes.json', original / 'sizes.json')):
        raise Fail('bad_slot')
    entry = _session_download_entry(session)
    if not entry:
        raise Fail('garlic_backup', 'Choose a complete PS5 download with its original transfer data.')
    entry_id, user, title, _ = entry
    if not re.fullmatch(r'[0-9a-fA-F]{8}', user) or not garlicbackups.TITLE.fullmatch(title):
        raise Fail('bad_slot')
    files = transfer_files(original)
    if any(p.is_symlink() for p in files) or not any(SLOT_RE.fullmatch(f.name) for f in files):
        raise Fail('bad_slot')
    if not (original / 'hashes.json').is_file() or backup_problem(session, user, title, entry_id, originals_only=True):
        raise Fail('garlic_backup', 'The original download is incomplete or damaged.')
    account = sfo_account_of(meta / 'metadata.db', user)
    return session, entry_id, user, title, account, files

def restore_cloud_copy(session, entry_id, user, title, account, files, bundle, work):
    from poc.dt_metadata import persist_manifest_entry, validate_payload
    copy = work / 'copy'
    images = copy / 'lib' / 'Saves' / user / title
    images.mkdir(parents=True)
    garlicbackups.unpack(bundle, images, title, account, [f.name for f in files], CANCEL)
    meta = session / 'lib' / 'Transfer-Metadata'
    local_meta = copy / 'lib' / 'Transfer-Metadata'
    local_meta.mkdir()
    for name in ('metadata.db', 'user-registry.json'):
        source = meta / name
        if source.is_file() and not source.is_symlink():
            shutil.copyfile(source, local_meta / name)
    entry = json.loads((meta / 'manifest.json').read_text('utf-8'))[str(entry_id)]
    names = {f.name for f in files}
    for item in entry['files']:
        if item['file'] not in names:
            raise Fail('bad_slot')
        validate_payload(images / item['file'], entry_id, item)
    persist_manifest_entry(copy / 'lib', entry_id, entry)
    (copy / 'download-entry.txt').write_text(str(entry_id), 'utf-8')
    (copy / 'cloud-restore').touch()
    keep_originals(copy, transfer_files(images))
    if backup_problem(copy, user, title, entry_id):
        raise Fail('garlic_backup', 'The restored copy did not pass the download checks.')
    if CANCEL.is_set():
        raise garlic.Cancelled()
    dest = session.parent / time.strftime('%Y%m%d-%H%M%S')
    if dest.exists() or dest.is_symlink():
        raise Fail('garlic_backup', 'A download already has that timestamp. Please try again.')
    copy.rename(dest)
    scans_changed()

def cloud_job(key, backup_id=None):
    session, entry_id, user, title, account, files = cloud_download(key)
    need_room('a GarlicSaves backup', DISK_MIN_FREE + sum(f.stat().st_size for f in files) * (1 if backup_id is None else 3))
    with tempfile.TemporaryDirectory(dir=session.parent, prefix='.garlic-backup-') as tmp:
        work = Path(tmp)
        bundle = work / 'backup.gsbackup'
        if backup_id is None:
            stage('garlic_backup_preparing')
            garlicbackups.pack(bundle, files, title, account, CANCEL)

            def progress(sent, size):
                stage('garlic_backup_uploading' if sent < size else 'garlic_backup_finalizing',
                      progress={'done': sent, 'total': size})

            garlicbackups.upload(G, bundle, title, CANCEL, progress)
            stage('garlic_backup_saved')
        else:
            stage('garlic_backup_downloading')
            garlicbackups.download(G, backup_id, title, bundle, CANCEL)
            stage('garlic_backup_verifying')
            restore_cloud_copy(session, entry_id, user, title, account, files, bundle, work)
            stage('garlic_backup_restored')

def original_hashes(orig, live, rows, sizes):
    path = orig / 'hashes.json'
    with BACKUP_MIGRATION:
        existing = path.exists()
        hashes = json.loads(path.read_text('utf-8')) if existing else {}
        missing = {row['file'] for row in rows} - hashes.keys()
        if existing and (not missing or any(not name.startswith('sce_bu_') for name in missing)):
            return hashes
        for row in rows:
            name = row['file']
            if name in hashes:
                continue
            source = orig / name
            if not source.exists() and name.startswith('sce_bu_'):
                if backup_digest(live / name) != row['sha256']:
                    raise ValueError('unverified backup sidecar')
                with tempfile.NamedTemporaryFile(dir=orig, delete=False) as tmp:
                    with (live / name).open('rb') as stream:
                        shutil.copyfileobj(stream, tmp)
                os.replace(tmp.name, source)
            if source.stat().st_size <= 0 or (name in sizes and source.stat().st_size != int(sizes[name])):
                raise ValueError('unexpected original image size')
            hashes[name] = backup_digest(source)
            if name.startswith('sce_bu_') and hashes[name] != row['sha256']:
                raise ValueError('unverified backup sidecar')
        with tempfile.NamedTemporaryFile(mode='w', dir=orig, delete=False) as tmp:
            json.dump(hashes, tmp)
        os.replace(tmp.name, path)
        return hashes

def backup_problem(sess, user, title, entry_id, polling=False, originals_only=False):
    try:
        manifest = json.loads((sess / 'lib/Transfer-Metadata/manifest.json').read_text('utf-8'))
        rows = manifest[str(entry_id)]['files']
        names = {r['file'] for r in rows}
        if not rows or len(names) != len(rows) or not all(transfer_file(n) for n in names):
            listed = [str(r['file'])[:80] for r in rows]
            twice, odd = sorted({n for n in listed if listed.count(n) > 1}), sorted({n for n in listed if not transfer_file(n)})
            return "the download's list of %d files can't be used: listed twice: %s; other names: %s" % (
                len(rows), ', '.join(twice[:3]) or 'none', ', '.join(odd[:3]) or 'none')
        live, orig = sess / 'lib/Saves' / user / title, sess / 'orig'
        sizes_file = orig / 'sizes.json'
        sizes = json.loads(sizes_file.read_text('utf-8')) if sizes_file.is_file() else {}
        hashes = original_hashes(orig, live, rows, sizes)
        for have, what in ((set(hashes), 'recorded checksums'), ({p.name for p in transfer_files(orig)}, 'original copies')) + \
                (() if originals_only else (({p.name for p in transfer_files(live)}, 'working copies'),)):
            if have != names:
                return '%s: missing %s, not expected %s' % (what, ', '.join(sorted(names - have)[:3]) or 'none',
                                                            ', '.join(sorted(have - names)[:3]) or 'none')
        digest = poll_digest if polling else backup_digest
        for row in rows:
            name = row['file']
            if (orig / name).stat().st_size <= 0:
                return 'original copy of %s is empty' % name
            if digest(orig / name) != hashes[name]:
                return 'original copy of %s has other contents than when it was downloaded' % name
            if originals_only:
                continue
            size = (live / name).stat().st_size
            if size != int(row['size']):
                return 'working copy of %s is %d bytes, expected %d' % (name, size, int(row['size']))
            if digest(live / name) != row['sha256']:
                return 'working copy of %s has other contents than its record' % name
        return ''
    except OSError as exc:
        return 'could not read %s: %s' % (Path(exc.filename).name if isinstance(exc.filename, str) else 'a file',
                                          exc.strerror or type(exc).__name__)
    except (KeyError, ValueError, TypeError, AttributeError) as exc:
        return 'could not be checked: %s %s' % (type(exc).__name__, exc)

def backup_ready(sess, user, title, entry_id, polling=False, originals_only=False):
    return not backup_problem(sess, user, title, entry_id, polling=polling, originals_only=originals_only)

def incomplete_backup(sess, user, title, entry_id, originals_only=False):
    return Fail('incomplete_backup', backup_problem(sess, user, title, entry_id, originals_only=originals_only)
                or 'checked again right after: everything matches now')

def validate_recovery(data, template=None):
    try:
        header = template[:8] if template is not None else struct.pack('<4sI', b'JSAV', 3)
        if not 16 <= len(data) <= MAX_RECOVERY or data[:4] != b'JSAV' or data[:8] != header:
            raise ValueError
        count = sum(struct.unpack_from('<II', data, 8))
        end = 16 + count * 20
        if not 0 < count <= 4096 or end > len(data):
            raise ValueError
        ids = set()
        for section, _, _, start, size in struct.iter_unpack('<IIIII', data[16:end]):
            if section in ids or start < end or not size or start + size > len(data):
                raise ValueError
            ids.add(section)
            end = start + size
            json.loads(data[start:end])
        tail = money._load(template)[4] if template is not None else b']\r\n}'
        if not {money.SEC_INV, money.SEC_LEDGER, money.SEC_STAT} <= ids or data[end:end+len(tail)] != tail or any(data[end+len(tail):]):
            raise ValueError
        money.scan(data)
    except (ValueError, KeyError, IndexError, TypeError, RecursionError, money.SaveError) as exc:
        raise Fail('invalid_recovery_file') from exc

def sweep_recoveries(sessions):
    for leftover in sessions.glob('.recovery-*'):
        if leftover.is_dir() and not leftover.is_symlink():
            try:
                shutil.rmtree(leftover)
            except OSError as e:
                log('Could not remove what a recovery cut short left: %s' % e)

def copy_whole_dec(src, dst):
    dst.mkdir()
    for child in src.iterdir():
        if child.name.startswith(('.', 'tmp')) or (child.is_dir() and extracting(child)):
            continue
        target = dst / child.name
        try:
            if child.is_dir():
                shutil.copytree(child, target)
            else:
                shutil.copyfile(child, target)
        except (OSError, shutil.Error) as e:
            log('%s changed while it was copied for the recovery; left out (%s)' % (child.name, e))
            if target.is_dir():
                shutil.rmtree(target, ignore_errors=True)
            else:
                target.unlink(missing_ok=True)

def job_recover(name, selection_id, data):
    with LOCK:
        slot = slot_by_file(name)
        if not STATE['session']:
            raise Fail('no_session')
        if selection_id != STATE.get('selectionId'):
            raise Fail('selection_changed')
        if not slot:
            raise Fail('bad_slot')
        sess = Path(STATE['session'])
        owner, title, entry_id = STATE['user']['id'], STATE['title'], STATE['entryId']
    stage('recover_check')
    need_room('putting the file into the save', EDIT_MIN_FREE)
    if len(data) > (sess / 'orig' / name).stat().st_size:
        raise Fail('invalid_recovery_file')
    validate_recovery(data, slot_bytes(slot))
    data = money.repad(data)
    if slot['file'] == savedit.AUTOSAVE_FILE and len(data) > savedit.AUTOSAVE_MAX:
        raise Fail('save_autosave_too_big', '%d bytes, at most %d' % (len(data), savedit.AUTOSAVE_MAX), slot=slot['file'])
    if not backup_ready(sess, owner, title, entry_id):
        raise incomplete_backup(sess, owner, title, entry_id)
    if not slot.get('modified') and data == slot_bytes(slot):
        with LOCK:
            STATE['readyToUpload'] = True
        log('The selected slot already contains this file; reusing its local image.')
        stage('ready_to_upload')
        return
    sweep_recoveries(source_snapshot(sess).parent)
    with LOCK:
        pending = {s['file'] for s in STATE['slots'] if s.get('decrypt')}
    with tempfile.TemporaryDirectory(prefix='.recovery-', dir=source_snapshot(sess).parent) as scratch:
        dest = Path(scratch) / 'session'
        dest.mkdir()
        for folder in ('lib', 'orig', 'before-recovery', removedsaves.FOLDER):
            if (sess / folder).exists():
                shutil.copytree(sess / folder, dest / folder)
        if (sess / 'dec').exists():
            copy_whole_dec(sess / 'dec', dest / 'dec')
        for meta in ('download-entry.txt',):
            if (sess / meta).exists():
                shutil.copyfile(sess / meta, dest / meta)
        (dest / 'mod').mkdir()
        for suffix in (*SAVED_EDITS, SAVED_EDIT_DATE, ENCRYPT_PENDING):
            for meta in (sess / 'mod').glob('*' + suffix):
                if meta.name != name + suffix:
                    shutil.copyfile(meta, dest / 'mod' / meta.name)
                    other = sess / 'mod' / meta.name[:-len(suffix)]
                    if suffix == ENCRYPT_PENDING and other.is_dir():
                        shutil.copytree(other, dest / 'mod' / other.name)
        folder = dest / 'dec' / name
        before = dest / 'before-recovery' / name
        before.parent.mkdir(exist_ok=True)
        if not before.exists():
            shutil.copyfile(folder / slot['inner'], before)
        (folder / slot['inner']).write_bytes(data)
        recovered = read_slot(name, folder)
        mod = dest / 'mod' / name
        shutil.copytree(folder, mod)
        if encsave.fresh_revision_on():
            fresh_revision(mod, name, date_edited(mod, name))
        prepare_encrypt(mod, recovered)
        mark_encrypt(dest, recovered)
        if not backup_ready(dest, owner, title, entry_id):
            raise Fail('recovery_import_failed')
        with LOCK:
            if CANCEL.is_set() or selection_id != STATE.get('selectionId'):
                raise Fail('recovery_interrupted')
            recovery_root = source_snapshot(sess) / 'recoveries'
            recovery_root.mkdir(mode=0o700, exist_ok=True)
            final = recovery_root / secrets.token_hex(12)
            slots = [dict(recovered, modified=True, recovered=True, cloudRisk=False) if s['file'] == name else dict(s)
                     for s in STATE['slots']]
            for s in slots:
                there = dest / 'dec' / s['file']
                if s['file'] == name:
                    continue
                if s.get('decrypt'):
                    if there.exists():
                        shutil.rmtree(there)
                elif (s['file'] in pending or not there.is_dir()) and s.get('dir') and Path(s['dir']).is_dir():
                    if there.exists():
                        shutil.rmtree(there)
                    shutil.copytree(s['dir'], there)
            for s in slots:
                if not s.get('decrypt'):
                    s['dir'] = str(final / 'dec' / s['file'])
            for r in STATE.get('removedSaves') or []:
                s = r.get('slot')
                if s and not s.get('decrypt') and (dest / 'dec' / s['file']).is_dir():
                    s['dir'] = str(final / 'dec' / s['file'])
            (dest / 'recovery-source.json').write_text(json.dumps({
                'from': hashlib.sha256(str(sess).encode()).hexdigest()[:24], 'slot': name, 'created': round(time.time(), 3)}),
                encoding='utf-8')
            dest.rename(final)
            DECRYPTS['moved'][str(sess)] = str(final)
            remember_recovery(final)
            CACHE.clear()
            STATE.update(session=str(final), slots=slots, selectionId=secrets.token_hex(12), readyToUpload=True)
        try:
            for old in [p for p in recovery_copies(source_snapshot(final)) if p != final][2:]:
                shutil.rmtree(old)
        except OSError as exc:
            log('Could not remove an older recovery: %s' % exc)
    stage('ready_to_upload')

STASH_SKIP = ('upload', 'uploaded', 'send-ready', 'snapshot-sent')

def stash_edits():
    with LOCK:
        if JOB['status'] == 'running' or STATE.get('localEdit'):
            raise Fail('busy')
        sess = STATE.get('session')
        if not sess or not STATE.get('console') or not any(x.get('modified') for x in STATE.get('slots') or []):
            raise Fail('bad_slot')
        src = Path(sess)
        if src.parent.name != 'sessions':
            src = source_snapshot(src)
        root = console_dir() / 'sessions'
        t = time.time()
        while True:
            name = time.strftime('%Y%m%d-%H%M%S', time.localtime(t))
            if not (root / name).exists():
                break
            t += 1
    dest = root / name
    try:
        shutil.copytree(src, dest, ignore=lambda d, names: [n for n in names if Path(d) == src and n in STASH_SKIP])
        (dest / 'stashed-from.txt').write_text(src.name, 'utf-8')
    except Exception:
        shutil.rmtree(dest, ignore_errors=True)
        raise
    scans_changed()
    log('Your edits are kept in a copy of this download (%s). Open it from the downloads list to send them later.' % name)
    return {'id': name}

def job_restore(slot_file=None):
    sess = Path(STATE['session']); stage('importing', slotFile=slot_file)
    owner, title, entry = STATE['user']['id'], STATE['title'], STATE['entryId']
    if not backup_ready(sess, owner, title, entry, originals_only=True):
        raise incomplete_backup(sess, owner, title, entry, originals_only=True)
    targets = [s for s in STATE['slots'] if slot_file is None or s['file'] == slot_file]
    if not targets:
        raise Fail('bad_slot')
    if slot_file is None:
        targets += [r['slot'] for r in STATE.get('removedSaves') or [] if r.get('slot') and not r['slot'].get('decrypt')]
    for s in targets:
        if s['modified']:
            run_tool(['poc.dt_local_saves', 'import', str(sess / 'lib'), str(STATE['entryId']), s['file'], str(sess / 'orig' / s['file'])])
            for suffix in (*SAVED_EDITS, SAVED_EDIT_DATE, ENCRYPT_PENDING):
                (sess / 'mod' / (s['file'] + suffix)).unlink(missing_ok=True)
            before = sess / 'before-recovery' / s['file']
            if before.is_file():
                shutil.copyfile(before, Path(s['dir']) / s['inner'])
                original = read_slot(s['file'], Path(s['dir']))
                with LOCK:
                    s.update(original, recovered=False)
                    STATE['selectionId'] = secrets.token_hex(12)
                    CACHE.clear()
                before.unlink()
            with LOCK:
                s.update(modified=False, changes=[], applied=None, editedAt=None)
    for original in transfer_files(sess / 'orig'):
        if slot_file is not None and original.name != slot_file:
            continue
        live = sess / 'lib/Saves' / owner / title / original.name
        if not live.is_file() or not filecmp.cmp(live, original, shallow=False):
            run_tool(['poc.dt_local_saves', 'import', str(sess / 'lib'), str(entry), original.name, str(original)])
    if not backup_ready(sess, owner, title, entry):
        raise incomplete_backup(sess, owner, title, entry)
    with LOCK:
        STATE['readyToUpload'] = True
    stage('ready_to_upload')

def upload_network_hint(line):
    if not line.startswith('[network] '):
        return None
    try:
        event = json.loads(line[len('[network] '):])
    except ValueError:
        return None
    if not isinstance(event, dict) or event.get('issue') != 'local_ipv6':
        return None
    adapter = event.get('adapter')
    return {'code': 'local_ipv6', 'adapter': adapter if isinstance(adapter, str) else '',
            'platform': sys.platform}

def connection_note(line):
    m = re.search(r"\[(data|tcp)\] connection from \('([^']*)'", line)
    if not m:
        return '[%s] connection from the PS5' % ('data' if '[data]' in line.lower() else 'tcp')
    host = m[2].lower()
    return '[%s] connection from the PS5 over %s' % (m[1], 'IPv6' if ':' in host and not host.startswith('::ffff:') else 'IPv4')

SEARCH_LINE = re.compile(r'\[ddp\] \S+: srch\b')

def transfer_path_note(line):
    low = line.lower()
    if low.startswith('[compat] the ps5 asked for the newer console info'):
        return 'The PS5 asked for the newer kind of answer: its data comes over IPv6.'
    if low.startswith('[compat] ipv4 fallback'):
        return 'The PS5 asked for the newer kind of answer and got the older one (the IPv4 fallback): its data comes over IPv4.'
    if low.startswith('[compat] ipv4 send-back'):
        return 'The PS5 asked for the newer kind of answer and got the older one (IPv4 send-back): its data comes over IPv4.'
    if low.startswith('[compat] legacy console info'):
        return 'The PS5 got the older kind of answer: its data comes over IPv4.'
    if low.startswith(IPV4_SWITCH_IGNORED):
        return ('Send over IPv4 is on, but this PS5 asked over IPv6, so Save Garage answered over IPv6 as it would with '
                'the switch off (IPv4 answers are turned down by PS5s like this).')
    if low.startswith(IPV4_SWITCH_NO_IPV6):
        return ('Send over IPv4 is on and this PS5 asked over IPv6 (the newer kind of answer), but this computer has no '
                'IPv6 address on the network it uses for the PS5 (no global IPv6 address, and no link-local one), so it '
                'gets the IPv4 answer. PS5s like this usually turn it down (NW-102265-6).')
    if low.startswith(IPV4_SWITCH_UNREAD):
        return ('Send over IPv4 is on and this PS5 asked over IPv6, but this computer\'s network adapters couldn\'t be '
                'read, so it gets the IPv4 answer.')
    return None

IPV4_SWITCH_IGNORED = '[compat] send over ipv4 is on, but the ps5 asked over ipv6'
IPV4_SWITCH_NO_IPV6 = '[compat] send over ipv4 is on and the ps5 asked over ipv6, but this computer has no ipv6 address'
IPV4_SWITCH_UNREAD = '[compat] send over ipv4 is on and the ps5 asked over ipv6, and this computer\'s network adapters'

def ps5_answer(low):
    if not low.startswith('[compat] '):
        return None
    if low.startswith('[compat] the ps5 asked for the newer console info'):
        return 'newer'
    if low.startswith(('[compat] ipv4 fallback', '[compat] ipv4 send-back', '[compat] pinned ipv4 data address')):
        return 'older'
    if low.startswith('[compat] legacy console info'):
        return 'legacy'
    return None

def data_address_note(line):
    low = line.lower()
    m = re.match(r'\[compat\] console info advertises data address (ipv6 link-local|ipv6 local-only|ipv6|ipv4) \S+ '
                 r'port (\d+)$', low)
    if m:
        kind = {'ipv6 link-local': 'link-local IPv6', 'ipv6 local-only': 'local-only IPv6 (fd..)', 'ipv6': 'global IPv6',
                'ipv4': 'IPv4'}[m[1]]
        return 'The answer points the PS5 at this computer\'s %s address, port %s.' % (kind, m[2])
    m = re.match(r"\[compat\] advertising the ipv6 data address the ps5's last data connection reached \(([\w-]+)\)", low)
    if m:
        return 'The PS5 gets the same %s IPv6 address its last data connection reached.' % m[1]
    m = re.match(r'\[compat\] advertising a global ipv6 data address \((.*)\)$', low)
    if m:
        why = m[1].replace('the console', 'the PS5')
        if why == 'dt_advertise=global':
            why = 'Send over global IPv6 is on'
        return 'The PS5 gets this computer\'s global IPv6 address (%s).' % why
    if low.startswith('[compat] wanted a global ipv6 data address but found none'):
        return 'This computer has no global IPv6 address, so the PS5 gets its link-local one.'
    if low.startswith('[compat] this computer has no global ipv6 address'):
        return 'This computer has no global IPv6 address on the network the PS5 uses, only a link-local one.'
    m = re.match(r"\[compat\] the data connection reached this pc's ([\w-]+) ipv6 address", low)
    if m:
        return 'The data connection reached this computer\'s %s IPv6 address.' % m[1]
    if low.startswith('[compat] no data connection ') and 'after the ipv6 answer' not in low:
        return 'No data connection ' + line[len('[compat] no data connection '):].replace(' PC', ' computer') + '.'
    return None

def registry_note(line):
    m = re.match(r'\[data\] (no )?registry value for user=\S+ key=(0x[0-9a-f]+) type=(\d+)', line)
    if not m:
        return None
    return 'The PS5 asked for account registry value %s (type %s): %s' % (
        m[2], m[3], 'the download has none, sent empty' if m[1] else 'sent the one from the download')

NO_REGION_VALUE = re.compile(r'\[compat\] no registry value cmd=0xb5 .*\bkey=0x8c0\b')

UPLOAD_RECEIPT_WAIT = 120
UPLOAD_STALL = 900
UPLOAD_STALL_FILES = 1800
UPLOAD_SETTLE = 120
UPLOAD_IDLE = 1200
UPLOAD_WAITS = ('waiting_console', 'console_connected')
ECHO_LINES = ('[data] echo request:', '[data] echo stopped:', '[data] echo done:')
UNSUPPORTED_REQUEST = ('[compat] unsupported control request ', '[compat] unsupported data request ',
                       '[compat] no registry value ')

def receipt_name(path):
    return re.split(r'[\\/]', str(path).strip())[-1]

def receipt_mismatch(path, got, want):
    if want is None:
        return '%s: %d bytes arrived, not one of the files sent' % (receipt_name(path), got)
    return '%s: %d bytes arrived, %d expected' % (receipt_name(path), got, want)

def receipts_short(files, total, missing):
    names = sorted(receipt_name(p) for p in missing)
    if not names:
        return '%d of %d files arrived; the PS5 didn\'t finish the transfer' % (files, total)
    more = ' and %d more' % (len(names) - 4) if len(names) > 4 else ''
    return '%d of %d files arrived; missing %s%s' % (files, total, ', '.join(names[:4]), more)

LISTENER_TAG = '[ddp] search port'
_IPV4 = re.compile(r'\b\d{1,3}(?:\.\d{1,3}){3}\b')

def listener_note(line, console_ip=''):
    line = DT_PROMPT.sub('', line.strip())
    if not line.startswith(LISTENER_TAG):
        return None

    def address(m):
        ip = m[0]
        if console_ip and ip == console_ip:
            return 'PS5'
        try:
            a = ipaddress.ip_address(ip)
        except ValueError:
            return ip
        return 'a public address' if a.is_global else ip
    text = _IPV4.sub(address, line[len('[ddp] '):])
    return text.replace('the PS5 at PS5', 'the PS5')

def idle_detail(minutes, seen):
    got = {'search': 'the PS5 searched for Save Garage but never connected',
           'control': 'the PS5 connected, but never opened the data connection',
           'data': 'the PS5 opened the data connection, then stopped'}.get(seen, 'no PS5 connected')
    return 'nothing from the PS5 for %d min; %s' % (minutes, got)

def upload_fallback_event(line):
    if not line.startswith('[fallback] '):
        return None
    try:
        event = json.loads(line[len('[fallback] '):])
    except ValueError:
        return None
    return event if isinstance(event, dict) and event.get('issue') == 'ipv6_stall' else None

def upload_settings_refused(line):
    if not line.startswith('[refused] '):
        return None
    try:
        event = json.loads(line[len('[refused] '):])
    except ValueError:
        return None
    return event if isinstance(event, dict) and event.get('issue') == 'console_settings_ticked' else None

def ipv4_remembered(c):
    table = CFG.get('sendIpv4')
    rec = table.get((c or {}).get('hostId') or '') if isinstance(table, dict) else None
    return rec if isinstance(rec, dict) else None

def remember_ipv4(c, worked=False):
    host = (c or {}).get('hostId')
    if not host:
        return
    with LOCK:
        cur = dict(CFG.get('sendIpv4') or {}) if isinstance(CFG.get('sendIpv4'), dict) else {}
        old = cur.get(host) if isinstance(cur.get(host), dict) else {}
        cur[host] = {'at': old.get('at') or int(time.time()), 'worked': bool(worked or old.get('worked'))}
    try:
        save_config(sendIpv4=cur)
    except (Fail, OSError):
        CFG['sendIpv4'] = cur

def forget_ipv4(c):
    host = (c or {}).get('hostId')
    if not host or ipv4_remembered(c) is None:
        return False
    with LOCK:
        cur = {k: v for k, v in (CFG.get('sendIpv4') or {}).items() if k != host}
    try:
        save_config(sendIpv4=cur) if cur else save_config(remove=('sendIpv4',))
    except (Fail, OSError):
        CFG['sendIpv4'] = cur
    return True

NO_GLOBAL_IPV6 = ('[compat] this computer has no global ipv6 address',
                  '[compat] wanted a global ipv6 data address but found none')

def ipv6_answer(c):
    table = CFG.get('ipv6Answer')
    rec = table.get((c or {}).get('hostId') or '') if isinstance(table, dict) else None
    return rec if isinstance(rec, dict) else None

def remember_ipv6_answer(c, link_local):
    host = (c or {}).get('hostId')
    if not host or link_local not in ('stalled', 'reached'):
        return
    with LOCK:
        cur = dict(CFG.get('ipv6Answer') or {}) if isinstance(CFG.get('ipv6Answer'), dict) else {}
        old = cur.get(host) if isinstance(cur.get(host), dict) else None
        if old is None and link_local == 'reached':
            return
        rec = dict(old or {'at': int(time.time())})
        rec['linkLocal'] = link_local
        if rec == old:
            return
        cur[host] = rec
    try:
        save_config(ipv6Answer=cur)
    except (Fail, OSError):
        CFG['ipv6Answer'] = cur

GLOBAL_IPV6 = ipaddress.ip_network('2000::/3')
_IPV6_SEEN = {}

def interface_addresses():
    if NETIFS:
        try:
            import netifs
            return {name: [a.address for a in rows] for name, rows in netifs.addresses().items()}
        except (ImportError, OSError, AttributeError):
            pass
    try:
        import psutil
        import socket
        return {name: [a.address for a in rows if a.family in (socket.AF_INET, socket.AF_INET6)]
                for name, rows in psutil.net_if_addrs().items()}
    except (ImportError, OSError):
        return None

def computer_ipv6(host, ttl=15.0):
    now = time.monotonic()
    hit = _IPV6_SEEN.get(host)
    if hit and now - hit[0] < ttl:
        return hit[1]
    out = None
    try:
        import socket
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as r:
            r.connect((host, 1006))
            mine = ipaddress.ip_address(r.getsockname()[0])
        for name, rows in (interface_addresses() or {}).items():
            ips = []
            for text in rows:
                try:
                    ips.append(ipaddress.ip_address(str(text).split('%')[0]))
                except ValueError:
                    continue
            if mine not in ips:
                continue
            v6 = [a for a in ips if a.version == 6]
            out = {'adapter': str(name),
                   'global': any(a in GLOBAL_IPV6 for a in v6),
                   'linkLocal': any(a.is_link_local for a in v6)}
            break
    except (OSError, ValueError, TypeError):
        out = None
    _IPV6_SEEN[host] = (now, out)
    return out

def ipv6_path(c):
    rec = ipv6_answer(c)
    if not rec or rec.get('linkLocal') != 'stalled' or not (c or {}).get('host'):
        return None
    net = computer_ipv6(c['host'])
    if not net or net['global']:
        return None
    return {'adapter': net['adapter']}

def global_advertise_ok(net):
    return not (net is not None and not net.get('global'))

def stall_detail(minutes, files, total, echo_done, catalogue):
    after = ('file %d of %d' % (files, total) if files else 'the speed check (echo done)' if echo_done
             else 'the transfer catalogue' if catalogue else 'the data connection opened')
    return 'nothing from the PS5 for %d min after %s; %d of %d files arrived' % (minutes, after, files, total)

def upload_lines(stream, deadline):
    events = queue.SimpleQueue()

    def pump():
        try:
            for line in stream:
                events.put(line)
        finally:
            events.put(None)

    threading.Thread(target=pump, daemon=True).start()
    while True:
        until = deadline()
        timeout = max(0., until - time.monotonic()) if until is not None else None
        try:
            line = events.get(timeout=timeout)
        except queue.Empty:
            return
        if line is None:
            return
        yield line

def b2_request_type(line):
    m = re.match(r'\[data\] body \(\d+ bytes\): ([0-9a-fA-F]{8,})$', line.strip())
    if not m:
        return None
    try:
        return struct.unpack_from('<I', bytes.fromhex(m[1][:8]), 0)[0]
    except (ValueError, struct.error):
        return None

def prepare_overwrite_upload(meta_db, manifest_path, now=None):
    now_ts = int(time.time() if now is None else now)
    meta_db = Path(meta_db)
    manifest_path = Path(manifest_path)
    doc = json.loads(manifest_path.read_text('utf-8'))

    old_times = []
    db = sqlite3.connect(str(meta_db))
    try:
        for (ts,) in db.execute('SELECT last_modified_time FROM users_savedata_tbl'):
            if isinstance(ts, int) and savetimes.EARLIEST <= ts < savetimes.LATEST:
                old_times.append(ts)
    finally:
        db.close()

    for entry in doc.values():
        if not isinstance(entry, dict):
            continue
        for item in entry.get('files') or ():
            hdr_hex = item.get('header')
            if not isinstance(hdr_hex, str):
                continue
            try:
                hdr = bytes.fromhex(hdr_hex)
            except ValueError:
                continue
            if len(hdr) == savetimes.HEADER_SIZE and struct.unpack_from('<I', hdr, 0)[0] == savetimes.HEADER_MAGIC:
                t = struct.unpack_from('<Q', hdr, savetimes.HEADER_MTIME)[0]
                if savetimes.EARLIEST <= t < savetimes.LATEST:
                    old_times.append(t)

    old_max = max(old_times) if old_times else 0
    new_ts = now_ts if now_ts > old_max else old_max + 1
    if new_ts >= savetimes.LATEST:
        new_ts = savetimes.LATEST - 1

    db = sqlite3.connect(str(meta_db))
    try:
        db.execute('PRAGMA journal_mode = DELETE')
        db.execute(
            'UPDATE users_savedata_tbl SET last_modified_time = ?, already_exists = 0, upload_setting = 0',
            (new_ts,),
        )
        db.execute('UPDATE user_info_tbl SET savedata_auto_upload = 0, savedata_auto_sync = 0')
        db.execute('UPDATE device_info_tbl SET device_id = ?', (secrets.token_hex(16),))
        db.commit()
    finally:
        db.close()

    updated_headers = 0
    for entry in doc.values():
        if not isinstance(entry, dict):
            continue
        for item in entry.get('files') or ():
            hdr_hex = item.get('header')
            if not isinstance(hdr_hex, str):
                continue
            try:
                hdr = bytearray.fromhex(hdr_hex)
            except ValueError:
                continue
            if len(hdr) != savetimes.HEADER_SIZE or struct.unpack_from('<I', hdr, 0)[0] != savetimes.HEADER_MAGIC:
                continue
            struct.pack_into('<Q', hdr, savetimes.HEADER_MTIME, new_ts)
            for off in (0xC0, 0xE0):
                t = struct.unpack_from('<Q', hdr, off)[0]
                if savetimes.EARLIEST <= t < savetimes.LATEST:
                    struct.pack_into('<Q', hdr, off, new_ts)
            item['header'] = hdr.hex()
            updated_headers += 1

    tmp = manifest_path.with_name(manifest_path.name + '.overwrite.tmp')
    tmp.write_text(json.dumps(doc, indent=2) + '\n', 'utf-8')
    os.replace(tmp, manifest_path)
    return old_max or None, new_ts, updated_headers

def match_renewed_times(sess, meta_db, manifest_path, now=None):
    limit = int(time.time() if now is None else now)
    manifest_path = Path(manifest_path)
    doc = json.loads(manifest_path.read_text('utf-8'))
    done = {}
    for entry in doc.values():
        for item in (entry.get('files') or ()) if isinstance(entry, dict) else ():
            name = item.get('file')
            if not isinstance(name, str) or name in ('', '.', '..') or '/' in name or '\\' in name:
                continue
            try:
                hdr = bytearray.fromhex(item['header'])
                info = encsave.revision_of((Path(sess) / 'mod' / name / 'sce_sys' / 'param.sfo').read_bytes())
            except (OSError, KeyError, TypeError, ValueError, encsave.EncSaveError):
                continue
            if not info or len(hdr) != savetimes.HEADER_SIZE or struct.unpack_from('<I', hdr, 0)[0] != savetimes.HEADER_MAGIC:
                continue
            new, old = info['mtime'], struct.unpack_from('<Q', hdr, savetimes.HEADER_MTIME)[0]
            if not savetimes.EARLIEST <= old < new <= limit:
                continue
            struct.pack_into('<Q', hdr, savetimes.HEADER_MTIME, new)
            for off in (0xC0, 0xE0):
                if savetimes.EARLIEST <= struct.unpack_from('<Q', hdr, off)[0] < new:
                    struct.pack_into('<Q', hdr, off, new)
            item['header'] = hdr.hex()
            done[name] = new
    if done:
        db = sqlite3.connect(str(meta_db))
        try:
            newest = max(done.values())
            db.execute('PRAGMA journal_mode = DELETE')
            db.execute('UPDATE users_savedata_tbl SET last_modified_time = ? WHERE last_modified_time < ?', (newest, newest))
            db.commit()
        finally:
            db.close()
        tmp = manifest_path.with_name(manifest_path.name + '.times.tmp')
        tmp.write_text(json.dumps(doc, indent=2) + '\n', 'utf-8')
        os.replace(tmp, manifest_path)
    return done

def encrypt_for_send(sess):
    todo = pending_encrypts(sess)
    stage('encrypting' if todo else 'preparing', encrypts=len(todo))
    if todo:
        if not backup_ready(sess, STATE['user']['id'], STATE['title'], STATE['entryId'], originals_only=True):
            raise incomplete_backup(sess, STATE['user']['id'], STATE['title'], STATE['entryId'], originals_only=True)
        encrypt_pending(sess)
        stage('preparing', slotFile=None, slotIndex=None, slotCount=None)
    if not backup_ready(sess, STATE['user']['id'], STATE['title'], STATE['entryId']):
        raise incomplete_backup(sess, STATE['user']['id'], STATE['title'], STATE['entryId'])
    return len(todo)

def copy_ready(sess, target):
    try:
        lib = sess / 'lib'
        m = json.loads((sess / 'copies' / target / 'copy.json').read_text('utf-8'))
        doc = json.loads((lib / 'Transfer-Metadata' / 'manifest.json').read_text('utf-8'))
        rows = doc[str(STATE['entryId'])]['files']
        if not rows or m.get('source') != [r['sha256'] for r in rows] or str(m.get('entry')) not in doc:
            return False
        return m.get('account') == sfo_account_of(lib / 'Transfer-Metadata' / 'metadata.db', target)
    except (OSError, ValueError, KeyError, TypeError, AttributeError, sqlite3.Error, Fail):
        return False

def send_prep_state():
    if not STATE.get('session') or STATE.get('localEdit') or not STATE.get('user'):
        return None
    sess = Path(STATE['session'])
    try:
        pending = len(pending_encrypts(sess))
    except OSError:
        pending = 0
    own = str(STATE['user'].get('id', '')).lower()
    others = [u['id'] for u in STATE.get('users') or [] if str(u.get('id', '')).lower() != own]
    return {'pending': pending, 'copies': [u for u in others if (sess / 'copies' / u / 'copy.json').is_file() and copy_ready(sess, u)]}

def job_send_prep(target=None):
    sess = Path(STATE['session'])
    need_room('getting the saves ready to send', EDIT_MIN_FREE)
    encrypt_for_send(sess)
    user = STATE['user']
    if target and target.lower() != str(user['id']).lower():
        copy_to_user(sess, sess / 'lib', STATE['entryId'], target.lower())
    mark_send_ready(sess)
    stage('send_ready', slotFile=None, slotIndex=None, slotCount=None)

def job_upload(target=None, ipv4=False, global_ipv6=False, overwrite=False):
    c = STATE['console']; sess = Path(STATE['session']); lib = sess / 'lib'; up = sess / 'upload'; up.mkdir(exist_ok=True)
    keys = key_service_state()
    if not keys['ready'] and not (G.holds() and keys['why'] in KEY_GATE_WAITS):
        raise Fail('key_service_busy', keys['why'] + (' %d s' % keys['seconds'] if keys['seconds'] else ''))
    need_room('sending the saves back', EDIT_MIN_FREE)
    encrypt_for_send(sess)
    mark_send_ready(sess)
    user, entry_id = STATE['user'], STATE['entryId']
    if target and target.lower() != str(user['id']).lower():
        entry_id, user = copy_to_user(sess, lib, entry_id, target.lower())
    assets = send_assets(sess, lib, entry_id, up)
    if overwrite and assets != lib:
        log('Try replacing without deleting is on: a save taken out of this send may stay on the PS5. Delete the GTA VI save on '
            'the PS5 first to be sure it goes.')
    run_tool(['poc.dt_metadata', '--output', str(up / 'generated-metadata.db'), '--user-id', user['id'], '--assets', str(assets),
              '--user-name', user['name'], '--manifest-output', str(up / 'generated-upload-manifest.json'),
              '--source', str(lib / 'Transfer-Metadata' / 'metadata.db'), '--entry-id', str(entry_id)])
    for name, at in match_renewed_times(sess, up / 'generated-metadata.db', up / 'generated-upload-manifest.json').items():
        log('Save time of %s: the transfer carries the renewed one too (Experimental): %s.' % (name, savetimes.iso(at)))
    if overwrite:
        old_ts, new_ts, hdr_count = prepare_overwrite_upload(
            up / 'generated-metadata.db', up / 'generated-upload-manifest.json'
        )
        log('Replace without deleting is on (Experimental): stamped current time %s (was %s), cleared auto-sync flags, and updated %d file headers with a fresh source device ID.'
            % (savetimes.iso(new_ts) or str(new_ts), savetimes.iso(old_ts) or 'none', hdr_count))
    manifest = json.loads((up / 'generated-upload-manifest.json').read_text('utf-8'))
    expected = {(str(key), row['path']): int(row['size']) for key, entry in manifest.items() for row in entry['files']}
    total = len(expected)
    completed = set()
    if not total:
        raise Fail('upload_incomplete', 'empty manifest')
    env = {'DT_METADATA': str(up / 'generated-metadata.db'), 'DT_ASSETS': str(assets), 'DT_MANIFEST': str(up / 'generated-upload-manifest.json'),
           'DT_UPLOAD_KIND': 'save', 'DT_LOG': str(up / 'dt-source.log'), 'DT_PAIRING_PREFIX': str(prefix_path()), 'DT_EXPECTED_HOST_ID': c['hostId'],
           'DT_AUTO_POWER': '1', 'DT_PORT': str(DT_PORTS['command']), 'DT_DATA_PORT': str(DT_PORTS['data']),
           'DT_DISCOVERY_PORT': str(DT_PORTS['discovery']), "DT_HOST_NAME": "Save Garage",
           'DT_ORACLE_HOST': '127.0.0.1', 'DT_ORACLE_PORT': str(relay().port), 'DT_SYSTEM_VERSION': c['firmware']}
    if sys.platform.startswith('linux'):
        env['DT_CONSOLE_HOST'] = c['host']
    if not INPROC:
        env['DT_EXIT_ON_EOF'] = '1'
    if DT_ANNOUNCE:
        env['DT_CONSOLE_IP'] = c['host']
    elif reach_out_after():
        env.update(DT_CONSOLE_IP=c['host'], DT_ANNOUNCE_AFTER=str(reach_out_after()))
    registry = account_registry(sess, user['id'])
    if registry:
        env['DT_USER_REGISTRY'] = str(registry)
    remembered = ipv4_remembered(c)
    auto_ipv4 = bool(remembered) and not ipv4 and not global_ipv6
    if auto_ipv4:
        ipv4 = True
        log('Sending over IPv4 for this PS5: an earlier send over IPv6 got no data connection from it, so Save Garage '
            'remembers IPv4 for it. Turn off Send over IPv4 on the Send back step to try IPv6 again.')
    elif ipv4:
        env['DT_V6_FIRST'] = '1'
        log('IPv4 send-back is on (Experimental): a PS5 that asks for the older kind of answer gets its data over IPv4. '
            'A PS5 that asks over IPv6 gets the IPv6 answer when this computer has an IPv6 address on that network.')
    if ipv4:
        env['DT_FORCE_LEGACY'] = '1'
    net = computer_ipv6(c['host']) if global_ipv6 and c.get('host') else None
    if global_ipv6 and global_advertise_ok(net):
        env['DT_ADVERTISE'] = 'global'
        log('Send over global IPv6 is on (Experimental): the PS5 is pointed at this computer’s global IPv6 address for the save data.')
    elif global_ipv6:
        log('Send over global IPv6 is on, but this computer has no main (global) IPv6 address on the network adapter it '
            'uses for the PS5 (%s), so it would point the PS5 at an address it can’t reach. Save Garage is using its '
            'normal answer instead. For global IPv6 to work, the router or a phone hotspot has to give this computer a '
            'global IPv6 address on that network.' % (net.get('adapter') if net else 'unknown adapter'))
        if DT_ADVERTISE:
            env['DT_ADVERTISE'] = DT_ADVERTISE
            log('Send-back data address pinned to %s (SAVEGARAGE_DT_ADVERTISE).' % DT_ADVERTISE)
    elif DT_ADVERTISE:
        env['DT_ADVERTISE'] = DT_ADVERTISE
        log('Send-back data address pinned to %s (SAVEGARAGE_DT_ADVERTISE).' % DT_ADVERTISE)
    before = ipv6_path(c)
    if before:
        log('This PS5 asked for the newer kind of answer before (its data over IPv6) and did not fetch the save from this '
            'computer\'s link-local IPv6 address, and this computer still has no global IPv6 address on the network '
            'adapter it uses for the PS5 (%s). PS5s like this have turned the older IPv4 answer down too (NW-102265-6). '
            'What is known to work: IPv6 turned on in the router, or a phone hotspot that gives IPv6.' % before['adapter'])
    key_gate_wait()
    env.update(oracle_env())
    line_reserve('upload')
    t0 = time.monotonic()
    slotreuse.invalidate_group(console_dir() / 'sessions')
    end_leftover_send_tools()
    p = spawn(['poc.dt_source'], env=env)
    if not INPROC:
        sendtool.remember(DATA, p)
    stage('waiting_console')
    files = 0; finished = False
    closed = False
    drain_until = None
    progress_at = None
    streaming = False
    echo_done = got_catalogue = False
    pending_94 = False

    def stall_at():
        return None if progress_at is None else progress_at + (UPLOAD_STALL_FILES if streaming else UPLOAD_STALL)

    idle_at = time.monotonic()
    seen = None

    def idle_due():
        return idle_at + UPLOAD_IDLE if progress_at is None and drain_until is None else None

    def keyless():
        if files or data_seen or progress_at is not None or drain_until is not None:
            return []
        tried = list(relay().derivations.since(t0))
        return tried if tried and all(d.answered is False for d in tried) else []

    def gave_up_due():
        return idle_at + KEYS_GAVE_UP if keyless() else None

    all_at = None

    def settle_due():
        if all_at is None or (closed and finished and files == total):
            return None
        if files != total and streaming:
            return None
        return max(all_at, progress_at or 0.0) + UPLOAD_SETTLE

    def deadline():
        times = [t for t in (drain_until, stall_at(), idle_due(), gave_up_due(), settle_due()) if t is not None]
        return min(times) if times else None
    fell_back = False
    v4_answered = False
    waiting_for_data = False
    data_seen = False
    no_global_ipv6 = False
    no_global_known = False
    link_local_answer = False
    v4_card = None

    def no_global_card():
        nonlocal no_global_ipv6
        if not no_global_ipv6:
            no_global_ipv6 = True
            log('The PS5 asked for the save over IPv6 (the newer kind of answer), and this computer has no global IPv6 '
                'address on the network it uses for the PS5, only a link-local one the PS5 is not reaching. PS5s that '
                'ask for this have turned the older IPv4 answer down too (NW-102265-6), so Send over IPv4 rarely helps '
                'here. Nothing is lost: the save stays on this computer. What is known to work: IPv6 turned on in the '
                'router, or a phone hotspot that gives IPv6, then Send over your main IPv6 address.')
        hint = {'code': 'ipv6_no_global', 'platform': sys.platform}
        if fell_back:
            hint['ipv4Tried'] = True
        stage('waiting_console', hint=hint)
    unsupported = False
    no_region = False
    other_account = None
    account_said = None
    disconnects = 0
    searched = False
    pending_b2 = False
    catalogue_sent = False
    stat_seen = False
    transfer_logged = False
    denied = None
    bind_busy = None
    in_traceback = False
    for line in upload_lines(p.stdout, deadline):
        line = line.rstrip(); low = line.lower()
        if line and not low.startswith('[ddp]'):
            idle_at = time.monotonic()
        if in_traceback and line[:1].isspace():
            log(line.strip())
            continue
        in_traceback = 'traceback (most recent call last)' in low
        refused = send_denied(line)
        if refused and (denied is None or denied['kind'] == 'unknown' != refused['kind']):
            denied = refused
            log('The send tool on this computer was refused: %s' % denied_words(refused))
        if refused and DT_PROMPT.sub('', low).startswith(DT_SETUP):
            continue
        busy_port = setup_busy(line)
        if busy_port:
            bind_busy = busy_port
            log('The send tool could not open %s: it is already in use on this computer.' % port_words(busy_port))
            continue
        if seen is None and SEARCH_LINE.match(low):
            seen = 'search'
        if '[tcp] connection from' in low and seen in (None, 'search'):
            seen = 'control'
        if '[data] connection from' in low:
            seen = 'data'
        answer = ps5_answer(low)
        with LOCK:
            JOB['ps5'] = seen
            if answer:
                JOB['ps5Answer'] = answer
        if (low.startswith('[data] ') and not low.startswith(('[data] session ended', '[data] connection ended'))
                or 'gfp5 file complete' in low):
            progress_at = time.monotonic()
            if low.startswith('[data] echo done'):
                echo_done = True
        if low.startswith('[cmd] 0x94 '):
            pending_94 = True
        elif pending_94 and low.startswith('[cmd] body: '):
            pending_94 = False
            log('The PS5 ended the transfer session (0x94, body %s).' % line[len('[cmd] body: '):].strip()[:32])
        elif low.startswith('[cmd] '):
            pending_94 = False
        if low.startswith('[data] cmd='):
            pending_b2 = low.startswith('[data] cmd=0xb2 ')
        elif pending_b2 and low.startswith('[data] body ('):
            pending_b2 = False
            ftype = b2_request_type(line)
            if ftype == 1 and not catalogue_sent:
                catalogue_sent = got_catalogue = True
                log('The PS5 downloaded the transfer catalogue.')
            elif ftype == 3 and not stat_seen:
                stat_seen = True
                log('The PS5 requested save file headers before transferring.')
        if low.startswith(UNSUPPORTED_REQUEST):
            unsupported = True
            no_region = no_region or bool(NO_REGION_VALUE.match(low))
            log(line)
        if low.startswith('[pairing] cached console approval'):
            who = transfer_account(lib)
            target_id = str(user['id']).lower()
            if who and target_id in who[1]:
                runs_as = who[0].get('id')
                other_account = None if runs_as == target_id else {'signedIn': who[0].get('name')}
                said = ('the account the saves go to' if not other_account else
                        'another user of this PS5, not the one the saves go to' if runs_as else
                        'an account this download does not know, not the one the saves go to')
                if said != account_said:
                    account_said = said
                    log('Data Transfer on the PS5 runs as %s.' % said)
        refusal = upload_settings_refused(line)
        if refusal is not None:
            sent = files or (refusal.get('files') if isinstance(refusal.get('files'), int) else 0)
            log('The PS5 asked for its console settings (%s on the %s connection): Console Settings is ticked in Data '
                'Transfer. Save Garage never sends console settings, so it sent none and ended the transfer%s.'
                % (refusal.get('cmd') or '0xb4', refusal.get('channel') or 'data',
                   ' after %d of %d save files had gone across' % (min(sent, total), total) if sent else
                   ', before any save file'))
            raise Fail('console_settings_ticked', '%s on the %s connection, %d of %d files sent'
                       % (refusal.get('cmd') or '0xb4', refusal.get('channel') or 'data', min(sent, total), total),
                       info={'afterFiles': bool(sent), 'files': min(sent, total), 'total': total})
        event = upload_fallback_event(line)
        if event is not None:
            secs, where = event.get('seconds') or 20, {'global': 'global', 'local-only': 'local-only (fd..)'}.get(
                event.get('advertised'), 'link-local')
            waiting_for_data = False
            if where != 'global' and not data_seen:
                remember_ipv6_answer(c, 'stalled')
            if event.get('to') == 'ipv4':
                fell_back = True
                remember_ipv4(c)
                log('No data connection came %d s after the PS5 was told to fetch the save over IPv6 (this computer\'s '
                    '%s address). Save Garage ended that try and switched this send to IPv4, and remembers IPv4 for '
                    'this PS5. If the PS5 shows an error, pick Save Garage on it again.' % (secs, where))
                if no_global_known:
                    no_global_card()
                else:
                    stage('waiting_console', hint={'code': 'ipv4_fallback', 'platform': sys.platform})
            else:
                log('No data connection came %d s after the PS5 was told to fetch the save over IPv6 (this computer\'s '
                    '%s address), and the PS5 did not reach this computer over IPv4, so there is no IPv4 address to '
                    'switch to.' % (secs, where))
                if no_global_known:
                    no_global_card()
                else:
                    stage('waiting_console', hint={'code': 'ipv6_data_unreached', 'platform': sys.platform})
            continue
        if low.startswith('[compat] console info advertises data address ipv4 '):
            v4_answered = True
        if low.startswith('[compat] console info advertises data address '):
            link_local_answer = low.startswith(('[compat] console info advertises data address ipv6 link-local ',
                                                '[compat] console info advertises data address ipv6 local-only '))
            if low.startswith('[compat] console info advertises data address ipv6 ') and not link_local_answer:
                no_global_known = False
        if 'asked for the newer console info' in low and low.startswith('[compat] '):
            if no_global_ipv6 and not data_seen:
                no_global_card()
        if low.startswith(("[compat] the data connection reached this pc's link-local",
                           "[compat] the data connection reached this pc's local-only")):
            remember_ipv6_answer(c, 'reached')
        if low.startswith(NO_GLOBAL_IPV6[0]):
            no_global_known = True
        if low.startswith(IPV4_SWITCH_NO_IPV6) and not files:
            v4_card = {'code': 'ipv4_no_ipv6', 'platform': sys.platform}
            with LOCK:
                JOB['hint'] = v4_card
        elif low.startswith(IPV4_SWITCH_IGNORED):
            v4_card = None
        if (low.startswith('[compat] no data connection ') and not data_seen
                and ('after the answer: it advertised a link-local' in low
                     or 'after the answer: it advertised a local-only' in low)):
            remember_ipv6_answer(c, 'stalled')
            if no_global_known:
                no_global_card()
        hint = upload_network_hint(line)
        if hint:
            stage('waiting_console', hint=hint)
            log('The console connection needs a local IPv6 address. Waiting for reconnection.')
            continue
        if not searched and SEARCH_LINE.match(low):
            searched = True
            log('The PS5 searched for Save Garage.')
        if 'srch' in low or not line:
            continue
        note = listener_note(line, c['host'])
        if note:
            log(note)
            continue
        note = transfer_path_note(line) or data_address_note(line)
        if note:
            log(note)
        if not data_seen and low.startswith(NO_GLOBAL_IPV6[1]):
            no_global_known = True
            no_global_card()
        if '[data] connection from' in low or '[tcp] connection from' in low:
            log(connection_note(line))
        note = registry_note(line)
        if note:
            log(note)
        if low.startswith(ECHO_LINES):
            log(line[len('[data] '):])
        if 'session ended' in low or 'connection ended' in low or 'traceback' in low or 'error' in low:
            refused_key_request(t0, upload=True)
        if 'could not read windows network adapters' in low:
            raise Fail('adapter_query_failed', line)
        if 'psutil package is missing' in low:
            raise Fail('tool_failed', line)
        if '[compat] the ps5 asked for the newer console info' in low:
            waiting_for_data = not data_seen
        elif '[data] connection from' in low:
            data_seen = True
            waiting_for_data, disconnects, no_global_ipv6 = False, 0, False
            if (fell_back or auto_ipv4) and 'over IPv4' in connection_note(line):
                remember_ipv4(c, worked=True)
                if fell_back:
                    log('The PS5 opened its data connection over IPv4 after the switch.')
            stage('console_connected', hint=v4_card)
        elif waiting_for_data and not files and '[cmd] session ended: connection closed' in low:
            waiting_for_data = False
            disconnects += 1
            if link_local_answer:
                remember_ipv6_answer(c, 'stalled')
                if no_global_known:
                    no_global_card()
            if disconnects >= 2 and not no_global_ipv6:
                stage('waiting_console', hint={'code': 'ipv6_data_unreached', 'platform': sys.platform})
                log('The console reconnected without opening the IPv6 data connection (TCP 1005).')
        if '[tcp] connection from' in low:
            if files == total and finished:
                log('The PS5 connected again after every file had arrived and it had finished the transfer (it most '
                    'likely restarted).')
                continue
            if (files or finished or closed) and not (finished and files == total):
                completed.clear()
                files, finished, closed = 0, False, False
                streaming = False
                with LOCK:
                    JOB['progress'] = {'files': 0, 'total': total}
            pending_b2 = False
            catalogue_sent = False
            stat_seen = False
            transfer_logged = False
            drain_until = None
            if disconnects < 2:
                stage('console_connected', hint=v4_card)
        elif 'gfp5 id=' in low and ' path=' in low and files == 0:
            if ' type=3 ' in low:
                if not stat_seen:
                    stat_seen = True
                    log('The PS5 requested save file headers before transferring.')
            else:
                if overwrite and not transfer_logged:
                    transfer_logged = True
                    log('The PS5 accepted the catalogue and started transferring save files.')
                unsupported = no_region = False
                streaming = True
                stage('transferring', hint=None, keyBusy=False)
        elif drain_until is not None and '[data] gfp5 chunk' in low:
            drain_until = time.monotonic() + UPLOAD_RECEIPT_WAIT
        elif 'gfp5 file complete' in low:
            match = re.search(r'GFP5 file complete id=(\d+) bytes=(\d+) path=(.+)$', line)
            if not match:
                continue
            key = (match[1], match[3])
            if expected.get(key) != int(match[2]):
                raise Fail('upload_incomplete', receipt_mismatch(match[3], int(match[2]), expected.get(key)))
            if key not in completed:
                completed.add(key)
                files = len(completed)
                streaming = True
                if files == total and all_at is None:
                    all_at = time.monotonic()
                if closed and not (finished and files == total):
                    if drain_until is None:
                        stage('waiting_receipts', hint=None)
                    drain_until = time.monotonic() + UPLOAD_RECEIPT_WAIT
                elif files == 1:
                    stage('transferring', hint=None, keyBusy=False)
            with LOCK:
                JOB['progress'] = {'files': files, 'total': total}
        elif 'response complete cmd=0xb3' in low:
            finished = True
        elif 'response complete cmd=0x94' in low:
            closed = True
            if files and not (finished and files == total):
                stage('waiting_receipts', hint=None)
                drain_until = time.monotonic() + UPLOAD_RECEIPT_WAIT
            elif not files:
                with LOCK:
                    network_hint = isinstance(JOB.get('hint'), dict)
                if not network_hint:
                    why = None
                    if no_region:
                        why = {'why': 'region'}
                        log('This PS5 asked for a detail of the account that only a PS5 sold for Japan asks for (0x8c0), '
                            'and no download from it has that detail for this user. That is the most likely reason it '
                            'stopped, not a save left on it. Check that the user is signed in to PlayStation Network, '
                            'start a download once (even if no save is found), then send back again.')
                    elif other_account and (catalogue_sent or stat_seen):
                        why = {'why': 'account', 'signedIn': other_account['signedIn'], 'sendTo': user['name']}
                        log('Data Transfer runs as another account than the one the saves go to. That may be why the PS5 '
                            'stopped: switch to that user on the PS5, then start Data Transfer again.')
                    if overwrite and not unsupported and (catalogue_sent or stat_seen):
                        hint_code = 'upload_overwrite_rejected'
                        if stat_seen:
                            log('Replace without deleting: the PS5 read the catalogue and save headers, then stopped before transferring files (0 of %d).' % total)
                        else:
                            log('Replace without deleting: the PS5 downloaded the catalogue and stopped without requesting save files (0 of %d).' % total)
                    elif not unsupported and (catalogue_sent or stat_seen):
                        hint_code = 'upload_save_on_ps5'
                        log('The PS5 read the save list%s and stopped before asking for any file (0 of %d)%s'
                            % (' and save headers' if stat_seen else '', total,
                               ' (CE-120064-3).' if why else ': a GTA VI save is most likely still on the PS5 '
                               '(CE-120064-3). Delete it on the PS5, then start Data Transfer again.'))
                    else:
                        hint_code = 'upload_no_files_unsupported' if unsupported else 'upload_no_files_yet'
                        log('Control session ended before the first file completed (0 of %d).' % total)
                    stage('waiting_console', hint=hint_code, stopWhy=why)
                unsupported = no_region = False
                progress_at = None
        elif 'address already in use' in low or 'winerror 10048' in low:
            if bind_busy or not DT_PROMPT.sub('', low).startswith(SESSION_ENDS):
                raise port_in_use_fail(line, bind_busy)
            log('One connection of the PS5 ended because this computer refused the send tool a local connection to '
                'Save Garage\'s key relay (%s). The listeners are fine; the PS5 can try again.' % line.strip()[-120:])
        elif 'traceback' in low or 'error' in low:
            log(line)
        if closed and finished and files == total:
            break
    if auto_ipv4 and v4_answered and not data_seen and not (remembered or {}).get('worked') and not CANCEL.is_set():
        forget_ipv4(c)
        log('The PS5 opened no data connection over IPv4 either, so Save Garage no longer remembers IPv4 for it. '
            'The next send tries IPv6 again.')
    if CANCEL.is_set() and files != total:
        raise Fail('cancelled', 'send-back cancelled (%d of %d files)' % (files, total))
    if denied and not files:
        if OLD_MAC_PORTS and denied.get('kind') != 'file':
            log('This Mac runs macOS %s. Before 10.14, macOS lets only an administrator use ports below 1024, and the '
                'PS5 needs 1004 to 1006.' % '.'.join(map(str, privports.mac_version() or ())))
        raise Fail('send_permission', denied_words(denied), info={'refused': denied})
    if bind_busy and not files:
        raise port_in_use_fail('%s already in use' % port_words(bind_busy), bind_busy)
    gave_up = gave_up_due()
    if gave_up is not None and time.monotonic() >= gave_up and files != total:
        refused_key_request(t0, upload=True)
        last = keyless()[-1]
        log('Stopped waiting: no transfer keys came for any of the PS5\'s %d tries, and the PS5 stopped trying %d min '
            'ago. Keys GarlicSaves finishes later are for those closed connections and can\'t be used for a new one.'
            % (len(keyless()), KEYS_GAVE_UP // 60))
        raise Fail('send_keys_late', last.summary())
    due = idle_due()
    if due is not None and time.monotonic() >= due and files != total:
        detail = idle_detail(UPLOAD_IDLE // 60, seen)
        log('Stopped waiting: %s.' % detail)
        raise Fail('upload_no_ps5', detail)
    if drain_until is None and stall_at() is not None and time.monotonic() >= stall_at() and files != total:
        limit = UPLOAD_STALL_FILES if streaming else UPLOAD_STALL
        detail = stall_detail(limit // 60, files, total, echo_done, got_catalogue)
        log('Stopped waiting: %s.' % detail)
        raise Fail('upload_stalled', detail)
    settled = settle_due()
    if settled is not None and time.monotonic() >= settled and not CANCEL.is_set():
        waited = int(time.monotonic() - all_at)
        if files == total and finished:
            log('Every file arrived whole and the PS5 finished the transfer (0xB3), but it did not close the session '
                '(0x94) within %d s: it most likely restarted to finish. Counted as sent.' % waited)
            closed = True
        elif files != total:
            log('Stopped waiting: every file had arrived %d s ago, then the PS5 started over without sending more.' % waited)
            raise Fail('upload_unconfirmed', '%d of %d files arrived in an earlier try; the PS5 didn\'t finish the transfer'
                       % (total, total))
        else:
            log('Stopped waiting: every file arrived whole %d s ago, and the PS5 did not finish the transfer.' % waited)
    if files and (files != total or not finished or not closed):
        code = 'upload_unconfirmed' if files == total else 'upload_incomplete'
        raise Fail(code, receipts_short(files, total, [p for k, p in expected if (k, p) not in completed]))
    if not (closed and finished and files == total):
        refused_key_request(t0, upload=True)
        raise Fail('upload_failed', 'process ended')
    time.sleep(3)
    remember_recovery(None)
    (source_snapshot(sess) / 'uploaded').touch()
    stage('uploaded')
    with LOCK:
        STATE['readyToUpload'] = False

def same_subnet(host):
    import socket
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as r:
            r.connect((host, 1006)); mine = r.getsockname()[0]
        return mine.rsplit('.', 1)[0] == host.rsplit('.', 1)[0]
    except OSError:
        return None

_XBOX_CLOUD = None
REQUEST = threading.local()

def xbox_cloud():
    global _XBOX_CLOUD
    with LOCK:
        if _XBOX_CLOUD is None:
            from xbox_cloud.controller import Controller
            _XBOX_CLOUD = Controller(sys.modules[__name__])
        return _XBOX_CLOUD

def xbox_sync():
    if not STATE.get('xboxCloudSession'):
        return
    try:
        xbox_cloud().sync()
    except Exception as e:
        log('The edits are saved in the editor, but could not be written into the Xbox download yet (%s). Send to Xbox '
            'tries again.' % (getattr(e, 'code', None) or str(e) or type(e).__name__))

STATE_SLOW = 2.0
STATE_SLOW_EVERY = 60.0
_STATE_SLOW = {'said': None}

class _Parts:

    def __init__(self):
        self.start = self.last = time.monotonic()
        self.took = []

    def mark(self, name):
        now = time.monotonic()
        self.took.append((name, now - self.last))
        self.last = now

    def report(self, limit=None):
        total = self.last - self.start
        if total < (STATE_SLOW if limit is None else limit):
            return None
        now = time.monotonic()
        if _STATE_SLOW['said'] is not None and now - _STATE_SLOW['said'] < STATE_SLOW_EVERY:
            return None
        _STATE_SLOW['said'] = now
        worst = sorted(self.took, key=lambda x: -x[1])[:4]
        return 'slow answer: /api/state took %.1f s; the slowest parts: %s' % (
            total, ', '.join('%s %.1f s' % (n, t) for n, t in worst))

SCAN_QUIET_POSTS = frozenset(('/api/preview', '/api/discover', '/api/network', '/api/drafts', '/api/my-outfits', '/api/slot-note',
                              '/api/garage/buildpreset-preview', '/api/worker/test', '/api/update/check', '/api/update/ok',
                              '/api/outfit-editor/check', '/api/wear-outfit/check', '/api/extras/outfits/plan', '/api/extras/play', '/api/extras/shelf', '/api/local-open-folder'))

def public_state(polling=False):
    parts = _Parts()
    reap_stale_job()
    requeue_lost_decrypts()
    parts.mark('waiting for the stale-job checks')
    with LOCK:
        parts.mark('waiting for LOCK')
        s = json.loads(json.dumps({k: v for k, v in STATE.items()}))
        stale = {sl['file'] for sl in STATE['slots'] if decrypt_stale(sl)}
        mono = time.monotonic()
        dec_info = {sl['file']: decrypt_info(sl, mono) for sl in STATE['slots']}
        notes = note_store()
        for sl in s['slots']:
            sl.pop('dir', None); sl.pop('account', None); sl.pop('decryptRun', None); sl.pop('decryptSince', None)
            sl.pop('decryptInfo', None); sl.pop('decryptAsked', None)
            if dec_info.get(sl['file']) is not None:
                sl['decryptInfo'] = dec_info[sl['file']]
            try:
                sl['noteKey'] = slot_note_key(sl)
            except (OSError, ValueError):
                sl['noteKey'] = None
            sl['note'] = notes.get(sl['noteKey'])
            sl['draftKey'] = scoped_draft_key(sl)
            sl.pop('draftBase', None)
            if sl['file'] in stale:
                sl['decryptStale'] = True
            for it in sl['items']:
                it.pop('type', None)
        verify = (Path(s['session']), s['user']['id'], s['title'], s['entryId']) if s.get('session') and s.get('user') else None
        snapshot = recovered_key = None
        if s.get('session'):
            active = Path(s['session'])
            s['draftSession'] = hashlib.sha256(str(active).encode()).hexdigest()[:24]
            if active.parent.name == 'recoveries':
                try:
                    source = json.loads((active / 'recovery-source.json').read_text(encoding='utf-8'))
                    s.update(recoveredFrom=source['from'], recoveredSlot=source['slot'])
                except (OSError, ValueError, KeyError, TypeError):
                    pass
            if not s.get('localEdit'):
                snapshot = source_snapshot(active)
                if active.parent.name == 'recoveries':
                    recovered_key = recovery_key(active)
        s.pop('session', None)
        s['removedSaves'] = removed_public(STATE.get('removedSaves'))
        s['hasSession'] = bool(STATE['session'])
        s['localFrom'] = STATE.get('localFrom') if STATE.get('localEdit') else None
        want_kept = not (STATE.get('localEdit') or (STATE['session'] and STATE.get('readyToUpload')))
        if s['console']:
            s['console']['sameSubnet'] = same_subnet(s['console']['host'])
            rec = ipv4_remembered(STATE['console'])
            s['console']['sendIpv4'] = {'worked': bool(rec.get('worked'))} if rec else None
            s['console']['ipv6Path'] = ipv6_path(STATE['console'])
            if JOB.get('kind') == 'upload' and JOB.get('status') == 'running' and STATE['console'].get('host'):
                net = computer_ipv6(STATE['console']['host'])
                s['console']['globalIpv6'] = net['global'] if net else None
        s['job'] = json.loads(json.dumps(JOB)); s['job']['log'] = s['job']['log'][-40:]
        now = time.time()
        for c in (s['job'].get('crypto') or {}).values():
            c['elapsed'] = max(0, int(now - c.pop('since', now)))
        job = s['job']
        job['estimate'] = job_estimate(job, now)
        started, since = job.pop('started', None), job.pop('stageSince', None)
        running = job.get('status') == 'running'
        job['elapsed'] = int(max(0, now - started)) if running and started else None
        job['stageElapsed'] = int(max(0, now - since)) if running and since else None
        job.pop('timings', None)
        job['queue'] = job_queue(job)
        job['line'] = line_view(job)
        job.pop('startedMono', None); job.pop('queueWait', None); job.pop('activeMono', None)
        gate = job.get('keyGate')
        if isinstance(gate, dict):
            gate['waited'] = int(max(0, time.monotonic() - gate.pop('since', time.monotonic())))
        s['xboxCloud'] = xbox_cloud().public() if getattr(REQUEST, 'loopback', False) else {'supported': False}
        s['titles'] = GTA_TITLES
        s['rememberPairing'] = remember_pairing()
        s['canQuit'] = DESKTOP
        s['shell'] = SHELL or None
        s['webEdit'] = WEBEDIT
        s['version'] = UPDATER.shown()
        s['update'] = update_state()
        s['garlic'] = garlic_state()
        s['garlicHealth'] = garlic_health()
        s['encryptedCrypto'] = enc_crypto_ready()
        s['backupService'] = backup_state()
        s['velocityService'] = velocity_state()
        s['ownPs5'] = own_state()
        s['pool'] = pool_state()
        s['keyService'] = key_service_page()
        s['queueWait'] = queue_state()
        s['awake'] = AWAKE.active()
        s['saveLine'] = line_state()
        s['reachOut'] = reach_out_state()
        s['freshRevision'] = fresh_revision_state()
        s['oldMacPorts'] = OLD_MAC_PORTS
        fo = failover_state()
        if fo is not None:
            s['failover'] = fo
    parts.mark('the state under LOCK')
    if snapshot is not None:
        s['snapshot'] = {'date': snapshot.name, 'sent': (snapshot / 'uploaded').exists(),
                         'older': snapshot.name < max(snapshot_history(cached=True, wait=not polling), default=snapshot.name)}
        if recovered_key:
            s['snapshot']['recovery'] = recovered_key
        for sl in edits_sent(active, s['slots']):
            sl['sentEdits'] = True
    parts.mark('the download open (snapshot_history)')
    s['keptSend'] = kept_send(wait=not polling) if want_kept else None
    parts.mark('keptSend (kept_send)')
    ui_missing = pagecheck.known(UI, say=say_log)
    if ui_missing:
        s['uiMissing'] = ui_missing
    parts.mark('the page\'s files (pagecheck)')
    s['backupReady'] = None if s['job']['status'] == 'running' else bool(verify and backup_ready(*verify, polling=polling))
    if verify and s['backupReady'] is False:
        s['backupWhy'] = scrub(backup_problem(*verify, polling=polling))
    parts.mark('backupReady (backup_ready)')
    s['sendPrep'] = None if s['job']['status'] == 'running' else send_prep_state()
    parts.mark('sendPrep (send_prep_state)')
    here = getattr(REQUEST, 'loopback', False)
    s['savesHere'] = saves_here(wait=not polling) if here else None
    s['savesFolder'] = str(saves_folder()) if here else None
    s['dataFolder'] = str(DATA) if here else None
    parts.mark('savesHere (offline_backups)')
    slow = parts.report()
    if slow:
        print(slow, flush=True)
    return s

def saves_here(wait=True):
    consoles = DATA / 'consoles'
    return scan_cached('savesHere', str(DATA), folder_stamp(consoles), lambda: len(offline_backups()), wait=wait)

QUEUE_SHOW = 5
QUEUE_KINDS = ('pair', 'download', 'upload')
QUEUE_STAGES = ('connecting', 'key_queue_wait', 'pair_waiting_console', 'pair_reading', 'pair_key_retry', 'waiting_console',
                'console_connected')

def job_queue(job):
    if job.get('status') != 'running' or job.get('kind') not in QUEUE_KINDS or job.get('stage') not in QUEUE_STAGES:
        return None
    if not G.holds():
        return None
    q, t0, now = job.get('queueWait') or {}, job.get('startedMono'), time.monotonic()
    r = RELAY['r']
    live = r.live(t0) if r is not None and t0 is not None else None
    if live and now - live['started'] < QUEUE_SHOW:
        live = None
    between = job.get('stage') in ('key_queue_wait', 'pair_key_retry')
    if not live and not between:
        return None
    since = [x for x in (q.get('since'), live['started'] if live else None) if x is not None]
    status = ({'rate_limited': 'limited'}.get(live['status'], live['status']) if live else 'retry')
    return {'waited': int(max(0, now - min(since))) if since else 0, 'status': status,
            'position': live['position'] if live else None, 'eta': live['eta'] if live else None,
            'retryIn': job.get('wait') if job.get('stage') == 'key_queue_wait' else None,
            'tries': q.get('tries', 0), 'limit': queue_wait_minutes()}

def line_view(job):
    if job.get('status') != 'running':
        return None
    v = LINE.public()
    if v is None:
        return None
    if v['state'] == 'admitted' and not (v['lane'] == 'transfer' and v.get('startIn') is not None):
        return None
    v['canSkip'] = v['state'] != 'admitted' and line_can_skip(v['lane'])
    v['limit'] = queue_wait_minutes()
    return v

def update_state():
    u = UPDATER.public()
    u['canRestart'] = u['status'] == 'ready' and (JOB['status'] != 'running' or u['small']) and not RESTART.is_set()
    u['restarting'] = RESTART.is_set()
    return u

import xboxsave

XBOX_KEEP = 20
XBOX_ID_RE = re.compile(r'[0-9a-f]{24}')
XBOX_NOTE = '''GTA VI story save in the Xbox Series format, made by Save Garage {version}.

EXPERIMENTAL: NOT TESTED ON AN XBOX. Keep a copy of anything you replace with it.

{slot}/Save Game Data      the save: the game's ASAV container, version 2 (Xbox), "{title}"
{slot}/Save Game Header    the 296-byte header the game keeps next to it

On an Xbox the game keeps these two blobs in a connected-storage container named {slot}. There is no known way to copy
a save to or from a retail Xbox Series console, so this download is for tools that can do so, now or in the future.
'''

def xbox_dir():
    return DATA / 'xbox'

def xbox_keys():
    try:
        return xboxsave.parse_keys((xbox_dir() / 'keys.json').read_bytes())
    except (OSError, xboxsave.XboxSaveError):
        return None

def xbox_imports():
    out = []
    for d in (xbox_dir() / 'imports').glob('*'):
        if XBOX_ID_RE.fullmatch(d.name) and (d / 'info.json').is_file():
            try:
                info = json.loads((d / 'info.json').read_text('utf-8'))
            except ValueError:
                continue
            out.append({k: info.get(k) for k in ('id', 'name', 'slot', 'title', 'platform', 'created')})
    return sorted(out, key=lambda i: i.get('created') or 0, reverse=True)

def xbox_status():
    return {'experimental': True, 'tested': False, 'keys': xbox_keys() is not None, 'keysSource': xboxsave.KEYS_SOURCE_URL,
            'keysSourceSha256': xboxsave.KEYS_SOURCE_SHA256, 'maxBytes': xboxsave.MAX_FILE, 'imports': xbox_imports()}

def xbox_install_keys(data):
    keys = xboxsave.parse_keys(data)
    xbox_dir().mkdir(parents=True, exist_ok=True)
    write_private(xbox_dir() / 'keys.json', xboxsave.keys_json(keys))
    own_keys_changed()

def own_keys_changed():
    with LOCK:
        if OWN is None or OWN.keys is not None or JOB['status'] == 'running' or DECRYPTS['workers'] or DECRYPTS['queue']:
            return
        apply_worker_setting()

XBOX_KEYS_TRIES = 3
XBOX_KEYS_BACKOFF = 1.5

def xbox_fetch_keys():
    fetcher = updater.Fetcher(G.proxy, user_agent=garlic.user_agent(VERSION))
    data = None
    for attempt in range(XBOX_KEYS_TRIES):
        try:
            data = fetcher.get(xboxsave.KEYS_SOURCE_URL, xboxsave.MAX_KEY_FILE, 60, accept='text/plain')
            break
        except updater.UpdateError as e:
            if e.code == 'network' and attempt < XBOX_KEYS_TRIES - 1:
                time.sleep(XBOX_KEYS_BACKOFF * (attempt + 1))
                continue
            raise Fail('tls_revocation_check' if e.code == 'tls_revocation_check' else 'xbox_keys_download', e.detail or e.code)
    if hashlib.sha256(data).hexdigest() != xboxsave.KEYS_SOURCE_SHA256:
        raise Fail('xbox_keys_unknown', 'the downloaded file is not the one expected')
    xbox_install_keys(data)

def xbox_import(data):
    info = xboxsave.detect(data)
    fmt = info.get('format')
    if fmt == 'jsav':
        raise Fail('xbox_already_decoded')
    if fmt not in ('asav', 'slayer'):
        raise Fail(info.get('why') or 'xbox_not_a_save')
    if fmt == 'slayer':
        data = xboxsave.unwrap_slayer(data)
    jsav, h = xboxsave.decode(data, xbox_keys())
    root = xbox_dir() / 'imports'
    iid = secrets.token_hex(12)
    d = root / iid
    d.mkdir(parents=True)
    (d / 'source.asav').write_bytes(data[:h.end])
    (d / 'save.jsav').write_bytes(jsav)
    menu = xboxsave.ps5_menu_fields(h)
    out = dict(xboxsave.describe(h), id=iid, created=int(time.time()), source=fmt, experimental=True, tested=False,
               ps5={'subtitle': menu['SUBTITLE'], 'listParam': menu['SAVEDATA_LIST_PARAM'].hex()})
    (d / 'info.json').write_text(json.dumps(out), 'utf-8')
    kept = sorted((p for p in root.glob('*') if XBOX_ID_RE.fullmatch(p.name)), key=lambda p: p.stat().st_mtime, reverse=True)
    for p in kept[XBOX_KEEP:]:
        shutil.rmtree(p, ignore_errors=True)
    return out

def xbox_import_dir(iid):
    d = xbox_dir() / 'imports' / str(iid)
    if not isinstance(iid, str) or not XBOX_ID_RE.fullmatch(iid) or not (d / 'info.json').is_file():
        raise Fail('xbox_no_import')
    return d

def xbox_export_import(iid, jsav=None):
    d = xbox_import_dir(iid)
    src = (d / 'source.asav').read_bytes()
    if jsav is None or jsav == (d / 'save.jsav').read_bytes():
        if xboxsave.parse_header(src).version == xboxsave.XBOX:
            return src
        return xboxsave.convert(src, xbox_keys(), xboxsave.XBOX)
    return xboxsave.encode(jsav, src, xbox_keys(), xboxsave.XBOX)

def xbox_export_slot(slot_file):
    slot = slot_by_file(slot_file) if STATE['session'] else None
    if not slot:
        raise Fail('no_slot')
    chives = Path(slot['dir']) / 'chives.dat'
    ps5 = xboxsave.unwrap_slayer(chives.read_bytes()) if chives.is_file() else None
    if ps5 is None:
        raise Fail('xbox_no_container')
    edited = Path(STATE['session']) / 'mod' / Path(slot['dir']).name / slot['inner']
    if slot.get('modified') and edited.is_file():
        return xboxsave.encode(edited.read_bytes(), ps5, xbox_keys(), xboxsave.XBOX)
    return xboxsave.convert(ps5, xbox_keys(), xboxsave.XBOX, expect=slot_bytes(slot))

def xbox_zip(data):
    import io
    h = xboxsave.parse_header(data)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        z.writestr('%s/%s' % (h.slot, xboxsave.BLOB_DATA), data)
        z.writestr('%s/%s' % (h.slot, xboxsave.BLOB_HEADER), xboxsave.save_game_header(data))
        z.writestr('README.txt', XBOX_NOTE.format(version=VERSION, slot=h.slot, title=h.title))
    return buf.getvalue(), '%s-xbox.zip' % h.slot

import platforms

PLATFORM_KEEP = 12
PLATFORM_TARGETS = ('xbox', 'victory', 'whiplash', 'pcport', 'ps5-file', 'ps5-container')
PLATFORM_MODES = {'xbox': ('blobs',), 'victory': ('profile', 'alone', 'folder'), 'whiplash': ('backup', 'folder'),
                  'pcport': ('backup', 'folder'), 'ps5-file': ('file',), 'ps5-container': ('container',)}
PLATFORM_NAMES = {'ps5': 'PS5', 'xbox': 'Xbox Series', 'victory': 'VIctory', 'whiplash': 'Whiplash', 'pcport': 'PC port',
                  'vodka': 'VODKA'}
PLATFORM_README = {
    'victory': '''GTA VI story save for VIctory, made by Save Garage {version}: {what}.

EXPERIMENTAL: NOT TESTED ON VICTORY YET. Keep the zip VIctory makes of your saves before an import.

1. Put this zip in the Saves folder beside game_scarlett_master.exe (where F1 > EXPORT SAVE puts its zips).
2. In the game, press F1 > IMPORT SAVE and pick this zip.
3. Close the game and start it again. VIctory puts the import in place at the start, after zipping your old saves into
   the Saves folder ("backup before import ..."). No new "backup before import" zip there means the import didn't run,
   and the game is still on your old saves: import again and restart.
4. Open Load Game and load this save ({what}) before you play. The game rewrites its Autosave as you play, and
   loading another save brings back that save's look. Once it is loaded, save to a manual slot.

Save Garage dates an edited save with the time you made it, so it is the newest save the game lists.

{keeps}
''',
    'victory-folder': '''GTA VI story save, made by Save Garage {version}: {what}.

EXPERIMENTAL: NOT TESTED ON VICTORY OR WHIPLASH YET. Keep a copy of your saves folder first.

The zip holds one slot's folder, {folder}, with a newer version (v{n}) than the
one you have. With the game closed, copy the 7952987A folder in this zip into the game's data folder (the one that holds
7952987A), and let it merge with the folders there or replace that slot's folder. The game reads the newest version.
''',
    'whiplash': '''GTA VI story save for Whiplash, made by Save Garage {version}: {what}.

EXPERIMENTAL: NOT TESTED ON WHIPLASH YET.

This is your backup of the game's 7952987A folder with that one save changed: {keeps}
1. Close the game.
2. In the game's data folder, rename the 7952987A folder (to 7952987A-before, for example), so you keep it.
3. Put the 7952987A folder from this zip in its place.
4. Start the game and load the save. To go back, delete the new folder and give the old one its name again.

A build with VIctory's F1 > IMPORT SAVE can import this zip instead: put it in the Saves folder beside the game.
''',
    'xbox': '''GTA VI story save in the Xbox Series format, made by Save Garage {version}: {what}.

EXPERIMENTAL: NOT TESTED ON AN XBOX.

{slot}/Save Game Data      the save: the game's ASAV container, version 2 (Xbox)
{slot}/Save Game Header    the 296-byte header the game keeps next to it

On an Xbox the game keeps these two blobs in a connected-storage container named {slot}. There is no known way yet to
copy a save to or from a retail Xbox Series console, so this download is for tools that can do so, now or in the future.
''',
    'pcport': '''GTA VI story save for a PC port of the Xbox build, made by Save Garage {version}: {what}.

EXPERIMENTAL: NOT TESTED ON A REAL PORT YET. Keep a copy of your 7952987A folder before you replace it.

This is your 7952987A folder with that one save changed: {keeps}
1. Close the game.
2. In the game's data folder (the one that holds 7952987A), rename the 7952987A folder (to 7952987A-before, for
   example), so you keep it.
3. Put the 7952987A folder from this zip in its place.
4. Start the game and load the save. To go back, delete the new folder and give the old one its name again.

Save Garage dates an edited save with the time you made it, so it is the newest save the game lists.
''',
    'pcport-folder': '''GTA VI story save for a PC port of the Xbox build, made by Save Garage {version}: {what}.

EXPERIMENTAL: NOT TESTED ON A REAL PORT YET. Keep a copy of your saves folder first.

The zip holds one slot's folder, {folder}, with a newer version (v{n}) than the
one you have. With the game closed, copy the 7952987A folder in this zip into the game's data folder (the one that holds
7952987A), and let it merge with the folders there or replace that slot's folder. The game reads the newest version.
'''}

def platform_dir():
    return DATA / 'platform'

def platform_prune(root, keep=PLATFORM_KEEP):
    kept = sorted((p for p in root.glob('*') if XBOX_ID_RE.fullmatch(p.name)), key=lambda p: p.stat().st_mtime, reverse=True)
    for p in kept[keep:]:
        shutil.rmtree(p, ignore_errors=True)

def platform_status():
    return dict(xbox_status(), maxUpload=platforms.MAX_UPLOAD, platforms=list(platforms.PLATFORMS), targets=list(PLATFORM_TARGETS))

def platform_store(name, data):
    name = str(name or '')[-200:]
    info = platforms.inspect(name, data)
    root = platform_dir() / 'uploads'
    uid = secrets.token_hex(12)
    d = root / uid
    d.mkdir(parents=True)
    (d / 'upload.bin').write_bytes(data)
    public = dict(info, id=uid, fileName=name.replace('\\', '/').rsplit('/', 1)[-1], created=int(time.time()))
    (d / 'info.json').write_text(json.dumps(public), 'utf-8')
    platform_prune(root)
    return public

def platform_upload(uid):
    d = platform_dir() / 'uploads' / str(uid)
    if not isinstance(uid, str) or not XBOX_ID_RE.fullmatch(uid) or not (d / 'info.json').is_file():
        raise Fail('platform_no_upload')
    info = json.loads((d / 'info.json').read_text('utf-8'))
    return (d / 'upload.bin').read_bytes(), info

def platform_public(got, info, base=None):
    out = {'source': got['platform'], 'platforms': got['platforms'], 'kind': got['kind'], 'slot': got['slot'],
           'name': got['name'], 'title': got.get('title'), 'container': got.get('container') is not None,
           'fileName': info.get('fileName'), 'experimental': True, 'tested': False, 'base': None}
    if base is not None:
        out['base'] = {'kind': info.get('kind'), 'profile': info.get('profile'),
                       'saves': [{k: s.get(k) for k in ('slot', 'name', 'title', 'percent', 'supported')} for s in info.get('saves', [])]}
    return out

def platform_keep(dest, filename, jsav, platform):
    d = dest / 'platform'
    d.mkdir()
    if platform.get('container'):
        (d / 'container.asav').write_bytes(platform['container'])
    if platform.get('base'):
        (d / 'base.zip').write_bytes(platform['base'])
    sha = platform['containerSha256'] if 'containerSha256' in platform else \
        hashlib.sha256(jsav).hexdigest() if platform.get('container') else None
    info = dict(platform['info'], jsavSha256=sha)
    (d / 'info.json').write_text(json.dumps(info), 'utf-8')
    return {k: v for k, v in info.items() if k != 'jsavSha256'}

def platform_reload(folder):
    d = folder / 'platform'
    try:
        info = json.loads((d / 'info.json').read_text('utf-8'))
    except (OSError, ValueError):
        return None
    if not isinstance(info, dict):
        return None
    container = (d / 'container.asav').read_bytes() if (d / 'container.asav').is_file() else None
    base = (d / 'base.zip').read_bytes() if (d / 'base.zip').is_file() else None
    sha = info.pop('jsavSha256', None)
    return {'info': info, 'container': container, 'base': base, 'containerSha256': sha}

def platform_from_backup(folder, name, data, subtitle):
    try:
        container = xboxsave.unwrap_slayer((folder / 'chives.dat').read_bytes())
        if container is None:
            return None
        h = xboxsave.parse_header(container)
    except (OSError, xboxsave.XboxSaveError):
        return None
    got = {'platform': 'ps5', 'platforms': ['ps5'], 'kind': 'download', 'slot': h.slot, 'name': name, 'title': subtitle,
           'container': container}
    return {'info': platform_public(got, {'fileName': name}), 'container': container, 'base': None}

def platform_open(uid, save_id, source=None):
    if JOB['status'] == 'running' or STATE.get('localEdit'):
        raise Fail('busy')
    data, info = platform_upload(uid)
    got = platforms.extract(info.get('fileName') or '', data, save_id, xbox_keys())
    if source is not None:
        if source not in got['platforms']:
            raise Fail('bad_request')
        got['platform'] = source
    base = data if got.get('profile') is not None else None
    public = platform_public(got, info, base)
    open_decrypted(got['name'], got['jsav'], got.get('title') or '', {'info': public, 'container': got.get('container'), 'base': base})

def platform_source(body):
    if STATE.get('localEdit'):
        if body.get('selectionId') != STATE.get('selectionId'):
            raise Fail('selection_changed')
        sl = STATE['slots'][0]
        sess = Path(STATE['session'])
        kept = platform_reload(sess) or {}
        info = kept.get('info') or {}
        jsav = local_result(sl).read_bytes()
        slot = info.get('slot') or (xboxsave.AUTOSAVE_SLOT if sl['inner'] == 'memory.dat' else sl['inner'])
        return {'jsav': jsav, 'slot': slot, 'title': info.get('title') or sl.get('subtitle') or '', 'container': kept.get('container'),
                'containerSha256': kept.get('containerSha256'), 'base': kept.get('base'), 'source': info.get('source') or 'ps5',
                'name': sl['inner'], 'vodka': info.get('vodka')}
    if JOB['status'] == 'running':
        raise Fail('busy')
    sl = slot_by_file(body.get('file') or '') if STATE['session'] else None
    if not sl:
        raise Fail('no_slot')
    original = slot_bytes(sl)
    edited = Path(STATE['session']) / 'mod' / Path(sl['dir']).name / sl['inner']
    jsav = edited.read_bytes() if sl.get('modified') and edited.is_file() else original
    container = None
    try:
        container = xboxsave.unwrap_slayer((Path(sl['dir']) / 'chives.dat').read_bytes())
    except OSError:
        pass
    slot = xboxsave.AUTOSAVE_SLOT if sl['inner'] == 'memory.dat' else sl['inner']
    return {'jsav': jsav, 'slot': slot, 'title': sl.get('subtitle') or '', 'container': container,
            'containerSha256': hashlib.sha256(original).hexdigest() if container else None, 'base': None, 'source': 'ps5',
            'name': sl['inner']}

def platform_base(body, src):
    b = body.get('base', 'source')
    if b == 'none':
        return None, None
    if b == 'source' or b is None:
        data = src.get('base')
        if data is None:
            return None, None
    else:
        data, info = platform_upload(b)
        if info.get('kind') not in ('profile', 'backup'):
            raise Fail('platform_not_a_profile')
    z, members = platforms.zip_members(data)
    return platforms.read_profile(z, members), data

def platform_percent(jsav):
    try:
        import checklist
        o = checklist.read(jsav, items=False)['overall']
        v = o.get('stored') if o.get('stored') is not None else o.get('computed')
        return float(v) if v is not None else 0.0
    except Exception:
        return 0.0

def platform_export(body):
    target = body.get('target')
    if target not in PLATFORM_TARGETS:
        raise Fail('bad_request')
    mode = body.get('mode') or None
    if mode is not None and mode not in PLATFORM_MODES[target]:
        raise Fail('bad_request')
    src = platform_source(body)
    dest = body.get('slot') or src['slot']
    if not isinstance(dest, str) or not platforms.STORY_RE.fullmatch(dest):
        raise Fail('platform_bad_slot')
    jsav = src['jsav']
    if target == 'ps5-file':
        data, name = money.repad(jsav), xboxsave.name_for(dest)
        summary = {'how': 'file'}
    else:
        if target == 'ps5-container' and dest == xboxsave.AUTOSAVE_SLOT and len(jsav) > savedit.AUTOSAVE_MAX:
            raise Fail('save_autosave_too_big', '%d bytes, at most %d' % (len(jsav), savedit.AUTOSAVE_MAX))
        keys = xbox_keys()
        if keys is None:
            raise Fail('xbox_keys_missing')
        profile, _ = platform_base(body, src) if target in ('victory', 'whiplash', 'pcport') else (None, None)
        if mode is None:
            mode = {'xbox': 'blobs', 'ps5-container': 'container', 'victory': 'profile' if profile is not None else None,
                    'whiplash': 'backup' if profile is not None else 'folder',
                    'pcport': 'backup' if profile is not None else 'folder'}[target]
            if mode is None:
                raise Fail('platform_need_profile')
        if mode in ('profile', 'backup') and profile is None:
            raise Fail('platform_need_profile')
        container = src.get('container')
        unchanged = container is not None and src.get('containerSha256') == hashlib.sha256(jsav).hexdigest()
        template = None
        if container is None and profile is not None:
            found = next((s for s in platforms.profile_saves(profile) if s['slot'] == dest and s['asav']), None)
            template = found['asav'] if found else None
        version = xboxsave.PS5 if target == 'ps5-container' else xboxsave.XBOX
        asav = platforms.make_asav(jsav, keys, dest, version, container=container, original=jsav if unchanged else None,
                                   template=template, title=src['title'],
                                   percent=platform_percent(jsav) if container is None and template is None else None)
        fresh = target in ('victory', 'whiplash', 'pcport') and not (unchanged and dest == src['slot'])
        if fresh:
            asav = platforms.newest(asav, jsav, keys)
        h = xboxsave.parse_header(asav)
        what = '%s, "%s"' % (dest, h.title)
        if target == 'xbox':
            data, summary = platforms.xbox_zip(asav, dest, jsav, keys, PLATFORM_README['xbox'].format(version=VERSION, what=what, slot=dest))
            name = '%s-xbox.zip' % dest
        elif target == 'ps5-container':
            data, summary = platforms.ps5_container(asav, jsav, keys)
            name = xboxsave.name_for(dest)
        elif mode == 'folder':
            folder = platforms.TITLE_ID + '/' + platforms.SAVES + platforms.container_folder(dest)
            readme = PLATFORM_README['pcport-folder' if target == 'pcport' else 'victory-folder'].format(
                version=VERSION, what=what, folder=folder, n=platforms.folder_version(profile, dest))
            data, summary = platforms.slot_folder_zip(asav, dest, jsav, keys, profile, readme)
            name = 'Save Garage - %s folder.zip' % dest
        elif target == 'pcport':
            readme = PLATFORM_README['pcport'].format(version=VERSION, what=what,
                                                      keeps='every other save, your profile and storage stay as they were in it.')
            data, summary = platforms.whiplash_backup(asav, dest, jsav, keys, profile, readme)
            name = 'Save Garage - %s PC port.zip' % dest
        elif target == 'victory':
            keeps = ('It keeps your other saves and your VIctory profile as they were in the zip you gave Save Garage.'
                     if mode == 'profile' else
                     'It holds only this save: VIctory replaces all your saves with it, and makes a new profile.')
            readme = PLATFORM_README['victory'].format(version=VERSION, what=what, keeps=keeps)
            data, summary = platforms.victory_import(asav, dest, jsav, keys, profile if mode == 'profile' else None, readme)
            name = 'Save Garage - %s for VIctory.zip' % dest
        else:
            readme = PLATFORM_README['whiplash'].format(version=VERSION, what=what,
                                                         keeps='every other save, your profile and storage stay as they were in it.')
            data, summary = platforms.whiplash_backup(asav, dest, jsav, keys, profile, readme)
            name = 'Save Garage - %s for Whiplash.zip' % dest
        summary.update(title=h.title, header='container' if container is not None else 'template' if template is not None else 'made',
                       unchanged=unchanged and dest == src['slot'], time=h.time, dated=fresh)
    root = platform_dir() / 'exports'
    eid = secrets.token_hex(12)
    d = root / eid
    d.mkdir(parents=True)
    (d / 'file').write_bytes(data)
    out = {'id': eid, 'name': name, 'size': len(data), 'target': target, 'mode': mode, 'slot': dest, 'from': src['slot'],
           'source': src['source'], 'summary': summary, 'experimental': True, 'tested': False, 'created': int(time.time())}
    (d / 'info.json').write_text(json.dumps(out), 'utf-8')
    platform_prune(root)
    return out

def platform_download(eid):
    d = platform_dir() / 'exports' / str(eid)
    if not isinstance(eid, str) or not XBOX_ID_RE.fullmatch(eid) or not (d / 'info.json').is_file():
        raise Fail('platform_no_export')
    info = json.loads((d / 'info.json').read_text('utf-8'))
    return (d / 'file').read_bytes(), info

import vodka

def vodka_dir():
    return DATA / 'vodka'

def vodka_chosen():
    try:
        got = json.loads((vodka_dir() / 'folder.json').read_text('utf-8')).get('path')
        return got if isinstance(got, str) and got else None
    except (OSError, ValueError, AttributeError):
        return None

def vodka_roots():
    out, seen = [], set()
    picked = vodka_chosen()
    for path, how in ([(picked, 'chosen')] if picked else []) + vodka.candidates():
        root = vodka.data_root(path)
        if root is None:
            continue
        key = os.path.normcase(str(root))
        if key not in seen:
            seen.add(key)
            out.append((root, how))
    return out

def vodka_root(path):
    for root, _ in vodka_roots():
        if isinstance(path, str) and os.path.normcase(str(root)) == os.path.normcase(path):
            return root
    raise Fail('vodka_no_folder')

def vodka_status():
    system = vodka.system_name()
    folders = []
    for root, how in vodka_roots():
        try:
            listing = vodka.list_saves(root)
        except OSError as e:
            listing = {'saves': [], 'other': 0, 'legacy': [], 'damaged': [], 'error': type(e).__name__}
        folders.append(dict(listing, path=str(root), how=how))
    return {'supported': system in ('windows', 'linux'), 'system': system, 'experimental': True, 'tested': False,
            'keys': xbox_keys() is not None, 'running': vodka.running() if system in ('windows', 'linux') else None,
            'chosen': vodka_chosen(), 'folders': folders}

def vodka_choose(body):
    if body.get('forget') is True:
        (vodka_dir() / 'folder.json').unlink(missing_ok=True)
        return vodka_status()
    path = body.get('path')
    if not isinstance(path, str) or not path.strip() or len(path) > 1024 or '\0' in path:
        raise Fail('vodka_not_a_folder')
    root = vodka.data_root(path.strip().strip('"'))
    if root is None:
        raise Fail('vodka_not_a_folder', 'no 7952987A\\saves folder there')
    vodka_dir().mkdir(parents=True, exist_ok=True)
    (vodka_dir() / 'folder.json').write_text(json.dumps({'path': str(root)}), 'utf-8')
    return vodka_status()

def vodka_open(body):
    if JOB['status'] == 'running' or STATE.get('localEdit'):
        raise Fail('busy')
    root = vodka_root(body.get('root'))
    rel, slot = body.get('provider'), body.get('slot')
    if not isinstance(rel, str) or not isinstance(slot, str):
        raise Fail('bad_request')
    keys = xbox_keys()
    if keys is None:
        raise Fail('xbox_keys_missing')
    try:
        asav, h, v = vodka.read_slot(root, rel, slot)
        jsav, _ = xboxsave.decode(asav, keys)
    except vodka.VodkaError as e:
        if e.code in ('vodka_no_save', 'vodka_legacy') or not platforms.STORY_RE.fullmatch(slot):
            raise
        raise vodka.unreadable(e, root, rel, slot, vodka_dir() / 'backups') from e
    except (xboxsave.XboxSaveError, OSError) as e:
        raise vodka.unreadable(e, root, rel, slot, vodka_dir() / 'backups') from e
    got = {'platform': 'vodka', 'platforms': ['vodka'], 'kind': 'vodka', 'slot': slot, 'name': xboxsave.name_for(slot),
           'title': h.title, 'container': asav}
    public = platform_public(got, {'fileName': v['dir'].parent.name + '/' + v['dir'].name})
    public['vodka'] = {'root': str(root), 'provider': rel, 'slot': slot, 'version': v['number']}
    open_decrypted(xboxsave.name_for(slot), jsav, h.title, {'info': public, 'container': asav, 'base': None})

def vodka_write(body):
    src = platform_source(body)
    root = vodka_root(body.get('root'))
    dest = body.get('slot') or src['slot']
    if not isinstance(dest, str) or not platforms.STORY_RE.fullmatch(dest):
        raise Fail('platform_bad_slot')
    keys = xbox_keys()
    if keys is None:
        raise Fail('xbox_keys_missing')
    came = src.get('vodka') if isinstance(src.get('vodka'), dict) else {}
    if not body.get('provider') and isinstance(came.get('root'), str) and \
            os.path.normcase(came['root']) == os.path.normcase(str(root)):
        body = dict(body, provider=came.get('provider'))
    rel = body.get('provider') or vodka.default_provider(root, dest)
    if not isinstance(rel, str) or not rel:
        raise Fail('vodka_no_saves_yet')
    vodka.provider_at(root, rel)
    template = None
    try:
        template = vodka.read_slot(root, rel, dest)[0]
    except (vodka.VodkaError, xboxsave.XboxSaveError, OSError):
        template = None
    jsav, container = src['jsav'], src.get('container')
    unchanged = container is not None and src.get('containerSha256') == hashlib.sha256(jsav).hexdigest()
    asav = platforms.make_asav(jsav, keys, dest, xboxsave.XBOX, container=container, original=jsav if unchanged else None,
                               template=template, title=src['title'],
                               percent=platform_percent(jsav) if container is None and template is None else None)
    same = unchanged and dest == src['slot']
    if not same:
        asav = platforms.newest(asav, jsav, keys)
    if xboxsave.decode(asav, keys)[0] != bytes(jsav):
        raise Fail('xbox_verify_failed')
    out = vodka.write_slot(root, rel, dest, asav, vodka_dir() / 'backups')
    return dict(out, root=str(root), source=src['source'], unchanged=same, dated=not same, experimental=True, tested=False)

import encsave
encsave.fresh_revision_setting = lambda: CFG.get(FRESH_REVISION_SETTING) is True

ENC_DIR = 'encrypted'
ENC_TRANSIENT = ('work', 'export')
ENC_KEEP = 6

def enc_root():
    return DATA / 'encrypted'

def enc_crypto_ready():
    return bool(G.key) or _CRYPTO_FALLBACK is not None

def enc_backend():
    if G.key:
        return W
    if _CRYPTO_FALLBACK is not None:
        return _CRYPTO_FALLBACK
    raise Fail('not_signed_in')

def enc_store(name, data):
    try:
        saves = encsave.read_upload(name, data)
    except encsave.EncSaveError as e:
        raise Fail(e.code, e.detail, info={'found': e.found} if e.found else None)
    root = enc_root() / 'uploads'
    uid = secrets.token_hex(12)
    d = root / uid
    d.mkdir(parents=True)
    for n, b in saves.items():
        (d / n).write_bytes(b)
    public = {'id': uid, 'fileName': encsave.base_name(name), 'created': int(time.time()),
              'saves': [{'name': n, 'inner': encsave.inner_name(n), 'size': len(b), 'autosave': n == encsave.AUTOSAVE_IMAGE}
                        for n, b in saves.items()]}
    (d / 'info.json').write_text(json.dumps(public), 'utf-8')
    platform_prune(root, ENC_KEEP)
    return public

def enc_upload(uid, name):
    d = enc_root() / 'uploads' / str(uid)
    if not isinstance(uid, str) or not XBOX_ID_RE.fullmatch(uid) or not (d / 'info.json').is_file():
        raise Fail('enc_no_upload')
    info = json.loads((d / 'info.json').read_text('utf-8'))
    if not isinstance(name, str) or name not in [s['name'] for s in info.get('saves', [])] or not (d / name).is_file():
        raise Fail('bad_slot')
    return d / name, info

def enc_keep(keep, image, top, info):
    name = info['name']
    (keep / 'image').mkdir(parents=True)
    shutil.copyfile(image, keep / 'image' / name)
    shutil.copytree(top, keep / 'source' / name)
    (keep / 'info.json').write_text(json.dumps(info), 'utf-8')

def enc_info(enc):
    try:
        info = json.loads((Path(enc) / 'info.json').read_text('utf-8'))
    except (OSError, ValueError):
        return None
    return info if isinstance(info, dict) and encsave.IMAGE_RE.fullmatch(str(info.get('name'))) else None

def enc_title(enc):
    return (enc_info(enc) or {}).get('subtitle') or None

def enc_export_info(enc):
    try:
        meta = json.loads((Path(enc) / 'export' / 'export.json').read_text('utf-8'))
    except (OSError, ValueError):
        return None
    return meta if isinstance(meta, dict) and (Path(enc) / 'export' / str(meta.get('name'))).is_file() else None

def enc_public(dest):
    dest = Path(dest)
    enc = dest / ENC_DIR
    info = enc_info(enc)
    if info is None:
        return None
    out = {k: info.get(k) for k in ('name', 'inner', 'size', 'account', 'titleId', 'fileName')}
    out.update(experimental=True, tested=False, export=None)
    meta = enc_export_info(enc)
    if meta:
        edited = dest / 'edited' / info['inner']
        current = edited if edited.is_file() else dest / 'dec' / info['name'] / info['inner']
        try:
            now = hashlib.sha256(current.read_bytes()).hexdigest()
        except OSError:
            now = None
        out['export'] = {k: meta.get(k) for k in ('name', 'size', 'account', 'accountChanged', 'time', 'created')}
        out['export']['cloudRisk'] = meta.get('cloudRisk') is True
        out['export']['upToDate'] = now is not None and now == meta.get('jsavSha256')
    return out

def enc_refresh():
    if STATE.get('localEdit') and STATE.get('encrypted') and STATE.get('session'):
        STATE['encrypted'] = enc_public(STATE['session'])

def enc_open_start(uid, name):
    with LOCK:
        if JOB['status'] == 'running' or STATE.get('localEdit'):
            raise Fail('busy')
    image, info = enc_upload(uid, name)
    backend = enc_backend()
    return start_job('enc-open', lambda: job_enc_open(image, name, info, backend))

def job_enc_open(image, name, upload, backend):
    stage('enc_decrypting')
    work = enc_root() / 'work' / secrets.token_hex(12)
    work.mkdir(parents=True)
    try:
        try:
            slot = load_slot(work, name, image, backend)
        except Unreadable as u:
            raise Fail({'damaged': 'enc_decrypt_bad_backup' if u.backup else 'enc_decrypt_bad',
                        'decrypt': 'enc_decrypt_failed', 'empty': 'enc_save_empty'}.get(u.why, 'save_layout_changed'), name)
        stage('enc_checking')
        top = Path(slot['dir'])
        problem = encsave.sce_sys_problem(str(top))
        if problem:
            raise Fail(problem, 'the decrypted copy of %s' % name)
        sfo_raw = (top / 'sce_sys' / 'param.sfo').read_bytes()
        try:
            account = encsave.account_of(sfo_raw)
            encsave.newer_chives((top / 'chives.dat').read_bytes())
        except encsave.EncSaveError as e:
            raise Fail(e.code, e.detail)
        size = image.stat().st_size
        said = encsave.image_size_of(str(top))
        if said is not None and said != size:
            log('chives.json says the image had %d bytes; the file has %d' % (said, size))
        try:
            log(encsave.allocation_line(name, encsave.check_allocation(str(top))))
        except encsave.EncSaveError as e:
            raise Fail(e.code, e.detail)
        sfo = sfo_fields(top / 'sce_sys' / 'param.sfo')
        subtitle = sfo.get('SUBTITLE') if isinstance(sfo.get('SUBTITLE'), str) else ''
        title_id = sfo.get('TITLE_ID') if isinstance(sfo.get('TITLE_ID'), str) else ''
        inner = slot['inner']
        info = {'name': name, 'inner': inner, 'size': size, 'account': account, 'titleId': title_id[:16], 'subtitle': subtitle,
                'fileName': upload.get('fileName'), 'sha256': backup_digest(image), 'created': int(time.time())}
        log('Encrypted save %s: %d bytes, %s, %s' % (name, size, title_id or 'no title ID',
                                                     'an account never activated for PSN' if account == '0' * 16 else 'an activated account'))
        keep = work / 'keep'
        enc_keep(keep, image, top, info)
        data = (top / inner).read_bytes()
        open_decrypted(inner, data, subtitle, platform_from_backup(top, inner, data, subtitle),
                       saved_at=savetimes.from_params(sfo.get('PARAMS')), encrypted=keep, in_job=True)
        stage('enc_opened')
    finally:
        shutil.rmtree(work, ignore_errors=True)

def enc_export_start(body):
    with LOCK:
        if not STATE.get('localEdit') or body.get('selectionId') != STATE.get('selectionId'):
            raise Fail('selection_changed')
        if not STATE.get('encrypted'):
            raise Fail('enc_not_open')
        if JOB['status'] == 'running':
            raise Fail('busy')
        selection, info = STATE['selectionId'], enc_info(Path(STATE['session']) / ENC_DIR)
    if info is None:
        raise Fail('enc_not_open')
    given = body.get('account')
    try:
        account = info['account'] if given in (None, '') else encsave.checked_account(given)
    except encsave.EncSaveError as e:
        raise Fail(e.code, e.detail)
    backend = enc_backend()
    return start_job('enc-export', lambda: job_enc_export(selection, account, backend))

def job_enc_export(selection, account, backend):
    with LOCK:
        if not STATE.get('localEdit') or STATE.get('selectionId') != selection:
            raise Fail('selection_changed')
        sess, slot = Path(STATE['session']), STATE['slots'][0]
    enc = sess / ENC_DIR
    info = enc_info(enc)
    if info is None:
        raise Fail('enc_not_open')
    name = info['name']
    stage('enc_preparing')
    jsav = local_result(slot).read_bytes()
    if name == savedit.AUTOSAVE_FILE and len(jsav) > savedit.AUTOSAVE_MAX:
        raise Fail('save_autosave_too_big', '%d bytes, at most %d' % (len(jsav), savedit.AUTOSAVE_MAX))
    work = enc / 'work'
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir()
    try:
        try:
            z, made = encsave.build_workspace(str(enc / 'source' / name), name, jsav, account, str(work))
        except encsave.EncSaveError as e:
            raise Fail(e.code, e.detail)
        log('Export: header time %d, %s account%s' % (made['time'], 'zero' if made['account'] == '0' * 16 else 'the',
                                                      ' (changed from the save\'s own)' if made['accountChanged'] else ''))
        log(encsave.allocation_line(name, made['allocation']))
        stage('encrypting')
        out = work / ('out-' + name)
        backend.encrypt(z, made['account'], str(out), on_status=lambda s: log('encrypt: ' + s))
        stage('enc_checking')
        blocks = made['allocation'].get('newImageBlocks')
        size = blocks * encsave.PFS_BLOCK if blocks and blocks != made['allocation'].get('imageBlocks') else info['size']
        try:
            encsave.check_result(str(out), size)
        except encsave.EncSaveError as e:
            raise Fail(e.code, e.detail)
        risk = bool(allocation_warning(out, made['allocation'], name))
        exp = enc / 'export'
        shutil.rmtree(exp, ignore_errors=True)
        exp.mkdir()
        os.replace(out, exp / name)
        meta = {'name': name, 'size': size, 'account': made['account'], 'accountChanged': made['accountChanged'],
                'time': made['time'], 'created': int(time.time()), 'jsavSha256': hashlib.sha256(jsav).hexdigest(),
                'cloudRisk': risk}
        (exp / 'export.json').write_text(json.dumps(meta), 'utf-8')
        with LOCK:
            if STATE.get('session') == str(sess):
                STATE['encrypted'] = enc_public(sess)
        stage('enc_exported')
    finally:
        shutil.rmtree(work, ignore_errors=True)

def enc_download(selection):
    with LOCK:
        if not STATE.get('localEdit') or selection != STATE.get('selectionId') or not STATE.get('encrypted'):
            raise Fail('selection_changed')
        enc = Path(STATE['session']) / ENC_DIR
    meta = enc_export_info(enc)
    if meta is None:
        raise Fail('enc_no_export')
    return (enc / 'export' / meta['name']).read_bytes(), meta['name']

def content_disposition(name):
    from urllib.parse import quote
    plain = re.sub(r'[^A-Za-z0-9 ._()-]', '_', name) or 'save'
    return 'attachment; filename="%s"; filename*=UTF-8\'\'%s' % (plain, quote(name))

def same_origin(origin, port=None):
    port = PORT if port is None else port
    m = re.fullmatch(r'http://(%s)(?::(\d{1,5}))?' % '|'.join(re.escape(h) for h in OK_HOSTS), origin or '')
    return bool(m) and int(m.group(2) or 80) == port

class H(BaseHTTPRequestHandler):
    server_version = "SaveGarage"

    def log_message(self, *a):
        pass

    def setup(self):
        START_SEEN['connections'] += 1
        super().setup()

    def parse_request(self):
        START_SEEN['requests'] += 1
        return super().parse_request()

    def _send(self, code, obj=None, raw=None, ctype='application/json; charset=utf-8', headers=None):
        body = raw if raw is not None else json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code); self.send_header('Content-Type', ctype); self.send_header('Content-Length', str(len(body)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        if 'Cache-Control' not in (headers or {}):
            self.send_header('Cache-Control', 'no-store')
        if 'X-Content-Type-Options' not in (headers or {}):
            self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.end_headers(); self.wfile.write(body)

    def _octets(self, n, limit=xboxsave.MAX_FILE, empty=False):
        if self.headers.get_content_type() != 'application/octet-stream' or not (0 if empty else 1) <= n <= limit:
            raise Fail('xbox_bad_upload', 'application/octet-stream, 1 to %d bytes' % limit)
        data = self.rfile.read(n) if n else b''
        if len(data) != n:
            raise Fail('xbox_bad_upload', 'the upload ended early')
        return data

    def _no_form(self):
        ctype = (self.headers.get('Content-Type') or '').split(';')[0].strip().lower()
        if ctype in FORM_TYPES and not (TOKEN and self.headers.get('X-SaveGarage-Token')):
            raise Fail('bad_request', 'Content-Type %s: a JSON request is sent as application/json' % ctype)

    def _json_body(self, n):
        self._no_form()
        if not 0 < n <= 65536:
            raise Fail('bad_request')
        body = json.loads(self.rfile.read(n) or b'{}')
        if not isinstance(body, dict):
            raise Fail('bad_request')
        return body

    def _xbox(self, method, url, n=0):
        path, q = url.path, parse_qs(url.query)
        try:
            try:
                local = ipaddress.ip_address(self.client_address[0]).is_loopback
            except ValueError:
                local = False
            if not local:
                return self._send(403, {'error': 'forbidden'})
            if method == 'GET' and path == '/api/xbox/status':
                return self._send(200, xbox_status())
            if method == 'GET' and path == '/api/xbox/jsav':
                d = xbox_import_dir((q.get('id') or [''])[0])
                name = json.loads((d / 'info.json').read_text('utf-8'))['name']
                return self._send(200, raw=(d / 'save.jsav').read_bytes(), ctype='application/octet-stream',
                                  headers={'Content-Disposition': 'attachment; filename="%s"' % name})
            if method == 'POST' and path == '/api/xbox/inspect':
                return self._send(200, xboxsave.detect(self._octets(n)))
            if method == 'POST' and path == '/api/xbox/import':
                return self._send(200, xbox_import(self._octets(n)))
            if method == 'POST' and path == '/api/xbox/export':
                if q.get('slot'):
                    if JOB['status'] == 'running':
                        raise Fail('busy')
                    data = xbox_export_slot(q['slot'][0])
                elif q.get('id'):
                    data = xbox_export_import(q['id'][0], self._octets(n, empty=True) if n else None)
                else:
                    raise Fail('bad_request')
                z, name = xbox_zip(data)
                return self._send(200, raw=z, ctype='application/zip',
                                  headers={'Content-Disposition': 'attachment; filename="%s"' % name})
            if method == 'GET' and path == '/api/platform/status':
                return self._send(200, platform_status())
            if method == 'POST' and path == '/api/platform/inspect':
                return self._send(200, platform_store((q.get('name') or [''])[0], self._octets(n, limit=platforms.MAX_UPLOAD)))
            if method == 'POST' and path == '/api/platform/open':
                body = self._json_body(n)
                platform_open(body.get('id'), body.get('save'), body.get('platform'))
                return self._send(200, public_state())
            if method == 'POST' and path == '/api/platform/export':
                return self._send(200, platform_export(self._json_body(n)))
            if method == 'GET' and path == '/api/platform/download':
                data, info = platform_download((q.get('id') or [''])[0])
                return self._send(200, raw=data, ctype='application/zip' if info['name'].endswith('.zip') else 'application/octet-stream',
                                  headers={'Content-Disposition': content_disposition(info['name'])})
            if method == 'GET' and path == '/api/vodka/status':
                return self._send(200, vodka_status())
            if method == 'POST' and path == '/api/vodka/folder':
                return self._send(200, vodka_choose(self._json_body(n)))
            if method == 'POST' and path == '/api/vodka/open':
                vodka_open(self._json_body(n))
                return self._send(200, public_state())
            if method == 'POST' and path == '/api/vodka/write':
                return self._send(200, vodka_write(self._json_body(n)))
            if method == 'POST' and path == '/api/xbox/keys':
                if self.headers.get_content_type() == 'application/octet-stream':
                    if n > xboxsave.MAX_KEY_FILE:
                        raise Fail('xbox_keys_unknown', 'file too big for the key file')
                    xbox_install_keys(self._octets(n, limit=xboxsave.MAX_KEY_FILE))
                else:
                    self._no_form()
                    body = json.loads(self.rfile.read(n) or b'{}') if 0 < n <= 4096 else {}
                    if not isinstance(body, dict):
                        raise Fail('bad_request')
                    if body.get('forget') is True:
                        (xbox_dir() / 'keys.json').unlink(missing_ok=True)
                    elif body.get('fetch') is True:
                        xbox_fetch_keys()
                    else:
                        raise Fail('bad_request')
                return self._send(200, xbox_status())
            return self._send(404, {'error': 'not_found'})
        except xboxsave.XboxSaveError as e:
            body = {'error': e.code, 'detail': e.detail}
            if getattr(e, 'info', None):
                body['vodka'] = e.info
            return self._send(409, body)
        except Fail as e:
            return self._send_fail(e)
        except (KeyError, ValueError) as e:
            return self._send(400, {'error': 'bad_request', 'detail': repr(e)[:300]})
        except Exception as e:
            coded = os_fail(e)
            if coded is not None:
                return self._send_fail(coded)
            return self._send(500, {'error': 'internal', 'detail': self._why(e)})

    def _enc(self, method, url, n=0):
        path, q = url.path, parse_qs(url.query)
        try:
            if method == 'POST' and path == '/api/local-enc/inspect':
                return self._send(200, enc_store((q.get('name') or [''])[0], self._octets(n, limit=encsave.MAX_UPLOAD)))
            if method == 'POST' and path == '/api/local-enc/open':
                body = self._json_body(n)
                return self._send(200, {'job': enc_open_start(body.get('id'), body.get('name'))})
            if method == 'POST' and path == '/api/local-enc/export':
                return self._send(200, {'job': enc_export_start(self._json_body(n))})
            if method == 'GET' and path == '/api/local-enc/download':
                data, name = enc_download((q.get('selectionId') or [''])[0])
                return self._send(200, raw=data, ctype='application/octet-stream',
                                  headers={'Content-Disposition': content_disposition(name)})
            return self._send(404, {'error': 'not_found'})
        except xboxsave.XboxSaveError as e:
            return self._send(409, {'error': e.code, 'detail': e.detail})
        except Fail as e:
            return self._send_fail(e)
        except (KeyError, ValueError) as e:
            return self._send(400, {'error': 'bad_request', 'detail': repr(e)[:300]})
        except Exception as e:
            coded = os_fail(e)
            if coded is not None:
                return self._send_fail(coded)
            return self._send(500, {'error': 'internal', 'detail': self._why(e)})

    def _send_fail(self, e):
        body = {'error': e.code, 'detail': str(e.detail)}
        if e.code == 'disk_full':
            body['detail'] = scrub(body['detail'])
            body.update({k: e.info[k] for k in ('free', 'need') if k in e.info})
        elif e.code == 'data_folder_denied':
            body['detail'] = scrub(body['detail'])
        if isinstance(e.info.get('found'), dict):
            body['found'] = e.info['found']
        return self._send(409, body)

    def _local_only(self, token=True):
        REQUEST.loopback = False
        try:
            client = ipaddress.ip_address(self.client_address[0])
        except ValueError:
            return False
        REQUEST.loopback = client.is_loopback
        path = urlsplit(self.path).path
        paired = extras_devices.device_ok(client, path, getattr(self, 'command', ''), ALLOW_NETS, bool(TOKEN), lambda: self._has_token())
        if paired:
            REQUEST.loopback = True
        if extras_devices.ON and not client.is_loopback and (extras_devices.never(path) or extras_devices.is_phone(self.headers.get('User-Agent'))):
            return False
        if not client.is_loopback and not paired and (path.startswith(('/api/local-', '/api/xbox-cloud/', '/api/worker/', '/api/mymods/hq')) or path in
                ('/api/open-history', '/api/recover-slot', '/api/offline-backups', '/api/open-backup-slot', '/api/signout')
                or (getattr(self, 'command', '') == 'POST' and path.startswith('/api/outfit-art'))
                or (STATE.get('localEdit') and path.startswith('/api/'))):
            return False
        if not any(client in net for net in ALLOW_NETS):
            return False
        host = (self.headers.get('Host') or '').split(':')[0]
        if host not in OK_HOSTS:
            return False
        o = self.headers.get('Origin')
        if o and not same_origin(o, self._port()):
            return False
        return not (token and TOKEN) or self._has_token()

    def _models_cache_base(self):
        host = (self.headers.get('Host') or '').split(':')[0]
        return 'http://%s:%d%s' % (host, self._port(), assetcache.PREFIX) if host in OK_HOSTS else None

    def _models_cache(self, rel):
        grant = ASSET_GRANTS.get() if assetcache.enabled(CFG) and models3d.needs_grant(CFG) else None
        g = grant.get('grant') if isinstance(grant, dict) else None
        if not isinstance(g, str) or not models3d.GRANT_RE.match(g):
            return self._send(404, {'error': 'not_found'})
        got = assetcache.get(DATA / 'assets3d-cache', rel, '%sg/%s/' % (models3d.DEFAULT_ASSETS, g))
        if not got:
            return self._send(404, {'error': 'not_found'})
        return self._send(200, raw=got[0], ctype=got[1], headers={'Cache-Control': 'private, max-age=86400'})

    def _port(self):
        try:
            return int(self.server.server_address[1])
        except (AttributeError, IndexError, TypeError, ValueError):
            return PORT

    def _has_token(self):
        if not TOKEN:
            return True
        got = self.headers.get('X-SaveGarage-Token')
        if got is None:
            for part in (self.headers.get('Cookie') or '').split(';'):
                name, _, value = part.strip().partition('=')
                if name == COOKIE:
                    got = value
                    break
        return got is not None and secrets.compare_digest(got.encode('utf-8', 'replace'), TOKEN.encode('ascii'))

    def _start_session(self, given):
        if not self._local_only(token=False) or not secrets.compare_digest(given.encode('utf-8', 'replace'), TOKEN.encode('ascii')):
            return self._send(403, {'error': 'forbidden'})
        self.send_response(303)
        self.send_header('Location', '/')
        self.send_header('Set-Cookie', '%s=%s; Path=/; HttpOnly; SameSite=Strict%s' % (COOKIE, TOKEN, '; Max-Age=31536000' if extras_devices.ON else ''))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', '0')
        self.end_headers()

    def send_response(self, code, message=None):
        self._answered = True
        super().send_response(code, message)

    def _why(self, e):
        return internal_detail(e, '%s %s' % (getattr(self, 'command', '') or '?', urlsplit(self.path or '').path))

    def _unexpected(self, e):
        if isinstance(e, (BrokenPipeError, ConnectionResetError, ConnectionAbortedError)):
            return
        why = self._why(e)
        say_log('internal error: ' + why)
        if getattr(self, '_answered', False):
            return
        try:
            self._send(500, {'error': 'internal', 'detail': why})
        except OSError:
            pass

    def do_GET(self):
        self._answered = False
        try:
            self._do_get()
        except Exception as e:
            self._unexpected(e)

    def _do_get(self):
        path = urlsplit(self.path).path
        extras_warm.seen(path)
        if path == '/api/state' or not path.startswith('/api/'):
            with watch_slow('GET ' + path):
                return self._get()
        return self._get()

    def _get(self):
        url = urlsplit(self.path)
        path = url.path
        if TOKEN and path == '/' and 'sg_token' in parse_qs(url.query):
            return self._start_session(parse_qs(url.query)['sg_token'][0])
        if extras_devices.ON and extras_devices.is_phone(self.headers.get('User-Agent')) and extras_devices.away(self.client_address[0]):
            return self._send(403, raw=extras_devices.PHONE_PAGE, ctype='text/html; charset=utf-8')
        if extras_devices.ON and TOKEN and path == '/pair':
            if not self._local_only(token=False):
                return self._send(403, {'error': 'forbidden'})
            code = parse_qs(url.query).get('code')
            if code and extras_devices.pair_check(code[0]):
                return self._start_session(TOKEN)
            return self._send(403 if code else 200, raw=extras_devices.pair_page(bool(code)), ctype='text/html; charset=utf-8')
        if not self._local_only():
            if TOKEN and not path.startswith('/api/') and self._local_only(token=False):
                return self._send(403, raw=CLOSED_PAGE, ctype='text/html; charset=utf-8')
            return self._send(403, {'error': 'forbidden'})
        if WEBEDIT and path == '/api/webedit/download':
            with LOCK:
                if not STATE.get('localEdit') or not STATE.get('slots'):
                    return self._send(404, {'error': 'no_session'})
                slot = STATE['slots'][0]
            try:
                data = local_result(slot).read_bytes()
            except OSError:
                return self._send(404, {'error': 'no_session'})
            return self._send(200, raw=data, ctype='application/octet-stream',
                              headers={'Content-Disposition': content_disposition(slot['inner']), 'X-Content-Type-Options': 'nosniff'})
        if WEBEDIT and webedit_refused(path):
            return self._send(403, {'error': 'web_edit_disabled'})
        if path.startswith(('/api/xbox/', '/api/platform/', '/api/vodka/')):
            return self._xbox('GET', url)
        if path == '/api/local-garlic-backups':
            if not G.key or DEV_KEY or not G.install_id:
                return self._send(200, {'available': False})
            try:
                return self._send(200, garlicbackups.listing(G))
            except (garlicbackups.BackupError, garlic.GarlicError, OSError):
                return self._send(503, {'error': 'garlic_backup'})
        if path.startswith('/api/local-enc/'):
            return self._enc('GET', url)
        if path == '/api/local-file':
            with LOCK:
                if (not STATE.get('localEdit') or parse_qs(url.query).get('selectionId') != [STATE['selectionId']]):
                    return self._send(409, {'error': 'selection_changed'})
                return self._send(200, raw=local_result(STATE['slots'][0]).read_bytes(), ctype='application/octet-stream')
        if path == '/api/offline-backups':
            backups = offline_backups()
            query = parse_qs(url.query)
            if 'backup' in query:
                session = _resolve_offline_session(query['backup'][0])
                if session is None:
                    return self._send(404, {'error': 'bad_slot'})
                saves = backup_saves(session)
                notes, owner = note_store(), download_owner(source_snapshot(session))
                keys = {name: download_note_key(session, name, owner) for name in saves}
                return self._send(200, {'slots': {name: s['title'] for name, s in saves.items()},
                                        'savedAt': {name: s['savedAt'] for name, s in saves.items()},
                                        'waiting': kept_waiting(query['backup'][0], session),
                                        'notes': {name: dict(notes.get(k) or {}, key=k) for name, k in keys.items() if k}})
            return self._send(200, dict(downloads_listing(), folder=str(saves_folder())))
        if path == '/api/drafts':
            keys = [k for k in parse_qs(url.query).get('keys', [''])[0].split(',') if k][:64]
            mine = draft_keys()
            return self._send(200, {'drafts': draft_store().get([k for k in keys if k in mine])})
        if path == '/api/my-outfits':
            try:
                return self._send(200, {'outfits': my_outfits().list(), 'max': myoutfits.MAX})
            except myoutfits.fl.FeatureError as e:
                return self._send(200, {'refused': str(e), 'outfits': [], 'max': myoutfits.MAX})
        if path == '/api/local-library':
            return self._send(200, {'files': local_edit_files()})
        if path == '/api/local-history':
            with LOCK:
                history = snapshot_history()
                recoveries = [{'id': recovery_key(copy), 'date': date, 'created': int(recovery_made(copy))}
                                  for date in sorted(history, reverse=True) for copy in recovery_copies(history[date])]
                host = (STATE.get('console') or {}).get('hostId')
                others = downloads_listing(exclude=host) if host else downloads_listing()
                return self._send(200, {'sessions': sorted(history, reverse=True), 'recoveries': recoveries,
                                            'sent': [k for k, p in history.items() if (p / 'uploaded').exists()],
                                            'notDecrypted': [k for k, p in history.items() if not has_decrypted(p)],
                                            'restored': [k for k, p in history.items() if (p / 'cloud-restore').exists()] + others['restored'],
                                            'console': host, 'consoles': others['consoles'],
                                            'elsewhere': others['backups'], 'elsewhereRecoveries': others['recoveries'],
                                            'elsewhereSent': others['sentIds'], 'elsewhereNotDecrypted': others['notDecrypted'],
                                            'folder': str(saves_folder())})
        if path == '/api/pending-decrypt':
            return self._send(200, {'pending': pending_decrypt_public()})
        if path == '/api/garlic/stats':
            return self._send(200, GARLIC_STATS.get())
        if path == '/api/key-check':
            return self._send(200, key_service_check())
        if path == '/api/firewall':
            return self._send(200, winfirewall.status(FW_PROGRAM))
        if path == '/api/update/notes':
            return self._send(200, UPDATER.notes())
        if path == '/api/state':
            LAST_SEEN['t'] = time.time()
            state = public_state(polling=parse_qs(url.query).get('verifyBackup') != ['1'])
            if extras_devices.away(self.client_address[0]):
                state['update'] = None
            state['devices'] = extras_devices.ON
            return self._send(200, state)
        if path == '/api/savedata':
            q = parse_qs(url.query)
            slot = slot_by_file((q.get('file') or [''])[0]) if STATE['session'] else None
            if not slot:
                return self._send(404, {'error': 'no_slot'})
            try:
                import savebrowse
                b = slot_bytes(slot)
                if not q.get('section'):
                    return self._send(200, {'sections': savebrowse.sections(b)})
                p = json.loads((q.get('path') or ['[]'])[0])
                if not isinstance(p, list) or not all(isinstance(x, (str, int)) for x in p):
                    raise ValueError('bad path')
                offset = int((q.get('offset') or ['0'])[0])
                if offset < 0:
                    raise ValueError('bad offset')
                return self._send(200, savebrowse.node(b, int(q['section'][0], 16), p, offset, 200))
            except Exception as e:
                return self._send(400, {'error': 'bad_request', 'detail': repr(e)[:300]})
        if path == '/api/world':
            slot = slot_by_file((parse_qs(url.query).get('file') or [''])[0]) if STATE['session'] else None
            if not slot:
                return self._send(404, {'error': 'no_slot'})
            try:
                import world, player, levels, growth, fog, teleport, radio, phonecontacts, newsapp, extras_needs, season, placed
                b = slot_bytes(slot)
                out = world.read(b)
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
            out['errors'] = {}
            mods = (('player', player), ('levels', levels), ('growth', growth), ('fog', fog), ('radio', radio), ('contacts', phonecontacts),
                    ('news', newsapp), ('needs', extras_needs), ('season', season), ('builder', placed)) + ((('teleport', teleport),) if savedit.TELEPORT else ())
            for key, mod in mods:
                try:
                    out[key] = mod.read(b)
                except Exception as e:
                    out[key], out['errors'][key] = None, repr(e)[:200]
            return self._send(200, out)
        if path == '/api/teleport/ground':
            if not savedit.TELEPORT:
                return self._send(404, {'error': 'not_found'})
            q = parse_qs(url.query)
            try:
                import teleport
                x, y = (float((q.get(a) or [''])[0]) for a in ('x', 'y'))
                level = (q.get('level') or ['street'])[0]
                if level not in teleport.LEVELS:
                    raise ValueError(level)
                return self._send(200, dict(teleport.ground(x, y, level), problem=None))
            except ValueError:
                return self._send(400, {'error': 'bad_request'})
            except Exception as e:
                import featurelib
                if isinstance(e, featurelib.FeatureError):
                    return self._send(200, {'problem': str(e)})
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path == '/api/completion':
            slot = slot_by_file((parse_qs(url.query).get('file') or [''])[0]) if STATE['session'] else None
            if not slot:
                return self._send(404, {'error': 'no_slot'})
            try:
                b = slot_bytes(slot)
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
            def build():
                out, errors = {}, {}
                for key, fn in completion_readers(b, out):
                    try:
                        out[key] = fn()
                    except Exception as e:
                        out[key], errors[key] = None, repr(e)[:200]
                out['errors'] = errors
                return json.dumps(out, ensure_ascii=False).encode('utf-8')
            return self._send(200, raw=cached(('completion', slot['file'], hashlib.sha256(b).digest()), build))
        if path == '/api/progress-export':
            q = parse_qs(url.query)
            slot = slot_by_file((q.get('file') or [''])[0]) if STATE['session'] else None
            if not slot:
                return self._send(404, {'error': 'no_slot'})
            fmt = (q.get('format') or ['json'])[0]
            if fmt not in ('json', 'csv'):
                return self._send(400, {'error': 'bad_request'})
            try:
                import progexport
                doc = progress_export(slot_bytes(slot))
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
            name = progexport.file_name(doc, fmt)
            if fmt == 'csv':
                return self._send(200, raw=progexport.to_csv(doc).encode('utf-8'), ctype='text/csv; charset=utf-8',
                                  headers={'Content-Disposition': 'attachment; filename="%s"' % name, 'X-Content-Type-Options': 'nosniff'})
            return self._send(200, raw=json.dumps(doc, ensure_ascii=False, indent=1).encode('utf-8'),
                              headers={'Content-Disposition': 'attachment; filename="%s"' % name, 'X-Content-Type-Options': 'nosniff'})
        if path == '/api/completion/reapply':
            slot = slot_by_file((parse_qs(url.query).get('file') or [''])[0]) if STATE['session'] else None
            if not slot:
                return self._send(404, {'error': 'no_slot'})
            try:
                import reapply
                return self._send(200, {'lines': cached(('reapply', slot['file']), lambda: reapply.check(slot_bytes(slot)))})
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path == '/api/trophies':
            slot = slot_by_file((parse_qs(url.query).get('file') or [''])[0]) if STATE['session'] else None
            if not slot:
                return self._send(404, {'error': 'no_slot'})
            try:
                import trophydata
                return self._send(200, trophydata.read(slot_bytes(slot)))
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path == '/api/missions':
            slot = slot_by_file((parse_qs(url.query).get('file') or [''])[0]) if STATE['session'] else None
            if not slot:
                return self._send(404, {'error': 'no_slot'})
            try:
                import missions
                return self._send(200, missions.read(slot_bytes(slot)))
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path == '/api/items/catalog':
            try:
                return self._send(200, raw=item_catalog())
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path == '/api/garments':
            try:
                return self._send(200, raw=garment_catalog())
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path == '/api/garment-names':
            try:
                lang = (parse_qs(url.query).get('lang') or [''])[0]
                return self._send(200, raw=garment_names(lang if re.fullmatch(r'[a-zA-Z]{2}(?:-[A-Za-z]{2})?', lang) else 'en'))
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path == '/api/player-pieces':
            import extras_gear
            return self._send(200, {'rows': extras_gear.rows()})
        if path == '/api/player-pieces/look':
            import playerpieces
            ids = (parse_qs(url.query).get('ids') or [''])[0].split(',')[:64]
            return self._send(200, playerpieces.look([i for i in ids if re.fullmatch(r'[0-9a-f]{8}', i)]))
        if path == '/api/models3d':
            grant = ASSET_GRANTS.get(force=parse_qs(url.query).get('renew') == ['1']) if models3d.needs_grant(CFG) else None
            out = models3d.index(CFG, grant, self._models_cache_base() if assetcache.enabled(CFG) else None)
            if MAP_ART_DIR:
                out = dict(out, mapArt='/mapart/')
            return self._send(200, out)
        if path == '/api/outfit-art':
            try:
                return self._send(200, outfit_art_manifest())
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path.startswith('/api/outfit-art/'):
            got = outfit_art_file(path[len('/api/outfit-art/'):])
            if not got:
                return self._send(404, {'error': 'not_found'})
            return self._send(200, raw=got[0], ctype=got[1], headers={'X-Content-Type-Options': 'nosniff'})
        if path == '/api/items':
            slot = slot_by_file((parse_qs(url.query).get('file') or [''])[0]) if STATE['session'] else None
            if not slot:
                return self._send(404, {'error': 'no_slot'})
            try:
                return self._send(200, slot_items(slot))
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path == '/api/charlooks/now':
            slot = slot_by_file((parse_qs(url.query).get('file') or [''])[0]) if STATE['session'] else None
            if not slot:
                return self._send(404, {'error': 'no_slot'})
            try:
                return self._send(200, slot_looks_now(slot))
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path == '/api/charlooks/presets':
            try:
                import charlooks
                with charlooks.session_scope(charlooks_customs()):
                    return self._send(200, charlooks.generated())
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path == '/api/charlooks/npc-tattoos':
            try:
                import npctattoos
                return self._send(200, npctattoos.read())
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path == '/api/charlooks/npc-tattoos-all':
            try:
                import npctattoolist
                return self._send(200, npctattoolist.read())
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path == '/api/charlooks/hairs':
            try:
                import npchairs
                return self._send(200, npchairs.gallery())
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path == '/api/charlooks/hash':
            q = parse_qs(url.query)
            try:
                import charlookshash
                import featurelib as _fl
                one = lambda k: (q.get(k) or [''])[0][:120]
                return self._send(200, charlookshash.check(one('who'), one('part'), one('hash'), one('slot') or None))
            except _fl.FeatureError as e:
                return self._send(200, {'refused': str(e)})
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path == '/api/modded-looks':
            try:
                import moddedlooks
                return self._send(200, moddedlooks.read())
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path in ('/api/outfit-editor', '/api/outfit-editor/export'):
            q = parse_qs(url.query)
            slot = slot_by_file((q.get('file') or [''])[0]) if STATE['session'] else None
            if not slot:
                return self._send(404, {'error': 'no_slot'})
            try:
                import outfiteditor
                if path == '/api/outfit-editor':
                    return self._send(200, cached(('outfitEditor', slot['file']), lambda: outfiteditor.read(slot_bytes(slot))))
                return self._send(200, outfiteditor.export(slot_bytes(slot), (q.get('who') or [''])[0], (q.get('slot') or [''])[0]))
            except Exception as e:
                code = str(e) if type(e).__name__ == 'FeatureError' else 'internal'
                return self._send(400 if code != 'internal' else 500, {'error': code, 'detail': self._why(e) if code == 'internal' else scrub(repr(e))[:300]})
        if path == '/api/extras/gameslots':
            q = parse_qs(url.query)
            slot = slot_by_file((q.get('file') or [''])[0]) if STATE['session'] else None
            if not slot:
                return self._send(404, {'error': 'no_slot'})
            try:
                import extras_gameslots
                return self._send(200, extras_gameslots.read(slot_bytes(slot)))
            except Exception as e:
                code = str(e) if type(e).__name__ == 'FeatureError' else 'internal'
                return self._send(400 if code != 'internal' else 500, {'error': code, 'detail': repr(e)[:300]})
        if path == '/api/extras/devices':
            try:
                here = ipaddress.ip_address(self.client_address[0]).is_loopback
            except ValueError:
                here = False
            if not here:
                return self._send(403, {'error': 'forbidden'})
            link = extras_devices.link(PORT, TOKEN)
            return self._send(200, {'on': link['on'], 'reason': link.get('reason'), 'host': link.get('host'), 'port': PORT,
                                    'saved': extras_devices_boot.load(DATA).get('on') is True, 'can': not MAC, 'windows': os.name == 'nt',
                                    'ours': bool(os.environ.get(extras_devices_boot.MARK))})
        if path in ('/api/extras/read', '/api/extras/vault', '/api/extras/vault/summary', '/api/extras/restore'):
            q = parse_qs(url.query)
            try:
                import extras_layer, extras_vault
                if path == '/api/extras/vault':
                    return self._send(200, xbox_cloud().history())
                if path == '/api/extras/vault/summary':
                    jsav = extras_vault.kept_save(sys.modules[__name__], (q.get('backup') or [''])[0], (q.get('container') or [''])[0])
                    return self._send(200, extras_vault.summary(jsav))
                slot = slot_by_file((q.get('file') or [''])[0]) if STATE['session'] else None
                if not slot:
                    return self._send(404, {'error': 'no_slot'})
                if path == '/api/extras/restore':
                    import extras_restore
                    jsav = extras_vault.kept_save(sys.modules[__name__], (q.get('backup') or [''])[0], (q.get('container') or [''])[0])
                    return self._send(200, extras_restore.compare(jsav, slot_bytes(slot)))
                if (q.get('what') or [''])[0] == 'compare':
                    other = slot_by_file((q.get('other') or [''])[0])
                    if not other:
                        return self._send(404, {'error': 'no_slot'})
                    import extras_compare
                    return self._send(200, extras_compare.compare(slot_bytes(slot), slot_bytes(other)))
                return self._send(200, extras_layer.read((q.get('what') or [''])[0], slot_bytes(slot)))
            except Exception as e:
                code = str(e) if type(e).__name__ in ('FeatureError', 'LayerError', 'StandoutError', 'ValueError', 'ToolError', 'CodedError') else 'internal'
                return self._send(400 if code != 'internal' else 500, {'error': code[:80], 'detail': repr(e)[:300]})
        if path in ('/api/extras/more/file', '/api/extras/more/kept'):
            import extras_more
            if not ipaddress.ip_address(self.client_address[0]).is_loopback:
                return self._send(403, {'error': 'forbidden'})
            if path == '/api/extras/more/kept':
                return self._send(200, extras_more.kept())
            q = parse_qs(url.query)
            try:
                data, ctype = extras_more.get((q.get('src') or [''])[0], (q.get('p') or [''])[0], proxy=G.proxy)
            except extras_more.MoreError as e:
                return self._send(400 if str(e).startswith('bad_') else 502, {'error': str(e)})
            return self._send(200, raw=data, ctype=ctype, headers={'Cache-Control': 'private, max-age=86400'})
        if path == '/api/extras/ownhair' or path.startswith('/api/extras/ownhair/'):
            import extras_ownhair
            if path == '/api/extras/ownhair':
                return self._send(200, {'cuts': extras_ownhair.listing(DATA / 'own-hair')})
            data = extras_ownhair.get(DATA / 'own-hair', path.rsplit('/', 1)[1].removesuffix('.glb'))
            return self._send(200, raw=data, ctype='model/gltf-binary') if data else self._send(404, {'error': 'no_file'})
        if path == '/api/extras/ownrooms' or path.startswith('/api/extras/ownrooms/'):
            import extras_ownrooms
            if path == '/api/extras/ownrooms':
                return self._send(200, {'rooms': extras_ownrooms.rooms(DATA / 'own-rooms', UI / 'rooms')})
            room, _, name = path.removeprefix('/api/extras/ownrooms/').partition('/')
            got = extras_ownrooms.find(DATA / 'own-rooms', UI / 'rooms', room, name)
            return self._send(200, raw=got[0], ctype=got[1]) if got else self._send(404, {'error': 'no_file'})
        if path == '/api/extras/owntattoo' or path.startswith('/api/extras/owntattoo/'):
            import extras_owntattoos
            if path == '/api/extras/owntattoo':
                return self._send(200, {'codes': extras_owntattoos.codes(DATA)})
            kind, _, name = path.removeprefix('/api/extras/owntattoo/').partition('/')
            data = extras_owntattoos.get(DATA, kind, name.removesuffix('.png'))
            return self._send(200, raw=data, ctype='image/png', headers={'Cache-Control': 'private, max-age=86400'}) if data else self._send(404, {'error': 'no_file'})
        if path == '/api/mymods/hq':
            import mmhq
            st = mmhq.status(HQ_UI, DATA)
            return self._send(200, st)
        if path == '/api/mymods/char':
            q = parse_qs(url.query)
            slot = slot_by_file((q.get('file') or [''])[0]) if STATE['session'] else None
            if not slot:
                return self._send(404, {'error': 'no_slot'})
            try:
                import mmchar
                out = mmchar.read(slot_bytes(slot))
                if (q.get('cat') or [''])[0]:
                    out['catalogue'] = mmchar.catalogue()
                return self._send(200, out)
            except Exception as e:
                code = str(e) if type(e).__name__ == 'FeatureError' else 'internal'
                return self._send(400 if code != 'internal' else 500, {'error': code, 'detail': self._why(e) if code == 'internal' else scrub(repr(e))[:300]})
        if path == '/api/story-hair':
            q = parse_qs(url.query)
            slot = slot_by_file((q.get('file') or [''])[0]) if STATE['session'] else None
            if not slot:
                return self._send(404, {'error': 'no_slot'})
            try:
                import storyhair
                import featurelib as _fl
                out = storyhair.read(slot_bytes(slot))
                style = (q.get('style') or [''])[0]
                if style:
                    try:
                        out['preview'] = storyhair.preview(slot_bytes(slot), {'lucia': {'style': style, 'colour': (q.get('colour') or ['keep'])[0]}})
                    except _fl.FeatureError as e:
                        out['refused'] = str(e)
                return self._send(200, out)
            except Exception as e:
                code = str(e) if type(e).__name__ == 'FeatureError' else 'internal'
                return self._send(400 if code != 'internal' else 500, {'error': code, 'detail': self._why(e) if code == 'internal' else scrub(repr(e))[:300]})
        if path == '/api/equip':
            q = parse_qs(url.query)
            slot = slot_by_file((q.get('file') or [''])[0]) if STATE['session'] else None
            if not slot:
                return self._send(404, {'error': 'no_slot'})
            try:
                import equip
                import featurelib as _fl
                who, h = (q.get('who') or [''])[0], (q.get('hash') or [''])[0]
                out = {'item': cached(('equip', slot['file'], who, h), lambda: equip.inspect(slot_bytes(slot), who, h))}
                mode = (q.get('mode') or [''])[0]
                if mode in ('equip', 'unequip'):
                    edit = {who: {mode: [h], 'addIfMissing': (q.get('add') or [''])[0] == '1',
                                  'acknowledgeUnverified': (q.get('ack') or [''])[0] == '1'}}
                    if mode == 'unequip' and (q.get('kept') or [''])[0] == '1':
                        edit[who]['takeOffKept'] = True
                    try:
                        out['preview'] = equip.preview(slot_bytes(slot), edit)
                    except _fl.FeatureError as e:
                        out['refused'] = str(e)
                return self._send(200, out)
            except Exception as e:
                code = str(e) if type(e).__name__ == 'FeatureError' else 'internal'
                return self._send(400 if code != 'internal' else 500, {'error': code, 'detail': self._why(e) if code == 'internal' else scrub(repr(e))[:300]})
        if path == '/api/item-code':
            try:
                import itemcode
                return self._send(200, itemcode.lookup((parse_qs(url.query).get('code') or [''])[0][:160]))
            except Exception as e:
                code = str(e) if type(e).__name__ == 'FeatureError' else 'internal'
                return self._send(400 if code != 'internal' else 500, {'error': code, 'detail': self._why(e) if code == 'internal' else scrub(repr(e))[:300]})
        if path == '/api/garage/mods':
            try:
                import garage
                models = [x for v in parse_qs(url.query).get('model') or [] for x in v.split(',') if x][:400]
                return self._send(200, garage.mod_catalogue(models))
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path == '/api/garage/buildpresets':
            try:
                return self._send(200, build_presets_list())
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path == '/api/garage/partswap':
            try:
                import garage
                q = parse_qs(url.query)
                model, donor = (q.get('model') or [''])[0], (q.get('donor') or [None])[0]
                return self._send(200, garage.partswap_catalogue(model, donor))
            except Exception as e:
                code = str(e) if type(e).__name__ == 'FeatureError' else 'internal'
                return self._send(400 if code != 'internal' else 500, {'error': code, 'detail': self._why(e) if code == 'internal' else scrub(repr(e))[:300]})
        if path == '/api/garage/build':
            try:
                import garage
                q = parse_qs(url.query)
                return self._send(200, garage.added_build((q.get('model') or [''])[0], (q.get('police') or [''])[0] == '1', (q.get('variant') or [None])[0]))
            except Exception as e:
                code = str(e) if type(e).__name__ == 'FeatureError' else 'internal'
                return self._send(400 if code != 'internal' else 500, {'error': code, 'detail': self._why(e) if code == 'internal' else scrub(repr(e))[:300]})
        if path == '/api/wardrobe-check':
            try:
                return self._send(200, wardrobe_check())
            except Fail as e:
                return self._send(404, {'error': e.code})
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path == '/api/cloud-check':
            try:
                return self._send(200, cloud_check())
            except Fail as e:
                return self._send(404, {'error': e.code})
        if path == '/api/mymods/origwords':
            slot = slot_by_file((parse_qs(url.query).get('file') or [''])[0]) if STATE['session'] else None
            if not slot:
                return self._send(404, {'error': 'no_slot'})
            try:
                import garage as _g
                r = _g.read(slot_bytes(slot))
                return self._send(200, {'words': {v['key']: (v.get('mods') or {}).get('words') for v in r['vehicles'] if v.get('key')}, 'base': mm_base_words(slot)})
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path == '/api/garage':
            slot = slot_by_file((parse_qs(url.query).get('file') or [''])[0]) if STATE['session'] else None
            if not slot:
                return self._send(404, {'error': 'no_slot'})
            try:
                return self._send(200, raw=slot_garage(slot))
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path in ('/api/slot', '/api/stats'):
            slot = slot_by_file((parse_qs(url.query).get('file') or [''])[0]) if STATE['session'] else None
            if not slot:
                return self._send(404, {'error': 'no_slot'})
            try:
                if path == '/api/slot':
                    return self._send(200, slot_detail(slot))
                return self._send(200, raw=slot_stats(slot))
            except Exception as e:
                return self._send(500, {'error': 'internal', 'detail': self._why(e)})
        if path.startswith(assetcache.PREFIX):
            return self._models_cache(unquote(path[len(assetcache.PREFIX):]))
        if MAP_ART_DIR and path.startswith('/mapart/'):
            f = (MAP_ART_DIR / path[len('/mapart/'):]).resolve()
            if MAP_ART_DIR not in f.parents or not f.is_file() or f.suffix.lower() not in MAP_ART_TYPES:
                return self._send(404, {'error': 'not_found'})
            return self._send(200, raw=f.read_bytes(), ctype=MAP_ART_TYPES[f.suffix.lower()], headers={'X-Content-Type-Options': 'nosniff'})
        base, rel = UI, path.lstrip('/')
        hq = rel.startswith('mm-hq/')
        if hq:
            import mmhq
            name = rel[len('mm-hq/'):]
            if not mmhq.NAME.fullmatch(name):
                return self._send(404, {'error': 'not_found'})
            base, rel = Path(mmhq.where(HQ_UI, DATA)), name
        f = (base / (rel or 'index.html')).resolve()
        if hq and base.resolve() in f.parents and not f.is_file():
            import extras_stream
            if extras_stream.on(CFG):
                try:
                    data, ctype = extras_stream.get(rel, proxy=G.proxy)
                except extras_stream.StreamError as e:
                    return self._send(404 if str(e) in ('not_found', 'bad_name') else 502, {'error': str(e)})
                return self._send(200, raw=data, ctype=ctype, headers={'X-Content-Type-Options': 'nosniff'})
        if base.resolve() not in f.parents or not f.is_file():
            return self._send(404, {'error': 'not_found'})
        if f.name == 'index.html' and f.parent == base.resolve():
            found = pagecheck.problems(UI, fresh=True, say=say_log)
            if found:
                return self._send(200, raw=pagecheck.page(found, self.headers.get('Accept-Language') or '', UI).encode('utf-8'),
                                  ctype='text/html; charset=utf-8', headers={
                                      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
                                      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; "
                                                                 "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"})
        try:
            data = f.read_bytes()
        except OSError as e:
            say_log('could not read the page file %s: %s' % (rel or 'index.html', e))
            return self._send(500, {'error': 'unreadable', 'detail': '%s: %s' % (rel or 'index.html', getattr(e, 'strerror', None) or type(e).__name__)})
        if f.name == 'index.html':
            data = re.sub(rb'(src|href)="([^"?]+\.(?:js|css))"',
                          rb'\1="\2?v=' + UPDATER.shown().encode() + rb'"', data)
            UPDATER.page_asked()
        headers = {'X-Content-Type-Options': 'nosniff'}
        if f.suffix == '.html':
            headers.update({'Content-Security-Policy': models3d.page_csp(data, CFG), 'Referrer-Policy': 'no-referrer'})
        ctype = STATIC_TYPES.get(f.suffix.lower()) or mimetypes.guess_type(str(f))[0] or 'application/octet-stream'
        self._send(200, raw=data, ctype=ctype + ('; charset=utf-8' if f.suffix in ('.html', '.js', '.mjs', '.css') else ''), headers=headers)

    def do_POST(self):
        self._answered = False
        quiet = urlsplit(self.path).path in SCAN_QUIET_POSTS
        if not quiet:
            scans_changed()
        try:
            self._do_post()
        except Exception as e:
            self._unexpected(e)
        finally:
            if not quiet:
                scans_changed()

    def _do_post(self):
        if not self._local_only():
            return self._send(403, {'error': 'forbidden'})
        if WEBEDIT and webedit_refused(urlsplit(self.path).path):
            return self._send(403, {'error': 'web_edit_disabled'})
        try:
            n = int(self.headers.get('Content-Length') or 0)
            if not 0 <= n <= MAX_BODY:
                raise Fail('bad_request', 'Content-Length %d' % n)
            if urlsplit(self.path).path.startswith('/api/xbox-cloud/'):
                if urlsplit(self.path).path == '/api/xbox-cloud/prepared':
                    raw = self._octets(n, limit=xboxsave.MAX_FILE)
                    container = parse_qs(urlsplit(self.path).query).get('container', [''])[0]
                    return self._send(200, xbox_cloud().dispatch('prepared', {'container': container, 'data': raw}))
                if not 0 <= n <= 131072:
                    raise Fail('bad_request')
                action = urlsplit(self.path).path[len('/api/xbox-cloud/'):]
                if not re.fullmatch(r'[a-z]{2,12}', action):
                    raise Fail('bad_request')
                return self._send(200, xbox_cloud().dispatch(action, self._json_body(n)))
            if urlsplit(self.path).path.startswith(('/api/xbox/', '/api/platform/', '/api/vodka/')):
                return self._xbox('POST', urlsplit(self.path), n)
            if urlsplit(self.path).path.startswith('/api/local-enc/'):
                return self._enc('POST', urlsplit(self.path), n)
            if urlsplit(self.path).path == '/api/outfit-art':
                if self.headers.get_content_type() != 'application/octet-stream' or not 0 < n <= OUTFIT_ART_MAX:
                    raise Fail('bad_request')
                data = self.rfile.read(n)
                if len(data) != n:
                    raise Fail('bad_request')
                key = parse_qs(urlsplit(self.path).query).get('key', [''])[0]
                return self._send(200, outfit_art_save(key, data))
            if urlsplit(self.path).path == '/api/local-open':
                if self.headers.get_content_type() != 'application/octet-stream' or not 0 < n <= MAX_RECOVERY:
                    raise Fail('invalid_recovery_file')
                data = self.rfile.read(n)
                if len(data) != n:
                    raise Fail('invalid_recovery_file')
                open_decrypted(parse_qs(urlsplit(self.path).query).get('name', [''])[0], data)
                return self._send(200, public_state())
            if urlsplit(self.path).path == '/api/recover-slot':
                if STATE.get('localEdit'):
                    raise Fail('selection_changed')
                if not G.key:
                    raise Fail('not_signed_in')
                if self.headers.get_content_type() != 'application/octet-stream' or not 0 < n <= MAX_RECOVERY:
                    raise Fail('invalid_recovery_file')
                query = parse_qs(urlsplit(self.path).query)
                name = query.get('file', [''])[0]
                selection = query.get('selectionId', [''])[0]
                if not selection or selection != STATE.get('selectionId'):
                    raise Fail('selection_changed')
                if not slot_by_file(name):
                    if any_slot(name):
                        request_decrypt(name)
                        raise Fail('recover_not_decrypted')
                    raise Fail('bad_slot')
                source_name = query.get('source', [''])[0]
                if not re.fullmatch(r'SARC[0-9]{4}|memory\.dat', source_name):
                    raise Fail('invalid_recovery_file')
                cross_type = (source_name == 'memory.dat') != (inner_name(name) == 'memory.dat')
                if cross_type and query.get('confirmTypeChange') != ['1']:
                    raise Fail('invalid_recovery_file')
                data = self.rfile.read(n)
                if len(data) != n:
                    raise Fail('invalid_recovery_file')
                return self._send(200, {'job': start_job('recover', lambda: job_recover(name, selection, data))})
            if urlsplit(self.path).path == '/api/drafts' and n > 2 * drafts.MAX_DRAFT:
                left = n if n <= 64 * drafts.MAX_DRAFT else 0
                while left > 0:
                    got = self.rfile.read(min(left, 1 << 16))
                    if not got:
                        break
                    left -= len(got)
                raise Fail('draft_too_big')
            if n > MAX_JSON_BODY:
                raise Fail('bad_request', 'Content-Length %d' % n)
            self._no_form()
            body = json.loads(self.rfile.read(n) or b'{}') if n else {}
            path = self.path.split('?')[0]
            if path in ('/api/local-garlic-backups/upload', '/api/local-garlic-backups/restore'):
                if not G.key or DEV_KEY or not G.install_id:
                    raise Fail('not_signed_in')
                if not isinstance(body, dict) or not isinstance(body.get('session'), str):
                    raise Fail('bad_request')
                uid = body.get('id')
                if path.endswith('/restore'):
                    if not isinstance(uid, str) or not garlicbackups.ID.fullmatch(uid):
                        raise Fail('bad_request')
                elif uid is not None:
                    raise Fail('bad_request')
                return self._send(200, {'job': start_job('garlic-backup', lambda: cloud_job(body['session'], uid))})
            if path in ('/api/mymods/hq/ls', '/api/mymods/hq/import'):
                import mmhq
                if not ipaddress.ip_address(self.client_address[0]).is_loopback:
                    raise Fail('forbidden')
                folder = body.get('path') if isinstance(body, dict) else ''
                try:
                    return self._send(200, mmhq.ls(str(folder or '')) if path.endswith('/ls') else mmhq.start(folder, HQ_UI, DATA))
                except mmhq.ImportError_ as e:
                    raise Fail(str(e))
            if path == '/api/extras/ownhair/make':
                import extras_ownhair
                if not ipaddress.ip_address(self.client_address[0]).is_loopback:
                    raise Fail('forbidden')
                if isinstance(body, dict) and isinstance(body.get('path'), str):
                    extras_ownhair.start(body['path'], DATA / 'own-hair')
                return self._send(200, extras_ownhair.status(DATA / 'own-hair'))
            if path == '/api/extras/owntattoo/use':
                import extras_owntattoos
                if not ipaddress.ip_address(self.client_address[0]).is_loopback:
                    raise Fail('forbidden')
                typed = body.get('path') if isinstance(body, dict) else None
                return self._send(200, extras_owntattoos.status(DATA, error=extras_owntattoos.use(typed, DATA) if isinstance(typed, str) else ''))
            if path == '/api/drafts':
                if not isinstance(body, dict) or body.get('key') not in draft_keys():
                    raise Fail('bad_slot')
                try:
                    if body.get('draft') is None:
                        draft_store().drop(body['key'])
                    else:
                        draft_store().put(body['key'], body.get('file'), body['draft'], body.get('count'), body.get('stunts'))
                except drafts.DraftError as e:
                    raise Fail('draft_too_big' if 'big' in str(e) else 'bad_request', str(e))
                except OSError as e:
                    raise Fail('draft_not_kept', repr(e))
                return self._send(200, {'ok': True})
            if path == '/api/my-outfits':
                try:
                    return self._send(200, myoutfits.act(my_outfits(), body))
                except myoutfits.fl.FeatureError as e:
                    return self._send(200, {'refused': str(e), 'detail': getattr(e, 'detail', None)})
                except OSError as e:
                    print('my outfits: %r' % e, flush=True)
                    return self._send(200, {'refused': 'my_outfits_not_kept'})
            if path == '/api/slot-note':
                return self._send(200, set_slot_note(body))
            if path in ('/api/remove-save', '/api/put-back-save'):
                body = body if isinstance(body, dict) else {}
                (remove_save if path == '/api/remove-save' else put_back_save)(body.get('file'), body.get('selectionId'))
                return self._send(200, public_state())
            if path == '/api/outfit-art/remove':
                if not isinstance(body, dict):
                    raise Fail('bad_request')
                return self._send(200, outfit_art_remove(body.get('key')))
            if path == '/api/open-backup-slot':
                backup = body.get('backup')
                session = _resolve_offline_session(backup)
                name = body.get('name')
                saves = backup_saves(session) if session is not None else {}
                if not isinstance(name, str) or name not in saves:
                    raise Fail('bad_slot')
                folder = 'sdimg_sce_sdmemory' if name == 'memory.dat' else 'sdimg_SAVEDATA' + name
                with (session / 'dec' / folder / name).open('rb') as source:
                    data = source.read(MAX_RECOVERY + 1)
                title = saves[name]['title']
                open_decrypted(name, data, title, platform_from_backup(session / 'dec' / folder, name, data, title),
                               saved_at=saves[name]['savedAt'], note_key=download_note_key(session, name),
                               from_download=backup)
                return self._send(200, public_state())
            if path == '/api/local-reopen':
                entry = next((e for e in local_edit_files() if e['id'] == body.get('id')), None)
                if not entry:
                    raise Fail('bad_slot')
                saved = DATA / 'decrypted-edits' / entry['id'] / 'edited' / entry['name']
                if not 0 < saved.stat().st_size <= MAX_RECOVERY:
                    raise Fail('invalid_recovery_file')
                kept = platform_reload(DATA / 'decrypted-edits' / entry['id'])
                enc = DATA / 'decrypted-edits' / entry['id'] / ENC_DIR
                open_decrypted(entry['name'], saved.read_bytes(), (kept or {}).get('info', {}).get('title') or enc_title(enc) or '',
                               kept, saved_at=entry['savedAt'], encrypted=enc if entry['encrypted'] else None,
                               note_key=file_note_key(DATA / 'decrypted-edits' / entry['id'], entry['name']),
                               from_download=read_from_download(DATA / 'decrypted-edits' / entry['id']))
                return self._send(200, public_state())
            if path == '/api/stash-edits':
                return self._send(200, stash_edits())
            if path == '/api/open-history':
                name = body.get('session')
                with LOCK:
                    if JOB['status'] == 'running' or STATE.get('localEdit'):
                        raise Fail('busy')
                    if not STATE.get('console'):
                        raise Fail('no_console')
                    if not isinstance(name, str) or not re.fullmatch(r'[0-9]{8}-[0-9]{6}(?:/[0-9a-f]{24})?', name):
                        raise Fail('bad_slot')
                    try:
                        opened = restore_session(selected_session=name)
                    except sqlite3.Error as e:
                        raise Fail('kept_unreadable', '%r, %s' % (e, name))
                    if not opened:
                        raise Fail('incomplete_backup')
                    JOB.update(id=JOB['id'] + 1, kind=None, stage=None, status='idle', progress=None,
                               error=None, hint=None, log=[], accountSaid=False, needPower=False, accounts=None, wait=None)
                    CACHE.clear()
                return self._send(200, public_state())
            if path == '/api/local-close':
                close_decrypted(body.get('selectionId'))
                return self._send(200, public_state())
            if path == '/api/local-delete':
                delete_local_item(body.get('kind'), body.get('id'))
                return self._send(200, {'ok': True, 'state': public_state()})
            if path == '/api/local-open-folder':
                with LOCK:
                    folder = kept_folder(body.get('id') if isinstance(body, dict) else None)
                open_folder(folder)
                return self._send(200, {'opened': True, 'path': str(folder)})
            if path == '/api/firewall/allow':
                if not winfirewall.supported():
                    raise Fail('not_supported')
                body = body if isinstance(body, dict) else {}
                public = body.get('public') is True
                return self._send(200, winfirewall.allow(DATA, FW_PROGRAM, public=public, private=not public or body.get('private') is not False))
            if path == '/api/firewall/disable':
                if not winfirewall.supported():
                    raise Fail('not_supported')
                ids = body.get('ids') if isinstance(body, dict) else None
                if not isinstance(ids, list) or not ids or len(ids) > 64 or not all(isinstance(i, str) and 0 < len(i) <= 1024 for i in ids):
                    raise Fail('bad_request')
                return self._send(200, winfirewall.disable_blocks(ids, FW_PROGRAM))
            if STATE.get('localEdit'):
                xbox_multi = STATE.get('xboxCloudSession') and path in ('/api/patch-many', '/api/copy-edits')
                if path not in ('/api/patch', '/api/preview', '/api/stunt-edits', '/api/cancel', '/api/quit', '/api/network',
                                '/api/restore', '/api/update/check', '/api/update/settings', '/api/update/restart', '/api/update/install',
                                '/api/update/ok', '/api/update/back', '/api/extras/devices',
                                '/api/outfit-editor/check', '/api/outfit-editor/import', '/api/wear-outfit/check', '/api/extras/outfits/plan', '/api/extras/play', '/api/extras/shelf', '/api/garage/share', '/api/charlooks/check',
                                '/api/charlooks/custom',
                                '/api/garage/import', '/api/garage/remove-preview', '/api/garage/recover-preview', '/api/garage/buildpresets',
                                '/api/garage/buildpreset-preview') and not xbox_multi:
                    raise Fail('selection_changed')
                if (xbox_multi or path in ('/api/patch', '/api/restore')) and body.get('selectionId') != STATE['selectionId']:
                    raise Fail('selection_changed')
                if path == '/api/restore':
                    with LOCK:
                        if JOB['status'] == 'running':
                            raise Fail('busy')
                        sl = slot_by_file(body.get('slot')) if STATE.get('xboxCloudSession') else STATE['slots'][0]
                        if sl is None:
                            raise Fail('bad_slot')
                        (Path(STATE['session']) / 'edited' / sl['inner']).unlink(missing_ok=True)
                        sl.update(modified=False, applied=None, changes=[])
                        enc_refresh()
                    xbox_sync()
                    return self._send(200, public_state())
            elif path in ('/api/patch', '/api/restore') and body.get('selectionId') and body['selectionId'] != STATE.get('selectionId'):
                raise Fail('selection_changed')
            if path == '/api/discover':
                cons = discover()
                return self._send(200, {'consoles': cons})
            if path == '/api/console':
                c = picked_host(body['host'])
                if not c:
                    raise Fail('console_not_found')
                _select_console(c)
                return self._send(200, public_state())
            if path == '/api/console/last':
                try:
                    host = json.loads((DATA / 'last_console.json').read_text('utf-8')).get('host')
                except (OSError, ValueError, AttributeError):
                    host = None
                c = probe_host(host) if isinstance(host, str) and host else None
                if not c:
                    return self._send(200, {'found': False})
                _select_console(c)
                return self._send(200, {'found': True, 'state': public_state()})
            if path == '/api/network':
                ok = G.reachable()
                with LOCK:
                    STATE['network'] = {'ok': ok, 'proxy': bool(G.proxy)}
                return self._send(200, STATE['network'])
            if path == '/api/cancel':
                CANCEL.set(); kill_proc()
                return self._send(200, {'ok': True})
            if path == '/api/send-tool/end':
                pid = body.get('pid') if isinstance(body, dict) else None
                if not isinstance(pid, int) or isinstance(pid, bool) or pid <= 0:
                    raise Fail('bad_request')
                with LOCK:
                    if JOB['status'] == 'running':
                        raise Fail('busy')
                left = [p for p in leftover_send_tools() if p.pid == pid]
                gone = end_leftover_send_tools(left) if left else []
                return self._send(200, {'found': bool(left), 'ended': pid in gone})
            if path == '/api/quit':
                if JOB['status'] == 'running' and JOB['stage'] in ('console_connected', 'transferring', 'waiting_receipts'):
                    raise Fail('busy')
                self._send(200, {'ok': True})
                threading.Thread(target=lambda: (time.sleep(0.3), kill_proc(), cleanup_session_pairings(), awake_off(), os._exit(0)), daemon=True).start()
                return
            if path == '/api/pair/settings':
                set_remember_pairing(body.get('remember'))
                return self._send(200, public_state())
            if path == '/api/queue/settings':
                return self._send(200, set_queue_wait(body))
            if path == '/api/reachout/settings':
                return self._send(200, set_reach_out(body))
            if path == '/api/freshrevision/settings':
                return self._send(200, set_fresh_revision(body))
            if path == '/api/line/settings':
                return self._send(200, set_line(body))
            if path == '/api/line/skip':
                LINE.skip.set()
                return self._send(200, {'ok': True})
            if path == '/api/backup/settings':
                on = body.get('on')
                if not isinstance(on, bool):
                    raise ValueError('on must be true or false')
                if on:
                    save_config(remove=(BACKUP_SETTING,))
                else:
                    save_config(**{BACKUP_SETTING: False})
                return self._send(200, backup_state())
            if path == '/api/velocity/settings':
                on = body.get('on')
                if not isinstance(on, bool):
                    raise ValueError('on must be true or false')
                if on:
                    save_config(remove=(VELOCITY_SETTING,))
                else:
                    save_config(**{VELOCITY_SETTING: False})
                return self._send(200, velocity_state())
            if path == '/api/worker/settings':
                return self._send(200, set_worker(body))
            if path == '/api/worker/test':
                return self._send(200, worker_test(body))
            if path == '/api/pool/settings':
                keys, crypt = body.get('keys'), body.get('crypt')
                for v in (keys, crypt):
                    if v is not None and not isinstance(v, bool):
                        raise ValueError('keys and crypt must be true or false')
                cur = dict(_pool_cfg())
                if keys is not None:
                    cur['keys'] = keys
                if crypt is not None:
                    cur['crypt'] = crypt
                cur = {k: v for k, v in cur.items() if v is True}
                if cur:
                    save_config(**{POOL_SETTING: cur})
                else:
                    save_config(remove=(POOL_SETTING,))
                return self._send(200, pool_state())
            if path == '/api/update/check':
                UPDATER.check_now()
                return self._send(200, update_state())
            if path == '/api/update/settings':
                auto, look, skip = body.get('auto'), body.get('look'), body.get('skip')
                if not {'auto', 'look', 'skip'} & set(body):
                    raise ValueError('auto, look or skip must be given')
                if any(k in body and not isinstance(body[k], bool) for k in ('auto', 'look')):
                    raise ValueError('auto and look must be true or false')
                if skip is not None and not (isinstance(skip, str) and re.fullmatch(r'[0-9]{1,6}(?:\.[0-9]{1,7}){2,3}', skip)):
                    raise ValueError('skip must be a version or null')
                new = {k: v for k, v in (('liveAuto', auto), ('liveLook', look), ('liveSkip', skip)) if v is not None}
                if new:
                    save_config(**new)
                if 'skip' in body and not skip:
                    save_config(remove=('liveSkip',))
                UPDATER.settings_changed()
                return self._send(200, update_state())
            if path == '/api/update/ok':
                UPDATER.page_works()
                return self._send(200, {'ok': True})
            if path == '/api/update/back':
                with LOCK:
                    if JOB['status'] == 'running' or RESTART.is_set():
                        raise Fail('busy')
                    was = UPDATER.shown()
                    if not SRV['s'] or not UPDATER.go_back(broken=body.get('broken') is True):
                        raise Fail('no_update')
                    RESTART.set()
                save_config(liveSkip=was)
                self._send(200, {'ok': True})
                threading.Thread(target=lambda: (time.sleep(0.3), SRV['s'].shutdown()), daemon=True).start()
                return
            if path == '/api/extras/devices':
                if not ipaddress.ip_address(self.client_address[0]).is_loopback:
                    return self._send(403, {'error': 'forbidden'})
                if body.get('pair') is True:
                    if not (extras_devices.ON and TOKEN):
                        raise Fail('devices_off')
                    return self._send(200, extras_devices.pair_new())
                if body.get('firewall') is True:
                    return self._send(200, {'result': extras_devices_boot.firewall(FW_PROGRAM, PORT)})
                if not isinstance(body.get('on'), bool) or MAC:
                    raise Fail('bad_request')
                if extras_devices.ON and not os.environ.get(extras_devices_boot.MARK):
                    raise Fail('devices_outside')
                if body['on'] and not extras_devices_boot.lan_address():
                    raise Fail('devices_no_network')
                with LOCK:
                    if JOB['status'] == 'running' or RESTART.is_set() or not SRV['s']:
                        raise Fail('busy')
                    c = extras_devices_boot.save(DATA, body['on'])
                    RESTART.set()
                own = TOKEN and os.environ.get(extras_devices_boot.MARK) != 'token'
                self._send(200, {'ok': True, 'open': '/?sg_token=%s' % (TOKEN if own else c['token']) if c['on'] else '/'})
                threading.Thread(target=lambda: (time.sleep(0.3), SRV['s'].shutdown()), daemon=True).start()
                return
            if path == '/api/update/install':
                why = UPDATER.install_now()
                if why:
                    raise Fail(why)
                return self._send(200, update_state())
            if path == '/api/update/restart':
                with LOCK:
                    if JOB['status'] == 'running' and not UPDATER.small() or RESTART.is_set():
                        raise Fail('busy')
                    if not UPDATER.ready() or not SRV['s']:
                        raise Fail('no_update')
                    if UPDATER.small():
                        UPDATER.swap()
                        return self._send(200, {'ok': True, 'small': True})
                    RESTART.set()
                self._send(200, {'ok': True})
                threading.Thread(target=lambda: (time.sleep(0.3), SRV['s'].shutdown()), daemon=True).start()
                return
            if path == '/api/signin':
                signin_start()
                return self._send(200, garlic_state())
            if path == '/api/signin/check':
                account_recheck()
                return self._send(200, garlic_state())
            if path == '/api/signin/cancel':
                signin_cancel()
                return self._send(200, garlic_state())
            if path == '/api/signout':
                sign_out()
                return self._send(200, garlic_state())
            if path == '/api/retry-decrypt' and isinstance(body, dict) and 'backup' in body:
                if not G.key and not own_alone():
                    raise Fail('not_signed_in')
                backup, name = body.get('backup'), body.get('name')
                kept_decrypt_target(backup, name)
                return self._send(200, {'job': start_job('redecrypt', lambda: job_retry_decrypt(backup, name),
                                                         target={'backup': backup, 'save': name})})
            if not STATE.get('localEdit') and not STATE['console']:
                raise Fail('no_console')
            if path == '/api/pair/forget':
                forget_pairing()
                return self._send(200, public_state())
            if not STATE.get('localEdit') and path in NEEDS_SIGNIN and not G.key and not own_alone():
                raise Fail('not_signed_in')
            if path == '/api/pair':
                return self._send(200, {'job': start_job('pair', job_pair)})
            if path == '/api/download':
                return self._send(200, {'job': start_job('download', lambda: job_download(body.get('reuse') is True))})
            if path == '/api/retry-decrypt':
                return self._send(200, {'job': start_job('download', job_retry_decrypt)})
            if path == '/api/choose-account':
                choose_account(body.get('owner'), body.get('title'))
                return self._send(200, {'ok': True})
            if not STATE['session']:
                raise Fail('no_session')
            if path == '/api/decrypt-slot':
                if body.get('selectionId') != STATE.get('selectionId'):
                    raise Fail('selection_changed')
                name = body.get('file')
                if not isinstance(name, str) or not any_slot(name):
                    raise Fail('bad_slot')
                request_decrypt(name, retry=body.get('retry') is True)
                return self._send(200, public_state())
            if path == '/api/stunt-edits':
                slot = slot_by_file(body.get('file') or '') if STATE['session'] else None
                if not slot:
                    raise Fail('no_slot')
                ids = [i for i in (body.get('groups') or []) if i in {g[0] for g in savedit.STUNT_GROUPS}]
                opts = body.get('options') if isinstance(body.get('options'), dict) else {}
                opts = {k: v for k, v in opts.items() if k in savedit.STUNT_OPTIONS and isinstance(v, bool)}
                picks = body.get('stunts') or None
                try:
                    savedit.stunt_keys(picks)
                except savedit.SaveError:
                    raise Fail('bad_request')
                return self._send(200, {'edits': savedit.stunt_edits(savedit.section(slot_bytes(slot), money.SEC_STAT), ids, opts, picks)})
            if path == '/api/preview':
                slot = slot_by_file(body.get('file') or '')
                if not slot:
                    raise Fail('no_slot')
                return self._send(200, completion_preview(slot, body))
            if path == '/api/garage/remove-preview':
                import garage
                slot = slot_by_file(body.get('file') or '') if STATE['session'] else None
                if not slot:
                    raise Fail('bad_slot')
                pids = body.get('properties')
                if not isinstance(pids, list) or not 1 <= len(pids) <= len(garage.PROPERTIES) or \
                        not all(isinstance(x, str) and len(x) <= 10 for x in pids):
                    raise Fail('bad_request')
                return self._send(200, garage.unown_preview(slot_bytes(slot), pids))
            if path == '/api/garage/recover-preview':
                import garage
                slot = slot_by_file(body.get('file') or '') if STATE['session'] else None
                if not slot:
                    raise Fail('bad_slot')
                pids = body.get('properties')
                if not isinstance(pids, list) or not 1 <= len(pids) <= len(garage.PROPERTIES) or \
                        not all(isinstance(x, str) and len(x) <= 10 for x in pids):
                    raise Fail('bad_request')
                return self._send(200, garage.recover_preview(slot_bytes(slot), pids))
            if path in ('/api/garage/buildpresets', '/api/garage/buildpreset-preview'):
                return self._send(200, build_presets_post(path, body))
            if path == '/api/extras/shelf':
                import extras_shelf
                slot = slot_by_file(body.get('file') or '') if isinstance(body, dict) and STATE['session'] else None
                if not slot:
                    raise Fail('bad_slot')
                return self._send(200, extras_shelf.answer(slot_bytes(slot), body, DATA))
            if path in ('/api/garage/share', '/api/garage/import'):
                import vehicleshare
                import featurelib as _fl
                slot = slot_by_file(body.get('file') or '') if STATE['session'] else None
                if not slot:
                    raise Fail('bad_slot')
                b = slot_bytes(slot)
                try:
                    if path == '/api/garage/share':
                        keys = body.get('keys') if 'keys' in body else [body.get('key')]
                        if not isinstance(keys, list) or not 1 <= len(keys) <= vehicleshare.MAX_CARS:
                            raise _fl.FeatureError('bad_request')
                        edits = body.get('garage')
                        if edits is not None and not isinstance(edits, dict):
                            raise _fl.FeatureError('bad_request')
                        got = vehicleshare.share(b, keys, edits or None)
                        cars = got['cars']
                        out = {'cars': cars, 'edits': got['edits'], 'experimental': True,
                               'tested': vehicleshare.TESTED and all(c['spot'] is not None for c in cars),
                               'file': vehicleshare.build_file([dict(c['car'], label=c['label']) for c in cars]),
                               'fileExt': vehicleshare.FILE_EXT}
                        return self._send(200, out)
                    if isinstance(body.get('car'), dict):
                        cars = [body['car']]
                    else:
                        cars = vehicleshare.read({'code': body['code']} if 'code' in body else {'file': body['text']} if 'text' in body else {})
                    target = body.get('target')
                    if target is not None and (not isinstance(target, dict) or len(cars) != 1):
                        raise _fl.FeatureError('bad_request')
                    return self._send(200, {'cars': [vehicleshare.preview(b, c, target, body.get('plate'), body.get('name'))
                                                     for c in cars], 'experimental': True, 'tested': vehicleshare.TESTED})
                except _fl.FeatureError as e:
                    return self._send(200, {'refused': str(e), 'detail': getattr(e, 'detail', None)})
            if path == '/api/charlooks/check':
                import charlooks
                import featurelib as _fl
                slot = slot_by_file(body.get('file') or '') if STATE['session'] else None
                if not slot:
                    raise Fail('bad_slot')
                try:
                    return self._send(200, charlooks.restore_check(slot_bytes(slot), body.get('who'), body.get('restore')))
                except _fl.FeatureError as e:
                    return self._send(200, {'refused': str(e)})
            if path == '/api/charlooks/custom':
                import charlooksadd
                import featurelib as _fl
                store, kept = _charlooks_custom_store(), charlooksadd.Kept(DATA)
                if body.get('clear') is True:
                    store.clear()
                    kept.save(store)
                    return self._send(200, {'ok': True, 'looks': _charlooks_custom_list(store)})
                rm = body.get('remove')
                if isinstance(rm, str):
                    for k in [k for k in store if k.split(':', 1)[1] == rm]:
                        store.pop(k, None)
                    kept.save(store)
                    return self._send(200, {'ok': True, 'looks': _charlooks_custom_list(store)})
                who = body.get('who')
                dump = body.get('dump') if isinstance(body.get('dump'), str) else body.get('text')
                try:
                    built = charlooksadd.add(store, who, dump, body.get('name'))
                except _fl.FeatureError as e:
                    return self._send(200, {'refused': str(e), 'detail': getattr(e, 'detail', None)})
                saved = kept.save(store)
                added = [{'look': _charlooks_custom_entry(x['preset']), 'dropped': x['dropped'],
                          'model': charlooksadd.resolve_model(x['preset'].get('model'))} for x in built]
                return self._send(200, {'ok': True, 'kept': saved, 'added': added, 'look': added[0]['look'], 'dropped': added[0]['dropped'],
                                        'model': added[0]['model'], 'looks': _charlooks_custom_list(store)})
            if path == '/api/wear-outfit/check':
                import featurelib as _fl
                import wearoutfit
                slot = slot_by_file(body.get('file') or '') if STATE['session'] else None
                if not slot:
                    raise Fail('bad_slot')
                edit = body.get('edit')
                try:
                    return self._send(200, wearoutfit.check(slot_bytes(slot), {**edit, 'xbox': not is_ps5_session()} if isinstance(edit, dict) else edit))
                except _fl.FeatureError as e:
                    return self._send(200, {'refused': str(e), 'detail': getattr(e, 'detail', None)})
            if path == '/api/extras/outfits/plan':
                import featurelib as _fl
                import moreoutfits
                slot = slot_by_file(body.get('file') or '') if STATE['session'] else None
                if not slot:
                    raise Fail('bad_slot')
                try:
                    xbox = not is_ps5_session()
                    return self._send(200, moreoutfits.answer(slot_bytes(slot), body, xbox))
                except _fl.FeatureError as e:
                    return self._send(200, {'refused': str(e), 'detail': getattr(e, 'detail', None)})
            if path == '/api/extras/play':
                import extras_play
                return self._send(200, extras_play.answer(sys.modules[__name__], body))
            if path in ('/api/outfit-editor/check', '/api/outfit-editor/import'):
                import outfiteditor
                import featurelib as _fl
                if path == '/api/outfit-editor/import':
                    if 'code' in body or 'file' in body:
                        import outfitshare
                        try:
                            return self._send(200, outfitshare.read(body))
                        except _fl.FeatureError as e:
                            return self._send(200, {'refused': str(e), 'detail': getattr(e, 'detail', None)})
                    try:
                        who, sk, target = outfiteditor.from_export(body.get('data'))
                    except _fl.FeatureError as e:
                        return self._send(200, {'refused': str(e)})
                    return self._send(200, {'character': who, 'slot': sk, 'target': target})
                slot = slot_by_file(body.get('file') or '') if STATE['session'] else None
                if not slot:
                    raise Fail('bad_slot')
                b = slot_bytes(slot)
                raw = body.get('edit') or {}
                xbox = not is_ps5_session()
                clash = {'allowSlotClash': raw['allowSlotClash']} if 'allowSlotClash' in raw else {}
                edit = {**{w: v for w, v in raw.items() if w in outfiteditor.WHO}, 'xbox': xbox, **clash}
                try:
                    pieces = outfiteditor.check_pieces(b, edit)
                except _fl.FeatureError:
                    pieces = None
                try:
                    problems = outfiteditor.check(b, edit)
                    after, plog = outfiteditor.apply(b, {**{w: {**v, 'acknowledgeUnverified': True} for w, v in raw.items() if w in outfiteditor.WHO}, 'xbox': xbox, **clash})
                    import outfitdrawing
                    return self._send(200, {'problems': problems, 'preview': plog, 'pieces': pieces, 'room': outfitdrawing.room(after, b, raw)})
                except _fl.FeatureError as e:
                    return self._send(200, {'refused': str(e), 'detail': getattr(e, 'detail', None), 'field': getattr(e, 'field', None),
                                            'pieces': pieces})
            if path == '/api/patch':
                slot = body['slot']
                if not isinstance(slot, str) or not slot_by_file(slot):
                    raise Fail('bad_slot')
                edits = patch_edits(body)
                return self._send(200, {'job': start_job('patch', lambda: job_patch(slot, edits), slots=[slot])})
            if path == '/api/cloud-fix':
                files = body.get('files') if isinstance(body, dict) else None
                if not isinstance(files, list) or not files or len(files) > 32 or not all(isinstance(f, str) for f in files) \
                        or len(set(files)) != len(files):
                    raise Fail('bad_request')
                if body.get('selectionId') != STATE.get('selectionId'):
                    raise Fail('selection_changed')
                rows = {r['file']: r for r in cloud_check()['slots']}
                if any(f not in rows or not rows[f]['fixable'] for f in files):
                    raise Fail('cloud_not_fixable')
                sel = body['selectionId']
                return self._send(200, {'job': start_job('repack', lambda: job_repack(files, sel))})
            if path == '/api/patch-many':
                items = body.get('items') if isinstance(body, dict) else None
                if not isinstance(items, list) or not items or len(items) > 32 or not all(isinstance(i, dict) and i.get('slot') for i in items):
                    raise Fail('bad_request')
                if any(not slot_by_file(i['slot']) for i in items) or len({i['slot'] for i in items}) != len(items):
                    raise Fail('bad_slot')
                todo = [(i['slot'], patch_edits(i)) for i in items]
                return self._send(200, {'job': start_job('patch', lambda: job_patch_many(todo), slots=[f for f, _ in todo])})
            if path == '/api/copy-edits':
                src = slot_by_file(body.get('from') or '') if STATE['session'] else None
                to = body.get('to')
                if not src or not isinstance(to, list) or not to or not all(isinstance(t, str) for t in to):
                    raise Fail('bad_request')
                if any(not slot_by_file(t) or t == src['file'] for t in to):
                    raise Fail('bad_slot')
                import copyedits
                edits = patch_edits(body.get('edits') or {})
                sb = slot_bytes(src)
                results = {}
                for t in to:
                    try:
                        out, skipped = copyedits.translate(sb, slot_bytes(slot_by_file(t)), edits,
                                                           limit=savedit.AUTOSAVE_MAX if t == savedit.AUTOSAVE_FILE else None)
                        results[t] = {'edits': out, 'count': copyedits.count(out), 'skipped': skipped}
                    except money.SaveError as e:
                        results[t] = {'error': str(e) or 'copy_failed'}
                return self._send(200, {'results': results})
            if path == '/api/restore':
                slot_file = body.get('slot')
                if slot_file is not None and not (isinstance(slot_file, str) and slot_by_file(slot_file)):
                    raise Fail('bad_slot')
                return self._send(200, {'job': start_job('restore', lambda: job_restore(slot_file), slots=[slot_file] if slot_file else None)})
            if path == '/api/upload/ipv4':
                on = body.get('on') if isinstance(body, dict) else None
                if not isinstance(on, bool) or not STATE.get('console'):
                    raise Fail('bad_request')
                if on:
                    remember_ipv4(STATE['console'])
                else:
                    forget_ipv4(STATE['console'])
                return self._send(200, public_state())
            if path in ('/api/upload', '/api/send-prep'):
                to = body.get('to') if isinstance(body, dict) else None
                if to is not None:
                    if not isinstance(to, str) or not re.fullmatch(r'[0-9a-fA-F]{8}', to) or \
                            to.lower() not in [u['id'] for u in STATE.get('users') or []]:
                        raise Fail('bad_request')
                    if not STATE['session'] or to.lower() == str((STATE['user'] or {}).get('id', '')).lower():
                        to = None
                if not to and not STATE['readyToUpload']:
                    raise Fail('nothing_to_upload')
                if path == '/api/send-prep':
                    if not STATE.get('session') or STATE.get('localEdit'):
                        raise Fail('no_session')
                    return self._send(200, {'job': start_job('send-prep', lambda: job_send_prep(to))})
                ipv4 = isinstance(body, dict) and body.get('ipv4') is True
                global_ipv6 = isinstance(body, dict) and body.get('globalIpv6') is True
                overwrite = isinstance(body, dict) and body.get('overwrite') is True
                return self._send(200, {'job': start_job('upload', lambda: job_upload(to, ipv4, global_ipv6, overwrite))})
            self._send(404, {'error': 'not_found'})
        except Fail as e:
            self._send_fail(e)
        except (KeyError, ValueError) as e:
            self._send(400, {'error': 'bad_request', 'detail': scrub(repr(e))[:300]})
        except Exception as e:
            coded = os_fail(e)
            if coded is not None:
                self._send_fail(coded)
            else:
                self._send(500, {'error': 'internal', 'detail': self._why(e)})

SLOW_REQUEST = 10
_SLOW = {}
_SLOW_GATE = threading.Lock()
_SLOW_WATCH = {'thread': None}

def lock_owner(lock=None):
    m = re.search(r'\bowner=(\d+)', repr(LOCK if lock is None else lock))
    return (int(m.group(1)) or None) if m else None

def _thread_name(tid):
    t = next((t for t in threading.enumerate() if t.ident == tid), None)
    return '%s (%d)' % (t.name, tid) if t is not None else 'thread %d' % tid

def _stack(frame, depth=14):
    return ['    ' + line for entry in traceback.format_stack(frame)[-depth:] for line in entry.rstrip().splitlines()]

def slow_report(now=None, limit=None):
    now = time.monotonic() if now is None else now
    limit = SLOW_REQUEST if limit is None else limit
    with _SLOW_GATE:
        late = [(tid, e[0], e[1]) for tid, e in _SLOW.items() if not e[2] and now - e[1] >= limit]
        for tid, _, _ in late:
            _SLOW[tid][2] = True
    if not late:
        return []
    frames, owner, out = sys._current_frames(), lock_owner(), []
    for tid, what, started in late:
        out.append('slow answer: %s has taken %d s so far. Where it is:' % (what, now - started))
        if tid in frames:
            out += _stack(frames[tid])
        if owner is not None and owner != tid and owner in frames:
            out.append('  it waits for LOCK, held by %s:' % _thread_name(owner))
            out += _stack(frames[owner])
    return out

def _slow_watch():
    while True:
        time.sleep(2)
        for line in slow_report():
            print(line, flush=True)

class watch_slow:

    def __init__(self, what):
        self.what = what

    def __enter__(self):
        with _SLOW_GATE:
            _SLOW[threading.get_ident()] = [self.what, time.monotonic(), False]
            if _SLOW_WATCH['thread'] is None:
                _SLOW_WATCH['thread'] = threading.Thread(target=_slow_watch, name='slow-answers', daemon=True)
                _SLOW_WATCH['thread'].start()
        return self

    def __exit__(self, *exc):
        with _SLOW_GATE:
            _SLOW.pop(threading.get_ident(), None)
        return False

START_QUIET = 20
START_SEEN = {'connections': 0, 'requests': 0, 'serving': False}

def start_report(main_thread=None):
    if START_SEEN['requests']:
        return []
    if not START_SEEN['serving']:
        frame = sys._current_frames().get((main_thread or threading.main_thread()).ident)
        return ['slow start: the address is open, but nothing is answered yet. Where it is:'] + (_stack(frame) if frame else [])
    if START_SEEN['connections']:
        return ['slow start: %d connections came in, but no request came through them. A security program, VPN or firewall on '
                'this computer may be holding them back.' % START_SEEN['connections']]
    if TOKEN:
        return ['slow start: ready, but no connection has come in. A security program, VPN or firewall on this computer may '
                'be holding them back.']
    return []

def start_watch(main_thread):
    time.sleep(START_QUIET)
    for line in start_report(main_thread):
        print(line, flush=True)

def already_running(wait=2, port=None):
    import urllib.request
    try:
        op = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        req = urllib.request.Request('http://127.0.0.1:%d/api/state' % (port or PORT), headers={'X-SaveGarage-Token': TOKEN} if TOKEN else {})
        with op.open(req, timeout=wait) as r:
            return 'titles' in json.loads(r.read().decode('utf-8'))
    except Exception:
        return False

SLOW_COPY = 15

def spare_copy():
    for port in range(PORT + 1, PORT + 17):
        if not bootstrap.port_free('127.0.0.1', port) and already_running(port=port):
            return port
    return None

def spare_port():
    for port in range(PORT + 1, PORT + 17):
        if bootstrap.port_free('127.0.0.1', port):
            return port
    return None

def keep_console_live():
    if os.name != 'nt':
        return False
    try:
        import ctypes
        from ctypes import wintypes
        k = ctypes.WinDLL('kernel32', use_last_error=True)
        k.GetStdHandle.argtypes, k.GetStdHandle.restype = [wintypes.DWORD], wintypes.HANDLE
        k.GetConsoleMode.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
        k.SetConsoleMode.argtypes = [wintypes.HANDLE, wintypes.DWORD]
        h, mode = k.GetStdHandle(0xFFFFFFF6), wintypes.DWORD()
        if not h or not k.GetConsoleMode(h, ctypes.byref(mode)) or not mode.value & 0x40:
            return False
        return bool(k.SetConsoleMode(h, mode.value & ~0x40 | 0x80))
    except Exception:
        return False

def lifeline_watch():
    try:
        while os.read(0, 4096):
            pass
    except OSError:
        pass
    kill_proc()
    cleanup_session_pairings()
    awake_off()
    os._exit(0)

def idle_watch():
    while True:
        time.sleep(30)
        if JOB['status'] != 'running' and time.time() - LAST_SEEN['t'] > 600:
            kill_proc(); cleanup_session_pairings(); awake_off(); os._exit(0)

def open_browser(url):
    import webbrowser
    owner = privports.sudo_owner() if MAC else None
    if owner:
        try:
            if subprocess.run(['/usr/bin/sudo', '-n', '-u', '#%d' % owner[0], '/usr/bin/open', url], timeout=20,
                              stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
                return True
        except (OSError, subprocess.SubprocessError):
            pass
    if not (sys.platform.startswith('linux') and getattr(sys, 'frozen', False)):
        return webbrowser.open(url)
    with BROWSER_ENV:
        before = os.environ.get('LD_LIBRARY_PATH')
        orig = os.environ.get('LD_LIBRARY_PATH_ORIG')
        if orig:
            os.environ['LD_LIBRARY_PATH'] = orig
        else:
            os.environ.pop('LD_LIBRARY_PATH', None)
        try:
            return webbrowser.open(url)
        finally:
            if before is None:
                os.environ.pop('LD_LIBRARY_PATH', None)
            else:
                os.environ['LD_LIBRARY_PATH'] = before

BROWSER_ENV = threading.Lock()

OPEN_AGAIN = 'open-again.json'

def keep_open():
    try:
        with LOCK:
            sess = Path(STATE['session']) if STATE.get('session') else None
            if not STATE.get('localEdit') or STATE.get('xboxCloudSession') or not sess or sess.parent != DATA / 'decrypted-edits':
                return
            slot = STATE['slots'][0]
            rec = {'id': sess.name, 'at': round(time.time()), 'file': slot['file'],
                   'slot': {k: slot.get(k) for k in ('subtitle', 'savedAt', 'modified', 'applied', 'changes')}}
        write_private(UPDATER.home / OPEN_AGAIN, json.dumps(rec))
    except (OSError, ValueError, TypeError, KeyError, IndexError):
        pass

def open_kept():
    path = UPDATER.home / OPEN_AGAIN
    rec = updater.read_json(path)
    if rec is None:
        return
    try:
        path.unlink()
        dest = DATA / 'decrypted-edits' / rec['id']
        if not (re.fullmatch(r'[0-9a-f]{24}', rec['id']) and SLOT_RE.fullmatch(rec['file']) and -60 < time.time() - rec['at'] < 600):
            return
        slot = read_slot(rec['file'], dest / 'dec' / rec['file'], standalone=True)
        slot.update({k: rec['slot'].get(k) for k in ('subtitle', 'savedAt', 'modified', 'applied', 'changes')})
        with LOCK:
            LOCAL_PREVIOUS.update({key: STATE.get(key) for key in SESSION_FIELDS})
            STATE.update(localEdit=True, session=str(dest), slots=[slot], user=None, users=[], title=None, fileCount=1,
                         selectionId=secrets.token_hex(12), entryId=None, readyToUpload=False, skipped=[], reuseSummary=None,
                         platform=(platform_reload(dest) or {}).get('info'), encrypted=enc_public(dest), titleCopy=None,
                         removedSaves=[], localFrom=local_from(read_from_download(dest)))
            CACHE.clear()
    except (Fail, OSError, ValueError, TypeError, KeyError, AttributeError):
        pass

def say_log(msg):
    try:
        print('Vice Versa: ' + scrub(msg), flush=True)
    except Exception:
        pass

def main():
    global PORT
    keep_console_live()
    url = 'http://%s:%d' % (BIND if BIND not in ('', '0.0.0.0') else '127.0.0.1', PORT)
    if extras_devices.ON and TOKEN:
        url = 'http://127.0.0.1:%d/?sg_token=%s&extras=1' % (PORT, TOKEN)
    open_ui = (DESKTOP or '--open' in sys.argv) and not os.environ.get('SAVEGARAGE_NO_BROWSER')
    if already_running():
        if open_ui:
            open_browser(url)
        return
    if open_ui and not TOKEN and BIND == '127.0.0.1' and not os.environ.get('SAVEGARAGE_PORT') \
            and not bootstrap.port_free('127.0.0.1', PORT):
        if already_running(wait=SLOW_COPY):
            open_browser(url)
            return
        port = spare_copy()
        if port:
            open_browser('http://127.0.0.1:%d' % port)
            return
        port = spare_port()
        if port:
            print('Port %d is taken by a copy of Vice Versa that no longer answers, or by another program. This one uses port %d. '
                  'Restarting the computer closes the old one.' % (PORT, port), flush=True)
            PORT, url = port, 'http://127.0.0.1:%d' % port
            os.environ['SAVEGARAGE_PORT'] = str(port)
    try:
        DATA.mkdir(parents=True, exist_ok=True)
    except OSError as e:
        sys.exit('Vice Versa can\'t use its data folder %s (%s). If something else has that name, such as a file or a link '
                 'to a drive that isn\'t there, move it away and start Vice Versa again.' % (DATA, e.strerror or e))
    if privports.sudo_owner():
        import signal
        give_back_data()
        atexit.register(give_back_data)
        threading.Thread(target=give_back_watch, daemon=True).start()
        for name in ('SIGHUP', 'SIGTERM'):
            if hasattr(signal, name):
                signal.signal(getattr(signal, name), lambda *_: sys.exit(0))
    private_data_folder()
    load_signin()
    settle_all_swaps()
    keep_limits()
    open_kept()
    ThreadingHTTPServer.request_queue_size = 128
    srv = ThreadingHTTPServer((BIND, PORT), H)
    SRV['s'] = srv
    try:
        import faulthandler
        faulthandler.cancel_dump_traceback_later()
    except Exception:
        pass
    import extras_livestart
    extras_livestart.up()
    print('Vice Versa running: ' + url.partition('?')[0], flush=True)
    threading.Thread(target=start_watch, args=(threading.current_thread(),), name='start-watch', daemon=True).start()
    pagecheck.problems(UI, fresh=True, say=say_log)
    import mmhq
    threading.Thread(target=mmhq.adopt, args=(UI, DATA), name='mmhq-adopt', daemon=True).start()
    if DEV_KEY:
        print('Using the worker key in %s (development and tests only).' % garlic.DEV_KEY_ENV, flush=True)
    if os.environ.get('SAVEGARAGE_LIFELINE') == 'stdin':
        threading.Thread(target=lifeline_watch, daemon=True).start()
    elif DESKTOP and (MAC or os.name == 'nt') and not extras_devices.ON:
        threading.Thread(target=idle_watch, daemon=True).start()
    if open_ui:
        open_browser(url)
    UPDATER.start()
    extras_warm.start()
    AWAKE.enable()
    ACCOUNT_INFO['live'] = True
    account_check()
    START_SEEN['serving'] = True
    srv.serve_forever()
    if RESTART.is_set():
        srv.server_close()
        kill_proc()
        cleanup_session_pairings()
        awake_off()
        keep_open()
        print('Vice Versa is restarting', flush=True)
        if extras_live.again():
            os._exit(extras_live.again())
        os.environ['PYINSTALLER_RESET_ENVIRONMENT'] = '1'
        updater.restart_process()

if __name__ == '__main__':
    main()
