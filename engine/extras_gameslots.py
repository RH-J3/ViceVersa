# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json
import re

import featurelib as fl
import garmentnames
import outfits as O
import outfitdata as D

FEATURE = 'extrasGameSlots'
GAME_SLOTS = tuple(s for s in O.SLOTS if s not in O.OUTFIT_SLOTS)
HEX = re.compile(r'[0-9a-f]{8}')
MAX_KITS = 40
LOCK_KIT = 0xc54160ca
BASE = 0x44e21c90

def _name(g):
    n = garmentnames.label(g) or D.NAMES.get(g)
    if not n:
        try:
            import gamenames
            n = gamenames.text(int(g, 16))
        except (ImportError, ValueError, TypeError, KeyError):
            n = None
    return n or None

def _kits(rec):
    m = O.RECORD.fullmatch(rec)
    return [(g.decode(), s.decode()) for g, s in re.findall(rb'"\$0x65121749":\{"\$data":"0x([0-9a-f]{8})"\},"\$0x3eaddcd7":\{"\$data":"0x([0-9a-f]{8})"\}', m.group(2))] if m else []

def _label(rec):
    m = O.RECORD.fullmatch(rec)
    return int(m.group(3), 16) if m else 0

DIVE = (0x1d58649e, 0x687cb981)
KINDS = (('nightwear', re.compile(r'pyjama|pajama|sleep|night|robe|slipper|lounge|bunny', re.I)),
         ('swimwear', re.compile(r'swim|bikini|trunks|board ?short|speedo|one-piece', re.I)),
         ('workout', re.compile(r'gym|workout|sport|legging|sweat|track|running|athletic|yoga', re.I)),
         ('dive', re.compile(r'wetsuit|scuba|dive|diving|flipper|snorkel', re.I)))
UNDER = re.compile(r'boxer|brief|bra\b|panties|panty|underwear|thong|lingerie|balcony', re.I)
KIND_NAME = {'worn': 'Worn now', 'nightwear': 'Nightwear', 'swimwear': 'Swimwear', 'workout': 'Workout wear',
             'dive': 'Dive kit', 'underwear': 'Underwear', 'empty': 'Empty', 'other': 'Game outfit'}

def kind(slot, names, worn=False):
    if worn:
        return 'worn'
    if slot in DIVE:
        return 'dive'
    if not names:
        return 'empty'
    named = [n for n in names if n]
    for key, rx in KINDS:
        if any(rx.search(n) for n in named):
            return key
    if named and len(names) <= 4 and any(UNDER.search(n) for n in named):
        return 'underwear'
    return 'other'

def _vest_of(b):
    try:
        import money
        import player
        rows = player._vest_rows(fl.Save(b).text(money.SEC_INV))
        return {w: ('%08x' % r[2] if r and r[2] else None) for w, r in rows.items()}
    except Exception:
        return {}

def read(b):
    try:
        t = fl.Save(b).text(O.SEC)
        spans = O._layout(t)
        worn = O._worn(t)
    except (fl.FeatureError, O.money.SaveError) as e:
        return {'problem': str(e), 'detail': getattr(e, 'detail', None)}
    out, vests = {}, _vest_of(b)
    for who, _ in O.ENTRIES:
        recs = {slot: t[a:z] for slot, (a, z) in spans[who].items()}
        row = lambda slot: [{'id': g, 'state': s, 'n': _name(g)} for g, s in _kits(recs[slot])]
        out[who] = {
            'worn': '%08x' % worn.get(who, 0),
            'game': [{'slot': '%08x' % s, 'number': i + 1, 'worn': worn.get(who) == s, 'kits': row(s),
                      'kind': kind(s, [k['n'] for k in row(s)], worn.get(who) == s)} for i, s in enumerate(GAME_SLOTS)],
            'vest': vests.get(who), 'lock': '%08x' % LOCK_KIT, 'base': '%08x' % BASE,
            'saved': [{'slot': '%08x' % s, 'number': i + 1, 'name': O.label_name(_label(recs[s])), 'kits': row(s)}
                      for i, s in enumerate(O.OUTFIT_ORDER) if _kits(recs[s])],
            'outfits': [{'id': oid, 'name': O.BY_ID[oid].get('title') or O.BY_ID[oid].get('name') or oid} for oid in O.ORDER[who]],
        }
    return {'who': out}

