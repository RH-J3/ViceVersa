(() => {
  'use strict';
  const H = () => globalThis.SGExtrasHost;
  const R = {file: '', G: null, v: null, err: '', busy: false, open: '', to: '', arm: '', msg: ''};
  const nf = new Intl.NumberFormat('en-US');
  const T = s => (H().T || (x => x))(s);
  const box = () => H().S.state?.xboxCloudSession ? 'Xbox' : 'PS5';
  const WHY = {share_not_parked: 'It isn’t parked in a garage.', read_only: 'It is parked at a safehouse, or in a spot Vice Versa can only read.',
    share_edition_car: 'Edition cars can’t be kept.', vehicle_active: 'The game is using this car right now. Park it, switch to another car and save again.',
    model_held_back: 'This model is blocked.', share_no_record: 'The save has no parts record for it.', no_record: 'The save has no parts record for it.',
    record_shared: 'It shares its record with another car.', share_unsupported: 'Its record has a layout that can’t be copied.'};
  const ERR = {shelf_unreadable: 'The shelf file on this computer can’t be read, so nothing was changed in it. It is car-shelf.json in the data folder.',
    shelf_full: 'The shelf is full.', shelf_write: 'The shelf couldn’t be written on this computer. Is the drive full?',
    garage_layout: 'This save’s garage can’t be read yet.', stale_item: 'That car isn’t there any more.'};
  const say = c => T(ERR[c] || WHY[c] || (H().carSays ? H().carSays(c) : c));
  const when = t => { try { return new Date(t * 1000).toLocaleDateString(H().dateLang?.() || [], {month: 'short', day: 'numeric'}); } catch { return ''; } };
  const title = c => c.appName ? `${c.appName} (${c.label})` : c.label;
  const {PER_CAR, dropPicks} = globalThis.SGExtrasCars;

  const inDraft = (g, c) => { const w = JSON.stringify(c.car); return Object.values(g.shared || {}).find(x => JSON.stringify(x.car) === w); };
  const leaving = (g, p) => !!(g.remove?.[p.spot] || g.replace?.[p.spot] || Object.values(g.shared || {}).some(x => x.replace === p.spot));
  const touched = (g, p) => PER_CAR.some(k => g[k]?.[p.key] !== undefined) || (g.moves || []).some(m => m.key === p.key || m.to === p.spot);
  const freeSpot = g => globalThis.SGExtrasCars.freeSpot(g, {free: R.v.freeSpots, room: R.v.room, leaving: R.v.parked.filter(p => g.remove?.[p.spot]).map(p => p.spot)});
  const swappable = g => R.v.parked.filter(p => p.id && !leaving(g, p));
  const bagsText = n => T(n === 1 ? '1 bag in its trunk is lost' : `${n} bags in its trunk are lost`);
  const lost = p => [p.bags ? bagsText(p.bags) : '', p.drive ? T('its changed drive isn’t kept') : '', p.owner ? T('it is no longer registered to one character') : ''].filter(Boolean).join(', ');

  function shelfRow(h, g, c) {
    const esc = h.esc, at = inDraft(g, c), open = R.open === c.id;
    const tags = (c.one ? '<span class="rx-tag rx-warn">Standout: don’t sell it</span>' : '') + (c.here ? '<span class="rx-tag rx-ok">In your garage now</span>' : '');
    let pick = '';
    if (open && !at) {
      const free = freeSpot(g), cars = swappable(g);
      const opts = [free ? ['free', T('A free garage spot')] : null, ...cars.map(p => [p.key, `${T('Swap with')} ${title(p)}${p.place ? `, ${p.place}` : ''}`])].filter(Boolean);
      if (!opts.some(o => o[0] === R.to)) R.to = opts[0]?.[0] || '';
      const p = cars.find(x => x.key === R.to), gone = p ? lost(p) : '';
      pick = opts.length ? `<div class="row vv-rs-pick vv-sh-pick"><label for="vv-sh-to"><b>Where?</b></label><select id="vv-sh-to" data-vsh="to" data-no-i18n>${opts.map(([k, t]) => `<option value="${esc(k)}"${k === R.to ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>
          <button type="button" class="btn small primary" data-vsh="put" data-k="${esc(c.id)}" ${R.busy ? 'disabled' : ''}>${p ? 'Swap them' : 'Put it there'}</button></div>
          ${p ? `<p class="detail">${esc(T('The other car goes on the shelf first.'))}${gone ? ` <b>${esc(`${T('Not kept:')} ${gone}.`)}</b>` : ''}${touched(g, p) ? ` ${esc(T('Its unsaved changes are dropped.'))}` : ''}</p>` : ''}`
        : '<p class="detail">No free garage spot, and no parked car that can make room.</p>';
    }
    const acts = at ? `<span class="rx-tag rx-ok">In your changes</span><button type="button" class="btn small quiet" data-vsh="undo" data-k="${esc(c.id)}">Undo</button>`
      : `<button type="button" class="btn small primary" data-vsh="open" data-k="${esc(c.id)}" aria-expanded="${open}">${open ? 'Close' : c.here ? 'Add another copy' : 'Put in a garage'}</button>
        <button type="button" class="btn small quiet" data-vsh="drop" data-k="${esc(c.id)}" ${R.busy ? 'disabled' : ''}>${R.arm === 'drop:' + c.id ? 'Press again to delete it for good' : 'Delete'}</button>`;
    return `<li class="vv-sh"><div><b data-no-i18n>${esc(title(c))}</b><small><span data-no-i18n>${esc([c.plate, when(c.at)].filter(Boolean).join(' · '))}</span> ${tags}</small></div><div class="vv-rs-acts">${acts}</div>${pick ? `<div class="vv-sh-more">${pick}</div>` : ''}</li>`;
  }

  function parkedRow(h, g, p) {
    const esc = h.esc, out = !!g.remove?.[p.spot], gone = lost(p);
    const tags = (p.one ? '<span class="rx-tag rx-warn">Standout: don’t sell it</span>' : '') + (p.kept ? '<span class="rx-tag rx-ok">On the shelf</span>' : '');
    const armed = R.arm === 'away:' + p.key;
    const acts = out ? `<span class="rx-tag rx-warn">Leaves the garage</span><button type="button" class="btn small quiet" data-vsh="stay" data-k="${esc(p.key)}">Undo</button>`
      : leaving(g, p) ? '<span class="rx-tag rx-warn">Swapped out</span>'
        : !p.id ? '' : `${p.kept ? '' : `<button type="button" class="btn small" data-vsh="keep" data-k="${esc(p.key)}" ${R.busy ? 'disabled' : ''}>Keep a copy</button>`}
          <button type="button" class="btn small quiet" data-vsh="away" data-k="${esc(p.key)}" ${R.busy ? 'disabled' : ''}>${armed ? 'Press again to go on' : p.kept ? 'Free its spot' : 'Keep it and free its spot'}</button>`;
    return `<li class="vv-sh"><div><b data-no-i18n>${esc(title(p))}</b><small><span data-no-i18n>${esc([p.plate, p.place].filter(Boolean).join(' · '))}</span> ${tags}</small>
      ${p.id ? '' : `<small>${esc(say(p.why))}</small>`}${armed && gone ? `<small><b>${esc(`${T('Not kept:')} ${gone}.`)}</b></small>` : ''}</div><div class="vv-rs-acts">${acts}</div></li>`;
  }

  function html(s) {
    const h = H(), G = h.S.garage[s.file];
    if (R.file !== s.file || (G && R.G && G !== R.G)) Object.assign(R, {file: s.file, G, v: null, err: '', open: '', arm: '', msg: ''});
    if (G && !R.G) R.G = G;
    const head = `<section class="panel rx-card vv-rs"><div class="rx-h"><h3>Car shelf</h3><span class="risk caution">${h.sign('caution')}Experimental, not tested on a console yet</span></div>
      <p class="detail">Keep more cars than your garages hold on this computer, and swap one in when you want it. A car you swap out goes on the shelf first, so its build is kept.</p>`;
    if (R.err) return head + `<div class="callout danger">${h.esc(say(R.err))}</div><div class="row"><button type="button" class="btn small" data-vsh="again">Try again</button></div></section>`;
    if (!R.v) { if (!R.busy) ask({do: 'view'}); return head + '<p class="detail">Reading your cars…</p></section>'; }
    const g = h.gaDraft(s.file), v = R.v, can = v.parked.filter(p => p.id && !p.kept);
    const changes = v.cars.some(c => inDraft(g, c)) || v.parked.some(p => g.remove?.[p.spot]);
    return head + `<div class="vv-gg-sum"><div><b>${nf.format(v.cars.length)}</b><span>on the shelf</span></div><div><b>${nf.format(v.parked.length)}</b><span>parked in this save</span></div><div><b>${nf.format(v.freeSpots.length)}</b><span>free garage spot${v.freeSpots.length === 1 ? '' : 's'}</span></div></div>
      ${R.msg ? `<p class="detail" role="status">${h.esc(R.msg)}</p>` : ''}
      ${changes ? '<div class="callout"><strong>Next:</strong> ' + (h.allSaved?.() ? '' : 'press <b>Save edits to this save</b>, then ') + '<b>Send to ' + box() + '</b>. Load the save in the game and check the car in your garage.</div>' : ''}
      <h4>On the shelf</h4>${v.cars.length ? `<ul class="rx-list rx-all vv-rs-list" role="list">${v.cars.map(c => shelfRow(h, g, c)).join('')}</ul>` : '<p class="detail">Nothing on the shelf yet. Keep a car from the list below.</p>'}
      <h4>Parked in this save</h4>${can.length > 1 ? `<div class="row"><button type="button" class="btn" data-vsh="all" ${R.busy ? 'disabled' : ''}>Keep a copy of all ${can.length}</button></div>` : ''}
      ${v.parked.length ? `<ul class="rx-list rx-all vv-rs-list" role="list">${v.parked.map(p => parkedRow(h, g, p)).join('')}</ul>` : '<p class="detail">No car is parked in a garage in this save.</p>'}
      <p class="detail vv-cc-foot">A shelf car keeps its parts, paint, plate, name, upgrades and changed drive. What is in the trunk, a tracker and who it is registered to are not kept. Cars are kept as they are in the save you opened, without changes you haven’t saved. The shelf is on this computer only, and every save can use it.</p></section>`;
  }

  async function ask(body) {
    const h = H(), file = R.file;
    R.busy = true;
    let r;
    try { r = await h.api('/api/extras/shelf', {file, ...body}); } catch (e) { r = {refused: e.code || e.message || 'request_failed'}; }
    R.busy = false;
    if (R.file !== file) return 'stale_item';
    if (r.refused) { if (!R.v) { R.err = r.refused; h.redraw(); } return r.refused; }
    R.v = r; R.err = ''; h.redraw();
    return '';
  }

  const tidy = h => { const G = h.S.garage[R.file]; if (G?.vehicles && !G.problem) h.gaTidy?.(R.file); };

  async function put(c) {
    const h = H(), g = h.gaDraft(R.file), to = R.v.parked.find(x => x.key === R.to), spot = to ? '' : freeSpot(g);
    const p = to || (spot && R.v.parked.find(x => x.spot === spot));
    if (!p && !spot) return T('No free garage spot, and no parked car that can make room.');
    if (p) { const no = p.kept || !p.id ? '' : await ask({do: 'keep', keys: [p.key]}); if (no) return say(no); }
    let r;
    try { r = await h.api('/api/garage/import', {file: R.file, car: c.car, target: p ? {replace: p.spot} : {spot}}); } catch (e) { r = {refused: e.code || 'request_failed'}; }
    const t = r.refused ? r : (r.cars?.[0]?.trial || {refused: r.cars?.[0]?.refused || 'request_failed'});
    if (t.refused) return `${T('This car can’t go in:')} ${say(t.refused)}`;
    if (p) { delete g.remove[p.spot]; delete g.replace[p.spot]; dropPicks(g, p.key, p.guid); }
    const uid = String(++g.seq);
    g.shared[uid] = {car: c.car, ...(p ? {replace: p.spot} : {spot}), uid, label: c.label, replaceLabel: p ? p.label : '', appName: c.appName || ''};
    R.open = '';
    tidy(h);
    return '';
  }
  async function away(p) {
    const h = H(), g = h.gaDraft(R.file);
    if (R.v.vehicles - Object.keys(g.remove || {}).length <= 1) return T('Leave at least one car in the save.');
    const no = p.kept ? '' : await ask({do: 'keep', keys: [p.key]});
    if (no) return say(no);
    dropPicks(g, p.key, p.guid); delete g.replace[p.spot];
    g.remove[p.spot] = {spot: p.spot, ident: p.key, model: p.model, label: p.label};
    tidy(h);
    return '';
  }

  document.addEventListener('change', e => {
    const el = e.target.closest?.('[data-vsh="to"]');
    if (!el || !H()) return;
    R.to = el.value; H().redraw();
  });
  document.addEventListener('click', async e => {
    const b = e.target.closest?.('button[data-vsh]');
    if (!b || !H() || R.busy) return;
    const h = H(), a = b.dataset.vsh, k = b.dataset.k;
    if (a === 'again') { R.err = ''; h.redraw(); return; }
    if (!R.v) return;
    const g = h.gaDraft(R.file), c = R.v.cars.find(x => x.id === k), p = R.v.parked.find(x => x.key === k), was = R.arm;
    let no = '', done = '';
    R.arm = ''; R.msg = '';
    if (a === 'open' && c) { R.open = R.open === k ? '' : k; h.redraw(); return; }
    if (a === 'drop' && c) {
      if (was !== 'drop:' + k) { R.arm = 'drop:' + k; h.redraw(); return; }
      no = await ask({do: 'drop', id: k}); if (no) no = say(no); else done = T('Deleted from the shelf.');
    } else if (a === 'undo' && c) { const x = inDraft(g, c); if (x) delete g.shared[x.uid]; }
    else if (a === 'stay' && p) delete g.remove[p.spot];
    else if (a === 'keep' && p) { no = await ask({do: 'keep', keys: [p.key]}); if (no) no = say(no); else done = T('On the shelf.'); }
    else if (a === 'all') { no = await ask({do: 'keep', keys: R.v.parked.filter(x => x.id && !x.kept).map(x => x.key)}); if (no) no = say(no); else done = T('They are all on the shelf.'); }
    else if (a === 'put' && c) { R.busy = true; h.redraw(); R.busy = false; no = await put(c); if (!no) done = T('Added to your changes. Save, then Send to Xbox.').replace('Xbox', box()); }
    else if (a === 'away' && p) {
      if (was !== 'away:' + k && lost(p)) { R.arm = 'away:' + k; h.redraw(); return; }
      no = await away(p); if (!no) done = T('It’s on the shelf, and its spot is free once you save.');
    } else return;
    R.msg = no;
    if (no || done) h.toast(no || done, no ? 'error' : 'ok');
    h.redraw();
  });
  globalThis.SGExtrasShelf = {html, _R: R};
})();
