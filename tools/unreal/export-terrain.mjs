// Unreal Engine 5 Landscape export: heightmap (16-bit PNG + .r16), paint-layer weightmaps (8-bit PNG), the exact
// import settings (landscape.json), the uncarved 1 m height field other exporters can drape on, and a preview.
//
//   node tools/unreal/export-terrain.mjs [--out DIR] [--meshes DIR] [--lidar-dir DIR] [--no-lidar] [--lidar-epsg 7856]
//        [--road-depth 0.15] [--preview FILE] [--make-synthetic-lidar DIR]
//   Run AFTER export-meshes.mjs (it reads out/meshes/decks.bin); export-all.mjs runs everything in order.
//
// Layout and encoding come from coords.mjs (LANDSCAPE, heightToCode, landscapeActorUE): 2541 x 3811 nodes, 1 m apart,
// node (0, 0) at game (-1096, -1928), rows run south, columns east. Read the terrain section of docs/unreal/SETUP.md
// (between the <!-- BEGIN u-terrain --> / <!-- END u-terrain --> markers).
//
// HEIGHT SOURCE. Default: the game's repaired 2 m ground (load.mjs, tri2 interpolation), sampled at every 1 m node.
// If ELVIS LiDAR GeoTIFFs are in tools/brisbane/cache/lidar/ (or --lidar-dir), they replace it where they have data,
// blended into the 2 m field over 16 m at their coverage edge. River/pond beds the game digs (water cover) keep the
// lower of the two, because LiDAR returns the water surface or nothing there. NOTE: the road / footpath meshes and
// building bases are draped on the 2 m field; with LiDAR they must be re-draped on out/terrain/field.bin (the
// exporter warns loudly), or the carve below no longer guarantees anything.
//
// CARVE. Roads, footpaths, paths and ballast are separate meshes draped at terrainY + lift (2 / 17 / 5 / 6 cm). A
// landscape drawn from 1 m nodes disagrees with that tri2 surface wherever UE splits a quad on the other diagonal, so
// left alone it pokes through. Two tiers (all numbers measured and written to landscape.json):
//   tier 1, every node of every 1 m quad a surface overlaps at all: lowered just enough that the landscape, on either
//     diagonal, stays 1 cm (+ quantisation) under the mesh over the part of the quad the mesh covers (computed exactly:
//     both are piecewise planar, so the worst point is a vertex of the clipped pieces). It leaves the visible ground
//     beside a surface edge almost untouched (no lip at a road edge without a kerb face) and, unlike the earlier
//     half-twist rule, digs no metre-deep trenches beside paths that clip a corner of a twisted cliff quad;
//   tier 3, under bridge decks near the ground (out/meshes/decks.bin): nodes lowered only where they would pierce;
//   tier 2, nodes whose four quads are ALL fully covered: lowered so the landscape is >= ROAD_DEPTH (15 cm) below
//     the mesh top, so distant (coarser) landscape LODs and depth precision do not make the ground flicker through.
//   Only interior nodes sink the full depth, so the 15 cm never shows at an open edge.
import fs from 'node:fs'; import path from 'node:path';
import { load, fingerprint, CACHE, OUT, ROOT } from './load.mjs';
import { LANDSCAPE, landscapePixels, landscapeActorUE, heightToCode, codeToHeight, toUE } from './coords.mjs';
import { writePNG, writeR16, readBackGrey } from './lib/u-terrain-png.mjs';
import { findTiffs, resampleLidar, writeSyntheticTile } from './lib/u-terrain-lidar.mjs';
import { modelledRect, rectUE, insideBy, attributionText, SKIRT_DROP_M, SKIRT_FADE_M } from './lib/modelled.mjs';

const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; }, flag = (k) => args.includes(k);
const OUTD = path.resolve(arg('--out', path.join(OUT, 'terrain'))), LIDAR_DIR = path.resolve(arg('--lidar-dir', path.join(CACHE, 'lidar')));
const ROAD_DEPTH = +arg('--road-depth', 0.15), CLEAR = 0.01, Q = 1 / 256;   // Q: height step at Z scale 50
const PREVIEW = arg('--preview', path.join(OUTD, 'preview.png'));
const t0 = Date.now(), log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const r2 = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d, q = (a, p) => a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : null;

const L = LANDSCAPE, [NX, NZ] = landscapePixels(L), X0 = L.originX, Z0 = L.originZ, QX = NX - 1, QZ = NZ - 1, NQ = QX * QZ;
if (L.pixelM !== 1) throw new Error('export-terrain assumes 1 m pixels (coords.mjs LANDSCAPE.pixelM)');

const D = await load();
if (D.fallback) console.warn('!!! terrain exported from RAW data (no repairs); see the warning above');
const g = D.ground, ty = D.terrainY, lift = { ...D.lift };
const KINDS = ['road', 'walk', 'path', 'ballast'];
const RECT = modelledRect();

// ---- bridge decks from export-meshes (out/meshes/decks.bin): run export-meshes FIRST (export-all.mjs does) --------
// Ground-level ribbons (a way in a cutting, layer -1 / not raised) are draped like the surfaces, so they join the carve
// as extra kinds with their own lift; elevated decks only constrain the nodes under them that would pierce the deck
// top (lowered just enough, no trench). Without decks.bin the landscape pokes through low decks (review: 274 of
// 31,021 deck samples, worst -2.0 m).
const MESHD = path.resolve(arg('--meshes', path.join(OUT, 'meshes')));
let decks = null, deckInfo = { file: null, note: 'no out/meshes/decks.bin: run export-meshes.mjs first (export-all.mjs does); low bridge decks are NOT carved' };
{
  const f = path.join(MESHD, 'decks.bin'), mf = path.join(MESHD, 'manifest.json');
  if (fs.existsSync(f)) {
    const b = fs.readFileSync(f), F = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    const mm = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')) : null, now = fingerprint();
    const stale = mm ? Object.keys(mm.inputs || {}).filter((k) => (mm.inputs[k]?.sha256 || null) !== (now[k]?.sha256 || null)) : ['(no meshes manifest)'];
    if (stale.length) console.warn('!!! ' + f + ' comes from a mesh export of OTHER input files (' + stale.join(', ') + '): carving with it anyway; re-run export-meshes.mjs then this (export-all.mjs does both)');
    decks = { ribbons: new Map(), elevated: [] };
    for (let o = 0; o < F.length; o += 10) {
      const lf = F[o + 9];
      if (lf === lf) { const key = 'ribbon' + Math.round(lf * 1000); let r = decks.ribbons.get(key); if (!r) decks.ribbons.set(key, (r = { lift: lf, xz: [], n: 0 })); r.xz.push(F[o], F[o + 2], F[o + 3], F[o + 5], F[o + 6], F[o + 8]); r.n++; }
      else decks.elevated.push(o);
    }
    decks.F = F;
    // ribbons become surface kinds (one per lift) so every carve / verify step below treats them like surfaces.bin
    for (const [key, r] of decks.ribbons) { const xz = Float32Array.from(r.xz), idx = new Uint32Array(r.n * 3).map((_, i) => i); D.surfaces.tiles[key] = [{ xz, idx }]; lift[key] = r.lift; KINDS.push(key); }
    deckInfo = { file: path.relative(ROOT, f).split(path.sep).join('/'), sha256: (await import('node:crypto')).createHash('sha256').update(b).digest('hex').slice(0, 16), meshesManifestSays: mm?.decks?.sha256 || null, meshesInputsMatch: !stale.length, staleInputs: stale, triangles: F.length / 10, ribbonKinds: Object.fromEntries([...decks.ribbons].map(([k, r]) => [k, { lift: r.lift, tris: r.n }])), elevatedTris: decks.elevated.length };
    log('decks.bin', JSON.stringify({ ...deckInfo, staleInputs: undefined }));
  } else console.warn('!!! no ' + f + ': ' + deckInfo.note);
}

