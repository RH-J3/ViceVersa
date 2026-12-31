# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json

import featurelib as fl
import moseslist as ML

KEY = 'growlerKeypad'
NAME = 'Vanessa’s Growler'
CHAPTER = 3
LAPTOP, STEP, KEYPAD = 0x078b0066, 0x3a53e4f1, 0x4af76bca
GARAGE = 0x03a8c82a
K_SINCE = '$0xbf79dde4'
DONE, OPEN, HIDDEN = (65, 3), (0, 2), (0, 1)

SEC_FLOW = 0xd9851844
K_FLOW, K_CMDS, K_NODES = '$0xb1c573d9', '$0xaabfe8db', '$0xe528edb8'
K_COUNT, K_RESULT = '$0xfd24cf9c', '$0x7c27f103'
STEPS = {0x936550b6: 136, 0xa478223e: 0, 0xfeff44d2: 0, 0x6c2a84ce: 0}
WAIT = 0xfaf4445a

SEC_KNOW = 0x3a4cbf5d
KNOW_PATH = (fl.CODE, fl.key(SEC_KNOW), '$0x68a2234a', '$0x8f0ae8eb')
FACT_KEY = '0xf2e585ac'
FACT = b'{"$key":"0xf2e585ac","$0x2465df74":[{"$0xef3665c9":1,"$0xb411fa7e":3495461279},{"$0xef3665c9":1,"$0xb411fa7e":120274932}]}'

SEC_SCP = 0xc5c89169
K_INTS, K_BOOLS = '$0x0924889d', '$0x7e28a2a9'
K_GP_ID, K_GP_VAL = '$0x6098a50e', '$0xf4e53011'
BOOLS = (0x6afe8e37, 0xb972dd43, 0xf005654d, 0x0322bdf1)
INT, BIT = 0x49fc2352, 0x02000000

SECTIONS = (ML.SEC, SEC_FLOW, SEC_KNOW, SEC_SCP)
PATHS = {ML.SEC: (ML.SCRIPT, fl.key(ML.SEC), ML.INNER), SEC_FLOW: (ML.SCRIPT, fl.key(SEC_FLOW), ML.INNER, K_FLOW),
         SEC_KNOW: KNOW_PATH[:-1], SEC_SCP: (ML.SCRIPT, fl.key(SEC_SCP), ML.INNER)}
UNREADABLE = (fl.money.SaveError, ValueError, KeyError, IndexError, TypeError, AttributeError)

def _s32(h):
    return h - (1 << 32) if h >> 31 else h

def _payload(doc, sec):
    for k in PATHS[sec]:
        doc = doc[k]
    return doc

def _objectives(s):
    p = _payload(json.loads(s.text(ML.SEC)), ML.SEC)
    rows = {}
    for e in p[ML.K_ALL]:
        rows.setdefault(ML._id(e[ML.K_ID]), []).append((e[ML.K_TIME], e[ML.K_FLAGS], e[ML.K_STATE]))
    return rows, [ML._id(e[ML.K_ID]) for e in p[ML.K_ACTIVE]]

def _flow(s):
    f = _payload(json.loads(s.text(SEC_FLOW)), SEC_FLOW)
    return [(e[ML.K_ID], e[K_COUNT], e[K_RESULT]) for e in f[K_CMDS]], [e[ML.K_ID] for e in f[K_NODES]]

def _clean(s):
    rows, active = _objectives(s)
    a, b = rows.get(LAPTOP, []), rows.get(STEP, [])
    if len(a) != 1 or len(b) != 1 or a[0][1:] != b[0][1:] or a[0][1:] not in (OPEN, HIDDEN) or KEYPAD in active \
            or [active.count(x) for x in (LAPTOP, STEP)] != [int(a[0][1:] == OPEN)] * 2:
        return False
    cmds, nodes = _flow(s)
    ids = [c[0] for c in cmds]
    steps = {_s32(x) for x in STEPS}
    if (_s32(WAIT), 1, 0) not in cmds or ids != sorted(set(ids)) or steps & set(ids + nodes):
        return False
    know = [e['$key'] for e in _payload(json.loads(s.text(SEC_KNOW)), SEC_KNOW)[KNOW_PATH[-1]]]
    if not know or FACT_KEY in know or know != sorted(set(know)):
        return False
    p = _payload(json.loads(s.text(SEC_SCP)), SEC_SCP)
    bools = [e[K_GP_VAL] for e in p[K_BOOLS] if ML._id(e[K_GP_ID]) in BOOLS]
    ints = [e[K_GP_VAL] for e in p[K_INTS] if ML._id(e[K_GP_ID]) == INT]
    return len({ML._id(e[K_GP_ID]) for e in p[K_BOOLS]} & set(BOOLS)) == len(bools) and all(type(x) is bool for x in bools) \
        and len(ints) <= 1 and all(type(x) is int and not x & BIT for x in ints) and bool(p[K_BOOLS] and p[K_INTS])

