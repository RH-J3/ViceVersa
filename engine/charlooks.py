# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import contextlib
import contextvars
import json
import os
import re

import barber as BB
import barberdata as BD
import charlookscache as CC
import charlooksdata as C
import charlooksnpc as NPC
import npchaircolours as NHC
import npcbodydata as NPCB
import charlooksworn as CW
import extras_drawdata
import forcelooksdata as FLD
import featurelib as fl
import garmentdata
import guns
import hairdata
import hairsets as HS
import hairkits
import items
import lookkits as LK
import money
import morepeople as MP
import nikolookdata as NK
import outfitdata as D
import player as P
import skintones
import storyhair as SH

FEATURE = 'charlooks'
LOOKS, K_OUTFITS, K_SAVED, K_KITS, K_KIT, K_STATE = P.LOOKS, P.K_OUTFITS, P.K_SAVED, P.K_KITS, P.K_KIT, P.K_KIT_STATE
BASE = '%08x' % P.KIT_BASE
WHO = ('lucia', 'jason')
GROUPS = ('face', 'hair', 'body')
OUTFIT_SLOTS = frozenset(int(x, 16) for x in D.OUTFIT_SLOTS)
GROUP = {'head': 'face', 'eyes': 'face', 'eyecaps': 'face', 'teeth': 'face', 'brows': 'face', 'lashes': 'face',
         'overlay': 'face', 'complexion': 'face', 'decal': 'face',
         'hair': 'hair', 'haircolour': 'hair',
         'hands': 'body', 'feet': 'body', 'build': 'body', 'shape': 'body', 'tattoo': 'body'}
HEAD_ROLES = ('head', 'eyes')
KIT = SH.KIT
HEX = re.compile(r'^[0-9a-f]{8}$')

def AH():
    import charlookshash
    return charlookshash

def LM():
    import lookmend
    return lookmend

def LW():
    import lookwas
    return lookwas

def BM():
    import bodymatch
    return bodymatch

def BO():
    import bodybuild
    return bodybuild

OWN_LOOK = {
    'lucia': {'face': ['adb206b7', '9b098d4e', '144e6ee3', '9a20772d', '2e50b2e8', '5305781b', '9df06b83', '446b58a5',
                       '57a44e85', '6b138f66', '568c336a', '311dcee0', '20b0fcc8', '117d2b10', '09ee558b', '3556a951',
                       'c59b1098'],
              'hair': ['c3705dc9', 'b9691420', '776b20b8', '72c83830'],
              'body': ['07d27af3', '492eee75', 'c4a50ff5', '5ba5864b']},
    'jason': {'face': ['bf43d9dd', '90355d25', '1ffa54dc', '9bb292b4', '025f155a', '1f9f4954', '0a10293e', '404369b4',
                       '4763f298', '879757f2', '97cea2b6', '9b355f82', 'af03009b', 'af85056d', '55a08b23', '32fe9e34',
                       'b543c553'],
              'hair': ['cce8414e', '1aa4451f', '38c92bd2', 'bb795106', 'bdbfef4d', 'ca00e972'],
              'body': ['b9bab173', '25789079']}}
OUTFIT_STATES = frozenset({BASE, '0ca9532a', '1e2f0834', '9ed83011', 'a03cdd16', 'cf0f312f', '7374b376', 'f8a80346'})
WORN = 0x9d26590d
K_ACTIVE, K_LAST, K_CACHE = '$0x6a7e136d', '$0x8272bc03', '$0xcabbe057'
PARTS = GROUPS + ('outfit',)
CACHE_A, CACHE_B, CACHE_N = 12, 10, 23
EMPTY_ENTRY = (b'{"$0x65121749":{"$data":"0x00000000"},"$0x080eec39":{"$data":"0x00000000"},"$0xebacf18c":[],'
               b'"$0xb53667be":{"$data":"0x00000000"},"$0x5ecf9331":{"$data":"0x00000000"},"$0xc4d75d79":255,'
               b'"$0xf4fb3dec":255,"$0xab5d2a85":255,"$0xa41d353b":15,"$0xe13ebaf8":{"$data":"0x00000000"},'
               b'"$0x12f85293":[],"$0x9a289423":[]}')
KEEP_ROLES = frozenset({'overlay', 'eyecaps', 'teeth', 'decal', 'tattoo'})
KEEP_KITS = frozenset({'c4a50ff5', '776b20b8', '72c83830'})
OWN_KEEP = {'lucia': KEEP_KITS, 'jason': frozenset(k for k, r in C.OWN['jason'].items() if r == 'haircolour')}
OWN_BARBER = {'lucia': (), 'jason': ('colour', 'beardColour', 'shade')}
DROP_OWN_KEEP = {('lucia', 'vicki'): frozenset({'c4a50ff5', '776b20b8'})}
LOOK_BODY_EXTRA = {('lucia', 'vicki'): ('4f23a9d1', 'dd500b66', '1da907af')}
OWN_ONE = ('eyecaps', 'teeth')
HAIR_TINT = frozenset()
_TINT0 = b'"$0xc4d75d79":0,"$0xf4fb3dec":0,"$0xab5d2a85":0,'
_TINT255 = b'"$0xc4d75d79":255,"$0xf4fb3dec":255,"$0xab5d2a85":255,'

def tinted(kit, e):
    return e.replace(_TINT0, _TINT255) if kit in HAIR_TINT and e.count(_TINT0) == 1 else e

CW_CACHE = {k: tinted(k, v.encode()) for d in CW.LOOKS.values() for k, v in d['cache'].items()}
CW_LOOK = {k for d in CW.LOOKS.values() for g in GROUPS for k, _ in d[g]}
CW_OUTFIT = {k for d in CW.LOOKS.values() for k, _ in d['outfit']}
CW_NOTE = 'Matches a save confirmed working on PS5 and Xbox.'
PROVEN = frozenset({('lucia', 'mandy'), ('lucia', 'vicki'), ('lucia', 'tal_sr'), ('lucia', 'valentina')})

def proven(p):
    return (p.get('who'), p.get('id')) in PROVEN

PLAYER_CONFIRMED = {
    'hitman': {'who': 'jason', 'platform': 'PS5', 'label': 'Confirmed on PS5 (community)',
               'note': 'Load the edited slot from Load Game to see it', 'source': 'Confirmed by players (PS5)'},
    'andrea': {'who': 'lucia', 'platform': 'PS5', 'note': '',
               'source': 'Confirmed by players (PS5)'},
    'nicole': {'who': 'lucia', 'platform': 'PS5', 'note': 'Some players see scars and smudged make-up on her',
               'source': 'Confirmed by players (PS5)'},
}

def player_confirmed(p):
    e = PLAYER_CONFIRMED.get(p.get('id'))
    if not isinstance(e, dict) or p.get('id') == 'own' or (e.get('who') and e['who'] != p.get('who')):
        return None
    out = {k: str(e.get(k) or '') for k in ('platform', 'note', 'source')}
    return {**out, 'label': str(e['label'])} if e.get('label') else out

def _players(entry, p):
    pc = player_confirmed(p)
    return {**entry, 'playerConfirmed': pc} if pc else entry

SAVE_ROLES = {'17438c7f': 'bodydecal', '3ad03430': 'skinset', 'b2d1cedf': 'hair',
              '2ad6cf0d': 'haircolour', '44cdc064': 'haircolour'}
GROUP.update({'bodydecal': 'body', 'skinset': 'body'})
VICKI_BODY_ROLES = {'dd500b66': 'shape', '1da907af': 'shape'}

class _Roles(dict):

    def __missing__(self, kit):
        r = LK.role(kit)
        if r is None:
            raise KeyError(kit)
        return r

    def get(self, kit, default=None):
        return dict.get(self, kit) or LK.role(kit) or default

ROLES = _Roles({**{k: 'complexion' for k in skintones.TONES}, **{k: r for r, ks in NPCB.ROLES.items() for k in ks.split()},
                **{k: r for d in (MP.ROLES, NPC.ROLES) for r, ks in d.items() for k in ks.split()}, **C.ROLES, **SAVE_ROLES,
                **VICKI_BODY_ROLES})
WORN_ROLES = ('head', 'eyes', 'hands', 'feet', 'lashes', 'hair', 'eyecaps', 'teeth', 'overlay', 'decal', 'tattoo')
ZONE_ROLES = ('head', 'eyes', 'hair', 'hands', 'feet', 'lashes', 'eyecaps', 'teeth')
JASON_WORN_ROLES = ('hair', 'brows', 'feet', 'hands', 'head', 'eyes', 'bodydecal', 'lashes', 'eyecaps', 'teeth', 'overlay',
                    'decal', 'tattoo')
JASON_ZONE_ROLES = ('hair', 'brows', 'head', 'eyes', 'feet', 'hands', 'bodydecal', 'lashes', 'eyecaps', 'teeth')

def worn_roles(who):
    return JASON_WORN_ROLES if who == 'jason' else WORN_ROLES

def head_colour(kit):
    return kit in NHC.HEAD

def drawn_colour(kit):
    return head_colour(kit) and kit in ALL_CACHE

def _rank(roles, kit):
    if head_colour(kit):
        return roles.index('hair') + 0.5
    r = ROLES.get(kit)
    return roles.index(r) if r in roles else None

def zone_roles(who):
    return JASON_ZONE_ROLES if who == 'jason' else ZONE_ROLES

SAVE_LOOKS = {
    ('jason', 'kyle_monster'): {'face': ['f859b0c3', '01cf8d8c', '647fada3', 'bf43d9dd', '36b6a071', 'e7a02faa'],
                                'hair': ['44c7c716'], 'body': ['fb235731', '47c590ab', '17438c7f', '3ad03430']},
}
LOOK_PIECES = {
    ('jason', 'tal_kb'): {'kits': [('958612ae', BASE)], 'slots': ('a94cdcc3',),
                          'label': 'Kodak’s chain, in the outfit he wears',
                          'note': 'Kodak’s chain can go on with this look: tick it under What to change. It goes '
                                  'into the outfit Jason has on, in place of a necklace he wears there. His other '
                                  'clothes stay. Not tested on a PS5 yet.',
                          'rest': 'Only the chain: Kodak’s T-shirt, shorts, sneakers, watch and rings are pieces only '
                                  'he wears, and Save Garage can’t check the game’s drawing data for them, so Jason '
                                  'keeps his own clothes. To change those with this look, use Wear it now with this '
                                  'look in the Outfit editor.'},
}
RECIPE_PIECES = {
    ('jason', 'hitman'): {'kits': [('708d30f7', 'f9c6ddd4'), ('e9b04016', BASE), ('e6303fc8', BASE)],
                          'slots': {'708d30f7': 'a94cdcc3', 'e9b04016': '025dd593', 'e6303fc8': '01add2ee'},
                          'label': 'Add Niko’s chain, watch and tank top from his Operation Savage Glory outfit',
                          'note': 'They go into the outfit Jason has on, the tank top in place of his T-shirt. Niko’s '
                                  'open shirt from that outfit can’t go on: the game fills in part of its drawing data '
                                  'while it runs, so Save Garage can’t build it. Experimental, not tested on a PS5 yet.'},
}
PIECE_KITS = frozenset(k for d in list(LOOK_PIECES.values()) + list(RECIPE_PIECES.values()) for k, _ in d['kits'])
NPC_WEAR_CURATED = frozenset({'c3eec7e4', '10591fb9', 'd59862c3',
                             'f3b237ff', '9a02f875', 'feaf853e', 'a1f5ca2e', '9f6df893', 'cb5ba5db', '63bdda43',
                             '4d64dcd4'})
NPC_WEAR_KITS = NPC_WEAR_CURATED
EYE_COLOUR_KITS = frozenset({'9b098d4e', 'cd0b9b15', '56fa904d', '7e8e71e1', '90355d25'})
LOOK_NOTES = {
    ('jason', 'bones'): {'tattoos': frozenset({'2d3ce30b', 'cd07ec63', '7981f253', 'e7a05f8b', 'f53f0f66'}),
                         'note': 'Bones’s tattoos come with the Face and make-up part: they are drawn on his skin as '
                                 'part of his look, not written as tattoos, so the Tattoos list doesn’t show them and '
                                 'putting Jason’s own look back takes them off. Bones is bald in the game’s data, so '
                                 'the Hair part gives Jason his own shaved buzz cut.'},
    ('jason', 'freddie'): {'tattoos': frozenset({'8cd5268b', 'dbea0733'}), 'aka': 'Freddie Gibbs',
                           'note': 'Freddie’s skin decals (his tattoos or skin marks) come with the Face and make-up '
                                   'part: they are drawn on his skin as part of his look, not written as tattoos, so the '
                                   'Tattoos list doesn’t show them and putting Jason’s own look back takes them off. '
                                   'Freddie has no hairstyle in the game’s data, so the Hair part gives Jason his own '
                                   'shaved buzz cut.'},
    ('jason', 'big_mike'): {'tattoos': frozenset({'3e0977fa'}),
                            'note': 'Big Mike’s skin decal (a tattoo or skin mark) comes with the Face and make-up '
                                    'part: it is drawn on his skin as part of his look, not written as a tattoo, so the '
                                    'Tattoos list doesn’t show it and putting Jason’s own look back takes it off. Big '
                                    'Mike has no hairstyle in the game’s data, so the Hair part gives Jason his own '
                                    'shaved buzz cut.'},
    ('jason', 'dardan'): {'tattoos': frozenset({'8f7da0f0'}),
                          'note': 'Dardan’s skin decal (a tattoo or skin mark) comes with the Face and make-up part: it '
                                  'is drawn on his skin as part of his look, not written as a tattoo, so the Tattoos '
                                  'list doesn’t show it and putting Jason’s own look back takes it off. Dardan has no '
                                  'hairstyle in the game’s data, so the Hair part gives Jason his own shaved buzz cut.'},
    ('jason', 'jermaine_dukes'): {'tattoos': frozenset({'67c9e614', '3e73af87', 'bd20cc39'}),
                                  'note': 'Jermaine Dukes’s skin decals (his tattoos or skin marks) come with the Face '
                                          'and make-up part: they are drawn on his skin as part of his look, not written '
                                          'as tattoos, so the Tattoos list doesn’t show them and putting Jason’s own '
                                          'look back takes them off. Jermaine Dukes has no hairstyle in the game’s '
                                          'data, so the Hair part gives Jason his own shaved buzz cut.'},
}
LOOK_NOTES[('jason', 'drequan')] = {
    'tattoos': frozenset(),
    'note': 'Players report mixed results: some see Dre’Quan, others see only the hair change and Jason’s beard gone, '
            'with Jason’s own face. If Jason’s face is still there, load the same save once more.'}
LOOK_NOTES[('lucia', 'vicki')] = {
    'tattoos': frozenset(),
    'note': 'Vicki is written with her own skin and tattoos and her black hair with the magenta streaks. The streaks are confirmed on a PS5 '
            'and not tested on every console. To take everything off again, put Lucia’s own look back.'}
LOOK_NOTES[('lucia', 'nastydimez_roxyrashad')] = {
    'tattoos': frozenset(),
    'note': 'Roxy comes with her curly braid and its blonde streaks. The streaks are written the way Vicki’s are, but '
            'Roxy’s have not been tested in the game yet. The straight black bob is a separate look, '
            'right beside this one.'}
MAKEUP_DECALS = frozenset({'bdee046e', 'a28df068'})
BODY_DECALS = frozenset({'d7ecebfc'})
SCAR_DECALS = frozenset({'0eddee95'})
LOOK_TATTOOS = frozenset(k for d in LOOK_NOTES.values() for k in d['tattoos']) | MAKEUP_DECALS | BODY_DECALS
GEN_CACHE ={k: v.encode() for k, v in CC.entries().items()}
SAVE_CACHE = {k: v.encode() for d in getattr(CW, 'JASON', {}).values() for k, v in d['cache'].items()}
COMMUNITY = {
    ('lucia', 'nicole'): {'name': 'Nicole', 'about': 'From a community save'},
}
_CM = {(d['who'], k.partition('/')[2]): d for k, d in getattr(CW, 'COMMUNITY', {}).items()}
LEGACY = {key: {k for g in GROUPS for k, _ in d[g] if k not in C.OWN[key[0]]} for key, d in _CM.items()
          if key not in COMMUNITY}
RECIPE = {('jason', 'hitman'): NK}
RECIPE_GROUPS = {('jason', 'hitman'): {
    'face': ['170f2941', '8ef98587', '934d0ddf', '8989f992', '29cc4614'],
    'hair': ['053530ba', '567b2746', 'a0230adc'],
    'body': ['8c352341', '6326fdcb', 'c03ab001', '75d96b01'],
    'outfit': ['0e88fd75', 'c13e6c56', '38c22bfa', 'd770593c']}}
RECIPE_KEEP = {('jason', 'hitman'): ('6f26d753', '76978833', 'b2024167', 'c8c73da0')}

def _recipe_check():
    for key, nk in RECIPE.items():
        own = C.OWN[key[0]]
        mine = [k for g in RECIPE_GROUPS[key].values() for k in g]
        lists = {k for ks in nk.RECORDS.values() for k in ks}
        if (len(mine) != len(set(mine)) or set(mine) | set(RECIPE_KEEP[key]) | {nk.TEE} != {k for k in lists if k not in own}
                or nk.RECORDS[nk.ACTIVE][2] != nk.HEAD or nk.RECORDS[nk.ACTIVE][-1] != nk.TEE):
            raise ValueError('recipe groups')

_recipe_check()
COMMUNITY_CACHE = {k: v.encode() for (who, _), d in _CM.items() for k, v in d['cache'].items()
                   if k not in GEN_CACHE and k not in C.OWN[who]}
ALL_CACHE = {**GEN_CACHE, **SAVE_CACHE, **COMMUNITY_CACHE, **CW_CACHE}
CUSTOM_CACHE = extras_drawdata.Lazy(ALL_CACHE)
ALL_CACHE = extras_drawdata.Lazy(ALL_CACHE, (*LK.kits(), *(k for ks in MP.ROLES.values() for k in ks.split())))

def _unpack(s):
    return [[x[:8], x[9:] if len(x) > 8 else BASE] for x in s.split()]

_CALLED = {'dick_pic': 'Phone Pic', 'naked_john': 'John', 'porn_actor': 'Film Actor'}

def _called(pid, name):
    return _CALLED.get(pid) or (re.sub(r'(?: Sexy| Revealing)? Nude\b', '', name) if name.startswith('Nudist ') else name)

