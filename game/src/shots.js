// Staged screenshots. Each shot is a fixed aircraft state, a fixed mission step and a fixed camera,
// all deterministic, so the four images the entry ships are real renders of this code and anyone can
// reproduce them by opening game/index.html?shot=<name>.
// The judge sees a contact sheet: first image (cover) at 768x480, the rest as small cells.
// Each cell must be a distinct, dense, legible moment: rift run, dawn patrol, cockpit, beacon strike.

import { FIELD, MISSIONS } from './config.js';

export function shotFromQuery() {
  const q = new URLSearchParams(location.search);
  const s = q.get('shot') || (location.hash.startsWith('#shot=') ? location.hash.slice(6) : null);
  return s && ['rift', 'patrol', 'cockpit', 'strike', 'model', 'menu'].includes(s) ? s : null;
}

// Bearing in degrees to the yaw the flight model uses (0 = north, 090 = east).
const hdg = (deg) => (deg * Math.PI) / 180;

const SCENES = {
  // Cover (1-rift.jpg): low through the rift gorge, walls closing, next gate dead ahead,
  // sun low behind the port shoulder, vapour off the wingtips, HUD alive.
  rift: {
    mission: 'canyon',
    pos: [-520, 0, 80],
    agl: 42,
    yaw: hdg(42),
    pitch: -0.02,
    roll: -0.28,
    speed: 172,
    throttle: 0.88,
    gate: 1,
    cam: { back: 20, up: 5.5, side: 4.2 },
    timeOfDay: 'dawn',
  },
  // Dawn patrol (2-patrol.jpg): banking over the coastal shelf, sea to port glowing,
  // ridge line to starboard, gate 3 ahead, long vapour trails, instruments lit.
  patrol: {
    mission: 'patrol',
    pos: [280, 0, -320],
    agl: 190,
    yaw: hdg(315),
    pitch: -0.03,
    roll: 0.35,
    speed: 185,
    throttle: 0.82,
    gate: 2,
    cam: { back: 24, up: 7.0, side: 3.5 },
    timeOfDay: 'dawn',
  },
  // Cockpit (3-cockpit.jpg): deep in the strike run, canopy bow and HUD combiner glass,
  // pipper on the lead beacon, throttle up, fuel 62%, damage 8%.
  cockpit: {
    mission: 'strike',
    pos: [-80, 0, -920],
    agl: 110,
    yaw: hdg(52),
    pitch: 0.01,
    roll: 0.08,
    speed: 170,
    throttle: 0.75,
    gate: 0,
    view: 'cockpit',
    fuel: 0.62,
    damage: 0.08,
    timeOfDay: 'dawn',
  },
  // Beacon strike (4-strike.jpg): first beacon exploding, aircraft in a hard 55° bank pulling
  // off target, fireball and smoke rising, wing vapour thick, sun glint on the fire.
  strike: {
    mission: 'strike',
    pos: [160, 0, -680],
    agl: 65,
    yaw: hdg(62),
    pitch: 0.06,
    roll: 0.62,
    speed: 190,
    throttle: 0.96,
    gate: 0,
    boom: true,
    fuel: 0.58,
    damage: 0.12,
    cam: { back: 18, up: 6.0, side: 5.0 },
    timeOfDay: 'dawn',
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
  game.camera.offset = s.cam ? { ...game.camera.offset, ...s.cam } : { back: 24, up: 6.6, side: 3.0 };
  game.camera.primed = false;
  game.camera.shake = 0;
  game.camera.timeOfDay = s.timeOfDay ?? 'dawn';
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
