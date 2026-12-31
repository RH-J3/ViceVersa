// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
export const NAME = 'viewer-recut';
const WORD = /^(?:l(\d{2,3}))?([wc]?)$/;
export const LOOKS = Object.freeze({
  w: Object.freeze({wave: Object.freeze([0.0085, 0.085]), lock: 0.55}),
  c: Object.freeze({wave: Object.freeze([0.0105, 0.062]), round: 0.9, locks: 420, lock: 0.5, full: 0.036}),
});
const FRINGE = 0.45;

export function recipeOf(word) {
  const m = typeof word === 'string' && word ? WORD.exec(word) : null;
  return m ? Object.freeze({long: m[1] ? Math.min(1.5, Math.max(0.5, m[1] / 100)) : 1, look: LOOKS[m[2]] || null}) : null;
}

const far = (p, k) => Math.hypot(p[k] - p[k - 3], p[k + 1] - p[k - 2], p[k + 2] - p[k - 1]);
const lengthOf = p => { let l = 0; for (let k = 3; k < p.length; k += 3) l += far(p, k); return l; };

export async function recut(THREE, root, long, {index, kind, write, yieldFn = async () => {}}) {
  const v = new THREE.Vector3(), sets = [];
  let n = 0;
  if (long === 1) return n;
  root.updateMatrixWorld(true);
  root.traverse(o => { if ((o.isLineSegments || o.isLine) && kind(o) === 'hair' && o.geometry?.getAttribute('position')) sets.push({o, mine: []}); });
  for (const {o, mine} of sets) {
    const pos = o.geometry.getAttribute('position'), idx = index(o), segs = idx ? idx.length >> 1 : 0;
    for (let s = 1, from = 0; s <= segs; s++) {
      if (s < segs && idx[s * 2] === idx[s * 2 - 1]) continue;
      const at = new Uint32Array(s - from + 1), p = new Float32Array(at.length * 3);
      at[0] = idx[from * 2];
      for (let k = from; k < s; k++) at[k - from + 1] = idx[k * 2 + 1];
      for (let k = 0; k < at.length; k++) v.fromBufferAttribute(pos, at[k]).applyMatrix4(o.matrixWorld).toArray(p, k * 3);
      mine.push({at, p, l: lengthOf(p)});
      from = s;
    }
    await yieldFn();
  }
  const all = Float32Array.from(sets.flatMap(S => S.mine.map(s => s.l))).sort(), least = (all[Math.floor((all.length - 1) * 0.8)] || 0) * FRINGE;
  for (const {o, mine} of sets) {
    for (const s of mine) if (s.l > least && s.p.length > 3) { s.p = evenly(long < 1 ? s.p : grown(s.p, s.l * (long - 1)), s.p.length / 3, s.l * long); n++; }
    write(THREE, o, mine, 1, o.matrixWorld.clone().invert());
    await yieldFn();
  }
  return n;
}

function grown(p, more) {
  const n = p.length, steps = 4, out = new Float32Array(n + steps * 3), w = far(p, n - 3) || 1, d = [0, 1, 2].map(e => (p[n - 3 + e] - p[n - 6 + e]) / w);
  out.set(p);
  for (let k = 0; k < steps; k++) {
    const t = 0.35 + 0.65 * (k + 1) / steps, x = d[0] * (1 - t), y = d[1] * (1 - t) - t, z = d[2] * (1 - t), m = more / steps / (Math.hypot(x, y, z) || 1), i = n + k * 3;
    out[i] = out[i - 3] + x * m; out[i + 1] = out[i - 2] + y * m; out[i + 2] = out[i - 1] + z * m;
  }
  return out;
}

function evenly(p, n, upTo) {
  const m = p.length / 3, run = new Float32Array(m), out = new Float32Array(n * 3);
  for (let k = 1; k < m; k++) run[k] = run[k - 1] + far(p, k * 3);
  const w = Math.min(upTo, run[m - 1]);
  for (let k = 0, i = 0; k < n; k++) {
    const d = w * k / (n - 1);
    while (i < m - 2 && run[i + 1] < d) i++;
    const f = run[i + 1] > run[i] ? Math.min(1, (d - run[i]) / (run[i + 1] - run[i])) : 0;
    for (let e = 0; e < 3; e++) out[k * 3 + e] = p[i * 3 + e] + (p[i * 3 + 3 + e] - p[i * 3 + e]) * f;
  }
  return out;
}
