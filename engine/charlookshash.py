# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import functools
import json
import re

import barber as BB
import charlooks as L
import charlooksdata as C
import customnails as NA
import featurelib as fl
import garmentdata
import items
import hairkits
import kitbodies
import makeups
import skintones
import storyhair as SH

M32 = 0xffffffff
MAX = 32
PARTS = ('head', 'hair', 'haircolour', 'brows', 'beard', 'overlay', 'skin', 'tattoo', 'piece') + NA.PARTS
LOOK_PARTS = tuple(p for p in PARTS if p != 'piece')
ADD_PARTS = frozenset({'overlay', 'tattoo'})
PART_GROUP = {'head': 'face', 'hair': 'hair', 'haircolour': 'hair', 'brows': 'face', 'beard': 'face', 'overlay': 'face',
              'skin': 'face', 'tattoo': 'body'}
WHO_PARTS = {'lucia': tuple(p for p in PARTS if p != 'beard'), 'jason': tuple(p for p in PARTS if p not in NA.PARTS)}
SLOTS = {'025dd593': 'Top', 'f3c4b861': 'Shirt', '022bd537': 'Jacket', '106d71ba': 'Sweater or hoodie',
         '7b3af719': 'Trousers, shorts or skirt', '85fc2386': 'Shoes', '74b680fb': 'Socks', 'a037e99f': 'Hat',
         '31ef8d0c': 'Mask', '671df70d': 'Glasses', '01add2ee': 'Watch', '0c065c44': 'Bracelet', 'a94cdcc3': 'Necklace',
         '5f8d7725': 'Earrings', '3edc3c10': 'Bra or bikini top', '75eb6957': 'Underwear', '2d09b655': 'Swimsuit',
         'f5da1b9e': 'Bag'}
ROLE_PART = {'head': 'head', 'hair': 'hair', 'haircolour': 'haircolour', 'brows': 'brows', 'overlay': 'overlay',
             'decal': 'overlay', 'complexion': 'skin', 'tattoo': 'tattoo', 'bodydecal': 'tattoo'}
HEX8 = re.compile(r'^[0-9a-f]{8}$')
NAME = re.compile(r'^[a-z0-9_][a-z0-9_.\-/]{0,95}$')

def parse(text):
    if not isinstance(text, str):
        return None
    t = text.strip()
    if not t or len(t) > 96:
        return None
    lo = t.lower()
    typo = re.fullmatch(r'0x([0-9a-foil]{1,8})|(\d[0-9a-foil]{7})', lo)
    fixed = (typo.group(1) or typo.group(2)).translate(str.maketrans('oil', '011')) if typo and re.search('[oil]', lo) else None
    m = re.fullmatch(r'0x([0-9a-f]{1,8})', lo)
    if fixed:
        h, how = int(fixed, 16), 'typo'
    elif m:
        h, how = int(m.group(1), 16), 'hex'
    elif lo.startswith('0x'):
        return None
    elif HEX8.match(lo):
        h, how = int(lo, 16), 'hex'
    elif re.fullmatch(r'-?\d{1,10}', lo):
        v = int(lo)
        if not -(1 << 31) <= v <= M32:
            return None
        h, how = v & M32, 'decimal'
    elif NAME.match(lo):
        h, how = fl.joaat(lo), 'name'
    else:
        return None
    return (h, how) if h else None

def _who_codes(e):
    return {w for w, c in items.WHO_CODE.items() if c in (e.get('c') or '')}

BODY_PIERCINGS = {'809a989f': 'Body piercings'}
VESTS = {k: 'Final Chapter vest, %s' % rank for rank, ks in (
    ('President', '42450fce'), ('Vice President', '5b823180'), ('Sergeant at Arms', 'b709688d'),
    ('Secretary', '04c394c8'), ('Treasurer', '9dc146c5 accc5413'), ('Road Captain', 'ddceb098 128b3057'),
    ('Enforcer', '51801d7c 4c172372'), ('Prospect', '887a9c38 64bf54c2 b78c7a5b')) for k in ks.split()}
_INDEX = None

