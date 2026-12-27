// a small zip writer, so downloading a logbook never goes through the server. photos and videos are
// already compressed, so files are stored as they are. each file's bytes stay in a Blob, which the
// browser can keep on disk
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

/** add files one at a time, then finish() gives the zip. keep one under 4 GB, the format's limit */
export function createZip() {
  const parts = [];
  const index = [];
  let at = 0;
  const head = (signature, size, fill) => {
    const v = new DataView(new ArrayBuffer(size));
    v.setUint32(0, signature, true);
    fill((offset, value, long) => (long ? v.setUint32(offset, value, true) : v.setUint16(offset, value, true)));
    return new Uint8Array(v.buffer);
  };
  return {
    get size() {
      return at;
    },
    /** day: "2026-12-24", the date the file shows in the zip */
    async add(name, blob, day) {
      const path = new TextEncoder().encode(name);
      const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
      const [y, m, d] = day.split('-').map(Number);
      const offset = at;
      // the fields both kinds of header share
      const shared = (put, from) => {
        put(from, 20); // version needed
        put(from + 2, 0x0800); // names are utf-8
        put(from + 6, 12 << 11); // noon
        put(from + 8, (Math.max(0, y - 1980) << 9) | (m << 5) | d);
        put(from + 10, crc, true);
        put(from + 14, blob.size, true);
        put(from + 18, blob.size, true);
        put(from + 22, path.length);
      };
      parts.push(head(0x04034b50, 30, (put) => shared(put, 4)), path, blob);
      at += 30 + path.length + blob.size;
      index.push(head(0x02014b50, 46, (put) => (put(4, 20), shared(put, 6), put(42, offset, true))), path);
    },
    finish() {
      const size = index.reduce((n, b) => n + b.length, 0);
      const count = index.length / 2;
      const end = head(0x06054b50, 22, (put) => (put(8, count), put(10, count), put(12, size, true), put(16, at, true)));
      return new Blob([...parts, ...index, end], { type: 'application/zip' });
    },
  };
}
