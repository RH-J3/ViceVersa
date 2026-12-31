# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
"""Prepares the files of an app update.

  python3 scripts/live_pack.py stamp            writes the build stamp, engine/live-build.json
  python3 scripts/live_pack.py pack <folder>    writes the update files into the folder"""
import datetime
import gzip
import hashlib
import json
import os
import re
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'engine'))

import extras_live
import extras_livestart

NOTES = 60
STAMP = ROOT / 'engine' / extras_livestart.STAMP
APP = ('engine', 'ui', 'vendor', *sorted(extras_live.TOP))

def git(*args, root=ROOT):
    return subprocess.run(['git', '-C', str(root), *args], check=True, capture_output=True).stdout.decode('utf-8')

def listed(root=ROOT):
    names = git('ls-files', '-z', '--', *APP, root=root).split('\0')
    names = [n for n in names if n and (root / n).is_file()]
    bad = [n for n in names if not extras_live.safe(n)]
    if bad:
        raise SystemExit('files that cannot be part of an update: %s' % ', '.join(bad[:5]))
    return names

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def python_side(names, root=ROOT):
    part = sorted(n for n in names if n.startswith(('engine/', 'vendor/')) or n == 'requirements.txt')
    return hashlib.sha256(''.join('%s  %s\n' % (sha(root / n), n) for n in part).encode()).hexdigest()

def version(root=ROOT):
    return re.search(r"^VERSION = '([^']+)'", (root / 'engine' / 'app.py').read_text('utf-8'), re.M).group(1)

def release(root=ROOT):
    f = root / 'scripts' / 'release.json'
    return json.loads(f.read_text('utf-8')) if f.is_file() else {}

def repository(root=ROOT):
    r = release(root).get('repository') or os.environ.get('GITHUB_REPOSITORY')
    if not r:
        m = re.search(r'[/:]([^/:\s]+/[^/\s]+?)(?:\.git)?\s*$', git('remote', 'get-url', 'origin', root=root))
        r = m.group(1) if m else ''
    if not extras_live.REPO_RE.fullmatch(r):
        raise SystemExit('invalid repository name: %r' % r)
    return r

def build(commit='HEAD', root=ROOT):
    return release(root).get('base', 0) + int(git('rev-list', '--count', '--full-history', commit, '--', *APP, root=root))

def stamp(root=ROOT):
    if git('rev-parse', '--is-shallow-repository', root=root).strip() == 'true':
        raise SystemExit('the build number needs the whole history (actions/checkout with fetch-depth: 0)')
    names = [n for n in listed(root) if n != 'engine/' + extras_livestart.STAMP]
    return {'build': build(root=root), 'commit': git('rev-parse', 'HEAD', root=root).strip(),
            'version': version(root), 'frame': extras_livestart.FRAME, 'repo': repository(root),
            'engine': python_side(names, root)}

def notes(root=ROOT):
    titles = git('log', '--first-parent', '--no-merges', '-n', str(NOTES), '--format=%H%x00%s', 'HEAD', '--', *APP, root=root).splitlines()
    out = []
    for line in titles:
        commit, title = line.split('\0', 1)
        out.append([build(commit, root), title.strip()])
    return out

def pack(out, root=ROOT):
    s = json.loads((root / 'engine' / extras_livestart.STAMP).read_text('utf-8'))
    if s['commit'] != git('rev-parse', 'HEAD', root=root).strip():
        raise SystemExit('engine/%s is from another commit' % extras_livestart.STAMP)
    names = sorted(set(listed(root)) | {'engine/' + extras_livestart.STAMP})
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    zipped = out / ('files-%d.zip' % s['build'])
    rows = []
    with zipfile.ZipFile(zipped, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for n in names:
            info = zipfile.ZipInfo(n, (2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, (root / n).read_bytes())
        infos = {i.filename: i for i in z.infolist()}
    with open(zipped, 'rb') as f:
        for n in names:
            i = infos[n]
            f.seek(i.header_offset + 26)
            a, b = (int.from_bytes(f.read(2), 'little') for _ in range(2))
            rows.append([n, i.file_size, sha(root / n), i.header_offset + 30 + a + b, i.compress_size, i.compress_type])
    raw = gzip.compress(json.dumps({'format': extras_live.FORMAT, 'build': s['build'], 'files': rows},
                                   separators=(',', ':')).encode('utf-8'), 9, mtime=0)
    (out / ('list-%d.json.gz' % s['build'])).write_bytes(raw)
    when = datetime.datetime.fromtimestamp(int(git('log', '-1', '--format=%ct', root=root)), datetime.timezone.utc)
    head = {'format': extras_live.FORMAT, **{k: s[k] for k in ('build', 'commit', 'version', 'frame', 'engine')},
            'date': when.strftime('%Y-%m-%dT%H:%M:%SZ'),
            'list': {'name': 'list-%d.json.gz' % s['build'], 'size': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()},
            'pack': {'name': zipped.name, 'size': zipped.stat().st_size}, 'notes': notes(root)}
    raw_head = (json.dumps(head, ensure_ascii=False, indent=1) + '\n').encode('utf-8')
    extras_live.read_list(raw, extras_live.read_head(raw_head))
    (out / 'head.json').write_bytes(raw_head)
    return head

def main(argv):
    if argv[:1] == ['stamp'] and len(argv) == 1:
        s = stamp()
        STAMP.write_text(json.dumps(s, indent=1) + '\n', 'utf-8')
        print('build %(build)d of %(repo)s, on %(version)s' % s)
    elif argv[:1] == ['pack'] and len(argv) == 2:
        h = pack(argv[1])
        print('build %d: %.1f MB, %d titles' % (h['build'], h['pack']['size'] / 1e6, len(h['notes'])))
    else:
        raise SystemExit(__doc__)

if __name__ == '__main__':
    main(sys.argv[1:])
