// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
export const FIT = Object.freeze({cell: 0.005, down: 0.44, pad: 0.035, reach: 3,
  low: 0.0008, spread: 0.0018, top: 0.0045, root: 0.02,
  long: 0.026, loose: 0.13, clear: 0.06, share: 0.2,
  ears: Object.freeze({cell: 0.0015, wide: 56, rise: 0.0025, flat: 0.2, over: 0.7}),
  deep: 0.025,
  falls: 0.12, ahead: 0.06, lean: 0.3});

export async function headShape(THREE, root, isSkin, {cell = FIT.cell, reach = FIT.reach, posed = false, ears = null, flat = null, yieldFn = async () => {}} = {}) {
  const pts = [], p = new THREE.Vector3(), q = new THREE.Vector3(), r = new THREE.Vector3();
  let top = -Infinity, high = -Infinity;
  const parts = [];
  root?.traverse(o => {
    const m = [].concat(o.material)[0], a = posed ? o.geometry?.getAttribute?.('position') : whole(o.geometry), b = o.geometry?.getAttribute?.('normal');
    if (!o.isSkinnedMesh || !a || !b || !isSkin(m)) return;
    parts.push([o, a, b]);
    if (posed) for (let i = 0; i < a.count; i += 7) high = Math.max(high, p.fromBufferAttribute(a, i).applyMatrix4(o.bindMatrix).y);
  });
  for (const [o, a, b] of parts) {
    for (let i = 0; i < a.count; i++) {
      p.fromBufferAttribute(a, i); q.fromBufferAttribute(b, i);
      if (posed) {
        if (q.dot(q) < 0.5 || r.copy(p).applyMatrix4(o.bindMatrix).y < high - FIT.down - 0.1) continue;
        moved(o, i, p, q);
      } else {
        p.applyMatrix4(o.bindMatrix); q.transformDirection(o.bindMatrix);
        if (flat && o === ears.mesh && ears.sides.some((e, k) => flat[k] && rise(e, p.x, p.y, p.z) > 0.0015)) continue;
      }
      pts.push(p.x, p.y, p.z, q.x, q.y, q.z);
      if (p.y > top) top = p.y;
    }
    await yieldFn();
  }
  if (flat) ears.sides.forEach((e, k) => { if (flat[k]) laid(e, pts); });
  const from = top - FIT.down, box = [Infinity, from, Infinity, -Infinity, top + FIT.pad, -Infinity], keep = [];
  for (let i = 0; i < pts.length; i += 6) {
    if (!(pts[i + 1] > from - cell * reach) || !(pts[i + 3] ** 2 + pts[i + 4] ** 2 + pts[i + 5] ** 2 > 0.5)) continue;
    keep.push(i);
    box[0] = Math.min(box[0], pts[i] - FIT.pad); box[2] = Math.min(box[2], pts[i + 2] - FIT.pad);
    box[3] = Math.max(box[3], pts[i] + FIT.pad); box[5] = Math.max(box[5], pts[i + 2] + FIT.pad);
  }
  if (keep.length < 500) return null;
  const nx = Math.ceil((box[3] - box[0]) / cell) + 1, ny = Math.ceil((box[4] - box[1]) / cell) + 1, nz = Math.ceil((box[5] - box[2]) / cell) + 1, row = nx, page = nx * ny, all = page * nz;
  if (!(all > 0 && all < 4e6)) return null;
  const D = new Float32Array(all).fill(NaN), B = new Float32Array(all).fill(Infinity), grid = {box, size: [nx, ny, nz], cell};
  for (let c = 0; c < keep.length; c++) { near(D, B, grid, pts, keep[c], reach); if (c % 2000 === 1999) await yieldFn(); }
  const step = (at, by) => { const a = D[by]; if (Number.isNaN(a)) return; const b = a < 0 ? a - cell : a + cell; if (Number.isNaN(D[at]) || (B[at] === Infinity && Math.abs(b) < Math.abs(D[at]))) D[at] = b; };
  for (let turn = 0; turn < 2; turn++) {
    for (let k = 0, at = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let h = 0; h < nx; h++, at++) { if (B[at] < Infinity) continue; if (h) step(at, at - 1); if (j) step(at, at - row); if (k) step(at, at - page); }
    for (let k = nz - 1, at = all - 1; k >= 0; k--) for (let j = ny - 1; j >= 0; j--) for (let h = nx - 1; h >= 0; h--, at--) { if (B[at] < Infinity) continue; if (h < nx - 1) step(at, at + 1); if (j < ny - 1) step(at, at + row); if (k < nz - 1) step(at, at + page); }
    await yieldFn();
  }
  await even(D, B, grid, yieldFn);
  return shapeOf(D, grid);
}

export async function dressed(THREE, shape, meshes, {reach = FIT.reach, yieldFn = async () => {}} = {}) {
  const D = shape.D.slice(), B = new Float32Array(D.length).fill(Infinity), E = new Float32Array(D.length), {box} = shape, p = new THREE.Vector3(), q = new THREE.Vector3(), one = [0, 0, 0, 0, 0, 0];
  for (const o of meshes) {
    const a = o.geometry?.getAttribute?.('position'), b = o.geometry?.getAttribute?.('normal');
    if (!o.isSkinnedMesh || !a || !b) continue;
    for (let i = 0; i < a.count; i++) {
      if (i % 3000 === 2999) { await yieldFn(); if (!o.geometry?.getAttribute?.('skinIndex')) break; }
      moved(o, i, p.fromBufferAttribute(a, i), q.fromBufferAttribute(b, i));
      if (!(p.y > box[1])) continue;
      const d = shape.at(p.x, p.y, p.z);
      if (!(d > -0.015 && d < 0.08) || q.x * shape.n[0] + q.y * shape.n[1] + q.z * shape.n[2] < 0.2) continue;
      p.toArray(one, 0); q.toArray(one, 3);
      near(E, B, shape, one, 0, reach);
    }
  }
  for (let i = 0; i < D.length; i++) if (B[i] < Infinity && E[i] < D[i]) D[i] = E[i];
  await even(D, B, shape, yieldFn);
  return shapeOf(D, shape);
}

