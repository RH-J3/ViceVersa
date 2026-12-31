// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
export const NAME = 'lighting';
export const LANE = 'B';
export const MOODS = Object.freeze([['den', 'Dressing room'], ['neutral', 'Neutral'], ['daylight', 'Daylight'], ['sunset', 'Sunset'], ['neon', 'Neon night'],
  ['spotlight', 'Spotlight'], ['mono', 'Monochrome'], ['overcast', 'Overcast'], ['pastel', 'Pastel morning'], ['storm', 'Storm light'],
  ['poolside', 'Poolside']]);
export const BACKDROPS = Object.freeze([['den', 'Dressing room'], ['plain', 'Plain'], ['gradient', 'Gradient'], ['room', 'Walk-in wardrobe'], ['transparent', 'Transparent']]);
export const SHOP = 'shop';
export const MAX_LIGHTS = 3;
export const ASPECTS = Object.freeze([['1:1', 1, 1, 'Square'], ['4:5', 4, 5, 'Portrait'], ['9:16', 9, 16, 'Story'], ['16:9', 16, 9, 'Wide']]);
export const PHOTO_MAX = 4096;
export const PHOTO_SIZES = Object.freeze([[1080, 'Small'], [2048, 'Large'], [4096, 'Huge']]);
export const DEFAULTS = Object.freeze({mood: 'den', backdrop: 'den', colour: '#1b222b', lights: []});

export const RIGS = Object.freeze({
  den: {lights: [{c: '#ffe6cd', i: 3.1, az: -34, el: 36, spot: {angle: 0.34, penumbra: 1}}, {c: '#ffc48a', i: 0.55, az: 62, el: 8}, {c: '#ffb878', i: 2.3, az: 158, el: 38},
    {c: '#ffb878', i: 1.5, az: -160, el: 42}, {c: '#ff3f98', i: 1.5, az: -104, el: 12}],
    hemi: null, env: 0.85, exposure: 1, ground: 0.9, tint: '#2b1d1a', studio: true, look: [1.1, 1, 0.004, 0.05],
    lobes: [{c: '#fff6ec', e: 2.3, az: -47, el: 26, r: 16, n: 4, blur: 0.006, big: true}, {c: '#eef2ff', e: 0.32, az: 20, el: 84, r: 60, n: 3, blur: 0.03}, {c: '#eef0ff', e: 0.45, az: 38, el: 8, r: 40, n: 2, blur: 0.024},
      {c: '#cfe0ff', e: 1.7, az: 163, el: 30, r: 12, n: 2, blur: 0.012}, {c: '#ffbd80', e: 1.8, az: -160, el: 28, r: 10, n: 2, blur: 0.012}, {c: '#c9a58a', e: 0.12, az: 0, el: -62, r: 30, n: 1, blur: 0.03}],
    low: [0.6, -0.35, 0.56],
    plain: {lights: [{c: '#fff4e8', i: 2, az: -44, el: 30, spot: {angle: 0.34, penumbra: 1}}, {c: '#eef0ff', i: 0.55, az: 42, el: 10}, {c: '#cfe0ff', i: 1.2, az: 160, el: 32},
      {c: '#ffc795', i: 1.2, az: -158, el: 30}, {c: '#eef2ff', i: 0.4, az: 20, el: 82}], ground: 0.5, tone: 'neutral'}},
  neutral: {lights: [{c: '#fff8f2', i: 2.7, az: -42, el: 28}, {c: '#e6edff', i: 0.8, az: 55, el: 8}, {c: '#b8d2ff', i: 1.6, az: -135, el: 18},
    {c: '#ffcfb3', i: 1.25, az: 138, el: 16}, {c: '#ffffff', i: 0.4, az: 0, el: 78}],
    hemi: null, env: 0.9, exposure: 1, ground: 0.42, tint: '#1b222b', studio: true, tone: 'neutral'},
  daylight: {lights: [{c: '#fff6e6', i: 3, az: 25, el: 62}, {c: '#cfe2ff', i: 0.5, az: -90, el: 20}, {c: '#ffffff', i: 1, az: 180, el: 30}],
    hemi: ['#bcd9ff', '#c9b48f', 0.6], env: 0.9, exposure: 1, ground: 0.38, tint: '#8fb8d8'},
  sunset: {lights: [{c: '#ff9a4d', i: 3, az: 70, el: 12}, {c: '#6a6cff', i: 0.45, az: -70, el: 20}, {c: '#ff5f7a', i: 2.2, az: -150, el: 15}],
    hemi: ['#ff9e6b', '#3b1840', 0.25], env: 0.4, exposure: 1.05, ground: 0.4, tint: '#4a2038'},
  neon: {lights: [{c: '#ff3fb4', i: 2.4, az: 70, el: 15}, {c: '#22d3ee', i: 2, az: -75, el: 10}, {c: '#8b5cf6', i: 2.4, az: 180, el: 30}],
    hemi: null, env: 0.15, exposure: 1, ground: 0.45, tint: '#120a2a'},
  spotlight: {lights: [{c: '#fff2dc', i: 5, az: 10, el: 72, spot: {angle: 0.42, penumbra: 0.55}}, {c: '#ffffff', i: 0.08, az: -60, el: 10},
    {c: '#ffffff', i: 0.9, az: -170, el: 25}], hemi: null, env: 0.08, exposure: 1.1, ground: 0.55, tint: '#0a0a0c'},
  mono: {lights: [{c: '#ffffff', i: 2.6, az: 45, el: 35}, {c: '#ffffff', i: 0.35, az: -70, el: 15}, {c: '#ffffff', i: 2, az: -150, el: 30}],
    hemi: null, env: 0.5, exposure: 1.05, ground: 0.4, tint: '#1c1c1c', mono: true},
  overcast: {lights: [{c: '#e8eef5', i: 1, az: 20, el: 70}, {c: '#dfe6ee', i: 0.6, az: -60, el: 20}, {c: '#ffffff', i: 0.4, az: 180, el: 30}],
    hemi: ['#dfe7f0', '#8a8f86', 1.2], env: 1.2, exposure: 1, ground: 0.22, tint: '#7d8791'},
  pastel: {lights: [{c: '#ffd9c7', i: 2.2, az: 40, el: 25}, {c: '#b9f0ec', i: 0.9, az: -70, el: 15}, {c: '#ffc2e0', i: 1.6, az: -150, el: 25}],
    hemi: ['#ffe4f0', '#a8e6df', 0.5], env: 0.8, exposure: 1, ground: 0.28, tint: '#e9b7c9'},
  storm: {lights: [{c: '#b8c8e0', i: 1.4, az: -30, el: 40}, {c: '#4a5a7a', i: 0.4, az: 70, el: 10}, {c: '#e0f0ff', i: 3.2, az: 170, el: 40}],
    hemi: ['#56667e', '#1d232b', 0.4], env: 0.35, exposure: 0.95, ground: 0.45, tint: '#1f2833'},
  poolside: {lights: [{c: '#fff1d6', i: 2.6, az: 45, el: 50}, {c: '#5ee0ff', i: 1.2, az: -20, el: -35}, {c: '#ffd27a', i: 1.2, az: -160, el: 20}],
    hemi: ['#bfefff', '#1fa6c0', 0.35], env: 0.6, exposure: 1, ground: 0.3, tint: '#0f3d4c'},
});
export const LIGHT_PRESETS = Object.freeze({
  rim: Object.freeze({colour: '#d6e4ff', intensity: 5, angle: 160, height: 0.4}),
  fill: Object.freeze({colour: '#ffe9d6', intensity: 2, angle: -55, height: 0.1}),
  light: Object.freeze({colour: '#ffffff', intensity: 3, angle: 45, height: 0.3}),
});
export function lobesOf(R, extra = []) {
  const own = R.lobes || [...R.lights.map((l, i) => ({c: l.c, e: l.i, az: l.az, el: l.el, ...(i ? {r: 11, n: l.i >= 1.4 ? 2 : 1, blur: 0.012} : {r: l.spot ? 8 : 12, n: 4, blur: 0.007, big: true})})),
    ...(R.hemi ? [{c: R.hemi[0], e: R.hemi[2] * 0.85, az: 0, el: 88, r: 64, n: 3, blur: 0.03}, {c: R.hemi[1], e: R.hemi[2] * 0.4, az: 0, el: -70, r: 30, n: 1, blur: 0.03}] : [])];
  return [...own, ...extra.map(l => ({c: l.c, e: l.i, az: l.az, el: l.el, r: 7, n: 1, blur: 0.009}))];
}
const LOOK = Object.freeze([1.04, 1, 0.006, 0.04]);
const SHADOW = {hd: 2048, web: 1024, simple: 512};
const HEX = /^#[0-9a-f]{6}$/i;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const num = (x, d) => (Number.isFinite(Number(x)) && x !== null && x !== '' ? Number(x) : d);
export const isMood = k => MOODS.some(([m]) => m === k);
export const isBackdrop = k => k === SHOP || BACKDROPS.some(([b]) => b === k);
const dressing = s => s.backdrop === 'den' || s.backdrop === SHOP;
export function cleanLight(l = {}, base = LIGHT_PRESETS.light) {
  const colour = HEX.test(l.colour || '') ? l.colour.toLowerCase() : base.colour;
  let angle = num(l.angle, base.angle) % 360;
  if (angle > 180) angle -= 360; else if (angle < -180) angle += 360;
  return {colour, intensity: clamp(num(l.intensity, base.intensity), 0, 10), angle, height: clamp(num(l.height, base.height), -1, 1)};
}
export function cleanState(s = {}) {
  return {mood: isMood(s.mood) ? s.mood : DEFAULTS.mood, backdrop: isBackdrop(s.backdrop) ? s.backdrop : DEFAULTS.backdrop,
    colour: HEX.test(s.colour || '') ? s.colour.toLowerCase() : DEFAULTS.colour,
    lights: (Array.isArray(s.lights) ? s.lights : []).slice(0, MAX_LIGHTS).map(l => cleanLight(l))};
}
export function direction(az, el) {
  const a = az * Math.PI / 180, e = el * Math.PI / 180;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
}
export const rigLight = l => { const c = cleanLight(l); return {c: c.colour, i: c.intensity * 0.5, az: c.angle, el: c.height * 70}; };
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const hex = a => '#' + a.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
export const grey = h => { const [r, g, b] = rgb(h), l = 0.2126 * r + 0.7152 * g + 0.0722 * b; return hex([l, l, l]); };
export function backdropPaint(state = {}) {
  const s = cleanState(state), mono = !!RIGS[s.mood].mono, c = mono ? grey(s.colour) : s.colour;
  if (s.backdrop === 'transparent') return {kind: 'checker', colour: c};
  if (s.backdrop === 'room') return {kind: 'room', colour: '#0c0806'};
  if (dressing(s)) return {kind: 'room', colour: '#0b0807'};
  if (s.backdrop === 'gradient') return {kind: 'radial', colour: c, inner: mix(c, '#ffffff', 0.2), outer: mix(c, '#000000', 0.62)};
  return {kind: 'solid', colour: c};
}
export function cssBackground(p) {
  if (p.kind === 'radial') return `radial-gradient(ellipse 75% 80% at 50% 40%, ${p.inner} 0%, ${p.colour} 45%, ${p.outer} 100%)`;
  if (p.kind === 'checker') return 'repeating-conic-gradient(#3b3a4a 0 25%, #282736 0 50%) 0 0 / 20px 20px';
  return p.colour;
}
export function stageArgs(a, b, c, d) {
  if (a && a.scene) return a;
  if (a && a.Scene) return {THREE: a, scene: b, renderer: c, camera: d};
  return {scene: a, renderer: b, camera: c};
}
const query = () => { try { return new URL(import.meta.url).search; } catch { return ''; } };

