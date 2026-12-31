# Ported from the Save Garage fork by expcodes (https://github.com/expcodes/save-garage, GPL-3.0).
import json
import os
import re
import shutil
import string
import threading
import time
import zipfile
from pathlib import Path

NAME = re.compile(r'[a-z0-9_]+(\.opts)?\.(glb|json|webp|png)')
MADE = ('index.json', 'search.json')
RIM_CAT = 1606258253
TABLE = 'gta6-table.json'
MAX_MEMBER = 1 << 30
HEX6 = re.compile(r'[0-9a-fA-F]{6}')
SUBDIRS = ('', 'cars', os.path.join('data', 'cars'), 'mm-hq')
HANDLING = {'Swap the handling ID': 'h_profile', 'Increases or Decreases max steering angle': 'h_steer', 'Engine': 'h_engine',
            'Torque + Weight Reduction': 'h_torque', 'Intakes': 'h_intake',
            'Slot for adding forced induction (turbo, supercharger)': 'h_induction',
            'Change the stats of the tyre handling': 'h_traction', 'Suspension': 'h_susp', 'Suspension Front': 'h_susp_f',
            'Suspension Rear': 'h_susp_r', 'Suspension Kits': 'h_suspkit', 'Brakes': 'h_brakes'}

LOCK = threading.Lock()
JOB = {'state': 'idle', 'stage': '', 'done': 0, 'total': 0, 'error': '', 'source': '', 'result': None}

class ImportError_(Exception):
    pass

def joaat(text):
    h = 0
    for ch in text.lower().encode():
        h = (h + ch) & 0xffffffff
        h = (h + (h << 10)) & 0xffffffff
        h ^= h >> 6
    h = (h + (h << 3)) & 0xffffffff
    h ^= h >> 11
    return (h + (h << 15)) & 0xffffffff

def _is_car_list(name):
    m = re.fullmatch(r'([a-z0-9_]+)\.opts\.json', name)
    return m.group(1) if m and not re.search(r'_(parts|tuning|prints)$', m.group(1)) else None

def _cars_of(names):
    out = []
    for f in names:
        a = _is_car_list(f)
        if a and a + '.glb' in names and a + '_parts.opts.json' in names:
            out.append(a)
    return sorted(out)

def _kinds(names):
    k = {'parts': 0, 'rims': 0, 'tyres': 0, 'plates': 0, 'textures': 0}
    for f in names:
        if f.endswith(('.webp', '.png')):
            k['textures'] += 1
        elif f.endswith('.glb'):
            for pre, key in (('part_', 'parts'), ('rim_', 'rims'), ('tyre_', 'tyres'), ('plate_', 'plates')):
                if f.startswith(pre):
                    k[key] += 1
                    break
    return k

def _named(folder):
    out = {}
    try:
        with os.scandir(folder) as it:
            for e in it:
                if e.name not in MADE and NAME.fullmatch(e.name) and e.is_file():
                    out[e.name] = e.path
    except OSError:
        pass
    return out

def _cached(folder, deep=True):
    out = {}
    try:
        entries = list(os.scandir(folder))
    except OSError:
        return out
    for e in entries:
        if e.name.endswith('.meta') and e.is_file():
            body = e.path[:-5] + '.body'
            if not os.path.isfile(body):
                continue
            try:
                with open(e.path, encoding='utf-8') as fh:
                    key = json.load(fh).get('key') or ''
            except (OSError, ValueError, AttributeError):
                continue
            name = str(key).replace('\\', '/').rsplit('/', 1)[-1]
            if name not in MADE and NAME.fullmatch(name):
                out[name] = body
        elif deep and e.is_dir():
            for k, v in _cached(e.path, deep=False).items():
                out.setdefault(k, v)
    return out

def is_zip(path):
    return path.lower().endswith('.zip') and os.path.isfile(path)

