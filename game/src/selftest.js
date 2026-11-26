// A headless self-test: fly the flight model and the mission logic through a takeoff, a cruise, a
// turn, a landing and a strike, and report what happened. Open game/index.html?test=1 and read the
// console; nothing here runs in the game loop.

export function runSelfTest(game) {
  const log = [];
  const snap = (tag) => {
    const f = game.flight;
    log.push({
      tag,
      t: +game.time.toFixed(1),
      kt: Math.round(f.knots),
      altFt: Math.round(f.radarAlt * 3.28084),
      fuel: +f.fuel.toFixed(2),
      gate: game.mission?.activeGate ?? -1,
      state: game.state,
      ground: f.onGround,
      crashed: f.crashed,
      landed: f.landed,
      reason: game.crashReason,
    });
  };

  // 1. Takeoff run, rotate, climb out; then hold full power for half a minute.
  game.keys.clear();
  game.start('patrol');
  game.keys.add('KeyW');
  game.keys.add('ArrowUp');
  for (let i = 0; i < 60 * 20; i++) game.update(1 / 60);
  snap('climb-out');
  game.keys.delete('ArrowUp');
  for (let i = 0; i < 60 * 30; i++) game.update(1 / 60);
  snap('cruise');

  // 2. A hard right turn for four seconds: bank should turn it and it should not hit the ground.
  game.keys.add('ArrowRight');
  for (let i = 0; i < 60 * 4; i++) game.update(1 / 60);
  game.keys.delete('ArrowRight');
  snap('turn');

  // 3. Final approach and landing on runway 09 from half a kilometre out.
  game.keys.clear();
  game.start('patrol');
  const f = game.flight;
  f.pos = [-1000, 46 + 18, 980];
  f.yaw = Math.PI / 2;
  f.pitch = -0.02;
  f.roll = 0;
  f.speed = 70;
  f.onGround = false;
  f.airborne = true;
  f.throttle = 0;
  f.thrust = 0;
  game.camera.primed = false;
  for (let i = 0; i < 60 * 90 && game.state === 'flying'; i++) {
    game.update(1 / 60);
    if (i % 60 === 0) log.push({ tag: 'approach', t: +game.time.toFixed(1), x: Math.round(f.pos[0]), altFt: +(f.radarAlt * 3.28084).toFixed(1), kt: Math.round(f.knots), vs: Math.round(f.verticalSpeed), pitch: +f.pitch.toFixed(3) });
  }
  snap('landing');

  // 4. Beacon strike: line up on the first beacon and fire.
  game.keys.clear();
  game.start('strike');
  const b = game.mission.beacons[0];
  const g = game.flight;
  g.pos = [b.pos[0] - 500, b.ground + 45, b.pos[2]];
  g.yaw = Math.PI / 2;
  g.pitch = 0;
  g.roll = 0;
  g.speed = 120;
  g.onGround = false;
  g.airborne = true;
  for (let i = 0; i < 4; i++) game.mission.fire(g, game);
  snap('strike');
  log.push({ tag: 'strike-hits', hits: game.mission.hits, alive: game.mission.beacons.filter((x) => x.alive).length });

  // 5. Fly through the first rift gate and check the mission credits it.
  game.keys.clear();
  game.start('canyon');
  const g0 = game.mission.scene.gates[0];
  const p0 = game.flight;
  p0.pos = [g0.pos[0] - g0.dir[0] * 90, g0.pos[1], g0.pos[2] - g0.dir[2] * 90];
  p0.yaw = Math.atan2(g0.dir[0], g0.dir[2]);
  p0.pitch = 0;
  p0.roll = 0;
  p0.speed = 120;
  p0.onGround = false;
  p0.airborne = true;
  p0.throttle = 0.7;
  p0.thrust = 0.7;
  for (let i = 0; i < 120; i++) game.update(1 / 60);
  log.push({ tag: 'gate-pass', activeGate: game.mission.activeGate, score: game.mission.score });

  const bad = log.filter((l) => l.kt !== undefined && (Number.isNaN(l.kt) || Number.isNaN(l.altFt)));
  console.log('[selftest]', JSON.stringify(log));
  console.log('[selftest] result', bad.length ? 'FAIL' : 'OK');
  return log;
}
