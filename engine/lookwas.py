# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import contextlib
import contextvars
import functools
import hashlib
import math

import charlooks as L
import featurelib as fl
import lookkits as LK
import lookmend as M
import money

GOES = ('head', 'eyes', 'hands', 'feet', 'hair', 'brows', 'lashes')
MAYBE = 6
CLEAR = 3.0
ENOUGH = 10.0
NOTHING = 8.0
KEPT = 8

_SEEN = contextvars.ContextVar('lookwas_seen', default=None)

@contextlib.contextmanager
def scope(seen):
    token = _SEEN.set(seen)
    try:
        yield
    finally:
        _SEEN.reset(token)

@functools.lru_cache(None)
def _own(who):
    return frozenset(L.C.OWN[who]) | {k for kits in M.PLACES[who].values() for k in kits.split()}

def pieces(who, p):
    return {k: L.ROLES.get(k) or LK.role(k) for g in L.GROUPS for k, _ in p[g] if k not in _own(who)}

@functools.lru_cache(None)
def _people(who):
    looks = {pid: pieces(who, p) for (w, pid), p in L.PRESETS.items() if w == who and pid != 'own'}
    count = {}
    for kits in looks.values():
        for k in kits:
            count[k] = count.get(k, 0) + 1
    return (looks, {k: math.log2(len(looks) / n) for k, n in count.items()},
            {k for k in count if L._bkind(who, k) or k in L.SLIDER_KITS})

def traces(t, who):
    held = {k for slot, (_, kits) in L._slots(t, who).items() if slot in (*M.FACE_SLOTS, L.WORN) for k, _ in kits or ()}
    try:
        cache = L.worn_state(t, who)['cache']
        held |= {L._kitid(e) for e in (cache[1] if cache else ())}
    except fl.FeatureError:
        pass
    known = _people(who)[1]
    return {k for k in held if k not in _own(who) and (k in known or LK.role(k))}

def _weigh(who, left, p, kits=None):
    looks, weight, sold = _people(who)
    kits = pieces(who, p) if kits is None else kits
    w = lambda k: weight.get(k, math.log2(len(looks)))
    hits = [k for k in left if k in kits]
    against = sum(w(k) for k in left if k not in kits and k not in sold)
    gone = sum(w(k) for k, role in kits.items() if k not in left and role not in GOES and M.place(who, k) != M.AT['colour'])
    face = {k for g in ('face', 'hair') for k, _ in p[g]}
    yes = sum(w(k) for k in hits)
    return yes - gone / 2 - 2 * against, yes, against, [w(k) for k in hits if k in face and k not in sold], gone

def told(who, left):
    rows = [(_weigh(who, left, L.PRESETS[(who, pid)], kits), L.PRESETS[(who, pid)])
            for pid, kits in _people(who)[0].items() if not left.isdisjoint(kits)]
    rows.sort(key=lambda r: -r[0][0])
    near = [p for r, p in rows if r[0] > 0 and r[0] > rows[0][0][0] - CLEAR]
    if not near:
        return None, []
    _, yes, against, face, _ = rows[0][0]
    return near[0] if len(near) == 1 and len(face) > 1 and sum(face) >= ENOUGH and against <= yes / 2 else None, near

def theirs(t, who):
    left = traces(t, who)
    looks, _, sold = _people(who)
    near = set().union(*(looks[p['id']] for p in told(who, left)[1]))
    return {k for k in left if k not in sold or k in near}

def shown(who, left):
    heads = {k for k in left if (L.ROLES.get(k) or LK.role(k)) == 'head'}
    if not heads:
        return None
    rows = [(_weigh(who, left, L.PRESETS[(who, pid)], kits), L.PRESETS[(who, pid)])
            for pid, kits in _people(who)[0].items() if not heads.isdisjoint(kits)]
    best, like = max(rows, key=lambda r: r[0][0], default=(None, None))
    if like and not best[2]:
        return like
    p = {g: [[k, L.BASE] for k in sorted(left) if L.group_of(who, k) == g] for g in L.GROUPS}
    taken = {M.place(who, k) for g in L.GROUPS for k, _ in p[g]} - {None}
    for g in L.GROUPS if like else ():
        p[g] += [list(x) for x in like[g] if x[0] not in left and M.place(who, x[0]) not in taken]
    for at in () if like else ('brows', 'lashes', 'colour'):
        kit = M.LOOK[who].get(M.AT[at])
        if M.AT[at] not in taken and kit and L.group_of(who, kit):
            p[L.group_of(who, kit)].append([kit, L.BASE])
    return _made(who, p, like)

