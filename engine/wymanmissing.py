# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json
from collections import Counter

import collectibles2 as C
import featurelib as fl
import wymancars as W
from moseslist import INNER, K_ACTIVE, K_ALL, K_FLAGS, K_ID, K_STATE, K_TIME, SCRIPT, SEC, _id

KEY = 'wymanMissing'
NAME = 'Wyman never finishes his other cars'
TICK = {0x24c1e12e: 'transgressor', 0x5cedb317: 'riata', 0x6644ef53: 'mamba', 0x16022cf2: 'kitcar', 0x874e48b8: 'deviant'}
TICKED = (1, C.DONE)

def _look(s):
    got = W._look(s)
    if got is None:
        return None
    state, gone, yard, p = got
    if state in ('not_reached', 'unknown'):
        return state, [], p
    missing = [c for c in W.ORDER if c not in gone and c not in yard]
    if not missing:
        return 'done', [], p
    try:
        tabs = C._tables(s.text(C.SEC))
    except (fl.money.SaveError, fl.FeatureError, ValueError, KeyError, IndexError):
        return None
    if C._found(tabs, 'U', C.WYMAN_SHELLS_ALL)[0] < len(C.WYMAN_SHELLS_ALL):
        return 'shells', missing, p
    return 'stuck', missing, p

def read_fix(s):
    got = _look(s)
    if got is None:
        return None
    state, missing, _ = got
    return {'key': KEY, 'name': NAME, 'state': state, 'canFix': state == 'stuck', 'status': 'reported',
            'missing': [W.CARS[c] for c in missing]}

def _objectives(t, want, missing):
    path = (SCRIPT, fl.key(SEC), INNER)
    active = [_id(e[K_ID]) for e in want[K_ACTIVE]]
    times = Counter(e[K_TIME] for e in want[K_ALL] if _id(e[K_ID]) in active)
    model = next(n for n, e in enumerate(want[K_ALL]) if _id(e[K_ID]) in W.CARS)
    when = times.most_common(1)[0][0] if times else want[K_ALL][model][K_TIME]
    new = {K_TIME: when, K_FLAGS: W.YARD[0], K_STATE: W.YARD[1]}
    for car in missing:
        arr, _ = fl.walk(t, *path, K_ACTIVE)
        els = fl.elements(t, arr)
        at = W._place(active, car)
        rec = b'{"%s":{"$data":"0x%08x"},"%s":0}' % (K_ID.encode(), car, W.K_BITS.encode())
        if not els:
            t = fl.splice(t, arr + 1, arr + 1, rec)
        elif at < len(els):
            t = fl.splice(t, els[at][0], els[at][0], rec + b',')
        else:
            t = fl.splice(t, els[-1][1], els[-1][1], b',' + rec)
        active.insert(at, car)
        want[K_ACTIVE].insert(at, {K_ID: {'$data': '0x%08x' % car}, W.K_BITS: 0})
        arr, _ = fl.walk(t, *path, K_ALL)
        els = fl.elements(t, arr)
        a, z = els[model]
        row = bytes(t[a:z])
        for k, v in ((K_ID, b'{"$data":"0x%08x"}' % car), *((k, b'%d' % v) for k, v in new.items())):
            vs, ve = fl.member(row, 0, k)
            row = fl.splice(row, vs, ve, v)
        t = fl.splice(t, els[-1][1], els[-1][1], b',' + row)
        want[K_ALL].append({**want[K_ALL][model], K_ID: {'$data': '0x%08x' % car}, **new})
    if json.loads(t)[SCRIPT][fl.key(SEC)][INNER] != want:
        raise fl.FeatureError('verify_failed')
    return t

def _ticks(t, missing):
    tabs, edits = C._tables(t), {}
    for car in missing:
        at = tabs['U']['pos'].get(C.WYMAN[TICK[car]] & C.M32)
        if not at:
            raise fl.FeatureError('layout_changed')
        if any(C._entry(tabs, 'U', at[0])):
            continue
        for col, v in zip(C.COLS['U'][1:], TICKED):
            edits.setdefault(('U', col), {})[at[0]] = b'%d' % v
    return C._write(t, tabs, edits) if edits else t

def apply(b):
    s = fl.Save(b)
    got = _look(s)
    if got is None:
        raise fl.FeatureError('layout_changed')
    state, missing, want = got
    if state == 'done':
        return b, []
    if state != 'stuck':
        raise fl.FeatureError('fix_not_applicable', detail=state)
    new = {SEC: _objectives(s.text(SEC), want, missing), C.SEC: _ticks(s.text(C.SEC), missing)}
    for sec, t in new.items():
        s.set_text(sec, t)
    out = s.build()
    s0, s2 = fl.Save(b), fl.Save(out)
    at = {s0.index(sec): t for sec, t in new.items()}
    if [e[0] for e in s0.ents] != [e[0] for e in s2.ents] or len(s0.secs) != len(s2.secs) \
            or any(y != at.get(n, x) for n, (x, y) in enumerate(zip(s0.secs, s2.secs))) or _look(s2)[0] != 'done':
        raise fl.FeatureError('verify_failed')
    return out, [{'what': 'story_fix', 'fix': KEY, 'label': 'Story fix: ' + NAME, 'name': NAME,
                  'cars': [W.CARS[c] for c in missing], 'from': 'missing', 'to': 'in the yard'}]
