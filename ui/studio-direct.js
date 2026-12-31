import * as THREE from 'three/webgpu';
import {gone, pixelsOf} from './studio-pictures.js';
import {layered, outward, ground, joined, limbsOf, hoodOf, wornAs, fits} from './studio-layers.js';

const QS = new URLSearchParams(location.search || (() => { try { return window.parent !== window ? window.parent.location.search : ''; } catch { return ''; } })());
const ARRAYS = {Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array};
const kindOf = a => Object.prototype.toString.call(a).slice(8, -1);
function mine(a, copy) {
  const T = ARRAYS[kindOf(a)];
  if (!T) throw new Error('a vertex list of an unknown kind (' + kindOf(a) + ')');
  const v = new T(a.buffer, a.byteOffset, a.length);
  return copy ? v.slice() : v;
}

const KEEP = ['position', 'normal', 'tangent', 'uv', 'uv1', 'uv2', 'color'];
const LOOK = ['mmFin', 'mmDec', 'mmUv', 'mmFx', 'mmSpec', 'mmPrUv'];
const lists = new WeakMap();
let listed = 0;
const own = (g, k) => g.userData.sgWas?.[k] || g.attributes[k];
const listVer = a => { if (!a) return ''; let n = lists.get(a); if (!n) lists.set(a, n = ++listed); return n + '.' + (a.version ?? a.data?.version ?? ''); };
const pointVer = g => listVer(own(g, 'position'));
const lookVer = g => LOOK.concat('sgscalp', 'color').map(k => listVer(g.attributes[k])).join('.');
const decOf = m => { const U = m?.userData?.mmFinPatched ? m.userData.mmU : null; return U ? {tex: U.mmDecOn.value ? U.mmDecTex.value : null, xf: U.mmDecXf.value} : null; };
const decSig = d => (d ? (d.tex ? d.tex.uuid + ':' + d.tex.version + ':' + (d.tex.image ? 1 : 0) + ':' + [d.xf.x, d.xf.y, d.xf.z, d.xf.w].join() : 'look') : '');
const prSig = P => (P ? P.mmPrTex.value.uuid + ':' + P.mmPrTex.value.version + ':' + (P.mmPrTex.value.image ? 1 : 0) + ':' + P.mmPrKind.value + ':' + P.mmPrXf.value.elements.join() + ':' + P.mmPrT.value.map(v => [v.x, v.y, v.z, v.w].join()).join() : '');
const NUM = ['opacity', 'alphaTest', 'side', 'roughness', 'metalness', 'aoMapIntensity', 'emissiveIntensity', 'envMapIntensity', 'clearcoat',
  'clearcoatRoughness', 'specularIntensity', 'ior', 'transmission', 'thickness', 'sheen', 'sheenRoughness', 'polygonOffsetFactor', 'polygonOffsetUnits'];
const FLAG = ['transparent', 'vertexColors', 'depthWrite', 'depthTest', 'flatShading', 'polygonOffset', 'toneMapped', 'visible'];
const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap'];
const COLOURS = ['color', 'emissive', 'specularColor', 'sheenColor'];
const TEX = ['wrapS', 'wrapT', 'magFilter', 'minFilter', 'anisotropy', 'flipY', 'colorSpace', 'generateMipmaps', 'premultiplyAlpha', 'unpackAlignment', 'channel', 'format', 'type'];

const cache = new Map();
let waiting = [], from = null, falls = () => false;

const skip = o => !o.visible || o.userData?.sgRef || o.userData?.sgOld || (o.userData?.mmPrint && ![].concat(o.material)[0]?.userData?.mmPr);
const irisOf = m => m?.userData?.sgIris?.value?.map(v => [v.x, v.y, v.z]) || null;
const irisSig = m => { const h = irisOf(m); return h ? 'eye' + h.map(v => v.map(x => x.toFixed(3)).join()).join(';') : ''; };
const inkOf = m => { const k = m?.userData?.sgInk, t = k?.u.sgInk.value; return t?.image?.width > 1 ? k : null; };
const inkSig = m => { const k = inkOf(m); return k ? 'ink' + k.on + k.u.sgInk.value.name : ''; };
const upOf = m => { const f = m?.userData?.sgMakeup; return f?.sgMakeupOn.value > 0 && f.sgMakeup.value?.image?.width > 1 ? {tex: f.sgMakeup.value, on: f.sgMakeupOn.value, at: f.at} : null; };
const upSig = m => { const u = upOf(m); return u ? 'up' + u.tex.uuid + u.on : ''; };
async function upPicture(b, {on, at}, over) {
  const lay = await over, w = b.width, h = b.height;
  if (!lay) return b;
  const g = Object.assign(document.createElement('canvas'), {width: w, height: h}).getContext('2d');
  g.drawImage(b, 0, 0);
  g.globalAlpha = Math.min(1, on); g.imageSmoothingQuality = 'high';
  g.drawImage(lay, at[0] * w, at[1] * h, at[2] * w, at[2] * h);
  b.close?.(); lay.close?.();
  return createImageBitmap(g.canvas, {premultiplyAlpha: 'none', colorSpaceConversion: 'none'});
}
const part = (x, a, b) => { const v = Math.min(1, Math.max(0, (x - a) / (b - a))); return v * v * (3 - 2 * v); }, along = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));
export function eyeColour(c, r, hue) {
  const f = Math.min(3.999, Math.max(0, (r - 0.085) / 0.028)), i = Math.floor(f), k = f - i, w = part(r, 0.198, 0.218), well = part(r, 0.09, 0.112), rim = 0.16 + 0.84 * along(0.209 - r, 0, 0.036);
  const red = 0.55 * part(r, 0.27, 0.42), lid = 0.5 + 0.5 * along(r - 0.209, 0, 0.03), own = [0, 1, 2].map(x => c[x] * (hue[i][x] + (hue[i + 1][x] - hue[i][x]) * k)), blue = part(own[2] / Math.max(own[0], 1e-3), 0.5, 0.95);
  for (let x = 0; x < 3; x++) {
    const iris = own[x] * ([0.45, 0.42, 0.52][x] * (1 - blue) + [0.9, 0.93, 0.84][x] * blue) * rim, dark = [0.004, 0.003, 0.0026][x];
    c[x] = (dark + (iris - dark) * well) * (1 - w) + ([0.4, 0.34, 0.3][x] * (1 - red) + [0.33, 0.16, 0.13][x] * red) * lid * w;
  }
  return c;
}
async function eyePicture(b, hue) {
  const w = b.width, h = b.height, g = Object.assign(document.createElement('canvas'), {width: w, height: h}).getContext('2d', {willReadFrequently: true});
  g.drawImage(b, 0, 0);
  const im = g.getImageData(0, 0, w, h), px = im.data, c = [0, 0, 0];
  const lin = Float32Array.from({length: 256}, (_, i) => (i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4)), out = Uint8Array.from({length: 4097}, (_, i) => Math.round(255 * (i / 4096 <= 0.0031308 ? i / 4096 * 12.92 : 1.055 * (i / 4096) ** (1 / 2.4) - 0.055)));
  for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 4) {
    for (let e = 0; e < 3; e++) c[e] = lin[px[k + e]];
    eyeColour(c, Math.hypot((x + 0.5) / w - 0.499, (y + 0.5) / h - 0.499), hue);
    for (let e = 0; e < 3; e++) px[k + e] = out[Math.min(4096, Math.round(c[e] * 4096))];
    px[k + 3] = 255;
  }
  b.close?.();
  return createImageBitmap(im, {premultiplyAlpha: 'none', colorSpaceConversion: 'none'});
}
const strands = o => !!(o.isMesh && o.userData?.sgHair && o.geometry?.isInstancedBufferGeometry && o.geometry.attributes.iA);
const drawn = o => o.isMesh && o.geometry?.attributes?.position && !o.isLineSegments2 && (strands(o) || !o.geometry.isInstancedBufferGeometry)
  && ![].concat(o.material).some(m => m?.isLineMaterial);