export function create(ctx = {}) {
  const store = ctx.store, bus = ctx.bus;
  const rigOf = s => {
    const R = ctx.rig || RIGS[s.mood];
    return R.plain && rig && !rig.viewer?.vvLamps ? {...R, ...R.plain} : R;
  };
  const emit = (n, d) => { try { bus?.emit(n, d); } catch {  } };
  const pref = (k, d) => { try { return ctx.prefs?.get(k, d) ?? d; } catch { return d; } };
  const setPref = (k, v) => { try { ctx.prefs?.set(k, v); } catch {  } };
  let mine = cleanState(store?.get?.().lighting || pref('lighting', DEFAULTS));
  const cur = () => (store?.get ? cleanState(store.get().lighting || mine) : mine);
  const P = Object.assign(store?.ext ? store.ext('B') : {}, {aspect: '4:5', long: 2048, grid: true, hq: true, transparent: false}, pref('photo', {}));
  let el = null, ui = null, bd = null, frame = null, panel = null, rig = null, photoMod = null, photoOpen = false, busy = false;
  let ro = null, roomWatch = 0, lastUrl = '', lastBlob = null, disposed = false;
  const offs = [], override = {noRoom: false};

  const words = (s, ...a) => {
    const f = String(s).replace(/\{(\d+)\}/g, (m, i) => (a[i] ?? m));
    try { return (typeof ctx.host?.T === 'function' && ctx.host.T(f)) || f; } catch { return f; }
  };
  const three = () => { try { return ctx.viewer?.three?.() || null; } catch { return null; } };
  const viewerObj = () => rig?.viewer || three()?.viewer || null;
  const redraw = () => { try { viewerObj()?.render?.(); } catch {  } };

  function put(patch) {
    mine = cleanState({...cur(), ...patch});
    store?.set?.({lighting: mine});
    setPref('lighting', mine);
    sync();
    emit('light:change', {mood: mine.mood, backdrop: mine.backdrop});
  }

  function attach(o) {
    if (disposed || !o?.scene) return;
    const THREE = o.THREE || three()?.THREE || rig?.THREE;
    if (!THREE) return;
    if (rig && rig.scene === o.scene) { Object.assign(rig, {renderer: o.renderer || rig.renderer, camera: o.camera || rig.camera}); build(); return; }
    detach();
    const scene = o.scene, renderer = o.renderer || null, v = o.viewer || three()?.viewer || null;
    rig = {THREE, scene, renderer, camera: o.camera || null, viewer: v, group: new THREE.Group(), lights: [], key: null, hemi: null, dirty: true,
      prev: {before: Object.prototype.hasOwnProperty.call(scene, 'onBeforeRender') ? scene.onBeforeRender : null,
        exposure: renderer?.toneMappingExposure, env: scene.environmentIntensity, ground: v?.ground?.material?.opacity,
        envMap: scene.environment, tone: renderer?.toneMapping,
        filter: renderer?.domElement?.style?.filter || ''}};
    rig.group.name = 'wdx-lighting';
    scene.add(rig.group);
    const before = rig.prev.before;
    scene.onBeforeRender = function (r, s, cam, rt) {
      enforce(r, cam);
      if (before) try { before.call(this, r, s, cam, rt); } catch {  }
    };
    build();
  }
  function detach() {
    if (!rig) return;
    const {scene, renderer, prev} = rig, v = rig.viewer;
    dropDen();
    clearLights();
    scene.remove(rig.group);
    if (prev.before) scene.onBeforeRender = prev.before; else delete scene.onBeforeRender;
    if (renderer) { if (prev.exposure !== undefined) renderer.toneMappingExposure = prev.exposure; if (renderer.domElement?.style) renderer.domElement.style.filter = prev.filter; }
    if (prev.env !== undefined) scene.environmentIntensity = prev.env;
    if (prev.envMap !== undefined) scene.environment = prev.envMap;
    if (renderer && prev.tone !== undefined) renderer.toneMapping = prev.tone;
    if (v?.lights) v.lights.visible = true;
    if (v?.ground?.material && prev.ground !== undefined) v.ground.material.opacity = prev.ground;
    if (v?.bd?.root) v.bd.root.visible = !!v.bd.on;
    rig = null;
  }
  function clearLights() {
    for (const l of [...rig.lights, rig.hemi].filter(Boolean)) {
      rig.group.remove(l);
      if (l.target) rig.group.remove(l.target);
      l.shadow?.map?.dispose?.();
      l.dispose?.();
    }
    rig.lights = []; rig.hemi = null; rig.key = null;
  }
  function build() {
    if (!rig) return;
    const {THREE, group} = rig, s = cur(), R = rigOf(s), soft = rig.viewer?.vvLamps;
    clearLights();
    if (soft) { soft.set(lobesOf(R, s.lights.map(rigLight))); soft.low = R.low || null; rig.dirty = true; return; }
    const shadows = !!rig.renderer?.shadowMap?.enabled, q = rig.viewer?.quality, sm = (photoOpen ? 2 : 1) * (SHADOW[q] || 1024);
    [...R.lights, ...s.lights.map(rigLight)].forEach((d, n) => {
      const L = d.spot ? new THREE.SpotLight(d.c, d.i, 0, d.spot.angle, d.spot.penumbra, 0) : new THREE.DirectionalLight(d.c, d.i);
      L.name = n === 0 ? 'wdx-key' : n < R.lights.length ? 'wdx-mood' : 'wdx-extra';
      L.userData.wdx = {dir: direction(d.az, d.el), spot: !!d.spot};
      if (n === 0 && shadows) {
        const max = rig.renderer?.capabilities?.maxTextureSize || 4096;
        L.castShadow = true;
        L.shadow.mapSize.set(Math.min(sm, max), Math.min(sm, max));
        L.shadow.bias = -0.0004; L.shadow.normalBias = 0.02; L.shadow.radius = photoOpen ? 6 : 4;
      }
      group.add(L, L.target);
      rig.lights.push(L);
    });
    rig.key = rig.lights[0] || null;
    if (R.hemi) { rig.hemi = new THREE.HemisphereLight(R.hemi[0], R.hemi[1], R.hemi[2]); rig.hemi.name = 'wdx-bounce'; group.add(rig.hemi); }
    rig.dirty = true;
  }
  function subjectBox() {
    const {THREE, scene} = rig, v = rig.viewer, box = new THREE.Box3(), one = new THREE.Box3();
    const from = v?.base?.root || v?.root || scene, skip = new Set([rig.group, v?.bd?.root, v?.ground].filter(Boolean));
    from.traverseVisible?.(o => {
      for (let p = o; p; p = p.parent) if (skip.has(p)) return;
      if ((o.isMesh || o.isLine || o.isPoints) && o.geometry) { one.makeEmpty(); one.expandByObject(o, false); box.union(one); }
    });
    if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.6, 1.8, 0.4));
    return box;
  }
  function fit() {
    if (rig.viewer?.vvLamps) { place(); return; }
    const {THREE} = rig, box = subjectBox(), size = box.getSize(new THREE.Vector3());
    rig.around = {c: box.getCenter(new THREE.Vector3()), ext: Math.max(size.x, size.y, size.z, 0.2) * 0.75};
    place();
  }
  function place(turn = rig.turn || 0) {
    rig.turn = turn;
    if (rig.viewer?.vvLamps) { rig.viewer.vvLamps.turn(turn); return; }
    if (!rig.around) return;
    const {c, ext} = rig.around, cs = Math.cos(turn), sn = Math.sin(turn);
    for (const L of rig.lights) {
      const [x, y, z] = L.userData.wdx.dir;
      L.position.set(c.x + (x * cs + z * sn) * ext * 4, c.y + y * ext * 4, c.z + (z * cs - x * sn) * ext * 4);
      L.target.position.copy(c);
      if (L.castShadow && !L.userData.wdx.spot) {
        const sc = L.shadow.camera;
        sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.near = ext * 0.5; sc.far = ext * 8;
        sc.updateProjectionMatrix();
      } else if (L.castShadow) { L.shadow.camera.near = ext * 0.5; L.shadow.camera.far = ext * 8; L.shadow.camera.updateProjectionMatrix(); }
      L.updateMatrixWorld(); L.target.updateMatrixWorld();
    }
    rig.fitAt = {c: c.toArray(), ext};
  }
  const roomOn = v => !!(v?.bd?.on && v.bd.root);
  let den = null;
  const lite = () => { const v = rig?.viewer; return ctx.layout?.() === 'phone' || v?.quality === 'simple' || !!v?.software; };
  function wantDen() {
    if (!rig?.renderer || den?.renderer === rig.renderer || finding || shop?.ready && shop.state !== 'failed' || shopWaits()) return;
    dropDen();
    const mine = den = {renderer: rig.renderer, state: 'loading', room: null, t0: 0}, THREE = rig.THREE;
    (async () => {
      const m = await import(`./den.js${query()}`), small = lite(), files = await m.load(THREE, small);
      if (den !== mine || disposed) return;
      mine.room = m.make(THREE, mine.renderer, files);
      const slow = !!rig?.viewer?.software;
      mine.room.small(small); mine.room.slow(slow);
      mine.state = 'on'; mine.t0 = slow || ctx.rush?.() ? -1e4 : performance.now();
      if (rig) { rig.scene.add(mine.room.back); rig.dirty = true; }
    })().catch(e => { mine.state = 'failed'; emit('error', {module: NAME, code: 'room', detail: String(e?.message || e)}); }).finally(() => { if (den === mine && !disposed) { syncUi(); note(); redraw(); } });
  }
  function dropDen() { const d = den; den = null; if (rig?.scene.environmentRotation) rig.scene.environmentRotation.y = 0; try { d?.room?.dispose(); } catch {  } }
  function inDen(s, cam) {
    const R = den?.room, scene = rig.scene, on = !!(R && cam && dressing(s));
    if (R) R.back.visible = on && !override.noRoom && !scene.overrideMaterial;
    if (!on || scene.overrideMaterial) return on;
    const root = rig.viewer?.base?.root?.position, k = clamp((performance.now() - den.t0) / 500, 0, 1);
    const turn = R.update(cam, new rig.THREE.Vector3(root?.x || 0, rig.viewer?.ground?.position.y ?? 0, root?.z || 0));
    if (Math.abs(turn - (rig.turn || 0)) > 1e-5) place(turn);
    if (scene.environmentRotation) scene.environmentRotation.y = turn;
    R.dim.value = k * k * (3 - 2 * k);
    if (k < 1) requestAnimationFrame(redraw);
    return true;
  }
  let shops = [], shop = null, shopSoon = 0;
  let finding = !ctx.rig && typeof fetch === 'function' && !!globalThis.SGExtras3D?.stage && pref('shop', true);
  const shopWaits = () => inShop() && !!globalThis.SGExtras3D?.shopReady?.(shopPlace(shopNow()));
  const shopNow = () => shops.find(x => x.id === pref('shopRoom', '')) || shops[0];
  const shopKey = x => SHOP + ':' + x.id;
  const byNight = x => !!x?.night && pref('shopNight', false) === true, shopPlace = x => 'own-' + x.id + (byNight(x) ? '-night' : '');
  const noShop = () => lite() || !!globalThis.matchMedia?.('(hover: none) and (pointer: coarse)')?.matches;
  const inShop = () => cur().backdrop === SHOP && !!shops.length && !noShop();
  async function findShop() {
    if (ctx.rig || typeof fetch !== 'function' || !globalThis.SGExtras3D?.stage) return;
    try { const r = await fetch('api/extras/ownrooms'); shops = ((r.ok && (await r.json()).rooms) || []).filter(x => x.opens === 'person').map(({id, name, own, lights}) => ({id, name: own ? 'Clothes shop' : name, own, night: !!lights?.night})); } catch {  }
    const found = finding; finding = false;
    if (!shops.length || disposed) { if (found && !disposed) sync(); return; }
    if (pref('shop', true) && !noShop()) globalThis.SGExtras3D.ahead?.('person', shopPlace(shopNow()), bd);
    const s = cur();
    if (pref('shop', true) && s.mood === 'den' && s.backdrop === 'den') put({backdrop: SHOP}); else { sync(); refreshPop(); }
  }
  const pickShop = (on, id) => { if (!shops.length) return; setPref('shop', on); if (id) { setPref('shopRoom', id); setPref('shopFails', 0); } };
  function wantShop() {
    clearTimeout(shopSoon);
    const v = rig?.viewer, x = shopNow(), on = !!(x && bd && v && cur().backdrop === SHOP && !noShop());
    if (shop && (!on || shop.viewer !== v || shop.id !== x.id)) dropShop();
    if (!on || shop) return;
    const ready = shopWaits();
    if ((!ready && (den?.state === 'loading' || !v.vvReady?.())) || !bd.isConnected || document.hidden) { shopSoon = setTimeout(wantShop, 50); return; }
    const asked = () => pref('shop', null) === true, fails = pref('shopFails', 0);
    const giveUp = n => { setPref('shopFails', n % 2); if (n > 1) setPref('shop', false); put({backdrop: 'den'}); refreshPop(); };
    if (fails > 1) { giveUp(2); return; }
    const place = shopPlace(x), mine = shop = {viewer: v, id: x.id, place, state: 'loading', fails, ready};
    setPref('shopFails', fails + 1);
    globalThis.SGExtras3D.stage(v, bd, state => {
      if (shop !== mine) return;
      if (state !== 'slow') mine.state = state;
      if (state === 'loading') mine.place = place;
      if (state === 'on') { setPref('shopFails', 0); hour(); }
      else if (state !== 'loading') { if (!asked()) { giveUp(state === 'slow' ? 2 : fails + 1); return; } setPref('shopFails', 0); }
      note();
    }, place);
  }
  function hour(night) {
    if (night !== undefined) setPref('shopNight', night);
    const x = shopNow(), to = x && shopPlace(x);
    if (shop?.state !== 'on' || shop.id !== x?.id || shop.place === to) return;
    shop.place = to; globalThis.SGExtras3D.stagePlace(to);
  }
  const notWaited = () => { if (shop?.state === 'loading') setPref('shopFails', shop.fails); };
  function dropShop() { clearTimeout(shopSoon); if (!shop) return; notWaited(); shop = null; globalThis.SGExtras3D?.unstage(); paint(); }
  function enforce(renderer, cam) {
    if (!rig) return;
    const s = cur(), R = rigOf(s), v = rig.viewer, scene = rig.scene;
    if (rig.dirty) { rig.dirty = false; try { fit(); } catch {  } }
    if (v?.lights && v.lights !== rig.group) v.lights.visible = false;
    const room = s.backdrop === 'room' && !override.noRoom && roomOn(v), night = inDen(s, cam);
    if (!night && rig.turn) { place(0); if (scene.environmentRotation) scene.environmentRotation.y = 0; }
    scene.environmentIntensity = R.env * (room ? 0.75 : 1);
    const env = night ? den.room.light() : R.studio && !room && typeof v?.studioEnv === 'function' ? v.studioEnv() : rig.prev.envMap;
    if (env !== undefined && scene.environment !== env) scene.environment = env;
    if (renderer) {
      renderer.toneMappingExposure = R.exposure;
      const tm = R.tone === 'neutral' && rig.THREE.NeutralToneMapping !== undefined ? rig.THREE.NeutralToneMapping : rig.prev.tone;
      if (tm !== undefined && renderer.toneMapping !== tm) renderer.toneMapping = tm;
    }
    if (v?.ground?.material) v.ground.material.opacity = R.ground;
    if (room) v.bd.root.visible = true;
    else { scene.background = null; if (v?.bd?.root) v.bd.root.visible = false; }
  }

  const stage = {
    apply(a, b, c, d) { attach(stageArgs(a, b, c, d)); sync(); },
    dispose() { detach(); },
    get key() { return rig?.key || null; },
    override,
    ready(r, cam) { enforce(r, cam); },
    shed() { den?.room?.shed(); },
    film() { const R = rigOf(cur()); return {exposure: R.exposure, mode: R.tone === 'neutral' ? 2 : 3, look: R.look || LOOK}; },
  };

  function sync() {
    const s = cur(), R = rigOf(s);
    if (rig) {
      const want = `${s.mood}|${s.lights.length}|${photoOpen}`;
      if (rig.built !== want) { rig.built = want; build(); }
      else {
        const extra = rig.lights.slice(R.lights.length);
        if (rig.viewer?.vvLamps) build();
        else s.lights.map(rigLight).forEach((d, i) => {
          const L = extra[i];
          if (!L) return;
          L.color.set(d.c); L.intensity = d.i; L.userData.wdx.dir = direction(d.az, d.el);
        });
        rig.dirty = true;
      }
      if (rig.renderer?.domElement?.style) rig.renderer.domElement.style.filter = R.mono ? 'grayscale(1) contrast(1.08)' : rig.prev.filter;
      if (s.backdrop === 'room') wantRoom();
      if (dressing(s)) wantDen(); else if (den) dropDen();
    }
    wantShop();
    paint();
    syncUi();
    redraw();
  }
  function paint() {
    if (!bd) return;
    const s = cur(), no = s.backdrop === 'room' && ['simple', 'failed', 'none'].includes(roomState());
    const p = backdropPaint(no ? {...s, backdrop: 'gradient'} : s);
    bd.style.background = cssBackground(p);
    bd.dataset.wdxLtKind = p.kind;
    bd.dataset.vvBack = s.backdrop !== SHOP ? s.backdrop : shop?.state === 'on' ? SHOP : 'den';
  }
  function roomState() {
    const v = viewerObj();
    if (!v?.bd) return 'none';
    if (v.quality === 'simple') return 'simple';
    if (!v.bd.kind) return 'none';
    if (v.bd.state === 'failed') return 'failed';
    return roomOn(v) ? 'on' : v.bd.state === 'loading' || v.bd.state === 'idle' ? 'loading' : 'ready';
  }
  function wantRoom() {
    const v = viewerObj();
    if (!v?.setSimple || !v.bd?.kind || v.quality === 'simple') { note(); return; }
    if (!roomOn(v)) { try { v.setSimple(false, true); } catch {  } }
    clearTimeout(roomWatch);
    let n = 0;
    const tick = () => { if (disposed) return; note(); redraw(); const st = roomState(); if (st === 'loading' && n++ < 60) roomWatch = setTimeout(tick, 500); };
    tick();
  }
  function note() {
    paint();
    const p = ui?.querySelector('[data-wdx-lt-note]');
    if (!p) return;
    const st = cur().backdrop === 'room' ? roomState() : '', own = dressing(cur()) && shop?.state !== 'on' ? den?.state : '', away = cur().backdrop === SHOP && shop?.state === 'failed';
    const text = away ? 'The clothes shop couldn’t load. The dressing room is shown instead.' : own === 'loading' ? 'Loading the dressing room…' : own === 'failed' ? 'The dressing room couldn’t load. The character stands in its light without it.' : st === 'loading' ? 'Loading the walk-in wardrobe…' : st === 'failed' ? 'The walk-in wardrobe couldn’t load. The plain backdrop is shown instead.'
      : st === 'simple' ? 'The walk-in wardrobe needs Normal or High 3D quality.' : st === 'none' ? 'The walk-in wardrobe isn’t available here yet.' : '';
    p.textContent = text;
    p.hidden = !text;
  }
  const icon = n => `<svg class="icon" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const moodDot = k => { const R = RIGS[k], a = R.lights[0].c, b = R.lights[2]?.c || a; return `background: radial-gradient(circle at 30% 28%, ${a} 0 22%, transparent 62%), radial-gradient(circle at 78% 72%, ${b} 0 16%, transparent 58%), ${R.mono ? grey(R.tint) : R.tint}`; };
  const bdDot = (k, s) => (k.startsWith(SHOP + ':') ? (shops.find(x => shopKey(x) === k)?.own ? 'radial-gradient(circle at 24% 26%, #ffd9a0 0 18%, transparent 60%), radial-gradient(circle at 80% 70%, #b04ad8 0 18%, transparent 60%), #2a1d2e'
    : 'radial-gradient(circle at 26% 26%, #ff63b4 0 18%, transparent 60%), radial-gradient(circle at 78% 72%, #35d3ca 0 18%, transparent 60%), #7a4450') : k === 'den' ? 'radial-gradient(circle at 20% 35%, #ff3f98 0 16%, transparent 58%), radial-gradient(circle at 78% 60%, #ffb066 0 20%, transparent 62%), #14211d'
    : cssBackground(backdropPaint({...s, backdrop: k})).replace(/ 0 0 \/ 20px 20px$/, ' 0 0 / 10px 10px'));
  const PANELS = {mood: 'Lighting mood', backdrop: 'Backdrop', lights: 'Extra lights'};
  function barHtml() {
    return `<div class="wdx-lt-bar" role="toolbar" aria-label="Lighting and backdrop" data-wdx-rove="light">
      <button type="button" class="wdx-lt-btn wdx-lt-main" data-wdx-lt-main aria-expanded="false" aria-controls="wdx-lt-pop"><span class="wdx-lt-dot" data-wdx-lt-dot aria-hidden="true" style="${moodDot(cur().mood)}"></span><span class="wdx-lt-t">Lighting</span></button>
      <button type="button" class="wdx-lt-btn" data-wdx-lt-photo aria-pressed="false">${icon('focus')}<span class="wdx-lt-t">Photo mode</span></button>
      <button type="button" class="wdx-lt-btn wdx-lt-hd" data-wdx-lt-own="hd" aria-expanded="false" aria-controls="wdx-lt-pop"><span class="wdx-lt-hdi" aria-hidden="true" data-no-i18n>HD</span><span class="wdx-lt-t">HD textures</span><span class="wdx-lt-tag" data-wdx-lt-hdnow></span></button>
      <button type="button" class="wdx-lt-btn wdx-lt-mk" data-wdx-lt-own="makeup" aria-expanded="false" aria-controls="wdx-lt-pop"><span class="wdx-lt-lips" aria-hidden="true"></span><span class="wdx-lt-t">Make-up</span></button>
      ${ctx.host?.npcHairs ? `<button type="button" class="wdx-lt-btn wdx-lt-hs" data-wdx-lt-own="hair" aria-expanded="false" aria-controls="wdx-lt-pop">${icon('scissors')}<span class="wdx-lt-t">Hairstyles</span></button>` : ''}
    </div>
    <div class="wdx-lt-pop" id="wdx-lt-pop" data-wdx-lt-pop role="group" hidden></div>
    <p class="wdx-lt-note" data-wdx-lt-note role="status" hidden></p>`;
  }
  const HOURS = [['day', 'Day', 'radial-gradient(circle at 30% 28%, #fff3dc 0 24%, transparent 62%), #e79a93'], ['night', 'Night', 'radial-gradient(circle at 26% 30%, #ff5fb2 0 18%, transparent 58%), radial-gradient(circle at 78% 70%, #35d3ca 0 16%, transparent 56%), #1a1430']];
  const hourHtml = () => `<div class="wdx-lt-chips">${HOURS.map(([k, label, dot]) => `<button type="button" class="wdx-lt-chip" data-wdx-lt-hour="${k}" aria-pressed="${(k === 'night') === byNight(shopNow())}">`
    + `<span class="wdx-lt-dot" aria-hidden="true" style="background: ${dot}"></span><span>${label}</span></button>`).join('')}</div>`;
  function moodHtml() {
    const s = cur();
    return `${inShop() && shopNow().night ? hourHtml() : ''}<div class="wdx-lt-pop-head"><span class="wdx-lt-muted">${inShop() ? 'The clothes shop has its own light. With one of these it is the dressing room again.' : 'Real lights around the character.'}</span></div>
      <div class="wdx-lt-chips">${MOODS.map(([k, label]) => `<button type="button" class="wdx-lt-chip" data-wdx-lt-mood="${k}" aria-pressed="${k === s.mood && !inShop()}">`
        + `<span class="wdx-lt-dot" aria-hidden="true" style="${moodDot(k)}"></span><span>${label}</span></button>`).join('')}</div>`;
  }
  function backdropHtml() {
    const s = cur(), st = roomState(), roomOff = st === 'none' || st === 'simple', now = inShop() ? shopKey(shopNow()) : s.backdrop === SHOP ? 'den' : s.backdrop;
    return `<div class="wdx-lt-chips">${[...(noShop() ? [] : shops.map(x => [shopKey(x), x.name])), ...BACKDROPS].map(([k, label]) => `<button type="button" class="wdx-lt-chip" data-wdx-lt-bd="${k}" aria-pressed="${k === now}"${k === 'room' && roomOff ? ' disabled' : ''}>`
        + `<span class="wdx-lt-dot wdx-lt-dot-sq${k === 'room' ? ' wdx-lt-dot-room' : ''}" aria-hidden="true"${k === 'room' ? '' : ` style="background: ${bdDot(k, s)}"`}></span><span>${label}</span></button>`).join('')}</div>
      ${s.backdrop === 'plain' || s.backdrop === 'gradient' ? `<label class="wdx-lt-row"><span>Colour</span><input type="color" data-wdx-lt-colour value="${s.colour}"></label>` : ''}
      ${roomOff ? `<p class="wdx-lt-muted">${st === 'simple' ? 'The walk-in wardrobe needs Normal or High 3D quality.' : 'The walk-in wardrobe isn’t available here yet.'}</p>` : ''}`;
  }
  function lightsHtml() {
    const s = cur(), full = s.lights.length >= MAX_LIGHTS;
    const rows = s.lights.map((l, i) => `<fieldset class="wdx-lt-light" data-wdx-lt-i="${i}">
      <legend>Light ${i + 1}</legend>
      <label class="wdx-lt-row"><span>Colour</span><input type="color" data-wdx-lt-k="colour" value="${l.colour}"></label>
      <label class="wdx-lt-row"><span>Strength</span><input type="range" min="0" max="10" step="0.1" data-wdx-lt-k="intensity" value="${l.intensity}"></label>
      <label class="wdx-lt-row"><span>Angle</span><input type="range" min="-180" max="180" step="1" data-wdx-lt-k="angle" value="${l.angle}"></label>
      <label class="wdx-lt-row"><span>Height</span><input type="range" min="-1" max="1" step="0.05" data-wdx-lt-k="height" value="${l.height}"></label>
      <button type="button" class="btn small quiet" data-wdx-lt-remove="${i}">${icon('trash')}<span>Remove light ${i + 1}</span></button>
    </fieldset>`).join('');
    return `<div class="wdx-lt-pop-head"><span class="wdx-lt-muted">${inShop() ? 'The clothes shop has its own light. These show in the other rooms.' : `Up to ${MAX_LIGHTS}, on top of the mood.`}</span></div>
      ${rows || '<p class="wdx-lt-muted">No extra lights yet. A rim light draws the outline, a fill light softens the shadows.</p>'}
      <div class="wdx-lt-adds">
        <button type="button" class="btn small" data-wdx-lt-add="rim"${full ? ' disabled' : ''}>${icon('plus')}<span>Add rim light</span></button>
        <button type="button" class="btn small" data-wdx-lt-add="fill"${full ? ' disabled' : ''}>${icon('plus')}<span>Add fill light</span></button>
      </div>`;
  }
  const tabsHtml = kind => `<div class="wdx-lt-tabs" role="tablist" aria-label="Lighting" data-wdx-rove="lt-tabs">${Object.entries(PANELS).map(([k, label]) =>
    `<button type="button" class="wdx-lt-tab" role="tab" id="wdx-lt-tab-${k}" data-wdx-lt-open="${k}" aria-selected="${k === kind}" aria-controls="wdx-lt-panel">${label}</button>`).join('')}</div>`;
  const popHtml = kind => `${tabsHtml(kind)}<div class="wdx-lt-panel" id="wdx-lt-panel" role="tabpanel" aria-labelledby="wdx-lt-tab-${kind}">${kind === 'mood' ? moodHtml() : kind === 'backdrop' ? backdropHtml() : lightsHtml()}</div>`;
  const OWN = {hd: 'HD textures', makeup: 'Make-up', hair: 'Hairstyles'};
  const HD_SAY = {simple: 'Light and fast, for phones and older computers.', web: 'Good pictures that load quickly.', hd: 'HD textures and the full models. Takes longer to load.',
    hdp: 'The sharpest skin, fabric and hair there is. Loads the most.'};
  const HD_TAG = {simple: 'Off', web: 'Off', hd: 'On', hdp: 'HD+'};
  let hdLoad = null, mkMod = null, mkWait = null, hsMod = null, hsWait = null;
  const hdState = () => ctx.qualityState?.() || {now: store?.get?.().quality || 'web', choices: []};
  function hdLine() {
    const {now} = hdState();
    if (now !== 'hd' && now !== 'hdp') return 'HD textures are off. Pick High to turn them on.';
    return hdLoad && hdLoad.total && hdLoad.done < hdLoad.total ? `HD ${hdLoad.done} of ${hdLoad.total}` : 'HD textures are on.';
  }
  function hdHtml() {
    const {now, choices} = hdState();
    return `<p class="wdx-lt-muted" data-wdx-lt-hdline role="status">${hdLine()}</p>
      <div class="wdx-lt-levels" role="group" aria-label="3D quality">${choices.map(([k, label]) => `<button type="button" class="wdx-lt-level" data-wdx-lt-q="${k}" aria-pressed="${k === now}"><span class="wdx-lt-level-n">${label}</span><span class="wdx-lt-level-d">${HD_SAY[k] || ''}</span></button>`).join('')}</div>`;
  }
  function loadMakeup() {
    return mkWait ||= Promise.all(['makeup', 'makeup-list'].map(n => import(`./${n}.js${query()}`))).then(([m, list]) => { mkMod = m.create(ctx, list); return mkMod; })
      .catch(e => { mkWait = null; emit('error', {module: NAME, code: 'makeup', detail: String(e?.message || e)}); return null; });
  }
  function loadHairs() {
    return hsWait ||= import(`./hairs.js${query()}`).then(m => (hsMod = m.create(ctx)))
      .catch(e => { hsWait = null; emit('error', {module: NAME, code: 'hairs', detail: String(e?.message || e)}); return null; });
  }
  const faceMod = (k = open) => (k === 'makeup' ? mkMod : k === 'hair' ? hsMod : null), isFace = k => k === 'makeup' || k === 'hair';
  const ownHtml = k => `<div class="wdx-lt-panel" id="wdx-lt-panel">${k === 'hd' ? hdHtml() : faceMod(k) ? faceMod(k).html() : '<p class="wdx-lt-muted" role="status">Loading…</p>'}</div>`;
  function makeRoom() {
    const v = ctx.viewer, S = el?.getBoundingClientRect?.(), pop = ui?.querySelector('[data-wdx-lt-pop]');
    if (pop) { delete pop.dataset.wdxStrip; pop.style.removeProperty('--wdx-strip'); }
    if (!v?.makeRoom) return;
    if (!open || !S?.width || !pop) { v.makeRoom(0, 0); return; }
    const C = el.querySelector('canvas')?.getBoundingClientRect(), stands = C?.width ? C.left + C.width / 2 : S.left + S.width / 2;
    const mid = S.left + S.width / 2;
    let lo = S.left, hi = S.right;
    const cut = r => { if (!r?.width || r.bottom <= S.top || r.top >= S.bottom || r.right <= S.left || r.left >= S.right) return;
      if ((r.left + r.right) / 2 < mid) lo = Math.max(lo, r.right); else hi = Math.min(hi, r.left); };
    for (const n of ['browse', 'wearing']) cut(ctx.region?.(n)?.getBoundingClientRect?.());
    const free = hi - lo;
    cut(pop.getBoundingClientRect());
    if (hi - lo >= 260) { v.makeRoom((lo + hi) / 2 - stands, 0); return; }
    if (!isFace(open)) { v.makeRoom(0, 0); return; }
    pop.dataset.wdxStrip = 'true';
    pop.style.setProperty('--wdx-strip', `${Math.round(free - 32)}px`);
    const P = pop.getBoundingClientRect();
    const under = Math.min(S.height * 0.5, Math.max(0, S.bottom - P.top));
    v.makeRoom(0, -under / 2, S.height / (S.height - under));
  }
  async function openMakeup() {
    showPop('makeup', false);
    const m = await loadMakeup();
    if (!m || open !== 'makeup') return;
    m.uncover(true);
    showPop('makeup');
    ui.querySelector('[data-wdx-mk][aria-pressed="true"]')?.scrollIntoView?.({block: 'nearest', inline: 'center'});
    ctx.viewer?.camera?.('face');
  }
  async function openHairs() {
    showPop('hair', false);
    const m = await loadHairs();
    if (!m || open !== 'hair') return;
    await m.load();
    if (disposed || open !== 'hair') return;
    m.uncover(true);
    showPop('hair');
    ui.querySelector('[data-wdx-hs][aria-pressed="true"]')?.scrollIntoView?.({block: 'nearest', inline: 'center'});
    ctx.viewer?.camera?.('face');
  }
  function syncOwn() {
    if (!ui) return;
    const tag = ui.querySelector('[data-wdx-lt-hdnow]'), {now} = hdState();
    if (tag && tag.textContent !== HD_TAG[now]) tag.textContent = HD_TAG[now] || '';
    const mk = ui.querySelector('[data-wdx-lt-own="makeup"]');
    if (mk) { mk.hidden = (store?.get?.().who || 'lucia') !== 'lucia'; mk.dataset.wdxOn = String(!!mkMod?.kit()); if (mk.hidden && open === 'makeup') showPop('', false); }
    const hs = ui.querySelector('[data-wdx-lt-own="hair"]');
    if (hs) hs.dataset.wdxOn = String(!!hsMod?.picked());
    const line = ui.querySelector('[data-wdx-lt-hdline]');
    if (line && line.textContent !== hdLine()) line.textContent = hdLine();
    if (open === 'hd') for (const b of ui.querySelectorAll('[data-wdx-lt-q]')) b.setAttribute('aria-pressed', String(b.dataset.wdxLtQ === now));
    if (isFace(open)) faceMod()?.sync(ui.querySelector('[data-wdx-lt-pop]'));
  }
  let open = '', last = 'mood';
  function showPop(kind, focus = true) {
    const pop = ui?.querySelector('[data-wdx-lt-pop]');
    if (!pop) return;
    open = PANELS[kind] || OWN[kind] ? kind : '';
    if (PANELS[open]) last = open;
    ui.querySelector('[data-wdx-lt-main]')?.setAttribute('aria-expanded', String(!!PANELS[open]));
    for (const b of ui.querySelectorAll('[data-wdx-lt-own]')) b.setAttribute('aria-expanded', String(b.dataset.wdxLtOwn === open));
    pop.dataset.wdxLtKind = open;
    pop.hidden = !open;
    if (open !== 'makeup') mkMod?.uncover(false);
    if (open !== 'hair') hsMod?.uncover(false);
    if (!open) { pop.innerHTML = ''; makeRoom(); return; }
    pop.setAttribute('aria-label', PANELS[open] || OWN[open]);
    pop.innerHTML = PANELS[open] ? popHtml(open) : ownHtml(open);
    makeRoom();
    if (focus === 'tab') pop.querySelector(`[data-wdx-lt-open="${open}"]`)?.focus();
    else if (focus) (pop.querySelector('.wdx-lt-panel [aria-pressed="true"]') || pop.querySelector('.wdx-lt-panel input, .wdx-lt-panel button:not([disabled])'))?.focus();
  }
  function refreshPop() {
    const pop = ui?.querySelector('[data-wdx-lt-pop]');
    if (!pop || !PANELS[open]) return;
    const a = typeof document !== 'undefined' ? document.activeElement : null;
    if (a && pop.contains(a) && a.matches('input')) return;
    const key = a && pop.contains(a) ? [...a.attributes].filter(x => x.name.startsWith('data-wdx-lt-')).map(x => `[${x.name}="${x.value}"]`).join('') : '';
    pop.innerHTML = popHtml(open);
    if (key) pop.querySelector(key)?.focus();
  }
  function syncUi() {
    if (!ui) return;
    const dot = ui.querySelector('[data-wdx-lt-dot]');
    if (dot) dot.setAttribute('style', moodDot(cur().mood));
    ui.querySelector('[data-wdx-lt-photo]')?.setAttribute('aria-pressed', String(photoOpen));
    refreshPop();
    syncOwn();
    note();
  }
  function onInput(e) {
    const t = e.target;
    if (open === 'hair' && hsMod?.input(e, ui.querySelector('[data-wdx-lt-pop]'))) return;
    if (t.matches?.('[data-wdx-lt-k]')) {
      const i = Number(t.closest('[data-wdx-lt-i]')?.dataset.wdxLtI), k = t.dataset.wdxLtK;
      updateLight(i, {[k]: k === 'colour' ? t.value : Number(t.value)});
    } else if (t.matches?.('[data-wdx-lt-colour]')) backdrop(cur().backdrop, {colour: t.value});
  }
  function onClick(e) {
    const t = e.target.closest?.('button');
    if (!t || !ui?.contains(t)) return;
    if ('wdxLtMain' in t.dataset) showPop(PANELS[open] ? '' : last);
    else if (t.dataset.wdxLtOwn) { const k = t.dataset.wdxLtOwn; if (open === k) showPop(''); else if (k === 'makeup') openMakeup(); else if (k === 'hair') openHairs(); else showPop(k); }
    else if (t.dataset.wdxLtQ) { ctx.setQuality?.(t.dataset.wdxLtQ); syncOwn(); }
    else if (isFace(open) && faceMod() && t.closest('[data-wdx-lt-pop]')) faceMod().click(t, ui.querySelector('[data-wdx-lt-pop]')).then(() => { if (!disposed) syncOwn(); });
    else if (t.dataset.wdxLtOpen) showPop(t.dataset.wdxLtOpen, 'tab');
    else if (t.matches('[data-wdx-lt-photo]')) { showPop(''); if (photoOpen) closePhoto(); else openPhoto(); }
    else if (t.dataset.wdxLtHour) { const k = t.dataset.wdxLtHour; hour(k === 'night'); refreshPop(); emit('announce', {text: HOURS.find(h => h[0] === k)[1]}); }
    else if (t.dataset.wdxLtMood) { apply(t.dataset.wdxLtMood); emit('announce', {text: MOODS.find(m => m[0] === t.dataset.wdxLtMood)?.[1] || ''}); }
    else if (t.dataset.wdxLtBd) { backdrop(t.dataset.wdxLtBd); refreshPop(); }
    else if (t.dataset.wdxLtAdd) {
      const i = addLight({...LIGHT_PRESETS[t.dataset.wdxLtAdd]});
      refreshPop();
      ui.querySelector(`[data-wdx-lt-i="${i}"] input`)?.focus();
    } else if (t.dataset.wdxLtRemove !== undefined) {
      removeLight(Number(t.dataset.wdxLtRemove));
      refreshPop();
      ui.querySelector('[data-wdx-lt-pop] input, [data-wdx-lt-pop] button:not([disabled])')?.focus();
    }
  }
  function onWheel(e) {
    const g = e.target.closest?.('[data-wdx-strip="true"] :is([data-wdx-mk-grid], [data-wdx-hs-grid])');
    if (!g || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    g.scrollLeft += getComputedStyle(g).direction === 'rtl' ? -e.deltaY : e.deltaY;
    e.preventDefault();
  }
  function onKey(e) {
    if (isFace(open) && faceMod()?.key(e)) return;
    if (e.key === 'Escape' && open) {
      const b = ui.querySelector(OWN[open] ? `[data-wdx-lt-own="${open}"]` : '[data-wdx-lt-main]');
      showPop('');
      b?.focus();
      e.stopPropagation();
      return;
    }
  }
  function onDocDown(e) { if (open && ui && !ui.contains(e.target)) showPop('', false); }
  function mount(region) {
    if (disposed || el || !region || typeof document === 'undefined') { if (!el) handStage(); return; }
    el = region;
    ctx.css?.('lighting.css');
    bd = document.createElement('div');
    bd.className = 'wdx-lt-bd';
    bd.setAttribute('aria-hidden', 'true');
    el.prepend(bd);
    ui = document.createElement('div');
    ui.className = 'wdx-lt';
    ui.innerHTML = barHtml();
    el.append(ui);
    ui.addEventListener('input', onInput);
    ui.addEventListener('click', onClick);
    ui.addEventListener('keydown', onKey);
    ui.addEventListener('wheel', onWheel, {passive: false});
    document.addEventListener('pointerdown', onDocDown, true);
    globalThis.addEventListener?.('pagehide', notWaited);
    handStage();
    sync();
    findShop();
  }
  function handStage() {
    try { ctx.viewer?.setStage?.(stage); } catch (e) { emit('error', {module: NAME, code: 'stage', detail: String(e?.message || e)}); }
    const t = three();
    if (t?.scene) attach(t);
  }
  function apply(mood) {
    if (!isMood(mood)) return;
    const from = cur().backdrop === SHOP;
    if (from || mood === 'den') pickShop(false);
    put({mood, colour: RIGS[mood].tint, ...(from || mood === 'den' ? {backdrop: 'den'} : {})});
  }
  function backdrop(kind, {colour} = {}) {
    const x = kind === SHOP ? shopNow() : shops.find(q => shopKey(q) === kind);
    if (!x && (kind === SHOP || !isBackdrop(kind))) return;
    pickShop(!!x, x?.id);
    if (x && shop?.state === 'failed') dropShop();
    put({backdrop: x ? SHOP : kind, ...(HEX.test(colour || '') ? {colour} : {})});
    if (x) { wantShop(); refreshPop(); }
    if (kind === 'room') wantRoom();
  }
  function addLight(l = {}) {
    const ls = cur().lights;
    if (ls.length >= MAX_LIGHTS) return -1;
    put({lights: [...ls, cleanLight(l)]});
    return ls.length;
  }
  function updateLight(i, patch = {}) {
    const ls = [...cur().lights];
    if (!ls[i]) return false;
    ls[i] = cleanLight({...ls[i], ...patch}, ls[i]);
    put({lights: ls});
    return true;
  }
  function removeLight(i) { const ls = cur().lights; if (!ls[i]) return false; put({lights: ls.filter((_, k) => k !== i)}); return true; }

  async function loadPhoto() { return (photoMod ||= await import(`./photo.js${query()}`)); }
  async function openPhoto() {
    if (photoOpen || disposed) return;
    photoOpen = true;
    if (store?.get) store.set({ui: {...store.get().ui, photo: true}});
    emit('photo:open', {});
    sync();
    let M = null;
    try { M = await loadPhoto(); } catch (e) { emit('error', {module: NAME, code: 'photo', detail: String(e?.message || e)}); }
    if (!photoOpen || disposed || !M || typeof document === 'undefined') return;
    const overlay = ctx.region?.('overlay');
    if (overlay) {
      panel = document.createElement('div');
      panel.className = 'wdx-lt-photo';
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-labelledby', 'wdx-lt-photo-h');
      panel.innerHTML = M.panelHtml(P, {ASPECTS, PHOTO_SIZES, transparent: cur().backdrop === 'transparent', T: words});
      overlay.append(panel);
      panel.addEventListener('click', onPanelClick);
      panel.addEventListener('change', onPanelChange);
      panel.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closePhoto(); } });
      if (lastUrl) showLast(lastUrl);
      (panel.querySelector('input[name="wdx-lt-aspect"]:checked') || panel.querySelector('[data-wdx-lt-shoot]'))?.focus();
    }
    if (el) {
      frame = document.createElement('div');
      frame.className = 'wdx-lt-frame';
      frame.setAttribute('aria-hidden', 'true');
      frame.innerHTML = '<div class="wdx-lt-frame-box"><i class="wdx-lt-c wdx-lt-c1"></i><i class="wdx-lt-c wdx-lt-c2"></i><i class="wdx-lt-c wdx-lt-c3"></i><i class="wdx-lt-c wdx-lt-c4"></i></div>';
      el.insertBefore(frame, ui);
      if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(placeFrame); ro.observe(el); }
      placeFrame();
    }
    emit('announce', {text: 'Photo mode is on.'});
  }
  function closePhoto() {
    if (!photoOpen) return;
    photoOpen = false;
    ro?.disconnect(); ro = null;
    frame?.remove(); frame = null;
    panel?.remove(); panel = null;
    if (store?.get) store.set({ui: {...store.get().ui, photo: false}});
    emit('photo:close', {});
    sync();
    ui?.querySelector('[data-wdx-lt-photo]')?.focus();
    emit('announce', {text: 'Photo mode is off.'});
  }
  function framed(a, M = photoMod) {
    const canvas = three()?.renderer?.domElement, c = (canvas?.isConnected ? canvas : el).getBoundingClientRect(), r = M.frameRect(c.width, c.height, a[1] / a[2]);
    return {left: c.left + r.x, top: c.top + r.y, width: r.w, height: r.h};
  }
  function placeFrame() {
    if (!frame || !el || !photoMod) return;
    const er = el.getBoundingClientRect(), r = framed(ASPECTS.find(x => x[0] === P.aspect) || ASPECTS[1]);
    const box = frame.firstElementChild;
    Object.assign(box.style, {insetInlineStart: `${r.left - er.left}px`, insetBlockStart: `${r.top - er.top}px`, inlineSize: `${r.width}px`, blockSize: `${r.height}px`});
    frame.dataset.wdxLtGrid = P.grid ? 'on' : 'off';
  }
  function savePhotoPrefs() { setPref('photo', {aspect: P.aspect, long: P.long, grid: P.grid, hq: P.hq, transparent: P.transparent}); }
  function onPanelChange(e) {
    const t = e.target;
    if (t.name === 'wdx-lt-aspect') { P.aspect = t.value; placeFrame(); }
    else if (t.matches('[data-wdx-lt-size]')) P.long = Number(t.value) || 2048;
    else if (t.matches('[data-wdx-lt-grid]')) { P.grid = t.checked; placeFrame(); }
    else if (t.matches('[data-wdx-lt-hq]')) P.hq = t.checked;
    else if (t.matches('[data-wdx-lt-alpha]')) P.transparent = t.checked;
    savePhotoPrefs();
  }
  function status(text) { const s = panel?.querySelector('[data-wdx-lt-status]'); if (s) s.textContent = text; }
  function showLast(url) {
    const f = panel?.querySelector('[data-wdx-lt-last]');
    if (!f) return;
    f.hidden = false;
    f.querySelector('img').src = url;
  }
  async function onPanelClick(e) {
    const t = e.target.closest?.('button');
    if (!t) return;
    if (t.matches('[data-wdx-lt-close]')) { closePhoto(); return; }
    if (t.matches('[data-wdx-lt-save]')) { if (lastUrl) download(lastUrl); return; }
    if (t.matches('[data-wdx-lt-copy]')) { copyLast(); return; }
    if (!t.matches('[data-wdx-lt-shoot]') || busy) return;
    busy = true;
    t.disabled = true;
    panel.setAttribute('aria-busy', 'true');
    await fullDetail();
    if (!panel) { busy = false; return; }
    status('Taking your photo…');
    let blob = null;
    try {
      blob = await capture({aspect: P.aspect, long: P.long, transparent: P.transparent || cur().backdrop === 'transparent', hq: P.hq,
        onProgress: (n, of) => status(`Rendering, ${Math.round(n / of * 100)}% done.`)});
    } catch (err) { emit('error', {module: NAME, code: 'capture', detail: String(err?.message || err)}); }
    busy = false;
    if (panel) { t.disabled = false; panel.removeAttribute('aria-busy'); }
    if (!blob) { status('The photo couldn’t be made. Try a smaller size or turn Extra quality off.'); return; }
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = URL.createObjectURL(blob);
    lastBlob = blob;
    download(lastUrl);
    showLast(lastUrl);
    const dim = photoMod.photoSize(ASPECTS.find(x => x[0] === P.aspect) || ASPECTS[1], P.long);
    status(`Photo saved, ${dim.w} x ${dim.h} pixels.`);
    emit('announce', {text: 'Photo saved.'});
  }
  async function fullDetail() {
    const hd = () => { try { return ctx.viewer?.stats?.().hd; } catch { return null; } };
    for (let i = 0, at = 0, done = -1, h; i < 100 && (h = hd()) && h.total > h.done && !ctx.signal?.aborted && panel; i++) {
      if (h.done !== done) { done = h.done; at = i; }
      if (i - at > 32) return;
      status('Loading full detail');
      await new Promise(r => setTimeout(r, 250));
    }
  }
  function download(url) {
    const a = document.createElement('a');
    const who = store?.get?.().who || ctx.host?.who?.() || 'lucia';
    a.href = url; a.download = photoMod.fileName(who, P.aspect, new Date()).replace(/^save-garage/, 'vice-versa');
    document.body.append(a); a.click(); a.remove();
  }
  async function copyLast() {
    try {
      if (!lastBlob || typeof ClipboardItem !== 'function') throw new Error('no clipboard');
      await navigator.clipboard.write([new ClipboardItem({'image/png': lastBlob})]);
      status('Photo copied.');
    } catch { status('Your browser didn’t allow copying the picture. Use Save again instead.'); }
  }
  async function capture(opts = {}) {
    const V = ctx.viewer, go = () => captureNow(opts);
    if (V?.settled) return V.settled(async () => (opts.whole && V.headToToe ? V.headToToe(await part(opts.aspect), go) : go()));
    try { V?.holdPose?.(true); } catch {  }
    try { return await go(); } finally { try { V?.holdPose?.(false); } catch {  } }
  }
  async function part(aspect) {
    const a = ASPECTS.find(x => x[0] === aspect) || ASPECTS[1], t = three(), el = t?.renderer?.domElement;
    if (!el?.clientHeight) return 1;
    return (await loadPhoto()).frameRect(el.clientWidth, el.clientHeight, a[1] / a[2]).h / el.clientHeight;
  }
  async function captureNow({aspect = P.aspect, long = P.long, transparent = false, hq = P.hq, onProgress} = {}) {
    const a = ASPECTS.find(x => x[0] === aspect) || ASPECTS[1];
    const t = three();
    if (t?.scene && t.renderer && t.camera) {
      if (!rig || rig.scene !== t.scene) attach(t);
      try {
        const M = await loadPhoto(), s = cur(), dim = M.photoSize(a, long);
        const max = Math.min(PHOTO_MAX, t.renderer.capabilities?.maxTextureSize || PHOTO_MAX);
        const k = Math.min(1, max / Math.max(dim.w, dim.h));
        if (shop?.state === 'on' && !transparent) {
          return await globalThis.SGExtras3D.stageShot(framed(a, M), Math.round(dim.w * k), Math.round(dim.h * k), {frames: hq ? 64 : 24, note: onProgress, signal: ctx.signal});
        }
        const blob = await M.shoot({THREE: t.THREE || rig?.THREE, scene: t.scene, camera: t.camera, renderer: t.renderer},
          {w: Math.round(dim.w * k), h: Math.round(dim.h * k), ratio: a[1] / a[2], transparent: !!transparent || s.backdrop === 'transparent', hq: !!hq,
            paint: backdropPaint(s), mono: !!rigOf(s).mono, key: rig?.key, override, onProgress, signal: ctx.signal,
            live: rig?.viewer?.vvLive || null});
        if (blob || ctx.signal?.aborted) return blob;
      } catch (e) { emit('error', {module: NAME, code: 'capture', detail: String(e?.message || e)}); }
    }
    if (ctx.viewer?.renderTo) {
      const dim = {w: 0, h: 0}, L = clamp(Math.round(long) || 2048, 16, PHOTO_MAX);
      [dim.w, dim.h] = a[1] >= a[2] ? [L, Math.round(L * a[2] / a[1])] : [Math.round(L * a[1] / a[2]), L];
      try { return await ctx.viewer.renderTo(dim.w, dim.h, {transparent: !!transparent, scale: 2}); } catch { return null; }
    }
    return null;
  }
  function dispose() {
    if (disposed) return;
    closePhoto();
    disposed = true;
    clearTimeout(roomWatch);
    offs.splice(0).forEach(f => { try { f(); } catch {  } });
    dropShop();
    detach();
    try { ctx.viewer?.setStage?.(null); } catch {  }
    if (typeof document !== 'undefined') document.removeEventListener('pointerdown', onDocDown, true);
    globalThis.removeEventListener?.('pagehide', notWaited);
    if (ui) { ui.removeEventListener('input', onInput); ui.removeEventListener('click', onClick); ui.removeEventListener('keydown', onKey); ui.removeEventListener('wheel', onWheel); }
    ui?.remove(); bd?.remove(); ui = bd = el = null;
    if (lastUrl) { try { URL.revokeObjectURL(lastUrl); } catch {  } lastUrl = ''; }
  }

  if (bus?.on) {
    offs.push(bus.on('viewer:ready', () => {
      if (!el && ctx.region) mount(ctx.region('stage'));
      const t = three();
      if (t?.scene && (!rig || rig.scene !== t.scene)) attach(t);
      if (rig) rig.dirty = true;
      sync();
    }));
    for (const n of ['viewer:progress', 'outfit:change', 'char:change']) offs.push(bus.on(n, () => { if (rig) { rig.dirty = true; redraw(); } }));
    offs.push(bus.on('quality:change', () => { if (rig) { rig.built = ''; sync(); } }));
    offs.push(bus.on('host:update', () => syncUi()));
    offs.push(bus.on('layout:change', () => { makeRoom(); sync(); }));
    offs.push(bus.on('viewer:progress', d => { hdLoad = d?.hd || null; syncOwn(); }));
    for (const n of ['quality:change', 'char:change', 'store:change', 'makeup:change']) offs.push(bus.on(n, () => syncOwn()));
    offs.push(bus.on('hairs:open', () => openHairs()));
    offs.push(bus.on('char:change', () => { if (open === 'hair') openHairs(); }));
    offs.push(bus.on('viewer:ready', () => { const x = mkMod ? null : ctx.host?.makeupNow?.(); if (x && (x.staged || x.saved)) loadMakeup().then(m => { if (m && !disposed && !m.kit()) m.start(); }); }));
  }
  return {mount, apply, backdrop, addLight, updateLight, removeLight, openPhoto, closePhoto, capture, dispose, stage, state: cur,
    shop: () => (!inShop() ? '' : shop?.state || 'loading'),
    den: () => (!dressing(cur()) ? '' : !den ? 'loading' : den.state === 'on' && performance.now() - den.t0 < 520 ? 'loading' : den.state)};
}
