import type { Game } from '../../lib/api.ts';
import type { Button } from './keys.ts';

/**
 * libretro's RetroPad, the one controller every console is played with: a d-pad, four face buttons
 * in a diamond, two shoulders, Select and Start. The cores take each console's buttons on it, so the
 * header's pad, the Keys dialog and the touch controls draw the RetroPad for every game, each button
 * where it always is and in its colour, named as the game's console names it.
 */

/** The face buttons' colours, the Super Famicom's: A red on the right, B yellow at the bottom, X blue at the top, Y green on the left. */
export const FACE_COLORS: Partial<Record<Button, { fill: string; ink: string }>> = {
  A: { fill: '#c8342e', ink: '#fff' },
  B: { fill: '#e0b31f', ink: '#222' },
  X: { fill: '#3f5fb5', ink: '#fff' },
  Y: { fill: '#2f8f4e', ink: '#fff' },
};

/** The d-pad's buttons, which every console has. */
const ARROWS: Partial<Record<Button, string>> = { UP: 'Up', DOWN: 'Down', LEFT: 'Left', RIGHT: 'Right' };

/** Each console's buttons on the RetroPad by the names the console gives them; a button left out is one its pad does not have. */
const CONSOLES: Record<string, Partial<Record<Button, string>>> = {
  snes: { L: 'L', R: 'R', SELECT: 'Select', START: 'Start', X: 'X', Y: 'Y', A: 'A', B: 'B' },
  nes: { SELECT: 'Select', START: 'Start', B: 'B', A: 'A' },
  // The six-button pad: A, B and C along the diamond's left, bottom and right, Y on its top, X and Z on the shoulders.
  megadrive: { SELECT: 'Mode', START: 'Start', Y: 'A', B: 'B', A: 'C', L: 'X', X: 'Y', R: 'Z' },
  // The three-button pad most Mega Drive games were made for.
  megadrive3: { START: 'Start', Y: 'A', B: 'B', A: 'C' },
  // Buttons 1 and 2; Start presses the console's Pause.
  mastersystem: { START: 'Pause', B: '1', A: '2' },
};

/** Whether `family`, a console's id, is played with the RetroPad here. */
export const hasPad = (family: string): boolean => family in CONSOLES;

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

/** `game`'s buttons on the RetroPad by its console's names for them, the d-pad's included; none for a console not played here. */
export function buttonsOf(game: Game): Partial<Record<Button, string>> | undefined {
  const named = CONSOLES[threeButtons.has(game.id) ? 'megadrive3' : game.family];
  return named && { ...ARROWS, ...named };
}
