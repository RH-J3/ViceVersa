# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import io
import json
import os
import re
import shutil
import struct
import time
import uuid
import zipfile
import zlib

import xboxsave

IMAGE_RE = re.compile(r'sdimg_(SAVEDATASARC[0-9]{4}|sce_sdmemory)')
AUTOSAVE_IMAGE = 'sdimg_sce_sdmemory'
PFS_MAGIC = xboxsave.PFS_MAGIC
PFS_BLOCK = xboxsave.PFS_BLOCK
MAX_IMAGE = 32 * 1024 * 1024
MAX_UPLOAD = 192 * 1024 * 1024
MAX_ZIP_ENTRIES = 4096
KEYSTONE_SIZE = 96
ACCOUNT_RE = re.compile(r'[0-9A-Fa-f]{16}')
SFO_UTF8 = 0x204

class EncSaveError(Exception):

    def __init__(self, code, detail='', found=None):
        super().__init__('%s %s' % (code, detail))
        self.code, self.detail, self.found = code, detail, found

def canon_image(name):
    n = base_name(name)
    m = re.fullmatch(r'sdimg_(savedatasarc([0-9]{4})|sce_sdmemory)', n, re.I)
    if not m:
        return None
    return 'sdimg_SAVEDATASARC' + m.group(2) if m.group(2) else AUTOSAVE_IMAGE

def loose_image(name):
    m = re.fullmatch(r'(sdimg_(?:savedatasarc[0-9]{4}|sce_sdmemory))%s(?:\.[A-Za-z0-9]{1,12})?' % xboxsave.COPY_SUFFIX,
                     base_name(name), re.I)
    return canon_image(m.group(1)) if m else None

def inner_name(image):
    return 'memory.dat' if image == AUTOSAVE_IMAGE else image.replace('sdimg_SAVEDATA', '')

def is_image(data):
    return (PFS_BLOCK <= len(data) <= MAX_IMAGE and len(data) % PFS_BLOCK == 0
            and bytes(data[8:12]) == PFS_MAGIC)

def _refuse_decrypted(name, data):
    if bytes(data[:4]) in (b'JSAV', b'ASAV') or bytes(data[:7]) == b'SLAYER1':
        raise EncSaveError('enc_decrypted', name)

def base_name(name):
    return str(name or '').replace('\\', '/').rstrip('/').rsplit('/', 1)[-1][:200]

def read_upload(name, data):
    if not 0 < len(data) <= MAX_UPLOAD:
        raise EncSaveError('enc_too_big', '%d bytes' % len(data))
    name = base_name(name)
    if bytes(data[:2]) == b'PK':
        return _read_zip(data)
    _refuse_decrypted(name, data)
    if not is_image(data):
        why = xboxsave.not_a_save(data, name)
        raise EncSaveError(why if why in ('file_partial', 'file_web_page', 'file_archive') else 'enc_not_image', name)
    image = canon_image(name) or loose_image(name)
    if not image:
        raise EncSaveError('enc_bad_name', name)
    return {image: bytes(data)}

def _mac_junk(path):
    parts = str(path).replace('\\', '/').split('/')
    return any(p.lower() == '__macosx' for p in parts) or parts[-1].startswith('._') or parts[-1] == '.DS_Store'

def zip_found(infos):
    files = [i.filename.replace('\\', '/') for i in infos if not i.is_dir() and not i.filename.endswith('\\')
             and not _mac_junk(i.filename)]
    names = []
    for f in sorted(files, key=str.casefold):
        n = base_name(f)
        if n not in names:
            names.append(n)
    return {'files': len(files), 'names': names[:12]}

