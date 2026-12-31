# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import errno
import hashlib
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import time
from pathlib import Path

import platforms as P
import xboxsave as X

TITLE = P.TITLE_ID
LAUNCHER_ID = 'app.skuza.vodka'
RUNTIME_EXES = ('vodka.exe', 'larp.exe')
VERSION_RE = re.compile(r'v([1-9][0-9]{0,17})')
FOLDER_RE = re.compile(r'(.+)~([0-9a-fA-F]{16})')
COUNT = 'blobs'
MANIFEST = 'manifest'
MAX_MANIFEST = 64 * 1024
MAX_CONFIG = 1024 * 1024
MAX_BLOBS = 64
BACKUPS_KEPT = 60
NOWIN = getattr(subprocess, 'CREATE_NO_WINDOW', 0)

class VodkaError(X.XboxSaveError):

    def __init__(self, code, detail='', info=None):
        super().__init__(code, detail)
        self.info = dict(info or {})

def system_name():
    return 'windows' if sys.platform.startswith('win') else 'linux' if sys.platform.startswith('linux') else 'other'

def _plain_dir(p):
    try:
        st = os.lstat(p)
    except OSError:
        return False
    return stat.S_ISDIR(st.st_mode) and not getattr(st, 'st_file_attributes', 0) & 0x400

def _plain_file(p):
    try:
        st = os.lstat(p)
    except OSError:
        return False
    return stat.S_ISREG(st.st_mode) and not getattr(st, 'st_file_attributes', 0) & 0x400

def _child(d, name):
    p = Path(d) / name
    if p.exists():
        return p
    try:
        with os.scandir(d) as it:
            for e in it:
                if e.name.lower() == name.lower():
                    return Path(e.path)
    except OSError:
        pass
    return p

def saves_dir(root):
    return _child(_child(root, TITLE), 'saves')

def launcher_config(path):
    try:
        if os.path.getsize(path) > MAX_CONFIG:
            return {}
        raw = Path(path).read_bytes()
        cfg = json.loads(raw[3:] if raw.startswith(b'\xef\xbb\xbf') else raw)
    except (OSError, ValueError):
        return {}
    paths = cfg.get('paths') if isinstance(cfg, dict) else None
    if not isinstance(paths, dict):
        return {}
    return {k: paths[k] for k in ('dataDir', 'gameDir') if isinstance(paths.get(k), str) and paths[k].strip()}

def candidates(env=None, system=None):
    env = os.environ if env is None else env
    system = system or system_name()
    get = lambda k: (env.get(k) or '').strip()
    out = []
    if system == 'windows':
        if get('LARP_DATA_DIR'):
            out.append((get('LARP_DATA_DIR'), 'env'))
        if get('APPDATA'):
            base = Path(get('APPDATA')) / LAUNCHER_ID
            cfg = launcher_config(base / 'launcher-config.json')
            if cfg.get('dataDir'):
                out.append((cfg['dataDir'], 'launcher'))
            if cfg.get('gameDir'):
                out.append((str(Path(cfg['gameDir']) / 'data'), 'launcher'))
            out.append((str(base / 'data'), 'launcher'))
        if get('LOCALAPPDATA'):
            out.append((str(Path(get('LOCALAPPDATA')) / 'larp' / 'data'), 'runtime'))
    elif system == 'linux':
        for k in ('LARP_LINUX_DATA', 'LARP_DATA_DIR'):
            if get(k).startswith('/'):
                out.append((get(k), 'env'))
        xdg = get('XDG_DATA_HOME')
        if xdg.startswith('/'):
            out.append((str(Path(xdg) / 'vodka' / 'data'), 'linux'))
        if get('HOME').startswith('/'):
            out.append((str(Path(get('HOME')) / '.local' / 'share' / 'vodka' / 'data'), 'linux'))
    seen, uniq = set(), []
    for p, how in out:
        key = os.path.normcase(os.path.abspath(p))
        if key not in seen:
            seen.add(key)
            uniq.append((p, how))
    return uniq

def data_root(chosen):
    try:
        chosen = Path(chosen).expanduser()
        if not chosen.is_absolute():
            return None
        chosen = Path(os.path.abspath(chosen))
    except (OSError, ValueError, RuntimeError):
        return None
    tries = [chosen, _child(chosen, 'data')]
    parts = [chosen] + list(chosen.parents)[:5]
    for p in parts:
        if p.name.lower() == TITLE.lower():
            tries.append(p.parent)
        if p.name.lower() == 'saves' and p.parent.name.lower() == TITLE.lower():
            tries.append(p.parent.parent)
    for root in tries:
        if _plain_dir(saves_dir(root)) and _plain_dir(_child(root, TITLE)):
            return root
    return None

