import {ART, PLACES, stand} from './places.js';

const STAY = 4400, FADE = 700;
const AHEAD = 2400;
const ASIDE = 0.15, FAR = 2217;
const SEEN = 2560;
const still = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const el = (tag, cls) => { const e = document.createElement(tag); e.className = cls; return e; };
const mixed = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; } return a; };

export const unit = (wide, high) => Math.max(wide / SEEN, high / ART.h);
export function frame(place, which, wide, high) {
  const u = unit(wide, high), side = Math.min(1, wide / u / SEEN), cut = 1 - high / u / ART.h, at = stand(place, which);
  return {...at, side, fill: Math.min(at.fill, 0.86 * side), top: ART.line - cut * 0.62 - 0.035, low: 1 - cut * 0.38 - ART.line - (side < 0.95 ? 140 : 96) / (u * ART.h)};
}

export function glow(g, {x, y, w, h, pixels, lights}, H) {
  const put = (a, b, r, tall, stops, [red, green, blue]) => {
    g.save(); g.translate(a, b); g.scale(1, tall); const q = g.createRadialGradient(0, 0, 0, 0, 0, r); for (const [at, k] of stops) q.addColorStop(at, `rgba(${red},${green},${blue},${k.toFixed(3)})`);
    g.fillStyle = q; g.fillRect(-r, -r, r * 2, r * 2); g.restore();
  };
  const lit = l => {
    const n = Math.max(4, Math.round(H * 0.02)), [low, high] = l.tail ? [90, 160] : [130, 225], a = Math.round(l.x - x), b = Math.round(l.y - y); let top = 0;
    for (let j = Math.max(0, b - n); j < Math.min(h, b + n); j++) for (let i = Math.max(0, a - n); i < Math.min(w, a + n); i++) { const k = (j * w + i) * 4; top = Math.max(top, l.tail ? pixels[k] - pixels[k + 1] : pixels[k + 1]); }
    return l.k * (0.25 + 0.75 * Math.max(0, Math.min(1, (top - low) / (high - low))));
  };
  g.globalCompositeOperation = 'lighter';
  for (const l of lights) {
    const r = H * (l.tail ? 0.08 : 0.15) * Math.min(1.25, 5.5 / l.far) * (0.45 + 0.55 * l.k), k = lit(l), c = l.tail ? [255, 40, 60] : [255, 243, 200];
    put(l.x - x, l.y - y, r, 1, [[0, 0.95 * k], [0.06, 0.62 * k], [0.16, 0.30 * k], [0.36, 0.12 * k], [0.65, 0.035 * k], [1, 0]], c);
    for (const [wide, tall, s] of [[0.10, 9, 0.20], [0.24, 5, 0.12]]) put(l.x - x, l.my - y, r * wide, tall, [[0, s * k], [0.45, s * k * 0.55], [1, 0]], c);
  }
  g.globalCompositeOperation = 'source-over';
}

export class Show {
  constructor(host, {T = x => x} = {}) {
    this.T = T; this.walkIn = null; this.order = mixed(PLACES); this.turn = 0; this.way = Math.random() < 0.5 ? 1 : -1; this.over = false; this.timers = new Set();
    const box = this.box = el('div', 'vl'), foot = el('div', 'vl-foot'); this.stage = el('div', 'vl-stage');
    this.name = el('p', 'vl-name'); this.name.append(el('small', ''), el('b', '')); this.name.lastChild.setAttribute('data-no-i18n', ''); this.name.firstChild.textContent = T('Your garage');
    this.wait = el('p', 'vl-wait'); this.wait.append(el('i', 'vl-spin'), el('span', '')); this.wait.firstChild.setAttribute('aria-hidden', 'true');
    this.go = el('p', 'vl-go'); this.go.setAttribute('role', 'status');
    const right = el('div', 'vl-right'); right.append(this.go, this.wait); foot.append(this.name, right); box.append(this.stage, foot); host.append(box);
    this.now = this.place(this.order[0]); this.now.shown = this.show(this.now); this.coming = null;
    this.key = e => {
      if (e.ctrlKey || e.metaKey || e.altKey || /^(F\d+|Escape|Tab|Shift|Control|Alt|Meta|CapsLock)$/.test(e.key) || (e.key === 'Enter' || e.key === ' ') && e.target?.closest?.('button, a')) return;
      e.preventDefault(); e.stopPropagation(); this.skip();
    };
    addEventListener('keydown', this.key, true); box.addEventListener('click', () => this.skip());
  }
  later(ms, fn) { const t = setTimeout(() => { this.timers.delete(t); if (!this.over) fn(); }, ms); this.timers.add(t); }
  skip() { const go = this.walkIn; if (go && !this.over) { this.walkIn = null; this.go.classList.remove('is-in'); go(); } }

