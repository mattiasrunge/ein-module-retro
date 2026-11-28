import type { GameTouch, TouchControl } from '@games/adapter';
import type { Game } from '../../lib/api.ts';
import { type Button, keysIn } from './keys.ts';
import { buttonsOf, FACE_COLORS, hasPad } from './retropad.ts';

/**
 * The RetroPad on a touch screen, beside the game, as the header draws it (`retropad.ts`): the d-pad
 * on the left with Select under it and the left shoulder over it, the four face buttons in their
 * diamond and colours on the right with Start under them and the right shoulder over them, and at
 * the foot Save and Load, which F2 and F4 are on a keyboard. Only the buttons the game's console has
 * are there, named as the console names them; each presses the player's key of its button
 * (`keys.ts`), and has the button's name as its id (`a`, `start`, `dpad`), by which a game's layout
 * changes it.
 */

/** Where each face button is on the right side. */
const FACES: { button: Button; x: number; y: number }[] = [
  { button: 'X', x: 50, y: 66 },
  { button: 'Y', x: 20, y: 96 },
  { button: 'A', x: 80, y: 96 },
  { button: 'B', x: 50, y: 126 },
];
const FACE_SIZE = 30;

/** The RetroPad on a touch screen, for the games page (`GameAdapter.touch`). */
export const touch: GameTouch<Game> = {
  has: (game) => hasPad(game.family),
  controls(game, kept) {
    const named = buttonsOf(game) ?? {};
    const keys = keysIn(kept);
    const has = (button: Button) => named[button] !== undefined;
    const pill = (id: string, x: number, y: number, size: number, key: string, label: string): TouchControl => ({ kind: 'button', id, x, y, size, key, label, shape: 'pill' });
    const left: TouchControl[] = [
      { kind: 'dpad', id: 'dpad', x: 50, y: 96, size: 84, keys: { up: keys.UP, down: keys.DOWN, left: keys.LEFT, right: keys.RIGHT } },
      ...(has('SELECT') ? [pill('select', 50, 158, 50, keys.SELECT, named.SELECT!)] : []),
      ...(has('L') ? [pill('l', 50, 20, 48, keys.L, named.L!)] : []),
      pill('save', 50, 186, 44, 'F2', 'Save'),
    ];
    const right: TouchControl[] = [
      ...FACES.filter(({ button }) => has(button)).map(({ button, x, y }): TouchControl => ({
        kind: 'button',
        id: button.toLowerCase(),
        x,
        y,
        size: FACE_SIZE,
        key: keys[button],
        label: named[button]!,
        color: FACE_COLORS[button]?.fill,
      })),
      ...(has('START') ? [pill('start', 50, 158, 50, keys.START, named.START!)] : []),
      ...(has('R') ? [pill('r', 50, 20, 48, keys.R, named.R!)] : []),
      pill('load', 50, 186, 44, 'F4', 'Load'),
    ];
    return { left, right };
  },
};
