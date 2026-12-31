# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import extras_cars as xc
import featurelib as fl
import garage as g

def _rows(car):
    return [r for r in car['rows'] if int(r[1], 16) != g.S_TRUNK & 0xffffffff]

def _same(a, b):
    keys = ('model', 'preset', 'name', 'plate', 'words', 'spec')
    return all(a.get(k) == b.get(k) for k in keys) and _rows(a) == _rows(b)

def _diff(old, now):
    ow, nw = old['words'], now['words']
    so, sn = set(ow), set(nw)
    d = {'partsBack': [w for w in ow if w not in sn], 'partsOff': [w for w in nw if w not in so],
         'rows': sum(1 for r in _rows(old) if r not in _rows(now)) + sum(1 for r in _rows(now) if r not in _rows(old))}
    if old['plate'] != now['plate']:
        d['plate'] = {'then': old['plate'].rstrip('\x00'), 'now': now['plate'].rstrip('\x00')}
    if old['preset'] != now['preset']:
        d['preset'] = True
    if old['name'] != now['name']:
        d['name'] = True
    if old.get('spec') != now.get('spec'):
        d['spec'] = True
    if not d['partsBack'] and not d['partsOff'] and ow != nw:
        d['order'] = True
    return d

def compare(old_b, cur_b):
    old, cur = g.read(old_b), g.read(cur_b)
    if old.get('problem') or cur.get('problem'):
        raise fl.FeatureError('garage_layout')
    now = [v for v in cur.get('vehicles') or [] if v.get('key')]
    by_key = {v['key']: v for v in now}
    by_plate = {}
    for v in now:
        if v.get('plate'):
            by_plate.setdefault((v['model'], v['plate']), []).append(v)
    out, used = [], set()
    for v in old.get('vehicles') or []:
        row = {'key': v.get('key'), 'model': v['model'], 'label': v.get('standoutName') or v.get('label') or v['model'],
               'plate': v.get('plate'), 'appName': v.get('appName'), 'where': v.get('where'), 'spotThen': v.get('spotId')}
        if not v.get('key'):
            out.append(dict(row, status='cant', why='no_record'))
            continue
        e, why = xc.export(old_b, v['key'])
        if e is None:
            out.append(dict(row, status='cant', why=why))
            continue
        row['car'] = e['car']
        match = by_key.get(v['key'])
        if match is None and v.get('plate'):
            twins = [x for x in by_plate.get((v['model'], v['plate']), ()) if x['key'] not in used]
            match = twins[0] if len(twins) == 1 else None
        if match is None or match['key'] in used:
            out.append(dict(row, status='gone'))
            continue
        used.add(match['key'])
        row['keyNow'], row['spotNow'], row['whereNow'] = match['key'], match.get('spotId'), match.get('where')
        row['guidNow'] = match.get('guid')
        e2, why2 = xc.export(cur_b, match['key']) if match.get('where') == 'garage' else (None, 'share_not_parked')
        if e2 is None:
            out.append(dict(row, status='elsewhere', why=why2))
            continue
        drive = xc.drive_set(v) != xc.drive_set(match)
        if drive and xc.drive_lost(v, e['car']):
            row['drive'], drive = True, False
        if _same(e['car'], e2['car']) and not drive:
            out.append(dict(row, status='same'))
            continue
        out.append(dict(row, status='changed', diff=dict(_diff(e['car'], e2['car']), **({'drive': True} if drive else {})), target={'replace': match['spotId']}))
    order = {'changed': 0, 'gone': 1, 'elsewhere': 2, 'same': 3, 'cant': 4}
    out.sort(key=lambda r: (order[r['status']], r['label']))
    counts = {k: sum(1 for r in out if r['status'] == k) for k in order}
    return {'cars': out, 'counts': counts, **xc.room(cur), 'experimental': True, 'tested': False}