def _index():
    global _INDEX
    if _INDEX is None:
        d = {}
        looks = sorted(L.PRESETS.values(), key=lambda p: (bool(p.get('gen')), p.get('kind') == 'people'))
        for p in looks:
            if p.get('id') == 'own':
                continue
            for g in L.GROUPS + ('outfit',):
                for k, _ in p.get(g) or []:
                    role = 'piece' if g == 'outfit' else (L.ROLES.get(k) or C.OWN[p['who']].get(k))
                    e = d.setdefault(k, {'roles': set(), 'who': set(), 'name': p.get('name'), 'role': role})
                    if role:
                        e['roles'].add(role)
                    e['who'].add(p['who'])
        import npcoutfits
        for (w, pid), xs in npcoutfits.EXTRA.items():
            for k in {k for x in xs for k, _ in x['kits']}:
                e = d.setdefault(k, {'roles': {'piece'}, 'who': {w}, 'name': L.PRESETS[(w, pid)].get('name'), 'role': 'piece'})
                e['roles'].add('piece')
                e['who'].add(w)
        _INDEX = d
    return _INDEX

def known(who, kit):
    k = _known(who, kit)
    return None if k is None else {**k, 'parts': list(k['parts']), 'body': list(k['body'])}

@functools.lru_cache(maxsize=None)
def _known(who, kit):
    if not HEX8.match(kit or ''):
        return None
    if NA.for_lucia(kit):
        return {'parts': [NA.part_of(kit)], 'what': NA.part_of(kit), 'body': ['lucia']}
    if kit in makeups.KITS:
        return {'parts': ['overlay'], 'what': 'overlay', 'body': ['lucia']}
    h = int(kit, 16)
    parts, what, body = set(), None, set()
    roles = set()
    for w in L.WHO:
        r = C.OWN[w].get(kit)
        if r:
            roles.add(r)
            body.add(w)
    ix = _index().get(kit)
    if ix:
        roles |= ix['roles'] - {'piece'}
        body |= ix['who']
        if 'piece' in ix['roles']:
            parts.add('piece')
    r = L.ROLES.get(kit)
    if r:
        roles.add(r)
    if kit in L.SHAPE_LAYER:
        roles.add('shape')
    bk = {w: BB._kind(w, h) for w in L.WHO}
    if any(bk.values()):
        for w, k in bk.items():
            if k in ('style',):
                roles.add('hair')
            elif k in ('colour', 'otherColour'):
                roles.add('haircolour')
            elif k == 'beard':
                roles.add('beard')
            elif k in ('beardColour', 'shade'):
                roles.add('beardColour')
            elif k == 'brows':
                roles.add('brows')
            elif k == 'lashes':
                roles.add('lashes')
    e = items.ITEMS.get(h)
    if e:
        body |= _who_codes(e)
        k = e.get('k')
        if k == 'tattoo':
            roles.add('tattoo')
        elif k == 'makeup':
            roles.add('overlay')
        elif k in ('clothing', 'piercing') and e.get('l') in (1, 4) and not (k == 'piercing' and e.get('l') == 1):
            parts.add('piece')
        elif k == 'piercing':
            what = 'item'
        elif k == 'hair' and not roles:
            roles.add('hair')
        elif not roles and 'piece' not in parts:
            what = 'item'
    if kit in garmentdata.FOUND or kit in L.PIECE_KITS:
        parts.add('piece')
        n = (garmentdata.FOUND.get(kit) or [''])[0] or ''
        if '_fr1_' in n:
            body.add('lucia')
        elif '_mr1_' in n:
            body.add('jason')
    if kit in BODY_PIERCINGS:
        parts.add('piece')
        body.add('lucia')
    if SH.is_style(h):
        roles.add('hair')
    for r in roles:
        if r == 'brows':
            if bk.get('jason') == 'beard' or h in BB.BEARD_KITS:
                parts.add('beard')
            elif kit in C.OWN['jason'] or 'jason' not in body or 'lucia' in body:
                parts.add('brows')
            else:
                parts |= {'brows', 'beard'}
        elif r == 'beard':
            parts.add('beard')
        elif r in ROLE_PART:
            parts.add(ROLE_PART[r])
    if not parts and not roles and what is None:
        return None
    if not what:
        order = ('head', 'eyes', 'hair', 'haircolour', 'brows', 'beard', 'beardColour', 'lashes', 'overlay', 'decal',
                 'complexion', 'tattoo', 'bodydecal', 'hands', 'feet', 'build', 'shape', 'skinset', 'teeth', 'eyecaps')
        r = next((x for x in order if x in roles), None)
        words = {'decal': 'overlay', 'complexion': 'skin', 'bodydecal': 'tattoo', 'build': 'body', 'shape': 'body',
                 'skinset': 'body', 'eyecaps': 'teeth'}
        what = words.get(r, r) if r else ('piece' if 'piece' in parts else 'item')
        if what == 'brows' and parts == {'beard'}:
            what = 'beard'
    if who == 'lucia':
        parts.discard('beard')
    return {'parts': sorted(parts), 'what': what, 'body': sorted(body)}

