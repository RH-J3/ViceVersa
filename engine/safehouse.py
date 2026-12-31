# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json

import featurelib as fl
import money
import socialposts as sp
import storyfixes as sf

FEATURE = 'safehouse'

PROPERTY = 0x85e736e9

SEC_INV = 0xd3f59a5e
PROPERTY_STORAGE = money.joaat('property_storage')

SEC_ESTATE = 0xe576e2f2
K_ELIST = '$0xb75e2e50'
K_EKEY, K_EFLAG, K_EOWNER = '$key', '$0x67d26872', '$0x8c060170'
ESTATE = 0x4fdf20e8

TAG_CH1 = 0x01612dbb
TAGS_OUT = (0x98175b29, TAG_CH1, 0x63f7f2eb, 0x35c1167e, 0x47b03a5c,
            0xb09393b7, 0xf09324e6,
            0xfa118c2a)
TAG_NO_ENCLOSURE = 0xfa118c2a
TAG_HOUSE = 0xb580be59
TAGS_IN = (TAG_HOUSE, 0x8ebfa702, 0x3aa9d384)
K_TAG_V1, K_TAG_V2 = '$0xc4a17a2d', '$0x75ccd129'
FLOW_CH5 = 0xb1392fe7
SEC_BLOCK = 0xd7bab5ff
K_BLOCKED, K_BLOCK_ID, K_BLOCK_V = '$0x8bd0696d', '$0xe30a73b2', '$0x7b3860a4'
DOLORES = 0x56c6f22d
SEC_DISC = 0x940e954d
K_DISCOVERED = fl.key('Discovered')
HOMES = {
    'motel': {'name': 'Starlet Motel', 'property': 0x2bfc1c7d, 'place': 0x25dab739,
              'out': (0x4ab0cc3b, 0xbcffdae5), 'in': (0xcea793f5,)},
    'bayside': {'name': 'Bayside Apartment', 'property': 0x3bbf01dd, 'place': 0x33d5374f,
                'out': (0x623a5515, 0x8f7df0dd, 0xacae497f, 0xbd58c8d0), 'in': (0x3ea0bcf4, 0xa78e2e2a, 0xad3e3f7c)},
    'yhotel': {'name': 'Y Hotel', 'property': 0x5c9c70e7, 'place': 0x23901020, 'out': (0x6438779e,),
               'in': (0x4b1e07e7, 0x620e5937, 0xee2e5e91)},
}
STORY_LEAVES = (0x98175b29, 0xb09393b7, 0xf09324e6, 0xfa118c2a, 0x4ab0cc3b, 0xbcffdae5, 0x623a5515, 0x8f7df0dd, 0xacae497f,
                0xbd58c8d0, 0x6438779e, 0xcea793f5, 0xa78e2e2a, 0xad3e3f7c)
ALL_TAGS = TAGS_OUT + TAGS_IN + tuple(x for h in HOMES.values() for x in h['out'] + h['in'])
ALL_HOMES = ((PROPERTY, ESTATE),) + tuple((h['property'], h['place']) for h in HOMES.values())
STORY_END = {0x9530ab91, 0x96f9a142, 0x9fd04b65}

def _owns_property(b, prop=PROPERTY):
    try:
        inv = fl.Save(b).text(SEC_INV)
    except Exception:
        return False
    return any(form in inv for form in {b'%d' % prop, b'%d' % (prop - (1 << 32) if prop >> 31 else prop)})

def _has_property_storage(b):
    try:
        inv = fl.Save(b).text(SEC_INV)
    except Exception:
        return False
    return any(form in inv for form in (b'%d' % PROPERTY_STORAGE, b'%d' % (PROPERTY_STORAGE - (1 << 32))))

