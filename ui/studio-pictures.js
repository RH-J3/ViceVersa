
export const gone = t => !!(t?.userData?.sgSize && t.image && !t.image.width);

export function pixelsOf(renderer, t) {
  const gl = renderer.getContext(), tex = renderer.properties.get(t).__webglTexture, [w, h] = t.userData.sgSize;
  if (!tex || gl.isContextLost()) throw new Error('a picture the graphics card no longer has');
  const px = new Uint8ClampedArray(w * h * 4), fb = gl.createFramebuffer();
  const had = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), pack = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
  if (pack) gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const ok = gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  if (ok) gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  if (pack) gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pack);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, had);
  gl.deleteFramebuffer(fb);
  if (!ok) throw new Error('a picture the graphics card doesn’t give back');
  if (t.flipY) {
    const n = w * 4, row = new Uint8ClampedArray(n);
    for (let a = 0, b = (h - 1) * n; a < b; a += n, b -= n) { row.set(px.subarray(a, a + n)); px.copyWithin(a, b, b + n); px.set(row, b); }
  }
  return new ImageData(px, w, h);
}

export async function lend(renderer, root) {
  const all = new Set(), lent = new Map();
  root.traverse(o => { for (const m of [].concat(o.material || [])) for (const t of Object.values(m || {})) if (t?.isTexture && gone(t)) all.add(t); });
  const back = () => { for (const [t, [im, b]] of lent) { t.image = im; b.close(); } lent.clear(); };
  try {
    for (const t of all) {
      if (!gone(t)) continue;
      const im = t.image, b = await createImageBitmap(pixelsOf(renderer, t), {premultiplyAlpha: 'none', colorSpaceConversion: 'none'});
      lent.set(t, [im, b]);
      t.image = b;
    }
  } catch (e) { back(); throw e; }
  return back;
}
