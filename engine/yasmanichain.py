# Save Garage - Copyright (C) 2026 Save Garage contributors - GNU GPL v3; see LICENSE.
# Based on Vice Custom by NexusRisen (https://github.com/NexusRisen/Vice-Custom, GPL-3.0).
import json
import re

import featurelib as fl
import moseslist as ML
import moseslost as MO
import safehouse as SH
import socialposts as SP

KEY = 'yasmaniChain'
NAME = 'Yasmani’s jewelry jobs stuck after losing the Buffalo Skull Chain'
CHAIN, LIST, RING, NECKLACE = 0x65a2b791, 0xced3fece, 0xd0cc1095, 0x190fe06e
TAG = 0x9bdfcf6a
DONE = (1089, 3)
CHAIN_OPEN, LIST_OPEN = (0, 2), (1024, 2)
SF_OPEN, SF_DONE = 256, 448
SEC_INV, K_INVS = 0xd3f59a5e, '$0x789bdd41'
ITEM = 0xc1b6e209
_HELD = re.compile(rb'(?<![0-9-])(?:%d|%d)(?![0-9])' % (ITEM, ITEM - (1 << 32)))
SECTIONS = (ML.SEC, MO.SEC_DISC, SP.SEC_TAGS)

def _look(s):
    try:
        ao = MO._payload(json.loads(s.text(ML.SEC)), ML.SEC)
        disc = MO._payload(json.loads(s.text(MO.SEC_DISC)), MO.SEC_DISC)
        tags = SH._tag_list(s.text(SP.SEC_TAGS), (TAG,))[2]
        rows = [(ML._id(e[ML.K_ID]), (e[ML.K_FLAGS], e[ML.K_STATE])) for e in ao[ML.K_ALL]]
        active = [ML._id(e[ML.K_ID]) for e in ao[ML.K_ACTIVE]]
        flags = [e[MO.K_SF] for e in disc[MO.K_FLAGSTATE] if ML._id(e[MO.K_LOC]) == LIST]
        places = [[ML._id(e) for e in disc[k]] for k in (MO.K_DISCOVERED, MO.K_ORDER)]
        inv = s.text(SEC_INV)
        held = bool(_HELD.search(inv, *fl.walk(inv, fl.CODE, fl.key(SEC_INV), K_INVS)))
    except (fl.money.SaveError, fl.FeatureError, ValueError, KeyError, IndexError, TypeError):
        return None
    jobs = {i: [v for h, v in rows if h == i] for i in (CHAIN, LIST, RING, NECKLACE)}
    if any(len(v) > 1 for v in jobs.values()):
        return 'unknown'
    if TAG in tags or jobs[CHAIN] == [DONE]:
        return 'done'
    if not jobs[LIST] or not jobs[CHAIN]:
        return 'not_reached'
    if jobs[RING] != [DONE] or jobs[NECKLACE] != [DONE]:
        return 'open'
    if jobs[CHAIN] != [CHAIN_OPEN] or jobs[LIST] != [LIST_OPEN] or active.count(CHAIN) != 1 or active.count(LIST) != 1 \
            or flags != [SF_OPEN] or any(p.count(LIST) > 1 for p in places):
        return 'open'
    return 'held' if held else 'stuck'

def read_fix(s):
    state = _look(s)
    if state is None:
        return None
    return {'key': KEY, 'name': NAME, 'state': state, 'canFix': state == 'stuck', 'status': 'reported'}

def _without(t, sec, k, gone):
    a = MO._array(t, sec, k)
    els = fl.elements(t, a)
    if not SP._compact(t, (a, els[-1][1] + 1 if els else a + 2), els):
        raise fl.FeatureError('layout_changed')
    if not els:
        return t
    return fl.splice(t, a, els[-1][1] + 1, b'[' + b','.join(t[x:y] for x, y in els if not gone(json.loads(t[x:y]))) + b']')

def _edit(s):
    t = s.text(ML.SEC)
    for job in (CHAIN, LIST):
        n, _ = MO._find(t, MO._array(t, ML.SEC, ML.K_ALL), ML.K_ID, job)
        for k, value in zip((ML.K_FLAGS, ML.K_STATE), DONE):
            t = MO._set(t, fl.elements(t, MO._array(t, ML.SEC, ML.K_ALL))[n][0], k, value)
    t = _without(t, ML.SEC, ML.K_ACTIVE, lambda e: ML._id(e[ML.K_ID]) in (CHAIN, LIST))
    d = s.text(MO.SEC_DISC)
    n, els = MO._find(d, MO._array(d, MO.SEC_DISC, MO.K_FLAGSTATE), MO.K_LOC, LIST)
    d = MO._set(d, els[n][0], MO.K_SF, SF_DONE)
    for k in (MO.K_DISCOVERED, MO.K_ORDER):
        d = _without(d, MO.SEC_DISC, k, lambda e: ML._id(e) == LIST)
    return {ML.SEC: t, MO.SEC_DISC: d, SP.SEC_TAGS: SH._tags_text(s.text(SP.SEC_TAGS), {'tagsOut': [], 'tagsIn': [TAG]})}

def _expected(s):
    docs = {x: json.loads(s.text(x)) for x in (ML.SEC, MO.SEC_DISC)}
    ao, disc = (MO._payload(docs[x], x) for x in (ML.SEC, MO.SEC_DISC))
    for e in ao[ML.K_ALL]:
        if ML._id(e[ML.K_ID]) in (CHAIN, LIST):
            e[ML.K_FLAGS], e[ML.K_STATE] = DONE
    ao[ML.K_ACTIVE] = [e for e in ao[ML.K_ACTIVE] if ML._id(e[ML.K_ID]) not in (CHAIN, LIST)]
    for e in disc[MO.K_FLAGSTATE]:
        if ML._id(e[MO.K_LOC]) == LIST:
            e[MO.K_SF] = SF_DONE
    for k in (MO.K_DISCOVERED, MO.K_ORDER):
        disc[k] = [e for e in disc[k] if ML._id(e) != LIST]
    return docs

def apply(b):
    s = fl.Save(b)
    state = _look(s)
    if state is None:
        raise fl.FeatureError('layout_changed')
    if state == 'done':
        return b, []
    if state != 'stuck':
        raise fl.FeatureError('fix_not_applicable', detail=state)
    want, new = _expected(s), _edit(s)
    if any(json.loads(new[x]) != want[x] for x in want):
        raise fl.FeatureError('verify_failed')
    for sec, t in new.items():
        s.set_text(sec, t)
    out = s.build()
    s0, s2 = fl.Save(b), fl.Save(out)
    changed = {s0.index(x): t for x, t in new.items()}
    if [e[0] for e in s0.ents] != [e[0] for e in s2.ents] or len(s0.secs) != len(s2.secs) \
            or any(y != changed.get(n, x) for n, (x, y) in enumerate(zip(s0.secs, s2.secs))) or _look(s2) != 'done':
        raise fl.FeatureError('verify_failed')
    return out, [{'what': 'story_fix', 'fix': KEY, 'label': 'Story fix: ' + NAME, 'name': NAME, 'from': 'stuck', 'to': 'done'}]