  place(at) {
    const p = {at, which: Math.floor(Math.random() * 2), box: el('div', 'vl-place'), way: this.way *= -1, car: el('canvas', 'vl-l vl-car'), since: 0, name: ''};
    const inner = el('div', 'vl-in'), line = ART.line * ART.h, put = (e, [x, y, w, h]) => { for (const [k, v] of Object.entries({x, y, w, h})) e.style.setProperty('--' + k, v); return e; };
    p.pics = ['sky', 'far', 'mid', 'ground', 'near'].filter(k => at.art[k]).map(k => { const im = put(el('img', 'vl-l vl-' + k), at.art[k]); im.alt = ''; im.decoding = 'async'; im.draggable = false; im.src = new URL(`art/${at.id}-${k}.webp`, import.meta.url).href; return im; });
    for (const im of p.pics) {
      if (im.classList.contains('vl-ground')) { im.style.setProperty('--a', `${(-p.way * Math.atan(ASIDE / 1.2) * 180 / Math.PI).toFixed(3)}deg`); im.style.setProperty('--o', line - at.art.ground[1]); }
      else im.style.setProperty('--d', (-p.way * FAR * ASIDE / (im.classList.contains('vl-sky') ? 400 : im.classList.contains('vl-far') ? at.far || 90 : im.classList.contains('vl-mid') ? at.mid || 24 : 3.4)).toFixed(1));
    }
    const near = p.pics.find(im => im.classList.contains('vl-near'));
    inner.append(...p.pics.filter(im => im !== near), p.car, ...(near ? [near] : [])); p.box.append(inner);
    p.ready = Promise.all(p.pics.map(im => im.decode().catch(() => {})));
    return p;
  }
  async show(p) {
    this.stage.append(p.box); await p.ready;
    if (this.over) return;
    void p.box.offsetWidth; p.box.classList.add('is-on');
  }

  wants(left = Infinity) {
    if (this.over) return null;
    let p = null;
    if (!this.now.name && !this.now.asked) p = this.now;
    else if (this.now.since && performance.now() - this.now.since > STAY - AHEAD && left > AHEAD && !this.coming) p = this.coming = this.place(this.order[++this.turn % this.order.length]);
    if (!p) return null;
    p.asked = true;
    const H = Math.max(720, Math.min(ART.h, Math.round(ART.h * unit(innerWidth, innerHeight) * (devicePixelRatio || 1))));
    return {p, at: frame(p.at, p.which, innerWidth, innerHeight), paint: p.at.paint, W: Math.round(H * SEEN / ART.h), H};
  }
  put({p, H}, got, name) {
    if (this.over) return;
    if (!got) { p.asked = false; if (p === this.coming) this.coming = null; return; }
    const cv = p.car, k = ART.h / H, x0 = (ART.w - SEEN) / 2;
    cv.width = got.w; cv.height = got.h; const g = cv.getContext('2d'); g.putImageData(new ImageData(got.pixels, got.w, got.h), 0, 0); if (got.lights.length) glow(g, got, H);
    for (const [a, v] of Object.entries({x: x0 + got.x * k, y: got.y * k, w: got.w * k, h: got.h * k, d: (-p.way * FAR * ASIDE / got.z).toFixed(1)})) cv.style.setProperty('--' + a, v);
    p.name = name;
    if (p === this.now) this.arrive(p); else this.next();
  }
  arrive(p) {
    p.since = performance.now(); p.box.classList.add('is-live'); p.car.classList.add('is-in');
    this.name.classList.remove('is-in'); this.later(180, () => { this.name.lastChild.textContent = p.name; this.name.classList.add('is-in'); });
    this.later(STAY, () => this.next());
  }
  async next() {
    const p = this.coming, was = this.now;
    if (!p?.name || !was.since || performance.now() - was.since < STAY - 30 || p.going) return;
    p.going = true; await p.ready;
    if (this.over) return;
    this.now = p; this.coming = null; p.car.classList.add('at-once'); this.show(p); this.arrive(p);
    this.later(FADE + 250, () => { was.box.remove(); was.car.width = was.car.height = 0; for (const im of was.pics) im.removeAttribute('src'); });
  }

  calm() { const t = (this.now.since || -1e9) + 900 - performance.now(); return t > 0 ? new Promise(ok => setTimeout(ok, t)) : null; }

  say(text) { this.wait.lastChild.textContent = text; }
  open(fn) {
    if (this.opened) return;
    this.opened = true; this.later(1500, () => { this.walkIn = fn; this.go.textContent = this.T('Press any key to walk in'); this.go.classList.add('is-in'); });
  }
  end(now = false) {
    if (this.over) return Promise.resolve();
    const left = now || !this.now.since ? 0 : Math.max(0, 1800 - (performance.now() - this.now.since));
    return new Promise(ok => { this.later(left, () => { this.over = true; removeEventListener('keydown', this.key, true); this.box.classList.add('is-off'); setTimeout(() => { this.stop(); ok(); }, still() ? 200 : 900); }); });
  }
  stop() { this.over = true; for (const t of this.timers) clearTimeout(t); this.timers.clear(); removeEventListener('keydown', this.key, true); this.box.remove(); for (const p of [this.now, this.coming]) if (p) { p.car.width = p.car.height = 0; for (const im of p.pics) im.removeAttribute('src'); } }
}
