# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
# Ported from the Save Garage fork by expcodes (https://github.com/expcodes/save-garage, GPL-3.0).
import functools
import json
import re

import featurelib as fl
import money
import player as P
import storyhair as H

FEATURE = 'mmchar'
LOOKS, K_OUTFITS, K_SAVED, K_KITS = P.LOOKS, P.K_OUTFITS, P.K_SAVED, P.K_KITS
BASE = P.KIT_BASE
PED, K_MODEL = 0xe528fe31, '$0x4e97df33'
WHO = ('lucia', 'jason')
HEX = re.compile(r'(?:0x)?([0-9a-fA-F]{8})')
KIT_TXT = '{"$0x65121749":{"$data":"0x%08x"},"$0x3eaddcd7":{"$data":"0x%08x"}}'
REPLACES = ('colour', 'beard', 'style')
MAX_KITS = 4000
MODELS = (('player_lucia', 'Lucia'), ('player_jason', 'Jason'), ('player_story000_00', 'player_story000_00'),
          ('player_story000_01', 'player_story000_01'), ('cs_andy', 'Andy'), ('cs_valentina', 'Valentina'),
          ('cs_vicki', 'Vicki'), ('cs_bret_vogel', 'Bret Vogel'))

WORKING = {'cs_vicki': 'vicki', 'cs_mandy': 'mandy', 'cs_valentina': 'valentina'}

def _hex(x):
    m = HEX.fullmatch(str(x or '').strip()) if isinstance(x, str) else None
    if not m or not int(m.group(1), 16):
        raise fl.FeatureError('bad_request', 'not a hash: %r' % (x,))
    return int(m.group(1), 16)

def name(h):
    try:
        import items
        e = items.ITEMS.get(h)
    except Exception:
        e = None
    n = H.name(h)
    if not n:
        try:
            import gamenames
            n = gamenames.text(h)
        except Exception:
            n = None
    if not n and e:
        n = e.get('t') or e.get('n')
    if not n:
        try:
            import gamewardrobeitems
            v = gamewardrobeitems.NOT_OFFERED.get('%08x' % h)
            n = v[0] if v and v[0] and v[0] != 'None' else None
        except Exception:
            n = None
    if not n:
        try:
            import garmentnames
            n = garmentnames.label(h)
        except Exception:
            n = None
    return n

def _entry(t, who):
    s, _ = fl.walk(t, fl.CODE, fl.key(LOOKS), K_OUTFITS)
    for a, _ in fl.elements(t, s):
        if t[a] != ord('{'):
            continue
        m = {k: (vs, ve) for k, vs, ve in fl.members(t, a)}
        if '$key' in m and t[slice(*m['$key'])] == b'"0x%08x"' % P.OUTFIT_KEY[who]:
            return m
    raise fl.FeatureError('glitch_no_looks', who)

def _records(t, who):
    m = _entry(t, who)
    if K_SAVED not in m:
        raise fl.FeatureError('glitch_no_looks', who)
    out = []
    for ra, _ in fl.elements(t, m[K_SAVED][0]):
        if t[ra] != ord('{'):
            continue
        rm = {k: (vs, ve) for k, vs, ve in fl.members(t, ra)}
        key = re.fullmatch(rb'"0x([0-9a-f]{8})"', t[slice(*rm.get('$key', (0, 0)))])
        if not key or K_KITS not in rm or t[rm[K_KITS][0]] != ord('['):
            continue
        slot = int(key.group(1), 16)
        if slot in H.OUTFIT_SLOTS:
            continue
        a, z = rm[K_KITS]
        texts, names = [], []
        for ka, kz in fl.elements(t, a):
            texts.append(bytes(t[ka:kz]))
            n = H.KIT_NAME.search(t, ka, kz)
            names.append(int(n.group(1), 16) if n else None)
        out.append((slot, a, z, names, texts))
    return out