// ---- optional: write a synthetic LiDAR set for testing the reader (never into tools/brisbane/cache) ------------------
if (arg('--make-synthetic-lidar')) {
  const dir = path.resolve(arg('--make-synthetic-lidar')); fs.mkdirSync(dir, { recursive: true });
  // 1 km tiles, GDA2020 / MGA56, covering the middle of the map; heights = the game's ground (so the round trip can be
  // compared with it), and a nodata hole to exercise the fallback blend
  const { default: proj4 } = await import('proj4'); const { CRS } = await import('./lib/u-terrain-lidar.mjs'), { toLatLon } = await import('../brisbane/geo.mjs');
  const [lat, lon] = toLatLon(0, 0), [E, N] = proj4('WGS84', CRS[7856].def).forward([lon, lat]);
  const e0 = Math.floor(E / 1000) * 1000 - 1000, n0 = Math.ceil(N / 1000) * 1000 + 1000;
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
    const f = path.join(dir, `SYN_${e0 / 1000 + a}_${n0 / 1000 - b}_1m_MGA56.tif`);
    await writeSyntheticTile(f, { E0: e0 + a * 1000, N0: n0 - b * 1000, heightAt: arg('--synthetic-offset') ? (x, z) => ty(x, z) + +arg('--synthetic-offset') : ty, nodataIf: (x, z) => Math.hypot(x - 300, z + 300) < 60 });
    console.log('wrote', f);
  }
  process.exit(0);
}

// ---- 1. the uncarved height field on the landscape nodes --------------------------------------------------------
const H = new Float32Array(NX * NZ);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) H[j * NX + i] = ty(X0 + i, Z0 + j);   // clamps to the field edge outside it
const field = { minX: g.x0, maxX: g.x0 + (g.nx - 1) * g.cell, minZ: g.z0, maxZ: g.z0 + (g.nz - 1) * g.cell };
// the 1 m cover classes, area-averaged from the 2 m cells (class.bin is cell-centred, landscape nodes are points with
// a 1 m footprint: node at an even offset straddles 4 cells by a quarter each, an odd one sits in one cell)
const NCLS = 6, CF = Array.from({ length: NCLS }, () => new Float32Array(NX * NZ));
{
  const { cols, rows, data } = D.cls, cell = g.cell;
  const span = (p0) => { const out = []; const a = (p0 - 0.5) / cell, b = (p0 + 0.5) / cell; for (let c = Math.floor(a); c < b; c++) { const w = (Math.min(b, c + 1) - Math.max(a, c)) * cell; if (w > 1e-9) out.push([c, w]); } return out; };
  for (let j = 0; j < NZ; j++) {
    const sz = span(Z0 + j - g.z0);
    for (let i = 0; i < NX; i++) {
      const sx = span(X0 + i - g.x0), k = j * NX + i;
      for (const [cz, wz] of sz) for (const [cx, wx] of sx) {
        const c = data[Math.max(0, Math.min(rows - 1, cz)) * cols + Math.max(0, Math.min(cols - 1, cx))];
        CF[c][k] += wz * wx;
      }
    }
  }
}
const WATER = CF[2];
let heightSource = 'ground-2m-tri2', lidarInfo = null;
const lidarFiles = flag('--no-lidar') ? [] : findTiffs(LIDAR_DIR);
if (lidarFiles.length) {
  log(`LiDAR: ${lidarFiles.length} GeoTIFF(s) in ${LIDAR_DIR}`);
  const r = await resampleLidar(lidarFiles, { originX: X0, originZ: Z0, nx: NX, nz: NZ, step: 1 }, { assumeEpsg: arg('--lidar-epsg') ? +arg('--lidar-epsg') : undefined, log });
  // blend weight: 1 inside coverage, falling to 0 over 16 m at its edge (distance to nodata by two-pass chamfer)
  const BL = 16, dist = new Float32Array(NX * NZ);
  for (let k = 0; k < dist.length; k++) dist[k] = r.H[k] === r.H[k] ? 1e9 : 0;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i; if (i) dist[k] = Math.min(dist[k], dist[k - 1] + 1); if (j) dist[k] = Math.min(dist[k], dist[k - NX] + 1); if (i && j) dist[k] = Math.min(dist[k], dist[k - NX - 1] + 1.414); if (j && i < NX - 1) dist[k] = Math.min(dist[k], dist[k - NX + 1] + 1.414); }
  for (let j = NZ - 1; j >= 0; j--) for (let i = NX - 1; i >= 0; i--) { const k = j * NX + i; if (i < NX - 1) dist[k] = Math.min(dist[k], dist[k + 1] + 1); if (j < NZ - 1) dist[k] = Math.min(dist[k], dist[k + NX] + 1); if (i < NX - 1 && j < NZ - 1) dist[k] = Math.min(dist[k], dist[k + NX + 1] + 1.414); if (i && j < NZ - 1) dist[k] = Math.min(dist[k], dist[k + NX - 1] + 1.414); }
  const diffs = []; let used = 0;
  for (let k = 0; k < H.length; k++) {
    const v = r.H[k]; if (v !== v) continue;
    let w = Math.min(1, dist[k] / BL); w = w * w * (3 - 2 * w);
    const lv = WATER[k] > 0.25 ? Math.min(v, H[k]) : v;   // keep the game's dug river / pond beds
    if (k % 7 === 0) diffs.push(lv - H[k]);
    H[k] = H[k] + (lv - H[k]) * w; used++;
  }
  diffs.sort((a, b) => a - b);
  heightSource = 'lidar+ground-2m'; lidarInfo = { dir: path.relative(ROOT, LIDAR_DIR), tiles: r.tiles, nodesCovered: r.covered, nodesTotal: NX * NZ, blendEdgeM: BL, lidarMinusGround2m: { p01: r2(q(diffs, .01)), p50: r2(q(diffs, .5)), p99: r2(q(diffs, .99)) } };
  console.warn(`\n!!! LiDAR heights used on ${(100 * used / H.length).toFixed(1)}% of the landscape. The road / footpath / path / ballast meshes and the building bases are\n!!! still draped on the game's 2 m ground: re-export them draped on out/terrain/field.bin (lib/u-terrain-field.mjs) or they will float / sink\n!!! (LiDAR minus 2 m ground p1/p50/p99 = ${lidarInfo.lidarMinusGround2m.p01}/${lidarInfo.lidarMinusGround2m.p50}/${lidarInfo.lidarMinusGround2m.p99} m).\n`);
} else log(`no LiDAR GeoTIFFs in ${LIDAR_DIR}: using the game's repaired 2 m ground (tri2)`);
// The surfaces' own height: with the 2 m ground that is terrainY (exact on the lattice they were cut on); with LiDAR
// the meshes have to be re-draped on H, so the carve is computed against H in both cases.
const surfY = heightSource === 'ground-2m-tri2' ? ty : (x, z) => { const fx = x - X0, fz = z - Z0, i = Math.max(0, Math.min(QX - 1, fx | 0)), j = Math.max(0, Math.min(QZ - 1, fz | 0)), u = fx - i, v = fz - j, k = j * NX + i; return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + NX] * (1 - u) + H[k + NX + 1] * u) * v; };
log(`height field ${NX}x${NZ} from ${heightSource}`);