def look(s, b):
    import safehouse
    import socialposts
    try:
        rows, active = _objectives(s)
        now = rows.get(KEYPAD, [])
        if len(now) == 1 and now[0][1:] == DONE:
            return 'done', False
        if now:
            ready = now[0][1:] == OPEN and KEYPAD in active and {(_s32(x), 1, v) for x, v in STEPS.items()} <= set(_flow(s)[0])
            return ('opened' if ready and len(now) == 1 else 'unknown'), False
        ch, records = socialposts.chapter(s), socialposts._records(s)
        if ch is None or records is None or KEYPAD in records:
            return 'unknown', False
        if safehouse._owns_property(b, GARAGE):
            return 'owned', False
        if ch[1] < CHAPTER:
            return ('open' if LAPTOP in rows else 'not_reached'), False
        return ('missed', _clean(s)) if LAPTOP in rows else ('unknown', False)
    except UNREADABLE:
        return 'unknown', False

def read_event(s, b):
    state, can = look(s, b)
    return {'key': KEY, 'name': NAME, 'kind': 'task', 'state': state, 'evidence': None, 'canReoffer': can,
            'alreadyOn': False, 'status': 'experimental', 'chapterWindow': CHAPTER,
            'reason': None if can else 'layout' if state == 'missed' else 'not_missed'}

def _array(t, sec, k):
    a, _ = fl.walk(t, *PATHS[sec], k)
    return a, fl.elements(t, a)

def _append(t, a, els, new):
    at = els[-1][1] if els else a + 1
    return fl.splice(t, at, at, (b',' if els else b'') + b','.join(new))

def _replace(t, a, els, chunks):
    return fl.splice(t, a, fl.value_end(t, a), b'[' + b','.join(chunks) + b']')

def _ref(h):
    return b'{"$data":"0x%08x"}' % h

def _edit(s):
    k = {n: v.encode() for n, v in (('id', ML.K_ID), ('time', ML.K_TIME), ('flags', ML.K_FLAGS), ('state', ML.K_STATE),
                                    ('since', K_SINCE), ('count', K_COUNT), ('result', K_RESULT), ('gid', K_GP_ID), ('gval', K_GP_VAL))}
    when = _objectives(s)[0][STEP][0][0]
    out = {}

    t = s.text(ML.SEC)
    for job, (flags, state) in ((LAPTOP, DONE), (STEP, OPEN)):
        for key, v in ((ML.K_FLAGS, flags), (ML.K_STATE, state)):
            _, els = _array(t, ML.SEC, ML.K_ALL)
            row = next(x for x, y in els if ML._id(json.loads(t[x:y])[ML.K_ID]) == job)
            t = fl.splice(t, *fl.member(t, row, key), b'%d' % v)
    t = _append(t, *_array(t, ML.SEC, ML.K_ALL), [b'{"%s":%s,"%s":%d,"%s":0,"%s":2}' % (k['id'], _ref(KEYPAD), k['time'], when, k['flags'], k['state'])])
    a, els = _array(t, ML.SEC, ML.K_ACTIVE)
    have = {ML._id(json.loads(t[x:y])[ML.K_ID]): t[x:y] for x, y in els}
    rows = [r for h, r in have.items() if h != LAPTOP]
    rows += [b'{"%s":%s,"%s":0}' % (k['id'], _ref(h), k['since']) for h in (STEP, KEYPAD) if h not in have]
    out[ML.SEC] = _replace(t, a, els, rows)

    t = s.text(SEC_FLOW)
    a, els = _array(t, SEC_FLOW, K_CMDS)
    rows = {json.loads(t[x:y])[ML.K_ID]: t[x:y] for x, y in els}
    del rows[_s32(WAIT)]
    rows.update({_s32(h): b'{"%s":%d,"%s":1,"%s":%d}' % (k['id'], _s32(h), k['count'], k['result'], v) for h, v in STEPS.items()})
    out[SEC_FLOW] = _replace(t, a, els, [rows[i] for i in sorted(rows)])

    t = s.text(SEC_KNOW)
    a, els = _array(t, SEC_KNOW, KNOW_PATH[-1])
    rows = {json.loads(t[x:y])['$key']: t[x:y] for x, y in els}
    rows[FACT_KEY] = FACT
    out[SEC_KNOW] = _replace(t, a, els, [rows[i] for i in sorted(rows)])

    t = s.text(SEC_SCP)
    for key, wanted in ((K_BOOLS, BOOLS), (K_INTS, (INT,))):
        for h in wanted:
            a, els = _array(t, SEC_SCP, key)
            row = next((x for x, y in els if ML._id(json.loads(t[x:y])[K_GP_ID]) == h), None)
            if row is None:
                t = _append(t, a, els, [b'{"%s":%s,"%s":%s}' % (k['gid'], _ref(h), k['gval'], b'true' if key == K_BOOLS else b'%d' % BIT)])
            else:
                x, y = fl.member(t, row, K_GP_VAL)
                t = fl.splice(t, x, y, b'true' if key == K_BOOLS else b'%d' % (int(t[x:y]) | BIT))
    out[SEC_SCP] = t
    return out