def _model(t):
    s, _ = fl.walk(t, fl.CODE, fl.key(PED))
    vs, ve = fl.member(t, s, K_MODEL)
    return vs, ve, int(t[vs:ve])

def _model_name(h):
    return next((lbl for n, lbl in MODELS if fl.joaat(n) == h), None)

def read(b):
    sv = fl.Save(b)
    t = sv.text(LOOKS)
    out = {'feature': FEATURE, 'risk': 'experimental', 'characters': {},
           'models': [{'id': '%08x' % fl.joaat(n), 'name': lbl, 'model': n, 'working': WORKING.get(n)}
                      for n, lbl in MODELS]}
    for who in WHO:
        try:
            recs = _records(t, who)
        except (fl.FeatureError, ValueError, IndexError, KeyError) as e:
            out['characters'][who] = {'error': str(e) or 'layout'}
            continue
        base = next((r for r in recs if r[0] == H.BASE_RECORD), recs[0] if recs else None)
        kits = [{'id': '%08x' % h, 'name': name(h)} for h in (base[3] if base else []) if h is not None]
        out['characters'][who] = {'records': len(recs), 'kits': kits}
    try:
        _, _, mv = _model(sv.text(PED))
        out['model'] = '%08x' % (mv & 0xffffffff)
        out['modelName'] = _model_name(mv & 0xffffffff)
    except (fl.FeatureError, ValueError, IndexError, KeyError):
        out['model'] = out['modelName'] = None
    return out

@functools.lru_cache(maxsize=1)
def _catalogue():
    import items
    import hairdata
    seen, out = set(), []
    for h, e in items.ITEMS.items():
        if e.get('k') not in ('tattoo', 'hair', 'piercing', 'clothing') or e.get('l') == 3:
            continue
        hid = '%08x' % h
        seen.add(hid)
        out.append({'id': hid, 'n': name(h) or e.get('n') or hid, 'k': e['k'], 'c': e.get('c', '')})
    for h in hairdata.STYLES:
        hid = '%08x' % h
        if hid in seen:
            continue
        seen.add(hid)
        out.append({'id': hid, 'n': hairdata.NAMES.get(hid) or hid, 'k': 'hair', 'c': 'game'})
    for h in hairdata.COLOURS:
        hid = '%08x' % h
        if hid in seen or not hairdata.NAMES.get(hid):
            continue
        seen.add(hid)
        out.append({'id': hid, 'n': hairdata.NAMES[hid], 'k': 'colour', 'c': 'game'})
    try:
        import gamewardrobeitems
        extra = gamewardrobeitems.NOT_OFFERED
    except Exception:
        extra = {}
    hairw = re.compile(r'Buzz Cut|Faux Hawk|Hawk|Cornrow|Buns?|Ponytail|Braid|Quiff|Mullet|Skullet|Slick|Pixie|Lob|Bob|Fade|Afro|Locs|Twist|Undercut|Spiky|Bangs|Crop|Tuck|Pompadour|Mohawk|Dread|Curl|Updo|Pigtail|Top Knot|Fringe|Headband|Clip|Shag|Flat Top|Side Part|Straight|Wavy', re.I)
    colw = re.compile(r'Blonde|Brown|Platinum|Copper|Auburn|Lilac|Taupe|Chestnut|Ombr|Balayage|Highlights|Pastel|Burgundy|Jet Black|Off Black|Denim Blue|Strawberry|Variegated', re.I)
    count = {}
    for hid, v in sorted(extra.items(), key=lambda kv: str(kv[1][0])):
        nm = v[0]
        if v[1] != 'cosmetic' or not nm or nm == 'None':
            continue
        if hid in seen:
            out = [x for x in out if x['id'] != hid]
        h = int(hid, 16)
        k = 'hair' if h in hairdata.STYLES or hairw.search(nm) else 'colour' if h in hairdata.COLOURS or colw.search(nm) else 'tattoo'
        nm = nm.replace('�', 'e')
        count[(k, nm)] = count.get((k, nm), 0) + 1
        seen.add(hid)
        out.append({'id': hid, 'n': nm if count[(k, nm)] == 1 else '%s (%d)' % (nm, count[(k, nm)]), 'k': k, 'c': 'npc'})
    out.sort(key=lambda x: (x['k'], x['n'].lower()))
    return tuple(out)

