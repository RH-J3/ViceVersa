// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
export const NAME = 'bus';
export const LANE = 'H';

export const EVENTS = Object.freeze({
  'store:change': 'store',
  'host:update': 'index',
  'char:change': 'index',
  'layout:change': 'index',
  'outfit:change': 'store',
  'item:try': 'browse',
  'item:preview': 'browse',
  'item:preview-end': 'browse',
  'item:fav': 'browse',
  'item:select': 'builder',
  'viewer:pick': 'viewer',
  'viewer:ready': 'viewer',
  'viewer:progress': 'viewer',
  'viewer:lost': 'viewer',
  'camera:change': 'viewer',
  'light:change': 'lighting',
  'photo:open': 'lighting',
  'makeup:change': 'lighting',
  'photo:close': 'lighting',
  'quality:change': 'index',
  'look:wear': 'looks',
  'check:result': 'builder',
  'write:request': 'index',
  'write:done': 'builder',
  'share:open': 'index',
  'hairs:open': 'browse',
  'toast': 'any',
  'announce': 'any',
  'error': 'any',
});

export function create(ctx = {}) {
  const map = new Map();
  const report = ctx.onError || ((name, e) => { try { console.error(`Wardrobe bus: a handler of ${name} failed`, e); } catch {  } });
  function on(name, fn) {
    if (typeof fn !== 'function') return () => {};
    if (!map.has(name)) map.set(name, new Set());
    map.get(name).add(fn);
    return () => off(name, fn);
  }
  function off(name, fn) {
    const s = map.get(name);
    if (s) { s.delete(fn); if (!s.size) map.delete(name); }
  }
  function once(name, fn) {
    const stop = on(name, d => { stop(); fn(d); });
    return stop;
  }
  function emit(name, detail = {}) {
    let n = 0;
    for (const key of [name, '*']) {
      for (const fn of [...(map.get(key) || [])]) {
        n++;
        try { key === '*' ? fn(name, detail) : fn(detail); } catch (e) { report(name, e); }
      }
    }
    return n;
  }
  function clear() { map.clear(); }
  return {on, off, once, emit, clear, dispose: clear};
}
