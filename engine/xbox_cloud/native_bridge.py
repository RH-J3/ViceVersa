# Copyright (C) 2026 LotteWS. GNU GPL v3; see LICENSE.
import io
import json
import os
from os.path import expanduser
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
import uuid

from .common import LinkLost, ToolError, read_json, require_gta6, target_metadata
from .errors import CodedError, broker_detail, broker_init

CREATE_NO_WINDOW = 0x08000000

MACHINES = {0xAA64: 'ARM64', 0x8664: 'AMD64', 0x014C: 'x86'}

def native_machine_info():
    try:
        import ctypes
        from ctypes import wintypes
        k = ctypes.WinDLL('kernel32', use_last_error=True)
        k.GetCurrentProcess.argtypes = []
        k.GetCurrentProcess.restype = wintypes.HANDLE
        k.IsWow64Process2.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.USHORT), ctypes.POINTER(wintypes.USHORT)]
        k.IsWow64Process2.restype = wintypes.BOOL
        proc, machine = wintypes.USHORT(), wintypes.USHORT()
        if k.IsWow64Process2(k.GetCurrentProcess(), ctypes.byref(proc), ctypes.byref(machine)) and machine.value in MACHINES:
            return MACHINES[machine.value], 'IsWow64Process2'
    except Exception:
        pass
    try:
        import winreg
        key = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r'SYSTEM\CurrentControlSet\Control\Session Manager\Environment', 0,
                             winreg.KEY_READ | getattr(winreg, 'KEY_WOW64_64KEY', 0))
        try:
            value = str(winreg.QueryValueEx(key, 'PROCESSOR_ARCHITECTURE')[0]).strip().upper()
        finally:
            winreg.CloseKey(key)
        if value in ('ARM64', 'AMD64', 'X86'):
            return ('x86' if value == 'X86' else value), 'registry'
    except (ImportError, OSError, ValueError, AttributeError):
        pass
    env = os.environ
    return str(env.get('PROCESSOR_ARCHITEW6432') or env.get('PROCESSOR_ARCHITECTURE') or '').upper(), 'environment'

def native_machine():
    return native_machine_info()[0]

def powershell():
    root = Path(os.environ.get('SystemRoot') or r'C:\Windows')
    tail = Path('WindowsPowerShell') / 'v1.0' / 'powershell.exe'
    exe = root / 'System32' / tail
    if sys.maxsize <= 2 ** 32 and (root / 'Sysnative' / tail).is_file():
        exe = root / 'Sysnative' / tail
    if not exe.is_file():
        raise ToolError('xbox_windows_required')
    return str(exe)

def broker_command(script, metadata, ready, pipe_name):
    if not re.fullmatch(r'XboxSaveTransfer-[0-9a-f]{32}', pipe_name):
        raise ToolError('Invalid broker pipe name')
    for p in (script, metadata, ready):
        if any(c in str(p) for c in '"\r\n\x00'):
            raise ToolError('The data folder path holds a character the Xbox broker cannot use')
    return [powershell(), '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', str(script),
            '-Metadata', str(metadata), '-Output', str(ready), '-PipeName', pipe_name]

STARTUP_SECONDS = 90
STALE_SESSION_SECONDS = 3600
SESSION_RE = re.compile(r'[0-9a-f]{32}')
RETRY_START = ('xbox_broker_failed', 'xbox_profile_check_failed', 'xbox_network')
RETRY_PAUSE = 3

def clear_stale_sessions(root, now=None):
    now = time.time() if now is None else now
    try:
        entries = list(Path(root).iterdir())
    except OSError:
        return 0
    removed = 0
    for p in entries:
        try:
            if not SESSION_RE.fullmatch(p.name) or p.is_symlink() or not p.is_dir():
                continue
            if now - p.stat().st_mtime < STALE_SESSION_SECONDS:
                continue
        except OSError:
            continue
        shutil.rmtree(p, ignore_errors=True)
        removed += 1
    return removed

