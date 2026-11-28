/** The player's keys as their keys file has them, over RetroArch's. */
import { assertEquals } from '@std/assert';
import { DEFAULT_KEYS, keysOf, padButton } from '../ui/retro/keys.ts';

Deno.test("a button the player's file leaves out keeps RetroArch's key", () => {
  const keys = keysOf('{ "a": "KeyL", "b": "KeyK" }');
  assertEquals([keys.A, keys.B, keys.START], ['KeyL', 'KeyK', DEFAULT_KEYS.START]);
});

Deno.test('a reserved key and a file that is not JSON give no key of the player', () => {
  assertEquals(keysOf('{ "a": "F2" }').A, DEFAULT_KEYS.A);
  assertEquals(keysOf('not json'), DEFAULT_KEYS);
  assertEquals(keysOf(null), DEFAULT_KEYS);
});

Deno.test("a key presses the button the player's keys give it", () => {
  const keys = keysOf('{ "a": "KeyL" }');
  assertEquals(padButton(keys, 'KeyL'), padButton(DEFAULT_KEYS, DEFAULT_KEYS.A));
  assertEquals(padButton(keys, DEFAULT_KEYS.A), undefined);
});
