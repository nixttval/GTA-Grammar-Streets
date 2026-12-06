// Unreal Engine 5 placements and AI navigation graphs for Grammar Streets (Brisbane):
//   trees, every OSM furniture node, street lamps (OSM + generated), traffic signals (posts, lantern heads, phases),
//   street name signs, bus stops, the road LANE graph, the PEDESTRIAN graph and spawn points.
//
//   node tools/unreal/export-placements.mjs [--out DIR] [--map FILE.png] [--no-render]
//
// Output (out/placements/, everything in UE space: centimetres, X east, Y SOUTH, Z up, yaw in degrees turning +X
// toward +Y, i.e. clockwise seen from above; all through coords.mjs toUE / yawFromHeading):
//   manifest.json                 what is where, counts, asset keys and their conventions, validation results, inputs
//   instances/<AssetKey>.json     { asset, fields, instances: [[X, Y, Z, yawDeg, scale, cell], ...] } one per asset
//                                 key: the UE script makes one HierarchicalInstancedStaticMeshComponent per
//                                 (asset, cell). cell = the game's 256 m LOD cell id 'c<ix>_<iz>' (level.cellGrid),
//                                 the same ids as the mesh chunks SM_<Layer>_c<ix>_<iz>.
//   trees.json / .csv             per tree: palette key, species, genus, leaf type, height and crown (m), source
//   furniture.json / .csv         every map.json furniture node: kind, asset key (or null), ground Z, yaw facing the
//                                 road, road name, how the yaw was found
//   lamps.json / .csv             OSM and generated lamps: column kind (major 8.4 m / minor 6 m / power pole)
//   signals.json                  signalised junctions (arms, bearings, stop lines, phase groups, timings), mid-block
//                                 signal crossings, and the posts with their lantern heads (vehicle / pedestrian)
//   signs.json / .csv             street name blade posts at junction corners (road names, blade yaws)
//   bus_stops.json / .csv         stops (name, ref, routes, shelter / bench / bin / lit), pole and shelter positions
//   nav_lanes.json                lane graph: lanes (centre polylines, direction, speed, width) and connections at
//                                 nodes (turn type, junction, control, signal phase, curve polyline)
//   nav_peds.json                 pedestrian graph: vertices and undirected edges (walk, path, steps, crossing ...)
//   spawns.json / .csv            player (Gregory Tce at BGS), player car, respawn points, police and traffic spawns
//                                 on lanes, parked-car slots
//
// Heights: a placement's Z is the surface the game draws there: footpath / road / path / ballast mesh top
// (terrainY + lift) where the 1 m surface mask says so, else the bare ground (terrainY). The UE landscape is carved a
// little under the surface meshes (export-terrain.mjs), so off-surface items are also checked against the exported
// heightmap; the manifest reports both. Items on bridges and in tunnels are not on the terrain: 'yApprox'.
import fs from 'node:fs'; import path from 'node:path';
import { load, fingerprint, makeTerrainY, OUT, ROOT, CACHE } from './load.mjs';
import { toUE, fromUE, yawFromHeading, wrapDeg, codeToHeight, LANDSCAPE, landscapePixels } from './coords.mjs';
import { hashN, hashStr, r1, r2, r3, wrapPi, headingOf, leftOf, polyLen, pointAt, pointGrid, writeCSV, scc } from './lib/u-place-util.mjs';
import { PALETTE, paletteOf, pickBySetting, sizeOf, findBccTreeFiles, readBccTrees } from './lib/u-place-trees.mjs';
import { buildLaneGraph, buildPedGraph } from './lib/u-place-nav.mjs';
import { modelledRect, inRect, rectUE, attributionText } from './lib/modelled.mjs';

const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; }, flag = (k) => args.includes(k);
const OUTD = path.resolve(arg('--out', path.join(OUT, 'placements')));
const t0 = Date.now(), log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const D = 180 / Math.PI;
const q = (a, p) => (a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : null);

// ---- load the level and the street data ---------------------------------------------------------------------------
const Dl = await load();
if (Dl.fallback || !Dl.level) throw new Error('export-placements needs the game level module (src/data/brisbane/index.js); it failed: ' + Dl.fallback);
const L = Dl.level, map = L.map;
let SD;
try { const { makeStreetData } = await import('../../src/world/brisbane/streetdata.js'); SD = makeStreetData(L); }
catch (e) { console.error('!!! src/world/brisbane/streetdata.js failed in Node; the placements depend on it (kerbs, junctions, lanes). Fix or pin it, then re-run.'); throw e; }
const { laneModel } = await import('../../src/world/brisbane/streetdata.js');
log('level', Dl.source, 'streetdata', JSON.stringify({ runs: SD.runs.length, junctions: SD.junctions.length, crossings: SD.crossings.length, busStops: SD.busStops.length }));

