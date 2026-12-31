# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json
import os
import re
import secrets
import threading
import time
from pathlib import Path

import featurelib as fl
import garage
import garagemods as gm
import garagepaint as gpaint
import garageplatedesigns as gpd

FORMAT, VERSION = 'save-garage-build-presets', 1
FILE_NAME = 'buildpresets.json'
MAX_PRESETS = 100
MAX_NAME = 40
MAX_CARS = garage.MAX_VEHICLES
MAX_FILE = 1 << 20
PAINT = 'paint'
KINDS = ('colour', 'tint', 'wheels', 'part')
TINT_SLOTS = frozenset({'light_tint_front', 'light_tint_rear'})
WHEEL_SLOTS = frozenset({'rims', 'wheel_rim_size', 'tyres_sidewall_sticker'})
COLOUR_SLOTS = frozenset(s for s in gm.LABELS if s.startswith('respray_'))
NEVER = frozenset(garage.TRACKER_WORDS) | frozenset(garage.TRACKER_ITEMS) | garage.OMITTED_PARTS
ID = re.compile(r'bp-[0-9a-f]{12}')
HEX8 = re.compile(r'[0-9a-f]{8}')
CTRL = re.compile(r'[\x00-\x1f\x7f<>]')
NOTE = ('Experimental, not tested on a PS5: a preset is written through the Mod shop (parts) and the Paint Type '
        '(paint finish), car by car, and applying it to many cars at once has not been tried on a PS5. Back up your '
        'save first.')

def kind(slot):
    if slot == PAINT or slot in COLOUR_SLOTS:
        return 'colour'
    if slot in TINT_SLOTS:
        return 'tint'
    if slot in WHEEL_SLOTS:
        return 'wheels'
    return 'part'

def _label(slot):
    return 'Paint finish' if slot == PAINT else gm.LABELS.get(slot, slot)

def _name(slot, w):
    if slot == PAINT:
        f = gpaint.FINISHES.get(w)
        return f['name'] if f else None
    if slot == 'plate_front_rear' and w in gpd.WORD:
        return gpd.BY_DESIGN[gpd.WORD[w][0]][2]
    return gm.NAME.get(w)

def _item(slot, w, **kw):
    return dict({'kind': kind(slot), 'slot': slot, 'label': _label(slot), 'part': fl.hexid(w), 'name': _name(slot, w)}, **kw)

def _hex(x, code='bad_request'):
    if isinstance(x, str) and HEX8.fullmatch(x.lower()):
        return int(x, 16)
    raise fl.FeatureError(code)

def check(p):
    if not isinstance(p, dict) or set(p) - {'id', 'name', 'at', 'model', 'label', 'finish', 'parts'}:
        raise fl.FeatureError('bad_preset')
    pid, name, at, label = p.get('id'), p.get('name'), p.get('at', 0), p.get('label', '')
    if not isinstance(pid, str) or not ID.fullmatch(pid) or not isinstance(name, str) or not name.strip() or \
            len(name) > MAX_NAME or CTRL.search(name) or not isinstance(label, str) or len(label) > 80 or \
            CTRL.search(label) or isinstance(at, bool) or not isinstance(at, int) or at < 0:
        raise fl.FeatureError('bad_preset')
    model = _hex(p.get('model'), 'bad_preset')
    finish = p.get('finish')
    if finish is not None:
        finish = _hex(finish, 'bad_preset')
        if finish not in gpaint.FINISHES:
            raise fl.FeatureError('bad_preset')
    parts = p.get('parts', {})
    if not isinstance(parts, dict) or len(parts) > len(gm.SLOTS):
        raise fl.FeatureError('bad_preset')
    clean = {}
    for slot, _lab in gm.SLOTS:
        if slot not in parts:
            continue
        w = _hex(parts[slot], 'bad_preset')
        if w in (0, 0xffffffff) or w in NEVER or gm.ITEM.get(w, 0) in NEVER:
            raise fl.FeatureError('bad_preset')
        clean[slot] = fl.hexid(w)
    if set(parts) - set(clean) or (finish is None and not clean):
        raise fl.FeatureError('bad_preset')
    return {'id': pid, 'name': name.strip(), 'at': at, 'model': fl.hexid(model), 'label': label,
            'finish': fl.hexid(finish) if finish is not None else None, 'parts': clean}

