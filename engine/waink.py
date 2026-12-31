# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
# Spot names, scan numbers and map markers by Chockfreak (https://github.com/Chockfreak) and Data-Spirit
# (https://github.com/Data-Spirit), GPL-3.0.
import collectibles2 as c2
import discovery
import featurelib as fl

FEATURE = 'waink'
MAP = 0xa452f0bf
MAP_BITS = 122
LINE, LINE_MAX = 'wainklocations', 100.0
SEA_LINE, SEA_MAX = 0x3c1ff692, 33.0

SCULPTURES = (
    (1, 'Leonida Snow', 24, 68), (2, 'Gimme All Your Oil', 137, 87), (3, 'Flam Gummies', 81, 80),
    (4, 'Grassrivers Visitor Center Statue', 39, 71), (5, 'Junkyard T-Rex', 43, 72),
    (6, 'Fatal Incursion Plaque', 55, 73), (7, 'TriAngler Sculpture', 58, 74), (8, 'Chariot to Valhalla', 60, 76),
    (9, 'Monument of Leonida', 59, 75), (10, 'Mother Rushwood', 61, 77), (11, 'Large Lure', 5, 66),
    (12, 'Catalan Blvd Garden', 76, 78), (13, 'Colossus', 77, 79), (14, 'Blanco Memorial', 97, 81),
    (15, 'Buckskin Swamp Totem', 107, 83), (16, 'Pixel Fountain', 37, 70), (17, 'Thrillbilly Mascot', 110, 84),
    (18, 'The Grand Turkey of Capri', 116, 85), (19, 'Neptune Rises', 20, 67),
    (20, 'Vice Museum of Art Sculpture', 32, 69), (21, 'The Wonder Whale', 139, 88),
    (22, 'Princess Robot Bubblegum Statue', 106, 82), (23, 'Monument of Leonidan Supremacy', 136, 86),
)
LANDMARKS = (
    (1, 'Old Goliath', 4, 36), (2, 'Vice City Sign', 135, 62), (3, 'Bonanza Giant', 34, 48),
    (4, 'Bobcat Key Experimental Home', 21, 44), (5, 'Lawton Co. Paper Mill', 75, 54),
    (6, "Farmer Scrumpy's Apple Orchard", 6, 37), (7, "IAA's Friends of Freedom", 45, 50),
    (8, 'Unidentified Building', 12, 41), (9, 'Thicc Herbie', 19, 43), (10, 'Riquezas Keys Radome', 82, 56),
    (11, 'Gellhorn Fun Fair', 1, 34), (12, 'Downtown Periscope', 78, 55), (13, 'St. Lucia Lighthouse', 54, 51),
    (14, 'Sky Ride', 38, 49), (15, 'Pelican Valley Observation Tower', 62, 52), (16, "Outlaw's Cabin", 74, 53),
    (17, 'Belpoint Lighthouse', 10, 40), (18, 'Kalaga Lookout', 83, 57), (19, 'Grayson Cairns', 105, 59),
    (20, 'Hoffman Observatory', 3, 35), (21, 'Dock Ring', 30, 47), (22, 'Grayson Assembly', 23, 45),
    (23, 'Wild Hog Point Radar Base', 138, 63), (24, "Howe Dairy Farm's Big Udder", 26, 46),
    (25, 'Badger R&D Tower', 8, 39), (26, 'Aqua Stadium', 7, 38), (27, "Tucker's Citrus Farms Water Tower", 111, 60),
    (28, 'Sahara Arena', 14, 42), (29, 'Fleeca Field', 117, 61), (30, 'Tallaloko Amphitheater', 146, 65),
    (31, 'Courtland Park Stadium', 140, 64),
)
CURIOSITIES = (
    (1, 'Hovercraft Crash', 2, 0), (2, 'Wreck of the Meerwunder', 9, 1), (3, 'Anti Sugar Residence', 11, 2),
    (4, 'Derelict Spy Vessel', 13, 3), (5, 'Camp Moonflower', 22, 4), (6, 'Dead Sharks', 27, 5),
    (7, 'Fossilized Prints', 28, 6), (8, 'Beach Party Site', 31, 8), (9, 'Fairy Lane', 33, 9),
    (10, 'Mermaid Display', 35, 10), (11, 'Imperial Spanish Ruins', 36, 11), (12, 'Intriguing Substance', 40, 12),
    (13, 'Halloween House', 41, 13), (14, 'Christmas House', 42, 14), (15, 'Dino Golf', 29, 7),
    (16, 'NoFlusher Homestead', 44, 15), (17, 'Deserted Home', 53, 16), (18, 'Lovers Lookout', 57, 17),
    (19, 'Pet Cemetery', 79, 18), (20, 'Desert Island Piano', 80, 19), (21, 'Promotional Sand Vehicles', 84, 20),
    (22, 'Belville Topiary', 85, 21), (23, 'Abismo Key Carcass', 86, 22), (24, 'Wetman Bay Carcass', 87, 23),
    (25, 'Goose Key Carcass', 90, 24), (26, 'C0-B8 Engine', 93, 25), (27, 'C0-B8 Debris', 94, 26),
    (28, 'C0-B8 Fairing', 95, 27), (29, 'Big Entrance', 96, 58), (30, 'Fingerpost', 98, 28),
    (31, 'Spaceship House', 104, 29), (32, 'Vibrant Pond', 108, 30), (33, 'Unidentified Animal Pen (UAP)', 112, 31),
    (34, 'Selkie Hole', 118, 33), (35, 'Plunge Masters Deep Sea Chalet', 114, 32),
)
BILLBOARDS = tuple((None, 'Peewees billboard, %s County' % c, 15 + i, None)
                   for i, c in enumerate(('Vice-Dale', 'Mariana', 'Lummox', 'Leonard')))