def start(target=None, *, data_dir, scripts_dir, log=None):
    try:
        return NativeBroker(target, data_dir=data_dir, scripts_dir=scripts_dir)
    except CodedError as e:
        if e.code not in RETRY_START:
            raise
        if log:
            log('Xbox app sign-in failed (%s: %s); trying once more' % (e.code, e.detail))
    time.sleep(RETRY_PAUSE)
    return NativeBroker(target, data_dir=data_dir, scripts_dir=scripts_dir)

IMAGE_FILE_MACHINE_ARM64 = 0xAA64
PROC_THREAD_ATTRIBUTE_MACHINE_TYPE = 0x00020019
EXTENDED_STARTUPINFO_PRESENT = 0x00080000
WAIT_OBJECT_0 = 0
WAIT_TIMEOUT = 0x102

class LauncherStarted(Exception):
    pass

def run_as_arm64(command, timeout):
    import ctypes
    from ctypes import wintypes
    k = ctypes.WinDLL('kernel32', use_last_error=True)

    class STARTUPINFOW(ctypes.Structure):
        _fields_ = [('cb', wintypes.DWORD), ('lpReserved', wintypes.LPWSTR), ('lpDesktop', wintypes.LPWSTR),
                    ('lpTitle', wintypes.LPWSTR), ('dwX', wintypes.DWORD), ('dwY', wintypes.DWORD),
                    ('dwXSize', wintypes.DWORD), ('dwYSize', wintypes.DWORD), ('dwXCountChars', wintypes.DWORD),
                    ('dwYCountChars', wintypes.DWORD), ('dwFillAttribute', wintypes.DWORD), ('dwFlags', wintypes.DWORD),
                    ('wShowWindow', wintypes.WORD), ('cbReserved2', wintypes.WORD), ('lpReserved2', ctypes.c_void_p),
                    ('hStdInput', ctypes.c_void_p), ('hStdOutput', ctypes.c_void_p), ('hStdError', ctypes.c_void_p)]

    class STARTUPINFOEXW(ctypes.Structure):
        _fields_ = [('StartupInfo', STARTUPINFOW), ('lpAttributeList', ctypes.c_void_p)]

    class PROCESS_INFORMATION(ctypes.Structure):
        _fields_ = [('hProcess', ctypes.c_void_p), ('hThread', ctypes.c_void_p),
                    ('dwProcessId', wintypes.DWORD), ('dwThreadId', wintypes.DWORD)]

    k.InitializeProcThreadAttributeList.argtypes = [ctypes.c_void_p, wintypes.DWORD, wintypes.DWORD, ctypes.POINTER(ctypes.c_size_t)]
    k.InitializeProcThreadAttributeList.restype = wintypes.BOOL
    k.UpdateProcThreadAttribute.argtypes = [ctypes.c_void_p, wintypes.DWORD, ctypes.c_size_t, ctypes.c_void_p,
                                            ctypes.c_size_t, ctypes.c_void_p, ctypes.c_void_p]
    k.UpdateProcThreadAttribute.restype = wintypes.BOOL
    k.DeleteProcThreadAttributeList.argtypes = [ctypes.c_void_p]
    k.DeleteProcThreadAttributeList.restype = None
    k.CreateProcessW.argtypes = [wintypes.LPCWSTR, wintypes.LPWSTR, ctypes.c_void_p, ctypes.c_void_p, wintypes.BOOL,
                                 wintypes.DWORD, ctypes.c_void_p, wintypes.LPCWSTR, ctypes.c_void_p, ctypes.c_void_p]
    k.CreateProcessW.restype = wintypes.BOOL
    k.WaitForSingleObject.argtypes = [ctypes.c_void_p, wintypes.DWORD]
    k.WaitForSingleObject.restype = wintypes.DWORD
    k.GetExitCodeProcess.argtypes = [ctypes.c_void_p, ctypes.POINTER(wintypes.DWORD)]
    k.GetExitCodeProcess.restype = wintypes.BOOL
    k.TerminateProcess.argtypes = [ctypes.c_void_p, wintypes.UINT]
    k.TerminateProcess.restype = wintypes.BOOL
    k.CloseHandle.argtypes = [ctypes.c_void_p]
    k.CloseHandle.restype = wintypes.BOOL

    size = ctypes.c_size_t(0)
    k.InitializeProcThreadAttributeList(None, 1, 0, ctypes.byref(size))
    if not size.value:
        raise ctypes.WinError(ctypes.get_last_error())
    storage = ctypes.create_string_buffer(size.value)
    attributes = ctypes.cast(storage, ctypes.c_void_p)
    if not k.InitializeProcThreadAttributeList(attributes, 1, 0, ctypes.byref(size)):
        raise ctypes.WinError(ctypes.get_last_error())
    info = PROCESS_INFORMATION()
    try:
        machine = wintypes.WORD(IMAGE_FILE_MACHINE_ARM64)
        if not k.UpdateProcThreadAttribute(attributes, 0, PROC_THREAD_ATTRIBUTE_MACHINE_TYPE, ctypes.byref(machine),
                                           ctypes.sizeof(machine), None, None):
            raise ctypes.WinError(ctypes.get_last_error())
        startup = STARTUPINFOEXW()
        startup.StartupInfo.cb = ctypes.sizeof(startup)
        startup.lpAttributeList = attributes
        line = ctypes.create_unicode_buffer(subprocess.list2cmdline([str(c) for c in command]))
        if not k.CreateProcessW(str(command[0]), line, None, None, False, CREATE_NO_WINDOW | EXTENDED_STARTUPINFO_PRESENT,
                                None, None, ctypes.byref(startup), ctypes.byref(info)):
            raise ctypes.WinError(ctypes.get_last_error())
        try:
            waited = k.WaitForSingleObject(info.hProcess, int(timeout * 1000))
            if waited != WAIT_OBJECT_0:
                k.TerminateProcess(info.hProcess, 1)
                if waited == WAIT_TIMEOUT:
                    raise subprocess.TimeoutExpired(command, timeout)
                raise LauncherStarted('wait failed (%d)' % ctypes.get_last_error())
            code = wintypes.DWORD(1)
            if not k.GetExitCodeProcess(info.hProcess, ctypes.byref(code)):
                code.value = 1
            return subprocess.CompletedProcess(command, code.value)
        finally:
            k.CloseHandle(info.hProcess)
            k.CloseHandle(info.hThread)
    finally:
        k.DeleteProcThreadAttributeList(attributes)

