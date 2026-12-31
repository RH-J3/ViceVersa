# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import featurelib as fl
import growth
import jsonedit
import levels
import money
import player
import world

FEATURE = 'modes'
WHO = ('lucia', 'jason')
CAN_FAIL = (money.SaveError, fl.FeatureError, world.WorldError, jsonedit.PathError, KeyError, IndexError, TypeError, ValueError)
BARS = ('healthmax', 'staminamax', 'meleestaminamax', 'specialabilitymax')
NEW_GAME = {'lucia': (65, 65, 75, 50), 'jason': (85, 60, 75, 55)}

def _money(to):
    def step(b):
        ch = []
        for x in money.scan(b)['items']:
            v = to.get(x['kind'])
            v = x['max'] if v == 'max' else v
            if v is None or v == x['value'] or to[x['kind']] == 'max' and v < x['value']:
                continue
            ch.append({'inv': x['inv'], 'idx': x['idx'], 'value': x['value'], 'newValue': v})
        if not ch:
            return b, []
        b, log = money.patch(b, ch)
        return b, [dict(x, what='money') if x.get('what') == 'inventory' else x for x in log]
    return step

def _bars(values):
    return lambda b: growth.apply(b, {w: dict(zip(BARS, values[w])) for w in WHO})

def _levels(top):
    return lambda b: levels.apply(b, {w: {a: levels.CHAR_MAX[w][a] if top else 0 for a in ('muscle', 'cardio', 'focus')} for w in WHO})

def _vest_ready(b):
    can = [c['key'] for c in player.read(b)['characters'] if c['vest']['state'] == 'can_add']
    return player.apply(b, {w: {'vest': True} for w in can}) if can else (b, [])

def _vest_off(b):
    can = [c['key'] for c in player.read(b)['characters'] if c['vest'].get('canRemove')]
    return player.apply(b, {w: {'removeVest': True} for w in can}) if can else (b, [])

def _relationship(b):
    r = player.read(b)['relationship']
    if r.get('problem') and not r.get('maxed'):
        raise fl.FeatureError(r['problem'])
    return (b, []) if r['maxed'] or r['value'] >= r['cap'] else player.apply(b, {'relationship': r['cap']})

def _professional(b):
    ch = {}
    for c in player.read(b)['characters']:
        if c['profile'] is None:
            raise fl.FeatureError(c['attributesProblem'] or 'layout_changed')
        if c['profileTier'] != 'professional':
            ch[c['key']] = {'profileForce': True} if c['profileHeld'] else {'profile': player.PROFILES[0][2]}
    return player.apply(b, ch) if ch else (b, [])

MODES = {
    'tough': [('health', 'Health 250 and full armour', lambda b: world.apply(b, {'health': 250, 'armour': 'full'})),
              ('vest', 'Body armour kept ready', _vest_ready),
              ('bars', 'Health, stamina, melee and Focus bars at 100', _bars({w: (growth.MAX,) * 4 for w in WHO})),
              ('levels', 'Strength, cardio and Focus at the top level', _levels(True)),
              ('focus', 'Full Focus meter and skills at 99', lambda b: player.apply(b, {w: {'meter': 'full', 'skills': 99} for w in WHO}))],
    'broke': [('money', '$100 in each pocket and in the bank, no savings', _money({'bank': 100, 'cash': 100, 'savings': 0})),
              ('bars', 'The bars a new game starts with', _bars(NEW_GAME)),
              ('levels', 'Strength, cardio and Focus at the lowest level', _levels(False)),
              ('vest', 'No body armour', _vest_off),
              ('night', 'Health 50, half past nine at night', lambda b: world.apply(b, {'health': 50, 'time': {'hour': 21, 'minute': 30}}))],
    'rich': [('money', 'Bank and pockets full', _money({'bank': 'max', 'cash': 'max'})),
             ('love', 'The best relationship the story allows now', _relationship),
             ('profile', 'Professional profile for both', _professional),
             ('noon', 'Noon', lambda b: world.apply(b, {'time': {'hour': 12, 'minute': 0}}))],
}
PLACE = {'bank': 'BuckMe balance', 'cash': 'Pocket cash', 'savings': 'Family Savings'}
NAMES = {'tough': 'Unstoppable', 'broke': 'From nothing', 'rich': 'Living large'}

def run(b, steps):
    out = []
    for sid, what, fn in steps:
        try:
            new, log = fn(b)
        except CAN_FAIL:
            out.append((sid, what, 'cannot', []))
            continue
        out.append((sid, what, 'done' if new != b else 'already', [x for x in log if x.get('from') in (None, '') or x['from'] != x.get('to')]))
        b = new
    return b, out

def shown(steps):
    plain = lambda v: '' if isinstance(v, dict) else v
    return [{'id': i, 'what': w, 'state': st, 'changes': [{'label': x.get('label') or PLACE[x['kind']], 'from': plain(x['from']), 'to': plain(x['to'])}
                       for x in log if ('label' in x or x.get('kind') in PLACE) and 'from' in x and x['from'] != x.get('to')]}
            for i, w, st, log in steps]

def read(b, mode):
    return {'feature': FEATURE, 'mode': mode, 'risk': 'experimental', 'steps': shown(run(b, MODES[mode])[1])}

def apply(b, choice):
    if not isinstance(choice, dict) or set(choice) - {'experimental', 'mode'} or choice.get('experimental') is not True \
            or choice.get('mode') not in MODES:
        raise fl.FeatureError('bad_request')
    mode = choice['mode']
    out, steps = run(b, MODES[mode])
    if all(st == 'cannot' for _i, _w, st, _l in steps):
        raise fl.FeatureError('mode_nothing')
    log = []
    for sid, what, st, slog in steps:
        log += [dict(x, mode=mode) for x in slog]
        if st == 'cannot':
            log.append({'what': 'extras', 'step': sid, 'mode': mode, 'skipped': True, 'from': '', 'to': 'skipped',
                        'label': '%s: this save can’t take "%s", so it was left out' % (NAMES[mode], what)})
    return out, log