def catalogue():
    return [dict(x) for x in _catalogue()]

def _kind(who, h):
    import barber
    return barber._kind(who, h)

def _norm(edit):
    if not isinstance(edit, dict):
        raise fl.FeatureError('bad_request')
    plan, model = {}, None
    for k, v in edit.items():
        if k == 'experimental':
            if not isinstance(v, bool):
                raise fl.FeatureError('bad_request', 'experimental must be true or false')
        elif k == 'model':
            model = _hex(v) if v else None
        elif k in WHO:
            if not isinstance(v, dict) or set(v) - {'add', 'drop'}:
                raise fl.FeatureError('bad_request', k)
            lists = [v.get('add') or [], v.get('drop') or []]
            if not all(isinstance(x, list) and len(x) <= MAX_KITS for x in lists):
                raise fl.FeatureError('bad_request', k)
            add, drop = [_hex(x) for x in lists[0]], [_hex(x) for x in lists[1]]
            if add or drop:
                plan[k] = (add, set(drop))
        else:
            raise fl.FeatureError('not_offered', k)
    if (plan or model is not None) and edit.get('experimental') is not True:
        raise fl.FeatureError('wardrobe_experimental_off', 'character glitches are experimental')
    return plan, model

def apply(b, edit):
    plan, model = _norm(edit)
    sv = fl.Save(b)
    log, want, inv0, inv = [], {}, None, None
    if plan:
        t0 = t = bytes(sv.text(LOOKS))
        for who, (add, drop) in plan.items():
            recs = _records(t, who)
            if not recs:
                raise fl.FeatureError('glitch_no_looks', who)
            added = dropped = replaced = 0
            swap = {k: {h for h in add if _kind(who, h) == k} for k in REPLACES}
            hair = swap.get('style', set()) | {h for h in drop if _kind(who, h) == 'style'}
            for slot, a, z, names, texts in sorted(recs, key=lambda r: -r[1]):
                out = {n for n in names if n is not None and any(swap[k] and n not in swap[k] and _kind(who, n) == k
                                                                 for k in REPLACES)}
                keep = [x for n, x in zip(names, texts) if n not in drop and n not in out]
                have = {n for n in names if n is not None and n not in drop}
                new = [(KIT_TXT % (h, BASE)).encode() for h in dict.fromkeys(add) if h not in have]
                if len(keep) == len(texts) and not new:
                    continue
                dropped += len(texts) - len(keep)
                replaced += sum(1 for n in names if n in out)
                added += len(new)
                arr = b'[' + b','.join(keep + new) + b']'
                json.loads(arr)
                t = t[:a] + arr + t[z:]
            want[who] = (set(add) - drop, drop - set(add))
            entry = {'what': FEATURE, 'feature': FEATURE, 'character': who,
                     'label': 'Character glitch (%s)' % P.NAME[who],
                     'from': '%d kits taken off' % dropped if dropped else '-',
                     'to': '; '.join(name(h) or '%08x' % h for h in add) or '-', 'records': len(recs),
                     'added': added, 'dropped': dropped, 'replaced': replaced, 'experimental': True}
            if hair:
                t, inv0, inv = _hair_extras(sv, t, who, hair, swap.get('style', set()), entry, inv0, inv)
            if added or dropped or 'cache' in entry or 'pointers' in entry or entry.get('styleRow') == 'out':
                log.append(entry)
        if t != t0:
            sv.set_text(LOOKS, t)
        if inv is not None and inv != inv0:
            sv.set_text(money.SEC_INV, inv)
    if model is not None:
        pt = bytes(sv.text(PED))
        vs, ve, old = _model(pt)
        if old & 0xffffffff != model:
            sv.set_text(PED, pt[:vs] + b'%d' % model + pt[ve:])
            log.append({'what': FEATURE, 'feature': FEATURE, 'label': 'Player model swap',
                        'from': _model_name(old & 0xffffffff) or '%08x' % (old & 0xffffffff),
                        'to': _model_name(model) or '%08x' % model, 'experimental': True})
        else:
            model = None
    if not log:
        return b, log
    out = sv.build()
    _verify(b, out, want, model, inv is not None and inv != inv0)
    return out, log

