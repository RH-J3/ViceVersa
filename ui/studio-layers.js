export const LAY = Object.freeze({
  reach: 0.13,
  step: 0.008, near: 0.007,
  gap: 0.004, thin: 0.0015,
  rim: 0.003,
  least: 0.001, lift: 0.006,
  most: [0.04, 0.055],
  few: [0.03, 0.042], round: [0.04, 0.1], stands: [0.7, 0.95],
  hood: [0.006, 0.015, 0.035, 0.06],
  neck: [0.2, 0.03],
  collar: [0.2, 0.8],
  drawn: [0, 0.04],
  over: 0.016,
  slope: [1.2, 0.5],
  faces: 0.2, like: 0.3,
  beside: [0.008, 0.03],
  below: [0.01, 0.025],
  bits: 0.008,
  bent: 0.26, ease: 0.03,
  whole: 0.1, even: 0.012,
  under: 0.0015,
});
const part = (x, a, b) => { const v = Math.min(1, Math.max(0, (x - a) / (b - a))); return v * v * (3 - 2 * v); };

function boxes(n, cell, span, rim = 0) {
  const to = new Float64Array(6), ends = new Int32Array(n * 6), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    if (!span(i, to)) { ends[i * 6] = 1; ends[i * 6 + 3] = 0; continue; }
    for (let e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], ends[i * 6 + e] = Math.floor(to[e] / cell)); hi[e] = Math.max(hi[e], ends[i * 6 + 3 + e] = Math.floor(to[3 + e] / cell)); }
  }
  if (!(lo[0] <= hi[0])) return {in() {}, near() {}};
  while ((hi[0] - lo[0] + 1 + 2 * rim) * (hi[1] - lo[1] + 1 + 2 * rim) * (hi[2] - lo[2] + 1 + 2 * rim) > 4e6) { cell *= 2; for (let i = 0; i < n; i++) if (ends[i * 6] <= ends[i * 6 + 3]) for (let e = 0; e < 6; e++) ends[i * 6 + e] >>= 1; for (let e = 0; e < 3; e++) { lo[e] >>= 1; hi[e] >>= 1; } }
  const [ox, oy, oz] = lo.map(v => v - rim), [X, Y, Z] = hi.map((v, e) => v - lo[e] + 1 + 2 * rim), all = X * Y * Z, from = new Int32Array(all + 1), YZ = Y * Z;
  const each = on => { for (let i = 0, q = 0; i < n; i++, q += 6) for (let x = ends[q]; x <= ends[q + 3]; x++) for (let y = ends[q + 1]; y <= ends[q + 4]; y++) for (let z = ends[q + 2]; z <= ends[q + 5]; z++) on(((x - ox) * Y + y - oy) * Z + z - oz, i); };
  each(k => { from[k + 1]++; });
  for (let k = 0; k < all; k++) from[k + 1] += from[k];
  const list = new Int32Array(from[all]), next = from.slice();
  each((k, i) => { list[next[k]++] = i; });
  const off = new Uint8Array(rim ? all : 0).fill(rim + 1), by = [1, Z - 1, Z, Z + 1, YZ - Z - 1, YZ - Z, YZ - Z + 1, YZ - 1, YZ, YZ + 1, YZ + Z - 1, YZ + Z, YZ + Z + 1];
  for (let q = 0; q < off.length * 2; q++) {
    const back = q >= all, k = back ? 2 * all - 1 - q : q;
    if (from[k + 1] > from[k]) { off[k] = 0; continue; }
    for (let e = 0; e < 13; e++) { const j = back ? k + by[e] : k - by[e]; if (j >= 0 && j < all && off[j] + 1 < off[k]) off[k] = off[j] + 1; }
  }
  return {
    in(x, y, z, on) {
      const a = Math.floor(x / cell) - ox, b = Math.floor(y / cell) - oy, c = Math.floor(z / cell) - oz;
      if (!(a >= 0 && b >= 0 && c >= 0 && a < X && b < Y && c < Z)) return;
      for (let q = (a * Y + b) * Z + c, e = from[q], l = from[q + 1]; e < l; e++) on(list[e]);
    },
    near(x, y, z, far, on) {
      const a = Math.floor(x / cell) - ox, b = Math.floor(y / cell) - oy, c = Math.floor(z / cell) - oz, u = x / cell - ox - a, v = y / cell - oy - b, w = z / cell - oz - c, edge = Math.min(u, v, w, 1 - u, 1 - v, 1 - w), cc = cell * cell, most = Math.ceil(Math.sqrt(far) / cell);
      const inside = a >= 0 && b >= 0 && c >= 0 && a < X && b < Y && c < Z, gap = (d, s) => (d < 0 ? s - d - 1 : d > 0 ? d - s : 0) ** 2 * cc;
      if (rim && !inside) return;
      for (let r = rim ? off[(a * Y + b) * Z + c] : 0; r <= most && (r < 1 || far > ((r - 1 + edge) * cell) ** 2); r++) for (let i = Math.max(-r, -a); i <= r && a + i < X; i++) {
        const di = gap(i, u); if (di >= far) continue;
        for (let j = Math.max(-r, -b); j <= r && b + j < Y; j++) {
          const dj = di + gap(j, v); if (dj >= far) continue;
          for (let k = -r, go = Math.abs(i) === r || Math.abs(j) === r ? 1 : 2 * r || 1; k <= r; k += go) {
            if (c + k < 0 || c + k >= Z || dj + gap(k, w) >= far) continue;
            for (let q = ((a + i) * Y + b + j) * Z + c + k, e = from[q], l = from[q + 1]; e < l; e++) far = on(list[e]);
          }
        }
      }
    },
  };
}
const about = (P, I, t, to, pad = 0) => { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; for (let e = 0; e < 3; e++) { to[e] = Math.min(P[a + e], P[b + e], P[c + e]) - pad; to[3 + e] = Math.max(P[a + e], P[b + e], P[c + e]) + pad; } return true; };
const alike = (A, i, B, j) => {
  if (!A || !B) return 1;
  const a = i * 5, b = j * 5, m = Math.min, all = A[a] + A[a + 1] + A[a + 2] + A[a + 3] + A[a + 4];
  return !all ? 1 : (m(A[a + 1], B[b + 1]) + m(A[a + 2], B[b + 2]) + m(A[a] + A[a + 3] + A[a + 4], B[b] + B[b + 3] + B[b + 4]) - m(A[a + 3], B[b + 4]) - m(A[a + 4], B[b + 3])) / all;
};
function footOn(out, x, y, z, P, A, B, C) {
  const ax = P[A], ay = P[A + 1], az = P[A + 2], ux = P[B] - ax, uy = P[B + 1] - ay, uz = P[B + 2] - az, vx = P[C] - ax, vy = P[C + 1] - ay, vz = P[C + 2] - az, px = x - ax, py = y - ay, pz = z - az;
  const d1 = ux * px + uy * py + uz * pz, d2 = vx * px + vy * py + vz * pz, uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz;
  const d3 = d1 - uu, d4 = d2 - uv, d5 = d1 - uv, d6 = d2 - vv, va = d3 * d6 - d5 * d4, vb = d5 * d2 - d1 * d6, vc = d1 * d4 - d3 * d2;
  let s, t;
  if (d1 <= 0 && d2 <= 0) s = t = 0;
  else if (d3 >= 0 && d4 <= d3) { s = 1; t = 0; }
  else if (d6 >= 0 && d5 <= d6) { s = 0; t = 1; }
  else if (vc <= 0 && d1 >= 0 && d3 <= 0) { s = d1 / (d1 - d3 || 1); t = 0; }
  else if (vb <= 0 && d2 >= 0 && d6 <= 0) { s = 0; t = d2 / (d2 - d6 || 1); }
  else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { t = (d4 - d3) / (d4 - d3 + d5 - d6 || 1); s = 1 - t; }
  else { const k = 1 / (va + vb + vc || 1); s = vb * k; t = vc * k; }
  out[1] = s; out[2] = t;
  return out[0] = (px - ux * s - vx * t) ** 2 + (py - uy * s - vy * t) ** 2 + (pz - uz * s - vz * t) ** 2;
}

