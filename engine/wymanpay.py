# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import activities2
import featurelib as fl
import weaponunlocks

KEY = 'wymanPay'
NAME = 'BuckMe won’t take Wyman’s $1,500'
CARS = {'transgressor': 'Transgressor', 'riata_classic': 'Riata Classic', 'mamba_gt': 'Mamba GT', 'kit_car': 'Kit Car', 'deviant': 'Deviant'}
ASKED = {c: fl.joaat('unlock_flow_story000_wyman_%s_payment_enabled' % c) for c in CARS}
PAID = {c: fl.joaat('unlock_flow_story000_wyman_%s_payment_paid' % c) for c in CARS}

def _look(s):
    try:
        found, _ = weaponunlocks._lists(s)
    except (fl.money.SaveError, fl.FeatureError):
        return None
    if any(u not in found for u in (*ASKED.values(), *PAID.values())):
        return 'unknown', []
    asked = [c for c in CARS if found[ASKED[c]][2] & activities2.UNLOCKED]
    owed = [c for c in asked if not found[PAID[c]][2] & activities2.UNLOCKED]
    return ('stuck' if owed else 'clear' if asked else 'not_reached'), owed

def read_fix(s):
    got = _look(s)
    if got is None:
        return None
    state, owed = got
    return {'key': KEY, 'name': NAME, 'state': state, 'canFix': state == 'stuck', 'status': 'reported',
            'missing': [CARS[c] for c in owed]}

def apply(b):
    got = _look(fl.Save(b))
    if got is None:
        raise fl.FeatureError('layout_changed')
    state, owed = got
    if state == 'clear':
        return b, []
    if state != 'stuck':
        raise fl.FeatureError('fix_not_applicable', detail=state)
    out, _ = activities2._raise_unlocks(b, [PAID[c] for c in owed], {PAID[c]: CARS[c] for c in owed})
    return out, [{'what': 'story_fix', 'fix': KEY, 'label': 'Story fix: ' + NAME, 'name': NAME, 'from': 'stuck', 'to': 'clear',
                  'cars': [CARS[c] for c in owed]}]