def _npc():
    for pid, model, who, kind, name, n, face, hair, body, outfit in NPC.LOOKS:
        yield {'id': pid, 'model': model, 'who': who, 'fit': 'fr1' if who == 'lucia' else 'mr1', 'name': _called(pid, name), 'about': '',
               'src': 'gen', 'gen': True, 'kind': kind, 'outfits': n, 'face': _unpack(face), 'hair': _unpack(hair),
               'body': _unpack(body or (NPCB.BODY.get(pid, '') if kind == 'people' else '')), 'outfit': _unpack(outfit)}

def _added():
    for pid, model, who, kind, more, name, picked, face, hair in MP.LOOKS:
        yield {'id': pid, 'model': model, 'who': who, 'fit': 'fr1' if who == 'lucia' else 'mr1', 'name': name, 'about': '',
               'src': 'gen', 'gen': True, 'kind': kind, 'outfits': 0, 'more': more, 'picked': picked, 'face': _unpack(face),
               'hair': _unpack(hair), 'body': [], 'outfit': []}

def worn_candidates(p):
    if p.get('cw') or p['id'] == 'own' or p.get('src') == 'story':
        return []
    own, order = C.OWN[p['who']], worn_roles(p['who'])
    hair = any(ROLES.get(k) == 'hair' and k not in own for k, _ in p.get('hair') or [])
    kits = [(k, s) for g in GROUPS for k, s in p.get(g) or []
            if (hair if head_colour(k) else k not in own) and _rank(order, k) is not None]
    return [list(x) for x in sorted(kits, key=lambda x: _rank(order, x[0]))]

def face_only(p):
    if p.get('kind') == 'people':
        return False
    own = C.OWN[p['who']]
    return not any(ROLES.get(k) in ('hands', 'feet') and k not in own for k, _ in p.get('body') or [])

def worn_of(p):
    return [x for x in worn_candidates(p) if x[0] in ALL_CACHE or head_colour(x[0])]

def _drawn_kits(p, group):
    who = p['who']
    roles = frozenset(zone_roles(who)) | {'haircolour'}
    return [k for k, _ in p.get(group) or [] if k not in C.OWN[who] and ROLES.get(k) in roles]

def _bucket(kits):
    missing = [k for k in kits if k not in ALL_CACHE]
    return {'cached': len(kits) - len(missing), 'total': len(kits), 'missing': missing}

def _part(b):
    return 'full' if not b['total'] or not b['missing'] else 'none' if not b['cached'] else 'partial'

def cache_coverage(p):
    who = p['who']
    skinroles = SKIN_ROLES & (frozenset(zone_roles(who)) | {'haircolour'})
    groups = {g: _bucket(_drawn_kits(p, g)) for g in GROUPS}
    skin = _bucket([k for g in GROUPS for k, _ in p.get(g) or []
                    if k not in C.OWN[who] and ROLES.get(k) in skinroles])
    parts = {g: _part(b) for g, b in groups.items()}
    return {'full': all(not b['missing'] for b in groups.values()), 'parts': parts,
            **groups, 'skin': skin}

def coverage_brief(p):
    c = cache_coverage(p)
    return {'full': c['full'], 'parts': c['parts']}

SKIN_ROLES = frozenset({'hands', 'feet', 'complexion', 'overlay', 'skinset'})
SKIN_NOTE = 'Skin may not match this character in game (not confirmed on a PS5).'
FACE_LOOK_NOTE = ('This is a face and hair look. The neck and skin tone may not perfectly match the body, and eye '
                  'colour is not changed.')

def _role(who, kit):
    return C.OWN[who].get(kit) or ROLES.get(kit)

def own_skin_strips(p):
    if p.get('id') == 'own' or p.get('src') in ('own', 'story'):
        return False
    own = C.OWN[p['who']]
    return any(ROLES.get(k) in SKIN_ROLES and k not in own for g in GROUPS for k, _ in p.get(g) or [])

def skin_unsure(p):
    if p.get('cw') or p.get('src') in ('save', 'community') or proven(p):
        return False
    return own_skin_strips(p)

def skin_marks(p):
    return [k for k, _ in p.get('face') or [] if ROLES.get(k) == 'overlay']

def without_marks(p):
    off = set(skin_marks(p))
    return {**p, 'omitMarks': True, **{g: [list(x) for x in p.get(g) or [] if x[0] not in off] for g in ('face', 'worn')}}

def marks_entry(p):
    n = 0 if proven(p) or p.get('whole') or p.get('rawworn') else len(skin_marks(p))
    return {'marks': n} if n else {}

def own_skin(p):
    who = p['who']
    keep = lambda x: _role(who, x[0]) not in SKIN_ROLES
    return {**p, **{g: [list(x) for x in p.get(g) or [] if keep(x)] for g in GROUPS},
            'worn': [list(x) for x in p.get('worn') or [] if keep(x)], 'ownSkin': True}

def skin_fill(who, group):
    out = {}
    for k in OWN_LOOK[who].get(group, ()):
        r = C.OWN[who].get(k)
        if r in SKIN_ROLES and r not in KEEP_ROLES and k not in OWN_KEEP[who]:
            out.setdefault(r, []).append(k)
    return out

EXPERIMENTAL = (
    {'id': 'redneck17b', 'model': '0x5d4c75e3a4f64366', 'who': 'lucia', 'fit': 'fr1', 'name': 'Sable (Redneck Pool)',
     'about': '', 'src': 'gen', 'gen': True, 'kind': 'cast', 'outfits': 20,
     'face': [['9aafe86d', BASE], ['9a20772d', BASE], ['adb206b7', BASE], ['85b3e49b', BASE], ['da4d2c04', BASE],
              ['ed030e9a', BASE], ['69967828', BASE]],
     'hair': [['d0ca3df5', BASE], ['2610cc2d', BASE], ['b729b424', BASE]],
     'body': [['806b7d17', BASE], ['2d338191', BASE], ['b98321b7', BASE], ['53f9a174', BASE], ['1d7862a3', BASE],
              ['f4c409ac', BASE], ['10ab62cb', BASE], ['e619434a', BASE], ['0a287f71', BASE], ['e50b1137', BASE]],
     'outfit': []},
    {'id': 'bella_npc15', 'model': '0x08DF843E0D78A193', 'who': 'lucia', 'fit': 'fr1', 'name': 'Bella (JOH Hostess)',
     'about': '', 'src': 'gen', 'gen': True, 'kind': 'people', 'outfits': 11,
     'face': [['3cd8ba84', BASE], ['9a20772d', BASE], ['adb206b7', BASE], ['0729c39e', BASE], ['2c95832e', BASE],
              ['32e6191c', BASE]],
     'hair': [['9b192bf8', BASE], ['d7a20425', BASE], ['076fa456', BASE], ['103632d5', BASE]],
     'body': [], 'outfit': []},
    {'id': 'pg_tattoo_artist', 'model': 's_f_x_pg_tattooparlour_casual_mixed_low_00', 'who': 'lucia', 'fit': 'fr1',
     'name': 'PG Tattoo Artist', 'about': '', 'src': 'gen', 'gen': True, 'kind': 'people', 'outfits': 1,
     'face': [['56fa904d', BASE], ['9a20772d', BASE], ['adb206b7', BASE], ['6a37d124', BASE], ['ac0ee7d7', BASE],
              ['11d5c4f0', BASE]],
     'hair': [['22db74fa', BASE], ['103632d5', BASE], ['f34625b2', BASE], ['72c83830', BASE]],
     'body': [], 'outfit': []},
)
EXPERIMENTAL = EXPERIMENTAL + tuple(
    {'id': pid, 'model': None, 'who': d['who'], 'fit': 'fr1' if d['who'] == 'lucia' else 'mr1', 'name': d['name'],
     'about': '', 'src': 'gen', 'gen': True, 'kind': d['kind'], 'outfits': 1,
     'face': [list(x) for x in d['face']], 'hair': [list(x) for x in d['hair']], 'body': [list(x) for x in d['body']],
     'outfit': [list(x) for x in d['outfit']], 'worn': [list(x) for x in d['worn']], 'zone': list(d['zone']),
     'after': list(d['after']), 'looked': list(d['looked']), 'cache': {k: v.encode() for k, v in d['cache'].items()},
     'cw': True, 'community': True, 'rawworn': True, 'faceOnly': False}
    for pid, d in FLD.LOOKS.items())
EXPERIMENTAL_IDS = frozenset((p['who'], p['id']) for p in (*EXPERIMENTAL, *_added()))
RAWWORN_IDS = frozenset((p['who'], p['id']) for p in EXPERIMENTAL if p.get('rawworn'))
LOOK_NOTES[('lucia', 'redneck17b')] = {
    'tattoos': frozenset(),
    'note': 'This is an experimental look for a redneck character, not tested on a console. Her face, hair and '
            'own small build (skin tone, hands, feet and body shape) are all written, so she comes out as herself '
            'and not with Lucia’s body. Her white hair may load in a different or default colour. To keep your own '
            'skin, tick Keep the player’s own skin. To take the look off again, put Lucia’s own look back.'}
_FORCE_NOTE = ('This is an experimental look, not tested on a console. It has no head of its own, so Lucia keeps her '
               'own head and only part of the look is written. The body or some parts may not show correctly, or '
               'may use a default look or the wrong skin tone. Keep a backup of your save. To take the look off '
               'again, put Lucia’s own look back.')
for _fid in ('alien_npc15', 'mangrove_npc15'):
    LOOK_NOTES[('lucia', _fid)] = {'tattoos': frozenset(), 'note': _FORCE_NOTE}

OWN_COLOUR = {('lucia', 'vicki'): '2ad6cf0d', ('lucia', 'nastydimez_roxyrashad'): '44cdc064',
              ('lucia', 'nastydimez_baelux'): '7d779edb', ('lucia', 'raina_koleva'): '33b76c1a'}
OWN_COLOUR_NAMES = {'2ad6cf0d': 'Vicki', '44cdc064': 'Roxy', '7d779edb': 'Baelux', '33b76c1a': 'Raina'}
CW_COLOURED = {'2ad6cf0d': '49ac91c5'}
ROXY, ROXY_BRAID, ROXY_BOB = ('lucia', 'nastydimez_roxyrashad'), 'b2d1cedf', ('14544470', 'ab69479f')
ROXY_BOB_ID = 'nastydimez_roxyrashad_hair2'

ONE_COLOUR = {('jason', 'andres_deleon'): 'c658913f'}
SKIN_FIX = {('lucia', 'bailey'): (('85de0416', 'c8446963', 'e04dc647', '6419d411'), {'55a08b23': '14e0819e'})}

def _skin_fix(p):
    out, swap = SKIN_FIX.get((p['who'], p['id']), ((), {}))
    return {**p, 'face': [[swap.get(k, k), s] for k, s in p['face'] if k not in out]} if out else p

def _own_colour(p):
    colour = OWN_COLOUR.get((p['who'], p['id']))
    if not colour:
        return p
    hair = [[k, s] for k, s in p['hair'] if not head_colour(k)]
    if (p['who'], p['id']) == ROXY:
        hair = [[ROXY_BRAID if k == ROXY_BOB[0] else k, s] for k, s in hair]
    p = {**p, 'hair': hair + [[colour, BASE]]}
    style = CW_COLOURED.get(colour)
    if p.get('cw') and style:
        at = next(i for i, (k, _) in enumerate(p['worn']) if k == style)
        p['worn'] = p['worn'][:at + 1] + [[colour, BASE]] + p['worn'][at + 1:]
    return p

def _presets():
    out = {}
    for p in C.PRESETS:
        w = CW.LOOKS.get(p['id']) if p['who'] == 'lucia' else None
        if w:
            p = {**p, 'src': 'save', 'confirmed': True, 'cw': True, 'note': CW_NOTE,
                 **{g: [list(x) for x in w[g]] for g in GROUPS + ('worn', 'outfit')}, 'looked': list(w.get('looked', []))}
            extra = LOOK_BODY_EXTRA.get((p['who'], p['id']))
            if extra:
                have = {k for k, _ in p['body']}
                p['body'] = p['body'] + [[k, BASE] for k in extra if k not in have]
            p = _own_colour(p)
        elif p['src'] != 'story':
            if (p['who'], p['id']) in ONE_COLOUR:
                p = {**p, 'hair': [x for x in p['hair'] if x[0] != ONE_COLOUR[p['who'], p['id']]]}
            p = _skin_fix(p)
            p = {**p, 'worn': worn_of(p), 'faceOnly': face_only(p)}
        out[(p['who'], p['id'])] = p
    gen = {(p['who'], p['id']): p for p in _npc()}
    for key, nk in RECIPE.items():
        g, rg = gen.get(key), RECIPE_GROUPS[key]
        if not g or key in out:
            continue
        out[key] = {**g, 'name': 'Niko Bellic', 'about': '', 'src': 'community', 'gen': False, 'cw': True,
                    'community': True, 'recipe': True, 'whole': True, 'faceOnly': False,
                    **{x: [[k, nk.STATE] for k in rg[x]] for x in GROUPS + ('outfit',)},
                    'worn': [[k, nk.STATE] for k in nk.RECORDS[nk.ACTIVE] if k not in C.OWN[key[0]]],
                    'zone': [], 'after': [], 'looked': [], 'cache': {}}
    for key, w in _CM.items():
        g, c = gen.get(key), COMMUNITY.get(key)
        if not g or not c or key in out:
            continue
        out[key] = {**g, 'name': c['name'], 'about': c['about'], 'src': 'community', 'gen': False, 'cw': True,
                    'community': True, 'faceOnly': False, **{x: [list(y) for y in w[x]] for x in GROUPS + ('worn', 'outfit')},
                    'zone': list(w['zone']), 'after': list(w['after']), 'looked': list(w['looked']),
                    'cache': {k: v.encode() for k, v in w['cache'].items() if k in ALL_CACHE}}
    for p in gen.values():
        fix = SAVE_LOOKS.get((p['who'], p['id']))
        if fix:
            p.update({g: [[k, BASE] for k in fix[g]] for g in GROUPS}, save=True)
        if (p['who'], p['id']) == ROXY:
            bob = {**p, 'id': ROXY_BOB_ID, 'name': p['name'] + ', Straight bob', 'outfits': 4}
            bob['worn'], bob['faceOnly'] = worn_of(bob), face_only(bob)
            out.setdefault((p['who'], ROXY_BOB_ID), bob)
        p = _own_colour(p)
        p['worn'], p['faceOnly'] = worn_of(p), face_only(p)
        pc = LOOK_PIECES.get((p['who'], p['id']))
        if pc:
            p['pieces'] = [list(x) for x in pc['kits']]
        out.setdefault((p['who'], p['id']), p)
    for p in EXPERIMENTAL:
        p = {**p, 'face': [list(x) for x in p['face']], 'hair': [list(x) for x in p['hair']],
             'body': [list(x) for x in p['body']], 'outfit': [list(x) for x in p['outfit']]}
        if p.get('rawworn'):
            p = {**p, 'worn': [list(x) for x in p.get('worn') or []], 'zone': list(p.get('zone') or []),
                 'after': list(p.get('after') or []), 'looked': list(p.get('looked') or []),
                 'cache': {k: (v if isinstance(v, bytes) else v.encode()) for k, v in (p.get('cache') or {}).items()}}
        else:
            p['worn'], p['faceOnly'] = worn_of(p), face_only(p)
        out.setdefault((p['who'], p['id']), p)
    for p in _added():
        p['worn'], p['faceOnly'] = worn_of(p), face_only(p)
        out.setdefault((p['who'], p['id']), p)
    for who in WHO:
        out[(who, 'own')] = {'id': 'own', 'who': who, 'name': P.NAME[who], 'model': ('player_story000_00' if who == 'lucia'
                                                                                     else 'player_story000_01'),
                             'src': 'own', **{g: [[k, BASE] for k in OWN_LOOK[who][g]] for g in GROUPS}, 'outfit': []}
    return out

PRESETS = _presets()
_PRESET_KITS = {}
for _p in PRESETS.values():
    for _g in GROUPS:
        for _k, _s in _p[_g]:
            _PRESET_KITS.setdefault(_k, _g)
SKIN_OUT = {k for ks, _ in SKIN_FIX.values() for k in ks}
for _k in SKIN_OUT:
    _PRESET_KITS.setdefault(_k, 'face')
WORN_KITS = CW_LOOK | {k for p in PRESETS.values() if not p.get('cw') for k, _ in p.get('worn') or []} | {
    k for p in PRESETS.values() if p.get('community') for g in GROUPS for k, _ in p[g] if k not in C.OWN[p['who']]} | (
    PIECE_KITS) | SKIN_OUT | {k for ks in LEGACY.values() for k in ks} | (
    NHC.HEAD - {k for w in WHO for k in OWN_LOOK[w]['hair']})
CW_ORDER = {'vicki': ('9187134f', '9c73231c', '0a4780c5', 'c16b785b', '535c3858', '01f83d44', '4a8df156', '55bc168d',
                      '3845e72b', '103632d5', '4ddc4266', 'd7ecebfc', 'a18db6f1', 'c05b9e31', 'ce4dee0e', '85de0416',
                      'b6eb5ca8', '3f39c350', '9349b1d7', '56c8472f', 'c4f3abea')}
_ZRANK, _ARANK = {}, {}
for _d in CW.LOOKS.values():
    for _i, _k in enumerate(_d['zone']):
        _ZRANK.setdefault(_k, _i)
    for _i, _k in enumerate(_d['after']):
        _ARANK.setdefault(_k, _i)
_HAIR = (SH.STORY_STYLE_IDS | hairdata.STYLES | hairkits.STYLES | hairdata.COLOURS | {SH.STORY_COLOUR}
         | {int(x, 16) for x in BD.ALL_STYLES} | {int(x, 16) for x in BD.ALL_COLOURS}
         | {int(x, 16) for x in HS.BANDS | set(HS.CUTS)})
_FACE = BB.BROW_IDS | BB.LASH_IDS
_BEARD = BB.BEARD_KITS | set(BB.BC_ITEMS) | set(BB.BC_SUBS) | {int(x, 16) for x in BD.ALL_BEARD_COLOURS}

_SESSION = contextvars.ContextVar('charlooks_session', default=None)

@contextlib.contextmanager
def session_scope(customs):
    token = _SESSION.set({k: v for k, v in customs.items()} if customs else None)
    try:
        yield
    finally:
        _SESSION.reset(token)

def _session():
    return _SESSION.get() or {}

_LIB = None

def library():
    global _LIB
    if _LIB is None:
        import charlooksadd
        _LIB = charlooksadd.library()
    return _LIB

def _more():
    s = _session()
    return {**library(), **s} if s else library()