const lift = L.groundField.lift, maskAt = L.maskAt, terrainY = L.terrainY;
const KIND = ['ground', 'road', 'walk', 'path', 'ballast'];
// the drawn surface at (x, z): mesh top where the 1 m mask has a surface, else bare ground
// ---- the ground Unreal will have, used to place everything (and to check it below) ---------------------------
// on a surface mesh (road / walk / path / ballast triangles from surfaces.bin, vertices at terrainY + lift, as the
// mesh exporter drapes them): the triangle's plane; elsewhere the exported LANDSCAPE (out/terrain heightmap, carved a
// little under the surfaces), taking the LOWER of its two quad diagonals so nothing floats (UE's split is not known
// here); without out/terrain, terrainY. Where the two diagonals differ by over 5 cm the item gets snap: true (let the
// UE script line-trace it down).
const g = Dl.ground, ty2 = makeTerrainY(g.F, g.x0, g.z0, g.nx, g.nz, g.cell), LIFTS = [0, lift.road, lift.walk, lift.path, lift.ballast];
const triIdx = new Map(), TB = 4;   // 4 m buckets of surface triangles, per kind
const kinds = ['road', 'walk', 'path', 'ballast'];
for (const k of kinds) for (const t of Dl.surfaces.tiles[k]) for (let n = 0; n + 2 < t.idx.length; n += 3) {
  const A = t.idx[n] * 2, B = t.idx[n + 1] * 2, C = t.idx[n + 2] * 2, xs = [t.xz[A], t.xz[B], t.xz[C]], zs = [t.xz[A + 1], t.xz[B + 1], t.xz[C + 1]];
  for (let i = Math.floor(Math.min(...xs) / TB); i <= Math.floor(Math.max(...xs) / TB); i++) for (let j = Math.floor(Math.min(...zs) / TB); j <= Math.floor(Math.max(...zs) / TB); j++) { const key = i * 100003 + j; (triIdx.get(key) || triIdx.set(key, []).get(key)).push([k, xs, zs]); }
}
const meshY = (x, z) => {   // the top surface mesh at (x, z) (later kinds win as the mask does: road over walk ...)
  const l = triIdx.get(Math.floor(x / TB) * 100003 + Math.floor(z / TB)); if (!l) return null; let best = null, rank = -1; const RK = { path: 0, ballast: 1, walk: 2, road: 3 };
  for (const [k, xs, zs] of l) {
    const d = (zs[1] - zs[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (zs[0] - zs[2]); if (Math.abs(d) < 1e-12) continue;
    const a = ((zs[1] - zs[2]) * (x - xs[2]) + (xs[2] - xs[1]) * (z - zs[2])) / d, b = ((zs[2] - zs[0]) * (x - xs[2]) + (xs[0] - xs[2]) * (z - zs[2])) / d, c = 1 - a - b;
    if (a < -1e-6 || b < -1e-6 || c < -1e-6) continue;
    if (RK[k] > rank) { rank = RK[k]; best = { kind: k, y: a * (ty2(xs[0], zs[0]) + lift[k]) + b * (ty2(xs[1], zs[1]) + lift[k]) + c * (ty2(xs[2], zs[2]) + lift[k]) }; }
  }
  return best;
};
// the carriageway is the visible top at (x, z): a road triangle there and no footpath / path triangle over it
// (where they overlap the footpath, 17 cm up, is what shows)
const onRoadTop = (x, z) => {
  const l = triIdx.get(Math.floor(x / TB) * 100003 + Math.floor(z / TB)); if (!l) return false; let road = false;
  for (const [k, xs, zs] of l) {
    const d = (zs[1] - zs[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (zs[0] - zs[2]); if (Math.abs(d) < 1e-12) continue;
    const a = ((zs[1] - zs[2]) * (x - xs[2]) + (xs[2] - xs[1]) * (z - zs[2])) / d, b = ((zs[2] - zs[0]) * (x - xs[2]) + (xs[0] - xs[2]) * (z - zs[2])) / d, c = 1 - a - b;
    if (a < -1e-6 || b < -1e-6 || c < -1e-6) continue; if (k === 'road') road = true; else if (k === 'walk' || k === 'path') return false;
  }
  return road;
};
// the exported landscape (out/terrain), both quad diagonals
// (--terrain DIR: another export-terrain output folder; default out/terrain)
const TERRAIN = path.resolve(arg('--terrain', path.join(OUT, 'terrain')));
let land = null, staleTerrain = null; const LJ = path.join(TERRAIN, 'landscape.json'), LR = path.join(TERRAIN, 'heightmap.r16');
if (fs.existsSync(LJ) && fs.existsSync(LR)) {
  const lj = JSON.parse(fs.readFileSync(LJ, 'utf8')), [W, H] = landscapePixels(LANDSCAPE), buf = fs.readFileSync(LR), Hm = new Uint16Array(W * H);
  for (let i = 0; i < W * H; i++) Hm[i] = buf.readUInt16LE(2 * i);
  const hAt = (i, j) => codeToHeight(Hm[Math.max(0, Math.min(H - 1, j)) * W + Math.max(0, Math.min(W - 1, i))]);
  land = { source: lj.heightSource, lidar: !!lj.lidar, at(x, z) { const fx = x - LANDSCAPE.originX, fz = z - LANDSCAPE.originZ, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = hAt(i, j), b = hAt(i + 1, j), c = hAt(i + 1, j + 1), d = hAt(i, j + 1);
    const d1 = u >= v ? a + (b - a) * u + (c - b) * v : a + (d - a) * v + (c - d) * u, d2 = u + v <= 1 ? a + (b - a) * u + (d - a) * v : c + (d - c) * (1 - u) + (b - c) * (1 - v); return [d1, d2]; } };
  // (the heightmap is another exporter's output: if it was made from other input files the off-surface Z is stale)
  const now = fingerprint(), stale = Object.keys(lj.inputs || {}).filter((f) => (lj.inputs[f]?.sha256 || null) !== (now[f]?.sha256 || null));
  land.inputsMatch = !stale.length; land.staleInputs = stale; land.heightmapSha256 = (await import('node:crypto')).createHash('sha256').update(buf).digest('hex').slice(0, 16); land.generated = lj.generated;
  if (stale.length && !flag('--allow-stale-terrain')) {
    // a stale heightmap would put Z on old ground: use the game's ground instead (and say so in the manifest)
    console.warn('!!! ' + TERRAIN + ' was exported from different input files (' + stale.join(', ') + '): NOT using it; Z off the surface meshes = terrainY. Re-run export-terrain.mjs, then this (or pass --allow-stale-terrain).');
    staleTerrain = { dir: TERRAIN, staleInputs: stale, generated: lj.generated }; land = null;
  }
  if (land && land.lidar) console.warn('!!! landscape.json says LiDAR heights: the placements use the 2 m game ground; re-drape (see export-terrain.mjs)');
}
const SNAP = new Set(), skey = (x, z) => Math.round(x * 100) + ':' + Math.round(z * 100);
const placeY = (x, z) => {
  const M = meshY(x, z); if (M) return M.y;
  if (land) { const [a, b] = land.at(x, z); if (Math.abs(a - b) > 0.05) SNAP.add(skey(x, z)); return Math.min(a, b); }
  return terrainY(x, z);
};
const cg = L.cellGrid;
const cellOf = (x, z) => { const ix = Math.max(0, Math.min(cg.nx - 1, Math.floor((x - cg.x0) / cg.size))), iz = Math.max(0, Math.min(cg.nz - 1, Math.floor((z - cg.z0) / cg.size))); return 'c' + ix + '_' + iz; };
const UE = (x, y, z) => toUE(x, y, z).map(r1);   // mm precision in cm
const yawOf = (h) => r2(yawFromHeading(h));
const districtOf = (x, z) => L.districtAt(x, z).id;
// the modelled area (lib/modelled.mjs): the street raster's bounds, where our road meshes exist. Lanes, spawns and
// instances are clipped to it (outside it UE shows Google's 3D Tiles, which already have their own street furniture).
// (It used to be the whole landscape box, 80-130 m bigger on every side: lanes and props ran on into a band with no
// road meshes; review finding R1-1.)
const RECT = modelledRect(), BOUNDS = { minX: RECT.minX, minZ: RECT.minZ, maxX: RECT.maxX, maxZ: RECT.maxZ };

// bridge decks (out/meshes/decks.bin from export-meshes; run that first, export-all.mjs does): nothing is instanced on
// the ground under a deck that is less than DECK_CLEAR_M above it (a prop would stick up through a low ramp)
const DECK_CLEAR_M = 3, deckGrid = new Map(), DG = 4; let deckInfo = { file: null };
{
  const f = path.join(arg('--meshes', path.join(OUT, 'meshes')), 'decks.bin');
  if (fs.existsSync(f)) {
    const b = fs.readFileSync(f), F = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); let n = 0;
    for (let o = 0; o < F.length; o += 10) {
      if (F[o + 9] === F[o + 9]) continue;   // ground-level ribbons: things beside them are fine
      const xs = [F[o], F[o + 3], F[o + 6]], zs = [F[o + 2], F[o + 5], F[o + 8]], ys = [F[o + 1], F[o + 4], F[o + 7]]; n++;
      for (let i = Math.floor(Math.min(...xs) / DG); i <= Math.floor(Math.max(...xs) / DG); i++) for (let j = Math.floor(Math.min(...zs) / DG); j <= Math.floor(Math.max(...zs) / DG); j++) { const k = i * 100003 + j; (deckGrid.get(k) || deckGrid.set(k, []).get(k)).push([xs, zs, ys]); }
    }
    deckInfo = { file: path.relative(ROOT, f).split(path.sep).join('/'), elevatedTris: n, clearM: DECK_CLEAR_M };
  } else console.warn('!!! no ' + f + ' (run export-meshes.mjs first): props under low bridge decks are not filtered');
}
// the lowest deck over (x, z), or null
const deckAt = (x, z) => {
  const l = deckGrid.get(Math.floor(x / DG) * 100003 + Math.floor(z / DG)); if (!l) return null; let best = null;
  for (const [xs, zs, ys] of l) {
    const d = (zs[1] - zs[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (zs[0] - zs[2]); if (Math.abs(d) < 1e-12) continue;
    const a = ((zs[1] - zs[2]) * (x - xs[2]) + (xs[2] - xs[1]) * (z - zs[2])) / d, b = ((zs[2] - zs[0]) * (x - xs[2]) + (xs[0] - xs[2]) * (z - zs[2])) / d, c = 1 - a - b;
    if (a < -1e-6 || b < -1e-6 || c < -1e-6) continue; const y = a * ys[0] + b * ys[1] + c * ys[2]; if (best === null || y < best) best = y;
  }
  return best;
};
const underLowDeck = (x, y, z) => { const d = deckAt(x, z); return d !== null && d - y < DECK_CLEAR_M && d > y - 0.5; };

// asset key -> instances, and the rich record lists. inst() refuses (and counts) what is outside the modelled
// rectangle or under a low deck, and returns whether it placed the instance.
const INST = new Map(), instSkipped = { outsideRect: {}, underLowDeck: {} };
const inst = (asset, x, y, z, yaw, scale = 1) => {
  if (!asset) return false;
  const why = !inRect(RECT, x, z) ? 'outsideRect' : underLowDeck(x, y, z) ? 'underLowDeck' : null;
  if (why) { instSkipped[why][asset] = (instSkipped[why][asset] || 0) + 1; return false; }
  (INST.get(asset) || INST.set(asset, []).get(asset)).push([...UE(x, y, z), r2(yaw), r3(scale), cellOf(x, z)]); return true;
};
const points = [];   // every point placement for the height check: { x, z, y, what, approx }
const pt = (what, x, y, z, approx = false) => points.push({ what, x, y, z, approx });

// ---- planPhases: copied from src/world/brisbane/signals.js (not exported there, and that module needs three.js
// render helpers). Keep in step with it: phases = arm sets released together (opposite arms together), arms left out
// join the phase they oppose, a pedestrian-only phase when fewer than two phases carry traffic; walkPhase[arm] = the
// phase during which the crossing over that arm walks (never its own).
const VEH = { green: 22, amber: 4, red: 2 }, PED = { green: 13, amber: 0, red: 2 };
const angDiff = (a, b) => { let d = Math.abs(a - b) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d; };
function planPhases(J) {
  const n = J.arms.length, bearings = J.arms.map((a) => a.bearing);
  const phases = (J.phases && J.phases.length ? J.phases : []).map((p) => p.filter((i) => i >= 0 && i < n));
  const phaseOf = new Array(n).fill(-1);
  phases.forEach((p, k) => p.forEach((i) => { if (phaseOf[i] < 0) phaseOf[i] = k; }));
  for (let i = 0; i < n; i++) {
    if (phaseOf[i] >= 0) continue;
    let best = -1, bd = 35 * Math.PI / 180;
    phases.forEach((p, k) => p.forEach((j) => { const d = Math.abs(Math.PI - angDiff(bearings[i], bearings[j])); if (d < bd) { bd = d; best = k; } }));
    if (best < 0) { best = phases.length; phases.push([]); }
    phases[best].push(i); phaseOf[i] = best;
  }
  const live = phases.filter((p) => p.some((i) => J.arms[i].lanesIn > 0)).length;
  let ped = -1;
  if (live < 2) { ped = phases.length; phases.push([]); }
  const walkPhase = bearings.map((b, i) => {
    if (ped >= 0) return ped;
    let best = (phaseOf[i] + 1) % phases.length, bs = -1;
    phases.forEach((p, k) => { if (k === phaseOf[i] || !p.length) return; const s = p.reduce((a, j) => a + Math.abs(Math.sin(bearings[j] - b)), 0) / p.length; if (s > bs) { bs = s; best = k; } });
    return best;
  });
  const timing = phases.map((p, k) => (k === ped ? PED : VEH));
  return { phases, phaseOf, walkPhase, bearings, timing, ped };
}

// ---- buildings (to keep trees and generated props out of them) --------------------------------------------------
const bgrid = new Map(), BG = 32;
map.buildings.forEach((b, bi) => {
  const R = b.ring; if (!R || R.length < 3) return; let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of R) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  for (let i = Math.floor(x0 / BG); i <= Math.floor(x1 / BG); i++) for (let j = Math.floor(z0 / BG); j <= Math.floor(z1 / BG); j++) { const k = i * 65536 + j; (bgrid.get(k) || bgrid.set(k, []).get(k)).push(bi); }
});
const inRing = (R, x, z) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const [xi, zi] = R[i], [xj, zj] = R[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const inBuilding = (x, z) => { const l = bgrid.get(Math.floor(x / BG) * 65536 + Math.floor(z / BG)); if (!l) return false; for (const bi of l) { const b = map.buildings[bi]; if (inRing(b.ring, x, z) && !(b.holes || []).some((h) => inRing(h, x, z))) return true; } return false; };

// ---- roads by id (all of map.roads, bridges included) for the furniture 'on' links --------------------------------
const roadById = new Map(map.roads.map((r) => [r.id, r]));
const nearestOnRoad = (r, x, z) => {
  let best = null, bd = Infinity;
  for (let k = 0; k + 1 < r.pts.length; k++) {
    const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-12, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz); if (d < bd) { bd = d; best = { x: px, z: pz, d, heading: Math.atan2(dx, dz) }; }
  }
  return best;
};

// =================================================================================================================
// TREES
// =================================================================================================================
const trees = [], treeDrop = { onRoad: 0, inWater: 0, inBuilding: 0, replacedByBcc: 0 };
{
  const setting = (x, z) => {
    if (maskAt(x, z) === 2 || SD.nearestRun(x, z, 8)) return 'street';
    for (let a = 0; a < 8; a++) { const s = Math.sin(a * Math.PI / 4) * 20, c = Math.cos(a * Math.PI / 4) * 20; if (L.coverAt(x + s, z + c) === 2) return 'water'; }
    return 'park';
  };
  const add = (rec) => {
    const { x, z } = rec;
    if (maskAt(x, z) === 1) { treeDrop.onRoad++; return; }
    if (L.coverAt(x, z) === 2 && !maskAt(x, z)) { treeDrop.inWater++; return; }
    if (inBuilding(x, z)) { treeDrop.inBuilding++; return; }
    trees.push(rec);
  };
  // BCC street trees (optional, from tools/brisbane/cache/)
  const bccFiles = findBccTreeFiles(CACHE);
  let bcc = [];
  if (bccFiles.length) { const { toLocal } = await import('../brisbane/geo.mjs'); bcc = readBccTrees(bccFiles, toLocal, log).filter((t) => t.x > map.extent.minX && t.x < map.extent.maxX && t.z > map.extent.minZ && t.z < map.extent.maxZ); }
  const bccGrid = pointGrid(8); bcc.forEach((t, i) => bccGrid.add(t.x, t.z, i));
  for (const t of map.trees) {
    const [x, z, h = 0, id = 0, leaf = '', genus = '', species = '', denotation = '', crown = 0] = t;
    if (bcc.length && bccGrid.nearest(x, z, 3)) { treeDrop.replacedByBcc++; continue; }
    const mapped = t.length > 3;
    let p = paletteOf(leaf, genus, species), how = p ? p.how : 'setting';
    const st = setting(x, z);
    const key = p ? p.key : pickBySetting(st, hashN(x, z, 5), leaf);
    const s = sizeOf(key, x, z, +h, +crown);
    add({ x, z, key, how, setting: st, source: mapped ? 'osm' : 'filler', osm: mapped ? id : 0, leafType: leaf || '', genus: genus || '', species: species || '', denotation: denotation || '', h: s.h, crown: s.crown });
  }
  for (const b of bcc) {
    const p = paletteOf('', '', b.species) || { key: 'broadleaf', how: 'bcc-other' }, s = sizeOf(p.key, b.x, b.z, b.h, b.crown);
    add({ x: b.x, z: b.z, key: p.key, how: 'bcc:' + p.how, setting: 'street', source: 'bcc', osm: 0, leafType: '', genus: '', species: b.species, common: b.common, denotation: '', h: s.h, crown: s.crown });
  }
  trees.sort((a, b) => a.z - b.z || a.x - b.x);
  for (const t of trees) {
    t.y = placeY(t.x, t.z); t.yaw = r2(hashN(t.x, t.z, 3) * 360 - 180);
    t.placed = inst(PALETTE[t.key].asset, t.x, t.y, t.z, t.yaw, t.h / PALETTE[t.key].nominalH); if (t.placed) pt('tree', t.x, t.y, t.z);
  }
  // (trees not instanced (outside the modelled rectangle / under a low deck) are left out of trees.json / .csv too)
  for (let i = trees.length - 1; i >= 0; i--) if (!trees[i].placed) trees.splice(i, 1);
  log('trees', trees.length, JSON.stringify(treeDrop), 'BCC files', bccFiles.length);
}

// =================================================================================================================
// FURNITURE (every map.json furniture node)
// =================================================================================================================
// kind -> asset key. null: no prop of its own (handled by another section: lamps, signals, bus stops, crossings;
// or not a standalone object: entrances, turning circles, kerb ramps, traffic calming, artworks, memorials).
const FURN_ASSET = {
  bench: 'Prop_Bench', bin: 'Prop_Bin', recycling: 'Prop_RecyclingBin', post_box: 'Prop_PostBox', bollard: 'Prop_Bollard', hydrant: 'Prop_HydrantMarker',
  telephone: 'Prop_PayPhone', drinking_water: 'Prop_Bubbler', bicycle_parking: 'Prop_BikeRack', vending: 'Prop_VendingMachine', picnic_table: 'Prop_PicnicTable',
  bbq: 'Prop_BBQ', information: 'Prop_InfoBoard', cabinet: 'Prop_UtilityCabinet', camera: 'Prop_CCTVPole', fountain: 'Prop_Fountain', shelter: 'Prop_Shelter',
  give_way: 'Sign_GiveWay', stop: 'Sign_Stop', traffic_sign: 'Sign_Generic', taxi: 'Sign_TaxiRank', emergency_phone: 'Prop_EmergencyPhone', defibrillator: 'Prop_Defibrillator',
  charging_station: 'Prop_EVCharger', advertising: 'Prop_AdPillar', clock: 'Prop_StreetClock', flagpole: 'Prop_Flagpole', power: 'Prop_PowerPole', gate: 'Prop_Gate',
  manhole: 'Decal_Manhole', motorcycle_parking: 'Sign_MotorcycleParking', toilets: 'Prop_ToiletBlock', elevator: null, subway_entrance: null, entrance: null,
  parking_entrance: null, turning_circle: null, traffic_calming: null, kerb: null, crossing: null, signals: null, lamp: null, bus_stop: null, artwork: null, memorial: null,
};
const HANDLED = { lamp: 'lamps.json', signals: 'signals.json', bus_stop: 'bus_stops.json', crossing: 'signals.json / nav_peds.json (crossing edges)' };
const SIGN_KINDS = new Set(['give_way', 'stop', 'traffic_sign']);
const furniture = [], signDir = { junctionArm: 0, tag: 0, untaggedAssumedForward: 0 }, furnSkipped = {};
const ON_ROAD_OK = new Set(['gate', 'bollard', 'manhole', 'traffic_calming']); let furnMovedOffRoad = 0;
const armByNode = new Map(); for (const J of SD.junctions) for (const A of J.arms) if (A.node) armByNode.set(A.node, A);
const busOsm = new Set(SD.busStops.map((b) => b.osm?.id ?? b.id)), sigOsm = new Set(), crossOsm = new Set(SD.crossings.map((c) => String(c.id)));
for (const J of SD.junctions) for (const f of J.signals || []) sigOsm.add(f.id);
for (const c of SD.crossings) { if (c.osm?.id) crossOsm.add(String(c.osm.id)); if (c.kind === 'signal' && String(c.id).startsWith('s')) sigOsm.add(+String(c.id).slice(1)); }
{
  for (const f of [...map.furniture].sort((a, b) => a.id - b.id)) {
    let x = f.x, z = f.z, yawSrc = 'none', h = null, roadName = '', roadDist = null;
    const onR = f.on && f.on.length ? roadById.get(f.on[0][0]) : null;
    if (onR && SIGN_KINDS.has(f.kind)) {
      // a sign mapped as a node ON the road: stand it at the left kerb of the traffic it is for (direction tag), facing
      // that traffic (LEFT-hand traffic: signs are on the left)
      // Which traffic: streetdata already resolved it for stop / give-way nodes that control a junction arm (arm.node ===
      // this node: the arm's inbound traffic, arm.stop.heading); else the OSM direction tag; else (untagged) along pts.
      const tag = f.tags?.direction || f.tags?.['traffic_sign:direction'] || f.tags?.['give_way:direction'] || '';
      const A = armByNode.get(f.id), n = nearestOnRoad(onR, x, z);
      const dir = A && A.stop ? A.stop.heading : /backward/.test(tag) ? n.heading + Math.PI : n.heading;
      signDir[A && A.stop ? 'junctionArm' : tag ? 'tag' : 'untaggedAssumedForward']++;
      const [lx, lz] = leftOf(dir); let px = n.x + lx * (onR.width / 2 + 0.7), pz = n.z + lz * (onR.width / 2 + 0.7);
      const kr = SD.nearestRun(px, pz, 4); if (kr) { const a = kr.run.at(kr.s, 0.5); px = a.x; pz = a.z; }
      x = px; z = pz; h = dir + Math.PI; yawSrc = 'facesTraffic'; roadName = onR.name || ''; roadDist = 0;
    } else if (onR) {
      const n = nearestOnRoad(onR, x, z); h = n.heading; yawSrc = 'alongRoad'; roadName = onR.name || ''; roadDist = n.d;
    } else {
      const n = SD.nearestRoad(x, z, 30);
      if (n) { h = Math.atan2(n.x - x, n.z - z); if (n.d < 0.05) h = n.heading; yawSrc = 'facesRoad'; roadName = n.info.name || ''; roadDist = n.d; }
      else h = hashN(f.id, 9) * 2 * Math.PI - Math.PI;
    }
    let asset = FURN_ASSET[f.kind] === undefined ? null : FURN_ASSET[f.kind], handledIn = HANDLED[f.kind] || null;
    // the other sections only take the nodes streetdata attached: say so per node, and give an unattached bus stop
    // its own pole
    if (f.kind === 'bus_stop' && !busOsm.has(f.id)) { handledIn = null; asset = 'BusStop_Pole'; }
    if (f.kind === 'signals' && !sigOsm.has(f.id)) handledIn = null;
    if (f.kind === 'crossing' && !crossOsm.has(String(f.id))) handledIn = null;
    // not on the ground: on a bridge / in a tunnel road, inside a building (station concourses, malls), over water
    let where = onR && (onR.bridge || onR.tunnel || onR.atGrade === false) ? (onR.tunnel ? 'tunnel' : 'bridge') : inBuilding(x, z) ? 'inBuilding' : L.coverAt(x, z) === 2 && !meshY(x, z) ? 'water' : 'ground';
    // in the carriageway (mapped on the road surface: benches, bins, CCTV poles, signs mapped on the road...): move it
    // to the nearest footpath (or bare ground) within 5 m, else do not instance it (gates and bollards belong there)
    if (asset && where === 'ground' && maskAt(x, z) === 1 && !ON_ROAD_OK.has(f.kind)) {
      let best = null;
      for (let r = 0.5; r <= 5 && !best; r += 0.5) for (let a = 0; a < 16; a++) { const px = x + Math.sin(a * Math.PI / 8) * r, pz = z + Math.cos(a * Math.PI / 8) * r, m = maskAt(px, pz); if ((m === 2 || m === 0) && !inBuilding(px, pz) && !(best && best.m === 2)) { if (!best || m === 2) best = { px, pz, m }; } }
      if (best) { x = best.px; z = best.pz; furnMovedOffRoad++; } else where = 'road';
    }
    const y = placeY(x, z), yaw = yawOf(h);
    furniture.push({ id: f.id, kind: f.kind, asset, handledIn, x, y, z, yaw, yawSource: yawSrc, road: roadName, roadDist: roadDist == null ? null : r2(roadDist), where,
      surface: KIND[maskAt(x, z)], name: f.tags?.name || '', ref: f.tags?.ref || '', moved: x !== f.x || z !== f.z ? r2(Math.hypot(x - f.x, z - f.z)) : 0 });
    // (only ground items become instances: a ground Z under a bridge deck or inside a building would be wrong; they
    // stay in furniture.json with 'where' for hand placement)
    if (asset && where === 'ground') { if (inst(asset, x, y, z, yaw)) pt('furniture:' + f.kind, x, y, z); }
    else if (asset) furnSkipped[where] = (furnSkipped[where] || 0) + 1;
  }
  log('furniture', furniture.length, 'with an asset', furniture.filter((f) => f.asset).length, 'not placed (not on the ground)', JSON.stringify(furnSkipped), 'moved off the carriageway', furnMovedOffRoad, 'sign direction', JSON.stringify(signDir));
}

// =================================================================================================================
// BUS STOPS (streetdata: snapped to the kerb, facing the road)
// =================================================================================================================
const busStops = [];
for (const bs of SD.busStops) {
  const run = SD.runs[bs.run]; if (!run) continue;
  const pole = run.at(bs.s, 0.45), walk = run.walkW || 2;
  const sh = bs.shelter && walk >= 2.4 ? run.at(bs.s + 3, Math.min(walk - 0.8, 2.2)) : null;
  const rec = { id: bs.id, name: bs.name || '', ref: bs.ref || '', routes: bs.routes || '', shelter: !!bs.shelter, bench: !!bs.bench, bin: !!bs.bin, lit: !!bs.lit, road: run.name || '',
    pole: { x: pole.x, z: pole.z, y: placeY(pole.x, pole.z), yaw: yawOf(pole.heading) }, shelterAt: sh ? { x: sh.x, z: sh.z, y: placeY(sh.x, sh.z), yaw: yawOf(sh.heading) } : null };
  if (!inst('BusStop_Pole', rec.pole.x, rec.pole.y, rec.pole.z, rec.pole.yaw)) continue;
  busStops.push(rec); pt('busStop', rec.pole.x, rec.pole.y, rec.pole.z);
  if (sh) { inst('BusStop_Shelter', sh.x, rec.shelterAt.y, sh.z, rec.shelterAt.yaw); pt('busShelter', sh.x, rec.shelterAt.y, sh.z); }
}
log('bus stops', busStops.length);

// =================================================================================================================
// LAMPS: OSM lamps where mapped, then generated along the kerbs (rules after furniture.js buildLamps: arterials and
// wide roads on both kerbs, staggered; other streets on one kerb, chosen per street name; ~30 m, 25 m on CBD
// arterials; outside the CBD a local street's light hangs from a power pole)
// =================================================================================================================
const MAJOR = /^(motorway|trunk|primary|secondary)(_link)?$|^busway$/, ARTERIAL = /^(motorway|trunk|primary|secondary|tertiary)(_link)?$|^busway$/, LOCAL = /^(residential|living_street|unclassified)$/;
const lamps = [], lampGrid = pointGrid(16);
const nearCrossing = (x, z, pad = 1.2) => SD.crossingsNear(x, z, 30).some((c) => { const dx = c.bx - c.ax, dz = c.bz - c.az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - c.ax) * dx + (z - c.az) * dz) / l2)); return Math.hypot(x - c.ax - dx * t, z - c.az - dz * t) < c.width / 2 + pad; });
const busGrid = pointGrid(16); for (const b of busStops) busGrid.add(b.pole.x, b.pole.z, b);
const insetOf = (run) => Math.max(0.35, Math.min(0.6, (run.walkW || 1.5) * 0.4));
const LAMP_ASSET = { major: 'Lamp_Major', minor: 'Lamp_Minor', powerPole: 'Lamp_PowerPole' };
const addLamp = (rec) => { if (!inst(LAMP_ASSET[rec.kind], rec.x, rec.y, rec.z, rec.yaw)) return; lamps.push(rec); lampGrid.add(rec.x, rec.z, rec); pt('lamp', rec.x, rec.y, rec.z); };
{
  for (const f of map.furniture) {
    if (f.kind !== 'lamp') continue;
    const h = SD.nearestRun(f.x, f.z, 6);
    let x = f.x, z = f.z, kind = 'minor', heading;
    if (h) { const a = h.run.at(h.s, insetOf(h.run)); x = a.x; z = a.z; heading = a.heading; kind = MAJOR.test(h.run.cls) || h.run.cls === 'tertiary' ? 'major' : 'minor'; }
    else { const n = SD.nearestRoad(x, z, 30); heading = n ? Math.atan2(n.x - x, n.z - z) : 0; }
    addLamp({ source: 'osm', osm: f.id, kind, x, z, y: placeY(x, z), yaw: yawOf(heading), road: h ? h.run.name : '', side: h ? h.run.side : '' });
  }
  const nameHash = (s) => hashStr(s) / 4294967296;
  const lineSide = (run) => { const p = L.roads[run.ri]?.pts; if (!p) return 'L'; const fwd = (p[p.length - 1][0] - p[0][0]) + (p[p.length - 1][1] - p[0][1]) >= 0; return (nameHash(run.name || run.ri) < 0.5) === fwd ? 'L' : 'R'; };
  for (const run of SD.runs) {
    if (run.ri < 0 || run.len < 10) continue;
    const art = ARTERIAL.test(run.cls), wide = (SD.roads[run.ri]?.width || 0) >= 12;
    if (!art && !LOCAL.test(run.cls)) continue;
    const both = art || wide, pw = run.district !== 'cbd' && LOCAL.test(run.cls) && !wide;
    if (!both && run.side !== lineSide(run)) continue;
    const kind = pw ? 'powerPole' : MAJOR.test(run.cls) || run.cls === 'tertiary' || wide ? 'major' : 'minor';
    const step = run.district === 'cbd' && art ? 25 : pw ? 40 : 30;
    const lo = run.startCorner >= 0 ? 4 : 2, hi = run.len - (run.endCorner >= 0 ? 4 : 2); if (hi - lo < 6) continue;
    const n = Math.max(1, Math.round((hi - lo) / step)), phase = both && run.side === 'R' ? 0.5 : 0;
    for (let i = 0; i <= n; i++) {
      const s = lo + (hi - lo) * Math.min(1, (i + phase) / n), a = run.at(s, pw ? 0.35 : insetOf(run));
      if (lampGrid.near(a.x, a.z, step * 0.45).length) continue;
      if (maskAt(a.x, a.z) !== 2 || nearCrossing(a.x, a.z) || busGrid.near(a.x, a.z, 4).length || SD.junctionAt(a.x, a.z, -2) || inBuilding(a.x, a.z)) continue;
      addLamp({ source: 'generated', osm: 0, kind, x: a.x, z: a.z, y: placeY(a.x, a.z), yaw: yawOf(a.heading), road: run.name || '', side: run.side, run: run.id, step });
    }
  }
  log('lamps', lamps.length, 'osm', lamps.filter((l) => l.source === 'osm').length);
}

