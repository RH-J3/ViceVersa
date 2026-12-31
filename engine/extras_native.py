# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import ctypes
import os
import sys
import threading
from pathlib import Path

import extras_fast as fast
import featurelib as fl
import jsonedit as je
import money
import xboxsave as xs

NAMES = {'win32': 'vvcore.dll', 'darwin': 'libvvcore.dylib'}
LIB = None
PY_SKIP, PY_CHILDREN = je.skip, je._children
PY_SHA, PY_UNLZ4, PY_LZ4 = xs._sha256_blocks, xs.lz4_decompress, xs.lz4_compress
PY_VALUE_END, PY_MEMBERS, PY_ELEMENTS = fl.value_end, fl.members, fl.elements
PY_JOAAT = money.joaat
_CAP = 1024
_TLS = threading.local()

def _open(f):
    try:
        lib = ctypes.CDLL(str(f))
    except OSError:
        return None
    lib.vv_skip.argtypes = [ctypes.c_char_p, ctypes.c_size_t, ctypes.c_size_t]
    lib.vv_skip.restype = ctypes.c_int64
    lib.vv_children.argtypes = [ctypes.c_char_p, ctypes.c_size_t, ctypes.c_size_t,
                                ctypes.POINTER(ctypes.c_int64), ctypes.c_size_t]
    lib.vv_children.restype = ctypes.c_int64
    lib.container = hasattr(lib, 'vv_lz4_compress')
    if lib.container:
        lib.vv_sha256_blocks.argtypes = [ctypes.POINTER(ctypes.c_uint32), ctypes.c_char_p, ctypes.c_size_t]
        for f in (lib.vv_lz4_decompress, lib.vv_lz4_compress):
            f.argtypes = [ctypes.c_char_p, ctypes.c_size_t, ctypes.c_char_p, ctypes.c_size_t]
        for f in (lib.vv_sha256_blocks, lib.vv_lz4_decompress, lib.vv_lz4_compress):
            f.restype = ctypes.c_int64
    lib.features = hasattr(lib, 'vv_value_end')
    if lib.features:
        lib.vv_value_end.argtypes = [ctypes.c_char_p, ctypes.c_size_t, ctypes.c_size_t]
        lib.vv_value_end.restype = ctypes.c_int64
    lib.names = hasattr(lib, 'vv_joaat')
    if lib.names:
        lib.vv_fl_items.argtypes = lib.vv_children.argtypes
        lib.vv_fl_items.restype = ctypes.c_int64
        lib.vv_joaat.argtypes = [ctypes.c_char_p, ctypes.c_size_t]
        lib.vv_joaat.restype = ctypes.c_uint32
    lib.guess = hasattr(lib, 'vv_guess')
    if lib.guess:
        lib.vv_guess.argtypes = [ctypes.c_char_p, ctypes.c_size_t, ctypes.c_size_t, ctypes.POINTER(ctypes.c_uint32),
                                 ctypes.c_size_t, ctypes.POINTER(ctypes.c_int32)]
        lib.vv_guess.restype = ctypes.c_int64
    return lib

def _load():
    if os.environ.get('VV_NATIVE') == '0':
        return None
    here = Path(__file__).resolve().parent
    folders = [here / 'native', here]
    if getattr(sys, '_MEIPASS', None):
        folders[:0] = [Path(sys._MEIPASS) / 'native', Path(sys._MEIPASS)]
    if getattr(sys, 'vv_base', None):
        folders += [Path(sys.vv_base) / 'engine' / 'native', Path(sys.vv_base) / 'native']
    for folder in folders:
        f = folder / NAMES.get(sys.platform, 'libvvcore.so')
        if f.is_file():
            return _open(f)
    return None

def skip(txt, i):
    if type(txt) is bytes:
        e = LIB.vv_skip(txt, len(txt), i)
        if e >= 0:
            return e
    return PY_SKIP(txt, i)

