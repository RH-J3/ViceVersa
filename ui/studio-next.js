import * as THREE from 'three/webgpu';
import {pass, mrt, output, normalView, diffuseColor, velocity, metalness, roughness, packNormalToRGB, unpackRGBToNormal,
  sample, vec2, vec3, vec4, add, convertToTexture, screenUV, screenSize, uniform, mix, step, abs, positionLocal, mx_cell_noise_float, normalize, float,
  reflector, lights, pmremTexture, reflectVector, atan, fwidth, length, positionViewDirection, pow,
  attribute, materialColor, materialRoughness, materialMetalness, materialClearcoat, materialClearcoatRoughness, select, floor, fract, sin, cos, mod, min, dFdx, dFdy, normalLocal, clamp, mat3, max, dot, saturate, texture, uv, positionWorld, cameraPosition, mx_noise_float, smoothstep, exp, renderOutput, saturation, Fn, texture3D, normalWorld, materialEmissive, builtinGIContext, transformNormalToView, If, bool} from 'three/tsl';
import {ssgi} from 'three/addons/tsl/display/SSGINode.js';
import {ao} from 'three/addons/tsl/display/GTAONode.js';
import {ssr} from 'three/addons-next/tsl/display/SSRNode.js';
import {traa} from 'three/addons/tsl/display/TRAANode.js';
import {taau} from 'three/addons-next/tsl/display/TAAUNode.js';
import {vxgi} from 'three/addons-next/lighting/vxgi/VXGINode.js';
import {bloom} from 'three/addons/tsl/display/BloomNode.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {GroundedSkybox} from 'three/addons/objects/GroundedSkybox.js';
import {RectAreaLightTexturesLib} from 'three/addons/lights/RectAreaLightTexturesLib.js';
import {MeshoptDecoder} from './vendor/meshoptimizer/meshopt_decoder_reference.js';
import {placeOf, lampKind, LAMP_MAT, SHADED, SHADED_ANY} from './car-lamps.js';
import {initEdit} from './studio-edit.js';
import {initTap} from './studio-tap.js';
import {shotOf} from './studio-part.js';
import {initPhoto} from './studio-photo.js';
import {initPad} from './studio-pad.js';
import {preview as fitPreview, end as fitPreviewEnd} from './studio-preview.js';
import {initMore} from './studio-more.js';
import {take, arrived, tidy, fingerprint, lookKey} from './studio-direct.js';
import {bakeShade} from './studio-shade.js';
import {loadShop, buildShop, ROOM as SHOP, DOOR as SHOP_DOOR} from './studio-shop.js';
import {roomsFit, loadRoom, loadLight, buildRoom, floorShade, drawMirror, airNode, focus as roomFocus, lens as roomLens} from './studio-rooms.js';
import {gather, whoLight, undress} from './studio-rooms-who.js';
import {cullable} from './studio-cull.js';
import {between, glide} from './studio-between.js';
import {packPictures} from './studio-pack.js';

const $ = id => document.getElementById(id);
const msg = t => { const m = $('sn-msg'); m.textContent = t || ''; m.classList.toggle('busy', /…(\s*\d+%)?$/.test(t || '')); };
const painted = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const HDR = {studio: 'vendor/hdri/studio_small_09_1k.hdr', sunset: 'vendor/hdri/venice_sunset_2k.hdr'};
const QS = new URLSearchParams(location.search || (() => { try { return window.parent !== window ? window.parent.location.search : ''; } catch { return ''; } })());

const PLACES = {
  workshop: {bg: 0x06070c, own: true, box: SHOP, door: SHOP_DOOR, fov: 43, env: 0.78, exp: 1, hot: 0},
  cove: {hdr: 'studio', bg: 0x172640, amb: .35, env: 1.04, exp: 1, hot: 0},
  emerald: {bg: 0x031513, hdr: 'studio', amb: 0.14, env: 0.93, exp: 0.88, hot: 0},
  'garage-sunset': {garage: 'sunset', cap: 1.2}, 'garage-night': {garage: 'night', cap: 1.2}, 'garage-day': {garage: 'day', cap: 1.2},
  studio: {bg: 0x050608, hdr: 'studio', amb: 0.3, cap: 1.5}, neon: {bg: 0x030208, hdr: 'studio', amb: 0.12, env: 0.41, exp: 0.95, hot: 0}, sunset: {hdr: 'sunset', hot: 0, env: 0.4, cap: 2, sat: 0.5}};
const ownRoom = p => p.startsWith('own-');
const PLACE_NAME = {workshop: 'Night workshop', cove: 'Bahia House', emerald: 'Emerald hall', 'garage-sunset': 'Coastal dusk', 'garage-night': 'City night', 'garage-day': 'Bay daylight', studio: 'Photo studio', neon: 'Neon night', sunset: 'Open sunset'};
const TOD = {
  sunset: {zen: 0x1a1f5e, mid: 0xc8387a, hor: 0xff7a35, low: 0x241a33, sun: 0xffa45c, dir: [0.9, 0.075, 0.42], glow: 1, sunI: 2.1, sunC: 0xff8a50,
    strip: 0xfff0dc, stripI: 5.6, city: 0x2a1a30, face: 0.1, win: 1.6, cove: 0xff8a3c, coveI: 3, amb: 0.4, fill: 0.65, sky: 0xffc7a2, gnd: 0x4a3550, top: 0, palm: 0x0d080f, line: 0xff3048, lineI: 5},
  night: {zen: 0x01020a, mid: 0x0b0a2a, hor: 0x2a1d5a, low: 0x03040a, sun: 0x9fb4ff, dir: [0.7, 0.5, 0.5], glow: 0.06, sunI: 0, sunC: 0xffffff,
    strip: 0xe6efff, stripI: 6.5, city: 0x0a0b18, face: 0, win: 4.5, cove: 0x00d8ff, coveI: 4, amb: 0.16, fill: 0.35, sky: 0x93a4ff, gnd: 0x14142a, top: 0.9, palm: 0x020305, line: 0xff2eaa, lineI: 6},
  day: {zen: 0x1f5fc8, mid: 0x86b6f0, hor: 0xcfe6ff, low: 0x5d86a8, sun: 0xfff6e4, dir: [0.62, 0.62, 0.48], glow: 0.7, sunI: 3.4, sunC: 0xfff3e0,
    strip: 0xffffff, stripI: 3, city: 0x9fb0c6, face: 0.35, win: 0, cove: 0xffffff, coveI: 0.6, amb: 0.6, fill: 1.5, sky: 0xdfeaff, gnd: 0x8a8478, top: 0, palm: 0x55503f, line: 0xffffff, lineI: 0.5}};

const LEVELS = {
  lite: {name: 'Lite', fx: {gi: false, ssr: false, bloom: true, aa: true}, low: 0.5, px: 620e3, turn: 430e3, mirror: 0.34, area: false, shadow: 1024, envSize: 256, env: 1.35, envEvery: 6},
  balanced: {name: 'Balanced', fx: {gi: false, ssr: false, bloom: true, aa: true}, low: 0.65, px: 1.3e6, turn: 1.2e6, mirror: 0.5, area: false, shadow: 2048, envSize: 512, env: 1.35, envEvery: 3, ao: true, vx: 0.5, vxRes: 96},
  full: {name: 'Full', fx: {gi: true, ssr: true, bloom: true, aa: true}, low: 0.8, px: 2.6e6, turn: 1.8e6, mirror: 0.6, area: false, shadow: 2048, envSize: 1024, env: 1.35, envEvery: 2, ao: true, vx: 0.75, vxRes: 128}};
const DOWN = {full: 'balanced', balanced: 'lite'};
function fewerWrites(backend) {
  const utils = backend?.isWebGPUBackend && backend.bindingUtils, was = utils?.updateBinding;
  if (!was || QS.get('writes') === 'old') return;
  utils.updateBinding = function (binding) {
    const ranges = binding.updateRanges, data = binding.buffer;
    if (!(ranges.length > 1) || !ArrayBuffer.isView(data)) return was.call(this, binding);
    let from = Infinity, to = 0;
    for (const r of ranges) { if (r.start < from) from = r.start; if (r.start + r.count > to) to = r.start + r.count; }
    backend.device.queue.writeBuffer(backend.get(binding).buffer, from * data.BYTES_PER_ELEMENT, data, from, to - from);
  };
}
function slimShadows() {
  const P = THREE.ShadowNode.prototype, was = P.setupRenderTarget;
  P.setupRenderTarget = function (...a) { const r = was.apply(this, a); r.shadowMap.texture.internalFormat = 'r8unorm'; return r; };
}
function guessLevel() {
  let name = '';
  try {
    const own = renderer?.backend?.gl, opt = {powerPreference: 'high-performance'};
    const gl = own || document.createElement('canvas').getContext('webgl2', opt) || document.createElement('canvas').getContext('webgl', opt);
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER) || '');
    if (!own) gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {  }
  S.gpu = name;
  if (/swiftshader|llvmpipe|software|basic render|mali|adreno|powervr|videocore|intel\(r\) hd|hd graphics|uhd graphics|gma/i.test(name)) return 'lite';
  if (/rtx|radeon rx|rx \d{4}|arc\(tm\)|arc a\d|gtx (1[06][678]0|1660|980|1070|1080)|quadro rtx|apple m\d+ (pro|max|ultra)/i.test(name)) return 'full';
  return 'balanced';
}
const store = {get: k => { try { return localStorage.getItem('vv-studio-' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('vv-studio-' + k, v); } catch {  } }};
function setLevel(k, why) {
  if (!LEVELS[k]) return;
  const L = LEVELS[k];
  S.level = k; S.dyn = 1; S.slow = S.fast = 0;
  Object.assign(S.fx, L.fx);
  if (L.vx && vxCan()) S.fx.gi = true;
  for (const f of Object.keys(S.fx)) if ($('fx-' + f)) $('fx-' + f).checked = S.fx[f];
  mirrorScale();
  for (const l of [...(stage.strips || []), stage.warm, stage.warmSide]) if (l) l.visible = L.area;
  shadowTexel.value.set(1 / L.shadow, 1 / L.shadow);
  if (stage.key) stage.key.shadow.mapSize.set(L.shadow, L.shadow);
  if ($('fx-level-note')) $('fx-level-note').textContent = why || '';
  if (pipeline) { lightMap(); buildPipeline(); fxBuilt(true); }
}
async function fxBuilt(sized) {
  if (asyncPipes()) await buildAlongside(scene, '');
  if (sized) resize();
}

const S = {place: 'emerald', finish: 'metallic', show: 'car', photo: false, exporting: false,
  car: null, person: null,
  orig: null, print: {},
  fx: {gi: true, ssr: true, bloom: true, aa: true}, res: 1, dyn: 1, auto: true, settle: 32, fly: null,
  sweep: {on: false, t: 0.24, play: 0, dirty: false}, lamps: false, stand: 20, turn: 0,
  frames: 0, last: performance.now(), fps: 0, ms: 0, slow: 0, fast: 0, samples: 0, sampleAt: 0, idle: false, home: null, envAt: 0};
let renderer, scene, camera, controls, pipeline, pmrem, envRT = null, pt = null, ptReady = false;
const hdr = {}, stage = {}, subjects = new THREE.Group();
const gradeSat = uniform(Number(QS.get('sat')) || 1.25), gradeCon = uniform(Number(QS.get('con')) || 1.06);
const split = uniform(0), flakeScale = uniform(650), flakeAmount = uniform(0.09), flakeKept = QS.get('flake') === 'fade' ? 0 : 1, flakeKeep = uniform(flakeKept), cabinU = uniform(0);
const requestedFrames = Number(QS.get('settleFrames'));
const settleFrames = Number.isInteger(requestedFrames) && requestedFrames >= 15 && requestedFrames <= 240 ? requestedFrames : 17;
const poke = (n = settleFrames) => { S.settle = Math.max(S.settle, n); S.stir = true; };
const blank3 = new THREE.Data3DTexture(new Uint8Array([255]), 1, 1, 1);
blank3.format = THREE.RedFormat; blank3.needsUpdate = true;
if (QS.get('blank3') !== 'nearest') blank3.minFilter = blank3.magFilter = THREE.LinearFilter;
const shadeU = {on: uniform(0), min: uniform(new THREE.Vector3()), size: uniform(new THREE.Vector3(1, 1, 1)), cell: uniform(0.08), inv: uniform(new THREE.Matrix4())};
const shadeT = texture3D(blank3);
const shadeK = Fn(() => {
  const p = shadeU.inv.mul(vec4(positionWorld, 1)).xyz, n = normalize(shadeU.inv.mul(vec4(normalWorld, 0)).xyz);
  const q = p.add(n.mul(shadeU.cell.mul(0.8))).sub(shadeU.min).div(shadeU.size);
  const v = shadeT.sample(q.clamp(0, 1)).r;
  const k = pow(saturate(v.div(0.5)), 1.5).max(0.05);
  return mix(float(1), k, shadeU.on.mul(float(1).sub(cabinU)));
})();
const shadeDone = new WeakSet();
const rubberK = uniform(1), rubber = m => /^tyre$/i.test(m.name) || m.userData.snRubber;
function shadeIt(p) {
  if (!p?.isNodeMaterial || shadeDone.has(p) || QS.get('shade') === '0') return p;
  if (p.transparent || p.userData.snGlass || p.userData.snLamp || p.userData.snIsPrint || p.isMeshBasicMaterial) return p;
  shadeDone.add(p);
  const pair = p.userData.snLive?.colorNode;
  const plain = pair ? pair[1] : p.colorNode;
  const k = rubber(p) ? shadeK.mul(rubberK) : shadeK;
  liveNode(p, 'colorNode', ((pair ? pair[0] : p.colorNode) || materialColor).mul(k), plain);
  p.aoNode = p.aoNode ? p.aoNode.mul(k) : k;
  p.needsUpdate = true;
  return p;
}
const twins = new WeakMap();
function nodeTwin(m) {
  if (!m || m.isNodeMaterial || m.transparent || m.isMeshBasicMaterial || !(m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) return m;
  if (!twins.has(m)) {
    const p = m.isMeshPhysicalMaterial ? new THREE.MeshPhysicalNodeMaterial() : new THREE.MeshStandardNodeMaterial();
    for (const k in m) if (k !== 'uuid' && k !== 'type' && !/^is[A-Z]/.test(k) && typeof m[k] !== 'function') p[k] = m[k];
    p.userData = {...m.userData};
    twins.set(m, p);
  }
  return twins.get(m);
}
function shadeCar(root) {
  if (QS.get('shade') === '0') return;
  root.traverse(o => {
    if (!o.isMesh) return;
    const list = (o.userData.snOrig || [].concat(o.material)).map(m => (m && !m.userData?.snGlass && !m.userData?.snLamp && !m.userData?.snIsPrint && !(m.emissive && m.emissive.r + m.emissive.g + m.emissive.b > 0.05) ? shadeIt(nodeTwin(m)) : m));
    if (o.userData.snOrig) o.userData.snOrig = list;
    const now = [].concat(o.material).map(m => shadeIt(nodeTwin(m)));
    o.material = Array.isArray(o.material) ? now : now[0];
  });
}
async function bakeCar(car) {
  if (QS.get('shade') === '0') return;
  shadeU.on.value = 0;
  const see = m => !m || m.transparent || m.userData?.snGlass || m.userData?.snLamp || m.userData?.snIsPrint || (m.opacity ?? 1) < 0.95 || m.alphaTest > 0.3;
  try {
    const fast = QS.get('shadework') !== '0';
    const early = r => {
      if (S.car !== car) return;
      shadeT.value = r.tex; shadeU.min.value.copy(r.min); shadeU.size.value.copy(r.size); shadeU.cell.value = r.cell; shadeU.on.value = 1;
      console.info(`Vice Studio car shade: rough one first, ${r.ms} ms`);
      poke();
    };
    const got = await bakeShade(car.root, {skip: see, stale: () => S.car !== car, work: fast, keep: fast, early: fast ? early : null});
    if (!got || S.car !== car) return;
    shadeT.value = got.tex; shadeU.min.value.copy(got.min); shadeU.size.value.copy(got.size); shadeU.cell.value = got.cell;
    shadeU.on.value = 1; car.shade = got;
    console.info(`Vice Studio car shade: ${got.cells} boxes, ${got.rays} rays, ${got.from}, ${got.ms} ms`);
    if (S.photo && ptReady) pt.updateMaterials();
    poke();
  } catch (e) { console.warn('Vice Studio: car shade not baked', e); }
}
const TONES = {aces: {map: 'ACESFilmicToneMapping', exp: 1}, neutral: {map: 'NeutralToneMapping', exp: 1.1}, agx: {map: 'AgXToneMapping', exp: 1}};
function toneSet() {
  S.aces = S.tone !== 'agx';
  renderer.toneMapping = THREE[TONES[S.tone].map];
  renderer.toneMappingExposure = S.aces ? 1.18 * TONES[S.tone].exp : 1.6;
}

const marks = [];
function mark(what) { if (marks.length > 600) marks.splice(0, 300); marks.push([performance.now(), what]); }
async function start() {

  const incoming = new Map();
  for (const k of ['car', 'person']) if (QS.get(k)) {
    incoming.set(k, fetch(QS.get(k), {priority: 'high'}).then(r => {
      if (!r.ok) throw new Error('Model request failed (' + r.status + ')');
      return r.arrayBuffer().then(async buffer => {
        const started = performance.now();
        const gltf = await readModel(buffer);
        return {buffer, gltf, elapsed:performance.now()-started};
      });
    }).catch(error => ({error})));
  }
  const rooms = fetch('api/extras/ownrooms').then(r => r.ok ? r.json() : null).then(j => j?.rooms || []).catch(() => []);
  if (QS.get('place') === 'cove') loadBay();
  if (QS.get('place') === 'workshop') loadShop(false);
  else if (STUDIO) rooms.then(l => l.some(r => r.opens === 'car') || loadShop(false));
  const wantGPU = QS.get('gpu') === '1' || (QS.get('gl') !== '1' && store.get('gpu') !== '0');
  const forceWebGL = !wantGPU || !('gpu' in navigator);
  const fell = store.get('fell'); store.set('fell', '');
  let timestamps = false;
  let requiredLimits, none = '';
  if (wantGPU && !('gpu' in navigator)) none = 'this browser has no WebGPU';
  if (!forceWebGL) {
    try {
      const ad = await navigator.gpu.requestAdapter({powerPreference: 'high-performance'});
      if (!ad) none = 'the browser offered no graphics card for it';
      timestamps = !!ad?.features?.has('timestamp-query') && QS.get('timing') === '1';
      const i = ad?.info || {};
      S.gpuCard = [i.vendor, i.architecture, i.description || i.device].filter(Boolean).join(' ').slice(0, 70);
      const max = ad?.limits?.maxColorAttachmentBytesPerSample || 32;
      if (max > 32) requiredLimits = {maxColorAttachmentBytesPerSample: Math.min(max, 64)};
      const vary = ad?.limits?.maxInterStageShaderVariables || 16;
      if (vary > 16) requiredLimits = {...(requiredLimits || {}), maxInterStageShaderVariables: Math.min(vary, 28)};
      const list = ad?.limits?.maxTextureArrayLayers || 256;
      if (list > 256) requiredLimits = {...(requiredLimits || {}), maxTextureArrayLayers: Math.min(list, 2048)};
    } catch (e) { none = 'asking for the graphics card failed: ' + String(e?.message || e).slice(0, 80); }
  }
  renderer = new THREE.WebGPURenderer({canvas: $('sn-view'), trackTimestamp: timestamps, antialias: false, depth: false, forceWebGL, powerPreference: 'high-performance', ...(requiredLimits ? {requiredLimits} : {})});
  renderer.onDeviceLost = info => {
    fallBack('it lost the graphics device' + (info?.message ? ': ' + String(info.message).slice(0, 80) : ''));
    if (!S.fell) { S.gone = true; msg('The 3D view stopped: this device ran out of graphics memory. Your edits are kept. Go back and open the car again.'); }
  };
  S.tone = TONES[QS.get('tone')] ? QS.get('tone') : TONES[store.get('tone')] ? store.get('tone') : 'aces';
  toneSet();
  S.light = ['photo', 'classic'].includes(QS.get('light')) ? QS.get('light') : store.get('light') === 'photo' ? 'photo' : 'classic';
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  await renderer.init();
  if (wantGPU && !renderer.backend?.isWebGPUBackend) none ||= 'it would not start';
  fewerWrites(renderer.backend);
  if (QS.get('pack') !== '0') packPictures(renderer.backend, () => poke());
  if (renderer.backend.isWebGPUBackend) slimShadows();
  try { renderer.backend?.device?.addEventListener?.('uncapturederror', e => { S.gpuSaid ||= String(e?.error?.message || e).replace(/\s+/g, ' ').slice(0, 160); console.error('Vice Studio: WebGPU said,', S.gpuSaid); }); } catch {  }
  const guess = guessLevel();
  addRooms(await rooms, /swiftshader|llvmpipe|software|basic render/i.test(S.gpu));
  const want = QS.get('place') || document.documentElement.dataset.place, first = !STUDIO && PLACES[want] ? want : homeRoom(KIND) || (STUDIO ? 'workshop' : S.place);
  if (PLACES[first].from) loadRoom(PLACES[first].from);
  THREE.RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init());
  pmrem = new THREE.PMREMGenerator(renderer);
  scene = new THREE.Scene();
  scene.environmentNode = stage.roomEnv = new RoomEnv();
  scene.add(subjects);
  camera = new DockCamera(32, 1, 0.05, 600);
  camera.position.set(-5.2, 1.6, -6.4);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.autoRotateSpeed = 0.8;
  controls.addEventListener('change', () => { poke(); if (S.photo && ptReady) pt.updateCamera(); });
  controls.addEventListener('start', () => { S.fly = null; });
  if (STAGE) { S.stage = true; controls.enabled = false; }
  buildStage();
  const pick = store.get('pick'), kept = store.get('level');
  S.pick = LEVELS[QS.get('level')] ? QS.get('level') : LEVELS[pick] ? pick : 'auto';
  setLevel(S.pick !== 'auto' ? S.pick : LEVELS[kept] && guess !== 'full' ? kept : guess);
  S.guess = guess;
  if (S.level === 'full') { S.res = 1.5; $('fx-res').value = '1.5'; }
  if (STUDIO) {
    S.place = 'workshop';
    carWorkspace();
  }
  cabin(false);
  if (QS.get('beamlamps') !== 'new') beamLamps();
  await setPlace(first);
  buildPipeline();
  const side = asyncPipes();
  resize(side);
  if (side) buildAlongside(scene, '').catch(e => console.warn('Vice Studio', e));
  addEventListener('resize', resize);
  wire();
  if (!STUDIO) S.more = initMore({S, showModel, poke, parse: async buffer => { const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); return l.parseAsync(buffer, './'); }});
  if (QS.get('hold') !== '1') renderer.setAnimationLoop(frame);
  await wanted();
  const PICK = STUDIO && (() => { try { const B = window.parent.SGExtras3D.bridge; return !!B.strip?.() && !!B.panel?.() && !B.chosen?.(); } catch { return false; } })();
  const got = PICK ? (msg('Pick a car in the panel to bring it in.'), true) : await fromHandoff();
  for (const [k, pending] of incoming) {
    const data = await pending;
    if (data.error) throw data.error;
    await placeModel(data.buffer, data.gltf, k, 'A model file.', data.elapsed);
  }
  incoming.clear();
  if (QS.get('hold') === '1') S.auto = false;
  if (EMBED === 'car') {
    document.body.classList.add('sn-embed');
    $('sn').classList.add('bare'); $('sn-show').hidden = false;
    let busy = false;
    setInterval(async () => {
      if (busy || S.exporting || document.hidden) return;
      busy = true;
      try { if (!S.car ? bridgeOf()?.viewer() : changedLive()) await showEdited(); } catch (e) { console.error('Vice Studio', e); } finally { busy = false; }
    }, 400);
  } else {
    S.edit = initEdit({showCar: showEdited, changed: () => !S.visiting && changedLive(), say: msg, first: PICK ? () => fromHandoff() : null,
      preview: q => { if (QS.get('preview') === '0') return; if (!q) fitPreviewEnd(); else if (!fitPreview(S.car?.root, q)) return; poke(); }, look: STUDIO ? lookAt : null});
    try { if ((S.car || STUDIO) && bridgeOf()?.panel()) await S.edit.show(true); } catch {  }
    if (STUDIO) initTap({canvas: renderer.domElement, THREE, camera: () => camera, root: () => (localStorage.getItem('vv-tap-view') === '1' && S.car && !S.photo && !S.inside && S.show !== 'person' && !S.before && S.edit.open && !S.edit.cars ? S.car.root : null), open: (...a) => S.edit.go(...a)});
  }
  if (STAGE) stageRun(got);
  if (none && (QS.get('gpu') === '1' || store.get('gpu') === '1')) msg('WebGPU is not on here (' + none + '), so this is WebGL 2. Everything but Photo mode works.');
  else if (fell) msg('WebGPU didn’t draw on this computer (' + fell + '), so this is WebGL 2. Everything but Photo mode works.');
  else if (!got && !S.car && !S.person) msg('Press Vice Studio on a 3D view in Vice Versa, or open a .glb file in the panel.');
  globalThis.ViceStudio = {marks, get tracer() { return pt; }, films: filmClear, take: (kind, o) => takeLive(kind, {label: 'from Vice Versa', ...o}), S, stage, flake: {flakeScale, flakeAmount, flakeKeep}, frame, showModel, setLevel, LEVELS, flyTo, view, setPlace, wallpaper, sleep: stageSleep, rest, shot: stageShot, BAKE, TOD, sky, THREE, get building() { return pipes.wait; }, get controls() { return controls; }, get camera() { return camera; }, get renderer() { return renderer; }};
}

function fallBack(why) {
  if (!renderer?.backend?.isWebGPUBackend || S.fell) return;
  S.fell = true;
  console.error('Vice Studio: WebGPU gave up,', why);
  store.set('gpu', '0'); store.set('fell', why + (S.gpuSaid ? '; it said: ' + S.gpuSaid : '') + (S.gpuCard ? '; card: ' + S.gpuCard : ''));
  const u = new URL(location.href); u.searchParams.delete('gpu');
  location.replace(u.href);
}
function allBlack() {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 24;
    const g = c.getContext('2d', {willReadFrequently: true});
    g.drawImage(renderer.domElement, 0, 0, 24, 24);
    const d = g.getImageData(0, 0, 24, 24).data;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 6 || d[i + 1] > 6 || d[i + 2] > 6) return false;
    return true;
  } catch { return false; }
}

const LAMP_PHOTO = +(new URLSearchParams(location.search).get('lampx') || 8), lampX = uniform(1);
const lamp = (hex, k) => { const m = new THREE.MeshStandardNodeMaterial({color: 0x000000, emissive: hex, emissiveIntensity: k, side: THREE.DoubleSide}); liveNode(m, 'emissiveNode', materialEmissive.mul(lampX)); return m; };
function box(w, h, d, mat, x, y, z, parent, shadow = false) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  parent.add(m);
  return m;
}
function footprint() {
  return stage.foot ||= {half: uniform(new THREE.Vector2(1, 2.2)), wheels: Array.from({length: 4}, () => uniform(new THREE.Vector3(0, 0, 99))), tyre: uniform(new THREE.Vector2(0.17, 0.2))};
}
function mirrorMat(hex, rough, strength) {
  const m = new THREE.MeshStandardNodeMaterial({color: hex, roughness: rough, metalness: 0});
  if (QS.get('floor') === 'old') {
    const graze = pow(float(1).sub(saturate(dot(normalView, positionViewDirection))), 3);
    m.emissiveNode = stage.mirror.rgb.min(vec3(1.6)).mul(mix(float(0.28), float(1), graze)).mul(strength);
    return m;
  }
  const F = footprint(), past = abs(positionWorld.xz).sub(F.half);
  const spread = smoothstep(0, 2.2, length(max(past, vec2(0)))).mul(0.85).add(0.15);
  const softness = spread.mul(3.2).add(0.6);
  const lod = max(float(0), softness.add(screenSize.y.div(1440).log2()).sub(1.15));
  const radius = softness.mul(spread).mul(2.6).div(screenSize);
  const tap = (x, y) => stage.mirror.sample(stage.mirror.uvNode.add(radius.mul(vec2(x, y)))).level(lod).rgb;
  const picture = tap(0, 0).mul(0.32).add(tap(-0.8, -0.35).add(tap(0.8, 0.35)).add(tap(0.35, -0.8)).add(tap(-0.35, 0.8)).mul(0.17));
  const facing = saturate(dot(normalView, positionViewDirection));
  const fresnel = float(0.05).add(pow(float(1).sub(facing), 5).mul(0.95));
  m.emissiveNode = picture.min(vec3(1.6)).mul(fresnel).mul(float(1).sub(spread.mul(0.35))).mul(strength).mul(2.2);
  return m;
}
function buildStage() {
  stage.mirror = reflector({resolutionScale: 0.5, generateMipmaps: QS.get('floor') !== 'old'});
  stage.mirror.target.rotateX(-Math.PI / 2);
  scene.add(stage.mirror.target);
  stage.plain = new THREE.MeshStandardMaterial({color: 0x08090b, roughness: 0.5, metalness: 0});
  stage.floorMat = mirrorMat(0x050506, 0.6, uniform(0.4));
  stage.floor = new THREE.Mesh(new THREE.CircleGeometry(60, 96), stage.floorMat);
  stage.floor.rotation.x = -Math.PI / 2;
  stage.floor.receiveShadow = true;
  scene.add(stage.floor);
  stage.catcher = new THREE.Mesh(new THREE.CircleGeometry(20, 64), new THREE.ShadowMaterial({opacity: 0.55}));
  stage.catcher.rotation.x = -Math.PI / 2;
  stage.catcher.position.y = 0.002;
  stage.catcher.receiveShadow = true;
  scene.add(stage.catcher);
  stage.fill = new THREE.HemisphereLight(0xffffff, 0x444444, 0);
  scene.add(stage.fill);
  stage.key = new THREE.DirectionalLight(0xffffff, 2.2);
  stage.key.castShadow = true;
  stage.key.shadow.mapSize.set(2048, 2048);
  stage.key.shadow.radius = 4;
  stage.key.shadow.filterNode = smoothShadow;
  stage.key.shadow.bias = -0.0003;
  stage.key.shadow.normalBias = 0.02;
  scene.add(stage.key, stage.key.target);
  stage.catcher.material.lightsNode = THREE.TSL.lights([stage.key]);
  stage.soft = new THREE.Group();
  const panel = (w, h, k, x, y, z, light) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lamp(0xffffff, k));
    m.position.set(x, y, z); m.lookAt(0, 0.6, 0);
    stage.soft.add(m);
    if (light) { const l = new THREE.RectAreaLight(0xffffff, light, w, h); l.position.copy(m.position); l.lookAt(0, 0.6, 0); stage.soft.add(l); }
  };
  panel(6, 2.6, 1.0, 0, 6.5, 0, 0.8);
  panel(0.9, 4.2, 1.3, -10, 2.4, -2, 0.5);
  panel(0.9, 4.2, 1.3, 10, 2.4, 2, 0.5);
  panel(5, 0.4, 1.6, 0, 3.6, -11, 0);
  scene.add(stage.soft);
  stage.neon = new THREE.Group();
  const bar = (hex, x) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.6, 0.08), lamp(hex, 9));
    const l = new THREE.RectAreaLight(hex, 14, 0.25, 2.6);
    l.position.set(0, 0, 0.05);
    g.add(m, l);
    g.position.set(x, 1.6, -1.2);
    g.lookAt(0, 0.7, 0);
    l.lookAt(0, 0.7, 0);
    return g;
  };
  const top = new THREE.RectAreaLight(0xffffff, 3, 4, 1.4);
  top.position.set(0, 4, 0);
  top.lookAt(0, 0, 0);
  const topMesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.4), lamp(0xffffff, 1.6));
  topMesh.position.copy(top.position);
  topMesh.rotation.x = Math.PI / 2;
  stage.neon.add(bar(0x00e5ff, -3.4), bar(0xff2eaa, 3.4), top, topMesh);
  scene.add(stage.neon);
  if (QS.get('areapool') !== '0') {
    stage.areaSrc = {studio: [], neon: []};
    stage.soft.traverse(o => { if (o.isRectAreaLight) { o.visible = false; stage.areaSrc.studio.push(o); } });
    stage.neon.traverse(o => { if (o.isRectAreaLight) { o.visible = false; stage.areaSrc.neon.push(o); } });
    stage.areaPool = Array.from({length: Math.max(stage.areaSrc.studio.length, stage.areaSrc.neon.length)}, () => { const l = new THREE.RectAreaLight(0xffffff, 0, 1, 1); scene.add(l); return l; });
  }
  stage.sweep = new THREE.Group();
  const sm = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.55), lamp(0xffffff, 7));
  sm.rotation.x = Math.PI / 2;
  const sl = new THREE.RectAreaLight(0xffffff, 9, 3.6, 0.55);
  sl.rotation.x = -Math.PI / 2;
  stage.sweep.add(sm, sl);
  stage.sweep.visible = S.sweep.on;
  scene.add(stage.sweep);
  footprint();
  const bm = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, fog: false});
  bm.colorNode = vec3(0);
  bm.opacityNode = Fn(() => {
    const q = positionWorld.xz, F = stage.foot;
    const d = abs(q).sub(F.half.sub(0.22));
    const out = length(max(d, vec2(0))).add(min(max(d.x, d.y), float(0))).sub(0.22);
    const body = float(1).sub(smoothstep(-0.3, 0.3, out)).mul(0.86);
    let tyres = float(0);
    for (const w of F.wheels) { const e = q.sub(w.xz).div(F.tyre); tyres = max(tyres, exp(dot(e, e).mul(-0.5)).mul(0.97)); }
    return max(body, tyres);
  })();
  stage.blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), bm);
  stage.blob.rotation.x = -Math.PI / 2; stage.blob.position.y = 0.006; stage.blob.renderOrder = 1; stage.blob.visible = false;
  scene.add(stage.blob);
  stage.beams = new THREE.Group();
  stage.beams.visible = true;
  scene.add(stage.beams);
}

