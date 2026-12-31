(() => {
  'use strict';
  const H = () => globalThis.SGExtrasHost;
  const T = s => (H().T || (x => x))(s);
  const esc = s => H().esc(s), ic = n => H().ic(n);
  const draftX = file => (H().draftOf(file).extras ||= {});
  const picked = (file, k) => H().draftOf(file).extras?.[k];
  const tidyX = file => { const d = H().draftOf(file); if (d.extras && !Object.keys(d.extras).length) delete d.extras; };
  const badge = () => `<span class="risk caution">${H().sign('caution')}${esc(T('Experimental, back up first'))}</span>`;
  const done = msg => { H().redraw(); H().toast(msg, 'ok'); };
  const fail = code => { H().redraw(); H().toast(T(SAY[code] || 'That didn’t work. Try it again.'), /^replay_(same|nothing)$/.test(code) ? 'info' : 'error'); };
  const kept = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch {  } return null; };
  const ask = async body => { const r = await H().api('/api/extras/play', body); if (r?.refused) throw Object.assign(new Error(r.refused), {code: r.refused}); return r; };
  const card = (title, what, body, more) => `<section class="panel rx-card pl-card"><div class="rx-h"><h3>${esc(T(title))}</h3>${more ? '' : badge()}</div>${what ? `<p class="detail">${esc(T(what))}</p>` : ''}${body}</section>`;
  const autoNote = s => H().isAuto(s) ? `<div class="callout"><strong>${esc(T('This is the Autosave.'))}</strong> ${esc(T('Pick a manual save.'))}</div>` : '';
  const loading = () => `<p class="detail">${ic('spinner')} ${esc(T('Reading this save…'))}</p>`;
  const btn = (act, text, o = {}) => `<button type="button" class="btn${o.kind ? ' ' + o.kind : ''}" data-pl="${act}"${Object.entries(o.data || {}).map(([k, v]) => ` data-${k}="${esc(String(v))}"`).join('')}${o.on === undefined ? '' : ` aria-pressed="${o.on}"`} ${o.off ? 'disabled' : ''}>${o.icon ? ic(o.icon) : ''}${esc(T(text))}</button>`;
  const SAY = {replay_same: 'These two saves are at the same place in the story.', replay_unread: 'The story in that save can’t be read.',
    replay_nothing: 'Your older save already has all of this.', replay_failed: 'These two saves don’t fit together, so nothing was changed.',
    challenge_code: 'That code isn’t right. Check it letter by letter.', challenge_newer: 'That code is from a newer version. Update the app first.',
    challenge_unread: 'The counts of the game can’t be read in this save.'};

  const R = {read: {}, routine: {}, story: {}, look: null, plan: null, mission: '', put: '', open: null, say: {}, made: null, how: false};
  const stamp = file => { const s = H().slotOf?.(file); return `${file}|${s?.savedAt || ''}|${s?.modifiedAt || s?.modified || ''}|${s?.size || ''}`; };
  function read(what, file) {
    const k = `${what}|${stamp(file)}`;
    if (k in R.read) return R.read[k];
    R.read[k] = undefined;
    H().api(`/api/extras/read?what=${what}&file=${encodeURIComponent(file)}`).then(v => { R.read[k] = v; }, e => { R.read[k] = {problem: e.code || 'request_failed'}; }).then(() => H().redraw());
    return undefined;
  }

  const EFFECT = {normal: 'Normal', endless: 'Endless ammo', silent: 'Silent and endless ammo'};
  const gunPicks = file => picked(file, 'guneffects')?.guns || {};
  function setGuns(file, C, who, to) {
    const all = {...gunPicks(file)}, mine = {...all[who]}, was = Object.fromEntries(C.guns.map(g => [g.id, g.state]));
    for (const [id, v] of Object.entries(to)) if (v === was[id]) delete mine[id]; else mine[id] = v;
    if (Object.keys(mine).length) all[who] = mine; else delete all[who];
    const x = draftX(file);
    if (Object.keys(all).length) x.guneffects = {experimental: true, guns: all}; else delete x.guneffects;
    tidyX(file);
  }
  const allTo = (C, v) => Object.fromEntries(C.guns.filter(g => g.can.length && (v === 'normal' || g.can.includes(v))).map(g => [g.id, v]));
  function gunsHtml(s) {
    const file = s.file, D = read('guneffects', file);
    const people = D === undefined ? loading() : D.problem ? `<p class="detail">${esc(T('The guns in this save can’t be read.'))}</p>` : D.characters.map(C => {
      const mine = gunPicks(file)[C.key] || {}, some = C.guns.some(g => g.can.length);
      const row = g => { const now = mine[g.id] ?? g.state, fixed = !g.can.length;
        const told = fixed ? (g.state === 'story' ? 'The story made this gun special. It stays as it is.' : 'This kind can’t be changed.') : now === 'normal' ? '' : g.seen.includes(now) ? 'Tested on a PS5' : 'Not tried on this gun yet';
        return `<li><div><b>${esc(T(g.label))}</b>${told ? `<small class="${g.seen.includes(now) ? 'is-ok' : ''}">${esc(T(told))}</small>` : ''}</div>
          ${fixed ? '' : `<select data-pl-gun="${esc(g.id)}" data-who="${C.key}" aria-label="${esc(T(g.label))}">${['normal', ...g.can].map(k => `<option value="${k}"${k === now ? ' selected' : ''}>${esc(T(EFFECT[k]))}</option>`).join('')}</select>`}</li>`; };
      return `<div class="pl-who"><h4 data-no-i18n>${esc(C.name)}</h4>${C.problem ? `<p class="detail">${esc(T('The guns in this save can’t be read.'))}</p>` : !C.guns.length ? `<p class="detail">${esc(T('No guns yet.'))}</p>`
        : `${some ? `<div class="cf-row">${['silent', 'endless', 'normal'].map(k => btn('guns-all', {silent: 'All silent', endless: 'All endless', normal: 'All normal'}[k], {kind: 'small', data: {who: C.key, to: k}})).join('')}</div>` : ''}
        <ul class="pl-guns" role="list">${C.guns.map(row).join('')}</ul>`}</div>`; }).join('');
    return card('Silent guns', 'The ammo should never run out, and with Silent nobody should react to your shots.', `${autoNote(s)}${people}
      <p class="detail">${esc(T('Experimental: use a spare save first.'))}</p>
      <p class="detail">${esc(T('It works if the weapon wheel shows a minus number for the spare ammo. Putting the gun in a trunk can undo it.'))}</p>`);
  }

  const STEPS = [['ammo', 'Full ammo', 1], ['items', 'Full snacks and first aid', 1], ['health', 'Full health and armour', 1], ['vest', 'Body armour kept ready', 1], ['focus', 'Full Focus meter', 1],
    ['needs', 'No hunger or tiredness', 1], ['cars', 'Cars repaired, full tank and clean', 1], ['cash', 'Full pockets', 0], ['waits', 'Robbery and gang places ready again', 0], ['gunfx', 'Silent guns and endless ammo', 0], ['morning', 'Eight in the morning', 0]];
  const ticked = () => { const k = kept('vv-routine'); return Array.isArray(k) ? STEPS.map(x => x[0]).filter(x => k.includes(x)) : STEPS.filter(x => x[2]).map(x => x[0]); };
  const STATE = {done: ['', ''], already: ['is-same', 'Already so'], cannot: ['is-no', 'Not possible in this save']};
  const plain = x => typeof x === 'number' ? H().nf.format(Math.round(x)) : T({on: 'On', off: 'Off'}[x] || String(x ?? ''));
  const whose = l => { const m = /^(.+) \((Lucia|Jason)\)$/.exec(l); return m ? `${T(m[1])} (${m[2]})` : T(l); };
  function askSteps(file, ids) {
    const k = stamp(file), box = (R.routine[k] ||= {});
    if (box.busy) return box;
    const next = ids.find(i => !(i in box));
    if (!next) return box;
    box.busy = true;
    H().api(`/api/extras/read?what=routine-${next}&file=${encodeURIComponent(file)}`).then(v => { box[next] = v.steps[0]; }, () => { box[next] = {state: 'cannot', changes: []}; }).then(() => { box.busy = false; H().redraw(); });
    return box;
  }
  function setRoutine(file, ids) {
    const x = draftX(file);
    if (ids.length) x.routine = {experimental: true, steps: ids}; else delete x.routine;
    tidyX(file);
  }
  const newest = () => (H().S.state?.slots || []).filter(x => !x.decrypt && !H().isAuto(x)).sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')))[0];
  function routineHtml(s) {
    const file = s.file, ids = ticked(), box = askSteps(file, ids), on = !!picked(file, 'routine'), auto = H().isAuto(s), last = newest();
    const row = ([id, name]) => { const tick = ids.includes(id), x = box[id], [cls, say] = tick && x ? STATE[x.state] : ['', ''];
      return `<li class="${cls}"><label class="pl-tick"><input type="checkbox" data-pl-step="${id}" ${tick ? 'checked' : ''}><b>${esc(T(name))}</b></label>
        ${tick && !x ? `<small>${ic('spinner')}</small>` : say ? `<small>${esc(T(say))}</small>` : ''}
        ${tick && x?.changes.length ? `<details><summary>${esc(T('What changes'))}</summary><ul>${x.changes.map(c => `<li><span>${esc(whose(c.label))}</span>${c.from === '' && c.to === '' ? '' : ` <span data-no-i18n dir="ltr">${esc(plain(c.from))} → ${esc(plain(c.to))}</span>`}</li>`).join('')}</ul></details>` : ''}</li>`; };
    return card('My routine', 'Tick what you do every time. From then on it is one press, here or on the first page, under This save.', `${autoNote(s)}
      ${last && last.file !== file && !auto ? `<div class="callout">${esc(T('You have a newer save.'))} ${btn('open', 'Open the newest', {kind: 'small', data: {file: last.file}})}</div>` : ''}
      <div class="cf-row">${btn('routine', on ? 'Take my routine off' : 'Do my routine', {kind: on ? '' : 'primary', icon: on ? 'restore' : 'check', on, off: !on && (auto || !ids.length)})}</div>
      <ul class="pl-steps" role="list">${STEPS.map(row).join('')}</ul>`);
  }
  function doRoutine(file) {
    const on = !!picked(file, 'routine'), ids = ticked();
    if (!on && !ids.length) return;
    setRoutine(file, on ? [] : ids);
    done(T(on ? 'My routine is off again.' : 'My routine is on. Press Save when you’re ready.'));
  }
  const homeBtn = s => !ticked().length || H().isAuto(s) || s.decrypt ? '' : btn('routine', picked(s.file, 'routine') ? 'My routine is on' : 'My routine', {icon: 'check', on: !!picked(s.file, 'routine')});

  const slotName = f => { const s = H().slotOf(f); return s ? `${T(H().label(s))}: ${H().missionName(s)}` : ''; };
  const all = () => (H().S.state?.slots || []).map(s => stamp(s.file)).join();
  function story() {
    const k = all();
    if (!(k in R.story)) {
      R.story = {[k]: undefined}; R.plan = null; R.look = null;
      ask({do: 'story'}).then(v => { R.story[k] = v; }, e => { R.story[k] = {problem: e.code || 'request_failed'}; }).then(() => H().redraw());
    }
    return R.story[k];
  }
  const BRINGS = {money: 'Money', skills: 'Skills', guns: 'Guns', parts: 'Gun parts', clothes: 'Clothes', tattoos: 'Tattoos', cars: 'Vehicles', garages: 'Garages'};
  const STAYS = {gear_up: 'Long guns for Jason, until he buys his first one in the story', story: 'Clothes a later mission gives', watches: 'Luxury watches from the gang hideouts',
    chapter: 'Cars and garages, until Chapter 2', story_garage: 'Homes the story gives', no_spot: 'Cars with no free garage spot', cant_share: 'Cars that can’t move between saves',
    not_offered: 'Things this app can’t add safely', full: 'What that save has no room for', limit: 'Money over that save’s limit'};
  function planHtml(P) {
    const list = (o, names, cls) => Object.entries(o).filter(([k]) => names[k] || k.startsWith('part_')).map(([k, n]) => `<li class="${cls}">${ic(cls ? 'x' : 'check')}<div><b>${esc(T(names[k] || BRINGS[k.slice(5)] || k))}</b>${k === 'limit' || k === 'money' ? `<small data-no-i18n>$${H().nf.format(n)}</small>` : k.startsWith('part_') || k === 'skills' ? '' : `<small data-no-i18n>${H().nf.format(n)}</small>`}</div></li>`).join('');
    const stays = list(P.stays, STAYS, 'is-no');
    return `<h4>${esc(T('Comes with you'))}</h4><ul class="cf-steps" role="list">${list(P.brings, BRINGS, '')}</ul>
      ${stays ? `<h4>${esc(T('Stays behind'))}</h4><ul class="cf-steps" role="list">${stays}</ul>` : ''}
      <div class="cf-row">${btn('replay-put', 'Put it in that save', {kind: 'primary', icon: 'check'})}</div>`;
  }
  function replayHtml(s) {
    const D = story(), what = 'Your older save gives the story, your main save gives the money, guns, clothes and cars. Both saves stay, only the older one changes.';
    if (D === undefined) return card('Replay a mission', what, loading());
    if (D.problem) return card('Replay a mission', what, `<p class="detail">${esc(T(SAY.replay_unread))}</p>`);
    const last = D.points.filter(p => D.done.includes(p.id));
    if (!last.length) return card('Replay a mission', what, `<p class="detail">${esc(T('No mission is finished in these saves yet.'))}</p>`);
    const m = last.find(p => p.id === R.mission), by = Map.groupBy ? Map.groupBy(last, p => p.chapter) : last.reduce((o, p) => o.set(p.chapter, [...(o.get(p.chapter) || []), p]), new Map());
    const pick = `<label class="pl-pick"><span>${esc(T('Mission'))}</span><select data-pl-mission><option value="">${esc(T('Pick a mission you finished'))}</option>${[...by].map(([c, list]) => `<optgroup label="${esc(T(`Chapter ${c}`))}">${list.map(p => `<option value="${esc(p.id)}"${p === m ? ' selected' : ''} data-no-i18n>${p.save ? '' : '– '}${esc(p.title)}</option>`).join('')}</optgroup>`).join('')}</select></label>${last.some(p => !p.save) ? `<p class="detail">${esc(T('Missions with a dash have no save to start from yet.'))}</p>` : ''}`;
    let body = '';
    if (m?.save) {
      body = `<p class="pl-from"><small>${esc(T('Start from'))}</small><b data-no-i18n>${esc(slotName(m.save))}</b><small>${esc(T(m.before > 1 ? `${m.before} missions before it` : m.before ? 'One mission before it' : 'Right before it'))}</small></p>
        <p class="pl-from"><small>${esc(T('Your things from'))}</small><b data-no-i18n>${esc(slotName(D.main))}</b></p>
        ${R.plan?.busy ? `<p class="detail">${ic('spinner')} ${esc(T('Working it out on a copy…'))}</p>` : R.plan?.for === m.save ? planHtml(R.plan.is) : R.put === stamp(m.save) ? `<div class="callout">${esc(T('Your things are in that save now. Press Save, send it back, then load it in the game.'))}</div>` : `<div class="cf-row">${btn('replay-plan', 'Show what comes with me', {kind: 'primary'})}</div>`}`;
    } else if (m) {
      const L = R.look?.for === m.id ? R.look : null;
      body = L?.found ? `<div class="callout">${esc(T('An older download has one:'))} <b data-no-i18n>${esc(L.found.title)}</b> ${H().saved(L.found.savedAt)}<br>${esc(T('Put it back with Restore an older save, in the Xbox part. Then open this page again.'))}</div>`
        : L?.busy ? `<p class="detail">${ic('spinner')} ${esc(T('Looking through your older downloads…'))}</p>`
        : `<p class="detail">${esc(T('None of your open saves is from just before this mission.'))} ${esc(T(L ? 'Your older downloads have none either.' : 'Tip: keep a manual save before a big mission.'))}</p>${!L && D.kept.length ? `<div class="cf-row">${btn('replay-look', 'Look in older downloads', {data: {id: m.id}})}</div>` : ''}`;
    }
    return card('Replay a mission', what, pick + body + `<p class="detail">${esc(T('Experimental: copy the older save to a spare slot in the game first.'))}</p>`);
  }
  const NEAR = 12;
  async function lookBack(D, id) {
    const ids = D.points.map(p => p.id), before = ids.slice(0, ids.indexOf(id));
    const L = R.look = {for: id, busy: true, found: null};
    H().redraw();
    let best = null;
    for (const b of D.kept) {
      const r = await ask({do: 'kept', backup: b}).catch(() => null);
      if (R.look !== L) return;
      for (const s of r?.saves || []) { const left = before.filter(x => !s.done.includes(x)).length; if (!s.done.includes(id) && left <= NEAR && (!best || left < best.left)) best = {...s, left}; }
      if (best?.left === 0) break;
    }
    Object.assign(L, {busy: false, found: best});
    H().redraw();
  }

  const GOALS = {earn: ['Earn money', 'Earn ${0}', [10000, 50000, 100000, 250000]], cars: ['Steal cars', 'Steal {0} cars', [5, 10, 25, 50]], registers: ['Rob cash registers', 'Rob {0} cash registers', [3, 5, 10, 20]],
    escape: ['Lose wanted stars', 'Lose {0} wanted stars', [5, 10, 20, 40]], enemies: ['Take down enemies', 'Take down {0} enemies', [10, 25, 50, 100]]};
  const TIMES = [[0, 'No limit'], [30, '30 minutes'], [60, '60 minutes'], [120, '120 minutes'], [240, '240 minutes']];
  const PLACES = [[null, 'No change'], ['s1777_1139', 'Vice City'], ['s-3173_-6659', 'Leonida Keys'], ['g-6745_4035', 'Port Gellhorn']];
  const HOURS = [[null, 'No change'], [8, 'Morning'], [13, 'Afternoon'], [22, 'Night']];
  const CASH = [[null, 'No change'], [0, '$0'], [100, '$100'], [1000, '$1,000']];
  const BODY = [[null, 'No change'], ['weak', 'Weak, no armour'], ['top', 'Everything maxed']];
  const F = {goal: 'earn', amount: 50000, minutes: 60, noDeaths: true, noArrests: false, start: {money: null, spot: null, hour: null, body: null}};
  const goalText = c => T(GOALS[c.goal][1].replace('{0}', H().nf.format(c.amount)));
  const rules = c => [c.minutes ? T(`Within ${c.minutes} minutes of play`) : '', c.noDeaths ? T('Without dying') : '', c.noArrests ? T('Without getting arrested') : ''].filter(Boolean);
  const mine = () => { const l = kept('vv-challenges'); return Array.isArray(l) ? l.filter(x => x?.code && x.counts && x.challenge && GOALS[x.challenge.goal]) : []; };
  const pickOf = (k, name, list, now) => `<label class="pl-pick"><span>${esc(T(name))}</span><select data-pl-ch="${k}">${list.map(([v, t], i) => `<option value="${i}"${v === now ? ' selected' : ''}>${esc(T(t))}</option>`).join('')}</select></label>`;
  const LISTS = {goal: () => Object.entries(GOALS).map(([k, g]) => [k, g[0]]), amount: () => GOALS[F.goal][2].map(n => [n, (F.goal === 'earn' ? '$' : '') + H().nf.format(n)]), minutes: () => TIMES, money: () => CASH, spot: () => PLACES, hour: () => HOURS, body: () => BODY};
  const STATES = {won: ['won', 'Done! You won.'], lost: ['lost', 'Not this time.'], going: ['', 'Still going.'], not_yet: ['', 'Play first, save in the game, then open the newer save here.']};
  const BROKE = {time: 'The time ran out.', deaths: 'You died.', arrests: 'You got arrested.'};
  function challengeHtml(s) {
    const file = s.file, auto = H().isAuto(s), O = R.open, on = picked(file, 'challenge')?.code, list = mine();
    const tick = (k, name) => `<label class="pl-tick"><input type="checkbox" data-pl-rule="${k}" ${F[k] ? 'checked' : ''}><b>${esc(T(name))}</b></label>`;
    const make = `<div class="pl-form">${pickOf('goal', 'Goal', LISTS.goal(), F.goal)}${pickOf('amount', 'How much', LISTS.amount(), F.amount)}${pickOf('minutes', 'Play time', TIMES, F.minutes)}</div>
      <div class="pl-ticks">${tick('noDeaths', 'Without dying')}${tick('noArrests', 'Without getting arrested')}</div>
      <details data-pl-how ${R.how ? 'open' : ''}><summary>${esc(T('How they start'))}</summary><div class="pl-form">${pickOf('money', 'Money', CASH, F.start.money)}${pickOf('spot', 'Start place', PLACES, F.start.spot)}${pickOf('hour', 'Time of day', HOURS, F.start.hour)}${pickOf('body', 'Lucia and Jason', BODY, F.start.body)}</div></details>
      <div class="cf-row">${btn('ch-make', 'Make a code', {kind: 'primary'})}</div>
      ${R.made ? `<div class="pl-code"><output data-no-i18n dir="ltr">${esc(R.made)}</output>${btn('ch-copy', 'Copy code', {icon: 'copy'})}</div>` : ''}`;
    const got = O?.busy ? `<p class="detail">${ic('spinner')} ${esc(T('Reading this save…'))}</p>` : O?.problem ? `<p class="detail pl-bad" role="alert">${esc(T(SAY[O.problem] || SAY.challenge_code))}</p>` : O?.is ? told(O.is.challenge)
      + (O.is.steps.length ? `<h4>${esc(T('How you start'))}</h4><ul class="cf-steps" role="list">${O.is.steps.map(x => `<li class="${STATE[x.state][0]}">${ic(x.state === 'cannot' ? 'x' : 'check')}<div><b>${esc(T(x.what))}</b>${STATE[x.state][1] ? `<small>${esc(T(STATE[x.state][1]))}</small>` : ''}</div></li>`).join('')}</ul>` : '')
      + `<div class="cf-row">${btn('ch-start', 'Start on this save', {kind: 'primary', icon: 'check', off: auto})}</div>` : '';
    const play = `${autoNote(s)}<form class="cf-row" data-pl-form><input type="text" id="pl-code" value="${esc(R.typed || '')}" placeholder="VV-" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="${esc(T('Challenge code'))}" data-no-i18n dir="ltr"><button class="btn">${esc(T('Open'))}</button></form>${got}`;
    const row = (x, i) => { const J = R.say[x.code], [cls, say] = J ? STATES[J.state] : ['', ''];
      return `<li class="pl-mine ${cls}">${told(x.challenge)}<small data-no-i18n dir="ltr">${esc(x.code)}</small>
        ${J ? `<p class="pl-res" role="status"><b>${esc(T(say))}</b> ${J.state === 'not_yet' ? '' : `<span data-no-i18n>${x.challenge.goal === 'earn' ? '$' : ''}${H().nf.format(J.done)} / ${x.challenge.goal === 'earn' ? '$' : ''}${H().nf.format(J.amount)}</span> · <span>${esc(T(`${J.minutes} minutes played`))}</span>`} ${J.broke.map(k => esc(T(BROKE[k]))).join(' ')}</p>` : ''}
        <div class="cf-row">${btn('ch-check', 'How did I do?', {kind: 'primary small', data: {i}})}${on === x.code ? btn('ch-off', 'Remove its start', {kind: 'small'}) : ''}${btn('ch-drop', 'Remove', {kind: 'small quiet', data: {i}})}</div></li>`; };
    return `${list.length ? card('Your challenges', 'Play, save in the game, open the newer save here, then press the button.', `<ul class="pl-list" role="list">${list.map(row).join('')}</ul>`) : ''}
      ${card('Play a code', 'A friend sent you one? Put it in here.', play, !!list.length)}${card('Make a challenge', 'Your friend gets a short code. There is nothing about you in it.', make, true)}`;
  }
  const told = c => `<p class="pl-goal"><b>${esc(goalText(c))}</b>${rules(c).map(r => `<span>${esc(r)}</span>`).join('')}</p>`;

  const fileOf = () => H().S.slot || '';
  const PAGES = {gunfx: gunsHtml, routine: routineHtml, replay: replayHtml, challenge: challengeHtml};
  const html = (k, s) => `<div class="pl">${PAGES[k](s)}</div>`;
  document.addEventListener('change', e => {
    const x = e.target, d = x.dataset || {}, file = H() && fileOf();
    if (!file) return;
    if (d.plGun) { const C = read('guneffects', file)?.characters?.find(c => c.key === d.who); if (C) setGuns(file, C, d.who, {[d.plGun]: x.value}); }
    else if (d.plStep) {
      const ids = ticked(), now = STEPS.map(y => y[0]).filter(y => y === d.plStep ? x.checked : ids.includes(y));
      kept('vv-routine', now);
      if (picked(file, 'routine')) setRoutine(file, now);
    } else if ('plMission' in d) { R.mission = x.value; R.plan = null; R.look = null; }
    else if (d.plCh) {
      const v = LISTS[d.plCh]()[+x.value][0];
      if (d.plCh in F.start) F.start[d.plCh] = v; else F[d.plCh] = v;
      if (d.plCh === 'goal') F.amount = GOALS[v][2][1];
      R.made = null;
    } else if (d.plRule) { F[d.plRule] = x.checked; R.made = null; }
    else return;
    H().redraw();
  });
  document.addEventListener('toggle', e => { if ('plHow' in (e.target.dataset || {}) && e.target.isConnected) R.how = e.target.open; }, true);
  async function openCode(code, file) {
    const O = R.open = {busy: true};
    H().redraw();
    try { O.is = await ask({do: 'open', code, file}); } catch (e) { O.problem = e.code || 'request_failed'; }
    O.busy = false;
    if (R.open === O) H().redraw();
  }
  document.addEventListener('submit', e => {
    if (!e.target.matches?.('[data-pl-form]')) return;
    e.preventDefault();
    R.typed = e.target.querySelector('input').value.trim();
    if (R.typed) openCode(R.typed, fileOf());
  });
  const DO = {
    'guns-all': (file, b) => { const C = read('guneffects', file)?.characters?.find(c => c.key === b.dataset.who); if (C) setGuns(file, C, C.key, allTo(C, b.dataset.to)); H().redraw(); },
    routine: file => doRoutine(file),
    open: (_file, b) => H().openSave(b.dataset.file),
    'replay-plan': async () => {
      const D = story(), m = D.points.find(p => p.id === R.mission), P = R.plan = {busy: true, for: m.save};
      H().redraw();
      try { P.is = await ask({do: 'plan', main: D.main, file: m.save}); P.busy = false; if (R.plan === P) H().redraw(); }
      catch (e) { if (R.plan === P) { R.plan = null; fail(e.code); } }
    },
    'replay-put': () => {
      const P = R.plan;
      H().fill(P.for, P.is.edits, P.is.labels);
      R.plan = null; R.put = stamp(P.for);
      H().openSave(P.for);
      done(T('Your things are in the older save. Press Save when you’re ready.'));
    },
    'replay-look': (_file, b) => lookBack(story(), b.dataset.id),
    'ch-make': async () => { try { R.made = (await ask({do: 'code', challenge: F})).code; H().redraw(); } catch (e) { fail(e.code); } },
    'ch-copy': async () => { try { await navigator.clipboard.writeText(R.made); H().toast(T('Code copied.'), 'ok'); } catch { getSelection().selectAllChildren(document.querySelector('.pl-code output')); } },
    'ch-start': async file => {
      const {code, challenge, hasStart} = R.open.is;
      try {
        const {counts} = await ask({do: 'begin', file});
        kept('vv-challenges', [{code, challenge, counts}, ...mine().filter(x => x.code !== code)].slice(0, 12));
        delete R.say[code];
        if (hasStart) draftX(file).challenge = {experimental: true, code};
        R.open = null; R.typed = '';
        done(T(hasStart ? 'The challenge is on. Press Save, then play.' : 'The challenge is on. Go and play.'));
      } catch (e) { fail(e.code); }
    },
    'ch-off': file => { delete draftX(file).challenge; tidyX(file); H().redraw(); },
    'ch-check': async (file, b) => { const x = mine()[+b.dataset.i]; try { R.say[x.code] = await ask({do: 'judge', code: x.code, counts: x.counts, file}); H().redraw(); } catch (e) { fail(e.code); } },
    'ch-drop': (file, b) => { const l = mine(), [x] = l.splice(+b.dataset.i, 1); kept('vv-challenges', l); if (picked(file, 'challenge')?.code === x.code) { delete draftX(file).challenge; tidyX(file); } H().redraw(); }};
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-pl]');
    if (b && !b.disabled && H()) DO[b.dataset.pl]?.(fileOf(), b);
  });
  const gunCount = x => Object.values(x.guns || {}).reduce((n, g) => n + Object.keys(g).length, 0);
  globalThis.SGPlay = {html, homeBtn, gunCount, STEPS, ticked, setGuns, allTo, goalText};
})();