def providers(root):
    out = []
    s = saves_dir(root)
    try:
        users = sorted(os.scandir(s), key=lambda e: e.name)
    except OSError:
        return out
    for u in users:
        if not _plain_dir(u.path):
            continue
        try:
            for c in sorted(os.scandir(u.path), key=lambda e: e.name):
                if _plain_dir(c.path):
                    out.append(Path(c.path))
        except OSError:
            continue
    return out

def provider_rel(root, provider):
    return '/'.join(Path(provider).relative_to(saves_dir(root)).parts)

def provider_at(root, rel):
    for p in providers(root):
        if provider_rel(root, p) == rel:
            return p
    raise VodkaError('vodka_no_save', 'no folder %r in the saves' % (rel,))

def _versions(cdir):
    nums, staged = {}, set()
    with os.scandir(cdir) as it:
        for e in it:
            m = VERSION_RE.fullmatch(e.name)
            if m:
                nums[int(m.group(1))] = e.name
            elif e.name.endswith('.new') and VERSION_RE.fullmatch(e.name[:-4]):
                staged.add(int(e.name[1:-4]))
    return nums, staged

def _read_small(p, limit):
    if not _plain_file(p) or os.path.getsize(p) > limit:
        return None
    return Path(p).read_bytes()

def complete(vdir, folder_name):
    if not _plain_dir(vdir):
        return None
    raw = _read_small(Path(vdir) / MANIFEST, MAX_MANIFEST)
    names = P.parse_manifest(raw) if raw is not None else None
    if not names:
        return None
    name, display, blobs = names[0], names[1], names[2:]
    if len(blobs) > MAX_BLOBS:
        return None
    count = None
    cp = Path(vdir) / COUNT
    if os.path.lexists(cp):
        count = _read_small(cp, 16)
        if count != len(blobs).to_bytes(4, 'little'):
            return None
    if P.container_folder(name).lower() != str(folder_name).lower():
        return None
    sizes = []
    for i in range(len(blobs)):
        f = Path(vdir) / str(i)
        if not _plain_file(f):
            return None
        sizes.append(os.path.getsize(f))
    return {'name': name, 'display': display, 'blobs': blobs, 'sizes': sizes, 'count': count is not None}

def current(cdir):
    nums, _ = _versions(cdir)
    if not nums:
        return None
    highest = max(nums)
    for n in sorted(nums, reverse=True):
        m = complete(Path(cdir) / nums[n], Path(cdir).name)
        if m:
            return dict(m, dir=Path(cdir) / nums[n], number=n, highest=highest)
    raise VodkaError('vodka_damaged', 'no complete version in %s' % Path(cdir).name)

def blob(version, name):
    if name not in version['blobs']:
        return None
    p = version['dir'] / str(version['blobs'].index(name))
    if not _plain_file(p) or os.path.getsize(p) > X.MAX_FILE:
        raise VodkaError('vodka_too_big', name)
    return p.read_bytes()

def _legacy_story(name):
    return bool(P.STORY_RE.fullmatch(name))

def list_saves(root):
    saves, other, legacy, damaged = [], 0, [], []
    for prov in providers(root):
        rel = provider_rel(root, prov)
        try:
            entries = sorted(os.scandir(prov), key=lambda e: e.name)
        except OSError:
            continue
        for e in entries:
            m = FOLDER_RE.fullmatch(e.name)
            if not m:
                if _legacy_story(e.name) and _plain_dir(e.path):
                    legacy.append(e.name)
                continue
            if not _plain_dir(e.path):
                continue
            try:
                v = current(e.path)
            except VodkaError:
                damaged.append(P._unescape(m.group(1)) or e.name)
                continue
            except OSError:
                continue
            if v is None:
                continue
            if not P.STORY_RE.fullmatch(v['name']):
                other += 1
                continue
            row = {'slot': v['name'], 'provider': rel, 'folder': e.name, 'version': v['number'], 'display': v['display'],
                   'blobs': v['blobs'], 'supported': False, 'why': None, 'title': None, 'time': None, 'percent': None}
            try:
                data = blob(v, X.BLOB_DATA)
                if data is None:
                    raise VodkaError('platform_missing_blob', 'no Save Game Data')
                d = X.describe(X.parse_header(data), len(data))
                row.update(title=d['title'], time=d['time'], percent=d['percent'], size=len(data),
                           supported=d['supported'] and d['slot'] == v['name'] and d['platform'] == 'xbox',
                           why=d['why'] or (None if d['slot'] == v['name'] else 'platform_slot_mismatch'))
            except (X.XboxSaveError, OSError) as err:
                row['why'] = getattr(err, 'code', 'vodka_unreadable')
            saves.append(row)
    saves.sort(key=lambda r: (r['slot'], r['provider']))
    return {'saves': saves, 'other': other, 'legacy': sorted(set(legacy) - {s['slot'] for s in saves}), 'damaged': damaged}

