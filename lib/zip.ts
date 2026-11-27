/**
 * The little of a ZIP archive the module reads: the names in its central directory, and one file's
 * bytes. A game is often kept zipped, one file in each archive, as RetroPie plays it.
 */

/** A file in an archive, as its central directory says it. */
export type ZipEntry = { name: string; method: number; compressed: number; size: number; offset: number };

/** The most bytes an archive's end record and its comment take, which `centralDirectory` is given the last of. */
export const ZIP_TAIL = 22 + 0xffff;

const u16 = (bytes: Uint8Array, at: number) => bytes[at] | (bytes[at + 1] << 8);
const u32 = (bytes: Uint8Array, at: number) => (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0;

/** Where the central directory is, from the archive's last bytes (`tail`); undefined for no archive. */
export function centralDirectory(tail: Uint8Array): { offset: number; size: number } | undefined {
  for (let at = tail.length - 22; at >= 0; at--) {
    if (u32(tail, at) === 0x06054b50) return { offset: u32(tail, at + 16), size: u32(tail, at + 12) };
  }
  return undefined;
}

/** The files in a central directory, folders left out. */
export function zipEntries(directory: Uint8Array): ZipEntry[] {
  const entries: ZipEntry[] = [];
  for (let at = 0; at + 46 <= directory.length && u32(directory, at) === 0x02014b50;) {
    const nameLength = u16(directory, at + 28);
    const name = new TextDecoder().decode(directory.subarray(at + 46, at + 46 + nameLength));
    if (!name.endsWith('/')) {
      entries.push({ name, method: u16(directory, at + 10), compressed: u32(directory, at + 20), size: u32(directory, at + 24), offset: u32(directory, at + 42) });
    }
    at += 46 + nameLength + u16(directory, at + 30) + u16(directory, at + 32);
  }
  return entries;
}

/** The files in a whole archive, `bytes`. */
export function entriesOf(bytes: Uint8Array): ZipEntry[] {
  const tailStart = Math.max(0, bytes.length - ZIP_TAIL);
  const directory = centralDirectory(bytes.subarray(tailStart));
  return directory ? zipEntries(bytes.subarray(directory.offset, directory.offset + directory.size)) : [];
}

/** `entry`'s bytes out of the whole archive `bytes`: stored, or deflated. */
export async function extract(bytes: Uint8Array, entry: ZipEntry): Promise<Uint8Array<ArrayBuffer>> {
  const start = entry.offset + 30 + u16(bytes, entry.offset + 26) + u16(bytes, entry.offset + 28);
  const data = bytes.slice(start, start + entry.compressed);
  if (entry.method === 0) return data;
  if (entry.method !== 8) throw new Error(`${entry.name} is compressed in a way the module does not read (method ${entry.method})`);
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
