// Every tuning number, colour and car spec in one place. The world is measured in
// metres; the renderer scales world metres to screen pixels, so no rule here
// depends on the window size. The simulation runs at a fixed 60 steps a second.

export const STEP = 1 / 60;

/** The world the circuit sits in, in metres. */
export const WORLD = { width: 2400, height: 1700 };

/** Road half-width in metres; past this plus the kerb a car is off-track. */
export const ROAD_HALF = 17;
export const KERB = 2.2;

/** Laps in a race, and how many cars share the grid (the player plus rivals). */
export const RACE_LAPS = 3;
export const FIELD_SIZE = 6;

/** Car physics: speeds in m/s, accelerations in m/s^2, angles in radians. */
export const CAR = {
  length: 4.6,
  width: 2.1,
  radius: 2.3, // collision circle
  topSpeed: 62, // ~223 km/h on the straight
  reverseTop: 12,
  accel: 30,
  brake: 42,
  drag: 0.35, // quadratic-ish rolling drag coefficient
  grip: 9.5, // how fast sideways velocity bleeds off on tarmac
  gripDrift: 2.4, // ... while the handbrake is held
  steerRate: 2.6, // rad/s at full lock, scaled by speed
  offTrackTop: 24,
  offTrackDrag: 1.6,
};

/** AI drivers: skill spreads top speed and braking points so the field mixes. */
export const AI = {
  lookAhead: 26, // metres ahead the driver aims at
  brakeLook: 90, // metres ahead scanned for the next corner's target speed
  latAccel: 30, // lateral acceleration budget for corner target speeds
  rubberBand: 0.00012, // top-speed scale per metre of gap to the player
  rubberMin: 0.94,
  rubberMax: 1.06,
};

/** Countdown: three lights, then green. Seconds per light. */
export const COUNTDOWN = { lightSeconds: 0.8, goHold: 0.9 };

export const PALETTE = {
  backdrop: '#0d1f16',
  grass: '#2e7d46',
  grassDark: '#276b3c',
  runoff: '#c9b48a',
  asphalt: '#3c4148',
  asphaltEdge: '#e8e8e8',
  kerbRed: '#d64541',
  kerbWhite: '#f2f2f2',
  panel: 'rgba(10, 18, 14, 0.88)',
  panelEdge: '#7fd08f',
  text: '#f4f7f2',
  muted: '#b9c9ba',
  accent: '#ffd34d',
  danger: '#ff6b5e',
  good: '#7fe08a',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/**
 * The six entrants. `body` picks a silhouette (0 sleek, 1 boxy, 2 wedge) so cars
 * are told apart by shape as well as colour. The player is always first.
 */
export const DRIVERS = [
  { name: 'YOU', color: '#ffd34d', trim: '#8a6d1f', body: 0, number: 7, skill: 1.0, aggression: 0.5 },
  { name: 'MIRA', color: '#e5534b', trim: '#7d2a24', body: 2, number: 3, skill: 0.985, aggression: 0.8 },
  { name: 'OTTO', color: '#4fc3f7', trim: '#1f5f7d', body: 1, number: 11, skill: 0.975, aggression: 0.4 },
  { name: 'ZARA', color: '#b388ff', trim: '#5a3d99', body: 0, number: 22, skill: 0.99, aggression: 0.65 },
  { name: 'KENJI', color: '#7fe08a', trim: '#2f7d3a', body: 2, number: 5, skill: 0.965, aggression: 0.55 },
  { name: 'LOLA', color: '#ff9f43', trim: '#8a5416', body: 1, number: 9, skill: 0.955, aggression: 0.35 },
];

/** Where the best finish is kept between visits (this browser only). */
export const BEST_KEY = 'lagoon-loop.best';
