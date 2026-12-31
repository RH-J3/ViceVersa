# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import copy
from collections import Counter

import money
import savedit

PARTS = ('money', 'ammo', 'stats', 'world', 'completion', 'guns', 'items', 'consumables', 'missingAmmo', 'outfits', 'garage')

def _stat_index(b):
    groups, tables = savedit.stat_rows(savedit.section(b, money.SEC_STAT))
    where = {}
    for g, G in groups.items():
        for r in range(len(G['value'])):
            key = (g, tables['base'][G['base'][r]], tables['qual'][G['qual'][r]], tables['owner'][G['owner'][r]])
            where[key] = r
    return groups, tables, where

def _label(ch, fallback):
    return (ch.get('label') if isinstance(ch, dict) else None) or fallback

def _money(src, dst, changes, skipped):
    s_items, d_items = money.scan(src)['items'], money.scan(dst)['items']
    out = []
    for ch in changes or []:
        it = next((x for x in s_items if x['inv'] == ch.get('inv') and x['idx'] == ch.get('idx')), None)
        if not it or it['kind'] == 'other':
            skipped.append({'part': 'money', 'label': _label(ch, 'Money'), 'why': 'not_found'})
            continue
        dt = next((x for x in d_items if x['kind'] == it['kind'] and x['inv'] == it['inv']), None)
        if not dt:
            skipped.append({'part': 'money', 'label': _label(ch, 'Money'), 'why': 'not_in_save'})
            continue
        nc = {'inv': dt['inv'], 'idx': dt['idx'], 'value': dt['value'], 'newValue': int(round(ch['newValue'])),
              'label': _label(ch, '')}
        if ch.get('stacks') and dt.get('maxStacks', 0) > dt.get('max', 0):
            nc['stacks'] = True
        if ch.get('repair') and dt.get('foreignBoxes'):
            nc['repair'] = True
        lim = dt.get('maxStacks') if nc.get('stacks') else dt.get('max')
        more = next((x for x in dt.get('tiers') or [] if x['tier'] == ch.get('tier')), None)
        if more:
            nc['tier'], lim = more['tier'], max(lim or 0, more['max'])
        if lim is not None:
            nc['newValue'] = min(nc['newValue'], lim)
        if nc['newValue'] == dt['value'] and not nc.get('repair') and not nc.get('tier') and not dt.get('stuck'):
            continue
        out.append(nc)
    return out

def _ammo(src, dst, changes, skipped):
    s_rows = savedit.ammo(savedit.section(src, money.SEC_INV))
    d_rows = savedit.ammo(savedit.section(dst, money.SEC_INV))
    out = []
    for ch in changes or []:
        a = next((x for x in s_rows if x['inv'] == ch.get('inv') and x['idx'] == ch.get('idx')), None)
        d = a and next((x for x in d_rows if x['inv'] == a['inv'] and x['type'] == a['type']), None)
        if not d:
            skipped.append({'part': 'ammo', 'label': _label(ch, 'Ammo'), 'why': 'not_carried'})
            continue
        nv = min(int(round(ch['newValue'])), d['max'])
        if nv == d['value']:
            continue
        out.append({'inv': d['inv'], 'idx': d['idx'], 'value': d['value'], 'newValue': nv, 'label': _label(ch, d['label'])})
    return out

def _stats(src, dst, changes, skipped):
    if not changes:
        return []
    sg, st, _ = _stat_index(src)
    dg, dt, dw = _stat_index(dst)
    prot = savedit.money_bases(dt['base'])
    out = []
    for ch in changes:
        g, r = ch.get('group'), int(ch.get('row', -1))
        G = sg.get(g)
        if not G or not 0 <= r < len(G['value']):
            skipped.append({'part': 'stats', 'label': _label(ch, 'Stat'), 'why': 'not_found'})
            continue
        key = (g, st['base'][G['base'][r]], st['qual'][G['qual'][r]], st['owner'][G['owner'][r]])
        dr = dw.get(key)
        if dr is None:
            skipped.append({'part': 'stats', 'label': _label(ch, 'Stat'), 'why': 'not_in_save'})
            continue
        D = dg[g]
        if savedit.is_protected(g, D['base'][dr], prot):
            continue
        if savedit._same(D['type'], D['value'][dr], savedit.coerce(D['type'], ch['newValue'])):
            continue
        out.append({'group': g, 'row': dr, 'base': D['base'][dr], 'qual': D['qual'][dr], 'owner': D['owner'][dr],
                    'value': D['value'][dr], 'newValue': ch['newValue'], 'label': _label(ch, '')})
    return out

