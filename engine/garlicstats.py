# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import json
import math
import threading
import time

STATS_PATH = '/api/v1/stats'
CACHE_FOR = 30
TIMEOUT = 5
BACKOFF = (30, 60, 120, 300)
WAIT_FOR = TIMEOUT + 7
REOPEN_MAX = 86400
FIELDS = ('closed', 'cooldown', 'reopenIn', 'freeQueued', 'workers', 'queued', 'decryptRate', 'encryptRate')

def _count(v, high=10 ** 9):
    if isinstance(v, bool):
        return None
    if isinstance(v, str):
        v = v.strip().replace(',', '')
        try:
            v = float(v)
        except ValueError:
            return None
    if not isinstance(v, (int, float)) or not math.isfinite(v) or v < 0 or v > high:
        return None
    return int(v)

def _flag(v):
    if isinstance(v, bool):
        return v
    if isinstance(v, int) and v in (0, 1):
        return bool(v)
    return None

def _rate(op):
    if not isinstance(op, dict):
        return None
    r = op.get('rate')
    if isinstance(r, str):
        r = r.strip().rstrip('%').strip()
    r = _count(r, 100)
    if r is not None:
        return r
    done, total = _count(op.get('done')), _count(op.get('total'))
    if done is None or not total or done > total:
        return None
    return int(round(100.0 * done / total))

def normalize(ans):
    if not isinstance(ans, dict):
        return None
    ops = {}
    for op in ans.get('op_stats') if isinstance(ans.get('op_stats'), list) else ():
        if isinstance(op, dict) and isinstance(op.get('operation'), str):
            ops.setdefault(op['operation'], op)
    reopen = _count(ans.get('free_queue_reopen_in'), REOPEN_MAX)
    out = {'closed': _flag(ans.get('free_queue_closed')), 'cooldown': _flag(ans.get('free_queue_cooldown')),
           'reopenIn': reopen, 'freeQueued': _count(ans.get('free_queued')), 'workers': _count(ans.get('workers_online')),
           'queued': _count(ans.get('queued')), 'decryptRate': _rate(ops.get('decrypt')), 'encryptRate': _rate(ops.get('encrypt'))}
    if out['closed'] is None and out['workers'] is None:
        return None
    return out

def failed():
    return dict({'ok': False, 'age': None}, **{k: None for k in FIELDS})

class Stats:

    def __init__(self, g, clock=time.monotonic):
        self.g = g
        self.clock = clock
        self.lock = threading.Lock()
        self.data = None
        self.at = None
        self.fails = 0
        self.next_try = 0.0
        self.out = None
        self.asked = 0

    def _fresh(self, now):
        return self.data is not None and self.at is not None and now - self.at < CACHE_FOR

    def _answer(self, now):
        if self.data is None or self.fails:
            return failed()
        return dict(self.data, ok=True, age=max(0, int(now - self.at)))

    def peek(self):
        with self.lock:
            return self._answer(self.clock())

    def get(self):
        with self.lock:
            now = self.clock()
            if self._fresh(now) and not self.fails:
                return self._answer(now)
            if now < self.next_try:
                return failed()
            ev = self.out
            mine = ev is None
            if mine:
                ev = self.out = threading.Event()
        if not mine:
            ev.wait(WAIT_FOR)
            with self.lock:
                return self._answer(self.clock())
        got = None
        try:
            got = self._fetch()
        except Exception:
            got = None
        with self.lock:
            now = self.clock()
            if got is None:
                self.fails += 1
                self.next_try = now + BACKOFF[min(self.fails, len(BACKOFF)) - 1]
            else:
                self.data, self.at, self.fails, self.next_try = got, now, 0, 0.0
            self.out = None
            ev.set()
            return self._answer(now)

    def _fetch(self):
        self.asked += 1
        g = self.g() if callable(self.g) else self.g
        status, _headers, body = g._curl([g.server + STATS_PATH], timeout=TIMEOUT, stall=TIMEOUT, key=False)
        if status != 200:
            return None
        try:
            ans = json.loads(body)
        except ValueError:
            return None
        return normalize(ans)
