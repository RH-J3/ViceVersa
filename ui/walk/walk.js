import * as THREE from 'three';
import * as V from '../viewer3d.js';
import {plan, EYE, HALF} from './plan.js';
import {makeRoom} from './room.js';
import {Cars} from './cars.js';
import {Ink} from './ink.js';

const PASS = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
class Film {
  constructor(r) {
    this.r = r; this.steps = 6; this.down = [];
    this.scene = new THREE.Scene(); this.cam = new THREE.Camera();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const m = (f, uniforms) => new THREE.ShaderMaterial({depthTest: false, depthWrite: false, uniforms, vertexShader: PASS, fragmentShader: 'varying vec2 u;' + f});
    this.dn = m('uniform sampler2D t;uniform vec2 p;uniform float k;vec3 g(vec2 o){vec3 c=min(texture2D(t,u+o*p).rgb,vec3(24.));return k>.5?c*smoothstep(.55,2.2,max(c.r,max(c.g,c.b))):c;}void main(){vec3 c=g(vec2(0.))*4.;c+=g(vec2(-1.,-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.))+g(vec2(1.,1.));gl_FragColor=vec4(c/8.,1.);}',
      {t: {value: null}, p: {value: new THREE.Vector2()}, k: {value: 0}});
    this.up = m('uniform sampler2D t,b;uniform vec2 p;void main(){vec3 c=vec3(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){float w=(x==0?2.:1.)*(y==0?2.:1.);c+=texture2D(t,u+vec2(float(x),float(y))*p).rgb*w;}gl_FragColor=vec4(texture2D(b,u).rgb+c/16.*.85,1.);}',
      {t: {value: null}, b: {value: null}, p: {value: new THREE.Vector2()}});
    this.sum = m('uniform sampler2D t;uniform float k;void main(){gl_FragColor=vec4(texture2D(t,u).rgb,k);}', {t: {value: null}, k: {value: 1}});
    Object.assign(this.sum, {transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor});
    this.fin = m(`uniform sampler2D t,b;uniform float ex,gl,fade;vec3 a(vec3 c){c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c;c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);}
      void main(){vec3 c=texture2D(t,u).rgb+texture2D(b,u).rgb*gl;vec2 d=u-.5;c*=ex*(1.-dot(d,d)*.55)*fade;c=a(c);c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));gl_FragColor=vec4(c+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.,1.);}`,
      {t: {value: null}, b: {value: null}, ex: {value: 1.25}, gl: {value: 0.055}, fade: {value: 1}});
  }
  size(w, h) {
    this.free(); this.w = w; this.h = h;
    const t = (x, y, s = 0) => new THREE.WebGLRenderTarget(Math.max(1, x | 0), Math.max(1, y | 0), {type: THREE.HalfFloatType, samples: s, depthBuffer: !!s});
    this.rt = t(w, h, 4); this.acc = t(w, h);
    for (let i = 1; i <= this.steps; i++) this.down.push([t(w >> i, h >> i), t(w >> i, h >> i)]);
  }
  ready() { for (const [m, to] of [[this.dn, this.rt], [this.up, this.rt], [this.sum, this.rt], [this.fin, null]]) { this.quad.material = m; this.r.setRenderTarget(to); this.r.compile(this.scene, this.cam); } this.r.setRenderTarget(null); }
  pass(m, to) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }
  draw(scene, camera, n = 0) {
    const {r, dn, up, fin, down} = this;
    r.setRenderTarget(this.rt); r.render(scene, camera); this.calls = r.info.render.calls;
    if (n) { const s = this.sum.uniforms, auto = r.autoClear; s.t.value = this.rt.texture; s.k.value = 1 / n; r.autoClear = false; this.pass(this.sum, this.acc); r.autoClear = auto; }
    const whole = n ? this.acc.texture : this.rt.texture;
    let src = whole, w = this.w, h = this.h;
    down.forEach(([a], i) => { dn.uniforms.t.value = src; dn.uniforms.p.value.set(1 / w, 1 / h); dn.uniforms.k.value = i ? 0 : 1; this.pass(dn, a); src = a.texture; w = a.width; h = a.height; });
    let x = down.at(-1)[0];
    for (let i = down.length - 2; i >= 0; i--) { up.uniforms.t.value = x.texture; up.uniforms.p.value.set(1 / x.width, 1 / x.height); up.uniforms.b.value = down[i][0].texture; this.pass(up, down[i][1]); x = down[i][1]; }
    fin.uniforms.t.value = whole; fin.uniforms.b.value = x.texture; this.pass(fin, null);
  }
  free() { this.rt?.dispose(); this.acc?.dispose(); this.down.flat().forEach(t => t.dispose()); this.down = []; }
  dispose() { this.free(); this.quad.geometry.dispose(); for (const m of [this.dn, this.up, this.sum, this.fin]) m.dispose(); }
}

