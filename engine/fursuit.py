# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json
import re

import charlooks as L
import equip
import featurelib as fl
import fursuitdata
import money
import npcdress
import player as P

FEATURE = 'fursuit'
WHO = 'jason'
BASE = '44e21c90'
PALETTE = '1a5e6fbf'
LABEL = '3cb9fd4b'
ZONED = '86d1eaad'
HEADS = ('b6f2da7a', 'c69879c5', ZONED)
KIT = {'body': '6df7e091', 'head': HEADS[0], 'hands': 'ecd49679', 'feet': '37d14207', 'tail': '918a3c27'}
KITS = {**{p: (k,) for p, k in KIT.items()}, 'head': HEADS}
PARTS = ('head', 'hands', 'body', 'feet', 'tail')
STATE = {'feet': '1e2f0834'}
TINTS = {'body': 3, 'head': 3, 'hands': 3, 'feet': 3, 'tail': 2}
NOT_SHOWN = {'body': '408405aa', 'hands': '31e1a092', 'tail': '7fe398da'}
HEAD_STATES = ('44e21c90', '6d70155c', '773228e0', 'c7ed4a55', 'd9e5ee46', '56b0e7de', '4020babe', '910fdc9b', '04400361')
SUIT = frozenset(k for x in KITS.values() for k in x) | frozenset(NOT_SHOWN.values())
ENTRIES = fursuitdata.ENTRIES
COLOUR = re.compile(rb'"\$0x5ecf9331":\{"\$data":"0x([0-9a-f]{8})"\},"\$0xc4d75d79":(\d+),"\$0xf4fb3dec":(\d+),"\$0xab5d2a85":(\d+),')
assert set(ENTRIES) == SUIT - set(NOT_SHOWN.values()) and all(len(COLOUR.findall(e)) == 1 for e in ENTRIES.values())

def tints(part, kit):
    return 1 if part == 'head' and kit != ZONED else TINTS[part]

def stock(kit):
    return colour_of(ENTRIES[kit])

def colour_of(entry):
    m = COLOUR.findall(entry)
    return (m[0][0].decode(), tuple(int(x) for x in m[0][1:])) if len(m) == 1 else None

def _coloured(entry, colour):
    pal, rows = colour
    new = b'"$0x5ecf9331":{"$data":"0x%s"},"$0xc4d75d79":%d,"$0xf4fb3dec":%d,"$0xab5d2a85":%d,' % ((pal.encode(),) + tuple(rows))
    out, n = COLOUR.subn(lambda _m: new, entry)
    if n != 1:
        raise fl.FeatureError('looks_layout', 'cache')
    return out

def _on(st):
    return bool(st['kits'] and st['kits'][1] is not None and st['cache'] and len(st['cache'][1]) >= L.CACHE_N
                and len(st['ptr']) == 2 and all(v == '%08x' % L.WORN for _, v in st['ptr'].values()))

def _ids(cache):
    return [L._kitid(e) for e in cache]

def read(b):
    try:
        st = L.worn_state(fl.Save(b).text(L.LOOKS), WHO)
        ids = _ids(st['cache'][1]) if st['cache'] else []
    except Exception:
        return {'on': False, 'problem': 'looks_layout', 'parts': {}}
    if not _on(st):
        return {'on': False, 'problem': 'no_active_outfit' if st['kits'] and len(st['ptr']) == 2 else 'looks_layout', 'parts': {}}
    kits = st['kits'][1]
    if npcdress.pieces(WHO, kits):
        return {'on': False, 'problem': 'npc_look_on', 'parts': {}}
    parts = {}
    for k, s in kits:
        part = next((p for p, x in KITS.items() if k in x), None)
        if part is None:
            continue
        c = colour_of(st['cache'][1][ids.index(k)]) if k in ids else None
        rows = list(c[1][:tints(part, k)]) if c and c[0] == PALETTE and c != stock(k) else None
        parts[part] = {'kit': k, 'state': s, 'rows': rows}
    return {'on': True, 'problem': None, 'parts': parts}

def _norm(edit):
    if not isinstance(edit, dict):
        raise fl.FeatureError('bad_request')
    if edit.get('experimental') is not True:
        raise fl.FeatureError('experimental_off')
    c = edit.get(WHO)
    if set(edit) - {'experimental', WHO}:
        raise fl.FeatureError('bad_request')
    if not isinstance(c, dict) or set(c) - {'parts', 'slot'} or not isinstance(c.get('parts'), dict):
        raise fl.FeatureError('bad_request', WHO)
    parts, slot = c['parts'], c.get('slot')
    if 'body' not in parts or set(parts) - set(KIT) or not (slot is None or isinstance(slot, str) and L.HEX.match(slot)):
        raise fl.FeatureError('bad_request', WHO)
    out = []
    for part in PARTS:
        if part not in parts:
            continue
        p = parts[part]
        if not isinstance(p, dict) or set(p) - ({'rows', 'kit', 'state'} if part == 'head' else {'rows', 'kit'}):
            raise fl.FeatureError('bad_request', part)
        kit, state, rows = p.get('kit', KIT[part]), p.get('state', STATE.get(part, BASE)), p.get('rows')
        if kit == NOT_SHOWN.get(part):
            raise fl.FeatureError('not_shown', kit)
        if kit not in KITS[part] or (part == 'head' and state not in HEAD_STATES):
            raise fl.FeatureError('bad_request', part)
        colour = stock(kit)
        if rows is not None:
            if not (isinstance(rows, list) and len(rows) == tints(part, kit)
                    and all(type(x) is int and 0 <= x <= 255 for x in rows)):
                raise fl.FeatureError('bad_request', part)
            colour = (PALETTE, tuple(rows + list(colour[1][len(rows):])))
        out.append((part, kit, state, colour))
    return out, slot

