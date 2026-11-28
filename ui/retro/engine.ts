import { fileUrl } from '@ein/ui/lib';
import { notify } from '@ein/ui/signals';
import type { RunningGame, StartOptions } from '@games/adapter';
import { RelayNetwork } from '@games/net';
import { fetchFile, startWorkerGame } from '@games/worker';
import type { Game } from '../../lib/api.ts';
import { romOf } from '../../lib/rom.ts';
import { systemById } from '../../lib/systems.ts';
import { gamepads } from './input.ts';
import { KEYS_FILE, keysOf, padButton } from './keys.ts';
import { LOAD_STATE, type Pads, type RetroStart, SAVE_STATE, SAVES } from './start.ts';
import { heardCartridge } from './retropad.ts';

/** Where the module's built cores sit in EiN's tree. */
const ASSETS = '/usr/modules/retro/assets';

/** A kept file's text, undefined without one. */
const textOf = (file: { data: Uint8Array } | undefined): string | undefined => file && new TextDecoder().decode(file.data);

/** The keys that save the machine where it is and go back there, as in RetroArch. */
const STATE_KEYS: Record<string, number> = { F2: SAVE_STATE, F4: LOAD_STATE };

/**
 * Start `game` on its core in the module's engine worker (`engine-worker.ts`). The game's file is
 * fetched and, when zipped, taken out of its archive here, and handed to the worker whole with the
 * player's files of it, `kept`: the cartridge's battery-backed memory, `<file>.srm` as RetroArch
 * names it, and the machine saved where it was, `<file>.state`; `onKeep` hears each as the game
 * changes them. The player's keys (`keys.ts`), from their keys file among `kept` and as the Keys
 * dialog changes them (`changed`), are the joypad's, F2 and F4 save the machine and
 * go back to it, each saying so, and the gamepads are read at each animation frame and posted when
 * they change; in a demo nothing plays. With `online`, a game hosted, it is played together with
 * whoever else joins it (`net.ts`), where only the host goes back to a saved machine.
 */
export async function startRetro({ game, kept, demo, ...options }: StartOptions<Game>): Promise<RunningGame> {
  const rom = await romOf(game, await fetchFile(game.path));
  heardCartridge(game, rom.data);
  // The player's keys, which the Keys dialog may change while the game runs (`changed`).
  let keys = keysOf(textOf(kept.find((file) => file.name === KEYS_FILE)));
  const stem = rom.name.replace(/\.[^.]+$/, '');
  const payload: RetroStart = {
    glue: fileUrl(`${ASSETS}/${game.core}.js`),
    wasm: fileUrl(`${ASSETS}/${game.core}.wasm`),
    rom: `/rom/${rom.name}`,
    console: systemById(game.family)?.short ?? game.family,
    sram: `${stem}.srm`,
    state: `${stem}.state`,
  };
  const files = [
    { path: payload.rom, data: rom.data },
    ...kept.filter((file) => file.name === payload.sram || file.name === payload.state).map((file) => ({ path: `${SAVES}/${file.name}`, data: file.data })),
  ];
  // Whether there is a machine saved to go back to, which F2 makes.
  let saved = files.some((file) => file.path === `${SAVES}/${payload.state}`);
  // Played together, whether this player plays the host's machine, and so may not go back to one of their own.
  const relay = options.online?.network instanceof RelayNetwork ? options.online.network : undefined;
  const guest = () => !!relay && relay.players.length > 1 && relay.self !== relay.host;
  const running = await startWorkerGame<RetroStart>('retro', 'engine', {
    payload,
    files,
    controls(post) {
      let posted: Pads = [0, 0];
      const press = (pressed: boolean, key: number | undefined): boolean => {
        if (demo || key === undefined) return false;
        post({ type: 'key', pressed, key });
        return true;
      };
      return {
        key(pressed, code) {
          const state = STATE_KEYS[code];
          if (pressed && state !== undefined && !demo) {
            if (state === SAVE_STATE) saved = true;
            notify({
              message: state === SAVE_STATE
                ? 'State saved'
                : guest()
                ? 'Only the host loads a state while you play together'
                : saved
                ? 'State loaded'
                : 'No state saved yet: F2 saves one',
            });
          }
          return press(pressed, padButton(keys, code) ?? state);
        },
        button: () => false,
        wheel: () => undefined,
        mouse: () => undefined,
        step() {
          if (demo) return;
          const held = gamepads();
          if (held[0] === posted[0] && held[1] === posted[1]) return;
          posted = held;
          post({ type: 'input', data: held });
        },
      };
    },
  }, options);
  return {
    ...running,
    changed(file) {
      if (file.name === KEYS_FILE) keys = keysOf(textOf(file));
    },
  };
}
