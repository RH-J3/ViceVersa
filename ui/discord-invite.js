// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
'use strict';
(() => {
  const PRIMARY = 'https://discord.gg/savegarage';
  const FALLBACK = 'https://discord.gg/7EMQKtMX48';
  const CODE = 'savegarage';
  const API = 'https://discord.com/api/v10/invites/' + CODE;
  const TTL_MS = 12 * 60 * 60 * 1000;
  const STORE_KEY = 'sg.discordInvite';

  const store = (() => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } })();
  let mem = null;

  const pick = ok => (ok ? PRIMARY : FALLBACK);

  function cached() {
    if (mem) return mem;
    try { const raw = store && store.getItem(STORE_KEY); if (raw) { const v = JSON.parse(raw); if (v && v.url) return (mem = v); } } catch {}
    return null;
  }
  function remember(url) {
    mem = { url, ts: Date.now() };
    try { store && store.setItem(STORE_KEY, JSON.stringify(mem)); } catch {}
    return url;
  }
  const fresh = () => { const c = cached(); return !!c && Date.now() - (c.ts || 0) < TTL_MS; };

  const url = () => { const c = cached(); return (c && c.url) || PRIMARY; };

  async function check(fetchImpl) {
    const f = fetchImpl || (typeof fetch !== 'undefined' ? fetch : null);
    if (!f) return false;
    try { const res = await f(API, { method: 'GET', headers: { Accept: 'application/json' } }); return !!(res && res.ok); }
    catch { return false; }
  }

  function apply(u) {
    if (typeof document === 'undefined') return;
    for (const a of document.querySelectorAll('a[data-sg-discord]')) a.setAttribute('href', u);
  }

  async function resolve(fetchImpl) {
    if (fresh()) { const u = url(); apply(u); return u; }
    const chosen = remember(pick(await check(fetchImpl)));
    apply(chosen);
    return chosen;
  }

  const api = { PRIMARY, FALLBACK, CODE, url, pick, check, apply, resolve, _ttlMs: TTL_MS, _storeKey: STORE_KEY };
  globalThis.SGDiscord = api;

  if (typeof document !== 'undefined') {
    const go = () => { try { resolve(); } catch {} };
    if (document.readyState !== 'loading') go(); else document.addEventListener('DOMContentLoaded', go);
  }
})();
