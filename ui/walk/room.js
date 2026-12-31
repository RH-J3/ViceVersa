import * as THREE from 'three';
import {PITCH, HALF, HIGH, HEX, ARCH, CAR_X, TURN, ENDS, NEON, HEX_GLSL} from './plan.js';

const f = (n, d = 5) => n.toFixed(d);
const V = `
varying vec3 vW;
varying vec2 vUv;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const COMMON = `
varying vec3 vW;
varying vec2 vUv;
uniform vec3 uNeon[5];
uniform vec3 uHexA, uHexB;
uniform float uRows, uZ0, uSoft;
const float PITCH = ${f(PITCH)}, HALF = ${f(HALF)}, HIGH = ${f(HIGH)}, HEXY = ${f(HEX.y)}, HEXW = ${f(HEX.half)}, ENDS = ${f(ENDS)};
vec3 neon(float t) {
  float x = clamp(t, 0.0, 0.9999) * 4.0; int i = int(floor(x));
  return mix(uNeon[i], uNeon[i + 1], x - float(i));
}
vec3 rowNeon(float r) { return neon(uRows > 1.0 ? r / (uRows - 1.0) : 0.0); }

vec3 flowNeon(float z) { return rowNeon(clamp((uZ0 - ENDS - z) / PITCH - 0.5, 0.0, uRows - 1.0)); }
float rowOf(float z) { return clamp(floor((uZ0 - ENDS - z) / PITCH), 0.0, uRows - 1.0); }
float zOf(float r) { return uZ0 - ENDS - PITCH * (r + 0.5); }
vec3 hexCol(float x) { return mix(uHexA, uHexB, smoothstep(-5.0, 5.0, x)); }

float cov(float d, float h, float w) { w = max(w, 1e-5); return clamp((min(h, d + 0.5 * w) - max(-h, d - 0.5 * w)) / w, 0.0, 1.0); }
float wide(vec2 n, vec2 q) { return length(vec2(dot(n, dFdx(q)), dot(n, dFdy(q)))) * uSoft; }

vec3 lay(vec3 under, vec3 tube, float c) {
  if (uSoft > 1.5) return mix(under, tube, c);
  float a = c / (1.0 + dot(tube, vec3(0.1))), b = (1.0 - c) / (1.0 + dot(under, vec3(0.1)));
  return (tube * a + under * b) / (a + b);
}

vec3 arch(vec2 p, float a, float s) {
  if (p.y > s) { vec2 v = p - vec2(0.0, s); float l = max(length(v), 1e-4); return vec3(l - a, v / l); }
  return vec3(abs(p.x) - a, p.x < 0.0 ? -1.0 : 1.0, 0.0);
}