// =================================================================================================================
// TRAFFIC SIGNALS. Queensland layout (signals.js): the primary lantern post on the near LEFT of each approach (at
// the kerb end of its stop line), a secondary on the far right, which is the opposite approach's primary post (one
// post carries both, back to back); an outreach mast arm over approaches of 3+ lanes; pedestrian lanterns and
// push buttons at each end of each crossing. Lantern yaw: facing the traffic it controls.
// =================================================================================================================
const signalJ = [], signalPosts = [], midblock = []; let signalPostFix = null;
{
  const postGrid = pointGrid(8);
  const postAt = (x, z, J, role, reach = 4) => {
    // (one post serves the lanterns and buttons within reach: a corner, not a forest of posts)
    const hit = postGrid.nearest(x, z, reach); if (hit) return hit.item;
    // (the kerb run within 6 m, else within 20 m: a crossing end or a far-side point with no kerb nearby used to keep
    // its raw point, which can be in the middle of the junction; review: 58 posts on the road mesh)
    const kr = SD.nearestRun(x, z, 6) || SD.nearestRun(x, z, 20);
    let px = x, pz = z, heading = 0;
    if (kr) { const a = kr.run.at(kr.s, Math.max(0.4, Math.min(0.7, (kr.run.walkW || 1.5) * 0.4))); px = a.x; pz = a.z; heading = a.heading; }
    else if (J) heading = Math.atan2(J.x - x, J.z - z);
    const P = { id: signalPosts.length, junction: J ? J.id : -1, x: px, z: pz, y: placeY(px, pz), yaw: yawOf(heading), role, heads: [], mastArm: null, button: false, blades: [], inRoad: maskAt(px, pz) === 1 };
    signalPosts.push(P); postGrid.add(px, pz, P); return P;
  };
  for (const J of SD.junctions) {
    if (J.control !== 'signals') continue;
    const plan = planPhases(J);
    const rec = { id: J.id, ...xyzUE(J.x, J.y, J.z), names: J.names, nodes: J.nodes, roundabout: !!J.roundabout, radiusM: r2(J.r), phases: plan.phases, walkPhase: plan.walkPhase, pedPhase: plan.ped, timing: plan.timing,
      arms: J.arms.map((A) => ({ i: A.i, name: A.name || '', cls: A.cls, headingOutDeg: r2(A.bearing * D), yawOut: yawOf(A.bearing), lanesIn: A.lanesIn, lanesOut: A.lanesOut, width: A.width, oneway: A.oneway, control: A.control,
        signal: !!A.signal, phase: plan.phaseOf[A.i], stopLine: A.stop ? { a: UE(A.stop.ax, SD.surfY(A.stop.ax, A.stop.az, 'road'), A.stop.az), b: UE(A.stop.bx, SD.surfY(A.stop.bx, A.stop.bz, 'road'), A.stop.bz), trafficYaw: yawOf(A.stop.heading) } : null,
        crossing: A.crossing ? String(A.crossing.id) : null, roads: A.roads })), posts: [] };
    // primary posts
    const prim = new Map();
    for (const A of J.arms) {
      if (!A.stop || A.lanesIn <= 0) continue;
      const S = A.stop, h = S.heading, [lx, lz] = leftOf(h);
      const la = (S.ax - S.x) * lx + (S.az - S.z) * lz, lb = (S.bx - S.x) * lx + (S.bz - S.z) * lz, kx = la > lb ? S.ax : S.bx, kz = la > lb ? S.az : S.bz;
      const P = postAt(kx + lx * 0.8, kz + lz * 0.8, J, 'corner');
      P.heads.push({ type: 'vehicle', role: 'primary', arm: A.i, phase: plan.phaseOf[A.i], yaw: yawOf(h + Math.PI) });
      if (A.lanesIn >= 3 && !P.mastArm) P.mastArm = { lengthM: r1(Math.min(12, A.lanesIn * 3.2)), yaw: yawOf(h - Math.PI / 2), arm: A.i };   // reaching over the lanes, to the right of the kerb post
      if (A.name && !P.blades.includes(A.name)) P.blades.push(A.name);
      prim.set(A.i, P);
    }
    // secondaries: on the opposite approach's primary post, else a post on the far side
    for (const A of J.arms) {
      if (!A.stop || A.lanesIn <= 0) continue;
      const h = A.stop.heading; let opp = null, bd = 0.8;
      for (const B of J.arms) { if (B === A) continue; const d = Math.abs(wrapPi(B.bearing - (A.bearing + Math.PI))); if (d < bd) { bd = d; opp = B; } }
      let P = opp && prim.get(opp.i);
      if (!P) { const [rx, rz] = leftOf(h).map((v) => -v); P = postAt(J.x + Math.sin(h) * J.r + rx * (A.width / 2 + 1), J.z + Math.cos(h) * J.r + rz * (A.width / 2 + 1), J, 'far'); }
      P.heads.push({ type: 'vehicle', role: 'secondary', arm: A.i, phase: plan.phaseOf[A.i], yaw: yawOf(h + Math.PI) });
    }
    // pedestrian lanterns and buttons at both ends of each crossing of this junction
    for (const c of SD.crossings) {
      if (c.junction !== J.id || c.kind !== 'signal') continue;
      for (const [ex, ez, ox, oz] of [[c.ax, c.az, c.bx, c.bz], [c.bx, c.bz, c.ax, c.az]]) {
        const P = postAt(ex, ez, J, 'ped', 6); P.button = true;   // (a corner post within 6 m carries the crossing's lantern and button)
        P.heads.push({ type: 'pedestrian', crossing: String(c.id), arm: c.arm, phase: c.arm >= 0 ? plan.walkPhase[c.arm] : plan.ped, yaw: yawOf(Math.atan2(ox - ex, oz - ez)) });
      }
    }
    rec.posts = signalPosts.filter((P) => P.junction === J.id).map((P) => P.id);
    signalJ.push(rec);
  }
  // mid-block signal crossings: a post at each kerb with the lantern for the traffic on that side, ped lanterns
  for (const c of SD.crossings) {
    if (c.kind !== 'signal' || !c.midblock) continue;
    const posts = [];
    for (const [ex, ez, ox, oz] of [[c.ax, c.az, c.bx, c.bz], [c.bx, c.bz, c.ax, c.az]]) {
      const P = postAt(ex, ez, null, 'midblock'); P.button = true;
      // the traffic whose LEFT kerb this end is
      const [lx, lz] = leftOf(c.heading), h = (ex - c.x) * lx + (ez - c.z) * lz > 0 ? c.heading : c.heading + Math.PI;
      P.heads.push({ type: 'vehicle', role: 'primary', arm: -1, phase: 0, yaw: yawOf(h + Math.PI) });
      P.heads.push({ type: 'pedestrian', crossing: String(c.id), arm: -1, phase: 1, yaw: yawOf(Math.atan2(ox - ex, oz - ez)) });
      posts.push(P.id);
    }
    midblock.push({ id: String(c.id), ...xyzUE(c.x, c.y, c.z), roadYaw: yawOf(c.heading), widthM: c.width, road: SD.roads[c.ri]?.name || '', phases: [['traffic'], ['pedestrians']], timing: [VEH, PED], posts });
  }
  // a post that still stands in the carriageway: its heads move to the nearest post of the same junction that does
  // not (within 40 m), and it is not instanced (kept in signals.json with inRoad: true, heads: [])
  let headsMoved = 0, postsInRoad = 0;
  for (const P of signalPosts) {
    if (!P.inRoad) continue; postsInRoad++;
    let best = null, bd = 40; for (const Q of signalPosts) { if (Q === P || Q.inRoad || Q.junction !== P.junction) continue; const d = Math.hypot(Q.x - P.x, Q.z - P.z); if (d < bd) { bd = d; best = Q; } }
    if (best) { best.heads.push(...P.heads.map((h) => ({ ...h, movedFromPost: P.id }))); best.button ||= P.button; headsMoved += P.heads.length; P.heads = []; }
  }
  signalPostFix = { postsStillInRoad: postsInRoad, headsMovedToNearestPost: headsMoved, headsLeftOnPostsInRoad: signalPosts.filter((P) => P.inRoad).reduce((a, P) => a + P.heads.length, 0) };
  for (const P of signalPosts) {
    if (P.inRoad) continue;
    const asset = P.mastArm ? 'Signal_MastArmPost' : 'Signal_Post';
    // (mast-arm posts: the asset's arm reaches along +X, so the instance yaw IS the arm's yaw)
    inst(asset, P.x, P.y, P.z, P.mastArm ? P.mastArm.yaw : P.yaw); pt('signalPost', P.x, P.y, P.z);
  }
  log('signals', signalJ.length, 'junctions', midblock.length, 'mid-block', signalPosts.length, 'posts', signalPosts.reduce((a, P) => a + P.heads.length, 0), 'heads');
}
function xyzUE(x, y, z) { const [X, Y, Z] = UE(x, y, z); return SNAP.has(skey(x, z)) ? { X, Y, Z, cell: cellOf(x, z), snap: true } : { X, Y, Z, cell: cellOf(x, z) }; }

