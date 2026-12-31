# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import hashlib
import json
import os
import random
import shutil
import subprocess
import threading
import time
from pathlib import Path

import garlic

URL = (os.environ.get('SAVEGARAGE_QUEUE_URL') or 'https://savegarage.dev/queue/v1').rstrip('/')
ENV = 'SAVEGARAGE_QUEUE'
CANON = b'sg-queue-v1\n'
LANES = ('transfer', 'quick', 'normal', 'low')
RESERVED = ('transfer', 'quick')
LIGHT_FRESH = 90
WARM_EVERY = 30
EXPRESS_WAIT = 5
OFF_RECHECK = 10
STATUS_EVERY = 10
SPREAD = 120
DRAIN_RECHECK = (300, 900)
OPEN_FOR = 300
BEAT_ADMITTED = 30
POLL_MIN, POLL_MAX = 2, 60
MISSES = 2
RESUME_FOR = 300
TICKET_FILE = 'line-ticket.json'
CONNECT_TIMEOUT, TIMEOUT = 4, 8
NOWIN = getattr(subprocess, 'CREATE_NO_WINDOW', 0)

class LineSkipped(garlic.Unavailable):

    def __init__(self):
        garlic.GarlicError.__init__(self, 'not waiting in the Save Garage line')
        self.status = 0

class LineDown(Exception):
    pass

def env_setting():
    v = (os.environ.get(ENV) or '').strip().lower()
    if v in ('1', 'true', 'on', 'yes'):
        return True
    if v in ('0', 'false', 'off', 'no'):
        return False
    return None

def outcome_of(e):
    if e is None:
        return 'ok'
    if isinstance(e, garlic.Cancelled):
        return 'cancelled'
    if isinstance(e, LineSkipped):
        return 'fallback'
    if isinstance(e, garlic.RateLimited):
        return 'rate_limited'
    if isinstance(e, garlic.GarlicRefused):
        return 'refused'
    if isinstance(e, garlic.JobTimedOut):
        return 'timeout'
    if isinstance(e, garlic.Unavailable):
        return 'busy' if getattr(e, 'status', None) == 503 else 'down'
    if isinstance(e, garlic.NetworkError):
        return 'down'
    return 'failed'

def curl_fetch(url, timeout=TIMEOUT):
    curl = (os.path.join(os.environ.get('SystemRoot') or r'C:\Windows', 'System32', 'curl.exe') if os.name == 'nt'
            else shutil.which('curl') or 'curl')
    cmd = [curl, '-q', '-sS'] + garlic.revoke_args(curl) + ['-m', str(timeout), '--connect-timeout', str(CONNECT_TIMEOUT),
                                                            '-o', '-'] + list(garlic.ANSWER_ARGS) + [url]
    try:
        r = subprocess.run(cmd, stdin=subprocess.DEVNULL, capture_output=True, timeout=timeout + 5, creationflags=NOWIN,
                           env=garlic.curl_env())
    except (subprocess.SubprocessError, OSError) as e:
        raise LineDown(type(e).__name__)
    if garlic.curl_exit(r.returncode, r.stdout, cmd) != 0:
        raise LineDown('curl %d' % r.returncode)
    status, _headers, out = garlic.parse_response(r.stdout)
    return status, out

def curl_transport(url, body, headers, timeout=TIMEOUT):
    curl = (os.path.join(os.environ.get('SystemRoot') or r'C:\Windows', 'System32', 'curl.exe') if os.name == 'nt'
            else shutil.which('curl') or 'curl')
    cmd = [curl, '-q', '-sS'] + garlic.revoke_args(curl) + ['-m', str(timeout), '--connect-timeout', str(CONNECT_TIMEOUT),
                                                            '-X', 'POST', '-H', 'Content-Type: application/json']
    for k, v in headers.items():
        cmd += ['-H', '%s: %s' % (k, v)]
    cmd += ['--data-binary', '@-', '-o', '-'] + list(garlic.ANSWER_ARGS) + [url]
    try:
        r = subprocess.run(cmd, input=body, capture_output=True, timeout=timeout + 5, creationflags=NOWIN,
                           env=garlic.curl_env())
    except (subprocess.SubprocessError, OSError) as e:
        raise LineDown(type(e).__name__)
    if garlic.curl_exit(r.returncode, r.stdout, cmd) != 0:
        raise LineDown('curl %d' % r.returncode)
    status, _headers, out = garlic.parse_response(r.stdout)
    return status, out

