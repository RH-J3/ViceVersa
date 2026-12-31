// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
export const NAME = 'worn';
export const MOODS = Object.freeze([
  ['calm', 'sun-moon', 'Calm', 'Quiet colours that go together'],
  ['wild', 'sparkles', 'Wild', 'Any colour, and more on top'],
  ['colours', 'palette', 'Only colours', 'Keep the clothes, change their colours']]);
export const DOTS = 6;
const AHEAD = 6;

export function rgbOf(s) {
  const h = /^#([0-9a-f]{6})$/i.exec(String(s || '').trim());
  if (h) return [0, 2, 4].map(i => parseInt(h[1].slice(i, i + 2), 16));
  const n = String(s || '').match(/\d+(\.\d+)?/g);
  return n && n.length >= 3 ? n.slice(0, 3).map(Number) : null;
}
export function nearest(list, to) {
  const a = rgbOf(to?.rgb);
  let best = null, d = Infinity;
  if (a) for (const x of list) {
    const c = rgbOf(x.colour?.rgb);
    if (!c) continue;
    const m = (a[0] + c[0]) / 2, r = a[0] - c[0], g = a[1] - c[1], b = a[2] - c[2];
    const e = (2 + m / 256) * r * r + 4 * g * g + (2 + (255 - m) / 256) * b * b;
    if (e < d) { d = e; best = x; }
  }
  return best || list.find(x => to?.family && x.colour?.family === to.family) || list[0] || null;
}

