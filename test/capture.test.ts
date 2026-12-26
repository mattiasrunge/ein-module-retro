/** The frame a game's picture is, of a game run with nobody at the controls. */
import { assertEquals } from '@std/assert';
import { bestFrame, type Screen } from '../lib/capture-worker.ts';

const PIXELS = 100;

/** A game at 10 frames a second that has `colours(second)` colours on its screen, one of them on most of it, or no more than `most`, the rest of the pixels sharing the last. */
function game(colours: (second: number) => number, most = PIXELS): Screen & { ran: () => number } {
  const HEAPU8 = new Uint8Array(4 + PIXELS * 4);
  const pixels = new Uint32Array(HEAPU8.buffer, 4);
  let frames = 0;
  return {
    HEAPU8,
    _ein_run: () => {
      const count = colours(++frames / 10);
      // Each colour but the ground takes a pixel.
      for (let at = 0; at < PIXELS; at++) pixels[at] = at < count ? Math.min(at, most - 1) : 0;
    },
    _ein_fps: () => 10,
    _ein_screen: () => 4,
    _ein_width: () => PIXELS,
    _ein_height: () => 1,
    ran: () => frames / 10,
  };
}

/** How many colours `frame` has. */
const coloursOf = (frame: ReturnType<typeof bestFrame>) => frame && new Set(new Uint32Array(frame.rgba.buffer)).size;

Deno.test('a game that shows something in its first 15 seconds is run for those alone', () => {
  const one = game((second) => second < 5 ? 1 : second <= 15 ? 40 : 90);
  assertEquals([coloursOf(bestFrame(one)), one.ran()], [40, 15]);
});

Deno.test('a game that is dark for longer is run until 15 seconds after it shows something', () => {
  const one = game((second) => second < 30 ? 1 : second < 40 ? 40 : second <= 45 ? 60 : 90);
  assertEquals([coloursOf(bestFrame(one)), one.ran()], [60, 45]);
});

Deno.test('no game is run for more than a minute', () => {
  const one = game((second) => second < 55 ? 1 : 40);
  assertEquals([coloursOf(bestFrame(one)), one.ran()], [40, 60]);
});

Deno.test('a game that only ever shows a plain title is run for the minute and gives that', () => {
  const one = game((second) => second < 5 ? 1 : 10);
  assertEquals([coloursOf(bestFrame(one)), one.ran()], [10, 60]);
});

Deno.test('a game that stays blank, or shows no more than a line of text, gives nothing', () => {
  assertEquals(bestFrame(game(() => 1)), undefined);
  // Two colours, the text's on five pixels of a hundred.
  assertEquals(bestFrame(game(() => 6, 2)), undefined);
});
