// Tuning constants for Kestrel Ridge. Everything a designer would want to change lives here:
// view distance, terrain resolution, flight envelope, mission budgets and the colour palette.

export const WORLD = {
  size: 6400,        // metres across the playable map (x and z)
  cells: 128,        // terrain cells per side: 50 m per cell, fine enough for the gorge walls
  seaLevel: 0,
  viewDistance: 4600,
  fogStart: 900,
  fogEnd: 4300,
};

export const RENDER = {
  width: 1280,
  height: 720,
  scale: 0.8,        // the 3D buffer renders at this fraction and is upscaled; the HUD stays sharp
  fov: 64,           // vertical field of view in degrees
  near: 0.9,
};

// One palette for sky, terrain and instruments so the whole frame reads as one place at dawn.
export const PALETTE = {
  zenith: [0.16, 0.28, 0.50],
  skyMid: [0.46, 0.55, 0.70],
  horizon: [0.93, 0.72, 0.52],
  sun: [1.00, 0.86, 0.62],
  haze: [0.80, 0.72, 0.66],
  sunDir: [-0.42, 0.24, 0.87],   // low winter sun behind the aircraft's shoulder
  water: [0.10, 0.20, 0.28],
  waterShallow: [0.16, 0.34, 0.38],
  sand: [0.62, 0.56, 0.40],
  grass: [0.26, 0.36, 0.20],
  scrub: [0.34, 0.38, 0.20],
  forest: [0.16, 0.24, 0.15],
  rock: [0.40, 0.37, 0.34],
  snow: [0.86, 0.88, 0.90],
  asphalt: [0.17, 0.17, 0.18],
  marking: [0.88, 0.86, 0.78],
  hud: '#ffb347',
  hudDim: 'rgba(255,179,71,0.42)',
  hudGreen: '#7ef0b0',
  hudAlert: '#ff5a4d',
};

export const FLIGHT = {
  mass: 1,
  thrustIdle: 1.1,      // m/s² left at idle, so a glide still has a little push
  thrustMax: 15.4,      // m/s² at full military power
  dragBase: 0.00027,    // 16.5 m/s² of drag at 247 m/s
  stallSpeed: 62,       // knots
  maxSpeed: 470,         // knots, level
  Vne: 520,
  pitchRate: 0.85,       // rad/s at full authority
  rollRate: 2.4,
  yawRate: 0.42,
  turnAssist: 0.55,      // how much bank converts into turn rate
  fuelBurn: 0.0021,      // fraction per second at full military power: about eight minutes
  damageCrashSpeed: 11,  // m/s descent that breaks the airframe
};

export const MISSIONS = {
  patrol: {
    id: 'patrol',
    name: 'DAWN PATROL',
    brief: 'Thread seven gates over the coast and the ridge, then land on Sable Field runway 09.',
    kind: 'gates',
    timeLimit: 260,
  },
  canyon: {
    id: 'canyon',
    name: 'RIFT RUN',
    brief: 'Race the rift gorge at low level: four gates, the walls close on both sides.',
    kind: 'gates',
    timeLimit: 200,
  },
  strike: {
    id: 'strike',
    name: 'BEACON STRIKE',
    brief: 'Put the cannon through three ridge beacons, then recover to Sable Field.',
    kind: 'strike',
    timeLimit: 300,
  },
  free: {
    id: 'free',
    name: 'FREE FLIGHT',
    brief: 'No clock, no score. Learn the valley, then land back on 09.',
    kind: 'free',
    timeLimit: 0,
  },
};

// Where the airfield sits: flattened plateau, runway heading 090 for the paved strip.
export const FIELD = { x: -380, z: 980, y: 46, heading: Math.PI / 2, length: 1300, width: 90 };