def _preset(who, pid):
    s = _session()
    if (who, pid) in s:
        return s[(who, pid)]
    return PRESETS.get((who, pid)) or library().get((who, pid))

def _has_preset(who, pid):
    return _preset(who, pid) is not None

def group_of(who, kit):
    r = C.OWN[who].get(kit) or ROLES.get(kit)
    if r:
        return GROUP[r]
    if kit in _PRESET_KITS:
        return _PRESET_KITS[kit]
    h = int(kit, 16)
    if who == 'jason' and h in _BEARD:
        return 'face'
    e = items.ITEMS.get(h)
    if e and e['k'] == 'hair':
        return 'face' if who == 'jason' and int(e['s'], 16) in (BB.SLOT['beard'], BB.SLOT['beardColour']) else 'hair'
    if h in _HAIR:
        return 'hair'
    if h in _FACE or (who == 'jason' and h in _BEARD):
        return 'face'
    return GROUP.get(LK.role(kit))

GROOMING = {'jason': ('brows', 'overlay'), 'lucia': ('brows', 'lashes')}

def grooming(who, kit):
    r = C.OWN[who].get(kit)
    if r in GROOMING[who]:
        return r
    if who == 'jason':
        return 'brows' if HEX.match(kit or '') and int(kit, 16) in _BEARD else None
    k = _bkind(who, kit)
    return k if k in ('brows', 'lashes') else None

def own_grooming_out(who, kits, p):
    brings = {ROLES.get(k) for k, _ in p.get('face') or [] if k not in C.OWN[who]}
    mine = {k for k, _ in p.get('worn') or []}
    return [(k, s) for k, s in kits if k in mine or not (grooming(who, k) and (who == 'jason' or grooming(who, k) in brings))]

_BRINGS = {}

def _brings(who, p):
    key = (who, p.get('id'), bool(p.get('ownSkin')), bool(p.get('omitScars')), bool(p.get('omitMarks')))
    if key not in _BRINGS:
        kits = {k for g in GROUPS for k, _ in p.get(g) or []}
        kinds = {_bkind(who, k) for k in kits} - {None}
        if 'beardColour' in kinds or 'shade' in kinds:
            kinds |= {'beardColour', 'shade'}
        _BRINGS[key] = (kits, {C.OWN[who].get(k) or ROLES.get(k) for k in kits}, kinds)
    return _BRINGS[key]

def dropped_keep(who, preset):
    if preset.get('ownSkin'):
        return frozenset()
    return DROP_OWN_KEEP.get((who, preset.get('id')), frozenset())

def keeps_own(who, kit, preset):
    kits, roles, kinds = _brings(who, preset)
    if kit in kits:
        return False
    r = C.OWN[who].get(kit)
    if r in SKIN_ROLES and preset.get('ownSkin'):
        return True
    if r == 'complexion':
        return 'complexion' not in roles
    if r in OWN_ONE:
        return r not in roles
    if (r in KEEP_ROLES or kit in OWN_KEEP[who]) and kit not in dropped_keep(who, preset):
        return True
    if drawn_colour(kit) and kit not in C.OWN[who]:
        return False
    k = _bkind(who, kit)
    return k in OWN_BARBER[who] and k not in kinds

def look_group(who, kit, preset):
    if preset.get('confirmed'):
        r = C.OWN[who].get(kit)
        if (kit in KEEP_KITS or r in KEEP_ROLES) and kit not in dropped_keep(who, preset):
            return None
        if preset.get('ownSkin') and r in SKIN_ROLES:
            return None
        return group_of(who, kit)
    g = group_of(who, kit)
    if g is None or preset.get('id') == 'own' or preset.get('src') in ('own', 'story'):
        return g
    return None if keeps_own(who, kit, preset) else g

def is_head(who, kit):
    return (C.OWN[who].get(kit) or ROLES.get(kit)) in HEAD_ROLES

def unlisted(who, recs):
    return any(_stranger(kits) for _, _, kits in recs)

def _stranger(kits):
    return any(LK.role(k) in HEAD_ROLES for k, _ in kits or ())

def _entry(t, who):
    try:
        s, _ = fl.walk(t, fl.CODE, fl.key(LOOKS), K_OUTFITS)
        mine = []
        for a, _ in fl.elements(t, s):
            if t[a] != ord('{'):
                continue
            m = {k: (vs, ve) for k, vs, ve in fl.members(t, a)}
            if '$key' in m and t[slice(*m['$key'])] == b'"0x%08x"' % P.OUTFIT_KEY[who]:
                mine.append(m)
    except (fl.FeatureError, KeyError, IndexError, ValueError) as e:
        raise fl.FeatureError('looks_layout', 'entry') from e
    if len(mine) != 1:
        raise fl.FeatureError('looks_layout', 'entry_missing' if not mine else 'entry_twice')
    m = mine[0]
    if K_SAVED not in m or t[m[K_SAVED][0]] != ord('['):
        raise fl.FeatureError('looks_layout', 'records')
    return m

def records(t, who):
    m = _entry(t, who)
    out = []
    for ra, _ in fl.elements(t, m[K_SAVED][0]):
        if t[ra] != ord('{'):
            continue
        rm = {k: (vs, ve) for k, vs, ve in fl.members(t, ra)}
        key = re.fullmatch(rb'"0x([0-9a-f]{8})"', t[slice(*rm.get('$key', (0, 0)))])
        if not key or K_KITS not in rm or t[rm[K_KITS][0]] != ord('['):
            continue
        slot = int(key.group(1), 16)
        if slot in OUTFIT_SLOTS or slot == WORN:
            continue
        kits, odd = [], False
        for ka, kz in fl.elements(t, rm[K_KITS][0]):
            k = KIT.fullmatch(t[ka:kz])
            if k:
                kits.append((k.group(1).decode(), k.group(2).decode()))
            else:
                odd = True
                hx = re.search(rb'"0x([0-9a-f]{8})"', t[ka:kz])
                kits.append((hx.group(1).decode() if hx else '', None))
        if any(is_head(who, k) for k, _ in kits):
            out.append((slot, rm[K_KITS], None if odd else kits))
    return out

LOOK_SLOTS = frozenset((0x13cbed55, 0x2750d0b2, 0x3db5f65a, 0xa714bf1a))
FACELESS_OWN = 6

def faceless(t, who):
    if records(t, who):
        return []
    own = {k for g in GROUPS for k, _ in _preset(who, 'own')[g]}
    return [(slot, span, kits) for slot, (span, kits) in _slots(t, who).items()
            if slot in LOOK_SLOTS and kits and len(own & {k for k, _ in kits}) >= FACELESS_OWN]

def _whole_groups(who, kits, preset, parts):
    have = {k for k, _ in kits}
    out = list(kits)
    for g in parts:
        if not any(group_of(who, k) == g for k in have):
            at = next((i for i, (k, _) in enumerate(out) if group_of(who, k) == 'hair'), len(out))
            out[at:at] = [(k, s) for k, s in preset[g]]
    return out

def shop_piercing(kit):
    e = items.ITEMS.get(int(kit, 16)) if HEX.match(kit or '') else None
    return bool(e and e['k'] == 'piercing' and e.get('l') == 1)

def look_piercing(kit):
    if not HEX.match(kit or ''):
        return False
    e = items.ITEMS.get(int(kit, 16))
    if e and e['k'] == 'piercing':
        return True
    n = (e or {}).get('n') or (garmentdata.FOUND.get(kit) or [''])[0]
    return bool(re.match(r'garment_s01_piercing', n or ''))

def takes_piercings(preset, parts):
    return 'face' in parts and preset.get('id') != 'own' and preset.get('src') not in ('own', 'story')

def kept(who, kits, drop=()):
    nails = {AH().NA.part_of(k) for k in drop} - {None}
    return [(k, s) for k, s in kits if group_of(who, k) is None and not look_piercing(k) and k not in drop
            and not (nails and AH().NA.part_of(k) in nails)]

def reskin(who, kits, preset, parts):
    out, done, put = [], set(), set()
    mine = preset.get('ownSkin')
    has = {C.OWN[who].get(k) for k, _ in kits if k not in OWN_KEEP[who]} if mine else set()
    pierce = takes_piercings(preset, parts)
    for k, s in kits:
        if pierce and look_piercing(k):
            continue
        g = look_group(who, k, preset)
        mark = (g is None and mine and C.OWN[who].get(k) in SKIN_ROLES - KEEP_ROLES and k not in OWN_KEEP[who]
                and group_of(who, k) in parts)
        if g in parts or mark:
            gg = group_of(who, k) if mark else g
            if gg not in done:
                done.add(gg)
                put.update(range(len(out), len(out) + len(preset[gg])))
                out += [(x, y) for x, y in preset[gg]]
                if mine:
                    out += [(x, BASE) for r, xs in skin_fill(who, gg).items() if r not in has for x in xs]
            if not mark:
                continue
        out.append((k, s))
    brought = {kind for kind in BB.DOUBLED if any(_bkind(who, out[i][0]) == kind for i in put)}
    if brought:
        out = [x for i, x in enumerate(out) if i in put or _bkind(who, x[0]) not in brought or group_of(who, x[0]) is None]
    return out

try:
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bodysliders.json'), encoding='utf-8') as _f:
        _BS = json.load(_f)
    SLIDERS = _BS['sliders']
    SHAPE_LAYER = dict(_BS['layers'])
except Exception:
    SLIDERS, SHAPE_LAYER = [], {}
SLIDER_KITS = {k: s['id'] for s in SLIDERS for _, k in s['opts']}
for _k in SHAPE_LAYER:
    ROLES.setdefault(_k, 'shape')

def _sliders(who, c):
    if not isinstance(c, dict) or not c or len(c) > len(SLIDERS):
        raise fl.FeatureError('bad_request', who)
    ids = {s['id'] for s in SLIDERS}
    for layer, kit in c.items():
        if layer not in ids or not isinstance(kit, str) or (kit and SLIDER_KITS.get(kit) != layer):
            raise fl.FeatureError('bad_request', who)
    return dict(c)

GROOM_FIRST = frozenset(('style', 'colour', 'beard', 'beardColour', 'shade'))
SLIDER_LAYERS = frozenset(s['id'] for s in SLIDERS)

def body_shape(who, kits, pick):
    if not pick:
        return kits
    new = [(k, BASE) for _layer, k in sorted(pick.items()) if k]
    rest = [(i, x) for i, x in enumerate(kits) if SHAPE_LAYER.get(x[0]) not in pick]
    shaped = [i for i, (k, _) in enumerate(kits) if k in SHAPE_LAYER]
    if shaped:
        at = shaped[-1] + 1
    else:
        body = [i for i, (k, _) in enumerate(kits) if group_of(who, k) == 'body']
        if not body:
            return kits
        at = body[-1] + 1
    groom = next((i for i, (k, _) in enumerate(kits) if _bkind(who, k) in GROOM_FIRST), None)
    if groom is not None and groom < at:
        at = groom
    late = {i for i, (k, _) in rest if i >= at and SHAPE_LAYER.get(k) in SLIDER_LAYERS}
    return ([x for i, x in rest if i < at] + [x for i, x in rest if i in late] + new
            + [x for i, x in rest if i >= at and i not in late])

def look_shape(who, kits, preset, parts, pick):
    new = body_shape(who, reskin(who, kits, preset, parts), pick)
    if pick:
        for _ in range(3):
            again = body_shape(who, reskin(who, new, preset, parts), pick)
            if again == new or sorted(again) != sorted(new):
                break
            new = again
    return new

def shape_now(who, recs):
    for _slot, _span, kits in recs:
        if kits:
            return {SLIDER_KITS[k]: k for k, _ in kits if k in SLIDER_KITS}
    return {}

def reset_shape(who, kits):
    return [x for x in kits if SHAPE_LAYER.get(x[0]) not in SLIDER_LAYERS]

def _bkind(who, kit):
    return BB._kind(who, int(kit, 16)) if HEX.match(kit or '') else None

def now(who, recs):
    heads = {k for _, _, kits in recs if kits for k, _ in kits if is_head(who, k)}
    if not heads:
        return None
    head = lambda k: (C.OWN[who].get(k) or ROLES.get(k)) == 'head'
    cands, added = {}, {}
    more = _more()
    for (w, pid), p in {**PRESETS, **more}.items():
        if w == who and any(k in heads for k, _ in p['face'] if head(k)):
            (added if p.get('more') else cands).setdefault(pid, []).append({k for g in GROUPS for k, _ in p[g] if k not in C.OWN[who]})
    for (w, pid), ks in LEGACY.items():
        if w == who and any(head(k) for k in ks & heads):
            cands.setdefault(pid, []).append(ks)
    if added:
        have = {k for _, _, kits in recs if kits for k, _ in kits}
        best = max(added, key=lambda pid: (added[pid][0] <= have, len(added[pid][0] & have)))
        if not cands or added[best][0] <= have and all(len(ks & have) < len(added[best][0]) for v in cands.values() for ks in v):
            return best
    found = set(cands)
    if len(found) > 1:
        have = {k for _, _, kits in recs if kits for k, _ in kits}
        share = {}
        for pid in found:
            share[pid] = max((len(ks & have), len(ks & have) / len(ks)) if ks else (0, 0) for ks in cands[pid])
        top = max(share.values())
        best = [pid for pid in found if share[pid] == top]
        if len(best) > 1:
            best = [pid for pid in best if (who, pid) not in more or (who, pid) in PRESETS] or best
        if len(best) == 1:
            return best[0]
    if len(found) == 1:
        return found.pop()
    return 'mixed' if found else None

def _text(kits):
    return b'[' + b','.join(b'{"$0x65121749":{"$data":"0x%s"},"$0x3eaddcd7":{"$data":"0x%s"}}' % (k.encode(), s.encode())
                            for k, s in kits) + b']'

def _choice(who, c):
    if not isinstance(c, dict) or set(c) - {'preset', 'parts', 'restore', 'shape', 'size', 'ownSkin', 'omitMandyDecals', 'omitScars', 'omitMarks', 'addPieces', 'redraw', 'custom', 'bare', 'hashes', 'resetShape', 'repair', 'bodySkin'} or ('preset' in c and 'restore' in c):
        raise fl.FeatureError('bad_request', who)
    if 'repair' in c:
        if c['repair'] not in LM().REPAIRS or set(c) - {'repair', 'shape'}:
            raise fl.FeatureError('bad_request', who)
        return ('preset', (LM().look(who, c['repair']), list(GROUPS)), None, None,
                _sliders(who, c['shape']) if 'shape' in c else None)
    if 'bodySkin' in c:
        if (c['bodySkin'] != 'face' or c.get('ownSkin') or 'restore' in c or 'custom' in c
                or 'preset' not in c and set(c) - {'bodySkin', 'shape'}):
            raise fl.FeatureError('bad_request', who)
        if 'preset' not in c:
            return ('preset', (LM().look(who, 'drawing'), list(GROUPS)), None, None,
                    _sliders(who, c['shape']) if 'shape' in c else None)
    if 'resetShape' in c:
        if c['resetShape'] is not True or set(c) - {'resetShape'}:
            raise fl.FeatureError('bad_request', who)
        return ('reset', None, None, None, None)
    hashes = AH()._hashes(who, c['hashes']) if 'hashes' in c else {}
    if 'hashes' in c and 'restore' in c:
        raise fl.FeatureError('bad_request', who)
    if 'custom' in c:
        if set(c) - {'custom', 'hashes', 'bare'} or c.get('bare', True) is not True:
            raise fl.FeatureError('bad_request', who)
        return ('custom', AH().entries(who, c['custom']), None, None, None, hashes, 'bare' in c)
    if 'bare' in c:
        raise fl.FeatureError('bad_request', who)
    if 'omitMandyDecals' in c and (not isinstance(c['omitMandyDecals'], bool)
                                    or (who, c.get('preset')) != ('lucia', 'mandy')):
        raise fl.FeatureError('bad_request', who)
    if 'omitScars' in c and (not isinstance(c['omitScars'], bool) or (who, c.get('preset')) != ('lucia', 'nicole')):
        raise fl.FeatureError('bad_request', who)
    if 'omitMarks' in c and (not isinstance(c['omitMarks'], bool) or 'preset' not in c):
        raise fl.FeatureError('bad_request', who)
    if 'ownSkin' in c and (not isinstance(c['ownSkin'], bool) or 'preset' not in c):
        raise fl.FeatureError('bad_request', who)
    if 'addPieces' in c and (not isinstance(c['addPieces'], bool) or 'preset' not in c):
        raise fl.FeatureError('bad_request', who)
    if 'redraw' in c and not isinstance(c['redraw'], bool):
        raise fl.FeatureError('bad_request', who)
    shape = _sliders(who, c['shape']) if 'shape' in c else None
    if 'preset' not in c and 'restore' not in c:
        if shape is None or 'parts' in c or 'hashes' in c:
            raise fl.FeatureError('bad_request', who)
        size = c.get('size')
        if size is not None and (not isinstance(size, int) or isinstance(size, bool) or not 0 < size < 1 << 31):
            raise fl.FeatureError('bad_request', who)
        return ('shape', None, size, None, shape)
    if 'size' in c:
        raise fl.FeatureError('bad_request', who)
    if 'restore' in c and shape is not None:
        raise fl.FeatureError('bad_request', who)
    if 'restore' in c:
        r = c['restore']
        if not isinstance(r, dict) or set(r) - {'records', 'size', 'worn', 'barber', 'whole', 'anyway', 'hashes'} or not isinstance(r.get('records'), dict) or not r['records']:
            raise fl.FeatureError('bad_request', who)
        rh = AH()._hashes(who, r['hashes']) if 'hashes' in r else {}
        if 'anyway' in r and r['anyway'] is not True:
            raise fl.FeatureError('bad_request', who)
        whole = _whole_copy(who, r['whole']) if r.get('whole') is not None else None
        row = r.get('barber')
        if row is not None and not _row_copy_ok(who, row):
            raise fl.FeatureError('bad_request', who)
        ptr = None
        if r.get('worn') is not None:
            w = r['worn']
            if not isinstance(w, dict) or set(w) - {'active', 'last'} or not all(isinstance(v, str) and HEX.match(v) for v in w.values()):
                raise fl.FeatureError('bad_request', who)
            ptr = {{'active': K_ACTIVE, 'last': K_LAST}[k]: v for k, v in w.items()}
        size = r.get('size')
        if size is not None and (not isinstance(size, int) or isinstance(size, bool) or not 0 < size < 1 << 31):
            raise fl.FeatureError('bad_request', who)
        recs = {}
        for slot, kits in r['records'].items():
            if not isinstance(slot, str) or not HEX.match(slot) or not isinstance(kits, list):
                raise fl.FeatureError('bad_request', who)
            if not all(isinstance(x, list) and len(x) == 2 and all(isinstance(y, str) and HEX.match(y) for y in x) for x in kits):
                raise fl.FeatureError('bad_request', who)
            recs[int(slot, 16)] = [tuple(x) for x in kits]
        if r.get('anyway'):
            p = kept_look(who, recs, row)
            return ('preset', ({**p, 'hashes': rh} if rh else p, list(GROUPS)), None, None, None)
        return ('restore', recs, size, ptr, row, whole, rh)
    pid = c['preset']
    p = _preset(who, pid) if isinstance(pid, str) else None
    parts = c.get('parts', list(PARTS if p and p.get('cw') else GROUPS))
    if not isinstance(pid, str) or not isinstance(parts, list) or not parts or set(parts) - set(PARTS):
        raise fl.FeatureError('bad_request', who)
    if not _has_preset(who, pid):
        other = next((w for w in WHO if _has_preset(w, pid)), None)
        raise fl.FeatureError('not_offered', other)
    p = _preset(who, pid)
    if p.get('whole'):
        parts = list(PARTS)
    parts = [g for g in PARTS if g in parts and p.get(g) and (g != 'outfit' or p.get('cw') or p.get('pieces'))]
    if not parts:
        raise fl.FeatureError('bad_request', who)
    if c.get('ownSkin'):
        if not own_skin_strips(p):
            raise fl.FeatureError('bad_request', who)
        p = own_skin(p)
    if c.get('omitMandyDecals'):
        if 'face' not in parts:
            raise fl.FeatureError('bad_request', who)
        p = {**p, 'omitMandyDecals': True, 'face': [x for x in p['face'] if x[0] not in MAKEUP_DECALS]}
    if c.get('omitScars'):
        if 'body' not in parts:
            raise fl.FeatureError('bad_request', who)
        off = SCAR_DECALS | MAKEUP_DECALS
        p = {**p, 'omitScars': True, **{g: [list(x) for x in p[g] if x[0] not in off] for g in ('face', 'body', 'worn')}}
    if c.get('omitMarks') and 'face' in parts and skin_marks(p) and not p.get('whole'):
        p = without_marks(p)
    if c.get('addPieces'):
        if not recipe_of(p) or (who, pid) not in RECIPE_PIECES:
            raise fl.FeatureError('bad_request', who)
        p = {**p, 'pieces': [list(x) for x in RECIPE_PIECES[(who, pid)]['kits']]}
    if c.get('redraw'):
        if (who, pid) not in REDRAW_ZONE1:
            raise fl.FeatureError('bad_request', who)
        p = {**p, 'redraw': True, 'id': pid}
    if hashes and not recipe_of(p):
        p = {**p, 'hashes': hashes}
    return ('preset', (p, parts), None, None, shape)

