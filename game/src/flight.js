// The flight model. Arcade on the surface, energy under it: thrust trades against drag and gravity,
// bank angle turns the aircraft, and below the stall speed the wing stops holding the nose up.
// The same model drives the HUD's instruments, so what the gauges say is what the aeroplane is doing.

import { FLIGHT, FIELD } from './config.js';
import { clamp, lerp, smoothstep, wrapAngle } from './util.js';

export class Flight {
  constructor(terrain) {
    this.terrain = terrain;
    this.pos = [FIELD.x, FIELD.y + 400, FIELD.z];
    this.yaw = FIELD.heading;
    this.pitch = 0;
    this.roll = 0;
    this.speed = 0;
    this.throttle = 0;
    this.thrust = 0;
    this.fuel = 1;
    this.damage = 0;
    this.gLoad = 1;
    this.stall = 0;
    this.onGround = true;
    this.airborne = false;   // has it flown since it last touched down?
    this.crashed = false;
    this.landed = false;
    this.verticalSpeed = 0;
    this.groundHeight = terrain.heightAt(this.pos[0], this.pos[2]);
    this.time = 0;
  }

  get knots() { return this.speed * 1.94384; }
  get altitudeFt() { return (this.pos[1] - this.groundHeight) * 3.28084; }
  get radarAlt() { return Math.max(0, this.pos[1] - this.groundHeight); }

  forward() {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    return [Math.sin(this.yaw) * cp, sp, Math.cos(this.yaw) * cp];
  }

