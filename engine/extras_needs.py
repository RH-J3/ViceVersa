# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json
import re

import featurelib as fl
import world

FEATURE = 'needs'
SEC = 0x46f14889
BASE = ('$0x24d043f2', fl.key(SEC), '$0x45a134ec')
TIMERS = {'lucia': '$0x539625d9', 'jason': '$0x2c2a78ac'}
NAME = {'lucia': 'Lucia', 'jason': 'Jason'}
K_TIME, K_TYPE = '$0x84e05b57', '$0xdc34ebfa'
CARDIO, STRENGTH, REST = 0, 1, (3, 4)
SLEEP, MEAL = 8, 9
HELD = {'hunger': (MEAL,), 'tired': (SLEEP,), 'fitness': (CARDIO, STRENGTH)}
HOUR = 3600
AHEAD = 315360000
FAR = AHEAD // 10
WINDOW = 72 * HOUR
TIME_MAX = 2 ** 31 - 1 - FAR
_INT = re.compile(rb'-?(?:0|[1-9][0-9]*)')

def clock(s):
    try:
        s_, e_ = fl.walk(s.text(world.SPAWN), *world._spawn(), world.LAST_TIME)
        raw = s.text(world.SPAWN)[s_:e_]
    except (fl.FeatureError, fl.money.SaveError, KeyError, IndexError, ValueError) as e:
        raise fl.FeatureError('needs_layout', 'clock') from e
    if not _INT.fullmatch(raw) or not 0 < int(raw) <= TIME_MAX - AHEAD:
        raise fl.FeatureError('needs_layout', 'clock')
    return int(raw)

def timers(t, who):
    bad = fl.FeatureError('needs_layout', who)
    try:
        a, z = fl.walk(t, *BASE, TIMERS[who])
        if t[a:a + 1] != b'[':
            raise bad
        out = []
        for es, ee in fl.elements(t, a):
            raw = bytes(t[es:ee])
            m = {k: (vs, ve) for k, vs, ve in fl.members(raw, 0)} if raw[:1] == b'{' else {}
            if set(m) != {K_TIME, K_TYPE} or not all(_INT.fullmatch(raw[x:y]) for x, y in m.values()):
                raise bad
            out.append({'type': int(raw[slice(*m[K_TYPE])]), 'time': int(raw[slice(*m[K_TIME])]), 'raw': raw,
                        'at': m[K_TIME], 'kind': m[K_TYPE]})
    except fl.FeatureError as e:
        raise bad from e
    except (KeyError, IndexError, ValueError) as e:
        raise bad from e
    kinds = [x['type'] for x in out]
    if any(kinds.count(k) != 1 for k in (SLEEP, MEAL)) or any(kinds.count(k) > 1 for k in (CARDIO, STRENGTH)):
        raise bad
    if bytes(t[a:z]) != b'[' + b','.join(x['raw'] for x in out) + b']':
        raise bad
    return (a, z), out

def held(now, rows):
    at = {x['type']: x['time'] for x in rows}
    return {part: all(at.get(k, 0) > now + FAR for k in kinds) for part, kinds in HELD.items()}

def read(b):
    s, out = fl.Save(b), []
    try:
        t, now, problem = s.text(SEC), clock(s), None
    except (fl.FeatureError, fl.money.SaveError):
        problem = 'needs_layout'
    for who in TIMERS:
        c = {'key': who, 'name': NAME[who], 'problem': problem, 'on': False, 'any': False}
        if not problem:
            try:
                h = held(now, timers(t, who)[1])
                c.update(h, on=all(h.values()), any=any(h.values()))
            except fl.FeatureError as e:
                c['problem'] = str(e)
        out.append(c)
    return {'feature': FEATURE, 'characters': out, 'risk': 'experimental'}

def _entry(rows, kind, time):
    x = next(r for r in rows if r['type'] == SLEEP)
    raw = x['raw']
    for (a, z), v in sorted(((x['at'], time), (x['kind'], kind)), reverse=True):
        raw = raw[:a] + b'%d' % v + raw[z:]
    return raw

def plan(now, rows, on):
    out = []
    for x in rows:
        k, to = x['type'], x['time']
        if on:
            if k in REST:
                continue
            if k in (CARDIO, STRENGTH, SLEEP, MEAL):
                to = to if to > now + FAR else now + AHEAD
        elif x['time'] > now + FAR and k in (CARDIO, STRENGTH, SLEEP, MEAL):
            to = now + WINDOW if k in (CARDIO, STRENGTH) else now
        a, z = x['at']
        out.append(x['raw'] if to == x['time'] else x['raw'][:a] + b'%d' % to + x['raw'][z:])
    if on:
        have = {x['type'] for x in rows}
        out += [_entry(rows, k, now + AHEAD) for k in (CARDIO, STRENGTH) if k not in have]
    return out

def apply(b, choice):
    if not isinstance(choice, dict) or not choice or set(choice) - set(TIMERS) or any(type(v) is not bool for v in choice.values()):
        raise fl.FeatureError('bad_request')
    s = fl.Save(b)
    try:
        t0 = s.text(SEC)
    except fl.money.SaveError as e:
        raise fl.FeatureError('needs_layout') from e
    now, t, log, want = clock(s), t0, [], {}
    for who, on in choice.items():
        (a, z), rows = timers(t, who)
        new = plan(now, rows, on)
        if new == [x['raw'] for x in rows]:
            continue
        was = held(now, rows)
        t = t[:a] + b'[' + b','.join(new) + b']' + t[z:]
        want[who] = [json.loads(x) for x in new]
        log.append({'what': 'world', 'feature': FEATURE, 'character': who, 'experimental': True,
                    'label': 'No hunger, tiredness or fitness loss (%s)' % NAME[who],
                    'from': 'on' if all(was.values()) else 'partly on' if any(was.values()) else 'off', 'to': 'on' if on else 'off'})
    if not log:
        return b, []
    exp = json.loads(t0)
    at = exp
    for k in BASE:
        at = at[k]
    for who, rows in want.items():
        at[TIMERS[who]] = rows
    if json.loads(t) != exp:
        raise fl.FeatureError('verify_failed')
    s.set_text(SEC, t)
    out = s.build()
    s0, s2 = fl.Save(b), fl.Save(out)
    mine = s0.index(SEC)
    if len(s0.secs) != len(s2.secs) or any(x != y for i, (x, y) in enumerate(zip(s0.secs, s2.secs)) if i != mine) or s2.text(SEC) != t:
        raise fl.FeatureError('verify_failed')
    for who, on in choice.items():
        rows = timers(t, who)[1]
        if plan(now, rows, on) != [x['raw'] for x in rows] or (all if on else any)(held(now, rows).values()) != on:
            raise fl.FeatureError('verify_failed')
    return out, log
