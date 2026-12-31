# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import collections

import compendium
import extras_restore
import extras_shelf
import featurelib as fl
import garage
import garagetracker
import growth
import guns
import items
import missions
import money
import player
import savedit
import storyblock
import tattoos
import vehicleshare
import world

FEATURE = 'replay'
PARTS = ('money', 'skills', 'guns', 'clothes', 'tattoos', 'cars')
WHO = ('lucia', 'jason')
NEAR = 12
CAN_FAIL = (money.SaveError, fl.FeatureError, world.WorldError, KeyError, IndexError, TypeError, ValueError)
THINGS = frozenset((money.SEC_INV, money.SEC_STAT, money.SEC_LEDGER, garage.SEC_VEH, garage.SEC_TRACK, growth.SEC, world.LOOKS,
                    garagetracker.SEC_UNLOCK, compendium.SEC))
MAIN = [m for m in missions.MISSIONS if not m['optional']]

def story(b):
    try:
        r = missions.read(b)
    except CAN_FAIL:
        return None
    return {'done': [m['id'] for m in r['missions'] if m['done']], 'chapter': r['chapter'], 'next': r['upNext']} if r['known'] else None

def points(saves):
    ids, sets, out = [m['id'] for m in MAIN], [(s, set(s['done'])) for s in saves], []
    for i, m in enumerate(MAIN):
        best = None
        for s, done in sets:
            before = sum(1 for x in ids[:i] if x not in done)
            if m['id'] in done or before > NEAR:
                continue
            rank = (before, sum(1 for x in ids[i + 1:] if x in done), -(s.get('when') or 0))
            if best is None or rank < best[0]:
                best = (rank, s['id'])
        out.append({'id': m['id'], 'title': m['title'], 'chapter': m['chapter'], 'save': best[1] if best else None, 'before': best[0][0] if best else None})
    return out

class _Plan:

    def __init__(self, main, older):
        self.main, self.older, self.now = main, older, older
        self.edits, self.brings, self.stays = {}, collections.OrderedDict(), collections.Counter()

    def put(self, part, edit):
        try:
            self.now, _log = savedit.apply(self.now, {part: edit})
        except CAN_FAIL:
            return False
        self.edits[part] = edit
        return True

    def most(self, part, picks, make):
        def fits(some):
            try:
                savedit.apply(self.now, {part: make(some)})
                return True
            except CAN_FAIL:
                return False

        def search(some, have):
            if not some or fits(have + some):
                return have + some
            if len(some) == 1:
                return have
            half = len(some) // 2
            return search(some[half:], search(some[:half], have))
        good = search(list(picks), [])
        return good if good and self.put(part, make(good)) else []

    def came(self, what, n):
        if n:
            self.brings[what] = self.brings.get(what, 0) + n

def _views(b):
    _p, invs = guns._inventories(fl.Save(b).text(money.SEC_INV))
    return {w: guns._view(invs[guns.NTH[w]], w) for w in WHO}

MONEY = {'bank': 'Bank account', 'savings': 'Family Savings', 'cash': 'Cash'}

def _money(p, _ctx):
    now, change, up = money.scan(p.older)['items'], [], 0
    theirs = {(x['kind'], x['inv']): x['value'] for x in money.scan(p.main)['items'] if x['kind'] in ('bank', 'savings', 'cash')}
    for x in now:
        want = theirs.get((x['kind'], x['inv']))
        if want is None:
            continue
        new = min(want, x['max'])
        p.stays['limit'] += max(0, want - max(new, x['value']))
        if new > x['value']:
            change.append({'inv': x['inv'], 'idx': x['idx'], 'value': x['value'], 'newValue': new, 'label': MONEY[x['kind']]})
            up += new - x['value']
    if change and p.put('money', change):
        p.came('money', up)

def _skills(p, _ctx):
    have, theirs = ({c['key']: min(c['skills']) for c in player.read(b)['characters'] if c['skills']} for b in (p.older, p.main))
    up = {w: {'skills': v} for w, v in theirs.items() if w in have and v > have[w] and v >= player.SKILL_MIN}
    if up and p.put('world', up):
        p.came('skills', len(up))