def read_slot(root, rel, slot):
    if not P.STORY_RE.fullmatch(slot or ''):
        raise VodkaError('platform_bad_slot', 'slot %r' % (slot,))
    cdir = provider_at(root, rel) / P.container_folder(slot)
    if not _plain_dir(cdir):
        raise VodkaError('vodka_no_save', slot)
    v = current(cdir)
    if v is None:
        raise VodkaError('vodka_no_save', slot)
    files = {MANIFEST: (v['dir'] / MANIFEST).read_bytes()}
    for i, name in enumerate(v['blobs']):
        if name in (X.BLOB_DATA, X.BLOB_HEADER):
            files[str(i)] = blob(v, name)
    asav, h = P.read_version(files, cdir.name)
    return asav, h, v

def running(system=None, proc='/proc'):
    system = system or system_name()
    try:
        if system == 'windows':
            r = subprocess.run(['tasklist', '/FO', 'CSV', '/NH'], capture_output=True, timeout=15, creationflags=NOWIN)
            if r.returncode != 0:
                return None
            names = {line.split('","', 1)[0].strip('"').lower() for line in r.stdout.decode('utf-8', 'replace').splitlines() if line}
            if not names:
                return None
            return any(n in names for n in RUNTIME_EXES)
        if system == 'linux':
            with os.scandir(proc) as it:
                pids = [d.path for d in it if d.name.isdigit()]
            if not pids:
                return None
            for d in pids:
                try:
                    with open(os.path.join(d, 'cmdline'), 'rb') as fh:
                        args = fh.read(4096).split(b'\0')[:3]
                except OSError:
                    continue
                for a in args:
                    base = a.decode('utf-8', 'replace').replace('\\', '/').rsplit('/', 1)[-1].lower()
                    if base in RUNTIME_EXES:
                        return True
            return False
    except (OSError, subprocess.SubprocessError, ValueError):
        return None
    return None

def _write_flushed(path, data):
    with open(path, 'xb') as fh:
        fh.write(data)
        fh.flush()
        os.fsync(fh.fileno())

def _fsync_dir(d):
    if os.name != 'posix':
        return
    try:
        fd = os.open(d, os.O_RDONLY)
    except OSError:
        return
    try:
        os.fsync(fd)
    except OSError:
        pass
    finally:
        os.close(fd)

WIN_DENIED = 5
WIN_IN_USE = {32, 33}
WIN_FULL = {39, 112}
FULL_ERRNO = {errno.ENOSPC} | ({errno.EDQUOT} if hasattr(errno, 'EDQUOT') else set())
READ_ONLY_ATTR = 0x1

def _read_only(p):
    if not p:
        return False
    try:
        st = os.stat(p)
    except (OSError, ValueError, TypeError):
        return False
    attrs = getattr(st, 'st_file_attributes', None)
    if attrs is not None:
        return bool(attrs & READ_ONLY_ATTR) and not stat.S_ISDIR(st.st_mode)
    if hasattr(os, 'getuid') and st.st_uid == os.getuid():
        return not st.st_mode & stat.S_IWUSR
    return False

def _program_files(path, env=None):
    env = os.environ if env is None else env
    p = os.path.normcase(os.path.abspath(str(path)))
    for k in ('ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432'):
        base = (env.get(k) or '').strip()
        if base and (p + os.sep).startswith(os.path.normcase(os.path.abspath(base)).rstrip(os.sep) + os.sep):
            return True
    return False

