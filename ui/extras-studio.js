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
  async function embed(kind = 'car') {
    unembed();
    const me = emb = {frame: document.createElement('iframe'), focus: document.activeElement};
    try {
      const editing = kind === 'car' && document.querySelector('.st .st-view'), html = await pageOf('full', kind, !!editing, kind === 'person' && set?.viewer === sentPerson ? set.place : '');
      if (emb !== me) return false;
      me.frame.srcdoc = html;
    } catch (e) { console.error('Vice Studio', e); if (emb === me) emb = null; return false; }
    me.frame.className = 'vv-sn-frame';
    me.frame.title = 'Vice Studio';
    me.frame.setAttribute('style', 'position:fixed;inset:0;width:100%;height:100%;z-index:940;border:0;background:#07080c;color-scheme:dark');
    if (popUp()) onTop(me); else document.body.append(me.frame);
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
    was.frame.remove();
    if (was.over) { was.over.close(); was.over.remove(); }
    hushAll(false);
    if (set?.up && set.viewer === was.person) { try { was.person.vvRest?.(false); } catch {  } } else rest(was.person, false);
    nap();
    try { was.focus?.focus?.(); } catch {  }
  }

  let set = null;
  const STAGE_WAIT = 60;
  const inShop = () => { try { return (set?.up && set.frame.contentWindow.ViceStudio) || null; } catch { return null; } };
  const nap = () => inShop()?.sleep(!!emb);
  async function stage(viewer, box, on = () => {}, place = '') {
    unstage();
    const me = set = {viewer, on, place, frame: document.createElement('iframe'), up: false, timer: 0};
    sentPerson = viewer;
    me.frame.className = 'vv-sn-stage';
    me.frame.title = 'Vice Studio';
    me.frame.tabIndex = -1;
    me.frame.setAttribute('aria-hidden', 'true');
    me.frame.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;border:0;pointer-events:none;color-scheme:dark;background:none;opacity:0');
    try { const html = await pageOf('stage', 'person', false, place); if (set !== me) return; me.frame.srcdoc = html; } catch (e) { console.error('Vice Studio', e); if (set === me) stageGone(); return; }
    try { viewer.vvRest?.(true); me.held = true; } catch {  }
    let loads = 0;
    me.frame.addEventListener('load', () => { if (set === me && loads++) awaited(me); });
    awaited(me);
    box.append(me.frame);
  }
  function awaited(me) {
    const was = me.up;
    me.up = false; me.frame.style.opacity = '0';
    if (was) { if (!emb) unhush(me.viewer); me.on('loading'); }
    clearInterval(me.timer);
    let s = 0;
    me.timer = setInterval(() => { if (set !== me || me.up) clearInterval(me.timer); else if (!document.hidden && ++s >= STAGE_WAIT) stageGone(); }, 1000);
  }
  function staged() {
    const me = set;
    if (!me || me.up) return;
    clearInterval(me.timer); me.up = true;
    me.frame.style.opacity = '1';
    hush(me.viewer);
    nap();
    me.on('on');
  }
  function stageGone() { const me = set; if (!me) return; unstage(); me.on('failed'); }
  const stageSlow = () => { if (set?.up) set.on('slow'); };
  function unstage() {
    const me = set;
    if (!me) return;
    set = null; clearInterval(me.timer); me.frame.remove();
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
    if (emb || plain || autoOff() || !host) return;
    if (!host.isConnected) { if (tries < 20) setTimeout(() => auto(viewer, tries + 1), 100); return; }
    if (!host.closest('.st-view')) return;
    sent = viewer;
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

  globalThis.SGExtras3D = {add, exportView, bridge, embed, unembed, leave, usePlain, stage, unstage, staged, stageGone, stageSlow, stageShot, stagePlace};
})();
