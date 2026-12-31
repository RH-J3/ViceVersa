# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import binascii
import re

import extras_modes
import extras_vault
import featurelib as fl
import savedit
import teleport
import world

FEATURE = 'challenge'
VERSION = 1
LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
GOALS = {'earn': (1, 'TOTAL EARNED', 10_000_000), 'cars': (2, 'CARS STOLEN', 500), 'registers': (3, 'CASH REGISTERS ROBBED', 200),
         'escape': (4, 'WANTED STARS LOST', 500), 'enemies': (5, 'ENEMIES KILLED', 2000)}
TIME, DEATHS, ARRESTS = 'TIME PLAYED', 'TOTAL DEATHS', 'TOTAL ARRESTS'
STATS = (TIME, DEATHS, ARRESTS) + tuple(g[1] for g in GOALS.values())
MAX_MINUTES, MAX_MONEY = 6000, 2_000_000
NO_DEATHS, NO_ARRESTS, MINUTES, MONEY, SPOT, HOUR, WEAK, TOP = (1 << n for n in range(8))
SPOTS = {fl.joaat(s) & 0xFFFF: s for s in teleport.SPOTS}
BODY = {'weak': [('bars', 'Health, stamina, melee and Focus bars of a new game', extras_modes._bars(extras_modes.NEW_GAME)),
                 ('levels', 'Strength, cardio and Focus at the lowest level', extras_modes._levels(False)),
                 ('vest', 'No body armour', extras_modes._vest_off),
                 ('health', 'Health 50', lambda b: world.apply(b, {'health': 50}))],
        'top': [s for s in extras_modes.MODES['tough'] if s[0] in ('health', 'vest', 'bars', 'levels', 'focus')]}

def _whole(v, low, high):
    if isinstance(v, bool) or not isinstance(v, int) or not low <= v <= high:
        raise fl.FeatureError('bad_request')
    return v

def checked(c):
    if not isinstance(c, dict) or set(c) - {'goal', 'amount', 'minutes', 'noDeaths', 'noArrests', 'start'} or c.get('goal') not in list(GOALS):
        raise fl.FeatureError('bad_request')
    s = c.get('start') or {}
    if not isinstance(s, dict) or set(s) - {'money', 'spot', 'hour', 'body'} or s.get('body') not in (None, *BODY) \
            or s.get('spot') is not None and s['spot'] not in list(teleport.SPOTS):
        raise fl.FeatureError('bad_request')
    return {'goal': c['goal'], 'amount': _whole(c.get('amount'), 1, GOALS[c['goal']][2]), 'minutes': _whole(c.get('minutes') or 0, 0, MAX_MINUTES),
            'noDeaths': c.get('noDeaths') is True, 'noArrests': c.get('noArrests') is True,
            'start': {'money': None if s.get('money') is None else _whole(s['money'], 0, MAX_MONEY), 'spot': s.get('spot'),
                      'hour': None if s.get('hour') is None else _whole(s['hour'], 0, 23), 'body': s.get('body')}}

def _put(n):
    out = bytearray()
    while n > 127:
        out.append(n & 127 | 128)
        n >>= 7
    return bytes(out) + bytes([n])

def _check(raw):
    return (binascii.crc32(b'vice versa challenge' + raw) & 0xFFFF).to_bytes(2, 'big')

