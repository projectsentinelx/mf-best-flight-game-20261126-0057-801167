// The aircraft: a low-poly original airframe, the Kestrel K-7, built from rings and panels in body
// space (x right, y up, z forward) and transformed by the player's attitude each frame. The same
// mesh is drawn for the chase view and hidden in the cockpit view.

const AIRFRAME_LIGHT = [0.82, 0.83, 0.85];
const AIRFRAME_DARK = [0.58, 0.59, 0.61];
const PANEL = [0.42, 0.44, 0.47];
const UNDERSIDE = [0.32, 0.35, 0.40];
const ACCENT = [0.93, 0.42, 0.13];
const DARK = [0.16, 0.17, 0.19];
const GLASS = [0.10, 0.16, 0.24];
const GLOW = [1.0, 0.62, 0.28];
const EXHAUST = [1.0, 0.72, 0.32];

// Fuselage rings: [z, halfWidth, halfHeight, yOffset]
const RINGS = [
  [6.6, 0.07, 0.07, -0.14],
  [5.9, 0.40, 0.36, -0.06],
  [4.8, 0.66, 0.60, 0.0],
  [3.2, 0.84, 0.78, 0.02],
  [1.2, 0.92, 0.86, 0.0],
  [-1.2, 0.88, 0.84, 0.0],
  [-3.6, 0.72, 0.70, 0.0],
  [-5.4, 0.54, 0.54, 0.0],
  [-6.3, 0.46, 0.46, 0.0],
];

export class Aircraft {
  constructor() {
    this.triangles = [];
    this.build();
  }

  push(a, b, c, color) {
    this.triangles.push({ a, b, c, color });
  }

  quad(a, b, c, d, color) {
    this.push(a, b, c, color);
    this.push(a, c, d, color);
  }

  // A lifting surface with real thickness: leading and trailing edges at the root and the tip,
  // skinned top and bottom, with caps on the tip and the trailing edge.
  wing(sign, rootLE, rootTE, tipLE, tipTE, thick, color) {
    const up = (v, t) => [v[0], v[1] + t, v[2]];
    const dn = (v, t) => [v[0], v[1] - t, v[2]];
    const rl = rootLE, rt = rootTE, tl = tipLE, tt = tipTE;
    const Rt = thick, Tt = thick * 0.34;
    const rlU = up(rl, Rt), rlD = dn(rl, Rt);
    const rtU = up(rt, Rt), rtD = dn(rt, Rt);
    const tlU = up(tl, Tt), tlD = dn(tl, Tt);
    const ttU = up(tt, Tt), ttD = dn(tt, Tt);
    // top and bottom skins
    this.quad(rlU, tlU, ttU, rtU, color);
    this.quad(rlD, rtD, ttD, tlD, UNDERSIDE);
    // leading edge, trailing edge, tip cap
    this.quad(rlU, rlD, tlD, tlU, AIRFRAME_DARK);
    this.quad(rtU, ttU, ttD, rtD, PANEL);
    this.quad(tlU, tlD, ttD, ttU, PANEL);
  }

  build() {
    const sides = 8;
    const ring = (r) => {
      const [z, w, h, dy] = r;
      const verts = [];
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2 + Math.PI / sides;
        verts.push([Math.cos(a) * w, Math.sin(a) * h + dy, z]);
      }
      return verts;
    };
    const rings = RINGS.map(ring);

    // Skin the fuselage, alternating panel tones so the barrel reads as built panels.
    for (let r = 0; r < rings.length - 1; r++) {
      for (let i = 0; i < sides; i++) {
        const a0 = rings[r][i], a1 = rings[r][(i + 1) % sides];
        const b0 = rings[r + 1][i], b1 = rings[r + 1][(i + 1) % sides];
        // Alternate light/dark panels for strong visual definition at thumbnail size
        const tone = i % 2 === 0 ? AIRFRAME_LIGHT : AIRFRAME_DARK;
        this.quad(a0, b0, b1, a1, tone);
      }
    }
    // Nose cone and radome.
    const noseTip = [0, -0.16, 6.66];
    for (let i = 0; i < sides; i++) {
      this.push(rings[0][i], noseTip, rings[0][(i + 1) % sides], [0.26, 0.28, 0.31]);
    }
    // Side intakes under the wing roots: dark boxes that break up the barrel.
    for (const s of [1, -1]) {
      this.quad([0.82 * s, 0.18, 3.0], [1.02 * s, 0.12, 2.8], [1.02 * s, -0.42, 1.7], [0.82 * s, -0.46, 1.9], DARK);
      this.quad([0.83 * s, -0.46, 1.9], [1.02 * s, -0.42, 1.7], [1.02 * s, -0.30, -0.4], [0.83 * s, -0.34, -0.5], PANEL);
    }
    // Engine nozzle: a dark ring with an emissive core.
    const noz = ring([-6.35, 0.47, 0.47, 0]);
    const tail = rings[rings.length - 1];
    for (let i = 0; i < sides; i++) {
      this.quad(tail[i], tail[(i + 1) % sides], noz[(i + 1) % sides], noz[i], DARK);
    }
    for (let i = 1; i < sides - 1; i++) {
      this.push(noz[0], noz[i], noz[i + 1], GLOW);
    }

