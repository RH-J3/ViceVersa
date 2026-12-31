# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import contextvars
import ctypes
import errno
import io
import itertools
import os
import runpy
import select
import socket
import subprocess
import sys
import threading
import time
import traceback
import weakref
from collections.abc import MutableMapping

PYTHON = '<save-garage-inproc-python>'
CURRENT = contextvars.ContextVar('sg_inproc_tool', default=None)
SLICE = 0.25
TOOL_OF = weakref.WeakKeyDictionary()
_REAL = {}
_PIDS = itertools.count(41000)
_LOCK = threading.Lock()

class ToolStopped(BaseException):
    pass

class _Environ(MutableMapping):

    def _map(self):
        t = CURRENT.get()
        return t.env if t is not None else _REAL['environ']

    def __getitem__(self, k):
        return self._map()[k]

    def __setitem__(self, k, v):
        self._map()[k] = v

    def __delitem__(self, k):
        del self._map()[k]

    def __iter__(self):
        return iter(list(self._map()))

    def __len__(self):
        return len(self._map())

    def copy(self):
        return dict(self._map())

    def __repr__(self):
        return 'inproc.environ(%r)' % (dict(self._map()),)

class _Argv(list):

    def _cur(self):
        t = CURRENT.get()
        return t.argv if t is not None else _REAL['argv']

    def __getitem__(self, i):
        return self._cur()[i]

    def __len__(self):
        return len(self._cur())

    def __iter__(self):
        return iter(self._cur())

    def __repr__(self):
        return repr(self._cur())

class _Stream(io.TextIOBase):

    def __init__(self, which):
        self.which = which

    def _cur(self):
        t = CURRENT.get()
        if t is not None:
            return getattr(t, self.which)
        return _REAL[self.which]

    def write(self, s):
        target = self._cur()
        if target is None:
            return len(s)
        try:
            return target.write(s)
        except (OSError, ValueError):
            return len(s)

    def flush(self):
        target = self._cur()
        try:
            target and target.flush()
        except (OSError, ValueError):
            pass

    def readline(self, size=-1):
        target = self._cur()
        return target.readline(size) if target is not None else ''

    def read(self, size=-1):
        target = self._cur()
        return target.read(size) if target is not None else ''

    def __iter__(self):
        return self

    def __next__(self):
        line = self.readline()
        if not line:
            raise StopIteration
        return line

    def readable(self):
        return self.which == 'stdin'

    def writable(self):
        return self.which != 'stdin'

    def isatty(self):
        return False

    def fileno(self):
        target = self._cur()
        return target.fileno()

    def reconfigure(self, **kw):
        pass

    @property
    def encoding(self):
        return 'utf-8'

    @property
    def errors(self):
        return 'replace'

class _Capture:

    def __init__(self):
        self.buf, self.lock = io.StringIO(), threading.Lock()

    def write(self, s):
        with self.lock:
            return self.buf.write(s)

    def flush(self):
        pass

    def getvalue(self):
        with self.lock:
            return self.buf.getvalue()

def _writer(fd):
    return open(fd, 'w', encoding='utf-8', errors='replace', buffering=1)

def _reader(fd):
    return open(fd, 'r', encoding='utf-8', errors='replace')

