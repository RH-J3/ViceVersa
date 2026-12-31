import * as THREE from 'three';

const PAD = 2, REACH = 2;

function dots({P, n: corners, index, groups, mats}, step, of, put, lo = null, hi = null) {
  const at = index ? index.array : null, total = at ? at.length : corners;
  for (const [from, count, m] of groups?.length ? groups.map(g => [g.start, Math.min(g.count, total - g.start), mats[g.materialIndex]]) : [[0, total, mats[0]]]) {
    if (!m || m.visible === false || !of(m)) continue;
    for (let t = from; t + 2 < from + count; t += 3) {
      const a = (at ? at[t] : t) * 3, b = (at ? at[t + 1] : t + 1) * 3, d = (at ? at[t + 2] : t + 2) * 3;
      if (lo && (P[a] < lo[0] && P[b] < lo[0] && P[d] < lo[0] || P[a] > hi[0] && P[b] > hi[0] && P[d] > hi[0] || P[a + 1] < lo[1] && P[b + 1] < lo[1] && P[d + 1] < lo[1]
        || P[a + 1] > hi[1] && P[b + 1] > hi[1] && P[d + 1] > hi[1] || P[a + 2] < lo[2] && P[b + 2] < lo[2] && P[d + 2] < lo[2] || P[a + 2] > hi[2] && P[b + 2] > hi[2] && P[d + 2] > hi[2])) continue;
      const ax = P[a], ay = P[a + 1], az = P[a + 2], ux = P[b] - ax, uy = P[b + 1] - ay, uz = P[b + 2] - az, vx = P[d] - ax, vy = P[d + 1] - ay, vz = P[d + 2] - az;
      const far = Math.max(Math.abs(ux), Math.abs(uy), Math.abs(uz), Math.abs(vx), Math.abs(vy), Math.abs(vz), Math.abs(ux - vx), Math.abs(uy - vy), Math.abs(uz - vz));
      const n = Math.min(160, Math.ceil(far / step));
      if (n <= 1) { put(ax + (ux + vx) / 3, ay + (uy + vy) / 3, az + (uz + vz) / 3); continue; }
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const p = i / n, q = j / n; put(ax + ux * p + vx * q, ay + uy * p + vy * q, az + uz * p + vz * q); }
    }
  }
}

export async function openness(shapes, {w, h, l}, see = () => false, pause = () => {}) {
  const c = Math.max(0.05, l / 130), nx = Math.ceil(w / c) + PAD * 2, ny = Math.ceil(h / c) + PAD, nz = Math.ceil(l / c) + PAD * 2, N = nx * ny * nz, slab = nx * ny;
  const x0 = -nx * c / 2, z0 = -nz * c / 2, solid = new Uint8Array(N);
  const put = (x, y, z) => {
    const i = Math.floor((x - x0) / c), j = Math.floor(y / c), k = Math.floor((z - z0) / c);
    if (i >= 0 && i < nx && j >= 0 && j < ny && k >= 0 && k < nz) solid[i + nx * j + slab * k] = 1;
  };
  for (const s of shapes) { await pause(); dots(s, c * 0.8, m => !see(m), put); }

  const out = new Uint8Array(N * 4).fill(255);
  function send(channel, along, [n1, s1], [n2, s2], keep = null) {
    const [n0, s0, from] = along, size = n1 * n2, now = new Float32Array(size).fill(1), t = new Float32Array(size), R = REACH, k = 1 / (2 * R + 1);
    for (let a = 0, base = from; a < n0; a++, base += s0) {
      const wanted = !keep || keep(base);
      for (let v = 0, i = 0; v < n2; v++) for (let u = 0, o = base + v * s2; u < n1; u++, i++, o += s1) {
        if (wanted) out[o * 4 + channel] = now[i] * 255;
        if (solid[o]) now[i] = 0;
      }
      for (let v = 0; v < n2; v++) {
        const r = v * n1; let sum = R + 1;
        for (let u = 0; u < R; u++) sum += u < n1 ? now[r + u] : 1;
        for (let u = 0; u < n1; u++) { sum += (u + R < n1 ? now[r + u + R] : 1) - (u - R - 1 >= 0 ? now[r + u - R - 1] : 1); t[r + u] = sum * k; }
      }
      for (let u = 0; u < n1; u++) {
        let sum = R + 1;
        for (let v = 0; v < R; v++) sum += v < n2 ? t[v * n1 + u] : 1;
        for (let v = 0; v < n2; v++) { sum += (v + R < n2 ? t[(v + R) * n1 + u] : 1) - (v - R - 1 >= 0 ? t[(v - R - 1) * n1 + u] : 1); now[v * n1 + u] = sum * k; }
      }
    }
  }
  const X = [nx, 1], Y = [ny, nx], Z = [nz, slab], half = nx >> 1;
  for (const x of [[0, [ny, -nx, (ny - 1) * nx], X, Z],
    [1, [nz, slab, 0], X, Y], [2, [nz, -slab, (nz - 1) * slab], X, Y],
    [3, [nx, 1, 0], Y, Z, i => i < half], [3, [nx, -1, nx - 1], Y, Z, i => i >= half]]) {
    await pause(); send(...x);
  }

  const tex = new THREE.Data3DTexture(out, nx, ny, nz);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.unpackAlignment = 1; tex.needsUpdate = true;
  return {tex, at: new THREE.Vector3(x0, 0, z0), by: new THREE.Vector3(1 / (nx * c), 1 / (ny * c), 1 / (nz * c)), cell: c, grid: {solid, nx, ny, nz, x0, z0, c}};
}

