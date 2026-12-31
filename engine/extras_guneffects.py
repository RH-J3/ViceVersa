# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import re

import featurelib as fl
import gamenames
import guns as G

FEATURE = 'gunEffects'
ENDLESS, SILENT, NORMAL = 0x1282a261, 0xb09f49e3, 0
VALUES = {'endless': ENDLESS, 'silent': SILENT, 'normal': NORMAL}
WORDS = {ENDLESS: 'endless ammo', SILENT: 'silent, endless ammo', NORMAL: 'normal'}
TYPES = frozenset(('pistol', 'revolver', 'smg', 'assault_rifle', 'tactical_rifle', 'small_game_rifle', 'sniper_rifle', 'shotgun', 'machine_gun'))
LMG6 = fl.joaat('weaponspec_heavy_gpmg_default') & fl.M32
SEEN = {'endless': frozenset(fl.joaat('weaponspec_' + n) & fl.M32 for n in (
            'heavy_combatmg_default', 'sniper_heavy_default', 'pistol_fiftycal_default', 'smg_assault_default', 'autorifle_assault_default')),
        'silent': frozenset(fl.joaat('weaponspec_' + n) & fl.M32 for n in (
            'sniper_heavy_default', 'heavy_gpmg_default', 'pistol_polymer_default', 'smg_compact_default', 'autorifle_carbine_default',
            'sniper_service_default'))}
_GUID = re.compile(r'[0-9a-f]{16}')

def _guid(r):
    return '%016x' % (r['guid'] & 0xffffffffffffffff)

def _guns(inv, who):
    v, modes = G._view(inv, who), G._column(inv[G.K_WEAPONS][G.DAMAGE], False)
    return [(r, modes[r['pos']] & fl.M32) for r in v['rows']
            if r['list'] == 3 and r['slot'] != G.UNOWNED_SLOT and r['item'] != G.UNARMED and G._type(r['item']) in TYPES]

def _state(item, mode):
    if mode == ENDLESS and item == LMG6:
        return 'story'
    return next((k for k, v in VALUES.items() if v == mode), 'story')

def _offered(item):
    return ['silent'] if item == LMG6 else ['endless', 'silent']

def _name(h):
    label, kind, _spec = G._label_hash(h)
    return label or gamenames.text(h) or kind

def read(b):
    out, problem, invs = [], None, None
    try:
        _p, invs = G._inventories(fl.Save(b).text(G.SEC))
    except fl.FeatureError as e:
        problem = str(e)
    for who, name, nth in G.CHARACTERS:
        c = {'key': who, 'name': name, 'problem': problem, 'guns': []}
        if invs is not None:
            try:
                for r, mode in _guns(invs[nth], who):
                    st = _state(r['item'], mode)
                    can = [] if st == 'story' else _offered(r['item'])
                    c['guns'].append({'id': _guid(r), 'gun': fl.hexid(r['item']), 'label': _name(r['item']) or fl.hexid(r['item']), 'type': G._type(r['item']),
                                      'state': st, 'can': can, 'seen': [k for k in can if r['item'] in SEEN[k]]})
            except fl.FeatureError as e:
                c['problem'] = str(e)
        out.append(c)
    return {'feature': FEATURE, 'characters': out, 'risk': 'experimental'}

def _checked(choice):
    if not isinstance(choice, dict) or set(choice) - {'experimental', 'guns'} or choice.get('experimental') is not True:
        raise fl.FeatureError('bad_request')
    want = choice.get('guns')
    if not isinstance(want, dict) or not want or set(want) - set(G.NTH):
        raise fl.FeatureError('bad_request')
    for picks in want.values():
        if not isinstance(picks, dict) or not picks or not all(
                isinstance(k, str) and _GUID.fullmatch(k) and isinstance(v, str) and v in VALUES for k, v in picks.items()):
            raise fl.FeatureError('bad_request')
    return want

def _expected(doc, cells):
    _p, invs = doc
    for nth, pos, new in cells:
        invs[nth][G.K_WEAPONS][G.DAMAGE]['$data'][pos] = new
    return doc[0]

def apply(b, choice):
    want = _checked(choice)
    s = fl.Save(b)
    t = s.text(G.SEC)
    _p, invs = G._inventories(t)
    cells, log = [], []
    for who, picks in want.items():
        nth = G.NTH[who]
        rows = {_guid(r): (r, mode) for r, mode in _guns(invs[nth], who)}
        for guid, effect in picks.items():
            if guid not in rows:
                log.append({'what': 'extras', 'step': 'guneffects', 'skipped': 'removed', 'character': who,
                            'label': 'Skipped a gun effect on a gun this save doesn’t hold any more.'})
                continue
            r, mode = rows[guid]
            new, st = VALUES[effect], _state(r['item'], mode)
            if new == mode:
                continue
            if st == 'story' or effect != 'normal' and effect not in _offered(r['item']):
                raise fl.FeatureError('bad_request')
            vs, _ve = G._member_span(t, nth, G.K_WEAPONS)
            at = {k: a for k, a, _z in fl.members(t, vs)}[G.DAMAGE]
            old = G._column(invs[nth][G.K_WEAPONS][G.DAMAGE], False)[r['pos']]
            t = fl.typed_set(t, at, r['pos'], G._token(old), G._token(new))
            cells.append((nth, r['pos'], new))
            log.append({'what': 'extras', 'step': 'guneffects', 'experimental': True, 'character': who, 'from': WORDS[mode], 'to': WORDS[new],
                        'label': '%s (%s)' % (_name(r['item']) or 'Gun', G.NAME[who])})
    if not cells:
        return b, log
    s.set_text(G.SEC, t)
    out = s.build()
    s0, s2 = fl.Save(b), fl.Save(out)
    mine = s0.index(G.SEC)
    if len(s0.secs) != len(s2.secs) or any(x != y for i, (x, y) in enumerate(zip(s0.secs, s2.secs)) if i != mine) \
            or G._inventories(s2.text(G.SEC))[0] != _expected(G._inventories(s0.text(G.SEC)), cells):
        raise fl.FeatureError('verify_failed')
    return out, log
