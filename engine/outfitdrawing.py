# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import functools
import json
import re

import charlooks as L
import charlookshash as H
import featurelib as fl
import items
import npcpiecedata
import outfits as O

K_LABEL = '$0xce95106e'
NAME = {'lucia': 'Lucia', 'jason': 'Jason'}

@functools.lru_cache(maxsize=None)
def garment(k):
    return k in L.CUSTOM_CACHE and int(k, 16) not in items.ITEMS \
        and (k in npcpiecedata.PIECES or (H.where_of(k) or {}).get('part') == 'piece')

SMALL_SLOTS = {'671df70d', '01add2ee', '0c065c44', 'a94cdcc3', '5f8d7725'}
SMALL_MODELS = ('rings', 'ear', 'specs', 'shades', 'watch', 'bracelet', 'necklace', 'headphones', 'piercing', 'anklets', 'bodychains',
                'bodypiercings', 'teethaccs', 'pins', 'tagname', 'badge')

@functools.lru_cache(maxsize=None)
def small(k):
    return (H.where_of(k) or {}).get('slot') in SMALL_SLOTS or npcpiecedata.PIECES.get(k, ('',))[0].startswith(SMALL_MODELS)

_MODEL = re.compile(rb'"\$0xe7cb9e1b":\{"\$0x41acf8eb":\{"\$data":"0x([0-9a-f]{16})"')

@functools.lru_cache(maxsize=None)
def model(k):
    m = _MODEL.search(L.CUSTOM_CACHE.get(k, b''))
    return m and m.group(1)

def _drawn(t, who):
    st = L.worn_state(t, who)
    return {L._kitid(e) for e in st['cache'][1][:L.CACHE_N]} if st['cache'] else set()

def _own(t, who, picked=()):
    st, seen = L.worn_state(t, who), {}
    for e in st['cache'][1] if st['cache'] else ():
        seen.setdefault(L._kitid(e), e)
    return {k: e for k, e in seen.items() if (garment(k) or k in L.EYE_COLOUR_KITS) and e != L.CUSTOM_CACHE[k] and k not in picked}

def _outfits(t, who, first=(), had=()):
    st = L.worn_state(t, who)
    worn = [k for k, _ in (st['kits'][1] or [])] if st['kits'] else []
    want = [int(x, 16) for x in first if L.HEX.match(str(x))]
    front, kept, rest, games, held = [], [], [], set(), set(worn)
    for r in json.loads(bytes(t[slice(*L._entry(t, who)[L.K_SAVED])])):
        slot = int(r['$key'], 16)
        if slot not in L.OUTFIT_SLOTS:
            continue
        kits, label = [x[L.K_KIT]['$data'][2:].lower() for x in r[L.K_KITS]], int(r[K_LABEL]['$data'], 16)
        held |= set(kits)
        if slot in want:
            front.append((want.index(slot), kits))
        elif label == O.OUTFIT_LABEL:
            rest += kits
        else:
            games |= set(kits)
            kept += [k for k in kits if k in had]
    mine = [k for _, ks in sorted(front) for k in ks]
    mine = [k for k in worn if k not in games or k in mine + kept + rest] + mine
    seen, again = {model(k) for k in mine if garment(k)}, []
    for k in dict.fromkeys(kept + rest):
        if not garment(k) or (model(k) and model(k) in seen):
            again.append(k)
        else:
            seen.add(model(k))
            mine.append(k)
    order = list(dict.fromkeys(mine + again))
    return [k for k in order if k in worn or not small(k)] + [k for k in order if k not in worn and small(k)], held