def name_of(who, kit):
    if not HEX8.match(kit or ''):
        return None
    if kit in BODY_PIERCINGS:
        return BODY_PIERCINGS[kit]
    if kit in VESTS:
        return VESTS[kit]
    h = int(kit, 16)
    try:
        import mmchar
        n = mmchar.name(h)
    except Exception:
        n = None
    if n:
        return n
    try:
        n = BB.name(kit)
    except Exception:
        n = None
    if n:
        return n
    for w in L.WHO:
        r = C.OWN[w].get(kit)
        if r:
            return '%s: %s' % ('Lucia' if w == 'lucia' else 'Jason', r)
    ix = _index().get(kit)
    if ix and ix.get('name'):
        return '%s: %s' % (ix['name'], ix.get('role') or 'piece')
    g = garmentdata.FOUND.get(kit)
    if g and g[0]:
        return g[0]
    try:
        import hashnames
        x = hashnames.lookup(h)
    except Exception:
        x = None
    return x['text'] if x else 'Skin tone' if kit in skintones.TONES else NA.model_of(kit)

def verdict(who, part, kit):
    k = known(who, kit)
    if k is None:
        if part == 'piece' and kitbodies.body(kit) == who and (where_of(kit) or {}).get('part') == 'piece':
            return 'ok', {'parts': ['piece'], 'what': 'piece', 'body': [who]}
        return 'unknown', None
    if part not in k['parts']:
        return 'wrong_part', k
    other = 'jason' if who == 'lucia' else 'lucia'
    if part == 'skin' and kit in skintones.TONES:
        return 'ok', k
    if k['body'] == [other]:
        return 'other_body', k
    if not k['body'] and hairkits.body(kit) == other:
        return 'unknown', k
    return 'ok', k

def worn_parts(who):
    return ('head', 'hair', 'overlay', 'tattoo', 'piece') + (('brows', 'beard') if who == 'jason' else NA.PARTS)

def piece_slot(kit, slot):
    e = items.ITEMS.get(int(kit, 16)) if HEX8.match(kit or '') else None
    if e and e.get('l') == 4 and e.get('s'):
        return e['s']
    return slot if slot in SLOTS else None

def states_of(kit):
    return list(_states_of(kit))

@functools.lru_cache(maxsize=None)
def _states_of(kit):
    got = L.CUSTOM_CACHE.states(kit)
    if got is not None:
        return got
    e = L.CUSTOM_CACHE.get(kit)
    if e is None:
        return []
    try:
        j = json.loads(e.decode() if isinstance(e, (bytes, bytearray)) else e)
        out = []
        for st in j.get('$0xebacf18c') or []:
            v = (st.get('$0x3eaddcd7') or {}).get('$data', '')
            v = v[2:].lower() if isinstance(v, str) and v.lower().startswith('0x') else ''
            if HEX8.match(v) and v not in out:
                out.append(v)
        return out
    except (ValueError, AttributeError, TypeError):
        return []

def is_version(kit):
    if kit in L.CUSTOM_CACHE:
        return False
    if kit in L.CUSTOM_CACHE.every_state():
        return True
    b, s = b'"0x%s"' % kit.encode(), '"0x%s"' % kit
    return any((b if isinstance(e, (bytes, bytearray)) else s) in e and kit in states_of(k) for k, e in L.CUSTOM_CACHE.own.items())

