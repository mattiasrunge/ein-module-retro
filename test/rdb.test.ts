/** RetroArch's game databases read by CRC32, and a ROM's CRC32 as No-Intro has it, its header taken off. */
import { assertEquals, assertThrows } from '@std/assert';
import { bareRom, crc32, parseRdb } from '../lib/rdb.ts';

const text = new TextEncoder();

/** A MessagePack string, as libretro-db writes them: fixstr, else str8. */
const str = (value: string): number[] => {
  const bytes = [...text.encode(value)];
  return bytes.length < 32 ? [0xa0 | bytes.length, ...bytes] : [0xd9, bytes.length, ...bytes];
};

/** A database of `games`, each a list of key and value bytes, as `rdb/<console>.rdb` has them. */
function rdb(games: number[][][]): Uint8Array {
  const body = games.flatMap((fields) => [0x80 | fields.length / 2, ...fields.flat()]);
  return new Uint8Array([...text.encode('RARCHDB\0'), 0, 0, 0, 0, 0, 0, 0, 0, ...body, 0xc0]);
}

Deno.test('a game is found by its CRC32, with its year, makers, genre and players', () => {
  const games = parseRdb(rdb([
    [
      str('name'),
      str('Sonic The Hedgehog 2 (World) (Rev A)'),
      str('releaseyear'),
      [0xcd, 0x07, 0xc8],
      str('developer'),
      str('Sega Technical Institute'),
      str('publisher'),
      str('Sega'),
      str('genre'),
      str('Action'),
      str('users'),
      [2],
      str('crc'),
      [0xc4, 4, 0x7b, 0x90, 0x53, 0x83],
      str('md5'),
      [0xc4, 2, 0x9f, 0xee],
    ],
    // One the database knows only the serial of: no name, so not a game it can name.
    [str('crc'), [0xc4, 4, 1, 2, 3, 4], str('serial'), str('T-70366')],
  ]));
  assertEquals([...games.keys()], ['7b905383']);
  assertEquals(games.get('7b905383'), {
    name: 'Sonic The Hedgehog 2 (World) (Rev A)',
    year: 1992,
    developer: 'Sega Technical Institute',
    publisher: 'Sega',
    genre: 'Action',
    players: 2,
  });
});

Deno.test('a file that is no database is refused', () => {
  assertThrows(() => parseRdb(text.encode('<?xml version="1.0"?>')), Error, 'not a RetroArch database');
});

Deno.test('CRC32 is the one ZIP and No-Intro give', () => {
  assertEquals(crc32(text.encode('123456789')), 'cbf43926');
  assertEquals(crc32(new Uint8Array()), '00000000');
});

Deno.test("a NES game's iNES header and a Super NES game's copier header are taken off", () => {
  const rom = Uint8Array.from({ length: 32 }, (_, index) => index);
  const ines = new Uint8Array([0x4e, 0x45, 0x53, 0x1a, ...new Array(12).fill(0), ...rom]);
  assertEquals(bareRom('nes', ines), rom);
  assertEquals(bareRom('nes', rom), undefined);
  const snes = new Uint8Array(1024 + 512).fill(7, 512);
  assertEquals(bareRom('snes', snes), new Uint8Array(1024).fill(7));
  assertEquals(bareRom('snes', new Uint8Array(1024)), undefined);
});

Deno.test("a Mega Drive game in a Super Magic Drive's .smd is put back in order", () => {
  const rom = Uint8Array.from({ length: 32768 }, (_, index) => index * 7 % 251);
  const smd = new Uint8Array(512 + rom.length);
  smd[8] = 0xaa;
  smd[9] = 0xbb;
  for (let block = 0; block < rom.length; block += 16384) {
    for (let index = 0; index < 8192; index++) {
      smd[512 + block + index] = rom[block + index * 2 + 1];
      smd[512 + block + 8192 + index] = rom[block + index * 2];
    }
  }
  assertEquals(bareRom('megadrive', smd), rom);
  assertEquals(bareRom('megadrive', rom), undefined);
});
