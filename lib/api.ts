import type { Core } from './systems.ts';

/**
 * A console's game, as `retro-games` answers it: what the Games page reads of it (its
 * `GameEntry`), and what the adapter needs to start it: the console's core and the game's ROM.
 */
export type Game = {
  /** The game's node's name, its file's name without its extension as a rule: `Super Mario Bros. (World)`. */
  id: string;
  /** Its name on its node (`name`), else its No-Intro name (`official`) without its tags, else its ROM's name without its extension and its tags. */
  title: string;
  state: 'installed';
  /** The game's node, `/archive/games/<id>`, which deleting the game removes. */
  path: string;
  /** The console, the year, the tags of its No-Intro name or else of its ROM's, and its size, as the Games page shows them under its title. */
  detail: string;
  /** What its node says of it, else its genre, developer, publisher and players as libretro's database has them. */
  description?: string;
  /** Its picture, `coverPhoto` in its node, when it has one: chosen on its page, its box art, or the one `retro-cover` took from the game. */
  cover?: string;
  /** Where its picture goes, `coverPhoto` in its node: `retro-lookup`'s box art, `retro-cover`'s from the game, and the game's page's from the frame on the screen. */
  coverPath: string;
  /** Its name in No-Intro's naming, the tags in it, which libretro's database knows it by: `Sonic The Hedgehog 2 (World) (Rev A)`. */
  official?: string;
  /** When it came out, who made it and published it, what kind of game it is and the most who play it at once, as its node says. */
  year?: number;
  developer?: string;
  publisher?: string;
  genre?: string;
  players?: number;
  /** The console's id (`SYSTEMS`), what it was made for. */
  platform: string;
  /** When `retro-lookup` looked it up in libretro's database, and whether it was there; none before. */
  lookup?: Lookup;
  /** The console's id, the family a dropped file is offered to. */
  family: string;
  /** The core that plays it. */
  core: Core;
  /** The ROM's name in the node, a ZIP archive's or the game's own, and its path. */
  file: string;
  rom: string;
  /** In a ZIP archive, the file in it that is the game. */
  entry?: string;
  /** Bytes, the ROM's. */
  size: number;
  /** Nothing dropped goes into a game, a ROM of its own. */
  sealed: true;
  /** What it is hosted on, the one map a console's game has: the console, `Mega Drive`. */
  maps: [string];
  /** Whether two may play it together from their own computers: unless its node says it is for one player. */
  hostable: boolean;
};

/** When a game was looked up in libretro's database, in milliseconds since 1970, and whether it was there. */
export type Lookup = { at: number; found: boolean };

/**
 * What only this module keeps on a game's node, beside what any game's says (`GameAttrs`), which
 * `retro-lookup` writes from libretro's database: its No-Intro name, and when it looked, so a game the
 * database does not know is not asked for again.
 */
export type RetroAttrs = {
  retroName?: string;
  retroLookup?: Lookup;
};
