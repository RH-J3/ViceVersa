# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import featurelib as fl
import socialposts

KEY = 'cellericaFee'
NAME = 'Andy never calls about the Cellerica fee'
DONE = (0xec2fc1b5, 0x02a67ef8, 0x79e7fdc9, 0x953bb3da, 0xd3178d37, 0xd5682f0d, 0xf7eedf13)
CALL, WAITING = 0xb08cf2a6, 0xcae24208
PICKUP, PEACH = 0x900bf652, 0xd06a1205

def _look(s):
    import storyfixes as sf
    try:
        _, _, cmds, nodes = sf._lists(s.text(sf.SEC))
    except (fl.money.SaveError, fl.FeatureError, ValueError, KeyError, IndexError, TypeError):
        return None
    active, done = {c[0] & fl.M32 for c in cmds}, {n[0] & fl.M32 for n in nodes}
    records = socialposts._records(s)
    if records is None:
        return 'unknown'
    if PEACH in records:
        return 'done'
    if set(DONE) <= done:
        return 'armed'
    if PICKUP not in records:
        return 'clear'
    return 'stuck' if WAITING in active and not (set(DONE) | {CALL}) & (active | done) else 'unknown'

def read_fix(s):
    state = _look(s)
    if state is None:
        return None
    return {'key': KEY, 'name': NAME, 'state': state, 'canFix': state == 'stuck', 'status': 'untested'}

def apply(b):
    import storyfixes as sf
    state = _look(fl.Save(b))
    if state is None:
        raise fl.FeatureError('layout_changed')
    if state == 'armed':
        return b, []
    if state != 'stuck':
        raise fl.FeatureError('fix_not_applicable', detail=state)
    out = sf.move_steps(b, (), (CALL,), DONE, lambda x: _look(x) == 'armed')
    return out, [{'what': 'story_fix', 'fix': KEY, 'label': 'Story fix: ' + NAME, 'name': NAME, 'from': 'stuck', 'to': 'armed'}]