WHERE_NAMES = {"041e206d": "proxybeltbuckles", "05028601": "altbras", "05dcc7a8": "proxybasetops", "0818a780": "althoodies", "0f334493": "altpiercings", "0f8c1911": "altsocks", "119f1244": "helmets", "121d2b2b": "proxybasebottoms", "123aa1ab": "proxyeyecaps", "12805080": "proxyarmorarm", "12e116b2": "altswimsuit", "156c4292": "altlingerie", "198c9a6e": "altbagstraps", "1b2ae76c": "piercings", "1b3e549c": "shirts", "1b59d99e": "althaircaps", "1c1dd8ce": "proxyshades", "1c25fcff": "proxybackpacks", "1d36a415": "proxytshirts", "1d4c528a": "pants", "1d59e7c9": "proxyaprons", "1d79b81c": "althats", "1ed4d745": "parachutes", "1fa32872": "swimsuit", "20aafa4d": "altfullbody", "23858dce": "armorarm", "2393dfc8": "altboots", "2406af37": "altbandanas", "2530336d": "alttshirts", "25ede02a": "proxywings", "284f1925": "necklaces", "29972bf5": "proxyheadphones", "2b7f9bc8": "skintone", "2bba24d3": "beltbuckles", "2bef17a5": "altholstersshoulder", "2caa4535": "altsweatshirts", "2f8556cd": "proxyfingernails", "332e92d8": "proxysweatshirts", "357638ea": "proxynecklaces", "3599a872": "proxygoggles", "35bc0933": "altbadges", "35c97fe3": "altaprons", "3620668e": "proxypins", "36f78b53": "bagstraps", "378ad10c": "heads", "38b84c7d": "hairstrands", "398a31b5": "proxywraps", "3abfc3ee": "proxybadges", "3c31d8bf": "proxyhairstrands", "3e3e663e": "altundies", "3e433b5f": "proxylights", "3efbf17a": "proxyholstersshoulder", "3f50f104": "tanktops", "3f7f3587": "badges", "423d8367": "proxyholstersleg", "424f80a0": "makeupeyeliner", "44d2709f": "beard", "46b0d46f": "altwings", "4835f342": "proxypiercings", "485ee834": "vests", "49c12ce0": "altshorts", "4b894c48": "altbodylowers", "507c807d": "proxysuspenders", "515c25f5": "althairaccessories", "52b16a2e": "altvests", "5374a87e": "patches", "53a7715f": "proxyeyes", "53d302d9": "proxyjackets", "5519b61a": "proxybandanas", "589ad0ae": "proxyhaircaps", "58fed40c": "proxygilets", "596dbab8": "costume", "5b72184a": "proxywatches", "5ca211d2": "altteeth", "5e03c64b": "proxyfullbody", "5fa93914": "proxyhandbags", "5fc29285": "neckwear", "6034e61e": "proxysocks", "61326bc9": "proxyheads", "67c09ec8": "proxyarmortorso", "690ffee0": "sweatshirts", "69be105f": "altgilets", "6a3525f3": "proxydufflebags", "6aa98185": "proxyhelmets", "6d7004fe": "altlights", "6ede472e": "altbasebottoms", "70d4be6a": "hoodies", "71c2ec23": "altbeltbuckles", "71d870ad": "proxybodyuppers", "7505ef42": "masks", "75060bed": "altparachutes", "768bc00a": "undies", "76f0e272": "aprons", "777ec6ef": "boots", "7939aa29": "rings", "7a4cdfc3": "goggles", "7b420f92": "socks", "7b434c9a": "proxyrings", "7c3689dc": "althair", "7c3c43e7": "proxyhoodies", "7c50ad43": "brows", "7fe84e9e": "watches", "804bc50d": "altrings", "81332d8c": "altsuspenders", "813b3d06": "proxyholstersarm", "83258230": "hairaccessories", "83a664e7": "lashes", "83bc550a": "haircolor", "85dc8364": "proxybeard", "864b03ae": "hair", "874e227f": "altbackpacks", "877a2cf7": "suspenders", "87bbf6b1": "alteyes", "8947a41c": "proxygloves", "8be5b104": "proxylingerie", "8cbffd53": "makeupeyeshadow", "8d150d40": "handbags", "8e88bcde": "armorleg", "917311a8": "shorts", "95c392b3": "altholstersarm", "96edae5c": "teeth", "98647411": "proxydress", "9899d996": "proxyparachutes", "98c1c4ce": "altpatches", "9925c067": "hats", "995b4f19": "proxyvests", "9b20585a": "altdufflebags", "9bd332fb": "holstersshoulder", "9debfcc2": "proxycoats", "9f7ce58f": "makeuplipstick", "9fa9b61d": "alteyelashes", "a0d27180": "backpacks", "a0e3ab7f": "skirts", "a478703e": "lights", "a684df51": "proxybodylowers", "a997270c": "bras", "abdef141": "proxyboots", "ac641c9a": "gilets", "ac82ad6b": "fullbody", "ad29236e": "altmasks", "ad664d61": "altjackets", "ae0cadf3": "proxypatches", "aed56539": "proxypants", "b094e700": "altbasetops", "b26e035d": "lingerie", "b57e3aa1": "dufflebags", "b699a081": "althandbags", "b6aa477f": "proxyslings", "b7174333": "tshirts", "b7f3eca1": "fingernails", "b82d0dba": "jackets", "b84db493": "altbeard", "b8f8d0ae": "bandanas", "bb5a1e47": "lashescolor", "bb96160d": "proxybagstraps", "bc5d1108": "browscolor", "bc87a0f7": "slings", "bcc9a791": "headphones", "bd36ae49": "altgoggles", "be054c73": "altshades", "bf41715d": "altgloves", "bf718b3a": "wraps", "c18815d6": "proxytanktops", "c348277e": "proxyteeth", "c43cd230": "altheads", "c4f25eb5": "proxyshirts", "c694e875": "altshoes", "c721c2ab": "altheadphones", "c78a7e1b": "proxyundies", "c9789984": "altnecklaces", "c97c0c01": "altfingernails", "c9a23663": "altpants", "cdc8e407": "alttanktops", "cdd4aeb5": "haircaps", "cdecc238": "althairstrands", "cfdff07d": "altbodyuppers", "d06bd5b2": "proxymasks", "d0c4e8d3": "altshirts", "d252b18f": "proxyhairaccessories", "d2f55047": "altwraps", "d49a5421": "shades", "d61925ee": "altarmortorso", "d7c6badd": "shoes", "d8814344": "proxyarmorleg", "dab87ace": "altskirts", "dbf778a1": "proxyswimsuit", "dcee8c18": "proxyhair", "dd786bf7": "proxyeyelashes", "de72533b": "eyelashes", "df42ddf8": "altarmorarm", "e067789f": "dress", "e06d30ce": "coats", "e193801e": "holstersleg", "e42fa6f7": "bracelets", "e55253e8": "proxyneckwear", "ea24b45e": "eyes", "eabe0032": "gloves", "eca1a362": "holstersarm", "ece2d351": "altcoats", "ee602204": "alteyecaps", "ef9f3dc2": "wings", "f31023b4": "altarmorleg", "f463f569": "altpins", "f5d208e9": "proxyshorts", "f6c29cf8": "altholstersleg", "f6d4976d": "cycling", "f6da9db6": "altdress", "f833735a": "pins", "f861e7ca": "proxyshoes", "f87ba513": "eyecaps", "f8b760f6": "proxybras", "f8bb65be": "armortorso", "f8f6ea7d": "altslings", "f9c3eb12": "proxyhats", "fa35111f": "altwatches", "fc12c26e": "althelmets", "fc364cf7": "proxyskirts", "fe75e818": "altneckwear"}
WHERE_LABELS = {"4e347dc1": "Tights", "34596ce1": "Sleeves", "0458b227": "Nipple Areola", "089b9d09": "Tattoo, Right Arm Sleeve", "0d1f1b4d": "Tattoo, Back", "0d9b4bc4": "Tattoo, Middle of Back", "12926679": "Tattoo, Front of Neck", "16af092e": "Tattoo, Chest (left)", "18c93acd": "Tattoo, Backs of Legs", "1b2ae76c": "Face Piercings", "1bf7abf8": "Hip Fat", "1f4b44fb": "Breast Size", "25c3fbe2": "Tattoo, Lower Back", "28286d14": "Tattoo, Chest (centre)", "2e3ff261": "Tattoo, Left Arm", "302a6ad5": "Tattoo, Right Ribs", "399a9c28": "Tattoo, Lower Belly #2", "509345d4": "Tattoo, Back of Right Calf", "560bfb65": "Nipple Orifices \"Tip\"", "5cd3731a": "Thigh Weight", "5cfb929b": "Tattoo, Lower Belly", "66dfdb06": "Tattoo, Left Thigh", "68a2bd50": "Tattoo, Chest (right)", "69057228": "Tattoo, Left Wrist / Forearm", "69dabb8b": "Tattoo, Chest (across breasts)", "6dd0c267": "Hip Related", "75eb5122": "Tattoo, Right Leg", "766ef65a": "Tattoo, Back & Backs of Arms", "767601ee": "Butt Related", "7bea1930": "Breast Lift", "7fea21f5": "Tattoo, Right Wrist / Forearm", "800930d2": "Body Piercings", "980c20e1": "Tattoo, Back of Neck", "9ab1c4de": "Tattoo, Left Upper Arm", "9f28e232": "Tattoo, Bum Cheek", "a87a2e0f": "Tattoo, Left Ribs", "b0ea2a38": "Tattoo, Right Thigh", "d37f7931": "Tattoo, Under Breasts", "d45cc3ce": "Makeup", "e52a2d00": "Breast Related", "ed13b364": "Tattoo, Right Thigh (front)", "f3a56b84": "Tattoo, Right Upper Arm", "fc5db08d": "Hip Height?"}
_WHERE_SLOT = {'undies': '75eb6957', 'lingerie': '75eb6957', 'bras': '3edc3c10', 'swimsuit': '2d09b655',
               'shirts': 'f3c4b861', 'tshirts': '025dd593', 'tanktops': '025dd593', 'basetops': '025dd593',
               'sweatshirts': '106d71ba', 'hoodies': '106d71ba', 'jackets': '022bd537', 'coats': '022bd537',
               'vests': '022bd537', 'gilets': '022bd537', 'pants': '7b3af719', 'shorts': '7b3af719',
               'skirts': '7b3af719', 'basebottoms': '7b3af719', 'shoes': '85fc2386', 'boots': '85fc2386',
               'socks': '74b680fb', 'hats': 'a037e99f', 'helmets': 'a037e99f', 'masks': '31ef8d0c',
               'shades': '671df70d', 'goggles': '671df70d', 'watches': '01add2ee', 'bracelets': '0c065c44',
               'necklaces': 'a94cdcc3', 'backpacks': 'f5da1b9e', 'handbags': 'f5da1b9e', 'dufflebags': 'f5da1b9e'}