const sky = {zen: uniform(new THREE.Color()), mid: uniform(new THREE.Color()), hor: uniform(new THREE.Color()), low: uniform(new THREE.Color()), sun: uniform(new THREE.Color()),
  dir: uniform(V3(1, 0.1, 0)), glow: uniform(1)};
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function skyColour(d) {
  const sd = max(dot(d, normalize(sky.dir)), 0);
  const above = mix(mix(sky.hor, sky.mid, saturate(d.y.mul(7))), sky.zen, pow(saturate(d.y.sub(0.06).mul(1.4)), 0.6));
  const below = mix(sky.hor, sky.low, saturate(d.y.negate().mul(7)));
  return mix(below, above, step(0, d.y)).add(sky.sun.mul(pow(sd, 2200).mul(7).add(pow(sd, 90).mul(0.45)).add(pow(sd, 8).mul(0.16))).mul(sky.glow));
}
const CITY = {rep: 3, h: 66, r: 250};
function cityTextures() {
  const W = 8192, H = 1024, a = document.createElement('canvas'), b = document.createElement('canvas');
  a.width = b.width = W; a.height = b.height = H;
  const ca = a.getContext('2d'), cb = b.getContext('2d'), r = rng(2026);
  cb.fillStyle = '#000'; cb.fillRect(0, 0, W, H);
  const LED = [[0, 229, 255], [255, 46, 170], [255, 255, 255], [255, 170, 80], [120, 120, 255]];
  const col = (hz, g, bl = 0) => `rgb(${Math.round(hz * 255)},${Math.round(Math.min(1, g) * 255)},${bl})`;
  function tower(x, w, h, hz, detail) {
    const g = 0.5 + r() * 0.4, face = r() < 0.85 ? 0.22 + r() * 0.3 : 0, kind = r();
    const parts = [[x, w, h]];
    if (h > 300 && kind < 0.45) { const k = 0.12 + r() * 0.12; parts.push([x + w * k, w * (1 - 2 * k), h * (1.07 + r() * 0.1)]); if (r() < 0.5) parts.push([x + w * (k + 0.14), w * (1 - 2 * k - 0.28), h * (1.2 + r() * 0.06)]); }
    else if (h > 200 && kind < 0.6) parts.push([x + w * 0.55, w * 0.45, h * (1.05 + r() * 0.12)]);
    const top = Math.max(...parts.map(q => q[2])), tp = parts.find(q => q[2] === top);
    for (const [px, pw, ph] of parts) {
      ca.fillStyle = col(hz, g); ca.fillRect(px, H - ph, pw, ph);
      if (face) { ca.fillStyle = col(hz, g * 1.22, 210); ca.fillRect(px, H - ph, pw * face, ph); }
      cb.fillStyle = '#000'; cb.fillRect(px - 0.5, H - ph - 0.5, pw + 1, ph + 1);
      if (detail) {
        ca.fillStyle = `rgba(${Math.round(hz * 255)},${Math.round(g * 150)},0,0.4)`;
        for (let y = H - ph + 8; y < H; y += 8) ca.fillRect(px, y, pw, 1);
        ca.fillRect(px + pw * face, H - ph, 1.2, ph);
      }
    }
    const [tx, tw, th] = tp, ct = r();
    ca.fillStyle = col(hz, g * 0.92);
    if (ct < 0.16 && th > 260) { ca.beginPath(); ca.moveTo(tx, H - th); ca.lineTo(tx + tw, H - th); ca.lineTo(tx + tw, H - th - tw * 0.2); ca.lineTo(tx, H - th - tw * 0.75); ca.fill(); }
    else if (ct < 0.28 && th > 220) { ca.beginPath(); ca.ellipse(tx + tw / 2, H - th, tw / 2, tw * 0.3, 0, Math.PI, 0); ca.fill(); }
    else if (ct < 0.5) { ca.fillRect(tx + tw * 0.2, H - th - 7, tw * 0.3, 7); ca.fillRect(tx + tw * 0.62, H - th - 4, tw * 0.2, 4); }
    let mast = 0;
    if (th > 420 && r() < 0.6) { mast = th * (0.1 + r() * 0.12); ca.fillRect(tx + tw * 0.5 - 1.5, H - th - mast, 3, mast); ca.fillRect(tx + tw * 0.5 - 4, H - th - mast * 0.35, 8, mast * 0.35); }
    const dim = 1 - hz * 0.75, warm = r(), tint = warm < 0.62 ? [255, 205, 140] : warm < 0.88 ? [225, 235, 255] : LED[Math.floor(r() * 2)];
    const lit = 0.06 + r() * r() * 0.5, px = detail ? 5 : 4, fl = 8;
    for (const [qx, qw, qh] of parts) for (let y = H - qh + 5; y < H - 12; y += fl) {
      const row = r() < 0.05 ? 0.9 : lit * (0.5 + r());
      for (let wx = qx + 2; wx < qx + qw - 3; wx += px) if (r() < row) {
        cb.fillStyle = `rgba(${tint[0]},${tint[1]},${tint[2]},${(0.25 + r() * 0.75) * dim})`;
        cb.fillRect(wx, y, r() < 0.2 ? px * 2 - 2 : px - 2, 4);
      }
    }
    if (th > 280 && r() < 0.42) {
      const c = LED[Math.floor(r() * LED.length)], on = `rgba(${c[0]},${c[1]},${c[2]},${dim})`;
      cb.fillStyle = on; cb.fillRect(tx, H - th, tw, 5 + r() * 9);
      if (r() < 0.55) { cb.fillRect(tx, H - th, 2.5, th * (0.3 + r() * 0.7)); cb.fillRect(tx + tw - 2.5, H - th, 2.5, th * (0.3 + r() * 0.7)); }
    }
    if (mast) { cb.fillStyle = `rgba(255,40,40,${dim})`; cb.fillRect(tx + tw * 0.5 - 2.5, H - th - mast - 2, 5, 5); }
    else if (th > 330) { cb.fillStyle = `rgba(255,40,40,${dim * 0.9})`; cb.fillRect(tx + 2, H - th - 3, 3.5, 3.5); cb.fillRect(tx + tw - 5, H - th - 3, 3.5, 3.5); }
  }
  const bump = (x, at, wide) => Math.exp(-(((x / W - at + 1.5) % 1 - 0.5) ** 2) / (wide * wide));
  const dens = x => Math.min(1, bump(x, 0.3, 0.085) + 0.72 * bump(x, 0.74, 0.06) + 0.3 * bump(x, 0.53, 0.03));
  for (let x = 0; x < W;) { const w = 22 + r() * 46, d = dens(x + 500); tower(x, w - 1, 60 + r() * 90 + d * r() * 260, 0.78, false); x += w; }
  for (let x = 0; x < W;) { const w = 30 + r() * 56, d = dens(x - 200); if (r() < 0.45 + d * 0.5) tower(x, w - 3, 70 + r() * 110 + d * (0.3 + r() * 0.7) * 420, 0.46, true); x += w * (0.8 + r() * 0.6); }
  for (let x = 0; x < W;) {
    const w = 44 + r() * 62, d = dens(x);
    if (r() < 0.16 + d * 0.8) tower(x, w - 4, 80 + r() * 120 + d * d * (0.35 + r() * 0.65) * 720, 0.06 + r() * 0.12, true);
    x += w * (0.75 + r() * (1.6 - d));
  }
  for (let x = 0; x < W; x += 3) { ca.fillStyle = col(0.2, 0.32 + r() * 0.1); const t = 10 + r() * 9 + 5 * Math.sin(x * 0.02); ca.fillRect(x, H - t, 3.5, t); cb.fillStyle = '#000'; cb.fillRect(x, H - t, 3.5, t); }
  for (let x = 4; x < W; x += 13 + r() * 9) { cb.fillStyle = `rgba(255,${180 + Math.floor(r() * 50)},110,${0.5 + r() * 0.5})`; cb.fillRect(x, H - 9 - r() * 5, 3, 3); }
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
  return [tex(a, false), tex(b, true)];
}
const cityU = {col: uniform(new THREE.Color()), face: uniform(0.3), win: uniform(1)};
function cityColour(t, v) {
  const haze = mix(sky.hor, sky.mid, 0.35), deep = saturate(t.r.mul(t.r).mul(1.1).add(pow(float(1).sub(saturate(v)), 4).mul(0.3)));
  return mix(cityU.col.mul(t.g.mul(1.5)).add(sky.sun.mul(t.b).mul(cityU.face)), haze, deep);
}
function palmTexture(seed) {
  const c = document.createElement('canvas'), W = c.width = 512, H = c.height = 1024, g = c.getContext('2d'), r = rng(seed);
  g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = 'round';
  const lean = (r() - 0.5) * 150, top = [W / 2 + lean, 250];
  for (let i = 0; i <= 260; i++) {
    const u = i / 260, x = W / 2 + lean * u * u, y = H - (H - top[1]) * u;
    g.beginPath(); g.arc(x, y, 13 - 6 * u, 0, 7); g.fill();
  }
  g.strokeStyle = '#26b735';
  for (let f = 0; f < 15; f++) {
    const ang = -Math.PI * (0.02 + (f / 14) * 0.96) + (r() - 0.5) * 0.18, len = 170 + r() * 80, droop = 90 + r() * 110;
    let px = top[0], py = top[1];
    for (let i = 1; i <= 26; i++) {
      const u = i / 26, x = top[0] + Math.cos(ang) * len * u, y = top[1] + Math.sin(ang) * len * u * (1 - u * 0.55) + droop * u * u;
      g.lineWidth = 5 * (1 - u) + 1; g.beginPath(); g.moveTo(px, py); g.lineTo(x, y); g.stroke();
      const dx = x - px, dy = y - py, n = Math.hypot(dx, dy) || 1, l = 34 * Math.sin(u * Math.PI) + 6;
      g.lineWidth = 2.2;
      for (const sgn of [-1, 1]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + (-dy / n * sgn * 0.75 + dx / n * 0.65) * l, y + (dx / n * sgn * 0.75 + dy / n * 0.65) * l + l * 0.35); g.stroke(); }
      px = x; py = y;
    }
  }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8;
  return t;
}
const TEX = 'vendor/textures/';
function concrete(name, tile, extra = {}) {
  const L = new THREE.TextureLoader(), get = (kind, srgb) => {
    const t = L.load(TEX + name + '_' + kind + '.jpg', () => { poke(); S.relight = true; });
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return {map: get('diff_' + tile, true), normalMap: get('nor_gl_' + tile), roughnessMap: get('rough_' + tile), ...extra};
}
function cbox(w, h, d, mat, x, y, z, parent, shadow = true, tile = 2.7) {
  const m = box(w, h, d, mat, x, y, z, parent, shadow), g = m.geometry, uvA = g.getAttribute('uv'), nA = g.getAttribute('normal'), pA = g.getAttribute('position');
  for (let i = 0; i < uvA.count; i++) {
    const nx = Math.abs(nA.getX(i)), ny = Math.abs(nA.getY(i));
    const u = nx > 0.5 ? pA.getZ(i) : pA.getX(i), v = ny > 0.5 ? pA.getZ(i) : pA.getY(i);
    uvA.setXY(i, (u + x * (nx > 0.5 ? 0 : 1) + (nx > 0.5 ? z : 0)) / tile, (v + (ny > 0.5 ? z : y)) / tile);
  }
  return m;
}
function buildGarage() {
  const G = stage.garage = new THREE.Group(), X = 8, Z = 7, H = 4.4, SEA = -5;
  const skyMat = new THREE.MeshBasicNodeMaterial({side: THREE.BackSide, fog: false, depthWrite: false});
  skyMat.colorNode = skyColour(normalize(positionLocal));
  stage.dome = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 24), skyMat);
  G.add(stage.dome);
  const [towers, windows] = cityTextures();
  const seaMat = new THREE.MeshBasicNodeMaterial({fog: false});
  const v = normalize(positionWorld.sub(cameraPosition)), far = saturate(positionWorld.xz.length().div(260));
  const rip = vec3(mx_noise_float(vec3(positionWorld.x.mul(0.22), positionWorld.z.mul(0.9), 1.7)), 0, mx_noise_float(vec3(positionWorld.x.mul(0.3), positionWorld.z.mul(1.3), 9.2))).mul(float(0.07).sub(far.mul(0.05)));
  const rd = normalize(vec3(v.x, v.y.negate().max(0.004), v.z).add(rip)), flat = rd.xz.length().max(0.001), dn = rd.xz.div(flat);
  const hit = float(CITY.r).sub(dot(positionWorld.xz, dn)).div(flat), hv = rd.y.mul(hit).div(CITY.h);
  const huv = vec2(atan(dn.x, dn.y).div(Math.PI * 2).mul(CITY.rep), hv), ht = texture(towers, huv), inside = step(hv, 0.999);
  const mirrored = mix(skyColour(rd), cityColour(ht, hv), ht.a.mul(inside)).add(texture(windows, huv).rgb.mul(cityU.win).mul(inside).mul(1.3));
  seaMat.colorNode = mirrored.mul(0.62).add(sky.low.mul(0.25));
  stage.sea = new THREE.Mesh(new THREE.CircleGeometry(298, 64), seaMat);
  stage.sea.rotation.x = -Math.PI / 2; stage.sea.position.y = SEA;
  G.add(stage.sea);
  const ring = () => new THREE.CylinderGeometry(CITY.r, CITY.r, CITY.h, 128, 1, true), cuv = uv().mul(vec2(CITY.rep, 1));
  const cm = new THREE.MeshBasicNodeMaterial({transparent: true, side: THREE.BackSide, fog: false, depthWrite: false});
  const ct = texture(towers, cuv);
  cm.colorNode = cityColour(ct, uv().y); cm.opacityNode = ct.a;
  const wm = new THREE.MeshBasicNodeMaterial({transparent: true, blending: THREE.AdditiveBlending, side: THREE.BackSide, fog: false, depthWrite: false});
  wm.colorNode = texture(windows, cuv).rgb.mul(cityU.win);
  stage.city = new THREE.Mesh(ring(), cm);
  stage.cityWin = new THREE.Mesh(ring(), wm);
  stage.city.position.y = stage.cityWin.position.y = SEA + CITY.h / 2;
  stage.city.renderOrder = 1; stage.cityWin.renderOrder = 2;
  G.add(stage.city, stage.cityWin);
  stage.palmMat = [3, 8, 21].map(seed => new THREE.MeshBasicMaterial({map: palmTexture(seed), alphaTest: 0.4, transparent: false, side: THREE.DoubleSide, fog: false}));
  [[16.5, -5.6, 11.5, 0], [19, 0.6, 13.5, 1], [16, 6.2, 10.5, 2], [22, -10.5, 14, 1], [21, 11, 13, 0]].forEach(([x, z, h, k]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(h / 2, h), stage.palmMat[k]);
    m.position.set(x, -4 + h / 2, z); m.rotation.y = -Math.PI / 2; m.renderOrder = 3;
    G.add(m);
  });
  const wall = new THREE.MeshStandardNodeMaterial(concrete('concrete_wall_008', '1k', {color: 0x8a8782, roughness: 1})), dark = new THREE.MeshStandardMaterial({color: 0x101113, roughness: 0.5});
  const metal = new THREE.MeshStandardMaterial({color: 0x0b0b0d, roughness: 0.35, metalness: 0.8}), stone = new THREE.MeshStandardNodeMaterial({color: 0x57524c, roughness: 0.85});
  const baked = stage.baked = [];
  const F = concrete('concrete_floor_worn_001', '2k'), fuv = uv().mul(vec2(X * 2 / 3.2, Z * 2 / 3.2));
  const wet = smoothstep(0.02, 0.38, mx_noise_float(vec3(positionWorld.x.mul(0.33), positionWorld.z.mul(0.33), 3.1)).add(mx_noise_float(vec3(positionWorld.x.mul(1.4), positionWorld.z.mul(1.4), 7.7)).mul(0.25)));
  const fm = stage.gFloorMat = new THREE.MeshStandardNodeMaterial({metalness: 0});
  const rough = texture(F.roughnessMap, fuv).g, nrm = texture(F.normalMap, fuv).xy.sub(0.5);
  stage.floorDry = uniform(0);
  fm.colorNode = texture(F.map, fuv).rgb.mul(mix(float(0.2), float(0.11), wet)).mul(mix(float(1), float(Number(QS.get('dry')) || 2.6), stage.floorDry));
  fm.roughnessNode = mix(rough.mul(0.75).add(0.2), float(0.12), wet);
  fm.normalNode = normalize(normalView.add(vec3(nrm.x, nrm.y, 0).mul(mix(float(0.5), float(0.06), wet))));
  stage.wetMirror = stage.mirror;
  const graze = pow(float(1).sub(saturate(dot(normalView, positionViewDirection))), 3);
  const shown = stage.wetMirror.rgb.min(vec3(1.8)).mul(mix(float(0.3), float(1), graze)).mul(mix(float(0.42), float(0.8), wet).mul(float(1.15).sub(rough.mul(0.5)))).mul(mix(float(1), float(Number(QS.get('shine')) || 0.22), stage.floorDry));
  envRT ||= pmrem.fromScene(new THREE.Scene(), 0, 0.1, 10, {size: 256});
  stage.sheen = uniform(0);
  const fres = pow(float(1).sub(saturate(dot(normalView, positionViewDirection))), 5).mul(0.96).add(0.04);
  stage.sheenEnv = pmremTexture(envRT.texture, reflectVector, fm.roughnessNode);
  fm.emissiveNode = shown.add(stage.sheenEnv.mul(fres).mul(pow(float(1).sub(fm.roughnessNode), 2)).mul(stage.sheen));
  stage.gFloor = new THREE.Mesh(new THREE.PlaneGeometry(X * 2, Z * 2), fm);
  stage.gFloor.rotation.x = -Math.PI / 2; stage.gFloor.receiveShadow = true;
  G.add(stage.gFloor);
  fm.userData.bakeMap = F.map; fm.userData.bakeTint = 0.33;
  stage.gPlain = new THREE.MeshStandardNodeMaterial({color: 0x24262a, roughness: 0.5, metalness: 0});
  baked.push(stage.gFloor);
  baked.push(box(7, 0.3, Z * 2 + 6, stone, X + 3.5, -0.151, 0, G));
  box(0.05, 1.0, Z * 2 + 6, new THREE.MeshStandardMaterial({color: 0x9fb4c0, roughness: 0.1, transparent: true, opacity: 0.14, depthWrite: false}), X + 6.9, 0.5, 0, G);
  baked.push(stage.ceiling = cbox(X * 2 + 0.6, 0.3, Z * 2 + 0.6, wall, 0, H + 0.15, 0, G));
  for (const z of [-4.67, -2.33, 0, 2.33, 4.67]) baked.push(cbox(X * 2, 0.32, 0.4, wall, 0, H - 0.16, z, G, false));
  baked.push(cbox(0.3, H, Z * 2 + 0.6, wall, -X - 0.15, H / 2, 0, G));
  baked.push(cbox(X * 2, H, 0.3, wall, 0, H / 2, -Z - 0.15, G));
  box(X * 2, H, 0.3, dark, 0, H / 2, Z + 0.15, G, true);
  for (const z of [-Z + 0.3, -2.33, 2.33, Z - 0.3]) baked.push(cbox(0.6, H, 0.6, wall, X - 0.05, H / 2, z, G));
  baked.push(cbox(0.6, 0.5, Z * 2, wall, X - 0.05, H - 0.25, 0, G));
  stage.roomMats = [wall, stone, fm, stage.gPlain];
  bakeLayout();
  stage.strips = []; stage.stripMat = lamp(0xffffff, 6); stage.coveMat = lamp(0xff8a3c, 3); stage.lineMat = lamp(0xff3048, 5);
  for (const [x, w, len] of [[-3.1, 0.14, 9], [0, 0.34, 10.5], [3.1, 0.14, 9]]) {
    box(len, 0.05, w, stage.stripMat, 0, H - 0.36, x, G);
    box(len + 0.1, 0.09, w + 0.1, metal, 0, H - 0.3, x, G);
    const l = new THREE.RectAreaLight(0xffffff, 5, len, w * 2.2);
    l.position.set(0, H - 0.4, x); l.rotation.x = -Math.PI / 2;
    G.add(l); stage.strips.push(l);
  }
  for (let i = 0; i < 8; i++) box(0.05, 3.3, 0.05, stage.coveMat, -6.3 + i * 1.8, 2.05, Z - 0.03, G);
  box(X * 2 - 0.4, 0.04, 0.04, stage.coveMat, 0, 0.05, Z - 0.03, G);
  box(0.03, 0.035, Z * 2 - 0.2, stage.lineMat, -X + 0.02, 2.35, 0, G);
  box(X * 2 - 0.2, 0.035, 0.03, stage.lineMat, 0, 2.35, -Z + 0.02, G);
  const sign = new THREE.Group(), cy = lamp(0x00e5ff, 7), pk = lamp(0xff2eaa, 7);
  const tube = (mat, x, y, a) => { const t = box(0.07, 1.25, 0.07, mat, x, y, 0, sign); t.rotation.z = a; return t; };
  tube(cy, -0.62, 0.12, 0.36); tube(cy, -0.2, 0.12, -0.36);
  tube(pk, 0.2, -0.12, -0.36); tube(pk, 0.62, -0.12, 0.36);
  sign.position.set(3.6, 2.5, Z - 0.1);
  stage.sign = sign;
  G.add(sign);
  scene.add(G);
}
function buildWardrobe() {
  const W = stage.wardrobe = new THREE.Group(), Z0 = 2.5;
  const wood = new THREE.MeshStandardMaterial({color: 0x3a2617, roughness: 0.62}), slat = new THREE.MeshStandardMaterial({color: 0x54371f, roughness: 0.55});
  const steel = new THREE.MeshStandardMaterial({color: 0x15161a, roughness: 0.3, metalness: 0.9}), brass = new THREE.MeshStandardMaterial({color: 0xb08a4a, roughness: 0.28, metalness: 1});
  const leather = new THREE.MeshStandardMaterial({color: 0x6b3a22, roughness: 0.5});
  stage.warmMat = lamp(0xffb46a, 2.6);
  box(6.4, 3.1, 0.14, wood, 0, 1.55, Z0 + 0.07, W, true);
  for (let i = 0; i < 40; i++) box(0.07, 3.0, 0.05, slat, -3.1 + i * 0.159, 1.55, Z0 - 0.02, W);
  for (const x of [-3.26, 3.26]) box(0.05, 3.0, 0.05, stage.warmMat, x, 1.55, Z0 - 0.02, W);
  box(6.5, 0.05, 0.3, wood, 0, 3.12, Z0 - 0.05, W, true);
  box(6.2, 0.02, 0.05, stage.warmMat, 0, 3.085, Z0 - 0.12, W);
  stage.warm = new THREE.RectAreaLight(0xffb070, 3, 6, 0.3);
  stage.warm.position.set(0, 3.05, Z0 - 0.2); stage.warm.rotation.x = -Math.PI / 2;
  W.add(stage.warm);
  const rail = new THREE.Group(), R = rng(77), bar = (r, len, mat) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 16), mat);
  const top = bar(0.016, 2.3, brass); top.rotation.z = Math.PI / 2; top.position.y = 1.72; top.castShadow = true; rail.add(top);
  for (const x of [-1.1, 1.1]) {
    const up = bar(0.016, 1.72, steel); up.position.set(x, 0.86, 0); up.castShadow = true; rail.add(up);
    box(0.05, 0.03, 0.55, steel, x, 0.015, 0, rail, true);
  }
  const cut = (w, h, kind) => {
    const sh = new THREE.Shape(), a = w / 2;
    if (kind === 'dress') { sh.moveTo(-0.05, 0); sh.lineTo(-a * 0.55, -0.02); sh.lineTo(-a * 0.5, -h * 0.3); sh.lineTo(-a, -h); sh.lineTo(a, -h); sh.lineTo(a * 0.5, -h * 0.3); sh.lineTo(a * 0.55, -0.02); sh.lineTo(0.05, 0); }
    else if (kind === 'pants') { sh.moveTo(-a * 0.7, 0); sh.lineTo(-a * 0.75, -h); sh.lineTo(-0.02, -h); sh.lineTo(0, -h * 0.3); sh.lineTo(0.02, -h); sh.lineTo(a * 0.75, -h); sh.lineTo(a * 0.7, 0); }
    else { sh.moveTo(-0.05, 0); sh.lineTo(-a * 0.7, -0.05); sh.lineTo(-a, -h * 0.42); sh.lineTo(-a * 0.78, -h * 0.46); sh.lineTo(-a * 0.62, -h * 0.2); sh.lineTo(-a * 0.6, -h); sh.lineTo(a * 0.6, -h); sh.lineTo(a * 0.62, -h * 0.2); sh.lineTo(a * 0.78, -h * 0.46); sh.lineTo(a, -h * 0.42); sh.lineTo(a * 0.7, -0.05); sh.lineTo(0.05, 0); }
    sh.closePath();
    return new THREE.ExtrudeGeometry(sh, {depth: 0.035, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2});
  };
  const cloth = [[0xff2e88, 'shirt'], [0xf3efe6, 'shirt'], [0x14a7b8, 'jacket'], [0x101014, 'jacket'], [0xff8a3c, 'dress'], [0x2a5f4a, 'shirt'], [0xe9d8a6, 'pants'],
    [0x6a2d8f, 'dress'], [0x1d2a52, 'pants'], [0xf2f2f2, 'jacket'], [0xc8203a, 'shirt'], [0x0e0e10, 'dress'], [0x3aa0ff, 'shirt']];
  cloth.forEach(([hex, kind], i) => {
    const h = kind === 'dress' ? 1.05 : kind === 'pants' ? 0.95 : kind === 'jacket' ? 0.78 : 0.66;
    const g = new THREE.Mesh(cut(kind === 'jacket' ? 0.56 : 0.48, h, kind), new THREE.MeshStandardMaterial({color: hex, roughness: kind === 'jacket' ? 0.55 : 0.85}));
    g.castShadow = g.receiveShadow = true;
    g.position.set(-0.96 + i * 0.16, 1.66, 0); g.rotation.y = Math.PI / 2 - 0.5 + (R() - 0.5) * 0.3; g.rotation.z = (R() - 0.5) * 0.04;
    const hook = bar(0.004, 0.07, steel); hook.position.set(g.position.x, 1.695, 0);
    rail.add(g, hook);
  });
  rail.position.set(1.7, 0, Z0 - 0.75);
  W.add(rail);
  const bench = new THREE.Group();
  box(1.5, 0.09, 0.44, leather, 0, 0.46, 0, bench, true);
  for (const x of [-0.66, 0.66]) { box(0.03, 0.42, 0.4, steel, x, 0.21, 0, bench, true); }
  [[0xf3efe6, 0], [0xff2e88, 1], [0x14a7b8, 2]].forEach(([hex, i]) => box(0.34 - i * 0.02, 0.045, 0.28, new THREE.MeshStandardMaterial({color: hex, roughness: 0.9}), -0.4, 0.53 + i * 0.047, 0.02, bench, true));
  box(0.34, 0.13, 0.22, new THREE.MeshStandardMaterial({color: 0xe8e2d4, roughness: 0.7}), 0.42, 0.065, 0.02, bench, true).rotation.y = 0.2;
  box(0.34, 0.13, 0.22, new THREE.MeshStandardMaterial({color: 0x1a1a1d, roughness: 0.6}), 0.4, 0.195, 0.03, bench, true).rotation.y = -0.1;
  bench.position.set(-1.7, 0, Z0 - 0.7);
  W.add(bench);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.25, 64), new THREE.MeshStandardMaterial({color: 0x5a1a2a, roughness: 1}));
  rug.rotation.x = -Math.PI / 2; rug.position.y = 0.006; rug.receiveShadow = true;
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.08, 1.12, 64), new THREE.MeshStandardMaterial({color: 0xd9b36a, roughness: 0.9}));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.008;
  W.add(rug, ring);
  box(0.5, 2.0, 0.04, stage.warmMat, -2.95, 1.15, Z0 - 0.5, W).rotation.y = 0.6;
  box(0.56, 2.06, 0.03, steel, -2.96, 1.15, Z0 - 0.48, W, true).rotation.y = 0.6;
  stage.warmSide = new THREE.RectAreaLight(0xffb070, 5, 0.5, 2.0);
  stage.warmSide.position.set(-2.93, 1.15, Z0 - 0.53); stage.warmSide.lookAt(0, 1.1, 0);
  W.add(stage.warmSide);
  W.visible = false;
  stage.garage.add(W);
}
const BAKE = {density: 20, pad: 2, size: 0, hash: '', charts: [], on: QS.get('bake') === '1', meta: null, tex: {}, live: false};
function bakeLayout() {
  const D = BAKE.density, P = BAKE.pad, charts = BAKE.charts = [];
  for (const m of stage.baked) {
    const g = m.geometry.parameters, isBox = m.geometry.type === 'BoxGeometry', dims = [g.width, g.height, isBox ? g.depth : 0];
    (isBox ? [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]] : [[2, 1]]).forEach(([a, s], f) => {
      const b = (a + 1) % 3, c = (a + 2) % 3;
      charts.push({m, f, a, s, b, c, w: dims[b], h: dims[c], d: dims[a], nx: Math.max(2, Math.ceil(dims[b] * D) + 1), ny: Math.max(2, Math.ceil(dims[c] * D) + 1)});
    });
  }
  const order = charts.map((c, i) => i).sort((i, j) => charts[j].ny - charts[i].ny || charts[j].nx - charts[i].nx || i - j);
  let size = 512;
  for (;; size *= 2) {
    let x = P, y = P, row = 0, fits = true;
    for (const i of order) {
      const c = charts[i];
      if (x + c.nx + P > size) { x = P; y += row + 2 * P; row = 0; }
      if (y + c.ny + P > size || c.nx + 2 * P > size) { fits = false; break; }
      c.x = x; c.y = y; x += c.nx + 2 * P; row = Math.max(row, c.ny);
    }
    if (fits || size >= 4096) break;
  }
  BAKE.size = size;
  for (const m of stage.baked) {
    const pos = m.geometry.getAttribute('position'), uv1 = new Float32Array(pos.count * 2), mine = charts.filter(c => c.m === m);
    for (let i = 0; i < pos.count; i++) {
      const c = mine[Math.floor(i / 4)], p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      uv1[i * 2] = (c.x + 0.5 + (p[c.b] / c.w + 0.5) * (c.nx - 1)) / size;
      uv1[i * 2 + 1] = (c.y + 0.5 + (p[c.c] / c.h + 0.5) * (c.ny - 1)) / size;
    }
    m.geometry.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  }
  let h = 2166136261;
  for (const c of charts) for (const v of [c.x, c.y, c.nx, c.ny, Math.round(c.w * 1000), Math.round(c.h * 1000)]) h = Math.imul(h ^ v, 16777619) >>> 0;
  BAKE.hash = size + '-' + D + '-' + h.toString(16);
}
async function bakeUse(tod) {
  let t = null, scale = 1;
  if (BAKE.on && tod) {
    BAKE.meta ||= await fetch('studio-bake/garage.json').then(r => (r.ok ? r.json() : {})).catch(() => ({}));
    const M = BAKE.meta, T = M.tods?.[tod];
    if (M.hash === BAKE.hash && T) {
      if (BAKE.tex[tod] === undefined) BAKE.tex[tod] = await new THREE.TextureLoader().loadAsync('studio-bake/' + T.file).then(x => {
        x.flipY = false; x.channel = 1; x.colorSpace = THREE.SRGBColorSpace; x.generateMipmaps = false; x.minFilter = x.magFilter = THREE.LinearFilter;
        return x;
      }).catch(e => { console.warn('Vice Studio: no baked light for', tod, e); return null; });
      t = BAKE.tex[tod]; scale = T.scale;
    } else if (M.hash && M.hash !== BAKE.hash) console.warn('Vice Studio: the baked light was made for another room layout (' + M.hash + ', now ' + BAKE.hash + ').');
  }
  stage.roomLights ||= lights([stage.key]);
  stage.noEnv ||= vec3(0);
  for (const m of stage.roomMats) {
    m.lightMap = t; m.lightMapIntensity = scale;
    m.lightsNode = t ? stage.roomLights : null; m.envNode = t ? stage.noEnv : null;
    if (!!t !== BAKE.live) m.needsUpdate = true;
  }
  BAKE.live = !!t;
  stage.sheen.value = t ? LEVELS[S.level].env : 0;
  roomLamps();
}
function roomLamps() {
  if (!BAKE.live) return;
  const list = [stage.key], area = LEVELS[S.level]?.area;
  if (stage.sweep.visible) stage.sweep.traverse(o => { if (o.isLight) list.push(o); });
  stage.beams.traverse(o => { if (o.isLight) list.push(o); });
  if (stage.wardrobe.visible && area) list.push(stage.warm, stage.warmSide);
  const key = list.map(l => l.id).join();
  if (key === stage.roomKey) return;
  stage.roomKey = key;
  stage.roomLights.setLights(list);
  for (const m of stage.roomMats) m.needsUpdate = true;
}
function setTod(k) {
  const T = TOD[k];
  sky.zen.value.set(T.zen); sky.mid.value.set(T.mid); sky.hor.value.set(T.hor); sky.low.value.set(T.low); sky.sun.value.set(T.sun);
  sky.dir.value.set(...T.dir).normalize(); sky.glow.value = T.glow;
  cityU.col.value.set(T.city); cityU.face.value = T.face; cityU.win.value = T.win;
  for (const m of stage.palmMat) m.color.set(T.palm);
  stage.lineMat.emissive.set(T.line); stage.lineMat.emissiveIntensity = T.lineI;
  stage.cityWin.visible = T.win > 0;
  stage.stripMat.emissive.set(T.strip); stage.stripMat.emissiveIntensity = T.stripI * 1.2;
  for (const l of stage.strips) { l.color.set(T.strip); l.intensity = T.stripI; }
  stage.coveMat.emissive.set(T.cove); stage.coveMat.emissiveIntensity = T.coveI;
  stage.floorDry.value = k === 'day' ? 1 : 0; stage.sign.visible = k !== 'day';
  const warm = k === 'day' ? 0.8 : 1;
  stage.warmMat.emissiveIntensity = 2.6 * warm; stage.warm.intensity = 3 * warm; stage.warmSide.intensity = 5 * warm;
  stage.fill.color.set(T.sky); stage.fill.groundColor.set(T.gnd); stage.fill.intensity = T.fill;
  stage.ceiling.castShadow = T.top === 0;
  stage.key.color.set(T.sunC);
  stage.keyBase = T.top ? T.top : T.sunI; topLight();
  if (T.top) stage.key.position.set(0.8, 12, 1.2); else stage.key.position.set(...T.dir).normalize().multiplyScalar(40);
  S.vxRoom = (S.vxRoom || 0) + 1;
}

async function loadHdr(k) {
  if (!hdr[k]) {
    const t = await new HDRLoader().loadAsync(HDR[k]);
    t.mapping = THREE.EquirectangularReflectionMapping;
    hdr[k] = t;
  }
  return hdr[k];
}

