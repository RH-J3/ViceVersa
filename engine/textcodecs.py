# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import codecs
import importlib

NAMES = {'ascii': 'ascii', 'latin_1': 'latin_1', 'cp437': 'cp437', 'idna': 'idna', 'utf_8': 'utf_8', 'utf_8_sig': 'utf_8_sig',
         'utf_16_le': 'utf_16_le'}

def _again(name):
    module = NAMES.get(name.lower().replace('-', '_').replace(' ', '_'))
    if module is None:
        return None
    try:
        importlib.invalidate_caches()
        return importlib.import_module('encodings.' + module).getregentry()
    except Exception as exc:
        print('Python could not load its %s codec: %r' % (module, exc), flush=True)
        return None

def load():
    missing = []
    for name in NAMES:
        try:
            codecs.lookup(name)
        except LookupError:
            missing.append(name)
    return missing

codecs.register(_again)
MISSING = load()
