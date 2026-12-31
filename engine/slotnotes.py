# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import hashlib
import json
import os
import re
import threading
import time
from pathlib import Path

KEY = re.compile(r'[0-9a-f]{32}')
NAME_MAX = 40
NOTE_MAX = 200
MAX_NOTES = 1000
FILE = 'slot-notes.json'
KEY_FILE = 'slot-note.txt'
SCOPES = ('ps5', 'ps5-download', 'xbox', 'file')
_CONTROL = re.compile(r'[\x00-\x1f\x7f-\x9f\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]+')

class NoteError(ValueError):
    pass

def slot_name(slot):
    s = str(slot or '')
    if s in ('sdimg_sce_sdmemory', 'memory.dat'):
        return 'memory.dat'
    m = re.fullmatch(r'(?:sdimg_SAVEDATA)?(SARC[0-9]{4})', s)
    return m.group(1) if m else None

def key_for(scope, owner, slot):
    name = slot_name(slot)
    owner = str(owner or '').strip().lower()
    if scope not in SCOPES or not owner or not name:
        return None
    return hashlib.sha256(('%s|%s|%s' % (scope, owner, name)).encode('utf-8')).hexdigest()[:32]

def clean(text, limit):
    if text is None:
        return ''
    if not isinstance(text, str):
        raise NoteError('not text')
    return ' '.join(_CONTROL.sub(' ', text).split())[:limit].strip()

class Store:

    def __init__(self, folder):
        self.path = Path(folder) / FILE
        self.lock = threading.Lock()
        self._seen = None
        self._notes = {}

    def _load(self):
        try:
            st = self.path.stat()
            seen = (st.st_mtime_ns, st.st_size)
        except OSError:
            self._seen, self._notes = None, {}
            return self._notes
        if seen != self._seen:
            notes = {}
            try:
                doc = json.loads(self.path.read_text('utf-8'))
                for k, rec in (doc.get('notes') or {}).items():
                    if KEY.fullmatch(str(k)) and isinstance(rec, dict):
                        name, note = clean(rec.get('name') if isinstance(rec.get('name'), str) else '', NAME_MAX), \
                            clean(rec.get('note') if isinstance(rec.get('note'), str) else '', NOTE_MAX)
                        if name or note:
                            at = rec.get('at')
                            notes[k] = {'name': name, 'note': note, 'at': at if isinstance(at, int) else 0}
            except (OSError, ValueError, AttributeError):
                notes = {}
            self._seen, self._notes = seen, notes
        return self._notes

    def get(self, key):
        if not isinstance(key, str) or not KEY.fullmatch(key):
            return None
        with self.lock:
            rec = self._load().get(key)
        return {'name': rec['name'], 'note': rec['note']} if rec else None

    def all(self):
        with self.lock:
            return {k: {'name': r['name'], 'note': r['note']} for k, r in self._load().items()}

    def put(self, key, name, note, now=None):
        if not isinstance(key, str) or not KEY.fullmatch(key):
            raise NoteError('bad key')
        name, note = clean(name, NAME_MAX), clean(note, NOTE_MAX)
        with self.lock:
            notes = dict(self._load())
            if name or note:
                notes[key] = {'name': name, 'note': note, 'at': int(now if now is not None else time.time())}
                if len(notes) > MAX_NOTES:
                    for k, _ in sorted(notes.items(), key=lambda kv: (kv[0] == key, kv[1]['at']))[:len(notes) - MAX_NOTES]:
                        del notes[k]
            elif key in notes:
                del notes[key]
            else:
                return None
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_name(self.path.name + '.tmp')
            tmp.write_text(json.dumps({'v': 1, 'notes': notes}, ensure_ascii=False, separators=(',', ':')), 'utf-8')
            os.replace(tmp, self.path)
            self._seen = None
            self._load()
        return {'name': name, 'note': note} if name or note else None

def read_key_file(folder):
    try:
        key = (Path(folder) / KEY_FILE).read_text('utf-8').strip()
    except (OSError, UnicodeError):
        return None
    return key if KEY.fullmatch(key) else None

def write_key_file(folder, key):
    if isinstance(key, str) and KEY.fullmatch(key):
        try:
            (Path(folder) / KEY_FILE).write_text(key, 'utf-8')
        except OSError:
            pass
