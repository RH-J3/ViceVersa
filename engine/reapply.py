# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import compendium
import discovery
import challenges
import gyms
import activities
import robberies
import fencing
import activities2
import rangerewards
import hoops
import vehicles_compendium
import collectibles2 as collectibles
import checklist
import money
import savedit

FEATURE = 'reapply'

PICKS = {
    'bankjobs': ('robberies', {'lines': ['bankjobs'], 'vaults': 'large'}),
    'paydayloans': ('robberies', {'lines': ['paydayloans'], 'vaults': 'large'}),
    'smashngrabs': ('robberies', {'lines': ['smashngrabs'], 'vaults': 'large'}),
    'stickups': ('robberies', {'lines': ['stickups'], 'vaults': 'large'}),
    'vaults': ('robberies', {'lines': ['vaults'], 'vaults': 'large'}),
    'narcotics': ('fencing', {'lines': ['narcotics'], 'character': 'lucia'}),
    'jewelry': ('fencing', {'lines': ['jewelry'], 'character': 'lucia'}),
    'markedbills': ('fencing', {'lines': ['markedbills'], 'character': 'lucia'}),
    'vehiclesfenced': ('fencing', {'lines': ['vehicles'], 'character': 'lucia'}),
    'cardsets': ('collectibles', {'categories': ['cards'], 'card_items': 'skip', 'watch_items': 'skip'}),
    'magazines': ('collectibles', {'categories': ['magazines'], 'card_items': 'skip', 'watch_items': 'skip'}),
    'styles': ('collectibles', {'categories': ['watches'], 'card_items': 'skip', 'watch_items': 'skip'}),
    'meditation': ('activities', {'spots': 'all', 'character': 'lucia'}),
    'hoops': ('hoops', {'hoops': 'all', 'scored': True, 'county_counters': 'update'}),
    'vehicles': ('vehicles', {'count': 'min'}),
    'challenges': ('challenges', {'categories': 'all'}),
    'animals': ('compendium', {'groups': ['animals']}),
    'weapons': ('compendium', {'groups': ['weapons']}),
}
MEDAL_INT_LINES = ('racechallenges',)
ACTIVITY_LINES = ('races', 'racechallenges', 'shootingranges', 'videogames', 'pool', 'minigolf', 'drones', 'bret')
APPLY = {'compendium': compendium.apply, 'discovery': discovery.apply, 'challenges': challenges.apply, 'gyms': gyms.apply,
         'activities': activities.apply, 'robberies': robberies.apply, 'fencing': fencing.apply,
         'activities2': activities2.apply, 'hoops': hoops.apply, 'vehicles': vehicles_compendium.apply,
         'collectibles': collectibles.apply, 'rangeRewards': rangerewards.apply}

def _can_raise(line):
    old_silver = (line.get('medals') or {}).get('silver', 0) > 0 and line.get('counter', 0) > line.get('done', 0)
    return (line.get('belowGold') or 0) > 0 and line.get('counter', 0) >= line.get('of', 0) \
        and (line.get('confidence') == 'verified' or old_silver)

def activity_choice(line):
    conf = line.get('confidence')
    full = conf in ('verified', 'tested', 'experimental')
    return {'lines': [line['key']], 'level': {line['key']: 'full' if full else 'counter'}, 'unverified_ok': conf == 'experimental'}

def choice(key, act_lines=None):
    if key in PICKS:
        part, c = PICKS[key]
        return part, dict(c)
    if key in ACTIVITY_LINES:
        line = next((x for x in act_lines or [] if x.get('key') == key), None)
        if line is None or _can_raise(line):
            return None
        if key == 'bret':
            return 'activities2', {'lines': ['bret'], 'level': {'bret': 'counter'}, 'unverified_ok': True}
        if key in MEDAL_INT_LINES and line.get('belowGold') == 0 and (line.get('counter') or 0) >= (line.get('of') or 0):
            return 'activities2', {'lines': [key], 'level': {key: 'full'}, 'unverified_ok': True}
        return 'activities2', activity_choice(line)
    return None

def _changes(b, part, pick):
    try:
        nb, log = APPLY[part](b, pick)
    except (money.SaveError, KeyError, ValueError, TypeError, IndexError):
        return 0
    return (len(log) or 1) if nb != b else 0

def stunts_choice(b, stunts=None):
    sec = savedit.section(b, money.SEC_STAT)
    groups = (stunts or savedit.stunts(sec))['groups']
    ids = [g['id'] for g in groups if g['count'] and g['done'] >= g['count']]
    if not ids:
        return [], 0
    n = len(savedit.stunt_edits(sec, ids))
    cats = [savedit.STUNT_DISCOVERY[i] for g in ids for i in savedit.STUNT_DISCOVERY_IDS.get(g, ())]
    n += _changes(b, 'discovery', {'categories': cats, 'allow_stunt': True})
    return ids, n

def stunt_ticks_choice(b, stunts=None):
    sec = savedit.section(b, money.SEC_STAT)
    groups = (stunts or savedit.stunts(sec))['groups']
    ids = [g['id'] for g in groups if g.get('extraOption') and g['count'] and g['done'] >= g['count'] and g.get('markedUnticked')]
    if not ids:
        return None, 0
    pick = {'groups': ids, 'options': {savedit.STUNT_EXTRA_OPTION[i]: True for i in ids}}
    return pick, len(savedit.stunt_edits(sec, ids, pick['options']))

def check(b, parts=None):
    parts = parts or {}
    ck = parts.get('checklist') or checklist.read(b, items=False)
    act = parts.get('activities2')
    out = {}
    for line in ck.get('lines') or []:
        key = line.get('key')
        if not (line.get('done') or (line.get('percent') or 0) >= 100):
            continue
        if key == 'stunts':
            ids, n = stunts_choice(b, parts.get('stunts'))
            if n:
                out[key] = {'part': 'stunts', 'choice': {'groups': ids}, 'changes': n}
            continue
        if key in ACTIVITY_LINES and act is None:
            try:
                act = activities2.read(b)
            except Exception:
                act = {'lines': []}
        c = choice(key, (act or {}).get('lines'))
        if not c:
            continue
        n = _changes(b, *c)
        if n:
            out[key] = {'part': c[0], 'choice': c[1], 'changes': n}
    try:
        pick, n = stunt_ticks_choice(b, parts.get('stunts'))
    except (money.SaveError, KeyError, ValueError, TypeError, IndexError):
        pick, n = None, 0
    if n:
        out['stuntTicks'] = {'part': 'stunts', 'choice': pick, 'changes': n}
    rr = parts.get('rangeRewards')
    if rr is None:
        try:
            rr = rangerewards.read(b)
        except Exception:
            rr = {}
    if rr.get('canGive'):
        n = _changes(b, 'rangeRewards', dict(rangerewards.PICK))
        if n:
            out['rangeRewards'] = {'part': 'rangeRewards', 'choice': dict(rangerewards.PICK), 'changes': n}
    return out
