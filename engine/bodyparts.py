# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json
import re

import bodypartsdata as D
import charlooks as L
import featurelib as fl
import lookmend

FEATURE = 'bodyparts'
WHO = L.WHO
NAMES = {'lucia': 'Lucia', 'jason': 'Jason'}
KIND = {'brows': 'Eyebrows', 'browColour': 'Eyebrow colour', 'lashes': 'Eyelashes', 'lowerLashes': 'Lower lashes', 'beard': 'Beard',
        'beardColour': 'Beard colour', 'teeth': 'Teeth', 'grillz': 'Grillz', 'chestHair': 'Chest hair', 'bodyHair': 'Body hair',
        'armpitHair': 'Armpit hair', 'legHair': 'Leg hair'}
OPTIONAL = frozenset(('lowerLashes', 'beard', 'grillz', 'chestHair', 'bodyHair', 'armpitHair', 'legHair'))
NEXT = {'lowerLashes': ('83a664e7',), 'beard': ('7c50ad43', '83bc550a', '864b03ae'), 'beardColour': ('44d2709f', '83bc550a', '864b03ae'),
        'browColour': ('7c50ad43',), 'grillz': ('96edae5c',), 'brows': ('83a664e7',), 'lashes': ('7c50ad43',), 'teeth': ('ea24b45e',),
        'chestHair': ('904bb7ce', '44925bfd'), 'bodyHair': ('904bb7ce', '44925bfd'), 'armpitHair': ('904bb7ce', '44925bfd'),
        'legHair': ('44925bfd',)}
SOFT = frozenset(('decal', 'overlay', 'tattoo', 'bodydecal'))
PIECE = {w: {k: {r[0]: r for r in rows} for k, rows in kinds.items()} for w, kinds in D.PIECES.items()}

def text(row):
    more = [x if not x.isdigit() else 'length ' + x for x in row[3].split('|') if x]
    return row[1] + (' %d' % row[2] if row[2] else '') + (' (%s)' % ', '.join(more).lower() if more else '')

_AT = {w: {k: D.PLACE[kind] for kind, rows in kinds.items() for k in rows} for w, kinds in PIECE.items()}

def place(who, kit):
    if kit not in _AT[who]:
        own = any(kit in kits.split() for kits in lookmend.PLACES[who].values())
        cat = None if own else L.CUSTOM_CACHE.category(kit)
        _AT[who][kit] = cat if cat and cat != '00000000' else lookmend.place(who, kit)
    return _AT[who][kit]

def _need(who, kind, kit):
    return None if D.OWN[who].get(kind) == kit else L.CUSTOM_CACHE.get(kit)

def _on(who, kits, kind):
    return [i for i, (k, _) in enumerate(kits) if place(who, k) == D.PLACE[kind]]

def _put(who, kits, kind, kit, add):
    at = _on(who, kits, kind)
    if at:
        first, new = at[0], list(kits)
        if kit is not None:
            new[first] = (kit, kits[first][1] if kits[first][0] == kit else L.BASE)
        return [x for i, x in enumerate(new) if i not in at or (i == first and kit is not None)]
    if kit is None or not add:
        return list(kits)
    i = max((i for i, (k, _) in enumerate(kits) if place(who, k) in NEXT[kind]), default=len(kits) - 1)
    return kits[:i + 1] + [(kit, L.BASE)] + kits[i + 1:]

def _flow(entries, seq):
    a, b = L.CACHE_A, L.CACHE_B
    return entries[:a] + seq[:b] + [L.EMPTY_ENTRY] * max(0, b - len(seq)) + [entries[a + b]] + seq[b:]

def _add(who, es, data, colour):
    a, b = L.CACHE_A, L.CACHE_B
    zone, rest = es[a:a + b], es[a + b + 1:]
    if L.EMPTY_ENTRY in zone:
        i = a + zone.index(L.EMPTY_ENTRY)
        return es[:i] + [data] + es[i + 1:]
    soft = next((i for i, e in enumerate(zone) if L._role(who, L._kitid(e)) in SOFT), None)
    seq = zone + rest
    i = len(seq) if soft is None or colour else soft
    return _flow(es, seq[:i] + [data] + seq[i:])