_WHERE_PART = {'heads': 'head', 'hair': 'hair', 'haircolor': 'haircolour', 'brows': 'brows', 'beard': 'beard',
               'skintone': 'skin', 'makeuplipstick': 'overlay', 'makeupeyeshadow': 'overlay',
               'makeupeyeliner': 'overlay'}
_NOT_CUSTOM = ('eyes', 'teeth', 'eyelashes', 'eyecaps', 'hairstrands', 'browscolor', 'lashes',
               'lashescolor', 'bodyuppers', 'bodylowers')

_CATEGORY = re.compile(rb'"\$0xb53667be":\{"\$data":"0x([0-9a-f]{8})"\}').findall

def where_of(kit):
    w = _where_of(kit)
    return dict(w) if w else None

@functools.lru_cache(maxsize=None)
def _where_of(kit):
    e = L.CUSTOM_CACHE.own.get(kit)
    c = _CATEGORY(e) if e is not None else ()
    try:
        if e is None or len(c) == 1:
            v = L.CUSTOM_CACHE.category(kit)
            if v is None:
                return None
            v = '0x' + v
        else:
            j = json.loads(e.decode() if isinstance(e, (bytes, bytearray)) else e)
            v = (j.get('$0xb53667be') or {}).get('$data', '')
    except (ValueError, AttributeError, TypeError):
        return None
    cat = v[2:].lower() if isinstance(v, str) and v.lower().startswith('0x') else ''
    if not HEX8.match(cat):
        return None
    if cat in NA.CATEGORIES:
        return {'category': cat, 'label': NA.CATEGORIES[cat], 'part': NA.CATEGORIES[cat] if NA.for_lucia(kit) else None, 'slot': None}
    label, raw = WHERE_LABELS.get(cat), WHERE_NAMES.get(cat)
    part = slot = None
    if label:
        if label.startswith('Tattoo') or label == 'Makeup':
            part = 'overlay'
        elif label.endswith('Piercings') or label in ('Tights', 'Sleeves'):
            part = 'piece'
    elif raw:
        base = raw[5:] if raw.startswith('proxy') else raw[3:] if raw.startswith('alt') else raw
        label = base
        if base in _WHERE_SLOT:
            part, slot = 'piece', _WHERE_SLOT[base]
        elif base in _WHERE_PART:
            part = _WHERE_PART[base]
        elif base not in _NOT_CUSTOM:
            part = 'piece'
    return {'category': cat, 'label': label, 'part': part, 'slot': slot}