function fogOf(hex) {
  if (QS.get('fog') === 'old') { scene.fog = hex == null ? null : new THREE.Fog(hex, 14, 42); return; }
  stage.fog ||= new THREE.Fog(0, 14, 42);
  if (hex == null) { stage.fog.near = 1e7; stage.fog.far = 2e7; } else { stage.fog.color.set(hex); stage.fog.near = 14; stage.fog.far = 42; }
  scene.fog = stage.fog;
}
const noFog = () => fogOf(null);
let bayFiles;
function loadBay() {
  if (!bayFiles) {
    const loader = new THREE.TextureLoader();
    const paths = ['bahia/horizon.webp','bahia/grove.webp','bahia/living.webp',
      TEX+'concrete_floor_worn_001_diff_2k.jpg',TEX+'concrete_floor_worn_001_nor_gl_2k.jpg',
      TEX+'concrete_floor_worn_001_rough_2k.jpg',TEX+'concrete_wall_008_diff_1k.jpg',
      TEX+'concrete_wall_008_nor_gl_1k.jpg',TEX+'concrete_wall_008_rough_1k.jpg'];
    bayFiles = Promise.all(paths.map(async (path,i)=>{
      const t=await loader.loadAsync(path);
      if (i<3 || i%3===0) t.colorSpace=THREE.SRGBColorSpace;
      if (i>=3) t.wrapS=t.wrapT=THREE.RepeatWrapping;
      t.anisotropy=i<3?4:8;
      return t;
    })).catch(e=>{ console.warn('Bahia textures unavailable',e); bayFiles=null; return null; });
  }
  return bayFiles;
}
class DeckMaterial extends THREE.MeshStandardNodeMaterial {
  setupEnvironment() { return null; }
}
const deckAmbient=uniform(new THREE.Color(0.62,0.5,0.6));
function bahia(files) {
  const [bay,palms,room,stone,normal,rough,wall,relief,grain]=files;
  const G=stage.cove=new THREE.Group(), rad=.75, warm=0xffd1a0;
  G.rotation.y=rad;
  scene.add(G);
  const color=(c,k=1)=>new THREE.Color(c).multiplyScalar(k);
  const simple=(c,k=1,extra={})=>new THREE.MeshBasicMaterial({color:color(c,k),fog:false,...extra});
  const placeMesh=(geometry,m,x,y,z,a=0,parent=G)=>{
    const o=new THREE.Mesh(geometry,m);o.position.set(x,y,z);o.rotation.y=a;parent.add(o);return o;
  };
  const plane=(w,h,m,...args)=>placeMesh(new THREE.PlaneGeometry(w,h),m,...args);
  const block=(x,y,z,w,h,d,m,parent=G)=>box(w,h,d,m,x,y,z,parent);
  const terrace=(w,h,x,y,z,m)=>{
    const a=plane(w,h,m,x,y,z);
    a.rotation.x=-Math.PI/2; a.receiveShadow=true;
    return a;
  };
  const span=Math.PI/2, radius=209, height=radius*span/3;
  const skyGeo=new THREE.CylinderGeometry(radius,radius,height*3,256,6,true,-Math.PI);
  const coord=skyGeo.attributes.uv;
  for(let i=0;i<coord.count;i++){
    coord.setY(i,(coord.getY(i)-.5)*3+.5);
    const u=2.5-4*coord.getX(i);
    coord.setX(i,1-Math.abs(((u%2+2)%2)-1));
  }
  const distant=new THREE.MeshBasicNodeMaterial({map:bay,side:THREE.BackSide,fog:false});
  liveNode(distant,'colorNode',texture(bay).bias(1.65).rgb.mul(1.28).add(vec3(.017,.013,.024)));
  const sky=placeMesh(skyGeo,distant,0,height*.08-5.7,0,.008);
  sky.renderOrder=12;
  const matte=stage.bayMatte=new THREE.MeshStandardMaterial({color:0x37373a,roughness:.47});
  const fm=stage.bayPolish=new DeckMaterial({color:0x363637,roughness:.36});
  const uvStone=uv().mul(vec2(4.4,3.6)), grainV=texture(rough,uvStone).r;
  const n=texture(normal,uvStone).xy.sub(.5);
  const seams=abs(fract(uvStone.mul(vec2(2.4,3.2)).add(vec2(.24,.65))).sub(.5));
  const joint=smoothstep(.495,.499,max(seams.x,seams.y));
  const albedo=texture(stone,uvStone).rgb.mul(.22).mul(float(1).sub(joint.mul(.77)));
  fm.colorNode=albedo;
  fm.roughnessNode=grainV.mul(.35).add(.26);
  fm.normalNode=normalize(normalView.add(vec3(n.x,n.y,0).mul(.75)));
  const mirror=reflector({resolutionScale:Math.min(.46,LEVELS[S.level].mirror),bounces:false,generateMipmaps:true});
  mirror.target.rotateX(-Math.PI/2);G.add(mirror.target);
  stage.bayMirror=mirror; glides(mirror);
  const F=stage.foot, past=abs(positionWorld.xz).sub(F.half);
  const outside=length(max(past,vec2(0)));
  const spread=smoothstep(0,1.6,outside).mul(.82).add(.18);
  const softness=spread.mul(grainV.mul(1.5).add(1.75)).add(.55);
  const lod=max(float(0),softness.add(screenSize.y.div(1440).log2()));
  const slope=n.mul(vec2(.009,.032)).mul(spread);
  const at=mirror.uvNode.add(slope);
  const blurRadius=softness.mul(spread).mul(2.4).div(screenSize);
  const tap=(x,y)=>mirror.sample(at.add(blurRadius.mul(vec2(x,y)))).level(max(float(0),lod.sub(1.15))).rgb;
  const reflection=tap(0,0).mul(.32).add(
    tap(-.8,-.35).add(tap(.8,.35)).add(tap(.35,-.8)).add(tap(-.35,.8)).mul(.17));
  const facing=saturate(dot(normalView,positionViewDirection));
  const fresnel=float(.045).add(pow(float(1).sub(facing),5).mul(.955)).mul(float(1).sub(grainV.mul(.4)));
  const ambient=deckAmbient;
  fm.emissiveNode=reflection.min(vec3(2.3)).mul(fresnel).mul(float(1).sub(joint.mul(.85))).add(albedo.mul(ambient));
  stage.bayDeck=terrace(22,18,0,0,-4.64,fm);
  const travertine=new THREE.MeshStandardMaterial({map:wall,normalMap:relief,roughnessMap:grain,
    color:0xb19378,normalScale:new THREE.Vector2(.33,.33),roughness:.97});
  const concreteBay=(x,y,z,w,h,d,mat=travertine,parent=G)=>cbox(w,h,d,mat,x,y,z,parent,false,3.3);
  const bronze=new THREE.MeshStandardMaterial({color:0x77563e,metalness:.74,roughness:.32});
  const noir=new THREE.MeshStandardMaterial({color:0x121418,metalness:.36,roughness:.54});
  const trim=simple(warm,2.15);
  const dark=simple(0x080b12);
  concreteBay(0,-.09,4.42,22,.18,.145);
  block(0,-.03,4.321,21.96,.061,.02,bronze);
  const pool=new THREE.MeshBasicNodeMaterial({color:0x145163});
  const eye=normalize(positionWorld.sub(cameraPosition));
  const scale0=positionWorld.xz.mul(vec2(.12,.32));
  const waves=texture(normal,scale0).rg.add(texture(normal,positionWorld.zx.mul(.54)).rg.mul(.4)).sub(.7);
  const u=float(.5).sub(atan(eye.x,eye.z).sub(rad+.008).div(span)).add(waves.x.mul(.055));
  const elev=abs(eye.y).mul(1.23).add(.415).add(waves.y.mul(.54));
  const imageOfBay=texture(bay,vec2(u.clamp(.005,.995),elev.clamp(.01,.98))).rgb;
  const dEdge=abs(positionWorld.z.mul(Math.cos(rad)).add(positionWorld.x.mul(Math.sin(rad))).sub(4.49));
  const aqua=vec3(.004,.24,.252).mul(exp(dEdge.mul(-.79)));
  liveNode(pool,'colorNode',imageOfBay.mul(.85).add(vec3(.002,.025,.035)).add(aqua));
  const water=terrace(22,6.4,0,-.085,7.65,pool);
  water.receiveShadow=false;
  block(0,-.103,10.85,21.98,.069,.068,noir);
  const plant=simple(0xffffff,.97,{map:palms,alphaTest:.40,side:THREE.DoubleSide});
  function grove(x,z,w,h,base,angle,flip=false){
    const o=plane(w,h,plant,x,base+h/2,z,angle);
    if(flip)o.scale.x=-1;
    o.renderOrder=3;
  }
  grove(10.9,12.8,14.9,9.94,-3.75,Math.PI-.37);
  grove(-13.4,12,15.3,10.2,-2.88,Math.PI+.26,true);
  grove(13.9,1.2,16.5,11,-3.4,-1.65,true);
  grove(-13.7,-2.9,18,12,-4.85,1.42);
  grove(13,-12,15,10,-2.53,-.92);
  grove(-12.5,-12,13.8,9.2,-2,.89,true);
  for(const side of [-1,1]){
    concreteBay(side*9.65,.22,.9,2.7,.46,19);
    block(side*9.65,.455,.9,2.5,.04,18.8,dark);
    block(side*8.37,.506,.9,.142,.16,18.99,bronze);
    block(side*8.28,.086,.9,.017,.012,18.8,trim);
    grove(side*9.36,.56,16.6,10,.17,side*1.57,side<0);
  }
  for(const side of [-1,1]){
    const bed=new THREE.Group();
    G.add(bed); bed.position.set(side*10.24,-.04,side>0?8.62:9.86); bed.rotation.y=side*.17;
    concreteBay(0,.155,0,7.95,.35,1.68,travertine,bed);
    block(0,.34,-.85,7.95,.045,.075,bronze,bed);
    block(0,.29,-.848,7.87,.023,.02,trim,bed);
    const fronds=plane(8.39,side>0?5.15:6.14,plant,.05,side>0?2.73:3.19,-.19,Math.PI,bed);
    if(side>0) fronds.scale.x=-1;
  }
  const lounge=simple(0xffffff,1.58,{map:room});
  const glass=new THREE.MeshStandardMaterial({color:0x506074,roughness:.12,metalness:.32,transparent:true,opacity:.16,depthWrite:false,side:THREE.DoubleSide});
  function pavilion(x,z,angle,w){
    const P=new THREE.Group();P.position.set(x,0,z);P.rotation.y=angle;G.add(P);
    const h=4.25;
    plane(w+.35,h+.35,lounge,0,h*.5,-2.02,0,P);
    concreteBay(0,-.11,-.77,w+3.22,.21,5,travertine,P);
    concreteBay(0,h+.16,-.34,w+3.25,.36,6,travertine,P);
    block(0,h-.06,.23,w+2.68,.12,4.67,noir,P);
    block(0,h-.127,2.44,w+2.31,.017,.032,trim,P);
    for(const side of [-1,1]){
      concreteBay(side*(w/2+.72),h*.5,-.62,1.45,h,3.4,travertine,P);
      block(side*(w/2+.03),h*.5,.69,.035,h,.21,bronze,P);
      block(side*(w/2+.08),h*.5,.837,.027,h-.21,.019,trim,P);
    }
    for(let j=0;j<=6;j++)block(w*(j/6-.5),h*.5,.04,.052,h,.16,noir,P);
    plane(w,h,glass,0,h*.5,0,0,P);
    block(0,.054,.115,w,.105,.115,bronze,P);
    block(0,3.895,.12,w,.054,.13,noir,P);
  }
  pavilion(.2,-10.88,0,14.5);
  pavilion(-12.1,2.22,Math.PI/2,12.4);
  concreteBay(11,2.14,-5.81,1.53,4.29,8.14);
  concreteBay(10.13,4.295,-5.81,4.58,.19,8.42);
  block(7.9,4.19,-5.81,.048,.03,8.27,trim);
  stage.coveCards=[];
  for(const [x,y,z,w,h,c,k] of [[-3.7,4.5,-2.3,8,.98,0xffead4,4.25],[.1,8,.3,5.3,3.2,0xcadfff,1.33],[5.4,3.3,1.5,8,.66,0xffb087,4.2],[1,4,-4.6,6,.28,0xdeeafa,3.4],[-6.8,2.28,2.5,10,.73,0xcbe0f9,3.9],[0,2.4,-8,10,.46,0xffedc7,2.7]]){
    const card=new THREE.Mesh(new THREE.PlaneGeometry(w,h),lamp(c,k));
    card.position.set(x,y,z);card.lookAt(0,.8,0);card.visible=false;
    stage.coveCards.push(card);scene.add(card);
  }
}

function emeraldHall() {
  const hall = new THREE.Group();
  const canopy = new THREE.Group();
  hall.add(canopy);
  const panels = [];
  stage.emeraldCards = [];
  const geo = new THREE.CylinderGeometry(12,12,10,1536,56,true);
  const xyz = geo.getAttribute('position'), colors = [];
  for(let i=0;i<xyz.count;i++){
    const a = Math.atan2(xyz.getX(i),xyz.getZ(i)), h = xyz.getY(i)+5;
    const rib = Math.pow((1+Math.cos(384*a))*.5,2);
    const wash = Math.exp(-.49*h) * (.22+.78*Math.pow(.5+.5*Math.cos(5*a-2.4),2));
    const l = (.18+.55*rib)*wash;
    colors.push(.002+.009*l, .006+.28*l, .009+.19*l);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  const wall = new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide,fog:false}));
  wall.position.y=5; hall.add(wall);
  function band(radius,y,width,hex,power){
    const geo = new THREE.CylinderGeometry(radius,radius,width,320,1,true);
    const ring = new THREE.Mesh(geo,lamp(hex,power));
    ring.position.y=y; hall.add(ring);
  }
  band(11.94,.07,.08,0x62ffc2,0.92);
  band(11.94,3.8,.034,0xe5fff5,1.55);
  const panel = (w,h,p,k,color,x,y,z) => {
    const card = new THREE.Mesh(new THREE.PlaneGeometry(w,h),lamp(color,p));
    card.position.set(x,y,z); card.lookAt(0,.72,0);
    canopy.add(card); card.visible=false; stage.emeraldCards.push(card);
    if(k){
      const l = new THREE.RectAreaLight(color,k,w,h);
      l.position.copy(card.position); l.lookAt(0,.72,0);
      canopy.add(l); panels.push(l);
    }
  };
  panel(7,.85,1.8,6.25,0xfff6e7,-3.5,4.5,-1.2);
  panel(8,.36,2.2,3.0,0x85ffda,3.9,3.6,1.3);
  panel(6,.62,1.8,2.8,0xf0fbff,.4,4.7,-5.2);
  panel(6,1.15,1.4,0,0xe3ebff,-5.5,1.85,2.1);
  panel(.34,2.2,1.8,0,0xfff6e7,-5.8,1.9,-2.9);
  panel(7,.22,1.35,0,0x9dffdf,2.1,3.8,5.5);
  if(stage.areaSrc) {
    for(const l of panels) l.visible=false;
    stage.areaSrc.emerald=panels;
  }
  stage.emerald = hall;
  scene.add(hall);
}
function areaPool(place) {
  if (!stage.areaPool) return;
  const src = stage.areaSrc[place] || [], q = new THREE.Quaternion(), sc = V3();
  scene.updateMatrixWorld();
  stage.areaPool.forEach((l, i) => {
    const o = src[i];
    if (!o) { l.intensity = 0; return; }
    o.matrixWorld.decompose(l.position, q, sc);
    l.quaternion.copy(q);
    l.color.copy(o.color); l.intensity = o.intensity; l.width = o.width * sc.x; l.height = o.height * sc.y;
  });
}
function addRooms(list, bare) {
  if (!roomsFit(renderer)) return;
  const before = [...document.querySelectorAll('[data-env="workshop"]')];
  for (const {id, name, opens, only, lights} of list) for (const [light, label] of Object.entries({'': name, ...lights})) {
    const day = 'own-' + id, place = light ? day + '-' + light : day;
    if (PLACES[place]) continue;
    PLACES[place] = {bg: 0x000000, own: true, exp: 1, hot: 0, from: `api/extras/ownrooms/${id}/`, light, day, opens: bare || light ? undefined : opens, only};
    PLACE_NAME[place] = label;
    const o = new Option(label, place); o.hidden = o.disabled = !!only; $('sn-room')?.append(o);
    before.forEach((last, i) => {
      const b = last.cloneNode(false); b.dataset.env = place; b.textContent = label; b.setAttribute('aria-pressed', 'false'); b.hidden = !!only;
      b.addEventListener('click', () => setPlace(place).catch(er => msg('Couldn’t load that place: ' + er.message)));
      last.after(b); before[i] = b;
    });
  }
}
const homeRoom = kind => Object.keys(PLACES).find(p => PLACES[p].opens === kind);
async function roomFor(show) { const only = PLACES[S.place].only; if (only && show !== only) await setPlace(homeRoom('car') || 'emerald'); }
const inViewOnly = root => { if (renderer.backend.isWebGPUBackend && QS.get('cull') !== '0') root.traverse(o => { if (o.isMesh) cullable(THREE, o); }); };
function ownStep() {
  const R = S.own;
  if (!R || S.photo) return;
  const now = ownKey(), whom = [S.show, S.car?.root.id, S.person?.root.id].join();
  if (now !== R.stands) {
    if (whom !== R.whom) { R.whom = whom; R.U.shade.value = R.who.W.on.value = 0; }
    R.stands = now;
    const who = S.show !== 'car' && S.person?.root, q = gather([S.show !== 'person' && S.car?.root, who].filter(Boolean), R.U.inv.value, {people: [who], skip: m => !m || m.transparent || m.depthWrite === false || m.visible === false});
    R.shade.take(q, reach() + 3.2, S.show !== 'person' && neonRows(R.U.inv.value)); R.who.take(q);
  }
  const few = {lite: 3, balanced: 6}[S.level] || 12, all = QS.get('hold') === '1' ? 999 : 0;
  if (R.shade.step(all || (R.U.shade.value ? few : 999), !!pipes.got)) poke(2);
  if (R.who.step(all || (R.who.W.on.value ? few : 999), !!pipes.got)) poke(2);
  const points = ownPoints();
  if (R.clear(camera.position, points)) R.who.forget();
  if (S.focus) { const way = camera.getWorldDirection(V3(0, 0, 0)); S.focus.set(Math.max(0.5, ...points.map(p => p.sub(camera.position).dot(way))) + 0.12, PLACES[S.place].open, camera.fov); }
  R.who.many(S.sharp || S.exporting ? S.level === 'lite' ? 3 : 9 : {lite: 1, balanced: 3}[S.level] || 5, camera);
  { const t = performance.now(); if (R.air) R.air.drift.value += Math.min(t - (R.at || t), 50) * 4e-6; R.at = t; }
  drawMirror(R, renderer, scene, camera, {scale: (S.sharp ? Math.max(LEVELS[S.level].mirror, 0.6) : LEVELS[S.level].mirror) * (S.up ? S.scale || 1 : 1), few: S.level === 'lite', smooth: S.fx.aa && !!R.whole, like: QS.get('mirror') !== 'own' && pipeline ? S.main : null, ...drawnSize()});
}
function neonRows(inv) {
  let at = null; const hubs = [], rows = [];
  S.car?.root.traverse(o => { if (!at && o.userData.snNeon) at = o; if (o.isMesh && /(^|\s)(tyre_|rim_|wheel_[lr])/i.test(o.name + ' ' + (o.parent?.name || ''))) hubs.push(o); });
  if (!at || /[?&]neon=0\b/.test(location.search)) return null;
  S.car.root.updateMatrixWorld(true);
  const M = new THREE.Matrix4().multiplyMatrices(inv, at.matrixWorld), floor = V3(0, 0, 0).applyMatrix4(inv).y;
  for (const t of at.userData.snNeon.slice(0, 6)) {
    const a = V3(...t.a).applyMatrix4(M), b = V3(...t.b).applyMatrix4(M), n = Math.max(2, Math.ceil(a.distanceTo(b) / 0.12)), c = new THREE.Color('#' + t.c).multiplyScalar(NEON_FLOOR * a.distanceTo(b) / n);
    for (let i = 0; i < n; i++) { const p = a.clone().lerp(b, (i + 0.5) / n); rows.push({p: [p.x, floor + NEON_HIGH, p.z], c: c.toArray()}); }
  }
  return {rows, geo: hubs.length ? gather(hubs, inv, {skip: m => !m || m.transparent || m.visible === false}).geo : null};
}
function ownPoints() {
  const out = [], c = S.show !== 'person' && S.car, p = S.show !== 'car' && S.person;
  if (c) { const x = c.size.x * 0.44, y = c.size.y, z = c.size.z * 0.44; for (const [a, b, d] of [[1, 0.3, 1], [-1, 0.3, 1], [1, 0.3, -1], [-1, 0.3, -1], [1, 0.4, 0], [-1, 0.4, 0], [0, 0.5, 1], [0, 0.5, -1], [0.7, 0.95, 0.3], [-0.7, 0.95, 0.3], [0, 0.6, 0]]) out.push(V3(a * x, b * y, d * z)); }
  if (p) { const h = p.size.y, at = p.root.position; for (const y of [0.06, 0.3, 0.55, 0.78, 0.96]) out.push(V3(at.x, h * y, at.z)); out.push(V3(at.x + 0.3, h * 0.6, at.z), V3(at.x - 0.3, h * 0.6, at.z)); }
  return out;
}
function inTheirLight() { const r = S.person?.root; if (r) { undress(r); S.own?.who.dress(r); } }
const drawnSize = () => { const q = renderer.getDrawingBufferSize(new THREE.Vector2()); return {w: q.x, h: q.y}; };
function ownKey() {
  let h = 0; const add = v => { h = (Math.imul(h, 31) + Math.round(v * 2048)) | 0; };
  for (const r of [S.show !== 'person' && S.car?.root, S.show !== 'car' && S.person?.root]) if (r) r.traverseVisible(o => { if (o.isBone || o.isMesh) { add(o.id); const e = o.matrixWorld.elements; for (const i of [0, 2, 5, 8, 10, 12, 13, 14]) add(e[i]); if (o.isMesh) add(o.geometry.id); } });
  return S.show + h;
}
function filmOf(room) {
  const P = PLACES[S.place], set = (F, all) => { for (const [k, v] of Object.entries(all || {})) if (Array.isArray(v)) F[k].value.setRGB(...v); else F[k].value = v; };
  set(S.film.F, P.film); set(room.air, P.air);
  if (!S.fx.bloom) S.film.F.glow.value = 0;
}
let dark = null;
async function roomLights(on) {
  const go = (from, to, o) => renderer.domElement.animate([{filter: `brightness(${from})`}, {filter: `brightness(${to})`}], o);
  if (on) { if (dark) { dark.cancel(); dark = null; go(0, 1, {duration: 450, easing: 'ease-out'}); } return; }
  dark ||= go(1, 0, {duration: 170, easing: 'ease-in', fill: 'forwards'});
  await Promise.race([dark.finished.catch(() => {}), new Promise(r => setTimeout(r, 300))]);
}
let bayRequest = 0;
async function setPlace(place) {
  const request = ++bayRequest;
  try { await toPlace(place, request); } finally { if (request === bayRequest) roomLights(true); }
}
async function toPlace(place, request) {
  let files, other;
  if (place === 'cove' && !stage.cove) {
    files = await loadBay();
    if (request !== bayRequest) return;
    if (!files) place = 'studio';
  }
  if (place === 'workshop' && !stage.shop) {
    files = await loadShop(S.level === 'lite');
    if (request !== bayRequest) return;
    if (!files) place = 'studio';
  }
  if (ownRoom(place) && PLACES[place]) {
    const {from, light, day} = PLACES[place];
    [files, other] = await Promise.all([stage.own?.[from] || loadRoom(from, k => msg('Opening ' + PLACE_NAME[place] + '… ' + Math.round(k * 100) + '%')), light && loadLight(from, light)]);
    if (request !== bayRequest) return;
    if (!files) place = 'studio';
    else { if (light && !other) place = day; Object.assign(PLACES[place], files.room.view, other?.view); }
  }
  const P = PLACES[place];
  if (!P) return;
  const same = !!P.from && place !== S.place && stage.own?.[P.from] === S.own;
  keepShaders();
  if (S.photo && place !== S.place && (['emerald', 'cove', 'workshop'].some(x => x === place || x === S.place) || ownRoom(place) || ownRoom(S.place))) {
    await photoOff();
    $('sn-photo-note').textContent = 'Scene changed. Start Photo again for this room.';
  }
  const quiet = place === S.place;
  if (same) { await roomLights(false); if (request !== bayRequest) return; } else if (!quiet) { msg('Setting up ' + (PLACE_NAME[place] || 'the place') + '…'); await painted(); }
  S.place = place; reflectionScale();
  for (const b of document.querySelectorAll('[data-env]')) b.setAttribute('aria-pressed', String(b.dataset.env === place));
  $('sn-place').textContent = PLACE_NAME[place]; if ($('sn-room')) $('sn-room').value = place;
  const tex = P.hdr ? await loadHdr(P.hdr) : null;
  if (P.garage && !stage.garage) {
    buildGarage(); buildWardrobe();
    for (const l of [...stage.strips, stage.warm, stage.warmSide]) l.visible = LEVELS[S.level].area;
    stage.wardrobe.visible = S.show === 'person' && !!S.person;
  }
  if (stage.garage) stage.garage.visible = !!P.garage;
  if (place === 'cove' && !stage.cove) bahia(files);
  if (place === 'workshop' && !stage.shop) {
    const grain = await new THREE.TextureLoader().loadAsync(TEX + 'concrete_floor_worn_001_rough_2k.jpg');
    grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
    stage.shop = buildShop(files, {foot: footprint(), shaded: () => !!S.car && S.car.root.visible && S.show !== 'person', mirrorScale: Math.min(0.5, LEVELS[S.level].mirror), grain});
    glides(stage.shop.mirror);
    inViewOnly(stage.shop.group);
    scene.add(stage.shop.group);
  }
  if (stage.shop) stage.shop.group.visible = place === 'workshop';
  if (P.from && !stage.own?.[P.from]) {
    envRT ||= pmrem.fromScene(new THREE.Scene(), 0, 0.1, 10, {size: 256});
    const R = (stage.own ||= {})[P.from] = buildRoom(files, {turn: P.turn || 0, env: envRT.texture});
    inViewOnly(R.group);
    R.first = R.light; R.shade = floorShade(R, renderer); R.who = whoLight(R, renderer, files.room.view.who); R.who.redraw = () => poke(30);
    scene.add(R.group);
  }
  for (const [k, R] of Object.entries(stage.own || {})) R.group.visible = k === P.from;
  S.own = stage.own?.[P.from] || null;
  if (S.own) {
    const R = S.own, to = other || R.first;
    if (R.light !== to) { R.relight(to); R.shade.relight(to); R.who.relight(to, P.who); R.stands = R.whom = ''; }
    R.U.gloss.value = P.gloss ?? 1; R.signs = P.signs || 0;
  }
  rubberK.value = S.own ? 0.75 : 1;
  { const g = S.car?.root.getObjectByName('snNeon'); if (g) g.visible = !S.own; }
  if (!same) inTheirLight();
  stage.blob.material.visible = place !== 'workshop' && !S.own;
  if (stage.cove) stage.cove.visible = place === 'cove';
  stage.neon.visible = place === 'neon';
  stage.soft.visible = place === 'studio';
  if (place === 'emerald' && !stage.emerald) emeraldHall();
  if (stage.emerald) stage.emerald.visible = place === 'emerald';
  areaPool(place);
  stage.floor.visible = place === 'studio' || place === 'neon' || place === 'emerald';
  catcherOn();
  stage.catcher.material.opacity = place === 'workshop' ? 0.42 : 0.55;
  if (stage.sky) { scene.remove(stage.sky); stage.sky.geometry.dispose(); stage.sky = null; }
  noFog();
  scene.environmentRotation.y = 0;
  stage.fill.intensity = 0;
  if (P.garage) {
    scene.background = new THREE.Color(0x000000);
    setTod(P.garage);
    controls.maxDistance = 9;
    await bakeUse(P.garage);
  } else if (place === 'sunset') {
    envRT ||= pmrem.fromScene(new THREE.Scene(), 0, 0.1, 10, {size: 256});
    scene.background = tex;
    scene.environment = tex;
    scene.environmentIntensity = P.env;
    stage.sky = new GroundedSkybox(tex, 12, 120);
    stage.sky.position.y = 12 - 0.01;
    scene.add(stage.sky);
    stage.key.color.set(0xffc58a);
    stage.keyBase = 2.6; topLight();
    stage.key.position.set(-9, 5, -8);
  } else {
    scene.background = new THREE.Color(P.bg);
    if (place !== 'cove' && !P.own) fogOf(P.bg);
    stage.key.color.set(0xffffff);
    stage.keyBase = place === 'emerald' ? 1.13 : place === 'neon' ? 0.8 : 1.6; topLight();
    stage.key.position.set(0.6, 10, 0.8);
    if (place === 'cove') {
      stage.key.position.set(-5.8,7.3,-4.5);
      stage.keyBase = 1.56; topLight();
      stage.key.color.set(0xffead6);
      stage.fill.color.set(0xe2edff);
      stage.fill.groundColor.set(0x9996a1);
      stage.fill.intensity = .88;
    }
    if (place === 'workshop') {
      envRT ||= pmrem.fromScene(new THREE.Scene(), 0, 0.1, 10, {size: 256});
      stage.key.position.set(-3.4, 8.5, -3.2);
      stage.keyBase = 0.95; topLight();
      stage.key.color.set(0xe6eeff);
    }
    if (P.from) {
      const k = S.own.key;
      stage.key.position.copy(k?.at || V3(0.6, 10, 0.8)); stage.keyBase = k ? k.k * (P.key ?? 1) : 0; topLight(); stage.key.color.setRGB(...(k?.c || [1, 1, 1]));
    }
    if (place === 'emerald') {
      stage.key.position.set(-6.8, 6.8, -5.2);
      stage.fill.color.set(0xffffff);
      stage.fill.groundColor.set(0x444444);
      stage.fill.intensity = 0.53;
    }
  }
  coatHot.value = S.light === 'photo' ? 0 : P.hot ?? 5;
  flakeKeep.value = P.from ? 0 : flakeKept;
  lampX.value = S.light === 'photo' ? LAMP_PHOTO : 1;
  envCap.value = S.light === 'photo' ? 1000 : P.cap ?? 1000;
  envSat.value = S.light === 'photo' ? 1 : P.sat ?? 1;
  if (S.aces) renderer.toneMappingExposure = (P.exp ?? 1.18) * TONES[S.tone].exp;
  else renderer.toneMappingExposure = {'garage-day': Number(QS.get('exp')) || 1.15, 'garage-sunset': 1.05, 'garage-night': 1.15}[place] || (place === 'emerald' ? 1.12 : 1.25);
  fitShadow();
  fitView();
  lightMap();
  if (S.photo && ptReady) { photoPrep(true); pt.updateEnvironment(); pt.updateLights(); pt.updateMaterials(); }
  if (P.only && S.show !== P.only && S[P.only]) setShow(P.only, false);
  if (pipeline && S.pipeRoom !== S.own) buildPipeline();
  else if (same && S.film) filmOf(S.own);
  if (pipeline && !quiet && !same && asyncPipes()) await buildAlongside(scene, 'Setting up ' + (PLACE_NAME[place] || 'the place') + '…');
  setTimeout(keepShaders, 500);
  poke();
  if (same) restartAA();
  if (!quiet) { await painted(); await painted(); if (/^(Setting up|Opening)/.test($('sn-msg').textContent)) msg(''); }
}

const envRTs = {};
function catcherOn() { stage.catcher.visible = S.place === 'sunset' || (S.place === 'workshop' && S.show === 'person'); }
function lightMap(quick) {
  mark('lightMap' + (quick ? ' quick' : ''));
  const P = PLACES[S.place], size = quick ? 256 : LEVELS[S.level].envSize;
  if (S.place === 'sunset') for (const n of [stage.glassEnv, stage.coatEnv]) if (n && scene.environment) n.value = scene.environment;
  if (!pmrem || S.place === 'sunset' || (S.photo && ptReady)) return;
  const bg = scene.background, fog = scene.fog, bi = scene.backgroundIntensity, T = P.garage ? TOD[P.garage] : null;
  const fm = stage.floor.material, gm = stage.gFloor?.material;
  const bayMaterial = stage.bayDeck?.material;
  if (stage.bayDeck) stage.bayDeck.material = stage.bayMatte;
  const blob = stage.blob.visible;
  const caught = stage.catcher.visible;
  subjects.visible = false; beamsOn(false); stage.blob.visible = false; if (S.place === 'workshop') stage.catcher.visible = false;
  stage.floor.material = stage.plain; if (stage.gFloor) stage.gFloor.material = BAKE.live ? stage.gPlain : stage.plain;
  if (!S.own) scene.fog = null;
  if (hdr.studio && !P.own) { scene.environment = hdr.studio; scene.environmentIntensity = T ? T.amb : P.amb; }
  if (S.place !== 'cove' && !P.own && !T && hdr.studio) { scene.background = hdr.studio; scene.backgroundIntensity = P.amb; }
  try {
    stage.roomEnv.sync();
    if (S.place === 'cove') for (const card of stage.coveCards) card.visible = true;
    if (S.place === 'emerald') for (const card of stage.emeraldCards) card.visible = true;
    if (S.place === 'workshop') stage.shop.paint(true);
    if (S.own) {
      S.own.paint(true);
      if (!S.own.seen) {
        S.own.mirrors(pmrem.fromScene(scene, 0.006, 0.05, 100, {size: LEVELS[S.level].envSize >> 1, position: V3(0, 0.9, 0)}).texture);
        S.own.without(() => pmrem.fromScene(scene, 0.03, 0.05, 100, {size: 64, position: V3(0, 1.2, 0)}).texture);
      }
    }
    envRT = envRTs[size] = pmrem.fromScene(scene, 0.012, 0.1, 400, {size, position: V3(0, 0.9, 0), renderTarget: envRTs[size]});
    S.envFull = quick ? performance.now() + 350 : 0;
    scene.environment = envRT.texture;
    scene.environmentIntensity = LEVELS[S.level].env * (P.env ?? 1);
    if (stage.sheenEnv) stage.sheenEnv.value = envRT.texture;
    if (stage.glassEnv) stage.glassEnv.value = envRT.texture;
    if (stage.coatEnv) stage.coatEnv.value = envRT.texture;
    stage.roomEnv.sync();
  } catch (e) { console.error('Vice Studio light map', e); }
  if (stage.coveCards) for (const card of stage.coveCards) card.visible = false;
  if (stage.emeraldCards) for (const card of stage.emeraldCards) card.visible = false;
  S.own?.paint(false);
  if (S.place === 'workshop') { stage.shop.paint(false); stage.catcher.visible = caught; }
  scene.background = bg; scene.backgroundIntensity = bi; scene.fog = fog;
  if (stage.bayDeck) stage.bayDeck.material = bayMaterial;
  stage.floor.material = fm; if (stage.gFloor) stage.gFloor.material = gm;
  subjects.visible = true; beamsOn(); stage.blob.visible = blob;
  S.envAt = S.frames;
}

function reach() {
  const a = S.show !== 'person' && S.car ? S.car.size : null, b = S.show !== 'car' && S.person ? S.person.size : null;
  return Math.max(a ? Math.max(a.x, a.z) : 0, b ? b.y : 0, 1.2);
}
function fitShadow() {
  const garage = !!PLACES[S.place].garage, r = garage ? 10 : reach() * 0.9 + 0.5, c = stage.key.shadow.camera;
  c.left = -r; c.right = r; c.top = r; c.bottom = -r; c.near = 0.5; c.far = garage ? 80 : 40;
  c.updateProjectionMatrix();
  stage.key.target.position.set(0, 0, 0);
}

