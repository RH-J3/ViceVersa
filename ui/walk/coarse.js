export const SIZES = Object.freeze([0.007, 0.014, 0.028, 0.056]);

export function coarse(P, N, index, unit, sizes = SIZES, least = 0.8) {
  const n = P.length / 4, size = 1 << Math.ceil(Math.log2(n * 2 + 2)), mask = size - 1, heads = new Int32Array(size).fill(-1), rim = new Uint8Array(n), first = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const x = P[4 * i], y = P[4 * i + 1], z = P[4 * i + 2]; let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791); h = (h ^ h >>> 13) & mask;
    for (;; h = (h + 1) & mask) { const o = heads[h]; if (o < 0) { heads[h] = first[i] = i; break; } if (P[4 * o] === x && P[4 * o + 1] === y && P[4 * o + 2] === z) { first[i] = o; rim[o] = 1; break; } }
  }
  for (let i = 0; i < n; i++) rim[i] = rim[first[i]];
  const out = [], up = new Int32Array(n), best = new Int32Array(n), off = new Float32Array(n), cell = new Int32Array(n), same = 0.8 * 32767 * 32767; let last = index;
  for (const metres of sizes) {
    const s = metres / unit, k = 1 / s;
    if (s < 2) continue;
    for (let i = 0; i < n; i++) {
      const x = Math.floor(P[4 * i] * k), y = Math.floor(P[4 * i + 1] * k), z = Math.floor(P[4 * i + 2] * k), dx = P[4 * i] * k - x - 0.5, dy = P[4 * i + 1] * k - y - 0.5, dz = P[4 * i + 2] * k - z - 0.5;
      cell[i] = (x + 512 << 20) ^ (y + 512 << 10) ^ (z + 512); up[i] = i; best[i] = -1; off[i] = dx * dx + dy * dy + dz * dz + (rim[i] ? 0 : 9);
    }
    const top = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    const edge = (a, b) => {
      if (cell[a] !== cell[b] || N[4 * a] * N[4 * b] + N[4 * a + 1] * N[4 * b + 1] + N[4 * a + 2] * N[4 * b + 2] < same) return;
      a = top(a); b = top(b); if (a !== b) up[b] = a;
    };
    for (let i = 0; i + 2 < last.length; i += 3) { const a = last[i], b = last[i + 1], c = last[i + 2]; edge(a, b); edge(b, c); edge(c, a); }
    for (let i = 0; i < n; i++) { const t = top(i); if (best[t] < 0 || off[i] < off[best[t]]) best[t] = i; }
    const list = new Uint32Array(last.length); let m = 0;
    for (let i = 0; i + 2 < last.length; i += 3) { const a = best[top(last[i])], b = best[top(last[i + 1])], c = best[top(last[i + 2])]; if (a !== b && b !== c && c !== a) { list[m++] = a; list[m++] = b; list[m++] = c; } }
    if (m > last.length * least) continue;
    out.push({size: metres, index: last = list.slice(0, m)});
  }
  return out;
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = ({data: d}) => {
  let out = []; try { out = coarse(d.P, d.N, d.I, d.unit); } catch (e) { console.warn('Walk your garage: coarse', e); }
  self.postMessage({id: d.id, out}, out.map(x => x.index.buffer));
};

export class Coarse {
  constructor() { this.jobs = new Map(); this.id = 0; }
  ask(P, N, I, unit) {
    if (this.off || typeof Worker === 'undefined') return Promise.resolve([]);
    if (!this.worker) try {
      this.worker = new Worker(new URL(import.meta.url), {type: 'module'});
      this.worker.onmessage = ({data}) => { this.jobs.get(data.id)?.(data.out); this.jobs.delete(data.id); };
      this.worker.onerror = e => { e.preventDefault?.(); this.dispose(); };
    } catch { this.dispose(); return Promise.resolve([]); }
    return new Promise(ok => { const id = ++this.id, d = {id, P: P.slice(), N: N.slice(), I: I.slice(), unit}; this.jobs.set(id, ok); this.worker.postMessage(d, [d.P.buffer, d.N.buffer, d.I.buffer]); });
  }
  dispose() { this.off = true; this.worker?.terminate(); this.worker = null; for (const ok of this.jobs.values()) ok([]); this.jobs.clear(); }
}