_TOKENS = re.compile(r'(?<![0-9a-z])(?:0x)?([0-9a-f]{8})(?![0-9a-z])')

def from_line(text):
    if not isinstance(text, str) or len(text) > 300:
        return None
    toks = _TOKENS.findall(text.lower())
    if len(toks) < 2:
        return None
    for i, t in enumerate(toks):
        if t != '00000000' and t in L.CUSTOM_CACHE:
            sts = states_of(t)
            st = next((x for x in toks[i + 1:] if x in sts), None)
            return t, st
    return None

def check(who, part, text, slot=None):
    if who not in L.WHO or part not in WHO_PARTS[who]:
        raise fl.FeatureError('bad_request')
    line = from_line(text)
    got = (int(line[0], 16), 'line') if line else parse(text)
    if not got:
        return {'verdict': 'bad'}
    kit, how = '%08x' % got[0], got[1]
    v, k = verdict(who, part, kit)
    out = {'hash': kit, 'how': how, 'name': name_of(who, kit), 'verdict': v, 'what': (k or {}).get('what'),
           'parts': (k or {}).get('parts', []), 'body': (k or {}).get('body', []), 'cache': kit in L.CUSTOM_CACHE,
           'worn': part in worn_parts(who), 'states': states_of(kit), 'where': where_of(kit),
           'lineState': line[1] if line else None}
    if known(who, kit) is None and kitbodies.body(kit):
        out['madeFor'] = kitbodies.body(kit)
    if v == 'unknown' and k and hairkits.body(kit):
        out['madeFor'] = hairkits.body(kit)
    if v == 'unknown' and is_version(kit):
        out['version'] = True
    if part == 'piece':
        out['slot'] = piece_slot(kit, slot if isinstance(slot, str) else None)
    return out

