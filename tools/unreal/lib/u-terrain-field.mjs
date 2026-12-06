// Read the terrain exporter's uncarved 1 m height field (out/terrain/field.bin + landscape.json) so other exporters
// can drape meshes on the SAME ground the UE landscape was built from. This only matters when landscape.json
// heightSource is LiDAR: with the default 2 m ground, the game's terrainY (load.mjs) is the exact source and gives
// the same heights at the nodes.
//
//   const F = loadField();   F.heightSource; F.y(x, z) -> metres (game frame x east, z south)
//
// y() splits each 1 m quad on the (0,0)-(1,1) diagonal, like the exporter's verification. UE may split the other
// way; the carve leaves clearance for either (landscape.json verify.diag0 / diag1).
import fs from 'node:fs'; import path from 'node:path';
import { OUT } from '../load.mjs';

export function loadField(dir = path.join(OUT, 'terrain')) {
  const man = JSON.parse(fs.readFileSync(path.join(dir, 'landscape.json'), 'utf8')), f = man.field;
  const b = fs.readFileSync(path.join(dir, f.file)), H = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  if (H.length !== f.width * f.height) throw new Error(`field.bin has ${H.length} values, landscape.json says ${f.width}x${f.height}`);
  const [X0, Z0] = f.originGame, NX = f.width, NZ = f.height;
  const y = (x, z) => {
    let fx = x - X0, fz = z - Z0; fx = fx < 0 ? 0 : fx > NX - 1.0001 ? NX - 1.0001 : fx; fz = fz < 0 ? 0 : fz > NZ - 1.0001 ? NZ - 1.0001 : fz;
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * NX + i, a = H[k], bb = H[k + 1], c = H[k + NX + 1], d = H[k + NX];
    return u >= v ? a + (bb - a) * u + (c - bb) * v : a + (d - a) * v + (c - d) * u;
  };
  return { heightSource: man.heightSource, manifest: man, H, NX, NZ, X0, Z0, y };
}
