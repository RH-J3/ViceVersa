# Copyright (C) 2026 LotteWS. GNU GPL v3; see LICENSE.
import errno
import re
import socket
import ssl

from .common import ToolError

class CodedError(ToolError):
    def __init__(self, code, detail=''):
        super().__init__(detail or code)
        self.code, self.detail = code, detail

BROKER_REASONS = {
    'No Xbox app account is signed in': 'xbox_signed_out',
    'Native server profile verification failed': 'xbox_profile_check_failed',
    'Selected Xbox app account mismatch': 'xbox_account_changed',
    'Native profile identity mismatch': 'xbox_account_changed',
    'Native authentication timed out': 'xbox_broker_timeout',
}

MISSING_PARTS = ('TypeLoadException', 'FileNotFoundException', 'FileLoadException', 'TypeInitializationException',
                 'MissingMethodException', 'BadImageFormatException')
MISSING_HRESULTS = {'0x80040154', '0x80004002', '0x80070002', '0x80073CF3', '0x80073D19'}
SIGNED_OUT_HRESULTS = {'0x8015DC09', '0x8015DC0A', '0x8015DC12', '0x8015DC13', '0x89235172', '0x89235175', '0x800704C7'}

LOCK_CODES = {'2019'}
LOCK_TEXT = re.compile(r'(?i)locked by another client|\bAcquireLock: HTTP 409\b')
TIMEOUT_TYPES = ('TaskCanceledException', 'TimeoutException', 'OperationCanceledException', 'TimeoutError', 'timeout')
TIMEOUT_HRESULTS = {'0x80072EE2', '0x8013153B', '0x80131505', '0x800705B4', '0x8007274C'}
TIMEOUT_TEXT = re.compile(r'(?i)timed out|time-?out|task was canceled|operation was canceled')

NET_CODES = {
    'link': 'xbox_broker_closed',
    'unreachable': 'xbox_network',
    'dropped': 'xbox_connection_dropped',
    'timeout': 'xbox_cloud_timeout',
    'signin': 'xbox_signin_expired',
}
NET_WHAT = {
    'link': 'lost the link to the Xbox app on this PC',
    'unreachable': 'could not connect to Xbox cloud storage',
    'dropped': 'the connection to Xbox cloud storage dropped',
    'timeout': 'no answer from Xbox cloud storage in time',
    'signin': 'the Xbox app gave no sign-in for the request',
}
UNREACHABLE_ERRNOS = {10050, 10051, 10061, 10064, 10065, 11001, 11002, 11003, 11004} | {
    getattr(errno, n) for n in ('ENETDOWN', 'ENETUNREACH', 'ECONNREFUSED', 'EHOSTDOWN', 'EHOSTUNREACH') if hasattr(errno, n)}
DROPPED_ERRNOS = {10053, 10054, 10058} | {
    getattr(errno, n) for n in ('ECONNRESET', 'ECONNABORTED', 'EPIPE', 'ESHUTDOWN') if hasattr(errno, n)}
TIMEOUT_ERRNOS = {10060, errno.ETIMEDOUT}
UNREACHABLE_WEB = {'NameResolutionFailure', 'ConnectFailure', 'ProxyNameResolutionFailure', 'SecureChannelFailure', 'TrustFailure'}
DROPPED_WEB = {'ConnectionClosed', 'ReceiveFailure', 'SendFailure', 'KeepAliveFailure', 'PipelineFailure'}
UNREACHABLE_HRESULTS = {'0x80072EE7', '0x80072EFD', '0x80072F7D', '0x80072F8F', '0x80072AF9', '0x8007274D', '0x80072751'}
DROPPED_HRESULTS = {'0x80072EFE', '0x80072EFF', '0x80072745', '0x80072746'}
UNREACHABLE_TEXT = re.compile(r'(?i)could not be resolved|no such host|unable to connect|actively refused|'
                              r'no connection could be made|network is unreachable|host is unreachable|secure channel|trust relationship')

class NetFailure(CodedError):
    def __init__(self, kind, stage, detail, tries, note=''):
        self.kind, self.stage, self.tries = kind, stage, tries
        text = '%s: %s (%s); %d %s' % (stage, NET_WHAT[kind], detail, tries, 'try' if tries == 1 else 'tries')
        super().__init__(NET_CODES[kind], text + (', ' + note if note else ''))