def _find_zip(path):
    best = {'layout': 'zip', 'files': {}, 'cars': [], 'table': '', 'index': '', 'folder': path, 'zip': path}
    try:
        with zipfile.ZipFile(path) as z:
            by_dir, table, index = {}, '', {}
            for info in z.infolist():
                if info.is_dir() or info.file_size > MAX_MEMBER:
                    continue
                d, _, name = info.filename.replace('\\', '/').rpartition('/')
                if name == TABLE:
                    table = table or info.filename
                elif name == 'index.json':
                    index[d] = info.filename
                elif name not in MADE and NAME.fullmatch(name):
                    by_dir.setdefault(d, {})[name] = info.filename
    except (OSError, zipfile.BadZipFile, RuntimeError, ValueError):
        raise ImportError_('bad_zip')
    for d, files in by_dir.items():
        cars = _cars_of(set(files))
        if (len(cars), len(files)) > (len(best['cars']), len(best['files'])):
            best.update(files=files, cars=cars, index=index.get(d, ''))
    best['table'] = table
    return best

def find(path):
    path = os.path.abspath(path)
    if is_zip(path):
        return _find_zip(path)
    folder = path
    best = {'layout': '', 'files': {}, 'cars': [], 'table': '', 'index': '', 'folder': folder, 'zip': ''}
    for sub in SUBDIRS:
        d = os.path.join(folder, sub) if sub else folder
        files = _named(d) if os.path.isdir(d) else {}
        if len(files) > len(best['files']):
            best.update(layout='named', files=files, cars=_cars_of(set(files)), folder=d)
    if not best['cars']:
        files = _cached(folder)
        if len(files) > len(best['files']):
            best.update(layout='cache', files=files, cars=_cars_of(set(files)), folder=folder)
    for d in (best['folder'], os.path.dirname(best['folder']), folder, os.path.dirname(folder)):
        t = os.path.join(d, TABLE)
        if os.path.isfile(t):
            best['table'] = t
            break
    i = os.path.join(best['folder'], 'index.json')
    best['index'] = i if os.path.isfile(i) else ''
    return best

def ls(path):
    if not path:
        home = os.path.expanduser('~')
        roots = [{'name': n, 'path': os.path.join(home, n)} for n in ('Downloads', 'Desktop') if os.path.isdir(os.path.join(home, n))]
        roots.append({'name': home, 'path': home})
        if os.name == 'nt':
            roots += [{'name': d + ':\\', 'path': d + ':\\'} for d in string.ascii_uppercase if os.path.isdir(d + ':\\')]
        else:
            roots.append({'name': '/', 'path': '/'})
        return {'path': '', 'parent': None, 'folders': roots, 'zips': [], 'found': None, 'zip': False}
    path = os.path.abspath(os.path.expanduser(path.strip().strip('"')))
    folders, zips = [], []
    if is_zip(path):
        parent = os.path.dirname(path)
    elif not os.path.isdir(path):
        raise ImportError_('no_folder')
    else:
        try:
            with os.scandir(path) as it:
                for e in it:
                    try:
                        if e.is_dir():
                            folders.append({'name': e.name, 'path': e.path})
                        elif e.name.lower().endswith('.zip'):
                            zips.append({'name': e.name, 'path': e.path, 'size': e.stat().st_size})
                    except OSError:
                        continue
        except OSError:
            raise ImportError_('cant_read')
        folders.sort(key=lambda x: x['name'].lower())
        zips.sort(key=lambda x: x['name'].lower())
        parent = os.path.dirname(path)
    got = find(path)
    return {'path': path, 'parent': parent if parent != path else '', 'folders': folders[:2000], 'zips': zips[:500], 'zip': bool(got['zip']),
            'found': dict(_kinds(got['files']), layout=got['layout'], files=len(got['files']), cars=len(got['cars']), table=bool(got['table'] or got['index']))}

def _inside(path, data):
    try:
        path, data = (os.path.normcase(os.path.realpath(p)) for p in (path, data))
        return os.path.commonpath([path, data]) == data
    except (OSError, ValueError):
        return False

