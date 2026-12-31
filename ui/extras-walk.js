(() => {
  'use strict';
  const H = () => globalThis.SGExtrasHost, $ = (q, r = document) => r.querySelector(q);
  const T = t => H()?.T?.(t) ?? t;
  const saveNow = () => { const h = H(); return h?.S?.state ? h.slotOf(h.S.slot) : null; };

  const button = () => {
    const b = document.createElement('button'), ic = H().ic;
    b.type = 'button'; b.className = 'vw-go'; b.dataset.vwalk = '1';
    b.innerHTML = `<span class="vw-go-i" aria-hidden="true">${ic('car')}</span><span class="vw-go-t"><b></b><small></small></span>`;
    $('b', b).textContent = T('Walk your garage');
    $('small', b).textContent = T('All your cars in one 3D garage. Walk up to one and press it to edit it.');
    return b;
  };
  function place() {
    const h = H(), s = saveNow(), on = !!s && h.S.tab === 'garage' && (h.S.ga?.sub || 'mine') === 'mine' && h.view() === 'edit';
    const old = $('.vw-go');
    const G = on && h.S.garage?.[s.file];
    if (!G || G.failed || G.problem || !(G.vehicles || []).length) { old?.remove(); return; }
    const f = document.body.classList, over = f.contains('vm-on') && !f.contains('vm-wide') && !f.contains('vm-full') && innerWidth >= 1200;
    const at = over ? document.body : $('#panel .ga-own .section-head') || $('#panel .ga-mine-bar');
    if (!at) return;
    const b = old || button();
    b.classList.toggle('is-over', over);
    if (over) { if (b.parentElement !== at) at.append(b); } else if (b.previousElementSibling !== at) at.after(b);
  }
  let due = 0;
  const soon = () => { if (!due) due = requestAnimationFrame(() => { due = 0; try { place(); } catch (e) { console.error('Walk your garage', e); } }); };

  let now = null;
  const say = (me, title, text) => {
    const p = $('.vw-say', me.el);
    if (!p) return;
    p.hidden = !title;
    $('b', p).textContent = title ? T(title) : ''; $('span', p).textContent = text ? T(text) : '';
    p.classList.toggle('is-end', !!me.ended);
  };
  const webgl2 = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };

  async function open() {
    const h = H(), s = saveNow();
    if (now || !s) return false;
    const me = now = {focus: document.activeElement, walk: null, ended: false};
    const el = me.el = document.createElement('dialog');
    el.className = 'vw-layer';
    el.setAttribute('aria-label', T('Walk your garage'));
    el.tabIndex = -1;
    el.innerHTML = `<div class="vw-host"></div><p class="vw-say" role="status"><b></b><span></span></p><button type="button" class="vw-x">${h.ic('x')}<span></span></button>`;
    $('.vw-x span', el).textContent = T('Leave');
    $('.vw-x', el).addEventListener('click', close);
    document.body.append(el);
    document.documentElement.classList.add('vw-on');
    el.addEventListener('cancel', e => { e.preventDefault(); if (now === me && !me.walk?.back?.()) close(); });
    el.addEventListener('close', () => { if (now === me) close(); });
    el.showModal();
    addEventListener('keydown', key, true);
    el.focus({preventScroll: true});
    const end = (title, text) => { me.show?.stop(); me.ended = true; say(me, title, text); };
    const gone = (title, text) => { if (now !== me) return; me.walk = null; el.classList.remove('is-ready'); end(title, text); };
    try {
      if (!webgl2()) { end('No 3D here', 'This browser can’t draw it. Try a recent Chrome or Edge.'); return false; }
      const all = Promise.all([import('./walk/walk.js'), h.walkCars(s)]); all.catch(() => {});
      const mark = await import('./walk/show.js').catch(e => { console.warn('Walk your garage: loading screen', e); return null; });
      if (now !== me) return false;
      if (mark) { me.show = new mark.Show(el, {T}); me.show.say(T('Opening your garage…')); } else say(me, 'Opening your garage…', 'Reading your cars.');
      const [mod, got] = await all;
      if (now !== me) return false;
      if (got.why === 'garage') { end('Your garage can’t be read', 'Open the Garage page: it says why.'); return false; }
      if (got.why === 'models') { end('No 3D models yet', 'The list of 3D models didn’t load. Check your connection and try again.'); return false; }
      if (!got.cars.length) { end(got.left ? 'No 3D models for these cars' : 'No cars in this save yet', got.left ? 'None of your cars has a 3D model yet.' : 'Park a car in the game, save, and open the save here again.'); return false; }
      me.walk = await mod.open({host: $('.vw-host', el), cars: got.cars, left: got.left, T, show: me.show,
        onOpen: id => { if (now !== me) return; close(); h.walkEdit(id); },
        onLost: () => gone('The graphics card stopped responding', 'It ran out of memory. Close other 3D pages and try again.'),
        onNone: () => gone('The cars didn’t load', 'Check your connection and try again.')});
      if (now !== me) { me.walk?.close?.(); return false; }
      say(me, '');
      el.classList.add('is-ready');
      return true;
    } catch (e) {
      console.error('Walk your garage', e);
      if (now === me) end('The garage didn’t open', 'Close this and try again.');
      return false;
    }
  }

  function close() {
    const me = now;
    if (!me) return;
    now = null;
    removeEventListener('keydown', key, true);
    me.show?.stop();
    try { me.walk?.close?.(); } catch (e) { console.error('Walk your garage', e); }
    if (me.el.open) me.el.close();
    me.el.remove();
    document.documentElement.classList.remove('vw-on');
    try { me.focus?.isConnected ? me.focus.focus({preventScroll: true}) : $('.vw-go')?.focus({preventScroll: true}); } catch {  }
  }
  function key(e) {
    if (!now || e.ctrlKey || e.metaKey || e.altKey || /^(F\d+|Escape|Tab)$/.test(e.key)) return;
    if ((e.key === 'Enter' || e.key === ' ') && e.target?.closest?.('button, a, select')) return;
    e.preventDefault();
  }

  document.addEventListener('click', e => { if (e.target?.closest?.('[data-vwalk]')) { e.preventDefault(); e.stopPropagation(); open(); } }, true);
  const start = () => { new MutationObserver(soon).observe(document.body, {childList: true, subtree: true}); addEventListener('resize', soon); soon(); };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  globalThis.SGWalk = {open, close, get isOpen() { return !!now; }};
})();
