# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import hashlib
import json
import os
import re
from pathlib import Path

import charlooks as L
import featurelib as fl
import npckitkinds

MAX = 64
KEPT = 'added-looks.json'
MAX_ITEMS = 200
MAX_LINES = 32
MAX_TEXT = 4 * 1024 * 1024
MAX_NAME = 80
HEX8 = re.compile(r'[0-9a-f]{8}')
MODEL_HASH = re.compile(r'0x[0-9a-fA-F]{1,16}')
MODEL_NAME = re.compile(r'[a-z][a-z0-9_]{2,63}')
ROLE_GROUP = {'head': 'face', 'eyes': 'face', 'eyecaps': 'face', 'teeth': 'face', 'brows': 'face', 'lashes': 'face',
              'overlay': 'face', 'complexion': 'face', 'decal': 'face',
              'hair': 'hair', 'haircolour': 'hair',
              'hands': 'body', 'feet': 'body', 'build': 'body', 'shape': 'body', 'tattoo': 'body', 'skinset': 'body',
              'piece': 'outfit'}
SKIN_NOT_WRITTEN = frozenset({'overlay', 'decal'})
NAMED = {'tattoo': 'tattoo', 'skin': 'skin', 'mark': 'mark', 'cloth': 'cloth'}

def _hex8(v):
    t = str(v or '').strip().lower()
    if t.startswith('0x'):
        t = t[2:]
    return t if HEX8.fullmatch(t) else None

def _kit(v):
    h = _hex8(v)
    return h if h and h != '00000000' else None

def _clean_name(name, default='Imported character'):
    if isinstance(name, str):
        n = ''.join(c for c in name if c.isprintable()).strip()[:MAX_NAME]
        if n:
            return n
    return default

def _model(v):
    t = str(v or '').strip()
    if t[:2] == '0X':
        t = '0x' + t[2:]
    if MODEL_HASH.fullmatch(t):
        return t if int(t, 16) else None
    lo = t.lower()
    return lo if MODEL_NAME.fullmatch(lo) else None

def _parse_json(text):
    try:
        doc = json.loads(text or '{}')
    except ValueError:
        return None
    except RecursionError:
        return None
    if not isinstance(doc, dict) or not isinstance(doc.get('items'), list):
        return None
    items, seen = [], set()
    for it in doc['items']:
        if len(items) >= MAX_ITEMS:
            break
        if not isinstance(it, dict):
            continue
        kit = _kit(it.get('item') or it.get('kit'))
        if not kit or kit in seen:
            continue
        seen.add(kit)
        items.append([kit, _hex8(it.get('var') or it.get('state')) or L.BASE])
    for key in ('hair_color_primary', 'hair_color_secondary', 'hair_colour_primary', 'hair_colour_secondary'):
        kit = _kit(doc.get(key))
        if kit and kit not in seen:
            seen.add(kit)
            items.append([kit, L.BASE])
    if not items:
        return None
    return {'name': _clean_name(doc.get('name'), ''), 'model': str(doc.get('model_hash64') or doc.get('model') or '')[:64],
            'look': None, 'items': items}

def _parse_lines(text):
    out = []
    for line in text.splitlines():
        if len(out) >= MAX_LINES:
            break
        line = line.strip()
        if 'npc.' not in line or '|' not in line:
            continue
        left, _, right = line.partition('|')
        model = _model(left.split('=', 1)[1]) if '=' in left else None
        if not model:
            continue
        mk = re.search(r'look\s*:\s*(\d+)', right)
        look = int(mk.group(1)) if mk and len(mk.group(1)) <= 6 else None
        _, _, rest = right.partition(',')
        items, seen = [], set()
        for tok in rest.split(','):
            if len(items) >= MAX_ITEMS:
                break
            tok = tok.strip().lstrip('=').strip()
            kit, _, cat = tok.partition(':')
            kit, cat = kit.strip().lower(), cat.strip().lower()
            if _kit(kit) and HEX8.fullmatch(cat) and kit not in seen:
                seen.add(kit)
                items.append([kit, L.BASE])
        if items:
            out.append({'name': '', 'model': model, 'look': look, 'items': items})
    return out

def parse(text):
    if not isinstance(text, str) or len(text) > MAX_TEXT:
        raise fl.FeatureError('bad_request')
    t = text.strip()
    entries = _parse_lines(t) if (t[:1] != '{' and 'npc.' in t and '|' in t) else ([_parse_json(t)] if t[:1] == '{' else [])
    entries = [e for e in entries if e]
    if not entries:
        raise fl.FeatureError('bad_request')
    return entries