def _put(src, out):
    if os.path.exists(out):
        try:
            if os.path.samefile(src, out):
                return 'same'
        except OSError:
            pass
        os.remove(out)
    try:
        os.link(src, out)
        return 'link'
    except OSError:
        tmp = out + '.part'
        shutil.copyfile(src, tmp)
        os.replace(tmp, out)
        return 'copy'

def _store(ui, data=None):
    return os.path.join(str(data or ui), 'mm-hq')

def where(ui, data=None):
    own, old = _store(ui, data), _store(ui)
    return own if os.path.isfile(os.path.join(own, 'index.json')) or not os.path.isfile(os.path.join(old, 'index.json')) else old

def _older(ui):
    ui = Path(os.path.abspath(str(ui)))
    out = [ui / 'mm-hq']
    for up in list(ui.parents)[:5]:
        rel = ui.relative_to(up)
        for kept in ('previous', 'backup'):
            out += [up / '.update' / kept / rel / 'mm-hq', up.parent / ('.%s.%s' % (up.name, kept)) / rel / 'mm-hq']
    return [p for p in out if (p / 'index.json').is_file()]

ADOPT = threading.Lock()

def adopt(ui, data):
    with ADOPT:
        own = _store(ui, data)
        if not data or os.path.isfile(os.path.join(own, 'index.json')):
            return False
        for old in _older(ui):
            try:
                names = [e.name for e in os.scandir(old) if NAME.fullmatch(e.name) and e.is_file()]
                os.makedirs(own, exist_ok=True)
                for n in sorted(names, key=lambda n: n in MADE):
                    if n != 'index.json':
                        _put(os.path.join(old, n), os.path.join(own, n))
                _put(os.path.join(old, 'index.json'), os.path.join(own, 'index.json'))
                return True
            except OSError:
                continue
        return False

def _load(path):
    with open(path, encoding='utf-8') as fh:
        return json.load(fh)

def _hex(x):
    return x if isinstance(x, str) and HEX6.fullmatch(x) else ''

def _clean(paint, colours):
    paint = {a: {k: _hex(v) for k, v in d.items()} for a, d in paint.items() if isinstance(d, dict)} if isinstance(paint, dict) else {}
    colours = [c for c in colours if isinstance(c, dict) and _hex(c.get('srgb'))] if isinstance(colours, list) else []
    return {a: d for a, d in paint.items() if any(d.values())}, colours

