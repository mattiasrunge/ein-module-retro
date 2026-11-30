import { type Command, COVER_LINK_NAME, type NodeAttrs } from '@ein/client';
import { type GameAttrs, gameName } from '@games/api';
import { coverPathOf } from '@games/cover';
import { type GameNode, gameNodes } from '@games/nodes';
import type { Game, RetroAttrs } from './api.ts';
import { extensionOf, isMegaDrive, type System, systemOfFile, SYSTEMS } from './systems.ts';
import { centralDirectory, ZIP_TAIL, zipEntries } from './zip.ts';

/**
 * Where the games are: a `game` node each in `/archive/games` whose `module` is this one, holding
 * the game's ROM, zipped or not, under its own name, and its picture, `coverPhoto`. What is known of
 * the game is on its node: what any game's says (`GameAttrs`), and the module's own (`RetroAttrs`).
 */
export const MODULE = 'retro';

/** Seek from the start of the file: core's `ResourceSeekMode.Start`, which `@ein/client` does not export. */
const SEEK_START = 0;

/** `bytes` as a person reads a size: `512 kB`, `4 MB`. */
const sizeText = (bytes: number): string => bytes >= 1e6 ? `${Math.round(bytes / 1e6)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} kB`;

/** A file's name without its extension. */
export const stemOf = (name: string): string => name.replace(/\.[^.]+$/, '');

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

/** A name as a game's title: a file's without its extension, or a No-Intro name, without its tags and a dumper's marks. */
export const titleOf = (stem: string): string => stem.replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/_/g, ' ').trim() || stem;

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

/** A file's attributes the module reads: its size, its sha256, and on a picture `retro-cover`'s mark. */
export type FileAttrs = NodeAttrs & { size?: number; sha256?: string; [COVER_TAKEN]?: string };

/** A file the module reads, by its name and its path. */
export type File = { name: string; path: string; size: number; attrs: FileAttrs };

/** Whether a picture with the attributes `attrs` is the one `retro-cover` took, not one put in its place since. */
export const coverTaken = (attrs: FileAttrs): boolean => typeof attrs.sha256 === 'string' && attrs.sha256 === attrs[COVER_TAKEN];

/** What a file is as a game: its console, and in a ZIP archive the file in it that is the game. */
export type Rom = { system: System; entry?: string };

/**
 * The console the file `file` is a game of: by its extension, among those only one console has; a
 * `.bin` by its Mega Drive header; a ZIP archive by the first file in it whose extension says it.
 * Undefined for a file that is no game.
 */
export async function romOfFile(cmd: Command, file: File): Promise<Rom | undefined> {
  const system = systemOfFile(file.name);
  if (system) return { system };
  const extension = extensionOf(file.name);
  if (extension === 'bin' && isMegaDrive(await readRange(cmd, file.path, 0, 0x104).catch(() => new Uint8Array()))) {
    return { system: SYSTEMS.find((one) => one.id === 'megadrive')! };
  }
  if (extension === 'zip') {
    for (const name of await zipNames(cmd, file.path, file.size).catch(() => [])) {
      const inside = systemOfFile(name);
      if (inside) return { system: inside, entry: name };
    }
  }
  return undefined;
}

/** A game's node's files, by its children: those not hidden, but its picture. */
const filesOf = (path: string, children: { name: string; node: { type: string; attrs: FileAttrs } }[]): File[] =>
  children
    .filter((child) => child.node.type !== 'directory' && !child.name.startsWith('.') && child.name !== COVER_LINK_NAME)
    .map((child) => ({ name: child.name, path: `${path}/${child.name}`, size: child.node.attrs.size ?? 0, attrs: child.node.attrs }))
    .sort((a, b) => a.name.localeCompare(b.name));