export function ground({P, N, I, A = null}, {reach, like} = LAY, cell = 0.02) {
  const box = boxes(I.length / 3, cell, (t, to) => about(P, I, t * 3, to), Math.ceil(reach / cell)), c = [0, 0, 0];
  return (x, y, z, L, i, out) => {
    let best = reach * reach, t = -1, u = 0, v = 0;
    box.near(x, y, z, best, n => {
      const q = n * 3;
      if (footOn(c, x, y, z, P, I[q] * 3, I[q + 1] * 3, I[q + 2] * 3) < best) {
        const w = 1 - c[1] - c[2];
        if (alike(L, i, A, I[c[1] > c[2] && c[1] > w ? q + 1 : c[2] > w ? q + 2 : q]) > like) { best = c[0]; u = c[1]; v = c[2]; t = q; }
      }
      return best;
    });
    if (t < 0) return false;
    const a = I[t] * 3, b = I[t + 1] * 3, d = I[t + 2] * 3, w = 1 - u - v;
    let l = 0;
    for (let e = 0; e < 3; e++) { out[e] = P[a + e] * w + P[b + e] * u + P[d + e] * v; out[e + 3] = N[a + e] * w + N[b + e] * u + N[d + e] * v; l += out[e + 3] ** 2; }
    l = Math.sqrt(l) || 1;
    for (let e = 3; e < 6; e++) out[e] /= l;
    out[6] = Math.sqrt(best) * ((x - out[0]) * out[3] + (y - out[1]) * out[4] + (z - out[2]) * out[5] < 0 ? -1 : 1);
    return true;
  };
}

async function measured(P, A, foot, breath) {
  const n = P.length / 3, at = new Float32Array(P.length), way = new Float32Array(P.length), high = new Float32Array(n).fill(NaN), o = new Float64Array(7);
  for (let i = 0; i < n; i++) {
    if (i % 256 === 0) await breath();
    if (!foot(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], A, i, o)) continue;
    for (let e = 0; e < 3; e++) { at[i * 3 + e] = o[e]; way[i * 3 + e] = o[3 + e]; }
    high[i] = o[6];
  }
  return {at, way, high};
}
function outside({P, N, I}, {at, way, high}, {faces, near: pad} = LAY) {
  const n = high.length, out = new Uint8Array(n), c = [0, 0, 0], face = i => N[i * 3] * way[i * 3] + N[i * 3 + 1] * way[i * 3 + 1] + N[i * 3 + 2] * way[i * 3 + 2];
  for (let i = 0; i < n; i++) if (face(i) > faces && !Number.isNaN(high[i])) out[i] = 1;
  const apart = (Q, a, b) => Math.hypot(Q[a * 3] - Q[b * 3], Q[a * 3 + 1] - Q[b * 3 + 1], Q[a * 3 + 2] - Q[b * 3 + 2]), torn = (a, b) => apart(at, a, b) > 2.5 * apart(P, a, b) + 0.015;
  const box = boxes(I.length / 3, 0.015, (t, to) => {
    const a = I[t * 3], b = I[t * 3 + 1], d = I[t * 3 + 2];
    return !Number.isNaN(high[a] + high[b] + high[d]) && face(a) + face(b) + face(d) >= faces * 3 && !torn(a, b) && !torn(b, d) && !torn(d, a) && about(at, I, t * 3, to, pad);
  });
  const beside = (t, x, y, z, wx, wy, wz, far) => {
    const a = I[t], b = I[t + 1], d = I[t + 2];
    if (footOn(c, x, y, z, at, a * 3, b * 3, d * 3) > far) return Infinity;
    const u = c[1], v = c[2], w = 1 - u - v, q = u > v && u > w ? b : v > w ? d : a;
    return way[q * 3] * wx + way[q * 3 + 1] * wy + way[q * 3 + 2] * wz > 0.3 ? c[0] : Infinity;
  };
  const find = (x, y, z, wx, wy, wz, on) => box.in(x, y, z, n => { const t = n * 3; if (beside(t, x, y, z, wx, wy, wz, pad * pad) < Infinity) on(I[t], I[t + 1], I[t + 2], 1 - c[1] - c[2], c[1], c[2]); });
  const nearest = (x, y, z, wx, wy, wz, far, some = null) => {
    let best = null, d = far * far;
    box.near(x, y, z, d, n => { const t = n * 3, l = some && !(some(I[t]) && some(I[t + 1]) && some(I[t + 2])) ? Infinity : beside(t, x, y, z, wx, wy, wz, d); if (l < d || (!best && l <= d)) { d = l; best = [Math.sqrt(l), I[t], I[t + 1], I[t + 2], 1 - c[1] - c[2], c[1], c[2]]; } return d; });
    return best;
  };
  return {find, nearest, out};
}
function ahead({P, N, I, A = null}, {like} = LAY, cell = 0.02, faces = 1) {
  const box = boxes(I.length / 3, cell, (t, to) => about(P, I, t * 3, to)), seen = new Int32Array(I.length / 3).fill(-1);
  let turn = 0;
  return (x, y, z, dx, dy, dz, far, on, L = null, i = 0) => {
    turn++;
    for (let s = 0; s < far + cell / 2; s += cell / 2) box.in(x + dx * s, y + dy * s, z + dz * s, n => {
      if (seen[n] === turn) return;
      seen[n] = turn;
      const t = n * 3, a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const hx = dy * vz - dz * vy, hy = dz * vx - dx * vz, hz = dx * vy - dy * vx, det = ux * hx + uy * hy + uz * hz;
      if (Math.abs(det) < 1e-12) return;
      const sx = x - P[a], sy = y - P[a + 1], sz = z - P[a + 2], u = (sx * hx + sy * hy + sz * hz) / det, qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (dx * qx + dy * qy + dz * qz) / det, l = (vx * qx + vy * qy + vz * qz) / det, w = 1 - u - v;
      if (u < 0 || v < 0 || w < 0 || l < 0 || l > far || !(alike(A, I[u > v && u > w ? t + 1 : v > w ? t + 2 : t], L, i) > like)) return;
      if (((N[a] * w + N[b] * u + N[c] * v) * dx + (N[a + 1] * w + N[b + 1] * u + N[c + 1] * v) * dy + (N[a + 2] * w + N[b + 2] * u + N[c + 2] * v) * dz) * faces > 0) on(I[t], I[t + 1], I[t + 2], w, u, v, l, n);
    });
  };
}
async function laid({P, N, I, A = null}, foot, opt, breath, only = null) {
  const m = await measured(P, A, foot, breath), Q = [], L = A && [], o = new Float64Array(7), l = new Float32Array(5), seen = new Set(), step = opt.step, f = v => Math.floor(v / step) + 512;
  const out = i => N[i * 3] * m.way[i * 3] + N[i * 3 + 1] * m.way[i * 3 + 1] + N[i * 3 + 2] * m.way[i * 3 + 2] >= opt.faces && m.high[i] >= -0.01;
  const far = (i, j) => Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]);
  const once = (x, y, z, a, b, c) => { const k = ((f(x) * 1024 + f(y)) * 1024 + f(z)) * 27 + (Math.round(a) + 1) * 9 + (Math.round(b) + 1) * 3 + Math.round(c) + 1; return !seen.has(k) && !!seen.add(k); };
  for (let t = 0; t < I.length; t += 3) {
    if (t % 1536 === 0) await breath();
    const a = I[t], b = I[t + 1], c = I[t + 2], some = [a, b, c].filter(out);
    if (!some.length || (only && !(only(a) || only(b) || only(c)))) continue;
    for (const i of some) if (once(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N[i * 3], N[i * 3 + 1], N[i * 3 + 2])) { Q.push(m.at[i * 3], m.at[i * 3 + 1], m.at[i * 3 + 2], m.way[i * 3], m.way[i * 3 + 1], m.way[i * 3 + 2], m.high[i]); if (A) for (let e = 0; e < 5; e++) L.push(A[i * 5 + e]); }
    const k = Math.ceil(Math.max(far(a, b), far(b, c), far(c, a)) / step);
    for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) {
      const v = i / k, w = j / k, u = 1 - v - w, mix = (X, n, e) => X[a * n + e] * u + X[b * n + e] * v + X[c * n + e] * w;
      if (i === k || j === k || i + j === 0) continue;
      const x = mix(P, 3, 0), y = mix(P, 3, 1), z = mix(P, 3, 2), p = mix(N, 3, 0), q = mix(N, 3, 1), r = mix(N, 3, 2);
      if (!once(x, y, z, p, q, r)) continue;
      if (A) for (let e = 0; e < 5; e++) l[e] = mix(A, 5, e);
      if (foot(x, y, z, A && l, 0, o) && o[6] >= -0.01 && p * o[3] + q * o[4] + r * o[5] >= opt.faces) { Q.push(...o); if (A) L.push(...l); }
    }
  }
  const n = Q.length / 7, top = new Float32Array(n), r = opt.near, box = boxes(n, 0.014, (i, to) => { for (let e = 0; e < 3; e++) { to[e] = Q[i * 7 + e] - r; to[3 + e] = Q[i * 7 + e] + r; } return true; });
  for (let i = 0; i < n; i++) {
    const e = i * 7; let h = Q[e + 6];
    box.in(Q[e], Q[e + 1], Q[e + 2], j => { const g = j * 7; if (Q[g + 6] > h && (Q[g] - Q[e]) ** 2 + (Q[g + 1] - Q[e + 1]) ** 2 + (Q[g + 2] - Q[e + 2]) ** 2 < r * r && Q[g + 3] * Q[e + 3] + Q[g + 4] * Q[e + 4] + Q[g + 5] * Q[e + 5] > opt.faces) h = Q[g + 6]; });
    top[i] = h;
  }
  const front = ahead({P, N, I, A}, opt);
  for (let i = 0; i < n; i++) {
    const e = i * 7, h = Q[e + 6], s = Math.max(h, 0) + 5e-4; let some = false;
    if (top[i] - h < opt.rim) continue;
    if (i % 64 === 0) await breath();
    front(Q[e] + Q[e + 3] * s, Q[e + 1] + Q[e + 4] * s, Q[e + 2] + Q[e + 5] * s, Q[e + 3], Q[e + 4], Q[e + 5], opt.most[1], () => { some = true; }, L, i);
    if (!some) top[i] = h;
  }
  return {Q, L, top, m};
}
function sewn(W, near = 1e-4) {
  const n = W.length / 3, of = new Int32Array(n), had = new Map(), cell = near * 4, f = v => Math.floor(v / cell) + 16384;
  let size = 0;
  for (let i = 0; i < n; i++) {
    const x = W[i * 3], y = W[i * 3 + 1], z = W[i * 3 + 2]; let one = -1;
    for (let a = f(x - near); one < 0 && a <= f(x + near); a++) for (let b = f(y - near); one < 0 && b <= f(y + near); b++) for (let c = f(z - near); one < 0 && c <= f(z + near); c++) for (const j of had.get((a * 32768 + b) * 32768 + c) || []) if (Math.hypot(W[j * 3] - x, W[j * 3 + 1] - y, W[j * 3 + 2] - z) < near) { one = of[j]; break; }
    if (one < 0) { one = size++; const k = (f(x) * 32768 + f(y)) * 32768 + f(z), l = had.get(k); if (l) l.push(i); else had.set(k, [i]); }
    of[i] = one;
  }
  return {of, size};
}

