# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json
import re

import charlooks as L
import equip
import featurelib as fl
import garmentdrops
import npcpiecedata
import player as P

FEATURE = 'npcwear'
WHO = L.WHO
WORN = L.WORN
BASE = '44e21c90'
HEX8 = re.compile(r'[0-9a-f]{8}')

_CURATED = {
    'c3eec7e4': {'who': 'jason', 'label': 'Chrome Hearts pants'},
    '10591fb9': {'who': 'lucia', 'label': 'Roxy Gold chain'},
    'd59862c3': {'who': 'lucia', 'label': 'Bae-Luxe chain'},
    'f3b237ff': {'who': 'jason', 'label': 'Kodak’s bracelet'},
    '9a02f875': {'who': 'jason', 'label': 'S4S chain'},
    '9f6df893': {'who': 'jason', 'label': 'Boobie Ike’s chain'},
    '63bdda43': {'who': 'jason', 'label': 'Gold chain'},
    'feaf853e': {'who': 'lucia', 'label': 'Sexyy Red’s chain'},
    'a1f5ca2e': {'who': 'lucia', 'label': 'Roxy Silver chain'},
    'cb5ba5db': {'who': 'lucia', 'label': 'Lucia’s pendant chain'},
    '4d64dcd4': {'who': 'lucia', 'label': 'Police officer badge'},
}

import npcweardata as _nwd
import npcwearcache as _nwc
import policeweardata as _pwd
NW_CACHE = {k: v.encode() for k, v in _nwc.cache().items()}
PIECES = {**_pwd.PIECES, **{h: {'who': d['who'], 'label': d['label']} for h, d in _nwd.WEAR_PIECES.items()}, **_CURATED}

def _entry(k):
    return L.ALL_CACHE.get(k) or NW_CACHE.get(k) or (L.CUSTOM_CACHE.get(k) if k in _pwd.PIECES else None)

assert all(_entry(k) for k in PIECES), 'every npcwear PIECE must have a render-cache entry'

def _slotkey(h):
    e = npcpiecedata.PIECES.get(h)
    return e[0] if e else h

def _kid(e):
    try:
        return L._kitid(e)
    except fl.FeatureError:
        return None

def _active(st):
    return (st['kits'] and st['kits'][1] is not None and st['cache'] and len(st['cache'][1]) >= L.CACHE_N
            and len(st['ptr']) == 2 and all(v == '%08x' % WORN for _, v in st['ptr'].values()))

def _free_slots(st):
    try:
        cache = st['cache'][1]
    except (TypeError, KeyError, IndexError):
        return None
    hi = min(L.CACHE_A + L.CACHE_B, len(cache))
    return sum(1 for i in range(L.CACHE_A, hi) if cache[i] == L.EMPTY_ENTRY)

def read(b):
    out = {}
    try:
        t = fl.Save(b).text(L.LOOKS)
    except Exception:
        t = None
    for who in WHO:
        on, worn, free = False, [], None
        if t is not None:
            try:
                st = L.worn_state(t, who)
            except fl.FeatureError:
                st = None
            if st and _active(st):
                on, worn, free = True, [k for k, _ in st['kits'][1]], _free_slots(st)
        out[who] = {'on': on, 'worn': worn, 'free': free, 'cap': L.CACHE_B,
                    'offer': [{'hash': h, 'label': d['label']} for h, d in PIECES.items() if d['who'] == who]}
    return out

def _place_cache(cache, entries):
    out = list(cache)
    present = {_kid(e) for e in out}
    for e in entries:
        k = _kid(e)
        if k is None:
            raise fl.FeatureError('looks_layout', 'cache')
        if k in present:
            continue
        hole = next((i for i in range(L.CACHE_A, L.CACHE_A + L.CACHE_B) if out[i] == L.EMPTY_ENTRY), None)
        if hole is None:
            raise fl.FeatureError('no_cache_room')
        assert out[hole] == L.EMPTY_ENTRY
        out[hole] = e
        present.add(k)
    return out

def _norm(edit):
    if not isinstance(edit, dict):
        raise fl.FeatureError('bad_request')
    if edit.get('experimental') is not True:
        raise fl.FeatureError('experimental_off')
    if set(edit) - ({'experimental'} | set(WHO)):
        raise fl.FeatureError('bad_request')
    want = {}
    for who in WHO:
        c = edit.get(who)
        if c is None:
            continue
        if not isinstance(c, dict) or set(c) - {'kits'} or not isinstance(c.get('kits'), list) or not c['kits']:
            raise fl.FeatureError('bad_request', who)
        norm = []
        for it in c['kits']:
            if not (isinstance(it, list) and len(it) == 2 and all(isinstance(x, str) for x in it)):
                raise fl.FeatureError('bad_request', who)
            h, s = it[0].lower(), it[1].lower()
            if not HEX8.fullmatch(h) or not HEX8.fullmatch(s):
                raise fl.FeatureError('bad_request', who)
            norm.append([h, s])
        want[who] = norm
    if not want:
        raise fl.FeatureError('bad_request')
    return want