// ---- 2. surface coverage per 1 m quad (exact triangle / square clip areas, per kind) ------------------------------
const AREA = Object.fromEntries(KINDS.map((k) => [k, new Float32Array(NQ)]));
{
  const clip = (poly, axis, val, keepGreater) => {   // Sutherland-Hodgman against one axis-aligned line
    const out = []; for (let n = 0; n < poly.length; n++) {
      const p = poly[n], r = poly[(n + 1) % poly.length], ip = keepGreater ? p[axis] >= val : p[axis] <= val, ir = keepGreater ? r[axis] >= val : r[axis] <= val;
      if (ip) out.push(p); if (ip !== ir) { const t = (val - p[axis]) / (r[axis] - p[axis]); out.push(axis ? [p[0] + (r[0] - p[0]) * t, val] : [val, p[1] + (r[1] - p[1]) * t]); }
    } return out;
  };
  const polyArea = (p) => { let a = 0; for (let n = 0; n < p.length; n++) { const s = p[n], e = p[(n + 1) % p.length]; a += s[0] * e[1] - e[0] * s[1]; } return Math.abs(a) / 2; };
  for (const kind of KINDS) { const A = AREA[kind]; for (const { xz, idx } of D.surfaces.tiles[kind]) for (let n = 0; n < idx.length; n += 3) {
    const tri = [0, 1, 2].map((m) => [xz[idx[n + m] * 2] - X0, xz[idx[n + m] * 2 + 1] - Z0]);
    const i0 = Math.max(0, Math.floor(Math.min(tri[0][0], tri[1][0], tri[2][0]))), i1 = Math.min(QX - 1, Math.ceil(Math.max(tri[0][0], tri[1][0], tri[2][0])) - 1);
    const j0 = Math.max(0, Math.floor(Math.min(tri[0][1], tri[1][1], tri[2][1]))), j1 = Math.min(QZ - 1, Math.ceil(Math.max(tri[0][1], tri[1][1], tri[2][1])) - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      let p = clip(tri, 0, i, true); if (p.length < 3) continue; p = clip(p, 0, i + 1, false); if (p.length < 3) continue;
      p = clip(p, 1, j, true); if (p.length < 3) continue; p = clip(p, 1, j + 1, false); if (p.length < 3) continue;
      A[j * QX + i] += polyArea(p);
    }
  } }
}
const COVER = new Float32Array(NQ), MINLIFT = new Float32Array(NQ).fill(Infinity);
let overlapQuads = 0;
for (let o = 0; o < NQ; o++) { let s = 0; for (const k of KINDS) { const a = AREA[k][o]; if (a > 1e-6) { s += a; if (lift[k] < MINLIFT[o]) MINLIFT[o] = lift[k]; } } COVER[o] = s; if (s > 1.002) overlapQuads++; }
log('surface coverage per quad done');

