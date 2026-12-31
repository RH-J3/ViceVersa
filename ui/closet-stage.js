export const NAME = 'stage';

const lobes = (front, sky, side, back) => [{c: '#fff6ec', e: front, az: -44, el: 28, r: 17, n: 4, blur: 0.006, big: true}, {c: '#eef2ff', e: sky, az: 20, el: 80, r: 60, n: 3, blur: 0.03}, {c: '#f3efff', e: side, az: 44, el: 14, r: 34, n: 2, blur: 0.024},
  {c: '#cfe0ff', e: back, az: 160, el: 34, r: 13, n: 2, blur: 0.012}, {c: '#ffbd80', e: back, az: -157, el: 32, r: 11, n: 2, blur: 0.012}, {c: '#c9a58a', e: 0.12, az: 0, el: -62, r: 30, n: 1, blur: 0.03}];
export const LIGHT = Object.freeze({
  body: {lobes: lobes(3.5, 0.55, 0.95, 2.4)},
  head: {exposure: 1.12, lobes: lobes(2.3, 0.5, 1.05, 2.1)},
  headDark: {exposure: 1.12, lobes: lobes(2.3, 0.7, 1.05, 3)},
});
export const VIEW = Object.freeze({
  body: {on: 'body', fit: 1.86, az: -24, el: 3, fov: 30},
  card: {on: 'body', fit: 1.5, up: 0.26, az: -24, el: 2, fov: 15},
  head: {on: 'head', fit: 0.42, az: -16, el: 2, fov: 18},
  hero: {on: 'head', fit: 0.5, up: -0.055, az: -16, el: 2, fov: 18},
});
const query = () => { try { return new URL(import.meta.url).search; } catch { return ''; } };

export const warm = () => { const v = query(); return Promise.all(['bus', 'store', 'viewer', 'lighting', 'avatar-stream', 'viewer-look', 'viewer-hair', 'viewer-live', 'viewer-lamps', 'viewer-film', 'viewer-cloth', 'viewer-coat', 'viewer-still', 'viewer-camera', 'viewer-idle', 'viewer-stances', 'viewer-npc', 'viewer-dress', 'viewer-style', 'viewer-fit', 'viewer-brow', 'viewer-muscle', 'viewer-tattoo', 'den'].map(n => import(`./wardrobe/${n}.js${v}`))).catch(() => {}); };
export async function open(root, host, {who = 'lucia', light = 'body', lent = {}, rush = false, idle = false, drawn = null} = {}) {
  const v = query(), abort = new AbortController();
  const [Bus, Store, Viewer, Lighting] = await Promise.all(['bus', 'store', 'viewer', 'lighting'].map(n => import(`./wardrobe/${n}.js${v}`)));
  const ctx = {
    root, host, signal: abort.signal, rush: () => rush, rig: {...Lighting.RIGS.den, ...LIGHT[light]},
    t: (s, ...a) => String(host.T?.(s) ?? s).replace(/\{(\d+)\}/g, (m, i) => a[i] ?? m),
    esc: host.esc,
    css(name) {
      if (document.querySelector(`link[data-wdx-css="${name}"]`)) return;
      document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="${new URL('wardrobe/' + name, import.meta.url).pathname + v}" data-wdx-css="${name}">`);
    },
    announce() {}, layout: () => 'desktop',
    prefs: {get: (k, d = null) => (k === 'idle' && !idle ? false : d), set() {}},
    drawn,
  };
  ctx.bus = (Bus.create || (() => Bus))(ctx);
  ctx.store = Store.create({bus: ctx.bus, session: null, initial: {who, file: '', quality: host.quality?.() || 'web'}});
  ctx.store.set({lighting: {mood: 'den', backdrop: 'den', colour: Lighting.RIGS.den.tint, lights: []}});
  const viewer = ctx.viewer = Viewer.create(ctx);
  const lighting = ctx.lighting = Lighting.create(ctx);
  root.classList.add('wdx');
  viewer.mount(root);
  const lentOnce = new Set();
  let closed = false;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const placed = () => lighting.den() !== 'loading';
  const settled = () => { const s = viewer.stats(); return !!s.char && !s.making && !s.loading.length && !s.covering && s.dressed; };
  const full = () => { const s = viewer.stats(); return settled() && placed() && s.hd.done >= s.hd.total && !(s.queue?.running || s.queue?.queued); };
  async function until(test, ms, signal) {
    for (const t0 = performance.now(); performance.now() - t0 < ms;) {
      if (closed || signal?.aborted) return false;
      if (test()) { await sleep(rush ? 30 : 90); if (!closed && test()) return true; }
      await sleep(rush ? 25 : 120);
    }
    return false;
  }
  return {
    viewer, bus: ctx.bus, lighting,
    get who() { return viewer.stats().char || ''; },
    rush(on) { rush = !!on; },
    files: ids => viewer.files(ids),
    relight(name) { if (LIGHT[name] && name !== light) { light = name; ctx.rig = {...Lighting.RIGS.den, ...LIGHT[name]}; ctx.bus.emit('quality:change', {}); } },
    async wear(w, ids, dye = null) {
      if (!host.models3d?.()) host.loadModels3d?.();
      await until(() => { const m = host.models3d?.(); return m?.manifest || m?.failed || m?.error; }, 30000);
      if (closed) return;
      if (!viewer.asNow(w)) await viewer.setCharacter(w);
      if (!lentOnce.has(w)) { lentOnce.add(w); await viewer.lend(w, lent[w]); }
      if (closed) return;
      viewer.dye(dye || {});
      await host.needPieces?.(w, ids);
      if (closed) return;
      await viewer.dress([...new Set(ids)].map(id => ({id})));
    },
    dressed: (ms = 20000, signal) => until(settled, ms, signal),
    placed: (ms = 6000) => until(() => settled() && placed(), ms),
    get full() { return full(); },
    ready: (ms = 45000, signal) => until(full, ms, signal),
    frame: (o, opts) => viewer.frame(o, opts),
    spin(on) { ctx.store.set({camera: {...ctx.store.get().camera, turntable: !!on}}); },
    async shot(o, w, h, back = null) {
      if (closed) return null;
      viewer.frame(o, {instant: true});
      const png = await viewer.renderTo(w, h, {scale: 1.5});
      viewer.frame(back || o, {instant: true});
      if (!png) return null;
      const url = URL.createObjectURL(png);
      try {
        const img = new Image(); img.src = url; await img.decode();
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        return await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
      } catch { return null; } finally { URL.revokeObjectURL(url); }
    },
    dispose() {
      if (closed) return;
      closed = true; abort.abort();
      for (const m of [lighting, viewer, ctx.store]) { try { m.dispose(); } catch {  } }
      root.classList.remove('wdx');
    },
  };
}
