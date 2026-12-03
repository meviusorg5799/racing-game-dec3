// The screenshot scenes behind ?shot=title|race|drift|finish. Each one plays
// the real rules forward from a fresh race with the AI controller driving the
// player car too, so the frame is what a real race looks like and the same
// seed always gives the same frame. No scene fakes its state.
import { STEP } from './config.js';
import { SCREEN_FINISH, SCREEN_RACE, SCREEN_TITLE } from './render.js';

const IDLE = { throttle: 0, steer: 0, handbrake: false };

function runSeconds(race, seconds, autoPlayer = true) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) race.step(STEP, IDLE, autoPlayer);
}

/**
 * Set `race` to the named scene and return the screen to draw over it.
 * - title: cars on the grid, whole-circuit title backdrop.
 * - race: ~38 s in — mid-pack fight on lap 1 with the field around the player.
 * - drift: run until the player is sliding through a corner with marks down.
 * - finish: run the whole race (capped) to the standings screen.
 */
export function stageShot(name, race) {
  race.reset();
  if (name === 'title') {
    runSeconds(race, 0.5);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'drift') {
    // Warm up with the AI at the wheel, then throw the car into a handbrake
    // slide at the next corner (real physics, real tyre marks) and stop the
    // clock mid-slide. Falls back to a plain late-race frame if no slide forms.
    runSeconds(race, 26);
    const track = race.track;
    for (let i = 0; i < 90 / STEP; i += 1) {
      const p = race.state.cars[0];
      const ahead = track.samples[(p.sampleIndex + 10) % track.count];
      const turning = Math.abs(ahead.curvature) > 0.012 && Math.hypot(p.vx, p.vy) > 20;
      if (turning) {
        const steer = (ahead.curvature > 0 ? 1 : -1) * 0.7;
        for (let k = 0; k < 1.6 / STEP; k += 1) {
          race.step(STEP, { throttle: 0.85, steer, handbrake: true }, false);
          if (p.drifting && p.marks.length > 12) break;
        }
        break;
      }
      race.step(STEP, IDLE, true);
    }
    return { screen: SCREEN_RACE, best: 0 };
  }
  if (name === 'finish') {
    for (let i = 0; i < 420 / STEP && race.state.phase !== 'finished'; i += 1) {
      race.step(STEP, IDLE, true);
    }
    runSeconds(race, 1.5);
    return { screen: SCREEN_FINISH, best: race.state.playerPosition };
  }
  // race (the cover): just after the green light, the whole field still
  // together at speed near the chequered start line. Staged by condition so
  // the frame is a launch, not a pile-up, whatever the seed.
  for (let i = 0; i < 40 / STEP; i += 1) {
    race.step(STEP, IDLE, true);
    const p = race.state.cars[0];
    if (race.state.raceTime > 1.7 && Math.hypot(p.vx, p.vy) > 26) break;
  }
  return { screen: SCREEN_RACE, best: 0 };
}
