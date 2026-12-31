const GOAL = 120, LEAST = 2.4e5, REST = 200, FINE = 1000, MOST = 1.1e6;

export function lighter(v) {
  if (!v?.software || v.vvLight) return;
  v.vvLight = true;
  const usual = v.mmRatio, size = () => Math.max(1, v.host.clientWidth * v.host.clientHeight), draw = v.draw, at = new v.camera.matrixWorld.constructor(), gone = () => !v.renderer || v.lost || v.disposing;
  let k = 0.7, how = 'usual', timer = 0, ready = false, other = false;
  v.mmRatio = function () {
    const r = usual.call(this);
    if (how === 'fine') return Math.max(r, Math.min(1, Math.sqrt(MOST / size())));
    return how === 'turning' ? r * k : r;
  };
  const set = to => {
    if (to === how && !other) return;
    other = false;
    const was = v.mmRatio();
    how = to;
    const now = v.mmRatio();
    if (was !== now || v.renderer.getPixelRatio() !== now) { v.renderer.setPixelRatio(now); v.renderer.setSize(Math.max(1, v.host.clientWidth), Math.max(1, v.host.clientHeight), false); }
    v.vvTurning?.(to === 'turning');
  };
  const fine = () => { if (gone() || !v.host.isConnected) return; const r = v.renderer.getPixelRatio(); set('fine'); if (v.renderer.getPixelRatio() !== r) draw.call(v); };
  const still = () => { if (gone()) return; set('usual'); draw.call(v); timer = setTimeout(fine, FINE); };
  v.draw = function () {
    if (gone()) return draw.call(this);
    this.camera.updateMatrixWorld();
    const turned = ready && !at.equals(this.camera.matrixWorld);
    at.copy(this.camera.matrixWorld); ready = true;
    clearTimeout(timer);
    if (turned) set('turning'); else if (how === 'fine') set('usual');
    draw.call(this);
    if (how !== 'turning') { timer = setTimeout(fine, FINE); return; }
    if (turned) {
      const g = this.renderer.getContext(), t = performance.now();
      g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4));
      const ms = this.frameInfo.ms + performance.now() - t, to = Math.max(Math.min(1, Math.sqrt(LEAST / size()) / usual.call(this)), Math.min(1, k * Math.sqrt(GOAL / Math.max(1, ms))));
      if (Math.abs(to - k) > 0.08) { k = k + (to - k) * 0.6; other = true; }
    }
    timer = setTimeout(still, REST);
  };
  v.vvTurning?.(false);
  if (v.spin) v.setSpin(false);
}