def run_launcher(command, timeout, notes=None):
    notes = [] if notes is None else notes
    machine, how = native_machine_info()
    notes.append('PC %s via %s' % (machine or 'unknown', how))
    if machine == 'ARM64':
        try:
            result = run_as_arm64(command, timeout)
            notes.append('launcher started as ARM64')
            return result
        except subprocess.TimeoutExpired:
            notes.append('ARM64 launcher timed out')
            raise
        except LauncherStarted:
            raise
        except Exception as e:
            notes.append('ARM64 start refused (%s), plain start' % re.sub(r'[^A-Za-z0-9 .:_()-]', '', str(e))[:80])
    else:
        notes.append('plain start')
    return subprocess.run(command, capture_output=True, timeout=timeout, creationflags=CREATE_NO_WINDOW)

TOKEN_QUERY = 0x0008
TOKEN_ELEVATION = 20
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
STILL_ACTIVE = 259
ERROR_ACCESS_DENIED = 5
ERROR_INVALID_PARAMETER = 87

def elevated():
    if os.name != 'nt':
        return None
    try:
        import ctypes
        from ctypes import wintypes
        k = ctypes.WinDLL('kernel32', use_last_error=True)
        a = ctypes.WinDLL('advapi32', use_last_error=True)
        k.GetCurrentProcess.argtypes = []
        k.GetCurrentProcess.restype = wintypes.HANDLE
        k.CloseHandle.argtypes = [wintypes.HANDLE]
        k.CloseHandle.restype = wintypes.BOOL
        a.OpenProcessToken.argtypes = [wintypes.HANDLE, wintypes.DWORD, ctypes.POINTER(wintypes.HANDLE)]
        a.OpenProcessToken.restype = wintypes.BOOL
        a.GetTokenInformation.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD,
                                          ctypes.POINTER(wintypes.DWORD)]
        a.GetTokenInformation.restype = wintypes.BOOL
        token = wintypes.HANDLE()
        if not a.OpenProcessToken(k.GetCurrentProcess(), TOKEN_QUERY, ctypes.byref(token)):
            return None
        try:
            value, size = wintypes.DWORD(0), wintypes.DWORD(0)
            if not a.GetTokenInformation(token, TOKEN_ELEVATION, ctypes.byref(value), ctypes.sizeof(value), ctypes.byref(size)):
                return None
            return bool(value.value)
        finally:
            k.CloseHandle(token)
    except Exception:
        return None

