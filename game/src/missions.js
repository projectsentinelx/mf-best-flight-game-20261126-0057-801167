// Missions: the course each sortie flies and the rules for winning it. A mission owns its gates or
// beacons, checks them against the aircraft's actual position, and reports progress to the HUD.

import { MISSIONS, FIELD } from './config.js';
import { clamp, wrapAngle } from './util.js';

// Where each course goes, in metres on the map. The gate's normal turns to face the leg flown.
const PATROL = [
  { x: 200, z: 1150, y: 250 },
  { x: 1000, z: 950, y: 310 },
  { x: 1500, z: 350, y: 380 },
  { x: 900, z: -650, y: 320 },
  { x: 300, z: -750, y: 270 },
  { x: -300, z: 100, y: 220 },
];

// Final approach leg: the last gate is on the extended centreline of runway 09.
PATROL.push({ x: -980, z: 930, y: 180 });

const CANYON = [
  { x: -620, z: -40, low: 55 },
  { x: -380, z: 210, low: 48 },
  { x: -150, z: 420, low: 44 },
  { x: 90, z: 640, low: 48 },
];

const BEACONS = [
  { x: 300, z: -600 },
  { x: 980, z: 420 },
  { x: 1420, z: -680 },
];

export class Mission {
  constructor(kind, terrain, scene) {
    this.kind = kind;
    this.def = MISSIONS[kind];
    this.terrain = terrain;
    this.scene = scene;
    this.time = 0;
    this.complete = false;
    this.failed = false;
    this.score = 0;
    this.activeGate = 0;
    this.message = '';
    this.messageTimer = 0;
    this.fired = 0;
    this.hits = 0;
    this.course = [];
    this.beacons = [];

    if (kind === 'patrol') {
      scene.setGates(this.gatesFrom(PATROL, 48));
      this.scene.setBeacons([]);
    } else if (kind === 'canyon') {
      scene.setGates(this.gatesFrom(CANYON, 34, true));
      this.scene.setBeacons([]);
    } else if (kind === 'strike') {
      scene.setGates([]);
      this.beacons = BEACONS.map((b) => ({
        pos: [b.x, 0, b.z],
        alive: true,
        ground: this.terrain.gridAt(b.x, b.z),
      }));
      this.scene.setBeacons(this.beacons.map((b) => b.pos));
    } else {
      scene.setGates([]);
      this.scene.setBeacons([]);
    }
  }

  // Turn a list of waypoints into rings whose plane faces the leg into the next one.
  gatesFrom(points, radius, lowLevel = false) {
    return points.map((p, i) => {
      const next = points[Math.min(i + 1, points.length - 1)];
      const prev = points[Math.max(i - 1, 0)];
      let dx = next.x - prev.x, dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      dx /= len; dz /= len;
      const ground = this.terrain.gridAt(p.x, p.z);
      const y = lowLevel ? ground + p.low : Math.max(ground + 120, p.y);
      this.course.push({ x: p.x, y, z: p.z });
      return { pos: [p.x, y, p.z], dir: [dx, 0, dz], radius };
    });
  }

  notify(text, seconds = 3.5) {
    this.message = text;
    this.messageTimer = seconds;
  }

  update(dt, plane, game) {
    this.time += dt;
    if (this.messageTimer > 0) this.messageTimer -= dt;
    if (this.complete || this.failed) return;

    if (this.def.timeLimit && this.time > this.def.timeLimit) {
      this.failed = true;
      this.notify('TIME EXPIRED — SORTIE LOST', 6);
      return;
    }

    if (this.kind === 'patrol' || this.kind === 'canyon') {
      const gates = this.scene.gates;
      if (this.activeGate < gates.length) {
        const g = gates[this.activeGate];
        const dx = plane.pos[0] - g.pos[0];
        const dy = plane.pos[1] - g.pos[1];
        const dz = plane.pos[2] - g.pos[2];
        const through = Math.abs(dx * g.dir[0] + dz * g.dir[2]) < 7;
        const lateral = Math.hypot(dx - g.dir[0] * (dx * g.dir[0] + dz * g.dir[2]), dy,
                                   dz - g.dir[2] * (dx * g.dir[0] + dz * g.dir[2]));
        if (through && lateral < g.radius * 0.98) {
          this.activeGate++;
          this.score += 100;
          game.burst(g.pos, [0.35, 1.0, 0.85], 26);
          game.sound('gate');
          this.notify(`GATE ${this.activeGate} CLEAR`, 2.2);
          if (this.activeGate >= gates.length) {
            this.notify('COURSE COMPLETE — RECOVER TO SABLE FIELD', 4);
          }
        }
      }
      if (this.activeGate >= gates.length && plane.landed) {
        this.complete = true;
        this.score += 250;
      }
    }

    if (this.kind === 'strike') {
      if (plane.landed && this.beacons.every((b) => !b.alive)) {
        this.complete = true;
        this.score += 250;
      }
    }

    if (this.kind === 'free' && plane.landed) {
      this.complete = true;
    }
  }

  // Cannon: a cone from the nose, short range, hits the first live beacon inside it.
  fire(plane, game) {
    this.fired++;
    game.sound('cannon');
    game.muzzle(plane);
    if (this.kind !== 'strike') return;
    const f = plane.forward();
    for (const b of this.beacons) {
      if (!b.alive) continue;
      const dx = b.pos[0] - plane.pos[0];
      const dy = b.ground + 16 - plane.pos[1];
      const dz = b.pos[2] - plane.pos[2];
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 1500) continue;
      const dot = (dx * f[0] + dy * f[1] + dz * f[2]) / dist;
      if (dot < 0.996) continue;
      b.alive = false;
      this.hits++;
      this.score += 120;
      game.fireball([b.pos[0], b.ground + 24, b.pos[2]], 1);
      game.sound('boom');
      this.notify(`BEACON ${this.hits} DESTROYED`, 2.6);
      if (this.beacons.every((x) => !x.alive)) this.notify('RIDGE CLEAR — RECOVER TO SABLE FIELD', 4);
    }
  }

  get objective() {
    if (this.kind === 'patrol') {
      if (this.activeGate >= this.scene.gates.length) return 'Recover and land, runway 09';
      return `Gate ${this.activeGate + 1} of ${this.scene.gates.length}`;
    }
    if (this.kind === 'canyon') {
      if (this.activeGate >= this.scene.gates.length) return 'Recover and land, runway 09';
      return `Rift gate ${this.activeGate + 1} of ${this.scene.gates.length} — stay low`;
    }
    if (this.kind === 'strike') {
      const left = this.beacons.filter((b) => b.alive).length;
      if (left === 0) return 'Recover and land, runway 09';
      return `Beacons left: ${left} of ${this.beacons.length}`;
    }
    return 'Fly the valley, then land on 09';
  }

  get nextTarget() {
    if ((this.kind === 'patrol' || this.kind === 'canyon') && this.activeGate < this.scene.gates.length) {
      return this.scene.gates[this.activeGate].pos;
    }
    if (this.kind === 'strike') {
      const live = this.beacons.filter((b) => b.alive);
      if (live.length) return [live[0].pos[0], live[0].ground + 20, live[0].pos[2]];
    }
    if (this.kind !== 'free') {
      return [FIELD.x, FIELD.y + 3, FIELD.z];
    }
    return null;
  }
}