const preMRTs = new WeakSet(), MRTS = {};
const keepMRT = (k, make) => QS.get('mrtkeep') === '0' ? make() : (MRTS[k] ||= make());
function preMRT() {
  return keepMRT('pre', () => {
    const m = mrt({output: packNormalToRGB(normalView)});
    if (QS.get('prelit') !== '1') preMRTs.add(m);
    return m;
  });
}
{
  const NM = THREE.NodeMaterial.prototype, lit0 = NM.setupLighting;
  if (lit0 && !lit0.snDark) {
    NM.setupLighting = function (builder) {
      return preMRTs.has(builder.renderer?.getMRT?.()) ? vec3(0) : lit0.call(this, builder);
    };
    NM.setupLighting.snDark = true;
  }
}
const picture = node => convertToTexture(node, null, null, {depthBuffer: false});
function buildPipeline() {
  pipeline ||= new THREE.RenderPipeline(renderer);
  const old = S.fxChain || [], chain = S.fxChain = [], own = x => (chain.push(x), x);
  const up = S.up = upOn(), scaled = S.scaled = [], at = (x, base = 1, soft = 1) => (scaled.push([x, base, soft]), x);
  S.vx = null;
  const sp = S.main = own(at(pass(scene, camera)));
  const room = S.pipeRoom = S.own;
  const vx = S.fx.gi && vxCan() && !room, bounce = S.fx.gi && !vx && !room, contact = LEVELS[S.level].ao && (!S.fx.gi || vx) && QS.get('ao') !== '0', mirrored = S.fx.ssr && !room, every = QS.get('mrt') === 'all';
  const parts = {output, velocity};
  if (bounce || every) parts.diffuseColor = diffuseColor;
  if (mirrored || every || QS.get('show') === 'normal') parts.normal = packNormalToRGB(normalView);
  if (mirrored || contact || every) parts.metalrough = vec2(metalness, roughness);
  sp.setMRT(keepMRT(Object.keys(parts).join(), () => mrt(parts)));
  for (const k of ['diffuseColor', 'normal', 'metalrough']) if (parts[k]) sp.getTexture(k).type = THREE.UnsignedByteType;
  for (const k of ['metalrough', 'velocity']) if (parts[k]) sp.getTexture(k).format = THREE.RGFormat;
  const col = sp.getTextureNode('output'), depth = sp.getTextureNode('depth'), vel = sp.getTextureNode('velocity');
  S.depthOf = depth;
  const [dif, mr, nrm] = ['diffuseColor', 'metalrough', 'normal'].map(k => parts[k] && sp.getTextureNode(k));
  const N = nrm && sample(uv => unpackRGBToNormal(nrm.sample(uv)));
  const big = reach(), reachers = [];
  S.fxReach = b => { for (const f of reachers) f(b); };
  let lit = col;
  S.showNode = QS.get('show') === 'normal' ? nrm : null;
  let solid = null;
  const solidPass = () => {
    if (solid) return solid;
    const pre = own(at(pass(scene, camera)));
    pre.transparent = false;
    pre.setMRT(preMRT());
    if (renderer.backend.isWebGPUBackend) pre.getTexture('output').internalFormat = 'rgb10a2unorm'; else pre.getTexture('output').type = THREE.UnsignedByteType;
    const depth = pre.getTextureNode('depth'), nrm = pre.getTextureNode('output');
    return solid = {depth, nrm, N: sample(uv => unpackRGBToNormal(nrm.sample(uv)))};
  };
  if (vx) {
    const L = LEVELS[S.level], g = solidPass();
    const v = S.vx = own(at(vxgi(g.depth, g.N, scene, camera, Number(QS.get('vxRes')) || L.vxRes || 128), L.vx || 1, SOFT));
    vxBounds(v);
    v.volume.bounces = 1;
    v.coneCount.value = 3;
    v.giIntensity.value = Number(QS.get('vxGI')) || 1;
    v.aoIntensity.value = Number(QS.get('vxAO')) || 0.85;
    S.vxKey = '';
    const giT = v.getGINode(), aoT = v.getAONode(), gDepth = g.depth, gNrm = g.nrm;
    v.useTemporalFiltering = false;
    const vsoft = Fn(() => {
      const far = t => float(1).div(float(1.00001).sub(gDepth.sample(t).r));
      const face = t => unpackRGBToNormal(gNrm.sample(t).rgb);
      const texel = vec2(1.5).div(screenSize.mul(L.vx || 1)), zc = far(screenUV), nc = face(screenUV);
      let sum = vec4(giT.sample(screenUV).rgb, aoT.sample(screenUV).r), w = float(1);
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
        const t = screenUV.add(vec2(x, y).mul(texel));
        const k = saturate(float(1).sub(abs(far(t).sub(zc)).div(zc.mul(0.02)))).mul(pow(saturate(dot(face(t), nc)), 32));
        sum = sum.add(vec4(giT.sample(t).rgb, aoT.sample(t).r).mul(k));
        w = w.add(k);
      }
      return sum.div(w);
    })();
    const vs = own(at(picture(vsoft), L.vx || 1, SOFT));
    const above = step(0, THREE.TSL.cameraPosition.y);
    sp.contextNode = builtinGIContext(mix(float(1), vs.sample(screenUV).a, above), vs.sample(screenUV).rgb.mul(above));
    if (QS.get('show') === 'vxgi') S.showNode = vs.rgb;
    if (QS.get('show') === 'vxraw') S.showNode = giT;
    if (QS.get('show') === 'vxao') S.showNode = vec3(vs.a);
  }
  if (bounce) {
    const {depth: gDepth, nrm: gNrm, N: gN} = solidPass();
    if (QS.get('show') === 'solid') S.showNode = gNrm;
    const gi = own(at(ssgi(own(at(picture(vec4(col.rgb.min(vec3(4)), col.a)))), gDepth, gN, camera), 0.5));
    gi.useTemporalFiltering = false;
    gi.sliceCount.value = 3;
    gi.stepCount.value = 8;
    const giReach = b => { gi.radius.value = Math.min(1.5, Math.max(0.6, b * 0.3)); };
    giReach(big); reachers.push(giReach);
    gi.thickness.value = 0.2;
    gi.giIntensity.value = 2.5;
    const aoT = gi.getAONode(), giT = gi.getGINode();
    const soft = Fn(() => {
      const far = t => float(1).div(float(1.00001).sub(gDepth.sample(t).r));
      const face = t => unpackRGBToNormal(gNrm.sample(t).rgb);
      const texel = vec2(2).div(screenSize), zc = far(screenUV), nc = face(screenUV);
      let sum = vec4(giT.sample(screenUV).rgb, aoT.sample(screenUV).r), w = float(1);
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
        const t = screenUV.add(vec2(x, y).mul(texel));
        const k = saturate(float(1).sub(abs(far(t).sub(zc)).div(zc.mul(0.02)))).mul(pow(saturate(dot(face(t), nc)), 32));
        sum = sum.add(vec4(giT.sample(t).rgb, aoT.sample(t).r).mul(k));
        w = w.add(k);
      }
      return sum.div(w);
    })();
    lit = vec4(add(col.rgb.mul(mix(float(1), soft.a, 0.6)), dif.rgb.mul(soft.rgb.min(vec3(2)))), col.a);
  }
  if (contact) {
    const {depth: gDepth, nrm: gNrm, N: gN} = solidPass();
    const shade = own(at(ao(gDepth, gN, camera), 0.5, 2 / 3));
    const aoReach = b => { shade.radius.value = Math.min(0.7, Math.max(0.35, b * 0.14)); };
    aoReach(big); reachers.push(aoReach);
    shade.thickness.value = 0.6;
    shade.samples.value = 16;
    const aoT = shade.getTextureNode();
    const keep = saturate(max(col.r, max(col.g, col.b)).sub(1.5));
    const dull = smoothstep(0.42, 0.7, mr.g).mul(float(1).sub(mr.r));
    const all = QS.get('show') === 'ao';
    const softAO = Fn(() => {
      const out = float(1).toVar();
      If(all ? bool(true) : dull.mul(float(1).sub(keep)).greaterThan(0), () => {
        const far = t => float(1).div(float(1.00001).sub(gDepth.sample(t).r));
        const face = t => unpackRGBToNormal(gNrm.sample(t).rgb);
        const texel = vec2(2).div(screenSize), zc = far(screenUV), nc = face(screenUV);
        let sum = aoT.sample(screenUV).r, w = float(1);
        for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
          const t = screenUV.add(vec2(x, y).mul(texel));
          const k = saturate(float(1).sub(abs(far(t).sub(zc)).div(zc.mul(0.02)))).mul(pow(saturate(dot(face(t), nc)), 8));
          sum = sum.add(aoT.sample(t).r.mul(k));
          w = w.add(k);
        }
        out.assign(sum.div(w));
      });
      return out;
    })();
    if (QS.get('show') === 'ao') S.showNode = vec3(softAO);
    lit = vec4(col.rgb.mul(mix(mix(float(1), softAO, dull.mul(vx ? 0.55 : 0.85)), float(1), keep)), col.a);
    lit = own(at(picture(lit)));
  }
  S.reflections = null;
  if (mirrored) {
    const r = own(ssr(lit.isTextureNode ? lit : own(at(picture(lit))), depth, N, {metalnessNode: mr.r, roughnessNode: mr.g, camera}));
    const ssrReach = b => { r.maxDistance.value = b * 1.5; r.thickness.value = 0.05 * b; };
    ssrReach(big); reachers.push(ssrReach);
    r.quality.value = 0.6;
    r.tiles = QS.get('ssrTiles') !== '0';
    S.reflections = r;
    reflectionScale();
    lit = vec4(lit.rgb.add(r.rgb), lit.a);
  }
  if (room) lit = airNode(room, depth, camera, S.level === 'lite' ? 16 : 40, QS.get('air') !== 'full' && (n => own(at(picture(n), 1, 0.5))))(lit);
  S.focus = room && S.level !== 'lite' && PLACES[S.place].open ? own(roomFocus(own(at(picture(lit))), depth, camera)) : null;
  if (S.focus) lit = S.focus;
  if (S.fx.bloom && !room) lit = lit.add(own(bloom(vec4(lit.rgb.min(vec3(12)), lit.a), 0.3, 0.3, 1.15)));
  let fin = lit;
  if (S.fx.aa && up) {
    fin = own(taau(own(at(picture(lit))), depth, vel, camera));
    fin.maxVelocityLength = Number(QS.get('upVel')) || 400;
    fin.asSeen = !!room;
    S.taau = fin;
  } else if (S.fx.aa) fin = own(traa(own(picture(lit)), depth, vel, camera));
  if (!(S.fx.aa && up)) S.taau = null;
  const side = step(split, screenUV.x);
  const line = step(0.0001, split).mul(float(1).sub(step(0.0012, abs(screenUV.x.sub(split)))));
  const shown = S.showNode ? vec4(S.showNode.rgb, 1) : mix(mix(col, fin, side), vec4(1, 1, 1, 1), line);
  if (room && !S.showNode) {
    const film = S.film = own(roomLens(fin.getTextureNode?.() || picture(fin)));
    filmOf(room);
    pipeline.outputColorTransform = false; pipeline.outputNode = film;
  } else if (S.aces || S.showNode) { pipeline.outputColorTransform = true; pipeline.outputNode = shown; }
  else {
    pipeline.outputColorTransform = false;
    const out = renderOutput(shown), full = saturation(out.rgb, gradeSat);
    pipeline.outputNode = vec4(saturate(mix(vec3(0.5), full, gradeCon)), out.a);
  }
  pipeline.needsUpdate = true;
  S.scaleAt = 0;
  passScale();
  for (const x of old) try { x.dispose?.(); } catch {  }
  poke();
}
function passScale() {
  const k = S.up ? S.scale || 1 : 1, still = !S.up || S.sharp || S.exporting;
  if (S.scaleAt === k && S.stillAt === still) return;
  S.scaleAt = k; S.stillAt = still;
  for (const [x, base, soft] of S.scaled || []) {
    const size = base * k * (still ? 1 : soft);
    if (x.setResolutionScale) x.setResolutionScale(size);
    else x.resolutionScale = size;
  }
  reflectionScale();
  mirrorScale();
}
function mirrorScale() {
  const L = LEVELS[S.level], k = S.up ? S.scaleAt || 1 : 1;
  if (stage.mirror?.reflector) stage.mirror.reflector.resolutionScale = L.mirror * k;
  if (stage.bayMirror?.reflector) stage.bayMirror.reflector.resolutionScale = Math.min(0.46, L.mirror) * k;
  if (stage.shop?.mirror?.reflector) stage.shop.mirror.reflector.resolutionScale = Math.min(0.5, L.mirror) * k;
}
const SOFT = Number(QS.get('softScale')) || 2 / 3;
const upOn = () => QS.get('up') !== '0' && store.get('up') !== '0';
const vxCan = () => !!renderer?.backend?.isWebGPUBackend && QS.get('vx') !== '0';
function vxBounds(v) {
  const r = Math.max(9, reach() * 1.6);
  v.volume.bounds.min.set(-r, -0.25, -r);
  v.volume.bounds.max.set(r, 7, r);
}
function vxSkip() {
  if (QS.get('vxall') === '1') return;
  scene.traverse(o => {
    if (!o.isMesh || o.userData.noVoxel !== undefined) return;
    let p = o; while (p && p !== subjects) p = p.parent;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    const glow = m => !m || m.transparent || m.depthWrite === false || (m.blending ?? THREE.NormalBlending) !== THREE.NormalBlending;
    o.userData.noVoxel = ms.every(glow) || (!p && ms.some(m => m && m.alphaTest > 0.2)) || /^sn(Beam|Glow)/.test(o.name || '');
  });
}
function vxKey() {
  const ids = [];
  subjects.traverseVisible(o => { if (o.isMesh) ids.push(o.id); });
  return S.place + '|' + S.show + '|' + ids.length + '|' + ids.slice(0, 64).join(',') + '|' + ids.at(-1);
}

const shadowTexel = uniform(new THREE.Vector2(1 / 2048, 1 / 2048));
const smoothShadow = Fn(({depthTexture, shadowCoord}) => {
  const tap = (x, y) => texture(depthTexture, shadowCoord.xy.add(vec2(x, y).mul(shadowTexel).mul(2.6))).compare(shadowCoord.z);
  let sum = tap(0, 0).mul(2);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; sum = sum.add(tap(Math.cos(a) * 0.5, Math.sin(a) * 0.5)); }
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; sum = sum.add(tap(Math.cos(a), Math.sin(a))); }
  return sum.mul(1 / 14);
});

const roomBox = uniform(0), roomMin = uniform(V3(-8, 0, -7)), roomMax = uniform(V3(8, 4.4, 7)), roomEye = vec3(0, 0.9, 0);
function roomDir(dir) {
  const d = normalize(dir), fwd = d.greaterThanEqual(0);
  const safe = fwd.select(max(d, vec3(1e-4)), min(d, vec3(-1e-4)));
  const far = fwd.select(roomMax, roomMin).sub(positionWorld).div(safe);
  const hit = positionWorld.add(d.mul(max(min(far.x, min(far.y, far.z)), 0))).sub(roomEye);
  return mix(d, normalize(hit), roomBox);
}
const envDim = uniform(1), envCap = uniform(1000), envSat = uniform(1);
class RoomEnv extends THREE.Node {
  static get type() { return 'ViceRoomEnv'; }
  constructor() { super('vec3'); this.made = new Set(); }
  setup(b) {
    const n = pmremTexture(scene.environment || envRT.texture, roomDir(b.context.getUV(this, b)), b.context.getTextureLevel(this));
    this.made.add(n);
    const c = n.min(vec3(envCap));
    return mix(vec3(c.dot(vec3(0.2126, 0.7152, 0.0722))), c, envSat).mul(envDim);
  }
  sync() {
    const t = scene.environment || envRT?.texture;
    if (!t) return;
    const B = PLACES[S.place].box;
    roomBox.value = QS.get('box') !== '0' && envRT && t === envRT.texture && (PLACES[S.place].garage || B) ? 1 : 0;
    roomMin.value.set(...(B ? B.min : [-8, 0, -7])); roomMax.value.set(...(B ? B.max : [8, 4.4, 7]));
    for (const n of this.made) if (n.value !== t) n.value = t;
  }
}
const coatHot = uniform(5);
function liveNode(p, prop, live, trace = null) {
  (p.userData.snLive ||= {})[prop] = [live, trace];
  p[prop] = S.photo ? trace : live;
}
function traceMats(on) {
  scene.traverse(o => {
    if (o.isMesh) for (const m of [].concat(o.material)) if (m?.userData.snLive) for (const [k, [live, trace]] of Object.entries(m.userData.snLive)) {
      const v = on ? trace : live;
      if (m[k] !== v) { m[k] = v; m.needsUpdate = true; }
    }
  });
}
function hotOf(coat, coatRough) {
  stage.coatEnv ||= pmremTexture(envRT.texture, roomDir(reflectVector), float(0.02));
  const fres = pow(float(1).sub(saturate(dot(normalView, positionViewDirection))), 5).mul(0.96).add(0.04);
  const over = max(stage.coatEnv.rgb.sub(1), vec3(0)).min(vec3(12));
  return over.mul(fres).mul(coatHot).min(vec3(0.5)).mul(coat).mul(float(1).sub(smoothstep(0.03, 0.3, coatRough)));
}
const made = new WeakMap();
function finishOf(m, f, rgb) {
  if (f === 'file') return m;
  const o = m, had = made.get(o) || {}, keep = QS.get('finkeep') !== '0';
  if (had[f]) {
    const p = had[f];
    p.color.copy(rgb || o.color);
    for (const [k, [live, trace]] of Object.entries(p.userData.snLive || {})) { const v = S.photo ? trace : live; if (p[k] !== v) { p[k] = v; p.needsUpdate = true; } }
    return p;
  }
  if (!keep) for (const k in had) { had[k].dispose(); delete had[k]; }
  const p = new THREE.MeshPhysicalNodeMaterial();
  had[f] = p; made.set(o, had);
  p.name = o.name;
  for (const k of ['map', 'normalMap', 'aoMap', 'alphaMap', 'emissiveMap']) if (o[k]) p[k] = o[k];
  if (o.normalScale) p.normalScale.copy(o.normalScale);
  p.color.copy(rgb || o.color);
  p.side = o.side; p.transparent = o.transparent; p.opacity = o.opacity; p.alphaTest = o.alphaTest;
  p.vertexColors = !!o.vertexColors;
  const set = {...FIN[f], ...(f === 'pearl' ? {iridescence: 1, iridescenceIOR: 1.75, iridescenceThicknessRange: [180, 520]} : {})};
  Object.assign(p, set);
  if (set.clearcoat && QS.get('hot') !== '0') liveNode(p, 'emissiveNode', hotOf(float(set.clearcoat), float(set.clearcoatRoughness)));
  if (f === 'metallic') {
    const q = positionWorld.mul(flakeScale);
    const jitter = vec3(mx_cell_noise_float(q), mx_cell_noise_float(q.add(17.31)), mx_cell_noise_float(q.add(41.77))).sub(0.5).mul(2);
    const seen = max(saturate(float(1).sub(length(fwidth(q)).mul(1.4))), flakeKeep);
    liveNode(p, 'normalNode', normalize(normalView.add(jitter.mul(flakeAmount).mul(seen))));
  }
  return p;
}
const lampOn = uniform(0), lampMid = uniform(new THREE.Vector3()), lampFwd = uniform(new THREE.Vector3(0, 0, -1));
const lampMade = new WeakMap();
const lampSpots = Array.from({length: 8}, () => uniform(new THREE.Vector3(0, -99, 0))), lampNear = uniform(0);
const HEAD0 = [1, 0.94, 0.84], TAIL0 = [1, 0.07, 0.03];
const lampHead = uniform(new THREE.Color(...HEAD0)), lampTail = uniform(new THREE.Color(...TAIL0));
const FILMS = ['ws', 'fs', 'rs', 'rw', 'lf', 'lr', 'if', 'ir'];
const filmClear = Object.fromEntries(FILMS.map(k => [k, uniform(1)])), filmed = new Set();
function filmOn(p, kind) {
  if (!kind || p.userData.snFilm) return;
  p.userData.snFilm = {kind, c: p.color.clone()};
  filmed.add(p);
}
function filmTints() {
  let t = null;
  try {
    const w = EMBED ? window.parent : window.opener && !window.opener.closed ? window.opener : null, vw = w && w !== window ? w.SGExtras3D?.bridge?.viewer?.() : null;
    const car = vw?.vehicle?.root;
    t = car && vw.mmLookRoot === car ? vw.mmLookState?.tints : null;
  } catch { t = null; }
  const T = {};
  for (const k of FILMS) {
    const h = t?.[k], f = /^[0-9a-f]{6}$/i.test(h || '') ? [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255) : [1, 1, 1];
    T[k] = f; filmClear[k].value = (f[0] + f[1] + f[2]) / 3;
  }
  for (const p of filmed) {
    const F = p.userData.snFilm, f = T[F.kind], top = Math.max(f[0], f[1], f[2], 0.001);
    if (p.userData.snPane) p.color.copy(F.c).multiply(new THREE.Color(f[0] / top, f[1] / top, f[2] / top));
    else p.color.copy(F.c).multiply(new THREE.Color(f[0], f[1], f[2]));
  }
}
const filmLight = head => (QS.get('smoke') === 'old' ? 1 : Math.max(0.04, filmClear[head ? 'lf' : 'lr'].value));
function lampTints() {
  let c = null;
  try { const w = EMBED ? window.parent : window.opener && !window.opener.closed ? window.opener : null; c = w && w !== window ? w.SGExtrasNight?.colours?.() : null; } catch { c = null; }
  const ok = a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
  const head = ok(c?.head) ? c.head : HEAD0, tail = ok(c?.tail) ? c.tail : TAIL0;
  lampHead.value.setRGB(...head); lampTail.value.setRGB(...tail);
  filmTints();
  for (const [k, m] of Object.entries(glowMats)) m.color.setRGB(...(k === 'true' ? head : tail)).multiplyScalar((k === 'true' ? GLOW_HEAD : GLOW_TAIL) * filmLight(k === 'true'));
  for (const o of stage.beams.children) if (o.isSpotLight) o.color.setRGB(...head).multiplyScalar(filmLight(true));
}
const flatMade = new WeakMap();
function flatPic(t) {
  if (!t || QS.get('flatpic') === '0') return false;
  if (flatMade.has(t)) return flatMade.get(t);
  let flat = false;
  try {
    const img = t.image, c = document.createElement('canvas');
    if (img && (img.width || img.videoWidth)) {
      c.width = c.height = 16;
      const g = c.getContext('2d', {willReadFrequently: true});
      g.drawImage(img, 0, 0, 16, 16);
      const d = g.getImageData(0, 0, 16, 16).data, n = d.length / 4, mean = [0, 0, 0], sq = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) { mean[k] += d[i + k]; sq[k] += d[i + k] * d[i + k]; }
      flat = mean.every((v, k) => Math.sqrt(Math.max(0, sq[k] / n - (v / n) ** 2)) < 4);
    }
  } catch { flat = false; }
  flatMade.set(t, flat);
  return flat;
}
const bare = t => !t || flatPic(t);
function lampOf(m, kind, glass, pipe) {
  const key = (kind || 'half') + (glass ? 'g' : '') + (pipe ? 'p' : ''), had = lampMade.get(m) || {};
  if (had[key]) return had[key];
  lampMade.set(m, had);
  const p = had[key] = new THREE.MeshStandardNodeMaterial();
  p.name = m.name;
  for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'alphaMap']) if (m[k]) p[k] = m[k];
  p.color.copy(m.color);
  for (const k of ['roughness', 'metalness', 'side', 'transparent', 'opacity', 'alphaTest', 'depthWrite', 'vertexColors', 'envMapIntensity']) if (k in m) p[k] = m[k];
  const blank = flatPic(m.map);
  if (blank) p.map = null;
  const front = kind === 'head' ? float(1) : kind === 'tail' ? float(0) : step(0, dot(positionWorld.sub(lampMid), lampFwd));
  const e = m.emissive || new THREE.Color(0);
  const own = vec3(e.r, e.g, e.b).mul(Math.max(m.emissiveIntensity || 1, 3));
  const pic = m.emissiveMap || (blank ? null : m.map), shape = pic ? float(0.22).add(pow(max(max(texture(pic, uv()).r, texture(pic, uv()).g), texture(pic, uv()).b), 1.5).mul(1.6)) : float(1);
  const bowl = !glass && !pipe && !p.map && !m.transparent && m.color.r + m.color.g + m.color.b > 2.1 && (m.metalness ?? 0) < 0.2 && QS.get('bowl') !== '0';
  const toEye = saturate(dot(normalView, positionViewDirection));
  let lit = mix(vec3(lampTail).mul(2.4), vec3(lampHead).mul(14), front).mul(glass ? (QS.get('lens') !== '0' ? 0.03 : 0.35) : bowl ? float(0.1).add(pow(toEye, 4).mul(1.5)) : pipe ? float(0.35) : shape);
  if (glass && QS.get('smoke') !== 'old') lit = lit.mul(filmClear[kind === 'tail' ? 'lr' : 'lf']);
  let close = float(0);
  for (const u of lampSpots) close = close.add(step(length(positionWorld.sub(u)), 0.45));
  p.emissiveNode = mix(m.emissiveMap ? own.mul(texture(m.emissiveMap, uv()).rgb) : own, lit, lampOn.mul(mix(float(1), saturate(close), lampNear)));
  if (glass && QS.get('lens') !== '0') {
    stage.glassEnv ||= pmremTexture(envRT.texture, roomDir(reflectVector), float(0.03));
    const face = saturate(dot(normalView, positionViewDirection)), fres = pow(float(1).sub(face), 5).mul(0.96).add(0.04);
    const shine = dot(stage.glassEnv.rgb, vec3(0.3333)).mul(fres).mul(3);
    const own = float(Math.min(m.opacity, 0.35)), on = lampOn.mul(mix(float(1), saturate(close), lampNear));
    const clear = mix(own.mul(0.3), own.mul(0.45), on);
    const film0 = filmClear[kind === 'tail' ? 'lr' : 'lf'], film = QS.get('smoke') === 'old' ? film0 : film0.max(0).sqrt();
    const cover = float(1).sub(float(1).sub(clear).mul(film));
    liveNode(p, 'opacityNode', saturate(max(cover, shine)), own);
    if (QS.get('lensfix') !== '0') {
      const dim = vec3(p.map ? dot(texture(p.map, uv()).rgb, vec3(0.3333)) : float(0.5)).mul(0.12);
      liveNode(p, 'colorNode', dim.mul(materialColor), dim.mul(uniform(p.color)));
    }
    if (QS.get('smoke') !== 'old') p.emissiveNode = p.emissiveNode.add(stage.glassEnv.rgb.mul(fres.mul(0.8).add(0.06)).mul(float(1).sub(film0)).mul(1.4));
    filmOn(p, kind === 'tail' ? 'lr' : 'lf');
    p.roughness = Math.min(p.roughness, 0.05); p.envMapIntensity = 1.5;
  }
  if (bowl) {
    p.metalness = 1; p.roughness = 0.14; p.envMapIntensity = 1.4; p.color.multiplyScalar(0.92); p.userData.snBowl = true;
    const dash = step(abs(positionWorld.z), footprint().half.y.mul(0.5));
    liveNode(p, 'colorNode', mix(materialColor, vec3(0.006, 0.008, 0.011), dash));
    liveNode(p, 'metalnessNode', float(1).sub(dash));
    p.emissiveNode = (p.emissiveNode || vec3(0)).add(vec3(0.004, 0.02, 0.028).mul(dash));
  }
  if (pipe) { p.color.multiplyScalar(0.86); p.roughness = 0.3; p.metalness = 0; p.envMapIntensity = 1.2; p.userData.snPipe = true; }
  const tailBody = kind === 'tail' && !glass && !pipe && !m.transparent && m.color.r + m.color.g + m.color.b > 2.1 && QS.get('tailred') !== '0';
  if (tailBody) {
    const red = vec3(lampTail).mul(bowl ? 0.8 : 0.42);
    p.colorNode = p.map ? texture(p.map, uv()).rgb.mul(red) : red;
    if (!bowl) { p.roughness = 0.12; p.metalness = 0; p.envMapIntensity = 1.3; }
    p.userData.snTailBody = true;
  }
  if (kind === 'tail' && !glass && !pipe && !m.transparent && !m.normalMap && (tailBody || m.color.r > 0.5 && m.color.g < 0.35) && QS.get('optic') !== '0') {
    const q = positionLocal.mul(190), cell = fract(q).sub(0.5).mul(2), seen = saturate(float(1).sub(length(fwidth(q)).mul(0.9)));
    const tilt = cell.sub(normalLocal.mul(dot(cell, normalLocal))).mul(0.32).mul(seen);
    p.normalNode = transformNormalToView(normalize(normalLocal.add(tilt)));
    p.roughness = Math.min(p.roughness, 0.14);
  }
  p.userData.snLamp = {o: m.opacity, glass: !!glass};
  return p;
}
const reflMade = new WeakMap();
function reflectorOf(m) {
  if (reflMade.has(m)) return reflMade.get(m);
  const p = new THREE.MeshStandardMaterial({name: m.name, color: 0xd8dadc, metalness: 1, roughness: 0.12, envMapIntensity: 1.4, side: m.side});
  if (m.normalMap) { p.normalMap = m.normalMap; p.normalScale.copy(m.normalScale); }
  p.userData.snReflector = true;
  reflMade.set(m, p);
  return p;
}
const stripMade = new WeakMap();
function stripOf(m) {
  if (stripMade.has(m)) return stripMade.get(m);
  const p = new THREE.MeshStandardMaterial({name: m.name, color: 0xe4e6e8, metalness: 1, roughness: 0.1, envMapIntensity: 1.3, side: m.side});
  if (m.normalMap) { p.normalMap = m.normalMap; p.normalScale.copy(m.normalScale); }
  p.userData.snStrip = true;
  stripMade.set(m, p);
  return p;
}
const dashMade = new WeakMap();
function dashOf(m) {
  if (dashMade.has(m)) return dashMade.get(m);
  const p = new THREE.MeshStandardMaterial({name: 'dash_screen', color: 0x030406, emissive: 0x0b1a26, emissiveIntensity: 0.5, metalness: 0, roughness: 0.14, envMapIntensity: 0.7, side: m.side});
  dashMade.set(m, p);
  return p;
}
const isLamp = m => LAMP_MAT.test(m?.name || '');
const glows = m => !!m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b > 0.02 || !!m.emissiveMap || /light|lamp|bulb|emis/i.test(m.name || ''));

const FIN = {
  metallic: {metalness: 0.72, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.025},
  gloss: {metalness: 0.05, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.02},
  pearl: {metalness: 0.35, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.02},
  satin: {metalness: 0.1, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.4},
  matte: {metalness: 0.1, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.7}};
