// The instrument panel: airspeed and altitude dials, a heading tape, throttle, fuel and damage
// strips, the gun pipper, the pitch ladder and the mission strip. Everything is drawn on the
// overlay canvas at full resolution so it stays crisp over the upscaled terrain.

import { PALETTE } from './config.js';
import { clamp, wrapAngle } from './util.js';

const AMBER = PALETTE.hud;
const DIM = PALETTE.hudDim;
const GREEN = PALETTE.hudGreen;
const RED = PALETTE.hudAlert;

export class Hud {
  constructor(ctx) {
    this.ctx = ctx;
    this.w = ctx.canvas.width;
    this.h = ctx.canvas.height;
  }

  draw(s) {
    const c = this.ctx;
    c.save();
    c.textBaseline = 'middle';
    if (s.mode === 'cockpit') this.cockpitFrame(s);
    this.ladder(s);
    this.reticle(s);
    this.speedDial(s);
    this.altDial(s);
    this.tapes(s);
    this.missionStrip(s);
    this.bars(s);
    this.warnings(s);
    this.toast(s);
    c.restore();
  }

  // ---- primitives -------------------------------------------------------------------------
  font(size, weight = '500') {
    this.ctx.font = `${weight} ${size}px ui-monospace, "DejaVu Sans Mono", "Courier New", monospace`;
  }

  text(str, x, y, size, color, align = 'left', weight = '500', spacing = 1.5) {
    const c = this.ctx;
    this.font(size, weight);
    c.fillStyle = color;
    c.textAlign = align;
    if ('letterSpacing' in c) c.letterSpacing = `${spacing}px`;
    c.fillText(str, x, y);
    if ('letterSpacing' in c) c.letterSpacing = '0px';
  }

