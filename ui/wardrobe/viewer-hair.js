// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
export const NAME = 'viewer-hair';
export const LANE = 'A';

export const WIDTHS = Object.freeze({lashes: 0.00022, brows: 0.00034, beard: 0.00045, min: 0.0003, max: {web: 0.0013, hd: 0.0009}});
export const LOD = Object.freeze({px: 0.75, min: 0.05, strands: 2000});
export const LIVE_SEGS = Object.freeze({desktop: 220000, phone: 90000, slow: 9000});
let liveOverride = 0;
export const liveSegs = phone => liveOverride || LIVE_SEGS[phone === 'slow' ? 'slow' : phone ? 'phone' : 'desktop'];
let turning = true;
export function setTurning(on) { turning = !!on; }
export function setLiveSegs(n) { liveOverride = Math.max(0, n | 0); }
export function lodShare(pxWide, {px = LOD.px, min = LOD.min} = {}) {
  if (!(pxWide > 0)) return 1;
  return Math.max(min, Math.min(1, pxWide / px));
}
export const DENSITY = Object.freeze({web: 0.25, hd: 0.6, hdp: 1});
export const clonesFor = tier => (tier === 'web' ? 3 : tier === 'hd' ? 2 : 1);
export const HAIR_TRIS = Object.freeze({web: 180000, hd: 700000, hdp: Infinity, phone: 120000});
export function clonesWithin(tier, segs, {phone = false} = {}) {
  const most = clonesFor(tier), cap = phone ? Math.min(HAIR_TRIS.phone, HAIR_TRIS[tier] ?? HAIR_TRIS.web) : HAIR_TRIS[tier] ?? HAIR_TRIS.web;
  if (!(segs > 0) || !Number.isFinite(cap)) return most;
  return Math.max(1, Math.min(most, Math.floor(cap / (segs * 2))));
}
const SLOT = /^(hair|brows|lashes|beard)/i;
export const slotOf = o => String(o?.userData?.slot || (SLOT.exec(o?.name || '') || [])[1] || 'hair').toLowerCase();

export function strandParams(index, count) {
  const t = new Float32Array(count), segs = index.length >> 1;
  let strands = 0, s0 = 0;
  const close = (from, to) => {
    const n = to - from;
    if (n <= 0) return;
    strands++;
    for (let k = 0; k < n; k++) { t[index[(from + k) * 2]] = k / n; t[index[(from + k) * 2 + 1]] = (k + 1) / n; }
  };
  for (let s = 1; s <= segs; s++) {
    if (s === segs || index[s * 2] !== index[s * 2 - 1]) { close(s0, s); s0 = s; }
  }
  return {t, strands, segments: segs};
}