def _plan(t, who, first=(), had=(), own=None):
    own = own or {}
    st = L.worn_state(t, who)
    if st['cache'] is None or len(st['cache'][1]) < L.CACHE_N:
        return None
    span, entries = st['cache']
    ids = [L._kitid(e) for e in entries]
    mine, held = _outfits(t, who, first, had)
    worn = {k for k, _ in (st['kits'][1] or [])} if st['kits'] else set()
    need = [k for k in mine if garment(k) and k not in ids[:L.CACHE_N]]
    recolour = [i for i, k in enumerate(ids) if k in own and entries[i] == L.CUSTOM_CACHE[k]]
    if not need and not recolour:
        return None
    end = L.CACHE_A
    while end and entries[end - 1] == L.EMPTY_ENTRY:
        end -= 1
    room = [i for i in range(L.CACHE_A, L.CACHE_A + L.CACHE_B) if entries[i] == L.EMPTY_ENTRY] + list(range(end, L.CACHE_A))
    room += [i for i in range(end) if garment(ids[i]) and ids[i] not in held and entries[i] == L.CUSTOM_CACHE[ids[i]]]
    big = sum(k in worn or not small(k) for k in need)
    if big > len(room):
        give = [i for i in [*range(end), *range(L.CACHE_A, L.CACHE_A + L.CACHE_B)] if garment(ids[i]) and small(ids[i]) and i not in room and ids[i] not in worn
                and entries[i] == L.CUSTOM_CACHE[ids[i]]]
        give = sorted(give, key=lambda i: -mine.index(ids[i]) if ids[i] in mine else -len(mine))[:big - len(room)]
        room += give
        need += [ids[i] for i in give]
    got = list(entries)
    for i in recolour:
        got[i] = own[ids[i]]
    for i, k in zip(room, need):
        got[i] = own.get(k, L.CUSTOM_CACHE[k])
    return span, got, need[:len(room)], need[len(room):]

def apply(b, who=L.WHO, before=None, picked=None):
    log = []
    for w in who:
        try:
            s = fl.Save(b)
            t = s.text(L.LOOKS)
            was = fl.Save(before).text(L.LOOKS) if before else None
            had = _drawn(was, w) if before else ()
            own = _own(was, w, (picked or {}).get(w, ())) if before else {}
            plan = _plan(t, w, who[w] if isinstance(who, dict) else (), had, own)
        except (fl.FeatureError, KeyError, ValueError, IndexError, TypeError, StopIteration):
            continue
        if plan is None:
            continue
        span, got, placed, left = plan
        if got != L.worn_state(t, w)['cache'][1]:
            t2 = bytes(t[:span[0]]) + b'[' + b','.join(got) + b']' + bytes(t[span[1]:])
            want, now = json.loads(bytes(t)), json.loads(t2)
            e = next(x for x in want[fl.CODE][fl.key(L.LOOKS)][L.K_OUTFITS] if x.get('$key') == '0x%08x' % L.P.OUTFIT_KEY[w])
            e[L.K_CACHE] = [json.loads(x) for x in got]
            if want != now:
                raise fl.FeatureError('verify_failed', '%s, outfit drawing data' % w)
            s.set_text(L.LOOKS, t2)
            b = s.build()
        if not placed and not left:
            continue
        log.append({'what': 'outfits', 'step': 'drawn', 'character': w, 'from': '', 'to': len(placed), 'pieces': placed,
                    'label': 'Drawing data for clothes in saved outfits (%s)' % NAME[w], 'noRoom': left, 'experimental': True})
    return b, log

def room(b, before, edit):
    out = {}
    for w in ('lucia', 'jason'):
        slots = (edit.get(w) or {}).get('slots') if isinstance(edit.get(w), dict) else None
        if not slots:
            continue
        _, log = apply(b, {w: list(slots)}, before)
        out[w] = {'left': [[k, (H.where_of(k) or {}).get('slot'), small(k)] for x in log for k in x['noRoom']]}
    return out

def missing(b):
    out, t = {}, fl.Save(b).text(L.LOOKS)
    for w in ('lucia', 'jason'):
        try:
            plan = _plan(t, w, own=_own(t, w))
        except (fl.FeatureError, KeyError, ValueError, IndexError, TypeError, StopIteration):
            continue
        if plan and (plan[2] or plan[3]):
            out[w] = {n: [[k, (H.where_of(k) or {}).get('slot'), small(k)] for k in ks] for n, ks in (('add', plan[2]), ('left', plan[3]))}
    return out