def _spans(fn, txt, i):
    buf = getattr(_TLS, 'buf', None)
    while True:
        if buf is None:
            buf = _TLS.buf = (ctypes.c_int64 * (4 * _TLS.__dict__.setdefault('cap', _CAP)))()
        n = fn(txt, len(txt), i, buf, len(buf) // 4)
        if n != -3:
            return buf[:4 * n] if n >= 0 else None
        _TLS.cap = len(buf) // 4 * 8
        buf = None

def _children(txt, i):
    if type(txt) is bytes:
        s = _spans(LIB.vv_children, txt, i)
        if s is not None:
            try:
                return iter([(txt[s[q]:s[q + 1]].decode('utf-8') if s[q] >= 0 else q // 4, s[q + 2], s[q + 3])
                             for q in range(0, len(s), 4)])
            except UnicodeDecodeError:
                pass
    return PY_CHILDREN(txt, i)

def value_end(t, i):
    if type(t) is bytes and 0 <= i < len(t):
        e = LIB.vv_value_end(t, len(t), i)
        if e >= 0:
            return e
    return PY_VALUE_END(t, i)

def members(t, i):
    if type(t) is bytes and 0 <= i < len(t) and t[i] == 0x7b:
        s = _spans(LIB.vv_fl_items, t, i)
        if s is not None:
            try:
                return [(t[a:b].decode(), c, d) for a, b, c, d in zip(s[::4], s[1::4], s[2::4], s[3::4])]
            except UnicodeDecodeError:
                pass
    return PY_MEMBERS(t, i)

def elements(t, i):
    if type(t) is bytes and 0 <= i < len(t) and t[i] == 0x5b:
        s = _spans(LIB.vv_fl_items, t, i)
        if s is not None:
            return list(zip(s[2::4], s[3::4]))
    return PY_ELEMENTS(t, i)

def joaat(name):
    b = name.encode()
    return LIB.vv_joaat(b, len(b))

def guess(words, core, want):
    if LIB is None or not LIB.guess:
        return None
    w = sorted(want)
    blob, out = ' '.join(words).encode(), (ctypes.c_int32 * (3 * len(w) or 1))()
    if LIB.vv_guess(blob, len(blob), core, (ctypes.c_uint32 * (len(w) or 1))(*w), len(w), out) != len(words):
        return None
    return {h: [words[i] for i in out[3 * k:3 * k + 3] if i >= 0] for k, h in enumerate(w) if out[3 * k] >= 0}

def _names(old, new):
    for m in list(sys.modules.values()):
        if getattr(m, '__dict__', {}).get('joaat') is old:
            m.joaat = new

def _sha256_blocks(state, data):
    data = bytes(data)
    if len(data) % 64 == 0:
        st = (ctypes.c_uint32 * 8)(*state)
        if LIB.vv_sha256_blocks(st, data, len(data)) == 0:
            return tuple(st)
    return PY_SHA(state, data)

def lz4_decompress(src, limit=xs.MAX_JSAV):
    src = bytes(src)
    if 0 <= limit <= 1 << 30:
        out = ctypes.create_string_buffer(limit)
        n = LIB.vv_lz4_decompress(src, len(src), out, limit)
        if n >= 0:
            return out.raw[:n]
    return PY_UNLZ4(src, limit)

def lz4_compress(src):
    src = bytes(src)
    cap = len(src) + len(src) // 255 + 64
    out = ctypes.create_string_buffer(cap)
    n = LIB.vv_lz4_compress(src, len(src), out, cap)
    if n >= 0:
        return out.raw[:n]
    return PY_LZ4(src)

def _walk(t, i):
    s = _spans(LIB.vv_children, t.raw, i)
    if s is None:
        return None
    raw = t.raw
    try:
        return [(raw[a:b].decode('utf-8') if a >= 0 else n, c, d)
                for n, (a, b, c, d) in enumerate(zip(s[::4], s[1::4], s[2::4], s[3::4]))]
    except UnicodeDecodeError:
        return None

def _fl_walk(t, i):
    s = _spans(LIB.vv_fl_items, t.raw, i)
    if s is None:
        return None
    raw = t.raw
    if raw[i] == 0x5b:
        return zip(s[2::4], s[3::4])
    try:
        return [(raw[a:b].decode(), c, d) for a, b, c, d in zip(s[::4], s[1::4], s[2::4], s[3::4])]
    except UnicodeDecodeError:
        return None

def install(lib=None):
    global LIB
    kept = fast.install()
    if lib is not None:
        LIB = _open(lib)
    elif LIB is None:
        LIB = _load()
    if LIB is None:
        return False
    je.skip = skip
    if kept:
        fast.WALK[0] = _walk
    else:
        je._children = _children
    if LIB.container:
        xs.lz4_decompress, xs.lz4_compress = lz4_decompress, lz4_compress
        if xs._sha256_blocks is PY_SHA:
            xs._sha256_blocks = _sha256_blocks
    if LIB.features:
        fl.value_end = value_end
    if LIB.names:
        if kept:
            fast.FL_WALK[0] = _fl_walk
        else:
            fl.members, fl.elements = members, elements
        _names(PY_JOAAT, joaat)
    return True

def uninstall():
    fast.WALK[0], fast.FL_WALK[0] = fast._spans, fast._fl_spans
    fast.uninstall()
    xs._sha256_blocks, xs.lz4_decompress, xs.lz4_compress = PY_SHA, PY_UNLZ4, PY_LZ4
    fl.value_end, fl.members, fl.elements = PY_VALUE_END, PY_MEMBERS, PY_ELEMENTS
    _names(joaat, PY_JOAAT)