const dyeOf = o => { const d = [].concat(o.material)[0]?.uniforms?.sgDye?.value; return d && d.w > 0 ? [d.x, d.y, d.z, d.w] : null; };
const rampOf = o => { const u = [].concat(o.material)[0]?.uniforms; return u?.sgRamped?.value.x > 0.5 ? u.sgRamp.value.map(c => [c.x, c.y, c.z]) : null; };
const posed = o => (o.isSkinnedMesh && o.skeleton && o.geometry.attributes.skinIndex) || (o.morphTargetInfluences || []).some(x => x);

const neonSig = viewer => (viewer.vehicle?.root?.userData?.mmNeon || []).map(t => t.col + t.along + t.p.toArray().map(v => v.toFixed(3)).join()).join('|');

export function fingerprint(viewer) {
  let h = 2166136261, n = 0;
  const add = s => { s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } };
  const walk = o => {
    if (skip(o)) return;
    add(wornAs(o));
    if (drawn(o)) {
      n++;
      const g = o.geometry;
      if (strands(o)) add('hair' + dyeOf(o) + rampOf(o) + lieOf(g));
      add(g.uuid); add(pointVer(g)); add(g.attributes.color?.version ?? '-'); add(g.index?.version ?? '-'); add(lookVer(g)); add(rootSig(o)); add(insetOf(o).toFixed(4));
      for (const e of o.matrixWorld.elements) add(e.toFixed(4));
      for (const m of [].concat(o.material)) {
        if (!m) continue;
        add(m.uuid); add(m.version); add(decSig(decOf(m))); add(prSig(m.userData?.mmPr)); add(irisSig(m)); add(inkSig(m)); add(upSig(m));
        for (const k of COLOURS) if (m[k]?.isColor) add(m[k].getHex());
        for (const k of NUM) if (typeof m[k] === 'number') add(m[k].toFixed(3));
        for (const k of FLAG) add(m[k] ? 1 : 0);
        for (const k of MAPS) if (m[k]) { add(m[k].uuid); add(m[k].version); add(m[k].image ? 1 : 0); }
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(viewer.root);
  add('flame:' + JSON.stringify(viewer.mmLookState?.flame || null));
  add('neon:' + neonSig(viewer));
  return n + ':' + (h >>> 0).toString(36);
}

const sample = a => {
  if (!a) return '-';
  const n = a.length, k = Math.max(1, Math.floor(n / 256));
  let h = n;
  for (let i = 0; i < n; i += k) h = (Math.imul(h, 31) + Math.round(a[i] * 4096)) | 0;
  return h;
};
const srcOf = t => t?.image?.currentSrc || t?.image?.src || (t?.image ? t.image.width + 'x' + t.image.height + ':' + (t.name || '') : t?.uuid || '');
export function lookKey(viewer) {
  let h = 2166136261, n = 0;
  const add = s => { s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } };
  const walk = o => {
    if (skip(o)) return;
    if (drawn(o)) {
      n++;
      const g = o.geometry;
      add(o.name);
      if (strands(o)) add('hair' + sample(g.attributes.iA.data.array) + dyeOf(o) + rampOf(o));
      for (const k of [...KEEP, ...LOOK]) { const a = k === 'normal' ? null : g.attributes[k]; if (a) add(k + sample(a.isInterleavedBufferAttribute ? a.data.array : a.array)); }
      add(sample(g.index?.array)); add(g.drawRange.start + ',' + g.drawRange.count);
      for (const e of o.matrixWorld.elements) add(e.toFixed(4));
      for (const m of [].concat(o.material)) {
        if (!m) continue;
        add(m.type); add(m.name); add(m.userData?.mmFinPatched ? 1 : 0); add(irisSig(m)); add(inkSig(m)); add(upSig(m)); add(m.userData?.sgFabric || '');
        const d = decOf(m); add(d ? (d.tex ? srcOf(d.tex) : 'look') + [d.xf.x, d.xf.y, d.xf.z, d.xf.w].join() : '');
        const P = m.userData?.mmPr; add(P ? srcOf(P.mmPrTex.value) + P.mmPrKind.value + P.mmPrXf.value.elements.join() + P.mmPrT.value.map(v => [v.x, v.y, v.z, v.w].join()).join() : '');
        for (const k of COLOURS) if (m[k]?.isColor) add(m[k].getHex());
        for (const k of NUM) if (typeof m[k] === 'number') add(m[k].toFixed(3));
        for (const k of FLAG) add(m[k] ? 1 : 0);
        for (const k of MAPS) if (m[k]) add(k + srcOf(m[k]));
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(viewer.root);
  add('flame:' + JSON.stringify(viewer.mmLookState?.flame || null));
  add('neon:' + neonSig(viewer));
  return n + ':' + (h >>> 0).toString(36);
}

function attrOf(a, copy) {
  if (a.isInterleavedBufferAttribute) {
    const src = a.data.array, T = ARRAYS[kindOf(src)], out = new T(a.count * a.itemSize), st = a.data.stride;
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = src[i * st + a.offset + c];
    return new THREE.BufferAttribute(out, a.itemSize, a.normalized);
  }
  return new THREE.BufferAttribute(mine(a.array, copy), a.itemSize, a.normalized);
}

function packLook(out) {
  const ks = LOOK.filter(k => out.attributes[k]);
  if (ks.length < 2) return;
  const n = out.attributes[ks[0]].count;
  if (ks.some(k => out.attributes[k].count !== n)) return;
  const stride = ks.reduce((t, k) => t + out.attributes[k].itemSize, 0), arr = new Float32Array(n * stride);
  let off = 0;
  const at = [];
  for (const k of ks) {
    const a = out.attributes[k];
    for (let i = 0; i < n; i++) for (let c = 0; c < a.itemSize; c++) arr[i * stride + off + c] = a.getComponent(i, c);
    at.push([k, a.itemSize, off]);
    off += a.itemSize;
  }
  const buf = new THREE.InterleavedBuffer(arr, stride);
  for (const [k, size, o] of at) out.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, size, o, false));
}

const HAIR_MOST = 70000;
const WARM = [1, 0.84, 0.7], OWN_WARM = [1, 0.9, 0.82], luma = c => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
function strandColour(c, t, over, tone, dye, ramp, lock) {
  if (ramp) ownColour(c, ramp, t, lock);
  const W = ramp ? OWN_WARM : WARM, y = luma(c), warm = y / Math.max(1e-5, luma([c[0], c[1] * W[1], c[2] * W[2]]));
  const root = Math.min(1, Math.max(0, t / 0.4)), k = 0.55 * tone * (0.68 + 0.32 * root * root * (3 - 2 * root)) * over;
  const lit = dye ? Math.min(2.2, Math.max(0.45, y / dye[3])) : 1;
  for (let i = 0; i < 3; i++) c[i] = Math.min(1, dye ? lit * dye[i] : c[i] * W[i] * warm) * k;
}
function ownColour(c, ramp, t, lock) {
  const soft = (a, b, x) => { const v = Math.min(1, Math.max(0, (x - a) / (b - a))); return v * v * (3 - 2 * v); };
  let q = Math.min(1, Math.max(0, t)) ** 0.2;
  q = Math.min(2.9999, q * 3 * soft(0, 0.12, q) * (0.65 + 0.35 * soft(0.24, 0.4, lock)));
  const i = Math.floor(q);
  for (let x = 0; x < 3; x++) c[x] = ramp[i][x] + (ramp[i + 1][x] - ramp[i][x]) * (q - i);
}
const lies = new WeakMap();
function lieOf(g) {
  const d = (g.userData?.sgWhole || g.attributes).iA?.data, had = d && lies.get(d);
  if (!d) return 0;
  if (had?.v === d.version) return had.h;
  let by = Math.max(1, Math.floor(d.array.length / 9000)) | 1, h = d.array.length;
  if (by % 3 === 0) by += 2;
  for (let i = 0; i < d.array.length; i += by) h = (Math.imul(h, 31) + Math.round(d.array[i] * 8192)) | 0;
  lies.set(d, {v: d.version, h});
  return h;
}
const BRISTLE = 0.006;
function cutShort(o, A, segs) {
  const slot = o.userData.sgHair, long = o.geometry.userData?.sgLong || 0, out = [];
  if (!(long > 0 && long < BRISTLE) || !(slot === 'hair' || slot === 'beard' || (slot === 'brows' && segs > 8000))) return null;
  for (let i = 0; i < segs; i++) if (!i || A.iW.getZ(i) < 0.02) out.push(i, i); else out[out.length - 1] = i;
  return out;
}
function hairOf(o, used) {
  const g = o.geometry, dye = dyeOf(o), ramp = rampOf(o), key = 'h' + g.uuid + ':' + dye + ':' + ramp + ':' + lieOf(g) + (falls() ? ':' + performance.now() : '');
  used.add(key);
  const had = cache.get(key);
  if (had) return had;
  const A = g.userData?.sgWhole || g.attributes, segs = g.userData?.sgHairSegments || A.iA.data.count, cut = cutShort(o, A, segs), all = cut ? cut.length / 2 : segs, cum = cut ? null : g.userData?.sgLod?.cum;
  let n = all;
  if (n > HAIR_MOST) { n = HAIR_MOST; if (cum?.length > 1) { let i = 1; while (i < cum.length - 1 && cum[i + 1] <= HAIR_MOST) i++; n = cum[i]; } }
  const wide = 1.5 * Math.min(2.2, Math.sqrt(all / n) * Math.sqrt(g.userData?.sgLod?.K || 1)) * (o.userData.sgHair === 'hair' ? 1 : 0.7);
  const P = new Float32Array(n * 24), N = new Float32Array(n * 24), C = new Float32Array(n * 24), I = new Uint32Array(n * 12);
  const c0 = g.boundingSphere?.center || {x: 0, y: 0, z: 0}, a = [0, 0, 0], b = [0, 0, 0], ca = [0, 0, 0], cb = [0, 0, 0];
  const get = (at, i, out) => { out[0] = at.getX(i); out[1] = at.getY(i); out[2] = at.getZ(i); };
  const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; };
  const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const open = !!dye && !cut && o.userData.sgHair === 'hair' && g.userData?.sgLong < 0.015, tone = (o.material?.uniforms?.sgTone?.value ?? 1) * (open ? 1.8 : 1), over = open ? null : A.iO;
  const S = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const f = cut ? cut[i * 2] : i, l = cut ? cut[i * 2 + 1] : i;
    get(A.iA, f, a); get(A.iB, l, b); get(A.cA, f, ca); get(A.cB, l, cb);
    const lock = ramp && A.iR ? A.iR.getY(f) * 0.7 + (A.iR.getX(f) * 131.31 % 1) * 0.3 : 1;
    strandColour(ca, open ? 1 : A.iW.getZ(f), over ? over.getX(f) : 1, tone, dye, ramp, lock); strandColour(cb, open ? 1 : A.iW.getW(l), over ? over.getY(l) : 1, tone, dye, ramp, lock);
    const d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), out = [(a[0] + b[0]) / 2 - c0.x, (a[1] + b[1]) / 2 - c0.y, (a[2] + b[2]) / 2 - c0.z];
    const side = unit(cross(d, out)), up = unit(cross(side, d)), wa = A.iW.getX(f) * wide * 0.5, wb = A.iW.getY(l) * wide * 0.5;
    for (let q = 0; q < 2; q++) for (let v = 0; v < 4; v++) {
      const s = q ? up : side, k = (i * 8 + q * 4 + v) * 3, end = v > 1, w = (v & 1 ? 1 : -1) * (end ? wb : wa), p = end ? b : a, c = end ? cb : ca;
      for (let x = 0; x < 3; x++) { P[k + x] = p[x] + s[x] * w; N[k + x] = up[x]; C[k + x] = c[x]; }
    }
    for (let q = 0; q < 2; q++) { const k = i * 8 + q * 4; I.set([k, k + 1, k + 3, k, k + 3, k + 2], i * 12 + q * 6); }
    S.set([A.iW.getZ(f), A.iW.getW(l), A.iR ? A.iR.getX(f) : i * 0.618 % 1, lock, A.iW.getX(f), cut ? A.iW.getX(f) : A.iW.getY(l)], i * 6);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('color', new THREE.BufferAttribute(C, 3));
  out.setIndex(new THREE.BufferAttribute(I, 1));
  const U = o.material?.uniforms, K = g.userData?.sgLod?.K || 1;
  out.userData.strands = {S, slot: o.userData.sgHair, wide: wide / 1.5, thin: (U?.sgWidth?.value ?? 1) * K, apart: U?.sgKin?.value || 0, long: g.userData?.sgLong || 0, all: segs};
  cache.set(key, out);
  return out;
}
let hairMat = null;
const hairMaterial = () => (hairMat ||= Object.assign(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.7, metalness: 0, envMapIntensity: 0.35, side: THREE.DoubleSide}), {name: 'hair'}));

