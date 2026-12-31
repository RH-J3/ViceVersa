# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import money

KNOWN = {
    'vrsexsession': ('The VR guy (Key Lento house)', 'A watch in his safe', 'Tested on a PS5'),
    'dumpsterped': ('The Dumpster Lawyer', 'Dumpster K17 MCD pistol', 'Tested on an Xbox'),
    'nervousclerk': ('Nervous store clerk', None, None),
    'mistakenvalet': ('The mistaken valet', None, None),
    'armoredcarrobbery': ('Armored car robbery', None, None),
    'vehicleinfluencer': ('The car influencer', None, None),
}

CORE = '''vr sex session dumpster ped nervous clerk mistaken valet armored armoured car robbery vehicle influencer man woman
guy girl lady couple drunk naked nude fox suit chase stranger passenger hungry stuck broken down crash witness tourist
tourists lost missing wife husband cop cops police rookie partner gator bear tiger snake shark whale ufo alien demon
ritual witch bigfoot drug drugs deal dealer meth cocaine van truck bike scooter boat robber robbers mugging thief theft
carjack hostage kidnap rescue escape runaway fleeing getaway ride lift delivery sahara package fraud insurance scam
prank prankster dare stunt jump bridge overpass party pool house home safe watch cash money bag protest polar bike
cashier store shop gas station bank atm hitchhiker taxi'''.split()
MORE = '''abduction advice ai alan ambush apple asthmatic balcony banana bathtub beached beefslap believer bikini birds boar
bro bros bud bulletproof caden caleb camp ceo challenge cheese choke clause cocaine collateral contest cool costume cow
crocodile croc dancing deer disaster dog drag drink drive driving drunken earther exploding favours finbuster former
fraudster gamer gary gasoline gene gentrifier grass head hippie hollow hunter iguana invitation jackson jimmy jumbo kitty
kolts leviathan litter lookalikes loose lucia jason mandy manure meltdown mobility mutant needs neighbour nudist paid
paleo parrot paws pee pet photoshoot pimple pitch practice queen raid real retirement revenge ritual robot rottweiler
sailor sausage scared scarlet screaming secrets self sewer sharleen shirley shooting shoots shot shrine snipers
sobriety summoning sun sunbathers swallowed swamp talking tall target test thru tootsie trunk underwear vandals voice
warehouse wizzyjz wonder zeke old young kid boy angry crazy homeless beggar preacher wedding proposal breakup cheating
affair girlfriend boyfriend mom dad granny elderly wheelchair gang gangster biker hit hitman bounty sniper shooter
shootout fight brawl road rage race racer street beach park motel hotel bar club stripper rich mansion yacht fishing
fisherman hunting poacher ranger deputy sheriff agent informant snitch lawyer doctor nurse ambulance fire burning
explosion bomb weed pills overdose junkie addict tweaker pirate treasure hidden vault key keys lento gellhorn vice city
motorbike quad jetski helicopter plane pilot mascot clown psychic surfer skater gym vegan model photographer filming
video selfie camera paparazzi celebrity fan stalker creep hooker pimp escort massage hotdog food vendor seller buyer
offer pickup dropoff kidnapped body corpse dead trash garbage tunnel event encounter random help need'''.split()
WORDS = list(dict.fromkeys(CORE + MORE))
_CACHE = {}

def _step(h, s):
    for c in s.encode():
        h = (h + c) * 1025 & 0xffffffff; h ^= h >> 6
    return h

def _fin(h):
    h = (h + (h << 3)) & 0xffffffff; h ^= h >> 11
    return (h + (h << 15)) & 0xffffffff

def _back(h, s):
    for c in reversed(s.encode()):
        h ^= h >> 6; h ^= h >> 12; h ^= h >> 24
        h = (h * _INV10 - c) & 0xffffffff
    return h

def _unfin(h):
    h = (h * _INV15) & 0xffffffff
    h ^= h >> 11; h ^= h >> 22
    return (h * _INV3) & 0xffffffff

_INV10, _INV15, _INV3 = (pow(x, (1 << 30) - 1, 1 << 32) for x in (1025, 32769, 9))

def _guess(want, n_core):
    one = {}
    for i, w in enumerate(WORDS):
        one.setdefault(_step(0, w), []).append((i,))
    two, core = {}, WORDS[:n_core]
    for i, a in enumerate(core):
        ha = _step(0, a)
        for j, b in enumerate(core):
            two.setdefault(_step(ha, b), []).append((i, j))
    found = []
    for h in want:
        end = _unfin(h)
        found += [(at, h) for at in one.get(end, ())]
        for k, w in enumerate(WORDS):
            left = _back(end, w)
            found += [(at + (k,), h) for at in one.get(left, ())]
            if k < n_core:
                found += [(at + (k,), h) for at in two.get(left, ())]
    return [(h, [WORDS[i] for i in at]) for at, h in sorted(found)]

def names(hashes):
    want = frozenset(h & 0xffffffff for h in hashes)
    if want in _CACHE:
        return _CACHE[want]
    out = {}

    def hit(parts, h):
        if h in want and h not in out:
            s = ''.join(parts)
            k = KNOWN.get(s)
            out[h] = (s, k[0], k[1], k[2]) if k else (s, ' '.join(parts).capitalize(), None, None)

    for s in KNOWN:
        hit([s], money.joaat(s))
    core = set(CORE)
    import extras_native
    fast = extras_native.guess(WORDS, len(core), want)
    for h, parts in (fast or {}).items():
        hit(parts, h)
    for h, parts in _guess(want, len(core)) if fast is None else ():
        hit(parts, h)
    for s, h in [(s, money.joaat(s)) for s in KNOWN]:
        if h in want:
            k = KNOWN[s]
            out[h] = (s, k[0], k[1], k[2])
    _CACHE[want] = out
    return out