vec2 ribs(float u, float w) {
  float s = fract(u) - 0.5, k = 1.0 - smoothstep(0.3, 0.95, w);
  return vec2(mix(0.74, 0.34 + 0.66 * cos(s * 3.14159), k), s * 2.0 * k * (1.0 - smoothstep(0.5 - max(w, 0.05), 0.5, abs(s))));
}
`;

const WALL = COMMON + `
const float A = ${f(ARCH.a)}, S = ${f(ARCH.s)};
void main() {
  vec2 q = vW.zy;
  float r = rowOf(vW.z), y = vW.y, zc = zOf(r);
  vec2 p = vec2(vW.z - zc, y);
  vec3 a0 = arch(p, A, S), own = rowNeon(r);
  float inside = 1.0 - smoothstep(-0.004, 0.004, a0.x);

  vec3 light = vec3(0.0); float lean = 0.0;
  for (int k = -2; k <= 2; k++) {
    float rk = r + float(k);
    if (rk < 0.0 || rk > uRows - 1.0) continue;
    vec3 a = arch(vec2(vW.z - zOf(rk), y), A, S);
    float d = abs(a.x), i = 0.115 / (d + 0.045) * exp(-d * 0.28);
    light += rowNeon(rk) * i;
    if (k == 0) lean = -sign(a.x) * a.y * smoothstep(0.0, 0.1, d) * exp(-d * 0.5);
  }
  vec3 over = hexCol(vW.x) * 0.095 / (1.0 + 1.1 * (HEXY - y));
  vec3 flow = flowNeon(vW.z), strip = flow * 0.05 / (y + 0.10);
  vec2 rb = ribs(vW.z / 0.105, wide(vec2(1.0, 0.0), q) / 0.105);
  float shade = max(0.0, rb.x + 0.38 * rb.y * lean);
  vec3 ribbed = vec3(0.105, 0.095, 0.114) * ((light + strip) * shade + over * rb.x);

  vec2 c = p + vec2(0.0, 0.25); float l = length(c), ang = atan(c.x, c.y) * 7.0;
  float ray = (0.5 - abs(fract(ang) - 0.5)) / 7.0 * l;
  float brass = cov(ray, 0.007, wide(vec2(c.y, -c.x) / l, q)) * smoothstep(0.5, 0.75, l);
  vec3 step2 = arch(p, A - 0.34, S);
  float lip = cov(abs(step2.x), 0.02, wide(step2.yz, q));
  vec3 panel = mix(vec3(0.030, 0.040, 0.050), vec3(0.52, 0.37, 0.17), clamp(brass + lip, 0.0, 1.0) * 0.8) * (light * 0.85 + strip + over);
  panel *= mix(0.72, 1.0, smoothstep(0.0, 0.35, -step2.x)) ;
  vec3 col = mix(ribbed, panel, inside);

  float pd = abs(abs(p.x) - PITCH * 0.5);
  float rows = step(-0.3, (uZ0 - ENDS - vW.z) / PITCH) * step((uZ0 - ENDS - vW.z) / PITCH, uRows + 0.3);
  float pil = cov(pd, 0.17, wide(vec2(1.0, 0.0), q)) * rows;
  vec3 stone = vec3(0.12, 0.105, 0.115) * (light * 0.8 + over * 1.6 + strip) * (0.7 + 0.3 * smoothstep(0.17, 0.10, pd));
  col = mix(col, stone, pil);
  float slot = cov(pd, 0.007, wide(vec2(1.0, 0.0), q)) * rows * smoothstep(0.45, 0.5, y) * smoothstep(3.45, 3.4, y);
  col += vec3(2.6, 1.9, 1.15) * slot + vec3(0.05, 0.036, 0.02) * rows * pil / (1.0 + 90.0 * pd) ;
  col *= smoothstep(-0.12, 0.16, y) * mix(0.55, 1.0, smoothstep(HEXY, HEXY - 0.5, y));

  float t0 = cov(abs(a0.x), 0.030, wide(a0.yz, q));
  vec3 a1 = arch(p, A - 0.17, S);
  float t1 = cov(abs(a1.x), 0.009, wide(a1.yz, q));
  col = lay(col, own + dot(own, vec3(0.33)) * 0.55, t0);
  col = lay(col, own * 0.62, t1 * 0.9);
  col = lay(col, flow * 0.75, cov(abs(y - 0.055), 0.012, wide(vec2(0.0, 1.0), q)));
  gl_FragColor = vec4(col, 1.0);
}`;

const TOP = COMMON + HEX_GLSL + `