function bits({P, I}, {of, size}, opt) {
  const to = Int32Array.from({length: size}, (_, k) => k), root = k => { while (to[k] !== k) k = to[k] = to[to[k]]; return k; }, wide = new Float32Array(size);
  for (let t = 0; t < I.length; t += 3) { to[root(of[I[t]])] = root(of[I[t + 1]]); to[root(of[I[t + 1]])] = root(of[I[t + 2]]); }
  for (let t = 0; t < I.length; t += 3) wide[root(of[I[t]])] += Math.hypot(...facing(P, I[t] * 3, I[t + 1] * 3, I[t + 2] * 3)) / 2;
  return Int32Array.from(of, k => (wide[root(k)] < opt.bits ? root(k) : -1));
}
const facing = (X, a, b, c) => {
  const ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
};
function away(P, {of, size}, on, most) {
  const out = new Float32Array(size).fill(most), one = new Int32Array(size), list = [];
  for (let i = 0; i < of.length; i++) one[of[i]] = i * 3;
  for (let k = 0; k < size; k++) if (on(k)) list.push(one[k]);
  const box = boxes(list.length, 0.02, (i, to) => { for (let e = 0; e < 3; e++) to[e] = to[3 + e] = P[list[i] + e]; return true; });
  for (let k = 0; k < size; k++) { const q = one[k]; let far = most * most; box.near(P[q], P[q + 1], P[q + 2], far, i => far = Math.min(far, (P[list[i]] - P[q]) ** 2 + (P[list[i] + 1] - P[q + 1]) ** 2 + (P[list[i] + 2] - P[q + 2]) ** 2)); out[k] = Math.sqrt(far); }
  return out;
}
async function hoodIn({P, N, I, A, hood}, {way, high}, one, opt, breath) {
  const {of, size} = one, [over, close, out, least] = opt.hood, hit = ahead({P, N, I, A}, opt), up = new Uint8Array(size), is = new Int8Array(size), share = new Float32Array(size), neck = new Float32Array(size), to = Array.from({length: size}, () => []);
  for (let i = 0; i < of.length; i++) { const k = of[i]; share[k] = Math.max(share[k], (hood[i * 2] + hood[i * 2 + 1]) / 255); neck[k] = Math.max(neck[k], hood[i * 2 + 1] / 255); }
  if (!hood.some((v, i) => i % 2 === 0 && v)) return {stay: away(P, one, k => neck[k] > opt.collar[0], opt.neck[1]).map(d => 1 - part(d, 0, opt.neck[1])), near: null};
  for (let i = 0, q = 0; i < of.length; i++, q += 3) {
    const k = of[i], a = hood[i * 2] / 255, h = high[i], d = h + 0.005; let some = false, more = false;
    if (i % 256 === 0) await breath();
    if (share[k] > 0.9 || (share[k] > 0.5 && (neck[k] > opt.neck[0] || !(h < close) || N[q] * way[q] + N[q + 1] * way[q + 1] + N[q + 2] * way[q + 2] < opt.stands[1]))) { is[k] = 1; continue; }
    if (share[k] < least) { is[k] = -1; continue; }
    if (Number.isNaN(h)) continue;
    hit(P[q] - way[q] * d, P[q + 1] - way[q + 1] * d, P[q + 2] - way[q + 2] * d, way[q], way[q + 1], way[q + 2], d + opt.reach, (a, b, c, u, v, w, l) => { if (l < d - over) some = true; else if (l > d + over) more = true; }, A, i);
    if (some) up[k] = 1;
    if (some ? a > 0.1 : a > 0.3 && h > out && !more) is[k] = 1; else if (is[k] < 1 && (more || h < close)) is[k] = -1;
  }
  let list = []; for (let k = 0; k < size; k++) if (is[k] > 0) list.push(k);
  if (!list.length) return null;
  for (let t = 0; t < I.length; t += 3) for (const [i, j] of [[I[t], I[t + 1]], [I[t + 1], I[t + 2]], [I[t + 2], I[t]]]) {
    const x = of[i], y = of[j]; if (x === y) continue;
    const l = Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]); to[x].push([y, l]); to[y].push([x, l]);
  }
  await breath();
  for (let q = 0; q < list.length; q++) for (const [j] of to[list[q]]) if (up[j] && is[j] < 1 && share[j] >= least) { is[j] = 1; list.push(j); }
  const far = new Float32Array(size).fill(Infinity); list = []; for (let k = 0; k < size; k++) if (is[k]) { far[k] = 0; list.push(k); }
  while (list.length) { const next = []; for (const k of list) for (const [j, l] of to[k]) if (far[k] + l < far[j] - 1e-6) { far[j] = far[k] + l; is[j] = is[k]; next.push(j); } list = next; }
  const rest = new Uint8Array(size); list = []; for (let k = 0; k < size; k++) if (share[k] < least && is[k] < 1) { rest[k] = 1; list.push(k); }
  while (list.length) for (const [j] of to[list.pop()]) if (is[j] < 1 && !rest[j]) { rest[j] = 1; list.push(j); }
  await breath();
  const stay = away(P, one, k => neck[k] > opt.neck[0], opt.neck[1]).map((d, k) => (rest[k] ? 1 - part(d, 0, opt.neck[1]) : 1));
  return {stay, near: away(P, one, k => !rest[k], opt.round[1])};
}

