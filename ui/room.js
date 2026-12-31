export async function unzip(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export async function picture(THREE, url, aniso = 8) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  const t = new THREE.Texture(await createImageBitmap(await r.blob(), {imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none'}));
  t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}
export function parts(THREE, buf) {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), at = 4 + n, out = {scale: head.scale};
  for (const [name, p] of Object.entries(head.parts)) {
    const q = new Uint16Array(buf.slice(at + p.at, at + p.at + p.v * 10)), d = new Uint32Array(buf.slice(at + p.at + Math.ceil(p.v * 10 / 4) * 4, at + p.at + Math.ceil(p.v * 10 / 4) * 4 + p.i * 4));
    const pos = new Float32Array(p.v * 3), st = new Float32Array(p.v * 2), idx = new Uint32Array(p.i);
    for (let a = 0; a < 3; a++) for (let i = 0, o = a * p.v, k = (p.hi[a] - p.lo[a]) / 65535; i < p.v; i++) pos[i * 3 + a] = p.lo[a] + q[o + i] * k;
    for (let a = 0; a < 2; a++) for (let i = 0, o = (3 + a) * p.v; i < p.v; i++) st[i * 2 + a] = q[o + i] / 65535;
    for (let i = 0, v = 0; i < p.i; i++) { v += (d[i] >>> 1) ^ -(d[i] & 1); idx[i] = v; }
    const g = out[name] = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(st, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  const l = head.lamps, f = new Float32Array(buf.slice(at + l.at, at + l.at + l.v * 24)), g = out.lamps = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(f.slice(0, l.v * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(f.slice(l.v * 3), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf.slice(at + l.at + l.v * 24, at + l.at + l.v * 24 + l.i * 4)), 1));
  return out;
}
