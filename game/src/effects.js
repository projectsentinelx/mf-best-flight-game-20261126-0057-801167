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
      x: pos[0], y: pos[1], z: pos[2], vx: 0, vy: 6, vz: 0,
      life: 0.55, max: 0.55, size: 7 * scale,
      color: [1.0, 0.85, 0.55], smoke: false, light: true, grow: 16 * scale,
    });
    this.burst(pos, [1.0, 0.62, 0.22], Math.round(70 * scale), { speed: 34, life: 1.5, size: 3.2, light: true });
    this.burst(pos, [0.24, 0.22, 0.20], Math.round(52 * scale), { speed: 13, life: 3.4, size: 5, smoke: true });
  }

  muzzle(plane) {
    const f = plane.forward();
    const p = [plane.pos[0] + f[0] * 7, plane.pos[1] + f[1] * 7 - 0.6, plane.pos[2] + f[2] * 7];
    for (let i = 0; i < 3; i++) {
      this.parts.push({
        x: p[0], y: p[1], z: p[2],
        vx: f[0] * 60 + (this.rand() - 0.5) * 8,
        vy: f[1] * 60 + (this.rand() - 0.5) * 8,
        vz: f[2] * 60 + (this.rand() - 0.5) * 8,
        life: 0.10, max: 0.1, size: 1.1,
        color: [1.0, 0.82, 0.42], smoke: false, light: true,
      });
    }
  }

  // Wingtip vapour when the wing is loaded, and a thin trail at altitude.
  vapour(tips, plane, dt) {
    this.vapourAcc = (this.vapourAcc ?? 0) + dt;
    const g = Math.abs(plane.roll);
    const highAlt = plane.radarAlt > 60;
    if (g < 0.75 && highAlt && plane.speed < 120) return;
    if (this.vapourAcc < (highAlt ? 0.06 : 0.03)) return;
    this.vapourAcc = 0;
    for (const t of tips) {
      // Wingtip vortices: tighter, longer-lived at high alt
      const vortexLife = highAlt ? 1.8 : 0.55;
      const vortexSize = highAlt ? 0.7 : 0.9;
      this.parts.push({
        x: t[0], y: t[1], z: t[2], vx: 0, vy: 0, vz: 0,
        life: vortexLife, max: vortexLife, size: vortexSize,
        color: highAlt ? [0.85, 0.9, 1.0] : [0.95, 0.97, 1.0],
        smoke: true, light: false, vortex: highAlt,
      });
      // Contrails at high altitude: faint white streaks
      if (highAlt && plane.speed > 140) {
        this.parts.push({
          x: t[0], y: t[1], z: t[2], vx: 0, vy: -0.5, vz: 0,
          life: 3.0, max: 3.0, size: 0.5,
          color: [0.9, 0.93, 1.0], smoke: true, light: false, contrail: true,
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
        p.size += dt * (p.contrail ? 0.8 : 3.4);
        p.vy += dt * 1.6;
        // Vortices drift down and spread
        if (p.vortex) {
          p.vy -= dt * 2.0;
          p.size += dt * 1.2;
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
        const alpha = p.smoke ? a * 0.20 : a * 0.9;
        // Contrails: thinner, more transparent
        const finalAlpha = p.contrail ? alpha * 0.3 : alpha;
        ctx.fillStyle = `rgba(${(c[0] * 255) | 0},${(c[1] * 255) | 0},${(c[2] * 255) | 0},${finalAlpha})`;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}