def _hashes(who, xs):
    if xs is None:
        return {}
    if not isinstance(xs, list) or len(xs) > 64:
        raise fl.FeatureError('bad_request', who)
    out = {}
    for x in xs:
        if (not isinstance(x, list) or len(x) not in (2, 3) or not all(isinstance(y, str) for y in x)
                or not HEX8.match(x[0]) or x[1] not in PARTS or (len(x) == 3 and (x[1] != 'piece' or not HEX8.match(x[2])))
                or x[0] == '00000000'):
            raise fl.FeatureError('bad_request', who)
        out[x[0]] = (x[1], x[2] if len(x) == 3 else None)
    return out

def entries(who, xs):
    if not isinstance(xs, list) or not xs or len(xs) > MAX:
        raise fl.FeatureError('bad_request', who)
    out, once = [], set()
    for x in xs:
        if not isinstance(x, dict) or set(x) - {'part', 'hash', 'slot', 'anyway', 'state'} or x.get('part') not in WHO_PARTS[who]:
            raise fl.FeatureError('bad_request', who)
        if 'anyway' in x and not isinstance(x['anyway'], bool):
            raise fl.FeatureError('bad_request', who)
        if 'slot' in x and (x['part'] != 'piece' or not isinstance(x['slot'], str) or x['slot'] not in SLOTS):
            raise fl.FeatureError('bad_request', who)
        got = parse(x.get('hash'))
        if not got:
            raise fl.FeatureError('hash_bad', str(x.get('hash'))[:40])
        part, kit = x['part'], '%08x' % got[0]
        if part == 'piece' and who == 'lucia' and NA.for_lucia(kit):
            part = NA.part_of(kit)
        v, k = verdict(who, part, kit)
        if v == 'wrong_part':
            raise fl.FeatureError('hash_wrong_part', '%s:%s' % (kit, k['what']))
        if v == 'other_body':
            raise fl.FeatureError('hash_other_body', kit)
        if v == 'unknown' and x.get('anyway') is not True:
            raise fl.FeatureError('hash_unknown', kit)
        slot = piece_slot(kit, x.get('slot')) if part == 'piece' else None
        state = x.get('state')
        if state is not None:
            if not isinstance(state, str) or not HEX8.match(state) or state not in states_of(kit):
                raise fl.FeatureError('bad_request', who)
            if state == L.BASE:
                state = None
        key = kit if part in ADD_PARTS or (part == 'piece' and slot is None) else (part, slot)
        if key in once or kit in {e['kit'] for e in out}:
            raise fl.FeatureError('bad_request', who)
        once.add(key)
        out.append({'part': part, 'kit': kit, 'slot': slot, 'anyway': v == 'unknown', 'known': v == 'ok', 'state': state})
    return out

