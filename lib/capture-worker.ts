/**
 * A game's picture taken from the game itself, in a worker of EiN's process of its own:
 * `retro-cover` (`covers.ts`) starts the worker and hands it the core's
 * glue as a URL it imports, the core's wasm and the game's file. The worker runs the game as fast
 * as it can, with nobody at the controls, for `seconds` of the game's own time, looks at a frame
 * every `EVERY` frames, and answers the most colourful one: a black screen and a publisher's logo,
 * a colour or two on one ground, lose to the title screen.
 *
 * On EiN's thread this file only says where it is, the URL EiN loaded it by, which `covers.ts`
 * starts the worker from.
 */

export const WORKER_URL = import.meta.url;

/** What the service asks: take a picture of the game in `rom`, called `name`, on the core whose glue is at `glue`. */
export type Capture = { type: 'capture'; glue: string; wasm: Uint8Array; rom: Uint8Array; name: string; seconds: number };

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

/** How often, in frames, a frame is looked at. */
const EVERY = 10;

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

function capture({ glue, wasm, rom, name, seconds }: Capture): Promise<Captured> {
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

    let best: { score: number; width: number; height: number; rgba: Uint8Array } | undefined;
    const frames = Math.round((core._ein_fps() || 60) * seconds);
    for (let frame = 1; frame <= frames; frame++) {
      core._ein_run();
      if (frame % EVERY !== 0 || !core._ein_screen()) continue;
      const [width, height] = [core._ein_width(), core._ein_height()];
      const at = core._ein_screen();
      const rgba = core.HEAPU8.slice(at, at + width * height * 4);
      const score = colourfulness(rgba);
      if (!best || score > best.score) best = { score, width, height, rgba };
    }
    if (!best || best.score < 2) return { type: 'failed', error: `${name} showed nothing in its first ${seconds} seconds` };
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
