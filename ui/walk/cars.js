import * as THREE from 'three';
import {lookOf, filmOf, PICS} from './looks.js';
import {Skins} from './skin.js';
import {Coarse} from './coarse.js';
import {openness, sightOf, seenAt} from './shade.js';

const BIG_L = 7.2, BIG_W = 3;
const LATE = 6000;

function plain(a, size) {
  const n = a.count, k = Math.min(size, a.itemSize), out = new Float32Array(n * size);
  if (!a.isInterleavedBufferAttribute && !a.normalized && a.array instanceof Float32Array && a.itemSize === size) { out.set(a.array.subarray(0, n * size)); return out; }
  for (let i = 0; i < n; i++) for (let c = 0; c < k; c++) out[i * size + c] = a.getComponent(i, c);
  return out;
}
function place(P, N, i, m) {
  const x = P[i], y = P[i + 1], z = P[i + 2];
  P[i] = m[0] * x + m[4] * y + m[8] * z + m[12]; P[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; P[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  if (!N) return;
  const u = N[i], v = N[i + 1], w = N[i + 2], a = m[0] * u + m[4] * v + m[8] * w, b = m[1] * u + m[5] * v + m[9] * w, c = m[2] * u + m[6] * v + m[10] * w, l = Math.hypot(a, b, c) || 1;
  N[i] = a / l; N[i + 1] = b / l; N[i + 2] = c / l;
}
function still(o) {
  const g = o.geometry, at = g.attributes, pos = at.position;
  if (!pos || !pos.count) return null;
  const n = pos.count, P = plain(pos, 3), N = at.normal ? plain(at.normal, 3) : null;
  let flip = false;
  if (o.isSkinnedMesh && o.skeleton && at.skinIndex && at.skinWeight) {
    const S = o.skeleton, pre = new THREE.Matrix4().copy(o.matrixWorld).multiply(o.bindMatrixInverse), one = new THREE.Matrix4();
    const mats = S.bones.map((b, i) => (b ? one.copy(pre).multiply(b.matrixWorld).multiply(S.boneInverses[i]).multiply(o.bindMatrix).elements.slice() : null));
    const J = plain(at.skinIndex, 4), W = plain(at.skinWeight, 4), e = new Float64Array(16), first = mats[J[0]];
    if (at.skinIndex.normalized) return null;
    flip = !!first && new THREE.Matrix4().fromArray(first).determinant() < 0;
    for (let v = 0; v < n; v++) {
      const q = v * 4, sum = W[q] + W[q + 1] + W[q + 2] + W[q + 3];
      let m = sum <= 0 ? mats[J[q]] || mats[0] : W[q] / sum > 0.999 ? mats[J[q]] : null;
      if (!m) {
        e.fill(0);
        for (let k = 0; k < 4; k++) { const w = W[q + k] / (sum || 1), b = w && mats[J[q + k]]; if (b) for (let r = 0; r < 16; r++) e[r] += b[r] * w; }
        m = e;
      }
      place(P, N, v * 3, m);
    }
  } else {
    flip = o.matrixWorld.determinant() < 0;
    const m = o.matrixWorld.elements;
    for (let i = 0; i < P.length; i += 3) place(P, N, i, m);
  }
  if (N) return {P, N, index: g.index, n, flip};
  const t = new THREE.BufferGeometry(); t.setAttribute('position', new THREE.BufferAttribute(P, 3)); if (g.index) t.setIndex(g.index); t.computeVertexNormals();
  const M = t.attributes.normal.array; if (flip) for (let i = 0; i < M.length; i++) M[i] = -M[i];
  return {P, N: M, index: g.index, n, flip};
}

const EVEN = Math.cos(9 * Math.PI / 180), EVEN_WHEEL = Math.cos(28 * Math.PI / 180);
function even({P, N, n, wheel}) {
  let bits = 8; while (1 << bits < n) bits++;
  const heads = new Int32Array(1 << bits).fill(-1), next = new Int32Array(n), mask = (1 << bits) - 1, out = N.slice(), like = wheel ? EVEN_WHEEL : EVEN;
  const spot = v => (Math.imul(Math.round(P[v * 3] * 5000), 73856093) ^ Math.imul(Math.round(P[v * 3 + 1] * 5000), 19349663) ^ Math.imul(Math.round(P[v * 3 + 2] * 5000), 83492791)) & mask;
  for (let v = 0; v < n; v++) { const h = spot(v); next[v] = heads[h]; heads[h] = v; }
  for (let h = 0; h <= mask; h++) for (let v = heads[h]; v >= 0; v = next[v]) {
    const a = v * 3; let x = 0, y = 0, z = 0, k = 0;
    for (let w = heads[h]; w >= 0; w = next[w]) {
      const b = w * 3;
      if (Math.abs(P[a] - P[b]) > 2e-4 || Math.abs(P[a + 1] - P[b + 1]) > 2e-4 || Math.abs(P[a + 2] - P[b + 2]) > 2e-4 || N[a] * N[b] + N[a + 1] * N[b + 1] + N[a + 2] * N[b + 2] < like) continue;
      x += N[b]; y += N[b + 1]; z += N[b + 2]; k++;
    }
    if (k < 2) continue;
    const l = Math.hypot(x, y, z) || 1;
    out[a] = x / l; out[a + 1] = y / l; out[a + 2] = z / l;
  }
  N.set(out);
}

const NEARLY = Math.cos(5 * Math.PI / 180);
function press({N, n, index}) {
  const at = index ? index.array : null, total = at ? at.length : n, pairs = [];
  for (let i = 0; i + 2 < total; i += 3) for (let k = 0; k < 3; k++) {
    const a = (at ? at[i + k] : i + k) * 3, b = (at ? at[i + (k + 1) % 3] : i + (k + 1) % 3) * 3;
    if (N[a] * N[b] + N[a + 1] * N[b + 1] + N[a + 2] * N[b + 2] > NEARLY) pairs.push(a, b);
  }
  for (let turn = 0; turn < 10; turn++) {
    const S = N.slice();
    for (let i = 0; i < pairs.length; i += 2) { const a = pairs[i], b = pairs[i + 1]; S[a] += N[b]; S[a + 1] += N[b + 1]; S[a + 2] += N[b + 2]; S[b] += N[a]; S[b + 1] += N[a + 1]; S[b + 2] += N[a + 2]; }
    for (let v = 0; v < n * 3; v += 3) { const l = Math.hypot(S[v], S[v + 1], S[v + 2]) || 1; N[v] = S[v] / l; N[v + 1] = S[v + 1] / l; N[v + 2] = S[v + 2] / l; }
  }
}

const NARROW = 0.01;
function mend(s) {
  even(s);
  if (s.wheel) { press(s); even(s); }
  const {P, N} = s, at = s.index ? s.index.array : null, n = at ? at.length : s.n, side = s.flip ? -1 : 1, fix = [];
  let sure = 0, turned = 0;
  for (let i = 0; i + 2 < n; i += 3) {
    const a = (at ? at[i] : i) * 3, b = (at ? at[i + 1] : i + 1) * 3, c = (at ? at[i + 2] : i + 2) * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = (uy * vz - uz * vy) * side, y = (uz * vx - ux * vz) * side, z = (ux * vy - uy * vx) * side, l = Math.sqrt(x * x + y * y + z * z), hi = l * 0.85;
    const da = N[a] * x + N[a + 1] * y + N[a + 2] * z, db = N[b] * x + N[b + 1] * y + N[b + 2] * z, dc = N[c] * x + N[c + 1] * y + N[c + 2] * z;
    const lo = l * ((da > l * 0.97) + (db > l * 0.97) + (dc > l * 0.97) === 2 ? 0.6 : 0.35);
    if (da >= lo && db >= lo && dc >= lo) { sure++; continue; }
    if (da < 0 && db < 0 && dc < 0) turned++;
    const good = (da > hi) + (db > hi) + (dc > hi);
    const long = Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (ux - vx) ** 2 + (uy - vy) ** 2 + (uz - vz) ** 2);
    if (good && (!s.wheel || l * l > long * NARROW * NARROW) && good + (da < lo) + (db < lo) + (dc < lo) === 3) fix.push(i, good, da < lo ? 1 : 0, db < lo ? 1 : 0, dc < lo ? 1 : 0);
  }
  const twin = [], put = [], I = at && fix.length ? Uint32Array.from(at) : null;
  for (let k = 0; k < fix.length; k += 5) {
    if (fix[k + 1] < 2 && turned * 20 > sure) continue;
    const of = [0, 1, 2].map(j => (at ? at[fix[k] + j] : fix[k] + j)), m = [0, 0, 0];
    for (let j = 0; j < 3; j++) if (!fix[k + 2 + j]) for (let q = 0; q < 3; q++) m[q] += N[of[j] * 3 + q];
    const l = Math.hypot(...m) || 1;
    for (let j = 0; j < 3; j++) if (fix[k + 2 + j]) {
      if (I) { I[fix[k] + j] = s.n + twin.length; twin.push(of[j]); put.push(m[0] / l, m[1] / l, m[2] / l); }
      else for (let q = 0; q < 3; q++) N[of[j] * 3 + q] = m[q] / l;
    }
  }
  s.had = s.n;
  if (!twin.length) return;
  const longer = (A, more) => { const B = new Float32Array(A.length + more.length); B.set(A); B.set(more, A.length); return B; };
  s.P = longer(P, twin.flatMap(v => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]])); s.N = longer(N, put);
  s.twin = Int32Array.from(twin); s.n += twin.length; s.index = new THREE.BufferAttribute(I, 1);
}

