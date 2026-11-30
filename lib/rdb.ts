/**
 * RetroArch's game databases, libretro-database's `rdb/<console>.rdb`: what is known of each of a
 * console's games, by its ROM's CRC32. The file is `RARCHDB\0`, eight bytes of where its metadata
 * is, then one MessagePack map per game until a nil: its No-Intro name, year, developer, publisher,
 * genre, players (`users`) and checksums, the CRC32 as four bytes.
 */

/** What the database says of one game, by the fields the module keeps. */
export type Known = {
  /** The No-Intro name, the tags in it: `Sonic The Hedgehog 2 (World) (Rev A)`. */
  name: string;
  year?: number;
  developer?: string;
  publisher?: string;
  genre?: string;
  /** The most who play it at once. */
  players?: number;
};

const MAGIC = 'RARCHDB\0';
const START = 16;

/** The games of the database `bytes`, by their CRC32 as eight hex digits, lower case; those without a name left out. */
export function parseRdb(bytes: Uint8Array): Map<string, Known> {
  if (new TextDecoder().decode(bytes.subarray(0, MAGIC.length)) !== MAGIC) throw new Error('not a RetroArch database');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = new TextDecoder();
  let at = START;
  const length = (size: 1 | 2 | 4): number => {
    const value = size === 1 ? view.getUint8(at) : size === 2 ? view.getUint16(at) : view.getUint32(at);
    at += size;
    return value;
  };
  const raw = (size: number): Uint8Array => bytes.subarray(at, at += size);
  const map = (size: number): Record<string, unknown> => {
    const fields: Record<string, unknown> = {};
    for (let index = 0; index < size; index++) {
      const key = value();
      fields[String(key)] = value();
    }
    return fields;
  };
  const list = (size: number): unknown[] => Array.from({ length: size }, () => value());
  const value = (): unknown => {
    const type = bytes[at++];
    if (type === undefined) throw new Error('the database ends inside a game');
    if (type <= 0x7f) return type;
    if (type >= 0xe0) return type - 0x100;
    if (type <= 0x8f) return map(type & 0x0f);
    if (type <= 0x9f) return list(type & 0x0f);
    if (type <= 0xbf) return text.decode(raw(type & 0x1f));
    switch (type) {
      case 0xc0:
        return null;
      case 0xc2:
        return false;
      case 0xc3:
        return true;
      case 0xc4:
        return raw(length(1));
      case 0xc5:
        return raw(length(2));
      case 0xc6:
        return raw(length(4));
      case 0xcc:
        return length(1);
      case 0xcd:
        return length(2);
      case 0xce:
        return length(4);
      case 0xcf:
        at += 8;
        return Number(view.getBigUint64(at - 8));
      case 0xd0:
        at += 1;
        return view.getInt8(at - 1);
      case 0xd1:
        at += 2;
        return view.getInt16(at - 2);
      case 0xd2:
        at += 4;
        return view.getInt32(at - 4);
      case 0xd3:
        at += 8;
        return Number(view.getBigInt64(at - 8));
      case 0xd9:
        return text.decode(raw(length(1)));
      case 0xda:
        return text.decode(raw(length(2)));
      case 0xdb:
        return text.decode(raw(length(4)));
      case 0xdc:
        return list(length(2));
      case 0xdd:
        return list(length(4));
      case 0xde:
        return map(length(2));
      case 0xdf:
        return map(length(4));
    }
    throw new Error(`the database has a value of type 0x${type.toString(16)} at ${at - 1}, which the module does not read`);
  };
  const games = new Map<string, Known>();
  for (let game = value(); game !== null; game = value()) {
    if (typeof game !== 'object' || !game) continue;
    const fields = game as Record<string, unknown>;
    const { name, crc } = fields;
    if (typeof name !== 'string' || !(crc instanceof Uint8Array) || crc.length !== 4) continue;
    const string = (key: string) => typeof fields[key] === 'string' && fields[key] !== '' ? fields[key] as string : undefined;
    const number = (key: string) => typeof fields[key] === 'number' && fields[key] > 0 ? fields[key] as number : undefined;
    const known: Known = { name };
    const year = number('releaseyear');
    const developer = string('developer');
    const publisher = string('publisher');
    const genre = string('genre');
    const players = number('users');
    if (year) known.year = year;
    if (developer) known.developer = developer;
    if (publisher) known.publisher = publisher;
    if (genre) known.genre = genre;
    if (players) known.players = players;
    games.set(hex(crc), known);
  }
  return games;
}

/** Bytes as hex digits, lower case. */
const hex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

/** The CRC32 of `bytes`, as ZIP and the databases have it, in eight hex digits, lower case. */
export function crc32(bytes: Uint8Array): string {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

/**
 * The game's ROM as No-Intro dumps it, from a file that has more than that: an iNES header's 16
 * bytes taken off a NES game, a copier's 512 off a Super NES game, and a Mega Drive game in a Super
 * Magic Drive's `.smd`, its 512 bytes of header then 16 kB blocks of the odd bytes and the even,
 * put back in order. Undefined for a file that is the ROM as it is.
 */
export function bareRom(family: string, rom: Uint8Array): Uint8Array | undefined {
  if (family === 'nes' && rom.length > 16 && rom[0] === 0x4e && rom[1] === 0x45 && rom[2] === 0x53 && rom[3] === 0x1a) return rom.subarray(16);
  if (family === 'snes' && rom.length % 1024 === 512) return rom.subarray(512);
  if (family === 'megadrive' && rom.length % 16384 === 512 && rom[8] === 0xaa && rom[9] === 0xbb) {
    const blocks = rom.subarray(512);
    const bare = new Uint8Array(blocks.length);
    for (let block = 0; block < blocks.length; block += 16384) {
      for (let index = 0; index < 8192; index++) {
        bare[block + index * 2] = blocks[block + 8192 + index];
        bare[block + index * 2 + 1] = blocks[block + index];
      }
    }
    return bare;
  }
  return undefined;
}
