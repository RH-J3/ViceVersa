# Save Garage - Copyright (C) 2026 Save Garage contributors - GNU GPL v3; see LICENSE.
import json

import featurelib as fl
import textlabels

SEC, SEC_BLOCK = 0xbb410330, 0xd7bab5ff
K_BOX, K_ROWS, K_LABEL, K_DONE = '$0x45a134ec', '$0x17c865dc', '$0x4fadc447', '$0x6b5e08c1'
REPAIRS = (0x61b2e512, 0xe763b972, 0x1b57da67, 0x916b2443, 0xf2d17858)
K_USED, BAG = 0x047f70c2, 0x5d7be327
K_WAIT, SNAKE, K_LEFT = 0xa432f0fd, 0xbaebdc60, 0xbed4d535

def _id(v):
    v = v.get('$data') if isinstance(v, dict) else v
    try:
        return int(v, 16) if isinstance(v, str) else int(v)
    except (TypeError, ValueError):
        return None

def _section(s, h):
    wrapper, = json.loads(s.text(h)).values()
    return wrapper[fl.key(h)]

def _values(o, key):
    if isinstance(o, dict):
        for k, v in o.items():
            if k == key:
                yield v
            yield from _values(v, key)
    elif isinstance(o, list):
        for v in o:
            yield from _values(v, key)

def _ids(o):
    if isinstance(o, dict) and '$data' not in o:
        for v in o.values():
            yield from _ids(v)
    elif isinstance(o, list):
        for v in o:
            yield from _ids(v)
    else:
        yield _id(o)

def _rows(o):
    if isinstance(o, dict):
        if fl.key(K_LEFT) in o:
            yield o
        for v in o.values():
            yield from _rows(v)
    elif isinstance(o, list):
        for v in o:
            yield from _rows(v)

def _extras(s):
    try:
        d = _section(s, SEC_BLOCK)
        used = list(_values(d, fl.key(K_USED)))
        bag = any(BAG in _ids(v) for v in used) if used else None
        waits = list(_values(d, fl.key(K_WAIT)))
        left = [int(r[fl.key(K_LEFT)]) for w in waits for r in _rows(w) if SNAKE in [_id(v) for v in r.values() if not isinstance(v, (bool, list))]]
        return bag, (-(-max(left) // 60000) if left else 0) if waits else None
    except (fl.FeatureError, fl.money.SaveError, ValueError, KeyError, IndexError, TypeError, AttributeError):
        return None, None

def read(b):
    try:
        s = fl.Save(b)
        rows = _section(s, SEC)[K_BOX][K_ROWS]
        done = {_id(r[K_LABEL]): r[K_DONE] is True for r in rows}
        if set(done) != set(REPAIRS):
            return {'problem': 'layout_changed'}
    except (fl.FeatureError, fl.money.SaveError, ValueError, KeyError, IndexError, TypeError, AttributeError):
        return {'problem': 'layout_changed'}
    bag, minutes = _extras(s)
    return {'repairs': [{'id': '%08x' % h, 'name': textlabels.TEXT[h], 'done': done[h]} for h in REPAIRS],
            'done': sum(done.values()), 'total': len(REPAIRS), 'punchingBag': bag, 'snakeMinutes': minutes}
