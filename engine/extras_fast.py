# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import ctypes
import json
import os
import re
import sys
import threading
from collections import OrderedDict

import featurelib as fl
import jsonedit as je
import xboxsave as xs

PY_SKIP, PY_CHILDREN, PY_FIND = je.skip, je._children, je.find
PY_VALUE_END, PY_MEMBERS, PY_ELEMENTS = fl.value_end, fl.members, fl.elements
PY_SHA = xs._sha256_blocks
KEPT_BYTES, KEPT_TEXTS = 24 << 20, 48
SMALL = 512

def _no(_):
    raise ValueError('constant')

_scan = json.JSONDecoder(parse_constant=_no).scan_once
_MISS = (StopIteration, ValueError, RecursionError)
_WS = je._WS.match
_KEY = re.compile(rb'[ \t\r\n]*"((?:[^"\\]|\\.)*)"[ \t\r\n]*:[ \t\r\n]*').match
_PLAIN = re.compile(rb'(?:"(?:[^"\\]|\\.)*"|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?|true|false|null)').match
_NEXT = re.compile(rb'[ \t\r\n]*([,\]}])[ \t\r\n]*').match
_FL_KEY = re.compile(rb'"([^"\\]*)":').match
_FL_STOP = re.compile(rb'[,\]}]').search

class Text:
    __slots__ = ('raw', '_chars', 'end', 'kids', 'index', 'items')

    def __init__(self, raw):
        self.raw, self._chars, self.end = raw, None, None
        self.kids, self.index, self.items = {}, {}, {}

    @property
    def chars(self):
        c = self._chars
        if c is None:
            c = self._chars = self.raw.decode('latin-1')
        return c

_KEPT, _LOCK, _SIZE = OrderedDict(), threading.Lock(), [0]

def text(raw):
    if len(raw) < SMALL:
        return Text(raw)
    with _LOCK:
        t = _KEPT.get(raw)
        if t is not None:
            _KEPT.move_to_end(raw)
            return t
        t = _KEPT[raw] = Text(raw)
        _SIZE[0] += len(raw)
        while len(_KEPT) > 1 and (_SIZE[0] > KEPT_BYTES or len(_KEPT) > KEPT_TEXTS):
            _SIZE[0] -= len(_KEPT.popitem(last=False)[0])
        return t

def forget():
    with _LOCK:
        _KEPT.clear()
        _SIZE[0] = 0

def skip(txt, i):
    if type(txt) is bytes:
        j = _WS(txt, i).end()
        if txt[j:j + 1] in (b'{', b'['):
            t = text(txt)
            try:
                return _scan(t.chars, j)[1]
            except _MISS:
                pass
    return PY_SKIP(txt, i)

def _spans(t, i):
    raw, chars, out = t.raw, None, []
    i = _WS(raw, i).end()
    c = raw[i:i + 1]
    if c == b'{':
        keyed, close = True, b'}'
    elif c == b'[':
        keyed, close = False, b']'
    else:
        return None
    i = _WS(raw, i + 1).end()
    if raw[i:i + 1] == close:
        return out
    n = 0
    try:
        while True:
            if keyed:
                m = _KEY(raw, i)
                if m is None:
                    return None
                key, i = m[1].decode('utf-8'), m.end()
            else:
                key = n
            m = _PLAIN(raw, i)
            if m is not None:
                e = m.end()
            else:
                if chars is None:
                    chars = t.chars
                if chars[i:i + 1] not in ('{', '['):
                    return None
                e = _scan(chars, i)[1]
            out.append((key, i, e))
            n += 1
            m = _NEXT(raw, e)
            if m is None:
                return None
            if m[1] != b',':
                return out if m[1] == close else None
            i = m.end()
    except _MISS:
        return None

WALK = [_spans]

def _kids(t, i):
    k = t.kids.get(i)
    if k is None:
        k = WALK[0](t, i)
        if k is not None:
            t.kids[i] = k
    return k

def _children(txt, i):
    if type(txt) is bytes:
        k = _kids(text(txt), i)
        if k is not None:
            return iter(k)
    return PY_CHILDREN(txt, i)

def find(txt, path):
    if type(txt) is not bytes:
        return PY_FIND(txt, path)
    t = text(txt)
    if t.end is None:
        t.end = je.skip(txt, 0)
    start, end = _WS(txt, 0).end(), t.end
    for step in path:
        index = t.index.get(start)
        if index is None:
            kids = _kids(t, start)
            if kids is None:
                return PY_FIND(txt, path)
            index = {}
            for k, s, e in kids:
                index.setdefault(k, (s, e))
            t.index[start] = index
        try:
            start, end = index[step]
        except KeyError:
            raise je.PathError('missing:%s' % (step,)) from None
        except TypeError:
            return PY_FIND(txt, path)
    return start, end