GUN_SWITCHES = {'variants': 'Every finish on the guns they have', 'mods': 'Every extra part on the guns they have',
                'discover': 'Mark every weapon and finish as discovered',
                'named': 'Also the finishes only named in the game’s text', 'complete': 'Everything: every gun, finish and part'}

def _gun_switches(rd, choice, adds, skipped):
    named, out = choice.get('named') is True, {}
    for k in ('variants', 'mods'):
        want = choice.get(k)
        if not isinstance(want, dict):
            continue
        for c in rd.get('characters') or []:
            if not want.get(c['key']):
                continue
            if c['problem']:
                skipped.append({'part': 'guns', 'label': GUN_SWITCHES[k], 'why': c['problem']})
                continue
            left = c.get('finishes') or {}
            if adds or left.get(k) or (k == 'variants' and named and left.get('named')):
                out.setdefault(k, {})[c['key']] = copy.deepcopy(want[c['key']])
    if choice.get('discover') is True:
        disc = rd.get('discover')
        if disc is None:
            skipped.append({'part': 'guns', 'label': GUN_SWITCHES['discover'], 'why': 'not_in_save'})
        elif adds or out or disc['missing'] or (named and disc['missingNamedFinishes']):
            out['discover'] = True
    if choice.get('complete') is True:
        out['complete'] = True
    if named and out:
        out['named'] = True
    return out

def _guns(dst, choice, skipped):
    if not choice or not isinstance(choice, dict):
        return {}
    import guns
    rd = guns.read(dst)
    chars = {c['key']: c for c in (rd.get('characters') or [])}
    out = {}
    seen = {'lucia': set(), 'jason': set()}

    def filter_bucket(src_map, field, label_fmt, why):
        res = {}
        for who in ('lucia', 'jason'):
            want = (src_map or {}).get(who)
            if not want:
                continue
            c = chars.get(who) or {}
            avail = [g['id'] for g in c.get(field) or [] if g['id'] not in seen[who]]
            avail_set = set(avail)
            if want == 'all':
                if avail:
                    res[who] = avail
                    seen[who].update(avail)
                continue
            ids = want if isinstance(want, list) else []
            keep = []
            for i in ids:
                if i in avail_set and i not in seen[who]:
                    keep.append(i)
                    seen[who].add(i)
            dropped = len([i for i in ids if i not in seen[who]])
            if dropped:
                skipped.append({'part': 'guns', 'label': label_fmt % who.capitalize(), 'why': why, 'count': dropped})
            if keep:
                res[who] = keep
        return res

    copied = filter_bucket(choice.get('copy'), 'copyable', 'Copied guns (%s)', 'not_in_save')
    verified = filter_bucket(choice, 'offered', 'Guns (%s)', 'not_offered')
    exp = filter_bucket(choice.get('experimental'), 'experimental', 'Experimental guns (%s)', 'not_offered')
    legend = filter_bucket(choice.get('legendary'), 'legendary', 'Standout weapons (%s)', 'not_offered')
    out.update(verified)
    if legend:
        out['legendary'] = legend
    if exp:
        out['experimental'] = exp
    if copied:
        out['copy'] = copied
    so = choice.get('standout')
    if so:
        ready = [w['id'] for w in ((rd.get('standout') or {}).get('weapons') or []) if w.get('state') == 'ready']
        keep = ready if so == 'all' else [i for i in so if i in ready] if isinstance(so, list) else []
        dropped = 0 if so == 'all' else len(so) - len(keep) if isinstance(so, list) else 0
        if dropped:
            skipped.append({'part': 'guns', 'label': 'Standout weapons', 'why': 'not_offered', 'count': dropped})
        if keep:
            out['standout'] = keep
    out.update(_gun_switches(rd, choice, bool(out), skipped))
    return out

def _items(dst, choice, skipped):
    if not choice:
        return {}
    import items
    try:
        entries, res = items.classify(dst, choice)
    except money.SaveError as e:
        skipped.append({'part': 'items', 'label': 'Items', 'why': str(e) or 'refused'})
        return {}
    keep = [{'owner': w, 'item': '%08x' % i, **({'gun': '%08x' % g} if g is not None else {})}
            for (w, i, g), r in zip(entries, res) if r == 'add']
    for why, n in sorted(Counter(r for r in res if r not in ('add', 'has')).items()):
        skipped.append({'part': 'items', 'label': 'Items', 'why': why, 'count': n})
    return {'add': keep} if keep else {}