const MOODS = ['studio', 'vice', 'sunset'];
const LAMP = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 17.5h6M10 21h4M8.6 14.6a6 6 0 1 1 6.8 0c-.3.8-.4 1.6-.4 2.9H9c0-1.3-.1-2.1-.4-2.9z"/></svg>';
const WALKS = {KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0]};
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const turnTo = (a, b) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a));

export async function open({host, cars: given = [], left = 0, T = x => x, onOpen = () => {}, onLost = () => {}, onNone = () => {}, show = null}) {
  const el = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };
  const box = el('div', 'vw-walk'), hud = el('div', 'vw-hud'), title = el('div', 'vw-title'), count = el('p', 'vw-count'), tag = el('div', 'vw-tag'), foot = el('div', 'vw-foot');
  title.append(el('h2', '', T('Your garage')), count);
  const tagName = el('b', ''), tagWhere = el('span', ''), tagDo = el('i', '', T('Click to edit'));
  tagName.setAttribute('data-no-i18n', ''); tag.append(tagName, tagWhere, tagDo); tag.hidden = true;
  const light = el('button', 'vw-light', T('Change the light')), how = el('div', 'vw-how'); light.type = 'button'; light.insertAdjacentHTML('afterbegin', LAMP);
  how.append(...['W A S D to walk', 'Drag to look', 'Click a car to edit it'].map(x => el('span', '', T(x)))); foot.append(how, light);
  hud.append(title, tag, foot); box.append(hud); host.append(box);

  const r = new THREE.WebGLRenderer({antialias: false, powerPreference: 'high-performance'});
  r.toneMapping = THREE.NoToneMapping; r.info.autoReset = true;
  r.setOpaqueSort((a, b) => a.renderOrder - b.renderOrder || b.object.name.startsWith('wg-') - a.object.name.startsWith('wg-') || a.z - b.z || a.material.id - b.material.id || a.id - b.id);
  const cv = r.domElement; cv.className = 'vw-canvas'; cv.setAttribute('aria-label', T('Your garage')); box.prepend(cv);
  const P = plan(given.length), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1, 0.05, 220), film = new Film(r);
  cam.rotation.order = 'YXZ';
  let dirty = 3, alive = true, raf = 0, covered = !!show;
  const wake = (n = 2) => { dirty = Math.max(dirty, n); };
  const room = makeRoom(P, {renderer: r, quality: 'high', onChange: () => wake(3)});
  scene.add(room.group);
  const list = [], ctl = new AbortController(), breath = () => new Promise(ok => setTimeout(ok));

  let fine = 1;
  function resize() {
    const w = Math.max(2, box.clientWidth), h = Math.max(2, box.clientHeight), k = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3.7e6 / (w * h))) * fine;
    const W = Math.round(w * k), H = Math.round(h * k);
    r.setSize(W, H, false); film.size(W, H); room.resize(W, H);
    cam.aspect = w / h; cam.updateProjectionMatrix(); wake(3);
  }
  resize();
  const loader = new Cars({V, P, light: room.light, anisotropy: 8}), AHEAD = 4, weak = () => !!V.lowEnd?.() || fine < 0.6, order = given.map((spec, i) => ({spec, bay: P.bays[i]}));
  const warm = (i, kind) => { for (const next of order.slice(i, i + AHEAD)) loader.warm(next.spec, kind, ctl.signal); };
  let whole = covered && !weak();
  if (whole) for (let i = order.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [order[i], order[k]] = [order[k], order[i]]; }
  if (whole) loader.here(order[0].spec, 'fine', ctl.signal).then(() => { if (alive && whole) warm(1, 'fine'); }); else warm(0, 'plain');
  const raw = m => r.properties.get(m).currentProgram?.isReady() === false, blink = () => document.hidden || new Promise(ok => { requestAnimationFrame(ok); setTimeout(ok, 200); });
  async function shaders(of, eye = cam, world = scene) {
    const all = [];
    for (const o of [...of.children]) {
      r.setRenderTarget(film.rt); const its = [...r.compile(o, eye, world)].filter(raw); r.setRenderTarget(null);
      if (its.length) { all.push(...its); r.getContext().flush(); await blink(); if (!alive) return; }
    }
    while (alive && all.some(raw)) await new Promise(ok => setTimeout(ok, 10));
  }
  film.ready(); await shaders(scene);
  let env = room.takeEnv(); scene.environment = env; await breath();
  loader.setEnv(env);
  const ro = new ResizeObserver(resize); ro.observe(box);
  let ink = null;
  if (whole) (async () => { const like = loader.specks(), all = new THREE.Group(); all.children = like; ink = new Ink(r, env); const own = ink.warm(like); await shaders(own, ink.lens, own); await shaders(all); })().catch(e => { if (alive) console.warn('Walk your garage: shaders', e); });

  const me = {p: P.start.clone(), yaw: 0, pitch: -0.03, v: new THREE.Vector3()}, keys = new Set();
  let glide = null, over = null, lit = null, leaving = false;
  const spot = (i, a = 0.6, d = 5.1, y = 1.3) => {
    const b = P.bays[i], c = Math.cos(a) * d, s = Math.sin(a) * d, [nx, nz] = b.nose;
    return {p: new THREE.Vector3(b.x + nx * c - nz * s, y, b.z + nx * s + nz * c), at: new THREE.Vector3(b.x, 0.65, b.z)};
  };
  const facing = (p, at) => { const d = at.clone().sub(p); return {yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z))}; };
  const own = ({bay}, p) => { const C = Math.cos(bay.ry), S = Math.sin(bay.ry), x = p.x - bay.x, z = p.z - bay.z; return [C * x - S * z, S * x + C * z]; };
  const taken = p => list.some(c => { const [x, z] = own(c, p); return Math.abs(x) < c.size.w / 2 + 0.3 && Math.abs(z) < c.size.l / 2 + 0.3; });
  function wayTo(b) {
    const a = me.p.clone(); solid(a);
    const cars = list.map(({bay, size}) => ({x: bay.x, z: bay.z, C: Math.cos(bay.ry), S: Math.sin(bay.ry), w: size.w / 2, l: size.l / 2}));
    const clear = (p, q) => {
      for (const {x, z, C, S, w, l} of cars) {
        const px = C * (p.x - x) - S * (p.z - z), pz = S * (p.x - x) + C * (p.z - z), dx = C * (q.x - p.x) - S * (q.z - p.z) || 1e-9, dz = S * (q.x - p.x) + C * (q.z - p.z) || 1e-9;
        const u = (-w - 0.3 - px) / dx, v = (w + 0.3 - px) / dx, s = (-l - 0.3 - pz) / dz, t = (l + 0.3 - pz) / dz;
        if (Math.max(0, Math.min(u, v), Math.min(s, t)) < Math.min(1, Math.max(u, v), Math.max(s, t))) return false;
      }
      return true;
    };
    const at = [a, b], len = [0, Infinity], from = [-1, -1], done = [];
    if (clear(a, b)) { len[1] = a.distanceTo(b); from[1] = 0; } else {
      for (const {x, z, C, S, w, l} of cars) for (const [i, j] of [[w, l], [w, -l], [-w, l], [-w, -l]]) {
        const u = i + Math.sign(i) * 0.45, v = j + Math.sign(j) * 0.45, p = new THREE.Vector3(x + C * u + S * v, EYE, z - S * u + C * v);
        solid(p); if (!taken(p)) { at.push(p); len.push(Infinity); from.push(-1); }
      }
      for (;;) {
        let i = -1; for (let k = 0; k < at.length; k++) if (!done[k] && len[k] < (i < 0 ? Infinity : len[i])) i = k;
        if (i < 0 || i === 1) break;
        done[i] = true;
        for (let k = 1; k < at.length; k++) if (!done[k]) { const d = len[i] + at[k].distanceTo(at[i]); if (d < len[k] && clear(at[i], at[k])) { len[k] = d; from[k] = i; } }
      }
    }
    let end = 1; if (len[1] === Infinity) { end = 0; at.forEach((p, k) => { if (len[k] < Infinity && p.distanceTo(b) < at[end].distanceTo(b)) end = k; }); }
    const out = []; for (let i = end; i >= 0; i = from[i]) out.unshift(at[i]);
    return [me.p.clone(), ...out];
  }
  function goTo(p, look, secs, done = null) {
    const road = wayTo(p), far = [0];
    for (let i = 1; i < road.length; i++) far.push(far[i - 1] + Math.hypot(road[i].x - road[i - 1].x, road[i].z - road[i - 1].z));
    glide = {road, far, h0: me.p.y, h1: p.y, y0: me.yaw, y1: look ? turnTo(me.yaw, look.yaw) : me.yaw, x0: me.pitch, x1: look ? look.pitch : me.pitch, t: 0, secs: secs(far.at(-1)), done};
    wake();
  }
  const along = ({road, far}, d) => { const x = Math.max(0, Math.min(far.at(-1), d)); let i = 1; while (i < far.length - 1 && far[i] < x) i++; const k = far[i] > far[i - 1] ? (x - far[i - 1]) / (far[i] - far[i - 1]) : 1; return [road[i - 1].x + (road[i].x - road[i - 1].x) * k, road[i - 1].z + (road[i].z - road[i - 1].z) * k]; };
  function onRoad(g, k) {
    const all = g.far.at(-1), d = all * k, r = Math.min(0.35, d, all - d), p = [along(g, d - r), along(g, d), along(g, d + r)];
    me.p.set((p[0][0] + p[1][0] + p[2][0]) / 3, g.h0 + (g.h1 - g.h0) * k, (p[0][1] + p[1][1] + p[2][1]) / 3);
  }
  function enter(car) {
    if (leaving) return;
    leaving = true;
    const s = spot(car.bay.i, 0.55, 4.6, 1.25);
    goTo(s.p, facing(s.p, s.at), d => Math.min(1.9, 0.75 + d / 14), () => { if (alive) onOpen(car.id); });
  }
  function solid(p) {
    for (const c of list) {
      const b = c.bay, C = Math.cos(b.ry), S = Math.sin(b.ry); let [x, z] = own(c, p);
      const w = c.size.w / 2 + 0.35, l = c.size.l / 2 + 0.35;
      if (Math.abs(x) >= w || Math.abs(z) >= l) continue;
      if (w - Math.abs(x) < l - Math.abs(z)) x = Math.sign(x || 1) * w; else z = Math.sign(z || 1) * l;
      p.x = b.x + C * x + S * z; p.z = b.z - S * x + C * z;
    }
    p.x = Math.max(-HALF + 0.6, Math.min(HALF - 0.6, p.x)); p.z = Math.max(P.z1 + 0.8, Math.min(P.z0 - 0.7, p.z));
  }
  function move(dt) {
    if (glide) {
      const g = glide; g.t = Math.min(1, g.t + dt / g.secs);
      const k = ease(g.t); onRoad(g, k); me.yaw = g.y0 + (g.y1 - g.y0) * k; me.pitch = g.x0 + (g.x1 - g.x0) * k;
      wake(); if (g.t >= 1) { glide = null; g.done?.(); }
      return;
    }
    let x = 0, z = 0;
    for (const k of keys) if (WALKS[k]) { x += WALKS[k][0]; z += WALKS[k][1]; }
    const n = Math.hypot(x, z) || 1, sp = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 5.6 : 2.9, s = Math.sin(me.yaw), c = Math.cos(me.yaw);
    const to = new THREE.Vector3((x * c - z * s) / n * sp, 0, (-x * s - z * c) / n * sp), f = 1 - Math.exp(-dt * 9);
    me.v.lerp(to, f);
    if (me.v.lengthSq() < 1e-4) { me.v.set(0, 0, 0); return; }
    const was = me.p.clone(); me.p.addScaledVector(me.v, dt); me.p.y += (EYE - me.p.y) * f; solid(me.p); if (taken(me.p) && !taken(was)) me.p.set(was.x, me.p.y, was.z); wake();
  }

  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const carAt = e => {
    const b = cv.getBoundingClientRect(); ptr.set((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2); ray.setFromCamera(ptr, cam);
    let best = null, d = Infinity;
    for (const c of list) { const x = c.hits(ray.ray); if (x != null && x < d) { d = x; best = c; } }
    return best;
  };
  let drag = null;
  cv.addEventListener('pointerdown', e => { if (e.button) return; drag = {x: e.clientX, y: e.clientY, far: 0}; try { cv.setPointerCapture(e.pointerId); } catch {  } });
  cv.addEventListener('pointermove', e => {
    if (!drag) { hover(carAt(e)); return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.far += Math.abs(dx) + Math.abs(dy);
    if (leaving || drag.far < 5) return;
    glide = null; me.yaw += dx * 0.0032; me.pitch = Math.max(-1.1, Math.min(1.1, me.pitch + dy * 0.0032)); wake();
  });
  cv.addEventListener('pointerup', e => {
    const d = drag; drag = null;
    if (!d || d.far >= 5 || leaving) return;
    const c = carAt(e);
    if (c) { enter(c); return; }
    const at = ray.ray.intersectPlane(ground, new THREE.Vector3());
    if (at && at.distanceTo(me.p) < 26) { at.y = EYE; solid(at); goTo(at, null, d => Math.min(3, 0.5 + d / 7)); }
  });
  cv.addEventListener('pointercancel', () => { drag = null; });
  function hover(c) { if (over === c) return; over = c; cv.style.cursor = c ? 'pointer' : 'grab'; wake(); }
  const key = e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (WALKS[e.code] || e.code.startsWith('Shift')) { if (WALKS[e.code]) { e.preventDefault(); if (!leaving) glide = null; } keys.add(e.code); wake(); }
    else if (e.code === 'KeyE' && lit) enter(lit);
    else if (e.code === 'KeyL') mood();
  };
  const keyUp = e => keys.delete(e.code), still = () => { keys.clear(); drag = null; };
  document.addEventListener('keydown', key, true); document.addEventListener('keyup', keyUp, true); window.addEventListener('blur', still);

  let look = 0;
  function mood(name) {
    look = name ? Math.max(0, MOODS.indexOf(name)) : (look + 1) % MOODS.length;
    room.setMood(MOODS[look]);
    const was = env; env = room.takeEnv(); scene.environment = env; loader.setEnv(env); if (was !== env) was?.dispose?.(); wake(3);
  }
  light.addEventListener('click', () => mood());

  const top = new THREE.Vector3(), seen = c => { top.set(c.bay.x, c.size.h + 0.35, c.bay.z).project(cam); return top.z < 1 && Math.abs(top.x) < 1.1; };
  function names() {
    let near = over, d = Infinity;
    if (!near) for (const c of list) { const x = Math.hypot(c.bay.x - me.p.x, c.bay.z - me.p.z); if (x < 5.7 && seen(c)) { const k = x + Math.abs(top.x) * 1.5 - (c === lit ? 0.4 : 0); if (k < d) { d = k; near = c; } } }
    if (near !== lit) { if (lit) lit.want = 0; lit = near; if (lit) { lit.want = 1; tagName.textContent = lit.label; tagWhere.textContent = lit.where || ''; } }
    for (const c of list) {
      const on = c.on || 0, want = c.want || 0;
      if (on !== want) { c.on = Math.abs(want - on) < 0.02 ? want : on + (want - on) * 0.12; wake(); }
      if (on || want) c.lamps.set(c.on, me.p);
    }
    if (!lit || leaving) { tag.hidden = true; return; }
    const there = seen(lit);
    if (lit === over && (!there || Math.abs(top.x) > 0.92)) top.set(ptr.x, ptr.y + 0.08, 0);
    tag.hidden = !there && lit !== over;
    if (!tag.hidden) tag.style.transform = `translate(-50%,-100%) translate(${((top.x + 1) / 2 * box.clientWidth).toFixed(1)}px,${Math.max(96, (1 - top.y) / 2 * box.clientHeight).toFixed(1)}px)`;
  }

  async function uncover(now = false) {
    if (!covered) return;
    covered = false; finer = 0; wake(6);
    for (let i = 0; i < 4 && alive; i++) await new Promise(ok => requestAnimationFrame(ok));
    if (alive) await show.end(now);
  }
  const posed = new Set();
  async function pose(plain, left) {
    const last = f => list.findLast(x => !posed.has(x) && f(x)), c = covered && (last(x => x.hq) || plain && last(() => true)), want = c && show.wants(left);
    if (!want) return;
    posed.add(c); ink ||= new Ink(r, env);
    const got = await ink.draw(c, want.at, want.paint, want.W, want.H, {rest: pause, ready: shaders, alive: () => alive && covered}).catch(e => { if (alive) console.warn('Walk your garage: loading screen', e); return null; });
    if (alive) { show.put(want, got, c.label); if (got) show.open(() => uncover(true)); }
  }

  const FINER = 24, part = (i, b) => { let f = 1, x = 0; for (; i; i = Math.floor(i / b)) { f /= b; x += f * (i % b); } return x - 0.5; };
  let last = 0, slow = 0, finer = 0;
  const dot = () => 2 * Math.tan(cam.fov * Math.PI / 360) / film.h, FAR = {seen: 0.75, floor: 1.5 / 0.62};
  function picture(n = 0) {
    loader.detail(me.p, dot() * FAR.floor); room.mirror(scene, cam);
    loader.detail(me.p, n ? 0 : dot() * FAR.seen); film.draw(scene, cam, n);
  }
  function finerStill() {
    finer++;
    if (finer > 1) cam.setViewOffset(film.w, film.h, part(finer, 2), part(finer, 3), film.w, film.h);
    picture(finer);
    if (finer > 1) cam.clearViewOffset();
  }
  const MIX = 0.6, mixes = [], shades = () => room.shades(list.map(c => c.shadow));
  function exchange(was, c) {
    c.on = was.on; c.want = was.want; c.lamps.set(c.on || 0, me.p); c.mix.value = 1e-4;
    was.lamps.root.visible = false;
    scene.add(c.group); list[list.indexOf(was)] = c; shades();
    if (lit === was) lit = c; if (over === was) over = c;
    mixes.push({was, c, t: 0}); wake(3);
  }
  function mixing(dt) {
    for (const x of [...mixes]) {
      x.t = Math.min(1, x.t + dt / MIX); x.c.mix.value = Math.max(1e-4, x.t); x.was.mix.value = -x.t; wake();
      if (x.t >= 1) { mixes.splice(mixes.indexOf(x), 1); loader.remove(x.was); }
    }
  }
  function draw() {
    finer = 0;
    cam.position.copy(me.p); cam.rotation.set(me.pitch, me.yaw, 0); cam.updateMatrixWorld();
    names();
    room.beams(list.filter(c => c.on > 0 && c.lamps.beam).sort((a, b) => b.on - a.on).slice(0, 2).map(c => ({...c.lamps.beam, k: c.lamps.beam.k * c.lamps.now})));
    picture();
  }
  function tick(t) {
    if (!alive) return;
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (t - last) / 1000 || 0.016), gap = t - last; last = t;
    move(dt); mixing(dt);
    if (!alive || covered || document.hidden) return;
    if (dirty <= 0) { if (WALK.ready && finer < FINER) finerStill(); return; }
    dirty--; draw();
    if (WALK.ready && gap < 200) { slow = slow * 0.96 + (gap > 26 ? 1 : 0) * 0.04; if (slow > 0.8 && fine > 0.55) { fine -= 0.15; slow = 0; resize(); } }
  }

  const lookAt = (p, at, fov = 60) => { glide = null; me.v.set(0, 0, 0); me.p.set(...p); Object.assign(me, facing(me.p, new THREE.Vector3(...at))); cam.fov = fov; cam.updateProjectionMatrix(); wake(3); };
  const WALK = globalThis.WALK = {ready: false, list, me, mood, draw, FAR, info: () => ({calls: film.calls, w: film.w, h: film.h, fine, finer}),
    near: (i, a, d, y) => { const s = spot(i, a, d, y); lookAt(s.p.toArray(), s.at.toArray(), 46); },
    look: k => { const {z0, z1, bays} = P, z = i => bays[Math.min(i, bays.length - 1)].z;
      lookAt(...({door: [[0, 1.6, z0 - 1.6], [0, 1.2, z1], 62], hero: [[0.7, 1.15, z(0) + 5.6], [-1.1, 0.95, z(4)], 50], low: [[0, 0.5, z(2) + 3], [0, 0.95, z1], 60],
        left: [[1.4, 1.35, z(2) + 2.6], [-5.2, 0.55, z(2) - 0.8], 58], right: [[-1.4, 1.35, z(3) + 2.6], [5.2, 0.55, z(3) - 0.8], 58], back: [[0, 1.7, z1 + 2.4], [0, 1, z0], 62]})[k]); }};

  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); if (alive) { close(); onLost(); } });
  function close() {
    if (!alive) return;
    alive = false; cancelAnimationFrame(raf); ctl.abort(); ro.disconnect();
    document.removeEventListener('keydown', key, true); document.removeEventListener('keyup', keyUp, true); window.removeEventListener('blur', still);
    ink?.dispose(); loader.dispose(); room.dispose(); film.dispose(); spare.dispose(); env?.dispose?.(); r.dispose(); r.forceContextLoss?.(); box.remove();
    if (globalThis.WALK === WALK) delete globalThis.WALK;
  }

  let sharp = 0, best = 0;
  const say = n => {
    const lost = given.length - list.length;
    count.textContent = n < given.length ? T(`${n} of ${given.length} cars are in`) : [T(list.length === 1 ? '1 car' : `${list.length} cars`), left && T(`no 3D model: ${left}`), lost && T(`not loaded: ${lost}`), sharp < best && T(`adding detail, ${best - sharp} to go`)].filter(Boolean).join(' · ');
    if (covered) show.say(count.textContent);
  };
  let since = performance.now();
  const pause = () => (performance.now() - since < (covered ? 30 : dirty > 0 ? 7 : 16) ? null : new Promise(ok => setTimeout(ok)).then(() => { since = performance.now(); }));
  const aside = new THREE.Scene(), spare = new THREE.WebGLRenderTarget(4, 4, {type: THREE.HalfFloatType, samples: 4});
  async function toCard(c) {
    const pics = new Set();
    c.group.traverse(o => { if (o.material) for (const t of [...Object.values(o.material), ...(o.material.userData.pics || [])]) if (t?.isTexture && t !== env) pics.add(t); });
    for (const t of [...pics, c.shade]) { await pause(); if (!alive) return; r.initTexture(t); }
    await shaders(c.group);
    if (!alive) return;
    const parts = [];
    c.group.traverse(o => { if (o.isMesh || o.isSprite) parts.push(o); });
    aside.environment = env;
    for (const o of parts) {
      await pause(); if (!alive) return;
      const cull = o.frustumCulled; o.frustumCulled = false; aside.children = [o];
      r.setRenderTarget(spare); r.render(aside, cam); r.setRenderTarget(null);
      o.frustumCulled = cull; aside.children = [];
    }
  }
  (async () => {
    const {signal} = ctl, MOST = 40, LONG = 20000, begun = performance.now(), within = (what, ms) => Promise.race([what.then(() => true), new Promise(ok => setTimeout(ok, ms, false))]);
    let came = 0, first = 0, tail = Promise.resolve();
    const behind = [], left = () => (came > 3 ? (performance.now() - first) / (came - 1) : 0) * (order.length - came);
    const bring = async (c, spec) => {
      if (!alive) return;
      try {
        if (c) {
          if (covered) await show.calm(); await toCard(c); if (!alive) return;
          scene.add(c.group); list.push(c); shades(); wake(3); if (c.hq) sharp++;
        }
      } catch (e) { if (!alive) return; console.warn('Walk your garage:', spec.label, e); }
      first ||= performance.now(); say(++came); await pose(!whole || came > 2, left());
    };
    say(0);
    for (let i = 0; i < order.length && alive; i++) {
      const {spec, bay} = order[i]; let c = null;
      if (whole) {
        if (i) warm(i, 'fine');
        if (!covered || i >= MOST || performance.now() - begun + left() > LONG || !(await within(loader.here(spec, 'fine', signal), 7000))) { whole = false; order.push(...order.splice(i).sort((a, b) => a.bay.i - b.bay.i)); i--; continue; }
      } else {
        warm(i, 'plain');
        if ((i > 2 || i + 2 > order.length) && !weak()) for (const c of list.filter(c => !c.hq).slice(0, 2)) loader.warm(c.spec, 'fine', signal);
      }
      try {
        if (whole) c = await loader.load(spec, bay, {signal, pause, fine: true}).catch(e => { if (alive) console.warn('Walk your garage:', spec.label, e); return null; });
        if (!alive) return;
        c ||= await loader.load(spec, bay, {signal, pause});
      } catch (e) { if (!alive) return; console.warn('Walk your garage:', spec.label, e); }
      behind.push(tail = tail.then(() => bring(c, spec)));
      while (behind.length > (covered ? 2 : 0)) await behind.shift();
    }
    await tail;
    if (!alive) return;
    if (!list.length) { close(); onNone(); return; }
    list.sort((a, b) => a.bay.i - b.bay.i);
    const todo = weak() ? [] : list.filter(c => !c.hq), far = c => Math.hypot(c.bay.x - me.p.x, c.bay.z - me.p.z);
    best = Math.min(MOST, sharp + todo.length); say(given.length); uncover();
    while (sharp < best && alive) {
      todo.sort((a, b) => far(a) - far(b));
      for (const next of todo.slice(0, AHEAD)) loader.warm(next.spec, 'fine', signal);
      const was = todo.shift();
      try {
        const c = await loader.load(was.spec, was.bay, {signal, pause, fine: true, like: was});
        if (c && alive) await toCard(c);
        if (!alive) return;
        if (c) exchange(was, c);
      } catch (e) { if (!alive) return; console.warn('Walk your garage:', was.label, e); }
      sharp++; say(given.length);
    }
    loader.settle(); ink?.dispose(); ink = null; WALK.ready = true; wake(3);
  })().catch(e => { console.error('Walk your garage', e); uncover(true); });
  cv.style.cursor = 'grab';
  raf = requestAnimationFrame(tick);
  return {close, back: () => false};
}
