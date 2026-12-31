# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
"""Checks that a packaged app can update itself.

  python3 scripts/live_try.py <command> [arguments]"""
import functools
import http.server
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'engine'))

import extras_livestart as livestart
import live_pack

START = 180
PROBE = 'extras_live_probe'
TEMP = Path(tempfile.gettempdir()).resolve()

class Files(http.server.SimpleHTTPRequestHandler):
    asked = []

    def log_message(self, *a):
        pass

    def do_GET(self):
        m = re.fullmatch(r'/[^/]+/[^/]+/releases/download/updates/([A-Za-z0-9.-]+)', self.path)
        f = Path(self.directory) / m.group(1) if m else None
        if not f or not f.is_file():
            self.send_error(404)
            return
        size, span = f.stat().st_size, re.fullmatch(r'bytes=(\d+)-(\d+)', self.headers.get('Range', ''))
        a, b = (int(span.group(1)), min(int(span.group(2)), size - 1)) if span else (0, size - 1)
        self.asked.append((m.group(1), b - a + 1))
        self.send_response(206 if span else 200)
        self.send_header('Content-Length', str(b - a + 1))
        if span:
            self.send_header('Content-Range', 'bytes %d-%d/%d' % (a, b, size))
        self.end_headers()
        with open(f, 'rb') as r:
            r.seek(a)
            self.wfile.write(r.read(b - a + 1))

class Versions:

    def __init__(self, work, repo):
        self.repo, self.out, self.src = repo, work / 'release', work / 'source'
        self.out.mkdir()
        self.git('clone', '-q', '--no-hardlinks', '-c', 'advice.detachedHead=false', '-c', 'core.autocrlf=false',
                 '-c', 'core.eol=lf', str(ROOT), str(self.src), at=work)
        for f in subprocess.run(['git', '-C', str(ROOT), 'ls-files', '-moz', '--exclude-standard'], check=True,
                                capture_output=True).stdout.decode().split('\0'):
            if f and (ROOT / f).is_file():
                (self.src / f).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(ROOT / f, self.src / f)
        os.environ['GITHUB_REPOSITORY'] = repo

    def git(self, *a, at=None):
        subprocess.run(['git', '-C', str(at or self.src), '-c', 'advice.detachedHead=false', '-c', 'user.name=try', '-c', 'user.email=try@localhost', *a], check=True)

    def make(self, title, change):
        change(self.src)
        self.git('add', '-A')
        self.git('commit', '-q', '--allow-empty', '-m', title)
        s = live_pack.stamp(self.src)
        (self.src / 'engine' / livestart.STAMP).write_text(json.dumps(s), 'utf-8')
        live_pack.pack(self.out, self.src)
        return '%s.%d' % (s['version'], s['build']), livestart.name_of(s)

