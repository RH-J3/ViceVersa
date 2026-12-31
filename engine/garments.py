# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import re

import equip
import featurelib as fl
import garmentdata as G
import garmentnames
import itemcatalog as IC
import outfitdata as D
import tryonpieces

FEATURE = 'garments'
GARMENT = re.compile(r'^garment_s01_([a-z]+)_((?:m|f)[a-z]?[0-9])_([0-9]{3})_([0-9]{3})$')
WHO_CODE = {'L': 'lucia', 'J': 'jason'}
BODY_WHO = {'mr1': 'jason', 'fr1': 'lucia'}

STATES = {'%08x' % h: w for h, w in equip.STATES.items()}

TYPE_RULES = (('piercing', 'piercings'), ('basebottoms', 'bottoms'), ('basetops', 'tops'), ('shoes', 'shoes'),
              ('boots', 'shoes'), ('socks', 'shoes'), ('hat', 'hats'), ('helmet', 'hats'), ('masks', 'hats'),
              ('wrap', 'hats'), ('bandana', 'hats'), ('headphones', 'hats'), ('shades', 'glasses'), ('specs', 'glasses'),
              ('goggles', 'glasses'), ('gloves', 'bags'), ('backpack', 'bags'), ('bag', 'bags'), ('belt', 'bags'),
              ('necklace', 'jewellery'), ('bracelet', 'jewellery'), ('watch', 'jewellery'), ('rings', 'jewellery'),
              ('undies', 'underwear'), ('bra', 'underwear'), ('swimsuit', 'underwear'), ('lingerie', 'underwear'),
              ('pants', 'bottoms'), ('shorts', 'bottoms'), ('skirt', 'bottoms'), ('dress', 'tops'), ('fullbody', 'tops'),
              ('bodice', 'tops'), ('jacket', 'tops'), ('shirt', 'tops'), ('tshirt', 'tops'), ('tanktop', 'tops'),
              ('hoodie', 'tops'), ('sweatshirt', 'tops'), ('gilet', 'tops'), ('armor', 'tops'))
CATEGORIES = ('tops', 'bottoms', 'shoes', 'hats', 'glasses', 'jewellery', 'underwear', 'bags', 'other', 'piercings', 'costume')