export function bend(from, to) {
  const n = from.length / 3, w = n + 1, A = new Float64Array(w * (w + 3));
  for (let i = 0; i < n; i++) {
    const r = i * (w + 3);
    for (let j = 0; j < n; j++) A[r + j] = Math.hypot(from[i * 3] - from[j * 3], from[i * 3 + 1] - from[j * 3 + 1], from[i * 3 + 2] - from[j * 3 + 2]);
    A[r + i] = -2e-5;
    A[r + n] = A[n * (w + 3) + i] = 1;
    for (let a = 0; a < 3; a++) A[r + w + a] = to[i * 3 + a] - from[i * 3 + a];
  }
  for (let c = 0; c < w; c++) {
    let best = c;
    for (let r = c + 1; r < w; r++) if (Math.abs(A[r * (w + 3) + c]) > Math.abs(A[best * (w + 3) + c])) best = r;
    const R = c * (w + 3), B = best * (w + 3);
    if (Math.abs(A[B + c]) < 1e-12) return null;
    if (best !== c) for (let k = c; k < w + 3; k++) { const t = A[R + k]; A[R + k] = A[B + k]; A[B + k] = t; }
    for (let r = c + 1; r < w; r++) {
      const Q = r * (w + 3), f = A[Q + c] / A[R + c];
      if (f) for (let k = c; k < w + 3; k++) A[Q + k] -= f * A[R + k];
    }
  }
  const W = new Float64Array(w * 3);
  for (let r = w - 1; r >= 0; r--) for (let a = 0; a < 3; a++) {
    let v = A[r * (w + 3) + w + a];
    for (let k = r + 1; k < w; k++) v -= A[r * (w + 3) + k] * W[k * 3 + a];
    W[r * 3 + a] = v / A[r * (w + 3) + r];
  }
  let low = Infinity;
  for (let i = 1; i < from.length; i += 3) low = Math.min(low, from[i]);
  return (x, y, z, out) => {
    const on = smooth((y - low + 0.09) / 0.1);
    let a = 0, b = 0, c = 0;
    if (on > 0) {
      a = W[n * 3]; b = W[n * 3 + 1]; c = W[n * 3 + 2];
      for (let i = 0, k = 0; i < n; i++, k += 3) {
        const dx = x - from[k], dy = y - from[k + 1], dz = z - from[k + 2], r = Math.sqrt(dx * dx + dy * dy + dz * dz);
        a += W[k] * r; b += W[k + 1] * r; c += W[k + 2] * r;
      }
    }
    out[0] = a * on; out[1] = b * on; out[2] = c * on;
    return out;
  };
}
export function skinOf(THREE, root, isSkin, {down = 0.25, inside = null} = {}) {
  root.updateMatrixWorld(true);
  const back = root.matrixWorld.clone().invert(), m = new THREE.Matrix4(), v = new THREE.Vector3(), turn = new THREE.Matrix3(), P = [], N = [], T = [], H = [], cells = new Map(), size = 0.01;
  const cell = (x, y, z) => (Math.floor(x / size) + 512) * 1048576 + (Math.floor(y / size) + 512) * 1024 + Math.floor(z / size) + 512;
  const parts = [];
  let low = -Infinity;
  root.traverse(o => {
    const pos = o.isMesh && isSkin([].concat(o.material)[0]) && o.geometry?.getAttribute('position'), nor = pos && o.geometry.getAttribute('normal');
    if (!nor) return;
    parts.push([o, pos, nor]);
    m.multiplyMatrices(back, o.matrixWorld);
    for (let i = 0; i < pos.count; i += 5) low = Math.max(low, v.fromBufferAttribute(pos, i).applyMatrix4(m).y - down);
  });
  for (const [o, pos, nor] of parts) {
    m.multiplyMatrices(back, o.matrixWorld); turn.getNormalMatrix(m);
    const mine = new Int32Array(pos.count).fill(-1), idx = o.geometry.index?.array || [], hair = inside?.(o);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      if (v.y < low) continue;
      const k = cell(v.x, v.y, v.z), at = mine[i] = P.length / 3;
      P.push(v.x, v.y, v.z); H.push(hair ? hair(i) : -1); v.fromBufferAttribute(nor, i).applyMatrix3(turn).normalize(); N.push(v.x, v.y, v.z);
      (cells.get(k) || cells.set(k, []).get(k)).push(at);
    }
    for (let t = 0; t + 2 < idx.length; t += 3) if (mine[idx[t]] >= 0 && mine[idx[t + 1]] >= 0 && mine[idx[t + 2]] >= 0) T.push(mine[idx[t]], mine[idx[t + 1]], mine[idx[t + 2]]);
  }
  const n = [0, 0, 1], mid = [0, 0, 0];
  let far = 0;
  for (let i = 0; i < P.length; i++) mid[i % 3] += P[i] / (P.length / 3);
  for (let i = 0; i < P.length; i += 3) far = Math.max(far, (P[i] - mid[0]) ** 2 + (P[i + 1] - mid[1]) ** 2 + (P[i + 2] - mid[2]) ** 2);
  far = (Math.sqrt(far) + size) ** 2;
  return {n, count: P.length / 3, P, N, T, H, at(x, y, z) {
    if ((x - mid[0]) ** 2 + (y - mid[1]) ** 2 + (z - mid[2]) ** 2 > far) return Infinity;
    let best = -1, d = size * size;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) for (const q of cells.get(cell(x + i * size, y + j * size, z + k * size)) || []) {
      const e = (P[q * 3] - x) ** 2 + (P[q * 3 + 1] - y) ** 2 + (P[q * 3 + 2] - z) ** 2;
      if (e < d) { d = e; best = q; }
    }
    if (best < 0) return Infinity;
    for (let a = 0; a < 3; a++) n[a] = N[best * 3 + a];
    return (x - P[best * 3]) * n[0] + (y - P[best * 3 + 1]) * n[1] + (z - P[best * 3 + 2]) * n[2];
  }};
}
export async function moveOnto(THREE, root, onto, head, index, kind, yieldFn = async () => {}, {full = false, loose = false} = {}) {
  const field = onto && bend(onto.from, onto.to), v = new THREE.Vector3(), D = [0, 0, 0], out = {strands: 0, in: 0};
  root.updateMatrixWorld(true);
  const rootBack = root.matrixWorld.clone().invert(), lines = [], sets = [];
  root.traverse(o => { if (o.isLine && o.geometry?.getAttribute('position')) lines.push(o); });
  for (const o of lines) {
    const what = kind(o);
    if (!field && what !== 'hair') continue;
    const pos = o.geometry.getAttribute('position'), idx = index(o), segs = idx.length >> 1, m = new THREE.Matrix4().multiplyMatrices(rootBack, o.matrixWorld), mine = [];
    let long = 0;
    for (let s = 1, start = 0; s <= segs; s++) {
      if (s < segs && idx[s * 2] === idx[s * 2 - 1]) continue;
      const at = new Uint32Array(s - start + 1), p = new Float32Array(at.length * 3);
      at[0] = idx[start * 2];
      for (let k = start; k < s; k++) at[k - start + 1] = idx[k * 2 + 1];
      let len = 0;
      for (let k = 0; k < at.length; k++) {
        v.fromBufferAttribute(pos, at[k]).applyMatrix4(m).toArray(p, k * 3);
        if (k) len += Math.hypot(p[k * 3] - p[k * 3 - 3], p[k * 3 + 1] - p[k * 3 - 2], p[k * 3 + 2] - p[k * 3 - 1]);
      }
      if (field) for (let k = 0; k < p.length; k += 3) { if (!k || len >= 0.02) field(p[k], p[k + 1], p[k + 2], D); p[k] += D[0]; p[k + 1] += D[1]; p[k + 2] += D[2]; }
      const d = field && head && what !== 'lashes' ? head.at(p[0], p[1], p[2]) : Infinity;
      if (Math.abs(d) < 0.0045) {
        const [x, y, z] = head.n, by = -0.0004 - d;
        for (let k = 0, run = 0; k < p.length; k += 3) {
          if (k) run += Math.hypot(p[k] - p[k - 3], p[k + 1] - p[k - 2], p[k + 2] - p[k - 1]);
          const w = len < 0.02 ? 1 : 1 - smooth(run / 0.03);
          p[k] += x * by * w; p[k + 1] += y * by * w; p[k + 2] += z * by * w;
        }
      }
      long += len;
      mine.push({at, p, r: ((Math.imul(start + 1, 2654435761) >>> 0) % 997) / 997});
      start = s;
    }
    if (mine.length) sets.push({o, what, mine, mean: long / mine.length, piece: long / segs, m});
    await yieldFn();
  }
  const hair = sets.filter(s => s.what === 'hair').map(s => s.mine);
  if (head) out.more = await thicken(hair, head, yieldFn) || await between(hair, yieldFn);
  if (head && full) out.full = await fill(hair, head, yieldFn);
  out.loose = loose && !!head && sets.some(s => s.what === 'hair' && s.mean > 0.045);
  for (const {o, what, mine, mean, piece, m} of sets) {
    if (out.loose && what === 'hair') { write(THREE, o, mine, 1, m.invert()); await yieldFn(); continue; }
    const lies = head && what === 'hair' && mean > 0.03, times = lies ? Math.max(1, Math.min(3, Math.ceil(piece / 0.012))) : 1;
    if (times > 1) for (const s of mine) s.p = finer(s.p, times);
    if (head && what !== 'lashes') for (let i = 0; i < mine.length; i += 700) { out.in += settleHair(mine.slice(i, i + 700), head, {fall: false, root: 0.006, under: 0.0004}).in; await yieldFn(); }
    out.strands += mine.length;
    write(THREE, o, mine, times, m.invert());
    await yieldFn();
  }
  return out;
}

export async function thicken(groups, head, yieldFn = async () => {}, {near = 0.008, want = 45, most = 3, long: upTo = 0.026} = {}) {
  const all = groups.flatMap((g, k) => g.map(s => ({s, k}))), size = near, cells = new Map(), {P, N} = head;
  const cell = (x, y, z) => (Math.floor(x / size) + 512) * 1048576 + (Math.floor(y / size) + 512) * 1024 + Math.floor(z / size) + 512;
  const length = p => { let l = 0; for (let i = 3; i < p.length; i += 3) l += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]); return l; };
  if (all.length < 300) return 0;
  let on = 0, sum = 0;
  const some = all.filter((_, i) => i % Math.ceil(all.length / 800) === 0);
  for (const {s: {p}} of some) { sum += length(p); if (Math.abs(head.at(p[0], p[1], p[2])) < 0.005) on++; }
  if (sum / some.length > upTo || on < some.length * 0.8) return 0;
  for (const e of all) { const [x, y, z] = e.s.p, k = cell(x, y, z); (cells.get(k) || cells.set(k, []).get(k)).push(e); }
  const by = (x, y, z) => { const l = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const e of cells.get(cell(x + a * size, y + b * size, z + c * size)) || []) { const q = e.s.p; if ((q[0] - x) ** 2 + (q[1] - y) ** 2 + (q[2] - z) ** 2 < near * near) l.push(e); } return l; };
  const mid = some.map(({s: {p}}) => by(p[0], p[1], p[2]).length).sort((a, b) => a - b)[some.length >> 1];
  let seed = 1;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }, add = [];
  const grow = (e, x, y, z, n) => {
    const q = e.s.p, d0 = head.at(q[0], q[1], q[2]), w = Number.isFinite(d0) ? [...head.n] : n, f = 0.84 + rnd() * 0.3, turn = (rnd() - 0.5) * 0.5, c = Math.cos(turn), o = Math.sin(turn);
    const ax = w[1] * n[2] - w[2] * n[1], ay = w[2] * n[0] - w[0] * n[2], az = w[0] * n[1] - w[1] * n[0], g = w[0] * n[0] + w[1] * n[1] + w[2] * n[2], h = 1 / (1 + Math.max(-0.9, g)), p = new Float32Array(q.length);
    for (let i = 0; i < q.length; i += 3) {
      let a = (q[i] - q[0]) * f, b = (q[i + 1] - q[1]) * f, v = (q[i + 2] - q[2]) * f;
      const l = (ax * a + ay * b + az * v) * h;
      [a, b, v] = [a * g + ay * v - az * b + ax * l, b * g + az * a - ax * v + ay * l, v * g + ax * b - ay * a + az * l];
      const u = (n[0] * a + n[1] * b + n[2] * v) * (1 - c);
      p[i] = x + a * c + (n[1] * v - n[2] * b) * o + n[0] * u; p[i + 1] = y + b * c + (n[2] * a - n[0] * v) * o + n[1] * u; p[i + 2] = z + v * c + (n[0] * b - n[1] * a) * o + n[2] * u;
    }
    add.push([e.k, {at: e.s.at, p, r: rnd()}]);
  };
  const times = Math.max(1, Math.min(most, Math.round(want / Math.max(1, mid))));
  if (times > 1) for (let q = 0; q < all.length; q++) {
    const e = all[q], [x, y, z] = e.s.p, l = by(x, y, z);
    if (q % 1500 === 1499) await yieldFn();
    for (let t = 1; t < times; t++) {
      const [X, Y, Z] = l[Math.floor(rnd() * l.length)].s.p, a = 0.25 + rnd() * 0.5, i = x + (X - x) * a + (rnd() - 0.5) * 0.001, j = y + (Y - y) * a + (rnd() - 0.5) * 0.001, k = z + (Z - z) * a + (rnd() - 0.5) * 0.001, d = head.at(i, j, k);
      if (Math.abs(d) < 0.004) { const n = [...head.n], b = -0.0004 - d; grow(e, i + n[0] * b, j + n[1] * b, k + n[2] * b, n); }
    }
  }
  const dots = [], corners = new Map(), {T} = head;
  let top = -Infinity;
  for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]);
  for (let t = 0; t + 2 < T.length; t += 3) {
    const [a, b, c] = [T[t] * 3, T[t + 1] * 3, T[t + 2] * 3], u = [0, 1, 2].map(k => P[b + k] - P[a + k]), v = [0, 1, 2].map(k => P[c + k] - P[a + k]);
    if (Math.max(P[a + 1], P[b + 1], P[c + 1]) < top - 0.12) continue;
    const m = Math.min(12, Math.ceil(Math.max(Math.hypot(...u), Math.hypot(...v), Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2])) / 0.004)), area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2 / (m * m);
    for (let i = 0; i < m; i++) for (let j = 0; j < 2 * (m - i) - 1; j++) {
      const f = (i + (j & 1 ? 2 : 1) / 3) / m, g = ((j >> 1) + (j & 1 ? 2 : 1) / 3) / m, p = [0, 1, 2].map(k => P[a + k] + u[k] * f + v[k] * g), up = N[a + 1] * (1 - f - g) + N[b + 1] * f + N[c + 1] * g, k = cell(...p);
      (corners.get(k) || corners.set(k, []).get(k)).push(dots.length);
      dots.push({p, up, area, has: by(...p).length, u: u.map(x => x / m), v: v.map(x => x / m), bare: false});
    }
  }
  await yieldFn();
  const beside = ({p: [x, y, z]}, r) => { const l = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const j of corners.get(cell(x + a * size, y + b * size, z + c * size)) || []) { const q = dots[j].p; if ((q[0] - x) ** 2 + (q[1] - y) ** 2 + (q[2] - z) ** 2 < r * r) l.push(dots[j]); } return l; };
  const few = Math.max(1, mid * 0.12), todo = dots.filter(d => d.has < few && d.p[1] < top - 0.06);
  for (const d of todo) d.bare = true;
  while (todo.length) for (const d of beside(todo.pop(), 0.006)) if (!d.bare && d.has < few) { d.bare = true; todo.push(d); }
  const good = all.filter(({s: {p}}, i) => i % Math.ceil(all.length / 4000) === 0 && by(p[0], p[1], p[2]).length > mid * 0.5), round = Math.PI * near * near;
  await yieldFn();
  for (const d of good.length > 20 ? dots : []) {
    const lack = d.bare || d.has > mid * 0.6 ? 0 : (mid * 0.8 - d.has) * Math.max(0, Math.min(1, (d.up - 0.1) / 0.25)), wants = Math.floor(lack * times * d.area / round + rnd());
    if (!wants || beside(d, near).some(q => q.bare)) continue;
    const [x, y, z] = d.p, from = [];
    for (const e of good) {
      const l = (e.s.p[0] - x) ** 2 + (e.s.p[1] - y) ** 2 + (e.s.p[2] - z) ** 2;
      if (from.length === 14 && l >= from[13][0]) continue;
      let q = from.length; while (q && from[q - 1][0] > l) q--;
      from.splice(q, 0, [l, e]); if (from.length > 14) from.pop();
    }
    for (let t = 0; t < wants; t++) {
      const f = rnd() - 0.5, g = rnd() - 0.5, [i, j, k] = [0, 1, 2].map(a => d.p[a] + d.u[a] * f + d.v[a] * g), h = head.at(i, j, k);
      if (Math.abs(h) < 0.006) { const m = [...head.n], b = -0.0004 - h; grow(from[Math.floor(rnd() * from.length)][1], i + m[0] * b, j + m[1] * b, k + m[2] * b, m); }
    }
  }
  for (const [k, s] of add) groups[k].push(s);
  return add.length;
}

