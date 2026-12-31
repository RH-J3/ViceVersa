(() => {
  'use strict';
  const DB = 'vv-studio-next', STORE = 'h';
  const style = 'position:absolute;top:10px;left:10px;z-index:5;display:flex;gap:7px;align-items:center;min-height:36px;padding:0 17px;border:0;border-radius:0;'
    + 'background:rgba(255,255,255,.94);color:#17141f;font:700 16px/1 var(--sg-font-display,system-ui),sans-serif;font-stretch:66%;letter-spacing:.03em;'
    + 'text-transform:uppercase;cursor:pointer;clip-path:polygon(7px 0,100% 0,calc(100% - 7px) 100%,0 100%)';

  function idb() {
    return new Promise((ok, no) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
  }
  async function keep(value) {
    const db = await idb();
    await new Promise((ok, no) => {
      const t = db.transaction(STORE, 'readwrite'), s = t.objectStore(STORE);
      const was = s.get(value.kind);
      was.onsuccess = () => { if (was.result?.glb) s.put(was.result, value.kind + 'Prev'); s.put(value, value.kind); };
      s.put(value, 'last');
      t.oncomplete = ok; t.onerror = () => no(t.error);
    });
    db.close();
  }

  async function exportView(viewer) {
    const {GLTFExporter} = await import('./vendor/three-exporter/GLTFExporter.js');
    const off = [];
    viewer.root.traverse(o => {
      if (o.visible && !o.isMesh && (o.isLine || o.isPoints || o.isSprite)) { off.push(o); o.visible = false; }
      else if (o.visible && o.isMesh && (o.isLineSegments2 || o.material?.isLineMaterial || o.geometry?.isInstancedBufferGeometry)) { off.push(o); o.visible = false; }
    });
    let back = null;
    try {
      back = await (await import('./studio-pictures.js')).lend(viewer.renderer, viewer.root);
      return await new GLTFExporter().parseAsync(viewer.root, {binary: true, onlyVisible: true, maxTextureSize: 2048});
    } finally { back?.(); for (const o of off) o.visible = true; }
  }

  let win = null;
  async function go(viewer, btn) {
    const kind = viewer.vehicle ? 'car' : 'person';
    if (kind === 'car') sent = viewer; else sentPerson = viewer;
    const label = btn.querySelector('span');
    const done = t => { label.textContent = t; setTimeout(() => { label.textContent = 'Vice Studio'; }, 4000); };
    try {
      if (win && !win.closed && win.ViceStudio?.take) {
        win.focus();
        label.textContent = 'Sending…';
        if (await win.ViceStudio.take(kind, {keep: false})) return done('Shown in Vice Studio');
      }
    } catch (e) { console.warn('Vice Studio: the open showroom didn’t accept the model', e); }
    const token = Math.random().toString(36).slice(2);
    win = window.open('studio-next.html#d=' + kind + '&t=' + token, '_blank');
    if (!win) return done('Pop-up blocked: allow it, then press again');
    let reach = false;
    try { reach = win.opener === window; } catch {  }
    if (reach) return done('Opened in a new tab');
    label.textContent = 'Preparing…';
    try {
      const glb = await exportView(viewer);
      await keep({token, kind, glb, at: Date.now()});
      done('Opened in a new tab');
    } catch (e) {
      console.error('Vice Studio export', e);
      done('Couldn’t copy this model (' + (e?.message || 'error') + ')');
      try { win?.close(); } catch {  }
    }
  }

  const views = new Set();
  let sent = null, sentPerson = null;
  const hideOff = () => { try { return /[?&]vshide=0/.test(location.search) || localStorage.getItem('vv-studio-hide') === '0'; } catch { return false; } };
  const shedOff = () => /[?&]vsshed=0/.test(location.search);
  function hush(v) {
    if (!v || v.vvHushed || hideOff() || v.host?.closest?.('[data-rz-host]')) return;
    v.vvHushed = {draw: Object.hasOwn(v, 'draw') ? v.draw : null, aaKick: Object.hasOwn(v, 'aaKick') ? v.aaKick : null, owed: false};
    try { v.aaKick?.(false); } catch {  }
    v.draw = function (...a) { if (this.host?.closest?.('[data-rz-host]')) { unhush(this); return this.draw(...a); } this.vvHushed.owed = true; try { this.scene?.updateMatrixWorld(); } catch {  } };
    v.aaKick = function () {};
    v.vvHushed.shed = setTimeout(() => { if (v.vvHushed && !shedOff()) try { v.vvShed?.(); } catch (e) { console.error('Vice Studio', e); } }, 4000);
  }
  function unhush(v) {
    const h = v?.vvHushed;
    if (!h) return;
    v.vvHushed = null; clearTimeout(h.shed);
    if (h.draw) v.draw = h.draw; else delete v.draw;
    if (h.aaKick) v.aaKick = h.aaKick; else delete v.aaKick;
    if (h.owed) try { v.render?.(); } catch (e) { console.error('Vice Studio', e); }
  }
  const hushAll = on => { for (const v of views) if (on) hush(v); else unhush(v); };
  function rest(v, on) {
    if (!v || on === !!v.vvHushed) return;
    if (on) hush(v); else unhush(v);
    if (on === !!v.vvHushed) try { v.vvRest?.(on); } catch (e) { console.error('Vice Studio', e); }
  }
  function watch(viewer) {
    if (views.has(viewer) || typeof viewer.loadAssembly !== 'function') return;
    views.add(viewer);
    if (emb) hush(viewer);
    viewer.vvBusy = 0; viewer.vvStamp = 0;
    for (const fn of ['loadAssembly', 'loadVehicle', 'setConfig']) {
      const was = viewer[fn];
      if (typeof was !== 'function') continue;
      viewer[fn] = async function (...a) {
        viewer.vvBusy++;
        try { return await was.apply(this, a); } finally { viewer.vvBusy--; viewer.vvStamp++; }
      };
    }
  }
  const bridge = {
    viewer() {
      for (const v of views) if (!v.host?.isConnected) views.delete(v);
      const all = [...views].filter(v => v.vehicle);
      return all.find(v => v.host.closest?.('.st-view') && !v.host.closest('[data-rz-host]')) || (sent && views.has(sent) ? sent : null) || all[0] || null;
    },
    view(kind) { return kind === 'person' ? (sentPerson?.host?.isConnected ? sentPerson : null) : bridge.viewer(); },
    panel: () => document.querySelector('aside.st-panel'),
    strip: () => document.querySelector('.st aside.st-strip'),
    top: () => document.querySelector('.st header.st-top'),
    auto: () => !!emb?.auto,
    chosen: () => chosen,
    car: () => (sent && !bridge.panel() && sent.host?.closest?.('dialog.m3d')?.dataset.car) || '',
    edit() {
      const car = bridge.car(), list = document.querySelector('#panel');
      if (!car || !list) return false;
      const pop = sent.host.closest('dialog');
      unembed(); pop.close();
      const b = document.createElement('button');
      b.type = 'button'; b.hidden = true; b.dataset.act = 'ge-open'; b.dataset.car = car;
      list.append(b); b.click(); b.remove();
      return true;
    },
    says(kind) {
      const m = bridge.view(kind)?.host?.closest?.('dialog.m3d')?.querySelector('.m3d-msg'), text = m?.textContent.trim();
      return text ? {text, bad: m.classList.contains('is-err')} : null;
    },
    state() { const v = bridge.viewer(); return v ? {busy: v.vvBusy, stamp: v.vvStamp} : null; },
    carName: () => (document.querySelector('.st #st-car-n') || document.querySelector('.st .st-title > b'))?.textContent.trim() || '',
    partFiles(slot, part) {
      const m = globalThis.SGExtrasCar?.now?.()?.model, P = globalThis.SGExtrasPartFiles;
      try { return (m && part && P?.of(m, slot, part)) || null; } catch { return null; }
    },
    partBytes: src => globalThis.SGExtrasPartFiles.load(src),
    async copy(kind) {
      const v = bridge.view(kind || 'car');
      if (!v) return null;
      try { v.root.updateMatrixWorld(true); v.render?.(); } catch {  }
      return exportView(v);
    }};

  let emb = null;
  const popUp = () => [...document.querySelectorAll('dialog[open]')].some(d => { try { return d.matches(':modal'); } catch { return false; } });
  function onTop(me) {
    const d = me.over = document.createElement('dialog');
    d.className = 'vv-sn-host';
    d.setAttribute('aria-label', 'Vice Studio');
    d.setAttribute('style', 'position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;overflow:hidden;background:#07080c');
    d.append(me.frame);
    d.addEventListener('cancel', e => { e.preventDefault(); if (emb === me) leave(); });
    d.addEventListener('close', () => { if (emb === me) leave(); });
    document.body.append(d);
    d.showModal();
  }
  async function pageOf(embed, kind, editing = false, place = '') {
    const html = await (await fetch('studio-next.html')).text(), map = document.querySelector('script[type="importmap"]').textContent;
    return html.replace(/<script type="importmap">[\s\S]*?<\/script>/, () => '<script type="importmap">' + map + '</script>')
      .replace('<html', '<html' + (editing ? ' data-car-editor' : '') + ' data-embed="' + embed + '" data-kind="' + (kind === 'person' ? 'person' : 'car') + '"' + (/^[a-z0-9-]+$/.test(place) ? ' data-place="' + place + '"' : ''))
      .replace('id="sn-leave" hidden', 'id="sn-leave"');
  }
  let early = null;
  const AHEAD_FOR = 150e3, AWAY = 'position:fixed;inset:0;width:100%;height:100%;z-index:-1;border:0;opacity:0;pointer-events:none;color-scheme:dark';
  const aheadOff = () => { try { return !navigator.gpu || (navigator.deviceMemory <= 4 && !navigator.brave) || /[?&]vsahead=0/.test(location.search) || localStorage.getItem('vv-studio-ahead') === '0' || localStorage.getItem('vv-studio-gpu') === '0'; } catch { return true; } };
  let card = null;
  const drawn = () => (card ||= aheadOff() ? Promise.resolve(false) : navigator.gpu.requestAdapter({powerPreference: 'high-performance'}).then(a => !!a && !(a.info?.isFallbackAdapter ?? a.isFallbackAdapter) && !/swiftshader|llvmpipe|basic render/i.test([a.info?.architecture, a.info?.description, a.info?.device].join(' ')), () => false));
  async function shopLast() {
    try { const p = localStorage.getItem('vv-shop-place'); if (p) return p; } catch {  }
    try { const r = (await (await fetch('api/extras/ownrooms')).json()).rooms?.find(x => x.opens === 'person'); return r ? 'own-' + r.id : ''; } catch { return ''; }
  }
  const TRIES = 'vv-studio-ahead-tries', triesOf = () => { try { return Number(localStorage.getItem(TRIES)) || 0; } catch { return 0; } };
  const tried = n => { try { if (n) localStorage.setItem(TRIES, n); else localStorage.removeItem(TRIES); } catch {  } };
  let trying = null;
  const tryOver = came => { if (trying) { tried(came ? 0 : trying.n); trying = null; } };
  addEventListener('pagehide', () => tryOver(false));
  function letGo() { tryOver(false); const e = early; early = null; if (e) { clearTimeout(e.timer); e.frame.remove(); } }
  async function ahead(what, place = '', box = null) {
    if (box && !fills(box) && !box.closest('[data-wdx-ahead]')) return;
    if (what === 'car') outfitEnd();
    if (what === 'person' && !place) place = await shopLast();
    if (!await drawn()) return;
    if (early?.what === what && early.place === place) { clearTimeout(early.timer); early.timer = setTimeout(letGo, AHEAD_FOR); return; }
    if (emb || set || aheadOff() || triesOf() > 1 || document.hidden || (what === 'person' ? !place : autoOff() || plain)) return;
    letGo();
    const me = early = {what, place, frame: document.createElement('iframe'), timer: setTimeout(letGo, AHEAD_FOR)};
    me.frame.dataset.ahead = 'making';
    trying = {n: triesOf()}; tried(trying.n + 1);
    me.frame.tabIndex = -1;
    me.frame.setAttribute('aria-hidden', 'true');
    me.frame.setAttribute('style', AWAY);
    me.frame.addEventListener('load', () => { me.frame.vvLoaded = true; }, {once: true});
    if (what === 'person') filesOf(); else globalThis.SGExtrasHost?.carsSoon?.();
    try { const html = await (what === 'person' ? pageOf('stage', 'person', false, place) : pageOf('full', 'car', true)); if (early !== me) return; me.frame.srcdoc = html; document.body.prepend(me.frame); } catch (e) { console.error('Vice Studio', e); if (early === me) letGo(); }
  }
  let filesRead = false;
  function filesOf() {
    if (filesRead) return;
    filesRead = true;
    const v = globalThis.SGExtrasHost?.ttBody?.ver?.() || '';
    idle(() => import('./viewer3d.js' + v).then(() => import('./wardrobe/index.js' + v)).then(m => m.preload?.()).catch(e => { filesRead = false; console.error('Vice Studio', e); }));
  }
  let soon = 0, aheadOnce = false;
  const lastWas = () => { try { return localStorage.getItem('vv-studio-last') === 'car' ? 'car' : 'person'; } catch { return 'person'; } };
  const wasOn = what => { try { localStorage.setItem('vv-studio-last', what); } catch {  } };
  const idle = f => (globalThis.requestIdleCallback ? requestIdleCallback(f, {timeout: 1500}) : setTimeout(f, 200));
  function next() {
    clearTimeout(soon);
    soon = setTimeout(() => idle(() => { const tab = globalThis.SGExtrasHost?.S?.tab; if (tab === 'garage') ahead('car'); else if (tab === 'wardrobe') ahead('person'); else if (tab && !aheadOnce) { aheadOnce = true; ahead(lastWas()); } }), 250);
  }
  let tabWas = '';
  setInterval(() => { if (trying && early?.frame.dataset.ahead === 'ready') tryOver(true); const tab = globalThis.SGExtrasHost?.S?.tab || ''; if (tab !== tabWas && !document.hidden) { tabWas = tab; if (tab === 'garage') { outfitEnd(); if (early?.what === 'person') letGo(); } next(); }
    else if (early?.what === 'person' && early.frame.vvLoaded && !early.outfit && !early.used && tab && !document.hidden) { early.outfit = true; outfit(early); } }, 200);
  let outfitTimer = 0;
  const outfitEnd = () => { clearTimeout(outfitTimer); globalThis.SGExtrasHost?.outfitAheadEnd?.(); };
  const outfitGone = () => { outfitEnd(); if (early?.what === 'person') letGo(); };
  const outfit = e => idle(async () => {
    if (early !== e || emb) return;
    if (innerWidth < 1200 || !matchMedia('(hover: hover)').matches) return;
    try {
      if (await globalThis.SGExtrasHost?.outfitAhead?.()) { clearTimeout(outfitTimer); outfitTimer = setTimeout(outfitGone, AHEAD_FOR); }
      else if ((e.tries = (e.tries || 0) + 1) < 4) setTimeout(() => { e.outfit = false; }, 2000);
    } catch (err) { console.error('Vice Studio', err); }
  });
  const keeps = () => !!(set?.up && !emb && !aheadOff() && set.frame.parentNode === document.body);
  function hidden() { if (!set) return; set.hid = true; seenAs(set, true); clearTimeout(outfitTimer); outfitTimer = setTimeout(outfitGone, AHEAD_FOR); }
  function shown() {
    clearTimeout(outfitTimer);
    const me = set;
    if (!me?.hid) return;
    me.hid = false;
    seenAs(me, me.up || me.seen);
    me.settling = true;
    setTimeout(() => { me.settling = false; if (set === me && me.box.isConnected && !emb && !fills(me.box)) stage(me.viewer, me.box, me.on, me.place); }, 900);
  }
  function takeEarly(what, place = '') {
    const e = early;
    if (!e || e.what !== what || e.place !== place || !e.frame.isConnected) return null;
    early = null; clearTimeout(e.timer); tryOver(false);
    return e.frame;
  }
  const shopReady = place => early?.what === 'person' && early.place === place && early.frame.dataset.ahead === 'ready';
  function keep(frame, what, place = '') {
    try {
      if (aheadOff() || frame.parentNode !== document.body || !frame.contentWindow.ViceStudio?.rest?.()) return false;
    } catch { return false; }
    letGo(); tried(0);
    frame.className = ''; frame.setAttribute('style', AWAY);
    frame.removeAttribute('data-away'); frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1; frame.vvLoaded = true;
    frame.dataset.ahead = 'ready';
    early = {what, place, frame, used: true, timer: setTimeout(letGo, AHEAD_FOR)};
    return true;
  }
  const wake = f => { f.removeAttribute('data-ahead'); f.removeAttribute('aria-hidden'); f.contentWindow?.vvWanted?.(); };

  async function embed(kind = 'car') {
    unembed();
    if (kind === 'car') { outfitEnd(); if (early && early.what !== 'car') letGo(); }
    else if (set?.hid) outfitEnd();
    const me = emb = {frame: null, focus: document.activeElement}, had = kind === 'car' && document.querySelector('.st .st-view') && !popUp() ? takeEarly('car') : null;
    me.frame = had || document.createElement('iframe');
    if (!had) try {
      const editing = kind === 'car' && document.querySelector('.st .st-view'), html = await pageOf('full', kind, !!editing, kind === 'person' && set?.viewer === sentPerson ? set.place : '');
      if (emb !== me) return false;
      me.frame.srcdoc = html;
    } catch (e) { console.error('Vice Studio', e); if (emb === me) emb = null; return false; }
    me.frame.className = 'vv-sn-frame';
    me.frame.title = 'Vice Studio';
    me.frame.setAttribute('style', 'position:fixed;inset:0;width:100%;height:100%;z-index:940;border:0;background:#07080c;color-scheme:dark');
    if (had) { me.frame.removeAttribute('tabindex'); wake(had); } else if (popUp()) onTop(me); else document.body.append(me.frame);
    const wire = setInterval(() => {
      const b = emb === me ? me.frame.contentDocument?.getElementById('sn-leave') : null;
      if (b || emb !== me) clearInterval(wire);
      b?.addEventListener('click', leave);
    }, 60);
    hushAll(true);
    if (kind === 'person' && !(set?.up && set.viewer === sentPerson)) rest(me.person = sentPerson, true);
    nap();
    clearInterval(rzTimer); rzTimer = setInterval(rzMirror, 250);
    me.frame.focus();
    return true;
  }
  let rzBox = null, rzTimer = 0;
  function rzMirror() {
    const src = emb && document.querySelector('.st .st-rz [data-rz-host] canvas');
    if (!src || !src.width || !src.height) { rzBox?.remove(); rzBox = null; return; }
    if (!rzBox) {
      rzBox = document.createElement('div');
      rzBox.className = 'vv-sn-rz';
      rzBox.setAttribute('style', 'position:fixed;right:14px;bottom:56px;width:min(34vw,460px);aspect-ratio:16/10;z-index:941;background:#0b0c10;border:1px solid rgba(255,255,255,.16);border-radius:12px;overflow:hidden;cursor:pointer');
      const c = document.createElement('canvas'), cap = document.createElement('span');
      c.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%');
      cap.setAttribute('style', 'position:absolute;left:0;right:0;bottom:0;padding:5px 8px;font:700 12px/1.3 system-ui,sans-serif;background:rgba(7,8,11,.72);color:#e8eaf0;pointer-events:none');
      rzBox.append(c, cap);
      const pass = (type, e) => {
        const to = document.querySelector('.st .st-rz [data-rz-host] canvas');
        if (!to) return;
        const a = rzBox.getBoundingClientRect(), b = to.getBoundingClientRect();
        to.dispatchEvent(new PointerEvent(type, {bubbles: true, button: 0, clientX: b.left + (e.clientX - a.left) / a.width * b.width, clientY: b.top + (e.clientY - a.top) / a.height * b.height}));
      };
      rzBox.addEventListener('pointerdown', e => { if (e.isTrusted && e.button === 0) pass('pointerdown', e); });
      rzBox.addEventListener('pointerup', e => { if (e.isTrusted && e.button === 0) pass('pointerup', e); });
      (emb.over || document.body).append(rzBox);
    }
    const c = rzBox.firstChild, w = Math.min(src.width, 920), h = Math.round(w * src.height / src.width);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    try { c.getContext('2d').drawImage(src, 0, 0, w, h); } catch {  }
    const cap = document.querySelector('.st .st-rz .st-rz-cap')?.textContent || '';
    if (rzBox.lastChild.textContent !== cap) rzBox.lastChild.textContent = cap;
  }
  function unembed() {
    if (!emb) return;
    const was = emb;
    clearInterval(rzTimer); rzTimer = 0; rzBox?.remove(); rzBox = null;
    emb = null;
    if (!(was.auto && !was.over && keep(was.frame, 'car'))) was.frame.remove();
    if (was.over) { was.over.close(); was.over.remove(); }
    hushAll(false);
    next();
    if (set?.up && set.viewer === was.person) { try { was.person.vvRest?.(false); } catch {  } } else rest(was.person, false);
    nap();
    try { was.focus?.focus?.(); } catch {  }
  }

  let set = null;
  const STAGE_WAIT = 60;
  const inShop = () => { try { return (set?.up && set.frame.contentWindow.ViceStudio) || null; } catch { return null; } };
  const nap = () => inShop()?.sleep(!!emb);
  const fills = box => { const r = box.getBoundingClientRect(); return r.left <= 1 && r.top <= 1 && r.right >= innerWidth - 1 && r.bottom >= innerHeight - 1; };
  const seenAs = (me, on) => { me.frame.style.opacity = on && !me.hid ? '1' : '0'; me.room?.toggleAttribute?.('data-vv-shop', on); };
  async function stage(viewer, box, on = () => {}, place = '') {
    unstage();
    const hid = !!box.closest('[data-wdx-ahead]'), full = hid || fills(box), had = full ? takeEarly('person', place) : null;
    try { localStorage.setItem('vv-shop-place', place); } catch {  }
    if (!hid) wasOn('person');
    const ready = had?.dataset.ahead === 'ready', me = set = {viewer, on, place, frame: had || document.createElement('iframe'), up: false, seen: false, hid, timer: 0, box, room: full && box.closest('.wdx-stage')};
    sentPerson = viewer;
    me.frame.className = 'vv-sn-stage';
    me.frame.title = 'Vice Studio';
    me.frame.tabIndex = -1;
    me.frame.setAttribute('aria-hidden', 'true');
    me.frame.setAttribute('style', (full ? 'position:fixed;z-index:1;background:#0b0807;' : 'position:absolute;background:none;') + 'inset:0;width:100%;height:100%;border:0;pointer-events:none;color-scheme:dark;opacity:0');
    if (!had) try { const html = await pageOf('stage', 'person', false, place); if (set !== me) return; me.frame.srcdoc = html; } catch (e) { console.error('Vice Studio', e); if (set === me) stageGone(); return; }
    try { viewer.vvRest?.(true); me.held = true; } catch {  }
    let loads = had?.vvLoaded ? 1 : 0;
    me.frame.addEventListener('load', () => { if (set === me && loads++) awaited(me); });
    awaited(me);
    (me.wide = new ResizeObserver(() => { if (set === me && !me.hid && !me.settling && fills(box) !== full && box.isConnected && !emb) stage(viewer, box, on, me.place); })).observe(box);
    if (!had) { if (full) document.body.prepend(me.frame); else box.append(me.frame); return; }
    if (ready) { me.seen = true; me.frame.toggleAttribute('data-away', true); seenAs(me, true); hush(viewer); const t0 = performance.now(); viewer.vvAwaited = () => set === me && !me.up && performance.now() - t0 < 15000; }
    wake(had);
  }
  function awaited(me) {
    const was = me.up || me.seen;
    me.up = me.seen = false; seenAs(me, false);
    if (was) { if (!emb) unhush(me.viewer); me.on('loading'); }
    clearInterval(me.timer);
    let s = 0;
    me.timer = setInterval(() => { if (set !== me || me.up) clearInterval(me.timer); else if (!document.hidden && (me.viewer.vvReady?.() ?? true) && ++s >= STAGE_WAIT) stageGone(); }, 1000);
  }
  function staged() {
    const me = set;
    if (!me || me.up) return;
    clearInterval(me.timer); me.up = true; tried(0);
    seenAs(me, true);
    hush(me.viewer);
    nap();
    me.on('on');
  }
  function stageGone() { const me = set; if (!me) return; unstage(); me.on('failed'); }
  const stageSlow = () => { if (set?.up) set.on('slow'); };
  function unstage() {
    const me = set;
    if (!me) return;
    set = null; clearInterval(me.timer); me.wide?.disconnect(); me.room?.removeAttribute?.('data-vv-shop'); if (!(me.up && !emb && keep(me.frame, 'person', me.place))) { me.frame.remove(); next(); }
    if (me.up && emb && !emb.person) { emb.person = me.viewer; return; }
    if (!emb) unhush(me.viewer);
    if (me.held) try { me.viewer.vvRest?.(false); } catch {  }
  }
  const stageShot = async (box, w, h, o) => (await inShop()?.shot(box, w, h, o)) || null;
  const stagePlace = place => { const V = inShop(); if (V) { set.place = place; V.setPlace(place).catch(e => console.error('Vice Studio', e)); } };
  try { localStorage.removeItem('vv-studio-inplace'); } catch {  }

  let plain = false;
  const autoOff = () => { try { return /[?&]vsauto=0/.test(location.search) || localStorage.getItem('vv-studio-auto') === '0'; } catch { return false; } };
  function auto(viewer, tries = 0) {
    const host = viewer?.host;
    if (emb || plain || autoOff() || !host || viewer.software) return;
    if (!host.isConnected) { if (tries < 20) setTimeout(() => auto(viewer, tries + 1), 100); return; }
    if (!host.closest('.st-view')) return;
    sent = viewer;
    wasOn('car');
    embed('car').then(ok => { if (ok && emb) emb.auto = true; });
  }
  let chosen = false;
  document.addEventListener('click', e => {
    const open = e.target?.closest?.('[data-act="ge-open"], [data-act="st-enter"]');
    if (open) chosen = !!open.dataset.car;
    if (!e.target?.closest?.('[data-act="st-exit"]')) return;
    plain = false;
    if (emb?.auto) unembed();
  }, true);
  function leave() {
    const out = emb?.auto && document.querySelector('.st .st-top [data-act="st-exit"]');
    if (out) out.click(); else unembed();
  }
  function usePlain() { plain = true; unembed(); }

  function add(viewer) {
    watch(viewer);
    if (viewer?.software) import('./soft-view.js' + (globalThis.SGExtrasHost?.ttBody?.ver?.() || '')).then(m => m.lighter(viewer)).catch(e => console.error('3D view', e));
    auto(viewer);
    const host = viewer?.host;
    if (!host || host.querySelector(':scope > .vv-sn-btn')) return;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'vv-sn-btn';
    b.title = 'Open this in Vice Studio, here in this page: the garage showroom, light sweep, camera views, wallpapers and Photo mode (best in a recent Chrome or Edge)';
    b.setAttribute('style', style);
    if (host.closest('.wdx')) Object.assign(b.style, {top: '58px', left: 'auto', right: '10px'});
    b.innerHTML = '<b aria-hidden="true">✦</b><span>Vice Studio</span>';
    b.addEventListener('click', e => {
      e.stopPropagation();
      if (e.shiftKey || e.ctrlKey || e.metaKey) return void go(viewer, b);
      const kind = viewer.vehicle || typeof viewer.loadAssembly === 'function' ? 'car' : 'person';
      if (kind === 'car') sent = viewer; else sentPerson = viewer;
      embed(kind);
    });
    b.addEventListener('pointerdown', e => e.stopPropagation());
    host.append(b);
  }

  globalThis.SGExtras3D = {add, exportView, bridge, embed, unembed, leave, usePlain, stage, unstage, keeps, hidden, shown, ahead, shopReady, staged, stageGone, stageSlow, stageShot, stagePlace};
})();
