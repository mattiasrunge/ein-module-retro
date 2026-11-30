/**
 * EmulationStation's `gamelist.xml`, which RetroPie's scrapers and Skraper write in a console's
 * folder: for each game, by its file's path, its name, what it is, its picture, when it came out,
 * who made and published it, its genre and how many play it. Read with regular expressions, as the file is flat and written by tools, not by hand.
 */

/** What a console's `gamelist.xml` says of one game. */
export type Listed = { name?: string; description?: string; image?: string; year?: string; developer?: string; publisher?: string; genre?: string; players?: number };

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** XML text as it reads: its entities and character references replaced. */
const unescape = (text: string): string =>
  text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, name: string) => {
    if (name[0] !== '#') return ENTITIES[name] ?? whole;
    return String.fromCodePoint(name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10));
  });

/** The text of `game`'s first element `tag`, undefined when it has none or it is empty. */
const element = (game: string, tag: string): string | undefined => {
  const text = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(game)?.[1];
  const value = text === undefined ? undefined : unescape(text).trim();
  return value ? value : undefined;
};

/** The games `xml` lists, by their files' names, which their `<path>` ends with. */
export function parseGamelist(xml: string): Map<string, Listed> {
  const games = new Map<string, Listed>();
  for (const [, game] of xml.matchAll(/<game[\s>]([\s\S]*?)<\/game>/g)) {
    const path = element(game, 'path');
    if (!path) continue;
    const date = element(game, 'releasedate');
    // `2`, or the most of a range, `1-2`.
    const players = /(\d+)\s*$/.exec(element(game, 'players') ?? '')?.[1];
    games.set(path.split('/').at(-1)!, {
      name: element(game, 'name'),
      description: element(game, 'desc'),
      image: element(game, 'image') ?? element(game, 'thumbnail'),
      year: date && /^\d{4}/.test(date) ? date.slice(0, 4) : undefined,
      developer: element(game, 'developer'),
      publisher: element(game, 'publisher'),
      genre: element(game, 'genre'),
      players: players ? Number(players) : undefined,
    });
  }
  return games;
}

/** The most of a description the Games page shows under a game's title. */
const DESCRIPTION_MAX = 320;

/** `text` cut to its sentences within `DESCRIPTION_MAX` characters, at least its first. */
export function shortDescription(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= DESCRIPTION_MAX) return flat;
  const sentences = flat.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [flat];
  let short = sentences[0];
  for (const sentence of sentences.slice(1)) {
    if ((short + sentence).length > DESCRIPTION_MAX) break;
    short += sentence;
  }
  return short.length > DESCRIPTION_MAX ? `${short.slice(0, DESCRIPTION_MAX - 1).trimEnd()}…` : short.trim();
}