export async function fill(groups, head, yieldFn = async () => {}, {near = 0.008, high = 0.09, least = 2e-4, test = false} = {}) {
  const all = groups.flatMap((g, k) => g.map(s => ({s, k}))), {P, T, H} = head, size = near, cells = new Map(), length = p => { let l = 0; for (let i = 3; i < p.length; i += 3) l += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]); return l; };
  const cell = (x, y, z) => (Math.floor(x / size) + 512) * 1048576 + (Math.floor(y / size) + 512) * 1024 + Math.floor(z / size) + 512;
  let top = -Infinity, seed = 5;
  for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]);
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const up = all.filter(e => e.s.p[1] > top - high - 0.02).map(e => Object.assign(e, {l: length(e.s.p)})), mid = up.map(e => e.l).sort((a, b) => a - b)[up.length >> 1] || 0;
  const good = up.filter(({s: {p}, l}) => l > 0.55 * mid && Math.abs(head.at(p[0], p[1], p[2])) < 0.006);
  if (good.length < 300 || !H) return 0;
  for (const e of good) { const [x, y, z] = e.s.p, k = cell(x, y, z); (cells.get(k) || cells.set(k, []).get(k)).push(e); }
  const by = ([x, y, z]) => { let n = 0; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const e of cells.get(cell(x + a * size, y + b * size, z + c * size)) || []) { const q = e.s.p; if ((q[0] - x) ** 2 + (q[1] - y) ** 2 + (q[2] - z) ** 2 < near * near) n++; } return n; };
  const heart = [0, top - 0.1, -0.012], RINGS = 60, over = new Map(), spot = p => { const x = p[0] - heart[0], y = p[1] - heart[1], z = p[2] - heart[2], a = Math.floor(Math.acos(Math.max(-1, Math.min(1, y / Math.hypot(x, y, z)))) / Math.PI * RINGS), n = Math.max(1, Math.round(2 * RINGS * Math.sin((a + 0.5) / RINGS * Math.PI))); return [a, Math.floor((Math.atan2(x, z) / Math.PI + 1) / 2 * n) % n, n]; };
  for (const {s: {p}} of all) {
    let was = -1;
    for (let i = 0; i < p.length; i += 3) for (let t = 0, m = i + 3 < p.length ? Math.max(1, Math.ceil(Math.hypot(p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]) / 0.004)) : 1; t < m; t++) {
      const q = [0, 1, 2].map(a => p[i + a] + (t ? (p[i + 3 + a] - p[i + a]) * t / m : 0));
      if (q[1] < top - high - 0.02) continue;
      const [a, b] = spot(q), k = a * 1000 + b;
      if (k !== was) over.set(k, (over.get(k) || 0) + 1);
      was = k;
    }
  }
  const lies = p => { const [a, b, n] = spot(p); let c = 0; for (const d of [-1, 0, 1]) c += over.get(a * 1000 + (b + d + n) % n) || 0; return c / 3; };
  const dots = [];
  for (let t = 0; t + 2 < T.length; t += 3) {
    const [i, j, k] = [T[t], T[t + 1], T[t + 2]], [a, b, c] = [i * 3, j * 3, k * 3];
    if (Math.min(H[i], H[j], H[k]) < 0.001 || Math.max(P[a + 1], P[b + 1], P[c + 1]) < top - high) continue;
    const u = [0, 1, 2].map(q => P[b + q] - P[a + q]), v = [0, 1, 2].map(q => P[c + q] - P[a + q]), m = Math.min(12, Math.ceil(Math.max(Math.hypot(...u), Math.hypot(...v), Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2])) / 0.004));
    const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2 / (m * m);
    for (let i = 0; i < m; i++) for (let j = 0; j < 2 * (m - i) - 1; j++) { const f = (i + (j & 1 ? 2 : 1) / 3) / m, g = ((j >> 1) + (j & 1 ? 2 : 1) / 3) / m, p = [0, 1, 2].map(q => P[a + q] + u[q] * f + v[q] * g); dots.push({p, area, has: by(p), lies: lies(p), u: u.map(x => x / m), v: v.map(x => x / m)}); }
  }
  await yieldFn();
  const middle = k => { const l = dots.filter(d => d[k]).map(d => d[k]).sort((a, b) => a - b); return l[l.length >> 1] || 0; }, want = middle('has'), much = middle('lies'), bare = dots.filter(d => d.has < 0.2 * want && d.lies < 0.3 * much), gap = bare.reduce((a, d) => a + d.area, 0);
  if (test) return {gap: gap * 1e4, of: dots.reduce((a, d) => a + d.area, 0) * 1e4, want, much, mid: mid * 1000, strands: good.length, bare: bare.map(d => d.p)};
  if (gap < least) return 0;
  const add = [], round = Math.PI * near * near;
  for (const d of dots) {
    const open = Math.max(0, Math.min(1, 1.6 - d.lies / (0.35 * much))), lack = Math.max(0, 2.4 * want * open - d.has), wants = Math.floor(lack * d.area / round + rnd()), [x, y, z] = d.p, from = [];
    if (d.has > 0.6 * want || lack < 0.05 * want || !wants) continue;
    for (const e of good) {
      const l = (e.s.p[0] - x) ** 2 * (e.s.p[0] * x < 0 ? 6 : 1) + (e.s.p[1] - y) ** 2 + (e.s.p[2] - z) ** 2;
      if (from.length === 9 && l >= from[8][0]) continue;
      let q = from.length; while (q && from[q - 1][0] > l) q--;
      from.splice(q, 0, [l, e]); if (from.length > 9) from.pop();
    }
    for (let t = 0; t < wants; t++) {
      const f = rnd() - 0.5, g = rnd() - 0.5, at = [0, 1, 2].map(a => d.p[a] + d.u[a] * f + d.v[a] * g), h = head.at(...at);
      if (!(Math.abs(h) < 0.006)) continue;
      const e = from[Math.floor(rnd() * from.length)][1], q = e.s.p, b = -0.0004 - h, off = at.map((a, i) => a + head.n[i] * b - q[i]), far = Math.max(0.03, 2.2 * Math.hypot(...off)), p = new Float32Array(q.length);
      for (let i = 0, run = 0; i < q.length; i += 3) {
        if (i) run += Math.hypot(q[i] - q[i - 3], q[i + 1] - q[i - 2], q[i + 2] - q[i - 1]);
        const w = 1 - smooth(run / far);
        for (let a = 0; a < 3; a++) p[i + a] = q[i + a] + off[a] * w;
      }
      add.push([e.k, {at: e.s.at, p, r: rnd()}]);
    }
    if (add.length % 200 > 190) await yieldFn();
  }
  for (const [k, s] of add) groups[k].push(s);
  return add.length;
}

export const FULL = Object.freeze(new Set(['ea1885aab2f4e2a3', '2c16103bde9d60a6', '01e9fb6336ef3a76', '64fe148ea23cb310', '904a022bca4bb072']));
export const isBare = url => FULL.has(/_([0-9a-f]{16})(?:\.|$)/.exec(url)?.[1]);