def plan(t, who, want):
    try:
        st = L.worn_state(t, who)
    except fl.FeatureError as e:
        raise fl.FeatureError('looks_layout', '%08x' % WORN) from e
    if st['kits'] is None or st['kits'][1] is None or not st['cache'] or len(st['cache'][1]) < L.CACHE_N:
        raise fl.FeatureError('looks_layout', '%08x' % WORN)
    if not _active(st):
        raise fl.FeatureError('no_active_outfit', who)
    old_kits = st['kits'][1]
    old_cache = st['cache'][1]
    now = {k for k, _ in old_kits}
    put, seen = [], set()
    for k, s in want:
        d = PIECES.get(k)
        if not d:
            raise fl.FeatureError('not_allowed', k)
        if d['who'] != who:
            raise fl.FeatureError('not_compatible', k)
        if _entry(k) is None:
            raise fl.FeatureError('looks_layout', 'cache')
        h = int(k, 16)
        if h in equip.HIDES.get(who, {}):
            raise fl.FeatureError('hides_outfit', k)
        if h in garmentdrops.DROPPED:
            raise fl.FeatureError('garment_dropped', k)
        if int(s, 16) not in equip.STATES:
            raise fl.FeatureError('bad_state', k)
        sk = _slotkey(k)
        if sk in seen:
            raise fl.FeatureError('slot_clash', k)
        seen.add(sk)
        put.append((k, s))
    new_kits = old_kits + [(k, s) for k, s in put if k not in now]
    new_cache = _place_cache(old_cache, [_entry(k) for k, _ in put])
    return st['kits'][0], old_kits, new_kits, st['cache'][0], old_cache, new_cache, put

def apply(b, edit):
    want = _norm(edit)
    s = fl.Save(b)
    try:
        t = s.text(L.LOOKS)
    except Exception as e:
        raise fl.FeatureError('looks_layout', 'section') from e
    plans = {who: plan(t, who, kits) for who, kits in want.items()}
    cuts, done = [], {}
    for who, (kspan, old, new, cspan, oldc, newc, put) in plans.items():
        if new != old or newc != oldc:
            cuts.append((kspan[0], kspan[1], L._text(new)))
            cuts.append((cspan[0], cspan[1], b'[' + b','.join(newc) + b']'))
            done[who] = (old, new, oldc, newc, put)
    if not done:
        return b, []
    for x, y, nb in sorted(cuts, key=lambda c: -c[0]):
        t = t[:x] + nb + t[y:]
    try:
        json.loads(t)
    except ValueError as e:
        raise fl.FeatureError('verify_failed') from e
    for who, (old, new, oldc, newc, put) in done.items():
        st = L.worn_state(t, who)
        if st['kits'] is None or st['kits'][1] != new or st['cache'] is None or st['cache'][1] != newc:
            raise fl.FeatureError('verify_failed')
        if not _active(st):
            raise fl.FeatureError('verify_failed')
        if {k for k, _ in old if k in L.WORN_KITS} != {k for k, _ in new if k in L.WORN_KITS}:
            raise fl.FeatureError('verify_failed')
        for e in oldc:
            if e != L.EMPTY_ENTRY and e not in newc:
                raise fl.FeatureError('verify_failed')
    s.set_text(L.LOOKS, t)
    out = s.build()
    s0, s2 = fl.Save(b), fl.Save(out)
    ei = s0.index(L.LOOKS)
    if len(s0.secs) != len(s2.secs) or any(x != y for i, (x, y) in enumerate(zip(s0.secs, s2.secs)) if i != ei):
        raise fl.FeatureError('verify_failed')
    again = fl.Save(out).text(L.LOOKS)
    for who, kits in want.items():
        p = plan(again, who, kits)
        if p[2] != p[1] or p[5] != p[4]:
            raise fl.FeatureError('verify_failed')
    log = []
    for who, (old, new, oldc, newc, put) in done.items():
        log.append({'what': FEATURE, 'feature': FEATURE, 'step': 'wear', 'character': who, 'experimental': True,
                    'label': 'NPC garment worn now with its drawing data (%s): %d added. Experimental, not tested on a '
                             'console yet - it may not show in game.' % (P.NAME[who], len(put)),
                    'pieces': [k for k, _ in put], 'from': len(old), 'to': len(new)})
    return out, log
