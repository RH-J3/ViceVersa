# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json
import os

BASE_STATE = '44e21c90'
BODIES = ('female', 'male', 'both')
SLOTS = ('tops', 'bottoms', 'feet', 'acc', 'under', 'full', 'hair', 'other', 'unknown')

_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'npcclothes.json')

try:
    with open(_PATH, encoding='utf-8') as _f:
        _DATA = json.load(_f)
    ENTRIES = list(_DATA.get('entries', []))
except Exception:
    _DATA = {}
    ENTRIES = []

_BY_KEY = {(e['hash'], e['state']): e for e in ENTRIES}
_BY_HASH = {}
for _e in ENTRIES:
    _BY_HASH.setdefault(_e['hash'], []).append(_e)

def _hex(h):
    return str(h or '').strip().lower().removeprefix('0x').zfill(8) if h is not None else None

def version():
    return _DATA.get('version')

def count():
    return len(ENTRIES)

def all_entries():
    return list(ENTRIES)

def slots():
    return SLOTS

def by_body(body):
    return [e for e in ENTRIES if e['body'] == body]

def by_slot(slot):
    return [e for e in ENTRIES if e['slot'] == slot]

def lookup(h, state=None):
    h = _hex(h)
    if h is None:
        return None if state is not None else []
    if state is not None:
        return _BY_KEY.get((h, _hex(state)))
    return list(_BY_HASH.get(h, []))

def states_of(h):
    return sorted(e['state'] for e in _BY_HASH.get(_hex(h), []))

def counts():
    by_b = {b: 0 for b in BODIES}
    by_s = {s: 0 for s in SLOTS}
    for e in ENTRIES:
        by_b[e['body']] = by_b.get(e['body'], 0) + 1
        by_s[e['slot']] = by_s.get(e['slot'], 0) + 1
    return {'total': len(ENTRIES), 'by_body': by_b, 'by_slot': by_s}
