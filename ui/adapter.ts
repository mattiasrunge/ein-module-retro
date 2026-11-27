import { execCommand } from '@ein/ui/signals';
import type { GameAdapter } from '@games/adapter';
import type { Game } from '../lib/api.ts';
import { startEngine } from './retro/engine.ts';
import { padButton } from './retro/input.ts';

/** The files a player keeps of a game, in their saves folder of it: the cartridge's battery-backed memory (`.srm`) and the machine saved (`.state`). */
const KEPT = /\.(srm|state)$/;

/** The keys that save the machine where it is and go back there, as in RetroArch. */
const SAVE_STATE = 'F2';
const LOAD_STATE = 'F4';

/** The consoles' games on the games module's page for a game and its dashboard card. */
export const adapter: GameAdapter<Game> = {
  module: 'retro',
  title: 'Console games',
  list: () => execCommand<Game[]>('retro-games'),
  async start(options) {
    const engine = await startEngine(options);
    let keys = 0;
    return {
      width: engine.width,
      height: engine.height,
      frames: engine.frames,
      draw: engine.draw,
      step: engine.step,
      key(pressed, code) {
        if (options.demo) return false;
        if (code === SAVE_STATE || code === LOAD_STATE) {
          if (pressed) {
            if (code === SAVE_STATE) engine.saveState();
            else engine.loadState();
          }
          return true;
        }
        const button = padButton(code);
        if (button === undefined) return false;
        keys = pressed ? keys | (1 << button) : keys & ~(1 << button);
        engine.setKeys(keys);
        return true;
      },
      button: () => false,
      mouse: () => undefined,
      wheel: () => undefined,
      keep: engine.keepSram,
    };
  },
  help:
    'The arrows are the pad, X and Z its A and B, S and A its X and Y, Q and W its shoulders, Enter Start, right Shift Select. F2 saves the game where it is, F4 goes back there. A gamepad plays too.',
  kept: { pattern: KEPT, depth: 0 },
  // The consoles drew for a 4:3 television, whatever their pixels.
  frame: { width: 640, height: 480 },
};