def _consumables(dst, choice, skipped):
    if not choice:
        return {}
    import consumables
    if not isinstance(choice, dict):
        skipped.append({'part': 'consumables', 'label': 'Consumables', 'why': 'bad_request'})
        return {}
    out = {}
    for c in consumables.read(dst)['characters']:
        want = choice.get(c['key'])
        if not want:
            continue
        if c['problem']:
            skipped.append({'part': 'consumables', 'label': 'Consumables (%s)' % c['name'], 'why': c['problem']})
            continue
        if isinstance(want, dict):
            wish = {str(k).lower().replace('0x', ''): v for k, v in want.items()}
            keep = {}
            for x in c['consumables']:
                v = wish.get(x['id'])
                if v == 'max' and x['state'] in ('add', 'raise'):
                    keep[x['id']] = 'max'
                elif isinstance(v, int) and not isinstance(v, bool) and 0 <= v <= x['max'] and v != x['value']:
                    keep[x['id']] = v
            if keep:
                out[c['key']] = keep
            continue
        ids = None if want == 'all' else {str(x).lower().replace('0x', '') for x in want} if isinstance(want, list) else set()
        keep = [x['id'] for x in c['consumables'] if x['state'] in ('add', 'raise') and (ids is None or x['id'] in ids)]
        if keep:
            out[c['key']] = keep
    return out

def _missing_ammo(dst, choice, skipped):
    if not choice:
        return {}
    import ammo as ammo_add
    if not isinstance(choice, dict):
        skipped.append({'part': 'missingAmmo', 'label': 'Missing ammo', 'why': 'bad_request'})
        return {}
    out = {}
    for c in ammo_add.read(dst)['characters']:
        want = choice.get(c['key'])
        if not want:
            continue
        if c['problem']:
            skipped.append({'part': 'missingAmmo', 'label': 'Missing ammo (%s)' % c['name'], 'why': c['problem']})
            continue
        ids = None if want == 'all' else {str(x).lower().replace('0x', '') for x in want} if isinstance(want, list) else set()
        keep = [x['id'] for x in c['missing'] if (ids is None and not x.get('nonLethal')) or (ids is not None and x['id'] in ids)]
        if keep:
            out[c['key']] = keep
    return out

def _outfits(dst, choice, skipped):
    if not choice:
        return {}
    import outfits
    try:
        entries, res = outfits.classify(dst, choice)
    except money.SaveError as e:
        skipped.append({'part': 'outfits', 'label': 'Saved outfits', 'why': str(e) or 'refused'})
        return {}
    out = {}
    for (who, oid), r in zip(entries, res):
        if r == 'add':
            out.setdefault(who, []).append(oid)
    for (who, why), n in sorted(Counter((w, r) for (w, _), r in zip(entries, res) if r not in ('add', 'has')).items()):
        skipped.append({'part': 'outfits', 'label': 'Saved outfits (%s)' % who.capitalize(), 'why': why, 'count': n})
    return out

