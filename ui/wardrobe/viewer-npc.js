// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
export const NAME = 'viewer-npc';
export const LANE = 'A';
export const FORMAT = 'save-garage-npc3d/1';
export const INDEX = 'npc/index.json';
const FILE = /^(?!.*\.\.)npc\/[A-Za-z0-9_./-]{1,200}\.glb$/;
const ID = /^[a-z0-9_]{1,64}$/;
const HEX8 = /^[0-9a-f]{8}$/, HEX16 = /^[0-9a-f]{16}$/;
export const BODY_LAYERS = Object.freeze({'7e2c2f89': 'b4d9d470', '5e93d79dd2eb4a62': 'b4d9d470', 'b1b63eaa': 'b4d9d470', '78189d0486205147': 'b4d9d470', '84f9e7fa4e1f616d': 'b4d9d470',
  '70afbe3a': 'e0622b84', 'aa2f0fe4': 'e0622b84', '974fad244fbacad2': 'e0622b84', '1bbf2872888814fb': 'e0622b84'});
export const OTHER_BODY = /^(7e2c2f89|78189d0486205147|b1b63eaa)/;
export const SKIN_SLOTS = Object.freeze({upper: 'body upper', lower: 'body lower'});

function src(base, x) {
  if (!x || typeof x.file !== 'string' || !FILE.test(x.file)) return null;
  try {
    const url = new URL(x.file, base).href, n = Number(x.bytes);
    return url.startsWith(base) ? {url, size: Number.isFinite(n) && n > 0 ? n : 0, meshopt: true} : null;
  } catch { return null; }
}

export function readIndex(doc, base) {
  if (!doc || typeof doc !== 'object' || doc.format !== FORMAT || typeof base !== 'string' || !base) return null;
  const out = {lucia: {}, jason: {}};
  for (const who of ['lucia', 'jason']) {
    const list = doc.looks?.[who];
    if (!list || typeof list !== 'object') continue;
    for (const [id, x] of Object.entries(list)) {
      if (!ID.test(id) || !x || typeof x !== 'object') continue;
      const web = src(base, x.base);
      if (!web) continue;
      const hd = src(base, x.base.hd);
      const layers = {...BODY_LAYERS};
      for (const [g, l] of Object.entries(x.base.mesh_layers || {}).slice(0, 64)) if (HEX16.test(g) && HEX8.test(l)) layers[g] = l;
      const hair = src(base, x.hair);
      out[who][id] = {id, base: {web, hd: hd || null}, hair: hair ? {web: hair, hd: null} : null, layers,
        ...(hair && (x.hair.pieces || []).some(p => p?.slot === 'hair') ? {strands: true} : {}),
        skin: (Array.isArray(x.skin) ? x.skin : []).filter(r => r in SKIN_SLOTS)};
    }
  }
  return out;
}