def native_parts(text):
    if not text.startswith('Native request failed'):
        return None
    parts = [p.strip() for p in text[len('Native request failed:'):].split(' / ', 3)] + ['', '', '', '']
    web = re.search(r'\[web ([A-Za-z0-9-]+)\]', text)
    sock = re.search(r'\[socket (-?\d+)\]', text)
    return {'hresult': parts[0].upper().replace('0X', '0x'), 'stage': parts[1], 'type': parts[2].rsplit('.', 1)[-1],
            'message': parts[3], 'web': web.group(1) if web else '', 'socket': int(sock.group(1)) if sock else None}

def native_kind(text):
    p = native_parts(text)
    if not p:
        return None
    if p['stage'] == 'GetNativeCredentials':
        return 'signin'
    if p['stage'] != 'HttpSend':
        return None
    if timed_out(text) or p['socket'] in TIMEOUT_ERRNOS or p['web'] == 'Timeout':
        return 'timeout'
    if p['socket'] in UNREACHABLE_ERRNOS or p['web'] in UNREACHABLE_WEB or p['hresult'] in UNREACHABLE_HRESULTS \
            or UNREACHABLE_TEXT.search(p['message']):
        return 'unreachable'
    return 'dropped'

def socket_kind(exc):
    inner = getattr(exc, 'reason', None)
    inner = inner if isinstance(inner, BaseException) else exc
    number = getattr(inner, 'winerror', None) or getattr(inner, 'errno', None)
    if isinstance(inner, TimeoutError) or isinstance(exc, TimeoutError) or number in TIMEOUT_ERRNOS \
            or str(getattr(exc, 'reason', '') or '').strip().lower() == 'timed out':
        return 'timeout'
    if isinstance(inner, ssl.SSLEOFError):
        return 'dropped'
    if isinstance(inner, (socket.gaierror, ConnectionRefusedError, ssl.SSLError)) or number in UNREACHABLE_ERRNOS:
        return 'unreachable'
    return 'dropped'

CHANGED = ('Cloud save changed since download', 'Concurrent cloud modification', 'Cloud changed while preparing',
           'Container changed while downloading', 'Container index changed during backup')

def broker_init(state):
    reason = str(state.get('reason') or '')
    if reason == 'Native server profile verification failed':
        try:
            status = int(state.get('profileStatus'))
        except (TypeError, ValueError):
            status = 0
        if status == 429 or 500 <= status <= 599:
            return 'xbox_service_busy'
    if reason in BROKER_REASONS:
        return BROKER_REASONS[reason]
    kind = str(state.get('errorType') or '').rsplit('.', 1)[-1]
    hresult = str(state.get('hresult') or '').upper().replace('0X', '0x')
    if kind in MISSING_PARTS or hresult in MISSING_HRESULTS:
        return 'xbox_gaming_services'
    if hresult in SIGNED_OUT_HRESULTS:
        return 'xbox_signed_out'
    if state.get('stage') == 'ProfileCheck':
        if state.get('requestStage') == 'GetNativeCredentials':
            return 'xbox_signin_expired'
        if state.get('requestStage') == 'HttpSend':
            return 'xbox_cloud_timeout' if kind in TIMEOUT_TYPES or hresult in TIMEOUT_HRESULTS else 'xbox_network'
    return 'xbox_broker_failed'

def arch_summary(arch):
    if not isinstance(arch, dict):
        return ''
    def clean(v, n=80):
        return re.sub(r'[^A-Za-z0-9 .:_()+/-]', '', str(v))[:n]
    parts = []
    if arch.get('process'):
        parts.append('broker ' + clean(arch['process']))
    if arch.get('os'):
        parts.append('OS ' + clean(arch['os']))
    if arch.get('hostMachine'):
        parts.append('powershell.exe ' + clean(arch['hostMachine']))
    if arch.get('powershell'):
        parts.append('PS ' + clean(arch['powershell'], 20))
    libs = arch.get('libraries')
    if isinstance(libs, str):
        libs = [libs]
    if isinstance(libs, list) and libs:
        parts.append('libraries ' + ', '.join(clean(x, 60) for x in libs[:6]))
    elif libs is not None:
        parts.append('no sign-in library found')
    return 'arch: ' + '; '.join(parts) if parts else ''

