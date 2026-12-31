(() => {
  'use strict';
  const SWITCH_SLOTS = new Set(['interior_shifter_head', '3997fad5', 'searchlight', 'lights_truckbed', '050257b2']);
  const SLOT_OF = {'3997fad5': 'interior_shifter_head'};
  const P = {data: null, state: 'none'};
  function load() {
    if (P.state !== 'none' || typeof fetch !== 'function') return;
    P.state = 'loading';
    fetch('extras-parts3d.json').then(r => (r.ok ? r.json() : null)).then(j => {
      const ok = j && j.format === 'vice-versa-parts3d/1' && Array.isArray(j.files) && Array.isArray(j.suffixes) && j.roof && j.cars && j.knobs;
      P.data = ok ? j : null; P.state = ok ? 'ok' : 'bad';
    }).catch(() => { P.state = 'bad'; });
  }
  load();
  const NAME = /^[a-z0-9_]{3,80}$/;
  function switchPieces(slot, m, pieces, brackets) {
    if (!SWITCH_SLOTS.has(slot) || !Array.isArray(m?.switches)) return [];
    const out = [];
    for (const s of m.switches.slice(0, 8)) for (const k of (Array.isArray(s?.default) ? s.default : []).slice(0, 20)) {
      if (typeof k === 'string' && pieces[k] && !brackets?.has(k) && !out.includes(k)) out.push(k);
    }
    return out;
  }
  function plan(model, slot, part) {
    const d = P.data;
    if (!d || !model) return null;
    if (slot === 'lights_roof') {
      const r = d.roof[part];
      if (!Array.isArray(r) || !(d.cars[model] || []).includes(r[0])) return null;
      const suf = d.suffixes[r[0]], light = d.files[r[1]], n = r[2] | 0;
      if (!NAME.test(model + '_' + suf) || !NAME.test(light || '') || n < 1 || n > 6) return null;
      const at = Array.from({length: n}, (_, i) => (/_spot_mnt_/.test(suf) ? `mod_attach_spot_x${n}${'abcdef'[i]}_m` : `mod_attach_lightbar${i + 1}_m`));
      return {mount: model + '_' + suf, light, at, inferred: r[3] === 1};
    }
    if (slot === 'interior_shifter_head' || slot === '3997fad5') {
      const f = d.files[d.knobs[part]];
      return f && NAME.test(f) ? {knob: f} : null;
    }
    return null;
  }
  const modelOf = (gv, garage) => globalThis.SGExtrasMounts?.model?.(gv, garage) || '';
  function draws(gv, garage, slot, part) {
    if (SWITCH_SLOTS.has(slot) && gv?.mods?.[part]?.pieces?.length) return true;
    if (SWITCH_SLOTS.has(slot) && globalThis.SGExtrasMounts?.donor?.(gv, slot, part, (v, p) => !!v?.mods?.[p]?.pieces?.length, garage)) return true;
    const p = plan(modelOf(gv, garage), slot, part);
    return !!p && (!p.knob || !!globalThis.SGExtrasMounts?.has?.(modelOf(gv, garage), ['mod_shifter_head_attach']));
  }
  const src = key => ({url: '/api/extras/more/file?src=lp&p=' + encodeURIComponent('models/vehicle_part/' + key + '.glb'), meshopt: true});
  function own(obj, key) {
    obj.updateMatrixWorld(true);
    const r = obj.getObjectByName(key);
    if (r) { obj.matrix.copy(r.matrixWorld).invert(); obj.matrix.decompose(obj.position, obj.quaternion, obj.scale); }
    obj.updateMatrixWorld(true);
    return !!r;
  }
  const find = (root, name, bone) => { let hit = null; root.traverse(o => { if (!hit && o.name === name && (!bone || o.isBone) && !o.userData?.vvPart) hit = o; }); return hit; };
  async function dress(viewer, {gv, garage, view, has, signal} = {}) {
    const car = viewer?.vehicle?.root, model = modelOf(gv, garage);
    if (!car || !P.data || !model || !gv || typeof viewer.openKept !== 'function') return 0;
    let added = 0;
    for (const [sl, part] of Object.entries(view || {})) {
      const slot = gv.slotNames?.[sl] || SLOT_OF[sl] || sl;
      if (!part || has?.(gv, part)) continue;
      const p = plan(model, slot, part);
      if (!p) continue;
      try {
        if (p.knob) {
          if (globalThis.SGExtrasMounts?.donor?.(gv, slot, part, has, garage)) continue;
          const bone = find(car, 'mod_shifter_head_attach', true);
          if (!bone) continue;
          const o = await viewer.openKept(src(p.knob), {signal});
          if (viewer.vehicle?.root !== car) return added;
          const box = new bone.position.constructor(), g = wrap(o, part);
          const b = boxOf(o); box.set((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2);
          o.position.sub(box); g.userData.vvKnob = true; bone.add(g);
        } else {
          const ch = find(car, 'chassis', true);
          const mount = await viewer.openKept(src(p.mount), {signal});
          const lights = await Promise.all(p.at.map(() => viewer.openKept(src(p.light), {signal})));
          if (viewer.vehicle?.root !== car) return added;
          own(mount, p.mount);
          const g = wrap(mount, part);
          (ch || car).add(g);
          g.updateMatrixWorld(true);
          p.at.forEach((name, i) => {
            const node = mount.getObjectByName(name);
            if (!node) return;
            own(lights[i], p.light);
            node.add(lights[i]);
          });
        }
        added++;
      } catch (e) {
        if (signal?.aborted || e?.name === 'AbortError') return added;
      }
    }
    stockKnob(car, gv, view);
    if (added) { car.updateMatrixWorld(true); try { for (const c of parts(car)) { viewer.dress?.(c); viewer.filter?.(c); } viewer.stage?.(); viewer.tick?.(); } catch {  } }
    return added;
  }
  function stockKnob(car, gv, view) {
    const pick = Object.entries(view || {}).find(([sl]) => (gv.slotNames?.[sl] || SLOT_OF[sl]) === 'interior_shifter_head')?.[1];
    if (!pick || !(pick in (P.data?.knobs || {}))) return false;
    const mine = car.children.filter(c => c.userData?.sgRole !== 'body' && find(c, 'shifter_head', true)).length || parts(car).some(o => o.userData.vvKnob);
    if (!mine) return false;
    let done = false;
    for (const c of car.children) if (c.userData?.sgRole === 'body') c.traverse(o => { if (o.isBone && o.name === 'shifter_head') { o.scale.setScalar(1e-4); done = true; } });
    return done;
  }
  const parts = car => { const out = []; car.traverse(o => { if (o.userData?.vvPart) out.push(o); }); return out; };
  function wrap(o, part) {
    const g = new o.constructor();
    g.name = 'vv_part_' + part; g.userData = {vvPart: part, sgRole: 'part'};
    g.add(o);
    return g;
  }
  function boxOf(o) {
    o.updateMatrixWorld(true);
    const min = {x: Infinity, y: Infinity, z: Infinity}, max = {x: -Infinity, y: -Infinity, z: -Infinity};
    o.traverse(m => {
      const pos = m.isMesh && m.geometry?.attributes?.position;
      if (!pos) return;
      const v = m.position.clone();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        for (const a of ['x', 'y', 'z']) { if (v[a] < min[a]) min[a] = v[a]; if (v[a] > max[a]) max[a] = v[a]; }
      }
    });
    return {min, max};
  }
  globalThis.SGExtrasParts3D = {switchPieces, plan, draws, dress, SWITCH_SLOTS, get ready() { return P.state === 'ok'; }};
})();
