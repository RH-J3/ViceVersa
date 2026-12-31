import {placeOf, lampKind, LAMP_MAT, SHADED, SHADED_ANY} from '../car-lamps.js';
export const PICS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap'];
const RED = [1, 0.07, 0.03], WHITE = [1, 1, 1];

const FLAT = new WeakMap();
const lin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export function flat(t) {
  const im = t?.image;
  if (!im || !(im.width > 0) || im.data) return null;
  if (!FLAT.has(im)) {
    let out = null;
    try {
      const c = document.createElement('canvas'); c.width = c.height = 16;
      const g = c.getContext('2d', {willReadFrequently: true}); g.drawImage(im, 0, 0, 16, 16);
      const d = g.getImageData(0, 0, 16, 16).data, n = d.length / 4, a = [0, 0, 0], q = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) { a[k] += d[i + k] / n; q[k] += d[i + k] * d[i + k] / n; }
      if (a.every((v, k) => Math.sqrt(Math.max(0, q[k] - v * v)) < 4)) {
        out = a.map(v => lin(v / 255));
        out.empty = a[1] > 200 && a[0] < 60 && a[2] < 170 ? 'green' : Math.abs(a[0] - 128) < 14 && Math.abs(a[1] - 128) < 14 && Math.abs(a[2] - 98) < 18 ? 'olive' : '';
      }
    } catch { out = null; }
    FLAT.set(im, out);
  }
  return FLAT.get(im);
}

const share = h => (/^[0-9a-f]{6}$/i.test(h || '') ? [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255) : null);
export const filmOf = glass => (typeof glass === 'string' ? share(glass) : glass > 0 ? Array(3).fill(1 - [0, 0.3, 0.55, 0.75, 0.9][Math.min(4, glass | 0)]) : null);

export function lookOf(s, m, car) {
  const {o, role} = s, n = String(o.name || '').toLowerCase(), mat = String(m.name || '');
  const place = placeOf(o.name) || placeOf(o.parent?.name), lamp = lampKind(n), c = m.color ? [m.color.r, m.color.g, m.color.b] : [1, 1, 1];
  if (m.userData.mmPr) return {kind: 'print'};
  const pics = {};
  for (const k of PICS) if (m[k]) pics[k] = m[k];
  const look = {kind: 'solid', c, rough: null, metal: null, coat: null, coatRough: null, pics, cut: m.alphaTest > 0 && !m.transparent ? m.alphaTest : 0, both: m.side !== 0, see: 0, lamp: 0};
  if (/^mirror$/i.test(mat) || m.transparent && /mirror_?glass/.test(n)) return Object.assign(look, {c: [0.8, 0.82, 0.84], rough: 0.03, metal: 1, coat: 0, pics: {}, flatly: true});
  if (m.transparent) {
    if (role === 'decal') return Object.assign(look, {see: m.opacity, over: [m.polygonOffsetFactor, m.polygonOffsetUnits]});
    const lens = !/^(ws|fs|rs|rw)$/.test(place || '') && (lamp || /lamp_lens|#lamp|#siren/i.test(mat) || /light|lamp|indicator/.test(n));
    if (lens) {
      const f = share(car.tints?.[place || (lamp === 'tail' ? 'lr' : 'lf')]) || WHITE, top = Math.max(...f, 0.02);
      return {kind: 'glass', pane: 0, clear: 0.9 * Math.sqrt(top), hue: f.map(v => Math.sqrt(v / top)), lamp: lamp === 'head' ? 1 : lamp === 'tail' ? 2 : 0};
    }
    const high = s.mid[1] > car.h * 0.7 && (s.size[0] > car.w * 0.5 || s.size[2] > car.l * 0.22);
    const kind = /^(ws|fs|rs|rw)$/.test(place || '') ? place : null;
    if (!kind && !high && !/window|windscreen|windshield|screen_[fr]|glass/.test(n) && !/^glass$/i.test(mat)) return {kind: 'glass', pane: 0, clear: 0.8, hue: WHITE, lamp: 0};
    const f = share(car.tints?.[kind]) || (car.tints ? null : car.film) || WHITE, top = Math.max(...f, 0.02);
    return {kind: 'glass', pane: 1, clear: (1 - (SHADED[kind] || SHADED_ANY)) * top * top, hue: f.map(v => (v / top) ** 2), lamp: 0};
  }
  const plainPic = flat(pics.map);
  if (plainPic) {
    delete pics.map;
    if (plainPic.empty === 'green') return Object.assign(look, {c: [0.6, 0.6, 0.62], rough: 0.22, metal: 1, coat: 0, flatly: true});
    if (!plainPic.empty) look.c = c.map((v, k) => v * plainPic[k]);
  }
  const bright = c[0] + c[1] + c[2] > 2.1, plastic = (m.metalness ?? 0) < 0.2, isLamp = LAMP_MAT.test(mat);
  if (lamp === 'head' && isLamp) {
    look.lamp = 1;
    if (!pics.map) Object.assign(look, {c: c.map(v => v * 0.92), rough: 0.14, metal: 1, coat: 0});
  } else if (lamp === 'tail' && isLamp) {
    const bowl = !pics.map && plastic;
    Object.assign(look, {lamp: 2, c: RED.map((v, k) => v * c[k] * (bowl ? 0.8 : 0.42)), rough: bowl ? 0.14 : 0.12, metal: bowl ? 1 : 0, coat: 0});
  } else if ((lamp === 'head' || lamp === 'tail') && !pics.map && plastic && !/case/.test(n)) Object.assign(look, {c: c.map(v => v * 0.9), rough: 0.16, metal: 1, coat: 0});
  else if (lamp === 'head' && pics.map) look.lamp = 1;
  else if (lamp === 'none' && /light_indicator/i.test(mat)) Object.assign(look, {c: c.map(v => v * 0.9), rough: 0.14, metal: 1, coat: 0});
  else if (lamp === 'none' && /reversinglight|foglight/.test(n) && !pics.map && plastic) Object.assign(look, {c: [0.69, 0.7, 0.72], rough: 0.12, metal: 1, coat: 0, flatly: true});
  else if (!lamp && isLamp && bright && Math.abs(s.mid[0]) < car.w * 0.4 && s.mid[2] < 0 && s.mid[2] > car.l * -0.26 && s.mid[1] > car.h * 0.35) Object.assign(look, {c: [0.003, 0.004, 0.006], rough: 0.14, metal: 0, coat: 0, flatly: true});
  else if (plainPic?.empty === 'olive' && !lamp && bright && plastic && /^other$/i.test(mat) && /bumper|trim|strip|chrome|moulding/.test(n)) Object.assign(look, {c: [0.77, 0.79, 0.8], rough: 0.1, metal: 1, coat: 0, flatly: true});
  else if (m.userData.sgPaint && !o.userData.mmCombo) Object.assign(look, {rough: Math.min(m.roughness, 0.42), metal: m.metalness, coat: 1, coatRough: 0.03});
  else if (look.cut && !pics.map && pics.normalMap && !lamp) Object.assign(look, {cut: 0, net: true});
  else if (s.wheel && plastic && m.roughness >= 0.7 && !pics.map && c[0] + c[1] + c[2] > 2.4 && !o.userData.mmCombo && !(m.vertexColors && o.geometry.attributes.color)) Object.assign(look, {c: [0.019, 0.019, 0.021], rough: 0.82, metal: 0, coat: 0});
  return look;
}
