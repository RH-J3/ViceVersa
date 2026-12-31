# Copyright (C) 2026 LotteWS. GNU GPL v3; see LICENSE.
import base64
import json
import re
import uuid
from urllib.parse import urlencode
from .errors import native_parts
from .common import (GTA6_NAME, GTA6_PFN, GTA6_SCID, GTA6_SCID_SUFFIX, GTA6_TITLE_ID, ToolError, require_gta6,
                     target_metadata)

TITLEHUB = 'https://titlehub.xboxlive.com/users/xuid(%s)/titles/'
DECORATION = 'decoration/scid,image,detail'
HEADERS = {'x-xbl-contract-version': '2', 'accept-language': 'en-US', 'accept': 'application/json'}
PAGE = 100
PFN_RE = re.compile(r'[A-Za-z0-9.\-]+_[A-Za-z0-9]+')

class Unanswered(ToolError):
    pass

def history_url(xuid):
    return TITLEHUB % xuid + 'titlehistory/' + DECORATION

def lookup_url(xuid):
    return TITLEHUB % xuid + 'titleid(%s)/' % GTA6_TITLE_ID + DECORATION

def ask(broker, url):
    reply = broker.exchange({'command': 'http', 'method': 'GET', 'url': url, 'headers': dict(HEADERS), 'body_base64': ''})
    if reply['status'] != 200:
        raise Unanswered('HTTP ' + str(reply['status']))
    try:
        payload = json.loads(base64.b64decode(reply['body_base64']))
    except ValueError:
        raise Unanswered('not JSON') from None
    if not isinstance(payload, dict) or not isinstance(payload.get('titles'), list):
        raise Unanswered('no titles list')
    return payload

def is_gta6(raw):
    return isinstance(raw, dict) and str(raw.get('titleId', raw.get('title_id', ''))) == GTA6_TITLE_ID

def first(raw, *keys):
    for key in keys:
        if raw.get(key) not in (None, ''):
            return str(raw[key])
    return ''

def missing_ids(raw):
    out = []
    scid = first(raw, 'scid', 'serviceConfigId', 'service_config_id')
    try:
        ok = str(uuid.UUID(scid)).endswith(GTA6_SCID_SUFFIX)
    except ValueError:
        ok = False
    if not ok:
        out.append('scid')
    if not PFN_RE.fullmatch(first(raw, 'pfn', 'packageFamilyName')):
        out.append('pfn')
    return out

def played(raw):
    history = raw.get('titleHistory') if isinstance(raw, dict) else None
    return isinstance(history, dict) and bool(history.get('lastTimePlayed'))

def gta6_target(raw, xuid):
    raw = raw if isinstance(raw, dict) else {}
    gaps = missing_ids(raw) if raw else ['scid', 'pfn']
    entry = {'name': first(raw, 'name') or GTA6_NAME, 'titleId': GTA6_TITLE_ID,
             'scid': GTA6_SCID if 'scid' in gaps else first(raw, 'scid', 'serviceConfigId', 'service_config_id'),
             'pfn': GTA6_PFN if 'pfn' in gaps else first(raw, 'pfn', 'packageFamilyName'),
             'raw_titlehub_entry': raw}
    target = require_gta6(target_metadata(entry))
    target['xuid'] = xuid
    return target, gaps

def discover(broker, report=None):
    report = {} if report is None else report
    xuid = broker.state['xuid']
    report.update(titles=0, pages=0, history='ok', inHistory=False, truncated=False, lookup=None, filled=[], named=[],
                  hidden='')
    entry = None
    url, seen, continuation = history_url(xuid), set(), None
    try:
        for _ in range(1000):
            query = {'maxItems': PAGE}
            if continuation:
                query['continuationToken'] = continuation
            payload = ask(broker, url + '?' + urlencode(query))
            report['pages'] += 1
            report['titles'] += len(payload['titles'])
            for raw in payload['titles']:
                if is_gta6(raw):
                    if entry is None:
                        entry = raw
                elif isinstance(raw, dict) and gta_vi_name(raw.get('name')) and len(report['named']) < 3:
                    report['named'].append(str(raw.get('titleId', ''))[:12])
            continuation = (payload.get('pagingInfo') or {}).get('continuationToken') or payload.get('continuationToken')
            if not continuation:
                report['truncated'] = len(payload['titles']) >= PAGE
                break
            if continuation in seen:
                raise Unanswered('repeated continuation token')
            seen.add(continuation)
        else:
            raise Unanswered('pagination limit')
    except Unanswered as e:
        report['history'] = str(e)
    report['inHistory'] = entry is not None
    report['hidden'] = history_hidden(report)
    source = 'history'
    if entry is None or missing_ids(entry):
        try:
            found = next((t for t in ask(broker, lookup_url(xuid))['titles'] if is_gta6(t)), None)
            gaps = missing_ids(found) if found is not None else None
            report['lookup'] = 'not listed' if found is None else ('without ' + '+'.join(gaps)) if gaps else 'ok'
            if found is not None and (entry is None or len(gaps) < len(missing_ids(entry))):
                entry, source = found, 'lookup'
                report['inHistory'] = report['inHistory'] or played(found)
        except Unanswered as e:
            report['lookup'] = str(e)
        except ToolError as e:
            parts = native_parts(str(e))
            report['lookup'] = 'failed (%s)' % ('%s %s' % (parts['stage'], parts['hresult']) if parts else type(e).__name__)
    target, filled = gta6_target(entry or {}, xuid)
    report['filled'] = filled
    if entry is None:
        source = 'known'
    return [{'id': GTA6_TITLE_ID, 'name': target['name'], 'ready': True, 'target': target, 'source': source,
             'inHistory': report['inHistory'], 'historyHidden': bool(report['hidden']) and not report['inHistory'],
             'devices': entry.get('devices') if isinstance(entry, dict) and isinstance(entry.get('devices'), list) else []}]

def history_hidden(report):
    if report.get('history') in ('HTTP 401', 'HTTP 403'):
        return 'refused'
    if report.get('history', 'ok') == 'ok' and not report.get('titles'):
        return 'empty'
    return ''

HIDDEN = {'empty': 'history looks hidden or empty (Xbox privacy settings can hide it)',
          'refused': 'history looks hidden (Title Hub refused it; Xbox privacy settings can hide it)'}

def gta_vi_name(name):
    return isinstance(name, str) and re.sub(r'[^a-z0-9]', '', name.casefold()) in {'grandtheftautovi', 'grandtheftauto6', 'gtavi', 'gta6'}

def summary(report, gamertag=''):
    if not report:
        return ''
    parts = ['account ' + gamertag if gamertag else '',
             'game history: %s titles in %s page(s)%s, GTA VI %s' % (
                 report.get('titles', 0), report.get('pages', 0),
                 '' if report.get('history', 'ok') == 'ok' else ' (%s)' % report['history'],
                 'listed' if report.get('inHistory') else 'not listed'),
             HIDDEN.get(report.get('hidden'), '') if not report.get('inHistory') else '',
             'history may be cut short' if report.get('truncated') and not report.get('inHistory') else '',
             'direct lookup: ' + str(report['lookup']) if report.get('lookup') else '',
             'GTA VI ids filled in: ' + '+'.join(report['filled']) if report.get('filled') else '',
             'named GTA VI under title ID ' + ','.join(report['named']) if report.get('named') else '']
    return '; '.join(p for p in parts if p)
