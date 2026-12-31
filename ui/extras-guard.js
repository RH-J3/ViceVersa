(() => {
  'use strict';
  const H = () => globalThis.SGExtrasHost;
  const L = () => globalThis.SGExtrasGuardList || null;
  const nf = new Intl.NumberFormat('en-US');
  const R = {data: {}, open: {}, slot: null, last: null};
  const TICKS = 'vv-guard-ticks-v1';
  const FIRST = ['money', 'car', 'love', 'profile', 'save'];
  const ICON = {money: 'cash', car: 'car', love: 'heart', profile: 'user', save: 'save', gun: 'gun', job: 'flag', look: 'shirt'};
  const RANK = Object.keys(ICON);
  const GRADE = {ok: ['rx-ok', 'Guides agree'], split: ['rx-warn', 'Guides disagree']};
  const LEVELS = ['', 'Running on Empty', 'Partners in Crime', 'Crazy in Love', 'Hot Together'];
  const PROFILE = {professional: 'Professional', hardened: 'Hardened', violent: 'Violent', psycho: 'Psycho', psycho_breaking: 'Psycho, about to break', irredeemable: 'Irredeemable'};
  const usd = n => '$' + nf.format(Math.round(+n || 0));
  const many = (n, one, more) => `${nf.format(n)} ${n === 1 ? one : more || one + 's'}`;
  const esc = v => H().esc(v), ic = n => H().ic(n);
  const name = t => `<b data-no-i18n>${esc(t)}</b>`;
  const commas = a => `<span class="gd-commas">${a.join('<wbr>')}</span>`;
  const day = (d, o = {year: 'numeric', month: 'short', day: 'numeric'}) => { try { return new Date(d + 'T12:00:00').toLocaleDateString(document.documentElement.lang || 'en', o); } catch { return d; } };

  const LATE = 'late:';
  const store = () => { try { return JSON.parse(localStorage.getItem(TICKS) || '{}') || {}; } catch { return {}; } };
  const keyOf = s => s.noteKey || s.file;
  function ticksOf(s) {
    const all = store(), mine = {...(all[s.file] || {}), ...(all[keyOf(s)] || {})};
    return Object.fromEntries(Object.entries(mine).filter(([, at]) => !(s.playedMs && at > 1 && at > s.playedMs)));
  }
  function tick(s, k, on) {
    const all = store(), mine = ticksOf(s);
    if (on) { mine[k] = s.playedMs || 1; delete mine[k.startsWith(LATE) ? k.slice(LATE.length) : LATE + k]; } else delete mine[k];
    delete all[s.file];
    if (Object.keys(mine).length) all[keyOf(s)] = mine; else delete all[keyOf(s)];
    try { localStorage.setItem(TICKS, JSON.stringify(all)); } catch {  }
  }

  const idOf = s => JSON.stringify([s.file, s.revision, s.modified, s.savedAt, s.size, s.editedAt, s.applied]);
  function data(s) {
    const id = idOf(s), D = R.data;
    if (id in D) return D[id];
    D[id] = null;
    const done = v => { D[id] = v; H().redraw(); };
    fetch('/api/extras/read?what=guard&file=' + encodeURIComponent(s.file)).then(async r => {
      const v = await r.json().catch(() => null);
      return r.ok && v ? v : {problem: v?.error || 'request_failed'};
    }).then(done, () => done({problem: 'request_failed'}));
    return null;
  }

  const isOpen = k => !!R.open[R.slot.file + '|' + k];
  const more = (k, inner) => `<button type="button" class="gd-more" data-gd="open" data-k="${esc(k)}" aria-expanded="${isOpen(k)}">${inner}${ic('chevron-down')}</button>`;
  const ends = i => !!(i.closes || i.t.by || i.t.day);
  function when(i) {
    const n = i.left, c = i.closes ? name(i.closes) : '', by = i.t.by ? name(i.t.by) : '', job = i.t.job ? name(i.t.job) : '', o = i.opens ? name(i.opens) : '';
    const away = n == null ? '' : n === 0 ? ', your next story mission' : `, ${many(n, 'story mission')} away`, soon = i.t.soon ? ', or sooner' : '';
    if (i.state === 'done') return i.skipped ? 'Not in my game' : '';
    if (i.byHand) return 'You marked it as too late';
    if (i.state === 'missed' || i.state === 'passed') return `<span>${i.t.day ? 'Was only there for one in-game day' : i.inside || job ? `Was only in ${c || job}` : by ? `Ended with ${by}` : `Closed at ${c}`}</span>${i.state === 'missed' && i.sure === false ? ' <span class="gd-note">Not in this save now</span>' : ''}`;
    if (i.inside) return `Only in ${c}${away}`;
    if (i.waits) return i.t.day ? `If the call hasn’t come yet, after ${o}` : `Back after ${o}`;
    if (job) return `Only in ${job}`;
    if (i.step) return `Part of it is in ${name(i.step)}${away}`;
    if (i.state === 'later') return !o ? c ? `Closes at ${c}${soon}` : '' : i.t.day ? `Opens after ${o}, then only there for one in-game day after the call` : by ? `Opens after ${o}, ends with ${by}` : c ? `Opens after ${o}, closes at ${c}${soon}` : `Opens after ${o}`;
    if (i.t.day) return 'Only there for one in-game day after the call';
    if (by) return `Do it before ${by}`;
    if (!c) return '';
    if (i.ch === 5) return `Do it before ${c}${away}`;
    return n === 0 ? `Closes with your next story mission, ${c}${soon}` : n == null ? `Closes at ${c}${soon}` : `Closes in ${many(n, 'story mission')}, at ${c}${soon}`;
  }
  function part(i, D) {
    const r = k => (D.ready || []).find(x => x.key === k);
    if (i.part) return `${nf.format(i.part[0])} of ${nf.format(i.part[1])} done`;
    if (i.key === 'ch5_savings' && r('savings')?.have != null) return sumOf(r('savings'));
    if (i.key === 'ch5_love' && r('love')?.have != null) return `${nf.format(r('love').have)} of 4`;
    if (i.key === 'ch5_profiles') return commas(['lucia', 'jason'].map(r).filter(x => x?.have && !x.ok).map(x => `<span data-no-i18n>${x.key === 'lucia' ? 'Lucia' : 'Jason'}: ${esc(PROFILE[x.have] || x.have)}</span>`));
    return '';
  }
  const sumOf = r => r.have > r.need ? usd(r.have) : `${usd(r.have)} of ${usd(r.need)}`;
  function behind(t, id) {
    const S = L()?.sources || {}, g = GRADE[t.grade] || GRADE.split, from = (t.src || []).map(k => S[k]).filter(Boolean), src = 'src:' + id, tale = 'spoil:' + id;
    const links = from.map(([site, url, d]) => `<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer" data-no-i18n>${esc(site)}</a>${d ? ` <small data-no-i18n>${esc(day(d, {month: 'short', day: 'numeric'}))}</small>` : ''}</li>`).join('');
    return `${t.split ? `<p class="gd-split">${esc(t.split)}</p>` : ''}
      <div class="gd-mores">${from.length ? more(src, `<span class="rx-tag ${g[0]}">${g[1]}</span> <span>${many(from.length, 'guide')}</span>`) + (isOpen(src) ? `<ul class="gd-src">${links}</ul>` : '') : ''}${t.spoil
        ? more(tale, '<span>Story detail</span> <em>SPOILER</em>') + (isOpen(tale) ? `<p class="gd-spoil"><b>SPOILER</b> ${esc(t.spoil)}</p>` : '') : ''}</div>`;
  }
  function row(i, D, slim) {
    const t = i.t, id = 'row:' + i.key, on = !slim || isOpen(id), near = i.state === 'open' && (t.day || i.left != null && i.left <= 2), w = when(i), p = part(i, D);
    const own = i.tell === false && i.state !== 'later' && !i.byHand && !(t.once && (i.inside || t.job)), late = i.byHand || own && i.state === 'open' && (t.soon || t.day || t.parts);
    const not = !own && t.skip && !i.other && (i.skipped || i.state === 'open' || i.state === 'missed');
    const worth = i.key === 'ch1_cash' && i.amount ? `${usd(i.amount)} to save` : i.key === 'ch4_bank' && i.amount ? `${usd(i.amount)} locked for a while, not lost` : t.worth;
    const head = `<strong class="gd-t">${esc(t.t)}</strong>${worth && i.state !== 'done' ? ` <span class="gd-worth">${esc(worth)}</span>` : ''}`;
    const flip = (gd, says, is) => `<label class="toggle gd-tick"><input type="checkbox" data-gd="${gd}" data-k="${esc(i.key)}" ${is ? 'checked' : ''}><span class="track" aria-hidden="true"></span> ${says}</label>`;
    const sw = (own || not ? flip('tick', own ? 'I did this' : 'Not in my game', i.state === 'done') : '') + (late ? flip('late', 'Too late', i.byHand) : '');
    const side = slim && sw && i.state !== 'open';
    return `<li class="gd-row is-${esc(i.state)} k-${esc(t.kind)}${near ? ' is-near' : ''}${slim ? ' is-slim' : ''}">
      <span class="gd-ic" aria-hidden="true">${ic(i.state === 'done' ? 'check' : t.icon || ICON[t.kind] || 'flag')}</span>
      <div class="gd-main">${slim ? `<div class="gd-line"><button type="button" class="gd-slim" data-gd="open" data-k="${esc(id)}" aria-expanded="${on}"><span class="gd-head2">${head}</span>${ic('chevron-down')}</button>${side ? sw : ''}</div>` : head}
        ${w || p || i.first?.length ? `<p class="gd-when">${w ? `<span>${near ? ic('time') : ''}${w}</span>` : ''}${p ? `<span class="gd-part">${p}</span>` : ''}${i.first?.length ? `<span class="gd-part">First play ${i.first.map(name).join(', and then ')}</span>` : ''}</p>` : ''}
        ${on ? `<p class="gd-how">${esc(t.how || '')}</p>${behind(t, i.key)}` : ''}
        ${i.back ? `<div class="gd-acts"><button type="button" class="btn small primary" data-gd="back" data-k="${esc(i.back)}">${i.back === 'missables' ? 'Open Missed clothes' : 'Open Missed events'}</button><span class="gd-again"><span>${i.back === 'missables' ? 'You can still get the clothes. Look for' : 'It can be offered again. Look for'}</span> ${name(i.backName)}</span></div>` : ''}
        ${sw && on && !side ? `<div class="gd-acts">${sw}</div>` : ''}</div></li>`;
  }
  const tipRow = (x, id, icon, cls = '') => `<li class="gd-row ${cls}"><span class="gd-ic" aria-hidden="true">${ic(icon)}</span><div class="gd-main"><strong class="gd-t">${esc(x.t)}</strong><p class="gd-how">${esc(x.how || '')}</p>${behind(x, id)}</div></li>`;
  const list = (a, D, slim) => `<ul class="gd-list${slim ? ' is-slim' : ''}">${a.map(i => row(i, D, slim)).join('')}</ul>`;
  const card = (title, n, sub, body, cls = '') => `<section class="panel rx-card gd-card ${cls}"><div class="rx-h"><h3>${title}</h3>${n ? `<i class="gd-count" data-no-i18n>${nf.format(n)}</i>` : ''}</div>${sub ? `<p class="detail">${sub}</p>` : ''}${body}</section>`;
  function fold(k, title, n, body, spoiler) {
    const on = isOpen(k);
    return `<section class="gd-fold${on ? ' is-open' : ''}"><button type="button" class="gd-fold-b" data-gd="open" data-k="${esc(k)}" aria-expanded="${on}"><span>${title}</span>${n ? `<i>${n}</i>` : ''}${spoiler ? '<em>SPOILER</em>' : ''}${ic(on ? 'chevron-down' : 'chevron-right')}</button>${on ? body() : ''}</section>`;
  }

  function headline(D, must, also, own, next) {
    const d = D.door, M = D.money, love = D.love, past = !d || d.passed || D.finished, first = past ? [...must, ...own] : must, n = k => first.filter(i => i.t.kind === k).length;
    const bits = [[n('money'), `${nf.format(n('money'))} for money`], [n('car'), many(n('car'), 'car')], [n('love'), `${nf.format(n('love'))} for the relationship`],
      [n('profile'), 'the criminal profile'], [n('save'), 'your own save'], [also.length, many(also.length, 'small extra')]].filter(b => b[0]).map(b => b[1]);
    const title = D.finished ? 'The story is finished' : !d ? 'No last mission ahead' : d.passed ? `You’re past <span data-no-i18n>${esc(d.title)}</span>` : `Before you start <span data-no-i18n>${esc(d.title)}</span>`;
    const rest = next.some(i => ends(i) && FIRST.includes(i.t.kind));
    const say = first.length ? `<span>${past ? 'Still open:' : 'Not yet. Still open:'}</span> ${commas(bits.map(b => `<b>${b}</b>`))}`
      : own.length ? `${rest ? 'Nothing has to be done before this mission right now, but more comes up.' : also.length || next.some(i => i.closes) ? 'Only small extras are left before this mission.' : 'Nothing is left to do before this mission.'} What has its own deadline is further down.`
      : rest ? 'Nothing urgent right now, but more comes up in this chapter.'
        : also.length ? 'Nothing left here costs you money or the relationship. The rest is up to you.'
          : next.length ? 'Nothing to do right now. Only small things come up later in this chapter.' : past ? 'Nothing left here has a deadline.' : 'Nothing is left open. You can go on.';
    const far = past || d.left == null ? '' : d.left === 0 ? 'It is your next story mission' : `${many(d.left, 'story mission')} away${d.next ? `, next is <span data-no-i18n>${esc(d.next)}</span>` : ''}`;
    const sum = [...must, ...also, ...next].filter(i => i.closes).reduce((a, i) => a + i.cash, 0), goal = (D.ready || []).find(r => r.key === 'savings');
    const top = D.chapter === 5 && !past && goal?.have < goal?.need ? ['Still needed in Family Savings', goal.need - goal.have, ''] : sum ? ['Money still at stake in this chapter', sum, 'Rough total of what closes in this chapter'] : null;
    const pocket = M ? (M.pocket?.lucia || 0) + (M.pocket?.jason || 0) : 0;
    const hearts = love ? [1, 2, 3, 4].map(x => `<i class="${x <= love.level ? 'on' : ''}">${ic('heart')}</i>`).join('') : '';
    return `<section class="gd-head ${first.length ? 'is-wait' : past || rest ? '' : 'is-clear'}">
      <div class="gd-say"><p class="gd-eye">${D.chapter ? `Chapter ${nf.format(D.chapter)}` : 'Story'}</p><h3>${title}</h3>
        ${far ? `<p class="gd-far">${ic('flag')}<span>${far}</span></p>` : ''}<p class="gd-verdict">${ic(first.length ? 'danger' : rest ? 'info' : 'check-circle')}<span>${say}</span></p>
        <p class="gd-read"><span class="risk tested">${H().sign('tested')}Read only, changes nothing</span></p></div>
      ${top ? `<dl class="gd-top"><dt>${top[0]}</dt><dd class="gd-cash">${usd(top[1])}</dd>${top[2] ? `<dd class="gd-from">${top[2]}</dd>` : ''}</dl>` : ''}
      <dl class="gd-nums">
        <div><dt>Relationship</dt><dd>${love ? `<span class="gd-hearts" role="img" aria-label="${love.level} of ${love.of}">${hearts}</span><small>${commas([`<span>${nf.format(love.level)} of ${nf.format(love.of)}</span>`, `<span data-no-i18n>${esc(LEVELS[love.level] || '')}</span>`])}</small>` : 'Not in this save'}</dd></div>
        ${M ? `<div><dt>In your pockets</dt><dd class="gd-cash">${usd(pocket)}</dd></div><div><dt>Bank and stash</dt><dd class="gd-cash">${usd((M.bank || 0) + (M.stash || 0))}</dd></div><div><dt>Family Savings</dt><dd class="gd-cash">${usd(M.savings)}</dd></div>` : ''}
      </dl></section>`;
  }

  function ready(D, saved) {
    const NAME = {savings: ['cash', 'Family Savings'], love: ['heart', 'Relationship'], lucia: ['user', 'Lucia’s criminal profile'], jason: ['user', 'Jason’s criminal profile'], abe: ['cash', 'Cash for the lawyer'], save: ['save', 'Your own save']};
    const tiles = [...(D.ready || []), {key: 'save', ok: saved, have: saved ? 'Made' : 'Not made yet'}].map(r => {
      const x = NAME[r.key] || ['flag', r.key], sum = r.need > 9, share = typeof r.need === 'number' ? Math.max(0, Math.min(100, 100 * (+r.have || 0) / r.need)) : r.ok ? 100 : 0;
      const val = r.have == null ? 'Not in this save' : sum ? sumOf(r) : r.key === 'love' ? `${nf.format(r.have)} of 4` : r.key === 'save' ? r.have : `<span data-no-i18n>${esc(PROFILE[r.have] || r.have)}</span>`;
      return `<li class="${r.ok ? 'is-ok' : ''}"><span aria-hidden="true">${ic(r.ok ? 'check' : x[0])}</span><div><strong>${esc(x[1])}</strong><small>${val}</small>${r.key === 'lucia' || r.key === 'jason' ? r.ok ? '' : '<small>Needs Professional</small>' : ''}<u aria-hidden="true"><b style="inline-size:${share.toFixed(1)}%"></b></u></div></li>`; }).join('');
    const steps = (L()?.ending || []).map((e, n) => `<li${e.note ? ' class="is-note"' : ''}>${e.note ? `<span class="gd-ic" aria-hidden="true">${ic('info')}</span>` : ''}<strong class="gd-t">${esc(e.t)}</strong><p>${esc(e.how || '')}</p>${behind(e, 'end' + n)}</li>`).join('');
    return `<ul class="gd-ready">${tiles}</ul>${steps ? fold('steps', 'What to press in the finale', '', () => `<ol class="gd-steps">${steps}</ol>`, true) : ''}`;
  }

  function html(s) {
    R.slot = s;
    const D = data(s), A = L();
    const plain = t => `<div class="gd">${card('Chapter guard', 0, '', `<p class="detail">${t}</p>`)}</div>`;
    if (!A || !A.items) return plain('The list didn’t load. Reload the page.');
    if (!D) return plain(`${ic('spinner')} Reading this save…`);
    if (D.problem) return plain(D.problem === 'no_story' ? 'This save doesn’t say how far the story is, so there is nothing to guard yet. Pick a save from later in the story.' : `Couldn’t read this save. <span data-no-i18n>(${esc(D.problem)})</span>`);
    const mine = ticksOf(s), now = D.chapter || 99;
    const all = (D.items || []).filter(i => A.items[i.key]).map(i => {
      const w = A.items[i.key], ask = i.tell === false && i.state !== 'later', other = !!(w.skip && w.skip !== true && mine[w.skip]);
      const skipped = !!(w.skip && i.tell !== false && i.state !== 'done' && (mine[i.key] || other)), byHand = ask && !mine[i.key] && !!mine[LATE + i.key];
      const state = skipped || (ask && mine[i.key]) ? 'done' : byHand ? 'missed' : i.state, t = i.late && w.late && state !== 'done' ? {...w, ...w.late} : w;
      return {...i, t, state, skipped, other, byHand, cash: i.key === 'ch1_cash' ? i.amount || 0 : t.cash || 0};
    });
    const sort = a => a.sort((x, y) => (x.left ?? 99) - (y.left ?? 99) || RANK.indexOf(x.t.kind) - RANK.indexOf(y.t.kind));
    const seen = all.filter(i => i.ch <= now && !(i.t.once && !i.byHand && (i.state === 'passed' || i.state === 'missed'))), is = (...st) => seen.filter(i => st.includes(i.state)), first = i => FIRST.includes(i.t.kind);
    const open = sort(is('open')), must = open.filter(i => i.closes && first(i)), also = open.filter(i => i.closes && !first(i)), own = open.filter(i => ends(i) && !i.closes);
    const any = open.filter(i => !ends(i) && !(i.key === 'any_tree' && D.love?.level >= 4));
    const next = sort(is('later').filter(i => i.ch || i.waits)), back = a => a.sort((x, y) => (y.ch || 9) - (x.ch || 9));
    const gone = back(is('missed')), unsure = back(is('passed')), done = back(is('done')), later = [...new Set(all.filter(i => i.ch > now).map(i => i.ch))].sort(), safe = (A.safe || []).filter(x => !x.ch || x.ch <= now);
    return `<div class="gd">${headline(D, must, also, own, next)}
      ${must.length ? card('Do these first', must.length, must.some(i => i.ch === 5) ? 'Get these ready before the finale.' : `Money, cars and time together.${must.length > 1 ? ' The soonest to close is on top.' : ''}`, list(must, D), 'is-must') : ''}
      ${also.length ? card(must.length ? 'Then these, if you want them' : 'If you want them', also.length, 'Guns, clothes and scenes. Press one to see how.', list(also, D, true)) : ''}
      ${own.length ? card('With their own deadline', own.length, 'No story mission closes these, but they don’t wait for you.', list(own, D), 'is-must') : ''}
      ${next.length ? card('Coming up in this chapter', next.length, 'Not open yet. Know them before you get there. An hourglass on the game’s map means that a job goes away soon.', list(next, D, true)) : ''}
      ${any.length ? card('Any time', any.length, 'No story mission closes these, but most give you only one try, so read how first.', list(any, D, true)) : ''}
      <div class="gd-folds">
      ${gone.length ? fold('missed', 'Missed', nf.format(gone.length), () => list(gone, D, true)) : ''}
      ${unsure.length ? fold('unsure', 'Not sure', nf.format(unsure.length), () => `<p class="detail">Their time is over and the save can’t show if you did them. Switch on what you did.</p>${list(unsure, D, true)}`) : ''}
      ${done.length ? fold('done', 'Done', nf.format(done.length), () => list(done, D, true)) : ''}
      ${later.map(c => { const a = sort(all.filter(i => i.ch === c)); return fold('ch' + c, `Chapter ${nf.format(c)}`, many(a.length, 'thing'), () => list(a, D, true), true); }).join('')}
      ${safe.length ? fold('safe', 'Looks missable, but isn’t', nf.format(safe.length), () => `<ul class="gd-list">${safe.map((x, n) => tipRow(x, 'safe' + n, 'check')).join('')}</ul>`) : ''}
      ${(D.ready || []).length ? fold('ending', 'Ready for the best ending?', '', () => ready(D, !!mine.ch5_save), true) : ''}</div>
      ${(A.raise || []).length && (!D.love || D.love.level < 4) ? card('Raise the relationship', 0, 'These work in most of the story.', `<ul class="gd-list gd-raise">${A.raise.map((r, n) => tipRow(r, 'raise' + n, 'heart', 'k-love')).join('')}</ul>`) : ''}
      <p class="gd-foot"><span>Last checked:</span> <span data-no-i18n>${esc(day(A.checked))}</span> · <span>Game patch:</span> <span data-no-i18n>${esc(A.patch)}, ${esc(day(A.patchDate))}</span> · <span>Guides can be wrong, so keep your own save before the last mission of each chapter.</span></p></div>`;
  }

  const at = (kind, k) => k && document.querySelector(`[data-gd="${kind}"][data-k="${CSS.escape(k)}"]`);
  function again(kind, k, show) {
    H().redraw();
    requestAnimationFrame(() => {
      const el = at(kind, k);
      el?.focus({preventScroll: true});
      if (show) el?.closest('.gd-row, .gd-fold, li')?.scrollIntoView({block: 'nearest'});
    });
  }
  const mark = (k, on) => { tick(R.slot, k, on); R.last = on ? k : null; };
  document.addEventListener('click', e => {
    if (e.target.closest?.('[data-act="gd-undo"]')) {
      const k = R.last;
      e.target.closest('.toast')?.classList.remove('show');
      if (k && R.slot) { mark(k, false); const l = k.startsWith(LATE); again(l ? 'late' : 'tick', l ? k.slice(LATE.length) : k); }
      return;
    }
    const b = e.target.closest?.('button[data-gd]');
    if (!b) return;
    const {gd, k} = b.dataset;
    if (gd === 'open') { const id = R.slot.file + '|' + k, on = !R.open[id]; if (on) R.open[id] = 1; else delete R.open[id]; again(gd, k, on); }
    else if (gd === 'back') {
      const go = () => { if (k === 'missables') { globalThis.SGExtras?.sub('missables'); H().go('extras'); } else H().findGo({tab: 'completion', find: 'Missed events'}); };
      if (globalThis.SGShell?.visit) globalThis.SGShell.visit(go, {k: 'guard'}); else go();
    }
  });
  document.addEventListener('change', e => {
    const b = e.target.closest?.('input[data-gd]');
    if (!b) return;
    const {gd, k} = b.dataset, all = [...(b.closest('ul')?.querySelectorAll('input[data-gd]') || [])].filter(x => x === b || x.dataset.k !== k), n = all.indexOf(b), to = all[n + 1] || all[n - 1];
    mark(gd === 'late' ? LATE + k : k, b.checked);
    H().toast(!b.checked ? 'Back on the list.' : gd === 'late' ? 'Moved to Missed, further down.' : 'Moved to Done, further down.', 'ok', b.checked ? {act: 'gd-undo', label: H().T('Undo')} : undefined);
    again(to?.dataset.gd, to?.dataset.k);
  });

  globalThis.SGExtrasGuard = {html};
})();