function pressed(shape, m, side, one, covers, down, foot, opt, hood = null) {
  const {P, N, I, A} = shape, {at, way, high} = m, {of, size} = one, H = new Float32Array(size).fill(-Infinity), h = new Float32Array(size), floor = new Float32Array(size), rules = [];
  for (let i = 0; i < of.length; i++) if (high[i] > H[of[i]]) H[of[i]] = high[i];
  const near = hood?.near?.map(d => part(d, ...opt.round)), flat = near && new Float32Array(size).fill(1), [low, much] = opt.most;
  if (near) for (let i = 0; i < of.length; i++) { const k = of[i]; if (near[k] < 1 && !Number.isNaN(high[i])) flat[k] = Math.min(flat[k], Math.max(near[k], part(N[i * 3] * way[i * 3] + N[i * 3 + 1] * way[i * 3 + 1] + N[i * 3 + 2] * way[i * 3 + 2], ...opt.stands))); }
  const goes = (x, y, z, u, v, w, over) => {
    if (!near) return over * (1 - part(over, low, much));
    const by = Math.min(near[x], near[y], near[z]), went = u * (H[x] - h[x]) + v * (H[y] - h[y]) + w * (H[z] - h[z]), all = over + went;
    return Math.min(flat[x], flat[y], flat[z]) * all * (1 - part(all, opt.few[0] + (low - opt.few[0]) * by, opt.few[1] + (much - opt.few[1]) * by)) - went;
  };
  const small = bits(shape, one, opt), tie = new Map(), main = i => seen[of[i]] && small[i] < 0;
  const rule = (a, b, c, u, v, w, over) => {
    if (small[a] >= 0) { const t = tie.get(u > v && u > w ? a : v > w ? b : c); if (t) [, a, b, c, u, v, w] = t; }
    const x = of[a], y = of[b], z = of[c], go = over > 0 && over < much && H[x] + H[y] + H[z] > -Infinity ? goes(x, y, z, u, v, w, over) : 0;
    if (go > 0) rules.push([x, y, z, u, v, w, u * h[x] + v * h[y] + w * h[z] - go, 1 / (u * u + v * v + w * w || 1)]);
    return go > 0;
  };
  h.set(H);
  for (let k = 0; k < size; k++) floor[k] = Math.min(H[k], down);
  const seen = new Uint8Array(size); for (let i = 0; i < of.length; i++) if (side.out[i]) seen[of[i]] = 1;
  const below = (i, far, some) => side.nearest(at[i * 3], at[i * 3 + 1], at[i * 3 + 2], way[i * 3], way[i * 3 + 1], way[i * 3 + 2], far, some);
  for (let i = 0; i < of.length; i++) if (small[i] >= 0 && !Number.isNaN(high[i])) { const t = below(i, opt.beside[1], main); if (t) tie.set(i, t); }
  for (const {Q, top, gap} of covers) for (let i = 0; i < top.length; i++) { const e = i * 7; side.find(Q[e], Q[e + 1], Q[e + 2], Q[e + 3], Q[e + 4], Q[e + 5], (a, b, c, u, v, w) => rule(a, b, c, u, v, w, u * high[a] + v * high[b] + w * high[c] - top[i] + gap)); }
  const had = new Set(), links = [];
  for (let t = 0; t < I.length; t += 3) for (const [i, j] of [[I[t], I[t + 1]], [I[t + 1], I[t + 2]], [I[t + 2], I[t]]]) {
    const [a, b] = P[i * 3 + 1] > P[j * 3 + 1] ? [i, j] : [j, i], x = of[a], y = of[b], k = Math.min(x, y) * size + Math.max(x, y);
    if (x === y || Number.isNaN(high[a] + high[b]) || had.has(k)) continue;
    had.add(k); links.push([x, y, Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]), P[a * 3 + 1]]);
  }
  links.sort((a, b) => b[3] - a[3]);
  const solve = () => {
    for (let r = 0; r < 12; r++) {
      let worst = 0;
      for (const [x, y, z, u, v, w, to, k] of rules) {
        const over = u * h[x] + v * h[y] + w * h[z] - to;
        if (over <= 1e-5) continue;
        worst = Math.max(worst, over);
        h[x] = Math.max(floor[x], h[x] - over * u * k); h[y] = Math.max(floor[y], h[y] - over * v * k); h[z] = Math.max(floor[z], h[z] - over * w * k);
      }
      if (worst < 2e-4) break;
    }
    for (let r = 0; r < 4; r++) {
      let some = false;
      const go = (x, y, l) => { const to = Math.max(floor[y], H[y] - (H[x] - h[x]) + l); if (to < h[y] - 1e-5) { h[y] = to; some = true; } };
      if (r % 2) for (let q = links.length - 1; q >= 0; q--) { const [x, y, l] = links[q]; go(y, x, l * opt.slope[0]); go(x, y, l * opt.slope[1]); } else for (const [x, y, l] of links) { go(x, y, l * opt.slope[1]); go(y, x, l * opt.slope[0]); }
      if (r && !some) break;
    }
  };
  const now = new Float32Array(P.length), L = new Float32Array(5), o = new Float64Array(7), was = H.slice();
  for (let r = 0; ; r++) {
    if (rules.length) solve();
    if (r === 4) break;
    for (let i = 0; i < P.length; i++) { const q = (i / 3) | 0, t = tie.get(q); now[i] = P[i] - (t ? [1, 2, 3].reduce((s, e) => s + t[e + 3] * (H[of[t[e]]] - h[of[t[e]]]) * way[t[e] * 3 + i % 3], 0) : seen[of[q]] ? (H[of[q]] - h[of[q]]) * way[i] : 0); }
    const hit = ahead({...shape, P: now}, opt);
    const up = []; let worst = 0;
    for (const {Q, L: on, top, gap} of covers) for (let i = 0; i < top.length; i++) {
      if (!(top[i] > 0)) continue;
      const e = i * 7, dx = Q[e + 3], dy = Q[e + 4], dz = Q[e + 5], along = q => Math.max(0, way[q * 3] * dx + way[q * 3 + 1] * dy + way[q * 3 + 2] * dz);
      hit(Q[e] + dx * top[i], Q[e + 1] + dy * top[i], Q[e + 2] + dz * top[i], dx, dy, dz, opt.most[1], (a, b, c, u, v, w, far) => { if (rule(a, b, c, u * along(a), v * along(b), w * along(c), far + gap)) worst = Math.max(worst, far); }, on, i);
    }
    if (rules.length && down > 0) for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2], x = of[a], y = of[b], z = of[c];
      if (!side.out[a] || !side.out[b] || !side.out[c] || !(Math.max(was[x] - h[x], was[y] - h[y], was[z] - h[z]) > 2e-4)) continue;
      const far = (i, j) => Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]), k = Math.min(5, Math.ceil(Math.max(far(a, b), far(b, c), far(c, a)) / 0.01));
      let low = 0;
      for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) {
        const v = i / k, w = j / k, u = 1 - v - w, mix = (X, n, e) => X[a * n + e] * u + X[b * n + e] * v + X[c * n + e] * w;
        if (i === k || j === k || i + j === 0) continue;
        if (A) for (let e = 0; e < 5; e++) L[e] = mix(A, 5, e);
        if (!foot(mix(now, 3, 0), mix(now, 3, 1), mix(now, 3, 2), A && L, 0, o) || o[6] >= down) continue;
        const under = down - o[6];
        if (under > low && foot(mix(P, 3, 0), mix(P, 3, 1), mix(P, 3, 2), A && L, 0, o)) low = Math.max(low, Math.min(under, under - down + o[6]));
      }
      if (low > 2e-4) { worst = Math.max(worst, low); up.push([x, y, z, low]); }
    }
    was.set(h);
    for (const [x, y, z, low] of up) for (const q of [x, y, z]) h[q] = floor[q] = Math.min(H[q], Math.max(floor[q], was[q] + low));
    if (worst < 5e-4) break;
  }
  if (!rules.length) return null;
  const to = new Float32Array(size * 3), held = new Uint8Array(size), go = new Float32Array(P.length), along = (i, t) => { for (let e = 0; e < 3; e++) go[i * 3 + e] = t[4] * to[of[t[1]] * 3 + e] + t[5] * to[of[t[2]] * 3 + e] + t[6] * to[of[t[3]] * 3 + e]; };
  for (let i = 0; i < of.length; i++) if (seen[of[i]] && !tie.has(i) && !Number.isNaN(high[i])) for (let e = 0; e < 3; e++) to[of[i] * 3 + e] = (H[of[i]] - h[of[i]]) * way[i * 3 + e];
  for (const [x, y, z, u, v, w] of rules) { if (u > 0.05) held[x] = 1; if (v > 0.05) held[y] = 1; if (w > 0.05) held[z] = 1; }
  eased(shape, m, one, to, held, down, opt);
  for (let i = 0; i < of.length; i++) {
    if (tie.has(i)) continue;
    const t = seen[of[i]] || Number.isNaN(high[i]) ? null : below(i, opt.beside[1], main) || below(i, opt.beside[1]);
    if (t) along(i, t); else for (let e = 0; e < 3; e++) go[i * 3 + e] = to[of[i] * 3 + e];
  }
  const each = new Map(); for (const [i, t] of tie) { along(i, t); if (!each.has(small[i])) each.set(small[i], []); each.get(small[i]).push(i); }
  for (const list of each.values()) {
    if (Math.hypot(...[0, 1, 2].map(e => Math.max(...list.map(i => P[i * 3 + e])) - Math.min(...list.map(i => P[i * 3 + e])))) > opt.even * 2) continue;
    for (let e = 0; e < 3; e++) { const all = list.reduce((s, i) => s + go[i * 3 + e], 0) / list.length; for (const i of list) go[i * 3 + e] = all; }
  }
  if (hood) for (let i = 0; i < go.length; i++) go[i] *= 1 - hood.stay[of[(i / 3) | 0]];
  inside(shape, m, one, main, i => !main(i) && !tie.has(i), go, opt);
  return {go, by: Float32Array.from(of, (_, i) => go[i * 3] * way[i * 3] + go[i * 3 + 1] * way[i * 3 + 1] + go[i * 3 + 2] * way[i * 3 + 2])};
}
function eased({P, I}, {way, high}, {of, size}, to, held, down, opt) {
  const at = new Int32Array(size), next = Array.from({length: size}, () => new Map());
  for (let i = 0; i < of.length; i++) at[of[i]] = i;
  for (let r = 0; r < 3; r++) {
    const now = P.map((v, i) => v - to[of[(i / 3) | 0] * 3 + i % 3]), bad = new Uint8Array(size); let some = false;
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, c] = [I[t], I[t + 1], I[t + 2]], x = of[a], y = of[b], z = of[c];
      if (!r) for (const [i, j, p, q] of [[a, b, x, y], [b, c, y, z], [c, a, z, x]]) if (p !== q) { const l = 1 / (Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]) + 1e-3); next[p].set(q, l); next[q].set(p, l); }
      if (held[x] && held[y] && held[z]) continue;
      const p = facing(P, a * 3, b * 3, c * 3), q = facing(now, a * 3, b * 3, c * 3), d = p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
      if (d < opt.bent * Math.hypot(...p) * Math.hypot(...q) && Math.hypot(...p) > 2e-6) { bad[x] = bad[y] = bad[z] = 1; some = true; }
    }
    if (!some) return;
    const near = away(P, {of, size}, k => bad[k], opt.ease), zone = [], own = to.slice(); for (let k = 0; k < size; k++) if (near[k] < opt.ease && !held[k]) zone.push(k);
    for (let n = 0; n < 24; n++) for (const k of zone) {
      let l = 0; const v = [0, 0, 0], s = 1 - part(near[k], 0, opt.ease), i = at[k] * 3;
      for (const [j, w] of next[k]) { l += w; for (let e = 0; e < 3; e++) v[e] += w * to[j * 3 + e]; }
      if (!l) continue;
      for (let e = 0; e < 3; e++) v[e] = own[k * 3 + e] * (1 - s) + v[e] / l * s;
      const deep = v[0] * way[i] + v[1] * way[i + 1] + v[2] * way[i + 2], most = Number.isNaN(high[at[k]]) ? Infinity : Math.max(0, high[at[k]] - down); if (deep > most) for (let e = 0; e < 3; e++) v[e] -= (deep - most) * way[i + e];
      for (let e = 0; e < 3; e++) to[k * 3 + e] = v[e];
    }
  }
}
function inside({P, N, I, A}, {way, high}, {of}, looks, lines, go, opt) {
  const ends = [], far = opt.beside[1], went = i => go[i * 3] ** 2 + go[i * 3 + 1] ** 2 + go[i * 3 + 2] ** 2;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2]; if (!looks(a) || !looks(b) || !looks(c) || !(Math.max(went(a), went(b), went(c)) > 2.5e-7)) continue;
    for (const [u, v, w] of [[1 / 3, 1 / 3, 1 / 3], [0.8, 0.1, 0.1], [0.1, 0.8, 0.1], [0.1, 0.1, 0.8], [0.48, 0.48, 0.04], [0.04, 0.48, 0.48], [0.48, 0.04, 0.48]]) ends.push([a, b, c, u, v, w]);
  }
  if (!ends.length) return;
  const at = Q => ends.map(([a, b, c, u, v, w]) => [0, 1, 2].map(e => Q[a * 3 + e] * u + Q[b * 3 + e] * v + Q[c * 3 + e] * w)), dirs = at(way).map(d => { const l = Math.hypot(...d) || 1; return d.map(v => v / l); });
  const before = ahead({P, N, I, A}, opt, 0.02, -1), was = new Set(), n = I.length / 3;
  at(P).forEach(([x, y, z], i) => before(x, y, z, ...dirs[i], far, (a, b, c, u, v, w, l, t) => was.add(i * n + t), A, ends[i][0]));
  const added = new Float32Array(of.length);
  for (let r = 0; r < 4; r++) {
    const now = P.map((v, i) => v - go[i]), hit = ahead({P: now, N, I, A}, opt, 0.02, -1), more = new Float32Array(of.length); let some = false;
    at(now).forEach(([x, y, z], i) => hit(x, y, z, ...dirs[i], far, (a, b, c, u, v, w, l, t) => {
      if (was.has(i * n + t)) return;
      const in3 = [[a, u], [b, v], [c, w]].filter(([k]) => lines(k) && !Number.isNaN(high[k])), all = in3.reduce((s, [, v]) => s + v * v, 0); if (!(all > 0.01)) return;
      for (const [k, v] of in3) { more[k] = Math.max(more[k], (l + 5e-4) * v / all); some = true; }
    }, A, ends[i][0]));
    if (!some) break;
    const all = new Float32Array(of.length); for (let i = 0; i < of.length; i++) all[of[i]] = Math.max(all[of[i]], more[i]);
    for (let i = 0; i < of.length; i++) {
      const q = i * 3, room = high[i] - go[q] * way[q] - go[q + 1] * way[q + 1] - go[q + 2] * way[q + 2], more = Math.min(all[of[i]], far - added[i], Math.max(room, 0)); if (!(more > 0)) continue;
      added[i] += more; for (let e = 0; e < 3; e++) go[q + e] += more * way[q + e];
    }
  }
}
export function turned(P, Q, N, I, {of, size}) {
  const was = new Float32Array(size * 3), now = new Float32Array(size * 3), out = Float32Array.from(N);
  const add = (to, X, a, b, c) => { const [x, y, z] = facing(X, a, b, c); for (const i of [a, b, c]) { const k = of[i / 3] * 3; to[k] += x; to[k + 1] += y; to[k + 2] += z; } };
  const moved = new Uint8Array(size);
  for (let i = 0; i < of.length; i++) if (P[i * 3] !== Q[i * 3] || P[i * 3 + 1] !== Q[i * 3 + 1] || P[i * 3 + 2] !== Q[i * 3 + 2]) moved[of[i]] = 1;
  for (let t = 0; t < I.length; t += 3) { add(was, P, I[t] * 3, I[t + 1] * 3, I[t + 2] * 3); add(now, Q, I[t] * 3, I[t + 1] * 3, I[t + 2] * 3); if (moved[of[I[t]]] || moved[of[I[t + 1]]] || moved[of[I[t + 2]]]) for (let e = 0; e < 3; e++) moved[of[I[t + e]]] |= 2; }
  for (let i = 0; i < of.length; i++) {
    const k = of[i] * 3; if (!moved[of[i]]) continue;
    const a = Math.hypot(was[k], was[k + 1], was[k + 2]), b = Math.hypot(now[k], now[k + 1], now[k + 2]); if (!a || !b) continue;
    const s = was[k] * N[i * 3] + was[k + 1] * N[i * 3 + 1] + was[k + 2] * N[i * 3 + 2] < 0 ? -1 : 1; let l = 0;
    for (let e = 0; e < 3; e++) { out[i * 3 + e] += s * (now[k + e] / b - was[k + e] / a); l += out[i * 3 + e] ** 2; }
    l = Math.sqrt(l) || 1; for (let e = 0; e < 3; e++) out[i * 3 + e] /= l;
  }
  return out;
}
function carried({P, laid}, m, cloths, opt) {
  const n = P.length / 3, by = new Float32Array(P.length), seen = new Uint8Array(n).fill(1), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], best = new Float32Array(n).fill(-Infinity), on = [];
  let some = 0;
  for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
  for (const c of cloths) {
    const under = new Uint8Array(n), go = [], along = (i, k, a, b, d, u, v, w) => { for (let e = 0; e < 3; e++) by[i * 3 + e] = k * (u * c.move[a * 3 + e] + v * c.move[b * 3 + e] + w * c.move[d * 3 + e]); }, over = new Map();
    let lies = 0, hid = 0;
    for (let i = 0, q = 0; i < n; i++, q += 3) {
      if (Number.isNaN(m.high[i])) continue;
      const x = m.way[q], y = m.way[q + 1], z = m.way[q + 2];
      if (laid) c.was(P[q], P[q + 1], P[q + 2], x, y, z, opt.beside[1], (a, b, d, u, v, w, l) => { if (l > opt.under && !(over.get(i)?.[6] > l)) { under[i] = 1; over.set(i, [a, b, d, u, v, w, l]); } });
      if (under[i]) { hid++; continue; }
      const t = c.side.nearest(m.at[q], m.at[q + 1], m.at[q + 2], x, y, z, opt.beside[1]);
      if (!t) continue;
      const h = t[4] * c.before[t[1]] + t[5] * c.before[t[2]] + t[6] * c.before[t[3]], k = (1 - part(t[0], ...opt.beside)) * (laid ? 1 : 1 - part(h - m.high[i], ...opt.below));
      if (k === 1 && m.high[i] - h < opt.below[0]) lies++;
      if (k > 0) go.push([i, t, h, k]);
    }
    if (hid > lies) continue;
    on.push(c);
    for (const [i, t] of over) { seen[i] = 0; along(i, 1, ...t); }
    for (const [i, t, h, k] of go) {
      if (h <= best[i]) continue;
      if (best[i] === -Infinity) some++;
      best[i] = h;
      if (seen[i]) along(i, k, ...t.slice(1));
    }
  }
  if (!some) return null;
  if (Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) < opt.whole) {
    const all = [0, 0, 0];
    for (let i = 0; i < by.length; i++) all[i % 3] += by[i] / some;
    return {by: by.map((_, i) => all[i % 3]), seen, on};
  }
  const box = new Map(), on8 = lattice(P, opt.even), out = new Float32Array(P.length);
  for (let i = 0; i < n; i++) on8(i, (k, w) => { let l = box.get(k); if (!l) box.set(k, l = [0, 0, 0, 0]); for (let e = 0; e < 3; e++) l[e] += w * by[i * 3 + e]; l[3] += w; });
  for (let i = 0; i < n; i++) {
    const v = [0, 0, 0]; on8(i, (k, w) => { const l = box.get(k); for (let e = 0; e < 3; e++) v[e] += w * l[e] / l[3]; });
    let own = 0, now = 0; for (let e = 0; e < 3; e++) { own += by[i * 3 + e] * m.way[i * 3 + e]; now += v[e] * m.way[i * 3 + e]; }
    for (let e = 0; e < 3; e++) out[i * 3 + e] = v[e] + Math.max(0, own - now) * m.way[i * 3 + e];
  }
  return {by: out, seen, on};
}
const lattice = (P, cell) => (i, on) => {
  const g = [0, 1, 2].map(e => P[i * 3 + e] / cell + 512), f = g.map(Math.floor);
  for (let c = 0; c < 8; c++) { const s = [c & 1, c >> 1 & 1, c >> 2]; on(((f[0] + s[0]) * 2048 + f[1] + s[1]) * 2048 + f[2] + s[2], s.reduce((p, v, e) => p * (v ? g[e] - f[e] : 1 - g[e] + f[e]), 1)); }
};
export function outward({P, N, A = null}, foot, cell = 0.02) {
  const n = P.length / 3, D = Float32Array.from(N), o = new Float64Array(7), on8 = lattice(P, cell), box = new Map(), sum = [], at = new Int32Array(n * 8), share = new Float32Array(n * 8);
  let c = 0;
  for (let i = 0, q = 0; i < n; i++, q += 3) {
    if (foot?.(P[q], P[q + 1], P[q + 2], A, i, o)) { const d = N[q] * o[3] + N[q + 1] * o[4] + N[q + 2] * o[5]; if (d < 0) for (let e = 0; e < 3; e++) D[q + e] -= 2 * d * o[3 + e]; }
    on8(i, (k, w) => { let b = box.get(k); if (b === undefined) { box.set(k, b = sum.length); sum.push(0, 0, 0, 0); } at[c] = b; share[c++] = w; for (let e = 0; e < 3; e++) sum[b + e] += w * D[q + e]; sum[b + 3] += w; });
  }
  c = 0;
  for (let q = 0; q < P.length; q += 3) {
    const v = [0, 0, 0, 0]; for (let j = 0; j < 8; j++, c++) for (let e = 0; e < 4; e++) v[e] += share[c] * sum[at[c] + e];
    const long = Math.hypot(v[0], v[1], v[2]), k = long && part(long / v[3], 0.3, 0.6); let l = 0;
    for (let e = 0; e < 3; e++) { D[q + e] = D[q + e] * (1 - k) + (k && v[e] / long * k); l += D[q + e] ** 2; }
    l = Math.sqrt(l) || 1; for (let e = 0; e < 3; e++) D[q + e] /= l;
  }
  return D;
}
function freed({I}, P, seen, {at, way}, now, opt) {
  const need = new Float32Array(seen.length), ask = (x, y, z, a, b, c) => { let most = 0; for (const hit of now) hit(x, y, z, a, b, c, opt.below[0], (i, j, k, u, v, w, l) => { most = Math.max(most, l); }); return most && most + opt.least; };
  let some = 0;
  for (let i = 0, q = 0; i < need.length; i++, q += 3) if (seen[i] && way[q] + way[q + 1] + way[q + 2]) some = Math.max(some, need[i] = ask(P[q], P[q + 1], P[q + 2], way[q], way[q + 1], way[q + 2]));
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2]; if (!seen[a] || !seen[b] || !seen[c]) continue;
    const far = (i, j) => Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]), k = Math.min(8, Math.ceil(Math.max(far(a, b), far(b, c), far(c, a)) / 0.004));
    for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) {
      if (i === k || j === k || i + j === 0) continue;
      const v = i / k, w = j / k, u = 1 - v - w, mix = (X, e) => X[a * 3 + e] * u + X[b * 3 + e] * v + X[c * 3 + e] * w, l = ask(mix(P, 0), mix(P, 1), mix(P, 2), mix(way, 0), mix(way, 1), mix(way, 2));
      if (l) { some = Math.max(some, l); for (const q of [a, b, c]) need[q] = Math.max(need[q], l); }
    }
  }
  if (!some) return null;
  const box = new Map(), on8 = lattice(at, opt.even);
  for (let i = 0; i < need.length; i++) if (need[i]) on8(i, k => { box.set(k, Math.max(box.get(k) || 0, need[i])); });
  return P.map((v, q) => { let l = 0; if (q % 3 === 0) { on8(q / 3, (k, w) => { l += w * (box.get(k) || 0); }); need[q / 3] = l; } return v + need[(q / 3) | 0] * way[q]; });
}