class Pass:

    def __init__(self, line, lane, ticket=None, go=None, start_in=None, express=False):
        self.line, self.lane, self.ticket, self.go = line, lane, ticket, go
        self.express = express
        self.joined = threading.Event()
        if not express:
            self.joined.set()
        self.start_in = start_in
        self.started = False
        self.t0 = time.monotonic()
        self.queued = None
        self.garlic_eta = None
        self.garlic_pos = None
        self._said_running = False
        self._ended = threading.Event()
        self._thread = None

    @property
    def real(self):
        if self.express and not self.joined.is_set():
            self.joined.wait(EXPRESS_WAIT)
        return self.ticket is not None

    def beat_in_background(self):
        if self.ticket is None or self._thread is not None:
            return

        def run():
            while not self._ended.wait(BEAT_ADMITTED):
                body = {'ticket': self.ticket, 'started': self.started}
                if self.garlic_eta is not None and not self._said_running:
                    body['garlicEta'] = int(self.garlic_eta)
                if self.garlic_pos is not None and not self._said_running:
                    body['garlicPos'] = int(self.garlic_pos)
                try:
                    self.line._call('beat', body)
                except LineDown:
                    pass
        self._thread = threading.Thread(target=run, daemon=True)
        self._thread.start()

    def mark_started(self):
        if not self.started:
            self.started = True
            threading.Thread(target=self._say_started, daemon=True).start()

    def _say_started(self):
        if not self.real:
            return
        try:
            self.line._call('beat', {'ticket': self.ticket, 'started': True})
        except LineDown:
            pass

    def progress(self, info):
        if not isinstance(info, dict):
            return
        eta, pos = info.get('eta'), info.get('position')
        if isinstance(eta, (int, float)) and not isinstance(eta, bool) and eta >= 0:
            self.garlic_eta = eta
        if isinstance(pos, (int, float)) and not isinstance(pos, bool) and pos >= 0:
            self.garlic_pos = pos
        if self.queued is None and info.get('status') in ('running', 'done'):
            w = info.get('waited')
            self.queued = float(w) if isinstance(w, (int, float)) else time.monotonic() - self.t0
            if not self._said_running:
                self._said_running = True
                threading.Thread(target=self._say_running, daemon=True).start()

    def _say_running(self):
        if not self.real:
            return
        try:
            self.line._call('beat', {'ticket': self.ticket, 'started': True, 'running': True,
                                     'queued': round(self.queued or 0.0, 1)})
        except LineDown:
            pass

    def done(self, outcome, retry_after=None, again=False, key_seconds=None):
        self._ended.set()
        if self.express and not self.joined.is_set() and not again:
            self.line._end(self)
            threading.Thread(target=self._report, args=(outcome, retry_after, False, key_seconds), daemon=True).start()
            return None
        real = self.real
        self.line._end(self, keep=again)
        if not real:
            return None
        return self._report(outcome, retry_after, again, key_seconds)

    def _report(self, outcome, retry_after, again, key_seconds=None):
        if not self.real:
            return None
        body = {'ticket': self.ticket, 'outcome': outcome}
        if isinstance(key_seconds, (int, float)) and not isinstance(key_seconds, bool) and 0 <= key_seconds < 3600:
            body['keySeconds'] = round(float(key_seconds), 1)
        if self.queued is not None:
            body['queued'] = round(self.queued, 1)
        if retry_after:
            body['retryAfter'] = int(retry_after)
        if again:
            body['again'] = True
        try:
            return self.line._call('done', body)
        except LineDown:
            return None

