# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import html as _html
import json
import re
import time
from pathlib import Path

ASSET = re.compile(r'''<(?:script|link)\b[^>]*?\b(?:src|href)="([^"?#:]+\.(?:js|css))"''', re.I)
RECHECK = 10.0
_last = {'at': 0.0, 'root': None, 'problems': [], 'said': None}

RELEASES = ('https://github.com/RH-J3/ViceVersa/releases/latest', 'github.com/RH-J3/ViceVersa/releases')
TITLE = 'Save Garage’s page didn’t load completely'
LEAD = 'Some of the page’s files didn’t load, so it can’t be shown. Nothing on your PS5 or in your saves was changed.'
REASON = 'Reason:'
FIX = 'To fix it:'
STEPS = ('Close Save Garage completely and start it again.',
         'If it keeps happening, download the latest installer or zip and install it over this copy. Your saves and settings stay.',
         'Check that your antivirus didn’t quarantine or block files in the Save Garage folder. If it did, restore them or allow Save Garage, then install it again.')
RELOAD = 'Reload'
RTL = {'ar'}

def asset_names(index_html):
    out = []
    for name in ASSET.findall(index_html):
        name = name.lstrip('./')
        if name and '..' not in name.split('/') and name not in out:
            out.append(name)
    return out

def check(ui_dir):
    ui_dir = Path(ui_dir)
    try:
        page = (ui_dir / 'index.html').read_text('utf-8', errors='replace')
    except FileNotFoundError:
        return ['index.html (missing)']
    except OSError as e:
        return ['index.html (unreadable: %s)' % _why(e)]
    out = []
    for name in asset_names(page):
        try:
            with open(ui_dir / name, 'rb') as f:
                if not f.read(1):
                    out.append('%s (empty)' % name)
        except FileNotFoundError:
            out.append('%s (missing)' % name)
        except OSError as e:
            out.append('%s (unreadable: %s)' % (name, _why(e)))
    return out

def _why(e):
    return (getattr(e, 'strerror', None) or type(e).__name__)[:80]

def problems(ui_dir, fresh=False, say=None):
    now = time.monotonic()
    if fresh or _last['root'] != str(ui_dir) or not _last['at'] or now - _last['at'] >= RECHECK:
        _last.update(at=now, root=str(ui_dir), problems=check(ui_dir))
        if say and _last['problems'] and _last['problems'] != _last['said']:
            say('the page\'s files are not all there: %s (folder %s)' % (', '.join(_last['problems']), ui_dir))
        _last['said'] = list(_last['problems'])
    return list(_last['problems'])

def known(ui_dir, say=None):
    if _last['root'] != str(ui_dir) or not _last['at']:
        return problems(ui_dir, fresh=True, say=say)
    return list(_last['problems'])

def language(accept, ui_dir):
    have = {p.stem for p in Path(ui_dir, 'i18n').glob('*.json')} if Path(ui_dir, 'i18n').is_dir() else set()
    lower = {c.lower(): c for c in have}
    for part in (accept or '').split(','):
        tag = part.split(';')[0].strip().replace('_', '-').lower()
        if not tag or tag == '*':
            continue
        if tag.startswith('en'):
            return 'en'
        if tag in lower:
            return lower[tag]
        base = tag.split('-')[0]
        if base == 'zh':
            return lower.get('zh-tw' if re.search(r'-(tw|hk|mo|hant)\b', tag) else 'zh-cn', 'en')
        if base == 'pt' and 'pt-br' in lower:
            return lower['pt-br']
        if base in lower:
            return lower[base]
    return 'en'

def page(found, accept='', ui_dir=None):
    lang, words = 'en', {}
    if ui_dir is not None:
        lang = language(accept, ui_dir)
        if lang != 'en':
            try:
                words = json.loads(Path(ui_dir, 'i18n', lang + '.json').read_text('utf-8'))
            except (OSError, ValueError):
                lang, words = 'en', {}

    def t(s):
        v = words.get(s)
        return _html.escape(v if isinstance(v, str) and v else s)
    esc = _html.escape
    a = 'color:#ffb8d4;text-decoration:underline'
    link = lambda u: '<a href="%s" target="_blank" rel="noopener noreferrer" style="%s">%s</a>' % (esc(u[0]), a, esc(u[1]))
    p = 'margin:10px 0 0;color:#e4dcef'
    steps = ''.join('<li style="margin:6px 0 0">%s%s</li>' % (t(s), '<span style="display:block;margin:4px 0 0;overflow-wrap:anywhere">%s</span>'
                                                                  % link(RELEASES) if i == 1 else '')
                    for i, s in enumerate(STEPS))
    return ('<!doctype html><html lang="%s" dir="%s"><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="dark">'
            '<title>Save Garage</title></head>'
            '<body style="margin:0;padding:24px 16px;background:#100f27;color:#f8f0e8;'
            'font:16px/1.5 system-ui,-apple-system,&quot;Segoe UI&quot;,Roboto,&quot;Noto Sans&quot;,Arial,sans-serif">'
            '<main role="alert" data-page-check style="max-width:44rem;margin:0 auto;padding:20px 24px;'
            'border:1px solid rgba(243,65,60,.55);border-radius:14px;background:#1b1940">'
            '<h1 style="margin:0 0 8px;font-size:1.5rem;line-height:1.25;color:#fff">%s</h1>'
            '<p style="%s">%s</p>'
            '<p style="%s">%s <code style="font-family:ui-monospace,Consolas,&quot;Cascadia Mono&quot;,Menlo,monospace;'
            'font-size:.9rem;color:#ff9b8f;overflow-wrap:anywhere">%s</code></p>'
            '<p style="%s">%s</p><ol style="margin:8px 0 0;padding-inline-start:1.4em">%s</ol>'
            '<p style="margin:16px 0 0"><a href="/" style="display:inline-block;padding:8px 18px;border-radius:999px;'
            'background:linear-gradient(90deg,#fa2889,#ff8a3d);color:#1a0a14;font-weight:700;text-decoration:none">%s</a></p>'
            '</main></body></html>') % (
        lang, 'rtl' if lang in RTL else 'ltr', t(TITLE), p, t(LEAD), p, t(REASON),
        esc(', '.join(found)), p, t(FIX), steps, t(RELOAD))
