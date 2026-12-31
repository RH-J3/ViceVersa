# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json
import re

import charlooks as L
import featurelib as fl
import player as P

FEATURE = 'eyecolour'
WHO = L.WHO
BASE = L.BASE
HEX8 = re.compile(r'[0-9a-f]{8}')

EYE_COLOURS = {
    'lucia': [
        {'kit': '9b098d4e', 'label': "Lucia's own eyes (A)"},
        {'kit': 'cd0b9b15', 'label': "Lucia's own eyes (B)"},
        {'kit': '56fa904d', 'label': 'Blue (confirmed on a PS5)'},
    ],
    'jason': [
        {'kit': '7e8e71e1', 'label': "Jason's own eyes (A)"},
        {'kit': '90355d25', 'label': "Jason's own eyes (B)"},
    ],
}

OWN_EYES = {'lucia': '9b098d4e', 'jason': '90355d25'}
EYEBALL = re.compile(rb'("\$0x41acf8eb":\{"\$data":")(0x(?!0{16})[0-9a-f]{16})(")')

assert set(c['kit'] for cs in EYE_COLOURS.values() for c in cs) == set(L.EYE_COLOUR_KITS), \
    'eyecolour EYE_COLOURS kits must match charlooks.EYE_COLOUR_KITS'

def _kid(e):
    try:
        return L._kitid(e)
    except fl.FeatureError:
        return None

def _colour(who, kit):
    for w, cs in EYE_COLOURS.items():
        for c in cs:
            if c['kit'] == kit:
                if w != who:
                    raise fl.FeatureError('not_compatible', kit)
                return c
    raise fl.FeatureError('not_allowed', kit)

def _eye_recs(t, who):
    recs = L.records(t, who)
    out, olds = [], set()
    for slot, span, kits in recs:
        if kits is None:
            es = []
        else:
            es = [(k, s) for k, s in kits if L._role(who, k) == 'eyes']
        if not es:
            continue
        if len(es) != 1:
            raise fl.FeatureError('looks_layout', 'eyes')
        k, s = es[0]
        if s != BASE:
            raise fl.FeatureError('bad_state', k)
        out.append((span, k))
        olds.add(k)
    if not out:
        raise fl.FeatureError('no_eye_kit', who)
    if len(olds) != 1:
        raise fl.FeatureError('looks_layout', 'eye_mismatch')
    return out, next(iter(olds))

def _swap_record(t, span, old, new):
    parts = []
    for ka, kz in fl.elements(t, span[0]):
        el = bytes(t[ka:kz])
        m = L.KIT.fullmatch(el)
        if m and m.group(1).decode() == old:
            el = el.replace(b'"0x%s"' % old.encode(), b'"0x%s"' % new.encode(), 1)
        parts.append(el)
    return b'[' + b','.join(parts) + b']'

def _entry_for(who, kit, old, heads):
    e = L.ALL_CACHE[kit]
    if kit in L.C.OWN[who]:
        return e
    own = {k for k, r in L.C.OWN[who].items() if r == 'head'}
    fit = OWN_EYES[who] if heads and heads <= own else old
    src = EYEBALL.findall(L.CUSTOM_CACHE.get(fit, b''))
    if fit == kit or len(src) != 1 or len(EYEBALL.findall(e)) != 1:
        return e
    return EYEBALL.sub(lambda m: m.group(1) + src[0][1] + m.group(3), e)

def _worn(who, kits, kit):
    eyes = [k for k, _ in kits if L._role(who, k) == 'eyes']
    if kit in L.C.OWN[who] and not any(L._role(who, k) == 'head' for k, _ in kits):
        return [x for x in kits if x[0] not in eyes]
    if not eyes:
        return kits + [(kit, BASE)]
    return [(kit, s) if k == eyes[0] else (k, s) for k, s in kits if k == eyes[0] or k not in eyes]

def _spent(who, old, new):
    out = {c['kit'] for c in EYE_COLOURS[who]} - set(L.C.OWN[who])
    return out | ({old} if old != new and old in L.ALL_CACHE else set())

def _place_cache(cache, entry):
    out = list(cache)
    k = _kid(entry)
    if k is None:
        raise fl.FeatureError('looks_layout', 'cache')
    if k in {_kid(e) for e in out[:L.CACHE_N]}:
        return out
    hole = next((i for i in range(L.CACHE_A, L.CACHE_A + L.CACHE_B) if out[i] == L.EMPTY_ENTRY), None)
    if hole is None:
        raise fl.FeatureError('no_cache_room')
    assert out[hole] == L.EMPTY_ENTRY
    out[hole] = entry
    return out

def read(b):
    out = {}
    try:
        t = fl.Save(b).text(L.LOOKS)
    except Exception:
        t = None
    for who in WHO:
        on, current, label = False, None, None
        if t is not None:
            try:
                _, old = _eye_recs(t, who)
                on, current = True, old
                for c in EYE_COLOURS[who]:
                    if c['kit'] == old:
                        label = c['label']
            except fl.FeatureError:
                pass
        out[who] = {'on': on, 'current': current, 'currentLabel': label,
                    'offer': [{'hash': c['kit'], 'label': c['label']} for c in EYE_COLOURS[who]]}
    return out

