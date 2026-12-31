import * as THREE from 'three/webgpu';
import {Fn, Loop, attribute, uniform, texture, texture3D, textureLoad, pmremTexture, positionGeometry, cameraPosition, screenUV, screenCoordinate, uv, getViewPosition,
  context, vec2, vec3, vec4, ivec2, float, int, mix, dot, cross, normalize, reflect, max, min, abs, pow, exp, exp2, log2, sqrt, inverseSqrt, length, fract,
  saturate, clamp, smoothstep, step, round, floor as floorNode, dFdx, dFdy, velocity} from 'three/tsl';

const LUM = vec3(0.2126, 0.7152, 0.0722);
const gunzip = async url => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url.split('/').pop() + ' ' + r.status);
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
};
export function roomsFit(renderer) {
  const b = renderer?.backend;
  try { return b?.isWebGPUBackend ? !!b.device?.features?.has('texture-compression-bc') : !!(b?.gl?.getExtension('EXT_texture_compression_bptc') && b.gl.getExtension('WEBGL_compressed_texture_s3tc') && b.gl.getExtension('WEBGL_compressed_texture_s3tc_srgb')); } catch { return false; }
}
const kept = {}, tell = {};
export function loadRoom(from, say) {
  if (say) tell[from] = say;
  return kept[from] ||= (async () => {
    const [room, light] = await Promise.all(['room.json', 'light.json'].map(f => fetch(from + f).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.json(); })));
    const names = ['geo', 'light', ...Object.keys(room.arrays)], got = {}; let n = 0;
    await Promise.all(names.map(async k => { got[k] = await gunzip(`${from}${k}.bin.gz`); tell[from]?.(++n / names.length); }));
    return {room, light: Object.assign(light.light, {buf: got.light}), got};
  })().catch(e => { console.warn('Vice Studio: the room could not be loaded', e); delete kept[from]; return null; });
}
export function loadLight(from, name) {
  return kept[from + name] ||= Promise.all([fetch(`${from}${name}.json`).then(r => { if (!r.ok) throw new Error(name + ' ' + r.status); return r.json(); }), gunzip(`${from}${name}.bin.gz`)]).then(([{light, view}, buf]) => Object.assign(light, {buf, view}))
    .catch(e => { console.warn('Vice Studio: the light could not be loaded', e); delete kept[from + name]; return null; });
}

const TYPES = {uint8: Uint8Array, int8: Int8Array, int16: Int16Array, uint16: Uint16Array, uint32: Uint32Array, float32: Float32Array};
let grainT = null;
function grain(S = 512) {
  if (grainT) return grainT;
  let seed = 7; const rnd = () => ((seed = Math.imul(seed ^ seed >>> 15, 1 | seed) + 0x6D2B79F5 | 0) >>> 0) / 4294967296;
  const H = new Float32Array(S * S), A = new Float32Array(S * S), wave = (F, gx, gy, k) => {
    const g = new Float32Array(gx * gy).map(() => rnd() * 2 - 1), e = t => t * t * t * (t * (t * 6 - 15) + 10);
    for (let y = 0; y < S; y++) { const v = y / S * gy, j = v | 0, b = e(v - j), j1 = (j + 1) % gy; for (let x = 0; x < S; x++) { const u = x / S * gx, i = u | 0, a = e(u - i), i1 = (i + 1) % gx; F[y * S + x] += k * ((g[j * gx + i] * (1 - a) + g[j * gx + i1] * a) * (1 - b) + (g[j1 * gx + i] * (1 - a) + g[j1 * gx + i1] * a) * b); } }
  };
  for (const [n, k] of [[9, 0.5], [21, 0.42], [47, 0.34], [103, 0.26], [211, 0.2]]) wave(H, n, n, k);
  for (const [n, k] of [[5, 0.5], [13, 0.45], [37, 0.3], [120, 0.3], [256, 0.22]]) wave(A, n, n, k);
  wave(H, 5, 90, 0.22); wave(A, 4, 70, 0.16);
  const dab = (x, y, r, f) => { for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) { const d = Math.hypot(i - x, j - y) / r; if (d < 1) f((j + S) % S * S + (i + S) % S, 1 - d); } };
  for (let n = 0; n < 340; n++) { const r = 1.2 + 3.4 * rnd() ** 4, k = 0.8 + rnd(); dab(rnd() * S, rnd() * S, r, (i, d) => { H[i] -= k * d * 1.5; A[i] -= k * d * 0.9; }); }
  for (let n = 0; n < 26; n++) { let x = rnd() * S, y = rnd() * S, a = rnd() * 6.283, l = 40 + 190 * rnd(), k = 0.25 + 0.5 * rnd(); while (l-- > 0) { x += Math.cos(a); y += Math.sin(a); a += (rnd() - 0.5) * 0.05; dab(x, y, 1.1, (i, d) => { H[i] -= k * d * 0.35; A[i] += k * d * 0.3; }); } }
  const px = new Uint8Array(S * S * 4), c = v => Math.max(0, Math.min(255, Math.round(v * 127.5 + 127.5)));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, dx = H[y * S + (x + 1) % S] - H[y * S + (x + S - 1) % S], dy = H[(y + 1) % S * S + x] - H[(y + S - 1) % S * S + x]; px.set([c(-dx * 0.55), c(-dy * 0.55), c(A[i] * 0.5), c(H[i] * 0.4)], i * 4); }
  grainT = new THREE.DataTexture(px, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  Object.assign(grainT, {wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true});
  return grainT;
}
const sampled = (t, o = {}) => Object.assign(t, {wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: false, needsUpdate: true, ...o});

