# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json

import featurelib as fl
import guns
import money
import socialposts

FEATURE = 'buckMeEarly'
MISSION, DONE_TAG = 0x07560abe, 0x070d18a9
CALL = 0x874dbb41
CHECKING, SAVINGS = 0x33d93b8c, 0x3cc125de
ACCOUNTS = (money.PENDING_ACCOUNT, 0xb26ad4a1, 0xc69422b2, 0xd16bd277)
SAVINGS_BOX = 0xcfefdcf1
AWARD = 0x966fbee4
UNLOCKS = {0xac89b6e5: 6, 0xeaf13728: 6, 0x64b18256: 6}
SILVER_UNLOCK = (0x33894998, 11)
TAGS_ON, TAGS_OFF = (0xa33185e6, 0x4ff329d8), (0x093ceff4, 0xa552585c)
STEP = 0xc65226f6
STILL_OPEN = (0x371ec5a8, 0x7d86f455)
SEC_BLOCK, K_BLOCK, K_BLOCK_ID = 0xd7bab5ff, '$0x8bd0696d', '$0xe30a73b2'
BLOCKED = (0x4310dc1c, 0x82ef0588, 0xefce5f45, 0xfe1afbde)
SEC_PHONE, K_PHONES, K_PHONE_ID, K_APPS = 0x96f1a1c3, '$0x30aa3b16', '$0xdba48883', '$0x13964c2c'
PHONES = (0x87435872, 0x1786051b)
APPS = 1 | 8 | 2048
_BAD = (money.SaveError, fl.FeatureError, ValueError, KeyError, IndexError, TypeError, AttributeError, StopIteration)

def _objects(t, *path):
    ls, le = fl.walk(t, *path)
    els = fl.elements(t, ls)
    if not socialposts._compact(t, (ls, le), els):
        raise fl.FeatureError('layout_changed')
    return (ls, le), [(bytes(t[a:z]), json.loads(bytes(t[a:z]))) for a, z in els]

def _script(sec, key):
    return socialposts.SCRIPT, fl.key(sec), socialposts.INNER, key

def _apps(t):
    ls, _ = fl.walk(t, *_script(SEC_PHONE, K_PHONES))
    out = {}
    for a, _ in fl.elements(t, ls):
        who = int(json.loads(bytes(t[slice(*fl.member(t, a, K_PHONE_ID))]))['$data'], 16)
        if who in PHONES:
            span = fl.member(t, a, K_APPS)
            if who in out or not bytes(t[slice(*span)]).isdigit():
                raise fl.FeatureError('layout_changed')
            out[who] = (span, int(t[slice(*span)]))
    if set(out) != set(PHONES):
        raise fl.FeatureError('layout_changed')
    return out

def _tags(s):
    return _objects(s.text(socialposts.SEC_TAGS), socialposts.CODE, fl.key(socialposts.SEC_TAGS), socialposts.K_ACTIVE_TAGS)

def _look(s):
    import storyfixes as sf
    import weaponunlocks
    records, ch = socialposts._records(s), socialposts.chapter(s)
    tag_ids = [socialposts._id(o[socialposts.K_TAG_ID]) for _, o in _tags(s)[1]]
    _, invs = guns._inventories(s.text(money.SEC_INV))
    views = {who: guns._view(invs[nth], who) for who, _, nth in guns.CHARACTERS}
    first = next(who for who, _, nth in guns.CHARACTERS if nth == 0)
    items = {who: [r['item'] for r in v['rows']] for who, v in views.items()}
    new = {box for box, _, _ in money.CHECKING_BOXES} | set(ACCOUNTS) | {SAVINGS_BOX}
    apps = {who: v for who, (_, v) in _apps(s.text(SEC_PHONE)).items()}
    out = {'views': views, 'invs': invs, 'first': first, 'state': 'other'}
    if records is None or ch is None:
        return out
    if MISSION in records or DONE_TAG in tag_ids or TAGS_ON[0] in tag_ids or any(new & set(x) for x in items.values()):
        out['state'] = 'has'
        return out
    _, _, cmds, nodes = sf._lists(s.text(sf.SEC))
    active = {c[0] & fl.M32: c[1:3] for c in cmds}
    done = {n[0] & fl.M32 for n in nodes}
    blocked = [int(o[K_BLOCK_ID]['$data'], 16) for _, o in _objects(s.text(SEC_BLOCK), *_script(SEC_BLOCK, K_BLOCK))[1]]
    found, _ = weaponunlocks._lists(s)
    awards = [guns._award_ids(invs[nth], missing_ok=True) for _, _, nth in guns.CHARACTERS]
    if (ch[0] == 1 and not ch[1]
            and all(active.get(x) == (1, 0) and x not in done for x in (STEP,) + STILL_OPEN)
            and all(tag_ids.count(x) == 1 for x in TAGS_OFF) and not set(TAGS_ON) & set(tag_ids)
            and all(blocked.count(x) == 1 for x in BLOCKED) and len(blocked) > len(BLOCKED)
            and all(not v & APPS for v in apps.values())
            and all(x in found and found[x][2] == 0 for x in list(UNLOCKS) + [SILVER_UNLOCK[0]])
            and all(aw and AWARD not in aw[0] for aw in awards)
            and all(items[first].count(x) == 1 for x in (CHECKING, SAVINGS))):
        out['state'] = 'soon' if CALL in tag_ids else 'open'
    return out

