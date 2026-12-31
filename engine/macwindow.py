# Save Garage - Copyright (C) 2026 CoreyLyu76 (gta6-save-editor) and NotHGM - GNU GPL v3; NotHGM's parts also carry
# the additional terms in NOTICE. See LICENSE.
import json, os, sys, time, threading, urllib.request

def _open_logfile():
    try:
        d = os.path.join(os.path.expanduser('~'), 'Library', 'Logs', 'SaveGarage')
        os.makedirs(d, exist_ok=True)
        return open(os.path.join(d, 'native-window.log'), 'a', encoding='utf-8')
    except Exception:
        return None

_LOG = _open_logfile()

def _say(msg):
    line = 'native window: ' + msg
    try:
        print(line, flush=True)
    except Exception:
        pass
    if _LOG is not None:
        try:
            _LOG.write(time.strftime('%Y-%m-%d %H:%M:%S ') + line + '\n')
            _LOG.flush()
        except Exception:
            pass

def _answers(port, timeout=3):
    try:
        op = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with op.open('http://127.0.0.1:%d/api/state' % port, timeout=timeout) as r:
            return 'titles' in json.loads(r.read().decode('utf-8'))
    except Exception:
        return False

def _wait_for_server(port, timeout=60, engine=None):
    deadline = time.time() + timeout
    while time.time() < deadline:
        alive = engine is None or engine.is_alive()
        if _answers(port):
            return True
        if not alive:
            return False
        time.sleep(0.3)
    return False

SLOW_COPY = 15

def _pick_port(port):
    import bootstrap
    if os.environ.get('SAVEGARAGE_PORT') or bootstrap.port_free('127.0.0.1', port) or _wait_for_server(port, SLOW_COPY):
        return port
    near = range(port + 1, port + 17)
    busy = [p for p in near if not bootstrap.port_free('127.0.0.1', p)]
    got = next((p for p in busy if _answers(p)), None) or next((p for p in near if p not in busy), None)
    if not got:
        return port
    _say('port %d is taken and does not answer; using port %d' % (port, got))
    os.environ['SAVEGARAGE_PORT'] = str(got)
    return got

def run(port):
    import webview
    port = _pick_port(port)
    os.environ['SAVEGARAGE_NO_BROWSER'] = '1'
    import app
    engine = threading.Thread(target=app.main, name='engine', daemon=True)
    engine.start()
    url = 'http://127.0.0.1:%d/' % port
    if _wait_for_server(port, engine=engine):
        _say('server up')
    elif not engine.is_alive():
        os.environ.pop('SAVEGARAGE_NO_BROWSER', None)
        raise RuntimeError('the engine stopped before it answered')
    else:
        _say('server did not answer /api/state in time; opening the window anyway')
    window = webview.create_window('Save Garage', url, width=1180, height=820, min_size=(900, 640))
    _say('created')

    def _loaded():
        _say('page loaded')
    try:
        window.events.loaded += _loaded
    except Exception:
        pass
    webview.start()
    _say('window closed')
    os._exit(0)
