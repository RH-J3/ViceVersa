// Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
export const NAME = 'viewer-idle';
export const LANE = 'A';
export const IDLE = Object.freeze({
  fps: Object.freeze({desktop: 30, phone: 24, slow: 12}),
  inMs: 1400,
  outMs: 450,
  resumeMs: 1200,
  maxStepMs: 100,
  duty: 4,
});
export const CHANNELS = Object.freeze(['breath', 'shift', 'sway', 'turn', 'nod', 'armL', 'armR', 'foreL', 'foreR']);
const TAU = Math.PI * 2;
const wave = (t, p, ph = 0) => Math.sin(TAU * t / p + ph);
export function channels(t, out = new Float32Array(CHANNELS.length)) {
  const breath = wave(t, 4.8) * 0.85 + wave(t, 2.4, 1.2) * 0.15;
  const arm = (tt, ph) => (wave(tt, 4.8) * 0.85 + wave(tt, 2.4, 1.2) * 0.15) * 0.55 + wave(tt, 6.3, ph) * 0.45;
  out[0] = breath;
  out[1] = wave(t, 11.3) * 0.8 + wave(t, 4.1, 1.1) * 0.2;
  out[2] = wave(t, 13.7, 0.6);
  out[3] = wave(t, 9.3, 2.0) * 0.72 + wave(t, 3.7, 0.3) * 0.28;
  out[4] = wave(t, 7.1, 0.9) * 0.8 + breath * 0.2;
  out[5] = arm(t, 0);
  out[6] = arm(t, 1.7);
  out[7] = arm(t - 0.45, 0);
  out[8] = arm(t - 0.45, 1.7);
  return out;
}
const CH = Object.fromEntries(CHANNELS.map((c, i) => [c, i]));
export const RIG = Object.freeze([
  ['SKEL_Pelvis', 'z', [['shift', 0.014]]],
  ['SKEL_Pelvis', 'y', [['sway', 0.012]]],
  ['SKEL_Spine_Root', 'z', [['shift', 0.008]]],
  ['SKEL_Spine_Root', 'y', [['sway', 0.008]]],
  ['SKEL_Spine3', 'z', [['shift', -0.014]]],
  ['SKEL_Spine4', 'x', [['breath', -0.006]]],
  ['SKEL_Spine5', 'x', [['breath', -0.007]]],
  ['SKEL_Spine6', 'x', [['breath', -0.005]]],
  ['SKEL_Neck0', 'x', [['breath', 0.008]]],
  ['SKEL_Neck1', 'y', [['turn', 0.014]]],
  ['SKEL_Neck1', 'z', [['shift', 0.006]]],
  ['SKEL_Head', 'y', [['turn', 0.026]]],
  ['SKEL_Head', 'x', [['nod', 0.014], ['breath', 0.004]]],
  ['SKEL_L_Clavicle', 'z', [['breath', 0.018]]],
  ['SKEL_R_Clavicle', 'z', [['breath', -0.018]]],
  ['SKEL_L_UpperArm', 'z', [['breath', -0.016]]],
  ['SKEL_R_UpperArm', 'z', [['breath', 0.016]]],
  ['SKEL_L_UpperArm', 'x', [['armL', 0.02]]],
  ['SKEL_R_UpperArm', 'x', [['armR', 0.02]]],
  ['SKEL_L_Forearm', 'x', [['foreL', -0.024]]],
  ['SKEL_R_Forearm', 'x', [['foreR', -0.024]]],
]);
export const COUNTER = Object.freeze([['SKEL_L_Thigh', 'SKEL_Pelvis'], ['SKEL_R_Thigh', 'SKEL_Pelvis']]);
const AXES = {x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1]};
export const ease = k => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