def read(b):
    try:
        state = _look(fl.Save(b))['state']
    except _BAD:
        return None
    n, tiers = 0, []
    for t, (_, _, cap) in zip(money.TIERS, money.CHECKING_BOXES):
        n += cap
        tiers.append({'tier': t, 'max': n})
    return {'state': state, 'tiers': tiers if state == 'open' else []}

def _inventory(s, look, tier):
    v = look['views'][look['first']]
    row = {r['item']: r['guid'] for r in v['rows'] if r['item'] in (CHECKING, SAVINGS)}
    bank = {(r['parent_guid'], r['slot']) for r in v['rows'] if r['item'] in (CHECKING, SAVINGS)}
    if len(bank) != 1 or next(iter(bank))[1] != money.BANKS_SLOT:
        raise fl.FeatureError('layout_changed')
    bank = next(iter(bank))[0]
    boxes = [(row[CHECKING], box, money.BOX_SLOT, False) for box, _, _ in money.CHECKING_BOXES[:money.TIERS.index(tier) + 1]]
    rows = boxes + [(bank, a, money.BANKS_SLOT, False) for a in ACCOUNTS[:3]]
    rows += [(row[SAVINGS], SAVINGS_BOX, money.BOX_SLOT, False), (bank, ACCOUNTS[3], money.BANKS_SLOT, False)]
    plans = {who: {'rows': rows if who == look['first'] else [], 'off': [], 'awards': [AWARD]} for who in look['views']}
    return guns._write_kits(s.text(money.SEC_INV), look['invs'], look['views'], plans)[0]

def _tag_text(t, chunks, span):
    keep = [raw for raw, o in chunks if socialposts._id(o[socialposts.K_TAG_ID]) not in TAGS_OFF]
    model = next(raw for raw, o in chunks if socialposts._id(o[socialposts.K_TAG_ID]) == TAGS_OFF[0])
    old = b'0x%08x' % TAGS_OFF[0]
    if model.count(old) != 1:
        raise fl.FeatureError('layout_changed')
    return socialposts._rewrite(t, [(span, keep + [model.replace(old, b'0x%08x' % x) for x in TAGS_ON])])

def _step_text(t):
    import storyfixes as sf
    cs, ns, cmds, nodes = sf._lists(t)
    x = sf._s32(STEP)
    if not sf._sorted_unique([c[0] for c in cmds]) or not sf._sorted_unique([n[0] for n in nodes]):
        raise fl.FeatureError('layout_changed')
    done = {n[0]: bytes(t[slice(*n[1])]) for n in nodes}
    done[x] = b'{"%s":%d}' % (sf.K_ID.encode(), x)
    return socialposts._rewrite(t, [((cs, fl.value_end(t, cs)), [bytes(t[slice(*c[3])]) for c in cmds if c[0] != x]),
                                    ((ns, fl.value_end(t, ns)), [done[k] for k in sorted(done)])])