def build_index(dst, table=None, seed=None, tick=None):
    files = sorted(_named(dst))
    names = set(files)
    cars = {'%08x' % joaat(a): a for a in _cars_of(names)}
    old = {}
    try:
        old = _load(os.path.join(dst, 'index.json'))
    except (OSError, ValueError):
        pass
    paint, colours = {}, []
    if table:
        try:
            T = table['screens'][0]
            pal = {x['i']: x['srgb'] for x in T.get('palette', [])}
            for m in T.get('models', []):
                fp = (m.get('factory') or {}).get('paint') or {}
                d = {k: pal.get(v.get('palette'), '') for k, v in fp.items() if isinstance(v, dict)}
                if any(d.values()):
                    paint[m['asset']] = d
            colours = [{'id': c['id'], 'name': c['name'], 'srgb': c['srgb']} for c in T.get('colours', [])]
        except (KeyError, IndexError, TypeError, AttributeError):
            paint, colours = {}, []
    paint, colours = _clean(paint, colours)
    if not paint and not colours and isinstance(seed, dict):
        paint, colours = _clean(seed.get('paint'), seed.get('colours'))
    if not paint and not colours and isinstance(old, dict):
        paint, colours = _clean(old.get('paint'), old.get('colours'))
    rimZones = {}
    for f in files:
        if f.startswith('wheel_') and f.endswith('_parts.opts.json'):
            try:
                m = _load(os.path.join(dst, f)).get('meshes') or {}
            except Exception:
                continue
            for k in m:
                rimZones[k] = f
    labelRegions, fitment, handling, fitOwners, kitRide = {}, {}, {}, {}, {}
    sx = _search_new()
    hashOf = {a: h for h, a in cars.items()}
    order = sorted(cars.values())
    for i, a in enumerate(order):
        if tick:
            tick(i, len(order))
        try:
            P = _load(os.path.join(dst, a + '_parts.opts.json'))
        except Exception:
            continue
        G = P.get('partGeometry') or {}
        cat_names = P.get('categoryNames') or {}
        for cid, opts in G.items():
            lab = cat_names.get(cid)
            if not lab:
                continue
            for e in opts.values():
                fx = (e or {}).get('effects') or {}
                for k in ('cabinPaint', 'wheelPaint'):
                    for r in ((fx.get(k) or {}).get('regions') or {}):
                        labelRegions.setdefault(lab, {}).setdefault(r, set()).add(a)
        try:
            O = _load(os.path.join(dst, a + '.opts.json'))
        except Exception:
            continue
        labels = P.get('labels') or {}
        _search_car(sx, hashOf[a], O, P, names)
        kind_of = {str(c['id']): HANDLING.get(str(c.get('label') or '')) for c in O.get('categories') or []}
        for cid, hk in kind_of.items():
            if hk != 'h_suspkit':
                continue
            for w, e in (G.get(cid) or {}).items():
                for lc, lw in ((e or {}).get('parts') or {}).items():
                    if kind_of.get(str(lc)) in ('h_susp', 'h_susp_f', 'h_susp_r'):
                        kitRide.setdefault(str(w), {})[kind_of[str(lc)]] = int(lw)
        for c in O.get('categories') or []:
            g = str(c.get('group') or '')
            hk = HANDLING.get(str(c.get('label') or ''))
            if hk:
                n = len(c.get('options') or [])
                if n > handling.get(hk, {}).get('n', 0):
                    handling[hk] = {'m': hashOf[a], 'cat': c['id'], 'n': n}
                for w in c.get('options') or []:
                    fitOwners.setdefault(str(w), []).append((hashOf[a], c['id'], hk, labels.get(str(w), '')))
                continue
            if not g.startswith('wheels.fitment.'):
                continue
            n = sum(1 for w in c.get('options') or [] if ((G.get(str(c['id'])) or {}).get(str(w)) or {}).get('effects', {}).get('wheels'))
            k = g.split('.', 2)[2]
            if n and n > fitment.get(k, {}).get('n', 0):
                fitment[k] = {'m': hashOf[a], 'cat': c['id'], 'n': n}
            for w in c.get('options') or []:
                fitOwners.setdefault(str(w), []).append((hashOf[a], c['id'], k, labels.get(str(w), '')))
    labelRegions = {lab: [r for r, cs in sorted(rs.items(), key=lambda x: -len(x[1])) if len(cs) >= 3] for lab, rs in labelRegions.items()}
    labelRegions = {k: v for k, v in labelRegions.items() if v}
    fitWords = {w: list(next((o for o in os_ if o[0] == (fitment.get(o[2]) or handling.get(o[2]) or {}).get('m')), os_[0]))
                for w, os_ in fitOwners.items()}
    index = {'cars': cars, 'files': files, 'paint': paint, 'colours': colours, 'rimZones': rimZones, 'labelRegions': labelRegions,
             'fitment': fitment, 'handling': handling, 'fitWords': fitWords,
             'kitRide': {w: [by[k] for k in ('h_susp', 'h_susp_f', 'h_susp_r') if k in by] for w, by in kitRide.items()}}
    tmp = os.path.join(dst, 'index.json.part')
    with open(tmp, 'w', encoding='utf-8') as fh:
        json.dump(index, fh, separators=(',', ':'))
    os.replace(tmp, os.path.join(dst, 'index.json'))
    _search_write(dst, sx)
    return {'cars': len(cars), 'files': len(files), 'colours': len(colours)}

def _fix(text):
    return str(text or '').replace('Â·', '·').replace('Â', '')

def _search_new():
    return {'cars': [], 'cats': {}, 'words': {}, 'lists': {}, 'has': [], 'liv': {}, 'livz': {}}

def _num(x, d):
    try:
        x = float(x)
    except (TypeError, ValueError):
        return d
    return x if x == x and abs(x) < 1e6 else d

