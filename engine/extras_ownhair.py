# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import array
import errno
import json
import math
import re
import struct
import sys
import threading
from pathlib import Path

NAME = re.compile(r'[a-z0-9_]{1,96}')
MOST = 14000
POINTS = {'straight': 9, 'wavy': 13, 'curly': 17, 'braided': 17}
SHORT = 9
LINKS, PACKS = Path('work', 'index', 'hair_links.json'), Path('work', 'out', 'hair', 'grooms', 'packs')
MORE = Path(getattr(sys, 'vv_live', None) or getattr(sys, '_MEIPASS', None) or Path(__file__).resolve().parents[1]) / 'ui' / 'wardrobe' / 'npc-more.json'
JOB, LOCK = {'state': 'idle', 'done': 0, 'total': 0, 'error': '', 'made': 0}, threading.Lock()

def listing(folder):
    try:
        return sorted(f.stem for f in Path(folder).glob('*.glb') if NAME.fullmatch(f.stem))
    except OSError:
        return []

def get(folder, name):
    f = Path(folder) / (name + '.glb')
    return f.read_bytes() if NAME.fullmatch(name or '') and f.is_file() else None

def links(sixng):
    doc = json.loads((Path(sixng) / LINKS).read_text(encoding='utf-8'))
    out = {}
    for places in doc['links'].values():
        for x in places:
            name = x['placeholder'].lower()
            name = name[:-5] if name.endswith('_full') else name
            if x['part'] == 'hair' and x['grooms'] and x['confidence'] >= .5 and NAME.fullmatch(name):
                out.setdefault(name, x['grooms'])
    return out