// ---- 3. carve ----------------------------------------------------------------------------------------------------
// Node heights quantised as UE will store them; carving works on those so the guarantee holds for the file.
const Hq = new Float64Array(NX * NZ); for (let k = 0; k < Hq.length; k++) Hq[k] = codeToHeight(heightToCode(H[k]));
// Surface height at each node (what the mesh's own plane gives at the node). With tri2 the node value IS terrainY
// there (1 m nodes lie on the 2 m lattice or on its cell edges / diagonals), so the twist rule below is exact.
const twistHalf = (o) => { const i = o % QX, j = (o / QX) | 0, k = j * NX + i; return Math.abs(Hq[k] + Hq[k + NX + 1] - Hq[k + 1] - Hq[k + NX]) / 2; };
const Hc = Float64Array.from(Hq), tier = new Uint8Array(NX * NZ);
// EXACT tier-1 need per quad (replaces "half the quad's twist", which dug metre-deep trenches beside paths that only
// clip a corner of a twisted cliff quad; review finding R1-6). Inside a quad UE draws two planar triangles split on
// one diagonal (which one is not known here, so both are checked); each surface triangle is planar too (cut on the
// tri2 lattice, so mesh y = terrainY + lift exactly). The landscape-minus-mesh difference is therefore linear on each
// piece of (surface triangle n quad) cut by the diagonal, and its maximum is at a vertex of those pieces: the clipped
// polygon's vertices plus where its edges cross the diagonal. NEED[o] = that maximum over both diagonals.
const NEED = new Float32Array(NQ).fill(-Infinity);
{
  const clip = (poly, axis, val, keepGreater) => { const out = []; for (let n = 0; n < poly.length; n++) { const p = poly[n], r = poly[(n + 1) % poly.length], ip = keepGreater ? p[axis] >= val : p[axis] <= val, ir = keepGreater ? r[axis] >= val : r[axis] <= val; if (ip) out.push(p); if (ip !== ir) { const t = (val - p[axis]) / (r[axis] - p[axis]); out.push(axis ? [p[0] + (r[0] - p[0]) * t, val] : [val, p[1] + (r[1] - p[1]) * t]); } } return out; };
  const landQ = (k, u, v, diag) => { const a = Hq[k], b = Hq[k + 1], c = Hq[k + NX + 1], d = Hq[k + NX]; if (diag) return u + v <= 1 ? a + (b - a) * u + (d - a) * v : c + (d - c) * (1 - u) + (b - c) * (1 - v); return u >= v ? a + (b - a) * u + (c - b) * v : a + (d - a) * v + (c - d) * u; };
  for (const kind of KINDS) for (const { xz, idx } of D.surfaces.tiles[kind]) for (let n = 0; n < idx.length; n += 3) {
    const tri = [0, 1, 2].map((m) => [xz[idx[n + m] * 2] - X0, xz[idx[n + m] * 2 + 1] - Z0]);
    const i0 = Math.max(0, Math.floor(Math.min(tri[0][0], tri[1][0], tri[2][0]))), i1 = Math.min(QX - 1, Math.ceil(Math.max(tri[0][0], tri[1][0], tri[2][0])) - 1);
    const j0 = Math.max(0, Math.floor(Math.min(tri[0][1], tri[1][1], tri[2][1]))), j1 = Math.min(QZ - 1, Math.ceil(Math.max(tri[0][1], tri[1][1], tri[2][1])) - 1);
    // the triangle's own plane (mesh y at its 3 corners = surfY + lift; linear inside)
    const yv = tri.map(([u, v]) => surfY(u + X0, v + Z0) + lift[kind]), det = (tri[1][0] - tri[0][0]) * (tri[2][1] - tri[0][1]) - (tri[2][0] - tri[0][0]) * (tri[1][1] - tri[0][1]);
    if (Math.abs(det) < 1e-12) continue;
    const ribbon = kind.startsWith('ribbon');
    const meshAt = (u, v) => { const a = ((u - tri[0][0]) * (tri[2][1] - tri[0][1]) - (tri[2][0] - tri[0][0]) * (v - tri[0][1])) / det, b = ((tri[1][0] - tri[0][0]) * (v - tri[0][1]) - (u - tri[0][0]) * (tri[1][1] - tri[0][1])) / det; return yv[0] + (yv[1] - yv[0]) * a + (yv[2] - yv[0]) * b; };
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      let p = clip(tri, 0, i, true); if (p.length < 3) continue; p = clip(p, 0, i + 1, false); if (p.length < 3) continue;
      p = clip(p, 1, j, true); if (p.length < 3) continue; p = clip(p, 1, j + 1, false); if (p.length < 3) continue;
      const o = j * QX + i, k = j * NX + i; let worst = NEED[o];
      // (bridge ribbons from decks.bin are 2 m strips, NOT cut on the lattice: their mesh follows terrainY + lift
      // inside the strip, so they keep the conservative half-twist rule)
      if (ribbon) { NEED[o] = Math.max(worst, twistHalf(o) - lift[kind]); continue; }
      const pts = p.slice();
      for (let m = 0; m < p.length; m++) { const A = p[m], B = p[(m + 1) % p.length];
        for (const f of [(q) => (q[0] - i) - (q[1] - j), (q) => (q[0] - i) + (q[1] - j) - 1]) { const fa = f(A), fb = f(B); if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) { const t = fa / (fa - fb); pts.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); } } }
      for (const [u, v] of pts) { const m = meshAt(u, v), uu = Math.min(1, Math.max(0, u - i)), vv = Math.min(1, Math.max(0, v - j)); const e = Math.max(landQ(k, uu, vv, 0), landQ(k, uu, vv, 1)) - m; if (e > worst) worst = e; }
      NEED[o] = worst;
    }
  }
}
// "Fully covered" = the kinds' clipped areas sum to the whole quad. Where two kinds overlap (sum > 1, ~30 k quads,
// e.g. a path triangle on top of a footpath) the sum overstates the union and a gap could hide, so such quads count
// as partly covered: they only get tier 1, and a 13 cm pit can never open under a hole in the meshes.
const isFull = (o) => COVER[o] >= 0.999 && COVER[o] <= 1.002;
let touchedQ = 0, fullQ = 0;
for (let o = 0; o < NQ; o++) {
  if (COVER[o] < 1e-6) continue; touchedQ++; if (isFull(o)) fullQ++;
  const i = o % QX, j = (o / QX) | 0, k = j * NX + i, need = NEED[o] + CLEAR + Q;   // (Q: the floor() to a code below)
  if (need <= 0) continue;
  for (const kk of [k, k + 1, k + NX, k + NX + 1]) { const v = Hq[kk] - need; if (Hc[kk] > v) { Hc[kk] = v; tier[kk] = 1; } }
}
let tier2 = 0;
for (let j = 1; j < NZ - 1; j++) for (let i = 1; i < NX - 1; i++) {
  const k = j * NX + i, os = [(j - 1) * QX + i - 1, (j - 1) * QX + i, j * QX + i - 1, j * QX + i];
  if (!os.every(isFull)) continue;
  // every point of the 4 quads is >= depth below the lowest mesh over them, whichever diagonal UE uses: a landscape
  // quad is a blend of corners, tri2 differs from that blend by at most half the quad's twist
  let lo = Infinity, tw = 0; for (const o of os) { lo = Math.min(lo, MINLIFT[o]); tw = Math.max(tw, twistHalf(o)); }
  const v = Hq[k] + lo - ROAD_DEPTH - tw - Q; if (Hc[k] > v) { Hc[k] = v; tier[k] = 2; tier2++; }
}
// elevated decks near the ground: every node of a quad the deck top overlaps stays CLEAR + Q under the lowest deck
// point over that quad (a landscape quad never rises above its highest corner, whichever diagonal UE draws)
let deckNodes = 0;
if (decks) {
  const F = decks.F, DMIN = new Float32Array(NQ).fill(Infinity);
  const clipT = (poly, axis, val, keepGreater) => { const out = []; for (let n = 0; n < poly.length; n++) { const p = poly[n], r = poly[(n + 1) % poly.length], ip = keepGreater ? p[axis] >= val : p[axis] <= val, ir = keepGreater ? r[axis] >= val : r[axis] <= val; if (ip) out.push(p); if (ip !== ir) { const t = (val - p[axis]) / (r[axis] - p[axis]); out.push(p.map((v, m) => v + (r[m] - v) * t)); } } return out; };
  for (const o of decks.elevated) {
    const tri = [0, 1, 2].map((m) => [F[o + m * 3] - X0, F[o + m * 3 + 2] - Z0, F[o + m * 3 + 1]]);   // [i, j, y]
    // (every deck: one high at its corners can still cross a cliff that rises above it between them; for a deck
    // well above the ground the rule below changes nothing)
    const i0 = Math.max(0, Math.floor(Math.min(tri[0][0], tri[1][0], tri[2][0]))), i1 = Math.min(QX - 1, Math.ceil(Math.max(tri[0][0], tri[1][0], tri[2][0])) - 1);
    const j0 = Math.max(0, Math.floor(Math.min(tri[0][1], tri[1][1], tri[2][1]))), j1 = Math.min(QZ - 1, Math.ceil(Math.max(tri[0][1], tri[1][1], tri[2][1])) - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      let p = clipT(tri, 0, i, true); if (p.length < 3) continue; p = clipT(p, 0, i + 1, false); if (p.length < 3) continue;
      p = clipT(p, 1, j, true); if (p.length < 3) continue; p = clipT(p, 1, j + 1, false); if (p.length < 3) continue;
      const o2 = j * QX + i; for (const v of p) if (v[2] < DMIN[o2]) DMIN[o2] = v[2];
    }
  }
  for (let o = 0; o < NQ; o++) {
    if (DMIN[o] === Infinity) continue;
    const i = o % QX, j = (o / QX) | 0, k = j * NX + i, lim = DMIN[o] - CLEAR - Q;
    for (const kk of [k, k + 1, k + NX, k + NX + 1]) if (Hc[kk] > lim) { Hc[kk] = lim; if (!tier[kk]) tier[kk] = 3; deckNodes++; }
  }
  log('elevated decks: nodes lowered under low decks', deckNodes);
}
// The skirt OUTSIDE the modelled rectangle sinks SKIRT_DROP_M (smoothstep over SKIRT_FADE_M): there Cesium shows Google's
// 3D Tiles and their own ground, and our landscape is only a backstop. Sunk, it stays under Google's ground even if
// the landscape hole layer (mask_outside_field.png) is never set up, so no z-fighting band.
let skirtNodes = 0;
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
  const d = -insideBy(RECT, X0 + i, Z0 + j); if (d <= 0) continue;
  const t = Math.min(1, d / SKIRT_FADE_M), k = j * NX + i; Hc[k] -= SKIRT_DROP_M * t * t * (3 - 2 * t); skirtNodes++;
}
const CODE = new Uint16Array(NX * NZ);
let clampLo = 0, clampHi = 0;
for (let k = 0; k < CODE.length; k++) { const c = 32768 + (Hc[k] - L.zOffsetM) * 12800 / L.scaleZ, f = Math.floor(c + 1e-6); if (f < 0) clampLo++; if (f > 65535) clampHi++; CODE[k] = Math.max(0, Math.min(65535, f)); }   // floor: never round a carved node back up
log(`carve: ${touchedQ} quads touched (${fullQ} fully covered, ${overlapQuads} with kinds overlapping), tier-2 nodes ${tier2}`);

// ---- 4. write the heightmap ------------------------------------------------------------------------------------------
fs.mkdirSync(OUTD, { recursive: true }); fs.mkdirSync(path.join(OUTD, 'weights'), { recursive: true });
writePNG(path.join(OUTD, 'heightmap.png'), NX, NZ, CODE, { bitDepth: 16 });
writeR16(path.join(OUTD, 'heightmap.r16'), CODE);
// the uncarved field (Float32 metres, row-major, row 0 north), for draping other meshes in LiDAR mode, and slopes
fs.writeFileSync(path.join(OUTD, 'field.bin'), Buffer.from(H.buffer, H.byteOffset, H.byteLength));
log('heightmap written');

