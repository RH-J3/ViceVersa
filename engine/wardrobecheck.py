# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import guns
import items
import itemcatalog
import struct

import featurelib as fl
import money

MIN_GARMENTS = 5
HELD = 0.9
CLOTHING = frozenset(e['id'] for e in itemcatalog.ITEMS if e['k'] == 'clothing')
WHO = tuple(k for k, _, _ in guns.CHARACTERS)

def added(edits):
    out = {w: set() for w in WHO}
    choice = (edits or {}).get('items') if isinstance(edits, dict) else None
    adds = choice.get('add') if isinstance(choice, dict) else None
    for e in adds if isinstance(adds, list) else ():
        if not isinstance(e, dict) or e.get('owner') not in out or e.get('gun') is not None:
            continue
        try:
            h = items._hex(e.get('item'))
        except (ValueError, TypeError, AttributeError, fl.FeatureError):
            continue
        if '%08x' % h in CLOTHING:
            out[e['owner']].add(h)
    return out

def total(garments):
    return sum(len(v) for v in garments.values())

def _have(b):
    try:
        _, invs = guns._inventories(fl.Save(b).text(money.SEC_INV))
        return {who: items._State(invs[nth], who).have for who, _, nth in guns.CHARACTERS}
    except (fl.FeatureError, money.SaveError, struct.error, ValueError, KeyError, TypeError, IndexError):
        return None

def owned(b, garments):
    have = _have(b)
    return None if have is None else {w: len((garments.get(w) or set()) & have[w]) for w in WHO}

def given(edits, before=None, after=None):
    asked = added(edits)
    old, new = (_have(before) if before else None), (_have(after) if after else None)
    if old is None or new is None:
        return asked
    return {w: {g for g in asked[w] if g in new[w] and g not in old[w]} for w in WHO}

def holds(counts, garments):
    if counts is None:
        return False
    return all(counts[w] >= HELD * len(garments[w]) for w in garments if garments[w])

def check(earlier, saves, incomplete=False):
    out = {'status': None, 'file': None, 'download': None, 'garments': 0, 'holding': []}
    if not earlier or total(earlier.get('garments') or {}) < MIN_GARMENTS:
        return out
    g = earlier['garments']
    out.update(file=earlier['file'], download=earlier['download'], garments=total(g))
    for file, data in saves:
        try:
            b = data() if callable(data) else data
        except OSError:
            incomplete = True
            continue
        counts = owned(b, g)
        if counts is None:
            incomplete = True
        elif holds(counts, g):
            out['holding'].append(file)
    out['status'] = ('present' if earlier['file'] in out['holding'] else 'elsewhere' if out['holding']
                     else 'unchecked' if incomplete else 'missing')
    return out