const other = m => /^other$/i.test(m?.name || '') && !m.map && !m.normalMap, near = (a, b, d) => Math.abs(a - b) < d, GREY = 0.12;
function unknown(s) {
  const c = s.o.userData.mmCombo, r = c?.rows;
  if (!r || s.mats.length > 1 || !other(s.mats[0]) || s.mats[0].transparent) return -1;
  for (let q = 0; q < r.length; q += 14) if (r[q + 3] >= 0 || !near(r[q], GREY, 0.004) || !near(r[q + 1], GREY, 0.004) || !near(r[q + 2], GREY, 0.004)) return -1;
  return c.list.every(x => x[1] === c.list[0][1]) ? c.list[0][1] : -1;
}

const TRIM = {kind: 'solid', c: [0.013, 0.013, 0.013], rough: 0.5, metal: 0, coat: 0, coatRough: 0, pics: {}, cut: 0, both: false, see: 0, lamp: 0, flatly: true};
const painted = m => /#paint$|^paint_P/i.test(m?.name || '');
async function panels(shapes, pause) {
  const paint = shapes.filter(s => s.mats.length === 1 && painted(s.mats[0]) && s.o.userData.mmCombo?.rows);
  if (!paint.length) return;
  for (const s of shapes) {
    const m = s.mats[0], n = String(s.o.name || '').toLowerCase(), P = s.P;
    if (!m || s.mats.length > 1 || s.wheel || painted(m) || m.transparent || m.alphaTest || (m.metalness ?? 0) > 0.5 || /glass|light|lamp|window|badge|grille|plate/.test(n)) continue;
    const zone = unknown(s), flap = zone >= 0 && zone < 7 && s.n < 200;
    if (zone > 6 && zone < 255 && s.n < 100 && Math.min(...s.size) < 0.045) { s.trim = true; continue; }
    const loose = !/bodyshell|petrol|fuel|filler|gas_?cap/.test(n), F = s.o.geometry.attributes.mmFin;
    if (!flap && s.n > (loose ? 60 : 600)) continue;
    const cap = loose && /@/.test(n) && !!F && Array.from({length: F.count}, (_, i) => F.getX(i)).every(x => x < 0);
    if (!flap && loose && !cap && /@/.test(n)) continue;
    let area = 0, nx = 0, ny = 0, nz = 0;
    const at = s.index ? s.index.array : null, count = at ? at.length : s.n;
    for (let i = 0; i + 2 < count; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => (at ? at[i + k] : i + k) * 3), u = [0, 1, 2].map(k => P[b + k] - P[a + k]), v = [0, 1, 2].map(k => P[c + k] - P[a + k]);
      const x = u[1] * v[2] - u[2] * v[1], y = u[2] * v[0] - u[0] * v[2], z = u[0] * v[1] - u[1] * v[0];
      area += Math.hypot(x, y, z) / 2; nx += x; ny += y; nz += z;
    }
    const [sx, sy, sz] = s.size, short = Math.min(sy, sz), long = Math.max(sy, sz);
    if (flap ? area > 0.2 : cap ? area > 0.05 : area < 0.01 || area > 0.09 || Math.abs(nx) < 0.6 * Math.hypot(nx, ny, nz) || sx > 0.16 || short < 0.05 || long > 0.47 || long > short * 3) continue;
    await pause();
    const near = [], lo = s.mid.map((x, k) => x - s.size[k] / 2 - 0.05), hi = s.mid.map((x, k) => x + s.size[k] / 2 + 0.05);
    for (const p of paint) for (let i = 0; i < p.P.length; i += 3) if (p.P[i] > lo[0] && p.P[i] < hi[0] && p.P[i + 1] > lo[1] && p.P[i + 1] < hi[1] && p.P[i + 2] > lo[2] && p.P[i + 2] < hi[2]) near.push([p, i]);
    let best = null, least = 0.025 ** 2, on = 0;
    for (let j = 0; j < P.length; j += 3) {
      let d0 = 1e9;
      for (const [p, i] of near) { const d = (p.P[i] - P[j]) ** 2 + (p.P[i + 1] - P[j + 1]) ** 2 + (p.P[i + 2] - P[j + 2]) ** 2; if (d < d0) d0 = d; if (d < least) { least = d; best = p; } }
      if (d0 < 0.0035 ** 2) on++;
    }
    if (!best || !flap && loose && on * 3 < s.n * (cap ? 3 : 2)) continue;
    const pick = new Int32Array(s.n), own = near.filter(x => x[0] === best);
    for (let v = 0; v < s.n; v++) { let d0 = 1e9; for (const [p, i] of own) { const d = (p.P[i] - P[v * 3]) ** 2 + (p.P[i + 1] - P[v * 3 + 1]) ** 2 + (p.P[i + 2] - P[v * 3 + 2]) ** 2; if (d < d0) { d0 = d; pick[v] = i / 3; } } }
    s.like = {s: best, pick};
  }
}

