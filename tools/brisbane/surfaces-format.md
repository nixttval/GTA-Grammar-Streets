# surfaces.bin, version 2

Written by `tools/brisbane/build-map.mjs` and described by the `surf` key of `public/data/brisbane/ground.json`.
It holds the road, footpath (walk), path and rail-ballast triangles and the kerb edges. Heights are NOT stored:
every vertex is draped at `terrainY(x, z) + lift[kind]` (`ground.json` `lift`; kerbs build their own face, see below).

Version 1 (Float32 x,z triangle soup with `ground.json` `surfaces` ranges) is gone. `ground.json` no longer has a
`surfaces` key, so an old loader throws on `Object.entries(undefined)` instead of drawing garbage.

## ground.json `surf`

```json
"surf": { "version": 2, "file": "surfaces.bin", "tile": 64, "unit": 0.001,
          "kinds": ["road", "walk", "path", "ballast", "kerb"],
          "table": [0, nTiles], "verts": [vertsByteOffset, nVerts], "index": [indexByteOffset, nIndices] }
```

Each `[a, b]` pair is `[byte offset into surfaces.bin, element count]`. All values are little-endian.

## Sections

| Section | Type | Elements | Meaning |
|---|---|---|---|
| table | Int32 | `nTiles * 7` | one row per (kind, tile): `kind, tx, tz, vFirst, vCount, iFirst, iCount` |
| verts | Uint16 | `nVerts * 2` | `qx, qz` per vertex: millimetres from the tile's corner |
| index | Uint16 | `nIndices` | vertex numbers, relative to the row's `vFirst` |

- `kind` is an index into `surf.kinds`.
- The tile's corner is `(tx * tile, tz * tile)` in local metres. A vertex is
  `x = tx * tile + qx * unit`, `z = tz * tile + qz * unit` (qx, qz run 0..64000, both ends included).
- The row's vertices are `verts[2 * vFirst .. 2 * (vFirst + vCount))`; its indices are
  `index[iFirst .. iFirst + iCount)`, each `< vCount`.
- Rows are sorted by kind, then tz, then tx. A kind can have no rows. A tile has at most one row per kind.
- Vertices are welded within a row only. A vertex on a tile edge is repeated in the neighbouring tile's row with the
  same world position (exact to the millimetre).

### Triangle kinds (road, walk, path, ballast)

- `iCount` is a multiple of 3; each triple is one triangle.
- Winding: front face up. In plan, `(bx-ax)*(cz-az) - (bz-az)*(cx-ax) < 0` for every triangle (the same test
  `world/brisbane/index.js` used to flip triangles; with v2 it never needs to flip).
- No triangle crosses a line of the 2 m ground lattice (`x = ground.x0 + 2i`, `z = ground.z0 + 2j`) or the diagonal
  of its cell that the near terrain mesh uses (`chunkGeo` in `world/brisbane/index.js`): cell (i, j) is split on
  (i, j)-(i+1, j+1) when `i + j` is even and on (i+1, j)-(i, j+1) when odd. Every surface triangle therefore lies
  in one ground triangle and, draped at its corners, IS that ground triangle's plane + lift.
- A ground triangle a surface fills completely is stored as that one triangle (its corners on the lattice). Partly
  covered ones are cut to the surface outline and triangulated. They meet in T-junctions; these are not cracks,
  because the height is linear along a ground triangle's edge.
- Drape: `y = terrainY(x, z) + lift[kind]` at each vertex. Normals as before (from terrainY).

### Kerb kind

- `iCount` is a multiple of 2; each pair `(i0, i1)` is one kerb edge, from P0 to P1, in the walk ring's order.
- The kerb face is built as before: corners `(P0, y0 - 0.45)`, `(P1, y1 - 0.45)`, `(P1, y1 + lift.walk)`,
  `(P0, y0 + lift.walk)`, with `yN = terrainY(PN)`. Normal `(dz, -dx) / len` (dx, dz = P1 - P0), horizontal; it
  points to the road side for road-to-footpath edges.
- Edges are cut where they cross the 2 m lattice or a cell diagonal (at most about 2.83 m long), so the kerb top meets the footpath's
  vertices. Consecutive edges of one ring chain end-to-start (also across tiles, by equal coordinates).
- Tile edges are lattice lines, so a kerb edge never crosses one: both ends lie in its row's tile (0..64000 mm).

## terrainY must interpolate the same triangles (ground.json `interp: 'tri2'`)