const hasLook = (o, m) => !!m?.userData?.mm && !!o.geometry?.attributes?.mmFin && !!o.geometry.attributes.color;
const coatedOf = o => {
  const g = o.geometry, a = g?.attributes?.mmFx;
  if (!a || QS.get('paintfin') === 'old') return false;
  if (g.userData.snCoat?.a !== a || g.userData.snCoat.v !== a.version) {
    let any = false;
    for (let i = 0; i < a.count && !any; i++) any = a.getX(i) >= 0;
    g.userData.snCoat = {a, v: a.version, any};
  }
  return g.userData.snCoat.any;
};
const lookMade = new WeakMap();
const carbonOf = Fn(([fz, P, N]) => {
  const A = abs(N);
  const C = select(A.x.greaterThan(A.y).and(A.x.greaterThan(A.z)), P.zy, select(A.y.greaterThan(A.z), P.xz, P.xy));
  const T = floor(fz.add(0.01));
  const Q = C.mul(select(fract(fz).greaterThan(0.25), select(T.greaterThan(1.5).and(T.lessThan(2.5)), float(56), float(70)), float(140))).toVar();
  const vis = float(1).sub(smoothstep(0.1, 0.28, max(length(dFdx(Q)), length(dFdy(Q)))));
  const I = floor(Q), F = fract(Q), sum = I.x.add(I.y);
  const M = select(T.greaterThan(1.5), mod(sum, 2), step(2, mod(sum, 4)));
  const tow = sin(select(M.greaterThan(0.5), F.x, F.y).mul(Math.PI));
  const weave = select(M.greaterThan(0.5), tow.mul(0.65).add(0.35), tow.mul(0.25).add(0.05));
  const h1 = (v, a, b) => fract(sin(dot(v, vec2(a, b))).mul(43758.5453));
  const G = Q.mul(0.3).toVar(), Ig = floor(G).toVar(), Fg = fract(G).toVar();
  const best = float(9).toVar(), next = float(9).toVar(), id = vec2(0).toVar();
  for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
    const cid = Ig.add(vec2(k, j)).toVar();
    const Pp = vec2(h1(cid, 127.1, 311.7), h1(cid, 269.5, 183.3)), an = h1(cid, 74.7, 173.3).mul(Math.PI).toVar();
    const dv = vec2(k, j).add(Pp).sub(Fg).toVar();
    const R = vec2(cos(an).mul(dv.x).add(sin(an).mul(dv.y)), cos(an).mul(dv.y).sub(sin(an).mul(dv.x)));
    const ds = length(R.mul(QS.get('forged') === 'old' ? vec2(0.8, 1.9) : vec2(0.5, 3.2))).toVar(), closer = ds.lessThan(best);
    next.assign(select(closer, best, min(next, ds)));
    id.assign(select(closer, cid, id));
    best.assign(min(best, ds));
  }
  const H = h1(id, 74.7, 173.3).mul(Math.PI), H2 = h1(id, 41.3, 289.1);
  const fib = sin(dot(G, vec2(cos(H), sin(H))).mul(55)).mul(0.2).add(0.8);
  const oldF = QS.get('forged') === 'old', H4 = oldF ? H2.mul(H2) : smoothstep(0.84, 0.97, H2).add(H2.mul(0.06));
  const forged = H4.mul(oldF ? 0.94 : 0.97).add(oldF ? 0.06 : 0.02).mul(fib).mul(smoothstep(0, 0.07, next.sub(best)).mul(0.65).add(0.35));
  const visF = oldF ? vis : float(1).sub(smoothstep(0.35, 0.9, max(length(dFdx(G)), length(dFdy(G)))));
  return select(T.greaterThan(2.5), mix(float(oldF ? 0.4 : 0.12), forged, visF), mix(float(0.4), weave, vis));
});
function lookOf(m, f, rgb) {
  const had = lookMade.get(m) || {};
  lookMade.set(m, had);
  let p = had[f];
  if (!p) {
    const mm = m.userData.mm, over = FIN[f] || null, phys = !!over || m.isMeshPhysicalMaterial || f === 'coated';
    p = had[f] = phys ? new THREE.MeshPhysicalNodeMaterial() : new THREE.MeshStandardNodeMaterial();
    p.name = m.name;
    for (const k of ['map', 'normalMap', 'aoMap', 'alphaMap', 'emissiveMap', 'roughnessMap', 'metalnessMap']) if (m[k]) p[k] = m[k];
    if (m.normalScale) p.normalScale.copy(m.normalScale);
    for (const k of ['roughness', 'metalness', 'opacity', 'alphaTest', 'side', 'transparent', 'emissiveIntensity', 'envMapIntensity', 'aoMapIntensity', 'depthWrite']) if (k in m) p[k] = m[k];
    if (phys) { p.clearcoat = m.clearcoat || 0; p.clearcoatRoughness = m.clearcoatRoughness || 0; }
    p.color.copy(m.color); if (m.emissive) p.emissive.copy(m.emissive);
    p.vertexColors = false;
    const fin = attribute('mmFin', 'vec3'), fx = attribute('mmFx', 'vec4'), spec = attribute('mmSpec', 'vec3');
    const tint = uniform(new THREE.Color(1, 1, 1)), tintOn = uniform(0);
    p.userData.snTint = {tint, tintOn};
    let col = mix(materialColor.mul(attribute('color', 'vec3')), tint, tintOn);
    if (mm.dec) {
      const dl = texture(mm.dec, attribute('mmUv', 'vec2').mul(vec2(mm.xf[0], mm.xf[1])).add(vec2(mm.xf[2], mm.xf[3])));
      col = mix(col, dl.rgb, dl.a.mul(step(0.5, attribute('mmDec', 'float'))));
    }
    const isC = step(0.5, fin.z), carb = carbonOf(fin.z, positionLocal, normalLocal).toVar();
    col = mix(col, mix(vec3(0.004), vec3(select(fin.z.greaterThan(2.9), float(QS.get('forged') === 'old' ? 0.11 : 0.2), float(0.055))), carb), isC);
    const ownR = select(fin.x.greaterThanEqual(0), fin.x, materialRoughness), ownM = select(fin.y.greaterThanEqual(0), fin.y, materialMetalness);
    const baseR = over ? mix(float(over.roughness), ownR, isC) : ownR, metal = over ? mix(float(over.metalness), ownM, isC) : ownM;
    p.roughnessNode = mix(baseR, clamp(baseR.add(float(0.4).sub(carb).mul(0.14)), 0.05, 1), isC);
    p.metalnessNode = metal;
    if (phys) {
      const coated = fx.x.greaterThanEqual(0);
      const ownC = select(coated, clamp(fx.x, 0, 1), materialClearcoat), ownCR = select(coated, clamp(fx.y, 0.025, 1), materialClearcoatRoughness);
      p.clearcoatNode = over ? mix(float(over.clearcoat), ownC, isC) : ownC;
      p.clearcoatRoughnessNode = over ? mix(float(over.clearcoatRoughness), ownCR, isC) : ownCR;
      if (QS.get('hot') !== '0' && !m.emissiveMap) liveNode(p, 'emissiveNode', vec3(p.emissive.r, p.emissive.g, p.emissive.b).mul(p.emissiveIntensity).add(hotOf(p.clearcoatNode, p.clearcoatRoughnessNode)));
    }
    if (!over) {
      const edge = pow(float(1).sub(saturate(dot(normalView, positionViewDirection))), 2.3), has = step(0, spec.x);
      const pearl = clamp(fx.w.mul(0.26).mul(edge), 0, 0.8).mul(has);
      col = mix(col, spec.mul(float(1).sub(metal.mul(0.5))), pearl);
      if (phys) p.specularColorNode = mix(vec3(1), spec, clamp(metal.mul(0.3).mul(has).add(pearl), 0, 1));
    }
    const traceBase = p.map ? uniform(p.color).mul(texture(p.map, uv()).rgb) : uniform(p.color);
    liveNode(p, 'colorNode', col, mix(traceBase.mul(attribute('color', 'vec3')), tint, tintOn));
    for (const key of ['roughnessNode', 'metalnessNode', 'clearcoatNode', 'clearcoatRoughnessNode', 'specularColorNode']) {
      const value = over?.[key.slice(0, -4)];
      if (p[key]) liveNode(p, key, p[key], typeof value === 'number' ? float(value) : null);
    }
    if (!m.normalMap) {
      const q = positionWorld.mul(flakeScale);
      const jitter = vec3(mx_cell_noise_float(q), mx_cell_noise_float(q.add(17.31)), mx_cell_noise_float(q.add(41.77))).sub(0.5).mul(2);
      const seen = max(saturate(float(1).sub(length(fwidth(q)).mul(1.4))), flakeKeep);
      const much = f === 'metallic' ? float(1) : over ? float(0) : step(0.5, fx.z).mul(fx.z.mul(0.3).add(0.5));
      liveNode(p, 'normalNode', normalize(normalView.add(jitter.mul(flakeAmount).mul(seen).mul(much).mul(float(1).sub(isC)))));
    }
  }
  for (const [key, pair] of Object.entries(p.userData.snLive || {})) {
    const node = pair[S.photo ? 1 : 0];
    if (p[key] !== node) { p[key] = node; p.needsUpdate = true; }
  }
  const T = p.userData.snTint;
  if (rgb) { T.tint.value.copy(rgb); T.tintOn.value = 1; } else T.tintOn.value = 0;
  return p;
}
function printOf(m) {
  if (m.userData.snPrint) return m.userData.snPrint;
  const P = m.userData.mmPr, p = m.userData.snPrint = new THREE.MeshStandardNodeMaterial();
  p.name = 'mm_print';
  p.roughness = m.roughness; p.metalness = m.metalness; p.side = m.side;
  p.transparent = true; p.depthWrite = false; p.polygonOffset = true; p.polygonOffsetFactor = -2; p.polygonOffsetUnits = -2;
  if (!P.tex) { p.opacityNode = float(0); return p; }
  const e = P.xf, uvp = attribute('mmPrUv', 'vec2');
  const q = mat3(e[0], e[1], e[2], e[3], e[4], e[5], e[6], e[7], e[8]).mul(vec3(uvp, 1)).xy;
  const inside = step(0, q.x).mul(step(q.x, 0.999999)).mul(step(0, q.y)).mul(step(q.y, 0.999999));
  const px = texture(P.tex, q);
  if (P.kind) { p.colorNode = px.rgb; p.opacityNode = px.a.mul(inside); }
  else {
    const t = P.tints, m1 = px.r.mul(t[0][3]), m2 = px.g.mul(t[1][3]), m3 = px.b.mul(t[2][3]);
    const n1 = float(1).sub(m1), n2 = float(1).sub(m2), n3 = float(1).sub(m3), al = float(1).sub(n1.mul(n2).mul(n3));
    const co = vec3(...t[0].slice(0, 3)).mul(m1).mul(n2).mul(n3).add(vec3(...t[1].slice(0, 3)).mul(m2).mul(n3)).add(vec3(...t[2].slice(0, 3)).mul(m3));
    p.colorNode = co.div(max(al, 0.0001)); p.opacityNode = al.mul(inside);
  }
  p.alphaTest = 0.004;
  return p;
}
const isPaint = m => /#paint$|^paint_P/i.test(m?.name || '');

function applyPaint() {
  if (!S.car) return;
  const rgb = $('sn-recolour').checked ? new THREE.Color($('sn-colour').value) : null;
  for (const r of [S.car.root, S.orig?.root]) r?.traverse(o => {
    const orig = o.userData.snOrig;
    if (!o.isMesh || !orig) return;
    const mats = orig.map(m => (m && hasLook(o, m) ? lookOf(m, isPaint(m) ? S.finish : coatedOf(o) ? 'coated' : 'file', isPaint(m) ? rgb : null) : m && isPaint(m) ? finishOf(m, S.finish, rgb) : m)).map(m => (m === null || m === undefined ? m : shadeIt(m)));
    o.material = Array.isArray(o.material) ? mats : mats[0];
  });
  if (S.photo && ptReady) pt.updateMaterials();
  poke();
}

const PANE_ENV = +(QS.get('paneenv') || 0.75);
const paneShut = kind => +(QS.get('glass') || SHADED[kind] || SHADED_ANY);
const glassMade = new WeakMap();
function glassOf(m, pane, kind = null) {
  const made = glassMade.get(m) || {}, key = (pane ? 'p' : 'l') + (kind || '');
  if (made[key]) return made[key];
  const p = pane && PANE_ENV < 1 ? new THREE.MeshPhysicalNodeMaterial({specularIntensity: PANE_ENV}) : new THREE.MeshStandardNodeMaterial();
  p.name = m.name;
  if (!pane) for (const k of ['map', 'normalMap', 'alphaMap']) if (m[k]) p[k] = m[k];
  if (p.map) p.color.copy(m.color); else p.color.set(0x0a0d10);
  Object.assign(p, {roughness: 0.03, metalness: 0, transparent: true, depthWrite: false, side: m.side, envMapIntensity: pane ? 0.7 : 1.5});
  stage.glassEnv ||= pmremTexture(envRT.texture, roomDir(reflectVector), float(0.03));
  const face = saturate(dot(normalView, positionViewDirection));
  const fres = pow(float(1).sub(face), 5).mul(0.96).add(0.04);
  const shine = dot(stage.glassEnv.rgb, vec3(0.3333)).mul(fres).mul(3);
  const lens = p.map && QS.get('lensfix') !== '0';
  if (lens) {
    const t = texture(p.map, uv().mul(p.map.repeat).add(p.map.offset));
    p.colorNode = vec3(dot(t.rgb, vec3(0.3333))).mul(0.12);
  }
  const film = kind ? filmClear[kind] : float(1), lens0 = Math.min(Math.max(m.opacity, 0.2), 0.5);
  const paneClear = mix(float(0.004), float(1 - paneShut(kind)), shadeU.on).mul(film).mul(film);
  const base = lens ? float(1).sub(float(1).sub(texture(p.map, uv().mul(p.map.repeat).add(p.map.offset)).a.mul(Math.min(m.opacity, 1)).mul(0.2)).mul(film))
    : p.map ? float(1).sub(float(1 - lens0).mul(film)) : mix(float(1), QS.get('pane') === 'old' ? float(0.5) : float(1).sub(paneClear), face);
  liveNode(p, 'opacityNode', saturate(max(base, shine)).mul(float(1).sub(cabinU.mul(0.82))), base);
  p.userData.snGlass = true; p.userData.snPane = !!pane;
  filmOn(p, kind);
  made[key] = p; glassMade.set(m, made);
  return p;
}
const bucketMade = new WeakMap();
function bucketOf(m) {
  if (bucketMade.has(m)) return bucketMade.get(m);
  const p = m.clone();
  Object.assign(p, {metalness: 1, roughness: 0.16, envMapIntensity: 1.3});
  p.color.multiplyScalar(0.9);
  p.userData = {...p.userData}; delete p.userData.mm;
  bucketMade.set(m, p);
  return p;
}
const topMade = new WeakMap(), topGeo = new WeakMap();
function canvasOf(m) {
  if (topMade.has(m)) return topMade.get(m);
  const p = new THREE.MeshPhysicalNodeMaterial();
  Object.assign(p, {name: (m.name || '') + '#softtop', side: m.side, vertexColors: false, roughness: 0.97, metalness: 0, envMapIntensity: 0.3, specularIntensity: 0.25,
    sheen: 0.55, sheenRoughness: 0.75});
  p.sheenColor.setRGB(0.22, 0.22, 0.23);
  p.color.copy(m.color);
  const q = positionLocal.mul(1500), weave = sin(q.x.add(q.y)).mul(sin(q.z.sub(q.y)));
  const seen = saturate(float(1).sub(length(fwidth(q)).mul(0.3)));
  const cloth = mx_noise_float(positionLocal.mul(38)).mul(0.07);
  const own = attribute('color', 'vec3'), c = vec3(p.color.r, p.color.g, p.color.b).mul(0.75);
  liveNode(p, 'colorNode', own.mul(c).mul(float(0.86).add(weave.mul(seen).mul(0.14)).add(cloth)), own.mul(c));
  p.userData.snTop = true;
  topMade.set(m, p);
  return p;
}
function toItsEnd({position: P, color: C}, M, roof, rest, belt, far, dir) {
  const v = [0, 1, 2].map(() => new THREE.Vector3()), n = new THREE.Vector3(), e = new THREE.Vector3(), open = new Map(), todo = [];
  const read = (I, t) => {
    v.forEach((q, k) => q.fromBufferAttribute(P, I[t + k]).applyMatrix4(M));
    if (Math.max(...v.map(q => q.z * dir)) < far * dir - 0.4 || Math.min(...v.map(q => q.y)) < belt - 0.03) return null;
    const at = v.map(q => [q.x, q.y, q.z].map(x => Math.round(x * 5000)).join());
    n.subVectors(v[1], v[0]).cross(e.subVectors(v[2], v[0]));
    return n.lengthSq() > 1e-14 ? {t, n: n.normalize().toArray(), c: C ? C.getX(I[t]) : 0, edges: [0, 1, 2].map(k => [at[k], at[(k + 1) % 3]].sort().join('|'))} : null;
  };
  for (let t = 0; t < rest.length; t += 3) { const r = read(rest, t); if (r) for (const k of r.edges) open.has(k) ? open.get(k).push(r) : open.set(k, [r]); }
  for (let t = 0; t < roof.length; t += 3) { const r = read(roof, t); if (r) todo.push(r); }
  const took = new Set();
  while (todo.length) {
    const r = todo.pop();
    for (const k of r.edges) for (const q of open.get(k) || []) if (!took.has(q.t) && Math.abs(q.c - r.c) < 0.02 && q.n[0] * r.n[0] + q.n[1] * r.n[1] + q.n[2] * r.n[2] > 0.85) { took.add(q.t); todo.push(q); }
  }
  if (!took.size) return;
  const left = [];
  for (let t = 0; t < rest.length; t += 3) (took.has(t) ? roof : left).push(rest[t], rest[t + 1], rest[t + 2]);
  rest.length = 0;
  for (const i of left) rest.push(i);
}
function softTop(root, QS_off) {
  if (QS_off) return 0;
  const box = new THREE.Box3(), v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const sides = new THREE.Box3(), front = new THREE.Box3(), rear = new THREE.Box3();
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), M = new THREE.Matrix4(), list = [];
  root.traverse(o => { if (o.isMesh) list.push(o); });
  const local = o => { o.geometry.boundingBox || o.geometry.computeBoundingBox(); return box.copy(o.geometry.boundingBox).applyMatrix4(M.multiplyMatrices(inv, o.matrixWorld)); };
  for (const o of list) {
    const k = placeOf(o.name);
    if (k === 'fs' || k === 'rs') sides.union(local(o)); else if (k === 'ws') front.union(local(o)); else if (k === 'rw') rear.union(local(o));
  }
  if (sides.isEmpty() || front.isEmpty()) return 0;
  const belt = sides.min.y + (sides.max.y - sides.min.y) * 0.12, mid = (front.min.z + front.max.z) / 2, back = rear.isEmpty() ? null : (rear.min.z + rear.max.z) / 2;
  const dir = Math.sign(((back ?? (sides.min.z + sides.max.z) / 2) - mid)) || 1, far = back ?? (dir > 0 ? sides.max.z : sides.min.z);
  const z0 = Math.min(mid, far), z1 = Math.max(mid, far);
  let done = 0;
  for (const o of list) {
    if (Array.isArray(o.material) || o.name.includes('@') || o.geometry.groups.length || !o.geometry.index) continue;
    const m = o.material;
    if (!m || m.name !== 'other' || m.transparent || m.alphaTest > 0 || m.userData.snGlass || m.userData.snLamp) continue;
    let g2 = topGeo.get(o.geometry);
    if (g2 === undefined) {
      const g = o.geometry, P = g.attributes.position, I = g.index, n = I.count / 3, roof = [], rest = [];
      M.multiplyMatrices(inv, o.matrixWorld);
      let area = 0;
      for (let t = 0; t < n; t++) {
        const i = I.getX(t * 3), j = I.getX(t * 3 + 1), k = I.getX(t * 3 + 2);
        a.fromBufferAttribute(P, i).applyMatrix4(M); b.fromBufferAttribute(P, j).applyMatrix4(M); c.fromBufferAttribute(P, k).applyMatrix4(M);
        const y = (a.y + b.y + c.y) / 3, z = (a.z + b.z + c.z) / 3;
        if (y > belt && z > z0 && z < z1) { roof.push(i, j, k); area += v.subVectors(b, a).cross(c.sub(a)).length() / 2; } else rest.push(i, j, k);
      }
      g2 = null;
      if (area > 1.2 && roof.length) {
        toItsEnd(g.attributes, M, roof, rest, belt, far, dir);
        g2 = new THREE.BufferGeometry();
        for (const [k, at] of Object.entries(g.attributes)) g2.setAttribute(k, at);
        g2.setIndex(rest.concat(roof));
        g2.addGroup(0, rest.length, 0); g2.addGroup(rest.length, roof.length, 1);
        g2.boundingBox = g.boundingBox; g2.boundingSphere = g.boundingSphere;
        g2.userData.snArea = area;
      }
      topGeo.set(o.geometry, g2);
    }
    if (!g2) continue;
    o.geometry = g2;
    o.material = [m, canvasOf(m)];
    done++;
  }
  return done;
}
const rubberMade = new WeakMap();
function rubberOf(m, o, wheelRad) {
  if (m.map || m.metalness > 0.2 || m.roughness < 0.7 || m.vertexColors || m.color.r + m.color.g + m.color.b < 2.4) return m;
  if (o.geometry.boundingSphere.radius < wheelRad * 0.97) return m;
  if (rubberMade.has(m)) return rubberMade.get(m);
  const p = m.clone();
  p.color.set(0x262628); p.roughness = 0.82; p.envMapIntensity = 0.8; p.userData.snRubber = true;
  rubberMade.set(m, p);
  return p;
}

const meshMade = new WeakMap();
function meshOf(m) {
  if (meshMade.has(m)) return meshMade.get(m);
  const p = new THREE.MeshPhysicalNodeMaterial(), t = m.normalMap, rep = new THREE.Vector2(Math.abs(t.repeat.x) || 1, Math.abs(t.repeat.y) || 1);
  Object.assign(p, {name: m.name, side: m.side, vertexColors: m.vertexColors, normalMap: t, alphaTest: m.alphaTest, metalness: 0, roughness: 0.45, envMapIntensity: 1});
  p.color.copy(m.color); p.normalScale.copy(m.normalScale).multiplyScalar(1.6);
  Object.assign(p.userData, m.userData);
  const tuv = uv().mul(vec2(t.repeat.x, t.repeat.y)).add(vec2(t.offset.x, t.offset.y));
  const tilt = (x, y) => length(texture(t, tuv.add(vec2(x, y))).xy.sub(0.5));
  const near = smoothstep(0.03, 0.09, max(max(tilt(0, 0), max(tilt(0.022, 0), tilt(-0.022, 0))), max(tilt(0, 0.022), tilt(0, -0.022))));
  const wire = mix(near, float(0.4), smoothstep(0.1, 0.4, length(fwidth(uv().mul(vec2(rep.x, rep.y))))));
  const col = w => uniform(p.color).mul(mix(float(0.015), float(1.25), w)), ro = w => mix(float(1), float(0.45), w);
  liveNode(p, 'colorNode', col(wire), col(near));
  liveNode(p, 'roughnessNode', ro(wire), ro(near));
  liveNode(p, 'specularIntensityNode', wire, near);
  meshMade.set(m, p);
  return p;
}

const trimMade = new WeakMap();
function trimOf(m) {
  if (trimMade.has(m)) return trimMade.get(m);
  const p = new THREE.MeshPhysicalMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(p, m);
  Object.assign(p, {roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.3, envMapIntensity: 1});
  p.color.multiplyScalar(0.3);
  trimMade.set(m, p);
  return p;
}
const cabinMade = new WeakMap();
function cabinOf(m) {
  if (cabinMade.has(m)) return cabinMade.get(m);
  const p = new THREE.MeshPhysicalNodeMaterial();
  Object.assign(p, {name: m.name, side: m.side, vertexColors: false, envMapIntensity: 1, sheen: 0.15, sheenRoughness: 0.5});
  p.sheenColor.set(0x8c8c94);
  const vc = attribute('color', 'vec3'), lum = dot(vc, vec3(0.299, 0.587, 0.114));
  const metal = smoothstep(0.34, 0.5, lum);
  p.colorNode = vec3(m.color.r, m.color.g, m.color.b).mul(vc).mul(mix(float(1.15), float(0.9), metal)).add(float(0.006));
  p.metalnessNode = metal.mul(0.92);
  const q = positionWorld.mul(760);
  const far = smoothstep(0.15, 0.45, length(positionWorld.sub(cameraPosition)));
  p.roughnessNode = mix(float(0.6).add(mx_cell_noise_float(q.mul(0.45)).mul(0.16).mul(far)), float(0.3), metal);
  const jitter = vec3(mx_cell_noise_float(q), mx_cell_noise_float(q.add(17.31)), mx_cell_noise_float(q.add(41.77))).sub(0.5).mul(2);
  const seen = saturate(float(1).sub(length(fwidth(q)).mul(1.1)));
  if (m.normalMap) { p.normalMap = m.normalMap; p.normalScale.copy(m.normalScale).multiplyScalar(1.7); }
  else liveNode(p, 'normalNode', normalize(normalView.add(jitter.mul(0.13).mul(seen).mul(far).mul(float(1).sub(metal)))), null);
  cabinMade.set(m, p);
  return p;
}
const shaderOf = m => (/_([0-9a-f]{8})(#|$)/i.exec(m?.name || '') || [])[1];

const upright = new WeakSet();
function straighten(root) {
  if (QS.get('lean') === 'file') return 0;
  let mended = 0;
  root.traverse(o => {
    const g = o.isMesh ? o.geometry : null, P = g?.attributes.position, N = g?.attributes.normal, I = g?.index?.array;
    if (!P || !N || !I || upright.has(N) || [].concat(o.material).some(m => m?.alphaTest > 0)) return;
    upright.add(N);
    const n = P.count, X = new Float32Array(n * 3), sum = new Float32Array(n * 3), all = new Float32Array(n), deg = new Uint16Array(n), off = [];
    for (let i = 0; i < n; i++) { X[i * 3] = P.getX(i); X[i * 3 + 1] = P.getY(i); X[i * 3 + 2] = P.getZ(i); }
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z);
      if (!(l > 1e-12)) continue;
      for (const k of [a, b, c]) { sum[k] += x; sum[k + 1] += y; sum[k + 2] += z; all[k / 3] += l; deg[k / 3]++; }
    }
    for (let i = 0; i < n; i++) {
      if (deg[i] < 3) continue;
      const x = sum[i * 3], y = sum[i * 3 + 1], z = sum[i * 3 + 2], l = Math.sqrt(x * x + y * y + z * z);
      if (l > all[i] * 0.95 && N.getX(i) * x + N.getY(i) * y + N.getZ(i) * z < l * 0.5) off.push(i);
    }
    if (!off.length || off.length > n * 0.05 + 2) return;
    for (const i of off) { const x = sum[i * 3], y = sum[i * 3 + 1], z = sum[i * 3 + 2], l = Math.sqrt(x * x + y * y + z * z); N.setXYZ(i, x / l, y / l, z / l); }
    N.needsUpdate = true;
    mended += off.length;
  });
  return mended;
}

function flaps(root) {
  if (QS.get('flap') === '0') return 0;
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), M = new THREE.Matrix4(), v = new THREE.Vector3();
  const paints = [];
  root.traverse(o => { if (o.isMesh && !Array.isArray(o.material) && isPaint(o.material) && o.geometry.attributes.position) paints.push(o); });
  if (!paints.length) return 0;
  const pts = o => {
    M.multiplyMatrices(inv, o.matrixWorld);
    const P = o.geometry.attributes.position, out = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z; }
    return out;
  };
  let made = 0, paintPts = null;
  root.traverse(o => {
    if (!o.isMesh || Array.isArray(o.material) || o.userData.snFlap) return;
    const m = o.material, n = (o.name || '').toLowerCase();
    if (!m || isPaint(m) || m.transparent || m.alphaTest || (m.metalness ?? 0) > 0.5 || m.userData?.snLamp) return;
    const loose = !/bodyshell|petrol|fuel|filler|gas_?cap/.test(n);
    if (/glass|light|lamp|window|badge|grille|plate/.test(n)) return;
    const g = o.geometry, P = g.attributes.position, F = g.attributes.mmFin;
    if (!P || P.count > (loose ? 60 : 600)) return;
    const cap = loose && /@/.test(n) && !!F && [...Array(F.count).keys()].every(i => F.getX(i) < 0);
    if (loose && !cap && /@/.test(n)) return;
    const X = pts(o), I = g.index ? g.index.array : null, tris = I ? I.length / 3 : P.count / 3;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), N = new THREE.Vector3(), box = new THREE.Box3();
    let area = 0;
    for (let t = 0; t < tris; t++) {
      const k = [0, 1, 2].map(j => (I ? I[t * 3 + j] : t * 3 + j) * 3);
      a.fromArray(X, k[0]); b.fromArray(X, k[1]); c.fromArray(X, k[2]);
      box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
      const cr = b.clone().sub(a).cross(c.clone().sub(a));
      area += cr.length() / 2; N.add(cr);
    }
    const sz = box.getSize(new THREE.Vector3()), dims = [sz.y, sz.z].sort((p, q) => p - q);
    N.normalize();
    if (cap ? area > 0.05 : area < 0.01 || area > 0.09 || Math.abs(N.x) < 0.6 || sz.x > 0.16 || dims[0] < 0.05 || dims[1] > 0.47 || dims[1] / dims[0] > 3) return;
    paintPts ||= paints.map(p => ({o: p, X: pts(p)}));
    let best = null, bd = Infinity;
    for (const p of paintPts) for (let i = 0; i < p.X.length; i += 3) {
      if (p.X[i] < box.min.x - 0.05 || p.X[i] > box.max.x + 0.05 || p.X[i + 1] < box.min.y - 0.05 || p.X[i + 1] > box.max.y + 0.05 || p.X[i + 2] < box.min.z - 0.05 || p.X[i + 2] > box.max.z + 0.05) continue;
      for (let j = 0; j < X.length; j += 3) {
        const d = (p.X[i] - X[j]) ** 2 + (p.X[i + 1] - X[j + 1]) ** 2 + (p.X[i + 2] - X[j + 2]) ** 2;
        if (d < bd) { bd = d; best = p; }
      }
    }
    if (!best || bd > 0.025 ** 2) return;
    if (loose) {
      let on = 0;
      for (let j = 0; j < X.length; j += 3) if (paintPts.some(p => { for (let i = 0; i < p.X.length; i += 3) if (Math.abs(p.X[i] - X[j]) < 0.002 && Math.abs(p.X[i + 1] - X[j + 1]) < 0.002 && Math.abs(p.X[i + 2] - X[j + 2]) < 0.002) return true; return false; })) on++;
      if (on * 3 < X.length / 3 * (cap ? 3 : 2)) return;
    }
    const src = best.o.geometry, keys = ['color', 'mmFin', 'mmDec', 'mmUv', 'mmFx', 'mmSpec'].filter(k => src.attributes[k]);
    if (keys.length) {
      const near = new Int32Array(P.count);
      for (let i = 0; i < P.count; i++) {
        let bi = 0, bdi = Infinity;
        for (let j = 0; j < best.X.length; j += 3) { const d = (best.X[j] - X[i * 3]) ** 2 + (best.X[j + 1] - X[i * 3 + 1]) ** 2 + (best.X[j + 2] - X[i * 3 + 2]) ** 2; if (d < bdi) { bdi = d; bi = j / 3; } }
        near[i] = bi;
      }
      const geo = g.clone();
      for (const k of keys) {
        const S = src.attributes[k];
        let out = geo.attributes[k];
        if (!out || out.itemSize !== S.itemSize) { out = new THREE.BufferAttribute(new Float32Array(P.count * S.itemSize), S.itemSize); geo.setAttribute(k, out); }
        for (let i = 0; i < P.count; i++) for (let cpt = 0; cpt < S.itemSize; cpt++) out.setComponent(i, cpt, S.getComponent(near[i], cpt));
        if (out.isInterleavedBufferAttribute) out.data.needsUpdate = true; else out.needsUpdate = true;
      }
      o.geometry = geo;
    }
    o.material = best.o.material;
    o.userData.snFlap = true;
    made++;
  });
  return made;
}

function prepModel(root) {
  let paints = 0, wheelRad = 0;
  const wiped = [];
  root.traverse(o => { if (o.isMesh && /@windscreen/i.test(o.name) && [].concat(o.material).every(m => m?.transparent && m.name === 'other')) wiped.push(o); });
  for (const o of wiped) o.removeFromParent();
  const all = new THREE.Box3().setFromObject(root), H = all.max.y - all.min.y, W = all.max.x - all.min.x, L = all.max.z - all.min.z, pb = new THREE.Box3();
  const pane = o => {
    const n = (o.name || '').toLowerCase();
    if (/window|windscreen|windshield|screen_[fr]/.test(n)) return true;
    if (/light|lamp|indicator|mirror/.test(n)) return false;
    pb.setFromObject(o);
    return (pb.min.y + pb.max.y) / 2 - all.min.y > H * 0.7 && (pb.max.x - pb.min.x > W * 0.5 || pb.max.z - pb.min.z > L * 0.22);
  };
  const onDash = o => {
    pb.setFromObject(o);
    const x = (pb.min.x + pb.max.x - all.min.x - all.max.x) / 2, y = (pb.min.y + pb.max.y) / 2 - all.min.y, z = (pb.min.z + pb.max.z - all.min.z - all.max.z) / 2;
    return Math.abs(x) < W * 0.4 && z < 0 && z > L * -0.26 && y > H * 0.35 && y < H * 0.95 && Math.max(pb.max.x - pb.min.x, pb.max.z - pb.min.z) < W * 0.4;
  };
  root.traverse(o => { if (o.isMesh && /wheel_[lr][fmr]/i.test(o.name + ' ' + (o.parent?.name || ''))) { o.geometry.boundingSphere || o.geometry.computeBoundingSphere(); wheelRad = Math.max(wheelRad, o.geometry.boundingSphere.radius); } });
  root.userData.snSoftTop = softTop(root, QS.get('top') === '0');
  root.userData.snFlaps = flaps(root);
  const lacquer = new Set();
  root.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (isPaint(m) && shaderOf(m)) lacquer.add(shaderOf(m)); });
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    if (o.geometry?.attributes?.tangent && QS.get('tangents') !== 'file') o.geometry.deleteAttribute('tangent');
    const list = [].concat(o.material), kind = lampKind(o.name), lens = !!kind && /_glass/i.test(o.name || '');
    for (let i = 0; i < list.length; i++) {
      let m = list[i];
      if (!m) continue;
      if (m.userData.snTop) continue;
      if (m.userData.mmPr) { m = list[i] = printOf(m); m.userData.snIsPrint = true; o.castShadow = false; o.material = Array.isArray(o.material) ? list : m; }
      if (hasLook(o, m)) root.userData.snLook = true;
      if (m.userData.snLamp) o.userData.snLamps = true;
      else if (!kind && isLamp(m) && bare(m.map) && bare(m.emissiveMap) && !m.transparent && m.color.r + m.color.g + m.color.b > 2.4 && onDash(o) && QS.get('dash') !== '0') { m = list[i] = dashOf(m); o.material = Array.isArray(o.material) ? list : m; }
      else if (/headlightcase/i.test(o.name || '') && m.map && !m.transparent && (m.metalness ?? 0) < 0.2 && QS.get('blade') !== '0' && flatPic(m.map)) { m = list[i] = lampOf(m, 'head', false, true); o.userData.snLamps = true; }
      else if (kind !== 'none' && (m.emissive || kind) && (isLamp(m) || (kind && (lens || glows(m))))) { m = list[i] = lampOf(m, kind, lens); o.userData.snLamps = true; }
      else if (!kind && m.map && !m.transparent && !m.alphaTest && !isLamp(m) && !isPaint(m) && /^other$/i.test(m.name || '') && m.color.r + m.color.g + m.color.b > 2.7 && /bumper|trim|strip|chrome|moulding/i.test(o.name || '') && flatPic(m.map) && QS.get('strip') !== '0') m = list[i] = stripOf(m);
      else if (kind === 'none' && !lens && /reversinglight|foglight/i.test(o.name || '') && !m.transparent && !m.alphaTest && !m.map && !isLamp(m) && (m.metalness ?? 0) < 0.2 && m.color.r + m.color.g + m.color.b < 2.4 && QS.get('reflector') !== '0') m = list[i] = reflectorOf(m);
      if (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.05) m.emissiveIntensity = kind || /light|lamp|indicator|reflect|neon/i.test(o.name || '') ? Math.max(m.emissiveIntensity || 1, 3) : Math.min(m.emissiveIntensity || 1, 1.2);
      if (isPaint(m)) paints++;
      else if (m.alphaTest > 0 && !m.map && m.normalMap && !m.userData.snLamp && m.isMeshStandardMaterial && !m.isNodeMaterial && QS.get('mesh') !== '0') { m = list[i] = meshOf(m); o.material = Array.isArray(o.material) ? list : m; }
      else if (/headlight|taillight|tail_light|drlight|brakelight/i.test(o.name || '') && !m.transparent && !m.alphaTest && !m.map && !m.userData.snLamp && m.metalness < 0.2 && m.isMeshStandardMaterial && !m.isNodeMaterial && QS.get('bucket') !== '0') m = list[i] = bucketOf(m);
      else if (m.transparent && (m.opacity <= 0.5 || /^(ws|fs|rs|rw)$/.test(placeOf(o.name) || '') || (placeOf(o.name) && /^(glass|lamp_lens)$/.test(m.name))) && !m.userData.snLamp && !m.userData.snIsPrint) m = list[i] = glassOf(m, pane(o), placeOf(o.name));
      else if (m.transparent && m.opacity < 0.95) { m.depthWrite = false; m.envMapIntensity = 1.3; }
      else if (lacquer.has(shaderOf(m)) && (o.userData.snBeside ?? o.parent?.children.some(c => c.isMesh && [].concat(c.material).some(isPaint))) && !m.transparent && !m.alphaTest && m.metalness < 0.2 && m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial && QS.get('trim') !== '0') m = list[i] = trimOf(m);
      else if (lacquer.has(shaderOf(m)) && m.vertexColors && o.geometry.attributes.color && !m.map && !m.transparent && !m.alphaTest && m.metalness < 0.2 && m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial && !m.isNodeMaterial && QS.get('cabin') !== '0') m = list[i] = cabinOf(m);
      else if (wheelRad && /wheel_[lr][fmr]/i.test(o.name + ' ' + (o.parent?.name || ''))) m = list[i] = rubberOf(m, o, wheelRad);
    }
    o.userData.snOrig = list;
    o.material = Array.isArray(o.material) ? list : list[0];
    if (list.some(m => m?.userData.snGlass)) o.castShadow = false;
  });
  filmTints();
  return paints;
}

