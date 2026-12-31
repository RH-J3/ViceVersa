# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import contextlib
import os
import shutil
import subprocess
import sys
import threading

ES_CONTINUOUS = 0x80000000
ES_SYSTEM_REQUIRED = 0x00000001
CAFFEINATE = '/usr/bin/caffeinate'
WHY = 'Save Garage is waiting for a save job'

def _platform():
    if os.name == 'nt':
        return 'win'
    if sys.platform == 'darwin':
        return 'mac'
    if sys.platform.startswith('linux'):
        return 'linux'
    return 'other'

def _kernel32():
    import ctypes
    k = ctypes.WinDLL('kernel32', use_last_error=True)
    k.SetThreadExecutionState.argtypes = [ctypes.c_uint32]
    k.SetThreadExecutionState.restype = ctypes.c_uint32
    return k

class KeepAwake:

    def __init__(self, platform=None, log=None, enabled=True, kernel32=None, popen=None, which=None, exists=None, pid=None):
        self.platform = platform or _platform()
        self.enabled = enabled
        self._log = log
        self._kernel32 = kernel32
        self._popen = popen or subprocess.Popen
        self._which = which or shutil.which
        self._exists = exists or os.path.exists
        self._pid = pid or os.getpid()
        self._lock = threading.Lock()
        self._count = 0
        self._proc = None
        self._failed = False
        self._said = None
        self._cv = threading.Condition()
        self._want = False
        self._applied = False
        self._win_ok = False
        self._stop = False
        self._thread = None

    def hold(self, why=WHY):
        try:
            with self._lock:
                self._count += 1
                if self._count == 1:
                    self._on(why)
        except Exception as e:
            self._fail('could not keep the computer awake (%s)' % e)
        self._say()

    def release(self):
        try:
            done = None
            with self._lock:
                if self._count > 0:
                    self._count -= 1
                    if self._count == 0:
                        done = self._off()
            self._finish(done)
        except Exception as e:
            self._fail('could not let the computer sleep again (%s)' % e)
        self._say()

    @contextlib.contextmanager
    def keep(self, why=WHY):
        self.hold(why)
        try:
            yield
        finally:
            self.release()

    def shutdown(self):
        try:
            done = None
            with self._lock:
                held, self._count = self._count, 0
                if held:
                    done = self._off()
            self._finish(done)
            if self.platform == 'win':
                with self._cv:
                    self._stop = True
                    self._cv.notify_all()
        except Exception as e:
            self._fail('could not let the computer sleep again (%s)' % e)
        self._say()

    def count(self):
        with self._lock:
            return self._count

    def active(self):
        with self._lock:
            if self._count <= 0:
                return False
            if self.platform == 'win':
                with self._cv:
                    return self._want and self._win_ok
            p = self._proc
        if p is None:
            return False
        try:
            rc = p.poll()
        except Exception:
            return False
        if rc is not None:
            self._fail('the sleep inhibitor ended by itself (exit %s)' % rc)
            self._say()
            return False
        return True

    def enable(self):
        self.enabled = True

    def _on(self, why):
        if not self.enabled:
            return None
        if self.platform == 'win':
            self._win_set(True)
        elif self.platform == 'mac':
            if not self._exists(CAFFEINATE):
                return self._fail('%s is not there' % CAFFEINATE)
            self._proc = self._popen([CAFFEINATE, '-i', '-w', str(self._pid)], stdin=subprocess.DEVNULL,
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        elif self.platform == 'linux':
            tool = self._which('systemd-inhibit')
            if not tool:
                return None
            self._proc = self._popen([tool, '--what=sleep', '--who=Save Garage', '--why=' + why, '--mode=block', 'cat'],
                                     stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return None

    def _off(self):
        if self.platform == 'win':
            self._win_set(False)
            return None
        p, self._proc = self._proc, None
        return p

    def _finish(self, p):
        if p is None:
            return
        try:
            if p.stdin is not None:
                p.stdin.close()
        except Exception:
            pass
        try:
            if p.poll() is None:
                if self.platform == 'linux':
                    try:
                        p.wait(timeout=2)
                        return
                    except subprocess.TimeoutExpired:
                        pass
                p.terminate()
            p.wait(timeout=3)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait(timeout=3)

    def _win_set(self, want):
        with self._cv:
            self._want = want
            if self._thread is None or not self._thread.is_alive():
                self._stop = False
                self._thread = threading.Thread(target=self._win_loop, name='keepawake', daemon=True)
                self._thread.start()
            self._cv.notify_all()

    def _win_loop(self):
        k = None
        while True:
            with self._cv:
                while self._want == self._applied and not self._stop:
                    self._cv.wait()
                want, stop = self._want and not self._stop, self._stop
            if want != self._applied:
                ok = False
                try:
                    if k is None:
                        k = self._kernel32() if self._kernel32 else _kernel32()
                    flags = ES_CONTINUOUS | ES_SYSTEM_REQUIRED if want else ES_CONTINUOUS
                    ok = bool(k.SetThreadExecutionState(flags))
                    if not ok:
                        self._fail('SetThreadExecutionState refused')
                except Exception as e:
                    self._fail('SetThreadExecutionState failed (%s)' % e)
                with self._cv:
                    self._applied = want
                    self._win_ok = ok and want
                    self._cv.notify_all()
                self._say()
            if stop:
                return

    def settle(self, timeout=5):
        with self._cv:
            return self._cv.wait_for(lambda: self._applied == (self._want and not self._stop), timeout)

    def _fail(self, msg):
        if self._failed:
            return
        self._failed = True
        self._said = msg

    def _say(self):
        msg, self._said = self._said, None
        if not msg:
            return
        try:
            if self._log:
                self._log('Keeping the computer awake: ' + msg)
        except Exception:
            pass
