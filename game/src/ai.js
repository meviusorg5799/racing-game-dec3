// The rival drivers. Each one aims at a point on the racing line a few metres
// ahead (offset sideways by a per-driver preference that wanders slowly, so
// cars take different lines and overtake), and picks a target speed from the
// tightest curvature in its braking zone — brake early for the hairpin, stay
// flat through the sweeper. A gentle rubber band (faster when behind the
// player, slower when ahead) keeps the field close for the whole race without
// ever teleporting anyone. The same controller drives the player car in the
// screenshot scenes and the ?auto=1 demo mode.
import { AI, CAR, ROAD_HALF } from './config.js';
import { indexAhead, sampleAhead } from './track.js';
import { carSpeeds } from './car.js';

/** Per-driver wandering line offset state, created once per race. */
export function createDriverBrain(random) {
  return {
    offset: (random() * 2 - 1) * ROAD_HALF * 0.4,
    offsetTarget: 0,
    retarget: 2 + random() * 4,
    wobble: random() * Math.PI * 2,
  };
}

/** Wrap an angle to [-PI, PI]. */
function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * The slowest corner target speed (m/s) in the next `AI.brakeLook` metres:
 * v = sqrt(latAccel / |curvature|) at the tightest point ahead. Braking early
 * is rewarded because the target already accounts for the corner.
 */
export function cornerTargetSpeed(track, index, topSpeed) {
  let target = topSpeed;
  const step = track.length / track.count;
  const steps = Math.ceil(AI.brakeLook / step);
  for (let k = 0; k < steps; k += 4) {
    const s = track.samples[(index + k) % track.count];
    const c = Math.abs(s.curvature);
    if (c > 0.001) {
      const v = Math.sqrt(AI.latAccel / c);
      // Corners further away allow a higher speed now (there is room to brake).
      const room = 1 + (k * step) / 160;
      if (v * room < target) target = v * room;
    }
  }
  return Math.max(9, Math.min(topSpeed, target));
}

/**
 * One step of driving for `car` on `track`. `gapToPlayer` is the player's
 * progress minus this car's (metres; positive = this car is behind).
 * Returns a control { throttle, steer, handbrake } for stepCar.
 */
export function driveAI(car, brain, track, gapToPlayer, random, dt) {
  brain.retarget -= dt;
  if (brain.retarget <= 0) {
    brain.retarget = 2.5 + random() * 4;
    brain.offsetTarget = (random() * 2 - 1) * ROAD_HALF * 0.5;
  }
  brain.offset += (brain.offsetTarget - brain.offset) * Math.min(1, dt * 0.5);
  brain.wobble += dt * 0.7;

  const { forward } = carSpeeds(car);
  const look = AI.lookAhead + Math.abs(forward) * 0.45;
  const aimIndex = indexAhead(track, car.sampleIndex, look);
  const aim = track.samples[aimIndex];
  const wobble = Math.sin(brain.wobble) * 1.6;
  const aimX = aim.x + aim.nx * (brain.offset + wobble);
  const aimY = aim.y + aim.ny * (brain.offset + wobble);

  const desired = Math.atan2(aimY - car.y, aimX - car.x);
  const diff = wrapAngle(desired - car.angle);
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  // Rubber band: scale this driver's ceiling by the gap to the player.
  const band = Math.max(AI.rubberMin, Math.min(AI.rubberMax, 1 + gapToPlayer * AI.rubberBand));
  const topSpeed = CAR.topSpeed * car.spec.skill * band;
  const target = cornerTargetSpeed(track, car.sampleIndex, topSpeed);

  let throttle;
  if (forward < target - 1.2) throttle = 1;
  else if (forward > target + 1.5) throttle = -1;
  else throttle = 0.25;

  // Aggressive drivers dab the handbrake into the tightest corners.
  const handbrake = car.spec.aggression > 0.55 && Math.abs(diff) > 0.42 && forward > 15 && target < 24;
  return { throttle, steer, handbrake };
}

/** A point on the centreline ahead, for the renderer's racing-line hint. */
export function racingLinePoint(track, index, distance) {
  return sampleAhead(track, index, distance);
}
