// The Sable Coast: a heightfield coast with a long ridge line, a rift gorge, a river mouth and a
// flattened airfield plateau. Heights are sampled from one grid so the renderer, the aircraft's
// altimeter and the crash test all agree about where the ground is.

import { WORLD, FIELD } from './config.js';
import { makeNoise2D, fbm, clamp, smoothstep, lerp } from './util.js';

// The gorge the Rift Run mission flies: a polyline through the northern ridges.
const GORGE = [
  [-2600, -900], [-1750, -1150], [-1050, -600], [-600, 60], [-150, 500], [500, 900], [1250, 1150],
];

export class Terrain {
  constructor(seed = 20261126) {
    this.size = WORLD.size;
    this.cells = WORLD.cells;
    this.step = this.size / this.cells;
    this.half = this.size / 2;
    this.n1 = makeNoise2D(seed);
    this.n2 = makeNoise2D(seed ^ 0x9e3779b9);
    this.n3 = makeNoise2D(seed + 7717);
    this.heights = new Float32Array((this.cells + 1) * (this.cells + 1));
    this.build();
  }

  // Raw geology, before the airfield is carved into it.
  shape(x, z) {
    const nx = x / 2100, nz = z / 2100;
    // A coastline: land in the north-east, open sea in the south-west.
    const shore = (x * 0.72 + z * 0.69) / this.half;      // -1 sea .. +1 inland
    const land = smoothstep(-0.42, 0.24, shore);
    const hills = fbm(this.n1, nx * 2.4 + 11.3, nz * 2.4 - 4.1, 5);
    const ridge = 1 - Math.abs(fbm(this.n2, nx * 1.35 - 7.7, nz * 1.35 + 3.2, 4));
    const rift = Math.exp(-Math.pow((nx * 0.9 + nz * 0.45 + 0.28) * 3.1, 2));
    const detail = fbm(this.n3, nx * 9.0, nz * 9.0, 3) * 26;

    let h = 40 + hills * 150 + Math.pow(ridge, 3.2) * 470 - rift * 150 + detail;
    h *= land;
    h -= (1 - land) * 90;

    // Cut the gorge: the ground falls to a fifth of its height within 130 m of the centreline and
    // climbs back over the next 300 m, which gives the valley walls something to be steep about.
    const d = gorgeDistance(x, z);
    const cut = 1 - smoothstep(95, 360, d);
    if (cut > 0) h = lerp(h, Math.max(24, h * 0.14), cut);
    return h;
  }