def admin_line(broker=None):
    words = {True: 'yes', False: 'no'}
    line = 'Save Garage as administrator: ' + words.get(elevated(), 'unknown')
    own = (getattr(broker, 'state', None) or {}).get('elevated')
    if isinstance(own, bool):
        line += '; Xbox app link as administrator: ' + words[own]
    return line

def process_state(pid):
    if os.name != 'nt' or not isinstance(pid, int) or pid <= 0:
        return None
    try:
        import ctypes
        from ctypes import wintypes
        k = ctypes.WinDLL('kernel32', use_last_error=True)
        k.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        k.OpenProcess.restype = wintypes.HANDLE
        k.GetExitCodeProcess.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
        k.GetExitCodeProcess.restype = wintypes.BOOL
        k.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
        k.QueryFullProcessImageNameW.restype = wintypes.BOOL
        k.CloseHandle.argtypes = [wintypes.HANDLE]
        k.CloseHandle.restype = wintypes.BOOL
        handle = k.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
        if not handle:
            err = ctypes.get_last_error()
            return 'ended' if err == ERROR_INVALID_PARAMETER else 'out of reach' if err == ERROR_ACCESS_DENIED else None
        try:
            code = wintypes.DWORD(0)
            if not k.GetExitCodeProcess(handle, ctypes.byref(code)):
                return None
            if code.value != STILL_ACTIVE:
                return 'ended'
            name, size = ctypes.create_unicode_buffer(1024), wintypes.DWORD(1024)
            if k.QueryFullProcessImageNameW(handle, 0, name, ctypes.byref(size)) and \
                    not name.value.lower().endswith('powershell.exe'):
                return 'ended'
            return 'running'
        finally:
            k.CloseHandle(handle)
    except Exception:
        return None

LOSS_GRACE = 0.5
PROCESS_WORDS = {'ended': 'the broker\'s process ended without finishing (closed from outside, or crashed)',
                 'running': 'the broker\'s process is still running', 'out of reach': 'the broker\'s process is out of reach'}

ARM_SUSPECT = ('xbox_app_missing', 'xbox_helper_failed', 'xbox_gaming_services', 'xbox_broker_failed', 'xbox_broker_timeout')

XBOX_APP_FAMILY = 'Microsoft.GamingApp_8wekyb3d8bbwe'
ERROR_INSUFFICIENT_BUFFER = 122
HELPER_TEXT = 200
HELPER_TEXT_RECORD = 500

def xbox_app_installed():
    if os.name != 'nt':
        return None
    try:
        import ctypes
        from ctypes import wintypes
        k = ctypes.WinDLL('kernel32', use_last_error=True)
        k.GetPackagesByPackageFamily.argtypes = [wintypes.LPCWSTR, ctypes.POINTER(ctypes.c_uint32), ctypes.c_void_p,
                                                 ctypes.POINTER(ctypes.c_uint32), ctypes.c_void_p]
        k.GetPackagesByPackageFamily.restype = ctypes.c_long
        count, length = ctypes.c_uint32(0), ctypes.c_uint32(0)
        rc = k.GetPackagesByPackageFamily(XBOX_APP_FAMILY, ctypes.byref(count), None, ctypes.byref(length), None)
        if rc in (0, ERROR_INSUFFICIENT_BUFFER):
            return count.value > 0
        return None
    except Exception:
        return None

