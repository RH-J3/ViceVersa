# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import os
import re
import shutil
import subprocess
import threading
import time
from pathlib import Path

PREFIX = '/assets3d-local/'
TIMEOUT = 120
REFRESH_LISTS = 7 * 86400
MAX_BYTES = 128 * 1024 * 1024
TYPES = {'.glb': 'model/gltf-binary', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png',
         '.jpg': 'image/jpeg', '.bin': 'application/octet-stream', '.ktx2': 'image/ktx2'}
SAFE = re.compile(r'^(?:[A-Za-z0-9_][A-Za-z0-9._~-]{0,120}/){0,10}[A-Za-z0-9_][A-Za-z0-9._~-]{0,160}$')
NOWIN = getattr(subprocess, 'CREATE_NO_WINDOW', 0)
_LOCKS, _LOCKS_LOCK = {}, threading.Lock()

def enabled(cfg):
    m = cfg.get('models3d') if isinstance(cfg, dict) else None
    return isinstance(m, dict) and m.get('cache') is True

def safe_rel(rel):
    if not isinstance(rel, str) or not SAFE.match(rel) or '..' in rel.split('/'):
        return None
    return rel if Path(rel).suffix.lower() in TYPES else None

def _lock(rel):
    with _LOCKS_LOCK:
        return _LOCKS.setdefault(rel, threading.Lock())

def _curl():
    if os.name == 'nt':
        return os.path.join(os.environ.get('SystemRoot') or r'C:\Windows', 'System32', 'curl.exe')
    return shutil.which('curl') or 'curl'

def fetch(url, dest, curl=None):
    import garlic
    curl = curl or _curl()
    part = dest.with_name(dest.name + '.part')
    cmd = [curl, '-q', '-sS', '-f', '-L', '--max-redirs', '2', '--proto', '=https', '--proto-redir', '=https',
           '-m', str(TIMEOUT), '--connect-timeout', '15', '--max-filesize', str(MAX_BYTES)] \
        + garlic.revoke_args(curl) + ['-o', str(part), url]
    try:
        r = subprocess.run(cmd, capture_output=True, timeout=TIMEOUT + 10, creationflags=NOWIN, env=garlic.curl_env())
    except (subprocess.SubprocessError, OSError):
        r = None
    if r is None or r.returncode != 0 or not part.is_file() or part.stat().st_size == 0:
        part.unlink(missing_ok=True)
        return False
    os.replace(part, dest)
    return True

def get(root, rel, upstream, fetcher=None):
    fetcher = fetcher or fetch
    rel = safe_rel(rel)
    if rel is None:
        return None
    root = Path(root)
    dest = (root / rel).resolve()
    if root.resolve() not in dest.parents:
        return None
    with _lock(rel):
        if not dest.is_file():
            dest.parent.mkdir(parents=True, exist_ok=True)
            if not fetcher(upstream + rel, dest):
                return None
        elif dest.suffix.lower() == '.json' and time.time() - dest.stat().st_mtime > REFRESH_LISTS:
            fetcher(upstream + rel, dest)
    try:
        return dest.read_bytes(), TYPES[dest.suffix.lower()]
    except OSError:
        return None
