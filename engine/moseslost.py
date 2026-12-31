# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json
from collections import Counter

import featurelib as fl
import moseslist as ML

KEY = 'mosesLostCar'
NAME = 'A lost Moses vehicle job won’t reopen'
K_SINCE = '$0xbf79dde4'

SEC_DISC = 0x940e954d
K_FLAGSTATE = fl.key('FlagState')
K_LOC, K_SF = '$0xacec22be', '$0x56df0684'
K_DISCOVERED, K_ORDER = '$0x78807d00', '$0x84a65919'
SF_LOST, SF_OPEN = 192, 64

SEC_DONE = 0x5299e475
K_RECORDS, K_RECORD_ID, K_TYPE = '$0x7ed0c5af', '$0xea0ddfb4', '$0x56a4ee91'
TYPE_JOB = 2

SECTIONS = (ML.SEC, SEC_DISC, SEC_DONE)

def _paths():
    return {ML.SEC: (ML.SCRIPT, fl.key(ML.SEC), ML.INNER),
            SEC_DISC: (fl.CODE, fl.key(SEC_DISC)),
            SEC_DONE: (ML.SCRIPT, fl.key(SEC_DONE), ML.INNER)}

def _payload(doc, sec):
    for k in _paths()[sec]:
        doc = doc[k]
    return doc

def _read(s):
    try:
        ao, disc, done = (_payload(json.loads(s.text(x)), x) for x in SECTIONS)
        rows = [(ML._id(e[ML.K_ID]), e[ML.K_TIME], e[ML.K_FLAGS], e[ML.K_STATE]) for e in ao[ML.K_ALL]]
        if not all(type(x) is int for r in rows for x in r):
            return None
        return {'rows': rows,
                'active': [ML._id(e[ML.K_ID]) for e in ao[ML.K_ACTIVE]],
                'flags': [(ML._id(e[K_LOC]), e[K_SF]) for e in disc[K_FLAGSTATE]],
                'found': [ML._id(e) for e in disc[K_DISCOVERED]],
                'order': [ML._id(e) for e in disc[K_ORDER]],
                'records': [(ML._id(e[K_RECORD_ID]), e[K_TYPE]) for e in done[K_RECORDS]]}
    except (fl.money.SaveError, ValueError, KeyError, IndexError, TypeError):
        return None

def _open_time(rows):
    top = Counter(r[1] for r in rows if r[2] == 0 and r[3] == 2).most_common(2)
    if not top or (len(top) == 2 and top[0][1] == top[1][1]):
        return None
    return top[0][0]

def _look(s, job):
    v = _read(s)
    if v is None:
        return None
    mine = [r for r in v['rows'] if r[0] == job]
    if not mine:
        return 'not_reached'
    if len(mine) > 1:
        return 'unknown'
    _, _, flags, state = mine[0]
    if flags & 0x41 == 0x41 and state == 3:
        return 'done'
    if (flags, state) == (0, 2):
        return 'open'
    if not (flags & 0x43 == 0x42 and state == 0):
        return 'unknown'
    seen = (v['active'].count(job), [f for i, f in v['flags'] if i == job], v['found'].count(job),
            v['order'].count(job), [t for i, t in v['records'] if i == job])
    if seen != (0, [SF_LOST], 0, 0, [TYPE_JOB]) or _open_time(v['rows']) is None:
        return 'unknown'
    listed = ML._look(s)
    return 'stuck' if listed and listed[0] == 'stuck' and listed[2] == 1 else 'unknown'

def _find_job(s):
    listed = ML._look(s)
    if listed is None or _read(s) is None:
        return None
    states = {job: _look(s, job) for job in ML.JOBS}
    for job, state in states.items():
        if state == 'stuck':
            return 'stuck', job
    seen = set(states.values())
    if 'unknown' in seen:
        return 'unknown', None
    if 'open' in seen:
        return 'open', None
    if seen == {'not_reached'}:
        return 'not_reached', None
    return ('done' if listed[0] == 'done' else 'open'), None

def read_fix(s):
    got = _find_job(s)
    if got is None:
        return None
    state, job = got
    return {'key': KEY, 'name': NAME, 'state': state, 'canFix': state == 'stuck', 'status': 'experimental',
            'objective': None if job is None else fl.hexid(job)}

def _array(t, sec, k):
    return fl.walk(t, *_paths()[sec], k)[0]