const PUSH_MOST = 0.007, UNDER = {in: 0.006, near: [0.02, 0.035]};
const clothOf = o => { for (let p = o; p; p = p.parent) if (p.userData?.sgCloth) return p; return null; };
const insetOf = o => Math.max(0, ...[].concat(o.material).map(m => m?.userData?.sgInset?.value || 0));
function pushOf(list) {
  const cloth = list.filter(o => !strands(o) && clothOf(o)), deep = Math.max(0, ...list.filter(o => !strands(o)).map(insetOf));
  return new Map(cloth.map(o => [o, Math.min(PUSH_MOST, Math.max(0, deep - insetOf(o)))]).filter(([, d]) => d > 0));
}
const worldOf = (P, m) => { const e = m.elements, out = new Float32Array(P.length); for (let i = 0; i < P.length; i += 3) for (let x = 0; x < 3; x++) out[i + x] = e[x] * P[i] + e[4 + x] * P[i + 1] + e[8 + x] * P[i + 2] + e[12 + x]; return out; };
function tucksOf(list, shape) {
  const cloth = list.filter(o => !strands(o) && clothOf(o) && posed(o)), done = new Map();
  return o => {
    if (done.has(o)) return done.get(o);
    const mine = insetOf(o), over = cloth.includes(o) ? cloth.filter(b => insetOf(b) < mine - 1e-4) : [], most = Math.min(UNDER.in, mine - Math.min(mine, ...over.map(insetOf)));
    const made = over.map(b => [b, shape(b)]), t = made.length ? {sig: ':t' + most.toFixed(4) + made.map(([, g]) => g.uuid).join(), of: P => {
      const all = made.map(([b, g]) => worldOf(g.attributes.position.array, b.matrixWorld)), join = new Float32Array(all.reduce((n, a) => n + a.length, 0));
      let at = 0;
      for (const a of all) { join.set(a, at); at += a.length; }
      return tucked(worldOf(P, o.matrixWorld), join, most);
    }} : null;
    done.set(o, t);
    return t;
  };
}
export function tucked(at, over, most, [near, far] = UNDER.near) {
  const out = new Float32Array(at.length / 3), box = new Map(), cell = v => Math.floor(v / far), key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512;
  for (let i = 0; i < over.length; i += 3) { const k = key(cell(over[i]), cell(over[i + 1]), cell(over[i + 2])), had = box.get(k); if (had) had.push(i); else box.set(k, [i]); }
  for (let i = 0; i < at.length; i += 3) {
    const X = cell(at[i]), Y = cell(at[i + 1]), Z = cell(at[i + 2]);
    let d = far * far;
    look: for (let x = X - 1; x <= X + 1; x++) for (let y = Y - 1; y <= Y + 1; y++) for (let z = Z - 1; z <= Z + 1; z++) for (const j of box.get(key(x, y, z)) || []) {
      d = Math.min(d, (over[j] - at[i]) ** 2 + (over[j + 1] - at[i + 1]) ** 2 + (over[j + 2] - at[i + 2]) ** 2);
      if (d < near * near) break look;
    }
    out[i / 3] = most * (1 - part(Math.sqrt(d), near, far));
  }
  return out;
}