def _estate_row(t, place=ESTATE):
    try:
        lst, _ = fl.walk(t, fl.CODE, fl.key(SEC_ESTATE), K_ELIST)
    except Exception:
        return None, None
    want = b'"0x%08x"' % place
    for es, _ee in fl.elements(t, lst):
        members = {k: (vs, ve) for k, vs, ve in fl.members(t, es)}
        if K_EKEY not in members:
            continue
        ks, ke = members[K_EKEY]
        if t[ks:ke] != want:
            continue
        if K_EFLAG not in members:
            raise fl.FeatureError('layout_changed')
        vs, ve = members[K_EFLAG]
        tok = t[vs:ve]
        if tok not in (b'0', b'1'):
            raise fl.FeatureError('layout_changed')
        return int(tok), (vs, ve)
    return None, None

def estate_on(b, place=ESTATE):
    try:
        flag, _ = _estate_row(fl.Save(b).text(SEC_ESTATE), *(() if place == ESTATE else (place,)))
    except Exception:
        return False
    return flag == 1

def _tag_list(t, once=TAGS_OUT + TAGS_IN):
    try:
        span = fl.walk(t, fl.CODE, fl.key(sp.SEC_TAGS), sp.K_ACTIVE_TAGS)
        els = fl.elements(t, span[0])
        ids = [sp._id(json.loads(t[x:y]).get(sp.K_TAG_ID)) for x, y in els]
    except (money.SaveError, ValueError, KeyError, IndexError, AttributeError, TypeError) as e:
        raise fl.FeatureError('safehouse_layout') from e
    if not els or None in ids or not sp._compact(t, span, els) or any(ids.count(h) > 1 for h in once):
        raise fl.FeatureError('safehouse_layout')
    return span, els, ids

def _blocked_list(t):
    try:
        span = fl.walk(t, sp.SCRIPT, fl.key(SEC_BLOCK), sp.INNER, K_BLOCKED)
        els = fl.elements(t, span[0])
        ids = [sp._id(json.loads(t[x:y]).get(K_BLOCK_ID)) for x, y in els]
    except (money.SaveError, ValueError, KeyError, IndexError, AttributeError, TypeError) as e:
        raise fl.FeatureError('safehouse_layout') from e
    if None in ids or not sp._compact(t, span, els) or ids.count(DOLORES) > 1:
        raise fl.FeatureError('safehouse_layout')
    return span, els, ids

def _step5(t):
    try:
        cmds_s, nodes_s, cmds, nodes = sf._lists(t)
    except (money.SaveError, ValueError, KeyError, IndexError) as e:
        raise fl.FeatureError('safehouse_layout') from e
    fid = sp._signed(FLOW_CH5)
    c, n = [x[0] for x in cmds].count(fid), [x[0] for x in nodes].count(fid)
    if c + n > 1 or nodes_s < cmds_s:
        raise fl.FeatureError('safehouse_layout')
    return 'active' if c else 'finished' if n else 'absent'

def _plan(s):
    tags = _tag_list(s.text(sp.SEC_TAGS))[2]
    return {'tagsOut': [h for h in TAGS_OUT if h in tags], 'tagsIn': [h for h in TAGS_IN if h not in tags],
            'step': _step5(s.text(sp.SEC_FLOW)) == 'active',
            'dolores': DOLORES in _blocked_list(s.text(SEC_BLOCK))[2]}

def house_state(b):
    try:
        s = fl.Save(b)
        tags = _tag_list(s.text(sp.SEC_TAGS))[2]
        if TAG_CH1 in tags:
            return 'chapter1'
        records = sp._records(s)
        if records is None:
            return 'unknown'
        if not STORY_END <= records:
            return 'story'
        return 'burnt' if any(_plan(s).values()) else 'standing'
    except Exception:
        return 'unknown'

def enclosure_missing(b):
    try:
        plan = _plan(fl.Save(b))
    except Exception:
        return False
    return plan == {'tagsOut': [TAG_NO_ENCLOSURE], 'tagsIn': [], 'step': False, 'dolores': False}