FIELD_TOKEN = re.compile(r'^(-?\d{1,64}(\.\d{1,12})?|true|false)$')

def _whole_copy(who, w):
    bad = fl.FeatureError('bad_request', who)
    if not isinstance(w, dict) or set(w) - ({'records', 'cache', 'fields', 'director'} if has_recipe(who) else {'fields'}):
        raise bad
    out = {}
    recs = w.get('records', {})
    if not isinstance(recs, dict) or len(recs) > 8:
        raise bad
    out['records'] = {}
    for slot, kits in recs.items():
        if (not isinstance(slot, str) or not HEX.match(slot) or not isinstance(kits, list) or len(kits) > 512
                or not all(isinstance(x, list) and len(x) == 2 and all(isinstance(y, str) and HEX.match(y) for y in x) for x in kits)):
            raise bad
        out['records'][int(slot, 16)] = [tuple(x) for x in kits]
    if 'cache' in w:
        c = w['cache']
        if (not isinstance(c, list) or not len(c) <= 4096
                or not all(x is None or (isinstance(x, str) and len(x) <= 1 << 20 and x.isascii()) for x in c)):
            raise bad
        cb = b'[' + b','.join(EMPTY_ENTRY if x is None else x.encode('ascii') for x in c) + b']'
        try:
            v = json.loads(cb)
            els = fl.elements(cb, 0)
            if len(els) != len(c) or any(cb[a] != ord('{') for a, _ in els) or not all(isinstance(x, dict) for x in v):
                raise ValueError
        except (ValueError, IndexError, fl.FeatureError) as e:
            raise bad from e
        out['cache'] = cb
    if 'fields' in w:
        f = w['fields']
        keys = set(NK.FIELDS) | ({NK.ARMOUR[0]} if has_recipe(who) else set())
        if not isinstance(f, dict) or set(f) - keys or not all(isinstance(v, str) and FIELD_TOKEN.match(v) for v in f.values()):
            raise bad
        out['fields'] = dict(f)
    if 'director' in w:
        d = w['director']
        if (not isinstance(d, dict) or set(d) != {'rows', 'n'} or not isinstance(d['n'], int) or isinstance(d['n'], bool)
                or not 0 <= d['n'] < 1 << 16 or not isinstance(d['rows'], list) or len(d['rows']) > 64):
            raise bad
        rows = []
        for x in d['rows']:
            if (not isinstance(x, list) or len(x) != 2 or not isinstance(x[0], int) or isinstance(x[0], bool)
                    or not 0 <= x[0] < d['n'] or not isinstance(x[1], str) or len(x[1]) > 4096):
                raise bad
            try:
                v = json.loads(x[1])
            except ValueError as e:
                raise bad from e
            if (not isinstance(v, dict) or json.dumps(v, separators=(',', ':')) != x[1]
                    or v.get(K_OWNER) != P.OUTFIT_KEY[who]):
                raise bad
            rows.append((x[0], x[1].encode('ascii')))
        if len({i for i, _ in rows}) != len(rows):
            raise bad
        out['director'] = {'rows': sorted(rows), 'n': d['n']}
    return out

def _row_copy_ok(who, c):
    ints = ('pos', 'at', 'n', 'items')
    return (who in WHO and isinstance(c, dict) and set(c) == set(ints) | {'row', 'entry', 'item', 'guid'}
            and all(isinstance(c[k], int) and not isinstance(c[k], bool) and 0 <= c[k] < 1 << 24 for k in ints)
            and isinstance(c['row'], list) and 0 < len(c['row']) < 64
            and all(isinstance(x, str) and ROW_TOKEN.match(x) for x in c['row'] + [c['entry']])
            and isinstance(c['item'], str) and HEX.match(c['item']) and isinstance(c['guid'], str)
            and re.fullmatch(r'-?\d{1,20}', c['guid']) is not None)

BASE_LOOK = 0x3db5f65a

def kept_look(who, recs, row=None):
    def own_rec(kits):
        return any(C.OWN[who].get(k) in HEAD_ROLES for k, _ in kits)
    heads = [s for s, kits in recs.items() if s != WORN and s not in OUTFIT_SLOTS and own_rec(kits)]
    if not heads:
        raise fl.FeatureError('restore_invalid', who)
    if (now(who, [(s, None, kits) for s, kits in recs.items() if s != WORN]) != 'own'
            or any(is_head(who, k) and k not in C.OWN[who] for kits in recs.values() for k, _ in kits)):
        raise fl.FeatureError('restore_invalid', who)
    src = recs[BASE_LOOK if BASE_LOOK in heads else heads[0]]
    p = {'id': 'own', 'who': who, 'name': P.NAME[who], 'model': PRESETS[(who, 'own')]['model'], 'src': 'own',
         'kept': True, 'outfit': [], **{g: [[k, s] for k, s in src if group_of(who, k) == g] for g in GROUPS}}
    if not p['face'] or not any(is_head(who, k) for k, _ in p['face']):
        raise fl.FeatureError('restore_invalid', who)
    p['bySlot'] = {s: {g: [[k, st] for k, st in recs[s] if group_of(who, k) == g] for g in GROUPS} for s in heads}
    if row is not None:
        p['keptRow'] = row
    return p

def restore_check(b, who, restore):
    if who not in WHO or not isinstance(restore, dict):
        raise fl.FeatureError('bad_request', who)
    restore = {k: v for k, v in restore.items() if k != 'anyway'}
    out = {'match': False, 'anyway': False, 'problem': None}
    try:
        apply(b, {'experimental': True, who: {'restore': restore}})
        out['match'] = True
    except fl.FeatureError as e:
        out['problem'] = str(e)
    if out['match']:
        return out
    try:
        apply(b, {'experimental': True, who: {'restore': {**restore, 'anyway': True}}})
        out['anyway'] = True
    except fl.FeatureError:
        pass
    return out

def _kitid(e):
    m = re.match(rb'\{"\$0x65121749":\{"\$data":"0x([0-9a-f]{8})"\}', e)
    if not m:
        raise fl.FeatureError('looks_layout', 'cache')
    return m.group(1).decode()

def worn_state(t, who):
    m = _entry(t, who)
    out = {'kits': None, 'cache': None, 'ptr': {}}
    for ra, _ in fl.elements(t, m[K_SAVED][0]):
        if t[ra] != ord('{'):
            continue
        rm = {k: (vs, ve) for k, vs, ve in fl.members(t, ra)}
        if t[slice(*rm.get('$key', (0, 0)))] != b'"0x%08x"' % WORN or K_KITS not in rm or t[rm[K_KITS][0]] != ord('['):
            continue
        kits = []
        for ka, kz in fl.elements(t, rm[K_KITS][0]):
            k = KIT.fullmatch(t[ka:kz])
            if not k:
                kits = None
                break
            kits.append((k.group(1).decode(), k.group(2).decode()))
        out['kits'] = (rm[K_KITS], kits)
    if K_CACHE in m and t[m[K_CACHE][0]] == ord('['):
        out['cache'] = (m[K_CACHE], [bytes(t[x:y]) for x, y in fl.elements(t, m[K_CACHE][0])])
    for k in (K_ACTIVE, K_LAST):
        if k in m:
            v = re.fullmatch(rb'\{"\$data":"0x([0-9a-f]{8})"\}', t[slice(*m[k])])
            if v:
                out['ptr'][k] = (m[k], v.group(1).decode())
    return out

def hair_tints(t, who):
    try:
        st = worn_state(t, who)
    except fl.FeatureError:
        return t, []
    if st['cache'] is None:
        return t, []
    span, entries = st['cache']
    if bytes(t[span[0]:span[1]]) != b'[' + b','.join(entries) + b']':
        return t, []
    try:
        ids = [_kitid(e) for e in entries]
    except fl.FeatureError:
        return t, []
    new = [tinted(k, e) for k, e in zip(ids, entries)]
    fixed = [k for k, e, n in zip(ids, entries, new) if e != n]
    if not fixed:
        return t, []
    t2 = t[:span[0]] + b'[' + b','.join(new) + b']' + t[span[1]:]
    try:
        exp, got = json.loads(t), json.loads(t2)
    except ValueError as e:
        raise fl.FeatureError('verify_failed') from e
    ent = next(x for x in exp[fl.CODE][fl.key(LOOKS)][K_OUTFITS] if x.get('$key') == '0x%08x' % P.OUTFIT_KEY[who])
    for x in ent[K_CACHE]:
        if x.get(K_KIT, {}).get('$data', '')[2:] in fixed:
            x.update({'$0xc4d75d79': 255, '$0xf4fb3dec': 255, '$0xab5d2a85': 255})
    if exp != got or hair_tints(t2, who)[1]:
        raise fl.FeatureError('verify_failed')
    return t2, fixed

NK_CACHE = NK.CACHE.encode('ascii')
NK_SPLIT = [NK_CACHE[a:z] for a, z in fl.elements(NK_CACHE, 0)]
NK_ENTRIES = frozenset(e for e in NK_SPLIT if _kitid(e) != '00000000')
NK_ROWS = [r.encode('ascii') for r in NK.DIRECTOR_ROWS]
if ([_kitid(e) for e in NK_SPLIT] != NK.CACHE_KITS + ['00000000'] * NK.CACHE_EMPTY
        or any(ALL_CACHE.get(_kitid(e)) == e for e in NK_ENTRIES)):
    raise ValueError('recipe cache')
K_RPG = '$0x86a96822'
DIRECTOR = 0x20c37cf5
K_DIRECTOR = ('$0x24d043f2', fl.key(DIRECTOR), '$0x45a134ec', '$0xb77ca06f')
K_OWNER = '$0x6930c493'

def recipe_of(p):
    return RECIPE.get((p.get('who'), p.get('id'))) if p.get('recipe') else None

def _slots(t, who):
    m = _entry(t, who)
    out = {}
    for ra, _ in fl.elements(t, m[K_SAVED][0]):
        if t[ra] != ord('{'):
            continue
        rm = {k: (vs, ve) for k, vs, ve in fl.members(t, ra)}
        key = re.fullmatch(rb'"0x([0-9a-f]{8})"', t[slice(*rm.get('$key', (0, 0)))])
        if not key or K_KITS not in rm or t[rm[K_KITS][0]] != ord('['):
            continue
        kits = []
        for ka, kz in fl.elements(t, rm[K_KITS][0]):
            k = KIT.fullmatch(t[ka:kz])
            if not k:
                kits = None
                break
            kits.append((k.group(1).decode(), k.group(2).decode()))
        out[int(key.group(1), 16)] = (rm[K_KITS], kits)
    return out

def has_recipe(who):
    return any(w == who for w, _ in RECIPE)

def recipe_list(nk, slot):
    ks = nk.RECORDS.get('%08x' % slot)
    return None if ks is None else [(k, nk.STATE) for k in ks]

def recipe_pieces(p):
    return [tuple(x) for x in p.get('pieces') or []] if recipe_of(p) else []

def recipe_worn(who, p):
    new = recipe_list(recipe_of(p), WORN)
    pieces = recipe_pieces(p)
    if not pieces:
        return new
    slots = set(RECIPE_PIECES[(who, p['id'])]['slots'].values())
    code = items.WHO_CODE[who]

    def theirs(k):
        e = items.ITEMS.get(int(k, 16)) if HEX.match(k or '') else None
        return bool(e and e.get('s') in slots and code in e.get('c', ''))
    return [x for x in new if not theirs(x[0])] + pieces

def recipe_cache(p):
    pieces = recipe_pieces(p)
    if not pieces:
        return NK_CACHE
    spans = list(fl.elements(NK_CACHE, 0))
    free = [i for i in range(CACHE_A, len(spans)) if _kitid(NK_SPLIT[i]) == '00000000']
    if len(free) < len(pieces) or any(k not in ALL_CACHE for k, _ in pieces):
        raise ValueError('recipe pieces')
    put = dict(zip(free, (ALL_CACHE[k] for k, _ in pieces)))
    out = NK_CACHE
    for i in sorted(put, reverse=True):
        a, z = spans[i]
        out = out[:a] + put[i] + out[z:]
    return out

def recipe_holds(who, slot, kits):
    if kits is None:
        return False
    plain = lambda ks: [x for x in ks if x[0] not in SLIDER_KITS]
    return any(w == who and recipe_list(nk, slot) is not None and plain(kits) == plain(recipe_list(nk, slot))
               for (w, _), nk in RECIPE.items())

def recipe_plan(t, who, p, pick=None):
    nk = recipe_of(p)
    allr = _slots(t, who)
    if int(nk.BASE, 16) not in allr:
        raise fl.FeatureError('looks_layout', nk.BASE)
    out = []
    for name in (nk.BASE, nk.COPY, nk.STORY):
        slot = int(name, 16)
        if slot not in allr:
            continue
        span, kits = allr[slot]
        if kits is None:
            raise fl.FeatureError('looks_layout', name)
        new = body_shape(who, recipe_list(nk, slot), pick)
        if new != kits:
            out.append((slot, span, kits, new))
    return out

def field_spans(t, who):
    m = _entry(t, who)
    out = {}
    if NK.ARMOUR[0] in m:
        out[NK.ARMOUR[0]] = (m[NK.ARMOUR[0]], bytes(t[slice(*m[NK.ARMOUR[0]])]))
    if K_RPG in m and t[m[K_RPG][0]] == ord('{'):
        for k, vs, ve in fl.members(t, m[K_RPG][0]):
            if k in NK.FIELDS:
                out[k] = ((vs, ve), bytes(t[vs:ve]))
    for k, (_, tok) in out.items():
        if not FIELD_TOKEN.match(tok.decode('ascii', 'replace')):
            raise fl.FeatureError('looks_layout', k)
    return out

RECIPE_FIELDS = {NK.ARMOUR[0]: NK.ARMOUR[1], **NK.FIELDS}

def dirt(t, who):
    try:
        got = field_spans(t, who)
        return {k: v for k, v in got.items() if k in NK.FIELDS and float(v[1]) != 0}
    except (fl.FeatureError, ValueError):
        return {}

def new_face(t, who, choice):
    kind, arg = choice[:2]
    if kind == 'custom':
        return any(e['part'] == 'head' for e in arg)
    if kind != 'preset' or 'face' not in arg[1]:
        return False
    p = arg[0]
    if p.get('repair'):
        return p['repair'] == 'face' and bool(LM().bare(t, who, not records(t, who)))
    return not (recipe_of(p) or p.get('kept') or p.get('id') == 'own')

def clean_face(t, who, choice, out, info):
    if new_face(t, who, choice):
        for k, (sp, _) in dirt(t, who).items():
            out.append((sp[0], sp[1], NK.FIELDS[k].encode()))
            info.setdefault('fields', {})[k] = NK.FIELDS[k]
            info['cleaned'] = True
    return out, info

def director_rows(t):
    try:
        s, e = fl.walk(t, *K_DIRECTOR)
        if t[s] != ord('['):
            raise ValueError
        rows = []
        for a, z in fl.elements(t, s):
            if t[a] != ord('{'):
                raise ValueError
            m = {k: (vs, ve) for k, vs, ve in fl.members(t, a)}
            rows.append((bytes(t[a:z]), int(t[slice(*m[K_OWNER])]) if K_OWNER in m else None))
    except (fl.FeatureError, KeyError, IndexError, ValueError) as ex:
        raise fl.FeatureError('looks_layout', 'director') from ex
    if t[s:e] != b'[' + b','.join(r for r, _ in rows) + b']':
        raise fl.FeatureError('looks_layout', 'director')
    return (s, e), rows

def _director_text(t, span, rows):
    return t[:span[0]] + b'[' + b','.join(rows) + b']' + t[span[1]:]

def director_put(t, owner, new_rows):
    span, rows = director_rows(t)
    keep, at = [], None
    for r, o in rows:
        if o == owner:
            at = len(keep) if at is None else at
        else:
            keep.append(r)
    at = 0 if at is None else at
    return _director_text(t, span, keep[:at] + list(new_rows) + keep[at:])

