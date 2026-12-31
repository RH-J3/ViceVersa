# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import base64
import json
import re
import struct
import zlib

import featurelib as fl
import sharecode2 as sc2

VERSION = 1
VERSION2 = sc2.OUTFIT_VERSION
PREFIX = 'SG%d' % VERSION
FILE_FORMAT, FILE_VERSION, FILE_EXT = 'save-garage-outfits', 1, '.sgoutfit.json'
LEGACY_FORMAT = 'save-garage-outfit'
WHO = {'L': 'lucia', 'J': 'jason'}
LETTER = {v: k for k, v in WHO.items()}
MAX_KITS = 60
MAX_CODE = 1500
MAX_FILE = 256 * 1024
MAX_OUTFITS = 50
MAX_NAME = 100
HEX8 = re.compile(r'[0-9a-fA-F]{8}')
B64 = re.compile(r'[A-Za-z0-9_-]*')
OUTFIT_KEYS = {'character', 'label', 'flag', 'kits', 'name', 'pieces'}
CTRL = re.compile(r'[\x00-\x1f\x7f<>]')

def _err(code, detail=None):
    e = fl.FeatureError(code)
    if detail:
        e.detail = detail
    return e

def _h(v):
    return '%08x' % v

def encode(who, kits, label, flag=0):
    letter, ks, lab = _checked(who, kits, label, flag)
    return sc2.encode_outfit(letter, ks, lab, flag)

def _checked(who, kits, label, flag):
    if who not in LETTER:
        raise _err('share_bad_code', 'character')
    n = lambda v: v if isinstance(v, int) and not isinstance(v, bool) else int(v, 16)
    ks = [(n(g), n(s)) for g, s in kits]
    lab = n(label) if label not in (None, '') else 0
    if len(ks) > MAX_KITS or not 0 <= flag <= 999 or not all(0 < g <= 0xffffffff and 0 < s <= 0xffffffff for g, s in ks) \
            or not 0 <= lab <= 0xffffffff or len({g for g, _ in ks}) != len(ks):
        raise _err('share_bad_code', 'outfit')
    _check_outfit(ks, lab, flag, 'share_bad_code')
    return LETTER[who], ks, lab

def encode_sg1(who, kits, label, flag=0):
    if who not in LETTER:
        raise _err('share_bad_code', 'character')
    n = lambda v: v if isinstance(v, int) and not isinstance(v, bool) else int(v, 16)
    ks = [(n(g), n(s)) for g, s in kits]
    lab = n(label) if label not in (None, '') else 0
    if len(ks) > MAX_KITS or not 0 <= flag <= 999 or not all(0 < g <= 0xffffffff and 0 < s <= 0xffffffff for g, s in ks) \
            or not 0 <= lab <= 0xffffffff or len({g for g, _ in ks}) != len(ks):
        raise _err('share_bad_code', 'outfit')
    states = []
    for _, s in ks:
        if s not in states:
            states.append(s)
    body = struct.pack('>IHB', lab, flag, len(states)) + b''.join(struct.pack('>I', s) for s in states) \
        + struct.pack('>B', len(ks)) + b''.join(struct.pack('>IB', g, states.index(s)) for g, s in ks)
    letter = LETTER[who]
    crc = zlib.crc32((PREFIX + letter).encode('ascii') + body) & 0xffffffff
    return '%s-%s-%s' % (PREFIX, letter, base64.urlsafe_b64encode(body + struct.pack('>I', crc)).decode('ascii').rstrip('='))

SPACE = '[ \\t\\r\\n\\f\\v\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]'
INVISIBLE = re.compile('[\\u00ad\\u200b-\\u200d\\u2060\\ufeff]')
DASHES = re.compile('[\\u2010-\\u2015\\u2212\\ufe58\\ufe63\\uff0d]')
HEAD = re.compile('(?<![A-Za-z0-9_/-])SG' + SPACE + '*(\\d{1,3})' + SPACE + '*-' + SPACE + '*([A-Za-z])' + SPACE + '*-', re.I)
PIECE = re.compile(SPACE + '*([A-Za-z0-9_-]+)')

def clean(text):
    return candidates(text)[0]

def candidates(text):
    if not isinstance(text, str):
        raise _err('share_empty')
    if len(text) > MAX_CODE * 4:
        raise _err('share_too_long')
    t = DASHES.sub('-', INVISIBLE.sub('', text))
    m = HEAD.search(t)
    if not m:
        t = re.sub(SPACE + '+', '', t).strip('`\'"<>*_|~')
        if not t:
            raise _err('share_empty')
        if len(t) > MAX_CODE:
            raise _err('share_too_long')
        return [t]
    head = 'SG%s-%s-' % (m.group(1), m.group(2))
    pieces, at = [], m.end()
    while True:
        p = PIECE.match(t, at)
        if not p:
            break
        pieces.append(p.group(1))
        at = p.end()
        if sum(map(len, pieces)) > MAX_CODE:
            break
    out = []
    for k in range(1, len(pieces) + 1):
        c = head + ''.join(pieces[:k])
        for x in (c, c.rstrip('_')):
            if len(x) <= MAX_CODE and x not in out:
                out.append(x)
    if not out:
        if pieces:
            raise _err('share_too_long')
        out = [head]
    return out