const root255 = x => Math.round(Math.sqrt(Math.min(1, Math.max(0, x))) * 255), to255 = x => Math.round(Math.min(1, Math.max(0, x)) * 255);
function corner(to, at, look, m, row, q) {
  const own = row && !look.flatly, c = look.c, lacquer = own && row[q + 7] >= 0;
  const bare = own && !lacquer && row[q + 3] >= 0 && (row[q + 3] > 0.12 || row[q + 4] > 0.5);
  const coat = look.coat ?? (lacquer ? row[q + 7] : bare ? 0 : m.clearcoat || 0), weave = own && look.metal === null ? row[q + 5] : 0, flakes = own ? row[q + 9] : 0;
  for (let k = 0; k < 3; k++) to[at + k] = root255(own ? row[q + k] * c[k] : c[k]);
  to[at + 3] = to255(look.metal ?? (own && row[q + 4] >= 0 ? row[q + 4] : m.metalness ?? 0));
  to[at + 4] = to255(look.rough ?? (own && row[q + 3] >= 0 ? row[q + 3] : m.roughness ?? 1));
  to[at + 5] = to255(coat);
  to[at + 6] = to255(look.coatRough ?? (lacquer ? row[q + 8] : m.clearcoatRoughness || 0));
  to[at + 7] = Math.min(7, Math.round(weave * 2)) + 8 * Math.min(3, Math.max(0, Math.round(flakes))) + (own && row[q + 6] > 0.5 ? 32 : 0) + 64 * look.lamp;
  if (own && row[q + 11] >= 0 && coat > 0) { for (let k = 0; k < 3; k++) to[at + 8 + k] = root255(row[q + 11 + k]); to[at + 11] = 1 + Math.round(Math.min(1, row[q + 10] / 4) * 254); }
  else to[at + 8] = to[at + 9] = to[at + 10] = to[at + 11] = 0;
  return coat > 0.01;
}

function shadowOf(shapes, w, l) {
  const M = 0.75, W = w + M * 2, L = l + M * 2, nx = Math.max(24, Math.min(72, Math.round(W / 0.05))), nz = Math.max(24, Math.min(176, Math.round(L / 0.05)));
  const lo = new Float32Array(nz).fill(1e9), hi = new Float32Array(nz).fill(-1e9), body = new Float32Array(nx * nz), tyre = new Float32Array(nx * nz);
  const cx = x => (x + W / 2) / W * nx, cz = z => (z + L / 2) / L * nz;
  for (const s of shapes) for (let i = 0; i < s.P.length; i += 3) {
    const y = s.P[i + 1];
    if (y > 1) continue;
    const x = cx(s.P[i]), z = Math.floor(cz(s.P[i + 2]));
    if (z < 0 || z >= nz) continue;
    if (x < lo[z]) lo[z] = x; if (x > hi[z]) hi[z] = x;
    if (y < 0.045 && s.wheel) { const k = Math.floor(x); if (k >= 0 && k < nx) tyre[z * nx + k] = 1; }
  }
  for (let z = 1; z < nz; z++) if (hi[z] < lo[z]) { let q = z + 1; while (q < nz && hi[q] < lo[q]) q++; if (q < nz && q - z < 14 && hi[z - 1] >= lo[z - 1]) { lo[z] = lo[z - 1]; hi[z] = hi[z - 1]; } }
  for (let z = 0; z < nz; z++) for (let x = Math.max(0, Math.floor(lo[z])); x <= Math.min(nx - 1, hi[z]); x++) body[z * nx + x] = 1;
  const blur = (A, r, n) => {
    const T = new Float32Array(A.length);
    while (n--) {
      for (let z = 0; z < nz; z++) { let s = 0; for (let x = -r; x < nx; x++) { if (x + r < nx) s += A[z * nx + x + r]; if (x - r - 1 >= 0) s -= A[z * nx + x - r - 1]; if (x >= 0) T[z * nx + x] = s / (2 * r + 1); } }
      for (let x = 0; x < nx; x++) { let s = 0; for (let z = -r; z < nz; z++) { if (z + r < nz) s += T[(z + r) * nx + x]; if (z - r - 1 >= 0) s -= T[(z - r - 1) * nx + x]; if (z >= 0) A[z * nx + x] = s / (2 * r + 1); } }
    }
    return A;
  };
  const tight = blur(body.slice(), 2, 2);
  blur(body, 5, 3); blur(tyre, 1, 2);
  const px = new Uint8Array(nx * nz * 4);
  for (let i = 0; i < nx * nz; i++) px[i * 4 + 3] = Math.round(255 * (1 - (1 - 0.6 * body[i]) * (1 - 0.62 * tight[i] * tight[i]) * (1 - 0.9 * Math.min(1, tyre[i] * 1.6))));
  const t = new THREE.DataTexture(px, nx, nz);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshBasicMaterial({color: 0xffffff, map: t, transparent: true, depthWrite: false, toneMapped: false, fog: false}));
  m.geometry.rotateX(-Math.PI / 2);
  const uv = m.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  m.position.y = 0.006; m.renderOrder = 1; m.name = 'wg-shadow';
  return m;
}

function patches(shapes, w, l) {
  const at = [0, 1, 2, 3].map(() => [1e9, 1e9, -1e9, -1e9]);
  for (const s of shapes) if (s.wheel) for (let i = 0; i < s.P.length; i += 3) {
    if (s.P[i + 1] > 0.05) continue;
    const x = s.P[i], z = s.P[i + 2], b = at[(w > 1.25 && x > 0 ? 1 : 0) + (z > 0 ? 2 : 0)];
    if (x < b[0]) b[0] = x; if (z < b[1]) b[1] = z; if (x > b[2]) b[2] = x; if (z > b[3]) b[3] = z;
  }
  return at.map(b => (b[0] < b[2] ? new THREE.Vector4((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, (b[2] - b[0]) / 2, (b[3] - b[1]) / 2) : new THREE.Vector4(1e3, 1e3, 0, 0)));
}
function neonOf(lamps, w, l, mix, foot) {
  const seg = [], col = [];
  for (const t of lamps.slice(0, 4)) { seg.push(new THREE.Vector4(t.a.x, t.a.z, t.b.x, t.b.z)); col.push(new THREE.Color('#' + t.col)); }
  while (seg.length < 4) { seg.push(new THREE.Vector4()); col.push(new THREE.Color(0, 0, 0)); }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w + 4, l + 4), new THREE.ShaderMaterial({uniforms: {seg: {value: seg}, col: {value: col}, foot: {value: foot}, wgMix: mix}, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 p; void main() { p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `uniform vec4 seg[ 4 ], foot[ 4 ]; uniform vec3 col[ 4 ]; uniform float wgMix; varying vec2 p;
      void main() { vec3 c = vec3( 0.0 );
        for ( int i = 0; i < 4; i ++ ) { vec2 a = p - seg[ i ].xy, b = seg[ i ].zw - seg[ i ].xy; float d = length( a - b * clamp( dot( a, b ) / max( dot( b, b ), 1e-6 ), 0.0, 1.0 ) ), k = 0.07 / ( 0.07 + d * d ); c += col[ i ] * ( k * k * 1.6 + k * 0.18 ) * smoothstep( 1.7, 0.6, d ); }
        for ( int i = 0; i < 4; i ++ ) { vec2 q = max( abs( p - foot[ i ].xy ) - foot[ i ].zw * 0.5, 0.0 ) / ( foot[ i ].zw * 0.5 + 0.1 ); c *= 1.0 - 0.9 * exp( - 1.6 * dot( q, q ) ); }
        gl_FragColor = vec4( c * ( wgMix < 0.0 ? 1.0 + wgMix : wgMix ), 1.0 ); }`}));
  m.geometry.rotateX(-Math.PI / 2); m.position.y = 0.008; m.renderOrder = 2; m.name = 'wg-neon';
  return m;
}

