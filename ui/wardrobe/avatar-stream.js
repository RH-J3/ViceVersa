// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
export const NAME = 'avatar-stream';
export const LANE = 'A';

export const HDPLUS_FORMAT = 'save-garage-hdplus/1';
export const HAIR_MAX_SEGMENTS = 1500000;
export const PARALLEL = Object.freeze({web: 6, hd: 2});
export const CACHE_BYTES = Object.freeze({simple: 96 << 20, web: 256 << 20, hd: 768 << 20, phone: 224 << 20});
export const GPU_BUDGET = Object.freeze({simple: 192 << 20, web: 384 << 20, hd: 1200 << 20, phone: 420 << 20});

export function greenUp(url) {
  const u = String(url || '').split(/[?#]/)[0];
  return /\.n1\.glb$/i.test(u) || /(^|\/)hdp\//.test(u) || /(^|\/)hd\/characters\/[^/]+\/base\.glb$/.test(u);
}
export function hdplusOk(manifest) {
  const h = manifest?.hdplus;
  return !h || h.format === HDPLUS_FORMAT;
}
const srcOk = s => !!(s && typeof s.url === 'string' && s.url);
export function tiersFor(src, quality, {hdplus = true} = {}) {
  if (!src) return [];
  const web = srcOk(src.web) ? src.web : srcOk(src.hd) ? src.hd : null;
  const out = web ? [{tier: 'web', src: web}] : [];
  if (quality !== 'hd' && quality !== 'hdp') return out;
  const hdp = hdplus && srcOk(src.hdp) ? src.hdp : null, hd = srcOk(src.hd) && src.hd !== web ? src.hd : null;
  const best = hdp ? {tier: 'hdp', src: hdp} : hd ? {tier: 'hd', src: hd} : null;
  if (best) out.push(best);
  return out;
}
export function hdOrder(jobs) {
  const rank = {base: 0, garment: 1, face: 2, hair: 3};
  return [...jobs].sort((a, b) => (rank[a.kind] ?? 1) - (rank[b.kind] ?? 1) || (b.area || 0) - (a.area || 0) || (b.size || 0) - (a.size || 0));
}
const COVERS = {full: ['top', 'bottom', 'outer', 'full'], outer: ['outer'], top: ['top', 'full'], bottom: ['bottom', 'full']};
export function covers(part) { return COVERS[part] || (part ? [part] : []); }

export function createSlicer({budget = 8, now = () => performance.now(), raf} = {}) {
  const next = raf || (typeof requestAnimationFrame === 'function' ? f => requestAnimationFrame(f) : f => setTimeout(f, 16));
  let start = now(), waiting = null, yields = 0, frames = 0;
  function frame() {
    if (!waiting) waiting = new Promise(res => next(() => { waiting = null; start = now(); frames++; res(); }));
    return waiting;
  }
  async function yieldNow() {
    yields++;
    if (now() - start < budget) return false;
    await frame();
    return true;
  }
  return {yield: yieldNow, frame, used: () => now() - start, stats: () => ({yields, frames, budget})};
}

export class ByteLRU {
  constructor(max, {onEvict, keep = 0} = {}) { this.keep = keep; this.later = 0; this.max = max; this.map = new Map(); this.bytes = 0; this.onEvict = onEvict || (() => {}); }
  get size() { return this.map.size; }
  has(k) { return this.map.has(k); }
  get(k) {
    const e = this.map.get(k);
    if (!e) return undefined;
    this.map.delete(k); this.map.set(k, e);
    e.at = this.keep ? performance.now() : 0;
    return e.value;
  }
  set(k, value, bytes = 0) {
    const old = this.map.get(k);
    if (old) { this.bytes -= old.bytes; this.map.delete(k); if (old.value !== value) this.onEvict(old.value, k); }
    const e = {value, bytes: Math.max(0, Number(bytes) || 0), pins: old?.pins || 0, at: this.keep ? performance.now() : 0};
    this.map.set(k, e); this.bytes += e.bytes;
    this.trim();
    return value;
  }
  pin(k) { const e = this.map.get(k); if (e) e.pins++; return !!e; }
  unpin(k) { const e = this.map.get(k); if (e && e.pins > 0) e.pins--; this.trim(); return !!e; }
  pinned(k) { return (this.map.get(k)?.pins || 0) > 0; }
  delete(k) {
    const e = this.map.get(k);
    if (!e) return false;
    this.map.delete(k); this.bytes -= e.bytes; this.onEvict(e.value, k);
    return true;
  }
  trim(max = this.max) {
    for (const [k, e] of this.map) {
      if (this.bytes <= max) break;
      if (e.pins > 0) continue;
      if (this.keep && performance.now() - e.at < this.keep) { this.later ||= setTimeout(() => { this.later = 0; this.trim(); }, this.keep); continue; }
      this.map.delete(k); this.bytes -= e.bytes; this.onEvict(e.value, k);
    }
  }
  clear() { for (const [k, e] of [...this.map]) { this.map.delete(k); this.onEvict(e.value, k); } this.bytes = 0; }
  keys() { return [...this.map.keys()]; }
}

const abortError = () => { try { return new DOMException('aborted', 'AbortError'); } catch { const e = new Error('aborted'); e.name = 'AbortError'; return e; } };
export function createQueue({fetch, parallel = PARALLEL, onChange} = {}) {
  const jobs = new Map(), running = {web: 0, hd: 0};
  let seq = 0, done = 0, failed = 0, bytes = 0;
  const lane = t => (t === 'web' ? 'web' : 'hd');
  const changed = () => { try { onChange?.(stats()); } catch {  } };
  function stats() {
    const st = {queued: 0, running: running.web + running.hd, done, failed, bytes};
    for (const j of jobs.values()) if (!j.started) st.queued++;
    return st;
  }
  let pumping = false;
  function pump() {
    if (pumping) return;
    pumping = true;
    queueMicrotask(() => { pumping = false; pumpNow(); });
  }
  function pumpNow() {
    const wait = [...jobs.values()].filter(j => !j.started).sort((a, b) => a.priority - b.priority || a.seq - b.seq);
    for (const j of wait) {
      const l = lane(j.tier);
      if (running[l] >= (parallel[l] || 1)) continue;
      start(j);
    }
  }
  function start(j) {
    j.started = true;
    running[lane(j.tier)]++;
    const ctl = j.ctl = new AbortController();
    Promise.resolve().then(() => fetch(j.src, {signal: ctl.signal, onProgress: (got, total) => { j.got = got; j.total = total; }}))
      .then(buf => { bytes += buf?.byteLength || 0; done++; finish(j); j.resolve(buf); },
        e => { if (e?.name !== 'AbortError') failed++; finish(j); j.reject(e); });
    changed();
  }
  function finish(j) {
    if (jobs.get(j.key) === j) jobs.delete(j.key);
    if (j.started) running[lane(j.tier)]--;
    for (const off of j.offs) off();
    j.offs = [];
    pump();
    changed();
  }
  function drop(j) {
    if (j.started) { j.ctl?.abort(); return; }
    jobs.delete(j.key);
    for (const off of j.offs) off();
    j.offs = [];
    j.reject(abortError());
    changed();
  }
  function get(src, {tier = 'web', priority = 0, signal} = {}) {
    if (!src?.url) return Promise.reject(new TypeError('no address'));
    if (signal?.aborted) return Promise.reject(abortError());
    const key = String(src.url);
    let j = jobs.get(key);
    if (!j || j.ctl?.signal.aborted) {
      j = {key, src, tier, priority, seq: seq++, started: false, askers: 0, offs: [], got: 0, total: src.size || 0};
      j.promise = new Promise((res, rej) => { j.resolve = res; j.reject = rej; });
      j.promise.catch(() => {});
      jobs.set(key, j);
    } else if (priority < j.priority) j.priority = priority;
    if (tier === 'web' && j.tier !== 'web') j.tier = j.started ? j.tier : 'web';
    j.askers++;
    let left = false;
    const leave = () => { if (left) return; left = true; if (--j.askers <= 0 && jobs.get(key) === j) drop(j); };
    if (signal) {
      const h = () => leave();
      signal.addEventListener('abort', h, {once: true});
      j.offs.push(() => signal.removeEventListener('abort', h));
    }
    const mine = new Promise((res, rej) => {
      j.promise.then(res, rej);
      signal?.addEventListener('abort', () => rej(abortError()), {once: true});
    });
    pump();
    return mine;
  }
  function cancel(test = () => true) { for (const j of [...jobs.values()]) if (test(j.tier, j.key)) drop(j); }
  function progress(test = () => true) {
    let got = 0, total = 0;
    for (const j of jobs.values()) if (test(j.tier)) { got += j.got || 0; total += j.total || 0; }
    return {got, total};
  }
  return {get, cancel, progress, stats, dispose: () => cancel()};
}

export function estimateBytes(root, seen = new Set()) {
  let n = 0;
  const buf = a => { if (!a || seen.has(a)) return; seen.add(a); n += a.array?.byteLength || (a.data?.array?.byteLength ?? 0); if (a.data) seen.add(a.data); };
  const tex = t => {
    if (!t || seen.has(t)) return;
    seen.add(t);
    const im = t.image || t.source?.data, w = t.userData?.sgSize?.[0] || im?.naturalWidth || im?.width || 0, h = t.userData?.sgSize?.[1] || im?.naturalHeight || im?.height || 0;
    n += Math.round(w * h * 4 * (t.generateMipmaps === false ? 1 : 4 / 3));
  };
  const walk = o => {
    const g = o.geometry;
    if (g) {
      buf(g.index);
      for (const a of Object.values(g.attributes || {})) buf(a);
    }
    for (const m of [].concat(o.material || [])) for (const v of Object.values(m || {})) if (v && v.isTexture) tex(v);
    for (const c of o.children || []) walk(c);
  };
  if (root) walk(root);
  return n;
}
