import * as THREE from 'three/webgpu';
import {texture, uv, uniform, attribute, vec2, vec3, float, positionWorld, normalView, positionViewDirection, screenSize,
  abs, sign, max, min, pow, dot, mix, saturate, smoothstep, length, select, reflector} from 'three/tsl';
import {unzip, picture, parts} from './room.js';

export const ROOM = {min: [-6.2, 0, -6.5], max: [6.2, 4.3, 6]};
export const DOOR = {z: [-0.75, 3.45], top: 2.5, out: 2.6};
const HERE = 'workshop/', CAR = [0.99, 2.35], SHADE = [4, 5];
const LAMPS = [[-1.75, 3.3, 0.3, 0, 90, 0.22, 4.9, '#e4edff', 26], [1.75, 3.3, 0.3, 0, 90, 0.22, 4.9, '#e4edff', 26], [-5.45, 1.45, 3.9, 128, 0, 0.22, 1.55, '#f3f7ff', 42], [5, 1.45, -5.45, -40, 0, 0.22, 1.55, '#f3f7ff', 42]];
let files = null;
export function loadShop(small) {
  const s = small ? '-s' : '';
  const pic = (n, aniso) => picture(THREE, HERE + n + '.webp', aniso);
  files ||= Promise.all([unzip(HERE + 'room.gz'), pic('floor' + s, small ? 4 : 16), pic('shell' + s), pic('props' + s), pic('shade', 1)])
    .catch(e => { console.warn('Vice Studio: the workshop could not be loaded', e); files = null; return null; });
  return files;
}
const NEAR = 1.15;
const near = (x0, x1, z0, z1) => (z1 < ROOM.min[2] + NEAR ? 1 : 0) + (z0 > ROOM.max[2] - NEAR ? 2 : 0) + (x1 < ROOM.min[0] + NEAR ? 4 : 0) + (x0 > ROOM.max[0] - NEAR ? 8 : 0);
function atWalls(g) {
  const p = g.attributes.position.array, ix = g.index.array, sorted = new Map();
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3;
    const w = near(Math.min(p[a], p[b], p[c]), Math.max(p[a], p[b], p[c]), Math.min(p[a + 2], p[b + 2], p[c + 2]), Math.max(p[a + 2], p[b + 2], p[c + 2]));
    (sorted.get(w) || sorted.set(w, []).get(w)).push(ix[i], ix[i + 1], ix[i + 2]);
  }
  for (const [w, list] of sorted) {
    const o = new THREE.BufferGeometry();
    for (const k in g.attributes) o.setAttribute(k, g.attributes[k]);
    o.setIndex(new THREE.BufferAttribute(new Uint32Array(list), 1)); sorted.set(w, o);
  }
  return sorted;
}
export function buildShop([buf, floorT, shellT, propsT, shadeT], {foot, shaded, mirrorScale, grain}) {
  const P = parts(THREE, buf), G = new THREE.Group();
  for (const g of [P.shell, P.props, P.lamps]) g.computeVertexNormals();
  const shop = {group: G, bright: uniform(1.7), lamps: uniform(0), shine: uniform(1), car: uniform(0).onFrameUpdate(() => shaded() ? 1 : 0)};
  const light = t => t.rgb.mul(t.rgb).mul(t.rgb).mul(P.scale).mul(shop.bright);
  const flat = (g, node, extra) => {
    const m = node.isMaterial ? node : new THREE.MeshBasicNodeMaterial({fog: false, ...extra}); if (m !== node) m.colorNode = node;
    const o = new THREE.Mesh(g, m); o.userData.noVoxel = true; o.castShadow = o.receiveShadow = false; o.matrixAutoUpdate = false; G.add(o); return o;
  };
  shop.at = [];
  for (const [k, g, t] of [['walls', P.shell, shellT], ['things', P.props, propsT]]) {
    const sorted = atWalls(g);
    shop[k] = flat(sorted.get(0), light(texture(t, uv())));
    for (const [w, q] of sorted) if (w) shop.at.push(Object.assign(flat(q, shop[k].material), {kind: k, near: w}));
  }
  shop.look = (from, to) => {
    const z = to.z + (from.z - to.z) * (ROOM.max[0] - to.x) / (from.x - to.x), door = z > DOOR.z[0] && z < DOOR.z[1];
    const there = near(from.x, from.x, from.z, from.z) & (door ? 7 : 15);
    for (const o of shop.at) o.visible = !(o.near & there);
  };
  const lampC = attribute('color', 'vec3'), top = max(lampC.r, max(lampC.g, lampC.b)), pure = float(1).sub(min(lampC.r, min(lampC.g, lampC.b)).div(top));
  shop.lights = flat(P.lamps, mix(lampC.div(top).mul(min(top.mul(0.11), mix(float(4), float(1.5), pure))), lampC, shop.lamps), {side: THREE.DoubleSide});
  const [x0, , z0] = ROOM.min, [x1, , z1] = ROOM.max, w = x1 - x0, d = z1 - z0, here = positionWorld.xz, F = foot, ref = vec2(...CAR), reach = vec2(...SHADE);
  const far = abs(here), q = vec2(select(far.x.lessThan(F.half.x), far.x.div(F.half.x).mul(ref.x), far.x.sub(F.half.x).add(ref.x)), select(far.y.lessThan(F.half.y), far.y.div(F.half.y).mul(ref.y), far.y.sub(F.half.y).add(ref.y))).mul(sign(here));
  const edge = smoothstep(0, 0.12, min(reach.x.sub(abs(q.x)).div(reach.x), reach.y.sub(abs(q.y)).div(reach.y)));
  const shade = mix(float(1), min(texture(shadeT, vec2(q.x.div(reach.x.mul(2)).add(0.5), float(0.5).sub(q.y.div(reach.y.mul(2))))).r.mul(1.1), float(1)), edge.mul(shop.car));
  const mirror = shop.mirror = reflector({resolutionScale: mirrorScale, bounces: false, generateMipmaps: true});
  mirror.target.rotateX(-Math.PI / 2); G.add(mirror.target);
  const worn = texture(grain, here.mul(0.32)).r, out = length(max(far.sub(F.half), vec2(0)));
  const spread = smoothstep(0, 2, out).mul(0.8).add(0.2), soft = spread.mul(worn.mul(1.8).add(2.1)).add(0.5), lod = max(float(0), soft.add(screenSize.y.div(1440).log2()).sub(1.1));
  const r = soft.mul(spread).mul(2.5).div(screenSize), tap = (x, y) => mirror.sample(mirror.uvNode.add(r.mul(vec2(x, y)))).level(lod).rgb;
  const image = tap(0, 0).mul(0.32).add(tap(-0.8, -0.35).add(tap(0.8, 0.35)).add(tap(0.35, -0.8)).add(tap(-0.35, 0.8)).mul(0.17));
  const facing = saturate(dot(normalView, positionViewDirection)), fresnel = float(0.075).add(pow(float(1).sub(facing), 5).mul(0.925)).mul(float(1).sub(worn.mul(0.55)));
  const base = light(texture(floorT, vec2(here.x.sub(x0).div(w), float(1).sub(here.y.sub(z0).div(d)))));
  shop.floor = flat(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2), base.mul(shade).add(image.min(vec3(2.4)).mul(fresnel).mul(shop.shine)));
  const first = new THREE.Mesh(new THREE.PlaneGeometry(0.001, 0.001), new THREE.MeshStandardNodeMaterial({color: 0, fog: false}));
  first.position.y = -0.5; first.renderOrder = -20; first.frustumCulled = false; first.userData.noVoxel = true; G.add(first);
  shop.floor.renderOrder = 20;
  shop.paint = on => {
    shop.lamps.value = on ? 1 : 0; shop.floor.material = on ? shop.dull : shop.shiny;
    for (const o of shop.at) { if (on) o.out = !o.visible; o.visible = on || !o.out; }
  };
  const srgb = v => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
  const drawn = (t, size, over) => {
    const c = document.createElement('canvas'), k = Math.min(1, size / t.image.width); c.width = t.image.width * k; c.height = t.image.height * k;
    const x = c.getContext('2d', {willReadFrequently: true}); x.drawImage(t.image, 0, 0, c.width, c.height);
    const im = x.getImageData(0, 0, c.width, c.height), a = im.data, L = Uint8ClampedArray.from({length: 256}, (_, i) => srgb((i / 255) ** 3) * 255);
    for (let i = 0; i < a.length; i += 4) { a[i] = L[a[i]]; a[i + 1] = L[a[i + 1]]; a[i + 2] = L[a[i + 2]]; }
    x.putImageData(im, 0, 0); over?.(x, c);
    const q = new THREE.CanvasTexture(c); q.flipY = false; q.colorSpace = THREE.SRGBColorSpace; return q;
  };
  const lit = (map, roughness) => new THREE.MeshStandardMaterial({color: 0x000000, roughness, metalness: 0, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: P.scale * shop.bright.value});
  const shadeOn = (x, c) => {
    const s = document.createElement('canvas'); s.width = shadeT.image.width; s.height = shadeT.image.height;
    const y = s.getContext('2d', {willReadFrequently: true}); y.drawImage(shadeT.image, 0, 0);
    const im = y.getImageData(0, 0, s.width, s.height), a = im.data;
    for (let i = 0; i < a.length; i += 4) a[i] = a[i + 1] = a[i + 2] = Math.min(1, a[i] / 255 * 1.1) ** (1 / 2.2) * 255;
    y.putImageData(im, 0, 0);
    const hx = F.half.value.x + SHADE[0] - CAR[0], hz = F.half.value.y + SHADE[1] - CAR[1], u = v => (v - x0) / w * c.width, q = v => (1 - (v - z0) / d) * c.height;
    x.globalCompositeOperation = 'multiply'; x.drawImage(s, u(-hx), q(hz), u(hx) - u(-hx), q(-hz) - q(hz));
  };
  shop.trace = on => {
    const real = shop.real ||= {walls: shop.walls.material, things: shop.things.material, floor: shop.shiny};
    if (on) {
      shop.plain ||= {walls: lit(drawn(shellT, 2048), 1), things: lit(drawn(propsT, 2048), 1), lights: glow()};
      shop.plain.floor?.emissiveMap.dispose(); shop.plain.floor = lit(drawn(floorT, 2048, shaded() ? shadeOn : null), 0.09);
      if (!shop.plain.lights.parent) G.add(shop.plain.lights);
    }
    if (shop.plain) shop.plain.lights.visible = on;
    shop.lights.visible = !on;
    for (const k of ['walls', 'things', 'floor']) shop[k].material = on ? shop.plain[k] : real[k];
    for (const o of shop.at) o.material = shop[o.kind].material;
  };
  function glow() {
    const g = new THREE.Group(), pos = P.lamps.attributes.position, col = P.lamps.attributes.color, ix = P.lamps.index.array, sets = new Map();
    for (let i = 0; i < ix.length; i += 3) { const v = ix[i], k = [col.getX(v), col.getY(v), col.getZ(v)].map(n => n.toFixed(2)).join(); (sets.get(k) || sets.set(k, []).get(k)).push(ix[i], ix[i + 1], ix[i + 2]); }
    for (const [k, list] of sets) {
      const [r, gr, b] = k.split(',').map(Number), m = Math.max(r, gr, b), q = new THREE.BufferGeometry(), at = new Float32Array(list.length * 3);
      list.forEach((v, i) => { at[i * 3] = pos.getX(v); at[i * 3 + 1] = pos.getY(v); at[i * 3 + 2] = pos.getZ(v); });
      q.setAttribute('position', new THREE.BufferAttribute(at, 3)); q.computeVertexNormals();
      g.add(new THREE.Mesh(q, new THREE.MeshStandardMaterial({color: 0x000000, side: THREE.DoubleSide, emissive: new THREE.Color(r / m, gr / m, b / m), emissiveIntensity: Math.min(m * 0.11, 3)})));
    }
    return g;
  }
  shop.lampList = () => LAMPS.map(([x, y, z, ry, rx, lw, lh, c, L]) => {
    const l = new THREE.RectAreaLight(c, L * shop.bright.value, lw, lh);
    l.position.set(x, y, z); l.rotation.set(rx ? -Math.PI / 2 : 0, rx ? 0 : (ry + 180) * Math.PI / 180, 0); l.visibleToCameraRays = false; return l;
  });
  shop.shiny = shop.floor.material; shop.dull = new THREE.MeshBasicNodeMaterial({fog: false}); shop.dull.colorNode = base;
  return shop;
}
