// Staged screenshots. Each shot is a fixed aircraft state, a fixed mission step and a fixed camera,
// all deterministic, so the four images the entry ships are real renders of this code and anyone can
// reproduce them by opening game/index.html?shot=<name>.

import { FIELD, MISSIONS } from './config.js';

export function shotFromQuery() {
  const q = new URLSearchParams(location.search);
  const s = q.get('shot') || (location.hash.startsWith('#shot=') ? location.hash.slice(6) : null);
  return s && ['cover', 'coast', 'cockpit', 'strike', 'model', 'menu'].includes(s) ? s : null;
}

// Bearing in degrees to the yaw the flight model uses (0 = north, 090 = east).
const hdg = (deg) => (deg * Math.PI) / 180;

const SCENES = {
  // Cover: low through the rift with the next gate dead ahead and the walls close on both sides.
  cover: {
    mission: 'canyon',
    pos: [-560, 0, 30],
    agl: 52,
    yaw: hdg(45),
    pitch: -0.01,
    roll: -0.22,
    speed: 164,
    throttle: 0.84,
    gate: 1,
    cam: { back: 24, up: 6.2, side: 3.6 },
  },
  // Dawn patrol over the Sable Coast: sea to port, the mountains to starboard, a gate ahead.
  coast: {
    mission: 'patrol',
    pos: [-170, 0, -470],
    agl: 175,
    yaw: hdg(312),
    pitch: -0.05,
    roll: 0.22,
    speed: 176,
    throttle: 0.76,
    gate: 5,
    cam: { back: 23, up: 6.4, side: 3.0 },
  },
  // Cockpit: instruments and canopy frame, the ridge beacon ahead.
  cockpit: {
    mission: 'strike',
    pos: [-40, 0, -860],
    agl: 105,
    yaw: hdg(55),
    pitch: 0.02,
    roll: 0.05,
    speed: 168,
    throttle: 0.72,
    gate: 0,
    view: 'cockpit',
  },
  // Strike: the first beacon going up, the aircraft already pulling off the target.
  strike: {
    mission: 'strike',
    pos: [140, 0, -730],
    agl: 58,
    yaw: hdg(58),
    pitch: 0.04,
    roll: 0.5,
    speed: 182,
    throttle: 0.94,
    gate: 0,
    boom: true,
  },
  // Development view: the airframe alone, level, so the model can be checked against the brief.
  model: {
    mission: 'free',
    pos: [-620, 0, 620],
    agl: 300,
    yaw: hdg(34),
    pitch: 0,
    roll: 0,
    speed: 140,
    throttle: 0.5,
    gate: 0,
    cam: { back: 16, up: 4.5, side: 9 },
  },
};

export function applyShot(game, name) {
  if (name === 'menu') {
    game.start('patrol');
    game.state = 'menu';
    const f = game.flight;
    f.pos = [-620, 240, -900];
    f.yaw = hdg(325);
    f.pitch = 0.02;
    f.roll = -0.22;
    f.speed = 168;
    f.onGround = false;
    f.throttle = 0.6;
    game.camera.primed = false;
    game.camera.update(0.016, f, 0);
    game.camera.update(0.016, f, 0);
    return;
  }
  const s = SCENES[name];
  if (!s) return;
  game.start(s.mission);
  const f = game.flight;
  const ground = game.terrain.heightAt(s.pos[0], s.pos[2]);
  f.pos = [s.pos[0], ground + s.agl, s.pos[2]];
  f.groundHeight = ground;
  f.onGround = false;
  f.yaw = s.yaw;
  f.pitch = s.pitch;
  f.roll = s.roll;
  f.speed = s.speed;
  f.throttle = s.throttle;
  f.thrust = s.throttle;
  f.fuel = s.fuel ?? 0.62;
  f.damage = s.damage ?? 0.08;
  f.stall = 0;
  f.time = 12;
  f.crashed = false;
  f.landed = false;
  f.verticalSpeed = 0;
  game.mission.activeGate = Math.min(s.gate ?? 0, game.mission.scene.gates.length);
  game.mission.score = (s.gate ?? 0) * 100;
  game.mission.time = 64;
  game.mission.message = '';
  game.mission.messageTimer = 0;
  game.camera.mode = s.view === 'cockpit' ? 'cockpit' : 'chase';
  game.camera.offset = s.cam ? { ...game.camera.offset, ...s.cam } : { back: 27, up: 7.4, side: 3.2 };
  game.camera.primed = false;
  game.camera.shake = 0;
  game.state = 'flying';
  game.time = 12;
  game.effects.parts.length = 0;

  if (s.boom) {
    const b = game.mission.beacons[0];
    b.alive = false;
    game.mission.hits = 1;
    game.mission.score = 120;
    game.effects.fireball([b.pos[0], b.ground + 24, b.pos[2]], 1.3);
    for (let i = 0; i < 9; i++) game.effects.update(0.035);
  }
  // Settle the chase spring so the aircraft sits where it will in play.
  game.camera.update(0.016, f, game.time);
  game.camera.update(0.016, f, game.time);
}

// Named scenarios the capture script iterates over.
export const SHOT_NAMES = Object.keys(SCENES);
export const SHOT_TITLES = MISSIONS;
export const SHOT_FIELD = FIELD;
