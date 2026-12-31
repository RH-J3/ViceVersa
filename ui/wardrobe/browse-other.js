// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
export const NAME = 'browse-other';
export const LANE = 'D';
const SLOT_OF = Object.freeze({top: 'tops', bottom: 'bottoms', feet: 'shoes', outer: 'outerwear', hat: 'hats',
  full: 'full', neck: 'neck', gloves: 'gloves', mask: 'masks', watch: 'watches', bracelet: 'bracelets',
  accessory: 'accessories', hair: 'hair', beard: 'beards'});
export function filterOf(slot) { return SLOT_OF[String(slot || '')] || 'other'; }
export function skinOrFull(item) {
  if (!item) return false;
  const slot = String(item.slot || '');
  return item.body === true || slot === 'full' || /^body/i.test(slot);
}
export const SLOT_FILTERS = Object.freeze([
  ['all', 'All', 'grid'], ['tops', 'Tops', 'shirt'], ['bottoms', 'Bottoms', 'pants'], ['shoes', 'Shoes', 'shoe'],
  ['outerwear', 'Outerwear', 'hanger'], ['hats', 'Hats', 'hat'], ['full', 'Full outfits', 'hanger'],
  ['neck', 'Neck', 'tag'], ['gloves', 'Gloves', 'tag'], ['masks', 'Masks', 'tag'], ['watches', 'Watches', 'gem'],
  ['bracelets', 'Bracelets', 'gem'], ['accessories', 'Accessories', 'gem'], ['hair', 'Hair', 'scissors'],
  ['beards', 'Beards', 'scissors'], ['other', 'Other', 'bag']]);
export const POLICE_FILTERS = Object.freeze([
  ['all', 'All', 'grid'], ['hats', 'Hats', 'hat'], ['masks', 'Masks', 'tag'], ['vests', 'Vests and armor', 'armour'], ['belts', 'Belts and badges', 'tag'],
  ['tops', 'Shirts', 'shirt'], ['bottoms', 'Pants', 'pants'], ['boots', 'Boots', 'shoe'], ['gloves', 'Gloves', 'tag'], ['glasses', 'Glasses', 'glasses'],
  ['watches', 'Watches', 'gem']]);
const CHARS = Object.freeze([['lucia', 'Lucia'], ['jason', 'Jason'], ['both', 'Both characters']]);
export const LIMIT_MSG = Object.freeze({
  bad_state: 'The game has no wearable state for this on your character.',
  not_compatible: 'Made for another character. A PS5 may drop it from a saved outfit.',
  not_shown: 'Your Xbox save never shows this one.',
  hides_outfit: 'This one can’t be written to your save.',
  garment_dropped: 'This one can’t be written to your save.',
  unverified_garment: 'Turn on Experimental options to write this one.',
  unowned_garment: 'Turn on Experimental options to write this one.',
  unwritten_garment: 'Turn on Experimental options to write this one.'});