const VERT = `
attribute vec3 iA; attribute vec3 iB; attribute vec3 iP; attribute vec3 iN; attribute vec3 cA; attribute vec3 cB; attribute vec4 iW; attribute vec2 iR; attribute vec2 iO;
uniform vec2 sgRes; uniform float sgMinPx; uniform float sgWidth; uniform float sgTaper; uniform float sgHasOcc; uniform float sgLodWidth; uniform float sgLift; uniform float sgCuts; uniform float sgWild;
#ifdef SG_LIVE
uniform float sgTick; uniform float sgTurn; uniform float sgKin; uniform float sgKins; uniform float sgSparse; uniform vec3 sgMid;
#endif
varying vec3 vCol; varying float vLock; varying float vOwn; varying float vT; varying float vCov; varying vec3 vTan; varying vec3 vPos; varying float vSide; varying float vOcc; varying float vId;
void main() {
  float k = float(gl_InstanceID % SG_CLONES);
  float sideOf = k < 0.5 ? 0.0 : (k < 1.5 ? 1.0 : -1.0), kin = 0.0;
  #ifdef SG_LIVE
  kin = floor(fract(iR.x * 411.7 + sgTurn) * sgKins);
  #endif
  vId = fract(iR.x * 0.7548777 + k * 0.5698403 + kin * 0.3819660); vLock = iR.y; vOwn = fract(iR.x * 131.31);
  #ifdef SG_LIVE
  float most = max(iW.x, iW.y) * sgWidth * sgLodWidth * projectionMatrix[1][1] * 0.5 * sgRes.y / max(1e-4, -(modelViewMatrix * vec4((iA + iB) * 0.5, 1.0)).z);
  if (most * 1.08 < sgMinPx * fract(vId * 977.13 + sgTick)) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  #endif
  float s = min(1.0, position.x * float(SG_SLICES) / sgCuts), s2 = s * s, s3 = s2 * s, t = mix(iW.z, iW.w, s);
  vec3 before = iW.z > 0.0 ? iP : 2.0 * iA - iB, after = iW.w < 1.0 ? iN : 2.0 * iB - iA, mA = (iB - before) * 0.5, mB = (after - iA) * 0.5;
  vec3 at = (2.0 * s3 - 3.0 * s2 + 1.0) * iA + (s3 - 2.0 * s2 + s) * mA + (3.0 * s2 - 2.0 * s3) * iB + (s3 - s2) * mB;
  vec3 along = (6.0 * s2 - 6.0 * s) * (iA - iB) + (3.0 * s2 - 4.0 * s + 1.0) * mA + (3.0 * s2 - 2.0 * s) * mB;
  if (sgWild > 0.0) {
    vec3 ph = iR.x * vec3(91.7, 157.3, 233.1), f1 = vec3(5.0, 6.5, 8.0) * (0.8 + 0.5 * fract(iR.x * 57.0)), f2 = vec3(13.0, 17.0, 11.0);
    float far = sgWild * (0.35 + 0.9 * fract(iR.x * 31.0)) * (fract(iR.x * 73.0) > 0.975 ? 3.0 : 1.0), grow = t * t * (3.0 - 2.0 * t);
    vec3 w0 = sin(f1 * t + ph) * 0.75 + sin(f2 * t + ph.yzx * 1.7) * 0.25, w1 = cos(f1 * t + ph) * f1 * 0.75 + cos(f2 * t + ph.yzx * 1.7) * f2 * 0.25;
    at += w0 * grow * far;
    along += (w1 * grow + w0 * 6.0 * t * (1.0 - t)) * far * (iW.w - iW.z);
  }
  #ifdef SG_LIVE
  if (kin > 0.5) {
    vec3 to = fract(iR.x * vec3(313.7, 571.3, 929.9) + kin * vec3(0.8191725, 0.6710436, 0.5497005)) - 0.5, on = normalize(along + 1e-9);
    to = normalize(to - on * dot(to, on) + 1e-6) * (0.35 + 0.65 * fract(iR.x * 177.7 + kin * 0.618)) * mix(0.3, 1.0, smoothstep(0.0, 0.25, t));

    if (sgSparse > 0.0) {
      vec2 q = 2.0 * fract(iR.x * vec2(577.3, 823.1) + kin * vec2(0.7548777, 0.5698403)) - 1.0;
      vec3 flat3 = cross(on, normalize(at - sgMid));
      to = mix(to, normalize(flat3 + 1e-6) * q.x + on * q.y * (1.0 - t), sgSparse);
    }
    at += to * sgKin;
  }
  #endif
  vec3 p = (modelViewMatrix * vec4(at, 1.0)).xyz;
  vec3 T = mat3(modelViewMatrix) * along;
  T = length(T) > 1e-9 ? normalize(T) : vec3(0.0, 1.0, 0.0);
  vec3 V = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(-p);
  vec3 side = cross(T, V);
  side = length(side) > 1e-6 ? normalize(side) : vec3(1.0, 0.0, 0.0);

  float w = mix(iW.x, iW.y, s) * sgWidth * sgLodWidth * mix(1.0, sgTaper, smoothstep(0.55, 1.0, t))
    * mix(0.45, 1.0, smoothstep(0.0, 0.14, t));
  float px = w * projectionMatrix[1][1] * 0.5 * sgRes.y / max(1e-4, -p.z);
  float cov = clamp(px / sgMinPx, 0.0, 1.0);
  float wDraw = px < sgMinPx ? w * sgMinPx / max(px, 1e-6) : w;

  float r = fract(iR.x * (1.0 + k * 7.31));
  float spread = max(wDraw * 1.2, w * 1.6) * (0.8 + 1.6 * r) * mix(0.35, 1.3, t);
  p += side * (position.y * 0.5 * wDraw + sideOf * spread) + V * (sideOf * (r - 0.5) * w * 3.0);
  vCol = mix(cA, cB, s) * (1.0 + sideOf * (0.06 + 0.1 * r));
  vT = t + k * (0.05 + 0.12 * r);
  vCov = cov; vTan = T; vPos = p; vSide = position.y;
  vOcc = sgHasOcc > 0.5 ? mix(iO.x, iO.y, s) * (1.0 - abs(sideOf) * 0.12) : 1.0;
  gl_Position = projectionMatrix * vec4(p, 1.0);

  if (sgLift > 0.0) { vec4 q = projectionMatrix * vec4(p + V * sgLift, 1.0); gl_Position.z = q.z / q.w * gl_Position.w; }
}`;
const OWN = `uniform vec3 sgRamp[4]; uniform vec2 sgRamped;
vec3 sgOwn() {
  if (sgRamped.x < 0.5) return vCol;
  float q = pow(clamp(vT, 0.0, 1.0), 0.2);
  q *= 3.0 * smoothstep(0.0, 0.12, q) * mix(0.65, 1.0, smoothstep(0.24, 0.4, vLock * 0.7 + vOwn * 0.3));
  return q < 1.0 ? mix(sgRamp[0], sgRamp[1], q) : q < 2.0 ? mix(sgRamp[1], sgRamp[2], q - 1.0) : mix(sgRamp[2], sgRamp[3], q - 2.0);
}
`;
const FRAG = `
#include <common>
#include <lights_pars_begin>
uniform vec3 sgAmbient; uniform vec3 sgRim; uniform float sgFade; uniform float sgFadeSide; uniform float sgSpec;
uniform float sgStochastic; uniform float sgSeed; uniform float sgTone; uniform vec4 sgDye;
varying vec3 vCol; varying float vLock; varying float vOwn; varying float vT; varying float vCov; varying vec3 vTan; varying vec3 vPos; varying float vSide; varying float vOcc; varying float vId;
float sgHash(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
${OWN}
float sgRand(vec2 p, float id, float seed) {
  uvec3 v = uvec3(uvec2(max(p, vec2(0.0))), uint(id * 16777215.0) ^ (uint(seed * 977.0) * 2654435761u));
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return float(v.x & 16777215u) / 16777216.0;
}
vec3 sgStrand(vec3 T, vec3 N, vec3 V, vec3 L, vec3 col, float ao, float occ) {
  float tl = dot(T, L);
  float diff = mix(0.3, 1.0, sqrt(max(0.0, 1.0 - tl * tl))) * clamp(dot(N, L) * 0.6 + 0.4, 0.0, 1.0) * RECIPROCAL_PI * 0.55;
  vec3 H = normalize(L + V);
  vec3 T1 = normalize(T - N * 0.08), T2 = normalize(T + N * 0.12);
  float h1 = dot(T1, H), h2 = dot(T2, H);
  float s1 = pow(sqrt(max(0.0, 1.0 - h1 * h1)), 90.0), s2 = pow(sqrt(max(0.0, 1.0 - h2 * h2)), 22.0);
  float lit = smoothstep(-0.1, 0.35, dot(N, L)) * smoothstep(-0.2, 0.3, dot(N, V));

  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float tt = pow(max(0.0, dot(-V, L)), 6.0) * smoothstep(0.35, 0.9, occ) * 0.9 * clamp(luma * 4.0, 0.12, 1.0);
  float shade = ao * occ;

  return col * diff * shade + (vec3(0.022) * s1 + col * vec3(0.5, 0.4, 0.3) * s2) * sgSpec * lit * shade * occ + col * tt * ao;
}
void main() {
  float h = sgHash(gl_FragCoord.xy);
  if (sgFadeSide < 0.5 ? h >= sgFade : h < sgFade) discard;
  vec3 V = normalize(-vPos), T = normalize(vTan);
  vec3 side = cross(T, V);
  side = length(side) > 1e-6 ? normalize(side) : vec3(1.0, 0.0, 0.0);
  vec3 Vp = V - T * dot(T, V);
  Vp = length(Vp) > 1e-6 ? normalize(Vp) : V;
  float x = clamp(vSide, -1.0, 1.0);
  vec3 N = normalize(side * x + Vp * sqrt(max(0.0, 1.0 - x * x)));
  float ao = mix(0.68, 1.0, smoothstep(0.0, 0.4, vT));
  float occ = vOcc;

  vec3 own = sgOwn() * mix(1.0, 0.62, sgRamped.x), warm = own * mix(SG_WARM, vec3(1.0, 0.9, 0.82), sgRamped.x);
  vec3 col = warm * (dot(own, vec3(0.2126, 0.7152, 0.0722)) / max(1e-5, dot(warm, vec3(0.2126, 0.7152, 0.0722))));

  if (sgDye.a > 0.0) col = sgDye.rgb * clamp(dot(vCol, vec3(0.2126, 0.7152, 0.0722)) / sgDye.a, 0.45, 2.2);
  col *= sgTone;
  vec3 outC = (sgAmbient + ambientLightColor) * col * ao * mix(0.35, 1.0, occ);
  IncidentLight L;
  #if NUM_DIR_LIGHTS > 0
  DirectionalLight dl;
  #pragma unroll_loop_start
  for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
    dl = directionalLights[i];
    getDirectionalLightInfo(dl, L);
    outC += L.color * sgStrand(T, N, V, L.direction, col, ao, occ);
  }
  #pragma unroll_loop_end
  #endif
  #if NUM_POINT_LIGHTS > 0
  PointLight pl;
  #pragma unroll_loop_start
  for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
    pl = pointLights[i];
    getPointLightInfo(pl, vPos, L);
    outC += L.color * sgStrand(T, N, V, L.direction, col, ao, occ);
  }
  #pragma unroll_loop_end
  #endif
  #if NUM_SPOT_LIGHTS > 0
  SpotLight sl;
  #pragma unroll_loop_start
  for (int i = 0; i < NUM_SPOT_LIGHTS; i++) {
    sl = spotLights[i];
    getSpotLightInfo(sl, vPos, L);
    outC += L.color * sgStrand(T, N, V, L.direction, col, ao, occ);
  }
  #pragma unroll_loop_end
  #endif
  outC += sgRim * pow(1.0 - abs(dot(N, V)), 2.0);
  if (vT > 1.0) discard;

  float soft = (1.0 - smoothstep(0.72, 1.0, abs(x))) * (1.0 - 0.75 * smoothstep(0.7, 1.0, vT));
  float u = sgRand(gl_FragCoord.xy, vId, sgStochastic > 0.5 ? sgSeed + 1.0 : 0.0);
  float alpha = 1.0;
  #ifdef SG_HASHED
  if (vCov * soft < u) discard;
  #else
  if (sgStochastic > 0.5) { if (vCov * soft < u) discard; }
  else { if (vCov < u) discard; alpha = soft; }
  #endif
  gl_FragColor = vec4(outC, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const LAMPED = `