export function buildRoom({room, light, got}, {turn = 0, mirror = true, env: envFirst} = {}) {
  const made = {seen: null, round: null}, G = new THREE.Group(), U = {
    spec: uniform(0), full: uniform(0), glow: uniform(1), inv: uniform(new THREE.Matrix4()), rot: uniform(new THREE.Matrix3()),
    shade: uniform(0), shadeAt: uniform(new THREE.Vector4(0, 0, 8, 8)), shine: uniform(1), mirror: uniform(0), mirrorV: uniform(new THREE.Matrix4()), mirrorI: uniform(new THREE.Matrix4()), mirrorSize: uniform(new THREE.Vector3(960, 540, 0.8)), key: uniform(1), sil: uniform(0), silM: uniform(new THREE.Matrix4()), under: uniform(0), bump: uniform(1), dirt: uniform(1), grain: uniform(room.view?.grain ?? 1), gloss: uniform(1), break: uniform(0.7)};
  const lo = vec3(...room.lo), size = vec3(room.hi[0] - room.lo[0], room.hi[1] - room.lo[1], room.hi[2] - room.lo[2]);
  G.rotation.y = turn; G.position.set(...new THREE.Vector3(...room.spot).multiplyScalar(-1).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn).toArray()); G.updateMatrixWorld(true);
  U.inv.value.copy(G.matrixWorld).invert(); U.rot.value.setFromMatrix4(G.matrixWorld);

  const arrays = {};
  for (const [k, a] of Object.entries(room.arrays)) {
    const u8 = new Uint8Array(got[k]), mips = a.mips.map(([o, n], i) => ({data: u8.subarray(o, o + n), width: Math.max(1, a.w >> i), height: Math.max(1, a.h >> i)}));
    const t = arrays[k] = new THREE.CompressedArrayTexture(mips, a.w, a.h, a.n, a.fmt === 'bc1' ? THREE.RGB_S3TC_DXT1_Format : THREE.RGBA_BPTC_Format, THREE.UnsignedByteType);
    sampled(t, {colorSpace: a.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace, anisotropy: a.w >= 512 ? 8 : 4});
    t.onUpdate = () => { for (const m of mips) m.data = null; got[k] = null; };
  }
  const cut = ([o, n], T = Uint8Array, buf = light.buf) => new T(buf, o, n / T.BYTES_PER_ELEMENT), num = v => uniform(new THREE.Vector3(...v));
  const one = (at, w, fmt, type) => sampled(new THREE.CompressedTexture([{data: cut(at), width: w, height: w}], w, w, fmt, type), {wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, minFilter: THREE.LinearFilter, colorSpace: THREE.NoColorSpace});
  const lightT = one(light.map.at, light.map.S, THREE.RGB_BPTC_UNSIGNED_Format, THREE.HalfFloatType), dirT = one(light.dir.at, light.dir.S, THREE.RGBA_BPTC_Format, THREE.UnsignedByteType);
  const ground = light.bare, plain = (data, w, h, fmt, type) => sampled(new THREE.DataTexture(data, w, h, fmt, type), {wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, minFilter: THREE.LinearFilter, colorSpace: THREE.NoColorSpace});
  const bareT = ground && plain(cut(ground.at, Uint16Array).slice(), ground.w, ground.h, THREE.RGBAFormat, THREE.HalfFloatType), bareD = ground && plain(cut(ground.dir).slice(), ground.w, ground.h, THREE.RGBAFormat, THREE.UnsignedByteType), gone = ground && plain(new Uint8Array(ground.w * ground.h / 4), ground.w / 2, ground.h / 2, THREE.RedFormat, THREE.UnsignedByteType);
  const arr = ([o, n, t, k]) => ({a: new TYPES[t](got.geo, o, n), k});
  const tab = arr(room.table); tab.a = tab.a.slice();
  const glows = ({glow}) => room.mats.forEach(([, , , name], k) => { const v = glow?.[name]; if (v) { tab.a[k * 16 + 6] = v[0]; tab.a[k * 16 + 7] = Math.min(v[1], 50); } });
  glows(light);
  const rows = tab.a.length / 16, tableT = new THREE.DataTexture(tab.a, 4, rows, THREE.RGBAFormat, THREE.FloatType); tableT.needsUpdate = true;
  const env = {seen: [], round: []}, pmrem = (dir, rough, which = 'seen') => { const n = pmremTexture(made[which] || envFirst, U.rot.mul(dir), rough); env[which].push(n); return n; };
  const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blank.minFilter = blank.magFilter = THREE.LinearFilter; blank.needsUpdate = true;
  const shadeT = texture(blank), mirrorT = texture(blank), mirrorZ = texture(blank), silT = texture(blank), underT = Object.assign(texture(blank), {mergeable: false}), K = light.key;

  const middle = ({probe}) => Object.values(probe)[1] || Object.values(probe)[0], probe = middle(light).map(num), pr = i => probe[i], top = uniform(light.corners.top), keyC = K && num(K.c.map(v => v * K.top));
  const around = n => { const q = n.mul(n), s = step(0, n); return mix(pr(1), pr(0), s.x).mul(q.x).add(mix(pr(3), pr(2), s.y).mul(q.y)).add(mix(pr(5), pr(4), s.z).mul(q.z)); };

  const edges = [];
  if (ground && room.view?.only === 'person' && room.view.box && room.view.cam) {
    const M = Object.values(room.meshes).find(m => m.groups.some(g => g.pipe === 'F')), of = M?.groups.filter(q => q.pipe === 'F'), B = room.view.box, E = room.view.cam;
    if (of) {
      const ix = arr(M.index).a, {a, k: w} = arr(M.attrs.pos), end = (i, f) => { let v = null; for (const g of of) for (let k = g.start; k < g.start + g.count; k++) { const q = a[ix[k] * w + i]; v = v === null ? q : f(v, q); } return v / 65535 * (room.hi[i] - room.lo[i]) + room.lo[i]; };
      for (const [i, s] of [[0, -1], [0, 1], [2, -1], [2, 1]]) if ((s < 0 ? B.min[i] - E.min[i] : E.max[i] - B.max[i]) > 0.3) {
        const way = new THREE.Vector3().setComponent(i, s).applyAxisAngle(new THREE.Vector3(0, 1, 0), -turn), ax = Math.abs(way.x) > 0.5 ? 0 : 1, sg = Math.sign(ax ? way.z : way.x);
        edges.push({ax, s: sg, at: end(ax ? 2 : 0, sg > 0 ? Math.max : Math.min) - 0.08 * sg});
      }
    }
  }

  grain();
  const make = (mesh, g) => {
    const layered = mesh[1] === 'l', pic = mesh[0] === 'p', p = g.pipe, blend = p === 'B' || p === 'X', cls = `${g.cls[0]}x${g.cls[1]}`, floor = p === 'F' || p === 'X';
    const m = new THREE.MeshBasicNodeMaterial({fog: false, lights: false, side: THREE.FrontSide});
    const P = positionGeometry.mul(size).add(lo), uvs = attribute('uvs', 'vec4'), uv0 = room.uvk?.[mesh] ? uvs.xy.mul(room.uvk[mesh]) : uvs.xy, tint = attribute('tint', 'vec4'), idA = attribute('mid', 'vec4');
    if (blend) Object.assign(m, {transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4});
    const shaded = Fn(() => {
      const id = int(round(idA.x.add(idA.y.mul(256)).mul(255))), row = k => textureLoad(tableT, ivec2(k, id));
      const N = normalize(attribute('nrm', 'vec4').xyz).toVar(), t0 = row(0).toVar(), t1 = row(1).toVar();
      const V = normalize(U.inv.mul(vec4(cameraPosition, 1)).xyz.sub(P)).toVar(), dye = tint.xyz.mul(tint.xyz);
      if (p === 'G') return vec4(dye.mul(U.glow).mul(mix(t1.z, t1.w, U.full)), 1);
      const pick = (k, uv, l) => texture(arrays[k], uv).depth(int(max(l, 0)));
      let col, alpha = float(1), nm, amount = tint.w;
      if (p === 'P') {
        const d = pick('a_' + cls, uv0, t0.x);
        return vec4(dye.mul(mix(vec3(1), d.rgb.mul(0.5), saturate(d.a.mul(1.1)))).mul(mix(t1.z, t1.w, U.full)).mul(U.glow), 1);
      }
      if (layered) {
        const c1 = idA.zw, w2 = row(2).toVar(), w3 = row(3).toVar(), uv1 = uvs.zw, uv2 = attribute('uv2', 'vec2');
        const k = pick('mask_512x512', mix(uv0, uv1, w3.w), t1.x), h0 = dot(k, w2).mul(step(0, t1.x)), h = mix(h0, float(1).sub(h0), w3.y);
        const a = pick('a_' + cls, uv0, t0.x), b = pick('a_' + cls, uv1, t0.z), t = saturate(c1.x.mul(h.add(1)));
        const s = saturate(t.div(max(t.add(t1.z.mul(float(1).sub(t))), 0.01))), w = saturate(s.mul(w3.x).add(t1.w)).mul(mix(float(1), b.a, w3.z)).toVar();
        col = mix(a.rgb, b.rgb, w).mul(dye).toVar();
        const d = pick('d_512x512', uv2, t1.y); col.assign(mix(col, d.rgb, d.a.mul(amount).mul(step(0, t1.y)).mul(U.dirt)));
        const n0 = pick('nm_' + cls, uv0, t0.y), n1 = pick('nm_' + cls, uv1, t0.w), wn = saturate(max(w.sub(c1.y), 0));
        nm = vec4(mix(n0.xy, n1.xy, wn), mix(n0.zw, n1.zw, w)).toVar();
      } else {
        const kind = (p === 'O' ? 'c_' : 'a_') + cls, has = step(0, t0.x);
        const c = arrays[kind] ? pick(kind, uv0, t0.x) : vec4(1);
        col = mix(vec3(1), c.rgb, has).mul(dye).toVar();
        const al = mix(float(1), c.a, has).mul(t1.w);
        if (p === 'C') al.lessThan(t0.w).discard();
        if (blend) alpha = al.mul(tint.w).toVar();
        if (g.dirt) { const d = pick(`d_${g.dirt}x${g.dirt}`, uvs.zw, t0.z); col.assign(mix(col, d.rgb, d.a.mul(amount).mul(step(0, t0.z)).mul(U.dirt))); }
        const q = arrays['nm_' + cls] ? pick('nm_' + cls, uv0, t0.y) : vec4(0.5, 0.5, 1, 0), on = step(0, t0.y);
        nm = vec4(mix(vec2(0.50196), q.xy, floor && room.view?.flat ? float(0) : on), mix(t1.x, q.z, t1.z.mul(on)), mix(t1.y, q.w, t1.z.mul(on))).toVar();
      }
      const xy = nm.xy.mul(2).sub(1.00392).mul(U.bump), nz = sqrt(max(float(1).sub(dot(xy, xy)), 0.04));
      const p1 = dFdx(P), p2 = dFdy(P), u1 = dFdx(uv0), u2 = dFdy(uv0), a1 = cross(p2, N), a2 = cross(N, p1);
      const T = a1.mul(u1.x).add(a2.mul(u2.x)), B = a1.mul(u1.y).add(a2.mul(u2.y)), k = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-24));
      const n = normalize(N.mul(nz).add(T.mul(k).mul(xy.x)).sub(B.mul(k).mul(xy.y))).toVar();
      const rough = nm.z.max(0.06).toVar(), metal = nm.w, even = n.toVar();
      if (floor) rough.assign(max(rough.mul(U.gloss), 0.06));
      if ((layered || floor) && room.view?.grain !== 0) {
        const a = abs(N), up = step(0.6, a.y), si = step(a.z, a.x), at = mix(mix(P.xy, P.zy, si), P.xz, up), g1 = texture(grainT, at.mul(1.35)).sub(0.50196), g2 = texture(grainT, vec2(at.x.mul(0.8).sub(at.y.mul(0.6)), at.x.mul(0.6).add(at.y.mul(0.8))).mul(0.43)).sub(0.50196), g = g1.add(g2.mul(0.8)).mul(U.grain).toVar();
        n.assign(normalize(n.add(mix(mix(vec3(g.x, g.y, 0), vec3(0, g.y, g.x), si), vec3(g.x, 0, g.y), up).mul(0.55))));
        col.mulAssign(g.z.mul(0.62).add(1).max(0.3)); rough.assign(saturate(rough.sub(g.w.mul(0.22))).max(0.06));
      }
      let E0, d, k0, Q = P.xz, turned = null, past = null, added = null;
      if (floor && edges.length) {
        let x = P.x, z = P.z, fx = float(1), fz = float(1); past = float(-9);
        for (const {ax, s, at} of edges) { const over = (ax ? P.z : P.x).sub(at).mul(s).toVar(), back = max(over, 0).mul(2 * s), f = step(over, 0).mul(2).sub(1); if (ax) { z = z.sub(back); fz = f; } else { x = x.sub(back); fx = f; } past = max(past, over); }
        Q = vec2(x, z).toVar(); turned = vec3(fx, 1, fz); past = past.toVar(); added = step(0.5, attribute('nrm', 'vec4').w).toVar();
      }
      if (pic) { const luv = attribute('luv', 'vec2'), q = texture(dirT, luv).toVar(); E0 = texture(lightT, luv).rgb; d = q.rgb.sub(0.5).mul(4); k0 = q.a; }
      else { const e = attribute('light', 'vec4'); E0 = e.xyz.mul(e.xyz).mul(top); d = attribute('dir', 'vec4').xyz.mul(2); k0 = e.w; }
      if (floor && ground) {
        const at = Q.sub(vec2(...ground.lo)).div(vec2(...ground.size)), w0 = texture(gone, at).r.mul(smoothstep(0.12, 0.06, P.y)), w = (added ? max(w0, added) : w0).toVar(), b = texture(bareT, at).toVar();
        E0 = mix(E0, b.rgb, w); d = mix(d, texture(bareD, at).rgb.sub(0.5).mul(4), w); k0 = mix(k0, b.a, w);
        if (turned) d = d.mul(turned);
      }
      let Nb = N;
      if (room.based && pic && !floor) { const w = floorNode(attribute('nrm', 'vec4').w.mul(-127).add(0.5)).toVar(), is = k => step(abs(w.sub(k)), 0.5); Nb = mix(N, vec3(is(1).sub(is(2)), is(3).sub(is(4)), is(5).sub(is(6))), step(0.5, w)).toVar(); }
      const E = E0.mul(max(dot(d, n.sub(Nb)).add(1), 0.02)).toVar();
      const sUV = P.xz.sub(U.shadeAt.xy).div(U.shadeAt.zw).add(0.5), near = smoothstep(0.5, 0.05, P.y).mul(U.shade).mul(step(abs(sUV.x.sub(0.5)), 0.498)).mul(step(abs(sUV.y.sub(0.5)), 0.498));
      const kept = mix(vec3(1), shadeT.sample(sUV).rgb, near).toVar(); E.mulAssign(kept);
      if (K) {
        const to = vec3(...K.p).sub(P).toVar(), l = normalize(to), way = dot(to, vec3(...K.n)), at = U.silM.mul(vec4(P, 1)), q = at.xy.div(max(at.w, 0.01)).mul(0.5).add(0.5), past = max(way.sub(K.far), 0);
        const lod = log2(max(past.mul(2 * K.r / K.far / K.wide / 2 * 512).div(max(way, 0.1)), 1)), at2 = vec2(q.x, q.y.oneMinus()), hit = float(0).toVar();
        for (const [x, y] of [[0, 0], [0.7, 0.3], [-0.3, 0.7], [-0.7, -0.3], [0.3, -0.7]]) hit.addAssign(silT.sample(at2.add(vec2(x, y).mul(exp2(lod)).div(1024))).level(max(lod.sub(0.6), 0)).r.mul(0.2));
        const inside = step(abs(q.x.sub(0.5)), 0.49).mul(step(abs(q.y.sub(0.5)), 0.49)).mul(step(K.far - 0.6, way));
        E.addAssign(keyC.mul(k0.mul(k0)).mul(min(max(dot(n, l), 0).div(max(dot(Nb, l), 0.08)), 2.5)).mul(hit.mul(inside).mul(U.sil).oneMinus()).mul(U.key));
      }
      const NV = saturate(dot(n, V)).toVar(), F0 = mix(vec3(0.04), col, metal), R = reflect(V.negate(), n);
      const r4 = vec4(-1, -0.0275, -0.572, 0.022).mul(rough).add(vec4(1, 0.0425, 1.04, -0.04)), a4 = min(r4.x.mul(r4.x), exp2(NV.mul(-9.28))).mul(r4.x).add(r4.y);
      const F = F0.mul(a4.mul(-1.04).add(r4.z)).add(a4.mul(1.04).add(r4.w));
      const fwd = R.greaterThanEqual(0), safe = fwd.select(max(R, vec3(1e-4)), min(R, vec3(-1e-4))), far = fwd.select(boxHi, boxLo).sub(P).div(safe), hit = P.add(R.mul(max(min(far.x, min(far.y, far.z)), 0))).sub(eye);
      const look = pmrem(normalize(hit), rough);
      const open = min(dot(E, LUM).div(max(dot(around(n), LUM), 1e-3)), 2).toVar();
      if (room.view?.nook) { const o = max(boxLo.sub(P), P.sub(boxHi)); open.mulAssign(mix(1, room.view.nook, smoothstep(0, 0.12, max(o.x, max(o.y, o.z))))); }
      const seen = look.rgb.mul(open).toVar();
      if (floor && mirror) seen.assign(floorImage(P, even, N, V, NV, rough, seen));
      const back = seen.mul(F).mul(U.spec).mul(U.shine), diff = (room.cloth && !layered && !floor && !blend ? col.add(sqrt(col).mul(row(3).y).mul(NV.oneMinus().pow(3))) : col).mul(metal.oneMinus()).mul(E.add(underT.sample(sUV).rgb.mul(near).mul(U.under)));
      const fade = past && smoothstep(3, 0.1, past);
      if (!blend) return vec4(fade ? diff.add(back).mul(fade) : diff.add(back), 1);
      const glass = step(1.5, row(3).x), over = diff.mul(alpha).add(back.mul(mix(alpha, float(1), glass)));
      return fade ? vec4(over.mul(fade), alpha).mul(max(step(past, 0), added)) : vec4(over, alpha);
    })();
    m.colorNode = shaded;
    m.name = `room ${mesh} ${p} ${cls} ${g.dirt || ''}`; return m;
  };
  if (K) {
    const to = new THREE.Vector3(...room.spot).add(new THREE.Vector3(0, 1.05, 0)), at = new THREE.Vector3(...K.p), c = new THREE.PerspectiveCamera(38, 1, 0.3, 30);
    c.position.copy(at); c.up.set(0, 1, 0); c.lookAt(to); c.updateMatrixWorld(true); c.updateProjectionMatrix(); K.far = at.distanceTo(to); K.wide = Math.tan(19 * Math.PI / 180); K.n = to.clone().sub(at).normalize().negate().toArray();
    U.silM.value.copy(c.projectionMatrix).multiply(c.matrixWorldInverse);
    K.at = at.sub(to).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn).setLength(12);
  }
  const lampOf = ({key: q}) => { if (!q) return null; const k = Math.max(...q.sun); return {k, c: q.sun.map(v => v / k), at: K.at}; };
  const cards = [];
  for (const q of light.cards || []) {
    const g = q.r ? new THREE.CircleGeometry(q.r, 24) : new THREE.PlaneGeometry(q.w, q.h), m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide}), c = num(q.c); m.colorNode = c;
    const o = new THREE.Mesh(g, m), z = new THREE.Vector3(...q.n), y = new THREE.Vector3(...q.u); y.addScaledVector(z, -y.dot(z)); if (y.lengthSq() < 1e-4) y.set(0, 0, 1).addScaledVector(z, -z.z); y.normalize();
    o.matrixAutoUpdate = false; o.matrix.makeBasis(y.clone().cross(z), y, z).setPosition(...q.p); o.visible = false; o.userData.noVoxel = true; o.userData.c = c; G.add(o); cards.push(o);
  }
  const eye = vec3(room.spot[0], 0.9, room.spot[2]), boxLo = vec3(...(room.walls?.[0] || light.haze.lo)), boxHi = vec3(...(room.walls?.[1] || light.haze.hi));
  function floorImage(P, n, N, V, NV, rough, dull) {
    const at = vec2(screenUV.x.oneMinus(), screenUV.y).toVar();
    const zF = U.mirrorV.mul(vec4(P, 1)).z.negate(), off = q => { const z = getViewPosition(q, mirrorZ.sample(q).r, U.mirrorI).z.negate(); return min(max(z.sub(zF), 0.02), 14).div(max(z, 0.3)).toVar(); };
    const a = rough.mul(rough), aside = a.mul(max(NV, 0.14)).mul(U.mirrorSize.y).div(U.mirrorSize.x).div(U.mirrorSize.z), own = off(at), by = [-1, -0.5, 0.5, 1].map(k => off(at.add(vec2(aside.mul(k), 0))));
    const ang = mix(own, by.reduce((s, v) => s.add(v), own).div(5), smoothstep(0, 0.2, by.reduce((s, v) => min(s, v), own))).toVar();
    const tilt = n.sub(N), side = normalize(cross(V, N)), tall = ang.mul(a).mul(1.1).div(U.mirrorSize.z).toVar(), wide = tall.mul(max(NV, 0.14));
    at.addAssign(vec2(dot(tilt, side).negate(), dot(tilt, V)).mul(ang).mul(U.break).div(U.mirrorSize.z));
    const lod = log2(max(wide.mul(U.mirrorSize.y).mul(1.5), tall.mul(U.mirrorSize.y).div(5)).max(1)).min(6).toVar(), sum = vec4(0).toVar(), W = float(0).toVar();
    Loop(13, ({i}) => {
      const t = float(i).sub(6).div(6), w = exp(t.mul(t).mul(-2));
      sum.addAssign(mirrorT.sample(at.add(vec2(0, t.mul(tall)))).level(lod).mul(w)); W.addAssign(w);
    });
    return mix(dull, sum.rgb.div(W), U.mirror.mul(smoothstep(0.9, 0.65, rough)));
  }

  const meshes = [], fl = [], corners = {}, small = new THREE.Matrix4().makeScale(...room.hi.map((v, i) => v - room.lo[i])).setPosition(...room.lo);
  for (const [name, M] of Object.entries(room.meshes)) {
    const at = {}, get = k => arr(M.attrs[k]);
    const buf = (k, norm, n = get(k)) => new THREE.BufferAttribute(n.a, n.k, norm);
    const c1 = M.attrs.c1 ? get('c1').a : null;
    at.position = buf('pos', true); at.nrm = buf('nrm', true); at.tint = buf('tint', true);
    if (!M.attrs.uv1) at.uvs = buf('uv0', !!room.uvk?.[name]);
    else { const a = get('uv0').a, b = get('uv1').a, q = new Float32Array(M.n * 4); for (let i = 0; i < M.n; i++) { q[4 * i] = a[2 * i]; q[4 * i + 1] = a[2 * i + 1]; q[4 * i + 2] = b[2 * i]; q[4 * i + 3] = b[2 * i + 1]; } at.uvs = new THREE.BufferAttribute(q, 4); }
    { const pos = get('pos').a, q = new Uint8Array(M.n * 4); for (let i = 0; i < M.n; i++) { const id = pos[4 * i + 3]; q[4 * i] = id & 255; q[4 * i + 1] = id >> 8; if (c1) { q[4 * i + 2] = c1[4 * i]; q[4 * i + 3] = c1[4 * i + 1]; } } at.mid = new THREE.BufferAttribute(q, 4, true); }
    if (M.attrs.uv2) at.uv2 = buf('uv2', false);
    if (M.attrs.luv) at.luv = buf('luv', true);
    else { const L = light.corners.meshes[name]; at.light = new THREE.BufferAttribute(cut(L.light, Uint16Array), 4, true); at.dir = new THREE.BufferAttribute(cut(L.dir, Int8Array), 4, true); }
    corners[name] = at;
    const index = new THREE.BufferAttribute(arr(M.index).a.slice(), 1);
    for (const g of M.groups) {
      const q = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(at)) q.setAttribute(k, a);
      q.setIndex(index); q.setDrawRange(g.start, g.count); q.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e3);
      const o = new THREE.Mesh(q, make(name, g)); o.frustumCulled = false; o.matrix.copy(small); o.matrixAutoUpdate = false; o.castShadow = o.receiveShadow = false; o.userData.noVoxel = true; o.userData.room = g.pipe; o.userData.mesh = name;
      o.renderOrder = {G: -9, P: -8, O: -7, C: -6, L: -5, F: 20, B: 1, X: 21}[g.pipe]; o.name = o.material.name; G.add(o); meshes.push(o); if (g.pipe === 'F' || g.pipe === 'X') fl.push(o);
    }
  }
  function floorOn() {
    const ext = room.hi.map((v, i) => v - room.lo[i]), C = 0.1, nx = Math.ceil(ext[0] / C), nz = Math.ceil(ext[2] / C);
    const mixed = (t, x, z) => { const w = t.is(x, z); return t.c[0].v.map((_, j) => t.c.reduce((s, c, i) => s + c.v[j] * w[i], 0)); };
    const read = o => {
      const at = o.geometry.attributes, ix = o.geometry.index.array, {start, count} = o.geometry.drawRange, has = ['uvs', 'uv2', 'tint', 'mid'].filter(k => at[k]), wide = has.map(k => at[k].itemSize), T = [];
      const corner = i => { const v = []; has.forEach((k, j) => { for (let c = 0; c < wide[j]; c++) v.push(at[k].getComponent(i, c)); }); return {x: at.position.getX(i) * ext[0] + room.lo[0], y: at.position.getY(i) * ext[1] + room.lo[1], z: at.position.getZ(i) * ext[2] + room.lo[2], v}; };
      for (let k = start; k < start + count; k += 3) {
        const [a, b, c] = [0, 1, 2].map(j => corner(ix[k + j])), det = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
        if (Math.abs(det) > 1e-6) T.push({c: [a, b, c], n: T.length, is: (x, z) => { const p = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / det, q = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / det; return [p, q, 1 - p - q]; }});
      }
      return {o, at, has, wide, all: wide.reduce((a, b) => a + b, 0), T, out: []};
    };
    const put = (f, a, b, c) => f.out.push(a, ...((b.z - a.z) * (c.x - a.x) > (b.x - a.x) * (c.z - a.z) ? [b, c] : [c, b]));
    const floors = fl.map(read), F = floors.find(f => f.o.userData.room === 'F');
    if (!F) return;
    if (!room.whole) {
    const {T, wide, all} = F, whose = new Int32Array(nx * nz).fill(-1), spot = k => [room.lo[0] + (k % nx + 0.5) * C, room.lo[2] + (Math.floor(k / nx) + 0.5) * C], ends = [0, 1].map(a => T.flatMap(t => t.c.map(c => a ? c.z : c.x))).map(v => [v.reduce((a, b) => Math.min(a, b)), v.reduce((a, b) => Math.max(a, b))]);
    for (const t of T) {
      const cells = (f, ax, n) => [Math.max(0, Math.floor((Math.min(...t.c.map(f)) - room.lo[ax]) / C)), Math.min(n - 1, Math.ceil((Math.max(...t.c.map(f)) - room.lo[ax]) / C))], [x0, x1] = cells(q => q.x, 0, nx), [z0, z1] = cells(q => q.z, 2, nz);
      for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) if (t.is(...spot(j * nx + i)).every(w => w > -1e-4)) whose[j * nx + i] = t.n;
    }
    const near = whose.slice(), val = Array.from(whose, (n, k) => n < 0 ? null : mixed(T[n], ...spot(k))), first = wide[0] + (F.at.uv2 ? wide[1] : 0), next = [];
    const inside = k => spot(k).every((v, a) => v > ends[a][0] && v < ends[a][1]), by = k => [k % nx ? k - 1 : -1, (k + 1) % nx ? k + 1 : -1, k - nx, k + nx].filter(q => q >= 0 && q < nx * nz);
    for (let k = 0; k < nx * nz; k++) if (whose[k] >= 0) next.push(k);
    for (let h = 0; h < next.length; h++) for (const q of by(next[h])) if (near[q] < 0 && inside(q)) { near[q] = near[next[h]]; val[q] = val[next[h]].slice(); next.push(q); }
    const holes = next.filter(k => whose[k] < 0);
    for (let n = 0; n < 240; n++) for (const k of n % 2 ? holes : [...holes].reverse()) { const r = by(k).filter(q => val[q]); for (let j = first; j < all; j++) { let s = 0; for (const q of r) s += val[q][j]; val[k][j] = s / r.length; } }
    const tone = (i, j) => { const r = [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]].filter(([a, b]) => a >= 0 && b >= 0 && a < nx && b < nz).map(([a, b]) => val[b * nx + a]).filter(Boolean); return r[0].map((_, c) => r.reduce((s, v) => s + v[c], 0) / r.length); };
    const lay = new Set(holes); for (const k of holes) for (const q of by(k)) lay.add(q);
    for (const k of lay) if (near[k] >= 0) {
      const t = T[near[k]], i = k % nx, j = Math.floor(k / nx), q = [[0, 0], [0, 1], [1, 1], [1, 0]].map(([a, b]) => { const x = room.lo[0] + (i + a) * C, z = room.lo[2] + (j + b) * C, v = tone(i + a, j + b), m = mixed(t, x, z); for (let c = 0; c < all; c++) if (c < first || c === all - 4 || c === all - 3) v[c] = c < first ? m[c] : t.c[0].v[c]; return {x, y: -0.002, z, v}; });
      put(F, q[0], q[1], q[2]); put(F, q[0], q[2], q[3]);
    }
    }
    const over = (piece, {ax, s, at}) => {
      const k = ax ? 'z' : 'x', far = c => (at - c[k]) * s, part = [];
      if (!piece.some(c => far(c) < 3)) return part;
      piece.forEach((c, i) => { const d = piece[(i + 1) % piece.length], p = far(c), q = far(d), w = p / (p - q); if (p >= 0) part.push(c); if (p * q < 0) part.push({x: c.x + (d.x - c.x) * w, y: c.y + (d.y - c.y) * w, z: c.z + (d.z - c.z) * w, v: c.v.map((v, j) => v + (d.v[j] - v) * w)}); });
      return part.map(c => ({...c, y: c.y + 0.001, [k]: 2 * at - c[k]}));
    };
    const spread = (f, m) => { for (let i = 2; i < m.length; i++) put(f, m[0], m[i - 1], m[i]); };
    for (const a of edges) for (const f of floors) for (const t of f.T) {
      const m = over(t.c, a);
      spread(f, m);
      if (!a.ax && m.length) for (const b of edges) if (b.ax) spread(f, over(m, b));
    }
    for (const {o, has, wide, out} of floors) if (out.length) {
      const g = new THREE.BufferGeometry(), n = out.length, set = (k, w, fn) => { const a = new Float32Array(n * w); out.forEach((q, i) => a.set(fn(q), i * w)); g.setAttribute(k, new THREE.BufferAttribute(a, w)); };
      set('position', 3, q => [(q.x - room.lo[0]) / ext[0], (q.y - room.lo[1]) / ext[1], (q.z - room.lo[2]) / ext[2]]); set('nrm', 4, () => [0, 1, 0, 1]);
      let c = 0; has.forEach((k, j) => { const from = c; set(k, wide[j], q => q.v.slice(from, from + wide[j])); c += wide[j]; });
      for (const [k, w] of o.geometry.attributes.luv ? [['luv', 2]] : [['light', 4], ['dir', 4]]) set(k, w, () => Array(w).fill(0));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e3);
      const m = new THREE.Mesh(g, o.material); m.frustumCulled = false; m.matrix.copy(small); m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = false;
      Object.assign(m.userData, {noVoxel: true, room: o.userData.room, mesh: 'more'}); m.renderOrder = o.renderOrder; m.name = o.name + ' more'; G.add(m); meshes.push(m); fl.push(m);
    }
  }
  if (ground && room.view?.only === 'person') try { floorOn(); } catch (e) { console.warn('Vice Studio: the floor ends where the room does', e); }
  const cuts = (room.cuts || []).map(c => ({...c, off: false})), idx = {}, e = new THREE.Vector3(), q = new THREE.Vector3();
  for (const o of meshes) idx[o.userData.mesh] = o.geometry.index;
  const crosses = (lo, hi, a, b, end) => {
    let t0 = 0, t1 = end;
    for (let i = 0; i < 3; i++) {
      const o = a.getComponent(i), d = b.getComponent(i) - o;
      if (Math.abs(d) < 1e-6) { if (o < lo[i] || o > hi[i]) return false; continue; }
      const p = (lo[i] - o) / d, r = (hi[i] - o) / d; t0 = Math.max(t0, Math.min(p, r)); t1 = Math.min(t1, Math.max(p, r));
      if (t0 > t1) return false;
    }
    return true;
  };
  const clear = (eye, points = []) => {
    if (!cuts.length) return false;
    const want = new Set(), far = points.map(v => q.copy(v).applyMatrix4(U.inv.value).clone());
    if (eye) e.copy(eye).applyMatrix4(U.inv.value);
    if (eye) for (const s of room.sides || []) if ((e.getComponent(s.ax) - s.at) * s.s > 0) for (const i of s.cut) want.add(i);
    cuts.forEach((c, i) => {
      if (want.has(i)) return;
      let n = 0; for (const v of far) if (crosses(c.lo, c.hi, e, v, 0.94) && ++n > 1) break;
      if (n > 1 || (n && c.off)) want.add(i);
    });
    for (const i of [...want]) for (const k of cuts[i].with || []) { want.add(k); for (const j of cuts[k].with || []) want.add(j); }
    let changed = false;
    cuts.forEach((c, i) => {
      if (want.has(i) === c.off) return;
      c.off = !c.off; changed = true;
      for (const [k, list] of Object.entries(c.parts)) for (let j = 0; j < list.length; j += 2) {
        const at = idx[k], a = list[j], n = list[j + 1], tri = at.away ||= new Uint8Array(at.count / 3), whole = at.whole ||= at.array.slice();
        for (let t = a / 3; t < (a + n) / 3; t++) if (c.off ? !tri[t]++ : !--tri[t]) { const x = t * 3; at.array[x + 1] = whole[c.off ? x : x + 1]; at.array[x + 2] = whole[c.off ? x : x + 2]; }
        at.addUpdateRange(a, n); at.needsUpdate = true;
      }
    });
    if (changed && gone) shadeGoes();
    return changed;
  };
  function shadeGoes() {
    const {data, width: w, height: h} = gone.image, sx = ground.size[0] / w, sz = ground.size[1] / h, soft = (v, a, b) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    const round = (c, r, f) => {
      const at = (v, ax) => (v - ground.lo[ax]) / (ax ? sz : sx) - 0.5, x0 = Math.max(0, Math.floor(at(c.lo[0] - r, 0))), x1 = Math.min(w - 1, Math.ceil(at(c.hi[0] + r, 0))), z0 = Math.max(0, Math.floor(at(c.lo[2] - r, 1))), z1 = Math.min(h - 1, Math.ceil(at(c.hi[2] + r, 1)));
      for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) { const x = ground.lo[0] + (i + 0.5) * sx, z = ground.lo[1] + (j + 0.5) * sz, k = j * w + i; data[k] = f(data[k], Math.max(c.lo[0] - x, x - c.hi[0], c.lo[2] - z, z - c.hi[2])); }
    };
    data.fill(0);
    for (const i of ground.cuts) if (cuts[i]?.off) round(cuts[i], ground.reach + 0.1, (v, o) => Math.max(v, 255 * (1 - soft(o, ground.reach * 0.6, ground.reach + 0.1))));
    for (const i of ground.cuts) if (cuts[i] && !cuts[i].off) round(cuts[i], 0.2, (v, o) => v * soft(o, 0, 0.2));
    gone.needsUpdate = true;
  }
  const taken = new Map(), put = (t, data) => { if (t.isCompressedTexture) t.mipmaps[0].data = data; else t.image.data = data; t.needsUpdate = true; };
  function relight(to) {
    if (to === made.light) return;
    const from = (at, T) => cut(at, T, to.buf);
    taken.set(made.light, [made.seen, made.round]);
    put(lightT, from(to.map.at)); put(dirT, from(to.dir.at));
    if (ground) { put(bareT, from(to.bare.at, Uint16Array).slice()); put(bareD, from(to.bare.dir).slice()); }
    if (made.airT) put(made.airT, from(to.haze.at, Uint16Array));
    for (const [name, {light: e, dir: d, tint: c}] of Object.entries(corners)) {
      const L = to.corners.meshes[name], T = to.tint?.[name];
      if (e) { e.array = from(L.light, Uint16Array); d.array = from(L.dir, Int8Array); e.needsUpdate = d.needsUpdate = true; }
      if (!T && !c.own) continue;
      c.array.set(c.own ||= c.array.slice());
      if (T) { const q = from(T.c); from(T.i, Uint32Array).forEach((i, k) => { for (let j = 0; j < 3; j++) c.array[4 * i + j] = q[3 * k + j]; }); }
      c.needsUpdate = true;
    }
    middle(to).forEach((v, i) => probe[i].value.set(...v)); top.value = to.corners.top;
    glows(to); tableT.needsUpdate = true;
    if (K) keyC.value.set(...to.key.c).multiplyScalar(to.key.top);
    (to.cards || []).forEach((q, i) => cards[i]?.userData.c.value.set(...q.c));
    made.light = to; made.key = lampOf(to);
    const [seen, round] = taken.get(to) || [];
    if (seen) { made.mirrors(seen); made.rounds(round); } else { made.seen = null; U.spec.value = 0; }
  }
  Object.assign(made, {group: G, U, meshes, clear, around, pmrem, relight, key: lampOf(light), floor: fl, env, cards, shadeT, silT, underT, mirrorT, mirrorZ, room, light, arrays, whole: !!room.whole,
    mirrors(t) { made.seen = t; for (const n of env.seen) n.value = t; U.spec.value = 1; },
    without(take) { const g = U.glow.value; U.glow.value = 0; for (const c of cards) c.visible = false; try { made.round = take(); } finally { U.glow.value = g; for (const c of cards) c.visible = true; } made.rounds(made.round); },
    rounds(t) { made.round = t; for (const n of env.round) n.value = t; },
    paint(on) { U.full.value = on ? 1 : 0; if (on) clear(null); for (const c of cards) c.visible = on; if (on) { made.was = [U.shade.value, U.mirror.value, U.sil.value]; U.shade.value = U.mirror.value = U.sil.value = 0; } else if (made.was) [U.shade.value, U.mirror.value, U.sil.value] = made.was; }});
  return made;
}

