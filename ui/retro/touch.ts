import type { GameTouch, TouchControl } from '@games/adapter';
import type { Game } from '../../lib/api.ts';
import { type Button, keysIn } from './keys.ts';

/**
 * Each console's pad on a touch screen, beside the game: the d-pad on the left with Select under it
 * and the left shoulder over it, the face buttons on the right as the console has them with Start
 * under them and the right shoulder over them, and at the foot Save and Load, which F2 and F4 are on
 * a keyboard. Each presses the player's key of its button (`keys.ts`), so the engine hears it as it
 * hears the keyboard.
 */

/** A face button: the joypad's button it is, its name on the console, where it is, how large, its colour. */
type Face = { button: Button; name: string; x: number; y: number; size: number; color: string };

/** A console's pad: its face buttons, and what it calls Select and Start, and its shoulders, when it has them. */
type Layout = { faces: Face[]; select?: string; start: string; shoulders?: boolean };

const RED = '#c8342e';
const DARK = '#3a3a40';

const LAYOUTS: Record<string, Layout> = {
  nes: {
    faces: [
      { button: 'B', name: 'B', x: 30, y: 110, size: 36, color: RED },
      { button: 'A', name: 'A', x: 72, y: 86, size: 36, color: RED },
    ],
    select: 'Select',
    start: 'Start',
  },
  snes: {
    faces: [
      { button: 'X', name: 'X', x: 50, y: 66, size: 30, color: '#3f5fb5' },
      { button: 'Y', name: 'Y', x: 20, y: 96, size: 30, color: '#2f8f4e' },
      { button: 'A', name: 'A', x: 80, y: 96, size: 30, color: RED },
      { button: 'B', name: 'B', x: 50, y: 126, size: 30, color: '#e0b31f' },
    ],
    select: 'Select',
    start: 'Start',
    shoulders: true,
  },
  // A six-button pad: A, B and C under X, Y and Z, as the joypad's Y, B and A under its L, X and R.
  megadrive: {
    faces: [
      { button: 'L', name: 'X', x: 20, y: 74, size: 22, color: DARK },
      { button: 'X', name: 'Y', x: 50, y: 64, size: 22, color: DARK },
      { button: 'R', name: 'Z', x: 80, y: 54, size: 22, color: DARK },
      { button: 'Y', name: 'A', x: 20, y: 112, size: 28, color: DARK },
      { button: 'B', name: 'B', x: 50, y: 102, size: 28, color: DARK },
      { button: 'A', name: 'C', x: 80, y: 92, size: 28, color: DARK },
    ],
    select: 'Mode',
    start: 'Start',
  },
  // The three-button pad most Mega Drive games were made for: A, B and C, larger, and Start.
  megadrive3: {
    faces: [
      { button: 'Y', name: 'A', x: 18, y: 110, size: 28, color: DARK },
      { button: 'B', name: 'B', x: 50, y: 98, size: 28, color: DARK },
      { button: 'A', name: 'C', x: 82, y: 86, size: 28, color: DARK },
    ],
    start: 'Start',
  },
  // Buttons 1 and 2; Start presses the console's Pause.
  mastersystem: {
    faces: [
      { button: 'B', name: '1', x: 30, y: 110, size: 36, color: DARK },
      { button: 'A', name: '2', x: 72, y: 86, size: 36, color: DARK },
    ],
    start: 'Pause',
  },
};

/** The Mega Drive games started on this page that say in their cartridge's header that they are for the three-button pad. */
const threeButtons = new Set<string>();

/**
 * Read from `rom`, the cartridge of the Mega Drive game `game` as it starts, which pad it is for:
 * its header's I/O support (16 characters at 0x190, after `SEGA` at 0x100) has `J` for the
 * three-button pad and `6` for the six-button one. A game whose header says neither, or has none,
 * keeps all six.
 */
export function heardCartridge(game: Game, rom: Uint8Array): void {
  if (game.family !== 'megadrive' || rom.length < 0x1a0) return;
  const text = (from: number, length: number) => String.fromCharCode(...rom.subarray(from, from + length));
  if (!text(0x100, 16).includes('SEGA')) return;
  const io = text(0x190, 16);
  if (io.includes('J') && !io.includes('6')) threeButtons.add(game.id);
}

/** The consoles' pads on a touch screen, for the games page (`GameAdapter.touch`), each control by an id of its own (the joypad's button's name) so a game's layout can change it. */
export const touch: GameTouch<Game> = {
  has: (game) => game.family in LAYOUTS,
  controls(game, kept) {
    const layout = LAYOUTS[threeButtons.has(game.id) ? 'megadrive3' : game.family];
    const keys = keysIn(kept);
    const pill = (id: string, x: number, y: number, size: number, key: string, label: string): TouchControl => ({ kind: 'button', id, x, y, size, key, label, shape: 'pill' });
    const left: TouchControl[] = [
      { kind: 'dpad', id: 'dpad', x: 50, y: 96, size: 84, keys: { up: keys.UP, down: keys.DOWN, left: keys.LEFT, right: keys.RIGHT } },
      ...(layout.select ? [pill('select', 50, 160, 36, keys.SELECT, layout.select)] : []),
      ...(layout.shoulders ? [pill('l', 50, 20, 48, keys.L, 'L')] : []),
      pill('save', 50, 188, 30, 'F2', 'Save'),
    ];
    const right: TouchControl[] = [
      ...layout.faces.map(({ button, name, x, y, size, color }): TouchControl => ({
        kind: 'button',
        id: button.toLowerCase(),
        x,
        y,
        size,
        key: keys[button],
        label: name,
        color,
      })),
      pill('start', 50, 160, 36, keys.START, layout.start),
      ...(layout.shoulders ? [pill('r', 50, 20, 48, keys.R, 'R')] : []),
      pill('load', 50, 188, 30, 'F4', 'Load'),
    ];
    return { left, right };
  },
};
