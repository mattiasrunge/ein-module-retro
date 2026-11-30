import type { Command } from '@ein/client';
import type { Game } from './api.ts';
import { extensionOf, systemById } from './systems.ts';
import { entriesOf, extract } from './zip.ts';

/**
 * The game's own file and its bytes, from its file's `bytes`: the file itself, or out of its ZIP
 * archive the one named, else the first the console plays, else the first there is.
 */
export async function romOf(game: Pick<Game, 'file' | 'entry' | 'family'>, bytes: Uint8Array<ArrayBuffer>): Promise<{ name: string; data: Uint8Array<ArrayBuffer> }> {
  if (extensionOf(game.file) !== 'zip') return { name: game.file, data: bytes };
  const system = systemById(game.family);
  const entries = entriesOf(bytes);
  const entry = entries.find((one) => one.name === game.entry) ?? entries.find((one) => system?.extensions.includes(extensionOf(one.name))) ?? entries[0];
  if (!entry) throw new Error(`${game.file} has no game in it`);
  return { name: entry.name.split('/').at(-1)!, data: await extract(bytes, entry) };
}

/** The file at `path`, whole. */
export async function readFile(cmd: Command, path: string): Promise<Uint8Array<ArrayBuffer>> {
  const handle = await cmd.sys.vfs.open(cmd.access, path, { mode: 'r' });
  try {
    return new Uint8Array(await new Response(handle.readable).arrayBuffer());
  } finally {
    await handle.close();
  }
}