const GLOW = {vertexShader: `uniform mat3 wide; uniform float size; varying vec2 p, reach;
  void main() {
    mat3 r = mat3( modelViewMatrix ), c = r * wide * transpose( r );
    float m = ( c[ 0 ][ 0 ] + c[ 1 ][ 1 ] ) * 0.5, d = ( c[ 0 ][ 0 ] - c[ 1 ][ 1 ] ) * 0.5, q = length( vec2( d, c[ 0 ][ 1 ] ) ), t = q > 1e-7 ? 0.5 * atan( c[ 0 ][ 1 ], d ) : 0.0;
    reach = max( 1.5 * sqrt( max( vec2( m + q, m - q ), 0.0 ) ) - 0.025, 0.0 );
    p = position.xy * ( size + 2.0 * reach );
    vec4 at = modelViewMatrix[ 3 ]; at.xy += mat2( cos( t ), sin( t ), - sin( t ), cos( t ) ) * p; at.xyz *= 1.0 - min( 0.3, 0.22 / length( at.xyz ) );
    gl_Position = projectionMatrix * at;
  }`,
fragmentShader: `uniform vec3 color; uniform float size; varying vec2 p, reach;
  void main() {
    vec2 o = max( abs( p ) - reach, 0.0 ); float b = size * 0.025, d = dot( o, o ), s = 0.75 * sqrt( b * b + d ), w = max( 1.0 - d * 4.0 / ( size * size ), 0.0 );
    gl_FragColor = vec4( color * ( pow( 1.0 + d / ( b * b ), - 1.45 ) * w * w / ( ( 1.0 + reach.x / s ) * ( 1.0 + reach.y / s ) ) ), 1.0 );
  }`};

function spotsOn(shapes, many = 24) {
  const all = [], out = []; let sum = 0;
  for (const {P, N, index, n} of shapes) {
    const at = index ? index.array : null, total = at ? at.length : n;
    for (let i = 0; i + 2 < total; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => (at ? at[i + k] : i + k) * 3), u = [0, 1, 2].map(k => P[b + k] - P[a + k]), v = [0, 1, 2].map(k => P[c + k] - P[a + k]), f = [0, 1, 2].map(k => N[a + k] + N[b + k] + N[c + k]), l = Math.hypot(...f) || 1;
      sum += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); all.push(sum, ...[0, 1, 2].map(k => (P[a + k] + P[b + k] + P[c + k]) / 3), ...f.map(x => x / l));
    }
  }
  for (let j = 0, q = 0; j < many && sum > 0; j++) { while (q + 7 < all.length && all[q] < (j + 0.5) / many * sum) q += 7; out.push(...all.slice(q + 1, q + 7)); }
  return out;
}
async function sightsOf(shapes, points, lit, grid, pause) {
  const own = new Set(Object.values(lit).flatMap(b => b.of)), hides = (s, m) => !own.has(s) && !m.transparent && !(m.opacity < 0.7) && !(m.alphaTest > 0), out = {};
  for (const [k, p] of Object.entries(points)) {
    let spots = lit[k] ? spotsOn(lit[k].of) : [], box = lit[k];
    if (!spots.length) { box = new THREE.Box3(p.clone().addScalar(-0.03), p.clone().addScalar(0.03)); for (let i = 0; i < 7; i++) spots.push(...p.toArray().map((x, j) => x + (i < 6 && i >> 1 === j ? (i & 1 ? 0.03 : -0.03) : 0)), 0, 0, 0); }
    await pause(); out[k] = await sightOf(shapes, box, spots, grid, hides, pause);
  }
  return out;
}

function slicesOf(shapes, l) {
  const n = 18, at = Array.from({length: n}, () => [1e9, -1e9, -1e9]);
  for (const {P} of shapes) for (let i = 0; i < P.length; i += 3) {
    const b = at[Math.max(0, Math.min(n - 1, Math.floor((P[i + 2] / l + 0.5) * n)))];
    if (P[i] < b[0]) b[0] = P[i]; if (P[i] > b[1]) b[1] = P[i]; if (P[i + 1] > b[2]) b[2] = P[i + 1];
  }
  return at.map((b, i) => {
    const x = at[i - 1] || b, y = at[i + 1] || b;
    return new THREE.Box3(new THREE.Vector3(Math.min(b[0], Math.max(x[0], y[0])), 0, (i / n - 0.5) * l), new THREE.Vector3(Math.max(b[1], Math.min(x[1], y[1])), Math.max(b[2], Math.min(x[2], y[2])), ((i + 1) / n - 0.5) * l));
  }).filter(b => b.min.x < b.max.x);
}
function hitsOf(group, boxes) {
  const inv = group.matrixWorld.clone().invert(), ray = new THREE.Ray(), p = new THREE.Vector3(), q = new THREE.Vector3();
  return r => {
    let d = Infinity;
    ray.copy(r).applyMatrix4(inv);
    for (const b of boxes) if (ray.intersectBox(b, p)) d = Math.min(d, q.copy(p).applyMatrix4(group.matrixWorld).distanceTo(r.origin));
    return d < Infinity ? d : null;
  };
}
const once = a => a.onUpload(function () { this.array = new this.array.constructor(0); });