def read(b):
    owned = _owns_property(b)
    on = estate_on(b)
    try:
        has_row = _estate_row(fl.Save(b).text(SEC_ESTATE))[1] is not None
    except Exception:
        has_row = False
    house = house_state(b)
    there = house in ('chapter1', 'standing')
    return {'owned': owned, 'estateOn': on, 'house': house,
            'restorable': _has_property_storage(b) and has_row and (there or house == 'burnt'),
            'alreadyRestored': owned and on and there,
            'enclosureMissing': owned and on and house == 'burnt' and enclosure_missing(b), 'homes': homes(b),
            'undo': undoable(b)}

def _switch_estate_on(b, place=ESTATE, to=1):
    s = fl.Save(b)
    try:
        t0 = s.text(SEC_ESTATE)
    except Exception as e:
        raise fl.FeatureError('safehouse_not_restorable') from e
    flag, span = _estate_row(t0, place)
    if span is None:
        raise fl.FeatureError('safehouse_not_restorable')
    if flag == to:
        return b, False
    vs, ve = span
    t = t0[:vs] + b'%d' % to + t0[ve:]
    flag2, span2 = _estate_row(t, place)
    if flag2 != to or span2 != span:
        raise fl.FeatureError('verify_failed')
    d0, d1 = fl.payload(t0, SEC_ESTATE), fl.payload(t, SEC_ESTATE)
    rows0, rows1 = d0.get(K_ELIST), d1.get(K_ELIST)
    if not isinstance(rows0, list) or len(rows0) != len(rows1):
        raise fl.FeatureError('verify_failed')
    changed_rows = [i for i, (a, c) in enumerate(zip(rows0, rows1)) if a != c]
    if len(changed_rows) != 1:
        raise fl.FeatureError('verify_failed')
    r0, r1 = rows0[changed_rows[0]], rows1[changed_rows[0]]
    if r0.get(K_EKEY) != '0x%08x' % place or r0.get(K_EFLAG) != 1 - to or r1.get(K_EFLAG) != to \
            or r0.get(K_EOWNER) != r1.get(K_EOWNER):
        raise fl.FeatureError('verify_failed')
    d0.pop(K_ELIST), d1.pop(K_ELIST)
    if d0 != d1:
        raise fl.FeatureError('verify_failed')
    s.set_text(SEC_ESTATE, t)
    out = s.build()
    s0, s2 = fl.Save(b), fl.Save(out)
    if [e[0] for e in s2.ents] != [e[0] for e in s0.ents]:
        raise fl.FeatureError('verify_failed')
    ei = s0.index(SEC_ESTATE)
    for i, (x, y) in enumerate(zip(s0.secs, s2.secs)):
        if (y != t) if i == ei else (x != y):
            raise fl.FeatureError('verify_failed')
    if _estate_row(fl.Save(out).text(SEC_ESTATE), place)[0] != to:
        raise fl.FeatureError('verify_failed')
    return out, True

def _tags_text(t, plan):
    span, els, ids = _tag_list(t, plan['tagsOut'] + plan['tagsIn'])
    gone = set(plan['tagsOut'])
    row = b'{"%s":{"$data":"0x%%08x"},"%s":0,"%s":0}' % tuple(k.encode() for k in (sp.K_TAG_ID, K_TAG_V1, K_TAG_V2))
    out = sp._rewrite(t, [(span, [t[x:y] for (x, y), h in zip(els, ids) if h not in gone] + [row % h for h in plan['tagsIn']])])
    exp = json.loads(t)
    d = exp[fl.CODE][fl.key(sp.SEC_TAGS)]
    if any(set(e) != {sp.K_TAG_ID, K_TAG_V1, K_TAG_V2} for e in d[sp.K_ACTIVE_TAGS]):
        raise fl.FeatureError('safehouse_layout')
    d[sp.K_ACTIVE_TAGS] = [e for e in d[sp.K_ACTIVE_TAGS] if sp._id(e[sp.K_TAG_ID]) not in gone] \
        + [{sp.K_TAG_ID: {'$data': '0x%08x' % h}, K_TAG_V1: 0, K_TAG_V2: 0} for h in plan['tagsIn']]
    if json.loads(out) != exp:
        raise fl.FeatureError('verify_failed')
    return out

