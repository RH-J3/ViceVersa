# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import importlib
import importlib.machinery
import json
import os
import re
import runpy
import sys
import time
import traceback
from pathlib import Path

FRAME = 1
STAMP = 'live-build.json'
HOME = 'vice-versa-live'
READY = 'ready.json'
RUN_ENV = 'VICE_VERSA_RUN'
OFF_ENV = 'VICE_VERSA_LIVE'
ID_RE = re.compile(r'([1-9][0-9]{0,6})-([0-9a-f]{7,40})')
TRIES = 2
TRIES_OK = 4
FOLDERS = ('engine', os.path.join('engine', 'workers'), 'vendor')
NOT_ITS_FAULT = {13, 28, 48, 49, 98, 99, 122, 10013, 10048, 10049}

def data_dir(base):
    if os.environ.get('SAVEGARAGE_DATA'):
        return Path(os.environ['SAVEGARAGE_DATA'])
    if not (getattr(sys, 'frozen', False) or os.environ.get('SAVEGARAGE_DESKTOP') == '1'):
        return Path(base) / 'data'
    if sys.platform == 'darwin':
        return Path.home() / 'Library' / 'Application Support' / 'SaveGarage'
    if os.name == 'nt':
        return Path(os.environ.get('LOCALAPPDATA', str(Path.home()))) / 'SaveGarage'
    return Path(os.environ.get('XDG_DATA_HOME') or Path.home() / '.local' / 'share') / 'SaveGarage'

def read(path):
    try:
        v = json.loads(Path(path).read_text('utf-8'))
        return v if isinstance(v, dict) else None
    except (OSError, ValueError):
        return None

def write(path, obj):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    new = path.with_name('%s.%d.new' % (path.name, os.getpid()))
    new.write_text(json.dumps(obj, indent=1), 'utf-8')
    for i in range(10):
        try:
            os.replace(new, path)
            return
        except PermissionError:
            if i == 9:
                raise
            time.sleep(0.05)

def stamp(root):
    s = read(Path(root) / 'engine' / STAMP)
    if not s or not isinstance(s.get('build'), int) or s['build'] < 1 or not ID_RE.fullmatch(name_of(s)):
        return None
    return s

def name_of(s):
    return '%s-%s' % (s.get('build'), str(s.get('commit') or '')[:7])

def number(name):
    m = ID_RE.fullmatch(name or '')
    return int(m.group(1)) if m else 0

def say(home, line):
    try:
        print('Vice Versa: ' + line, flush=True)
    except Exception:
        pass
    try:
        log = Path(home) / 'live.log'
        if log.is_file() and log.stat().st_size > 200000:
            log.write_text(log.read_text('utf-8', 'replace')[-50000:], 'utf-8')
        with open(log, 'a', encoding='utf-8') as f:
            f.write('%s  %s\n' % (time.strftime('%Y-%m-%d %H:%M:%S'), line))
    except OSError:
        pass