function lifted({Q, top, m}, under, opt) {
  const need = [], find = (e, on) => { for (const c of under) c.side.find(Q[e], Q[e + 1], Q[e + 2], Q[e + 3], Q[e + 4], Q[e + 5], (a, b, c1, u, v, w) => on(u * c.high[a] + v * c.high[b] + w * c.high[c1])); };
  for (let i = 0; i < top.length; i++) { let h = -Infinity; find(i * 7, v => { h = Math.max(h, v); }); h += opt.thin - top[i]; if (h > 2e-4 && h < opt.most[0]) need.push([i * 7, Math.min(h, opt.lift)]); }
  if (!need.length) return null;
  const [near, far] = opt.beside, out = new Float32Array(m.high.length), box = boxes(need.length, far, (i, to) => { for (let e = 0; e < 3; e++) { to[e] = Q[need[i][0] + e] - far; to[3 + e] = Q[need[i][0] + e] + far; } return true; });
  for (let i = 0; i < out.length; i++) if (!Number.isNaN(m.high[i])) box.in(m.at[i * 3], m.at[i * 3 + 1], m.at[i * 3 + 2], n => {
    const [e, h] = need[n];
    if (h > out[i] && Q[e + 3] * m.way[i * 3] + Q[e + 4] * m.way[i * 3 + 1] + Q[e + 5] * m.way[i * 3 + 2] > opt.faces) out[i] = Math.max(out[i], h * (1 - part(Math.hypot(Q[e] - m.at[i * 3], Q[e + 1] - m.at[i * 3 + 1], Q[e + 2] - m.at[i * 3 + 2]), near, far)));
  });
  return out;
}