// =================================================================================================================
// STREET NAME SIGNS at junction corners (the game puts them only at unsignalised junctions; Unreal gets them at
// every junction with two or more street names: one post, two diagonal posts at junctions of 4+ arms)
// =================================================================================================================
const signs = [];
for (const J of SD.junctions) {
  const named = J.arms.filter((A) => A.name); if (new Set(named.map((A) => A.name)).size < 2) continue;
  const corners = J.corners.map((i) => SD.corners[i]).filter(Boolean).sort((a, b) => (b.radius || 0) - (a.radius || 0) || a.id - b.id);
  const want = J.arms.length >= 4 ? 2 : 1; let made = 0; const used = [];
  for (const c of corners) {
    if (made >= want) break;
    const A = J.arms[c.armA], B = J.arms[c.armB]; if (!A || !B || !A.name || !B.name) continue;
    const px = c.x + c.bisector[0] * 0.75, pz = c.z + c.bisector[1] * 0.75;
    if (maskAt(px, pz) !== 2 || used.some((u) => Math.hypot(u[0] - px, u[1] - pz) < 10)) continue;
    const blades = [A, B].filter((a, i, arr) => arr.findIndex((q) => q.name === a.name) === i).map((a) => ({ name: a.name, yaw: yawOf(a.bearing) }));
    const y = placeY(px, pz), yaw = yawOf(Math.atan2(-c.bisector[0], -c.bisector[1]));
    if (!inst('Sign_StreetNamePost', px, y, pz, yaw)) continue;
    signs.push({ junction: J.id, corner: c.id, control: J.control, x: px, z: pz, y, yaw, blades }); pt('nameSign', px, y, pz); used.push([px, pz]); made++;
  }
}
log('name signs', signs.length);