TAGS = tuple((None, 'No Flusher tag, Ocean Beach %d' % n, scan, None) for n, scan in (
    (1, 120), (2, 130), (3, 123), (4, 129), (5, 121), (6, 133), (7, 122), (8, 127), (9, 128), (10, 125)))
SEA = (25, *range(46, 53), 56, *range(63, 74), 88, 89, 91, 92, 109, 113, 115, 134, *range(141, 146))
SEA_NAMES = {52: 'Wrecked Galleon', 88: 'Bobcat Key Carcass', 89: 'Capri Sound Carcass', 91: 'Leonida Bay Carcass',
             92: 'Aquatic Bones', 115: 'Underwater Hotel'}
KENTON = range(46, 52)
UNDERWATER = tuple((None, SEA_NAMES.get(scan), scan, 89 + i) for i, scan in enumerate(SEA) if scan not in KENTON)
KINDS = (('sculptures', 'Sculptures', SCULPTURES), ('landmarks', 'Landmarks', LANDMARKS), ('curiosities', 'Curiosities', CURIOSITIES),
         ('billboards', 'Billboards', BILLBOARDS), ('tags', 'No Flusher tags', TAGS),
         ('underwater', 'Underwater discoveries', UNDERWATER))
SPOTS = {'%03d' % scan: (kind, n, name, scan, bit) for kind, _, rows in KINDS for n, name, scan, bit in rows}