export const wornAs = ({userData: u}) => (u.sgGear ? 'gear' : u.sgCloth ? 'cloth' : u.sgOn === 'laid' ? 'laid' : u.sgOn ? 'thing' : '');
export const fits = worn => worn.some(b => b.kind === 'cloth' && worn.some(a => a.kind === 'thing' || (a.kind !== 'thing' && a.deep <= b.deep - LAY.over)));
const LIMB = /^SKEL_([LR])_(UpperArm|Thigh)$/, limbs = new WeakMap();
export function limbsOf(o) {
  const n = o.geometry.attributes.position.count, at = o.isSkinnedMesh && o.geometry.attributes.skinIndex, by = o.geometry.attributes.skinWeight;
  if (!at || !by || !o.skeleton) return new Uint8Array(n * 5);
  if (limbs.has(at)) return limbs.get(at);
  const of = o.skeleton.bones.map(b => { for (let p = b; p; p = p.parent) { const m = LIMB.exec(p.name || ''); if (m) return 1 + (m[2] === 'Thigh' ? 2 : 0) + (m[1] === 'R' ? 1 : 0); } return 0; }), out = new Uint8ClampedArray(n * 5);
  for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) out[i * 5 + of[at.getComponent(i, j)]] += Math.round(by.getComponent(i, j) * 255);
  limbs.set(at, out);
  return out;
}
const HOOD = /_Hood/, NECK = /^SKEL_Neck/;
export function hoodOf(o) {
  const at = o.isSkinnedMesh && o.geometry.attributes.skinIndex, by = o.geometry.attributes.skinWeight; if (!at || !by || !o.skeleton) return null;
  const of = o.skeleton.bones.map(b => { for (let p = b; p; p = p.parent) if (HOOD.test(p.name || '')) return 1; else if (NECK.test(p.name || '')) return 2; return 0; });
  const out = new Uint8ClampedArray(at.count * 2); let some = false;
  for (let i = 0; i < at.count; i++) { const w = [0, 0, 0]; for (let j = 0; j < 4; j++) w[of[at.getComponent(i, j)]] += by.getComponent(i, j); if (w[1] > 0 || w[2] > LAY.collar[1]) some = true; out[i * 2] = Math.round(w[1] * 255); out[i * 2 + 1] = Math.round(w[2] * 255); }
  return some ? out : null;
}
export function joined(each) {
  const n = each.reduce((k, e) => k + e.P.length, 0), out = {P: new Float32Array(n), N: new Float32Array(n), W: new Float32Array(n), A: new Uint8Array(n / 3 * 5), hood: each.some(e => e.hood) ? new Uint8Array(n / 3 * 2) : null, I: new Uint32Array(each.reduce((k, e) => k + e.I.length, 0)), at: []};
  let p = 0, t = 0;
  for (const {P, N, W = P, I, A, hood} of each) {
    out.P.set(P, p); out.N.set(N, p); out.W.set(W, p); out.A.set(A, p / 3 * 5); if (hood) out.hood.set(hood, p / 3 * 2);
    for (let i = 0; i < I.length; i++) out.I[t + i] = I[i] + p / 3;
    out.at.push(p); p += P.length; t += I.length;
  }
  return out;
}