const numbersOf = a => (!a ? null : a.array instanceof Float32Array && a.itemSize === 3 ? a.array : Float32Array.from({length: a.count * 3}, (_, i) => a.getComponent((i / 3) | 0, i % 3)));
const turnOf = (N, m) => { const e = m.elements, out = new Float32Array(N.length); for (let i = 0; i < N.length; i += 3) { const x = e[0] * N[i] + e[4] * N[i + 1] + e[8] * N[i + 2], y = e[1] * N[i] + e[5] * N[i + 1] + e[9] * N[i + 2], z = e[2] * N[i] + e[6] * N[i + 1] + e[10] * N[i + 2], l = Math.hypot(x, y, z) || 1; out[i] = x / l; out[i + 1] = y / l; out[i + 2] = z / l; } return out; };
const shapeOf = (meshes, made) => joined(meshes.map((o, k) => {
  const g = made[k], P = numbersOf(g.attributes.position), N = numbersOf(g.attributes.normal) || new Float32Array(P.length);
  return {P: worldOf(P, o.matrixWorld), N: turnOf(N, o.matrixWorld), W: worldOf(g.userData.from || P, o.matrixWorld), I: o.geometry.userData.sgAll || g.index?.array || Uint32Array.from({length: P.length / 3}, (_, i) => i), A: limbsOf(o), hood: hoodOf(o)};
}));
function dressedOf(viewer, list) {
  const base = viewer.base?.root, slots = new Map(), body = [];
  for (const {root, hidden} of viewer.slots?.values?.() || []) { const kind = root && !hidden ? wornAs(root) : '', laid = kind === 'laid'; if (root) slots.set(root, {kind: laid ? 'thing' : kind, laid, list: []}); }
  for (const o of list) {
    if (strands(o)) continue;
    let p = o;
    while (p && p !== base && !slots.has(p)) p = p.parent;
    if (slots.has(p)) slots.get(p).list.push(o); else if (p && o.userData.sgLayer && posed(o)) body.push(o);
  }
  return {body, worn: [...slots.values()].filter(s => s.kind && s.list.length)};
}
async function skinOf(body, shape, used, breath) {
  const made = new Map();
  for (const o of body) { await breath(); if (whole(o)) made.set(o, shape(o)); }
  if (!made.size) return null;
  const key = 'skin' + [...made].map(([o, g]) => g.uuid + placeOf(o)).join();
  used.add(key);
  if (!cache.has(key)) { const skin = shapeOf([...made.keys()], [...made.values()]); cache.set(key, {...skin, key, foot: ground(skin), dispose() {}}); }
  return cache.get(key);
}
async function layersOf(skin, worn, shape, used, breath) {
  for (const s of worn) s.deep = Math.max(...s.list.map(insetOf));
  if (!skin || !fits(worn)) return shape;
  const made = new Map(), at = o => made.get(o).uuid + placeOf(o);
  for (const o of worn.flatMap(s => s.list)) { await breath(); if (!whole(o)) return null; made.set(o, shape(o)); }
  const key = 'lay' + [skin.key, ...worn.map(s => s.kind + (s.laid ? '!' : '') + s.deep.toFixed(4) + s.list.map(at).join())].join('|');
  used.add(key);
  let got = cache.get(key);
  if (!got) {
    const shapes = [];
    for (const s of worn) { await breath(); shapes.push({...shapeOf(s.list, s.list.map(o => made.get(o))), kind: s.kind, laid: s.laid, deep: s.deep}); }
    const fit = await layered(skin, shapes.map(s => ({...s, from: s.W})), breath), now = new Map();
    worn.forEach((s, k) => { if (fit[k]) s.list.forEach((o, j) => { const g = reshaped(made.get(o), shapes[k], fit[k], shapes[k].at[j], o); if (g) now.set(at(o), g); }); });
    got = cache.get(key);
    if (got) for (const g of now.values()) g.dispose();
    else cache.set(key, got = {now, dispose() { for (const g of now.values()) g.dispose(); }});
  }
  return o => { const g = shape(o); return got.now.get(g.uuid + placeOf(o)) || g; };
}
const placeOf = o => '@' + o.matrixWorld.elements.map(x => x.toFixed(4)).join();
function reshaped(g, was, now, at, o) {
  const n = g.attributes.position.count * 3, P = Float32Array.from(numbersOf(g.attributes.position)), N = numbersOf(g.attributes.normal), M = Float32Array.from(N || P), back = new THREE.Matrix4().fromArray(o.matrixWorld.elements).invert(), e = back.elements;
  let some = false;
  for (let i = 0; i < n; i += 3) {
    const x = now.P[at + i] - was.P[at + i], y = now.P[at + i + 1] - was.P[at + i + 1], z = now.P[at + i + 2] - was.P[at + i + 2];
    if (x || y || z) { some = true; for (let c = 0; c < 3; c++) P[i + c] += e[c] * x + e[4 + c] * y + e[8 + c] * z; }
  }
  if (!some) return null;
  if (N) { const to = turnOf(now.N.subarray(at, at + n), back); for (let i = 0; i < n; i += 3) if (now.N[at + i] !== was.N[at + i] || now.N[at + i + 1] !== was.N[at + i + 1] || now.N[at + i + 2] !== was.N[at + i + 2]) for (let c = 0; c < 3; c++) M[i + c] = to[i + c]; }
  const out = new THREE.BufferGeometry();
  for (const k in g.attributes) if (k !== 'position' && k !== 'normal') out.setAttribute(k, attrOf(g.attributes[k]));
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  if (N) out.setAttribute('normal', new THREE.BufferAttribute(M, 3));
  if (g.index) out.setIndex(attrOf(g.index));
  for (const gr of g.groups) out.addGroup(gr.start, gr.count, gr.materialIndex);
  out.setDrawRange(g.drawRange.start, g.drawRange.count);
  out.userData = {...g.userData};
  if (!N) out.computeVertexNormals();
  return out;
}