#include <common>
SG_PARS
uniform vec3 sgAmbient; uniform vec3 sgSky; uniform vec3 sgRim; uniform float sgFade; uniform float sgFadeSide; uniform float sgSpec;
uniform float sgTick; uniform float sgTone; uniform vec4 sgDye; uniform float sgAlong; uniform float sgVelvet;
varying vec3 vCol; varying float vLock; varying float vOwn; varying float vT; varying float vCov; varying vec3 vTan; varying vec3 vPos; varying float vSide; varying float vOcc; varying float vId;
float sgHash(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
${OWN}float sgF(float x) { float k = 1.0 - x, q = k * k; return 0.0465 + 0.9535 * q * q * k; }
float sgG(float b, float x) { return exp(-0.5 * x * x / (b * b)) / (2.5066 * b); }
void main() {
  float x = clamp(vSide, -1.0, 1.0);
  float soft = (1.0 - smoothstep(0.8, 1.0, abs(x))) * (1.0 - 0.8 * smoothstep(0.72, 1.0, vT));
  if (vT > 1.0 || vCov * soft < fract(vId * 977.13 + sgTick)) discard;
  float h0 = fract(sgHash(gl_FragCoord.xy) + sgTick);
  if (sgFadeSide < 0.5 ? h0 >= sgFade : h0 < sgFade) discard;
  vec3 V = normalize(-vPos), T = normalize(vTan);
  vec3 own = sgOwn(), warm = own * mix(vec3(1.0, 0.8, 0.66), vec3(1.0, 0.9, 0.82), sgRamped.x);
  float lum = dot(own, vec3(0.2126, 0.7152, 0.0722)), fair = sgRamped.y, calm = max(fair, 0.55 * sgRamped.x);
  vec3 col = warm * (lum * mix(mix(0.7, 0.92, smoothstep(0.05, 0.3, lum)), 1.0, sgRamped.x) / max(1e-5, dot(warm, vec3(0.2126, 0.7152, 0.0722))));
  if (sgDye.a > 0.0) col = sgDye.rgb * clamp(lum / sgDye.a, 0.45, 2.2);
  col = max(col * sgTone * (0.9 + 0.2 * fract(vId * 131.31)) * (0.86 + 0.28 * vLock), vec3(0.0004));
  col *= mix(1.0, (0.45 + 1.1 * vOwn) * (0.7 + 0.6 * vLock), fair);
  float ink = dot(col, vec3(0.2126, 0.7152, 0.0722)), root = mix(0.62, 1.0, smoothstep(0.0, 0.35, vT)), occ = vOcc;
  float sV = dot(T, V), cV = sqrt(max(1.0 - sV * sV, 1e-4)), thru = mix(0.08, 0.6, smoothstep(0.02, 0.3, ink));
  vec3 n = normalize(V - T * sV), Vp = V - sV * T, hue = col / ink, root3 = mix(col, sqrt(col), 0.15), out3 = vec3(0.0), velvet = normalize(mix(n, T, 0.5 * sgVelvet));

  float tilt = 0.035 + (fract(vId * 53.7) - 0.5) * 0.02 + (vLock - 0.5) * 0.04 + (fract(vOwn * 7.3) - 0.5) * 0.12 * fair, wide = 0.17 + 0.08 * fract(vId * 17.3), w2 = wide * wide;
  for (int i = 0; i < SG_LAMPS; i++) {
    if (i >= sgLampN) break;
    vec3 L = sgLampDir[i].xyz, C = sgLampCol[i].rgb;

    C = mix(C, vec3(dot(C, vec3(0.2126, 0.7152, 0.0722))), 0.6 * calm) * mix(1.0, mix(0.4, 1.0, smoothstep(-0.7, 0.3, dot(L, V))), calm);
    vec2 lit = sgLampLit(i, vPos);
    float deep = max(0.0, lit.y - 0.0015), pass = exp(-deep / mix(0.0055, mix(0.02, 0.007, sgRamped.x), smoothstep(0.02, 0.35, ink)));
    if (pass < 0.004) continue;
    float w = sgLampDir[i].w, sL = dot(T, L), h = sL + sV, cosD = cos(0.5 * abs(asin(clamp(sV, -1.0, 1.0)) - asin(clamp(sL, -1.0, 1.0))));
    vec3 Lp = L - sL * T;
    float cp = dot(Lp, Vp) * inversesqrt(dot(Lp, Lp) * dot(Vp, Vp) + 1e-4), ch = sqrt(clamp(0.5 + 0.5 * cp, 0.0, 1.0));
    float bR = w2 + w * 0.4, bT = 0.5 * w2 + w * 0.4, bB = 2.0 * w2 + w * 0.4;
    vec3 S = vec3(0.25 * ch * sgF(sqrt(clamp(0.5 + 0.5 * dot(L, V), 0.0, 1.0))) * sgG(bR, h + 2.0 * tilt)) * mix(vec3(1.0), hue, mix(0.75, 0.4, calm)) * mix(0.44, 1.0, fair) * sgSpec;
    S *= mix(0.3, 1.0, smoothstep(-0.75, 0.15, dot(L, V)));
    float a = 1.0 / (1.19 / cosD + 0.36 * cosD), hh = ch * (1.0 + a * (0.6 - 0.8 * cp)), f = sgF(cosD * sqrt(clamp(1.0 - hh * hh, 0.0, 1.0)));
    S += pow(col, vec3((0.24 + 0.3 * sqrt(max(0.0, 1.0 - hh * hh * a * a))) / cosD)) * (1.0 - f) * (1.0 - f) * exp(-3.65 * cp - 3.98) * sgG(bT, h - tilt) * thru;
    f = sgF(cosD * 0.5);
    S += pow(col, vec3(0.8 / cosD)) * (1.0 - f) * (1.0 - f) * f * exp(17.0 * cp - 16.78) * sgG(bB, h - 4.0 * tilt) * 0.9 * sgSpec;
    S *= mix(1.0, 0.25, sgAlong * smoothstep(0.75, 0.97, abs(sV)) * (1.0 - smoothstep(0.03, 0.12, ink)));

    S += root3 * (dot(velvet, L) + 1.0) * 0.0796 * pow(hue, vec3(1.0 - 0.5 * pass)) * mix(0.4, 1.6, sgVelvet);
    out3 += C * S * pass * mix(1.0, occ, 0.35);
  }
  vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  out3 += mix(sgAmbient, sgSky, 0.5 + 0.5 * dot(n, up)) * root3 * 0.07 * occ;
  out3 *= root;
  out3 += sgRim * pow(1.0 - abs(dot(n, V)), 2.0);
  gl_FragColor = vec4(out3, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const casts = new WeakMap();
export function castMaterial(THREE, o, {deep, res, end, cap = 36000}) {
  const L = o.geometry?.userData?.sgLod, by = casts.get(deep) || casts.set(deep, new Map()).get(deep);
  if (!L || o.userData.sgHair === 'lashes' || (o.userData.sgHair === 'brows' && L.strands < LOD.strands)) return null;
  const key = L.K * 16 + L.M;
  if (!by.has(key)) by.set(key, new THREE.ShaderMaterial({vertexShader: VERT, side: THREE.DoubleSide, blending: THREE.NoBlending, toneMapped: false, defines: {SG_CLONES: L.K, SG_SLICES: L.M},
    fragmentShader: `uniform float sgDeep; varying vec3 vPos; varying float vT; void main() { if (vT > 1.0) discard; float vD = -vPos.z / sgDeep; ${end} }`,
    uniforms: {sgRes: {value: res}, sgMinPx: {value: 1}, sgWidth: {value: 1}, sgTaper: {value: 0.6}, sgHasOcc: {value: 0}, sgLodWidth: {value: 1}, sgLift: {value: 0}, sgCuts: {value: 1}, sgWild: {value: 0}, sgDeep: deep, sgCap: {value: cap}}}));
  return by.get(key);
}

export function sharedUniforms(THREE) {
  return {sgRes: {value: new THREE.Vector2(800, 600)}, sgAmbient: {value: new THREE.Color(0.16, 0.16, 0.17)}, sgMinPx: {value: 1},
    sgSky: {value: new THREE.Color(0.16, 0.16, 0.17)}, sgTick: {value: 0}, sgTurn: {value: 0}, sgLive: {value: 1}, sgThin: {value: LOD.px}};
}

export function hairMaterial(THREE, shared, {msaa = true, width = 1, taper = 0.35, spec = 1, clones = 1, slices = 1, lamps = null} = {}) {
  const U = THREE.UniformsUtils.merge([THREE.UniformsLib.lights, {
    sgWidth: {value: width}, sgTaper: {value: taper}, sgSpec: {value: spec}, sgAlong: {value: 0}, sgVelvet: {value: 0}, sgRim: {value: new THREE.Color(0, 0, 0)},
    sgFade: {value: 1}, sgFadeSide: {value: 0}, sgStochastic: {value: 0}, sgSeed: {value: 0}, sgHasOcc: {value: 0}, sgLodWidth: {value: 1},
    sgLift: {value: 0}, sgCuts: {value: 1}, sgWild: {value: 0}, sgTone: {value: 1}, sgDye: {value: new THREE.Vector4(0, 0, 0, 0)},
    sgRamped: {value: new THREE.Vector2(0, 0)}, sgRamp: {value: [0, 1, 2, 3].map(() => new THREE.Vector3())}}]);
  Object.assign(U, shared);
  if (lamps) { Object.assign(U, lamps.U); U.sgKin = {value: 0}; U.sgKins = {value: 8}; U.sgSparse = {value: 0}; U.sgMid = {value: new THREE.Vector3()}; }
  const m = new THREE.ShaderMaterial({uniforms: U, vertexShader: VERT, fragmentShader: lamps ? LAMPED.replace('SG_PARS', lamps.PARS) : FRAG, lights: !lamps, side: THREE.DoubleSide,
    transparent: false, depthWrite: true, alphaToCoverage: !!msaa && !lamps, defines: {SG_CLONES: Math.max(1, clones | 0), SG_SLICES: slices, SG_WARM: 'vec3(1.0, 0.84, 0.7)', ...(msaa ? {} : {SG_HASHED: 1}), ...(lamps ? {SG_LIVE: 1} : {})}});
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.OneFactor; m.blendDst = THREE.ZeroFactor;
  m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  m.name = 'sg_hair';
  m.userData.sgHair = true;
  return m;
}

export function lightOf(ramp, kind = 'hair') {
  const y = Math.max(...ramp.map(c => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722)), up = (a, b) => { const t = Math.max(0, Math.min(1, (y - a) / (b - a))); return t * t * (3 - 2 * t); };
  const k = kind === 'hair' ? 1 : kind === 'beard' ? 0.5 : 0, s = up(0.025, 0.07) * k;
  return {gain: 0.7 * (1 - s) + s * 0.64 * (1 - Math.exp(-4.5 * y)) / Math.max(y, 1e-4), fair: up(0.04, 0.16) * k};
}
export function setRamp(THREE, mesh, ramp, person = false) {
  const u = mesh.material?.uniforms;
  if (!u?.sgRamped) return;
  let {gain, fair} = ramp ? lightOf(ramp, mesh.userData.sgHair) : {gain: 1, fair: person && mesh.geometry?.userData?.sgTold ? lightOf([mesh.geometry.userData.sgMean.map(x => x * 3.8)], mesh.userData.sgHair).fair : 0};
  if (ramp && mesh.userData.sgHair === 'hair' && mesh.geometry?.userData?.sgLong < 0.012) { const m = [0, 1, 2].map(i => (ramp[0][i] + ramp[1][i] + ramp[2][i]) / 3); ramp = [m, m, m, m]; fair *= 0.3; }
  if (ramp) u.sgRamp.value = ramp.map(x => new THREE.Vector3(...x).multiplyScalar(gain));
  u.sgRamped.value = new THREE.Vector2(ramp ? 1 : 0, fair);
}

const spot = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function patch(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = x - i, g = y - j, h = z - k, mix = (a, b, t) => a + (b - a) * t * t * (3 - 2 * t);
  return mix(mix(mix(spot(i, j, k), spot(i + 1, j, k), f), mix(spot(i, j + 1, k), spot(i + 1, j + 1, k), f), g), mix(mix(spot(i, j, k + 1), spot(i + 1, j, k + 1), f), mix(spot(i, j + 1, k + 1), spot(i + 1, j + 1, k + 1), f), g), h);
}
export const lockOf = (x, y, z) => Math.max(0, Math.min(1, 0.5 + (patch(x * 330, y * 330, z * 330) - 0.5) * 1.1 + (patch(x * 110 + 7, y * 110, z * 110) - 0.5) * 0.7));

export function lineIndex(o) {
  const g = o.geometry;
  if (g.index) return g.index.array;
  const n = g.getAttribute('position').count, idx = new Uint32Array(o.isLineSegments ? n - (n % 2) : Math.max(0, (n - 1) * 2));
  if (o.isLineSegments) for (let i = 0; i < idx.length; i++) idx[i] = i;
  else for (let i = 0; i + 1 < n; i++) { idx[i * 2] = i; idx[i * 2 + 1] = i + 1; }
  return idx;
}

function rootGap(pos, idx, starts) {
  const n = starts.length, cell = 0.006, by = new Map(), key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512, at = i => { const a = idx[starts[i] * 2]; return [pos.getX(a), pos.getY(a), pos.getZ(a)]; };
  for (let i = 0; i < n; i++) { const k = key(...at(i).map(x => Math.floor(x / cell))); (by.get(k) || by.set(k, []).get(k)).push(i); }
  const near = [];
  for (let i = 0, step = Math.max(1, Math.floor(n / 200)); i < n; i += step) {
    const p = at(i), c = p.map(x => Math.floor(x / cell));
    let d = cell * cell;
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const j of by.get(key(c[0] + x, c[1] + y, c[2] + z)) || []) {
      if (j === i) continue;
      const q = at(j);
      d = Math.min(d, (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2);
    }
    near.push(Math.sqrt(d));
  }
  return near.length ? 2 * near.sort((a, b) => a - b)[near.length >> 1] : 0;
}

export async function buildHair(THREE, o, opts = {}) {
  const s = await strandsOf(THREE, o, opts);
  return s && ribbonsOf(THREE, s, opts);
}
export async function strandsOf(THREE, o, {tier = 'web', occ = null, lamps = null, style = null, yieldFn = async () => {}, chunk = 40000} = {}) {
  const g = o.geometry, pos = g?.getAttribute('position'), col = g?.getAttribute('color');
  if (!pos || pos.count < 2) return null;
  const idx = lineIndex(o);
  const segs = idx.length >> 1;
  if (!segs) return null;
  const {t, strands} = strandParams(idx, pos.count);
  let slot = slotOf(o), stray = false;
  const U = o.userData || {};
  if (slot === 'brows' || (slot === 'hair' && strands < 4000)) {
    let len = 0;
    const lo = [9, 9], hi = [-9, -9];
    for (let s = 0; s < segs; s++) {
      const a = idx[s * 2], b = idx[s * 2 + 1];
      len += Math.hypot(pos.getX(b) - pos.getX(a), pos.getY(b) - pos.getY(a), pos.getZ(b) - pos.getZ(a));
      if (t[a] === 0) [pos.getX(a), pos.getY(a)].forEach((x, i) => { if (x < lo[i]) lo[i] = x; if (x > hi[i]) hi[i] = x; });
    }
    len /= Math.max(1, strands);
    if (slot === 'brows' && len > 0.035) { slot = 'hair'; stray = true; }
    else if (slot === 'hair' && len < 0.012 && hi[1] - lo[1] < 0.035 && hi[0] - lo[0] > 0.06) return null;
  }
  const fileWidth = Number(U.width_in_colour_alpha_max_m) > 0 && col && col.itemSize === 4 ? Number(U.width_in_colour_alpha_max_m) : 0;
  let fixed = 0;
  if (!fileWidth) {
    if (slot === 'lashes') fixed = WIDTHS.lashes;
    else if (slot === 'brows') fixed = WIDTHS.brows;
    else if (slot === 'beard') fixed = WIDTHS.beard;
    else {
      let len = 0;
      const n = Math.min(segs, 4000), step = Math.max(1, Math.floor(segs / n));
      let k = 0;
      for (let s = 0; s < segs; s += step, k++) { const a = idx[s * 2], b = idx[s * 2 + 1]; len += Math.hypot(pos.getX(b) - pos.getX(a), pos.getY(b) - pos.getY(a), pos.getZ(b) - pos.getZ(a)); }
      fixed = Math.max(WIDTHS.min, Math.min(WIDTHS.max[tier === 'web' ? 'web' : 'hd'], (len / Math.max(1, k)) * 0.14));
    }
  }
  const P = new Float32Array((segs + 2) * 6), C = new Uint16Array(segs * 6), W = new Float32Array(segs * 4), R = new Float32Array(segs * 2);
  const O = occ ? new Uint8Array(segs * 2) : null;
  const starts = [];
  for (let s = 0; s < segs; s++) if (s === 0 || idx[s * 2] !== idx[s * 2 - 1]) starts.push(s);
  const ns = starts.length, order = new Uint32Array(ns);
  for (let i = 0; i < ns; i++) order[i] = i;
  let seed = (ns * 2654435761) >>> 0 || 1;
  for (let i = ns - 1; i > 0; i--) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; const j = seed % (i + 1); const x = order[i]; order[i] = order[j]; order[j] = x; }
  const from = new Uint32Array(segs), cum = new Uint32Array(ns + 1);
  for (let i = 0, q = 0; i < ns; i++) {
    const k = order[i], a = starts[k], b = k + 1 < ns ? starts[k + 1] : segs;
    for (let s = a; s < b; s++) from[q++] = s;
    cum[i + 1] = q;
  }
  let strandR = 0.5, lock = 0.5, wSum = 0, long = 0, turns = 0;
  const c16 = v => Math.max(0, Math.min(65535, Math.round(v * 65535)));
  for (let s0 = 0; s0 < segs; s0 += chunk) {
    const s1 = Math.min(segs, s0 + chunk);
    for (let q = s0; q < s1; q++) {
      const s = from[q], a = idx[s * 2], b = idx[s * 2 + 1], c = q * 6, p = c + 6, w = q * 4;
      P[p] = pos.getX(a); P[p + 1] = pos.getY(a); P[p + 2] = pos.getZ(a);
      P[p + 3] = pos.getX(b); P[p + 4] = pos.getY(b); P[p + 5] = pos.getZ(b);
      const X = P[p + 3] - P[p], Y = P[p + 4] - P[p + 1], Z = P[p + 5] - P[p + 2], l = Math.hypot(X, Y, Z);
      long += l;
      if (s > 0 && a === idx[s * 2 - 1]) { const x = P[p - 3] - P[p - 6], y = P[p - 2] - P[p - 5], z = P[p - 1] - P[p - 4]; turns += Math.acos(Math.max(-1, Math.min(1, (x * X + y * Y + z * Z) / (Math.hypot(x, y, z) * l || 1)))) ** 2; }
      if (col) {
        C[c] = c16(col.getX(a)); C[c + 1] = c16(col.getY(a)); C[c + 2] = c16(col.getZ(a));
        C[c + 3] = c16(col.getX(b)); C[c + 4] = c16(col.getY(b)); C[c + 5] = c16(col.getZ(b));
      } else { C.fill(c16(0.03), c, c + 3); C.fill(c16(0.02), c + 3, c + 6); }
      W[w] = fileWidth ? Math.max(0.00005, col.getW(a) * fileWidth) : fixed;
      W[w + 1] = fileWidth ? Math.max(0.00005, col.getW(b) * fileWidth) : fixed;
      W[w + 2] = t[a]; W[w + 3] = t[b];
      wSum += W[w] + W[w + 1];
      if (O) { O[q * 2] = occ[a]; O[q * 2 + 1] = occ[b]; }
      if (s === 0 || idx[s * 2] !== idx[s * 2 - 1]) strandR = ((Math.imul(s + 1, 2654435761) >>> 0) % 10007) / 10007;
      if (s === 0 || idx[s * 2] !== idx[s * 2 - 1]) { let e = s; while (e + 1 < segs && idx[e * 2 + 2] === idx[e * 2 + 1]) e++; const m = idx[(s + ((e - s) >> 1)) * 2]; lock = lockOf(pos.getX(m), pos.getY(m), pos.getZ(m)); }
      R[q * 2] = strandR; R[q * 2 + 1] = lock;
    }
    if (s1 < segs) await yieldFn();
  }
  const each = long / ns, baby = slot === 'hair' && !!lamps && each > 0.012 && each < 0.05 && style?.long > 2 * each, gap = baby ? rootGap(pos, idx, starts) : 0;
  const every = Math.max(1, Math.ceil(ns / 30000)), roots = new Float32Array(Math.ceil(ns / every) * 3), mean = [0, 0, 0];
  for (let i = 0, n = 0; i < ns; i += every, n += 3) {
    const a = idx[starts[i] * 2];
    roots[n] = pos.getX(a); roots[n + 1] = pos.getY(a); roots[n + 2] = pos.getZ(a);
    if (col) { mean[0] += col.getX(a); mean[1] += col.getY(a); mean[2] += col.getZ(a); }
  }
  let over = null;
  if (slot === 'hair' && long / Math.max(1, ns) > 0.02) {
    const step = Math.max(1, Math.ceil(ns / 2500)), points = [];
    for (let i = 0; i < ns; i += step) for (let s = starts[i]; s < segs && (s === starts[i] || idx[s * 2] === idx[s * 2 - 1]); s++) { const b = idx[s * 2 + 1]; points.push(pos.getX(b), pos.getY(b), pos.getZ(b)); }
    over = {points: new Float32Array(points), step};
  }
  if (!g.boundingSphere) g.computeBoundingSphere();
  return {P, C, W, R, O, cum, segs, ns, wSum, long, turns, slot, stray, baby, gap, roots, over, mean: col ? mean.map(x => x / (roots.length / 3)) : [0.03, 0.02, 0.015], told: !!col, sphere: g.boundingSphere,
    name: o.name, at: {position: o.position, quaternion: o.quaternion, scale: o.scale}, U, line: g};
}
export function ribbonsOf(THREE, s, {shared, msaa = true, tier = 'web', phone = false, fileSegs = 0, lamps = null, style = null, person = false, bare = false} = {}) {
  const {P, C, W, R, O, cum, segs, ns, wSum, long, turns, slot, stray, baby, gap, roots, U} = s;
  const geo = new THREE.InstancedBufferGeometry();
  const seg = long / segs, bend = Math.sqrt(turns / Math.max(1, segs - ns)), M = Math.max(1, Math.min(phone ? 2 : 5, piecesAt(seg, bend, 4000))), at = [], tri = [];
  for (let i = 0; i <= M; i++) at.push(i / M, -1, 0, i / M, 1, 0);
  for (let i = 0; i < M; i++) tri.push(2 * i, 2 * i + 2, 2 * i + 3, 2 * i, 2 * i + 3, 2 * i + 1);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geo.setIndex(tri);
  const K = slot === 'hair' || slot === 'beard' ? clonesWithin(tier, Math.max(segs, fileSegs || 0), {phone}) : 1;
  const buf = (a, n) => new THREE.InstancedInterleavedBuffer(a, n, K), at3 = (b, n, o, unit = false) => new THREE.InterleavedBufferAttribute(b, n, o, unit);
  const ib = buf(P, 6), cb = buf(C, 6), wb = buf(W, 4), rb = buf(R, 2), ob = O && buf(O, 2);
  const from0 = q => ({iP: at3(ib, 3, q * 6), iA: at3(ib, 3, q * 6 + 6), iB: at3(ib, 3, q * 6 + 9), iN: at3(ib, 3, q * 6 + 15), cA: at3(cb, 3, q * 6, true), cB: at3(cb, 3, q * 6 + 3, true),
    iW: at3(wb, 4, q * 4), iR: at3(rb, 2, q * 2), ...(ob ? {iO: at3(ob, 2, q * 2, true)} : {})});
  const whole = from0(0);
  for (const a in whole) geo.setAttribute(a, whole[a]);
  geo.instanceCount = segs * K;
  geo.boundingSphere = s.sphere.clone();
  geo.boundingSphere.radius += 0.01;
  geo.userData.sgHairSegments = segs;
  const on = slot !== 'lashes' && ns >= (phone === 'slow' ? 60 : LOD.strands), all = Math.max(segs, fileSegs || 0) * K;
  geo.userData.sgLod = {strands: ns, cum, w: wSum / Math.max(1, segs * 2), K, M, seg, bend, on, cap: on ? Math.min(1, liveSegs(phone) / all) : 1, from: from0, sets: new Map([[0, whole]])};
  geo.userData.sgWhole = whole;
  const mesh = new THREE.Mesh(geo, hairMaterial(THREE, shared, {msaa, clones: K, slices: M, lamps}));
  if (slot === 'hair' || slot === 'brows') mesh.material.uniforms.sgWild.value = lamps ? Math.min(0.0015, long / ns * 0.0025) : Math.min(0.0045, long / ns * 0.007);
  if (slot === 'hair' && lamps) {
    const each = long / ns, even = Math.sqrt(0.06 * segs / (ns * Math.max(segs, fileSegs || 0)));
    const apart = baby ? Math.max(even, gap) : even, few = Math.max(0, Math.min(1, (apart - 0.0024) / 0.0022)), curl = baby ? 1 : 1 - 0.6 * Math.max(0, Math.min(1, (bend / seg - 20) / 50));
    const u = mesh.material.uniforms;
    let shade = 1;
    u.sgKin.value = Math.max(0.0006, Math.min(0.0017 + 0.0008 * few, 0.5 * apart) * curl);
    u.sgSparse.value = few * (baby || each > 0.03 ? 1 : 0);
    if (style) u.sgMid.value.fromArray(style.mid);
    if (u.sgSparse.value > 0) u.sgKins.value = 16;
    if (each < 0.012) { u.sgKins.value = 20; u.sgSpec.value *= 0.35; }
    if (each < 0.012 && !person) { u.sgWidth.value *= bare ? 0.62 : 0.45; shade = bare ? 0.26 : 0.42; }
    if (each < 0.012 && style) { const x = Math.max(0, Math.min(1, (style.tall - 0.3) / 0.25)); u.sgTone.value = 1 - 0.55 * x * x * (3 - 2 * x); }
    u.sgTone.value *= shade;
    u.sgAlong.value = Math.max(0, Math.min(1, (each - 0.03) / 0.03));
    u.sgVelvet.value = Math.max(0, Math.min(1, (0.018 - each) / 0.006));
  }
  mesh.material.uniforms.sgHasOcc.value = O ? 1 : 0;
  if (slot === 'beard') mesh.material.uniforms.sgWidth.value *= 0.32;
  if (slot === 'brows' && !on && lamps) { mesh.material.uniforms.sgTone.value = bare && !person ? 1 : 0.6; mesh.material.uniforms.sgWidth.value *= bare && !person ? 0.4 : 1.35; }
  if (slot === 'brows' && on && lamps && !person) { mesh.material.uniforms.sgTone.value = 0.42; mesh.material.uniforms.sgWidth.value *= 0.45; }
  if (slot === 'brows' && !on && lamps && person) { mesh.material.uniforms.sgWidth.value *= 0.65; mesh.material.uniforms.sgKin.value = 0.0008; }
  if (slot === 'lashes') { mesh.material.uniforms.sgTone.value = 0.3; mesh.material.uniforms.sgLift.value = 0.0012; }
  geo.userData.sgRoots = roots;
  if (s.over) { geo.userData.sgOver = s.over.points; geo.userData.sgOver.step = s.over.step; }
  geo.userData.sgMean = s.mean;
  geo.userData.sgLong = long / Math.max(1, ns);
  geo.userData.sgTold = s.told && Math.min(...geo.userData.sgMean) < 0.9;
  mesh.name = s.name;
  mesh.position.copy(s.at.position); mesh.quaternion.copy(s.at.quaternion); mesh.scale.copy(s.at.scale);
  mesh.castShadow = false; mesh.receiveShadow = false;
  mesh.userData = {...U, sgHair: slot, sgSegments: segs, ...(stray ? {sgStray: true} : {})};
  geo.userData.sgLine = s.line;
  mesh.raycast = hairRaycast(THREE);
  mesh.onBeforeRender = hairLod(THREE);
  return mesh;
}

export const piecesAt = (seg, bend, ppm) => Math.max(1, Math.ceil(Math.sqrt(seg * ppm * bend / 2.4) - 0.2));

export function hairLod(THREE) {
  const c = new THREE.Vector3();
  return function (renderer, scene, camera, geometry, material) {
    const L = geometry?.userData?.sgLod, U = material?.uniforms;
    if (!L || !U?.sgLodWidth || !camera?.projectionMatrix) return 1;
    let share = 1, cuts = 1;
    if ((L.on || L.M > 1) && geometry.boundingSphere) {
      c.copy(geometry.boundingSphere.center).applyMatrix4(this.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      const e = camera.projectionMatrix.elements, ry = U.sgRes?.value?.y || 600;
      const ppm = camera.isOrthographicCamera ? e[5] * 0.5 * ry : e[5] * 0.5 * ry / Math.max(0.05, -c.z);
      if (L.on) share = lodShare(L.w * (U.sgWidth?.value ?? 1) * ppm, {px: U.sgLampN && U.sgThin ? U.sgThin.value : LOD.px});
      if (L.M > 1 && !U.sgCap) cuts = Math.min(L.M, piecesAt(L.seg, L.bend, ppm));
    }
    if (U.sgCuts) { U.sgCuts.value = cuts; geometry.setDrawRange(0, cuts * 6); }
    if (U.sgCap) { share = Math.min(share, U.sgCap.value / Math.max(1, L.cum[L.strands] * L.K)); material.uniformsNeedUpdate = true; }
    else if (U.sgLampN) share = Math.min(share, Math.max(L.cap ?? 1, U.sgLive?.value ?? 1));
    else if (turning && !(U.sgStochastic?.value > 0.5)) share = Math.min(share, L.cap ?? 1);
    const n = Math.max(1, Math.min(L.strands, Math.round(share * L.strands)));
    const parts = U.sgTurn && !U.sgCap ? Math.min(8, Math.ceil(L.strands / n - 0.001)) : 1, first = parts > 1 ? Math.round(Math.floor(U.sgTurn.value * parts) * (L.strands - n) / (parts - 1)) : 0;
    if (L.from && (L.first || 0) !== first) {
      L.first = first;
      if (L.sets.size > 40) L.sets = new Map([[0, L.sets.get(0)]]);
      const set = L.sets.get(first) || L.from(L.cum[first]);
      L.sets.set(first, set);
      for (const a in set) geometry.setAttribute(a, set[a]);
    }
    geometry.instanceCount = (L.cum[first + n] - L.cum[first]) * L.K;
    U.sgLodWidth.value = L.strands / n;
    return n / L.strands;
  };
}

const proxies = new WeakMap();
export function hairRaycast(THREE) {
  return function (ray, hits) {
    const g = this.geometry?.userData?.sgLine;
    if (!g) return;
    let proxy = proxies.get(g);
    if (!proxy) { proxy = new THREE.LineSegments(g); proxies.set(g, proxy); }
    proxy.matrixWorld.copy(this.matrixWorld);
    const keep = ray.params.Line;
    ray.params.Line = {...(keep || {}), threshold: 0.004};
    const before = hits.length;
    try { proxy.raycast(ray, hits); } finally { ray.params.Line = keep; }
    for (let i = before; i < hits.length; i++) hits[i].object = this;
  };
}

function styleOf(lines) {
  let long = 0, n = 0, top = -Infinity, tall = 0, one = 0;
  const done = () => { long += one; if (one >= 0.05) tall += one; one = 0; };
  for (const o of lines) {
    const p = o.geometry.getAttribute('position'), idx = lineIndex(o);
    for (let s = 0; s < idx.length; s += 2) {
      const a = idx[s], b = idx[s + 1];
      if (!s || a !== idx[s - 1]) { done(); n++; top = Math.max(top, p.getY(a)); }
      one += Math.hypot(p.getX(b) - p.getX(a), p.getY(b) - p.getY(a), p.getZ(b) - p.getZ(a));
    }
  }
  done();
  return n ? {long: long / n, tall: tall / Math.max(long, 1e-9), mid: [0, top - 0.09, 0]} : null;
}

export function dropStubs(root) {
  const out = [];
  root.traverse(o => { if ((o.isLineSegments || o.isLine) && stub(o)) out.push(o); });
  for (const o of out) o.removeFromParent();
}
function stub(o) {
  const p = o.geometry?.getAttribute('position'), i = p && lineIndex(o), n = i ? i.length >> 1 : 0, ends = [];
  for (let s = 0, from = 0; s < n; s++) if (s === n - 1 || i[s * 2 + 2] !== i[s * 2 + 1]) { if (ends.push([i[from * 2], i[(from + s + 1 >> 1) * 2], i[s * 2 + 1]]) > 5) return false; from = s + 1; }
  return ends.length > 0 && slotOf(o) === 'hair' && ends.every(([a, m, b]) => {
    const at = [a, m, b].map(k => [p.getX(k), p.getY(k), p.getZ(k)]), off = (x, y) => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]), long = off(at[0], at[2]);
    return long > 0.03 && at[2][1] - at[0][1] > 0.9 * long && off(at[0], at[1]) + off(at[1], at[2]) < 1.002 * long;
  });
}

export async function buildAll(THREE, root, opts = {}) {
  const lines = linesOf(root);
  return drawAll(THREE, lines, await countAll(THREE, root, lines, opts), opts);
}
export const linesOf = root => { const l = []; root.traverse(o => { if (o.isLineSegments || o.isLine) l.push(o); }); return l; };
export async function countAll(THREE, root, lines, opts = {}) {
  if (opts.fit) await opts.fit(root, lines.filter(o => slotOf(o) === 'hair'));
  if (opts.lash) for (const o of lines) if (slotOf(o) === 'lashes') opts.lash(o, lineIndex(o));
  const fileSegs = countSegments(root);
  const occ = await shellOcclusion(THREE, lines.filter(o => slotOf(o) === 'hair'), opts.yieldFn);
  const style = opts.lamps && styleOf(lines.filter(o => slotOf(o) === 'hair')), all = [];
  for (const o of lines) {
    all.push(await strandsOf(THREE, o, {...opts, style, occ: occ.get(o) || null}));
    if (opts.yieldFn) await opts.yieldFn();
  }
  return {all, fileSegs, style};
}
export function drawAll(THREE, lines, {all, fileSegs, style}, opts = {}) {
  let segs = 0;
  lines.forEach((o, i) => {
    const m = all[i] && ribbonsOf(THREE, all[i], {...opts, fileSegs, style});
    if (!o.parent) return;
    if (m) { o.parent.add(m); segs += m.userData.sgSegments; }
    o.parent.remove(o);
    o.material?.dispose?.();
  });
  return segs;
}

export const OCC_BINS = Object.freeze([24, 48]);
export const OCC_DEPTH = 0.014;
export async function shellOcclusion(THREE, lines, yieldFn = async () => {}) {
  const out = new Map();
  if (!lines.length) return out;
  const box = new THREE.Box3(), v = new THREE.Vector3();
  const pts = lines.map(o => { o.updateMatrix(); return {o, pos: o.geometry?.getAttribute('position'), m: o.matrix}; }).filter(x => x.pos && x.pos.count);
  for (const {pos, m} of pts) for (let i = 0; i < pos.count; i += 7) box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(m));
  if (box.isEmpty()) return out;
  const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  c.y -= size.y * 0.12;
  const [NT, NP] = OCC_BINS, rmax = new Float32Array(NT * NP);
  const bin = p => {
    const x = p.x - c.x, y = p.y - c.y, z = p.z - c.z, r = Math.hypot(x, y, z) || 1e-6;
    const th = Math.min(NT - 1, Math.floor(Math.acos(Math.max(-1, Math.min(1, y / r))) / Math.PI * NT));
    const ph = Math.min(NP - 1, Math.floor((Math.atan2(z, x) / (Math.PI * 2) + 0.5) * NP));
    return [th * NP + ph, r];
  };
  for (const {pos, m} of pts) {
    for (let i = 0; i < pos.count; i++) { const [k, r] = bin(v.fromBufferAttribute(pos, i).applyMatrix4(m)); if (r > rmax[k]) rmax[k] = r; }
    await yieldFn();
  }
  const shell = new Float32Array(NT * NP);
  for (let t = 0; t < NT; t++) for (let p = 0; p < NP; p++) {
    let sum = 0, n = 0;
    for (let dt = -1; dt <= 1; dt++) for (let dp = -1; dp <= 1; dp++) {
      const tt = t + dt;
      if (tt < 0 || tt >= NT) continue;
      const r = rmax[tt * NP + ((p + dp + NP) % NP)];
      if (r > 0) { sum += r; n++; }
    }
    shell[t * NP + p] = n ? Math.max(rmax[t * NP + p], sum / n) : 0;
  }
  for (const {o, pos, m} of pts) {
    const a = new Uint8Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const [k, r] = bin(v.fromBufferAttribute(pos, i).applyMatrix4(m));
      const d = Math.max(0, shell[k] - r);
      a[i] = Math.round(255 * (0.18 + 0.82 * Math.exp(-d / OCC_DEPTH)));
    }
    out.set(o, a);
    await yieldFn();
  }
  return out;
}

export function countSegments(root) {
  let n = 0;
  root?.traverse(o => {
    if (!(o.isLineSegments || o.isLine)) return;
    const g = o.geometry, c = g?.index ? g.index.count : g?.getAttribute('position')?.count || 0;
    n += o.isLineSegments ? c >> 1 : Math.max(0, c - 1);
  });
  return n;
}