def _take(who, es, i, colour):
    a, b = L.CACHE_A, L.CACHE_B
    hole = es[:i] + [L.EMPTY_ENTRY] + es[i + 1:] if i < a + b else es[:i] + es[i + 1:]
    ways = [hole]
    if es[a + b + 1:]:
        ways.insert(0, _flow(es, [e for x, e in enumerate(es) if x >= a and x not in (i, a + b) and e != L.EMPTY_ENTRY]))
    return next((w for w in ways if _add(who, w, es[i], colour) == es), ways[-1])

def _cache(who, entries, swaps):
    a, b = L.CACHE_A, L.CACHE_B
    es = list(entries)
    for out, put, colour in swaps:
        at = [i for i, e in enumerate(es) if i >= a and i != a + b and e in out]
        if put is not None and at and put not in es:
            es[at.pop(0)], put = put, None
        for i in reversed(at):
            es = _take(who, es, i, colour)
        if put is not None and put not in es:
            es = _add(who, es, put, colour)
    return es

def _edits(t, who, want):
    recs = L.records(t, who)
    if not recs:
        raise fl.FeatureError('no_look', who)
    if any(kits is None for _, _, kits in recs):
        raise fl.FeatureError('looks_layout', who)
    st = L.worn_state(t, who)
    worn = st['kits'] if st['kits'] and st['kits'][1] is not None else None
    lists = [(span, kits, True) for _, span, kits in recs] + ([(worn[0], worn[1], False)] if worn else [])
    was, new = {}, []
    for span, kits, add in lists:
        if L._text(kits) != bytes(t[span[0]:span[1]]):
            raise fl.FeatureError('looks_layout', who)
        got = kits
        for kind, kit in want.items():
            for i in _on(who, got, kind):
                was.setdefault(kind, got[i][0])
            got = _put(who, got, kind, kit, add)
        new.append((span, kits, got))
    cuts = [(span[0], span[1], L._text(got)) for span, kits, got in new if got != kits]
    if st['cache']:
        span, entries = st['cache']
        if len(entries) < L.CACHE_N:
            raise fl.FeatureError('looks_layout', 'cache')
        held = {k for _, _, got in new for k, _ in got} | L.saved_kits(t, who)
        swaps = []
        for kind, kit in want.items():
            old = {kits[i][0] for _, kits, _ in new for i in _on(who, kits, kind)} - held
            swaps.append(([x for x in (_need(who, kind, k) for k in old) if x], _need(who, kind, kit) if kit else None, kind.endswith('Colour')))
        es = _cache(who, entries, sorted(swaps, key=lambda x: x[2]))
        if es != entries:
            cuts.append((span[0], span[1], b'[' + b','.join(es) + b']'))
    return cuts, was

def _cut(t, cuts):
    for x, y, nb in sorted(cuts, key=lambda c: -c[0]):
        t = t[:x] + nb + t[y:]
    return t

def _norm(edit):
    if not isinstance(edit, dict) or set(edit) - {'experimental', *WHO}:
        raise fl.FeatureError('bad_request')
    if edit.get('experimental') is not True:
        raise fl.FeatureError('experimental_off')
    want = {}
    for who in WHO:
        c = edit.get(who)
        if c is None:
            continue
        if not isinstance(c, dict) or not all(isinstance(v, str) for v in c.values()):
            raise fl.FeatureError('bad_request', who)
        for kind in D.PIECES[who]:
            if kind not in c:
                continue
            kit = c[kind].lower()
            if kit == 'none' and kind in OPTIONAL:
                kit = None
            elif kit not in PIECE[who][kind]:
                raise fl.FeatureError('not_offered', c[kind][:16])
            want.setdefault(who, {})[kind] = kit
        if set(c) - set(D.PIECES[who]):
            raise fl.FeatureError('not_offered', who)
    if not want:
        raise fl.FeatureError('bad_request')
    return want