def _search_livery(sx, group, cid, w, t, e, names):
    if group == 'livery.liveries.patterns':
        return
    for d in (e.get('effects') or {}).get('decals') or []:
        L = d.get('layout') if isinstance(d, dict) else None
        if not isinstance(L, list) or len(L) < 7 or not isinstance(d.get('asset'), str) or d['asset'] not in names:
            continue
        zs = tuple(sorted({int(z) for z in L[6] or [] if isinstance(z, int) and 0 <= z < 256}))
        key = (d['asset'], _num(L[1], 1) or 1, _num(L[2], 1) or 1, _num(L[3], 0), _num(L[4], 0), sx['livz'].setdefault(zs, len(sx['livz'])))
        ci = len(sx['cars'])
        at = sx['liv'].setdefault(key, {'first': [ci, cid, int(w), t], 'cars': []})
        if not at['cars'] or at['cars'][-1] != ci:
            at['cars'].append(ci)
        return

def _search_car(sx, model, O, P, names):
    labels = P.get('labels') or {}
    G = P.get('partGeometry') or {}
    mine = []
    for c in O.get('categories') or []:
        opts = c.get('options') or []
        group = str(c.get('group') or '')
        if group == 'hidden' or c.get('facet') == 'internal' or not opts:
            continue
        try:
            cid = int(c['id'])
        except (KeyError, TypeError, ValueError):
            continue
        clab = _fix(c.get('label'))
        ci = sx['cats'].setdefault((cid, clab, group), len(sx['cats']))
        geo = G.get(str(cid)) or {}
        fit = group.startswith('wheels.fitment.')
        ws = []
        for w in opts:
            t = _fix(labels.get(str(w)))
            if t.startswith(clab + ' · '):
                t = t[len(clab) + 3:]
            e = geo.get(str(w)) or {}
            look = bool(e.get('pieces') or e.get('hide') or e.get('parts') or any((e.get('effects') or {}).values())
                        or (cid == RIM_CAT and 'rim_%s.glb' % w in names)
                        or (fit and any(float(n) for n in re.findall(r'[-+]?\d+(?:\.\d+)?', t)[:1])))
            key = (int(w), ci, t)
            at = sx['words'].get(key)
            if at is None:
                at = sx['words'][key] = [len(sx['words']), 0]
            if look:
                at[1] = 1
            ws.append(at[0])
            _search_livery(sx, group, cid, w, t, e, names)
        mine.append(sx['lists'].setdefault(tuple(ws), len(sx['lists'])))
    sx['cars'].append(model)
    sx['has'].append(mine)

def _search_write(dst, sx):
    cats, words, lists = [None] * len(sx['cats']), [None] * len(sx['words']), [None] * len(sx['lists'])
    for (cid, lab, group), i in sx['cats'].items():
        cats[i] = [cid, lab, group]
    for (w, ci, t), (i, look) in sx['words'].items():
        words[i] = [w, ci, t, look]
    for ws, i in sx['lists'].items():
        lists[i] = list(ws)
    tmp = os.path.join(dst, 'search.json.part')
    with open(tmp, 'w', encoding='utf-8') as fh:
        livz = [None] * len(sx.get('livz') or {})
        for zs, i in (sx.get('livz') or {}).items():
            livz[i] = list(zs)
        liv = [[k[0], [k[1], k[2], k[3], k[4]], k[5], v['first'], v['cars']] for k, v in (sx.get('liv') or {}).items()]
        json.dump({'v': 1, 'cars': sx['cars'], 'cats': cats, 'words': words, 'lists': lists, 'has': sx['has'],
                   'liv': liv, 'livz': livz}, fh, separators=(',', ':'), ensure_ascii=False)
    os.replace(tmp, os.path.join(dst, 'search.json'))
    return {'cars': len(sx['cars']), 'words': len(words), 'lists': len(lists)}

def build_search(dst):
    names = set(_named(dst))
    sx = _search_new()
    for a in _cars_of(names):
        try:
            O, P = _load(os.path.join(dst, a + '.opts.json')), _load(os.path.join(dst, a + '_parts.opts.json'))
        except Exception:
            continue
        _search_car(sx, '%08x' % joaat(a), O, P, names)
    return _search_write(dst, sx)