def decode(text):
    cs = candidates(text)
    err = None
    for t in cs:
        try:
            return _decode_any(t)
        except fl.FeatureError as e:
            if str(e) != 'share_checksum':
                raise
            err = e
    raise err

def _decode_any(t):
    m = re.fullmatch(r'(?i)SG(\d{1,3})-([A-Za-z])-(.*)', t)
    if not m or int(m.group(1)) != VERSION2:
        return _decode(t)
    letter = m.group(2).upper()
    if letter not in WHO:
        raise _err('share_bad_code', 'character')
    label, flag, kits = sc2.decode_outfit(letter, m.group(3))
    _check_outfit(kits, label, flag, 'share_bad_code')
    return {'character': WHO[letter], 'label': _h(label), 'flag': flag, 'kits': [[_h(g), _h(s)] for g, s in kits]}

def _decode(t):
    m = re.fullmatch(r'(?i)SG(\d{1,3})-([A-Za-z])-(.*)', t)
    if not m:
        raise _err('share_not_code')
    if int(m.group(1)) != VERSION:
        raise _err('share_version', m.group(1))
    letter, data = m.group(2).upper(), m.group(3)
    if letter not in WHO:
        raise _err('share_bad_code', 'character')
    if not B64.fullmatch(data) or len(data) % 4 == 1:
        raise _err('share_checksum')
    raw = base64.urlsafe_b64decode(data + '=' * (-len(data) % 4))
    if base64.urlsafe_b64encode(raw).decode('ascii').rstrip('=') != data or len(raw) < 4:
        raise _err('share_checksum')
    body, (crc,) = raw[:-4], struct.unpack('>I', raw[-4:])
    if zlib.crc32((PREFIX + letter).encode('ascii') + body) & 0xffffffff != crc:
        raise _err('share_checksum')
    try:
        label, flag, ns = struct.unpack_from('>IHB', body, 0)
        at = 7
        if ns > MAX_KITS:
            raise ValueError('states')
        states = list(struct.unpack_from('>%dI' % ns, body, at))
        at += 4 * ns
        (nk,) = struct.unpack_from('>B', body, at)
        at += 1
        if nk > MAX_KITS:
            raise ValueError('kits')
        kits = []
        for _ in range(nk):
            g, i = struct.unpack_from('>IB', body, at)
            at += 5
            if i >= ns:
                raise ValueError('state index')
            kits.append((g, states[i]))
        if at != len(body):
            raise ValueError('trailing bytes')
    except (struct.error, ValueError) as e:
        raise _err('share_bad_code', str(e)) from e
    _check_outfit(kits, label, flag, 'share_bad_code')
    return {'character': WHO[letter], 'label': _h(label), 'flag': flag, 'kits': [[_h(g), _h(s)] for g, s in kits]}

def _check_outfit(kits, label, flag, code):
    if not 0 <= flag <= 999:
        raise _err(code, 'flag')
    if any(not g or not s for g, s in kits):
        raise _err(code, 'zero hash')
    if len({g for g, _ in kits}) != len(kits):
        raise _err(code, 'a garment twice')
    if kits and not label:
        raise _err(code, 'no name')
    if not kits and flag:
        raise _err(code, 'flag without garments')

def build_file(outfits):
    out = []
    for o in outfits:
        x = {'character': o['character'], 'label': o['label'], 'flag': o.get('flag', 0), 'kits': [list(k) for k in o['kits']]}
        if o.get('name'):
            x['name'] = o['name']
        if o.get('pieces'):
            x['pieces'] = dict(o['pieces'])
        out.append(x)
    text = json.dumps({'format': FILE_FORMAT, 'version': FILE_VERSION, 'outfits': out}, indent=2, ensure_ascii=False)
    parse_file(text)
    return text

def _hex8(v, what):
    if not isinstance(v, str) or not HEX8.fullmatch(v):
        raise _err('share_bad_file', what)
    return int(v, 16)

def _name(v, what):
    if v is None:
        return None
    if not isinstance(v, str) or len(v) > MAX_NAME or CTRL.search(v):
        raise _err('share_bad_file', what)
    return v

