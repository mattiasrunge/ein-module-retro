/** A game's tags and title, from its GoodTools file name or its No-Intro name. */
import { assertEquals } from '@std/assert';
import { tagsOf, titleOf } from '../lib/catalog.ts';

Deno.test("a GoodTools name's country codes and revisions are written out", () => {
  assertEquals(tagsOf('Sonic The Hedgehog 2 (W) (REV01) [!]'), ['World', 'Rev 1']);
  assertEquals(tagsOf('Street Fighter II (JU)'), ['Japan, USA']);
});

Deno.test("a No-Intro name's tags are as it writes them, USA not read as three countries", () => {
  assertEquals(tagsOf('ActRaiser (USA)', true), ['USA']);
  assertEquals(tagsOf('Sonic The Hedgehog 2 (World) (Rev A)', true), ['World', 'Rev A']);
});

Deno.test("a game's title is its name without its tags and a dumper's marks", () => {
  assertEquals(titleOf('Sonic The Hedgehog 2 (W) (REV01) [!]'), 'Sonic The Hedgehog 2');
  assertEquals(titleOf('Sonic The Hedgehog 2 (World) (Rev A)'), 'Sonic The Hedgehog 2');
  assertEquals(titleOf('Street_Fighter_II'), 'Street Fighter II');
});
