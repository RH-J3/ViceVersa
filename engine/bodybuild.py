# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import bodymatch as BM
import charlooks as L

BUILD = '1e047664'
OTHERS = ('4f23a9d1', 'c91ce06d', '3d95302f')
WHOLE = {'00cc9f4b': ('Weight', 0.0)}
for _sign, _kits in ((1, '029a864c c8679107 6624cb13 c0177e17 656a50c6 db2f3af2 4f4ea24f 31c1e632 14e8a1e0 5fa94a74'),
                     (-1, '2dbd62d3 edec524e 975690c4 36fad0fe 4f4dfe20 87c37056 16828a7a 271caca6 1bd112a7 810ae21c')):
    WHOLE.update({k: ('Weight', _sign * i / 10) for i, k in enumerate(_kits.split(), 1)})
WHOLE.update({k: ('Muscle', i / 10) for i, k in enumerate(
    '53f4f9b8 900f9e51 75d96b01 d1812c67 f63c6e35 b452eb93 a1264612 b94a92df b49b8869 c9e0b64b dbae3055'.split())})
PART = {k: (s['name'], a) for s in L.SLIDERS for a, k in s['opts']}

def numbers(kits):
    whole = next((WHOLE[k] for k, _ in kits or () if k in WHOLE), None)
    parts = dict(PART[k] for k, _ in kits or () if k in PART)
    return {**({'whole': list(whole)} if whole else {}), **({'parts': parts} if parts else {})}

def _built(kits):
    return [k for k, _ in kits or () if L.SHAPE_LAYER.get(k) == BUILD]

def entry(p):
    kits = p.get('body') or []
    out = numbers(kits)
    if not out and not _built(kits) and not BM.pair(p['who'], kits):
        return {}
    return {'build': out or ({'own': True} if _built(kits) else {})}

def now(who, recs):
    kits = next((k for s, _, k in recs if s == L.BASE_LOOK), recs[0][2] if recs else None) or []
    out, built = numbers(kits), _built(kits)
    skins = [k for k, _ in kits if BM._at(who, k) in (BM.UPPER, BM.LOWER)]
    theirs = 'whole' in out or any(k in OTHERS for k in built) or any(k not in L.C.OWN[who] for k in skins)
    if any(k not in OTHERS for k in built) or not theirs or built and not out:
        out.pop('whole', None)
        return {'own': True, **out}
    return out
