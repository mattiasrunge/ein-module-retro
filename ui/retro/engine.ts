import { fileUrl } from '@ein/ui/lib';
import type { Kept, StartOptions } from '@games/adapter';
import type { Game } from '../../lib/api.ts';
import { systemById } from '../../lib/systems.ts';
import { entriesOf, extract } from '../../lib/zip.ts';
import { gamepads } from './input.ts';

/** Where the module's built cores sit in EiN's tree. */
const ASSETS = '/usr/modules/retro/assets';

/** What `assets/<core>.js` (Emscripten's glue, `engine/build.sh`) gives back once the wasm runs: the frontend's calls (`engine/frontend.c`). */
type CoreModule = {
  FS: { writeFile(path: string, data: Uint8Array): void; mkdir(path: string): void };
  HEAPU8: Uint8Array;
  HEAP16: Int16Array;
  _malloc(bytes: number): number;
  _free(pointer: number): void;
  _ein_load(path: number, data: number, size: number): number;
  _ein_run(): void;
  _ein_reset(): void;
  _ein_fps(): number;
  _ein_sample_rate(): number;
  _ein_screen(): number;
  _ein_width(): number;
  _ein_height(): number;
  _ein_frames(): number;
  _ein_audio(): number;
  _ein_audio_frames(): number;
  _ein_pad(port: number, buttons: number): void;
  _ein_sram(): number;
  _ein_sram_size(): number;
  _ein_state_size(): number;
  _ein_save_state(data: number, size: number): number;
  _ein_load_state(data: number, size: number): number;
};

/** A game running on its core, a frame at a time, as `step` gives it its time. */
export type Engine = {
  width(): number;
  height(): number;
  frames(): number;
  draw(image: ImageData): void;
  /** Run the frames that are due since the last step, and hand on what they played. */
  step(): void;
  /** The keyboard's buttons of the first player's joypad, a bit each; the gamepads' are read at each step. */
  setKeys(buttons: number): void;
  /** Save the whole machine where it is, kept as the game's `.state`, and go back to the last one saved. */
  saveState(): void;
  loadState(): boolean;
  /** Keep the cartridge's battery-backed memory now, when the game has changed it since it was last kept. */
  keepSram(): void;
};

/** Fetch a file as bytes; `/file/` needs the session's cookie, which a same-origin fetch sends. */
async function fetchFile(path: string): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(fileUrl(path));
  if (!response.ok) throw new Error(`${path}: ${response.status} ${response.statusText}`);
  return new Uint8Array(await response.arrayBuffer());
}

/** The game's own file and its bytes: the file itself, or out of its ZIP archive the one named, else the first the console plays. */
async function romOf(game: Game, bytes: Uint8Array<ArrayBuffer>): Promise<{ name: string; data: Uint8Array<ArrayBuffer> }> {
  if (!/\.zip$/i.test(game.file)) return { name: game.file, data: bytes };
  const system = systemById(game.family);
  const entries = entriesOf(bytes);
  const entry = entries.find((one) => one.name === game.entry) ??
    entries.find((one) => system?.extensions.includes(/\.([^./]+)$/.exec(one.name)?.[1].toLowerCase() ?? '')) ?? entries[0];
  if (!entry) throw new Error(`${game.file} has no game in it`);
  return { name: entry.name.split('/').at(-1)!, data: await extract(bytes, entry) };
}

/** How many frames' sound, at the page's rate, the page keeps ahead of what it plays: a little more than it pulls at once. */
const AHEAD = 2048 + 1024;

/** The most frames' sound the ring holds. */
const RING = 16384;

/** How much faster or slower the sound is resampled, at most, to keep `AHEAD` ahead: too little to hear. */
const DRIFT = 0.005;

/** How many frames a step runs at most, after the page was busy; more are let go. */
const CATCH_UP = 4;

/** How often, in the core's frames, the battery-backed memory is looked at for a change to keep. */
const SRAM_EVERY = 120;

/**
 * Load `game`'s core and file and start the game. `kept` are the player's files of it: the
 * cartridge's battery-backed memory, `<file>.srm` as RetroArch names it, which goes into the
 * cartridge before the game starts, and the machine saved where it was, `<file>.state`. `onKeep`
 * hears each of them as the game changes them. `sound` gets the core's sound; without it the game
 * is silent.
 *
 * The page's animation frames drive the game: each step runs as many of the core's frames as are
 * due by the time since the last, one at a time on a screen as fast as the console's, so a game
 * runs at its console's speed on any screen.
 *
 * The glue is imported from a URL held in a variable, so core's bundler leaves it alone and the
 * browser loads it at runtime. The wasm is fetched here and handed over as bytes, so how `/file/`
 * labels a `.wasm` does not matter.
 */
