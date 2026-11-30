import { type Command, COVER_LINK_NAME, type NodeAttrs } from '@ein/client';
import { coverPathOf } from '@games/cover';
import type { Game, LookupAttrs } from './api.ts';
import { type Listed, parseGamelist, shortDescription } from './gamelist.ts';
import { extensionOf, isMegaDrive, type System, systemOfFile, systemOfFolder, SYSTEMS } from './systems.ts';
import { centralDirectory, ZIP_TAIL, zipEntries } from './zip.ts';

/**
 * Where the games are: a folder in the household's shared home, so everyone signed in plays the
 * same games and may add to them. In it a folder for each console, named as RetroPie names its
 * (`nes`, `snes`, `megadrive`, `mastersystem`), with the console's games, a file each, zipped or
 * not, and the `gamelist.xml` and pictures a scraper left beside them; or a game's file by itself,
 * whose extension says the console.
 */
export const GAMES = '/groups/users/retro';

/** Seek from the start of the file: core's `ResourceSeekMode.Start`, which `@ein/client` does not export. */
const SEEK_START = 0;

/** `bytes` as a person reads a size: `512 kB`, `4 MB`. */
const sizeText = (bytes: number): string => bytes >= 1e6 ? `${Math.round(bytes / 1e6)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} kB`;

/** A file's name without its extension. */
const stemOf = (name: string): string => name.replace(/\.[^.]+$/, '');

/** GoodTools' country codes, which a GoodNES or GoodGen name's brackets hold a letter or two of each (`(JU)`, `(W)`), by what they stand for. */
const COUNTRIES: Record<string, string> = {
  W: 'World',
  U: 'USA',
  E: 'Europe',
  J: 'Japan',
  F: 'France',
  G: 'Germany',
  S: 'Spain',
  I: 'Italy',
  K: 'Korea',
  B: 'Brazil',
  A: 'Australia',
  C: 'China',
  '1': 'Japan, Korea',
  '4': 'USA, Brazil',
};

/** GoodTools' codes of more than a letter, which are never run together. */
const CODES: Record<string, string> = {
  UK: 'United Kingdom',
  HK: 'Hong Kong',
  NL: 'Netherlands',
  GR: 'Greece',
  FN: 'Finland',
  FC: 'French Canada',
  SW: 'Sweden',
  PD: 'Public domain',
  UNL: 'Unlicensed',
  UNK: 'Unknown country',
};

/** A tag as a person reads it: GoodTools' country codes by the countries' names (`JU` → `Japan, USA`), its revisions as `Rev 1`, `M3` as `3 languages`, the rest as it is. */
function tagName(tag: string): string {
  const code = CODES[tag.toUpperCase()];
  if (code) return code;
  if (/^[WUEJFGSIKBAC14]+$/.test(tag)) return [...tag].map((letter) => COUNTRIES[letter]).join(', ');
  // GoodTools' revisions, `REV01`, and GoodNES's of the program's ROM, `PRG1`.
  const revision = /^(?:rev|prg)\s*0*(\d+)$/i.exec(tag);
  if (revision) return `Rev ${revision[1]}`;
  // How many languages it speaks: `M3`.
  const languages = /^M(\d+)$/.exec(tag);
  if (languages) return `${languages[1]} languages`;
  return tag;
}

/**
 * The words in a name's brackets, its tags, without those in square brackets, which are a dumper's:
 * a GoodTools file name's as a person reads them (`JU` → `Japan, USA`), a No-Intro name's
 * (`official`), already written out (`USA`, `Rev A`), as they are.
 */
export const tagsOf = (stem: string, official = false): string[] =>
  [...stem.matchAll(/\(([^)]*)\)/g)].map((match) => official ? match[1].trim() : tagName(match[1].trim())).filter((tag) => tag !== '');

/** A file's name as a game's title: without its extension, its tags and a dumper's marks. */
const titleOf = (stem: string): string => stem.replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/_/g, ' ').trim() || stem;