// ---- 5. verify the heightmap FROM DISK --------------------------------------------------------------------------------
const back = await readBackGrey(path.join(OUTD, 'heightmap.png'));
let mism = 0; for (let k = 0; k < CODE.length; k++) if (back.data[k] !== CODE[k]) mism++;
const r16 = fs.readFileSync(path.join(OUTD, 'heightmap.r16')); let mismR = 0; for (let k = 0; k < CODE.length; k++) if (r16.readUInt16LE(2 * k) !== CODE[k]) mismR++;
if (back.width !== NX || back.height !== NZ || back.depth !== 16 || mism || mismR) throw new Error(`heightmap read-back mismatch: ${back.width}x${back.height}x${back.depth} png ${mism} r16 ${mismR}`);
const HD = new Float64Array(NX * NZ); for (let k = 0; k < HD.length; k++) HD[k] = codeToHeight(back.data[k]);
const landAt = (A, x, z, diag) => {   // landscape surface from node array A, UE drawing a quad split on diag 0 (00-11) or 1 (10-01)
  const fx = x - X0, fz = z - Z0, i = Math.max(0, Math.min(QX - 1, fx | 0)), j = Math.max(0, Math.min(QZ - 1, fz | 0)), u = fx - i, v = fz - j, k = j * NX + i;
  const a = A[k], b = A[k + 1], c = A[k + NX + 1], d = A[k + NX];
  if (diag) return u + v <= 1 ? a + (b - a) * u + (d - a) * v : c + (d - c) * (1 - u) + (b - c) * (1 - v);
  return u >= v ? a + (b - a) * u + (c - b) * v : a + (d - a) * v + (c - d) * u;
};
const verify = {};
{
  const BARY = []; for (let a = 0; a <= 4; a++) for (let b = 0; a + b <= 4; b++) BARY.push([a / 4, b / 4, 1 - a / 4 - b / 4]);
  for (const diag of [0, 1]) {
    const per = {};
    for (const kind of KINDS) {
      let n = 0, poke = 0, worst = -Infinity; const gaps = [];
      for (const { xz, idx } of D.surfaces.tiles[kind]) for (let t = 0; t < idx.length; t += 3) {
        const A = idx[t] * 2, B = idx[t + 1] * 2, C = idx[t + 2] * 2;
        for (const [wa, wb, wc] of BARY) {
          const x = wa * xz[A] + wb * xz[B] + wc * xz[C], z = wa * xz[A + 1] + wb * xz[B + 1] + wc * xz[C + 1];
          const gap = surfY(x, z) + lift[kind] - landAt(HD, x, z, diag); n++; if (gap < 0) poke++; if (-gap > worst) worst = -gap; if ((n & 15) === 0) gaps.push(gap);
        }
      }
      gaps.sort((p, r) => p - r);
      per[kind] = { samples: n, poke, atLeast14cmBelowFrac: r2(gaps.filter((v) => v >= 0.14).length / gaps.length, 4), minGapCm: r2(-worst * 100), gapCm: { p01: r2(q(gaps, .01) * 100), p10: r2(q(gaps, .1) * 100), p50: r2(q(gaps, .5) * 100), p90: r2(q(gaps, .9) * 100) } };
    }
    if (decks) {   // elevated deck tops (absolute heights) over the landscape
      const F = decks.F; let n = 0, poke = 0, worst = -Infinity; const gaps = [];
      for (const o of decks.elevated) for (const [wa, wb, wc] of BARY) {
        const x = wa * F[o] + wb * F[o + 3] + wc * F[o + 6], y = wa * F[o + 1] + wb * F[o + 4] + wc * F[o + 7], z = wa * F[o + 2] + wb * F[o + 5] + wc * F[o + 8];
        const gap = y - landAt(HD, x, z, diag); n++; if (gap < 0) poke++; if (-gap > worst) worst = -gap; if (gap < 1.5) gaps.push(gap);
      }
      gaps.sort((p, r) => p - r);
      per.elevatedDeck = { samples: n, poke, minGapCm: r2(-worst * 100), within1_5mSamples: gaps.length, gapCmWithin1_5m: { p01: r2(q(gaps, .01) * 100), p50: r2(q(gaps, .5) * 100) } };
    }
    verify['diag' + diag] = per;
  }
  // landscape's own error vs the source field away from surfaces, and what shows beside surfaces (dip off-surface)
  const err = [], dip = [];
  for (let n = 0; n < 1.5e6; n++) {
    const x = X0 + Math.random() * QX, z = Z0 + Math.random() * QZ, i = Math.floor(x - X0), j = Math.floor(z - Z0), o = j * QX + i;
    // (not under a bridge ribbon or a low deck, and not on the sunk skirt outside the modelled rectangle: those are
    // reported on their own)
    if (insideBy(RECT, x, z) < 0) continue;
    { const k = j * NX + i; if (tier[k] === 3 || tier[k + 1] === 3 || tier[k + NX] === 3 || tier[k + NX + 1] === 3) continue; }
    if (KINDS.length > 4 && KINDS.slice(4).some((kk) => AREA[kk][o] > 1e-6)) continue;
    if (COVER[o] > 1e-6) { if (!D.level?.maskAt?.(x, z)) dip.push(surfY(x, z) - landAt(HD, x, z, 0)); continue; }
    err.push(Math.abs(landAt(HD, x, z, 0) - surfY(x, z)));
  }
  err.sort((a, b) => a - b); dip.sort((a, b) => a - b);
  verify.openGroundVsSourceCm = { samples: err.length, p50: r2(q(err, .5) * 100), p99: r2(q(err, .99) * 100), max: r2(err.at(-1) * 100) };
  verify.dipBesideSurfacesCm = { note: 'ground in partly covered quads, not under a mesh (level.maskAt 1 m mask): how far the carve lowered what the player sees', samples: dip.length, p50: r2(q(dip, .5) * 100), p90: r2(q(dip, .9) * 100), p99: r2(q(dip, .99) * 100), over5cmFrac: r2(dip.filter((v) => v > 0.05).length / Math.max(1, dip.length), 4) };
  // coarser landscape LODs (UE halves the vertex count per LOD): point-decimated nodes vs the road centroids
  for (const step of [2, 4, 8]) {
    const nx = Math.floor(QX / step) + 1, nz = Math.floor(QZ / step) + 1, Hd = new Float64Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) Hd[j * nx + i] = HD[j * step * NX + i * step];
    const ld = (x, z) => { const fx = (x - X0) / step, fz = (z - Z0) / step, i = Math.min(nx - 2, fx | 0), j = Math.min(nz - 2, fz | 0), u = fx - i, v = fz - j, k = j * nx + i; const a = Hd[k], b = Hd[k + 1], c = Hd[k + nx + 1], d = Hd[k + nx]; return u >= v ? a + (b - a) * u + (c - b) * v : a + (d - a) * v + (c - d) * u; };
    const per = {}; for (const kind of KINDS) { let n = 0, p = 0, p10 = 0; for (const { xz, idx } of D.surfaces.tiles[kind]) for (let t = 0; t < idx.length; t += 3) { const A = idx[t] * 2, B = idx[t + 1] * 2, C = idx[t + 2] * 2, x = (xz[A] + xz[B] + xz[C]) / 3, z = (xz[A + 1] + xz[B + 1] + xz[C + 1]) / 3, d = ld(x, z) - (surfY(x, z) + lift[kind]); n++; if (d > 0) p++; if (d > 0.1) p10++; } per[kind] = { pokeFrac: r2(p / n, 4), over10cmFrac: r2(p10 / n, 4) }; }
    verify['lod' + step + 'm'] = per;
  }
}
const depthHist = (() => { const d = []; let t1 = 0, t3 = 0; for (let k = 0; k < Hc.length; k++) if (tier[k]) { d.push(Hq[k] - Hc[k]); if (tier[k] === 1) t1++; if (tier[k] === 3) t3++; } d.sort((a, b) => a - b); return { nodes: d.length, tier1: t1, tier2, underElevatedDeckOnly: t3, cm: { p10: r2(q(d, .1) * 100), p50: r2(q(d, .5) * 100), p90: r2(q(d, .9) * 100), p99: r2(q(d, .99) * 100), max: r2((d.at(-1) || 0) * 100) } }; })();
log('verified heightmap from disk', JSON.stringify(verify.diag0.road));

