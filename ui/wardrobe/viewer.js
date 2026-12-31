// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
export const NAME = 'viewer';
export const LANE = 'A';
export const CAMERAS = Object.freeze(['full', 'upper', 'face', 'hands', 'feet', 'back', 'three-quarter']);
export const AUTO_FRAME = Object.freeze({shoes: 'feet', hats: 'face', glasses: 'face', jewellery: 'upper', tops: 'upper', bottoms: 'full', full: 'full', hair: 'face'});

const CAM_LABEL = {full: 'Full body', upper: 'Upper body', face: 'Face', hands: 'Hands', feet: 'Feet', back: 'Back', 'three-quarter': 'Three-quarter'};
const HEX8 = /^[0-9a-f]{8}$/;
const FADE_MS = 380;
const ACCENT = [0.22, 0.42, 1];
const PREVIEW_RIM = [0.55, 0.5, 0.25];
const PART_ORDER = ['full', 'outer', 'top', 'bottom', 'feet', 'hair', 'hat', 'mask', 'glasses', 'neck', 'gloves', 'watch', 'bracelet', 'accessory'];
const abortErr = () => { try { return new DOMException('aborted', 'AbortError'); } catch { return Object.assign(new Error('aborted'), {name: 'AbortError'}); } };
const isAbort = e => e?.name === 'AbortError';
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const BUSY_DELAY = 300;
export const PREFETCH_MAX = 8;

export function dressPlan(drawn, loading, want, m3d = () => true) {
  const wantIds = new Set(want.map(p => p.id)), drawnIds = new Set(drawn.map(d => d.id)), load = new Set(loading);
  return {
    hide: drawn.filter(d => wantIds.has(d.id) && !!want.find(p => p.id === d.id).hidden !== !!d.hidden).map(d => [d.id, !!want.find(p => p.id === d.id).hidden]),
    stop: loading.filter(id => !wantIds.has(id)),
    gone: drawn.filter(d => !wantIds.has(d.id)).map(d => d.id),
    add: want.filter(p => !drawnIds.has(p.id) && !load.has(p.id) && m3d(p.id)).map(p => p.id),
    wait: want.filter(p => load.has(p.id)).map(p => p.id),
  };
}
export function stillGone(gone, want) {
  const w = new Set(want.map(p => p.id));
  return gone.filter(id => !w.has(id));
}