def _unzip(z, member, out):
    tmp = out + '.part'
    with z.open(member) as src, open(tmp, 'wb') as fh:
        shutil.copyfileobj(src, fh, 1 << 20)
    os.replace(tmp, out)
    return 'copy'

def _json_of(z, where):
    if not where:
        return None
    try:
        if z:
            with z.open(where) as fh:
                return json.loads(fh.read().decode('utf-8'))
        return _load(where)
    except (OSError, ValueError, KeyError, zipfile.BadZipFile, RuntimeError):
        return None

def _run(folder, ui, data=None):
    z = None
    try:
        got = find(folder)
        if not got['files']:
            raise ImportError_('no_cars')
        srcs = [] if got['zip'] or not data else list(got['files'].values())
        if any(_inside(p, data) for p in {os.path.dirname(s) for s in srcs} | {s for s in srcs if os.path.islink(s)}):
            raise ImportError_('cant_read')
        adopt(ui, data)
        dst = _store(ui, data)
        os.makedirs(dst, exist_ok=True)
        z = zipfile.ZipFile(got['zip']) if got['zip'] else None
        todo = sorted(got['files'].items())
        with LOCK:
            JOB.update(stage='files', done=0, total=len(todo))
        how = {'same': 0, 'link': 0, 'copy': 0}
        for i, (name, src) in enumerate(todo):
            out = os.path.join(dst, name)
            how[_unzip(z, src, out) if z else _put(src, out)] += 1
            if i % 16 == 0:
                with LOCK:
                    JOB['done'] = i
        table, seed = _json_of(z, got['table']), _json_of(z, got['index'])
        with LOCK:
            JOB.update(stage='index', done=0, total=len(got['cars']))

        def tick(i, n):
            with LOCK:
                JOB.update(done=i, total=n)
        out = build_index(dst, table, seed, tick)
        out.update(layout=got['layout'], linked=how['link'], copied=how['copy'], kept=how['same'], table=bool(out['colours']),
                   imported=dict(_kinds(got['files']), cars=len(got['cars']), files=len(got['files'])))
        with LOCK:
            JOB.update(state='done', stage='', result=out, error='')
    except (zipfile.BadZipFile, RuntimeError):
        with LOCK:
            JOB.update(state='error', error='bad_zip')
    except ImportError_ as e:
        with LOCK:
            JOB.update(state='error', error=str(e))
    except Exception as e:
        with LOCK:
            JOB.update(state='error', error='failed', detail=repr(e)[:300])
    finally:
        if z:
            z.close()

def start(folder, ui, data=None):
    folder = os.path.abspath(os.path.expanduser(str(folder or '').strip().strip('"')))
    if not os.path.isdir(folder) and not is_zip(folder):
        raise ImportError_('no_folder')
    if data and _inside(folder, data):
        raise ImportError_('cant_read')
    if not os.path.isfile(os.path.join(str(ui), 'app.js')):
        raise ImportError_('no_ui')
    with LOCK:
        if JOB['state'] == 'running':
            raise ImportError_('busy')
        JOB.update(state='running', stage='scan', done=0, total=0, error='', source=folder, result=None, started=time.time())
        JOB.pop('detail', None)
    threading.Thread(target=_run, args=(folder, ui, data), name='mmhq-import', daemon=True).start()
    return status(ui, data)

def status(ui, data=None):
    with LOCK:
        out = {k: JOB.get(k) for k in ('state', 'stage', 'done', 'total', 'error', 'detail', 'source', 'result')}
    have = {'cars': 0, 'files': 0}
    if out['state'] != 'running':
        try:
            idx = _load(os.path.join(where(ui, data), 'index.json'))
            have = {'cars': len(idx.get('cars') or {}), 'files': len(idx.get('files') or [])}
        except (OSError, ValueError, AttributeError):
            pass
    out['have'] = have
    return out
