/**
 * A game looked up in libretro's database by its ROM's CRC32, which a GoodTools name (`Some Game
 * (W) (REV01) [!].gen`) cannot be matched by: what the database says of it kept on its node, and
 * its box art from libretro-thumbnails. Both are fetched from GitHub, with EiN's `curl`, which only
 * the administrator may run: each console's database once, as the module is set up
 * (`fetchDatabases`, which its `setup.sh` runs), and a known game's box art by its No-Intro name.
 */
import type { Command, NodeAttrs } from '@ein/client';
import { dataFolder, type GameAttrs } from '@games/api';
import type { Game, Lookup, RetroAttrs } from './api.ts';
import { MODULE, stemOf, titleOf } from './catalog.ts';
import { takenByModule } from './covers.ts';
import { bareRom, crc32, type Known, parseRdb } from './rdb.ts';
import { readFile, romOf } from './rom.ts';
import { type System, systemById, SYSTEMS } from './systems.ts';

/** Where the consoles' databases are kept, `<console>.rdb`: in the module's data folder, which only the administrator writes. */
export const DATABASES = `${dataFolder(MODULE)}/db`;

/** A console's database in libretro-database. */
const databaseUrl = (system: System): string => `https://raw.githubusercontent.com/libretro/libretro-database/master/rdb/${encodeURIComponent(system.libretro)}.rdb`;

