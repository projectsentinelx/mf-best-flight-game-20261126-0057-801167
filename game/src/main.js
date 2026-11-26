// Kestrel Ridge: bootstrap, input and the frame loop. The game owns one terrain, one aircraft and a
// mission at a time; a sortie ends when the aircraft stops on the runway or stops being an aircraft.

import { RENDER, MISSIONS, FIELD, PALETTE } from './config.js';
import { Terrain } from './terrain.js';
import { Scene } from './scene.js';
import { Renderer } from './renderer.js';
import { Aircraft } from './aircraft.js';
import { Flight } from './flight.js';
import { Camera } from './camera.js';
import { Mission } from './missions.js';
import { Hud, drawTitle, drawEnd } from './hud.js';
import { Effects } from './effects.js';
import { Sfx } from './sfx.js';
import { applyShot, shotFromQuery } from './shots.js';
import { clamp } from './util.js';

const glass = document.getElementById('glass');
const hudCanvas = document.getElementById('hud');
glass.width = RENDER.width; glass.height = RENDER.height;
hudCanvas.width = RENDER.width; hudCanvas.height = RENDER.height;
const gctx = glass.getContext('2d', { alpha: false });
const hctx = hudCanvas.getContext('2d');

// Fit the 16:9 frame into whatever window the player has, without stretching it.
function fit() {
  const aspect = RENDER.width / RENDER.height;
  let w = window.innerWidth, h = window.innerHeight;
  if (w / h > aspect) w = h * aspect; else h = w / aspect;
  for (const cv of [glass, hudCanvas]) {
    cv.style.width = `${Math.round(w)}px`;
    cv.style.height = `${Math.round(h)}px`;
    cv.style.left = `${Math.round((window.innerWidth - w) / 2)}px`;
    cv.style.top = `${Math.round((window.innerHeight - h) / 2)}px`;
    cv.style.right = 'auto';
    cv.style.bottom = 'auto';
  }
}
window.addEventListener('resize', fit);

const MISSIONS_ORDER = ['patrol', 'canyon', 'strike', 'free'];