class Hold:

    def __init__(self, path):
        self.path, self.f = Path(path), None

    def take(self, wait=0.0):
        end = time.monotonic() + wait
        while True:
            try:
                self.path.parent.mkdir(parents=True, exist_ok=True)
                f = open(self.path, 'a+b')
            except OSError:
                return False
            try:
                if os.name == 'nt':
                    import msvcrt
                    f.seek(0)
                    msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
                else:
                    import fcntl
                    fcntl.flock(f.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
                self.f = f
                return True
            except (OSError, ImportError):
                f.close()
                if time.monotonic() >= end:
                    return False
                time.sleep(0.05)

    def release(self):
        f, self.f = self.f, None
        if f:
            f.close()

def state(home):
    s = read(Path(home) / 'state.json') or {}
    for k in ('bad', 'tries', 'pages', 'ok'):
        if not isinstance(s.get(k), dict):
            s[k] = {}
    return s

def change(home, fn):
    lock = Hold(Path(home) / 'state.lock')
    lock.take(5)
    try:
        s = state(home)
        fn(s)
        write(Path(home) / 'state.json', s)
        return s
    finally:
        lock.release()

def whole(tree):
    r = read(Path(tree) / READY)
    if not r or not isinstance(r.get('files'), list) or name_of(r) != Path(tree).name:
        return False
    try:
        return all(os.stat(os.path.join(tree, *p.split('/'))).st_size == n for p, n in r['files'])
    except (OSError, ValueError, TypeError, AttributeError):
        return False

def pick(home, s, mine):
    for name in (s.get('use'), s.get('before')):
        if not isinstance(name, str) or number(name) <= mine['build'] or name in s['bad']:
            continue
        tree = Path(home) / 'versions' / name
        r = read(tree / READY) or {}
        if isinstance(r.get('frame'), int) and r['frame'] <= FRAME and whole(tree):
            return name
    return None

class Finder:

    def __init__(self, tree):
        self.tree = os.path.normcase(os.path.abspath(str(tree)))
        self.top = [self._in(os.path.join(str(tree), f)) for f in FOLDERS]

    @staticmethod
    def _in(folder):
        m = importlib.machinery
        return m.FileFinder(folder, (m.SourceFileLoader, m.SOURCE_SUFFIXES), (m.SourcelessFileLoader, m.BYTECODE_SUFFIXES))

    def find_spec(self, name, path=None, target=None):
        if path is None:
            finders = self.top
        else:
            finders = [self._in(p) for p in path if isinstance(p, str)
                       and os.path.normcase(os.path.abspath(p)).startswith(self.tree + os.sep)]
        for f in finders:
            spec = f.find_spec(name)
            if spec is not None and (spec.loader is not None or path is not None):
                return spec
        return None

    def invalidate_caches(self):
        for f in self.top:
            f.invalidate_caches()

def ours(module, roots):
    f = getattr(module, '__file__', None) or getattr(getattr(module, '__spec__', None), 'origin', None)
    if not isinstance(f, str):
        return False
    f = os.path.normcase(os.path.abspath(f))
    return any(f.startswith(r + os.sep) for r in roots)

def forget(names):
    for n in names:
        sys.modules.pop(n, None)
    importlib.invalidate_caches()

def its_fault(e, tree):
    if isinstance(e, MemoryError):
        return False
    if isinstance(e, OSError) and (e.errno in NOT_ITS_FAULT or getattr(e, 'winerror', None) in NOT_ITS_FAULT):
        f = e.filename if isinstance(e.filename, str) else ''
        return os.path.normcase(os.path.abspath(f)).startswith(os.path.normcase(os.path.abspath(tree)) + os.sep) if f else False
    return True

def hand_over(tree, base):
    tree, base = str(tree), str(base)
    path, meta = list(sys.path), list(sys.meta_path)
    was = set(sys.modules)
    argv, quiet = list(sys.argv), sys.dont_write_bytecode
    old = {os.path.normcase(os.path.abspath(os.path.join(base, f))) for f in FOLDERS}
    sys.vv_live, sys.vv_base, sys.vv_up = tree, base, False
    sys.path[:] = [os.path.join(tree, f) for f in FOLDERS] + [p for p in path if os.path.normcase(os.path.abspath(p or '.')) not in old]
    sys.meta_path.insert(0, Finder(tree))
    sys.dont_write_bytecode = False
    forget([n for n in ('stdfds', 'extras_livestart') if n in sys.modules])
    try:
        runpy.run_path(os.path.join(tree, 'engine', 'main.py'), run_name='__main__')
    except (SystemExit, KeyboardInterrupt):
        raise
    except BaseException as e:
        if sys.vv_up or not its_fault(e, tree):
            raise
        traceback.print_exc()
        sys.vv_why = '%s: %s' % (type(e).__name__, str(e)[:200])
        try:
            import faulthandler
            faulthandler.cancel_dump_traceback_later()
        except Exception:
            pass
        root = os.path.normcase(os.path.abspath(tree))
        gone = [n for n, m in list(sys.modules.items()) if n not in was and ours(m, [root])]
        sys.path[:], sys.meta_path[:], sys.argv[:], sys.dont_write_bytecode = path, meta, argv, quiet
        del sys.vv_live, sys.vv_base
        forget(gone + ['stdfds', 'extras_livestart'])
        return False
    raise SystemExit(0)

def start(base):
    if getattr(sys, 'vv_live', None) or os.environ.get(OFF_ENV) == 'off':
        return
    mine = stamp(base)
    if not mine:
        return
    try:
        home = data_dir(base) / HOME
        if len(sys.argv) >= 3 and sys.argv[1] == '--mod':
            name = os.environ.get(RUN_ENV, '')
            tree = home / 'versions' / name
            if ID_RE.fullmatch(name) and name != name_of(mine) and (tree / READY).is_file():
                hand_over(tree, base)
            return
        os.environ[RUN_ENV] = 'download'
        if not (home / 'state.json').is_file():
            return
    except OSError:
        return
    lock = Hold(home / 'start.lock')
    alone = lock.take()
    sys.vv_start = lock
    while True:
        s = state(home)
        name = pick(home, s, mine)
        if not name:
            os.environ[RUN_ENV] = 'download'
            return
        why = ''
        if alone and s['tries'].get(name, 0) >= (TRIES_OK if s['ok'].get(name) else TRIES):
            why = 'its last starts ended before it was up'
        elif alone and s['pages'].get(name, 0) >= TRIES and not s['ok'].get(name):
            why = 'its page never got to work'
        if not why:
            if alone:
                change(home, lambda s: s['tries'].__setitem__(name, s['tries'].get(name, 0) + 1))
            os.environ[RUN_ENV] = name
            try:
                hand_over(home / 'versions' / name, base)
            except BaseException:
                settle(home, name)
                raise
            why = 'it could not load (%s)' % getattr(sys, 'vv_why', '?')
        say(home, '%s is left: %s' % (name, why))
        change(home, lambda s: leave(s, name, why))

def settle(home, name):
    try:
        if state(home)['tries'].get(name):
            change(home, lambda s: s['tries'].pop(name, None))
    except OSError:
        pass

def leave(s, name, why):
    s['bad'][name] = why
    for k in ('tries', 'pages', 'ok'):
        s[k].pop(name, None)
    if s.get('use') == name:
        s['use'], s['before'] = s.get('before'), None

def up():
    sys.vv_up = True
    name = os.environ.get(RUN_ENV, '')
    lock = getattr(sys, 'vv_start', None)
    if ID_RE.fullmatch(name) and getattr(sys, 'vv_live', None):
        settle(Path(sys.vv_live).parents[1], name)
    if lock:
        lock.release()

def _standard():
    import abc, array, ast, asyncio, base64, binascii, bisect, bz2, calendar, cmath, codecs, collections, collections.abc
    import colorsys, compileall, concurrent.futures, configparser, contextlib, copy, csv, ctypes, dataclasses, datetime
    import decimal, difflib, dis, email.message, email.parser, email.utils, encodings.idna, enum, errno, faulthandler
    import filecmp, fnmatch, fractions, functools, gc, getpass, glob, gzip, hashlib, heapq, hmac, html, html.parser
    import http.client, http.cookies, http.server, importlib.metadata, importlib.resources, importlib.util, inspect, io
    import ipaddress, itertools, keyword, linecache, locale, logging, logging.handlers, lzma, marshal, math, mimetypes
    import mmap, multiprocessing, numbers, operator, pathlib, pickle, pkgutil, platform, plistlib, pprint, py_compile
    import queue, random, reprlib, sched, secrets, select, selectors, shelve, shlex, shutil, signal, site, socket
    import socketserver, sqlite3, ssl, stat, statistics, string, stringprep, struct, subprocess, tarfile, tempfile
    import textwrap, threading, timeit, token, tokenize, types, typing, unicodedata, urllib.error, urllib.parse
    import urllib.request, uuid, warnings, wave, weakref, webbrowser, xml.dom.minidom, xml.etree.ElementTree, zipapp
    import zipfile, zipimport, zlib