def _step_text(t):
    fid = sp._signed(FLOW_CH5)
    cmds_s, nodes_s, cmds, nodes = sf._lists(t)
    if not sf._sorted_unique([c[0] for c in cmds]) or not sf._sorted_unique([n[0] for n in nodes]):
        raise fl.FeatureError('safehouse_layout')
    at = sum(1 for n in nodes if n[0] < fid)
    out = sf._array_insert(t, nodes_s, at, b'{"%s":%d}' % (sf.K_ID.encode(), fid))
    out = sf._array_without(out, cmds_s, next(c[3] for c in cmds if c[0] == fid))
    exp = json.loads(t)
    f = exp[sf.SCRIPT][fl.key(sf.SEC)][sf.INNER][sf.K_FLOW]
    f[sf.K_CMDS] = [e for e in f[sf.K_CMDS] if e[sf.K_ID] != fid]
    f[sf.K_NODES] = f[sf.K_NODES][:at] + [{sf.K_ID: fid}] + f[sf.K_NODES][at:]
    if json.loads(out) != exp or not sf._sorted_unique([n[0] for n in sf._lists(out)[3]]):
        raise fl.FeatureError('verify_failed')
    return out

def _unstep_text(t):
    fid = sp._signed(FLOW_CH5)
    cmds_s, nodes_s, cmds, nodes = sf._lists(t)
    if not cmds or not sf._sorted_unique([c[0] for c in cmds]) or not sf._sorted_unique([n[0] for n in nodes]):
        raise fl.FeatureError('safehouse_layout')
    at = sum(1 for c in cmds if c[0] < fid)
    out = sf._array_without(t, nodes_s, next(n[1] for n in nodes if n[0] == fid))
    out = sf._array_insert(out, cmds_s, at, sf._record(cmds[0][4], {'flow': FLOW_CH5, 'activationCount': 1, 'triggeredResults': 0}))
    exp = json.loads(t)
    f = exp[sf.SCRIPT][fl.key(sf.SEC)][sf.INNER][sf.K_FLOW]
    f[sf.K_NODES] = [e for e in f[sf.K_NODES] if e[sf.K_ID] != fid]
    f[sf.K_CMDS] = f[sf.K_CMDS][:at] + [{sf.K_ID: fid, sf.K_ACT: 1, sf.K_TRIG: 0}] + f[sf.K_CMDS][at:]
    if json.loads(out) != exp or not sf._sorted_unique([c[0] for c in sf._lists(out)[2]]):
        raise fl.FeatureError('verify_failed')
    return out

def _block_text(t):
    span, els, _ids = _blocked_list(t)
    row = b'{"%s":{"$data":"0x%08x"},"%s":1}' % (K_BLOCK_ID.encode(), DOLORES, K_BLOCK_V.encode())
    out = sp._rewrite(t, [(span, [t[x:y] for x, y in els] + [row])])
    exp = json.loads(t)
    rows = exp[sp.SCRIPT][fl.key(SEC_BLOCK)][sp.INNER][K_BLOCKED]
    if any(set(e) != {K_BLOCK_ID, K_BLOCK_V} for e in rows):
        raise fl.FeatureError('safehouse_layout')
    rows.append({K_BLOCK_ID: {'$data': '0x%08x' % DOLORES}, K_BLOCK_V: 1})
    if json.loads(out) != exp:
        raise fl.FeatureError('verify_failed')
    return out

def _unblock_text(t):
    span, els, ids = _blocked_list(t)
    out = sp._rewrite(t, [(span, [t[x:y] for (x, y), h in zip(els, ids) if h != DOLORES])])
    exp = json.loads(t)
    d = exp[sp.SCRIPT][fl.key(SEC_BLOCK)][sp.INNER]
    d[K_BLOCKED] = [e for e in d[K_BLOCKED] if sp._id(e[K_BLOCK_ID]) != DOLORES]
    if json.loads(out) != exp:
        raise fl.FeatureError('verify_failed')
    return out

