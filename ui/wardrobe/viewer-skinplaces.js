const BODIES = [['84f9e7fa4e1f616d', 'b1b63eaa'], ['5e93d79dd2eb4a62', '7e2c2f89']];
const CELLS = 1024, NEAR = 0.0006, SAME = 0.002, MIDDLE = 0.002;
let D = null, job = null;
const here = new URL(import.meta.url);
export function read(buf) {
  const v = new DataView(buf), out = {};
  let at = 0;
  for (const names of BODIES) {
    const n = v.getUint32(at, true), row = k => { const r = new Uint16Array(n); for (let i = 0; i < n; i++) r[i] = v.getUint16(at + 4 + (k * n + i) * 2, true); return r; };
    const [side, a, b, u, w] = [0, 1, 2, 3, 4].map(row), cells = new Map();
    for (let i = 0; i < n; i++) { const k = (a[i] / 65535 * CELLS | 0) * 4096 + (b[i] / 65535 * CELLS | 0); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(i); }
    for (const name of names) out[name] = {side, a, b, u, w, cells};
    at += 4 + n * 10;
  }
  return out;
}
export function load() {
  return job ||= fetch(new URL('../extras-skin-places.bin' + here.search, here)).then(r => r.ok && typeof DecompressionStream === 'function' ? new Response(r.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer() : Promise.reject(new Error('no list')))
    .then(b => { D = read(b); }).catch(() => { D = null; });
}
function choices(T, side, a, b) {
  const out = [], ca = a * CELLS | 0, cb = b * CELLS | 0;
  for (let i = ca - 1; i <= ca + 1; i++) for (let j = cb - 1; j <= cb + 1; j++) for (const k of T.cells.get(i * 4096 + j) || []) {
    if (Math.abs(T.a[k] / 65535 - a) > NEAR || Math.abs(T.b[k] / 65535 - b) > NEAR || (T.side[k] !== side && T.side[k] !== 1 && side !== 1)) continue;
    const u = T.u[k] / 65535, w = T.w[k] / 65535;
    if (!out.some(q => Math.abs(q[0] - u) < SAME && Math.abs(q[1] - w) < SAME)) out.push([u, w]);
  }
  return out;
}
const spread = (p, q, r) => Math.max(p[0], q[0], r[0]) - Math.min(p[0], q[0], r[0]) + Math.max(p[1], q[1], r[1]) - Math.min(p[1], q[1], r[1]);
export function solve(T, n, sideOf, uvOf, index) {
  const C = Array.from({length: n}, (_, i) => choices(T, sideOf(i), ...uvOf(i)));
  if (C.reduce((s, c) => s + !c.length, 0) > n * 0.01) return null;
  const at = new Array(n).fill(null), more = [], twins = new Map(), ix = Uint32Array.from(index);
  for (let t = 0; t + 2 < ix.length; t += 3) {
    const c = [0, 1, 2].map(k => C[ix[t + k]]);
    if (!c[0].length || !c[1].length || !c[2].length) continue;
    let best = null, low = Infinity;
    for (const p of c[0]) for (const q of c[1]) for (const r of c[2]) { const s = spread(p, q, r); if (s < low) { low = s; best = [p, q, r]; } }
    for (let k = 0; k < 3; k++) {
      const i = ix[t + k], want = best[k];
      if (!at[i]) at[i] = want;
      else if (at[i] !== want) {
        const l = twins.get(i) || [], had = l.find(x => x[1] === want);
        const w = had || [n + more.length, want];
        if (!had) { l.push(w); twins.set(i, l); more.push([i, want]); }
        ix[t + k] = w[0];
      }
    }
  }
  return {at, more, index: ix};
}
function grown(THREE, a, more) {
  const s = a.itemSize, src = a.isInterleavedBufferAttribute ? null : a.array, Kind = (src || a.data.array).constructor, out = new Kind((a.count + more.length) * s);
  const take = (from, to) => { for (let k = 0; k < s; k++) out[to * s + k] = src ? src[from * s + k] : a.data.array[from * a.data.stride + a.offset + k]; };
  for (let i = 0; i < a.count; i++) take(i, i);
  more.forEach(([from], i) => take(from, a.count + i));
  const b = new THREE.BufferAttribute(out, s, a.normalized);
  b.gpuType = a.gpuType ?? b.gpuType;
  return b;
}
export function place(THREE, root) {
  if (!D || /[?&]skinplaces=0\b/.test(globalThis.location?.search || '')) return 0;
  let n = 0;
  root.traverse(o => {
    const g = o.isMesh && o.geometry, m = g && !Array.isArray(o.material) && o.material, T = m && m.map && D[/^([0-9a-f]{8,16})\//.exec(m.name || '')?.[1]];
    const p = T && g.getAttribute('position'), uv = T && g.getAttribute('uv'), map = T && m.map;
    if (!p || !uv || !g.index || !map.image?.width || map.image.width !== map.image.height || map.channel || g.getAttribute('uv1') || map.rotation || Object.keys(g.morphAttributes || {}).length) return;
    const {repeat: R, offset: O} = map, mid = i => { const x = p.getX(i); return Math.abs(x) < MIDDLE ? 1 : x < 0 ? 0 : 2; };
    const S = solve(T, p.count, mid, i => [uv.getX(i) * R.x + O.x, uv.getY(i) * R.y + O.y], g.index.array);
    if (!S) return;
    const all = p.count + S.more.length, out = new Float32Array(all * 2);
    for (let i = 0; i < all; i++) {
      const q = (i < p.count ? S.at[i] : S.more[i - p.count][1]) || [uv.getX(i) * R.x + O.x, uv.getY(i) * R.y + O.y];
      out[i * 2] = (q[0] - O.x) / R.x; out[i * 2 + 1] = (q[1] - O.y) / R.y;
    }
    if (S.more.length) for (const [name, a] of Object.entries(g.attributes)) g.setAttribute(name, grown(THREE, a, S.more));
    if (S.more.length) g.setIndex(new THREE.BufferAttribute(all > 65535 ? S.index : Uint16Array.from(S.index), 1));
    g.setAttribute('uv1', new THREE.BufferAttribute(out, 2));
    const t = map.clone(); t.channel = 1; t.needsUpdate = true; m.map = t; m.needsUpdate = true;
    n++;
  });
  return n;
}
