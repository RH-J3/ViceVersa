# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import extras_scan
import money

SECTIONS = [(0x765fb4e3, 'world', 'Clock, date and season (SimpleVariables)'),
            (0x930cf081, 'temper', 'Time in each mood (ScriptTemperament)'),
            (0x138c815f, 'law', 'Police (ScriptLaw)'),
            (0xdd2f5bec, 'fence', 'Fences (ScriptFence)'),
            (0x7459c1a4, 'shops', 'Shops (ScriptShops)'),
            (0x82d20a80, 'timers', 'Story waits (ScriptCachedTimer)'),
            (0xec2a7ce9, 'spawn', 'Last spot (ScriptInitialSpawn)'),
            (0xe20d2759, 'outfits', 'Story outfits (ScriptOutfits)'),
            (0x20c37cf5, 'appearance', 'Appearance director (ScriptAppearanceDirector)')]
MAX_LEAVES = 600
MAX_ARRAY = 24

def read(b):
    ents, secs, _, _, _ = money._load(b)
    out = []
    for h, sid, name in SECTIONS:
        try:
            txt = secs[money._sec(ents, h)]
        except Exception:
            out.append({'id': sid, 'section': '%08x' % h, 'name': name, 'missing': True})
            continue
        try:
            leaves = extras_scan.leaves(txt, MAX_LEAVES, MAX_ARRAY, skip=2, means=True)
        except Exception as e:
            out.append({'id': sid, 'section': '%08x' % h, 'name': name, 'problem': type(e).__name__})
            continue
        out.append({'id': sid, 'section': '%08x' % h, 'name': name, 'size': len(txt), 'leaves': leaves,
                    'cut': len(leaves) >= MAX_LEAVES})
    return {'feature': 'extrasScout', 'sections': out}