def _read_zip(data):
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
        infos = z.infolist()
    except (zipfile.BadZipFile, zipfile.LargeZipFile, ValueError, EOFError, NotImplementedError):
        raise EncSaveError('enc_not_image', 'not a usable zip') from None
    if len(infos) > MAX_ZIP_ENTRIES:
        raise EncSaveError('enc_not_image', 'too many entries')
    found, decrypted = {}, False
    for i in infos:
        if i.is_dir() or i.filename.endswith('\\') or _mac_junk(i.filename):
            continue
        n = base_name(i.filename)
        if n.lower() == 'memory.dat' or re.fullmatch(r'SARC[0-9]{4}', n, re.I):
            decrypted = True
        n = canon_image(n)
        if not n:
            continue
        if n in found:
            raise EncSaveError('enc_two_copies', n)
        if not 0 < i.file_size <= MAX_IMAGE:
            raise EncSaveError('enc_not_image', n)
        try:
            with z.open(i) as f:
                b = f.read(MAX_IMAGE + 1)
        except (zipfile.BadZipFile, ValueError, EOFError, NotImplementedError, RuntimeError, OSError, zlib.error):
            raise EncSaveError('enc_not_image', n) from None
        if not is_image(b):
            raise EncSaveError('enc_not_image', n)
        found[n] = b
    if not found:
        raise EncSaveError('enc_decrypted' if decrypted else 'enc_none', 'no story save image in the zip',
                           None if decrypted else zip_found(infos))
    return dict(sorted(found.items(), key=lambda kv: (kv[0] == AUTOSAVE_IMAGE, kv[0])))

def _sfo_entries(sfo):
    try:
        magic, _ver, kt, dt, n = struct.unpack_from('<4sIIII', sfo, 0)
        if magic != b'\0PSF' or n > 1024:
            raise ValueError
        out = []
        for i in range(n):
            ko, fmt, ln, _mx, do = struct.unpack_from('<HHIII', sfo, 20 + 16 * i)
            end = sfo.index(b'\0', kt + ko)
            out.append((sfo[kt + ko:end].decode('ascii'), fmt, ln, dt + do))
        return out
    except (struct.error, ValueError, UnicodeDecodeError):
        raise EncSaveError('enc_bad_sfo', 'param.sfo can not be read') from None

def account_of(sfo):
    for key, fmt, ln, at in _sfo_entries(sfo):
        if key == 'ACCOUNT_ID':
            if fmt == SFO_UTF8 or ln != 8 or at + 8 > len(sfo):
                raise EncSaveError('enc_no_account', 'ACCOUNT_ID is not 8 bytes')
            return bytes(sfo[at:at + 8]).hex()
    raise EncSaveError('enc_no_account', 'param.sfo has no ACCOUNT_ID')

def with_account(sfo, account):
    account = checked_account(account)
    for key, fmt, ln, at in _sfo_entries(sfo):
        if key == 'ACCOUNT_ID' and fmt != SFO_UTF8 and ln == 8:
            out = bytearray(sfo)
            out[at:at + 8] = bytes.fromhex(account)
            return bytes(out)
    raise EncSaveError('enc_no_account', 'param.sfo has no ACCOUNT_ID')

def checked_account(account):
    if not isinstance(account, str) or not ACCOUNT_RE.fullmatch(account.strip()):
        raise EncSaveError('enc_bad_account', 'an account ID is 16 hex digits')
    return account.strip().lower()

def newer_header(asav, now=None):
    try:
        h = xboxsave.parse_header(asav)
    except xboxsave.XboxSaveError as e:
        raise EncSaveError('enc_bad_template', e.detail) from None
    if not h.checksum_ok:
        raise EncSaveError('enc_bad_checksum', 'the header checksum of the save does not match')
    when = max(int(time.time() if now is None else now), h.time + 1)
    b = bytearray(asav)
    struct.pack_into('<Q', b, xboxsave.OFF_TIME, when)
    struct.pack_into('<I', b, xboxsave.OFF_CHECKSUM, xboxsave.header_checksum(bytes(b)))
    back = xboxsave.parse_header(bytes(b))
    if not back.checksum_ok or back.time != when or bytes(b[:xboxsave.OFF_TIME]) != bytes(asav[:xboxsave.OFF_TIME]):
        raise EncSaveError('enc_bad_checksum', 'the new header does not check out')
    return bytes(b), when

def _slayer_asav(chives):
    if not chives.startswith(b'SLAYER1\0'):
        return None
    at = 12
    while at + 4 <= len(chives):
        nlen = struct.unpack_from('<I', chives, at)[0]
        at += 4 + nlen
        if at + 8 > len(chives):
            return None
        size = struct.unpack_from('<Q', chives, at)[0]
        at += 8
        if at + size > len(chives):
            return None
        if chives[at:at + 4] == b'ASAV':
            return at, size
        at += size
    return None

