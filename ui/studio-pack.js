const PARTS = [1035468,1017992,1044206,1043656,1034368,1048300,1048264,1043584,1034240,1048556,1048192,1042432,1048552,1048320,1048560,1044480,1046288,131214,553216,133326,131212,553744,536832,1019086,133260,536848,157286,145004,530408,528368,160142,145820,1026730,1044720,416346,537548,146492,546218,1021590,1025370,160718,529352,143948,146396,158102,1033020,1022310,394848,393842,132324,413248,534304,1034550,1020780,145862,156572,1020726,1023174,1016190,1042200,1035504,135116,161604,1044002];
const LEAST = 256, MOST = 8;

const CODE = `
struct Part {at: u32, row: u32, wide: u32, high: u32, w: u32, h: u32, srgb: u32, none: u32}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<uniform> U: Part;
@group(0) @binding(2) var<storage, read_write> outp: array<vec4u>;
@group(0) @binding(3) var<storage, read_write> lost: atomic<u32>;
const PARTS = array<u32, 64>(${PARTS.map(v => v + 'u').join(',')});
const W4 = array<f32, 16>(0., 4., 9., 13., 17., 21., 26., 30., 34., 38., 43., 47., 51., 55., 60., 64.);
const W3 = array<f32, 8>(0., 9., 18., 27., 37., 46., 55., 64.);
var<private> px: array<vec4f, 16>;
struct Fit {a: vec4f, b: vec4f, p: vec2u, err: f32, ids: vec2u}
fn idOf(v: vec2u, i: u32) -> u32 { return (select(v.x, v.y, i > 7u) >> ((i & 7u) * 4u)) & 15u; }
fn idAt(n: u32, i: u32) -> vec2u { let q = n << ((i & 7u) * 4u); return select(vec2u(q, 0u), vec2u(0u, q), i > 7u); }

fn stored(c: vec4f) -> vec4f {
  if (U.srgb == 0u) { return c; }
  let v = select(1.055 * pow(max(c.rgb, vec3f(0.0031308)), vec3f(1. / 2.4)) - 0.055, c.rgb * 12.92, c.rgb <= vec3f(0.0031308));
  return vec4f(v, c.a);
}
fn code(v: vec4f, p: u32, fine: bool) -> vec4f {
  if (fine) { return clamp(round((v - f32(p)) * 0.5), vec4f(0.), vec4f(127.)); }
  return clamp(round((v * (127. / 255.) - f32(p)) * 0.5), vec4f(0.), vec4f(63.));
}
fn wide(q: vec4f, p: u32, fine: bool) -> vec4f {
  let v = q * 2. + f32(p);
  if (fine) { return v; }
  return v * 2. + floor(v / 64.);
}
fn weight(i: u32, fine: bool) -> f32 { if (fine) { return W4[i]; } return W3[i]; }

fn tryIt(A: vec4f, B: vec4f, p: vec2u, mask: u32, fine: bool) -> Fit {
  var f: Fit; f.a = code(A, p.x, fine); f.b = code(B, p.y, fine); f.p = p; f.err = 0.; f.ids = vec2u(0u);
  let a = wide(f.a, p.x, fine); let b = wide(f.b, p.y, fine); let d = b - a; let k = dot(d, d); let top = select(7., 15., fine);
  let on = select(vec4f(1., 1., 1., 0.), vec4f(1.), fine);
  for (var i = 0u; i < 16u; i++) {
    if (((mask >> i) & 1u) == 0u) { continue; }
    let t = select(0., clamp(dot(px[i] - a, d) / k, 0., 1.), k > 0.);
    let n = u32(t * top); var e = 1e9; var at = 0u;
    for (var j = max(n, 1u) - 1u; j <= min(n + 2u, u32(top)); j++) {
      let w = weight(j, fine); let c = floor((a * (64. - w) + b * w + 32.) / 64.); let q = (px[i] - c) * on; let s = dot(q, q);
      if (s < e) { e = s; at = j; }
    }
    f.ids |= idAt(at, i); f.err += e;
  }
  return f;
}

struct Line {mid: vec4f, dir: vec4f, off: f32}
fn line(mask: u32, dims: vec4f, turns: u32) -> Line {
  var L: Line; var n = 0.; var s = vec4f(0.);
  for (var i = 0u; i < 16u; i++) { if (((mask >> i) & 1u) == 1u) { s += px[i]; n += 1.; } }
  L.mid = s / n; var C = mat4x4f();
  for (var i = 0u; i < 16u; i++) { if (((mask >> i) & 1u) == 1u) { let d = (px[i] - L.mid) * dims; C[0] += d * d.x; C[1] += d * d.y; C[2] += d * d.z; C[3] += d * d.w; } }
  let all = C[0][0] + C[1][1] + C[2][2] + C[3][3]; if (all < 1e-3) { L.dir = vec4f(0.); L.off = 0.; return L; }
  let g = vec4f(C[0][0], C[1][1], C[2][2], C[3][3]); var v = C[0];
  if (g.y >= g.x && g.y >= g.z && g.y >= g.w) { v = C[1]; } else if (g.z >= g.x && g.z >= g.w) { v = C[2]; } else if (g.w > g.x) { v = C[3]; }
  for (var i = 0u; i < turns; i++) { v = normalize(C * v); }
  L.dir = normalize(v); L.off = max(0., all - dot(L.dir, C * L.dir)); return L;
}

fn fitOne(mask: u32, fine: bool) -> Fit {
  let dims = select(vec4f(1., 1., 1., 0.), vec4f(1.), fine); let L = line(mask, dims, 6u);
  var lo = 0.; var hi = 0.;
  for (var i = 0u; i < 16u; i++) { if (((mask >> i) & 1u) == 1u) { let t = dot(px[i] - L.mid, L.dir); lo = min(lo, t); hi = max(hi, t); } }
  var A = L.mid + L.dir * lo; var B = L.mid + L.dir * hi; var top: Fit; top.err = 1e9;
  for (var turn = 0u; turn < 3u; turn++) {
    var mine = vec2u(0u); var here = 1e9;
    for (var c = 0u; c < select(2u, 4u, fine); c++) {
      let p = select(vec2u(c, c), vec2u(c & 1u, c >> 1u), fine); let f = tryIt(A, B, p, mask, fine);
      if (f.err < here) { here = f.err; mine = f.ids; }
      if (f.err < top.err) { top = f; }
    }
    if (top.err <= 0. || turn == 2u) { break; }
    var aa = 0.; var ab = 0.; var bb = 0.; var ax = vec4f(0.); var bx = vec4f(0.);
    for (var i = 0u; i < 16u; i++) { if (((mask >> i) & 1u) == 1u) { let w = weight(idOf(mine, i), fine) / 64.; let u = 1. - w; aa += u * u; ab += u * w; bb += w * w; ax += px[i] * u; bx += px[i] * w; } }
    let det = aa * bb - ab * ab; if (abs(det) < 1e-4) { break; }
    A = clamp((ax * bb - bx * ab) / det, vec4f(0.), vec4f(255.)); B = clamp((bx * aa - ax * ab) / det, vec4f(0.), vec4f(255.));
  }
  return top;
}

var<private> o: vec4u; var<private> bit: u32;
fn put(v: u32, n: u32) {
  let w = bit >> 5u; let s = bit & 31u; o[w] |= v << s;
  if (s + n > 32u) { o[w + 1u] |= v >> (32u - s); }
  bit += n;
}

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= U.wide || g.y >= U.high) { return; }
  let far = vec2u(U.w, U.h) - 1u; var solid = true;
  for (var i = 0u; i < 16u; i++) { px[i] = round(stored(textureLoad(src, min(g.xy * 4u + vec2u(i & 3u, i >> 2u), far), 0)) * 255.); if (px[i].a < 255.) { solid = false; } }
  var f = fitOne(0xffffu, true); var two = false; var F0: Fit; var F1: Fit; var part = 0u;
  if (solid && f.err > 48.) {
    var pick = vec2u(0u); var low = vec2f(1e9);
    for (var i = 0u; i < 64u; i++) {
      let m = PARTS[i] & 0xffffu; let on = vec4f(1., 1., 1., 0.); let e = line(m, on, 3u).off + line(m ^ 0xffffu, on, 3u).off;
      if (e < low.x) { low = vec2f(e, low.x); pick = vec2u(i, pick.x); } else if (e < low.y) { low.y = e; pick.y = i; }
    }
    for (var k = 0u; k < 2u; k++) {
      let m = PARTS[pick[k]] & 0xffffu; let a = fitOne(m ^ 0xffffu, false); if (a.err >= f.err) { continue; } let b = fitOne(m, false);
      if (a.err + b.err < f.err) { f.err = a.err + b.err; two = true; part = pick[k]; F0 = a; F1 = b; }
    }
  }
  o = vec4u(0u); bit = 0u;
  if (two) {
    let m = PARTS[part] & 0xffffu; let anchor = PARTS[part] >> 16u; var turn = vec2u(0u);
    if (idOf(F0.ids, 0u) > 3u) { let t = F0.a; F0.a = F0.b; F0.b = t; turn.x = 7u; }
    if (idOf(F1.ids, anchor) > 3u) { let t = F1.a; F1.a = F1.b; F1.b = t; turn.y = 7u; }
    put(2u, 2u); put(part, 6u);
    for (var c = 0u; c < 3u; c++) { put(u32(F0.a[c]), 6u); put(u32(F0.b[c]), 6u); put(u32(F1.a[c]), 6u); put(u32(F1.b[c]), 6u); }
    put(F0.p.x, 1u); put(F1.p.x, 1u);
    for (var i = 0u; i < 16u; i++) {
      let n = select(idOf(F0.ids, i) ^ turn.x, idOf(F1.ids, i) ^ turn.y, ((m >> i) & 1u) == 1u); put(n, select(3u, 2u, i == 0u || i == anchor));
    }
  } else {
    if (idOf(f.ids, 0u) > 7u) { let t = f.a; f.a = f.b; f.b = t; f.p = f.p.yx; f.ids = ~f.ids; }
    put(64u, 7u);
    for (var c = 0u; c < 4u; c++) { put(u32(f.a[c]), 7u); put(u32(f.b[c]), 7u); }
    put(f.p.x, 1u); put(f.p.y, 1u);
    for (var i = 0u; i < 16u; i++) { put(idOf(f.ids, i), select(4u, 3u, i == 0u)); }
  }
  if (U.at == 0u) { atomicAdd(&lost, u32(min(f.err, 1000.))); }
  outp[U.at + g.y * U.row + g.x] = o;
}`;

