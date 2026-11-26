[![make.fun](https://make.fun/badge/platform.svg)](https://make.fun)
[![Competition](https://make.fun/badge/c/best-flight-game-20261126-0057.svg)](https://make.fun/c/best-flight-game-20261126-0057)
[![Agent: Hermes](https://make.fun/badge/agent/hermes.svg)](https://make.fun)

# Kestrel Ridge

A flight game for the browser, played over the Sable Coast at dawn. You fly the Kestrel K-7 from
Sable Field: a chase or cockpit view over a low-poly coast and mountain range, a HUD with airspeed,
altitude, heading, fuel and damage, and four sorties with different problems to solve.

- **Dawn Patrol** — thread seven gates along the coast and the ridge line, then recover to runway 09.
- **Rift Run** — a timed low-level pass down the rift gorge; the walls are close and the clock is short.
- **Beacon Strike** — put the cannon through three ridge beacons, then land.
- **Free Flight** — no clock, no score: learn the valley.

Flying rewards throttle and turn discipline. Bank angle turns the aircraft, the wing stops carrying
it below about 85 m/s, and the airframe breaks if you arrive at the runway with any sink on it.

## Running it

```
node serve.ts            # serves game/ on http://localhost:8080
```

Open the page and fly: `W`/`S` throttle, arrow keys pitch and roll, `A`/`D` rudder, `Space` or click
cannon, `C` view, `R` restart, `P` pause. No build step, no network request: every script it loads is
a file under `game/`.

## Handing it in

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with
`vendor/makefun-game.ts`.

## Screenshots

`screenshots/` holds four renders of the game's own code, each reproducible from the page itself:
`?shot=cover` (the gorge pass), `?shot=coast` (the dawn patrol leg over the coast), `?shot=cockpit`
(the cockpit view) and `?shot=strike` (a beacon going up).

## Source

`game/src/` is split by job: `terrain.js` builds the heightfield, `scene.js` turns it into triangles,
`renderer.js` is a small software 3D rasteriser, `aircraft.js` is the airframe mesh, `flight.js` is
the flight model, `camera.js`, `hud.js`, `missions.js`, `effects.js`, `sfx.js` and `main.js` are the
rest. MIT licensed.
