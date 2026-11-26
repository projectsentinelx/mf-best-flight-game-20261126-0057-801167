// The world as triangles: the terrain mesh with its two-level level of detail, the sea, the
// airfield with its runway markings and hangars, the forest, the mission gates and the ridge
// beacons. Everything is culled to the view distance before it ever reaches the rasteriser.

import { WORLD, FIELD, PALETTE } from './config.js';
import { makeNoise2D, mulberry32, clamp, smoothstep, lerp } from './util.js';

export class Scene {
  constructor(terrain, seed = 7) {
    this.terrain = terrain;
    this.seed = seed;
    this.detailNoise = makeNoise2D(seed + 77);
    this.cellColors = new Float32Array(terrain.cells * terrain.cells * 3);
    this.cellJitter = new Float32Array(terrain.cells * terrain.cells);
    this.buildColors();
    this.buildForest();
    this.buildField();
    this.gates = [];
    this.beacons = [];
    this.clouds = makeClouds(terrain);
  }

  buildColors() {
    const t = this.terrain;
    const n = t.cells;
    const rand = mulberry32(9911);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = -t.half + (i + 0.5) * t.step;
        const z = -t.half + (j + 0.5) * t.step;
        const hx = t.gridAt(x + 40, z) - t.gridAt(x - 40, z);
        const hz = t.gridAt(x, z + 40) - t.gridAt(x, z - 40);
        const ny = 80 / Math.hypot(hx, 80, hz);
        const c = t.faceColor(x, z, ny, (rand() - 0.5) * 0.22);
        const k = (j * n + i) * 3;
        this.cellColors[k] = c[0];
        this.cellColors[k + 1] = c[1];
        this.cellColors[k + 2] = c[2];
        this.cellJitter[j * n + i] = 0.92 + rand() * 0.16;
      }
    }
  }

  // Conifers on the wooded slopes: cheap crossed billboards, only near the camera.
  buildForest() {
    const t = this.terrain;
    const rand = mulberry32(4242);
    this.trees = [];
    for (let i = 0; i < 2600; i++) {
      const x = (rand() - 0.5) * WORLD.size * 0.94;
      const z = (rand() - 0.5) * WORLD.size * 0.94;
      const h = t.gridAt(x, z);
      if (h < 12 || h > 330) continue;
      const nrm = t.normalAt(x, z, [0, 0, 0]);
      if (nrm[1] < 0.86) continue;
      const patch = makeNoise2D(31)(x / 260, z / 260);
      if (patch < 0.02) continue;
      const nearField = Math.hypot(x - FIELD.x, z - FIELD.z) < FIELD.length * 0.62;
      if (nearField) continue;
      this.trees.push({ x, y: h, z, r: 3.4 + rand() * 3.2, h: 11 + rand() * 12 });
    }
  }

  // Airfield: runway slab, markings, edge lights, apron, hangars and a control tower.
  buildField() {
    const t = this.terrain;
    const y = FIELD.y + 0.5;
    // Heading is a compass bearing: 0 points north (+z), 090 points east (+x).
    const dirX = Math.sin(FIELD.heading), dirZ = Math.cos(FIELD.heading);
    const nx = -dirZ, nz = dirX;
    const P = (along, across, up = 0) => [FIELD.x + dirX * along + nx * across, y + up, FIELD.z + dirZ * along + nz * across];
    this.fieldQuads = [];
    const quad = (p, q, r, s, color, opt = {}) => this.fieldQuads.push({ p, q, r, s, color, ...opt });

    // Paved strip and its shoulders.
    quad(P(-FIELD.length / 2, -FIELD.width / 2), P(FIELD.length / 2, -FIELD.width / 2),
         P(FIELD.length / 2, FIELD.width / 2), P(-FIELD.length / 2, FIELD.width / 2), PALETTE.asphalt);
    // Taxiway leading to the apron on the seaward side.
    quad(P(-120, -FIELD.width / 2), P(-60, -FIELD.width / 2), P(-60, -FIELD.width / 2 - 260), P(-120, -FIELD.width / 2 - 260), [0.22, 0.22, 0.23]);
    // Apron.
    quad(P(-190, -FIELD.width / 2 - 300), P(40, -FIELD.width / 2 - 300), P(40, -FIELD.width / 2 - 470), P(-190, -FIELD.width / 2 - 470), [0.25, 0.25, 0.26]);

    // Threshold bars, centreline dashes and touchdown markers.
    for (let side = -1; side <= 1; side += 2) {
      for (let b = 0; b < 6; b++) {
        const a = side * (FIELD.length / 2 - 26 - b * 15);
        quad(P(a, -FIELD.width / 2 + 12), P(a + 9 * side, -FIELD.width / 2 + 12),
             P(a + 9 * side, -FIELD.width / 2 + 30), P(a, -FIELD.width / 2 + 30), PALETTE.marking, { flat: true });
        quad(P(a, FIELD.width / 2 - 30), P(a + 9 * side, FIELD.width / 2 - 30),
             P(a + 9 * side, FIELD.width / 2 - 12), P(a, FIELD.width / 2 - 12), PALETTE.marking, { flat: true });
      }
      for (let d = 0; d < 9; d++) {
        const a = side * (110 + d * 55);
        quad(P(a, -1.8), P(a + 26 * side, -1.8), P(a + 26 * side, 1.8), P(a, 1.8), PALETTE.marking, { flat: true });
      }
      for (let m = 0; m < 2; m++) {
        const a = side * (FIELD.length / 2 - 78 - m * 30);
        for (let s = 0; s < 3; s++) {
          const c = -22 + s * 16;
          quad(P(a, c), P(a + 20 * side, c), P(a + 20 * side, c + 9), P(a, c + 9), PALETTE.marking, { flat: true });
        }
      }
    }
    // Runway edge lights, every 100 m on both sides.
    this.runwayLights = [];
    for (let a = -FIELD.length / 2 + 20; a <= FIELD.length / 2 - 20; a += 100) {
      for (let side = -1; side <= 1; side += 2) {
        this.runwayLights.push(P(a, side * (FIELD.width / 2 + 6), 1.2));
      }
    }
    // Approach lights off the 09 threshold, seaward.
    this.approachLights = [];
    for (let i = 1; i <= 8; i++) this.approachLights.push(P(-FIELD.length / 2 - i * 55, 0, 1.6));

    // Hangars and tower as simple boxes, placed on the apron.
    this.props = [];
    const box = (cx, cz, w, hgt, d, color) => this.props.push({ cx, cz, w, h: hgt, d, color });
    box(...this.toWorld(-120, -FIELD.width / 2 - 380), 62, 16, 44, [0.33, 0.34, 0.33]);
    box(...this.toWorld(10, -FIELD.width / 2 - 380), 54, 14, 40, [0.30, 0.31, 0.31]);
    box(...this.toWorld(-60, -FIELD.width / 2 - 520), 16, 26, 16, [0.42, 0.42, 0.40]);
  }

  toWorld(along, across) {
    const dirX = Math.sin(FIELD.heading), dirZ = Math.cos(FIELD.heading);
    return [FIELD.x + dirX * along - dirZ * across, FIELD.z + dirZ * along + dirX * across];
  }

  // Mission props: a course of gates, or three ridge beacons.
  setGates(positions) {
    this.gates = positions.map((g, i) => ({
      pos: g.pos,
      dir: g.dir,
      radius: g.radius ?? 46,
      index: i,
      color: g.color ?? [0.30, 0.95, 0.85],
    }));
  }

  setBeacons(points) {
    this.beacons = points.map((p, i) => ({ pos: p, index: i, alive: true, hitFlash: 0 }));
  }

  draw(renderer, cam, state) {
    this.drawTerrain(renderer, cam);
    this.drawWater(renderer, cam);
    this.drawField(renderer, cam);
    this.drawTrees(renderer, cam);
    this.drawGates(renderer, cam, state);
    this.drawBeacons(renderer, cam);
  }

  drawTerrain(r, cam) {
    const t = this.terrain, n = t.cells, step = t.step, half = t.half;
    const cx = cam.pos[0], cz = cam.pos[2];
    const fine = 2400, far = WORLD.viewDistance;
    const hg = t.heights;
    const col = this.cellColors, jit = this.cellJitter;
    const stride = n + 1;
    const detailR = 620;

    // One quad from four grid corners, coloured from the cell that holds its first corner.
    const quad = (i0, j0, span, shadeOverride) => {
      const x0 = -half + i0 * step, z0 = -half + j0 * step;
      const h0 = hg[j0 * stride + i0];
      const h1 = hg[j0 * stride + i0 + span];
      const h2 = hg[(j0 + span) * stride + i0 + span];
      const h3 = hg[(j0 + span) * stride + i0];
      const k = (j0 * n + i0) * 3;
      const j = jit[j0 * n + i0] * (shadeOverride ?? 1);
      const c = [col[k] * j, col[k + 1] * j, col[k + 2] * j];
      const s = step * span;
      const A = [x0, h0, z0], B = [x0 + s, h1, z0], C = [x0 + s, h2, z0 + s], D = [x0, h3, z0 + s];
      r.addTriangle(A, B, C, c);
      r.addTriangle(A, C, D, [c[0] * 0.97, c[1] * 0.97, c[2] * 0.97]);
    };

    for (let j0 = 0; j0 < n; j0++) {
      const z0 = -half + j0 * step;
      if (z0 + step < cz - far || z0 > cz + far) continue;
      for (let i0 = 0; i0 < n; i0++) {
        const x0 = -half + i0 * step;
        if (x0 + step < cx - far || x0 > cx + far) continue;
        const dx = x0 + step * 0.5 - cx, dz = z0 + step * 0.5 - cz;
        const dist = Math.sqrt(dx * dx + dz * dz);
        if (dist > far) continue;
        if (dist < detailR) {
          this.detailCell(r, i0, j0, x0, z0, step);
        } else if (dist < fine) {
          quad(i0, j0, 1);
        } else if ((i0 & 1) === 0 && (j0 & 1) === 0) {
          quad(i0, j0, 2, 0.99);
        }
      }
    }
  }

  // Close to the camera the 100 m cell is split 3x3 with a little relief that dies out at the cell
  // edge, so flying low shows ground texture instead of four huge facets, with no seams.
  detailCell(r, i0, j0, x0, z0, step) {
    const t = this.terrain, n = t.cells, stride = n + 1, hg = t.heights;
    const col = this.cellColors, jit = this.cellJitter;
    const k = (j0 * n + i0) * 3;
    const jf = jit[j0 * n + i0];
    const base = [col[k] * jf, col[k + 1] * jf, col[k + 2] * jf];
    const h00 = hg[j0 * stride + i0], h10 = hg[j0 * stride + i0 + 1];
    const h01 = hg[(j0 + 1) * stride + i0], h11 = hg[(j0 + 1) * stride + i0 + 1];
    const sub = 3;
    const pts = [];
    for (let b = 0; b <= sub; b++) {
      const v = b / sub;
      for (let a = 0; a <= sub; a++) {
        const u = a / sub;
        const h = (h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v;
        const bump = Math.sin(Math.PI * u) * Math.sin(Math.PI * v) *
          this.detailNoise((x0 + u * step) / 42, (z0 + v * step) / 42) * 5.2;
        pts.push([x0 + u * step, h + bump, z0 + v * step]);
      }
    }
    const at = (a, b) => pts[b * (sub + 1) + a];
    for (let b = 0; b < sub; b++) {
      for (let a = 0; a < sub; a++) {
        const shade = 0.92 + ((a * 7 + b * 13) % 5) * 0.035;
        const c = [base[0] * shade, base[1] * shade, base[2] * shade];
        r.addTriangle(at(a, b), at(a + 1, b), at(a + 1, b + 1), c);
        r.addTriangle(at(a, b), at(a + 1, b + 1), at(a, b + 1), [c[0] * 0.97, c[1] * 0.97, c[2] * 0.97]);
      }
    }
  }

  drawWater(r, cam) {
    const t = this.terrain;
    const n = 12, size = WORLD.size * 1.15, step = size / n, half = size / 2;
    const sun = PALETTE.sunDir;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x0 = -half + i * step, z0 = -half + j * step;
        const mx = x0 + step / 2 - cam.pos[0], mz = z0 + step / 2 - cam.pos[2];
        const dist = Math.hypot(mx, mz);
        if (dist > WORLD.viewDistance * 1.1) continue;
        const floor = t.gridAt(x0 + step / 2, z0 + step / 2);
        if (floor > 25) continue;
        // Depth drives the colour: turquoise over the shelf, deep blue out past the drop-off.
        const depth = Math.max(0, -floor);
        const deep = smoothstep(3, 110, depth);
        const inv = 1 / (dist || 1);
        // View vector from water to camera
        const viewDir = [mx, -cam.pos[1], mz];
        const viewLen = Math.hypot(viewDir[0], viewDir[1], viewDir[2]) || 1;
        const vx = viewDir[0] / viewLen, vy = viewDir[1] / viewLen, vz = viewDir[2] / viewLen;
        // Sun reflection vector (view reflected across water normal [0,1,0])
        const rx = vx, ry = -vy, rz = vz;
        const sunAlign = rx * sun[0] + ry * sun[1] + rz * sun[2];
        // Fresnel term - stronger at glancing angles
        const fresnel = Math.pow(1 - Math.max(0, vy), 3.5);
        // Specular highlight - sharp for calm water
        const spec = Math.pow(Math.max(0, sunAlign), 52) * (1 - deep) * fresnel * 2.5;
        // Base water color with depth
        const c = [
          lerp(0.12, PALETTE.water[0], deep) + spec * 1.0,
          lerp(0.32, PALETTE.water[1], deep) + spec * 0.8,
          lerp(0.40, PALETTE.water[2], deep) + spec * 0.5,
        ];
        // Foam at shoreline
        const foam = 1 - smoothstep(0, 2.4, depth);
        if (foam > 0) {
          const foamAmt = foam * 0.7 * (1 - deep);
          c[0] = lerp(c[0], 0.85, foamAmt);
          c[1] = lerp(c[1], 0.88, foamAmt);
          c[2] = lerp(c[2], 0.82, foamAmt);
        }
        // Subtle normal-mapped ripple via view-dependent term
        const ripple = Math.sin(mx * 0.08 + cam.time * 1.2) * Math.sin(mz * 0.08) * 0.015 * (1 - deep);
        c[0] = Math.min(1, c[0] + ripple);
        c[1] = Math.min(1, c[1] + ripple);
        c[2] = Math.min(1, c[2] + ripple);
        const A = [x0, 0, z0], B = [x0 + step, 0, z0], C = [x0 + step, 0, z0 + step], D = [x0, 0, z0 + step];
        r.addTriangle(A, B, C, c, true);
        r.addTriangle(A, C, D, [c[0] * 0.94, c[1] * 0.94, c[2] * 0.96], true);
      }
    }
  }

  drawField(r, cam) {
    for (const q of this.fieldQuads) {
      const dx = q.p[0] - cam.pos[0], dz = q.p[2] - cam.pos[2];
      if (dx * dx + dz * dz > 3600 * 3600) continue;
      const c = q.color;
      if (q.flat) r.addTriangle(q.p, q.q, q.r, c, true), r.addTriangle(q.p, q.r, q.s, c, true);
      else r.addTriangle(q.p, q.q, q.r, c), r.addTriangle(q.p, q.r, q.s, c);
    }
    // Lights read as points of light at any range, not as slabs: a small fixed angular size.
    const billboard = (p, size, color) => {
      const fx = p[0] - cam.pos[0], fy = p[1] - cam.pos[1], fz = p[2] - cam.pos[2];
      const d = Math.hypot(fx, fy, fz);
      if (d > 1400) return;
      const s = Math.max(0.4, d * 0.0012) * (size / 1.2);
      const ux = -fz, uz = fx;
      const ul = Math.hypot(ux, uz) || 1;
      const ax = (ux / ul) * s, az = (uz / ul) * s;
      const A = [p[0] - ax, p[1], p[2] - az], B = [p[0] + ax, p[1], p[2] + az];
      const C = [p[0] + ax, p[1] + s * 1.4, p[2] + az], D = [p[0] - ax, p[1] + s * 1.4, p[2] - az];
      r.addTriangle(A, B, C, color, true);
      r.addTriangle(A, C, D, color, true);
    };
    for (const p of this.runwayLights) billboard(p, 1.1, [1.0, 0.85, 0.55]);
    for (const p of this.approachLights) billboard(p, 1.4, [1.0, 0.55, 0.35]);

    for (const b of this.props) {
      const y = FIELD.y;
      const dx = Math.sin(FIELD.heading), dz = Math.cos(FIELD.heading);
      const ax = -dz, az = dx;
      const corner = (u, v, h) => [b.cx + dx * u + ax * v, y + h, b.cz + dz * u + az * v];
      const w = b.w / 2, d = b.d / 2;
      const quadT = (p, q, rr, s) => { r.addTriangle(p, q, rr, b.color); r.addTriangle(p, rr, s, b.color); };
      quadT(corner(-w, -d, b.h), corner(w, -d, b.h), corner(w, d, b.h), corner(-w, d, b.h));
      quadT(corner(-w, -d, 0), corner(-w, -d, b.h), corner(w, -d, b.h), corner(w, -d, 0));
      quadT(corner(-w, d, 0), corner(w, d, 0), corner(w, d, b.h), corner(-w, d, b.h));
      quadT(corner(-w, -d, 0), corner(-w, d, 0), corner(-w, d, b.h), corner(-w, -d, b.h));
      quadT(corner(w, -d, 0), corner(w, d, 0), corner(w, d, b.h), corner(w, -d, b.h));
    }
  }

  drawTrees(r, cam) {
    const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
    const px = -fz, pz = fx;  // horizontal perpendicular to the camera heading
    const near = 1500;
    const treeColor = [0.13, 0.22, 0.14];
    const treeLit = [0.20, 0.30, 0.17];
    for (const t of this.trees) {
      const dx = t.x - cam.pos[0], dz = t.z - cam.pos[2];
      const d2 = dx * dx + dz * dz;
      if (d2 > near * near) continue;
      const dark = 0.55 + 0.45 * (1 - Math.sqrt(d2) / near);
      const c = [treeColor[0] * dark + treeLit[0] * (1 - dark), treeColor[1] * dark + treeLit[1] * (1 - dark), treeColor[2] * dark + treeLit[2] * (1 - dark)];
      const ax = px * t.r, az = pz * t.r;
      const top = [t.x, t.y + t.h, t.z];
      r.addTriangle([t.x - ax, t.y, t.z - az], [t.x + ax, t.y, t.z + az], top, c);
      r.addTriangle([t.x - ax * 0.72, t.y + t.h * 0.45, t.z - az * 0.72], [t.x + ax * 0.72, t.y + t.h * 0.45, t.z + az * 0.72], top, [c[0] * 1.1, c[1] * 1.08, c[2] * 1.05]);
    }
  }

  drawGates(r, cam, state) {
    const active = state?.activeGate ?? 0;
    for (const g of this.gates) {
      const dx = g.pos[0] - cam.pos[0], dz = g.pos[2] - cam.pos[2];
      if (dx * dx + dz * dz > 5200 * 5200) continue;
      const isNext = g.index === active;
      const done = g.index < active;
      const base = done ? [0.28, 0.36, 0.34] : isNext ? [0.24, 1.0, 0.86] : [0.30, 0.62, 0.66];
      const pulse = isNext ? 0.82 + 0.18 * Math.sin((state?.time ?? 0) * 4) : 1;
      this.ring(r, g.pos, g.dir, g.radius, 4.2, [base[0] * pulse, base[1] * pulse, base[2] * pulse], true);
      // Sector struts, so the gate reads as a structure rather than a hoop.
      const upv = g.dir;
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
        const rx = Math.cos(a) * g.radius, ry = Math.sin(a) * g.radius;
        const p = [g.pos[0] + rx * upv[0], g.pos[1] + ry * upv[1], g.pos[2] + rx * upv[2]];
        if (isNext) this.pylon(r, p, base);
      }
    }
  }

  // A ring in the plane spanned by the gate direction's two perpendiculars.
  ring(r, center, dir, radius, thickness, color, emissive) {
    const nrm = dir;
    const up = Math.abs(nrm[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = normalize(cross(up, nrm));
    const v = normalize(cross(nrm, u));
    const seg = 20;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p = (a, rad) => [
        center[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * rad,
        center[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * rad,
        center[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * rad,
      ];
      const A = p(a0, radius + thickness), B = p(a1, radius + thickness);
      const C = p(a1, radius - thickness), D = p(a0, radius - thickness);
      r.addTriangle(A, B, C, color, emissive);
      r.addTriangle(A, C, D, color, emissive);
    }
  }

  pylon(r, p, color) {
    const w = 3;
    const pts = [
      [p[0] - w, p[1], p[2] - w], [p[0] + w, p[1], p[2] - w],
      [p[0] + w, p[1], p[2] + w], [p[0] - w, p[1], p[2] + w],
    ];
    const down = [p[0], p[1] - 14, p[2]];
    for (let i = 0; i < 4; i++) {
      r.addTriangle(pts[i], pts[(i + 1) % 4], down, color, true);
    }
  }

  drawBeacons(r, cam) {
    for (const b of this.beacons) {
      const y = this.terrain.gridAt(b.pos[0], b.pos[2]);
      const h = 26;
      const w = 6;
      // A struck beacon keeps its tower, charred, so the wreck stays part of the scene.
      const shell = b.alive ? [0.36, 0.35, 0.32] : [0.20, 0.19, 0.18];
      const roof = b.alive ? [0.55, 0.56, 0.55] : [0.26, 0.25, 0.24];
      const box = (x0, z0, x1, z1, y0, y1, c) => {
        const A = [x0, y0, z0], B = [x1, y0, z0], C = [x1, y0, z1], D = [x0, y0, z1];
        const E = [x0, y1, z0], F = [x1, y1, z0], G = [x1, y1, z1], H = [x0, y1, z1];
        r.addTriangle(A, B, C, c); r.addTriangle(A, C, D, c);
        r.addTriangle(E, G, F, c); r.addTriangle(E, H, G, c);
        r.addTriangle(A, E, F, c); r.addTriangle(A, F, B, c);
        r.addTriangle(B, F, G, c); r.addTriangle(B, G, C, c);
        r.addTriangle(C, G, H, c); r.addTriangle(C, H, D, c);
        r.addTriangle(D, H, E, c); r.addTriangle(D, E, A, c);
      };
      box(b.pos[0] - w, b.pos[2] - w, b.pos[0] + w, b.pos[2] + w, y, y + h, shell);
      box(b.pos[0] - w * 1.5, b.pos[2] - w * 1.5, b.pos[0] + w * 1.5, b.pos[2] + w * 1.5, y + h, y + h + 3, roof);
      if (b.alive) {
        const flash = 0.6 + 0.4 * Math.sin((cam.time ?? 0) * 6 + b.index * 2);
        box(b.pos[0] - 2, b.pos[2] - 2, b.pos[0] + 2, b.pos[2] + 2, y + h + 3, y + h + 6, [1.0 * flash, 0.25 * flash, 0.2 * flash]);
      }
    }
  }
}

function makeClouds(terrain) {
  const rand = mulberry32(8123);
  const out = [];
  for (let i = 0; i < 46; i++) {
    const x = (rand() - 0.5) * WORLD.size * 1.6;
    const z = (rand() - 0.5) * WORLD.size * 1.6;
    out.push({ pos: [x, 900 + rand() * 700, z], radius: 180 + rand() * 320 });
  }
  return out.sort((a, b) => dist2(b.pos) - dist2(a.pos));
}

function dist2(p) { return p[0] * p[0] + p[2] * p[2]; }

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
