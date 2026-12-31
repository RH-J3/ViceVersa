let D = null, B = null, F = null, job = null;
const maps = new Map();
const here = new URL(import.meta.url), get = f => fetch(new URL('../' + f + here.search, here)).then(r => r.ok ? r : Promise.reject(new Error(f)));
export function load() {
  return job ||= Promise.all([get('extras-zones.json').then(r => r.json()), get('extras-zones.bin').then(r => r.arrayBuffer())])
    .then(async ([j, b]) => { if (j?.v === 1 && typeof DecompressionStream === 'function') { D = j; B = b; } }).catch(() => { D = null; })
    .then(() => D && !/[?&]fabrics=0\b/.test(globalThis.location?.search || '') ? get('extras-fabrics.json').then(r => r.json()).then(j => { if (j?.v === 1) F = j; }) : null).catch(() => { F = null; });
}
const off = () => /[?&]zones=0\b/.test(globalThis.location?.search || '');
const rowOf = id => !D || off() || D.items[id] === undefined ? null : D.sets[D.items[id]];
const ownOf = id => !D || off() ? null : D.own?.[id] || null;
const guidOf = m => /^([0-9a-f]{8,16})\/shader0*(\d+)/.exec(m?.name || '');
const feelOf = id => F && !off() && F.items[id] !== undefined ? F.sets[F.items[id]] : null;
export function madeOf(id, m) {
  const s = feelOf(id);
  if (!s) return undefined;
  const g = guidOf(m), row = g && D.maps[g[1]], z = row ? (typeof row[g[2]] === 'number' ? row[g[2]] : F.main[g[1]]?.[g[2]]) : 0;
  return z === undefined ? undefined : F.kinds[s.charCodeAt(z) - 97];
}
export async function ready(root) {
  await load();
  if (!D) return;
  const need = [], kin = new Set();
  root.traverse(o => { for (const m of o.isMesh ? [].concat(o.material) : []) { const g = guidOf(m), z = g && D.maps[g[1]]?.[g[2]]; if (g) kin.add(g[1]); if (Array.isArray(z) && !maps.has(z[0])) need.push(z); } });
  for (const o of Object.values(D.own || {})) if (kin.has(o.of)) for (const [n, z] of Object.entries(o)) if (n !== 'of' && z[1] && !maps.has(z[1][0])) need.push(z[1]);
  await Promise.all(need.map(async ([at, n]) => {
    const s = new Response(new Blob([new Uint8Array(B, at, n)]).stream().pipeThrough(new DecompressionStream('deflate')));
    maps.set(at, new Uint8Array(await s.arrayBuffer()));
  })).catch(() => {});
}
const rgb = (set, k) => { const c = set.slice(k * 6, k * 6 + 6); return /^[0-9a-f]{6}$/.test(c) ? [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16)) : null; };
function lift(p, w, h, part, n) {
  const seen = Array.from({length: 8}, () => ({n: 0, much: 0, of: new Uint32Array(256)}));
  for (let y = 0; y < n; y += 2) for (let x = 0; x < n; x += 2) {
    const i = 4 * (Math.floor(y * h / n) * w + Math.floor(x * w / n)), top = Math.max(p[i], p[i + 1], p[i + 2]);
    if (top <= 40) continue;
    const s = seen[part(y * n + x)];
    s.n++; s.of[top]++; s.much += 1 - Math.min(p[i], p[i + 1], p[i + 2]) / top;
  }
  return seen.map(s => {
    if (s.n < n * n / 1300 || s.much / s.n <= .1) return 1;
    let k = 255, left = s.n / 2;
    while (k > 64 && (left -= s.of[k]) > 0) k--;
    return 255 / k;
  });
}
function dyed(THREE, tex, map, set, rest, how = 0, n = D.size) {
  const img = tex.image, part = i => (map[i >> 1] >> (i & 1 ? 4 : 0)) & 7;
  const big = document.createElement('canvas'); big.width = img.width; big.height = img.height;
  const b = big.getContext('2d');
  b.drawImage(img, 0, 0);
  let cols = Array.from({length: 8}, (_, k) => rgb(set, k) || rest), twice = 0;
  if (how) {
    const d = b.getImageData(0, 0, big.width, big.height), p = d.data;
    if (how === 3) {
      const up = lift(p, big.width, big.height, part, n);
      cols = cols.map((c, k) => c.map(v => v * up[k]));
      twice = Math.max(0, Math.ceil(Math.log2(Math.max(...cols.flat()) / 255)));
      cols = cols.map(c => c.map(v => v / 2 ** twice));
    }
    for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = how === 2 ? 255 : Math.max(p[i], p[i + 1], p[i + 2]);
    b.putImageData(d, 0, 0);
  }
  const small = new OffscreenCanvas(n, n), g = small.getContext('2d'), px = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) { const c = cols[part(i)]; px.data[4 * i] = c[0]; px.data[4 * i + 1] = c[1]; px.data[4 * i + 2] = c[2]; px.data[4 * i + 3] = 255; }
  g.putImageData(px, 0, 0);
  b.globalCompositeOperation = 'multiply'; b.imageSmoothingEnabled = true; b.drawImage(small, 0, 0, big.width, big.height);
  for (b.globalCompositeOperation = 'lighter'; twice; twice--) b.drawImage(big, 0, 0);
  b.globalCompositeOperation = 'destination-in'; b.drawImage(img, 0, 0);
  const t = tex.clone(); t.source = new THREE.Source(big); t.needsUpdate = true;
  return t;
}
function shine(THREE, m, map, feel, done, key) {
  if (!done.has(key)) {
    const n = D.size, hard = Array.from(feel, c => c === '.' ? -1 : parseInt(c, 16) * 17), from = m.metalnessMap?.image, w = from?.width || n, h = from?.height || n;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (from) g.drawImage(from, 0, 0);
    const d = g.getImageData(0, 0, w, h), p = d.data;
    let any = false;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0, r = Math.floor(y * n / h) * n; x < w; x++, i += 4) {
      const k = r + Math.floor(x * n / w), a = hard[(map[k >> 1] >> (k & 1 ? 4 : 0)) & 7];
      if (!from) { p[i] = p[i + 3] = 255; p[i + 1] = Math.round(m.roughness * 255); p[i + 2] = 0; }
      if (a >= 0) { p[i + 1] = a; p[i + 2] = 255; any = true; }
    }
    if (any) g.putImageData(d, 0, 0);
    const t = any ? (m.metalnessMap || m.map).clone() : null;
    if (t) { t.source = new THREE.Source(c); t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; }
    done.set(key, t);
  }
  const t = done.get(key);
  if (!t) return;
  m.metalness = 1; if (!m.roughnessMap) m.roughness = 1;
  m.metalnessMap = m.roughnessMap = t; m.needsUpdate = true;
  m.addEventListener('dispose', () => t.dispose());
}
function paintOwn(THREE, root, own) {
  const seen = new Set(), done = new Map();
  let any = false;
  root.traverse(o => { for (const m of o.isMesh ? [].concat(o.material) : []) {
    if (!m?.color || seen.has(m)) continue;
    seen.add(m);
    const n = /\/shader0*(\d+)/.exec(m.name || ''), z = n && own[n[1]];
    if (!z) continue;
    const [how, at, set] = z, map = at ? maps.get(at[0]) : null;
    if (at && (!map || !m.map?.image?.width)) continue;
    if (!at && (!how || !m.map?.image?.width)) { const c = rgb(set, 0); m.color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace); any = true; continue; }
    const key = m.map.uuid + how + at + set;
    if (!done.has(key)) done.set(key, dyed(THREE, m.map, map || new Uint8Array(D.ownsize * D.ownsize / 2), set, [255, 255, 255], how, D.ownsize));
    const t = done.get(key);
    m.map = t; m.color.setRGB(1, 1, 1); any = true;
    m.addEventListener('dispose', () => t.dispose());
  } });
  return any;
}
export function paint(THREE, root, id, rest = null) {
  const own = ownOf(id);
  if (own) return paintOwn(THREE, root, own);
  const set = rowOf(id), done = new Map(), feel = feelOf(id)?.slice(8) || '', back = Array.isArray(rest) ? rest : [255, 255, 255];
  if (!set) return false;
  const seen = new Set(), left = [];
  let any = false;
  root.traverse(o => { for (const m of o.isMesh ? [].concat(o.material) : []) {
    if (!m || seen.has(m)) continue;
    seen.add(m);
    const g = guidOf(m), z = g && D.maps[g[1]]?.[g[2]];
    if (z === undefined || z === null || !m?.color) { if (m?.color) left.push(m); continue; }
    const metal = m.metalness !== undefined && !m.transparent && /[^.]/.test(feel);
    if (metal && typeof z === 'number' && feel[z] !== '.' && !m.metalnessMap) { m.metalness = 1; m.roughness = parseInt(feel[z], 16) / 15; }
    const one = typeof z === 'number', grey = D.grey?.includes(g[1]);
    if (one && !(grey && m.map?.image?.width)) { const c = rgb(set, z) || back; m.color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace); any = true; continue; }
    const map = one ? new Uint8Array(D.size * D.size / 2).fill(z * 17) : maps.get(z[0]);
    if (!map || !m.map?.image?.width) { left.push(m); continue; }
    if (metal && !one && (!m.metalnessMap || m.metalnessMap === m.roughnessMap)) shine(THREE, m, map, feel, done, 'metal' + (m.metalnessMap?.uuid || '') + z[0]);
    const key = m.map.uuid + (one ? 'all' + z : z[0]);
    if (!done.has(key)) done.set(key, dyed(THREE, m.map, map, set, back, grey ? 3 : 0));
    const t = done.get(key);
    m.map = t; m.color.setRGB(1, 1, 1); any = true;
    m.addEventListener('dispose', () => t.dispose());
  } });
  if (any) for (const m of left) m.color.setRGB(back[0] / 255, back[1] / 255, back[2] / 255, THREE.SRGBColorSpace);
  return any;
}
