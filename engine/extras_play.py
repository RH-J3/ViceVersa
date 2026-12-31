# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import extras_challenge
import extras_replay
import extras_vault
import featurelib as fl
import savedit

KEPT = 20

def _slot(app, name):
    slot = app.slot_by_file(name) if app.STATE.get('session') and isinstance(name, str) else None
    if slot is None:
        raise fl.FeatureError('no_slot')
    return slot

def _bytes(app, name):
    return app.written_path(_slot(app, name))[0].read_bytes()

def _story(app, slot):
    path = app.written_path(slot)[0]
    return app.cached(('extras-story', str(path), path.stat().st_mtime_ns), lambda: extras_replay.story(path.read_bytes()))

def _points(app, _body):
    slots = sorted((s for s in app.ready_slots() if s['file'] != savedit.AUTOSAVE_FILE and s.get('inner') != 'SARC0015'), key=lambda s: s.get('savedAt') or '')
    told = [(s['file'], _story(app, s)) for s in slots]
    saves = [{'id': f, 'done': st['done'], 'when': n} for n, (f, st) in enumerate(told, 1) if st]
    try:
        kept = [b['id'] for b in app.xbox_cloud().history()['backups'] if not b['open']][:KEPT] if app.STATE.get('xboxCloudSession') else []
    except Exception:
        kept = []
    ids = {m['id'] for m in extras_replay.MAIN}
    main = max(saves, key=lambda s: (len(ids & set(s['done'])), s['when']), default={'id': None, 'done': []})
    return {'points': extras_replay.points(saves), 'main': main['id'], 'done': main['done'], 'kept': kept}

def _kept(app, body):
    b = next((x for x in app.xbox_cloud().history()['backups'] if x['id'] == body.get('backup')), None)
    if b is None:
        raise fl.FeatureError('xbox_no_such_backup')
    out = []
    for s in b['saves']:
        def look(c=s['container']):
            try:
                return extras_replay.story(extras_vault.kept_save(app, b['id'], c))
            except Exception:
                return None
        st = app.cached(('extras-kept', b['id'], s['container']), look)
        if st:
            out.append({'title': s['title'], 'savedAt': s['savedAt'] or s['cloudAt'], 'done': st['done']})
    return {'backup': b['id'], 'createdAt': b['createdAt'], 'saves': out}

def _plan(app, body):
    main, older = _bytes(app, body.get('main')), app.slot_bytes(_slot(app, body.get('file')))
    return extras_replay.plan(main, older, body.get('parts') or extras_replay.PARTS)

def _told(app, body, challenge):
    s = challenge['start']
    return {'code': extras_challenge.encode(challenge), 'challenge': challenge, 'hasStart': any(v is not None for v in s.values()),
            'steps': extras_challenge.shown(app.slot_bytes(_slot(app, body['file'])), challenge) if body.get('file') else []}

DO = {'story': _points, 'kept': _kept, 'plan': _plan,
      'code': lambda app, body: _told(app, body, extras_challenge.checked(body.get('challenge'))),
      'open': lambda app, body: _told(app, body, extras_challenge.decode(body.get('code'))),
      'begin': lambda app, body: {'counts': extras_challenge.counts(_bytes(app, body.get('file')))},
      'judge': lambda app, body: extras_challenge.judge(extras_challenge.decode(body.get('code')), body.get('counts'),
                                                        extras_challenge.counts(_bytes(app, body.get('file'))))}

def answer(app, body):
    fn = DO.get(body.get('do')) if isinstance(body, dict) and isinstance(body.get('do'), str) else None
    try:
        if fn is None:
            raise fl.FeatureError('bad_request')
        return fn(app, body)
    except fl.FeatureError as e:
        return {'refused': str(e)}