def _expected(s):
    docs = {x: json.loads(s.text(x)) for x in SECTIONS}
    ao, flow, know, scp = (_payload(docs[x], x) for x in SECTIONS)
    by = {ML._id(e[ML.K_ID]): e for e in ao[ML.K_ALL]}
    by[LAPTOP].update({ML.K_FLAGS: 65, ML.K_STATE: 3})
    by[STEP].update({ML.K_FLAGS: 0, ML.K_STATE: 2})
    ao[ML.K_ALL].append({ML.K_ID: {'$data': '0x4af76bca'}, ML.K_TIME: by[STEP][ML.K_TIME], ML.K_FLAGS: 0, ML.K_STATE: 2})
    act = [e for e in ao[ML.K_ACTIVE] if ML._id(e[ML.K_ID]) != LAPTOP]
    for h in ('0x3a53e4f1', '0x4af76bca'):
        if not any(e[ML.K_ID]['$data'] == h for e in act):
            act.append({ML.K_ID: {'$data': h}, K_SINCE: 0})
    ao[ML.K_ACTIVE] = act
    flow[K_CMDS] = sorted([e for e in flow[K_CMDS] if e[ML.K_ID] != -84655014] + [
        {ML.K_ID: i, K_COUNT: 1, K_RESULT: v} for i, v in ((-1822076746, 136), (-1535630786, 0), (-16825134, 0), (1814725838, 0))],
        key=lambda e: e[ML.K_ID])
    know[KNOW_PATH[-1]] = sorted(know[KNOW_PATH[-1]] + [json.loads(FACT)], key=lambda e: int(e['$key'], 16))
    bools = {ML._id(e[K_GP_ID]): e for e in scp[K_BOOLS]}
    for h in BOOLS:
        if h in bools:
            bools[h][K_GP_VAL] = True
        else:
            scp[K_BOOLS].append({K_GP_ID: {'$data': '0x%08x' % h}, K_GP_VAL: True})
    mine = [e for e in scp[K_INTS] if ML._id(e[K_GP_ID]) == INT]
    if mine:
        mine[0][K_GP_VAL] += BIT
    else:
        scp[K_INTS].append({K_GP_ID: {'$data': '0x49fc2352'}, K_GP_VAL: BIT})
    return docs

def apply(b):
    s = fl.Save(b)
    state, can = look(s, b)
    if state == 'opened':
        return b, []
    if state != 'missed':
        raise fl.FeatureError('event_not_missed', state)
    if not can:
        raise fl.FeatureError('event_layout')
    new, want = _edit(s), _expected(s)
    if any(json.loads(new[x]) != want[x] for x in SECTIONS):
        raise fl.FeatureError('verify_failed')
    for sec, t in new.items():
        s.set_text(sec, t)
    out = s.build()
    s0, s2 = fl.Save(b), fl.Save(out)
    changed = {s0.index(x): t for x, t in new.items()}
    if [e[0] for e in s0.ents] != [e[0] for e in s2.ents] or len(s0.secs) != len(s2.secs) \
            or any(y != changed.get(n, x) for n, (x, y) in enumerate(zip(s0.secs, s2.secs))) or look(s2, out)[0] != 'opened':
        raise fl.FeatureError('verify_failed')
    return out, [{'what': 'missed_event', 'event': KEY, 'label': 'Re-offer: ' + NAME, 'name': NAME, 'mode': 'laptop',
                  'sections': [fl.hexid(x) for x in SECTIONS], 'experimental': True}]
