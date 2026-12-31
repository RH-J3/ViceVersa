# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import hashlib
import itertools
import json
import os
import re
import shutil
import signal
import socket
import subprocess
import sys
import time
from pathlib import Path

import stdfds
import updater

HEALTH_TIMEOUT = 90
MAX_ATTEMPTS = 2
LOCK_WAIT = 180
TOP = updater.TOP
NEW = '.sg-new'
FORBIDDEN = object()
_seq = itertools.count(1)

def say(msg):
    try:
        print('Vice Versa: ' + msg, flush=True)
    except Exception:
        pass

def _flush():
    for s in (sys.stdout, sys.stderr):
        try:
            s.flush()
        except Exception:
            pass

def run(root):
    try:
        _run(Path(root))
    except Exception as e:
        say('the update step was skipped (%r)' % (e,))
        try:
            desktop = updater.FROZEN or os.environ.get('SAVEGARAGE_DESKTOP') == '1'
            upd = updater.data_dir(root, desktop) / 'update'
            if upd.is_dir():
                updater.log(upd, 'the update step was skipped: %s' % (repr(e)[:200],))
        except Exception:
            pass

def installed_version(root):
    if updater.FROZEN:
        b = updater.read_json(Path(updater.EXECUTABLE).resolve().parent / 'build.json') or {}
        return b.get('version')
    return updater.app_version(root)

def auto_on(layout):
    cfg = updater.read_json(layout.data / 'config.json') or {}
    return cfg.get('autoUpdate', True) is not False

def skipped(layout):
    v = (updater.read_json(layout.data / 'config.json') or {}).get('skipVersion')
    return v if updater.parse_version(v) else None

def _run(root):
    trial = os.environ.pop(updater.TRIAL_ENV, None)
    chosen = os.environ.pop(updater.CHOSEN_ENV, None)
    desktop = updater.FROZEN or os.environ.get('SAVEGARAGE_DESKTOP') == '1'
    version = installed_version(root)
    layout = updater.detect(root, version, desktop)
    loose = False
    if layout.mode != 'install':
        other = updater.detect(root, version, desktop, strict=False)
        if other.mode != 'install' or not os.path.lexists(other.data / 'update' / 'journal.json'):
            _cannot_install(layout, other, version)
            return
        layout, loose = other, True
    upd = layout.data / 'update'
    upd.mkdir(parents=True, exist_ok=True)
    if trial:
        updater.FIRST_RUN['version'] = trial
        updater.hold_run_lock(upd)
        return
    lock = updater.FileLock(upd / 'install.lock')
    t0 = time.monotonic()
    try:
        got = lock.acquire(wait=LOCK_WAIT)
    except updater.LockUnsupported:
        say('files can\'t be locked in the data folder, so updates aren\'t installed here.')
        return
    try:
        if time.monotonic() - t0 > 1:
            if not got:
                say('another start of Vice Versa is still installing an update. Start Vice Versa again in a minute.')
                _flush()
                os._exit(1)
            if installed_version(root) != version or os.path.lexists(upd / 'journal.json'):
                lock.release()
                restart(layout)
        if _recover(layout, upd) == 'busy':
            if loose:
                say('an update did not finish and another copy of Vice Versa is still running. Close it, then start this again.')
                _flush()
                os._exit(1)
            updater.hold_run_lock(upd)
            return
        if loose:
            updater.log(upd, 'the app files and build.json disagree; no update installed')
            return
        st = updater.staged_info(upd, layout)
        if not st:
            _explain_staged(upd, layout)
        if st:
            mine = chosen is not None and chosen == st['version']
            if not mine and not auto_on(layout):
                _rmtree(upd / 'staged', quiet=True)
                updater.log(upd, '%s not installed: automatic updates are off' % st['version'])
            elif not mine and skipped(layout) == st['version']:
                _rmtree(upd / 'staged', quiet=True)
                updater.log(upd, '%s not installed: it was skipped' % st['version'])
            elif updater.others_running(upd):
                say('%s is ready and installs when no other copy of Vice Versa is running.' % st['version'])
                updater.log(upd, '%s waiting: another Save Garage is running' % st['version'])
            elif not port_free(*address()):
                say('%s is ready and installs when no other copy of Vice Versa is running.' % st['version'])
                updater.log(upd, '%s waiting: web UI port is busy' % st['version'])
            else:
                _install(layout, upd, st, lock)
        updater.hold_run_lock(upd)
    finally:
        lock.release()