export async function between(groups, yieldFn = async () => {}, {want = 10000, most = 6, near = 0.012, long: from = 0.02} = {}) {
  const n = groups.reduce((a, g) => a + g.length, 0), times = Math.min(most, Math.round(want / Math.max(1, n)));
  let seed = 7, more = 0;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }, chord = p => Math.hypot(p[p.length - 3] - p[0], p[p.length - 2] - p[1], p[p.length - 1] - p[2]);
  if (times < 2 || n < 600) return 0;
  for (const g of groups) {
    if (g.reduce((a, s) => a + chord(s.p), 0) / g.length < from) continue;
    const cells = new Map(), at = x => Math.floor(x / near) + 512, cell = (x, y, z) => at(x) * 1048576 + at(y) * 1024 + at(z), add = [];
    for (const s of g) { const k = cell(s.p[0], s.p[1], s.p[2]); (cells.get(k) || cells.set(k, []).get(k)).push(s); }
    for (let i = 0; i < g.length; i++) {
      if (i % 400 === 399) await yieldFn();
      const {p} = g[i], best = [];
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const t of cells.get(cell(p[0] + a * near, p[1] + b * near, p[2] + c * near)) || []) {
        const q = t.p, start = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
        if (t === g[i] || q.length !== p.length || start > near) continue;
        let d = 0;
        for (let k = 3; k < p.length; k += 3) d += Math.hypot(q[k] - p[k], q[k + 1] - p[k + 1], q[k + 2] - p[k + 2]);
        d /= p.length / 3 - 1;
        if (d > 0.006 + 1.6 * start) continue;
        let k = best.length; while (k && best[k - 1][0] > d) k--;
        best.splice(k, 0, [d, q]); if (best.length > 6) best.pop();
      }
      for (let t = 1; t < times && best.length; t++) {
        const q = best[Math.floor(rnd() * best.length)][1], a = 0.12 + rnd() * 0.76, x = [rnd(), rnd(), rnd()].map(r => (r - 0.5) * 0.0012), next = new Float32Array(p.length);
        for (let k = 0; k < p.length; k++) next[k] = p[k] + (q[k] - p[k]) * a + x[k % 3];
        add.push({at: g[i].at, p: next, r: rnd()});
      }
    }
    for (const s of add) g.push(s);
    more += add.length;
  }
  return more;
}

const whole = g => g?.userData?.sgWas || g?.getAttribute?.('position');

export async function findEars(THREE, root, isSkin, {yieldFn = async () => {}} = {}) {
  const {cell: C, wide: N, rise: least} = FIT.ears, p = new THREE.Vector3(), sides = [];
  let mesh = null, top = -Infinity;
  root?.traverse(o => {
    if (!o.isSkinnedMesh || !o.geometry?.index || !isSkin([].concat(o.material)[0])) return;
    const a = whole(o.geometry);
    for (let i = 0; i < a.count; i += 3) { const y = p.fromBufferAttribute(a, i).applyMatrix4(o.bindMatrix).y; if (y > top) { top = y; mesh = o; } }
  });
  if (!mesh) return null;
  const a = whole(mesh.geometry), I = mesh.geometry.index.array, P = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) p.fromBufferAttribute(a, i).applyMatrix4(mesh.bindMatrix).toArray(P, i * 3);
  for (const side of [1, -1]) {
    await yieldFn();
    let k = 0;
    for (let i = 0; i < P.length; i += 3) if (P[i] * side > P[k] * side) k = i;
    const y0 = P[k + 1] - N * C / 2 - 0.011, z0 = P[k + 2] - N * C / 2 + 0.011, H = new Float32Array(N * N).fill(-1);
    for (let t = 0; t + 2 < I.length; t += 3) {
      const A = I[t] * 3, D = I[t + 1] * 3, E = I[t + 2] * 3;
      if (P[A] * side < 0.03 || P[D] * side < 0.03 || P[E] * side < 0.03) continue;
      const u0 = (P[A + 2] - z0) / C, v0 = (P[A + 1] - y0) / C, u1 = (P[D + 2] - z0) / C - u0, v1 = (P[D + 1] - y0) / C - v0, u2 = (P[E + 2] - z0) / C - u0, v2 = (P[E + 1] - y0) / C - v0, det = u1 * v2 - u2 * v1;
      if (Math.abs(det) < 1e-9) continue;
      const x0 = Math.max(0, Math.floor(u0 + Math.min(0, u1, u2))), x1 = Math.min(N - 1, Math.floor(u0 + Math.max(0, u1, u2))), t0 = Math.max(0, Math.floor(v0 + Math.min(0, v1, v2))), t1 = Math.min(N - 1, Math.floor(v0 + Math.max(0, v1, v2)));
      for (let y = t0; y <= t1; y++) for (let x = x0; x <= x1; x++) {
        const ex = x + 0.5 - u0, ey = y + 0.5 - v0, b = (ex * v2 - u2 * ey) / det, c = (u1 * ey - ex * v1) / det;
        if (b < -0.01 || c < -0.01 || b + c > 1.01) continue;
        const h = side * (P[A] + b * (P[D] - P[A]) + c * (P[E] - P[A])); if (h > H[y * N + x]) H[y * N + x] = h;
      }
    }
    const from = Math.floor((P[k + 1] - y0) / C) * N + Math.floor((P[k + 2] - z0) / C);
    let mask = new Uint8Array(N * N).map((_, i) => (Math.hypot(i % N - N / 2, Math.floor(i / N) - N / 2) < N / 2 - 2 ? 1 : 0)), B = under(H, mask, N), seen = null;
    for (const by of [0.004, least]) {
      const todo = [from]; seen = new Uint8Array(N * N); seen[from] = 1;
      while (todo.length) { const i = todo.pop(); for (const j of [i - 1, i + 1, i - N, i + N]) if (j >= 0 && j < N * N && Math.abs(j % N - i % N) < 2 && !seen[j] && mask[j] && H[j] - B[j] > by) { seen[j] = 1; todo.push(j); } }
      mask = grown(seen, N, 3); B = under(H, mask, N);
    }
    const soft = Float32Array.from(mask);
    for (let turn = 0; turn < 3; turn++) for (const s of [1, N]) for (let i = N, was = soft.slice(); i < N * N - N; i++) soft[i] = (was[i - s] + 2 * was[i] + was[i + s]) / 4;
    sides.push({side, y0, z0, C, N, H, B, seen, soft});
  }
  return {mesh, sides};
}
function under(H, mask, N) {
  const B = H.slice(), at = [];
  let sum = 0, n = 0;
  for (let i = 0; i < B.length; i++) if (mask[i]) at.push(i); else if (B[i] > 0) { sum += B[i]; n++; }
  for (const i of at) B[i] = sum / Math.max(1, n);
  for (let turn = 0; turn < 240; turn++) for (const i of at) { const x = i % N; if (x && x < N - 1 && i >= N && i < N * N - N) B[i] += ((B[i - 1] + B[i + 1] + B[i - N] + B[i + N]) / 4 - B[i]) * 1.8; }
  return B;
}
function grown(seen, N, r) {
  const out = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) if (seen[i]) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const x = i % N + a, y = Math.floor(i / N) + b; if (a * a + b * b <= r * r + 1 && x >= 0 && y >= 0 && x < N && y < N) out[y * N + x] = 1; }
  return out;
}
function look({y0, z0, C, N}, A, y, z) {
  const u = (z - z0) / C - 0.5, v = (y - y0) / C - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * N + i;
  if (i < 0 || j < 0 || i > N - 2 || j > N - 2) return 0;
  return (A[o] * (1 - a) + A[o + 1] * a) * (1 - b) + (A[o + N] * (1 - a) + A[o + N + 1] * a) * b;
}
function rise(e, x, y, z) {
  if (x * e.side < 0.03) return 0;
  const w = look(e, e.soft, y, z);
  return w > 0 ? Math.max(0, x * e.side - look(e, e.B, y, z)) * w : 0;
}
function laid(e, pts) {
  const {y0, z0, C, N, H, B, seen, side} = e, h = i => B[i] + Math.max(0, H[i] - B[i]) * FIT.ears.flat * e.soft[i];
  for (let y = 2; y < N - 2; y += 2) for (let x = 2; x < N - 2; x += 2) {
    const i = y * N + x;
    if (!(e.soft[i] > 0)) continue;
    const dz = (h(i + 2) - h(i - 2)) / (4 * C), dy = (h(i + 2 * N) - h(i - 2 * N)) / (4 * C), l = Math.hypot(1, dy, dz);
    pts.push(h(i) * side, y0 + (y + 0.5) * C, z0 + (x + 0.5) * C, side / l, -dy / l, -dz / l);
  }
}
export function overEars(THREE, lines, ears, index) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), count = ears.sides.map(e => new Uint8Array(e.N * e.N));
  for (const o of lines) {
    const pos = o.geometry?.getAttribute('position'), idx = pos && index(o);
    for (let s = 0; idx && s + 1 < idx.length; s += 2) {
      a.fromBufferAttribute(pos, idx[s]).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(pos, idx[s + 1]).applyMatrix4(o.matrixWorld);
      ears.sides.forEach((e, k) => {
        if ((a.x * e.side < 0.03 && b.x * e.side < 0.03) || Math.max(a.y, b.y) < e.y0 || Math.min(a.y, b.y) > e.y0 + e.N * e.C) return;
        const n = Math.max(1, Math.ceil(a.distanceTo(b) / e.C));
        for (let i = 0; i < n; i++) {
          const t = i / n, x = Math.floor((a.z + (b.z - a.z) * t - e.z0) / e.C), y = Math.floor((a.y + (b.y - a.y) * t - e.y0) / e.C), at = y * e.N + x;
          if (x >= 0 && y >= 0 && x < e.N && y < e.N && e.seen[at] && count[k][at] < 9 && (a.x + (b.x - a.x) * t) * e.side > e.B[at] - 0.004) count[k][at]++;
        }
      });
    }
  }
  return ears.sides.map((e, k) => { let all = 0, over = 0; for (let i = 0; i < e.seen.length; i++) if (e.seen[i]) { all++; if (count[k][i] > 2) over++; } return over > all * FIT.ears.over ? 1 : 0; });
}
export function layEars(THREE, ears, flat) {
  const o = ears.mesh, g = o.geometry, key = flat.join('');
  if (ears.now === key) return false;
  const was = g.userData.sgWas ||= g.getAttribute('position');
  let next = was;
  if (flat.some(Boolean)) {
    next = (ears.made ||= {})[key];
    if (!next) {
      const P = new Float32Array(was.count * 3), p = new THREE.Vector3(), back = new THREE.Matrix4().copy(o.bindMatrix).invert();
      for (let i = 0; i < was.count; i++) {
        p.fromBufferAttribute(was, i).applyMatrix4(o.bindMatrix);
        ears.sides.forEach((e, k) => { if (flat[k]) p.x -= e.side * rise(e, p.x, p.y, p.z) * (1 - FIT.ears.flat); });
        p.applyMatrix4(back).toArray(P, i * 3);
      }
      next = ears.made[key] = new THREE.BufferAttribute(P, 3);
    }
  }
  ears.now = key;
  if (g.getAttribute('position') === next) return false;
  g.setAttribute('position', next);
  return true;
}

function moved(o, i, p, q) {
  q.multiplyScalar(0.01).add(p);
  o.applyBoneTransform(i, p); o.applyBoneTransform(i, q);
  p.applyMatrix4(o.matrixWorld); q.applyMatrix4(o.matrixWorld).sub(p).normalize();
}