class Tool:
    def __init__(self, cmd, env=None, cwd=None, stdin_pipe=False, merge_stderr=True, capture=False):
        i = cmd.index('--mod')
        self.cmd = list(cmd)
        self.module = cmd[i + 1]
        self.argv = [self.module] + [str(a) for a in cmd[i + 2:]]
        self.env = dict(env) if env is not None else dict(_REAL['environ'])
        self.cwd = cwd
        self.pid = next(_PIDS)
        self.returncode = None
        self.done = threading.Event()
        self.stopping = False
        self.threads = set()
        self.main_ident = None
        self.lock = threading.Lock()
        self._pipes = []
        if stdin_pipe:
            r, w = os.pipe()
            self.stdin = _reader(r)
            self.stdin_writer = _writer(w)
            self._pipes.append(self.stdin)
        else:
            self.stdin, self.stdin_writer = io.StringIO(''), None
        if capture:
            self.stdout, self.stderr = _Capture(), (None if merge_stderr else _Capture())
            if merge_stderr:
                self.stderr = self.stdout
            self.stdout_reader = None
        else:
            r, w = os.pipe()
            self.stdout = _writer(w)
            self.stdout_reader = _reader(r)
            self.stderr = self.stdout if merge_stderr else _REAL['stderr']
            self._pipes.append(self.stdout)

    def start(self):
        ctx = contextvars.copy_context()
        ctx.run(CURRENT.set, self)
        th = threading.Thread(target=ctx.run, args=(self._main,), name='tool:' + self.module, daemon=True)
        _REAL['thread_start'](th)

    def _main(self):
        self.main_ident = threading.get_ident()
        with self.lock:
            self.threads.add(self.main_ident)
        code = 0
        try:
            runpy.run_module(self.module, run_name='__main__', alter_sys=False)
        except SystemExit as e:
            code = _exit_code(e.code)
        except ToolStopped:
            code = self.returncode if self.returncode is not None else -9
        except BaseException:
            try:
                self.stderr.write(traceback.format_exc())
            except Exception:
                pass
            code = 1
        if not self.stopping:
            self._wait_non_daemon()
        self._finish(code)

    def _wait_non_daemon(self):
        while True:
            others = [t for t in threading.enumerate() if t.ident in self.threads and t.ident != self.main_ident
                      and not t.daemon and t.is_alive()]
            if not others or self.stopping:
                return
            others[0].join(SLICE)

    def _finish(self, code):
        with self.lock:
            if self.done.is_set():
                return
            if self.returncode is None:
                self.returncode = code
            self.stopping = True
        self._stop_threads()
        for s in list(TOOL_OF.items()):
            if s[1] is self:
                try:
                    s[0].close()
                except OSError:
                    pass
        self._join_threads()
        for f in self._pipes:
            try:
                f.close()
            except (OSError, ValueError):
                pass
        for which in ('stdout', 'stderr'):
            if not isinstance(getattr(sys, which), _Stream):
                setattr(sys, which, _REAL['proxy_' + which])
        self.done.set()

    def _join_threads(self, limit=3.0):
        me = threading.get_ident()
        end = time.monotonic() + limit
        while time.monotonic() < end:
            with self.lock:
                left = [i for i in self.threads if i != me]
            alive = [t for t in threading.enumerate() if t.ident in left]
            if not alive:
                return
            alive[0].join(SLICE)
            for t in alive:
                _async_raise(t.ident)

    def _stop_threads(self):
        me = threading.get_ident()
        with self.lock:
            idents = [i for i in self.threads if i != me]
        for ident in idents:
            _async_raise(ident)

    def stop(self, code=-9):
        with self.lock:
            if self.done.is_set():
                return
            if self.returncode is None:
                self.returncode = code
            self.stopping = True
        if self.stdin_writer is not None:
            try:
                self.stdin_writer.close()
            except (OSError, ValueError):
                pass
        if threading.get_ident() in self.threads:
            self._finish(code)
            raise ToolStopped()
        if self.main_ident is not None:
            _async_raise(self.main_ident)
        if not self.done.wait(5):
            self._finish(code)

def _exit_code(code):
    if code is None:
        return 0
    if isinstance(code, int):
        return code
    try:
        t = CURRENT.get()
        (t.stderr if t else sys.stderr).write(str(code) + '\n')
    except Exception:
        pass
    return 1

def _async_raise(ident):
    try:
        ctypes.pythonapi.PyThreadState_SetAsyncExc(ctypes.c_ulong(ident), ctypes.py_object(ToolStopped))
    except Exception:
        pass

