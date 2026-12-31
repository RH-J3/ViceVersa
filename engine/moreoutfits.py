# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json
import re

import charlooks as L
import equip
import featurelib as fl
import garmentfamilies as F
import money
import npcdress as N
import playerpieces
import lookmend
import wearoutfit

HEX = re.compile(r'[0-9a-f]{8}')
STATE = '44e21c90'
MAX_KITS = wearoutfit.MAX_KITS
AREA = (
    ('', ('hair', 'beard', 'brows', 'lashes', 'teeth', 'head_', 'hand_', 'feet', 'body', 'chesthair', 'leghair', 'armpit', 'genital', 'stubble', 'fingernail',
          'toenail', 'goreh', 'medicaldressing', 'tapepasties', 'wig', 'scextra', 'scupper', 'costume', 'schorns', 'schelmet', 'piercing', 'lingerie', 'towel',
          'fittedshowercap', 'slings', 'moustache', 'eye', 'tattoo', 'bodypiercing', 'bodychain')),
    ('u', ('undiesgstring', 'undiesthong', 'undiestanga', 'undiesbriefs', 'undiesboxers', 'undieshipshorts', 'undiesjammers', 'brafullcup', 'brabalcony', 'brastrapless',
           'bratriangle', 'brabondage', 'basetopstights', 'bra', 'undies')),
    ('f', ('fullbody', 'dress', 'swimsuit')),
    ('o', ('jacket', 'coat', 'gilet', 'vest', 'apron')),
    ('t', ('tshirt', 'tanktop', 'shirt', 'hoodie', 'sweatshirt', 'basetops', 'brasports', 'brabikini', 'bodice')),
    ('b', ('pants', 'shorts', 'skirt', 'undiesswimming')),
    ('k', ('socks', 'basebottoms')),
    ('s', ('shoes', 'boots')),
    ('h', ('hat', 'helmet', 'bandana', 'wraphood', 'camerahelmet')),
    ('g', ('shades', 'specs', 'goggles')),
    ('m', ('masks', 'wrap')),
    ('n', ('necklace', 'neckwear', 'tag', 'badge', 'pins', 'patches')),
    ('a', ('gloves', 'watch', 'bracelet', 'rings', 'anklets', 'armorarm', 'armorleg')),
    ('c', ('armor', 'backpack', 'beltattachment', 'beltbuckles', 'holsters', 'headphones', 'suspenders', 'lights', 'bagstrap')),
)
FIRST = {'brasports': 't', 'brabikini': 't', 'undiesswimming': 'b', 'headphonesinner': 'c', 'headphonesover': 'c', 'watchsports': 'a', 'basetopstights': 'u',
         'towelneck': 'c', 'helmetmotor': 'h', 'suspendersclip': 'c'}
SLOTS = {'legs': 'b', 'feet': 's', 'head': 'h', 'eyes': 'g', 'masks': 'm', 'jackets': 'o', 'gloves': 'a', 'watches': 'a', 'neckwear': 'n', 'bras': 'u', 'fullbody': 'f'}
PARTS = {'t': 'fotu', 'b': 'fbk', 's': 's', 'h': 'hgm', 'x': 'nac'}

def area(model):
    k = re.sub(r'_(fr|mr)1_.*$', '', (model or '').replace('garment_s01_', '')).split('_')[-1]
    if k in FIRST:
        return FIRST[k]
    for letter, starts in AREA:
        if (k + '_').startswith(starts):
            return letter
    return None

def model_of(item):
    p = playerpieces.pieces().get(item)
    if p:
        return p['model']
    v = F.VARIANTS.get(item)
    fam = F.FAMILIES.get(v[0]) if v else None
    return fam[1] if fam else ''

def letter(item):
    return area(model_of(item)) or SLOTS.get(wearoutfit._area(item) or '') or 'x'

def worn(t, who):
    st, kits = N._state(t, who)
    if kits is None:
        return [], False
    active = (st['ptr'].get(L.K_ACTIVE) or (None, '%08x' % L.WORN))[1]
    if active != '%08x' % L.WORN:
        m = L._entry(t, who)
        for a, _ in fl.elements(t, m[L.K_SAVED][0]):
            if t[a] != ord('{'):
                continue
            r = {k: (x, y) for k, x, y in fl.members(t, a)}
            if t[slice(*r.get('$key', (0, 0)))] == b'"0x%s"' % active.encode() and L.K_KITS in r:
                kits = [(k.group(1).decode(), k.group(2).decode()) for k in (L.KIT.fullmatch(t[x:y]) for x, y in fl.elements(t, r[L.K_KITS][0])) if k]
                break
    return [(k, s) for k, s in kits if wearoutfit.is_clothes(who, k)], active != '%08x' % L.WORN

