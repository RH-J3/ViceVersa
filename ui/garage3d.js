// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.

export const HEX = /^[0-9a-f]{8}$/;
const FILE = /^(?!.*\.\.)[A-Za-z0-9_-][A-Za-z0-9_./@-]{0,200}\.glb$/;
const RGB = /^#[0-9a-fA-F]{6}$/;
const KEY = /^[0-9a-z_@-]{1,60}$/i;
const MAX_CONFIGS = 200, MAX_PIECES = 2000, MAX_MODS = 600;

export function srcOf(x, base) {
  if (!x || typeof x.file !== 'string' || !FILE.test(x.file)) return null;
  const url = new URL(x.file, base).href;
  if (!url.startsWith(base)) return null;
  const n = Number.isFinite(x.bytes) ? x.bytes : x.size;
  return {url, size: Number.isFinite(n) && n > 0 ? n : 0, meshopt: true};
}
const hexList = (a, max = 400) => (Array.isArray(a) ? a : []).filter(k => typeof k === 'string' && HEX.test(k.toLowerCase())).map(k => k.toLowerCase()).slice(0, max);
function tierOf(t, base) {
  if (!t || typeof t !== 'object') return null;
  const body = (Array.isArray(t.body) ? t.body : []).map(b => srcOf(b, base)).filter(Boolean).slice(0, 8);
  if (!body.length) return null;
  const pieces = {};
  for (const [k, p] of Object.entries(t.pieces || {}).slice(0, MAX_PIECES)) {
    const s = srcOf(p, base);
    if (s && KEY.test(k)) pieces[k] = {src: s, hd: srcOf(p.hd, base), role: typeof p.role === 'string' ? p.role.slice(0, 20) : '',
      part: typeof p.part === 'string' && HEX.test(p.part) ? p.part : null, late: typeof p.origin === 'string'};
  }
  return {body, pieces};
}

const MAX_HD_NODES = 4000;
function hdCarOf(x, base) {
  if (!x || typeof x !== 'object' || x.format !== 1) return null;
  const body = (Array.isArray(x.body) ? x.body : []).map(b => srcOf(b, base)).filter(Boolean).slice(0, 8);
  const J = Array.isArray(x.joints) ? x.joints.slice(0, 4000) : [];
  if (!body.length || !J.every(j => typeof j === 'string' && HEX.test(j))) return null;
  const bones = a => (Array.isArray(a) ? [...new Set(a.filter(i => Number.isInteger(i) && i >= 0 && i < J.length).map(i => J[i]))] : []).slice(0, 64);
  const map = (o, keyOk) => {
    const out = {};
    for (const [k, a] of Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {}).slice(0, MAX_HD_NODES)) {
      const b = keyOk(k) ? bones(a) : [];
      if (b.length) out[k] = b;
    }
    return out;
  };
  return {body, geoms: map(x.geoms, k => k.length <= 160), nodes: map(x.nodes, k => k.length <= 160), hides: map(x.hides, k => HEX.test(k))};
}
export function hdHidden(hc, parts = [], hidden = []) {
  if (!hc) return [];
  const H = new Set();
  for (const p of parts) for (const b of hc.hides[p] || []) H.add(b);
  for (const n of hidden) for (const b of hc.geoms[n] || []) H.add(b);
  if (!H.size) return [];
  return Object.entries(hc.nodes).filter(([, bs]) => bs.every(b => H.has(b))).map(([n]) => n);
}
export const hasHdBody = v => !!v?.hdcar;