def _record(s):
    if not any(e[0] == discovery.SEC for e in s.ents):
        return None, False
    names, recs = discovery._state(s.text(discovery.SEC))
    rec = recs.get(MAP)
    if rec and (rec['bits'] != MAP_BITS or len(rec['words']) != (MAP_BITS + 31) // 32):
        raise fl.FeatureError('layout_changed')
    return rec, MAP in names

def _entry(tabs, scan):
    ps = tabs['U']['pos'].get(c2.SCAN146[scan - 1] & fl.M32)
    if not ps:
        raise fl.FeatureError('layout_changed')
    return c2._entry(tabs, 'U', ps[0])

def read(b):
    s = fl.Save(b)
    tabs = c2._tables(s.text(c2.SEC))
    gate = c2.scan_gate(tabs, fl.Stats(s.text(fl.STATS)))
    kinds = []
    for key, label, rows in KINDS:
        spots = []
        for n, name, scan, _ in rows:
            e = _entry(tabs, scan)
            spots.append({'id': '%03d' % scan, 'n': n, 'name': name,
                          'state': 'found' if e[1] in (c2.DONE, c2.RETURNED) else 'other' if any(e) else 'todo'})
        kinds.append({'key': key, 'label': label, 'found': sum(x['state'] == 'found' for x in spots), 'spots': spots})
    waits = 'story' if not gate['open'] else None if any(_record(s)) else 'first_scan'
    return {'feature': FEATURE, 'kinds': kinds, 'waitingFor': waits, 'risk': 'experimental'}

def _raise_line(st, line, most, n, label):
    v = st.value(c2.TP, line)
    if v is None:
        raise fl.FeatureError('layout_changed')
    st.set(c2.TP, line, max(float(v), min(most, float(v) + n)), label)

def apply(b, choice):
    if not isinstance(choice, dict) or set(choice) - {'experimental', 'spots'} or not isinstance(choice.get('spots') or [], list) \
            or any(not isinstance(x, str) or x not in SPOTS for x in choice.get('spots') or []):
        raise fl.FeatureError('bad_request')
    picks = [SPOTS[x] for x in dict.fromkeys(choice.get('spots') or [])]
    if not picks:
        return b, []
    if choice.get('experimental') is not True:
        raise fl.FeatureError('experimental_off', 'single WAiNK spots are experimental')
    s = fl.Save(b)
    t = s.text(c2.SEC)
    tabs = c2._tables(t)
    st = fl.Stats(s.text(fl.STATS))
    if not c2.scan_gate(tabs, st)['open']:
        raise fl.FeatureError('mission_scans')
    new = [p for p in picks if not any(_entry(tabs, p[3]))]
    if not new:
        return b, []
    rec, finished = _record(s)
    if rec is None and not finished:
        raise fl.FeatureError('waink_first_scan')
    edits, log = {}, []
    c2._mark(tabs, 'U', [('%03d' % p[3], c2.SCAN146[p[3] - 1]) for p in new],
             {c2.K_TIME: c2._save_time(s), c2.K_FLAGS: c2.DONE}, edits, log, FEATURE)
    s.set_text(c2.SEC, c2._write(t, tabs, edits))
    full = False
    if rec:
        words = list(rec['words'])
        for bit in (p[4] for p in new if p[4] is not None):
            words[bit // 32] |= 1 << (bit % 32)
        if words != rec['words']:
            d = s.text(discovery.SEC)
            (a, z), _ = fl.typed_values(d, rec['bits_obj'])
            s.set_text(discovery.SEC, d[:a] + b','.join(b'"0x%08X"' % w for w in words) + d[z:])
        full = sum(bin(w).count('1') for w in words) >= MAP_BITS
    sea = sum(p[0] == 'underwater' for p in new)
    if len(new) > sea:
        _raise_line(st, LINE, LINE_MAX, len(new) - sea, 'WAiNK locations scanned')
    if sea:
        _raise_line(st, SEA_LINE, SEA_MAX, sea, 'Underwater discoveries found')
    text, stat_log = st.apply()
    s.set_text(fl.STATS, text)
    for kind, _, name, scan, _ in new:
        log.append({'what': 'waink_spot', 'label': ('Underwater: ' if kind == 'underwater' else 'WAiNK: ') + (name or 'scan %d' % scan),
                    'kind': kind, 'id': '%03d' % scan, 'from': 'not scanned', 'to': 'scanned', 'experimental': True})
    b = s.build()
    if full:
        b, done = discovery.apply(b, {'categories': [MAP], 'mode': 'move', 'allow_unknown': True})
        log += done
    return b, log + stat_log
