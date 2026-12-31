# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json

import charlooks as L
import extras_drawdata
import charlookshash as H
import npctattoos as T

_TAG, _TATTOO, _DESIGN = '0xbc242c1e', '0x43d760cb', '0xd9f1087b'
_CACHE = {}

def _pairs(pairs):
    d = dict(pairs)
    if len(d) != len(pairs):
        d['*'] = pairs
    return d

def _tags(j):
    out = {}
    for t in j.get('$0x12f85293') or []:
        out[t.get('$key')] = [v.get('$data') for k, v in t.get('*', t.items()) if k == '$0x063fa3f2']
    return out

def _read(kit):
    return _parse(L.CUSTOM_CACHE[kit])

def _parse(e):
    j = json.loads(e.decode() if isinstance(e, (bytes, bytearray)) else e, object_pairs_hook=_pairs)
    tags = _tags(j)
    if _TATTOO not in tags.get(_TAG, ()) or not tags.get(_DESIGN):
        return None
    return tuple(tags[_DESIGN]), tuple(n for x in j.get('$0x9a289423') or [] for n in x.get('$data') or [])

def tagged():
    if 'all' not in _CACHE:
        got, more = {}, extras_drawdata.tattoos()
        for kit in L.CUSTOM_CACHE:
            e = L.CUSTOM_CACHE.own.get(kit)
            if e is None:
                if kit in more:
                    got[kit] = more[kit]
            elif (_TATTOO.encode() if isinstance(e, (bytes, bytearray)) else _TATTOO) in e:
                r = _read(kit)
                if r:
                    got[kit] = r
        _CACHE['all'] = got
    return _CACHE['all']

def _places():
    from npctattooplaces import BY_CATEGORY
    return {s[i:i + 8]: cat for cat, s in BY_CATEGORY.items() for i in range(0, len(s), 8)}

def read():
    if 'read' in _CACHE:
        return _CACHE['read']
    placed, worn, groups = _places(), T._wearers(), {}
    for kit, (design, numbers) in tagged().items():
        ok = [w for w in L.WHO if H.verdict(w, 'overlay', kit)[0] == 'ok']
        if not ok:
            continue
        cat, name = T.place(kit)
        if not cat:
            cat = placed.get(kit, '')
            label = H.WHERE_LABELS.get(cat, '')
            name = label[len('Tattoo, '):].partition(' #')[0] if label.startswith('Tattoo, ') else T.PLACES.get(cat)
        groups.setdefault((name or '', '' if name else cat, design), []).append((kit, numbers, ok, cat))
    names = sorted({g[0] for g in groups if g[0]})
    out, count = {'places': names, 'lucia': [], 'jason': []}, {}
    for (name, _, _), kits in sorted(groups.items(), key=lambda x: (x[0][0] == '', x[0][0], min((bool(k[1]), k[0]) for k in x[1]))):
        n = count[name] = count.get(name, 0) + 1
        who = sorted({w[0] for k in kits for w in worn.get(k[0], ())})
        for body in L.WHO:
            mine = sorted((k for k in kits if body in k[2] and not (k[1] and max(k[1]) == 0)), key=lambda k: (bool(k[1]), [-x for x in k[1]], k[0]))
            if not mine:
                continue
            more = {}
            for k in mine[1:]:
                if k[1] and k[1] != mine[0][1]:
                    more.setdefault(' / '.join(map(str, k[1])), k[0])
            out[body].append({'hash': mine[0][0], 'at': names.index(name) if name else -1, 'cat': mine[0][3], 'n': n,
                              'more': [[a, b] for a, b in more.items()], 'who': who, 'art': [d[2:] for d in tagged()[mine[0][0]][0]]})
    _CACHE['read'] = out
    return out