def fits(who, left, p, near):
    _, yes, against, _, gone = _weigh(who, left, p)
    if not left:
        return near and gone <= NOTHING
    return yes > 0 and against <= yes / 2 and gone <= 3 * yes

def of(t, who):
    try:
        p = M.person(t, who)
    except fl.FeatureError:
        return None
    recs = L.records(t, who)
    held = {k for _, _, kits in recs for k, _ in kits or ()}
    q = L._preset(who, L.now(who, recs) or '')
    if q and q['id'] != 'own' and {k for k, _ in q['face'] if k not in _own(who)} <= held:
        return q
    return _made(who, p, q if q and q['id'] != 'own' else None)

def others(saves, who):
    out = {}
    for path, near in saves:
        try:
            b = path.read_bytes()
            p = of(fl.Save(b).text(L.LOOKS), who) if b[:4] == b'JSAV' else None
        except (OSError, fl.FeatureError, money.SaveError, ValueError, KeyError, IndexError, TypeError):
            continue
        if p:
            old = out.get(p['id'])
            out[p['id']] = (p, near or bool(old and old[1]))
            if len(out) == KEPT:
                break
    return list(out.values())

def _made(who, p, like=None):
    p = {**{g: p[g] for g in L.GROUPS}, 'name': like['name'] if like else '', 'model': '', 'who': who, 'src': 'game', 'outfit': [], 'like': like}
    p['id'] = 'was_' + hashlib.sha1(','.join(k for g in L.GROUPS for k, _ in p[g]).encode()).hexdigest()[:10]
    p['worn'] = [x for x in L.worn_of(p) if x[0] not in L.C.OWN[who]]
    return p

def emptied(t, who):
    return not any(L.group_of(who, k) for slot, (_, kits) in L._slots(t, who).items() if slot in M.FACE_SLOTS
                   for k, _ in kits or ())

def _one(p):
    return {'maybe': [p]} if p.get('whole') or p.get('rawworn') else {'look': p, 'sure': True}

def guess(t, who):
    if L.records(t, who):
        return None
    left = traces(t, who)
    p = shown(who, left)
    if p:
        return _one(p)
    was, near = told(who, left)
    score = lambda p: _weigh(who, left, p)[0]
    seen = _SEEN.get()
    for p, close in seen(who) if seen else ():
        if (fits(who, left, p, close) or not left and close and emptied(t, who)) and not (near and score(p) <= score(near[0]) - CLEAR):
            return _one(p)
    if was:
        return _one(was)
    return {'maybe': near} if 0 < len(near) <= MAYBE else None

def put(b, t, who):
    got = guess(t, who)
    if not got or not got.get('sure'):
        return None
    p = got['look']
    hair = {k for slot, (_, kits) in L._slots(t, who).items() if slot in M.FACE_SLOTS for k, _ in kits or ()
            if M.place(who, k) == M.AT['style']}
    keeps = hair.isdisjoint(k for k, _ in p['hair']) if hair else 'like' not in p and 'style' in M.bought(b, who)
    return p, [g for g in L.GROUPS if p[g] and not (g == 'hair' and keeps)]

def said(t, who):
    got = guess(t, who)
    if not got:
        return None
    one = lambda p: {k: (p if 'like' not in p else p['like'] or {'id': ''}).get(k, '') for k in ('id', 'name')}
    return {**one(got['look']), 'sure': True} if got.get('sure') else {'maybe': [one(p) for p in got['maybe']]}