def write_error(e, folder, left=None, system=None):
    system = system or system_name()
    win = getattr(e, 'winerror', None)
    info = {'path': str(folder)}
    if left:
        info['left'] = str(left)
    if e.errno in FULL_ERRNO or win in WIN_FULL:
        code = 'vodka_disk_full'
    elif win in WIN_IN_USE:
        code = 'vodka_write_locked'
    elif e.errno == errno.EROFS:
        code = 'vodka_write_readonly'
    elif isinstance(e, PermissionError) or e.errno in (errno.EACCES, errno.EPERM) or win == WIN_DENIED:
        near = [e.filename, getattr(e, 'filename2', None), folder]
        if not os.path.lexists(folder):
            near.append(Path(folder).parent)
        if any(_read_only(p) for p in near):
            code = 'vodka_write_readonly'
        else:
            code = 'vodka_write_denied' if system == 'windows' else 'vodka_write_denied_linux'
            if system == 'windows' and _program_files(folder):
                info['programFiles'] = True
    else:
        code = 'vodka_write_failed'
    return VodkaError(code, '%r in %s' % (e, folder), info)

def _undo(tmp, cdir, made):
    shutil.rmtree(tmp, ignore_errors=True)
    if made:
        try:
            cdir.rmdir()
        except OSError:
            pass
    return tmp if os.path.lexists(tmp) else None

def _take_out(final, tmp, cdir, made):
    try:
        os.replace(final, tmp)
    except OSError:
        try:
            os.unlink(final / MANIFEST)
        except FileNotFoundError:
            pass
        except OSError:
            return False
        return True
    _undo(tmp, cdir, made)
    return True

def backup(version, root, rel, dest_root, now=None):
    stamp = time.strftime('%Y%m%d-%H%M%S', time.gmtime(now or time.time()))
    d = Path(dest_root) / ('%s-%s-v%d' % (stamp, version['name'], version['number']))
    n = 1
    while d.exists():
        n += 1
        d = Path(dest_root) / ('%s-%s-v%d-%d' % (stamp, version['name'], version['number'], n))
    vd = d / version['dir'].parent.name / version['dir'].name
    vd.mkdir(parents=True)
    with os.scandir(version['dir']) as it:
        entries = list(it)
    for e in entries:
        if _plain_file(e.path):
            shutil.copyfile(e.path, vd / e.name)
            if (vd / e.name).read_bytes() != Path(e.path).read_bytes():
                raise VodkaError('vodka_backup_failed', e.name)
    (d / 'info.json').write_text(json.dumps({'root': str(root), 'provider': rel, 'slot': version['name'],
                                             'version': version['number'], 'from': str(version['dir']),
                                             'made': int(now or time.time())}), 'utf-8')
    kept = sorted((p for p in Path(dest_root).iterdir() if p.is_dir()), key=lambda p: p.name, reverse=True)
    for old in kept[BACKUPS_KEPT:]:
        shutil.rmtree(old, ignore_errors=True)
    return d

def latest_backup(backup_root, root, rel, slot):
    try:
        kept = sorted((p for p in Path(backup_root).iterdir() if p.is_dir()), key=lambda p: p.name, reverse=True)
    except OSError:
        return None
    for d in kept:
        try:
            info = json.loads((d / 'info.json').read_text('utf-8'))
        except (OSError, ValueError):
            continue
        if not isinstance(info, dict) or info.get('slot') != slot or info.get('provider') != rel or \
                os.path.normcase(str(info.get('root'))) != os.path.normcase(str(root)):
            continue
        vd = d / P.container_folder(slot) / ('v%s' % info.get('version'))
        if _plain_dir(vd):
            return vd
    return None

def unreadable(err, root, rel, slot, backup_root):
    info = {'why': getattr(err, 'code', None) or 'vodka_read_failed', 'path': str(root)}
    try:
        cdir = provider_at(root, rel) / P.container_folder(slot)
        info['folder'] = str(cdir)
        nums, _ = _versions(cdir)
        if nums:
            info['folder'] = str(cdir / nums[max(nums)])
    except (VodkaError, OSError):
        pass
    kept = latest_backup(backup_root, root, rel, slot)
    if kept is not None:
        info['backup'] = str(kept)
    return VodkaError('vodka_unreadable', '%s: %s' % (slot, err), info)