  panel(x, y, w, h, alpha = 0.30) {
    const c = this.ctx;
    c.fillStyle = `rgba(6,12,16,${alpha})`;
    c.fillRect(x, y, w, h);
    c.strokeStyle = 'rgba(255,179,71,0.22)';
    c.lineWidth = 1;
    c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    // corner ticks
    c.strokeStyle = DIM;
    c.beginPath();
    for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
      c.moveTo(cx + sx * 10, cy);
      c.lineTo(cx, cy);
      c.lineTo(cx, cy + sy * 10);
    }
    c.stroke();
  }

  // The cockpit: canopy bow and side posts, a glareshield, the dashboard the dials sit in, and the
  // combiner glass the gun pipper is projected on. Drawn under the instruments, over the terrain.
  cockpitFrame(s) {
    const c = this.ctx;
    const w = this.w;
    // Canopy bow.
    c.strokeStyle = '#0b0f13';
    c.lineWidth = 54;
    c.beginPath();
    c.moveTo(-40, 96);
    c.quadraticCurveTo(w / 2, -96, w + 40, 96);
    c.stroke();
    c.strokeStyle = 'rgba(120,132,140,0.22)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-40, 70);
    c.quadraticCurveTo(w / 2, -120, w + 40, 70);
    c.stroke();

    // Side posts, tapering down to the sills.
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? 0 : w;
      const x1 = side < 0 ? 250 : w - 250;
      c.fillStyle = '#0a0e12';
      c.beginPath();
      c.moveTo(x0 + side * 40, -20);
      c.lineTo(x0 + side * 150, -20);
      c.lineTo(x1 + side * 40, 610);
      c.lineTo(x1 - side * 26, 610);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(140,152,160,0.22)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(x0 + side * 44, -20);
      c.lineTo(x1 + side * 44, 610);
      c.stroke();
    }

    // Glareshield + dashboard: the dials are mounted on it.
    const g = c.createLinearGradient(0, 560, 0, this.h);
    g.addColorStop(0, '#1b2127');
    g.addColorStop(0.35, '#12171c');
    g.addColorStop(1, '#080b0e');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, 720);
    c.lineTo(0, 700);
    c.lineTo(180, 612);
    c.quadraticCurveTo(w / 2, 566, w - 180, 612);
    c.lineTo(w, 700);
    c.lineTo(w, 720);
    c.closePath();
    c.fill();
    // Glareshield lip catches the sky.
    c.strokeStyle = 'rgba(150,160,168,0.30)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(180, 612);
    c.quadraticCurveTo(w / 2, 566, w - 180, 612);
    c.stroke();

    // Centre console and the throttle quadrant between the knees.
    c.fillStyle = '#0d1115';
    c.beginPath();
    c.moveTo(w / 2 - 96, 720);
    c.lineTo(w / 2 - 52, 600);
    c.lineTo(w / 2 + 52, 600);
    c.lineTo(w / 2 + 96, 720);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(255,179,71,0.30)';
    c.lineWidth = 1;
    c.stroke();

    // The combiner: a faint tinted pane the sight is drawn on.
    c.fillStyle = 'rgba(120,240,190,0.018)';
    c.beginPath();
    c.moveTo(w / 2 - 250, 150);
    c.lineTo(w / 2 + 250, 150);
    c.lineTo(w / 2 + 300, 500);
    c.lineTo(w / 2 - 300, 500);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(160,240,200,0.10)';
    c.lineWidth = 1.2;
    c.stroke();

    // Canopy reflection streak.
    const rg = c.createLinearGradient(120, 0, 420, 260);
    rg.addColorStop(0, 'rgba(255,255,255,0.10)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = rg;
    c.beginPath();
    c.moveTo(60, 0);
    c.lineTo(200, 0);
    c.lineTo(560, 230);
    c.lineTo(430, 230);
    c.closePath();
    c.fill();
  }

  // ---- attitude ---------------------------------------------------------------------------
  ladder(s) {
    const c = this.ctx;
    const { plane, cam } = s;
    const cx = this.w / 2, cy = this.h / 2;
    const roll = plane.roll;
    c.save();
    c.translate(cx, cy);
    c.rotate(roll);
    // Horizon line, broken in the middle so it never hides the target.
    c.strokeStyle = 'rgba(170,240,205,0.20)';
    c.lineWidth = 1.1;
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(side * 120, (plane.pitch * 300));
      c.lineTo(side * 300, (plane.pitch * 300));
      c.stroke();
      // ladder rungs every 5 degrees
      for (let d = -30; d <= 30; d += 5) {
        if (d === 0) continue;
        const y = (plane.pitch - d * Math.PI / 180) * 300;
        if (Math.abs(y) > 190) continue;
        const w = d % 10 === 0 ? 66 : 38;
        c.beginPath();
        c.moveTo(side * 120, y);
        c.lineTo(side * (120 + w), y);
        c.stroke();
      }
    }
    c.restore();

    // Bank scale across the top of the ladder.
    c.save();
    c.translate(cx, cy - 196);
    c.strokeStyle = 'rgba(180,255,220,0.30)';
    c.beginPath();
    c.arc(0, 0, 150, Math.PI * 0.28, Math.PI * 0.72);
    c.stroke();
    for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
      const r = (a - 90) * Math.PI / 180;
      const inner = a % 30 === 0 ? 138 : 144;
      c.beginPath();
      c.moveTo(Math.cos(r) * inner, Math.sin(r) * inner + 150);
      c.lineTo(Math.cos(r) * 150, Math.sin(r) * 150 + 150);
      c.stroke();
    }
    const rr = (-plane.roll * 180 / Math.PI - 90) * Math.PI / 180;
    c.fillStyle = GREEN;
    c.beginPath();
    c.moveTo(Math.cos(rr) * 150, Math.sin(rr) * 150 + 150);
    c.lineTo(Math.cos(rr + 0.05) * 136, Math.sin(rr + 0.05) * 136 + 150);
    c.lineTo(Math.cos(rr - 0.05) * 136, Math.sin(rr - 0.05) * 136 + 150);
    c.closePath();
    c.fill();
    c.restore();
  }

  reticle(s) {
    const c = this.ctx;
    const cx = this.w / 2, cy = this.h / 2;
    c.strokeStyle = GREEN;
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(cx - 26, cy); c.lineTo(cx - 9, cy);
    c.moveTo(cx + 9, cy); c.lineTo(cx + 26, cy);
    c.moveTo(cx, cy - 26); c.lineTo(cx, cy - 11);
    c.moveTo(cx, cy + 11); c.lineTo(cx, cy + 26);
    c.stroke();
    c.beginPath();
    c.arc(cx, cy, 3.2, 0, Math.PI * 2);
    c.fillStyle = GREEN;
    c.fill();

    // Target designator: a bracket on the next gate or beacon, with slant range.
    const t = s.mission.nextTarget;
    if (!t) return;
    const p = s.project(t);
    if (!p) return;
    const onScreen = p[0] > 30 && p[0] < this.w - 30 && p[1] > 30 && p[1] < this.h - 30;
    if (!onScreen) {
      // Off-screen cue: a caret on the frame edge pointing at the target.
      const dx = p[0] - this.w / 2, dy = p[1] - this.h / 2;
      const a = Math.atan2(dy, dx);
      const ex = this.w / 2 + Math.cos(a) * (this.w / 2 - 46);
      const ey = this.h / 2 + Math.sin(a) * (this.h / 2 - 46);
      c.save();
      c.translate(ex, ey);
      c.rotate(a);
      c.fillStyle = AMBER;
      c.beginPath();
      c.moveTo(14, 0); c.lineTo(-8, -8); c.lineTo(-8, 8);
      c.closePath();
      c.fill();
      c.restore();
      return;
    }
    const size = 26;
    c.strokeStyle = AMBER;
    c.lineWidth = 1.4;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      c.beginPath();
      c.moveTo(p[0] + sx * size, p[1] + sy * size * 0.35);
      c.lineTo(p[0] + sx * size, p[1] + sy * size);
      c.lineTo(p[0] + sx * size * 0.35, p[1] + sy * size);
      c.stroke();
    }
    const range = Math.hypot(t[0] - s.plane.pos[0], t[1] - s.plane.pos[1], t[2] - s.plane.pos[2]);
    this.text(`${(range / 1000).toFixed(1)} KM`, p[0] + size + 8, p[1] - size + 2, 12, AMBER, 'left', '600');
  }

  // ---- instruments ------------------------------------------------------------------------
  speedDial(s) {
    const c = this.ctx;
    const cx = 112, cy = this.h - 132, r = 78;
    this.dialBase(cx, cy, r, 'AIRSPEED');
    const kt = s.plane.knots;
    const frac = clamp(kt / 520, 0, 1);
    this.needle(cx, cy, r - 12, frac, 300);
    // Redline arc.
    c.strokeStyle = RED;
    c.lineWidth = 3;
    c.beginPath();
    c.arc(cx, cy, r - 5, this.ang(300 * (460 / 520)), this.ang(300));
    c.stroke();
    for (let v = 0; v <= 500; v += 50) {
      const a = this.ang(300 * (v / 520));
      c.strokeStyle = DIM;
      c.lineWidth = v % 100 === 0 ? 2 : 1;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
      c.lineTo(cx + Math.cos(a) * (r - (v % 100 === 0 ? 14 : 8)), cy + Math.sin(a) * (r - (v % 100 === 0 ? 14 : 8)));
      c.stroke();
    }
    this.panel(cx - 46, cy + r - 26, 92, 34, 0.55);
    this.text(String(Math.round(kt)).padStart(3, '0'), cx, cy + r - 9, 24, AMBER, 'center', '700', 2);
    this.text('KT', cx, cy + r + 18, 11, DIM, 'center', '600', 2);
    this.text(`MACH ${(s.plane.speed / 340).toFixed(2)}`, cx, cy + r + 34, 10, DIM, 'center', '600', 1.5);
    // G meter under the dial.
    this.text(`G ${s.plane.gLoad.toFixed(1)}`, cx + 64, cy - r - 14, 12, DIM, 'left', '600');
  }

  altDial(s) {
    const c = this.ctx;
    const cx = this.w - 112, cy = this.h - 132, r = 78;
    this.dialBase(cx, cy, r, 'ALTITUDE');
    const agl = s.plane.radarAlt;
    const ft = agl * 3.28084;
    const frac = clamp(ft / 3000, 0, 1);
    this.needle(cx, cy, r - 12, frac, 300, 0.72);
    for (let v = 0; v <= 3000; v += 250) {
      const a = this.ang(300 * (v / 3000));
      c.strokeStyle = DIM;
      c.lineWidth = v % 1000 === 0 ? 2 : 1;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
      c.lineTo(cx + Math.cos(a) * (r - (v % 1000 === 0 ? 14 : 8)), cy + Math.sin(a) * (r - (v % 1000 === 0 ? 14 : 8)));
      c.stroke();
    }
    this.panel(cx - 52, cy + r - 26, 104, 34, 0.55);
    this.text(Math.round(ft).toLocaleString('en-US'), cx, cy + r - 9, 22, AMBER, 'center', '700', 1);
    this.text('FT AGL', cx, cy + r + 18, 11, DIM, 'center', '600', 2);

    // Vertical speed tape on the inner edge.
    const vs = s.plane.verticalSpeed * 196.85; // ft/min
    const vsx = cx - r - 26, vsy = cy - 50;
    c.strokeStyle = DIM;
    c.strokeRect(vsx - 6, vsy - 2, 12, 104);
    const vh = clamp(Math.abs(vs) / 3000, 0, 1) * 50;
    c.fillStyle = vs >= 0 ? GREEN : RED;
    c.fillRect(vsx - 5, vs >= 0 ? vsy + 50 - vh : vsy + 52, 10, vh);
    this.text(`${vs >= 0 ? '+' : ''}${Math.round(vs / 10) * 10}`, vsx, vsy + 118, 10, DIM, 'center', '600', 0.5);
    this.text('VSI', vsx, vsy - 12, 9, DIM, 'center', '600', 1);
  }

  dialBase(cx, cy, r, label) {
    const c = this.ctx;
    const g = c.createRadialGradient(cx, cy - r * 0.3, r * 0.2, cx, cy, r);
    g.addColorStop(0, 'rgba(12,20,26,0.82)');
    g.addColorStop(1, 'rgba(4,8,12,0.9)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(255,179,71,0.55)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = 'rgba(255,179,71,0.16)';
    c.lineWidth = 1;
    c.beginPath();
    c.arc(cx, cy, r - 4, 0, Math.PI * 2);
    c.stroke();
    // Glass highlight: instruments look flown, not drawn.
    c.strokeStyle = 'rgba(255,255,255,0.08)';
    c.lineWidth = 8;
    c.beginPath();
    c.arc(cx, cy, r - 11, Math.PI * 1.1, Math.PI * 1.5);
    c.stroke();
    // Inner glass reflection ring
    c.strokeStyle = 'rgba(255,255,255,0.04)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(cx, cy, r - 18, Math.PI * 1.2, Math.PI * 1.45);
    c.stroke();
    this.text(label, cx, cy - r - 14, 10, DIM, 'center', '600', 2.4);
  }

  ang(t) { return (135 + t) * Math.PI / 180; }

  needle(cx, cy, len, frac, sweepDeg, halfWidth = 1) {
    const c = this.ctx;
    const a = this.ang(sweepDeg * frac);
    c.strokeStyle = AMBER;
    c.lineWidth = 2.6;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(cx, cy);
    c.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    c.stroke();
    c.lineCap = 'butt';
    c.fillStyle = AMBER;
    c.beginPath();
    c.arc(cx, cy, 4, 0, Math.PI * 2);
    c.fill();
    // Needle base knob
    c.fillStyle = 'rgba(20,15,8,0.9)';
    c.beginPath();
    c.arc(cx, cy, 3, 0, Math.PI * 2);
    c.fill();
  }

  // ---- heading tape -----------------------------------------------------------------------
  tapes(s) {
    const c = this.ctx;
    const w = 470, x0 = (this.w - w) / 2, y = this.h - 74;
    this.panel(x0, y, w, 56, 0.34);
    let hdg = (s.plane.yaw * 180 / Math.PI + 360) % 360;
    const pxPerDeg = 3.1;
    c.save();
    c.beginPath();
    c.rect(x0 + 1, y + 1, w - 2, 54);
    c.clip();
    for (let d = -80; d <= 80; d += 5) {
      const deg = Math.round(hdg / 5) * 5 + d;
      const dx = x0 + w / 2 + (deg - hdg) * pxPerDeg;
      if (dx < x0 || dx > x0 + w) continue;
      const norm = ((deg % 360) + 360) % 360;
      const major = norm % 30 === 0;
      c.strokeStyle = major ? AMBER : DIM;
      c.lineWidth = major ? 2 : 1;
      c.beginPath();
      c.moveTo(dx, y + 8);
      c.lineTo(dx, y + (major ? 22 : 15));
      c.stroke();
      if (major) {
        const lbl = norm === 0 ? 'N' : norm === 90 ? 'E' : norm === 180 ? 'S' : norm === 270 ? 'W' : String(norm).padStart(3, '0');
        this.text(lbl, dx, y + 34, 12, AMBER, 'center', '600', 1);
      }
    }
    c.restore();
    c.fillStyle = AMBER;
    c.beginPath();
    c.moveTo(x0 + w / 2, y + 2);
    c.lineTo(x0 + w / 2 - 6, y - 6);
    c.lineTo(x0 + w / 2 + 6, y - 6);
    c.closePath();
    c.fill();
    this.panel(x0 + w - 86, y + 6, 78, 26, 0.75);
    this.text(String(Math.round(hdg)).padStart(3, '0'), x0 + w - 47, y + 19, 17, AMBER, 'center', '700', 2);
  }

  // ---- mission strip ----------------------------------------------------------------------
  missionStrip(s) {
    const m = s.mission;
    this.panel(20, 16, 336, 92, 0.38);
    this.text('KESTREL 07', 36, 38, 15, AMBER, 'left', '700', 2.4);
    this.text(s.mode === 'cockpit' ? 'COCKPIT' : 'CHASE', 340, 38, 10, DIM, 'right', '600', 1.6);
    this.text(m.def.name, 36, 60, 14, GREEN, 'left', '600', 1.8);
    this.text(m.objective, 36, 84, 13, '#dfe7df', 'left', '500', 0.8);
    if (m.def.timeLimit) {
      const left = Math.max(0, m.def.timeLimit - m.time);
      const mm = Math.floor(left / 60), ss = Math.floor(left % 60);
      this.text(`${mm}:${String(ss).padStart(2, '0')}`, 340, 60, 14, left < 30 ? RED : AMBER, 'right', '700', 1.2);
    }
    this.text(`SCORE ${m.score}`, 340, 84, 12, AMBER, 'right', '600', 1);

    // Right block: fuel, wind and the sortie clock.
    this.panel(this.w - 356, 16, 336, 92, 0.38);
    this.text('FUEL', this.w - 340, 38, 11, DIM, 'left', '600', 2);
    const fw = 140;
    this.ctx.fillStyle = 'rgba(255,255,255,0.12)';
    this.ctx.fillRect(this.w - 340, 48, fw, 8);
    this.ctx.fillStyle = s.plane.fuel < 0.2 ? RED : GREEN;
    this.ctx.fillRect(this.w - 340, 48, fw * s.plane.fuel, 8);
    this.text(`${Math.round(s.plane.fuel * 100)}%`, this.w - 190, 53, 11, AMBER, 'left', '600', 1);
    this.text(`HDG ${String(Math.round(((s.plane.yaw * 180 / Math.PI) + 360) % 360)).padStart(3, '0')}`, this.w - 36, 38, 12, AMBER, 'right', '600', 1);
    this.text(`ALT ${Math.round(s.plane.radarAlt * 3.28084)} FT`, this.w - 36, 60, 12, AMBER, 'right', '600', 1);
    this.text(`SPD ${Math.round(s.plane.knots)} KT`, this.w - 36, 82, 12, AMBER, 'right', '600', 1);
    this.text('SABLE FIELD 121.5', this.w - 340, 82, 11, DIM, 'left', '600', 1);
  }

  // ---- throttle, fuel, damage strips ------------------------------------------------------
  bars(s) {
    const c = this.ctx;
    const x = 26, y = 150, hgt = 250;
    this.panel(x, y, 74, hgt, 0.32);
    const bar = (bx, by, w2, h2, frac, color, label) => {
      c.fillStyle = 'rgba(255,255,255,0.10)';
      c.fillRect(bx, by, w2, h2);
      c.fillStyle = color;
      c.fillRect(bx, by + h2 * (1 - frac), w2, h2 * frac);
      // Glass highlight on bar
      c.fillStyle = 'rgba(255,255,255,0.06)';
      c.fillRect(bx, by + h2 * (1 - frac), w2, 2);
      this.text(label, bx + w2 / 2, by + h2 + 13, 9, DIM, 'center', '700', 0.4);
    };
    bar(x + 12, y + 16, 12, hgt - 48, s.plane.throttle, AMBER, 'T');
    bar(x + 31, y + 16, 12, hgt - 48, s.plane.fuel, GREEN, 'F');
    bar(x + 50, y + 16, 10, hgt - 48, s.plane.damage, RED, 'D');
    this.text('POWER', x + 37, y + 6, 9, DIM, 'center', '600', 1.4);
  }

  warnings(s) {
    const p = s.plane;
    const msgs = [];
    if (p.stall > 0.35) msgs.push(['STALL', RED]);
    if (p.radarAlt < 90 && p.verticalSpeed < -18) msgs.push(['PULL UP', RED]);
    if (p.damage > 0.7) msgs.push(['AIRFRAME DAMAGE', RED]);
    if (p.fuel < 0.15) msgs.push(['FUEL LOW', AMBER]);
    if (p.speed > 260) msgs.push(['OVERSPEED', AMBER]);
    if (!msgs.length) return;
    const y = this.h / 2 + 96;
    for (let i = 0; i < msgs.length; i++) {
      const blink = Math.sin(s.time * 8) > -0.2;
      if (!blink && msgs[i][1] === RED) continue;
      this.text(msgs[i][0], this.w / 2, y + i * 22, 15, msgs[i][1], 'center', '700', 3);
    }
  }

  toast(s) {
    if (s.mission.messageTimer <= 0) return;
    const a = clamp(s.mission.messageTimer, 0, 1);
    this.ctx.globalAlpha = a;
    this.panel(this.w / 2 - 210, 128, 420, 40, 0.55);
    this.text(s.mission.message, this.w / 2, 148, 15, GREEN, 'center', '700', 2.2);
    this.ctx.globalAlpha = 1;
  }
}