def _cache(old, want):
    out, ids = list(old), _ids(old)
    kits = {k for _, k, _, _ in want}
    for i, k in enumerate(ids):
        if k in SUIT - kits and L.CACHE_A <= i < L.CACHE_A + L.CACHE_B:
            out[i] = L.EMPTY_ENTRY
    for _part, k, _s, colour in want:
        if k in ids:
            for i in (i for i, x in enumerate(ids) if x == k):
                out[i] = _coloured(out[i], colour)
            continue
        e = _coloured(ENTRIES[k], colour)
        hole = next((i for i in range(L.CACHE_A, L.CACHE_A + L.CACHE_B) if out[i] == L.EMPTY_ENTRY), None)
        if hole is None:
            out.append(e)
        else:
            out[hole] = e
    return out

def plan(t, inv, want):
    try:
        st = L.worn_state(t, WHO)
    except fl.FeatureError as e:
        raise fl.FeatureError('looks_layout', '%08x' % L.WORN) from e
    if not st['kits'] or st['kits'][1] is None or not st['cache'] or len(st['cache'][1]) < L.CACHE_N or len(st['ptr']) != 2:
        raise fl.FeatureError('looks_layout', '%08x' % L.WORN)
    if not _on(st):
        raise fl.FeatureError('no_active_outfit', WHO)
    kits = st['kits'][1]
    if npcdress.pieces(WHO, kits):
        raise fl.FeatureError('npc_look_on', WHO)
    clothes = [k for k, _ in kits if k in SUIT or npcdress.is_clothes(WHO, k)]
    new = [(k, s) for _, k, s, _ in want] + [x for x in kits if x[0] not in clothes]
    flags = {int(k, 16): False for k in clothes if k not in SUIT}
    if WHO not in equip._wardrobes(inv):
        raise fl.FeatureError('equip_layout')
    return st, new, _cache(st['cache'][1], want), flags

def _slot_edit(slot, want):
    kits = [[k, s] for _, k, s, _ in want]
    return {WHO: {'slots': {slot: {'kits': kits, 'label': LABEL, 'flag': 0, 'allowUnwritten': True}},
                  'acknowledgeUnverified': True}}

def apply(b, edit):
    want, slot = _norm(edit)
    log, b0 = [], b
    if slot:
        import outfiteditor
        b, log = outfiteditor.apply(b, _slot_edit(slot, want))
    s = fl.Save(b)
    try:
        t0, inv0 = s.text(L.LOOKS), s.text(money.SEC_INV)
    except Exception as e:
        raise fl.FeatureError('looks_layout', 'section') from e
    st, new, cache, flags = plan(t0, inv0, want)
    old, oldc = st['kits'][1], st['cache'][1]
    inv, marks = npcdress._flag_rows(inv0, WHO, flags)
    t = t0
    cuts = [(st['kits'][0], L._text(new), new != old), (st['cache'][0], b'[' + b','.join(cache) + b']', cache != oldc)]
    for (x, y), text, differs in sorted(cuts, key=lambda c: -c[0][0]):
        if differs:
            t = t[:x] + text + t[y:]
    if t == t0 and not marks:
        return b, log
    try:
        exp, got = json.loads(t0), json.loads(t)
        json.loads(inv)
    except ValueError as e:
        raise fl.FeatureError('verify_failed') from e
    e = next(x for x in exp[fl.CODE][fl.key(L.LOOKS)][L.K_OUTFITS] if x.get('$key') == '0x%08x' % P.OUTFIT_KEY[WHO])
    r = next(x for x in e[L.K_SAVED] if isinstance(x, dict) and x.get('$key') == '0x%08x' % L.WORN)
    r[L.K_KITS] = [{L.K_KIT: {'$data': '0x' + k}, L.K_STATE: {'$data': '0x' + x}} for k, x in new]
    e[L.K_CACHE] = [json.loads(x) for x in cache]
    kept = [x for x in oldc if x != L.EMPTY_ENTRY and L._kitid(x) not in SUIT]
    if exp != got or [x for x in cache if x in kept] != kept or cache[:L.CACHE_A] != [
            c if L._kitid(o) in SUIT else o for o, c in zip(oldc[:L.CACHE_A], cache)]:
        raise fl.FeatureError('verify_failed')
    s.set_text(L.LOOKS, t)
    s.set_text(money.SEC_INV, inv)
    out = s.build()
    s0, s2 = fl.Save(b), fl.Save(out)
    edited = {s0.index(L.LOOKS), s0.index(money.SEC_INV)}
    if len(s0.secs) != len(s2.secs) or any(x != y for i, (x, y) in enumerate(zip(s0.secs, s2.secs)) if i not in edited):
        raise fl.FeatureError('verify_failed')
    again = fl.Save(out)
    st2, new2, cache2, flags2 = plan(again.text(L.LOOKS), again.text(money.SEC_INV), want)
    if not new == new2 == st2['kits'][1] or not cache == cache2 == st2['cache'][1] or npcdress._flag_rows(
            again.text(money.SEC_INV), WHO, flags2)[1]:
        raise fl.FeatureError('verify_failed')
    off = [k for k, _ in old if k not in {x for x, _ in new} and k not in SUIT]
    log.append({'what': FEATURE, 'feature': FEATURE, 'step': 'wear', 'character': WHO, 'experimental': True,
                'label': 'Fursuit on (%s): %d pieces, %d in your colours, %d of his clothes off. Experimental, not tested on '
                         'a console yet.' % (P.NAME[WHO], len(want), sum(c != stock(k) for _, k, _, c in want), len(off)),
                'pieces': [k for _, k, _, _ in want], 'off': off, 'flags': len(marks)})
    return (out, log) if out != b0 else (b0, [])
