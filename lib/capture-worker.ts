/**
 * A game's picture taken from the game itself, in a worker of EiN's process of its own:
 * `retro-cover` (`covers.ts`) starts the worker and hands it the core's
 * glue as a URL it imports, the core's wasm and the game's file. The worker runs the game as fast
 * as it can, with nobody at the controls, and answers the most colourful frame it saw (`bestFrame`):
 * a black screen and a publisher's logo, a colour or two on one ground, lose to the title screen.
 *
 * On EiN's thread this file only says where it is, the URL EiN loaded it by, which `covers.ts`
 * starts the worker from.
 */

export const WORKER_URL = import.meta.url;

/** What the service asks: take a picture of the game in `rom`, called `name`, on the core whose glue is at `glue`. */
export type Capture = { type: 'capture'; glue: string; wasm: Uint8Array; rom: Uint8Array; name: string };

/** What the worker answers: the frame taken, R, G, B, A bytes, or why there is none. */
export type Captured = { type: 'captured'; width: number; height: number; rgba: Uint8Array } | { type: 'failed'; error: string };

/** The frontend's calls the worker makes (`engine/frontend.c`). */
type Core = {
  FS: { writeFile(path: string, data: Uint8Array): void; mkdir(path: string): void };
  HEAPU8: Uint8Array;
  _malloc(bytes: number): number;
  _ein_load(path: number, data: number, size: number): number;
  _ein_run(): void;
  _ein_fps(): number;
  _ein_screen(): number;
  _ein_width(): number;
  _ein_height(): number;
};

/** What running a game and looking at its frames takes of the core. */
export type Screen = Pick<Core, 'HEAPU8' | '_ein_run' | '_ein_fps' | '_ein_screen' | '_ein_width' | '_ein_height'>;

/** A frame of the game's, R, G, B, A bytes, and how colourful it is. */
export type Frame = { score: number; width: number; height: number; rgba: Uint8Array };

/** How often, in frames, a frame is looked at. */
const EVERY = 10;

/** How much of the game's own time it runs for, past the publishers' logos to the title screen, and again from the first frame that shows something when that is later. */
const SECONDS = 15;

/** The most of its own time a game that shows nothing yet runs for: some stay dark or tell a story in plain text for most of a minute. */
const MOST_SECONDS = 60;

/** How colourful a frame is that shows something. */
const SHOWS = 2;

/** How colourful a frame at least is to be a picture when none shows more: a title of two or three colours, not a blank screen or a line of text on one. */
const PLAIN = 0.25;

/**
 * How colourful `rgba` is: how many colours it has, less the share of it the commonest takes, so
 * a screen that is mostly one ground scores low however many colours its logo has.
 */
function colourfulness(rgba: Uint8Array): number {
  const counts = new Map<number, number>();
  const pixels = new Uint32Array(rgba.buffer, rgba.byteOffset, rgba.length / 4);
  for (const pixel of pixels) counts.set(pixel, (counts.get(pixel) ?? 0) + 1);
  const commonest = Math.max(...counts.values());
  return counts.size * (1 - commonest / pixels.length);
}

/**
 * Run the game loaded in `core` and answer the most colourful frame of its first `SECONDS`. When
 * nothing has shown by then it runs on, to `SECONDS` after the first frame that shows something or to
 * `MOST_SECONDS`. A game whose every frame is plain, as one waiting at a title of few colours, gives
 * the most colourful of those; one that stays blank gives none.
 */
export function bestFrame(core: Screen): Frame | undefined {
  const fps = core._ein_fps() || 60;
  let best: Frame | undefined;
  let until = MOST_SECONDS;
  for (let frame = 1; frame <= Math.round(fps * until); frame++) {
    core._ein_run();
    if (frame % EVERY !== 0) continue;
    const at = core._ein_screen();
    if (!at) continue;
    const [width, height] = [core._ein_width(), core._ein_height()];
    const rgba = core.HEAPU8.slice(at, at + width * height * 4);
    const score = colourfulness(rgba);
    if (score >= SHOWS && (best?.score ?? 0) < SHOWS) {
      // The first to show: within the first `SECONDS`, the game runs no longer than those.
      const seconds = frame / fps;
      until = seconds <= SECONDS ? SECONDS : Math.min(seconds + SECONDS, MOST_SECONDS);
    }
    if (!best || score > best.score) best = { score, width, height, rgba };
  }
  return best && best.score >= PLAIN ? best : undefined;
}

function capture({ glue, wasm, rom, name }: Capture): Promise<Captured> {
  return (async (): Promise<Captured> => {
    const { default: create } = await import(glue) as { default: (options: object) => Promise<Core> };
    // The wasm is handed over, so where the glue would look for it never matters; without
    // `locateFile` it resolves the file's name against its own URL, which a blob's cannot be.
    const core = await create({ wasmBinary: wasm, locateFile: (file: string) => file, print: () => undefined, printErr: () => undefined });
    for (const folder of ['/rom', '/system', '/saves']) core.FS.mkdir(folder);
    const path = `/rom/${name}`;
    core.FS.writeFile(path, rom);
    const data = core._malloc(rom.length);
    core.HEAPU8.set(rom, data);
    const pathBytes = new TextEncoder().encode(`${path}\0`);
    const pathAt = core._malloc(pathBytes.length);
    core.HEAPU8.set(pathBytes, pathAt);
    if (!core._ein_load(pathAt, data, rom.length)) return { type: 'failed', error: `the core could not load ${name}` };

    const best = bestFrame(core);
    if (!best) return { type: 'failed', error: `${name} showed nothing in its first ${MOST_SECONDS} seconds` };
    return { type: 'captured', width: best.width, height: best.height, rgba: best.rgba };
  })().catch((error): Captured => ({ type: 'failed', error: error instanceof Error ? error.message : String(error) }));
}

/** The worker's own scope. */
type Scope = { onmessage: ((event: MessageEvent<Capture>) => void) | null; postMessage(message: Captured, transfer: Transferable[]): void };

/** Answer each game `scope`, the worker's, is asked a picture of. */
function serve(scope: Scope) {
  scope.onmessage = async ({ data }) => {
    const answer = await capture(data);
    scope.postMessage(answer, answer.type === 'captured' ? [answer.rgba.buffer as ArrayBuffer] : []);
  };
}

if ('WorkerGlobalScope' in globalThis) serve(globalThis as unknown as Scope);
