// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
'use strict';
(function () {
  var THEME_KEY = 'save-garage-theme';
  var SIZE_KEY = 'save-garage-text-size';
  var THEMES = ['dark', 'light', 'system'];
  var SIZES = ['100', '125', '150', '175', '200'];
  var PALETTE_KEY = 'save-garage-palette';
  var CUSTOM_KEY = 'save-garage-custom-colours';
  var PALETTES = ['original', 'midnight', 'ocean', 'sunset', 'lavender', 'midnight-tropical', 'custom'];
  var PALETTE_NAMES = {'original': 'Original', 'midnight': 'Midnight', 'ocean': 'Ocean', 'sunset': 'Sunset', 'lavender': 'Lavender',
    'midnight-tropical': 'Midnight Tropical', 'custom': 'Custom'};
  var PALETTE_DESCS = {
    'original': 'Save Garage’s own night colours, unchanged.',
    'midnight': 'Near-black and graphite, with cool silver highlights.',
    'ocean': 'Deep navy with turquoise and mint.',
    'sunset': 'Dusky purple with coral and orange.',
    'lavender': 'Soft purple and indigo.',
    'midnight-tropical': 'Black and charcoal with a faint pattern of leaves and silver details.',
    'custom': 'Choose your own background, card and accent colours.'
  };
  var PALETTE_BG = {'midnight': '#0b0b0d', 'ocean': '#0a1628', 'sunset': '#1c0e26', 'lavender': '#16122d', 'midnight-tropical': '#0a0c0c'};
  var CUSTOM_DEFAULT = {bg: '#0a0a0e', surface: '#131319', accent: '#fa2889'};
  var CUSTOM_PARTS = ['bg', 'surface', 'accent'];
  var CUSTOM_NAMES = {'bg': 'Background', 'surface': 'Cards and panels', 'accent': 'Accent'};
  var WORDS = ['#f8f0e8', '#c4c1d8', '#a29fbb', '#fbd26b', '#c797fd', '#46ded6', '#6be49c', '#94e7b1', '#f6e281', '#fba8a0'];
  var SHAPES = ['#35c26d', '#f6d732', '#f3413c', '#ff689b'];
  var THEME_NAMES = {'dark': 'Dark', 'light': 'Light', 'system': 'System'};
  var THEME_DESCS = {
    'dark': 'The standard Save Garage look, with night colours.',
    'light': 'Off-white backgrounds and dark text, for bright rooms.',
    'system': 'Follows your system’s light or dark setting.'
  };
  var META = {'dark': {scheme: 'dark', color: '#0a0a0e'}, 'light': {scheme: 'light', color: '#f7f4f1'}};
  var root = document.documentElement;
  var memory = {};
  var storageOk = true;
  var lightQuery = null;
  try { lightQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null; } catch (e) { lightQuery = null; }

  function kept(key, valid) {
    if (!storageOk) return memory[key] || null;
    var v;
    try { v = window.localStorage.getItem(key); } catch (e) { storageOk = false; return memory[key] || null; }
    if (v == null) return null;
    if (typeof v === 'string' && valid.indexOf(v) >= 0) return v;
    try { window.localStorage.removeItem(key); } catch (e) {  }
    return null;
  }
  function keep(key, v) {
    memory[key] = v;
    if (!storageOk) return;
    try {
      if (v == null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, v);
    } catch (e) { storageOk = false; }
  }
  var systemIsLight = function () { return !!(lightQuery && lightQuery.matches); };
  function current() {
    var theme = kept(THEME_KEY, THEMES) || 'dark';
    var shown = theme === 'system' ? (systemIsLight() ? 'light' : 'dark') : theme;
    return {theme: theme, shown: shown, size: kept(SIZE_KEY, SIZES) || '100', palette: kept(PALETTE_KEY, PALETTES) || 'original',
      custom: keptCustom()};
  }

  var HEX = /^#[0-9a-f]{6}$/;
  function keptCustom() {
    var raw = null;
    if (storageOk) {
      try { raw = window.localStorage.getItem(CUSTOM_KEY); } catch (e) { storageOk = false; }
    }
    if (!storageOk) raw = memory[CUSTOM_KEY] || null;
    if (raw == null) return copyCustom(CUSTOM_DEFAULT);
    var v = null;
    try { v = JSON.parse(raw); } catch (e) { v = null; }
    var ok = v && typeof v === 'object';
    for (var i = 0; ok && i < CUSTOM_PARTS.length; i++) ok = typeof v[CUSTOM_PARTS[i]] === 'string' && HEX.test(v[CUSTOM_PARTS[i]]);
    if (ok) return copyCustom(v);
    keep(CUSTOM_KEY, null);
    return copyCustom(CUSTOM_DEFAULT);
  }
  function copyCustom(v) { return {bg: v.bg, surface: v.surface, accent: v.accent}; }
  function rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function hex(c) {
    var out = '#';
    for (var i = 0; i < 3; i++) { var v = Math.max(0, Math.min(255, Math.round(c[i]))); out += (v < 16 ? '0' : '') + v.toString(16); }
    return out;
  }
  function mix(a, b, t) { var x = rgb(a), y = rgb(b); return hex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]); }
  function lum(h) {
    var c = rgb(h), out = 0, w = [0.2126, 0.7152, 0.0722];
    for (var i = 0; i < 3; i++) { var v = c[i] / 255; out += w[i] * (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); }
    return out;
  }
  function ratio(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function readableOn(surfaces, colours, need) {
    for (var i = 0; i < surfaces.length; i++) for (var j = 0; j < colours.length; j++) if (ratio(colours[j], surfaces[i]) < need) return false;
    return true;
  }
  function surfacesOf(bg, surface) {
    return {'950': mix(bg, '#000000', 0.45), '900': bg, '850': surface, '800': mix(surface, '#ffffff', 0.06), '750': mix(surface, '#ffffff', 0.12)};
  }
  function derive(v) {
    v = copyCustom(v || CUSTOM_DEFAULT);
    var bg = v.bg, surface = v.surface, accent = v.accent, adjusted = false, s, list, i;
    var ok = function (l) { return readableOn(l, WORDS, 4.5) && readableOn(l, SHAPES, 3); };
    for (i = 0; i < 40; i++) {
      s = surfacesOf(bg, surface);
      if (ok([s['950'], s['900']])) break;
      bg = mix(bg, '#000000', 0.08); adjusted = true;
    }
    for (i = 0; i < 40; i++) {
      s = surfacesOf(bg, surface);
      if (ok([s['850'], s['800'], s['750']])) break;
      surface = mix(surface, '#000000', 0.08); adjusted = true;
    }
    s = surfacesOf(bg, surface);
    list = [s['950'], s['900'], s['850'], s['800'], s['750']];
    var ink = mix(accent, '#000000', 0.86);
    for (i = 0; i < 40 && ratio(ink, accent) < 4.5; i++) { accent = mix(accent, '#ffffff', 0.08); ink = mix(accent, '#000000', 0.86); adjusted = true; }
    if (ratio(ink, accent) < 4.5) ink = '#000000';
    var text = accent;
    for (i = 0; i < 40 && !readableOn(list, [text], 4.5); i++) text = mix(text, '#ffffff', 0.08);
    var a2 = mix(accent, '#ffffff', 0.15), a3 = mix(accent, '#ffffff', 0.3);
    var trip = function (h) { return rgb(h).join(' '); };
    return {adjusted: adjusted, used: {bg: bg, surface: surface, accent: accent}, vars: {
      '--sg-custom-950': s['950'], '--sg-custom-900': s['900'], '--sg-custom-850': s['850'], '--sg-custom-800': s['800'],
      '--sg-custom-750': s['750'], '--sg-custom-700': mix(surface, '#ffffff', 0.24),
      '--sg-custom-a1': accent, '--sg-custom-a2': a2, '--sg-custom-a3': a3,
      '--sg-custom-hi-1': mix(accent, '#ffffff', 0.14), '--sg-custom-hi-2': mix(a2, '#ffffff', 0.14), '--sg-custom-hi-3': mix(a3, '#ffffff', 0.14),
      '--sg-custom-accent-text': text, '--sg-custom-ink': ink,
      '--sg-custom-bg-rgb': trip(bg), '--sg-custom-surface-rgb': trip(surface),
      '--sg-custom-a1-rgb': trip(accent), '--sg-custom-a2-rgb': trip(a2), '--sg-custom-a3-rgb': trip(a3)
    }};
  }
  function setVars(el, vars) {
    var k, names = derive(CUSTOM_DEFAULT).vars;
    for (k in names) if (Object.prototype.hasOwnProperty.call(names, k)) {
      if (vars && Object.prototype.hasOwnProperty.call(vars, k)) { if (el.style.getPropertyValue(k) !== vars[k]) el.style.setProperty(k, vars[k]); }
      else if (el.style.getPropertyValue(k)) el.style.removeProperty(k);
    }
  }
  function setMeta(name, content) {
    var m = document.querySelector('meta[name="' + name + '"]');
    if (m && m.getAttribute('content') !== content) m.setAttribute('content', content);
  }
  function paletteShown(c) { return c.palette !== 'original' && c.shown === 'dark' && root.getAttribute('data-cv') !== 'high-contrast'; }
  function apply() {
    var c = current();
    if (c.shown === 'light') root.setAttribute('data-theme', 'light'); else root.removeAttribute('data-theme');
    if (c.size === '100') root.removeAttribute('data-text-size'); else root.setAttribute('data-text-size', c.size);
    if (c.palette === 'original') root.removeAttribute('data-palette');
    else if (root.getAttribute('data-palette') !== c.palette) root.setAttribute('data-palette', c.palette);
    var custom = c.palette === 'custom' ? derive(c.custom) : null;
    setVars(root, custom && custom.vars);
    var color = META[c.shown].color;
    if (paletteShown(c)) color = custom ? custom.used.bg : PALETTE_BG[c.palette];
    setMeta('color-scheme', META[c.shown].scheme);
    setMeta('theme-color', color);
    sync();
    return c;
  }
  function chooseTheme(v) {
    if (THEMES.indexOf(v) < 0) return current();
    keep(THEME_KEY, v);
    return apply();
  }
  function chooseSize(v) {
    v = String(v);
    if (SIZES.indexOf(v) < 0) return current();
    keep(SIZE_KEY, v);
    return apply();
  }
  function choosePalette(v) {
    if (PALETTES.indexOf(v) < 0) return current();
    keep(PALETTE_KEY, v === 'original' ? null : v);
    return apply();
  }
  function chooseCustom(v) {
    var c = keptCustom(), changed = false;
    for (var i = 0; i < CUSTOM_PARTS.length; i++) {
      var k = CUSTOM_PARTS[i], x = v && typeof v[k] === 'string' ? v[k].toLowerCase() : null;
      if (x && HEX.test(x)) { c[k] = x; changed = true; }
    }
    if (!changed) return current();
    keep(CUSTOM_KEY, JSON.stringify(c));
    keep(PALETTE_KEY, 'custom');
    return apply();
  }
  function reset() {
    keep(THEME_KEY, null);
    keep(SIZE_KEY, null);
    keep(PALETTE_KEY, null);
    keep(CUSTOM_KEY, null);
    return apply();
  }

  apply();
  if (lightQuery) {
    var onSystem = function () { if (current().theme === 'system') apply(); };
    if (lightQuery.addEventListener) lightQuery.addEventListener('change', onSystem);
    else if (lightQuery.addListener) lightQuery.addListener(onSystem);
  }
  window.addEventListener('storage', function (e) {
    if (e.key === THEME_KEY || e.key === SIZE_KEY || e.key === PALETTE_KEY || e.key === CUSTOM_KEY || e.key === null) apply();
  });
  if (window.MutationObserver) new window.MutationObserver(function () { apply(); }).observe(root, {attributes: true, attributeFilter: ['data-cv']});

  var dlg = null, from = null;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]; }); }
  function themeOption(v, on) {
    var id = 'ap-theme-' + v;
    return '<label class="cv-opt ap-opt" for="' + id + '">' +
      '<input class="sg-radio" type="radio" name="ap-theme" id="' + id + '" value="' + v + '"' + (on ? ' checked' : '') +
      ' aria-describedby="' + id + '-desc">' +
      '<span class="cv-opt-name">' + esc(THEME_NAMES[v]) + '</span>' +
      '<span class="ap-preview" data-theme-preview="' + v + '" aria-hidden="true"><i></i><i></i></span>' +
      '<span class="cv-opt-desc" id="' + id + '-desc">' + esc(THEME_DESCS[v]) + '</span>' +
      '</label>';
  }
  function paletteOption(v, on) {
    var id = 'ap-palette-' + v;
    return '<label class="cv-opt ap-opt" for="' + id + '">' +
      '<input class="sg-radio" type="radio" name="ap-palette" id="' + id + '" value="' + v + '"' + (on ? ' checked' : '') +
      ' aria-describedby="' + id + '-desc">' +
      '<span class="cv-opt-name">' + esc(PALETTE_NAMES[v]) + '</span>' +
      '<span class="ap-preview" data-palette-preview="' + v + '" aria-hidden="true"><i></i><i></i></span>' +
      '<span class="cv-opt-desc" id="' + id + '-desc">' + esc(PALETTE_DESCS[v]) + '</span>' +
      '</label>';
  }
  function colourField(k, value) {
    var id = 'ap-custom-' + k;
    return '<label class="ap-colour" for="' + id + '">' +
      '<input type="color" id="' + id + '" name="ap-custom" data-part="' + k + '" value="' + esc(value) + '">' +
      '<span>' + esc(CUSTOM_NAMES[k]) + '</span></label>';
  }
  function paletteNote(c) {
    if (c.palette === 'original') return '';
    if (c.shown === 'light') return 'Colour themes change the Dark theme, so they show while Dark is in use.';
    if (root.getAttribute('data-cv') === 'high-contrast') return 'High contrast is on under Colours, so its own colours are in use.';
    if (c.palette === 'custom' && derive(c.custom).adjusted) return 'Some colours were adjusted so text stays readable.';
    return '';
  }
  function sizeOption(v, on) {
    var id = 'ap-size-' + v;
    return '<label class="ap-size" for="' + id + '">' +
      '<input class="sg-radio" type="radio" name="ap-size" id="' + id + '" value="' + v + '"' + (on ? ' checked' : '') + '>' +
      '<span class="ap-size-name" data-no-i18n>' + v + '%</span>' +
      (v === '100' ? '<span class="ap-tag">Default</span>' : '') +
      '</label>';
  }
  function systemNote(c) { return systemIsLight() ? 'Your system is set to light right now.' : 'Your system is set to dark right now.'; }
  function body() {
    var c = current();
    return '<div class="dialog-box">' +
      '<h2 id="ap-title" tabindex="-1">Display</h2>' +
      '<p class="cv-lead" id="ap-lead">Choose the theme and text size that are easiest for you to read. Game colours such as paint, liveries and clothing always look as they do in the game. Your choices are kept on this computer.</p>' +
      '<fieldset class="cv-opts ap-themes"><legend>Theme</legend>' +
      THEMES.map(function (v) { return themeOption(v, v === c.theme); }).join('') +
      '</fieldset>' +
      '<p class="cv-system" id="ap-system"' + (c.theme === 'system' ? '' : ' hidden') + '>' + esc(systemNote(c)) + '</p>' +
      '<fieldset class="cv-opts ap-palettes" aria-describedby="ap-palette-note"><legend>Colour theme</legend>' +
      PALETTES.map(function (v) { return paletteOption(v, v === c.palette); }).join('') +
      '</fieldset>' +
      '<fieldset class="ap-custom" id="ap-custom"' + (c.palette === 'custom' ? '' : ' hidden') + '><legend>Custom colours</legend>' +
      '<div class="ap-custom-row">' + CUSTOM_PARTS.map(function (k) { return colourField(k, c.custom[k]); }).join('') + '</div>' +
      '</fieldset>' +
      '<p class="cv-note" id="ap-palette-note"' + (paletteNote(c) ? '' : ' hidden') + '>' + esc(paletteNote(c)) + '</p>' +
      '<fieldset class="cv-opts ap-sizes" aria-describedby="ap-size-note"><legend>Text size</legend>' +
      '<div class="ap-size-row">' + SIZES.map(function (v) { return sizeOption(v, v === c.size); }).join('') + '</div>' +
      '</fieldset>' +
      '<p class="cv-note" id="ap-size-note">Larger text makes buttons and fields larger too. Long lines wrap instead of being cut off.</p>' +
      '<p class="vh" id="ap-status" role="status" aria-live="polite"></p>' +
      '<div class="dialog-actions">' +
      '<button class="btn" type="button" id="ap-reset">Reset to default</button>' +
      '<button class="btn" type="button" id="ap-close">Close</button>' +
      '</div></div>';
  }
  function sync() {
    if (!dlg) return;
    var c = current();
    var i, radios = dlg.querySelectorAll('input[name="ap-theme"]');
    for (i = 0; i < radios.length; i++) radios[i].checked = radios[i].value === c.theme;
    radios = dlg.querySelectorAll('input[name="ap-size"]');
    for (i = 0; i < radios.length; i++) radios[i].checked = radios[i].value === c.size;
    radios = dlg.querySelectorAll('input[name="ap-palette"]');
    for (i = 0; i < radios.length; i++) radios[i].checked = radios[i].value === c.palette;
    var custom = dlg.querySelector('#ap-custom');
    if (custom) custom.hidden = c.palette !== 'custom';
    var fields = dlg.querySelectorAll('input[name="ap-custom"]');
    for (i = 0; i < fields.length; i++) if (fields[i] !== document.activeElement && fields[i].value !== c.custom[fields[i].getAttribute('data-part')]) fields[i].value = c.custom[fields[i].getAttribute('data-part')];
    var pv = dlg.querySelector('[data-palette-preview="custom"]');
    if (pv) setVars(pv, derive(c.custom).vars);
    var note = dlg.querySelector('#ap-palette-note');
    if (note) {
      var n = paletteNote(c);
      note.hidden = !n;
      if (note.getAttribute('data-en') !== n) { note.setAttribute('data-en', n); note.textContent = n; }
    }
    var sys = dlg.querySelector('#ap-system');
    if (sys) {
      sys.hidden = c.theme !== 'system';
      var t = systemNote(c);
      if (sys.getAttribute('data-en') !== t) { sys.setAttribute('data-en', t); sys.textContent = t; }
    }
  }
  function say(text) {
    var st = dlg && dlg.querySelector('#ap-status');
    if (!st) return;
    st.textContent = '';
    setTimeout(function () { st.textContent = text; }, 30);
  }
  function stops() {
    var out = [];
    var names = ['ap-theme', 'ap-palette', 'ap-custom', 'ap-size'];
    for (var n = 0; n < names.length; n++) {
      if (names[n] === 'ap-custom') {
        var box = dlg.querySelector('#ap-custom'), fields = dlg.querySelectorAll('input[name="ap-custom"]');
        if (box && !box.hidden) for (var f = 0; f < fields.length; f++) out.push(fields[f]);
        continue;
      }
      var on = dlg.querySelector('input[name="' + names[n] + '"]:checked') || dlg.querySelector('input[name="' + names[n] + '"]');
      if (on) out.push(on);
    }
    var btns = dlg.querySelectorAll('button:not(:disabled)');
    for (var i = 0; i < btns.length; i++) out.push(btns[i]);
    return out;
  }
  function customFrom(field, quiet) {
    var v = {};
    v[field.getAttribute('data-part')] = field.value;
    chooseCustom(v);
    if (!quiet) say(CUSTOM_NAMES[field.getAttribute('data-part')]);
  }
  function close() { if (dlg) dlg.close(); }
  function finish(d) {
    if (d !== dlg) return;
    var back = from;
    from = null; dlg = null;
    d.remove();
    if (back && back.isConnected) back.focus({preventScroll: true});
  }
  function open(opener) {
    if (dlg && dlg.open) return;
    if (dlg) finish(dlg);
    from = opener || (document.activeElement !== document.body ? document.activeElement : null);
    var d = dlg = document.createElement('dialog');
    d.className = 'dialog cv-dlg ap-dlg';
    d.id = 'ap-dialog';
    d.setAttribute('aria-labelledby', 'ap-title');
    d.setAttribute('aria-describedby', 'ap-lead');
    d.innerHTML = body();
    d.addEventListener('change', function (e) {
      var t = e.target;
      if (t && t.name === 'ap-custom') { customFrom(t); return; }
      if (!t || !t.checked) return;
      if (t.name === 'ap-theme') say(THEME_NAMES[chooseTheme(t.value).theme]);
      else if (t.name === 'ap-palette') say(PALETTE_NAMES[choosePalette(t.value).palette]);
      else if (t.name === 'ap-size') say(chooseSize(t.value).size + '%');
    });
    d.addEventListener('input', function (e) { if (e.target && e.target.name === 'ap-custom') customFrom(e.target, true); });
    d.addEventListener('click', function (e) {
      if (e.target === d) { close(); return; }
      var b = e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      if (b.id === 'ap-close') close();
      else if (b.id === 'ap-reset') { reset(); say('Reset to default'); }
    });
    d.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.stopPropagation(); return; }
      if (e.key !== 'Tab') return;
      var s = stops();
      if (!s.length) return;
      var i = s.indexOf(document.activeElement);
      if (i < 0) return;
      var next = e.shiftKey ? (i === 0 ? s.length - 1 : i - 1) : (i === s.length - 1 ? 0 : i + 1);
      e.preventDefault();
      s[next].focus();
    });
    d.addEventListener('close', function () { finish(d); });
    document.body.appendChild(d);
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
    var first = d.querySelector('input[name="ap-theme"]:checked');
    if (first) first.focus();
  }

  function start() {
    var pill = document.getElementById('ap-pill');
    if (pill) pill.addEventListener('click', function () { open(pill); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  window.SGAppearance = {
    THEME_KEY: THEME_KEY,
    SIZE_KEY: SIZE_KEY,
    PALETTE_KEY: PALETTE_KEY,
    CUSTOM_KEY: CUSTOM_KEY,
    THEMES: THEMES.slice(),
    SIZES: SIZES.slice(),
    PALETTES: PALETTES.slice(),
    current: current,
    chooseTheme: chooseTheme,
    chooseSize: chooseSize,
    choosePalette: choosePalette,
    chooseCustom: chooseCustom,
    derive: derive,
    reset: reset,
    open: open,
    close: close
  };
})();