/** A game's box art in libretro-thumbnails, by its No-Intro name, in which its file names have `_` for each of & * / : ` < > ? \ | and ". */
const boxartUrl = (system: System, name: string): string =>
  `https://raw.githubusercontent.com/libretro-thumbnails/${system.libretro.replaceAll(' ', '_')}/master/Named_Boxarts/${
    encodeURIComponent(name.replace(/[&*/:`<>?\\|"]/g, '_'))
  }.png`;

/** `text` quoted for EiN's shell. */
const shq = (text: string): string => `'${text.replaceAll("'", "'\\''")}'`;

/** Run `line` in EiN's shell; throws with what it said when it fails. */
async function run(cmd: Command, line: string): Promise<void> {
  const done = await cmd.execute(line);
  if (done.code !== 0) throw new Error(done.stderr.trim() || `${line} failed`);
}

/**
 * Fetch `url` into `path`: beside it under a hidden name of its own, then moved into place, so
 * nothing ever reads half of it, and two fetching the same file at once each fetch their own rather
 * than wait. False when the server has no such file.
 */
async function download(cmd: Command, url: string, path: string): Promise<boolean> {
  const folder = path.slice(0, path.lastIndexOf('/'));
  const part = `${folder}/.${crypto.randomUUID()}.part`;
  await run(cmd, `mkdir -p ${shq(folder)}`);
  const fetched = await cmd.execute(`curl -fLs -o ${shq(part)} ${shq(url)}`);
  if (fetched.code !== 0) {
    await cmd.execute(`rm -f ${shq(part)}`);
    if (/returned error: 404\b/.test(fetched.stderr)) return false;
    throw new Error(`could not fetch ${url}: ${fetched.stderr.trim() || `curl exited with ${fetched.code}`}`);
  }
  await run(cmd, `mv ${shq(part)} ${shq(path)}`);
  return true;
}

/** Where the console's database is kept. */
const databasePath = (system: System): string => `${DATABASES}/${system.id}.rdb`;

/** Fetch the console's database into `DATABASES` unless it is there; whether it was fetched now. */
async function fetchDatabase(cmd: Command, system: System): Promise<boolean> {
  const path = databasePath(system);
  if (await cmd.sys.vfs.exists(cmd.access, path)) return false;
  if (!await download(cmd, databaseUrl(system), path)) throw new Error(`libretro-database has no ${system.libretro}`);
  return true;
}

/** Fetch the database of every console the module plays that is not in `DATABASES` yet; the consoles fetched now. */
export async function fetchDatabases(cmd: Command): Promise<System[]> {
  const fetched: System[] = [];
  for (const system of SYSTEMS) if (await fetchDatabase(cmd, system)) fetched.push(system);
  return fetched;
}

/** The consoles' databases, each read once by those who look games up, by the console's id. */
export type Databases = Map<string, Map<string, Known>>;

/** The console's database, by CRC32, from `databases` when it was read before; fetched now when it is not there, as the fetch at setup failed. */
async function database(cmd: Command, system: System, databases: Databases): Promise<Map<string, Known>> {
  const read = databases.get(system.id);
  if (read) return read;
  await fetchDatabase(cmd, system);
  const games = parseRdb(await readFile(cmd, databasePath(system)));
  databases.set(system.id, games);
  return games;
}

/** `attrs` without what is undefined. */
const defined = <T extends Record<string, unknown>>(attrs: T): Partial<T> =>
  Object.fromEntries(Object.entries(attrs).filter(([, value]) => value !== undefined)) as Partial<T>;

/**
 * What a lookup of `game`, a game of `system`'s, keeps on its node when the database knows it as
 * `known`, or does not, looked up `at`: see `lookUp`.
 */
function lookedUp(game: Game, system: System, known: Known | undefined, at: number): GameAttrs & { [Key in keyof RetroAttrs]-?: RetroAttrs[Key] | null } {
  const made = [titleOf(stemOf(game.entry ?? game.file)), game.official && titleOf(game.official)];
  return {
    retroName: known?.name ?? null,
    retroLookup: { at, found: !!known },
    platform: system.id,
    ...(known
      ? defined({
        name: made.includes(game.title) ? titleOf(known.name) : undefined,
        genre: known.genre,
        year: known.year,
        developer: known.developer,
        publisher: known.publisher,
        players: known.players,
      })
      : {}),
  };
}

/**
 * Look `game` up in its console's database by its ROM's CRC32, the ROM's own or, for a file with a
 * header or in a copier's format, the bare ROM's (`bareRom`), and keep on its node what the database
 * says of it with when it looked: its No-Intro name (`retroName`), and as any game's attributes its
 * genre, year, developer, publisher and players, and its name made readable (`titleOf`) unless the
 * node has one a person gave it, one other than those made of its ROM's name or of an earlier
 * lookup's. A known game whose picture is none, or the one `retro-cover` took from the game, gets
 * its box art as its picture. Answers what the database knows of it.
 */
export async function lookUp(cmd: Command, game: Game, databases: Databases = new Map()): Promise<Known | undefined> {
  const system = systemById(game.family);
  if (!system) throw new Error(`${game.family} is no console the module knows`);
  const games = await database(cmd, system, databases);
  const rom = (await romOf(game, await readFile(cmd, game.rom))).data;
  const bare = bareRom(system.id, rom);
  const known = games.get(crc32(rom)) ?? (bare ? games.get(crc32(bare)) : undefined);
  await cmd.sys.vfs.update<NodeAttrs & GameAttrs & RetroAttrs>(cmd.access, game.path, { attrs: lookedUp(game, system, known, Date.now()) });
  if (known && (!game.cover || await takenByModule(cmd, game))) {
    // Fetched beside the picture it replaces, which goes only once there is box art to put in its place.
    const boxart = `${game.path}/.boxart.png`;
    if (await download(cmd, boxartUrl(system, known.name), boxart)) {
      if (game.cover) await cmd.sys.vfs.unlink(cmd.access, game.coverPath, game.path, { recursive: true });
      await run(cmd, `mv ${shq(boxart)} ${shq(game.coverPath)}`);
      await cmd.sys.vfs.update(cmd.access, game.coverPath, { attrs: { mimetype: 'image/png' } });
    }
  }
  return known;
}

/**
 * What a lookup kept on a game's ROM file before each game was a node: the No-Intro name and what
 * the database said, by the attributes it wrote there, and when it looked.
 */
type KeptOnFile = {
  retroName?: string | null;
  retroYear?: number | null;
  retroDeveloper?: string | null;
  retroPublisher?: string | null;
  retroGenre?: string | null;
  retroPlayers?: number | null;
  retroLookup?: Lookup;
};

/**
 * Keep on `game`'s node what an earlier lookup kept on its ROM file (`KeptOnFile`), as `lookUp`
 * keeps it, without reading the ROM again; the file is left as it is, as a change to it would start
 * the module's pipeline on it. With `art`, the box art that
 * lookup fetched, it is the game's picture when it has none, or only the one `retro-cover` took.
 * What the module's setup does with each game it moves into a node. Answers whether there was a
 * lookup to keep.
 */
export async function keptLookup(cmd: Command, game: Game, art?: string): Promise<boolean> {
  const system = systemById(game.family);
  if (!system) throw new Error(`${game.family} is no console the module knows`);
  const kept = (await cmd.sys.vfs.get<NodeAttrs & KeptOnFile>(cmd.access, game.rom)).attrs;
  if (!kept.retroLookup) return false;
  const known: Known | undefined = kept.retroLookup.found && kept.retroName
    ? {
      name: kept.retroName,
      ...defined({
        year: kept.retroYear ?? undefined,
        developer: kept.retroDeveloper ?? undefined,
        publisher: kept.retroPublisher ?? undefined,
        genre: kept.retroGenre ?? undefined,
        players: kept.retroPlayers ?? undefined,
      }),
    }
    : undefined;
  await cmd.sys.vfs.update<NodeAttrs & GameAttrs & RetroAttrs>(cmd.access, game.path, { attrs: lookedUp(game, system, known, kept.retroLookup.at) });
  if (art && await cmd.sys.vfs.exists(cmd.access, art) && (!game.cover || await takenByModule(cmd, game))) {
    if (game.cover) await cmd.sys.vfs.unlink(cmd.access, game.coverPath, game.path, { recursive: true });
    await run(cmd, `mv ${shq(art)} ${shq(game.coverPath)}`);
  }
  return true;
}