function wheelsOf(root, size) {
  const out = {}, b = new THREE.Box3(), tires = [], at = V3();
  root.traverse(o => { if (o.isMesh && /(^|\s)tyre_/i.test(o.name)) { const t = new THREE.Box3().setFromObject(o, true); if (t.min.y < 0.12) tires.push(t); } });
  for (const c of ['lf', 'rf', 'lr', 'rr']) {
    b.makeEmpty();
    root.traverse(o => { if (o.isMesh && new RegExp('wheel_' + c + '(?:geom|[^a-z]|$)', 'i').test(o.name + ' ' + (o.parent?.name || ''))) b.expandByObject(o, true); });
    if (b.isEmpty()) for (const t of tires) { t.getCenter(at); if ((at.x < 0) === (c[0] === 'l') && (at.z < 0) === (c[1] === 'f')) b.union(t); }
    out[c] = b.isEmpty() ? V3((c[0] === 'l' ? -1 : 1) * size.x * 0.44, Math.min(0.36, size.y * 0.26), (c[1] === 'f' ? -1 : 1) * size.z * 0.3)
      : b.getCenter(V3());
  }
  return out;
}

async function reveal(root) {
  const list = [];
  root.traverse(o => { if (o.isMesh && o.visible) { o.visible = false; list.push(o); } });
  let step = Math.max(6, Math.ceil(list.length / 40)), base = 40;
  const hold = QS.get('hold') === '1', grow = QS.get('reveal') !== 'old';
  if (grow && !hold) { const t = performance.now(); poke(2); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); base = Math.max(20, (performance.now() - t) * 1.5 + 8); }
  for (let i = 0; i < list.length;) {
    for (const o of list.slice(i, i + step)) o.visible = true;
    i += step;
    msg('Building the model… ' + Math.round(Math.min(1, i / list.length) * 100) + '%');
    if (!hold) {
      const t = performance.now();
      poke(4); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
      if (grow && performance.now() - t < base) step *= 3;
    }
  }
  return list.length;
}

async function showModel(buffer, kind, label) {
  const t0 = performance.now();
  msg('Loading the model…');
  const gltf = await readModel(buffer);
  return placeModel(buffer, gltf, kind, label, performance.now()-t0);
}
function readModel(buffer) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader.parseAsync(buffer, './');
}
async function placeModel(buffer, gltf, kind, label, elapsed) {
  if (kind === 'car') S.carGlb = buffer;
  await stand(gltf.scene, kind, label, {how: `${(buffer.byteLength / 1048576).toFixed(0)} MB file, read ${(elapsed / 1000).toFixed(1)} s`});
}

function drop(m) {
  if (!m) return;
  subjects.remove(m.root);
  m.root.traverse(o => {
    if (!o.isMesh) return;
    if (!m.used) o.geometry.dispose();
    for (const x of new Set([].concat(o.material, o.userData.snOrig || []))) {
      x?.dispose?.();
      const fins = x && made.get(x);
      if (fins) { for (const k in fins) fins[k].dispose(); made.delete(x); }
    }
  });
}

const PRECOMPILE_MS = 8000;
const ASYNC_MS = 60000;
const pipes = {got: null, mine: null, quads: false, wait: 0, done: Promise.resolve(), resize: false};
function asyncPipes() {
  const be = renderer?.backend;
  if (!be?.isWebGPUBackend || QS.get('async') === '0' || S.photo || S.exporting) return false;
  if (!be._snAsync) {
    const orig = be.createRenderPipeline.bind(be);
    const ours = ro => pipes.mine?.has(ro.object) || (pipes.quads && ro.object?.isQuadMesh && ro.object !== pipeline?._quadMesh);
    be.createRenderPipeline = (ro, promises) => orig(ro, promises || (pipes.got && ours(ro) ? pipes.got : null));
    be._snAsync = true;
  }
  return true;
}
function restartAA() { for (const x of S.fxChain || []) if (x?.isTRAANode || x?.isTAAUNode) x._historyRenderTarget?.setSize(1, 1); }
let offscreen = null;
let builtMats = new WeakSet();
async function settled() { while (pipes.wait || S.standing) await (pipes.wait ? pipes.done : new Promise(r => setTimeout(r, 30))); }
async function buildAlongside(root, say0 = 'Building the model…') {
  const list = [], t0 = performance.now(), culled = [];
  if (root !== scene) {
    let fresh = false;
    root.traverseVisible(x => { if (x.isMesh) for (const m of [].concat(x.material)) if (m && !builtMats.has(m)) fresh = true; });
    if (!fresh) return 0;
  }
  if (root === scene) builtMats = new WeakSet();
  const mine = new WeakSet();
  root.traverse(x => { mine.add(x); if (x.isMesh && x.frustumCulled) { x.frustumCulled = false; culled.push(x); } });
  const fresh = [];
  if (root !== scene && QS.get('steps') !== '0') root.traverseVisible(x => { if (x.isMesh && x.layers.mask && [].concat(x.material).some(m => m && !builtMats.has(m))) fresh.push([x, x.layers.mask]); });
  const drawOnce = () => {
    const rt = renderer.getRenderTarget(), nf = renderer._nodes?.nodeFrame;
    pipes.got = list; pipes.mine = mine; pipes.quads = root === scene && QS.get('asyncfx') !== '0';
    offscreen ||= new THREE.RenderTarget(4, 4);
    renderer.setRenderTarget(offscreen);
    if (nf) nf.frameId++;
    try { draw(); } finally { renderer.setRenderTarget(rt); pipes.got = pipes.mine = null; pipes.quads = false; }
  };
  try {
    if (fresh.length > 12) {
      pipes.wait++;
      const was = pipes.done; let free;
      pipes.done = Promise.all([was, new Promise(r => { free = r; })]).then(() => {});
      try {
        for (const [x] of fresh) x.layers.mask = 0;
        for (let i = 0, n = 4; i < fresh.length;) {
          const t = performance.now(), part = fresh.slice(i, i + n);
          for (const [x, mask] of part) x.layers.mask = mask;
          drawOnce();
          i += part.length;
          n = Math.max(2, Math.min(40, Math.round(part.length * 32 / Math.max(4, performance.now() - t))));
          await new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
        }
      } finally { for (const [x, mask] of fresh) x.layers.mask = mask; pipes.wait--; free(); }
    }
    else drawOnce();
    root.traverseVisible(x => { if (x.isMesh) for (const m of [].concat(x.material)) if (m) builtMats.add(m); });
  }
  catch (e) { console.warn('Vice Studio: drawing on as before:', e); }
  finally { for (const x of culled) x.frustumCulled = true; }
  if (!list.length) { if (!pipes.wait && pipes.resize) { pipes.resize = false; resize(); } return 0; }
  let done = 0, over = false, freed;
  const n = list.length, say = () => { if (!over && say0) msg(say0 + ' ' + Math.round(done / n * 100) + '%'); };
  const late = () => { if (over) { shadowSum = NaN; restartAA(); poke(); } };
  pipes.wait++;
  const was = pipes.done;
  pipes.done = Promise.all([was, new Promise(r => { freed = r; })]).then(() => {});
  const dev = renderer.backend?.device, tick = dev && QS.get('tick') !== '0' ? setInterval(() => { try { dev.queue.submit([]); } catch {  } }, 4) : 0;
  try {
    say();
    let timer;
    await Promise.race([Promise.all(list.map(p => p.then(() => { done++; say(); late(); }, () => { done++; }))),
      new Promise(r => { timer = setTimeout(r, ASYNC_MS); })]);
    clearTimeout(timer);
    if (done < n) { S.slowBuild = true; console.warn('Vice Studio: still building', n - done, 'shader programs, drawing on'); }
  } finally {
    clearInterval(tick);
    over = true;
    pipes.wait--;
    restartAA();
    shadowSum = NaN;
    if (!pipes.wait && pipes.resize) { pipes.resize = false; resize(); }
    S.slow = 0; S.count = 0; S.last = performance.now();
    poke();
    freed();
  }
  console.info('Vice Studio:', n, 'shader programs built side by side in', Math.round(performance.now() - t0), 'ms', say0 || '');
  return n;
}
async function precompile(root) {
  if (QS.get('precompile') === '0' || !renderer?.compileAsync) return;
  if (renderer.backend?.isWebGPUBackend && QS.get('precompile') !== '1') return;
  const t = performance.now(), passes = (S.fxChain || []).filter(x => x?.isPassNode && x.scene === scene);
  const was = {rt: renderer.getRenderTarget(), mrt: renderer.getMRT(), tr: renderer.transparent, op: renderer.opaque};
  const mirror = stage.floor?.visible ? [{renderTarget: precompile.rt ||= new THREE.RenderTarget(4, 4, {type: THREE.HalfFloatType}), _mrt: null, transparent: true, opaque: true}] : [];
  S.compiling = true;
  try {
    for (const p of [...(passes.length ? passes : [null]), ...mirror]) {
      if (p) { renderer.setRenderTarget(p.renderTarget); renderer.setMRT(p._mrt ?? null); renderer.transparent = p.transparent; renderer.opaque = p.opaque; }
      const done = await Promise.race([
        renderer.compileAsync(root, camera, scene, e => S.compiling && msg('Getting the model ready… ' + Math.round(e.loaded / Math.max(1, e.total) * 100) + '%')).then(() => true),
        new Promise(r => setTimeout(() => r(false), PRECOMPILE_MS))]);
      if (!done) { console.warn('Vice Studio: shader warm-up took too long, drawing on'); break; }
      renderer.setRenderTarget(was.rt); renderer.setMRT(was.mrt); renderer.transparent = was.tr; renderer.opaque = was.op;
    }
  } catch (e) { console.warn('Vice Studio: shaders made one by one instead:', e); }
  finally { renderer.setRenderTarget(was.rt); renderer.setMRT(was.mrt); renderer.transparent = was.tr; renderer.opaque = was.op; S.compiling = false; msg(''); poke(); }
  console.info('Vice Studio: shaders ready in', Math.round(performance.now() - t), 'ms for', (passes.length || 1) + mirror.length, 'pictures');
}

const dropping = [];
const KEEP_CARS = Math.max(0, Math.min(6, +(QS.get('keepcars') ?? 3) || 0)), carsKept = new Map();
function retire(m) {
  if (!m) return;
  if (!KEEP_CARS || !m.key) { dropLater(m); return; }
  subjects.remove(m.root);
  carsKept.delete(m.key); carsKept.set(m.key, m);
  for (const [k, c] of carsKept) { if (carsKept.size <= KEEP_CARS) break; carsKept.delete(k); dropLater(c); }
}
function dropLater(m) {
  if (!m) return;
  subjects.remove(m.root);
  if (QS.get('reuse') === '0') drop(m); else dropping.push(m);
}
async function dropDue() {
  if (!dropping.length) { keepShaders(); return; }
  poke(2);
  for (let i = 0; i < 2; i++) {
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    if (QS.get('hold') === '1') frame(performance.now());
  }
  keepShaders();
  for (const m of dropping.splice(0)) drop(m);
}

const KEEP_SHADERS = +(QS.get('keep') ?? 900), kept = new Map();
function keepShaders() {
  const P = renderer?._pipelines;
  if (!KEEP_SHADERS || !P?.caches || !P._releasePipeline || !P._releaseProgram) return;
  for (const [key, pl] of P.caches) {
    if (pl.isComputePipeline || kept.has(key) || !pl.vertexProgram || !pl.fragmentProgram) continue;
    pl.usedTimes++; pl.vertexProgram.usedTimes++; pl.fragmentProgram.usedTimes++;
    kept.set(key, pl);
  }
  for (const [key, pl] of kept) {
    if (kept.size <= KEEP_SHADERS) break;
    kept.delete(key);
    if (--pl.usedTimes === 0) P._releasePipeline(pl);
    for (const g of [pl.vertexProgram, pl.fragmentProgram]) if (--g.usedTimes === 0) P._releaseProgram(g);
  }
}

const EMBED = document.documentElement.dataset.embed || '';
const STUDIO = document.documentElement.hasAttribute('data-car-editor');
const STAGE = EMBED === 'stage';
const KIND = (EMBED ? document.documentElement.dataset.kind || 'car' : /[#&]d=(car|person)/.exec(location.hash)?.[1]) || '';
function carWorkspace() {
  $('sn-panel').hidden = true;
  $('sn-panel').inert = true;
  $('sn-ba').title = 'Compare with the original car (B)';
  $('sn-acts').prepend($('sn-babox'));
  new MutationObserver(frameDock).observe($('sn-edit'), {attributes: true, attributeFilter: ['hidden']});
  setInterval(carMatch, 500);
}
function carMatch() {
  const B = bridgeOf(), name = B?.carName?.() || '';
  if (!S.car || !name || S.exporting) return;
  S.carName ||= name;
  const off = name !== S.carName && !B.state?.()?.busy, now = performance.now();
  if (off && !S.lost) {
    S.lostAt ||= now;
    if (now - S.lostAt < 2500) return;
    S.lost = true;
    S.car.root.visible = false; stage.blob.visible = false;
    if (S.prev) S.prev.root.visible = false;
    mark('no model ' + name);
    msg('No 3D model of the ' + name + ' here yet. Its parts still change and save as usual.');
    poke();
  } else if (!off) {
    S.lostAt = 0;
    if (S.lost && name === S.carName) {
      S.lost = false; msg('');
      S.car.root.visible = S.show !== 'person' && !S.before;
      if (S.prev) S.prev.root.visible = S.show !== 'person' && !!S.before;
      stage.blob.visible = S.show !== 'person';
      poke();
    }
  }
}

class DockCamera extends THREE.PerspectiveCamera {
  updateProjectionMatrix() {
    super.updateProjectionMatrix();
    if (!this.dockX && !this.dockY) return;
    this.projectionMatrix.elements[8] -= this.dockX;
    this.projectionMatrix.elements[9] -= this.dockY;
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }
}
const UPRIGHT = matchMedia('(max-width: 760px)');
function frameDock() {
  if (!camera) return;
  if (S.stage) { follow(true); return; }
  const w = innerWidth, h = innerHeight, below = UPRIGHT.matches, whole = !STUDIO && (S.exporting || S.photo);
  if (!w || !h) return;
  const dock = STUDIO && S.shoot ? {right: 0, width: 0, height: 0} : $(STUDIO ? 'sn-edit' : 'sn-panel').getBoundingClientRect();
  const left = !STUDIO || below ? 0 : dock.right, right = STUDIO || below || whole || !dock.width ? 0 : w - dock.left;
  const bottom = below && !whole && dock.height ? h - dock.top : 0;
  const top = !below || whole ? 0 : STUDIO ? 50 : 106;
  const vw = w - left - right, vh = h - bottom - top;
  camera.zoom = STUDIO ? Math.max(.1, Math.min(1, vh / h, vw / (h * (below ? 1.65 : 1.45)))) : S.show === 'car' ? Math.min(1, vw / w * 1.12) : vh / h;
  camera.dockX = (left - right) / w;
  camera.dockY = (bottom - top) / h;
  camera.updateProjectionMatrix();
  $('sn-msg').style.left = (left + vw / 2) + 'px';
  $('sn-msg').style.top = (top + vh / 2) + 'px';
  poke();
}
function bridgeOf() {
  try {
    const w = EMBED ? window.parent : window.opener && !window.opener.closed ? window.opener : null;
    return w && w !== window ? w.SGExtras3D?.bridge || null : null;
  } catch { return null; }
}
async function takeLive(kind, o = {}) {
  const B = bridgeOf(), t0 = performance.now();
  if (!B) return false;
  const view = () => (B.view ? B.view(kind) : kind === 'car' ? B.viewer() : null);
  const coming = v => !!v.vvBusy || (!o.quiet && (kind === 'car' ? !v.vehicle : S.stage && v.vvStands ? !v.vvStands() : v.vvReady ? !v.vvReady() : !v.root?.children.length));
  let v = view();
  while (!v || coming(v)) {
    const said = o.quiet ? null : B.says?.(kind), ms = performance.now() - t0;
    if (said?.bad) { S.why = said.text; break; }
    if (ms > (v && !o.quiet ? v.vvBusy ? 9e5 : 180000 : 60000)) break;
    const t = said?.text.replace(/…?$/, '…') || 'The editor is still building the model…';
    if (!o.quiet && $('sn-msg').textContent !== t) msg(t);
    await new Promise(r => setTimeout(r, document.hidden ? 200 : 32));
    v = view();
  }
  if (!v || coming(v)) return false;
  const key = kind === 'car' && KEEP_CARS ? (() => { try { return lookKey(v); } catch { return ''; } })() : '';
  const again = key && carsKept.get(key);
  if (again) {
    carsKept.delete(key);
    S.print[kind] = fingerprint(v);
    await stand(null, kind, o.label, {again, keep: o.keep, how: `kept from before, ${((performance.now() - t0) / 1000).toFixed(2)} s`});
    return true;
  }
  let got;
  try {
    got = await take(v, o.fit);
    if (!got || (o.fit && v.vvAway?.())) return false;
    if (kind === 'car' && await arrived(got.late, 1500)) got = await take(v);
    for (let i = 0; kind === 'car' && got && i < 3 && !v.vvBusy && fingerprint(v) !== got.print; i++) got = await take(v);
    if (!got) return false;
  } catch (e) {
    console.warn('Vice Studio: straight copy not possible, using a file instead:', e);
    if (!B.copy) return false;
    if (!o.quiet) msg('Copying the model from Vice Versa…');
    const glb = await B.copy(kind);
    if (!glb) return false;
    await showModel(new Uint8Array(glb).slice().buffer, kind, o.label);
    return true;
  }
  S.print[kind] = got.print;
  await stand(got.root, kind, o.label, {used: got.used, quick: o.quick, keep: o.keep, key,
    how: `straight from the editor, ${got.materials} materials, ${got.fresh} new, taken ${((performance.now() - t0) / 1000).toFixed(2)} s`});
  if (kind === 'person' && !o.quiet && v.vvDone && !S.stage) finer(v);
  if (kind === 'car') later(v, got.late);
  return true;
}
function later(v, late, t0 = performance.now()) {
  clearTimeout(S.later);
  if (!late.length) return;
  S.later = setTimeout(async () => {
    if (!S.car || bridgeOf()?.viewer?.() !== v || performance.now() - t0 > 180e3) return;
    if (!late.some(t => t.image) || v.vvBusy || S.standing || S.photo || S.exporting || document.hidden) return later(v, late, t0);
    try { if (changedLive()) await showEdited(null, false); } catch (e) { console.warn('Vice Studio: a late picture', e); }
  }, 500);
}
function finer(v, t0 = performance.now()) {
  clearTimeout(S.finer); S.finest = false;
  S.finer = setTimeout(async () => {
    if (!S.person || bridgeOf()?.view?.('person') !== v || performance.now() - t0 > 180e3) { S.finest = true; return; }
    const done = v.vvDone();
    if (!done || S.standing || S.photo || S.exporting || document.hidden) return finer(v, t0);
    if (!changedLive('person')) { S.finest = true; return; }
    const p = camera.position.clone(), t = controls.target.clone(), show = S.show, fly = S.fly;
    try { await takeLive('person', {label: S.person.label, quick: true, quiet: true}); } catch (e) { console.warn('Vice Studio: finer copies', e); S.finest = true; return; }
    setShow(show, false);
    if (!fly) { S.fly = null; camera.position.copy(p); controls.target.copy(t); controls.update(); }
    S.slow = 0; S.count = 0; S.last = performance.now();
    poke();
    finer(v, t0);
  }, 700);
}

const stageAt = {key: '', inv: new THREE.Matrix4(), busy: false, at: 0, used: new Map()};
function stageSpot(v = bridgeOf()?.view?.('person')) {
  const p = v?.vvSpot?.();
  if (!p) return null;
  stageAt.inv.fromArray(v.root.matrixWorld.elements).invert();
  return V3(...p).applyMatrix4(stageAt.inv);
}
function follow(anew = false) {
  const v = bridgeOf()?.view?.('person'), who = S.person?.root, me = window.frameElement;
  if (!v?.camera || !v.host || !who || !me || !innerWidth || !innerHeight) return;
  const c = v.camera, o = v.controls.target, r = v.host.getBoundingClientRect(), f = S.shot || me.getBoundingClientRect(), key = [...c.position.toArray(), ...o.toArray(), c.fov, r.left, r.top, r.width, r.height, f.left, f.top, f.width, f.height].map(x => x.toFixed(4)).join();
  if (!r.height || !f.height || (key === stageAt.key && !anew)) return;
  const spot = stageSpot(v);
  if (!spot) return;
  stageAt.key = key;
  who.updateMatrixWorld();
  const to = p => V3(p.x, p.y, p.z).applyMatrix4(stageAt.inv).sub(spot).applyMatrix4(who.matrixWorld), half = deg => Math.tan(THREE.MathUtils.degToRad(deg) / 2);
  const t = to(o), way = to(c.position).sub(t), own = half(c.fov), room = Math.max(own, half(PLACES[S.place].fov || 32));
  let lens = own + (room - own) * THREE.MathUtils.smoothstep(way.length(), 1.3, 3.2);
  const p = t.clone().addScaledVector(way, own / lens), q = indoors(p, t);
  if (q !== p) lens = Math.min(lens * p.distanceTo(t) / Math.max(0.05, q.distanceTo(t)), half(75));
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(lens));
  camera.zoom = r.height / f.height;
  camera.dockX = 2 * (r.left + r.width / 2 - f.left - f.width / 2) / f.width;
  camera.dockY = -2 * (r.top + r.height / 2 - f.top - f.height / 2) / f.height;
  controls.target.copy(t); camera.position.copy(q); camera.lookAt(t);
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  S.fly = null;
  poke();
}
async function wanted() {
  S.placeFirst = S.place;
  const el = window.frameElement, early = () => !!el?.hasAttribute('data-ahead');
  if (!early()) return;
  await settled();
  for (let i = 0; i < 6 && early(); i++) { poke(2); await new Promise(r => requestAnimationFrame(r)); }
  if (early()) { S.asleep = true; el.dataset.ahead = 'ready'; await new Promise(r => { globalThis.vvWanted = r; }); awake(); }
}
function awake() { S.asleep = false; S.slow = 0; S.count = 0; S.last = performance.now(); poke(); }
function rest() {
  if (S.asleep || S.standing || pipes.wait || S.photo || S.exporting || S.gone || S.fell || S.lost || !S[S.stage ? 'person' : 'car'] || !renderer.backend?.isWebGPUBackend) return false;
  if (!S.stage) {
    if (!STUDIO || !S.edit || S.person || S.inside || S.show !== 'car' || S.shoot || S.finishPicked || S.place !== S.placeFirst || S.sweep?.play || S.baBusy || S.standing || stageAt.busy) return false;
    for (const m of new Set([S.prev, S.orig])) if (m && m !== S.car) { subjects.remove(m.root); dropLater(m); }
    S.orig = S.prev = S.cameIn = null; S.before = false; S.car.root.visible = true;
    $('sn-babox').hidden = true; $('sn-ba').setAttribute('aria-pressed', 'false');
    try { const v = bridgeOf()?.viewer?.(); S.keyThen = v?.vehicle ? lookKey(v) : ''; if (S.keyThen && !changedLive()) S.car.key = S.keyThen; } catch {}
    S.again = carAgain;
  }
  S.asleep = true;
  globalThis.vvWanted = () => { awake(); S.again?.(); };
  return true;
}
async function carAgain() {
  const B = bridgeOf(), pick = !!B?.strip?.() && !!B.panel?.() && !B.chosen?.(), same = !pick && B?.carName?.() === S.carName, my = S.visit = (S.visit || 0) + 1, t0 = performance.now();
  S.visiting = true;
  if (!same) { S.car.root.visible = false; stage.blob.visible = false; S.lostAt = 0; poke(); }
  const bring = async () => {
    for (const end = performance.now() + 6e4; performance.now() < end && my === S.visit && !S.asleep;) {
      const v = bridgeOf()?.viewer?.();
      if (v?.vehicle && !v.vvBusy && !S.standing) {
        if (same && lookKey(v) === S.car.key) S.print.car = fingerprint(v);
        else if (same && lookKey(v) !== S.keyThen && performance.now() - t0 < 5000) { await new Promise(r => setTimeout(r, 200)); continue; }
        else if (!await showEdited(null, false)) return false;
        if (!same) setShow('car', false);
        return true;
      }
      await new Promise(r => setTimeout(r, 40));
    }
    return false;
  };
  try { await Promise.all([S.edit.again(pick ? async () => { S.visiting = true; try { return await bring(); } finally { S.visiting = false; } } : null), pick ? null : bring()]); } catch (e) { console.error('Vice Studio', e); } finally { if (my === S.visit) S.visiting = false; }
}
function stageRun(got) {
  const P = window.parent.SGExtras3D;
  if (!got || !S.person || !PLACES[S.place].own) { P?.stageGone?.(); return; }
  let seen = 0, away = false;
  const blur = on => { if (on !== away) { away = on; window.frameElement?.toggleAttribute('data-away', on); } };
  const show = () => { const from = S.rasterFrames || 0, shown = setInterval(() => {
    if (pipes.wait || S.standing || (S.rasterFrames || 0) < from + 2) return;
    clearInterval(shown);
    away = !!bridgeOf()?.view('person')?.vvAway?.() && !same();
    window.frameElement?.toggleAttribute('data-away', away); P?.staged?.();
  }, 30); };
  const same = () => { const v = bridgeOf()?.view('person'); return !!v?.vvWho && v.vvWho() === stageAt.who; };
  S.again = () => { seen = 0; stageAt.key = ''; show(); };
  show();
  setInterval(async () => {
    const v = S.stage && !S.asleep && !stageAt.busy && !S.exporting && !S.standing && !document.hidden && bridgeOf()?.view('person');
    if (!v) return;
    if (v.vvAway?.()) { blur(!same()); return; }
    stageAt.who = v.vvWho?.();
    const fit = (away && v.vvStands) || v.vvCalm || v.vvReady;
    if (!fit()) return;
    if (!away && v.vvDone && !v.vvDone() && (performance.now() - stageAt.at < 1500 || v.vvTurns?.())) return;
    const at = v.changedAt || 0;
    if (at === seen && performance.now() - at > 3000 && !away) return;
    seen = at; stageAt.busy = true;
    try { if (!changedLive('person') || await stageTake(v, fit)) blur(false); } catch (e) { console.error('Vice Studio', e); blur(false); } finally { stageAt.busy = false; }
  }, 60);
}
async function stageTake(v, fit) {
  mark('stage change');
  if (!await takeLive('person', {label: S.person.label, quick: true, quiet: true, fit})) return false;
  if (S.level !== 'lite' && v.vvWho) {
    const K = stageAt.used, who = v.vvWho();
    K.delete(who); K.set(who, S.person.used);
    for (const k of K.keys()) { if (K.size <= 2) break; K.delete(k); }
  }
  follow(true);
  await settled();
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  stageAt.at = performance.now();
  mark('stage changed');
  return true;
}
function stageSleep(on) { S.asleep = on; if (!on) { follow(true); poke(); } }
async function stageShot(box, w, h, o = {}) {
  if (!S.stage || S.asleep || S.exporting) return null;
  for (let i = 0; i < 100 && (stageAt.busy || S.standing || changedLive('person')); i++) await new Promise(r => setTimeout(r, 50));
  await settled();
  const el = renderer.domElement, still = document.createElement('canvas');
  still.className = 'sn-still'; still.width = el.width; still.height = el.height;
  draw(); still.getContext('2d').drawImage(el, 0, 0); el.after(still);
  try { return await wallpaper(w, h, false, {...o, box}); } finally {
    const t0 = performance.now(), key = stageAt.key, off = () => (S.settle > 0 && stageAt.key === key && performance.now() - t0 < 1500 ? requestAnimationFrame(off) : still.remove());
    off();
  }
}

async function stand(...a) {
  S.standing = (S.standing || 0) + 1;
  try { return await standIn(...a); } finally { S.standing--; }
}
async function standIn(inner, kind, label, o = {}) {
  const t1 = performance.now(), again = o.again || null, photo0 = S.photo;
  const side = asyncPipes() && (!again || QS.get('keptside') !== '0');
  const root = again ? again.root : new THREE.Group();
  let size = again?.size;
  if (!again) {
    root.add(inner);
    root.updateMatrixWorld(true);
    const box0 = new THREE.Box3().setFromObject(root, true), c = box0.getCenter(V3());
    size = box0.getSize(V3());
    const spot = kind === 'person' && S.stage && stageSpot();
    inner.position.sub(spot || V3(c.x, box0.min.y, c.z));
    inner.updateMatrix();
    if (kind === 'car' && QS.get('flip') === '1') root.rotation.y = Math.PI;
  }
  kind = kind === 'car' || kind === 'person' ? kind : size.y > Math.max(size.x, size.z) ? 'person' : 'car';
  if (kind === 'car') fitPreviewEnd();
  await roomFor(kind);
  const old = S[kind];
  if (kind === 'car' && S.prev) { subjects.remove(S.prev.root); if (S.prev !== S.orig) dropLater(S.prev); S.prev = null; S.before = false; }
  if (old && old !== again) { if (o.keep && kind === 'car' && !S.orig) { subjects.remove(old.root); S.orig = old; } else if (old !== S.orig) retire(old); else subjects.remove(old.root); }
  if (again) { S[kind] = again; again.label = label || again.label; }
  else {
    if (kind === 'car') root.userData.snMended = straighten(root);
    const paints = prepModel(root);
    if (kind === 'car') shadeCar(root);
    root.updateMatrixWorld(true);
    S[kind] = {root, size, paints, label, used: o.used || null, key: o.key || '', wheels: kind === 'car' ? wheelsOf(root, size) : null};
  }
  const paints = S[kind].paints;
  if (kind === 'person') inTheirLight();
  subjects.add(root);
  tidy([S.car?.used, S.person?.used, S.orig?.used, ...[...carsKept.values()].map(c => c.used), ...stageAt.used.values()]);
  if (kind === 'car') {
    if (root.userData.snLook && !S.finishPicked && S.finish !== 'file') { S.finish = 'file'; for (const x of document.querySelectorAll('[data-finish]')) x.setAttribute('aria-pressed', String(x.dataset.finish === 'file')); }
    $('sn-paintbox').hidden = !paints && !root.userData.snLook;
    if (paints || root.userData.snLook) applyPaint();
    beams();
    const dirty = S.sweep.dirty;
    sweepPlace();
    if (S.place === 'cove' && !S.sweep.on) S.sweep.dirty = dirty;
    flames(S.car);
    neon(S.car);
  }
  setShow(S.car && S.person ? (S.show === 'both' || old ? S.show : 'both') : kind, false);
  let pieces = 0;
  if (side) { await buildAlongside(root, again ? '' : undefined); root.traverse(x => { if (x.isMesh) pieces++; }); }
  else {
    if (!o.quick && !again) await precompile(root);
    if (o.quick || again) root.traverse(x => { if (x.isMesh) pieces++; }); else pieces = await reveal(root);
  }
  await dropDue();
  if (kind === 'car' && !again && S.place !== 'cove') S.relight = true;
  if (kind === 'car' && S.car?.root === root) bakeCar(S.car);
  S[kind].stats = `${pieces} pieces, ${o.how || ''}, built ${((performance.now() - t1) / 1000).toFixed(1)} s`;
  console.info('Vice Studio model:', S[kind].stats);
  $('sn-src').textContent = [S.car && 'Car: ' + (S.car.label || 'loaded'), S.person && 'Character: ' + (S.person.label || 'loaded')].filter(Boolean).join(' · ');
  $('sn-src').title = [S.car?.stats, S.person?.stats].filter(Boolean).join(' | ');
  msg('');
  if (photo0 && S.photo) await photoOff();
}

async function loadBefore() {
  const car0 = S.car, v = S.cameIn ? {glb: S.cameIn} : await readKept('carPrev').catch(() => null);
  if (!v?.glb || S.prev) return;
  msg('Loading the car from before…');
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(v.glb, './'), root = new THREE.Group();
  root.add(gltf.scene);
  root.updateMatrixWorld(true);
  const box0 = new THREE.Box3().setFromObject(root, true), c = box0.getCenter(V3());
  gltf.scene.position.sub(V3(c.x, box0.min.y, c.z));
  if (S.car !== car0 || S.prev) { msg(''); return; }
  straighten(root);
  prepModel(root);
  shadeCar(root);
  subjects.add(root);
  S.prev = {root};
  msg('');
}

async function before(on) {
  const b = $('sn-ba'), my = S.baSeq = (S.baSeq || 0) + 1;
  S.baWant = !!on;
  if (on && !S.prev) {
    if (S.orig) { S.prev = S.orig; subjects.add(S.prev.root); }
    else {
      S.baBusy = (S.baBusy || 0) + 1; b.setAttribute('aria-pressed', 'true');
      try { await (S.prevLoad ||= loadBefore().finally(() => { S.prevLoad = null; })); }
      catch (e) { console.warn('Vice Studio: the car from before', e); msg(''); }
      finally { S.baBusy--; }
      if (!S.prev) { if (my === S.baSeq) b.setAttribute('aria-pressed', 'false'); return; }
      if (my !== S.baSeq) { if (!S.baWant) S.prev.root.visible = false; return; }
    }
  }
  if (on && S.prev && asyncPipes()) {
    b.setAttribute('aria-pressed', 'true'); S.baBusy = (S.baBusy || 0) + 1;
    S.prev.root.visible = true;
    try { await buildAlongside(S.prev.root, ''); } finally { S.baBusy--; }
    if (my !== S.baSeq) return;
  }
  S.before = !!on && !!S.prev;
  b.setAttribute('aria-pressed', String(S.before));
  b.textContent = S.before ? 'Before (showing)' : 'Before';
  $('sn-kicker').textContent = S.before ? 'BEFORE' : S.show === 'person' ? 'WARDROBE' : S.show === 'both' ? 'TOGETHER' : 'GARAGE';
  if (S.car) S.car.root.visible = S.show !== 'person' && !S.before;
  if (S.prev) S.prev.root.visible = S.show !== 'person' && S.before;
  poke();
}

function changedLive(kind = 'car') {
  const B = bridgeOf(), v = B && (B.view ? B.view(kind) : B.viewer());
  if (!v || v.vvBusy) return false;
  try { return fingerprint(v) !== S.print[kind]; } catch { return false; }
}
async function showEdited(glb, keep = true) {
  const p = camera.position.clone(), t = controls.target.clone(), show = S.show, was = S.before, spin = controls.autoRotate;
  if (glb) {
    S.cameIn ||= S.carGlb;
    await showModel(new Uint8Array(glb).slice().buffer, 'car', 'from Vice Versa, as edited');
  } else if (!await takeLive('car', {label: keep ? 'from Vice Versa, as edited' : S.car.label, quick: true, keep, quiet: true})) return false;
  if (STUDIO) { S.carName = bridgeOf()?.carName?.() || S.carName; if (S.lost) { S.lost = false; S.lostAt = 0; msg(''); } }
  setShow(show, false);
  S.fly = null;
  camera.position.copy(p); controls.target.copy(t); controls.update();
  $('sn-babox').hidden = !(S.orig || S.cameIn);
  $('sn-ba-note').textContent = 'Shows the car as it was when you opened Vice Studio.';
  if (was) before(false);
  controls.autoRotate = spin; $('sn-spin').checked = spin;
  S.slow = 0; S.count = 0; S.last = performance.now();
  poke();
  return true;
}

function setShow(show, fly = true) {
  if (show === 'both' && !(S.car && S.person)) show = S.car ? 'car' : 'person';
  if (show === 'car' && !S.car) show = 'person';
  if (show === 'person' && !S.person) show = 'car';
  for (const [at, {only}] of Object.entries(PLACES)) if (only) {
    if (at === S.place && S[only]) show = only;
    for (const b of document.querySelectorAll(`[data-env="${at}"], option[value="${at}"]`)) b.hidden = b.disabled = !S[only];
  }
  S.show = show;
  for (const b of document.querySelectorAll('[data-show]')) {
    b.setAttribute('aria-pressed', String(b.dataset.show === show));
    b.disabled = b.dataset.show === 'both' ? !(S.car && S.person) : !S[b.dataset.show];
  }
  if (S.car) S.car.root.visible = show !== 'person' && !S.before;
  if (S.prev) S.prev.root.visible = show !== 'person' && !!S.before;
  if (S.person) S.person.root.visible = show !== 'car';
  $('sn-standbox').hidden = show !== 'both';
  $('sn-kicker').textContent = show === 'person' ? 'WARDROBE' : show === 'both' ? 'TOGETHER' : 'GARAGE';
  for (const b of document.querySelectorAll('[data-view]')) b.hidden = !(b.dataset.for || 'car').split(' ').includes(show === 'both' ? 'both' : show);
  place();
  dress();
  S.show = show; lampGlass();
  stage.blob.visible = !!S.car && show !== 'person'; catcherOn();
  if (S.car) {
    const z = S.car.size, w = S.car.wheels, F = stage.foot;
    stage.blob.scale.set(z.x + 2, z.z + 2, 1);
    F.half.value.set(z.x / 2, z.z / 2);
    ['lf', 'rf', 'lr', 'rr'].forEach((k, i) => F.wheels[i].value.copy(w?.[k] || V3(0, 0, 99)));
    const r = w ? Math.max(0.2, Math.min(0.6, (w.lf.y + w.lr.y) / 2)) : 0.34;
    F.tyre.value.set(r * 0.5, r * 0.62);
  }
  fitShadow(); fitView();
  if (S.fxChain && S.fxReach && QS.get('fxkeep') !== '0') { S.fxReach(reach()); restartAA(); poke(); }
  else buildPipeline();
  view(show === 'person' ? 'body' : 'hero', fly ? 650 : 0);
  S.home = S.fly ? {p: S.fly.p1.clone(), t: S.fly.t1.clone()} : {p: camera.position.clone(), t: controls.target.clone()};
}
function dress() {
  const on = S.show === 'person' && !!S.person;
  if (!stage.wardrobe || stage.wardrobe.visible === on) return;
  stage.wardrobe.visible = on;
  if (PLACES[S.place].garage) lightMap();
}
function place() {
  const p = S.person;
  if (!p) return;
  if (S.show !== 'both' || !S.car) { p.root.position.set(0, 0, 0); p.root.rotation.y = Math.PI + THREE.MathUtils.degToRad(S.turn); return; }
  const a = THREE.MathUtils.degToRad(S.stand), s = S.car.size, rx = s.x / 2 + 0.55, rz = s.z / 2 + 0.55;
  p.root.position.set(-rx * Math.cos(a), 0, -rz * Math.sin(a));
  const out = Math.atan2(-Math.cos(a) * rz, -Math.sin(a) * rx);
  p.root.rotation.y = out + THREE.MathUtils.degToRad(S.turn);
}
function fitView() {
  const big = reach();
  camera.near = Math.max(0.02, big / 200); camera.far = 600;
  if (STUDIO) camera.updateProjectionMatrix(); else frameDock();
  controls.minDistance = Math.max(0.35, big * 0.12);
  const lens = PLACES[S.place].fov || 32;
  if (S.inside) { if (S.out) S.out.fov = lens; } else if (camera.fov !== lens) { camera.fov = lens; camera.updateProjectionMatrix(); }
  controls.maxDistance = S.place === 'cove' ? 8.55 : PLACES[S.place].garage ? 9.5 : big * 6;
}

function viewOf(name) {
  const car = S.show !== 'person' && S.car, per = S.show !== 'car' && S.person, fov = THREE.MathUtils.degToRad(camera.fov), t = Math.tan(fov / 2);
  const fit = (w, h) => Math.max(h / 2 / t, w / 2 / (t * camera.aspect)) * 1.12;
  if (car && /wheel/.test(name)) {
    const w = car.wheels[name === 'wheel-rear' ? 'lr' : 'lf'], side = Math.sign(w.x) || -1, r = Math.max(0.3, w.y);
    return {t: V3(w.x, r * 1.12, w.z), p: V3(w.x + side * r * 6.2, r * 1.15, w.z + (name === 'wheel-rear' ? 1 : -1) * r * 2.8)};
  }
  if (per && (name === 'face' || name === 'portrait' || name === 'body' || !car)) {
    const h = per.size.y, at = per.root.position, f = V3(Math.sin(per.root.rotation.y), 0, Math.cos(per.root.rotation.y));
    const [ty, d] = name === 'face' ? [h * 0.93, Math.max(h * 0.42, fit(0.23, 0))] : name === 'portrait' ? [h * 0.8, Math.max(h * 0.95, fit(0.46, 0))] : [h * 0.53, fit(per.size.x, h * 1.08)];
    const who = PLACES[S.place]?.who, dir = f.clone().applyAxisAngle(V3(0, 1, 0), who?.turn ?? (name === 'body' ? 0.3 : 0.22)).setY(name === 'body' ? who?.y ?? 0.1 : 0.03).normalize();
    const m = per.root.children[0], k = name === 'face' ? 1 : name === 'portrait' ? 0.6 : 0, head = k && m?.userData.snHead && V3(...m.userData.snHead).applyMatrix4(m.matrixWorld), to = V3(at.x, ty, at.z);
    if (head) to.lerp(V3(head.x, name === 'face' ? head.y + 0.06 : ty, head.z), k);
    return {t: to, p: to.clone().addScaledVector(dir, d)};
  }
  if (!car) return null;
  const s = car.size, extra = per ? 0.9 : 0, ty = s.y * 0.42;
  const part = /^part-(front|rear|side|roof|engine|sill)$/.exec(name)?.[1];
  if (part) {
    const x = s.x / 2, z = s.z / 2, k = Math.max(0.8, s.x / 1.95);
    const [at, d, far] = {front: [V3(-x * 0.1, s.y * 0.4, -z * 0.8), [-0.6, 0.2, -0.8], 3.3], rear: [V3(-x * 0.1, s.y * 0.46, z * 0.8), [-0.58, 0.24, 0.82], 3.3],
      side: [V3(-x * 0.8, s.y * 0.45, 0), [-1, 0.14, -0.22], 3.9], sill: [V3(-x * 0.8, s.y * 0.22, 0), [-0.86, 0.06, -0.5], 3.6],
      roof: [V3(0, s.y * 0.85, 0), [-0.72, 0.5, -0.62], 4.1], engine: [V3(0, s.y * 0.55, -z * 0.62), [-0.45, 0.72, -0.8], 2.9]}[part];
    return {t: at, p: indoors(at.clone().addScaledVector(V3(...d).normalize(), far * k), at)};
  }
  const dirs = {hero: [-0.93, 0.16, -0.5], side: [-1, 0.1, -0.02], front: [-0.02, 0.14, -1], rear: [-0.78, 0.2, 0.8], top: [-0.3, 1.25, -0.5], low: [-0.9, 0.03, -0.62]};
  if (S.place === 'cove' && name === 'hero') dirs.hero = [-.94,.123,-1];
  if (S.place === 'workshop') Object.assign(dirs, {hero: [-0.66, 0.2, -0.75], side: [1, 0.09, 0.04], rear: [-0.62, 0.22, 0.78], low: [-0.8, 0.02, -0.62]});
  if (PLACES[S.place].dirs) Object.assign(dirs, PLACES[S.place].dirs);
  const dir = V3(...(name === 'hero' && S.place === 'neon' ? [0.7, 0.16, -0.7] : dirs[name] || dirs.hero)).normalize();
  const wide = Math.abs(dir.x) * s.z + Math.abs(dir.z) * s.x + extra, d = fit(wide, s.y * 1.25 + (per ? 0.5 : 0)) + Math.max(s.x, s.z) * 0.32;
  const tgt = V3(per ? -0.35 : 0, per ? Math.max(ty, 0.75) : ty, 0);
  if (STUDIO && !per) { const fd = dockFit(dir, tgt, s); if (fd) return {t: tgt, p: indoors(tgt.clone().addScaledVector(dir, fd), tgt)}; }
  return {t: tgt, p: tgt.clone().addScaledVector(dir, PLACES[S.place].garage ? Math.min(d, 8.6) : d)};
}
const roomy = () => { const B = PLACES[S.place]?.cam || PLACES[S.place]?.box; return B && reach() < 6.6 ? B : null; };
function indoors(p, t) {
  const B = roomy();
  if (!B) return p;
  const d = p.clone().sub(t);
  let k = 1;
  const D = PLACES[S.place].door, u = D && d.x > 0 ? (B.max[0] - t.x) / d.x : 0, z = t.z + d.z * u, y = t.y + d.y * u;
  const room = u ? THREE.MathUtils.clamp(Math.min(z - D.z[0], D.z[1] - z, D.top - y) / 0.6, 0, 1) * D.out : 0;
  ['x', 'y', 'z'].forEach((a, i) => { const lo = B.min[i] + 0.2, hi = B.max[i] - 0.2 + (i ? 0 : room); if (p[a] < lo) k = Math.min(k, (lo - t[a]) / d[a]); if (p[a] > hi) k = Math.min(k, (hi - t[a]) / d[a]); });
  return t.clone().addScaledVector(d, Math.max(0.1, k));
}
const fitCam = new THREE.PerspectiveCamera();
function dockFit(dir, tgt, s) {
  if (!camera?.isPerspectiveCamera || !innerWidth || !innerHeight) return 0;
  const left = (camera.dockX || 0) * 2, low = Math.max(0, camera.dockY || 0) * 2, top = Math.max(0, -(camera.dockY || 0)) * 2;
  const x0 = -1 + left + 0.1, x1 = 0.9, y0 = -1 + low + 0.14, y1 = 1 - top - 0.2;
  if (x1 - x0 < 0.3 || y1 - y0 < 0.3) return 0;
  const corners = [];
  for (const x of [-s.x / 2, s.x / 2]) for (const y of [0, s.y]) for (const z of [-s.z / 2, s.z / 2]) corners.push(V3(x, y, z));
  fitCam.copy(camera);
  fitCam.projectionMatrix.copy(camera.projectionMatrix);
  const fits = d => {
    fitCam.position.copy(tgt).addScaledVector(dir, d);
    fitCam.lookAt(tgt);
    fitCam.updateMatrixWorld(true);
    for (const c of corners) {
      const v = c.clone().applyMatrix4(fitCam.matrixWorldInverse);
      if (v.z > -fitCam.near) return false;
      v.applyMatrix4(fitCam.projectionMatrix);
      if (v.x < x0 || v.x > x1 || v.y < y0 || v.y > y1) return false;
    }
    return true;
  };
  let a = Math.max(s.x, s.z) * 0.6, b = 40;
  if (fits(a)) return a;
  if (!fits(b)) return 0;
  for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (fits(m)) b = m; else a = m; }
  if (controls && b * 1.25 > controls.maxDistance) controls.maxDistance = b * 1.25;
  return b;
}
const DOME = 1.8;
const topOf = () => { const v = Number(S.top); return Number.isFinite(v) ? Math.min(2, Math.max(0, v)) : 1; };
function topLight() {
  if (stage.key && stage.keyBase != null) stage.key.intensity = stage.keyBase * topOf();
  if (stage.cabDome && S.inside && QS.get('dome') !== '0') stage.cabDome.intensity = DOME * topOf();
  poke();
}
function cabin(on, at) {
  if (!stage.cabin) {
    stage.cabin = new THREE.PointLight(0xfff1e0, 0, 3.2, 1.6);
    const dome = stage.cabDome = new THREE.SpotLight(0xffe2c0, 0, 3, 1.1, 0.8, 1.5);
    dome.shadow.mapSize.set(2048, 2048); dome.shadow.camera.near = 0.05; dome.shadow.bias = -0.0008; dome.shadow.normalBias = 0.008;
    dome.shadow.radius = 5; dome.shadow.filterNode = smoothShadow;
    dome.castShadow = true; dome.shadow.autoUpdate = false;
    stage.cabStrips = [new THREE.PointLight(0x19e0ff, 0, 1.4, 2), new THREE.PointLight(0xff2bd0, 0, 1.4, 2)];
    scene.add(stage.cabin, dome, dome.target, ...stage.cabStrips);
  }
  if (at) {
    stage.cabin.position.copy(at);
    stage.cabDome.position.set(0, at.y + 0.08, at.z - 0.37); stage.cabDome.target.position.set(0, at.y - 0.8, at.z - 0.82);
    stage.cabStrips.forEach((l, i) => l.position.set(i ? 0.45 : -0.45, at.y - 0.75, at.z - 0.92));
  }
  if (!!S.inside === on) return;
  S.inside = on;
  if (on) S.out = {near: camera.near, fov: camera.fov, min: controls.minDistance, polar: controls.maxPolarAngle};
  cabinU.value = on ? 1 : 0;
  envDim.value = on && QS.get('cabenv') !== '1' ? 0.5 : 1;
  stage.cabin.intensity = on ? 0.16 : 0;
  stage.cabDome.intensity = on && QS.get('dome') !== '0' ? DOME * topOf() : 0; stage.cabDome.shadow.autoUpdate = on; stage.cabDome.shadow.needsUpdate = on;
  for (const l of stage.cabStrips) l.intensity = on && QS.get('dome') !== '0' ? 0.3 : 0;
  if (on && QS.get('dome') === '0') stage.cabin.intensity = 1.25;
  camera.near = on ? 0.03 : S.out.near; camera.fov = on ? 66 : S.out.fov; camera.updateProjectionMatrix();
  controls.minDistance = on ? 0.05 : S.out.min; controls.maxPolarAngle = on ? Math.PI * 0.8 : S.out.polar;
  poke();
}
function view(name, ms = 650) {
  if (S.stage) { follow(true); return; }
  if (name === 'inside' && S.car && S.show !== 'person') {
    const find = re => { let h = null; S.car.root.traverse(x => { if (!h && re.test(x.name)) h = x; }); return h && h.getWorldPosition(V3()); };
    const w = find(/^steeringwheel/i), b = find(/^seat_base_lf/i) || find(/^seat_back_lf/i), s = S.car.size;
    const p = w && b ? V3(0, w.y + 0.2, b.z + 0.3) : V3(0, s.y * 0.72, s.z * 0.02 + 0.2);
    const t = p.clone().add((w ? V3(w.x * 0.35, w.y - 0.06, w.z).sub(p).normalize() : V3(0.17, -0.25, -0.95).normalize()).multiplyScalar(0.35));
    cabin(true, V3(0, p.y + 0.2, p.z + 0.02));
    flyTo(p, t, 0);
    return;
  }
  cabin(false);
  const v = viewOf(name);
  if (v) flyTo(v.p, v.t, ms);
}
let looked = null;
function lookAt(part) {
  if (S.photo || !S.car) return;
  if (!part) {
    const was = looked; looked = null;
    if (!was || was.hand) return;
    if (was.inside) view('inside'); else { cabin(false); flyTo(was.p, was.t, 650); }
    return;
  }
  const name = shotOf(part);
  if (!name) return;
  if (!looked) {
    looked = {p: (S.fly?.p1 || camera.position).clone(), t: (S.fly?.t1 || controls.target).clone(), inside: !!S.inside, hand: false};
    if (!lookAt.on) { lookAt.on = true; controls.addEventListener('start', () => { if (looked) looked.hand = true; }); }
  }
  looked.hand = false;
  view(name);
}
function flyTo(p1, t1, ms = 650) {
  if (S.photo) return;
  controls.autoRotate = false; $('sn-spin').checked = false;
  if (!ms || matchMedia('(prefers-reduced-motion: reduce)').matches) { camera.position.copy(p1); controls.target.copy(t1); controls.update(); S.fly = null; poke(); return; }
  const s0 = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)), s1 = new THREE.Spherical().setFromVector3(p1.clone().sub(t1));
  let dth = s1.theta - s0.theta;
  dth -= Math.round(dth / (Math.PI * 2)) * Math.PI * 2;
  S.fly = {t0: performance.now(), ms, s0, s1, dth, a: controls.target.clone(), t1: t1.clone(), p1: p1.clone()};
  poke();
}
function flyStep(now) {
  const F = S.fly;
  if (!F) return;
  const u = Math.min(1, (now - F.t0) / F.ms), e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  const sp = new THREE.Spherical(F.s0.radius + (F.s1.radius - F.s0.radius) * e, F.s0.phi + (F.s1.phi - F.s0.phi) * e, F.s0.theta + F.dth * e);
  controls.target.lerpVectors(F.a, F.t1, e);
  camera.position.setFromSpherical(sp).add(controls.target);
  if (u >= 1) S.fly = null;
  poke();
}

