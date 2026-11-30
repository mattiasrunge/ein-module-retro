/**
 * A game looked up in libretro's database by its ROM's CRC32, which a GoodTools name (`Some Game
 * (W) (REV01) [!].gen`) cannot be matched by: its No-Intro name, year, developer, publisher, genre
 * and players kept on its file, and its box art from libretro-thumbnails. Both are fetched from
 * GitHub, with EiN's `curl`, which only the administrator may run: each console's database once, as
 * the module is installed (`fetchDatabases`, which the retro-databases service runs), and a known
 * game's box art by its No-Intro name.
 */
import type { Command, NodeAttrs } from '@ein/client';
import type { Game, LookupAttrs } from './api.ts';
import { GAMES } from './catalog.ts';
import { takenByModule } from './covers.ts';
import { bareRom, crc32, type Known, parseRdb } from './rdb.ts';
import { readFile, romOf } from './rom.ts';
import { type System, systemById, SYSTEMS } from './systems.ts';

/** Where the consoles' databases are kept, `<console>.rdb`: hidden in the games folder, so no listing shows them. */
export const DATABASES = `${GAMES}/.db`;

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
 * Fetch `url` into `path`: beside it under a name of its own, then moved into place, so nothing
 * ever reads half of it, and two fetching the same file at once each fetch their own rather than
 * wait. False when the server has no such file.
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

/** The console's database, by CRC32; fetched now when it is not there, as the fetch at install failed. */
async function database(cmd: Command, system: System): Promise<Map<string, Known>> {
  await fetchDatabase(cmd, system);
  return parseRdb(await readFile(cmd, databasePath(system)));
}

/**
 * Look `game` up in its console's database by its ROM's CRC32, the ROM's own or, for a file with a
 * header or in a copier's format, the bare ROM's (`bareRom`), and keep on its file what the database
 * says (`LookupAttrs`), with when it looked; none of it for a game the database does not know. A
 * known game whose picture would be its box art, as it has none of a scraper's or chosen on its page,
 * gets that too, unless it has it. Answers what the database knows of it.
 */
export async function lookUp(cmd: Command, game: Game): Promise<Known | undefined> {
  const system = systemById(game.family);
  if (!system) throw new Error(`${game.family} is no console the module knows`);
  const games = await database(cmd, system);
  const rom = (await romOf(game, await readFile(cmd, game.path))).data;
  const bare = bareRom(system.id, rom);
  const known = games.get(crc32(rom)) ?? (bare ? games.get(crc32(bare)) : undefined);
  const shown = !game.cover || await takenByModule(cmd, game);
  if (known && shown) await download(cmd, boxartUrl(system, known.name), game.boxartPath);
  const attrs: { [Key in keyof LookupAttrs]-?: LookupAttrs[Key] | null } = {
    retroName: known?.name ?? null,
    retroYear: known?.year ?? null,
    retroDeveloper: known?.developer ?? null,
    retroPublisher: known?.publisher ?? null,
    retroGenre: known?.genre ?? null,
    retroPlayers: known?.players ?? null,
    retroLookup: { at: Date.now(), found: !!known },
  };
  await cmd.sys.vfs.update<NodeAttrs & LookupAttrs>(cmd.access, game.path, { attrs });
  return known;
}