// ---- 6. weightmaps -----------------------------------------------------------------------------------------------------
// Per node fractions in [0,1], then normalised so the layers sum to EXACTLY 255 per pixel (UE weight-blended layers
// renormalise anyway, but an exact sum makes the import deterministic and keeps the PNGs honest).
const LAYERS = [
  { name: 'L_Grass', rule: 'cover class 1 (grass, lawn, parks, pitches), minus slope / water-edge / tree-shade / worn-edge shares' },
  { name: 'L_Paving', rule: 'cover class 0 (paving: plazas, car parks, under buildings) and the ground under road + footpath meshes (hidden; gives the RVT blend a hard base)' },
  { name: 'L_Dirt', rule: 'ground under path meshes; grass / forest floor on slopes 22-35 deg (smoothstep); worn edge: half of the grass in quads a surface only partly covers' },
  { name: 'L_Gravel', rule: 'cover class 3 (rail ballast) and the ground under ballast meshes' },
  { name: 'L_Sand', rule: 'cover class 4 (sand: beaches, volleyball, playgrounds)' },
  { name: 'L_Mud', rule: 'cover class 2 (water: river / creek / pond beds) plus a 4 m water-edge band fading out (linear)' },
  { name: 'L_ForestFloor', rule: 'cover class 5 (wood) plus 60% under mapped tree crowns (r 4 m, 2.5 m for filler trees) on grass' },
  { name: 'L_Rock', rule: 'slope 35-50 deg (smoothstep) of the UNCARVED field, on anything not under a surface mesh' },
];
const W = Object.fromEntries(LAYERS.map((l) => [l.name, new Float32Array(NX * NZ)]));
{
  const blur = (A, sigma) => {   // separable gaussian, clamped edges
    const r = Math.ceil(sigma * 2.5), ker = []; let s = 0; for (let d = -r; d <= r; d++) { const w = Math.exp(-d * d / (2 * sigma * sigma)); ker.push(w); s += w; } for (let n = 0; n < ker.length; n++) ker[n] /= s;
    const T = new Float32Array(A.length);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { let v = 0; for (let d = -r; d <= r; d++) v += ker[d + r] * A[j * NX + Math.max(0, Math.min(NX - 1, i + d))]; T[j * NX + i] = v; }
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { let v = 0; for (let d = -r; d <= r; d++) v += ker[d + r] * T[Math.max(0, Math.min(NZ - 1, j + d)) * NX + i]; A[j * NX + i] = v; }
    return A;
  };
  // surface coverage at a node = mean of its 4 quads (each quad holds a quarter of the node's 1 m footprint)
  const nodeCov = (A) => { const out = new Float32Array(NX * NZ); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { let s = 0; for (const [di, dj] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < QX && jj < QZ) s += Math.min(1, A[jj * QX + ii]); } out[j * NX + i] = s / 4; } return out; };
  const cRoadWalk = nodeCov(AREA.road.map((v, o) => v + AREA.walk[o])), cPath = nodeCov(AREA.path), cBal = nodeCov(AREA.ballast);
  const partial = nodeCov(COVER.map((v) => (v > 1e-6 && v < 0.999 ? 1 : 0)));   // share of the node's footprint in partly covered quads
  // slope (degrees) from the uncarved field
  const slope = new Float32Array(NX * NZ);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i, dx = (H[j * NX + Math.min(NX - 1, i + 1)] - H[j * NX + Math.max(0, i - 1)]) / ((i > 0 && i < NX - 1) ? 2 : 1), dz = (H[Math.min(NZ - 1, j + 1) * NX + i] - H[Math.max(0, j - 1) * NX + i]) / ((j > 0 && j < NZ - 1) ? 2 : 1); slope[k] = Math.atan(Math.hypot(dx, dz)) * 180 / Math.PI; }
  // water-edge band: distance (m) to a node that is mostly water, chamfer
  const wd = new Float32Array(NX * NZ); for (let k = 0; k < wd.length; k++) wd[k] = WATER[k] > 0.5 ? 0 : 1e9;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i; if (i) wd[k] = Math.min(wd[k], wd[k - 1] + 1); if (j) wd[k] = Math.min(wd[k], wd[k - NX] + 1); if (i && j) wd[k] = Math.min(wd[k], wd[k - NX - 1] + 1.414); if (j && i < NX - 1) wd[k] = Math.min(wd[k], wd[k - NX + 1] + 1.414); }
  for (let j = NZ - 1; j >= 0; j--) for (let i = NX - 1; i >= 0; i--) { const k = j * NX + i; if (i < NX - 1) wd[k] = Math.min(wd[k], wd[k + 1] + 1); if (j < NZ - 1) wd[k] = Math.min(wd[k], wd[k + NX] + 1); if (i < NX - 1 && j < NZ - 1) wd[k] = Math.min(wd[k], wd[k + NX + 1] + 1.414); if (i && j < NZ - 1) wd[k] = Math.min(wd[k], wd[k + NX - 1] + 1.414); }
  // tree shade: crown discs splatted at 1 m
  const shade = new Float32Array(NX * NZ);
  for (const t of D.map.trees || []) {
    const [x, z] = t, filler = t.length <= 3, r = filler ? 2.5 : 4, ci = Math.round(x - X0), cj = Math.round(z - Z0);
    for (let dj = -Math.ceil(r); dj <= Math.ceil(r); dj++) for (let di = -Math.ceil(r); di <= Math.ceil(r); di++) { const ii = ci + di, jj = cj + dj; if (ii < 0 || jj < 0 || ii >= NX || jj >= NZ) continue; const d = Math.hypot(X0 + ii - x, Z0 + jj - z); if (d <= r) shade[jj * NX + ii] = Math.max(shade[jj * NX + ii], d < r - 1 ? 1 : r - d); }
  }
  const ss = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let k = 0; k < NX * NZ; k++) {
    let grass = CF[1][k], pave = CF[0][k], gravel = CF[3][k], sand = CF[4][k], mud = CF[2][k], forest = CF[5][k], dirt = 0, rock = 0;
    // under meshes: replace whatever the class said for the covered share
    const cov = Math.min(1, cRoadWalk[k] + cPath[k] + cBal[k]), free = 1 - cov;
    grass *= free; pave *= free; gravel *= free; sand *= free; mud *= free; forest *= free;
    pave += cRoadWalk[k]; dirt += cPath[k]; gravel += cBal[k];
    // worn edge beside a surface edge (only where it is grass)
    const worn = 0.5 * partial[k] * grass; grass -= worn; dirt += worn;
    // water edge band (grass and forest floor turn to mud near the water)
    if (wd[k] > 0 && wd[k] < 4) { const m = 1 - wd[k] / 4, a = grass * m, b = forest * m; grass -= a; forest -= b; mud += a + b; }
    // tree shade on grass
    const sh = 0.6 * shade[k] * grass; grass -= sh; forest += sh;
    // slopes (not under meshes)
    const s = slope[k], rk = ss(35, 50, s) * free, dt = ss(22, 35, s) * (1 - ss(35, 50, s)) * free;
    const soft = grass + forest + sand; if (soft > 0) { const take = Math.min(soft, dt + rk), f = take / soft; grass -= grass * f; forest -= forest * f; sand -= sand * f; dirt += take * (dt / Math.max(1e-6, dt + rk)); rock += take * (rk / Math.max(1e-6, dt + rk)); }
    const pv = Math.min(pave, rk * pave); pave -= pv; rock += pv;   // steep paved cells (repair cliffs) read as rock walls
    W.L_Grass[k] = grass; W.L_Paving[k] = pave; W.L_Dirt[k] = dirt; W.L_Gravel[k] = gravel; W.L_Sand[k] = sand; W.L_Mud[k] = mud; W.L_ForestFloor[k] = forest; W.L_Rock[k] = rock;
  }
  for (const l of LAYERS) blur(W[l.name], 0.75);   // softens the 2 m class stair-steps; the material adds noise on top
}
const W8 = Object.fromEntries(LAYERS.map((l) => [l.name, new Uint8Array(NX * NZ)]));
{
  const n = LAYERS.length, f = new Float32Array(n), b = new Int32Array(n);
  for (let k = 0; k < NX * NZ; k++) {
    let s = 0; for (let m = 0; m < n; m++) { f[m] = Math.max(0, W[LAYERS[m].name][k]); s += f[m]; }
    if (s <= 1e-6) { f.fill(0); f[0] = 1; s = 1; }
    let tot = 0, big = 0; for (let m = 0; m < n; m++) { b[m] = Math.floor(f[m] / s * 255); tot += b[m]; if (f[m] > f[big]) big = m; }
    b[big] += 255 - tot;   // remainder to the largest layer: exact sum 255
    for (let m = 0; m < n; m++) W8[LAYERS[m].name][k] = b[m];
  }
}
// Optional visibility-layer source (not one of the 255-sum paint layers): 255 outside the game's 2 m field, where the
// landscape only repeats the field's edge heights (the streaks in the preview). The Cesium clip polygon (the UE side)
// decides what really shows; use this to punch landscape holes there so the Google tiles / Cesium terrain show
// instead of a clamped skirt, except under the buildings that overhang the field (kept: 8 m around their rings).
{
  const M = new Uint8Array(NX * NZ);
  // (a node is a hole when it is outside the modelled rectangle; the mesh exporter keeps only buildings wholly
  // inside it, so no building needs ground out there and the hole is a plain rectangle frame)
  let holes = 0; for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (insideBy(RECT, X0 + i, Z0 + j) < 0) { M[j * NX + i] = 255; holes++; }
  writePNG(path.join(OUTD, 'weights', 'mask_outside_field.png'), NX, NZ, M);
  var outsideMask = { file: 'weights/mask_outside_field.png', rule: '255 outside the MODELLED RECTANGLE (lib/modelled.mjs, = modelledRect below), 0 inside. Source for a Landscape Visibility (hole) layer so Google\'s 3D Tiles show there; optional, because that skirt is also sunk ' + SKIRT_DROP_M + ' m (skirt below). (File name kept from earlier exports.)', holePixels: holes };
}
const layerStats = {};
for (const l of LAYERS) {
  const file = path.join(OUTD, 'weights', l.name + '.png'); writePNG(file, NX, NZ, W8[l.name]);
  const rb = await readBackGrey(file); let bad = 0, sum = 0; for (let k = 0; k < NX * NZ; k++) { if (rb.data[k] !== W8[l.name][k]) bad++; sum += rb.data[k]; }
  if (bad || rb.width !== NX || rb.height !== NZ) throw new Error('weightmap read-back mismatch ' + l.name);
  layerStats[l.name] = { file: 'weights/' + l.name + '.png', rule: l.rule, shareOfArea: r2(sum / 255 / (NX * NZ), 4), bytes: fs.statSync(file).size };
}
{ let badSum = 0; for (let k = 0; k < NX * NZ; k++) { let s = 0; for (const l of LAYERS) s += W8[l.name][k]; if (s !== 255) badSum++; } if (badSum) throw new Error('weights do not sum to 255 at ' + badSum + ' pixels'); }
log('weightmaps written and read back');

