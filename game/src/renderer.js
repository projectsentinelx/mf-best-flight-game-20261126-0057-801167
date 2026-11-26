// A small software 3D renderer: one camera, flat-shaded triangles into a typed-array framebuffer
// with a depth buffer, then a native-canvas sky drawn beneath it. Flat shading is the point — the
// faceted land reads as built terrain rather than a photo.
//
// Triangle input is world space; the camera turns it into view space, clips at the near plane,
// projects it, and scan-converts with an edge function walk. The 3D buffer renders a little under
// the display size and is upscaled, which keeps the fill cost down without softening the HUD.

import { RENDER, PALETTE, WORLD } from './config.js';

export class Renderer {
  constructor(width, height) {
    this.w = width;
    this.h = height;
    this.image = new ImageData(width, height);
    this.pixels = new Uint32Array(this.image.data.buffer);
    this.depth = new Float32Array(width * height);
    this.focal = (height * 0.5) / Math.tan((RENDER.fov * Math.PI) / 360);
    this.fogStart = WORLD.fogStart;
    this.fogEnd = WORLD.fogEnd;
    this.fog = PALETTE.haze;
    this.tris = 0;
    this.light = normalize([...PALETTE.sunDir]);
    this.view = { right: [1, 0, 0], up: [0, 1, 0], fwd: [0, 0, 1], pos: [0, 0, 0] };
    this.scratch = [0, 0, 0, 0, 0, 0];
    this.timeOfDay = 'dawn';
    // Precompute sun horizontal projection for cast shadows
    const sh = Math.hypot(this.light[0], this.light[2]) || 1;
    this.sunH = [this.light[0] / sh, this.light[2] / sh];
  }

  setCamera(cam) {
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const fwd = [sy * cp, sp, cy * cp];
    const right = [cy, 0, -sy];
    const up = cross(fwd, right);
    const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
    this.view.right = [right[0] * cr + up[0] * sr, right[1] * cr + up[1] * sr, right[2] * cr + up[2] * sr];
    this.view.up = [up[0] * cr - right[0] * sr, up[1] * cr - right[1] * sr, up[2] * cr - right[2] * sr];
    this.view.fwd = fwd;
    this.view.pos = cam.pos;
    this.focal = (this.h * 0.5) / Math.tan((cam.fov ?? RENDER.fov) * Math.PI / 360);
    this.roll = cam.roll;
    this.timeOfDay = cam.timeOfDay ?? 'dawn';
  }

  begin() {
    this.depth.fill(0);
    this.pixels.fill(0);
    this.tris = 0;
  }

  // Project a world point to screen space; returns null when it is behind the camera.
  project(p, out) {
    const v = this.view;
    const dx = p[0] - v.pos[0], dy = p[1] - v.pos[1], dz = p[2] - v.pos[2];
    const cz = dx * v.fwd[0] + dy * v.fwd[1] + dz * v.fwd[2];
    if (cz < 0.2) return null;
    const cx = dx * v.right[0] + dy * v.right[1] + dz * v.right[2];
    const cyv = dx * v.up[0] + dy * v.up[1] + dz * v.up[2];
    const s = this.focal / cz;
    out[0] = this.w * 0.5 + cx * s;
    out[1] = this.h * 0.5 - cyv * s;
    out[2] = cz;
    return out;
  }

  // Add one flat-shaded triangle. `color` is [r,g,b] 0..1, `emissive` skips the sun term.
  addTriangle(a, b, c, color, emissive = false, alpha = 1) {
    if (alpha < 0.98) return; // the game has no translucent 3D surfaces; effects are 2D
    const v = this.view;
    const va = toView(v, a), vb = toView(v, b), vc = toView(v, c);
    const near = RENDER.near;
    if (va[2] < near && vb[2] < near && vc[2] < near) return;
    let pts;
    if (va[2] >= near && vb[2] >= near && vc[2] >= near) {
      pts = [va, vb, vc];
    } else {
      pts = clipNear([va, vb, vc], near);
      if (pts.length < 3) return;
    }
    let shade = 1;
    if (!emissive) {
      const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
      const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
      let nx = aby * acz - abz * acy;
      let ny = abz * acx - abx * acz;
      let nz = abx * acy - aby * acx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      const dot = nx * this.light[0] + ny * this.light[1] + nz * this.light[2];
      const sun = Math.max(0, Math.abs(dot) * 0.85 + dot * 0.15);   // two-sided, with a lit and a shade side
      // Cast shadow: face normal horizontal component opposing sun horizontal projection
      const nh = Math.hypot(nx, nz) || 1;
      const shadowDot = (nx / nh) * this.sunH[0] + (nz / nh) * this.sunH[1];
      const inShadow = shadowDot > 0.18 && ny > 0.25; // slope facing away from low sun
      const ambient = 0.28 + 0.18 * Math.max(0, ny);
      const direct = inShadow ? 0 : 0.85 * sun;
      shade = ambient + direct;
      // Rim highlight on edges catching low sun
      if (dot > 0.6 && ny > 0.5) shade = Math.min(1.3, shade + 0.15);
    }
    const cr = Math.min(255, color[0] * shade * 255) | 0;
    const cg = Math.min(255, color[1] * shade * 255) | 0;
    const cb = Math.min(255, color[2] * shade * 255) | 0;
    for (let i = 1; i < pts.length - 1; i++) {
      this.raster(pts[0], pts[i], pts[i + 1], cr, cg, cb);
    }
  }