vec3 hexN(vec2 p, float R) {
  vec2 s = vec2(1.7320508, 3.0) * R, a = mod(p, s) - s * 0.5, b = mod(p - s * 0.5, s) - s * 0.5;
  vec2 g = dot(a, a) < dot(b, b) ? a : b, q = abs(g);
  float e = dot(q, vec2(0.5, 0.8660254));
  vec2 n = q.x > e ? vec2(1.0, 0.0) : vec2(g.x * g.y < 0.0 ? -0.5 : 0.5, 0.8660254);
  return vec3(R * 0.8660254 - max(q.x, e), n);
}
void main() {
  vec2 p = vW.xz;
  vec3 h = hexN(p, ${f(HEX.r)});
  vec2 b = abs(p) - vec2(HEXW, uZ0 - ${f(HEX.end)});
  float w = wide(h.yz, p), on = 1.0 - smoothstep(-0.004, 0.004, max(b.x, b.y));
  vec3 lamp = hexCol(p.x);
  vec3 rd = normalize(vW - cameraPosition);
  vec2 u = p + rd.xz * (HIGH - HEXY) / max(abs(rd.y), 0.06);
  float far = smoothstep(0.25, 1.4, length(fwidth(p))), du = wgHex(u, ${f(HEX.r)});
  vec3 up = hexCol(u.x) * mix(0.030 / (du + 0.10), 0.07, far) * (1.0 - smoothstep(HEXW - 0.2, HEXW + 1.6, abs(u.x)));
  vec2 g = abs(fract(u / 1.25) - 0.5);
  float seam = cov((0.5 - max(g.x, g.y)) * 1.25, 0.012, length(fwidth(u)) * 0.7);
  vec3 col = vec3(0.058, 0.054, 0.064) * (0.05 + up) * (1.0 - 0.75 * seam * (1.0 - far));
  col *= mix(0.5, 1.0, smoothstep(HALF, HALF - 1.4, abs(u.x)));
  float zr = zOf(rowOf(p.y)), dl = length(vec2(abs(p.x) - 7.55, p.y - zr));
  col += vec3(2.4, 1.75, 1.05) * (0.020 / (0.02 + dl * dl * 1.6)) * 0.10;
  col = mix(col, vec3(0.006), cov(dl, 0.115, length(fwidth(p)) * 0.7));
  col = lay(col, vec3(9.0, 6.8, 4.3), cov(dl, 0.078, length(fwidth(p)) * 0.7));

  float edge = abs(length(max(b, 0.0)) + min(max(b.x, b.y), 0.0));
  col += lamp * 0.05 / (1.0 + edge * 14.0) * 0.10;
  col = mix(col, vec3(0.010) + lamp * 0.004, cov(h.x, ${f(HEX.line * 2.7)}, w) * on);
  col = lay(col, lamp, cov(h.x, ${f(HEX.line)}, w) * on);
  col = lay(col, lamp * 0.5, cov(edge, 0.012, wide(b.x > b.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0), p)));
  gl_FragColor = vec4(col, 1.0);
}`;

const FAR = COMMON + `
uniform sampler2D tSign, tGlow;
uniform vec3 uSign;
uniform float uSignOn;
void main() {
  vec2 q = vW.xy;
  float y = vW.y;
  vec2 rb = ribs(vW.x / 0.14, wide(vec2(1.0, 0.0), q) / 0.14);
  vec2 s = (q - vec2(0.0, uSign.z)) / uSign.xy + 0.5;
  vec2 gl = (q - vec2(0.0, uSign.z)) / (uSign.xy * 1.6) + 0.5;
  vec2 ed = smoothstep(vec2(0.0), vec2(0.12), gl) * smoothstep(vec2(1.0), vec2(0.88), gl);
  vec3 glow = pow(texture2D(tGlow, gl).rgb, vec3(2.2)) * ed.x * ed.y * uSignOn;
  vec3 end = neon(1.0);

  vec2 b = abs(q - vec2(0.0, uSign.z)) - uSign.xy * 0.5 - vec2(0.12, 0.0);
  float fr = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0), fd = abs(fr - 0.02), fe = abs(fr - 0.16);
  vec2 n = vec2(abs(vW.x) - 6.35, y);
  vec3 a0 = arch(n, 1.42, 1.72), a1 = arch(n, 1.25, 1.72);
  vec3 light = glow * 2.6 + end * 0.05 / (fd + 0.07) + neon(0.0) * 0.095 / (abs(a0.x) + 0.05) * exp(-abs(a0.x) * 0.5) + hexCol(vW.x) * 0.095 / (1.0 + 1.1 * (HEXY - y));
  vec3 col = mix(vec3(0.105, 0.095, 0.114) * rb.x, vec3(0.035, 0.030, 0.045), 1.0 - smoothstep(-0.01, 0.01, fr)) * light;
  col *= smoothstep(-0.12, 0.16, y) * mix(0.55, 1.0, smoothstep(HEXY, HEXY - 0.5, y));
  float fw = length(fwidth(q)) * 0.7;
  col = lay(col, end * 0.72, cov(fd, 0.012, fw));
  col = lay(col, end * 0.34, cov(fe, 0.006, fw));
  col = lay(col, neon(0.0) + dot(neon(0.0), vec3(0.33)) * 0.55, cov(abs(a0.x), 0.028, wide(a0.yz, q)));
  col = lay(col, neon(0.0) * 0.6, cov(abs(a1.x), 0.009, wide(a1.yz, q)) * 0.9);
  if (s.x > 0.0 && s.x < 1.0 && s.y > 0.0 && s.y < 1.0) { vec3 t = texture2D(tSign, s).rgb; col += pow(t, vec3(2.2)) * 8.5 * uSignOn; }
  gl_FragColor = vec4(col, 1.0);
}`;

const DOOR = COMMON + `
void main() {
  vec2 q = vW.xy; float y = vW.y;
  vec2 b = abs(q - vec2(0.0, 1.6)) - vec2(3.2, 1.75);
  float d = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0);
  vec3 warm = vec3(5.4, 4.1, 2.7), light = warm * 0.075 / (abs(d) + 0.06) + hexCol(vW.x) * 0.095 / (1.0 + 0.9 * (HEXY - y));
  vec2 up = ribs(vW.x / 0.14, wide(vec2(1.0, 0.0), q) / 0.14), ac = ribs(y / 0.115, wide(vec2(0.0, 1.0), q) / 0.115);
  float slat = max(0.0, ac.x + 0.55 * ac.y);
  vec3 col = d < 0.0 ? vec3(0.105, 0.108, 0.120) * slat * light : vec3(0.105, 0.095, 0.114) * up.x * light;
  col *= smoothstep(-0.12, 0.16, y);
  col = lay(col, warm, cov(abs(d), 0.022, length(fwidth(q)) * 0.7) * step(0.02, y));
  gl_FragColor = vec4(col, 1.0);
}`;

const FLOOR_V = `
uniform mat4 uTex;
varying vec3 vW;
varying vec2 vUv;
varying vec4 vM;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vUv = uv; vM = uTex * w;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FLOOR = COMMON + `
varying vec4 vM;
uniform sampler2D tMirror, tCol, tRough, tNor, tShade;
uniform float uMirror, uLod, uLen;
uniform vec4 uBeamA[2], uBeamB[2];

vec3 beams(vec2 p) {
  float sum = 0.0;
  for (int i = 0; i < 2; i++) {
    vec4 a = uBeamA[i], b = uBeamB[i];
    vec2 side = vec2(-b.y, b.x);
    for (int k = 0; k < 2; k++) {
      vec2 q = p - a.xy - side * (k == 0 ? b.z : -b.z);
      float ahead = max(dot(q, b.xy), 0.02), off = dot(q, side) / ahead, down = a.z / ahead, r = sqrt(dot(q, q) + a.z * a.z);
      sum += a.w * exp(-down * down * 3.4 - off * off * 3.0) * a.z / (r * r * r) * smoothstep(0.02, 0.4, ahead);
    }
  }
  return vec3(1.0, 0.95, 0.86) * sum;
}
void main() {
  vec2 p = vW.xz;
  vec3 con = texture2D(tCol, p / 3.4).rgb, con2 = texture2D(tCol, p.yx / 9.7).rgb;
  float ro = texture2D(tRough, p / 3.4).g, blot = texture2D(tRough, p.yx / 11.0).g;
  vec3 eye = cameraPosition - vW; float dist = length(eye); eye /= dist;
  float F = 0.055 + 0.945 * pow(1.0 - clamp(eye.y, 0.0, 1.0), 5.0);

  float ax = abs(vW.x), wall = HALF - ax, r = rowOf(vW.z);
  vec3 light = hexCol(vW.x) * 0.070 * mix(0.55, 1.0, smoothstep(0.0, 3.0, wall));
  for (int k = -1; k <= 1; k++) {
    float rk = r + float(k);
    if (rk < 0.0 || rk > uRows - 1.0) continue;
    float dz = vW.z - zOf(rk);
    light += rowNeon(rk) * 0.62 * exp(-wall * 0.95) * exp(-dz * dz * 0.22);
  }
  light += neon(1.0) * 0.20 * exp(-abs(vW.z + uZ0) * 0.6) * exp(-vW.x * vW.x * 0.05);

  float shade = texture2D(tShade, vec2(p.x / (2.0 * HALF) + 0.5, (uZ0 - p.y) / uLen)).r;
  light = light * shade + beams(p);
  vec3 alb = mix(vec3(0.034, 0.034, 0.038), con * mix(vec3(0.7), con2 * 2.6, 0.5) * 0.22, 0.78) * mix(0.80, 1.18, blot);

  float zl = vW.z + (ax - ${f(CAR_X)}) * ${f(Math.tan(TURN))}, ph = (uZ0 - ENDS - zl) / PITCH;
  float ld = abs(ph - floor(ph + 0.5)) * PITCH * ${f(Math.cos(TURN))};
  float own = step(-0.2, ph) * step(ph, uRows + 0.2) * smoothstep(2.95, 3.0, ax) * smoothstep(7.95, 7.9, ax), wl = length(fwidth(p)) * 0.7;
  float line = cov(ld, 0.009, wl) * own;
  float rail = cov(abs(ax - 2.62), 0.012, wide(vec2(1.0, 0.0), p));
  alb = mix(alb, vec3(0.62, 0.44, 0.20), rail);
  vec3 col = alb * light * smoothstep(-0.05, 0.35, wall);
  vec3 strip = mix(hexCol(vW.x) * 0.1, vec3(1.0, 0.9, 0.78), 0.35) * own;
  col += alb * strip * 0.028 / (ld + 0.035) * smoothstep(0.7, 0.0, ld);

  vec3 rf = (hexCol(vW.x) * 0.05 + neon(0.5) * 0.02);
  if (uMirror > 0.5) {
    float worn = smoothstep(0.30, 0.80, mix(ro, blot, 0.45));
    vec2 wob = (texture2D(tNor, p / 3.4, 4.0).xy * 2.0 - 1.0) * 0.0060 * (0.35 + worn) + vec2(sin(p.y * 1.9 + p.x * 0.8), cos(p.x * 2.3 - p.y * 0.6)) * 0.0007;
    vec2 m = vM.xy / vM.w + wob / (1.0 + dist * 0.12), e = vec2(0.0007, 0.0015) * (0.25 + 1.9 * worn);
    float lod = uLod + 1.15 * worn;
    rf = textureLod(tMirror, m, lod).rgb * 0.36;
    rf += textureLod(tMirror, m + vec2(e.x, e.y * 0.4), lod).rgb * 0.13 + textureLod(tMirror, m - vec2(e.x, e.y * 0.4), lod).rgb * 0.13;
    rf += textureLod(tMirror, m + vec2(-e.x * 0.5, e.y), lod).rgb * 0.13 + textureLod(tMirror, m + vec2(e.x * 0.5, -e.y), lod).rgb * 0.13;
    rf += textureLod(tMirror, m + vec2(0.0, e.y * 2.4), lod + 0.7).rgb * 0.06 + textureLod(tMirror, m - vec2(0.0, e.y * 2.4), lod + 0.7).rgb * 0.06;
    rf = min(rf, vec3(16.0)) * mix(1.0, 0.80, worn);

    vec3 soft = vec3(0.0);
    for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472 + 0.4; soft += textureLod(tMirror, clamp(m + vec2(cos(a) * 0.022, sin(a) * 0.040), 0.002, 0.998), 3.6).rgb; }
    col += min(soft / 6.0, vec3(6.0)) * (0.030 + 0.055 * worn) * (0.5 + con) * mix(0.3, 1.0, shade);
  }
  col = mix(col, strip * 2.1, line);
  gl_FragColor = vec4(col * (1.0 - F) + rf * min(1.0, F * 1.15), 1.0);
}`;

