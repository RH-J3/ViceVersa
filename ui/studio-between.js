
export function between(THREE, renderer) {
  const {Fn, uniform, texture, uv, vec2, vec4, float, max, min, Loop, If} = THREE.TSL;
  const rt = new THREE.RenderTarget(4, 4, {depthBuffer: false, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter});
  rt.texture.internalFormat = navigator.gpu.getPreferredCanvasFormat();
  rt.texture.name = 'last drawn picture'; rt.texture.generateMipmaps = false;
  const shot = texture(rt.texture), U = {back: uniform(new THREE.Matrix4()), now: uniform(new THREE.Matrix4()), px: uniform(new THREE.Vector2(1, 1))};
  const was = new THREE.Matrix4(), size = new THREE.Vector2(), M = new THREE.Matrix4();
  const line = (node) => { const p = new THREE.RenderPipeline(renderer, node); p.outputColorTransform = false; return p; };
  let warp = null, fore = null, depth = null, held = false, fresh = false;
  const lead = new THREE.RenderTarget(4, 4, {depthBuffer: false, type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter}); lead.texture.name = 'nearest depth'; lead.texture.generateMipmaps = false;

  const build = of => {
    depth = of; const node = texture(of);
    const px = p => vec2(p.x, p.y.oneMinus()).mul(2).sub(1), back = p => vec2(p.x, p.y.negate()).mul(0.5).add(0.5);
    const moved = (q, z) => { const w = U.back.mul(vec4(px(q), z, 1)); const c = U.now.mul(vec4(w.xyz.div(w.w), 1)); return back(c.xy.div(c.w)); };
    const at = q => node.sample(q.clamp(0, 1)).level(0).r, bit = vec2(1).div(vec2(node.size()));
    const far = z => float(1).div(float(1.00001).sub(z));
    const front4 = q => { let z = at(q); for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) z = min(z, at(q.add(bit.mul(vec2(x * 1.5, y * 1.5))))); return z; };
    fore = line(vec4(front4(uv()), 0, 0, 1));
    const ahead = texture(lead.texture), near = q => ahead.sample(q.clamp(0, 1)).level(0).r;
    warp = line(Fn(() => {
      const u = uv().toConst(), q = u.toVar(), off = vec2(0).toVar(), z = float(0).toVar();
      const front = float(1).toVar(), behind = float(0).toVar();
      Loop(4, () => { z.assign(near(q)); front.assign(min(front, z)); behind.assign(max(behind, z)); off.assign(u.sub(moved(q, z))); q.addAssign(off); });
      const lost = off.mul(U.px).length().greaterThan(1.5).toConst(), r = u.toVar();
      If(lost, () => {
        const hid = u.mul(2).sub(moved(u, behind)).toConst(), way = u.mul(2).sub(moved(u, front)).sub(hid).toConst(), past = far(front).add(far(behind)).mul(0.5).toConst();
        const ways = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => far(at(hid.add(way.mul(i / 8)))).toConst());
        const edge = ways.reduceRight((t, d, i) => d.greaterThan(past).select(float((i + 1) / 8), t), float(1.25)).toVar();
        for (const k of [1 / 16, 1 / 32, 1 / 64]) edge.subAssign(far(at(hid.add(way.mul(edge.sub(k))))).greaterThan(past).select(float(k), 0));
        r.assign(hid.add(way.mul(edge).mul(2)).add(way.div(way.mul(U.px).length().max(1e-3)).mul(8)));
      });
      const p = lost.select(r, q).clamp(0, 1).mul(U.px).toConst(), one = p.sub(0.5).floor().add(0.5).toConst(), f = p.sub(one).toConst();
      const w0 = f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5)), w1 = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1), w2 = f.mul(f.mul(f.mul(-1.5).add(2)).add(0.5)), w3 = f.mul(f).mul(f.mul(0.5).sub(0.5)), w = w1.add(w2).toConst();
      const a = one.sub(1).div(U.px), b = one.add(w2.div(w)).div(U.px).toConst(), c = one.add(2).div(U.px), S = (x, y) => shot.sample(vec2(x, y)).level(0).rgb;
      const k = [w.x.mul(w0.y), w0.x.mul(w.y), w.x.mul(w.y), w3.x.mul(w.y), w.x.mul(w3.y)].map(v => v.toConst());
      const sum = S(b.x, a.y).mul(k[0]).add(S(a.x, b.y).mul(k[1])).add(S(b.x, b.y).mul(k[2])).add(S(c.x, b.y).mul(k[3])).add(S(b.x, c.y).mul(k[4]));
      const c4 = vec4(sum.div(k[0].add(k[1]).add(k[2]).add(k[3]).add(k[4])).clamp(0, 1), 1).toVar();
      If(lost, () => {
        const at0 = p.div(U.px).toConst(), dot4 = vec2(3).div(U.px).toConst(), some = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1.5, 1.5], [-1.5, 1.5], [1.5, -1.5], [-1.5, -1.5]].map(([x, y]) => { const v = at0.add(dot4.mul(vec2(x, y))); return S(v.x, v.y); });
        c4.assign(vec4(some.reduce((t, v) => t.add(v)).div(9), 1));
      });
      return c4;
    })());
  };
  const eye = (camera, out) => { camera.updateMatrixWorld(); return out.multiplyMatrices(camera.projectionMatrix, M.copy(camera.matrixWorld).invert()); };
  return {
    real(render, camera) {
      renderer.getDrawingBufferSize(size); if (rt.width !== size.x || rt.height !== size.y) rt.setSize(size.x, size.y);
      eye(camera, was);
      render(); renderer.initRenderTarget(rt);
      const {device, context} = renderer.backend, work = device.createCommandEncoder();
      work.copyTextureToTexture({texture: context.getCurrentTexture()}, {texture: renderer.backend.get(rt.texture).texture}, [size.x, size.y]);
      device.queue.submit([work.finish()]); held = true; fresh = false;
    },
    show(camera, of) {
      renderer.getDrawingBufferSize(size); if (!held || !of || rt.width !== size.x || rt.height !== size.y) return false;
      if (depth !== of) { warp?.dispose(); fore?.dispose(); build(of); fresh = false; }
      if (!fresh) {
        const t = renderer.getRenderTarget(), {width, height} = of.image; if (lead.width !== width || lead.height !== height) lead.setSize(width, height);
        renderer.setRenderTarget(lead); try { fore.render(); } finally { renderer.setRenderTarget(t); } fresh = true;
      }
      U.px.value.copy(size); U.back.value.copy(was).invert(); eye(camera, U.now.value); warp.render(); return true;
    },
    drop() { held = false; },
    dispose() { rt.dispose(); lead.dispose(); warp?.dispose(); fore?.dispose(); }
  };
}