def _explain_staged(upd, layout):
    st, why = updater.staged_check(upd, layout)
    if st and why:
        updater.log(upd, 'staged %s not installed over %s: %s' % (st.get('version'), layout.version, why))

def _cannot_install(layout, other, version):
    if layout.why == 'checkout' or other.why == 'checkout':
        return
    upd = layout.data / 'update'
    st = updater.read_json(upd / 'staged' / 'staged.json')
    if not isinstance(st, dict):
        return
    built = (other.build or {}).get('version')
    if other.mode == 'install' and built != version:
        why = 'build.json says %s but the app is %s' % (built, version)
    else:
        why = 'this copy can\'t install updates (%s)' % (layout.why or other.why or 'unknown')
    updater.log(upd, 'staged %s not installed over %s: %s' % (st.get('version'), version, why))

def address():
    host = os.environ.get('SAVEGARAGE_HOST', '') or '127.0.0.1'
    if host in ('0.0.0.0', 'localhost') or host.count('.') != 3:
        host = '127.0.0.1'
    return host, int(os.environ.get('SAVEGARAGE_PORT', '7283'))

def port_free(host, port):
    if os.name == 'nt':
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            s.bind((host, port))
        except OSError:
            return False
        finally:
            s.close()
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(0.25)
        try:
            s.connect((host, port))
            return False
        except (ConnectionRefusedError, socket.timeout, TimeoutError):
            return True
        except OSError:
            return False
        finally:
            s.close()
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(1.5)
    try:
        s.connect((host, port))
        return False
    except ConnectionRefusedError:
        return True
    except OSError:
        return False
    finally:
        s.close()

def probe(host, port):
    got = answer(host, port)
    if got is None or got is FORBIDDEN:
        return got
    v = got.get('version')
    return v if isinstance(v, str) else None

def answer(host, port):
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(2)
    try:
        s.connect((host, port))
        token = os.environ.get('SAVEGARAGE_TOKEN', '')
        auth = 'X-SaveGarage-Token: %s\r\n' % token if re.fullmatch(r'[A-Za-z0-9_-]{32,128}', token) else ''
        s.sendall(('GET /api/state HTTP/1.0\r\nHost: %s:%d\r\n%s\r\n' % (host, port, auth)).encode('ascii'))
        data = b''
        while len(data) < (8 << 20):
            b = s.recv(1 << 16)
            if not b:
                break
            data += b
        head, _, body = data.partition(b'\r\n\r\n')
        if head.startswith((b'HTTP/1.0 403 ', b'HTTP/1.1 403 ')):
            return FORBIDDEN if json.loads(body.decode('utf-8')).get('error') == 'forbidden' else None
        if not head.startswith((b'HTTP/1.0 200 ', b'HTTP/1.1 200 ')):
            return None
        got = json.loads(body.decode('utf-8'))
        return got if isinstance(got, dict) else None
    except (OSError, ValueError, AttributeError):
        return None
    finally:
        s.close()

def _move(src, dst):
    Path(dst).parent.mkdir(parents=True, exist_ok=True)
    for i in range(12):
        try:
            os.rename(src, dst)
            return
        except PermissionError:
            if os.name != 'nt' or i == 11:
                raise
            time.sleep(0.25 * (i + 1))

def _remove(p):
    for i in range(8):
        try:
            if os.path.isdir(p) and not os.path.islink(p):
                shutil.rmtree(p)
            elif os.path.lexists(p):
                os.unlink(p)
            return
        except PermissionError:
            if os.name != 'nt' or i == 7:
                raise
            time.sleep(0.25 * (i + 1))

def _rmtree(p, quiet=False):
    if p is None or not os.path.lexists(p):
        return
    try:
        _remove(p)
    except OSError:
        if not quiet:
            raise

def _check_copy(folder, expected):
    seen = {}
    for d, dirs, files in os.walk(folder):
        dirs.sort()
        for n in files:
            p = os.path.join(d, n)
            seen[os.path.relpath(p, folder).replace(os.sep, '/')] = updater.hash_file(p)
    if seen != expected:
        raise OSError('the copy of the update does not match what was staged')

