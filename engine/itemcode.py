# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import re

import barber
import featurelib as fl
import gamenames
import garmentdata
import garmentfamilies
import garmentnames
import gamewardrobeitems
import hairdata
import items
import npcpieces
import outfitdata
import storyhair
import tryonpieces

WHO = ('lucia', 'jason')
HEX = re.compile(r'^(?:0[xX])?([0-9a-fA-F]{8})$')
NAME = re.compile(r'^[a-z][a-z0-9_]{2,127}$')
HEX_WRAP = re.compile(r'[\s,;:"\'`#()\[\]{}<>._-]+')
GEAR = ('weapon', 'weapon_kit', 'attachment', 'camo', 'finish')
ROUTES = ('barber', 'wardrobe', 'weapons', 'outfit', 'saved_outfit', 'npc', 'none')

def parse(code):
    if not isinstance(code, str):
        raise fl.FeatureError('bad_code')
    c = code.strip()
    m = HEX.match(c)
    if m:
        return int(m.group(1), 16), None
    n = c.lower()
    if NAME.match(n):
        return fl.joaat(n), n
    cleaned = HEX_WRAP.sub('', c)
    cleaned = re.sub(r'^0[xX]', '', cleaned)
    if cleaned and re.fullmatch(r'[0-9a-fA-F]+', cleaned):
        if len(cleaned) == 8:
            return int(cleaned, 16), None
        raise fl.FeatureError('incomplete_code',
                              'An item code is 8 hexadecimal digits, like 0x0DB60FAF. This one has %d.' % len(cleaned))
    raise fl.FeatureError('bad_code', 'Use 8 hexadecimal digits, like 0x0DB60FAF, or an internal name')

def _who_of_name(n):
    return ['lucia'] if '_fr1_' in (n or '') else ['jason'] if '_mr1_' in (n or '') else []

def _who_of_family(h):
    v = garmentfamilies.VARIANTS.get(h)
    if not v:
        return []
    return ['lucia'] if v[0].startswith('L:') else ['jason'] if v[0].startswith('J:') else []

def _outfits(h):
    out = []
    for o in outfitdata.OUTFITS:
        if any(g == h for g, _ in o['kits']):
            out.append({'id': o['id'], 'name': o.get('mission') or o.get('name') or o['id'], 'who': o['who'],
                        'story': bool(o.get('story'))})
    return out[:6]

def _models():
    out = {}
    for p in tryonpieces.PIECES:
        for k in (p['model'], p['drawable']):
            out.setdefault(k, []).append(p['id'])
    for i, _, m, _ in storyhair.NPC_STYLES:
        out.setdefault(m, []).append(i)
        out.setdefault(re.sub(r'_non_[a-z]+_[a-z]$', '', m), []).append(i)
    for f in garmentfamilies.FAMILIES.values():
        out.setdefault(f[1], []).extend(x for x in f[6] if x not in out.get(f[1], []))
    return out

MODELS = _models()

def _barber(h):
    x = '%08x' % h
    for who in WHO:
        for kind, by in barber.BY_ID[who].items():
            if x in by:
                return who, kind, by[x]
    return None

def _base(x, code, via, internal):
    return {'input': code, 'hash': x, 'via': via, 'internal': internal, 'known': False, 'name': None, 'kind': None,
            'cat': None, 'slot': None, 'slotName': None, 'who': [], 'route': 'none', 'proven': False, 'seen': None,
            'tags': [], 'worn': [], 'outfits': [], 'trunk': False, 'why': None, 'reason': None, 'source': None,
            'barberKind': None, 'noLucia': x in tryonpieces.MASCOT_IDS, 'others': [], 'npc': None,
            'head': _head(x)}

def _head(x):
    import outfits
    return outfits.head_piece(x)

def _slot_name(slot):
    import equip
    return equip.SLOT_NAME.get(int(slot, 16)) if slot else None

