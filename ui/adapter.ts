import { execCommand } from '@ein/ui/signals';
import type { GameAdapter } from '@games/adapter';
import type { Game } from '../lib/api.ts';
import { startRetro } from './retro/engine.ts';

/** The files a player keeps of a game, in their saves folder of it: the cartridge's battery-backed memory (`.srm`) and the machine saved (`.state`). */
const KEPT = /\.(srm|state)$/;

/** The consoles' games on the games module's page for a game and its dashboard card. */
export const adapter: GameAdapter<Game> = {
  module: 'retro',
  title: 'Console games',
  list: () => execCommand<Game[]>('retro-games'),
  start: startRetro,
  help:
    'The arrows are the pad, X and Z its A and B, S and A its X and Y, Q and W its shoulders, Enter Start, right Shift Select. F2 saves the game where it is, F4 goes back there. A gamepad plays too.',
  kept: { pattern: KEPT, depth: 0 },
  // The consoles drew for a 4:3 television, whatever their pixels.
  frame: { width: 640, height: 480 },
};