def _items(p):
    out = [(PAINT, int(p['finish'], 16))] if p['finish'] else []
    return out + [(slot, int(w, 16)) for slot, w in p['parts'].items()]

def _vehicles(view_or_bytes):
    if isinstance(view_or_bytes, (bytes, bytearray)):
        return garage.read(bytes(view_or_bytes))['vehicles']
    return view_or_bytes['vehicles']

def _car(vehicles, key):
    k = fl.hexid(_hex(key, 'stale_item'))
    hits = [v for v in vehicles if v.get('key') == k]
    if not hits:
        raise fl.FeatureError('stale_item')
    if len(hits) > 1:
        raise fl.FeatureError('record_shared')
    return hits[0]

def take(b, key, name, pending=None):
    if not isinstance(name, str) or not name.strip() or len(name.strip()) > MAX_NAME or CTRL.search(name):
        raise fl.FeatureError('bad_request')
    v = _car(_vehicles(b), key)
    pf = v.get('paintFinish') or {}
    if not v.get('modEdit') and not pf.get('edit'):
        raise fl.FeatureError('preset_read_only')
    mh = int(v['model'], 16)
    own = gm.slots(mh)
    parts, left = {}, []
    if v.get('modEdit'):
        for slot, x in ((v.get('mods') or {}).get('slots') or {}).items():
            if x.get('part') is None or slot not in own:
                continue
            w = int(x['part'], 16)
            why = 'locked' if x.get('locked') else 'other_model' if x.get('other') else \
                None if w in own[slot]['options'] and w not in NEVER else 'not_offered'
            if why:
                left.append(_item(slot, w, why=why))
            else:
                parts[slot] = w
    finish = int(pf['item'], 16) if pf.get('edit') and pf.get('item') else None
    if pending is not None:
        if not isinstance(pending, dict) or set(pending) - {'set', 'finish'}:
            raise fl.FeatureError('bad_request')
        pset = pending.get('set') or {}
        if not isinstance(pset, dict):
            raise fl.FeatureError('bad_request')
        for slot, part in pset.items():
            if slot not in gm.LABELS:
                raise fl.FeatureError('bad_request')
            if not v.get('modEdit') or slot not in own:
                continue
            if part is None:
                parts.pop(slot, None)
                continue
            w = _hex(part)
            if w in own[slot]['options'] and w not in NEVER:
                parts[slot] = w
            else:
                parts.pop(slot, None)
                left.append(_item(slot, w, why='not_offered'))
        if pending.get('finish') is not None and pf.get('edit'):
            w = _hex(pending['finish'])
            if w in gpaint.FINISHES:
                finish = w
    if finish is None and not parts:
        raise fl.FeatureError('preset_empty')
    p = check({'id': 'bp-' + secrets.token_hex(6), 'name': name.strip(), 'at': int(time.time()), 'model': v['model'],
               'label': str(v.get('label') or '')[:80], 'finish': fl.hexid(finish) if finish is not None else None,
               'parts': {slot: fl.hexid(w) for slot, w in parts.items()}})
    return {'preset': p, 'left': left}

def _fit(mh, slot, w):
    sl = gm.slots(mh)
    if slot not in sl:
        return None, 'no_slot'
    opts = sl[slot]['options']
    if w in opts:
        return w, 'same'
    if slot == 'plate_front_rear' and w in gpd.WORD:
        d = gpd.BY_DESIGN[gpd.WORD[w][0]]
        for x in (d[3], d[4]):
            if x in opts:
                return x, 'matched'
    if slot in gm.SHARED and gm.NAME.get(w):
        for x in opts:
            if gm.NAME.get(x) == gm.NAME[w]:
                return x, 'matched'
    return None, 'not_offered'