def _discovered(t):
    try:
        span = fl.walk(t, fl.CODE, fl.key(SEC_DISC), K_DISCOVERED)
        els = fl.elements(t, span[0])
        ids = [sp._id(json.loads(t[x:y])) for x, y in els]
    except (money.SaveError, ValueError, KeyError, IndexError, AttributeError, TypeError) as e:
        raise fl.FeatureError('safehouse_layout') from e
    if None in ids or not sp._compact(t, span, els):
        raise fl.FeatureError('safehouse_layout')
    return span, els, ids

def _home_plan(s, home):
    h = HOMES[home]
    tags = _tag_list(s.text(sp.SEC_TAGS), h['out'] + h['in'])[2]
    return {'tagsOut': [x for x in h['out'] if x in tags], 'tagsIn': [x for x in h['in'] if x not in tags],
            'place': h['place'] not in _discovered(s.text(SEC_DISC))[2]}

def _write(b, new):
    s = fl.Save(b)
    for sec, t in new.items():
        s.set_text(sec, t)
    out = s.build()
    s0, s2 = fl.Save(b), fl.Save(out)
    if [e[0] for e in s2.ents] != [e[0] for e in s0.ents]:
        raise fl.FeatureError('verify_failed')
    at = {s0.index(sec): t for sec, t in new.items()}
    for i, (x, y) in enumerate(zip(s0.secs, s2.secs)):
        if y != at.get(i, x):
            raise fl.FeatureError('verify_failed')
    return out

def _open_home(b, home):
    s = fl.Save(b)
    try:
        plan = _home_plan(s, home)
    except fl.FeatureError:
        raise
    except Exception as e:
        raise fl.FeatureError('safehouse_layout') from e
    if not any(plan.values()):
        return b, plan
    new = {}
    if plan['tagsOut'] or plan['tagsIn']:
        new[sp.SEC_TAGS] = _tags_text(s.text(sp.SEC_TAGS), plan)
    if plan['place']:
        t, name = s.text(SEC_DISC), '0x%08x' % HOMES[home]['place']
        span, els, _ids = _discovered(t)
        new[SEC_DISC] = sp._rewrite(t, [(span, [t[x:y] for x, y in els] + [b'{"$data":"%s"}' % name.encode()])])
        exp = json.loads(t)
        exp[fl.CODE][fl.key(SEC_DISC)][K_DISCOVERED].append({'$data': name})
        if json.loads(new[SEC_DISC]) != exp:
            raise fl.FeatureError('verify_failed')
    out = _write(b, new)
    if any(_home_plan(fl.Save(out), home).values()):
        raise fl.FeatureError('verify_failed')
    return out, plan

def homes(b):
    out = {}
    for home, h in HOMES.items():
        try:
            s = fl.Save(b)
            row = _estate_row(s.text(SEC_ESTATE), h['place'])[0]
            done = row == 1 and _owns_property(b, h['property']) and not any(_home_plan(s, home).values())
            out[home] = 'unknown' if row is None else 'open' if done else 'shut'
        except Exception:
            out[home] = 'unknown'
    return out

def _rebuild(b):
    s = fl.Save(b)
    try:
        plan = _plan(s)
    except fl.FeatureError:
        raise
    except Exception as e:
        raise fl.FeatureError('safehouse_layout') from e
    if not any(plan.values()):
        return b, plan
    new = {}
    if plan['tagsOut'] or plan['tagsIn']:
        new[sp.SEC_TAGS] = _tags_text(s.text(sp.SEC_TAGS), plan)
    if plan['step']:
        new[sp.SEC_FLOW] = _step_text(s.text(sp.SEC_FLOW))
    if plan['dolores']:
        new[SEC_BLOCK] = _unblock_text(s.text(SEC_BLOCK))
    out = _write(b, new)
    if any(_plan(fl.Save(out)).values()):
        raise fl.FeatureError('verify_failed')
    return out, plan

