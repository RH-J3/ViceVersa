# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.

SETS = {
    '27cb6724': ('cb7bab03', None),
    'dd5b5249': ('b6d181af', None),
    '4c3b26b0': ('302a68d6', None),
    'd5dc5561': ('61ee1141', None),
    'df486839': ('77b53ccf', None),
    'f83d3604': ('91ba6dbb', None),
    'e69792b9': ('5ae90019', None),
    '254bc70b': ('0060fe0e', None),
    '88eb8e49': ('7605d5ae', 'd6377845'),
    '08fe0e70': ('7605d5ae', 'c7f0dbb8'),
    '33c163f6': ('7605d5ae', '42a6d0f6'),
    '3bfaceda': ('140a2f46', '79a1407d'),
    '29bd2a5f': ('140a2f46', 'b807bd4d'),
    'a67523e5': ('140a2f46', '391c3f74'),
    '866e9471': ('0ed3b80b', '65e02187'),
    '96d13416': ('0ed3b80b', 'd272faa7'),
    '8513909b': ('0ed3b80b', 'a0b09723')}
BOWS = {
    '947d308e': '0ed3b80b',
    'cd6ea270': '0ed3b80b',
    'c03607ff': '0ed3b80b',
    '41dd638c': 'bd0ee48c',
    '304fc071': 'bd0ee48c',
    '1e259c1d': 'bd0ee48c'}
BOW_SCARVES = 'eb211a15 fe12bff8 07cdd36e 1a77f8c2 a1e107a2 b4172c0e be5c4098'.split()

CUT = {**{i: cut for i, (cut, _) in SETS.items()}, **BOWS}
CUTS = {cut: i for i, (cut, band) in SETS.items() if not band}
BANDS = frozenset([band for _, band in SETS.values() if band] + BOW_SCARVES)
FAMILY = {'7605d5ae': 'Top Knot & Scarf', '140a2f46': 'Straight Lob & Wide Headband', '0ed3b80b': 'High Twin Buns & Headband',
          'bd0ee48c': 'Dutch Braids & Scarf'}
MODEL = {'dd5b5249': '75e3010b', 'd5dc5561': 'b213371a', 'df486839': 'b213371a'}

def label(item, name):
    family = FAMILY.get(CUT.get(item))
    return '%s: %s' % (family, name) if family else name

def worn(cut, others, row=None):
    if CUT.get(row) == cut:
        return row
    if cut in CUTS:
        return CUTS[cut]
    return next((i for i, (c, band) in SETS.items() if c == cut and band in others), None)

def same(item, kits):
    return item in kits or CUT.get(item) in kits