class Line:

    def __init__(self, signer, install_id, data_dir=None, enabled=lambda: False, version='', transport=None,
                 per_install=None, url=None, clock=time.monotonic, wall=time.time, fetch=None, healthy=None,
                 key_seconds=None, sleep=time.sleep):
        self.signer, self.install_id, self.enabled = signer, install_id, enabled
        self.per_install = per_install
        self.data_dir = Path(data_dir) if data_dir else None
        self.version = version
        self.transport = transport or curl_transport
        self.fetch = fetch or curl_fetch
        self.healthy = healthy or (lambda: False)
        self.key_seconds = key_seconds or (lambda: None)
        self.sleep = sleep
        self.light = None
        self._warming = False
        self.url = (url or URL).rstrip('/')
        self.clock, self.wall = clock, wall
        self.lock = threading.Lock()
        self.open_until = 0.0
        self.install_ok = False
        self.skip = threading.Event()
        self.view = None
        self.held = None
        self.counts = {'joined': 0, 'direct': 0, 'skipped': 0}

    outcome_of = staticmethod(outcome_of)

    def _note_light(self, ans):
        lt = ans.get('light') if isinstance(ans.get('light'), dict) else ans
        if not isinstance(lt.get('open'), bool):
            return
        g = lt.get('garlic')
        if isinstance(g, dict):
            g = g.get('state')
        keys = ans.get('keys') if ans.get('keys') in ('ok', 'slow') else (self.light or {}).get('keys')
        with self.lock:
            self.light = {'open': lt['open'], 'garlic': g if isinstance(g, str) else None,
                          'holding': bool(ans.get('holding')), 'keys': keys, 'at': self.clock()}

    def keys_slow(self):
        with self.lock:
            lt = dict(self.light) if self.light else None
        return bool(lt and lt.get('keys') == 'slow' and self.clock() - lt['at'] <= LIGHT_FRESH)

    def green(self, lane):
        with self.lock:
            lt = dict(self.light) if self.light else None
        if lt is None or self.clock() - lt['at'] > LIGHT_FRESH:
            return False
        if lane in RESERVED:
            return lt['garlic'] != 'down' and not lt['holding']
        return lt['open']

    def warm(self):
        if not self.usable() or self._warming:
            return
        with self.lock:
            fresh = self.light is not None and self.clock() - self.light['at'] < WARM_EVERY
        if fresh:
            return
        self._warming = True

        def run():
            try:
                status, out = self.fetch(self.url + '/status')
                if status == 200:
                    ans = json.loads(out[:16384])
                    if isinstance(ans, dict):
                        if ans.get('mode') == 'off':
                            self._go_direct(OFF_RECHECK)
                        elif ans.get('mode') == 'drain':
                            self._go_direct(random.randint(*DRAIN_RECHECK))
                        else:
                            self._note_light(ans)
            except Exception:
                pass
            finally:
                self._warming = False
        threading.Thread(target=run, daemon=True).start()

    def _add_key_seconds(self, body, lane):
        if lane != 'transfer':
            return
        try:
            sec = self.key_seconds()
        except Exception:
            sec = None
        if isinstance(sec, (int, float)) and not isinstance(sec, bool) and 0 <= sec < 3600:
            body['keySeconds'] = round(float(sec), 1)

    def _spread_then_direct(self, lane, ticket, stop=None, seconds=None):
        wait = 0.0 if self._healthy() else random.uniform(0, SPREAD if seconds is None else seconds)
        with self.lock:
            if self.view is not None:
                self.view = dict(self.view, why='line_down', eta=None, etaLow=None)
        end = self.clock() + wait
        while self.clock() < end:
            if stop is not None and stop.is_set():
                raise garlic.Cancelled()
            if self.skip.is_set():
                self.skip.clear()
                raise LineSkipped()
            self.sleep(min(0.25, max(0.0, end - self.clock())))
        if ticket is None:
            self._store(lane, None)
        return Pass(self, lane)

    def _healthy(self):
        try:
            return bool(self.healthy())
        except Exception:
            return False

    def _express(self, lane, op):
        p = Pass(self, lane, express=True)
        body = {'install': self.install_id(), 'lane': lane, 'op': op, 'express': True}
        self._add_key_seconds(body, lane)

        def run():
            try:
                ans = self._call('join', body)
                if ans.get('mode') in ('on', 'shadow') and isinstance(ans.get('ticket'), str):
                    p.ticket, p.go = ans['ticket'], ans.get('go')
                    if not p._ended.is_set():
                        self._store(lane, p.ticket)
                        p.beat_in_background()
                elif ans.get('mode') in ('off', 'full'):
                    self._go_direct(ans.get('recheck') if isinstance(ans.get('recheck'), int) else OPEN_FOR)
            except LineDown:
                self._go_direct()
            finally:
                p.joined.set()
        with self.lock:
            self.held = p
            self.counts['express'] = self.counts.get('express', 0) + 1
        threading.Thread(target=run, daemon=True).start()
        return p

    def usable(self):
        if not self.enabled():
            return False
        s = self.signer()
        if s is None or not s.available():
            return False
        return self.clock() >= self.open_until

    def _go_direct(self, seconds=OPEN_FOR):
        with self.lock:
            self.open_until = self.clock() + max(0, seconds)
            self.view = None
            self.counts['direct'] += 1

    def _call(self, what, obj):
        body = json.dumps(obj, separators=(',', ':'), sort_keys=True).encode('ascii')
        path = '/queue/v1/' + what
        when = str(int(self.wall()))
        signer = self.per_install() if (self.install_ok and self.per_install is not None) else None
        signer = signer if signer is not None and signer.available() else self.signer()
        if signer is None or not signer.available():
            raise LineDown('no token')
        canon = CANON + path.encode('ascii') + b'\n' + when.encode('ascii') + b'\n' + \
            hashlib.sha256(body).hexdigest().encode('ascii')
        headers = {'X-SG-Time': when, 'X-SG-Auth': signer.sign(canon), 'X-SG-Ver': (self.version or '')[:16]}
        headers.update(signer.headers())
        status, out = self.transport(self.url + '/' + what, body, headers)
        if status != 200:
            raise LineDown('HTTP %d' % status)
        try:
            ans = json.loads(out[:16384])
        except ValueError:
            raise LineDown('not json')
        if not isinstance(ans, dict):
            raise LineDown('not an object')
        self.install_ok = ans.get('install') is True
        self._note_light(ans)
        return ans

    def _stored(self, lane):
        if self.data_dir is None:
            return None
        try:
            got = json.loads((self.data_dir / TICKET_FILE).read_text('utf-8'))
        except (OSError, ValueError):
            return None
        if (isinstance(got, dict) and got.get('lane') == lane and isinstance(got.get('ticket'), str)
                and 0 <= self.wall() - float(got.get('at') or 0) <= RESUME_FOR and len(got['ticket']) < 600):
            return got['ticket']
        return None

    def _store(self, lane, ticket):
        if self.data_dir is None:
            return
        p = self.data_dir / TICKET_FILE
        try:
            if ticket is None:
                p.unlink()
                return
            tmp = p.with_suffix('.tmp')
            tmp.write_text(json.dumps({'lane': lane, 'ticket': ticket, 'at': int(self.wall())}), 'utf-8')
            if os.name != 'nt':
                os.chmod(str(tmp), 0o600)
            os.replace(str(tmp), str(p))
        except OSError:
            pass

    def current(self, lane):
        with self.lock:
            p = self.held
        return p if p is not None and p.lane == lane else None

    def wait_turn(self, lane, op, stop=None, on_wait=None, limit=None):
        if lane not in LANES:
            raise ValueError('lane')
        if not self.usable():
            return Pass(self, lane)
        self.skip.clear()
        if self.green(lane) and not self._stored(lane):
            return self._express(lane, op)
        body = {'install': self.install_id(), 'lane': lane, 'op': op}
        self._add_key_seconds(body, lane)
        resume = self._stored(lane)
        if resume:
            body['ticket'] = resume
        try:
            ans = self._call('join', body)
        except LineDown:
            self._go_direct()
            return Pass(self, lane)
        self.counts['joined'] += 1
        t0 = self.clock()
        misses = 0
        checked = self.clock()
        while True:
            mode, state, ticket = ans.get('mode'), ans.get('state'), ans.get('ticket')
            if mode not in ('on', 'shadow', 'drain') or not isinstance(ticket, str):
                recheck = ans.get('recheck') if isinstance(ans.get('recheck'), int) else OPEN_FOR
                if self.view is not None and mode == 'off':
                    spread = ans.get('spread') if isinstance(ans.get('spread'), int) else SPREAD
                    p = self._spread_then_direct(lane, None, stop, min(SPREAD, max(0, spread)))
                    self._go_direct(recheck)
                    return p
                self._go_direct(recheck)
                self._store(lane, None)
                return Pass(self, lane)
            self._store(lane, ticket)
            self._show(lane, ans, t0)
            if state == 'admitted':
                p = Pass(self, lane, ticket, ans.get('go'), ans.get('startIn'))
                with self.lock:
                    self.held = p
                p.beat_in_background()
                return p
            if on_wait is not None:
                try:
                    on_wait(self.public())
                except Exception:
                    pass
            poll = ans.get('poll') if isinstance(ans.get('poll'), (int, float)) else 5
            end = self.clock() + max(POLL_MIN, min(POLL_MAX, poll))
            while self.clock() < end:
                if stop is not None and stop.is_set():
                    self._leave(ticket, lane)
                    raise garlic.Cancelled()
                if self.skip.is_set():
                    self.skip.clear()
                    self.counts['skipped'] += 1
                    self._leave(ticket, lane)
                    raise LineSkipped()
                if self.clock() - checked >= STATUS_EVERY:
                    checked = self.clock()
                    if self._switched_off():
                        self._leave(ticket, lane)
                        p = self._spread_then_direct(lane, None, stop)
                        self._go_direct(OFF_RECHECK)
                        return p
                self.sleep(0.25)
            if limit is not None and self.clock() - t0 >= limit:
                self._leave(ticket, lane)
                self._go_direct(0)
                return Pass(self, lane)
            try:
                ans = self._call('beat', {'ticket': ticket})
                misses = 0
            except LineDown:
                misses += 1
                if misses >= MISSES:
                    p = self._spread_then_direct(lane, ticket, stop)
                    self._go_direct()
                    return p

    def _switched_off(self):
        try:
            status, out = self.fetch(self.url + '/status')
            ans = json.loads(out[:16384]) if status == 200 else None
        except Exception:
            return False
        return isinstance(ans, dict) and ans.get('mode') == 'off'

    def _leave(self, ticket, lane):
        self._store(lane, None)
        with self.lock:
            self.view = None
        try:
            self._call('leave', {'ticket': ticket})
        except LineDown:
            pass

    def _end(self, p, keep=False):
        with self.lock:
            if self.held is p:
                self.held = None
            self.view = None
        if p.ticket is not None:
            self._store(p.lane, p.ticket if keep else None)

    def _show(self, lane, ans, t0):
        def num(k):
            v = ans.get(k)
            return int(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and v >= 0 else None
        g = ans.get('garlic')
        why = ans.get('why')
        high, low = num('eta'), num('etaLow')
        shown, rose = self._steady_eta(t0, high)
        if low is not None and shown is not None:
            low = min(low, shown)
        with self.lock:
            self.view = {'lane': lane, 'state': ans.get('state') if ans.get('state') in ('waiting', 'next', 'admitted') else 'waiting',
                         'position': num('position'), 'eta': shown, 'etaLow': low if shown is not None else None,
                         'etaRose': rose, 'startIn': num('startIn'),
                         'garlic': g if g in ('ok', 'slow', 'busy', 'down', 'unknown') else None,
                         'why': why if why in ('down', 'busy', 'slow', 'share', 'hold', 'turns', 'keys') else None,
                         'paused': ans.get('paused') is True,
                         'etaRough': ans.get('etaRough') is True, 'since': t0}

    def _steady_eta(self, t0, high):
        st = getattr(self, '_eta', None)
        if st is None or st['t0'] != t0:
            st = self._eta = {'t0': t0, 'shown': None, 'up': 0, 'rose_at': None}
        if high is None:
            return None, False
        if st['shown'] is None or high <= st['shown']:
            st['shown'], st['up'] = high, 0
        elif high >= 1.25 * st['shown']:
            st['up'] += 1
            if st['up'] >= 2:
                st['shown'], st['up'], st['rose_at'] = high, 0, self.clock()
        else:
            st['up'] = 0
        rose = st['rose_at'] is not None and self.clock() - st['rose_at'] < 120
        return st['shown'], rose

    def public(self):
        with self.lock:
            v = dict(self.view) if self.view else None
        if v is None:
            return None
        v['waited'] = int(max(0, self.clock() - v.pop('since')))
        return v