function geometryOf(o, used, push = 0, tuck = null, ways = null) {
  const g = o.geometry, live = posed(o);
  let key = 'g' + g.uuid + ':' + pointVer(g) + ':' + (g.attributes.color?.version ?? '') + ':' + (g.index?.version ?? '') + ':' + g.groups.length + ':' + lookVer(g) + rootSig(o);
  if (live) {
    let h = 2166136261;
    const mix = x => { h ^= Math.round(x * 1e4); h = Math.imul(h, 16777619); };
    for (const x of o.skeleton?.boneMatrices || []) mix(x);
    for (const x of o.bindMatrix?.elements || []) mix(x);
    for (const x of o.morphTargetInfluences || []) mix(x);
    key += ':p' + (h >>> 0).toString(36) + ':' + push.toFixed(4) + (push || tuck ? ways?.sig(o) || '' : '') + (tuck?.sig || '');
  }
  used.add(key);
  const had = cache.get(key);
  if (had) return had;
  const out = new THREE.BufferGeometry();
  for (const k of KEEP) if (g.attributes[k]) out.setAttribute(k, attrOf(own(g, k), k === 'color'));
  for (const k of LOOK) if (g.attributes[k]) out.setAttribute(k, attrOf(g.attributes[k], k !== 'mmUv' && k !== 'mmPrUv'));
  packLook(out);
  if (g.index) out.setIndex(attrOf(g.index));
  for (const gr of g.groups) out.addGroup(gr.start, gr.count, gr.materialIndex);
  if (Number.isFinite(g.drawRange.count)) out.setDrawRange(g.drawRange.start, g.drawRange.count);
  if (live) bake(o, out, push, tuck, ways);
  out.userData.scalp = scalpOf(o);
  out.userData.roots = out.userData.scalp && rootsOf(o);
  cache.set(key, out);
  return out;
}

