/** What a console's `gamelist.xml` says of each game, by its file's name. */
import { assertEquals } from '@std/assert';
import { parseGamelist } from '../lib/gamelist.ts';

Deno.test('a game of gamelist.xml: its name, year, makers, genre and the most who play it', () => {
  const xml = `<?xml version="1.0"?>
<gameList>
  <game>
    <path>./Star Rover (Europe).md</path>
    <name>Star Rover</name>
    <releasedate>19930401T000000</releasedate>
    <developer>Wrenfield Soft</developer>
    <publisher>Wrenfield &amp; Sons</publisher>
    <genre>Shooter</genre>
    <players>1-2</players>
  </game>
  <game><name>No path</name></game>
</gameList>`;
  assertEquals([...parseGamelist(xml)], [[
    'Star Rover (Europe).md',
    {
      name: 'Star Rover',
      description: undefined,
      image: undefined,
      year: '1993',
      developer: 'Wrenfield Soft',
      publisher: 'Wrenfield & Sons',
      genre: 'Shooter',
      players: 2,
    },
  ]]);
});