// ---- 7. landscape.json: the exact UE import settings ------------------------------------------------------------
const actor = landscapeActorUE(L);
let minC = 65535, maxC = 0; for (const c of CODE) { if (c < minC) minC = c; if (c > maxC) maxC = c; }
const fileInfo = (f) => ({ file: f, bytes: fs.statSync(path.join(OUTD, f)).size });
const manifest = {
  generator: 'tools/unreal/export-terrain.mjs', generated: new Date().toISOString(), source: D.source, fallback: D.fallback || null, inputs: fingerprint(),
  heightSource, lidar: lidarInfo, lidarExpected: { dir: 'tools/brisbane/cache/lidar/ (*.tif, any subfolder)', crs: 'EPSG:7856 GDA2020 / MGA zone 56 (EPSG:28356 GDA94 / MGA56 also read; CRS taken from each file\'s GeoKeys)', heights: 'metres AHD, bare earth DEM, Float32, nodata from GDAL_NODATA tag' },
  coords: 'game metres (x east, y up, z south) -> UE cm X = 100x (east), Y = 100z (south), Z = 100y (up); tools/unreal/coords.mjs',
  heightmap: { png: fileInfo('heightmap.png'), r16: { ...fileInfo('heightmap.r16'), format: 'little-endian uint16, no header, row-major, row 0 = north edge' }, format: 'PNG 16-bit greyscale, big-endian samples, row 0 = north (game -z / UE -Y), column 0 = west', width: NX, height: NZ, codeRange: [minC, maxC], heightRangeM: [r2(codeToHeight(minC), 3), r2(codeToHeight(maxC), 3)], clamped: { low: clampLo, high: clampHi } },
  ueImport: {
    note: 'Landscape Mode > Manage > New > Import from File. Enter these exactly, after choosing the file (UE fills the resolution and suggests its own section settings; overwrite them). The location below is what lines the landscape up with the meshes and Cesium; if UE pre-fills Z 100 cm, that would lift everything by 1 m.',
    heightmapFile: 'heightmap.png',
    sectionSizeQuads: L.quadsPerSection, sectionsPerComponent: `${L.sectionsPerComponent}x${L.sectionsPerComponent}`, componentCount: [L.componentsX, L.componentsY], totalComponents: L.componentsX * L.componentsY,
    overallResolution: [NX, NZ], quadsPerComponent: L.quadsPerSection * L.sectionsPerComponent,
    location: actor.location, rotation: [0, 0, 0], scale: actor.scale,
    locationIsCorner: 'location = UE position of heightmap pixel (0,0) (north-west corner) = the Landscape ACTOR location after import. The New Landscape panel\'s Location field is (recalled from the engine source, unverified here) the CENTRE of the new landscape: type panelLocation there. ue/landscape.py after_import() moves the landscape (and its streaming proxies) to this corner whichever way the panel took it, and checks expectedBoundsUE_cm.',
    panelLocation: [actor.location[0] + QX * L.scaleXY / 2, actor.location[1] + QZ * L.scaleXY / 2, actor.location[2]],
    centreUE_cm: [actor.location[0] + QX * L.scaleXY / 2, actor.location[1] + QZ * L.scaleXY / 2, actor.location[2]],
    sizeUE_cm: [QX * L.scaleXY, QZ * L.scaleXY], sizeM: [QX, QZ],
    heightDatum: { code32768: `UE Z = ${actor.location[2]} cm = game y ${L.zOffsetM} m (~AHD 0 m, mean sea level)`, formula: `Z_cm = location.Z + (code - 32768) / 128 * scale.Z = (code - 32768) * ${L.scaleZ / 128} cm`, stepCm: L.scaleZ / 128, rangeM: [r2(-32768 * L.scaleZ / 12800, 3), r2(32767 * L.scaleZ / 12800, 3)] },
    expectedBoundsUE_cm: { min: [actor.location[0], actor.location[1], r2(codeToHeight(minC) * 100, 1)], max: [actor.location[0] + QX * L.scaleXY, actor.location[1] + QZ * L.scaleXY, r2(codeToHeight(maxC) * 100, 1)] },
    pixelToGame: `game x = ${X0} + column, game z = ${Z0} + row (metres)`, gameOriginPixel: [-X0, -Z0],
    worldPartition: 'In a World Partition level UE splits the landscape into streaming proxies on import (the New Landscape panel shows the proxy grid size; the default is fine). It is still one Landscape, placed by the location above.',
    nanite: 'Landscape details > Nanite > Enable Nanite, then Build > Build Nanite (coarse non-Nanite LODs poke through road meshes, see verify.lod*m). UNTESTED here whether Nanite landscape keeps enough detail at range to stop that.',
  },
  layers: Object.fromEntries(LAYERS.map((l) => [l.name, layerStats[l.name]])),
  holeMask: outsideMask,
  modelledRect: { game: RECT, ue: rectUE(RECT), note: 'The area our meshes, props and lanes cover. Cesium clip polygon = this rectangle (ue/cesium_setup.py reads it from here). Outside it the landscape is a sunk skirt (and optionally a hole).' },
  skirt: { dropM: SKIRT_DROP_M, fadeM: SKIRT_FADE_M, nodes: skirtNodes, rule: 'nodes outside the modelled rectangle lowered by dropM * smoothstep(distance outside / fadeM)' },
  decks: { ...deckInfo, elevatedNodesLowered: deckNodes },
  attribution: attributionText(D.map),
  layerNotes: 'Weight-blended layers (not "No Weight-Blending"). The 8 PNGs sum to exactly 255 at every pixel. Create a LandscapeLayerInfo per name (right-click the layer > Create Layer Info > Weight-Blended) and import each PNG onto its layer. Same resolution and orientation as the heightmap.',
  carve: { method: 'tier 1: every node of a quad any surface overlaps, lowered by the EXACT amount the landscape (either diagonal) rises above the mesh over the covered part of that quad, + 1 cm + 1/256 m (bridge ribbons: the quad\'s half-twist rule); tier 2: nodes whose 4 quads are fully covered, lowered >= roadDepth below the lowest mesh over them', roadDepthM: ROAD_DEPTH, clearanceM: CLEAR, quadsTouched: touchedQ, quadsFullyCovered: fullQ, quadsWithKindOverlap: overlapQuads, depthBelowUncarved: depthHist, meshLiftM: lift, meshesNeedSkirts: 'no: open edges keep tier-1 clearance (see verify.dipBesideSurfacesCm)' },
  verify,
  field: { file: 'field.bin', format: 'Float32 little-endian metres, uncarved height at every landscape node, same grid as the heightmap', width: NX, height: NZ, originGame: [X0, Z0], stepM: 1, use: 'drape meshes on this when heightSource is LiDAR (lib/u-terrain-field.mjs)' },
  preview: path.relative(OUTD, PREVIEW).startsWith('..') ? PREVIEW : path.relative(OUTD, PREVIEW),
  gameField: { ...field, cell: g.cell, interp: 'tri2' },
};
fs.writeFileSync(path.join(OUTD, 'landscape.json'), JSON.stringify(manifest, null, 1));
log('landscape.json written');