def _guns(p, ctx):
    theirs, rd = _views(p.main), {c['key']: c for c in guns.read(p.older)['characters']}
    picks, here_now = [], _views(p.older)
    for w in WHO:
        here = {**{g['id']: None for g in rd[w]['offered']}, **{g['id']: 'experimental' for g in rd[w]['experimental']}}
        held = {r['item'] for r in theirs[w]['rows'] if r['list'] == 3 and r['item'] != guns.UNARMED and r['slot'] != guns.UNOWNED_SLOT}
        for h in sorted(held - here_now[w]['weapons']):
            if h in ctx['pending'][w]:
                p.stays['gear_up'] += 1
            elif fl.hexid(h) not in here:
                p.stays['not_offered'] += 1
            else:
                picks.append((w, fl.hexid(h), here[fl.hexid(h)]))

    def make(some):
        out = {}
        for w, h, kind in some:
            (out.setdefault(kind, {}) if kind else out).setdefault(w, []).append(h)
        return out
    good = p.most('guns', picks, make)
    p.came('guns', len(good))
    p.stays['full'] += len(picks) - len(good)
    now, add = _views(p.now), []
    for w in WHO:
        by = theirs[w]['by_guid']
        for r in theirs[w]['rows']:
            top = by.get(r['parent_guid'])
            while top is not None and top['list'] == 1 and top['guid'] != r['guid'] and top['parent_guid'] in by and top['parent_guid'] != top['guid']:
                top = by[top['parent_guid']]
            e = items.ITEMS.get(r['item'])
            if r['list'] == 1 and top is not None and top['list'] == 3 and top['item'] in now[w]['weapons'] and e \
                    and (e['k'] in items.PART_KINDS or e['k'] == 'weapon_kit') and '%08x' % top['item'] in e['g'] and items.WHO_CODE[w] in e['c'] \
                    and 'story' not in e['tg']:
                add.append({'owner': w, 'item': fl.hexid(r['item']), 'gun': fl.hexid(top['item'])})
    ctx['items'] += _can(p.now, add)

def _can(b, entries):
    if not entries:
        return []
    got = items.classify(b, {'add': entries})
    return [{'owner': w, 'item': fl.hexid(i), **({'gun': fl.hexid(g)} if g is not None else {})} for (w, i, g), r in zip(*got) if r == 'add']

def _clothes(p, ctx):
    theirs, here, add = _views(p.main), {w: {r['item'] for r in v['rows']} for w, v in _views(p.older).items()}, []
    for w in WHO:
        for h in sorted({r['item'] for r in theirs[w]['rows'] if r['list'] == 4}):
            e = items.ITEMS.get(h)
            if not e or e['k'] != 'clothing' or items.WHO_CODE[w] not in e['c']:
                continue
            why = 'story' if 'story' in e['tg'] or h in ctx['pending'][w] else 'watches' if 'watch' in e['tg'] else None
            if why:
                p.stays[why] += h not in here[w]
            else:
                add.append({'owner': w, 'item': fl.hexid(h)})
    ctx['items'] += _can(p.now, add)

def _items_in(p, ctx):
    want = ctx['items']
    good = p.most('items', want, lambda some: {'add': some}) if want else []
    p.stays['full'] += len(want) - len(good)
    p.came('parts', sum(1 for x in good if 'gun' in x))
    p.came('clothes', sum(1 for x in good if 'gun' not in x))

def _tattoos(p, _ctx):
    old, new = tattoos.read(p.main)['characters'], tattoos.read(p.now)['characters']
    picks = [{'owner': w, 'item': h} for w in WHO for h, x in old[w]['have'].items()
             if x['owned'] and x['worn'] and not (new[w]['have'].get(h) or {}).get('owned') and not new[w]['problem']]
    good = p.most('tattoos', picks, lambda some: {'add': some})
    p.came('tattoos', len(good))
    p.stays['full'] += len(picks) - len(good)

def _same_cars(b):
    ids = set()
    for v in garage.read(b).get('vehicles') or []:
        if v.get('where') == 'garage' and v.get('key'):
            try:
                ids.add(extras_shelf.car_id(vehicleshare.export(b, v['key'])['car']))
            except CAN_FAIL:
                pass
    return ids