def _garage(dst, choice, skipped):
    if not choice:
        return {}
    import garage
    if not isinstance(choice, dict):
        skipped.append({'part': 'garage', 'label': 'Garage', 'why': 'bad_request'})
        return {}
    r = garage.read(dst)
    if r['problem']:
        skipped.append({'part': 'garage', 'label': 'Garage', 'why': r['problem']})
        return {}
    have_props = {p['id'] for p in r['properties'] if p['owned']}
    exp_props = {p['id'] for p in r['properties'] if p['experimental']}
    have_models = {c['model'] for c in r['catalogue'] if c['owned']}
    have_editions = {e['model'] for e in r['editionCars'] if e['owned']}
    exp_editions = {e['model'] for e in r['editionCars'] if e['experimental']}
    hexid = lambda x: ('%08x' % x) if isinstance(x, int) else str(x).lower().replace('0x', '')
    give = []
    for x in ((choice.get('properties') or {}).get('give') or []):
        pid = hexid(x)
        if pid not in have_props and pid not in give:
            give.append(pid)
    adds = []
    for a in choice.get('add') or []:
        if not isinstance(a, dict) or 'model' not in a:
            continue
        if 'standout' in a:
            skipped.append({'part': 'garage', 'label': 'Standout vehicles', 'why': 'standout_needs_spot'})
            continue
        a = {k: v for k, v in a.items() if k not in ('spot', 'spotAuto')}
        m = hexid(a['model'])
        if not a.get('slotModel') and not a.get('police') and m in (have_editions if a.get('edition') else have_models):
            continue
        adds.append(a)
    out = {}
    if adds:
        out['add'] = adds
    if give:
        story = [hexid(x) for x in ((choice.get('properties') or {}).get('giveStory') or [])]
        story = [p for p in give if p in story]
        out['properties'] = dict({k: x for k, x in (choice.get('properties') or {}).items() if k not in ('remove', 'recover', 'giveStory')},
                                 give=give, **({'giveStory': story} if story else {}))
    if choice.get('tracker') is True:
        if (r.get('tracker') or {}).get('state') == 'available':
            out['tracker'] = True
        else:
            skipped.append({'part': 'garage', 'label': 'Tracker removal', 'why': 'tracker_' + str((r.get('tracker') or {}).get('state'))})
    if out and any(p in exp_props for p in give):
        out['experimental'] = True
    if choice.get('experimental') is True and any(
            (a.get('edition') and hexid(a['model']) in exp_editions)
            or a.get('mods') or a.get('siren') or a.get('owner') or 'bulletproof' in a for a in adds):
        out['experimental'] = True
    if choice.get('experimental') is True and any(_garage_exp_add(garage, a) for a in adds):
        out['experimental'] = True
    return out

def _garage_exp_add(garage, a):
    if a.get('slotModel') or a.get('armed') or a.get('record') == 'none':
        return True
    try:
        mh = int(str(a['model']).lower().replace('0x', ''), 16)
        var = int(str(a['variant']).lower().replace('0x', ''), 16) if a.get('variant') else None
    except (TypeError, ValueError):
        return False
    if a.get('policeSpec') and mh not in garage.POLICE_SPEC_PS5:
        return True
    if not a.get('edition') and garage.MODELS.get(mh, {}).get('tag') == 'edition':
        return True
    if var is not None and garage.gpv.BY_KEY.get(var, {}).get('experimental'):
        return True
    if not a.get('edition') and not a.get('police') and not a.get('policeSpec') \
            and garage.MODELS.get(mh, {}).get('tag') == 'garage_unseen' and mh not in garage.SPECIAL_VEHICLES:
        return True
    return not a.get('police') and not a.get('edition') and (garage._donor(mh, False) or {}).get('source') == 'gamedata'

def _try(dst, edits, limit=None):
    try:
        out, _ = savedit.apply(dst, edits)
        if limit is not None and savedit.autosave_size(out) > limit:
            return 'autosave_too_big'
        return None
    except money.SaveError as e:
        return str(e) or 'refused'
    except Exception as e:
        return type(e).__name__