def _undo_plan(b):
    if house_state(b) not in ('burnt', 'standing'):
        return None
    s = fl.Save(b)
    tags = _tag_list(s.text(sp.SEC_TAGS), ALL_TAGS)[2]
    est = s.text(SEC_ESTATE)
    plan = {'tagsOut': [h for h in ALL_TAGS if h in tags and h not in STORY_LEAVES],
            'tagsIn': [h for h in STORY_LEAVES if h not in tags],
            'step': _step5(s.text(sp.SEC_FLOW)) == 'finished',
            'dolores': DOLORES not in _blocked_list(s.text(SEC_BLOCK))[2],
            'estates': [e for _p, e in ALL_HOMES if _estate_row(est, e)[0] == 1],
            'places': [h['place'] for h in HOMES.values() if h['place'] in _discovered(s.text(SEC_DISC))[2]],
            'properties': [p for p, _e in ALL_HOMES if _owns_property(b, p)]}
    return plan if plan['step'] or plan['estates'] or TAG_HOUSE in tags else None

def undoable(b):
    try:
        if _undo_plan(b) is None:
            return {'offer': False, 'why': None, 'detail': None}
        _undo(b)
    except fl.FeatureError as e:
        return {'offer': True, 'why': str(e), 'detail': getattr(e, 'detail', None)}
    except Exception:
        return {'offer': False, 'why': None, 'detail': None}
    return {'offer': True, 'why': None, 'detail': None}

def _undo(b):
    plan = _undo_plan(b)
    if plan is None:
        return b, []
    out, log = b, []
    if plan['properties']:
        import garage
        out, log = garage._apply_unown(out, {'recover': plan['properties'], 'ledger': False}, recover=True)
    for place in plan['estates']:
        out, _changed = _switch_estate_on(out, place, to=0)
    s, new = fl.Save(out), {}
    if plan['tagsOut'] or plan['tagsIn']:
        new[sp.SEC_TAGS] = _tags_text(s.text(sp.SEC_TAGS), plan)
    if plan['step']:
        new[sp.SEC_FLOW] = _unstep_text(s.text(sp.SEC_FLOW))
    if plan['dolores']:
        new[SEC_BLOCK] = _block_text(s.text(SEC_BLOCK))
    if plan['places']:
        t = s.text(SEC_DISC)
        span, els, ids = _discovered(t)
        new[SEC_DISC] = sp._rewrite(t, [(span, [t[x:y] for (x, y), h in zip(els, ids) if h not in plan['places']])])
        exp = json.loads(t)
        d = exp[fl.CODE][fl.key(SEC_DISC)]
        d[K_DISCOVERED] = [e for e in d[K_DISCOVERED] if sp._id(e) not in plan['places']]
        if json.loads(new[SEC_DISC]) != exp:
            raise fl.FeatureError('verify_failed')
    if new:
        out = _write(out, new)
    if _undo_plan(out) is not None or any(_owns_property(out, p) for p, _e in ALL_HOMES) or house_state(out) != 'burnt':
        raise fl.FeatureError('verify_failed')
    log.append({'what': FEATURE, 'feature': FEATURE, 'step': 'undo', 'experimental': True,
                'label': 'The restored story homes taken out again: Jason’s house, the motel, Bayside and the Y Hotel are as '
                         'the game leaves them after the story. Experimental: not tested on a console.',
                'propertiesRemoved': [fl.hexid(x) for x in plan['properties']], 'estatesSwitchedOff': [fl.hexid(x) for x in plan['estates']],
                'tagsRemoved': [fl.hexid(x) for x in plan['tagsOut']], 'tagsAdded': [fl.hexid(x) for x in plan['tagsIn']],
                'chapter5StepActive': plan['step'], 'doloresBlocked': plan['dolores']})
    return out, log

