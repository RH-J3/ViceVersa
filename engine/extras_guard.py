# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import extras_missables
import featurelib as fl
import houserepairs
import items
import missions
import money
import player
import socialposts
import tasks

FEATURE = 'extrasGuard'
DOORS = {1: 'bil_pick', 2: 'bil_motel', 3: 'ban_final', 4: 'rob_death', 5: 'bil_preci'}
LAST = 'bil_pent'
SAVINGS_FIRST = 5000
SAVINGS_GOAL, LAWYER = 2000000, 150000
TOP_LEVEL = 4
BEST_PROFILE = 'professional'
BAD = (fl.FeatureError, money.SaveError, KeyError, IndexError, TypeError, ValueError, AttributeError)

R, I = 'record', 'item'
FIRST = {'ch3_yago': ((0x47dc640a, 'Join a Street Race'), (0x3d8b5d44, 'Bumper to Bumper')),
         'any_dubsta': ((0x94e786df, 'Twist Wrist, Smash, Grab'),), 'any_coins': ((0x612225c1, 'Catching a Whale'),)}
STEPS = {'ch3_perfect': ('ban_explo', 'ban_carte', 'ban_safe', 'ban_pkbmb'), 'ch3_watch': ('ant_intro',)}
AWAY, FREE, JOBS = 'rob_death', 'coa_ship', 'bil_law'
SIDE_JOBS = ('ch3_blammer', 'ch3_atms', 'ch4_petesafe', 'any_thrill', 'any_dubsta', 'any_coins')
CAN_SKIP = {'ft_up_mmrent': None, 'bil_red': None, 'mtl_ambul': 'mtl_pain', 'bil_preg': 'coa_ship'}
ITEMS = {
    'ch1_cash': (1, 'int_bank', 'bil_pick', 'cash'),
    'ch1_lostdrugs': (1, 'com_kbos_plndate', ('int_plnsh', 'bil_pick'), (R, (0x79e44764,))),
    'ch1_boatdrugs': (1, 'int_air', 'bil_pick', None),
    'ch1_trailercash': (1, 'int_chase', 'int_chase', None),
    'ch1_arnold': (1, 'com_kbos_radr', 'com_kbos_radr', None),
    'ch1_groceries': (1, 'com_sfh_mvfn', 'int_priso', (R, (0x30d513e9,))),
    'ch1_flowers': (1, 'com_sfh_mvfn', 'int_priso', (R, (0xf51ef13e,))),
    'ch1_haircut': (1, 'com_sfh_mvfn', 'int_priso', (R, (0x55224cae,))),
    'ch1_necklace': (1, 'com_sfh_mvfn', ('int_priso', 'bil_pick'), (R, (0x64957eea,))),
    'ch1_clothes': (1, 'com_sfh_mvfn', 'int_priso', (R, (0xe77dd015,))),
    'ch1_house': (1, 'com_sfh_mvfn', 'int_priso', 'house'),
    'ch1_clockout': (1, 'bil_fun', 'int_air', None),
    'ch1_date': (1, 'int_priso', 'int_priso', None),
    'ch1_clockin': (1, 'com_sfh_fltpk', 'bil_pick', None),
    'ch1_jetski': (1, 'bil_fun', 'bil_fun', None),
    'ch1_brian': (1, 'int_air', 'ho_par_keyco', None),
    'ch1_rum': (1, 'com_kbos_colat', 'bil_pick', None),
    'ch1_bell': (1, 'bil_fun', ('int_air', 'bil_pick'), ('prize', 'rustyAnchor')),
    'ch1_donnie': (1, 'com_kbos_clean', 'com_kbos_clean', (I, (0xd6587a06, 0x4acc38ee, 0xe9b982d4))),
    'ch1_glasses': (1, 'bil_fun', 'bil_fun', None),
    'ch1_cigars': (1, 'com_kbos_neighb', 'com_kbos_neighb', None),
    'ch1_jacket': (1, 'bil_house', 'bil_house', (I, (0x315c9c28,))),
    'ch1_balcony': (1, 'com_kbos_plndate', 'bil_pick', None),
    'ch2_necklace': (2, 'up_mlspm', 'bil_motel', ('story', 'ft_up_mmrent')),
    'ch2_billcash': (2, 'mtl_pain', 'mtl_pain', None),
    'ch2_ambulance': (2, 'mtl_wake', 'mtl_pain', ('story', 'mtl_ambul')),
    'ch2_nurse': (2, 'mtl_wake', ('mtl_pain', 'mtl_mont'), None),
    'ch2_groceries': (2, 'ft_motel_shop', 'ft_motel_shop', None),
    'ch2_moses': (2, 'com_mech_intr', 'com_mech_intr', None),
    'ch2_pills': (2, 'mtl_pain', 'mtl_pain', None),
    'ch2_waffles': (2, 'mtl_mont', 'mtl_mont', None),
    'ch2_frankie': (2, 'mtl_cont', 'mtl_cont', None),
    'ch2_mario': (2, 'mtl_cont', 'mtl_cont', None),
    'ch2_together': (2, 'bil_motel', 'bil_motel', None),
    'ch2_shotgun': (2, 'bil_motel', 'bil_motel', None),
    'ch2_dance': (2, 'mtl_drive', 'up_mlspm', None),
    'ch2_dominator': (2, 'mtl_check', 'bil_motel', None),
    'ch2_laird': (2, None, None, (I, (0x639ca278,))),
    'ch3_growler': (3, 'clb_meet', 'ban_final', ('event', 'growlerKeypad')),
    'ch3_perfect': (3, 'clb_steal', 'ban_final', ('not', (0x0aabbf63,))),
    'ch3_atms': (3, 'rob_bank', None, ('until', (0x56fa677a,))),
    'ch3_surf': (3, 'rob_veh', 'rob_veh', None),
    'ch3_lorena': (3, 'csc_mom_flip', 'ban_final', None),
    'ch3_fries': (3, 'clb_scuff', 'clb_scuff', None),
    'ch3_credit': (3, 'rob_bank', 'rob_bank', None),
    'ch3_director': (3, 'ban_safe', 'ban_safe', None),
    'ch3_charges': (3, 'ban_pkbmb', 'ban_pkbmb', None),
    'ch3_cheetah': (3, 'clb_deal', 'ban_final', ('event', 'collab1010')),
    'ch3_watch': (3, 'clb_deal', 'ban_final', None),
    'ch3_redbag': (3, 'clb_tower', 'clb_tower', None),
    'ch3_kalinga': (3, 'ban_carte', 'ban_final', (I, (0x64572c77,))),
    'ch3_yago': (3, 'clb_deal', 'ban_final', None),
    'ch3_driveway': (3, 'clb_meet', 'ban_final', None),
    'ch3_blammer': (3, 'rob_bank', None, ('until', (0x56fa677a,))),
    'ch3_nopaws': (3, 'clb_meet', None, ('event', 'noPawsClause')),
    'ch4_baddriver': (4, 'mny_party', 'air_truck', (R, (0x0aabbf63,))),
    'ch4_poolday': (4, 'sfh_taxi', 'mny_car', None),
    'ch4_eddie': (4, 'sfh_taxi', None, None),
    'ch4_vip': (4, 'clb_party', 'clb_party', None),
    'ch4_split': (4, None, 'rob_death', ('level', 3)),
    'ch4_shayna': (4, 'csc_dig_data', 'rob_death', None),
    'ch4_bank': (4, 'air_final', 'rob_death', 'freeze'),
    'ch4_couple': (4, None, 'air_train', 'love'),
    'ch4_petesafe': (4, None, None, ('job', (0x4ac3eb03,), (0x2c65966e,))),
    'ch4_lmg': (4, 'air_final', 'air_final', (I, (0x9c1bf672,))),
    'ch4_k17': (4, 'clb_party', 'clb_party', (I, (0x520e3438,))),
    'ch4_sfb': (4, 'clb_heli', 'rob_death', ('maybe', (0x5dcd3cd3,))),
    'ch4_furia': (4, None, 'rob_death', None),
    'ch5_save': (5, 'coa_ship', 'bil_preci', None),
    'ch5_savings': (5, 'coa_ship', 'bil_preci', ('ready', 'savings')),
    'ch5_love': (5, 'coa_ship', 'bil_preci', ('ready', 'love')),
    'ch5_profiles': (5, 'coa_ship', 'bil_preci', ('ready', 'lucia', 'jason')),
    'ch5_mattia': (5, 'bil_boss', 'coa_ship', ('story', 'bil_preg')),
    'ch5_abe': (5, 'coa_ship', 'bil_preci', ('ready', 'abe')),
    'any_comshot': (0, 'bil_pick', None, (I, (0xec552a26,))),
    'any_moreland': (0, 'ho_par_frint', None, (I, (0xa9d4522f,))),
    'any_ff50': (0, 'bil_pick', None, (I, (0x811509a3,))),
    'any_tree': (0, 'ho_par_frint', None, None),
    'any_thrill': (0, 'ho_par_frint', None, ('until', (0x03cdad54,))),
    'any_dubsta': (0, 'bil_motel', None, ('until', (0x845ad609,))),
    'any_coins': (0, 'bil_motel', None, ('until', (0x45a85dea,))),
    'any_hobo': (0, 'bil_pick', None, (I, (0xd7979f08,))),
}

