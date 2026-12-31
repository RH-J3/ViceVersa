# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import hashlib
import json
import os
import threading
import time
from pathlib import Path

import extras_cars as xc
import featurelib as fl
import garage as g
import standout
import vehicleshare as vs

FILE = 'car-shelf.json'
MAX_CARS = 1000
MAX_BYTES = 32 << 20
ONE_OFF = ('standout', 'game', 'called', 'mission')
_LOCK = threading.Lock()

def car_id(car):
    rows = sorted(r for r in car['rows'] if int(r[1], 16) != g.S_TRUNK & 0xffffffff)
    return hashlib.sha256(json.dumps(dict(car, rows=rows), sort_keys=True, separators=(',', ':')).encode()).hexdigest()[:24]

def one_off(car):
    k = (int(car['model'], 16), int(car['preset'], 16))
    return standout.recipe(*k) is not None and standout.kind(*k) in ONE_OFF

class Shelf:
    def __init__(self, folder):
        self.path = Path(folder) / FILE

    def _load(self):
        try:
            if self.path.stat().st_size > MAX_BYTES:
                raise fl.FeatureError('shelf_unreadable')
            doc = json.loads(self.path.read_text('utf-8'))
        except FileNotFoundError:
            return []
        except (OSError, ValueError, RecursionError) as e:
            raise fl.FeatureError('shelf_unreadable') from e
        rows = doc.get('cars') if isinstance(doc, dict) and doc.get('v') == 1 else None
        if not isinstance(rows, list):
            raise fl.FeatureError('shelf_unreadable')
        out = []
        for r in rows:
            try:
                car = vs.check_car(r['car'])
                out.append({'id': car_id(car), 'car': car, 'plate': str(r['plate'])[:16], 'appName': str(r['appName'])[:80],
                            'at': int(r['at'])})
            except (fl.FeatureError, KeyError, TypeError, ValueError) as e:
                raise fl.FeatureError('shelf_unreadable') from e
        return out

    def _write(self, rows):
        text = json.dumps({'v': 1, 'cars': [{k: r[k] for k in ('car', 'plate', 'appName', 'at')} for r in rows]},
                          ensure_ascii=False, separators=(',', ':'))
        if len(rows) > MAX_CARS or len(text.encode('utf-8')) > MAX_BYTES:
            raise fl.FeatureError('shelf_full')
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_name(FILE + '.tmp')
            with open(tmp, 'w', encoding='utf-8') as f:
                f.write(text)
                f.flush()
                os.fsync(f.fileno())
            os.replace(tmp, self.path)
        except OSError as e:
            raise fl.FeatureError('shelf_write') from e

    def all(self):
        with _LOCK:
            return self._load()

    def keep(self, cars, now=None):
        with _LOCK:
            rows = self._load()
            have, ids = {r['id'] for r in rows}, []
            at = int(time.time() if now is None else now)
            for c in cars:
                car = vs.check_car(c['car'])
                i = car_id(car)
                ids.append(i)
                if i not in have:
                    have.add(i)
                    rows.append({'id': i, 'car': car, 'plate': c['plate'], 'appName': c['appName'], 'at': at})
            self._write(rows)
        return ids

    def drop(self, ident):
        with _LOCK:
            rows = self._load()
            left = [r for r in rows if r['id'] != ident]
            if len(left) == len(rows):
                raise fl.FeatureError('stale_item')
            self._write(left)

def view(b, shelf):
    cur = g.read(b)
    if cur.get('problem'):
        raise fl.FeatureError('garage_layout')
    places = {s['id']: s['label'] for s in cur.get('spots') or []}
    parked, here = [], set()
    for v in cur.get('vehicles') or []:
        if v.get('where') != 'garage' or not v.get('key') or not v.get('spotId'):
            continue
        e, why = xc.export(b, v['key'])
        row = {'key': v['key'], 'guid': v['guid'], 'spot': v['spotId'], 'place': places.get(v['spotId'], ''), 'model': v['model'], 'label': v['label'],
               'plate': (v.get('plate') or '').strip(), 'appName': v.get('appName') or '', 'why': why,
               'bags': len((v.get('trunk') or {}).get('slots') or ()),
               'drive': xc.drive_lost(v, e and e['car']),
               'owner': v.get('owner') or ''}
        if e:
            row['id'], row['one'] = car_id(e['car']), one_off(e['car'])
            here.add(row['id'])
        parked.append(row)
    cars = [{'id': r['id'], 'car': r['car'], 'model': r['car']['model'], 'label': g.model_label(int(r['car']['model'], 16)),
             'plate': r['plate'], 'appName': r['appName'], 'at': r['at'], 'one': one_off(r['car']), 'here': r['id'] in here}
            for r in shelf.all()]
    on = {c['id'] for c in cars}
    for p in parked:
        p['kept'] = p.get('id') in on
    cars.sort(key=lambda c: (c['here'], c['label'], -c['at']))
    return {'cars': cars, 'parked': parked, 'vehicles': len(cur.get('vehicles') or []), **xc.room(cur),
            'experimental': True, 'tested': False}

def keep(b, keys, shelf):
    if not isinstance(keys, list) or not 1 <= len(keys) <= g.MAX_VEHICLES or not all(isinstance(k, str) for k in keys):
        raise fl.FeatureError('bad_request')
    got = [vs.export(b, k) for k in keys]
    return shelf.keep([{'car': e['car'], 'plate': (e['plate'] or '').strip(), 'appName': e['appName'] or ''} for e in got])

def answer(b, body, folder):
    shelf, do = Shelf(folder), body.get('do')
    try:
        if do == 'keep':
            keep(b, body.get('keys'), shelf)
        elif do == 'drop':
            shelf.drop(body.get('id'))
        elif do != 'view':
            raise fl.FeatureError('bad_request')
        return view(b, shelf)
    except fl.FeatureError as e:
        return {'refused': str(e)}