const headOf = o => { for (let p = o; p; p = p.parent) if (p.userData?.sgU) return p.userData.sgU; return null; };
function rootsOf(o) {
  const U = headOf(o);
  return U?.sgScalpCol ? {hue: U.sgScalpCol.value.toArray(), crop: U.sgCrop.value, grey: U.sgEven.value < 0.5 && U.sgCrop.value < 0.5 ? 1 : 0} : null;
}
const rootSig = o => { const r = o.geometry.attributes.sgscalp && rootsOf(o); return r ? r.hue.map(v => v.toFixed(4)).join() + ',' + r.crop.toFixed(2) + r.grey : ''; };
function scalpOf(o) {
  const a = o.geometry.attributes.sgscalp;
  if (!a) return null;
  const even = headOf(o)?.sgEven?.value > 0, out = new Float32Array(a.count);
  let some = false;
  const soft = even && headOf(o).sgCrop.value > 0.5;
  for (let i = 0; i < a.count; i++) { const v = a.getX(i); out[i] = soft ? Math.max(0, (v - 0.08) / 0.92) : even ? part((v - 0.08) / 0.92, 0.4, 1) : v; some ||= out[i] > 0; }
  return some ? (soft ? faded(o.geometry, out) : out) : null;
}
const FADE = 3, fades = new WeakMap();
function faded(g, w) {
  const ver = g.attributes.sgscalp.version, had = fades.get(g);
  if (had?.ver === ver) return had.out;
  const p = own(g, 'position'), ix = g.index, n = (ix || p).count, at = new Map(), id = new Uint32Array(p.count);
  for (let i = 0; i < p.count; i++) { const k = `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`; if (!at.has(k)) at.set(k, at.size); id[i] = at.get(k); }
  let v = new Float32Array(at.size);
  for (let i = 0; i < w.length; i++) v[id[i]] = Math.max(v[id[i]], w[i]);
  for (let turn = 0; turn < FADE; turn++) {
    const sum = new Float32Array(v.length), all = new Float32Array(v.length);
    for (let i = 0; i < n; i++) { const a = id[ix ? ix.getX(i) : i], j = i % 3 < 2 ? i + 1 : i - 2, b = id[ix ? ix.getX(j) : j]; sum[a] += v[b]; sum[b] += v[a]; all[a]++; all[b]++; }
    v = v.map((x, i) => (all[i] ? 0.5 * x + 0.5 * sum[i] / all[i] : x));
  }
  const out = w.map((_, i) => part(v[id[i]], 0.4, 1));
  fades.set(g, {ver, out});
  return out;
}

