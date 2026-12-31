(() => {
  'use strict';
  const H = () => window.SGExtrasHost, boot = window.SGBoot || {started: false, errors: []};
  const SAID = 'vice-versa-updated';
  const LOOK = 500, SLOW = 30000, BROKEN = 12000;
  const sleep = ms => new Promise(go => setTimeout(go, ms));
  const post = async (path, body) => {
    const r = await fetch(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body || {})});
    if (!r.ok) throw new Error(path + ' ' + r.status);
  };
  const version = async () => (await (await fetch('/api/state', {cache: 'no-store'})).json()).version;

  const made = [];
  function button(cls, put) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = cls; b.dataset.act = 'update-open'; b.hidden = true;
    b.innerHTML = `${H().ic('refresh')}<span>Update</span>`;
    put(b); made.push(b);
  }
  function draw(u, isNew) {
    if (!H()) return;
    const top = document.querySelector('.mast .nav-top'), menu = document.querySelector('#vv-tools .vr');
    if (!made.length && isNew && top && menu) {
      button('vv-new', b => top.append(b));
      button('vv-new is-home', b => document.body.append(b));
      button('vv-new is-row', b => menu.before(b));
    }
    const on = !!(u && isNew && !u.restarting && !H().S.restarting), say = u ? `Update available: Save Garage ${u.latest}` : '';
    for (const b of made) {
      if (b.hidden === on) b.hidden = !on;
      if (on && b.title !== say) { b.title = say; b.setAttribute('aria-label', say); }
    }
    if (u?.installed) updated(u.installed);
  }
  function updated(v) {
    try {
      if (localStorage.getItem(SAID) === v) return;
      localStorage.setItem(SAID, v);
    } catch { return; }
    H().toast(`Save Garage was updated to ${v}.`, 'ok');
  }

  const works = () => boot.started && !!H()?.S?.state
    && [...document.querySelectorAll('#main > *')].some(e => e.tagName !== 'NOSCRIPT' && !e.hasAttribute('data-boot-card'));
  async function back() {
    const was = await version();
    await post('/api/update/back', {broken: true});
    for (let i = 0; i < 180; i++) {
      await sleep(1000);
      const now = await version().catch(() => null);
      if (now && now !== was) { location.reload(); return; }
    }
  }
  const from = Date.now(), timer = setInterval(() => {
    const ms = Date.now() - from;
    if (works()) { clearInterval(timer); post('/api/update/ok').catch(() => {  }); return; }
    if (!boot.errors.length || ms < (boot.started ? SLOW : BROKEN)) return;
    clearInterval(timer);
    back().catch(() => {  });
  }, LOOK);

  window.SGLive = {draw, works};
})();
