// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
export const NAME = 'store';
export const LANE = 'E';
export const WHO = Object.freeze(['lucia', 'jason']);
export const QUALITIES = Object.freeze(['simple', 'web', 'hd']);
export const CAMERAS = Object.freeze(['full', 'upper', 'face', 'hands', 'feet', 'back', 'three-quarter']);
export const HISTORY_MAX = 100;
export const DRAFT_KEY = 'sg-wdx-draft:';

export function emptyOutfit(who) {
  return {who, slot: null, label: null, flag: 0, allowUnwritten: false, allowUntested: false, acknowledgeUnverified: false, pieces: []};
}
export const piece = (id, state = null) => ({id, state, hidden: false, pinned: false});

export function initialState({who = 'lucia', file = '', quality = 'web'} = {}) {
  return {
    v: 1,
    who: WHO.includes(who) ? who : 'lucia',
    file: String(file || ''),
    outfits: {lucia: emptyOutfit('lucia'), jason: emptyOutfit('jason')},
    saved: {lucia: null, jason: null},
    selected: null,
    hover: null,
    camera: {preset: 'three-quarter', auto: true, turntable: false},
    lighting: {mood: 'den', backdrop: 'den', colour: '#1b222b', lights: []},
    quality: QUALITIES.includes(quality) ? quality : 'web',
    ui: {rail: 'open', sheet: 'half', panel: 'browse', photo: false, compare: null, busy: 0},
    browse: {cat: 'all', sub: 'all', q: '', facets: {}, sort: 'relevance', view: 'grid'},
    status: {lucia: {}, jason: {}},
    check: null,
    ext: {},
  };
}

const clone = x => (x == null ? x : JSON.parse(JSON.stringify(x)));

export function create(ctx = {}) {
  const bus = ctx.bus || null;
  const storage = ctx.session === undefined ? (typeof sessionStorage !== 'undefined' ? sessionStorage : null) : ctx.session;
  let state = initialState(ctx.initial || {});
  const hist = {lucia: {undo: [], redo: []}, jason: {undo: [], redo: []}};
  const subs = new Set();

  const who_ = w => (WHO.includes(w) ? w : state.who);
  function notify(keys, prev) {
    for (const fn of [...subs]) {
      if (fn.keys && !keys.some(k => fn.keys.includes(k))) continue;
      try { fn(state, prev, keys); } catch (e) { try { console.error('Wardrobe store: a subscriber failed', e); } catch {  } }
    }
    bus?.emit('store:change', {keys, state, prev});
  }
  function get() { return state; }
  function set(patch, {silent = false} = {}) {
    if (!patch || typeof patch !== 'object') return state;
    const keys = Object.keys(patch).filter(k => k !== 'outfits' && state[k] !== patch[k]);
    if (!keys.length) return state;
    const prev = state;
    state = {...state, ...Object.fromEntries(keys.map(k => [k, patch[k]]))};
    if (!silent) notify(keys, prev);
    return state;
  }
  function subscribe(fn, keys = null) {
    if (typeof fn !== 'function') return () => {};
    const f = (...a) => fn(...a);
    f.keys = keys;
    subs.add(f);
    return () => subs.delete(f);
  }
  function outfit(who) { return state.outfits[who_(who)]; }
  function changed(who, label) {
    const h = hist[who];
    bus?.emit('outfit:change', {who, outfit: state.outfits[who], label, canUndo: h.undo.length > 0, canRedo: h.redo.length > 0});
    persist();
  }
  function put(who, next) {
    const prev = state;
    state = {...state, outfits: {...state.outfits, [who]: next}};
    notify(['outfits'], prev);
  }
  function commit(next, {label = '', who} = {}) {
    const w = who_(who ?? next?.who);
    if (!next || typeof next !== 'object' || !Array.isArray(next.pieces)) throw new TypeError('commit needs an Outfit');
    const cur = state.outfits[w];
    if (JSON.stringify(cur) === JSON.stringify(next)) return false;
    const h = hist[w];
    h.undo.push({outfit: clone(cur), label});
    if (h.undo.length > HISTORY_MAX) h.undo.shift();
    h.redo.length = 0;
    put(w, {...clone(next), who: w});
    changed(w, label);
    return true;
  }
  function amend(next, {who} = {}) {
    const w = who_(who ?? next?.who), h = hist[w];
    if (!next || !Array.isArray(next.pieces) || !h.undo.length || h.redo.length || JSON.stringify(state.outfits[w]) === JSON.stringify(next)) return false;
    put(w, {...clone(next), who: w});
    changed(w, h.undo.at(-1).label);
    return true;
  }
  function step(who, from, to) {
    const w = who_(who), h = hist[w];
    if (!h[from].length) return false;
    const x = h[from].pop();
    h[to].push({outfit: clone(state.outfits[w]), label: x.label});
    put(w, x.outfit);
    changed(w, x.label);
    return true;
  }
  const undo = who => step(who, 'undo', 'redo');
  const redo = who => step(who, 'redo', 'undo');
  const canUndo = who => hist[who_(who)].undo.length > 0;
  const canRedo = who => hist[who_(who)].redo.length > 0;
  const history = who => { const h = hist[who_(who)]; return {undo: h.undo.map(x => x.label), redo: h.redo.map(x => x.label)}; };
  function seed(who, next) {
    const w = who_(who ?? next?.who);
    if (!next || !Array.isArray(next.pieces) || state.outfits[w].pieces.length || hist[w].undo.length || hist[w].redo.length) return false;
    put(w, {...emptyOutfit(w), ...clone(next), who: w});
    changed(w, '');
    return true;
  }
  function reset(who) {
    for (const w of who ? [who_(who)] : WHO) { hist[w] = {undo: [], redo: []}; put(w, emptyOutfit(w)); changed(w, ''); }
  }
  const key = () => DRAFT_KEY + (state.file || 'demo');
  function persist() {
    if (!storage) return false;
    try { storage.setItem(key(), JSON.stringify({v: 1, outfits: state.outfits, hist})); return true; } catch { return false; }
  }
  function restore() {
    if (!storage) return false;
    let x = null;
    try { x = JSON.parse(storage.getItem(key()) || 'null'); } catch { x = null; }
    if (!x || x.v !== 1 || typeof x.outfits !== 'object') return false;
    const prev = state, outfits = {...state.outfits};
    for (const w of WHO) {
      const o = x.outfits[w];
      if (o && Array.isArray(o.pieces)) outfits[w] = {...emptyOutfit(w), ...o, who: w};
      const h = x.hist?.[w];
      if (h && Array.isArray(h.undo) && Array.isArray(h.redo)) hist[w] = {undo: h.undo.slice(-HISTORY_MAX), redo: h.redo.slice(-HISTORY_MAX)};
    }
    state = {...state, outfits};
    notify(['outfits'], prev);
    return true;
  }
  function ext(lane) { return (state.ext[lane] ||= {}); }
  function dispose() { subs.clear(); }
  return {get, set, subscribe, outfit, commit, amend, seed, undo, redo, canUndo, canRedo, history, reset, persist, restore, ext, dispose};
}