// =================================================================================================================
// NAVIGATION: lanes and pedestrians
// =================================================================================================================
// lane heights: the road mesh where there is one, else the landscape (what the wheels will touch in UE)
const laneY = (x, z) => { const M = meshY(x, z); return M && M.kind === 'road' ? M.y : M ? SD.surfY(x, z, 'road') : placeY(x, z); };
const LG = buildLaneGraph({ map, SD, laneModel, surfY: (x, z, kind) => (kind === 'road' ? laneY(x, z) : SD.surfY(x, z, kind)), terrainY, planPhases, extent: map.extent, districtAt: L.districtAt, bounds: BOUNDS });
const lanes = LG.lanes, conns = LG.conns;
// strongly connected components over lanes (lane -> lane through connections)
// TUNNELS are not modelled in UE yet (no tube / portal meshes: the portals are dead ends into the landscape), so tunnel
// lanes are not drivable and the components below ignore them: a lane that can only be left through a tunnel drops
// out of scc and gets no spawns.
lanes.forEach((l) => (l.drivable = l.grade !== 'tunnel'));
const adj = lanes.map((l) => (l.drivable ? l.out.map((c) => conns[c].to).filter((t) => lanes[t].drivable) : []));
const S = scc(lanes.length, adj);
// (the same without the virtual map-edge links, which no car can drive: the honest share for "can I get there")
const S0 = scc(lanes.length, lanes.map((l) => (l.drivable ? l.out.filter((c) => !conns[c].virtual).map((c) => conns[c].to).filter((t) => lanes[t].drivable) : [])));
// (shares are of DRIVABLE lane length: tunnel lanes are out of the graph on purpose)
const c0 = new Float64Array(S0.count); lanes.forEach((l, i) => { if (l.drivable) c0[S0.comp[i]] += l.len; });
const compLen = new Float64Array(S.count), compN = new Int32Array(S.count);
lanes.forEach((l, i) => { if (!l.drivable) return; compLen[S.comp[i]] += l.len; compN[S.comp[i]]++; });
let big = 0; for (let c = 1; c < S.count; c++) if (compLen[c] > compLen[big]) big = c;
const totalLen = lanes.reduce((a, l) => a + (l.drivable ? l.len : 0), 0);
lanes.forEach((l, i) => (l.scc = l.drivable && S.comp[i] === big));
// the largest leftover components, with a guess at the cause
const leftovers = [...Array(S.count).keys()].filter((c) => c !== big && compLen[c] > 0).sort((a, b) => compLen[b] - compLen[a]).slice(0, 12).map((c) => {
  const L2 = lanes.filter((l, i) => S.comp[i] === c), E = map.extent, p = L2[0].pts[0];
  const edge = L2.some((l) => l.pts.some((q) => q[0] < E.minX + 40 || q[0] > E.maxX - 40 || q[1] < E.minZ + 40 || q[1] > E.maxZ - 40));
  return { lanes: L2.length, lenM: Math.round(compLen[c]), names: [...new Set(L2.map((l) => l.name).filter(Boolean))].slice(0, 4), cls: [...new Set(L2.map((l) => l.cls))], at: [Math.round(p[0]), Math.round(p[1])], nearMapEdge: edge, oneWayOnly: L2.every((l) => l.nDir === l.pts.length * 0 + l.nDir && !lanes.some((o) => o.piece === l.piece && o.dir !== l.dir)) };
});
const sccStats = { lanes: lanes.length, components: S.count, largestShareByLengthWithoutVirtualEdgeLinks: r3(Math.max(...c0) / totalLen), largestShareByLength: r3(compLen[big] / totalLen), largestShareByCount: r3(compN[big] / lanes.filter((l) => l.drivable).length), lanesKm: r1(totalLen / 1000), leftovers };
log('lanes', lanes.length, 'connections', conns.length, 'SCC', JSON.stringify({ ...sccStats, leftovers: undefined }), 'dead ends', JSON.stringify(LG.deadEnds), 'edge links', JSON.stringify(LG.edgeLinks), 'clipped', JSON.stringify(LG.clipped), 'LHT', JSON.stringify(LG.assert));