def strands(data):
    if data[:4] != b'glTF':
        raise ValueError('not_a_model')
    size = struct.unpack('<I', data[12:16])[0]
    doc, start, out = json.loads(data[20:20 + size]), 28 + size, []

    def read(i, kind, each):
        a = doc['accessors'][i]
        at = start + doc['bufferViews'][a['bufferView']].get('byteOffset', 0) + a.get('byteOffset', 0)
        xs = array.array(kind, data[at:at + a['count'] * each * 4])
        if sys.byteorder == 'big':
            xs.byteswap()
        return xs
    for m in doc.get('meshes', ()):
        for p in m['primitives']:
            if p.get('mode') != 1 or m.get('name', '').endswith('_guides') or doc['accessors'][p['indices']]['componentType'] != 5125:
                continue
            idx = read(p['indices'], 'I', 1)
            k = next((i // 2 + 1 for i in range(2, len(idx), 2) if idx[i] != idx[i - 1]), len(idx) // 2 + 1)
            out.append((k, read(p['attributes']['POSITION'], 'f', 3)))
    return out

def even(xs, at, k, n):
    pts = [xs[at + 3 * i:at + 3 * i + 3] for i in range(k)]
    far = [0.0]
    for a, b in zip(pts, pts[1:]):
        far.append(far[-1] + math.dist(a, b))
    if not 1e-4 < far[-1] < 2 or not all(map(math.isfinite, pts[0])):
        return None
    out, j = [], 0
    for i in range(n):
        want = far[-1] * i / (n - 1)
        while j < k - 2 and far[j + 1] < want:
            j += 1
        t = min(1.0, (want - far[j]) / ((far[j + 1] - far[j]) or 1))
        out.extend(a + (b - a) * t for a, b in zip(pts[j], pts[j + 1]))
    return out

def model(pieces):
    doc = {'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(pieces)))}], 'nodes': [], 'meshes': [], 'accessors': [], 'bufferViews': []}
    body = bytearray()

    def view(raw):
        doc['bufferViews'].append({'buffer': 0, 'byteOffset': len(body), 'byteLength': len(raw)})
        body.extend(raw + bytes(-len(raw) % 4))
        return len(doc['bufferViews']) - 1

    def part(at, **a):
        doc['accessors'].append({'bufferView': at, **a})
        return len(doc['accessors']) - 1
    n, most = pieces[0][0], max(len(xs) // 3 for _, xs in pieces)
    white = view(b'\xff' * (4 * most))
    order = view(struct.pack('<%dI' % (most // n * (n - 1) * 2), *(j for s in range(0, most, n) for q in range(s, s + n - 1) for j in (q, q + 1))))
    for i, (_, xs) in enumerate(pieces):
        count = len(xs) // 3
        doc['meshes'].append({'primitives': [{'mode': 1, 'attributes': {
            'POSITION': part(view(struct.pack('<%df' % len(xs), *xs)), componentType=5126, count=count, type='VEC3', min=[min(xs[c::3]) for c in range(3)], max=[max(xs[c::3]) for c in range(3)]),
            'COLOR_0': part(white, componentType=5121, normalized=True, count=count, type='VEC4')},
            'indices': part(order, componentType=5125, count=count // n * (n - 1) * 2, type='SCALAR')}]})
        doc['nodes'].append({'name': 'hair_%d' % i, 'mesh': i})
    doc['buffers'] = [{'byteLength': len(body)}]
    head = json.dumps(doc, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    return struct.pack('<4sIIII', b'glTF', 2, 28 + len(head) + len(body), len(head), 0x4E4F534A) + head + struct.pack('<II', len(body), 0x004E4942) + bytes(body)

def cut(files, name):
    n = next((v for w, v in POINTS.items() if '_%s_' % w in name), 11)
    n = min(n, SHORT) if re.search('_l0[12]_', name) else n
    found = [x for f in files for x in strands(f) if len(x[1]) >= 6]
    total = sum(len(xs) // 3 // k for k, xs in found)
    if not total:
        return None
    step, out = max(1.0, total / MOST), []
    for k, xs in found:
        many, piece, at = len(xs) // 3 // k, [], 0.0
        while at < many:
            piece.extend(even(xs, int(at) * k * 3, k, n) or ())
            at += step
        if piece:
            out.append((n, piece))
    return model(out) if out else None

def build(sixng, folder, want=None, tell=None):
    folder, there = Path(folder), Path(sixng) / PACKS
    folder.mkdir(parents=True, exist_ok=True)
    made, missing = [], []
    for name, grooms in sorted(links(sixng).items()):
        if want is not None and name not in want:
            continue
        files = [there / ('%x.glb' % g) for g in grooms]
        data = cut([f.read_bytes() for f in files], name) if all(f.is_file() for f in files) else None
        (made if data else missing).append(name)
        if data:
            new = folder / (name + '.new')
            new.write_bytes(data)
            new.replace(folder / (name + '.glb'))
        if tell:
            tell(name, bool(data))
    return {'made': made, 'missing': missing}

def wanted():
    return set(json.loads(MORE.read_text(encoding='utf-8'))['cuts']['names'])

def ready(folder):
    try:
        return (folder / LINKS).is_file() and next((folder / PACKS).glob('*.glb'), None) is not None
    except OSError:
        return False

def place(path):
    try:
        at = Path(str(path).strip().strip('"')).expanduser()
        if not at.is_absolute() or not at.is_dir():
            return None
        return next((x for x in (at, *at.parents, *sorted(at.iterdir())) if ready(x)), None)
    except (OSError, ValueError, RuntimeError):
        return None

def look(home=None):
    found = []
    for top in (Path(home or Path.home()) / x for x in ('Downloads', 'Desktop', 'Documents', '')):
        try:
            near = [x for x in top.iterdir() if 'sixng' in x.name.lower() and x.is_dir()]
        except OSError:
            continue
        found += [y for y in map(place, near) if y]
    return max(found, key=lambda x: (x / LINKS).stat().st_mtime, default=None)

def status(folder, home=None):
    with LOCK:
        out = dict(JOB)
    want = wanted()
    out.update(have=len(want & set(listing(folder))), want=len(want))
    if out['state'] != 'running':
        out['found'] = str(look(home) or '')
    return out

def start(path, folder):
    sixng = place(path)
    with LOCK:
        if JOB['state'] != 'running':
            JOB.update(state='running' if sixng else 'error', done=0, total=0, made=0, error='' if sixng else 'no_hair')
            if sixng:
                threading.Thread(target=run, args=(sixng, folder), name='own-hair', daemon=True).start()

def run(sixng, folder):
    def tell(name, made):
        with LOCK:
            JOB['done'] += 1
            JOB['made'] += made
    try:
        want = wanted()
        with LOCK:
            JOB['total'] = len(want & set(links(sixng)))
        r = build(sixng, folder, want, tell)
        end = {'state': 'done' if r['made'] else 'error', 'error': '' if r['made'] else 'no_hair'}
    except OSError as e:
        end = {'state': 'error', 'error': 'disk_full' if e.errno == errno.ENOSPC else 'failed'}
    except Exception:
        end = {'state': 'error', 'error': 'failed'}
    with LOCK:
        JOB.update(end)

if __name__ == '__main__':
    r = build(sys.argv[1], sys.argv[2], wanted())
    print(len(r['made']), 'haircuts made,', len(r['missing']), 'without strands', r['missing'][:10])