    // Canopy: a faceted bubble from a base ring up to a single ridge line.
    const base = [
      [0.52, 0.44, 4.5], [-0.52, 0.44, 4.5], [-0.58, 0.62, 2.7], [0.58, 0.62, 2.7],
    ];
    const apexF = [0, 0.96, 3.6], apexR = [0, 1.02, 2.9], apexMid = [0, 1.0, 3.3];
    this.quad(base[0], apexF, apexMid, base[1], GLASS);
    this.quad(base[0], base[3], apexMid, apexF, GLASS);
    this.quad(base[1], apexR, apexMid, base[2], GLASS);
    this.quad(base[2], apexMid, apexR, base[2], GLASS);
    this.push(base[0], base[1], base[2], [0.06, 0.10, 0.14]);
    this.push(base[0], base[2], base[3], [0.06, 0.10, 0.14]);
    // Canopy frame rails and the anti-glare panel ahead of the windscreen.
    this.push([0.58, 0.62, 2.7], [0.52, 0.44, 4.5], [0.0, 0.98, 3.2], DARK);
    this.quad([0.34, 0.62, 4.55], [-0.34, 0.62, 4.55], [-0.10, 0.30, 6.35], [0.10, 0.30, 6.35], [0.08, 0.08, 0.09]);

    // Wings: clipped delta, thick at the root, swept and thin at the tip.
    for (const s of [1, -1]) {
      this.wing(s,
        [0.88 * s, 0.02, 2.1], [0.88 * s, -0.04, -2.7],
        [5.05 * s, -0.10, -1.25], [4.62 * s, -0.10, -2.95],
        0.30, AIRFRAME_DARK);
      // Accent stripe outboard.
      this.quad([3.55 * s, 0.31, 0.05], [4.75 * s, 0.21, -1.55], [4.62 * s, 0.21, -2.1], [3.62 * s, 0.31, -0.75], ACCENT);
      // Leading-edge highlight and a wingtip rail, so the planform reads at a glance.
      this.quad([0.9 * s, 0.33, 2.05], [5.02 * s, 0.11, -1.28], [5.02 * s, 0.11, -1.72], [0.9 * s, 0.33, 1.58], [0.88, 0.89, 0.90]);
      this.quad([4.95 * s, 0.02, 0.9], [5.12 * s, 0.02, 0.9], [5.12 * s, 0.02, -1.1], [4.95 * s, 0.02, -1.1], [0.92, 0.92, 0.90]);
      this.quad([4.95 * s, 0.16, 0.9], [5.12 * s, 0.16, 0.9], [5.12 * s, 0.16, -1.1], [4.95 * s, 0.16, -1.1], [0.92, 0.92, 0.90]);
      this.quad([4.95 * s, 0.02, -1.1], [5.12 * s, 0.02, -1.1], [5.12 * s, 0.16, -1.1], [4.95 * s, 0.16, -1.1], [0.72, 0.72, 0.70]);
      // Wing root fairing, so the wing meets the barrel rather than cutting into it.
      this.quad([0.7 * s, 0.24, 2.2], [1.5 * s, 0.16, 1.6], [1.5 * s, 0.16, -2.0], [0.7 * s, 0.26, -2.4], [0.72, 0.74, 0.76]);
      // Under-wing pylon and store.
      const px = 3.3 * s;
      this.quad([px - 0.14, -0.30, 0.35], [px + 0.14, -0.30, 0.35], [px + 0.14, -0.30, -1.45], [px - 0.14, -0.30, -1.45], DARK);
      this.quad([px - 0.11, -0.50, -1.35], [px + 0.11, -0.50, -1.35], [px + 0.11, -0.50, 1.25], [px - 0.11, -0.50, 1.25], [0.55, 0.56, 0.55]);
      this.push([px - 0.11, -0.30, 1.25], [px + 0.11, -0.30, 1.25], [px + 0.11, -0.50, 1.25], [0.82, 0.82, 0.80]);
      this.push([px - 0.11, -0.30, 1.25], [px + 0.11, -0.50, 1.25], [px - 0.11, -0.50, 1.25], [0.82, 0.82, 0.80]);
    }

