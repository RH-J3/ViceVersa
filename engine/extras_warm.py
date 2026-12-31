# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import importlib
import os
import sys
import threading
import time

QUIET = 0.25
_LAST = [0.0]
_PAGE = threading.Event()
DONE = threading.Event()

MODULES = ('featurelib', 'guns', 'items', 'barber', 'charlooks', 'charlookshash', 'npcoutfits', 'equip', 'outfits', 'outfiteditor',
           'garagemods', 'garage', 'invrepair', 'vehicleshare', 'compendium', 'collectibles2', 'checklist', 'storyfixes', 'encounters',
           'extras_layer', 'npcwear', 'npcdress', 'givetools', 'weaponunlocks', 'rangerewards', 'levels', 'growth', 'teleport', 'fog',
           'savebrowse', 'progexport', 'hashnames', 'mmchar', 'playerpieces', 'npctattoolist', 'trophydata')

def _call(mod, *names):
    m = importlib.import_module(mod)
    for n in names:
        fn = getattr(m, n, None)
        if fn is not None:
            fn()

STEPS = [(m,) for m in MODULES] + [
    ('hashnames', '_table'), ('garage', '_swap_index'), ('garage', '_standout_cards'), ('invrepair', '_vmod_slots'), ('vehicleshare', '_body_index'),
    ('charlookshash', '_index'), ('charlooks', 'generated'), ('outfits', 'trunk_ids', 'mask_ids', 'armour_ids'),
    ('mmchar', '_catalogue'), ('npctattoolist', 'read')]

def seen(path):
    _LAST[0] = time.monotonic()
    if path == '/':
        _PAGE.set()

def _run():
    _PAGE.wait()
    for step in STEPS:
        while time.monotonic() - _LAST[0] < QUIET:
            time.sleep(0.05)
        try:
            _call(*step)
        except Exception:
            pass
    DONE.set()

def start():
    if os.environ.get('VV_WARM') == '0' or os.environ.get('VV_FAST') == '0':
        return
    if sys.getswitchinterval() > 0.001:
        sys.setswitchinterval(0.001)
    threading.Thread(target=_run, name='warm', daemon=True).start()