def _rel_ok(rel):
    if not isinstance(rel, str):
        return False
    if rel.startswith('app/'):
        rel = rel[4:]
    return rel == 'build.json' or bool(updater.NAME_RE.fullmatch(rel)) and rel.rstrip(' .') == rel

class AppPlan:

    def __init__(self, inst, items, new, absent=()):
        self.inst = Path(inst)
        self.work = self.inst / '.update'
        self.incoming, self.backup = self.work / 'incoming', self.work / 'backup'
        self.previous, self.trash = self.work / 'previous', self.work / 'trash'
        self.items, self.new, self.absent = list(items), set(new), set(absent)

    @classmethod
    def make(cls, layout, st):
        new, old = st['build'], layout.build
        staged = st['_dir'] / TOP
        tops = []
        for n in sorted(set(new['top']) | set(old.get('top') or [])):
            if updater.shell_install(layout):
                continue
            cur, nxt = layout.install / n, staged / n
            if os.path.isfile(cur) and os.path.isfile(nxt) and updater.hash_file(cur) == updater.hash_file(nxt):
                continue
            tops.append(n)
        items = ['app/' + n for n in sorted(set(new['files']) | set(old.get('files') or []))] + tops + ['app/build.json']
        new_items = ['app/' + n for n in new['files']] + [n for n in new['top'] if n in tops] + ['app/build.json']
        return cls(layout.install, items, new_items)

    @classmethod
    def from_folders(cls, inst):
        inst = Path(inst)
        items = set()
        backup = inst / '.update' / 'backup'
        if backup.is_dir():
            for p in backup.iterdir():
                if p.name == 'app' and p.is_dir():
                    items.update('app/' + q.name for q in p.iterdir())
                else:
                    items.add(p.name)
        for base, prefix in ((inst, ''), (inst / 'app', 'app/')):
            if base.is_dir():
                items.update(prefix + p.name[:-len(NEW)] for p in base.iterdir() if p.name.endswith(NEW))
        return cls(inst, sorted(r for r in items if _rel_ok(r)), [])

    def journal(self):
        return {'install': str(self.inst), 'items': self.items, 'new': sorted(self.new), 'absent': sorted(self.absent)}

    def _waiting(self, rel):
        return self.inst / (rel + NEW)

    def _trash(self, p):
        _move(p, self.trash / ('%d-%s' % (next(_seq), Path(p).name)))

    def prepare(self, st):
        for p in (self.incoming, self.backup, self.trash):
            _rmtree(p)
        staged = st['_dir'] / TOP
        expected = {}
        for rel in self.new:
            src, dst = staged / rel, self.incoming / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            if src.is_dir():
                shutil.copytree(src, dst)
            else:
                shutil.copy2(src, dst)
        for path, digest in st['files'].items():
            rest = path[len(TOP) + 1:]
            if any(rest == rel or rest.startswith(rel + '/') for rel in self.new):
                expected[rest] = digest
        _check_copy(self.incoming, expected)
        self.absent = {rel for rel in self.items if not os.path.lexists(self.inst / rel)}

    def swap(self):
        for rel in self.items:
            if rel in self.new:
                _move(self.incoming / rel, self._waiting(rel))
        for rel in self.items:
            cur, nxt = self.inst / rel, self._waiting(rel)
            if os.path.lexists(cur):
                _move(cur, self.backup / rel)
            if os.path.lexists(nxt):
                _move(nxt, cur)

    def undo(self):
        for rel in reversed(self.items):
            cur, old, nxt = self.inst / rel, self.backup / rel, self._waiting(rel)
            if os.path.lexists(nxt):
                self._trash(nxt)
            if os.path.lexists(old):
                if os.path.lexists(cur):
                    self._trash(cur)
                _move(old, cur)
            elif rel in self.absent and os.path.lexists(cur):
                self._trash(cur)
        for p in (self.incoming, self.backup, self.trash):
            _rmtree(p, quiet=True)
        try:
            os.rmdir(self.work)
        except OSError:
            pass

    def commit(self):
        _rmtree(self.previous)
        if os.path.lexists(self.backup):
            _move(self.backup, self.previous)
        _rmtree(self.incoming, quiet=True)
        _rmtree(self.trash, quiet=True)

    @staticmethod
    def tidy(inst):
        p = AppPlan(inst, [], [])
        _rmtree(p.incoming, quiet=True)
        _rmtree(p.trash, quiet=True)
        if os.path.lexists(p.backup):
            _rmtree(p.previous)
            _move(p.backup, p.previous)

    def where(self):
        return str(self.previous)