/** Letters and digits only, lower case, joined by dashes: what a game's id is made of. */
const slug = (text: string): string => text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** `length` bytes of the file at `path` from `at` on, fewer when the file ends sooner. */
async function readRange(cmd: Command, path: string, at: number, length: number): Promise<Uint8Array> {
  const handle = await cmd.sys.vfs.open(cmd.access, path, { mode: 'r' });
  try {
    await handle.seek(at, SEEK_START);
    const bytes = new Uint8Array(length);
    let filled = 0;
    while (filled < length) {
      const chunk = await handle.read(length - filled);
      if (chunk.length === 0) break;
      bytes.set(chunk, filled);
      filled += chunk.length;
    }
    return bytes.subarray(0, filled);
  } finally {
    await handle.close();
  }
}

/** The file at `path`, as text; undefined when it is not there. */
async function readText(cmd: Command, path: string): Promise<string | undefined> {
  const handle = await cmd.sys.vfs.open(cmd.access, path, { mode: 'r' }).catch(() => undefined);
  if (!handle) return undefined;
  try {
    return await new Response(handle.readable).text();
  } finally {
    await handle.close();
  }
}

/** The names of the files in the ZIP archive at `path`, `size` bytes; none when it is no archive. */
async function zipNames(cmd: Command, path: string, size: number): Promise<string[]> {
  const tailStart = Math.max(0, size - ZIP_TAIL);
  const directory = centralDirectory(await readRange(cmd, path, tailStart, size - tailStart));
  if (!directory) return [];
  return zipEntries(await readRange(cmd, path, directory.offset, directory.size)).map((entry) => entry.name);
}

/**
 * The attribute `retro-cover` marks the picture it took with: the picture's sha256, which a picture
 * put in its place, from a game's page or by hand, does not have.
 */
export const COVER_TAKEN = 'retroCoverSha256';

/** A file's attributes the module reads: its size, its sha256, and what `retro-lookup` and `retro-cover` keep on it. */
type FileAttrs = NodeAttrs & LookupAttrs & { size?: number; sha256?: string; [COVER_TAKEN]?: string };

type File = { name: string; size: number; attrs: FileAttrs };

/** The files in `path`, and the names of the folders in it; none when it is not there. */
async function listFolder(cmd: Command, path: string): Promise<{ files: File[]; folders: string[] }> {
  const children = await cmd.sys.vfs.children<FileAttrs>(cmd.access, path).catch(() => []);
  const visible = children.filter((child) => !child.name.startsWith('.'));
  return {
    files: visible.filter((child) => child.node.type !== 'directory').map((child) => ({ name: child.name, size: child.node.attrs.size ?? 0, attrs: child.node.attrs })),
    folders: visible.filter((child) => child.node.type === 'directory').map((child) => child.name),
  };
}

/** A game found: its console, its file in `folder`, and in an archive the file that is the game when known. */
type Found = { system: System; folder: string; file: File; entry?: string };

/** The pictures of a console's folder that a game without one in `gamelist.xml` is shown with: in `images`, by the game's file's name, with their attributes. */
type Pictures = { folder: string; files: Map<string, FileAttrs> };

/** Whether a picture with the attributes `attrs` is the one `retro-cover` took, not one put in its place since. */
export const coverTaken = (attrs: FileAttrs): boolean => typeof attrs.sha256 === 'string' && attrs.sha256 === attrs[COVER_TAKEN];

/** Where the module's own picture of the game `found` is: `coverPhoto` beneath its file, taken from the game by `retro-cover` or on its page. */
const ownCover = (found: Found): string => coverPathOf(`${found.folder}/${found.file.name}`);

/** The attributes of the module's own picture of each of `founds` (`ownCover`), in one read; undefined for a game that has none. */
async function ownCovers(cmd: Command, founds: Found[]): Promise<(FileAttrs | undefined)[]> {
  if (founds.length === 0) return [];
  const listings = await cmd.sys.vfs.childrenMany<FileAttrs>(cmd.access, founds.map((found) => `${found.folder}/${found.file.name}`));
  return listings.map((listing) => listing.status === 'fulfilled' ? listing.value.find((child) => child.name === COVER_LINK_NAME)?.node.attrs : undefined);
}

/** Where the game's box art from libretro-thumbnails is: `images/<file>-boxart.png` in its folder. */
const boxart = (found: Found): string => `${found.folder}/images/${stemOf(found.file.name)}-boxart.png`;