  raster(p0, p1, p2, cr, cg, cb) {
    const f = this.focal, cxp = this.w * 0.5, cyp = this.h * 0.5;
    let x0 = cxp + (p0[0] / p0[2]) * f, y0 = cyp - (p0[1] / p0[2]) * f;
    let x1 = cxp + (p1[0] / p1[2]) * f, y1 = cyp - (p1[1] / p1[2]) * f;
    let x2 = cxp + (p2[0] / p2[2]) * f, y2 = cyp - (p2[1] / p2[2]) * f;
    let w0 = 1 / p0[2], w1 = 1 / p1[2], w2 = 1 / p2[2];

    let area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (area === 0) return;
    if (area < 0) {
      let t = x1; x1 = x2; x2 = t;
      t = y1; y1 = y2; y2 = t;
      t = w1; w1 = w2; w2 = t;
      area = -area;
    }

    let minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
    let maxX = Math.min(this.w - 1, Math.ceil(Math.max(x0, x1, x2)));
    let minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
    let maxY = Math.min(this.h - 1, Math.ceil(Math.max(y0, y1, y2)));
    if (minX > maxX || minY > maxY) return;
    this.tris++;

    const dx0 = -(y2 - y1), dy0 = (x2 - x1);
    const dx1 = -(y0 - y2), dy1 = (x0 - x2);
    const dx2 = -(y1 - y0), dy2 = (x1 - x0);
    const inv = 1 / area;

    let e0 = (x2 - x1) * (minY + 0.5 - y1) - (y2 - y1) * (minX + 0.5 - x1);
    let e1 = (x0 - x2) * (minY + 0.5 - y2) - (y0 - y2) * (minX + 0.5 - x2);
    let e2 = (x1 - x0) * (minY + 0.5 - y0) - (y1 - y0) * (minX + 0.5 - x0);

    const w = this.w, buf = this.pixels, zb = this.depth;
    const fr = this.fog[0] * 255, fg = this.fog[1] * 255, fb = this.fog[2] * 255;
    const fs = this.fogStart, span = 1 / (this.fogEnd - this.fogStart);

    for (let y = minY; y <= maxY; y++) {
      let a0 = e0, a1 = e1, a2 = e2;
      let idx = y * w + minX;
      for (let x = minX; x <= maxX; x++, idx++) {
        if (a0 >= 0 && a1 >= 0 && a2 >= 0) {
          const iz = (a0 * w0 + a1 * w1 + a2 * w2) * inv;
          if (iz > zb[idx]) {
            zb[idx] = iz;
            const z = 1 / iz;
            let fog = (z - fs) * span;
            if (fog <= 0) {
              buf[idx] = 0xff000000 | (cb << 16) | (cg << 8) | cr;
            } else {
              if (fog > 1) fog = 1;
              const r = cr + (fr - cr) * fog;
              const g = cg + (fg - cg) * fog;
              const b = cb + (fb - cb) * fog;
              buf[idx] = 0xff000000 | ((b | 0) << 16) | ((g | 0) << 8) | (r | 0);
            }
          }
        }
        a0 += dx0; a1 += dx1; a2 += dx2;
      }
      e0 += dy0; e1 += dy1; e2 += dy2;
    }
  }

  // Native-canvas sky: one vertical gradient aligned to the horizon, a low sun with bloom, and
  // a few cloud banks projected from world space. Drawn beneath the terrain framebuffer.
  drawSky(ctx, cam) {
    const ow = ctx.canvas.width, oh = ctx.canvas.height;
    const s = oh / this.h;
    const horizon = oh * 0.5 + Math.tan(cam.pitch) * this.focal * s;
    ctx.save();
    ctx.translate(ow * 0.5, oh * 0.5);
    ctx.rotate(-cam.roll);
    ctx.translate(-ow * 0.5, -oh * 0.5);

    // Dawn sky gradient - more dramatic, deeper zenith, warmer horizon
    const isDawn = this.timeOfDay === 'dawn';
    const zenith = isDawn ? PALETTE.zenith : PALETTE.zenith;
    const skyMid = isDawn ? [0.28, 0.34, 0.58] : PALETTE.skyMid;
    const horizonCol = isDawn ? [1.0, 0.82, 0.52] : PALETTE.horizon;
    const hazeCol = isDawn ? [0.92, 0.82, 0.72] : PALETTE.haze;

    const g = ctx.createLinearGradient(0, horizon - oh * 1.3, 0, horizon + 60);
    g.addColorStop(0, rgb(zenith));
    g.addColorStop(0.35, rgb(skyMid));
    g.addColorStop(0.7, rgb(horizonCol));
    g.addColorStop(0.9, rgb(hazeCol));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-ow, -oh, ow * 3, oh * 3);

