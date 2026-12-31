# Copyright (C) 2026 LotteWS. GNU GPL v3; see LICENSE.
import atexit
import base64
import copy
import io
import json
from datetime import datetime, timezone
import math
import os
from pathlib import Path
import re
import subprocess
import sys
import time
from os import environ as _environ
import uuid
import zipfile

from . import backup, discovery, errors, uploads, workspaces
from .common import GTA6_TITLE_ID, ToolError, read_json, require_gta6, safe_file, sha

gta_vi = discovery.gta_vi_name
XBOX_APP = r'shell:AppsFolder\Microsoft.GamingApp_8wekyb3d8bbwe!Microsoft.Xbox.App'

BASE_DIR = 'xbox-base'
STAMP_RE = re.compile(r'[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{2}-[0-9]{2}-[0-9]{2}_[0-9]{6}')
OP_RE = re.compile(r'[0-9a-f]{32}')
KEPT_ID_RE = re.compile(r'd-(%s)|t-(%s)' % (STAMP_RE.pattern, OP_RE.pattern))
KEPT_MAX = 200
BACKUP_DIALOG_SECONDS = 180

def cloud_time(value):
    if not isinstance(value, str) or not value:
        return None
    try:
        t = datetime.fromisoformat(value.replace('Z', '+00:00'))
    except ValueError:
        return None
    return (t if t.tzinfo else t.replace(tzinfo=timezone.utc)).astimezone(timezone.utc).isoformat()

def stamp():
    return datetime.now().astimezone().strftime('%Y-%m-%d_%H-%M-%S_%f')