export function drawMirror(made, renderer, scene, camera, {scale = 0.5, w, h, few = false, smooth = false, like = null}) {
  const {U} = made, M = made.mirror ||= {cam: new THREE.PerspectiveCamera(), flip: new THREE.Matrix4().makeScale(1, -1, 1), side: new THREE.Matrix4().makeScale(-1, 1, 1)};
  const W = Math.max(64, Math.round(w * scale)), H = Math.max(64, Math.round(h * scale));
  const main = like?.renderTarget?.textures, kind = main ? main.map(t => [t.name, t.format, t.type]).join() : '';
  if (M.rt && M.kind !== kind) { M.rt.dispose(); M.rt = null; }
  if (!M.rt) {
    M.kind = kind;
    M.rt = new THREE.RenderTarget(W, H, {count: main?.length || 1, type: THREE.HalfFloatType, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter});
    M.rt.depthTexture = new THREE.DepthTexture(W, H); M.rt.texture.name = 'room mirror';
    main?.forEach((t, i) => { const x = M.rt.textures[i]; x.name = t.name; x.format = t.format; x.type = t.type; if (i) { x.generateMipmaps = false; x.minFilter = THREE.LinearFilter; } });
    made.mirrorT.value = M.rt.texture; made.mirrorZ.value = M.rt.depthTexture;
  } else if (M.rt.width !== W || M.rt.height !== H) M.rt.setSize(W, H);
  const c = M.cam;
  c.matrixWorld.copy(M.flip).multiply(camera.matrixWorld).multiply(M.side); c.matrixAutoUpdate = false; c.matrixWorldAutoUpdate = false; c.matrixWorldInverse.copy(c.matrixWorld).invert();
  c.near = camera.near; c.far = camera.far; c.coordinateSystem = camera.coordinateSystem; c.projectionMatrix.copy(camera.projectionMatrix); c.projectionMatrix.elements[8] *= -1;
  if (smooth) {
    const k = M.turn = (M.turn || 0) % 32 + 1, spot = b => { let f = 1, r = 0; for (let i = k; i; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r * 2 - 1; };
    c.projectionMatrix.elements[8] += spot(2) / W; c.projectionMatrix.elements[9] += spot(3) / H;
  }
  {
    const p = c.projectionMatrix.elements, f = M.plane ||= new THREE.Plane(), gpu = c.coordinateSystem === THREE.WebGPUCoordinateSystem; f.normal.set(0, 1, 0); f.constant = -0.003; f.applyMatrix4(c.matrixWorldInverse);
    const n = f.normal, k = (gpu ? 1 : 2) / (n.x * (Math.sign(n.x) + p[8]) / p[0] + n.y * (Math.sign(n.y) + p[9]) / p[5] - n.z + f.constant * (1 + p[10]) / p[14]);
    p[2] = n.x * k; p[6] = n.y * k; p[10] = n.z * k + (gpu ? 0 : 1); p[14] = f.constant * k;
  }
  c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
  U.mirrorV.value.copy(c.matrixWorldInverse).multiply(made.group.matrixWorld); U.mirrorI.value.copy(c.projectionMatrixInverse); U.mirrorSize.value.set(W, H, 2 / c.projectionMatrix.elements[5]);
  const rt = renderer.getRenderTarget(), mr = renderer.getMRT(), ac = renderer.autoClear, tm = renderer.toneMapping, was = [U.full.value, U.glow.value], off = made.meshes.filter(o => o.visible && (o.userData.room === 'F' || o.userData.room === 'X' || (few && o.userData.room !== 'G')));
  for (const o of off) o.visible = false;
  U.full.value = made.signs ? 0 : 1; if (made.signs) U.glow.value *= made.signs; U.mirror.value = 0; renderer.setMRT(main ? like.getMRT() : null); renderer.setRenderTarget(M.rt); if (main) velocity.updateAfter = () => {}; renderer.autoClear = true; renderer.toneMapping = THREE.NoToneMapping;
  try { renderer.render(scene, c); } finally {
    delete velocity.updateAfter; renderer.setRenderTarget(rt); renderer.setMRT(mr); renderer.autoClear = ac; renderer.toneMapping = tm;
    for (const o of off) o.visible = true;
    [U.full.value, U.glow.value] = was; U.mirror.value = 1;
  }
}

export function floorShade(made, renderer) {
  const {U, light} = made, SIZE = 1024, mask = new THREE.RenderTarget(SIZE, SIZE, {depthBuffer: false, generateMipmaps: false}), sum = new THREE.RenderTarget(SIZE * 2, SIZE, {type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false}), [out, spare] = [SIZE, 8].map(n => new THREE.RenderTarget(n, n, {type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false}));
  const L = uniform(new THREE.Vector4()), D = uniform(new THREE.Vector4()), C = uniform(new THREE.Color()), soft = uniform(0.35), at = uniform(new THREE.Vector4(0, 0, 8, 8)), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), S = {todo: 0, done: 0, key: '', rows: []}; let lamps = light.lamps || [];
  const [underSum, under] = [512, 512].map(n => new THREE.RenderTarget(n, n, {type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false}));
  const flat = new THREE.MeshBasicNodeMaterial({side: THREE.DoubleSide, depthTest: false, depthWrite: false, fog: false});
  flat.colorNode = vec3(1);
  flat.vertexNode = Fn(() => {
    const p = positionGeometry, w = mix(float(1), L.y.sub(p.y), L.w), X = mix(p.xz.sub(L.xz.div(max(L.y, 1e-3)).mul(p.y)), p.xz.mul(L.y).sub(L.xz.mul(p.y)), L.w), q = X.sub(at.xy.mul(w)).div(at.zw.mul(0.5));
    return vec4(q.x, q.y.negate(), w.mul(0.5), w);
  })();
  const outline = light.key ? new THREE.RenderTarget(512, 512, {depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter}) : null, seen = outline && new THREE.MeshBasicNodeMaterial({side: THREE.DoubleSide, depthTest: false, depthWrite: false, fog: false});
  if (seen) { seen.colorNode = vec3(1); seen.vertexNode = U.silM.mul(vec4(positionGeometry, 1)); }
  const body = new THREE.Mesh(new THREE.BufferGeometry(), flat), world = new THREE.Scene(); body.frustumCulled = false; world.add(body);
  const hubs = new THREE.Mesh(new THREE.BufferGeometry(), flat), wheels = new THREE.Scene(); hubs.frustumCulled = false; wheels.add(hubs);
  const add = new THREE.MeshBasicNodeMaterial({depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, fog: false}), maskT = texture(mask.texture), sumT = texture(sum.texture);
  add.colorNode = Fn(() => {
    const q = uv(), left = step(q.x, 0.5), here = vec2(q.x.mul(2).fract(), q.y.oneMinus()), X = here.sub(0.5).mul(at.zw).add(at.xy), v = vec3(L.x.sub(X.x), L.y, L.z.sub(X.y)), d2 = dot(v, v), l = v.div(sqrt(d2));
    const cone = smoothstep(D.w, mix(D.w, 1, soft).add(1e-4), dot(l, D.xyz).negate()), face = mix(max(dot(l, D.xyz).negate(), 0), cone, step(-0.5, D.w)), e = mix(float(1), face.mul(l.y).div(d2), L.w);
    return vec4(C.mul(e).mul(mix(float(1), maskT.sample(here).r.oneMinus(), left)), 1);
  })();
  const last = new THREE.MeshBasicNodeMaterial({depthTest: false, depthWrite: false, fog: false});
  last.colorNode = Fn(() => {
    const q = vec2(uv().x, uv().y.oneMinus()).toVar(), a = vec3(0).toVar(), b = vec3(0).toVar();
    for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) { const w = Math.exp(-(x * x + y * y) / 3.5), k = saturate(q.add(vec2(x, y).mul(1.5 / SIZE))); a.addAssign(sumT.sample(vec2(k.x.mul(0.5).min(0.4995), k.y)).rgb.mul(w)); b.addAssign(sumT.sample(vec2(k.x.mul(0.5).add(0.5).max(0.5005), k.y)).rgb.mul(w)); }
    return vec4(mix(vec3(1), saturate(a.div(max(b, vec3(1e-6)))), step(1e-5, b)), 1);
  })();
  const addU = new THREE.MeshBasicNodeMaterial({depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, fog: false}), lastU = new THREE.MeshBasicNodeMaterial({depthTest: false, depthWrite: false, fog: false}), underSumT = texture(underSum.texture);
  addU.colorNode = Fn(() => {
    const here = vec2(uv().x, uv().y.oneMinus()), X = here.sub(0.5).mul(at.zw).add(at.xy), v = vec3(L.x.sub(X.x), L.y, L.z.sub(X.y)), d2 = dot(v, v);
    return vec4(C.mul(L.y).div(d2.mul(sqrt(d2))).mul(maskT.sample(here).r.oneMinus()), 1);
  })();
  lastU.colorNode = Fn(() => {
    const q = vec2(uv().x, uv().y.oneMinus()).toVar(), a = vec3(0).toVar(); let W = 0;
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) { const w = Math.exp(-(x * x + y * y) / 1.6); W += w; a.addAssign(underSumT.sample(saturate(q.add(vec2(x, y).mul(1.3 / 512)))).rgb.mul(w)); }
    return vec4(a.div(W), 1);
  })();
  const addQ = new THREE.QuadMesh(add), lastQ = new THREE.QuadMesh(last), addUQ = new THREE.QuadMesh(addU), lastUQ = new THREE.QuadMesh(lastU), clear = new THREE.Color(0);
  const draw = fn => {
    const rt = renderer.getRenderTarget(), mr = renderer.getMRT(), ac = renderer.autoClear, tm = renderer.toneMapping, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
    renderer.setMRT(null); renderer.toneMapping = THREE.NoToneMapping; renderer.setClearColor(clear, 0);
    try { fn(); } finally { renderer.setRenderTarget(rt); renderer.setMRT(mr); renderer.autoClear = ac; renderer.toneMapping = tm; renderer.setClearColor(cc, ca); }
  };
  S.take = (q, wide, neon) => {
    body.geometry.dispose(); body.geometry = q.geo;
    hubs.geometry.dispose(); hubs.geometry = neon?.geo || new THREE.BufferGeometry(); S.rows = q.n && neon ? neon.rows : [];
    S.wide = wide; S.todo = q.n ? lamps.length + S.rows.length : 0; S.done = 0; if (!q.n) U.shade.value = U.sil.value = U.under.value = 0;
    return q.n;
  };
  S.step = (n, ask) => {
    if (S.done >= S.todo) return false;
    if (ask) n = 1;
    draw(() => {
      if (!S.done) { at.value.set(made.room.spot[0], made.room.spot[2], S.wide, S.wide); for (const t of S.rows.length ? [sum, underSum] : [sum]) { renderer.setRenderTarget(t); renderer.clear(); } }
      if (!S.done && outline) { body.material = seen; renderer.autoClear = true; renderer.setRenderTarget(outline); renderer.render(world, cam); body.material = flat; made.silT.value = outline.texture; U.sil.value = ask ? 0 : 1; }
      const row = r => {
        L.value.set(...r.p, 1); C.value.setRGB(...r.c);
        renderer.autoClear = true; renderer.setRenderTarget(mask); renderer.render(wheels, cam);
        renderer.autoClear = false; renderer.setRenderTarget(underSum); addUQ.render(renderer);
      };
      if (ask && S.rows.length) row(S.rows[0]);
      for (let i = 0; i < n && S.done < S.todo; i++, S.done++) {
        if (S.done >= lamps.length) { row(S.rows[S.done - lamps.length]); continue; }
        const l = lamps[S.done]; L.value.set(...l.p, l.dir ? 0 : 1); D.value.set(...(l.n || [0, -1, 0]), l.cos ?? -1); soft.value = l.soft ?? 0.35; C.value.setRGB(...l.c);
        renderer.autoClear = true; renderer.setRenderTarget(mask); renderer.render(world, cam);
        renderer.autoClear = false; renderer.setRenderTarget(sum); addQ.render(renderer);
      }
      if (S.done >= S.todo || ask) { renderer.autoClear = true; renderer.setRenderTarget(ask ? spare : out); lastQ.render(renderer); if (S.rows.length) { renderer.setRenderTarget(ask ? spare : under); lastUQ.render(renderer); } if (!ask) { made.shadeT.value = out.texture; made.underT.value = under.texture; U.under.value = S.rows.length ? 1 : 0; U.shadeAt.value.copy(at.value); U.shade.value = 1; } }
    });
    if (ask) S.done = 0; else if (S.done >= S.todo) for (const t of [sum, mask, underSum]) t.dispose();
    return S.done < S.todo;
  };
  S.relight = to => { lamps = to.lamps || []; };
  S.dispose = () => { for (const t of [outline, mask, sum, out, spare, underSum, under]) t?.dispose(); body.geometry.dispose(); hubs.geometry.dispose(); };
  return S;
}