export const CHAIN = Object.freeze({
  clear: 0.0007, least: 0.0003,
  turns: 3,
  soft: 0.008, broad: 0.05,
  look: 0.01, under: 0.03,
  whole: 0.012,
  fine: 0.003,
  into: 0.0035,
  faces: 0.35,
  band: 0.09,
  next: 0.02,
  deep: 0.015,
  hem: 0.004,
});
export async function raise(THREE, meshes, skins, {off = async () => false, points = o => o.geometry.getAttribute('position'), whole = false, tops = [], band = false} = {}) {
  const {clear, least, turns, soft, look, fine} = CHAIN, wide = look / 2, T = new Float64Array(12), key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512, trianglesOf = g => g.userData.sgAll || g.index?.array;
  const list = meshes.map(o => stood(THREE, o, points(o))), from = [0], grids = [], cloths = [];
  const under = [...skins.map(o => [o]), ...tops].map(l => l.flatMap(o => { const g = o.geometry, normal = g.getAttribute('normal'), all = trianglesOf(g); return normal && all ? [[stood(THREE, o), normal, all]] : []; }));
  for (const s of list) from.push(from[from.length - 1] + s.count);
  const own = from[list.length], start = new Float32Array(own * 3), far = look + (whole ? CHAIN.whole : 0), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], c = [0, 0, 0];
  list.forEach((s, k) => { for (let i = 0; i < s.count; i++) s.at(i, T, start, (from[k] + i) * 3); });
  for (let i = 0; i < own * 3; i++) { const e = i % 3; lo[e] = Math.min(lo[e], start[i] - far); hi[e] = Math.max(hi[e], start[i] + far); }
  const between = [];
  list.forEach((s, k) => {
    const all = trianglesOf(meshes[k].geometry) || [], side = (a, b) => Math.hypot(start[a] - start[b], start[a + 1] - start[b + 1], start[a + 2] - start[b + 2]);
    for (let t = 0; t + 2 < all.length && between.length < 8000; t += 3) {
      const [A, B, C] = [0, 1, 2].map(e => (from[k] + all[t + e]) * 3), m = Math.min(8, Math.ceil(Math.max(side(A, B), side(B, C), side(C, A)) / fine));
      for (let u = 0; m > 1 && u < m; u++) for (let v = 0; v <= m - u && v < m; v++) if (u + v) between.push([A, B, C, u / m, v / m]);
    }
  });
  const n = own + between.length, P = new Float32Array(n * 3), way = new Float32Array(own * 3);
  const go = by => { for (let i = 0; i < own * 3; i++) P[i] = start[i] + (way[i] += by(i)); between.forEach(([A, B, C, u, v], k) => { for (let e = 0; e < 3; e++) P[(own + k) * 3 + e] = P[A + e] * (1 - u - v) + P[B + e] * u + P[C + e] * v; }); };
  go(() => 0);
  const skin = new Map(), room = v => Math.floor(v / 0.02), toSkin = (Q, F, i) => {
    for (let e = 0; e < 3; e++) if (Q[i + e] < lo[e] - 0.04 || Q[i + e] > hi[e] + 0.04) return;
    const k = key(room(Q[i]), room(Q[i + 1]), room(Q[i + 2])), l = skin.get(k) || [0, 0, 0, 0, 0, 0, 0];
    for (let e = 0; e < 3; e++) { l[e] += Q[i + e]; l[e + 3] += F[i + e]; }
    l[6]++; skin.set(k, l);
  }, ways = new Map(), wayAt = (x, y, z) => {
    const X = room(x), Y = room(y), Z = room(z), at = key(X, Y, Z);
    if (!ways.has(at)) {
      let best = Infinity, way = null;
      for (let h = X - 2; h <= X + 2; h++) for (let j = Y - 2; j <= Y + 2; j++) for (let k = Z - 2; k <= Z + 2; k++) { const l = skin.get(key(h, j, k)), d = l ? (l[0] / l[6] - x) ** 2 + (l[1] / l[6] - y) ** 2 + (l[2] / l[6] - z) ** 2 : Infinity; if (d < best) { best = d; way = l; } }
      ways.set(at, way);
    }
    return ways.get(at);
  }, outward = (Q, F, [A, B, C]) => {
    const w = wayAt(...[0, 1, 2].map(e => (Q[A + e] + Q[B + e] + Q[C + e]) / 3)), f = [0, 1, 2].map(e => F[A + e] + F[B + e] + F[C + e]);
    return !w || f[0] * w[3] + f[1] * w[4] + f[2] * w[5] > CHAIN.faces * Math.hypot(...f) * Math.hypot(w[3], w[4], w[5]);
  };
  for (const [nth, parts] of under.entries()) {
    const many = parts.reduce((sum, [s]) => sum + s.count, 0) * 3, Q = new Float32Array(many), F = new Float32Array(many), cells = new Map(), a = [0, 0, 0], b = [0, 0, 0], top = nth >= skins.length, more = top ? CHAIN.under - look : 0;
    let past = 0;
    for (const [s, normal, all] of parts) {
      for (let i = 0; i < s.count; i++) {
        if (i % 5000 === 4999 && await off()) return null;
        s.at(i, T, Q, past + i * 3);
        const x = normal.getX(i), y = normal.getY(i), z = normal.getZ(i);
        for (let e = 0; e < 3; e++) F[past + i * 3 + e] = T[e] * x + T[e + 3] * y + T[e + 6] * z;
        if (!top) toSkin(Q, F, past + i * 3);
      }
      for (let t = 0; t + 2 < all.length; t += 3) {
        if (t % 30000 === 29997 && await off()) return null;
        const tri = [past + all[t] * 3, past + all[t + 1] * 3, past + all[t + 2] * 3];
        let e = 0;
        for (; e < 3; e++) {
          const x = Q[tri[0] + e], y = Q[tri[1] + e], z = Q[tri[2] + e], low = Math.min(x, y, z), high = Math.max(x, y, z);
          if (!(high > lo[e] - more && low < hi[e] + more)) break;
          a[e] = Math.floor(Math.max(low, lo[e] - more) / wide); b[e] = Math.floor(Math.min(high, hi[e] + more) / wide);
        }
        if (e < 3 || (top && !outward(Q, F, tri))) continue;
        for (let h = a[0]; h <= b[0]; h++) for (let j = a[1]; j <= b[1]; j++) for (let k = a[2]; k <= b[2]; k++) { const at = key(h, j, k), l = cells.get(at); if (l) l.push(tri); else cells.set(at, [tri]); }
      }
      past += s.count * 3;
    }
    if (cells.size) (top ? cloths : grids).push({Q, F, cells});
  }
  const m = [0, 0, 0], height = ({Q, F, cells}, i, reach = look) => {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], X = Math.floor(x / wide), Y = Math.floor(y / wide), Z = Math.floor(z / wide);
    let best = reach * reach, tri = null, u = 0, v = 0, up = 0;
    for (let r = 1; (r - 1) * wide < reach && best > (r - 1) ** 2 * wide * wide; r++) for (let h = -r; h <= r; h++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) {
      const l = (r < 2 || Math.max(Math.abs(h), Math.abs(j), Math.abs(k)) > 1) && cells.get(key(X + h, Y + j, Z + k));
      if (l) for (const e of l) if (footOn(c, x, y, z, Q, e) < best) { best = c[0]; tri = e; u = c[1]; v = c[2]; }
    }
    if (!tri) return null;
    const w = 1 - u - v;
    for (let e = 0; e < 3; e++) m[e] = F[tri[0] + e] * w + F[tri[1] + e] * u + F[tri[2] + e] * v;
    const l = Math.hypot(...m) || 1;
    for (let e = 0; e < 3; e++) up += (P[i * 3 + e] - Q[tri[0] + e] * w - Q[tri[1] + e] * u - Q[tri[2] + e] * v) * (m[e] /= l);
    return up * up < best * 0.5 && best > 1e-9 ? null : up;
  };
  const sunk = ({Q, F, cells}, i) => {
    const p = [0, 1, 2].map(e => P[i * 3 + e]);
    let most = 0;
    for (let l = 0; l < CHAIN.under; l += wide / 2) for (const [A, B, C] of cells.get(key(...p.map((x, e) => Math.floor((x + m[e] * l) / wide)))) || []) {
      const u = [0, 1, 2].map(e => Q[B + e] - Q[A + e]), v = [0, 1, 2].map(e => Q[C + e] - Q[A + e]), s = p.map((x, e) => x - Q[A + e]), h = cross(m, v), k = dot(u, h);
      if (Math.abs(k) < 1e-12) continue;
      const a = dot(s, h) / k, q = cross(s, u), b = dot(m, q) / k, t = dot(v, q) / k;
      if (a >= 0 && b >= 0 && a + b <= 1 && t > most && t < CHAIN.under) most = t;
    }
    return most;
  };
  const toWay = i => { const w = wayAt(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), l = w ? Math.hypot(w[3], w[4], w[5]) : 0; for (let e = 0; e < 3; e++) m[e] = l && w[e + 3] / l; return l > 0; };
  let told = 0;
  const around = size => {
    const spots = new Map(), cell = new Int32Array(own * 3), reach = size * size;
    for (let i = 0; i < own; i++) { for (let e = 0; e < 3; e++) cell[i * 3 + e] = Math.floor(start[i * 3 + e] / size); const k = key(cell[i * 3], cell[i * 3 + 1], cell[i * 3 + 2]), l = spots.get(k); if (l) l.push(i); else spots.set(k, [i]); }
    return (i, on) => {
      const x = start[i * 3], y = start[i * 3 + 1], z = start[i * 3 + 2], X = cell[i * 3], Y = cell[i * 3 + 1], Z = cell[i * 3 + 2];
      for (let h = X - 1; h <= X + 1; h++) for (let j = Y - 1; j <= Y + 1; j++) for (let k = Z - 1; k <= Z + 1; k++) for (const o of spots.get(key(h, j, k)) || []) { const d = (start[o * 3] - x) ** 2 + (start[o * 3 + 1] - y) ** 2 + (start[o * 3 + 2] - z) ** 2; if (d < reach) on(o, d); }
    };
  }, evenly = band ? CHAIN.broad : soft, round = around(evenly), reach = evenly * evenly, kept = new Uint8Array(own), tuck = new Float32Array(own * 3);
  const tucked = async g => {
    const stay = new Uint8Array(own), deep = new Float32Array(own), low = hi[1] - far - CHAIN.band, ends = [Infinity, -Infinity, Infinity, -Infinity], ways = Array.from({length: 16}, () => [0, 0]), near = around(CHAIN.next), high = i => start[i * 3 + 1] > low, foot = lo[1] + far + (hi[1] - lo[1] - 2 * far) / 4;
    const tip = []; let over = 0;
    for (let i = 0; i < own; i++) {
      if (++told % 200 === 0 && await off()) return null;
      if (toWay(i)) deep[i] = sunk(g, i);
      if (start[i * 3 + 1] < foot) { tip.push(deep[i]); if (deep[i] || height(g, i, CHAIN.deep) !== null) over++; }
      if (high(i)) { const x = start[i * 3], z = start[i * 3 + 2]; ends[0] = Math.min(ends[0], x); ends[1] = Math.max(ends[1], x); ends[2] = Math.min(ends[2], z); ends[3] = Math.max(ends[3], z); }
    }
    if (over < tip.length * 0.3 || tip.sort((a, b) => a - b)[tip.length >> 1] > CHAIN.deep / 2) return false;
    const turn = (i, n = 48) => Math.floor((Math.atan2(start[i * 3] - (ends[0] + ends[1]) / 2, start[i * 3 + 2] - (ends[2] + ends[3]) / 2) / Math.PI + 1) * n / 2) % n, hangs = new Set(), below = new Set();
    const down = i => hangs.has(turn(i)) || (deep[i] <= CHAIN.hem && start[i * 3 + 1] < low + CHAIN.next && below.has(turn(i)));
    for (let i = 0; i < own; i++) if (high(i)) { const w = ways[turn(i, 16)]; w[0]++; if (deep[i]) w[1]++; } else if (start[i * 3 + 1] < low - 2 * CHAIN.next && start[i * 3 + 1] > low - 4 * CHAIN.next) hangs.add(turn(i)); else if (start[i * 3 + 1] > low - CHAIN.next) for (const by of [47, 48, 49]) below.add((turn(i) + by) % 48);
    const some = ways.filter(w => w[0]), inside = some.filter(w => w[1] * 4 >= w[0]), collar = inside.length * 2 >= some.length, seen = new Uint8Array(own);
    if (collar && inside.reduce((sum, w) => sum + w[1] - w[0] * 0.65, 0) < 0) return false;
    for (let i = 0; i < own; i++) if (!deep[i] || (collar && high(i) && !down(i))) { seen[i] = 1; stay[i] = deep[i] ? 1 : 0; }
    for (let i = 0; i < own; i++) {
      if (seen[i]) continue;
      const all = [i]; let beside = 0, goesOn = false; seen[i] = 1;
      for (let q = 0; q < all.length; q++) { if (++told % 200 === 0 && await off()) return null; let out = 0; near(all[q], o => { if (!deep[o]) out = 1; else if (stay[o] === 1) goesOn = true; if (!seen[o]) { seen[o] = 1; all.push(o); } }); beside += out; }
      const far = beside < all.length * 0.7 && all.map(o => deep[o]).sort((a, b) => a - b)[Math.floor(all.length * 0.9)] > CHAIN.deep;
      if (goesOn || far) for (const o of all) if (far ? deep[o] > CHAIN.hem : !down(o)) stay[o] = 2;
    }
    for (let i = 0; i < own; i++) {
      if (!collar || !high(i) || down(i) || deep[i] > CHAIN.hem) continue;
      const h = deep[i] ? (toWay(i), -deep[i]) : height(g, i, CHAIN.deep);
      stay[i] = h === null ? 3 : 1;
      if (h !== null && (deep[i] || h > -clear)) for (let e = 0; e < 3; e++) tuck[i * 3 + e] = -m[e] * (h + CHAIN.hem);
    }
    return stay;
  };
  for (const g of cloths) {
    if (band) { if (hi[1] - lo[1] - 2 * far < 2 * CHAIN.band) break; g.stay = await tucked(g); if (g.stay === null) return null; if (g.stay) { g.stay.forEach((x, i) => { if (x && !(kept[i] < x && kept[i])) kept[i] = x; }); grids.push(g); } continue; }
    const up = [];
    for (let i = 0; i < own; i += Math.ceil(own / 400)) { if (++told % 50 === 0 && await off()) return null; const h = height(g, i, CHAIN.under); if (h !== null && h < look) up.push(h); }
    up.sort((a, b) => a - b);
    if (up[up.length >> 1] > -CHAIN.into && up[Math.floor(up.length / 10)] > -look) grids.push(g);
  }
  const rise = new Float32Array(own).fill(Infinity);
  if (band) { go(i => tuck[i]); const near = around(CHAIN.under); for (let i = 0; i < own; i++) { if (i % 500 === 499 && await off()) return null; if (kept[i]) near(i, (o, r) => { if (!kept[o]) rise[o] = Math.min(rise[o], Math.sqrt(r)); }); } }
  const need = new Float32Array(n), N = new Float32Array(n * 3), d = [0, 0, 0];
  const against = async (step = 1) => {
    need.fill(0); N.fill(0);
    for (const g of grids) for (let i = 0; i < n; i += step) {
      if (++told % 500 === 0 && await off()) return false;
      const held = i < own ? kept[i] : between[i - own].reduce((k, q, e) => (e < 3 && kept[q / 3] ? (k ? Math.min(k, kept[q / 3]) : kept[q / 3]) : k), 0);
      if (held && (g.stay || held !== 3)) continue;
      let up = height(g, i, g.stay ? CHAIN.deep : look);
      if (g.stay) {
        const [x, y, z] = m, on = toWay(i) && up !== null && x * m[0] + y * m[1] + z * m[2] > 0.5, under = sunk(g, i);
        up = under ? -under : on ? Math.max(up, 0) : null;
      }
      if (up === null) continue;
      if (clear - up > need[i] || !(N[i * 3] || N[i * 3 + 1] || N[i * 3 + 2])) { need[i] = Math.max(need[i], clear - up); for (let e = 0; e < 3; e++) N[i * 3 + e] = m[e]; }
    }
    return true;
  };
  const gone = [0, 0, 0], last = [0, 0, 0];
  for (let turn = 0, pace = 1; whole && turn < 16; turn++) {
    if (!await against(Math.ceil(n / 1500))) return null;
    let all = 0, deep = 0;
    d.fill(0);
    for (let i = 0; i < n; i++) if (need[i] > 0) { deep = Math.max(deep, need[i]); all += need[i]; for (let e = 0; e < 3; e++) d[e] += need[i] ** 2 * N[i * 3 + e]; }
    if (deep < clear - least) break;
    if (d[0] * last[0] + d[1] * last[1] + d[2] * last[2] < 0) pace /= 2;
    for (let e = 0; e < 3; e++) gone[e] += d[e] = (last[e] = d[e]) / all * pace;
    if (Math.hypot(...d) < 5e-5 || Math.hypot(...gone) > CHAIN.whole) break;
    go(i => d[i % 3]);
  }
  for (let turn = 0; turn < turns; turn++) {
    if (!await against()) return null;
    if (!need.some(x => x > (turn ? clear - least : 0))) break;
    between.forEach((q, k) => { const i = own + k; if (need[i] > 0) for (let e = 0; e < 3; e++) { const o = q[e] / 3; if (need[i] > need[o]) { need[o] = need[i]; for (let x = 0; x < 3; x++) N[q[e] + x] = N[i * 3 + x]; } } });
    const top = need.slice(0, own), by = new Float32Array(own * 3);
    for (let i = 0; i < own; i++) { if (i % 500 === 499 && await off()) return null; if (need[i] > 0) round(i, o => { if (need[i] > top[o] && kept[o] === kept[i]) top[o] = need[i]; }); }
    for (let i = 0; i < own; i++) {
      if (i % 500 === 499 && await off()) return null;
      let up = 0, all = 0;
      d.fill(0);
      round(i, (o, r) => { if (kept[o] !== kept[i]) return; const w = (1 - r / reach) ** 2; up += w * top[o]; all += w; for (let e = 0; e < 3; e++) d[e] += w * N[o * 3 + e]; });
      const l = Math.hypot(...d);
      if (up > all * 1e-5 && l > 0) for (let e = 0; e < 3; e++) by[i * 3 + e] = d[e] / l * up / all;
      const far = Math.hypot(...[0, 1, 2].map(e => way[i * 3 + e] + by[i * 3 + e]));
      if (far > rise[i]) for (let e = 0; e < 3; e++) by[i * 3 + e] = (way[i * 3 + e] + by[i * 3 + e]) * rise[i] / far - way[i * 3 + e];
    }
    go(i => by[i]);
  }
  const v = new THREE.Vector3(), back = new THREE.Matrix3();
  return list.map((s, k) => {
    const by = new Float32Array(s.count * 3);
    let some = false;
    for (let i = 0; i < s.count; i++) {
      const at = (from[k] + i) * 3;
      if (!(way[at] || way[at + 1] || way[at + 2])) continue;
      s.at(i, T); back.fromArray(T);
      if (!(Math.abs(back.determinant()) > 1e-18)) continue;
      v.fromArray(way, at).applyMatrix3(back.invert()).toArray(by, i * 3); some = true;
    }
    return some ? by : null;
  });
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function stood(THREE, o, pos = o.geometry.getAttribute('position')) {
  const place = (i, T, out, k) => { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); for (let e = 0; e < 3; e++) out[k + e] = T[e] * x + T[e + 3] * y + T[e + 6] * z + T[e + 9]; };
  if (!o.isSkinnedMesh) { const m = o.matrixWorld.elements.filter((x, i) => i % 4 < 3); return {count: pos.count, at(i, T, out, k) { T.set(m); if (out) place(i, T, out, k); }}; }
  const {bones, boneInverses} = o.skeleton, J = o.geometry.getAttribute('skinIndex'), W = o.geometry.getAttribute('skinWeight'), B = new Float64Array(bones.length * 12), M = new THREE.Matrix4(), home = new THREE.Matrix4().multiplyMatrices(o.matrixWorld, o.bindMatrixInverse);
  bones.forEach((b, i) => { const m = M.multiplyMatrices(b.matrixWorld, boneInverses[i]).premultiply(home).multiply(o.bindMatrix).elements; for (let c = 0, k = i * 12; c < 16; c += 4) for (let r = 0; r < 3; r++) B[k++] = m[c + r]; });
  return {count: pos.count, at(i, T, out, k) {
    T.fill(0);
    for (let j = 0; j < 4; j++) { const w = W.getComponent(i, j); if (w) for (let e = 0, b = J.getComponent(i, j) * 12; e < 12; e++) T[e] += w * B[b + e]; }
    if (out) place(i, T, out, k);
  }};
}
function footOn(out, x, y, z, Q, [A, B, C]) {
  const ax = Q[A], ay = Q[A + 1], az = Q[A + 2], abx = Q[B] - ax, aby = Q[B + 1] - ay, abz = Q[B + 2] - az, acx = Q[C] - ax, acy = Q[C + 1] - ay, acz = Q[C + 2] - az;
  const apx = x - ax, apy = y - ay, apz = z - az, d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  const bpx = apx - abx, bpy = apy - aby, bpz = apz - abz, d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  const cpx = apx - acx, cpy = apy - acy, cpz = apz - acz, d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  const va = d3 * d6 - d5 * d4, vb = d5 * d2 - d1 * d6, vc = d1 * d4 - d3 * d2;
  let s, t;
  if (d1 <= 0 && d2 <= 0) s = t = 0;
  else if (d3 >= 0 && d4 <= d3) { s = 1; t = 0; }
  else if (d6 >= 0 && d5 <= d6) { s = 0; t = 1; }
  else if (vc <= 0 && d1 >= 0 && d3 <= 0) { s = d1 / (d1 - d3 || 1); t = 0; }
  else if (vb <= 0 && d2 >= 0 && d6 <= 0) { s = 0; t = d2 / (d2 - d6 || 1); }
  else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { t = (d4 - d3) / (d4 - d3 + d5 - d6 || 1); s = 1 - t; }
  else { const k = 1 / (va + vb + vc || 1); s = vb * k; t = vc * k; }
  out[1] = s; out[2] = t;
  return out[0] = (apx - abx * s - acx * t) ** 2 + (apy - aby * s - acy * t) ** 2 + (apz - abz * s - acz * t) ** 2;
}

