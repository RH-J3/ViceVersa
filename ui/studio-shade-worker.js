import {build, cast} from './studio-shade-cast.js';

self.onmessage = ({data: q}) => {
  try {
    const T = build(q.tri), {min, c, nx, ny, z0, z1, dirs, far} = q, rays = dirs.length / 4;
    const n = nx * ny * (z1 - z0), open = new Float32Array(n), back = new Uint8Array(n);
    let wsum = 0;
    for (let r = 0; r < rays; r++) wsum += dirs[r * 4 + 3];
    for (let z = z0, i = 0; z < z1; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
      const ox = min[0] + (x + 0.5) * c, oy = min[1] + (y + 0.5) * c, oz = min[2] + (z + 0.5) * c;
      let out = 0, b = 0;
      for (let r = 0; r < rays; r++) {
        const h = cast(T, ox, oy, oz, dirs[r * 4], dirs[r * 4 + 1], dirs[r * 4 + 2], far);
        if (!h) out += dirs[r * 4 + 3]; else if (h === 2) b++;
      }
      open[i] = out / wsum; back[i] = b;
    }
    self.postMessage({z0, z1, open, back}, [open.buffer, back.buffer]);
  } catch (e) { self.postMessage({error: String(e?.message || e)}); }
};