let cloudT = null;
function smokeT(S = 32) {
  if (cloudT) return cloudT;
  let seed = 11; const rnd = () => ((seed = Math.imul(seed ^ seed >>> 15, 1 | seed) + 0x6D2B79F5 | 0) >>> 0) / 4294967296, F = new Float32Array(S ** 3);
  for (const [n, k] of [[4, 1], [8, 0.6], [16, 0.32]]) {
    const g = new Float32Array(n ** 3).map(() => rnd() * 2 - 1), e = t => t * t * (3 - 2 * t), at = (x, y, z) => g[((z % n) * n + y % n) * n + x % n];
    for (let z = 0, q = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++, q++) {
      const u = x / S * n, v = y / S * n, w = z / S * n, i = u | 0, j = v | 0, l = w | 0, a = e(u - i), b = e(v - j), c = e(w - l), m = (p, r, t) => p + (r - p) * t;
      F[q] += k * m(m(m(at(i, j, l), at(i + 1, j, l), a), m(at(i, j + 1, l), at(i + 1, j + 1, l), a), b), m(m(at(i, j, l + 1), at(i + 1, j, l + 1), a), m(at(i, j + 1, l + 1), at(i + 1, j + 1, l + 1), a), b), c);
    }
  }
  const px = new Uint8Array(S ** 3); for (let i = 0; i < px.length; i++) px[i] = Math.max(0, Math.min(255, F[i] * 105 + 127.5));
  cloudT = new THREE.Data3DTexture(px, S, S, S); Object.assign(cloudT, {format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, unpackAlignment: 1, needsUpdate: true});
  return cloudT;
}