def broker_detail(state):
    parts = [str(state.get('hresult')), str(state.get('errorType'))]
    if state.get('reason'):
        parts.append(str(state['reason']))
    if state.get('profileStatus') is not None:
        parts.append('HTTP ' + str(state['profileStatus']))
    if state.get('profileXErr'):
        parts.append('x-err ' + str(state['profileXErr']))
    if state.get('profileAttempts'):
        parts.append('tries ' + str(state['profileAttempts']) + (' (new token)' if state.get('forceRefresh') else ''))
    where = [str(state['stage'])] if state.get('stage') else []
    if state.get('requestStage') and not state.get('reason'):
        where.append(str(state['requestStage']))
    if state.get('errorLine'):
        where.append('line ' + str(state['errorLine']))
    if where:
        parts.append(' '.join(where))
    if state.get('languageMode') and state['languageMode'] != 'FullLanguage':
        parts.append('PowerShell ' + str(state['languageMode']))
    summary = arch_summary(state.get('arch'))
    if summary:
        parts.append(summary)
    return 'Native broker initialization failed: ' + ' / '.join(parts)

def timed_out(text):
    if text.startswith('Native request failed'):
        parts = [p.strip() for p in text[len('Native request failed:'):].split(' / ', 3)]
        hresult = parts[0].upper().replace('0X', '0x') if parts else ''
        kind = parts[2].rsplit('.', 1)[-1] if len(parts) > 2 else ''
        return hresult in TIMEOUT_HRESULTS or kind in TIMEOUT_TYPES or bool(TIMEOUT_TEXT.search(parts[3] if len(parts) > 3 else ''))
    m = re.search(r'network failure \(([^)]*)\)', text)
    return bool(m) and (bool(TIMEOUT_TEXT.search(m.group(1))) or any(t in re.split(r'[^A-Za-z]+', m.group(1)) for t in TIMEOUT_TYPES))

def locked(exc, text, status):
    if str(status) != '409':
        return False
    m = re.search(r'\bservice code=(\d+)', text)
    return (getattr(exc, 'stage', None) == 'AcquireLock' or str(getattr(exc, 'code', None)) in LOCK_CODES
            or bool(LOCK_TEXT.search(text)) or bool(m and m.group(1) in LOCK_CODES))

def lock_refusal(exc):
    status = getattr(exc, 'status', None)
    return status is not None and locked(exc, str(exc), status)

def from_status(status):
    status = int(status)
    if status in (401, 403):
        return 'xbox_cloud_denied'
    if status == 404:
        return 'xbox_cloud_not_found'
    if status in (409, 412):
        return 'xbox_cloud_changed'
    if status == 429 or 500 <= status <= 599:
        return 'xbox_service_busy'
    return None

def classify(exc):
    if isinstance(exc, CodedError):
        return exc.code, exc.detail
    text = str(exc)
    if re.fullmatch(r'xbox_[a-z_]+|busy', text):
        return text, ''
    status = getattr(exc, 'status', None)
    if status is None:
        m = re.search(r'\bHTTP (\d{3})\b', text)
        status = m and m.group(1)
    if status and locked(exc, text, status):
        waited = getattr(exc, 'lock_waited', 0) or 0
        if waited >= 60:
            text += ' (still locked after waiting %d min)' % (waited // 60)
        return 'xbox_cloud_locked', text
    code = from_status(status) if status else None
    if code:
        return code, text
    if 'network failure' in text:
        return ('xbox_cloud_timeout' if timed_out(text) else 'xbox_network'), text
    if any(s in text for s in CHANGED):
        return 'xbox_cloud_changed', text
    if text.startswith('Native request failed'):
        if '/ GetNativeCredentials /' in text:
            return 'xbox_signin_expired', text
        if '/ HttpSend /' in text:
            return NET_CODES[native_kind(text) or 'dropped'], text
    if text.startswith(('Native broker disconnected', 'Native broker connection is closed',
                        'Native broker session is not authenticated')):
        return 'xbox_broker_closed', text
    return 'xbox_cloud_failed', text