/** Genre, developer, publisher and players, as a line under a game's title says them: `Action · by Sega Technical Institute · published by Sega · 1–2 players`. */
function aboutOf(attrs: GameAttrs): string | undefined {
  const { genre, developer, publisher, players } = attrs;
  const parts = [
    genre,
    developer && `by ${developer}`,
    publisher && publisher !== developer && `published by ${publisher}`,
    players && (players === 1 ? '1 player' : `1–${players} players`),
  ].filter((part) => part);
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

/**
 * The game of the node `node`, as `retro-games` lists it: its ROM the first of its files that is a
 * console's game (`romOfFile`); `children` are the node's, `coverPhoto` among them when it has one.
 * Undefined for a node that holds no ROM.
 */
async function gameOf(
  cmd: Command,
  node: GameNode & { attrs: GameAttrs & RetroAttrs },
  children: { name: string; node: { type: string; attrs: FileAttrs } }[],
): Promise<Game | undefined> {
  let found: { file: File; rom: Rom } | undefined;
  for (const file of filesOf(node.path, children)) {
    const rom = await romOfFile(cmd, file);
    if (rom) {
      found = { file, rom };
      break;
    }
  }
  if (!found) return undefined;
  const { file, rom: { system, entry } } = found;
  const attrs = node.attrs;
  const official = attrs.retroName;
  const stem = official ?? stemOf(entry ?? file.name);
  const coverPath = coverPathOf(node.path);
  const hasCover = children.some((child) => child.name === COVER_LINK_NAME);
  const description = attrs.description ?? aboutOf(attrs);
  return {
    id: node.name,
    title: attrs.name ?? titleOf(stem),
    state: 'installed',
    path: node.path,
    detail: [system.short, attrs.year, ...tagsOf(stem, official !== undefined), sizeText(file.size)].filter((part) => part).join(' · '),
    ...(description ? { description } : {}),
    ...(hasCover ? { cover: coverPath } : {}),
    coverPath,
    official,
    year: attrs.year,
    developer: attrs.developer,
    publisher: attrs.publisher,
    genre: attrs.genre,
    players: attrs.players,
    platform: system.id,
    lookup: attrs.retroLookup,
    family: system.id,
    core: system.core,
    file: file.name,
    rom: file.path,
    ...(entry ? { entry } : {}),
    size: file.size,
    sealed: true,
    maps: [system.short],
    hostable: (attrs.players ?? 2) >= 2,
  };
}

/** The games of the nodes `nodes`, their files read in one go; a node that holds no ROM left out. */
async function gamesOf(cmd: Command, nodes: GameNode[]): Promise<Game[]> {
  if (nodes.length === 0) return [];
  const listings = await cmd.sys.vfs.childrenMany<FileAttrs>(cmd.access, nodes.map((node) => node.path));
  const games = await Promise.all(nodes.map((node, index) => {
    const listing = listings[index];
    return listing.status === 'fulfilled' ? gameOf(cmd, node, listing.value) : undefined;
  }));
  return games.filter((game) => game !== undefined);
}

/** The module's games, as `retro-games` lists them: one for each of its nodes that holds a ROM, by console and title. */
export async function findGames(cmd: Command): Promise<Game[]> {
  const games = await gamesOf(cmd, await gameNodes(cmd, MODULE));
  const order = (game: Game) => SYSTEMS.findIndex((system) => system.id === game.family);
  return games.sort((a, b) => order(a) - order(b) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}

/** The game of the node at `path` alone, as someone who opened a share link to it reads it: none when it is no game of the module's. */
export async function findGame(cmd: Command, path: string): Promise<Game[]> {
  return await gamesOf(cmd, await gameNodes(cmd, MODULE, path));
}

/**
 * The game node `path` is, or the one a file at `path` is in, as a pipeline names a game by its
 * ROM: undefined for a path that is neither.
 */
export function gameNodeOf(path: string): string | undefined {
  if (gameName(path)) return path;
  const parent = path.slice(0, path.lastIndexOf('/'));
  return gameName(parent) ? parent : undefined;
}
