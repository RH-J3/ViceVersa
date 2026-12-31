// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
'use strict';
(() => {
  const HEX8 = /^[0-9a-f]{8}$/;
  const MAX = 20000;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  function joaat(t) {
    let h = 0;
    for (const c of new TextEncoder().encode(String(t).toLowerCase())) { h = (h + c) >>> 0; h = (h + (h << 10)) >>> 0; h = (h ^ (h >>> 6)) >>> 0; }
    h = (h + (h << 3)) >>> 0; h = (h ^ (h >>> 11)) >>> 0; h = (h + (h << 15)) >>> 0;
    return h.toString(16).padStart(8, '0');
  }
  function key(model) {
    const s = String(model ?? '').trim().toLowerCase();
    if (!s || s.length > 120) return '';
    const h = s.replace(/^0x/, '');
    if (HEX8.test(h)) return h;
    return /^[a-z0-9_.-]+$/.test(s) ? joaat(s) : '';
  }
  function faces(manifest) {
    const out = new Set();
    const f = String(manifest?.format || '');
    if (!manifest || typeof manifest !== 'object' || !(f.startsWith('save-garage-thumbs/') || f.startsWith('save-garage-npc-thumbs/'))) return out;
    const list = f.startsWith('save-garage-npc-thumbs/') ? (Array.isArray(manifest.items) ? manifest.items : [])
      : Array.isArray(manifest.items?.npc) ? manifest.items.npc : Array.isArray(manifest.npc) ? manifest.npc : [];
    for (const x of list.slice(0, MAX)) {
      const h = typeof x === 'string' ? x.trim().toLowerCase().replace(/^0x/, '') : '';
      if (HEX8.test(h)) out.add(h);
    }
    return out;
  }
  const failed = new Map(), AGAIN = 60000, TRIES = 3;
  let shown = 0;
  const held = href => { const f = failed.get(href); return !!f && (f.n >= TRIES || Date.now() - f.at < AGAIN); };
  const blocked = () => !shown && failed.size >= 3;
  function url(model, set, base) {
    const k = key(model);
    if (!k || !set?.has?.(k) || !base) return '';
    try {
      const b = new URL(base), u = new URL(`thumbs/npc/${k}.webp`, b);
      if (u.origin !== b.origin || !/^https?:$/.test(u.protocol) || held(u.href)) return '';
      return u.href;
    } catch { return ''; }
  }
  function html({name, url: src, fallback, label = 'Face preview', cls = ''} = {}) {
    const n = String(name ?? '').trim() || '?';
    const fb = fallback || `<span class="npcf-ini" aria-hidden="true">${esc(n.charAt(0).toUpperCase())}</span>`;
    if (!src) return fb;
    return `<button type="button" class="npcf${cls ? ' ' + esc(cls) : ''}" data-npcf aria-expanded="false" aria-label="${esc(`${label}: ${n}`)}" data-no-i18n>${fb}`
      + `<img class="npcf-img" src="${esc(src)}" alt="${esc(n)}" width="96" height="96" loading="lazy" decoding="async" data-npcf-img>`
      + `<span class="npcf-big" aria-hidden="true"><img src="${esc(src)}" alt="" width="256" height="256" loading="lazy" decoding="async" data-npcf-img>`
      + `<span class="npcf-big-n">${esc(n)}</span></span></button>`;
  }
  function install(doc) {
    if (!doc || doc.__sgNpcFaces) return false;
    doc.__sgNpcFaces = true;
    const all = () => [...doc.querySelectorAll('[data-npcf]')];
    const shut = keep => { for (const b of all()) if (b !== keep && b.getAttribute('aria-expanded') === 'true') b.setAttribute('aria-expanded', 'false'); };
    const reset = b => { b.removeAttribute('data-npcf-hide'); b.setAttribute('aria-expanded', 'false'); };
    doc.addEventListener('load', e => { const t = e.target; if (t?.matches?.('.npcf-img')) { t.classList.add('is-in'); shown++; } }, true);
    doc.addEventListener('error', e => {
      const t = e.target;
      if (!t?.matches?.('img[data-npcf-img]')) return;
      if (t.src) failed.set(t.src, {at: Date.now(), n: (failed.get(t.src)?.n || 0) + 1});
      const b = t.closest('[data-npcf]'), fb = b?.firstElementChild;
      if (b && fb && fb !== t) {
        const had = doc.activeElement === b, row = b.parentElement;
        b.replaceWith(fb);
        if (had) row?.querySelector('button:not([disabled]), a[href], input')?.focus?.();
      } else t.remove();
    }, true);
    doc.addEventListener('click', e => {
      const b = e.target?.closest?.('[data-npcf]');
      shut(b);
      if (!b) return;
      const open = b.getAttribute('aria-expanded') !== 'true' || b.hasAttribute('data-npcf-hide');
      b.removeAttribute('data-npcf-hide');
      b.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    doc.addEventListener('focusout', e => { if (e.target?.matches?.('[data-npcf]')) reset(e.target); });
    doc.addEventListener('mouseout', e => { const b = e.target?.closest?.('[data-npcf]'); if (b && !b.contains(e.relatedTarget)) b.removeAttribute('data-npcf-hide'); });
    doc.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      const a = doc.activeElement, shown = all().filter(b => !b.hasAttribute('data-npcf-hide')
        && (b.getAttribute('aria-expanded') === 'true' || b === a || b.matches(':hover')));
      if (!shown.length) return;
      e.preventDefault();
      for (const b of shown) { b.setAttribute('aria-expanded', 'false'); b.setAttribute('data-npcf-hide', ''); }
    }, true);
    return true;
  }

  const api = {joaat, key, faces, url, html, install, failed, blocked};
  if (typeof window !== 'undefined') { window.SGNpcFaces = api; if (typeof document !== 'undefined') install(document); }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