def newer_chives(chives, now=None):
    where = _slayer_asav(chives)
    if where is None or where[1] < xboxsave.HDR:
        raise EncSaveError('enc_no_template', 'chives.dat holds no save container')
    start, size = where
    head, when = newer_header(chives[start:start + xboxsave.HDR], now)
    out = bytearray(chives)
    out[start:start + xboxsave.HDR] = head
    return bytes(out), when

SLOT_SLACK = 0x10000
SLOT_MARGIN = 16

_PACKED = []
_PACKED_KEEP = 4

def packed_size(jsav):
    jsav = bytes(jsav)
    for seen, size in list(_PACKED):
        if seen == jsav:
            return size
    comp = len(xboxsave.lz4_compress(jsav))
    size = xboxsave.HDR + comp + 16 - comp % 16 + xboxsave.TAG
    _PACKED.append((jsav, size))
    del _PACKED[:-_PACKED_KEEP]
    return size

def slot_for(jsav):
    need = packed_size(jsav)
    want = need + max(SLOT_SLACK, need // SLOT_MARGIN)
    return want + (-want % 16)

def roomy_chives(chives, jsav, inner):
    where = _slayer_asav(chives)
    if inner == 'memory.dat' or where is None:
        return chives, None, None
    start, size = where
    try:
        h = xboxsave.parse_header(chives[start:start + size])
    except xboxsave.XboxSaveError:
        return chives, size, size
    if h.autosave or not xboxsave.HDR < h.end <= size:
        return chives, size, size
    new = max(h.end, slot_for(jsav))
    if new == size:
        return chives, size, size
    asav = chives[start:start + min(size, new)] + bytes(max(0, new - size))
    return chives[:start - 8] + struct.pack('<Q', new) + asav + chives[start + size:], size, new

def sce_sys_problem(top):
    sys_dir = os.path.join(top, 'sce_sys')
    if not os.path.isfile(os.path.join(sys_dir, 'param.sfo')):
        return 'enc_no_sfo'
    k = os.path.join(sys_dir, 'keystone')
    if not os.path.isfile(k) or os.path.getsize(k) != KEYSTONE_SIZE:
        return 'enc_no_keystone'
    if not os.path.isfile(os.path.join(top, 'chives.dat')):
        return 'enc_no_template'
    if not os.path.isfile(os.path.join(top, 'chives.json')):
        return 'enc_no_layout'
    return None

def image_size_of(top):
    try:
        with open(os.path.join(top, 'chives.json'), encoding='utf-8') as f:
            v = json.load(f).get('original_image_size_bytes')
        return v if isinstance(v, int) and v > 0 else None
    except (OSError, ValueError, AttributeError):
        return None

SFO_BLOCKS_KEYS = ('SAVEDATA_BLOCKS', 'SYSTEM_BLOCKS')
SFO_BINARY = 0x004
PS5_PFS_VERSION = 2
PS5_PFS_MODE = 13
PFS_HDR_BLOCKS = 0x38

def sfo_blocks(sfo):
    found = {}
    for key, fmt, ln, at in _sfo_entries(sfo):
        if key in SFO_BLOCKS_KEYS:
            if fmt != SFO_BINARY or ln != 8 or at + 8 > len(sfo):
                return None
            found[key] = struct.unpack_from('<Q', sfo, at)[0]
    if len(found) != 2:
        return None
    return found['SAVEDATA_BLOCKS'], found['SYSTEM_BLOCKS']

def with_savedata_blocks(sfo, blocks):
    for key, fmt, ln, at in _sfo_entries(sfo):
        if key == 'SAVEDATA_BLOCKS' and fmt == SFO_BINARY and ln == 8 and at + 8 <= len(sfo):
            out = bytearray(sfo)
            struct.pack_into('<Q', out, at, blocks)
            return bytes(out)
    raise EncSaveError('enc_bad_sfo', 'param.sfo has no SAVEDATA_BLOCKS')

def _read_json(path):
    try:
        with open(path, encoding='utf-8') as f:
            v = json.load(f)
        return v if isinstance(v, dict) else None
    except (OSError, ValueError):
        return None

def _count(v):
    return v if isinstance(v, int) and not isinstance(v, bool) and v > 0 else None

def image_geometry(layout):
    if not isinstance(layout, dict) or str(layout.get('platform', 'PS5')).upper() != 'PS5':
        return None
    pfs = layout.get('pfs')
    if not isinstance(pfs, dict):
        return None
    blocks, bs = _count(pfs.get('block_count')), _count(pfs.get('block_size_bytes'))
    if blocks is None or bs is None:
        return None
    size = layout.get('original_image_size_bytes')
    if size is not None and size != blocks * bs:
        raise EncSaveError('enc_bad_layout', 'chives.json: %r blocks of %r bytes, but %r bytes' % (blocks, bs, size))
    copy = layout.get('sfo')
    sfo_copy = None
    if isinstance(copy, dict) and ('savedata_blocks' in copy or 'system_blocks' in copy):
        sfo_copy = (copy.get('savedata_blocks'), copy.get('system_blocks'))
    return {'blocks': blocks, 'blockSize': bs, 'bytes': blocks * bs, 'version': pfs.get('version'),
            'mode': pfs.get('mode_raw'), 'fsExt': pfs.get('fs_ext'), 'sfo': sfo_copy}

COW_BLOCK = 0x10000
COW_MAX_BLOCKS = 0xFFFFFFFF
COW_ALIGN = 16

def cow_geometry(top):
    path = os.path.join(top, 'chives.json')
    if os.path.isfile(path):
        layout = _read_json(path)
        pfs = layout.get('pfs') if layout else None
        if not isinstance(pfs, dict):
            return None
        g = {k: pfs.get(f) for k, f in (('version', 'version'), ('blockSize', 'block_size_bytes'),
                                         ('blocks', 'block_count'), ('fsExt', 'fs_ext'))}
        g['backups'] = pfs.get('backup_header_count', 0)
        g['bytes'] = layout.get('original_image_size_bytes')
        g['source'] = 'chives.json'
        return g
    try:
        with open(os.path.join(top, 'sce_sys', 'param.sfo'), 'rb') as f:
            counts = sfo_blocks(f.read())
    except (OSError, EncSaveError):
        return None
    if not counts or not counts[0]:
        return None
    blocks = counts[0] + counts[1]
    return {'source': 'param.sfo', 'version': PS5_PFS_VERSION, 'blockSize': COW_BLOCK, 'blocks': blocks,
            'fsExt': counts[1], 'backups': 1, 'bytes': blocks * COW_BLOCK}

def cow_problem(geo):
    if not geo or not _count(geo.get('fsExt')):
        return None
    blocks, system, backups = geo.get('blocks'), geo['fsExt'], geo.get('backups')
    where = '%s: ' % geo.get('source', 'chives.json')
    if geo.get('version') != PS5_PFS_VERSION:
        return where + 'PFS version %r, not %d' % (geo.get('version'), PS5_PFS_VERSION)
    if geo.get('blockSize') != COW_BLOCK:
        return where + 'blocks of %r bytes, not %d' % (geo.get('blockSize'), COW_BLOCK)
    if not _count(blocks) or blocks > COW_MAX_BLOCKS:
        return where + 'block count %r' % (blocks,)
    if system >= blocks:
        return where + 'system region %d of %d blocks' % (system, blocks)
    if blocks - system < 2:
        return where + '%d data blocks (%d - %d), at least 2 needed' % (blocks - system, blocks, system)
    if backups != 1:
        return where + 'backup_header_count %r, not 1' % (backups,)
    if geo.get('bytes') != blocks * COW_BLOCK:
        return where + '%r bytes for %d blocks' % (geo.get('bytes'), blocks)
    return None

def cow_unaligned(geo):
    if not geo or not _count(geo.get('fsExt')) or not _count(geo.get('blocks')):
        return None
    data = geo['blocks'] - geo['fsExt']
    if data < COW_ALIGN or not data % COW_ALIGN:
        return None
    return '%s: %d data blocks (%d - %d), not a whole number of %d: the worker fills %d and its last step fails' % (
        geo.get('source', 'chives.json'), data, geo['blocks'], geo['fsExt'], COW_ALIGN, data - data % COW_ALIGN)

def check_cow(top, size=True):
    geo = cow_geometry(top)
    problem = cow_problem(geo)
    if problem:
        raise EncSaveError('enc_cow_layout', problem)
    odd = cow_unaligned(geo) if size else None
    if odd:
        raise EncSaveError('enc_cow_size', odd)

def check_allocation(top):
    try:
        with open(os.path.join(top, 'sce_sys', 'param.sfo'), 'rb') as f:
            sfo = f.read()
    except OSError:
        return {'status': 'unchecked', 'why': 'no param.sfo'}
    counts = sfo_blocks(sfo)
    if counts is None or not all(counts):
        return {'status': 'unchecked', 'why': 'param.sfo gives no block counts'}
    geo = image_geometry(_read_json(os.path.join(top, 'chives.json')))
    if geo is None:
        return {'status': 'unchecked', 'why': 'chives.json gives no PS5 image geometry'}
    savedata, system = counts
    out = {'imageBlocks': geo['blocks'], 'imageBytes': geo['bytes'], 'savedata': savedata, 'system': system,
           'newSavedata': savedata, 'newImageBlocks': geo['blocks']}
    detail = 'image %d blocks, param.sfo %d savedata + %d system' % (geo['blocks'], savedata, system)
    if geo['blockSize'] != PFS_BLOCK:
        raise EncSaveError('enc_bad_layout', detail + ', blocks of %d bytes' % geo['blockSize'])
    if geo['sfo'] is not None and geo['sfo'] != (savedata, system):
        return dict(out, status='mismatch', why=detail + ', chives.json says %r + %r' % geo['sfo'])
    if geo['blocks'] == savedata + system:
        return _aligned(top, geo, dict(out, status='ok'))
    if geo['blocks'] == savedata + 2 * system:
        trusted = (geo['version'] == PS5_PFS_VERSION and geo['mode'] == PS5_PFS_MODE and geo['fsExt'] == system)
        if not trusted:
            return dict(out, status='mismatch', why=detail + ', a PFS geometry not known well enough to repair')
        cow = cow_problem(cow_geometry(top))
        if cow:
            return dict(out, status='mismatch', why=detail + ', not repaired: the encrypt worker would refuse it (%s)' % cow)
        return _aligned(top, geo, dict(out, status='repair', newSavedata=geo['blocks'] - system))
    return dict(out, status='mismatch', why=detail)

def _aligned(top, geo, out):
    system = out['system']
    cow = cow_geometry(top)
    if not cow_unaligned(cow) or cow.get('source') != 'chives.json' or cow_problem(cow):
        return out
    if not (geo['version'] == PS5_PFS_VERSION and geo['mode'] == PS5_PFS_MODE and geo['fsExt'] == system
            and cow['fsExt'] == system and cow['blocks'] == geo['blocks']):
        return out
    data = geo['blocks'] - system
    data -= data % COW_ALIGN
    return dict(out, status='align' if out['status'] == 'ok' else out['status'], newSavedata=data,
                newImageBlocks=data + system)

def _replace(path, data):
    tmp = path + '.alloc.tmp'
    with open(tmp, 'wb') as f:
        f.write(data)
    os.replace(tmp, path)

def normalize_allocation(top):
    report = check_allocation(top)
    check_cow(top, size=False)
    if report['status'] not in ('repair', 'align'):
        check_cow(top)
        return report
    resize = report['newImageBlocks'] != report['imageBlocks']
    sfo_path, layout_path = os.path.join(top, 'sce_sys', 'param.sfo'), os.path.join(top, 'chives.json')
    with open(sfo_path, 'rb') as f:
        old_sfo = f.read()
    new_sfo = with_savedata_blocks(old_sfo, report['newSavedata'])
    with open(layout_path, 'rb') as f:
        old_layout = f.read()
    layout = json.loads(old_layout.decode('utf-8'))
    copy = isinstance(layout.get('sfo'), dict) and 'savedata_blocks' in layout['sfo']
    if copy:
        layout['sfo']['savedata_blocks'] = report['newSavedata']
    if resize:
        layout['pfs']['block_count'] = report['newImageBlocks']
        layout['original_image_size_bytes'] = report['newImageBlocks'] * PFS_BLOCK
    new_layout = (json.dumps(layout, indent=2) + '\n').encode('utf-8') if copy or resize else None
    _replace(sfo_path, new_sfo)
    try:
        if new_layout is not None:
            _replace(layout_path, new_layout)
        back = check_allocation(top)
        if (back['status'] != 'ok' or back['savedata'] != report['newSavedata']
                or back['imageBlocks'] != report['newImageBlocks']):
            raise EncSaveError('enc_bad_layout', 'the repaired counts do not read back')
        check_cow(top)
    except BaseException:
        _replace(sfo_path, old_sfo)
        _replace(layout_path, old_layout)
        raise
    return dict(report, status='repaired')

def allocation_line(name, report):
    if report['status'] == 'unchecked':
        return 'Image allocation of %s: unchecked (%s).' % (name, report.get('why', ''))
    line = 'Image allocation of %s: %d blocks, param.sfo %d savedata + %d system' % (
        name, report['imageBlocks'], report['savedata'], report['system'])
    old, new = report.get('imageBlocks'), report.get('newImageBlocks', report.get('imageBlocks'))
    image = (', image %d -> %d blocks, a data region the encrypt worker can finish' % (old, new)) if new != old else ''
    if report['status'] == 'repaired':
        return line + '; SAVEDATA_BLOCKS %d -> %d%s.' % (report['savedata'], report['newSavedata'], image)
    if report['status'] in ('repair', 'align'):
        return line + '; SAVEDATA_BLOCKS goes to %d%s when it is encrypted.' % (report['newSavedata'], image)
    if report['status'] == 'mismatch':
        return line + '; not the declared size and not a known pattern, so left as it is (a PS Plus cloud copy may not ' \
            'download back, CE-100028-1).'
    return line + ', as declared.'

def check_allocation_result(path, report):
    with open(path, 'rb') as f:
        head = f.read(PFS_HDR_BLOCKS + 8)
    got = os.path.getsize(path)
    blocks = struct.unpack_from('<Q', head, PFS_HDR_BLOCKS)[0] if len(head) == PFS_HDR_BLOCKS + 8 else None
    if report.get('status') not in ('ok', 'repaired', 'mismatch'):
        return None
    if head[8:12] != PFS_MAGIC or got % PFS_BLOCK or blocks != got // PFS_BLOCK:
        raise EncSaveError('enc_bad_result', '%d bytes back, header %r blocks' % (got, blocks))
    declared = report['newSavedata'] + report['system']
    if got == declared * PFS_BLOCK:
        return None
    return 'the encrypted image is %d blocks, its param.sfo declares %d + %d = %d' % (
        got // PFS_BLOCK, report['newSavedata'], report['system'], declared)

FRESH_REVISION_ENV = 'SAVEGARAGE_FRESH_REVISION'
PARAMS_COMMITS = 0x4C
PARAMS_MTIME = 0x68
UUID_EPOCH = 0x01B21DD213814000
REVISION_LAG = 1000000
REVISION_SLACK = 5

def fresh_revision_env():
    return {'1': True, '0': False}.get(os.environ.get(FRESH_REVISION_ENV, '').strip())

def fresh_revision_setting():
    return False

def fresh_revision_on():
    forced = fresh_revision_env()
    return forced if forced is not None else bool(fresh_revision_setting())

def _sfo_value(sfo, name, length):
    for key, fmt, ln, at in _sfo_entries(sfo):
        if key == name:
            return at if fmt == SFO_BINARY and ln == length and at + length <= len(sfo) else None
    return None

def revision_of(sfo):
    rev_at, par_at = _sfo_value(sfo, 'SAVEDATA_REVISION', 16), _sfo_value(sfo, 'PARAMS', 1024)
    if rev_at is None or par_at is None:
        return None
    raw = bytes(sfo[rev_at:rev_at + 16])
    u = uuid_le(raw)
    if u is None:
        return None
    when = (u.time - UUID_EPOCH) / 1e7
    mtime = struct.unpack_from('<Q', sfo, par_at + PARAMS_MTIME)[0]
    if abs(when - mtime) > REVISION_SLACK:
        return None
    return {'revision': raw.hex(), 'time': when, 'mtime': mtime,
            'commits': struct.unpack_from('<I', sfo, par_at + PARAMS_COMMITS)[0]}

def container_time(top):
    try:
        with open(os.path.join(top, 'chives.dat'), 'rb') as f:
            chives = f.read()
        start, size = _slayer_asav(chives)
        return xboxsave.parse_header(chives[start:start + size]).time
    except (OSError, TypeError, struct.error, xboxsave.XboxSaveError):
        return None

def stale_revision(sfo, saved):
    try:
        r = revision_of(sfo)
    except EncSaveError:
        return False
    return bool(r) and saved > r['mtime'] + REVISION_SLACK

def uuid_le(raw):
    u = uuid.UUID(bytes_le=bytes(raw))
    if u.version != 1 or u.variant != uuid.RFC_4122:
        return None
    return u

def fresh_revision(sfo, now=None, rand=os.urandom):
    old = revision_of(sfo)
    if old is None:
        return sfo, None
    now = int(time.time() if now is None else now)
    if now <= old['mtime']:
        now = old['mtime'] + 1
    node = uuid_le(bytes.fromhex(old['revision'])).node
    stamp = now * 10000000 + REVISION_LAG + UUID_EPOCH
    seq = struct.unpack('<H', rand(2))[0] & 0x3FFF
    new = uuid.UUID(fields=(stamp & 0xFFFFFFFF, (stamp >> 32) & 0xFFFF, ((stamp >> 48) & 0x0FFF) | 0x1000,
                            0x80 | (seq >> 8), seq & 0xFF, node))
    out = bytearray(sfo)
    rev_at, par_at = _sfo_value(sfo, 'SAVEDATA_REVISION', 16), _sfo_value(sfo, 'PARAMS', 1024)
    out[rev_at:rev_at + 16] = new.bytes_le
    struct.pack_into('<Q', out, par_at + PARAMS_MTIME, now)
    struct.pack_into('<I', out, par_at + PARAMS_COMMITS, min(old['commits'] + 1, 0xFFFFFFFF))
    return bytes(out), {'old': old, 'new': revision_of(bytes(out))}

def refresh_revision(top, now=None):
    if not fresh_revision_on():
        return None
    path = os.path.join(top, 'sce_sys', 'param.sfo')
    try:
        with open(path, 'rb') as f:
            sfo = f.read()
    except OSError:
        return None
    out, info = fresh_revision(sfo, now)
    if info:
        _replace(path, out)
    return info

def revision_line(name, info):
    if not info:
        return 'Save revision of %s: kept as it was (param.sfo has no revision the PS5 wrote).' % name
    return 'Save revision of %s: a new one, as a game save makes (Experimental): saved %s -> %s, commit %d -> %d.' % (
        name, _utc(info['old']['mtime']), _utc(info['new']['mtime']), info['old']['commits'], info['new']['commits'])

def _utc(t):
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(t))

def build_workspace(source, image, jsav, account, work, now=None):
    problem = sce_sys_problem(source)
    if problem:
        raise EncSaveError(problem, 'in the decrypted copy')
    account = checked_account(account)
    ws_root = os.path.join(work, 'ws')
    if os.path.exists(ws_root):
        shutil.rmtree(ws_root)
    ws = os.path.join(ws_root, image)
    shutil.copytree(source, ws)
    with open(os.path.join(ws, inner_name(image)), 'wb') as f:
        f.write(jsav)
    with open(os.path.join(ws, 'chives.dat'), 'rb') as f:
        chives, when = newer_chives(f.read(), now)
    chives = roomy_chives(chives, jsav, inner_name(image))[0]
    with open(os.path.join(ws, 'chives.dat'), 'wb') as f:
        f.write(chives)
    alloc = normalize_allocation(ws)
    revision = refresh_revision(ws, when)
    sfo_path = os.path.join(ws, 'sce_sys', 'param.sfo')
    with open(sfo_path, 'rb') as f:
        sfo = f.read()
    changed = account_of(sfo) != account
    if changed:
        with open(sfo_path, 'wb') as f:
            f.write(with_account(sfo, account))
    z = os.path.join(work, image + '.zip')
    with zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for root, ds, fs in os.walk(ws):
            ds.sort()
            for f in sorted(fs):
                fp = os.path.join(root, f)
                zf.write(fp, os.path.relpath(fp, ws_root).replace(os.sep, '/'))
    made = {'time': when, 'account': account, 'accountChanged': changed, 'allocation': alloc}
    if revision:
        made['revision'] = revision
    return z, made

def check_result(path, size):
    with open(path, 'rb') as f:
        head = f.read(PFS_HDR_BLOCKS + 8)
    got = os.path.getsize(path)
    if got != size or head[8:12] != PFS_MAGIC:
        own = '%d blocks' % struct.unpack_from('<Q', head, PFS_HDR_BLOCKS)[0] if head[8:12] == PFS_MAGIC and len(head) == PFS_HDR_BLOCKS + 8 else 'no PFS header'
        raise EncSaveError('enc_size_changed', '%d bytes back, %d expected; its header: %s' % (got, size, own))