def _role(who, kit):
    r = L._role(who, kit)
    if r:
        return r
    try:
        import charlookshash as AH
        k = AH.known(who, kit)
    except Exception:
        k = None
    if k:
        for part in k.get('parts') or []:
            if part in ROLE_GROUP:
                return part
        if k.get('what') in ROLE_GROUP:
            return k['what']
    return None

def group_of(who, kit):
    if who not in L.WHO:
        raise fl.FeatureError('bad_request')
    kit = (kit or '').strip().lower()
    if not HEX8.fullmatch(kit):
        return None
    g = L.group_of(who, kit)
    if g:
        return g
    r = _role(who, kit)
    return ROLE_GROUP.get(r)

def classify(who, items):
    if who not in L.WHO:
        raise fl.FeatureError('bad_request')
    groups = {g: [] for g in L.GROUPS}
    unknown, outfit, skin, tattoo = [], [], [], []
    for kit, state in items:
        if _role(who, kit) in SKIN_NOT_WRITTEN and (kit in L.C.OWN[who] or not L.group_of(who, kit)):
            skin.append([kit, state])
            continue
        g = group_of(who, kit)
        if g == 'outfit':
            outfit.append([kit, state])
        elif g and L.group_of(who, kit):
            groups[g].append([kit, state])
        elif g and _role(who, kit) == 'tattoo':
            tattoo.append([kit, state])
        else:
            unknown.append(kit)
    return groups, unknown, outfit, skin, tattoo

def _default_name(entry):
    m = entry.get('model') or ''
    if m.startswith('0x'):
        return 'Imported character'
    if entry.get('look') is not None:
        return '%s look %d' % (m, entry['look'])
    return m or 'Imported character'

def build_entry(who, entry, name=None):
    if who not in L.WHO:
        raise fl.FeatureError('bad_request')
    groups, unknown, outfit, skin, tattoo = classify(who, entry['items'])
    if not any(groups[g] for g in L.GROUPS):
        raise fl.FeatureError('no_kits')
    dropped = ([{'kit': k, 'reason': NAMED.get(npckitkinds.kind(k), 'unknown')} for k in unknown]
               + [{'kit': k, 'reason': 'outfit'} for k, _ in outfit]
               + [{'kit': k, 'reason': 'skin'} for k, _ in skin]
               + [{'kit': k, 'reason': 'tattoo'} for k, _ in tattoo])
    disp = _clean_name(name, '') if isinstance(name, str) and name.strip() else (entry.get('name') or _default_name(entry))
    canon = '%s|%s|%s' % (who, entry.get('model') or '', ','.join('%s:%s' % (k, s) for g in L.GROUPS for k, s in groups[g]))
    pid = 'import_' + hashlib.sha1(canon.encode()).hexdigest()[:10]
    p = {'id': pid, 'who': who, 'name': disp, 'model': entry.get('model') or '', 'about': '',
         'src': 'import', 'imported': True, 'gen': True, 'outfits': 0,
         'kind': 'cast' if groups['body'] else 'people',
         'face': groups['face'], 'hair': groups['hair'], 'body': groups['body'], 'outfit': []}
    cloth = {k for k, _ in outfit} | set(unknown)
    p['npcOutfit'] = [[k, s] for k, s in entry['items'] if k in cloth]
    p['worn'] = L.worn_of(p)
    p['faceOnly'] = L.face_only(p)
    return p, dropped

def build(who, text, name=None):
    return build_entry(who, parse(text)[0], name)

def store_key(who, pid):
    return '%s:%s' % (who, pid)

def add(store, who, text, name=None):
    if who not in L.WHO:
        raise fl.FeatureError('bad_request')
    entries = parse(text)
    built, err = [], None
    for e in entries:
        try:
            p, dropped = build_entry(who, e, name if len(entries) == 1 else None)
        except fl.FeatureError as ex:
            err = ex
            continue
        built.append((p, dropped))
    if not built:
        raise err or fl.FeatureError('no_kits')
    keys = {store_key(who, p['id']) for p, _ in built}
    if len(set(store) | keys) > MAX:
        raise fl.FeatureError('too_many', str(MAX))
    out = []
    for p, dropped in built:
        key = store_key(who, p['id'])
        store[key] = p
        out.append({'key': key, 'preset': p, 'dropped': dropped})
    return out

def _hex64(v):
    t = str(v or '').strip().lower()
    if t.startswith('0x'):
        t = t[2:]
    return int(t, 16) if re.fullmatch(r'[0-9a-f]{1,16}', t) else None

def _fmix64(k):
    k ^= k >> 33
    k = (k * 0xff51afd7ed558ccd) & 0xffffffffffffffff
    k ^= k >> 33
    k = (k * 0xc4ceb9fe1a85ec53) & 0xffffffffffffffff
    k ^= k >> 33
    return k

