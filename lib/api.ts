import type { Core } from './systems.ts';

/**
 * A game in the games folder, as `retro-games` answers it: what the Games page reads of it (its
 * `GameEntry`), and what the adapter needs to start it: the console's core and the game's file.
 */
export type Game = {
  /** The console's id and the file's name without its extension, in letters and digits: `nes-super-mario-bros-world`. */
  id: string;
  /** The game's name in the console's `gamelist.xml`, else its No-Intro name (`official`) without its tags, else the file's name without its extension and its tags. */
  title: string;
  state: 'installed';
  /** The game's file, which deleting the game removes. */
  path: string;
  /** The console, the year, the tags of its No-Intro name or else of its file's, and its size, as the Games page shows them under its title. */
  detail: string;
  /** What `gamelist.xml` says of it, else its genre, developer, publisher and players as libretro's database has them. */
  description?: string;
  /**
   * Its picture, a path in EiN's tree: the one chosen on its page; else the one `gamelist.xml` names,
   * or one in the console's `images` folder by the file's name; else its box art (`boxartPath`);
   * else the one `retro-cover` took from the game (`coverPath`).
   */
  cover?: string;
  /** Where the module's own picture of it goes, `coverPhoto` beneath its file: `retro-cover` takes it from the game, and the game's page from the frame on the screen. */
  coverPath: string;
  /** Where its box art from libretro-thumbnails goes, `images/<file>-boxart.png` in its folder, which `retro-lookup` fetches. */
  boxartPath: string;
  /** Its name in No-Intro's naming, the tags in it, which libretro's database knows it by: `Sonic The Hedgehog 2 (World) (Rev A)`. */
  official?: string;
  /**
   * When it came out, who made it and published it, what kind of game it is and the most who play it
   * at once: from `gamelist.xml`, else from libretro's database; but its genre from libretro's
   * database first, whose names the Games page's other modules use too, else from `gamelist.xml`.
   */
  year?: string;
  developer?: string;
  publisher?: string;
  genre?: string;
  players?: number;
  /** When `retro-lookup` looked it up in libretro's database, and whether it was there; none before. */
  lookup?: Lookup;
  /** The console's id (`SYSTEMS`), the family a dropped file is offered to. */
  family: string;
  /** The core that plays it. */
  core: Core;
  /** The file's name, a ZIP archive's or the game's own. */
  file: string;
  /** In a ZIP archive, the file in it that is the game, when the module could tell which; else the adapter picks it. */
  entry?: string;
  /** Bytes, the file's. */
  size: number;
  /** Nothing dropped goes into a game, a file of its own. */
  sealed: true;
  /** What it is hosted on, the one map a console's game has: the console, `Mega Drive`. */
  maps: [string];
  /** Whether two may play it together from their own computers: unless its `gamelist.xml` or libretro's database says it is for one player. */
  hostable: boolean;
};

/** When a game was looked up in libretro's database, in milliseconds since 1970, and whether it was there. */
export type Lookup = { at: number; found: boolean };

/**
 * What `retro-lookup` keeps on a game's file, from libretro's database: its No-Intro name, year,
 * developer, publisher, genre and the most who play it at once, those the database has; and when it
 * looked, so a game the database does not know is not asked for again.
 */
export type LookupAttrs = {
  retroName?: string;
  retroYear?: number;
  retroDeveloper?: string;
  retroPublisher?: string;
  retroGenre?: string;
  retroPlayers?: number;
  retroLookup?: Lookup;
};
