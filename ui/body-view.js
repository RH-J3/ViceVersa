export const NAME = 'body-view';
const BODY = {on: 'body', fov: 26, el: 3}, WHOLE = {...BODY, fit: 2.12};
export const VIEWS = Object.freeze({
  front: {...WHOLE, az: 12}, left: {...WHOLE, az: 90}, back: {...WHOLE, az: 188},
  face: {on: 'head', fov: 20, fit: 0.56, az: 12, el: 2}, torso: {...BODY, fit: 1.15, up: 0.36, az: 12},
  legs: {...BODY, fit: 1.15, up: -0.4, az: 12}, feet: {...BODY, fit: 0.92, up: -0.6, az: 32, el: 12},
});

export async function open(box, host, {who, drawn}) {
  const {open: stage} = await import('./closet-stage.js' + new URL(import.meta.url).search);
  const s = await stage(box, host, {who, drawn, idle: true}), {viewer} = s;
  let at = 'front';
  const look = (name = at, instant = false) => { at = VIEWS[name] ? name : 'front'; s.frame(VIEWS[at], {instant}); };
  s.lighting.backdrop('gradient');
  look();
  return {
    look, spin: s.spin, turn: viewer.turn, zoom: viewer.zoom, three: viewer.three, dispose: s.dispose,
    body: b => viewer.tryBody(b),
    async show(w, ids, signal) {
      if (!viewer.asNow(w)) box.classList.add('is-out');
      viewer.tryBody(null);
      await s.wear(w, ids);
      if (signal.aborted || !(await s.dressed(45000, signal))) return false;
      look(at, true);
      box.classList.remove('is-out');
      viewer.readyBody().catch(() => {});
      return true;
    },
  };
}
