import { shq } from '@ein/ui/lib';
import { execCommand } from '@ein/ui/signals';
import type { GameAdapter } from '@games/adapter';
import type { Game } from '../lib/api.ts';
import { startRetro } from './retro/engine.ts';
import { KeyPad } from './retro/pad.tsx';
import { hasPad } from './retro/retropad.ts';
import { touch } from './retro/touch.ts';

/**
 * The files a player keeps of a game, in their saves folder of it: the cartridge's battery-backed
 * memory (`.srm`) and the machine saved (`.state`); and their keys (`KEYS_FILE`), once for every
 * game, in the module's folder above.
 */
const KEPT = /^(.+\.(srm|state)|keys\.json)$/;
const SHARED = /^keys\.json$/;

/** The consoles' games on the games module's page for a game and its dashboard card. */
export const adapter: GameAdapter<Game> = {
  module: 'retro',
  title: 'Console games',
  list: (path) => execCommand<Game[]>(path ? `retro-games ${shq(path)}` : 'retro-games'),
  // A game is listed by its file, so it can be shared by a link to it.
  shares: true,
  start: startRetro,
  // The keys are the console's pad's (`KeyPad`) and F2 and F4, which the games page shows where a keyboard plays.
  help: 'A gamepad plays too.',
  keys: {
    Pad: KeyPad,
    has: (game) => hasPad(game.family),
    shortcuts: [
      { key: 'F2', icon: 'device-floppy', label: 'Save state' },
      { key: 'F4', icon: 'history', label: 'Load state' },
    ],
  },
  // On a touch screen, the console's pad beside the game.
  touch,
  kept: { pattern: KEPT, depth: 0, shared: SHARED },
  // The consoles drew for a 4:3 television, whatever their pixels.
  frame: { width: 640, height: 480 },
};
