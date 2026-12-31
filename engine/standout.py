# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.

import json
from pathlib import Path
import sys
import zlib

from money import joaat
import garagelooks
import garagemods
import garagevariants
import standoutdata
import standoutplayers

RECIPES = {**standoutdata.RECIPES, **standoutplayers.REPLACED}

ART = Path(getattr(sys, 'vv_live', None) or getattr(sys, '_MEIPASS', None) or Path(__file__).resolve().parents[1]) / 'ui' / 'art' / 'standouts'
PLATES = {}
TRACKER_PARTS = frozenset({0x3a402c7e, 0x499debec, 0x6cfddd3e, 0xbcd8a25f})
TRACKER_ITEMS = frozenset({0x24532939, 0x2650b00f})
CONFIG_LOOKS = {**garagelooks.LOOKS, **garagevariants.LOOKS}
GAME = {**garagevariants.STANDOUTS, **standoutplayers.ADDED}
CALLED = garagevariants.CALLED
MISSION = garagevariants.MISSION
ALL = {**RECIPES, **CONFIG_LOOKS, **GAME, **CALLED, **MISSION}
BY_PRESET = {preset: (model, preset) for model, preset in ALL}

def recipe(model, preset):
    k = (model, preset)
    return RECIPES.get(k) or CONFIG_LOOKS.get(k) or GAME.get(k) or CALLED.get(k) or MISSION.get(k)

def offered():
    return [*RECIPES.items(), *CONFIG_LOOKS.items(), *GAME.items(), *CALLED.items(), *MISSION.items()]

def config(model, preset):
    c = garagelooks.CONFIG.get((model, preset))
    return c if c is not None else garagevariants.CONFIG.get((model, preset))

def kind(model, preset):
    k = (model, preset)
    return ('standout' if k in RECIPES else 'look' if k in CONFIG_LOOKS else 'called' if k in CALLED
            else 'mission' if k in MISSION else 'game')

def called(model, preset):
    return (model, preset) in CALLED

def mission(model, preset):
    k = (model, preset)
    return (garagevariants.MODEL3D[k], garagevariants.DROPPED[k]) if k in MISSION else None

def _liveries():
    shared = set(garagemods.words(garagemods.LOOSE['livery']))
    seen, cars = {}, {}
    for (model, _preset), r in [*RECIPES.items(), *GAME.items()]:
        own = garagemods.slots(model).get('livery')
        for w in r.get('parts') or ():
            if own and w in shared and w not in own['options']:
                seen.setdefault(model, {}).setdefault(w, []).append(r['name'])
                cars.setdefault(w, []).append(r['name'])
    twice = {w for ws in seen.values() for w, names in ws.items() if len(names) > 1}
    out = {}
    for model, ws in seen.items():
        got = {w: ' / '.join(cars[w]) for w in ws if w not in twice}
        if got:
            out[model] = got
    return out

LIVERIES = _liveries()

def liveries(model):
    return LIVERIES.get(model) or {}

def note(model, preset):
    return garagevariants.NOTE.get((model, preset))

def tracker_slot(model):
    return joaat(f'slotid_vmod_{model}_base_tracker')

def checksum(model, preset, recipe):
    values = (model, preset, recipe['spec'], recipe['item'], recipe['saved_preset'], recipe['parts'], recipe['children'])
    return zlib.crc32(json.dumps(values, separators=(',', ':')).encode('ascii'))

WRONG_FACING_CAPTURES = frozenset({
    (0xd3be5f0c, 0x9cf77514),
    (0x0bba2261, 0x0f7cea84),
})
OLD_CAPTURES = frozenset({
    (0xba5334ac, 0x842a9a8f),
    (0x3e3d1f59, 0x9f91b4b6),
    (0x4ee74355, 0xc40c688d),
    (0x831a21d5, 0xdcad3f31),
    (0x462fe277, 0xbea54383),
})

def picture(model, preset):
    if (model, preset) in WRONG_FACING_CAPTURES or (model, preset) in OLD_CAPTURES:
        return None
    name = '%08x-%08x.webp' % (model, preset)
    return name if (ART / name).is_file() else None