def _try(fn, *a):
    try:
        return fn(*a)
    except BAD:
        return None

def _money(b):
    out = {'pocket': {'lucia': 0, 'jason': 0}, 'bank': 0, 'savings': 0, 'stash': 0}
    for x in money.scan(b)['items']:
        if x['kind'] == 'cash' and x['inv'] in (0, 1):
            out['pocket']['jason' if x['inv'] else 'lucia'] += x['value']
        elif x['kind'] in ('bank', 'savings', 'stash'):
            out[x['kind']] += x['value']
    return out

def _people(b):
    p = player.read(b)
    people = [{'key': c['key'], 'name': c['name'], 'profile': c.get('profileTier')} for c in p['characters']]
    rel = p['relationship']
    love = None
    if isinstance(rel.get('level'), int) and rel.get('value') is not None:
        love = {'level': max(1, min(TOP_LEVEL, rel['level'] + 1)), 'of': TOP_LEVEL, 'score': rel['value'], 'cap': rel.get('cap'),
                'locked': bool(rel.get('locked') or rel.get('disabled'))}
    return people, love

class _Story:

    def __init__(self, m):
        self.known, self.chapter = m['known'], m['chapter']
        self.rows = m['missions']
        self.at = {x['id']: n for n, x in enumerate(self.rows)}

    def title(self, mid):
        return self.rows[self.at[mid]]['title'] if mid else None

    def done(self, mid):
        return bool(self.rows[self.at[mid]]['done'])

    def todo(self, mid=None):
        return [x for x in self.rows[:self.at[mid] if mid else None]
                if not x['optional'] and not x['done'] and x['chapter'] >= (self.chapter or 1) and not self.skipped(x['id'])]

    def skipped(self, mid):
        end = CAN_SKIP.get(mid, mid)
        return mid in CAN_SKIP and (end is None or self.done(end))

    def left(self, mid):
        return len(self.todo(mid)) if self.known and mid else None

    def closed(self, ch, mid):
        return bool(mid) and (self.done(mid) or (self.chapter or 0) > ch)

    def closing(self, ch, closes):
        if not isinstance(closes, tuple):
            return closes, False
        late = self.closed(ch, closes[0])
        return closes[late], late

    def reached(self, ch, opens, closes):
        if (self.chapter or 0) < ch:
            return False
        if opens is None or not self.known:
            return True
        return not self.left(closes) if opens == closes else self.done(opens)