function sweepPlace() {
  const s = S.car?.size || V3(2, 1.4, 4.6), half = s.z / 2 + 1.2;
  stage.sweep.position.set(0, Math.min(3.4, s.y + 1.1), -half + S.sweep.t * half * 2);
  stage.sweep.visible = S.sweep.on;
  S.sweep.dirty = true;
  poke();
}
function sweepStep(now) {
  const W = S.sweep;
  if (W.play) {
    const u = Math.min(1, (now - W.play) / 4200);
    W.t = 0.5 - 0.5 * Math.cos(u * Math.PI * 2);
    $('sn-sweep').value = String(Math.round(W.t * 100));
    if (u >= 1) { W.play = 0; $('sn-sweep-go').setAttribute('aria-pressed', 'false'); }
    sweepPlace();
  }
  if ((W.dirty || S.relight) && S.frames - S.envAt >= LEVELS[S.level].envEvery) { const quick = W.dirty || !!W.play; W.dirty = S.relight = false; lightMap(quick); }
  else if (S.envFull && now > S.envFull && !W.play && !W.dirty) { lightMap(); poke(); }
}
function beamLamps() {
  if (stage.beamLamps) return stage.beamLamps;
  const L = stage.beamLamps = [];
  for (let i = 0; i < 2; i++) {
    const l = new THREE.SpotLight(0xfff1d6, 0, 11, 0.3, 0.9, 1.5), tail = new THREE.PointLight(0xff1a10, 0, 4, 2);
    l.userData.on = 170; tail.userData.on = 4;
    l.position.set(0, -20, 0); tail.position.set(0, -20, 0);
    stage.beams.add(l, l.target, tail);
    L.push({l, tail});
  }
  return L;
}
function beams() {
  const g = stage.beams, car = S.car, keep = QS.get('beamlamps') !== 'new' ? beamLamps() : null;
  const kept = new Set(keep ? keep.flatMap(x => [x.l, x.l.target, x.tail]) : []);
  for (const o of [...g.children]) { if (kept.has(o)) continue; o.geometry?.dispose(); o.material?.dispose(); g.remove(o); }
  if (!car) return;
  const s = car.size, y = Math.min(0.72, s.y * 0.46);
  let glass = 0;
  car.root.traverse(o => { if (o.userData.snLamps) glass++; });
  for (const side of [-1, 1]) {
    const from = V3(side * s.x * 0.33, y, -s.z / 2 - 0.02), to = V3(side * s.x * 0.36, 0, -s.z / 2 - 4.6);
    const l = keep ? keep[(side + 1) / 2].l : new THREE.SpotLight(0xfff1d6, 170, 11, 0.3, 0.9, 1.5);
    if (!keep) l.userData.on = l.intensity;
    l.position.copy(from);
    l.target.position.copy(to);
    const len = 4.2, cone = new THREE.Mesh(new THREE.ConeGeometry(0.85, len, 28, 1, true), beamMat());
    cone.name = 'snBeam';
    cone.position.copy(from).lerp(to, 0.5 * len / from.distanceTo(to));
    cone.quaternion.setFromUnitVectors(V3(0, 1, 0), from.clone().sub(to).normalize());
    cone.renderOrder = 4;
    const tail = keep ? keep[(side + 1) / 2].tail : new THREE.PointLight(0xff1a10, 4, 4, 2);
    if (!keep) tail.userData.on = tail.intensity;
    tail.position.set(side * s.x * 0.34, y, s.z / 2 + 0.25);
    if (keep) g.add(cone); else g.add(l, l.target, cone, tail);
    if (!glass) for (const [z, hex, k] of [[-s.z / 2 - 0.01, 0xfff1d6, 5], [s.z / 2 + 0.01, 0xff1a10, 2.4]]) {
      const m = new THREE.MeshBasicMaterial({color: new THREE.Color(hex).multiplyScalar(k), side: THREE.DoubleSide, transparent: true, opacity: 0});
      m.userData.lampDisc = true;
      const d = new THREE.Mesh(new THREE.CircleGeometry(0.07, 24), m);
      d.position.set(side * s.x * 0.33, y, z);
      g.add(d);
    }
  }
  car.root.updateMatrixWorld(true);
  const fwd = V3(0, 0, -1).transformDirection(car.root.matrixWorld);
  car.root.traverse(o => {
    for (const sp of o.userData.snSpots || []) {
      const head = sp.kind === 'head', g1 = new THREE.Sprite(glowMat(head));
      g1.name = 'snGlow';
      g1.position.copy(o.worldToLocal(o.localToWorld(V3(...sp.p)).addScaledVector(fwd, head ? 0.05 : -0.04)));
      g1.scale.setScalar(head ? 0.22 : 0.16);
      g1.renderOrder = 5;
      o.add(g1);
    }
  });
  if (keep) beamsOn();
  lampGlass();
}
let beamM = null;
function beamMat() {
  if (beamM) return beamM;
  const m = beamM = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending});
  m.colorNode = vec3(lampHead).mul(QS.get('smoke') === 'old' ? float(1) : filmClear.lf.max(0.04));
  m.opacityNode = pow(uv().y, 2.2).mul(pow(abs(dot(normalView, positionViewDirection)), 2)).mul(0.03).mul(lampOn);
  return m;
}
const GLOW_HEAD = 7, GLOW_TAIL = 4;
let glowTex = null;
const flameU = {k: uniform(0), t: uniform(0)};
const flameMats = {};
function flameMat(hex, core, smoke) {
  const key = hex + (core ? 'c' : '') + (smoke ? 's' : '');
  if (flameMats[key]) return flameMats[key];
  const m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: smoke ? THREE.NormalBlending : THREE.AdditiveBlending});
  const a = uv().y;
  const lick = sin(a.mul(core ? 11 : 16).sub(flameU.t.mul(core ? 48 : 62)).add(uv().x.mul(6.283).mul(3))).mul(0.35).add(0.65);
  const flick = sin(flameU.t.mul(core ? 47 : 31)).mul(0.1).add(sin(flameU.t.mul(73)).mul(0.08)).add(0.9);
  const edge = pow(abs(dot(normalView, positionViewDirection)), smoke ? 0.5 : core ? 0.8 : 1.4);
  const col = new THREE.Color('#' + hex);
  if (smoke) {
    m.colorNode = vec3(0.035, 0.034, 0.032);
    m.opacityNode = a.mul(4).min(1).mul(a.oneMinus().pow(0.7)).mul(edge).mul(lick.mul(0.5).add(0.5)).mul(0.95).mul(flameU.k);
  } else {
    const tint = vec3(col.r, col.g, col.b);
    m.colorNode = (core ? mix(vec3(1, 0.97, 0.9).mul(2.2), tint.mul(2.6), saturate(a.mul(1.8))) : tint.mul(2.4)).mul(flick);
    m.opacityNode = a.oneMinus().pow(core ? 1.6 : 1.1).mul(a.mul(12).min(1)).mul(edge).mul(lick).mul(flameU.k).mul(core ? 0.8 : 0.7);
  }
  return flameMats[key] = m;
}
function flameShape(R, len, smoke) {
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16, r = smoke ? R * (0.35 + 1.9 * t) * (1 - t * 0.2) : R * (0.7 + 1.5 * t) * Math.pow(1 - t, 0.85);
    pts.push(new THREE.Vector2(Math.max(r, 0.0005), t * len));
  }
  return new THREE.LatheGeometry(pts, 20);
}
function flames(car) {
  let g = car?.root.getObjectByName('snFlames');
  if (g) { for (const o of g.children) o.geometry?.dispose(); g.removeFromParent(); }
  let at = null;
  car?.root.traverse(o => { if (!at && o.userData.snFlames) at = o; });
  const f = at?.userData.snFlames;
  $('sn-flames-row').hidden = !f;
  S.flameOn = !!f;
  if (!f || /[?&]flames=0\b/.test(location.search)) return;
  g = new THREE.Group(); g.name = 'snFlames'; g.visible = false;
  const up = V3(0, 1, 0);
  for (const t of f.tips) {
    const dir = V3(...t.d).normalize(), q = new THREE.Quaternion().setFromUnitVectors(up, dir);
    const parts = f.smoke ? [[0.09, 1.4, false]] : [[0.04, 0.5, false], [0.022, 0.26, true]];
    for (const [r, len, core] of parts) {
      const m = new THREE.Mesh(flameShape(r, len, f.smoke), flameMat(f.c, core, f.smoke));
      m.quaternion.copy(q);
      m.position.set(...t.p).addScaledVector(dir, 0.005);
      m.renderOrder = 6;
      g.add(m);
    }
  }
  at.add(g);
}
const NEON_K = 1.4, NEON_FLOOR = 0.13, NEON_HIGH = 0.2;
function neon(car) {
  let g = car?.root.getObjectByName('snNeon');
  if (g) { g.geometry?.dispose(); g.material?.dispose(); g.removeFromParent(); }
  let at = null;
  car?.root.traverse(o => { if (!at && o.userData.snNeon) at = o; });
  const segs = at?.userData.snNeon;
  if (!segs || /[?&]neon=0\b/.test(location.search)) return;
  car.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(at), ground = at.worldToLocal(V3(0, box.min.y, 0)).y + 0.004;
  const m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: true});
  const q = positionLocal.xz;
  let c = vec3(0);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const t of segs.slice(0, 6)) {
    const a = vec2(t.a[0], t.a[2]), ba = vec2(t.b[0] - t.a[0], t.b[2] - t.a[2]), bb = Math.max((t.b[0] - t.a[0]) ** 2 + (t.b[2] - t.a[2]) ** 2, 1e-6);
    const pa = q.sub(a), h = saturate(dot(pa, ba).div(bb)), d = length(pa.sub(ba.mul(h)));
    const k = float(0.07).div(d.mul(d).add(0.07)).mul(smoothstep(0.5, 1.5, d).oneMinus()), col = new THREE.Color('#' + t.c);
    c = c.add(vec3(col.r, col.g, col.b).mul(k.mul(k).mul(0.9).add(k.mul(0.25))));
    x0 = Math.min(x0, t.a[0], t.b[0]); x1 = Math.max(x1, t.a[0], t.b[0]); z0 = Math.min(z0, t.a[2], t.b[2]); z1 = Math.max(z1, t.a[2], t.b[2]);
  }
  const F = footprint(); let foot = float(0);
  for (const w of F.wheels) { const e = positionWorld.xz.sub(w.xz).div(F.tyre); foot = max(foot, exp(dot(e, e).mul(-0.5)).mul(0.97)); }
  m.colorNode = c.mul(NEON_K).mul(foot.oneMinus());
  const geo = new THREE.PlaneGeometry(x1 - x0 + 3, z1 - z0 + 3);
  geo.rotateX(-Math.PI / 2); geo.translate((x0 + x1) / 2, ground, (z0 + z1) / 2);
  g = new THREE.Mesh(geo, m);
  g.name = 'snNeon'; g.renderOrder = 2; g.castShadow = g.receiveShadow = false; g.visible = !S.own;
  at.add(g);
}
function flameStep(now) {
  const g = S.flameOn && S.car?.root.getObjectByName('snFlames');
  if (!g) return;
  let k = S.flameHold ? 1 : 0;
  for (const at of S.flamePops || []) { const x = (now - at) / 130; if (x > 0 && x < 1) k = Math.max(k, Math.sin(Math.PI * Math.min(1, x * 1.6)) * (1 - x * 0.4)); }
  if (S.flamePops?.length && now - S.flamePops[S.flamePops.length - 1] > 200) S.flamePops = [];
  flameU.t.value = now / 1000;
  flameU.k.value = k ? k * (0.85 + 0.15 * Math.random()) : 0;
  g.visible = k > 0.01;
  if (k > 0 || S.flamePops?.length) poke(2);
}
const glowMats = {};
function glowMat(head) {
  if (!glowTex) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.07, 'rgba(255,255,255,0.9)'); g.addColorStop(0.16, 'rgba(255,255,255,0.2)'); g.addColorStop(0.45, 'rgba(255,255,255,0.02)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    glowTex = new THREE.CanvasTexture(c); glowTex.colorSpace = THREE.SRGBColorSpace;
  }
  return glowMats[head] ||= new THREE.SpriteMaterial({map: glowTex, color: head ? new THREE.Color().setRGB(...lampHead.value.toArray()).multiplyScalar(GLOW_HEAD * filmLight(true)) : new THREE.Color().setRGB(...lampTail.value.toArray()).multiplyScalar(GLOW_TAIL * filmLight(false)),
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false});
}
function beamsOn(on) {
  on ??= S.lamps && !!S.car && S.show !== 'person';
  for (const o of stage.beams.children) {
    if (o.isLight) o.intensity = on ? o.userData.on ?? o.intensity : 0;
    else if (o.material?.userData?.lampDisc) o.material.opacity = on ? 1 : 0;
  }
  lampOn.value = on ? 1 : 0;
  if (stage.roomLights) roomLamps();
}
function lampGlass() {
  const on = S.lamps && !!S.car && S.show !== 'person';
  lampOn.value = on ? 1 : 0;
  lampTints();
  for (const m of Object.values(glowMats)) m.opacity = on ? 1 : 0;
  beamsOn();
  if (!S.car) return;
  S.car.root.updateMatrixWorld(true);
  lampMid.value.set(0, 0, 0).applyMatrix4(S.car.root.matrixWorld);
  lampFwd.value.set(0, 0, -1).transformDirection(S.car.root.matrixWorld);
  const glows = [];
  S.car.root.traverse(o => { if (o.name === 'snGlow') glows.push(o.getWorldPosition(new THREE.Vector3())); });
  lampSpots.forEach((u, i) => { if (glows[i]) u.value.copy(glows[i]); else u.value.set(0, -99, 0); });
  lampNear.value = glows.length ? 1 : 0;
  S.car.root.traverse(o => { if (o.userData.snLamps) for (const m of [].concat(o.userData.snOrig)) if (m?.userData.snLamp && !m.userData.snLamp.glass) m.opacity = on ? Math.max(m.userData.snLamp.o, 0.9) : m.userData.snLamp.o; });
}

function missing() {
  if (S.stage) return;
  if (!EMBED) { msg('The model didn’t arrive. Press Vice Studio on the 3D view again.'); return; }
  msg(S.why || 'This model couldn’t be brought over.');
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'sn-go'; b.textContent = 'Go back';
  b.addEventListener('click', () => $('sn-leave').click());
  $('sn-msg').append(b);
}
async function fromHandoff() {
  const token = /[#&]t=([a-z0-9]+)/.exec(location.hash)?.[1], live = KIND;
  const label = k => (k === 'person' ? 'from Vice Versa, as dressed' : 'from Vice Versa, as built');
  let first = null;
  if (live) {
    msg('Taking the model from Vice Versa…');
    if (await takeLive(live, {label: label(live)}).catch(e => { console.error('Vice Studio', e); return false; })) first = {kind: live};
    else { missing(); return true; }
  } else if (token) {
    msg('Copying the model from Vice Versa…');
    for (let i = 0; i < 240 && !first; i++) {
      const v = await readKept('last').catch(() => null);
      if (v && v.token === token && v.glb) first = v; else await new Promise(r => setTimeout(r, 250));
    }
    if (!first) { missing(); return true; }
    await showModel(first.glb, first.kind, label(first.kind));
  }
  for (const k of PLACES[S.place].only ? [] : ['car', 'person']) {
    if (QS.get(k) || first?.kind === k || S[k]) continue;
    const v = await readKept(k).catch(() => null);
    if (v?.glb) await showModel(v.glb, k, label(k)).catch(e => console.error('Vice Studio', e));
  }
  if (first) setShow(S.car && S.person ? 'both' : first.kind, false);
  if (S.car && !QS.get('car') && !S.car.used) $('sn-babox').hidden = !(await readKept('carPrev').catch(() => null))?.glb;
  return !!(first || S.car || S.person);
}
function readKept(key) {
  return new Promise((ok, no) => {
    const r = indexedDB.open('vv-studio-next', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('h');
    r.onerror = () => no(r.error);
    r.onsuccess = () => {
      const db = r.result, t = db.transaction('h', 'readonly'), g = t.objectStore('h').get(key);
      g.onsuccess = () => { ok(g.result); db.close(); };
      g.onerror = () => { no(g.error); db.close(); };
    };
  });
}

const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
function download(blob, name) {
  if (!blob) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function wallpaper(w, h, save = true, shot = null) {
  await settled();
  for (let i = 0; i < 50 && S.finest === false && S.person && S.show !== 'car' && !S.exporting && !S.photo; i++) { $('sn-wall-note').textContent = 'One moment, the finest hair and clothes are on their way…'; await new Promise(r => setTimeout(r, 200)); }
  if (S.exporting || S.photo || (S.photoWait && !S.photoCancel)) { $('sn-wall-note').textContent = S.exporting ? 'A wallpaper is being drawn already.' : 'Photo mode is on: press Save there, or switch it off for a wallpaper.'; return null; }
  S.exporting = true; S.shot = shot?.box || null; reflectionScale();
  if (!STUDIO) frameDock();
  const note = $('sn-wall-note'), fov = camera.fov, aspect = camera.aspect;
  note.textContent = `Drawing ${w} × ${h}…`;
  await new Promise(r => setTimeout(r, 30));
  let blob = null;
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    S.scale = 1; passScale();
    camera.aspect = w / h;
    if (w / h < aspect && !shot) camera.fov = Math.min(80, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) * aspect / (w / h))));
    camera.updateProjectionMatrix();
    const n = shot?.frames || (S.fx.aa ? S.own ? 64 : 36 : 2);
    const step = i => { if (S.own && S.taau) S.taau.restWeight.value = 1 / (i + 1); draw(); };
    for (let i = 0; i < n - 1 && !shot?.signal?.aborted; i++) { step(i); shot?.note?.(i + 1, n); await new Promise(r => requestAnimationFrame(r)); }
    step(n - 1);
    if (!shot?.signal?.aborted) blob = await new Promise(r => renderer.domElement.toBlob(r, 'image/png'));
    if (save) download(blob, `vice-studio-${w}x${h}-${stamp()}.png`);
    note.textContent = blob ? `Saved ${w} × ${h}.` : 'The picture couldn’t be made at that size.';
  } catch (e) {
    console.error('Vice Studio wallpaper', e);
    note.textContent = 'The picture couldn’t be made: ' + (e?.message || e);
  }
  camera.fov = fov;
  S.exporting = false; S.shot = null;
  resize();
  return blob;
}

