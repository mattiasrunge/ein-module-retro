import { type Command, PROCESSING_ATTR } from '@ein/client';
import { encodePng } from '@games/png';
import type { Game } from './api.ts';
import { GAMES } from './catalog.ts';
import type { Capture, Captured } from './capture-worker.ts';
import { romOf } from './rom.ts';

/** The module in EiN's tree, where its cores and this worker's code are. */
const MODULE = '/usr/modules/retro';

/** How much of the game's own time the worker runs it for: past the publishers' logos to the title screen. */
const SECONDS = 15;

/** How long the worker may take before it is given up on: far longer than a game's 15 seconds take. */
const TIMEOUT_MS = 60_000;

/** The file at `path`, whole. */
async function readWhole(cmd: Command, path: string): Promise<Uint8Array<ArrayBuffer>> {
  const handle = await cmd.sys.vfs.open(cmd.access, path, { mode: 'r' });
  try {
    return new Uint8Array(await new Response(handle.readable).arrayBuffer());
  } finally {
    await handle.close();
  }
}

/** Where the picture the module takes of `game` goes: `images/<file>.png` in its folder, where `findGames` looks for one. */
export function coverPath(game: Game): { folder: string; name: string } {
  const folder = game.path.slice(0, game.path.lastIndexOf('/'));
  return { folder: `${folder}/images`, name: `${game.file.replace(/\.[^.]+$/, '')}.png` };
}

/** Run `game` in a worker of its own and answer the frame it picked, as R, G, B, A bytes. */
async function captureFrame(cmd: Command, game: Game): Promise<{ width: number; height: number; rgba: Uint8Array }> {
  const [glueText, wasm, code, bytes] = await Promise.all([
    readWhole(cmd, `${MODULE}/assets/${game.core}.js`),
    readWhole(cmd, `${MODULE}/assets/${game.core}.wasm`),
    readWhole(cmd, `${MODULE}/lib/capture-worker.ts`),
    readWhole(cmd, game.path),
  ]);
  const rom = await romOf(game, bytes);
  const glue = URL.createObjectURL(new Blob([glueText], { type: 'text/javascript' }));
  const worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'application/typescript' })), { type: 'module' });
  try {
    const answer = await new Promise<Captured>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no picture after ${TIMEOUT_MS / 1000} seconds`)), TIMEOUT_MS);
      worker.onmessage = ({ data }: MessageEvent<Captured>) => {
        clearTimeout(timer);
        resolve(data);
      };
      worker.onerror = (event) => {
        event.preventDefault();
        clearTimeout(timer);
        reject(new Error(event.message));
      };
      worker.postMessage({ type: 'capture', glue, wasm, rom: rom.data, name: rom.name, seconds: SECONDS } satisfies Capture, [wasm.buffer, rom.data.buffer]);
    });
    if (answer.type === 'failed') throw new Error(answer.error);
    return answer;
  } finally {
    worker.terminate();
    URL.revokeObjectURL(glue);
  }
}

/**
 * Keep the games folder out of the media work, which would take every picture in it for a photo of
 * the family's: its sizes, its faces, its text and a caption, found by search. An empty list of
 * families of processing wants none, for everything under it.
 */
export async function keepFromProcessing(cmd: Command): Promise<void> {
  const folder = await cmd.sys.vfs.get(cmd.access, GAMES);
  const families = folder.attrs[PROCESSING_ATTR];
  if (Array.isArray(families) && families.length === 0) return;
  await cmd.sys.vfs.update(cmd.access, GAMES, { attrs: { [PROCESSING_ATTR]: [] } });
}

/**
 * Take a picture of `game` from the game itself, its title screen as a rule, and keep it as its
 * cover: `images/<file>.png` beside it, the folder made when it is not there.
 */
export async function takeCover(cmd: Command, game: Game): Promise<string> {
  const { width, height, rgba } = await captureFrame(cmd, game);
  await keepFromProcessing(cmd);
  const png = await encodePng(width, height, rgba);
  const { folder, name } = coverPath(game);
  const done = await cmd.execute(`mkdir -p '${folder.replaceAll("'", "'\\''")}'`);
  if (done.code !== 0) throw new Error(done.stderr.trim() || `mkdir ${folder} failed`);
  const vfs = cmd.sys.vfs;
  await vfs.ensure(cmd.access, 'file', folder, name, { props: { mode: 0o664 }, attrs: { mimetype: 'image/png' } });
  const handle = await vfs.open(cmd.access, `${folder}/${name}`, { mode: 'w' });
  try {
    await handle.write(png);
  } finally {
    await handle.close();
  }
  return `${folder}/${name}`;
}
