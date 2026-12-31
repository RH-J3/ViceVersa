// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
'use strict';
(() => {
  const KEY = 'sg-3d-quality';
  const WHY = 'sg-3d-quality-why';
  const LOADING = 'sg-3d-loading';
  const LEVELS = ['simple', 'web', 'hd'];
  const get = (store, k) => { try { return store ? store.getItem(k) : null; } catch { return null; } };
  const put = (store, k, v) => { try { if (store) store.setItem(k, v); } catch {  } };
  const drop = (store, k) => { try { if (store) store.removeItem(k); } catch {  } };
  const envOf = env => env || (typeof globalThis !== 'undefined' ? globalThis : {});
  const storeOf = env => { try { return envOf(env).localStorage || null; } catch { return null; } };

  const memOf = n => n.brave ? NaN : Number(n.deviceMemory);
  function lowEnd(env) {
    const e = envOf(env), n = e.navigator || {}, c = n.connection;
    const mem = memOf(n);
    if (Number.isFinite(mem) && mem > 0 && mem <= 4) return true;
    if (c && (c.saveData || /(?:^|-)(?:2g|3g)$/.test(String(c.effectiveType || '')))) return true;
    try { return typeof e.matchMedia === 'function' && e.matchMedia('(max-width: 720px), (pointer: coarse)').matches; } catch { return false; }
  }
  const softwareGpu = name => /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(String(name || ''));

  function picked(store = storeOf()) { const p = get(store, KEY); return LEVELS.includes(p) ? p : null; }
  function current({store = storeOf(), env} = {}) { return picked(store) || (lowEnd(env) ? 'simple' : 'web'); }
  const PEOPLE = 'sg-3d-people';
  const shortOf = env => {
    const e = envOf(env), n = e.navigator || {}, c = n.connection, mem = memOf(n);
    return (Number.isFinite(mem) && mem > 0 && mem <= 3) || !!(c && (c.saveData || /(?:^|-)(?:2g|3g)$/.test(String(c.effectiveType || ''))));
  };
  const isPeople = kind => kind === 'people' || kind === 'wardrobe';
  function people({store = storeOf(), env} = {}) {
    const p = picked(store);
    if (p && !why(store)) return p;
    const down = get(store, PEOPLE);
    return LEVELS.includes(down) ? down : shortOf(env) ? current({store, env}) : 'hd';
  }
  function peopleDown(q, store = storeOf()) {
    const at = LEVELS.indexOf(q);
    if (at < 1) return false;
    put(store, PEOPLE, LEVELS[at - 1]);
    if (picked(store) === q) drop(store, KEY);
    return true;
  }
  const tier = q => (q === 'hd' ? 'hd' : 'web');
  function choose(q, store = storeOf()) {
    if (!LEVELS.includes(q)) return current({store});
    put(store, KEY, q); drop(store, WHY); drop(store, PEOPLE);
    return q;
  }
  function why(store = storeOf()) { const w = get(store, WHY); return w === 'crash' || w === 'lost' ? w : null; }

  let active = 0;
  function begin(q, kind = '', store = storeOf()) {
    if (q === 'simple') return () => {};
    active++;
    put(store, LOADING, JSON.stringify({q, kind: String(kind).slice(0, 20), at: Date.now()}));
    let over = false;
    return () => {
      if (over) return;
      over = true;
      active = Math.max(0, active - 1);
      if (!active) drop(store, LOADING);
    };
  }
  function recover(store = storeOf()) {
    const raw = get(store, LOADING);
    if (raw == null) return null;
    drop(store, LOADING);
    let r = null;
    try { r = JSON.parse(raw); } catch { r = null; }
    if (!r || typeof r !== 'object') r = {};
    if (isPeople(r.kind)) peopleDown(LEVELS.includes(r.q) ? r.q : 'hd', store);
    else { put(store, KEY, 'simple'); put(store, WHY, 'crash'); }
    return {q: LEVELS.includes(r.q) ? r.q : null, kind: typeof r.kind === 'string' ? r.kind : '', at: Number(r.at) || 0};
  }
  function lost(q, store = storeOf()) {
    if (q === 'simple') return false;
    put(store, KEY, 'simple'); put(store, WHY, 'lost');
    return true;
  }
  const api = {KEY, WHY, LOADING, LEVELS, lowEnd, softwareGpu, picked, current, tier, choose, why, begin, recover, lost, people, peopleDown,
    _reset: () => { active = 0; }};
  if (typeof window !== 'undefined') window.SGQuality3D = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