const TURNS = 36, RISES = 8, LOW = -10, STEP = 10, RAD = Math.PI / 180;
const EACH = 10;
export async function sightOf(shapes, box, spots, {solid, nx, ny, nz, x0, z0, c}, hides, pause = () => {}) {
  const R = 0.26, lo = box.min.toArray().map(x => x - R), hi = box.max.toArray().map(x => x + R), e = Math.max(0.0125, Math.cbrt((hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]) / 1.2e6));
  const [mx, my, mz] = lo.map((x, k) => Math.ceil((hi[k] - x) / e)), fine = new Uint8Array(mx * my * mz), slab = nx * ny;
  const put = (x, y, z) => { const i = Math.floor((x - lo[0]) / e), j = Math.floor((y - lo[1]) / e), k = Math.floor((z - lo[2]) / e); if (i >= 0 && i < mx && j >= 0 && j < my && k >= 0 && k < mz) fine[i + mx * (j + my * k)] = 1; };
  for (const s of shapes) if (![0, 1, 2].some(k => s.mid[k] - s.size[k] / 2 > hi[k] || s.mid[k] + s.size[k] / 2 < lo[k])) { await pause(); dots(s, e * 0.8, m => hides(s, m), put, lo, hi); }
  const free = (x, y, z, dx, dy, dz) => {
    let t = 0.03;
    for (;; t += e * 0.8) {
      const i = Math.floor((x + dx * t - lo[0]) / e), j = Math.floor((y + dy * t - lo[1]) / e), k = Math.floor((z + dz * t - lo[2]) / e);
      if (i < 0 || j < 0 || k < 0 || i >= mx || j >= my || k >= mz) break;
      if (fine[i + mx * (j + my * k)]) return false;
    }
    for (;; t += c * 0.8) {
      const i = Math.floor((x + dx * t - x0) / c), j = Math.floor((y + dy * t) / c), k = Math.floor((z + dz * t - z0) / c);
      if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return true;
      if (solid[i + nx * j + slab * k]) return false;
    }
  };
  const out = new Float32Array(TURNS * RISES * EACH); let most = 0, open = 0;
  for (let h = 0; h < RISES; h++) {
    await pause();
    for (let r = 0; r < TURNS; r++) {
      const a = r * STEP * RAD, b = (LOW + h * STEP) * RAD, dx = Math.sin(a) * Math.cos(b), dy = Math.sin(b), dz = Math.cos(a) * Math.cos(b), q = (h * TURNS + r) * EACH; let n = 0, all = 0;
      for (let i = 0; i < spots.length; i += 6) {
        const w = spots[i + 3] || spots[i + 4] || spots[i + 5] ? spots[i + 3] * dx + spots[i + 4] * dy + spots[i + 5] * dz : 1;
        if (w < 0.05) continue; all += w;
        const x = spots[i], y = spots[i + 1], z = spots[i + 2];
        if (free(x, y, z, dx, dy, dz)) { n += w; [x, y, z, 0, x * x, y * y, z * z, x * y, x * z, y * z].forEach((v, k) => { out[q + k] += v * w; }); }
      }
      if (n) for (let k = 0; k < EACH; k++) out[q + k] /= n;
      out[q + 3] = n; most = Math.max(most, n); open = Math.max(open, all);
    }
  }
  if (most < open * 0.1) return null;
  for (let q = 3; q < out.length; q += EACH) out[q] /= most;
  return out;
}
const sum = new Float64Array(EACH);
export function seenAt(map, mid, x, y, z, to, wide = null) {
  const dx = x - mid.x, dy = y - mid.y, dz = z - mid.z, a = ((Math.atan2(dx, dz) / (2 * Math.PI) + 1) % 1) * TURNS;
  const b = Math.min(RISES - 1, Math.max(0, (Math.asin(dy / (Math.hypot(dx, dy, dz) || 1)) / RAD - LOW) / STEP)), a0 = Math.floor(a), b0 = Math.min(RISES - 2, Math.floor(b)), u = a - a0, v = b - b0;
  sum.fill(0); let f = 0;
  for (let i = 0; i < 4; i++) {
    const q = ((a0 + (i & 1)) % TURNS + (b0 + (i >> 1)) * TURNS) * EACH, w = map[q + 3] * (i & 1 ? u : 1 - u) * (i >> 1 ? v : 1 - v);
    f += w; for (let k = 0; k < EACH; k++) sum[k] += map[q + k] * w;
  }
  if (f <= 1e-4) return f;
  const [X, Y, Z, , xx, yy, zz, xy, xz, yz] = sum.map(n => n / f), a01 = xy - X * Y, a02 = xz - X * Z, a12 = yz - Y * Z;
  to.set(X, Y, Z); wide?.set(xx - X * X, a01, a02, a01, yy - Y * Y, a12, a02, a12, zz - Z * Z);
  return f;
}
