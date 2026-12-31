# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
# Station data from Vice Custom by NexusRisen (https://github.com/NexusRisen/Vice-Custom, GPL-3.0).
import re

import featurelib as fl
import garage as g

FEATURE = 'carRadio'
KEYS = (('radio_emotion', 'Emotion 98.3', True), ('radio_flash_fm', 'Flash FM', True), ('radio_v_rock', 'V-Rock', True),
        ('radio_vice_city_fm', 'Vice City FM', True), ('radio_vcrr', 'VCRR', True), ('radio_the_chamber', 'The Chamber 106.6', True),
        ('radio_dirty_south_classics', 'Dirty South Classics', True), ('radio_circoloco', 'CircoLoco Records Radio', True),
        ('radio_cocoteo_fm', 'Cocoteo FM', True), ('radio_gloriana_blues_radio', 'Gloriana Blues Radio', True),
        ('radio_media_player', 'Media Player', True),
        ('radio_afrobank_fm', 'AfroBank FM', False), ('radio_back_country', 'Back Country Radio', False),
        ('radio_honey_fm', 'Honey FM', False), ('radio_kaleidoscope_fm', 'Kaleidoscope FM', False),
        ('radio_leonida_jazz_radio', 'Leonida Jazz Radio', False), ('radio_mud_club', 'Mud Club', False),
        ('radio_la_ola', 'Radio La Ola', False), ('radio_on_u', 'Radio On-U', False), ('radio_stockyard_fm', 'Stockyard FM', False),
        ('radio_symphony_fm', 'Symphony FM', False), ('radio_the_vault', 'The Vault Radio', False), ('radio_the_wipe', 'The Wipe', False),
        ('radio_wktt', 'WKTT', False), ('radio_wwfm', 'Worldwide FM', False))
STATIONS = {fl.joaat(k) & fl.M32: name for k, name, _ in KEYS}
TRIED = {fl.joaat(k) & fl.M32 for k, _, t in KEYS if t}
NONE = 0
_GUID, _HASH = re.compile(r'[0-9a-f]{16}'), re.compile(r'[0-9a-f]{8}')

def _name(h):
    return 'none' if h == NONE else STATIONS.get(h, fl.hexid(h))

def _rows(v):
    return [r for r in v['rows'] if r['list'] == 2]

def _guid(r):
    return '%016x' % (r['guid'] & g.M64)

def read(b):
    cars, problem = {}, None
    try:
        cars = {_guid(r): fl.hexid(r['cols'][g.V_RADIO] & fl.M32) for r in _rows(g._view(fl.Save(b).text(g.SEC_INV)))}
    except fl.FeatureError as e:
        problem = str(e)
    return {'feature': FEATURE, 'cars': cars, 'problem': problem, 'risk': 'experimental',
            'stations': [{'id': fl.hexid(h), 'name': n, 'tried': h in TRIED} for h, n in STATIONS.items()]}

def _checked(choice):
    if not isinstance(choice, dict) or set(choice) - {'experimental', 'cars'} or choice.get('experimental') is not True:
        raise fl.FeatureError('bad_request')
    cars, out = choice.get('cars'), {}
    if not isinstance(cars, dict) or not cars:
        raise fl.FeatureError('bad_request')
    for guid, st in cars.items():
        if not (isinstance(st, str) and _GUID.fullmatch(guid) and _HASH.fullmatch(st)):
            raise fl.FeatureError('bad_request')
        out[guid] = int(st, 16)
        if out[guid] != NONE and out[guid] not in STATIONS:
            raise fl.FeatureError('bad_request')
    return out

def _shape(v, want=None):
    rows = [(r['list'], r['guid'], r['parent_guid'], r['item'], r['slot'], r.get('qty'), r.get('eq'),
             {**r['cols'], **({g.V_RADIO: want[r['guid']]} if want and r['guid'] in want else {})} if r['list'] == 2 else None)
            for r in v['rows']]
    return rows, v['items'], v['parents']

def apply(b, choice):
    cars = _checked(choice)
    s = fl.Save(b)
    t = s.text(g.SEC_INV)
    v = g._view(t)
    at = {_guid(r): r for r in _rows(v)}
    names = {m['item']: g.model_label(m['hash']) for m in g.MODELS.values()}
    want, log = {}, []
    for guid, h in cars.items():
        r = at.get(guid)
        if r is None:
            log.append({'what': 'extras', 'step': 'radio', 'skipped': 'removed',
                        'label': 'Skipped a radio station on a car this save also removes.'})
            continue
        old, new = r['cols'][g.V_RADIO], g._s32(h)
        if old == new:
            continue
        vs = t.index(b'"%s":' % g.K_VEH.encode(), g.money._main(t, 0)) + len(g.K_VEH) + 3
        cols = {k: a for k, a, _z in fl.members(t, vs)}
        t = fl.typed_set(t, cols[g.V_RADIO], r['pos'], g._tok(old), g._tok(new))
        want[r['guid']] = new
        log.append({'what': 'extras', 'step': 'radio', 'experimental': True, 'from': _name(old & fl.M32), 'to': _name(h),
                    'label': 'Car radio (%s)' % names.get(r['item'], 'car')})
    if not want:
        return b, log
    s.set_text(g.SEC_INV, t)
    out = s.build()
    s0, s2 = fl.Save(b), fl.Save(out)
    mine = s0.index(g.SEC_INV)
    if len(s0.secs) != len(s2.secs) or any(x != y for i, (x, y) in enumerate(zip(s0.secs, s2.secs)) if i != mine) \
            or _shape(g._view(s2.text(g.SEC_INV))) != _shape(v, want):
        raise fl.FeatureError('verify_failed')
    return out, log
