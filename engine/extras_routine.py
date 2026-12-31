# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import consumables
import extras_cooldowns
import extras_guneffects as gunfx
import extras_modes as modes
import extras_needs
import featurelib as fl
import garage as g
import money
import player
import savedit
import vehstats
import world

FEATURE = 'routine'
NAME = 'My routine'

def _each(b, parts):
    log, refused = [], None
    for fn in parts:
        try:
            b, l = fn(b)
            log += l
        except modes.CAN_FAIL as e:
            refused, parts = e, [p for p in parts if p is not fn]
    if refused is not None and not parts:
        raise refused
    return b, log

def _ammo(b):
    rows = savedit.ammo(savedit.section(b, money.SEC_INV))
    if not rows:
        raise fl.FeatureError('stale_item')
    ch = [{'inv': a['inv'], 'idx': a['idx'], 'value': a['value'], 'newValue': a['full']} for a in rows if a['full'] and a['value'] < a['full']]
    return savedit.apply(b, {'ammo': ch}) if ch else (b, [])

def _items(b):
    return _each(b, [lambda b, w=w: consumables.apply(b, {w: 'all'}) for w in modes.WHO])

def _focus(b):
    return _each(b, [lambda b, w=w: player.apply(b, {w: {'meter': 'full'}}) for w in modes.WHO])

def _needs(b):
    return _each(b, [lambda b, w=w: extras_needs.apply(b, {w: True}) for w in modes.WHO])

def _cars(b):
    s = fl.Save(b)
    keys = [r['cols'][g.V_KEY] & fl.M32 for r in g._view(s.text(g.SEC_INV))['vehicles']]
    out, ids = [], []
    for rec in fl.payload(s.text(g.SEC_VEH), g.SEC_VEH)[g.K_RECORDS]:
        raw = g._record_raw(rec)
        ids.append(rec[g.K_REC_ID] & fl.M32)
        if raw is not None and vehstats.condition(raw, g.record_tlvs(raw)) is not None:
            out.append(ids[-1])
    cars = [{'key': k, 'repair': True, 'refuel': True, 'clean': True} for k in out if keys.count(k) == 1 and ids.count(k) == 1]
    if not cars:
        return b, []
    try:
        return g._apply_condition(b, cars)
    except fl.FeatureError:
        return _each(b, [lambda b, c=c: g._apply_condition(b, [c]) for c in cars])

def _cash(b):
    if not any(x['kind'] == 'cash' for x in money.scan(b)['items']):
        raise fl.FeatureError('stale_item')
    return modes._money({'cash': 'max'})(b)

def _waits(b):
    return extras_cooldowns.apply(b, {'experimental': True, 'groups': 'all'})

def _gunfx(b):
    want = {}
    for c in gunfx.read(b)['characters']:
        if c['problem']:
            raise fl.FeatureError(c['problem'])
        picks = {x['id']: 'silent' if 'silent' in x['seen'] else 'endless' for x in c['guns'] if x['state'] == 'normal' and x['seen']}
        if picks:
            want[c['key']] = picks
    return gunfx.apply(b, {'experimental': True, 'guns': want}) if want else (b, [])

STEPS = [('ammo', 'Full ammo for the guns they carry', _ammo),
         ('items', 'Full snacks, first aid and other consumables', _items),
         ('health', 'Health 250 and full armour', lambda b: world.apply(b, {'health': world.HEALTH_MAX, 'armour': 'full'})),
         ('vest', 'Body armour kept ready', modes._vest_ready),
         ('focus', 'Full Focus meter', _focus),
         ('needs', 'No hunger or tiredness', _needs),
         ('cars', 'Cars repaired, full tank and clean', _cars),
         ('cash', 'Full pockets', _cash),
         ('waits', 'Robbery and gang places ready again', _waits),
         ('gunfx', 'Silent guns and endless ammo', _gunfx),
         ('morning', 'Eight in the morning', lambda b: world.apply(b, {'time': {'hour': 8, 'minute': 0}}))]
IDS = tuple(s[0] for s in STEPS)

def read(b, *ids):
    return {'feature': FEATURE, 'risk': 'experimental', 'steps': [modes.shown(modes.run(b, [s])[1])[0] for s in STEPS if s[0] in (ids or IDS)]}

def apply(b, choice):
    ids = choice.get('steps') if isinstance(choice, dict) and not set(choice) - {'experimental', 'steps'} else None
    if not isinstance(ids, list) or not ids or choice.get('experimental') is not True or not all(isinstance(i, str) for i in ids) \
            or set(ids) - set(IDS):
        raise fl.FeatureError('bad_request')
    out, steps = modes.run(b, [s for s in STEPS if s[0] in ids])
    if all(st == 'cannot' for _i, _w, st, _l in steps):
        raise fl.FeatureError('routine_nothing')
    log = []
    for sid, what, st, slog in steps:
        log += [dict(x, routine=sid) for x in slog]
        if st == 'cannot':
            log.append({'what': 'extras', 'step': 'routine', 'routine': sid, 'skipped': True, 'from': '', 'to': 'skipped',
                        'label': '%s: this save can’t take "%s", so it was left out' % (NAME, what)})
    return out, log