// The title card and the mission select, drawn over a live camera view.
export function drawTitle(ctx, state) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.save();
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(4,8,12,0.72)');
  g.addColorStop(0.55, 'rgba(4,8,12,0.28)');
  g.addColorStop(1, 'rgba(4,8,12,0.82)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffb347';
  ctx.font = '700 62px ui-monospace, "DejaVu Sans Mono", monospace';
  ctx.fillText('KESTREL RIDGE', w / 2, 132);
  ctx.fillStyle = 'rgba(255,179,71,0.75)';
  ctx.font = '500 15px ui-monospace, "DejaVu Sans Mono", monospace';
  ctx.fillText('SABLE COAST  ·  SORTIE BRIEFING  ·  0620 LOCAL', w / 2, 176);

  const items = state.menuItems;
  for (let i = 0; i < items.length; i++) {
    const y = 250 + i * 56;
    const sel = i === state.menuIndex;
    if (sel) {
      ctx.fillStyle = 'rgba(255,179,71,0.12)';
      ctx.fillRect(w / 2 - 330, y - 22, 660, 44);
      ctx.strokeStyle = 'rgba(255,179,71,0.6)';
      ctx.lineWidth = 1;
      ctx.strokeRect(w / 2 - 330.5, y - 22.5, 661, 45);
    }
    ctx.fillStyle = sel ? '#ffd7a0' : 'rgba(230,236,230,0.72)';
    ctx.font = `${sel ? 700 : 500} 20px ui-monospace, "DejaVu Sans Mono", monospace`;
    ctx.fillText(items[i].name, w / 2, y - 4);
    ctx.fillStyle = sel ? 'rgba(255,215,160,0.8)' : 'rgba(180,190,185,0.55)';
    ctx.font = '400 13px ui-monospace, "DejaVu Sans Mono", monospace';
    ctx.fillText(items[i].brief, w / 2, y + 15);
  }

  ctx.fillStyle = 'rgba(200,210,205,0.62)';
  ctx.font = '400 13px ui-monospace, "DejaVu Sans Mono", monospace';
  ctx.fillText('W / S  THROTTLE      ↑ ↓  PITCH      ← →  ROLL      A / D  RUDDER', w / 2, h - 92);
  ctx.fillText('SPACE / MOUSE  CANNON      C  VIEW      G  GEAR      P  PAUSE      R  RESTART', w / 2, h - 68);
  ctx.fillStyle = 'rgba(255,179,71,0.85)';
  ctx.fillText('↑ ↓  SELECT      ENTER  LAUNCH', w / 2, h - 34);
  ctx.restore();
}