def director_back(t, owner, copy, nk):
    span, rows = director_rows(t)
    mine = [r for r, o in rows if o == owner]
    if mine == [r for _, r in copy['rows']]:
        return t, 'same'
    others = [r for r, o in rows if o != owner]
    if mine != [r.encode('ascii') for r in nk.DIRECTOR_ROWS] or len(others) + len(copy['rows']) != copy['n']:
        return t, 'changed'
    new = list(others)
    for i, r in copy['rows']:
        new.insert(i, r)
    return _director_text(t, span, new), None

def director_check(t0, t1, owner, rows):
    try:
        a, z = json.loads(t0), json.loads(t1)
    except ValueError:
        return False
    node, got = a, z
    for k in K_DIRECTOR[:-1]:
        node, got = node[k], got[k]
    old = node[K_DIRECTOR[-1]]
    new = got[K_DIRECTOR[-1]]
    if [r for r in old if r.get(K_OWNER) != owner] != [r for r in new if r.get(K_OWNER) != owner]:
        return False
    if [r for r in new if r.get(K_OWNER) == owner] != [json.loads(r) for r in rows]:
        return False
    node[K_DIRECTOR[-1]] = new
    return a == z

def recipe_copy(t, who, b, recs):
    nk = next((nk for (w, _), nk in RECIPE.items() if w == who), None)
    if nk is None:
        kept = {k: tok.decode('ascii') for k, (_, tok) in dirt(t, who).items()}
        return {'fields': kept} if kept else None
    out = {}
    allr = _slots(t, who)
    have = {s for s, _, _ in recs}
    out['records'] = {'%08x' % s: [list(x) for x in allr[s][1]] for s in (int(x, 16) for x in nk.RECORDS)
                      if s in allr and s not in have and s != WORN and allr[s][1] is not None}
    st = worn_state(t, who)
    if st['cache'] is not None:
        raw, entries = bytes(t[slice(*st['cache'][0])]), st['cache'][1]
        if raw.isascii() and raw == b'[' + b','.join(entries) + b']':
            out['cache'] = [None if e == EMPTY_ENTRY else e.decode('ascii') for e in entries]
    try:
        out['fields'] = {k: tok.decode('ascii') for k, (_, tok) in field_spans(t, who).items()}
    except fl.FeatureError:
        pass
    try:
        _, rows = director_rows(fl.Save(b).text(DIRECTOR))
        owner = P.OUTFIT_KEY[who]
        out['director'] = {'rows': [[i, r.decode('ascii')] for i, (r, o) in enumerate(rows) if o == owner], 'n': len(rows)}
    except (fl.FeatureError, money.SaveError, KeyError, ValueError, IndexError, UnicodeDecodeError):
        pass
    return out

def cache_for(entries, worn, who='lucia', look=None, gone=(), cache=None, fit=None):
    if cache is None:
        cache = ALL_CACHE
    if len(entries) < CACHE_N:
        raise fl.FeatureError('looks_layout', 'cache')
    ours = [k for k in dict.fromkeys(k for k, _ in worn) if k in cache]
    src = cache
    if look and look.get('community'):
        src = {**cache, **look['cache']}
        zr = {k: i for i, k in enumerate(look['zone'])}
        ar = {k: i for i, k in enumerate(look['after'] + look['looked'])}
        zone = sorted((k for k in ours if k in zr), key=zr.get)
        after = sorted((k for k in ours if k not in zr), key=lambda k: ar.get(k, len(ar)))
        return _cache_seq(entries, zone, after, src, gone, cache, fit)
    d = max(CW.LOOKS.values(), key=lambda d: len(set(d['zone'] + d['after']) & set(ours)), default=None)
    order = next((CW_ORDER[i] for i, x in CW.LOOKS.items() if x is d and i in CW_ORDER and d['zone'][0] in ours), ())
    if d and set(ours) <= set(CW_CACHE) | set(OWN_COLOUR.values()):
        zr = {k: i for i, k in enumerate(d['zone'])}
        style = next((i for i, k in enumerate(d['zone']) if ROLES.get(k) == 'hair'), 0)
        ar = {k: i for i, k in enumerate(order or d['after'])}
        zr.update({k: style + 0.5 for k in ours if head_colour(k) and k not in d.get('looked', []) and k not in ar})
        inzone = lambda k: k in zr if k in zr or k in ar else k in _ZRANK
        zone = sorted((k for k in ours if inzone(k)), key=lambda k: (zr.get(k, 99), _ZRANK.get(k, 99)))
        after = sorted((k for k in ours if not inzone(k)), key=lambda k: (ar.get(k, 99), _ARANK.get(k, 99)))
    else:
        wr, zr = worn_roles(who), zone_roles(who)
        rank = lambda k: 99 if _rank(wr, k) is None else _rank(wr, k)
        zone = sorted((k for k in ours if _rank(zr, k) is not None), key=lambda k: _rank(zr, k))
        ar = {k: i for i, k in enumerate(order)}
        after = sorted((k for k in ours if _rank(zr, k) is None),
                       key=lambda k: (not _garment(k), ar.get(k, len(ar)), rank(k)))
    if look and look.get('id') != 'own':
        zone, after = _garments_kept(entries, zone, after, gone, cache)
    return _cache_seq(entries, zone, after, src, gone, cache, fit)

def _garment(kit):
    if kit in ALL_CACHE or ROLES.get(kit):
        return False
    import npcpiecedata
    e = npcpiecedata.PIECES.get(kit)
    return e[1] != 'other' if e else items.ITEMS.get(int(kit, 16), {}).get('k') == 'clothing'

def closed(entries, cache=None):
    if cache is None:
        cache = ALL_CACHE
    rest = entries[CACHE_A:CACHE_A + CACHE_B] + entries[CACHE_A + CACHE_B + 1:]
    if len(entries) < CACHE_N or any(_kitid(e) == '00000000' and e != EMPTY_ENTRY for e in rest):
        return None
    if any(_kitid(e) in cache for e in rest):
        return None
    return _cache_seq(entries, [], [], cache, cache=cache)

def _garments_kept(entries, zone, after, gone, cache):
    second = entries[CACHE_A:CACHE_A + CACHE_B]
    user = [_kitid(e) for e in second if _kitid(e) != '00000000' and _kitid(e) not in cache and _kitid(e) not in gone]
    last = max((i for i, k in enumerate(user) if _garment(k)), default=-1)
    over = len(zone) + last + 1 - CACHE_B
    free = 0
    while free < CACHE_A and entries[CACHE_A - 1 - free] == EMPTY_ENTRY:
        free += 1
    if last < 0 or not 1 <= over <= sum(1 for k in zone if head_colour(k)) or over + len(after) > free:
        return zone, after
    return zone[:-over], zone[-over:] + after

def _cache_seq(entries, zone, after, src, gone=(), cache=None, fit=None):
    if cache is None:
        cache = ALL_CACHE
    rest = entries[CACHE_A:CACHE_A + CACHE_B] + entries[CACHE_A + CACHE_B + 1:]
    user = [e for e in rest if _kitid(e) != '00000000' and _kitid(e) not in cache and _kitid(e) not in gone]
    look, rest = [src[k] for k in zone], user + [src[k] for k in after]
    first, old, picked, own = fit or ((), (), (), ())
    past = lambda es, ks: any(_kitid(e) in ks for e in es[CACHE_B:])
    if past(look + rest, {*first, *own}):
        rest = [e for e in rest if _kitid(e) not in old]
        if past(look + rest, first):
            rest = (sorted((e for e in rest if _kitid(e) in first), key=lambda e: _kitid(e) not in picked)
                    + [e for e in rest if _kitid(e) not in first])
    seq = look + rest
    zb = seq[:CACHE_B] + [EMPTY_ENTRY] * max(0, CACHE_B - len(seq))
    return entries[:CACHE_A] + zb + [entries[CACHE_A + CACHE_B]] + seq[CACHE_B:]

REDRAW_ZONE1 = {
    ('lucia', 'vicki'): ('103632d5',
                         '9187134f', '9c73231c', '0a4780c5', 'c16b785b', '535c3858',
                         '01f83d44', '4a8df156', '55bc168d', '3845e72b'),
}
if any(k not in ALL_CACHE for ks in REDRAW_ZONE1.values() for k in ks):
    raise ValueError('redraw zone1 kit without a cache entry')

def _fz_place(fz, kits):
    fz = list(fz)
    present = {_kitid(e) for e in fz}
    for k in kits:
        if k in present:
            continue
        hole = next((i for i, e in enumerate(fz) if e == EMPTY_ENTRY), None)
        if hole is None:
            break
        assert fz[hole] == EMPTY_ENTRY
        fz[hole] = ALL_CACHE[k]
        present.add(k)
    return fz

def _fz_clear(fz, kits):
    kset = set(kits)
    return [EMPTY_ENTRY if _kitid(e) in kset else e for e in fz]

def _redraw_zone1(got, who, look):
    if len(got) < CACHE_N:
        return got
    fz = got[:CACHE_A]
    if look and look.get('redraw') and (who, look.get('id')) in REDRAW_ZONE1:
        new_fz = _fz_place(fz, REDRAW_ZONE1[(who, look['id'])])
    else:
        new_fz = fz
        for (w, _), kits in REDRAW_ZONE1.items():
            if w != who:
                continue
            cleared = _fz_clear(fz, kits)
            if cleared != fz and _fz_place(cleared, kits) == fz:
                new_fz = cleared
                break
    return new_fz + got[CACHE_A:] if new_fz != fz else got

FIT_SHAPES = ('shape', 'build')
FIT_ROLES = ('tattoo', 'overlay', 'decal', None, 'bodydecal', 'haircolour', 'complexion')

def _fit_key(kit):
    role = ROLES.get(kit)
    if kit in MAKEUP_DECALS or kit in BODY_DECALS:
        return FIT_ROLES.index('haircolour') - 0.5, kit
    if head_colour(kit):
        return -1, kit
    return (FIT_ROLES.index(role) if role in FIT_ROLES and kit in ALL_CACHE else -1, kit)

def _clothes(kit):
    import outfitdrawing
    return outfitdrawing.garment(kit)

def _placed(fz, ids, a):
    return bool(a and ids[a - 1] in ALL_CACHE and fz[a - 1] == ALL_CACHE[ids[a - 1]] and ROLES.get(ids[a - 1]) not in FIT_SHAPES)

def _fit_clear(got, cache):
    fz = got[:CACHE_A]
    ids = [_kitid(e) for e in fz]
    n = len(fz)
    while n and fz[n - 1] == EMPTY_ENTRY:
        n -= 1
    a = n
    while a and _clothes(ids[a - 1]) and fz[a - 1] == CUSTOM_CACHE.get(ids[a - 1]):
        a -= 1
    if a == n or not _placed(fz, ids, a):
        a = n
    else:
        n = a
    while a and ids[a - 1] in cache and fz[a - 1] == cache[ids[a - 1]] and ROLES.get(ids[a - 1]) not in FIT_SHAPES \
            and (a == n or _fit_key(ids[a - 1]) < _fit_key(ids[a])):
        a -= 1
    if a == n or (a and ids[a - 1] in cache):
        return got
    return fz[:a] + [EMPTY_ENTRY] * (len(fz) - a) + got[CACHE_A:]

def _fit(got, look, was, cache):
    if len(got) < CACHE_N or (not was if not look else look.get('community') or look.get('id') == 'own'):
        return got
    got = list(got)
    ids = [_kitid(e) for e in got]
    inside = set(ids[:CACHE_N])
    late = sorted((k for k in dict.fromkeys(ids[CACHE_N:])
                   if k in cache and k not in inside and ROLES.get(k) not in FIT_SHAPES), key=_fit_key)
    if not late:
        return got
    free = 0
    while free < CACHE_A and got[CACHE_A - 1 - free] == EMPTY_ENTRY:
        free += 1
    swap = [i for i in range(CACHE_A + CACHE_B - 1, CACHE_A - 1, -1) if ids[i] in ALL_CACHE and ROLES.get(ids[i]) == 'shape']
    zone2 = [i for i in range(CACHE_A, CACHE_A + CACHE_B) if got[i] == EMPTY_ENTRY] + swap
    need = len(late) - free - len(zone2)
    while not (look and look.get('redraw')) and need > 0 and free < CACHE_A and ROLES.get(ids[CACHE_A - 1 - free]) in FIT_SHAPES \
            and got[CACHE_A - 1 - free] == ALL_CACHE.get(ids[CACHE_A - 1 - free]):
        free, need = free + 1, need - 1
    first, rest = sorted(late[:free], key=lambda k: (_clothes(k), _fit_key(k))), late[free:]
    for n, k in enumerate(first):
        got[CACHE_A - free + n] = cache[k]
    for i, k in zip(zone2, rest):
        j = ids.index(k, CACHE_N)
        got[i], got[j] = got[j], got[i]
    return got

def look_pieces(p, parts):
    return [tuple(x) for x in p.get('pieces') or []] if 'outfit' in parts else []

def pieces_out(who, kits, p, on):
    slots = set(LOOK_PIECES.get((who, p.get('id')), {}).get('slots', ())) if on else set()
    code = items.WHO_CODE[who]

    def theirs(k):
        e = items.ITEMS.get(int(k, 16)) if slots and HEX.match(k or '') else None
        return bool(e and e.get('s') in slots and code in e.get('c', ''))
    return [(k, s) for k, s in kits if k not in PIECE_KITS and not theirs(k)]

def is_style_kit(who, kit):
    if not HEX.match(kit or '') or grooming(who, kit):
        return False
    return (_bkind(who, kit) == 'style' or (ROLES.get(kit) or C.OWN[who].get(kit)) == 'hair'
            or SH.is_style(int(kit, 16)))

def swaps_style(who, p, groups):
    return 'hair' in groups and bool(look_styles(who, p))

def worn_styles_out(who, kits, p):
    mine = look_styles(who, p)
    return [(k, s) for k, s in kits if k in mine or not is_style_kit(who, k)]

def _worn_group(kit):
    return 'hair' if head_colour(kit) else _PRESET_KITS.get(kit)

def worn_for(who, kits, choice):
    kind, arg, _size = choice[:3]
    if kind == 'restore':
        if WORN in arg:
            return list(arg[WORN])
        drop = choice[6] if len(choice) > 6 else ()
        return [(k, s) for k, s in kits if k not in WORN_KITS and not LK.role(k) and k not in drop]
    if kind == 'custom':
        return AH().worn(who, kits, arg, choice[5], choice[6])
    p, parts = arg
    if p.get('skins'):
        rest = {k: v for k, v in p.items() if k != 'skins'}
        return BM().worn(who, worn_for(who, kits, (kind, (rest, parts)) + tuple(choice[2:])), p)
    if p.get('hashes'):
        hp = {k: v for k, v in p.items() if k != 'hashes'}
        return hashes_out(who, worn_for(who, kits, (kind, (hp, parts), _size) + tuple(choice[3:])), p,
                          [g for g in parts if g in GROUPS], worn=True)
    groups = [g for g in parts if g in GROUPS]
    if not p.get('cw'):
        mine = {k: g for g in GROUPS for k, _ in p[g]}
        worn = [tuple(x) for x in p.get('worn') or [] if mine.get(x[0]) in groups]
        pieces = look_pieces(p, parts)
        if any(is_head(who, k) and k not in WORN_KITS and not LK.role(k) for k, _ in kits):
            ks = {k for k, _ in worn}
            rest = pieces_out(who, reskin(who, kits, p, groups), p, bool(pieces))
            return [x for x in rest if x[0] not in ks] + worn + pieces
        ks = {k for k, _ in worn}
        new = [(k, s) for k, s in kits if not ((k in WORN_KITS or LK.role(k) or (k in _PRESET_KITS and k not in C.OWN[who]))
                                              and (_worn_group(k) or GROUP.get(LK.role(k))) in groups
                                              and (k in ks or k not in mine))]
        if 'face' in groups and p['id'] != 'own':
            new = own_grooming_out(who, new, p)
        if takes_piercings(p, groups):
            new = [(k, s) for k, s in new if not shop_piercing(k)]
        if swaps_style(who, p, groups):
            new = worn_styles_out(who, new, p)
        have = {k for k, _ in new}
        return pieces_out(who, new, p, bool(pieces)) + [x for x in worn if x[0] not in have] + pieces
    drop = {k for k, _ in kits if look_group(who, k, p) in groups} | (PIECE_KITS & {k for k, _ in kits})
    if takes_piercings(p, groups):
        drop |= {k for k, _ in kits if shop_piercing(k)}
    if 'outfit' in parts:
        drop |= {k for k, _ in kits if look_group(who, k, p) is None}
    new = [(k, s) for k, s in kits if k not in drop]
    have = {k for k, _ in new}
    out = set(k for k, _ in p['outfit'])
    grp = ({k: g for g in GROUPS for k, _ in p[g]}.get if p.get('community') else _PRESET_KITS.get)
    new += [tuple(x) for x in p['worn'] if x[0] not in have
            and (('outfit' in parts) if x[0] in out else grp(x[0]) in groups)]
    return new

STYLE_SLOT = BB.SLOT['style']
ROW_TOKEN = BB.ROW_TOKEN

def look_styles(who, p):
    return {k for k, _ in p.get('hair') or []
            if (ROLES.get(k) or C.OWN[who].get(k)) == 'hair' or SH.is_style(int(k, 16))}

def cuts_style(who, p, parts):
    if 'hair' not in parts or p.get('id') == 'own':
        return False
    if recipe_of(p):
        return True
    if who == 'lucia':
        return bool(look_styles(who, p))
    if who != 'jason' or p.get('cw') or p.get('src') in ('own', 'story'):
        return False
    if any(ROLES.get(k) == 'hair' and k not in C.OWN[who] for k, _ in p.get('hair') or []):
        return True
    return bool(look_styles(who, p))

def wears_row(who, recs, item):
    styles = {k for kits in recs.values() for k, _ in kits
              if (ROLES.get(k) or C.OWN[who].get(k)) == 'hair' or SH.is_style(int(k, 16))}
    return not styles or HS.same(item, styles)

ROW_LEFT = ('%s: the barber hairstyle row (%s) was left out, because the hair in the kept copy of %s\'s look is one the '
            'barber doesn\'t sell, and the game keeps no row beside it.')

_inv_spans, style_row, cut_style, put_style, _same_outside = (BB._inv_spans, BB.style_row, BB.cut_style, BB.put_style,
                                                              BB._same_outside)

