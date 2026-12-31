// Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
'use strict';
(() => {
  const FORMAT = 'vice-versa-people/1', DIR = 'art/people/', ID = /^[a-z0-9_]{1,80}$/;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const KINDS = [['', 'All'], ['street', 'Streets'], ['mission', 'Missions and encounters'], ['face', 'More faces']];
  const MISSION = /^(m|csc|css|cti|con|com|ie|cmp|ex|ag|ho|fro|ci|sws|act)_/;
  const kindOf = p => p.more || (MISSION.test(p.model || '') ? 'mission' : 'street');
  let data = null;
  const failed = new Set();
  const T = s => (typeof window !== 'undefined' && window.SGExtrasHost?.T || (x => x))(s);

  function read(doc) {
    if (!doc || doc.format !== FORMAT || !doc.people || typeof doc.people !== 'object') return null;
    const rows = x => (Array.isArray(x) ? x.filter(r => Array.isArray(r) && typeof r[0] === 'string' && r[0].length === 1 && typeof r[1] === 'string') : []);
    const same = doc.same && typeof doc.same === 'object' ? doc.same : {};
    return {tones: rows(doc.tones), groups: rows(doc.groups), styles: rows(doc.styles), people: doc.people, same};
  }
  const nameOf = (rows, letter) => rows.find(r => r[0] === letter)?.[1] || '';
  function tags(id) {
    const c = data && Object.hasOwn(data.people, id) ? String(data.people[id]) : '';
    if (!c) return null;
    const pic = c[0] !== '-', s = pic ? c : c.slice(1);
    return {pic, tone: s[0] || '', group: s[1] || '', cut: nameOf(data.styles, s[2]), beard: s[3] === 'b', like: +(/[1-7]/.exec(s.slice(3))?.[0] || 0), view: pic && !s.endsWith('x'), how: /[os]/.exec(s.slice(3))?.[0] || ''};
  }
  const url = id => (ID.test(String(id)) && !failed.has(id) && tags(id)?.pic ? `${DIR}${Object.hasOwn(data.same, id) && ID.test(String(data.same[id])) ? data.same[id] : id}.webp` : '');
  const shows = id => !!url(id) && tags(id).view;
  const NOBODY = '<svg class="ns-nobody" viewBox="0 0 100 125" aria-hidden="true"><path d="M50 27c-12.500 0-20 9.500-20 22.500 0 8.500 3.200 16.500 8.500 21.200v8.300c0 3.500-2.200 5.500-6.500 7C19 90.500 8 95.500 8 111v14h84v-14c0-15.500-11-20.500-24-25-4.300-1.500-6.500-3.500-6.500-7v-8.300C66.800 66 70 58 70 49.500 70 36.500 62.500 27 50 27z"/></svg>';
  function pic(p) {
    const u = url(p.id);
    return `<span class="ns-pic${u ? '' : ' is-none'}">${u ? `<img src="${esc(u)}" alt="" width="320" height="400" loading="lazy" decoding="async" data-ns-pic="${esc(p.id)}">` : NOBODY}${!u && tags(p.id)?.how === 's' ? '<span class="ns-hid">Story spoiler</span>' : ''}</span>`;
  }
  const short = p => String(p.name || '').replace(/ \([FM]\)/, '').replace(/ \([FM], /, ' (');
  const order = list => (data ? [...list.filter(p => url(p.id)), ...list.filter(p => !url(p.id))] : list);
  const LIKE = ['',
    'The picture shows a haircut like theirs. In the game they have their own.',
    'The picture shows a beard like theirs. In the game they have their own.',
    'The picture shows a haircut and a beard like theirs. In the game they have their own.',
    'The picture shows a face like theirs. In the game they have their own.',
    'The picture shows a face and a haircut like theirs. In the game they have their own.',
    'The picture shows a face and a beard like theirs. In the game they have their own.',
    'The picture shows a face, a haircut and a beard like theirs. In the game they have their own.'];
  const WHY = {o: 'This look has no face of its own, so the face in the picture stays. It changes the body.', s: 'There is no picture here, because it would give away some of the story.'};
  const note = p => (url(p.id) ? WHY[tags(p.id).how] || LIKE[tags(p.id).like] : p.custom ? '' : WHY[tags(p.id)?.how] || 'There is no 3D model of this person, so there is no picture.');
  const natural = (a, b) => String(a).localeCompare(String(b), 'en', {numeric: true, sensitivity: 'base'});
  const LOOK = / \((look [^)]*)\)$/, bare = name => String(name || '').replace(LOOK, '').replace(/ #\d+(?=,|$)/, '');
  const words = name => { const n = bare(name), own = LOOK.test(name) && n.includes(','); return own ? [n] : [...new Set(n.replace(/\([^)]*\)/g, '').replace(/,.*$/, '').toLowerCase().split(/\s+/).filter(Boolean))]; };
  const within = (a, b) => a.every(x => b.includes(x)) || b.every(x => a.includes(x));
  function named(looks) {
    const usual = looks.filter(p => !LOOK.test(p.name));
    return usual.length ? usual.map(short).sort((a, b) => a.length - b.length || natural(a, b))[0] : bare(looks[0].name);
  }
  function lookName(p, name) {
    const s = short(p), look = LOOK.exec(s);
    if (look) return look[1][0].toUpperCase() + look[1].slice(1);
    if (!s.startsWith(name) || s === name) return s;
    const rest = s.slice(name.length).replace(/^[ ,]+/, '');
    return rest ? rest[0].toUpperCase() + rest.slice(1) : s;
  }
  function bunches(list, marks = []) {
    const by = new Map();
    for (const p of list) {
      const m = p.model && !p.custom ? p.model : `:${p.id}`, w = words(p.name), sets = by.get(m) || by.set(m, []).get(m), mine = sets.find(x => within(x.w, w));
      if (mine) mine.l.push(p); else sets.push({w, l: [p]});
    }
    const all = new Map([...by.values()].flat().map(x => [x.l[0], x.l]));
    return list.filter(p => all.has(p)).map(first => {
      const l = all.get(first), k = l.map(p => p.id).sort()[0];
      if (l.length < 2) return {key: k, list: l, looks: l, name: '', p: l[0]};
      const name = named(l), rank = p => (short(p) === name ? 0 : LOOK.test(p.name) ? 2 : 1), looks = [...l].sort((a, b) => rank(a) - rank(b) || natural(a.name, b.name) || natural(a.id, b.id));
      return {key: k, list: l, looks, name, p: marks.map(id => id && l.find(p => p.id === id)).find(Boolean) || looks[0]};
    });
  }
  const opened = (W, t) => t.list.length > 1 && W.nsOpen === t.key;
  const panel = (t, cards) => `<li class="ns-looks" data-key="nl-${esc(t.key)}"><div class="ns-looks-h"><h5 data-no-i18n>${esc(t.name)}</h5><span>${t.list.length} looks</span><button type="button" class="btn small quiet" data-ns-go="l:">Close</button></div><ul class="ns-grid" role="list">${cards}</ul></li>`;

  function card(p, {st, picked, gives = [], now, from, tag, notes, cov, act, bunch = null}) {
    if (bunch?.look) return `<li class="ns-card is-${st} is-look${picked ? ' is-chosen' : gives.length ? ' is-giving' : ''}" data-nsid="${esc(p.id)}" data-key="nk-${esc(p.id)}">${pic(p)}<span class="ns-card-txt"><b class="ns-card-n" data-no-i18n>${esc(bunch.look)}</b>${now ? '<span class="ns-card-now">Look now</span>' : ''}</span>${picked ? '<span class="ns-chosen">Picked</span>' : `<span class="ns-card-act">${act}</span>`}</li>`;
    if (bunch) {
      const n = `${bunch.list.length} looks`, go = `data-ns-go="l:${esc(bunch.key)}" aria-expanded="${!!bunch.open}"`;
      if (picked) act += `<button type="button" class="btn small quiet" ${go}>${n}</button>`;
      else {
        const say = `<button type="button" class="${gives.length ? 'ns-many' : 'btn small'}" ${go} aria-label="${esc(T(n))}: ${esc(bunch.name)}">${n}</button>`;
        return `<li class="ns-card is-${st}${gives.length ? ' is-giving' : ''} is-many${bunch.open ? ' is-open' : ''}" data-nsid="${esc(p.id)}" data-key="ns-${esc(p.id)}">${pic(p)}<span class="ns-card-txt"><b class="ns-card-n" data-no-i18n>${esc(gives.length ? short(p) : bunch.name)}</b>${now ? '<span class="ns-card-now">Look now</span>' : ''}${st === 'untested' ? '' : `<span class="ns-card-tag">${tag}</span>`}</span><span class="ns-card-act">${gives.length ? act : say}</span>${gives.length ? say : `<span class="ns-many" aria-hidden="true">${n}</span>`}</li>`;
      }
    }
    const head = `<li class="ns-card is-${st}${picked ? ' is-picked' : gives.length ? ' is-giving' : ''}" data-nsid="${esc(p.id)}" data-key="ns-${esc(p.id)}">${pic(p)}`, mark = now ? '<span class="ns-card-now">Look now</span>' : '';
    if (!picked) return `${head}<span class="ns-card-txt"><b class="ns-card-n" data-no-i18n>${esc(short(p))}</b>${mark}${st === 'untested' ? '' : `<span class="ns-card-tag">${tag}</span>`}</span><span class="ns-card-act">${act}</span></li>`;
    const say = note(p);
    return `${head}<span class="ns-card-txt"><b class="ns-card-n" data-no-i18n>${esc(p.name)}</b>${mark}<span class="ns-card-by">${from}</span><span class="ns-card-tag">${tag}</span></span>
        <span class="ns-card-act">${act}</span><div class="ns-card-more">${notes}${say ? `<p>${esc(say)}</p>` : ''}${cov}</div></li>`;
  }

  const chosen = W => !!(data && (W.nsTone || W.nsHair || W.nsBeard));
  function match(p, W, f) {
    if (data && f === 'people' && W.nsG && kindOf(p) !== W.nsG) return false;
    if (!chosen(W)) return true;
    const t = tags(p.id);
    return !!t && (!W.nsTone || t.tone === W.nsTone) && (!W.nsHair || t.group === W.nsHair) && (!W.nsBeard || t.beard);
  }
  function says(id) {
    const t = tags(id);
    return t ? ` ${nameOf(data.tones, t.tone)} ${t.cut} ${nameOf(data.groups, t.group)}${t.beard ? ' beard' : ''}` : '';
  }
  const ONE = [['', 'Everything'], ['face', 'Only the face'], ['hair', 'Only the hair']];
  const one = W => (ONE.some(([k]) => k && k === W.nsOne) ? W.nsOne : '');
  function tools(W, who, list, f, mix) {
    if (!data) return '';
    if (!mix) W.nsOne = '';
    const now = f === 'people' ? list.filter(p => p.kind === 'people') : list, n = x => x.toLocaleString('en-US');
    const pill = (go, on, label, count) => `<button type="button" class="ga-pill${on ? ' is-on' : ''}" data-ns-go="${go}" aria-pressed="${!!on}"><span>${esc(label)}</span>${count == null ? '' : `<span class="n" data-no-i18n>${n(count)}</span>`}</button>`;
    const kinds = f !== 'people' ? '' : `<div class="wd-mode-bar ns-filters ns-kinds" role="group" aria-label="Where they are met">${KINDS.map(([k, label]) =>
      pill('g:' + k, (W.nsG || '') === k, label, now.filter(p => !k || kindOf(p) === k).length)).join('')}</div>`;
    const has = new Set(now.map(p => tags(p.id)?.group));
    return `${kinds}<div class="ns-hair" role="group" aria-label="Find by hair">
        <label class="ns-sel"><span>Hair</span><select data-ns-hair><option value="">${esc(T('Any'))}</option>${data.groups.filter(([l]) => has.has(l)).map(([l, name]) => `<option value="${esc(l)}"${W.nsHair === l ? ' selected' : ''}>${esc(T(name))}</option>`).join('')}</select></label>
        <span class="ns-tones" role="group" aria-label="Hair colour">${data.tones.map(([l, name]) => `<button type="button" class="ns-tone is-${esc(l)}${W.nsTone === l ? ' is-on' : ''}" data-ns-go="t:${esc(l)}" aria-pressed="${W.nsTone === l}" aria-label="${esc(name)}" title="${esc(name)}"></button>`).join('')}</span>
        ${who === 'jason' ? pill('b:', W.nsBeard, 'With a beard') : ''}${chosen(W) ? '<button type="button" class="link" data-ns-go="x:">Show everyone</button>' : ''}</div>${!mix ? '' : `<div class="ns-one" role="group" aria-label="Take from the next one you tap"><b>Take from the next one you tap</b><span class="wd-mode-bar">${ONE.map(([k, label]) => pill('o:' + k, one(W) === k, label)).join('')}</span></div>`}`;
  }
  function press(go, W) {
    const [k, v] = [go[0], go.slice(2)];
    if (k === 'g') W.nsG = KINDS.some(([x]) => x === v) ? v : '';
    else if (k === 't') W.nsTone = W.nsTone === v ? '' : v;
    else if (k === 'h') W.nsHair = v;
    else if (k === 'b') W.nsBeard = !W.nsBeard;
    else if (k === 'o') W.nsOne = v;
    else if (k === 'l') W.nsOpen = W.nsOpen === v ? '' : v;
    else if (k === 'x') { W.nsTone = W.nsHair = ''; W.nsBeard = false; } else return false;
    return true;
  }
  const key = (W, who, f) => [who, f, W.nsQ || '', W.nsG || '', W.nsTone || '', W.nsHair || '', W.nsBeard ? 1 : 0].join('|');
  const PART = {face: 'face', hair: 'hair', body: 'body', outfit: 'clothes'};
  const open = new Set();
  function folds(opts, after, parts) {
    const said = parts.map(p => PART[p]).filter(Boolean), list = said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : parts[0] === 'body' && said.length ? 'body and skin' : said[0] || '';
    const fold = (k, name, more, html) => `<details class="ns-fold" data-ns-fold="${k}"${open.has(k) ? ' open' : ''}><summary><b>${esc(name)}</b>${more ? `<span>${esc(more)}</span>` : ''}<svg class="icon" aria-hidden="true"><use href="#i-chevron-down"/></svg></summary>${html}</details>`;
    return `<div class="ns-folds">${fold('opts', 'What to change', list && list[0].toUpperCase() + list.slice(1), opts)}${fold('after', 'How to see it in the game', '', after)}${own ? fold('own', 'Real haircuts', ownSays(own), `<div data-ns-own>${ownHtml(own)}</div>`) : ''}</div>`;
  }

  let own = null, ownPath = '';
  const OWN_ERR = {no_hair: 'There is no hair from SixNG in that folder. Pick the folder SixNG itself is in, after it has written the hair out.',
    disk_full: 'The disk is full. Free about 1 GB and try again.', failed: 'That did not work. One of the hair files could not be read or saved.'};
  const ownSays = o => (o.state === 'running' ? 'Working on it' : o.have ? `${o.have} of ${o.want} are in` : 'From your own game files');
  function ownHtml(o) {
    if (o.state === 'running') return `<p class="note" role="status">${o.total ? `Taking in the haircuts: ${o.done} of ${o.total}` : 'Looking at the files…'}</p><progress class="ns-own-bar" max="${o.total || 1}" value="${o.total ? o.done : 0}"></progress>`;
    const all = o.have >= o.want;
    return `<p class="note">${o.have ? `${all ? 'All' : `${o.have} of ${o.want}`} haircuts are in. The people who have them wear their own hair in 3D on this computer.`
      : 'About 1,100 people stand here with a haircut that is only like theirs. If you have the game’s files on this computer and SixNG (a free tool) has written the hair out, they can wear their own. The hair stays on this computer. Your save is not touched.'}</p>
      ${o.error ? `<p class="note ns-own-err" role="alert">${esc(OWN_ERR[o.error] || OWN_ERR.failed)}</p>` : ''}
      <label class="ns-own-path"><span>SixNG’s folder</span><input type="text" data-ns-own-path data-no-i18n value="${esc(ownPath || o.found || '')}" autocomplete="off" spellcheck="false"></label>
      <div class="row"><button type="button" class="btn small${all ? '' : ' primary'}" data-ns-own-go>${o.have ? 'Take them in again' : 'Take in the haircuts'}</button></div>`;
  }

  if (typeof document !== 'undefined') {
    const H = () => window.SGExtrasHost;
    let asked = false, pressed = '', io = null, hands = 0;
    for (const x of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(x, () => { hands = performance.now(); }, {capture: true, passive: true});
    function want() {
      if (asked) return;
      asked = true;
      if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) ownNow().then(o => { if (o && document.querySelector('.ns-page')) H()?.redraw?.(); });
      fetch(`${DIR}people.json`).then(r => (r.ok ? r.json() : null)).then(j => { data = read(j); if (data && document.querySelector('.ns-page, .cl-list, .cl-mend')) H()?.redraw?.(); }).catch(() => {});
    }
    const ownNow = async path => {
      const r = await fetch('/api/extras/ownhair/make', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(path == null ? {} : {path})}).catch(() => null), was = own?.state;
      own = r?.ok ? await r.json().catch(() => own) : own;
      const box = document.querySelector('[data-ns-own]'), said = box?.closest('.ns-fold').querySelector('summary > span');
      if (box && own) { box.innerHTML = ownHtml(own); if (said) said.textContent = ownSays(own); }
      if (own?.state === 'running') setTimeout(ownNow, 700);
      else if (was === 'running') document.dispatchEvent(new CustomEvent('vv-ownhair'));
      return own;
    };
    document.addEventListener('input', e => { if (e.target.matches?.('[data-ns-own-path]')) ownPath = e.target.value; });
    document.addEventListener('click', e => { if (e.target.closest?.('[data-ns-own-go]')) ownNow(document.querySelector('[data-ns-own-path]')?.value || ''); });
    const redraw = () => { H().S.wd.nsLimit = 0; H().redraw(); };
    document.addEventListener('click', e => {
      pressed = e.target.closest?.('.ns-wall .ns-card')?.dataset.nsid || pressed;
      const b = e.target.closest?.('[data-ns-go]'), more = e.target.closest?.('.ns-wall ~ .row [data-act="ns-more"]');
      if (more) { e.preventDefault(); e.stopPropagation(); grow(); return; }
      if (!b || !H() || !press(b.dataset.nsGo, H().S.wd)) return;
      let go = b.dataset.nsGo;
      if (go === 'l:') go = b.closest('.ns-looks')?.previousElementSibling?.querySelector('[data-ns-go]')?.dataset.nsGo || go;
      if (go[0] === 'o' || go[0] === 'l') H().redraw(); else redraw();
      document.querySelector(`[data-ns-go="${CSS.escape(go)}"]`)?.focus({preventScroll: true});
    }, true);
    const locked = card => { const b = card?.querySelector('[data-act="ns-use"]'); return !!b?.disabled; };
    document.addEventListener('click', e => {
      const sw = locked(e.target.closest?.('.ns-wall .ns-card')) && document.querySelector('.ns-page [data-wd-exp]');
      if (!sw || sw.checked) return;
      H()?.toast?.('Turn on Experimental options at the top of this page first.');
      sw.closest('.ga-exp-top')?.scrollIntoView({block: 'center'}); sw.focus({preventScroll: true});
    });
    document.addEventListener('change', e => { if (e.target.matches?.('[data-ns-hair]') && H() && press('h:' + e.target.value, H().S.wd)) { redraw(); document.querySelector('[data-ns-hair]')?.focus({preventScroll: true}); } });
    document.addEventListener('toggle', e => { const k = e.target.dataset?.nsFold; if (k) open[e.target.open ? 'add' : 'delete'](k); }, true);
    document.addEventListener('error', e => {
      const id = e.target.dataset?.nsPic, box = id && e.target.closest('.ns-pic');
      if (!box) return;
      failed.add(id); box.classList.add('is-none'); box.innerHTML = NOBODY;
    }, true);

    function grow() {
      const wall = document.querySelector('.ns-wall'), t = document.createElement('template');
      if (!wall || !H()?.nsGrow) return;
      t.innerHTML = H().nsGrow();
      const has = new Set([...wall.querySelectorAll('.ns-card')].map(x => x.dataset.key)), end = wall.querySelector('.ns-soon');
      for (const ul of t.content.querySelectorAll('.ns-wall > .ns-grid')) {
        const mine = [...wall.querySelectorAll('.ns-grid')].find(x => x.dataset.g === ul.dataset.g), cards = [...ul.children].filter(x => !has.has(x.dataset.key));
        if (mine) mine.append(...cards);
        else if (cards.length) { let h = ul.previousElementSibling; const heads = []; while (h && !h.matches('.ns-grid')) { heads.unshift(h); h = h.previousElementSibling; } end.before(...heads, ul); }
      }
      const row = document.querySelector('.ns-wall ~ .row:has([data-act="ns-more"])'), next = t.content.querySelector('.row:has([data-act="ns-more"])');
      if (next) row?.replaceWith(next); else row?.remove();
      watch();
    }
    function watch() {
      io?.disconnect(); io = null;
      const end = document.querySelector('.ns-wall .ns-soon');
      if (!end || !document.querySelector('.ns-wall ~ .row [data-act="ns-more"]') || !('IntersectionObserver' in window)) return;
      io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io?.disconnect(); requestAnimationFrame(grow); } });
      io.observe(end);
    }
    function keep(main, morph) {
      const old = main.querySelector('.ns-wall'), top = 150, bottom = innerHeight - 240;
      const id = pressed || (old?.getBoundingClientRect().top < top ? [...old.querySelectorAll('.ns-card')].find(x => x.getBoundingClientRect().bottom > top + 20)?.dataset.nsid : '');
      const tile = x => (id ? x.querySelector(`[data-nsid="${CSS.escape(id)}"]`) : null), at = old && tile(old)?.getBoundingClientRect().top, was = pressed;
      pressed = '';
      const put = () => {
        const now = main.querySelector('.ns-wall');
        if (now && old && now.dataset.wall === old.dataset.wall) { now.replaceWith(old); morph(old, now); }
        if (now) watch();
      };
      put.anchor = (from = performance.now()) => {
        const b = at == null || hands > from ? null : tile(main)?.getBoundingClientRect();
        if (!b) return;
        const y = was ? Math.max(top, Math.min(at, bottom - b.height)) : at;
        if (Math.abs(b.top - y) >= 1) window.scrollBy(0, b.top - y);
        if (performance.now() < from + 600) requestAnimationFrame(() => put.anchor(from));
      };
      return put;
    }
    window.SGPeople = {want, on: () => !!data, state: () => (data ? 1 + failed.size : 0), url, pic, shows, order, card, match, says, tools, one, key, folds, keep, tags, bunches, opened, panel, lookName};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = {read, use(doc) { data = read(doc); return data; }, url, shows, pic, short, order, note, card, match, says, tools, one, press, key, folds, tags, kindOf, KINDS, ownHtml, ownSays, bunches, opened, panel, lookName};
})();