// The end card: what the sortie became.
export function drawEnd(ctx, state, plane, mission) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.save();
  ctx.fillStyle = 'rgba(4,8,12,0.55)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const won = mission.complete && !plane.crashed;
  ctx.fillStyle = won ? '#7ef0b0' : '#ff5a4d';
  ctx.font = '700 46px ui-monospace, "DejaVu Sans Mono", monospace';
  ctx.fillText(plane.crashed ? 'AIRFRAME LOST' : won ? 'SORTIE COMPLETE' : 'SORTIE FAILED', w / 2, h / 2 - 70);
  ctx.fillStyle = 'rgba(235,240,235,0.85)';
  ctx.font = '400 17px ui-monospace, "DejaVu Sans Mono", monospace';
  const reason = plane.crashed ? state.crashReason ?? 'terrain impact' : won ? 'Recovered to Sable Field, runway 09' : 'The clock ran out before the course did';
  ctx.fillText(reason, w / 2, h / 2 - 20);
  ctx.fillStyle = '#ffb347';
  ctx.font = '600 20px ui-monospace, "DejaVu Sans Mono", monospace';
  ctx.fillText(`SCORE ${mission.score}`, w / 2, h / 2 + 26);
  ctx.fillStyle = 'rgba(200,210,205,0.7)';
  ctx.font = '400 14px ui-monospace, "DejaVu Sans Mono", monospace';
  ctx.fillText('R  FLY AGAIN      ESC  BRIEFING', w / 2, h / 2 + 84);
  ctx.restore();
}
