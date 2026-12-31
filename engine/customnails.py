# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json
from functools import lru_cache

import charlooks as L
import items
import npcpiecedata as NP
import npcweardata

PARTS = ('fingernails', 'toenails')
CATEGORIES = {'b7f3eca1': 'fingernails', '2f8556cd': 'fingernails', 'c97c0c01': 'fingernails', 'c9469a2b': 'toenails'}
SALON = {'nail_polish': 'fingernails', 'toenail_polish': 'toenails'}
NATURAL_TOENAIL = '70dae552'
MODELS = ('fingernailsbeauty_fr1_002', 'fingernailsbeauty_fr1_001', 'fingernailsbeauty_fr1_000',
          'fingernailsnatural_fr1_001', 'fingernailsnatural_fr1_000', 'toenailsnatural_fr1_000')
SEEN = {'1060aa2d': 'Long, zebra', '301cb368': 'Long, white', '7364c788': 'White'}

def _entry(kit):
    e = L.CUSTOM_CACHE.get(kit)
    try:
        return json.loads(e) if e is not None else {}
    except ValueError:
        return {}

@lru_cache(maxsize=None)
def part_of(kit):
    cat = (getattr(L.CUSTOM_CACHE, 'category', None) or (lambda k: str((_entry(k).get('$0xb53667be') or {}).get('$data', ''))[2:]))(kit) or ''
    cat = cat.lower()
    if cat in CATEGORIES:
        return CATEGORIES[cat]
    try:
        return SALON.get((items.ITEMS.get(int(kit, 16)) or {}).get('k'))
    except ValueError:
        return None

def _model_id(kit):
    m = getattr(L.CUSTOM_CACHE, 'nail_model', lambda k: None)(kit)
    if m is not None:
        return m if int(m, 16) else None
    try:
        v = _entry(kit)['$0xebacf18c'][0]['$0xe7cb9e1b']['$0x41acf8eb']['$data']
        return v if int(v, 16) else None
    except (KeyError, IndexError, TypeError, ValueError):
        return None

@lru_cache(maxsize=1)
def _models():
    out = {}
    for k, d in NP.PIECES.items():
        if 'nails' in d[0] and part_of(k) and _model_id(k):
            out[_model_id(k)] = d[0]
    return out

def model_of(kit):
    return _models().get(_model_id(kit)) if part_of(kit) else None

def for_lucia(kit):
    return model_of(kit) in MODELS

@lru_cache(maxsize=1)
def choices():
    out = []
    for k, d in npcweardata.WEAR_PIECES.items():
        if d.get('who') != 'lucia' or not for_lucia(k):
            continue
        label = d['label']
        name = label[label.index('(worn by ') + 9:-1] if '(worn by ' in label else 'NPC'
        out.append([k, part_of(k), model_of(k), SEEN.get(k, ''), name])
    out.sort(key=lambda x: (PARTS.index(x[1]), MODELS.index(x[2]), not x[3], x[4] or '~', x[0]))
    return out