class App:

    def __init__(self, cmd, work, server):
        self.cmd, self.data, self.p = cmd, work / 'data', None
        with socket.socket() as s:
            s.bind(('127.0.0.1', 0))
            self.port = s.getsockname()[1]
        self.env = dict(os.environ, SAVEGARAGE_DATA=str(self.data), SAVEGARAGE_PORT=str(self.port),
                        SAVEGARAGE_NO_BROWSER='1', VICE_VERSA_UPDATE_SERVER=server)
        for k in (livestart.RUN_ENV, livestart.OFF_ENV, 'GITHUB_REPOSITORY'):
            self.env.pop(k, None)
        self.log = open(work / 'app.log', 'a+b')

    def start(self, up=True):
        self.p = subprocess.Popen(self.cmd, env=self.env, stdin=subprocess.DEVNULL, stdout=self.log, stderr=subprocess.STDOUT)
        return self.wait(lambda s: s, 'the app to answer') if up else None

    def ask(self, path, body=None, raw=False):
        at = 'http://127.0.0.1:%d' % self.port
        r = urllib.request.Request(at + path, method='POST' if body is not None else 'GET',
                                   data=json.dumps(body).encode() if body is not None else None,
                                   headers={'Content-Type': 'application/json', 'Origin': at})
        with urllib.request.urlopen(r, timeout=20) as f:
            got = f.read()
        return got if raw else json.loads(got)

    def state(self):
        try:
            return self.ask('/api/state')
        except (OSError, ValueError):
            return None

    def wait(self, fn, what, seconds=START):
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            s = self.state()
            if s and fn(s):
                return s
            time.sleep(0.3)
        raise SystemExit('waited %d s for %s. The app says: %s\n%s' % (seconds, what, json.dumps((s or {}).get('update')), self.tail()))

    def tail(self):
        self.log.flush()
        self.log.seek(0)
        return self.log.read().decode('utf-8', 'replace')[-6000:]

    def stop(self):
        try:
            self.ask('/api/quit', {})
        except (OSError, ValueError):
            pass
        for _ in range(100):
            if self.state() is None:
                break
            time.sleep(0.2)
        try:
            self.p.wait(20)
        except subprocess.TimeoutExpired:
            self.p.kill()
        time.sleep(0.5)

    def over(self, name, starts):
        home, end = self.data / livestart.HOME, time.monotonic() + START
        while time.monotonic() < end:
            if livestart.state(home)['tries'].get(name, 0) >= starts:
                lock = livestart.Hold(home / 'start.lock')
                if lock.take():
                    lock.release()
                    return
            time.sleep(0.3)
        raise SystemExit('waited %d s for start %d of %s to end\n%s' % (START, starts, name, self.tail()))

    def look(self, to):
        for _ in range(20):
            self.ask('/api/update/check', {})
            u = self.wait(lambda s: s['update']['status'] != 'checking', 'the look for %s' % to)['update']
            if u['latest'] == to:
                return u
            time.sleep(1)
        raise SystemExit('%s isn\'t found: %s' % (to, json.dumps(u)))

    def update(self, to, small):
        u = self.look(to)
        check(u['status'] == 'available' and u['action'] == 'install' and u['small'] is small, 'found', u)
        check(self.ask('/api/update/notes')['notes'], 'its notes')
        self.ask('/api/update/install', {})
        self.wait(lambda s: s['update']['status'] == 'ready', '%s to be put together' % to, 300)
        r = self.ask('/api/update/restart', {})
        check(bool(r.get('small')) is small, 'the restart', r)

    def runs(self, version):
        s = self.wait(lambda s: s['version'] == version and not s['update']['restarting'], '%s to run' % version)
        self.ask('/', raw=True)
        return s

def helper(cmd):
    f = Path(cmd[-1])
    if f.suffix == '.bat':
        return [str(f.parent / 'app' / 'python' / 'python.exe'), str(f.parent / 'app' / 'engine' / 'main.py')]
    if f.suffix == '.command':
        return [str(Path.home() / 'Library' / 'Application Support' / 'SaveGarage' / 'venv' / 'bin' / 'python'),
                str(f.parent / 'app' / 'engine' / 'main.py')]
    return cmd

def check(ok, what, seen=None):
    if not ok:
        raise SystemExit('FAILED: %s: %s' % (what, json.dumps(seen)[:1500]))
    print('  ok: %s' % what, flush=True)

def write(root, path, text, add=False):
    f = root / path
    f.write_text((f.read_text('utf-8') if add else '') + text, 'utf-8')

