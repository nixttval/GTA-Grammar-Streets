// Decoder for the compressed Brisbane data files (tools/brisbane/pack-bins.mjs writes them): ground.dp.gz,
// class.bin.gz, surfaces.dp.gz. Cloudflare's static assets do not compress application/octet-stream, so the big
// binaries are gzip files we inflate ourselves (as street.bin always was), with the 16-bit arrays (heights, vertices,
// indices) stored as a running delta split into a low-byte plane and a high-byte plane, which gzip squeezes a further
// 30-60%. Inflating runs off the main thread (DecompressionStream); only the delta undo, a few ms, runs here.
//
// File = gzip( u32 header length | JSON header { len, ranges: [[byteOffset, uint16 count], ...] } | payload ). The payload
// is the original file's bytes, except that each range is [low bytes of count values][high bytes of count values] of the
// values' differences (mod 65536) from the one before (the first from 0). unpack() returns the original ArrayBuffer.
// A static server may send these files with Content-Encoding: gzip (it keys on the .gz name), in which case the browser
// has already inflated them: only inflate when the bytes still start with the gzip magic.
export async function gunzip(buf) {
  if (ArrayBuffer.isView(buf)) buf = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);   // (a Node Buffer from the tools)
  const m = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (!(m.length === 2 && m[0] === 0x1f && m[1] === 0x8b)) return buf;
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export async function unpack(gz) {
  const all = await gunzip(gz);
  if (all.byteLength < 8) throw new Error('packed file too short');
  const hl = new DataView(all).getUint32(0, true);
  if (hl > 1e6 || hl + 4 > all.byteLength) throw new Error('not a packed file (SPA fallback?)');
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(all, 4, hl))), base = 4 + hl;
  const out = new Uint8Array(head.len); out.set(new Uint8Array(all, base, head.len));
  let planes = null;
  for (const [off, n] of head.ranges) {
    if (!planes || planes.length < 2 * n) planes = new Uint8Array(2 * n);
    planes.set(out.subarray(off, off + 2 * n));
    const v = new Uint16Array(out.buffer, off, n); let p = 0;
    for (let i = 0; i < n; i++) { p = (p + (planes[i] | (planes[n + i] << 8))) & 0xffff; v[i] = p; }
  }
  return out.buffer;
}