// ---- 8. preview: hillshade x layer colours, half resolution, plus a 1:1 crop of the CBD -----------------------------
{
  const COL = { L_Grass: [92, 130, 62], L_Paving: [168, 166, 160], L_Dirt: [139, 108, 72], L_Gravel: [118, 104, 96], L_Sand: [222, 204, 150], L_Mud: [74, 70, 58], L_ForestFloor: [58, 78, 40], L_Rock: [130, 120, 112] };
  const shadeAt = (k, i, j) => {   // NW light, from the CARVED heights so the carve shows
    const dx = HD[j * NX + Math.min(NX - 1, i + 1)] - HD[j * NX + Math.max(0, i - 1)], dz = HD[Math.min(NZ - 1, j + 1) * NX + i] - HD[Math.max(0, j - 1) * NX + i];
    const nx = -dx * 1.5, nz = -dz * 1.5, ny = 2, l = Math.hypot(nx, ny, nz), lx = -0.5, ly = 0.7, lz = -0.5, ll = Math.hypot(lx, ly, lz);
    return Math.max(0.25, (nx * lx + ny * ly + nz * lz) / (l * ll));
  };
  const px = (i, j, out, o) => { const k = j * NX + i; let r = 0, gg = 0, b = 0; for (const l of LAYERS) { const w = W8[l.name][k] / 255, c = COL[l.name]; r += w * c[0]; gg += w * c[1]; b += w * c[2]; } const s = shadeAt(k, i, j) * 1.15; out[o] = Math.min(255, r * s); out[o + 1] = Math.min(255, gg * s); out[o + 2] = Math.min(255, b * s); };
  const S = 2, w = Math.floor(NX / S), h = Math.floor(NZ / S), img = new Uint8Array(w * h * 3);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(i * S, j * S, img, (j * w + i) * 3);
  // mark game (0,0) and the field outline in red
  const mark = (gx, gz) => { const i = Math.round((gx - X0) / S), j = Math.round((gz - Z0) / S); if (i >= 0 && j >= 0 && i < w && j < h) { const o = (j * w + i) * 3; img[o] = 255; img[o + 1] = 0; img[o + 2] = 0; } };
  for (let d = -6; d <= 6; d++) { mark(d * S, 0); mark(0, d * S); }
  for (let x = field.minX; x <= field.maxX; x += S) { mark(x, field.minZ); mark(x, field.maxZ); } for (let z = field.minZ; z <= field.maxZ; z += S) { mark(field.minX, z); mark(field.maxX, z); }
  fs.mkdirSync(path.dirname(PREVIEW), { recursive: true });
  writePNG(PREVIEW, w, h, img, { colorType: 2 });
  // 1:1 crop, 400 x 400 m around Roma St / Albert St (game -100..300, -100..300), carve depth tinted blue
  const cw = 400, crop = new Uint8Array(cw * cw * 3), cx0 = -100, cz0 = -150;
  for (let j = 0; j < cw; j++) for (let i = 0; i < cw; i++) { const ii = cx0 - X0 + i, jj = cz0 - Z0 + j, o = (j * cw + i) * 3; px(ii, jj, crop, o); const k = jj * NX + ii, d = Hq[k] - Hc[k]; if (d > 0.005) { const t = Math.min(1, d / 0.2); crop[o] = crop[o] * (1 - t); crop[o + 1] = crop[o + 1] * (1 - 0.5 * t); crop[o + 2] = Math.min(255, crop[o + 2] * (1 - t) + 255 * t); } }
  const cropFile = PREVIEW.replace(/\.png$/, '_crop_cbd_1to1.png'); writePNG(cropFile, cw, cw, crop, { colorType: 2 });
  log('preview', PREVIEW, cropFile);
}
console.log(JSON.stringify({ out: OUTD, px: [NX, NZ], heightSource, carve: manifest.carve.depthBelowUncarved, verify: { road: verify.diag0.road, roadDiag1: verify.diag1.road, dip: verify.dipBesideSurfacesCm, lod2: verify.lod2m.road } }, null, 1));
