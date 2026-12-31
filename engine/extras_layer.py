# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.

from extras_origins import IMG_ORIGINS

import bodyparts
import extras_challenge
import extras_clock
import extras_cooldowns
import extras_guard
import extras_guneffects
import extras_missables
import extras_modes
import extras_radio
import extras_routine
import extras_scout
import extras_spec
import extras_standouts
import extras_tough
import extras_vault

READERS = {'clock': extras_clock.read, 'deep': extras_clock.deep, 'cooldowns': extras_cooldowns.read, 'scout': extras_scout.read, 'tough': extras_tough.read,
           'summary': extras_vault.summary, 'missables': extras_missables.read, 'standouts': extras_standouts.read, 'bodyparts': bodyparts.read,
           'radio': extras_radio.read, 'guard': extras_guard.read, 'guneffects': extras_guneffects.read, 'routine': extras_routine.read, **{'mode-' + m: (lambda b, m=m: extras_modes.read(b, m)) for m in extras_modes.MODES},
           **{'routine-' + i: (lambda b, i=i: extras_routine.read(b, i)) for i in extras_routine.IDS}}
WRITERS = {'cooldowns': extras_cooldowns.apply, 'clock': extras_clock.apply, 'tough': extras_tough.apply, 'spec': extras_spec.apply, 'missables': extras_missables.apply, 'standouts': extras_standouts.apply, 'bodyparts': bodyparts.apply, 'radio': extras_radio.apply, 'modes': extras_modes.apply,
           'routine': extras_routine.apply, 'challenge': extras_challenge.apply, 'guneffects': extras_guneffects.apply}

class LayerError(Exception):
    pass

def read(what, b):
    fn = READERS.get(what)
    if fn is None:
        raise LayerError('bad_request')
    return fn(b)

def apply(b, edits):
    if not isinstance(edits, dict) or set(edits) - set(WRITERS):
        raise LayerError('bad_request')
    log = []
    for k in WRITERS:
        if edits.get(k):
            b, l = WRITERS[k](b, edits[k])
            log += l
    return b, log
