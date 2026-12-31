# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import array
import base64
import json
import re
import sys
import threading
import time
import zlib
from collections.abc import Mapping

import extras_drawindex as IX

KEEP = 60
CATEGORY = re.compile(rb'"\$0xb53667be":\{"\$data":"0x([0-9a-f]{8})"\}').findall

def stamp(z):
    return '%d:%s' % (len(z), z[-24:])

def ints(text, code):
    a = array.array(code)
    a.frombytes(zlib.decompress(base64.b85decode(text)))
    if sys.byteorder == 'big':
        a.byteswap()
    return a

class _Data:

    def __init__(self):
        keys = zlib.decompress(base64.b85decode(IX.KEYS)).hex()
        self.keys = [keys[i:i + 8] for i in range(0, len(keys), 8)]
        self.at = {k: i for i, k in enumerate(self.keys)}
        self.cat, self.state = ints(IX.CATEGORY_OF, 'H'), ints(IX.STATES_OF, 'H')
        self.states = [s.split() for s in IX.STATES]
        self.lengths = self.starts = self.raw = self.timer = None
        self.last = 0.0
        self.lock = threading.Lock()

    def _open(self):
        import charlookscachex as X
        if stamp(X._Z) != IX.STAMP:
            self.raw = {k: v.encode() for k, v in X.entries().items()}
            return
        raw = zlib.decompress(base64.b64decode(X._Z))
        if self.starts is None:
            n, starts = 1, []
            for size in ints(IX.LENGTHS, 'I'):
                starts.append(n + 11)
                n += 12 + size
            self.starts = starts + [n + 11]
        self.raw = raw

    def _drop(self):
        with self.lock:
            left = self.last + KEEP - time.monotonic()
            if left > 0:
                self._later(left)
            else:
                self.raw = self.timer = None

    def _later(self, seconds):
        self.timer = threading.Timer(seconds, self._drop)
        self.timer.daemon = True
        self.timer.start()

    def value(self, kit):
        i = self.at[kit]
        with self.lock:
            if self.raw is None:
                self._open()
            raw, self.last = self.raw, time.monotonic()
            if self.timer is None:
                self._later(KEEP)
        if type(raw) is dict:
            return raw[kit]
        return json.loads(raw[self.starts[i]:self.starts[i + 1] - 12]).encode()

DATA = _Data()

class Lazy(Mapping):

    def __init__(self, own, more=None):
        self.own = own
        self.more = DATA.at if more is None else dict.fromkeys(k for k in more if k in DATA.at or k in own)
        self.rest = [k for k in own if k not in self.more]

    def __contains__(self, k):
        return k in self.own or k in self.more

    def __getitem__(self, k):
        v = self.own.get(k)
        if v is None:
            if k not in self.more:
                raise KeyError(k)
            v = DATA.value(k)
        return v

    def get(self, k, default=None):
        v = self.own.get(k)
        return v if v is not None else DATA.value(k) if k in self.more else default

    def __iter__(self):
        yield from self.more
        yield from self.rest

    def __len__(self):
        return len(self.more) + len(self.rest)

    def category(self, k):
        v = self.own.get(k)
        if v is not None:
            got = CATEGORY(v)
            return got[0].decode() if got else None
        return IX.CATEGORIES[DATA.cat[DATA.at[k]]] if k in self.more else None

    def nail_model(self, k):
        m = None if k in self.own or k not in self.more else getattr(IX, 'NAILS', {}).get(k)
        return None if m is None else '0x' + m

    def states(self, k):
        return None if k in self.own or k not in self.more else DATA.states[DATA.state[DATA.at[k]]]

    def every_state(self):
        return {s for ss in DATA.states for s in ss}

def tattoos():
    return {k: (tuple(d), tuple(n)) for k, d, n in json.loads(zlib.decompress(base64.b85decode(IX.TATTOOS)))}
