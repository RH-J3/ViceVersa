# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import functools
import hashlib
import marshal
import os
import sys
import threading
from collections import OrderedDict

import featurelib as fl
import money
import savedit

PY_PAYLOAD, PY_STATS, PY_INVENTORY, PY_STUNTS = fl.payload, savedit.stat_rows, money._inventory, savedit._stunt_index
KEPT_BYTES = 24 << 20

class Kept:

    def __init__(self, limit=KEPT_BYTES):
        self.limit, self.size, self.got, self.lock = limit, 0, OrderedDict(), threading.Lock()

    def get(self, key):
        with self.lock:
            e = self.got.get(key)
            if e is None:
                return None
            self.got.move_to_end(key)
            return e[0]

    def put(self, key, value, size):
        with self.lock:
            if key in self.got or size > self.limit:
                return
            self.got[key] = (value, size)
            self.size += size
            while self.size > self.limit:
                self.size -= self.got.popitem(last=False)[1][1]

    def clear(self):
        with self.lock:
            self.got.clear()
            self.size = 0

KEPT = Kept()

def payload(sec_txt, sec_hash):
    if type(sec_txt) is not bytes:
        return PY_PAYLOAD(sec_txt, sec_hash)
    k = ('payload', sec_txt, fl.key(sec_hash))
    got = KEPT.get(k)
    if got is not None:
        return marshal.loads(got)
    out = PY_PAYLOAD(sec_txt, sec_hash)
    got = marshal.dumps(out)
    KEPT.put(k, got, len(sec_txt) + len(got))
    return out

def stat_rows(sec_txt):
    if type(sec_txt) is not bytes:
        return PY_STATS(sec_txt)
    k = ('stats', sec_txt)
    got = KEPT.get(k)
    if got is not None:
        return marshal.loads(got)
    out = PY_STATS(sec_txt)
    got = marshal.dumps(out)
    KEPT.put(k, got, len(sec_txt) + len(got))
    return out

def _copied(v):
    return {k: x.copy() if type(x) in (list, set) else x for k, x in v.items()}

def _inventory(sec_txt, nth):
    if type(sec_txt) is not bytes or type(nth) is not int:
        return PY_INVENTORY(sec_txt, nth)
    k = ('inventory', sec_txt, nth)
    got = KEPT.get(k)
    if got is None:
        got = PY_INVENTORY(sec_txt, nth)
        KEPT.put(k, got, 2 * len(sec_txt))
    return _copied(got)

def _stunt_index(sec_txt):
    if type(sec_txt) is not bytes:
        return PY_STUNTS(sec_txt)
    k = ('stunts', sec_txt)
    ref = KEPT.get(k)
    if ref is None:
        ref = PY_STUNTS(sec_txt)
        KEPT.put(k, ref, 4 * len(sec_txt))

    def row(base, qual):
        r = ref(base, qual)
        return None if r is None else dict(r)
    return row

def packed(name):
    def wrap(fn):
        @functools.wraps(fn)
        def run(b, *a, **kw):
            if not _JOAAT or a or kw or type(b) is not bytes:
                return fn(b, *a, **kw)
            k = (name, hashlib.sha256(b).digest())
            got = KEPT.get(k)
            if got is not None:
                return marshal.loads(got)
            out = fn(b)
            try:
                got = marshal.dumps(out)
            except ValueError:
                return out
            KEPT.put(k, got, len(got))
            return out
        return run
    return wrap

def rename(name, old, new):
    for m in list(sys.modules.values()):
        d = getattr(m, '__dict__', None)
        if d is None:
            continue
        for n in (name, 'J') if name == 'joaat' else (name,):
            if d.get(n) is old:
                setattr(m, n, new)

_PAIRS = (('payload', PY_PAYLOAD, payload), ('stat_rows', PY_STATS, stat_rows), ('_inventory', PY_INVENTORY, _inventory),
          ('_stunt_index', PY_STUNTS, _stunt_index))
_JOAAT = []

def install():
    if os.environ.get('VV_FAST') == '0' or _JOAAT:
        return False
    for name, old, new in _PAIRS:
        rename(name, old, new)
    old = money.joaat
    new = functools.lru_cache(maxsize=1 << 16)(old)
    _JOAAT[:] = [old, new]
    rename('joaat', old, new)
    return True

def uninstall():
    for name, old, new in _PAIRS:
        rename(name, new, old)
    if _JOAAT:
        rename('joaat', _JOAAT[1], _JOAAT[0])
        _JOAAT.clear()
    KEPT.clear()