const PG = buildPedGraph({ map, SD, surfY: (x, z) => placeY(x, z), groundY: placeY, planPhases, maskAt });
const pc = new Map(); for (let i = 0; i < PG.V.length; i++) pc.set(PG.comp[i], (pc.get(PG.comp[i]) || 0) + 1);
const pedBig = [...pc.entries()].sort((a, b) => b[1] - a[1])[0];
let pedLen = 0, pedBigLen = 0; for (const [a, b] of PG.E) { const l = Math.hypot(PG.V[a][0] - PG.V[b][0], PG.V[a][1] - PG.V[b][1]); pedLen += l; if (PG.comp[a] === pedBig[0]) pedBigLen += l; }
const pedStats = { ...PG.stats, components: pc.size, largestShareByVertices: r3(pedBig[1] / PG.V.length), largestShareByLength: r3(pedBigLen / pedLen), km: r1(pedLen / 1000) };
log('ped graph', JSON.stringify(pedStats));

// =================================================================================================================
// SPAWNS
// =================================================================================================================
const spawns = { player: null, playerCar: null, respawn: [], police: [], traffic: [], parked: [] };
{
  const sp = L.spawn.player, car = L.anchors.player_car;
  spawns.player = { ...xyzUE(sp.x, placeY(sp.x, sp.z), sp.z), yaw: yawOf(sp.heading), note: 'Gregory Terrace outside the Brisbane Grammar School gates (level.spawn.player)' };
  spawns.playerCar = { ...xyzUE(car.x, placeY(car.x, car.z), car.z), yaw: yawOf(car.heading), type: car.type };
  pt('spawn:player', sp.x, placeY(sp.x, sp.z), sp.z); pt('spawn:car', car.x, placeY(car.x, car.z), car.z);
  for (const r of L.spawn.release) spawns.respawn.push({ ...xyzUE(r.x, placeY(r.x, r.z), r.z), yaw: yawOf(r.heading) });
  const ok = (l) => l.grade === 'ground' && l.inJunction < 0 && l.scc && !l.busOnly;
  for (const l of lanes) {
    if (!ok(l)) continue;
    const P = l.pts.map((p) => [p[0], p[1]]), police = /^(trunk|primary|secondary|tertiary)$/.test(l.cls), traffic = l.cls !== 'service';
    const put = (list, step, extra) => { for (let s = 20; s <= l.len - 20; s += step) { const a = pointAt(P, s); if (!inRect(RECT, a.x, a.z, 3)) continue; const y = SD.surfY(a.x, a.z, 'road'); list.push({ ...xyzUE(a.x, y, a.z), yaw: yawOf(a.h), lane: l.id, s: r1(s), ...extra }); pt('spawn:lane', a.x, y, a.z); } };
    if (police) put(spawns.police, 150, {});
    if (traffic) put(spawns.traffic, 45, { speedKmh: l.speedKmh });
  }
  // parked-car slots along streetdata's kerbside parking spans (6.5 m bays), facing the travel direction of the
  // nearest lane on that side (LEFT-hand traffic: cars park facing the way their kerb's lane runs)
  for (const P of SD.parking) {
    const run = SD.runs[P.run]; if (!run) continue;
    for (let s = P.s0 + 3.25; s <= P.s1 - 3.25; s += 6.5) {
      const a = run.at(s, -P.w / 2); if (maskAt(a.x, a.z) !== 1 || !inRect(RECT, a.x, a.z, 3)) continue;
      const f = SD.laneFrame(run.ri, a.x, a.z), ow = SD.roads[run.ri]?.oneway || 0;
      // (two-way: the left of pts carries the traffic along pts; one-way: the way it runs)
      const h = ow > 0 ? f.heading : ow < 0 ? f.heading + Math.PI : f.s >= 0 ? f.heading : f.heading + Math.PI, y = SD.surfY(a.x, a.z, 'road');
      spawns.parked.push({ ...xyzUE(a.x, y, a.z), yaw: yawOf(h), road: run.name || '' }); pt('spawn:parked', a.x, y, a.z);
    }
  }
  log('spawns', JSON.stringify(Object.fromEntries(Object.entries(spawns).map(([k, v]) => [k, Array.isArray(v) ? v.length : 1]))));
}

// =================================================================================================================
// VALIDATION
// =================================================================================================================
const V = {};
{
  // (1) point placements. On a surface mesh: Z against that triangle (recomputed here with the raw-array tri2,
  // load.mjs makeTerrainY, not the level's function). Off the meshes: Z against BOTH diagonals of the exported
  // landscape (within 5 cm of both = on the terrain whichever way UE splits the quad), and how far the landscape is
  // from the game's own ground there (the carve next to surfaces).
  const st = (a) => { a.sort((x, y) => x - y); return { n: a.length, p50cm: r2(q(a, 0.5) * 100), p99cm: r2(q(a, 0.99) * 100), maxCm: r2((a[a.length - 1] || 0) * 100) }; };
  const dMesh = [], dLand = [], dGame = [], byWhat = {}; let over5 = 0, maskNoTri = 0, triNoMask = 0;
  for (const p of points) {
    if (p.approx) continue;
    const m = maskAt(p.x, p.z), M = meshY(p.x, p.z);
    if (m && !M) maskNoTri++; if (!m && M) triNoMask++;
    if (M) { dMesh.push(Math.abs(p.y - M.y)); continue; }
    dGame.push(Math.abs(p.y - ty2(p.x, p.z)));
    if (land) { const [a, b] = land.at(p.x, p.z), e = Math.max(Math.abs(p.y - a), Math.abs(p.y - b)); dLand.push(e); if (e > 0.05) { over5++; byWhat[p.what] = (byWhat[p.what] || 0) + 1; } }
  }
  V.pointHeights = { points: points.length, onSurfaceMeshVsTriangle: st(dMesh), staleTerrainNotUsed: staleTerrain, offSurfaceVsLandscapeBothDiagonals: land ? { ...st(dLand), over5cm: over5, over5cmByKind: byWhat, snapFlagged: SNAP.size, landscapeSource: land.source, heightmapSha256: land.heightmapSha256, heightmapGenerated: land.generated, heightmapInputsMatch: land.inputsMatch, staleInputs: land.staleInputs } : 'no usable landscape (missing or stale, see staleTerrainNotUsed): off-mesh Z = terrainY; run export-terrain.mjs first',
    offSurfaceLandscapeVsGameGround: st(dGame), maskSaysSurfaceButNoTriangle: maskNoTri, triangleButMaskSaysGround: triNoMask };
  // (2) lanes: at-grade lane vertices and segment midpoints against the road triangles where there is a road mesh,
  // else against the landscape (many residential and service streets have no road surface cut in surfaces.bin; there
  // the car drives on the landscape)
  const dl = [], dm = [], dll = []; let onRoad = 0, onOther = 0, onLand = 0, lanePts = 0, below = 0;
  const offBy = {};
  for (const l of lanes) {
    if (l.yApprox) continue;
    const k = l.cls; offBy[k] = offBy[k] || [0, 0];
    for (let i = 0; i < l.pts.length; i++) {
      const p = l.pts[i], M = meshY(p[0], p[1]); lanePts++; offBy[k][1]++;
      if (M && M.kind === 'road') { onRoad++; dl.push(Math.abs(p[2] - M.y)); }
      else if (M) { onOther++; offBy[k][0]++; }
      else { onLand++; offBy[k][0]++; if (land) { const [a, b] = land.at(p[0], p[1]); dll.push(Math.abs(p[2] - Math.min(a, b))); if (p[2] < Math.max(a, b) - 0.05) below++; } }
      if (i) { const a = l.pts[i - 1], mx = (a[0] + p[0]) / 2, mz = (a[1] + p[1]) / 2, my = (a[2] + p[2]) / 2, M2 = meshY(mx, mz); if (M2 && M2.kind === 'road') dm.push(Math.abs(my - M2.y)); }
    }
  }
  V.laneHeights = { vertices: lanePts, onRoadMesh: onRoad, onOtherSurfaceMesh: onOther, noSurfaceMesh: onLand, vertexVsRoadMesh: st(dl), segmentMidpointVsRoadMesh: st(dm), vertexVsLandscapeWhereNoMesh: { ...st(dll), moreThan5cmUnderTheHigherDiagonal: below },
    noRoadMeshShareByClass: Object.fromEntries(Object.entries(offBy).map(([k, [a, b]]) => [k, r3(a / b)])),
    note: 'inside the modelled rectangle every at-grade lane vertex has a road mesh (the earlier "minor streets have no road surface" was the band outside surfaces.bin, now clipped away); lane centres of wide arterials sometimes run over a footpath / median mesh; bridges and tunnels are excluded (yApprox)' };
  V.furnitureNotPlaced = furnSkipped; V.furnitureMovedOffCarriageway = furnMovedOffRoad; V.signDirection = signDir; V.signalPosts = signalPostFix;
  V.instancesSkipped = instSkipped; V.decks = deckInfo;
  // nothing instanced may stand on the road mesh (gates, bollards, manholes excepted) or outside the rectangle
  { const ok = new Set(['Prop_Gate', 'Prop_Bollard', 'Decal_Manhole']); let onRoad = 0, outside = 0, kerbEdge = 0; const byA = {};
    for (const [a, list] of INST) for (const r of list) { const [x, , z] = fromUE(r[0], r[1], r[2]); if (!inRect(RECT, x, z)) outside++; if (!ok.has(a) && onRoadTop(x, z)) {
      // how deep into the carriageway: the smallest ring radius with a point that is not road top
      let dep = 3; for (let r = 0.25; r <= 3 && dep === 3; r += 0.25) for (let k = 0; k < 12; k++) if (!onRoadTop(x + Math.sin(k * Math.PI / 6) * r, z + Math.cos(k * Math.PI / 6) * r)) { dep = r; break; }
      if (dep > 0.5) { onRoad++; byA[a] = (byA[a] || 0) + 1; } else kerbEdge++; } }
    V.instancesOnRoad = { moreThan50cmIn: onRoad, byAsset: byA, within50cmOfTheKerbEdge: kerbEdge, note: 'instances (gates, bollards, manholes excepted) standing on the visible road surface (road triangle of surfaces.bin, no footpath triangle over it), more than 0.5 m from its edge; the ones within 0.5 m are kerb-line props seen through the 1 m mask the game places with' }; V.instancesOutsideRect = outside;
    const spOut = []; for (const k of ['traffic', 'police', 'parked', 'respawn']) for (const sp of spawns[k]) { const [x, , z] = fromUE(sp.X, sp.Y, sp.Z); if (!inRect(RECT, x, z)) spOut.push([k, Math.round(x), Math.round(z)]); } V.spawnsOutsideRect = spOut; }
  V.furnitureHandledElsewhereButNotAttached = furniture.filter((f) => ['bus_stop', 'signals', 'crossing'].includes(f.kind) && !f.handledIn).reduce((m, f) => ((m[f.kind] = (m[f.kind] || 0) + 1), m), {});
  V.lanesLeftHandTraffic = LG.assert;
  V.laneConnectivity = sccStats; V.laneDeadEnds = LG.deadEnds; V.laneMapEdgeLinks = LG.edgeLinks; V.laneClipToModelledRect = { bounds: BOUNDS, ...LG.clipped }; V.tunnelLanesNotDrivable = lanes.filter((l) => !l.drivable).length; V.pedConnectivity = pedStats;
  log('validation', JSON.stringify({ ...V, laneConnectivity: undefined }, null, 0).slice(0, 1500));
}

