/**
 * The consoles' controllers: libretro's joypad, a bit for each button, set from the keyboard as
 * RetroArch's own keys set the first player's, and from gamepads in the browser's standard
 * mapping, the first for the first player, the second for the second.
 */

/** libretro's joypad buttons, by their RETRO_DEVICE_ID_JOYPAD_* numbers. */
export const PAD = { B: 0, Y: 1, SELECT: 2, START: 3, UP: 4, DOWN: 5, LEFT: 6, RIGHT: 7, A: 8, X: 9, L: 10, R: 11 } as const;

/** The keys the first player's joypad is played with, by `KeyboardEvent.code`: RetroArch's. */
const KEYS: Record<string, number> = {
  ArrowUp: PAD.UP,
  ArrowDown: PAD.DOWN,
  ArrowLeft: PAD.LEFT,
  ArrowRight: PAD.RIGHT,
  KeyZ: PAD.B,
  KeyX: PAD.A,
  KeyA: PAD.Y,
  KeyS: PAD.X,
  KeyQ: PAD.L,
  KeyW: PAD.R,
  Enter: PAD.START,
  ShiftRight: PAD.SELECT,
};

/**
 * A standard gamepad's buttons by their index, as the joypad's: the bottom of the four is B, the
 * right A, the left Y, the top X, as on a Super NES pad, so a pad's buttons sit where the
 * console's did.
 */
const BUTTONS: Record<number, number> = {
  0: PAD.B,
  1: PAD.A,
  2: PAD.Y,
  3: PAD.X,
  4: PAD.L,
  5: PAD.R,
  8: PAD.SELECT,
  9: PAD.START,
  12: PAD.UP,
  13: PAD.DOWN,
  14: PAD.LEFT,
  15: PAD.RIGHT,
};

/** How far a stick goes before it presses the joypad's direction. */
const STICK = 0.5;

/** The joypad a `KeyboardEvent.code` presses a button of, undefined for a key that is none. */
export const padButton = (code: string): number | undefined => KEYS[code];

/** The buttons held on the browser's gamepads, the first's and the second's, a bit each. */
export function gamepads(): [number, number] {
  const held: [number, number] = [0, 0];
  const pads = navigator.getGamepads?.().filter((pad) => pad !== null && pad.connected) ?? [];
  pads.slice(0, 2).forEach((pad, port) => {
    let bits = 0;
    pad!.buttons.forEach((button, index) => {
      const bit = BUTTONS[index];
      if (bit !== undefined && button.pressed) bits |= 1 << bit;
    });
    const [x = 0, y = 0] = pad!.axes;
    if (x < -STICK) bits |= 1 << PAD.LEFT;
    if (x > STICK) bits |= 1 << PAD.RIGHT;
    if (y < -STICK) bits |= 1 << PAD.UP;
    if (y > STICK) bits |= 1 << PAD.DOWN;
    held[port] = bits;
  });
  return held;
}