def _written_ok(root, rel, slot, cdir, number, final, asav, files):
    try:
        back = current(cdir)
        if back is None or back['number'] != number:
            return None
        for name, b in files:
            if not _plain_file(final / name) or (final / name).read_bytes() != b:
                return None
        got, gh, _ = read_slot(root, rel, slot)
        d = X.describe(gh, len(got))
        if got != bytes(asav) or not d['supported'] or d['slot'] != slot or d['platform'] != 'xbox':
            return None
        return got, gh
    except (X.XboxSaveError, OSError):
        return None

def write_slot(root, rel, slot, asav, backup_root, is_running=None, now=None):
    if not P.STORY_RE.fullmatch(slot or ''):
        raise VodkaError('platform_bad_slot', 'slot %r' % (slot,))
    files = P.slot_files(asav)
    h = X.parse_header(asav)
    if h.slot != slot:
        raise VodkaError('platform_slot_mismatch', 'the save is %s, the slot %s' % (h.slot, slot))
    state = running() if is_running is None else is_running
    if state is not False:
        raise VodkaError('vodka_running', 'close VODKA first' if state else 'cannot tell whether VODKA runs')
    prov = provider_at(root, rel)
    cdir = prov / P.container_folder(slot)
    old, existed = None, os.path.lexists(cdir)
    if existed:
        if not _plain_dir(cdir):
            raise VodkaError('vodka_damaged', 'the slot folder is not a plain folder')
        old = current(cdir)
    if old is None and _plain_dir(prov / P.file_name(slot)):
        raise VodkaError('vodka_legacy', slot)
    new = {X.BLOB_DATA: files['0'], X.BLOB_HEADER: files['1']}
    if old is not None:
        if X.BLOB_DATA not in old['blobs']:
            raise VodkaError('platform_bad_manifest', 'no Save Game Data blob')
        names, display = list(old['blobs']), old['display']
        if X.BLOB_HEADER not in names:
            names = sorted(names + [X.BLOB_HEADER])
        data = [new[n] if n in new else (old['dir'] / str(old['blobs'].index(n))).read_bytes() for n in names]
    else:
        names, display, data = [X.BLOB_DATA, X.BLOB_HEADER], slot, [files['0'], files['1']]
    made = not existed
    nums, staged = _versions(cdir) if existed else ({}, set())
    number = max(nums, default=0) + 1
    while number in nums or number in staged:
        number += 1
    tmp = cdir / ('v%d.new' % number)
    final = cdir / ('v%d' % number)
    written = [(str(i), b) for i, b in enumerate(data)] + [(COUNT, len(names).to_bytes(4, 'little')),
                                                          (MANIFEST, P.manifest(slot, display, names))]
    try:
        if made:
            cdir.mkdir()
        tmp.mkdir()
    except OSError as e:
        raise write_error(e, cdir, _undo(tmp, cdir, made)) from e
    try:
        saved = backup(old, root, rel, backup_root, now) if old is not None else None
    except BaseException:
        _undo(tmp, cdir, made)
        raise
    try:
        for name, b in written:
            _write_flushed(tmp / name, b)
        _fsync_dir(tmp)
        os.replace(tmp, final)
        _fsync_dir(cdir)
    except OSError as e:
        raise write_error(e, cdir, _undo(tmp, cdir, made)) from e
    except BaseException:
        _undo(tmp, cdir, made)
        raise
    ok = _written_ok(root, rel, slot, cdir, number, final, asav, written)
    if ok is None:
        if not _take_out(final, tmp, cdir, made):
            raise VodkaError('vodka_not_removed', 'v%d does not read back as written and could not be taken out' % number,
                             {'path': str(cdir), 'folder': str(final)})
        raise VodkaError('xbox_verify_failed', 'the new version does not read back as written')
    got, gh = ok
    return {'slot': slot, 'version': number, 'previous': old['number'] if old else None, 'provider': rel,
            'folder': cdir.name, 'backup': str(saved) if saved else None, 'title': gh.title, 'time': gh.time,
            'new': old is None, 'running': state, 'sha256': hashlib.sha256(got).hexdigest(), 'verified': True}

def default_provider(root, slot):
    best, most = None, 0
    for prov in providers(root):
        if os.path.lexists(prov / P.container_folder(slot)):
            return provider_rel(root, prov)
        try:
            with os.scandir(prov) as it:
                n = sum(1 for e in it if FOLDER_RE.fullmatch(e.name) and P.STORY_RE.fullmatch(P._unescape(FOLDER_RE.fullmatch(e.name).group(1)) or ''))
        except OSError:
            n = 0
        if n > most:
            best, most = provider_rel(root, prov), n
    return best