// =================================================================================================================
// WRITE
// =================================================================================================================
// (only this exporter's own files are removed: --out may point anywhere)
const OWN = ['manifest.json', 'trees.json', 'trees.csv', 'furniture.json', 'furniture.csv', 'lamps.json', 'lamps.csv', 'signals.json', 'signs.json', 'signs.csv', 'bus_stops.json', 'bus_stops.csv', 'nav_lanes.json', 'nav_peds.json', 'spawns.json', 'spawns.csv'];
for (const f of OWN) fs.rmSync(path.join(OUTD, f), { force: true });
if (fs.existsSync(path.join(OUTD, 'instances'))) for (const f of fs.readdirSync(path.join(OUTD, 'instances'))) if (/^(Tree|Prop|Sign|Signal|Lamp|BusStop|Decal)_\w+\.json$/.test(f)) fs.rmSync(path.join(OUTD, 'instances', f));
fs.mkdirSync(path.join(OUTD, 'instances'), { recursive: true });
const W = (f, o) => fs.writeFileSync(path.join(OUTD, f), JSON.stringify(o));
const written = {};
const FIELDS = ['X_cm', 'Y_cm', 'Z_cm', 'yawDeg', 'scale', 'cell'];
for (const [asset, list] of [...INST.entries()].sort()) {
  list.sort((a, b) => (a[5] < b[5] ? -1 : a[5] > b[5] ? 1 : a[1] - b[1] || a[0] - b[0]));
  W(`instances/${asset}.json`, { asset, fields: FIELDS, count: list.length, instances: list }); written[asset] = list.length;
}
const U3 = (x, y, z) => UE(x, y, z);
W('trees.json', { fields: 'X,Y,Z cm UE; heightM, crownM metres', palette: PALETTE, trees: trees.map((t) => ({ ...xyzUE(t.x, t.y, t.z), yaw: t.yaw, palette: t.key, asset: PALETTE[t.key].asset, heightM: r1(t.h), crownM: r1(t.crown), scale: r3(t.h / PALETTE[t.key].nominalH), species: t.species, genus: t.genus, leafType: t.leafType, denotation: t.denotation, how: t.how, setting: t.setting, source: t.source, osm: t.osm })) });
writeCSV(path.join(OUTD, 'trees.csv'), ['Name', 'Asset', 'X', 'Y', 'Z', 'Yaw', 'HeightM', 'CrownM', 'Scale', 'Palette', 'Species', 'Source', 'Cell'], trees.map((t, i) => { const [X, Y, Z] = U3(t.x, t.y, t.z); return ['T' + i, PALETTE[t.key].asset, X, Y, Z, t.yaw, r1(t.h), r1(t.crown), r3(t.h / PALETTE[t.key].nominalH), t.key, t.species || t.genus || '', t.source, cellOf(t.x, t.z)]; }));
W('furniture.json', { kinds: Object.fromEntries(Object.entries(FURN_ASSET).map(([k, v]) => [k, v || (HANDLED[k] ? 'see ' + HANDLED[k] : null)])), furniture: furniture.map((f) => ({ id: f.id, kind: f.kind, asset: f.asset, handledIn: f.handledIn, where: f.where, ...xyzUE(f.x, f.y, f.z), yaw: f.yaw, yawSource: f.yawSource, road: f.road, roadDistM: f.roadDist, surface: f.surface, name: f.name, ref: f.ref, movedM: f.moved })) });
writeCSV(path.join(OUTD, 'furniture.csv'), ['Name', 'Kind', 'Asset', 'X', 'Y', 'Z', 'Yaw', 'YawSource', 'Road', 'Surface', 'Cell'], furniture.map((f) => { const [X, Y, Z] = U3(f.x, f.y, f.z); return ['F' + f.id, f.kind, f.asset || '', X, Y, Z, f.yaw, f.yawSource, f.road, f.surface, cellOf(f.x, f.z)]; }));
W('lamps.json', { kinds: { major: 'galvanised column 8.4 m, arm 2.6 m over the road (+X)', minor: 'column 6.0 m, arm 1.5 m (+X)', powerPole: 'timber/concrete power pole ~11 m with a 1.5 m lamp bracket (+X)' }, lamps: lamps.map((l) => ({ ...xyzUE(l.x, l.y, l.z), yaw: l.yaw, kind: l.kind, asset: LAMP_ASSET[l.kind], source: l.source, osm: l.osm, road: l.road, side: l.side })) });
writeCSV(path.join(OUTD, 'lamps.csv'), ['Name', 'Asset', 'X', 'Y', 'Z', 'Yaw', 'Kind', 'Source', 'Road', 'Cell'], lamps.map((l, i) => { const [X, Y, Z] = U3(l.x, l.y, l.z); return ['L' + i, LAMP_ASSET[l.kind], X, Y, Z, l.yaw, l.kind, l.source, l.road, cellOf(l.x, l.z)]; }));
W('signals.json', { note: 'Queensland signal layout. Head yaw = the direction the lantern FACES (toward the traffic it controls). phase = index into the junction phases; pedestrian heads walk in their phase. Timing seconds (src/world/brisbane/signals.js). Mast arm yaw = direction the arm reaches.',
  junctions: signalJ, midblock, posts: signalPosts.map((P) => ({ id: P.id, junction: P.junction, role: P.role, ...xyzUE(P.x, P.y, P.z), yaw: P.yaw, asset: P.inRoad ? null : P.mastArm ? 'Signal_MastArmPost' : 'Signal_Post', inRoad: P.inRoad, mastArm: P.mastArm, button: P.button, blades: P.blades, heads: P.heads })) });