function near(D, B, {box, size: [nx, ny, nz], cell}, pts, i, reach) {
  const x = (pts[i] - box[0]) / cell, y = (pts[i + 1] - box[1]) / cell, z = (pts[i + 2] - box[2]) / cell, u = pts[i + 3], v = pts[i + 4], w = pts[i + 5];
  const x0 = Math.max(0, Math.ceil(x - reach)), x1 = Math.min(nx - 1, Math.floor(x + reach)), y0 = Math.max(0, Math.ceil(y - reach)), y1 = Math.min(ny - 1, Math.floor(y + reach)), z0 = Math.max(0, Math.ceil(z - reach)), z1 = Math.min(nz - 1, Math.floor(z + reach));
  for (let k = z0; k <= z1; k++) for (let j = y0; j <= y1; j++) for (let h = x0, at = (k * ny + j) * nx + x0; h <= x1; h++, at++) {
    const dx = h - x, dy = j - y, dz = k - z, e = dx * dx + dy * dy + dz * dz;
    if (e < B[at]) { B[at] = e; D[at] = (dx * u + dy * v + dz * w) * cell; }
  }
}

async function even(D, B, {size: [nx, ny, nz]}, yieldFn) {
  const all = nx * ny * nz;
  for (const s of [1, nx, nx * ny]) {
    for (let at = s; at < all - s; at++) B[at] = (D[at - s] + 2 * D[at] + D[at + s]) / 4;
    for (let at = s; at < all - s; at++) D[at] = B[at];
    await yieldFn();
  }
}

