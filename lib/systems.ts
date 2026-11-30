/**
 * The consoles the module plays, each with the libretro core that plays it (`assets/<core>.wasm`)
 * and how its games are found in the games folder: a folder named as RetroPie names the console's
 * (`nes`, `megadrive`), or a file of its own by its extension.
 */

/** A core the module brings, by the name of its files in `assets/`. */
export type Core = 'fceumm' | 'snes9x' | 'genesis_plus_gx';

export type System = {
  /** How the module names the console: the family of its games, and the first part of their ids. */
  id: string;
  /** What the console is called, and what the line under a game's title calls it. */
  title: string;
  short: string;
  core: Core;
  /** The folders of the games folder whose games it plays, RetroPie's names for it first. */
  folders: string[];
  /** Its games' files' extensions, without the dot. */
  extensions: string[];
  /** Those a file in the games folder itself is known by, which another console's file never has. */
  own: string[];
  /** What libretro calls it: the name of its database in libretro-database and of its box art in libretro-thumbnails. */
  libretro: string;
};

export const SYSTEMS: System[] = [
  {
    id: 'nes',
    title: 'Nintendo Entertainment System',
    short: 'NES',
    core: 'fceumm',
    folders: ['nes', 'famicom', 'fds'],
    extensions: ['nes', 'fds', 'unf', 'unif'],
    own: ['nes', 'fds', 'unf', 'unif'],
    libretro: 'Nintendo - Nintendo Entertainment System',
  },
  {
    id: 'snes',
    title: 'Super Nintendo',
    short: 'SNES',
    core: 'snes9x',
    folders: ['snes', 'sfc', 'superfamicom'],
    extensions: ['sfc', 'smc', 'fig', 'swc'],
    own: ['sfc', 'smc', 'fig', 'swc'],
    libretro: 'Nintendo - Super Nintendo Entertainment System',
  },
  {
    id: 'megadrive',
    title: 'Sega Mega Drive',
    short: 'Mega Drive',
    core: 'genesis_plus_gx',
    folders: ['megadrive', 'genesis'],
    // `.bin` is every console's, so a `.bin` is the Mega Drive's only in its folder, or by its header (`isMegaDrive`).
    extensions: ['md', 'gen', 'smd', 'bin'],
    own: ['md', 'gen', 'smd'],
    libretro: 'Sega - Mega Drive - Genesis',
  },
  {
    id: 'mastersystem',
    title: 'Sega Master System',
    short: 'Master System',
    core: 'genesis_plus_gx',
    folders: ['mastersystem'],
    extensions: ['sms'],
    own: ['sms'],
    libretro: 'Sega - Master System - Mark III',
  },
];

/** The console a folder of the games folder is, by its name. */
export const systemOfFolder = (name: string): System | undefined => SYSTEMS.find((system) => system.folders.includes(name.toLowerCase()));

/** The console `id` names. */
export const systemById = (id: string): System | undefined => SYSTEMS.find((system) => system.id === id);

/** A file's extension, lower case, without the dot: `nes` for `Super Mario Bros. (World).nes`. */
export const extensionOf = (name: string): string => /\.([^./]+)$/.exec(name)?.[1].toLowerCase() ?? '';

/** The console a game's file is, by its extension alone, among those it is the only one with. */
export const systemOfFile = (name: string): System | undefined => SYSTEMS.find((system) => system.own.includes(extensionOf(name)));

/** Whether `head`, a file's first 0x104 bytes or more, is a Mega Drive cartridge's: `SEGA` at 0x100, where its header starts. */
export const isMegaDrive = (head: Uint8Array): boolean => head.length >= 0x104 && new TextDecoder().decode(head.subarray(0x100, 0x104)) === 'SEGA';
