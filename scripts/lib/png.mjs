// Tiny palette-PNG encoder for the share images (no extra dependency). The images are flat
// colors plus anti-aliased text, so a 256-color palette looks the same as full color and makes
// the file 2–3× smaller. Opaque images only (alpha is ignored).
import { deflate } from "node:zlib";
import { promisify } from "node:util";

const deflateAsync = promisify(deflate);

const CRC_TABLE = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "latin1");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/**
 * Encode RGBA pixels as an 8-bit palette PNG. Keeps the 256 most frequent colors; every other
 * color maps to its nearest palette entry (they're rare anti-aliasing shades).
 * @param {Uint8Array} rgba  width*height*4 bytes
 */
export async function encodePalettePng(rgba, width, height) {
  const n = width * height;
  // Colors as 24-bit keys (alpha dropped). Pixels repeat in long runs, so count runs, not pixels.
  // Uint32 view needs 4-byte alignment; copy if the buffer is not aligned.
  const src = rgba.byteOffset % 4 ? Uint8Array.from(rgba) : rgba;
  const px = new Uint32Array(src.buffer, src.byteOffset, n);
  const keys = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const v = px[i]; // little-endian: 0xAABBGGRR
    keys[i] = ((v & 0xff) << 16) | (v & 0xff00) | ((v >>> 16) & 0xff);
  }
  const counts = new Map();
  for (let i = 0; i < n; ) {
    const k = keys[i];
    let j = i + 1;
    while (j < n && keys[j] === k) j++;
    counts.set(k, (counts.get(k) ?? 0) + (j - i));
    i = j;
  }
  const palette = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 256).map(([k]) => k);
  const index = new Map(palette.map((k, i) => [k, i]));
  const nearest = (k) => {
    let best = 0, bestD = Infinity;
    const r = k >> 16, g = (k >> 8) & 255, b = k & 255;
    for (let i = 0; i < palette.length; i++) {
      const p = palette[i];
      const dr = r - (p >> 16), dg = g - ((p >> 8) & 255), db = b - (p & 255);
      const d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
      if (d < bestD) (bestD = d), (best = i);
    }
    index.set(k, best);
    return best;
  };

  // Scanlines: filter byte 0 (none) + one index byte per pixel.
  const raw = Buffer.alloc(height * (width + 1));
  let lastK = -1, lastI = 0;
  for (let y = 0, o = 0; y < height; y++) {
    raw[o++] = 0;
    for (let x = 0, i = y * width; x < width; x++, i++) {
      const k = keys[i];
      if (k !== lastK) (lastK = k), (lastI = index.get(k) ?? nearest(k));
      raw[o++] = lastI;
    }
  }
  const plte = Buffer.alloc(palette.length * 3);
  palette.forEach((k, i) => {
    plte[i * 3] = k >> 16;
    plte[i * 3 + 1] = (k >> 8) & 255;
    plte[i * 3 + 2] = k & 255;
  });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 3; // palette
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("PLTE", plte),
    chunk("IDAT", await deflateAsync(raw, { level: 6 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
