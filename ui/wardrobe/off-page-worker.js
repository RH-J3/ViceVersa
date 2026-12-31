const v = self.location.search, from = n => import(`./${n}.js${v}`);
const parts = Promise.all([import('../vendor/three/build/three.module.min.js'), from('viewer-fit'), from('viewer-hair'), from('viewer-style'), from('viewer-brow'), from('viewer-recut'), from('viewer-groom'), from('worn-wrap'), from('viewer-coat'), from('viewer-look')])
  .then(([THREE, Ft, H, Hs, Br, Rc, G, Wr, Co, L]) => ({THREE, Ft, H, Hs, Br, Rc, G, Wr, Co, heads: G.createHeads({THREE, Ft, isSkin: L.isSkin})}));
const kept = new Map();
const keep = (x, make) => { if (!x) return null; if (x.data) kept.set(x.key, make(x.data)); return kept.get(x.key) || null; };

const DO = {
  async hair({lines, on, own, ...how}, M, go) {
    const head = x => M.G.unpackHead(M.THREE, x);
    const out = await M.G.groom(M, M.heads, M.G.unpackLines(M.THREE, lines), {...how, on: keep(on, head), own: keep(own, head)});
    return M.G.packCount(out, go);
  },
  async wrap({body, piece}, M, go) {
    const b = keep(body, x => x), out = M.Wr.fitOn(b, piece);
    for (const x of [out.to, out.w, out.go, out.gap, out.over]) go.push(x.buffer);
    return out;
  },
  async shut(data, M, go) { const out = M.Co.shut(data); go.push(out.buffer); return out; },
};

self.onmessage = async ({data: {id, kind, data, drop}}) => {
  try {
    for (const k of drop || []) kept.delete(k);
    const go = [], out = await DO[kind](data, await parts, go);
    self.postMessage({id, out}, [...new Set(go)]);
  } catch (e) { self.postMessage({id, error: String(e?.stack || e)}); }
};