export function glide(THREE, renderer, mirror, moving) {
  const {Fn, uniform, texture, uv, vec2, vec4, float, Loop} = THREE.TSL, base = mirror.reflector, own = base.updateBefore, target = base.getRenderTarget;
  const U = {back: uniform(new THREE.Matrix4()), now: uniform(new THREE.Matrix4())}, was = new THREE.Matrix4(), stood = new THREE.Vector3(), way = new THREE.Vector3(), dir = new THREE.Vector3();
  let from = null, line = null, to = null, again = false;
  const eye = (camera, out) => out.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  base.getRenderTarget = function (camera) { const rt = target.call(this, camera); rt.depthTexture ||= new THREE.DepthTexture(); return rt; };
  const build = rt => {
    from = rt; line?.dispose(); to ||= new THREE.RenderTarget(4, 4, {depthBuffer: false, type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true});
    to.texture.name = 'mirror, moved';
    const shot = texture(rt.texture), depth = texture(rt.depthTexture), clip = p => vec2(p.x, p.y.oneMinus()).mul(2).sub(1);
    line = new THREE.RenderPipeline(renderer, Fn(() => {
      const u = uv().toConst(), q = u.toVar();
      Loop(4, () => {
        const w = U.back.mul(vec4(clip(q), depth.sample(q.clamp(0, 1)).level(0).r, 1)), c = U.now.mul(vec4(w.xyz.div(w.w), 1)), p = c.xy.div(c.w);
        q.addAssign(u.sub(vec2(p.x, p.y.negate()).mul(0.5).add(0.5)));
      });
      return vec4(shot.sample(q.clamp(0, 1)).level(0).rgb, float(1));
    })());
    line.outputColorTransform = false;
  };
  base.updateBefore = function (frame) {
    const {camera} = frame, eyeV = this.getVirtualCamera(camera), rt = this.getRenderTarget(eyeV);
    camera.getWorldDirection(dir);
    const skip = again && moving() && this.hasOutput && dir.dot(way) > 0.998 && camera.position.distanceTo(stood) < 0.07 * Math.max(1, camera.position.length());
    if (!skip) {
      const out = own.call(this, frame); eyeV.updateMatrixWorld(); eye(eyeV, was); way.copy(dir); stood.copy(camera.position); again = this.hasOutput; return out;
    }
    again = false; if (from !== rt) build(rt);
    const render = renderer.render, size = [rt.width, rt.height], depth = renderer.autoClear;
    renderer.render = () => {}; try { own.call(this, frame); } finally { renderer.render = render; renderer.autoClear = depth; }
    if (to.width !== size[0] || to.height !== size[1]) to.setSize(...size);
    eyeV.updateMatrixWorld(); U.back.value.copy(was).invert(); eye(eyeV, U.now.value);
    const t = renderer.getRenderTarget(), m = renderer.getMRT(); renderer.setMRT(null); renderer.setRenderTarget(to);
    try { line.render(); } finally { renderer.setRenderTarget(t); renderer.setMRT(m); }
    this.textureNode.value = to.texture;
  };
}