def _kits(v):
    if not isinstance(v, list) or len(v) > MAX_KITS:
        raise fl.FeatureError('bad_request')
    out, seen = [], set()
    for x in v:
        if not (isinstance(x, list) and len(x) == 2 and all(isinstance(y, str) and HEX.fullmatch(y) for y in x)):
            raise fl.FeatureError('bad_request')
        if x[0] not in seen:
            seen.add(x[0])
            out.append((x[0], x[1]))
    return out

def covers(letters):
    have = set(letters)
    return bool(have & set('fto')), bool(have & set('fb'))

def mix(base, kits, take):
    if take == 'all':
        return list(kits), []
    want, more = list(take), []
    while True:
        out_of = set(''.join(PARTS[p] for p in want))
        new = [x for x in kits if letter(x[0]) in out_of]
        gone = out_of | (set('fbk') | set('fotu') if any(letter(k) == 'f' for k, _ in new) else set())
        have = {k for k, _ in new}
        out = [x for x in base if letter(x[0]) not in gone and x[0] not in have] + new
        top, legs = covers(letter(k) for k, _ in out)
        need = [p for p, ok in (('t', top), ('b', legs)) if not ok and p not in want and covers(letter(k) for k, _ in kits)['tb'.index(p)]]
        if not need or not new:
            return (out if new else list(base)), more
        want += need
        more += need

def ready(b, who):
    key = (hash(b), len(b), who)
    if key not in _READY:
        while len(_READY) > 3:
            _READY.pop(next(iter(_READY)))
        _READY[key] = lookmend.back(b, who, True)[0]
    return _READY[key]

_READY = {}

def plan(b, who, kits, take='all', base=None, like=None, xbox=False):
    if who not in L.WHO or not (take == 'all' or isinstance(take, str) and take and not set(take) - set(PARTS)):
        raise fl.FeatureError('bad_request')
    kits, like = _kits(kits), {k: v for k, v in (like or {}).items() if HEX.fullmatch(str(k)) and HEX.fullmatch(str(v))}
    if not kits:
        raise fl.FeatureError('bad_request')
    b, p = ready(b, who), None
    try:
        p = _plan(b, who, kits, take, base, like, xbox)
        if take == 'all' or shod(p['kits']) or not shod(kits) or not shod(_kits(base) if base else p['was']):
            return p
    except fl.FeatureError as e:
        if take == 'all' or str(e).split(' ')[0] != 'half_dressed':
            raise
    try:
        p = _plan(b, who, kits, 'all', base, like, xbox)
    except fl.FeatureError:
        if p is None:
            raise
        return p
    return {**p, 'more': [x for x in PARTS if x not in take and any(letter(k) in PARTS[x] for k, _ in kits)]}

def shod(kits):
    return any(letter(k) == 's' for k, _ in kits)

def _plan(b, who, kits, take, base, like, xbox):
    was, saved = worn(fl.Save(b).text(L.LOOKS), who)
    want, more = mix(_kits(base) if base else was, kits, take)
    like = {k: like[k] for k, _ in want if k in like}
    r = wearoutfit.check(b, {'experimental': True, 'xbox': bool(xbox), who: {'kits': [list(x) for x in want], 'like': like}})[who]
    if r.get('error'):
        raise fl.FeatureError(r['error'], r.get('detail'))
    swap, why = dict(map(tuple, r.get('swap') or [])), dict(map(tuple, r['left']))
    out = [((swap[k], STATE) if k in swap else (k, s)) for k, s in want]
    out = [x for x in out if x[0] not in why]
    top, legs = covers(letter(k) for k, _ in out)
    if not top or not legs:
        raise fl.FeatureError('half_dressed', ' '.join('%s:%s' % tuple(x) for x in r['left']))
    return {'kits': [list(x) for x in out], 'like': {k: like[k] for k, _ in out if k in like}, 'swap': [list(x) for x in swap.items()],
            'left': [list(x) for x in why.items()], 'more': more, 'was': [list(x) for x in was], 'room': r['room'], 'drawn': r['drawn'], 'saved': saved}

def answer(b, body, xbox=False):
    if not isinstance(body.get('like') or {}, dict):
        raise fl.FeatureError('bad_request')
    return plan(b, body.get('who'), body.get('kits'), body.get('take') or 'all', body.get('base') or None, body.get('like') or {}, xbox)