def translate(src, dst, edits, limit=None):
    skipped = []
    out = {'money': _money(src, dst, edits.get('money'), skipped),
           'ammo': _ammo(src, dst, edits.get('ammo'), skipped),
           'stats': _stats(src, dst, edits.get('stats'), skipped)}
    if edits.get('world'):
        out['world'] = copy.deepcopy(edits['world'])
    if edits.get('completion'):
        out['completion'] = copy.deepcopy(edits['completion'])
    g = _guns(dst, edits.get('guns'), skipped)
    if g:
        out['guns'] = g
    it = _items(dst, edits.get('items'), skipped)
    if it:
        out['items'] = it
    co = _consumables(dst, edits.get('consumables'), skipped)
    if co:
        out['consumables'] = co
    ma = _missing_ammo(dst, edits.get('missingAmmo'), skipped)
    if ma:
        out['missingAmmo'] = ma
    of = _outfits(dst, edits.get('outfits'), skipped)
    if of:
        out['outfits'] = of
    ga = _garage(dst, edits.get('garage'), skipped)
    if ga:
        out['garage'] = ga
    for c in edits.get('raw') or []:
        skipped.append({'part': 'raw', 'label': _label(c, 'Save data'), 'why': 'raw'})
    skipped += [{'part': k, 'label': k, 'why': 'one_save'} for k, v in edits.items() if v and k not in PARTS and k != 'raw']
    if _try(dst, out, limit) is None:
        return out, skipped
    switches = {k: out['guns'].pop(k) for k in GUN_SWITCHES if k in out.get('guns', {})}
    if switches and not out['guns']:
        del out['guns']
    pieces = [('money', i) for i in range(len(out['money']))] + [('ammo', i) for i in range(len(out['ammo']))]
    pieces += [('stats', None)] if out['stats'] else []
    pieces += [('world', k) for k in (out.get('world') or {})] + [('completion', k) for k in (out.get('completion') or {})]
    pieces += [('guns', None)] if out.get('guns') else []
    pieces += [('items', None)] if out.get('items') else []
    pieces += [('consumables', None)] if out.get('consumables') else []
    pieces += [('missingAmmo', None)] if out.get('missingAmmo') else []
    pieces += [('outfits', None)] if out.get('outfits') else []
    pieces += [('garage', None)] if out.get('garage') else []
    bad = []
    for part, k in pieces:
        if part in ('money', 'ammo'):
            one = {part: [out[part][k]]}
        elif part in ('world', 'completion'):
            one = {part: {k: out[part][k]}}
        else:
            one = {part: out[part]}
        why = _try(dst, one, limit)
        if why:
            bad.append((part, k, why))
    for part, k, why in sorted(bad, key=lambda x: (x[0], -(x[1] if isinstance(x[1], int) else 0))):
        if part in ('money', 'ammo'):
            ch = out[part].pop(k)
            skipped.append({'part': part, 'label': _label(ch, part.capitalize()), 'why': why})
        elif part in ('world', 'completion'):
            out[part].pop(k, None)
            skipped.append({'part': part, 'label': k, 'why': why})
        else:
            out.pop(part, None) if part in ('guns', 'items', 'consumables', 'missingAmmo', 'outfits', 'garage') else out.__setitem__(part, [])
            skipped.append({'part': part, 'label': part, 'why': why})
    for part in ('world', 'completion'):
        if part in out and not out[part]:
            out.pop(part)
    if _try(dst, out, limit) is not None:
        raise money.SaveError('copy_failed')
    for k, v in switches.items():
        if k == 'named' and not any(x in out.get('guns', {}) for x in ('variants', 'discover')):
            continue
        more = {**out, 'guns': {**out.get('guns', {}), k: v}}
        why = _try(dst, more, limit)
        if why is None:
            out = more
        else:
            skipped.append({'part': 'guns', 'label': GUN_SWITCHES[k], 'why': why})
    return out, skipped

def count(edits):
    n = len(edits.get('money') or []) + len(edits.get('ammo') or []) + len(edits.get('stats') or [])
    for k, v in (edits.get('world') or {}).items():
        n += sum(len(c or {}) for c in v.values()) if k in ('levels', 'growth') and isinstance(v, dict) else \
            len(v or {}) if k in ('lucia', 'jason', 'needs') and isinstance(v, dict) else 1
    n += len(edits.get('completion') or {})
    g = edits.get('guns') or {}
    n += sum(len(g.get(w) or []) for w in ('lucia', 'jason') if isinstance(g.get(w), list))
    for sub in ('experimental', 'copy', 'legendary'):
        n += sum(len(v) for v in (g.get(sub) or {}).values() if isinstance(v, list))
    n += len(g.get('standout')) if isinstance(g.get('standout'), list) else 0
    n += sum(bool(g.get(k)) for k in ('variants', 'mods', 'discover'))
    n += len((edits.get('items') or {}).get('add') or [])
    n += sum(len(v) for v in (edits.get('consumables') or {}).values() if isinstance(v, (list, dict)))
    n += sum(len(v) for v in (edits.get('missingAmmo') or {}).values() if isinstance(v, list))
    n += sum(len(v) if isinstance(v, list) else
             (len(v.get('add')) if isinstance(v.get('add'), list) else 0) + len(v.get('clear') or [])
             for v in (edits.get('outfits') or {}).values() if isinstance(v, (list, dict)))
    ga = edits.get('garage') or {}
    n += len(ga.get('add') or []) + len((ga.get('properties') or {}).get('give') or []) + len(ga.get('plates') or []) + (ga.get('tracker') is True)
    n += sum(len(u.get('add') or []) for u in (ga.get('upgrades') or []) if isinstance(u, dict))
    n += sum(len(m.get('set') or {}) for m in (ga.get('mods') or []) if isinstance(m, dict))
    n += len(ga.get('sirens') or []) + len(ga.get('owners') or []) + len(ga.get('moves') or []) + len(ga.get('specs') or []) + len(ga.get('drives') or [])
    return n