def _expected(s):
    import storyfixes as sf
    docs = {h: json.loads(bytes(s.text(h))) for h in (socialposts.SEC_TAGS, SEC_BLOCK, SEC_PHONE, sf.SEC)}
    d = docs[socialposts.SEC_TAGS][socialposts.CODE][fl.key(socialposts.SEC_TAGS)]
    k, i = socialposts.K_ACTIVE_TAGS, socialposts.K_TAG_ID
    gone = next(e for e in d[k] if socialposts._id(e[i]) == TAGS_OFF[0])
    d[k] = [e for e in d[k] if socialposts._id(e[i]) not in TAGS_OFF] + [dict(gone, **{i: {'$data': '0x%08x' % x}}) for x in TAGS_ON]
    d = docs[SEC_BLOCK][socialposts.SCRIPT][fl.key(SEC_BLOCK)][socialposts.INNER]
    d[K_BLOCK] = [e for e in d[K_BLOCK] if int(e[K_BLOCK_ID]['$data'], 16) not in BLOCKED]
    for p in docs[SEC_PHONE][socialposts.SCRIPT][fl.key(SEC_PHONE)][socialposts.INNER][K_PHONES]:
        if int(p[K_PHONE_ID]['$data'], 16) in PHONES:
            p[K_APPS] |= APPS
    d = docs[sf.SEC][sf.SCRIPT][fl.key(sf.SEC)][sf.INNER][sf.K_FLOW]
    x = sf._s32(STEP)
    d[sf.K_CMDS] = [e for e in d[sf.K_CMDS] if e[sf.K_ID] != x]
    d[sf.K_NODES] = sorted(d[sf.K_NODES] + [{sf.K_ID: x}], key=lambda e: e[sf.K_ID])
    return docs

def apply(b, choice):
    import storyfixes as sf
    import weaponunlocks
    if not isinstance(choice, dict) or set(choice) - {'experimental', 'tier'} or choice.get('tier') not in money.TIERS:
        raise fl.FeatureError('bad_request')
    if choice.get('experimental') is not True:
        raise fl.FeatureError('experimental_off', 'opening BuckMe early is experimental')
    tier = choice['tier']
    s = fl.Save(b)
    try:
        look = _look(s)
    except _BAD as e:
        raise fl.FeatureError('layout_changed') from e
    if look['state'] != 'open':
        raise fl.FeatureError('fix_not_applicable', detail=look['state'])
    want = _expected(s)
    inv = _inventory(s, look, tier)
    s.set_text(money.SEC_INV, inv)
    span, chunks = _tags(s)
    s.set_text(socialposts.SEC_TAGS, _tag_text(s.text(socialposts.SEC_TAGS), chunks, span))
    t = s.text(SEC_BLOCK)
    span, chunks = _objects(t, *_script(SEC_BLOCK, K_BLOCK))
    s.set_text(SEC_BLOCK, socialposts._rewrite(t, [(span, [raw for raw, o in chunks if int(o[K_BLOCK_ID]['$data'], 16) not in BLOCKED])]))
    t = s.text(SEC_PHONE)
    for (a, z), old in sorted(_apps(t).values(), reverse=True):
        t = fl.splice(t, a, z, b'%d' % (old | APPS))
    s.set_text(SEC_PHONE, t)
    s.set_text(sf.SEC, _step_text(s.text(sf.SEC)))
    mid = s.build()
    s2 = fl.Save(mid)
    found, lists = weaponunlocks._lists(s2)
    states = dict(list(UNLOCKS.items()) + ([SILVER_UNLOCK] if tier != money.TIERS[0] else []))
    out = weaponunlocks._write(mid, s2, {u: found[u] + (n,) for u, n in states.items()}, lists)
    s0, s3 = fl.Save(b), fl.Save(out)
    touched = {s0.index(h) for h in want} | {s0.index(money.SEC_INV)} | {found[u][0] for u in states}
    if [e[0] for e in s0.ents] != [e[0] for e in s3.ents] or len(s0.secs) != len(s3.secs) \
            or any(x != y for n, (x, y) in enumerate(zip(s0.secs, s3.secs)) if n not in touched) \
            or any(json.loads(bytes(s3.text(h))) != d for h, d in want.items()) or s3.text(money.SEC_INV) != inv:
        raise fl.FeatureError('verify_failed')
    bank = [x for x in money.scan(out)['items'] if x['kind'] == 'bank']
    limit = sum(c[2] for c in money.CHECKING_BOXES[:money.TIERS.index(tier) + 1])
    if len(bank) != 1 or (bank[0]['tier'], bank[0]['max'], bank[0]['value']) != (tier, limit, 0) or _look(s3)['state'] != 'has':
        raise fl.FeatureError('verify_failed')
    return out, [{'what': 'story_fix', 'step': FEATURE, 'label': 'BuckMe and RydeMe opened early (experimental)', 'from': '',
                  'to': '$%s limit' % format(limit, ','), 'bytes': len(out) - len(b)}]
