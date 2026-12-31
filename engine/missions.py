# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import featurelib as fl
import money
import tasks

FEATURE = 'missions'
B_MEDAL, B_TIME = fl.joaat('highestmedal'), fl.joaat('bestcompletiontime')

def _p(*records, owner=None):
    return {'records': tuple(records), 'owner': owner if owner is not None else (records[0] if records else None)}

def _m(mid, title, chapter, *parts, optional=False, bio=None):
    return {'id': mid, 'title': title, 'chapter': chapter, 'parts': parts, 'optional': optional, 'bio': bio or mid}

MISSIONS = (
    _m('int_prolo', 'Prologue', 1, _p(0x62131f35, 0x98c85f2a)),
    _m('int_chase', 'Gone Fishing', 1, _p(0x03da4607)),
    _m('ft_amuco', 'Gear Up', 1, _p(0x5cb7db5c, 0xab5b5242, owner=0xcc31ef42)),
    _m('ft_kmodshp', 'Just a Scratch', 1, _p(0xd244cb70, 0xe48c934a, owner=0x349c946f)),
    _m('com_kbos_shop', 'Lab Fees', 1, _p(0x2d7d2164)),
    _m('com_kbos_colat', 'Unwanted Attention', 1, _p(0x5ae70594)),
    _m('com_kbos_neighb', 'Pipework', 1, _p(0xc8513199)),
    _m('com_kbos_radr', 'Hey Arnold!', 1, _p(0x21d03e4f)),
    _m('csc_trh_chart', 'Island Dreams', 1, _p(0x617a1865)),
    _m('com_sfh_mvfn', 'Feng Shui', 1, _p(0x2f494854)),
    _m('int_priso', 'Coming Home', 1, _p(0xe5a812fe, 0x7e930962, owner=0x97628e9f)),
    _m('int_bank', 'Buck Me', 1, _p(0x07560abe)),
    _m('cti_pil_rd_bc_parent', "Donnie's Drop", 1, _p(0x0094c57a, 0xeab842ac, owner=0x063d968f)),
    _m('com_kbos_plndate', 'Down to Earth', 1, _p(0x3aa96629, owner=0x4cb8cc47)),
    _m('com_sfh_fltpk', 'Building a Life', 1, _p(0x69342474)),
    _m('int_plnsh', 'Clear Skies', 1, _p(0xfe5bfe97)),
    _m('bil_fun', 'Day Release', 1, _p(0xa4f1724d)),
    _m('int_air', 'Swamped', 1, _p(0x30f17e42)),
    _m('com_kbos_clean', 'Don Gone', 1, _p(0x10be4c94)),
    _m('ho_par_keyco', 'Recalibration', 1, _p(0x420623af)),
    _m('bil_pick', 'Tourist Trap', 1, _p(0xbbbbebf6, owner=0x8b35b6cc)),
    _m('bil_house', 'Home Sweet Home', 1, _p(0x1a05c1ab)),
    _m('bil_wheel', 'Discharge Time', 1, _p(0xf59bc26a)),
    _m('mtl_wake', "What's in the Bag?", 2, _p(0x3c9b93b4)),
    _m('mtl_ambul', 'Ambulance Chaser', 2, _p(owner=0x43449fd5)),
    _m('ft_motel_shop', 'Just Moved In', 2, _p(0x145c5b23)),
    _m('mtl_check', 'Play Nurse', 2, _p(0x030b538d, 0xea21629b, owner=0xa3e62b5f)),
    _m('mtl_drive', "Girls' Trip", 2, _p(0x80c53aad)),
    _m('up_mlspm', 'Overnight Charges', 2, _p(0xe5de4b4d, 0x9d45afc5)),
    _m('ft_up_mmrent', 'Behind on Payments', 2, _p(0xcc9c15c2, 0xd87e30f8, owner=0x0bda9996)),
    _m('com_mech_intr', 'Moses', 2, _p(0x6b92d0ba)),
    _m('cti_mech_stfc', 'Daily Driver', 2, _p(owner=0xbcb712d0)),
    _m('mtl_pain', 'Slam Dunk', 2, _p(0x91e56ead)),
    _m('mtl_mont', 'Breakfast Run', 2, _p(0x9b42c930)),
    _m('ho_par_frint', 'Coffee Break', 2, _p(0x2c9251ad)),
    _m('mtl_cont', 'Afternoon Delight', 2, _p(0xf7fabd00)),
    _m('bil_motel', 'Checking Out', 2, _p(0x23bf8778, 0xe0f59574, owner=0x0a2f20f8)),
    _m('mtl_mud', 'Thrillbillies', 2, _p(0x03cdad54), optional=True),
    _m('csc_drt_cnvy', 'Twist Wrist, Smash, Grab', 2, _p(0x94e786df), optional=True),
    _m('clb_meet', 'Welcome to Vice City', 3, _p(0x44457a80)),
    _m('clb_deal', "Dealer's Choice", 3, _p(0xd1e3e73e)),
    _m('rob_veh', 'Meet the Heders', 3, _p(0xb68ccbec)),
    _m('ant_intro', 'Dubious Provenance', 3, _p(0x3ad0562c, owner=0x5c00d590), _p(0xf17f1279),
       _p(0xae78970f, 0xde5b4ebf)),
    _m('csc_mom_flip', 'Mami Knows Best', 3, _p(0x07134551)),
    _m('csc_mom_msevn', 'South Leonida Real Estate', 3, _p(0x02a29f45)),
    _m('com_deal_intr', 'Tyrone', 3, _p(0x4f235ee9)),
    _m('com_dlr_miss', 'Here, Kitty Kitty', 3, _p(0x04914e8d)),
    _m('com_rob_driveprep', 'Car Service', 3, _p(0x2be94893), bio='cti_rob_driveprep'),
    _m('clb_scuff', 'Top Billing', 3, _p(0xff79e6ec)),
    _m('com_cbo_cbint', 'Boobie Time', 3, _p(0xce6ef82c)),
    _m('rob_drive', 'First Impressions', 3, _p(0xe0b68a56)),
    _m('bil_red', 'Caught Slipping', 3, _p(0x5c5386eb)),
    _m('rob_boat_j', 'Crosstown Traffic', 3, _p(0xd30cf4ae, 0x8d56c37d, owner=0x8c6fadd2)),
    _m('rob_bank', 'Credit Check', 3, _p(0x75c603d9)),
    _m('ban_setup', 'Sinfrontera National Bank', 3, _p(0x1fb50a82)),
    _m('ban_rescu', 'Security Expert', 3, _p(0x5288aa0f)),
    _m('clb_steal', 'Ride or Die', 3, _p(0x73bfc775)),
    _m('ban_explo', 'Company Property', 3, _p(0xee41dcf6)),
    _m('ban_carte', 'The Missing Link', 3, _p(0xb9f57af0)),
    _m('ban_safe', 'Safe Word', 3, _p(0x2b2ca2c9)),
    _m('clb_video', 'Cooties', 3, _p(0xb5c5cbea)),
    _m('clb_tower', 'Bricked Up', 3, _p(0xef2899ea)),
    _m('ban_pkbmb', 'Hidden Charges', 3, _p(0x6bf5fc36), bio='ft_ban_distr'),
    _m('ban_final', 'The Cartel Heist', 3, _p(0xe9816d77)),
    _m('com_dlr_cook', 'Spin on This', 3, _p(0x11609837), optional=True),
    _m('mny_hotel', 'Ocean Beach', 4, _p(0x2625203a, 0x32367abd)),
    _m('sfh_taxi', 'Another Life', 4, _p(0x0044803f)),
    _m('ant_recov', 'Dubious Provenance', 4, _p(0xc90e04b5)),
    _m('mny_car', 'Company Cars', 4, _p(0x641c4974)),
    _m('csc_dig_data', 'Lawyer Up', 4, _p(0x41183694)),
    _m('mny_party', 'Party Hard', 4, _p(0xf8869e20)),
    _m('air_tail', 'Heavy Lifting', 4, _p(0xc78679a8)),
    _m('clb_heli', 'Photo/Shoot', 4, _p(0xb8033a30)),
    _m('air_train', 'Making Gainz', 4, _p(0x5184743f)),
    _m('com_up_bbwor', 'Blood Sweat and Gear', 4, _p(0x489055b6)),
    _m('clb_promo', 'Watch It', 4, _p(0xd39f75a7)),
    _m('air_beach', 'Cash Injections', 4, _p(0x1b5b1c56)),
    _m('air_bus', 'Amateur Hour', 4, _p(0x6fb30a0f)),
    _m('air_gang', 'Dirty Work', 4, _p(0x6f300b0f)),
    _m('air_scope', 'Too Much Baggage', 4, _p(0xc9bb6db9)),
    _m('mny_escrt', 'Adventures in Babysitting', 4, _p(0x87ea06e1)),
    _m('clb_evi', 'Fresh Evidence', 4, _p(0x71431e6f)),
    _m('air_truck', 'Power Play', 4, _p(0x404ec96f)),
    _m('mny_kidnp', "Child's Play", 4, _p(0x766ee092)),
    _m('clb_party', 'Headliners', 4, _p(0x125aa80e)),
    _m('air_drone', 'Close Surveillance', 4, _p(0x0a980553)),
    _m('air_hack', 'Delivery Method', 4, _p(0x3d819159)),
    _m('air_recru', 'Team Building', 4, _p(0xe3b184f3)),
    _m('air_cater', 'Fully Catered', 4, _p(0xaf46f8c6, owner=0x58fb9d4b)),
    _m('air_final', 'VCIA Takedown', 4, _p(0x360a9f27, owner=0x37108ffc)),
    _m('rob_death', 'Sunset', 4, _p(0x10a6af1b)),
    _m('bil_confr', 'Starting From Zero', 4, _p(0x34a82283)),
    _m('coa_helis', 'Bird in the Hand', 5, _p(0x5f04e6e1)),
    _m('bil_boss', 'Taking Liberties', 5, _p(0x74367573)),
    _m('bil_preg', 'VC Baby', 5, _p(0xdd0de1f0)),
    _m('coa_dog', 'Doggie Bag', 5, _p(0x58ca4532)),
    _m('coa_ship', 'Operation Savage Glory', 5, _p(0x050f6e37)),
    _m('bil_law', 'Honest Abe', 5, _p(0xb55619a6)),
    _m('bil_preci', 'Protective Custody', 5, _p(0x7acf21d1)),
    _m('bil_pent', 'The End of the Road', 5, _p(0x9530ab91, 0x96f9a142, 0x9fd04b65, owner=0x070c0c9b),
       bio='fin_cont'),
    _m('com_show_trailer', 'Delivery Day', 5, _p(0x69804b7d), optional=True),
)
CHAPTERS = (1, 2, 3, 4, 5)
BY_ID = {m['id']: m for m in MISSIONS}
RECORDS = {r: m['id'] for m in MISSIONS for p in m['parts'] for r in p['records']}