export function packer(device) {
  let pipe = null;
  const line = () => pipe ||= device.createComputePipeline({layout: 'auto', compute: {module: device.createShaderModule({code: CODE})}});
  return function pack(src, to = null, told = null) {
    const {width: w, height: h, mipLevelCount: levels, format} = src, srgb = format.endsWith('-srgb'), parts = []; let at = 0;
    for (let i = 0; i < levels; i++) {
      const pw = Math.max(1, w >> i), ph = Math.max(1, h >> i), wide = Math.ceil(pw / 4), high = Math.ceil(ph / 4), row = Math.ceil(wide / 16) * 16;
      parts.push({at, row, wide, high, w: pw, h: ph}); at += row * high;
    }
    const outp = device.createBuffer({size: at * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC}), nums = device.createBuffer({size: levels * 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
    const lost = device.createBuffer({size: 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC}), back = told && device.createBuffer({size: 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST});
    const all = new Uint32Array(levels * 64); parts.forEach((p, i) => all.set([p.at, p.row, p.wide, p.high, p.w, p.h, +srgb], i * 64)); device.queue.writeBuffer(nums, 0, all);
    to ||= device.createTexture({label: src.label, size: [w, h], mipLevelCount: levels, format: srgb ? 'bc7-rgba-unorm-srgb' : 'bc7-rgba-unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC});
    const enc = device.createCommandEncoder(), run = enc.beginComputePass(), P = line(); run.setPipeline(P);
    parts.forEach((p, i) => {
      run.setBindGroup(0, device.createBindGroup({layout: P.getBindGroupLayout(0), entries: [{binding: 0, resource: src.createView({baseMipLevel: i, mipLevelCount: 1})}, {binding: 1, resource: {buffer: nums, offset: i * 256, size: 32}}, {binding: 2, resource: {buffer: outp}}, {binding: 3, resource: {buffer: lost}}]}));
      run.dispatchWorkgroups(Math.ceil(p.wide / 8), Math.ceil(p.high / 8));
    });
    run.end();
    parts.forEach((p, i) => enc.copyBufferToTexture({buffer: outp, offset: p.at * 16, bytesPerRow: p.row * 16}, {texture: to, mipLevel: i}, [p.wide * 4, p.high * 4]));
    if (back) enc.copyBufferToBuffer(lost, 0, back, 0, 4);
    device.queue.submit([enc.finish()]); outp.destroy(); nums.destroy(); lost.destroy();
    back?.mapAsync(GPUMapMode.READ).then(() => { const n = new Uint32Array(back.getMappedRange())[0]; back.destroy(); told(n / (w * h * 3)); }, () => {});
    return to;
  };
}

const fits = (t, d) => d && !t.isRenderTargetTexture && !t.isStorageTexture && !t.isCubeTexture && !t.isVideoTexture && !t.isCompressedTexture && !t.isArrayTexture && !t.isDataArrayTexture && !t.isData3DTexture
  && /^rgba8unorm(-srgb)?$/.test(d.format) && (d.size.depthOrArrayLayers || 1) === 1 && d.mipLevelCount > 1 && d.size.width >= LEAST && d.size.height >= LEAST / 4 && !(d.size.width & 3) && !(d.size.height & 3);

export function packPictures(backend, redraw) {
  const device = backend?.isWebGPUBackend && backend.device, utils = device?.features.has('texture-compression-bc') && backend.textureUtils;
  if (!utils) return;
  const pack = packer(device), fine = new WeakSet(), {updateTexture, generateMipmaps} = utils;
  utils.updateTexture = function (t, options) {
    const D = backend.get(t);
    if (D.packed && D.packed === D.texture) D.texture = device.createTexture(D.textureDescriptorGPU);
    return updateTexture.call(this, t, options);
  };
  utils.generateMipmaps = function (t, encoder = null) {
    generateMipmaps.call(this, t, encoder);
    const D = backend.get(t); if (encoder || fine.has(t) || !fits(t, D.textureDescriptorGPU)) return;
    const raw = D.texture; D.texture = D.packed = pack(raw, D.packed, off => { if (off > MOST && !fine.has(t)) { fine.add(t); if (backend.get(t) === D) { t.dispose(); t.needsUpdate = true; redraw(); } } }); raw.destroy();
  };
}