CACHE_SKIP = {
    'missing': "the character's entry has no render cache",
    'short': "the render cache has fewer entries than the game writes",
    'entry': 'an entry of the render cache is written in a way the game doesn’t use',
    'layout': "the render cache isn’t laid out the way the game writes it, so taking the look off "
              "again couldn't give it back byte for byte"}

def extras(t, who, choice):
    return clean_face(t, who, choice, *_extras(t, who, choice))

def _extras(t, who, choice):
    kind, arg, _size = choice[:3]
    if kind in ('shape', 'reset'):
        return [], {}
    if kind == 'preset' and arg[0].get('repair'):
        if arg[0]['repair'] == 'drawing':
            arg = ({**LM().person(t, who), **{k: arg[0][k] for k in ('skins',) if k in arg[0]}}, arg[1])
            choice = (kind, arg) + tuple(choice[2:])
        elif records(t, who):
            return [], {}
    st = worn_state(t, who)
    if kind == 'custom':
        return custom_extras(t, who, choice, st)
    if kind == 'preset' and recipe_of(arg[0]):
        return recipe_extras(t, who, arg[0], st)
    whole = choice[5] if kind == 'restore' and len(choice) > 5 else None
    out, info = [], {}
    if st['kits'] is None:
        if kind == 'preset' and (arg[0].get('cw') or arg[0].get('worn')):
            raise fl.FeatureError('looks_layout', '%08x' % WORN)
        return out, info
    span, kits = st['kits']
    if kits is None:
        raise fl.FeatureError('looks_layout', '%08x' % WORN)
    new = worn_for(who, kits, choice)
    if new != kits:
        out.append((span[0], span[1], _text(new)))
        info['worn'] = new
    look_worn = {k for k, _ in arg[0].get('worn') or []} if kind == 'preset' else set()
    drawn = [x for x in new if x[0] in look_worn or (not grooming(who, x[0]) and x[0] not in C.OWN[who])]
    looked = []
    if kind == 'preset' and arg[0].get('cw'):
        mine = {k: g for g in GROUPS for k, _ in arg[0][g]}
        looked = [(k, BASE) for k in arg[0].get('looked') or [] if mine.get(k) in arg[1]]
    gone = set()
    if kind == 'preset' and 'hair' in arg[1]:
        gone = {k for k, _ in kits if is_style_kit(who, k)} - {k for k, _ in new}
    takes_custom = (kind == 'restore' and len(choice) > 6 and choice[6]) or (kind == 'preset' and arg[0].get('hashes'))
    cache = custom_cache(_unsaved(t, who, takes_custom, new)) if takes_custom else ALL_CACHE
    have = {k for k, _ in looked}
    looked += [x for x in unworn(t, who, st, drawn, gone, cache, choice) if x[0] not in have
               and (not (whole and has_recipe(who)) or drawn_colour(x[0]))]
    own = look_worn | {k for g in GROUPS for k, _ in arg[0].get(g) or []} if kind == 'preset' else ()
    dress = kind == 'preset' and not arg[0].get('kept') and not arg[0].get('repair') and arg[0].get('id') != 'own'
    _cache_extras(t, who, st, new, drawn, looked, arg[0] if kind == 'preset' else None, whole, out, info, gone, cache,
                  fit=clothes_first(t, who, st, new, own=own) if dress else None)
    if kind == 'preset' and arg[0].get('id') == 'own' and 'face' in arg[1]:
        _own_eyes_drawn(who, st, out, info)
    want = None
    if kind == 'preset' and (arg[0].get('cw') or any(k in ALL_CACHE for k, _ in drawn)):
        want = {K_ACTIVE: '%08x' % WORN, K_LAST: '%08x' % WORN}
    elif kind == 'restore' and len(choice) > 3 and choice[3]:
        want = choice[3]
    _ptr_extras(st, want, out, info)
    if whole and whole.get('fields'):
        for k, (sp, tok) in field_spans(t, who).items():
            v = whole['fields'].get(k)
            if v is not None and tok == RECIPE_FIELDS[k].encode() and tok != v.encode():
                out.append((sp[0], sp[1], v.encode()))
                info.setdefault('fields', {})[k] = v
    return out, info

def _cache_extras(t, who, st, new, drawn, looked, look, whole, out, info, gone=(), cache=None, custom=False, fit=None):
    if cache is None:
        cache = ALL_CACHE
    nk_on = st['cache'] is not None and any(e in NK_ENTRIES for e in st['cache'][1])
    if nk_on and whole and whole.get('cache') is not None:
        cspan, _ = st['cache']
        if bytes(t[cspan[0]:cspan[1]]) != whole['cache']:
            out.append((cspan[0], cspan[1], whole['cache']))
            info['cache'] = [whole['cache'][a:z] for a, z in fl.elements(whole['cache'], 0)]
    elif st['cache'] is not None:
        cspan, entries = st['cache']
        blank = [EMPTY_ENTRY if e in NK_ENTRIES else e for e in entries]
        fitted = False
        try:
            ours = [_kitid(e) for e in entries]
            if len(blank) >= CACHE_N:
                bare = _fit_clear(blank, cache)
                fitted, blank = bare is not blank, bare
        except fl.FeatureError:
            ours = None
        if ours is None:
            if any(k in cache for k, _ in drawn):
                info['cacheSkipped'] = 'entry'
        elif any(k in cache for k, _ in drawn + looked) or any(k in cache for k in ours) or blank != entries:
            why = None
            if len(entries) < CACHE_N:
                why = 'short'
            else:
                got = cache_for(blank, drawn + looked, who, look, gone, cache)
                if not any(k in cache for k in ours):
                    back = [x for x in new if x[0] not in cache]
                    ok = [entries] + [c for c in [closed(entries, cache)] if c is not None]
                    if gone and cache_for(got, back, who, cache=cache) not in ok:
                        gone = ()
                        got = cache_for(blank, drawn + looked, who, look, cache=cache)
                    if cache_for(got, back, who, cache=cache) not in ok:
                        why = 'layout'
            if why:
                if any(k in cache for k, _ in drawn) or any(drawn_colour(k) for k, _ in looked):
                    info['cacheSkipped'] = why
            else:
                if fit and (fit[0] or fit[3]):
                    got = cache_for(blank, drawn + looked, who, look, gone, cache, fit)
                    was = {_kitid(e) for e in entries[CACHE_N:]} - set(fit[2])
                    past = [k for k in map(_kitid, got[CACHE_N:]) if k in fit[0] and k not in was]
                    if past:
                        info['noRoom'] = past
                got = _fit(_redraw_zone1(got, who, look), look, fitted or custom, cache)
                if got != entries:
                    out.append((cspan[0], cspan[1], b'[' + b','.join(got) + b']'))
                    info['cache'] = got
    elif any(k in ALL_CACHE for k, _ in drawn):
        info['cacheSkipped'] = 'missing'

def clothes_first(t, who, st, new, picked=(), own=()):
    import wearoutfit
    try:
        there = [_kitid(e) for e in st['cache'][1]] if st['cache'] is not None else []
    except fl.FeatureError:
        return (), (), (), ()
    npc = lambda k: wearoutfit.is_clothes(who, k) and not slot_wearable(who, k)
    first = {k for k, _ in new if k in picked or npc(k)}
    held = {k for k, _ in new} | record_kits(t, who)
    old = {k for k in there if k in CUSTOM_CACHE and k not in held and npc(k)}
    worn = {k for k, _ in new}
    own = set(own).union(*(d['zone'] + d['after'] for d in CW.LOOKS.values() if d['zone'][0] in worn)) - set(picked)
    return first - own, old, picked, first & own

def record_kits(t, who):
    m, out = _entry(t, who), set()
    for ra, _ in fl.elements(t, m[K_SAVED][0]):
        if t[ra] != ord('{'):
            continue
        rm = {k: (vs, ve) for k, vs, ve in fl.members(t, ra)}
        key = re.fullmatch(rb'"0x([0-9a-f]{8})"', t[slice(*rm.get('$key', (0, 0)))])
        if K_KITS in rm and not (key and int(key.group(1), 16) == WORN):
            out |= {x.decode() for x in re.findall(rb'"0x([0-9a-f]{8})"', bytes(t[slice(*rm[K_KITS])]))}
    return out

def unworn(t, who, st, drawn, gone=(), cache=None, choice=None, coloured=False):
    if cache is None:
        cache = ALL_CACHE
    if st['cache'] is None:
        return []
    try:
        have = [_kitid(e) for e in _fit_clear(st['cache'][1], cache)]
    except fl.FeatureError:
        return []
    recs = {slot: kits for slot, _, kits in records(t, who)}
    before = set() if coloured else {k for kits in recs.values() for k, _ in kits or []}
    if choice is not None:
        recs.update({slot: new for slot, _, _, new in plan(t, who, choice)})
    held = {k for kits in recs.values() for k, _ in kits or []} - {k for k, _ in drawn} - set(gone) - set(C.OWN[who])
    colour = [k for k in dict.fromkeys(k for kits in recs.values() for k, _ in kits or [])
              if k in held and drawn_colour(k) and (k in have or k not in before)]
    if choice is not None and choice[0] == 'preset':
        mine = {k for g in choice[1][1] for k, _ in choice[1][0].get(g) or []}
        held -= mine
        if choice[1][0].get('cw'):
            colour = [k for k in colour if k not in mine]
    if choice is not None and choice[0] in ('preset', 'restore'):
        looked = {k for d in CW.LOOKS.values() for k in d['looked']}
        if choice[0] == 'preset' and set(choice[1][1]) < set(GROUPS):
            looked |= {k for k in held if ROLES.get(k)}
        held &= looked
    return [(k, BASE) for k in dict.fromkeys(have) if (k in held and k in cache and not grooming(who, k)) or k in colour
            ] + [(k, BASE) for k in colour if k not in have]

def _ptr_extras(st, want, out, info):
    for k, v in (want or {}).items():
        if k in st['ptr'] and st['ptr'][k][1] != v:
            sp = st['ptr'][k][0]
            out.append((sp[0], sp[1], b'{"$data":"0x%s"}' % v.encode()))
            info.setdefault('ptr', {})[k] = v

def colour_drawn(t, who):
    st = worn_state(t, who)
    try:
        had = {_kitid(e) for e in st['cache'][1]} if st['cache'] is not None else set()
    except fl.FeatureError:
        had = set()
    held = {k for _, _, kits in records(t, who) for k, _ in kits or []}
    if not any(drawn_colour(k) for k in (had | held) - set(C.OWN[who])) or st['kits'] is None or st['kits'][1] is None:
        return [], {}
    out, info = [], {}
    new = st['kits'][1]
    drawn = [x for x in new if x[0] in had or not grooming(who, x[0])]
    cache = custom_cache(npc_worn(st, new))
    _cache_extras(t, who, st, new, drawn, unworn(t, who, st, drawn, (), cache, coloured=True), None, None, out, info,
                  cache=cache, custom=True)
    return out, info

def worn_hair(t, who, hair):
    st = worn_state(t, who)
    out, info = [], {}
    if st['kits'] is None or st['kits'][1] is None:
        return out, info
    new = st['kits'][1]
    try:
        had = {_kitid(e) for e in st['cache'][1]} if st['cache'] is not None else set()
    except fl.FeatureError:
        had = set()
    drawn = [x for x in new if x[0] in had or not grooming(who, x[0])]
    _cache_extras(t, who, st, new, drawn, unworn(t, who, st, drawn), None, None, out, info)
    if any(k in hair and k in ALL_CACHE for k, _ in drawn):
        _ptr_extras(st, {K_ACTIVE: '%08x' % WORN, K_LAST: '%08x' % WORN}, out, info)
    return out, info

def custom_cache(kits):
    return {**ALL_CACHE, **{k: CUSTOM_CACHE[k] for k in kits if k in CUSTOM_CACHE}}

def saved_kits(t, who):
    m, out = _entry(t, who), set()
    for ra, _ in fl.elements(t, m[K_SAVED][0]):
        if t[ra] != ord('{'):
            continue
        rm = {k: (vs, ve) for k, vs, ve in fl.members(t, ra)}
        key = re.fullmatch(rb'"0x([0-9a-f]{8})"', t[slice(*rm.get('$key', (0, 0)))])
        if key and int(key.group(1), 16) in OUTFIT_SLOTS and K_KITS in rm:
            out |= {x.decode() for x in re.findall(rb'"0x([0-9a-f]{8})"', bytes(t[slice(*rm[K_KITS])]))}
    return out

def _unsaved(t, who, before, new):
    worn, saved = {k for k, _ in new}, saved_kits(t, who)
    return {k for k in before if k in worn or k not in saved}

def npc_worn(st, new):
    import npcpiecedata
    if st['cache'] is None:
        return set()
    try:
        have = {_kitid(e): bytes(e) for e in st['cache'][1]}
    except fl.FeatureError:
        return set()
    out = set()
    for k, _ in new:
        if k not in CUSTOM_CACHE or k in ALL_CACHE or k not in npcpiecedata.PIECES or items.ITEMS.get(int(k, 16), {}).get('k') == 'clothing':
            continue
        if k not in have or have[k] == CUSTOM_CACHE[k]:
            out.add(k)
    return out

def custom_extras(t, who, choice, st):
    ents = choice[1]
    out, info = [], {}
    if st['kits'] is None:
        if any(e['part'] == 'piece' for e in ents):
            raise fl.FeatureError('looks_layout', '%08x' % WORN)
        return out, info
    span, kits = st['kits']
    if kits is None:
        if any(e['part'] in AH().worn_parts(who) for e in ents):
            raise fl.FeatureError('looks_layout', '%08x' % WORN)
        return out, info
    new = worn_for(who, kits, choice)
    if new != kits:
        out.append((span[0], span[1], _text(new)))
        info['worn'] = new
    mine = {e['kit'] for e in ents}
    cache = custom_cache(mine | _unsaved(t, who, choice[5], new) | npc_worn(st, new))
    drawn = [x for x in new if x[0] in mine or not grooming(who, x[0])]
    gone = set()
    if any(e['part'] == 'hair' for e in ents):
        gone = {k for k, _ in kits if is_style_kit(who, k)} - {k for k, _ in new}
    _cache_extras(t, who, st, new, drawn, unworn(t, who, st, drawn, gone, cache, choice), None, None, out, info, gone,
                  cache=cache, custom=True, fit=clothes_first(t, who, st, new, {e['kit'] for e in ents if e['part'] == 'piece'}))
    if any(k in cache for k, _ in drawn):
        _ptr_extras(st, {K_ACTIVE: '%08x' % WORN, K_LAST: '%08x' % WORN}, out, info)
    return out, info

def recipe_extras(t, who, p, st):
    out, info = [], {}
    if st['kits'] is None or st['kits'][1] is None:
        raise fl.FeatureError('looks_layout', '%08x' % WORN)
    span, kits = st['kits']
    new = recipe_worn(who, p)
    if new != kits:
        out.append((span[0], span[1], _text(new)))
        info['worn'] = new
    want = recipe_cache(p)
    if st['cache'] is None:
        info['cacheSkipped'] = 'missing'
    elif bytes(t[st['cache'][0][0]:st['cache'][0][1]]) != want:
        out.append((st['cache'][0][0], st['cache'][0][1], want))
        info['cache'] = [want[a:z] for a, z in fl.elements(want, 0)]
    if K_ACTIVE not in st['ptr']:
        raise fl.FeatureError('looks_layout', K_ACTIVE)
    for k in (K_ACTIVE, K_LAST):
        if k in st['ptr'] and st['ptr'][k][1] != '%08x' % WORN:
            sp = st['ptr'][k][0]
            out.append((sp[0], sp[1], b'{"$data":"0x%08x"}' % WORN))
            info.setdefault('ptr', {})[k] = '%08x' % WORN
    for k, (sp, tok) in field_spans(t, who).items():
        if tok != RECIPE_FIELDS[k].encode():
            out.append((sp[0], sp[1], RECIPE_FIELDS[k].encode()))
            info.setdefault('fields', {})[k] = RECIPE_FIELDS[k]
    return out, info

def plan(t, who, choice, mine=None):
    kind, arg, _size = choice[:3]
    recs = records(t, who)
    mending = arg[0].get('repair') if kind == 'preset' else None
    lost = []
    if kind == 'restore' or kind == 'preset' and 'face' in arg[1]:
        lost = LM().bare(t, who, kind == 'restore' or not recs and bool(mending or arg[0].get('kept')))
    gone = LW().theirs(t, who) if lost and not recs else ()
    if kind == 'reset':
        out = []
        for slot, span, kits in recs:
            if kits is None:
                raise fl.FeatureError('looks_layout', '%08x' % slot)
            new = reset_shape(who, kits)
            if new != kits:
                out.append((slot, span, kits, new))
        return out
    if kind == 'restore':
        by = {s: (span, kits) for s, span, kits in recs + lost}
        out = []
        for slot, back in arg.items():
            if slot == WORN and slot not in by:
                continue
            if slot not in by:
                raise fl.FeatureError('restore_mismatch', '%08x' % slot)
            span, kits = by[slot]
            if kits is None:
                raise fl.FeatureError('looks_layout', '%08x' % slot)
            drop = choice[6] if len(choice) > 6 else ()
            if kept(who, kits, drop) != kept(who, back, drop) and not recipe_holds(who, slot, kits):
                raise fl.FeatureError('restore_mismatch', '%08x' % slot)
            if not any(is_head(who, k) for k, _ in back):
                raise fl.FeatureError('restore_mismatch', '%08x' % slot)
            if back != kits:
                out.append((slot, span, kits, list(back)))
        whole = choice[5] if len(choice) > 5 else None
        if whole and whole.get('records'):
            allr = _slots(t, who)
            for slot, back in whole['records'].items():
                if slot in arg or slot == WORN or slot not in allr:
                    continue
                span, kits = allr[slot]
                if recipe_holds(who, slot, kits) and back != kits:
                    out.append((slot, span, kits, list(back)))
        return out
    pick = choice[4] if len(choice) > 4 else None
    if kind == 'preset' and recipe_of(arg[0]):
        return recipe_plan(t, who, arg[0], pick)
    if kind == 'preset' and arg[0].get('rawworn'):
        return []
    if not recs and not lost and kind == 'preset' and arg[0].get('id') == 'own' and set(GROUPS) <= set(arg[1]):
        recs = faceless(t, who)
    if not recs and not lost:
        raise fl.FeatureError('no_look')
    if kind == 'custom':
        out = []
        for slot, span, kits in recs:
            if kits is None:
                raise fl.FeatureError('looks_layout', '%08x' % slot)
            new = AH().record(who, kits, arg, choice[5])
            if new != kits:
                if not AH().face_ok(who, new, arg):
                    raise fl.FeatureError('hash_no_face', '%08x' % slot)
                out.append((slot, span, kits, new))
        return out
    if kind == 'preset':
        preset, parts = arg
        parts = [g for g in parts if g in GROUPS]
    out = []
    by = (preset.get('bySlot') or {}) if kind == 'preset' else {}
    holds = next((k for s, _, k in recs if s == BASE_LOOK), recs[0][2] if recs else None)
    for slot, span, was in recs + lost:
        if was is None:
            raise fl.FeatureError('looks_layout', '%08x' % slot)
        kits = LM().mend(who, was, holds, mine, gone) if any(slot == s for s, _, _ in lost) else was
        if mending:
            new = body_shape(who, kits, pick)
            if preset.get('skins'):
                new = BM().put(who, new, preset, ())
            if new != was:
                out.append((slot, span, was, new))
            continue

        def picked(kits):
            if kind == 'preset' and 'body' in parts and _stranger(kits):
                kits = [(k, st) for k, st in kits if not LK.mark(k)]
            if kind == 'preset' and preset.get('kept'):
                pp = {**preset, **by[slot]} if slot in by else preset
                new = body_shape(who, reskin(who, kits, pp, parts if slot in by else [g for g in parts if preset[g]]), pick)
            else:
                new = look_shape(who, kits, preset, parts, pick) if kind == 'preset' else body_shape(who, kits, pick)
                if kind == 'preset' and preset.get('id') == 'own':
                    new = _whole_groups(who, new, preset, parts)
            if kind == 'preset' and preset.get('hashes'):
                new = hashes_out(who, new, preset, parts)
            if kind == 'preset' and preset.get('skins'):
                new = BM().put(who, new, preset, parts)
            return new
        new = picked(kits)
        if kind == 'preset' and pick:
            again = picked(new)
            new = again if again != new and picked(again) == again else new
        if new != was:
            out.append((slot, span, was, new))
    for slot, (span, was) in _slots(t, who).items() if gone else ():
        if slot in LM().FACE_SLOTS and was and slot not in {s for s, _, _ in lost}:
            new = [x for x in was if x[0] not in gone]
            if new != was:
                out.append((slot, span, was, new))
    return out