/**
 * The game's picture, as a path in EiN's tree: the module's own (`ownCover`, with the attributes
 * `own`) when a player chose it on the game's page or put it there by hand; else the one `listed`
 * names, one relative to the console's folder as it is, one elsewhere (RetroPie's scraper writes
 * `~/.emulationstation/downloaded_images/<console>/…`) by its name in the folder's `images`; else
 * the one in `images` named after the game's file as RetroPie's scraper names them
 * (`<file>-image.jpg`); else its box art (`boxart`); else the module's own that `retro-cover` took
 * from the game itself.
 */
function coverOf(found: Found, listed: Listed | undefined, pictures: Pictures, own: FileAttrs | undefined): string | undefined {
  const stem = stemOf(found.file.name);
  const named = (name: string) => pictures.files.has(name) ? `${pictures.folder}/${name}` : undefined;
  if (own && !coverTaken(own)) return ownCover(found);
  const image = listed?.image;
  if (image?.startsWith('./')) return `${found.folder}/${image.slice(2)}`;
  const scraped = image ? named(image.split('/').at(-1)!) : undefined;
  if (scraped) return scraped;
  for (const name of [`${stem}-image.jpg`, `${stem}-image.png`, `${stem}.jpg`, `${stem}-boxart.png`]) {
    const cover = named(name);
    if (cover) return cover;
  }
  return own ? ownCover(found) : undefined;
}