export function createIdle(THREE) {
  const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const ax = new THREE.Vector3(), m = new THREE.Matrix4(), m2 = new THREE.Matrix4();
  const ch = new Float32Array(CHANNELS.length);
  let targets = [], counters = [], loose = [], base = null, posed = false;
  function parentRot(b, rootInv, out) {
    if (!b.parent) return out.identity();
    b.parent.updateWorldMatrix(true, false);
    m.multiplyMatrices(rootInv, b.parent.matrixWorld);
    const p = new THREE.Vector3(), s = new THREE.Vector3();
    m.decompose(p, out, s);
    return out;
  }
  function bind(b, {grafted = [], loose: free = []} = {}) {
    posed = false;
    base = b;
    targets = []; counters = []; loose = [];
    if (!b?.bones || !b.root) return api;
    b.root.updateWorldMatrix(true, false);
    const rootInv = new THREE.Matrix4().copy(b.root.matrixWorld).invert();
    const byName = new Map();
    for (const g of grafted) if (g?.isBone || g?.isObject3D) (byName.get(g.name) || byName.set(g.name, []).get(g.name)).push(g);
    const rigFor = (bone, name) => {
      const lines = RIG.filter(r => r[0] === name);
      if (!lines.length) return;
      const pr = parentRot(bone, rootInv, new THREE.Quaternion()).invert();
      targets.push({bone, rest: bone.quaternion.clone(), turns: lines.map(([, a, list]) => ({
        axis: new THREE.Vector3(...AXES[a]).applyQuaternion(pr).normalize(), ch: Int8Array.from(list.map(x => CH[x[0]])), gain: Float32Array.from(list.map(x => x[1]))}))});
    };
    for (const name of new Set(RIG.map(r => r[0]))) {
      const bone = b.bones.get(name);
      if (bone) rigFor(bone, name);
      for (const g of byName.get(name) || []) rigFor(g, name);
    }
    for (const [name, parent] of COUNTER) {
      const p = b.bones.get(parent), pt = targets.find(x => x.bone === p);
      if (!pt) continue;
      for (const bone of [b.bones.get(name), ...(byName.get(name) || [])].filter(Boolean)) {
        if (bone.parent !== p) continue;
        counters.push({bone, rest: bone.quaternion.clone(), parent: pt, restInv: pt.rest.clone().invert()});
      }
    }
    for (const x of free) {
      if (!x?.root || !x.bone) continue;
      x.bone.updateWorldMatrix(true, false);
      x.root.updateWorldMatrix(true, false);
      const P = x.root.parent ? x.root.parent.matrixWorld.clone() : new THREE.Matrix4();
      loose.push({root: x.root, bone: x.bone, rest: x.root.matrix.clone(), boneInv: x.bone.matrixWorld.clone().invert(), P, Pinv: P.clone().invert()});
    }
    return api;
  }
  function apply(t, amp = 1) {
    if (!targets.length) return false;
    if (!(amp > 0)) { neutral(); return false; }
    channels(t, ch);
    for (let i = 0; i < targets.length; i++) {
      const T = targets[i];
      q.copy(T.rest);
      for (let j = 0; j < T.turns.length; j++) {
        const turn = T.turns[j];
        let a = 0;
        for (let k = 0; k < turn.ch.length; k++) a += ch[turn.ch[k]] * turn.gain[k];
        q2.setFromAxisAngle(turn.axis, a * amp);
        q.premultiply(q2);
      }
      T.bone.quaternion.copy(q);
    }
    for (let i = 0; i < counters.length; i++) {
      const C = counters[i];
      qa.copy(C.parent.bone.quaternion).multiply(C.restInv).invert();
      qb.copy(C.restInv).multiply(qa).multiply(C.parent.rest);
      C.bone.quaternion.copy(qb).multiply(C.rest);
    }
    if (loose.length) {
      for (let i = 0; i < loose.length; i++) {
        const L = loose[i];
        L.bone.updateWorldMatrix(true, false);
        m.multiplyMatrices(L.bone.matrixWorld, L.boneInv);
        m2.multiplyMatrices(L.Pinv, m).multiply(L.P).multiply(L.rest);
        L.root.matrix.copy(m2);
        L.root.matrix.decompose(L.root.position, L.root.quaternion, L.root.scale);
        L.root.matrixWorldNeedsUpdate = true;
      }
    }
    posed = true;
    return true;
  }
  function neutral() {
    if (!posed) return false;
    for (const T of targets) T.bone.quaternion.copy(T.rest);
    for (const C of counters) C.bone.quaternion.copy(C.rest);
    for (const L of loose) { L.root.matrix.copy(L.rest); L.root.matrix.decompose(L.root.position, L.root.quaternion, L.root.scale); L.root.matrixWorldNeedsUpdate = true; }
    posed = false;
    return true;
  }
  function forget() { posed = false; targets = []; counters = []; loose = []; base = null; }
  function dispose() { neutral(); forget(); }
  const api = {bind, apply, neutral, forget, dispose, get posed() { return posed; }, get base() { return base; },
    stats: () => ({bones: targets.length, counters: counters.length, loose: loose.length})};
  return api;
}
