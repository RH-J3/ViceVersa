# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json

import featurelib as fl
import itemnames
import outfits

FEATURE = 'trunkOutfits'
SEC = 0xe20d2759
SCRIPT, INNER, K_LIST = '$0x24d043f2', '$0x45a134ec', '$0x49c1a68a'
K_WHO, K_CAT, K_REF = '$0x3e226822', '$0x91e5dfe8', '$0x063fa3f2'
TRUNK = 0x857a36bb
PLACES = 5
WHO = {'lucia': 0xc0000002, 'jason': 0xc0000003}
SAVED = {fl.joaat('character_player_outfit_saved_%03d' % n): slot for n, slot in enumerate(
    (0xe251a9c6, 0xfd375f91, 0xfefd631d, 0x9c0b9d3b, 0x9dc7a0b3, 0xb8a05664, 0xca6379ea, 0x880274e1, 0x563e915a, 0x6d89bedc), 1)}

def _spans(t):
    out = {who: [] for who in WHO}
    lst, _ = fl.walk(t, SCRIPT, fl.key(SEC), INNER, K_LIST)
    for es, _ in fl.elements(t, lst):
        m = {k: (vs, ve) for k, vs, ve in fl.members(t, es)}
        if set(m) != {K_WHO, K_CAT, K_REF}:
            raise fl.FeatureError('layout_changed')
        try:
            owner, cat, ref = (int(t[slice(*m[k])]) & fl.M32 for k in (K_WHO, K_CAT, K_REF))
        except ValueError:
            raise fl.FeatureError('layout_changed')
        if cat != TRUNK:
            continue
        who = next((w for w, h in WHO.items() if h == owner), None)
        if who is None:
            raise fl.FeatureError('layout_changed')
        out[who].append((*m[K_REF], ref))
    if any(len(v) not in (0, PLACES) for v in out.values()):
        raise fl.FeatureError('layout_changed')
    return out

def _records(s):
    try:
        t = s.text(outfits.SEC)
        return {who: outfits._slots(t, spans) for who, spans in outfits._layout(t).items()}
    except (fl.money.SaveError, ValueError, KeyError, IndexError, TypeError):
        return {}

def _place(ref, recs):
    if not ref:
        return {'kind': 'free'}
    p = {'ref': fl.hexid(ref)}
    if ref not in SAVED:
        return {**p, 'kind': 'game', 'name': itemnames.ITEM_LABELS.get(ref)}
    slot = SAVED[ref]
    p.update(kind='saved', slot=fl.hexid(slot), number=outfits.OUTFIT_ORDER.index(slot) + 1, name=None)
    rec = recs.get(slot)
    if rec is not None:
        label, _, kits = outfits._what(rec)
        if not kits:
            p['kind'] = 'empty'
        else:
            p['name'] = outfits.label_name(label) if label else None
    return p

def read(b):
    s = fl.Save(b)
    try:
        spans = _spans(s.text(SEC))
    except (fl.money.SaveError, ValueError, KeyError, IndexError):
        return {'feature': FEATURE, 'characters': {}, 'problem': 'layout_changed', 'risk': 'experimental'}
    recs, chars = _records(s), {}
    for who, rows in spans.items():
        places = [_place(ref, recs.get(who, {})) for _, _, ref in rows]
        used = sum(1 for p in places if p['kind'] != 'free')
        chars[who] = {'places': places, 'used': used, 'empty': sum(1 for p in places if p['kind'] == 'empty'),
                      'canClear': used > 0}
    return {'feature': FEATURE, 'characters': chars, 'risk': 'experimental'}

def _choice(choice):
    if not isinstance(choice, dict) or set(choice) - {'experimental', 'clear'}:
        raise fl.FeatureError('bad_request')
    clear = choice.get('clear') or []
    if not isinstance(clear, list) or not all(isinstance(w, str) and w in WHO for w in clear):
        raise fl.FeatureError('bad_request')
    if clear and choice.get('experimental') is not True:
        raise fl.FeatureError('experimental_off', 'emptying the trunk is experimental')
    return [w for w in WHO if w in clear]

def apply(b, choice):
    who = _choice(choice)
    if not who:
        return b, []
    s = fl.Save(b)
    before = s.text(SEC)
    spans = _spans(before)
    todo = [(w, *r) for w in who for r in spans[w] if r[2]]
    if not todo:
        return b, []
    t = before
    for _, vs, ve, _ in sorted(todo, key=lambda r: -r[1]):
        t = fl.splice(t, vs, ve, b'0')
    want = json.loads(before)
    owners = {WHO[w] for w in who}
    for e in want[SCRIPT][fl.key(SEC)][INNER][K_LIST]:
        if e[K_WHO] & fl.M32 in owners and e[K_CAT] & fl.M32 == TRUNK:
            e[K_REF] = 0
    if json.loads(t) != want:
        raise fl.FeatureError('verify_failed')
    s.set_text(SEC, t)
    out = s.build()
    s0, s2 = fl.Save(b), fl.Save(out)
    n = s0.index(SEC)
    if [e[0] for e in s0.ents] != [e[0] for e in s2.ents] or len(s0.secs) != len(s2.secs) \
            or any(y != (t if i == n else x) for i, (x, y) in enumerate(zip(s0.secs, s2.secs))):
        raise fl.FeatureError('verify_failed')
    return out, [{'what': 'trunk_outfits', 'who': w, 'label': 'Outfits in %s’s car trunk taken out (experimental)' % w.capitalize(),
                  'from': sum(1 for r in todo if r[0] == w), 'to': 0, 'experimental': True} for w in who
                 if any(r[0] == w for r in todo)]