function photoRig(on) {
  if (stage.photoRig) {
    scene.remove(stage.photoRig);
    for (const light of stage.photoRig.children) light.dispose();
    stage.photoRig = null;
  }
  if (S.place === 'workshop') {
    stage.shop.trace(on);
    if (on) { stage.photoRig = new THREE.Group(); stage.photoRig.add(...stage.shop.lampList()); scene.add(stage.photoRig); }
    return;
  }
  const cards = S.place === 'cove' ? stage.coveCards : S.place === 'emerald' ? stage.emeraldCards : null;
  if (!cards) return;
  stage.blob.visible = !on && !!S.car && S.show !== 'person';
  if (!on) return;
  const rig = stage.photoRig = new THREE.Group();
  scene.add(rig);
  for (const card of cards) {
    const {width, height} = card.geometry.parameters;
    const light = new THREE.RectAreaLight(card.material.emissive, 3 * card.material.emissiveIntensity, width, height);
    card.getWorldPosition(light.position);
    light.lookAt(0, .8, 0);
    light.visibleToCameraRays = false;
    rig.add(light);
  }
}
function photoPrep(on) {
  photoRig(on);
  traceMats(on);
  if (stage.bayDeck) stage.bayDeck.material = on ? stage.bayMatte : stage.bayPolish;
  const P = PLACES[S.place];
  if (stage.sky) stage.sky.visible = !on;
  if (stage.garage) { stage.dome.visible = stage.city.visible = stage.sea.visible = !on; stage.cityWin.visible = !on && !!P.garage && TOD[P.garage].win > 0; }
  stage.floor.material = on ? stage.plain : stage.floorMat; if (stage.gFloor) stage.gFloor.material = on ? stage.plain : stage.gFloorMat;
  stage.plain.roughness = on ? 0.2 : 0.5;
  if (S.place === 'sunset') { stage.catcher.visible = !on; stage.floor.visible = on; }
  if (on) {
    noFog();
    if (P.garage) { const t = hdr[P.garage === 'night' ? 'studio' : 'sunset']; scene.background = t || scene.background; scene.backgroundIntensity = P.garage === 'night' ? 0.02 : 1; }
    scene.environment = hdr[P.hdr || (P.garage === 'night' ? 'studio' : 'sunset')] || scene.environment;
    scene.environmentIntensity = P.garage === 'night' ? 0.1 : P.own ? 0 : P.amb ?? 1;
    if (P.own) scene.environment = hdr.studio || null;
  } else {
    scene.backgroundIntensity = 1;
    if (P.garage) scene.background = new THREE.Color(0x000000);
    else if (S.place === 'cove' || P.own) noFog();
    else if (S.place !== 'sunset') fogOf(P.bg);
  }
}
const traceHad = new Map();
function traceKeep() { scene.traverse(o => { const g = o.geometry; if (o.isMesh && g?.attributes && !traceHad.has(g)) traceHad.set(g, new Set(Object.keys(g.attributes))); }); }
function traceDrop() {
  const hit = new Set();
  for (const [g, had] of traceHad) for (const k of Object.keys(g.attributes)) if (!had.has(k)) { g.deleteAttribute(k); hit.add(g); }
  traceHad.clear();
  if (hit.size) scene.traverse(o => { if (hit.has(o.geometry)) for (const m of [].concat(o.material)) if (m) m.needsUpdate = true; });
}
async function ownPhoto() {
  const a = camera.aspect, w = a < 1 ? Math.round(3840 * a) : 3840, h = a < 1 ? 3840 : Math.round(3840 / a);
  const say = t => { $('sn-photo-note').textContent = t; msg(t); };
  say(`Taking the photo, ${w} × ${h}…`);
  const done = await wallpaper(w, h) ? `Photo saved, ${w} × ${h}.` : $('sn-wall-note').textContent;
  say(done);
  setTimeout(() => { if ($('sn-msg').textContent === done) msg(''); }, 3500);
}
async function photoOn() {
  if (S.own) return ownPhoto();
  if (!renderer.backend?.isWebGPUBackend) { $('sn-photo-note').textContent = 'Photo mode needs the newer 3D engine: switch it on under Effects (a recent Chrome or Edge has it). Wallpaper works everywhere.'; return; }
  if (!S.car && !S.person) { $('sn-photo-note').textContent = 'Load a model first.'; return; }
  if (S.photoWait) {
    S.photoCancel = !S.photoCancel;
    $('sn-photo').setAttribute('aria-pressed', String(!S.photoCancel));
    $('sn-photo-note').textContent = S.photoCancel ? '' : 'Photo starts once the model is built…';
    return;
  }
  if (pipes.wait || S.standing || S.exporting) {
    $('sn-photo').setAttribute('aria-pressed', 'true');
    $('sn-photo-note').textContent = 'Photo starts once the model is built…';
    S.photoWait = true; S.photoCancel = false;
    try { do { await settled(); while (S.exporting) await new Promise(r => setTimeout(r, 50)); } while (pipes.wait || S.standing || S.exporting); }
    finally { S.photoWait = false; }
    if (S.photoCancel) { S.photoCancel = false; $('sn-photo').setAttribute('aria-pressed', 'false'); return; }
  }
  $('sn-photo').setAttribute('aria-pressed', 'true');
  $('sn-photo-note').textContent = 'Building the light paths (a few seconds on a big car)…';
  const my = S.photoSeq = (S.photoSeq || 0) + 1;
  try {
    if (PLACES[S.place].garage) await loadHdr(PLACES[S.place].garage === 'night' ? 'studio' : 'sunset');
    const {WebGPUPathTracer} = await import('./vendor/three-gpu-pathtracer/src/webgpu/WebGPUPathTracer.js');
    pt ||= new WebGPUPathTracer(renderer);
    pt.maxBounces = 8;
    pt.adaptiveFrameBudget = !!renderer.backend.trackTimestamp;
    pt.renderScale = Math.min(1, S.res);
    S.fly = null;
    photoPrep(true);
    S.photo = true; ptReady = false;
    if (!STUDIO) frameDock();
    traceKeep();
    await pt.setScene(scene, camera);
    if (!S.photo || my !== S.photoSeq) { if (!S.photo) $('sn-photo-note').textContent = ''; return; }
    ptReady = true;
    S.samples = 0;
    $('sn-save-picture').disabled = false;
    $('sn-photo-note').textContent = 'Path tracing. Hold still and it sharpens. Press Photo again to go back.';
  } catch (e) {
    console.error('Photo mode', e);
    if (my !== S.photoSeq) return;
    $('sn-photo-note').textContent = 'Photo mode couldn’t start: ' + (e?.message || e);
    await photoOff();
  }
}
async function photoOff() {
  S.photo = false; ptReady = false;
  if (!STUDIO) frameDock();
  traceDrop();
  photoPrep(false);
  $('sn-photo').setAttribute('aria-pressed', 'false');
  $('sn-save-picture').disabled = true;
  if (S.place === 'sunset') { stage.floor.visible = false; stage.catcher.visible = true; scene.environment = hdr.sunset; scene.environmentIntensity = PLACES.sunset.env; }
  lightMap();
  poke();
}
function savePicture() {
  if (!(S.photo && ptReady)) return;
  pt.renderSample();
  renderer.domElement.toBlob(b => download(b, 'vice-studio-photo-' + stamp() + '.png'), 'image/png');
}

let shadowSum = NaN;
function shadowStep() {
  if (!stage.key) return;
  const live = QS.get('shadows') === 'live', lamps = [];
  scene.updateMatrixWorld();
  let h = 0, n = 0;
  const add = v => { h = (Math.imul(h, 31) + Math.round(v * 8192)) | 0; };
  const place = o => { const e = o.matrixWorld.elements; for (let i = 0; i < 15; i++) if (i % 4 !== 3) add(e[i]); n++; };
  scene.traverseVisible(o => {
    if (o.isBone) place(o);
    else if (o.isLight && o.castShadow) { lamps.push(o); place(o); if (o.target) place(o.target); add(o.shadow.mapSize.x); }
    else if (o.isMesh && o.castShadow) {
      place(o); add(o.geometry.id);
      if (o.morphTargetInfluences) for (const w of o.morphTargetInfluences) add(w);
    }
  });
  add(n);
  const changed = h !== shadowSum;
  shadowSum = h;
  for (const l of lamps) { l.shadow.autoUpdate = live; if (changed || !l.shadow.map) l.shadow.needsUpdate = true; }
}
const eyeAt = new THREE.Matrix4(), eyeNow = new THREE.Matrix4(), wayAt = new THREE.Vector3(), wayNow = new THREE.Vector3(), stoodAt = new THREE.Vector3();
function turned() {
  camera.updateMatrixWorld(); eyeNow.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
  const same = eyeNow.equals(eyeAt); eyeAt.copy(eyeNow); return !same;
}
const near = more => camera.getWorldDirection(wayNow).dot(wayAt) > (more ? 0.99985 : 0.9994) && (!more || camera.position.distanceTo(stoodAt) < 0.017 * camera.position.distanceTo(controls.target));
const glides = m => { if (renderer.backend?.isWebGPUBackend && QS.get('glide') !== '0') glide(THREE, renderer, m, () => S.glide); };
function draw() {
  const can = S.up && !S.sharp && !S.photo && !S.exporting && S.depthOf && renderer.backend?.isWebGPUBackend && QS.get('between') !== '0', go = turned();
  S.glide = can && go && !S.sweep.play;
  if (!can) { S.mid?.drop(); return drawAll(() => pipeline.render()); }
  const mid = S.mid ||= between(THREE, renderer), fast = S.ms && S.ms < 11.5, n = S.every ?? (fast ? 6 : 4), sure = S.every ?? (fast ? 3 : 2);
  if (go && !S.sweep.play && !S.flameHold && !S.flamePops?.length && (S.midN = (S.midN || 0) + 1) < n && near(S.midN >= sure) && mid.show(camera, S.depthOf.value)) return;
  S.midN = 0; camera.getWorldDirection(wayAt); stoodAt.copy(camera.position);
  drawAll(() => mid.real(() => pipeline.render(), camera));
}
function drawAll(render) {
  shadowStep(); ownStep();
  const who = S.own && !S.photo && S.show !== 'car' && S.depthOf ? S.own.who : null;
  who?.sift(camera);
  try { render(); } finally { who?.sifted(S.depthOf.value, camera); }
}

function frame(now = performance.now()) {
  if (S.asleep) return;
  const f0 = performance.now();
  frameBody(now);
  const took = performance.now() - f0;
  if (took > 30) mark('slow frame ' + Math.round(took) + ' ms');
}
function frameBody(now) {
  let q = performance.now();
  stage.roomEnv.sync();
  if (performance.now() - q > 20) mark('roomEnv.sync ' + Math.round(performance.now() - q));
  if (S.car) shadeU.inv.value.copy(S.car.root.matrixWorld).invert();
  if (pipes.wait) return;
  if (S.exporting || S.compiling) return;
  if ((S.frames = (S.frames || 0) + 1) % 120 === 0) { mark('keepShaders'); keepShaders(); }
  flyStep(now);
  sweepStep(now);
  flameStep(now);
  roomLamps();
  q = performance.now();
  if (S.stage) follow();
  else if (controls.update()) poke();
  if (!S.stage && !S.inside && !S.photo && roomy()) { const p = indoors(camera.position, controls.target); if (p !== camera.position && p.distanceToSquared(camera.position) > 1e-6) { camera.position.copy(p); camera.lookAt(controls.target); } }
  if (S.place === 'workshop' && stage.shop) stage.shop.look(camera.position, controls.target);
  if (performance.now() - q > 20) mark('controls ' + Math.round(performance.now() - q));
  if (S.more?.step(now)) poke(2);
  const live = S.photo || S.settle > 0 || controls.autoRotate || !!S.fly || !!S.sweep.play;
  const resting = !S.photo && S.settle > 0 && S.settle <= 14 && !controls.autoRotate && !S.fly && !S.sweep.play;
  if (resting !== !!S.sharp && (resting || S.settle > 14)) { S.sharp = resting; sharpness(); if (resting) S.settle = 14; }
  if (S.photo && ptReady) {
    pt.renderSample();
    if (now - S.sampleAt > 1000) {
      S.sampleAt = now;
      pt.getSampleCountsAsync().then(c => { S.samples = Math.round(c.avg || 0); }).catch(() => {});
    }
  } else if (!S.photo && live) {
    if (S.vx && !S.sweep.play) {
      const k = vxKey() + '|' + (S.vxRoom || 0);
      if (k !== S.vxKey) { S.vxKey = k; vxSkip(); vxBounds(S.vx); S.vx.needsUpdate = true; mark('vx grid'); }
    }
    if (S.taau) {
      S.restN = resting && !(S.own && S.stir) && QS.get('rest') !== 'old' ? (S.restN || 0) + 1 : 0;
      S.stir = false;
      S.taau.restWeight.value = S.restN ? 1 / S.restN : 0;
    }
    const t0 = performance.now();
    draw(); S.settle--;
    if (S.own && S.restN && S.restN < 32 && S.settle < 1) S.settle = 1;
    const took = performance.now() - t0;
    if (took > 30) mark('slow draw ' + Math.round(took) + ' ms');
    S.rasterFrames = (S.rasterFrames || 0) + 1;
    if (S.rasterFrames === 30 && renderer.backend?.isWebGPUBackend && !S.slowBuild && allBlack()) fallBack('the picture stayed black');
  }
  if (live) S.frames++;
  if (live && S.at2) (S.gaps ||= []).push((now - S.at2) / 2);
  S.at2 = live ? S.at : 0; S.at = live ? now : 0;
  if (live !== !S.idle) { S.idle = !live; if (S.idle) hud(now, true); S.last = now; S.count = 0; }
  S.count = (S.count || 0) + (live ? 1 : 0);
  if (live && now - S.last >= 500) {
    S.fps = Math.round(S.count * 1000 / (now - S.last)); S.ms = (now - S.last) / S.count; S.count = 0; S.last = now;
    if (S.gaps?.length >= 8) { const g = [...S.gaps].sort((a, b) => a - b); S.ms = g[g.length >> 1]; }
    S.gaps = [];
    hud(now, false);
    if (S.auto && !S.photo) {
      S.slow = S.ms > 26 ? S.slow + 1 : 0; S.fast = S.ms < 15 ? S.fast + 1 : 0;
      if (S.slow >= 3 && S.dyn > 0.7) { S.dyn = Math.max(0.7, S.dyn - 0.15); S.slow = 0; resize(); }
      else if (S.slow >= 4 && S.pick === 'auto' && DOWN[S.level] && !(S.guess === 'full' && S.level === 'balanced')) {
        const to = DOWN[S.level];
        if (S.guess !== 'full') store.set('level', to);
        setLevel(to, 'Switched to ' + LEVELS[to].name + ' to keep it smooth on this computer.');
        $('fx-level').value = 'auto';
      }
      else if (S.fast >= 6 && S.dyn < 1) { S.dyn = Math.min(1, S.dyn + 0.15); S.fast = 0; resize(); }
      if (!S.sharp) S.crawl = STAGE && S.level === 'lite' && S.dyn <= 0.7 && S.ms > 50 ? (S.crawl || 0) + 1 : 0;
      if (S.crawl >= 8) { S.crawl = 0; window.parent.SGExtras3D?.stageSlow?.(); }
    }
  }
}
function gpuName() {
  if (S.gpuCard) return S.gpuCard;
  try { const gl = renderer.backend?.gl, x = gl?.getExtension('WEBGL_debug_renderer_info'); if (x) S.gpuCard = String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)).slice(0, 90); } catch {  }
  return S.gpuCard || '';
}
function builtIn(name) {
  return !!name && !/nvidia|geforce|rtx|quadro|radeon rx|radeon pro|arc a\d/i.test(name)
    && /intel|iris|uhd|vega|radeon\(tm\) graphics|radeon graphics|[678]\d0m|apple|microsoft basic|swiftshader|llvmpipe/i.test(name);
}
function gpuWarn() {
  const el = $('fx-gpu-warn'); if (!el) return;
  const name = gpuName(), bad = builtIn(name) && QS.get('gpuwarn') !== '0';
  el.hidden = !bad;
  if (bad) el.textContent = `Running on the built-in graphics (${name}), not the gaming card. Fix: open chrome://flags/#force-high-performance-gpu (Brave: brave://flags/#force-high-performance-gpu), set it to Enabled, restart the browser. Also: laptop plugged in, its GPU mode set to the gaming card only, Energy Saver off.`;
}
async function bench() {
  const out = $('fx-bench-out'), btn = $('fx-bench'), raf = () => new Promise(r => requestAnimationFrame(r));
  btn.disabled = true; out.hidden = false; out.textContent = 'Speed test running… leave the page alone for about 20 seconds.';
  const lines = [], ms = v => Math.round(v), now = () => performance.now();
  const api = renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
  lines.push(`Card: ${gpuName() || 'not told'}${builtIn(gpuName()) ? ' (BUILT-IN graphics)' : ''}`, `${api} · ${LEVELS[S.level].name} · ${renderer.domElement.width}x${renderer.domElement.height} · light ${S.light} · colour ${S.tone}`);
  if (S.car) lines.push(`Car: ${S.car.label || 'loaded'} · ${S.car.stats || ''}${S.car.shade ? ` · shade ${S.car.shade.ms} ms` : ''}`);
  const settle = S.settle; S.settle = 1e9;
  const frames = async n => { const t = []; let a = await raf().then(now); for (let i = 0; i < n; i++) { const b = await raf().then(now); t.push(b - a); a = b; } return t; };
  const until2 = async () => { await raf(); await raf(); };
  try {
    const spin = controls.autoRotate, sp = controls.autoRotateSpeed; controls.autoRotate = true; controls.autoRotateSpeed = 6; poke();
    await frames(10);
    const t = (await frames(240)).sort((x, y) => x - y), avg = t.reduce((a, b) => a + b, 0) / t.length;
    controls.autoRotate = spin; controls.autoRotateSpeed = sp;
    lines.push(`Turning: ${ms(1000 / avg)} fps average · ${avg.toFixed(1)} ms · slowest 5% ${t[Math.floor(t.length * 0.95)].toFixed(1)} ms · worst ${ms(t[t.length - 1])} ms`);
    const lamps = v => { const b = $('sn-lamps'); b.checked = v; b.dispatchEvent(new Event('change')); };
    const was = S.lamps; let a = now(); lamps(!was); await until2(); const on = now() - a;
    a = now(); lamps(was); await until2();
    lines.push(`Lights ${was ? 'off' : 'on'}: ${ms(on)} ms · back: ${ms(now() - a)} ms`);
    const L0 = S.light; S.light = L0 === 'photo' ? 'classic' : 'photo';
    a = now(); await setPlace(S.place); await until2(); const l1 = now() - a;
    S.light = L0; a = now(); await setPlace(S.place); await until2();
    lines.push(`Studio light ${L0 === 'photo' ? 'Classic' : 'Photo'}: ${ms(l1)} ms · back: ${ms(now() - a)} ms`);
    const home = S.place, other = home === 'studio' ? 'neon' : 'studio';
    a = now(); await setPlace(other); await until2(); const p1 = now() - a;
    a = now(); await setPlace(home); await until2();
    lines.push(`Place ${other}: ${ms(p1)} ms · back to ${home}: ${ms(now() - a)} ms`);
  } catch (e) { lines.push('Stopped: ' + (e?.message || e)); }
  S.settle = settle; poke();
  lines.push(`Memory: ${performance.memory ? ms(performance.memory.usedJSHeapSize / 1048576) + ' MB page' : 'not told'} · ${new Date().toLocaleString()}`);
  out.textContent = lines.join('\n'); btn.disabled = false; $('fx-bench-copy').hidden = false;
  console.info('Vice Studio speed test\n' + out.textContent);
}
function hud(now, idle) {
  const w = renderer.domElement.width, h = renderer.domElement.height, api = renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
  $('sn-hud').textContent = (S.photo ? `PHOTO · ${S.samples} samples  ${S.fps} fps` : idle ? 'STILL · resting (nothing to draw)' : `LIVE  ${S.fps} fps · ${S.ms.toFixed(1)} ms`)
    + `\n${w}×${h}${S.up && S.scaleAt < 1 ? ' (drawn at ' + Math.round(S.scaleAt * 100) + '%, upscaled)' : ''} · ${api}${api === 'WebGPU' && S.gpuCard ? ' (' + S.gpuCard + ')' : ''} · ${LEVELS[S.level].name}${S.dyn < 1 ? ' · auto ' + Math.round(S.dyn * 100) + '%' : ''}`;
}

function reflectionScale() {
  if (S.reflections) S.reflections.resolutionScale = (S.place === 'cove' && !S.sharp && !S.exporting && QS.get('fullSSR') !== '1' ? .5 : 1) * (S.scaleAt || 1);
}
function sharpness() {
  mark('sharpness ' + !!S.sharp);
  reflectionScale();
  const w = innerWidth, h = innerHeight, full = Math.min(2, S.res);
  const L = LEVELS[S.level], px = STUDIO || S.stage ? (L.turn || L.px) * (S.show === 'car' ? 0.8 : 1) : L.px;
  const r = S.sharp || S.exporting ? full : Math.min(full, Math.max(STUDIO ? 0.5 : L.low, Math.sqrt(px / (w * h)))) * S.dyn;
  if (S.up && pipeline) {
    S.scale = Math.min(1, r / full);
    const was = S.scaleAt;
    let sized = false;
    if (Math.abs(renderer.getPixelRatio() - full) >= 0.01) { renderer.setPixelRatio(full); renderer.setSize(w, h, false); sized = true; }
    passScale();
    return sized || was !== S.scaleAt;
  }
  if (Math.abs(renderer.getPixelRatio() - r) < 0.01) return false;
  renderer.setPixelRatio(r);
  renderer.setSize(w, h, false);
  return true;
}
function resize(still = false) {
  mark('resize');
  if (pipes.wait && still !== true) { pipes.resize = true; return; }
  const w = innerWidth, h = innerHeight;
  S.sharp = false;
  renderer.setPixelRatio(1e-3);
  sharpness();
  camera.aspect = w / h;
  frameDock();
  if (S.photo && ptReady) pt.updateCamera();
  if (pipeline && !S.photo && !S.exporting && !pipes.wait && still !== true) { try { draw(); } catch {  } }
  poke();
}

function wire() {
  const on = (sel, ev, fn) => { for (const b of document.querySelectorAll(sel)) b.addEventListener(ev, e => fn(b, e)); };
  on('[data-env]', 'click', b => setPlace(b.dataset.env).catch(e => msg('Couldn’t load that place: ' + e.message)));
  $('sn-room')?.addEventListener('change', e => setPlace(e.target.value).catch(er => msg('Couldn’t load that place: ' + er.message)));
  on('[data-show]', 'click', b => roomFor(b.dataset.show).then(() => setShow(b.dataset.show)));
  on('[data-view]', 'click', b => view(b.dataset.view));
  on('[data-wall]', 'click', b => { const [w, h] = b.dataset.wall.split('x').map(Number); wallpaper(w, h); });
  on('[data-finish]', 'click', b => {
    S.finish = b.dataset.finish; S.finishPicked = true;
    for (const x of document.querySelectorAll('[data-finish]')) x.setAttribute('aria-pressed', String(x === b));
    applyPaint();
    if (S.car && asyncPipes()) buildAlongside(S.car.root, '').catch(e => console.warn('Vice Studio', e));
  });
  $('sn-colour').addEventListener('input', () => { $('sn-recolour').checked = true; applyPaint(); });
  $('sn-recolour').addEventListener('change', applyPaint);
  for (const k of Object.keys(S.fx)) $('fx-' + k).addEventListener('change', e => { S.fx[k] = e.target.checked; buildPipeline(); fxBuilt(false); });
  $('fx-level').value = S.pick;
  const ticks = () => { for (const k of Object.keys(S.fx)) $('fx-' + k).checked = S.fx[k]; $('fx-level').value = S.pick; $('fx-auto').checked = S.auto; $('sn-spin').checked = controls.autoRotate; $('sn-lamps').checked = S.lamps; $('sn-sweep-on').checked = S.sweep.on; };
  const soon = () => { ticks(); setTimeout(ticks, 0); setTimeout(ticks, 800); };
  addEventListener('pageshow', soon);
  soon();
  $('fx-level').addEventListener('change', e => {
    S.pick = e.target.value; store.set('pick', S.pick);
    if (S.pick === 'auto') { const g = guessLevel(); store.set('level', g); setLevel(g, 'Picked for this graphics card: ' + LEVELS[g].name + '.'); }
    else setLevel(S.pick);
  });
  $('fx-level-note').textContent = S.pick === 'auto' ? 'Picked for this graphics card: ' + LEVELS[S.level].name + '.' : '';
  $('fx-res').addEventListener('change', e => { S.res = Number(e.target.value) || 1; resize(); });
  $('fx-light').value = S.light;
  $('fx-bench').addEventListener('click', bench);
  $('fx-bench-copy').addEventListener('click', () => navigator.clipboard?.writeText($('fx-bench-out').textContent).then(() => { $('fx-bench-copy').textContent = 'Copied'; }, () => {}));
  gpuWarn();
  $('fx-light').addEventListener('change', async e => { S.light = e.target.value === 'photo' ? 'photo' : 'classic'; store.set('light', S.light); await setPlace(S.place); });
  $('fx-tone').value = S.tone;
  $('fx-tone').addEventListener('change', async e => {
    S.tone = TONES[e.target.value] ? e.target.value : 'aces'; store.set('tone', S.tone);
    toneSet(); await setPlace(S.place); buildPipeline(); fxBuilt(false);
  });
  $('fx-gpu').checked = !!renderer.backend?.isWebGPUBackend;
  $('fx-gpu').disabled = !('gpu' in navigator);
  $('fx-gpu').addEventListener('change', e => { store.set('gpu', e.target.checked ? '1' : '0'); const u = new URL(location.href); u.searchParams.delete('gpu'); u.searchParams.delete('gl'); location.replace(u.href); });
  $('fx-auto').addEventListener('change', e => { S.auto = e.target.checked; if (!S.auto) { S.dyn = 1; resize(); } });
  $('sn-cmp').addEventListener('input', e => {
    const v = Number(e.target.value) / 100;
    split.value = v;
    $('sn-split').hidden = !(v > 0);
    poke();
  });
  $('sn-spin').addEventListener('change', e => { S.fly = null; controls.autoRotate = e.target.checked; poke(); });
  $('sn-reset').addEventListener('click', () => { cabin(false); if (S.home) flyTo(S.home.p, S.home.t, 700); });
  const sweepOn = on2 => { S.sweep.on = on2; $('sn-sweep-on').checked = on2; if (!on2) { S.sweep.play = 0; $('sn-sweep-go').setAttribute('aria-pressed', 'false'); } sweepPlace(); stage.sweep.visible = on2; };
  $('sn-sweep-on').addEventListener('change', e => sweepOn(e.target.checked));
  $('sn-sweep').addEventListener('input', e => { S.sweep.play = 0; $('sn-sweep-go').setAttribute('aria-pressed', 'false'); S.sweep.t = Number(e.target.value) / 100; sweepOn(true); });
  $('sn-sweep-go').addEventListener('click', e => { sweepOn(true); S.sweep.play = performance.now(); e.currentTarget.setAttribute('aria-pressed', 'true'); poke(); });
  $('sn-lamps').addEventListener('change', e => { S.lamps = e.target.checked; lampGlass(); poke(); });
  $('sn-rev').addEventListener('click', () => { const t = performance.now(); S.flamePops = [t, t + 190, t + 450]; poke(); });
  $('sn-flames-hold').addEventListener('change', e => { S.flameHold = e.target.checked; poke(); });
  try { const t = Number(localStorage.getItem('vv-sn-top')); if (Number.isFinite(t) && localStorage.getItem('vv-sn-top') !== null) S.top = Math.min(2, Math.max(0, t)); } catch {  }
  $('sn-top').value = String(Math.round(topOf() * 100));
  topLight();
  $('sn-top').addEventListener('input', e => { S.top = Number(e.target.value) / 100; try { localStorage.setItem('vv-sn-top', String(S.top)); } catch {  } topLight(); });
  $('sn-stand').addEventListener('input', e => { S.stand = Number(e.target.value); place(); poke(); });
  $('sn-turn').addEventListener('input', e => { S.turn = Number(e.target.value); place(); poke(); });
  $('sn-photo').addEventListener('click', () => (S.photo ? photoOff() : photoOn()));
  document.documentElement.toggleAttribute('data-no-gpu', !navigator.gpu);
  $('sn-photo-tab').addEventListener('click', () => { if (!STUDIO && UPRIGHT.matches) sheet(true); $('sn-photo').scrollIntoView({block: 'center'}); $('sn-photo').click(); });
  $('sn-save-picture').addEventListener('click', savePicture);
  for (const kind of ['car', 'person']) $('sn-file-' + kind).addEventListener('change', async e => {
    const f = e.target.files?.[0];
    if (!f) return;
    try { await showModel(await f.arrayBuffer(), kind, f.name); } catch (err) { msg('Couldn’t read that file: ' + (err?.message || err)); }
  });
  const bare = b => { $('sn').classList.toggle('bare', b); $('sn-show').hidden = !b; if (!STUDIO) frameDock(); };
  const scene = on => { document.documentElement.toggleAttribute('data-scene-open', on); $('sn-panel').inert = !on; $('sn-panel').hidden = !on; $('sn-scene-tab')?.setAttribute('aria-pressed', String(on)); };
  $('sn-scene-tab')?.addEventListener('click', () => scene(!document.documentElement.hasAttribute('data-scene-open')));
  const sheet = on => { document.documentElement.toggleAttribute('data-scene-open', on); $('sn-panel-tab').setAttribute('aria-expanded', String(on)); frameDock(); };
  $('sn-panel-tab').addEventListener('click', () => sheet(!document.documentElement.hasAttribute('data-scene-open')));
  $('sn-hide').addEventListener('click', () => STUDIO ? scene(false) : UPRIGHT.matches ? sheet(false) : bare(true));
  $('sn-ba').addEventListener('click', () => before(!(S.baBusy ? S.baWant : S.before)));
  $('sn-show').addEventListener('click', () => bare(false));
  viewBar();
  addEventListener('keydown', e => {
    if (e.defaultPrevented || e.target?.tagName === 'INPUT' || e.target?.tagName === 'SELECT') return;
    if (!STUDIO && (e.key === 'h' || e.key === 'H')) bare(!$('sn').classList.contains('bare'));
    if (STUDIO && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'l' || e.key === 'L')) scene(!document.documentElement.hasAttribute('data-scene-open'));
    if (STUDIO && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'p' || e.key === 'P')) $('sn-sc-photo').click();
    if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'e' || e.key === 'E')) S.edit?.show(!S.edit.open);
    if ((e.key === 'b' || e.key === 'B') && !$('sn-babox').hidden) before(!(S.baBusy ? S.baWant : S.before));
    const v = {1: 'hero', 2: 'side', 3: 'front', 4: 'rear', 5: 'wheel-front', 6: 'wheel-rear', 7: 'top'}[e.key];
    if (v) view(v);
  });
}

function viewBar() {
  const bar = $('sn-scene'), pop = $('sn-scene-pop'), pl = $('sn-sc-place');
  if (!bar) return;
  const open = on => { pop.hidden = !on; pl.setAttribute('aria-expanded', String(on)); };
  pl.addEventListener('click', e => { e.stopPropagation(); open(pop.hidden); });
  pop.addEventListener('click', e => { if (e.target.closest('[data-env]')) open(false); });
  addEventListener('pointerdown', e => { if (!pop.hidden && !e.target.closest('#sn-scene-pop, #sn-sc-place')) open(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape') open(false); });
  const tog = (id, box) => $(id).addEventListener('click', () => { const c = $(box); c.checked = !c.checked; c.dispatchEvent(new Event('change')); tick(); });
  tog('sn-sc-lamps', 'sn-lamps');
  tog('sn-sc-spin', 'sn-spin');
  let turnAt = 0;
  if (STUDIO) initPhoto({$, frame: on => { S.shoot = on; frameDock(); }, strong: () => S.level === 'full' && !!renderer?.backend?.isWebGPUBackend});
  if (STUDIO) initPad({press: padKey, used: on => dispatchEvent(new CustomEvent('vc-pad', {detail: on})), turn(x, y) {
    if (S.photo) return;
    const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    controls.dispatchEvent({type: 'start'});
    s.theta -= x * 0.04; s.phi = Math.min(controls.maxPolarAngle, Math.max(0.15, s.phi - y * 0.025));
    camera.position.copy(controls.target).add(V3().setFromSpherical(s));
    controls.update(); poke();
  }});
  function padKey(k) {
    const send = key => document.dispatchEvent(new KeyboardEvent('keydown', {key, bubbles: true, cancelable: true}));
    if (k === 'Y') return $('sn-sc-photo').click();
    if (S.shoot && k !== 'Escape') {
      const bs = [...$('vc-photo').querySelectorAll('button')].filter(b => !b.hidden), i = Math.max(0, bs.indexOf(document.activeElement));
      if (k === 'A') bs[i].click(); else if (/^Arrow/.test(k)) bs[(i + (/Right|Down/.test(k) ? 1 : -1) + bs.length) % bs.length].focus();
      return;
    }
    const open = document.querySelector('.vc-part:not([hidden])'), ask = open?.querySelector('.vc-p-exp:not([hidden])');
    if (k === 'A') return ask ? ask.click() : send(open ? 'Escape' : 'Enter');
    send(k);
  }
  $('sn-sc-cam').addEventListener('click', () => { const vs = [...bar.querySelectorAll('[data-view]:not([hidden])')]; if (vs.length) vs[turnAt = (turnAt + 1) % vs.length].click(); });
  $('sn-sc-ba').addEventListener('click', () => { $('sn-ba').click(); setTimeout(tick, 50); });
  function tick() {
    $('sn-sc-lamps').setAttribute('aria-pressed', String($('sn-lamps').checked));
    $('sn-sc-spin').setAttribute('aria-pressed', String($('sn-spin').checked));
    $('sn-sc-ba').hidden = $('sn-babox').hidden;
    $('sn-sc-ba').setAttribute('aria-pressed', $('sn-ba').getAttribute('aria-pressed') || 'false');
    $('sn-sc-place-n').textContent = PLACE_NAME[S.place] || 'Place';
  }
  tick();
  new MutationObserver(tick).observe($('sn-panel'), {attributes: true, subtree: true, attributeFilter: ['aria-pressed', 'hidden']});
  for (const id of ['sn-lamps', 'sn-spin']) $(id).addEventListener('change', tick);
  setInterval(tick, 1500);
}

start().catch(e => { console.error('Vice Studio', e); msg('Vice Studio couldn’t start: ' + (e?.message || e)); });
