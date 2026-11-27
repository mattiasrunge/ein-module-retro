import type { Command } from '@ein/client';
import { encodePng } from '@games/png';
import type { Game } from './api.ts';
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

/** The attribute `takeCover` marks its picture with: the picture's sha256, which a picture put in its place, from a game's page or by hand, does not have. */
const TAKEN = 'retroCoverSha256';

/** Whether `game`'s picture is the one `takeCover` took, not one put in its place since. */
export async function takenByModule(cmd: Command, game: Game): Promise<boolean> {
  if (game.cover !== game.coverPath) return false;
  const node = await cmd.sys.vfs.get(cmd.access, game.coverPath).catch(() => undefined);
  return !!node && typeof node.attrs.sha256 === 'string' && node.attrs.sha256 === node.attrs[TAKEN];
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
 * Take a picture of `game` from the game itself, its title screen as a rule, and keep it as its
 * cover: `images/<file>.png` beside it, the folder made when it is not there.
 */
export async function takeCover(cmd: Command, game: Game): Promise<string> {
  const { width, height, rgba } = await captureFrame(cmd, game);
  const png = await encodePng(width, height, rgba);
  const path = game.coverPath;
  const folder = path.slice(0, path.lastIndexOf('/'));
  const name = path.slice(path.lastIndexOf('/') + 1);
  const done = await cmd.execute(`mkdir -p '${folder.replaceAll("'", "'\\''")}'`);
  if (done.code !== 0) throw new Error(done.stderr.trim() || `mkdir ${folder} failed`);
  const vfs = cmd.sys.vfs;
  await vfs.ensure(cmd.access, 'file', folder, name, { props: { mode: 0o664 }, attrs: { mimetype: 'image/png' } });
  const handle = await vfs.open(cmd.access, path, { mode: 'w' });
  try {
    await handle.write(png);
  } finally {
    await handle.close();
  }
  const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', png)), (byte) => byte.toString(16).padStart(2, '0')).join('');
  await vfs.update(cmd.access, path, { attrs: { [TAKEN]: sha256 } });
  return path;
}