class Game {
  constructor() {
    this.terrain = new Terrain(20261126);
    this.scene = new Scene(this.terrain);
    this.renderer = new Renderer(Math.round(RENDER.width * RENDER.scale), Math.round(RENDER.height * RENDER.scale));
    this.renderer.clouds = this.scene.clouds;
    this.aircraft = new Aircraft();
    this.flight = new Flight(this.terrain);
    this.camera = new Camera(this.terrain);
    this.effects = new Effects(this.terrain);
    this.sfx = new Sfx();
    this.hud = new Hud(hctx);

    this.state = 'menu';
    this.menuIndex = 0;
    this.menuItems = MISSIONS_ORDER.map((k) => ({ slug: k, name: MISSIONS[k].name, brief: MISSIONS[k].brief }));
    this.time = 0;
    this.crashReason = null;
    this.input = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: false };
    this.keys = new Set();
    this.mouseDown = false;
    this.fireCooldown = 0;
    this.mission = null;
    this.bindInput();
    fit();
  }

  start(slug) {
    this.sfx.resume();
    this.mission = new Mission(slug, this.terrain, this.scene);
    const f = this.flight;
    f.reset([FIELD.x - Math.sin(FIELD.heading) * 520, FIELD.y + 1.7, FIELD.z - Math.cos(FIELD.heading) * 520],
      FIELD.heading, 0);
    f.onGround = true;
    f.throttle = 0.0;
    f.thrust = 0;
    f.fuel = 1;
    f.damage = 0;
    f.landed = false;
    this.camera.mode = 'chase';
    this.camera.primed = false;
    this.camera.update(0.016, f, 0);
    this.effects.parts.length = 0;
    this.crashReason = null;
    this.time = 0;
    this.state = 'flying';
    this.mission.notify(`${this.mission.def.name} — ${this.mission.objective}`, 4.5);
  }

  bindInput() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) { if (e.code === 'Space') e.preventDefault(); return; }
      this.keys.add(e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (e.code === 'Enter' && this.state === 'menu') this.start(this.menuItems[this.menuIndex].slug);
      else if (e.code === 'Escape') this.state = this.state === 'menu' ? 'menu' : 'menu';
      else if (e.code === 'KeyP' && (this.state === 'flying' || this.state === 'paused')) {
        this.state = this.state === 'paused' ? 'flying' : 'paused';
      } else if (e.code === 'KeyC' && this.state === 'flying') {
        this.camera.mode = this.camera.mode === 'chase' ? 'cockpit' : 'chase';
        this.camera.primed = false;
      } else if (e.code === 'KeyR' && (this.state === 'ended' || this.state === 'flying' || this.state === 'paused')) {
        this.start(this.mission?.def.id ?? 'patrol');
      } else if (this.state === 'menu') {
        if (e.code === 'ArrowUp') this.menuIndex = (this.menuIndex + this.menuItems.length - 1) % this.menuItems.length;
        if (e.code === 'ArrowDown') this.menuIndex = (this.menuIndex + 1) % this.menuItems.length;
      }
      if (e.code === 'Space' && this.state === 'flying') this.fire();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('pointerdown', (e) => {
      if (e.target !== glass && e.target !== hudCanvas) return;
      this.mouseDown = true;
      if (this.state === 'flying') this.fire();
      else if (this.state === 'menu') this.start(this.menuItems[this.menuIndex].slug);
    });
    window.addEventListener('pointerup', () => { this.mouseDown = false; });
    window.addEventListener('wheel', (e) => {
      if (this.state !== 'flying') return;
      this.flight.throttle = clamp(this.flight.throttle - Math.sign(e.deltaY) * 0.06, 0, 1);
    }, { passive: true });
    window.addEventListener('blur', () => this.keys.clear());
  }

  readInput() {
    const k = this.keys;
    const i = this.input;
    i.pitch = (k.has('ArrowUp') || k.has('KeyI') ? 1 : 0) - (k.has('ArrowDown') || k.has('KeyK') ? 1 : 0);
    i.roll = (k.has('ArrowRight') || k.has('KeyL') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyJ') ? 1 : 0);
    i.yaw = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    i.throttle = (k.has('KeyW') || k.has('ShiftLeft') ? 1 : 0) - (k.has('KeyS') || k.has('ControlLeft') ? 1 : 0);
    i.brake = k.has('KeyB');
    return i;
  }

  fire() {
    if (this.fireCooldown > 0 || !this.mission) return;
    this.fireCooldown = 0.11;
    this.mission.fire(this.flight, this);
    this.camera.shake = 0.004;
  }

  // Bus used by missions and effects.
  burst(pos, color, count, opts) { this.effects.burst(pos, color, count, opts); }
  fireball(pos, scale) { this.effects.fireball(pos, scale); }
  sound(name) { this.sfx.play(name); }
  muzzle(plane) { this.effects.muzzle(plane); }

  update(dt) {
    this.time += dt;
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.state !== 'flying') {
      this.camera.update(dt, this.flight, this.time);
      return;
    }
    const input = this.readInput();
    const events = this.flight.update(dt, input);
    for (const e of events) {
      if (e.type === 'crash') {
        this.crashReason = e.reason;
        this.effects.burst(this.flight.pos, [1.0, 0.55, 0.18], 70, { speed: 46, life: 1.6, size: 3.2 });
        this.effects.burst(this.flight.pos, [0.25, 0.24, 0.22], 50, { speed: 22, life: 3.0, size: 4.5, smoke: true });
        this.sound('boom');
        this.state = 'ended';
      } else if (e.type === 'touchdown') {
        this.effects.burst(this.flight.pos, [0.75, 0.75, 0.72], 10, { speed: 8, life: 0.8, size: 1.4, smoke: true });
        this.sound('touchdown');
        this.mission?.notify('TOUCHDOWN — HOLD THE CENTRELINE', 3);
      } else if (e.type === 'landed') {
        if (this.mission && !this.mission.complete && this.mission.kind !== 'free') {
          this.mission.notify('DOWN AND STOPPED — DEBRIEF', 3);
        }
        this.state = 'ended';
      }
    }
    if (this.flight.damage >= 1 && this.state === 'flying') {
      this.flight.crashed = true;
      this.crashReason = 'airframe overstress';
      this.effects.burst(this.flight.pos, [1.0, 0.55, 0.18], 60, { speed: 40, life: 1.4, size: 3 });
      this.sound('boom');
      this.state = 'ended';
    }
    if (this.mission) {
      this.mission.update(dt, this.flight, this);
      if (this.mission.failed) this.state = 'ended';
    }
    this.effects.update(dt);
    this.effects.vapour(this.aircraft.wingtips(this.flight), this.flight, dt);
    this.camera.update(dt, this.flight, this.time);
    this.sfx.update(this.flight.throttle, this.flight.speed, this.state === 'flying');
  }

  render() {
    const cam = this.camera;
    this.renderer.setCamera(cam);
    this.renderer.begin();
    this.scene.draw(this.renderer, cam, { activeGate: this.mission?.activeGate ?? 0, time: this.time });
    if (cam.mode === 'chase' && !this.flight.crashed) this.aircraft.draw(this.renderer, this.flight);
    this.renderer.drawSky(gctx, cam);

    hctx.clearRect(0, 0, RENDER.width, RENDER.height);
    if (this.state !== 'menu') this.effects.draw(hctx, this.renderer);

    if (this.state === 'menu') {
      // A live camera behind the aircraft on the apron sells the place before the first key.
      drawTitle(hctx, { menuItems: this.menuItems, menuIndex: this.menuIndex });
    } else {
      this.hud.draw(this.hudState());
      if (this.state === 'paused') {
        hctx.fillStyle = 'rgba(4,8,12,0.45)';
        hctx.fillRect(0, 0, RENDER.width, RENDER.height);
        hctx.fillStyle = PALETTE.hud;
        hctx.textAlign = 'center';
        hctx.font = '700 40px ui-monospace, monospace';
        hctx.fillText('PAUSED', RENDER.width / 2, RENDER.height / 2);
        hctx.font = '400 15px ui-monospace, monospace';
        hctx.fillText('P  RESUME      R  RESTART      ESC  BRIEFING', RENDER.width / 2, RENDER.height / 2 + 40);
      }
      if (this.state === 'ended') drawEnd(hctx, this, this.flight, this.mission);
    }
  }

  hudState() {
    const cam = this.camera;
    const scale = RENDER.width / this.renderer.w;
    return {
      plane: this.flight,
      mission: this.mission ?? new Mission('free', this.terrain, this.scene),
      mode: cam.mode,
      time: this.time,
      state: this.state,
      project: (p) => {
        const q = this.renderer.project(p, [0, 0, 0]);
        return q ? [q[0] * scale, q[1] * scale, q[2]] : null;
      },
    };
  }

  frame(dt) {
    this.update(dt);
    this.render();
  }
}