export function create(ctx = {}, b = {}) {
  const store = ctx.store, bus = ctx.bus, host = ctx.host || {}, {el, ic, esc, tt, item} = b;
  const offs = [];
  let gone = false, lastPick = null, pickedAt = 0, dockWas = null;
  const shell = () => el?.closest?.('[data-wdx-shell]') || null;
  const layout = () => { try { return ctx.layout?.() || 'desktop'; } catch { return 'desktop'; } };
  const docked = () => ['desktop', 'compact'].includes(layout()) && (!!document.body?.classList.contains('vv-room') || !!shell()?.closest?.('[data-wdx-ahead]')) && !store?.get?.().ui?.photo;
  const phone = () => layout() === 'phone', strip = () => phone() || layout() === 'tablet';

  const cats = () => ctx.exports?.data?.CATEGORIES || [], subs = () => ctx.exports?.data?.SUBS || [];
  const kindOf = it => (it && (subs().find(s => s[0] === it.cat && s[1] === it.sub)?.[2] || cats().find(c => c[0] === it.cat)?.[1])) || '';
  const rank = (p, w) => { const it = item(p.id, w), c = cats().findIndex(x => x[0] === it?.cat), s = subs().findIndex(x => x[0] === it?.cat && x[1] === it?.sub); return (c < 0 ? 99 : c) * 100 + (s < 0 ? 99 : s); };
  const sorted = (pieces, w) => pieces.map((p, i) => [rank(p, w), i, p]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(x => x[2]);
  const may = (id, w, is) => { const s = b.status(id, w); return s === 'safe' || s === 'added' || (s === is && (s === 'experimental' || s === 'unknown')); };
  function colours(id, w) {
    const it = item(id, w), is = b.status(id, w);
    const list = [...new Set(it?.colours || [])].filter(c => c === id || may(c, w, is));
    return list.length > 1 ? list : [];
  }
  const cache = new Map();
  function styles(id, w) {
    const it = item(id, w);
    if (!it || typeof ctx.data?.query !== 'function') return [];
    const o = b.now(w), is = b.status(id, w), part = b.part(id, w), slot = b.wslot(id, w), solid = !!it.m3d;
    const key = [w, it.cat, it.sub, part, slot, is === 'experimental' || is === 'unknown' ? is : '', solid, !!o.allowUnwritten, !!o.allowUntested, !!o.acknowledgeUnverified].join('|');
    let list = cache.get(key);
    if (!list) {
      let ids = [];
      try { ids = ctx.data.query({who: w, cat: it.cat, ...(it.sub ? {sub: it.sub} : {}), sort: 'name', limit: Infinity})?.ids || []; } catch { ids = []; }
      const seen = new Set();
      list = [];
      for (const x of ids) {
        const y = item(x, w);
        if (!y || seen.has(y.model) || (y.sub || '') !== (it.sub || '') || b.part(x, w) !== part || b.wslot(x, w) !== slot || (solid && !y.m3d)) continue;
        const good = (y.colours || [x]).find(c => may(c, w, is));
        if (!good && y.model !== it.model) continue;
        seen.add(y.model); list.push([y.model, good || x]);
      }
      cache.set(key, list);
    }
    return list.some(x => x[0] === it.model) ? list : [[it.model, id], ...list];
  }
  function step(id, by) {
    const w = b.who(), it = item(id, w), list = styles(id, w), worn = new Set(b.now(w).pieces.map(p => p.id));
    if (!it || list.length < 2) return false;
    const at = list.findIndex(x => x[0] === it.model), is = b.status(id, w);
    for (let k = 1; k < list.length; k++) {
      const x = list[(at + by * k + list.length * k) % list.length], cs = (item(x[1], w)?.colours || [x[1]]).filter(c => !worn.has(c) && may(c, w, is));
      const to = nearest((cs.length ? cs : [x[1]]).map(c => item(c, w)).filter(Boolean), it.colour)?.id;
      if (to && !worn.has(to)) return b.apply({type: 'swap', id, to});
    }
    return false;
  }
  function savedFor(p, w) {
    const s = store.get().saved[w];
    if (!s) return null;
    const own = s.pieces.find(x => x.id === p.id);
    if (own) { const was = b.stateOf(own, w), is = b.stateOf(p, w); return {same: was === is, id: p.id, state: own.state}; }
    const worn = new Set(b.now(w).pieces.map(x => x.id));
    const old = s.pieces.find(x => { if (worn.has(x.id)) return false; const r = b.clash(p.id, x.id, w); return !!r && r !== 'layer'; });
    return {same: false, id: old?.id || null, state: old?.state || null};
  }

  const dot = (p, c, w, i = 0) => {
    const x = item(c, w), rgb = rgbOf(x?.colour?.rgb), name = x?.colour?.name || x?.name || '', on = c === p.id;
    return `<button type="button" class="wdx-wn-dot${on ? ' wdx-is-on' : ''}" data-wdx-wn="colour" data-wdx-id="${p.id}" data-wdx-to="${c}" aria-pressed="${on}" tabindex="${i ? -1 : 0}" aria-label="${esc(name)}" title="${esc(name)}" data-no-i18n${rgb ? ` style="--wdx-c: rgb(${rgb.join(' ')})"` : ''}></button>`;
  };
  function sub(p, w, d, full = false) {
    const it = item(p.id, w), kind = kindOf(it), col = it?.colour?.name || '', from = savedFor(p, w);
    return `${kind || col ? `<span class="wdx-wn-kind">${kind ? `<span>${esc(kind)}</span>` : ''}${col ? `<span data-no-i18n>${esc(col)}</span>` : ''}</span>` : ''}${d.s === 'safe' || d.s === 'unknown' ? '' : b.badge(d.s)}${
      from && !from.same ? '<span class="wdx-wn-mark">Changed</span>' : from ? `<span class="wdx-wn-mark wdx-is-saved" title="From your save">${ic('save')}<span class="${full ? '' : 'vh'}">From your save</span></span>` : ''}`;
  }
  const lockBtn = (p, words) => `<button type="button" class="wdx-wn-lock" data-wdx-b="pin" data-wdx-id="${p.id}" aria-pressed="${!!p.pinned}" title="Lock: it stays when you try a look or a surprise"${words ? '' : ' tabindex="-1"'}>${ic('lock')}<span class="${words ? 'wdx-wn-w' : 'vh'}">Lock</span></button>`;
  function dots(p, w, sel) {
    if (strip()) {
      const from = savedFor(p, w), m = [p.pinned ? ic('lock') : '', p.hidden ? ic('eyeoff') : '', from && !from.same ? '<i></i>' : ''].join('');
      return m ? `<span class="wdx-wn-corner" aria-hidden="true">${m}</span>` : '';
    }
    if (!docked() || sel) return '';
    const cs = colours(p.id, w);
    let list = cs.slice(0, DOTS);
    if (cs.length && !list.includes(p.id)) list = [...list.slice(0, DOTS - 1), p.id];
    return `${lockBtn(p, false)}${cs.length ? `<div class="wdx-wn-dots" role="group" aria-label="Colours">${list.map(c => dot(p, c, w, 1)).join('')}${cs.length > list.length ? `<span class="wdx-wn-n" aria-hidden="true">+${cs.length - list.length}</span>` : ''}</div>` : ''}`;
  }
  function tools(p, w) {
    const cs = colours(p.id, w), st = styles(p.id, w), it = item(p.id, w), at = st.findIndex(x => x[0] === it?.model), from = savedFor(p, w);
    const first = Math.max(0, cs.indexOf(p.id));
    const arrow = (by, words, icon) => `<button type="button" class="wdx-wn-step${by < 0 ? ' wdx-is-back' : ''}" data-wdx-wn="step" data-wdx-id="${p.id}" data-wdx-d="${by}" aria-label="${words}" title="${words}">${ic(icon)}</button>`;
    return `<div class="wdx-wn-tools">${cs.length ? `<div class="wdx-wn-row"><div class="wdx-wn-dots wdx-is-all" role="group" aria-label="Colours">${cs.map((c, i) => dot(p, c, w, i === first ? 0 : 1)).join('')}</div></div>` : ''}${
      st.length > 1 ? `<div class="wdx-wn-row wdx-wn-style">${arrow(-1, 'Previous style', 'chevron-right')}<span class="wdx-wn-style-t"><span>Style ${at + 1} of ${st.length}</span></span>${arrow(1, 'Next style', 'chevron-right')}</div>` : ''}${
      from && !from.same && from.id ? `<button type="button" class="wdx-wn-back" data-wdx-wn="put-back" data-wdx-id="${p.id}">${ic('restore')}<span>${from.id === p.id ? 'Wear it as in your save' : 'Put back what your save has here'}</span></button>` : ''}</div>`;
  }
  function acts(p, w, d) {
    const fav = b.canFav() && b.isFav(p.id, w);
    const x = (k, on, icon, words, more = '') => `<button type="button" class="wdx-wn-act" data-wdx-b="${k}" data-wdx-id="${p.id}"${on === null ? '' : ` aria-pressed="${on}"`}${more}>${ic(icon)}<span class="wdx-wn-w">${words}</span></button>`;
    return x('pin', !!p.pinned, 'lock', 'Lock', ' title="Lock: it stays when you try a look or a surprise"') + (b.canFav() ? x('fav-sel', fav, 'heart', 'Favourite') : '')
      + x('hide', !!p.hidden, p.hidden ? 'eyeoff' : 'eye', 'Hide', ' title="Hide in the 3D view"') + x('off', null, 'x', 'Take off');
  }
  const same = w => { const d = b.diff(w); return !d.added.length && !d.removed.length && !d.changed.length; };
  function head(w) {
    const s = store.get().saved[w];
    return `<button type="button" class="btn small quiet" data-wdx-wn="undo" ${store.canUndo(w) ? '' : 'disabled'}>${ic('undo', 'icon wdx-flip')}<span>Undo</span></button>${s ? `<button type="button" class="btn small quiet" data-wdx-wn="restore" ${same(w) ? 'disabled' : ''}>${ic('restore')}<span>Back to the save</span></button>` : ''}`;
  }
  function bar(w) {
    const roll = typeof ctx.looks?.randomise === 'function' && !!ctx.data?.query, shape = hasBody(w);
    if (!roll && !shape) return '';
    return `<div class="wdx-wn-bar">${roll ? `<div class="wdx-wn-roll" role="group" aria-labelledby="wdx-wn-roll-h"><span class="wdx-wn-roll-h" id="wdx-wn-roll-h">Surprise me</span>${
      MOODS.map(([k, icon, words, help]) => `<button type="button" class="wdx-wn-mood" data-wdx-wn="roll" data-wdx-mood="${k}" title="${help}">${ic(icon)}<span>${words}</span></button>`).join('')}</div>` : ''}${
      shape ? `<button type="button" class="wdx-wn-shape" data-wdx-wn="body" aria-expanded="false">${ic('user')}<span>Body shape</span>${ic('chevron-right', 'icon wdx-wn-go')}</button>` : ''}</div>`;
  }
  let rolls = false;
  const shown = (sel, pieces) => (strip() && rolls ? null : sel && pieces.some(p => p.id === sel) ? sel : phone() ? pieces[0]?.id || null : sel);
  function tabs(w, at) {
    const n = b.now(w).pieces.length, t = (k, icon, words, more = '') => `<button type="button" class="wdx-wn-tab" role="tab" data-wdx-wn="tab" data-wdx-to="${k}" aria-selected="${k === at}" tabindex="${k === at ? 0 : -1}">${ic(icon)}<span>${words}</span>${more}</button>`;
    return `<div class="wdx-wn-tabs" role="tablist" aria-label="Wearing">${t('wear', 'hanger', 'Wearing', `<span class="wdx-wn-tn">${n}</span>`)}${hasBody(w) ? t('body', 'user', 'Body shape') : ''}</div>`;
  }
  function state(w, open) {
    const s = store.get().saved[w], d = b.diff(w), n = Math.max(d.added.length, d.removed.length) + d.changed.length;
    const back = `<span class="wdx-wn-ways"><button type="button" class="wdx-wn-way" data-wdx-wn="undo" title="Undo" ${store.canUndo(w) ? '' : 'disabled'}>${ic('undo')}<span class="vh">Undo</span></button>${s && n ? `<button type="button" class="wdx-wn-way" data-wdx-wn="restore">${ic('restore')}<span>Back to the save</span></button>` : ''}</span>`;
    return `<div class="wdx-wn-state">${!s ? '' : n ? `<button type="button" class="wdx-diff wdx-wear-tog" data-wdx-b="diff" aria-expanded="${!!open}" aria-controls="wdx-diff-p"><span>${n} changed</span>${ic('chevron-down', 'icon wdx-tog-i')}</button>` : '<p class="wdx-diff"><span>Same as the save.</span></p>'}${back}</div>`;
  }
  const moods = help => MOODS.map(([k, icon, words, say]) => `<button type="button" class="wdx-wn-mood" data-wdx-wn="roll" data-wdx-mood="${k}"${help ? '' : ` title="${say}"`}>${ic(icon)}<span>${words}</span>${help ? `<span class="wdx-wn-say">${say}</span>` : ''}</button>`).join('');
  const canRoll = () => typeof ctx.looks?.randomise === 'function' && !!ctx.data?.query;
  const owns = () => docked() || strip();
  function page(w, p) {
    const end = p.more || p.clear ? `<div class="wdx-wn-end">${p.more}${p.clear}</div>` : '';
    if (!strip()) return `${tabs(w, 'wear')}${state(w, p.open)}${p.diff}${canRoll() ? `<div class="wdx-wn-roll" role="group" aria-labelledby="wdx-wn-roll-h"><span class="wdx-wn-roll-h" id="wdx-wn-roll-h">Surprise me</span>${moods(false)}</div>` : ''}
      <ul class="wdx-chips" data-wdx-chips>${p.chips}</ul>${p.panel}${end}`;
    const tile = canRoll() ? `<li class="wdx-chip wdx-wn-tile${rolls ? ' wdx-is-sel' : ''}"><button type="button" class="wdx-chip-main" data-wdx-wn="rolls" aria-pressed="${rolls}"><span class="wdx-chip-pic">${ic('sparkles')}</span><span class="wdx-chip-txt"><span class="wdx-chip-name">Surprise me</span></span></button></li>` : '';
    return `${tabs(w, 'wear')}<ul class="wdx-chips" data-wdx-chips>${tile}${p.chips}</ul>${rolls && tile ? `<section class="wdx-insp wdx-wn-rolls" aria-label="Surprise me">${moods(true)}</section>` : p.det}
      ${state(w, p.open)}${p.diff}${end}${p.panel}`;
  }

  const roller = ul => { const up = docked() && ul?.parentElement; return up && getComputedStyle(up).overflowY === 'auto' ? up : ul; };
  function before(box, a) {
    const ul = roller(box.querySelector('[data-wdx-chips]')), d = a && box.contains(a) && a.dataset?.wdxWn ? a.dataset : null, all = box.querySelector('.wdx-wn-dots.wdx-is-all');
    return {top: ul?.scrollTop || 0, left: ul?.scrollLeft || 0, dots: all?.scrollLeft || 0, ...(d ? {k: d.wdxWn, to: d.wdxTo, by: d.wdxD, mood: d.wdxMood} : {})};
  }
  function after(box, at) {
    const sh = shell(), on = docked();
    if (sh) { sh.dataset.wdxDock = String(on); sh.dataset.wdxStrip = String(strip()); }
    if (dockWas !== on) { dockWas = on; if (body.open) drawBody(true); }
    const ul = roller(box.querySelector('[data-wdx-chips]'));
    if (ul && at) { ul.scrollTop = at.top; ul.scrollLeft = at.left; }
    const all = box.querySelector('.wdx-wn-dots.wdx-is-all');
    if (all && at) all.scrollLeft = at.dots;
    if (at?.k) {
      const q = `[data-wdx-wn="${at.k}"]${at.to ? `[data-wdx-to="${at.to}"]` : ''}${at.by ? `[data-wdx-d="${at.by}"]` : ''}${at.mood ? `[data-wdx-mood="${at.mood}"]` : ''}`;
      (box.querySelector(`.wdx-insp ${q}`) || box.querySelector(q) || (at.k === 'restore' ? box.querySelector('[data-wdx-wn="tab"][aria-selected="true"]') : null))?.focus({preventScroll: true});
    }
    const sel = shown(store.get().selected, sorted(b.now().pieces, b.who()));
    const fresh = sel !== lastPick;
    if (fresh) { lastPick = sel; pickedAt = Date.now(); }
    if (fresh || Date.now() - pickedAt < 2500) {
      const li = sel && box.querySelector(`[data-wdx-piece="${sel}"]`);
      if (li && ul) {
        const r = li.getBoundingClientRect(), u = ul.getBoundingClientRect(), over = ul.contains(box.querySelector('.wdx-wn-tabs')) ? box.querySelector('.wdx-wn-tabs').offsetHeight : 0, top = u.top + over;
        if (on) { if (r.bottom > u.bottom) ul.scrollTop += Math.min(r.bottom - u.bottom + 4, r.top - top); else if (r.top < top) ul.scrollTop += r.top - top - 4; }
        else ul.scrollLeft += r.left < u.left ? r.left - u.left - 8 : r.right > u.right ? r.right - u.right + 8 : 0;
      }
      if (fresh) ahead(sel);
    }
  }
  let aheadTimer = 0;
  function ahead(id) {
    clearTimeout(aheadTimer);
    if (!id || phone() || typeof ctx.viewer?.prefetch !== 'function') return;
    aheadTimer = setTimeout(() => {
      const w = b.who(), cs = colours(id, w), i = cs.indexOf(id);
      if (gone || cs.length < 2) return;
      try { ctx.viewer.prefetch([...cs.slice(i + 1), ...cs.slice(0, i)].slice(0, AHEAD)); } catch {  }
    }, 500);
  }

  const body = {open: false, el: null, html: '', down: false, frame: 0};
  const card = w => { try { return host.bodyShape?.(w) || null; } catch { return null; } };
  const hasBody = w => !host.demo && typeof host.bodyShape === 'function' && !!card(w);
  function drawBody(force = false) {
    if (!body.open || !body.el) return;
    const w = b.who(), c = card(w);
    if (!c) { closeBody(); return; }
    const html = `${owns() ? tabs(w, 'body') : `<div class="wdx-wn-body-h"><button type="button" class="wdx-wn-step wdx-is-back" data-wdx-wn="body" aria-label="Back to the clothes" title="Back to the clothes">${ic('chevron-right')}</button><h3 class="wdx-wear-h">Body shape</h3></div>`}
      ${c.on ? '' : `<div class="wdx-wn-exp"><label class="toggle"><input type="checkbox" role="switch" data-wd-exp><span class="wdx-track" aria-hidden="true"></span> <span>Experimental options</span></label><p class="wdx-note">Turn this on to move the sliders. Keep a backup of your save.</p></div>`}<div class="wdx-wn-body-in">${c.html}</div>`;
    if (!force && html === body.html) return;
    if (body.down) return;
    const a = document.activeElement, keep = a && body.el.contains(a) && a.id ? a.id : null, box = body.el.querySelector('.wdx-wn-body-in'), top = box?.scrollTop || 0;
    body.html = html;
    body.el.innerHTML = html;
    const now = body.el.querySelector('.wdx-wn-body-in');
    if (now) now.scrollTop = top;
    if (keep) document.getElementById(keep)?.focus({preventScroll: true});
    lay();
  }
  function openBody() {
    if (!body.el) {
      el.insertAdjacentHTML('beforeend', '<section class="wdx-wn-body" aria-label="Body shape"></section>');
      body.el = el.lastElementChild;
    }
    body.open = true; body.html = '';
    el.classList.add('wdx-wn-bodyopen');
    drawBody(true);
    body.el?.querySelector('[data-wdx-wn="body"], [aria-selected="true"]')?.focus({preventScroll: true});
    bus?.emit('announce', {text: 'Body shape'});
    bind();
  }
  function closeBody() {
    body.open = false; body.html = '';
    unlay();
    el.classList.remove('wdx-wn-bodyopen');
    if (body.el) body.el.innerHTML = '';
    el.querySelector('[data-wdx-wear] :is([data-wdx-wn="body"], [data-wdx-wn="tab"][aria-selected="true"])')?.focus({preventScroll: true});
  }
  const bind = () => { try { ctx.viewer?.readyBody?.().catch(() => {}); } catch {  } };
  function lay() {
    if (!body.open) return;
    try { ctx.viewer?.tryBody?.(host.bodyLive?.(b.who()) || null); } catch {  }
  }
  const soon = () => { cancelAnimationFrame(body.frame); body.frame = requestAnimationFrame(lay); };
  const unlay = () => { cancelAnimationFrame(body.frame); try { ctx.viewer?.tryBody?.(null); } catch {  } };

  let last = null;
  function roll(mood) {
    const w = b.who(), was = b.now(w).pieces;
    let ok = false;
    try { ok = !!ctx.looks.randomise({mood}); } catch {  }
    last = ok ? {w, was, mood, at: Date.now()} : null;
  }
  function mend(d) {
    const r = last;
    if (!r || d?.who !== r.w || Date.now() - r.at > 8000) return;
    const o = b.now(r.w), bad = o.pieces.filter(p => d.pieces?.[p.id] === 'refused' && !p.pinned && !r.was.some(x => x.id === p.id));
    if (!bad.length) return;
    const left = o.pieces.filter(p => !bad.includes(p)), cat = p => item(p.id, r.w)?.cat || '';
    for (const p of bad) {
      const old = (r.mood === 'colours' || ['tops', 'bottoms', 'full', 'shoes'].includes(cat(p))) && r.was.find(x => cat(x) === cat(p) && !left.some(y => y.id === x.id || ![null, 'layer'].includes(b.clash(y.id, x.id, r.w))));
      if (old) left.push(old);
    }
    store.amend({...o, pieces: left}, {who: r.w});
  }

  function onClick(e) {
    const x = e.target.closest?.('[data-wdx-wn]');
    if (!x || !el.contains(x) || x.disabled) return;
    const k = x.dataset.wdxWn, id = x.dataset.wdxId, w = b.who();
    if (k === 'colour') { if (x.dataset.wdxTo !== id) b.apply({type: 'swap', id, to: x.dataset.wdxTo}); }
    else if (k === 'step') step(id, Number(x.dataset.wdxD) || 1);
    else if (k === 'undo') b.undo();
    else if (k === 'restore') b.apply({type: 'restore'});
    else if (k === 'put-back') {
      const p = b.now(w).pieces.find(y => y.id === id), s = p && savedFor(p, w);
      if (s?.id) b.apply(s.id === id ? {type: 'state', id, state: s.state} : {type: 'swap', id, to: s.id, state: s.state});
    } else if (k === 'roll') roll(x.dataset.wdxMood);
    else if (k === 'body') { if (body.open) closeBody(); else openBody(); }
    else if (k === 'tab') { const to = x.dataset.wdxTo === 'body'; if (to !== body.open) { if (to) openBody(); else closeBody(); } }
    else if (k === 'rolls') { rolls = !rolls; lastPick = null; b.render(); }
  }
  function onKey(e) {
    const t = e.target.closest?.('.wdx-wn-tab');
    if (t && ['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) {
      const to = [...t.parentElement.querySelectorAll('.wdx-wn-tab')].find(y => y !== t);
      if (to) { e.preventDefault(); to.click(); }
      return;
    }
    const x = e.target.closest?.('.wdx-wn-dot');
    if (!x || !['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey) {
      if (e.key === 'Escape' && body.open && body.el?.contains(e.target)) { e.preventDefault(); e.stopPropagation(); closeBody(); }
      return;
    }
    const all = [...x.parentElement.querySelectorAll('.wdx-wn-dot')], i = all.indexOf(x), rtl = getComputedStyle(x).direction === 'rtl';
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : i + ((e.key === 'ArrowRight') === rtl ? -1 : 1);
    if (!all[to]) return;
    e.preventDefault();
    for (const y of all) y.tabIndex = y === all[to] ? 0 : -1;
    all[to].focus({preventScroll: true});
    all[to].scrollIntoView?.({block: 'nearest', inline: 'nearest'});
  }
  const onDown = e => { if (e.target?.matches?.('input[type="range"]') && body.el?.contains(e.target)) body.down = true; };
  const onUp = () => { if (body.down) { body.down = false; setTimeout(() => drawBody(), 60); } };
  const onInput = e => { if (body.open && body.el?.contains(e.target)) soon(); };

  if (el && typeof document !== 'undefined') {
    ctx.css?.('worn.css');
    const on = (t, k, f) => { t.addEventListener(k, f); offs.push(() => t.removeEventListener(k, f)); };
    on(el, 'click', onClick); on(el, 'keydown', onKey); on(el, 'pointerdown', onDown); on(el, 'input', onInput);
    on(document, 'pointerup', onUp); on(document, 'pointercancel', onUp);
  }
  if (bus) {
    offs.push(bus.on('layout:change', () => b.render()));
    offs.push(bus.on('check:result', mend));
    offs.push(bus.on('host:update', () => { cache.clear(); if (docked() !== dockWas) b.render(); drawBody(); }));
    offs.push(bus.on('char:change', () => { lastPick = null; if (body.open) { drawBody(true); } }));
    offs.push(bus.on('viewer:ready', () => { if (body.open) { bind(); lay(); } }));
  }
  if (store?.subscribe) offs.push(store.subscribe(() => { if (docked() !== dockWas) b.render(); }, ['ui']));
  function dispose() {
    gone = true;
    clearTimeout(aheadTimer);
    if (body.open) { body.open = false; unlay(); }
    for (const f of offs.splice(0)) { try { f(); } catch {  } }
    body.el?.remove?.();
    el?.classList?.remove('wdx-wn-bodyopen');
    const sh = shell();
    if (sh) { delete sh.dataset.wdxDock; delete sh.dataset.wdxStrip; }
  }
  if (store?.subscribe) { let was = store.get().selected; offs.push(store.subscribe(() => { const s = store.get().selected; if (s !== was) { was = s; if (rolls && s) { rolls = false; b.render(); } } }, ['selected'])); }
  return {docked, phone, owns, sorted, shown, sub, dots, tools, acts, head, bar, page, before, after, styles, colours, step, savedFor, dispose};
}