The surfaces are exact against the triangulated ground, not against a bilinear one. The level's `terrainY` (and any
CPU twin: groundY, furniture placement, puddles) must use the same rule, which the near terrain mesh already draws:

```js
export function terrainY(x, z) {
  let fx = (x - X0) / C, fz = (z - Z0) / C;
  fx = fx < 0 ? 0 : fx > NX - 1.0001 ? NX - 1.0001 : fx; fz = fz < 0 ? 0 : fz > NZ - 1.0001 ? NZ - 1.0001 : fz;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * NX + i;
  const a = F[k], b = F[k + 1], c = F[k + NX + 1], d = F[k + NX];   // (i,j) (i+1,j) (i+1,j+1) (i,j+1)
  if ((i + j) & 1) return u + v <= 1 ? a + (b - a) * u + (d - a) * v : c + (d - c) * (1 - u) + (b - c) * (1 - v);
  return u >= v ? a + (b - a) * u + (c - b) * v : a + (d - a) * v + (c - d) * u;
}
```

A bilinear-filtered height texture in a shader disagrees with this by up to the cell's twist at points off the
lattice. Vertex-interpolated `Ty` (the value at the surface's own vertices) agrees exactly.

Measured on the December 2026 build: drawn-surface height (the plane through the draped corners) minus `terrainY`,
at every triangle centroid and edge midpoint (scratch script, decoder exactly as below).

| kind | triangles | vs triangle terrainY: p99 / max | vs bilinear terrainY: p99 / max | near-mesh poke-through |
|---|---|---|---|---|
| road | 678,409 | 0.00 / 0.14 cm | 5.5 cm / 4.2 m | 0 |
| walk | 600,289 | 0.00 / 0.39 cm | 6.4 cm / 6.3 m | 0 |
| path | 244,419 | 0.00 / 3.2 cm | 17 cm / 12.4 m | 0 |
| ballast | 72,712 | 0.00 / 0.01 cm | 0.9 cm / 23 cm | 0 |

A few path triangles reach 2–3 cm against the triangle terrainY (p99 is 0.00 cm). The likely cause, not verified,
is clipper's centimetre rounding of cut points in very steep cells. The metre-scale bilinear outliers are in cells
with a 10–40 m step (checked for the worst five, all beside ponds). That table predates the pond fix: the build now
digs only rivers and creeks to -2.5 m, and each pond to its own `level` - 1.5 m (Roma Street Parklands' ponds sit
20–40 m up), so those steps are gone. Paths mapped at grade over the river (riverside boardwalks) still drape into
its bed. The far terrain chunks (8 m step) are not cut this way: they rise
above the surfaces over 1.3–2.2% of road, walk and ballast area and 9% of path area. That needs the far chunks to sink more
under the mask, or the surfaces to be hidden at that range.

## Decoder (reference)

```js
const meta = await (await fetch(BASE + 'ground.json')).json(), buf = await (await fetch(BASE + meta.surf.file)).arrayBuffer();
const S = meta.surf, T = new Int32Array(buf, S.table[0], S.table[1] * 7);
const V = new Uint16Array(buf, S.verts[0], S.verts[1] * 2), I = new Uint16Array(buf, S.index[0], S.index[1]);
// tiles[kind] = [{ tx, tz, x0, z0, xz: Float32Array (x, z pairs, metres), idx: Uint16Array }]
const tiles = Object.fromEntries(S.kinds.map((k) => [k, []]));
for (let r = 0; r < S.table[1]; r++) {
  const [kind, tx, tz, v0, nv, i0, ni] = T.subarray(r * 7, r * 7 + 7), x0 = tx * S.tile, z0 = tz * S.tile;
  const xz = new Float32Array(nv * 2);
  for (let k = 0; k < nv; k++) { xz[k * 2] = x0 + V[(v0 + k) * 2] * S.unit; xz[k * 2 + 1] = z0 + V[(v0 + k) * 2 + 1] * S.unit; }
  tiles[S.kinds[kind]].push({ tx, tz, x0, z0, xz, idx: I.subarray(i0, i0 + ni) });
}
```

`Int32Array` needs a 4-byte-aligned offset: the table is at byte 0. `Uint16Array` needs 2-byte alignment, which
`verts` and `index` have. Total size is 17.8 MB: 1.63 M vertices, 1.6 M triangles and 0.38 M kerb edges in the December 2026 build.

The 1 m surface mask in `src/data/brisbane/index.js` can be rasterised from these triangles as before (per triangle,
then per tile). Triangles are small (at most 2 x 2 m), so the per-triangle bounding-box loop gets cheaper.