STRAY_KINDS = {'378ad10c': 'head', 'ea24b45e': 'head', 'f87ba513': 'head', '96edae5c': 'head',
               '864b03ae': 'hair', '83bc550a': 'haircolour'}
_KIND = re.compile(rb'"\$0xb53667be":\{"\$data":"0x([0-9a-f]{8})"')

def strays(t, who):
    try:
        st = worn_state(t, who)
        mine = {_kitid(e): bytes(e) for e in st['cache'][1]} if st['cache'] else {}
    except fl.FeatureError:
        st, mine = {'kits': None}, {}
    lists = [k for _, _, k in records(t, who)] + ([st['kits'][1]] if st['kits'] else [])
    out = {}
    for k in {k for kits in lists for k, _ in kits or []}:
        if _role(who, k) or group_of(who, k) or int(k, 16) in items.ITEMS:
            continue
        m = _KIND.search(mine.get(k) or CUSTOM_CACHE.get(k) or b'')
        part = STRAY_KINDS.get(m.group(1).decode()) if m else None
        if part:
            out[k] = (part, None)
    return out

def _with_strays(t, who, ch):
    if ch[0] != 'preset' or ch[1][0].get('id') != 'own':
        return ch
    more = strays(t, who)
    if not more:
        return ch
    p, parts = ch[1]
    return (ch[0], ({**p, 'hashes': {**more, **(p.get('hashes') or {})}}, parts)) + tuple(ch[2:])

def _own_eyes_drawn(who, st, out, info):
    if st['cache'] is None:
        return
    span, entries = st['cache']
    now = info.get('cache', entries)
    try:
        ids = [_kitid(e) for e in now]
        got = [ALL_CACHE[k] if C.OWN[who].get(k) == 'eyes' and k in ALL_CACHE else e for e, k in zip(now, ids)]
        if got == now:
            return
        n = CACHE_A
        while n and (got[n - 1] == EMPTY_ENTRY or got[n - 1] != now[n - 1]):
            n -= 1
            got[n] = EMPTY_ENTRY
        if _fit_clear(got, ALL_CACHE) is not got:
            return
    except (fl.FeatureError, IndexError):
        return
    out[:] = [c for c in out if tuple(c[:2]) != tuple(span)] + [(span[0], span[1], b'[' + b','.join(got) + b']')]
    info['cache'] = got

def hashes_out(who, kits, p, groups, worn=False):
    mine = {k for g in GROUPS for k, _ in p.get(g) or []}
    own = p.get('id') == 'own'
    out = set()
    for k, (part, _slot) in p['hashes'].items():
        if k in mine:
            continue
        if part in AH().NA.PARTS:
            if own and k != AH().NA.NATURAL_TOENAIL:
                out.add(k)
                if part == 'toenails' and not worn and not any(x[0] == AH().NA.NATURAL_TOENAIL for x in kits):
                    kits = [(AH().NA.NATURAL_TOENAIL, BASE) if x[0] == k else x for x in kits]
        elif part == 'piece':
            if worn and own:
                out.add(k)
        elif AH().PART_GROUP.get(part) in groups:
            out.add(k)
    return [x for x in kits if x[0] not in out]

def slot_wearable(who, kit):
    try:
        g = int(kit, 16)
    except (TypeError, ValueError):
        return False
    e = items.ITEMS.get(g)
    return bool(e and e.get('l') == 4 and items.WHO_CODE[who] in e.get('c', '') and g not in items.OWNER_ONLY)

def npc_only(who, kits):
    return [list(k) for k in kits if not slot_wearable(who, k[0])]

def _short(p):
    kits = [k for k in p['outfit'] if k[1] in OUTFIT_STATES]
    return {'id': p['id'], 'name': p['name'], 'model': p['model'], 'src': 'gen', 'gen': True, 'kind': p['kind'],
            'faceOnly': bool(p.get('faceOnly')), 'tested': proven(p), **({'skinUnsure': True} if skin_unsure(p) else {}),
            **({'ownSkin': True} if own_skin_strips(p) else {}), **marks_entry(p),
            'kits': {g: len(p[g]) for g in GROUPS}, 'parts': [g for g in GROUPS if p.get(g)],
            'outfit': {'kits': ' '.join(k if s == BASE else '%s.%s' % (k, s) for k, s in kits), 'label': 'cbe62f7c',
                       'flag': 0, 'allowUnwritten': True} if kits else None,
            'left': sum(1 for k in p['outfit'] if k[1] not in OUTFIT_STATES),
            'npcOnly': len(npc_only(p['who'], kits)), 'coverage': coverage_brief(p), **wears_entry(p), **BM().entry(p), **BO().entry(p),
            **({'more': p['more']} if p.get('more') else {}), **pieces_entry(p), **look_note(p)}

def wears_entry(p):
    import npcoutfits
    w = npcoutfits.short(p)
    return {'wears': w} if w else {}

ALSO_NAMED = {('lucia', 's_f_x_pg_stripclubdancers_00_face8'): 'Cleo', ('lucia', 'jacki'): 'Jackie'}

def look_note(p):
    d = LOOK_NOTES.get((p['who'], p['id']))
    if d:
        return {'lookNote': d['note'], **({'aka': d['aka']} if d.get('aka') else {})}
    aka = ALSO_NAMED.get((p['who'], p['id']))
    aka = {'aka': aka} if aka else {}
    if p.get('faceOnly') or (p.get('kind') == 'people' and not p.get('body')):
        note = FACE_SKIN_NOTE if BM().face_tone(p['who'], p['face']) else FACE_LOOK_NOTE
        return {'lookNote': note + MORE_NOTES.get('f' if p.get('more') == 'face' else p.get('picked'), ''), **aka}
    return aka

FACE_SKIN_NOTE = 'This is a face and hair look. Eye colour is not changed.'
MORE_NOTES = {
    'c': ' The game’s data doesn’t say which hair colour goes with this face, so one that fits it is used.',
    'h': ' The data shows this person without hair, most of them under a hat, so a hairstyle that fits the face is used.',
    'hc': ' The data shows this person without hair, most of them under a hat, so a hairstyle and colour that fit the face are used.',
    'f': ' This face has no known character in the game, so a hairstyle and colour that fit it are used.'}

def pieces_entry(p):
    d = LOOK_PIECES.get((p['who'], p['id'])) if p.get('pieces') else None
    if not d:
        return {}
    return {'parts': [g for g in PARTS if p.get(g)],
            'pieces': {'kits': ' '.join(k if st == BASE else '%s.%s' % (k, st) for k, st in d['kits']),
                       'label': d['label'], 'note': d['note'], **({'rest': d['rest']} if d.get('rest') else {})}}

def add_pieces_entry(p):
    d = RECIPE_PIECES.get((p.get('who'), p.get('id'))) if p.get('recipe') else None
    if not d:
        return {}
    return {'addPieces': {'kits': ' '.join(k if st == BASE else '%s.%s' % (k, st) for k, st in d['kits']),
                          'label': d['label'], 'note': d['note']}}

def empty(p):
    return bool(p.get('rawworn') and not p.get('worn') and not p.get('outfit'))

_GEN = _GEN_LIB = None

def generated():
    global _GEN, _GEN_LIB
    if _GEN is None:
        _GEN = {w: [_short(p) for (x, _), p in PRESETS.items() if x == w and p.get('gen') and not empty(p)] for w in WHO}
    base = _GEN if not PLAYER_CONFIRMED else {w: [_players(e, PRESETS[(w, e['id'])]) for e in g] for w, g in _GEN.items()}
    if _GEN_LIB is None:
        _GEN_LIB = {w: [{**_short(p), 'fullBody': True, **({'aka': p['aka']} if p.get('aka') else {})}
                        for (x, _), p in library().items() if x == w] for w in WHO}
    base = {w: base[w] + _GEN_LIB[w] for w in WHO}
    s = _session()
    if not s:
        return base
    out = {w: list(base[w]) for w in WHO}
    for (who, _pid), p in s.items():
        out[who].append({**_short(p), 'custom': True})
    return out

def cache_missing(t, who):
    try:
        st = worn_state(t, who)
    except fl.FeatureError:
        return False
    worn = {k for k, _ in (st['kits'] or (None, []))[1] or [] if k in ALL_CACHE and k not in C.OWN[who]}
    if not worn:
        return False
    try:
        have = {_kitid(e) for e in st['cache'][1]} if st['cache'] else set()
    except fl.FeatureError:
        have = set()
    return not (worn & have)

def read(b, lazy=False):
    out = {'presets': {w: [] for w in WHO}, 'characters': {}, 'sliders': SLIDERS, 'tones': skintones.rows(), 'nails': AH().NA.choices()}
    if lazy:
        out['more'] = {w: len(g) for w, g in generated().items()}
    for (who, pid), p in PRESETS.items():
        if p.get('gen'):
            if not lazy and not empty(p):
                out['presets'][who].append(_players(_short(p), p))
            continue
        kits = [k for k in p['outfit'] if k[1] in OUTFIT_STATES]
        out['presets'][who].append(_players({'id': pid, 'name': p['name'], 'about': p.get('about', ''), 'model': p['model'],
                                    'src': p['src'], 'outfits': p.get('outfits', 0),
                                    'kits': {g: len(p[g]) for g in GROUPS},
                                    'outfit': {'kits': kits, 'label': 'cbe62f7c', 'flag': 0, 'allowUnwritten': True} if kits else None,
                                    'left': [k for k in p['outfit'] if k[1] not in OUTFIT_STATES],
                                    'npcOnly': npc_only(who, kits), **wears_entry(p), **BM().entry(p), **BO().entry(p),
                                    'confirmed': bool(p.get('confirmed')), 'tested': proven(p), 'note': p.get('note'),
                                    'parts': [g for g in PARTS if p.get(g)],
                                    'gen': bool(p.get('gen')), 'kind': p.get('kind') or 'cast',
                                    'faceOnly': bool(p.get('faceOnly')), 'coverage': coverage_brief(p),
                                    **({'skinUnsure': True} if skin_unsure(p) else {}),
                                    **({'ownSkin': True} if own_skin_strips(p) else {}),
                                    **marks_entry(p),
                                    **({'rawworn': True} if p.get('rawworn') else {}),
                                    **({'fromSave': True} if p.get('community') else {}), **pieces_entry(p),
                                    **add_pieces_entry(p), **look_note(p)}, p))
    if not lazy:
        generated()
        for w in WHO:
            out['presets'][w] += _GEN_LIB[w]
    try:
        t = fl.Save(b).text(LOOKS)
    except Exception:
        t = None
    for who in WHO:
        c = {'problem': None, 'detail': None, 'records': [], 'now': None, 'own': None, 'shape': {}}
        try:
            if t is None:
                raise fl.FeatureError('looks_layout', 'section')
            recs = records(t, who)
            c['records'] = ['%08x' % s for s, _, _ in recs]
            odd = next(('%08x' % s for s, _, k in recs if k is None), None)
            if odd:
                c['problem'], c['detail'] = 'looks_layout', odd
            elif not recs:
                past = LM().begun(b)
                lost = LM().bare(t, who) or (LM().bare(t, who, True) if past else [])
                if lost:
                    c['now'], c['lost'], c['mend'] = 'stripped', ['%08x' % s for s, _, _ in lost], 'face'
                    was = LW().said(t, who)
                    if was:
                        c['was'] = was
                    c['shape'], c['lookTattoos'] = shape_now(who, lost), look_tattoos(who, lost)
                    c['skin'], c['build'] = BM().now(who, lost), BO().now(who, lost)
                    c['shapeAny'] = any(SHAPE_LAYER.get(k) in SLIDER_LAYERS for _, _, kits in lost for k, _ in kits)
                else:
                    c['problem'] = 'no_look'
                    c['faceBack'] = bool(faceless(t, who))
                    if past is False:
                        c['fresh'] = True
                    elif LM().bare(t, who, True):
                        c['mend'] = 'face'
                        was = LW().said(t, who)
                        if was:
                            c['was'] = was
            else:
                lost = LM().bare(t, who)
                if lost:
                    c['lost'] = ['%08x' % s for s, _, _ in lost]
                c['shape'] = shape_now(who, recs)
                c['shapeAny'] = any(SHAPE_LAYER.get(k) in SLIDER_LAYERS for _, _, kits in recs if kits for k, _ in kits)
                c['lookTattoos'] = look_tattoos(who, recs)
                c['skin'] = BM().now(who, recs)
                c['build'] = BO().now(who, recs)
                c['now'] = now(who, recs) or ('unlisted' if unlisted(who, recs) else
                                              'own' if not any(_PRESET_KITS.get(k) and k not in C.OWN[who] and not head_colour(k)
                                                               for _, _, kits in recs for k, _ in kits) else 'mixed')
                if c['now'] not in (None, 'own'):
                    c['cacheMissing'] = cache_missing(t, who)
                    if LM().undrawn(t, who):
                        c['mend'] = 'drawing'
                if lost and 'mend' not in c:
                    c['mend'] = 'part'
                if c['now'] == 'own':
                    c['own'] = {'records': {'%08x' % s: [list(x) for x in kits] for s, _, kits in recs}, 'size': len(b)}
                    st = worn_state(t, who)
                    if st['kits'] and st['kits'][1] is not None and not any(
                            (k in WORN_KITS or LK.role(k)) and not grooming(who, k) for k, _ in st['kits'][1]):
                        c['own']['records']['%08x' % WORN] = [list(x) for x in st['kits'][1]]
                    if len(st['ptr']) == 2:
                        c['own']['worn'] = {'active': st['ptr'][K_ACTIVE][1], 'last': st['ptr'][K_LAST][1]}
                    try:
                        row, _ = style_row(fl.Save(b).text(money.SEC_INV), who)
                    except (fl.FeatureError, money.SaveError, KeyError, ValueError, IndexError, TypeError):
                        row = None
                    if row:
                        c['own']['barber'] = row
                    whole = recipe_copy(t, who, b, recs)
                    if whole:
                        c['own']['whole'] = whole
        except fl.FeatureError as e:
            c['problem'], c['detail'] = str(e), getattr(e, 'detail', None)
        n = shop_piercings(b, who)
        if n:
            c['piercingRows'] = n
        try:
            import lookrepair
            k = sum(len(g) for _, _, _, g, _ in lookrepair.pierce_plan(t, who)) if t is not None else 0
        except (fl.FeatureError, KeyError, ValueError, IndexError, TypeError):
            k = 0
        if k:
            c['lookPiercings'] = k
        out['characters'][who] = c
    return out

def look_tattoos(who, recs):
    return sorted({k for _, _, kits in recs for k, _ in kits or ()
                   if (ROLES.get(k) == 'tattoo' or k in LOOK_TATTOOS or LK.mark(k) and _stranger(kits)) and k not in C.OWN[who]})

PIERCINGS_MAX = BB.PIERCINGS_MAX

def shop_piercings(b, who):
    try:
        _, invs = guns._inventories(fl.Save(b).text(money.SEC_INV))
        return BB.piercing_rows(BB._state(invs, who))
    except (fl.FeatureError, money.SaveError, KeyError, ValueError, IndexError, TypeError):
        return 0

FROM = {'face': 'faceFrom', 'hair': 'hairFrom'}

def _apply_from(b, choice):
    first, last = {'experimental': True}, {'experimental': True}
    more = {g: {'experimental': True} for g in FROM}
    for w in WHO:
        c = choice.get(w)
        if w not in choice:
            continue
        if not isinstance(c, dict) or not any(k in c for k in FROM.values()):
            first[w] = c
            continue
        parts, preset = c.get('parts'), c.get('preset')
        if not isinstance(preset, str) or preset == 'own' or not isinstance(parts, list) or not parts:
            raise fl.FeatureError('bad_request', w)
        for g, key in FROM.items():
            if key not in c:
                continue
            pid = c[key]
            if not isinstance(pid, str) or pid in ('own', preset) or g in parts:
                raise fl.FeatureError('bad_request', w)
            for x in (preset, pid):
                if not _has_preset(w, x):
                    raise fl.FeatureError('not_offered', next((o for o in WHO if _has_preset(o, x)), None))
                q = _preset(w, x)
                if q.get('whole') or q.get('rawworn'):
                    raise fl.FeatureError('bad_request', w)
            skin = {'ownSkin': True} if c.get('ownSkin') is True and own_skin_strips(q) else {}
            marks = {'omitMarks': True} if g == 'face' and c.get('omitMarks') is True else {}
            more[g][w] = {'preset': pid, 'parts': [g], **skin, **marks, **({'hashes': c['hashes']} if 'hashes' in c else {})}
        first[w] = {k: v for k, v in c.items() if k not in (*FROM.values(), 'custom', 'bare')}
        if 'bodySkin' in c and FROM['face'] in c:
            more['face'][w]['bodySkin'] = first[w].pop('bodySkin')
        if first[w].get('repair') == 'face' and FROM['face'] in c:
            first[w]['repair'] = 'own'
        if any('ownSkin' in more[g].get(w, {}) for g in FROM) and not own_skin_strips(_preset(w, preset)):
            first[w].pop('ownSkin')
        if 'custom' in c:
            last[w] = {k: v for k, v in c.items() if k in ('custom', 'hashes', 'bare')}
    log = []
    for part in (first, *more.values(), last):
        if any(w in part for w in WHO):
            b, got = apply(b, part)
            log += got
    return b, log

