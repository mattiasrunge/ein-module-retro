import type { Core } from './systems.ts';

/**
 * A game in the games folder, as `retro-games` answers it: what the Games page reads of it (its
 * `GameEntry`), and what the adapter needs to start it: the console's core and the game's file.
 */
export type Game = {
  /** The console's id and the file's name without its extension, in letters and digits: `nes-super-mario-bros-world`. */
  id: string;
  /** The game's name in the console's `gamelist.xml`, else the file's name without its extension and its tags. */
  title: string;
  state: 'installed';
  /** The game's file, which deleting the game removes. */
  path: string;
  /** The console, the year, the file's tags and its size, as the Games page shows them under its title. */
  detail: string;
  /** What `gamelist.xml` says of it. */
  description?: string;
  /** Its picture, a path in EiN's tree: the module's own (`coverPath`) when there is one, else the one `gamelist.xml` names, or one in the console's `images` folder by the file's name. */
  cover?: string;
  /** Where the module's own picture of it goes, `images/<file>.png` in its folder: `retro-cover` takes it from the game, and the game's page from the frame on the screen. */
  coverPath: string;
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
  /** Whether two may play it together from their own computers: unless its `gamelist.xml` says it is for one player. */
  hostable: boolean;
};
