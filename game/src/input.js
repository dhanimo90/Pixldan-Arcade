// Keyboard and pointer input for pinball. Flippers are held, not pressed: Z / ArrowLeft hold
// the left flipper, X / Slash / ArrowRight hold the right one; a mouse press on the left or
// right half of the canvas holds that side's flipper. Space (or Enter) launches the ball.
// One-shot presses (launch, pause, mute) are queued as bit flags and taken once by the loop,
// so a press between two frames is never lost and never counted twice.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

const LEFT = new Set(['KeyZ', 'ArrowLeft']);
const RIGHT = new Set(['KeyX', 'Slash', 'ArrowRight']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);

export function createInput(target) {
  let leftKey = false;
  let rightKey = false;
  let leftMouse = false;
  let rightMouse = false;
  let actions = 0;

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) leftKey = true;
    else if (RIGHT.has(event.code)) rightKey = true;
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
    if (LEFT.has(event.code)) leftKey = false;
    else if (RIGHT.has(event.code)) rightKey = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    leftKey = false; rightKey = false; leftMouse = false; rightMouse = false;
  });
  function press(event) {
    const half = event.clientX < window.innerWidth / 2 ? 'left' : 'right';
    if (half === 'left') leftMouse = true;
    else rightMouse = true;
    actions |= ACTION_CONFIRM;
  }
  target.addEventListener('pointerdown', press);
  window.addEventListener('pointerup', () => {
    leftMouse = false; rightMouse = false;
  });

  return {
    /** Is the left flipper held (key or mouse)? */
    leftHeld() {
      return leftKey || leftMouse;
    },
    /** Is the right flipper held (key or mouse)? */
    rightHeld() {
      return rightKey || rightMouse;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
