# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import re
from pathlib import Path

CODE = re.compile(r'[0-9a-f]{8}')
KIND = {'art': 'tattoos', 'skin': 'on-skin'}
NOTE = 'own-tattoos.txt'

def ready(folder):
    try:
        return (folder / 'designs.csv').is_file() and all(next((folder / k).glob('*.png'), None) for k in KIND.values())
    except OSError:
        return False

def place(path):
    try:
        at = Path(str(path).strip().strip('"')).expanduser()
        if not at.is_absolute() or not at.is_dir():
            return None
        return next((x for x in (at, *at.parents) if ready(x)), None) or next((x for x in within(at, 3) if ready(x)), None)
    except (OSError, ValueError, RuntimeError):
        return None

def within(at, deep):
    row = [at]
    for _ in range(deep):
        near = []
        for x in row:
            try:
                near += sorted(y for y in x.iterdir() if y.is_dir() and not y.name.startswith('.'))[:60]
            except OSError:
                continue
        yield from near
        row = near[:200]

def look(home=None):
    for top in (Path(home or Path.home()) / x for x in ('Downloads', 'Desktop', 'Documents', '')):
        try:
            near = sorted(x for x in top.iterdir() if re.search('gta|design', x.name.lower()) and x.is_dir())
        except OSError:
            continue
        for x in near:
            got = x if ready(x) else next((y for y in within(x, 2) if ready(y)), None)
            if got:
                return got
    return None

def folder(data):
    try:
        at = Path((Path(data) / NOTE).read_text(encoding='utf-8').strip())
    except (OSError, ValueError):
        return None
    return at if at.is_absolute() and ready(at) else None

def codes(data):
    at = folder(data)
    try:
        return sorted(set.intersection(*({f.stem for f in (at / k).glob('*.png') if CODE.fullmatch(f.stem)} for k in KIND.values()))) if at else []
    except OSError:
        return []

def get(data, kind, code):
    at = folder(data)
    if not at or kind not in KIND or not CODE.fullmatch(code or ''):
        return None
    try:
        return (at / KIND[kind] / (code + '.png')).read_bytes()
    except OSError:
        return None

def wanted():
    import npctattoolist
    r = npctattoolist.read()
    return {c for w in ('lucia', 'jason') for d in r[w] for c in d['art']}

def use(path, data):
    at = place(path)
    if not at:
        return 'no_tattoos'
    try:
        (Path(data) / NOTE).write_text(str(at), encoding='utf-8')
    except OSError:
        return 'failed'
    return ''

def status(data, home=None, error=''):
    want, have = wanted(), codes(data)
    return {'have': len(want & set(have)), 'want': len(want), 'found': str(folder(data) or look(home) or ''), 'error': error}
