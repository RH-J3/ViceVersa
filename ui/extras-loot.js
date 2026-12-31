(() => {
  'use strict';
  const H = () => globalThis.SGExtrasHost;
  const MAX = 99;
  const R = {file: ''};
  const nf = new Intl.NumberFormat('en-US'), usd = n => '$' + nf.format(n);
  const T = s => (H().T || (x => x))(s);
  const box = () => H().S.state?.xboxCloudSession ? 'Xbox' : 'PS5';
  const copy = x => JSON.parse(JSON.stringify(x));

  const plain = v => (v.trunk?.slots || []).map(sl => ({slotIndex: sl.slotIndex ?? 0, item: sl.item, qty: sl.qty || 1,
    contents: (sl.contents || []).map(c => ({item: c.item, qty: c.qty || 1}))}));
  const now = (g, v) => Array.isArray(g.trunks?.[v.guid]?.slots) ? g.trunks[v.guid].slots : plain(v);
  const goes = (g, v) => !!(v.spotId && (g.remove?.[v.spotId] || g.replace?.[v.spotId] || Object.values(g.shared || {}).some(x => x.replace === v.spotId)))
    || Object.values(g.remove || {}).some(x => x?.ident && x.ident === v.key);

  function bagOf(G, sl) {
    const cat = G.trunkCatalog || {}, bag = (cat.bags || []).find(b => b.id === sl.item);
    if (!bag) return null;
    const rows = sl.contents.map(c => ({c, info: (cat.commodities || []).find(x => x.id === c.item)}));
    const one = rows.length === 1 && rows[0].info && sl.qty === 1 ? rows[0] : null;
    return {bag, rows, can: !!one && one.c.qty >= 1 && one.c.qty < MAX,
      worth: rows.reduce((n, r) => n + (r.info?.unitValue || 0) * r.c.qty, 0), unknown: rows.some(r => !r.info?.unitValue),
      gain: one && one.c.qty < MAX ? (one.info.unitValue || 0) * (MAX - one.c.qty) : 0};
  }
  function cars(G, g) {
    return (G.vehicles || []).filter(v => v.guid && (v.trunk?.slots || []).length).map(v => {
      const bags = now(g, v).map(sl => ({sl, b: bagOf(G, sl)})).filter(x => x.b);
      return {v, out: goes(g, v), bags, worth: bags.reduce((n, x) => n + x.b.worth, 0), gain: bags.reduce((n, x) => n + (x.b.can ? x.b.gain : 0), 0),
        can: bags.filter(x => x.b.can).length, unknown: bags.some(x => x.b.unknown && x.b.rows.length)};
    }).filter(c => c.bags.length).sort((a, b) => b.worth - a.worth || b.bags.length - a.bags.length);
  }
  function raised(g, v) {
    const t = g.trunks?.[v.guid];
    if (!Array.isArray(t?.slots)) return [];
    const was = plain(v);
    return t.slots.filter(sl => { const o = was.find(x => x.slotIndex === sl.slotIndex && x.item === sl.item);
      return o && sl.contents.length === 1 && o.contents.length === 1 && o.contents[0].item === sl.contents[0].item && sl.contents[0].qty === MAX && o.contents[0].qty < MAX; });
  }
  function fill(G, g, v) {
    const slots = copy(now(g, v));
    let n = 0;
    for (const sl of slots) if (bagOf(G, sl)?.can) { sl.contents[0].qty = MAX; n++; }
    if (n) g.trunks[v.guid] = {...(g.trunks[v.guid] || {guid: v.guid, size: v.trunk.size}), slots};
    return n;
  }
  function back(g, v) {
    const was = plain(v);
    for (const sl of raised(g, v)) sl.contents[0].qty = was.find(x => x.slotIndex === sl.slotIndex).contents[0].qty;
    const t = g.trunks[v.guid];
    if (t && t.size === v.trunk.size && JSON.stringify(t.slots) === JSON.stringify(was)) delete g.trunks[v.guid];
  }

  function carRow(h, G, g, c) {
    const esc = h.esc, v = c.v, r = raised(g, v).length;
    const loot = {};
    for (const x of c.bags) {
      if (!x.b.rows.length) (loot['Empty bag'] ||= []).push('');
      for (const y of x.b.rows) (loot[y.info?.label || 'Unknown loot'] ||= []).push(y.c.qty);
    }
    const lines = Object.entries(loot).map(([n, q]) => `<li><span>${esc(T(n))}</span> <span data-no-i18n>${q[0] === '' ? `×${q.length}` : q.map(x => `${nf.format(x)}/${MAX}`).join(', ')}</span></li>`).join('');
    const where = (G.spots || []).find(s => s.id === v.spotId)?.label || '';
    const place = where ? `<span data-no-i18n>${esc(where)}</span>` : esc(T({storage: 'In storage', impound: 'Impounded', garage: 'In a garage'}[v.where] || 'Out in the game'));
    const acts = c.out ? '<span class="rx-tag rx-warn">This car leaves with your changes</span>'
      : `${c.can ? `<button type="button" class="btn small" data-vlt="fill" data-k="${esc(v.guid)}">Fill ${c.can === 1 ? '1 bag' : `${c.can} bags`}</button>` : ''}${r ? `<span class="rx-tag rx-ok">In your changes</span><button type="button" class="btn small quiet" data-vlt="back" data-k="${esc(v.guid)}">Undo</button>` : ''}`;
    return `<li class="vv-sh"><div><b data-no-i18n>${esc(v.appName ? `${v.appName} (${v.label})` : v.label)}</b><small>${place}${v.plate ? ` · <span data-no-i18n>${esc(v.plate.trim())}</span>` : ''}</small><ul class="vv-lt-bags" role="list">${lines}</ul></div>
      <div class="vv-rs-acts"><b class="vv-lt-worth" data-no-i18n>${c.worth ? usd(c.worth) + (c.unknown ? '+' : '') : '?'}</b>${acts}</div></li>`;
  }

  function html(s) {
    const h = H(), G = h.S.garage[s.file];
    R.file = s.file;
    const head = `<section class="panel rx-card vv-rs"><div class="rx-h"><h3>Loot finder</h3><span class="risk caution">${h.sign('caution')}Filling bags isn’t tested on a console yet</span></div>
      <p class="detail">Which car holds which stash bags, and what a fence pays for them. Fill tops a bag up with the loot it already holds.</p>`;
    if (!G) {
      h.api('/api/garage?file=' + encodeURIComponent(s.file)).then(r => { h.S.garage[s.file] = r; h.redraw(); }, e => { h.S.garage[s.file] = {failed: e.code || 'request_failed'}; h.redraw(); });
      return head + '<p class="detail">Reading your garage…</p></section>';
    }
    if (G.failed || G.problem) return head + '<p class="detail">This save’s garage can’t be read yet.</p></section>';
    const g = h.gaDraft(s.file), list = cars(G, g);
    if (!list.length) return head + '<p class="detail">No car in this save has a stash bag in its trunk. To put full bags in yourself, open Trunks.</p></section>';
    const stay = list.filter(c => !c.out), can = stay.reduce((n, c) => n + c.can, 0), any = stay.some(c => raised(g, c.v).length);
    const total = list.reduce((n, c) => n + c.worth, 0), bags = list.reduce((n, c) => n + c.bags.length, 0), gain = stay.reduce((n, c) => n + c.gain, 0);
    return head + `<div class="vv-gg-sum"><div><b>${nf.format(bags)}</b><span>stash bag${bags === 1 ? '' : 's'}</span></div><div><b>${nf.format(list.length)}</b><span>${list.length === 1 ? 'car' : 'cars'} with loot</span></div><div><b data-no-i18n>${usd(total)}</b><span>worth at a fence</span></div>${gain ? `<div><b data-no-i18n>${usd(total + gain)}</b><span>worth when full</span></div>` : ''}</div>
      ${can || any ? `<div class="row">${can ? `<button type="button" class="btn primary" data-vlt="all">Fill every half-empty bag (${can})</button>` : ''}${any ? '<button type="button" class="btn quiet" data-vlt="none">Undo all</button>' : ''}</div>` : ''}
      ${any ? '<div class="callout"><strong>Next:</strong> ' + (h.allSaved?.() ? '' : 'press <b>Save edits to this save</b>, then ') + '<b>Send to ' + box() + '</b>.</div>' : ''}
      <ul class="rx-list rx-all vv-rs-list" role="list">${list.map(c => carRow(h, G, g, c)).join('')}</ul>
      <p class="detail vv-cc-foot">Only the Marked Bills T5 and cocaine prices are confirmed in the game. The others are estimates, and loot with no known price counts as nothing here (the + means some is in there). Full means ${MAX}, the most the Trunks page writes. A bag with several kinds of loot is left as it is.</p></section>`;
  }

  document.addEventListener('click', e => {
    const b = e.target.closest?.('button[data-vlt]');
    if (!b || !H()) return;
    const h = H(), G = h.S.garage[R.file], a = b.dataset.vlt;
    if (!G?.vehicles) return;
    const g = h.gaDraft(R.file), list = cars(G, g).filter(c => !c.out && (a === 'all' || a === 'none' || c.v.guid === b.dataset.k));
    const n = list.reduce((m, c) => { if (a === 'fill' || a === 'all') return m + fill(G, g, c.v); if (g.trunks?.[c.v.guid]) back(g, c.v); return m; }, 0);
    h.gaTidy?.(R.file);
    if (n) h.toast(T(n === 1 ? '1 bag filled. Save, then Send to Xbox.' : `${n} bags filled. Save, then Send to Xbox.`).replace('Xbox', box()), 'ok');
    h.redraw();
  });
  globalThis.SGExtrasLoot = {html, cars, fill, back};
})();
