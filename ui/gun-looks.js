let D = null, B = null, job = null;
const lists = new Map(), factory = new WeakMap();
const here = new URL(import.meta.url), get = f => fetch(new URL(f + here.search, here)).then(r => r.ok ? r : Promise.reject(new Error(f)));
export function load() {
  return job ||= Promise.all([get('extras-gunlooks.json').then(r => r.json()), get('extras-gunlooks.bin').then(r => r.arrayBuffer())])
    .then(([j, b]) => { if (j?.v === 1 && typeof DecompressionStream === 'function') { D = j; B = b; } }).catch(() => { D = null; });
}
const kitOf = (kit, gun) => { const k = D?.kits[kit]; return k && k.guns.includes(gun) ? k : null; };
export const kitMods = (kit, gun) => kitOf(kit, gun)?.mods || [];
export const known = (kit, gun) => !!kitOf(kit, gun);

async function areas(piece, n) {
  const a = D.areas[piece]?.[n];
  if (!Array.isArray(a)) return a ?? null;
  if (!lists.has(a[0])) lists.set(a[0], new Response(new Blob([new Uint8Array(B, a[0], a[1])]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer().then(b => new Uint8Array(b)));
  return lists.get(a[0]);
}
const lin = c => { c /= 255; return Math.round(255 * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); };
const read = s => s.match(/.{10}/g).map(z => ({c: z[0] === '.' ? null : [0, 2, 4].map(i => lin(parseInt(z.slice(i, i + 2), 16))), m: parseInt(z.slice(6, 8), 16), r: parseInt(z.slice(8, 10), 16)}));

const felt = new WeakSet();
function feel(m) {
  if (felt.has(m) || m.metalnessMap || m.roughnessMap) return;
  felt.add(m);
  m.metalness = m.roughness = 1;
  const was = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    was?.call(m, s, r);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 sgFeel;\nvarying vec3 vSgFeel;\nvarying vec3 vSgAt;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSgFeel = sgFeel;\nvSgAt = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vSgFeel;
varying vec3 vSgAt;
float sgHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float sgNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(sgHash(i), sgHash(i + vec3(1,0,0)), f.x), mix(sgHash(i + vec3(0,1,0)), sgHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(sgHash(i + vec3(0,0,1)), sgHash(i + vec3(1,0,1)), f.x), mix(sgHash(i + vec3(0,1,1)), sgHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
float sgStep = length(fwidth(vSgAt)), sgFine = (sgNoise(vSgAt * 1800.0) - 0.5) * (1.0 - smoothstep(0.0002, 0.0007, sgStep)), sgWide = sgNoise(vSgAt * 60.0) * 0.6 + sgNoise(vSgAt * 210.0) * 0.4 - 0.5;
roughnessFactor = clamp(vSgFeel.y * mix(0.92, 0.56, vSgFeel.x) + sgFine * 0.14 + sgWide * 0.07, 0.12, 1.0);`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vSgFeel.x;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
float sgEdge = smoothstep(120.0, 700.0, length(fwidth(normal)) / max(sgStep, 1e-5)) * smoothstep(0.45, 0.8, vSgFeel.z);
diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 + sgFine * 0.1 + sgWide * 0.03), min(diffuseColor.rgb * 1.5 + 0.03, vec3(1.0)), sgEdge * 0.5);`)
      .replace('#include <aomap_fragment>', `float sgOpen = vSgFeel.z;
reflectedLight.indirectDiffuse *= sgOpen; reflectedLight.indirectSpecular *= sgOpen * sgOpen;
reflectedLight.directDiffuse *= mix(1.0, sgOpen, 0.6); reflectedLight.directSpecular *= mix(1.0, sgOpen, 0.8);`);
  };
  m.customProgramCacheKey = () => 'sg-gun-feel';
  m.needsUpdate = true;
}

const VIEWS = 48, SIDE = 384;
function shut(THREE, renderer, parts) {
  const box = new THREE.Box3(), at = [], v = new THREE.Vector3();
  for (const o of parts) {
    o.updateWorldMatrix(true, false);
    const n = o.geometry.attributes.position.count, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld); p[3 * i] = v.x; p[3 * i + 1] = v.y; p[3 * i + 2] = v.z; box.expandByPoint(v); }
    at.push(p);
  }
  const mid = box.getCenter(new THREE.Vector3()), R = box.getSize(new THREE.Vector3()).length() / 2 * 1.01;
  if (!(R > 0)) return;
  const far = new THREE.ShaderMaterial({side: THREE.DoubleSide, vertexShader: 'varying float z; void main() { gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); z = gl_Position.z * 0.5 + 0.5; }',
    fragmentShader: 'varying float z; void main() { float a = clamp(z, 0.0, 0.99999) * 255.0, b = fract(a) * 255.0; gl_FragColor = vec4(floor(a) / 255.0, floor(b) / 255.0, fract(b), 1.0); }', toneMapped: false});
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-R, R, R, -R, 0, 2 * R), rt = new THREE.WebGLRenderTarget(SIDE, SIDE), px = new Uint8Array(SIDE * SIDE * 4);
  parts.forEach((o, i) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(at[i], 3)); g.setIndex(o.geometry.index); const m = new THREE.Mesh(g, far); m.frustumCulled = false; scene.add(m); });
  const old = {rt: renderer.getRenderTarget(), c: renderer.getClearColor(new THREE.Color()), a: renderer.getClearAlpha(), s: renderer.shadowMap.autoUpdate};
  renderer.setRenderTarget(rt); renderer.setClearColor(0xffffff, 1); renderer.shadowMap.autoUpdate = false;
  const sum = at.map(p => new Float32Array(p.length / 3)), all = at.map(p => new Float32Array(p.length / 3)), nor = parts.map(o => {
    const a = o.geometry.attributes.normal, out = new Float32Array(a.count * 3), M = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix3(M).normalize(); out[3 * i] = v.x; out[3 * i + 1] = v.y; out[3 * i + 2] = v.z; }
    return out;
  });
  const d = new THREE.Vector3(), slack = R * 0.006;
  for (let k = 0; k < VIEWS; k++) {
    const y = 1 - 2 * (k + 0.5) / VIEWS, r = Math.sqrt(1 - y * y), t = k * 2.399963;
    d.set(Math.cos(t) * r, y, Math.sin(t) * r);
    cam.position.copy(mid).addScaledVector(d, R); cam.up.set(0, Math.abs(y) > 0.99 ? 0 : 1, Math.abs(y) > 0.99 ? 1 : 0); cam.lookAt(mid); cam.updateMatrixWorld();
    renderer.clear(); renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, SIDE, SIDE, px);
    const e = cam.matrixWorldInverse.elements;
    at.forEach((p, m) => {
      const N = nor[m], S = sum[m], A = all[m];
      for (let i = 0; i < S.length; i++) {
        const j = 3 * i, w = N[j] * d.x + N[j + 1] * d.y + N[j + 2] * d.z;
        if (w <= 0.05) continue;
        const X = p[j] + N[j] * slack, Y = p[j + 1] + N[j + 1] * slack, Z = p[j + 2] + N[j + 2] * slack;
        const sx = (e[0] * X + e[4] * Y + e[8] * Z + e[12]) / R * 0.5 + 0.5, sy = (e[1] * X + e[5] * Y + e[9] * Z + e[13]) / R * 0.5 + 0.5, z = -(e[2] * X + e[6] * Y + e[10] * Z + e[14]);
        const q = 4 * (Math.min(SIDE - 1, Math.max(0, sy * SIDE | 0)) * SIDE + Math.min(SIDE - 1, Math.max(0, sx * SIDE | 0)));
        A[i] += w;
        if (z <= ((px[q] + px[q + 1] / 255 + px[q + 2] / 65025) / 255) * 2 * R + slack) S[i] += w;
      }
    });
  }
  renderer.setRenderTarget(old.rt); renderer.setClearColor(old.c, old.a); renderer.shadowMap.autoUpdate = old.s;
  rt.dispose(); far.dispose(); scene.children.forEach(m => { m.geometry.index = null; m.geometry.dispose(); });
  parts.forEach((o, m) => { const f = o.geometry.attributes.sgFeel; if (f) { for (let i = 0; i < f.count; i++) f.array[3 * i + 2] = 255 * (all[m][i] ? 0.12 + 0.88 * sum[m][i] / all[m][i] : 1); f.needsUpdate = true; } });
}

