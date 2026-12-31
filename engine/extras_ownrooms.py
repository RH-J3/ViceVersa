# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json
import re
from pathlib import Path

ID = re.compile(r'[a-z0-9-]{1,40}')
PART = re.compile(r'[a-z0-9_]{1,40}')
FILE = re.compile(r'[a-z0-9_]{1,40}\.(json|bin\.gz)')
HOUR = re.compile(r'(?!light$)[a-z]{1,20}')

def _parts(folder):
    doc = json.loads((folder / 'room.json').read_text(encoding='utf-8'))
    names = ['geo', 'light', *doc['arrays']]
    if not all(isinstance(n, str) and PART.fullmatch(n) for n in names):
        raise ValueError('a file name')
    return doc, [n + '.bin.gz' for n in names]

def _lights(folder, doc):
    said = doc.get('lights')
    return {k: str(v)[:40] for k, v in (said.items() if isinstance(said, dict) else ()) if HOUR.fullmatch(k) and all((folder / (k + end)).is_file() for end in ('.json', '.bin.gz'))}

def rooms(own, ours):
    mine = [{**r, 'own': True} for r in listing(own)]
    names = {r['id'] for r in mine}
    return mine + [r for r in listing(ours) if r['id'] not in names]

def find(own, ours, room, name):
    return get(own if any(r['id'] == room for r in listing(own)) else ours, room, name)

def listing(folder):
    out = []
    try:
        dirs = sorted(d for d in Path(folder).iterdir() if ID.fullmatch(d.name))
    except OSError:
        return out
    for d in dirs[:24]:
        try:
            doc, parts = _parts(d)
            if (d / 'light.json').is_file() and all((d / p).is_file() for p in parts):
                view, lights = doc.get('view') or {}, _lights(d, doc)
                out.append({'id': d.name, 'name': str(doc['name'])[:40], **{k: view[k] for k in ('opens', 'only') if view.get(k) in ('car', 'person')}, **({'lights': lights} if lights else {})})
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            continue
    return out

def get(folder, room, name):
    if not ID.fullmatch(room) or not FILE.fullmatch(name):
        return None
    f = Path(folder) / room / name
    try:
        return f.read_bytes(), 'application/json' if name.endswith('.json') else 'application/octet-stream'
    except OSError:
        return None
