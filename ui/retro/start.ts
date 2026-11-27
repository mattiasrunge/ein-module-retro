/**
 * What the page and the module's engine worker (`engine-worker.ts`) share: what the worker is started
 * with, the keys it is posted that are not the joypad's, and what the page posts of the gamepads.
 * Free of the DOM, so the worker may import it.
 */

/**
 * What the engine worker is started with: the core's build, by the URLs of its glue and its wasm;
 * where the game's file is in the core's file system, and what the console is called, for the error
 * when the core does not take it; and the names the player's files of it are kept under, the
 * cartridge's battery-backed memory (`.srm`) and the machine saved (`.state`), each at `/saves/<name>`
 * when there is one.
 */
export type RetroStart = { glue: string; wasm: string; rom: string; console: string; sram: string; state: string };

/** Where the player's kept files are in the core's file system. */
export const SAVES = '/saves';

/** The keys posted beside the joypad's buttons (0 to 15, libretro's numbers): save the machine where it is, and go back there. */
export const SAVE_STATE = 100;
export const LOAD_STATE = 101;

/** What the page posts of the gamepads (`{ type: 'input', data }`): the first's buttons and the second's, a bit each, as the joypad's. */
export type Pads = [number, number];