def _section(s):
    try:
        return s.text(L.LOOKS)
    except Exception as e:
        raise fl.FeatureError('looks_layout', 'section') from e

def apply(b, edit):
    want = _norm(edit)
    s = fl.Save(b)
    t0 = t = _section(s)
    log = []
    for who, picks in want.items():
        before = t
        cuts, was = _edits(t, who, picks)
        t = _cut(t, cuts)
        if t == before:
            continue
        left, _ = _edits(t, who, picks)
        back, _ = _edits(t, who, {k: was.get(k) for k in picks})
        now = dict(L.records(t, who)[0][2])
        if _cut(t, left) != t or any(k is not None and k not in now for k in picks.values()):
            raise fl.FeatureError('verify_failed', who)
        exact = _cut(t, back) == before
        for kind, kit in picks.items():
            if was.get(kind) == kit and not _edits(before, who, {kind: kit})[0]:
                continue
            name = 'none' if kit is None else 'own' if kit == D.OWN[who].get(kind) else text(PIECE[who][kind][kit])
            log.append({'what': FEATURE, 'feature': FEATURE, 'step': kind, 'character': who, 'experimental': True, 'kit': kit, 'from': was.get(kind),
                        'exact': exact, 'label': '%s (%s): %s. Experimental, not tested on a console.' % (KIND[kind], NAMES[who], name)})
    if t == t0:
        return b, []
    try:
        json.loads(t)
    except ValueError as e:
        raise fl.FeatureError('verify_failed') from e
    s.set_text(L.LOOKS, t)
    out = s.build()
    s0, s2 = fl.Save(b), fl.Save(out)
    ei = s0.index(L.LOOKS)
    if len(s0.secs) != len(s2.secs) or any(x != y for i, (x, y) in enumerate(zip(s0.secs, s2.secs)) if i != ei):
        raise fl.FeatureError('verify_failed')
    return out, log

def _barber(who):
    import barber
    out = {}
    for kind in ('brows', 'lashes', 'beard', 'beardColour'):
        out[kind] = {x['wears']: x for x in barber.OFFER[who].get(kind) or []}
    return out

def _rows(who):
    sells, out = _barber(who), {}
    for kind, rows in D.PIECES[who].items():
        sold, got = dict(sells.get(kind) or {}), []
        for kit, name, n, more, pic, group in rows:
            b = sold.pop(kit, None)
            x = {'id': kit, 'name': name, 'pic': pic}
            x.update({k: v for k, v in (('n', n), ('more', more), ('group', group)) if v})
            if b:
                x['barber'] = b['id']
                if name != 'Own':
                    x['called'] = b['name']
            if kit == D.OWN[who].get(kind):
                x['own'] = True
            got.append(x)
        got[:0] = [{'id': k, 'name': b['name'], 'called': b['name'], 'barber': b['id'], 'pic': b.get('model') or '', 'group': 'Story'} for k, b in sold.items()]
        out[kind] = got
    return out

_ROWS = {}

def read(b):
    out = {'kinds': [[k, KIND[k], k in OPTIONAL] for k in KIND]}
    try:
        t = fl.Save(b).text(L.LOOKS)
    except Exception:
        t = None
    for who in WHO:
        if who not in _ROWS:
            _ROWS[who] = _rows(who)
        now, why = {}, 'looks_layout'
        if t is not None:
            try:
                recs = L.records(t, who)
                why = '' if recs and all(k is not None for _, _, k in recs) else 'no_look' if not recs else 'looks_layout'
                base = next((k for s, _, k in recs if s == L.BASE_LOOK), recs[0][2] if recs else None) if not why else None
                for kind in D.PIECES[who]:
                    on = _on(who, base or [], kind)
                    now[kind] = base[on[0]][0] if on else None
            except fl.FeatureError as e:
                why = re.sub(r'\W.*', '', str(e)) or 'looks_layout'
        out[who] = {'now': now, 'why': why, 'rows': _ROWS[who]}
    return out