def _outfit(o, i):
    where = 'outfit %d' % (i + 1)
    if not isinstance(o, dict) or set(o) - OUTFIT_KEYS or not {'character', 'label', 'kits'} <= set(o):
        raise _err('share_bad_file', where + ': fields')
    who = o['character']
    if not isinstance(who, str) or who not in LETTER:
        raise _err('share_bad_file', where + ': character')
    label = _hex8(o['label'], where + ': label')
    flag = o.get('flag', 0)
    if not isinstance(flag, int) or isinstance(flag, bool) or not 0 <= flag <= 999:
        raise _err('share_bad_file', where + ': flag')
    kits = o['kits']
    if not isinstance(kits, list) or len(kits) > MAX_KITS:
        raise _err('share_bad_file', where + ': kits')
    ks = []
    for k in kits:
        if not isinstance(k, list) or len(k) != 2:
            raise _err('share_bad_file', where + ': kits')
        ks.append((_hex8(k[0], where + ': garment'), _hex8(k[1], where + ': state')))
    _check_outfit(ks, label, flag, 'share_bad_file')
    x = {'character': who, 'label': _h(label), 'flag': flag, 'kits': [[_h(g), _h(s)] for g, s in ks]}
    name = _name(o.get('name'), where + ': name')
    if name:
        x['name'] = name
    pieces = o.get('pieces')
    if pieces is not None:
        if not isinstance(pieces, dict) or len(pieces) > MAX_KITS:
            raise _err('share_bad_file', where + ': pieces')
        have = {g for g, _ in ks}
        ps = {}
        for g, n in pieces.items():
            if _hex8(g, where + ': pieces') not in have:
                raise _err('share_bad_file', where + ': pieces')
            ps[g.lower()] = _name(n, where + ': pieces')
        x['pieces'] = ps
    return x

def parse_file(text):
    if isinstance(text, (bytes, bytearray)):
        if len(text) > MAX_FILE:
            raise _err('share_too_big')
        try:
            text = bytes(text).decode('utf-8-sig')
        except UnicodeDecodeError as e:
            raise _err('share_bad_file', 'not UTF-8') from e
    if not isinstance(text, str):
        raise _err('share_bad_file')
    if len(text.encode('utf-8')) > MAX_FILE:
        raise _err('share_too_big')
    text = text.lstrip('﻿')
    try:
        obj = json.loads(text, parse_constant=lambda c: (_ for _ in ()).throw(ValueError(c)))
    except (ValueError, RecursionError) as e:
        raise _err('share_bad_file', 'not JSON') from e
    if not isinstance(obj, dict):
        raise _err('share_bad_file')
    if obj.get('format') == LEGACY_FORMAT:
        if obj.get('version') != 1 or set(obj) - {'format', 'version', 'character', 'slot', 'label', 'labelName', 'flag', 'kits'}:
            raise _err('share_version' if obj.get('version') != 1 else 'share_bad_file', 'export')
        o = {k: obj[k] for k in ('character', 'label', 'flag', 'kits') if k in obj}
        if isinstance(obj.get('labelName'), str):
            o['name'] = obj['labelName']
        return [_outfit(o, 0)]
    if obj.get('format') != FILE_FORMAT:
        raise _err('share_bad_file', 'format')
    if obj.get('version') != FILE_VERSION:
        raise _err('share_version', str(obj.get('version')))
    if set(obj) - {'format', 'version', 'outfits'}:
        raise _err('share_bad_file', 'fields')
    outfits = obj.get('outfits')
    if not isinstance(outfits, list) or not outfits:
        raise _err('share_bad_file', 'outfits')
    if len(outfits) > MAX_OUTFITS:
        raise _err('share_too_big')
    return [_outfit(o, i) for i, o in enumerate(outfits)]

def read(body):
    if not isinstance(body, dict):
        raise _err('share_empty')
    if isinstance(body.get('code'), str):
        return {'outfits': [decode(body['code'])]}
    if isinstance(body.get('file'), str):
        return {'outfits': parse_file(body['file'])}
    raise _err('share_empty')

GENERIC = 'cbe62f7c'

def fit(o, labels, slot_flag=0):
    x = dict(o)
    notes = []
    if x.get('kits') and x.get('flag') and x['flag'] != slot_flag:
        notes.append({'what': 'flag', 'from': x['flag'], 'to': 0})
        x['flag'] = 0
    known = {str(h).lower() for h in labels or ()} | {GENERIC}
    if x.get('kits') and x.get('label') and x['label'].lower() not in known:
        notes.append({'what': 'label', 'from': x['label'], 'to': GENERIC})
        x['label'] = GENERIC
    return x, notes

def target(o, allow_unwritten=False):
    t = {'kits': [list(k) for k in o['kits']], 'label': o['label'], 'flag': o['flag']}
    if allow_unwritten and t['kits']:
        t['allowUnwritten'] = True
    return t