W('signs.json', { note: 'blade yaw: the blade\'s long axis (+X) runs along its street (yaw of the street heading out of the junction); post yaw faces the road', signs: signs.map((s) => ({ ...xyzUE(s.x, s.y, s.z), yaw: s.yaw, junction: s.junction, control: s.control, blades: s.blades })) });
writeCSV(path.join(OUTD, 'signs.csv'), ['Name', 'X', 'Y', 'Z', 'Yaw', 'Blade1', 'Blade1Yaw', 'Blade2', 'Blade2Yaw', 'Junction', 'Cell'], signs.map((s, i) => { const [X, Y, Z] = U3(s.x, s.y, s.z); return ['S' + i, X, Y, Z, s.yaw, s.blades[0]?.name || '', s.blades[0]?.yaw ?? '', s.blades[1]?.name || '', s.blades[1]?.yaw ?? '', s.junction, cellOf(s.x, s.z)]; }));
W('bus_stops.json', { stops: busStops.map((b) => ({ ...b, pole: { ...xyzUE(b.pole.x, b.pole.y, b.pole.z), yaw: b.pole.yaw }, shelterAt: b.shelterAt ? { ...xyzUE(b.shelterAt.x, b.shelterAt.y, b.shelterAt.z), yaw: b.shelterAt.yaw } : null })) });
writeCSV(path.join(OUTD, 'bus_stops.csv'), ['Name', 'StopName', 'Ref', 'Routes', 'X', 'Y', 'Z', 'Yaw', 'Shelter', 'Bench', 'Bin', 'Lit', 'Road', 'Cell'], busStops.map((b) => { const [X, Y, Z] = U3(b.pole.x, b.pole.y, b.pole.z); return ['B' + b.id, b.name, b.ref, b.routes, X, Y, Z, b.pole.yaw, b.shelter, b.bench, b.bin, b.lit, b.road, cellOf(b.pole.x, b.pole.z)]; }));
W('nav_lanes.json', {
  note: 'LEFT-hand traffic. pts = lane centre polyline in UE cm in the direction of travel. out / in = connection ids. Connection turnDeg: the change of GAME heading (positive = LEFT turn; the UE yaw change is the negative of it). turn: straight | left | right | uturn (uturn only at dead ends: deadEnd culDeSac | mapEdge). control: signals | stop | give_way | roundabout | "" ; phase = index into signals.json junction phases (-1 none). yApprox: bridge / tunnel heights interpolated (no deck data). drivable: false for TUNNEL lanes (no tunnel meshes in UE yet: never route through them). scc: lane is drivable and in the largest strongly connected component of drivable lanes (spawn traffic only there). Clipped to the modelled rectangle (manifest.modelledRect); virtual map-edge links are at its edge.',
  lanes: lanes.map((l) => ({ id: l.id, way: l.way, name: l.name, ref: l.ref, cls: l.cls, dir: l.dir, rank: l.rank, lanesThisWay: l.nDir, widthM: l.width, speedKmh: l.speedKmh, busOnly: l.busOnly, grade: l.grade, drivable: l.drivable, yApprox: l.yApprox, inJunction: l.inJunction, scc: l.scc, lenM: r1(l.len), out: l.out, in: l.in, pts: l.pts.map((p) => UE(p[0], p[2], p[1])) })),
  connections: conns.map((c) => ({ id: c.id, from: c.from, to: c.to, node: c.node, junction: c.junction, arm: c.arm, turn: c.turn, turnDeg: c.turnDeg, control: c.control, phase: c.phase, deadEnd: c.deadEnd || '', virtual: !!c.virtual, lenM: r1(c.len), pts: c.pts.map((p) => UE(p[0], p[2], p[1])) })),
});
const KINDS_P = ['walk', 'path', 'steps', 'cycleway', 'bridge', 'crossing', 'join'];
W('nav_peds.json', { note: 'undirected. vertices [X, Y, Z] UE cm; edges [a, b, kind index into kinds, crossing index or -1]. crossing edges carry the signal walk phase (signals.json). bridge vertices: heights interpolated (yApprox).',
  kinds: KINDS_P, vertices: PG.V.map((v) => UE(v[0], v[2], v[1])), vertexKind: PG.V.map((v) => KINDS_P.indexOf(v[3])), crossings: PG.E.filter((e) => e[2] === 'crossing').map((e) => e[3]),
  edges: (() => { let ci = 0; return PG.E.map(([a, b, k]) => [a, b, KINDS_P.indexOf(k), k === 'crossing' ? ci++ : -1]); })() });
W('spawns.json', spawns);
writeCSV(path.join(OUTD, 'spawns.csv'), ['Name', 'Type', 'X', 'Y', 'Z', 'Yaw', 'Lane', 'Cell'], [
  ['Player', 'player', spawns.player.X, spawns.player.Y, spawns.player.Z, spawns.player.yaw, -1, spawns.player.cell],
  ['PlayerCar', 'playerCar', spawns.playerCar.X, spawns.playerCar.Y, spawns.playerCar.Z, spawns.playerCar.yaw, -1, spawns.playerCar.cell],
  ...spawns.respawn.map((s, i) => ['Respawn' + i, 'respawn', s.X, s.Y, s.Z, s.yaw, -1, s.cell]),
  ...spawns.police.map((s, i) => ['Police' + i, 'police', s.X, s.Y, s.Z, s.yaw, s.lane, s.cell]),
  ...spawns.traffic.map((s, i) => ['Traffic' + i, 'traffic', s.X, s.Y, s.Z, s.yaw, s.lane, s.cell]),
  ...spawns.parked.map((s, i) => ['Parked' + i, 'parked', s.X, s.Y, s.Z, s.yaw, -1, s.cell]),
]);

const counts = { trees: trees.length, treesByPalette: Object.fromEntries(Object.keys(PALETTE).map((k) => [k, trees.filter((t) => t.key === k).length])), treesBySource: { osm: trees.filter((t) => t.source === 'osm').length, filler: trees.filter((t) => t.source === 'filler').length, bcc: trees.filter((t) => t.source === 'bcc').length },
  treesIdentifiedBySpecies: trees.filter((t) => t.how === 'genus' || t.how === 'genus-other').length, treesDropped: treeDrop,
  furniture: furniture.length, furnitureWithAsset: furniture.filter((f) => f.asset).length, furnitureByKind: furniture.reduce((m, f) => ((m[f.kind] = (m[f.kind] || 0) + 1), m), {}),
  lamps: lamps.length, lampsByKind: lamps.reduce((m, l) => ((m[l.kind + '/' + l.source] = (m[l.kind + '/' + l.source] || 0) + 1), m), {}),
  signalJunctions: signalJ.length, midblockSignals: midblock.length, signalPosts: signalPosts.length, signalHeads: signalPosts.reduce((a, P) => a + P.heads.length, 0), mastArms: signalPosts.filter((P) => P.mastArm).length,
  nameSigns: signs.length, busStops: busStops.length, shelters: busStops.filter((b) => b.shelterAt).length,
  lanes: lanes.length, laneConnections: conns.length, turns: conns.reduce((m, c) => ((m[c.turn] = (m[c.turn] || 0) + 1), m), {}), pedVertices: PG.V.length, pedEdges: PG.E.length,
  spawns: Object.fromEntries(Object.entries(spawns).map(([k, v]) => [k, Array.isArray(v) ? v.length : 1])), instancesByAsset: written };
const sizes = {}; for (const f of fs.readdirSync(OUTD)) { const p = path.join(OUTD, f); if (fs.statSync(p).isFile()) sizes[f] = fs.statSync(p).size; }
sizes['instances/'] = fs.readdirSync(path.join(OUTD, 'instances')).reduce((a, f) => a + fs.statSync(path.join(OUTD, 'instances', f)).size, 0);
const assetsDoc = {
  convention: 'Every prop asset: pivot at the base centre on the ground, FRONT facing +X (the side that faces the road / traffic), up +Z, real-world size in cm. Instances give yaw only; scale is uniform (trees: height / nominal height).',
  trees: Object.fromEntries(Object.values(PALETTE).map((p) => [p.asset, { label: p.label, nominalHeightM: p.nominalH, typicalCrownM: p.crown }])),
  lamps: LAMP_ASSET, signals: { Signal_Post: '~4.5 m galvanised post; heads attached by signals.json', Signal_MastArmPost: 'post with an outreach mast arm reaching along +X (instance yaw = the arm yaw in signals.json, so the arm reaches over the lanes)' },
  signs: { Sign_StreetNamePost: '3.05 m galvanised post, green blades with white text (Queensland), blade text and yaws from signs.json' },
  busStops: { BusStop_Pole: 'Translink J-pole with timetable case', BusStop_Shelter: 'Brisbane City Council bus shelter, open side facing +X (the road)' },
  furniture: Object.fromEntries(Object.entries(FURN_ASSET).filter(([, v]) => v)),
};
const manifest = {
  generator: 'tools/unreal/export-placements.mjs', generated: new Date().toISOString(), source: Dl.source, inputs: fingerprint(),
  frame: 'UE: centimetres, X east, Y SOUTH, Z up (left-handed, = Cesium for Unreal at the georeference origin lat -27.4635, lon 153.0210). From game metres (x east, y up, z south): X = 100x, Y = 100z, Z = 100y (tools/unreal/coords.mjs toUE). Yaw degrees, +X toward +Y (clockwise from above); yaw = 90 - heading (coords.mjs yawFromHeading).',
  heights: 'Z = the surface drawn there: road / footpath / path / ballast mesh top (terrainY + lift) on the 1 m surface mask, else bare ground terrainY (2 m tri2 field of the repaired level). Bridges / tunnels: interpolated, yApprox.',
  cells: { size_m: cg.size, x0: cg.x0, z0: cg.z0, nx: cg.nx, nz: cg.nz, id: "'c<ix>_<iz>' (ix east, iz south); same as the mesh chunks" },
  driveSide: 'left', modelledRect: { game: RECT, ue: rectUE(RECT) }, attribution: attributionText(map), streetData: { stats: Object.fromEntries(Object.entries(SD.stats).filter(([, v]) => typeof v !== 'object' || JSON.stringify(v).length < 300)) },
  files: sizes, counts, assets: assetsDoc, validation: V,
  csv: 'DataTable CSVs: first column = row name (unique), header row = property names of the row struct. UE\'s own CSV export writes "---" as the first header; the importer takes the first column as the row key whatever its header (verify on first import).',
};
fs.writeFileSync(path.join(OUTD, 'manifest.json'), JSON.stringify(manifest, null, 1));
log('wrote', OUTD, JSON.stringify(sizes));

// ---- debug map ------------------------------------------------------------------------------------------------------
if (!flag('--no-render')) {
  const { renderPlacementsMap } = await import('./lib/u-place-render.mjs');
  const file = path.resolve(arg('--map', path.join(OUTD, 'placements_map.png')));
  await renderPlacementsMap({ file, lanes, conns, signalPosts, lamps, trees, signs, busStops, furniture, ped: PG, extent: map.extent, spawn: L.spawn.player, log });
}
