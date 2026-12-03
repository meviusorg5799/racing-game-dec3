// One car's physics: a bicycle-flavoured arcade model. The car has a heading
// and a velocity; the throttle pushes along the heading, steering turns the
// heading (more at speed, less when crawling), and grip bleeds off the sideways
// part of the velocity so the car mostly goes where it points. Hold the
// handbrake and grip drops: the velocity keeps its old direction while the
// nose swings round — a drift, with tyre marks and smoke left behind.
// Off the tarmac the car drags hard and its top speed falls away.
import { CAR } from './config.js';

/** A fresh car at a grid slot. `spec` is its DRIVERS entry. */
export function createCar(spec, slot, isPlayer) {
  return {
    spec,
    isPlayer,
    x: slot.x,
    y: slot.y,
    angle: slot.angle,
    vx: 0,
    vy: 0,
    steer: 0, // -1..1, smoothed toward the driver's input
    sampleIndex: slot.index,
    progress: 0, // metres of race distance covered (unwrapped, grows past laps)
    lastS: 0, // centreline distance at the previous step, for lap unwrapping
    lap: 1,
    lapTime: 0,
    lastLap: 0,
    bestLap: 0,
    finished: false,
    finishTime: 0,
    offTrack: false,
    drifting: false,
    slip: 0, // sideways speed, for marks and sound
    // Tyre marks: a ring of short segments the renderer fades out.
    marks: [],
    markTimer: 0,
  };
}

/** Speed along the heading (m/s, negative in reverse) and total speed. */
export function carSpeeds(car) {
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const forward = car.vx * fx + car.vy * fy;
  const lateral = -car.vx * fy + car.vy * fx;
  return { forward, lateral, total: Math.hypot(car.vx, car.vy) };
}

/**
 * Advance one car by dt. `control` is { throttle -1..1, steer -1..1, handbrake }.
 * `onRoad` comes from the track query. Mutates the car; returns nothing.
 */
export function stepCar(car, control, onRoad, dt) {
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  let forward = car.vx * fx + car.vy * fy;

  // Steering eases toward the input so taps are not twitchy.
  car.steer += (control.steer - car.steer) * Math.min(1, dt * 10);

  // Throttle / brake / reverse accelerate along the heading.
  const topSpeed = onRoad ? CAR.topSpeed * car.spec.skill : CAR.offTrackTop;
  let accel = 0;
  if (control.throttle > 0) {
    accel = CAR.accel * control.throttle * Math.max(0, 1 - forward / (topSpeed * 1.15));
  } else if (control.throttle < 0) {
    accel = forward > 0.5 ? CAR.brake * control.throttle : CAR.accel * 0.6 * control.throttle;
  }
  car.vx += fx * accel * dt;
  car.vy += fy * accel * dt;
  if (control.handbrake) {
    car.vx -= car.vx * 1.1 * dt;
    car.vy -= car.vy * 1.1 * dt;
  }

  // Drag: gentle quadratic on tarmac, heavy on grass, plus rolling resistance.
  const speed = Math.hypot(car.vx, car.vy);
  const dragK = onRoad ? 0.0016 : 0.012;
  const dragScale = Math.max(0, 1 - (dragK * speed + 0.12) * dt);
  car.vx *= dragScale;
  car.vy *= dragScale;

  // Steering turns the car; authority grows with speed then eases off so the
  // car does not spin at top speed. The handbrake sharpens the turn.
  forward = car.vx * fx + car.vy * fy;
  const speedFactor = Math.min(1, Math.abs(forward) / 14) * (1 - Math.min(0.45, Math.abs(forward) / CAR.topSpeed * 0.45));
  const turnBoost = control.handbrake ? 1.25 : 1;
  car.angle += car.steer * CAR.steerRate * speedFactor * turnBoost * dt * (forward < 0 ? -1 : 1);

  // Grip: split the (unchanged) world velocity along the NEW heading and bleed
  // the sideways part. Turning therefore leaves the velocity pointing a little
  // wide of the nose — slip — which the handbrake lets grow into a drift.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  forward = car.vx * nfx + car.vy * nfy;
  let lateral = -car.vx * nfy + car.vy * nfx;
  const grip = control.handbrake ? CAR.gripDrift : CAR.grip;
  lateral -= lateral * Math.min(1, grip * dt);
  if (forward > topSpeed) forward = Math.max(topSpeed, forward - CAR.brake * 0.4 * dt);
  if (forward < -CAR.reverseTop) forward = -CAR.reverseTop;
  car.slip = Math.abs(lateral);
  car.drifting = car.slip > 4.5 && Math.abs(forward) > 8;

  car.vx = nfx * forward - nfy * lateral;
  car.vy = nfy * forward + nfx * lateral;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.offTrack = !onRoad;

  // Tyre marks while drifting or sliding hard on tarmac.
  car.markTimer -= dt;
  if ((car.drifting || car.slip > 7) && onRoad && car.markTimer <= 0) {
    car.markTimer = 0.03;
    const rx = car.x - nfx * CAR.length * 0.32;
    const ry = car.y - nfy * CAR.length * 0.32;
    car.marks.push({ x: rx - nfy * CAR.width * 0.42, y: ry + nfx * CAR.width * 0.42, angle: car.angle, life: 1 });
    car.marks.push({ x: rx + nfy * CAR.width * 0.42, y: ry - nfx * CAR.width * 0.42, angle: car.angle, life: 1 });
    if (car.marks.length > 240) car.marks.splice(0, car.marks.length - 240);
  }
  for (let i = car.marks.length - 1; i >= 0; i -= 1) {
    car.marks[i].life -= dt * 0.12;
    if (car.marks[i].life <= 0) car.marks.splice(i, 1);
  }
}

/**
 * Push two overlapping cars apart and trade a little speed: a scrape slows
 * both, a head-on shunt slows both a lot. Returns the impact strength (0 when
 * they do not touch) so the caller can play a scrape sound.
 */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const minDist = CAR.radius * 2 * 0.82;
  if (dist === 0 || dist >= minDist) return 0;
  const nx = dx / dist;
  const ny = dy / dist;
  const push = (minDist - dist) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const impulse = -rel * 0.55;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
    a.vx *= 0.94;
    a.vy *= 0.94;
    b.vx *= 0.94;
    b.vy *= 0.94;
    return Math.min(1, -rel / 18);
  }
  return 0.15;
}