def scrub_helper(text, limit=HELPER_TEXT):
    s = str(text or '')
    if s.lstrip().startswith('#< CLIXML'):
        s = '\n'.join(re.findall(r'<S S="Error">(.*?)</S>', s, re.S)).replace('_x000D__x000A_', '\n')
        s = s.replace('&lt;', '<').replace('&gt;', '>').replace('&quot;', '"').replace('&amp;', '&')
    lines = []
    for line in s.splitlines():
        line = line.strip()
        if not line or re.fullmatch(r'\+?\s*~+', line) or re.match(r'At .*:\d+ char:\d+$', line):
            continue
        if line.startswith('+'):
            m = re.match(r'\+\s*FullyQualifiedErrorId\s*:\s*([^,]+)', line)
            if m:
                lines.append('error id ' + m.group(1).strip())
            continue
        lines.append(line)
    s = ' / '.join(lines)
    for home in {expanduser('~'), os.environ.get('USERPROFILE') or ''}:
        if len(home) > 3:
            s = re.sub(re.escape(home), '~', s, flags=re.I)
    s = re.sub(r'(?i)([A-Z]:[\\/]+(?:Users|Documents and Settings)[\\/]+)(?:[^\\/\r\n"\']+(?=[\\/])|[^\\/\s"\']+)',
               r'\1<user>', s)
    user = os.environ.get('USERNAME') or ''
    if len(user) > 2:
        s = re.sub(r'(?i)(?<![A-Za-z0-9])' + re.escape(user) + r'(?![A-Za-z0-9])', '<user>', s)
    s = re.sub(r'https?://\S+|[A-Za-z0-9_+/=-]{48,}', '[redacted]', s)
    s = re.sub(r'\s+', ' ', s).strip()
    return s if len(s) <= limit else s[:limit - 3] + '...'

def decode_output(raw):
    if not raw:
        return ''
    if isinstance(raw, str):
        return raw
    for codec in ('utf-8', 'oem', 'mbcs'):
        try:
            return raw.decode(codec)
        except (UnicodeDecodeError, LookupError):
            continue
    return raw.decode('latin-1')

def launcher_said(launched, ready):
    try:
        record = read_json(ready)
    except (OSError, ValueError):
        record = None
    if isinstance(record, dict) and record.get('launcherError'):
        extra = [str(record[k]) for k in ('hresult', 'errorId') if record.get(k)]
        return scrub_helper(('[' + ', '.join(extra) + '] ' if extra else '') + str(record['launcherError']),
                            limit=HELPER_TEXT_RECORD)
    for name in ('stderr', 'stdout'):
        text = scrub_helper(decode_output(getattr(launched, name, None)))
        if text:
            return text
    return ''

def helper_error(what, said, blocked=False):
    installed = xbox_app_installed()
    word = {True: 'yes', False: 'no'}.get(installed, 'unknown')
    code = 'xbox_app_missing' if installed is False else 'xbox_helper_failed'
    err = CodedError(code, '%s; Xbox app installed: %s%s' % (what, word, ': ' + said if said else ''))
    err.blocked = blocked and code == 'xbox_helper_failed'
    return err

def link_kind(exc):
    parts = [type(exc).__name__]
    for name in ('errno', 'winerror'):
        value = getattr(exc, name, None)
        if isinstance(value, int):
            parts.append('%s %d' % (name, value))
    return ', '.join(parts)

