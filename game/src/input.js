// Keyboard and mouse input. Held keys give throttle and steering; one-shot
// presses (confirm, pause, mute) are queued as bit flags and taken once by the
// loop, so a press between two frames is never lost and never counted twice.
// The mouse clicks the on-screen buttons, and holding the mouse button while
// racing steers the car toward the pointer (a gentle assist, keyboard wins).

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const BRAKE = new Set(['Space']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);

export function createInput(target) {
  const held = { up: false, down: false, left: false, right: false, brake: false };
  let actions = 0;
  let pointer = null; // { x, y, down } in canvas pixels, for buttons and mouse steer
  let click = null; // last click position, consumed by the loop

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) held.up = true;
    else if (DOWN.has(event.code)) held.down = true;
    else if (LEFT.has(event.code)) held.left = true;
    else if (RIGHT.has(event.code)) held.right = true;
    else if (BRAKE.has(event.code)) held.brake = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) held.up = false;
    else if (DOWN.has(event.code)) held.down = false;
    else if (LEFT.has(event.code)) held.left = false;
    else if (RIGHT.has(event.code)) held.right = false;
    else if (BRAKE.has(event.code)) held.brake = false;
  });
  // A key released while the tab is hidden never sends keyup: let go on blur.
  window.addEventListener('blur', () => {
    held.up = held.down = held.left = held.right = held.brake = false;
    if (pointer) pointer.down = false;
  });

  function pointerPos(event) {
    const rect = target.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  target.addEventListener('pointermove', (event) => {
    const p = pointerPos(event);
    pointer = { x: p.x, y: p.y, down: pointer ? pointer.down : false };
  });
  target.addEventListener('pointerdown', (event) => {
    const p = pointerPos(event);
    pointer = { x: p.x, y: p.y, down: true };
    click = { x: p.x, y: p.y };
  });
  window.addEventListener('pointerup', () => {
    if (pointer) pointer.down = false;
  });

  return {
    /** The player's driving control for this step. */
    control() {
      return {
        throttle: (held.up ? 1 : 0) + (held.down ? -1 : 0),
        steer: (held.right ? 1 : 0) - (held.left ? 1 : 0),
        handbrake: held.brake,
      };
    },
    /** True when any driving key is held (mouse steer only assists otherwise). */
    keysActive() {
      return held.up || held.down || held.left || held.right;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The last unconsumed click, or null. */
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
    pointer() {
      return pointer;
    },
  };
}