def describe(h, code=None, via='hash', internal=None):
    x = '%08x' % h
    r = _base(x, code if code is not None else '0x' + x, via, internal)
    shown = gamenames.text(h) or garmentnames.label(h)
    b = _barber(h)
    if b:
        who, kind, o = b
        r.update(known=True, name=o['name'], kind='hair', cat='hair', who=[who], route='barber', proven=False,
                 source=o['source'], barberKind=kind, worn=list(o.get('worn') or []),
                 seen={'barber': 'barber', 'story': 'story', 'npc': 'npc'}[o['source']])
        e = items.ITEMS.get(h)
        if e:
            r.update(slot=e['s'], slotName=_slot_name(e['s']), tags=list(e.get('tg') or []))
        return r
    e = items.ITEMS.get(h)
    if e:
        tags = list(e.get('tg') or [])
        r.update(known=True, name=shown or e.get('t') or e.get('n') or x, kind=e['k'], cat=e['cat'], slot=e['s'],
                 slotName=_slot_name(e['s']), who=[w for w in WHO if items.WHO_CODE[w] in e['c']], tags=tags,
                 route='weapons' if e['k'] in GEAR else 'wardrobe', seen=tags[0] if tags else None,
                 proven=bool(tags) and tags[0] == 'game')
        import npcgarments
        r['worn'] = list(npcgarments.WORN_BY.get(x, []))
        r['trunk'] = h in tryonpieces.TRUNK
        return r
    p = tryonpieces.BY_ID.get(x)
    if p and not p['offered']:
        r.update(known=True, name=shown or p['name'], kind='garment', cat=p['cat'], who=[p['who']], route='none',
                 why='not_offered', reason=tryonpieces.NOT_SHOWN_NOTE, seen='never', worn=list(p['worn']))
        return r
    t = items.TRY_ON.get(x)
    if t:
        p = tryonpieces.BY_ID.get(x)
        r.update(known=True, name=shown or x, kind='garment', cat=t['cat'], who=[t['who']], route='outfit', proven=False,
                 seen='never', worn=list(p['worn']) if p else [], trunk=bool(p and p['trunk']))
        return r
    if x in items.ONLY_IN:
        outs = _outfits(x)
        offered = [o for o in outs if not o['story']]
        r.update(known=True, name=shown or x, kind='garment', who=_who_of_family(x) or sorted({o['who'] for o in outs}),
                 route='saved_outfit' if offered else 'outfit', proven=bool(offered), seen='outfit', outfits=outs,
                 reason=items.ONLY_IN[x].get('db'))
        return r
    if x in garmentnames.LABELS and garmentnames.LABELS[x][4] != 'kind':
        n = (garmentdata.FOUND.get(x) or [None])[0]
        r.update(known=True, name=shown or x, kind='garment', who=_who_of_family(x) or _who_of_name(n), route='outfit',
                 proven=False, seen='outfit' if _outfits(x) else 'never', outfits=_outfits(x))
        return r
    if h in hairdata.STYLES or h in hairdata.COLOURS:
        r.update(known=True, name=hairdata.NAMES.get(x) or x, kind='hair', cat='hair', route='none', why='hair_not_offered',
                 seen='never')
        return r
    no = gamewardrobeitems.NOT_OFFERED.get(x)
    if no:
        r.update(known=True, name=no[0] or shown or x, kind=no[1], who=[w for w in WHO if items.WHO_CODE[w] in (no[2] or '')],
                 route='none', why='not_offered', reason=no[3], seen='itemdb')
        return r
    n = npcpieces.info(x)
    if n:
        r.update(known=True, name=shown or n['name'] or x, kind='garment', who=list(n['who']), route='none' if n['otherBody'] else 'npc',
                 why='other_body' if n['otherBody'] else None, proven=False, seen='npc', worn=list(n['by']), npc=n)
        return r
    r.update(why='unknown', name=shown)
    return r

def lookup(code):
    h, n = parse(code)
    r = describe(h, code.strip(), 'name' if n else 'hash', n)
    if n and not r['known'] and n in MODELS:
        ids = MODELS[n]
        r = describe(int(ids[0], 16), code.strip(), 'model', n)
        r['others'] = [{'hash': i, 'name': garmentnames.label(int(i, 16)) or storyhair.name(int(i, 16)) or i}
                       for i in ids[1:13]]
    if n and r['via'] == 'name' and not r['who']:
        r['who'] = _who_of_name(n)
    return r
