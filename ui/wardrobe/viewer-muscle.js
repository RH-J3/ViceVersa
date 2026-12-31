// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
export const NAME = 'viewer-muscle';
export const PULL = Object.freeze([
  ['BM_?_DeltoidMid', 'RB_?_Shoulder02', 0, 0.65],
  ['BM_?_DeltoidFront', 'RB_?_Shoulder02', 0, 0.6],
  ['BM_?_DeltoidBack', 'RB_?_Shoulder02', 0, 0.6],
  ['BM_?_Pectoralis', 'RB_?_Shoulder02', 0, 0.4],
  ['BM_?_PectoralisLo', 'RB_?_Shoulder01', 0, 0.3],
  ['BM_?_Trapezius', 'SKEL_Neck0', 0.13, 0.85],
  ['BM_?_Scapula', 'SKEL_Spine5', 0.17, 0.55],
  ['MH_?_Collarbone', 'SKEL_?_Collarbone', 0, 1],
  ['MH_?_Latissimus', 'BM_?_Armpit', 0, 0.5],
]);
export const ROLL = Object.freeze([
  ['RB_?_Shoulder01', 'SKEL_?_UpperArm', -1], ['RB_?_Shoulder02', 'SKEL_?_UpperArm', -0.67], ['RB_?_Shoulder03', 'SKEL_?_UpperArm', -0.33],
  ['RB_?_Thigh01', 'SKEL_?_Thigh', -1], ['RB_?_Thigh02', 'SKEL_?_Thigh', -0.67], ['RB_?_Thigh03', 'SKEL_?_Thigh', -0.33],
  ['RB_?_Wrist01', 'SKEL_?_Hand', 0.75], ['RB_?_Wrist02', 'SKEL_?_Hand', 0.5], ['RB_?_Wrist03', 'SKEL_?_Hand', 0.25],
]);
export const GIVE = Object.freeze([['BM_?_Armpit', 'SKEL_?_UpperArm', 'RB_?_Shoulder01', 0.4]]);

export function muscled(THREE, base, rest, st) {
  const {root, bones} = base, out = {...st.bones}, Q = () => new THREE.Quaternion(), V = () => new THREE.Vector3();
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(), now = new Map();
  const at = n => { let m = now.get(n); if (!m) { const b = bones.get(n); if (!b) return null; m = new THREE.Matrix4().multiplyMatrices(inv, b.matrixWorld); now.set(n, m); } return m; };
  const turnOf = m => Q().setFromRotationMatrix(new THREE.Matrix4().extractRotation(m)), placeOf = m => V().setFromMatrixPosition(m);
  const put = (n, r, t) => { const old = out[n], x = {...old}; if (r) x.r = (old?.r ? Q().fromArray(old.r).multiply(r) : r).normalize().toArray(); if (t) x.t = t.toArray(); out[n] = x; };
  const sides = list => list.flatMap(x => ['L', 'R'].map(s => x.map(y => (typeof y === 'string' ? y.replace('?', s) : y))));
  for (const [name, from, share] of sides(ROLL)) {
    const r = st.bones[from]?.r;
    if (!r || !bones.has(name)) continue;
    const a = Math.atan2(r[0], r[3]) * share;
    put(name, Q().set(Math.sin(a), 0, 0, Math.cos(a)));
  }
  for (const [name, joint, arm, share] of sides(GIVE)) {
    const b = bones.get(name), p = b?.parent && at(b.parent.name), was = rest.get(name), j0 = rest.get(joint), j1 = at(joint), p0 = b?.parent && rest.get(b.parent.name);
    if (!p || !was || !j0 || !j1 || !p0 || !at(arm)) continue;
    const carried = turnOf(p).multiply(turnOf(p0).invert()), r = st.bones[joint]?.r || [0, 0, 0, 1], a = Math.atan2(r[0], r[3]);
    const turn = turnOf(j1).multiply(Q().set(-Math.sin(a), 0, 0, Math.cos(a))).multiply(carried.clone().multiply(turnOf(j0)).invert());
    const part = Q().slerp(turn, share), here = placeOf(at(name)), pj = placeOf(j1), there = here.clone().sub(pj).applyQuaternion(part).add(pj);
    const W = turnOf(at(name)), pi = p.clone().invert();
    put(name, W.clone().invert().multiply(part).multiply(W), there.applyMatrix4(pi).sub(here.applyMatrix4(pi)));
    now.set(name, new THREE.Matrix4().compose(placeOf(at(name)).sub(pj).applyQuaternion(part).add(pj), part.multiply(W), V().setFromMatrixScale(at(name))));
  }
  for (const [name, on, far, share] of sides(PULL)) {
    const m0 = rest.get(name), m1 = at(name), a0 = rest.get(on), a1 = at(on);
    if (!m0 || !m1 || !a0 || !a1 || !(share > 0)) continue;
    const end0 = far ? V().set(far, 0, 0).applyQuaternion(turnOf(m0)).add(placeOf(m0)) : placeOf(a0), end1 = end0.clone().applyMatrix4(a0.clone().invert()).applyMatrix4(a1);
    const W = turnOf(m1), dir0 = end0.sub(placeOf(m0)).applyQuaternion(turnOf(m0).invert()).applyQuaternion(W).normalize(), dir1 = end1.sub(placeOf(m1)).normalize();
    if (!(dir0.lengthSq() > 0.5) || !(dir1.lengthSq() > 0.5)) continue;
    const turn = Q().slerp(Q().setFromUnitVectors(dir0, dir1), share);
    put(name, W.clone().invert().multiply(turn).multiply(W));
  }
  return {...st, bones: out};
}
