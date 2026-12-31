const RUN = 512, STEPS = [1, 4, 16, 64];

export function cullable(THREE, mesh) {
  const g = mesh.geometry, at = g.attributes.position, ix = g.index?.array;
  if (!ix || g.indirect) return;
  const start = Math.max(0, g.drawRange.start), end = Math.min(ix.length, start + g.drawRange.count), step = RUN * 3, n = Math.ceil((end - start) / step);
  if (n < 6) return;
  const whole = at.normalized ? {Uint16Array: 65535, Int16Array: 32767}[at.array.constructor.name] || 1 : 1, P = at.array, k = at.isInterleavedBufferAttribute ? 0 : at.itemSize;
  if (!k) return;
  const box = new Float32Array(n * 6), rows = [], first = [];
  for (let i = 0; i < n; i++) {
    let a = Infinity, b = Infinity, c = Infinity, d = -Infinity, e = -Infinity, f = -Infinity;
    for (let j = start + i * step, to = Math.min(j + step, end); j < to; j++) { const q = ix[j] * k, x = P[q], y = P[q + 1], z = P[q + 2]; if (x < a) a = x; if (x > d) d = x; if (y < b) b = y; if (y > e) e = y; if (z < c) c = z; if (z > f) f = z; }
    box.set([a / whole, b / whole, c / whole, d / whole, e / whole, f / whole], i * 6);
  }
  for (const s of STEPS) { first.push(rows.length); for (let i = 0; i * s < n; i++) { const from = start + i * s * step; rows.push([Math.min(s * step, end - from), 1, from, 0, 0]); } }
  g.setIndirect(new THREE.IndirectStorageBufferAttribute(new Uint32Array(rows.flat()), 1), []);
  const M = new THREE.Matrix4(), seen = new Uint8Array(n), side = new Float32Array(20);
  mesh.onBeforeRender = (renderer, scene, camera) => {
    const m = M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld).elements, calls = [];
    for (let j = 0; j < 4; j++) { const w = m[j * 4 + 3] * 1.01; side[j] = w + m[j * 4]; side[4 + j] = w - m[j * 4]; side[8 + j] = w + m[j * 4 + 1]; side[12 + j] = w - m[j * 4 + 1]; side[16 + j] = w; }
    for (let i = 0; i < n; i++) {
      const o = i * 6; let is = 1;
      for (let s = 0; s < 20 && is; s += 4) { const a = side[s], b = side[s + 1], c = side[s + 2]; if (a * box[a > 0 ? o + 3 : o] + b * box[b > 0 ? o + 4 : o + 1] + c * box[c > 0 ? o + 5 : o + 2] + side[s + 3] < 0) is = 0; }
      seen[i] = is;
    }
    for (let i = 0; i < n;) {
      if (!seen[i]) { i++; continue; }
      let s = STEPS.length - 1;
      for (; s > 0; s--) { const to = Math.min(i + STEPS[s], n); if (i % STEPS[s]) continue; let j = i; while (j < to && seen[j]) j++; if (j === to) break; }
      calls.push((first[s] + i / STEPS[s]) * 20); i += STEPS[s];
    }
    g.indirectOffset = calls;
  };
}