export function airNode(made, depth, camera, steps = 40, keep = null) {
  const {U, light, room} = made, h = light.haze, t = new THREE.Data3DTexture(new Uint16Array(light.buf, h.at[0], h.at[1] / 2), ...h.size);
  Object.assign(t, {format: THREE.RGBAFormat, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, unpackAlignment: 1, needsUpdate: true}); made.airT = t;
  const A = made.air = {thick: uniform(0.02), gain: uniform(1), sun: uniform(1), far: uniform(0), wisps: uniform(0), drift: uniform(0)}, smoke = smokeT(), lo = vec3(...h.lo), box = vec3(...h.hi.map((v, i) => v - h.lo[i])), world = uniform(camera.matrixWorld), back = uniform(camera.projectionMatrixInverse), sun = light.sun;
  const march = Fn(() => {
    const v = getViewPosition(screenUV, depth.sample(screenUV).r, back), M = U.inv.mul(world), a = M.mul(vec4(0, 0, 0, 1)).xyz.toVar(), b = M.mul(vec4(v, 1)).xyz, way = b.sub(a), len = min(length(way), 45).toVar(), d = normalize(way).toVar();
    const fwd = d.greaterThanEqual(0), safe = fwd.select(max(d, vec3(1e-4)), min(d, vec3(-1e-4))), p0 = lo.sub(a).div(safe), p1 = lo.add(box).sub(a).div(safe), n0 = min(p0, p1), n1 = max(p0, p1);
    const from = max(max(n0.x, max(n0.y, n0.z)), 0).toVar(), to = max(min(min(n1.x, min(n1.y, n1.z)), len), from).toVar(), span = to.sub(from), sum = vec3(0).toVar();
    Loop(steps, ({i}) => {
      const s0 = float(i).div(steps), s1 = float(i).add(1).div(steps), t0 = from.add(span.mul(s0.mul(s0.mul(0.5).add(0.5)))), t1 = from.add(span.mul(s1.mul(s1.mul(0.5).add(0.5)))), tm = t0.add(t1).mul(0.5), p = a.add(d.mul(tm));
      const f = texture3D(t, p.sub(lo).div(box)).level(0).rgb.toVar();
      if (sun) {
        const k = float(sun.x).sub(p.x).div(sun.to[0]), y = p.y.add(k.mul(sun.to[1])), z = p.z.add(k.mul(sun.to[2])); let on = float(0);
        for (const [z0, z1, y0, y1] of sun.windows) on = on.add(smoothstep(z0 - 0.05, z0 + 0.05, z).mul(smoothstep(z1 + 0.05, z1 - 0.05, z)).mul(smoothstep(y0 - 0.05, y0 + 0.05, y)).mul(smoothstep(y1 + 0.05, y1 - 0.05, y)));
        f.addAssign(vec3(...sun.c).mul(on).mul(A.sun).mul(smoothstep(0.5, 8, tm)));
      }
      const w = texture3D(smoke, p.mul(vec3(0.07, 0.34, 0.11)).add(vec3(A.drift, 0, A.drift.mul(0.4)))).level(0).r.mul(0.65).add(texture3D(smoke, p.mul(vec3(0.19, 0.81, 0.27)).add(vec3(A.drift.mul(-1.7), A.drift.mul(0.3), 0))).level(0).r.mul(0.35));
      sum.addAssign(f.mul(exp(tm.mul(A.thick).negate())).mul(t1.sub(t0)).mul(w.sub(0.5).mul(A.wisps).add(1).max(0.05)));
    });
    return vec4(sum, len);
  });
  const lay = (colour, v) => vec4(colour.rgb.mul(exp(v.w.mul(A.thick).negate())).add(v.rgb.mul(A.thick).mul(0.25).mul(A.gain)), colour.a);
  if (!keep) return Fn(([colour]) => lay(colour, march()));
  const T = keep(march()), few = uniform(new THREE.Vector2(1, 1)).onRenderUpdate((_, self) => { const i = T.value.image; self.value.set(i.width, i.height); });
  return Fn(([colour]) => {
    const long = q => min(length(getViewPosition(q, depth.sample(q).r, back)), 45), own = long(screenUV).toVar(), at = screenUV.mul(few).sub(0.5).toVar(), lo = floorNode(at).toVar(), f = at.sub(lo).toVar(), sum = vec3(0).toVar(), n = float(0).toVar();
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const s = T.sample(lo.add(vec2(x + 0.5, y + 0.5)).div(few)).toVar(), w = (x ? f.x : f.x.oneMinus()).mul(y ? f.y : f.y.oneMinus()).add(1e-3).div(abs(s.w.sub(own)).div(own.mul(0.02).add(0.02)).add(1)).toVar();
      sum.addAssign(s.rgb.mul(w)); n.addAssign(w);
    }
    return lay(colour, vec4(sum.div(n), own));
  });
}