export function studio(THREE, renderer) {
  const s = new THREE.Scene(), glow = (w, h, x, y, z, c, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide}));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.ShaderMaterial({side: THREE.BackSide, vertexShader: 'varying float h; void main() { h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float h; void main() { gl_FragColor = vec4(mix(vec3(0.09, 0.09, 0.105), vec3(0.26, 0.275, 0.31), smoothstep(-0.5, 0.9, h)), 1.0); }'})));
  glow(10, 4, 0, 8, 4, '#fff6ea', 10); glow(3, 9, -8, 2, 6, '#eef3ff', 7); glow(2, 9, 9, 1, 4, '#fff1e0', 7); glow(14, 4.5, 0, 3, 10, '#ffffff', 2.6); glow(8, 1.2, 0, -5, 7, '#cfd8ff', 1);
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, 0.015).texture;
  s.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); p.dispose();
  return t;
}

export async function dress(THREE, pieces, kit, gun, renderer) {
  await load();
  if (!D) return;
  const K = kitOf(kit, gun), look = K?.look || {}, move = (K ? K.move : D.guns[gun]) || {};
  for (const [piece, root] of pieces) {
    const mark = look[piece] ?? -1;
    const to = pieces.has(move[piece]?.[1]) ? move[piece] : [0];
    root.position.set(to[0], -(to[2] || 0), 0);
    if (root.userData.sgLook === mark) continue;
    const parts = [];
    root.traverse(o => { if (o.isMesh && o.geometry?.attributes.color) parts.push(o); });
    const n = parts.reduce((a, o) => a + o.geometry.attributes.color.count, 0);
    const area = mark < 0 ? null : await areas(piece, n), zones = mark < 0 ? null : read(D.looks[mark]);
    let at = 0;
    for (const o of parts) {
      if (!factory.has(o)) { factory.set(o, o.geometry.attributes.color); o.geometry = o.geometry.clone(); }
      const g = o.geometry, first = factory.get(o), k = first.count;
      const c = new Uint8Array(k * 4), f = new Uint8Array(k * 3).fill(255);
      for (let i = 0; i < k; i++) {
        const a = Math.round(first.getW(i) * 255), z = area === null ? null : zones[typeof area === 'number' ? area : area[at + i]];
        const metal = Math.min(3, Math.max(0, Math.ceil(a / 50) - 1)), own = [Math.round(first.getX(i) * 255), Math.round(first.getY(i) * 255), Math.round(first.getZ(i) * 255)];
        c.set(z?.c || own, 4 * i); c[4 * i + 3] = 255;
        f[3 * i] = z ? z.m : metal * 85; f[3 * i + 1] = z ? z.r : Math.min(255, Math.round((a - metal * 50) * 5.1));
      }
      at += k;
      g.setAttribute('color', new THREE.BufferAttribute(c, 4, true));
      g.setAttribute('sgFeel', new THREE.BufferAttribute(f, 3, true));
      for (const m of [].concat(o.material)) feel(m);
    }
    root.userData.sgLook = mark;
  }
  if (renderer) {
    const all = [];
    for (const root of pieces.values()) root.traverse(o => { if (o.isMesh && o.geometry?.attributes.normal && !o.material?.transparent) all.push(o); });
    shut(THREE, renderer, all);
  }
}