def apply(b, choice):
    if not isinstance(choice, dict) or set(choice) - {'experimental', 'lucia', 'jason'}:
        raise fl.FeatureError('bad_request')
    if choice.get('experimental') is not True:
        raise fl.FeatureError('experimental_off')
    if any(isinstance(choice.get(w), dict) and any(k in choice[w] for k in FROM.values()) for w in WHO):
        return _apply_from(b, choice)
    if any(isinstance(choice.get(w), dict) and 'custom' in choice[w] and set(choice[w]) - {'custom', 'hashes', 'bare'} for w in WHO):
        first, second = {'experimental': True}, {'experimental': True}
        for w in WHO:
            c = choice.get(w)
            if w not in choice:
                continue
            if not isinstance(c, dict) or 'custom' not in c:
                first[w] = c
                continue
            if 'restore' in c:
                raise fl.FeatureError('bad_request', w)
            second[w] = {k: v for k, v in c.items() if k in ('custom', 'hashes', 'bare')}
            rest = {k: v for k, v in c.items() if k not in ('custom', 'bare') and (k != 'hashes' or 'preset' in c)}
            if rest:
                first[w] = rest
        b1, log1 = apply(b, first) if any(w in first for w in WHO) else (b, [])
        b2, log2 = apply(b1, second)
        return b2, log1 + log2
    both = [w for w in WHO if isinstance(choice.get(w), dict) and {'repair', 'bodySkin'} <= set(choice[w]) and 'preset' not in choice[w]]
    if both:
        if any(choice[w]['bodySkin'] != 'face' for w in both):
            raise fl.FeatureError('bad_request', both[0])
        b, log = apply(b, {**choice, **{w: {k: v for k, v in choice[w].items() if k != 'bodySkin'} for w in both}})
        off = [w for w in both if BM().off(fl.Save(b).text(LOOKS), w)]
        if off:
            b, more = apply(b, {'experimental': True, **{w: {'bodySkin': 'face'} for w in off}})
            log = log + more
        return b, log
    if any(isinstance(choice.get(w), dict) and {'repair', 'preset'} <= set(choice[w]) for w in WHO):
        first, second, stays = {'experimental': True}, dict(choice), set()
        for w in WHO:
            if isinstance(choice.get(w), dict) and {'repair', 'preset'} <= set(choice[w]):
                if choice[w]['repair'] not in ('face', 'own'):
                    raise fl.FeatureError('bad_request', w)
                if isinstance(choice[w].get('parts'), list) and 'face' not in choice[w]['parts']:
                    stays.add(w)
                first[w] = {'repair': choice[w]['repair'] if w in stays else 'own'}
                second[w] = {k: v for k, v in choice[w].items() if k != 'repair'}
        b1, log1 = apply(b, first)
        b2, log2 = apply(b1, second)
        said = {x['character'] for x in log2} - stays
        return b2, [x for x in log1 if x['character'] not in said] + log2
    s = fl.Save(b)
    try:
        t = s.text(LOOKS)
    except Exception as e:
        raise fl.FeatureError('looks_layout', 'section') from e
    was = {w: LW().put(b, t, w) for w in WHO if isinstance(choice.get(w), dict) and choice[w].get('repair') == 'face'}
    was = {w: x for w, x in was.items() if x}
    if was:
        with session_scope({**_session(), **{(w, p['id']): p for w, (p, _) in was.items()}}):
            b2, log = apply(b, {**choice, **{w: {**choice[w], 'repair': 'own', 'preset': p['id'], 'parts': parts}
                                             for w, (p, parts) in was.items()}})
        return b2, [{**x, 'repair': 'face'} if x['character'] in was and x['look'] == was[x['character']][0]['id'] else x for x in log]
    t2, log, size = t, [], None
    inv0 = inv2 = None
    dir0 = dir2 = None
    for who in WHO:
        if who not in choice:
            continue
        ch = _with_strays(t2, who, _choice(who, choice[who]))
        if 'bodySkin' in choice[who]:
            ch = BM().settle(t2, who, ch)
        mine = LM().bought(b, who) if ch[0] == 'preset' and LM().bare(t2, who, True) else None
        found = plan(t2, who, ch, mine)
        more, info = extras(t2, who, ch)
        row_kept = row_why = row_done = None
        krow = ch[1][0].get('keptRow') if ch[0] == 'preset' else None
        if krow:
            try:
                if inv0 is None:
                    inv0 = inv2 = s.text(money.SEC_INV)
            except Exception:
                row_why = 'layout'
            if row_why is None and not wears_row(who, {0: [tuple(x) for x in ch[1][0]['hair']]}, krow['item']):
                row_why = 'mismatch'
            elif row_why is None:
                try:
                    new_inv = put_style(inv2, who, krow)
                except fl.FeatureError:
                    new_inv, row_why = inv2, 'changed'
                if new_inv != inv2:
                    if put_style(new_inv, who, krow) != new_inv:
                        raise fl.FeatureError('verify_failed')
                    row_done, inv2 = 'back', new_inv
        elif (ch[0] == 'preset' and cuts_style(who, *ch[1])) or (ch[0] == 'restore' and len(ch) > 4 and ch[4]):
            if inv0 is None:
                try:
                    inv0 = inv2 = s.text(money.SEC_INV)
                except Exception:
                    if ch[0] != 'preset':
                        raise
            if inv0 is None:
                row_why = 'layout'
            elif ch[0] == 'preset':
                keep = look_styles(who, ch[1][0])
                new_inv, row_kept, row_why = cut_style(inv2, who, keep)
                if row_kept is not None:
                    row_done = 'out'
                    if cut_style(new_inv, who, keep)[1] is not None:
                        raise fl.FeatureError('verify_failed')
            elif not wears_row(who, ch[1], ch[4]['item']):
                new_inv, row_why = inv2, 'mismatch'
            else:
                new_inv = put_style(inv2, who, ch[4])
                if new_inv != inv2:
                    row_done = 'back'
                    if put_style(new_inv, who, ch[4]) != new_inv:
                        raise fl.FeatureError('verify_failed')
            if inv0 is not None:
                inv2 = new_inv
        dir_done = dir_why = None
        whole = ch[5] if ch[0] == 'restore' and len(ch) > 5 else None
        nk = recipe_of(ch[1][0]) if ch[0] == 'preset' else None
        if nk or (whole and whole.get('director')):
            if dir0 is None:
                try:
                    dir0 = dir2 = s.text(DIRECTOR)
                except Exception:
                    dir_why = 'missing'
            if dir0 is not None:
                owner = P.OUTFIT_KEY[who]
                try:
                    if nk:
                        new_dir, rows = director_put(dir2, owner, NK_ROWS), NK_ROWS
                    else:
                        rk = next(r for (w, _), r in RECIPE.items() if w == who)
                        new_dir, dir_why = director_back(dir2, owner, whole['director'], rk)
                        rows = [r for _, r in whole['director']['rows']]
                except fl.FeatureError:
                    new_dir, dir_why = dir2, 'layout'
                if new_dir != dir2:
                    if not director_check(dir2, new_dir, owner, rows) or (nk and director_put(new_dir, owner, NK_ROWS) != new_dir):
                        raise fl.FeatureError('verify_failed')
                    dir_done, dir2 = ('written' if nk else 'back'), new_dir
        if not found and not more and not row_done and not dir_done:
            continue
        cuts = [(x, y, _text(new)) for _slot, (x, y), _old, new in found] + more
        for x, y, new in sorted(cuts, key=lambda c: -c[0]):
            t2 = t2[:x] + new + t2[y:]
        try:
            exp, got = json.loads(t), json.loads(t2)
        except ValueError as e:
            raise fl.FeatureError('verify_failed') from e
        want = {sl: new for sl, _, _, new in found}
        if 'worn' in info:
            want[WORN] = info['worn']
        e = next(x for x in exp[fl.CODE][fl.key(LOOKS)][K_OUTFITS] if x.get('$key') == '0x%08x' % P.OUTFIT_KEY[who])
        for r in e[K_SAVED]:
            if isinstance(r, dict) and r.get('$key') and int(r['$key'], 16) in want:
                r[K_KITS] = [{K_KIT: {'$data': '0x' + k}, K_STATE: {'$data': '0x' + st}} for k, st in want[int(r['$key'], 16)]]
        if 'cache' in info:
            e[K_CACHE] = [json.loads(x) for x in info['cache']]
        for k, v in info.get('ptr', {}).items():
            e[k] = {'$data': '0x' + v}
        for k, v in info.get('fields', {}).items():
            (e if k == NK.ARMOUR[0] else e[K_RPG])[k] = json.loads(v)
        why = ('written' if exp != got else 'again: records' if plan(t2, who, ch, mine) else 'again: worn outfit'
               if extras(t2, who, ch)[0] else None)
        if why:
            raise fl.FeatureError('verify_failed', '%s, %s (%s)' % (who, ch[0], why))
        if nk and 'cache' in info and bytes(t2[slice(*worn_state(t2, who)['cache'][0])]) != recipe_cache(ch[1][0]):
            raise fl.FeatureError('verify_failed')
        t = t2
        kind, arg, sz = ch[:3]
        size = sz or size
        pick = ch[4] if kind in ('preset', 'shape') else None
        anyway = kind == 'preset' and bool(arg[0].get('kept'))
        if kind == 'restore':
            label, what = 'Own look put back (%s)' % P.NAME[who], 'restore'
        elif kind == 'custom':
            label, what = 'Custom hash (%s)' % P.NAME[who], 'custom'
        elif kind == 'preset' and arg[0].get('repair'):
            label, what = {'face': 'Face put back (%s)', 'drawing': 'Body skin matched to the face (%s)' if arg[0].get('skins', {}).get('new')
                           else 'Drawing data added (%s)'}[arg[0]['repair']] % P.NAME[who], 'repair'
        elif kind == 'preset' and arg[0].get('like', arg) is None:
            label, what = 'Face put back (%s)' % P.NAME[who], arg[0]['id']
        elif anyway:
            label, what = 'Own look put back anyway (%s)' % P.NAME[who], 'restore'
        elif kind == 'shape':
            label, what = 'Body sliders (%s)' % P.NAME[who], 'sliders'
        elif kind == 'reset':
            label, what = 'Body sliders reset (%s)' % P.NAME[who], 'sliders'
        else:
            label, what = '%s look (%s)' % (arg[0]['name'], P.NAME[who]), arg[0]['id']
        log.append({'what': FEATURE, 'feature': FEATURE, 'character': who, 'label': label, 'look': what,
                    'parts': arg[1] if kind == 'preset' and not anyway else [], 'sliders': len(pick or {}), 'records': sorted('%08x' % sl for sl, _, _, _ in found),
                    'from': sum(len(o) for _, _, o, _ in found), 'to': sum(len(n) for _, _, _, n in found),
                    'worn': 'worn' in info, 'cache': 'cache' in info, 'pointers': sorted(info.get('ptr', {})),
                    'confirmed': bool(kind == 'preset' and arg[0].get('confirmed')),
                    'tested': bool(kind == 'preset' and proven(arg[0])),
                    'players': bool(kind == 'preset' and player_confirmed(arg[0])), 'experimental': True})
        if anyway:
            log[-1]['anyway'] = True
        if what == 'repair':
            log[-1].update(repair=arg[0]['repair'], parts=[], confirmed=False, tested=False, players=False)
        if kind == 'preset' and arg[0].get('skins', {}).get('new'):
            log[-1]['bodySkin'] = {k: arg[0]['skins'][k] for k in ('tone', 'pair', 'setting')}
        if kind == 'reset':
            log[-1]['reset'] = True
        if kind == 'custom':
            st2 = worn_state(t2, who)
            worn_now = {k for k, _ in st2['kits'][1] or []} if st2['kits'] else set()
            try:
                cached = {_kitid(e) for e in st2['cache'][1]} if st2['cache'] else set()
            except fl.FeatureError:
                cached = set()
            log[-1]['parts'] = sorted({e['part'] for e in arg})
            log[-1]['custom'] = [{'hash': e['kit'], 'part': e['part'], 'slot': e['slot'], 'name': AH().name_of(who, e['kit']),
                                  'anyway': e['anyway'], 'worn': e['kit'] in worn_now, 'cache': e['kit'] in cached}
                                 for e in arg]
            bare = [e['kit'] for e in arg if e['kit'] in worn_now and e['kit'] not in cached and e['kit'] not in ALL_CACHE]
            if bare:
                log[-1]['noDrawing'] = bare
                log[-1]['note'] = ('%s: %s went into the outfit %s wears without the game\'s drawing data for %s, because '
                                   'Save Garage has none for %s. The game may not show %s.' % (
                                       label, ', '.join('0x%s' % k for k in bare), P.NAME[who],
                                       'it' if len(bare) == 1 else 'them', 'that hash' if len(bare) == 1 else 'those hashes',
                                       'it' if len(bare) == 1 else 'them'))
        if kind == 'preset' and arg[0].get('omitMandyDecals'):
            log[-1]['omitMandyDecals'] = True
        if kind == 'preset' and arg[0].get('omitScars'):
            log[-1]['omitScars'] = True
        if kind == 'preset' and arg[0].get('omitMarks'):
            log[-1]['omitMarks'] = True
        if kind == 'preset' and arg[0].get('ownSkin'):
            log[-1]['ownSkin'] = True
        if kind == 'preset' and look_pieces(arg[0], arg[1]):
            log[-1]['pieces'] = [k for k, _ in look_pieces(arg[0], arg[1])]
        if row_done:
            log[-1]['styleRow'] = row_done
            log[-1]['styleItem'] = (row_kept or krow or ch[4])['item']
            if row_kept and row_kept.get('several'):
                log[-1]['styleItems'] = row_kept['items']
                log[-1]['note'] = BB.several_note(label, who, row_kept)
        elif row_why == 'mismatch':
            it = (krow or ch[4])['item']
            log[-1]['styleRow'], log[-1]['styleItem'] = 'left', it
            log[-1]['note'] = ROW_LEFT % (label, BB.name(it) or it, P.NAME[who])
        elif row_why == 'changed':
            log[-1]['styleRow'], log[-1]['styleItem'] = 'left', krow['item']
            log[-1]['note'] = ('%s: the barber hairstyle row (%s) was left as it is, because the inventory changed since '
                               'the copy was kept. Pick the hairstyle again at the Barber if it is missing.'
                               % (label, BB.name(krow['item']) or krow['item']))
        elif row_why in ('several', 'kids', 'layout'):
            log[-1]['styleRow'] = 'kept'
            log[-1]['note'] = ('%s: the barber hairstyle row was left as it is, because %s.' % (label, {
                'several': '%s has more than one (Tools & hair\'s Remove button clears them)' % P.NAME[who],
                'kids': 'it has rows under it', 'layout': 'it is laid out differently from the game\'s rows, or the inventory can\'t be read'}[row_why]))
        if info.get('cacheSkipped'):
            log[-1]['cacheSkipped'] = info['cacheSkipped']
            note = ('%s: the look was written without its render-cache entries, because %s. The game may not '
                    'draw it until it adds them itself.' % (label, CACHE_SKIP[info['cacheSkipped']]))
            log[-1]['note'] = (log[-1]['note'] + ' ' + note) if log[-1].get('note') else note
        if info.get('noRoom'):
            log[-1]['noRoom'] = info['noRoom']
            note = ('%s: the save has no place left for the drawing data of %s, so the game may not show %s. Wear fewer '
                    'pieces from outside the shops at once.' % (label, ', '.join('0x%s' % k for k in info['noRoom']),
                                                               'it' if len(info['noRoom']) == 1 else 'them'))
            log[-1]['note'] = (log[-1]['note'] + ' ' + note) if log[-1].get('note') else note
        if 'fields' in info:
            log[-1]['fields'] = sorted(info['fields'])
        if info.get('cleaned'):
            log[-1]['cleaned'] = True
        if dir_done:
            log[-1]['director'] = dir_done
        elif dir_why in ('missing', 'layout', 'changed'):
            log[-1]['director'] = 'kept'
            note = '%s: the director rows were left as they are, because %s.' % (label, {
                'missing': 'this save has none', 'layout': 'they are laid out differently from the game\'s rows',
                'changed': 'they changed since the look was written'}[dir_why])
            log[-1]['note'] = (log[-1]['note'] + ' ' + note) if log[-1].get('note') else note
    if not log:
        return b, []
    s.set_text(LOOKS, t2)
    if inv2 is not None and inv2 != inv0:
        s.set_text(money.SEC_INV, inv2)
    if dir2 is not None and dir2 != dir0:
        s.set_text(DIRECTOR, dir2)
    out = s.build()
    if size:
        bare = money.repad(out)
        if len(bare) <= size:
            out = bare + b'\0' * (size - len(bare))
        else:
            ents, _, _, _, tail = money._load(out)
            end = ents[-1][3] + ents[-1][4] + len(tail)
            if end < size and not out[end:].strip(b'\0'):
                out = out[:end] + b'\0' * (size - end)
    s2, s0 = fl.Save(out), fl.Save(b)
    edited = {s0.index(LOOKS)} | ({s0.index(money.SEC_INV)} if inv2 is not None and inv2 != inv0 else set()) | (
        {s0.index(DIRECTOR)} if dir2 is not None and dir2 != dir0 else set())
    if len(s0.secs) != len(s2.secs) or any(x != y for i, (x, y) in enumerate(zip(s0.secs, s2.secs)) if i not in edited):
        raise fl.FeatureError('verify_failed')
    if (s2.text(LOOKS) != t2 or (inv2 is not None and s2.text(money.SEC_INV) != inv2)
            or (dir2 is not None and s2.text(DIRECTOR) != dir2)):
        raise fl.FeatureError('verify_failed')
    return out, log