export const HEX8 = /^[0-9a-f]{8}$/;
const TILE_MIN = 112, TILE_GAP = 12, ROW_TEXT = 50, BUFFER = 2;
const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const icon = (name, cls = '') => `<svg class="icon${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

export function catalogFrom(manifest, who, names) {
  const items = manifest && manifest.items && manifest.items[who] ? manifest.items[who] : {};
  const idx = names && typeof names === 'object' ? names : null;
  const out = [];
  for (const id of Object.keys(items)) {
    if (!HEX8.test(id)) continue;
    const g = items[id] || {};
    const gn = typeof g.n === 'string' && g.n ? g.n : '';
    const nm = idx && idx[id] && typeof idx[id].name === 'string' && idx[id].name ? idx[id].name : '';
    out.push({id, who, slot: String(g.slot || ''), filter: filterOf(g.slot), body: g.body === true,
      name: nm || gn || id, hasModel: !!(g.src && g.src.web)});
  }
  out.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1));
  return out;
}

let NAMES = null, namesPending = null;
export function npcNames() { return NAMES; }
export function loadNames() {
  if (NAMES) return Promise.resolve(NAMES);
  if (namesPending) return namesPending;
  if (typeof fetch === 'undefined' || typeof import.meta === 'undefined') { NAMES = {}; return Promise.resolve(NAMES); }
  let url;
  try { const base = new URL(import.meta.url); url = new URL('./npc-names.json' + base.search, base).href; }
  catch { NAMES = {}; return Promise.resolve(NAMES); }
  namesPending = fetch(url, {credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'force-cache'})
    .then(r => (r && r.ok ? r.json() : {}))
    .then(j => { NAMES = j && typeof j === 'object' ? j : {}; namesPending = null; return NAMES; })
    .catch(() => { NAMES = {}; namesPending = null; return NAMES; });
  return namesPending;
}

export function policeFrom(pieces, manifest, who) {
  const items = manifest && manifest.items && manifest.items[who] ? manifest.items[who] : {};
  return pieces.filter(p => p[1] === who && HEX8.test(p[0])).map(([id, w, state, group, name, worn]) => {
    const g = items[id] || {};
    return {id, who: w, state, slot: String(g.slot || ''), filter: group, body: false, name, worn, hasModel: !!(g.src && g.src.web)};
  }).sort((a, b) => b.hasModel - a.hasModel);
}

export function create(ctx = {}, opts = {}) {
  const POLICE = opts.police || null, FILTERS = POLICE ? POLICE_FILTERS : SLOT_FILTERS;
  const bus = ctx.bus, host = ctx.host || {};
  const esc = typeof ctx.esc === 'function' ? ctx.esc : escHtml;
  const tr = (s, ...a) => (typeof ctx.t === 'function' ? ctx.t(s, ...a) : String(s).replace(/\{(\d+)\}/g, (m, i) => a[i] ?? m));
  const emit = (n, d) => { try { return bus?.emit(n, d); } catch { return 0; } };
  const search = () => (typeof window !== 'undefined' ? window.SGSearch : globalThis.SGSearch) || null;
  let el = null, box = null, scroller = null, gridBox = null, spaceEl = null, offs = [], active = false;
  let cat = {lucia: null, jason: null}, filter = 'all', charFilter = null, q = '', list = [], lay = null, raf = 0, previewId = null;
  let addHash = '';
  const picked = ctx.npcPicked || (ctx.npcPicked = {lucia: new Set(), jason: new Set()});

  const curWho = () => { try { const w = ctx.store?.get().who; if (w) return w; } catch {  } return typeof host.who === 'function' ? host.who() : 'lucia'; };
  function manifest() { try { return typeof host.models3d === 'function' ? (host.models3d() || {}).manifest || null : null; } catch { return null; } }
  function catalogue(who) {
    if (cat[who]) return cat[who];
    const m = manifest();
    cat[who] = POLICE ? policeFrom(POLICE.PIECES, m, who) : m ? catalogFrom(m, who, NAMES) : [];
    return cat[who];
  }
  function drawable(id, who) {
    try { const m = manifest(); if (m && m.items && m.items[who] && m.items[who][id] && m.items[who][id].src && m.items[who][id].src.web) return true; } catch {  }
    try { if (ctx.data && ctx.data.item && ctx.data.item(id, who)) return true; } catch {  }
    return false;
  }
  function thumb(id, who) { try { return (ctx.data && ctx.data.thumb && ctx.data.thumb(id, who)) || null; } catch { return null; } }

  function recompute() {
    const want = charFilter || curWho();
    let src = want === 'both' ? [...catalogue('lucia'), ...catalogue('jason')] : catalogue(want).slice();
    if (filter !== 'all') src = src.filter(e => e.filter === filter);
    const S = search(), compiled = q && S ? S.compile(q, {partial: true}) : null;
    if (compiled) {
      const label = f => (FILTERS.find(([k]) => k === f) || [])[1] || '';
      src = src.filter(e => compiled.test([e.name, e.id, e.worn || '', label(e.filter), tr(label(e.filter))]));
    }
    list = src;
  }
  function counts() {
    const want = charFilter || curWho();
    const src = want === 'both' ? [...catalogue('lucia'), ...catalogue('jason')] : catalogue(want);
    const by = {all: src.length};
    for (const e of src) by[e.filter] = (by[e.filter] || 0) + 1;
    return by;
  }

  function metrics() {
    const w = (gridBox && gridBox.clientWidth) || (scroller && scroller.clientWidth) || 320;
    const cols = Math.max(2, Math.floor((w + TILE_GAP) / (TILE_MIN + TILE_GAP)));
    const tileW = Math.floor((w - (cols - 1) * TILE_GAP) / cols);
    const rowH = tileW + ROW_TEXT + TILE_GAP;
    const rows = Math.ceil(list.length / cols);
    return {cols, tileW, rowH, rows, height: rows * rowH};
  }
  function spriteStyle(th) {
    if (!(th.sw > 0 && th.sh > 0)) return '';
    const size = `background-size: ${th.sw * (100 / Math.max(1, th.w))}% ${th.sh * (100 / Math.max(1, th.h))}%;`;
    const pos = `background-position: ${th.sw > th.w ? (th.x / (th.sw - th.w)) * 100 : 0}% ${th.sh > th.h ? (th.y / (th.sh - th.h)) * 100 : 0}%;`;
    return size + pos;
  }
  function tileHtml(e) {
    const th = e.hasModel ? thumb(e.id, e.who) : null;
    const sprite = th && th.sheet ? spriteStyle(th) : '';
    const pic = th && th.url ? `<span class="wdx-oc-pic"><img src="${esc(th.url)}" alt="" loading="lazy" decoding="async" draggable="false" width="256" height="256"></span>`
      : sprite ? `<span class="wdx-oc-pic"><span class="wdx-oc-cell" style="background-image: url(&quot;${esc(th.sheet)}&quot;); ${sprite}"></span></span>`
        : `<span class="wdx-oc-pic wdx-is-ph">${icon(e.hasModel ? 'cube' : 'eyeoff', 'wdx-oc-ic')}</span>`;
    const no3d = e.hasModel ? '' : `<span class="wdx-oc-pill">${icon('eyeoff')}<span>No 3D</span></span>`;
    return `<button type="button" class="wdx-oc-tile${previewId === e.id ? ' wdx-is-preview' : ''}" role="gridcell" data-wdx-oc-try data-wdx-id="${esc(e.id)}" data-wdx-who="${esc(e.who)}" title="${esc(tr('Try on'))}: ${esc(e.name)}" data-no-i18n>
      <span class="wdx-oc-picwrap">${pic}<span class="wdx-oc-badges">${no3d}</span><span class="wdx-oc-on">${icon('check')}</span></span>
      <span class="wdx-oc-txt"><span class="wdx-oc-name" data-no-i18n>${esc(e.name)}</span><span class="wdx-oc-hash" data-no-i18n>${esc(POLICE ? e.worn || tr('Police outfit') : e.id)}</span></span>
      <span class="wdx-oc-limit" data-wdx-oc-limit hidden></span>
    </button>`;
  }
  function paint() {
    if (!spaceEl || !scroller || typeof document === 'undefined') return;
    lay = metrics();
    spaceEl.style.blockSize = lay.height + 'px';
    const sTop = scroller.getBoundingClientRect().top, gTop = spaceEl.getBoundingClientRect().top;
    const above = Math.max(0, sTop - gTop), h = scroller.clientHeight || 600;
    const first = Math.max(0, Math.floor(above / lay.rowH) - BUFFER);
    const last = Math.min(lay.rows - 1, Math.ceil((above + h) / lay.rowH) + BUFFER);
    let html = '';
    for (let r = first; r <= last; r++) {
      html += `<div class="wdx-oc-row" role="row" style="transform: translateY(${r * lay.rowH}px); block-size: ${lay.rowH - TILE_GAP}px; --wdx-oc-cols: ${lay.cols};">`;
      for (let c = 0; c < lay.cols; c++) { const i = r * lay.cols + c; if (i < list.length) html += tileHtml(list[i]); }
      html += '</div>';
    }
    spaceEl.innerHTML = html;
    markWorn();
  }
  function schedule() { if (raf || typeof requestAnimationFrame === 'undefined') return; raf = requestAnimationFrame(() => { raf = 0; paint(); }); }
  function toResults() {
    if (!scroller || !spaceEl) return;
    const gTopContent = spaceEl.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    scroller.scrollTop = Math.max(0, gTopContent - 8);
  }
  function draw() {
    if (!box) return;
    drawFilters();
    recompute();
    drawSets();
    const empty = box.querySelector('[data-wdx-oc-empty]'), loading = box.querySelector('[data-wdx-oc-loading]');
    const ready = !!POLICE || !!manifest();
    if (loading) loading.hidden = ready;
    if (empty) empty.hidden = !(ready && !list.length);
    syncWear();
    paint();
  }
  function drawFilters() {
    const by = counts(), fbar = box.querySelector('[data-wdx-oc-filters]');
    if (fbar) fbar.innerHTML = FILTERS.filter(([k]) => k === 'all' || by[k]).map(([k, label, ic]) =>
      `<button type="button" class="wdx-oc-chip${filter === k ? ' wdx-is-on' : ''}" data-wdx-oc-filter="${k}" aria-pressed="${filter === k}">${icon(ic)}<span>${esc(tr(label))}</span><span class="wdx-oc-n" data-no-i18n>${by[k] || 0}</span></button>`).join('');
    const cbar = box.querySelector('[data-wdx-oc-chars]'), want = charFilter || curWho();
    if (cbar) for (const b of cbar.querySelectorAll('[data-wdx-oc-char]')) {
      const on = b.dataset.wdxOcChar === want; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('wdx-is-on', on);
    }
  }

  const setsNow = () => (POLICE ? POLICE.SETS.filter(s => s[1] === curWho()) : []);
  function cellHtml(id, who) {
    const th = thumb(id, who), sprite = th && th.sheet ? spriteStyle(th) : '';
    return th && th.url ? `<span class="wdx-oc-mini"><img src="${esc(th.url)}" alt="" loading="lazy" decoding="async" draggable="false" width="128" height="128"></span>`
      : sprite ? `<span class="wdx-oc-mini"><span class="wdx-oc-cell" style="background-image: url(&quot;${esc(th.sheet)}&quot;); ${sprite}"></span></span>` : '';
  }
  const LEAD = ['vests', 'tops', 'hats', 'bottoms', 'boots', 'belts'];
  function leadOf(kits, who) {
    const g = Object.fromEntries(POLICE.PIECES.filter(p => p[1] === who).map(p => [p[0], p[3]]));
    return LEAD.map(k => (kits.find(([id]) => g[id] === k) || [])[0]).filter(Boolean);
  }
  function drawSets() {
    const wrap = box.querySelector('[data-wdx-oc-sets]');
    if (!wrap) return;
    const S = search(), compiled = q && S ? S.compile(q, {partial: true}) : null;
    const sets = filter === 'all' ? setsNow().filter(([, , name]) => !compiled || compiled.test([name, tr(name)])) : [];
    wrap.hidden = !sets.length;
    const no3d = noModels();
    wrap.querySelector('[data-wdx-oc-setlist]').innerHTML = sets.map(([id, who, name, kits]) => {
      const lost = no3d ? kits.filter(([k]) => no3d.has(k)).length : 0;
      const pics = leadOf(kits, who).map(k => cellHtml(k, who)).filter(Boolean).slice(0, 4).join('');
      return `<li><button type="button" class="wdx-oc-set" data-wdx-oc-set="${esc(id)}" aria-pressed="false"><span class="wdx-oc-setpic" aria-hidden="true">${pics || icon('armour', 'wdx-oc-ic')}</span>
        <span class="wdx-oc-settxt"><span class="wdx-oc-name">${esc(tr(name))}</span><span class="wdx-oc-hash">${esc(tr('{0} pieces', kits.length))}</span>${lost ? `<span class="wdx-oc-hash">${esc(tr('{0} not shown in 3D', lost))}</span>` : ''}</span><span class="wdx-oc-on">${icon('check')}</span></button></li>`;
    }).join('');
    markSets();
  }
  function noModels() {
    if (!manifest()) return null;
    return new Set((cat[curWho()] || []).filter(p => !p.hasModel).map(p => p.id));
  }
  function markSets() {
    if (!POLICE || !box) return;
    const on = new Set(wornKits(curWho()).map(k => k[0]));
    const best = POLICE.SETS.filter(s => s[1] === curWho() && s[3].every(([id]) => on.has(id))).sort((a, b) => b[3].length - a[3].length)[0];
    for (const b of box.querySelectorAll('[data-wdx-oc-set]')) {
      const all = !!best && best[0] === b.dataset.wdxOcSet;
      b.setAttribute('aria-pressed', String(all)); b.classList.toggle('wdx-is-worn', all);
    }
  }
  function wearUniform(id) {
    const s = POLICE.SETS.find(x => x[0] === id);
    if (!s || !ctx.looks || typeof ctx.looks.wear !== 'function') return;
    const [, who, name, kits] = s;
    previewOff();
    picked[who] = new Set([...(picked[who] || []), ...kits.map(k => k[0])]);
    ctx.looks.wear({id: `police:${id}`, who, source: 'story', name: tr(name), outfit: {who, kits, allowUnwritten: true, untested: true}});
  }

  function markWorn() {
    if (!box || !ctx.builder || typeof ctx.builder.status !== 'function') return;
    const codes = {}, on = {lucia: new Set(wornKits('lucia').map(k => k[0])), jason: new Set(wornKits('jason').map(k => k[0]))};
    try { for (const w of ['lucia', 'jason']) for (const b of (ctx.builder.blockers ? ctx.builder.blockers(w) : []) || []) for (const id of (b.ids || [])) codes[id] = b.code; } catch {  }
    for (const t of box.querySelectorAll('[data-wdx-oc-try]')) {
      const id = t.dataset.wdxId, w = t.dataset.wdxWho, limit = t.querySelector('[data-wdx-oc-limit]');
      const worn = !!on[w] && on[w].has(id);
      t.classList.toggle('wdx-is-worn', worn);
      t.setAttribute('aria-selected', String(worn));
      let st = 'unknown';
      try { st = ctx.builder.status(id, w) || 'unknown'; } catch { st = 'unknown'; }
      const code = codes[id], msg = code && LIMIT_MSG[code] ? tr(LIMIT_MSG[code]) : (worn && st === 'refused' ? tr('This one can’t be written to your save.') : '');
      if (limit) { if (msg) { limit.textContent = msg; limit.hidden = false; limit.dataset.wdxState = st; } else { limit.textContent = ''; limit.hidden = true; } }
    }
  }

  const NAME_OF = {lucia: 'Lucia', jason: 'Jason'};
  function npcInfo() { try { return typeof host.npcWearInfo === 'function' ? host.npcWearInfo() : null; } catch { return null; } }
  function expOn() { try { return typeof host.experimental === 'function' ? !!host.experimental() : false; } catch { return false; } }
  function wornKits(who) { try { return (ctx.builder && typeof ctx.builder.target === 'function' ? ctx.builder.target(who)?.kits : null) || []; } catch { return []; } }
  const kitKey = kits => (kits || []).map(k => k[0] + ':' + k[1]).sort().join(',');
  function nameOf(id, who) {
    try { const hit = catalogue(who).find(e => e.id === id); if (hit && hit.name) return hit.name; } catch {  }
    return id;
  }
  function nameList(ids, who) {
    const shown = ids.slice(0, 3).map(h => nameOf(h, who));
    return esc(shown.join(', ')) + (ids.length > 3 ? esc(tr(' and {0} more', ids.length - 3)) : '');
  }
  function syncWear() {
    const info = npcInfo();
    if (!info || typeof host.npcWearStage !== 'function') { drawWear(null); return; }
    const exp = expOn(), view = {};
    for (const who of ['lucia', 'jason']) {
      const w = info[who] || {};
      const offer = new Set((w.offer || []).map(x => x.hash));
      const already = new Set(w.worn || []);
      const stateOf = {}; for (const k of wornKits(who)) if (HEX8.test(k[0] || '')) stateOf[k[0]] = k[1];
      const set = picked[who] || (picked[who] = new Set());
      for (const h of [...set]) if (!(h in stateOf)) set.delete(h);
      const requested = [...set].filter(h => !already.has(h));
      const withData = requested.filter(h => offer.has(h));
      const own = h => { try { return !!ctx.data?.item?.(h, who); } catch { return false; } };
      const noData = requested.filter(h => !offer.has(h) && !own(h));
      const cap = Number.isInteger(w.cap) ? w.cap : 0;
      const free = Number.isInteger(w.free) ? Math.max(0, w.free) : cap;
      const canWrite = exp && w.on === true;
      const placed = canWrite ? withData.slice(0, free) : [];
      const overBudget = canWrite ? withData.slice(free) : (canWrite ? [] : withData);
      const kits = placed.map(h => [h, stateOf[h]]).filter(k => HEX8.test(k[1] || ''));
      try { if (kitKey(host.npcWearGet ? host.npcWearGet(who) : []) !== kitKey(kits)) host.npcWearStage(who, kits.length ? kits : null); } catch {  }
      view[who] = {on: w.on === true, exp, free, cap, placed, overBudget, noData};
    }
    drawWear(view);
  }
  function drawWear(view) {
    const tray = box && box.querySelector('[data-wdx-oc-wear]');
    if (!tray) return;
    const who = charFilter === 'both' ? curWho() : (charFilter || curWho()), some = x => (x || []).length > 0;
    if (!view || POLICE && !some(view[who]?.placed) && !some(view[who]?.overBudget) && !some(view[who]?.noData)) { tray.hidden = true; tray.innerHTML = ''; return; }
    const v = view[who] || {}, name = NAME_OF[who] || tr('This character');
    const other = who === 'lucia' ? 'jason' : 'lucia', ov = view[other] || {};
    const plural = (n, one, many) => tr(n === 1 ? one : many, n);
    const placed = v.placed || [], over = v.overBudget || [], noData = v.noData || [];
    let head, body = '', tone = 'info';
    if (!v.exp) {
      head = tr('Wear NPC pieces for real');
      body = `<p class="wdx-oc-wear-line">${esc(tr('Turn on Experimental options to write worn NPC pieces with their render data, so the game can draw them.'))}</p>`;
    } else if (!v.on) {
      head = tr('Wear NPC pieces for real');
      body = `<p class="wdx-oc-wear-line">${esc(tr('{0} is wearing a saved outfit. NPC pieces can be written with render data only onto the outfit the character has on.', name))}</p>`;
    } else {
      const freeAfter = Math.max(0, v.free - placed.length);
      head = placed.length ? plural(placed.length, '{0} NPC piece will be written with its render data', '{0} NPC pieces will be written with their render data')
        : tr('Tap NPC pieces to wear them on {0} for real', name);
      if (placed.length) body += `<p class="wdx-oc-wear-list" data-no-i18n>${nameList(placed, who)}</p>`;
      body += `<p class="wdx-oc-wear-budget" data-no-i18n>${esc(tr('{0} can hold about {1} more.', name, freeAfter))}</p>`;
      if (over.length) { tone = 'warn';
        body += `<p class="wdx-oc-wear-warn">${icon('sign-caution')}<span>${esc(plural(over.length,
          'The render cache is full, so this one is not written (take one off to fit it):', 'The render cache is full, so these are not written (take some off to fit them):'))} <span data-no-i18n>${nameList(over, who)}</span></span></p>`; }
      if (noData.length) { if (tone !== 'warn') tone = 'warn';
        body += `<p class="wdx-oc-wear-warn">${icon('eyeoff')}<span>${esc(plural(noData.length,
          'This one has no drawing data, so it shows here but can’t draw in the game on a console:', 'These have no drawing data, so they show here but can’t draw in the game on a console:'))} <span data-no-i18n>${nameList(noData, who)}</span></span></p>`; }
      body += `<p class="wdx-oc-wear-note">${esc(tr('Experimental: placement is not tested on a console yet, so a piece may not show in game.'))}</p>`;
      if (ov.placed && ov.placed.length) body += `<p class="wdx-oc-wear-other" data-no-i18n>${esc(tr('{0}: {1} also set.', NAME_OF[other], ov.placed.length))}</p>`;
    }
    tray.hidden = false;
    tray.dataset.wdxTone = tone;
    tray.innerHTML = `<p class="wdx-oc-wear-h">${icon('user')}<span>${esc(head)}</span></p>${body}`;
  }

  async function ensureWho(w) {
    if (w === 'both' || w === curWho()) return;
    if (typeof ctx.setWho === 'function') { try { await ctx.setWho(w); } catch {  } }
  }
  function skinFull(id, who) { try { const m = manifest(); return skinOrFull(m && m.items && m.items[who] ? m.items[who][id] : null); } catch { return false; } }
  async function tryOn(id, who) {
    if (!HEX8.test(id || '')) return;
    if (who && who !== 'both') await ensureWho(who);
    const w = who && who !== 'both' ? who : curWho();
    const onNow = wornKits(w).some(k => k[0] === id);
    if (!picked[w]) picked[w] = new Set();
    if (onNow) picked[w].delete(id); else picked[w].add(id);
    const row = POLICE && POLICE.PIECES.find(p => p[0] === id && p[1] === w);
    if (onNow) emit('item:try', {id, who: w, off: true});
    else emit('item:try', {id, who: w, force: true, skin: skinFull(id, w), ...(row ? {state: row[2]} : {})});
    setTimeout(markWorn, 0);
  }
  function previewOn(id, who) {
    if (!HEX8.test(id || '') || (who && who !== 'both' && who !== curWho())) return;
    previewId = id;
    emit('item:preview', {id, who: curWho()});
  }
  function previewOff(id) { if (previewId) { emit('item:preview-end', {id: id || previewId}); previewId = null; } }

  function setAdd(v) {
    addHash = String(v || '').trim().toLowerCase().replace(/^0x/, '');
    const ok = HEX8.test(addHash), info = box.querySelector('[data-wdx-oc-addinfo]'), btn = box.querySelector('[data-wdx-oc-addtry]');
    const has = ok && drawable(addHash, curWho());
    if (btn) btn.disabled = !ok;
    if (info) {
      info.hidden = !ok;
      if (ok) info.innerHTML = `<span class="wdx-oc-pic ${has ? '' : 'wdx-is-ph'}">${has ? '' : icon('eyeoff', 'wdx-oc-ic')}</span><span class="wdx-oc-addtxt"><span data-no-i18n>${esc(addHash)}</span><span class="wdx-oc-sub">${esc(has ? tr('Previewed on the model.') : tr('No 3D model'))}</span></span>`;
    }
    if (ok && has) previewOn(addHash, curWho()); else previewOff();
  }

  function onClick(e) {
    const f = e.target.closest && e.target.closest('[data-wdx-oc-filter]');
    if (f) { filter = f.dataset.wdxOcFilter; draw(); toResults(); return; }
    const c = e.target.closest && e.target.closest('[data-wdx-oc-char]');
    if (c) { charFilter = c.dataset.wdxOcChar; const w = charFilter; if (w !== 'both') ensureWho(w).then(() => { cat = {lucia: null, jason: null}; draw(); toResults(); }); else { draw(); toResults(); } return; }
    if (e.target.closest && e.target.closest('[data-wdx-oc-qclear]')) { q = ''; const i = box.querySelector('[data-wdx-oc-q]'); if (i) i.value = ''; box.querySelector('[data-wdx-oc-qx]').hidden = true; draw(); return; }
    if (e.target.closest && e.target.closest('[data-wdx-oc-addtry]')) { if (HEX8.test(addHash)) tryOn(addHash, curWho()); return; }
    const u = e.target.closest && e.target.closest('[data-wdx-oc-set]');
    if (u) { wearUniform(u.dataset.wdxOcSet); return; }
    const t = e.target.closest && e.target.closest('[data-wdx-oc-try]');
    if (t) { tryOn(t.dataset.wdxId, t.dataset.wdxWho); }
  }
  function onInput(e) {
    if (e.target.matches && e.target.matches('[data-wdx-oc-q]')) { q = e.target.value || ''; box.querySelector('[data-wdx-oc-qx]').hidden = !q; draw(); return; }
    if (e.target.matches && e.target.matches('[data-wdx-oc-add]')) { setAdd(e.target.value); }
  }
  function onOver(e) { const t = e.target.closest && e.target.closest('[data-wdx-oc-try]'); if (t) previewOn(t.dataset.wdxId, t.dataset.wdxWho); }
  function onOut(e) { const t = e.target.closest && e.target.closest('[data-wdx-oc-try]'); if (t && previewId === t.dataset.wdxId) previewOff(t.dataset.wdxId); }

  function mount(hostEl) {
    el = hostEl;
    if (!el || typeof document === 'undefined') return;
    if (ctx.css) ctx.css('browse-other.css');
    const searchHtml = label => `<div class="wdx-oc-search">${icon('search', 'wdx-oc-sicon')}
          <input type="search" class="wdx-oc-q" data-wdx-oc-q placeholder="${label}" aria-label="${label}" autocomplete="off" spellcheck="false" enterkeyhint="search">
          <button type="button" class="wdx-oc-qx" data-wdx-oc-qx aria-label="Clear the search" hidden>${icon('x')}</button>
        </div>`;
    if (POLICE) el.insertAdjacentHTML('beforeend', `<div class="wdx-oc wdx-oc-police" data-wdx-oc-root hidden>
      <div class="wdx-oc-top">
        ${searchHtml('Search police wear')}
        <div class="wdx-oc-cats" data-wdx-oc-filters role="group" aria-label="Category"></div>
        <div class="wdx-oc-wear" data-wdx-oc-wear role="status" hidden></div>
        <section class="wdx-oc-sets" data-wdx-oc-sets aria-labelledby="wdx-oc-sets-h" hidden>
          <h4 id="wdx-oc-sets-h">Uniforms</h4>
          <ul data-wdx-oc-setlist></ul>
          <button type="button" class="wdx-oc-play" data-wdx-chars data-wdx-chars-find="police">${icon('user')}<span class="wdx-oc-settxt"><span class="wdx-oc-name">Play as a police officer</span><span class="wdx-oc-hash">Pick one of the game’s own officers as your character’s look</span></span>${icon('chevron-right')}</button>
        </section>
        <h4 class="wdx-oc-ph">Pieces</h4>
      </div>
      <div class="wdx-oc-grid" data-wdx-oc-scroll>
        <div class="wdx-oc-space" data-wdx-oc-space role="grid" aria-label="Police wear"></div>
        <p class="wdx-oc-empty" data-wdx-oc-empty hidden>Nothing matches. Try fewer words, another category or fewer filters.</p>
      </div>
      <details class="wd3-fold wdx-oc-fold wdx-oc-more"><summary>${icon('chevron-down')}<span>How it works</span></summary>
        <div class="wd3-fold-body">
          <p>A uniform replaces the whole outfit, a piece goes on over what is worn. Undo brings the old outfit back.</p>
          <p>Some officers in the game wear a shirt that is part of their body. That one can’t be taken over, so the uniforms here use the closest real shirt.</p>
          <p>Many of these pieces belong to other characters. They are experimental and not tested on a console yet, so keep a backup of your save.</p>
        </div>
      </details>
    </div>`);
    const intro = `<p class="wdx-oc-lead">Every clothing item in the game, other characters’ pieces included. Try one on, or add a code.</p>
    <div class="wdx-oc-meta">
      <details class="wd3-fold wdx-oc-fold"><summary>${icon('chevron-down')}<span>How it works</span></summary>
        <div class="wd3-fold-body">
          <p>Every clothing item in the game, other characters’ pieces included. Try one on, or paste any item code below. Some have no 3D model yet. You can force a piece the game did not give you, so please read the warning below.</p>
          <p>These are NPC-only and other non-shop garments, so a piece can be experimental and may not show in the game yet. A forced NPC piece only applies when you turn on Try NPC-only clothes in Wear it now.</p>
        </div>
      </details>
      <details class="wd3-fold wdx-oc-fold wdx-oc-cautionfold"><summary>${icon('sign-caution')}<span>Warning: forcing a piece the game did not give you</span></summary>
        <div class="wd3-fold-body">
          <p>This can make the outfit not show in the game, load a default look or a wrong skin, not carry to a console, or in rare cases stop a save loading. It is best effort from community data, it changes the bytes in your save, and it is not tested on a console. Keep a backup first.</p>
        </div>
      </details>
    </div>`;
    if (!POLICE) el.insertAdjacentHTML('beforeend', `<div class="wdx-oc" data-wdx-oc-root hidden>
      <div class="wdx-oc-top">
        ${host.studio ? '' : intro}
        <div class="wdx-oc-chars" data-wdx-oc-chars role="group" aria-label="Character">${CHARS.map(([k, l]) => `<button type="button" class="wdx-oc-charb" data-wdx-oc-char="${k}" aria-pressed="false">${esc(l)}</button>`).join('')}</div>
        ${searchHtml('Search every piece')}
        <div class="wdx-oc-cats" data-wdx-oc-filters role="group" aria-label="Category"></div>
        <details class="wd3-fold wdx-oc-fold wdx-oc-addfold"><summary>${icon('chevron-down')}<span>Add any item</span></summary>
          <div class="wd3-fold-body">
            <div class="wdx-oc-addrow">
              <input type="text" id="wdx-oc-add" class="wdx-oc-addinput" data-wdx-oc-add placeholder="Type or paste an item code (8 hex)" aria-label="Add any item" autocomplete="off" spellcheck="false" maxlength="10">
              <button type="button" class="btn small primary wdx-oc-addb" data-wdx-oc-addtry disabled>Try on</button>
            </div>
            <div class="wdx-oc-addinfo" data-wdx-oc-addinfo hidden></div>
          </div>
        </details>
        <div class="wdx-oc-wear" data-wdx-oc-wear role="status" hidden></div>
      </div>
      <div class="wdx-oc-grid" data-wdx-oc-scroll>
        <div class="wdx-oc-space" data-wdx-oc-space role="grid" aria-label="NPC clothes"></div>
        <p class="wdx-oc-empty" data-wdx-oc-empty hidden>Nothing matches. Try fewer words, another category or fewer filters.</p>
        <p class="wdx-oc-loading" data-wdx-oc-loading>Loading the wardrobe…</p>
      </div>
      ${host.studio ? intro : ''}
    </div>`);
    box = el.lastElementChild;
    scroller = box;
    gridBox = box.querySelector('[data-wdx-oc-scroll]');
    spaceEl = box.querySelector('[data-wdx-oc-space]');
    const sig = ctx.signal ? {signal: ctx.signal} : {};
    const on = (t, n, f, o) => { t.addEventListener(n, f, {...sig, ...(o || {})}); offs.push(() => t.removeEventListener(n, f, o)); };
    on(box, 'click', onClick);
    on(box, 'input', onInput);
    on(scroller, 'scroll', schedule, {passive: true});
    on(spaceEl, 'pointerover', onOver);
    on(spaceEl, 'pointerout', onOut);
    if (typeof ResizeObserver !== 'undefined') { const ro = new ResizeObserver(() => schedule()); ro.observe(scroller); offs.push(() => ro.disconnect()); }
    if (bus) {
      offs.push(bus.on('char:change', () => { if (charFilter !== 'both') { if (charFilter) charFilter = curWho(); previewOff(); q = ''; const i = box && box.querySelector('[data-wdx-oc-q]'); if (i) i.value = ''; } if (active) draw(); }));
      offs.push(bus.on('host:update', () => { cat = {lucia: null, jason: null}; if (active) draw(); }));
      offs.push(bus.on('check:result', () => { if (active) markWorn(); }));
      offs.push(bus.on('outfit:change', () => { if (active) { markWorn(); markSets(); syncWear(); } }));
    }
  }
  async function activate() {
    active = true;
    if (box) box.hidden = false;
    if (!POLICE) charFilter = charFilter || curWho();
    if (!manifest() && typeof host.loadModels3d === 'function') { try { host.loadModels3d(); } catch {  } }
    if (!NAMES && !POLICE) { try { loadNames().then(() => { cat = {lucia: null, jason: null}; if (active) draw(); }).catch(() => {}); } catch {  } }
    try { if (ctx.data && ctx.data.load && !(ctx.data.ready && ctx.data.ready(curWho()))) await ctx.data.load(curWho()); } catch {  }
    draw();
  }
  function deactivate() { active = false; previewOff(); if (box) box.hidden = true; }
  function focusSearch() { try { box && box.querySelector('[data-wdx-oc-q]') && box.querySelector('[data-wdx-oc-q]').focus(); } catch {  } }
  function refresh() { if (active) draw(); }
  function dispose() {
    if (raf && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(raf);
    raf = 0;
    for (const f of offs.splice(0)) { try { f(); } catch {  } }
    if (box && box.remove) box.remove();
    el = box = scroller = gridBox = spaceEl = null;
    active = false;
  }
  return {NAME, mount, activate, deactivate, refresh, focusSearch, dispose};
}
