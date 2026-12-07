// Packs the Brisbane binaries for the wire (src/data/brisbane/pack.js has the format): public/data/brisbane/
//   ground.bin   -> ground.dp.gz     (whole file one Uint16 range)
//   class.bin    -> class.bin.gz     (plain: 2.1 MB -> 50 KB)
//   surfaces.bin -> surfaces.dp.gz   (vertex and index ranges; the tile table stays raw)
// The raw .bin files stay in public/ for the tools (tools/unreal, test scripts) and as the loader's fallback, but the
// build drops them from dist/ (vite.config.js), so the deploy carries only the packed ones. Run after build-map.mjs
// (which calls this); each file is round-tripped here and the script fails on any difference.
//   node tools/brisbane/pack-bins.mjs
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
import { unpack } from '../../src/data/brisbane/pack.js';

export async function packBins(dir) {
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'ground.json'), 'utf8')), S = meta.surf;
  const jobs = [
    ['ground.bin', 'ground.dp.gz', [[0, meta.nx * meta.nz]]],
    ['class.bin', 'class.bin.gz', []],
    ['surfaces.bin', 'surfaces.dp.gz', [[S.verts[0], S.verts[1] * 2], [S.index[0], S.index[1]]]],
  ];
  for (const [src, dst, ranges] of jobs) {
    const raw = fs.readFileSync(path.join(dir, src)), payload = Buffer.from(raw);
    for (const [off, n] of ranges) {
      if (off % 2 || off + 2 * n > raw.length) throw new Error(`${src}: bad range ${off} ${n}`);
      const v = new Uint16Array(raw.buffer.slice(raw.byteOffset + off, raw.byteOffset + off + 2 * n)); let p = 0;
      for (let i = 0; i < n; i++) { const d = (v[i] - p) & 0xffff; p = v[i]; payload[off + i] = d & 255; payload[off + n + i] = d >> 8; }
    }
    const head = Buffer.from(JSON.stringify({ len: raw.length, ranges })), hl = Buffer.alloc(4); hl.writeUInt32LE(head.length);
    const gz = zlib.gzipSync(Buffer.concat([hl, head, payload]), { level: 9 });
    const back = Buffer.from(await unpack(gz));
    if (!back.equals(raw)) throw new Error(`${src}: round trip differs`);
    fs.writeFileSync(path.join(dir, dst), gz);
    console.log(`${dst.padEnd(16)} ${(gz.length / 1e6).toFixed(2)} MB (from ${(raw.length / 1e6).toFixed(2)} MB)`);
  }
}
if (import.meta.url === 'file://' + process.argv[1]) await packBins(path.join(path.dirname(new URL(import.meta.url).pathname), '../../public/data/brisbane'));