const SIGN = [2048, 1024];
function drawSign(c, font) {
  const g = c.getContext('2d'), [W, H] = SIGN;
  g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.lineCap = g.lineJoin = 'round';
  const tube = (path, colour, w, core = 0.42) => {
    g.beginPath(); path(); g.strokeStyle = colour; g.lineWidth = w; g.stroke();
    g.beginPath(); path(); g.strokeStyle = 'rgba(255,255,255,.72)'; g.lineWidth = w * core; g.stroke();
  };
  const mix = (a, b, t) => 'rgb(' + a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(',') + ')';
  const cx = W / 2, cy = 400, R = 318;
  for (let i = 0, y = -R + 16; i < 13 && y < R * 0.62; i++) {
    const x = Math.sqrt(Math.max(0, R * R - y * y)), t = (y + R) / (1.62 * R);
    if (x > 26) tube(() => { g.moveTo(cx - x, cy + y); g.lineTo(cx + x, cy + y); }, mix([255, 196, 40], [255, 34, 120], t), 13 - 5 * t);
    y += 34 + 9 * t;
  }
  tube(() => g.arc(cx, cy, R + 26, Math.PI * 0.93, Math.PI * 2.07), 'rgb(255,120,40)', 8);
  const palm = (x, y, s, dir) => {
    const at = (a, b) => [x + a * s * dir, y + b * s], to = (a, b, c2, d) => g.quadraticCurveTo(...at(a, b), ...at(c2, d));
    tube(() => { g.moveTo(...at(0, 0)); to(20, -250, 96, -470); }, 'rgb(20,230,205)', 12);
    tube(() => { g.moveTo(...at(30, 0)); to(46, -240, 108, -462); }, 'rgb(20,230,205)', 7);
    for (const [a, b, c2, d] of [[-10, -590, -120, -470], [-60, -520, -150, -370], [20, -650, -40, -590], [190, -640, 250, -560], [230, -570, 330, -440], [210, -480, 270, -330], [40, -430, -40, -300]])
      tube(() => { g.moveTo(...at(100, -472)); to(a, b, c2, d); }, 'rgb(40,255,150)', 9);
  };
  palm(430, 800, 1.18, 1); palm(W - 430, 800, 1.18, -1);
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  let size = 330;
  g.font = `400 ${size}px ${font}`;
  size = Math.min(size, size * 1500 / Math.max(1, g.measureText('VICE VERSA').width));
  g.font = `400 ${size}px ${font}`;
  g.lineWidth = 46; g.strokeStyle = '#000'; g.strokeText('VICE VERSA', cx, 868);
  g.fillStyle = 'rgba(46,4,26,1)'; g.fillText('VICE VERSA', cx, 868);
  g.lineWidth = 15; g.strokeStyle = 'rgb(255,28,128)'; g.strokeText('VICE VERSA', cx, 868);
  g.lineWidth = 5.5; g.strokeStyle = 'rgba(255,214,234,.95)'; g.strokeText('VICE VERSA', cx, 868);
  tube(() => { g.moveTo(cx - 720, 946); g.lineTo(cx + 720, 946); }, 'rgb(20,230,205)', 9);
}
function drawGlow(from, to) {
  const a = document.createElement('canvas'), g = to.getContext('2d');
  a.width = 32; a.height = 16;
  const s = a.getContext('2d');
  s.imageSmoothingEnabled = g.imageSmoothingEnabled = true; s.imageSmoothingQuality = g.imageSmoothingQuality = 'high';
  s.fillStyle = '#000'; s.fillRect(0, 0, 32, 16); s.drawImage(from, 6, 3, 20, 10);
  g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, to.width, to.height);
  g.globalCompositeOperation = 'lighter';
  for (const [x, y] of [[0, 0], [5, 3], [-5, 3], [5, -3], [-5, -3]]) { g.globalAlpha = 0.42; g.drawImage(a, x, y, to.width, to.height); }
  g.globalAlpha = 1;
}