function shapeOf(D, {box, size, cell}) {
  const [nx, ny, nz] = size, row = nx, page = nx * ny, n = new Float32Array(3);
  const at = (x, y, z) => {
    const fx = (x - box[0]) / cell, fy = (y - box[1]) / cell, fz = (z - box[2]) / cell, i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
    if (i < 0 || j < 0 || k < 0 || i >= nx - 1 || j >= ny - 1 || k >= nz - 1) { n[0] = n[1] = n[2] = 0; return Infinity; }
    const a = fx - i, b = fy - j, c = fz - k, o = k * page + j * row + i;
    const p000 = D[o], p100 = D[o + 1], p010 = D[o + row], p110 = D[o + row + 1], p001 = D[o + page], p101 = D[o + page + 1], p011 = D[o + page + row], p111 = D[o + page + row + 1];
    const y00 = p000 + (p100 - p000) * a, y10 = p010 + (p110 - p010) * a, y01 = p001 + (p101 - p001) * a, y11 = p011 + (p111 - p011) * a, z0 = y00 + (y10 - y00) * b, z1 = y01 + (y11 - y01) * b;
    const gx = ((p100 - p000) * (1 - b) + (p110 - p010) * b) * (1 - c) + ((p101 - p001) * (1 - b) + (p111 - p011) * b) * c, gy = (y10 - y00) * (1 - c) + (y11 - y01) * c, gz = z1 - z0, l = Math.hypot(gx, gy, gz) || 1;
    n[0] = gx / l; n[1] = gy / l; n[2] = gz / l;
    return z0 + (z1 - z0) * c;
  };
  return {at, n, D, box, size, cell};
}

const smooth = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

export function settleHair(strands, head, {fall = true, root = FIT.root, under = 0.001} = {}) {
  const fell = fall ? letDown(strands, head) : 0;
  let inside = 0, U = new Float32Array(96);
  for (const {p, r} of strands) {
    const n = p.length / 3, low = FIT.low + FIT.spread * r;
    if (U.length < p.length) U = new Float32Array(p.length * 2);
    for (let turn = 0; turn < 3; turn++) {
      let any = false, run = 0;
      U.fill(0, 0, p.length);
      for (let i = 1; i < n; i++) {
        const q = i * 3;
        run += Math.hypot(p[q] - p[q - 3], p[q + 1] - p[q - 2], p[q + 2] - p[q - 1]);
        const d = head.at(p[q], p[q + 1], p[q + 2]);
        if (!(d < FIT.top)) continue;
        if (!turn && d < -0.0005 && run > root) inside++;
        const from = -under + (low + under) * smooth(run / root), room = FIT.top - from, by = (turn ? from : from + room * Math.exp((d - FIT.top) / room)) - d;
        if (by < 1e-5) continue;
        U[q] = head.n[0] * by; U[q + 1] = head.n[1] * by; U[q + 2] = head.n[2] * by;
        any = true;
      }
      if (!any) break;
      for (let i = n - 1; i > 0; i--) {
        const q = i * 3, z = Math.min(n - 1, i + 1) * 3;
        for (let a = 0; a < 3; a++) p[q + a] += turn < 2 ? U[q + a] * 0.6 + (U[q - 3 + a] + U[z + a]) * 0.2 : U[q + a];
      }
    }
  }
  return {in: inside, fell};
}

export function letDown(strands, head) {
  const loose = [];
  for (const s of strands) { const k = floats(s.p, head); if (k >= 0) loose.push([s, k]); }
  if (!loose.length || loose.length > Math.max(12, strands.length * FIT.share)) return 0;
  for (const [s, k] of loose) drop(s.p, k);
  return loose.length;
}

function floats(p, head) {
  const n = p.length / 3;
  let k = 0, run = 0;
  for (let i = 0; i < n; i++) { const d = head.at(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); if (d < 0.02) k = i; }
  for (let i = k + 1; i < n; i++) run += Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2], p[i * 3 + 2] - p[i * 3 - 1]);
  if (run < FIT.loose) return -1;
  const e = (n - 1) * 3, dx = p[e] - p[k * 3], dy = p[e + 1] - p[k * 3 + 1], dz = p[e + 2] - p[k * 3 + 2], l = Math.hypot(dx, dy, dz) || 1;
  if (dy / l < -0.72) return -1;
  return head.at(p[e], p[e + 1], p[e + 2]) > FIT.clear ? k : -1;
}

function drop(p, k) {
  const n = p.length / 3, o = k * 3, e = (n - 1) * 3, ox = p[o], oy = p[o + 1], oz = p[o + 2];
  const dx = p[e] - ox, dy = p[e + 1] - oy, dz = p[e + 2] - oz, flat = Math.hypot(dx, dz) || 1e-6, l = Math.hypot(flat, dy);
  const ax = dz / flat, az = -dx / flat, now = Math.acos(Math.max(-1, Math.min(1, -dy / l))), turn = Math.max(0, now - 0.16);
  let run = 0, total = 0;
  for (let i = k + 1; i < n; i++) total += Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2], p[i * 3 + 2] - p[i * 3 - 1]);
  const src = p.slice(), way = [0, 0, 0];
  for (let i = k + 1; i < n; i++) {
    const q = i * 3;
    way[0] = src[q] - src[q - 3]; way[1] = src[q + 1] - src[q - 2]; way[2] = src[q + 2] - src[q - 1];
    run += Math.hypot(way[0], way[1], way[2]);
    const a = turn * smooth(run / (total * 0.35)), c = Math.cos(a), s = Math.sin(a), dot = (ax * way[0] + az * way[2]) * (1 - c);
    p[q] = p[q - 3] + way[0] * c - az * way[1] * s + ax * dot;
    p[q + 1] = p[q - 2] + way[1] * c + (az * way[0] - ax * way[2]) * s;
    p[q + 2] = p[q - 1] + way[2] * c + ax * way[1] * s + az * dot;
  }
}

let was = new Float32Array(192);
export function drape(p, body, below, r = 0.5) {
  const n = p.length / 3, low = 0.0015 + 0.006 * r;
  let k = 1;
  while (k < n && p[k * 3 + 1] > below) k++;
  if (k > n - 2) return false;
  if (was.length < p.length) was = new Float32Array(p.length * 2);
  was.set(p);
  const long = i => Math.hypot(was[i * 3] - was[i * 3 - 3], was[i * 3 + 1] - was[i * 3 - 2], was[i * 3 + 2] - was[i * 3 - 1]);
  let turned = 0, run = 0;
  for (let i = k; i < n; i++) {
    const q = i * 3, l = long(i);
    let x = was[q] - was[q - 3], y = was[q + 1] - was[q - 2], z = was[q + 2] - was[q - 1], j = i, far = l;
    run += l;
    while (j < n - 1 && far < FIT.ahead) far += long(++j);
    const cx = was[j * 3] - was[q - 3], cy = was[j * 3 + 1] - was[q - 2], cz = was[j * 3 + 2] - was[q - 1], c = Math.hypot(cx, cy, cz) || 1e-6, flat = Math.hypot(cx, cz);
    const free = smooth((body.at(p[q - 3], p[q - 2], p[q - 1]) - 0.008) / 0.02), lean = Math.acos(Math.max(-1, Math.min(1, -cy / c)));
    turned += (Math.max(0, lean - FIT.lean - 2.5 * (1 - c / Math.max(c, far))) * free * smooth(run / 0.05) - turned) * Math.min(1, l / 0.02);
    if (turned > 0.002 && flat > 1e-6) {
      const ax = cz / flat, az = -cx / flat, co = Math.cos(turned), si = Math.sin(turned), dot = (ax * x + az * z) * (1 - co), X = x, Y = y, Z = z;
      x = X * co - az * Y * si + ax * dot; y = Y * co + (az * X - ax * Z) * si; z = Z * co + ax * Y * si + az * dot;
    }
    for (let turn = 0; turn < 2; turn++) {
      const d = body.at(p[q - 3] + x, p[q - 2] + y, p[q - 1] + z);
      if (!(d < low)) break;
      const by = low - Math.max(d, -0.02);
      x += body.n[0] * by; y += body.n[1] * by; z += body.n[2] * by;
      const s = l / (Math.hypot(x, y, z) || 1);
      x *= s; y *= s; z *= s;
    }
    p[q] = p[q - 3] + x; p[q + 1] = p[q - 2] + y; p[q + 2] = p[q - 1] + z;
  }
  return true;
}