def fits(who, kit, part, hashes):
    if kit in hashes:
        return hashes[kit][0] == part
    r = L._role(who, kit)
    if part == 'head':
        return r == 'head'
    if part == 'hair':
        return L.is_style_kit(who, kit)
    if part == 'haircolour':
        return L._bkind(who, kit) == 'colour'
    if part == 'skin':
        return r == 'complexion'
    if part == 'beard':
        return who == 'jason' and L._bkind(who, kit) == 'beard'
    if part == 'brows':
        if who == 'jason':
            return r == 'brows' and L._bkind(who, kit) != 'beard' and int(kit, 16) not in BB.BEARD_KITS
        return r == 'brows' or L._bkind(who, kit) == 'brows'
    if part == 'overlay':
        return r in ('overlay', 'decal')
    if part == 'tattoo':
        return r in ('tattoo', 'bodydecal')
    if part in NA.PARTS:
        return NA.part_of(kit) == part
    return False

def _group(who, kit, hashes):
    if kit in hashes and hashes[kit][0] in PART_GROUP:
        return PART_GROUP[hashes[kit][0]]
    return L.group_of(who, kit)

def _restate(kits, kit, e):
    st = e.get('state')
    return [(k, st) if k == kit and st else (k, v) for k, v in kits] if st else kits

def _put(who, kits, e, hashes, worn=False):
    part, kit = e['part'], e['kit']
    if part == 'overlay' and kit in makeups.KITS:
        kits = [x for x in kits if x[0] == kit or x[0] not in makeups.KITS]
    have = [k for k, _ in kits]
    mine = worn and kit in C.OWN[who] and part != 'haircolour'
    if part in ADD_PARTS:
        if kit in have or mine:
            return _restate(kits, kit, e)
        mine = [i for i, (k, _) in enumerate(kits) if fits(who, k, part, hashes)]
        if not mine and not worn:
            mine = [i for i, (k, _) in enumerate(kits) if _group(who, k, hashes) == PART_GROUP[part]]
            if not mine:
                return kits
        at = mine[-1] + 1 if mine else len(kits)
        return kits[:at] + [(kit, e.get('state') or L.BASE)] + kits[at:]
    if part == 'piece':
        code = items.WHO_CODE[who]

        def taken(k):
            if k == kit:
                return False
            if k in hashes and hashes[k][0] == 'piece':
                return e['slot'] is not None and hashes[k][1] == e['slot']
            x = items.ITEMS.get(int(k, 16)) if HEX8.match(k or '') else None
            return bool(e['slot'] and x and x.get('s') == e['slot'] and code in (x.get('c') or ''))
        gone = [i for i, (k, _) in enumerate(kits) if taken(k)]
    else:
        gone = [i for i, (k, _) in enumerate(kits) if k != kit and fits(who, k, part, hashes)]
    rest = [x for i, x in enumerate(kits) if i not in gone]
    if kit in have or mine:
        return _restate(rest, kit, e)
    if gone:
        at = gone[0]
    elif worn:
        at = len(kits)
    elif part in NA.PARTS:
        return kits
    else:
        grp = [i for i, (k, _) in enumerate(kits) if _group(who, k, hashes) == PART_GROUP[part]]
        if not grp:
            return kits
        at = grp[-1] + 1
    at -= sum(1 for i in gone if i < at)
    return rest[:at] + [(kit, e.get('state') or L.BASE)] + rest[at:]

def record(who, kits, custom, hashes):
    out = list(kits)
    for e in custom:
        if e['part'] != 'piece':
            out = _put(who, out, e, hashes)
    return out

def worn(who, kits, custom, hashes, bare=False):
    out = list(kits)
    if bare:
        import npcoutfits
        out = npcoutfits.bare(who, out, custom)
    for e in custom:
        if e['part'] in worn_parts(who):
            out = _put(who, out, e, hashes, worn=True)
    colour = next((e for e in custom if e['part'] == 'haircolour'), None)
    if colour and any(L.is_style_kit(who, k) for k, _ in out):
        out = _put(who, out, colour, hashes, worn=True)
    return out

def face_ok(who, kits, custom):
    return any(L.is_head(who, k) for k, _ in kits)