const game = new Game();
window.__kestrel = game;

const shot = shotFromQuery();
const params = new URLSearchParams(location.search);
if (params.has('test')) {
  import('./selftest.js').then((m) => {
    const out = m.runSelfTest(game);
    const pre = document.createElement('pre');
    pre.id = 'selftest';
    pre.textContent = JSON.stringify(out);
    document.body.appendChild(pre);
    window.__ready = true;
    document.getElementById('boot').classList.add('gone');
  }).catch((e) => {
    const pre = document.createElement('pre');
    pre.id = 'selftest';
    pre.textContent = `ERR ${e && e.message}\n${e && e.stack}`;
    document.body.appendChild(pre);
  });
} else if (shot) {
  applyShot(game, shot);
  game.render();
  let best = 1e9, worst = 0;
  for (let i = 0; i < 8; i++) {
    const t0 = performance.now();
    game.render();
    const dt = performance.now() - t0;
    if (dt < best) best = dt;
    if (dt > worst) worst = dt;
  }
  console.log(`[kestrel] shot=${shot} tris=${game.renderer.tris} ms_best=${best.toFixed(1)} ms_worst=${worst.toFixed(1)}`);
  window.__ready = true;
  document.getElementById('boot').classList.add('gone');
} else {
  // Menu backdrop: a slow orbit over the coast so the game is alive before the first key.
  let last = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (game.state === 'menu') {
      // Circle the menu view by hand: the aeroplane is on autopilot while the briefing is up.
      game.flight.yaw += dt * 0.045;
      game.flight.roll = -0.22;
      game.flight.pitch = 0.02;
      game.camera.update(dt, game.flight, game.time);
      game.effects.update(dt);
      game.render();
    } else {
      game.frame(dt);
    }
    requestAnimationFrame(loop);
  };
  game.start('patrol');
  game.state = 'menu';
  const f = game.flight;
  f.pos = [-620, 240, -900];
  f.yaw = (325 * Math.PI) / 180;
  f.pitch = 0.02;
  f.roll = -0.22;
  f.speed = 168;
  f.onGround = false;
  f.airborne = true;
  f.throttle = 0.6;
  f.thrust = 0.6;
  game.camera.primed = false;
  game.camera.update(0.016, f, 0);
  game.camera.timeOfDay = 'dawn';
  requestAnimationFrame(loop);
  document.getElementById('boot').classList.add('gone');
}