    // Twin canted fins and the tailplane.
    for (const s of [1, -1]) {
      this.wing(s,
        [0.62 * s, 0.32, -5.05], [0.62 * s, 0.20, -6.25],
        [2.30 * s, 0.30, -5.95], [2.15 * s, 0.24, -6.45],
        0.10, AIRFRAME_DARK);
      const fin = [
        [0.95 * s, 0.42, -3.9], [0.95 * s, 0.42, -6.05],
        [1.58 * s, 1.92, -5.9], [1.34 * s, 1.92, -5.5],
      ];
      const thick = 0.07;
      const off = [Math.sin(s * 0.24) * 0.1, 0, 0];
      const lo = fin.map((p) => [p[0] - thick, p[1], p[2]]);
      const hi = fin.map((p) => [p[0] + thick, p[1], p[2]]);
      this.quad(hi[0], hi[1], hi[2], hi[3], AIRFRAME_DARK);
      this.quad(lo[3], lo[2], lo[1], lo[0], PANEL);
      this.quad(fin[0], fin[1], [fin[1][0], fin[1][1], fin[1][2]], [fin[0][0], fin[0][1], fin[0][2]], PANEL);
      this.quad(fin[3], fin[2], fin[1], fin[0], PANEL);
      this.quad(fin[3], fin[0], hi[0], hi[3], ACCENT);
      this.quad(hi[3], hi[2], fin[2], fin[3], AIRFRAME_DARK);
    }
    // Dorsal spine accent.
    this.quad([0.0, 0.90, 2.6], [0.0, 0.94, -3.2], [0.0, 0.92, -5.2], [0.0, 0.88, 1.0], ACCENT);
  }

  // Attitude matrix from yaw/pitch/roll, body space to world. Roll is positive with the right wing
  // down, which is the way the stick and the bank angle read.
  draw(renderer, plane) {
    const cy = Math.cos(plane.yaw), sy = Math.sin(plane.yaw);
    const cp = Math.cos(plane.pitch), sp = Math.sin(plane.pitch);
    const cr = Math.cos(plane.roll), sr = Math.sin(plane.roll);
    const px = plane.pos[0], py = plane.pos[1], pz = plane.pos[2];
    const xf = (v) => {
      // roll about z
      const x1 = v[0] * cr + v[1] * sr;
      const y1 = -v[0] * sr + v[1] * cr;
      // pitch about x (nose up = positive)
      const y2 = y1 * cp + v[2] * sp;
      const z2 = -y1 * sp + v[2] * cp;
      // yaw about y
      const x3 = x1 * cy + z2 * sy;
      const z3 = -x1 * sy + z2 * cy;
      return [px + x3, py + y2, pz + z3];
    };
    for (const t of this.triangles) {
      renderer.addTriangle(xf(t.a), xf(t.b), xf(t.c), t.color);
    }
    // Exhaust flame, brighter with throttle.
    const hot = Math.min(1.2, 0.25 + plane.throttle * 1.0);
    const tip = [0, 0, -6.45 - 2.8 * hot];
    const c = [1.0 * hot, 0.6 * hot, 0.25 * hot];
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * Math.PI * 2, a1 = ((i + 1) / 8) * Math.PI * 2;
      const r = 0.34;
      const A = [Math.cos(a0) * r, Math.sin(a0) * r, -6.45];
      const B = [Math.cos(a1) * r, Math.sin(a1) * r, -6.45];
      renderer.addTriangle(xf(A), xf(B), xf(tip), c, true);
    }
    // Afterburner diamond shock when at military power
    if (plane.throttle > 0.9) {
      const ab = [0, 0, -6.45 - 3.2 - hot * 2];
      const ac = [1.0, 0.75, 0.35];
      for (let i = 0; i < 8; i++) {
        const a0 = (i / 8) * Math.PI * 2, a1 = ((i + 1) / 8) * Math.PI * 2;
        const r0 = 0.28;
        const r1 = 0.45;
        const A = [Math.cos(a0) * r0, Math.sin(a0) * r0, -6.45 - 3.2];
        const B = [Math.cos(a1) * r0, Math.sin(a1) * r0, -6.45 - 3.2];
        const C = [Math.cos(a1) * r1, Math.sin(a1) * r1, -6.45 - 3.2 - hot * 1.5];
        const D = [Math.cos(a0) * r1, Math.sin(a0) * r1, -6.45 - 3.2 - hot * 1.5];
        renderer.addTriangle(xf(A), xf(B), xf(C), ac, true);
        renderer.addTriangle(xf(A), xf(C), xf(D), ac, true);
      }
    }
  }

  // Wingtip positions in world space, for vapour and effects.
  wingtips(plane) {
    const cy = Math.cos(plane.yaw), sy = Math.sin(plane.yaw);
    const cp = Math.cos(plane.pitch), sp = Math.sin(plane.pitch);
    const cr = Math.cos(plane.roll), sr = Math.sin(plane.roll);
    const at = (v) => {
      const x1 = v[0] * cr + v[1] * sr;
      const y1 = -v[0] * sr + v[1] * cr;
      const y2 = y1 * cp + v[2] * sp;
      const z2 = -y1 * sp + v[2] * cp;
      return [plane.pos[0] + x1 * cy + z2 * sy, plane.pos[1] + y2, plane.pos[2] - x1 * sy + z2 * cy];
    };
    return [at([5.05, -0.1, -2.4]), at([-5.05, -0.1, -2.4])];
  }
}