export async function startEngine({ game, sound, log, kept, onKeep }: Pick<StartOptions<Game>, 'game' | 'sound' | 'log' | 'kept' | 'onKeep'>): Promise<Engine> {
  const [glue, wasmBinary, bytes] = await Promise.all([
    import(fileUrl(`${ASSETS}/${game.core}.js`)) as Promise<{ default: (options: object) => Promise<CoreModule> }>,
    fetchFile(`${ASSETS}/${game.core}.wasm`),
    fetchFile(game.path),
  ]);
  const rom = await romOf(game, bytes);
  const core = await glue.default({ wasmBinary, print: log, printErr: log });

  // The game's file, at a path for the cores that open it themselves and in memory for the rest.
  for (const folder of ['/rom', '/system', '/saves']) core.FS.mkdir(folder);
  const path = `/rom/${rom.name}`;
  core.FS.writeFile(path, rom.data);
  const data = core._malloc(rom.data.length);
  core.HEAPU8.set(rom.data, data);
  const pathBytes = new TextEncoder().encode(`${path}\0`);
  const pathAt = core._malloc(pathBytes.length);
  core.HEAPU8.set(pathBytes, pathAt);
  if (!core._ein_load(pathAt, data, rom.data.length)) throw new Error(`The ${systemById(game.family)?.short ?? game.family} core could not load ${rom.name}`);

  // The player's files, named after the game's own file as RetroArch names them.
  const stem = rom.name.replace(/\.[^.]+$/, '');
  const sramName = `${stem}.srm`;
  const stateName = `${stem}.state`;
  const keptFile = (name: string): Kept | undefined => kept.find((file) => file.name === name);

  const sramBytes = (): Uint8Array<ArrayBuffer> => core.HEAPU8.slice(core._ein_sram(), core._ein_sram() + core._ein_sram_size());
  const savedSram = keptFile(sramName);
  if (savedSram && core._ein_sram_size() > 0) core.HEAPU8.set(savedSram.data.subarray(0, core._ein_sram_size()), core._ein_sram());
  let lastSram = core._ein_sram_size() > 0 ? sramBytes() : undefined;
  const keepSram = () => {
    if (!lastSram) return;
    const now = sramBytes();
    if (now.every((byte, at) => byte === lastSram![at])) return;
    lastSram = now;
    onKeep?.({ files: [{ name: sramName, data: now }] });
  };

  let lastState = keptFile(stateName)?.data;

  // The sound: what each frame played, at the core's rate, resampled to the page's into a ring the
  // page pulls from, a little faster or slower to keep as much ahead as `AHEAD`.
  const ringLeft = new Float32Array(RING);
  const ringRight = new Float32Array(RING);
  let readAt = 0;
  let filled = 0;
  let phase = 0;
  let drift = 0;
  const step = sound ? core._ein_sample_rate() / sound.context.sampleRate : 0;
  const push = () => {
    const frames = core._ein_audio_frames();
    if (!sound || frames === 0) return;
    const samples = core.HEAP16.subarray(core._ein_audio() >> 1, (core._ein_audio() >> 1) + frames * 2);
    const by = step * (1 + drift);
    for (; phase < frames - 1; phase += by) {
      if (filled >= RING) break;
      const at = Math.floor(phase);
      const weight = phase - at;
      const to = (readAt + filled) % RING;
      ringLeft[to] = (samples[at * 2] * (1 - weight) + samples[at * 2 + 2] * weight) / 32768;
      ringRight[to] = (samples[at * 2 + 1] * (1 - weight) + samples[at * 2 + 3] * weight) / 32768;
      filled++;
    }
    phase = Math.max(0, phase - (frames - 1));
  };
  sound?.effects((left, right) => {
    drift = Math.max(-DRIFT, Math.min(DRIFT, (filled - AHEAD) / AHEAD * DRIFT));
    for (let i = 0; i < left.length; i++) {
      if (filled > 0) {
        left[i] = ringLeft[readAt];
        right[i] = ringRight[readAt];
        readAt = (readAt + 1) % RING;
        filled--;
      } else left[i] = right[i] = 0;
    }
  });

  let keys = 0;
  let owed = 0;
  let last: number | undefined;
  let ran = 0;
  const fps = core._ein_fps() || 60;

  return {
    width: () => core._ein_width(),
    height: () => core._ein_height(),
    frames: () => core._ein_frames(),
    draw(image) {
      // The heap is looked up each time: memory growth replaces it.
      const at = core._ein_screen();
      if (at) image.data.set(core.HEAPU8.subarray(at, at + image.width * image.height * 4));
    },
    step() {
      const now = performance.now();
      // A page held or hidden comes back where it was, without running the frames it missed.
      owed += Math.min(now - (last ?? now), 1000 / fps * CATCH_UP) * fps / 1000;
      last = now;
      const [first, second] = gamepads();
      core._ein_pad(0, keys | first);
      core._ein_pad(1, second);
      // On a screen as fast as the console, a frame each step; the little the two differ by adds
      // up to a frame more or one fewer now and then.
      let runs = Math.min(Math.floor(owed + 0.5), CATCH_UP);
      owed = runs === CATCH_UP ? 0 : owed - runs;
      for (; runs > 0; runs--) {
        core._ein_run();
        push();
        if (++ran % SRAM_EVERY === 0) keepSram();
      }
    },
    setKeys(buttons) {
      keys = buttons;
    },
    saveState() {
      const size = core._ein_state_size();
      if (size === 0) return;
      const at = core._malloc(size);
      try {
        if (!core._ein_save_state(at, size)) return;
        lastState = core.HEAPU8.slice(at, at + size);
      } finally {
        core._free(at);
      }
      onKeep?.({ files: [{ name: stateName, data: lastState }] });
    },
    loadState() {
      if (!lastState) return false;
      const at = core._malloc(lastState.length);
      try {
        core.HEAPU8.set(lastState, at);
        return core._ein_load_state(at, lastState.length) !== 0;
      } finally {
        core._free(at);
      }
    },
    keepSram,
  };
}
