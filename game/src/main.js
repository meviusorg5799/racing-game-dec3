// Boot and the one loop: input is read every frame, the race advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. Screens: title, race (grid -> countdown -> racing ->
// finished), paused. Sounds follow race events.
//
// Query switches (all optional):
//   ?seed=N            fixes the race (AI lines, particle jitter)
//   ?shot=title|race|drift|finish   stages that scene for a screenshot
//   ?auto=1            the AI controller drives the player car (demo mode)
//   ?fast=N            runs N simulation steps per rendered step (testing)
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createRace, EVENT_FINISH, EVENT_GO, EVENT_LAP, EVENT_LIGHT, EVENT_SCRAPE, PHASE_RACING } from './race.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_FINISH, SCREEN_PAUSED, SCREEN_RACE, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';
import { carSpeeds } from './car.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const autoPlayer = params.get('auto') === '1';
const fast = Math.max(1, Math.min(60, Number.parseInt(params.get('fast') ?? '1', 10) || 1));
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const race = createRace(createRandom(seed));
const renderer = createRenderer(canvas, race.track);
const audio = createAudio();

// Exposed for automated play-testing (read-only by convention).
window.__game = race.state;

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best finish then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, race);
  let painted = 0;
  function paint() {
    renderer.draw(race.state, scene.screen, { best: scene.best, muted: false });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    race.reset();
    accumulator = 0;
    screen = SCREEN_RACE;
    audio.unlock();
    announce('On the grid. Watch the lights.');
  }

  function finishRace() {
    screen = SCREEN_FINISH;
    const place = race.state.playerPosition;
    if (best === 0 || place < best) {
      best = place;
      saveBest(best);
    }
    audio.fanfare();
    announce(`Finished in position ${place}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    const click = input.takeClick();
    const clicked = click ? renderer.hitTest(click.x, click.y) : null;
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (screen === SCREEN_TITLE && (actions & ACTION_CONFIRM || clicked === 'start')) startRace();
    else if (screen === SCREEN_FINISH && (actions & ACTION_CONFIRM || clicked === 'again')) startRace();
    else if (screen === SCREEN_RACE && actions & ACTION_PAUSE) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (screen === SCREEN_PAUSED && (actions & (ACTION_PAUSE | ACTION_CONFIRM) || clicked === 'resume')) {
      screen = SCREEN_RACE;
      announce('Racing.');
    }
    if (click) audio.unlock();
  }

  /** Mouse-steer assist: hold the button and the car turns toward the pointer. */
  function playerControl() {
    const control = input.control();
    const pointer = input.pointer();
    if (pointer && pointer.down && !input.keysActive()) {
      const player = race.state.cars[0];
      const scale = window.innerWidth / 185;
      const camX = player.x + Math.cos(player.angle) * 14;
      const camY = player.y + Math.sin(player.angle) * 14;
      const wx = camX + (pointer.x - window.innerWidth / 2) / scale;
      const wy = camY + (pointer.y - window.innerHeight / 2) / scale;
      let diff = Math.atan2(wy - player.y, wx - player.x) - player.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      control.steer = Math.max(-1, Math.min(1, diff * 2.2));
      control.throttle = 1;
    }
    return control;
  }

  function step() {
    const events = race.step(STEP, playerControl(), autoPlayer);
    if (events & EVENT_LIGHT) audio.light();
    if (events & EVENT_GO) {
      audio.go();
      announce('Green light. Racing!');
    }
    if (events & EVENT_LAP) {
      audio.lap();
      const p = race.state.cars[0];
      announce(p.finished ? 'Race finished.' : `Lap ${p.lap}. Position ${race.state.playerPosition}.`);
    }
    if (events & EVENT_SCRAPE) audio.scrape(race.state.scrapeStrength);
    if (events & EVENT_FINISH) finishRace();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_RACE) {
      while (accumulator >= STEP) {
        for (let i = 0; i < fast; i += 1) step();
        accumulator -= STEP;
        if (screen !== SCREEN_RACE) break;
      }
    } else {
      accumulator = 0;
    }
    const player = race.state.cars[0];
    const { forward } = carSpeeds(player);
    audio.engine(Math.min(1, Math.abs(forward) / 62), race.state.phase === PHASE_RACING && screen === SCREEN_RACE);
    renderer.draw(race.state, screen, { best, muted: audio.isMuted() });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_RACE && race.state.phase === PHASE_RACING) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Lagoon Loop Grand Prix. Press Enter or click Start Race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