def murmur3_64(name):
    data = name.encode('utf-8') if isinstance(name, str) else bytes(name)
    h1 = h2 = 0
    c1, c2 = 0x87c37b91114253d5, 0x4cf5ad432745937f
    M = 0xffffffffffffffff
    nblocks = len(data) // 16
    for i in range(nblocks):
        k1 = int.from_bytes(data[i * 16:i * 16 + 8], 'little')
        k2 = int.from_bytes(data[i * 16 + 8:i * 16 + 16], 'little')
        k1 = (k1 * c1) & M
        k1 = ((k1 << 31) | (k1 >> 33)) & M
        k1 = (k1 * c2) & M
        h1 ^= k1
        h1 = ((h1 << 27) | (h1 >> 37)) & M
        h1 = ((h1 + h2) * 5 + 0x52dce729) & M
        k2 = (k2 * c2) & M
        k2 = ((k2 << 33) | (k2 >> 31)) & M
        k2 = (k2 * c1) & M
        h2 ^= k2
        h2 = ((h2 << 31) | (h2 >> 33)) & M
        h2 = ((h2 + h1) * 5 + 0x38495ab5) & M
    tail = data[nblocks * 16:]
    k1 = k2 = 0
    for j, ch in enumerate(tail):
        if j < 8:
            k1 |= ch << (8 * j)
        else:
            k2 |= ch << (8 * (j - 8))
    if tail:
        k1 = (k1 * c1) & M
        k1 = ((k1 << 31) | (k1 >> 33)) & M
        k1 = (k1 * c2) & M
        h1 ^= k1
        if len(tail) > 8:
            k2 = (k2 * c2) & M
            k2 = ((k2 << 33) | (k2 >> 31)) & M
            k2 = (k2 * c1) & M
            h2 ^= k2
    h1 ^= len(data)
    h2 ^= len(data)
    h1 = (h1 + h2) & M
    h2 = (h2 + h1) & M
    h1 = _fmix64(h1)
    h2 = _fmix64(h2)
    h1 = (h1 + h2) & M
    return h1

_MODEL = None

def _model_table():
    global _MODEL
    if _MODEL is None:
        names = {'player_lucia', 'player_jason', 'player_story000_00', 'player_story000_01'}
        try:
            import charlooksnpc as NPC
            names.update(r[1] for r in NPC.LOOKS if len(r) > 1 and isinstance(r[1], str) and r[1])
        except Exception:
            pass
        for (_w, _p), q in L.PRESETS.items():
            m = q.get('model')
            if isinstance(m, str) and not m.startswith('0x'):
                names.add(m)
        _MODEL = {murmur3_64(n): n for n in names}
    return _MODEL

def resolve_model(hash64):
    h = _hex64(hash64)
    return _model_table().get(h) if h is not None else None

def source(p):
    return {'who': p['who'], 'model': p['model'], 'name': p['name'],
            'items': [list(x) for g in L.GROUPS for x in p[g]] + [list(x) for x in p.get('npcOutfit') or []]}

class Kept:

    def __init__(self, folder):
        self.path = Path(folder) / KEPT

    def load(self):
        try:
            if self.path.stat().st_size > MAX_TEXT:
                return {}
            doc = json.loads(self.path.read_text('utf-8'))
        except (OSError, ValueError, RecursionError):
            return {}
        out = {}
        for e in (doc.get('looks') if isinstance(doc, dict) and isinstance(doc.get('looks'), list) else [])[:MAX]:
            try:
                items = [[k, _hex8(st) or L.BASE] for k, st in ((_kit(x[0]), x[1]) for x in e['items'][:MAX_ITEMS]) if k]
                p, _ = build_entry(e['who'], {'model': _model(e.get('model')) or '', 'items': items}, _clean_name(e.get('name')))
            except (fl.FeatureError, KeyError, TypeError, IndexError, AttributeError):
                continue
            out[store_key(p['who'], p['id'])] = p
        return out

    def save(self, store):
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_name(self.path.name + '.tmp')
            tmp.write_text(json.dumps({'format': 'save-garage-added-looks', 'version': 1,
                                       'looks': [source(p) for p in store.values()]}, ensure_ascii=False), 'utf-8')
            os.replace(tmp, self.path)
            return True
        except OSError:
            return False

def library():
    import npclibrary
    out = {}
    for pid, name, aka, model, text in npclibrary.LOOKS:
        items = [[k, st or L.BASE] for k, _, st in (x.partition('.') for x in text.split())]
        p, _ = build_entry('lucia', {'model': model, 'items': items}, name)
        out[('lucia', pid)] = {**p, 'id': pid, 'src': 'library', 'imported': False, 'library': True, 'aka': aka,
                               'faceOnly': False}
    return out