def value_end(t, i):
    if type(t) is bytes and 0 <= i < len(t) and t[i] in b'{[':
        try:
            return _scan(text(t).chars, i)[1]
        except _MISS:
            pass
    return PY_VALUE_END(t, i)

def _fl_spans(t, i):
    raw, chars, out = t.raw, None, []
    keyed = raw[i] == 0x7b
    close = 0x7d if keyed else 0x5d
    i += 1
    try:
        if raw[i] == close:
            return out
        while True:
            if keyed:
                m = _FL_KEY(raw, i)
                if m is None:
                    return None
                i = m.end()
            c = raw[i]
            if c == 0x7b or c == 0x5b:
                if chars is None:
                    chars = t.chars
                e = _scan(chars, i)[1]
            elif c == 0x22:
                e = fl._string_end(raw, i)
            else:
                e = _FL_STOP(raw, i).start()
                if e == i:
                    return None
            out.append((m[1].decode(), i, e) if keyed else (i, e))
            c = raw[e]
            if c == 0x2c:
                i = e + 1
            else:
                return out if c == close else None
    except (IndexError, AttributeError, *_MISS):
        return None

FL_WALK = [_fl_spans]

def _items(t, i):
    k = t.items.get(i)
    if k is None:
        k = FL_WALK[0](t, i)
        if k is not None:
            k = t.items[i] = tuple(k)
    return k

def members(t, i):
    if type(t) is bytes and 0 <= i < len(t) and t[i] == 0x7b:
        k = _items(text(t), i)
        if k is not None:
            return list(k)
    return PY_MEMBERS(t, i)

def elements(t, i):
    if type(t) is bytes and 0 <= i < len(t) and t[i] == 0x5b:
        k = _items(text(t), i)
        if k is not None:
            return list(k)
    return PY_ELEMENTS(t, i)

class _Ctx(ctypes.Structure):
    _fields_ = [('h', ctypes.c_uint32 * 8), ('Nl', ctypes.c_uint32), ('Nh', ctypes.c_uint32), ('data', ctypes.c_uint32 * 16),
                ('num', ctypes.c_uint), ('md_len', ctypes.c_uint), ('room', ctypes.c_uint32 * 32)]

def _openssl():
    try:
        import _hashlib
    except ImportError:
        return None
    if sys.platform == 'win32':
        names = ['libcrypto-3-x64.dll', 'libcrypto-3.dll', 'libcrypto-3-arm64.dll', 'libcrypto-1_1.dll']
    elif sys.platform == 'darwin':
        names = [getattr(_hashlib, '__file__', None)]
    else:
        names = [getattr(_hashlib, '__file__', None), 'libcrypto.so.3', 'libcrypto.so.1.1']
    for n in names:
        if not n:
            continue
        try:
            lib = ctypes.CDLL(n)
            init, update = lib.SHA256_Init, lib.SHA256_Update
        except (OSError, AttributeError):
            continue
        init.argtypes, init.restype = [ctypes.POINTER(_Ctx)], ctypes.c_int
        update.argtypes, update.restype = [ctypes.POINTER(_Ctx), ctypes.c_char_p, ctypes.c_size_t], ctypes.c_int

        def blocks(state, data, init=init, update=update):
            c = _Ctx()
            if len(data) % 64 or init(c) != 1:
                return PY_SHA(state, data)
            c.h[:] = state
            if update(c, bytes(data), len(data)) != 1 or c.num:
                return PY_SHA(state, data)
            return tuple(c.h)
        try:
            state, data = tuple(range(1, 9)), bytes(range(128))
            if blocks(state, data) == PY_SHA(state, data):
                return blocks
        except Exception:
            pass
    return None

def install():
    if os.environ.get('VV_FAST') == '0':
        return False
    je.skip, je._children, je.find = skip, _children, find
    fl.value_end, fl.members, fl.elements = value_end, members, elements
    sha = _openssl()
    if sha:
        xs._sha256_blocks = sha
    return True

def uninstall():
    je.skip, je._children, je.find = PY_SKIP, PY_CHILDREN, PY_FIND
    fl.value_end, fl.members, fl.elements = PY_VALUE_END, PY_MEMBERS, PY_ELEMENTS
    xs._sha256_blocks = PY_SHA
    forget()
