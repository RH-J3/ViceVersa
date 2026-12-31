# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import featurelib as fl
import socialposts

KEY = 'kirkSkunk'
NAME = 'Kirk’s Skunk Apeology 101 closed after three attempts'
ENDED = 0xa2c4e272
PASSED = 0xe58cdcef
ATTEMPTS = (0x1b32e06f, 0xba5f3b0f, 0x700e5cf5)
OPEN = (0x5071d155, 0x5578a96a, 0x7f4f63bb)
DONE = (0x514f6ae9, 0xc4e34013, 0x5578a96a, 0x7f4f63bb, 0xf326515e, PASSED)
NEXT = (0x9f49abfb, 0x572d8934, 0x72d5ef60, 0xbd0a420b, 0x5c799f59, 0xb8997e7b, 0x0bd0775a, 0x85b7ded5, 0x81774a5a, 0x89c5f99c)

def _lists(s):
    import storyfixes as sf
    return sf._lists(s.text(sf.SEC))

def _look(s):
    try:
        _, _, cmds, nodes = _lists(s)
    except (fl.money.SaveError, fl.FeatureError, ValueError, KeyError, IndexError, TypeError):
        return None
    active, done = {c[0] & fl.M32 for c in cmds}, {n[0] & fl.M32 for n in nodes}
    records = socialposts._records(s)
    if active & done or records is None:
        return 'unknown'
    if PASSED in done:
        return 'armed' if active & set(NEXT) else 'done'
    if ENDED not in done:
        return 'clear'
    rest = (set(DONE) | set(NEXT)) - set(OPEN)
    if all(r in records for r in ATTEMPTS) and set(OPEN) <= active and not rest & (active | done):
        return 'stuck'
    return 'unknown'

def read_fix(s):
    state = _look(s)
    if state is None:
        return None
    return {'key': KEY, 'name': NAME, 'state': state, 'canFix': state == 'stuck', 'status': 'reported'}

def apply(b):
    import storyfixes as sf
    s = fl.Save(b)
    state = _look(s)
    if state is None:
        raise fl.FeatureError('layout_changed')
    if state == 'armed':
        return b, []
    if state != 'stuck':
        raise fl.FeatureError('fix_not_applicable', detail=state)
    out = sf.move_steps(b, OPEN, NEXT, DONE, lambda x: _look(x) == 'armed')
    return out, [{'what': 'story_fix', 'fix': KEY, 'label': 'Story fix: ' + NAME, 'name': NAME, 'from': 'stuck', 'to': 'armed'}]
