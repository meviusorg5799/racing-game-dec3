// The Lagoon Loop circuit: one closed centreline through hand-placed control
// points (a long pit straight, a fast sweeper, a tight hairpin, an S-chicane and
// a final kink), smoothed with a closed Catmull-Rom spline and sampled every
// couple of metres. Everything that needs track geometry — off-track checks,
// AI aiming, lap progress, the minimap — asks this module. No drawing here;
// the renderer paints what this module describes.
import { ROAD_HALF, WORLD } from './config.js';

/**
 * Control points of the circuit, in metres, counter-clockwise from the start
 * line on the bottom straight. The shape is the track's identity: a paperclip
 * with a bite taken out of the top by the chicane.
 */
const CONTROL = [
  [904, 1067], [1086, 1078], [1276, 1070], [1447, 1032], // pit straight -> Turn 1
  [1534, 937], [1550, 816], [1496, 725], // fast right-hand sweeper up the east side
  [1527, 641], [1436, 599], [1337, 626], // the hairpin (tight, slow)
  [1268, 690], [1192, 652], [1120, 702], // S-chicane across the north
  [1033, 656], [926, 641], [858, 725], // north-west sweeper
  [869, 850], [835, 956], [869, 1032], // west side down, final kink onto the straight
];

/** Samples per control segment; ~19 segments x 28 = 532 samples around the lap. */
const SAMPLES_PER_SEGMENT = 28;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/**
 * Build the sampled centreline. Each sample: x, y, tangent (tx, ty), normal
 * (nx, ny), cumulative distance s, and curvature (1/radius, signed).
 */
export function buildTrack() {
  const n = CONTROL.length;
  const pts = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SEGMENT; j += 1) {
      pts.push(catmullRom(p0, p1, p2, p3, j / SAMPLES_PER_SEGMENT));
    }
  }
  const count = pts.length;
  const samples = new Array(count);
  let length = 0;
  for (let i = 0; i < count; i += 1) {
    const [x, y] = pts[i];
    const [nx2, ny2] = pts[(i + 1) % count];
    const [px, py] = pts[(i - 1 + count) % count];
    let tx = nx2 - px;
    let ty = ny2 - py;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    if (i > 0) length += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
    samples[i] = { x, y, tx, ty, nx: -ty, ny: tx, s: length, curvature: 0 };
  }
  length += Math.hypot(pts[0][0] - pts[count - 1][0], pts[0][1] - pts[count - 1][1]);
  // Curvature from the turn of the tangent over a short window (signed).
  const W = 4;
  for (let i = 0; i < count; i += 1) {
    const a = samples[(i - W + count) % count];
    const b = samples[(i + W) % count];
    const cross = a.tx * b.ty - a.ty * b.tx;
    const dot = a.tx * b.tx + a.ty * b.ty;
    const angle = Math.atan2(cross, dot);
    const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    samples[i].curvature = angle / dist;
  }
  return { samples, count, length, width: WORLD.width, height: WORLD.height };
}

/** The sample `distance` metres ahead of sample `index` (wrapping). */
export function sampleAhead(track, index, distance) {
  const step = track.length / track.count;
  const ahead = Math.round(distance / step);
  return track.samples[((index + ahead) % track.count + track.count) % track.count];
}

/** Index of the sample `distance` metres ahead of `index` (wrapping). */
export function indexAhead(track, index, distance) {
  const step = track.length / track.count;
  const ahead = Math.round(distance / step);
  return ((index + ahead) % track.count + track.count) % track.count;
}

/**
 * Nearest centreline sample to (x, y), searching a window around `hint` first
 * (cars move a few metres a step) and falling back to a full scan. Returns
 * { index, distance, lateral } where lateral is the signed offset from the
 * centreline (positive = left of travel direction).
 */
export function nearestSample(track, x, y, hint) {
  const { samples, count } = track;
  let best = hint >= 0 ? hint : 0;
  let bestD = Infinity;
  const scan = (from, to) => {
    for (let k = from; k <= to; k += 1) {
      const i = ((k % count) + count) % count;
      const dx = x - samples[i].x;
      const dy = y - samples[i].y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  };
  if (hint >= 0) {
    scan(hint - 30, hint + 30);
    // If the window edge won, the car may have teleported: rescan everything.
    if (bestD > 60 * 60) scan(0, count - 1);
  } else {
    scan(0, count - 1);
  }
  const s = samples[best];
  const lateral = (x - s.x) * s.nx + (y - s.y) * s.ny;
  return { index: best, distance: Math.sqrt(bestD), lateral };
}

/** True when (x, y) is on the tarmac (within the road plus a kerb's grace). */
export function isOnRoad(track, x, y, hint) {
  return nearestSample(track, x, y, hint).distance <= ROAD_HALF + 1.5;
}

/**
 * The grid slot for position `slot` (0 = pole): two columns behind the start
 * line (sample 0), staggered so no two cars share a metre of road.
 */
export function gridSlot(track, slot) {
  const row = Math.floor(slot / 2);
  const col = slot % 2 === 0 ? -1 : 1;
  const back = 16 + row * 15;
  const index = indexAhead(track, 0, -back);
  const s = track.samples[index];
  const lateral = col * (ROAD_HALF * 0.45);
  return {
    x: s.x + s.nx * lateral,
    y: s.y + s.ny * lateral,
    angle: Math.atan2(s.ty, s.tx),
    index,
  };
}

/** Start-line sample index (the line is drawn across the road at sample 0). */
export const START_INDEX = 0;
