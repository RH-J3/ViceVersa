# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json
from collections import Counter

import featurelib as fl
from moseslist import INNER, K_ACTIVE, K_ALL, K_FLAGS, K_ID, K_STATE, K_TIME, SCRIPT, SEC, _id

KEY = 'wymanCars'
NAME = 'Wyman’s cars back in the scrapyard'
K_BITS = '$0xbf79dde4'
CARS = {0x24c1e12e: "'67 Transgressor", 0x5cedb317: "'70 Riata", 0x6644ef53: "'64 Mamba GT", 0x16022cf2: 'Kit Car',
        0x874e48b8: "'72 Deviant"}
ORDER = tuple(CARS)
BEFORE = 0x6b4c1101
YARD, GONE = (0, 2), (65, 3)

def _look(s):
    try:
        p = json.loads(s.text(SEC))[SCRIPT][fl.key(SEC)][INNER]
        rows = [(_id(e[K_ID]), e[K_TIME], e[K_FLAGS], e[K_STATE]) for e in p[K_ALL]]
        active = [_id(e[K_ID]) for e in p[K_ACTIVE]]
    except (fl.money.SaveError, ValueError, KeyError, IndexError, TypeError):
        return None
    if not all(type(x) is int for r in rows for x in r):
        return None
    cars = [r for r in rows if r[0] in CARS]
    if not cars:
        return 'not_reached', [], [], p
    gone = [r[0] for r in cars if r[2:] == GONE and r[0] not in active]
    yard = [r[0] for r in cars if r[2:] == YARD and active.count(r[0]) == 1]
    if len({r[0] for r in cars}) != len(cars) or len(gone) + len(yard) != len(cars):
        return 'unknown', gone, yard, p
    return ('stuck' if gone else 'done'), gone, yard, p

def read_fix(s):
    got = _look(s)
    if got is None:
        return None
    state, gone, yard, _ = got
    return {'key': KEY, 'name': NAME, 'state': state, 'canFix': state == 'stuck', 'status': 'reported',
            'gone': [CARS[c] for c in ORDER if c in gone], 'inYard': [CARS[c] for c in ORDER if c in yard]}

def _place(active, car):
    n = ORDER.index(car)
    for c in ORDER[n + 1:]:
        if c in active:
            return active.index(c)
    for c in (*reversed(ORDER[:n]), BEFORE):
        if c in active:
            return active.index(c) + 1
    return len(active)

def apply(b):
    s = fl.Save(b)
    got = _look(s)
    if got is None:
        raise fl.FeatureError('layout_changed')
    state, gone, yard, want = got
    if state == 'done':
        return b, []
    if state != 'stuck':
        raise fl.FeatureError('fix_not_applicable', detail=state)
    active = [_id(e[K_ID]) for e in want[K_ACTIVE]]
    times = Counter(e[K_TIME] for e in want[K_ALL] if _id(e[K_ID]) in active)
    when = times.most_common(1)[0][0] if times else None
    t = s.text(SEC)
    path = (SCRIPT, fl.key(SEC), INNER)
    for car in gone:
        arr, _ = fl.walk(t, *path, K_ACTIVE)
        els = fl.elements(t, arr)
        at = _place(active, car)
        rec = b'{"%s":{"$data":"0x%08x"},"%s":0}' % (K_ID.encode(), car, K_BITS.encode())
        if not els:
            t = fl.splice(t, arr + 1, arr + 1, rec)
        elif at < len(els):
            t = fl.splice(t, els[at][0], els[at][0], rec + b',')
        else:
            t = fl.splice(t, els[-1][1], els[-1][1], b',' + rec)
        active.insert(at, car)
        want[K_ACTIVE].insert(at, {K_ID: {'$data': '0x%08x' % car}, K_BITS: 0})
        arr, _ = fl.walk(t, *path, K_ALL)
        els = fl.elements(t, arr)
        n = next(i for i, e in enumerate(want[K_ALL]) if _id(e[K_ID]) == car)
        new = {K_FLAGS: YARD[0], K_STATE: YARD[1], **({} if when is None else {K_TIME: when})}
        for k, v in new.items():
            vs, ve = fl.member(t, els[n][0], k)
            t = fl.splice(t, vs, ve, b'%d' % v)
        want[K_ALL][n].update(new)
    if json.loads(t)[SCRIPT][fl.key(SEC)][INNER] != want:
        raise fl.FeatureError('verify_failed')
    s.set_text(SEC, t)
    out = s.build()
    s0, s2 = fl.Save(b), fl.Save(out)
    idx = s0.index(SEC)
    if [e[0] for e in s0.ents] != [e[0] for e in s2.ents] or len(s0.secs) != len(s2.secs) \
            or any(y != (t if n == idx else x) for n, (x, y) in enumerate(zip(s0.secs, s2.secs))) or _look(s2)[0] != 'done':
        raise fl.FeatureError('verify_failed')
    return out, [{'what': 'story_fix', 'fix': KEY, 'label': 'Story fix: ' + NAME, 'name': NAME,
                  'cars': [CARS[c] for c in ORDER if c in gone], 'from': 'gone', 'to': 'in the yard'}]