def open_in_file_manager(path):
    path = str(path)
    opener = getattr(os, 'startfile', None)
    if opener is not None:
        opener(path)
        return
    cmd = ['open', path] if sys.platform == 'darwin' else ['xdg-open', path]
    subprocess.run(cmd, check=True, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

class Controller:
    def __init__(self, app):
        self.app = app
        self.root = app.DATA / 'xbox-cloud'
        self.broker = self.storage = None
        self.identity = None
        self.games = []
        self.found = {}
        self.others = 0
        self.target = None
        self.session = None
        self.signin_code = None
        self.batch = None
        self.saves = []
        self.editor = None
        self.exported = None
        self.transfer = None
        self.restore_point = None
        self.restored = False
        self.sent = False
        self._pending = None
        self._hashes = {}
        self._kept = {}
        atexit.register(self.close)
        try:
            self.restore_last()
        except Exception:
            pass

    def close(self):
        if self.storage:
            self.storage.http.close()
        elif self.broker:
            self.broker.close()
        self.storage = self.broker = None

    def route(self):
        wanted = _environ.get('VV_XBOX_SIGNIN', '').strip().lower()
        if wanted == 'microsoft' or (wanted != 'xbox-app' and sys.platform == 'darwin'):
            return 'microsoft'
        return 'xbox-app'

    def supported(self):
        return os.name == 'nt' or self.route() == 'microsoft'

    def public(self):
        with self.app.LOCK:
            return {'supported': self.supported(), 'route': self.route(), 'canSend': self.route() == 'xbox-app', 'signin': copy.deepcopy(self.signin_code),
                    'experimental': True, 'tested': False, 'identity': self.identity,
                    'games': [{'id': g['id'], 'name': g['name'], 'inHistory': bool(g.get('inHistory'))} for g in self.games],
                    'otherDownloads': self.others if self.batch is None else 0,
                    'connected': self.storage is not None, 'batch': self.batch.name if self.batch else None,
                    'folder': str(self.batch) if self.batch else None, 'backupFolder': str(self.exported) if self.exported else None,
                    'saves': sorted(
                        [{k: v for k, v in s.items() if k in ('container', 'slot', 'title', 'percent', 'savedAt', 'cloudAt', 'replaced')} for s in self.saves],
                        key=lambda s: s.get('savedAt') or '', reverse=True),
                    'restored': bool(self.batch and self.restored),
                    'editorActive': bool(self.batch and self.app.STATE.get('xboxCloudSession') == self.batch.name),
                    'keys': self.app.xbox_keys() is not None,
                    'transfer': copy.deepcopy(self.transfer), 'canRestore': self.restore_point is not None,
                    'pending': len(self.pending()), 'sent': bool(self.batch and self.sent)}

    def _read(self, path):
        st = path.stat()
        raw = path.read_bytes()
        self._hashes[path] = (st.st_size, st.st_mtime_ns, sha(raw))
        return raw

    def _write(self, path, raw):
        self._hashes.pop(path, None)
        path.write_bytes(raw)
        st = path.stat()
        if st.st_size == len(raw):
            self._hashes[path] = (st.st_size, st.st_mtime_ns, sha(raw))

    def _hash(self, path):
        st = path.stat()
        known = self._hashes.get(path)
        if not known or known[:2] != (st.st_size, st.st_mtime_ns):
            self._read(path)
            known = self._hashes[path]
        return known[2]

    def broker_for(self, target=None):
        if self.route() == 'microsoft':
            from .msa_broker import MicrosoftBroker
            if self.session is None or not self.session.signed_in():
                raise errors.CodedError('xbox_signin_expired', 'no Microsoft sign-in in this session; sign in again')
            return MicrosoftBroker(target, session=self.session)
        from . import native_bridge
        return native_bridge.start(target, data_dir=self.root, scripts_dir=Path(__file__).parent / 'windows', log=self.app.log)

    def microsoft_sign_in(self):
        from .msa_broker import MicrosoftSignIn
        if self.session is not None:
            self.session.forget()
        self.session = None
        session = MicrosoftSignIn()
        prompt = session.start()
        with self.app.LOCK:
            self.signin_code = {'code': prompt['code'], 'url': prompt['url'],
                                'expiresAt': time.time() + prompt['expiresIn']}
        self.app.stage('xbox_signin_code')
        try:
            session.wait(cancelled=self.app.CANCEL.is_set)
        finally:
            with self.app.LOCK:
                self.signin_code = None
        self.session = session
        self.app.log('Xbox sign-in: Microsoft sign-in by code done')

    def sign_in(self):
        self.leave_editor()
        self.close()
        self.identity = self.target = None
        self.games = []
        self.found = {}
        self.batch = self.editor = self.exported = self.restore_point = self.transfer = None
        self.saves = []
        self.restored = self.sent = False
        if self.route() == 'microsoft':
            self.microsoft_sign_in()
        self.app.stage('xbox_signing_in')
        broker = self.broker_for()
        try:
            found = {}
            games = [g for g in discovery.discover(broker, found) if g['ready'] and g['id'] == GTA6_TITLE_ID]
            self.identity = {'gamertag': broker.state.get('gamertag', ''), 'xuid': broker.state['xuid']}
            self.games, self.found = games, found
        finally:
            broker.close()
        self.app.log('Xbox sign-in: ' + discovery.summary(self.found, self.identity['gamertag']))
        self.restore_last(self.identity['xuid'])
        self.app.stage('xbox_account_ready')

    def confirm(self, title_id):
        from .native_bridge import NativeIdentity
        from .storage import Storage
        from .transport import Transport
        from .transport import ServiceError
        game = next((g for g in self.games if g['id'] == title_id), None)
        if not game or not self.identity:
            raise errors.CodedError('xbox_game_missing', 'reason not_checked: no Xbox account was checked for GTA VI in '
                                    'this session' if not self.identity else 'reason not_offered: title %s' % title_id[:12])
        require_gta6(game['target'])
        self.close()
        self.app.stage('xbox_connecting')
        self.app.log('Xbox sign-in: ' + discovery.summary(self.found, self.identity.get('gamertag', '')))
        broker = self.broker_for(game['target'])
        try:
            identity = NativeIdentity(broker)
            storage = Storage(Transport(broker, log=self.app.log), identity, game['target'], lock_file=self.root / 'locks.json')
            try:
                containers, _ = storage.list_containers()
            except ServiceError as e:
                if e.status != 404:
                    raise
                containers = None
            if not containers:
                raise self.no_saves(game, 'HTTP 404' if containers is None else 'no saves (HTTP 200)')
        except Exception:
            broker.close()
            raise
        self.broker, self.storage, self.target = broker, storage, game['target']
        self.app.stage('xbox_connected')

    def no_saves(self, game, cloud):
        listed = bool(game.get('inHistory'))
        code, reason = ('xbox_cloud_not_found', 'cloud_empty') if listed else ('xbox_game_not_played', 'not_in_history')
        tag = (self.identity or {}).get('gamertag', '')
        detail = 'reason %s; cloud: %s; %s' % (reason, cloud, discovery.summary(self.found, tag))
        return errors.CodedError(code, detail)

    def require_connection(self):
        if not self.storage:
            raise ToolError('xbox_not_connected')
        self.storage.identity.validate()

    def download(self):
        self.require_connection()
        self.leave_editor()
        self.app.stage('xbox_downloading')
        folder = self.root / 'downloads' / stamp()
        b = backup.backup(self.storage, folder)
        w = workspaces.create(folder)
        self.batch, self.saves, self.editor = folder, self.story_saves(folder, b, w), None
        self.exported = self.transfer = self.restore_point = None
        self.restored = self.sent = False
        self.app.stage('xbox_downloaded')

    def story_saves(self, folder, b, w):
        saves = []
        X = self.app.xboxsave
        for c in b['containers']:
            atoms = {a['name']: a for a in c['atoms']}
            if X.BLOB_DATA not in atoms or X.BLOB_HEADER not in atoms:
                continue
            raw = self._read(safe_file(folder, atoms[X.BLOB_DATA]['path']))
            try:
                h = X.parse_header(raw)
                X.check_story_header(h, len(raw))
            except X.XboxSaveError:
                continue
            name = c['container'].get('fileName')
            if h.version != X.XBOX or not h.checksum_ok:
                self.app.log('Xbox download: story save %s (slot %s) left out of the list: ASAV version %d, checksum %s'
                             % (name, h.slot, h.version, 'ok' if h.checksum_ok else 'bad'))
                continue
            try:
                expected_header = X.save_game_header(raw)
            except X.XboxSaveError as e:
                self.app.log('Xbox download: story save %s (slot %s) left out of the list: %s'
                             % (name, h.slot, e.detail or e.code))
                continue
            if safe_file(folder, atoms[X.BLOB_HEADER]['path']).read_bytes() != expected_header:
                self.app.log('Xbox download: story save %s (slot %s) left out of the list: its stored Save Game Header '
                             'does not match the save data (a game update may have changed the header)' % (name, h.slot))
                continue
            files = next(x['files'] for x in w['containers'] if x['name'] == c['container']['fileName'])
            save = {'container': c['container']['fileName'], 'slot': h.slot,
                    'original': atoms[X.BLOB_DATA]['path'],
                    'dataPath': next(x['path'] for x in files if x['name'] == X.BLOB_DATA),
                    'headerPath': next(x['path'] for x in files if x['name'] == X.BLOB_HEADER),
                    'cloudAt': cloud_time(c['container'].get('clientFileTime')), 'replaced': None}
            shown = h
            try:
                edited = self._read(safe_file(folder, save['dataPath']))
                if edited != raw:
                    eh = X.parse_header(edited)
                    X.check_story_header(eh, len(edited))
                    shown = eh
                    save['replaced'] = read_json(folder / 'placed.json').get(save['container']) if (folder / 'placed.json').is_file() else None
            except (OSError, ValueError, X.XboxSaveError, ToolError):
                pass
            self.show(save, shown)
            saves.append(save)
        self.own_slots(saves)
        return saves

    def own_slots(self, saves):
        taken = [s['slot'] for s in saves]
        for s in saves:
            m = re.match(r'(SARC[0-9]{4})(?![0-9])', s['container'])
            if m and taken.count(s['slot']) > 1 and m.group(1) not in taken:
                self.app.log('Xbox download: the story save in %s names slot %s, as another one does: shown as slot %s'
                             % (s['container'], s['slot'], m.group(1)))
                taken.remove(s['slot'])
                taken.append(m.group(1))
                s['slot'] = m.group(1)

    @staticmethod
    def show(save, h):
        save.update(title=h.title, percent=round(h.percent, 2) if math.isfinite(h.percent) else None,
                    savedAt=datetime.fromtimestamp(h.time, timezone.utc).isoformat())

    def restore_last(self, xuid=None):
        if self.batch is not None:
            return
        self.others = 0
        root = self.root / 'downloads'
        try:
            folders = sorted((p for p in root.iterdir() if STAMP_RE.fullmatch(p.name) and p.is_dir()), reverse=True)
        except OSError:
            return
        for folder in folders:
            try:
                w, b = workspaces.load(folder)
                if xuid is not None and str(b['target'].get('xuid')) != str(xuid):
                    self.others += 1
                    continue
                saves = self.story_saves(folder, b, w)
            except (OSError, ValueError, KeyError, TypeError, ToolError, self.app.xboxsave.XboxSaveError):
                continue
            self.batch, self.saves, self.editor, self.restored = folder, saves, None, True
            self.exported = self.transfer = self.restore_point = None
            self.sent = (folder / 'sent.json').is_file()
            return

    def leave_editor(self):
        if self.app.STATE.get('xboxCloudSession'):
            self.editor = {k: self.app.STATE.get(k) for k in self.app.SESSION_FIELDS}
            self.app.STATE.update(self.app.LOCAL_PREVIOUS, localEdit=False)
            self.app.STATE.pop('xboxCloudSession', None)
            self.app.LOCAL_PREVIOUS.clear()
            self.app.CACHE.clear()

    def open_editor(self, fetch_keys=False):
        if not self.batch or not self.saves:
            raise ToolError('xbox_no_story_saves')
        if self.app.STATE.get('xboxCloudSession') == self.batch.name:
            return
        if self.app.STATE.get('localEdit'):
            raise ToolError('busy')
        if self.editor:
            self.app.LOCAL_PREVIOUS.update({k: self.app.STATE.get(k) for k in self.app.SESSION_FIELDS})
            self.app.STATE.update(self.editor, localEdit=True, xboxCloudSession=self.batch.name)
            self.app.CACHE.clear()
            return
        keys = self.app.xbox_keys()
        if keys is None and fetch_keys:
            self.app.xbox_fetch_keys()
            keys = self.app.xbox_keys()
        if keys is None:
            raise ToolError('xbox_keys_missing')
        decoded = []
        for save in self.saves:
            try:
                raw = safe_file(self.batch, save['dataPath']).read_bytes()
            except OSError:
                raise errors.CodedError('xbox_save_file_missing',
                                        '%s (%s): %s' % (save['slot'], save.get('title') or '', save['dataPath'])) from None
            try:
                jsav, _ = self.app.xboxsave.decode(raw, keys)
            except self.app.xboxsave.XboxSaveError as e:
                raise self.app.xboxsave.XboxSaveError(e.code, '%s (%s): %s' % (save['slot'], save.get('title') or '', e.detail)) from None
            self.app.validate_recovery(jsav)
            decoded.append((save, jsav))
        if len({s['slot'] for s, _ in decoded}) != len(decoded):
            raise ToolError('xbox_slot_mismatch')
        first, jsav = decoded[0]
        xuid = self.note_owner()
        self.app.open_decrypted(first['slot'], jsav, first['title'], saved_at=first['savedAt'], in_job=True)
        session = Path(self.app.STATE['session'])
        slots = []
        for save, jsav in decoded:
            name = 'sdimg_SAVEDATA' + save['slot']
            folder = session / 'dec' / name
            folder.mkdir(parents=True, exist_ok=True)
            (folder / save['slot']).write_bytes(jsav)
            slot = self.app.read_slot(name, folder, standalone=True)
            slot.update(subtitle=save['title'], savedAt=save['savedAt'], percent=save['percent'],
                        xboxContainer=save['container'],
                        noteKey=self.app.slotnotes.key_for('xbox', xuid, save['slot']) if xuid else
                        self.app.slotnotes.key_for('file', 'xbox/' + self.batch.name, save['slot']))
            slots.append(slot)
            base = session / BASE_DIR
            base.mkdir(exist_ok=True)
            (base / save['slot']).write_bytes(safe_file(self.batch, save['dataPath']).read_bytes())
        self.app.STATE.update(slots=slots, fileCount=len(slots), xboxCloudSession=self.batch.name)
        self.editor = {k: self.app.STATE.get(k) for k in self.app.SESSION_FIELDS}
        self.app.stage('xbox_editor_ready')

    def note_owner(self):
        try:
            _, b = workspaces.load(self.batch)
            xuid = b['target'].get('xuid')
        except (OSError, ValueError, KeyError, TypeError, AttributeError, ToolError):
            xuid = (self.identity or {}).get('xuid')
        return str(xuid) if xuid not in (None, '') else None

    def prepare_edits(self):
        if not self.batch:
            raise ToolError('xbox_no_download')
        X = self.app.xboxsave
        context = self.app.STATE if self.app.STATE.get('xboxCloudSession') else self.editor
        keys = self.app.xbox_keys()
        if context:
            for slot in context['slots']:
                save = next(s for s in self.saves if s['container'] == slot['xboxContainer'])
                data = safe_file(self.batch, save['dataPath'])
                base = Path(context['session']) / BASE_DIR / slot['inner']
                written = base.with_name(base.name + '.written')
                if slot['modified']:
                    raw = X.encode((Path(context['session']) / 'edited' / slot['inner']).read_bytes(),
                                   safe_file(self.batch, save['original']).read_bytes(), keys, version=X.XBOX)
                elif written.is_file() and base.is_file() and sha(data.read_bytes()) == written.read_text('utf-8').strip():
                    raw = base.read_bytes()
                else:
                    continue
                if data.read_bytes() != raw:
                    self._write(data, raw)
                    safe_file(self.batch, save['headerPath']).write_bytes(X.save_game_header(raw))
                if base.parent.is_dir():
                    if slot['modified']:
                        written.write_text(sha(raw), 'utf-8')
                    else:
                        written.unlink(missing_ok=True)
        changed = [c for c in workspaces.describe(self.batch) if c['changed']]
        allowed = {s['container']: s for s in self.saves}
        for c in changed:
            if c['name'] not in allowed or any(f['changed'] and f['name'] not in (X.BLOB_DATA, X.BLOB_HEADER) for f in c['files']):
                raise ToolError('xbox_only_story_saves')
            s = allowed[c['name']]
            raw = safe_file(self.batch, s['dataPath']).read_bytes()
            h = X.parse_header(raw)
            if keys is None:
                raise ToolError('xbox_keys_missing')
            if h.slot != s['slot'] or h.version != X.XBOX:
                raw = self.app.platforms.fit_slot(raw, keys, s['slot'])
                self.app.log('Xbox: the save put into %s by hand was made for slot %s; it now fits slot %s' % (s['container'], h.slot, s['slot']))
                self._write(safe_file(self.batch, s['dataPath']), raw)
            decoded, _ = X.decode(raw, keys)
            self.app.validate_recovery(decoded)
            safe_file(self.batch, s['headerPath']).write_bytes(X.save_game_header(raw))
        return [c['name'] for c in changed]

    def target_save(self, container):
        if not self.batch:
            raise ToolError('xbox_no_download')
        save = next((s for s in self.saves if s['container'] == container), None)
        if not save:
            raise ToolError('xbox_no_such_slot')
        return save

    def edited_files(self):
        if not self.batch:
            raise ToolError('xbox_no_download')
        chosen = self.prepare_edits()
        if not chosen:
            raise ToolError('xbox_sent_already' if self.sent else 'xbox_no_changes')
        out = io.BytesIO()
        saves = [s for s in self.saves if s['container'] in chosen]
        with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
            for s in saves:
                z.writestr(s['slot'], safe_file(self.batch, s['dataPath']).read_bytes())
        return {'name': 'edited-xbox-saves-%s.zip' % stamp(), 'zip': base64.b64encode(out.getvalue()).decode('ascii'),
                'saves': [s['slot'] for s in saves]}

    def import_prepared(self, container, raw):
        save = self.target_save(container)
        keys = self.app.xbox_keys()
        if keys is None:
            raise ToolError('xbox_keys_missing')
        X = self.app.xboxsave
        h = X.parse_header(raw)
        X.check_story_header(h, len(raw))
        raw = bytes(raw[:h.end])
        if h.slot != save['slot'] or h.version != X.XBOX:
            raw = self.app.platforms.fit_slot(raw, keys, save['slot'])
        self.put(save, raw, {'from': 'file', 'slot': h.slot, 'title': h.title})

    def place(self, upload, number, container):
        save = self.target_save(container)
        keys = self.app.xbox_keys()
        if keys is None:
            raise ToolError('xbox_keys_missing')
        if not isinstance(number, int) or isinstance(number, bool):
            raise ToolError('xbox_no_such_save')
        X, P = self.app.xboxsave, self.app.platforms
        data, info = self.app.platform_upload(upload)
        got = P.extract(info.get('fileName') or '', data, number, keys)
        jsav = got['jsav']
        if got.get('container') is not None:
            try:
                raw = P.fit_slot(got['container'], keys, save['slot'], expect=jsav)
            except X.XboxSaveError as e:
                if e.code != 'xbox_container_mismatch':
                    raise
                raw = P.make_asav(jsav, keys, save['slot'], X.XBOX, container=got['container'])
        else:
            raw = P.make_asav(jsav, keys, save['slot'], X.XBOX, template=safe_file(self.batch, save['original']).read_bytes())
        back, _ = X.decode(raw, keys)
        if back != jsav:
            raise ToolError('xbox_verify_failed')
        self.put(save, raw, {'from': info.get('fileName') or '', 'slot': got.get('slot'), 'title': got.get('title') or ''})

    def put(self, save, raw, source):
        X = self.app.xboxsave
        jsav, h = X.decode(raw, self.app.xbox_keys())
        if h.slot != save['slot'] or h.version != X.XBOX:
            raise ToolError('xbox_slot_mismatch')
        self.app.validate_recovery(jsav)
        self.prepare_edits()
        self.leave_editor()
        self.editor = None
        self._write(safe_file(self.batch, save['dataPath']), raw)
        safe_file(self.batch, save['headerPath']).write_bytes(X.save_game_header(raw))
        placed = read_json(self.batch / 'placed.json') if (self.batch / 'placed.json').is_file() else {}
        placed[save['container']] = save['replaced'] = dict(source, replacing=save['title'])
        (self.batch / 'placed.json').write_text(json.dumps(placed), 'utf-8')
        self.show(save, h)
        self.app.stage('xbox_prepared')

    def kept_folders(self):
        out = []
        try:
            out += [('d-' + p.name, p, 'download') for p in (self.root / 'downloads').iterdir()
                    if STAMP_RE.fullmatch(p.name) and p.is_dir()]
        except OSError:
            pass
        try:
            for p in (self.root / 'transfers').iterdir():
                if not (OP_RE.fullmatch(p.name) and (p / 'before-upload').is_dir()):
                    continue
                try:
                    mode = read_json(p / 'plan.json').get('mode')
                except (OSError, ValueError, AttributeError):
                    mode = None
                out.append(('t-' + p.name, p / 'before-upload', 'before-restore' if mode == 'restore' else 'before-send'))
        except OSError:
            pass
        return out

    def read_kept(self, folder):
        X = self.app.xboxsave
        index = folder / 'backup.json'
        try:
            st = index.stat()
        except OSError:
            return None
        seen = (st.st_mtime_ns, st.st_size)
        hit = self._kept.get(str(folder))
        if hit and hit[0] == seen:
            return hit[1]
        try:
            b = read_json(index)
            if b.get('schema') != 1 or b.get('complete') is not True:
                return None
            saves = []
            for c in b['containers']:
                atoms = {a['name']: a for a in c['atoms']}
                if X.BLOB_DATA not in atoms or X.BLOB_HEADER not in atoms:
                    continue
                path = safe_file(folder, atoms[X.BLOB_DATA]['path'])
                with path.open('rb') as f:
                    head = f.read(X.HDR)
                try:
                    h = X.parse_header(head)
                    X.check_story_header(h, path.stat().st_size)
                except X.XboxSaveError:
                    continue
                if h.version != X.XBOX:
                    continue
                save = {'container': c['container']['fileName'], 'slot': h.slot,
                        'cloudAt': cloud_time(c['container'].get('clientFileTime'))}
                self.show(save, h)
                saves.append(save)
            saves.sort(key=lambda s: s.get('savedAt') or '', reverse=True)
            info = {'xuid': str(b['target'].get('xuid') or ''), 'createdAt': b.get('created_utc'), 'saves': saves}
        except (OSError, ValueError, KeyError, TypeError, AttributeError, ToolError):
            return None
        self._kept[str(folder)] = (seen, info)
        return info

    def history(self):
        mine = (self.identity or {}).get('xuid') or (self.note_owner() if self.batch else None)
        notes, items, others = self.app.note_store(), [], 0
        for ident, folder, kind in self.kept_folders():
            info = self.read_kept(folder)
            if info is None:
                continue
            if mine and info['xuid'] != str(mine):
                others += 1
                continue
            sent = {}
            if kind == 'download' and (folder / 'sent.json').is_file():
                try:
                    sent = read_json(folder / 'sent.json')
                    sent = sent if isinstance(sent, dict) else {}
                except (OSError, ValueError):
                    sent = {}
                sent.setdefault('restore', False)
            saves = []
            for s in info['saves']:
                key = self.app.slotnotes.key_for('xbox', info['xuid'], s['slot']) if info['xuid'] else None
                saves.append(dict(s, note=notes.get(key) if key else None))
            items.append({'id': ident, 'kind': kind, 'createdAt': info['createdAt'], 'folder': str(folder),
                          'open': bool(self.batch) and Path(folder) == Path(self.batch), 'sent': bool(sent),
                          'restore': bool(sent.get('restore')), 'saves': saves})
        items.sort(key=lambda b: (b['createdAt'] or '', b['id']), reverse=True)
        items = items[:KEPT_MAX]
        for i, b in enumerate(items):
            b['newest'] = i == 0
        return {'backups': items, 'others': others}

    def put_back(self, ident, containers):
        self.require_connection()
        found = next(((f, k) for i, f, k in self.kept_folders() if i == ident), None) \
            if isinstance(ident, str) and KEPT_ID_RE.fullmatch(ident) else None
        info = found and self.read_kept(found[0])
        if not info:
            raise errors.CodedError('xbox_no_such_backup', 'backup %s' % (ident if isinstance(ident, str) else '?')[:60])
        names = list(dict.fromkeys(containers)) if isinstance(containers, list) and all(isinstance(n, str) for n in containers) else []
        story = {s['container'] for s in info['saves']}
        if not names or any(n not in story for n in names):
            raise errors.CodedError('xbox_no_such_slot', 'backup %s: %s' % (ident, ', '.join(map(str, names)) or 'no save chosen'))
        if info['xuid'] != str(self.storage.identity.xuid):
            raise errors.CodedError('xbox_backup_other_account', 'backup %s' % ident)
        backup.verify(found[0])
        self.upload(True, (found[0], names, ident))

    def upload(self, restore=False, point=None):
        self.require_connection()
        operation = uuid.uuid4().hex
        self.transfer = {'id': operation, 'status': 'running', 'restore': restore}
        if point:
            self.transfer['putBack'] = point[2]
        try:
            if restore:
                if not (point or self.restore_point):
                    raise ToolError('xbox_no_restore')
                root, selected = point[:2] if point else self.restore_point
                if not (root / 'workspace.json').exists():
                    workspaces.create(root)
            else:
                selected = self.prepare_edits()
                if not selected:
                    raise ToolError('xbox_sent_already' if self.sent else 'xbox_no_changes')
                root = self.batch
            directory = self.root / 'transfers' / operation
            uploads.prepare(root, selected, 'restore' if restore else 'edited', directory)
            journal = uploads.execute(self.storage, directory, directory / 'after-upload',
                                      progress=lambda s: self.app.stage('xbox_uploading'), wait=self.lock_wait)
            if not journal['cloud_verified']:
                raise ToolError('xbox_readback_failed')
            if not restore or point:
                self.restore_point = (Path(journal['before']), selected)
            try:
                self.adopt(journal, restore)
            except Exception as e:
                self.app.log('The download could not be updated to the saves just sent (%s). Download saves again before '
                             'you send more edits.' % (getattr(e, 'detail', None) or str(e) or type(e).__name__))
            self.transfer.update(status='verified')
            self.app.stage('xbox_restored' if restore else 'xbox_uploaded')
        except Exception:
            self.transfer.update(status='error')
            if (not restore or point) and 'directory' in locals() and (directory / 'journal.json').exists():
                journal = read_json(directory / 'journal.json')
                if journal.get('containers'):
                    before = Path(journal['before'])
                    backup.verify(before)
                    self.restore_point = (before, selected)
            raise

    def lock_wait(self, seconds, attempt, tries):
        with self.app.LOCK:
            if self.transfer is not None:
                self.transfer['lockWait'] = {'try': attempt, 'tries': tries}
        self.app.stage('xbox_lock_wait')
        try:
            return self.app.pause(seconds)
        finally:
            with self.app.LOCK:
                if self.transfer is not None:
                    self.transfer.pop('lockWait', None)

    def adopt(self, journal, restore=False):
        after = journal.get('after')
        if not after or not self.batch:
            return False
        folder = self.root / 'downloads' / stamp()
        workspaces.copy_workspace(Path(after), folder)
        (folder / 'sent.json').write_text(json.dumps({'restore': bool(restore), 'from': self.batch.name}), 'utf-8')
        w, b = workspaces.load(folder)
        saves = self.story_saves(folder, b, w)
        if {s['container'] for s in saves} != {s['container'] for s in self.saves}:
            raise ToolError('the saves read back are not the ones downloaded')
        old = self.batch.name
        self.batch, self.saves, self.restored, self.sent = folder, saves, False, not restore
        if self.app.STATE.get('xboxCloudSession') == old:
            self.app.STATE['xboxCloudSession'] = folder.name
        return True

    def pending(self):
        if not self.batch:
            return []
        context = self.app.STATE if self.app.STATE.get('xboxCloudSession') else self.editor
        edited = {s['xboxContainer']: s['inner'] for s in (context or {}).get('slots') or [] if s.get('modified')}
        try:
            key = (self.batch, context and context.get('session'), tuple(sorted(edited)),
                   tuple((s['container'], st.st_size, st.st_mtime_ns) for s in self.saves
                         for st in [safe_file(self.batch, s['dataPath']).stat()]))
            if not self._pending or self._pending[0] != key:
                out = []
                for s in self.saves:
                    now = self._hash(safe_file(self.batch, s['dataPath']))
                    written = Path(context['session']) / BASE_DIR / (edited[s['container']] + '.written') if s['container'] in edited else None
                    if now != self._hash(safe_file(self.batch, s['original'])) or \
                            (written and not (written.is_file() and written.read_text('utf-8').strip() == now)):
                        out.append(s['container'])
                self._pending = (key, out)
            return list(self._pending[1])
        except (OSError, ToolError):
            return []

    def sync(self):
        if self.batch and self.app.STATE.get('xboxCloudSession') == self.batch.name:
            self.prepare_edits()

    def choose_backup(self):
        if not self.batch:
            raise ToolError('xbox_no_download')
        self.prepare_edits()
        chosen = self._ask_backup_dir()
        if chosen is None:
            self.app.stage('xbox_backup_cancelled')
            return
        self.exported = workspaces.copy_workspace(self.batch, Path(chosen) / stamp())
        self.app.stage('xbox_backup_saved')

    def _ask_backup_dir(self):
        if os.name != 'nt' and self.route() == 'microsoft':
            return self._ask_backup_dir_mac()
        script = ("[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); "
                  "Add-Type -AssemblyName System.Windows.Forms; "
                  "$owner=New-Object System.Windows.Forms.Form; $owner.StartPosition='Manual'; "
                  "$owner.Left=-32000; $owner.Top=-32000; $owner.Width=1; $owner.Height=1; "
                  "$owner.ShowInTaskbar=$false; $owner.TopMost=$true; $owner.Show() | Out-Null; $owner.Activate(); "
                  "$d=New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description='Choose a backup directory'; "
                  "$r=$d.ShowDialog($owner); $owner.Close(); "
                  "if($r -eq 'OK'){[Console]::Write($d.SelectedPath)}")
        from .native_bridge import powershell
        try:
            result = subprocess.run([powershell(), '-NoProfile', '-STA', '-Command', script],
                                    stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding='utf-8',
                                    timeout=BACKUP_DIALOG_SECONDS, creationflags=self.app.NOWIN)
        except subprocess.TimeoutExpired:
            raise ToolError('xbox_folder_failed') from None
        if result.returncode:
            raise ToolError('xbox_folder_failed')
        return result.stdout.strip() or None

    def _ask_backup_dir_mac(self):
        if sys.platform != 'darwin':
            raise ToolError('xbox_folder_failed')
        script = ('try\n'
                  'activate\n'
                  'return POSIX path of (choose folder with prompt "Choose a backup directory")\n'
                  'on error number -128\n'
                  'return ""\n'
                  'end try')
        try:
            result = subprocess.run(['/usr/bin/osascript', '-e', script], stdin=subprocess.DEVNULL, capture_output=True,
                                    text=True, encoding='utf-8', timeout=BACKUP_DIALOG_SECONDS)
        except (OSError, subprocess.TimeoutExpired):
            raise ToolError('xbox_folder_failed') from None
        if result.returncode:
            raise ToolError('xbox_folder_failed')
        return result.stdout.strip() or None

    def open_folder(self, which):
        p = self.exported if which == 'backup' else self.batch
        if not p:
            raise self.app.Fail('xbox_no_download')
        target = Path(p)
        if not target.is_dir():
            try:
                (self.root / 'downloads').mkdir(parents=True, exist_ok=True)
            except OSError:
                pass
            target = next((Path(c) for c in (target.parent, self.root / 'downloads', self.root, self.app.DATA)
                           if c and Path(c).is_dir()), None)
            if target is None:
                raise self.app.Fail('xbox_no_download')
        try:
            open_in_file_manager(target)
        except Exception as e:
            raise self.app.Fail('xbox_open_folder_failed', repr(e)) from None
        return {'opened': True, 'path': str(target)}

    def dispatch(self, action, body):
        if action == 'backups':
            with self.app.LOCK:
                return self.history()
        if not self.supported():
            raise self.app.Fail('xbox_windows_required')
        if action == 'app':
            if self.route() != 'xbox-app' or os.name != 'nt':
                raise self.app.Fail('xbox_windows_required')
            from .native_bridge import link_kind
            try:
                os.startfile(XBOX_APP)
            except OSError as e:
                raise self.app.Fail('xbox_app_not_found', 'Windows could not open the Xbox app (%s): %s'
                                    % (link_kind(e), XBOX_APP)) from None
            return {'opened': True}
        if action == 'folder':
            if body.get('which') not in ('download', 'backup'):
                raise self.app.Fail('bad_request')
            return self.open_folder(body.get('which'))
        if action == 'edited':
            with self.app.LOCK:
                if self.app.JOB['status'] == 'running':
                    raise self.app.Fail('busy')
                try:
                    return self.edited_files()
                except ToolError as e:
                    raise self.app.Fail(*errors.classify(e)) from None
        if action in ('upload', 'restore', 'putback') and self.route() == 'microsoft':
            raise self.app.Fail('xbox_ms_no_send')
        operations = {'signin': self.sign_in, 'confirm': lambda: self.confirm(str(body.get('titleId', ''))),
                      'download': self.download, 'editor': lambda: self.open_editor(body.get('fetchKeys') is True),
                      'upload': self.upload, 'restore': lambda: self.upload(True), 'backup': self.choose_backup,
                      'prepared': lambda: self.import_prepared(str(body.get('container') or ''), bytes(body.get('data') or b'')),
                      'place': lambda: self.place(str(body.get('upload') or ''), body.get('save'), str(body.get('container') or '')),
                      'leave': self.leave_editor,
                      'putback': lambda: self.put_back(body.get('backup'), body.get('containers'))}
        if action not in operations:
            raise self.app.Fail('bad_request')
        if action in ('upload', 'restore', 'putback') and body.get('confirmed') is not True:
            raise self.app.Fail('xbox_confirm_needed')
        def run():
            try:
                if not self.supported():
                    raise ToolError('xbox_windows_required')
                operations[action]()
            except ToolError as e:
                if self.route() == 'xbox-app':
                    from .native_bridge import admin_line
                    try:
                        self.app.log(admin_line(self.storage.http.broker if self.storage else self.broker))
                    except Exception:
                        pass
                raise self.app.Fail(*errors.classify(e)) from None
            except self.app.xboxsave.XboxSaveError as e:
                raise self.app.Fail(e.code, e.detail) from None
        return {'job': self.app.start_job('xbox-' + action, run)}
