# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json
import os
import re
import shutil
import tempfile
import time
from pathlib import Path

FOLDER = 'removed'
AUTOSAVE = 'sdimg_sce_sdmemory'
REMOVABLE = re.compile(r'sdimg_SAVEDATASARC[0-9]{4}')
STORY = re.compile(r'sdimg_(?:SAVEDATASARC[0-9]{4}|sce_sdmemory)')

class Refused(ValueError):

    def __init__(self, code, detail=''):
        super().__init__(code if not detail else '%s: %s' % (code, detail))
        self.code, self.detail = code, detail

def check_name(name):
    if not isinstance(name, str):
        raise Refused('bad_slot')
    if name == AUTOSAVE:
        raise Refused('remove_autosave')
    if not REMOVABLE.fullmatch(name):
        raise Refused('bad_slot')
    return name

def _folder(sess):
    folder = Path(sess) / FOLDER
    if folder.is_symlink() or (folder.exists() and not folder.is_dir()):
        raise Refused('removed_folder', 'not a folder')
    return folder

def _record(sess, name):
    return _folder(sess) / (check_name(name) + '.json')

def records(sess):
    try:
        folder = _folder(sess)
    except Refused:
        return []
    if not folder.is_dir():
        return []
    out = []
    for path in sorted(folder.glob('*.json')):
        name = path.name[:-len('.json')]
        if not REMOVABLE.fullmatch(name) or path.is_symlink() or not path.is_file():
            continue
        try:
            rec = json.loads(path.read_text('utf-8'))
            rec = rec if isinstance(rec, dict) else {}
        except (OSError, ValueError):
            rec = {}
        rec['file'] = name
        out.append(rec)
    return out

def names(sess):
    return {r['file'] for r in records(sess)}

def remove(sess, name, story, info=None):
    check_name(name)
    story = {s for s in story if isinstance(s, str) and STORY.fullmatch(s)}
    if name not in story:
        raise Refused('bad_slot')
    if not story - names(sess) - {name}:
        raise Refused('remove_last_save')
    folder = _folder(sess)
    folder.mkdir(exist_ok=True)
    rec = {k: v for k, v in (info or {}).items() if k in ('inner', 'title', 'savedAt') and isinstance(v, (str, int, float))}
    rec.update(file=name, removedAt=int(time.time()))
    with tempfile.NamedTemporaryFile('w', dir=folder, prefix='.%s.' % name, suffix='.part', delete=False,
                                     encoding='utf-8') as tmp:
        json.dump(rec, tmp)
    os.replace(tmp.name, folder / (name + '.json'))
    return rec

def put_back(sess, name):
    path = _record(sess, name)
    if path.is_symlink() or not path.is_file():
        raise Refused('bad_slot')
    path.unlink()
    try:
        path.parent.rmdir()
    except OSError:
        pass

def send_library(lib, entry_id, leave_out, dest):
    from poc.dt_layout import existing_payload, payload_candidates
    lib, dest = Path(lib), Path(dest)
    meta = lib / 'Transfer-Metadata'
    doc = json.loads((meta / 'manifest.json').read_text('utf-8'))
    entry = doc[str(entry_id)]
    files = entry['files']
    left = [it['file'] for it in files if it.get('file') in leave_out]
    if not left:
        return lib, []
    kept = [dict(it) for it in files if it.get('file') not in leave_out]
    if not any(STORY.fullmatch(it.get('file', '')) for it in kept):
        raise Refused('remove_last_save')
    if dest.is_symlink() or dest.is_file():
        dest.unlink()
    elif dest.exists():
        shutil.rmtree(dest)
    out = dest / 'Transfer-Metadata'
    out.mkdir(parents=True)
    for extra in ('metadata.db', 'user-registry.json'):
        if (meta / extra).is_file():
            shutil.copyfile(meta / extra, out / extra)
    sent = dict(entry, files=kept)
    (out / 'manifest.json').write_text(json.dumps({str(entry_id): sent}, indent=2) + '\n', 'utf-8')
    (out / str(int(entry_id))).mkdir()
    (out / str(int(entry_id)) / 'manifest.json').write_text(
        json.dumps({'entry_id': int(entry_id), 'files': kept, str(entry_id): sent}, indent=2) + '\n', 'utf-8')
    for item in kept:
        src = existing_payload(lib, entry_id, item)
        if src is None:
            raise Refused('bad_slot', 'missing from the library: %s' % item['file'])
        target = payload_candidates(dest, entry_id, item)[0]
        target.parent.mkdir(parents=True, exist_ok=True)
        try:
            os.link(src, target)
        except OSError:
            shutil.copyfile(src, target)
    return dest, left
