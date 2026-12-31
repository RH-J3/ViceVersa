# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json

import featurelib as fl
import heistprep

FEATURE = 'season'
SEC = 0x765fb4e3
CODE = '$0x7a47cb05'
K_SEASON, K_CYCLE = '$0xd0186cd3', '$0x48981adb'
WINTER, SPRING, SUMMER, AUTUMN = 0x3eac282a, 0x6a4fdbc9, 0x91f6d955, 0x6c51f409
SEASONS = {
    'ch1': (WINTER, 0xd74c17e3),
    'ch2': (SPRING, 0x011cfbc6),
    'ch3': (SPRING, 0x6f9d6d8a),
    'ch4': (SUMMER, 0x968b63d3),
    'ch4late': (SUMMER, 0xe402eeea),
    'ch5': (AUTUMN, 0xb0f34e0c),
}
LABELS = {'ch1': 'Chapter 1, winter', 'ch2': 'Chapter 2, spring', 'ch3': 'Chapter 3, spring',
          'ch4': 'Chapter 4, summer', 'ch4late': 'Later in chapter 4, summer', 'ch5': 'Chapter 5 and after the story, autumn'}

def _find(t):
    s, _ = fl.walk(t, CODE, fl.key(SEC))
    out = {}
    for k in (K_SEASON, K_CYCLE):
        a, e = fl.member(t, s, k)
        if not t[a:e].isdigit():
            raise fl.FeatureError('layout_changed')
        out[k] = (int(t[a:e]), (a, e))
    return out

def _id(pair):
    return next((k for k, v in SEASONS.items() if v == pair), None)

def read(b):
    try:
        f = _find(fl.Save(b).text(SEC))
    except (fl.money.SaveError, ValueError, KeyError, IndexError):
        return {'feature': FEATURE, 'now': None, 'seasons': [], 'problem': 'layout_changed', 'risk': 'experimental'}
    return {'feature': FEATURE, 'now': _id((f[K_SEASON][0], f[K_CYCLE][0])),
            'seasons': [{'id': k, 'label': LABELS[k]} for k in SEASONS], 'risk': 'experimental'}

def apply(b, choice):
    if not isinstance(choice, str) or choice not in SEASONS:
        raise fl.FeatureError('bad_request')
    s = fl.Save(b)
    before = s.text(SEC)
    f = _find(before)
    old = (f[K_SEASON][0], f[K_CYCLE][0])
    new = SEASONS[choice]
    if old == new:
        return b, []
    t = before
    for (vs, ve), v in sorted(((f[k][1], v) for k, v in zip((K_SEASON, K_CYCLE), new)), reverse=True):
        t = t[:vs] + b'%d' % v + t[ve:]
    d0, d1 = json.loads(before), json.loads(t)
    row = d0[CODE][fl.key(SEC)]
    row[K_SEASON], row[K_CYCLE] = new
    if d0 != d1:
        raise fl.FeatureError('verify_failed')
    s.set_text(SEC, t)
    out = s.build()
    heistprep._others_unchanged(b, out, SEC, t)
    return out, [{'what': 'world', 'label': 'Season and colours', 'from': LABELS.get(_id(old), 'not known'), 'to': LABELS[choice]}]
