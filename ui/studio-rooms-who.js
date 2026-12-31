import * as THREE from 'three/webgpu';
import {FABRICS, metresPerUv} from './wardrobe/viewer-cloth.js';
import {Fn, If, attribute, uniform, varying, texture, positionGeometry, positionPrevious, positionWorld, normalWorldGeometry, modelWorldMatrix, modelWorldMatrixInverse, cameraPosition, screenCoordinate, vertexIndex, instanceIndex, faceDirection, uv, varyingProperty,
  vec2, vec3, vec4, ivec2, float, int, mix, dot, cross, normalize, reflect, max, min, abs, pow, exp, sqrt, inverseSqrt, length, saturate, smoothstep, step, sin, cos, fract, floor, ceil, sign, atan, clamp, log2, exp2, dFdx, dFdy, select, storage, uint, atomicAdd, atomicLoad, atomicStore} from 'three/tsl';

const ROW = 1024, WIDE = 1024, KEY = 2048, DOME = 96, LUM = vec3(0.2126, 0.7152, 0.0722), lum = c => dot(c, LUM);
const first = o => [].concat(o.userData.vvWas || o.material)[0], files = o => o.userData.vvGeo || o.geometry;
const hairy = o => first(o)?.name === 'hair' && !!files(o).userData.strands;
export const kindOf = m => (m?.name === 'hair' ? 'hair' : /_89a1cf72$/.test(m?.name || '') ? 'eye' : /_(210fbc6a|379efcef)$/.test(m?.name || '') && !m.aoMap ? 'skin' : 'cloth');
const cropped = g => (/^(hair|beard)$/.test(g.userData.strands.slot) || (g.userData.strands.slot === 'brows' && (g.userData.strands.all || g.attributes.position.count / 8) > 8000)) && longOf(g) < 0.015;
const PLENTY = 32000, picks = new WeakMap(), piecesOf = g => pick(g)?.length ?? g.attributes.position.count / 8;
function pick(g) {
  if (picks.has(g)) return picks.get(g);
  const short = cropped(g), {S, slot} = g.userData.strands, n = g.attributes.position.count / 8, from = []; let out = null;
  if (short || slot !== 'hair' || g.userData.strands.fuzz) {
    for (let i = 0; i < n; i++) if (!i || S[i * 6] < 0.02) from.push(i);
    const at = from.map((_, i) => i * 0.6180339887 % 1), order = from.map((_, i) => i).sort((a, b) => at[a] - at[b]), all = short ? Math.min(n, PLENTY) : n; out = new Uint32Array(n); let c = 0;
    for (const k of order) { if (c >= all) break; for (let i = from[k], to = from[k + 1] ?? n; i < to; i++) out[c++] = i; }
    out = out.slice(0, c);
  }
  picks.set(g, out);
  return out;
}
const longs = new WeakMap();
function longOf(g) {
  if (!longs.has(g)) {
    const {S, long} = g.userData.strands, P = g.attributes.position.array, n = P.length / 24; let sum = 0, hairs = 0;
    if (!long) for (let i = 0; i < n; i++) { const p = i * 24; sum += Math.hypot(P[p + 6] - P[p], P[p + 7] - P[p + 1], P[p + 8] - P[p + 2]); hairs += S[i * 6] < 0.02; }
    longs.set(g, long || sum / Math.max(1, hairs));
  }
  return longs.get(g);
}

function fuzzy(root) {
  const all = []; root.traverse(o => { if (o.isMesh && hairy(o) && files(o).userData.strands.slot === 'hair') all.push(files(o)); });
  const most = Math.max(0, ...all.map(longOf));
  for (const g of all) { const l = longOf(g), is = l > 0.012 && l < 0.05 && most > 4 * l; if (!!g.userData.strands.fuzz !== is) { g.userData.strands.fuzz = is; picks.delete(g); } }
}

const OFF = 0.0005, rounded = new WeakMap(), CARRY = ['position', 'normal', 'uv', 'uv1', 'uv2', 'color'];
function rounder(g) {
  if (rounded.has(g)) return rounded.get(g);
  let out = g; const at = g.attributes, size = Object.keys(at).every(k => CARRY.includes(k) || k === 'tangent') && at.normal ? at.position.count : 0;
  if (size && size < 90000) {
    let V = size, room = Math.ceil(V * 1.6), ix = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({length: V}, (_, i) => i), groups = g.groups.length ? g.groups.map(x => ({...x})) : [{start: 0, count: ix.length, materialIndex: 0}], any = false;
    const lists = CARRY.filter(k => at[k]).map(k => { const a = at[k], n = a.itemSize, l = new Float32Array(room * n); for (let i = 0; i < V; i++) for (let c = 0; c < n; c++) l[i * n + c] = a.getComponent(i, c); return {k, n, l}; });
    for (let pass = 0; pass < 3; pass++) {
      const P = lists[0].l, N = lists[1].l, id = new Uint32Array(V), seen = new Map(), at0 = [], q = v => Math.round((v + 3) * 1e4);
      for (let i = 0; i < V; i++) { const k = (q(P[i * 3]) * 65536 + q(P[i * 3 + 1])) * 65536 + q(P[i * 3 + 2]); let j = seen.get(k); if (j === undefined) { seen.set(k, j = at0.length); at0.push(i); } id[i] = j; }
      const M = new Float32Array(at0.length * 4);
      for (let i = 0; i < V; i++) { const j = id[i] * 4, l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; M[j] += N[i * 3] / l; M[j + 1] += N[i * 3 + 1] / l; M[j + 2] += N[i * 3 + 2] / l; M[j + 3]++; }
      for (let j = 0; j < M.length; j += 4) { const l = Math.hypot(M[j], M[j + 1], M[j + 2]), k = l > M[j + 3] * 0.8 ? 1 / l : 0; M[j] *= k; M[j + 1] *= k; M[j + 2] *= k; }
      const bend = new Map(), cut = new Map(), v0 = V;
      const bent = (i, j) => {
        let a = id[i], b = id[j]; if (a === b) return null; if (a > b) [a, b] = [b, a];
        const k = a * 4194304 + b; let d = bend.get(k); if (d !== undefined) return d;
        const p = at0[a] * 3, r = at0[b] * 3, x = P[r] - P[p], y = P[r + 1] - P[p + 1], z = P[r + 2] - P[p + 2], m = a * 4, n = b * 4, u = (x * M[m] + y * M[m + 1] + z * M[m + 2]) / 8, w = -(x * M[n] + y * M[n + 1] + z * M[n + 2]) / 8;
        const s = -(u * M[m] + w * M[n]), t = -(u * M[m + 1] + w * M[n + 1]), v = -(u * M[m + 2] + w * M[n + 2]), l = Math.hypot(s, t, v);
        d = l > OFF && l < 0.22 * Math.hypot(x, y, z) && s * (M[m] + M[n]) + t * (M[m + 1] + M[n + 1]) + v * (M[m + 2] + M[n + 2]) > 0 ? [(P[p] + P[r]) / 2 + s, (P[p + 1] + P[r + 1]) / 2 + t, (P[p + 2] + P[r + 2]) / 2 + v] : null;
        bend.set(k, d); return d;
      };
      const middle = (i, j) => {
        const d = bent(i, j); if (!d) return -1;
        const k = i < j ? i * 4194304 + j : j * 4194304 + i; let m = cut.get(k); if (m !== undefined) return m;
        if (V >= room) { room = Math.ceil(room * 1.6); for (const q of lists) { const l = new Float32Array(room * q.n); l.set(q.l); q.l = l; } }
        m = V++; for (const {l, n} of lists) for (let c = 0; c < n; c++) l[m * n + c] = (l[i * n + c] + l[j * n + c]) / 2;
        lists[0].l.set(d, m * 3); { const l = lists[1].l, n = Math.hypot(l[m * 3], l[m * 3 + 1], l[m * 3 + 2]) || 1; l[m * 3] /= n; l[m * 3 + 1] /= n; l[m * 3 + 2] /= n; }
        cut.set(k, m); return m;
      };
      const next = [], far = (i, j) => { const l = lists[0].l; return Math.hypot(l[i * 3] - l[j * 3], l[i * 3 + 1] - l[j * 3 + 1], l[i * 3 + 2] - l[j * 3 + 2]); };
      for (const w of groups) {
        const start = next.length;
        for (let t = w.start; t + 2 < w.start + w.count; t += 3) {
          let i = ix[t], j = ix[t + 1], k = ix[t + 2], a = middle(i, j), b = middle(j, k), c = middle(k, i); const cuts = (a >= 0) + (b >= 0) + (c >= 0);
          if (!cuts) next.push(i, j, k);
          else if (cuts === 3) next.push(i, a, c, a, j, b, c, b, k, a, b, c);
          else {
            while (!(a >= 0 && c < 0)) [i, j, k, a, b, c] = [j, k, i, b, c, a];
            if (b < 0) next.push(i, a, k, a, j, k); else { next.push(a, j, b); if (far(i, b) < far(a, k)) next.push(i, a, b, i, b, k); else next.push(i, a, k, a, b, k); }
          }
        }
        w.start = start; w.count = next.length - start;
      }
      if (V === v0) break;
      any = true; ix = Uint32Array.from(next);
      if (V > 150000) break;
    }
    if (any) {
      out = new THREE.BufferGeometry();
      for (const {k, n, l} of lists) out.setAttribute(k, new THREE.BufferAttribute(l.slice(0, V * n), n));
      out.setIndex(new THREE.BufferAttribute(ix, 1)); if (g.groups.length) for (const w of groups) out.addGroup(w.start, w.count, w.materialIndex);
      out.userData = {...g.userData}; out.computeBoundingSphere(); g.addEventListener('dispose', () => out.dispose());
    }
  }
  rounded.set(g, out);
  return out;
}
function shape(o) {
  if (!o.userData.vvWho || o.isSkinnedMesh || files(o).morphAttributes?.position || kindOf(first(o)) !== 'cloth') return files(o);
  return o.userData.vvCut?.of === files(o) ? o.userData.vvCut.geo : rounder(files(o));
}
const wear = o => { const g = shape(o); if (o.geometry !== g) { o.userData.vvGeo ??= o.geometry; o.geometry = g; } };
function tucked(list, inv) {
  const m = new THREE.Matrix4(), v = new THREE.Vector3(), feet = [], legs = [], n3 = new THREE.Matrix3();
  for (const o of list) {
    if (o.isSkinnedMesh || files(o).morphAttributes?.position || kindOf(first(o)) !== 'cloth') continue;
    const g = rounder(files(o)), at = g.attributes.position, P = new Float32Array(at.count * 3); let low = 9, high = 0; m.multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < at.count; i++) { v.fromBufferAttribute(at, i).applyMatrix4(m).toArray(P, i * 3); low = Math.min(low, v.y); high = Math.max(high, v.y); }
    if (high < 0.5 && low < 0.08) feet.push({o, g, P}); else if (low < 0.25 && high > 0.6) legs.push({g, P, n: n3.getNormalMatrix(m).clone()});
  }
  if (!feet.length || !legs.length) { for (const {o} of feet) delete o.userData.vvCut; return; }
  const C = 0.025, grid = new Map(), key = (x, y, z) => ((x + 2048) * 4096 + y + 2048) * 4096 + z + 2048, mid = [[0, 0, 0], [0, 0, 0]], cx = legs[0].P.reduce((s, x, i) => (i % 3 ? s : s + x), 0) / (legs[0].P.length / 3);
  for (const {P} of legs) for (let i = 0; i < P.length; i += 3) if (P[i + 1] < 0.5) { const c = mid[P[i] < cx ? 0 : 1]; c[0] += P[i]; c[1] += P[i + 2]; c[2]++; }
  for (const c of mid) { c[0] /= c[2] || 1; c[1] /= c[2] || 1; }
  for (const {g, P, n} of legs) for (let i = 0; i < P.length; i += 3) if (P[i + 1] < 0.5) {
    v.fromBufferAttribute(g.attributes.normal, i / 3).applyMatrix3(n).normalize(); const c = mid[P[i] < cx ? 0 : 1];
    if (v.x * (P[i] - c[0]) + v.z * (P[i + 2] - c[1]) <= 0) continue;
    const k = key(Math.floor(P[i] / C), Math.floor(P[i + 1] / C), Math.floor(P[i + 2] / C)), had = grid.get(k), q = [P[i], P[i + 1], P[i + 2], v.x, v.y, v.z]; if (had) had.push(q); else grid.set(k, [q]);
  }
  for (const {o, g, P} of feet) {
    const off = new Uint8Array(P.length / 3); let inside = 0, outside = 0;
    for (let i = 0; i < P.length; i += 3) {
      const X = Math.floor(P[i] / C), Y = Math.floor(P[i + 1] / C), Z = Math.floor(P[i + 2] / C); let best = null, d = C * C, low = 9, high = 0;
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const q of grid.get(key(X + a, Y + b, Z + c)) || []) {
        const e = (q[0] - P[i]) ** 2 + (q[1] - P[i + 1]) ** 2 + (q[2] - P[i + 2]) ** 2; if (e > C * C) continue;
        low = Math.min(low, q[1]); high = Math.max(high, q[1]); if (e < d) { d = e; best = q; }
      }
      if (!best || low > P[i + 1] - 0.005 || high < P[i + 1] + 0.003) continue;
      const s = (P[i] - best[0]) * best[3] + (P[i + 1] - best[1]) * best[4] + (P[i + 2] - best[2]) * best[5]; if (s > 0) outside++; else inside++; if (s > -0.0015) off[i / 3] = 1;
    }
    if (!outside || outside > inside || g.groups.length) { delete o.userData.vvCut; continue; }
    const ix = g.index, n = (ix || g.attributes.position).count, keep = [], geo = new THREE.BufferGeometry(); let sig = 0;
    for (let t = 0; t < n; t += 3) { const a = ix ? ix.getX(t) : t, b = ix ? ix.getX(t + 1) : t + 1, c = ix ? ix.getX(t + 2) : t + 2; if (off[a] || off[b] || off[c]) sig = (Math.imul(sig, 31) + t) | 0; else keep.push(a, b, c); }
    if (o.userData.vvCut?.of === files(o) && o.userData.vvCut.sig === sig) continue;
    for (const k in g.attributes) geo.setAttribute(k, g.attributes[k]);
    geo.setIndex(keep); geo.userData = {...g.userData}; geo.boundingSphere = g.boundingSphere; o.userData.vvCut = {of: files(o), geo, sig};
  }
}