def _event(state, closed):
    if state in ('done', 'done_likely', 'opened', 'owned'):
        return 'done', True
    if state == 'missed' or (closed and state in ('unopened', 'not_reached')):
        return 'missed', True
    return None, state != 'unknown'

def read(b):
    out = {'feature': FEATURE, 'problem': None, 'chapter': None, 'chapterDone': None, 'finished': False, 'door': None,
           'money': None, 'love': None, 'people': [], 'items': [], 'ready': []}
    m = _try(missions.read, b)
    if not m or not m['chapter']:
        return dict(out, problem='no_story')
    st = _Story(m)
    s = fl.Save(b)
    out.update(chapter=st.chapter, chapterDone=m['chapterDone'], finished=st.done(LAST))
    door, todo = DOORS[st.chapter], st.todo()
    out['door'] = {'id': door, 'title': st.title(door), 'chapter': st.chapter, 'left': st.left(door),
                   'passed': st.done(door), 'next': todo[0]['title'] if st.known and todo else None}
    cash = out['money'] = _try(_money, b)
    who = _try(_people, b)
    if who:
        out['people'], out['love'] = who
    out['ready'] = ready = _ready(out)
    ok = {x['key']: x['ok'] for x in ready}
    recs = _try(lambda: {h for h, _ in tasks.records(s)})
    wanted = {h for v in ITEMS.values() if isinstance(v[3], tuple) for part in v[3][1:] if isinstance(part, tuple) for h in part}
    held = _try(items.held_items, b, wanted)
    events = {e['key']: e for e in (_try(socialposts.read, b) or {}).get('events', [])}
    prizes = {x['key']: x['given'] for x in (_try(extras_missables.read, b) or {}).get('prizes', [])}
    house = _try(houserepairs.read, b) or {}
    away = st.known and st.done(AWAY)

    for key, (ch, opens, closes, how) in ITEMS.items():
        closes, late = st.closing(ch, closes)
        closed, state, tell, sure = st.closed(ch, closes), None, True, True
        amount = part = back = again = None
        kind = how[0] if isinstance(how, tuple) else how
        if kind == R:
            tell, state = recs is not None, 'done' if recs and recs & set(how[1]) else None
        elif kind == I:
            tell, state, sure = held is not None, 'done' if held and held & set(how[1]) else None, False
        elif kind == 'story':
            tell, state = st.known, 'done' if st.done(how[1]) else None
        elif kind == 'maybe':
            state = 'done' if recs and recs & set(how[1]) else None
            tell = state == 'done'
        elif kind == 'until':
            tell, state = False, 'passed' if recs and recs & set(how[1]) else None
        elif kind == 'not':
            state = 'missed' if recs and recs & set(how[1]) else None
            tell = state == 'missed'
        elif kind == 'level':
            tell = bool(out['love'])
            state = 'done' if tell and out['love']['level'] >= how[1] else None
        elif kind == 'job':
            tell, sure = recs is not None and held is not None, False
            state = 'done' if held and held & set(how[2]) else 'missed' if tell and recs & set(how[1]) else None
        elif kind == 'event':
            ev = events.get(how[1], {})
            back, again = 'events' if ev.get('canReoffer') else None, ev.get('name')
            state, tell = _event(ev.get('state', 'unknown'), closed)
        elif kind == 'prize':
            back, again = 'missables', extras_missables.PRIZES[how[1]]['name']
            tell, state = how[1] in prizes, 'done' if prizes.get(how[1]) else None
        elif kind == 'house':
            tell = 'total' in house
            if tell:
                part = [house['done'], house['total']]
                state = 'done' if house['done'] == house['total'] else None
        elif kind == 'love':
            tell = bool(out['love']) and out['love']['level'] >= TOP_LEVEL
            state = 'done' if tell else None
        elif kind == 'cash':
            tell = cash is not None
            if tell:
                loose = sum(cash['pocket'].values()) + cash['bank'] + cash['stash']
                amount = 0 if closed else max(0, min(SAVINGS_FIRST - cash['savings'], loose))
                state = 'done' if cash['savings'] >= SAVINGS_FIRST else 'passed' if closed else None
        elif kind == 'freeze':
            tell = False
            amount = cash['bank'] + cash['savings'] if cash and not closed and st.chapter == ch else None
        elif kind == 'ready':
            state = 'done' if all(ok.get(k) for k in how[1:]) else None
            tell = all(ok.get(k) is not None for k in how[1:])
        else:
            tell = False
        if state is None:
            state = ('missed' if tell else 'passed') if closed else 'open' if st.reached(ch, opens, closes) else 'later'
        until = JOBS if key in SIDE_JOBS else FREE
        waits = away and state == 'open' and not closes and not st.done(until)
        if waits:
            state, opens = 'later', until
        if state == 'passed':
            tell = False
        if state != 'missed':
            back = None
        inside = bool(closes) and opens == closes
        before = [t for h, t in FIRST.get(key, ()) if h not in recs] if recs is not None and state == 'open' else []
        step = None if closed or not st.known else next((m for m in STEPS.get(key, ()) if not st.done(m)), None)
        out['items'].append({'key': key, 'ch': ch, 'state': state, 'tell': tell, 'sure': sure, 'closes': st.title(closes),
                             'closesId': closes, 'opens': None if inside else st.title(opens), 'inside': inside, 'late': late,
                             'step': st.title(step), 'left': None if closed else st.left(step or closes), 'back': back, 'backName': again if back else None,
                             'amount': amount, 'part': part, 'first': before, 'waits': waits})
    return out

def _ready(out):
    cash, love = out['money'], out['love']
    have = cash and sum(cash['pocket'].values()) + cash['bank']
    rows = [{'key': 'savings', 'ok': cash['savings'] >= SAVINGS_GOAL if cash else None, 'have': cash and cash['savings'], 'need': SAVINGS_GOAL},
            {'key': 'love', 'ok': love['level'] >= TOP_LEVEL if love else None, 'have': love and love['level'], 'need': TOP_LEVEL}]
    tier = {p['key']: p['profile'] for p in out['people']}
    rows += [{'key': k, 'ok': tier[k] == BEST_PROFILE if tier.get(k) else None, 'have': tier.get(k)} for k in ('lucia', 'jason')]
    return rows + [{'key': 'abe', 'ok': have >= LAWYER if cash else None, 'have': have, 'need': LAWYER}]