class NativeBroker:
    def __init__(self, target=None, *, data_dir, scripts_dir):
        if target:
            self.target = require_gta6(target_metadata(target))
            if not self.target['xuid']:
                raise ToolError('Native broker requires a confirmed account XUID')
        else:
            self.target = {'xuid': '', 'scid': '00000000-0000-0000-0000-000000000000', 'pfn': ''}
        script = Path(scripts_dir) / 'launch_xbox_app_broker.ps1'
        if os.name != 'nt' or not script.is_file():
            raise ToolError('xbox_windows_required')
        self.script, self.data_dir = script, Path(data_dir)
        self.stream = None
        self.state = {}
        self.launch_notes = []
        self.job = None
        self.dropped = False
        self.restarts = 0
        self.pid = None
        self.used = None
        self._launch()

    def _launch(self):
        from .common import write_json
        self.launch_notes = []
        self.pid = self.used = None
        clear_stale_sessions(self.data_dir / 'broker')
        self.job = self.data_dir / 'broker' / uuid.uuid4().hex
        self.job.mkdir(parents=True)
        script = self.script
        try:
            metadata, ready = self.job / 'target.json', self.job / 'state.json'
            write_json(metadata, self.target)
            self.pipe_name = 'XboxSaveTransfer-' + uuid.uuid4().hex
            command = broker_command(script, metadata, ready, self.pipe_name)
            try:
                launched = run_launcher(command, 30, self.launch_notes)
            except subprocess.TimeoutExpired:
                raise CodedError('xbox_broker_timeout', 'The Xbox app broker launcher did not finish in 30 s') from None
            except LauncherStarted as e:
                raise CodedError('xbox_broker_failed', 'The ARM64 Xbox app broker launcher started, then ' + str(e)) from None
            except OSError as e:
                raise helper_error('Windows did not start the Xbox app helper (%s)' % link_kind(e),
                                   scrub_helper(e.strerror or ''), blocked=True) from None
            if launched.returncode:
                raise helper_error('The Xbox app helper did not start (exit %d)' % launched.returncode,
                                   launcher_said(launched, ready))
            self._connect(ready)
        except CodedError as e:
            self.close()
            machine = native_machine()
            if self.launch_notes:
                e.detail = (e.detail + ' / ' + '; '.join(self.launch_notes))[:1500]
            if machine == 'ARM64' and e.code in ARM_SUSPECT and not getattr(e, 'blocked', False):
                raise CodedError('xbox_windows_arm', e.detail + ' (' + e.code + ', Windows on ARM)') from None
            raise
        except BaseException:
            self.close()
            raise
        self.dropped = False

    def drop(self):
        stream, self.stream = self.stream, None
        if stream is not None:
            try:
                stream.close()
            except (OSError, ValueError):
                pass
        if getattr(self, 'job', None) is not None:
            shutil.rmtree(self.job, ignore_errors=True)
        self.dropped = True

    def restart(self):
        if not self.dropped:
            self.drop()
        self.restarts += 1
        try:
            self._launch()
        except BaseException:
            self.dropped = True
            raise

    def _connect(self, ready):
        deadline = time.monotonic() + STARTUP_SECONDS
        while time.monotonic() < deadline:
            try:
                state = read_json(ready)
            except (FileNotFoundError, PermissionError, ValueError):
                time.sleep(0.1)
                continue
            if state.get('errorType'):
                raise CodedError(broker_init(state), broker_detail(state))
            if state.get('ready'):
                pid = state.get('pid')
                self.pid = pid if isinstance(pid, int) and not isinstance(pid, bool) and pid > 0 else None
                try:
                    raw = open('\\\\.\\pipe\\' + self.pipe_name, 'r+b', buffering=0)
                except OSError as e:
                    raise CodedError('xbox_broker_failed', 'Could not open the broker pipe (%s)%s'
                                     % (link_kind(e), self.loss_note())) from None
                self.stream = io.BufferedRWPair(raw, raw, 65536)
                if ((self.target['xuid'] and state.get('xuid') != self.target['xuid']) or not state.get('server_profile_verified')
                        or not re.fullmatch(r'\d{1,20}', str(state.get('xuid', '')))):
                    raise CodedError('xbox_account_changed', 'Native broker account/profile mismatch')
                self.target['xuid'] = state['xuid']
                self.state = state
                self.used = time.monotonic()
                return
            time.sleep(0.1)
        raise CodedError('xbox_broker_timeout', 'Native broker startup timed out')

    def exchange(self, payload):
        if self.stream is None:
            raise ToolError('Native broker connection is closed')
        raw = json.dumps(payload, ensure_ascii=True, separators=(',', ':')).encode() + b'\n'
        try:
            self.stream.write(raw)
            self.stream.flush()
        except (OSError, ValueError) as exc:
            raise LinkLost(link_kind(exc) + self.loss_note(), sent=False) from None
        try:
            line = self.stream.readline()
        except (OSError, ValueError) as exc:
            raise LinkLost(link_kind(exc) + self.loss_note(), sent=True) from None
        if not line:
            raise LinkLost('the broker closed the pipe' + self.loss_note(), sent=True)
        try:
            result = json.loads(line)
        except ValueError:
            raise LinkLost('an unreadable answer', sent=True) from None
        self.used = time.monotonic()
        if result.get('native_error'):
            extra = ''.join(' [%s %s]' % (name, re.sub(r'[^A-Za-z0-9-]', '', str(result[key]))[:40])
                            for key, name in (('web_status', 'web'), ('socket_error', 'socket')) if result.get(key) not in (None, ''))
            raise ToolError('Native request failed: ' + str(result.get('hresult')) + ' / ' +
                            str(result.get('stage')) + ' / ' + str(result.get('native_error')) + ' / ' +
                            str(result.get('diagnostic', '')) + extra)
        return result

    def loss_note(self):
        parts = []
        used = getattr(self, 'used', None)
        if used is not None:
            parts.append('unused for %d s' % max(0, time.monotonic() - used))
        job, pid = getattr(self, 'job', None), getattr(self, 'pid', None)

        def finished():
            try:
                state = read_json(Path(job) / 'state.json') if job is not None else None
            except (OSError, ValueError):
                return None
            return state if isinstance(state, dict) and state.get('complete') else None
        state, proc = finished(), None
        if state is None:
            proc = process_state(pid)
            if proc == 'running':
                time.sleep(LOSS_GRACE)
                state = finished()
                proc = process_state(pid) if state is None else None
        if state is not None:
            what = ' '.join(re.sub(r'[^A-Za-z0-9.]', '', str(state[k]))[:80] for k in ('errorType', 'hresult') if state.get(k))
            line = re.sub(r'[^0-9]', '', str(state.get('errorLine') or ''))[:6]
            if line:
                what += ' at line ' + line
            parts.append('the broker ended itself' + (' (%s)' % what.strip() if what.strip() else ', with no error'))
        elif PROCESS_WORDS.get(proc):
            parts.append(PROCESS_WORDS[proc])
        return ''.join('; ' + p for p in parts)

    def close(self):
        if self.stream:
            try:
                self.exchange({'command': 'close'})
            except (OSError, ValueError, ToolError):
                pass
            try:
                self.stream.close()
            except (OSError, ValueError):
                pass
            self.stream = None
        self.dropped = False
        if getattr(self, 'job', None) is not None:
            shutil.rmtree(self.job, ignore_errors=True)

class NativeIdentity:
    strategy = 'native'
    signer = None
    native_signing = True
    sandbox = 'RETAIL'
    relying_party = 'http://xboxlive.com'
    device_present = None

    def __init__(self, broker):
        self.broker = broker
        self.xuid = broker.target['xuid']
        self.token = self

    def validate(self):
        if (self.broker.stream is None and not getattr(self.broker, 'dropped', False)) \
                or not self.broker.state.get('server_profile_verified'):
            raise ToolError('Native broker session is not authenticated')

    def authorization_header(self):
        return 'NativeBroker-PerRequest-Credentials'

    def summary(self):
        self.validate()
        return {'xuid': self.xuid, 'gamertag': self.broker.state.get('gamertag'), 'strategy': 'native',
                'server_profile_verified': True, 'signature': True, 'sandbox': self.sandbox,
                'device_present': None, 'credential_source': 'current Windows Xbox app native broker'}