const EVEN = 0.014, CELLS = 1 << 18;
function combed(q, from, to) {
  const F = q.flow, N = q.nor, P = q.pos, sum = new Float32Array(CELLS * 6), at = (x, y, z) => ((Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (CELLS - 1)) * 6;
  for (let turn = 0; turn < 2; turn++) for (let i = from; i < to; i++) {
    const k = i * 4, x = P[k] / EVEN, y = P[k + 1] / EVEN, z = P[k + 2] / EVEN, X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), a = x - X, b = y - Y, c = z - Z; let t = 0, u = 0, v = 0, r = 0, s = 0, w = 0;
    for (let j = 0; j < 8; j++) {
      const m = (j & 1 ? a : 1 - a) * (j & 2 ? b : 1 - b) * (j & 4 ? c : 1 - c), g = at(X + (j & 1), Y + (j >> 1 & 1), Z + (j >> 2));
      if (!turn) { sum[g] += m * F[k]; sum[g + 1] += m * F[k + 1]; sum[g + 2] += m * F[k + 2]; sum[g + 3] += m * N[k]; sum[g + 4] += m * N[k + 1]; sum[g + 5] += m * N[k + 2]; }
      else { t += m * sum[g]; u += m * sum[g + 1]; v += m * sum[g + 2]; r += m * sum[g + 3]; s += m * sum[g + 4]; w += m * sum[g + 5]; }
    }
    if (turn) { const l = 0.8 / (Math.hypot(t, u, v) || 1), h = 0.85 / (Math.hypot(r, s, w) || 1); F[k] = F[k] * 0.2 + t * l; F[k + 1] = F[k + 1] * 0.2 + u * l; F[k + 2] = F[k + 2] * 0.2 + v * l; N[k] = N[k] * 0.15 + r * h; N[k + 1] = N[k + 1] * 0.15 + s * h; N[k + 2] = N[k + 2] * 0.15 + w * h; }
  }
}
const REACH = 0.075, picked = new WeakMap();
function pixels(t) {
  const im = t?.image; if (!im?.width) return null;
  if (!picked.has(t)) {
    const N = 192, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', {willReadFrequently: true}); let px = null;
    try { g.drawImage(im, 0, 0, N, N); px = g.getImageData(0, 0, N, N).data; } catch {  }
    picked.set(t, px && {N, px}); c.width = c.height = 0;
  }
  return picked.get(t);
}
function dyeAt(o) {
  const m = first(o), t = m.map, p = pixels(t), u = shape(o).attributes[t?.channel ? 'uv' + t.channel : 'uv'], v = new THREE.Vector2(), lin = x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  if (!p || !u) return t ? null : (i, out, k) => { out[k] = m.color?.r ?? 1; out[k + 1] = m.color?.g ?? 1; out[k + 2] = m.color?.b ?? 1; };
  t.updateMatrix();
  return (i, out, k) => {
    v.fromBufferAttribute(u, i).applyMatrix3(t.matrix);
    const x = Math.min(p.N - 1, Math.floor((v.x - Math.floor(v.x)) * p.N)), y = Math.min(p.N - 1, Math.floor((v.y - Math.floor(v.y)) * p.N)), q = ((t.flipY ? p.N - 1 - y : y) * p.N + x) * 4;
    out[k] = lin(p.px[q] / 255) * m.color.r; out[k + 1] = lin(p.px[q + 1] / 255) * m.color.g; out[k + 2] = lin(p.px[q + 2] / 255) * m.color.b;
  };
}
function meet(list, pos, out) {
  const all = [];
  for (const {o, at, base} of list) {
    const dye = first(o).map && dyeAt(o); if (!dye) continue;
    const c = new Float32Array(at.count * 3); for (let i = 0; i < at.count; i++) dye(i, c, i * 3);
    all.push({c, base, n: at.count, line: []});
  }
  const box = new Map(), key = (x, y, z) => ((x + 4096) * 8192 + y + 4096) * 8192 + z + 4096, F = 1 / 0.0015;
  all.forEach((a, j) => { for (let i = 0; i < a.n; i++) { const q = (a.base + i) * 4, k = key(Math.round(pos[q] * F), Math.round(pos[q + 1] * F), Math.round(pos[q + 2] * F)), had = box.get(k); if (!had) box.set(k, [j, i]); else had.push(j, i); } });
  for (const l of box.values()) for (let i = 0; i < l.length; i += 2) for (let j = 0; j < l.length; j += 2) if (l[i] !== l[j]) {
    const a = all[l[i]], b = all[l[j]], q = (a.base + l[i + 1]) * 4, r = [0, 1, 2].map(x => Math.max(-0.7, Math.min(0.7, Math.log((b.c[l[j + 1] * 3 + x] + 0.004) / (a.c[l[i + 1] * 3 + x] + 0.004)))));
    a.line.push(pos[q], pos[q + 1], pos[q + 2], ...r); break;
  }
  for (const a of all) {
    const L = a.line, some = L.length / 6; if (!some) continue;
    const by = Math.max(1, Math.floor(some / 160)) * 6;
    for (let i = 0; i < a.n; i++) {
      const q = (a.base + i) * 4, x = pos[q], y = pos[q + 1], z = pos[q + 2]; let near = 1, w = 0, r = 0, g = 0, b = 0;
      for (let k = 0; k < L.length; k += by) { const d = (L[k] - x) ** 2 + (L[k + 1] - y) ** 2 + (L[k + 2] - z) ** 2; if (d > REACH * REACH) continue; const v = 1 / (d + 1.5e-4); near = Math.min(near, d); w += v; r += v * L[k + 3]; g += v * L[k + 4]; b += v * L[k + 5]; }
      if (!w) continue;
      const f = 1 - Math.sqrt(near) / REACH, k = 0.5 * f * f * (3 - 2 * f) / w; out[q] = Math.exp(r * k); out[q + 1] = Math.exp(g * k); out[q + 2] = Math.exp(b * k);
    }
  }
}
const NEAR = [0, -1, 1].flatMap(a => [0, -1, 1].flatMap(b => [0, -1, 1].map(c => [a, b, c])));
function closed(s, ix, at, pos) {
  const n = (ix || s).count ?? s.length, id = new Uint32Array(s.length), of = new Map(); let w = [];
  for (let i = 0; i < s.length; i++) {
    const q = at(i), k = [0, 1, 2].reduce((k, c) => k * 16384 + Math.round(pos[q + c] * 4096) + 8192, 0); let j = of.get(k);
    if (j === undefined) { of.set(k, j = w.length); w.push(s[i]); } else w[j] = Math.max(w[j], s[i]);
    id[i] = j;
  }
  for (const f of [Math.max, Math.min]) {
    const t = w.slice();
    for (let i = 0; i < n; i += 3) { const c = [0, 1, 2].map(j => id[ix ? ix.getX(i + j) : i + j]), v = f(w[c[0]], w[c[1]], w[c[2]]); for (const j of c) t[j] = f(t[j], v); }
    w = t;
  }
  return Array.from(s, (v, i) => Math.max(v, w[id[i]]));
}
function evened(g) {
  const C = g.attributes.color.array, n = C.length / 24, by = Math.max(1, Math.floor(n / 9000)); let a = 0, k = 0;
  if (g.userData.strands.slot !== 'hair') return () => 1;
  for (let i = 0; i < n; i += by) for (const p of [i * 24, i * 24 + 6]) { a += C[p] * 0.2126 + C[p + 1] * 0.7152 + C[p + 2] * 0.0722; k++; }
  a = Math.max(1e-4, a / Math.max(1, k));
  return y => (y > 1e-6 ? (y / a) ** (y > a ? -LOCKS[1] : -LOCKS[0]) : 1);
}
const LOCKS = [0.35, 0.6];
const longHair = ({o, hair}) => hair && files(o).userData.strands.slot === 'hair' && !cropped(files(o));
function rooted(list, skins, pos, tie, dye, out) {
  const known = skins.map(q => files(q.o).userData).find(u => u.scalp && u.roots)?.roots;
  const F = 1 / 0.009, box = new Map(), most = new Map(), key = (x, y, z) => ((x + 4096) * 8192 + y + 4096) * 8192 + z + 4096, mean = [0, 0, 0]; let n = 0;
  for (const {o, at, base} of list) {
    const g = files(o), slot = g.userData.strands.slot, short = cropped(g); if (slot !== 'hair' && slot !== 'beard' && !short) continue;
    const share = !short ? 0.85 : slot === 'beard' ? 0.42 : 0.76;
    for (let i = 0, c = piecesOf(g), m = short ? 9000 : 1e9; i < c && m; i++) {
      const q = (base + i * 2) * 4; if (tie[q] > 0.02) continue; m--;
      if (!known) { const k = key(Math.floor(pos[q] * F), Math.floor(pos[q + 1] * F), Math.floor(pos[q + 2] * F)), had = box.get(k); if (had) had.push(q); else { box.set(k, [q]); most.set(k, share); } }
      for (let x = 0; x < 3; x++) mean[x] += (dye[q + x] / 255) ** 2; n++;
    }
  }
  if (n) for (const {o, at, base} of skins) {
    const s = new Float32Array(at.count); let some = false;
    if (!known) for (let i = 0; i < at.count; i++) {
      const q = (base + i) * 4, x = pos[q], y = pos[q + 1], z = pos[q + 2], X = Math.floor(x * F), Y = Math.floor(y * F), Z = Math.floor(z * F); let sum = 0, share = 0;
      for (const [a, b, c] of NEAR) { const g = key(X + a, Y + b, Z + c), l = box.get(g); if (!l) continue; share = Math.max(share, most.get(g)); for (const k of l) sum += Math.max(0, 1 - Math.hypot(pos[k] - x, pos[k + 1] - y, pos[k + 2] - z) * F); if (sum > 9) break; }
      s[i] = Math.min(1, sum / (share < 0.5 ? 9 : 5)) * share; some ||= sum > 0;
    }
    if (some) closed(s, shape(o).index, i => (base + i) * 4, pos).forEach((v, i) => { out[(base + i) * 4 + 3] = v; });
    const own = known && files(o).userData.scalp; if (own?.length === at.count) for (let i = 0; i < own.length; i++) out[(base + i) * 4 + 3] = own[i];
  }
  return known || {hue: mean.map(v => 0.7 * v / Math.max(1, n)), crop: list.some(longHair) ? 0 : 1, grey: 0, own: list.some(longHair) ? 0 : 1};
}
function lightness(list, pos) {
  let a = 0, b = 0; const c = [0, 0, 0], L = v => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  for (const {o, at, base} of list) {
    const dye = dyeAt(o), ix = shape(o).index, n = (ix || at).count / 3, by = Math.max(1, Math.floor(n / 300)); if (!dye) continue;
    for (let i = 0; i < n; i += by) {
      const [p, q, r] = [0, 1, 2].map(j => { const v = ix ? ix.getX(i * 3 + j) : i * 3 + j; if (!j) dye(v, c, 0); return (base + v) * 4; }), X = pos[q] - pos[p], Y = pos[q + 1] - pos[p + 1], Z = pos[q + 2] - pos[p + 2], U = pos[r] - pos[p], V = pos[r + 1] - pos[p + 1], W = pos[r + 2] - pos[p + 2];
      const area = Math.hypot(Y * W - Z * V, Z * U - X * W, X * V - Y * U) * by, l = Math.min(1, L(c)); a += area * l * l; b += area * l;
    }
  }
  return b > 0 ? a / b : 0;
}
export function gather(roots, inv, {skip = () => false, people = []} = {}) {
  const list = [], m = new THREE.Matrix4(), v = new THREE.Vector3(); let n = 0, k = 0, r = 6;
  for (const root of roots) {
    root.updateMatrixWorld(true);
    const who = people.includes(root);
    if (who) fuzzy(root);
    if (who) { const all = []; root.traverseVisible(o => { if (o.isMesh) { o.userData.vvWho = 1; all.push(o); } }); tucked(all, inv); }
    root.traverseVisible(o => {
      const at = o.isMesh && shape(o)?.attributes?.position;
      if (!at) return;
      const hair = who && hairy(o), hard = ![].concat(o.userData.vvWas || o.material).every(skip) && !(hair && cropped(files(o)));
      if (!hard && !who) return;
      if (hair) r += r & 1;
      const pieces = hair ? piecesOf(files(o)) : 0;
      list.push({o, at, who, hair, hard, pieces, base: r});
      if (hard) { const c = Math.ceil(pieces / 3); n += hair ? c * 4 : at.count; k += hair ? c * 6 : (shape(o).index || at).count; }
      if (who) { o.userData.vvAt = r; r += hair ? pieces * 2 : at.count; if (!hair && o.userData.vvWas) wear(o); }
    });
  }
  list.sort((a, b) => a.hair - b.hair);
  const some = people.length && r > 6, H = Math.max(1, Math.ceil(r / ROW)), P = new Float32Array(n * 3), I = new Uint32Array(k), pos = some ? new Float32Array(ROW * H * 4) : null, nor = some ? new Float32Array(ROW * H * 4) : null, any = list.some(q => q.hair), flow = some ? new Float32Array(ROW * H * 4).map((_, i) => (i & 3) < 3) : null, tie = any ? new Float32Array(ROW * H * 4) : null, dye = any ? new Uint8Array(ROW * H * 4) : null;
  let a = 0, b = 0, solid = 0;
  for (const {o, at, who, hair, hard, pieces, base} of list) {
    const g = shape(o), e = m.multiplyMatrices(inv, o.matrixWorld).elements, bent = o.isSkinnedMesh || g.morphAttributes?.position, N = g.attributes.normal, kind = kindOf(first(o));
    if (hair) {
      const A = at.array, B = N.array, C = g.attributes.color.array, X = g.userData.strands.S, L = pick(g), even = evened(g);
      for (let i = 0; i < pieces; i++) for (let end = 0; end < 2; end++) {
        const h = L ? L[i] : i, p = h * 24 + end * 6, q = (base + i * 2 + end) * 4, x = (A[p] + A[p + 3]) / 2, y = (A[p + 1] + A[p + 4]) / 2, z = (A[p + 2] + A[p + 5]) / 2, s = B[p], t = B[p + 1], u = B[p + 2];
        pos[q] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[q + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[q + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; pos[q + 3] = 1;
        nor[q] = e[0] * s + e[4] * t + e[8] * u; nor[q + 1] = e[1] * s + e[5] * t + e[9] * u; nor[q + 2] = e[2] * s + e[6] * t + e[10] * u;
        if (end) { const x = pos[q] - pos[q - 4], y = pos[q + 1] - pos[q - 3], z = pos[q + 2] - pos[q - 2], l = Math.hypot(x, y, z) || 1; flow[q] = flow[q - 4] = x / l; flow[q + 1] = flow[q - 3] = y / l; flow[q + 2] = flow[q - 2] = z / l; }
        tie[q] = X[h * 6 + end]; tie[q + 1] = X[h * 6 + 2]; tie[q + 2] = X[h * 6 + 4 + end]; tie[q + 3] = X[h * 6 + 3];
        const dim = even(C[p] * 0.2126 + C[p + 1] * 0.7152 + C[p + 2] * 0.0722);
        for (let c = 0; c < 3; c++) dye[q + c] = Math.min(255, Math.sqrt(C[p + c] * dim) * 255 + 0.5);
      }
      if (!cropped(g)) combed({flow, nor, pos}, base, base + pieces * 2);
      if (hard) for (let i = 0; i < pieces; i += 3) {
        const f = (L ? L[i] : i) * 24 + (i & 1) * 12, a0 = a;
        for (let j = 0; j < 4; j++, a++) {
          const p = f + j * 3, w = f + (j ^ 1) * 3, x = A[p] * 1.5 - A[w] * 0.5, y = A[p + 1] * 1.5 - A[w + 1] * 0.5, z = A[p + 2] * 1.5 - A[w + 2] * 0.5;
          P[a * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[a * 3 + 1] = Math.max(0, e[1] * x + e[5] * y + e[9] * z + e[13]); P[a * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        }
        I[b] = a0; I[b + 1] = a0 + 1; I[b + 2] = a0 + 3; I[b + 3] = a0; I[b + 4] = a0 + 3; I[b + 5] = a0 + 2; b += 6;
      }
      continue;
    }
    for (let i = 0, c = at.count; i < c; i++) {
      if (bent) o.getVertexPosition(i, v); else v.set(at.getX(i), at.getY(i), at.getZ(i));
      const x = e[0] * v.x + e[4] * v.y + e[8] * v.z + e[12], y = e[1] * v.x + e[5] * v.y + e[9] * v.z + e[13], z = e[2] * v.x + e[6] * v.y + e[10] * v.z + e[14];
      if (hard) { P[(a + i) * 3] = x; P[(a + i) * 3 + 1] = Math.max(0, y); P[(a + i) * 3 + 2] = z; }
      if (who) {
        const q = (base + i) * 4, s = N ? N.getX(i) : 0, t = N ? N.getY(i) : 1, u = N ? N.getZ(i) : 0, X = e[0] * s + e[4] * t + e[8] * u, Y = e[1] * s + e[5] * t + e[9] * u, Z = e[2] * s + e[6] * t + e[10] * u, l = Math.hypot(X, Y, Z) || 1;
        pos[q] = x; pos[q + 1] = y; pos[q + 2] = z; pos[q + 3] = kind === 'skin' ? 2 : 0; nor[q] = X / l; nor[q + 1] = Y / l; nor[q + 2] = Z / l; nor[q + 3] = kind === 'eye' ? 0.002 : 0.005;
      }
    }
    if (hard) { if (g.index) for (let i = 0; i < g.index.count; i++) I[b++] = a + g.index.getX(i); else for (let i = 0; i < at.count; i++) I[b++] = a + i; a += at.count; solid = b; }
  }
  const dressed = list.filter(q => q.who && !q.hair), skins = dressed.filter(q => kindOf(first(q.o)) === 'skin'), root = any ? rooted(list.filter(q => q.hair), skins, pos, tie, dye, flow) : {hue: [0, 0, 0], crop: 0, grey: 0}, light = some ? lightness(dressed, pos) : 0;
  if (some) meet(skins, pos, flow);
  const box = new THREE.Box3(), geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setIndex(new THREE.BufferAttribute(I, 1));
  for (let i = 0; i < n * 3; i += 3) box.expandByPoint(v.set(P[i], P[i + 1], P[i + 2]));
  if (some) {
    const c = box.getCenter(new THREE.Vector3());
    for (let i = 0; i < 6; i++) { pos.set([c.x, c.y + 0.2, c.z, 3], i * 4); nor.set([0, 0, 0, 0], i * 4); nor[i * 4 + (i >> 1)] = i & 1 ? -1 : 1; }
  }
  return {geo, box, solid, n, points: some ? r : 0, H, pos, nor, flow, tie, dye, root, light, hair: list.filter(q => q.hair && q.hard).map(q => q.o)};
}

const SHEAF = 256, NOBODY = [0.0024, 0.6, 1, 9, 0.9];
const kindsOf = (g, n) => {
  const {slot, wide = 1, thin = 1, apart = 0} = g.of.userData.strands, FEW = n > 5 ? FINE : n > 1 ? FINE / 2 : FINE / 4, k = m => thin * g.more / Math.max(1, Math.min(m, n));
  if (g.short) { const c = slot === 'beard' ? 3 : 4; return [Math.max(slot === 'beard' ? 0.0005 : 0.0008, apart), STUB * (slot === 'beard' ? 1.4 : 1) * thin * g.more / c, 0.35, c, 1]; }
  return g.fuzz ? [Math.max(0.0006, Math.min(0.0025, apart)), thin * g.more / FEW, 0.6, FEW, 1] : slot === 'hair' ? [0.0024, 0.6 * wide, 1, 9, 0.9] : slot === 'beard' ? [0.0007, k(3), 0.5, 3, 0.55] : slot === 'brows' ? [Math.max(0.0003, apart), thin * g.more / FEW, 0.25, FEW, 1] : [0, thin, 0.3, 1, 0.5];
};
const FINE = 8, STUB = 1.6, sheer = g => { const {slot, fuzz} = g.userData.strands; return !!fuzz || slot === 'brows' || cropped(g); }, copies = (g, n) => (g.sheer ? g.how[3] : Math.min(n, g.how[3]));
let sheaf = null;
const lie = (g, n, ppm = 0) => {
  if (g.for !== n) { g.for = n; g.how = kindsOf(g, n); }
  const all = g.pieces * copies(g, n), long = !g.short && g.slot === 'hair', share = long || g.sheer || !ppm ? 1 : Math.min(1, Math.max(0.03, g.fine * g.how[1] * ppm / g.how[4]));
  g.instanceCount = Math.ceil(all * share / SHEAF); g.last = Math.ceil(all * share);
};
function strands(of) {
  if (!sheaf) {
    const n = new Float32Array(SHEAF * 12).fill(0), ix = new Uint16Array(SHEAF * 6);
    for (let i = 0; i < SHEAF; i++) { for (let j = 0; j < 4; j++) n[(i * 4 + j) * 3 + 2] = 1; ix.set([0, 1, 3, 0, 3, 2].map(k => i * 4 + k), i * 6); }
    sheaf = {p: new THREE.BufferAttribute(new Float32Array(SHEAF * 12), 3), n: new THREE.BufferAttribute(n, 3), ix: new THREE.BufferAttribute(ix, 1)};
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', sheaf.p); g.setAttribute('normal', sheaf.n); g.setIndex(sheaf.ix);
  if (!of.boundingSphere) of.computeBoundingSphere();
  g.boundingSphere = of.boundingSphere.clone(); g.boundingSphere.radius += 0.02;
  const pieces = piecesOf(of), S = of.userData.strands.S, L = pick(of); let fine = 0;
  for (let i = 0; i < pieces; i++) { const h = (L ? L[i] : i) * 6; fine += (S[h + 4] + S[h + 5]) / 2; }
  return Object.assign(g, {of, pieces, more: of.attributes.position.count / 8 / pieces, fine: fine / Math.max(1, pieces), slot: of.userData.strands.slot, fuzz: !!of.userData.strands.fuzz, sheer: sheer(of), short: cropped(of)});
}

const SIFTED = 1 << 20, SLOTS = 12, CELL = 4;
function sieve(renderer, U, posT) {
  if (!renderer.backend.isWebGPUBackend || /[?&]sieve=0\b/.test(location.search)) return null;
  const listed = new THREE.StorageBufferAttribute(new Uint32Array(SIFTED), 1), found = new THREE.StorageBufferAttribute(new Uint32Array(SLOTS * 2), 1), tally = new THREE.StorageBufferAttribute(new Uint32Array(SLOTS), 1);
  const list = storage(listed, 'uint', SIFTED), count = storage(found, 'uint', SLOTS * 2), adds = storage(tally, 'uint', SLOTS).toAtomic();
  const far = new THREE.RenderTarget(1, 1, {depthBuffer: false, type: THREE.HalfFloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter}); far.texture.generateMipmaps = false;
  const farT = texture(far.texture), now = uniform(new THREE.Matrix4()), was = uniform(new THREE.Matrix4()), lens = uniform(new THREE.Vector2()), size = uniform(new THREE.Vector2(1, 1)), all = uniform(1), apart = uniform(0.007), slots = [];
  const depthT = texture(new THREE.DepthTexture(1, 1)), quad = new THREE.QuadMesh(), mat = new THREE.NodeMaterial(); mat.name = 'hair cells'; mat.depthTest = mat.depthWrite = false;
  mat.fragmentNode = Fn(() => {
    const at = ivec2(screenCoordinate.xy).mul(CELL).toVar(), end = ivec2(depthT.size(0)).sub(1), d = float(0).toVar();
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) d.assign(max(d, depthT.load(min(at.add(ivec2(x, y)), end)).r));
    return vec4(min(lens.y.div(lens.x.sub(d).max(1e-6)), 1e4), 0, 0, 1);
  })();
  quad.material = mat;
  const slot = i => slots[i] ||= (() => {
    const base = uniform(0, 'uint'), pieces = uniform(1, 'uint'), copies = uniform(1), args = new THREE.IndirectStorageBufferAttribute(new Uint32Array([SHEAF * 6, 0, 0, 0, 0]), 1), draw = storage(args, 'uint', 5), me = uint(i), xy = k => ivec2(int(k.mod(ROW)), int(k.div(ROW)));
    const hides = p => {
      const c = was.mul(p).toVar(), q = c.xy.div(c.w).mul(vec2(0.5, -0.5)).add(0.5).toVar(), at = ivec2(floor(q.mul(size).sub(0.5))).toVar(), end = ivec2(size).sub(1), z = float(0).toVar();
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) z.assign(max(z, farT.load(clamp(at.add(ivec2(x, y)), ivec2(0), end)).r));
      return c.w.greaterThan(0.01).and(q.x.greaterThan(0)).and(q.y.greaterThan(0)).and(q.x.lessThan(1)).and(q.y.lessThan(1)).and(c.w.sub(apart).greaterThan(z));
    };
    const sift = Fn(() => {
      const k = base.add(instanceIndex.mul(2)).toVar(), a = U.fwd.mul(vec4(posT.load(xy(k)).xyz, 1)).toVar(), b = U.fwd.mul(vec4(posT.load(xy(k.add(1))).xyz, 1)).toVar(), m = a.add(b).mul(0.5).toVar();
      const c = now.mul(m).toVar(), wide = c.w.mul(1.05).add(length(b.xyz.sub(a.xyz)).add(0.02).mul(3));
      If(instanceIndex.lessThan(pieces).and(c.w.greaterThan(0.005)).and(abs(c.x).lessThan(wide)).and(abs(c.y).lessThan(wide)), () => {
        If(all.greaterThan(0.5).or(hides(a).and(hides(b)).and(hides(m)).not()), () => { list.element(base.div(2).add(atomicAdd(adds.element(me), uint(1)))).assign(instanceIndex); });
      });
    })().computeKernel([64]), sum = Fn(() => {
      const n = atomicLoad(adds.element(me)).toVar();
      const drawn = uint(ceil(float(n).mul(copies))).toVar();
      count.element(me).assign(n); count.element(me.add(SLOTS)).assign(drawn); atomicStore(adds.element(me), uint(0));
      draw.element(1).assign(drawn.add(SHEAF - 1).div(SHEAF));
    })().computeKernel([1]);
    return {base, pieces, copies, args, sift, sum};
  })();
  const seen = storage(listed, 'uint', SIFTED).toReadOnly(), many = storage(found, 'uint', SLOTS * 2).toReadOnly(), P = new THREE.Matrix4(), eye = new THREE.Vector3(), way = new THREE.Vector3(), eye1 = new THREE.Vector3(), way1 = new THREE.Vector3();
  let fresh = 0, on = [], sized = '';
  return {
    seen, many, slot: uniform(-1, 'int').onObjectUpdate(({object}) => object?.geometry.indirect ? object.geometry.sieved : -1),
    forget() { fresh = 0; },
    run(hairs, camera, copiesOf, rest) {
      on = []; apart.value = rest ? 0.014 : 0.007;
      camera.updateMatrixWorld(); now.value.multiplyMatrices(P.copy(camera.projectionMatrix), camera.matrixWorldInverse);
      camera.getWorldPosition(eye); camera.getWorldDirection(way);
      all.value = fresh && eye.distanceTo(eye1) < 0.35 && way.dot(way1) > 0.985 ? 0 : 1;
      const sifts = [], sums = [];
      for (const o of hairs) {
        const g = o.geometry, at = o.userData.vvAt;
        if (!o.visible || !g.pieces || !(at >= 0) || at / 2 + g.pieces > SIFTED || on.length >= SLOTS) continue;
        const s = slot(on.length); s.base.value = at; s.pieces.value = g.pieces; s.copies.value = copiesOf(g);
        s.sift.dispatchSize = [Math.ceil(g.pieces / 64), 1, 1]; s.sum.dispatchSize = [1, 1, 1]; sifts.push(s.sift); sums.push(s.sum); g.sieved = on.length; g.setIndirect(s.args); on.push(g);
      }
      if (on.length) renderer.compute([...sifts, ...sums]);
    },
    done(depth, camera) {
      for (const g of on) g.setIndirect(null);
      if (!on.length || !depth?.image?.width) { fresh = 0; return; }
      const w = Math.ceil(depth.image.width / CELL), h = Math.ceil(depth.image.height / CELL), e = camera.projectionMatrix.elements;
      if (sized !== w + 'x' + h) { far.setSize(w, h); sized = w + 'x' + h; }
      depthT.value = depth; size.value.set(depth.image.width / CELL, depth.image.height / CELL); lens.value.set(-e[10], -e[14]);
      was.value.copy(now.value); eye1.copy(eye); way1.copy(way);
      const t = renderer.getRenderTarget(), mr = renderer.getMRT(); renderer.setMRT(null); renderer.setRenderTarget(far); quad.render(renderer); renderer.setRenderTarget(t); renderer.setMRT(mr);
      fresh = 1;
    },
    dispose() { far.dispose(); mat.dispose(); for (const s of slots) { s.sift.dispose(); s.sum.dispose(); } }
  };
}

const FACE = 0.6;
const plain = {depthTest: false, depthWrite: false, fog: false};
const size2 = new THREE.Vector2(), vogel = n => Array.from({length: n}, (_, i) => { const r = Math.sqrt((i + 0.5) / n), a = i * 2.39996323; return [r * Math.cos(a), r * Math.sin(a), r]; });
let poreT = null;
function pores(S = 256) {
  if (poreT) return poreT;
  let seed = 23; const rnd = () => ((seed = Math.imul(seed ^ seed >>> 15, 1 | seed) + 0x6D2B79F5 | 0) >>> 0) / 4294967296, H = new Float32Array(S * S), G = 34;
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const x = (i + 0.15 + 0.7 * rnd()) / G * S, y = (j + 0.15 + 0.7 * rnd()) / G * S, r = 2.2 + 2.2 * rnd(), k = 0.5 + rnd(), t = rnd() * 3.14, c = Math.cos(t), s = Math.sin(t);
    for (let v = Math.floor(y - 6); v <= y + 6; v++) for (let u = Math.floor(x - 6); u <= x + 6; u++) { const p = (u - x) * c + (v - y) * s, q = ((v - y) * c - (u - x) * s) * 1.6, d = Math.hypot(p, q) / r; if (d < 1) H[(v + S) % S * S + (u + S) % S] -= k * (1 - d * d) ** 2; }
  }
  const px = new Uint8Array(S * S * 4), c = v => Math.max(0, Math.min(255, Math.round(v * 127.5 + 127.5)));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, dx = H[y * S + (x + 1) % S] - H[y * S + (x + S - 1) % S], dy = H[(y + 1) % S * S + x] - H[(y + S - 1) % S * S + x]; px.set([c(-dx * 0.7), c(-dy * 0.7), c(H[i] * 0.6 + 0.3), 255], i * 4); }
  poreT = new THREE.DataTexture(px, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  return Object.assign(poreT, {wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true});
}

let threadT = null;
function threads(S = 128, G = 16) {
  if (threadT) return threadT;
  const H = (x, y) => { const u = x / S * G, v = y / S * G, i = Math.floor(u), j = Math.floor(v), over = ((i + j) % 4 + 4) % 4 < 2, a = over ? u - i : v - j, b = over ? v - j : u - i; return Math.sin(Math.PI * a) ** 0.7 * (0.65 + 0.35 * Math.sin(Math.PI * b)); }, px = new Uint8Array(S * S * 4), c = v => Math.max(0, Math.min(255, Math.round(v * 127.5 + 127.5)));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) px.set([c((H(x - 1, y) - H(x + 1, y)) * 0.9), c((H(x, y - 1) - H(x, y + 1)) * 0.9), c(H(x, y) * 1.2 - 0.75), 255], (y * S + x) * 4);
  threadT = new THREE.DataTexture(px, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  return Object.assign(threadT, {wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true});
}

const scans = new Map();
function scanOf(name, here) {
  if (scans.has(name)) return scans.get(name);
  const N = 1024, t = Object.assign(new THREE.DataTexture(new Uint8Array(N * N * 4).fill(128), N, N, THREE.RGBAFormat, THREE.UnsignedByteType), {wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true});
  scans.set(name, t);
  (async () => {
    const b = await createImageBitmap(await (await fetch(new URL(`./cloth/${name}.webp`, import.meta.url))).blob(), {premultiplyAlpha: 'none', colorSpaceConversion: 'none'}), c = Object.assign(document.createElement('canvas'), {width: N, height: N * 2}), g = c.getContext('2d', {willReadFrequently: true});
    g.drawImage(b, 0, 0, N, N * 2); b.close();
    const light = g.getImageData(0, 0, N, N).data, high = g.getImageData(0, N, N, N).data, out = new Uint8Array(N * N * 4), k = FABRICS[name].deep / 510; c.width = c.height = 0;
    const R = 4, soft = [new Float32Array(N * N), new Float32Array(N * N)];
    for (let i = 0; i < N * N; i++) soft[0][i] = light[i * 4];
    for (let turn = 0; turn < 4; turn++) {
      await new Promise(r => setTimeout(r, 0));
      const from = soft[turn & 1], to = soft[~turn & 1];
      for (let a = 0; a < N; a++) { let sum = 0; for (let b = -R; b <= R; b++) sum += from[a * N + (b + N) % N]; for (let b = 0; b < N; b++) { to[b * N + a] = sum / (2 * R + 1); sum += from[a * N + (b + R + 1) % N] - from[a * N + (b - R + N) % N]; } }
    }
    for (let y = 0; y < N; y++) {
      if (y % 96 === 95) await new Promise(r => setTimeout(r, 0));
      const up = (y + N - 1) % N * N, down = (y + 1) % N * N, at = y * N;
      for (let x = 0; x < N; x++) { const u = (high[(at + (x + N - 1) % N) * 4] - high[(at + (x + 1) % N) * 4]) * k, v = (high[(up + x) * 4] - high[(down + x) * 4]) * k, l = 127.5 / Math.sqrt(u * u + v * v + 1), i = (at + x) * 4; out[i] = u * l + 128; out[i + 1] = v * l + 128; out[i + 2] = Math.max(0, Math.min(255, light[i] - soft[0][at + x] * 0.9 + 114.8)); out[i + 3] = 255; }
    }
    t.image.data = out; t.needsUpdate = true; here();
  })().catch(() => {});
  return t;
}
const noise = Fn(([p]) => {
  const i = floor(p).toVar(), f0 = fract(p).toVar(), f = f0.mul(f0).mul(f0.mul(-2).add(3)).toVar(), a = vec4(0, 1, 0, 1).add(dot(i, vec3(1, 57, 113))), h = a.add(vec4(0, 0, 57, 57)).toVar();
  const u = fract(sin(h).mul(43758.5453)).toVar(), v = fract(sin(h.add(113)).mul(43758.5453)).toVar(), x = mix(mix(u.xz, u.yw, f.x), mix(v.xz, v.yw, f.x), f.z).toVar();
  return mix(x.x, x.y, f.y);
}).setLayout({name: 'vvCloud', type: 'float', inputs: [{name: 'p', type: 'vec3'}]});
const PALE = new Set(['canvas', 'leather', 'suede', 'cord', 'denim', 'denimdark', 'acid']);

export function whoLight(made, renderer, look = {}) {
  const {U, light} = made; U.fwd ||= uniform(made.group.matrixWorld);
  const K = light.key, num = v => uniform(new THREE.Vector3(...v)), two = q => (q.lamps || []).slice(0, 2), sun = K && num(K.sun), own = two(look).map(l => ({p: num(l.p), c: num(l.c)})), S = {todo: 0, done: 0, some: false};
  const W = {
    M: uniform(new THREE.Matrix4()), L: uniform(new THREE.Vector4()), C: uniform(new THREE.Vector3()), D: uniform(new THREE.Vector4()), soft: uniform(0.35), mid: uniform(new THREE.Vector4()), tap: uniform(new THREE.Vector2()),
    ch: uniform(new THREE.Vector2()), round: uniform(0), H: uniform(1, 'int'), on: uniform(0), keyM: uniform(new THREE.Matrix4()), keyD: uniform(0), keyTap: uniform(new THREE.Vector2()),
    key: uniform(look.key ?? 1), wide: uniform(look.soft ?? 0.3), amb: uniform(look.round ?? 1), shine: uniform(0.6), hair: uniform(0.2), many: uniform(3, 'int'), px: uniform(0.001).onRenderUpdate(({camera, renderer}) => 2 / camera.projectionMatrix.elements[5] / Math.max(1, renderer.getDrawingBufferSize(size2).y)), rim: uniform(1), hip: uniform(0.96), pore: uniform(1.5), root: uniform(new THREE.Vector3()), under: uniform(new THREE.Vector3()), thread: uniform(1), white: uniform(0.5), sss: uniform(1), pale: uniform(0), tone: uniform(1), metal: uniform(1), behind: uniform(1)};
  const vec = a => vec3(...a), rt = (w, h, format, depthBuffer) => new THREE.RenderTarget(w, h, {type: THREE.HalfFloatType, format, depthBuffer, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter});
  const depth = rt(WIDE, WIDE, THREE.RedFormat, true), [keyRT, keyBy] = K ? [false, true].map(d => rt(KEY, KEY, THREE.RedFormat, d)) : [], sums = [0, 1].map(() => rt(ROW, 2, THREE.RGBAFormat, false));
  const nothing = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType); nothing.needsUpdate = true;
  const posT = texture(nothing), norT = texture(nothing), flowT = texture(nothing), tieT = texture(nothing), dyeT = texture(nothing), sumT = texture(sums[0].texture), depthT = texture(depth.texture), keyT = K ? texture(keyRT.texture) : null;
  const uvOf = q => vec2(q.x.div(q.w).mul(0.5).add(0.5), float(0.5).sub(q.y.div(q.w).mul(0.5)));

  function points(light) {
    const lamps = [], disc = (l, n, more) => { for (const [x, y] of vogel(n)) { const z = new THREE.Vector3(...l.p).sub(new THREE.Vector3(...made.room.spot)).normalize(), u = new THREE.Vector3(0, 1, 0).cross(z).normalize(), w = z.clone().cross(u), p = new THREE.Vector3(...l.p).addScaledVector(u, x * (l.r || 0.2)).addScaledVector(w, y * (l.r || 0.2)); lamps.push({p: p.toArray(), ...more}); } };
    two(look).forEach((l, i) => disc(l, 6, {ch: i ? [0, 1 / 6] : [1 / 6, 0]}));
    if (look.fill) disc(look.fill, 12, {c: look.fill.c.map(v => v / 12)});
    let direct = (light.lamps || []).filter(l => !l.dir);
    while (direct.length > 90) {
      const next = [];
      for (let i = 0; i < direct.length; i++) { const l = direct[i], o = direct[i + 1]; if (o && o.n?.join() === l.n?.join() && o.cos === l.cos && Math.hypot(...o.p.map((v, j) => v - l.p[j])) < 0.6) { next.push({...l, p: l.p.map((v, j) => (v + o.p[j]) / 2), c: l.c.map((v, j) => v + o.c[j])}); i++; } else next.push(l); }
      if (next.length > direct.length * 0.95) break;
      direct = next;
    }
    const tone = look.tone ?? 1, calm = c => { const y = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722; return c.map(v => y + (v - y) * tone); };
    lamps.push(...(tone < 1 ? direct.map(l => ({...l, c: calm(l.c)})) : direct));
    for (let i = 0; i < DOME; i++) { const y = 1 - 2 * (i + 0.5) / DOME, r = Math.sqrt(1 - y * y), a = i * 2.39996323; lamps.push({p: [r * Math.cos(a), y, r * Math.sin(a)], dir: 1, round: 1}); }
    return lamps;
  }
  let lamps = points(light);

  const far = p => mix(length(p.sub(W.L.xyz)).sub(W.mid.w), dot(p.sub(W.mid.xyz), W.L.xyz).negate(), W.L.w);
  const cast = Object.assign(new THREE.NodeMaterial(), {side: THREE.DoubleSide, fog: false, name: 'who cast', vertexNode: W.M.mul(vec4(positionGeometry, 1)), fragmentNode: vec4(far(positionGeometry), 0, 0, 1)});
  const body = new THREE.Mesh(new THREE.BufferGeometry(), cast), world = new THREE.Scene(), cam = new THREE.PerspectiveCamera(); body.frustumCulled = false; world.add(body);

  const add = new THREE.NodeMaterial();
  Object.assign(add, plain, {transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, name: 'who light'});
  const all = made.pmrem(W.L.xyz, float(0.35), 'round').rgb, roundT = mix(vec3(lum(all)), all, W.tone);
  add.fragmentNode = Fn(() => {
    const px = ivec2(screenCoordinate.xy).toVar(), low = step(float(W.H), float(px.y)).toVar(), at = ivec2(px.x, px.y.sub(int(low).mul(W.H))).toVar();
    const p4 = posT.load(at).toVar(), n4 = norT.load(at).toVar(), P = p4.xyz, N = n4.xyz, hair = step(0.5, p4.w).mul(step(p4.w, 1.5)).toVar(), skin = step(1.5, p4.w).mul(step(p4.w, 2.5)), open = step(2.5, p4.w).toVar();
    const v = W.L.xyz.sub(P).toVar(), d2 = mix(dot(v, v), float(1), W.L.w), l = normalize(mix(v, W.L.xyz, W.L.w)).toVar(), nl = dot(N, l).toVar();
    const cone = smoothstep(W.D.w, mix(W.D.w, 1, W.soft).add(1e-4), dot(l, W.D.xyz).negate()), face = mix(max(dot(l, W.D.xyz).negate(), 0), cone, step(-1.5, W.D.w));
    const c = mix(W.C.mul(face).div(d2), roundT.mul(4 / DOME), W.round).toVar();
    const O = P.add(N.mul(n4.w)).toVar(), q = uvOf(W.M.mul(vec4(O, 1))).toVar(), t = far(O).toVar(), seen = float(0).toVar(), thin = float(0).toVar(), front = float(0).toVar();
    for (const [x, y] of vogel(6)) { const z = depthT.sample(q.add(W.tap.mul(vec2(x, y)))).level(0).r.toVar(); seen.addAssign(saturate(z.sub(t).add(0.007).div(0.005))); thin.addAssign(exp(max(t.sub(z).sub(0.005), 0).mul(-52))); front.addAssign(min(z, t)); }
    const vis = mix(mix(seen, thin, hair).div(6), 1, open).toVar(), along = dot(flowT.load(at).xyz, l).mul(hair);
    const takes = mix(max(nl, 0), sqrt(saturate(float(1).sub(along.mul(along)))).mul(saturate(nl.mul(0.5).add(0.5)).mul(0.6).add(0.4)), hair);
    const deep = max(t.add(n4.w).sub(front.div(6)), 0).toVar(), glow = exp(deep.mul(vec3(-170, -560, -900))).mul(saturate(float(0.25).sub(nl))).mul(0.5).mul(skin);
    return mix(vec4(c.mul(takes.mul(vis).add(glow)), vis.mul(W.ch.x)), vec4(l.mul(lum(c)).mul(vis).mul(step(0, nl)), vis.mul(W.ch.y)), low);
  })();
  const addQ = new THREE.QuadMesh(add);

  const keyMat = K && Object.assign(new THREE.NodeMaterial(), {side: THREE.DoubleSide, fog: false, name: 'who key'}), keyWorld = new THREE.Scene();
  if (K) { const p = U.inv.mul(modelWorldMatrix.mul(vec4(positionGeometry, 1))); keyMat.vertexNode = W.keyM.mul(p); keyMat.fragmentNode = vec4(length(varying(p.xyz).sub(vec(K.p))).sub(W.keyD), 0, 0, 1); }

  const aim = (l, box, M, tap, near = 0.01) => {
    const c = box.getCenter(new THREE.Vector3()), p = new THREE.Vector3(...l.p), z = l.dir ? p.clone() : p.clone().sub(c), D = l.dir ? 0 : z.length(); z.normalize();
    const x = new THREE.Vector3(Math.abs(z.y) > 0.95 ? 1 : 0, Math.abs(z.y) > 0.95 ? 0 : 1, 0).cross(z).normalize(), y = z.clone().cross(x), from = l.dir ? c.clone().addScaledVector(z, 3) : p, q = new THREE.Vector3(), e = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9];
    for (let i = 0; i < 8; i++) { q.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(from); const d = -q.dot(z), w = l.dir ? 1 : Math.max(d, 0.15), a = q.dot(x) / w, b = q.dot(y) / w; e[0] = Math.min(e[0], a); e[1] = Math.max(e[1], a); e[2] = Math.min(e[2], b); e[3] = Math.max(e[3], b); e[4] = Math.min(e[4], d); e[5] = Math.max(e[5], d); }
    const pad = 0.03 / (l.dir ? 1 : D), n = Math.max(0.1, e[4] - 0.1), f = e[5] + 0.1, k = l.dir ? 1 : n, v = new THREE.Matrix4().makeBasis(x, y, z).setPosition(from).invert(), L = (e[0] - pad) * k, R = (e[1] + pad) * k, B = (e[2] - pad) * k, T = (e[3] + pad) * k;
    if (l.dir) M.makeOrthographic(L, R, T, B, n, f, renderer.coordinateSystem); else M.makePerspective(L, R, T, B, n, f, renderer.coordinateSystem);
    M.multiply(v); tap.set(near / ((e[1] - e[0] + 2 * pad) * (D || 1)), near / ((e[3] - e[2] + 2 * pad) * (D || 1)));
    return {c, D};
  };
  const FAR = new THREE.Color(900, 900, 900), NIL = new THREE.Color(0, 0, 0);
  const draw = fn => {
    const t = renderer.getRenderTarget(), mr = renderer.getMRT(), ac = renderer.autoClear, tm = renderer.toneMapping, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
    renderer.setMRT(null); renderer.toneMapping = THREE.NoToneMapping;
    try { fn(); } finally { renderer.setRenderTarget(t); renderer.setMRT(mr); renderer.autoClear = ac; renderer.toneMapping = tm; renderer.setClearColor(cc, ca); }
  };
  let got = null, turn = 0;
  S.take = q => {
    for (const t of [posT, norT, flowT, tieT, dyeT]) if (t.value !== nothing) { t.value.dispose(); t.value = nothing; }
    got = q; S.some = q.points > 0; S.todo = S.some ? lamps.length : 0; S.done = 0; body.geometry = q.geo;
    Z?.forget();
    if (!S.some) return;
    const data = (a, type = THREE.FloatType) => Object.assign(new THREE.DataTexture(a, ROW, q.H, THREE.RGBAFormat, type), {needsUpdate: true});
    posT.value = data(q.pos); norT.value = data(q.nor); flowT.value = data(q.flow); if (q.tie) { tieT.value = data(q.tie); dyeT.value = data(q.dye, THREE.UnsignedByteType); }
    if (W.H.value !== q.H) W.on.value = 0;
    { const f = Math.min(1, 0.26 / Math.max(q.light, 0.01)); W.key.value = (look.key ?? 1) * Math.min(FACE, f ** 0.65); W.amb.value = (look.round ?? 1) * f ** -0.2; W.rim.value = f ** 0.4; W.tone.value = look.tone ?? 1; W.pale.value = look.pale ?? 0; W.metal.value = look.metal ?? 1; W.behind.value = look.behind ?? 1; W.root.value.set(...q.root.hue); W.under.value.set(q.root.crop, q.root.grey, q.root.own || 0); W.hip.value = q.box.max.y * 0.515; }
    W.H.value = q.H; for (const t of sums) t.setSize(ROW, q.H * 2);
    if (K) {
      keyWorld.clear();
      const g = new THREE.BufferGeometry(); g.setAttribute('position', q.geo.attributes.position); g.setIndex(q.geo.index); g.setDrawRange(0, q.solid);
      for (const [geo, mat] of [[g, made.group.matrixWorld], ...q.hair.map(o => [shape(o), o.matrixWorld])]) { const o = new THREE.Mesh(geo, keyMat); o.frustumCulled = false; o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false; o.matrix.copy(mat); o.matrixWorld.copy(mat); keyWorld.add(o); }
    }
  };
  S.relight = (to, q = {}) => {
    look = q; lamps = points(to); W.wide.value = look.soft ?? 0.3;
    if (K) sun.value.set(...to.key.sun);
    two(look).forEach((l, i) => { own[i]?.p.value.set(...l.p); own[i]?.c.value.set(...l.c); });
  };
  const spare = () => {
    depth.dispose(); sums[turn ^ 1].dispose();
    if (norT.value !== nothing) { norT.value.dispose(); norT.value.needsUpdate = true; }
  };
  S.step = (n, ask) => {
    if (S.done >= S.todo) return false;
    const sum = sums[turn ^ 1];
    draw(() => {
      renderer.autoClear = true;
      if (!S.done) {
        if (K) { const {D} = aim(K, got.box, W.keyM.value, W.keyTap.value, 1); W.keyD.value = D; renderer.setClearColor(FAR, 1); renderer.setRenderTarget(keyBy); renderer.render(keyWorld, cam); renderer.initRenderTarget(keyRT); renderer.copyTextureToTexture(keyBy.texture, keyRT.texture); keyBy.dispose(); }
        renderer.setClearColor(NIL, 0); renderer.setRenderTarget(sum); renderer.clear();
      }
      for (let i = 0; i < (ask ? 1 : n) && S.done < S.todo; i++, S.done++) {
        const l = lamps[S.done], {c, D} = aim(l, got.box, W.M.value, W.tap.value, l.round ? 0.013 : 0.005);
        W.L.value.set(...l.p, l.dir ? 1 : 0); W.mid.value.set(c.x, c.y, c.z, D); W.C.value.set(...(l.c || [0, 0, 0])); W.D.value.set(...(l.n || [0, 0, 0]), l.n ? l.cos ?? -2 : -1); W.soft.value = l.soft ?? 0.35; W.ch.value.set(...(l.ch || [0, 0])); W.round.value = l.round || 0;
        renderer.autoClear = true; renderer.setClearColor(FAR, 1); renderer.setRenderTarget(depth); renderer.render(world, cam);
        renderer.autoClear = false; renderer.setRenderTarget(sum); addQ.render(renderer);
      }
    });
    if (ask) { S.done = 0; return true; }
    if (S.done >= S.todo) { turn ^= 1; sumT.value = sum.texture; W.on.value = 1; spare(); return false; }
    return true;
  };

  const room = v => U.inv.mul(vec4(v, 0)).xyz, eye = U.inv.mul(vec4(cameraPosition, 1)).xyz;
  const bare = n => { const s = step(0, n.negate()), q = n.mul(n), at = i => sumT.load(ivec2(i, 0)).rgb; return at(int(s.x)).mul(q.x).add(at(int(s.y).add(2)).mul(q.y)).add(at(int(s.z).add(4)).mul(q.z)); };
  const keyAt = P => { const v = vec(K.p).sub(P).toVar(), d2 = dot(v, v).toVar(); return {l: v.mul(inverseSqrt(d2)).toVar(), c: sun.mul(K.far * K.far).div(d2).mul(W.key).toVar()}; };
  const keySeen = (P, N, nl, skin, fine) => {
    const O = P.add(N.mul(fine ? 0.0004 : mix(float(0.007), float(0.002), saturate(nl)))).toVar(), slack = fine ? 0.0016 : 0.0052, q = uvOf(W.keyM.mul(vec4(O, 1))).toVar(), t = length(O.sub(vec(K.p))).sub(W.keyD).toVar(), sum = float(0).toVar(), n = float(1e-4).toVar();
    for (const [x, y] of vogel(9)) { const z = keyT.sample(q.add(W.keyTap.mul(vec2(x, y)).mul(0.028))).level(0).r.toVar(), h = step(z, t.sub(slack + 0.0008)); sum.addAssign(z.mul(h)); n.addAssign(h); }
    const out = vec3(1).toVar(), all = [0, 0, 0], taps = vogel(skin ? 44 : 32).map(([x, y, w]) => { const k = skin ? [1, Math.exp(-((w / 0.95) ** 2)), Math.exp(-((w / 0.75) ** 2))] : [1, 1, 1]; k.forEach((v, i) => { all[i] += v; }); return [x, y, k]; });
    If(n.greaterThan(0.5), () => {
      const gap = max(t.sub(sum.div(n)), 0), r = min(gap.mul(W.wide).div(K.far).mul(0.5).add(0.0011), 0.05).add(skin ? W.sss.mul(0.0016) : 0).toVar(), hit = vec3(0).toVar();
      for (const [x, y, k] of taps) hit.addAssign(vec3(...k).mul(saturate(keyT.sample(q.add(W.keyTap.mul(vec2(x, y)).mul(r))).level(0).r.sub(t).add(slack).div(slack * 0.62))));
      out.assign(hit.div(vec3(...all)));
    });
    return out;
  };
  const keyThrough = P => {
    const q = uvOf(W.keyM.mul(vec4(P, 1))).toVar(), t = length(P.sub(vec(K.p))).sub(W.keyD).toVar(), out = float(0).toVar();
    for (const [x, y] of vogel(8)) out.addAssign(exp(max(t.sub(keyT.sample(q.add(W.keyTap.mul(vec2(x, y)).mul(0.006))).level(0).r).sub(0.003), 0).mul(-60)));
    return out.div(8);
  };
  const spark = (n, V, l, rough) => { const h = normalize(l.add(V)), nh = saturate(dot(n, h)), nv = max(dot(n, V), 0.02), nl = saturate(dot(n, l)), a = rough.mul(rough), a2 = a.mul(a), k = nh.mul(nh).mul(a2.sub(1)).add(1); return a2.div(k.mul(k)).mul(0.5).div(max(mix(nl.mul(nv).mul(2), nl.add(nv), a), 1e-3)).mul(nl); };
  const schlick = (f0, x) => { const k = saturate(float(1).sub(x)), k2 = k.mul(k); return f0.add(f0.oneMinus().mul(k2.mul(k2).mul(k))); };
  const lens = (f0, rough, nv) => { const r = vec4(-1, -0.0275, -0.572, 0.022).mul(rough).add(vec4(1, 0.0425, 1.04, -0.04)), a = min(r.x.mul(r.x), pow(2, nv.mul(-9.28))).mul(r.x).add(r.y); return f0.mul(a.mul(-1.04).add(r.z)).add(a.mul(1.04).add(r.w)); };

  const HALF = Math.PI / 2;
  const strand = (T, V, l, col, rough, slide, behind) => {
    const sl = dot(T, l), sv = dot(T, V), cl = sqrt(max(sl.mul(sl).oneMinus(), 1e-4)), cv = sqrt(max(sv.mul(sv).oneMinus(), 1e-4)), cd = sqrt(saturate(cl.mul(cv).add(sl.mul(sv)).mul(0.5).add(0.5))).max(0.2).toVar();
    const lp = l.sub(T.mul(sl)), vp = V.sub(T.mul(sv)), phi = dot(lp, vp).mul(inverseSqrt(dot(lp, lp).mul(dot(vp, vp)).add(1e-4))).clamp(-1, 1).toVar(), ch = sqrt(saturate(phi.mul(0.5).add(0.5))).toVar(), s = sl.add(sv).add(slide).toVar();
    const bell = (b, x) => exp(x.mul(x).div(b.mul(b)).mul(-0.5)).div(b.mul(2.5066)), b = rough.mul(rough).max(0.03);
    const f = x => { const k = saturate(x.oneMinus()), k2 = k.mul(k); return k2.mul(k2).mul(k).mul(0.9535).add(0.0465); };
    const R = bell(b.mul(1.414).mul(ch.max(0.25)), s.add(0.07)).mul(ch).mul(0.25).mul(f(sqrt(saturate(dot(V, l).mul(0.5).add(0.5)))));
    const f2 = f(cd.mul(0.5)), TRT = pow(col, vec3(float(0.8).div(cd))).mul(bell(b.mul(2), s.sub(0.14)).mul(f2.oneMinus().mul(f2.oneMinus()).mul(f2)).mul(exp(phi.mul(17).sub(16.78))));
    const TT = pow(col, vec3(float(0.5).div(cd))).mul(bell(b.mul(0.7), s.sub(0.035)).mul(exp(phi.mul(-3.65).sub(3.98))).mul(0.8)).mul(behind);
    return TRT.add(TT).add(R).mul(Math.PI);
  };

  const Z = sieve(renderer, U, posT);
  const coats = new WeakMap(), sheers = new WeakMap(), HD = m => (m.normalMap ? m.normalScale || new THREE.Vector2(1, 1) : null);
  function coat(m, o) {
    if (!m) return m;
    const kind = kindOf(m), hair = kind === 'hair', fine = hair && hairy(o) && sheer(files(o)), had = fine ? sheers : coats;
    if (had.has(m)) return had.get(m);
    const cover = fine ? varyingProperty('float', 'vvCover') : null, skin = kind === 'skin', eyeball = kind === 'eye', q = new THREE.MeshBasicNodeMaterial({fog: false, side: m.side});
    q.name = m.name; q.userData.vvWho = kind;
    for (const k of ['transparent', 'depthWrite', 'depthTest', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'visible']) if (k in m) q[k] = m[k];
    const base = uniform(0, 'int').onObjectUpdate(({object}) => object?.userData.vvAt || 0), vi = int(vertexIndex), pieces = uniform(1, 'int').onObjectUpdate(({object}) => object?.geometry.pieces || 1);
    const nth = int(instanceIndex).mul(SHEAF).add(vi.div(4)), sifted = hair && Z, there = sifted ? int(Z.many.element(uint(max(Z.slot, 0)))) : null, of = sifted ? select(Z.slot.greaterThanEqual(0), max(there, int(1)), pieces) : pieces, child = nth.div(of), one = nth.mod(of);
    const piece = sifted ? select(Z.slot.greaterThanEqual(0), int(Z.seen.element(uint(base.div(2).add(one)))), one) : one, id = hair ? base.add(piece.mul(2)).add(vi.div(2).mod(2)) : base.add(vi), xy = i => ivec2(i.mod(ROW), i.div(ROW));
    const e0 = varying(sumT.load(xy(id))), e1 = varying(sumT.load(xy(id).add(ivec2(0, W.H)))), P0 = varying(U.inv.mul(vec4(positionWorld, 1)).xyz);
    let T0, N1, rnd, dye;
    const even = skin ? varying(flowT.load(xy(id))) : null;
    if (hair) {
      const how = uniform(new THREE.Vector4()).onObjectUpdate(({object}, self) => { const g = object?.geometry, [r, w, k, n] = g?.how || NOBODY; self.value.set(r, w, k, g?.how ? copies(g, W.many.value) : Math.min(n, W.many.value)); return self.value; }), least = uniform(new THREE.Vector4()).onObjectUpdate(({object}, self) => { const g = object?.geometry; self.value.set((g?.how || NOBODY)[4], g?.last || 0, g && !g.short && g.slot === 'hair' ? 1 : 0, g?.fuzz ? 1 : 0); return self.value; });
      const tie = tieT.load(xy(id)), seed = tie.y.mul(911.7).add(float(child).mul(37.13)), h = fract(sin(vec4(seed, seed.mul(1.71).add(2.1), seed.mul(2.37).add(4.7), seed.mul(3.13).add(9.2))).mul(43758.5453)), flow = flowT.load(xy(id)).xyz, nor = norT.load(xy(id)).xyz;
      const off = h.xyz.mul(2).sub(1).mul(max(step(0.5, float(child)), least.w)), wild = step(0.965, h.w).mul(tie.x).mul(2.2);
      q.positionNode = Fn(() => {
        const t = tie.x.toVar(), P = posT.load(xy(id)).xyz.toVar();
        const near = smoothstep(0.14, 0, t).mul(least.z);
        P.addAssign(off.mul(how.x).mul(wild.add(near.mul(-0.45).add(0.75)).add(t.mul(0.5))).add(vec3(sin(t.mul(17).add(h.x.mul(40))), 0, cos(t.mul(21).add(h.y.mul(40)))).mul(how.x.mul(0.3)).mul(t)));
        const V = eye.sub(P).toVar(), end = mix(0.68, 0.98, h.z), w = tie.z.mul(how.y).mul(mix(1.7, 1, saturate(how.w.sub(1).mul(0.5)))).mul(smoothstep(end, end.sub(0.4), t)).mul(near.mul(-0.5).add(1)).toVar();
        if (fine) cover.assign(saturate(w.div(max(length(V).mul(W.px).mul(least.x), 1e-6))));
        w.assign(max(w, length(V).mul(W.px).mul(least.x)).mul(step(1e-7, w)).mul(step(float(nth), (sifted ? select(Z.slot.greaterThanEqual(0), float(Z.many.element(uint(max(Z.slot, 0)).add(SLOTS))), least.y) : least.y).sub(0.5))));
        P.addAssign(normalize(cross(flow, V)).mul(float(vi.mod(2)).sub(0.5)).mul(w));
        const p = modelWorldMatrixInverse.mul(U.fwd.mul(vec4(P, 1))).xyz.toVar();
        positionPrevious.assign(p); return p;
      })();
      T0 = varying(flow); N1 = varying(nor.add(off.mul(0.35))); rnd = varying(vec3(h.x.sub(0.5), dot(off, nor), how.z)); dye = varying(dyeT.load(xy(id)).rgb);
    }
    const C = uniform(m.color), hd = HD(m), green = uniform(1).onObjectUpdate(({object}) => object?.userData.vvGreen ?? 1), per = uniform(1).onObjectUpdate(({object}) => object?.userData.vvPore || 0), weave = uniform(1).onObjectUpdate(({object}) => object?.userData.vvWeave || 1);
    const at = t => { const q = uv(t.channel || 0); if (!t.repeat || (t.repeat.x === 1 && t.repeat.y === 1 && !t.offset.x && !t.offset.y && !t.rotation)) return q; t.updateMatrix(); return uniform(t.matrix).mul(vec3(q, 1)).xy; }, pick = t => texture(t, at(t));
    q.colorNode = Fn(() => {
      const P = P0.toVar(), V = normalize(eye.sub(P)).toVar(), N = (hair ? normalize(N1) : normalize(room(normalWorldGeometry)).mul(m.side === THREE.DoubleSide ? faceDirection : 1)).toVar();
      const c4 = m.map ? pick(m.map).toVar() : vec4(1), col = (hair ? dye.mul(dye).mul(rnd.x.mul(0.5).add(1)) : c4.rgb.mul(C)).toVar(); let alpha = c4.a;
      if (skin) {
        const a = even.a, own = col.mul(even.rgb).toVar(); own.assign(mix(own, vec3(1.1, 0.98, 0.86).mul(lum(own)), min(1, a.mul(2.2)).mul(0.75).mul(W.under.y)));
        const dim = min(1, lum(own).mul(0.6).div(max(lum(W.root), 1e-3))); col.assign(mix(own, W.root.mul(mix(dim, 1, W.under.x)), mix(a.mul(mix(0.86, 0.97, W.under.x)), a.mul(smoothstep(0, 0.3, a)), W.under.z)));
      }
      const body = P.sub(vec3(made.room.spot[0], W.hip, made.room.spot[2])).toVar();
      if (skin && m.userData.ink) {
        const {on, tex, A, B, S: cut} = m.userData.ink, q = (m.map ? (m.map.updateMatrix(), uniform(m.map.matrix).mul(vec3(uv(0), 1)).xy) : uv(0)).toVar(), four = v => vec4(...v);
        const of = f => (on === 'b4d9d470' ? mix(mix(f(0), f(1), step(body.x, 0)), f(2), step(0.409, q.y)) : on === 'e0622b84' ? mix(f(0), f(1), step(0.5, q.x)) : f(0)).toVar();
        const a = of(i => four(A[i])), b = of(i => four(B[i])), s = of(i => float(cut[i])), k = a.zw.mul(b.zw), r = vec2(mix(q.x, fract(q.x.add(s)), step(1e-6, s)), q.y).sub(a.xy).mul(a.zw).toVar(), all = step(0, r).mul(step(r, vec2(1)));
        const c = texture(tex, b.xy.add(saturate(r).mul(b.zw))).grad(dFdx(q).mul(k), dFdy(q).mul(k)).mul(all.x.mul(all.y)).toVar();
        col.assign(mix(col, pow(min(c.rgb.div(max(c.a, 0.004)), 1), vec3(2.2)).mul(mix(vec3(1), col.div(max(max(col.r, col.g), max(col.b, 0.001))), 0.5)), c.a));
      }
      if (m.vertexColors && !hair) col.mulAssign(attribute('color', 'vec3'));
      if (m.alphaMap) alpha = alpha.mul(pick(m.alphaMap).g);
      if (m.alphaTest > 0) alpha.lessThan(m.alphaTest).discard();
      const E0 = mix(made.around(N).mul(0.6), max(e0.rgb, 0), W.on).mul(W.amb).toVar(), seen = [e0.a, e1.a].map(v => saturate(v).mul(W.on)), out = vec3(0).toVar();
      const mine = own.map((l, i) => { const v = l.p.sub(P), d2 = dot(v, v); return {l: v.mul(inverseSqrt(d2)).toVar(), c: l.c.div(d2).mul(seen[i]).mul(W.rim).toVar()}; }), key = K ? keyAt(P) : null;
      if (hair) {
        const T = normalize(T0).toVar(), nv = normalize(V.sub(T.mul(dot(V, T)))).toVar(), thru = K ? keyThrough(P).toVar() : null, open = saturate(lum(E0).div(max(lum(bare(N)).mul(W.amb), 1e-3))).toVar();
        const slide = rnd.x.mul(0.16).add(sin(P.y.mul(55).add(P.x.mul(130))).mul(0.012)), rough = float(0.32), soft = col.mul(inverseSqrt(max(lum(col), 1e-4))).toVar(), deep = rnd.y.mul(0.3).add(1).clamp(0.45, 1.4).toVar();
        const one = (l, c, back) => { const wrap = saturate(dot(nv, l).mul(0.5).add(0.5)), kk = sqrt(max(float(1).sub(dot(T, l).mul(dot(T, l))), 0)); return c.mul(strand(T, V, l, col, rough, slide, back).mul(W.hair).mul(rnd.z).add(soft.mul(mix(wrap.mul(wrap), kk, 0.33)).mul(0.07)).add(col.mul(wrap).mul(0.35))); };
        if (K) out.addAssign(one(key.l, key.c.mul(thru), float(0.5)));
        const near = fine ? smoothstep(0, 0.55, dot(N, V)).toVar() : float(1);
        for (const q of mine) out.addAssign(one(q.l, q.c.mul(near).mul(0.5), W.behind));
        out.addAssign(E0.mul(col.mul(0.8).add(soft.mul(0.05))));
        const R = reflect(V.negate(), nv), sky = made.pmrem(R, float(0.42), 'seen').rgb;
        out.addAssign(sky.mul(0.035).mul(open.mul(open)).mul(W.hair).mul(rnd.z).mul(pow(saturate(dot(nv, V)), 0.5)));
        if (fine) out.mulAssign(near.mul(0.45).add(0.55));
        return vec4(out.mul(deep), fine ? cover : 1);
      }
      const n = N.toVar(), p1 = dFdx(P), p2 = dFdy(P), a1 = cross(p2, N), a2 = cross(N, p1), lean = (at, x) => { const u1 = dFdx(at), u2 = dFdy(at), t = a1.mul(u1.x).add(a2.mul(u2.x)), b = a1.mul(u1.y).add(a2.mul(u2.y)), k = inverseSqrt(max(max(dot(t, t), dot(b, b)), 1e-24)); return t.mul(k).mul(x.x).add(b.mul(k).mul(x.y)); };
      if (hd) { const q = at(m.normalMap), x = texture(m.normalMap, q).xy.mul(2).sub(1).mul(vec2(hd.x, green.mul(hd.y))); n.assign(normalize(N.mul(sqrt(max(dot(x, x).oneMinus(), 0.05))).add(lean(q, x)))); }
      const rm = m.roughnessMap ? pick(m.roughnessMap).g : float(1), mm = m.metalnessMap ? pick(m.metalnessMap).b : float(1), rough = rm.mul(m.roughness).max(0.06).toVar(), metal = mm.mul(m.metalness).toVar();
      if (eyeball) col.mulAssign(W.white);
      const E = E0.mul(max(dot(e1.xyz, n.sub(N)).div(max(lum(e0.rgb), 1e-3)).mul(W.on).add(1), 0.1)).toVar(), open = saturate(lum(E0).div(max(lum(bare(N)).mul(W.amb), 1e-3))).toVar();
      const nl = key ? dot(n, key.l).toVar() : null, vis = key ? keySeen(P, N, dot(N, key.l), skin, eyeball).toVar() : null;
      if (skin || eyeball) {
        const ns = n.toVar();
        if (skin) { const q = uv(0).mul(per), g = texture(pores(), q).sub(0.50196), x = g.xy.mul(W.pore).mul(0.7); ns.assign(normalize(n.add(lean(q, x)))); rough.assign(saturate(rough.sub(g.z.mul(0.12).mul(W.pore)))); }
        const nr = normalize(mix(n, N, 0.7)), ng = normalize(mix(n, N, 0.35)), w = vec3(0.16, 0.08, 0.045).mul(W.sss).mul(eyeball ? 0.5 : 1), into = l => saturate(vec3(dot(nr, l), dot(ng, l), dot(n, l)).add(w).div(w.add(1)));
        const nv = saturate(dot(ns, V)).toVar(), R = reflect(V.negate(), ns), f0 = float(eyeball ? 0.03 : 0.028);
        const matte = skin ? min(even.a.mul(3), 1).mul(-0.85).add(1).toVar() : float(1);
        const shine = l => { const h = saturate(dot(normalize(l.add(V)), V)); return (eyeball ? min(spark(N, V, l, float(0.1)), 700) : mix(spark(ns, V, l, rough.mul(0.82).max(0.2)), spark(ns, V, l, min(rough.mul(1.35), 1)), 0.4)).mul(schlick(f0, h)).mul(W.shine).mul(matte); };
        out.assign(E.mul(pow(max(open, 0.05), vec3(-0.08, 0.01, 0.04))).mul(col));
        if (key) out.addAssign(key.c.mul(into(key.l).mul(vis).mul(col).add(shine(key.l).mul(vis.b))));
        for (const q of mine) out.addAssign(q.c.mul(into(q.l).mul(col).add(shine(q.l))));
        const sky = made.pmrem(eyeball ? reflect(V.negate(), N) : R, eyeball ? float(0.12) : rough, 'seen').rgb;
        out.addAssign(sky.mul(lens(f0, eyeball ? float(0.12) : rough, eyeball ? saturate(dot(N, V)) : nv)).mul(open.mul(mix(open, float(1), 0.3))).mul(W.shine).mul(W.amb).mul(matte));
        return vec4(out, 1);
      }
      const F = FABRICS[m.userData.fabric]; let matt = float(1), loose = 0.5;
      if (F) {
        const hard = (m.metalnessMap ? smoothstep(0.35, 0.7, metal) : float(0)).toVar(), dots = texture(scanOf(F.of || m.userData.fabric, () => S.redraw?.()), uv(0).mul(weave)).toVar(), dry = Math.min(1, Math.max(0, (F.rough - 0.6) / 0.25)), wide = max(length(p1), length(p2)).toVar();
        const some = (v, f, by = 0) => noise(v.mul(f).add(by)).sub(0.5).mul(saturate(float(1.4).sub(wide.mul(Math.max(...[].concat(f.isVector3 ? f.toArray() : f)) * 1.4))));
        const steel = col.toVar();
        if (m.map && Math.min(m.color.r, m.color.g, m.color.b) < 0.85) {
          const p = c4.rgb, hi = max(p.r, max(p.g, p.b)), low = min(p.r, min(p.g, p.b)), grey = lum(p).toVar(); steel.assign(mix(vec3(grey), p, 0.35).mul(vec3(0.78, 0.76, 0.72)));
          if (F.wash) col.assign(vec3(C).mul(mix(grey, hi, smoothstep(0.3, 0.55, hi.sub(low).div(max(hi, 1e-3))))));
        }
        col.addAssign(vec3(0.034, 0.0308, 0.0282).mul(dry).mul(exp(lum(col).mul(-18))));
        if (dry) col.mulAssign(some(body, new THREE.Vector3(700, 260, 700)).mul(0.34).add(some(body, 1500, 3).mul(0.3)).add(some(body, 60, 9).mul(0.16)).mul(dry).add(1));
        const top = max(col.r, max(col.g, col.b)).toVar(); col.assign(max(col, vec3(top.mul(F.wash ? 0.16 : 0.05))));
        const N2 = m.normalMap, nq = N2 ? at(N2).toVar() : null, nb = (t, by) => texture(N2, nq.add(t)).bias(by).xy, nz = N2 ? vec2(N2.image?.width || 1024, N2.image?.height || 1024) : null;
        if (F.wash) {
          const a = body, worn = F.wash > 1.5 ? 0.35 : Math.min(F.wash, 1);
          if (F.wash > 1.5) { const vein = some(a, new THREE.Vector3(120, 90, 120)).mul(0.24).add(some(a, 290, 5).mul(0.34)).add(some(a, 700).mul(0.42)).add(0.5); col.assign(mix(pow(col, vec3(0.83)), pow(col, vec3(0.66)), smoothstep(0.26, 0.76, vein)).mul(vec3(1.03, 1, 0.94))); }
          const blue = mix(col, vec3(lum(col)).mul(vec3(0.93, 1, 1.1)), 0.38).mul(0.88).add(0.006).toVar(), cloud = some(a, new THREE.Vector3(9, 5, 9)).mul(0.6).add(some(a, new THREE.Vector3(31, 17, 31), 3).mul(0.4)).add(0.5).toVar(), ax = abs(a.x).toVar(), hump = (v, c, w) => { const x = v.sub(c).div(w); return exp(x.mul(x).negate()); };
          const front = smoothstep(0, 0.075, a.z).toVar(), oval = hump(ax, 0.1, 0.056), y = a.y.add(cloud.sub(0.5).mul(0.05)).toVar(), thigh = hump(y, -0.24, 0.15), knee = hump(y, -0.47, 0.07).mul(0.6), shin = smoothstep(-0.65, -0.5, y).oneMinus().mul(0.28), seat = front.oneMinus().mul(hump(y, -0.08, 0.085)).mul(0.75);
          const fan = atan(a.y.add(0.1), ax.add(0.02)).toVar(), crease = pow(sin(fan.mul(24).add(some(a, 38).add(0.5).mul(3))).mul(0.5).add(0.5), 3).mul(front).mul(smoothstep(0.02, 0.06, ax)).mul(smoothstep(-0.05, 0.15, fan)).mul(smoothstep(0.6, 1, fan).oneMinus()).mul(smoothstep(0.14, 0.24, length(vec2(a.x, a.y.add(0.1)))).oneMinus());
          const slub = some(a, new THREE.Vector3(640, 7, 640)).mul(0.6).add(some(a, new THREE.Vector3(230, 4, 230), 9).mul(0.4)), seam = N2 ? smoothstep(0.1, 0.42, length(nb(vec2(0), 0).sub(nb(vec2(0), 3.5)).mul(2))) : float(0);
          const pale = saturate(oval.mul(max(front.mul(max(thigh, max(knee, shin))), seat)).add(crease.mul(0.42)).mul(cloud.mul(0.7).add(0.55)).add(cloud.sub(0.5).mul(0.3)).add(slub.mul(0.3)).add(seam.mul(0.4)).mul(worn)).toVar();
          col.assign(mix(blue.mul(mix(1, 0.8, pale.oneMinus().mul(worn))), mix(blue, sqrt(blue).mul(vec3(0.74, 0.76, 0.78)), 0.55), pale));
          col.assign(mix(col, vec3(0.42, 0.45, 0.48).mul(top.mul(1.3).add(0.3)), smoothstep(0.5, 0.85, dots.b).mul(pale.mul(0.36).add(0.14)).mul(F.wash > 1.5 ? 0.35 : 1)));
        }
        if (N2) {
          const t = float(1.5).div(nz), d0 = dFdx(nq).mul(nz), d1 = dFdy(nq).mul(nz), l = max(2, log2(max(max(dot(d0, d0), dot(d1, d1)), 1e-6)).mul(0.5)).toVar(), T = exp2(l).mul(1.25).div(nz), turn = vec2(Math.sign(hd.x) || 1, green.mul(Math.sign(hd.y) || 1)), lod = (x, y) => texture(N2, nq.add(vec2(x, y))).level(l).xy;
          const thin = dot(turn, vec2(nb(vec2(t.x, 0), 0).x.sub(nb(vec2(t.x.negate(), 0), 0).x), nb(vec2(0, t.y), 0).y.sub(nb(vec2(0, t.y.negate()), 0).y))), broad = dot(turn, vec2(lod(T.x, 0).x.sub(lod(T.x.negate(), 0).x), lod(0, T.y).y.sub(lod(0, T.y.negate()).y)));
          const up = clamp(thin.mul(1.6).add(broad.mul(0.9)), -1, 1).mul(Math.min(1, Math.max(0, (F.rough - 0.25) / 0.45))).toVar(), pale = saturate(lum(col)).toVar();
          col.assign(mix(col.mul(up.mul(mix(0.72, 0.4, pale)).add(1)), mix(col, col.mul(1.45).add(0.03), up.mul(pale.oneMinus()).mul(PALE.has(m.userData.fabric) ? 1 : 0.28)), step(0, up)));
          col.mulAssign(some(body, 26).mul(0.5).add(some(body, 71).mul(0.3)).add(some(body, 190).mul(0.2)).mul(0.3 * Math.min(1, Math.max(0, (F.rough - 0.45) / 0.45))).mul(pale.mul(-0.6).add(1)).add(1));
        }
        col.mulAssign(mix(1, dots.b.mul(2), F.tone)); col.assign(mix(col, steel, hard));
        n.assign(normalize(n.add(lean(uv(0).mul(weave), dots.xy.sub(0.50196).mul(2).mul(hard.oneMinus()).mul(F.bump).mul(W.thread)))));
        rough.assign(clamp(mix(rough, F.rough, hard.oneMinus().mul(m.roughnessMap ? 0.4 : 0.9)).add(float(0.5).sub(dots.b).mul(0.25 * F.tone).mul(hard.oneMinus())), 0.06, 1));
        matt = mix(float(F.spec), 1, hard).toVar(); loose = F.fuzz;
      } else {
        const woven = smoothstep(0.58, 0.72, rough).mul(metal.oneMinus()).mul(W.thread).toVar();
        if (m.map || m.normalMap || m.roughnessMap) { const q = uv(0).mul(per), g = texture(threads(), q).sub(0.50196); n.assign(normalize(n.add(lean(q, g.xy.mul(woven).mul(0.55))))); col.mulAssign(g.z.mul(woven).mul(0.4).add(1)); }
      }
      col.mulAssign(lum(col).mul(0.32).oneMinus());
      col.divAssign(lum(col).mul(metal.oneMinus()).mul(W.pale).add(1));
      if (key) nl.assign(dot(n, key.l));
      const nv = saturate(dot(n, V)).toVar(), f0 = mix(vec3(0.04), col, metal).toVar(), dull = col.mul(metal.oneMinus()).toVar(), shine = l => { const h = saturate(dot(normalize(l.add(V)), V)); return spark(n, V, l, rough.max(0.14)).mul(f0.add(f0.oneMinus().mul(pow(h.oneMinus(), 5)))).mul(matt); };
      const fuzz = (F ? float(1) : smoothstep(0.55, 0.85, rough)).mul(metal.oneMinus()).mul(pow(nv.oneMinus(), 3)).mul(loose).toVar(), soft = sqrt(max(dull, 1e-5)).mul(fuzz).mul(lum(dull).mul(-0.35).add(0.5));
      out.assign(E.mul(dull.add(soft)));
      if (key) out.addAssign(key.c.mul(vis).mul(saturate(nl).mul(dull).add(shine(key.l)).add(soft.mul(saturate(nl.mul(0.7).add(0.3))))));
      for (const q of mine) { const k = dot(n, q.l); out.addAssign(q.c.mul(saturate(k).mul(dull).add(shine(q.l)).add(soft.mul(saturate(k.mul(0.7).add(0.3)))))); }
      out.addAssign(made.pmrem(reflect(V.negate(), n), rough, 'seen').rgb.mul(lens(f0, rough, nv)).mul(mix(open, float(1), metal.mul(0.4))).mul(mix(W.amb, W.metal, metal)).mul(F ? max(matt, 0.3) : 1));
      if (m.emissive && m.emissive.r + m.emissive.g + m.emissive.b > 0) out.addAssign((m.emissiveMap ? pick(m.emissiveMap).rgb : vec3(1)).mul(uniform(m.emissive)).mul(m.emissiveIntensity));
      return m.transparent ? vec4(out, alpha.mul(m.opacity)) : vec4(out, 1);
    })();
    if (fine) Object.assign(q, {transparent: true, depthWrite: false});
    had.set(m, q);
    return q;
  }
  const poresOn = (g, wide) => {
    const p = g.attributes.position, t = g.attributes.uv, ix = g.index, n = (ix || p).count; if (!t) return 0;
    let a = 0, b = 0; const at = i => (ix ? ix.getX(i) : i), d = (q, i, j, k) => Math.hypot(...[0, 1, 2].slice(0, k).map(x => q.getComponent(i, x) - q.getComponent(j, x)));
    for (let i = 0; i + 2 < n; i += 3 * Math.max(1, Math.floor(n / 3 / 700))) { const x = at(i), y = at(i + 1); a += d(p, x, y, 3); b += d(t, x, y, 2); }
    return b > 0 ? a / b / wide : 0;
  };
  const hairs = new Set(), eye0 = new THREE.Vector3();
  S.dress = root => hairs.clear() || fuzzy(root) || root.traverse(o => {
    if (!o.isMesh || o.userData.vvWas) return;
    const was = o.material, put = [].concat(was).map(m => coat(m, o));
    o.userData.vvPore ??= poresOn(o.geometry, [].concat(was).some(m => kindOf(m) === 'skin') ? 0.024 : 0.0085);
    { const m = [].concat(was)[0], F = FABRICS[m?.userData?.fabric], by = Math.abs(m?.map?.repeat?.x) || 1; if (F) o.userData.vvWeave ??= Math.max(1, Math.round(metresPerUv(files(o)) / by / F.size)) * by; }
    o.userData.vvGreen = files(o).attributes.tangent || files(o).userData.leant ? -1 : 1;
    o.userData.vvWas = was; o.userData.vvWho = 1; o.material = Array.isArray(was) ? put : put[0];
    if (!hairy(o)) wear(o); else { o.userData.vvGeo = o.geometry; o.userData.vvCast = o.castShadow; o.geometry = strands(o.geometry); o.castShadow = false; lie(o.geometry, W.many.value); hairs.add(o); }
  });
  S.many = (n, camera) => {
    W.many.value = n;
    const high = renderer.getDrawingBufferSize(size2).y * camera.projectionMatrix.elements[5] / 2;
    for (const o of hairs) if (o.geometry.pieces) lie(o.geometry, n, high / Math.max(0.1, eye0.copy(o.geometry.boundingSphere.center).applyMatrix4(o.matrixWorld).distanceTo(camera.position) - o.geometry.boundingSphere.radius * 0.6));
  };
  S.sift = camera => Z?.run([...hairs].filter(o => o.userData.vvGeo && o.geometry.pieces), camera, g => g.last / g.pieces, W.many.value > 5);
  S.sifted = (depth, camera) => Z?.done(depth, camera);
  S.forget = () => Z?.forget();
  Object.assign(S, {W, U, sums, keyRT, depth});
  return S;
}
export const undress = root => root.traverse(o => { if (o.userData.vvWas) { o.material = o.userData.vvWas; delete o.userData.vvWas; } if (o.userData.vvGeo) { if (o.geometry.isInstancedBufferGeometry) { o.geometry.dispose(); o.castShadow = o.userData.vvCast; } o.geometry = o.userData.vvGeo; delete o.userData.vvGeo; } delete o.userData.vvWho; delete o.userData.vvCut; });