export const preload = v => Promise.all(['./avatar-stream', './viewer-hair', './viewer-look', './viewer-camera', './viewer-stances', './viewer-still', './viewer-npc', './viewer-idle', './viewer-dress', './viewer-tattoo', './viewer-live', './viewer-lamps', './viewer-film', './viewer-cloth', './viewer-coat', './viewer-fit', './viewer-brow', './viewer-muscle', './viewer-style', './viewer-body', './worn-wrap', './viewer-groom', './off-page', './viewer-zones', './viewer-skinplaces', './viewer-press', '../studio-layers'].map(n => import(`${n}.js${v}`)));
export function create(ctx = {}) {
  const bus = ctx.bus, store = ctx.store, host = ctx.host || {};
  const t = (s, ...a) => (ctx.t ? ctx.t(s, ...a) : String(s).replace(/\{(\d+)\}/g, (m, i) => a[i] ?? m));
  const emit = (n, d) => bus?.emit(n, d);
  const offs = [];
  const q = () => { try { return new URL(import.meta.url).search; } catch { return ''; } };
  let M = null;
  let el = null, dom = {};
  let faceU = null;
  const mk = {id: '', job: 0, tex: null};
  let view = null, hairShared = null, hairLod = null, cache = null, queue = null, slicer = null;
  let live = null;
  let who = '', shape = '', quality = 'web', framed = false, built = 0, stage = null, disposed = false;
  let C = null;
  const slots = new Map();
  let base = null, baseHair = [];
  let asked = [], want = [];
  const veiled = new Set();
  let dressJob = 0, dressCtl = null;
  let charJob = 0, charBusy = 0, swapping = false;
  const hd = {done: 0, total: 0};
  let lit = null, pv = null;
  const cam = {preset: 'three-quarter', tween: null, side: 'R', turntable: false, active: false, keys: new Set()};
  const fades = new Set();
  const perf = {draws: [], bytes: 0, bytesDirty: true};
  let waitModels = null, lostNote = '', progress = {loaded: 0, total: 0};
  let paused = false;
  let busyTimer = 0, prefetchCtl = null;
  let armsOut = ctx.prefs?.get?.('armsOut', false) === true;
  const stance = {key: null, feet: '', floor: null};
  const idle = {pick: typeof ctx.prefs?.get?.('idle', null) === 'boolean' ? ctx.prefs.get('idle', null) : null, rig: null, clock: 0, amp: 0, prev: 0, drawn: 0, quietAt: 0, holds: 0,
    seen: true, shown: true, ver: -1, rebind: true, roots: [], active: false, fps: 30, change: -1, cost: 0, at: 0,
    fixed: Number(ctx.prefs?.get?.('idleFps', 0)) || 0, get on() { return this.pick ?? !view?.software; }};
  const rmq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const calm = () => !!rmq?.matches;

  async function parts() {
    if (M) return M;
    const v = q();
    const [V, S, H, L, Cm, St, Sl, N, I, D, Tt, Lv, La, Fi, Cl, Co, Ft, Br, Mu, Hs, Bd, Wr, Gr, Of, Zo, Sp, Pr, Ly, Hf] = await Promise.all([host.viewerModule(), import(`./avatar-stream.js${v}`), import(`./viewer-hair.js${v}`),
      import(`./viewer-look.js${v}`), import(`./viewer-camera.js${v}`), import(`./viewer-stances.js${v}`), import(`./viewer-still.js${v}`),
      import(`./viewer-npc.js${v}`), import(`./viewer-idle.js${v}`), import(`./viewer-dress.js${v}`), import(`./viewer-tattoo.js${v}`),
      import(`./viewer-live.js${v}`), import(`./viewer-lamps.js${v}`), import(`./viewer-film.js${v}`), import(`./viewer-cloth.js${v}`), import(`./viewer-coat.js${v}`), import(`./viewer-fit.js${v}`), import(`./viewer-brow.js${v}`), import(`./viewer-muscle.js${v}`), import(`./viewer-style.js${v}`), import(`./viewer-body.js${v}`), import(`./worn-wrap.js${v}`), import(`./viewer-groom.js${v}`), import(`./off-page.js${v}`), import(`./viewer-zones.js${v}`), import(`./viewer-skinplaces.js${v}`), import(`./viewer-press.js${v}`), import(`../studio-layers.js${v}`), import(`./hair-facts.js${v}`)]);
    const THREE = await import('three');
    away = Of.createOffPage();
    M = {V, THREE, S, H, L, C: Cm, St, Sl, N, I, D, Tt, Lv, La, Fi, Cl, Co, Ft, Br, Mu, Hs, Bd, Wr, Gr, Zo, Sp, Pr, Ly, Hf, recut: () => import(`./viewer-recut.js${v}`), face: () => import(`./viewer-face.js${v}`)};
    return M;
  }
  let away = null;
  const chars = () => host.models3d?.()?.manifest || null;
  const charOf = w => (chars()?.web3d !== false && chars()?.chars?.[w]) || null;
  let hdPlus = ctx.prefs?.get?.('hdplus', true) === true;
  const hdplus = () => !!(hdPlus && M?.S.hdplusOk(chars()));
  const BODY_UNDER = {top: ['b4d9d470'], bottom: ['e0622b84'], full: ['b4d9d470', 'e0622b84']}, OTHER_CUT = 0.035;
  const CORSET = 'f272ee21';
  const hidesOf = m => { const h = m.hides || []; return m.layer === CORSET && C?.layers ? h.filter(x => !Object.values(C.layers).includes(x?.[0])) : h; };
  function itemOf(id) {
    const it = ctx.data?.item?.(id, who), g = chars()?.items?.[who]?.[it?.like || M?.Hf?.LIKE[id] || id];
    if (it?.m3d) return {id, part: it.part || g?.slot || '', slot: it.slot || null, m3d: {...it.m3d, hdp: it.m3d.hdp || g?.src?.hdp || null, rgb: it.m3d.rgb || g?.rgb || null, lent: g?.lent || null}, name: it.name};
    return g ? {id, part: g.slot || '', slot: null, m3d: {web: g.src?.web || null, hd: g.src?.hd || null, hdp: g.src?.hdp || null, tint: g.tint ?? null, rgb: g.rgb ?? null,
      layer: g.layer || '', hides: g.hides || [], hair: !!g.hair, lent: g.lent || null}, name: null} : null;
  }
  const clothOf = it => { const x = it && ctx.data?.item?.(it.id, who), g = it && chars()?.items?.[who]?.[it.id]; return it ? {name: x?.name || it.name || g?.n || '', cat: x?.cat || '', sub: x?.sub || '', part: it.part || g?.slot || '', colour: x?.colour?.name || '', made: m => M.Zo?.madeOf(it.id, m)} : null; };
  const srcOf = m3d => (m3d ? {web: m3d.web, hd: m3d.hd, hdp: m3d.hdp} : null);
  async function lend(w, styles) {
    const items = chars()?.items?.[w], [people, doc] = items ? await Promise.all([npcIndex(), M.N.loadMore()]) : [], form = doc?.shapes?.[w], to = form && M.N.placesOf(form.mean, form.own);
    for (const [id, all] of Object.entries((items && styles) || {})) if (typeof all === 'string' && items[all]) items[id] = {...items[all], n: items[id]?.n || ''};
    for (const [id, all] of Object.entries((to && people?.[w] && styles) || {})) for (const x of typeof all === 'string' ? [] : all) {
      const p = people[w][x], h = p && (p.hairs?.find(y => y.slot !== 'base-face') || {src: p.hair}), from = p && (h.onto?.from || M.N.placesOf(form.mean, form[p.id]));
      if (!h?.src?.web || !from) continue;
      items[id] = {...items[id], slot: 'hair', hair: true, src: {web: h.src.web}, lent: {onto: {key: 'own', from, to}, full: !!h.full, wild: !!h.wild}};
      break;
    }
  }
  const lentTo = it => {
    const lent = it?.m3d?.lent, on = C?.npc && (lent || it?.m3d?.hair) ? C.places : null;
    if (!lent && !on) return {};
    const body = template(M.S.tiersFor(C.base, 'web')[0].src, 'web', {kind: 'base'});
    const buzz = on && who === 'jason' && M.Hs.BARE.under.includes(it.id) && chars()?.items?.jason?.[M.Hs.BARE.cut]?.src || null;
    return {...lent, lent: !!lent, worn: true, body, buzz: buzz && M.S.tiersFor(buzz, 'web')[0].src, ...(on ? {onto: {key: `on:${on.key}`, from: lent?.onto.from || on.from, to: on.to}} : {})};
  };
  let npcIdx = null, npcWant = '';
  const hairTry = {lucia: null, jason: null};
  const npcNow = w => {
    let x = null;
    try { x = host.npcLook?.(w) || null; } catch { x = null; }
    const id = M?.N ? M.N.lookId(x) : (x?.id || ''), hair = hairTry[w] ?? x?.hair ?? '';
    return hair ? `${id}|${hair}` : id;
  };
  async function tryHair(w, id) {
    if (w !== 'lucia' && w !== 'jason') return false;
    const x = id ? (await npcIndex())?.[w]?.[id] : null, ok = !id || !!(x?.hair && x.strands);
    hairTry[w] = id && !ok ? '' : id || null;
    if (who === w && base && !paused && npcNow(w) !== npcWant) await setCharacter(w, {shape});
    return ok;
  }
  let toneWas = '';
  const toneNow = w => { try { return M?.N?.skinWord(host.skinNow?.(w), !!npcNow(w)) || ''; } catch { return ''; } };
  let buildWas = '', trying = null;
  const bodyNow = w => { try { return (trying?.who === w ? trying.body : host.bodyNow?.(w)) || null; } catch { return null; } };
  const buildNow = w => { try { return M?.Bd?.wordOf(bodyNow(w)) || ''; } catch { return ''; } };
  const asNow = w => w === who && npcNow(w) === npcWant && toneNow(w) === toneWas && buildNow(w) === buildWas;
  if (typeof document !== 'undefined') document.addEventListener('vv-ownhair', () => { npcIdx = null; });
  function npcIndex() {
    const a = host.models3d?.()?.assets, b = typeof a?.base === 'string' ? a.base : '';
    if (!b || !M?.N) return Promise.resolve(null);
    if (npcIdx?.base === b) return npcIdx.p;
    const path = typeof a.npc === 'string' && /^(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./-]{0,200}\.json$/.test(a.npc) ? a.npc : M.N.INDEX;
    const p = (async () => {
      try {
        const more = M.N.loadMore(), own = M.N.loadOwn(), r = await fetch(new URL(path, b).href, {credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'cors', cache: 'no-cache', signal: AbortSignal.timeout?.(20000)});
        return r.ok ? M.N.withMore(M.N.readIndex(await r.json(), b), await more, b, await own) : null;
      } catch { return null; }
    })();
    npcIdx = {base: b, p};
    return p;
  }
  const underSkin = id => !!(C?.skin?.length && M?.N?.underSkin(C, chars()?.items?.[who]?.[id]));

  function mount(region) {
    el = region;
    if (!el || typeof document === 'undefined') return;
    ctx.css?.('viewer.css');
    const camBtn = (k, i) => `<button type="button" class="wdx-cam-b" data-wdx-cam="${k}" aria-pressed="${k === cam.preset}" aria-keyshortcuts="${i + 1}"><span>${CAM_LABEL[k]}</span><kbd aria-hidden="true" data-no-i18n>${i + 1}</kbd></button>`;
    const ico = (id, label, attr) => `<button type="button" class="btn small quiet wdx-cam-i" ${attr} aria-label="${label}" title="${label}"><svg class="icon" aria-hidden="true"><use href="#i-${id}"/></svg></button>`;
    const svg = id => `<svg class="icon" aria-hidden="true"><use href="#i-${id}"/></svg>`;
    el.insertAdjacentHTML('beforeend', `<div class="wdx-view" data-wdx-view>
      <div class="wdx-canvas" data-wdx-canvas tabindex="0" role="group" aria-roledescription="3D view" aria-label="3D view. Drag or use the arrow keys to turn, plus and minus to zoom, 1 to 7 for camera presets, R to reset."></div>
      <div class="wdx-ghost" data-wdx-ghost aria-hidden="true"></div>
      <p class="wdx-pill" data-wdx-pill hidden>Preview</p>
      <p class="wdx-busy" data-wdx-busy hidden><span class="wdx-busy-s" aria-hidden="true"></span><span class="vh">Loading</span></p>
      <p class="wdx-hd" data-wdx-hd hidden><span class="wdx-hd-dot" aria-hidden="true"></span><span data-wdx-hd-text></span></p>
      <div class="wdx-msg" data-wdx-msg hidden><p data-wdx-msg-text></p><button type="button" class="btn small" data-wdx-retry hidden>Show in 3D</button></div>
      <pre class="wdx-perf" data-wdx-perf data-no-i18n hidden></pre>
      <div class="wdx-cams" role="toolbar" aria-label="3D view controls">
        <div class="wdx-cams-row wdx-cams-tools" data-wdx-rove="cam-tools">
          <button type="button" class="btn small quiet wdx-cam-m" data-wdx-cam-menu aria-expanded="false" aria-controls="wdx-cam-pop" aria-labelledby="wdx-cam-l wdx-cam-now" title="Camera presets">${svg('camera')}<span class="vh" id="wdx-cam-l">Camera presets</span><span id="wdx-cam-now" data-wdx-cam-now>${CAM_LABEL[cam.preset]}</span>${svg('chevron-down')}</button>
          <span class="wdx-cams-sep" aria-hidden="true"></span>
          ${ico('refresh', 'Turntable', 'data-wdx-spin aria-pressed="false"')}${ico('wind', 'Idle animation', `data-wdx-idle aria-pressed="${idle.on && !reduced()}"${reduced() ? ' disabled' : ''}`)}${ico('user', 'Arms out, to check the fit', `data-wdx-arms aria-pressed="${armsOut}"`)}${ico('restore', 'Reset view', 'data-wdx-reset')}
        </div>
        <div class="wdx-cam-pop" id="wdx-cam-pop" data-wdx-cam-pop role="group" aria-label="Camera presets" hidden>
          <div class="wdx-cams-row wdx-cams-presets" data-wdx-rove="cams">${CAMERAS.map(camBtn).join('')}</div>
          <div class="wdx-cams-row wdx-cams-turn" data-wdx-rove="cam-turn">${ico('dpad-left', 'Turn left', 'data-wdx-turn="-1"')}${ico('dpad-right', 'Turn right', 'data-wdx-turn="1"')}${ico('minus', 'Zoom out', 'data-wdx-zoom="1"')}${ico('plus', 'Zoom in', 'data-wdx-zoom="-1"')}</div>
          <button type="button" class="wdx-cam-b wdx-cam-ink" data-wdx-cam-ink hidden><span>Look at the tattoos</span></button>
        </div>
        <div class="wdx-cam-pop wdx-cam-look" data-wdx-cam-look role="group" aria-label="Tattoos" hidden>
          <p class="wdx-ink" data-wdx-ink role="status" hidden></p>
          <button type="button" class="wdx-cam-b" data-wdx-ink-next><span>Next tattoo</span>${svg('chevron-right')}</button>
        </div>
      </div>
    </div>`);
    const $ = s => el.querySelector(s);
    dom = {view: $('[data-wdx-view]'), canvas: $('[data-wdx-canvas]'), ghost: $('[data-wdx-ghost]'), pill: $('[data-wdx-pill]'), hd: $('[data-wdx-hd]'), busy: $('[data-wdx-busy]'),
      hdText: $('[data-wdx-hd-text]'), msg: $('[data-wdx-msg]'), msgText: $('[data-wdx-msg-text]'), retry: $('[data-wdx-retry]'), perf: $('[data-wdx-perf]'),
      camMenu: $('[data-wdx-cam-menu]'), camPop: $('[data-wdx-cam-pop]'), camNow: $('[data-wdx-cam-now]'),
      ink: $('[data-wdx-ink]'), camInk: $('[data-wdx-cam-ink]'), look: $('[data-wdx-cam-look]'), inkNext: $('[data-wdx-ink-next]')};
    const s0 = store?.get?.().camera;
    if (s0?.preset && CAMERAS.includes(s0.preset)) cam.preset = s0.preset;
    cam.turntable = !!s0?.turntable && !reduced();
    syncBar();
    const on = (node, ev, f, o) => { node.addEventListener(ev, f, o); offs.push(() => node.removeEventListener(ev, f, o)); };
    on(dom.view, 'click', e => {
      const b = e.target.closest?.('button');
      if (!b || !dom.view.contains(b)) return;
      if (b.dataset.wdxCam) { lookOver(); camera(b.dataset.wdxCam); camPop(false); }
      else if ('wdxCamInk' in b.dataset || 'wdxInkNext' in b.dataset) nextInk();
      else if ('wdxCamMenu' in b.dataset) camPop(dom.camPop?.hidden);
      else if ('wdxIdle' in b.dataset) setIdle(!idle.on);
      else if (b.dataset.wdxTurn) turn(Number(b.dataset.wdxTurn) * 0.4);
      else if (b.dataset.wdxZoom) zoomBy(Number(b.dataset.wdxZoom) > 0 ? 1 / 0.82 : 0.82);
      else if ('wdxSpin' in b.dataset) setTurntable(!cam.turntable);
      else if ('wdxArms' in b.dataset) setArmsOut(!armsOut);
      else if ('wdxReset' in b.dataset) { lookOver(); camera('reset'); }
      else if ('wdxRetry' in b.dataset) { lostNote = ''; note(''); rebuild(); }
    });
    on(dom.canvas, 'keydown', onKey);
    on(dom.canvas, 'sg-3d-lost', onLost);
    on(dom.view, 'keydown', e => { if (e.key === 'Escape' && dom.camPop && !dom.camPop.hidden) { e.preventDefault(); e.stopPropagation(); camPop(false); dom.camMenu?.focus(); } });
    on(document, 'pointerdown', e => { if (dom.camPop && !dom.camPop.hidden && !e.target.closest?.('[data-wdx-cam-pop], [data-wdx-cam-menu]')) camPop(false); }, true);
    on(document, 'visibilitychange', () => { idle.shown = document.visibilityState !== 'hidden'; if (idle.shown) view?.wake?.(); });
    if (typeof IntersectionObserver === 'function') {
      const io = new IntersectionObserver(es => { for (const x of es) idle.seen = x.isIntersecting; if (idle.seen) view?.wake?.(); });
      io.observe(dom.canvas);
      offs.push(() => io.disconnect());
    }
    if (rmq?.addEventListener) on(rmq, 'change', () => { syncBar(); view?.wake?.(); });
    on(document, 'pointerover', overPerson, {passive: true}); on(document, 'pointerdown', overPerson, {passive: true, capture: true});
    let down = null;
    on(dom.canvas, 'pointerdown', e => { down = {x: e.clientX, y: e.clientY, at: performance.now()}; });
    on(dom.canvas, 'pointerup', e => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), quick = performance.now() - down.at < 600;
      down = null;
      if (moved < 6 && quick) pickAt(e.clientX, e.clientY, false);
    });
    on(dom.canvas, 'dblclick', e => pickAt(e.clientX, e.clientY, true));
    if (bus) {
      offs.push(bus.on('outfit:change', d => { if (d?.who === who) dress(d.outfit?.pieces || []); }));
      offs.push(bus.on('item:preview', d => { if (!d?.who || d.who === who) preview(d.id); }));
      offs.push(bus.on('item:preview-end', () => { const p = pv; if (!p) return; clearTimeout(p.endTimer); p.endTimer = setTimeout(() => { if (pv === p && !p.handoff) endPreview(); }, 0); }));
      offs.push(bus.on('item:select', d => highlight(d?.id || null)));
      offs.push(bus.on('quality:change', d => setQuality(d?.quality, {hdplus: d?.hdplus})));
      offs.push(bus.on('light:change', () => view?.render()));
      offs.push(bus.on('host:update', onHostUpdate));
      offs.push(bus.on('photo:open', () => holdPose(true)));
      offs.push(bus.on('photo:close', () => holdPose(false)));
    }
    if (store?.subscribe) offs.push(store.subscribe(s => { const tt = !!s.camera?.turntable && !reduced(); if (tt !== cam.turntable) setTurntable(tt, false); }, ['camera']));
    if (ctx.prefs?.get?.('viewerPerf', false)) dom.perf.hidden = false;
    if (typeof ResizeObserver === 'function') {
      let last = '';
      const ro = new ResizeObserver(() => {
        const k = `${dom.canvas.clientWidth}x${dom.canvas.clientHeight}`;
        if (k === last) return;
        last = k;
        if (view?.renderer && base && !cam.moved && !cam.active) requestAnimationFrame(() => camera(cam.preset, {instant: true}));
      });
      ro.observe(dom.canvas);
      offs.push(() => ro.disconnect());
    }
  }
  function syncBar() {
    if (!dom.view) return;
    for (const b of dom.view.querySelectorAll('[data-wdx-cam]')) b.setAttribute('aria-pressed', String(b.dataset.wdxCam === cam.preset));
    if (dom.camNow && dom.camNow.textContent !== t(CAM_LABEL[cam.preset])) dom.camNow.textContent = CAM_LABEL[cam.preset];
    dom.view.querySelector('[data-wdx-spin]')?.setAttribute('aria-pressed', String(cam.turntable));
    dom.view.querySelector('[data-wdx-arms]')?.setAttribute('aria-pressed', String(armsOut));
    if (dom.camInk) dom.camInk.hidden = !inkKey || !!C?.npc;
    const ib = dom.view.querySelector('[data-wdx-idle]');
    if (ib) {
      const rm = calm();
      ib.setAttribute('aria-pressed', String(idle.on && !rm));
      ib.disabled = rm;
      const label = rm ? 'Idle animation is off while your system asks for less motion.' : 'Idle animation';
      if (ib.getAttribute('title') !== label) { ib.setAttribute('title', label); ib.setAttribute('aria-label', label); }
    }
  }
  function camPop(open) {
    if (!dom.camPop || !dom.camMenu) return;
    dom.camPop.hidden = !open;
    dom.camMenu.setAttribute('aria-expanded', String(!!open));
    lookBar(!open);
    if (open) (dom.camPop.querySelector('[data-wdx-cam][aria-pressed="true"]') || dom.camPop.querySelector('button'))?.focus();
  }
  function note(text, retry = false) {
    if (!dom.msg) return;
    dom.msg.hidden = !text;
    dom.msgText.textContent = text || '';
    dom.retry.hidden = !retry;
  }
  function ghost(on) { if (dom.ghost) dom.ghost.hidden = !on; if (!on) covered3d(false); }
  const DRESS_WAIT = 20000;
  let coverT = 0;
  function covered3d(on) {
    clearTimeout(coverT); coverT = 0;
    dom.view?.classList.toggle('wdx-is-dressing', !!on);
    if (on) coverT = setTimeout(() => ghost(false), DRESS_WAIT);
  }

  async function ensureView() {
    if (view?.renderer) return view;
    if (!el || disposed) return null;
    const P = await parts();
    if (view?.renderer || disposed) return view;
    quality = normQ(host.quality?.() || quality);
    const pref = ctx.prefs?.get?.('still', null);
    let v;
    try {
      v = new P.V.Viewer(dom.canvas, {view: [0.62, 0.1, 1], quality: quality === 'hdp' ? 'hd' : quality, floor: true, maxRatio: phone() ? 2.5 : 2, maxTexture: phone() ? 1024 : 0, backdrop: 'wardrobe', backdropButton: false, backdropAuto: false, onDemand: true,
        msaa: pref === false || quality === 'simple', hair: () => false, onTick: tick, onChange: drawn});
    } catch (e) {
      note(e?.code === 'webgl' ? t('This browser can’t show 3D models (WebGL is off or not supported). If it worked before, close Save Garage completely and start it again. If that doesn’t help, update the driver of your graphics card.')
        : t('The 3D viewer couldn’t start in this browser.'));
      emit('error', {module: NAME, code: 'webgl', detail: String(e?.message || e)});
      return null;
    }
    away.warm(phone() ? 1 : 3);
    view = v;
    view.vvReady = () => !!base && !bare() && !loading.size;
    view.vvDone = () => view.vvReady() && !inflight.size && !hdRunning.size && !fades.size;
    view.vvRest = on => { inRoom = Math.max(0, inRoom + (on ? 1 : -1)); const n = holdPose(on); if (!inRoom && view?.base && hangs()) fallNow(); return n; };
    view.vvShed = () => { live?.shed(); stage?.shed?.(); };
    view.vvSpot = () => { const p = view?.base?.root.position; return p ? [p.x, (stance.floor ?? view.ground?.position.y ?? 0) + 0.002, p.z] : null; };
    view.vvCalm = () => view.vvReady() && !charBusy && !view.held && !fades.size && !culling && !coverBusy && !coverTimer && !falling;
    view.vvWho = () => `${who}|${C?.npc || ''}`;
    view.vvStands = () => view.vvReady() && !charBusy && !view.held && !culling;
    view.vvAway = () => !!dom.ghost && !dom.ghost.hidden;
    view.vvTurns = () => cam.active || !!cam.tween;
    view.vvFalls = () => !!falling;
    if (quality !== 'simple' && view.quality === 'simple') quality = 'simple';
    syncBar();
    built++;
    const {THREE, S, H} = P;
    hairShared = H.sharedUniforms(THREE);
    faceU = P.L.faceUniforms(THREE);
    if (mk.id) makeup(mk.id, {url: mk.url});
    try { if (P.Lv.canLive(v, pref)) live = P.Lv.createLive(THREE, v, P, {phone: phone(), shared: hairShared, stage: () => stage, redraw: () => view === v && v.render()}); }
    catch (e) { live = null; emit('error', {module: NAME, code: 'live', detail: String(e?.message || e)}); }
    v.vvLive = live;
    const lane = new MessageChannel(), turns = [];
    lane.port1.onmessage = () => turns.shift()?.();
    slicer = S.createSlicer({budget: 8, raf: f => { if (rush() || !cam.active) { turns.push(f); lane.port2.postMessage(0); } else requestAnimationFrame(f); }});
    cache ||= new S.ByteLRU(S.CACHE_BYTES[phone() && quality !== 'simple' ? 'phone' : quality === 'hdp' ? 'hd' : quality] || S.CACHE_BYTES.web, {keep: 6000, onEvict: e => freeTemplate(e)});
    queue ||= S.createQueue({fetch: (src, o) => P.V.fetchModel(src, o)});
    const dec = view.loader?.meshoptDecoder;
    if (dec?.decodeGltfBuffer) view.loader.setMeshoptDecoder({supported: true, ready: dec.ready || Promise.resolve(), decodeGltfBuffer: dec.decodeGltfBuffer,
      decodeGltfBufferAsync: async (count, size, source, mode, filter) => { await slicer.yield(); const out = new Uint8Array(count * size); dec.decodeGltfBuffer(out, count, size, source, mode, filter); return out; }});
    const c = view.controls;
    c.enableDamping = true; c.dampingFactor = 0.14; c.rotateSpeed = 0.8; c.zoomSpeed = 0.9;
    c.addEventListener('start', () => { cam.active = true; cam.moved = true; cam.tween = null; view.wake?.(); });
    c.addEventListener('end', () => { cam.active = false; view.wake?.(); });
    c.domElement?.addEventListener('wheel', e => { if (e.deltaY > 0) requestAnimationFrame(() => homeward()); else if (e.deltaY < 0) { const y = pointedAt(e), d = view.camera.position.distanceTo(c.target); requestAnimationFrame(() => toPointer(y, d)); } }, {passive: true, capture: true});
    view.scene.background = null;
    view.vvTurning = on => { M.H.setTurning(on); syncShared(); };
    if (view.software) view.vvTurning(false);
    view.drawHook = live ? (r, sc, c) => (base ? live.draw(sc, c, {posed: idle.active && idle.amp > 0, fading: fades.size > 0, want: phone() ? 13 : 11}) : null) : stillDraw;
    makeContact();
    try { stage?.apply?.(three()); } catch (e) { emit('error', {module: NAME, code: 'stage', detail: String(e?.message || e)}); }
    return view;
  }
  const still = {obj: null, go: false, since: 0};
  function stillWanted() {
    if (!view?.renderer || !base) return false;
    const pref = ctx.prefs?.get?.('still', null);
    if (pref === false) return false;
    return pref === true || !view.software;
  }
  function stillPasses() { return phone() ? 12 : M.Sl.PASSES[view.quality === 'hd' ? 'hd' : 'web']; }
  function stillDraw(r, sc, c) {
    if (!still.go) { still.obj?.reset(); return null; }
    still.go = false;
    if (!still.obj) still.obj = M.Sl.createStill(M.THREE, r, {passes: stillPasses(), ao: !phone()});
    still.obj.max = stillPasses();
    return still.obj.step(sc, c, {key: stage?.key || null, exposure: r.toneMappingExposure, mode: M.Sl.toneMode(M.THREE, r)});
  }
  function stillTick(now, moving) {
    if (!stillWanted() || view.vvHushed) return false;
    if (moving) { still.obj?.reset(); return false; }
    const quiet = now - Math.max(view.changedAt || 0, still.since);
    if (quiet < M.Sl.DELAY_MS) return true;
    if (still.obj?.done) return false;
    still.go = true; view.dirty = true;
    return true;
  }
  function liveTick(now) {
    if (!base || view.vvHushed || (swapping && !cam.active) || (idle.active && idle.amp > 0 && now - idle.quietAt >= M.I.IDLE.resumeMs) || !(view.dirty || live.better())) return false;
    view.dirty = true;
    return true;
  }
  let contact = null;
  function makeContact() {
    const {THREE} = M;
    if (typeof document === 'undefined' || !view?.ground || live) return;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(0,0,0,1)'); grad.addColorStop(0.45, 'rgba(0,0,0,0.55)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    const mk = o => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({map: tex, color: 0x000000, transparent: true, depthWrite: false, opacity: o, toneMapped: false}));
      m.rotation.x = -Math.PI / 2; m.renderOrder = -1; m.userData.sgBase = o; return m; };
    contact = {group: new THREE.Group(), feet: [mk(0.5), mk(0.5)], body: mk(0.22), tex};
    contact.group.name = 'wdx-contact';
    contact.group.add(contact.body, ...contact.feet);
    contact.group.visible = false;
    view.scene.add(contact.group);
  }
  function placeContact() {
    if (!contact || !view?.base) return;
    const {THREE} = M, b = n => view.base.bones.get(n), y = (view.ground?.position.y ?? 0) + 0.0015;
    const at = o => o.getWorldPosition(new THREE.Vector3());
    let ok = false;
    ['L', 'R'].forEach((side, i) => {
      const foot = b(`SKEL_${side}_Foot`), toe = b(`SKEL_${side}_Toe0`), m = contact.feet[i];
      if (!foot || !toe) { m.visible = false; return; }
      const f = at(foot), t = at(toe), d = t.clone().sub(f); d.y = 0;
      const len = Math.max(0.12, d.length() * 1.9);
      m.position.set((f.x + t.x) / 2 + d.x * 0.15, y, (f.z + t.z) / 2 + d.z * 0.15);
      m.rotation.set(-Math.PI / 2, 0, Math.atan2(d.x, d.z) + Math.PI / 2);
      m.scale.set(len, 0.11, 1);
      m.visible = true; ok = true;
    });
    const pel = b('SKEL_Pelvis') || b('SKEL_ROOT');
    if (pel) { const p = at(pel); contact.body.position.set(p.x, y - 0.0005, p.z); contact.body.scale.set(0.62, 0.42, 1); }
    contact.group.visible = ok && !!view.ground?.visible;
  }
  function syncContact() {
    if (!contact || !view?.ground) return;
    const k = Math.min(1.6, (view.ground.material?.opacity ?? 0.32) / 0.32);
    for (const m of [contact.body, ...contact.feet]) m.material.opacity = m.userData.sgBase * k;
    contact.group.visible = contact.group.visible && !!view.ground.visible;
  }
  const normQ = x => (['simple', 'web', 'hd', 'hdp'].includes(x) ? x : 'web');
  function tick(now) {
    if (!view) return false;
    let more = false;
    const tween = !!cam.tween;
    if (cam.tween) {
      const k = Math.min(1, (now - cam.tween.t0) / cam.tween.ms), e = M.C.easeInOut(k), p = cam.tween.path(e);
      view.controls.target.copy(p.target); view.camera.position.copy(p.position);
      if (k >= 1) cam.tween = null; else more = true;
      view.dirty = true;
    }
    if (cam.turntable) { orbit(0.0045, 0); more = true; view.dirty = true; }
    const damped = view.controls.update();
    if (damped) { view.dirty = true; more = true; }
    if (cam.active) more = true;
    for (const f of fades) {
      const k = Math.min(1, (now - f.t0) / f.ms);
      for (const U of f.ins) { U.sgFade.value = k; U.sgFadeSide.value = 0; }
      for (const U of f.outs) { U.sgFade.value = k; U.sgFadeSide.value = 1; }
      view.dirty = true;
      if (k >= 1) { fades.delete(f); f.done(); } else more = true;
    }
    keepAboveFloor();
    syncShared();
    syncContact();
    if (idleTick(now, cam.active || tween || (damped && !cam.turntable))) more = true;
    const moving = more || inflight.size > 0 || loading.size > 0 || coverBusy || idle.active;
    if (live ? liveTick(now) : stillTick(now, moving)) more = true;
    return more;
  }
  function idleWanted() {
    if (!live && view?.quality === 'simple') return false;
    return idle.on && !calm() && !armsOut && !paused && idle.holds === 0 && !lk && !!base && !!view?.base && !store?.get?.().ui?.photo;
  }
  function idleFps() {
    const F = M.I.IDLE.fps;
    if (idle.fixed > 0) return Math.min(60, idle.fixed);
    return view.software ? F.slow : (phone() || view.quality === 'simple') ? F.phone : F.desktop;
  }
  function idleGap() {
    const ms = live?.idleMs || 0, base = 1000 / (ms > 0 && ms < 4.5 && !phone() ? idle.fps * 2 : idle.fps);
    return idle.fixed > 0 ? base : Math.max(base, live ? ms * 2.2 : 0, idle.cost * M.I.IDLE.duty);
  }
  function idleBind() {
    const v = view, I = M.I;
    if (!v?.base) return false;
    if (idle.rig?.base === v.base && idle.ver === stance.ver && !idle.rebind) {
      if (v.changedAt === idle.change) return true;
      idle.change = v.changedAt;
      const roots = [...v.slots.values()].map(x => x.root);
      if (roots.length === idle.roots.length && roots.every((r, i) => r === idle.roots[i])) return true;
    }
    const roots = [...v.slots.values()].map(x => x.root);
    idle.rig ||= I.createIdle(M.THREE);
    if (idle.rig.base === v.base && idle.ver === stance.ver) idle.rig.neutral(); else idle.rig.forget();
    const grafted = [...(v.base.grafted || [])], loose = [];
    for (const sl of v.slots.values()) {
      for (const b of sl.root.userData.sgGrafted || []) grafted.push(b);
      if (sl.bound) continue;
      let name = sl.root.userData.sgSeat?.at || 'SKEL_Head';
      sl.root.traverse(o => { const U = o.geometry?.userData; if (U?.sgSegBone && U.sgBoneNames?.length) name = mainBone(U) || name; });
      const bone = v.base.bones.get(name) || v.base.bones.get('SKEL_Head');
      if (bone) loose.push({root: sl.root, bone});
    }
    idle.rig.bind(v.base, {grafted, loose});
    idle.ver = stance.ver; idle.roots = roots; idle.rebind = false; idle.change = v.changedAt; idle.fps = idleFps();
    return true;
  }
  function mainBone(U) {
    const n = new Uint32Array(U.sgBoneNames.length);
    for (let i = 0; i < U.sgSegBone.length; i++) n[U.sgSegBone[i]]++;
    let best = 0;
    for (let i = 1; i < n.length; i++) if (n[i] > n[best]) best = i;
    return U.sgBoneNames[best];
  }
  function idleTick(now, held) {
    const I = M?.I;
    if (!I || !view) return false;
    const dt = idle.prev ? Math.min(I.IDLE.maxStepMs, Math.max(0, now - idle.prev)) : 0;
    idle.prev = now;
    if (held) idle.quietAt = now;
    if (swapping || view.held) return false;
    if (idle.holds > 0 || !idleWanted()) {
      if (idle.holds > 0 || calm() || armsOut || paused || lk || !view.base) idle.amp = 0;
      else idle.amp = Math.max(0, idle.amp - dt / I.IDLE.outMs);
      if (idle.amp > 0 && idleBind()) { idle.rig.apply(idle.clock, I.ease(idle.amp)); view.dirty = true; idle.active = true; return true; }
      if (idle.rig?.posed) { idle.rig.neutral(); view.render(); }
      idle.active = false;
      return false;
    }
    if (!idle.shown || !idle.seen) { idle.active = false; return false; }
    idle.active = true;
    if (now - idle.quietAt < I.IDLE.resumeMs) return true;
    if (!idleBind()) { idle.active = false; return false; }
    idle.clock += dt / 1000;
    idle.amp = Math.min(1, idle.amp + dt / I.IDLE.inMs);
    if (idle.at && view.frameInfo?.at >= idle.at) { const ms = view.frameInfo.ms || 0; idle.cost = idle.cost ? idle.cost * 0.75 + ms * 0.25 : ms; idle.at = 0; }
    if (now - idle.drawn < idleGap() - 2) return true;
    idle.drawn = now; idle.at = now;
    idle.rig.apply(idle.clock, I.ease(idle.amp));
    view.dirty = true;
    return true;
  }
  function setIdle(on) {
    idle.pick = !!on;
    ctx.prefs?.set?.('idle', idle.pick);
    syncBar();
    view?.wake?.();
  }
  function holdPose(on) {
    idle.holds = Math.max(0, idle.holds + (on ? 1 : -1));
    if (idle.holds > 0) { idle.amp = 0; if (idle.rig?.posed) { idle.rig.neutral(); view?.base?.root.updateMatrixWorld(true); view?.render(); } idle.active = false; }
    else view?.wake?.();
    return idle.holds;
  }
  function syncShared() {
    if (!hairShared || !view?.renderer) return;
    const s = view.renderer.getDrawingBufferSize(new M.THREE.Vector2());
    hairShared.sgRes.value.copy(s);
    const e = view.scene.environment ? (view.scene.environmentIntensity ?? 1) : 0;
    hairShared.sgAmbient.value.setScalar(0.05 + 0.3 * e);
    hairShared.sgSky.value.setRGB(0.1 + 0.42 * e, 0.11 + 0.44 * e, 0.13 + 0.48 * e);
  }
  function keepAboveFloor() {
    const floor = view?.ground?.visible ? view.ground.position.y + 0.04 : null;
    if (floor != null && view.camera.position.y < floor) view.camera.position.y = floor;
  }
  function drawn() {
    const now = performance.now();
    perf.draws.push(now);
    while (perf.draws.length && now - perf.draws[0] > 1000) perf.draws.shift();
    ctx.drawn?.();
    if (dom.perf && !dom.perf.hidden) {
      const s = stats();
      dom.perf.textContent = `${s.fps} fps  ${s.frameMs.toFixed(1)} ms\n${s.drawCalls} calls  ${(s.triangles / 1000).toFixed(0)}k tris\n${(s.gpuBytes / 1048576).toFixed(0)} MB  ${s.tier}  HD ${s.hd.done}/${s.hd.total}`;
    }
  }

  const skulls = new WeakMap();
  const skullOf = root => { if (!skulls.has(root)) skulls.set(root, {ears: M.Ft.findEars(M.THREE, root, M.L.isSkin, {yieldFn: () => slicer.yield()}).catch(() => null)}); return skulls.get(root); };
  function eyeOf(root) {
    let at = null;
    root.traverse(o => { const k = at || !o.isSkinnedMesh ? -1 : o.skeleton.bones.findIndex(b => b?.name === 'FB_L_Eyeball'); if (k >= 0) at = new M.THREE.Vector3().setFromMatrixPosition(o.skeleton.boneInverses[k].clone().invert()).toArray(); });
    return at;
  }
  const heads = new WeakMap();
  const headOf = (root, of) => { let h = heads.get(root); if (!h) heads.set(root, h = {root, eye: eyeOf(root), inside: o => M.L.insideOf(M.THREE, o, M.L.hairline(of))}); return h; };
  const headSent = h => h.sent ||= M.Gr.packHead(M.THREE, h, M.L.isSkin);
  let warmed = false;
  function warmHair(data) {
    if (warmed || !away.on) return;
    warmed = true;
    setTimeout(() => {
      const root = view?.base?.root, e = base && cache?.get(base.key);
      if (!root || !e || charBusy || loading.size) { warmed = false; return; }
      const h = headOf(e.root, who), on = {key: away.keyOf(h.root), data: () => headSent(h)};
      for (let i = phone() ? 1 : 2; i; i--) away.run('hair', {...data, on, own: null, person: true}, ['on']).catch(() => {});
    }, 2500);
  }
  let grooms = null;
  async function dressHair(obj, how, draw) {
    const {THREE, H, L, Gr, Ft, Hs, Br} = M, lines = H.linesOf(obj), work = {...how, draw: {tier: draw.tier, lamps: !!draw.lamps}};
    let got = null;
    if (away.on) try {
      const sent = h => h && {key: away.keyOf(h.root), data: () => headSent(h)};
      const data = {...work, lines: Gr.packLines(THREE, obj, lines)};
      got = await away.run('hair', {...data, on: sent(how.on), own: sent(how.own)}, ['on', 'own']);
      warmHair(data);
      got.count = Gr.unpackCount(THREE, got, lines);
    } catch { got = null; }
    if (!got) {
      const yieldFn = () => slicer.yield();
      got = await Gr.groom({THREE, Ft, H, Hs, Br, Rc: how.turn ? await M.recut() : null}, grooms ||= Gr.createHeads({THREE, Ft, isSkin: L.isSkin}, yieldFn), obj, work, yieldFn);
    }
    if (got.ears) obj.userData.sgEars = got.ears;
    H.drawAll(THREE, lines, got.count, draw);
  }
  function earsUnder() {
    const v = view, flat = [0, 0], root = v.base?.root;
    for (const s of v.slots.values()) if (!s.hidden) s.root?.userData?.sgEars?.forEach((x, k) => { flat[k] = Math.max(flat[k], x); });
    let laid = !!root && (skulls.has(root) || flat.some(Boolean));
    if (!laid) root?.traverse(o => { laid ||= !!o.geometry?.userData?.sgWas; });
    if (laid) skullOf(root).ears.then(e => { if (e && v === view && v.base?.root === root && M.Ft.layEars(M.THREE, e, flat)) v.render(); });
  }
  const inflight = new Map();
  const fileKey = (src, onto = null, turn = '') => `${src.url}|${quality === 'simple' ? 's' : 'f'}${onto ? '|' + onto.key : ''}${turn ? '|' + turn : ''}${src.face ? '|face:' + src.face.key : ''}`;
  const shaves = src => !!M.Hs.SHAVED[/\/hair\/[0-9a-f]{8}_([0-9a-f]{16})/.exec(src.url)?.[1]];
  function template(src, tier, {signal, priority = 0, kind = 'garment', item = null, onto = null, body = null, full = false, wild = false, lent = false, worn = false, turn = '', buzz = null} = {}) {
    const key = fileKey(src, onto, turn);
    const hit = cache.get(key);
    if (hit) return Promise.resolve({...hit, key});
    let job = inflight.get(key);
    if (!job || job.ctl.signal.aborted) {
      const ctl = new AbortController();
      job = {ctl, askers: 0};
      job.here = new Promise(res => { job.came = res; });
      job.shaped = new Promise(res => { job.shape = res; });
      job.promise = (async () => {
        const buf = await (fetched.get(src.url)?.catch(() => null) || null) || await queue.get(src, {tier, priority, signal: ctl.signal});
        job.came();
        await slicer.yield();
        if (!view?.renderer) throw abortErr();
        const v = view, obj = await v.parse(buf, {meshopt: !!src.meshopt});
        const {THREE, S, H, L, V} = M;
        if (buzz && shaves(src)) obj.clear();
        if (buzz) obj.add(...(await v.parse(await queue.get(buzz, {tier, priority, signal: ctl.signal}), {meshopt: !!buzz.meshopt})).children);
        if (src.face) {
          const file = x => queue.get(x, {tier, priority, signal: ctl.signal});
          await (await M.face()).giveFace(THREE, obj, src.face, {open: async x => v.parse(await file(x), {meshopt: !!x.meshopt}), picture: async x => createImageBitmap(new Blob([await file(x)], {type: 'image/png'})),
            bend: M.Ft.bend, free: V.disposeTree, most: v.quality === 'simple' ? 512 : v.maxTexture, yieldFn: () => slicer.yield()});
        }
        if (kind === 'base') { await M.Sp.load(); M.Sp.place(THREE, obj); }
        L.fixNormals(obj, S.greenUp(src.url));
        L.fixTangents(THREE, obj);
        if (kind === 'garment' && /[?&]src=lp&/.test(src.url) && base) (await import('./regrip.js' + new URL(import.meta.url).search)).regrip(THREE, obj, cache.get(base.key)?.root, src.url);
        const face = /characters\/(lucia|jason)\//.exec(src.url)?.[1], drop = M.Br.LID.drop[face] || 0;
        if (kind === 'base') { L.dropCaps(obj); L.closeFace(THREE, obj); L.mendSkin(obj); if (src.sit) L.seat(THREE, obj, src.sit); }
        if (kind === 'garment' && /\/m\/[0-9a-f]+\./.test(src.url)) L.unkey(obj);
        if (kind === 'garment') await M.Zo.ready(obj);
        if (kind === 'base' && drop) M.Br.lowerLids(THREE, obj, L.isSkin, eyeOf(obj), drop);
        H.dropStubs(obj);
        if (lent) { const l = []; obj.traverse(o => { if ((o.isLineSegments || o.isLine) && H.slotOf(o) !== 'hair') l.push(o); }); for (const o of l) o.removeFromParent(); }
        const segs = H.countSegments(obj), cut = /\/hair\/[0-9a-f]{8}_([0-9a-f]{16})/.exec(src.url)?.[1];
        if (segs && M.Hf?.WIDER[cut]) M.Hf.widen(obj, M.Hf.WIDER[cut]);
        if (segs) {
          const e = body && await body.catch(() => null);
          await dressHair(obj, {onto: onto?.to ? onto : null, on: e && headOf(e.root, /\/jason\//.test(e.url) ? 'jason' : 'lucia'), own: item && view.base?.root && !C?.npc && headOf(view.base.root, who), person: !!body, full: full || M.Ft.isBare(src.url), wild, turn, cut, named: /_([0-9a-f]{16})/.exec(src.url)?.[1] || '',
            worn: !!item, left: (!buzz && M.Hs.SHAVED[cut]) || (face === 'jason' && M.Hs.SHAVED.own) || 0, drop},
          {shared: hairShared, msaa: !live && v.quality !== 'simple', lamps: live && {U: live.lamps.U, PARS: M.La.PARS}, tier, person: !!body && !worn, bare: /\/lucia\//.test(src.url), phone: v.software ? 'slow' : phone()});
        }
        if (kind === 'base') { await slicer.yield(); L.straighten(THREE, obj); await slicer.yield(); L.weldSeams(THREE, obj); await slicer.yield(); L.markInset(THREE, obj); job.shape({root: obj, url: src.url}); if (live) await M.Co.markSeams(THREE, obj, L.isSkin, {away, yieldFn: () => slicer.yield()}); }
        if (kind === 'garment') { await slicer.yield(); L.markNear(THREE, obj); }
        const brows = live && kind === 'base' && /characters\/lucia\/base/.test(src.url) ? await browsOf(obj).catch(() => null) : null;
        const tones = kind === 'base' ? tonesOf(obj) : null;
        const roots = [];
        if (segs) {
          obj.updateMatrixWorld(true);
          const p = new THREE.Vector3();
          obj.traverse(o => {
            const from = o.geometry?.userData?.sgRoots;
            if (!from) return;
            const kind = o.userData.sgHair, buzz = kind === 'brows' && from.length > 6000;
            const at = new Float32Array(from.length);
            for (let i = 0; i < from.length; i += 3) p.set(from[i], from[i + 1], from[i + 2]).applyMatrix4(o.matrixWorld).toArray(at, i);
            roots.push({kind: kind === 'lashes' || (kind === 'brows' && !buzz) ? 'brow' : kind, points: at, mean: o.geometry.userData.sgMean, geometry: o.geometry});
            o.geometry.userData.sgRoots = at;
            const over = o.geometry.userData.sgOver;
            for (let i = 0; i < (over?.length || 0); i += 3) p.fromArray(over, i).applyMatrix4(o.matrixWorld).toArray(over, i);
            if (kind === 'lashes') for (let i = 1; i < at.length; i += 3) at[i] += 0.019 + 0.006 * ((i % 7) / 6 - 0.5);
            o.geometry.userData.sgBrow = kind === 'lashes' ? 1 : kind === 'brows' && !buzz ? 2 : 0;
          });
        }
        V.shareTree(obj);
        if (!v.vvHushed) await L.uploadTextures(v.renderer, obj, slicer);
        try { if (v.renderer && v === view && !v.vvHushed) await Promise.race([live ? live.ready(obj, v.camera, v.scene, {base: kind === 'base', item, face: faceU}) : v.renderer.compileAsync(obj, v.camera, v.scene), new Promise(r => setTimeout(r, live ? 4000 : 1500))]); } catch {  }
        const bytes = S.estimateBytes(obj);
        const entry = {root: obj, bytes, tier, segs, roots, url: src.url, tones, brows};
        if (v !== view) { freeTemplate(entry); throw abortErr(); }
        cache.set(key, entry, bytes);
        return entry;
      })().finally(() => { job.came(); job.shape(null); if (inflight.get(key) === job) inflight.delete(key); });
      job.promise.catch(() => {});
      inflight.set(key, job);
    }
    job.askers++;
    return new Promise((res, rej) => {
      let left = false;
      const leave = () => { if (left) return; left = true; if (--job.askers <= 0) job.ctl.abort(); };
      if (signal) {
        if (signal.aborted) { leave(); rej(abortErr()); return; }
        signal.addEventListener('abort', () => { leave(); rej(abortErr()); }, {once: true});
      }
      job.promise.then(e => { left = true; res({...e, key}); }, e => { left = true; rej(e); });
    });
  }
  const bodyLayer = o => Object.entries(M.N.BODY_LAYERS).find(([g]) => o.name.startsWith(g))?.[1] || '';
  const skinPart = o => bodyLayer(o) || (/_379efcef/.test([].concat(o.material)[0].name) ? 'head' : '');
  function tonesOf(obj) {
    const {THREE, L} = M, out = {};
    obj.traverse(o => {
      if (!o.isSkinnedMesh || !L.isSkin([].concat(o.material)[0])) return;
      const part = skinPart(o);
      if (part && !out[part]) out[part] = L.toneOf(THREE, o, part === 'head' ? 0.12 : 1);
    });
    return out;
  }
  const ownBody = tier => { const own = charOf(who)?.base; return own ? M.S.tiersFor(own, tier)[0]?.src || own.web : null; };
  async function skinBody(e, tier, signal) {
    const {L, N} = M, bare = [];
    if (!C?.npc || e.root.userData.sgSkinned) return;
    const want = N.skinOf(C, toneWas, e.tones), dark = l => !!want && !!e.tones?.[l] && want.some((x, i) => x > e.tones[l][i] * 2.2);
    e.root.traverse(o => { const m = [].concat(o.material)[0], l = bodyLayer(o); if (o.isSkinnedMesh && m && l && L.isSkin(m) && (!m.map || dark(l))) bare.push([o, m, l]); });
    if (!bare.length) { e.root.userData.sgSkinned = true; return; }
    const src = ownBody(tier);
    if (!src) return;
    const p = await template(src, tier === 'web' ? 'web' : 'hd', {signal, priority: -9, kind: 'base'});
    if (e.root.userData.sgSkinned) return;
    e.root.userData.sgSkinned = true;
    const {THREE} = M, from = {}, bones = new Map(), tone = want || N.TONES[parseInt(toneWas)];
    p.root.traverse(o => { const l = o.isSkinnedMesh && bodyLayer(o), m = [].concat(o.material)[0]; if (l && m?.map) from[l] ||= o; });
    e.root.traverse(o => { if (o.isBone && !bones.has(o.name)) bones.set(o.name, o); });
    for (const [o, m, layer] of bare) {
      const own = from[layer];
      if (!own || own.skeleton.bones.some(b => !bones.has(b.name))) continue;
      const s = [].concat(own.material)[0], flat = m.color.toArray(), k = s.clone();
      const gain = tone ? N.skinGain(tone, p.tones?.[layer], 0.05) : e.tones?.head || N.isGrey(flat) ? N.skinGain(e.tones?.head, p.tones?.head) : N.skinGain(flat, p.tones?.[layer]);
      for (const x of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'specularIntensityMap', 'specularColorMap']) if (s[x]) k[x] = L.borrowMap(s[x]);
      k.color.setRGB(s.color.r * gain[0], s.color.g * gain[1], s.color.b * gain[2]);
      if (e.tones) e.tones[layer] = p.tones?.[layer]?.map((x, i) => x * gain[i]) || null;
      const made = new THREE.SkinnedMesh(own.geometry, k);
      made.name = own.name; made.userData = {...own.userData};
      made.position.copy(own.position); made.quaternion.copy(own.quaternion); made.scale.copy(own.scale);
      for (const x of ['castShadow', 'receiveShadow', 'frustumCulled', 'renderOrder']) made[x] = own[x];
      o.parent.add(made);
      made.bind(new THREE.Skeleton(own.skeleton.bones.map(b => bones.get(b.name)), own.skeleton.boneInverses), own.bindMatrix);
      o.parent.remove(o);
    }
  }
  function inSkin(root, tones) {
    root.traverse(o => {
      const part = o.isSkinnedMesh && skinPart(o), want = tones?.[part] && M.N.skinOf(C, toneWas, tones, part);
      if (!tones?.[part] || (part === 'head' && !want)) return;
      const k = M.N.skinGain(want, tones[part], 0.05);
      for (const m of [].concat(o.material)) {
        if (!m?.color || !M.L.isSkin(m)) continue;
        const was = m.userData.sgCame ||= m.color.toArray();
        m.color.setRGB(...was.map((x, i) => x * k[i]));
        m.userData.sgBase?.copy(m.color);
      }
    });
  }
  function freeTemplate(e) {
    for (const r of [e?.root, e?.brows]) r?.traverse(o => {
      if (o.geometry) { delete o.geometry.userData.sgCached; o.geometry.userData.sgLine?.dispose?.(); o.geometry.dispose(); }
      for (const m of [].concat(o.material || [])) { for (const x of Object.values(m || {})) if (x?.isTexture) { delete x.userData.sgCached; x.dispose(); } m?.dispose?.(); }
    });
    perf.bytesDirty = true;
  }
  const whole = new WeakMap();
  function noHoles(img) {
    if (!img?.width) return false;
    if (whole.has(img)) return whole.get(img);
    let yes = false;
    try {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d', {willReadFrequently: true});
      g.drawImage(img, 0, 0, 64, 64);
      const px = g.getImageData(0, 0, 64, 64).data;
      let low = 255;
      for (let i = 3; i < px.length; i += 4) if (px[i] < low) low = px[i];
      yes = low > 64;
    } catch { yes = false; }
    whole.set(img, yes);
    return yes;
  }
  let inked = null, inkKey = '', shownInk = null;
  const inkNow = w => { try { const on = M?.Tt ? M.Tt.known(w, host.tattoos?.(w)) : []; return (shownInk?.who === w && !on.includes(shownInk.id) ? [...on, ...M.Tt.known(w, [shownInk.id])] : on).join(); } catch { return ''; } };
  const smallInk = () => phone() || quality === 'simple' || !!view?.software;
  function instance(entry, U, {base: isBase = false, item = null, whole = false} = {}) {
    const {V, L, THREE, H} = M, c = V.copyScene(entry.root);
    V.shareGeometry(c);
    if (isBase) inSkin(c, entry.tones);
    c.traverse(o => {
      if (!o.isMesh) return;
      o.userData.sgOwn = true;
      for (const m of [].concat(o.material)) {
        if (m.color) m.userData.sgBase = m.color.clone();
        if (!isBase && item) m.userData.sgFabric = M.Cl.fabricOf(item, m);
        if (!isBase && m.alphaTest > 0 && !m.transparent && noHoles(m.map?.image)) m.alphaTest = 0;
      }
    });
    L.patchTree(THREE, c, U, {base: isBase, face: faceU, shared: live ? {...hairShared, ...live.lamps.U} : hairShared, raycast: H.hairRaycast(THREE), lod: hairLod || (hairLod = H.hairLod(THREE)),
      paint: live && ((o, m, face) => live.paint(o, m, U, {base: isBase, item, whole, face}))});
    if (isBase && !live) L.tintIris(THREE, c, C?.hue);
    if (isBase) L.keepIris(c, U);
    if (isBase && !C?.npc) M.Tt.ink(THREE, c, bodyLayer, who, inked, {small: smallInk()});
    if (isBase) c.traverse(o => { if (o.isMesh && M.N.OTHER_BODY.test(o.name)) o.userData.sgNoMask = true; });
    c.userData.sgU = U;
    cache.pin(entry.key);
    perf.bytesDirty = true;
    return c;
  }
  const unpin = key => { if (key) cache?.unpin(key); perf.bytesDirty = true; };
  const hold = (e, keys) => { if (e?.key && !keys.over && cache?.pin(e.key)) keys.push(e.key); return e; };
  const letGo = keys => { keys.over = true; for (const k of keys.splice(0)) unpin(k); };
  const shapeFiles = new Map();
  async function filesOf(body, urls = C?.poses || {}) {
    const read = url => {
      if (!shapeFiles.has(url)) {
        const p = fetch(url, {credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'cors', signal: AbortSignal.timeout?.(15000)}).then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))).then(d => d?.bones || null);
        shapeFiles.set(url, p);
        p.catch(() => shapeFiles.delete(url));
      }
      return shapeFiles.get(url).catch(() => null);
    };
    return Object.fromEntries(await Promise.all(M.Bd.filesOf(body, urls).map(async n => [n, await read(urls[n])])));
  }
  function builtAs(body, files) {
    const {rest} = view.base, p = M.Bd.poseOf(body, files, n => rest.get(n)?.map(x => x.toArray()));
    return p && M.Wr.sane(p, rest, body.own ? M.Wr.SANE : M.Wr.WIDE);
  }
  let wrap = null;
  const wrapped = () => { if (view && wrap?.view !== view) wrap = M.Wr.createWrap(M.THREE, view, away); return wrap; };
  const fitted = async root => { if (view?.base?.pose && M) await wrapped().prepare(root, () => slicer.yield()); };
  function overBuild(moving = false) {
    const v = view;
    if (!v?.base || !M || (!v.base.pose && !wrap)) return;
    if (idle.rig?.posed) idle.rig.neutral();
    layWorn(moving);
    idle.rig?.forget(); idle.rebind = true;
    if (idle.active && idle.amp > 0 && idle.holds === 0 && idleBind()) idle.rig.apply(idle.clock, M.I.ease(idle.amp));
    if (!moving && hangs()) fallNow();
  }
  let buildJob = 0, buildRest = 0, stoodAs = '';
  async function reBuild(w, moving = false) {
    const body = bodyNow(w), word = M.Bd.wordOf(body), job = ++buildJob, v = view;
    clearTimeout(buildRest);
    if (!base || !v?.renderer || charBusy) return;
    if (word !== buildWas) {
      const files = await filesOf(body);
      if (job !== buildJob || v !== view || w !== who || !base || charBusy) return;
      buildWas = word;
      if (idle.rig?.posed) idle.rig.neutral();
      v.setPose(word ? builtAs(body, files) : null, false);
      if (moving && wrapped().ms > 45) { idle.rig?.forget(); idle.rebind = true; } else overBuild(moving);
      if (moving) redraw();
    }
    const rest = () => { if (v !== view || !base || charBusy) return; overBuild(); if (stoodAs === buildWas) return; stoodAs = buildWas; pose(true); afterChange(); };
    if (moving) buildRest = setTimeout(rest, 120); else rest();
  }
  function tryBody(body) {
    trying = body && who ? {who, body} : null;
    if (M && who && base && !charBusy) reBuild(who, !!body).catch(() => {});
  }
  async function readyBody() {
    if (!M || !view?.base) return;
    for (const s of [...view.slots.values()]) if (s.bound && view) await wrapped().prepare(s.root, () => slicer.yield());
  }
  async function reInk(w) {
    if (base && view?.renderer && !charBusy && buildNow(w) !== buildWas) await reBuild(w);
    const inks = inkNow(w), tone = toneNow(w);
    if (base && view?.renderer && tone !== toneWas) { toneWas = tone; inSkin(view.base.root, cache.get(base.key)?.tones); redraw(); }
    if (!base || C?.npc || inks === inkKey) return;
    const job = charJob, pics = await M.Tt.load(w, inks.split(','));
    if (job !== charJob || w !== who || !base || !view?.renderer || inks !== inkNow(w)) return;
    inkKey = inks; inked = pics;
    M.Tt.ink(M.THREE, view.base.root, bodyLayer, w, pics, {small: smallInk()});
    syncBar();
    redraw();
  }

  const strandsOf = c => c.hairs || (c.hair ? [{slot: 'base-hair', src: c.hair}] : []);
  const shapeSoon = (src, body) => Promise.race([body, inflight.get(fileKey(src))?.shaped.then(e => e || body) || body]);
  const hairFile = (c, x, body, o) => { const hd = x.src.hd && c.hairs && !phone(); return [hd ? x.src.hd : M.S.tiersFor(x.src, 'web')[0].src, hd ? 'hd' : 'web', {...o, ...(c.npc ? {onto: x.onto, body, full: x.full, wild: x.wild, turn: x.turn} : {})}]; };
  function readyBodyOf(c) {
    const web = M.S.tiersFor(c.base, 'web')[0], best = hdWanted() ? M.S.tiersFor(c.base, quality, {hdplus: hdplus()}).pop() : null, next = best && best.tier !== 'web' ? best : null;
    return next && cache.has(fileKey(next.src)) ? next : {...web, next};
  }
  const fetched = new Map();
  function early(src, tier, signal) {
    if (fetched.has(src.url) || cache.has(fileKey(src)) || !queue) return;
    const p = queue.get(src, {tier, priority: 1, signal});
    fetched.set(src.url, p);
    const gone = () => { if (fetched.get(src.url) === p) fetched.delete(src.url); };
    p.then(() => setTimeout(gone, 20000), gone);
  }
  function ahead(signal, kept) {
    return clothed(asked).filter(p => !slots.has(p.id) && drawable(p.id)).map(p => itemOf(p.id)).filter(it => !it.m3d.hair && !it.m3d.lent && it.part !== 'hair').map((it, i) => {
      const src = M.S.tiersFor(srcOf(it.m3d), 'web')[0].src, best = hdWanted() && !phone() && !rush() ? bestOf(it.m3d) : null;
      if (/[?&]src=lp&/.test(src.url)) return [it.id, null];
      if (best && best.tier !== 'web') early(best.src, 'hd', signal);
      return template(src, 'web', {signal, priority: i, item: clothOf(it)}).then(e => [it.id, {...hold(e, kept), tier: 'web'}], () => [it.id, null]);
    });
  }
  let peekCtl = null, peeked = '', peekTimer = 0;
  async function peek(w, id) {
    const word = `${w}|${id}`;
    if (word === peeked || (w === who) === !id || paused || charBusy || rush() || !view?.renderer || !M?.N || globalThis.navigator?.connection?.saveData) return;
    const look = w === who ? M.N.lookId({id}) : npcNow(w);
    if (w === who && (!look || look === npcWant)) return;
    peeked = word; peekCtl?.abort();
    const {signal} = peekCtl = new AbortController(), v = view, n = look && (await npcIndex())?.[w]?.[look], own = charOf(w), c = n ? M.N.charFor(own, n) : w !== who && own;
    if (!c || signal.aborted || v !== view) return;
    const {src, tier} = readyBodyOf(c), body = template(src, tier, {signal, priority: 4, kind: 'base'}), head = shapeSoon(src, body), hairs = strandsOf(c).map(x => template(...hairFile(c, x, head, {signal, priority: 5})));
    await Promise.allSettled([body, ...hairs]);
    if (peeked === word) peeked = '';
  }
  const overPerson = e => {
    clearTimeout(peekTimer);
    const down = e.type === 'pointerdown', two = e.target.closest?.('[data-wdx-who]')?.dataset.wdxWho;
    if (two && two !== who) { if (down) peek(two).catch(() => {}); else if (e.pointerType === 'mouse') peekTimer = setTimeout(() => peek(two).catch(() => {}), 90); return; }
    const at = e.target.closest?.(`[data-act="cl-use"], [data-act="ns-use"]${down ? '' : ', .ns-card'}`), b = at && (at.matches('[data-act]') ? at : at.querySelector('[data-act="ns-use"], [data-act="cl-use"]')), {who: w, id} = b?.dataset || {};
    if (!id || b.disabled) return;
    if (down) peek(w, id).catch(() => {}); else if (e.pointerType === 'mouse') peekTimer = setTimeout(() => peek(w, id).catch(() => {}), 90);
  };

  const nextTask = () => new Promise(r => setTimeout(r));
  async function setCharacter(w, opts = {}) {
    const cj = ++charJob;
    try { return await makeCharacter(w, opts, cj); } finally { if (charBusy === cj) charBusy = 0; if (cj === charJob) { if (view?.held) { view.held = false; view.render(); } if (swapping) { swapping = false; busy(); view?.render(); } } }
  }
  async function makeCharacter(w, {shape: sh = ''} = {}, cj = charJob) {
    if (w !== 'lucia' && w !== 'jason') return;
    const same = w === who && sh === shape && base && view?.renderer && !view.held && npcNow(w) === npcWant;
    const drawn = base ? who : '';
    who = w; shape = sh;
    if (same) { await reInk(w); emit('viewer:ready', {who}); return; }
    lookOver();
    if (!el || paused) return;
    C = charOf(w);
    if (!C) {
      const m = host.models3d?.();
      if (!m && host.loadModels3d) { waitModels = w; note(t('Loading the 3D model…')); try { host.loadModels3d(); } catch {  } }
      else if (m && !m.manifest && !m.failed && !m.error) { waitModels = w; note(t('Loading the 3D model…')); }
      else if (m?.failed || m?.error) note(t('Couldn’t get the model. Check your internet connection and try again.'), true);
      return;
    }
    waitModels = null;
    charBusy = cj;
    if (!(await ensureView())) return;
    npcWant = npcNow(w);
    const build = bodyNow(w);
    toneWas = toneNow(w); buildWas = M.Bd.wordOf(build);
    if (npcWant) {
      const [nid, hid] = npcWant.split('|'), idx = (await npcIndex())?.[w], n = nid ? idx?.[nid] : null, hair = hid ? idx?.[hid] : null;
      if (w !== who || cj !== charJob) return;
      C = M.N.charFor(C, n) || C;
      if (C.npc) C = {...C, places: M.N.headPlaces(await M.N.loadMore(), w, C.npc)};
      if (w !== who || cj !== charJob) return;
      if (hair?.hair && hair.strands) C = {...C, hair: hair.hair, ...(hair.ramps?.hair ? {ramps: {...C.ramps, hair: hair.ramps.hair}} : {})};
    }
    const v = view; if (!v) return;
    const job = ++dressJob;
    dressCtl?.abort(); cancelHd();
    for (const l of loading.values()) l.ctl.abort();
    loading.clear();
    dressCtl = new AbortController();
    const signal = dressCtl.signal;
    swapping = !!v.base && drawn === w && !gated;
    if (swapping) busy(); else ghost(true);
    note('');
    let done = () => {};
    try { done = (await host.guard?.('wardrobe')) || done; } catch {  }
    const kept = [];
    try {
      const {THREE, S, L} = M;
      const first = readyBodyOf(C), shapes = filesOf(build);
      const strands = strandsOf(C);
      const body = template(first.src, first.tier, {signal, priority: -10, kind: 'base'}).then(e => hold(e, kept));
      const head = shapeSoon(first.src, body);
      head.catch(() => {});
      const skin = C.npc ? ownBody(first.tier) : null;
      if (skin) template(skin, first.tier === 'web' ? 'web' : 'hd', {signal, priority: -9, kind: 'base'}).then(e => hold(e, kept)).catch(() => {});
      const read = async () => { await Promise.all([host.tattoosReady?.(), M.Tt.ready()]); const inks = inkNow(w); return [inks, await M.Tt.load(w, inks.split(','))]; };
      const ready = body.then(async e => {
        if (first.next && !phone() && !rush()) early(first.next.src, 'hd', signal);
        if (strands.length && away.on) headSent(headOf(e.root, /\/jason\//.test(e.url) ? 'jason' : 'lucia'));
        await skinBody(e, first.tier, signal).catch(x => { if (isAbort(x)) throw x; });
        if (buildWas) await wrapped()?.ahead(e.root, [...slots.values()].filter(s => !s.item.m3d.hair).map(s => cache.get(s.key)?.root).filter(Boolean), () => slicer.yield());
      }), marks = read();
      ready.catch(() => {}); marks.catch(() => {});
      const dressed = drawn === w ? [] : ahead(signal, kept);
      const hairs = Promise.all(strands.map(x => template(...hairFile(C, x, head, {signal, priority: -5})).then(e => hold(e, kept)).catch(e => { if (isAbort(e)) throw e; return null; })));
      hairs.catch(() => {});
      const eb = await body;
      await (phone() ? hairs : Promise.all(strands.map(x => { const [src, , {onto, turn}] = hairFile(C, x, head, {}); return inflight.get(fileKey(src, onto, turn))?.here; })));
      const [files] = await Promise.all([shapes, ready]);
      let [inks, pics] = await marks;
      if (inks !== inkNow(w)) [inks, pics] = await read();
      if (cj !== charJob || v !== view) throw abortErr();
      const worn = new Map();
      for (const [id, s] of slots) { const e = cache.get(s.key); if (e) { hold({key: s.key}, kept); worn.set(id, {...e, key: s.key, tier: s.tier}); } }
      if (dressed.length) {
        const all = await Promise.race([Promise.all(dressed), new Promise(r => setTimeout(r, 1500, []))]);
        if (cj !== charJob || v !== view) throw abortErr();
        for (const [id, e] of all) if (e) worn.set(id, e);
      }
      const breath = async () => { await nextTask(); if (cj !== charJob || v !== view || !v.renderer) throw abortErr(); };
      swapping = false;
      v.held = true; stance.rel = null;
      clearAll();
      inkKey = inks; inked = pics;
      const U = L.pieceUniforms(THREE, {scalp: true});
      U.sgBrow.value = who === 'lucia' && !C.npc ? 1 : 0; L.ownColours(THREE, U, who, C, live?.body);
      const obj = instance(eb, U, {base: true});
      v.useBase(obj, {meshLayers: C.layers || {}});
      base = {key: eb.key, tier: first.tier, uniforms: U, src: C.base};
      syncFace();
      putBrows(eb);
      await breath();
      if (sh) await applyShape(sh);
      else if (buildWas) v.setPose(builtAs(build, files), false);
      stoodAs = buildWas;
      stance.key = null; stance.feet = ''; stance.floor = v.ground ? v.ground.position.y : null; stance.y0 = v.base.root.position.y;
      pose(true, true);
      framed = true;
      camera(cam.preset, {instant: true});
      await breath();
      stance.rel = null;
      want = clothed(asked);
      for (const p of want) {
        const e = worn.get(p.id), item = e && itemOf(p.id), m = item?.m3d;
        if (!m || m.lent || m.hair || !drawable(p.id) || ![m.web, m.hd, m.hdp].some(x => x?.url === e.url)) continue;
        if (view.base.pose) await fitted(e.root);
        if (cj !== charJob || v !== view) throw abortErr();
        if (!slots.has(p.id)) dressOne({...p, item}, e, e.tier, true);
      }
      await breath();
      pose(true);
      const ehs = await hairs;
      if (cj !== charJob || v !== view) throw abortErr();
      const own = strands.map((x, i) => ({slot: x.slot, entry: ehs[i], tier: 'web', only: x.only})).filter(x => x.entry);
      if (own.length) putBaseHair(own, {fade: false});
      await breath();
      pose();
      await breath();
      gate(); if (slots.size) hairCover();
      v.cull(false); layering(); coverSoon();
      perf.bytesDirty = true;
      syncBar();
      v.held = false; v.render();
      gated = false; ghost(false); gate(); busy();
      emit('viewer:ready', {who});
      charBusy = 0;
      if (want.length) await dressNow(want, ++dressJob);
      if (cj === charJob) ghost(false);
      requestAnimationFrame(() => requestAnimationFrame(() => done()));
      startHd();
      if (!asNow(w)) onHostUpdate();
    } catch (e) {
      done();
      if (isAbort(e)) return;
      ghost(false);
      note(t(e?.code === 'offline' || e?.code === 'none' ? 'Couldn’t get the model. Check your internet connection and try again.' : 'The 3D viewer couldn’t start in this browser.'), true);
      emit('error', {module: NAME, code: e?.code || 'base', detail: String(e?.message || e)});
    } finally { letGo(kept); }
  }
  function clearAll() {
    endPreview(true);
    for (const s of slots.values()) unpin(s.key);
    for (const h of baseHair) unpin(h.key);
    if (base) unpin(base.key);
    lookCtl?.abort(); lk = null;
    slots.clear(); baseHair = []; base = null; lit = null;
    view?.clear();
    perf.bytesDirty = true;
  }
  async function applyShape(name) {
    const url = name && C?.poses?.[name];
    let pose = null;
    if (url) {
      try {
        const r = await fetch(url, {credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'cors', signal: AbortSignal.timeout?.(15000)});
        if (r.ok) pose = await r.json();
      } catch {  }
    }
    view?.setPose(pose, false);
  }
  async function browsOf(root) {
    const {THREE, H, V, L} = M, o = await M.Br.growBrows(THREE, root, L.isSkin, {yieldFn: () => slicer.yield()});
    if (!o) return null;
    await H.buildAll(THREE, o, {shared: hairShared, msaa: false, lamps: {U: live.lamps.U, PARS: M.La.PARS}, tier: 'hd', phone: phone()});
    o.traverse(x => { if (x.geometry) x.geometry.userData.sgBrow = 2; });
    V.shareTree(o);
    return o;
  }
  function putBrows(e) {
    if (view.slots.has('base-brow')) view.removeSlot('base-brow', false);
    if (e.brows) view.putSlot('base-brow', instance({root: e.brows}, M.L.pieceUniforms(M.THREE)), {defer: true});
  }
  function putBaseHair(list, {fade = true} = {}) {
    const {THREE, L} = M, olds = baseHair, ins = [];
    const next = list.map(({slot, entry, tier, only}) => {
      const U = L.pieceUniforms(THREE), key = fade ? `${slot}#n` : slot;
      if (fade) U.sgFade.value = 0;
      const made = instance(entry, U);
      made.traverse(o => { if (o.userData?.sgHair) Object.assign(o.userData, {sgRamp: M.N.rampFor(C?.ramps, o.userData.sgHair, slot === 'base-cut', o.geometry?.userData?.sgTold), sgPerson: !!C?.npc}); });
      view.putSlot(key, made, {defer: true});
      ins.push(U);
      return {slot, key: entry.key, slotKey: key, tier, uniforms: U, only};
    });
    baseHair = next;
    hairCover();
    if (!fade) { for (const h of olds) { if (!next.some(n => n.slotKey === h.slotKey)) view.removeSlot(h.slotKey, false); unpin(h.key); } view.render(); return Promise.resolve(); }
    return crossFade(ins, olds.map(h => h.uniforms)).then(() => {
      for (const h of olds) { view?.removeSlot(h.slotKey, false); unpin(h.key); }
      for (const h of next) { view?.renameSlot(h.slotKey, h.slot); h.slotKey = h.slot; }
      view?.render();
    });
  }
  function hairCover() {
    if (!view) return;
    const covered = new Set(), coat = o => (o.userData.sgHair === 'brows' && o.geometry?.userData?.sgBrow === 0 ? 'buzz' : o.userData.sgHair);
    for (const [k, s] of slots) {
      if (!s.item?.m3d?.hair || s.hidden || k.endsWith('#hd')) continue;
      if (M.Hf?.OWN.has(s.id)) { view.slots.get(k)?.root.traverse(o => { if (o.userData?.sgHair) { o.visible = false; o.userData.sgHidden = true; } }); continue; }
      const under = isUnder(k);
      view.slots.get(k)?.root.traverse(o => { if (o.userData?.sgHair && !under) covered.add(coat(o)); });
    }
    if (pv?.key && view.slots.get(pv.key) && !M.Hf?.OWN.has(pv.id) && !isUnder(pv.id)) view.slots.get(pv.key).root.traverse(o => { if (o.userData?.sgHair) covered.add(coat(o)); });
    const scalp = baseHair.some(h => h.scalp && !h.fading);
    for (const h of baseHair) view.slots.get(h.slotKey)?.root.traverse(o => {
      if (!o.userData?.sgHair) return;
      const show = !covered.has(coat(o)) && !(scalp && !h.scalp && o.userData.sgHair === 'hair' && !o.userData.sgStray) && (!h.only || h.only.includes(o.userData.sgHair));
      o.visible = show; o.userData.sgHidden = !show;
    });
    view.slots.get('base-brow')?.root.traverse(o => { if (o.userData?.sgHair) o.visible = !(o.userData.sgHidden = covered.has('brows')); });
    attachLoose();
    ownDye();
    dyeNow();
    scalpSoon();
  }
  let dyed = {hair: null, beard: null, top: false}, picked = dyed;
  const ownDye = () => { const c = picked.hair ? null : [...slots.values()].filter(s => !s.hidden).map(s => s.id).concat(pv?.id || []).map(id => ctx.data?.item?.(id, who)?.dye).filter(isDye).pop(); dyed = c ? {...picked, hair: c, top: true} : picked; };
  const CLOSE = 0.012, SHAVEN = 0.0025, close = (o, person = C?.npc) => hairKind(o) === 'hair' && o.geometry?.userData?.sgLong < (person ? SHAVEN : CLOSE);
  const isUnder = k => !C?.npc && !!M.Hs?.UNDER.includes(k === 'preview' ? pv?.id : k);
  const onTop = () => { let long = false, short = false; if (dyed.top) for (const [k, s] of view.slots) if (!k.startsWith('base-')) { short ||= isUnder(k); s.root?.traverse(o => { if (hairKind(o) === 'hair') { long ||= o.geometry?.userData?.sgLong > 0.02; short ||= close(o); } }); } return long && short; };
  const DYE = 0.42;
  const tone = (x, k) => { if (!x) return null; const c = new M.THREE.Color(x), hi = Math.max(c.r, c.g, c.b); return c.multiplyScalar(k * (hi ? 1 - 0.5 * (hi - Math.min(c.r, c.g, c.b)) / hi : 1)); };
  const isDye = x => /^#[0-9a-f]{6}$/i.test(x || '');
  const hairKind = (o, own) => { const k = o.userData?.sgHair; return k === 'beard' ? 'beard' : k === 'hair' || (!own && k === 'brows' && o.geometry?.userData?.sgBrow === 0) ? 'hair' : ''; };
  function dye(o = {}) {
    dyed = picked = {hair: isDye(o.hair) ? o.hair : null, beard: isDye(o.beard) ? o.beard : null, top: !!o.top};
    if (!view?.renderer) return;
    ownDye();
    dyeNow(); scalpKey = ''; scalpNow(); view.render();
  }
  function dyeNow() {
    if (!M || !view) return;
    const top = onTop(), rgb = {hair: tone(dyed.hair, DYE), beard: tone(dyed.beard, DYE)}, lum = m => m[0] * 0.2126 + m[1] * 0.7152 + m[2] * 0.0722;
    const brown = m => { const w = [m[0], m[1] * 0.8, m[2] * 0.66], k = 0.7 * lum(m) / Math.max(1e-6, lum(w)); return {r: w[0] * k, g: w[1] * k, b: w[2] * k}; };
    const styles = new Map(), of = slot => (slot.startsWith('base-') ? 'base-' : slot);
    for (const [slot, s] of view.slots) s.root?.traverse(o => { if (o.material?.uniforms?.sgDye) { const k = of(slot); if (!styles.has(k)) styles.set(k, []); styles.get(k).push([o, slot]); } });
    for (const all of styles.values()) {
      const main = all.map(([o]) => o).filter(o => o.userData?.sgHair === 'hair' && o.geometry?.userData?.sgTold).map(o => o.geometry.userData.sgMean).sort((a, b) => lum(b) - lum(a))[0];
      for (const [o, slot] of all) {
        const u = o.material.uniforms.sgDye, k = hairKind(o, slot === 'base-hair'), m = o.geometry?.userData?.sgMean;
        const none = main && k === 'hair' && m && lum(m) < 0.008 && Math.max(...m) - Math.min(...m) < lum(m) * 0.2 && lum(main) > lum(m) * 3;
        const short = close(o), mine = short && k === 'hair' && top ? null : rgb[k];
        const ramp = mine ? null : o.userData.sgRamp, c = mine || (none && !ramp ? brown(main) : null);
        if (c && m) u.value.set(c.r, c.g, c.b, Math.max(1e-4, lum(m)) / (mine && short ? (who === 'lucia' ? 2.6 : 1.6) : 1));
        else u.value.set(0, 0, 0, 0);
        M.H.setRamp(M.THREE, o, ramp, o.userData.sgPerson);
        o.userData.sgRoot = ramp ? ramp[0].map((x, i) => (x + ramp[1][i]) / 2) : null;
      }
    }
  }
  let scalpKey = '', scalpTimer = 0;
  function scalpSoon() { clearTimeout(scalpTimer); scalpTimer = setTimeout(scalpNow, 30); }
  const shade = (fair, crop) => (1 - 0.55 * fair) * (1 - crop) + 2.5 * crop, cropped = long => 1 - M.THREE.MathUtils.smoothstep(long, 0.012, 0.02);
  const CROP = [1, 0.97, 0.94];
  function scalpNow() {
    if (!view?.renderer || !base) return;
    const worn = [], brows = [], seen = new Set(), top = onTop();
    const add = (root, own) => root?.traverse(o => {
      const g = o.geometry, at = g?.userData?.sgRoots, k = o.userData?.sgHair;
      if (!at || !k || o.userData.sgHidden || o.visible === false || seen.has(at)) return;
      seen.add(at);
      if (g.userData.sgBrow) { if (g.userData.sgBrow === 1) brows.push({points: at}); return; }
      const all = g.userData.sgLod?.strands || at.length / 3;
      if (k === 'beard' && (dyed.hair || base.uniforms.sgEven?.value)) return;
      if (dyed.hair && own && !top) return;
      worn.push({points: at, most: k === 'beard' ? 0.15 : close(o) ? (dyed.hair && !top ? 0.9 : who === 'lucia' ? 0.62 : 0.3) : 1, scale: (all / (at.length / 3)) * (k === 'beard' ? 0.07 * (all < 8000 ? 3 : 1) : 1), strands: k === 'beard' ? 0 : all, fair: o.userData.sgRamp && !dyed.hair ? M.H.lightOf(o.userData.sgRamp).fair : 0, mean: o.userData.sgRoot || g.userData.sgMean, n: k === 'beard' ? 0 : at.length, over: g.userData.sgOver,
        crop: base.uniforms.sgEven?.value && k !== 'beard' ? cropped(g.userData.sgLong) : 0, all: (o.material?.uniforms?.sgRamped?.value.x ? o.material.uniforms.sgRamp.value[0].toArray() : g.userData.sgMean?.map(x => x * 2))?.map(x => x * (o.material?.uniforms?.sgTone?.value ?? 1))});
    });
    for (const [slot, s] of view.slots) if (!isUnder(slot)) add(s.root, slot === 'base-hair');
    const key = `${base.key}|${[...worn, ...brows].map(w => aid(w.points)).join()}`;
    if (key === scalpKey) return;
    scalpKey = key;
    const most = worn.filter(w => w.n).sort((a, b) => b.n - a.n)[0] || worn[0], shaven = !!C?.npc && most?.most < 1, crop = !shaven && most?.crop && M.L.onSkin(M.THREE, view.base.root, most.points) > 0.8 ? most.crop : 0;
    const hairs = worn.filter(w => w.n), allShort = hairs.length > 0 && hairs.every(w => w.most < 1);
    const few = Math.max(1, Math.min(3, 24000 / Math.max(1, worn.reduce((n, w) => n + w.strands, 0))));
    for (const w of worn) w.scale *= shade(w.fair, w.n ? crop : 0) * (w.strands ? few : 1);
    M.L.scalpShade(M.THREE, view.base.root, worn, {crop, fore: base.uniforms.sgEven?.value && !shaven ? base.uniforms.sgFore.value : null, line: base.uniforms.sgEven?.value > 1.5 ? M.L.hairline(who) : null, whole: who === 'lucia', shaved: allShort && !C?.npc ? {line: M.L.hairline(who), by: Math.max(0.5, most.most), edge: -0.002} : null});
    M.L.scalpShade(M.THREE, view.base.root, brows, {attr: 'sgbrow', ...M.L.BROW});
    if (most && base.uniforms.sgScalpCol) {
      const skin = most.most < 1, dye = dyed.hair && !top, k = !skin ? (dye && crop && who === 'lucia' ? [0.35, 0.3, 0.27] : [0.75, 0.6, 0.5]) : dye ? [0.85, 0.85, 0.85] : [0.6, 0.6, 0.6];
      const c = (dye ? tone(dyed.hair, 1).toArray() : most.mean).map((x, i) => x * k[i]), own = !dyed.hair && crop && most.all;
      base.uniforms.sgScalpCol.value.setRGB(...c.map((x, i) => (own ? x + (own[i] * CROP[i] - x) * crop : x)));
      base.uniforms.sgCrop.value = (skin && dye) || shaven ? 1 : crop;
    }
    view.render();
  }

  async function dress(pieces = []) {
    const seen = new Set();
    asked = (Array.isArray(pieces) ? pieces : []).filter(p => p && HEX8.test(p.id || '') && !seen.has(p.id) && seen.add(p.id)).map(p => ({id: p.id, hidden: !!p.hidden || veiled.has(p.id)}));
    want = clothed(asked);
    gate();
    const mine = asked, w = who, more = host.needPieces?.(w, mine.map(p => p.id));
    if (more && await more && asked === mine && who === w) return dress(pieces);
    if (more && asked !== mine) return;
    if (!base || !view?.renderer || charBusy) return;
    lookCtl?.abort(); hideLook();
    const job = ++dressJob;
    return dressNow(want, job);
  }
  const TAKE_OFF_WAIT = 9000, TAKE_OFF_LAST = 45000;
  const loading = new Map();
  const broken = new Set();
  const pieceOf = id => { const g = chars()?.items?.[who]?.[id], it = itemOf(id); return {id, slot: g?.slot || it?.part || '', name: g?.n || '', layer: it?.m3d?.layer || ''}; };
  const drawable = id => !broken.has(id) && !!itemOf(id)?.m3d?.web && !underSkin(id);
  const ownSelf = () => !C?.npc && !npcWant && !npcNow(who);
  function clothed(list, {plus = [], minus = []} = {}) {
    if (!M?.D || !chars()) return list;
    const on = list.filter(p => !p.hidden && !minus.includes(p.id) && drawable(p.id)).map(p => pieceOf(p.id));
    const own = !C?.npc && !npcWant && !npcNow(who);
    const add = M.D.fills(who, [...on, ...plus.map(pieceOf)], own).filter(drawable);
    return [...list.filter(p => !(p.hidden && add.includes(p.id))), ...add.map(id => ({id, hidden: false, plain: true}))];
  }
  const shownIds = (but = null) => [...slots.values()].filter(s => !but?.has(s.id) && !view?.slots.get(s.id)?.hidden && !s.hidden).map(s => s.id).concat(pv?.key === 'preview' ? [pv.id] : []);
  const bare = () => !!base && !lk && !!M?.D && !M.D.covered(who, shownIds().map(pieceOf)).all;
  let gated = false;
  function gate() {
    const on = bare();
    if (on === gated) return;
    gated = on;
    if (dom.canvas) dom.canvas.style.visibility = on ? 'hidden' : '';
    if (base) ghost(on);
  }
  async function reclothe(o) {
    const next = clothed(asked, o), ids = l => l.map(p => p.id).join();
    if (ids(next) === ids(want)) { gate(); return; }
    want = next;
    if (base && view?.renderer && !charBusy) await dressNow(want, ++dressJob);
  }
  async function dressNow(list, job) {
    const v = view;
    const drawnList = [...slots.values()].map(x => ({id: x.id, hidden: !!x.hidden}));
    const plan = dressPlan(drawnList, [...loading.keys()], list, drawable);
    let changed = false;
    for (const [id, hidden] of plan.hide) { const sl = slots.get(id); if (sl) { sl.hidden = hidden; v.setHidden(id, hidden, false); changed = true; } }
    for (const id of plan.stop) { loading.get(id)?.ctl.abort(); loading.delete(id); changed = true; }
    const gone = plan.gone.map(id => [id, slots.get(id)]);
    const adds = plan.add.map(id => ({...list.find(p => p.id === id), item: itemOf(id)}));
    const waits = plan.wait.map(id => loading.get(id).promise);
    if (pv && adds.some(p => p.id === pv.id)) { pv.handoff = true; clearTimeout(pv.endTimer); }
    if (!gone.length && !adds.length && !waits.length) { if (changed) afterChange(); handoffDone(); startHd(); busy(); return; }
    adds.sort((a, b) => partRank(a.item.part) - partRank(b.item.part));
    const prog = progress = {loaded: 0, total: adds.length + waits.length};
    emitProgress();
    busy();
    const takeOff = (which = null) => {
      const off = new Set(stillGone(gone.map(([id]) => id), want));
      const now = which ? gone.filter(([id]) => which(id)) : gone.slice();
      if (which && !now.length) return;
      for (const [k, sl] of now) { if (!off.has(k) || slots.get(k) !== sl) continue; v.removeSlot(k, false); slots.delete(k); unpin(sl.key); if (lit === sl.id) lit = null; }
      for (const x of now) gone.splice(gone.indexOf(x), 1);
      if (now.length) v.base?.root.traverse(o => { if (o.isMesh && o.userData.sgCover && !v.isSlotMesh(o)) o.userData.sgCover = o.userData.sgShow = null; });
      handoffDone();
      afterChange();
    };
    if (!adds.length && !waits.length) { takeOff(); if (job === dressJob) startHd(); busy(); return; }
    const since = Date.now(), partOf = id => itemOf(id)?.part || '';
    const instead = id => adds.some(a => slots.has(a.id) && a.item.part === partOf(id));
    let late = 0;
    const lateOff = () => { const last = Date.now() - since >= TAKE_OFF_LAST; takeOff(last ? null : instead); if (!last && gone.length) late = setTimeout(lateOff, 2000); };
    late = setTimeout(lateOff, TAKE_OFF_WAIT);
    let done = () => {};
    try { done = (await host.guard?.('wardrobe')) || done; } catch {  }
    const fresh = adds.map((p, i) => {
      const ctl = new AbortController();
      const promise = putOn(p, i, ctl.signal).finally(() => { if (loading.get(p.id)?.ctl === ctl) loading.delete(p.id); });
      loading.set(p.id, {ctl, promise});
      return promise;
    });
    for (const pr of [...fresh, ...waits]) pr.catch(() => {}).finally(() => { if (progress === prog) { prog.loaded++; emitProgress(); } busy(); });
    await Promise.all([...fresh, ...waits].map(x => x.catch(() => {})));
    clearTimeout(late);
    if (v !== view) { done(); return; }
    if (job === dressJob) takeOff();
    requestAnimationFrame(() => requestAnimationFrame(() => done()));
    if (job === dressJob) startHd();
    busy();
  }
  function handoffDone() { if (pv?.handoff && [...slots.values()].some(x => x.id === pv.id)) endPreview(true); }
  function busy() {
    const on = (loading.size > 0 || swapping) && !paused;
    if (!on) {
      clearTimeout(busyTimer); busyTimer = 0; if (dom.busy) dom.busy.hidden = true;
      if (prefetchIds && base) { const ids = prefetchIds; prefetchIds = null; queueMicrotask(() => prefetch(ids)); }
      return;
    }
    if (prefetchCtl) { prefetchCtl.abort(); prefetchCtl = null; prefetchIds = prefetchLast; }
    if (busyTimer || (dom.busy && !dom.busy.hidden)) return;
    busyTimer = setTimeout(() => { busyTimer = 0; if (dom.busy) dom.busy.hidden = !((loading.size > 0 || swapping) && !paused); }, BUSY_DELAY);
  }
  let prefetchIds = null, prefetchLast = null;
  function prefetch(ids = []) {
    prefetchCtl?.abort(); prefetchCtl = null; prefetchIds = null; prefetchLast = ids;
    if (paused || !queue || !M || quality === 'simple' || (typeof navigator !== 'undefined' && navigator.connection?.saveData)) return 0;
    const srcs = [];
    for (const id of ids) {
      if (srcs.length >= PREFETCH_MAX) break;
      if (!HEX8.test(id || '') || slots.has(id) || loading.has(id)) continue;
      const it = itemOf(id), src = it?.m3d?.web ? M.S.tiersFor(srcOf(it.m3d), 'web')[0]?.src : null;
      if (src?.url) srcs.push(src);
    }
    if (!srcs.length) return 0;
    if (loading.size || !base) { prefetchIds = ids; return srcs.length; }
    const ctl = prefetchCtl = new AbortController();
    (async () => {
      for (const src of srcs) {
        if (ctl.signal.aborted || loading.size) return;
        try { await queue.get(src, {tier: 'web', priority: 1000, signal: ctl.signal}); } catch {  }
      }
    })();
    return srcs.length;
  }
  function files(ids = []) {
    if (!M || !base) return [];
    return ids.map(id => { const it = itemOf(id), src = it?.m3d?.web ? M.S.tiersFor(srcOf(it.m3d), 'web')[0]?.src : null; return src?.url; }).filter(Boolean);
  }
  async function pause(on) {
    on = !!on;
    if (on === paused) return;
    paused = on;
    if (on) { prefetchCtl?.abort(); teardown(); ghost(false); note(''); pill(false); busy(); return; }
    if (who) { const w = who; who = ''; await setCharacter(w, {shape}); }
  }
  function dressOne(p, e, tier, more = false) {
    const v = view, {THREE, L} = M, U = L.pieceUniforms(THREE), obj = instance(e, U, {item: clothOf(p.item)});
    obj.userData.sgShoe = p.item.part === 'feet'; obj.userData.sgCloth = CLOTH.has(p.item.part);
    v.putSlot(p.id, obj, {tint: dyeOf(p.id, p.item.m3d, obj), layer: p.item.m3d.layer || '', hides: hidesOf(p.item.m3d), defer: true});
    ctx.paint?.(p.id, obj, THREE);
    const hidden = !!want.find(x => x.id === p.id)?.hidden;
    slots.set(p.id, {id: p.id, key: e.key, tier, uniforms: U, hidden, item: p.item, part: p.item.part});
    if (hidden) v.setHidden(p.id, true, false);
    if (lit === p.id) setRim(U, ACCENT);
    if (!more) afterChange();
  }
  async function putOn(p, i, signal) {
    const v = view, {S} = M;
    try {
      const best = hdWanted() && !phone() && !rush() ? bestOf(p.item.m3d) : null;
      if (best && best.tier !== 'web') early(best.src, 'hd', signal);
      const e = await template(S.tiersFor(srcOf(p.item.m3d), 'web')[0].src, 'web', {signal, priority: i, item: clothOf(p.item), ...lentTo(p.item)});
      await fitted(e.root);
        if (signal.aborted || v !== view || !want.some(x => x.id === p.id) || slots.has(p.id)) return;
      dressOne(p, e, 'web');
    } catch (e) {
      if (!isAbort(e)) emit('error', {module: NAME, code: e?.code || 'piece', detail: `${p.id}: ${String(e?.message || e)}`});
      if (!isAbort(e) && v === view) { broken.add(p.id); queueMicrotask(() => reclothe().catch(() => {})); }
    }
  }
  const partRank = p => { const i = PART_ORDER.indexOf(p); return i < 0 ? PART_ORDER.length : i; };
  let culling = false;
  function afterChange() {
    gate();
    hairCover();
    pose();
    perf.bytesDirty = true;
    if (culling || !view) return;
    culling = true;
    queueMicrotask(() => { culling = false; if (view?.base) { overBuild(); ranks(); view.cull(false); layering(); coverSoon(); } view?.render(); });
  }
  const isPlain = id => ownSelf() && id !== M.D.PLAIN[who]?.legs && want.some(p => p.id === id && p.plain);
  function ranks() { for (const [k, s] of view.slots) { const id = idAt(k), c = M.D.covers(pieceOf(id)); s.under = isPlain(id); s.thin = ownSelf() && c.top < 2 && c.legs < 2; } }
  const COVER = Object.freeze({cell: 0.02, near: 0.03, side: 0.012, under: 0.02, facing: 0.5});
  const PATCH = Object.freeze({most: 0.12, edge: 0.12, over: 0.75, far: 0.06, side: 0.022, skin: 0.008, small: 16});
  const coverCache = new Map();
  let coverRun = 0, coverBusy = false, coverTimer = 0;
  let coverMiss = 0;
  function coverSoon() { clearTimeout(coverTimer); coverTimer = setTimeout(() => { if (view?.vvAwaited?.()) { coverSoon(); return; } coverTimer = 0; coverAll().catch(e => { coverBusy = false; if (e instanceof TypeError && coverMiss++ < 5) coverSoon();
    else if (!isAbort(e)) emit('error', {module: NAME, code: 'cover', quiet: true, detail: String(e?.message || e)}); }); }, 30); }
  const attrIds = new WeakMap();
  let attrNext = 0;
  const aid = a => { if (!a) return 0; let x = attrIds.get(a); if (!x) attrIds.set(a, x = ++attrNext); return x; };
  const hk = (x, y, z) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) | 0;
  const seeThrough = m => [].concat(m.material || []).some(x => x && (x.transparent || x.alphaTest > 0 || x.opacity < 1));
  function meshesUnder(root, skip) {
    const out = [];
    const walk = o => { if (o !== root && skip.has(o)) return; if (o.isMesh && o.geometry?.index && o.geometry.getAttribute('position') && !o.userData.sgHair && !o.geometry.isInstancedBufferGeometry) out.push(o); for (const c of o.children) walk(c); };
    walk(root);
    return out;
  }
  const flat = g => g.userData.sgFlat || g.getAttribute('position');
  const packed = o => !(flat(o.geometry)?.array instanceof Float32Array), rests = new WeakMap();
  function spaceOf(o, Rinv) {
    const {THREE} = M, m = new THREE.Matrix4().multiplyMatrices(Rinv, o.matrixWorld), base = view?.base;
    if (!o.isSkinnedMesh || !base || !packed(o)) return m;
    let rest = rests.get(base);
    if (!rest) {
      rests.set(base, rest = new Map());
      base.root.traverse(x => { if (x.isSkinnedMesh && !packed(x)) x.skeleton.bones.forEach((k, i) => { if (k?.name && !rest.has(k.name)) rest.set(k.name, x.skeleton.boneInverses[i]); }); });
    }
    const i = o.skeleton.bones.findIndex((k, n) => rest.has(k?.name) && o.skeleton.boneInverses[n]);
    return i < 0 ? m : m.copy(rest.get(o.skeleton.bones[i].name)).invert().multiply(o.skeleton.boneInverses[i]).multiply(o.bindMatrix);
  }
  function tiptoe(o) {
    const at = o.geometry.getAttribute('skinIndex'), by = o.geometry.getAttribute('skinWeight');
    if (!view?.base?.heel || !o.isSkinnedMesh || !at || !by) return null;
    for (let p = o; p; p = p.parent) if (p.userData.sgShoe) return null;
    const moves = view.heelMoves?.(o.skeleton.bones), {THREE} = M, v = new THREE.Vector3(), P = new THREE.Vector3(), N = new THREE.Vector3(), turn = new THREE.Matrix3();
    if (!moves?.some(Boolean)) return null;
    const each = (i, f) => { let on = 0; for (let j = 0; j < 4; j++) { const w = by.getComponent(i, j), m = w > 0 && moves[at.getComponent(i, j)]; if (m) { on += w; f(m, w); } } return on; };
    const to = (i, p, n) => {
      P.set(0, 0, 0); N.set(0, 0, 0);
      const on = each(i, (m, w) => { P.addScaledVector(v.copy(p).applyMatrix4(m), w); N.addScaledVector(v.copy(n).transformDirection(m), w); });
      if (on) { p.multiplyScalar(1 - on).add(P); n.multiplyScalar(1 - on).add(N).normalize(); }
    };
    to.back = (i, d) => {
      const e = turn.elements.fill(0), on = each(i, ({elements: x}, w) => { for (let k = 0; k < 9; k++) e[k] += w * x[k + (k / 3 | 0)]; });
      if (on) { e[0] += 1 - on; e[4] += 1 - on; e[8] += 1 - on; d.applyMatrix3(turn.invert()); }
    };
    return to;
  }
  async function shellOf(list, Rinv) {
    const {THREE} = M, at = list.map(m => flat(m.geometry)), mats = list.map(m => (flat(m.geometry) ? spaceOf(m, Rinv) : new THREE.Matrix4()));
    if (at.some(a => !a)) throw abortErr();
    const tips = list.map(tiptoe), key = at.map((a, k) => `${aid(a)}:${mats[k].elements.map(x => x.toFixed(5)).join(',')}`).join('|') + (tips.some(Boolean) ? '|' + view.base.heel : ''), made = at[0].sgShell ||= new Map();
    if (made.has(key)) return made.get(key);
    const n = at.reduce((k, a) => k + a.count, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3), id = new Int32Array(n), side = new Uint8Array(n), edge = new Uint8Array(n), ix = [];
    const p = new THREE.Vector3(), q = new THREE.Vector3(), weld = new Map(), edges = new Map(), cells = new Map(), tris = new Map(), C = COVER.cell, D = SEEN.cell;
    for (let k = 0, from = 0; k < list.length; from += at[k].count, k++) {
      const g = list[k].geometry, nor = g.userData.sgFace || g.getAttribute('normal'), nm = new THREE.Matrix3().getNormalMatrix(mats[k]), arm = armSide(list[k]), all = g.userData.sgAll || g.index.array;
      if (arm) side.set(arm, from);
      for (let v = 0, i = from; v < at[k].count; v++, i++) {
        p.fromBufferAttribute(at[k], v).applyMatrix4(mats[k]);
        if (nor) q.fromBufferAttribute(nor, v).applyMatrix3(nm).normalize();
        tips[k]?.(v, p, q);
        p.toArray(P, i * 3); if (nor) q.toArray(N, i * 3);
        const s = `${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)},${Math.round(p.z * 1e4)}`;
        let w = weld.get(s); if (w == null) weld.set(s, w = weld.size); id[i] = w;
        const h = hk(Math.floor(p.x / C), Math.floor(p.y / C), Math.floor(p.z / C));
        let l = cells.get(h); if (!l) cells.set(h, l = []); l.push(i);
      }
      await slicer.yield();
      for (let t = 0; t < all.length; t += 3) {
        const o = [from + all[t], from + all[t + 1], from + all[t + 2]], t3 = ix.length / 3, lo = [0, 0, 0], hi = [0, 0, 0];
        for (let e = 0; e < 3; e++) {
          const a = id[o[e]], b = id[o[(e + 1) % 3]], s = a < b ? a * 4194304 + b : b * 4194304 + a;
          edges.set(s, (edges.get(s) || 0) + 1);
          const x = P[o[0] * 3 + e], y = P[o[1] * 3 + e], z = P[o[2] * 3 + e];
          lo[e] = Math.floor(Math.min(x, y, z) / D); hi[e] = Math.floor(Math.max(x, y, z) / D);
        }
        for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const h = hk(x, y, z); let l = tris.get(h); if (!l) tris.set(h, l = []); l.push(t3); }
        ix.push(...o);
      }
      await slicer.yield();
    }
    const open = new Uint8Array(weld.size);
    for (const [k, c] of edges) if (c === 1) { open[Math.floor(k / 4194304)] = 1; open[k % 4194304] = 1; }
    for (let i = 0; i < n; i++) edge[i] = open[id[i]];
    const S = {key, wide: list.some(packed), P, N, side, edge, id, cells, tris, ix: Uint32Array.from(ix), mark: new Int32Array(ix.length / 3).fill(-1), ray: 0};
    if (made.size > 2) made.clear();
    made.set(key, S);
    return S;
  }
  function denser(S) {
    if (!S.wide || S.more) return S.more || S;
    const {P, N, edge, ix} = S, Q = [], M3 = [], E = [], cells = new Map(), C = COVER.cell, n = P.length / 3;
    for (const [k, l] of S.cells) cells.set(k, l.slice());
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3, far = (i, j) => Math.hypot(P[i] - P[j], P[i + 1] - P[j + 1], P[i + 2] - P[j + 2]);
      const k = Math.min(16, Math.ceil(Math.max(far(a, b), far(b, c), far(c, a)) / 0.012));
      for (let i = 0; k > 1 && i <= k; i++) for (let j = 0; j <= k - i; j++) {
        const u = i / k, v = j / k, w = 1 - u - v;
        if (i === k || j === k || i + j === 0) continue;
        const at = [0, 1, 2].map(e => P[a + e] * u + P[b + e] * v + P[c + e] * w), h = hk(Math.floor(at[0] / C), Math.floor(at[1] / C), Math.floor(at[2] / C));
        let nor = [0, 1, 2].map(e => N[a + e] * u + N[b + e] * v + N[c + e] * w);
        const len = Math.hypot(...nor) || 1;
        nor = nor.map(x => x / len);
        const border = (!i && edge[b / 3] && edge[c / 3]) || (!j && edge[a / 3] && edge[c / 3]) || (i + j === k && edge[a / 3] && edge[b / 3]);
        let l = cells.get(h); if (!l) cells.set(h, l = []);
        l.push(n + E.length); Q.push(...at); M3.push(...nor); E.push(border ? 1 : 0);
      }
    }
    const join = (T, x, y) => { const z = new T(x.length + y.length); z.set(x); z.set(y, x.length); return z; };
    return S.more = {...S, P: join(Float32Array, P, Q), N: join(Float32Array, N, M3), edge: join(Uint8Array, edge, E), cells, mark: new Int32Array(S.mark.length).fill(-1), ray: 0};
  }
  let byEdge = false;
  function covered(S, x, y, z, nx, ny, nz) {
    const C = COVER.cell, cx = Math.floor(x / C), cy = Math.floor(y / C), cz = Math.floor(z / C), w = S.wide ? 1.6 : 1, R = Math.ceil(w), far = (COVER.near * w) ** 2;
    let best = -1, d2 = far;
    byEdge = false;
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) {
      const l = S.cells.get(hk(cx + i, cy + j, cz + k));
      if (l) for (const v of l) {
        const e = (S.P[v * 3] - x) ** 2 + (S.P[v * 3 + 1] - y) ** 2 + (S.P[v * 3 + 2] - z) ** 2;
        if (e < far && S.edge[v]) byEdge = true;
        if (e < d2 && nx * S.N[v * 3] + ny * S.N[v * 3 + 1] + nz * S.N[v * 3 + 2] >= COVER.facing) { d2 = e; best = v; }
      }
    }
    if (best < 0) return 0;
    if (S.edge[best]) return 2;
    const d = (x - S.P[best * 3]) * S.N[best * 3] + (y - S.P[best * 3 + 1]) * S.N[best * 3 + 1] + (z - S.P[best * 3 + 2]) * S.N[best * 3 + 2];
    return d > -COVER.under && d2 - d * d < (COVER.side * w) ** 2 ? 1 : 0;
  }
  function besideShell(S, x, y, z, side) {
    const C = COVER.cell, R = Math.ceil(PATCH.far / C), cx = Math.floor(x / C), cy = Math.floor(y / C), cz = Math.floor(z / C);
    let best = -1, d2 = PATCH.far * PATCH.far;
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) {
      const l = S.cells.get(hk(cx + i, cy + j, cz + k));
      if (l) for (const v of l) { const e = (S.P[v * 3] - x) ** 2 + (S.P[v * 3 + 1] - y) ** 2 + (S.P[v * 3 + 2] - z) ** 2; if (e < d2) { d2 = e; best = v; } }
    }
    if (best < 0 || S.edge[best]) return false;
    const d = (x - S.P[best * 3]) * S.N[best * 3] + (y - S.P[best * 3 + 1]) * S.N[best * 3 + 1] + (z - S.P[best * 3 + 2]) * S.N[best * 3 + 2];
    return d2 - d * d < side * side;
  }
  function closePatches({id, ix}, cov, beside) {
    const n = cov.length, up = new Int32Array(n), weld = new Int32Array(n).fill(-1);
    for (let i = 0; i < n; i++) { if (weld[id[i]] < 0) weld[id[i]] = i; up[i] = weld[id[i]]; }
    const at = up.slice();
    const top = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let n4 = 0; n4 < 4; n4++) {
      const near = new Uint16Array(n), on = new Uint16Array(n), hit = [];
      for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) { const a = at[ix[t + e]], b = at[ix[t + (e + 1) % 3]]; near[a]++; near[b]++; if (cov[b] === 1) on[a]++; if (cov[a] === 1) on[b]++; }
      for (let i = 0; i < n; i++) if (cov[i] === 0 && on[at[i]] * 2 >= near[at[i]] && near[at[i]] && beside(i)) hit.push(i);
      if (!hit.length) break;
      for (const i of hit) cov[i] = 1;
    }
    for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) { const a = ix[t + e], b = ix[t + (e + 1) % 3]; if (cov[a] !== 1 && cov[b] !== 1) up[top(a)] = top(b); }
    const shut = new Set();
    for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) { const a = ix[t + e], b = ix[t + (e + 1) % 3]; if ((cov[a] === 1) !== (cov[b] === 1)) shut.add(top(cov[a] === 1 ? b : a)); }
    const all = new Map();
    for (let i = 0; i < n; i++) if (cov[i] !== 1) { const k = top(i), x = all.get(k) || [0, 0]; x[0]++; if (cov[i] === 2) x[1]++; all.set(k, x); }
    for (let i = 0; i < n; i++) if (cov[i] !== 1) { const x = all.get(top(i)), [size, edge] = x; x[2] ??= shut.has(top(i)) && size < n * PATCH.most && edge <= size * PATCH.edge ? [] : null; if (x[2]) x[2].push(i); else cov[i] = 0; }
    for (const [, , list] of all.values()) if (list) { const on = list.reduce((k, i) => k + (beside(i, list.length <= PATCH.small) ? 1 : 0), 0) >= list.length * PATCH.over; for (const i of list) cov[i] = on ? 3 : 0; }
    for (let i = 0; i < n; i++) if (cov[i] === 3) cov[i] = 1;
  }
  const SEEN = Object.freeze({cell: 0.02, far: 0.3, wide: 62, mid: 34, out: 0.07, closed: 0.03, straps: 0.012, sunk: 0.005, tuck: 0.01, heel: 0.025, rim: 0.003, points: 4, strip: 0.04,
    from: [[0, 1, 0], [0, 0.87, 0.5], [0, 0.87, -0.5], [0.5, 0.87, 0], [-0.5, 0.87, 0], [0, 0.5, 0.87]]});
  const CONE = (() => {
    const out = [[0, 0, 1]], ring = (deg, n, turn) => { const a = deg * Math.PI / 180; for (let i = 0; i < n; i++) { const b = (i + turn) / n * 2 * Math.PI; out.push([Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)]); } };
    ring(SEEN.wide, 8, 0); ring(SEEN.mid, 6, 0.5);
    return out;
  })();
  function hits(S, ox, oy, oz, dx, dy, dz, far = SEEN.far, front = false, past = -1) {
    const C = SEEN.cell, P = S.P, ix = S.ix, ray = ++S.ray, most = far;
    let x = Math.floor(ox / C), y = Math.floor(oy / C), z = Math.floor(oz / C);
    const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const ax = dx ? Math.abs(C / dx) : Infinity, ay = dy ? Math.abs(C / dy) : Infinity, az = dz ? Math.abs(C / dz) : Infinity;
    let tx = dx ? ((x + (sx > 0 ? 1 : 0)) * C - ox) / dx : Infinity, ty = dy ? ((y + (sy > 0 ? 1 : 0)) * C - oy) / dy : Infinity, tz = dz ? ((z + (sz > 0 ? 1 : 0)) * C - oz) / dz : Infinity;
    for (let at = 0; at < far;) {
      const l = S.tris.get(hk(x, y, z));
      if (l) for (const t of l) {
        if (S.mark[t] === ray) continue;
        S.mark[t] = ray;
        const a = ix[t * 3] * 3, b = ix[t * 3 + 1] * 3, c = ix[t * 3 + 2] * 3;
        const ex = P[b] - P[a], ey = P[b + 1] - P[a + 1], ez = P[b + 2] - P[a + 2], fx = P[c] - P[a], fy = P[c + 1] - P[a + 1], fz = P[c + 2] - P[a + 2];
        const px = dy * fz - dz * fy, py = dz * fx - dx * fz, pz = dx * fy - dy * fx, det = ex * px + ey * py + ez * pz;
        if (front ? det < 1e-12 : Math.abs(det) < 1e-12) continue;
        const qx = ox - P[a], qy = oy - P[a + 1], qz = oz - P[a + 2], u = (qx * px + qy * py + qz * pz) / det;
        if (u < 0 || u > 1) continue;
        const rx = qy * ez - qz * ey, ry = qz * ex - qx * ez, rz = qx * ey - qy * ex, w = (dx * rx + dy * ry + dz * rz) / det;
        if (w < 0 || u + w > 1) continue;
        const s = (fx * rx + fy * ry + fz * rz) / det;
        if (s > Math.max(0, past) && s < far) { if (past < 0) return true; far = s; }
      }
      if (tx <= ty && tx <= tz) { at = tx; tx += ax; x += sx; } else if (ty <= tz) { at = ty; ty += ay; y += sy; } else { at = tz; tz += az; z += sz; }
    }
    return far < most && far;
  }
  const INTO = [0, 0, 0, false];
  function outOf(shoes, G, x, y, z, nx, ny, nz) {
    let most = 0;
    for (const S of shoes) for (let k = 0; k < 2; k++) {
      if (k && !(z < S.back && nz < 0)) break;
      const l = k ? Math.hypot(nx, nz) / 0.944 : 1, dx = -nx / l, dy = k ? -0.33 : -ny, dz = -nz / l, d = hits(S, x, y, z, dx, dy, dz, SEEN[S.shoe], true, 0);
      if (!d || hits(G, x, y, z, dx, dy, dz, d + SEEN.sunk, false, 5e-4)) continue;
      if (d > most) { most = d; INTO[0] = dx; INTO[1] = dy; INTO[2] = dz; INTO[3] = S.shoe === 'closed' && d <= (z < S.back ? SEEN.heel : SEEN.tuck); }
      break;
    }
    return most;
  }
  function seenPast(shells, G, x, y, z, nx, ny, nz) {
    if (shells.some(S => !S.shoe && hits(S, x, y, z, -nx, -ny, -nz, SEEN.out, true))) return false;
    const shoe = shells.filter(S => S.shoe), d = outOf(shoe, G, x, y, z, nx, ny, nz);
    if (d && !INTO[3]) return false;
    if (d) { const k = d + SEEN.rim; x += INTO[0] * k; y += INTO[1] * k; z += INTO[2] * k; }
    if (shoe.length && SEEN.from.some(([dx, dy, dz]) => dx * nx + dy * ny + dz * nz > 0.05 && !shells.some(S => hits(S, x, y, z, dx, dy, dz)))) return true;
    const ax = Math.abs(nx) < 0.6 ? 1 : 0, ay = ax ? 0 : 1;
    let ux = ny * 0 - nz * ay, uy = nz * ax - nx * 0, uz = nx * ay - ny * ax; const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    const wx = ny * uz - nz * uy, wy = nz * ux - nx * uz, wz = nx * uy - ny * ux;
    for (const [a, b, c] of CONE) {
      const dx = ux * a + wx * b + nx * c, dy = uy * a + wy * b + ny * c, dz = uz * a + wz * b + nz * c;
      if (!shells.some(S => hits(S, x, y, z, dx, dy, dz))) return true;
    }
    return false;
  }
  async function tuckIn(G, list, Rinv, shoes, drawn, rim, stop) {
    const {THREE} = M, {P, N, id} = G, at = new Map(), d = new THREE.Vector3(), out = [];
    for (let i = 0; i < id.length; i++) if (drawn[i]) { const k = i * 3, f = at.get(id[i]); if (f) { f[3] += N[k]; f[4] += N[k + 1]; f[5] += N[k + 2]; } else at.set(id[i], [P[k], P[k + 1], P[k + 2], N[k], N[k + 1], N[k + 2], 0]); }
    let work = 0, from = 0;
    for (const f of at.values()) {
      const l = Math.hypot(f[3], f[4], f[5]) || 1, far = outOf(shoes, G, f[0], f[1], f[2], f[3] / l, f[4] / l, f[5] / l);
      if (far && INTO[3]) { [f[3], f[4], f[5]] = INTO; f[6] = far + rim; }
      if ((++work & 255) === 0 && await stop()) return null;
    }
    for (const m of list) {
      const n = flat(m.geometry).count, tip = tiptoe(m), back = new THREE.Matrix3().setFromMatrix4(spaceOf(m, Rinv)).invert(), by = new Float32Array(n * 3);
      let some = false;
      for (let i = 0; i < n; i++) { const f = at.get(id[from + i]); if (!f?.[6]) continue; d.set(f[3], f[4], f[5]).multiplyScalar(f[6]); tip?.back(i, d); d.applyMatrix3(back).toArray(by, i * 3); some = true; }
      out.push(some ? by : null); from += n;
    }
    return out;
  }
  function tuck(m, by) {
    const g = m.geometry, had = g.userData.sgTuck, now = g.getAttribute('position'), mine = !!had && had.now === now;
    if (mine ? had.by === by : !by || g.userData.sgFlat) return false;
    if (mine) { g.setAttribute('position', had.was); delete g.userData.sgFlat; }
    g.userData.sgTuck = null;
    if (by) {
      const was = g.getAttribute('position'), a = new Float32Array(by.length);
      for (let i = 0; i < was.count; i++) { a[i * 3] = was.getX(i) + by[i * 3]; a[i * 3 + 1] = was.getY(i) + by[i * 3 + 1]; a[i * 3 + 2] = was.getZ(i) + by[i * 3 + 2]; }
      g.userData.sgFlat = was; g.userData.sgTuck = {by, was, now: new M.THREE.BufferAttribute(a, 3)}; g.setAttribute('position', g.userData.sgTuck.now);
    }
    return true;
  }
  async function openSeen(G, cov, gone, show, near, shells, stop, kept, strip = 0) {
    const {P, N: Q, id: point, ix} = G, shoes = shells.filter(S => S.shoe === 'closed');
    const n = ix.length / 3 | 0, nt = cov.length, first = new Int32Array(nt + 1), weld = new Int32Array(nt).fill(-1), id = new Int32Array(nt);
    for (let i = 0; i < nt; i++) { if (weld[point[i]] < 0) weld[point[i]] = i; id[i] = weld[point[i]]; }
    for (let t = 0; t < n * 3; t++) first[id[ix[t]] + 1]++;
    for (let i = 0; i < nt; i++) first[i + 1] += first[i];
    const list = new Int32Array(n * 3), fill = first.slice();
    for (let t = 0; t < n * 3; t++) list[fill[id[ix[t]]]++] = t / 3 | 0;
    const twins = new Map();
    for (let i = 0; i < nt; i++) if (id[i] !== i) { const l = twins.get(id[i]); if (l) l.push(i); else twins.set(id[i], [i]); }
    const cut = t => gone[ix[t * 3]] && gone[ix[t * 3 + 1]] && gone[ix[t * 3 + 2]];
    const hid = t => { const a = ix[t * 3], b = ix[t * 3 + 1], c = ix[t * 3 + 2]; return !(show[a] && show[b] && show[c]) && ((cov[a] === 1 && cov[b] === 1 && cov[c] === 1) || cut(t)); };
    const done = new Uint8Array(n), queue = [], push = i => { for (let k = first[id[i]]; k < first[id[i] + 1]; k++) { const t = list[k]; if (!done[t] && hid(t)) { done[t] = 1; queue.push(t); } } };
    for (let t = 0; t < n; t++) {
      if (!hid(t)) { push(ix[t * 3]); push(ix[t * 3 + 1]); push(ix[t * 3 + 2]); }
      else if (!done[t] && (near[ix[t * 3]] || near[ix[t * 3 + 1]] || near[ix[t * 3 + 2]])) { done[t] = 1; queue.push(t); }
    }
    const A = [], N = [];
    let work = 0, open = 0;
    while (queue.length) {
      const t = queue.pop();
      if (!hid(t) || (kept[ix[t * 3]] && kept[ix[t * 3 + 1]] && kept[ix[t * 3 + 2]])) continue;
      for (let e = 0; e < 3; e++) { const i = ix[t * 3 + e] * 3; A[e] = [P[i], P[i + 1], P[i + 2]]; N[e] = [Q[i], Q[i + 1], Q[i + 2]]; }
      let see = false; const out = shoes.length && [0, 1, 2].some(e => outOf(shoes, G, ...A[e], ...N[e]) && !INTO[3]);
      for (let q = 0; q < SEEN.points && !see && !out; q++) {
        const w = q ? [0.15, 0.15, 0.15] : [1 / 3, 1 / 3, 1 / 3]; if (q) w[q - 1] = 0.7;
        const p = [0, 1, 2].map(k => A[0][k] * w[0] + A[1][k] * w[1] + A[2][k] * w[2]), m = [0, 1, 2].map(k => N[0][k] * w[0] + N[1][k] * w[1] + N[2][k] * w[2]), l = Math.hypot(...m) || 1;
        see = seenPast(shells, G, p[0], p[1], p[2], m[0] / l, m[1] / l, m[2] / l);
      }
      if (see) { open++; for (let e = 0; e < 3; e++) { const i = id[ix[t * 3 + e]]; if (kept[i]) continue; cov[i] = 0; show[i] = 1; for (const j of twins.get(i) || []) { cov[j] = 0; show[j] = 1; } } for (let e = 0; e < 3; e++) push(ix[t * 3 + e]); }
      if ((++work & 63) === 0 && await stop()) return -1;
    }
    if (!strip) return open;
    const far = new Float32Array(nt).fill(Infinity), out = new Int8Array(nt), next = [];
    const through = i => { if (!out[i]) { const k = i * 3; out[i] = shells.some(S => hits(S, P[k], P[k + 1], P[k + 2], -Q[k], -Q[k + 1], -Q[k + 2], SEEN.out, true)) ? 1 : -1; } return out[i] > 0; };
    for (let t = 0; t < n; t++) if (!hid(t)) for (let e = 0; e < 3; e++) { const i = id[ix[t * 3 + e]]; if (far[i]) { far[i] = 0; next.push(i); } }
    const grown = new Uint8Array(n);
    for (let h = 0; h < next.length; h++) {
      const i = next[h];
      for (let k = first[i]; k < first[i + 1]; k++) {
        const t = list[k], v = [ix[t * 3], ix[t * 3 + 1], ix[t * 3 + 2]];
        if ((!grown[t] && !hid(t)) || cut(t) || v.some(j => kept[j] || through(j))) continue;
        grown[t] = 1;
        for (const j of v) {
          const w = id[j], d = far[i] + Math.hypot(P[j * 3] - P[i * 3], P[j * 3 + 1] - P[i * 3 + 1], P[j * 3 + 2] - P[i * 3 + 2]);
          if (d < far[w] - 1e-6) { far[w] = d; if (d < strip) next.push(w); }
        }
      }
      if ((h & 255) === 255 && await stop()) return -1;
    }
    for (let t = 0; t < n; t++) if (grown[t]) for (let e = 0; e < 3; e++) {
      const i = id[ix[t * 3 + e]];
      if (!cov[i] || list.subarray(first[i], first[i + 1]).some(q => !grown[q] && hid(q))) continue;
      cov[i] = 0;
      for (const j of twins.get(i) || []) cov[j] = 0;
    }
    return open;
  }
  const ARM = Object.freeze({step: 0.025, bins: 40, top: 0.15, sides: 8, full: 7, end: 0.03, bone: /_([LR])_(UpperArm|Forearm|Elbow|Bicep|Tricep|Wrist|Hand)/});
  const armSides = new WeakMap();
  function armsOf(base) {
    if (base.sgArms) return base.sgArms;
    const {THREE} = M, m4 = new THREE.Matrix4(), out = [];
    let own = null;
    base.root.traverse(o => { if (!own && o.isSkinnedMesh && o.skeleton.bones.some(b => b.name === 'SKEL_L_Hand')) own = o.skeleton; });
    for (const s of own ? ['L', 'R'] : []) {
      const at = ['UpperArm', 'Forearm', 'Hand'].map(n => own.bones.findIndex(b => b.name === `SKEL_${s}_${n}`));
      if (at.every(i => i >= 0)) out.push(at.map(i => new THREE.Vector3().setFromMatrixPosition(m4.copy(own.boneInverses[i]).invert()).toArray()));
    }
    return (base.sgArms = out.length === 2 ? out : null);
  }
  function armSide(m) {
    const si = m.geometry.getAttribute('skinIndex'), sw = m.geometry.getAttribute('skinWeight');
    if (!si || !sw || !m.skeleton) return null;
    let out = armSides.get(si);
    if (out) return out;
    const side = m.skeleton.bones.map(b => ({L: 1, R: 2})[ARM.bone.exec(b.name)?.[1]] || 0);
    out = new Uint8Array(si.count);
    for (let i = 0; i < si.count; i++) {
      const w = [0, 0, 0];
      for (let k = 0; k < 4; k++) w[side[si.getComponent(i, k)] || 0] += sw.getComponent(i, k);
      out[i] = w[1] > w[0] + w[2] ? 1 : w[2] > w[0] + w[1] ? 2 : 0;
    }
    armSides.set(si, out);
    return out;
  }
  function downArm(arm, x, y, z) {
    let near = Infinity, t = 0, side = 0, past = 0;
    for (let k = 0; k < 2; k++) {
      const [ax, ay, az] = arm[k], b = arm[k + 1], l = Math.hypot(b[0] - ax, b[1] - ay, b[2] - az), dx = (b[0] - ax) / l, dy = (b[1] - ay) / l, dz = (b[2] - az) / l;
      const s = (x - ax) * dx + (y - ay) * dy + (z - az) * dz, c = k ? Math.max(s, 0) : Math.min(s, l), ox = x - ax - dx * c, oy = y - ay - dy * c, oz = z - az - dz * c, r = Math.hypot(ox, oy, oz);
      if (r < near) {
        const h = Math.hypot(dx, dy) || 1, ux = dy / h, uy = -dx / h, wx = -dz * uy, wy = dz * ux, wz = dx * uy - dy * ux;
        near = r; t = past + c; side = Math.floor((Math.atan2(ox * wx + oy * wy + oz * wz, ox * ux + oy * uy) / (2 * Math.PI) + 1) * ARM.sides) % ARM.sides;
      }
      past += l;
    }
    return [t, side, near];
  }
  function sleeves(shells, arms) {
    const bins = [null, new Uint8Array(ARM.bins), new Uint8Array(ARM.bins)], N = 4;
    for (const {ix, P, side: on} of shells) {
      for (let t = 0; t < ix.length; t += 3) {
        const s = on[ix[t]], a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
        if (!s || on[ix[t + 1]] !== s || on[ix[t + 2]] !== s) continue;
        for (let u = 0; u <= N; u++) for (let v = 0; u + v <= N; v++) {
          const p = u / N, q = v / N, r = 1 - p - q, [d, side] = downArm(arms[s - 1], P[a] * p + P[b] * q + P[c] * r, P[a + 1] * p + P[b + 1] * q + P[c + 1] * r, P[a + 2] * p + P[b + 2] * q + P[c + 2] * r);
          if (d > 0) bins[s][Math.min(ARM.bins - 1, d / ARM.step | 0)] |= 1 << side;
        }
      }
    }
    const full = x => { let n = 0; for (; x; x &= x - 1) n++; return n >= ARM.full; };
    return bins.map(b => {
      if (!b) return [0, 0];
      let i = 0;
      while (i * ARM.step < ARM.top && !full(b[i])) i++;
      const from = i * ARM.step;
      while (i < ARM.bins && full(b[i])) i++;
      return [from, i * ARM.step - ARM.end];
    });
  }
  const CUFF = Object.freeze({near: 0.2, wide: 0.09, at: [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]]});
  function cuffOf({ix, P, side: on}, arm) {
    const end = new Float32Array(ARM.sides), h = arm[2];
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
      if (on[ix[t]] !== 1 || Math.hypot(P[a] - h[0], P[a + 1] - h[1], P[a + 2] - h[2]) > CUFF.near) continue;
      for (const [p, q, r] of CUFF.at) {
        const [d, side, off] = downArm(arm, P[a] * p + P[b] * q + P[c] * r, P[a + 1] * p + P[b + 1] * q + P[c + 1] * r, P[a + 2] * p + P[b + 2] * q + P[c + 2] * r);
        if (off < CUFF.wide) end[side] = Math.max(end[side], d);
      }
    }
    return end;
  }
  function underCuff(v, m, ends, arm) {
    const {THREE} = M, w = v.base.wrist, n = m.geometry.getAttribute('position').count, ix = m.geometry.userData.sgAll || m.geometry.index.array, d = new Float32Array(n).fill(Infinity), side = new Uint8Array(n), p = new THREE.Vector3();
    const si = m.geometry.getAttribute('skinIndex'), sw = m.geometry.getAttribute('skinWeight'), its = m.skeleton.bones.map(b => /^Watch_/.test(b.name)), on = i => { for (let j = 0; j < 4; j++) if (its[si.getComponent(i, j)] && sw.getComponent(i, j) > 0.5) return true; return false; };
    const back = new THREE.Matrix4().multiplyMatrices(w.rest, v.base.bones.get(w.bone).matrixWorld.clone().invert()).multiply(m.matrixWorld);
    for (let i = 0; i < n; i++) if (on(i)) { p.fromBufferAttribute(flat(m.geometry), i); m.applyBoneTransform(i, p); p.applyMatrix4(back); [d[i], side[i]] = downArm(arm, p.x, p.y, p.z); }
    const top = d.reduce((a, b) => Math.min(a, b), Infinity), over = ends.filter(e => e.filter(x => x > top).length >= ARM.full), cov = new Uint8Array(n);
    for (let t = 0; t < ix.length; t += 3) { const l = [ix[t], ix[t + 1], ix[t + 2]], at = (d[l[0]] + d[l[1]] + d[l[2]]) / 3; if (over.some(e => l.every(i => e[side[i]] > at))) for (const i of l) cov[i] = 1; }
    return over.length ? cov : null;
  }
  const masksOf = s => (s.hides || []).filter(h => Array.isArray(h) && /[1-9a-f]/i.test(h[1] || '')).map(h => h[0]);
  async function coverAll() {
    const v = view, run = ++coverRun;
    if (!v?.base || !M) return;
    coverBusy = true;
    const {THREE} = M, roots = new Set([...v.slots.values()].map(x => x.root));
    v.base.root.updateMatrixWorld(true);
    const Rinv = v.base.root.matrixWorld.clone().invert();
    const pieces = [...v.slots.values()].filter(x => !x.hidden && x.layer).map(x => ({slot: x, layer: x.kind?.out ? '' : x.layer, hides: masksOf(x), root: x.root, meshes: meshesUnder(x.root, roots), kind: x.kind || {}}));
    const inner = [...pieces.map(pc => ({list: pc.meshes, layer: pc.layer, self: pc})), ...meshesUnder(v.base.root, roots).map(m => ({list: [m], layer: m.userData.sgLayer, self: null, body: true}))];
    const arms = armsOf(v.base), rounds = new Map();
    let changed = false;
    const put = (m, c, s = null, by = null) => { if (m.userData.sgCover !== c || (m.userData.sgShow || null) !== s) { m.userData.sgCover = c; m.userData.sgShow = s; changed = true; } if (tuck(m, by)) changed = true; };
    const there = m => !!m.geometry.getAttribute('position');
    for (const it of inner) {
      if (!it.list.every(there)) continue;
      const outers = it.layer ? pieces.filter(pc => pc !== it.self && !(it.self && M.V.apart?.(pc.slot, it.self.slot)) && !(it.self?.kind.tie && pc.kind.part === 'top') && (pc.hides.includes(it.layer) || (pc.kind.apron && ['top', 'bottom', 'outer'].includes(it.self?.kind.part))) && !(it.self && M.V.underLeg?.(pc.slot, it.self.slot, it.layer))).map(pc => Object.assign(pc.meshes.filter(m => m.visible !== false && there(m) && !seeThrough(m)), {shoe: !pc.root.userData.sgShoe ? '' : (pc.slot.hides || []).some(h => Array.isArray(h) && M.V.closedToe(h[1])) ? 'closed' : 'straps'})).filter(l => l.length) : [];
      if (!outers.length || it.list.some(m => !m.geometry.getAttribute('normal'))) { for (const m of it.list) put(m, null); continue; }
      const key = `${it.list.map(m => `${aid(flat(m.geometry))}/${(m.userData.sgHide || []).join('')}${tiptoe(m) ? '/' + v.base.heel : ''}`).join()}|${it.body ? 'b' : ''}|${outers.flat().map(m => aid(flat(m.geometry))).sort().join(',')}`;
      let done = coverCache.get(key);
      if (!done) {
        const shells = [], [ankleY, ankleZ] = v.atRest?.('SKEL_L_Foot')?.elements.slice(13, 15) || [-Infinity, -Infinity];
        for (const l of outers) { const S = denser(await shellOf(l, Rinv)); S.shoe = l.shoe; S.back = l.shoe === 'closed' ? ankleZ - 0.015 : -Infinity; shells.push(S); if (run !== coverRun || v !== view) return; }
        const G = await shellOf(it.list, Rinv), {P, N, ix} = G, n = P.length / 3, ins = it.body ? it.list[0].geometry.getAttribute('sginset') : null;
        if (run !== coverRun || v !== view) return;
        const cov = new Uint8Array(n), show = new Uint8Array(n), gone = new Uint8Array(n), near = new Uint8Array(n), kept = new Uint8Array(n), mine = arms && !it.body && G.side, over = shells.map(S => S.key).join();
        const holds = pieces.filter(pc => pc !== it.self && pc.root.userData.sgShoe).flatMap(pc => (pc.slot.hides || []).filter(h => Array.isArray(h) && h[0] === it.layer && M.V.closedToe(h[1])).map(h => M.V.maskBits(h[1])));
        let from = 0;
        for (const m of it.list) {
          const hide = m.userData.sgHide, reg = hide && m.geometry.getAttribute('color_1'), k = m.geometry.getAttribute('position').count;
          if (reg) for (let i = 0; i < k; i++) { const r = Math.round(reg.getX(i) * 255), q = (from + i) * 3; gone[from + i] = hide[r]; if (P[q + 1] < ankleY && P[q + 2] > ankleZ + 0.11 && holds.some(b => b[r])) kept[from + i] = 1; }
          from += k;
        }
        if (mine && !rounds.has(over)) rounds.set(over, sleeves(shells, arms));
        const on = mine && rounds.get(over);
        for (let i = 0; i < n; i++) {
          if (ins && ins.getX(i) < 0.1) continue;
          const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
          if (mine?.[i]) { const [d] = downArm(arms[mine[i] - 1], x, y, z), [a, b] = on[mine[i]]; if (d >= a && d < b) { cov[i] = kept[i] = 1; continue; } }
          for (const S of shells) { const c = covered(S, x, y, z, N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); if (byEdge) near[i] = 1; if (c === 1) { cov[i] = 1; break; } if (c) cov[i] = c; }
          if (cov[i] !== 1) near[i] = 1;
          if ((i & 2047) === 2047) { await slicer.yield(); if (run !== coverRun || v !== view) return; }
        }
        if (ins) for (let i = 0; i < cov.length; i++) if (ins.getX(i) < 0.1) cov[i] = 2;
        closePatches(G, cov, (i, small) => shells.some(S => besideShell(S, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], it.body && !small ? PATCH.skin : PATCH.side)));
        const stop = async () => { await slicer.yield(); return run !== coverRun || v !== view; }, shoes = shells.filter(S => S.shoe === 'closed'), drawn = new Uint8Array(n);
        if (await openSeen(G, cov, gone, show, near, shells, stop, kept, it.body ? 0 : SEEN.strip) < 0) return;
        if (it.body) {
          for (let k = 0; k < 2; k++) {
            const rim = new Set();
            for (let t = 0; t < ix.length; t += 3) { const [a, b, c] = [ix[t], ix[t + 1], ix[t + 2]]; if (!cov[a] || !cov[b] || !cov[c]) rim.add(a).add(b).add(c); }
            for (const i of rim) cov[i] = 0;
          }
        }
        if (shoes.length) for (let t = 0; t < ix.length; t += 3) { const [a, b, c] = [ix[t], ix[t + 1], ix[t + 2]]; if ((show[a] && show[b] && show[c]) || !((cov[a] && cov[b] && cov[c]) || (gone[a] && gone[b] && gone[c]))) drawn[a] = drawn[b] = drawn[c] = 1; }
        const by = shoes.length ? await tuckIn(G, it.list, Rinv, shoes, drawn, it.body ? SEEN.rim : SEEN.rim - 0.001, stop) : [];
        if (!by) return;
        if (coverCache.size > 64) coverCache.delete(coverCache.keys().next().value);
        from = 0;
        done = it.list.map((m, h) => { const k = m.geometry.getAttribute('position').count; from += k; return [cov.subarray(from - k, from), show.subarray(from - k, from), by[h] || null]; });
        coverCache.set(key, done);
      }
      it.list.forEach((m, k) => put(m, ...done[k]));
    }
    const watches = arms && v.base.wrist ? [...v.slots.values()].flatMap(x => meshesUnder(x.root, roots)).filter(m => m.userData.sgWatch) : [], ends = [];
    for (const pc of watches.length ? pieces : []) {
      if (['top', 'outer', 'full'].includes(pc.kind.part) && pc.meshes.length) ends.push(cuffOf(await shellOf(pc.meshes, Rinv), arms[0]));
      if (run !== coverRun || v !== view) return;
    }
    for (const m of watches) put(m, underCuff(v, m, ends, arms[0]));
    if (run !== coverRun || v !== view) return;
    coverBusy = false;
    if (changed) { v.cull(false); v.render(); }
  }
  const INSET = 0.006, INSET_MAX = 0.015;
  const UNDER_IN = 0.045, OTHER_IN = 0.045, otherFile = id => { const u = itemOf(id)?.m3d?.web?.url || ''; return /[?&]src=lp&/.test(u) ? u : ''; };
  const isApron = id => /apron/.test(otherFile(id)), isOver = id => /apron|gilet|vest(?!i)|jacket|coat/.test(otherFile(id)), isTie = id => /neckweartie/.test(otherFile(id)), isSuit = id => itemOf(id)?.part === 'full' && /suit|overall/.test(otherFile(id)) && !/swim|wetsuit/.test(otherFile(id));
  const CLOTH = new Set(['top', 'bottom', 'full', 'outer']);
  const torso = new WeakMap();
  function onTorso(root) {
    if (!torso.has(root)) {
      const b = new M.THREE.Box3(), d = new M.THREE.Vector3();
      root.traverse(o => { if (o.isMesh && o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox); } });
      b.getSize(d); const [, mid, most] = [d.x, d.y, d.z].sort((x, y) => x - y);
      torso.set(root, !b.isEmpty() && mid > 0.22 && most > 0.3);
    }
    return torso.get(root);
  }
  const idAt = k => (k === 'preview' ? pv?.id : k.replace(/#hd$/, '')), itemAt = k => itemOf(idAt(k));
  const ON = Object.freeze({necklace: ['4a2f7f1d', '189c9bf8'], tee: '15793985', wrist: '999cc69e', scarf: '70c2edef', tie: '8b711b47', badge: '3854f4f0'});
  const LIES = [ON.badge, '06181077', '4564f235', 'ec3364d2', '9effca68', '2aa6e3e0'];
  function outside(it, layer) {
    if (it?.part !== 'accessory' || (layer && layer !== BODY_UNDER.top[0])) return '';
    const c = clothOf(it);
    return !c.name || c.sub === 'tshirt' || c.cat === 'under' || /dressing/i.test(c.name) ? '' : c.sub || 'misc';
  }
  function layering() {
    const v = view;
    if (!v?.base) return;
    if (live) earsUnder();
    const list = [], GEAR = 0.02, self = typeof ownSelf === 'function' && ownSelf();
    let gear = 0;
    for (const [k, s] of v.slots) {
      const id = idAt(k), it = itemOf(id), part = it?.part, out = outside(it, s.layer);
      s.kind = {part, apron: isApron(id), tie: isTie(id), out: !!out};
      s.root.userData.sgGear = false; s.root.userData.sgOn = {neck: 'laid', band: 'laid'}[liesOn(it)] || (LIES.includes(s.layer) || out === 'misc' ? 'lies' : '');
      if (s.hidden || !(s.layer || out) || !s.root.userData.sgU) continue;
      list.push({under: self && id !== M.D.PLAIN?.[who]?.legs && want.some(p => p.id === id && p.plain), plain: want.some(p => p.id === id && p.plain), thin: M.D.thin(pieceOf(id)), neck: part === 'neck', feet: part === 'feet', top: part === 'top', dress: ['top', 'bottom', 'outer'].includes(part), gear: part === 'accessory' && s.layer !== ON.tie && (out === 'armour' || onTorso(s.root)), on: M.D.thin(pieceOf(id)) ? [] : BODY_UNDER[part] || [], cut: part === 'bottom' || /[?&]src=lp&/.test(it?.m3d?.web || '') ? OTHER_CUT : 0, over: isOver(id), apron: isApron(id), tie: isTie(id), suit: isSuit(id), deep: 0, layer: out ? '' : s.layer, hides: masksOf(s), root: s.root, U: s.root.userData.sgU, up: 0});
    }
    const covers = (a, layer) => a.hides.includes(layer);
    for (let n = 0; n < list.length; n++) {
      let moved = false;
      for (const a of list) for (const b of list) if (a !== b && (self ? !a.under && !b.under && covers(a, b.layer) : (a.plain && b.thin) || (covers(a, b.layer) && !(b.plain && a.thin))) && b.up < a.up + 1) { b.up = Math.min(a.up + 1, 3); moved = true; }
      if (!moved) break;
    }
    const picked = list.filter(x => self && !x.plain && (x.dress || x.gear || x.thin || x.neck));
    if (picked.length) for (const x of list) { if (x.under) x.up = Math.min(3, Math.max(...picked.map(y => y.up)) + 2); if (x.plain || (x.feet && list.some(y => y.plain))) x.deep = UNDER_IN; }
    const over = list.some(a => a.over);
    if (over || list.some(a => a.tie)) { for (const x of list) if (!x.over && (x.tie || !x.gear)) { x.deep = x.tie ? (over ? OTHER_IN - 0.005 : 0) : OTHER_IN + Math.min(INSET_MAX, x.up * INSET); if (x.tie) x.gear = false; } }
    else if (list.some(a => a.suit)) for (const x of list) if (x.top) x.deep = OTHER_IN + Math.min(INSET_MAX, x.up * INSET);
    if (list.some(x => x.gear && !x.up)) gear = GEAR;
    const bodyGear = list.some(x => x.gear && !x.up && x.layer !== CORSET) ? GEAR : 0;
    for (const x of list) {
      const own = Math.min(INSET_MAX, x.up * INSET), all = Math.max(x.deep, own) + (x.gear ? 0 : x.top ? gear : bodyGear);
      x.U.sgInset.value = all;
      if (x.U.sgBack) x.U.sgBack.value = all - own;
      x.root.userData.sgGear = x.gear && !x.up && !x.deep;
    }
    const deepest = Math.max(0, ...list.map(x => x.deep));
    const [trunk] = BODY_UNDER.top, [legs] = BODY_UNDER.bottom, neck = list.some(x => covers(x, trunk) || x.on.includes(trunk)) ? Math.max(INSET * 2, deepest && deepest + INSET) : 0;
    v.base.root.traverse(o => {
      if (!o.isMesh || !o.material) return;
      const layer = o.userData.sgLayer;
      let up = -1;
      if (layer) for (const x of list) if (covers(x, layer)) up = Math.max(up, x.up);
      let cut = 0;
      for (const x of list) if (x.on.includes(layer)) { up = Math.max(up, x.up); cut = Math.max(cut, x.cut); }
      if (deepest) cut = Math.max(cut, deepest + 0.006);
      for (const m of [].concat(o.material)) {
        const u = m.userData?.sgInset, back = m.userData?.sgBack;
        if (!u || v.isSlotMesh(o)) continue;
        const own = up < 0 ? (layer === trunk || layer === legs ? 0 : neck) : Math.max(cut, Math.min(INSET_MAX, (up + 1) * INSET) + 0.006);
        u.value = own + bodyGear;
        if (back) back.value = bodyGear + (own > deepest ? deepest : 0);
      }
    });
    if (wornKey(wornOver()) !== pressedAs) { flatten(); fallNow(); }
  }
  const plain = new WeakMap();
  function isPlainWhite(img) {
    if (!img?.width) return false;
    if (plain.has(img)) return plain.get(img);
    let white = false;
    try {
      const c = document.createElement('canvas'); c.width = c.height = 8;
      const g = c.getContext('2d', {willReadFrequently: true});
      g.drawImage(img, 0, 0, 8, 8);
      const px = g.getImageData(0, 0, 8, 8).data;
      white = true;
      for (let i = 0; i < px.length && white; i += 4) if (px[i + 3] > 200 && Math.min(px[i], px[i + 1], px[i + 2]) < 170) white = false;
    } catch { white = false; }
    plain.set(img, white);
    return white;
  }
  const dyeOf = (id, m3d, root) => M.Zo.paint(M.THREE, root, id, m3d.rgb) ? null : tintOf(m3d, root);
  function tintOf(m3d, root) {
    if (m3d.tint || !Array.isArray(m3d.rgb) || Math.max(...m3d.rgb) > 90) return m3d.tint ?? null;
    let seen = 0, white = true;
    root?.traverse?.(o => { for (const m of [].concat(o.isMesh ? o.material : [])) if (m && white) { seen++; white = m.map ? isPlainWhite(m.map.image) : !!m.color && Math.min(m.color.r, m.color.g, m.color.b) > 0.9; } });
    return seen && white ? m3d.rgb : null;
  }
  const guidOf = url => (/[/_]([0-9a-f]{8,16})\.[a-z0-9.]*glb(?:$|\?)/.exec(url || '') || [])[1] || '';
  const heelOf = url => { const m = /(?:boots|shoes)[a-z0-9_]*_([hsm])h_[a-z0-9_]*\.glb/.exec(url || ''); return m ? (m[1] === 'm' ? 'mid' : 'high') : ''; };
  function feetWorn() {
    const out = [], H = M?.St?.HEELS || {};
    for (const [k, s] of view?.slots || []) {
      if (s.hidden) continue;
      const it = k === 'preview' ? (pv?.id ? itemOf(pv.id) : null) : slots.get(k.replace(/#hd$/, ''))?.item, made = s.root?.userData.sgHeel;
      if (it?.part !== 'feet' && made !== 'high' && made !== 'mid') continue;
      const id = guidOf(it?.m3d?.web?.url || it?.m3d?.hd?.url || '');
      out.push(`${made || heelOf(it?.m3d?.web?.url) || (H.high?.includes(id) ? 'high' : H.mid?.includes(id) ? 'mid' : 'flat')}:${id}`);
    }
    return out.sort();
  }
  const heeled = (ahead, below) => Object.freeze([Math.atan2(below, ahead) * 180 / Math.PI, Math.hypot(ahead, below) / 127]);
  const HEEL = Object.freeze({mid: heeled(107, 48), high: heeled(107, 89)});
  const heelWorn = feet => ['high', 'mid'].find(h => feet.some(f => f.startsWith(h + ':'))) || '';
  function stanceFor(feet) {
    if (armsOut || !M?.St) return null;
    const mine = M.St.STANCES?.[who] || {};
    return heelWorn(feet) && mine.heels ? 'heels' : mine.idle ? 'idle' : null;
  }
  const FACE = Object.freeze({yaw: 0.36, pitch: -0.035, lean: 0.4, neck: 0.4});
  function faced(st) {
    const v = view, {THREE} = M, names = ['SKEL_Neck1', 'SKEL_Head'], [neck, head] = names.map(n => v.base.bones.get(n));
    let own = null;
    v.base.root.traverse(o => { if (!own && o.isSkinnedMesh && o.skeleton?.bones.some(b => b.name === 'SKEL_Head')) own = o.skeleton; });
    if (!neck?.parent || !head?.parent || !own) return st;
    const turnOf = m => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(m)), at = o => { o.updateWorldMatrix(true, false); return turnOf(o.matrixWorld); };
    const root = at(v.base.root), was = [neck, head].map(b => ({local: b.quaternion.clone(), world: at(b)}));
    const now = turnOf(new THREE.Matrix4().multiplyMatrices(head.matrixWorld, own.boneInverses[own.bones.findIndex(b => b.name === 'SKEL_Head')])).premultiply(root.clone().invert());
    const e = new THREE.Euler().setFromQuaternion(now, 'YXZ');
    e.set(-FACE.pitch, FACE.yaw, e.z * FACE.lean);
    const turn = new THREE.Quaternion().setFromEuler(e).multiply(now.invert()).premultiply(root).multiply(root.clone().invert()), bones = {...st.bones};
    [new THREE.Quaternion().slerp(turn, FACE.neck), turn].forEach((q, k) => {
      const b = [neck, head][k], old = st.bones[names[k]] || {};
      b.quaternion.copy(at(b.parent).invert().multiply(q).multiply(was[k].world)).normalize();
      bones[names[k]] = {...old, r: new THREE.Quaternion(...(old.r || [0, 0, 0, 1])).multiply(was[k].local.invert()).multiply(b.quaternion).normalize().toArray()};
    });
    return {...st, bones};
  }
  function aside(st) {
    const v = view, {THREE} = M, room = v.base.pose ? wrapped().room() : [];
    if (!room.length) return st;
    const bones = {...st.bones}, root = v.base.root.matrixWorld.clone().invert(), front = new THREE.Vector3(0, 0, 1);
    for (const [upper, fore, out, back] of room) for (const [n, a] of [[upper, out], [fore, -back]]) {
      const W = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(new THREE.Matrix4().multiplyMatrices(root, v.base.bones.get(n).matrixWorld))), old = bones[n] || {};
      bones[n] = {...old, r: new THREE.Quaternion(...(old.r || [0, 0, 0, 1])).multiply(W.clone().invert()).multiply(new THREE.Quaternion().setFromAxisAngle(front, a)).multiply(W).normalize().toArray()};
    }
    return {...st, bones};
  }
  function pose(force = false, bones = false) {
    const v = view;
    if (!v?.base || !M) return;
    const feet = feetWorn(), key = stanceFor(feet), sig = feet.join(',');
    if (force || key !== stance.key || sig !== stance.feet) {
      const {THREE} = M, r = v.base.root, head = v.base.bones.get('SKEL_Head');
      stance.key = key; stance.feet = sig;
      v.setHeel?.(0);
      v.setStance(null, false);
      r.position.y = stance.y0 ?? r.position.y;
      r.updateMatrixWorld(true);
      const bind = head ? head.matrixWorld.clone() : null, R0 = r.matrixWorld.clone().invert();
      stance.rel = new Map(); stance.root0 = r.matrixWorld.clone();
      for (const [n, b] of v.base.bones) stance.rel.set(n, R0.clone().multiply(b.matrixWorld));
      const flatWas = stance.heel || '', heel = heelWorn(feet);
      v.setHeel?.(...(HEEL[heel] || [0]));
      if ((stance.heel = heel) !== flatWas) coverSoon();
      v.setStance(key ? M.St.STANCES[who][key] : null, false);
      if (key) { v.setStance(faced(M.St.STANCES[who][key]), false); v.setStance(aside(v.base.stance), false); v.setStance(M.Mu.muscled(THREE, v.base, stance.rel, v.base.stance), false); }
      if (v.base.pose && !bones) layWorn();
      standOnFloor();
      r.updateMatrixWorld(true);
      stance.follow = bind ? head.matrixWorld.clone().multiply(bind.invert()) : new THREE.Matrix4();
      stance.ver = (stance.ver || 0) + 1;
      idle.rig?.forget();
      placeContact();
      if (lk || framed) v.render();
    }
    if (bones) return;
    attachLoose();
    idle.rebind = true;
    if (idle.active && idle.amp > 0 && idle.holds === 0 && idleBind()) idle.rig.apply(idle.clock, M.I.ease(idle.amp));
  }
  function attachLoose() {
    const v = view;
    if (!v?.base || !stance.rel || !M) return;
    for (const s of v.slots.values()) {
      if (s.bound) continue;
      const r = s.root, home = r.userData.sgHome || (r.userData.sgHome = r.matrix.clone());
      let strands = false;
      r.traverse(o => { if (o.userData?.sgHair && o.geometry?.getAttribute?.('iA')) strands = true; });
      r.matrix.copy(home);
      const by = strands ? null : carried(r, home) || stance.follow;
      if (by) r.matrix.premultiply(by);
      r.matrix.decompose(r.position, r.quaternion, r.scale);
      r.updateMatrixWorld(true);
      if (strands) r.traverse(o => { if (o.userData?.sgHair && o.geometry?.getAttribute?.('iA')) { try { poseStrands(o); } catch (e) { emit('error', {module: NAME, code: 'hair-pose', quiet: true, detail: String(e?.message || e)}); } } });
    }
    if (live || hangs()) fallNow();
  }
  function fallNow() {
    const v = view;
    fall().then(() => { fallAgain = 0; }, e => {
      standing = null;
      emit('error', {module: NAME, code: 'hair-fall', quiet: true, detail: String(e?.message || e)});
      if (fallAgain++ < 3) setTimeout(() => { if (view === v) attachLoose(); }, 400);
    });
  }
  const raised = new Map();
  const liesOn = it => {
    const layer = it?.m3d?.layer, neck = it?.part === 'neck';
    if (!neck && !['bracelet', 'accessory'].includes(it?.part)) return '';
    if (ON.necklace.includes(layer)) return 'neck';
    if (layer === ON.wrist) return 'wrist';
    return layer === ON.scarf || (layer === ON.tie && !neck) || (layer === ON.badge && /chain/i.test(clothOf(it).name)) ? 'band' : '';
  };
  const shapesOf = root => { const list = []; root.traverse(o => { if (o.isMesh && o.geometry?.getAttribute('position') && (!o.isSkinnedMesh || o.geometry.getAttribute('skinIndex'))) list.push(o); }); return list; };
  function topsUnder(layer) {
    const out = [];
    for (const [k, s] of view.slots) {
      const it = itemAt(k), hides = masksOf(s);
      if (!s.bound || s.hidden || !['top', 'full'].includes(it?.part) || isOver(it.id) || hides.includes(layer) || (ON.necklace.includes(layer) && hides.includes(ON.tee))) continue;
      const list = shapesOf(s.root).filter(o => o.isSkinnedMesh);
      if (list.length) out.push(list);
    }
    return out;
  }
  function chainsWorn() {
    const out = [];
    for (const [k, s] of view?.slots || []) {
      const it = itemAt(k), on = s.hidden ? '' : liesOn(it), list = on ? shapesOf(s.root) : [];
      if (list.length) out.push({list, whole: on === 'wrist', band: on === 'band', tops: on === 'wrist' ? [] : topsUnder(it.m3d.layer)});
    }
    return out;
  }
  function lift(g, r) {
    if (!g.userData.sgFlat) { g.userData.sgFlat = r.was; r.flat = true; }
    raised.set(g, r); g.setAttribute('position', r.now);
  }
  function lower(g) {
    const r = raised.get(g);
    raised.delete(g);
    if (!r?.now || g.getAttribute('position') !== r.now) return false;
    g.setAttribute('position', r.was);
    if (r.flat) { delete g.userData.sgFlat; r.flat = false; }
    return true;
  }
  function layWorn(moving = false) {
    const as = pressedAs, fit = flatten(), had = [...raised].filter(([g]) => lower(g));
    wrapped().lay(view.base.pose, buildWas || shape, moving);
    for (const [g, r] of had) if (g.getAttribute('position') === r.was && r.was.version === r.ver) lift(g, r);
    if (as && fit.every(([g, r]) => g.getAttribute('position') === r.was && r.was.version === r.ver)) { for (const [g, r] of fit) pressTo(g, r); pressedAs = as; }
  }
  const pressed = new Map();
  let pressedAs = '', inRoom = 0;
  function wornOver() {
    const worn = [];
    if (view?.base && !inRoom) for (const {root, hidden} of view.slots.values()) {
      const kind = hidden ? '' : M.Ly.wornAs(root), laid = kind === 'laid', list = kind ? shapesOf(root).filter(o => o.visible) : [];
      if (list.length) worn.push({root, list, kind: laid ? 'thing' : kind, laid, deep: root.userData.sgU?.sgInset.value || 0});
    }
    return M?.Ly.fits(worn) ? worn : [];
  }
  const wornKey = worn => (worn.length ? [stance.ver, buildWas, view.base.root.uuid, ...worn.map(w => [w.root.uuid, w.kind, w.laid, w.deep.toFixed(4)].join())].join('|') : '');
  const hangs = () => !!chainsWorn().length || wornKey(wornOver()) !== pressedAs;
  function pressTo(g, r) {
    const U = g.userData;
    if (!U.sgFlat) { U.sgFlat = r.was; r.flat = true; }
    if (!U.sgFace && r.normal) { U.sgFace = r.face; r.faced = true; }
    U.sgWas = {position: r.was, normal: r.face};
    pressed.set(g, r); g.setAttribute('position', r.position); if (r.normal) g.setAttribute('normal', r.normal);
    if (r.near) {
      const own = r.nearWas = g.getAttribute('sgnear') || null, a = r.near.map((x, i) => (own ? Math.max(x, own.array[i]) : x));
      g.setAttribute('sgnear', r.nearNow = new M.THREE.BufferAttribute(a, 1, true));
    }
  }
  function unpress(g) {
    const r = pressed.get(g), U = g.userData;
    if (!r) return;
    pressed.delete(g); delete U.sgWas;
    if (r.flat) { delete U.sgFlat; r.flat = false; }
    if (r.faced) { delete U.sgFace; r.faced = false; }
    if (g.getAttribute('position') === r.position) g.setAttribute('position', r.was);
    if (r.normal && g.getAttribute('normal') === r.normal) g.setAttribute('normal', r.face);
    if (r.near && g.getAttribute('sgnear') === r.nearNow) { if (r.nearWas) g.setAttribute('sgnear', r.nearWas); else g.deleteAttribute('sgnear'); }
  }
  function flatten() { const had = [...pressed]; for (const [g] of had) unpress(g); pressedAs = ''; return had; }
  const undoneWith = g => { if (!g.userData.sgRaise) { g.userData.sgRaise = true; g.addEventListener('dispose', () => { unpress(g); lower(g); }); } };
  async function pressIn(worn, key, gone) {
    const skin = [], all = worn.flatMap(w => w.list), of = o => o.geometry.getAttribute('position');
    view.base.root.updateMatrixWorld(true);
    for (const o of all) o.updateWorldMatrix(true, false);
    view.base.root.traverse(o => { if (o.isSkinnedMesh && o.visible && o.userData.sgLayer && o.geometry?.getAttribute('skinIndex') && !view.isSlotMesh(o)) skin.push(o); });
    const was = all.map(of), ver = was.map(a => a.version), off = async () => { await slicer.yield(); return gone() || all.some((o, k) => of(o) !== was[k] || was[k].version !== ver[k]); };
    const made = skin.length ? await M.Pr.press(M.THREE, skin, worn, {...M.Ly, stood: M.Ft.stood, off}) : new Map();
    if (!made) return;
    for (const [{geometry: g}, now] of made) { undoneWith(g); pressTo(g, {...now, was: g.getAttribute('position'), face: g.getAttribute('normal'), ver: g.getAttribute('position').version}); }
    pressedAs = key;
    view.render();
  }
  async function onSkin({list, whole, band, tops, at}, gone) {
    const skins = [], own = g => { const a = g.getAttribute('position'), r = raised.get(g); return r?.now && r.now === a ? r.was : a; };
    view.base.root.updateMatrixWorld(true);
    for (const o of list) o.updateWorldMatrix(true, false);
    view.base.root.traverse(o => { if (o.isSkinnedMesh && o.geometry?.getAttribute('skinIndex') && M.L.isSkin([].concat(o.material)[0])) skins.push(o); });
    const from = list.map(o => own(o.geometry)), ver = from.map(a => a.version), off = async () => { await slicer.yield(); return gone() || list.some((o, k) => own(o.geometry) !== from[k] || from[k].version !== ver[k]); };
    const way = await M.Ft.raise(M.THREE, list, skins, {off, points: o => own(o.geometry), whole, band, tops});
    if (!way) return;
    list.forEach((o, k) => {
      const g = o.geometry, was = from[k], by = way[k], r = {at, was, ver: ver[k], now: null, flat: false};
      lower(g);
      raised.set(g, r);
      undoneWith(g);
      if (!by) return;
      const a = new Float32Array(by.length);
      for (let i = 0; i < was.count; i++) { a[i * 3] = was.getX(i) + by[i * 3]; a[i * 3 + 1] = was.getY(i) + by[i * 3 + 1]; a[i * 3 + 2] = was.getZ(i) + by[i * 3 + 2]; }
      r.now = new M.THREE.BufferAttribute(a, 3);
      lift(g, r);
    });
    view.render();
  }
  let falling = 0, fallJob = 0, fallAgain = 0, standing = null;
  async function fall() {
    const v = view, ver = stance.ver, {THREE, Ft} = M, todo = [], over = [], yieldFn = () => slicer.yield();
    for (const [k, s] of v.slots) if (s.bound && !s.hidden && CLOTH.has(itemAt(k)?.part)) over.push([k, s]);
    const key = `${ver}|${over.map(([k]) => k).sort().join()}|${over.some(([k]) => k === 'preview') ? pv?.id : ''}`;
    if (live) for (const s of v.slots.values()) s.root?.traverse(o => {
      const U = o.geometry?.userData, L = U?.sgLod;
      if (o.userData?.sgHair === 'hair' && !o.userData.sgHidden && L && U.sgPosed === ver && U.sgFell !== key && L.seg * U.sgHairSegments / L.strands > Ft.FIT.falls) todo.push(o);
    });
    const chains = chainsWorn().map(c => ({...c, at: `${ver}|${buildWas}|${v.base.root.uuid}|${c.tops.flat().map(o => o.uuid).sort().join()}`})).filter(c => c.list.some(o => raised.get(o.geometry)?.at !== c.at));
    const worn = wornOver(), fit = wornKey(worn);
    if (!todo.length && !chains.length && fit === pressedAs) return;
    const job = ++fallJob, gone = () => job !== fallJob || v !== view || !v.renderer || stance.ver !== ver;
    falling = job;
    try {
      if (chains.length || fit !== pressedAs) flatten();
      for (const c of chains) { await onSkin(c, gone); if (gone()) return; }
      if (fit !== pressedAs) { await pressIn(worn, fit, gone); if (gone()) return; }
      if (!todo.length) return;
      if (standing?.base !== v.base || standing.ver !== ver) standing = {base: v.base, ver, bare: Ft.headShape(THREE, v.base.root, M.L.isSkin, {posed: true, yieldFn}), key: '', shape: null};
      const mine = standing, bare = await mine.bare, head = v.base.bones.get('SKEL_Head');
      if (!bare || !head || gone()) return;
      if (mine.key !== key) { mine.key = key; const meshes = []; for (const [, s] of over) s.root.traverse(o => { if (o.isSkinnedMesh && o.visible) meshes.push(o); }); mine.shape = meshes.length ? Ft.dressed(THREE, bare, meshes, {yieldFn}) : bare; }
      const body = await mine.shape;
      if (gone()) return;
      const below = new THREE.Vector3().setFromMatrixPosition(head.matrixWorld).y - 0.02, back = new THREE.Matrix4();
      let p = new Float32Array(0);
      for (const o of todo) {
        const U = o.geometry.userData, L = U.sgLod, ia = U.sgWhole.iA, P = ia.data.array, first = ia.offset || 0, e = o.matrixWorld.elements, b = back.copy(o.matrixWorld).invert().elements;
        if (U.sgFell) { U.sgPosed = ''; poseStrands(o, true); }
        U.sgFell = '-';
        for (let n = 0; n < L.strands; n++) {
          if (n % 1500 === 1499) { await slicer.yield(); if (gone()) return; }
          const q0 = L.cum[n], m = L.cum[n + 1] - q0 + 1, end = first + (q0 + m - 2) * 6 + 3;
          if (m < 3 || e[1] * P[end] + e[5] * P[end + 1] + e[9] * P[end + 2] + e[13] > below) continue;
          if (p.length !== m * 3) p = new Float32Array(m * 3);
          for (let i = 0; i < m; i++) {
            const k = i ? first + (q0 + i - 1) * 6 + 3 : first + q0 * 6, x = P[k], y = P[k + 1], z = P[k + 2];
            p[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; p[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; p[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
          }
          if (!Ft.drape(p, body, below, (n * 0.61803398875) % 1)) continue;
          for (let i = 0; i < m; i++) {
            const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], X = b[0] * x + b[4] * y + b[8] * z + b[12], Y = b[1] * x + b[5] * y + b[9] * z + b[13], Z = b[2] * x + b[6] * y + b[10] * z + b[14];
            if (i) { const k = first + (q0 + i - 1) * 6 + 3; P[k] = X; P[k + 1] = Y; P[k + 2] = Z; }
            if (i < m - 1) { const k = first + (q0 + i) * 6; P[k] = X; P[k + 1] = Y; P[k + 2] = Z; }
          }
        }
        ia.data.needsUpdate = true; U.sgFell = key;
        v.render();
      }
    } finally { if (falling === job) falling = 0; }
  }
  function carried(root, home) {
    const v = view, {THREE} = M, q = new THREE.Vector3();
    let seat = root.userData.sgSeat;
    if (seat?.base !== v.base) {
      const G = bodyGrid(), votes = new Map(), mid = new THREE.Vector3(), whole = n => {
        for (let b = v.base.bones.get(n); b; b = b.parent) if (b.name === 'SKEL_Head') return b.name;
        return n;
      };
      let all = 0;
      const pts = [], walk = (o, at) => {
        const pos = o.isMesh && o.geometry && flat(o.geometry);
        for (let i = 0, step = Math.max(1, Math.floor((pos?.count || 0) / 80)); pos && i < pos.count; i += step) {
          q.fromBufferAttribute(pos, i).applyMatrix4(at); mid.add(q); all++; pts.push(q.x, q.y, q.z);
          const n = whole(nearestBone(G, q.x, q.y, q.z)); votes.set(n, (votes.get(n) || 0) + 1);
        }
        for (const c of o.children) walk(c, new THREE.Matrix4().multiplyMatrices(at, c.matrix));
      };
      root.updateMatrixWorld(true);
      for (const c of root.children) walk(c, c.matrix);
      const bones = [...votes].sort((a, b) => b[1] - a[1]);
      seat = root.userData.sgSeat = {base: v.base, at: bones[0]?.[0] || 'SKEL_Head', bones, mid: mid.divideScalar(all || 1), pts};
    }
    const turn = new THREE.Quaternion(0, 0, 0, 0), to = new THREE.Vector3(), mid = seat.mid.clone().applyMatrix4(home), t = new THREE.Vector3(), r = new THREE.Quaternion(), s = new THREE.Vector3();
    const from = mid.clone();
    let grown = 1;
    if (v.base.pose && wrap && seat.at !== 'SKEL_Head') {
      const P = new Float32Array(seat.pts.length), n = P.length / 3;
      for (let i = 0; i < n; i++) q.fromArray(seat.pts, i * 3).applyMatrix4(home).toArray(P, i * 3);
      const x = wrap.way(P, seat.near);
      if (x && n) {
        let a = 0, b = 0;
        seat.near = x.near;
        for (let i = 0; i < n; i++) { q.fromArray(x.way, i * 3); mid.addScaledVector(q, 1 / n); s.fromArray(P, i * 3).sub(from); a += s.dot(q); b += s.lengthSq(); }
        grown = b > 1e-9 ? THREE.MathUtils.clamp(1 + a / b, 0.85, 1.7) : 1;
      }
    }
    let sum = 0;
    for (const [n, w] of seat.bones) {
      const b = v.base.bones.get(n), b0 = stance.rel.get(n);
      if (!b || !b0) continue;
      const by = new THREE.Matrix4().multiplyMatrices(stance.root0, b0).invert().premultiply(b.matrixWorld);
      by.decompose(t, r, s);
      const k = turn.dot(r) < 0 ? -w : w;
      turn.set(turn.x + r.x * k, turn.y + r.y * k, turn.z + r.z * k, turn.w + r.w * k);
      to.addScaledVector(q.copy(mid).applyMatrix4(by), w); sum += w;
    }
    if (!sum) return null;
    turn.normalize(); to.divideScalar(sum);
    return new THREE.Matrix4().compose(to.sub(from.multiplyScalar(grown).applyQuaternion(turn)), turn, new THREE.Vector3(grown, grown, grown));
  }
  function bodyGrid() {
    const v = view, {THREE} = M;
    if (stance.grid?.base === v.base) return stance.grid;
    const roots = new Set([...v.slots.values()].map(x => x.root)), Rinv = v.base.root.matrixWorld.clone().invert();
    const names = [], ix = new Map(), cells = new Map(), C = 0.03, p = new THREE.Vector3(), m = new THREE.Matrix4();
    const walk = o => {
      if (roots.has(o)) return;
      if (o.isSkinnedMesh && o.geometry?.getAttribute('skinIndex')) {
        const g = o.geometry, pos = g.getAttribute('position'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight');
        m.multiplyMatrices(Rinv, o.matrixWorld);
        for (let i = 0; i < pos.count; i += 2) {
          let best = 0, w = -1;
          for (let k = 0; k < 4; k++) { const x = sw.getComponent(i, k); if (x > w) { w = x; best = si.getComponent(i, k); } }
          const name = o.skeleton.bones[best]?.name;
          if (!name) continue;
          let id = ix.get(name);
          if (id == null) { id = names.length; names.push(name); ix.set(name, id); }
          p.fromBufferAttribute(pos, i).applyMatrix4(m);
          const key = M.L.cellOf(Math.floor(p.x / C), Math.floor(p.y / C), Math.floor(p.z / C));
          let list = cells.get(key);
          if (!list) cells.set(key, list = []);
          list.push(p.x, p.y, p.z, id);
        }
      }
      for (const c of o.children) walk(c);
    };
    walk(v.base.root);
    stance.grid = {base: v.base, names, cells, C};
    return stance.grid;
  }
  function nearestBone(G, x, y, z) {
    const cx = Math.floor(x / G.C), cy = Math.floor(y / G.C), cz = Math.floor(z / G.C);
    for (let r = 1; r <= 3; r++) {
      let best = -1, d = Infinity;
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) {
        const list = G.cells.get(M.L.cellOf(cx + i, cy + j, cz + k));
        if (!list) continue;
        for (let n = 0; n < list.length; n += 4) { const e = (list[n] - x) ** 2 + (list[n + 1] - y) ** 2 + (list[n + 2] - z) ** 2; if (e < d) { d = e; best = list[n + 3]; } }
      }
      if (best >= 0) return G.names[best];
    }
    return 'SKEL_Head';
  }
  function withSkin(U, W, B, first, segs, rel) {
    const {THREE} = M, q = new THREE.Vector3();
    if (U.sgOnBody?.base !== view.base) {
      const low = U.sgBoneNames.map(n => { for (let b = view.base.bones.get(n); b; b = b.parent) if (b.name === 'SKEL_Head') return false; return true; }), of = new Int32Array(segs).fill(-1), at = [];
      let mine = -1;
      for (let s = 0; s < segs; s++) {
        if (s === 0 || W[s * 4 + 2] === 0) { mine = -1; if (low[U.sgSegBone[s]]) { mine = at.length / 3; q.fromArray(B, first + s * 6).applyMatrix4(rel); at.push(q.x, q.y, q.z); } }
        of[s] = mine;
      }
      U.sgOnBody = {base: view.base, of, at: Float32Array.from(at), near: null};
    }
    const O = U.sgOnBody, x = O.at.length ? wrap.way(O.at, O.near) : null;
    if (!x) return null;
    O.near = x.near;
    const back = new THREE.Matrix3().setFromMatrix4(rel).invert();
    for (let i = 0; i < x.way.length; i += 3) q.fromArray(x.way, i).applyMatrix3(back).toArray(x.way, i);
    return {of: O.of, way: x.way};
  }
  function poseStrands(o, quiet = false) {
    const g = o.geometry, U = g.userData, {THREE} = M, v = view;
    if (U.sgPosed === stance.ver && U.sgPosedBase === v.base) return;
    const A = U.sgWhole || g.attributes, ia = A.iA, buf = ia.data, P = buf.array, W = A.iW?.array;
    if (!W) return;
    const first = ia.offset || 0, segs = Math.min(W.length / 4, Math.floor((P.length - first) / 6));
    if (!U.sgBindP) U.sgBindP = P.slice();
    const B = U.sgBindP;
    const roots = new Set([...v.slots.values()].map(x => x.root));
    const rel = new THREE.Matrix4();
    let top = o;
    for (let x = o; x && !roots.has(x); x = x.parent) { rel.premultiply(x.matrix); top = x.parent; }
    const relInv = rel.clone().invert();
    if (!U.sgSegBone || (U.sgSegBase !== v.base && U.sgSegOf !== base?.key)) {
      const G = bodyGrid(), names = [], ix = new Map(), seg = new Uint16Array(segs), q = new THREE.Vector3();
      let cur = 0;
      for (let s = 0; s < segs; s++) {
        if (s === 0 || W[s * 4 + 2] === 0) {
          q.set(B[first + s * 6], B[first + s * 6 + 1], B[first + s * 6 + 2]).applyMatrix4(rel);
          const n = nearestBone(G, q.x, q.y, q.z);
          let id = ix.get(n);
          if (id == null) { id = names.length; names.push(n); ix.set(n, id); }
          cur = id;
        }
        seg[s] = cur;
      }
      U.sgSegBone = seg; U.sgBoneNames = names; U.sgSegOf = base?.key;
    }
    U.sgSegBase = v.base;
    const off = v.base.pose && wrap ? withSkin(U, W, B, first, segs, rel) : null;
    const Sinv = (top?.matrixWorld || new THREE.Matrix4()).clone().invert();
    const T = U.sgBoneNames.map(n => {
      const b = v.base.bones.get(n), b0 = stance.rel.get(n);
      if (!b || !b0) return new THREE.Matrix4();
      return relInv.clone().multiply(Sinv).multiply(b.matrixWorld).multiply(b0.clone().invert()).multiply(rel);
    });
    for (let s = 0; s < segs; s++) {
      const e = T[U.sgSegBone[s]].elements, k = first + s * 6, m = off ? off.of[s] * 3 : -1;
      for (let h = 0; h < 6; h += 3) {
        let x = B[k + h], y = B[k + h + 1], z = B[k + h + 2];
        if (m >= 0) { x += off.way[m]; y += off.way[m + 1]; z += off.way[m + 2]; }
        P[k + h] = e[0] * x + e[4] * y + e[8] * z + e[12];
        P[k + h + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        P[k + h + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
    }
    if (!quiet) { buf.needsUpdate = true; U.sgFell = ''; }
    o.frustumCulled = false;
    U.sgPosed = stance.ver; U.sgPosedBase = v.base;
  }
  function standOnFloor() {
    const v = view, r = v.base.root, {THREE} = M;
    if (stance.floor == null) return;
    r.updateMatrixWorld(true);
    const feetRoots = [], other = new Set();
    for (const [k, s] of v.slots) {
      const it = k === 'preview' ? (pv?.id ? itemOf(pv.id) : null) : slots.get(k.replace(/#hd$/, ''))?.item;
      if ((it?.part === 'feet' || s.root.userData.sgHeel) && !s.hidden && s.bound) feetRoots.push(s.root); else other.add(s.root);
    }
    const p = new THREE.Vector3();
    let low = Infinity;
    const scan = o => {
      if (!o.isMesh || o.visible === false || o.userData.sgHidden || !o.geometry?.getAttribute?.('position') || o.geometry.isInstancedBufferGeometry) return;
      const g = o.geometry, pos = g.getAttribute('position');
      let idx = g.userData.sgLow;
      if (!idx || idx.n !== pos.count) {
        let m = Infinity;
        for (let i = 0; i < pos.count; i++) m = Math.min(m, pos.getY(i));
        const list = [];
        for (let i = 0; i < pos.count; i++) if (pos.getY(i) < m + 0.25) list.push(i);
        idx = g.userData.sgLow = {n: pos.count, list: Uint32Array.from(list)};
      }
      for (const i of idx.list) { o.getVertexPosition(i, p); p.applyMatrix4(o.matrixWorld); if (p.y < low) low = p.y; }
    };
    const walk = o => { if (other.has(o)) return; scan(o); for (const c of o.children) walk(c); };
    walk(r);
    for (const f of feetRoots) f.traverse(scan);
    if (Number.isFinite(low)) { r.position.y += stance.floor + 0.002 - low; r.updateMatrixWorld(true); }
  }
  function setArmsOut(on) {
    armsOut = !!on; armsLent = false;
    ctx.prefs?.set?.('armsOut', armsOut);
    syncBar();
    pose(true);
    afterChange();
    if (!cam.moved && base) camera(cam.preset, {instant: true});
    emit('announce', {text: armsOut ? 'Arms out, to check the fit' : 'Standing pose'});
  }
  let armsLent = false;
  function lendArms(on) {
    if (on ? armsOut : !armsLent) return;
    armsLent = armsOut = on;
    syncBar(); pose(true); afterChange();
  }
  function emitProgress() { emit('viewer:progress', {loaded: progress.loaded, total: progress.total, hd: {...hd}}); hdBadge(); }

  const hdWanted = () => (quality === 'hd' || quality === 'hdp') && view?.quality !== 'simple';
  const hdJobs = new Map();
  const hdRunning = new Set();
  function cancelHd() {
    for (const j of hdJobs.values()) j.ctl.abort();
    hdJobs.clear(); hdRunning.clear(); hdUnguard();
    hd.done = hd.total = 0;
  }
  const hairTier = () => (baseHair.find(h => h.scalp) || baseHair[0])?.tier || 'web';
  const rush = () => !!ctx.rush?.();
  const phone = () => typeof matchMedia === 'function' && matchMedia('(max-width: 720px), (pointer: coarse)').matches;
  function bestOf(m3d) {
    const plus = hdplus(), repaired = !plus && M.S.hdplusOk(chars()) && !phone() && !m3d.hair && m3d.hdp?.size > 0 && m3d.hd?.size > 0 && m3d.hdp.size <= m3d.hd.size * 1.25;
    return M.S.tiersFor(srcOf(m3d), quality, {hdplus: plus || repaired}).pop() || null;
  }
  let hdLater = 0;
  function startHd() {
    if (!view?.renderer || !base) return;
    if (!hdWanted()) { cancelHd(); emitProgress(); return; }
    if (view.vvAwaited?.()) { clearTimeout(hdLater); hdLater = setTimeout(startHd, 120); return; }
    const {S} = M, plus = hdplus();
    const best = (src, o = {}) => { const t = S.tiersFor(src, quality, {hdplus: plus, ...o}); return t[t.length - 1] || null; };
    const plan = new Map(), target = new Map();
    const ask = (k, now, job) => { if (!job) return; target.set(k, job.tier); if (job.tier !== now) plan.set(`${k}@${job.tier}`, {...job, of: k}); };
    const bt = best(C.base);
    ask('base', base.tier, bt && {kind: 'base', tier: bt.tier, src: bt.src, size: bt.src.size});
    for (const [k, s] of slots) {
      if (s.hidden || (rush() && !s.item.m3d.hair)) continue;
      const tt = bestOf(s.item.m3d);
      const kind = s.item.m3d.hair ? (s.part === 'hair' ? 'hair' : 'face') : 'garment';
      ask(k, s.tier, tt && {kind, id: s.id, piece: true, tier: tt.tier, src: tt.src, size: tt.src.size, area: kind === 'garment' ? areaOf(k) : 0});
    }
    if (C.hair) {
      const ht = best(C.hair);
      const face = C.hair.hdpFace || C.hair.hdp?.face || null;
      ask('hair', hairTier(), ht && {kind: ht.tier === 'hdp' ? 'face' : 'hair', hair: true, tier: ht.tier, src: ht.src, face: ht.tier === 'hdp' && face?.url ? face : null, size: ht.src.size});
    }
    for (const [k, j] of [...hdJobs]) {
      const still = j.of === 'base' || j.of === 'hair' || slots.has(j.of);
      const keep = plan.has(k) || (j.state === 'done' && still && target.get(j.of) === j.tier);
      if (!keep) { j.ctl.abort(); hdJobs.delete(k); }
    }
    for (const [k, j] of plan) if (!hdJobs.has(k)) hdJobs.set(k, {...j, key: k, ctl: new AbortController(), state: 'queued'});
    if (plan.size) hdGuard();
    pumpHd();
  }
  let hdMark = null;
  function hdGuard() {
    if (hdMark || !host.guard) return;
    const mark = hdMark = {done: null, over: false};
    Promise.resolve(host.guard('people')).then(d => { mark.done = typeof d === 'function' ? d : () => {}; if (mark.over) mark.done(); }, () => {});
  }
  function hdUnguard() { const m = hdMark; if (!m) return; hdMark = null; m.over = true; m.done?.(); }
  function pumpHd() {
    const count = () => { hd.total = hdJobs.size; hd.done = [...hdJobs.values()].filter(j => j.state === 'done').length; emitProgress(); if (hd.done >= hd.total) hdUnguard(); };
    const order = M.S.hdOrder([...hdJobs.values()].filter(j => j.state === 'queued'));
    while (hdRunning.size < (rush() ? 4 : M.S.PARALLEL.hd) && order.length) {
      const j = order.shift();
      if (overBudget()) { hdJobs.delete(j.key); continue; }
      j.state = 'running'; hdRunning.add(j);
      hdOne(j, j.ctl.signal)
        .catch(e => { if (!isAbort(e)) emit('error', {module: NAME, code: e?.code || 'hd', quiet: true, detail: String(e?.message || e)}); })
        .finally(() => {
          if (!hdRunning.delete(j)) return;
          if (hdJobs.get(j.key) === j) j.state = 'done';
          pumpHd();
        });
    }
    count();
  }
  function areaOf(k) {
    const r = view.slots.get(k)?.root;
    if (!r) return 0;
    const b = new M.THREE.Box3().setFromObject(r, true);
    return b.isEmpty() ? 0 : b.getSize(new M.THREE.Vector3()).length();
  }
  function overBudget() {
    const cap = M.S.GPU_BUDGET[phone() ? 'phone' : 'hd'];
    return stats().gpuBytes > cap;
  }
  async function hdOne(j, signal) {
    const {THREE, L} = M, v = view;
    if (j.kind === 'base') {
      const kept = [], e = hold(await template(j.src, 'hd', {signal, priority: 0, kind: 'base'}), kept);
      await skinBody(e, j.tier, signal).catch(x => { if (isAbort(x)) { letGo(kept); throw x; } });
      if (signal.aborted || v !== view || !base) { letGo(kept); throw abortErr(); }
      const U = L.pieceUniforms(THREE, {scalp: true});
      U.sgBrow.value = who === 'lucia' && !C.npc ? 1 : 0; L.ownColours(THREE, U, who, C, live?.body);
      U.sgFade.value = 0;
      const obj = instance(e, U, {base: true});
      letGo(kept);
      const r = v.replaceBase(obj, {meshLayers: C.layers || {}});
      if (!r) { unpin(e.key); return; }
      for (const o of r.old) o.userData.sgOld = true;
      v.base.root.userData.sgU = U;
      const old = base;
      base = {key: e.key, tier: j.tier, uniforms: U, src: C.base};
      putBrows(e);
      scalpNow();
      afterChange();
      await crossFade([U], [old.uniforms]);
      v.dropMeshes(r.old);
      unpin(old.key);
      return;
    }
    if (j.piece) {
      const s = [...slots.values()].find(x => x.id === j.id);
      if (!s) return;
      const e = await template(j.src, 'hd', {signal, priority: 1, item: clothOf(s.item), ...lentTo(s.item)});
      await fitted(e.root);
      const now = slots.get(j.id);
      if (signal.aborted || v !== view || now !== s) { if (!signal.aborted && now !== s) return; throw abortErr(); }
      const U = L.pieceUniforms(THREE);
      U.sgFade.value = 0;
      const tmp = `${j.id}#hd`, m3d = s.item.m3d;
      const made = instance(e, U, {item: clothOf(s.item)});
      made.userData.sgShoe = s.part === 'feet'; made.userData.sgCloth = CLOTH.has(s.part);
      v.putSlot(tmp, made, {tint: dyeOf(s.id, m3d, made), layer: m3d.layer || '', hides: hidesOf(m3d), defer: true});
      ctx.paint?.(j.id, made, THREE);
      if (lit === s.id) setRim(U, ACCENT);
      afterChange();
      await crossFade([U], [s.uniforms]);
      if (slots.get(j.id) !== s || v !== view) { v.removeSlot(tmp); unpin(e.key); return; }
      v.removeSlot(j.id, false);
      v.renameSlot(tmp, j.id);
      unpin(s.key);
      Object.assign(s, {key: e.key, tier: j.tier, uniforms: U});
      if (s.hidden) v.setHidden(j.id, true, false);
      afterChange();
      return;
    }
    const e = await template(j.src, 'hd', {signal, priority: 3});
    if (e.segs > M.S.HAIR_MAX_SEGMENTS) return;
    let f = null;
    if (j.face) { f = await template(j.face, 'hd', {signal, priority: 2}); if (f.segs > M.S.HAIR_MAX_SEGMENTS) f = null; }
    if (signal.aborted || v !== view) throw abortErr();
    if (j.tier === 'hdp' && !f) { await addScalp(e, j.tier); return; }
    await putBaseHair([{slot: 'base-hair', entry: e, tier: j.tier}, ...(f ? [{slot: 'base-face', entry: f, tier: j.tier}] : [])]);
  }
  async function addScalp(entry, tier) {
    const {THREE, L} = M, U = L.pieceUniforms(THREE);
    const old = baseHair.find(h => h.scalp);
    U.sgFade.value = 0;
    const slotKey = old ? 'base-scalp#n' : 'base-scalp';
    view.putSlot(slotKey, instance(entry, U), {defer: true});
    const h = {slot: 'base-scalp', key: entry.key, slotKey, tier, uniforms: U, scalp: true, fading: true};
    baseHair.push(h);
    hairCover();
    await crossFade([U], old ? [old.uniforms] : []);
    if (old) { view?.removeSlot(old.slotKey, false); unpin(old.key); baseHair = baseHair.filter(x => x !== old); view?.renameSlot(slotKey, 'base-scalp'); h.slotKey = 'base-scalp'; }
    h.fading = false;
    hairCover();
    view?.render();
  }
  function crossFade(ins, outs) {
    if (!view) return Promise.resolve();
    if (rush() || stills || view.vvHushed) { for (const U of ins) { U.sgFade.value = 1; U.sgFadeSide.value = 0; } view.render(); return Promise.resolve(); }
    for (const {root} of view.slots.values()) if (outs.includes(root?.userData.sgU)) root.userData.sgOld = true;
    return new Promise(res => {
      const f = {ins, outs, t0: performance.now(), ms: FADE_MS, done: () => { for (const U of ins) { U.sgFade.value = 1; U.sgFadeSide.value = 0; } res(); }};
      fades.add(f);
      view.render();
    });
  }
  function hdBadge() {
    if (!dom.hd) return;
    const show = hdWanted() && hd.total > 0;
    dom.hd.hidden = !show;
    if (!show) return;
    const all = hd.done >= hd.total;
    dom.hd.classList.toggle('is-done', all);
    dom.hdText.textContent = all ? 'HD' : t('HD {0} of {1}', hd.done, hd.total);
    dom.hd.title = t('High detail: {0} of {1} pieces loaded', hd.done, hd.total);
  }

  let lk = null, lookCtl = null;
  function lookOf(look) {
    const all = chars()?.looks?.[look?.who || who] || {};
    const id = look?.gameOutfit;
    return HEX8.test(id || '') && all[id]?.src ? all[id] : null;
  }
  async function showLook(look, {hd: wantHd = true} = {}) {
    lookCtl?.abort(); lookCtl = null;
    if (!look) { hideLook(); return true; }
    if ((look.who && look.who !== who) || !view?.renderer || !base) return false;
    const L = lookOf(look);
    if (!L) return false;
    const pick = x => (x ? (wantHd && x.hd) || x.web || x.hd : null);
    const src = pick(L.src), hairSrc = pick(L.hair);
    if (!src) return false;
    const ctl = lookCtl = new AbortController(), v = view;
    let done = () => {};
    try { done = (await host.guard?.('wardrobe')) || done; } catch {  }
    try {
      const [e, h] = await Promise.all([template(src, wantHd ? 'hd' : 'web', {signal: ctl.signal, kind: 'base'}),
        hairSrc ? template(hairSrc, wantHd ? 'hd' : 'web', {signal: ctl.signal}).catch(x => { if (isAbort(x)) throw x; return null; }) : null]);
      if (ctl.signal.aborted || v !== view || !base) return false;
      hideLook();
      const {THREE, L: Lk} = M, U = Lk.pieceUniforms(THREE);
      U.sgFade.value = 0;
      const keys = ['look'];
      v.putSlot('look', instance(e, U, {whole: true}), {defer: true});
      if (h) { v.putSlot('look-hair', instance(h, U), {defer: true}); keys.push('look-hair'); }
      const hiddenBase = [];
      v.base.root.traverse(o => { if (o.isMesh && !v.isSlotMesh(o)) { hiddenBase.push([o, o.userData.sgHidden]); o.userData.sgHidden = true; } });
      for (const k of [...slots.keys(), ...baseHair.map(x => x.slotKey)]) v.setHidden(k, true, false);
      endPreview(true);
      lk = {slots: keys, base: hiddenBase, cacheKeys: [e.key, h?.key].filter(Boolean)};
      afterChange();
      await crossFade([U], []);
      return true;
    } catch (x) {
      if (!isAbort(x)) emit('error', {module: NAME, code: x?.code || 'look', detail: String(x?.message || x)});
      return false;
    } finally { done(); if (lookCtl === ctl) lookCtl = null; }
  }
  function hideLook() {
    const l = lk;
    if (!l) return;
    lk = null;
    if (!view) return;
    for (const k of l.slots) view.removeSlot(k, false);
    for (const k of l.cacheKeys) unpin(k);
    for (const [o, was] of l.base) o.userData.sgHidden = was;
    for (const [k, s] of slots) view.setHidden(k, !!s.hidden, false);
    for (const x of baseHair) view.setHidden(x.slotKey, false, false);
    afterChange();
  }

  async function previewNow(id, ctl) {
    const it = itemOf(id), v = view;
    if (!it?.m3d?.web || !v?.renderer || !base) return;
    if ([...slots.values()].some(s => s.id === id)) { pv = {id, key: id, hidden: [], ctl, worn: true}; setRim(slots.get(id).uniforms, PREVIEW_RIM); pill(true); v.render(); return; }
    const e = await template(M.S.tiersFor(srcOf(it.m3d), 'web')[0].src, 'web', {signal: ctl.signal, priority: -1, item: clothOf(it), ...lentTo(it)});
    await fitted(e.root);
    if (ctl.signal.aborted || v !== view || pv?.ctl !== ctl) return;
    const U = M.L.pieceUniforms(M.THREE);
    U.sgFade.value = 0;
    setRim(U, PREVIEW_RIM);
    const shown = instance(e, U, {item: clothOf(it)});
    shown.userData.sgShoe = it.part === 'feet'; shown.userData.sgCloth = CLOTH.has(it.part);
      v.putSlot('preview', shown, {tint: dyeOf(id, it.m3d, shown), layer: it.m3d.layer || '', hides: it.m3d.hides || [], defer: true});
    const parts = M.S.covers(it.part);
    let hide = [...slots.entries()].filter(([, s]) => !s.hidden && parts.includes(s.part)).map(([k]) => k);
    pv.key = 'preview'; pv.cacheKey = e.key;
    v.setHidden('preview', true, false);
    await reclothe({plus: [id], minus: hide});
    if (ctl.signal.aborted || v !== view || pv?.ctl !== ctl) return;
    v.setHidden('preview', false, false);
    hide = hide.filter(k => slots.has(k) && !want.find(p => p.id === k)?.plain);
    for (const k of hide) v.setHidden(k, true, false);
    Object.assign(pv, {key: 'preview', cacheKey: e.key, hidden: hide});
    pill(true);
    afterChange();
    crossFade([U], []);
  }
  function preview(id, {delay = 0} = {}) {
    if (!HEX8.test(id || '') || paused) return Promise.resolve();
    if (pv?.id === id) return Promise.resolve();
    endPreview(true);
    const ctl = new AbortController();
    pv = {id, ctl, hidden: []};
    return new Promise(res => {
      pv.timer = setTimeout(() => { Promise.resolve(host.needPieces?.(who, [id])).then(() => previewNow(id, ctl)).catch(e => { if (!isAbort(e)) emit('error', {module: NAME, code: 'preview', detail: String(e?.message || e)}); }).finally(res); }, Math.max(0, delay));
    });
  }
  function endPreview(quiet = false) {
    const p = pv;
    if (!p) return;
    pv = null;
    clearTimeout(p.timer); clearTimeout(p.endTimer);
    p.ctl?.abort();
    if (view) {
      if (p.worn) { const s = slots.get(p.id); if (s) setRim(s.uniforms, lit === p.id ? ACCENT : null); }
      if (p.key === 'preview') { view.removeSlot('preview', false); unpin(p.cacheKey); }
      for (const k of p.hidden || []) { const s = slots.get(k); if (s) view.setHidden(k, !!s.hidden, false); }
      afterChange();
    }
    pill(false);
    if (!quiet) view?.render();
    if (p.key === 'preview' && !p.handoff && base && !charBusy) reclothe().catch(() => {});
  }
  function pill(on) { if (dom.pill) dom.pill.hidden = !on; }

  function setRim(U, rgb) { if (U) U.sgRim.value.setRGB(...(rgb || [0, 0, 0])); }
  let rimT = 0;
  function dimRim(k) {
    const on = k > 0.05;
    for (const s of slots.values()) if (s.id === lit) setRim(s.uniforms, on ? ACCENT.map(x => x * k) : null);
    if (on) rimT = setTimeout(dimRim, 60, k * 0.6); else lit = null;
    view?.render();
  }
  function highlight(id) {
    const next = id && [...slots.values()].some(s => s.id === id) ? id : null;
    clearTimeout(rimT);
    for (const s of slots.values()) setRim(s.uniforms, s.id === next ? ACCENT : null);
    lit = next;
    if (next) rimT = setTimeout(dimRim, 1500, 0.7);
    view?.render();
    return !!next;
  }
  function veil(id, on) {
    if (on) veiled.add(id); else veiled.delete(id);
    setHidden(id, on);
  }
  function setHidden(id, hidden) {
    const s = slots.get(id);
    if (s) { s.hidden = !!hidden; if (!lk) view?.setHidden(id, s.hidden, false); afterChange(); }
    for (const l of [asked, want]) { const p = l.find(x => x.id === id); if (p) p.hidden = !!hidden; }
    reclothe().catch(() => {});
  }

  function bodyBox() {
    const {THREE} = M, r = view.base?.root;
    view.root.updateMatrixWorld(true);
    const box = new THREE.Box3(), one = new THREE.Box3();
    r?.traverseVisible(o => { if (o.isMesh && o.geometry && !o.geometry.isInstancedBufferGeometry) { one.makeEmpty(); one.expandByObject(o, true); box.union(one); } });
    if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1.6, 1.75, 0.4));
    return box;
  }
  function insets(name) {
    const H = dom.canvas?.clientHeight || 0;
    if (!H) return {bottom: 0, top: 0};
    const bar = dom.view?.querySelector('.wdx-cams')?.offsetHeight || 0;
    if (typeof document !== 'undefined' && (document.body?.classList.contains('vv-room') || dom.canvas.closest?.('[data-wdx-ahead]'))) {
      const r = dom.canvas.getBoundingClientRect(), at = q => document.querySelector(q)?.getBoundingClientRect(), bar = at('.wdx-bar'), who = at('.wdx-bar .wdx-chars-b') || at('.wdx-bar .wdx-who');
      const portrait = ['three-quarter', 'upper'].includes(name), beside = who && who.right < r.left + r.width / 2 - H * (name === 'face' ? 0.24 : name === 'upper' ? 0.13 : 0.08);
      const top = bar ? (beside ? bar.top - 8 : bar.bottom + (name === 'three-quarter' ? 48 : 6)) - r.top : 0, foot = portrait ? 0 : r.bottom - (at('.wdx-wearbox')?.top || r.bottom);
      return {top: Math.min(0.3, Math.max(0, top) / H), bottom: Math.min(0.4, Math.max(0, foot) / H)};
    }
    return {bottom: Math.min(0.3, bar / H), top: Math.min(ctx.host?.studio && dom.canvas.clientWidth >= 1024 ? 0.14 : 0.08, (H < 440 ? 24 : ctx.host?.studio ? 76 : 40) / H)};
  }
  let own = null;
  function frame(o, {instant = false} = {}) {
    own = o || null;
    cam.moved = false;
    if (view?.renderer && base) camera(cam.preset, {instant});
  }
  function ownView(at) {
    const {THREE} = M, H = Math.max(1, dom.canvas?.clientHeight || 1), top = own.top || 0, bottom = own.bottom || 0, free = Math.max(H * 0.25, H - top - bottom);
    const tall = own.fit * H / free, box = bodyBox(), target = box.getCenter(new THREE.Vector3());
    if (own.on === 'head') { const p = at('SKEL_Head'); if (p) { target.copy(p); target.y += 0.07; } }
    if (own.bone) { const p = at(own.bone); if (p) target.copy(p); }
    target.y += (own.up || 0) - tall * (bottom - top) / 2 / H;
    const cam3 = view.camera;
    const aside = (own.right || 0) / H * Math.tan(THREE.MathUtils.degToRad(own.fov) / 2) * cam3.getFilmWidth();
    if (cam3.fov !== own.fov || cam3.filmOffset !== aside) { cam3.fov = own.fov; cam3.filmOffset = aside; cam3.updateProjectionMatrix(); }
    const dist = tall / 2 / Math.tan(THREE.MathUtils.degToRad(own.fov) / 2), a = THREE.MathUtils.degToRad(own.az || 0), e = THREE.MathUtils.degToRad(own.el || 0);
    return {target, dist, position: target.clone().add(new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(dist))};
  }
  function viewOf(name, box = null) {
    const {THREE, C: Cm} = M;
    const at = n => { const b = view.base?.bones.get(n); return b ? b.getWorldPosition(new THREE.Vector3()) : null; };
    if (own) return ownView(at);
    const to = Cm.presetView(THREE, name, {at, box: box || bodyBox(), fov: view.camera.fov, aspect: view.camera.aspect, side: cam.side, inset: insets(name)});
    const H = dom.canvas?.clientHeight || 0;
    if (H && (cam.room?.x || cam.room?.y)) {
      to.position.sub(to.target).multiplyScalar(cam.room.far || 1).add(to.target);
      const dir = to.target.clone().sub(to.position), px = 2 * dir.length() * Math.tan(view.camera.fov * Math.PI / 360) / H;
      const right = dir.normalize().clone().cross(view.camera.up).normalize(), up = right.clone().cross(dir);
      const by = right.multiplyScalar(-cam.room.x * px).add(up.multiplyScalar(cam.room.y * px));
      to.target.add(by); to.position.add(by);
    }
    return to;
  }
  function makeRoom(x = 0, y = 0, far = 1) {
    if (Math.abs((cam.room?.x || 0) - x) < 2 && Math.abs((cam.room?.y || 0) - y) < 2) return;
    cam.room = {x, y, far};
    if (!cam.moved) camera(cam.preset);
  }
  function camera(name, {instant = false} = {}) {
    if (name === 'reset') name = 'three-quarter';
    if (!CAMERAS.includes(name)) return;
    cam.moved = false;
    if (name === 'hands' && cam.preset === 'hands' && !instant) cam.side = cam.side === 'R' ? 'L' : 'R';
    else if (name !== 'hands') cam.side = 'R';
    else if (cam.preset !== 'hands' && [...slots.values()].some(s => s.part === 'watch' && !s.hidden)) cam.side = 'L';
    const prev = cam.preset;
    cam.preset = name;
    syncBar();
    if (store?.get && store.get().camera?.preset !== name) store.set({camera: {...store.get().camera, preset: name}});
    if (prev !== name || !instant) emit('camera:change', {preset: name});
    if (!view?.renderer || !base) return;
    const box = own ? null : bodyBox(), to = viewOf(name, box), c = view.controls;
    c.minDistance = 0.18; c.maxDistance = Math.max(4, viewOf('full', box).dist * 2.2);
    c.maxPolarAngle = Math.PI * 0.6;
    view.camera.near = 0.02; view.camera.far = 60; view.camera.updateProjectionMatrix();
    moveTo(to, instant);
  }
  function moveTo(to, instant) {
    const from = {target: view.controls.target.clone(), position: view.camera.position.clone()};
    if (instant || reduced() || !framed) {
      view.controls.target.copy(to.target); view.camera.position.copy(to.position); view.controls.update(); cam.tween = null; live?.cut(); view.render();
      return;
    }
    cam.tween = {path: M.C.orbitPath(M.THREE, from, to), t0: performance.now(), ms: M.C.EASE_MS};
    view.render();
  }
  function orbit(dTheta, dPhi) {
    const {THREE} = M, c = view.controls, off = view.camera.position.clone().sub(c.target);
    const s = new THREE.Spherical().setFromVector3(off);
    s.theta += dTheta;
    s.phi = Math.max(0.15, Math.min(c.maxPolarAngle || Math.PI * 0.6, s.phi + dPhi));
    view.camera.position.copy(c.target).add(off.setFromSpherical(s));
  }
  function turn(rad) {
    if (!view || !base) return;
    cam.moved = true;
    const {THREE} = M, c = view.controls, off = view.camera.position.clone().sub(c.target), s = new THREE.Spherical().setFromVector3(off);
    s.theta += rad;
    moveTo({target: c.target.clone(), position: c.target.clone().add(new THREE.Vector3().setFromSpherical(s))}, false);
  }
  function pointedAt(e) {
    const {camera: k, controls: c} = view, r = c.domElement.getBoundingClientRect(), ray = new M.THREE.Vector3((e.clientX - r.x) / r.width * 2 - 1, 1 - (e.clientY - r.y) / r.height * 2, 0.5).unproject(k).sub(k.position), to = c.target.clone().sub(k.position);
    return M.THREE.MathUtils.clamp(k.position.y + ray.y * to.lengthSq() / ray.dot(to), 0.05, 1.75);
  }
  function toPointer(y, d) {
    if (!view?.renderer || !base || own || cam.tween || !Number.isFinite(y)) return;
    const c = view.controls, by = (y - c.target.y) * Math.max(0, 1 - view.camera.position.distanceTo(c.target) / d);
    if (Math.abs(by) < 1e-4) return;
    c.target.y += by; view.camera.position.y += by; c.update(); view.render();
  }
  function homeward(at = null) {
    if (!view?.renderer || !base || own || cam.tween) return null;
    const {THREE} = M, c = view.controls, near = viewOf('three-quarter'), all = viewOf('full'), d = at ?? view.camera.position.distanceTo(c.target), {smoothstep} = THREE.MathUtils;
    const by = near.target.lerp(all.target, smoothstep(d, near.dist, all.dist)).sub(c.target).multiplyScalar(smoothstep(d, near.dist * 0.5, near.dist * 0.95));
    if (at != null) return by;
    if (by.lengthSq() < 1e-8) return null;
    c.target.add(by); view.camera.position.add(by); c.update(); view.render();
    return by;
  }
  function zoomBy(f) {
    if (!view || !base) return;
    cam.moved = true;
    const c = view.controls, off = view.camera.position.clone().sub(c.target);
    const d = Math.max(c.minDistance, Math.min(c.maxDistance, off.length() * f));
    const to = c.target.clone(), by = f > 1 && homeward(d);
    if (by) to.add(by);
    moveTo({target: to, position: to.clone().add(off.setLength(d))}, false);
  }
  function setTurntable(on, save = true) {
    cam.turntable = !!on && !reduced();
    syncBar();
    if (save && store?.get) store.set({camera: {...store.get().camera, turntable: cam.turntable}});
    view?.wake?.();
  }
  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    let used = true;
    if (k === 'ArrowLeft') turn(-0.26);
    else if (k === 'ArrowRight') turn(0.26);
    else if (k === 'ArrowUp') { if (view && base) { orbit(0, -0.12); view.controls.update(); view.render(); } }
    else if (k === 'ArrowDown') { if (view && base) { orbit(0, 0.12); view.controls.update(); view.render(); } }
    else if (k === '+' || k === '=') zoomBy(0.85);
    else if (k === '-' || k === '_') zoomBy(1 / 0.85);
    else if (/^[1-7]$/.test(k)) { lookOver(); camera(CAMERAS[Number(k) - 1]); }
    else if (k === 'r' || k === 'R') { lookOver(); camera('reset'); }
    else used = false;
    if (used) e.preventDefault();
  }
  function pickAt(x, y, frame) {
    if (!view?.renderer || !base) return;
    const {THREE} = M, r = view.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, view.camera);
    const owner = new Map();
    for (const [k, s] of view.slots) owner.set(s.root, k);
    const shown = o => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    const list = [];
    view.root.traverse(o => { if ((o.isMesh) && shown(o)) list.push(o); });
    const hit = ray.intersectObjects(list, false)[0];
    let key = null;
    for (let p = hit?.object; p && key == null; p = p.parent) if (owner.has(p)) key = owner.get(p);
    const id = key && key !== 'preview' && !key.startsWith('base-') ? key.replace(/#hd$/, '') : null;
    const s = id ? slots.get(id) : null;
    if (frame && s) { frameSlot(id); return; }
    emit('viewer:pick', {id: s ? id : null, slot: s ? (s.item?.slot || s.part || null) : null});
  }
  function frameSlot(id) {
    cam.moved = true;
    const {THREE} = M, r = view.slots.get(id)?.root;
    if (!r) return;
    const box = new THREE.Box3().setFromObject(r, true);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
    const tt = Math.tan(THREE.MathUtils.degToRad(view.camera.fov) / 2);
    const d = Math.max(0.35, Math.max(size.y * 1.25 / 2 / tt, size.x * 1.25 / 2 / (tt * view.camera.aspect)));
    const dir = view.camera.position.clone().sub(view.controls.target).normalize();
    moveTo({target: centre, position: centre.clone().addScaledVector(dir, d)}, false);
  }
  async function tattoo(id, {look = true, instant = false, bar = false} = {}) {
    shownInk = id && who ? {who, id} : null;
    if (!bar) lookOver();
    if (!base || C?.npc || !view?.renderer) return null;
    await reInk(who);
    const find = () => (id && shownInk?.id === id && base && view?.renderer && !C?.npc ? M.Tt.whereIs(M.THREE, view.base.root, bodyLayer, who, id) : null);
    lendArms(false);
    let at = find();
    if (!at) return null;
    const {THREE} = M;
    if (look) {
      const half = Math.tan(THREE.MathUtils.degToRad(view.camera.fov) / 2) * Math.min(1, view.camera.aspect), far = () => Math.max(0.45, at.size * 0.95 / half);
      let side = M.Tt.sideOf(THREE, view.base.root, bodyLayer, at, far());
      if (side.seen < 0.7 && !armsOut) { lendArms(true); at = find() || at; side = M.Tt.sideOf(THREE, view.base.root, bodyLayer, at, far()); }
      cam.moved = true;
      moveTo({target: at.at.clone(), position: at.at.clone().addScaledVector(side.dir, far())}, instant);
    }
    return {covered: underCloth(at)};
  }
  function underCloth(place) {
    const {THREE} = M, over = [], far = place.arm ? 0.05 : 0.15;
    for (const [k, s] of view.slots) if (!k.startsWith('base-') && s.root?.visible) s.root.traverse(o => { if (o.isMesh && o.visible) over.push(o); });
    for (const o of over) if (o.isSkinnedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); o.boundingSphere.radius = Math.max(o.boundingSphere.radius, 1.5); }
    return [place, ...place.ends].every(p => !p.bare || new THREE.Raycaster(p.at.clone().addScaledVector(p.out, far), p.out.clone().negate(), 0, far - 0.001).intersectObjects(over, false).length > 0);
  }
  let inkAt = '', inkRow = {key: '', ids: []};
  function lookBar(on, text = dom.ink?.textContent || '') {
    if (!dom.look) return;
    dom.ink.textContent = text; dom.ink.hidden = !text;
    dom.inkNext.hidden = inkRow.ids.length < 2;
    dom.look.hidden = !on || !inkAt || (!text && dom.inkNext.hidden);
  }
  function lookOver() { inkAt = ''; lookBar(false, ''); lendArms(false); }
  async function nextInk() {
    const all = inkNow(who).split(',').filter(Boolean), key = [who, inkNow(who), ...view.slots.keys()].join();
    if (!all.length || !base || C?.npc) return;
    if (inkRow.key !== key) {
      lendArms(true);
      const under = new Set(all.filter(id => { const at = M.Tt.whereIs(M.THREE, view.base.root, bodyLayer, who, id); return !at || underCloth(at); }));
      inkRow = {key, ids: [...all.filter(id => !under.has(id)), ...all.filter(id => under.has(id))]};
    }
    const id = inkRow.ids[(inkRow.ids.indexOf(inkAt) + 1) % inkRow.ids.length], r = await tattoo(id, {bar: true});
    if (shownInk?.id !== id) return;
    shownInk = null; inkAt = id;
    const held = dom.camPop?.contains(document.activeElement);
    camPop(false);
    lookBar(true, r?.covered ? t('This tattoo is under the clothes.') : '');
    if (held && !dom.inkNext.hidden) dom.inkNext.focus({preventScroll: true});
  }

  async function setQuality(qq, {hdplus: plus} = {}) {
    let next = normQ(qq || host.quality?.());
    if (next === 'hdp') { next = 'hd'; plus = true; }
    const plusChanged = typeof plus === 'boolean' && plus !== hdPlus;
    if (typeof plus === 'boolean') hdPlus = plus;
    if (next === quality) { if (plusChanged && hdWanted()) startHd(); return; }
    const before = quality;
    quality = next;
    cancelHd();
    queue?.cancel(tier => tier !== 'web');
    if (!view?.renderer) return;
    if ((before === 'simple') !== (next === 'simple')) { await rebuild(); return; }
    view.setTier(next === 'hdp' ? 'hd' : next);
    cache.max = M.S.CACHE_BYTES[phone() && next !== 'simple' ? 'phone' : next === 'hdp' ? 'hd' : next] || cache.max;
    if (hdWanted()) startHd();
    else await downToWeb();
    hdBadge();
  }
  async function downToWeb() {
    const {THREE, L, S} = M, v = view;
    hd.done = hd.total = 0;
    if (base && base.tier !== 'web') {
      const e = await template(S.tiersFor(C.base, 'web')[0].src, 'web', {kind: 'base'}).catch(() => null);
      if (e) await skinBody(e, 'web').catch(() => {});
      if (e && v === view) {
        const U = L.pieceUniforms(THREE); U.sgFade.value = 0;
        const r = v.replaceBase(instance(e, U, {base: true}), {meshLayers: C.layers || {}});
        for (const o of r?.old || []) o.userData.sgOld = true;
        if (r) v.base.root.userData.sgU = U;
        const old = base; base = {key: e.key, tier: 'web', uniforms: U, src: C.base};
        afterChange(); await crossFade([U], [old.uniforms]); v.dropMeshes(r?.old || []); unpin(old.key);
      }
    }
    for (const s of [...slots.values()]) {
      if (s.tier === 'web' || v !== view) continue;
      const e = await template(S.tiersFor(srcOf(s.item.m3d), 'web')[0].src, 'web', lentTo(s.item)).catch(() => null);
      if (!e || slots.get(s.id) !== s) continue;
      const U = L.pieceUniforms(THREE); U.sgFade.value = 0;
      const tmp = `${s.id}#hd`, m3d = s.item.m3d;
      const made = instance(e, U, {item: clothOf(s.item)});
      made.userData.sgShoe = s.part === 'feet'; made.userData.sgCloth = CLOTH.has(s.part);
      v.putSlot(tmp, made, {tint: dyeOf(s.id, m3d, made), layer: m3d.layer || '', hides: hidesOf(m3d), defer: true});
      afterChange(); await crossFade([U], [s.uniforms]);
      v.removeSlot(s.id, false); v.renameSlot(tmp, s.id); unpin(s.key);
      Object.assign(s, {key: e.key, tier: 'web', uniforms: U});
      if (s.hidden) v.setHidden(s.id, true, false);
      afterChange();
    }
    if (hairTier() !== 'web' && C.hair) {
      const e = await template(S.tiersFor(C.hair, 'web')[0].src, 'web').catch(() => null);
      if (e && v === view) await putBaseHair([{slot: 'base-hair', entry: e, tier: 'web'}]);
    }
  }
  async function rebuild() {
    if (paused) return;
    teardown();
    if (who) await setCharacter(who, {shape});
  }
  function teardown() {
    dressCtl?.abort(); peekCtl?.abort(); peeked = ''; fetched.clear(); cancelHd();
    for (const l of loading.values()) l.ctl.abort();
    loading.clear();
    clearTimeout(busyTimer); busyTimer = 0; if (dom.busy) dom.busy.hidden = true;
    endPreview(true);
    queue?.cancel();
    fades.clear(); cam.tween = null;
    still.obj?.dispose(); still.obj = null; still.go = false;
    live?.dispose(); live = null;
    idle.rig?.forget(); idle.rig = null; idle.roots = []; idle.active = false; idle.amp = 0; idle.rebind = true;
    clearTimeout(scalpTimer); scalpKey = '';
    coverRun++; coverBusy = false; clearTimeout(coverTimer); coverTimer = 0; coverCache.clear();
    if (contact) { for (const m of [contact.body, ...contact.feet]) { m.geometry.dispose(); m.material.dispose(); } contact.tex.dispose(); contact = null; }
    if (view) { try { view.dispose(); } catch {  } }
    lookCtl?.abort(); lk = null;
    view = null; base = null; baseHair = []; slots.clear(); lit = null; wrap = null; clearTimeout(buildRest);
    cache?.clear(); cache = null;
    perf.bytesDirty = true;
  }
  function onLost(e) {
    e.stopPropagation?.();
    const lostQ = e.detail?.quality || view?.quality || quality;
    let again = lostQ !== 'simple';
    try { if (typeof host.lost === 'function') again = !!host.lost(lostQ); } catch {  }
    emit('viewer:lost', {quality: lostQ});
    teardown();
    if (again) { quality = normQ(host.quality?.() || 'simple'); if (quality === normQ(lostQ)) quality = 'simple'; lostNote = t(quality === 'simple' ? 'The 3D view ran out of memory, so it’s on Simple quality now.' : 'The 3D view ran out of memory, so it’s a little less detailed now.'); note(lostNote); setTimeout(() => { if (!disposed) setCharacter(who, {shape}).then(() => setTimeout(() => { if (lostNote) { lostNote = ''; note(''); } }, 6000)); }, 0); }
    else note(t('The 3D view ran out of memory. Close other programs or browser tabs, then load it again.'), true);
  }
  function onHostUpdate() {
    const m3 = waitModels ? host.models3d?.() : null;
    if (m3 && !m3.manifest && (m3.failed || m3.error)) { waitModels = null; note(t('Couldn’t get the model. Check your internet connection and try again.'), true); }
    if (waitModels && host.models3d?.()?.manifest) { const w = waitModels; waitModels = null; setCharacter(w, {shape}); return; }
    const hq = normQ(host.quality?.() || quality);
    if (hq !== quality && !(quality === 'hdp' && hq === 'hd')) setQuality(hq);
    else if (who && base && !paused && npcNow(who) !== npcWant) setCharacter(who, {shape});
    else if (who && base && !paused && !asNow(who)) reInk(who);
  }

  function setStage(s) {
    if (stage && stage !== s) { try { stage.dispose?.(); } catch {  } }
    stage = s || null;
    if (view?.renderer && stage) { try { stage.apply?.(three()); } catch (e) { emit('error', {module: NAME, code: 'stage', detail: String(e?.message || e)}); } view.render(); }
  }
  function three() { return view?.renderer && M ? {THREE: M.THREE, scene: view.scene, camera: view.camera, renderer: view.renderer, viewer: view} : null; }
  async function renderTo(w, h, opts = {}) { return settled(() => renderNow(w, h, opts)); }
  let stills = 0;
  async function settled(fn) {
    holdPose(true); stills++;
    try { return await steady() ? await fn() : null; } finally { stills--; holdPose(false); }
  }
  async function steady(ms = 9000) {
    const v = view, t0 = performance.now(), wait = () => !base || !!charBusy || bare() || loading.size > 0 || culling || coverBusy || !!coverTimer || !!falling;
    while (v?.renderer && v === view && !paused && wait() && performance.now() - t0 < ms) await new Promise(r => setTimeout(r, 60));
    if (!v?.renderer || v !== view || !base || bare()) return false;
    for (let i = 0; i < 5 && fades.size; i++) {
      for (const f of [...fades]) { for (const U of f.outs) { U.sgFade.value = 1; U.sgFadeSide.value = 1; } fades.delete(f); f.done(); }
      await new Promise(r => setTimeout(r));
    }
    return true;
  }
  async function headToToe(part, fn) {
    const v = view, c = v?.camera, t = v?.controls?.target;
    if (!v?.renderer || !base || !t) return fn();
    const was = {own, preset: cam.preset, moved: cam.moved, at: c.position.clone(), to: t.clone(), fov: c.fov, off: c.filmOffset};
    cam.tween = null;
    frame({on: 'body', fit: bodyBox().getSize(new M.THREE.Vector3()).y * 1.16 / part, fov: 24, az: -24, el: 3}, {instant: true});
    try { return await fn(); } finally {
      own = was.own;
      if (v === view && base) {
        camera(was.preset, {instant: true});
        c.fov = was.fov; c.filmOffset = was.off; c.updateProjectionMatrix();
        c.position.copy(was.at); t.copy(was.to); v.controls.update(); cam.moved = was.moved; v.render();
      }
    }
  }
  async function renderNow(w, h, {transparent = false, scale = 1} = {}) {
    const v = view;
    if (!v?.renderer || !base || typeof document === 'undefined') return null;
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    const r = v.renderer, gl = r.getContext(), dims = gl.getParameter(gl.MAX_VIEWPORT_DIMS) || [4096, 4096];
    const max = Math.min(8192, r.capabilities.maxTextureSize || 4096, dims[0], dims[1]);
    let s = Math.max(1, Math.min(4, Number(scale) || 1));
    while (s > 1 && (w * s > max || h * s > max)) s = Math.max(1, s - 0.5);
    if (w * s > max || h * s > max) { const k = max / Math.max(w * s, h * s); w = Math.floor(w * k); h = Math.floor(h * k); }
    if (live) return picture(w, h, {transparent});
    const W = Math.round(w * s), H = Math.round(h * s);
    const cam0 = v.camera, aspect0 = cam0.aspect, fov0 = cam0.fov, pr0 = r.getPixelRatio(), size0 = r.getSize(new M.THREE.Vector2());
    const bg0 = v.scene.background, clear0 = r.getClearAlpha(), res0 = hairShared.sgRes.value.clone();
    try {
      const a = W / H;
      if (a < aspect0) cam0.fov = M.THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(M.THREE.MathUtils.degToRad(fov0) / 2) * aspect0 / a));
      cam0.aspect = a; cam0.updateProjectionMatrix();
      r.setPixelRatio(1); r.setSize(W, H, false);
      if (gl.drawingBufferWidth < W || gl.drawingBufferHeight < H) throw new Error('picture too large');
      if (transparent) { v.scene.background = null; r.setClearAlpha(0); if (stage?.override) stage.override.noRoom = true; }
      hairShared.sgRes.value.set(W, H);
      r.render(v.scene, cam0);
      const out = document.createElement('canvas');
      out.width = w; out.height = h;
      const g = out.getContext('2d');
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      if (!transparent) {
        const c = v.scene.background?.isColor ? '#' + v.scene.background.getHexString() : store?.get?.().lighting?.colour;
        g.fillStyle = /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#16152b';
        g.fillRect(0, 0, w, h);
      }
      g.drawImage(r.domElement, 0, 0, W, H, 0, 0, w, h);
      return await new Promise(res => out.toBlob(b => res(b), 'image/png'));
    } catch (e) {
      emit('error', {module: NAME, code: 'picture', detail: String(e?.message || e)});
      return null;
    } finally {
      cam0.fov = fov0; cam0.aspect = aspect0; cam0.updateProjectionMatrix();
      v.scene.background = bg0; r.setClearAlpha(clear0); if (transparent && stage?.override) stage.override.noRoom = false;
      r.setPixelRatio(pr0); r.setSize(size0.x, size0.y, false);
      hairShared.sgRes.value.copy(res0);
      v.render?.();
    }
  }
  async function picture(w, h, {transparent = false} = {}) {
    clearTimeout(scalpTimer); scalpNow();
    const v = view, cam = v.camera.clone(), a = w / h, aspect0 = v.camera.aspect;
    if (a < aspect0) cam.fov = M.THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(M.THREE.MathUtils.degToRad(cam.fov) / 2) * aspect0 / a));
    cam.aspect = a; cam.updateProjectionMatrix();
    const bg = v.scene.background, around = f => {
      if (!transparent) { f(); return; }
      v.scene.background = null; if (stage?.override) stage.override.noRoom = true;
      try { f(); } finally { v.scene.background = bg; if (stage?.override) stage.override.noRoom = false; }
    };
    try {
      const shot = await live.picture(v.scene, cam, w, h, {around, alive: () => v === view && !disposed, passes: rush() ? 14 : undefined});
      if (!shot) return null;
      let out = shot;
      if (!transparent) {
        out = document.createElement('canvas'); out.width = w; out.height = h;
        const g = out.getContext('2d'), c = store?.get?.().lighting?.colour;
        g.fillStyle = /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#16152b'; g.fillRect(0, 0, w, h); g.drawImage(shot, 0, 0);
      }
      return await new Promise(res => out.toBlob(b => res(b), 'image/png'));
    } catch (e) {
      emit('error', {module: NAME, code: 'picture', detail: String(e?.message || e)});
      return null;
    } finally { view?.render?.(); }
  }
  function stats() {
    const f = view?.stats?.() || {ms: 0, calls: 0, triangles: 0};
    if (perf.bytesDirty && view && M) { perf.bytes = M.S.estimateBytes(view.scene); perf.bytesDirty = false; }
    const tiers = new Set([base?.tier, ...[...slots.values()].map(s => s.tier)].filter(Boolean));
    return {fps: perf.draws.filter(x => performance.now() - x < 1000).length, frameMs: f.ms || 0, drawCalls: f.calls || 0, triangles: f.triangles || 0,
      gpuBytes: view ? perf.bytes : 0, hd: {...hd}, tier: tiers.size > 1 ? 'mixed' : [...tiers][0] || 'web', quality, build: buildWas, cache: cache ? {bytes: cache.bytes, entries: cache.size} : null,
      covering: culling || coverBusy || !!coverTimer || !!falling, queue: queue?.stats() || null, slicer: slicer?.stats() || null, hdJobs: [...hdJobs.values()].map(j => `${j.key}:${j.tier}:${j.state}`),
      still: live ? {passes: live.film.count, of: live.film.max, ms: Math.round(live.film.watch.ms * 10) / 10, size: live.film.size, lamps: live.lamps.lamps.length, waiting: live.lamps.waiting, cloth: live.tiles.waiting()} : still.obj ? {passes: still.obj.count, of: still.obj.max} : null, pose: armsOut ? 'bind' : stance.key || 'bind',
      idle: {on: idle.on && !calm(), active: idle.active, amp: Math.round(idle.amp * 100) / 100, fps: idle.fps, gap: M ? Math.round(view ? idleGap() : 0) : 0, cost: Math.round(idle.cost * 10) / 10, holds: idle.holds,
        wanted: !!M && idleWanted(), seen: idle.seen, shown: idle.shown, clock: Math.round(idle.clock * 10) / 10,
        rig: idle.rig?.stats?.() || null},
      model: C?.npc || '', asked: npcWant, char: base ? who : '', making: !!charBusy,
      pieces: [...slots.values()].map(x => ({id: x.id, hidden: !!x.hidden, ...(want.some(p => p.id === x.id && p.plain) ? {plain: true} : {})})), dressed: !!base && !bare(), loading: [...loading.keys()], paused,
      camera: view?.camera ? {preset: cam.preset, moved: !!cam.moved, at: view.camera.position.toArray().map(x => Math.round(x * 1000) / 1000)} : null};
  }

  const faceOk = () => who === 'lucia' && !!base;
  function syncFace() { if (faceU) faceU.sgMakeupOn.value = mk.tex && mk.id && faceOk() ? 1 : 0; }
  async function makeup(id, {url = ''} = {}) {
    const job = ++mk.job;
    mk.id = id || ''; mk.url = url;
    let tex = null;
    if (id && url && M && faceU) {
      const {THREE} = M;
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`makeup ${res.status}`);
        const bmp = await createImageBitmap(await res.blob(), {premultiplyAlpha: 'none', colorSpaceConversion: 'none'});
        if (job !== mk.job || disposed) { bmp.close?.(); return false; }
        tex = new THREE.Texture(bmp);
        tex.flipY = false; tex.colorSpace = THREE.NoColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = 4;
        tex.needsUpdate = true;
      } catch (e) {
        if (job !== mk.job) return false;
        mk.id = '';
        emit('error', {module: 'viewer', code: 'makeup', detail: String(e?.message || e)});
      }
    }
    if (id && !tex && mk.id) return false;
    const old = mk.tex;
    mk.tex = tex;
    if (faceU) faceU.sgMakeup.value = tex || faceU.none;
    if (old) { old.dispose(); old.image?.close?.(); }
    syncFace();
    redraw();
    return !!tex && faceOk();
  }

  function on(name, fn) { const n = name.includes(':') ? name : `viewer:${name}`; return bus ? bus.on(n, fn) : () => {}; }
  function wear(id) { if (!HEX8.test(id || '') || asked.some(p => p.id === id)) return Promise.resolve(); return dress([...asked, {id, hidden: false}]); }

  function repaint(wanted) { for (const id of slots.keys()) { const r = view?.slots.get(id)?.root; if (r && wanted(id)) ctx.paint?.(id, r, M.THREE); } }
  function redraw() { still.go = false; view?.render(); }

  function dispose() {
    disposed = true; clearTimeout(rimT); clearTimeout(peekTimer); trying = null;
    for (const f of offs.splice(0)) { try { f(); } catch {  } }
    teardown();
    away?.dispose();
    queue?.dispose(); queue = null;
    el?.querySelector?.('[data-wdx-view]')?.remove?.();
    el = null; dom = {}; stage = null;
  }
  const under = id => { if (!M?.D || !base || ownSelf()) return false; const p = pieceOf(id), c = M.D.covers(p); return (c.top === 1 && p.slot !== 'outer') || c.legs === 1; };
  return {get live() { return live; }, under, mount, setCharacter, asNow, dress, preview, endPreview, camera, frame, turn, zoom: zoomBy, highlight, setHidden, veil, setQuality, setStage, tattoo, tattoosChanged: () => (who ? reInk(who) : null), tryBody, readyBody, peek, renderTo, settled, headToToe, stats, three, showLook, on, wear, dye, lend, prefetch, files, pause, holdPose, idle: setIdle, repaint, redraw, makeup, tryHair, makeRoom, dispose};
}