def _looks():
    import charlooks
    return charlooks

def _hair_extras(sv, t, who, hair, styles, entry, inv0, inv):
    L = _looks()
    try:
        more, info = L.worn_hair(t, who, {'%08x' % h for h in hair})
    except fl.FeatureError:
        more, info = [], {'cacheSkipped': 'layout'}
    for x, y, nb in sorted(more, key=lambda c: -c[0]):
        t = t[:x] + nb + t[y:]
    if more and L.worn_hair(t, who, {'%08x' % h for h in hair})[0]:
        raise fl.FeatureError('verify_failed', 'worn')
    if 'cache' in info:
        entry['cache'] = True
    if info.get('ptr'):
        entry['pointers'] = sorted(info['ptr'])
    if info.get('cacheSkipped'):
        entry['cacheSkipped'] = info['cacheSkipped']
        _note(entry, '%s: the hairstyle was written without its render-cache entry, because %s. The game may not draw '
                     'it until it adds it itself.' % (entry['label'], L.CACHE_SKIP[info['cacheSkipped']]))
    if not styles:
        return t, inv0, inv
    import barber as BB
    if inv is None:
        try:
            inv0 = inv = bytes(sv.text(money.SEC_INV))
        except Exception:
            entry['styleRow'] = 'kept'
            _note(entry, BB.ROW_KEPT % (entry['label'], P.NAME[who], BB.ROW_WHY['layout']))
            return t, inv0, inv
    keep = {'%08x' % h for h in styles}
    new, kept, why = BB.cut_style(inv, who, keep)
    if kept is not None:
        if BB.cut_style(new, who, keep)[1] is not None:
            raise fl.FeatureError('verify_failed', 'hairstyle row')
        inv = new
        entry['styleRow'], entry['styleItem'] = 'out', kept['item']
        if kept.get('several'):
            entry['styleItems'] = kept['items']
            _note(entry, BB.several_note(entry['label'], who, kept))
    elif why in BB.ROW_WHY:
        entry['styleRow'] = 'kept'
        _note(entry, BB.ROW_KEPT % (entry['label'], P.NAME[who], BB.ROW_WHY[why]))
    return t, inv0, inv

def _note(entry, text):
    entry['note'] = (entry['note'] + ' ' + text) if entry.get('note') else text

def _verify(b, out, want, model, inv=False):
    try:
        s1, s2 = fl.Save(b), fl.Save(out)
        if len(s2.secs) != len(s1.secs):
            raise ValueError('sections')
        edited = {s1.index(LOOKS)} if want else set()
        if model is not None:
            edited.add(s1.index(PED))
        if inv:
            edited.add(s1.index(money.SEC_INV))
        if any(x != y for i, (x, y) in enumerate(zip(s1.secs, s2.secs)) if i not in edited):
            raise ValueError('other sections')
        if want:
            t = s2.text(LOOKS)
            for who, (add, drop) in want.items():
                for _, _, _, names, _ in _records(t, who):
                    if not add <= set(names) or drop & set(names):
                        raise ValueError(who)
        if model is not None and _model(s2.text(PED))[2] != model:
            raise ValueError('model')
    except (fl.FeatureError, ValueError, IndexError, KeyError) as e:
        raise fl.FeatureError('verify_failed', str(e)) from e