def apply(b, choice):
    if not isinstance(choice, dict) or set(choice) - {'experimental', 'homes', 'undo'}:
        raise fl.FeatureError('bad_request')
    if 'undo' in choice and (choice['undo'] is not True or choice.get('homes')):
        raise fl.FeatureError('bad_request')
    more = choice.get('homes', [])
    if not isinstance(more, list) or any(not isinstance(x, str) or x not in HOMES for x in more) or len(set(more)) != len(more):
        raise fl.FeatureError('bad_request')
    if choice.get('experimental') is not True:
        raise fl.FeatureError('experimental_only')
    if choice.get('undo'):
        return _undo(b)
    if not _has_property_storage(b):
        raise fl.FeatureError('safehouse_not_restorable')
    try:
        has_row = _estate_row(fl.Save(b).text(SEC_ESTATE))[1] is not None
    except Exception:
        has_row = False
    if not has_row:
        raise fl.FeatureError('safehouse_not_restorable')

    house = house_state(b)
    if house == 'story':
        raise fl.FeatureError('safehouse_story_not_finished')
    if house == 'unknown':
        raise fl.FeatureError('safehouse_layout')
    if more and house == 'chapter1':
        raise fl.FeatureError('safehouse_story_not_finished')

    log = []
    out = b
    if not _owns_property(out):
        import garage
        out, glog = garage.apply(out, {'properties': {'give': [PROPERTY], 'giveStory': [PROPERTY], 'ledger': False},
                                       'experimental': True})
        log += glog
    out, changed = _switch_estate_on(out)
    if changed:
        log.append({'what': FEATURE, 'feature': FEATURE, 'step': 'estate', 'experimental': True,
                    'label': "Jason's Key Lento house: the estate switched on, so the game's real-estate systems treat "
                             'it as a home again.', 'property': fl.hexid(PROPERTY), 'from': 0, 'to': 1})
    if house == 'burnt':
        again = enclosure_missing(out)
        out, plan = _rebuild(out)
        log.append({'what': FEATURE, 'feature': FEATURE, 'step': 'house', 'experimental': True,
                    'label': "Jason's Key Lento house: Dolores' enclosure back in the yard." if again
                    else "Jason's Key Lento house: standing again, as it was before the fire.",
                    'tagsRemoved': [fl.hexid(h) for h in plan['tagsOut']], 'tagsAdded': [fl.hexid(h) for h in plan['tagsIn']],
                    'chapter5StepFinished': plan['step'], 'doloresUnblocked': plan['dolores']})
    if log:
        log.append({'what': FEATURE, 'feature': FEATURE, 'step': 'note', 'experimental': True,
                    'label': "Jason's Key Lento house restored as a safehouse. Experimental: players report it works on "
                             "their consoles; not tested by Save Garage. Lucia can't sleep or shower there."})
    for home in (x for x in HOMES if x in more):
        h, done = HOMES[home], []
        if not _owns_property(out, h['property']):
            import garage
            out, glog = garage.apply(out, {'properties': {'give': [h['property']], 'giveStory': [h['property']], 'ledger': False},
                                           'experimental': True})
            done += glog
        out, changed = _switch_estate_on(out, h['place'])
        out, plan = _open_home(out, home)
        if done or changed or any(plan.values()):
            log += done + [{'what': FEATURE, 'feature': FEATURE, 'step': 'home', 'experimental': True, 'home': home,
                            'label': '%s: open again. Experimental: players report it works on a PS5 and an Xbox.' % h['name'],
                            'property': fl.hexid(h['property']), 'estateSwitchedOn': changed,
                            'tagsRemoved': [fl.hexid(x) for x in plan['tagsOut']],
                            'tagsAdded': [fl.hexid(x) for x in plan['tagsIn']], 'discovered': plan['place']}]
    return out, log
