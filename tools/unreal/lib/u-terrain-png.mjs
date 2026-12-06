// Minimal PNG writer for the terrain exporter: 16-bit greyscale (UE Landscape heightmaps), 8-bit greyscale (weightmaps)
// and 8-bit RGB (previews).
//
// Why hand-written instead of pngjs: pngjs's 16-bit path takes native-endian samples and reads data.buffer without
// the byteOffset, so a pooled Buffer can silently write the wrong bytes. The PNG format is simple enough that writing
// it directly with zlib is shorter than guarding against that. The exporter decodes every file it writes again (with
// pngjs, an independent decoder) and compares every pixel, so a bug here cannot pass unnoticed.
import fs from 'node:fs'; import zlib from 'node:zlib';

const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length), td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  out.writeUInt32BE(data.length, 0); td.copy(out, 4); out.writeUInt32BE(crc32(td), 8 + data.length); return out;
}
// colorType 0 = grey, 2 = RGB. samples: Uint8Array (bitDepth 8) or Uint16Array (bitDepth 16), row-major, row 0 = top.
export function encodePNG(width, height, samples, { bitDepth = 8, colorType = 0 } = {}) {
  const ch = colorType === 2 ? 3 : 1, bps = bitDepth / 8, rowBytes = width * ch * bps;
  if (samples.length !== width * height * ch) throw new Error(`encodePNG: ${samples.length} samples for ${width}x${height}x${ch}`);
  const raw = Buffer.alloc((rowBytes + 1) * height);   // filter byte 0 (None) per row; zlib does the work
  for (let y = 0; y < height; y++) {
    const o = y * (rowBytes + 1) + 1, s = y * width * ch;
    if (bps === 1) raw.set(samples.subarray(s, s + width * ch), o);
    else for (let k = 0; k < width * ch; k++) raw.writeUInt16BE(samples[s + k], o + 2 * k);   // PNG is big-endian
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = bitDepth; ihdr[9] = colorType; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}
export const writePNG = (file, w, h, samples, opts) => fs.writeFileSync(file, encodePNG(w, h, samples, opts));

// RAW .r16: UE's other heightmap format, little-endian unsigned 16-bit, no header, row 0 = north (same as the PNG).
export function writeR16(file, samples) {
  const b = Buffer.alloc(samples.length * 2); for (let i = 0; i < samples.length; i++) b.writeUInt16LE(samples[i], 2 * i);
  fs.writeFileSync(file, b);
}

// Independent read-back with pngjs for verification. Returns { width, height, depth, data } with data the first
// channel of each pixel (pngjs expands to RGBA; with skipRescale 16-bit data comes back as a Uint16Array).
export async function readBackGrey(file) {
  const { PNG } = (await import('pngjs')).default;
  const p = PNG.sync.read(fs.readFileSync(file), { skipRescale: true });
  const n = p.width * p.height, d = p.depth === 16 ? new Uint16Array(n) : new Uint8Array(n);
  for (let i = 0; i < n; i++) d[i] = p.data[i * 4];
  return { width: p.width, height: p.height, depth: p.depth, data: d };
}
