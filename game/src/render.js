// Drawing only: race state in, pixels out. The circuit (grass, kerbs, asphalt,
// chequered start line, trees, grandstand) is painted once onto an off-screen
// canvas at half scale; each frame blits the camera's window of it, then draws
// tyre marks, particles and cars, then the HUD in the screen corners — lap and
// position top-left, times top-centre, speed top-right, minimap bottom-left —
// so the interface never sits on the road. Screens: title (whole circuit),
// countdown lights, pause and the finish standings.
import { CAR, FONT, PALETTE, RACE_LAPS, ROAD_HALF } from './config.js';
import { createRandom } from './random.js';
import { nearestSample } from './track.js';
import { carSpeeds } from './car.js';
import { formatTime, PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACING } from './race.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_RACE = 'race';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FINISH = 'finish';

const PRE = 3; // off-screen track canvas scale (canvas px per world metre)
const VIEW_METRES = 185; // metres of world across the screen at 1280px wide

export function createRenderer(canvas, track) {
  const ctx = canvas.getContext('2d');
  let viewW = 1280;
  let viewH = 720;
  let dpr = 1;
  const buttons = []; // { id, x, y, w, h } in CSS pixels, rebuilt each frame

  // The circuit's bounding box (with margin): the pre-rendered track canvas,
  // the minimap and the title backdrop all frame the track itself, not the
  // whole grassy world.
  const bounds = (() => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const s of track.samples) {
      if (s.x < minX) minX = s.x;
      if (s.y < minY) minY = s.y;
      if (s.x > maxX) maxX = s.x;
      if (s.y > maxY) maxY = s.y;
    }
    const m = 110;
    return { minX: minX - m, minY: minY - m, width: maxX - minX + m * 2, height: maxY - minY + m * 2 };
  })();

  const trackCanvas = paintTrack(track);

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
  }

  /** Paint the whole circuit once: grass, runoff, kerbs, asphalt, line, props. */
  function paintTrack(tr) {
    const c = document.createElement('canvas');
    c.width = Math.round(bounds.width * PRE);
    c.height = Math.round(bounds.height * PRE);
    const g = c.getContext('2d');
    g.translate(-bounds.minX * PRE, -bounds.minY * PRE);
    const random = createRandom(20261203);
    g.fillStyle = PALETTE.grass;
    g.fillRect(bounds.minX * PRE, bounds.minY * PRE, bounds.width * PRE, bounds.height * PRE);
    // Mown patches for texture.
    for (let i = 0; i < 260; i += 1) {
      g.fillStyle = random() < 0.5 ? PALETTE.grassDark : '#359153';
      g.beginPath();
      g.ellipse(
        (bounds.minX + random() * bounds.width) * PRE,
        (bounds.minY + random() * bounds.height) * PRE,
        (25 + random() * 65) * PRE, (16 + random() * 40) * PRE, random() * 3, 0, Math.PI * 2,
      );
      g.fill();
    }
    const path = new Path2D();
    tr.samples.forEach((s, i) => {
      if (i === 0) path.moveTo(s.x * PRE, s.y * PRE);
      else path.lineTo(s.x * PRE, s.y * PRE);
    });
    path.closePath();
    const stroke = (widthM, color, dash) => {
      g.strokeStyle = color;
      g.lineWidth = widthM * PRE;
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.setLineDash(dash || []);
      g.stroke(path);
      g.setLineDash([]);
    };
    stroke((ROAD_HALF + 7) * 2, PALETTE.runoff); // sandy runoff
    stroke((ROAD_HALF + 2.2) * 2, PALETTE.kerbWhite); // kerb base
    stroke((ROAD_HALF + 2.2) * 2, PALETTE.kerbRed, [9 * PRE * 2, 9 * PRE * 2]); // kerb stripes
    stroke(ROAD_HALF * 2 + 0.7, PALETTE.asphaltEdge); // white edge lines
    stroke(ROAD_HALF * 2 - 0.7, PALETTE.asphalt); // tarmac
    stroke(0.5, 'rgba(255,255,255,0.35)', [7 * PRE, 9 * PRE]); // centre dashes

    // Start/finish chequer band across the road at sample 0.
    const s0 = tr.samples[0];
    g.save();
    g.translate(s0.x * PRE, s0.y * PRE);
    g.rotate(Math.atan2(s0.ty, s0.tx));
    const bandW = 5 * PRE;
    const half = ROAD_HALF * PRE;
    const cell = bandW / 2;
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < Math.floor((half * 2) / cell); col += 1) {
        g.fillStyle = (row + col) % 2 === 0 ? '#111' : '#fff';
        g.fillRect(-bandW / 2 + row * cell, -half + col * cell, cell, cell);
      }
    }
    // Grid boxes behind the line.
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 0.35 * PRE;
    for (let slot = 0; slot < 6; slot += 1) {
      const row = Math.floor(slot / 2);
      const col = slot % 2 === 0 ? -1 : 1;
      g.strokeRect(-(16 + row * 15) * PRE - 2.75 * PRE, col * ROAD_HALF * 0.45 * PRE - 1.3 * PRE, 5.5 * PRE, 2.6 * PRE);
    }
    g.restore();

    // Trees away from the road.
    for (let i = 0; i < 420; i += 1) {
      const x = bounds.minX + random() * bounds.width;
      const y = bounds.minY + random() * bounds.height;
      if (nearestSample(tr, x, y, -1).distance < ROAD_HALF + 16) continue;
      const r = (5 + random() * 7) * PRE;
      g.fillStyle = '#1d5c31';
      g.beginPath();
      g.arc(x * PRE, y * PRE, r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#2a7a42';
      g.beginPath();
      g.arc(x * PRE - r * 0.25, y * PRE - r * 0.25, r * 0.62, 0, Math.PI * 2);
      g.fill();
    }
    // Grandstand + pit building along the start straight (south side).
    g.fillStyle = '#8d99ae';
    g.fillRect(1010 * PRE, 1118 * PRE, 300 * PRE, 42 * PRE);
    g.fillStyle = '#5d6b82';
    for (let i = 0; i < 5; i += 1) g.fillRect(1010 * PRE, (1124 + i * 7) * PRE, 300 * PRE, 3 * PRE);
    g.fillStyle = '#e9e4d8';
    g.fillRect(930 * PRE, 1112 * PRE, 200 * PRE, 30 * PRE);
    g.fillStyle = '#b8b0a0';
    g.fillRect(930 * PRE, 1112 * PRE, 200 * PRE, 7 * PRE);
    // Braking boards before the hairpin and chicane.
    const board = (index, text) => {
      const s = tr.samples[index % tr.count];
      const bx = (s.x + s.nx * (ROAD_HALF + 7)) * PRE;
      const by = (s.y + s.ny * (ROAD_HALF + 7)) * PRE;
      const half = 2.6 * PRE;
      g.fillStyle = '#f4f7f2';
      g.fillRect(bx - half, by - half, half * 2, half * 2);
      g.fillStyle = '#111';
      g.font = `bold ${Math.round(3.2 * PRE)}px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, bx, by + 0.5);
    };
    board(Math.floor(tr.count * 0.38), '100');
    board(Math.floor(tr.count * 0.42), '50');
    board(Math.floor(tr.count * 0.58), '75');
    return c;
  }

  function text(value, x, y, size, color, align = 'left', weight = '') {
    ctx.font = `${weight}${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(value, x, y);
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = PALETTE.panel;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();
  }

  function button(id, label, cx, cy, w = 250, h = 48) {
    const x = cx - w / 2;
    const y = cy - h / 2;
    ctx.fillStyle = '#2e7d46';
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();
    text(label, cx, cy + 8, 21, PALETTE.text, 'center', 'bold ');
    buttons.push({ id, x, y, w, h });
  }

  /** Draw one car: shadow, wheels, body by silhouette, cabin, number. */
  function drawCar(car, scale) {
    const spec = car.spec;
    ctx.save();
    ctx.translate(car.x * scale, car.y * scale);
    ctx.rotate(car.angle);
    const L = CAR.length * scale;
    const W = CAR.width * scale;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(1.5, 2.5, L * 0.52, W * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();
    // Wheels.
    ctx.fillStyle = '#15181c';
    const ww = L * 0.16;
    const wh = W * 0.2;
    for (const [wx, wy] of [[L * 0.3, -W * 0.52], [L * 0.3, W * 0.52 - wh], [-L * 0.42, -W * 0.52], [-L * 0.42, W * 0.52 - wh]]) {
      ctx.fillRect(wx, wy, ww, wh);
    }
    // Body by silhouette.
    ctx.fillStyle = spec.color;
    ctx.strokeStyle = spec.trim;
    ctx.lineWidth = Math.max(1, scale * 0.12);
    ctx.beginPath();
    if (spec.body === 0) {
      // Sleek: tapered nose, rounded tail.
      ctx.moveTo(L * 0.52, 0);
      ctx.quadraticCurveTo(L * 0.3, -W * 0.5, -L * 0.2, -W * 0.5);
      ctx.quadraticCurveTo(-L * 0.52, -W * 0.42, -L * 0.52, 0);
      ctx.quadraticCurveTo(-L * 0.52, W * 0.42, -L * 0.2, W * 0.5);
      ctx.quadraticCurveTo(L * 0.3, W * 0.5, L * 0.52, 0);
    } else if (spec.body === 1) {
      // Boxy: squared-off hatchback.
      ctx.roundRect(-L * 0.5, -W * 0.5, L, W, W * 0.14);
    } else {
      // Wedge: sharp nose, wide tail with wing.
      ctx.moveTo(L * 0.54, 0);
      ctx.lineTo(-L * 0.1, -W * 0.5);
      ctx.lineTo(-L * 0.52, -W * 0.5);
      ctx.lineTo(-L * 0.52, W * 0.5);
      ctx.lineTo(-L * 0.1, W * 0.5);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
    // Cabin + stripe.
    ctx.fillStyle = spec.trim;
    ctx.beginPath();
    ctx.roundRect(-L * 0.18, -W * 0.34, L * 0.42, W * 0.68, W * 0.16);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(-L * 0.5, -W * 0.07, L * 0.98, W * 0.14);
    // Rear wing on sleek and wedge cars.
    if (spec.body !== 1) {
      ctx.fillStyle = spec.trim;
      ctx.fillRect(-L * 0.56, -W * 0.56, L * 0.1, W * 1.12);
    }
    // Number roundel.
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(L * 0.08, 0, W * 0.21, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.font = `bold ${Math.max(7, W * 0.3)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(spec.number), L * 0.08, 0.5);
    ctx.restore();
    if (car.isPlayer) {
      // Gold marker so the player always finds their car.
      ctx.save();
      ctx.translate(car.x * scale, car.y * scale);
      ctx.fillStyle = PALETTE.accent;
      ctx.beginPath();
      ctx.moveTo(0, -CAR.width * scale * 1.5);
      ctx.lineTo(-6, -CAR.width * scale * 1.5 - 9);
      ctx.lineTo(6, -CAR.width * scale * 1.5 - 9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawWorld(state, camX, camY, scale) {
    ctx.save();
    ctx.translate(viewW / 2 - camX * scale, viewH / 2 - camY * scale);
    ctx.fillStyle = PALETTE.grass;
    ctx.fillRect(camX * scale - viewW / 2 - 10, camY * scale - viewH / 2 - 10, viewW + 20, viewH + 20);
    // Track blit: source rect in pre-render pixels, destination in screen
    // pixels (the translate above already moved the origin to the camera).
    // Clip the source to the canvas so views past the bounds stay correct.
    const perPx = scale / PRE; // screen px per pre-render px
    let sx = (camX - viewW / 2 / scale - bounds.minX) * PRE;
    let sy = (camY - viewH / 2 / scale - bounds.minY) * PRE;
    let sw = (viewW / scale) * PRE;
    let sh = (viewH / scale) * PRE;
    let dx = camX * scale - viewW / 2;
    let dy = camY * scale - viewH / 2;
    if (sx < 0) { dx += -sx * perPx; sw += sx; sx = 0; }
    if (sy < 0) { dy += -sy * perPx; sh += sy; sy = 0; }
    if (sx + sw > trackCanvas.width) sw = trackCanvas.width - sx;
    if (sy + sh > trackCanvas.height) sh = trackCanvas.height - sy;
    if (sw > 0 && sh > 0) ctx.drawImage(trackCanvas, sx, sy, sw, sh, dx, dy, sw * perPx, sh * perPx);
    // Tyre marks under the cars.
    ctx.lineCap = 'round';
    for (const car of state.cars) {
      for (const m of car.marks) {
        ctx.strokeStyle = `rgba(15,15,15,${(m.life * 0.75).toFixed(3)})`;
        ctx.lineWidth = 0.85 * scale;
        ctx.beginPath();
        ctx.moveTo(m.x * scale, m.y * scale);
        ctx.lineTo((m.x + Math.cos(m.angle) * 1.6) * scale, (m.y + Math.sin(m.angle) * 1.6) * scale);
        ctx.stroke();
      }
    }
    // Particles.
    for (const p of state.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.kind === 'spark' ? `rgba(255,190,60,${a})` : p.kind === 'smoke' ? `rgba(230,230,230,${a * 0.38})` : `rgba(190,165,110,${a * 0.5})`;
      ctx.beginPath();
      ctx.arc(p.x * scale, p.y * scale, p.size * scale * (1.6 - a * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    for (const car of state.cars) drawCar(car, scale);
    ctx.restore();
  }

  function drawMinimap(state, x, y, w, h) {
    panel(x, y, w, h);
    const pad = 10;
    const sx = (w - pad * 2) / bounds.width;
    const sy = (h - pad * 2) / bounds.height;
    const s = Math.min(sx, sy);
    const ox = x + pad + (w - pad * 2 - bounds.width * s) / 2 - bounds.minX * s;
    const oy = y + pad + (h - pad * 2 - bounds.height * s) / 2 - bounds.minY * s;
    ctx.strokeStyle = '#9fb7a5';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    track.samples.forEach((sm, i) => {
      if (i === 0) ctx.moveTo(ox + sm.x * s, oy + sm.y * s);
      else ctx.lineTo(ox + sm.x * s, oy + sm.y * s);
    });
    ctx.closePath();
    ctx.stroke();
    // Start line tick.
    const s0 = track.samples[0];
    ctx.fillStyle = '#fff';
    ctx.fillRect(ox + s0.x * s - 4, oy + s0.y * s - 1.5, 8, 3);
    for (const car of state.cars) {
      ctx.fillStyle = car.spec.color;
      ctx.beginPath();
      ctx.arc(ox + car.x * s, oy + car.y * s, car.isPlayer ? 5 : 3.6, 0, Math.PI * 2);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
  }

  function drawHud(state, extras) {
    const player = state.cars[0];
    const { forward } = carSpeeds(player);
    const kmh = Math.max(0, Math.round(Math.abs(forward) * 3.6));
    // Top-left: lap + position.
    panel(14, 14, 196, 86);
    text(`LAP ${Math.min(player.lap, RACE_LAPS)}/${RACE_LAPS}`, 28, 48, 26, PALETTE.text, 'left', 'bold ');
    text(`POS ${state.playerPosition}/${state.cars.length}`, 28, 82, 24, PALETTE.accent, 'left', 'bold ');
    if (player.lap === RACE_LAPS && state.phase === PHASE_RACING) text('FINAL LAP', 118, 82, 15, PALETTE.danger, 'left', 'bold ');
    // Top-centre: race + lap times.
    panel(viewW / 2 - 150, 14, 300, 86);
    text(`TIME ${formatTime(state.raceTime)}`, viewW / 2, 48, 24, PALETTE.text, 'center', 'bold ');
    text(`LAP ${formatTime(player.lapTime)}   BEST ${formatTime(player.bestLap)}`, viewW / 2, 80, 16, PALETTE.muted, 'center');
    // Top-right: speed.
    panel(viewW - 210, 14, 196, 86);
    text(String(kmh), viewW - 96, 62, 44, PALETTE.text, 'right', 'bold ');
    text('km/h', viewW - 88, 62, 18, PALETTE.muted, 'left');
    text(player.offTrack ? 'OFF TRACK' : player.drifting ? 'DRIFT!' : 'ON TRACK', viewW - 112, 88, 14, player.offTrack ? PALETTE.danger : PALETTE.good, 'center', 'bold ');
    // Bottom-left: minimap.
    drawMinimap(state, 14, viewH - 196, 250, 182);
    // Bottom-right: keys + mute.
    text(extras.muted ? 'M: sound off' : 'M: sound on', viewW - 16, viewH - 44, 14, PALETTE.muted, 'right');
    text('↑↓←→ / WASD drive · SPACE drift · P pause', viewW - 16, viewH - 20, 14, PALETTE.muted, 'right');
    // Speed lines at high speed.
    if (Math.abs(forward) > 44) {
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2;
      const cx = viewW / 2;
      const cy = viewH / 2;
      for (let i = 0; i < 10; i += 1) {
        const a = (i / 10) * Math.PI * 2 + (state.raceTime % 1) * 0.6;
        const r0 = Math.min(viewW, viewH) * 0.36;
        const r1 = r0 + 26 + (i % 3) * 14;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.stroke();
      }
    }
  }

  function drawLights(state) {
    if (state.phase !== PHASE_COUNTDOWN && !(state.phase === PHASE_RACING && state.phaseTime < 0.9)) return;
    const cx = viewW / 2;
    const cy = 150;
    panel(cx - 110, cy - 42, 220, 84);
    for (let i = 0; i < 3; i += 1) {
      const lit = state.phase === PHASE_RACING || state.lights > i;
      ctx.fillStyle = state.phase === PHASE_RACING ? PALETTE.good : lit ? PALETTE.danger : '#3a3f3a';
      ctx.beginPath();
      ctx.arc(cx - 56 + i * 56, cy, 20, 0, Math.PI * 2);
      ctx.fill();
    }
    if (state.phase === PHASE_RACING) text('GO!', cx, cy + 74, 34, PALETTE.good, 'center', 'bold ');
    else text('GET READY…', cx, cy + 74, 20, PALETTE.text, 'center', 'bold ');
  }

  function drawTitle(state, extras) {
    // Whole circuit as the backdrop: the track is recognisable at a glance.
    const s = Math.min(viewW / bounds.width, viewH / bounds.height) * 0.98;
    const ox = (viewW - bounds.width * s) / 2 - bounds.minX * s;
    const oy = (viewH - bounds.height * s) / 2 - bounds.minY * s;
    ctx.drawImage(
      trackCanvas,
      0, 0, trackCanvas.width, trackCanvas.height,
      (viewW - bounds.width * s) / 2, (viewH - bounds.height * s) / 2, bounds.width * s, bounds.height * s,
    );
    for (const car of state.cars) {
      ctx.fillStyle = car.spec.color;
      ctx.beginPath();
      ctx.arc(ox + car.x * s, oy + car.y * s, car.isPlayer ? 7 : 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    panel(viewW / 2 - 340, 36, 680, 252);
    text('LAGOON LOOP', viewW / 2, 102, 52, PALETTE.text, 'center', 'bold ');
    text('GRAND PRIX', viewW / 2, 146, 30, PALETTE.accent, 'center', 'bold ');
    text('3 laps · 6 cars · brake early for the hairpin, drift the chicane', viewW / 2, 182, 17, PALETTE.muted, 'center');
    text('Drive: ↑ ↓ ← → or WASD    Drift: SPACE    Pause: P    Sound: M', viewW / 2, 210, 16, PALETTE.text, 'center');
    text(extras.best ? `Best finish: P${extras.best}` : 'You start last. Win places, keep it on the tarmac.', viewW / 2, 238, 16, PALETTE.muted, 'center');
    button('start', 'START RACE', viewW / 2, viewH - 64);
    text('or press ENTER', viewW / 2, viewH - 24, 14, PALETTE.muted, 'center');
  }

  function drawFinish(state, extras) {
    const w = 560;
    const h = 120 + state.cars.length * 40 + 70;
    const x = viewW / 2 - w / 2;
    const y = viewH / 2 - h / 2;
    panel(x, y, w, h);
    const player = state.cars[0];
    text(player.position === 1 ? 'YOU WIN!' : `FINISHED P${player.position}`, viewW / 2, y + 58, 40, PALETTE.accent, 'center', 'bold ');
    text(`Race time ${formatTime(state.playerFinishTime || state.raceTime)} · Best lap ${formatTime(player.bestLap)}`, viewW / 2, y + 90, 17, PALETTE.muted, 'center');
    state.standings.forEach((car, i) => {
      const ry = y + 128 + i * 40;
      ctx.fillStyle = car.spec.color;
      ctx.fillRect(x + 36, ry - 20, 26, 26);
      const label = car.isPlayer ? 'YOU' : car.spec.name;
      text(`${i + 1}.  ${label}  #${car.spec.number}`, x + 76, ry, 20, car.isPlayer ? PALETTE.accent : PALETTE.text, 'left', car.isPlayer ? 'bold ' : '');
      const detail = car.finished ? formatTime(car.finishTime) : `+${Math.max(0, Math.round(state.cars[0].progress - car.progress))} m`;
      text(detail, x + w - 36, ry, 18, PALETTE.muted, 'right');
    });
    button('again', 'RACE AGAIN', viewW / 2, y + h - 38);
  }

  function drawPaused() {
    panel(viewW / 2 - 220, viewH / 2 - 110, 440, 220);
    text('PAUSED', viewW / 2, viewH / 2 - 44, 38, PALETTE.text, 'center', 'bold ');
    text('The field waits for you.', viewW / 2, viewH / 2 - 8, 17, PALETTE.muted, 'center');
    button('resume', 'RESUME', viewW / 2, viewH / 2 + 42);
    text('or press P', viewW / 2, viewH / 2 + 86, 14, PALETTE.muted, 'center');
  }

  /** Paint one frame for the given screen. `extras`: { best, muted }. */
  function draw(state, screen, extras = {}) {
    buttons.length = 0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, viewW, viewH);
    if (screen === SCREEN_TITLE) {
      drawTitle(state, extras);
      return;
    }
    const player = state.cars[0];
    const scale = viewW / VIEW_METRES;
    // Camera leads the car a little so corners arrive with warning.
    const lead = 14;
    const camX = player.x + Math.cos(player.angle) * lead;
    const camY = player.y + Math.sin(player.angle) * lead;
    drawWorld(state, camX, camY, scale);
    drawHud(state, extras);
    drawLights(state);
    if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_FINISH || state.phase === PHASE_FINISHED) drawFinish(state, extras);
  }

  /** Which button (if any) contains CSS-pixel point (x, y). */
  function hitTest(x, y) {
    for (const b of buttons) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id;
    }
    return null;
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, hitTest };
}
