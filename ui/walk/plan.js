import * as THREE from 'three';

export const PITCH = 4.9;
export const HALF = 8.8;
export const HIGH = 4.5;
export const HEX = {y: 4.05, r: 1.05, line: 0.024, half: 6.2, end: 0.4};
export const ARCH = {a: 1.72, s: 1.72};
export const CAR_X = 5.35;
export const TURN = 28 * Math.PI / 180;
export const EYE = 1.6;
export const ENDS = 6.2;

export function plan(n) {
  const rows = Math.max(2, Math.ceil(n / 2)), len = rows * PITCH + ENDS * 2, z0 = len / 2, z1 = -len / 2, bays = [];
  const zOf = r => z0 - ENDS - PITCH * (r + 0.5);
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1, row = i >> 1;
    const nx = -side * Math.cos(TURN), nz = Math.sin(TURN);
    bays.push({i, side, row, x: side * CAR_X, z: zOf(row), ry: Math.atan2(-nx, -nz), nose: [nx, nz]});
  }
  const mid = Math.floor((rows - 1) / 2);
  return {n, rows, len, z0, z1, bays, zOf, probe: new THREE.Vector3(0, 1.1, zOf(mid)), start: new THREE.Vector3(0, EYE, z0 - 1.6)};
}

export const NEON = [[1, 0.09, 0.42], [0.62, 0.12, 1], [0.12, 0.3, 1], [0.03, 0.85, 0.78], [1, 0.42, 0.08]];
export function neonAt(t, to = new THREE.Color()) {
  const x = Math.min(0.9999, Math.max(0, t)) * (NEON.length - 1), i = Math.floor(x), f = x - i;
  return to.setRGB(...[0, 1, 2].map(k => NEON[i][k] * (1 - f) + NEON[i + 1][k] * f), THREE.LinearSRGBColorSpace);
}

export const HEX_GLSL = `
float wgHex(vec2 p, float R) {
  vec2 s = vec2(1.7320508, 3.0) * R;
  vec2 a = mod(p, s) - s * 0.5, b = mod(p - s * 0.5, s) - s * 0.5;
  vec2 g = abs(dot(a, a) < dot(b, b) ? a : b);
  return R * 0.8660254 - max(g.x, dot(g, vec2(0.5, 0.8660254)));
}`;
