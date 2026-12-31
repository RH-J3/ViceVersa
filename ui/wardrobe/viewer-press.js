export const NAME = 'viewer-press';

const GONE = new Error('a piece went meanwhile');
export async function press(THREE, skin, worn, {layered, joined, limbsOf, hoodOf, stood, off = async () => false}) {
  const breath = async () => { if (await off()) throw GONE; }, T = new Float64Array(12), X = new THREE.Matrix3(), v = new THREE.Vector3();
  const at = o => ({o, on: stood(THREE, o), was: o.geometry.getAttribute('position'), face: o.geometry.getAttribute('normal')});
  const turn = (nor, i, out, k) => { v.set(T[0] * nor.x + T[3] * nor.y + T[6] * nor.z, T[1] * nor.x + T[4] * nor.y + T[7] * nor.z, T[2] * nor.x + T[5] * nor.y + T[8] * nor.z).normalize().toArray(out, k); };
  const shape = async list => {
    const each = [], q = new THREE.Vector3();
    for (const {o, on, face} of list) {
      const n = on.count, P = new Float32Array(n * 3), N = new Float32Array(n * 3), {sgAll} = o.geometry.userData;
      for (let i = 0; i < n; i++) { if (i % 2048 === 0) await breath(); on.at(i, T, P, i * 3); if (face) turn(q.fromBufferAttribute(face, i), i, N, i * 3); }
      each.push({P, N, I: sgAll || o.geometry.index?.array || Uint32Array.from({length: n}, (_, i) => i), A: limbsOf(o), hood: hoodOf(o)});
    }
    return joined(each);
  };
  const body = skin.map(at), pieces = worn.map(w => ({...w, list: w.list.map(at)}));
  try {
    const ground = await shape(body), shapes = [];
    for (const w of pieces) shapes.push({...await shape(w.list), kind: w.kind, laid: w.laid, deep: w.deep});
    const fit = await layered(ground, shapes, breath), out = new Map();
    for (const [k, {list}] of pieces.entries()) {
      const was = shapes[k], now = fit[k];
      if (!now) continue;
      for (const [j, {o, on, was: from, face}] of list.entries()) {
        let P = null, N = null, near = null;
        const own = () => { P = new Float32Array(on.count * 3); N = face && new Float32Array(on.count * 3); for (let r = 0; r < on.count; r++) { v.fromBufferAttribute(from, r).toArray(P, r * 3); if (N) v.fromBufferAttribute(face, r).toArray(N, r * 3); } };
        if (now.hood) { const h = Uint8Array.from({length: on.count}, (_, i) => Math.round(255 * now.hood[was.at[j] / 3 + i])); if (h.some(Boolean)) { near = h; own(); } }
        for (let i = 0, q = was.at[j]; i < on.count; i++, q += 3) {
          if (i % 2048 === 0) await breath();
          if ([0, 1, 2].every(e => now.P[q + e] === was.P[q + e] && now.N[q + e] === was.N[q + e])) continue;
          if (!P) own();
          on.at(i, T); X.fromArray(T).invert();
          v.set(now.P[q] - was.P[q], now.P[q + 1] - was.P[q + 1], now.P[q + 2] - was.P[q + 2]).applyMatrix3(X); P[i * 3] += v.x; P[i * 3 + 1] += v.y; P[i * 3 + 2] += v.z;
          if (N) v.fromArray(now.N, q).applyMatrix3(X).normalize().toArray(N, i * 3);
        }
        if (P) out.set(o, {position: new THREE.BufferAttribute(P, 3), normal: N && new THREE.BufferAttribute(N, 3), ...(near && {near})});
      }
    }
    return out;
  } catch (e) { if (e === GONE) return null; throw e; }
}