class Popen:

    def __init__(self, tool, text):
        self._tool = tool
        self.args = tool.cmd
        self.pid = tool.pid
        self.stdin = tool.stdin_writer
        self.stdout = tool.stdout_reader
        self.stderr = None
        if not text and self.stdout is not None:
            self.stdout = self.stdout.buffer

    @property
    def returncode(self):
        return self._tool.returncode if self._tool.done.is_set() else None

    def poll(self):
        return self.returncode

    def wait(self, timeout=None):
        if not self._tool.done.wait(timeout):
            raise subprocess.TimeoutExpired(self.args, timeout)
        return self._tool.returncode

    def kill(self):
        self._tool.stop(-9)

    terminate = kill

    def send_signal(self, sig):
        self._tool.stop(-int(sig))

    def communicate(self, input=None, timeout=None):
        if input and self.stdin is not None:
            self.stdin.write(input)
            self.stdin.close()
        out = self.stdout.read() if self.stdout is not None else None
        self.wait(timeout)
        return out, None

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        if self.stdin is not None:
            try:
                self.stdin.close()
            except (OSError, ValueError):
                pass
        self.wait()

def is_tool(cmd):
    return isinstance(cmd, (list, tuple)) and len(cmd) > 2 and cmd[0] == PYTHON and '--mod' in cmd

def _is_curl(cmd):
    return isinstance(cmd, (list, tuple)) and cmd and os.path.basename(str(cmd[0])).lower() in ('curl', 'curl.exe')

def _no_process(cmd):
    name = cmd[0] if isinstance(cmd, (list, tuple)) and cmd else str(cmd)
    return FileNotFoundError(errno.ENOENT, 'this device can\'t start programs', str(name))

def run(cmd, *args, **kw):
    if is_tool(cmd):
        capture = kw.get('capture_output') or kw.get('stdout') == subprocess.PIPE
        tool = Tool(cmd, env=kw.get('env'), cwd=kw.get('cwd'), stdin_pipe=False,
                    merge_stderr=kw.get('stderr') == subprocess.STDOUT, capture=True)
        if kw.get('input') is not None:
            data = kw['input']
            tool.stdin = io.StringIO(data if isinstance(data, str) else data.decode('utf-8', 'replace'))
        tool.start()
        timeout = kw.get('timeout')
        if not tool.done.wait(timeout):
            tool.stop(-9)
            raise subprocess.TimeoutExpired(cmd, timeout, output=tool.stdout.getvalue())
        out = tool.stdout.getvalue() if capture else None
        err = tool.stderr.getvalue() if capture and tool.stderr is not tool.stdout else ('' if capture else None)
        text = kw.get('text') or kw.get('universal_newlines') or kw.get('encoding')
        if capture and not text:
            out, err = out.encode('utf-8'), (err or '').encode('utf-8')
        r = subprocess.CompletedProcess(cmd, tool.returncode, out, err)
        if kw.get('check') and r.returncode:
            raise subprocess.CalledProcessError(r.returncode, cmd, out, err)
        return r
    if _is_curl(cmd):
        import curlshim
        return curlshim.run(cmd, **kw)
    raise _no_process(cmd)

def popen(cmd, *args, **kw):
    if is_tool(cmd):
        tool = Tool(cmd, env=kw.get('env'), cwd=kw.get('cwd'), stdin_pipe=kw.get('stdin') == subprocess.PIPE,
                    merge_stderr=kw.get('stderr') == subprocess.STDOUT, capture=False)
        p = Popen(tool, bool(kw.get('text') or kw.get('universal_newlines') or kw.get('encoding')))
        tool.start()
        return p
    if _is_curl(cmd):
        import curlshim
        return curlshim.Popen(cmd, *args, **kw)
    raise _no_process(cmd)

def _tool_of(sock):
    try:
        return TOOL_OF.get(sock)
    except TypeError:
        return None

def _wait(sock, tool, write=False):
    timeout = sock.gettimeout()
    if timeout == 0.0 or sock.fileno() < 0:
        return
    deadline = None if timeout is None else time.monotonic() + timeout
    poller = select.poll()
    poller.register(sock.fileno(), select.POLLOUT if write else select.POLLIN)
    while True:
        if tool.stopping:
            raise OSError(errno.ECONNABORTED, 'the transfer tool was stopped')
        step = SLICE if deadline is None else min(SLICE, max(0.0, deadline - time.monotonic()))
        if poller.poll(step * 1000):
            return
        if deadline is not None and time.monotonic() >= deadline:
            raise socket.timeout('timed out')