def _cars(p, ctx):
    theirs = garage.read(p.main)
    if theirs.get('problem'):
        return
    n_cars, own = len(theirs.get('vehicles') or []), [x for x in theirs['properties'] if x['owned'] and x['kind'] == 'garage']
    if (ctx['chapter'] or 1) < 2:
        p.stays['chapter'] += n_cars + len(own)
        return
    here = {x['id']: x for x in garage.read(p.now)['properties']}
    want = [x['id'] for x in own if not here[x['id']]['owned']]
    give = [i for i in want if not here[i]['storyGiven'] and not here[i]['experimental'] and here[i]['inGame']]
    p.stays['story_garage'] += len(want) - len(give)
    before, edits = p.now, {}
    good = p.most('garage', give, lambda some: {'properties': {'give': some}})
    if good:
        edits = {'properties': {'give': good}}
        p.came('garages', len(good))
        p.edits.pop('garage')
    r = extras_restore.compare(p.main, p.now)
    p.stays['cant_share'] += r['counts']['cant']
    have = _same_cars(p.now)
    cars = [c for c in r['cars'] if c['status'] == 'gone' and extras_shelf.car_id(c['car']) not in have]
    room = min(len(r['freeSpots']), r['room'])
    p.stays['no_spot'] += max(0, len(cars) - room)
    p.now = before
    put = p.most('garage', [{'car': c['car'], 'spot': s, 'label': c['label']} for c, s in zip(cars[:room], r['freeSpots'])],
                 lambda some: {**edits, 'experimental': True, 'shared': [{'car': x['car'], 'spot': x['spot']} for x in some]})
    p.came('cars', len(put))
    p.stays['cant_share'] += min(len(cars), room) - len(put)
    if put:
        ctx['labels'] = [x['label'] for x in put]
    elif edits:
        p.put('garage', edits)

STEPS = {'money': _money, 'skills': _skills, 'guns': _guns, 'clothes': _clothes, 'tattoos': _tattoos, 'cars': _cars}

def _sound(older, new):
    s0, s1 = fl.Save(older), fl.Save(new)
    if [e[0] for e in s0.ents] != [e[0] for e in s1.ents]:
        return False
    if any(x != y and e[0] not in THINGS for e, x, y in zip(s0.ents, s0.secs, s1.secs)):
        return False
    return story(older) == story(new)

def plan(main, older, parts=PARTS):
    if not isinstance(parts, (list, tuple)) or not parts or set(parts) - set(PARTS):
        raise fl.FeatureError('bad_request')
    here, there = story(older), story(main)
    if here is None or there is None:
        raise fl.FeatureError('replay_unread')
    if set(here['done']) >= set(there['done']):
        raise fl.FeatureError('replay_same')
    p, ctx = _Plan(main, older), {'pending': storyblock.pending(older), 'chapter': here['chapter'], 'items': []}
    for k in PARTS:
        if k == 'tattoos':
            _items_in(p, ctx)
        if k in parts:
            keep = p.now, dict(p.edits)
            try:
                STEPS[k](p, ctx)
            except CAN_FAIL:
                p.now, p.edits = keep
                p.brings.pop(k, None)
                p.stays['part_' + k] += 1
    if not p.edits:
        raise fl.FeatureError('replay_nothing')
    while True:
        try:
            out, _log = savedit.apply(older, p.edits)
            break
        except CAN_FAIL as e:
            last = list(p.edits)[-1]
            if len(p.edits) == 1:
                raise fl.FeatureError('replay_failed') from e
            del p.edits[last]
            p.stays['part_' + {'garage': 'cars', 'items': 'clothes', 'world': 'skills'}.get(last, last)] += 1
            for what in {'garage': ('cars', 'garages'), 'items': ('clothes', 'parts'), 'world': ('skills',)}.get(last, (last,)):
                p.brings.pop(what, None)
    if not _sound(older, out):
        raise fl.FeatureError('replay_failed')
    warn = ['chapter2'] if (here['chapter'] or 1) < 2 else []
    warn += ['shop'] if 'clothes' in parts and 'mtl_cont' not in here['done'] else []
    return {'feature': FEATURE, 'risk': 'experimental', 'edits': p.edits, 'labels': ctx.get('labels', []) if 'garage' in p.edits else [],
            'brings': dict(p.brings), 'stays': {k: v for k, v in p.stays.items() if v}, 'chapter': here['chapter'], 'next': here['next'], 'warnings': warn}
