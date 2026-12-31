# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import ntpath
import os
from pathlib import PurePath

WINDOWS = os.name == 'nt'
MAX_PATH = 260
LONG_AT = 240
PREFIX = '\\\\?\\'
UNC_PREFIX = PREFIX + 'UNC\\'

def extended(s):
    if s.startswith(PREFIX) or s.startswith('\\\\.\\'):
        return s
    s = ntpath.abspath(s)
    if s.startswith('\\\\'):
        return UNC_PREFIX + s[2:]
    return PREFIX + s

def strip(s):
    s = os.fspath(s) if s is not None else ''
    if isinstance(s, bytes):
        s = os.fsdecode(s)
    if s.startswith(UNC_PREFIX):
        return '\\\\' + s[len(UNC_PREFIX):]
    if s.startswith(PREFIX):
        return s[len(PREFIX):]
    return s

def long_path(p):
    if not WINDOWS or p is None:
        return p
    s = os.fspath(p)
    if not s:
        return p
    out = extended(s)
    return type(p)(out) if isinstance(p, PurePath) else out

def too_long(path):
    return len(strip(path)) >= LONG_AT

def usual(p):
    s = strip(p)
    if s == os.fspath(p) or len(s) >= MAX_PATH - 1:
        return p
    return type(p)(s) if isinstance(p, PurePath) else s