class LinuxPlan:

    def __init__(self, inst):
        self.inst = Path(inst)
        p, n = self.inst.parent, self.inst.name
        self.incoming, self.backup = p / ('.%s.incoming' % n), p / ('.%s.backup' % n)
        self.previous, self.failed = p / ('.%s.previous' % n), p / ('.%s.failed' % n)

    @classmethod
    def make(cls, layout, st):
        return cls(layout.install)

    def journal(self):
        return {'install': str(self.inst)}

    def prepare(self, st):
        _rmtree(self.incoming)
        _rmtree(self.failed)
        shutil.copytree(st['_dir'] / TOP, self.incoming, symlinks=True)
        _check_copy(self.incoming, {p[len(TOP) + 1:]: d for p, d in st['files'].items()})

    def swap(self):
        _rmtree(self.backup)
        _move(self.inst, self.backup)
        try:
            _move(self.incoming, self.inst)
        except Exception:
            _move(self.backup, self.inst)
            raise

    def undo(self):
        if os.path.lexists(self.backup):
            if os.path.lexists(self.inst):
                _rmtree(self.failed, quiet=True)
                _move(self.inst, self.failed)
            _move(self.backup, self.inst)
        _rmtree(self.incoming, quiet=True)

    def commit(self):
        _rmtree(self.previous)
        _move(self.backup, self.previous)

    @staticmethod
    def tidy(inst):
        p = LinuxPlan(inst)
        _rmtree(p.incoming, quiet=True)
        _rmtree(p.failed, quiet=True)
        if os.path.lexists(p.backup):
            _rmtree(p.previous)
            _move(p.backup, p.previous)

    def where(self):
        return str(self.previous)

def plan_for(layout, journal=None, st=None):
    if layout.flavour == 'linux':
        return LinuxPlan(journal['install'] if journal else layout.install)
    if journal is None:
        return AppPlan.make(layout, st)
    return AppPlan(journal['install'], journal['items'], journal['new'], journal.get('absent') or [])

def journal_ok(j, layout):
    if not isinstance(j, dict) or j.get('flavour') != layout.flavour or not isinstance(j.get('install'), str):
        return False
    if os.path.normcase(os.path.abspath(j['install'])) != os.path.normcase(str(layout.install)):
        return False
    if layout.flavour == 'linux':
        return True
    items, new, absent = j.get('items'), j.get('new'), j.get('absent', [])
    return (isinstance(items, list) and isinstance(new, list) and isinstance(absent, list) and all(_rel_ok(r) for r in items)
            and set(new) <= set(items) and set(absent) <= set(items))

def command(layout):
    if layout.flavour == 'linux':
        return [str(layout.install / 'SaveGarage')] + sys.argv[1:]
    return [sys.executable, str(layout.root / 'engine' / 'main.py')] + sys.argv[1:]

def _cwd_after(install):
    try:
        rel = os.path.relpath(os.getcwd(), install)
    except (OSError, ValueError):
        return None
    if rel == os.curdir:
        return str(install)
    if rel.split(os.sep)[0] == os.pardir:
        return None
    return str(install / rel)

def _preload():
    json.loads(json.dumps({'a': [1, 'b', None]}, indent=1))
    socket.socket(socket.AF_INET, socket.SOCK_STREAM).close()
    'x'.encode('ascii').decode('utf-8')
    hashlib.sha256(b'').hexdigest()
    time.strftime('%Y-%m-%d %H:%M:%S')
    signal.getsignal(signal.SIGINT)

def _record(upd, **kw):
    rec = updater.read_json(upd / 'state.json') or {}
    rec.update(kw)
    for k, v in kw.items():
        if v is None:
            rec.pop(k, None)
    updater.write_json(upd / 'state.json', rec)

def _attempt(upd, version):
    rec = updater.read_json(upd / 'state.json') or {}
    att = rec.get('attempts') if isinstance(rec.get('attempts'), dict) else {}
    n = int(att.get(version) or 0) + 1
    _record(upd, attempts={version: n})
    return n