  build() {
    const n = this.cells + 1;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = -this.half + i * this.step;
        const z = -this.half + j * this.step;
        let h = this.shape(x, z);
        // Carve a level shelf for the airfield: exactly FIELD.y inside the strip's approach box,
        // easing out into the hills around it.
        const dx = x - FIELD.x, dz = z - FIELD.z;
        const dirX = Math.sin(FIELD.heading), dirZ = Math.cos(FIELD.heading);
        const along = dx * dirX + dz * dirZ;
        const across = -dx * dirZ + dz * dirX;
        const w = (1 - smoothstep(FIELD.length * 0.52, FIELD.length * 0.82, Math.abs(along))) *
                  (1 - smoothstep(FIELD.width * 2.2, FIELD.width * 4.4, Math.abs(across)));
        h = lerp(h, FIELD.y, w);
        this.heights[j * n + i] = h;
      }
    }
  }

  gridAt(x, z) {
    const n = this.cells + 1;
    const fx = clamp((x + this.half) / this.step, 0, this.cells - 0.0001);
    const fz = clamp((z + this.half) / this.step, 0, this.cells - 0.0001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const tx = fx - i, tz = fz - j;
    const h00 = this.heights[j * n + i];
    const h10 = this.heights[j * n + i + 1];
    const h01 = this.heights[(j + 1) * n + i];
    const h11 = this.heights[(j + 1) * n + i + 1];
    return lerp(lerp(h00, h10, tx), lerp(h01, h11, tx), tz);
  }

  heightAt(x, z) {
    return Math.max(this.gridAt(x, z), 0);
  }

  // Surface normal from finite differences on the sampled grid.
  normalAt(x, z, out) {
    const d = this.step * 0.5;
    const hx = this.heightAt(x + d, z) - this.heightAt(x - d, z);
    const hz = this.heightAt(x, z + d) - this.heightAt(x, z - d);
    const nx = -hx, ny = 2 * d, nz = -hz;
    const len = Math.hypot(nx, ny, nz) || 1;
    out[0] = nx / len; out[1] = ny / len; out[2] = nz / len;
    return out;
  }

  isWater(x, z) {
    return this.gridAt(x, z) < 0;
  }

  // Terrain colour for one face, given its centroid and normal. Slope picks rock, height picks
  // snow, and a slow noise breaks the hillsides into grass, scrub and forest.
  faceColor(x, z, ny, drift) {
    const h = this.gridAt(x, z);
    const patch = fbm(this.n3, x / 340, z / 340, 2) * 0.5 + 0.5;
    const veg = clamp(0.30 + patch * 0.62 + drift, 0, 1);
    let col;
    if (h < 2.2) {
      col = [0.62, 0.56, 0.40];
    } else if (h < 26) {
      col = [0.60, 0.54, 0.35].map((c, i) => lerp(c, [0.33, 0.40, 0.22][i], smoothstep(4, 24, h)));
    } else {
      const forest = smoothstep(0.35, 0.8, veg);
      col = [
        lerp(0.34, 0.16, forest),
        lerp(0.42, 0.27, forest),
        lerp(0.22, 0.15, forest),
      ];
    }
    const rock = smoothstep(0.86, 0.58, ny);
    if (rock > 0) {
      const r = [0.45, 0.40, 0.34];
      col = [lerp(col[0], r[0], rock), lerp(col[1], r[1], rock), lerp(col[2], r[2], rock)];
    }
    const snow = smoothstep(420, 560, h) * smoothstep(0.62, 0.85, ny);
    if (snow > 0) col = [lerp(col[0], 0.90, snow), lerp(col[1], 0.92, snow), lerp(col[2], 0.95, snow)];
    // Cast shadow: faces pointing away from sun (sunDir = [-0.42, 0.24, 0.87]) get darker.
    // Approximate by checking if the face normal opposes the sun's horizontal projection.
    const sun = PALETTE.sunDir;
    const sunHorizontal = Math.hypot(sun[0], sun[2]) || 1;
    const sunDx = sun[0] / sunHorizontal, sunDz = sun[2] / sunHorizontal;
    // Face normal horizontal component (flipped because normal points up)
    const nx = -sunDx * (1 - ny * ny); // approximate
    const nz = -sunDz * (1 - ny * ny);
    // Better: use the actual surface gradient
    const d = this.step * 0.5;
    const hx = this.heightAt(x + d, z) - this.heightAt(x - d, z);
    const hz = this.heightAt(x, z + d) - this.heightAt(x, z - d);
    const gradLen = Math.hypot(hx, hz) || 1;
    const gx = hx / gradLen, gz = hz / gradLen;
    // Shadow when surface slopes away from sun
    const shadowDot = gx * sunDx + gz * sunDz;
    if (shadowDot > 0.15 && ny > 0.3) {
      const shadow = Math.min(0.35, shadowDot * 0.5);
      col = [col[0] * (1 - shadow), col[1] * (1 - shadow), col[2] * (1 - shadow)];
    }
    return col;
  }
}

// Distance from a point to the gorge centreline, in metres.
function gorgeDistance(x, z) {
  let best = Infinity;
  for (let i = 0; i < GORGE.length - 1; i++) {
    const [ax, az] = GORGE[i];
    const [bx, bz] = GORGE[i + 1];
    const vx = bx - ax, vz = bz - az;
    const len2 = vx * vx + vz * vz || 1;
    let t = ((x - ax) * vx + (z - az) * vz) / len2;
    t = clamp(t, 0, 1);
    const dx = x - (ax + vx * t), dz = z - (az + vz * t);
    const d = Math.hypot(dx, dz);
    if (d < best) best = d;
  }
  return best;
}