EVIDENCE = {
    '8c8642bf': {'label': 'Jason Blue Surgeon Gloves', 'grade': 'confirmed',
                 'note': 'Jason’s blue disposable gloves, worn in two of his game outfits (a zipped hoodie with cargo trousers). From '
                         'Fresh Evidence. Not tested on a PS5.'},
    '5d61ba5b': {'label': 'Fishnet stockings', 'grade': 'confirmed',
                 'note': 'Lucia’s fishnets, part of the Cooties look (romper, these stockings, sneakers and bandana). Seen '
                         'on a PS5.'},
    '4df03376': {'grade': 'confirmed', 'note': 'Sneakers of the Cooties mission outfit.'},
    'ba4d4518': {'label': 'Bandana', 'grade': 'confirmed',
                 'note': 'A bandana over the face, worn “down” in the Cooties mission outfit. '
                         'Its state pairs with “raised”, as masks do. It has no wardrobe entry, so it is not in the catalogue.'},
    'd63d6549': {'label': 'Sports gloves', 'note': 'Jason’s gloves. On a PS5, saved '
                                                   'outfits holding them were missing from his wardrobe, and '
                                                   'in the worn outfit they didn’t show.'},
    '51a1206f': {'label': 'Sports gloves', 'note': 'Lucia’s gloves.'},
    'bb95c020': {'label': 'Yellow waist bag', 'grade': 'ps5',
                 'note': 'Costume piece. On a PS5, removing it from Jason’s outfit also removed his yellow waist bag. Held by '
                         'Jason’s Costume Party and Lucia’s Colossus. The waist-bag model it uses isn’t known.',
                 'models': ['beltattachmentfannypack_mr1_000', 'beltattachmentfannypack_mr1_002', 'beltattachmentfannypack_fr1_001',
                            'beltattachmentfannypack_fr1_002', 'beltattachmentfannypack_fr1_004']},
    'bdfb6b05': {'label': 'Cape', 'grade': 'ps5',
                 'note': 'Costume piece shared by Jason’s Costume Party and Lucia’s Colossus. Tested on a PS5: Lucia keeps the cape with or without her black gloves piece.'},
    'fc317d49': {'label': 'Black gloves', 'grade': 'ps5',
                 'note': 'Costume piece, Jason only (Costume Party). Tested on a PS5: black gloves showed with it, and no cape.'},
    'e91b96f1': {'label': 'Black gloves', 'grade': 'ps5',
                 'note': 'Costume piece, Lucia only (Colossus). Tested on a PS5: without it she had the cape but no gloves.'},
    '5fbc5b9f': {'label': 'Thigh-high boots', 'grade': 'ps5',
                 'note': 'Costume piece, Lucia only: in both Stripper and Colossus, which share only these boots.'},
    '9845448e': {'label': 'Motocross goggles', 'grade': 'ps5',
                 'note': 'Part of Jason’s Dirt Bike. Tested on a PS5.'},
    '8c81e84d': {'label': 'Motocross chest armour', 'grade': 'ps5',
                 'note': 'Part of Jason’s Dirt Bike. Tested on a PS5.'},
    '7a223a03': {'label': 'Motocross arm guards', 'grade': 'ps5',
                 'note': 'Part of Jason’s Dirt Bike. Tested on a PS5.'},
    'ec51037d': {'label': 'Motocross long-sleeved top', 'grade': 'ps5',
                 'note': 'Part of Jason’s Dirt Bike. Tested on a PS5.'},
    '53a416ea': {'label': 'Motocross gloves, white and dark', 'grade': 'ps5',
                 'note': 'Part of Jason’s Dirt Bike. Tested on a PS5.'},
    '49cb59be': {'label': 'Motocross trousers', 'grade': 'ps5',
                 'note': 'Part of Jason’s Dirt Bike. Tested on a PS5.'},
    '870b4320': {'label': 'Motocross boots', 'grade': 'ps5',
                 'note': 'Part of Jason’s Dirt Bike. Tested on a PS5.'},
    'c3cfb786': {'label': 'SWAT top', 'grade': 'ps5',
                 'note': 'Part of Jason’s SWAT. Its state cuts away what the vest and pads cover. Tested on a PS5.'},
    'e49462f2': {'label': 'Tall lace-up boots', 'grade': 'ps5',
                 'note': 'Jason’s Officer XXX. Tested on a PS5.'},
    'e928138c': {'label': 'Dark trousers', 'grade': 'ps5',
                 'note': 'Part of Jason’s Police; they replace the SWAT trousers. Tested on a PS5.'},
    'fffc9516': {'label': 'SWAT trousers (likely)', 'grade': 'candidate',
                 'note': 'Part of Jason’s SWAT. Its state cuts away what the pads cover. Likely match: not tested on its own.'},
    '4efa7dce': {'label': 'SWAT boots (likely)', 'grade': 'candidate',
                 'note': 'Part of Jason’s SWAT. Likely match: not tested on its own.'},
    '5599fb5b': {'label': 'SWAT vest (likely)', 'grade': 'candidate',
                 'note': 'Part of Jason’s SWAT. Likely the vest: not tested on its own.'},
    '03b49e0f': {'label': 'Police duty belt', 'grade': 'ps5',
                 'note': 'Part of Jason’s Police: holster, handcuffs and radio, shown without a shirt. Tested on a PS5.'},
    '83cab552': {'label': 'Motocross goggles', 'grade': 'ps5',
                 'note': 'Part of Lucia’s Dirt Bike. Tested on a PS5.'},
    '1b3f8f56': {'label': 'Motocross chest armour', 'grade': 'ps5',
                 'note': 'Part of Lucia’s Dirt Bike. Tested on a PS5.'},
    '57083a58': {'label': 'Motocross arm guards', 'grade': 'ps5',
                 'note': 'Part of Lucia’s Dirt Bike. Tested on a PS5.'},
    '18b2f3a2': {'label': 'Motocross top', 'grade': 'ps5',
                 'note': 'Part of Lucia’s Dirt Bike. Tested on a PS5.'},
    'd047460f': {'label': 'Motocross gloves, white and dark', 'grade': 'ps5',
                 'note': 'Part of Lucia’s Dirt Bike. Tested on a PS5.'},
    '7e7b7381': {'label': 'Motocross trousers', 'grade': 'ps5',
                 'note': 'Part of Lucia’s Dirt Bike. Tested on a PS5.'},
    'ea8316ae': {'label': 'Motocross boots', 'grade': 'ps5',
                 'note': 'Part of Lucia’s Dirt Bike. Tested on a PS5.'},
    '72e81543': {'label': 'Peaked cap', 'grade': 'ps5',
                 'note': 'Part of Lucia’s Police. Tested on a PS5.'},
    'a1f3e038': {'label': 'Police shirt', 'grade': 'ps5',
                 'note': 'Part of Lucia’s Police. Tested on a PS5.'},
    '24fa27f3': {'label': 'Police vest', 'grade': 'ps5',
                 'note': 'Part of Lucia’s Police. Tested on a PS5.'},
    'bc6fec64': {'label': 'Ripped black jeans', 'grade': 'ps5',
                 'note': 'Part of Lucia’s Police. Tested on a PS5.'},
    '013863ac': {'label': 'Lace-up boots', 'grade': 'ps5',
                 'note': 'Part of Lucia’s Police. Tested on a PS5.'},
    'bc3515b9': {'label': 'Sunglasses', 'grade': 'ps5',
                 'note': 'Part of Lucia’s Police. Tested on a PS5.'},
    'ccffceef': {'label': 'Police duty belt', 'grade': 'ps5',
                 'note': 'Part of Lucia’s Police. Tested on a PS5.'},
    '94cb20e2': {'label': 'Bird in the Hand night vision goggles (costume)', 'grade': 'confirmed',
                 'note': 'A night vision headset with two green lenses, '
                         'worn in Jason’s Bird in the Hand story look. '
                         'Not in the game’s item database, so it is not a wardrobe item: it comes with the Bird in the '
                         'Hand outfit, and the Outfit editor can put it in another outfit (Allow pieces the game hasn’t '
                         'given). For looks only.'},
    'a6e45ac6': {'label': 'Bird in the Hand night vision goggles (costume)', 'grade': 'confirmed',
                 'note': 'A night vision headset with two green lenses, '
                         'worn in Lucia’s Bird in the Hand story look. '
                         'Not in the game’s item database, so it is not a wardrobe item: it comes with the Bird in the '
                         'Hand outfit, and the Outfit editor can put it in another outfit (Allow pieces the game hasn’t '
                         'given). For looks only.'},
    '0ba2a683': {'label': 'Headliners security T-shirt (black)', 'grade': 'confirmed',
                 'note': 'Lucia’s black crewneck T-shirt of her Headliners story look, worn with an '
                         'earpiece: the "SECURITY" T-shirt. The print isn’t shown in Save Garage’s 3D '
                         'pictures. No item in the game’s '
                         'item database, so it is not a wardrobe item: it comes with the Headliners outfit, and the Outfit '
                         'editor can put it in another outfit (Allow pieces the game hasn’t given).'},
    '37291f24': {'label': 'Headliners security T-shirt (black)', 'grade': 'confirmed',
                 'note': 'Jason’s black crewneck T-shirt of his Headliners story look, worn with an '
                         'earpiece: the "SECURITY" T-shirt. The print isn’t shown in Save Garage’s 3D '
                         'pictures. No item in the game’s '
                         'item database, so it is not a wardrobe item: it comes with the Headliners outfit, and the Outfit '
                         'editor can put it in another outfit (Allow pieces the game hasn’t given).'},
    '8175868d': {'note': 'Costume piece shared by Costume Party and Colossus, worn with an unnamed state '
                                               '(9a169951).'},
    '72909e34': {'note': 'Costume piece shared by Costume Party and Colossus.'},
    'b01fda7c': {'note': 'Costume piece shared by Costume Party and Colossus.'},
    'e8b80b13': {'note': 'Costume piece, Jason only (Costume Party).'},
    '5981b546': {'label': 'Choker', 'grade': 'ps5',
                 'note': 'Part of Lucia’s Stripper; shown without the corset in her own outfit. Tested on a PS5.'},
    'f00d49e6': {'label': 'Underbust corset', 'grade': 'ps5',
                 'note': 'Part of Lucia’s Stripper. Tested on a PS5.'},
    'f8511dd0': {'label': 'Black crew-neck top, long sleeves', 'grade': 'ps5',
                 'note': 'Plain black. Tucked in with the state 7374b376 (tucked_long_tshirt). Tested on a PS5.'},
    'fbb41b17': {'label': 'Black T-shirt with a print', 'grade': 'ps5',
                 'note': 'Tucked in with the state cf0f312f (tucked_short_tshirt). Tested on a PS5.'},
    '6fa0a94b': {'label': 'Black surgical mask', 'grade': 'ps5', 'who': 'jason',
                 'note': 'Costume piece, the model of the blue mask a5897208. Works '
                         'in a saved outfit and on the equipment wheel, and stays on the wheel after a save and load. Not an item: '
                         'the game drops an inventory row for it, so the wardrobe can’t list it. Tested on a PS5.',
                 'models': ['maskssurgical_mr1_000']},
    '7b3dc03d': {'label': 'Black tactical gloves, fingerless', 'grade': 'ps5', 'who': 'jason',
                 'note': 'Costume piece. Works in a saved outfit; the game drops an inventory row for it. Tested on a PS5.',
                 'models': ['glovestactical_mr1_000']},
    'be0ca13f': {'label': 'Black sports gloves', 'grade': 'ps5', 'who': 'jason',
                 'note': 'Costume piece. Works in a saved outfit; the game drops an inventory row for it. Tested on a PS5.',
                 'models': ['glovessports_mr1_001']},
    'fe941ccf': {'note': 'Costume piece of Lucia’s Stripper outfit.'},
    '11a1bdcf': {'label': 'Fishnet sleeves', 'grade': 'ps5',
                 'note': 'Part of Lucia’s Stripper. Tested on a PS5.'},
    '3ca00518': {'label': "Crowex Octane 'Bobby Ambrose'", 'who': 'jason',
                 'note': 'Jason’s watch from the Halifax mission.'},
    '19755ec5': {'label': 'Senator mask', 'who': 'jason',
                 'note': 'Jason’s Senator mask, a colour of a mask made only for Jason. '
                         'Not tested on a PS5 yet.',
                 'models': ['masksnovelty_mr1_063']},
    'ac5c6ab0': {'label': 'Old Person Mask (old man)', 'who': 'jason',
                 'note': 'Jason’s mask of the "Old People" pair in Credit Check’s planning room: a latex old man’s head with grey '
                         'hair (garment_s01_masksnovelty_mr1_053_001). The game’s name for it is "Old Person Mask". ',
                 'models': ['masksnovelty_mr1_053']},
    '7da2183b': {'label': 'Old Person Mask (old woman)', 'who': 'lucia',
                 'note': 'Lucia’s mask of the "Old People" pair in Credit Check’s planning room: a latex old woman’s head with '
                         'short messy hair (garment_s01_masksnovelty_fr1_055_001). The game’s name for it is "Old Person Mask". '
                         '',
                 'models': ['masksnovelty_fr1_055']},
    '96ca337c': {'label': 'Caricature Mask (smiling face)', 'who': 'jason',
                 'note': 'Jason’s mask of the "Caricature" pair in Credit Check’s planning room: a pale smiling face '
                         '(garment_s01_masksnovelty_mr1_027_001). The game’s name for it is "Caricature Mask". ',
                 'models': ['masksnovelty_mr1_027']},
    '295fd6ea': {'label': 'Caricature Mask (smiling face)', 'who': 'lucia',
                 'note': 'Lucia’s mask of the "Caricature" pair in Credit Check’s planning room: a pale smiling face '
                         '(garment_s01_masksnovelty_fr1_027_001). The game’s name for it is "Caricature Mask". ',
                 'models': ['masksnovelty_fr1_027']},
    'c98f25b5': {'label': 'Bondage suit (costume)', 'who': 'jason',
                 'note': 'The game’s “Costume Bondage”: a black one-piece suit covering the head (eye and mouth openings), '
                         'hands and feet (model costumebondage_mr1_000_compression_ws00_full). It is listed only for other characters, and '
                         'the game drops items from other characters’ wardrobes, so it may not stay on. Not tested on a PS5.',
                 'models': ['costumebondage_mr1_000']},
}
EVIDENCE.update(tryonpieces.evidence())

