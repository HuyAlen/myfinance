/** A store-only ZIP writer: enough for spreadsheets and photo backups, with no dependency.
 * Each file becomes its own Blob, so a large backup is not held as one array in memory. */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(data: Uint8Array) {
  let c = 0xffffffff;
  for (const byte of data) c = TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const UTF8_NAMES = 0x0800;
const DOS_DATE = ((2000 - 1980) << 9) | (1 << 5) | 1;

function record(size: number, fields: readonly [number, 2 | 4][]) {
  const bytes = new Uint8Array(size), view = new DataView(bytes.buffer);
  let at = 0;
  for (const [value, width] of fields) {
    if (width === 2) view.setUint16(at, value, true); else view.setUint32(at, value, true);
    at += width;
  }
  return bytes;
}

export function zipWriter() {
  const parts: Blob[] = [], directory: BlobPart[] = [];
  let offset = 0, directorySize = 0, count = 0;
  return {
    add(name: string, content: string | Uint8Array) {
      const path = new TextEncoder().encode(name);
      const data = typeof content === "string" ? new TextEncoder().encode(content) : content;
      const sum = crc32(data);
      const local = record(30, [[0x04034b50, 4], [20, 2], [UTF8_NAMES, 2], [0, 2], [0, 2], [DOS_DATE, 2], [sum, 4], [data.length, 4], [data.length, 4], [path.length, 2], [0, 2]]);
      directory.push(record(46, [[0x02014b50, 4], [20, 2], [20, 2], [UTF8_NAMES, 2], [0, 2], [0, 2], [DOS_DATE, 2], [sum, 4], [data.length, 4], [data.length, 4],
        [path.length, 2], [0, 2], [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]]), path);
      parts.push(new Blob([local, path, data as BlobPart]));
      offset += local.length + path.length + data.length;
      directorySize += 46 + path.length;
      count++;
    },
    finish(type = "application/zip") {
      const end = record(22, [[0x06054b50, 4], [0, 2], [0, 2], [count, 2], [count, 2], [directorySize, 4], [offset, 4], [0, 2]]);
      return new Blob([...parts, ...directory, end], { type });
    },
  };
}
