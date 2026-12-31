# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import bodymatchdata as D
import charlooks as L
import featurelib as fl
import lookmend as LM

TONES = D.TONES
UPPER, LOWER, SETTING = '3817131d', '44925bfd', '2b7f9bc8'
OWN = {'lucia': ('olive', '492eee75', '07d27af3'), 'jason': ('rose', 'b9bab173', '25789079')}
SHADE = {'porcelain': '3f39c350', 'rose': '14e0819e', 'sand': '14e0819e', 'olive': 'da9a45cf', 'brown': '14e0819e', 'deep': '5ae6bca3'}
_T = {}

def _table(who):
    if who not in _T:
        heads = {k: t for t, kits in D.HEADS[who].items() for k in kits.split()}
        tone, up, low = OWN[who]
        heads.update({k: (tone, 0) for k, r in L.C.OWN[who].items() if r == 'head'})
        skin, pairs = {up: tone, low: tone}, {(tone, 0): (up, low)}
        for tone, older, _build, up, low in D.BODIES[who]:
            skin[up] = skin[low] = tone
            pairs.setdefault((tone, older), (up, low))
        _T[who] = heads, skin, pairs
    return _T[who]

def _at(who, kit):
    role = L._role(who, kit)
    if role == 'complexion':
        return SETTING
    return LM.place(who, kit) if role in ('hands', 'feet') and LM.place(who, kit) in (UPPER, LOWER) else None

def face_tone(who, kits):
    heads = _table(who)[0]
    return next((heads[k] for k, _ in kits or () if k in heads), None)

def pair(who, kits):
    got = {}
    for k, _ in kits or ():
        got.setdefault(_at(who, k), k)
    return (got[UPPER], got[LOWER]) if UPPER in got and LOWER in got else None

def pair_tone(who, two):
    skin = _table(who)[1]
    a, z = (skin.get(k) for k in two or (None, None))
    return a if a == z else None

def entry(p):
    who = p['who']
    face, two = face_tone(who, p.get('face')), pair(who, p.get('body'))
    out = {'tone': TONES.index(face[0])} if face else {}
    if two:
        t = pair_tone(who, two)
        out['bodyTone'] = TONES.index(t) if t else -1
    return out

def now(who, recs):
    kits = _base(recs)
    face, bare = face_tone(who, kits), not any(_at(who, k) in (UPPER, LOWER) for k, _ in kits)
    t = OWN[who][0] if bare else pair_tone(who, pair(who, kits))
    return {'face': TONES.index(face[0]) if face and not _mine(who, kits) else None, 'body': TONES.index(t) if t else None}

def off(t, who):
    n = now(who, L.records(t, who))
    return n['face'] is not None and n['face'] != n['body']

def _mine(who, kits):
    return any(L.C.OWN[who].get(k) == 'head' for k, _ in kits)

def _base(recs):
    return next((k for s, _, k in recs if s == L.BASE_LOOK), recs[0][2] if recs else None) or []

def settle(t, who, choice):
    p, parts = choice[1]
    if p.get('whole') or p.get('rawworn') or L.recipe_of(p):
        return choice
    alone, base = p.get('repair') == 'drawing', _base(L.records(t, who))
    kits = p['face'] if 'face' in parts and not alone else base
    face, brings = face_tone(who, kits), pair(who, p.get('body')) if not alone else None
    if alone and (not face or _mine(who, kits)):
        raise fl.FeatureError('no_look')
    if brings and 'body' in parts or not face and not brings:
        return choice
    here = pair(who, base)
    if face and pair_tone(who, here) == face[0]:
        two = here
    elif brings and (not face or pair_tone(who, brings) == face[0]):
        two = brings
    else:
        pairs = _table(who)[2]
        two = pairs.get(face) or pairs[face[0], 0]
    own = all(L.C.OWN[who].get(k) for k in two)
    has = [k for k, _ in kits if _at(who, k) == SETTING]
    if alone:
        has = [k for k in has if L.C.OWN[who].get(k) is None]
    setting = None if has or not face else LM.LOOK[who].get(SETTING) if own else SHADE[face[0]]
    p = {**p, 'skins': {'pair': two, 'own': own, 'setting': setting, 'tone': face[0] if face else None, 'new': two != here}}
    if p.get('community'):
        p['zone'] = list(p['zone']) + [k for k in two if k not in p['zone'] + p['after'] + p['looked']]
    return (choice[0], (p, parts)) + tuple(choice[2:])

def put(who, kits, p, parts):
    s = p.get('skins')
    if not s:
        return kits
    want, out = dict(zip((UPPER, LOWER), s['pair'])), []
    for k, st in kits:
        at = _at(who, k)
        if at in (UPPER, LOWER):
            if at in want:
                new = want.pop(at)
                out.append((k, st) if k == new else (new, L.BASE))
        else:
            out.append((k, st))
    if want:
        body = {k for k, _ in p.get('body') or []} if 'body' in parts else ()
        i = next((i for i, (k, _) in enumerate(out) if k in body), None)
        i = _behind_face(who, out, p, parts) if i is None else i
        out[i:i] = [(want[at], L.BASE) for at in (UPPER, LOWER) if at in want]
    have = [k for k, _ in out if _at(who, k) == SETTING]
    if s['setting'] and have != [s['setting']] and not (s['own'] and have):
        out = [x for x in out if x[0] not in have]
        i = _behind_face(who, out, p, parts)
        out[i:i] = [(s['setting'], L.BASE)]
    return out

def _behind_face(who, kits, p, parts):
    face = {k for k, _ in p.get('face') or []} if 'face' in parts and p.get('repair') is None else ()
    at = [i for i, (k, _) in enumerate(kits) if k in face] or [i for i, (k, _) in enumerate(kits) if L.is_head(who, k)]
    return at[-1] + 1 if at else len(kits)

def worn(who, kits, p):
    s = p['skins']
    out = [(k, st) for k, st in kits if _at(who, k) not in (UPPER, LOWER) or s['own'] and L.C.OWN[who].get(k)]
    if s['own']:
        return out
    order = L.worn_roles(who)
    rank = lambda k: order.index(L.ROLES[k]) if k not in L.C.OWN[who] and L.ROLES.get(k) in order else None
    for kit in sorted(s['pair'], key=rank):
        before = [i for i, (k, _) in enumerate(out) if rank(k) is not None and rank(k) < rank(kit)]
        after = [i for i, (k, _) in enumerate(out) if rank(k) is not None and rank(k) > rank(kit)]
        out.insert(before[-1] + 1 if before else after[0] if after else len(out), (kit, L.BASE))
    return out