const lin = a => new THREE.Color().setRGB(...a, THREE.LinearSRGBColorSpace);
const MOODS = {
  studio: {a: [10.2, 10.8, 11.6], b: [10.2, 10.8, 11.6], pale: 0, neon: NEON, k: 6.2},
  vice: {a: [9.6, 0.75, 4.4], b: [0.4, 7.4, 8.2], pale: 0.76, neon: NEON, k: 6.4},
  sunset: {a: [12.0, 6.4, 2.5], b: [11.5, 4.6, 2.9], pale: 0.62, neon: [[1, 0.40, 0.07], [1, 0.20, 0.10], [1, 0.08, 0.26], [0.75, 0.10, 0.62], [1, 0.52, 0.12]], k: 6.2}};

export function makeRoom(P, {renderer, quality = 'high', onChange = () => {}} = {}) {
  const high = quality !== 'low', group = new THREE.Group(), kept = [];
  group.name = 'walk-room';
  let gone = false;
  const later = () => { if (!gone) onChange(); };
  const U = {uNeon: {value: NEON.map(c => lin(c).multiplyScalar(MOODS.studio.k))}, uHexA: {value: lin(MOODS.studio.a)}, uHexB: {value: lin(MOODS.studio.b)},
    uRows: {value: P.rows}, uZ0: {value: P.z0}, uSoft: {value: 1}}, light = {...U, wgPale: {value: MOODS.studio.pale}};
  const blank = (r, g, b) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; kept.push(t); return t; };
  const mat = (fragmentShader, uniforms = {}, vertexShader = V) => { const m = new THREE.ShaderMaterial({uniforms: {...U, ...uniforms}, vertexShader, fragmentShader, toneMapped: false}); kept.push(m); return m; };
  const plane = (w, h, m, x, y, z, rx, ry) => {
    const g = new THREE.PlaneGeometry(w, h), o = new THREE.Mesh(g, m);
    kept.push(g);
    o.position.set(x, y, z); o.rotation.set(rx, ry, 0);
    o.castShadow = o.receiveShadow = false; o.matrixAutoUpdate = false; o.updateMatrix();
    group.add(o);
    return o;
  };
  const top = HEX.y, L = P.len, side = mat(WALL);
  plane(L, top, side, -HALF, top / 2, 0, 0, Math.PI / 2);
  plane(L, top, side, HALF, top / 2, 0, 0, -Math.PI / 2);
  plane(HALF * 2, L, mat(TOP), 0, HEX.y, 0, Math.PI / 2, 0);
  plane(HALF * 2, top, mat(DOOR), 0, top / 2, P.z0, 0, Math.PI);

  const cs = document.createElement('canvas'), cg = document.createElement('canvas');
  [cs.width, cs.height] = SIGN; cg.width = 256; cg.height = 128;
  const tSign = new THREE.CanvasTexture(cs), tGlow = new THREE.CanvasTexture(cg);
  tSign.anisotropy = high ? 8 : 2; tGlow.generateMipmaps = false; tGlow.minFilter = THREE.LinearFilter;
  kept.push(tSign, tGlow);
  const FALL = '"VC Head","Archivo SG","Bebas Neue","Arial Narrow",Impact,sans-serif';
  const sign = font => { drawSign(cs, font); drawGlow(cs, cg); tSign.needsUpdate = tGlow.needsUpdate = true; };
  sign(FALL);
  if (typeof FontFace === 'function' && document.fonts) {
    const face = new FontFace('WG Sign', `url(${new URL('../fonts/vc-head.woff2', import.meta.url).href}) format("woff2")`, {weight: '100 900'});
    face.load().then(x => { document.fonts.add(x); if (!gone) { sign('"WG Sign",' + FALL); later(); } }).catch(() => {  });
  }
  plane(HALF * 2, top, mat(FAR, {tSign: {value: tSign}, tGlow: {value: tGlow}, uSign: {value: new THREE.Vector3(7.2, 3.6, 2.02)}, uSignOn: {value: 1}}), 0, top / 2, P.z1, 0, 0);

  const rt = new THREE.WebGLRenderTarget(2, 2, {type: THREE.HalfFloatType, samples: high ? 4 : 0, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter});
  const beamA = [0, 1].map(() => new THREE.Vector4(0, 0, 0.6, 0)), beamB = [0, 1].map(() => new THREE.Vector4(0, 1, 0.6, 0));
  const st = new THREE.WebGLRenderTarget(Math.round(HALF * 2 * 40), Math.min(4096, Math.round(L * 40)), {format: THREE.RedFormat, depthBuffer: false}), above = new THREE.OrthographicCamera(-HALF, HALF, L / 2, -L / 2, 0.1, 20);
  above.position.set(0, 10, 0); above.up.set(0, 0, -1); above.lookAt(0, 0, 0); above.updateMatrixWorld();
  const onFloor = (what, clear) => {
    const to = renderer.getRenderTarget(), was = renderer.autoClear, col = renderer.getClearColor(new THREE.Color()), al = renderer.getClearAlpha();
    renderer.autoClear = false; renderer.setRenderTarget(st);
    if (clear) { renderer.setClearColor(0xffffff, 1); renderer.clear(); renderer.setClearColor(col, al); }
    if (what) renderer.render(what, above);
    renderer.setRenderTarget(to); renderer.autoClear = was;
  };
  onFloor(null, true);
  const F = {tShade: {value: st.texture}, uLen: {value: L}, uBeamA: {value: beamA}, uBeamB: {value: beamB}, tMirror: {value: rt.texture}, uTex: {value: new THREE.Matrix4()}, uMirror: {value: 0}, uLod: {value: 0},
    tCol: {value: blank(96, 96, 98)}, tRough: {value: blank(110, 110, 110)}, tNor: {value: blank(128, 128, 255)}};
  const floor = plane(HALF * 2, L, mat(FLOOR, F, FLOOR_V), 0, 0, 0, -Math.PI / 2, 0);
  floor.name = 'walk-floor';
  const loader = new THREE.TextureLoader();
  for (const [k, name, srgb] of [['tCol', 'diff', true], ['tRough', 'rough', false], ['tNor', 'nor_gl', false]]) {
    loader.load(new URL(`../vendor/textures/concrete_floor_worn_001_${name}_2k.jpg`, import.meta.url).href, t => {
      if (gone) { t.dispose(); return; }
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = high ? 8 : 2; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      kept.push(t); F[k].value = t; later();
    }, undefined, () => {  });
  }

  const eye = new THREE.PerspectiveCamera(); eye.layers.enable(1);
  const up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), way = new THREE.Vector3(), turn = new THREE.Matrix4();
  function mirror(scene, camera, hide = []) {
    camera.updateMatrixWorld();
    at.setFromMatrixPosition(camera.matrixWorld);
    turn.extractRotation(camera.matrixWorld);
    way.set(0, 0, -1).applyMatrix4(turn).add(at);
    eye.position.set(at.x, -at.y, at.z);
    eye.up.copy(up).applyMatrix4(turn); eye.up.y *= -1;
    way.y = -way.y;
    eye.lookAt(way);
    eye.near = camera.near; eye.far = camera.far;
    eye.updateMatrixWorld();
    eye.projectionMatrix.copy(camera.projectionMatrix); eye.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    F.uTex.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    const was = hide.filter(o => o && o.visible), seen = floor.visible, shade = renderer.shadowMap.autoUpdate, to = renderer.getRenderTarget(), clear = renderer.autoClear;
    for (const o of was) o.visible = false;
    floor.visible = false; renderer.shadowMap.autoUpdate = false; renderer.autoClear = true;
    U.uSoft.value = 2.4;
    try { renderer.setRenderTarget(rt); renderer.render(scene, eye); F.uMirror.value = 1; }
    finally { U.uSoft.value = 1; renderer.setRenderTarget(to); renderer.autoClear = clear; renderer.shadowMap.autoUpdate = shade; floor.visible = seen; for (const o of was) o.visible = true; }
  }

  let env = null;
  function takeEnv() {
    const size = high ? 512 : 256, cube = new THREE.WebGLCubeRenderTarget(size, {type: THREE.HalfFloatType, generateMipmaps: false}), cam = new THREE.CubeCamera(0.05, 200, cube);
    const alone = new THREE.Scene(), home = group.parent, was = F.uMirror.value, shown = group.visible, to = renderer.getRenderTarget();
    F.uMirror.value = 0; group.visible = true;
    cam.position.copy(P.probe);
    alone.add(group, cam);
    const pm = new THREE.PMREMGenerator(renderer), old = env;
    try { cam.update(renderer, alone); env = pm.fromCubemap(cube.texture); }
    finally {
      renderer.setRenderTarget(to); pm.dispose(); cube.dispose();
      alone.remove(group); if (home) home.add(group);
      group.visible = shown; F.uMirror.value = was;
    }
    old?.dispose();
    return env.texture;
  }

  return {group, floor, light, takeEnv, mirror,
    shades(all) { const x = new THREE.Scene(); x.matrixWorldAutoUpdate = false; for (const m of all) m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; x.children = all; onFloor(x, true); x.children = []; },
    beams(on) { for (let i = 0; i < 2; i++) { const b = on[i]; if (b) { beamA[i].set(b.x, b.z, b.y, b.k * 170); beamB[i].set(b.dx, b.dz, b.half, 0); } else beamA[i].w = 0; } },
    setMood(name) {
      const m = MOODS[name] || MOODS.studio;
      U.uHexA.value.copy(lin(m.a)); U.uHexB.value.copy(lin(m.b)); light.wgPale.value = m.pale;
      m.neon.forEach((c, i) => U.uNeon.value[i].copy(lin(c)).multiplyScalar(m.k));
    },
    resize(w, h) { const k = high ? 0.62 : 0.34; rt.setSize(Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k))); },
    dispose() { gone = true; for (const x of kept) x.dispose(); kept.length = 0; rt.dispose(); st.dispose(); env?.dispose(); env = null; group.removeFromParent(); }};
}