export const MORE = 'npc-more.json';
const RAMP = /^[0-9a-f]{24}$/, CUT = /^(?:wardrobe\/(?:lucia|jason)\/hair\/[0-9a-f]{8}_[0-9a-f]{16}|characters\/(?:lucia|jason)\/base_hair)\.glb$/, FUR = Object.freeze(['brows', 'beard', 'lashes']);
const IRIS = /^[0-9a-f]{30}$/;
const linear = h => { const x = parseInt(h, 16) / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
export const rampOf = s => (RAMP.test(s || '') ? [0, 6, 12, 18].map(i => [0, 2, 4].map(j => linear(s.slice(i + j, i + j + 2)))) : null);
let more = null;
export const loadMore = () => (more ||= fetch(new URL(`./${MORE}${new URL(import.meta.url).search}`, import.meta.url).href, {credentials: 'same-origin', referrerPolicy: 'no-referrer'})
  .then(r => (r.ok ? r.json() : null)).catch(() => { more = null; return null; }));
export const rampFor = (ramps, kind, cut, told) => { const r = ramps?.[cut ? 'hair' : kind]; return !r || (r.same && told) ? null : r; };
export function hueOf(irises, to, from = 0) {
  const at = n => (IRIS.test(irises?.[n] || '') ? [0, 6, 12, 18, 24].map(i => [0, 2, 4].map(j => linear(irises[n].slice(i + j, i + j + 2)))) : null), a = at(to), b = at(from);
  return a && b && to !== from ? a.map((c, i) => c.map((x, j) => x / Math.max(0.002, b[i][j]))) : null;
}
export function placesOf(mean, s, parts = 4) {
  if (!Array.isArray(mean) || typeof s !== 'string') return null;
  const b = atob(s);
  return b.length === mean.length ? Float32Array.from(mean, (m, i) => m / 10000 + ((b.charCodeAt(i) << 24) >> 24) / (1000 * parts)) : null;
}
const LIB = '/api/extras/more/file?src=lp&p=', SKIN = '/api/extras/more/file?src=skin&p=', PART = /^[a-z0-9_]{1,80}$/;
export function faceOf(x, id, had, places) {
  if (!x || typeof x !== 'object' || !HEX16.test(x.skin || '')) return null;
  const shape = n => ({url: LIB + encodeURIComponent(`models/ped_head/${n}.glb`), size: 0, meshopt: true}), out = {key: id, skin: {url: `${SKIN}${x.skin}.png`, size: 0}}, by = places ? {places} : {};
  if (PART.test(x.to || '') && PART.test(x.from || '')) return {...out, to: shape(x.to), from: shape(x.from), ...by};
  if (x.head) return had[x.head] ? {...out, head: had[x.head].base.web, ...by} : null;
  return x.like ? (places ? {...out, ...by} : null) : out;
}
const OWN = '/api/extras/ownhair', STYLE = /^[a-z0-9_]{1,96}$/;
const OURS = {
  hairlob_fr1_041_straight_l09_non_sm_n: 'long-1',
  hairlob_fr1_040_straight_l09_non_sm_n: 'long-2',
  hairdreadlocks_mr1_001_straight_l07_non_sb_m: 'locs-1',
  hairdreadlocks_mr1_003_straight_l08_non_sb_m: 'locs-2',
  hairdreadlocks_fr1_034_curly_l05_non_sl_n: 'twists-1',
  hairdreadlocks_fr1_033_braided_l05_non_sm_n: 'braids-1',
  hairdreadlocks_mr1_016_straight_l08_non_non_n: 'braids-2',
  hairdreadlocks_fr1_010_braided_l08_non_non_n: 'braids-3',
  haircornrows_mr1_010_braided_l04_non_non_n: 'cornrows-1',
  cm_k25: '',
  face_4809255d: '',
  s_f_x_pg_stripclubdancers_00_face10: '',
  s_f_x_pg_stripclubdancers_00_face11: '',
  s_f_x_pg_stripclubdancers_00_face2: '',
  s_f_x_pg_stripclubdancers_00_face3: '',
  s_f_x_pg_stripclubdancers_00_face4: '',
  s_f_x_pg_stripclubdancers_00_face5: '',
  s_f_x_pg_stripclubdancers_00_face6: '',
  s_f_x_pg_stripclubdancers_00_face7: '',
  s_f_x_pg_stripclubdancers_00_face8: '',
  s_f_x_pg_stripclubdancers_00_face9: '',
};
export const loadOwn = () => fetch(OWN, {credentials: 'same-origin', signal: AbortSignal.timeout?.(8000)}).then(r => (r.ok ? r.json() : null)).then(x => new Set(x?.cuts || [])).catch(() => new Set());
export function withMore(index, doc, base, own = null) {
  if (!index || doc?.format !== 'vice-versa-npc/1') return index;
  const ramps = (Array.isArray(doc.ramps) ? doc.ramps : []).map(rampOf), out = {};
  const row = n => (n < 0 && ramps[~n] ? Object.assign([...ramps[~n]], {same: true}) : ramps[n] || null);
  for (const who of ['lucia', 'jason']) {
    const had = {...index[who]}, form = doc.shapes?.[who] || {}, sits = doc.sits?.[who] || {};
    for (const [id, x] of Object.entries(had)) { const sit = sits[id] && placesOf(sits.mean, sits[id], 8); if (sit) had[id] = {...x, base: {web: {...x.base.web, sit}, hd: x.base.hd && {...x.base.hd, sit}}}; }
    const all = out[who] = {...had};
    const onto = (from, to) => { const a = CUT.test(from) ? 'own' : from, p = a !== to && placesOf(form.mean, form[a]), q = p && placesOf(form.mean, form[to]); return q ? {onto: {key: to, from: p, to: q}} : {}; };
    for (const [id, x] of Object.entries(doc.people?.[who] || {})) {
      if (x === 0) delete all[id];
      if (!ID.test(id) || !Array.isArray(x)) continue;
      let face = had[x[0]], at = x[0];
      const fur = had[x[2]]?.hair?.web;
      const cut = typeof x[1] === 'string' && CUT.test(x[1]) ? {url: new URL(x[1], base).href, size: 0, meshopt: true} : had[x[1]]?.hair?.web;
      if (!face || !fur || !cut) continue;
      if (x[5]) {
        const {onto: p} = onto(x[0], id), own = faceOf(x[5], id, index[who], p && {from: p.from, to: p.to}), sit = sits[id] && placesOf(sits.mean, sits[id], 8);
        if (!own) continue;
        face = {...face, base: {web: {...face.base.web, face: own, ...(sit ? {sit} : {})}, hd: null}}; at = id;
      }
      const shop = CUT.test(x[1]), whole = x[1] === x[2], mine = shop && x[1].startsWith('characters/');
      const full = {...(x[3] & 8 ? {full: true} : {}), ...(x[3] & 16 ? {wild: true} : {}), ...(x[4] ? {turn: x[4]} : {})};
      all[id] = {...face, id, ...(x[3] & 4 ? {paint: true} : {}), hair: null, hairs: whole ? [{slot: 'base-hair', src: had[x[1]].hair, only: null, ...full, ...onto(x[1], at)}]
        : [{slot: shop ? 'base-cut' : 'base-hair', src: {web: cut, hd: shop && !mine ? {...cut, url: new URL(`hd/${x[1]}`, base).href} : null}, only: shop && !mine ? null : ['hair'], ...full, ...onto(x[1], at)}, {slot: 'base-face', src: {web: fur, hd: null}, only: FUR, ...onto(x[2], at)}]};
    }
    for (const [id, n] of Object.entries(doc.cuts?.[who] || {})) {
      const name = doc.cuts.names[n < 0 ? ~n : n], x = all[id], fur = x?.hairs && had[doc.people[who][id][2]]?.hair?.web;
      const real = !!own?.has(name) && STYLE.test(name), ours = !real && (OURS[id] ?? OURS[name]);
      if (!fur || !(real || ours)) continue;
      const its = /^cs_(.+)_hair/.exec(name)?.[1] || '';
      const {paint, ...rest} = x, at = doc.people[who][id][5] ? id : doc.people[who][id][0], face = x.hairs.find(h => h.slot === 'base-face') || {slot: 'base-face', src: {web: fur, hd: null}, only: FUR, ...onto(doc.people[who][id][2], at)};
      all[id] = {...rest, ...(n < 0 ? {paint: true} : {}), ...(real ? {ownCut: name} : {}), hairs: [{slot: 'base-cut', src: {web: real ? {url: `${OWN}/${name}.glb`, size: 0} : {url: new URL(`./own-hair/${ours}.glb`, import.meta.url).href, size: 0, meshopt: true}, hd: null}, only: null, ...onto(form[its] ? its : 'own', at)}, face]};
    }
    for (const [id, x] of Object.entries(doc.hair?.[who] || {})) {
      if (!all[id] || !Array.isArray(x)) continue;
      const hue = hueOf(doc.irises, x[3], x[4]);
      all[id] = {...all[id], ramps: {hair: row(x[0]), beard: row(x[1]), brows: row(x[2])}, ...(hue ? {hue} : {})};
    }
  }
  return out;
}

export function lookId(npc) {
  return npc && !npc.own && !npc.mixed && typeof npc.id === 'string' && ID.test(npc.id) ? npc.id : '';
}

export function headPlaces(doc, who, id) {
  const x = doc?.people?.[who]?.[id], key = Array.isArray(x) && !x[5] ? x[0] : id, form = doc?.shapes?.[who], to = form && placesOf(form.mean, form[key]);
  return to ? {key, from: placesOf(form.mean, form.own), to} : {key, from: null, to: null};
}

export function charFor(player, npc) {
  if (!player || !npc?.base?.web) return null;
  return {...player, base: {web: npc.base.web, hd: npc.base.hd || null}, hair: npc.hair || null, layers: npc.layers || {}, npc: npc.id,
    skin: npc.skin || [], ...(npc.hairs ? {hairs: npc.hairs} : {}), ...(npc.paint ? {paint: true} : {}), ...(npc.ramps ? {ramps: npc.ramps} : {}), ...(npc.hue ? {hue: npc.hue} : {})};
}

export const isGrey = c => Math.max(...c) - Math.min(...c) < 0.02;
export function skinGain(want, from, least = 0.12) {
  if (!want || !from) return [1, 1, 1];
  return want.map((x, i) => Math.min(2.6, Math.max(least, x / Math.max(0.004, from[i]))));
}
export const TONES = Object.freeze(['c0a195', 'b58a7b', 'a98265', '9b7962', '624438', '4a362d'].map(h => [0, 2, 4].map(j => linear(h.slice(j, j + 2)))));
export const skinWord = (skin, npc) => {
  const b = skin?.body, goes = b === (skin?.face ?? (npc ? b : skin?.own));
  return !TONES[b] || (goes && !npc) ? '' : b + (goes ? '' : 'x');
};
const FACES = {maleek_rivers: 4, brittney_billysgang: 4};
const apart = (a, b) => a.some((x, i) => Math.max(x, b[i]) > 1.5 * Math.min(x, b[i]));
export const skinOf = (C, word, tones, part) => {
  const own = !C?.npc || !!C.skin?.length, neck = tones?.head || null;
  if (part === 'head') return TONES[FACES[C?.npc]] || null;
  if (own && !word.endsWith('x')) return C?.npc && neck && tones[part] && apart(neck, tones[part]) ? neck : null;
  return TONES[parseInt(word)] || (own ? null : neck);
};

export function underSkin(C, g) {
  if (!C?.skin?.length || !g?.body) return false;
  return C.skin.some(r => SKIN_SLOTS[r] === g.slot);
}