/** Genre, developer, publisher and players, as a line under a game's title says them: `Action · by Sega Technical Institute · published by Sega · 1–2 players`. */
function aboutOf(attrs: LookupAttrs): string | undefined {
  const { retroGenre: genre, retroDeveloper: developer, retroPublisher: publisher, retroPlayers: players } = attrs;
  const parts = [
    genre,
    developer && `by ${developer}`,
    publisher && publisher !== developer && `published by ${publisher}`,
    players && (players === 1 ? '1 player' : `1–${players} players`),
  ].filter((part) => part);
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

/** The games a console's folder `folder` has, by the extensions of `system`'s files, zipped or not. */
function gamesInFolder(system: System, folder: string, files: File[]): Found[] {
  return files.filter((file) => system.extensions.includes(extensionOf(file.name)) || extensionOf(file.name) === 'zip').map((file) => ({ system, folder, file }));
}

/** The console of a file in `folder` that is no console's folder, by its extension, its header or the files in it; undefined for no game. */
async function foundLoose(cmd: Command, folder: string, file: File): Promise<Found | undefined> {
  const path = `${folder}/${file.name}`;
  const extension = extensionOf(file.name);
  const system = systemOfFile(file.name);
  if (system) return { system, folder, file };
  if (extension === 'bin' && isMegaDrive(await readRange(cmd, path, 0, 0x104))) return { system: SYSTEMS.find((one) => one.id === 'megadrive')!, folder, file };
  if (extension === 'zip') {
    for (const name of await zipNames(cmd, path, file.size).catch(() => [])) {
      const inside = systemOfFile(name);
      if (inside) return { system: inside, folder, file, entry: name };
    }
  }
  return undefined;
}

/**
 * The game `found` is, as `retro-games` lists it: what the console's `gamelist.xml` says of it,
 * else what `retro-lookup` kept on its file from libretro's database, else what its file's name says;
 * `own` is its own picture's attributes (`ownCovers`).
 */
function gameOf(found: Found, listed: Listed | undefined, pictures: Pictures, own: FileAttrs | undefined): Game {
  const attrs = found.file.attrs;
  const official = attrs.retroName;
  const stem = official ?? stemOf(found.entry ?? found.file.name);
  const cover = coverOf(found, listed, pictures, own);
  const description = listed?.description ? shortDescription(listed.description) : aboutOf(attrs);
  const year = listed?.year ?? (attrs.retroYear ? String(attrs.retroYear) : undefined);
  const players = listed?.players ?? attrs.retroPlayers;
  return {
    id: `${found.system.id}-${slug(stemOf(found.file.name)) || 'game'}`,
    title: listed?.name ?? titleOf(stem),
    state: 'installed',
    path: `${found.folder}/${found.file.name}`,
    detail: [found.system.short, year, ...tagsOf(stem, official !== undefined), sizeText(found.file.size)].filter((part) => part).join(' · '),
    ...(description ? { description } : {}),
    ...(cover ? { cover } : {}),
    coverPath: ownCover(found),
    boxartPath: boxart(found),
    official,
    year,
    developer: listed?.developer ?? attrs.retroDeveloper,
    publisher: listed?.publisher ?? attrs.retroPublisher,
    genre: attrs.retroGenre ?? listed?.genre,
    players,
    lookup: attrs.retroLookup,
    family: found.system.id,
    core: found.system.core,
    file: found.file.name,
    ...(found.entry ? { entry: found.entry } : {}),
    size: found.file.size,
    sealed: true,
    maps: [found.system.short],
    hostable: (players ?? 2) >= 2,
  };
}

/** What a folder's `gamelist.xml` lists and its `images` holds. */
async function scraped(cmd: Command, folder: string): Promise<{ listed: Map<string, Listed>; pictures: Pictures }> {
  const xml = await readText(cmd, `${folder}/gamelist.xml`);
  const images = `${folder}/images`;
  const { files } = await listFolder(cmd, images);
  return { listed: xml ? parseGamelist(xml) : new Map(), pictures: { folder: images, files: new Map(files.map((file) => [file.name, file.attrs])) } };
}

/**
 * The games in `GAMES`, as `retro-games` lists them: those in each console's folder, then those
 * by themselves in the games folder, by console and title. Two files that would have the same id
 * are told apart by a number after it.
 */
export async function findGames(cmd: Command): Promise<Game[]> {
  // No folder yet is no games yet: a drop makes it.
  const top = await listFolder(cmd, GAMES);
  const games: Game[] = [];
  for (const name of top.folders) {
    const system = systemOfFolder(name);
    if (!system) continue;
    const folder = `${GAMES}/${name}`;
    const [{ files }, { listed, pictures }] = await Promise.all([listFolder(cmd, folder), scraped(cmd, folder)]);
    const founds = gamesInFolder(system, folder, files);
    const owns = await ownCovers(cmd, founds);
    founds.forEach((found, index) => games.push(gameOf(found, listed.get(found.file.name), pictures, owns[index])));
  }
  const { listed, pictures } = await scraped(cmd, GAMES);
  const loose = (await Promise.all(top.files.map((file) => foundLoose(cmd, GAMES, file)))).filter((found) => found !== undefined);
  const owns = await ownCovers(cmd, loose);
  loose.forEach((found, index) => games.push(gameOf(found, listed.get(found.file.name), pictures, owns[index])));
  const order = (game: Game) => SYSTEMS.findIndex((system) => system.id === game.family);
  games.sort((a, b) => order(a) - order(b) || a.title.localeCompare(b.title) || a.path.localeCompare(b.path));
  const seen = new Map<string, number>();
  return games.map((game) => {
    const count = (seen.get(game.id) ?? 0) + 1;
    seen.set(game.id, count);
    return count === 1 ? game : { ...game, id: `${game.id}-${count}` };
  });
}

/**
 * The game in the file at `path` alone, as someone who opened a share link to it reads it: none
 * when it is no game. It is its console's by the folder it is in, else as a file by itself in the
 * games folder is; what its folder's `gamelist.xml` says of it is read when the reader may.
 */
export async function findGame(cmd: Command, path: string): Promise<Game[]> {
  const node = await cmd.sys.vfs.get<FileAttrs>(cmd.access, path).catch(() => undefined);
  if (!node || node.type === 'directory') return [];
  const at = path.lastIndexOf('/');
  const folder = path.slice(0, at);
  const file = { name: path.slice(at + 1), size: node.attrs.size ?? 0, attrs: node.attrs };
  const system = systemOfFolder(folder.slice(folder.lastIndexOf('/') + 1));
  const found = system ? gamesInFolder(system, folder, [file])[0] : await foundLoose(cmd, folder, file);
  if (!found) return [];
  const [{ listed, pictures }, [own]] = await Promise.all([scraped(cmd, folder), ownCovers(cmd, [found])]);
  return [gameOf(found, listed.get(file.name), pictures, own)];
}