def _drop_staged(upd, st):
    now = updater.read_json(upd / 'staged' / 'staged.json') or {}
    if now.get('version') == st['version'] and now.get('sha256') == st.get('sha256'):
        _rmtree(upd / 'staged', quiet=True)

def _give_up(upd, version, reason, why='', st=None):
    _record(upd, failed={'version': version, 'reason': reason, 'at': int(time.time())}, attempts=None)
    if st:
        _drop_staged(upd, st)
    else:
        _rmtree(upd / 'staged', quiet=True)
    updater.log(upd, '%s given up: %s %s' % (version, reason, why))

def _undo(plan, upd):
    try:
        plan.undo()
        if os.path.lexists(upd / 'journal.json'):
            os.unlink(upd / 'journal.json')
    except Exception as e:
        updater.log(upd, 'could not put the old version back: %r' % (e,))
        say('could not put the previous version back (%r). Its files are in %s; see "Updates" in README.md.'
            % (e, getattr(plan, 'backup', '')))
        _flush()
        os._exit(1)

def stop(p):
    if p.poll() is not None:
        return
    if os.name == 'nt':
        subprocess.run(['taskkill', '/PID', str(p.pid), '/T', '/F'], stdin=subprocess.DEVNULL, capture_output=True,
                       creationflags=updater.NOWIN)
    else:
        p.terminate()
    try:
        p.wait(10)
    except subprocess.TimeoutExpired:
        p.kill()
        p.wait(10)

def trial(cmd, version, timeout=HEALTH_TIMEOUT, cwd=None):
    env = dict(os.environ)
    env[updater.TRIAL_ENV] = version
    host, port = address()
    stdfds.repair()
    p = subprocess.Popen(cmd, env=env, cwd=cwd if cwd and os.path.isdir(cwd) else None)
    end = time.monotonic() + timeout
    try:
        while True:
            rc = p.poll()
            if rc is not None:
                if (rc < 0 and -rc in (signal.SIGINT, signal.SIGTERM, getattr(signal, 'SIGHUP', 1))) or rc in (130, 0xC000013A):
                    return None, 'interrupted'
                if not port_free(host, port):
                    return None, 'busy'
                return None, 'it exited with code %d' % rc
            state = answer(host, port)
            got = state if state is FORBIDDEN or state is None else state.get('version')
            if got == version and state.get('uiMissing'):
                stop(p)
                missing = [str(m)[:80] for m in state['uiMissing']][:6] if isinstance(state['uiMissing'], list) else []
                return None, 'its page files are not all there (%s)' % ', '.join(missing)
            if got == version or got is FORBIDDEN:
                return p, None
            if isinstance(got, str):
                stop(p)
                return None, 'it answered as %s' % got
            if time.monotonic() > end:
                stop(p)
                return None, 'no answer within %d s' % timeout
            time.sleep(0.4)
    except KeyboardInterrupt:
        stop(p)
        return None, 'interrupted'

def wait_and_exit(p):
    try:
        import faulthandler
        faulthandler.cancel_dump_traceback_later()
    except Exception:
        pass
    if os.name != 'nt':
        def forward(sig, frame):
            try:
                p.send_signal(sig)
            except OSError:
                pass
        for s in (signal.SIGTERM, signal.SIGHUP):
            signal.signal(s, forward)
        signal.signal(signal.SIGINT, signal.SIG_IGN)
    while True:
        try:
            rc = p.wait()
            break
        except KeyboardInterrupt:
            continue
    _flush()
    os._exit(rc if rc >= 0 else 128 - rc)