def encode(c):
    c = checked(c)
    s = c['start']
    flags = NO_DEATHS * c['noDeaths'] | NO_ARRESTS * c['noArrests'] | MINUTES * bool(c['minutes']) | MONEY * (s['money'] is not None) \
        | SPOT * (s['spot'] is not None) | HOUR * (s['hour'] is not None) | {None: 0, 'weak': WEAK, 'top': TOP}[s['body']]
    raw = bytes([VERSION, GOALS[c['goal']][0], flags]) + _put(c['amount'])
    if c['minutes']:
        raw += _put(c['minutes'])
    if s['money'] is not None:
        raw += _put(s['money'])
    if s['spot'] is not None:
        raw += (fl.joaat(s['spot']) & 0xFFFF).to_bytes(2, 'big')
    if s['hour'] is not None:
        raw += bytes([s['hour']])
    raw += _check(raw)
    n, size = int.from_bytes(raw, 'big'), -(-len(raw) * 8 // 5)
    text = ''.join(LETTERS[n >> 5 * i & 31] for i in reversed(range(size)))
    return 'VV-' + '-'.join(text[i:i + 4] for i in range(0, size, 4))

def decode(code):
    if not isinstance(code, str) or len(code) > 80:
        raise fl.FeatureError('challenge_code')
    text = re.sub(r'[\s\-‐-―]', '', code).upper()
    text = (text[2:] if text.startswith('VV') else text).translate(str.maketrans('OIL', '011'))
    if len(text) < 10 or set(text) - set(LETTERS):
        raise fl.FeatureError('challenge_code')
    n, size = 0, len(text) * 5 // 8
    for ch in text:
        n = n << 5 | LETTERS.index(ch)
    if n >> size * 8 or -(-size * 8 // 5) != len(text):
        raise fl.FeatureError('challenge_code')
    raw = n.to_bytes(size, 'big')
    if _check(raw[:-2]) != raw[-2:]:
        raise fl.FeatureError('challenge_code')
    if raw[0] > VERSION:
        raise fl.FeatureError('challenge_newer')
    rest, at = raw[:-2], 3

    def number():
        nonlocal at
        v = shift = 0
        while True:
            v |= (rest[at] & 127) << shift
            at += 1
            if rest[at - 1] < 128:
                return v
            shift += 7
    try:
        goal, flags = next(g for g, x in GOALS.items() if x[0] == raw[1]), raw[2]
        c = {'goal': goal, 'amount': number(), 'minutes': number() if flags & MINUTES else 0, 'noDeaths': bool(flags & NO_DEATHS),
             'noArrests': bool(flags & NO_ARRESTS), 'start': {'money': number() if flags & MONEY else None, 'spot': None, 'hour': None,
                                                              'body': 'weak' if flags & WEAK else 'top' if flags & TOP else None}}
        if flags & SPOT:
            c['start']['spot'] = SPOTS[int.from_bytes(rest[at:at + 2], 'big')]
            at += 2
        if flags & HOUR:
            c['start']['hour'] = rest[at]
            at += 1
        if at != len(rest):
            raise fl.FeatureError('challenge_code')
        return checked(c)
    except (StopIteration, KeyError, IndexError, fl.FeatureError):
        raise fl.FeatureError('challenge_code') from None

def _steps(start):
    out = []
    if start['money'] is not None:
        out.append(('money', '$%s in each pocket and in the bank, no savings' % format(start['money'], ','),
                    extras_modes._money({'bank': start['money'], 'cash': start['money'], 'savings': 0})))
    out += BODY.get(start['body'], [])
    if start['spot'] is not None:
        out.append(('spot', 'Start in ' + teleport.SPOTS[start['spot']][1], lambda b: teleport.apply(b, {'spot': start['spot']})))
    if start['hour'] is not None:
        out.append(('hour', 'Start at %02d:00' % start['hour'], lambda b: world.apply(b, {'time': {'hour': start['hour'], 'minute': 0}})))
    return out

def shown(b, c):
    return extras_modes.shown(extras_modes.run(b, _steps(checked(c)['start']))[1])

def apply(b, choice):
    if not isinstance(choice, dict) or set(choice) != {'experimental', 'code'} or choice['experimental'] is not True:
        raise fl.FeatureError('bad_request')
    steps = _steps(decode(choice['code'])['start'])
    out, done = extras_modes.run(b, steps)
    if all(st == 'cannot' for _i, _w, st, _l in done):
        raise fl.FeatureError('challenge_nothing')
    log = []
    for sid, what, st, slog in done:
        log += [dict(x, challenge=sid) for x in slog]
        if st == 'cannot':
            log.append({'what': 'extras', 'step': sid, 'challenge': sid, 'skipped': True, 'from': '', 'to': 'skipped',
                        'label': 'Challenge: this save can’t take "%s", so it was left out' % what})
    return out, log

def counts(b):
    try:
        have = extras_vault.summary(b)['stats']
    except (KeyError, savedit.money.SaveError):
        have = {}
    if not have.get(TIME):
        raise fl.FeatureError('challenge_unread')
    return {k: int(have.get(k) or 0) for k in STATS}

def judge(c, before, now):
    c = checked(c)
    if not isinstance(before, dict) or set(before) != set(STATS) or any(isinstance(v, bool) or not isinstance(v, int) for v in before.values()):
        raise fl.FeatureError('bad_request')
    up = {k: now[k] - before[k] for k in STATS}
    out = {'done': max(0, up[GOALS[c['goal']][1]]), 'amount': c['amount'], 'minutes': max(0, up[TIME]) // 60000,
           'deaths': max(0, up[DEATHS]), 'arrests': max(0, up[ARRESTS])}
    out['broke'] = [r for r, bad in (('time', c['minutes'] and up[TIME] > c['minutes'] * 60000), ('deaths', c['noDeaths'] and out['deaths']),
                                     ('arrests', c['noArrests'] and out['arrests'])) if bad]
    out['state'] = 'not_yet' if up[TIME] <= 0 else 'lost' if out['broke'] else 'won' if out['done'] >= c['amount'] else 'going'
    return out
