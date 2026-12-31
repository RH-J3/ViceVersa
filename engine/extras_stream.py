import collections
import http.client
import json
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

import extras_models

BASE = os.environ.get('VV_HQ_STREAM_BASE') or 'https://savegarage.dev/assets3d/mm-hq/'
NAME = re.compile(r'[A-Za-z0-9_][A-Za-z0-9_.@-]{0,159}')
TYPES = {'.glb': 'model/gltf-binary', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png'}
MAX_BYTES = 96 << 20
TIMEOUT = 60
INDEX_TTL = 6 * 3600
MISS_TTL = 600
KEEP = 6
REST = 45
AGENT = {'User-Agent': 'ViceVersa (Vice Studio HQ cars)'}

def _mem_max():
    try:
        return max(64, int(os.environ.get('VV_HQ_STREAM_MB') or 768)) << 20
    except ValueError:
        return 768 << 20

MEM_MAX = _mem_max()
LOCK = threading.Lock()
_BUSY = {}
_MISS = {}
_INDEX = {'at': 0.0, 'files': None, 'data': None}
_MEM = collections.OrderedDict()
_SIZE = [0]
_TIDY = [False]
_OPEN = []

class StreamError(Exception):
    pass

def on(cfg=None):
    if (os.environ.get('VV_HQ_STREAM') or '').strip() == '0':
        return False
    return (cfg or {}).get('hqStream', True) is not False

def old_folder():
    return extras_models.folder() / 'stream'

def tidy_old():
    if _TIDY[0]:
        return
    _TIDY[0] = True
    try:
        base = old_folder()
        if not base.is_dir():
            return
        for p in base.iterdir():
            if p.is_file() and (p.suffix.lower() in TYPES or p.name.endswith('.part')) and NAME.fullmatch(p.name):
                p.unlink()
        base.rmdir()
    except Exception:
        pass

def check(name):
    name = (name or '').strip()
    if '..' in name or not NAME.fullmatch(name) or os.path.splitext(name)[1].lower() not in TYPES:
        raise StreamError('bad_name')
    return name

def _looks_right(name, data):
    ext = os.path.splitext(name)[1].lower()
    if ext == '.glb':
        return data[:4] == b'glTF'
    if ext == '.webp':
        return data[:4] == b'RIFF' and data[8:12] == b'WEBP'
    if ext == '.png':
        return data[:8] == b'\x89PNG\r\n\x1a\n'
    try:
        json.loads(data.decode('utf-8'))
        return True
    except (UnicodeDecodeError, ValueError):
        return False

def _connect():
    import curlshim
    site = urllib.parse.urlsplit(BASE)
    if site.scheme == 'http':
        return http.client.HTTPConnection(site.hostname, site.port, timeout=TIMEOUT)
    return http.client.HTTPSConnection(site.hostname, site.port, timeout=TIMEOUT, context=curlshim.tls_context())

def _resting():
    while True:
        with LOCK:
            if not _OPEN:
                return None
            since, con = _OPEN.pop()
        if time.time() - since < REST:
            return con
        con.close()

def _rest(con):
    with LOCK:
        if len(_OPEN) < KEEP:
            _OPEN.append((time.time(), con))
            return
    con.close()

def _direct(name):
    while True:
        con = _resting()
        new, whole = con is None, False
        con = con or _connect()
        try:
            con.request('GET', urllib.parse.urlsplit(BASE).path + name, headers=AGENT)
            r = con.getresponse()
            if 300 <= r.status < 400:
                return None
            if r.status != 200:
                raise StreamError('not_found' if r.status == 404 else 'http_%d' % r.status)
            size = int(r.headers.get('Content-Length') or 0)
            if size > MAX_BYTES:
                raise StreamError('too_large')
            data = r.read(MAX_BYTES + 1)
            if len(data) < size:
                raise http.client.IncompleteRead(data, size - len(data))
            whole = r.isclosed() and not r.will_close
            return data
        except (http.client.HTTPException, OSError, ValueError) as e:
            if new:
                raise StreamError('offline') from e
        finally:
            _rest(con) if whole else con.close()

def _fetch(name, proxy='', opener=None):
    if opener is None:
        if not extras_models.system_proxy(BASE, proxy)[0]:
            data = _direct(name)
            if data is not None:
                return _checked(name, data)
    req = urllib.request.Request(BASE + name, headers=AGENT)
    try:
        with (opener or extras_models.opener(BASE, proxy)).open(req, timeout=TIMEOUT) as r:
            if int(r.headers.get('Content-Length') or 0) > MAX_BYTES:
                raise StreamError('too_large')
            data = r.read(MAX_BYTES + 1)
    except urllib.error.HTTPError as e:
        raise StreamError('not_found' if e.code == 404 else 'http_%d' % e.code) from None
    except (urllib.error.URLError, OSError, ValueError) as e:
        raise StreamError('offline') from e
    return _checked(name, data)

def _checked(name, data):
    if len(data) > MAX_BYTES:
        raise StreamError('too_large')
    if not _looks_right(name, data):
        raise StreamError('bad_file')
    return data

def _index(proxy='', opener=None):
    if _INDEX['data'] is not None and time.time() - _INDEX['at'] < INDEX_TTL:
        return _INDEX['data']
    with LOCK:
        busy = _BUSY.setdefault('index.json', threading.Lock())
    with busy:
        if _INDEX['data'] is not None and time.time() - _INDEX['at'] < INDEX_TTL:
            return _INDEX['data']
        try:
            data = _fetch('index.json', proxy, opener)
        except StreamError:
            if _INDEX['data'] is not None:
                return _INDEX['data']
            raise
        try:
            files = set(json.loads(data.decode('utf-8')).get('files') or ())
        except (UnicodeDecodeError, ValueError, AttributeError):
            files = None
        _INDEX.update(at=time.time(), files=files, data=data)
        return data

def _listed(name, proxy='', opener=None):
    try:
        _index(proxy, opener)
    except StreamError:
        return False
    files = _INDEX['files']
    return files is not None and name in files

def _remember(name, data):
    with LOCK:
        old = _MEM.pop(name, None)
        if old is not None:
            _SIZE[0] -= len(old)
        _MEM[name] = data
        _SIZE[0] += len(data)
        while _SIZE[0] > MEM_MAX and len(_MEM) > 1:
            _n, d = _MEM.popitem(last=False)
            _SIZE[0] -= len(d)

def _recall(name):
    with LOCK:
        data = _MEM.get(name)
        if data is not None:
            _MEM.move_to_end(name)
        return data

def get(name, proxy='', opener=None):
    tidy_old()
    name = check(name)
    ctype = TYPES[os.path.splitext(name)[1].lower()]
    if name == 'index.json':
        return _index(proxy, opener), ctype
    data = _recall(name)
    if data is not None:
        return data, ctype
    if time.time() - _MISS.get(name, 0) < MISS_TTL or not _listed(name, proxy, opener):
        raise StreamError('not_found')
    with LOCK:
        busy = _BUSY.setdefault(name, threading.Lock())
    with busy:
        data = _recall(name)
        if data is not None:
            return data, ctype
        try:
            data = _fetch(name, proxy, opener)
        except StreamError as e:
            if str(e) == 'not_found':
                _MISS[name] = time.time()
            raise
        _remember(name, data)
    return data, ctype

def kept():
    with LOCK:
        return {'files': len(_MEM), 'bytes': _SIZE[0], 'max': MEM_MAX, 'base': BASE}

def clear():
    with LOCK:
        _MEM.clear()
        _SIZE[0] = 0
        resting = _OPEN[:]
        _OPEN.clear()
    for _since, con in resting:
        con.close()
    _MISS.clear()
    _INDEX.update(at=0.0, files=None, data=None)
