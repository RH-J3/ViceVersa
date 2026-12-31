// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.

export const HEX = /^[0-9a-f]{8}$/;
const FILE = /^(?!.*\.\.)(?:hd\/)?weapons\/[0-9a-f]{8}\/(?:[0-9a-f]{8}\/)?(?:p_)?[0-9a-f]{8}\.glb$/;
const MKEY = /^w_[a-z0-9_]{1,40}(?:@c[0-9a-f]{1,8})?$/;
const MAX_MODELS = 120, MAX_GUNS = 200, MAX_PIECES = 200, MAX_SLOTS = 60, MAX_MODS = 80;

export function srcOf(x, base) {
  if (!x || typeof x.file !== 'string' || !FILE.test(x.file)) return null;
  const url = new URL(x.file, base).href;
  if (!url.startsWith(base)) return null;
  const n = Number(x.bytes);
  return {url, size: Number.isFinite(n) && n > 0 ? n : 0, meshopt: true};
}
const hexes = (a, max) => (Array.isArray(a) ? a : []).filter(k => typeof k === 'string' && HEX.test(k)).slice(0, max);

export function readWeapons(j, base) {
  const W = j && typeof j === 'object' ? j.weapons : null;
  if (!W || typeof W !== 'object' || W.format !== 'save-garage-weapons/1') return null;
  const models = {};
  for (const [key, m] of Object.entries(W.models || {}).slice(0, MAX_MODELS)) {
    if (!MKEY.test(key) || !m || typeof m !== 'object') continue;
    const pieces = {};
    for (const [k, p] of Object.entries(m.pieces || {}).slice(0, MAX_PIECES)) {
      const web = HEX.test(k) && srcOf(p, base);
      if (web) pieces[k] = {web, hd: srcOf(p.hd, base) || web};
    }
    const slots = {}, modSlot = {};
    for (const [sl, s] of Object.entries(m.slots || {}).slice(0, MAX_SLOTS)) {
      if (!HEX.test(sl) || !s || typeof s !== 'object') continue;
      const mods = {};
      for (const [md, ks] of Object.entries(s.mods || {}).slice(0, MAX_MODS)) {
        const list = hexes(ks, 8).filter(k => pieces[k]);
        if (HEX.test(md) && list.length) { mods[md] = list; (modSlot[md] ||= []).push(sl); }
      }
      slots[sl] = {default: hexes(s.default, 8).filter(k => pieces[k]), mods};
    }
    if (Object.keys(pieces).length) models[key] = {model: typeof m.model === 'string' ? m.model.slice(0, 60) : '', pieces, slots, modSlot};
  }
  const guns = {};
  for (const [sp, g] of Object.entries(W.guns || {}).slice(0, MAX_GUNS)) {
    const m = HEX.test(sp) && g && models[g.model];
    if (!m) continue;
    const own = {};
    for (const [k, p] of Object.entries(g.pieces && typeof g.pieces === 'object' ? g.pieces : {}).slice(0, MAX_PIECES)) {
      const web = m.pieces[k] && srcOf(p, base);
      if (web) own[k] = {web, hd: srcOf(p.hd, base) || web};
    }
    guns[sp] = {key: g.model, ...m, pieces: {...m.pieces, ...own}, factory: hexes(g.factory, 60)};
  }
  return Object.keys(guns).length ? {guns} : null;
}

export const hasGun = (W, spec) => !!W?.guns?.[spec];

export function fitted(g, {fitted: inSave = [], picks = []} = {}) {
  const out = {};
  for (const list of [g?.factory || [], inSave, picks]) for (const md of list) for (const sl of g?.modSlot?.[md] || []) out[sl] = md;
  return out;
}

const HOLDS = {'39e4984e': '1301cc6f', f83b74b9: '1301cc6f', '1098162e': 'e1f87aba'};
export function build(W, spec, tier = 'web', state = {}) {
  const g = W?.guns?.[spec];
  if (!g) return null;
  const mods = fitted(g, state), files = [], seen = new Set();
  const missing = [...new Set([...(state.fitted || []), ...(state.picks || [])])].filter(md => HEX.test(md) && !g.modSlot[md]);
  for (const [sl, s] of Object.entries(g.slots)) {
    const md = mods[sl], keys = md ? s.mods[md] : g.slots[HOLDS[sl]] && !mods[HOLDS[sl]] ? [] : s.default;
    for (const k of keys || []) {
      if (seen.has(k)) continue;
      seen.add(k);
      const p = g.pieces[k];
      files.push({key: k, slot: sl, mod: md || null, src: tier === 'hd' ? p.hd : p.web});
    }
  }
  return {files, mods, missing, tier: tier === 'hd' ? 'hd' : 'web', bytes: files.reduce((a, f) => a + (f.src.size || 0), 0)};
}

export function swap(before, after) {
  const was = new Map((before?.files || []).map(f => [f.key, f.src.url])), now = new Map((after?.files || []).map(f => [f.key, f]));
  const add = [], remove = [], keep = [];
  for (const [k, url] of was) { if (now.get(k)?.src.url === url) keep.push(k); else remove.push(k); }
  for (const [k, f] of now) if (!keep.includes(k)) add.push(f);
  return {add, remove, keep};
}