function finer(p, times) {
  const n = p.length / 3, out = new Float32Array(((n - 1) * times + 1) * 3);
  for (let i = 0, o = 0; i < n - 1; i++) for (let k = 0; k < times; k++) {
    const t = k / times, tt = t * t, ttt = tt * t;
    for (let a = 0; a < 3; a++) {
      const b = p[i * 3 + a], c = p[i * 3 + 3 + a], l = i ? p[i * 3 - 3 + a] : 2 * b - c, r = i + 2 < n ? p[i * 3 + 6 + a] : 2 * c - b;
      out[o++] = 0.5 * (2 * b + (c - l) * t + (2 * l - 5 * b + 4 * c - r) * tt + (3 * b - l - 3 * c + r) * ttt);
    }
  }
  for (let a = 0; a < 3; a++) out[out.length - 3 + a] = p[(n - 1) * 3 + a];
  return out;
}

export function write(THREE, o, every, times, back) {
  const mine = every.filter(({p}) => { let sum = 0; for (let i = 0; i < p.length; i++) sum += p[i]; return Number.isFinite(sum); });
  const g = o.geometry, col = g.getAttribute('color'), size = col?.itemSize || 0, n = mine.reduce((a, s) => a + s.p.length / 3, 0), v = new THREE.Vector3();
  const a = new Float32Array(n * 3), c = size ? new Float32Array(n * size) : null, ix = new Uint32Array((n - mine.length) * 2);
  let i = 0, q = 0;
  for (const {at, p} of mine) for (let k = 0; k < p.length / 3; k++, i++) {
    v.fromArray(p, k * 3).applyMatrix4(back).toArray(a, i * 3);
    if (k) { ix[q++] = i - 1; ix[q++] = i; }
    if (!c) continue;
    const h = Math.floor(k / times), t = k / times - h, x = at[h], y = at[Math.min(at.length - 1, h + 1)];
    for (let e = 0; e < size; e++) { const l = col.getComponent(x, e); c[i * size + e] = l + (col.getComponent(y, e) - l) * t; }
  }
  const next = new THREE.BufferGeometry();
  next.setAttribute('position', new THREE.BufferAttribute(a, 3));
  if (c) next.setAttribute('color', new THREE.BufferAttribute(c, size));
  next.setIndex(new THREE.BufferAttribute(ix, 1));
  next.userData = {...g.userData};
  o.geometry = next;
  o.isLineSegments = true;
}

export async function comb(groups, yieldFn = async () => {}) {
  const bend = groups.map(l => {
    let turn = 0, run = 0;
    for (const {p} of l) for (let k = 3; k + 3 < p.length; k += 3) {
      const ax = p[k] - p[k - 3], ay = p[k + 1] - p[k - 2], az = p[k + 2] - p[k - 1], bx = p[k + 3] - p[k], by = p[k + 4] - p[k + 1], bz = p[k + 5] - p[k + 2], a = Math.hypot(ax, ay, az), b = Math.hypot(bx, by, bz);
      if (a * b > 1e-12) { turn += Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by + az * bz) / (a * b)))); run += b; }
    }
    return run ? turn / run : 0;
  });
  const total = groups.reduce((a, l) => a + l.length, 0);
  let n = 0;
  for (let i = 0; i < groups.length; i++) {
    const l = groups[i], rest = groups.map((x, k) => [x, bend[k]]).filter(([x, b], k) => k !== i && x.length && b * COMB.over < bend[i]), all = rest.reduce((a, [x]) => a + x.length, 0);
    if (!l.length || l.length > total * COMB.share || all < total * 0.6 || rest.reduce((a, [x, b]) => a + x.length * b, 0) / all > COMB.straight) continue;
    const roots = new Map(), lines = new Map(), at = s => { let q = lines.get(s); if (!q) lines.set(s, q = spaced(s.p)); return q; };
    const cell = (x, y, z) => ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) | 0, C = COMB.cell;
    for (const [x] of rest) for (const s of x) { const k = cell(Math.floor(s.p[0] / C), Math.floor(s.p[1] / C), Math.floor(s.p[2] / C)), q = roots.get(k); if (q) q.push(s); else roots.set(k, [s]); }
    for (const s of l) {
      const {p} = s, near = [], [cx, cy, cz] = [0, 1, 2].map(e => Math.floor(p[e] / C)), own = spaced(p);
      for (let r = 0; r < 4 && near.length < COMB.near; r++) for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) {
        if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) !== r) continue;
        for (const g of roots.get(cell(cx + x, cy + y, cz + z)) || []) near.push([(g.p[0] - p[0]) ** 2 + (g.p[1] - p[1]) ** 2 + (g.p[2] - p[2]) ** 2, g]);
      }
      if (near.length > COMB.near) { near.sort((a, b) => a[0] - b[0]); near.length = COMB.near; }
      let best = null, least = Infinity;
      for (const [, g] of near) { const q = at(g); let d = 0; for (const k of [4, 8, 12, 16]) d += Math.hypot(q[k * 3] - own[k * 3], q[k * 3 + 1] - own[k * 3 + 1], q[k * 3 + 2] - own[k * 3 + 2]); if (d < least) { least = d; best = q; } }
      if (!best) continue;
      const m = p.length / 3 - 1, o = [p[0] - best[0], p[1] - best[1], p[2] - best[2]], far = Math.min(1, stretch(p) / (stretch(best) || 1));
      for (let k = 1; k <= m; k++) {
        const t = k / m * 16 * far, h = Math.min(15, Math.floor(t)), f = t - h, go = (1 - COMB.keep) * smooth(k / m * 5);
        for (let e = 0; e < 3; e++) { const x = best[h * 3 + e] + (best[h * 3 + 3 + e] - best[h * 3 + e]) * f + o[e]; p[k * 3 + e] += (x - p[k * 3 + e]) * go; }
      }
      if ((++n & 255) === 0) await yieldFn();
    }
  }
  return n;
}
const COMB = Object.freeze({over: 1.7, share: 0.15, straight: 13, cell: 0.004, near: 8, keep: 0.22});
const stretch = p => { const n = p.length; return Math.hypot(p[n - 3] - p[0], p[n - 2] - p[1], p[n - 1] - p[2]); };
function spaced(p) {
  const n = p.length / 3, run = new Float32Array(n), out = new Float32Array(51);
  for (let i = 1; i < n; i++) run[i] = run[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2], p[i * 3 + 2] - p[i * 3 - 1]);
  for (let k = 0, i = 0; k <= 16; k++) {
    const d = run[n - 1] * k / 16;
    while (i < n - 2 && run[i + 1] < d) i++;
    const f = run[i + 1] > run[i] ? Math.min(1, (d - run[i]) / (run[i + 1] - run[i])) : 0;
    for (let e = 0; e < 3; e++) out[k * 3 + e] = p[i * 3 + e] + (p[i * 3 + 3 + e] - p[i * 3 + e]) * f;
  }
  return out;
}

export async function settleLines(THREE, root, lines, head, index, yieldFn = async () => {}, {long: piece = FIT.long, most = 3, wear = null, skin = null} = {}) {
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3(), back = new THREE.Matrix4(), out = {in: 0, fell: 0, points: 0, combed: 0}, all = [], done = [];
  for (const o of lines) {
    const pos = o.geometry?.getAttribute('position'), idx = pos && index(o), segs = idx ? idx.length >> 1 : 0, mine = [];
    if (!segs) continue;
    let from = 0, long = 0;
    for (let s = 1; s <= segs; s++) {
      if (s < segs && idx[s * 2] === idx[s * 2 - 1]) continue;
      const at = new Uint32Array(s - from + 1), p = new Float32Array((s - from + 1) * 3);
      at[0] = idx[from * 2];
      for (let k = from; k < s; k++) at[k - from + 1] = idx[k * 2 + 1];
      for (let k = 0; k < at.length; k++) v.fromBufferAttribute(pos, at[k]).applyMatrix4(o.matrixWorld).toArray(p, k * 3);
      for (let k = 3; k < p.length; k += 3) long += Math.hypot(p[k] - p[k - 3], p[k + 1] - p[k - 2], p[k + 2] - p[k - 1]);
      if (head.at(p[0], p[1], p[2]) > -FIT.deep) mine.push({at, p, r: ((Math.imul(from + 1, 2654435761) >>> 0) % 997) / 997});
      from = s;
    }
    const times = Math.max(1, Math.min(most, Math.ceil(long / segs / piece)));
    if (times > 1) for (const s of mine) s.p = finer(s.p, times);
    for (const s of mine) { all.push(s); out.points += s.p.length / 3; }
    done.push([o, mine, times]);
    await yieldFn();
  }
  const groups = done.map(d => d[1]);
  if (skin) out.full = await fill(groups, skin, yieldFn);
  out.combed = await comb(groups, yieldFn);
  if (wear) Object.assign(out, await wear(groups, head));
  const again = () => { all.length = 0; for (const mine of groups) for (const s of mine) all.push(s); };
  if (wear || skin) again();
  await yieldFn();
  out.fell = letDown(all, head);
  if (out.last) { out.few += out.last(); delete out.last; again(); }
  for (let i = 0; i < all.length; i += 1500) { out.in += settleHair(all.slice(i, i + 1500), head, {fall: false}).in; await yieldFn(); }
  for (const [o, mine, times] of done) {
    write(THREE, o, mine, times, back.copy(o.matrixWorld).invert());
    await yieldFn();
  }
  return out;
}