    // The sun: a low disc near the coast, plus the warm band it throws along the horizon.
    const sunWorld = [cam.pos[0] + this.light[0] * 6000, cam.pos[1] + this.light[1] * 6000, cam.pos[2] + this.light[2] * 6000];
    const sp = this.project(sunWorld, this.scratch);
    if (sp && sp[0] * s > -400 && sp[0] * s < ow + 400) {
      const sx = sp[0] * s, sy = sp[1] * s;
      const glow = ctx.createRadialGradient(sx, sy, 2, sx, sy, 420);
      glow.addColorStop(0, 'rgba(255,250,220,1)');
      glow.addColorStop(0.04, 'rgba(255,240,190,0.75)');
      glow.addColorStop(0.15, 'rgba(255,210,150,0.35)');
      glow.addColorStop(0.35, 'rgba(255,180,120,0.12)');
      glow.addColorStop(1, 'rgba(255,150,90,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sx - 420, sy - 420, 840, 840);
      ctx.fillStyle = 'rgba(255,255,240,0.98)';
      ctx.beginPath();
      ctx.arc(sx, sy, 20, 0, Math.PI * 2);
      ctx.fill();
      // Sun reflection streak on water
      if (sy < horizon + 30) {
        const streak = ctx.createLinearGradient(0, sy, 0, oh);
        streak.addColorStop(0, 'rgba(255,240,200,0.18)');
        streak.addColorStop(0.5, 'rgba(255,220,170,0.06)');
        streak.addColorStop(1, 'rgba(255,200,140,0)');
        ctx.fillStyle = streak;
        ctx.fillRect(0, sy, ow, oh - sy);
      }
    }
    ctx.restore();

    // Cloud banks: flattened puffs at 1,300 m, drawn in world order so the far ones fade first.
    ctx.save();
    ctx.translate(ow * 0.5, oh * 0.5);
    ctx.rotate(-cam.roll);
    ctx.translate(-ow * 0.5, -oh * 0.5);
    for (const c of this.clouds ?? []) {
      const p = this.project(c.pos, this.scratch);
      if (!p) continue;
      const px = p[0] * s, py = p[1] * s;
      if (px < -350 || px > ow + 350 || py < -280 || py > horizon + 120) continue;
      const r = clampNum(c.radius * this.focal * s / p[2], 10, 420);
      const fade = clampNum(1 - (p[2] / 8200), 0.08, 0.9);
      const cg = ctx.createRadialGradient(px, py - r * 0.18, r * 0.04, px, py, r);
      const cloudAlpha = isDawn ? 0.78 : 0.68;
      cg.addColorStop(0, `rgba(255,250,240,${cloudAlpha * fade})`);
      cg.addColorStop(0.3, `rgba(255,240,220,${0.48 * fade})`);
      cg.addColorStop(0.65, `rgba(250,225,205,${0.18 * fade})`);
      cg.addColorStop(1, 'rgba(235,215,205,0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(px, py, r, r * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      // Second lobe for more volume
      ctx.beginPath();
      ctx.ellipse(px + r * 0.4, py + r * 0.1, r * 0.7, r * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Composite the terrain buffer over the sky.
    const off = this.offscreen ?? (this.offscreen = document.createElement('canvas'));
    if (off.width !== this.w || off.height !== this.h) { off.width = this.w; off.height = this.h; }
    const offctx = this.offscreenCtx ?? (this.offscreenCtx = off.getContext('2d'));
    offctx.putImageData(this.image, 0, 0);
    ctx.drawImage(off, 0, 0, ow, oh);
  }
}

function toView(v, p) {
  const dx = p[0] - v.pos[0], dy = p[1] - v.pos[1], dz = p[2] - v.pos[2];
  return [
    dx * v.right[0] + dy * v.right[1] + dz * v.right[2],
    dx * v.up[0] + dy * v.up[1] + dz * v.up[2],
    dx * v.fwd[0] + dy * v.fwd[1] + dz * v.fwd[2],
  ];
}

// Sutherland–Hodgman against z = near, in view space.
function clipNear(poly, near) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ain = a[2] >= near, bin = b[2] >= near;
    if (ain) out.push(a);
    if (ain !== bin) {
      const t = (near - a[2]) / (b[2] - a[2]);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]);
    }
  }
  return out;
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function clampNum(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

function rgb(c) {
  return `rgb(${(c[0] * 255) | 0},${(c[1] * 255) | 0},${(c[2] * 255) | 0})`;
}