def _bios():
    out = {}
    try:
        import missionbios_gtabase
        out.update({k: (v['text'], 'gtabase-summary') for k, v in missionbios_gtabase.SUMMARIES.items()})
    except ImportError:
        pass
    try:
        import missionbios
        out.update({k: (v, 'game') for k, v in missionbios.BIOS.items()})
    except ImportError:
        pass
    return out

def _stats(save):
    try:
        st = fl.Stats(save.text(fl.STATS))
    except (fl.FeatureError, money.SaveError, ValueError, KeyError, TypeError, IndexError, AttributeError):
        return {}
    out = {}
    for (b, q, o), _ in st.where.items():
        if q == 0 and b in (B_MEDAL, B_TIME):
            v = st.value(b, q, o)
            cur = out.get(o, (0, 0))
            out[o] = (v if b == B_MEDAL else cur[0], v if b == B_TIME else cur[1])
    return out

def _num(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0 else 0

def _records(save):
    try:
        return {h: t for h, t in tasks.records(save)}
    except (fl.FeatureError, money.SaveError, ValueError, KeyError, TypeError, IndexError, AttributeError):
        return None

def _chapter(save):
    try:
        import socialposts
        return socialposts.chapter(save)
    except Exception:
        return None

def _percent(save):
    try:
        import checklist
        st = fl.Stats(save.text(fl.STATS))
        v = st.value(checklist.TP, checklist.BY_KEY['story']['qual'], default=None)
        return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None
    except Exception:
        return None

def _part_state(p, recs, stats):
    rec = next((r for r in p['records'] if r in recs), None)
    medal, best = stats.get(p['owner'], (0, 0)) if p['owner'] is not None else (0, 0)
    medal, best = _num(medal), _num(best)
    return (rec is not None or medal > 0), ('record' if rec is not None else 'stats' if medal > 0 else None), best

def read(b):
    save = fl.Save(b)
    recs = _records(save)
    stats = _stats(save)
    bios = _bios()
    known = recs is not None
    recs = recs or {}
    out, order = [], {c: 0 for c in CHAPTERS}
    for m in MISSIONS:
        states = [_part_state(p, recs, stats) for p in m['parts']]
        n_done = sum(1 for s in states if s[0])
        done = known and n_done == len(states)
        times = [s[2] for s in states]
        order[m['chapter']] += 1
        src = None
        if done:
            src = 'record' if all(s[1] == 'record' for s in states) else 'stats'
        out.append({'id': m['id'], 'title': m['title'], 'chapter': m['chapter'], 'order': order[m['chapter']],
                    'optional': m['optional'], 'done': done, 'source': src,
                    'parts': len(states), 'partsDone': n_done if known else 0,
                    'bestTime': (sum(times) if all(times) else 0) if done else 0,
                    'bio': bios.get(m['bio'], (None, None))[0], 'bioSource': bios.get(m['bio'], (None, None))[1]})
    chapters = []
    for c in CHAPTERS:
        ms = [x for x in out if x['chapter'] == c]
        main = [x for x in ms if not x['optional']]
        opt = [x for x in ms if x['optional']]
        chapters.append({'n': c, 'done': sum(1 for x in main if x['done']), 'of': len(main),
                         'optionalDone': sum(1 for x in opt if x['done']), 'optionalOf': len(opt)})
    ch = _chapter(save)
    cur = ch[0] if ch and ch[0] else None
    if cur is None and known:
        cur = next((c['n'] for c in chapters if c['done'] < c['of']), CHAPTERS[-1])
    nxt = None
    if known and cur:
        left = [x for x in out if not x['optional'] and not x['done'] and x['chapter'] >= cur]
        nxt = left[0]['id'] if left else None
    story = [h for h, t in recs.items() if t in (1, 3)]
    return {'known': known, 'percent': _percent(save), 'records': len(story) if known else None,
            'percentFromRecords': tasks.percent_for(len(story)) if known else None,
            'chapter': cur, 'chapterDone': ch[1] if ch else None, 'upNext': nxt,
            'chapters': chapters, 'missions': out,
            'unknown': sorted(fl.hexid(h) for h in story if h not in RECORDS)}
