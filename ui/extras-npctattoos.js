// Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
(() => {
  'use strict';
  const H = () => globalThis.SGExtrasHost;
  const MAX = 32;
  const NONE = '?';
  const PAGE = 48;
  const NOT_KNOWN = 'Place not known';
  const AREAS = [['head', 'Head and neck', /neck|head/i], ['legs', 'Legs', /thigh|calf|legs?\b/i], ['back', 'The back', /back/i], ['torso', 'Front of the body', /chest|belly|ribs|torso/i],
    ['armL', 'Left arm', /^left/i], ['armR', 'Right arm', /^right/i], [NONE, NOT_KNOWN, /^$/]];
  const ORDER = ['head', 'torso', 'back', 'armL', 'armR', 'legs', NONE];
  const SPOT = {
    Back: ['T', 0, 0.737, 0.3], 'Back & Backs of Arms': ['T', 0, 0.68, 0.34], 'Back (right)': ['T', 0.09, 0.7, 0.18], 'Upper Back (left)': ['T', 0.91, 0.62, 0.14], 'Upper Back (right)': ['T', 0.09, 0.62, 0.14], 'Lower Back': ['T', 0, 0.92, 0.13],
    'Back of Neck': ['N', 180, 0, 0.07], Neck: ['N', 0, -0.03, 0.07], 'Front of Neck': ['N', 0, -0.03, 0.07], 'Neck (left)': ['N', 75, 0, 0.07], 'Neck (right)': ['N', -75, 0, 0.07], Head: ['H', 0.31, 0.36, 0.05],
    Torso: ['T', 0.5, 0.73, 0.3], 'Chest (across breasts)': ['T', 0.5, 0.61, 0.15], 'Chest (left)': ['T', 0.61, 0.61, 0.13], 'Chest (right)': ['T', 0.39, 0.61, 0.13], 'Belly (left)': ['T', 0.59, 0.83, 0.12], 'Belly (right)': ['T', 0.41, 0.83, 0.12],
    'Lower Belly': ['T', 0.5, 0.91, 0.11], 'Left Ribs': ['T', 0.69, 0.74, 0.15], 'Right Ribs': ['T', 0.31, 0.74, 0.15],
    'Left Arm': ['L', 0.67, 0.13, 0.26], 'Left Shoulder': ['L', 0.93, 0.13, 0.11], 'Left Upper Arm': ['L', 0.83, 0.13, 0.14], 'Left Wrist / Forearm': ['L', 0.48, 0.2, 0.15], 'Left Wrist': ['L', 0.36, 0.1, 0.07], 'Left Hand': ['L', 0.235, 0.09, 0.07],
    'Right Arm Sleeve': ['R', 0.67, 0.13, 0.3], 'Right Shoulder': ['R', 0.93, 0.13, 0.11], 'Right Upper Arm': ['R', 0.83, 0.13, 0.14], 'Right Wrist / Forearm': ['R', 0.48, 0.2, 0.15], 'Right Wrist': ['R', 0.36, 0.1, 0.07], 'Right Hand': ['R', 0.235, 0.09, 0.07],
    'Left Thigh': ['K', 0.7, 0.27, 0.18], 'Right Thigh (front)': ['M', 0.3, 0.27, 0.18], 'Left Calf': ['K', 0.84, 0.58, 0.16], 'Back of Right Calf': ['M', 0.13, 0.58, 0.16], 'Backs of Legs': ['K', 0.88, 0.3, 0.2],
  };
  const VIEW = {head: 'head', torso: 'torso', back: 'back', armL: 'armL', armR: 'armR'};
  const has = c => R.codes.has(c);
  const oursOf = c => { const n = R.ours?.designs?.[c], name = n == null ? '' : Object.keys(R.ours.art)[n]; return name ? [name, R.ours.art[name]] : null; };
  const LONG = {L: 0.52, R: 0.52, K: 0.42, M: 0.42, T: 0.44, H: 0.2}, WIDE = {L: 0.15, R: 0.15, K: 0.15, M: 0.15, T: 0.31, H: 0.16};
  const MID = {Back: 0, 'Back & Backs of Arms': 0, 'Lower Back': 0, Torso: 0.5, 'Chest (across breasts)': 0.5, 'Lower Belly': 0.5};
  const among = (x, a, b) => Math.max(a, Math.min(b, x));
  function ourMark([name, w], place, k, u, v, high, wide) {
    const S = k === 'H' && v > 0.65 && SPOT[place]?.[0] !== 'N' ? ['N', (u - 0.5) * 360, -0.02] : SPOT[place], most = LONG[k] || 0.4, side = (WIDE[k] || 0.3) / Math.min(w, 2.6);
    if (S?.[0] === 'N') { const h = Math.max(0.03, Math.min(high, wide / w, 0.075, 0.1 / w)); return ['N', S[1], S[2], h, 0, 0, 1]; }
    if (/^sleeve/.test(name) && k !== 'T' && k !== 'H') {
      const h = Math.min(high, most), whole = (k === 'L' || k === 'R') && high > 0.45;
      return [k, whole ? 0.64 : u, v, h, 0, 0, Math.min(0.27 / h / w, among(wide / h / w, 0.8, 1.5))];
    }
    let h = Math.max(0.03, Math.min(high, wide / w, most, side));
    if (k === 'T') {
      if (place in MID) u = MID[place];
      else if (S?.[0] === 'T') { h = Math.min(h, 0.24, 0.2 / w); u = S[1] + among(u - S[1] - Math.round(u - S[1]), -0.03, 0.03); }
      if (place === 'Back & Backs of Arms') v = 0.66;
      const low = /^Lower/.test(place), top = low ? 0.72 : u > 0.25 && u < 0.75 ? 0.5 : 0.545, end = low ? 0.91 : 0.87;
      if (low) { h = Math.min(h, 0.17); v = Math.max(v, 0.84); }
      h = Math.min(h, end - top); v = among(v, top + h / 2, end - h / 2);
      return [k, u, v, h, 0, 0, 1, .../^(Left|Right) /.test(place) ? [] : [1]];
    }
    if (/ Hand$/.test(place) && k === S[0]) return [k, S[1], S[2], Math.max(0.03, Math.min(h, 0.08, 0.07 / w)), 0, 0, 1];
    return [k, u, v, h, 0, 0, 1];
  }
  function linesOf(d) {
    const at = d.art.filter(c => R.game?.spots[c]), out = {};
    at.slice(0, 2).forEach((c, i) => {
      const [k, u, v, high, wide, ...on] = R.game.spots[c], shape = (on[3] - on[1]) / (on[4] - on[2]);
      if (has(c)) out[d.hash + '+'.repeat(i)] = [`${OWN}/skin/${c}.png`, [[k, u, v, high, 0, 0, wide / (high * shape)]], on];
      else if (!i && oursOf(c)) { out[d.hash] = [`/art/tattoo-own/${oursOf(c)[0]}.webp`, [ourMark(oursOf(c), d.place, k, u, v, high, wide)]]; }
      else if (!i) out[d.hash] = ['spot', k, u, v, Math.max(0.05, Math.min(0.3, high, wide))];
    });
    if (!out[d.hash] && SPOT[d.place]) return {[d.hash]: ['spot', ...SPOT[d.place]]};
    return out;
  }
  const spotFor = d => linesOf(d)[d.hash];
  const OWN = '/api/extras/owntattoo';
  const artOf = d => d.art.find(has);
  const R = {codes: new Set(), game: null, own: null, ownPath: '', data: null, all: null, busy: false, failed: false, place: {}, view: 'place', area: '', spot: '', q: '', limit: PAGE, open: new Set()};
  const areaOf = place => AREAS.find(([, , re]) => re.test(place))?.[0] || NONE;

  async function load() {
    if (R.busy || R.data) return;
    R.busy = true; R.failed = false;
    try {
      const [r, all, game, ours] = await Promise.all([...['/api/charlooks/npc-tattoos', '/api/charlooks/npc-tattoos-all'].map(u => H().api(u)),
        fetch(`extras-tattoo-places.json${H().ttBody?.ver() || ''}`).then(x => (x.ok ? x.json() : null)).catch(() => null),
        fetch(`extras-tattoo-own.json${H().ttBody?.ver() || ''}`).then(x => (x.ok ? x.json() : null)).catch(() => null), pictures()]);
      R.ours = ours?.designs ? ours : null;
      R.game = game?.v === 1 ? game : null;
      if (![r, all].every(x => Array.isArray(x?.lucia) && Array.isArray(x?.jason)) || !Array.isArray(all.places)) throw new Error('bad answer');
      const areas = all.places.map(areaOf);
      const full = list => list.map(d => ({...d, place: all.places[d.at] || '', area: areas[d.at] || NONE, all: [d.hash, ...d.more.map(m => m[1])]}))
        .sort((a, b) => ORDER.indexOf(a.area) - ORDER.indexOf(b.area) || a.at - b.at || a.n - b.n);
      R.all = {lucia: full(all.lucia), jason: full(all.jason)};
      R.data = r;
      if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) R.own = await ownNow();
    } catch { R.failed = true; }
    R.busy = false;
    if (H().S.tab === 'npcswap') H().redraw();
  }
  const pictures = () => fetch(OWN).then(r => (r.ok ? r.json() : null)).then(j => { R.codes = new Set(j?.codes); }).catch(() => {});
  const ownNow = path => fetch(`${OWN}/use`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(path == null ? {} : {path})}).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const OWN_ERR = {no_tattoos: 'There are no tattoo pictures in that folder. Pick the folder gta6-extract has written them to.', failed: 'That did not work. Try again.'};
  function ownBox() {
    const {esc, T} = H(), o = R.own;
    if (!o) return '';
    return `<details class="group nt-own" data-keep="nsNtOwn" ${H().S.keep?.nsNtOwn ? 'open' : ''}><summary><b>${esc(T('Real tattoo pictures'))}</b> <span>${esc(T(o.have ? `${o.have} of ${o.want} are in` : 'From your own game files'))}</span></summary>
      <p class="note">${esc(T(o.have ? 'The tattoos show with their real picture, on the spot the game has them. The pictures stay in their folder on this computer.'
        : 'If you have the game’s files on this computer and gta6-extract (a free tool) has written the designs out, every tattoo shows with its real picture. The pictures stay on this computer. Your save is not touched.'))}</p>
      ${o.error ? `<p class="note warn" role="alert">${esc(T(OWN_ERR[o.error] || OWN_ERR.failed))}</p>` : ''}
      <label class="nt-f nt-q"><span>${esc(T('The folder with the pictures'))}</span><input type="text" id="nt-own-path" data-nt-own data-no-i18n value="${esc(R.ownPath || o.found || '')}" autocomplete="off" spellcheck="false"></label>
      <p><button type="button" class="btn small${o.have ? '' : ' primary'}" data-nt-do="own" data-k="go">${esc(T(o.have ? 'Look again' : 'Use these pictures'))}</button></p></details>`;
  }
  const PIC = 5.6;
  function thumb(who, d) {
    const c = artOf(d), s = c && R.game?.spots[c];
    const o = !c && oursOf(d.art.find(x => R.game?.spots[x]));
    if (o) return `<span class="nt-pic"><img src="/art/tattoo-own/${o[0]}.webp" style="inline-size:${(PIC * Math.min(1, o[1])).toFixed(2)}rem;block-size:${(PIC * Math.min(1, 1 / o[1])).toFixed(2)}rem" alt="" loading="lazy" decoding="async"></span>`;
    if (!c) return globalThis.SGExtrasTattoos?.placeFigure(who, d.place) || '';
    const wide = s ? s[4] / s[3] : 0, ratio = 'LR'.includes(s?.[0]) && s[5] !== '2' ? Math.max(wide, 0.5) : wide;
    const size = ratio && ` style="inline-size:${(PIC * Math.min(1, ratio)).toFixed(2)}rem;block-size:${(PIC * Math.min(1, 1 / ratio)).toFixed(2)}rem"`;
    return `<span class="nt-pic${s?.[5] === '2' ? ' is-hand' : ''}"><img src="${OWN}/art/${c}.png"${size || ''} alt="" loading="lazy" decoding="async"></span>`;
  }
  const placeOf = t => t.place || NONE;
  function clash(who, custom) {
    const cat = new Map([...R.all[who].flatMap(d => d.all.map(h => [h, d])), ...R.data[who].flatMap(c => c.tattoos.map(t => [t.hash, t]))]), seen = {};
    for (const e of custom) { const t = cat.get(e.hash); if (t?.cat) (seen[t.cat] ||= []).push(t); }
    return Object.values(seen).filter(x => x.length > 1).map(x => x[0].place || NOT_KNOWN);
  }

  const known = (who, h) => R.data[who].some(c => c.tattoos.some(t => t.hash === h)) || R.all[who].some(d => d.all.includes(h));
  const nameOf = d => `${H().T(d.place || NOT_KNOWN)} ${d.n}`;

  function byPlace(who, on, custom) {
    const {esc, T} = H(), list = R.all[who], picked = new Set(custom.map(e => e.hash)), full = custom.length >= MAX;
    const isIn = d => d.all.some(h => picked.has(h)), mine = list.filter(isIn), count = {};
    for (const d of list) count[d.area] = (count[d.area] || 0) + 1;
    if (R.area === 'picked' && !mine.length) R.area = '';
    const here = R.area === 'picked' ? mine : R.area ? list.filter(d => d.area === R.area) : list;
    const spots = [...new Set(here.map(d => d.place))], spot = spots.includes(R.spot) ? R.spot : '';
    const q = R.q.trim().toLowerCase().replace(/\s+/g, ' '), code = q.replace(/^0x/, '');
    const show = here.filter(d => (!spot || d.place === spot) && (!q || nameOf(d).toLowerCase().includes(q) || `${d.place} ${d.n}`.toLowerCase().includes(q)
      || d.who.some(w => w.toLowerCase().includes(q)) || (/^[0-9a-f]{3,8}$/.test(code) && d.all.some(h => h.startsWith(code)))));
    const chip = (k, name, n) => `<button type="button" class="nt-chip" data-nt-do="area" data-k="${esc(k)}" aria-pressed="${R.area === k}">${esc(T(name))} <span data-no-i18n>${n}</span></button>`;
    const item = d => {
      const has = isIn(d), now = d.all.find(h => picked.has(h)) || d.hash, open = R.open.has(d.hash), name = nameOf(d), id = `nt-v-${d.hash}`;
      const ver = (label, h) => `<button type="button" class="nt-chip" id="nt-h-${h}" data-act="ns-nt-pick" data-who="${who}" data-hash="${h}" aria-pressed="${picked.has(h)}" aria-label="${esc(`${name}: ${label}`)}" ${on && (picked.has(h) || has || !full) ? '' : 'disabled'}>${esc(label)}</button>`;
      return `<li class="nt-d" data-nt-look="${d.hash}" data-who="${who}"><div class="nt-hold${has ? ' is-in' : ''}"><div class="nt-row">${thumb(who, d)}<span class="nt-place"><b>${esc(name)}</b><code data-no-i18n>${esc(now.toUpperCase())}</code>${d.who.length ? `<small>${esc(T('Worn by'))} <span data-no-i18n>${esc(d.who.join(', '))}</span></small>` : ''}</span>
        <button type="button" class="btn small${has ? ' is-on' : ''}" id="nt-b-${d.hash}" data-act="ns-nt-pick" data-main data-who="${who}" data-hash="${now}" aria-pressed="${has}" aria-label="${esc(`${name} ${now.toUpperCase()}`)}" ${on && (has || !full) ? '' : 'disabled'}>${esc(T(has ? 'Added' : 'Add'))}</button></div>
        ${d.more.length ? `<button type="button" class="nt-more" data-nt-do="open" data-k="${d.hash}" aria-expanded="${open}" aria-controls="${id}">${H().ic('chevron-down')}${esc(T(d.more.length === 1 ? '1 other version' : `${d.more.length} other versions`))}</button>
        <div class="nt-vers" id="${id}" ${open ? '' : 'hidden'}>${open ? `<p class="note">${esc(T('The same tattoo with another number in the game’s files. What the number changes isn’t known yet.'))}</p>${ver(T('Standard'), d.hash)}${d.more.map(([n, h]) => ver(n, h)).join('')}` : ''}</div>` : ''}</div></li>`;
    };
    return `<div class="nt-chips" role="group" aria-label="${esc(T('Part of the body'))}">${chip('', 'All', list.length)}${ORDER.filter(k => count[k]).map(k => chip(k, AREAS.find(a => a[0] === k)[1], count[k])).join('')}${mine.length ? chip('picked', 'Picked', mine.length) : ''}</div>
      <div class="nt-bar"><label class="nt-f"><span>${esc(T('Exact place'))}</span><select data-nt-spot><option value="">${esc(T('Anywhere'))}</option>${spots.filter(Boolean).map(p => `<option value="${esc(p)}" ${p === spot ? 'selected' : ''}>${esc(T(p))}</option>`).join('')}</select></label>
        <label class="nt-f nt-q"><span>${esc(T('Search'))}</span><input type="search" id="nt-q" data-nt-q value="${esc(R.q)}" placeholder="${esc(T('Place, person or code'))}" autocomplete="off" spellcheck="false"></label>
        <span class="nt-n" role="status">${esc(T(show.length === 1 ? '1 tattoo' : `${show.length} tattoos`))}</span></div>
      ${show.length ? `<ul class="nt-grid" role="list">${show.slice(0, R.limit).map(item).join('')}</ul>` : `<p class="note">${esc(T('Nothing found. Try another word, or press All.'))}</p>`}
      ${show.length > R.limit ? `<p class="nt-foot"><button type="button" class="btn" data-nt-do="page">${esc(T('Show more'))}</button> <span class="note">${esc(T(`${R.limit} of ${show.length}`))}</span></p>` : ''}`;
  }

  const model = () => globalThis.SGExtrasTattoos?.body;
  const find = (who, h) => R.all?.[who].find(d => d.all.includes(h));
  const spotsOf = ds => Object.assign({}, ...ds.map(linesOf));
  const onBody = who => (R.view === 'place' && H().S.tab === 'npcswap' && R.on?.who === who ? R.on.ids : []);
  function live(who, custom) {
    const ds = custom.map(e => find(who, e.hash)).filter(d => d && spotFor(d));
    R.on = {who, ids: ds.map(d => d.hash)};
    queueMicrotask(() => model().put({who, part: VIEW[R.area] || '', spots: spotsOf(ds), game: R.game, worn: R.on.ids, name: id => { const d = find(who, id); return d ? nameOf(d) : ''; },
      tell: id => { const d = find(who, id); return d && artOf(d) ? AREAS.find(a => a[0] === d.area)[1] : oursOf(d?.art.find(c => R.game?.spots[c])) ? (/^(w\d|word|nums)/.test(oursOf(d.art.find(c => R.game.spots[c]))[0]) ? 'Our own drawing. The game’s has other words or numbers.' : 'Our own drawing, only like the game’s.') : d?.art.some(c => R.game?.spots[c]) ? 'It goes here. The picture is in your own game files only.' : 'It goes here. Its picture isn’t known yet.'; }}));
  }
  const show = (who, h) => { const d = find(who, h); if (d && spotFor(d) && model()?.can()) { R.look = d.hash; model().look(d.hash, spotsOf([d])); } };

  function html({who, on, custom, face}) {
    const {esc, T, S} = H(), her = who === 'lucia';
    let body;
    if (R.failed) body = `<p class="note warn">${esc(T('The tattoo list couldn’t be read.'))}</p><button type="button" class="btn small" data-act="ns-nt-retry" data-who="${who}" ${on ? '' : 'disabled'}>${esc(T('Try again'))}</button>`;
    else if (!R.data) { load(); body = `<p class="note" role="status">${esc(T('Loading…'))}</p>`; }
    else {
      const list = R.data[who], picked = new Set(custom.map(e => e.hash)), full = custom.length >= MAX;
      const places = [...new Set(list.flatMap(c => c.tattoos.map(placeOf)))].sort((a, b) => (a === NONE) - (b === NONE) || a.localeCompare(b));
      const want = places.includes(R.place[who]) ? R.place[who] : '';
      const row = (c, t) => {
        const has = picked.has(t.hash), name = T(t.place || NOT_KNOWN);
        return `<li>${thumb(who, find(who, t.hash) || {art: [], place: t.place})}<span class="nt-place"><b>${esc(name)}</b><code data-no-i18n>${esc(t.hash.toUpperCase())}</code></span>
          <button type="button" class="btn small${has ? ' is-on' : ''}" data-act="ns-nt-pick" data-who="${who}" data-hash="${t.hash}" aria-pressed="${has}" aria-label="${esc(`${c.name}: ${name} ${t.hash.toUpperCase()}`)}" ${on && (has || !full) ? '' : 'disabled'}>${esc(T(has ? 'Added' : 'Add'))}</button></li>`;
      };
      const card = c => {
        const show = c.tattoos.filter(t => !want || placeOf(t) === want), left = c.tattoos.filter(t => !picked.has(t.hash)).length;
        if (!show.length) return '';
        const letter = `<span class="nt-letter" aria-hidden="true" data-no-i18n>${esc(c.name[0])}</span>`;
        return `<li class="nt-card"><div class="nt-who">${c.model && face ? face({name: c.name, model: c.model}, letter) : letter}<h4 data-no-i18n>${esc(c.name)}</h4>
          ${!want && c.tattoos.length > 1 ? `<button type="button" class="btn small quiet" data-act="ns-nt-all" data-who="${who}" data-name="${esc(c.name)}" ${on && (!left || custom.length + left <= MAX) ? '' : 'disabled'}>${esc(left ? T(`Add all ${c.tattoos.length}`) : T('Remove all'))}</button>` : ''}</div>
          <ul class="nt-list" role="list">${show.map(t => row(c, t)).join('')}</ul></li>`;
      };
      const two = clash(who, custom), n = custom.filter(e => known(who, e.hash)).length;
      const has3d = R.view === 'place' && !!model()?.can();
      const see = (k, name) => `<button type="button" class="nt-chip" data-nt-do="view" data-k="${k}" aria-pressed="${R.view === k}">${esc(T(name))}</button>`;
      const chars = () => `<div class="nt-bar"><label class="nt-f"><span>${esc(T('Place on the body'))}</span><select data-nt-place data-who="${who}"><option value="">${esc(T('Anywhere'))}</option>${places.map(p => `<option value="${esc(p)}" ${p === want ? 'selected' : ''}>${esc(T(p === NONE ? NOT_KNOWN : p))}</option>`).join('')}</select></label></div>
        <ul class="nt-cards" role="list">${list.map(card).join('')}</ul>`;
      body = `<div class="nt-bar nt-top"><div class="nt-chips" role="group" aria-label="${esc(T('Sort the tattoos'))}">${see('place', 'By body place')}${see('who', 'By character')}</div>
          <span class="nt-n" role="status">${esc(n ? T(`${n} picked, written when you save`) : '')}</span>
          ${n ? `<button type="button" class="btn small quiet" data-act="ns-nt-none" data-who="${who}">${esc(T('Remove all'))}</button>` : ''}</div>
        ${two.length ? `<p class="note warn" role="status">${esc(T('Two picked tattoos go in the same place, so the game may show only one of them:'))} <b>${esc([...new Set(two)].map(T).join(', '))}</b></p>` : ''}
        ${full ? `<p class="note warn">${esc(T(`${MAX} is the most in one edit. Save, then add more.`))}</p>` : ''}
        ${R.view === 'place' ? (has3d ? `<div class="nt-duo"><div class="ttw-live" data-key="ttw-live" data-morph-own></div><div>${byPlace(who, on, custom)}</div></div>` : byPlace(who, on, custom)) : chars()}`;
      if (has3d) live(who, custom);
    }
    return `<details class="group ns-npct ns-fold" id="ns-npct" data-keep="nsNpctFold" ${S.keep?.nsNpctFold || document.body.classList.contains('vm-has') ? 'open' : ''}><summary class="ns-fold-h"><span class="icon" aria-hidden="true">${H().ic('chevron-down')}</span><h3>${esc(T('Tattoos from other characters'))}</h3><span class="risk experimental">${H().sign('caution')}${esc(T('Experimental'))}</span></summary>
      <div class="ns-fold-body"><div class="callout warn" role="note"><p>${esc(T(`Tattoos from the game’s files that no parlour sells, for ${her ? 'Lucia' : 'Jason'}’s body. Experimental: a tattoo may not show, so keep a backup. The game has no names for them.${R.codes.size ? '' : ' The small body shows where each one goes.'}`))}</p></div>
      ${on ? '' : `<p class="note">${esc(T('Turn on Experimental options at the top of this page to add a tattoo.'))}</p>`}
      ${R.data && !R.failed ? ownBox() : ''}${body}</div></details>`;
  }

  async function press(a, b, {who, picked, add, drop}) {
    if (a === 'ns-nt-retry') { R.failed = false; await load(); return; }
    const list = R.data?.[who];
    if (!list) return;
    const out = async hs => { for (let i = picked().length - 1; i >= 0; i--) if (hs.includes(picked()[i].hash)) await drop(i); };
    const put = async hs => { for (const hash of hs) if (!picked().some(e => e.hash === hash)) await add({part: 'overlay', hash}); };
    const has = h => picked().some(e => e.hash === h), focus = sel => document.querySelector(sel)?.focus({preventScroll: true});
    if (a === 'ns-nt-none') { await out(picked().map(e => e.hash).filter(h => known(who, h))); focus('[data-nt-do="view"]'); return; }
    if (a === 'ns-nt-pick') {
      const h = b.dataset.hash;
      if (!known(who, h)) return;
      const id = b.id, d = R.all[who].find(x => x.all.includes(h));
      if (has(h)) await out([h]);
      else { await out(d ? d.all : []); await put([h]); show(who, h); }
      focus(id ? `#${id}` : `[data-act="ns-nt-pick"][data-hash="${h}"]`);
      return;
    }
    if (a === 'ns-nt-all') {
      const c = list.find(x => x.name === b.dataset.name), hs = c?.tattoos.map(t => t.hash) || [];
      await (hs.every(has) ? out(hs) : put(hs));
      if (c) focus(`[data-act="ns-nt-all"][data-name="${CSS.escape(c.name)}"]`);
    }
  }
  function again(sel, at) {
    H().redraw();
    const e = document.querySelector(sel);
    e?.focus({preventScroll: true});
    if (at != null) e?.setSelectionRange?.(at, at);
  }
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-nt-do]');
    if (!b) { const c = !e.target.closest?.('button, a, input, select') && e.target.closest?.('[data-nt-look]'); if (c) show(c.dataset.who, c.dataset.ntLook); return; }
    const {ntDo: a, k} = b.dataset, first = R.limit;
    if (a === 'own') {
      b.disabled = true;
      ownNow(document.querySelector('[data-nt-own]')?.value || '').then(async o => { if (o) { R.own = o; if (!o.error) R.ownPath = ''; await pictures(); R.on = null; } again('[data-nt-do="own"]'); });
      return;
    }
    if (a === 'open') { if (!R.open.delete(k)) R.open.add(k); }
    else if (a === 'page') R.limit += PAGE;
    else { if (a === 'view') R.view = k; else { R.area = k; R.spot = ''; } R.limit = PAGE; }
    again(a === 'page' ? `.nt-grid > :nth-child(${first + 1}) button:not(:disabled)` : `[data-nt-do="${a}"][data-k="${CSS.escape(k)}"]`);
  });
  document.addEventListener('change', e => {
    const el = e.target;
    if (el.matches?.('[data-nt-place]')) { R.place[el.dataset.who] = el.value; again('[data-nt-place]'); }
    else if (el.matches?.('[data-nt-spot]')) { R.spot = el.value; R.limit = PAGE; again('[data-nt-spot]'); }
  });
  let wait = 0;
  document.addEventListener('input', e => {
    const el = e.target;
    if (el.matches?.('[data-nt-own]')) R.ownPath = el.value;
    if (!el.matches?.('[data-nt-q]')) return;
    R.q = el.value; R.limit = PAGE;
    clearTimeout(wait);
    if (!e.isComposing) wait = setTimeout(() => { if (document.activeElement === el) again('[data-nt-q]', el.selectionStart); else H().redraw(); }, 180);
  });
  document.addEventListener('pointerover', e => {
    const c = e.pointerType === 'mouse' && e.target.closest?.('[data-nt-look]');
    if (!c || c.dataset.ntLook === R.look) return;
    clearTimeout(R.over); R.over = setTimeout(() => show(c.dataset.who, c.dataset.ntLook), 200);
  });
  globalThis.SGExtrasNpcTattoos = {html, press, onBody};
})();