const keyOf = s => s.url + (s.meshopt ? '#m' : '');
export class Cars {
  constructor({V, P, env = null, light, anisotropy = 4}) {
    this.V = V; this.P = P; this.skins = new Skins({P, env, light, anisotropy});
    this.cars = new Set(); this.turn = Promise.resolve(); this.ahead = new Map(); this.pictures = new Map();
    this.specs = new Map(); this.jobs = {plain: new Map(), fine: new Map()};
    this.coarse = new Coarse(); this.box = new THREE.BoxGeometry(); this.dark = new THREE.MeshBasicMaterial({color: 0x020203, side: THREE.DoubleSide});
    this.ready = Promise.all([V.carMatsLoad(), document.fonts?.load('500 ultra-condensed 40px "Archivo SG"').catch(() => null)]);
    const v = this.v = new V.Showroom(document.createElement('div'), {quality: 'web', backdrop: null, spin: false});
    v.quality = 'web';
    for (const k of ['render', 'draw', 'wake', 'aaKick', 'frame', 'stage', 'tick', 'findSirens', 'bdSchedule', 'bdSync', 'mmFrameHQ']) v[k] = () => {};
    v.spin = false;
    v.openKept = async (src, o) => { const kept = this.ahead.get(keyOf(src)); return kept ? V.copyScene(await kept.file) : v.open(src, o); };
    if (typeof createImageBitmap === 'function') v.loader.register(parser => {
      const own = parser.loadImageSource;
      parser.loadImageSource = (k, loader) => {
        const d = parser.json.images[k];
        if (d.bufferView === undefined || parser.sourceCache[k]) return own.call(parser, k, loader);
        return parser.sourceCache[k] = parser.getDependency('bufferView', d.bufferView).then(b => this.picture(b, d.mimeType)).then(source => { const t = new THREE.Texture(); t.source = source; t.version = 1; return t; });
      };
      return {name: 'wg_pictures'};
    });
  }
  picture(bytes, type) {
    const n = bytes.byteLength, w = new Uint32Array(bytes.slice(0, n - n % 4)), key0 = [n, type];
    let a = 2166136261, b = 5381;
    for (let i = 0; i < w.length; i++) { a = Math.imul(a ^ w[i], 16777619); b = Math.imul(b, 33) + w[i] | 0; }
    const key = [...key0, a, b].join();
    if (!this.pictures.has(key)) this.pictures.set(key, createImageBitmap(new Blob([bytes], {type}), {colorSpaceConversion: 'none', premultiplyAlpha: 'none'}).then(im => new THREE.Source(im)));
    return this.pictures.get(key);
  }
  settle() { for (const p of this.pictures.values()) p.then(s => s.data?.close?.()).catch(() => {}); this.pictures.clear(); this.ahead.clear(); }

  built(spec) {
    if (!this.specs.has(spec)) { const p = Promise.resolve(spec.build()); p.catch(() => {}); this.specs.set(spec, p); }
    return this.specs.get(spec);
  }
  warm(spec, kind, signal) {
    const jobs = this.jobs[kind];
    if (!jobs.has(spec)) {
      const job = {keys: new Set()};
      job.made = this.built(spec).then(m => (kind === 'fine' ? m?.best?.() : m)).then(m => {
        if (!m || !this.v || signal?.aborted) return null;
        const srcs = kind === 'fine' ? [m.body, ...m.pieces.flatMap(x => [x.src, x.skin])] : (m.asm?.files || []).map(x => x.src);
        for (const s of srcs) {
          if (!s) continue;
          const k = keyOf(s);
          if (!this.ahead.has(k)) { const file = this.v.open(s, {signal}); file.catch(() => {}); this.ahead.set(k, {file, users: new Set()}); }
          this.ahead.get(k).users.add(job); job.keys.add(k);
        }
        return m;
      });
      job.made.catch(() => {}); jobs.set(spec, job);
    }
    return jobs.get(spec);
  }
  async here(spec, kind, signal) { const job = this.warm(spec, kind, signal); try { await job.made; await Promise.all([...job.keys].map(k => this.ahead.get(k)?.file)); } catch {  } }

  load(spec, bay, o = {}) {
    const job = this.turn.then(() => this.one(spec, bay, o));
    this.turn = job.catch(() => {});
    return job;
  }
  async one(spec, bay, {signal, pause = () => {}, fine = false, like = null} = {}) {
    const stop = () => { if (signal?.aborted || !this.v) throw new DOMException('aborted', 'AbortError'); };
    stop();
    const v = this.v, kind = fine ? 'fine' : 'plain', job = this.warm(spec, kind, signal);
    let m = null, root = null;
    try {
      m = await job.made;
      stop();
      if (fine) {
        if (!m) return null;
        await this.ready; await pause(); stop();
        await v.loadHQ({...m}, {signal});
        stop();
        await this.late(v.vehicle.root, signal);
      } else {
        if (!m?.asm?.files?.length) throw Object.assign(new Error('no 3D files for this car'), {code: 'none'});
        await v.loadAssembly(m.asm, {signal});
        stop();
        if (m.after) { try { await m.after(v); } catch (e) { if (signal?.aborted) throw e; console.warn('Walk your garage: extra parts', e); } }
        stop();
        if (m.paint) v.setPaint(m.paint, false);
      }
      stop();
      root = v.vehicle.root;
    } finally {
      this.jobs[kind].delete(spec);
      for (const k of job.keys) { const kept = this.ahead.get(k); kept?.users.delete(job); if (kept && !kept.users.size) this.ahead.delete(k); }
      if (v.vehicle) { v.root.remove(v.vehicle.root); v.vehicle = null; }
      if (v.sirens) { v.sirens.meshes = []; v.sirens.lights = []; }
      v.mmDecTex = v.mmDecUrl = v.mmLookRoot = v.mmLookState = null;
    }
    const car = await this.stand(root, spec, bay, pause, fine ? {hq: true, tints: m.look?.tints || {}, like} : {hq: false, film: filmOf(m.glass || 0)});
    if (!this.v) { car.shade.dispose(); stop(); }
    this.cars.add(car);
    return car;
  }
  async late(root, signal) {
    const all = () => {
      const prints = new Set(this.v.mmPrTex?.values()), here = t => !t || t.image && (t.image.width > 0 || t.image.complete === true) && t.image.complete !== false;
      let ok = !/\|tz$/.test(root.userData.mmPrKey || '');
      if (ok) root.traverse(o => { if (ok && o.material) for (const m of [].concat(o.material)) ok &&= PICS.every(k => here(m[k])) && here(m.userData.mmU?.mmDecTex.value) && (here(m.userData.mmPr?.mmPrTex.value) || !prints.has(m.userData.mmPr.mmPrTex.value)); });
      return ok;
    };
    for (const end = performance.now() + LATE; this.v && !all() && !signal?.aborted && performance.now() < end;) await new Promise(ok => setTimeout(ok, 30));
  }

