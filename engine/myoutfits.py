# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json
import os
import secrets
import threading
import time
from pathlib import Path

import featurelib as fl
import outfitshare

FORMAT, VERSION = 'save-garage-my-outfits', 1
MAX = 300
NAME = 'my-outfits.json'
LOCK = threading.Lock()

def _err(code, detail=None):
    e = fl.FeatureError(code)
    if detail:
        e.detail = detail
    return e

def _same(a, b):
    return a['character'] == b['character'] and sorted(map(tuple, a['kits'])) == sorted(map(tuple, b['kits']))

def _name(v):
    v = ' '.join(str(v if isinstance(v, str) else '').split())
    return outfitshare.CTRL.sub('', v)[:outfitshare.MAX_NAME].strip()

def clean(o):
    if not isinstance(o, dict):
        raise _err('share_bad_file')
    x = outfitshare._outfit({k: v for k, v in o.items() if k in outfitshare.OUTFIT_KEYS}, 0)
    if not x['kits']:
        raise _err('my_outfit_empty')
    x['name'] = _name(x.get('name')) or 'Outfit'
    return x

class Store:
    def __init__(self, folder):
        self.path = Path(folder) / NAME

    def _read(self):
        try:
            text = self.path.read_bytes()
        except FileNotFoundError:
            return []
        try:
            obj = json.loads(text.decode('utf-8-sig'))
            if not isinstance(obj, dict) or obj.get('format') != FORMAT or not isinstance(obj.get('outfits'), list):
                raise ValueError('not my outfits')
        except (ValueError, RecursionError):
            for n in range(1, 1000):
                aside = self.path.with_name('my-outfits.unreadable-%d.json' % n)
                if not aside.exists():
                    os.replace(self.path, aside)
                    break
            return []
        if obj.get('version') != VERSION:
            raise _err('my_outfits_newer')
        return obj['outfits']

    def _write(self, raw):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_name(NAME + '.tmp')
        tmp.write_text(json.dumps({'format': FORMAT, 'version': VERSION, 'outfits': raw}, ensure_ascii=False, separators=(',', ':')), 'utf-8')
        os.replace(tmp, self.path)

    @staticmethod
    def _good(raw):
        out = []
        for r in raw:
            try:
                x = clean(r)
                if not isinstance(r['id'], str) or not r['id']:
                    continue
                out.append({**x, 'id': r['id'], 'at': int(r.get('at') or 0)})
            except (fl.FeatureError, KeyError, ValueError, TypeError):
                continue
        return out

    def list(self):
        with LOCK:
            return self._good(self._read())

    def add(self, outfits, now=None):
        if not isinstance(outfits, list) or not 0 < len(outfits) <= outfitshare.MAX_OUTFITS:
            raise _err('bad_request')
        new = [clean(o) for o in outfits]
        with LOCK:
            raw = self._read()
            have, ids, again, put = self._good(raw), [], 0, []
            for x in new:
                old = next((h for h in have if _same(h, x)), None)
                if old:
                    ids.append(old['id'])
                    again += 1
                    continue
                x = {**x, 'id': secrets.token_hex(6), 'at': int(now if now is not None else time.time())}
                have.append(x)
                put.append(x)
                ids.append(x['id'])
            if len(raw) + len(put) > MAX:
                raise _err('my_outfits_full')
            if put:
                self._write(put + raw)
        return ids, again

    def rename(self, uid, name):
        name = _name(name)
        if not name:
            raise _err('my_outfit_name')
        with LOCK:
            raw = self._read()
            hit = [r for r in raw if isinstance(r, dict) and r.get('id') == uid]
            if not hit:
                raise _err('my_outfit_gone')
            hit[0]['name'] = name
            self._write(raw)

    def delete(self, uid):
        with LOCK:
            raw = self._read()
            at = next((i for i, r in enumerate(raw) if isinstance(r, dict) and r.get('id') == uid), None)
            if at is None:
                raise _err('my_outfit_gone')
            gone = raw.pop(at)
            self._write(raw)
        return gone, at

def act(store, body):
    if not isinstance(body, dict):
        raise _err('bad_request')
    op, out = body.get('op'), {}
    if op == 'add':
        out['ids'], out['again'] = store.add(body.get('outfits'))
    elif op == 'rename':
        store.rename(body.get('id'), body.get('name'))
    elif op == 'delete':
        store.delete(body.get('id'))
    else:
        raise _err('bad_request')
    return {**out, 'outfits': store.list(), 'max': MAX}