def _kinds(kinds):
    if kinds is None:
        return frozenset(KINDS)
    if not isinstance(kinds, (list, tuple)) or not kinds or any(k not in KINDS for k in kinds):
        raise fl.FeatureError('bad_request')
    return frozenset(kinds)

def _plan_car(v, key, p, kinds):
    items = [(slot, w) for slot, w in _items(p) if kind(slot) in kinds]
    out = {'key': key, 'label': v.get('label') if v else None, 'model': v.get('model') if v else None, 'why': None,
           'applied': [], 'already': [], 'skipped': [], 'set': {}, 'finish': None, 'fit': {}, 'fitFinish': None}
    if v is None:
        out['why'] = 'stale_item'
        out['skipped'] = [_item(slot, w, why='stale_item') for slot, w in items]
        return out
    mh = int(v['model'], 16) if v.get('model') else None
    mods = v.get('mods') or {}
    pf = v.get('paintFinish') or {}
    for slot, w in items:
        if slot == PAINT:
            if not pf.get('edit'):
                out['skipped'].append(_item(slot, w, why=pf.get('why') or 'layout'))
            elif pf.get('item') == fl.hexid(w):
                out['already'].append(_item(slot, w))
                out['fitFinish'] = fl.hexid(w)
            else:
                out['applied'].append(_item(slot, w, **({'from': pf['item']} if pf.get('item') else {})))
                out['finish'] = out['fitFinish'] = fl.hexid(w)
            continue
        if not v.get('modEdit') or mh is None:
            out['skipped'].append(_item(slot, w, why=v.get('modWhy') or 'layout'))
            continue
        word, how = _fit(mh, slot, w)
        if word is None:
            out['skipped'].append(_item(slot, w, why=how))
            continue
        cur = (mods.get('slots') or {}).get(slot)
        if cur is None:
            out['skipped'].append(_item(slot, w, why='no_slot'))
            continue
        if cur.get('locked'):
            out['skipped'].append(_item(slot, w, why='locked'))
            continue
        extra = {'as': fl.hexid(word), 'asName': _name(slot, word)} if how == 'matched' else {}
        out['fit'][slot] = fl.hexid(word)
        if cur.get('part') == fl.hexid(word):
            out['already'].append(_item(slot, w, **extra))
        else:
            out['applied'].append(_item(slot, w, **extra, **({'from': cur['part']} if cur.get('part') else {})))
            out['set'][slot] = fl.hexid(word)
    if not v.get('modEdit') and not pf.get('edit'):
        out['why'] = v.get('modWhy') or pf.get('why') or 'layout'
    return out

def _edit(cars):
    mods = [{'key': c['key'], 'set': dict(c['set'])} for c in cars if c['set']]
    fins = [{'key': c['key'], 'finish': c['finish']} for c in cars if c['finish']]
    if not mods and not fins:
        return None
    return dict({'experimental': True}, **({'mods': mods} if mods else {}), **({'finishes': fins} if fins else {}))

def _refuse(c, code):
    for x in c['applied']:
        c['skipped'].append(dict(x, why='refused', detail=code))
    for slot in c['set']:
        c['fit'].pop(slot, None)
    if c['finish']:
        c['fitFinish'] = None
    c['applied'], c['set'], c['finish'] = [], {}, None

def _trial(b, cars):
    edit = _edit(cars)
    if edit is None:
        return
    try:
        garage.apply(b, edit)
        return
    except fl.FeatureError as e:
        whole = str(e)
    doing = [c for c in cars if c['set'] or c['finish']]
    bad = 0
    for c in doing:
        try:
            garage.apply(b, _edit([c]))
        except fl.FeatureError as e:
            _refuse(c, str(e))
            bad += 1
    if not bad:
        for c in doing:
            _refuse(c, whole)
    elif _edit(cars) is not None:
        try:
            garage.apply(b, _edit(cars))
        except fl.FeatureError as e:
            for c in [c for c in cars if c['set'] or c['finish']]:
                _refuse(c, str(e))