export async function layered(skin, shapes, breath = async () => {}, opt = LAY) {
  const foot = skin.foot || ground(skin, opt), out = shapes.map(() => null), once = new Map(), done = [];
  const order = shapes.map((_, i) => i).sort((a, b) => shapes[a].deep - shapes[b].deep), of = (...k) => order.filter(i => k.includes(shapes[i].kind));
  const ends = shapes.map(({P}) => { const e = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < P.length; i++) { const x = i % 3; if (P[i] < e[x]) e[x] = P[i]; if (P[i] > e[3 + x]) e[3 + x] = P[i]; } return e; });
  const close = (i, j) => [0, 1, 2].every(e => ends[i][e] - opt.reach < ends[j][3 + e] && ends[j][e] - opt.reach < ends[i][3 + e]);
  const above = async n => {
    const list = [], {deep} = shapes[n];
    for (const i of of('gear', 'cloth')) if (shapes[i].deep <= deep - opt.over && close(i, n)) { if (!once.has(i)) once.set(i, await laid(shapes[i], foot, opt, breath)); list.push({...once.get(i), gap: opt.gap}); }
    for (const c of done) if (c.by && c.deep < deep - 1e-4 && close(c.n, n)) list.push({...c.laid ||= await laid({...c.shape, P: c.P}, foot, opt, breath, i => c.by[i] > 5e-4), gap: opt.thin});
    return list;
  };
  const press = async (n, P, m, down) => {
    const s = shapes[n], covers = await above(n); if (!covers.length) return null;
    const one = sewn(s.W || s.P), hood = s.hood ? await hoodIn({...s, P}, m, one, opt, breath) : null, stay = hood?.stay;
    const on = stay ? {...m, high: m.high.map((h, i) => (stay[one.of[i]] < 1 ? h : NaN))} : m, side = outside({...s, P}, on, opt), got = pressed({...s, P}, on, side, one, covers, down, foot, opt, hood);
    if (!got && !hood) return null;
    return {by: got?.by || null, one, side, hood: hood?.near ? Float32Array.from(one.of, k => 1 - part(hood.near[k], ...opt.drawn)) : null, P: got ? P.map((v, i) => v - got.go[i]) : P};
  };
  const things = of('thing'), clothes = of('cloth'), carry = [];
  for (const i of clothes) {
    const s = shapes[i], under = things.some(j => close(i, j)); if (!under && !(await above(i)).length) continue;
    const m = await measured(s.P, s.A, foot, breath), got = await press(i, s.P, m, opt.least + opt.thin * clothes.filter(j => shapes[j].deep > s.deep + 1e-4).length), P = got ? got.P : s.P;
    await breath();
    if (got) out[i] = {P, N: got.by ? turned(s.P, P, s.N, s.I, got.one) : s.N, ...(got.hood && {hood: got.hood})};
    done.push({n: i, deep: s.deep, by: got?.by, side: got?.side, high: got?.by && m.high.map((h, q) => h - got.by[q]), shape: s, P});
    if (under) { const from = s.from || s.P, move = P.map((v, q) => v - from[q]), before = m.high.map((h, q) => h - [0, 1, 2].reduce((d, e) => d + (s.P[q * 3 + e] - from[q * 3 + e]) * m.way[q * 3 + e], 0)); carry.push({n: i, deep: s.deep, side: got && !got.hood ? got.side : outside(s, m, opt), was: ahead({...s, P: from}), is: {...s, P}, before, move}); }
  }
  for (const [i, lay] of once) {
    const s = shapes[i], under = done.filter(c => c.by && c.deep >= s.deep + opt.over), go = under.length ? lifted(lay, under, opt) : null, was = out[i] || s;
    await breath();
    if (go) { const P = was.P.map((v, q) => v + go[(q / 3) | 0] * lay.m.way[q]); out[i] = {...out[i], P, N: turned(was.P, P, was.N, s.I, sewn(s.W || s.P))}; }
  }
  for (const i of things) {
    const s = shapes[i], under = carry.filter(c => c.deep > s.deep - 1e-4 && close(c.n, i)), m = await measured(s.P, s.A, foot, breath), go = under.length ? carried(s, m, under, opt) : null;
    let P = go ? s.P.map((v, q) => v + go.by[q]) : s.P;
    await breath();
    if (go) for (let r = 0; r < 3; r++) { const free = freed(s, P, go.seen, m, go.on.map(c => c.now ||= ahead(c.is)), opt); if (!free) break; P = free; await breath(); }
    const got = await press(i, P, go ? await measured(P, s.A, foot, breath) : m, -0.004);
    if (go || got) out[i] = {P: got ? got.P : P, N: s.N};
  }
  return out;
}
