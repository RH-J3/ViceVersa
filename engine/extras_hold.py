# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import featurelib as fl
import player as P

FEATURE = 'relHold'
FULL = P.REL_LEVELS[0][0]

def read_rel(b):
    t = fl.Save(b).text(P.CHAR)
    return P._relationship(t, P._root(t))[0]

def apply(b, choice):
    if not isinstance(choice, dict) or set(choice) != {'on'} or type(choice['on']) is not bool:
        raise fl.FeatureError('bad_request')
    on = choice['on']
    s = fl.Save(b)
    t0 = t = s.text(P.CHAR)
    root = P._root(t)
    rel, _ = P._relationship(t, root)
    want = dict(rel, locked=on)
    if on:
        if rel['disabled']:
            raise fl.FeatureError('relationship_disabled')
        if rel['cap'] < FULL:
            raise fl.FeatureError('hold_early')
        want['value'] = max(rel['cap'], rel['value'])
        want['level'] = P.rel_level(want['value'], rel['level'])
    if want == rel:
        return b, []
    spans = [(root[k], b'%d' % want[n]) for k, n in ((P.K_REL, 'value'), (P.K_REL_LEVEL, 'level')) if want[n] != rel[n]]
    if want['locked'] != rel['locked']:
        spans.append((root[P.K_REL_LOCKED], b'true' if on else b'false'))
    for (vs, ve), new in sorted(spans, reverse=True):
        t = t[:vs] + new + t[ve:]
    s.set_text(P.CHAR, t)
    out = s.build()
    s0, s2 = fl.Save(b), fl.Save(out)
    mine = s0.index(P.CHAR)
    if (read_rel(out) != want or s2.text(P.CHAR) != t or len(s0.secs) != len(s2.secs)
            or any(x != y for i, (x, y) in enumerate(zip(s0.secs, s2.secs)) if i != mine)):
        raise fl.FeatureError('verify_failed')
    return out, [{'what': 'world', 'feature': FEATURE, 'experimental': True, 'label': 'Relationship held at 4 of 4',
                  'from': 'on' if rel['locked'] else 'off', 'to': 'on' if on else 'off', 'score': want['value']}]