const Q = new THREE.QuadMesh();
class Focus extends THREE.Node {
  static get type() { return 'ViceRoomFocus'; }
  constructor(src, depth, camera) {
    super('vec4');
    Object.assign(this, {src, depth, updateBeforeType: THREE.NodeUpdateType.FRAME, F: {at: uniform(4), k: uniform(0), most: uniform(0.013)}, full: uniform(new THREE.Vector2(1, 1)), back: uniform(camera.projectionMatrixInverse), steps: []});
    this.rts = [0, 1].map(() => { const r = new THREE.RenderTarget(1, 1, {depthBuffer: false, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter}); r.texture.generateMipmaps = false; return r; });
  }
  setup(builder) {
    const {F, src, depth, rts, full, back} = this, shared = context(builder.getSharedContext()), one = vec2(1).div(full), wide = vec2(full.y.div(full.x), 1);
    const blur = q => { const z = getViewPosition(q, depth.sample(q).r, back).z.negate().toVar(); return min(max(z.sub(F.at), 0).div(max(z, 0.1)).mul(F.k), F.most); };
    this.steps.forEach(q => q.mat.dispose()); this.steps = [];
    const draw = (rt, node, name) => { const mat = new THREE.NodeMaterial(); mat.contextNode = shared; mat.fragmentNode = node; mat.name = 'room focus ' + name; this.steps.push({rt, mat}); };
    draw(rts[0], Fn(() => {
      const sum = vec4(0).toVar(), n = float(1e-5).toVar();
      for (const [x, y] of [[0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) { const q = uv().add(one.mul(vec2(x, y))), r = blur(q).toVar(), w = r.add(1e-6); sum.addAssign(vec4(min(src.sample(q).rgb, vec3(40)).mul(w), r)); n.addAssign(w); }
      return vec4(sum.rgb.div(n.sub(1e-5).max(1e-6)), sum.a.mul(0.25));
    })(), 'half');
    draw(rts[1], Fn(() => {
      const t = texture(rts[0].texture), at = uv(), mid = t.sample(at).toVar(), R = mid.a.toVar(), px = one.mul(2);
      for (const [x, y] of [[1.5, 1.5], [-1.5, 1.5], [1.5, -1.5], [-1.5, -1.5]]) R.assign(max(R, t.sample(at.add(px.mul(vec2(x, y)))).a));
      const sum = vec3(0).toVar(), n = float(0).toVar(), N = 30, soft = px.y;
      for (let i = 0; i < N; i++) {
        const r = Math.sqrt((i + 0.5) / N), a = i * 2.39996323, s = t.sample(at.add(wide.mul(R).mul(vec2(r * Math.cos(a), r * Math.sin(a))))).toVar(), w = smoothstep(R.mul(r).sub(soft), R.mul(r).add(soft.mul(0.25)), s.a).add(1e-4);
        sum.addAssign(s.rgb.mul(w)); n.addAssign(w);
      }
      return vec4(sum.div(n), R);
    })(), 'spread');
    return Fn(() => { const at = screenUV, own = src.sample(at).toVar(), r = blur(at).mul(full.y); return vec4(mix(own.rgb, texture(rts[1].texture).sample(at).rgb, smoothstep(0.5, 2, r)), own.a); })();
  }
  updateBefore({renderer}) {
    const was = this.state = THREE.RendererUtils.resetRendererState(renderer, this.state), size = renderer.getDrawingBufferSize(new THREE.Vector2()), t = this.src.value?.image;
    this.full.value.set(t?.width || size.x, t?.height || size.y);
    for (const r of this.rts) { const w = Math.max(1, Math.round(this.full.value.x / 2)), h = Math.max(1, Math.round(this.full.value.y / 2)); if (r.width !== w || r.height !== h) r.setSize(w, h); }
    for (const {rt, mat} of this.steps) { Q.material = mat; Q.name = mat.name; renderer.setRenderTarget(rt); Q.render(renderer); }
    THREE.RendererUtils.restoreRendererState(renderer, was);
  }
  set(far, open, fov) { const f = 12 / Math.tan(fov * Math.PI / 360); this.F.at.value = far; this.F.k.value = 0.5 * open * f / Math.max(100, far * 1000 - f) / 24; }
  dispose() { super.dispose(); this.rts.forEach(r => r.dispose()); this.steps.forEach(q => q.mat.dispose()); }
}
export const focus = (src, depth, camera) => new Focus(src, depth, camera);

class Lens extends THREE.Node {
  static get type() { return 'ViceRoomLens'; }
  constructor(src) {
    super('vec4');
    this.src = src; this.updateBeforeType = THREE.NodeUpdateType.FRAME;
    this.F = {ev: uniform(0.55), glow: uniform(0.1), detail: uniform(1.2), high: uniform(1), low: uniform(1.05), sat: uniform(1.15), con: uniform(1.25), rim: uniform(0.4), sharp: uniform(0.15), auto: uniform(0), mean: uniform(-2.5), wb: uniform(new THREE.Color(1, 1, 1))};
    this.W = [0.712, 0.588, 0.449, 0.384, 0.345, 0.325]; this.steps = [];
    const rt = (div, type = THREE.HalfFloatType) => { const r = new THREE.RenderTarget(1, 1, {depthBuffer: false, type}); r.texture.generateMipmaps = false; r.div = div; return r; };
    this.down = this.W.map((_, i) => rt(2 << i)); this.up = this.W.slice(1).map((_, i) => rt(2 << i)); this.logs = rt(8); this.small = [rt(16), rt(16), rt(16)]; this.eye = rt(0);
  }
  setup(builder) {
    const {F, W, down, up, logs, small, src} = this, shared = context(builder.getSharedContext()), T = r => texture(r.texture), px = r => vec2(1).div(r.size ||= uniform(new THREE.Vector2(1, 1)));
    for (const r of [...down, ...up, logs, ...small]) r.size ||= uniform(new THREE.Vector2(1, 1));
    this.steps.forEach(q => q.mat.dispose()); this.steps = [];
    const draw = (rt, node, name) => { const mat = new THREE.NodeMaterial(); mat.contextNode = shared; mat.fragmentNode = node; mat.name = 'room lens ' + name; this.steps.push({rt, mat}); };
    const half = (t, size) => { const d = vec2(1).div(size), q = uv(); return t.sample(q.add(d.mul(vec2(1, 1)))).add(t.sample(q.add(d.mul(vec2(-1, 1))))).add(t.sample(q.add(d.mul(vec2(1, -1))))).add(t.sample(q.add(d.mul(vec2(-1, -1))))).mul(0.25); };
    this.full ||= uniform(new THREE.Vector2(1, 1));
    down.forEach((r, i) => draw(r, i ? half(T(down[i - 1]), down[i - 1].size) : vec4(min(half(src, this.full).rgb, vec3(400)), 1), 'down ' + i));
    const tent = (t, size) => { const d = vec2(1).div(size), q = uv(), at = (x, y, w) => t.sample(q.add(d.mul(vec2(x, y)))).mul(w); return at(0, 0, 0.25).add(at(1, 0, 0.125)).add(at(-1, 0, 0.125)).add(at(0, 1, 0.125)).add(at(0, -1, 0.125)).add(at(1, 1, 0.0625)).add(at(-1, 1, 0.0625)).add(at(1, -1, 0.0625)).add(at(-1, -1, 0.0625)); };
    for (let i = up.length - 1; i >= 0; i--) draw(up[i], T(down[i]).sample(uv()).mul(W[i]).add(i === up.length - 1 ? tent(T(down[i + 1]), down[i + 1].size).mul(W[i + 1]) : tent(T(up[i + 1]), up[i + 1].size)), 'up ' + i);
    const L = c => log2(max(dot(c, LUM), 1e-4)), q8 = vec2(1).div(down[1].size);
    draw(logs, (() => { let s = vec2(0); for (const [x, y] of [[0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) { const l = L(T(down[1]).sample(uv().add(q8.mul(vec2(x, y)))).rgb); s = s.add(vec2(l, l.mul(l))); } return vec4(s.mul(0.25), 0, 1); })(), 'logs');
    const wide = (t, dir) => { let s = t.sample(uv()).mul(0.0997), d = vec2(1).div(small[0].size).mul(dir); for (const [o, w] of [[1.477, 0.1864], [3.447, 0.1455], [5.417, 0.0896], [7.389, 0.0434]]) s = s.add(t.sample(uv().add(d.mul(o))).add(t.sample(uv().sub(d.mul(o)))).mul(w * 0.9683)); return s; };
    draw(small[0], wide(T(logs), vec2(1, 0)), 'logs x'); draw(small[1], wide(T(small[0]), vec2(0, 1)), 'logs y');
    draw(small[2], (() => { const m = T(small[1]).sample(uv()), v = max(m.y.sub(m.x.mul(m.x)), 0), a = v.div(v.add(0.7)); return vec4(a, m.x.mul(a.oneMinus()), m.x, 1); })(), 'fit');
    draw(small[0], wide(T(small[2]), vec2(1, 0)), 'fit x'); draw(small[1], wide(T(small[0]), vec2(0, 1)), 'fit y');
    draw(this.eye, (() => { let s = float(0), all = 0; for (let j = 0; j < 6; j++) for (let i = 0; i < 10; i++) { const x = (i + 0.5) / 10, y = (j + 0.5) / 6, w = Math.exp(-((x - 0.5) ** 2 + (y - 0.5) ** 2) / 0.18); s = s.add(L(T(down[5]).sample(vec2(x, y)).rgb).mul(w)); all += w; } return vec4(s.div(all), 0, 0, 1); })(), 'eye');
    const total = W.reduce((a, b) => a + b), mid = Math.log2(0.18), eye = T(this.eye);
    return Fn(() => {
      const ev = F.ev.add(clamp(F.mean.sub(eye.sample(vec2(0.5)).r).mul(F.auto), -0.8, 0.8)).toVar();
      const at = screenUV, one = vec2(1).div(this.full), own = src.sample(at).rgb.toVar(), l0 = dot(own, LUM), ln = float(0).toVar();
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ln.addAssign(dot(src.sample(at.add(one.mul(vec2(x, y)))).rgb, LUM).mul(0.25));
      own.mulAssign(l0.sub(ln).div(max(max(l0, ln), 1e-4)).mul(F.sharp).add(1));
      const c = mix(own, tent(T(up[0]), up[0].size).rgb.div(total), F.glow).mul(exp2(ev)).mul(F.wb).toVar(), l = L(c), q = T(small[1]).sample(at), base = mix(q.x.mul(l.sub(ev)).add(q.y), q.z, 0.3).add(ev), d = base.sub(mid);
      c.mulAssign(exp2(d.mul(mix(F.low, F.high, step(0, d))).add(mid).add(l.sub(base).mul(F.detail)).sub(l)));
      const r = length(at.sub(0.5).mul(vec2(this.full.x.div(this.full.y), 1))), v = c.mul(pow(saturate(r.sub(0.2)), 1.5).mul(F.rim).oneMinus());
      const y = film(pow(max(v, vec3(1e-6)).div(0.18), vec3(F.con)).mul(0.18)), k = saturate(mix(vec3(dot(y, LUM)), y, F.sat));
      const shown = mix(pow(max(k, vec3(1e-6)), vec3(1 / 2.4)).mul(1.055).sub(0.055), k.mul(12.92), step(k, vec3(0.0031308)));
      return vec4(shown.add(fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189)).sub(0.5).div(255)), 1);
    })();
  }
  updateBefore({renderer}) {
    const was = this.state = THREE.RendererUtils.resetRendererState(renderer, this.state), size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.full.value.copy(size);
    for (const r of [...this.down, ...this.up, this.logs, ...this.small]) { const w = Math.max(1, Math.round(size.x / r.div)), h = Math.max(1, Math.round(size.y / r.div)); if (r.width !== w || r.height !== h) r.setSize(w, h); r.size.value.set(w, h); }
    for (const {rt, mat} of this.steps) { Q.material = mat; Q.name = mat.name; renderer.setRenderTarget(rt); Q.render(renderer); }
    THREE.RendererUtils.restoreRendererState(renderer, was);
  }
  dispose() { super.dispose(); for (const r of [...this.down, ...this.up, this.logs, this.eye, ...this.small]) r.dispose(); this.steps.forEach(q => q.mat.dispose()); }
}
const film = x => {
  const m = 0.22, l0 = (1 - m) * 0.4, S0 = m + l0, C = 1 / (1 - S0), e = saturate(x.div(m)), w0 = e.mul(e).mul(e.mul(-2).add(3)).oneMinus(), w2 = step(S0, x), w1 = w0.oneMinus().sub(w2);
  return pow(max(x, vec3(1e-6)).div(m), vec3(1.33)).mul(m).mul(w0).add(x.mul(w1)).add(exp(x.sub(S0).mul(-C)).mul(1 - S0).oneMinus().mul(w2));
};
export const lens = src => new Lens(src);
