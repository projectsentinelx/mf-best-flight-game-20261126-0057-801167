// Effects: gate flashes, cannon muzzle, beacon and crash fireballs, smoke and the faint wingtip
// vapour. Particles live in world space and are projected each frame so they sit in the scene.

import { clamp } from './util.js';

export class Effects {
  constructor(terrain) {
    this.terrain = terrain;
    this.parts = [];
    this.seed = 12345;
  }

  rand() {
    this.seed = (this.seed * 1664525 + 1013904223) & 0x7fffffff;
    return this.seed / 0x7fffffff;
  }

  burst(pos, color, count, opts = {}) {
    const speed = opts.speed ?? 34;
    const life = opts.life ?? 1.2;
    const size = opts.size ?? 2.4;
    for (let i = 0; i < count; i++) {
      const a = this.rand() * Math.PI * 2;
      const b = Math.acos(1 - this.rand() * 1.6);
      const sp = speed * (0.25 + this.rand());
      this.parts.push({
        x: pos[0], y: pos[1], z: pos[2],
        vx: Math.sin(b) * Math.cos(a) * sp,
        vy: Math.cos(b) * sp * 0.9 + (opts.lift ?? 6),
        vz: Math.sin(b) * Math.sin(a) * sp,
        life: life * (0.6 + this.rand() * 0.7),
        max: life * 1.3,
        size: size * (0.6 + this.rand() * 0.9),
        color: color.map((c) => clamp(c * (0.8 + this.rand() * 0.5), 0, 1.4)),
        smoke: opts.smoke ?? false,
        light: opts.light ?? false,
      });
    }
    if (this.parts.length > 900) this.parts.splice(0, this.parts.length - 900);
  }

  // A fireball: one bright core that grows fast and dies, with smoke left behind.
  fireball(pos, scale = 1) {
    this.parts.push({
      x: pos[0], y: pos[1], z: pos[2], vx: 0, vy: 8, vz: 0,
      life: 0.6, max: 0.6, size: 8 * scale,
      color: [1.0, 0.92, 0.6], smoke: false, light: true, grow: 20 * scale,
    });
    this.burst(pos, [1.0, 0.75, 0.28], Math.round(90 * scale), { speed: 42, life: 1.8, size: 3.8, light: true });
    this.burst(pos, [0.95, 0.65, 0.3], Math.round(60 * scale), { speed: 22, life: 2.2, size: 3.0, light: true });
    this.burst(pos, [0.28, 0.26, 0.24], Math.round(70 * scale), { speed: 16, life: 4.0, size: 5.5, smoke: true });
  }

  muzzle(plane) {
    const f = plane.forward();
    const p = [plane.pos[0] + f[0] * 7, plane.pos[1] + f[1] * 7 - 0.6, plane.pos[2] + f[2] * 7];
    for (let i = 0; i < 4; i++) {
      this.parts.push({
        x: p[0], y: p[1], z: p[2],
        vx: f[0] * 70 + (this.rand() - 0.5) * 10,
        vy: f[1] * 70 + (this.rand() - 0.5) * 10,
        vz: f[2] * 70 + (this.rand() - 0.5) * 10,
        life: 0.12, max: 0.12, size: 1.3,
        color: [1.0, 0.88, 0.45], smoke: false, light: true,
      });
    }
  }

  // Wingtip vapour when the wing is loaded, and a thin trail at altitude.
  vapour(tips, plane, dt) {
    this.vapourAcc = (this.vapourAcc ?? 0) + dt;
    const g = Math.abs(plane.roll);
    const highAlt = plane.radarAlt > 60;
    if (g < 0.75 && highAlt && plane.speed < 120) return;
    if (this.vapourAcc < (highAlt ? 0.05 : 0.025)) return;
    this.vapourAcc = 0;
    for (const t of tips) {
      // Wingtip vortices: tighter, longer-lived at high alt
      const vortexLife = highAlt ? 2.2 : 0.65;
      const vortexSize = highAlt ? 0.85 : 1.0;
      this.parts.push({
        x: t[0], y: t[1], z: t[2], vx: 0, vy: 0, vz: 0,
        life: vortexLife, max: vortexLife, size: vortexSize,
        color: highAlt ? [0.88, 0.92, 1.0] : [0.96, 0.98, 1.0],
        smoke: true, light: false, vortex: highAlt,
      });
      // Contrails at high altitude: faint white streaks
      if (highAlt && plane.speed > 140) {
        this.parts.push({
          x: t[0], y: t[1], z: t[2], vx: 0, vy: -0.4, vz: 0,
          life: 3.5, max: 3.5, size: 0.6,
          color: [0.92, 0.95, 1.0], smoke: true, light: false, contrail: true,
        });
      }
      // Low-alt vapour sheets in hard turns
      if (!highAlt && g > 1.0 && plane.speed > 160) {
        this.parts.push({
          x: t[0], y: t[1] - 0.5, z: t[2], vx: 0, vy: -0.8, vz: 0,
          life: 0.9, max: 0.9, size: 1.2,
          color: [0.9, 0.93, 1.0], smoke: true, light: false, sheet: true,
        });
      }
    }
  }

  update(dt) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vy -= (p.smoke ? 1.2 : 9.8) * dt;
      p.vx *= 1 - dt * 0.9; p.vz *= 1 - dt * 0.9;
      if (p.smoke) {
        p.size += dt * (p.contrail ? 0.9 : p.sheet ? 5.0 : 4.0);
        p.vy += dt * 1.8;
        // Vortices drift down and spread
        if (p.vortex) {
          p.vy -= dt * 2.5;
          p.size += dt * 1.5;
        }
      }
      if (p.grow) p.size += dt * p.grow;
      if (!p.smoke && p.y < this.terrain.heightAt(p.x, p.z) + 1) {
        p.y = this.terrain.heightAt(p.x, p.z) + 1;
        p.life = Math.min(p.life, 0.15);
      }
    }
  }

  draw(ctx, renderer) {
    const scratch = [0, 0, 0];
    const focal = renderer.focal;
    const scale = ctx.canvas.width / renderer.w;
    // Smoke first, then the fire that it must not swallow.
    for (const pass of [0, 1]) {
      for (const p of this.parts) {
        if ((p.light ? 1 : 0) !== pass) continue;
        const s = renderer.project([p.x, p.y, p.z], scratch);
        if (!s) continue;
        const sx = s[0] * scale, sy = s[1] * scale;
        const r = Math.max(0.7, (p.size * focal * scale) / s[2]);
        if (r > 320) continue;
        const a = clamp(p.life / p.max, 0, 1);
        const c = p.color;
        ctx.globalCompositeOperation = p.light ? 'lighter' : 'source-over';
        const alpha = p.smoke ? a * 0.22 : a * 0.95;
        // Contrails: thinner, more transparent
        const finalAlpha = p.contrail ? alpha * 0.25 : p.sheet ? alpha * 0.6 : alpha;
        ctx.fillStyle = `rgba(${(c[0] * 255) | 0},${(c[1] * 255) | 0},${(c[2] * 255) | 0},${finalAlpha})`;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}