def _install(layout, upd, st, lock):
    v_from, v_to = layout.version, st['version']
    n = _attempt(upd, v_to)
    if n > MAX_ATTEMPTS:
        _give_up(upd, v_to, 'install_failed', 'after %d attempts' % MAX_ATTEMPTS, st)
        say('%s could not be installed; staying on %s.' % (v_to, v_from))
        return
    st = dict(st, _dir=upd / 'staged')
    plan = plan_for(layout, st=st)
    say('installing %s (this is %s)...' % (v_to, v_from))
    updater.log(upd, 'installing %s over %s, attempt %d' % (v_to, v_from, n))
    try:
        plan.prepare(st)
    except Exception as e:
        _rmtree(plan.incoming, quiet=True)
        _rmtree(upd / 'staged', quiet=True)
        updater.log(upd, 'could not copy %s: %r' % (v_to, e))
        say('the update could not be copied (%r); starting %s.' % (e, v_from))
        return
    journal = dict(plan.journal(), flavour=layout.flavour, to=v_to, attempt=n, step='swap', at=int(time.time()))
    journal['from'] = v_from
    updater.write_json(upd / 'journal.json', journal)
    _preload()
    cwd = _cwd_after(layout.install)
    try:
        plan.swap()
    except Exception as e:
        _undo(plan, upd)
        updater.log(upd, 'could not put %s in place: %r' % (v_to, e))
        say('%s could not be put in place (%r); starting %s.' % (v_to, e, v_from))
        return
    try:
        journal['step'] = 'trial'
        updater.write_json(upd / 'journal.json', journal)
        child, why = trial(command(layout), v_to, cwd=cwd)
    except KeyboardInterrupt:
        child, why = None, 'interrupted'
    except Exception as e:
        child, why = None, 'it could not be started (%r)' % (e,)
    if child is None:
        _undo(plan, upd)
        if isinstance(plan, LinuxPlan):
            _rmtree(plan.failed, quiet=True)
        if why == 'interrupted':
            updater.log(upd, 'first start of %s interrupted; %s put back' % (v_to, v_from))
            say('stopped while %s was starting; %s is back.' % (v_to, v_from))
            _flush()
            os._exit(130)
        if why == 'busy':
            updater.log(upd, 'first start of %s: the port was taken; %s put back' % (v_to, v_from))
            say('the web UI\'s port was taken while %s started; %s is back and %s installs next time.' % (v_to, v_from, v_to))
            return
        _give_up(upd, v_to, 'start_failed', why, st)
        say('%s did not start (%s), so %s is back.' % (v_to, why, v_from))
        return
    try:
        try:
            updater.write_json(upd / 'journal.json', dict(journal, step='done'))
        finally:
            os.unlink(upd / 'journal.json')
    except Exception as e:
        updater.log(upd, 'journal after %s: %r' % (v_to, e))
    try:
        _record(upd, last={'version': v_to, 'from': v_from, 'at': int(time.time())}, failed=None, attempts=None)
        plan.commit()
        _drop_staged(upd, st)
        updater.log(upd, '%s installed over %s' % (v_to, v_from))
        say('%s is installed. %s is kept in %s.' % (v_to, v_from, plan.where()))
    except Exception as e:
        updater.log(upd, 'tidying after %s: %r' % (v_to, e))
    try:
        lock.release()
    except Exception:
        pass
    wait_and_exit(child)

def _recover(layout, upd):
    path = upd / 'journal.json'
    if not os.path.lexists(path):
        try:
            (LinuxPlan if layout.flavour == 'linux' else AppPlan).tidy(layout.install)
            if not updater.others_running(upd):
                for p in upd.glob('incoming-*'):
                    _rmtree(p, quiet=True)
        except OSError:
            pass
        return None
    j = updater.read_json(path)
    if j is not None and j.get('step') == 'done':
        _rmtree(path, quiet=True)
        return _recover(layout, upd)
    if j is not None and not journal_ok(j, layout):
        updater.log(upd, 'journal for another folder set aside')
        os.replace(path, upd / ('journal.%d.stale.json' % int(time.time())))
        return None
    if updater.others_running(upd):
        return 'busy'
    if j is None:
        j = dict((LinuxPlan(layout.install) if layout.flavour == 'linux' else AppPlan.from_folders(layout.install)).journal(),
                 to='?', step='swap')
        j['from'] = '?'
    say('an update to %s did not finish; putting %s back.' % (j.get('to'), j.get('from')))
    updater.log(upd, 'install of %s cut short; putting %s back' % (j.get('to'), j.get('from')))
    _preload()
    cwd = _cwd_after(layout.install)
    _undo(plan_for(layout, journal=j), upd)
    restart(layout, cwd)

def restart(layout, cwd=None):
    cmd = command(layout)
    _flush()
    if cwd and os.path.isdir(cwd):
        os.chdir(cwd)
    stdfds.repair()
    if os.name == 'nt':
        subprocess.Popen(cmd)
        os._exit(0)
    os.execv(cmd[0], cmd)