  async stand(root, spec, bay, pause, dress) {
    if (!dress.hq) { root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.scale.set(1, 1, 1); }
    root.updateMatrixWorld(true);
    const shapes = [], points = {}, meshes = [];
    root.traverse(o => {
      const m = /^(headlight|taillight|brakelight)_(l|r)$/i.exec(o.name || '');
      if (m && !points[o.name.toLowerCase()]) points[o.name.toLowerCase()] = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    });
    root.traverseVisible(o => { if (o.isMesh && o.geometry && o.material && !o.isLineSegments2 && !o.isInstancedMesh) meshes.push(o); });
    for (const o of meshes) {
      let role = '', ref = false, wheel = false;
      for (let p = o; p; p = p.parent) { role ||= p.userData.sgRole || ''; ref ||= !!p.userData.sgRef; wheel ||= /^wheel_[lr][frm]/i.test(p.name || ''); }
      if (ref) continue;
      await pause();
      const s = still(o);
      if (s) shapes.push(Object.assign(s, {o, role, wheel: wheel || role === 'wheel', mats: [].concat(o.material), groups: Array.isArray(o.material) ? o.geometry.groups : null}));
    }
    if (!shapes.length) throw Object.assign(new Error('nothing to show'), {code: 'bad'});
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], tyres = [1e9, 1e9, -1e9, -1e9], like = dress.like;
    let ground = 1e9;
    for (const s of shapes) for (let i = 0; i < s.P.length; i += 3) {
      for (let k = 0; k < 3; k++) { const x = s.P[i + k]; if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x; }
      if (!s.wheel) continue;
      const x = s.P[i], z = s.P[i + 2];
      if (s.P[i + 1] < ground) ground = s.P[i + 1];
      if (x < tyres[0]) tyres[0] = x; if (z < tyres[1]) tyres[1] = z; if (x > tyres[2]) tyres[2] = x; if (z > tyres[3]) tyres[3] = z;
    }
    if (ground > 1e8 || ground > lo[1] + 0.6) ground = lo[1];
    let w = hi[0] - lo[0], l = hi[2] - lo[2], h = hi[1] - ground, k = 1;
    const cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2;
    const big = l > BIG_L || w > BIG_W;
    if (big) k = Math.min(BIG_L / l, BIG_W / w);
    if (like && Math.abs(like.k / k - 1) < 0.06) k = like.k;
    w *= k; l *= k; h *= k;
    const axle = tyres[0] < tyres[2] ? [((tyres[0] + tyres[2]) / 2 - cx) * k, ((tyres[1] + tyres[3]) / 2 - cz) * k] : null, aside = new THREE.Vector3();
    if (like?.axle && axle) { aside.set(like.axle[0] - axle[0], 0, like.axle[1] - axle[1]); if (aside.length() > 0.3) aside.set(0, 0, 0); }
    const move = p => p.set((p.x - cx) * k, (p.y - ground) * k, (p.z - cz) * k);
    for (const s of shapes) {
      const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9], P = s.P;
      for (let i = 0; i < P.length; i += 3) {
        P[i] = (P[i] - cx) * k; P[i + 1] = (P[i + 1] - ground) * k; P[i + 2] = (P[i + 2] - cz) * k;
        for (let j = 0; j < 3; j++) { const x = P[i + j]; if (x < a[j]) a[j] = x; if (x > b[j]) b[j] = x; }
      }
      s.mid = a.map((x, j) => (x + b[j]) / 2); s.size = a.map((x, j) => b[j] - x);
    }
    for (const p of Object.values(points)) move(p);
    const lit = {};
    for (const s of shapes) {
      const m = s.wheel ? null : /^(headlight|taillight|brakelight)(?:_hi)?_([lr])$/i.exec((s.o.name.split('@')[1] || s.o.parent?.name || '').replace(/_\d+$/, ''));
      if (!m) continue;
      const k = `${m[1]}${/_hi_/i.test(m[0]) ? '_hi' : ''}_${m[2]}`.toLowerCase(), b = lit[k] ||= new THREE.Box3(), at = new THREE.Vector3(...s.mid), half = new THREE.Vector3(...s.size).multiplyScalar(0.5);
      b.expandByPoint(at.clone().sub(half)); b.expandByPoint(at.add(half)); (b.of ||= []).push(s);
    }
    for (const [k, b] of Object.entries(lit)) b.getCenter(points[k] ||= new THREE.Vector3());
    const neon = (root.userData.mmNeon || []).map(t => {
      const a = t.p.clone(), b = t.p.clone(); a[t.along] -= t.L / 2; b[t.along] += t.L / 2;
      return {a: move(a.applyMatrix4(root.matrixWorld)), b: move(b.applyMatrix4(root.matrixWorld)), col: t.col};
    });

    const group = new THREE.Group();
    group.name = 'wg-car';
    group.rotation.y = bay.ry; group.position.copy(aside).applyEuler(group.rotation); group.position.x += bay.x; group.position.z += bay.z; group.updateMatrixWorld(true);
    const inv = group.matrixWorld.clone().invert(), size = {w, h, l}, reach = Math.max(w / 2, l / 2, h) * 1.002;
    const shade = await openness(shapes, size, m => m.transparent || m.opacity < 0.7, pause);
    const mix = {value: 1}, own = {wgMix: mix, wgCar: {value: inv}, wgBay: {value: new THREE.Vector3(bay.z, bay.side, bay.row)}, wgVol: {value: shade.tex}, wgVolAt: {value: shade.at}, wgVolBy: {value: shade.by}, wgCell: {value: shade.cell},
      wgSize: {value: reach}, wgOn: {value: 0}};
    const made = await this.join(shapes, {w, h, l, reach, tints: dress.tints || null, film: dress.film || null, hq: dress.hq}, own, pause);
    for (const m of made) group.add(m);
    const sights = await sightsOf(shapes, points, lit, shade.grid, pause);
    const shadow = shadowOf(shapes, w, l), lamps = this.lampsOf(points, size, group.matrixWorld, bay.nose, own.wgOn, sights);
    group.add(lamps.root);
    if (neon.length) group.add(neonOf(neon, w, l, mix, patches(shapes, w, l)));
    if (w > 1.25) { const dark = new THREE.Mesh(this.box, this.dark); dark.scale.set(w * 0.78, h * 0.14, l * 0.84); dark.position.y = h * 0.37; dark.layers.set(1); group.add(dark); }
    group.updateMatrixWorld(true);
    shadow.updateMatrix(); shadow.matrixWorld.multiplyMatrices(group.matrixWorld, shadow.matrix);
    const outline = slicesOf(shapes, l);
    return {id: spec.id, label: spec.label, where: spec.where, spec, bay, group, size, big, hq: dress.hq, k, axle, shadow, shade: shade.tex, lamps, mix, meshes: made, draws: made.length,
      triangles: made.reduce((a, m) => a + m.geometry.index.count / 3, 0), outline, hits: hitsOf(group, outline)};
  }

  async join(shapes, car, own, pause) {
    const by = new Map(), skins = this.skins, put = (key, x) => { if (!by.has(key)) by.set(key, []); by.get(key).push(x); };
    await panels(shapes, pause);
    for (const s of shapes) {
      await pause(); mend(s);
      const g = s.o.geometry, total = s.index ? s.index.count : s.n, as = s.like ? s.like.s : s, look0 = as.o.userData.mmCombo, combo = look0?.rows ? look0 : null;
      for (const [from, count, m] of s.like ? [[0, total, as.mats[0]]] : s.groups?.length ? s.groups.map(x => [x.start, Math.min(x.count, total - x.start), s.mats[x.materialIndex]]) : [[0, total, s.mats[0]]]) {
        if (!m || m.visible === false || count < 3 || m.alphaTest > 0 && !m.map && !m.alphaMap && !g.attributes.normal) continue;
        const look = s.trim ? TRIM : lookOf(as, m, car), run = {s, from, count: count - count % 3, look};
        if (look.kind === 'print') { if (m.userData.mmPr.mmPrTex.value?.image) put('p' + m.uuid, Object.assign(run, {m, uv: g.attributes.mmPrUv})); continue; }
        if (look.kind === 'glass') {
          run.bytes = new Uint8Array(12); run.bytes[4] = to255(look.clear); run.bytes[5] = look.pane * 255; run.bytes[7] = 64 * look.lamp;
          put('g', run);
          if (Math.min(...look.hue) < 0.96) put('h' + look.hue.map(x => x.toFixed(2)), run);
          continue;
        }
        const W = 14, rows = combo?.rows, L = rows ? rows.length / W : 1;
        run.bytes = new Uint8Array(L * 12); run.ids = !rows ? null : s.like ? s.like.pick.map(v => combo.ids[v]) : combo.ids;
        let coat = false, printed = false;
        for (let r = 0; r < L; r++) { coat = corner(run.bytes, r * 12, look, m, rows, r * W) || coat; printed ||= !!rows && rows[r * W + 6] > 0.5; }
        const U = m.userData.mmU, livery = printed && U?.mmDecOn.value > 0.5 && U.mmDecTex.value?.image ? {tex: U.mmDecTex.value, xf: U.mmDecXf.value.toArray()} : null;
        if (look.pics.normalMap && (m.normalScale.x !== 1 || m.normalScale.y !== 1)) look.normalScale = m.normalScale;
        run.uv1 = !!g.attributes.uv1 && Object.values(look.pics).some(t => t.channel === 1);
        run.livery = livery;
        run.tint = !rows && !look.flatly && look.metal === null && m.vertexColors && g.attributes.color ? plain(g.attributes.color, 3) : null;
        run.under = !!rows && !s.wheel && car.w > 1.25 && !painted(m);
        put(['s', coat, look.net ? 'n' : '', look.cut, look.both, look.see, look.over, look.normalScale?.toArray(), run.uv1, livery ? 'l' : '', ...PICS.map(k => (look.pics[k] ? skins.pic(look.pics[k], k === 'map').uuid : ''))].join('|'), Object.assign(run, {coat}));
      }
    }
    const out = [], S = car.reach, ball = new THREE.Sphere(new THREE.Vector3(0, car.h / 2 / S, 0), Math.hypot(car.w, car.h, car.l) / 2 / S);
    for (const [key, runs] of by) {
      await pause();
      const kind = key[0], first = runs[0];
      for (const r of runs) {
        const {s} = r, at = s.index ? s.index.array : null;
        if (r.count >= (at ? at.length : s.n) - 2) { r.n = s.n; continue; }
        const to = r.to = new Int32Array(s.n).fill(-1); r.n = 0;
        for (let i = r.from; i < r.from + r.count; i++) { const v = at ? at[i] : i; if (to[v] < 0) to[v] = r.n++; }
      }
      const n = runs.reduce((a, r) => a + r.n, 0), c = runs.reduce((a, r) => a + r.count, 0);
      const P = new Int16Array(n * 4), N = new Int16Array(n * 4), UV = new Float32Array(n * 2), I = new Uint32Array(c), solid = kind === 's';
      const C = solid ? new Uint8Array(n * 4) : null, F = kind === 's' || kind === 'g' ? new Uint8Array(n * 4) : null, X = solid ? new Uint8Array(n * 4) : null;
      const UV1 = first.uv1 ? new Float32Array(n * 2) : null, D = first.livery ? new Float32Array(n * 2) : null, scale = 32767 / S;
      let v0 = 0, i0 = 0;
      for (const r of runs) {
        const {s, to, bytes, ids} = r, a = s.o.geometry.attributes, uv = r.uv || a.uv, at = s.index ? s.index.array : null;
        const u = uv ? plain(uv, 2) : null, u1 = UV1 ? plain(a.uv1, 2) : null, d = D ? plain((s.like?.s.o.geometry.attributes || a).mmUv, 2) : null;
        for (let v = 0; v < s.n; v++) {
          const q = to ? to[v] : v;
          if (q < 0) continue;
          const e = v0 + q, e4 = e * 4, v3 = v * 3, o = v < s.had ? v : s.twin[v - s.had];
          P[e4] = s.P[v3] * scale; P[e4 + 1] = s.P[v3 + 1] * scale; P[e4 + 2] = s.P[v3 + 2] * scale;
          N[e4] = s.N[v3] * 32767; N[e4 + 1] = s.N[v3 + 1] * 32767; N[e4 + 2] = s.N[v3 + 2] * 32767;
          if (u) { UV[e * 2] = u[o * 2]; UV[e * 2 + 1] = u[o * 2 + 1]; }
          if (u1) { UV1[e * 2] = u1[o * 2]; UV1[e * 2 + 1] = u1[o * 2 + 1]; }
          if (d) { const l = s.like ? s.like.pick[o] : o; D[e * 2] = d[l * 2]; D[e * 2 + 1] = d[l * 2 + 1]; }
          if (F) { const b = ids ? ids[o] * 12 : 0; for (let j = 0; j < 4; j++) { F[e4 + j] = bytes[b + 4 + j]; if (C) { C[e4 + j] = bytes[b + j]; X[e4 + j] = bytes[b + 8 + j]; } } }
          if (r.under && C[e4 + 3] > 127 && F[e4 + 1] < 3 && s.P[v3 + 1] < car.h * 0.42 && Math.abs(s.P[v3]) < 0.8 && Math.abs(s.P[v3 + 2]) < car.l * 0.22) for (let j = 0; j < 3; j++) C[e4 + j] *= 0.35;
          if (r.tint) {
            const t = r.tint, c = r.look.c, w = o * 3;
            const dull = C[e4 + 3] < 26, rubber = dull && s.wheel && t[w] < 0.1 && t[w + 1] < 0.1;
            for (let j = 0; j < 3; j++) C[e4 + j] = root255(rubber ? 0.019 : c[j] * t[w + j]);
            if (rubber) F[e4] = 214; else if (dull && t[w] > 0.5 && t[w] < 0.6 && t[w + 2] > 0.55 && t[w + 2] < 0.65) { C[e4 + 3] = 255; F[e4] = 30; }
          }
        }
        const A = s.flip ? 2 : 1, B = s.flip ? 1 : 2, w = i => { const v = at ? at[i] : i; return v0 + (to ? to[v] : v); };
        for (let i = 0; i < r.count; i += 3) { I[i0 + i] = w(r.from + i); I[i0 + i + 1] = w(r.from + i + A); I[i0 + i + 2] = w(r.from + i + B); }
        v0 += r.n; i0 += r.count;
      }
      const g = new THREE.BufferGeometry(), give = (name, x, size) => { if (x) g.setAttribute(name, once(new THREE.BufferAttribute(x, size, size === 4))); };
      g.setIndex(once(new THREE.BufferAttribute(I, 1)));
      give('position', P, 4); give('normal', N, 4); give(kind === 'p' ? 'mmPrUv' : 'uv', UV, 2); give('uv1', UV1, 2); give('wgL', D, 2); give('wgF', F, 4); give('wgC', C, 4); give('wgS', X, 4);
      g.boundingSphere = ball;
      const mat = kind === 'p' ? skins.print(first.m, own) : kind === 'g' ? skins.glass(own) : kind === 'h' ? skins.hue(first.look.hue, own) : skins.solid(first.look, own, {coat: first.coat, livery: first.livery});
      const mesh = new THREE.Mesh(g, mat);
      if (c > 3000 && car.hq) this.lighter(mesh, P, N, I, S / 32767);
      mesh.name = 'wg-' + kind; mesh.matrixAutoUpdate = false; mesh.matrix.makeScale(S, S, S);
      mesh.renderOrder = kind === 'g' ? 4 : kind === 'h' ? 3 : kind === 'p' ? 8 : first.look.see ? 2 : 0;
      out.push(mesh);
    }
    return out;
  }

  async lighter(mesh, P, N, I, unit) {
    const full = mesh.geometry, far = [], lists = await this.coarse.ask(P, N, I, unit);
    if (mesh.userData.gone) return;
    for (const {size, index} of lists) {
      const g = new THREE.BufferGeometry(); g.setIndex(once(new THREE.BufferAttribute(index, 1)));
      for (const [k, a] of Object.entries(full.attributes)) g.setAttribute(k, a);
      g.boundingSphere = full.boundingSphere; far.push({size, g});
    }
    if (far.length) Object.assign(mesh.userData, {full, far});
  }
  detail(eye, dot) {
    for (const car of this.cars) {
      const reach = Math.hypot(car.size.w, car.size.h, car.size.l) / 2, most = dot * Math.max(0, Math.hypot(car.bay.x - eye.x, car.size.h / 2 - eye.y, car.bay.z - eye.z) - reach);
      for (const m of car.meshes) { const u = m.userData; if (u.far) m.geometry = u.far.findLast(x => x.size <= most)?.g || u.full; }
    }
  }

  lampsOf(points, {w}, world, nose, on, sights) {
    const root = new THREE.Group(), parts = [], z = w < 1.25 ? 0.55 : 1, inv = world.clone().invert(), own = new THREE.Vector3(), {smoothstep} = THREE.MathUtils;
    root.name = 'wg-lamps'; root.visible = false;
    const pair = kind => ['l', 'r'].map(s => `${kind}_${s}`).filter(k => points[k]);
    const heads = pair('headlight'), tails = [...pair('taillight'), ...pair('brakelight')];
    const dot = (key, size, rgb) => {
      const tail = rgb[1] < 1, wide = new THREE.Matrix3().multiplyScalar(0), s = new THREE.Sprite(new THREE.ShaderMaterial({...GLOW, uniforms: {wide: {value: wide}, size: {value: size * z}, color: {value: new THREE.Color(0, 0, 0)}},
        blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, fog: false}));
      const p = points[key], sight = sights[key], at = p.clone().applyMatrix4(world), way = tail ? -1 : 1;
      s.position.copy(p); s.renderOrder = 6; s.frustumCulled = false;
      parts.push((k, eye) => {
        if (eye) {
          const x = eye.x - at.x, z = eye.z - at.z, far = Math.hypot(x, eye.y - at.y, z) || 1;
          k *= smoothstep((x * nose[0] + z * nose[1]) * way / far, -0.2, 0.85);
          if (sight) k *= smoothstep(seenAt(sight, p, own.x, own.y, own.z, s.position, tail ? wide : null), 0.02, 0.4);
        }
        s.material.uniforms.color.value.setRGB(rgb[0] * k, rgb[1] * k, rgb[2] * k, THREE.LinearSRGBColorSpace);
      });
      root.add(s);
    };
    for (const k of [...heads, ...pair('headlight_hi')]) dot(k, 1.1, [5, 4.8, 4.4].map(x => x * (points.headlight_hi_l ? 0.7 : 1)));
    for (const k of tails) dot(k, 0.9, [2.6, 0.06, 0.035].map(x => x * (tails.length > 2 ? 0.7 : 1)));
    let beam = null;
    if (heads.length) {
      const two = heads.map(k => points[k]), mid = two.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(two.length), half = two.length > 1 ? Math.abs(two[0].x - two[1].x) / 2 : 0;
      mid.applyMatrix4(world);
      beam = {x: mid.x, z: mid.z, y: Math.max(0.3, mid.y), dx: nose[0], dz: nose[1], half, k: two.length > 1 ? 1 : 0.5};
    }
    let now = 0;
    const set = (k, eye) => {
      now = Math.max(0, Math.min(1, k)); root.visible = now > 0.003 && parts.length > 0;
      const e = on.value = now * now * (3 - 2 * now);
      if (eye) own.copy(eye).applyMatrix4(inv);
      if (root.visible) for (const p of parts) p(e, eye);
    };
    set(0);
    return {root, set, beam, get now() { return now; }, heads: heads.length, tails: Math.min(2, tails.length)};
  }

  setEnv(env) { this.skins.setEnv(env); }
  specks() {
    const g = new THREE.BufferGeometry(), t = new THREE.Texture(), S = this.skins, normalMap = t, map = t, glow = this.lampsOf({headlight_l: new THREE.Vector3()}, {w: 2}, new THREE.Matrix4(), [0, -1], {value: 0}, {}).root.children[0];
    for (const k of ['position', 'normal', 'uv', 'wgF', 'wgC', 'wgS']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(12), 4));
    const solid = (pics, coat, cut = 0, net = false) => ['s', S.solid({pics, cut, both: !!cut, net}, {}, {coat})]; S.keep(glow.material);
    return [solid({}, false), solid({}, true), solid({normalMap}, false), solid({normalMap}, true), solid({normalMap}, false, 0, true), solid({map}, false), solid({map, normalMap}, false), solid({map, normalMap}, false, 0.5), ['g', S.glass({})], ['h', S.hue([1, 1, 1], {})]]
      .map(([kind, m]) => Object.assign(new THREE.Mesh(g, m), {name: 'wg-' + kind})).concat(glow, new THREE.Mesh(this.box, this.dark));
  }
  remove(car) {
    if (!this.cars.delete(car)) return;
    car.group.removeFromParent(); car.shade.dispose();
    for (const o of [car.shadow]) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); }
    for (const {userData: u} of car.meshes) { u.gone = true; for (const x of u.far || []) x.g.dispose(); u.full?.dispose(); }
    car.group.traverse(o => { if (o.geometry === this.box) return; o.geometry?.dispose(); if (o.material) this.skins.drop(o.material); });
  }
  dispose() {
    for (const c of [...this.cars]) this.remove(c);
    this.coarse.dispose(); this.box.dispose(); this.dark.dispose(); this.settle(); this.skins.dispose();
    const v = this.v; this.v = null; this.specs.clear(); this.jobs.plain.clear(); this.jobs.fine.clear();
    try { v?.dispose(); } catch (e) { console.warn('Walk your garage', e); }
  }
}
