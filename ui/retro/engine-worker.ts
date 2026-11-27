/**
 * The module's engine worker (`mod.json` `ui.workers`): a game on its libretro core, linked with the
 * module's frontend (`engine/frontend.c`), run a frame at a time for the games module's page by
 * `serveEngine`. The page starts it with `startRetro` (`engine.ts`).
 *
 * Each tick runs as many of the core's frames as are due by the time since the last, so a game runs
 * at its console's speed whatever the screen's rate: on a screen as fast as the console a frame each
 * tick, and now and then one more or one fewer for the little the two differ by. What the frames
 * played is resampled to the page's rate (`CoreSound`), so the sound keeps in step with the game.
 */
import { ChangedFiles, type EmscriptenModule, type Engine, FrameCanvas, serveEngine, startEmscripten } from '@games/engine';
import { CoreSound } from './sound.ts';
import { LOAD_STATE, type Pads, type RetroStart, SAVE_STATE, SAVES } from './start.ts';

/** The frontend's calls (`engine/frontend.c`), beside Emscripten's own. */
type CoreModule = EmscriptenModule & {
  _free(at: number): void;
  _ein_load(path: number, data: number, size: number): number;
  _ein_run(): void;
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

/** How many frames a tick runs at most, after the page was busy or hidden; more are let go. */
const CATCH_UP = 4;

/** How often, in the core's frames, the battery-backed memory is looked at for a change to keep. */
const SRAM_EVERY = 120;

/** How much of the core's sound waits to be handed over, in its frames: enough for a tick that runs a frame fewer than its time. */
const AHEAD = 3;

let core: CoreModule;
let boot: Parameters<Engine<RetroStart>['boot']>[0];
let fps = 60;
let sound: CoreSound | undefined;
const frames = new FrameCanvas();
const changed = new ChangedFiles();
let drawn = 0;
let keys = 0;
let pads: Pads = [0, 0];
let owed = 0;
let last: number | undefined;
let ran = 0;
let lastState: Uint8Array<ArrayBuffer> | undefined;

/** `bytes` copied into the core's memory, at a place of their own that stays as long as the game runs. */
function place(bytes: Uint8Array): number {
  const at = core._malloc(bytes.length);
  core.HEAPU8.set(bytes, at);
  return at;
}

/** A file of the core's file system, when it is there. */
function readFile(path: string): Uint8Array<ArrayBuffer> | undefined {
  try {
    return core.FS.readFile(path);
  } catch {
    return undefined;
  }
}

/** The cartridge's battery-backed memory as it is now; nothing for a game without it. */
function sram(): Uint8Array<ArrayBuffer> | undefined {
  const size = core._ein_sram_size();
  return size > 0 ? core.HEAPU8.slice(core._ein_sram(), core._ein_sram() + size) : undefined;
}

/** Hand the page the battery-backed memory when the game has changed it since it was last handed over. */
function keepSram(): void {
  const now = sram();
  const name = boot.payload.sram;
  if (now && changed.changed(`${SAVES}/${name}`, now)) boot.keep({ files: [{ name, data: now }] });
}

/** Save the whole machine where it is, kept as the game's `.state`. */
function saveState(): void {
  const size = core._ein_state_size();
  if (size === 0) return;
  const at = core._malloc(size);
  try {
    if (!core._ein_save_state(at, size)) return;
    lastState = core.HEAPU8.slice(at, at + size);
  } finally {
    core._free(at);
  }
  boot.keep({ files: [{ name: boot.payload.state, data: lastState }] });
}

/** Go back to the machine last saved. */
function loadState(): void {
  if (!lastState) return;
  const at = place(lastState);
  try {
    if (!core._ein_load_state(at, lastState.length)) boot.log(`The saved ${boot.payload.state} does not fit this game`);
  } finally {
    core._free(at);
  }
}

/** Whether the page wants the game fullscreen. */
let fullscreen = false;

const engine: Engine<RetroStart> = {
  async boot(given) {
    boot = given;
    const { payload } = given;
    core = await startEmscripten<CoreModule>(given, payload);
    // The game's file is in the file system for the cores that open it themselves, and in memory
    // for the rest. Its saved battery-backed memory goes into the cartridge before the first frame.
    const data = readFile(payload.rom);
    if (!data) throw new Error(`${payload.rom} is not in the core's file system`);
    if (!core._ein_load(place(new TextEncoder().encode(`${payload.rom}\0`)), place(data), data.length)) {
      throw new Error(`The ${payload.console} core could not load ${payload.rom.slice(payload.rom.lastIndexOf('/') + 1)}`);
    }
    const saved = readFile(`${SAVES}/${payload.sram}`);
    const size = core._ein_sram_size();
    if (saved && size > 0) core.HEAPU8.set(saved.subarray(0, size), core._ein_sram());
    const now = sram();
    if (now) changed.seen(`${SAVES}/${payload.sram}`, now);
    lastState = readFile(`${SAVES}/${payload.state}`);
    fps = core._ein_fps() || 60;
    const rate = core._ein_sample_rate();
    if (given.sampleRate && rate > 0) sound = new CoreSound(rate, given.sampleRate, Math.ceil(rate / fps * AHEAD));
  },
  tick() {
    const now = performance.now();
    // A page held or hidden comes back where it was, without running the frames it missed.
    owed += Math.min(now - (last ?? now), 1000 / fps * CATCH_UP) * fps / 1000;
    last = now;
    core._ein_pad(0, keys | pads[0]);
    core._ein_pad(1, pads[1]);
    let runs = Math.min(Math.floor(owed + 0.5), CATCH_UP);
    owed = runs === CATCH_UP ? 0 : owed - runs;
    for (; runs > 0; runs--) {
      core._ein_run();
      const played = core._ein_audio_frames();
      // The heap is looked up after the frame: memory growth replaces it.
      if (sound && played > 0) sound.push(core.HEAP16.subarray(core._ein_audio() >> 1, (core._ein_audio() >> 1) + played * 2));
      if (++ran % SRAM_EVERY === 0) keepSram();
    }
  },
  frame() {
    const at = core._ein_screen();
    if (!at || core._ein_frames() === drawn) return undefined;
    drawn = core._ein_frames();
    return frames.rgba(new Uint8Array(core.HEAPU8.buffer, at), core._ein_width(), core._ein_height());
  },
  sound: (count) => sound?.pull(count),
  key(pressed, key) {
    if (key < 16) keys = pressed ? keys | (1 << key) : keys & ~(1 << key);
    else if (pressed && key === SAVE_STATE) saveState();
    else if (pressed && key === LOAD_STATE) loadState();
  },
  input(data) {
    pads = data as Pads;
  },
  // The consoles have no fullscreen of their own: the page's wish (F11, its button) is kept here,
  // where the games page reads it back from.
  fullscreen: () => fullscreen,
  setFullscreen(on) {
    fullscreen = on;
  },
  keep: keepSram,
};

serveEngine(engine);
