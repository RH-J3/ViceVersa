# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import struct

import featurelib as fl
import garage as G

def apply(b, edit):
    if not isinstance(edit, dict) or set(edit) - {'experimental', 'cars'} or edit.get('experimental') is not True:
        raise fl.FeatureError('bad_request')
    cars = edit.get('cars')
    if not isinstance(cars, dict) or not cars or len(cars) > 8:
        raise fl.FeatureError('bad_request')
    names = {m['name'] for m in G.MODELS.values() if m.get('name')}
    s = fl.Save(b)
    v = G._view(s.text(G.SEC_INV))
    vt = s.text(G.SEC_VEH)
    old = fl.payload(vt, G.SEC_VEH)[G.K_RECORDS]
    state = G._car_specs(v, old)
    specs, log = [], []
    for key, name in cars.items():
        try:
            k = int(str(key), 16)
        except ValueError:
            raise fl.FeatureError('bad_request')
        hits = [r for r in v['vehicles'] if r['cols'][G.V_KEY] & G.M32 == k]
        if len(hits) != 1:
            raise fl.FeatureError('stale_item')
        st = state[hits[0]['guid']]
        if st['index'] is None or st['model'] is None or st['why'] not in (None, 'no_police_spec'):
            raise fl.FeatureError('read_only')
        own = G.MODELS[st['model']]['name']
        name = name or own
        if name not in names:
            raise fl.FeatureError('bad_request')
        raw = G._record_raw(old[st['index']])
        if raw is None or len(raw) < 24:
            raise fl.FeatureError('read_only')
        was, model = struct.unpack_from('<II', raw, 16)
        new = G.J(name + '_base_spec')
        if model != st['model']:
            raise fl.FeatureError('read_only')
        if was == new:
            continue
        specs.append({'index': st['index'], 'old': was, 'new': new})
        log.append({'what': 'extras', 'step': 'spec', 'experimental': True, 'tested': False,
                    'label': 'Spec test: %s' % G.model_label(st['model']), 'from': fl.hexid(was), 'to': '%s (%s)' % (fl.hexid(new), name)})
    if not specs:
        return b, []
    vt2, edited = G._write_record_edits(vt, old, [], [], specs=specs)
    if set(edited) != {x['index'] for x in specs}:
        raise fl.FeatureError('verify_failed')
    s.set_text(G.SEC_VEH, vt2)
    out = s.build()
    recs2 = fl.payload(fl.Save(out).text(G.SEC_VEH), G.SEC_VEH)[G.K_RECORDS]
    for x in specs:
        raw2 = G._record_raw(recs2[x['index']])
        raw1 = G._record_raw(old[x['index']])
        if raw2 is None or len(raw2) != len(raw1) or struct.unpack_from('<I', raw2, 16)[0] != x['new'] or raw2[:16] != raw1[:16] or raw2[20:] != raw1[20:]:
            raise fl.FeatureError('verify_failed')
    return out, log