def _find(t, arr, id_key, job):
    els = fl.elements(t, arr)
    return next(n for n, (a, z) in enumerate(els) if ML._id(json.loads(t[a:z])[id_key]) == job), els

def _append(t, arr, rec):
    els = fl.elements(t, arr)
    if not els:
        return fl.splice(t, arr + 1, arr + 1, rec)
    return fl.splice(t, els[-1][1], els[-1][1], b',' + rec)

def _set(t, obj, k, value):
    vs, ve = fl.member(t, obj, k)
    return fl.splice(t, vs, ve, b'%d' % value)

def _edit(s, job):
    ref = b'{"$data":"0x%08x"}' % job
    when = _open_time(_read(s)['rows'])

    t = s.text(ML.SEC)
    n, els = _find(t, _array(t, ML.SEC, ML.K_ALL), ML.K_ID, job)
    for k, value in ((ML.K_TIME, when), (ML.K_FLAGS, 0), (ML.K_STATE, 2)):
        t = _set(t, fl.elements(t, _array(t, ML.SEC, ML.K_ALL))[n][0], k, value)
    t = _append(t, _array(t, ML.SEC, ML.K_ACTIVE), b'{"%s":%s,"%s":0}' % (ML.K_ID.encode(), ref, K_SINCE.encode()))

    d = s.text(SEC_DISC)
    n, els = _find(d, _array(d, SEC_DISC, K_FLAGSTATE), K_LOC, job)
    d = _set(d, els[n][0], K_SF, SF_OPEN)
    for k in (K_DISCOVERED, K_ORDER):
        d = _append(d, _array(d, SEC_DISC, k), ref)

    g = s.text(SEC_DONE)
    n, els = _find(g, _array(g, SEC_DONE, K_RECORDS), K_RECORD_ID, job)
    if len(els) == 1:
        g = fl.splice(g, els[0][0], els[0][1], b'')
    elif n < len(els) - 1:
        g = fl.splice(g, els[n][0], els[n + 1][0], b'')
    else:
        g = fl.splice(g, els[n - 1][1], els[n][1], b'')
    return {ML.SEC: t, SEC_DISC: d, SEC_DONE: g}

def _expected(s, job):
    ref = {'$data': '0x%08x' % job}
    docs = {x: json.loads(s.text(x)) for x in SECTIONS}
    ao, disc, done = (_payload(docs[x], x) for x in SECTIONS)
    when = _open_time(_read(s)['rows'])
    for e in ao[ML.K_ALL]:
        if ML._id(e[ML.K_ID]) == job:
            e[ML.K_TIME], e[ML.K_FLAGS], e[ML.K_STATE] = when, 0, 2
    ao[ML.K_ACTIVE].append({ML.K_ID: ref, K_SINCE: 0})
    for e in disc[K_FLAGSTATE]:
        if ML._id(e[K_LOC]) == job:
            e[K_SF] = SF_OPEN
    disc[K_DISCOVERED].append(ref)
    disc[K_ORDER].append(ref)
    done[K_RECORDS] = [e for e in done[K_RECORDS] if ML._id(e[K_RECORD_ID]) != job]
    return docs

def _reopen(b, s, job):
    want = _expected(s, job)
    new = _edit(s, job)
    if any(json.loads(new[x]) != want[x] for x in SECTIONS):
        raise fl.FeatureError('verify_failed')
    for sec, t in new.items():
        s.set_text(sec, t)
    out = s.build()
    s0, s2 = fl.Save(b), fl.Save(out)
    changed = {s0.index(x): t for x, t in new.items()}
    if [e[0] for e in s0.ents] != [e[0] for e in s2.ents] or len(s0.secs) != len(s2.secs) \
            or any(y != changed.get(n, x) for n, (x, y) in enumerate(zip(s0.secs, s2.secs))) or _look(s2, job) != 'open':
        raise fl.FeatureError('verify_failed')
    return out

def _log(job):
    return [{'what': 'story_fix', 'fix': KEY, 'label': 'Story fix: ' + NAME, 'name': NAME, 'objective': fl.hexid(job),
             'from': 'lost', 'to': 'open'}]

def apply(b):
    s = fl.Save(b)
    got = _find_job(s)
    if got is None:
        raise fl.FeatureError('layout_changed')
    state, job = got
    if state == 'open':
        return b, []
    if state != 'stuck':
        raise fl.FeatureError('fix_not_applicable', detail=state)
    return _reopen(b, s, job), _log(job)
