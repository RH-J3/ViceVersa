// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
export const NAME = 'viewer-body';
export const PARTS = Object.freeze(['back', 'belly', 'butt', 'calf', 'chest', 'forearm', 'hip', 'neck', 'obliques', 'shoulder', 'thigh', 'upper arm']);
const LEAST = Object.freeze({chest: 0.3, other: 0.02});

const NAMED = Object.freeze({'Chest: height': 'gcchestheight', 'Chest: lift': 'gcbreastheight', 'Breasts: spacing': 'gcbreastspacing', 'Breasts: plastic': 'gcplasticbreasts',
  'Belly: roundness': 'gcbellyround', 'Chest: volume': 'gcbreasts', 'Butt: shape': 'gcbutt', 'Hip: height': 'gchipheight', 'Thigh: upper width': 'gchipwidth'});
export function controlName(label) {
  const [group, part = ''] = String(label).split(': ');
  if (group === 'Muscle' || group === 'Weight') return 'gc' + group.toLowerCase() + (part === 'obliques' ? 'muffin' : part.replaceAll(' ', ''));
  return NAMED[label];
}
const endOf = (label, x, files) => { const n = controlName(label); return x < 0 && files?.[`${n}-1`] ? `${n}-1` : `${n}+1`; };

export function amounts(body) {
  const out = {}, [of, all] = !body?.own && Array.isArray(body?.whole) ? body.whole : [];
  if (of === 'Weight' || of === 'Muscle') for (const p of PARTS) out[`${of}: ${p}`] = all;
  Object.assign(out, body?.parts);
  for (const [k, x] of Object.entries(out)) if (!Number.isFinite(x) || !x || !controlName(k)) delete out[k]; else out[k] = Math.max(-1, Math.min(1, x));
  return out;
}

export function wordOf(body) {
  const list = body ? Object.entries(amounts(body)).map(([k, x]) => `${k} ${x}`).sort() : [];
  return !body || (body.own && !list.length) ? '' : [body.own ? 'own' : 'plain', ...list].join('|');
}

export function filesOf(body, urls) {
  return wordOf(body) && urls?.neutral ? ['neutral', ...new Set(Object.entries(amounts(body)).map(([k, x]) => endOf(k, x, urls)).filter(n => urls[n]))] : [];
}

const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const unit = q => { const l = Math.hypot(...q) || 1; return q.map(x => x / l); };
const turnOf = (a, b) => { let q = mul(unit(b), [-a[0], -a[1], -a[2], a[3]]); if (q[3] < 0) q = q.map(x => -x); const s = Math.hypot(q[0], q[1], q[2]), k = s < 1e-9 ? 2 : 2 * Math.atan2(s, q[3]) / s; return [q[0] * k, q[1] * k, q[2] * k]; };
const turned = v => { const a = Math.hypot(...v), k = a < 1e-9 ? 0.5 : Math.sin(a / 2) / a; return [v[0] * k, v[1] * k, v[2] * k, Math.cos(a / 2)]; };
const num = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);

const ways = new WeakMap();
function wayOf(file, plain, home) {
  const had = ways.get(file);
  if (had?.plain === plain) return had.way;
  const way = new Map(), at = (f, n, z) => [num(f[n]?.t, 3) ? f[n].t : z[0], unit(num(f[n]?.r, 4) ? f[n].r : z[1]), num(f[n]?.s, 3) ? f[n].s : z[2]];
  for (const n of new Set([...Object.keys(plain), ...Object.keys(file)])) {
    const z = home(n);
    if (!z) continue;
    const A = at(plain, n, z), B = at(file, n, z), w = [...B[0].map((x, i) => x - A[0][i]), ...turnOf(A[1], B[1]), ...B[2].map((x, i) => x - A[2][i])];
    if (w.some(x => Math.abs(x) > 1e-6)) way.set(n, w);
  }
  ways.set(file, {plain, way});
  return way;
}

export function poseOf(body, files, home, from = home) {
  const plain = files?.neutral;
  if (!plain || !wordOf(body)) return null;
  const sum = new Map(), bones = {};
  for (const [label, x] of Object.entries(amounts(body))) {
    const end = endOf(label, x, files), file = files[end], k = end.endsWith('-1') ? -x : x;
    if (file) for (const [n, w] of wayOf(file, plain, home)) { const s = sum.get(n) || sum.set(n, new Float64Array(9)).get(n); for (let i = 0; i < 9; i++) s[i] += k * w[i]; }
  }
  for (const n of new Set([...(body.own ? [] : Object.keys(plain)), ...sum.keys()])) {
    const z = from(n), p = !body.own && plain[n], d = sum.get(n) || new Float64Array(9);
    if (!z) continue;
    const t = num(p?.t, 3) ? p.t : z[0], r = unit(num(p?.r, 4) ? p.r : z[1]), s = num(p?.s, 3) ? p.s : z[2], least = /Breast/.test(n) ? LEAST.chest : LEAST.other;
    bones[n] = {t: t.map((x, i) => x + d[i]), r: unit(mul(turned([d[3], d[4], d[5]]), r)), s: s.map((x, i) => Math.max(least * x, x + d[6 + i]))};
  }
  return {bones};
}
