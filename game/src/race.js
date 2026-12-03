// The race itself: grid, countdown lights, laps, positions, finish order and
// the little particle puffs (grass dust, drift smoke, scrape sparks). Pure
// simulation — no drawing, no browser. step() advances one fixed step and
// returns event flags so the caller can play sounds and announce changes.
import { COUNTDOWN, DRIVERS, FIELD_SIZE, RACE_LAPS } from './config.js';
import { buildTrack, gridSlot, nearestSample } from './track.js';
import { createCar, stepCar, collideCars } from './car.js';
import { createDriverBrain, driveAI } from './ai.js';

export const PHASE_GRID = 'grid'; // cars on the grid, lights about to start
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_FINISHED = 'finished';

export const EVENT_LIGHT = 1; // a countdown light changed
export const EVENT_GO = 2; // green light
export const EVENT_LAP = 4; // the player crossed the line
export const EVENT_FINISH = 8; // the player finished the race
export const EVENT_SCRAPE = 16; // the player touched a rival

const MAX_PARTICLES = 220;

export function createRace(random) {
  const track = buildTrack();
  const state = {
    track,
    cars: [],
    brains: [],
    particles: [],
    phase: PHASE_GRID,
    phaseTime: 0,
    lights: 0, // 0..3 red lights lit; 4 = green
    raceTime: 0,
    playerFinishTime: 0,
    playerPosition: FIELD_SIZE,
    scrapeStrength: 0,
  };

  function reset() {
    state.cars = [];
    state.brains = [];
    state.particles = [];
    // The player starts at the back of the grid: places to win from lap one.
    const order = [5, 0, 1, 2, 3, 4]; // grid slot per DRIVERS index; player (0) -> slot 5
    for (let i = 0; i < FIELD_SIZE; i += 1) {
      const slot = gridSlot(track, order[i]);
      const car = createCar(DRIVERS[i], slot, i === 0);
      car.lastS = track.samples[slot.index].s;
      car.progress = -((track.length - car.lastS) % track.length);
      state.cars.push(car);
      state.brains.push(createDriverBrain(random));
    }
    state.phase = PHASE_GRID;
    state.phaseTime = 0;
    state.lights = 0;
    state.raceTime = 0;
    state.playerFinishTime = 0;
    state.playerPosition = FIELD_SIZE;
    state.scrapeStrength = 0;
    updatePositions();
  }

  function spawnParticle(x, y, vx, vy, life, size, kind) {
    if (state.particles.length >= MAX_PARTICLES) state.particles.shift();
    state.particles.push({ x, y, vx, vy, life, maxLife: life, size, kind });
  }

  /** Rank cars by race distance; finished cars keep their finish order. */
  function updatePositions() {
    const ranked = [...state.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    ranked.forEach((car, i) => {
      car.position = i + 1;
    });
    state.playerPosition = state.cars[0].position;
    state.standings = ranked;
  }

  /** Track a car's lap by unwrapping its centreline distance. */
  function trackProgress(car, dt) {
    const near = nearestSample(track, car.x, car.y, car.sampleIndex);
    car.sampleIndex = near.index;
    const s = track.samples[near.index].s;
    let delta = s - car.lastS;
    if (delta > track.length / 2) delta -= track.length;
    if (delta < -track.length / 2) delta += track.length;
    car.lastS = s;
    car.progress += delta;
    car.nearDistance = near.distance;

    if (!car.finished && (state.phase === PHASE_RACING || state.phase === PHASE_FINISHED)) {
      car.lapTime += dt;
      const lapNow = Math.floor(car.progress / track.length) + 1;
      if (lapNow > car.lap) {
        car.lastLap = car.lapTime;
        if (car.bestLap === 0 || car.lapTime < car.bestLap) car.bestLap = car.lapTime;
        car.lapTime = 0;
        car.lap = lapNow;
        if (car.lap > RACE_LAPS) {
          car.finished = true;
          car.finishTime = state.raceTime;
          car.lap = RACE_LAPS;
        }
        return true;
      }
    }
    return false;
  }

  /**
   * One fixed step. `playerControl` drives car 0 unless `autoPlayer` is set
   * (screenshot scenes / demo mode), in which case the AI controller does.
   */
  function step(dt, playerControl, autoPlayer) {
    let events = 0;
    state.phaseTime += dt;
    state.scrapeStrength = 0;

    if (state.phase === PHASE_GRID) {
      if (state.phaseTime > 1.2) {
        state.phase = PHASE_COUNTDOWN;
        state.phaseTime = 0;
      }
    } else if (state.phase === PHASE_COUNTDOWN) {
      const lit = Math.min(3, Math.floor(state.phaseTime / COUNTDOWN.lightSeconds) + 1);
      if (lit !== state.lights) {
        state.lights = lit;
        events |= EVENT_LIGHT;
      }
      if (state.phaseTime >= COUNTDOWN.lightSeconds * 3 + 0.4) {
        state.phase = PHASE_RACING;
        state.phaseTime = 0;
        state.lights = 4;
        events |= EVENT_GO;
      }
    }

    const racing = state.phase === PHASE_RACING || state.phase === PHASE_FINISHED;
    if (racing) state.raceTime += dt;

    const player = state.cars[0];
    for (let i = 0; i < state.cars.length; i += 1) {
      const car = state.cars[i];
      const near = nearestSample(track, car.x, car.y, car.sampleIndex);
      const onRoad = near.distance <= 18.5;
      let control = { throttle: 0, steer: 0, handbrake: false };
      if (racing && !car.finished) {
        if (i === 0 && !autoPlayer) control = playerControl;
        else {
          control = driveAI(car, state.brains[i], track, player.progress - car.progress, random, dt);
          // Traffic sense: ease off when a rival is right ahead, so the start
          // is a launch, not a pile-up. (The human player judges this alone.)
          const fx = Math.cos(car.angle);
          const fy = Math.sin(car.angle);
          for (const other of state.cars) {
            if (other === car) continue;
            const dx = other.x - car.x;
            const dy = other.y - car.y;
            const ahead = dx * fx + dy * fy;
            const side = Math.abs(-dx * fy + dy * fx);
            if (ahead > 0 && ahead < 9 && side < 2.6) {
              control.throttle = Math.min(control.throttle, 0.15);
              break;
            }
          }
        }
      } else if (car.finished) {
        // Finished cars cruise the racing line slowly so the track stays alive.
        control = driveAI(car, state.brains[i], track, 0, random, dt);
        control.throttle = Math.min(control.throttle, 0.2);
      }
      stepCar(car, control, onRoad, dt);

      // Particles: dust off-track, smoke while drifting.
      const speed = Math.hypot(car.vx, car.vy);
      if (racing && speed > 6 && random() < 0.5) {
        if (car.offTrack) {
          spawnParticle(car.x, car.y, (random() - 0.5) * 3, (random() - 0.5) * 3, 0.7, 1.7, 'dust');
        } else if (car.drifting) {
          spawnParticle(car.x, car.y, (random() - 0.5) * 2, (random() - 0.5) * 2, 0.9, 1.3, 'smoke');
        }
      }
    }

    // Car-to-car contact.
    for (let i = 0; i < state.cars.length; i += 1) {
      for (let j = i + 1; j < state.cars.length; j += 1) {
        const hit = collideCars(state.cars[i], state.cars[j]);
        if (hit > 0) {
          if (i === 0 || j === 0) {
            state.scrapeStrength = Math.max(state.scrapeStrength, hit);
            events |= EVENT_SCRAPE;
          }
          if (hit > 0.25) {
            const a = state.cars[i];
            const b = state.cars[j];
            spawnParticle((a.x + b.x) / 2, (a.y + b.y) / 2, (random() - 0.5) * 8, (random() - 0.5) * 8, 0.35, 1.2, 'spark');
          }
        }
      }
    }

    for (const car of state.cars) {
      const crossed = trackProgress(car, dt);
      if (crossed && car.isPlayer) {
        events |= EVENT_LAP;
        if (car.finished && state.phase === PHASE_RACING) {
          state.phase = PHASE_FINISHED;
          state.phaseTime = 0;
          state.playerFinishTime = state.raceTime;
          events |= EVENT_FINISH;
        }
      }
    }
    updatePositions();

    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    return events;
  }

  reset();
  return { state, reset, step, track };
}

/** Format seconds as m:ss.t for lap and race times. */
export function formatTime(seconds) {
  if (!seconds || seconds <= 0) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}