def _source(b, t, spans, who, w):
    if 'from' in w:
        src = int(str(w['from']), 16)
        if src not in spans[who]:
            raise fl.FeatureError('bad_request', 'no slot %s' % w['from'])
        return [(int(g, 16), int(s, 16)) for g, s in _kits(t[spans[who][src][0]:spans[who][src][1]])]
    if 'outfit' in w:
        o = O.BY_ID.get(w['outfit'])
        if not o or o['who'] != who:
            raise fl.FeatureError('not_offered', str(w['outfit']))
        gone = set(O.left_out(o, O._have(b, who)))
        return [(int(g, 16), int(s, 16)) for g, s in o['kits'] if g not in gone]
    if 'add' in w:
        ks = w['add']
        if not isinstance(ks, list) or not ks or len(ks) > MAX_KITS:
            raise fl.FeatureError('bad_request', 'add')
        slot = int(str(w['slot']), 16)
        out = [(int(g, 16), int(s, 16)) for g, s in _kits(t[spans[who][slot][0]:spans[who][slot][1]])]
        for k in ks:
            g, s = (str(x).lower().removeprefix('0x') for x in k)
            if not HEX.fullmatch(g) or not HEX.fullmatch(s):
                raise fl.FeatureError('bad_request', 'kit %r' % (k,))
            if int(g, 16) not in [x[0] for x in out]:
                out.append((int(g, 16), int(s, 16)))
        if len(out) > MAX_KITS:
            raise fl.FeatureError('bad_request', 'add')
        return out
    if 'kits' in w:
        ks = w['kits']
        if not isinstance(ks, list) or len(ks) > MAX_KITS:
            raise fl.FeatureError('bad_request', 'kits')
        out = []
        for k in ks:
            g, s = (str(x).lower().removeprefix('0x') for x in k)
            if not HEX.fullmatch(g) or not HEX.fullmatch(s):
                raise fl.FeatureError('bad_request', 'kit %r' % (k,))
            out.append((int(g, 16), int(s, 16)))
        return out
    raise fl.FeatureError('bad_request', 'from, outfit, add or kits')

def _verify(t, t2, writes):
    spans = O._layout(t2)
    old, new = json.loads(t), json.loads(t2)
    entries = old[fl.CODE][fl.key(O.SEC)][O.K_PLAYERS]
    for who, h in O.ENTRIES:
        e = next(x for x in entries if x['$key'] == '0x%08x' % h)
        for slot, rec in writes.get(who, {}).items():
            if slot not in O.SLOTS:
                raise fl.FeatureError('verify_failed')
            e[O.K_OUTFITS][O.SLOTS.index(slot)] = json.loads(rec)
            if t2[spans[who][slot][0]:spans[who][slot][1]] != rec:
                raise fl.FeatureError('verify_failed')
    if new != old:
        raise fl.FeatureError('verify_failed')

def apply(b, choice):
    if not isinstance(choice, dict) or choice.get('experimental') is not True:
        raise fl.FeatureError('bad_request', 'experimental: true is required')
    s = fl.Save(b)
    t = s.text(O.SEC)
    spans = O._layout(t)
    writes, log = {}, []
    for who, _ in O.ENTRIES:
        for w in choice.get(who) or []:
            try:
                slot = int(str(w.get('slot', '')), 16)
            except ValueError:
                raise fl.FeatureError('bad_request', 'slot') from None
            if slot not in O.SLOTS:
                raise fl.FeatureError('bad_request', 'no slot %s' % w.get('slot'))
            a, z = spans[who][slot]
            label = flag = 0
            if slot not in GAME_SLOTS:
                m = O.RECORD.fullmatch(t[a:z])
                if ('add' not in w and 'kits' not in w) or not _kits(t[a:z]) or not m:
                    raise fl.FeatureError('bad_request', 'slot %s is a saved outfit: only pieces can be added to it' % w.get('slot'))
                label, flag = int(m.group(3), 16), int(m.group(4))
            kits = _source(b, t, spans, who, w)
            if slot not in GAME_SLOTS and not kits:
                raise fl.FeatureError('bad_request', 'a saved outfit can\'t be emptied here')
            new = O.record_text(slot, kits, label, flag)
            if t[a:z] != new:
                writes.setdefault(who, {})[slot] = new
                log.append({'what': 'world', 'feature': FEATURE, 'label': '%s outfit slot %08x rewritten (%s)' % ('Game' if slot in GAME_SLOTS else 'Saved', slot, O.NAME[who]),
                            'from': len(_kits(t[a:z])), 'to': len(kits), 'character': who, 'slot': '%08x' % slot})
    if not writes:
        return b, []
    t2 = t
    for a, z, new in sorted((spans[who][slot] + (rec,) for who, ws in writes.items() for slot, rec in ws.items()), key=lambda x: -x[0]):
        t2 = t2[:a] + new + t2[z:]
    _verify(t, t2, writes)
    s.set_text(O.SEC, t2)
    return s.build(), log