export function linToHex(r, g, b) {
  const s = v => { v = Math.min(1, Math.max(0, v)); return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); };
  return '#' + [r, g, b].map(v => s(v).toString(16).padStart(2, '0')).join('');
}
export function gameColour(hex) {
  if (!RGB.test(hex || '')) return null;
  const n = parseInt(hex.slice(1), 16);
  return linToHex((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255);
}

function switchesOf(m, web) {
  const all = {}, brackets = [];
  const br = new Set((Array.isArray(m.brackets) ? m.brackets : []).filter(k => typeof k === 'string' && web.pieces[k]).slice(0, 60));
  for (const s of (Array.isArray(m.switches) ? m.switches : []).slice(0, 40)) {
    const one = {};
    for (const [K, ks] of Object.entries(s?.options && typeof s.options === 'object' ? s.options : {}).slice(0, 40)) {
      if (!HEX.test(K) || !Array.isArray(ks)) continue;
      const x = ks.filter(k => typeof k === 'string' && KEY.test(k)).slice(0, 20);
      (all[K] ||= new Set()); for (const k of x) all[K].add(k);
      if (x.length && x.every(k => br.has(k))) one[K] = x;
    }
    if (Object.keys(one).length) brackets.push(one);
  }
  return {all, brackets, br};
}

const NOT_IN_GAME = {'36f2d2cf/7': ['e8b3eed0']};
const LIVERY = '805d8f10';
const OWN_LIVERY = {
  '11cbc051': '3 7 9 10 15 18 19 20 21 23 24 25 26 27 29 36', '17b17bf8': '1 3 4 6 8 22 24 25 26',
  '194c4397': '4 5 8 9 10 17 20', '2b7f9de3': '4 5', '35ed670b': '41', '36848602': '5 6 8 11', '36f2d2cf': '0 1 5 9',
  '39dd8bb8': '0 22 23', '3c7261b2': '3', '3d29cd2b': '0 2 10', '44623884': '0 3 15 16 17 19', '4543b74d': '0',
  '47bbcf2e': '0', '49863e9c': '1', '52db01e0': '21 22 23 29', '62d848c4': '8 13 15 16 17 20 23',
  '734c5e50': '2 3 10 11 13', '8777ee43': '3', '8ef5e388': '7 9 22', '928c8bbc': '0 8 13', 'ae679517': '2 8 9',
  'afbb2ca4': '30 74', 'ba5334ac': '1 2', 'ca495705': '8 13 14 16', 'cbb2be0e': '0', 'ce0b9f22': '12',
  'cf37bcc3': '0 6 8 10', 'cfb3870c': '3', 'd80f4a44': '2', 'dff0594c': '3', 'e1b7c320': '6 17 18', 'ed7eada4': '0 3',
  'f219af13': '3', 'f3a5f200': '2 6 7 8 9 11 12 22 26', 'f4e1aa15': '1', 'fefd644f': '0 2 6 31'
};
const FILL = {'615872f5': ['e6dab381', '696afbcf', '011b5fdd']};
const FILL_PIC = {'615872f5': {n: '6', for: '1 2 3 4 5 8'}};
export const pictureConfig = (h, n) => (FILL_PIC[h]?.for.split(' ').includes(String(n)) ? FILL_PIC[h].n : String(n));
const ownLivery = (h, n) => (OWN_LIVERY[h] || '').split(' ').includes(n);
export function readGarage(j, base) {
  const out = {};
  if (!j || typeof j !== 'object' || !String(j.format || '').startsWith('save-garage-web3d/')) return out;
  const slotNames = {}, partKeys = {};
  for (const [h, n] of Object.entries(j.mod_slots || {})) if (HEX.test(h) && typeof n === 'string' && /^[a-z0-9_]{1,40}$/.test(n)) slotNames[h] = n;
  for (const [h, x] of Object.entries(j.vehicles || {})) {
    if (!HEX.test(h) || !x || typeof x !== 'object') continue;
    const web = tierOf(x, base);
    if (!web) continue;
    const hd = tierOf(x.tiers?.hd || x.hd, base);
    const mods = {}, opts = {};
    for (const [p, m] of Object.entries(x.mods || {}).slice(0, MAX_MODS)) {
      if (!HEX.test(p) || !m || typeof m !== 'object' || !HEX.test(m.slot || '')) continue;
      const sw = switchesOf(m, web);
      opts[p] = sw.all;
      for (const k of sw.br) web.pieces[k].bracket = true;
      mods[p] = {slot: m.slot, pieces: (Array.isArray(m.pieces) ? m.pieces : []).filter(k => typeof k === 'string' && web.pieces[k] && !sw.br.has(k)).slice(0, 60),
        hides: (Array.isArray(m.hides) ? m.hides : []).filter(k => typeof k === 'string').map(k => k.slice(0, 120)).slice(0, 60)};
      if (sw.brackets.length) mods[p].brackets = sw.brackets;
      if (!mods[p].pieces.length) mods[p].pieces = (globalThis.SGExtrasParts3D?.switchPieces(slotNames[m.slot] || m.slot, m, web.pieces, sw.br) || []).slice(0, 60);
    }
    for (const [A, a] of Object.entries(x.mods || {}).slice(0, MAX_MODS)) {
      if (!HEX.test(A) || !a?.pieces_with || typeof a.pieces_with !== 'object') continue;
      for (const [O, ks] of Object.entries(a.pieces_with).slice(0, 200)) {
        const o = opts[O];
        if (!o || !Array.isArray(ks) || !ks.length) continue;
        const hit = Object.keys(o).filter(K => ks.some(k => o[K].has(k)));
        if (hit.length === 1 && ks.every(k => o[hit[0]].has(k))) (partKeys[A] ||= new Set()).add(hit[0]);
      }
    }
    for (const [k, p] of Object.entries(web.pieces)) if (p.part && !p.bracket && mods[p.part] && !mods[p.part].pieces.includes(k) && !(x.mods?.[p.part]?.pieces)) mods[p.part].pieces.push(k);
    const decals = {};
    for (const [p, d] of Object.entries(x.decals || {}).slice(0, MAX_MODS)) {
      const s = HEX.test(p) && srcOf(d, base);
      if (!s) continue;
      decals[p] = {src: s, hd: srcOf(d.hd, base)};
      if (!mods[p] && HEX.test(d.slot || '')) mods[p] = {slot: d.slot, pieces: [], hides: []};
    }
    const configs = {};
    for (const [n, c] of Object.entries(x.configurations || {}).slice(0, MAX_CONFIGS)) {
      if (!/^\d{1,3}$/.test(n) || !c || typeof c !== 'object') continue;
      const lin = Array.isArray(c.paint_linear) && c.paint_linear.length === 3 && c.paint_linear.every(v => Number.isFinite(v) && v >= 0 && v <= 1) ? c.paint_linear : null;
      const slots = {};
      const parts = hexList(c.parts, 600), off = ownLivery(h, n) ? [c.slots?.[LIVERY]] : NOT_IN_GAME[`${h}/${n}`] || [], not = p => off.includes(p) && !parts.includes(p);
      for (const [sl, p] of Object.entries(c.slots || {})) if (HEX.test(sl) && HEX.test(p || '') && !not(p)) slots[sl] = p;
      const implied = hexList(c.implied, 60).filter(p => !parts.includes(p) && !not(p));
      for (const p of [...parts, ...implied]) if (mods[p] && !slots[mods[p].slot]) slots[mods[p].slot] = p;
      configs[n] = {pieces: (Array.isArray(c.pieces) ? c.pieces : []).filter(k => typeof k === 'string' && (web.pieces[k] || hd?.pieces[k])).slice(0, MAX_PIECES),
        hidden: (Array.isArray(c.body_hidden) ? c.body_hidden : []).filter(k => typeof k === 'string').map(k => k.slice(0, 120)).slice(0, 400),
        paint: lin ? linToHex(...lin) : gameColour(c.colour_rgb), parts, implied, slots, hd: srcOf(c.hd, base),
        emergency: c.emergency === true, exact: c.exact !== false};
      const put = (FILL[h] || []).filter(p => mods[p]?.pieces.length && !slots[mods[p].slot]);
      for (const p of put) { slots[mods[p].slot] = p; implied.push(p); configs[n].pieces.push(...mods[p].pieces); }
      if (put.length) configs[n].hd = null;
    }
    const palettes = (Array.isArray(x.palettes) ? x.palettes : []).slice(0, 8)
      .map(p => (Array.isArray(p) ? p : []).filter(c => RGB.test(c)).map(c => gameColour(c.toLowerCase())).slice(0, 160));
    const hdcar = hdCarOf(x.hdcar, base);
    out[h] = {name: typeof x.display_name === 'string' ? x.display_name.slice(0, 60) : '', make: typeof x.make === 'string' ? x.make.slice(0, 40) : '',
      tiers: hd ? {web, hd} : {web}, palettes, configs, mods, decals, slotNames, partKeys, ...(hdcar ? {hdcar} : {})};
  }
  for (const [p, s] of Object.entries(partKeys)) partKeys[p] = [...s].sort();
  return out;
}

const MAX_CARGO = 2000;
export function readCargo(j, base) {
  const out = {};
  if (!j || typeof j !== 'object' || !String(j.format || '').startsWith('save-garage-web3d/')) return out;
  const props = j.cargo?.props;
  if (!props || typeof props !== 'object' || Array.isArray(props)) return out;
  for (const [k, x] of Object.entries(props).slice(0, MAX_CARGO)) {
    if (!HEX.test(k) || !x || typeof x !== 'object') continue;
    const src = srcOf(x, base);
    if (!src) continue;
    const name = typeof x.name === 'string' && /^[a-z0-9_]{1,80}$/.test(x.name) ? x.name : '';
    const size = Array.isArray(x.size) && x.size.length === 3 && x.size.every(v => Number.isFinite(v) && v >= 0 && v < 100) ? x.size : null;
    out[k] = {name, title: typeof x.title === 'string' ? x.title.slice(0, 80) : name,
      group: typeof x.group === 'string' && /^[a-z0-9_ ]{1,40}$/.test(x.group) ? x.group : '', size, src, hd: srcOf(x.hd, base)};
  }
  return out;
}

export function sirenPieces(v, n) {
  const c = v?.configs?.[n];
  if (!c?.emergency) return new Set();
  const civil = new Set();
  for (const x of Object.values(v.configs)) if (!x.emergency) for (const k of x.pieces) civil.add(k);
  return new Set(c.pieces.filter(k => !civil.has(k)));
}

function piecesOf(v, part) {
  const m = v.mods?.[part];
  if (m?.pieces?.length) return m.pieces;
  return Object.entries(v.tiers.web.pieces).filter(([, p]) => p.part === part && !p.bracket).map(([k]) => k);
}

export function bracketsFor(v, owners, words) {
  const have = new Set(), out = new Set(), K = v?.partKeys || {};
  for (const p of words || []) for (const k of K[p] || []) have.add(k);
  if (!have.size) return [];
  for (const p of owners || []) for (const sw of v.mods?.[p]?.brackets || []) {
    const k = Object.keys(sw).find(x => have.has(x));
    if (k) for (const x of sw[k]) out.add(x);
  }
  return [...out];
}

export function fitted(v, n, mods = {}) {
  const c = v?.configs?.[String(n)];
  if (!c) return {};
  const out = {...c.slots};
  for (const [sl, p] of Object.entries(mods || {})) if (HEX.test(sl) && p && v.mods?.[p]?.slot === sl) out[sl] = p;
  return out;
}

export const ADDON = /^(aerials|bullbars|bumper_f_canards|induction|livery|roof_attachments|roof_scoops|sidesteps|skidplate|snorkel|spoiler|splitter|towing|towing_front)$/;

export function assemble(v, n, tier = 'web', {mods = {}, clear = [], words = []} = {}) {
  const c = v?.configs?.[String(n)];
  if (!c) return null;
  const W = v.tiers.web, T = v.tiers.hd || W, siren = sirenPieces(v, String(n));
  const now = fitted(v, n, mods), drop = new Set(), add = [], parts = new Set([...c.parts, ...(c.implied || [])]), missing = [];
  let hidden = [...c.hidden];
  const refs = new Set();
  const lost = Object.entries(mods || {}).filter(([k, p]) => HEX.test(k) && HEX.test(p || '') && !v.mods?.[p] && p !== c.slots[k] && ADDON.test(v.slotNames?.[k] || '')).map(([k, p]) => { missing.push(p); return k; });
  for (const sl of new Set([...clear, ...Object.keys(mods || {}).filter(k => mods[k] === 'off'), ...lost])) {
    const was = c.slots[sl];
    delete now[sl];
    if (!HEX.test(sl) || !was) continue;
    for (const k of piecesOf(v, was)) { drop.add(k); if (['wheel', 'brake'].includes(W.pieces[k]?.role)) refs.add(k); }
    parts.delete(was);
    const h = new Set(v.mods[was]?.hides || []); hidden = hidden.filter(x => !h.has(x));
  }
  for (const [sl, p] of Object.entries(now)) {
    const was = c.slots[sl];
    if (p === was) continue;
    if (was) { for (const k of piecesOf(v, was)) drop.add(k); parts.delete(was); const h = new Set(v.mods[was]?.hides || []); hidden = hidden.filter(x => !h.has(x)); }
    parts.add(p);
    const ks = piecesOf(v, p);
    if (!ks.length && !v.decals[p]) missing.push(p);
    add.push(...ks);
    hidden.push(...(v.mods[p]?.hides || []));
  }
  const brackets = bracketsFor(v, parts, [...parts, ...hexList(words, 200)]);
  add.push(...brackets.filter(k => !c.pieces.includes(k) && !add.includes(k)));
  const changed = drop.size > 0 || add.length > 0 || clear.length > 0 || Object.values(mods || {}).includes('off');
  const files = [];
  const hdTier = tier === 'hd';
  const hc = hdTier ? v.hdcar || null : null;
  let hdBody = false;
  if (hdTier && !changed && c.hd) {
    files.push({src: c.hd, siren: false, role: 'body'});
    hidden = [];
    for (const k of c.pieces) { const p = W.pieces[k]; if (p?.late) files.push({src: p.hd || p.src, siren: siren.has(k), role: p.role === 'wheel' || p.role === 'brake' ? 'wheel' : 'part'}); }
  } else {
    for (const src of hc ? hc.body : (hdTier && v.tiers.hd ? T : W).body) files.push({src, siren: false, role: 'body'});
    if (hc) {
      const imp = new Set(c.implied || []), picked = new Set(Object.values(mods || {}));
      hidden = hdHidden(hc, [...parts].filter(p => !imp.has(p) || picked.has(p)), hidden); hdBody = true;
    }
    for (const k of new Set([...c.pieces.filter(k => !drop.has(k)), ...add])) {
      const p = (hdTier && v.tiers.hd?.pieces[k]) || W.pieces[k];
      if (!p) continue;
      files.push({src: hdTier && p.hd ? p.hd : p.src, siren: siren.has(k), role: p.role === 'wheel' || p.role === 'brake' ? 'wheel' : 'part'});
    }
    for (const k of refs) { const p = W.pieces[k]; if (p && !add.includes(k)) files.push({src: p.src, siren: false, role: 'wheel', ref: true}); }
  }
  for (const p of parts) { const d = v.decals[p]; if (d) files.push({src: hdTier && d.hd ? d.hd : d.src, siren: false, role: 'decal'}); }
  return {files, hidden, paint: c.paint, tier: hdTier ? 'hd' : 'web', hdBody, exact: c.exact, changed, missing, parts: [...parts], brackets,
    bytes: files.reduce((a, f) => a + (f.src.size || 0), 0)};
}

export function fineRims(asm, cars) {
  if (!asm || asm.tier === 'hd') return asm;
  const fine = new Map();
  for (const v of cars || []) for (const p of Object.values(v?.tiers?.web?.pieces || {})) if (p.role === 'wheel' && p.hd) fine.set(p.src.url, p.hd);
  const files = asm.files.map(f => { const hd = f.role === 'wheel' && !f.ref && fine.get(f.src.url); return hd ? {...f, src: hd, plain: f.src} : f; });
  return {...asm, files, bytes: files.reduce((a, f) => a + (f.src.size || 0), 0)};
}

export function foreignFiles(v, part, tier = 'web', words = []) {
  if (!v || !HEX.test(part || '')) return [];
  const hd = tier === 'hd', out = [];
  for (const k of new Set([...piecesOf(v, part), ...bracketsFor(v, [part], [part, ...hexList(words, 200)])])) {
    const p = (hd && v.tiers.hd?.pieces[k]) || v.tiers.web.pieces[k];
    if (p) out.push({src: hd && p.hd ? p.hd : p.src, siren: false, role: p.role === 'wheel' || p.role === 'brake' ? 'wheel' : 'part', foreign: true});
  }
  const d = v.decals?.[part];
  if (d) out.push({src: hd && d.hd ? d.hd : d.src, siren: false, role: 'decal', foreign: true});
  return out;
}

export function closestConfig(v, words) {
  const w = new Set(hexList(words, 2000));
  let best = null, score = -1;
  for (const [n, c] of Object.entries(v?.configs || {})) {
    if (!c.parts.length) continue;
    let both = 0;
    for (const p of c.parts) if (w.has(p)) both++;
    const s = both / (c.parts.length + w.size - both || 1);
    if (s > score) { score = s; best = n; }
  }
  return best ?? Object.keys(v?.configs || {})[0] ?? null;
}

export function modsFromWords(v, n, words) {
  const c = v?.configs?.[String(n)], out = {};
  if (!c) return out;
  for (const p of hexList(words, 2000)) { const sl = v.mods?.[p]?.slot; if (sl && c.slots[sl] !== p) out[sl] = p; }
  return out;
}

export function slotOptions(v, slot, n) {
  const own = v?.configs?.[String(n)]?.slots?.[slot];
  const all = Object.entries(v?.mods || {}).filter(([, m]) => m.slot === slot).map(([p]) => p);
  return own ? [own, ...all.filter(p => p !== own)] : all;
}
export const hasModel = (v, part) => !!(v && (piecesOf(v, part).length || v.decals?.[part]));

export function swatches(v, n, max = 24) {
  const out = [], seen = new Set();
  const add = c => { if (c && !seen.has(c)) { seen.add(c); out.push(c); } };
  add(v?.configs?.[String(n)]?.paint);
  for (const p of v?.palettes || []) for (const c of p) { if (out.length >= max) break; add(c); }
  return out;
}

export function defaultTier() {
  return 'web';
}

const NEVER = new Set(['41c9fac3', '3a402c7e', 'bcd8a25f', '499debec', '6cfddd3e', '24532939', '2650b00f']);
export const MM_SLOT_NAMES = {"626a2997": "cargo cage", "be7e6e4d": "boat motors", "ae14c0c5": "side gun mounts", "9a9019bc": "weapon mount", "c057654a": "side mounts", "9233ba5e": "roof rails", "075ae741": "wood side trim", "086fab61": "frame and rams", "86795afc": "hood scoop", "707a6c65": "roof beacons", "d628c6ad": "cargo shelves", "f6d94904": "ambulance box", "f301bb67": "bed rails", "428c78d4": "front push bar", "41842dc9": "seats", "2012e970": "chassis frame", "6c83dbdb": "loader crane", "f28477ce": "exhaust", "f1ea1f74": "light strip", "18729f39": "roof rack", "59635323": "helicopter rotor", "983ba8fd": "saddlebags", "75705483": "roll cage", "6e5e9918": "roof rack frame", "06def7cd": "windscreen", "3b15e7e2": "light bar", "6aa21b5a": "deck", "2c78798f": "front fairing", "e8ea14fc": "stake sides", "4e618bce": "racks", "a90bda68": "whip antennas", "795a553b": "digger claw", "7bd41e6f": "backrest", "70e9b2a7": "digger bucket", "5405652c": "roof box", "11e06ead": "gear lever", "3dafd9ee": "hidden lights", "5b2d3e8a": "bike lights", "a8c0c98e": "sleeper cab", "efb569f5": "handlebars", "3f347673": "cab roof", "487b1907": "tank fairing", "ac70878e": "warning lights", "00c20479": "digger boom", "54376a3c": "fenders", "f8b27977": "headlight fairing", "11480fe5": "seat frame", "b99a4692": "machine body", "4d2e23ea": "ladder", "3932473b": "small lights", "c8027e7e": "emergency lights", "7029e21b": "tube bar", "8d0cf489": "window louvres", "752c1a7b": "antenna", "74ad8e42": "mud flaps", "d57f5359": "hydraulic lines", "b32aea33": "mirrors", "232d2b5f": "ladder rack", "e91087d1": "nose pod", "5dcf79c3": "digger stick", "ac89920d": "antennas", "08c08bc7": "spotlight", "6da00764": "winch", "a239ac32": "badges", "c56221ac": "roof strip", "55d7632d": "antenna", "8a28644c": "spotlight arm", "050257b2": "tow hitch", "05b54c9b": "small part"};
export const slotLabel = (v, sl) => v?.slotNames?.[sl] ? v.slotNames[sl].replace(/_/g, ' ') : MM_SLOT_NAMES[sl] ? `${MM_SLOT_NAMES[sl]} (Save Garage name)` : `other parts ${sl}`;
export function donorSlots(d) {
  const by = {};
  for (const [p, m] of Object.entries(d?.mods || {})) if (hasModel(d, p)) (by[m.slot] ||= []).push(p);
  const order = s => /rims/.test(d.slotNames?.[s] || '') ? 0 : /siren|lights/.test(d.slotNames?.[s] || '') ? 1 : 2;
  return Object.entries(by).map(([slot, parts]) => ({slot, name: slotLabel(d, slot), parts}))
    .sort((a, b) => order(a.slot) - order(b.slot) || a.name.localeCompare(b.name));
}
export function donorKits(d) {
  const civil = new Set();
  for (const c of Object.values(d?.configs || {})) if (!c.emergency) for (const p of c.parts) civil.add(p);
  const wheel = k => ['wheel', 'brake'].includes(d.tiers.web.pieces[k]?.role);
  return Object.entries(d?.configs || {}).filter(([, c]) => c.emergency).map(([n, c]) => ({cfg: n, pieces: [...sirenPieces(d, n)].filter(k => !wheel(k)),
    words: [...new Set([...c.parts, ...(c.implied || [])])].filter(p => !civil.has(p) && !NEVER.has(p) && !/rims|tyres/.test(d.slotNames?.[d.mods?.[p]?.slot] || ''))}));
}
export function mergeAssembly(asm, v, n, mods, merges, garage, tier = 'web') {
  if (!asm || !merges?.length) return asm;
  const hd = tier === 'hd', now = fitted(v, n, mods), out = {...asm, files: [...asm.files], foreign: 0};
  const srcOfPiece = (d, k) => { const p = (hd && d.tiers.hd?.pieces[k]) || d.tiers.web.pieces[k]; return p ? (hd && p.hd ? p.hd : p.src) : null; };
  const urls = (d, part) => new Set([...piecesOf(d, part).map(k => srcOfPiece(d, k)?.url), d.decals?.[part]?.src?.url, d.decals?.[part]?.hd?.url].filter(Boolean));
  const own = new Set(asm.parts || []), words = new Set();
  for (const m of merges) {
    const d = garage?.[m.from];
    if (!d) continue;
    if (m.kit != null) { const off = new Set([...(m.offW || []), ...(m.goneW || [])]); for (const w of donorKits(d).find(k => k.cfg === String(m.kit))?.words || []) if (!off.has(w)) words.add(w); }
    else if (m.part) { words.add(m.part); if (now[m.slot]) own.delete(now[m.slot]); }
  }
  for (const w of own) words.add(w);
  for (const m of merges) {
    const d = garage?.[m.from];
    if (!d) continue;
    const group = `${m.from}:${m.kit ?? m.slot}`, fit = kind => ({kind, key: m.from, group, body: d.tiers.web.body, ...(m.size && kind === 'wheel' ? {size: true} : {})});
    let add = [];
    if (m.kit != null) {
      const kit = donorKits(d).find(k => k.cfg === String(m.kit));
      const offP = new Set([...(m.offW || []), ...(m.goneW || [])].flatMap(w => piecesOf(d, w)));
      if (kit) add = kit.pieces.filter(k => !offP.has(k)).map(k => ({src: srcOfPiece(d, k), siren: true, role: 'part', fit: {...fit('part'), group: `${group}:${k}`}, mm: {from: m.from, kit: String(m.kit), w: d.tiers.web.pieces[k]?.part || ''}}));
    } else if (m.part) {
      add = piecesOf(d, m.part).map(k => { const p = d.tiers.web.pieces[k]; return {src: srcOfPiece(d, k), siren: false, role: p?.role === 'wheel' || p?.role === 'brake' ? 'wheel' : 'part', fit: fit(p?.role === 'wheel' ? 'wheel' : 'part'), mm: {from: m.from, slot: m.slot, w: m.part}}; });
      for (const k of bracketsFor(d, [m.part], words)) if (!piecesOf(d, m.part).includes(k)) add.push({src: srcOfPiece(d, k), siren: false, role: 'part', fit: fit('part'), mm: {from: m.from, slot: m.slot, w: m.part}});
      const dc = d.decals?.[m.part];
      if (dc) add.push({src: hd && dc.hd ? dc.hd : dc.src, siren: false, role: 'decal', fit: fit('scale'), mm: {from: m.from, slot: m.slot, w: m.part}});
      const cur = now[m.slot], isRim = /^rims/.test(v.slotNames?.[m.slot] || d.slotNames?.[m.slot] || '');
      const gone = cur ? urls(v, cur) : new Set();
      const blind = isRim && !out.files.some(f => f.role === 'wheel' && !f.fit && gone.has(f.src.url));
      out.files = out.files.map(f => f.role === 'wheel' && !f.fit && (gone.has(f.src.url) || blind) ? {...f, ref: true}
        : gone.has(f.src.url) ? null : f).filter(Boolean);
    }
    add = add.filter(f => f.src);
    out.files.push(...add);
    out.foreign += add.length;
  }
  const want = bracketsFor(v, own, words), was = new Set((asm.brackets || []).filter(k => !want.includes(k)).map(k => srcOfPiece(v, k)?.url));
  out.files = out.files.filter(f => f.fit || !was.has(f.src.url));
  const have = new Set(out.files.map(f => f.src.url));
  for (const k of want) { const src = srcOfPiece(v, k); if (src && !have.has(src.url)) out.files.push({src, siren: false, role: 'part'}); }
  out.brackets = want;
  out.bytes = out.files.reduce((a, f) => a + (f.src.size || 0), 0);
  out.changed = true;
  return out;
}
export const lookFiles = (merges, garage, tier = 'web') => (mergeAssembly({files: []}, {}, '', {}, merges, garage, tier)?.files || []).filter(f => f.fit);
export function partFiles(v, part) {
  const out = piecesOf(v, part).map(k => v.tiers.web.pieces[k]?.src).filter(Boolean);
  return out.length ? out : [v.decals?.[part]?.src].filter(Boolean);
}
export const kitFiles = (v, cfg) => (donorKits(v).find(k => k.cfg === String(cfg))?.pieces || []).map(k => v.tiers.web.pieces[k]?.src).filter(Boolean);
