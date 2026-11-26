// Two cameras, one rule: never fight the pilot. The chase camera lags the aircraft on a spring and
// banks a fraction of the roll; the cockpit camera sits in the seat and inherits everything.

import { clamp, lerp, wrapAngle } from './util.js';

export class Camera {
  constructor(terrain) {
    this.terrain = terrain;
    this.pos = [0, 0, 0];
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.fov = 64;
    this.mode = 'chase';
    this.shake = 0;
    this.primed = false;
    this.timeOfDay = 'dawn';
    // Slight lateral offset: dead astern hides the wing form, three-quarter shows it.
    this.offset = { back: 24, up: 6.6, side: 3.0 };
  }

  update(dt, plane, time) {
    if (this.mode === 'cockpit') {
      const f = plane.forward();
      this.pos = [plane.pos[0] + f[0] * 4.2, plane.pos[1] + 1.05, plane.pos[2] + f[2] * 4.2];
      this.yaw = plane.yaw;
      this.pitch = plane.pitch;
      this.roll = plane.roll;
      this.fov = 72;
      return;
    }
    const f = plane.forward();
    const off = this.offset;
    const rx = Math.cos(plane.yaw), rz = -Math.sin(plane.yaw);
    const desired = [
      plane.pos[0] - f[0] * off.back + rx * off.side,
      plane.pos[1] - f[1] * off.back + off.up,
      plane.pos[2] - f[2] * off.back + rz * off.side,
    ];
    if (!this.primed) {
      this.pos = desired;
      this.yaw = plane.yaw;
      this.pitch = plane.pitch * 0.55;
      this.primed = true;
    } else {
      // A spring with a little more give in pitch than in yaw: heavy on the stick, steady on the eye.
      const k = clamp(dt * 6.2, 0, 1);
      const ky = clamp(dt * 4.0, 0, 1);
      this.pos[0] = lerp(this.pos[0], desired[0], k);
      this.pos[1] = lerp(this.pos[1], desired[1], ky);
      this.pos[2] = lerp(this.pos[2], desired[2], k);
    }
    // Look slightly ahead of the aircraft so the nose sits low in frame and the horizon reads.
    const aim = [
      plane.pos[0] + f[0] * 34 + rx * off.side * 0.82,
      plane.pos[1] + f[1] * 34 + 1.6,
      plane.pos[2] + f[2] * 34 + rz * off.side * 0.82,
    ];
    const dx = aim[0] - this.pos[0], dy = aim[1] - this.pos[1], dz = aim[2] - this.pos[2];
    const flat = Math.hypot(dx, dz) || 1;
    const ty = Math.atan2(dx, dz);
    const tp = Math.atan2(dy, flat);
    if (!Number.isFinite(ty)) return;
    this.yaw = this.yaw + wrapAngle(ty - this.yaw) * clamp(dt * 7, 0, 1);
    this.pitch = lerp(this.pitch, tp, clamp(dt * 6, 0, 1));
    this.roll = lerp(this.roll, plane.roll * 0.5, clamp(dt * 3.2, 0, 1));
    this.fov = 64;

    // Buffet and weapon shake, small enough to read as vibration rather than chaos.
    const buffet = plane.stall * 0.012 + Math.max(0, plane.speed - 220) * 0.00004 + this.shake;
    if (buffet > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.8);
      this.pitch += Math.sin(time * 41) * buffet * 0.5;
      this.roll += Math.sin(time * 33.7) * buffet * 0.7;
      this.pos[1] += Math.sin(time * 57) * buffet * 6;
    }

    // Never let the camera sink into a hillside behind the aircraft.
    const ground = this.terrain.heightAt(this.pos[0], this.pos[2]) + 4;
    if (this.pos[1] < ground) this.pos[1] = ground;
  }
}