def _wrap_recv(name):
    real = getattr(socket.socket, name)

    def method(self, *a, **kw):
        tool = _tool_of(self)
        if tool is not None:
            _wait(self, tool)
        return real(self, *a, **kw)
    method.__name__ = name
    return method

def _accept(self):
    tool = _tool_of(self)
    if tool is not None:
        _wait(self, tool)
    return _REAL['accept'](self)

def _connect(self, address):
    tool = _tool_of(self)
    if tool is None or self.gettimeout() == 0.0:
        return _REAL['connect'](self, address)
    timeout = self.gettimeout()
    self.setblocking(False)
    try:
        err = self.connect_ex(address)
        if err not in (0, errno.EINPROGRESS, errno.EWOULDBLOCK, errno.EALREADY):
            raise OSError(err, os.strerror(err))
        if err:
            self.settimeout(timeout)
            _wait(self, tool, write=True)
            err = self.getsockopt(socket.SOL_SOCKET, socket.SO_ERROR)
            if err:
                raise OSError(err, os.strerror(err))
    finally:
        self.settimeout(timeout)

def _socket_init(self, *a, **kw):
    _REAL['socket_init'](self, *a, **kw)
    tool = CURRENT.get()
    if tool is not None:
        TOOL_OF[self] = tool

def _thread_start(self):
    tool = CURRENT.get()
    if tool is not None and not getattr(self, '_sg_wrapped', False):
        ctx = contextvars.copy_context()
        run_ = self.run

        def body():
            try:
                run_()
            except ToolStopped:
                pass
            except BaseException:
                if not tool.stopping:
                    try:
                        sys.stderr.write('Exception in thread %s:\n%s' % (self.name, traceback.format_exc()))
                    except Exception:
                        pass

        def run_in_tool():
            ident = threading.get_ident()
            with tool.lock:
                tool.threads.add(ident)
            try:
                ctx.run(body)
            except ToolStopped:
                pass
            finally:
                with tool.lock:
                    tool.threads.discard(ident)
        self.run = run_in_tool
        self._sg_wrapped = True
    return _REAL['thread_start'](self)

def _sleep(secs):
    tool = CURRENT.get()
    if tool is None or secs <= SLICE:
        if tool is not None and tool.stopping:
            raise ToolStopped()
        return _REAL['sleep'](secs)
    end = time.monotonic() + secs
    while True:
        if tool.stopping:
            raise ToolStopped()
        left = end - time.monotonic()
        if left <= 0:
            return
        _REAL['sleep'](min(SLICE, left))

def _os_exit(code):
    tool = CURRENT.get()
    if tool is None:
        return _REAL['os_exit'](code)
    tool.stop(code)

def install():
    with _LOCK:
        if _REAL:
            return
        _REAL.update(environ=os.environ, argv=list(sys.argv), stdin=sys.stdin, stdout=sys.stdout, stderr=sys.stderr,
                     run=subprocess.run, popen=subprocess.Popen, os_exit=os._exit, thread_start=threading.Thread.start,
                     socket_init=socket.socket.__init__, accept=socket.socket.accept, connect=socket.socket.connect,
                     sleep=time.sleep)
        import warnings
        warnings.filterwarnings('ignore', message=r".*found in sys\.modules after import of package", category=RuntimeWarning)
        os.environ = _Environ()
        sys.argv = _Argv()
        for which in ('stdin', 'stdout', 'stderr'):
            proxy = _Stream(which)
            _REAL['proxy_' + which] = proxy
            setattr(sys, which, proxy)
            setattr(sys, '__%s__' % which, proxy)
        subprocess.run = run
        subprocess.Popen = popen
        os._exit = _os_exit
        time.sleep = _sleep
        threading.Thread.start = _thread_start
        socket.socket.__init__ = _socket_init
        socket.socket.accept = _accept
        socket.socket.connect = _connect
        for name in ('recv', 'recvfrom', 'recv_into', 'recvfrom_into'):
            setattr(socket.socket, name, _wrap_recv(name))

def running_tools():
    names = [t.name for t in threading.enumerate() if t.name.startswith('tool:')]
    return names
