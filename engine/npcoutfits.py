# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import charlooks as L
import charlookshash as H
import items
import npcoutfitsdata
import npcpiecedata

TOP = ('025dd593', 'f3c4b861', '022bd537', '106d71ba')
LOWER = ('7b3af719',)
FEET = ('85fc2386', '74b680fb')
SWIM = ('2d09b655',)
AREAS = {'top': TOP + SWIM, 'lower': LOWER + SWIM, 'feet': FEET, 'full': TOP + LOWER + SWIM,
         'bra': TOP + SWIM, 'undies': LOWER + SWIM, 'hat': ('a037e99f',), 'glasses': ('671df70d',), 'mask': ('31ef8d0c',),
         'bag': ('f5da1b9e',)}
SLOT_AREA = {**{s: 'top' for s in TOP}, **{s: 'lower' for s in LOWER}, '85fc2386': 'feet', '2d09b655': 'full',
             '3edc3c10': 'bra', '75eb6957': 'undies', 'a037e99f': 'hat', '671df70d': 'glasses', '31ef8d0c': 'mask',
             'f5da1b9e': 'bag'}
LABEL_AREA = {'fullbody': 'full', 'dress': 'full', 'aprons': 'over'}
CLOTHES = {'top', 'lower', 'full', 'bra', 'undies'}
GROUP_AREA = {'tops': 'top', 'bottoms': 'lower', 'full': 'full'}
NOT_WORN = {'lashes', 'fingernails', 'hair', 'beard', 'Face Piercings', 'Body Piercings', 'Nipple Areola'}
NOT_FAMILY = ('bodyhair', 'leghair', 'armpithair', 'scextra', 'toenails', 'fingernails', 'piercings', 'hair', 'lashes', 'beard')

EXTRA = {
    ('lucia', 'mandy'): [{
        'id': 'pipeworks', 'name': 'Pipeworks outfit', 'by': 'chillybinn',
        'kits': [('662d9bf7', L.BASE), ('191c995c', L.BASE), ('bcb9eef9', L.BASE), ('9690a6d0', L.BASE)]}],
}
for _k, _rows in npcoutfitsdata.OUTFITS.items():
    EXTRA[_k] = EXTRA.get(_k, []) + [
        {'id': r.split()[0], 'name': '', 'by': None,
         'kits': [(x.partition('.')[0], x.partition('.')[2] or L.BASE) for x in r.split()[1:]]} for r in _rows]
_WHERE, _MODEL = {}, {}

def _where(kit):
    if kit not in _WHERE:
        _WHERE[kit] = H.where_of(kit)
    return _WHERE[kit]

def family(kit):
    e = npcpiecedata.PIECES.get(kit)
    return e[0].split('_')[0] if e and e[0] else ''

def worn_kind(kit):
    w = _where(kit)
    f = family(kit)
    if f.startswith(NOT_FAMILY):
        return False
    if w and w['label'] in NOT_WORN:
        return False
    if w and w['part'] not in (None, 'piece'):
        return False
    return bool(f or (w and w['part'] == 'piece') or items.ITEMS.get(int(kit, 16), {}).get('k') == 'clothing')

def missing_kind(kit):
    e = npcpiecedata.PIECES.get(kit)
    return {'tops': 'top', 'bottoms': 'lower', 'full': 'full', 'under': 'under', 'feet': 'feet'}.get(e[1] if e else '', 'other')

def pieces(who, kits):
    out, missing, slots, seen = [], [], set(), set()
    for kit, state in kits:
        if kit in seen or not worn_kind(kit):
            continue
        seen.add(kit)
        v, _ = H.verdict(who, 'piece', kit)
        if kit not in L.CUSTOM_CACHE or v not in ('ok', 'unknown'):
            missing.append(missing_kind(kit))
            continue
        w = _where(kit)
        slot = H.piece_slot(kit, w['slot'] if w else None)
        fixed = H.piece_slot(kit, None) is not None
        if slot in slots:
            if fixed:
                missing.append(missing_kind(kit))
                continue
            slot = None
        if slot:
            slots.add(slot)
        e = {'part': 'piece', 'hash': kit}
        if slot and not fixed:
            e['slot'] = slot
        if v == 'unknown':
            e['anyway'] = True
        if state != L.BASE and state in H.states_of(kit):
            e['state'] = state
        out.append(e)
    return out[:H.MAX], missing

def of(p):
    who, out = p['who'], []
    own = [tuple(x) for x in p.get('outfit') or p.get('npcOutfit') or []]
    for o in ([{'id': 'own', 'name': None, 'kits': own}] if own else []) + EXTRA.get((who, p['id']), []):
        got, missing = pieces(who, o['kits'])
        if any(covers(e['hash'], e.get('slot')) in CLOTHES for e in got):
            out.append({'id': o['id'], 'name': o['name'], 'custom': got, 'missing': missing,
                        **({'by': o['by']} if o.get('by') else {})})
    return out

def short(p):
    return ['|'.join((o['id'], o['name'] or '', o.get('by') or '', ','.join(o['missing']), ' '.join(
        e['hash'] + ('.' + e['state'] if 'state' in e else '') + (':' + e['slot'] if 'slot' in e else '')
        + ('!' if e.get('anyway') else '') for e in o['custom']))) for o in of(p)]

def area(e):
    return covers(e['kit'], e['slot']) if e['part'] == 'piece' else None

def covers(kit, slot=None):
    slot = slot or H.piece_slot(kit, None)
    if slot in SLOT_AREA:
        return SLOT_AREA[slot]
    w = _where(kit)
    if w and w['label'] in LABEL_AREA:
        return LABEL_AREA[w['label']]
    if w and w.get('slot') in SLOT_AREA:
        return SLOT_AREA[w['slot']]
    g = npcpiecedata.PIECES.get(kit)
    return GROUP_AREA.get(g[1]) if g else None

def bare(who, kits, custom):
    gone, mine, code = set(), {e['kit'] for e in custom}, items.WHO_CODE[who]
    for e in custom:
        if e['kit'] in L.CUSTOM_CACHE:
            gone.update(AREAS.get(area(e), ()))

    def off(k):
        if k in mine or not H.HEX8.match(k or ''):
            return False
        x = items.ITEMS.get(int(k, 16))
        return bool(x and x.get('k') == 'clothing' and x.get('s') in gone and code in (x.get('c') or ''))
    return [x for x in kits if not off(x[0])]