def plan(t, who, newkit):
    _colour(who, newkit)
    if newkit not in L.EYE_COLOUR_KITS or newkit not in L.ALL_CACHE:
        raise fl.FeatureError('looks_layout', 'cache')
    recs, old = _eye_recs(t, who)
    try:
        st = L.worn_state(t, who)
    except fl.FeatureError as e:
        raise fl.FeatureError('looks_layout', 'cache') from e
    if not st['cache'] or len(st['cache'][1]) < L.CACHE_N:
        raise fl.FeatureError('looks_layout', 'cache')
    cache_span, old_cache = st['cache']
    rec_cuts = [(span[0], span[1], _swap_record(t, span, old, newkit)) for span, _ in recs]
    worn, had = None, True
    if st['kits'] and st['kits'][1] is not None:
        kits = [tuple(x) for x in st['kits'][1]]
        worn = _worn(who, kits, newkit)
        if worn != kits:
            had = False
            rec_cuts.append((st['kits'][0][0], st['kits'][0][1], L._text(worn)))
        if newkit not in L.C.OWN[who]:
            L._ptr_extras(st, {L.K_ACTIVE: '%08x' % L.WORN, L.K_LAST: '%08x' % L.WORN}, rec_cuts, {})
    if newkit == old and had and (newkit in L.C.OWN[who] or newkit in {_kid(e) for e in old_cache[:L.CACHE_N]}):
        return old, rec_cuts, cache_span, old_cache, old_cache, worn
    out = _spent(who, old, newkit)
    base = [L.EMPTY_ENTRY if L.CACHE_A <= i < L.CACHE_A + L.CACHE_B and _kid(e) in out else e for i, e in enumerate(old_cache)]
    if newkit == OWN_EYES[who] and not any(L._role(who, k) == 'head' for k, _ in worn or []):
        new_cache = [L.EMPTY_ENTRY if L.CACHE_A <= i < L.CACHE_A + L.CACHE_B and e == L.ALL_CACHE[newkit] else e for i, e in enumerate(base)]
    else:
        heads = {k for _, _, ks in L.records(t, who) for k, _ in ks or [] if L._role(who, k) == 'head'}
        new_cache = _place_cache(base, _entry_for(who, newkit, old, heads))
    return old, rec_cuts, cache_span, old_cache, new_cache, worn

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
        if not isinstance(c, dict) or set(c) - {'kit'} or not isinstance(c.get('kit'), str):
            raise fl.FeatureError('bad_request', who)
        h = c['kit'].lower()
        if not HEX8.fullmatch(h):
            raise fl.FeatureError('bad_request', who)
        want[who] = h
    if not want:
        raise fl.FeatureError('bad_request')
    return want

def apply(b, edit):
    want = _norm(edit)
    s = fl.Save(b)
    try:
        t = s.text(L.LOOKS)
    except Exception as e:
        raise fl.FeatureError('looks_layout', 'section') from e
    before = {who: L.records(t, who) for who in want}
    plans = {who: plan(t, who, kit) for who, kit in want.items()}
    cuts, done = [], {}
    for who, (old, rec_cuts, cspan, oldc, newc, worn) in plans.items():
        rc = [(x, y, nb) for x, y, nb in rec_cuts if bytes(t[x:y]) != nb]
        if rc or newc != oldc:
            cuts += rc
            if newc != oldc:
                cuts.append((cspan[0], cspan[1], b'[' + b','.join(newc) + b']'))
            done[who] = (old, want[who], oldc, newc, worn)
    if not done:
        return b, []
    for x, y, nb in sorted(cuts, key=lambda c: -c[0]):
        t = t[:x] + nb + t[y:]
    try:
        json.loads(t)
    except ValueError as e:
        raise fl.FeatureError('verify_failed') from e
    for who, (old, new, oldc, newc, worn) in done.items():
        after = {slot: kits for slot, _, kits in L.records(t, who)}
        bef = {slot: kits for slot, _, kits in before[who]}
        if set(after) != set(bef):
            raise fl.FeatureError('verify_failed')
        for slot, kits in bef.items():
            if kits is None or after[slot] is None:
                raise fl.FeatureError('verify_failed')
            want_kits = [(new if k == old and L._role(who, k) == 'eyes' else k, st) for k, st in kits]
            if after[slot] != want_kits:
                raise fl.FeatureError('verify_failed')
        st = L.worn_state(t, who)
        if not st['cache'] or st['cache'][1] != newc:
            raise fl.FeatureError('verify_failed')
        if worn is not None and [tuple(x) for x in st['kits'][1]] != worn:
            raise fl.FeatureError('verify_failed')
        for e in oldc:
            if e != L.EMPTY_ENTRY and e not in newc and _kid(e) not in _spent(who, old, new) | {OWN_EYES[who]}:
                raise fl.FeatureError('verify_failed')
    s.set_text(L.LOOKS, t)
    out = s.build()
    s0, s2 = fl.Save(b), fl.Save(out)
    ei = s0.index(L.LOOKS)
    if len(s0.secs) != len(s2.secs) or any(x != y for i, (x, y) in enumerate(zip(s0.secs, s2.secs)) if i != ei):
        raise fl.FeatureError('verify_failed')
    again = fl.Save(out).text(L.LOOKS)
    for who, kit in want.items():
        p = plan(again, who, kit)
        if any(bytes(again[x:y]) != nb for x, y, nb in p[1]) or p[4] != p[3]:
            raise fl.FeatureError('verify_failed')
    log = []
    for who, (old, new, *_) in done.items():
        lab = next((c['label'] for c in EYE_COLOURS[who] if c['kit'] == new), new)
        log.append({'what': FEATURE, 'feature': FEATURE, 'step': 'eyecolour', 'character': who, 'experimental': True,
                    'label': 'Eye colour changed (%s): %s. Experimental, not tested on a console yet - it '
                             'may not show in game; keep a backup.' % (P.NAME[who], lab),
                    'kit': new, 'from': old})
    return out, log