function bake(o, out, push = 0, tuck = null, ways = null) {
  const {P, N} = ways ? ways.stood(o) : stood(o);
  if (N && ways && (push || tuck)) {
    out.userData.from = P.slice();
    const D = ways.of(o);
    for (let i = 0; i < P.length; i++) P[i] += D[i] * push;
    if (tuck) tuck.of(P).forEach((d, i) => { if (d) for (let x = 0; x < 3; x++) P[i * 3 + x] -= D[i * 3 + x] * d; });
  }
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  if (N) out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  else out.computeVertexNormals();
  if (o.geometry.attributes.tangent) out.userData.leant = true;
  out.deleteAttribute('tangent');
}
function stood(o) {
  const src = own(o.geometry, 'position'), n = src.count, V = o.position.constructor;
  const p = new V(), q = new V(), nrm = own(o.geometry, 'normal'), as = src === o.geometry.attributes.position;
  const P = new Float32Array(n * 3), N = nrm ? new Float32Array(n * 3) : null;
  o.geometry.computeBoundingSphere?.();
  const e = (o.geometry.boundingSphere?.radius || 1) * 1e-3;
  for (let i = 0; i < n; i++) {
    if (as) o.getVertexPosition(i, p); else o.applyBoneTransform(i, p.fromBufferAttribute(src, i));
    P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z;
    if (!N) continue;
    if (o.isSkinnedMesh) {
      p.fromBufferAttribute(src, i); q.fromBufferAttribute(nrm, i).multiplyScalar(e).add(p);
      o.applyBoneTransform(i, p); o.applyBoneTransform(i, q);
      q.sub(p).normalize();
    } else q.fromBufferAttribute(nrm, i);
    N[i * 3] = q.x; N[i * 3 + 1] = q.y; N[i * 3 + 2] = q.z;
  }
  return {P, N};
}
export function waysOf(list, foot) {
  const roots = new Map(), at = new Map(), ways = new Map(), beside = o => roots.get(clothOf(o)) || [o];
  for (const o of list) { const r = !strands(o) && posed(o) && clothOf(o); if (r) { if (!roots.has(r)) roots.set(r, []); roots.get(r).push(o); } }
  const where = o => { if (!at.has(o)) at.set(o, stood(o)); return at.get(o); };
  return {
    sig: o => { let h = 2166136261; for (const b of beside(o)) for (const c of b.geometry.uuid + pointVer(b.geometry)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ':w' + (h >>> 0).toString(36); },
    stood: o => { if (!roots.has(clothOf(o))) return stood(o); const {P, N} = where(o); return {P: P.slice(), N: N && N.slice()}; },
    of(o) {
      if (!ways.has(o)) {
        const each = beside(o).filter(b => whole(b) && where(b).N), n = each.reduce((k, b) => k + where(b).P.length, 0), all = {P: new Float32Array(n), N: new Float32Array(n), A: new Uint8Array(n / 3 * 5)};
        let k = 0;
        for (const b of each) { const {P, N} = where(b); all.P.set(worldOf(P, b.matrixWorld), k); all.N.set(turnOf(N, b.matrixWorld), k); all.A.set(limbsOf(b), k / 3 * 5); k += P.length; }
        const D = outward(all, foot());
        k = 0;
        for (const b of each) ways.set(b, turnOf(D.subarray(k, k += where(b).P.length), new THREE.Matrix4().fromArray(b.matrixWorld.elements).invert()));
      }
      return ways.get(o);
    },
  };
}

function textureOf(t, used, hue = null, sig = '', up = null) {
  const img = t?.image;
  if (!img) { if (t) (used.late ||= new Set()).add(t); return null; }
  if (t.isCompressedTexture || t.isCubeTexture || t.isData3DTexture) throw new Error('a picture of a kind this page can’t take over');
  const key = 't' + t.uuid + ':' + t.version + sig;
  used.add(key);
  const had = cache.get(key);
  if (had) return had;
  const raw = img.data && !img.tagName;
  const out = raw ? new THREE.DataTexture(mine(img.data, true), img.width, img.height) : new THREE.Texture();
  for (const k of TEX) if (k in t && k in out) out[k] = t[k];
  if (!raw) {
    out.flipY = false;
    const over = up && createImageBitmap(up.tex.image, {premultiplyAlpha: 'none', colorSpaceConversion: 'none'}).catch(() => null);
    waiting.push(createImageBitmap(gone(t) ? pixelsOf(from, t) : img, {premultiplyAlpha: t.premultiplyAlpha ? 'premultiply' : 'none', colorSpaceConversion: 'none', imageOrientation: t.flipY ? 'flipY' : 'from-image'})
      .then(b => (hue ? eyePicture(b, hue) : over ? upPicture(b, up, over) : b)).then(b => { out.image = b; out.needsUpdate = true; }));
  }
  for (const k of ['offset', 'repeat', 'center']) if (t[k]) out[k].set(t[k].x, t[k].y);
  out.rotation = t.rotation || 0;
  out.name = t.name || '';
  if (raw) out.needsUpdate = true;
  cache.set(key, out);
  return out;
}

function materialOf(m, used, done) {
  if (!m) return null;
  if (done.has(m.uuid)) return done.get(m.uuid);
  let sig = (m.isMeshPhysicalMaterial ? 'P' : m.isMeshBasicMaterial ? 'B' : 'S') + '|' + (m.name || '');
  for (const k of NUM) sig += '|' + (typeof m[k] === 'number' ? +m[k].toFixed(4) : '');
  for (const k of FLAG) sig += typeof m[k] === 'boolean' ? (m[k] ? 1 : 0) : '-';
  for (const k of COLOURS) sig += '|' + (m[k]?.isColor ? m[k].getHexString() : '');
  for (const k of MAPS) sig += '|' + (m[k]?.image ? m[k].uuid + ':' + m[k].version : '');
  const dec = decOf(m), pr = m.userData?.mmPr || null;
  const ink = inkOf(m), fabric = m.userData?.sgFabric || '';
  sig += '|' + (m.normalScale ? m.normalScale.x + ',' + m.normalScale.y : '') + '|' + decSig(dec) + '|' + prSig(pr) + '|' + irisSig(m) + '|' + inkSig(m) + '|' + upSig(m) + '|' + fabric;
  if (done.has(sig)) { done.set(m.uuid, done.get(sig)); return done.get(sig); }
  const p = m.isMeshPhysicalMaterial ? new THREE.MeshPhysicalMaterial() : m.isMeshBasicMaterial ? new THREE.MeshBasicMaterial() : new THREE.MeshStandardMaterial();
  p.name = String(m.name || '');
  for (const k of NUM) if (typeof m[k] === 'number' && k in p) p[k] = m[k];
  for (const k of FLAG) if (typeof m[k] === 'boolean' && k in p) p[k] = m[k];
  for (const k of COLOURS) if (m[k]?.isColor && p[k]?.isColor) p[k].setRGB(m[k].r, m[k].g, m[k].b);
  for (const k of MAPS) if (m[k] && k in p) p[k] = k === 'map' ? textureOf(m[k], used, irisOf(m), irisSig(m) + upSig(m), upOf(m)) : textureOf(m[k], used);
  const b0 = m.userData?.mmBulb0;
  if (b0?.e?.isColor && QS.get('bulb') !== 'old') { if (p.emissive) p.emissive.setRGB(b0.e.r, b0.e.g, b0.e.b); p.emissiveIntensity = b0.i ?? 1; }
  if (m.normalScale && p.normalScale) p.normalScale.set(m.normalScale.x, m.normalScale.y);
  if (m.clearcoatNormalScale && p.clearcoatNormalScale) p.clearcoatNormalScale.set(m.clearcoatNormalScale.x, m.clearcoatNormalScale.y);
  if (dec) p.userData.mm = {dec: dec.tex ? textureOf(dec.tex, used) : null, xf: [dec.xf.x, dec.xf.y, dec.xf.z, dec.xf.w]};
  if (pr) p.userData.mmPr = {tex: textureOf(pr.mmPrTex.value, used), xf: Array.from(pr.mmPrXf.value.elements), kind: pr.mmPrKind.value ? 1 : 0, tints: pr.mmPrT.value.map(v => [v.x, v.y, v.z, v.w]),
    blend: true, offset: [m.polygonOffsetFactor, m.polygonOffsetUnits]};
  if (fabric) p.userData.fabric = fabric;
  if (ink) {
    const u = ink.u, four = l => l.map(v => [v.x, v.y, v.z, v.w]);
    Object.defineProperty(p.userData, 'ink', {value: {on: ink.on, tex: textureOf(u.sgInk.value, used), A: four(u.sgInkA.value), B: four(u.sgInkB.value), S: u.sgInkS.value.toArray()}, configurable: true});
  }
  done.set(m.uuid, p); done.set(sig, p);
  return p;
}

const whole = o => !!(o.geometry.attributes.position || strands(o));
export async function take(viewer, fit) {
  for (let i = 0; ; i++) {
    const list = [];
    if (i && fit && !fit()) return null;
    try { const got = await takeNow(viewer, list, i > 7); if (got) return got; } catch (e) { if (i > 7 || list.every(whole)) throw e; }
    await new Promise(r => setTimeout(r, 60));
  }
}
async function takeNow(viewer, list, last) {
  from = viewer.renderer; falls = () => !!viewer.vvFalls?.();
  const top = viewer.root, used = new Set(), done = new Map(), root = new THREE.Group();
  top.updateMatrixWorld(true);
  top.traverse(o => { if (o.isSkinnedMesh && o.skeleton) o.skeleton.update(); });
  const inv = new THREE.Matrix4().fromArray(top.matrixWorld.elements).invert(), m4 = new THREE.Matrix4();
  let pieces = 0, fresh = 0;
  const walk = o => {
    if (skip(o)) return;
    if (drawn(o) && whole(o)) list.push(o);
    for (const c of o.children) walk(c);
  };
  walk(top);
  const print = fingerprint(viewer);
  let t = performance.now(), skin = null;
  const breath = async ms => { if (performance.now() - t > (ms || 30)) { await new Promise(r => setTimeout(r, 0)); t = performance.now(); } };
  const push = pushOf(list), ways = waysOf(list, () => skin?.foot), shape = o => geometryOf(o, used, push.get(o) || 0, tuckOf(o), ways), tuckOf = tucksOf(list, shape);
  const kept = cache.size, {body, worn} = dressedOf(viewer, list);
  if (worn.length) skin = await skinOf(body, shape, used, breath);
  const lay = await layersOf(skin, worn, shape, used, breath);
  if (!lay && !last) return null;
  fresh = cache.size - kept;
  for (const o of list) {
    if (!whole(o)) { if (last) continue; return null; }
    const hair = strands(o), before = cache.size, g = hair ? hairOf(o, used) : (lay || shape)(o);
    fresh += cache.size - before;
    const mats = hair ? [hairMaterial()] : [].concat(o.material).map(m => materialOf(m, used, done));
    const x = new THREE.Mesh(g, Array.isArray(o.material) && !hair ? mats : mats[0]);
    x.name = (o.name || '') + ' ' + (o.parent?.name || '');
    x.renderOrder = o.renderOrder || 0;
    x.userData.snBeside = !!o.parent?.children.some(c => c.isMesh && [].concat(c.material).some(m => /#paint$|^paint_P/i.test(m?.name || '')));
    x.matrixAutoUpdate = false;
    x.matrix.copy(m4.fromArray(o.matrixWorld.elements).premultiply(inv));
    let wc = null, rim = false;
    for (let p = o; p && p !== top; p = p.parent) {
      if (p.userData?.mmSwapRim || /_stock_rim$/.test(p.name || '')) rim = true;
      const m = /^wheel_(lf|rf|lr|rr|lm\d*|rm\d*)$/.exec(p.name || '');
      if (m) { wc = m[1]; break; }
    }
    if (wc) { x.userData.snWheel = wc; x.userData.snRim = rim; x.userData.snTyre = !rim && /tyre|tire|rubber|tread|sidewall/i.test(o.name || ''); }
    root.add(x);
    pieces++;
    await breath(50);
  }
  const spots = [], e0 = inv.elements;
  top.traverse(o => {
    const n = String(o.name || '').toLowerCase();
    if (o.isMesh || /glass|case/.test(n)) return;
    const kind = /headlight(_hi)?_[lr]/.test(n) ? 'head' : /(taillight|brakelight)_[lrm]/.test(n) ? 'tail' : '';
    if (!kind) return;
    const w = o.matrixWorld.elements, x = w[12], y = w[13], z = w[14];
    spots.push({kind, p: [e0[0] * x + e0[4] * y + e0[8] * z + e0[12], e0[1] * x + e0[5] * y + e0[9] * z + e0[13], e0[2] * x + e0[6] * y + e0[10] * z + e0[14]]});
  });
  root.userData.snSpots = spots;
  const hubs = {};
  top.traverse(o => {
    const m = /^wheel_(lf|rf|lr|rr|lm\d*|rm\d*)$/.exec(o.name || '');
    if (!m || hubs[m[1]]) return;
    const w = o.matrixWorld.elements, x = w[12], y = w[13], z = w[14];
    hubs[m[1]] = [e0[0] * x + e0[4] * y + e0[8] * z + e0[12], e0[1] * x + e0[5] * y + e0[9] * z + e0[13], e0[2] * x + e0[6] * y + e0[10] * z + e0[14]];
  });
  root.userData.snHubs = hubs;
  const head = viewer.base?.bones?.get('SKEL_Head');
  root.userData.snHead = head ? new THREE.Vector3().setFromMatrixPosition(m4.fromArray(head.matrixWorld.elements).premultiply(inv)).toArray() : null;
  const flame = viewer.mmLookState?.flame || null, tips = [];
  if (flame) top.traverse(o => {
    if (o.isMesh || !/^exhaust(_\d+)?$/.test(o.name || '')) return;
    for (let p = o; p && p !== top; p = p.parent) if (p.visible === false) return;
    const w = o.matrixWorld.elements, x = w[12], y = w[13], z = w[14];
    const p = [e0[0] * x + e0[4] * y + e0[8] * z + e0[12], e0[1] * x + e0[5] * y + e0[9] * z + e0[13], e0[2] * x + e0[6] * y + e0[10] * z + e0[14]];
    const dx = -w[8], dy = -w[9], dz = -w[10];
    const d = [e0[0] * dx + e0[4] * dy + e0[8] * dz, e0[1] * dx + e0[5] * dy + e0[9] * dz, e0[2] * dx + e0[6] * dy + e0[10] * dz];
    const l = Math.hypot(...d) || 1;
    if (!tips.some(t => Math.hypot(t.p[0] - p[0], t.p[1] - p[1], t.p[2] - p[2]) < 0.03)) tips.push({p, d: d.map(v => v / l)});
  });
  root.userData.snFlames = tips.length ? {tips, ...flame} : null;
  const neon = [], car = viewer.vehicle?.root;
  for (const t of car?.userData?.mmNeon || []) {
    if (!/^[0-9a-f]{6}$/i.test(t.col || '')) continue;
    const h = t.L / 2, a = t.p.clone(), b = t.p.clone();
    if (t.along === 'z') { a.z -= h; b.z += h; } else { a.x -= h; b.x += h; }
    const to = v => { car.localToWorld(v); return [e0[0] * v.x + e0[4] * v.y + e0[8] * v.z + e0[12], e0[1] * v.x + e0[5] * v.y + e0[9] * v.z + e0[13], e0[2] * v.x + e0[6] * v.y + e0[10] * v.z + e0[14]]; };
    neon.push({a: to(a), b: to(b), c: t.col});
  }
  root.userData.snNeon = neon.length ? neon : null;
  if (!pieces) throw new Error('nothing is on show in the editor’s 3D view yet');
  const w = waiting; waiting = [];
  await Promise.all(w);
  root.userData.snDirect = true;
  root.updateMatrixWorld(true);
  const late = [...used.late || []], letters = viewer.vehicle?.root;
  if (/\|tz$/.test(letters?.userData?.mmPrKey || '')) late.push({get image() { return !/\|tz$/.test(letters.userData.mmPrKey || ''); }});
  return {root, used, pieces, fresh, print, late, materials: new Set(done.values()).size};
}
const missed = new WeakSet();
export async function arrived(late, ms) {
  const want = late.filter(t => !missed.has(t));
  for (const t0 = performance.now(); want.some(t => !t.image) && performance.now() - t0 < ms;) await new Promise(r => setTimeout(r, 40));
  for (const t of want) if (!t.image) missed.add(t);
  return want.some(t => t.image);
}

export function tidy(sets) {
  for (const [k, v] of cache) if (!sets.some(s => s?.has(k))) { v.dispose(); cache.delete(k); }
}