def _keys(keys):
    if not isinstance(keys, list) or not 1 <= len(keys) <= MAX_CARS:
        raise fl.FeatureError('bad_request')
    out = [fl.hexid(_hex(k.lower() if isinstance(k, str) else k)) for k in keys]
    if len(set(out)) != len(out):
        raise fl.FeatureError('bad_request')
    return out

def plan(b, preset, keys, kinds=None, trial=True):
    p = check(preset)
    kinds = _kinds(kinds)
    keys = _keys(keys)
    vehicles = garage.read(b)['vehicles']
    by_key = {}
    for v in vehicles:
        if v.get('key'):
            by_key.setdefault(v['key'], []).append(v)
    cars = []
    for k in keys:
        hits = by_key.get(k) or []
        c = _plan_car(hits[0] if len(hits) == 1 else None, k, p, kinds)
        if len(hits) > 1:
            c['why'] = 'record_shared'
            for x in c['skipped']:
                x['why'] = 'record_shared'
        cars.append(c)
    if trial:
        _trial(b, cars)
    return {'experimental': True, 'tested': False, 'note': NOTE, 'preset': p['id'], 'kinds': [k for k in KINDS if k in kinds],
            'cars': cars, 'edit': _edit(cars),
            'counts': {'cars': sum(1 for c in cars if c['set'] or c['finish']),
                       'applied': sum(len(c['applied']) for c in cars), 'already': sum(len(c['already']) for c in cars),
                       'skipped': sum(len(c['skipped']) for c in cars)}}

def apply(b, preset, keys, kinds=None):
    r = plan(b, preset, keys, kinds, trial=False)
    if r['edit'] is None:
        r['log'] = []
        return b, r
    out, log = garage.apply(b, r['edit'])
    r['log'] = log
    return out, r

_WRITE_LOCK = threading.Lock()

class Store:

    def __init__(self, folder):
        self.path = Path(folder) / FILE_NAME

    def all(self):
        try:
            if self.path.stat().st_size > MAX_FILE:
                return []
            d = json.loads(self.path.read_text('utf-8'))
        except (OSError, ValueError):
            return []
        if not isinstance(d, dict) or d.get('format') != FORMAT or not isinstance(d.get('presets'), list):
            return []
        out, ids = [], set()
        for x in d['presets']:
            try:
                p = check(x)
            except fl.FeatureError:
                continue
            if p['id'] not in ids:
                ids.add(p['id'])
                out.append(p)
        return out[:MAX_PRESETS]

    def get(self, pid):
        return next((p for p in self.all() if p['id'] == pid), None)

    def _write(self, presets):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_name(self.path.name + '.%d.tmp' % os.getpid())
        tmp.write_text(json.dumps({'format': FORMAT, 'version': VERSION, 'presets': presets}, ensure_ascii=False,
                                  indent=1), 'utf-8')
        os.replace(tmp, self.path)
        return presets

    def put(self, preset):
        p = check(preset)
        with _WRITE_LOCK:
            return self._write(([p] + [x for x in self.all() if x['id'] != p['id']])[:MAX_PRESETS])

    def rename(self, pid, name):
        if not isinstance(name, str) or not name.strip() or len(name.strip()) > MAX_NAME or CTRL.search(name):
            raise fl.FeatureError('bad_request')
        with _WRITE_LOCK:
            cur = self.all()
            if not any(p['id'] == pid for p in cur):
                raise fl.FeatureError('preset_gone')
            return self._write([dict(p, name=name.strip()) if p['id'] == pid else p for p in cur])

    def drop(self, pid):
        with _WRITE_LOCK:
            cur = self.all()
            return self._write([p for p in cur if p['id'] != pid]) if any(p['id'] == pid for p in cur) else cur