def go(cmd, work):
    app = App(cmd, work, 'http://127.0.0.1:0')
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Files, directory=str(work / 'release')))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    app.env['VICE_VERSA_UPDATE_SERVER'] = 'http://127.0.0.1:%d' % server.server_address[1]
    try:
        print('the download itself', flush=True)
        s = app.start()
        first, u = s['version'], s['update']
        check(re.fullmatch(r'\d+\.\d+\.\d+\.\d+', first) and u['mode'] == 'install' and not u['back'], 'the build number is known', u)
        repo = re.fullmatch(r'https://github\.com/([^/]+/[^/]+)/releases', u['notes']).group(1)
        app.ask('/api/update/check', {})
        app.wait(lambda s: s['update']['status'] == 'current', 'a look that finds nothing')
        v = Versions(work, repo)

        print('a version that only changes page files', flush=True)
        page, page_name = v.make('The page says more', lambda r: write(r, 'ui/extras-live.js', '\n// tried 1\n', add=True))
        Files.asked.clear()
        app.update(page, small=True)
        check(app.state()['version'] == page, 'the new version is used immediately')
        check(b'// tried 1' in app.ask('/extras-live.js', raw=True), 'its page is served')
        got = sum(n for name, n in Files.asked if name.startswith('files-'))
        check(got < 24 << 20, 'only changed files were downloaded (%d kB)' % (got >> 10), Files.asked)

        print('a version that changes the engine', flush=True)

        def engine(r):
            write(r, 'engine/%s.py' % PROBE, 'import sys\nopen(sys.argv[1], "w").write(__file__)\n')
            write(r, 'engine/extras_live.py', '\nTRIED = 2\n', add=True)
        good, name = v.make('The engine does more', engine)
        app.update(good, small=False)
        s = app.runs(good)
        check(s['update']['installed'] == good and s['update']['back'], 'it says that it was updated', s['update'])
        app.ask('/api/update/ok', {})
        said = work / 'probe.txt'
        subprocess.run(helper(app.cmd) + ['--mod', PROBE, str(said)], env=dict(app.env, **{livestart.RUN_ENV: name}), check=True, timeout=START)
        home = (app.data / livestart.HOME / 'versions' / name).resolve()
        check(said.is_file() and home in Path(said.read_text()).resolve().parents, 'helper programs run from the new version', said.is_file() and said.read_text())

        print('closed and started again', flush=True)
        app.stop()
        app.start()
        s = app.runs(good)
        check(not s['update']['installed'], 'the new version still runs and is announced once')

        print('a version that can\'t load', flush=True)
        bad, _ = v.make('Broken', lambda r: write(r, 'engine/extras_live.py', '\nraise RuntimeError("broken")\n', add=True))
        app.update(bad, small=False)
        time.sleep(1)
        app.runs(good)
        u = app.look(bad)
        check(u['status'] == 'failed' and u['error'] == 'start_failed', 'it isn\'t offered as new again', u)

        print('a version that exits during startup', flush=True)

        def dies(r):
            f = r / 'engine' / 'extras_live.py'
            f.write_text(f.read_text('utf-8').replace('\nraise RuntimeError("broken")\n', '\nos._exit(3)\n'), 'utf-8')
        dead, gone = v.make('Gone', dies)
        app.update(dead, small=False)
        for turn in range(4):
            time.sleep(2)
            if app.state():
                break
            app.over(gone, turn + 1)
            app.start(up=False)
            for _ in range(START):
                time.sleep(1)
                if app.state() or app.p.poll() is not None:
                    break
        app.runs(good)
        check(turn <= 2, 'the previous version runs after two failed starts')

        print('a version whose page doesn\'t work', flush=True)

        def heals(r):
            f = r / 'engine' / 'extras_live.py'
            f.write_text(f.read_text('utf-8').replace('\nos._exit(3)\n', ''), 'utf-8')
            write(r, 'ui/app.js', 'broken(')
        blank, _ = v.make('Blank', heals)
        app.update(blank, small=True)
        app.runs(blank)
        app.ask('/api/update/back', {'broken': True})
        time.sleep(1)
        s = app.runs(good)
        check(s['update']['latest'] != blank or s['update']['action'] != 'install' or s['update']['skip'] == blank, 'the version is rolled back', s['update'])

        print('back to the download', flush=True)
        app.ask('/api/update/back', {})
        time.sleep(1)
        now = app.wait(lambda s: s['version'] != good, 'the version before')['version']
        check(now in (page, first), 'a step back', now)
        while now != first:
            app.ask('/api/update/back', {})
            time.sleep(1)
            now = app.wait(lambda s, was=now: s['version'] != was, 'the version before that')['version']
        app.stop()
        check(app.state() is None, 'the app closes')
    except BaseException:
        print(app.tail(), flush=True)
        raise
    finally:
        if app.p and app.p.poll() is None:
            app.stop()
        server.shutdown()
        app.log.close()

def main(argv):
    if not argv:
        raise SystemExit(__doc__)
    work = Path(tempfile.mkdtemp(prefix='live-try-', dir=TEMP))
    try:
        go(argv, work)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    print('All update checks passed.', flush=True)

if __name__ == '__main__':
    main(sys.argv[1:])