  update(dt, input) {
    this.time += dt;
    const events = [];
    if (this.crashed) return events;

    // Throttle spools rather than snapping, so the engine note and the thrust bar agree.
    this.throttle = clamp(this.throttle + input.throttle * dt * 0.55, 0, 1);
    this.thrust = lerp(this.thrust, this.throttle, clamp(dt * 1.8, 0, 1));
    this.fuel = clamp(this.fuel - dt * FLIGHT.fuelBurn * (0.25 + this.throttle * 1.2) * (this.fuel > 0 ? 1 : 0), 0, 1);
    const dry = this.fuel <= 0;
    const power = dry ? 0.02 : 1;

    // Energy: thrust in, drag and gravity out.
    const rigid = 1 + Math.abs(this.roll) * 0.10;
    const drag = FLIGHT.dragBase * this.speed * this.speed * rigid;
    let accel = (FLIGHT.thrustIdle + FLIGHT.thrustMax * this.thrust * power) - drag;

    if (this.onGround) {
      accel -= 3.0 + (input.brake ? 6.5 : 0);
      this.speed = clamp(this.speed + accel * dt, 0, 130);
      const align = this.runwayAlignment();
      const dirX = Math.sin(FIELD.heading), dirZ = Math.cos(FIELD.heading);
      const steer = input.yaw * 0.9 + (Math.abs(this.speed) > 3 ? this.roll * 1.6 : 0);
      const sp = this.speed * dt;
      this.pos[0] += (dirX - dirZ * steer) * sp;
      this.pos[2] += (dirZ + dirX * steer) * sp;
      this.pos[1] = this.terrain.heightAt(this.pos[0], this.pos[2]) + 1.7;
      this.groundHeight = this.pos[1] - 1.7;
      this.pitch = lerp(this.pitch, 0.02, clamp(dt * 3, 0, 1));
      this.roll = lerp(this.roll, input.roll * 0.05, clamp(dt * 3, 0, 1));
      this.verticalSpeed = 0;
      this.gLoad = 1;
      this.stall = 0;
      if (this.speed > 68 && input.pitch > 0.35) {
        this.onGround = false;
        this.airborne = true;
        this.pitch = 0.16;
        events.push({ type: 'liftoff' });
      }
      if (!this.onGround && !align.on) {
        // Ran off the paved surface: the grass is slower and rougher.
        this.speed *= 1 - dt * 0.5;
      }
      if (this.airborne && this.speed < 1.0 && !this.landed) {
        this.landed = true;
        events.push({ type: 'landed', runway: align.on });
      }
      return events;
    }

    const authority = clamp(this.speed / 95, 0.28, 1.15);

    // Attitude: the stick commands rates, the rates are limited by how much air is over the wing.
    // With the stick released the aircraft trims itself level, which is what makes a keyboard flyable.
    const pitchRate = FLIGHT.pitchRate * authority * (1 - this.stall * 0.55);
    this.pitch += (input.pitch || -this.pitch * 0.55) * pitchRate * dt;
    this.roll += (input.roll || -this.roll * 0.75) * FLIGHT.rollRate * authority * dt;
    this.yaw += input.yaw * FLIGHT.yawRate * authority * dt;
    // A banked wing turns the aircraft; the slower it flies, the tighter the circle.
    const bank = clamp(this.roll, -1.25, 1.25);
    const turn = 9.81 * Math.tan(bank) / Math.max(this.speed, 48);
    this.yaw += turn * dt * 1.15;
    this.roll = clamp(this.roll, -Math.PI * 0.92, Math.PI * 0.92);
    this.pitch = clamp(this.pitch, -1.35, 1.35);

    // Stall: below flying speed the nose falls and the airframe buffets.
    this.stall = smoothstep(FLIGHT.stallSpeed * 1.18, FLIGHT.stallSpeed * 0.92, this.knots);
    if (this.stall > 0) {
      this.pitch -= this.stall * dt * 0.85;
      this.yaw += Math.sin(this.time * 21) * this.stall * dt * 0.25;
      this.roll += Math.sin(this.time * 17.3) * this.stall * dt * 0.2;
    }

    accel -= 9.81 * Math.sin(this.pitch) * 0.92;
    this.speed = clamp(this.speed + accel * dt, 0.5, 300);
    if (this.knots > FLIGHT.Vne) this.damage = clamp(this.damage + dt * 0.05, 0, 1);
    this.gLoad = Math.sqrt(1 + Math.pow((turn * this.speed) / 9.81, 2));

    const fwd = this.forward();
    // Below about 85 m/s the wing stops carrying the aircraft: it sinks, which is what makes an
    // approach a throttle-and-attitude problem rather than a straight line.
    const sink = Math.max(0, 1 - this.speed / 85) * 9;
    const vy = fwd[1] * this.speed - sink;
    this.pos[0] += fwd[0] * this.speed * dt;
    this.pos[1] += vy * dt;
    this.pos[2] += fwd[2] * this.speed * dt;
    this.verticalSpeed = vy;

    // The edge of the map is a soft wall: the aircraft is held inside and nudged back toward the
    // valley rather than destroyed for flying in a straight line.
    const lim = 3000;
    if (Math.abs(this.pos[0]) > lim || Math.abs(this.pos[2]) > lim) {
      this.pos[0] = clamp(this.pos[0], -lim, lim);
      this.pos[2] = clamp(this.pos[2], -lim, lim);
      const home = Math.atan2(-this.pos[0], -this.pos[2]);
      this.yaw += wrapAngle(home - this.yaw) * clamp(dt * 1.2, 0, 1);
    }

    this.groundHeight = this.terrain.heightAt(this.pos[0], this.pos[2]);
    const height = this.pos[1] - this.groundHeight;

    if (height < 1.9) {
      const impact = -this.verticalSpeed;
      const align = this.runwayAlignment();
      const flatEnough = Math.abs(this.roll) < 0.30 && impact < 9.0 && Math.abs(this.pitch) < 0.22;
      if (align.on && flatEnough) {
        this.onGround = true;
        this.pos[1] = this.groundHeight + 1.7;
        this.verticalSpeed = 0;
        this.pitch = 0;
        this.roll = 0;
        events.push({ type: 'touchdown', sink: impact });
      } else {
        this.crashed = true;
        this.damage = 1;
        events.push({ type: 'crash', reason: align.on ? 'hard landing' : 'terrain impact', impact });
      }
    }
    return events;
  }

  // Is the aircraft over the paved strip, pointing along it?
  runwayAlignment() {
    const dx = this.pos[0] - FIELD.x, dz = this.pos[2] - FIELD.z;
    const along = dx * Math.sin(FIELD.heading) + dz * Math.cos(FIELD.heading);
    const across = -dx * Math.cos(FIELD.heading) + dz * Math.sin(FIELD.heading);
    const on = Math.abs(along) < FIELD.length / 2 - 10 && Math.abs(across) < FIELD.width / 2 - 6 &&
      Math.abs(wrapAngle(this.yaw - FIELD.heading)) < 1.1;
    return { on, along, across };
  }

  reset(pos, yaw, speed) {
    this.pos = [...pos];
    this.yaw = yaw;
    this.pitch = 0;
    this.roll = 0;
    this.speed = speed;
    this.crashed = false;
    this.landed = false;
    this.onGround = false;
    this.airborne = false;
    this.damage = 0;
    this.stall = 0;
    this.groundHeight = this.terrain.heightAt(pos[0], pos[2]);
  }
}