def _types():
    t = dict(IC.TYPES)
    t.update(D.TYPES)
    t.update(G.TYPES)
    return t

def _type_cat():
    out = {}
    for e in IC.ITEMS:
        m = GARMENT.match(e.get('n', ''))
        if m:
            out.setdefault(m.group(1), e['cat'])
    return out

def _cat_for(t, cats):
    if t in cats:
        return cats[t]
    return next((c for p, c in TYPE_RULES if t.startswith(p)), 'other')

def build():
    types, cats = _types(), _type_cat()
    cat = {e['id']: e for e in IC.ITEMS if e['k'] in ('clothing', 'piercing')}
    in_outfits, states = {}, {}
    bundled = [o for o in D.OUTFITS if not o.get('story')]
    for o in bundled:
        for g, s in o['kits']:
            in_outfits.setdefault(g, []).append(o['id'])
            st = states.setdefault(g, [])
            if s not in st:
                st.append(s)
    extra = {'%08x' % h: n for h, n in equip.EXTRA_NAMES.items()}
    hides = {'%08x' % g: [w for w in ('lucia', 'jason') if g in equip.HIDES.get(w, {})] for x in equip.HIDES.values() for g in x}
    ids = sorted(set(cat) | set(in_outfits) | set(G.FOUND) | set(EVIDENCE) | set(hides))
    who_of = {o['id']: o['who'] for o in bundled}
    out = []
    for h in ids:
        e = cat.get(h)
        name, src, grade = None, None, None
        if e and e.get('n'):
            name, src = e['n'], 'catalogue'
        elif h in D.NAMES:
            name, src = D.NAMES[h], 'outfits'
        elif h in extra:
            name, src, grade = extra[h], 'search', 'family'
        elif h in G.FOUND:
            name, src, grade = G.FOUND[h][0], 'search', G.FOUND[h][1]
        m = GARMENT.match(name or '')
        t, body, model, colour = m.groups() if m else (None, None, None, None)
        ev = EVIDENCE.get(h, {})
        grade = ev.get('grade') or grade
        if e:
            who = [WHO_CODE[c] for c in 'LJ' if c in e['c']]
        elif h in in_outfits:
            who = sorted({who_of[o] for o in in_outfits[h]}, key=('lucia', 'jason').index)
        else:
            who = [ev['who']] if ev.get('who') else [BODY_WHO[body]] if body in BODY_WHO else hides.get(h, [])
        if e:
            category = e['cat']
        elif t:
            category = _cat_for(t, cats)
        else:
            category = 'costume'
        label = ev.get('label') or (types.get(t) or t if t else None)
        if not label:
            label = ('Unnamed piercing' if e['k'] == 'piercing' else 'Unnamed garment') if e else 'Costume piece'
        g = {'id': h, 'label': label, 'readable': garmentnames.label(h), 'name': name, 'nameFrom': src, 'grade': grade, 'type': t, 'body': body, 'model': model,
             'colour': colour, 'cat': category, 'kind': e['k'] if e else ('clothing' if name else 'costume'), 'who': who,
             'slot': e['s'] if e else None,
             'tags': list(e.get('tg', [])) if e else [], 'inCatalogue': bool(e), 'outfits': in_outfits.get(h, []),
             'states': states.get(h, []), 'note': ev.get('note'),
             'hidesOutfit': hides.get(h, [])}
        out.append({k: v for k, v in g.items() if v not in (None, [], False) or k in ('who', 'inCatalogue')})
    outfits = [{'id': o['id'], 'who': o['who'], 'name': o['name'], 'slot': o['slot'], 'kits': o['kits']} for o in bundled]
    slots = sorted({g['slot'] for g in out if g.get('slot')})
    return {'feature': FEATURE, 'garments': out, 'outfits': outfits, 'states': STATES, 'categories': list(CATEGORIES),
            'slots': {s: equip.SLOT_NAME.get(int(s, 16)) for s in slots},
            'sources': {'names': 'NotHGM/gta6-hash-database (MIT): the game’s 3D model file names'}}

def info(h):
    hx = '%08x' % (h if isinstance(h, int) else equip.parse_hash(h))
    return next((g for g in build()['garments'] if g['id'] == hx), None)
