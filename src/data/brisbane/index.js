// Grammar Streets: Brisbane from Brisbane Grammar School and Victoria Park down through Roma Street to the CBD
// and the river, built from real data (tools/brisbane: OpenStreetMap roads, buildings, parks and trees; AWS
// Terrain Tiles elevation). The data files are in public/data/brisbane and are loaded here, before the level exists.
//
// FRAME: local metres around Roma Street / Spring Hill (-27.4635, 153.0210): +X east, -Z north (so north is up on
// the map, as in the other levels), Y up and equal to height above sea level (AHD, roughly).
// Brisbane drives on the left.
//
// The ground is not flat: groundY(x, z) is the terrain (graded flat across every road), plus the raised footpaths
// (kerbs 15 cm high). surfaceAt(x, z) says what is underfoot: 'road', 'sidewalk', 'path', 'ballast', 'grass',
// 'water' or 'lot'.
import { ORIGIN, toLocal } from '../../../tools/brisbane/geo.mjs';

const BASE = '/data/brisbane/';
const get = async (f, kind) => { const r = await fetch(BASE + f); if (!r.ok) throw new Error('missing map data ' + BASE + f + ' (run node tools/brisbane/build-map.mjs)'); return kind === 'json' ? r.json() : r.arrayBuffer(); };
const [meta, map, groundBuf, classBuf, surfBuf] = await Promise.all([get('ground.json', 'json'), get('map.json', 'json'), get('ground.bin'), get('class.bin'), get('surfaces.bin')]);

// ---- the ground field (2 m) ---------------------------------------------------------------------------
const GQ = new Uint16Array(groundBuf), NX = meta.nx, NZ = meta.nz, C = meta.cell, X0 = meta.x0, Z0 = meta.z0;
const F = new Float32Array(GQ.length); for (let i = 0; i < GQ.length; i++) F[i] = GQ[i] * meta.scale + meta.base;
// Inside a 2 m cell the height is the plane of one of its two triangles (ground.json interp 'tri2'): the cell is
// split on (i,j)-(i+1,j+1) when i+j is even, else on (i+1,j)-(i,j+1), the same diagonals the near terrain mesh
// draws (world/brisbane chunkGeo) and the surfaces are cut on, so road, footpath and ground agree to the millimetre.
// (A bilinear height disagrees with all three by the cell's twist: 5-20 cm, metres beside the dug pond beds.)
export function terrainY(x, z) {
  let fx = (x - X0) / C, fz = (z - Z0) / C;
  fx = fx < 0 ? 0 : fx > NX - 1.0001 ? NX - 1.0001 : fx; fz = fz < 0 ? 0 : fz > NZ - 1.0001 ? NZ - 1.0001 : fz;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * NX + i;
  const a = F[k], b = F[k + 1], c = F[k + NX + 1], d = F[k + NX];   // (i,j) (i+1,j) (i+1,j+1) (i,j+1)
  if ((i + j) & 1) return u + v <= 1 ? a + (b - a) * u + (d - a) * v : c + (d - c) * (1 - u) + (b - c) * (1 - v);
  return u >= v ? a + (b - a) * u + (c - b) * v : a + (d - a) * v + (c - d) * u;
}
// ground cover per 2 m cell: 0 paving, 1 grass, 2 water, 3 ballast, 4 sand, 5 woodland
const CLS = new Uint8Array(classBuf), CW = meta.classCols, CH = meta.classRows;
export const coverAt = (x, z) => { const i = Math.floor((x - X0) / C), j = Math.floor((z - Z0) / C); return i < 0 || j < 0 || i >= CW || j >= CH ? 1 : CLS[j * CW + i]; };

// ---- surfaces: road, footpath, path and ballast triangles and the kerb edges; a 1 m raster says which is where -----
// surfaces.bin v2 (tools/brisbane/surfaces-format.md): per (kind, 64 m tile) a row of millimetre vertices and Uint16
// indices. Heights are not stored: a vertex stands at terrainY + lift[kind], which is exact because no triangle
// crosses a ground triangle. Triangles come wound front face up; kerbs come as edge pairs P0 -> P1, (dz, -dx) toward
// the road.
// surfaces.tiles[kind] = [{ tx, tz, x0, z0, xz: Float32Array (x, z pairs), idx: Uint16Array }]; surfaces.kerb is also
// kept flat, x0 z0 x1 z1 per edge, as the v1 loader gave it (the street data wants the edges, not the tiles).
const S = meta.surf, LIFT = meta.lift;
if (!S || S.version !== 2) throw new Error('surfaces.bin is not version 2 (run node tools/brisbane/build-map.mjs)');
const ST = new Int32Array(surfBuf, S.table[0], S.table[1] * 7), SV = new Uint16Array(surfBuf, S.verts[0], S.verts[1] * 2), SI = new Uint16Array(surfBuf, S.index[0], S.index[1]);
const stiles = Object.fromEntries(S.kinds.map((k) => [k, []]));
for (let r = 0; r < S.table[1]; r++) {
  const o = r * 7, kind = ST[o], tx = ST[o + 1], tz = ST[o + 2], v0 = ST[o + 3], nv = ST[o + 4], i0 = ST[o + 5], ni = ST[o + 6], x0 = tx * S.tile, z0 = tz * S.tile;
  const xz = new Float32Array(nv * 2);
  for (let k = 0; k < nv; k++) { xz[k * 2] = x0 + SV[(v0 + k) * 2] * S.unit; xz[k * 2 + 1] = z0 + SV[(v0 + k) * 2 + 1] * S.unit; }
  stiles[S.kinds[kind]].push({ tx, tz, x0, z0, xz, idx: SI.subarray(i0, i0 + ni) });
}
const kerbFlat = new Float32Array(stiles.kerb.reduce((s, t) => s + t.idx.length * 2, 0));
{ let w = 0; for (const { xz, idx } of stiles.kerb) for (let n = 0; n < idx.length; n++) { kerbFlat[w++] = xz[idx[n] * 2]; kerbFlat[w++] = xz[idx[n] * 2 + 1]; } }
export const surfaces = { kinds: S.kinds, tile: S.tile, tiles: stiles, kerb: kerbFlat };
const M = { x0: Math.floor(X0), z0: Math.floor(Z0), w: Math.ceil((NX - 1) * C), h: Math.ceil((NZ - 1) * C) };
const MASK = new Uint8Array(M.w * M.h);
const CODE = { road: 1, walk: 2, path: 3, ballast: 4 };
for (const k of ['path', 'ballast', 'walk', 'road']) {   // (later wins where they touch)
  const code = CODE[k];
  for (const { xz: t, idx } of stiles[k]) for (let n = 0; n + 2 < idx.length; n += 3) {
    const A = idx[n] * 2, B = idx[n + 1] * 2, Cc = idx[n + 2] * 2;
    const ax = t[A] - M.x0, az = t[A + 1] - M.z0, bx = t[B] - M.x0, bz = t[B + 1] - M.z0, cx = t[Cc] - M.x0, cz = t[Cc + 1] - M.z0;
    const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(M.w - 1, Math.floor(Math.max(ax, bx, cx)));
    const j0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), j1 = Math.min(M.h - 1, Math.floor(Math.max(az, bz, cz)));
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = i + 0.5, pz = j + 0.5, l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / d, l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / d;
      if (l1 >= -0.02 && l2 >= -0.02 && l1 + l2 <= 1.02) MASK[j * M.w + i] = code;
    }
  }
}
// a pixel whose centre slips past a concave corner of 2 m pieces (the barycentric slack is relative to the triangle,
// so smaller triangles catch less) is left 0 inside the surface: fill a 0 with all four neighbours set from them,
// the later kind winning as above (284 such 1 m pinholes, where groundY dropped by the lift)
{
  const RANK = [0, 4, 3, 1, 2];
  for (let j = 1; j < M.h - 1; j++) for (let i = 1; i < M.w - 1; i++) {
    const k = j * M.w + i; if (MASK[k]) continue;
    const a = MASK[k - 1], b = MASK[k + 1], c = MASK[k - M.w], d = MASK[k + M.w]; if (!a || !b || !c || !d) continue;
    let best = a; for (const v of [b, c, d]) if (RANK[v] > RANK[best]) best = v;
    MASK[k] = best;
  }
}
const maskAt = (x, z) => { const i = Math.floor(x - M.x0), j = Math.floor(z - M.z0); return i < 0 || j < 0 || i >= M.w || j >= M.h ? 0 : MASK[j * M.w + i]; };

export const CURB_H = LIFT.walk - LIFT.road;
export const WATER_Y = meta.waterY;
const LIFTS = [0, LIFT.road, LIFT.walk, LIFT.path, LIFT.ballast];
const NAMES = ['', 'road', 'sidewalk', 'path', 'ballast'];
const COVER = ['lot', 'grass', 'water', 'ballast', 'sand', 'grass'];
export function surfaceAt(x, z) { const m = maskAt(x, z); return m ? NAMES[m] : COVER[coverAt(x, z)]; }
export function groundY(x, z) { return terrainY(x, z) + LIFTS[maskAt(x, z)]; }

// ---- roads: centre lines, for the map, the location label, spawn points and (later) traffic ----------------
const roads = map.roads.filter((r) => r.atGrade);
const RG = 32, rgrid = new Map();
roads.forEach((r, ri) => { for (let k = 0; k + 1 < r.pts.length; k++) { const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1]; for (let gx = Math.floor(Math.min(ax, bx) / RG); gx <= Math.floor(Math.max(ax, bx) / RG); gx++) for (let gz = Math.floor(Math.min(az, bz) / RG); gz <= Math.floor(Math.max(az, bz) / RG); gz++) { const key = gx * 65536 + gz; (rgrid.get(key) || rgrid.set(key, []).get(key)).push([ri, k]); } } });
// the nearest road centre line to (x, z) within `reach` metres: { road, d, x, z, heading, t }
export function nearestRoad(x, z, reach = 40, filter = null) {
  let best = null, bd = reach;
  for (let gx = Math.floor((x - reach) / RG); gx <= Math.floor((x + reach) / RG); gx++) for (let gz = Math.floor((z - reach) / RG); gz <= Math.floor((z + reach) / RG); gz++) {
    const list = rgrid.get(gx * 65536 + gz); if (!list) continue;
    for (const [ri, k] of list) {
      const r = roads[ri]; if (filter && !filter(r)) continue;
      const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
      if (d < bd) { bd = d; best = { road: r, d, x: px, z: pz, heading: Math.atan2(dx, dz), seg: k, t }; }
    }
  }
  return best;
}
// a point on a named road, `along` metres from the end nearest (nearX, nearZ); lane > 0 moves to the left side of
// the direction of travel (Brisbane drives on the left)
function onRoad(name, nearX, nearZ, lane = 0) {
  let best = null;
  for (const r of roads) if (r.name === name) for (let k = 0; k + 1 < r.pts.length; k++) {
    const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((nearX - ax) * dx + (nearZ - az) * dz) / l2)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(nearX - px, nearZ - pz);
    if (!best || d < best.d) best = { d, x: px, z: pz, heading: Math.atan2(dx, dz), w: r.width };
  }
  if (!best) return { x: nearX, z: nearZ, heading: 0 };
  // left of travel: heading h faces (sin h, cos h); its left in this frame (x east, z south) is (cos h, -sin h)
  const off = lane * Math.min(best.w / 2 - 1.2, 1.7);
  return { x: best.x + Math.cos(best.heading) * off, z: best.z - Math.sin(best.heading) * off, heading: best.heading };
}
const L = (lat, lon) => { const [x, z] = toLocal(lat, lon); return { x, z }; };

// ---- places --------------------------------------------------------------------------------------------
const P = {
  bgs: L(-27.4592, 153.0170), vicPark: L(-27.4546, 153.0248), romaSt: L(-27.4652, 153.0191), cbd: L(-27.4705, 153.0260),
  cityHall: L(-27.4689, 153.0235), kgs: L(-27.4685, 153.0237), gregoryBGS: L(-27.4598, 153.0178),
};
export const DISTRICTS = [
  { id: 'bgs', name: 'Brisbane Grammar School', at: P.bgs, r: 170 },
  { id: 'vicpark', name: 'Victoria Park / Barrambin', at: P.vicPark, r: 520 },
  { id: 'roma', name: 'Roma Street', at: P.romaSt, r: 260 },
  { id: 'cbd', name: 'Brisbane CBD', at: P.cbd, r: 650 },
  { id: 'springhill', name: 'Spring Hill', at: L(-27.4610, 153.0240), r: 520 },
];
export const districtAt = (x, z) => {
  let best = DISTRICTS[4], bd = Infinity;
  for (const d of DISTRICTS) { const dd = Math.hypot(x - d.at.x, z - d.at.z) / d.r; if (dd < bd) { bd = dd; best = d; } }
  return best;
};

// ---- spawn: on Gregory Terrace, outside the Grammar gates; the player's car at the kerb -----------------------
const curb = onRoad('Gregory Terrace', P.gregoryBGS.x, P.gregoryBGS.z, 0);
const kerbOff = 6.5, hx = Math.cos(curb.heading), hz = -Math.sin(curb.heading);
const player = { x: curb.x + hx * kerbOff, z: curb.z + hz * kerbOff, heading: curb.heading + Math.PI / 2, pitch: 0.05 };
const carAt = onRoad('Gregory Terrace', P.gregoryBGS.x + Math.sin(curb.heading) * 9, P.gregoryBGS.z + Math.cos(curb.heading) * 9, 1);
const player_car = { x: carAt.x, y: 0, z: carAt.z, heading: carAt.heading, type: 'supercar' };
const parked = [{ x: player_car.x, z: player_car.z, heading: player_car.heading, type: 'supercar', color: 1, hero: true }];

// police spawn points: along the main roads, in the direction of travel
const police = [];
{
  const main = roads.filter((r) => /^(primary|secondary|tertiary|trunk)$/.test(r.cls));
  for (const r of main) for (let k = 0; k + 1 < r.pts.length; k += 3) {
    const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1], h = Math.atan2(bx - ax, bz - az), off = r.oneway ? 0 : Math.min(r.width / 4, 1.7);
    police.push({ x: (ax + bx) / 2 + Math.cos(h) * off, z: (az + bz) / 2 - Math.sin(h) * off, heading: h });
  }
}
// respawn points (after being downed): kerbs at the four core places
const release = [P.gregoryBGS, P.romaSt, P.kgs, L(-27.4560, 153.0215)].map((p) => {
  const n = nearestRoad(p.x, p.z, 120); if (!n) return { x: p.x, z: p.z, heading: 0 };
  const side = n.road.width / 2 + Math.max(1.2, n.road.walk / 2), sx = Math.cos(n.heading), sz = -Math.sin(n.heading);
  return { x: n.x + sx * side, z: n.z + sz * side, heading: n.heading };
});

// ---- bounds ----------------------------------------------------------------------------------------------------
const E = map.extent;
const bounds = { minX: E.minX, maxX: E.maxX, minZ: E.minZ, maxZ: E.maxZ };
const playable = { minX: E.minX + 12, maxX: E.maxX - 12, minZ: E.minZ + 12, maxZ: E.maxZ - 12 };
const eye = (p, dx, dz, up = 1.7) => [p.x + dx, terrainY(p.x + dx, p.z + dz) + up, p.z + dz];

// ---- level-of-detail cells (src/world/lod.js): a 256 m grid over the whole field, margin included (814 buildings
// stand outside `playable`), snapped to multiples of 256 so its edges fall on the buildings' and surfaces' own mesh
// tiles (buildings.js TILE = 256; the surfaces' 64 m tiles) and nothing has to be cut. 11 x 15 = 165 cells.
const CELL = 256, CELL_RANGE = 150;
const cellGrid = { x0: Math.floor(X0 / CELL) * CELL, z0: Math.floor(Z0 / CELL) * CELL, size: CELL };
cellGrid.nx = Math.ceil((X0 + (NX - 1) * C - cellGrid.x0) / CELL); cellGrid.nz = Math.ceil((Z0 + (NZ - 1) * C - cellGrid.z0) / CELL);
const cells = [];
// (bounds from integers, row-major from (x0, z0), so neighbours share edges exactly: lod.js checks them with !==)
for (let iz = 0; iz < cellGrid.nz; iz++) for (let ix = 0; ix < cellGrid.nx; ix++) {
  const minX = cellGrid.x0 + ix * CELL, minZ = cellGrid.z0 + iz * CELL;
  cells.push({ id: 'c' + ix + '_' + iz, minX, maxX: minX + CELL, minZ, maxZ: minZ + CELL, range: CELL_RANGE });
}

// ---- the height fog's reference ground: terrainY averaged over about 100 m (a box of +-50 m), so the haze follows
// the hills but not every kerb and cutting. Water beds are dug to -2.5 m, so samples count no lower than the water.
// Precomputed on 32 m nodes (11 x 11 samples each) and read bilinearly: cheap enough to call every frame.
const FOG_STEP = 32, FOG_R = 50;
const fogNx = Math.ceil(((NX - 1) * C) / FOG_STEP) + 1, fogNz = Math.ceil(((NZ - 1) * C) / FOG_STEP) + 1, FOG = new Float32Array(fogNx * fogNz);
for (let j = 0; j < fogNz; j++) for (let i = 0; i < fogNx; i++) {
  const cx = X0 + i * FOG_STEP, cz = Z0 + j * FOG_STEP; let s = 0, n = 0;
  for (let dz = -FOG_R; dz <= FOG_R; dz += 10) for (let dx = -FOG_R; dx <= FOG_R; dx += 10) { s += Math.max(meta.waterY, terrainY(cx + dx, cz + dz)); n++; }
  FOG[j * fogNx + i] = s / n;
}
export function fogDatumAt(x, z) {
  let fx = (x - X0) / FOG_STEP, fz = (z - Z0) / FOG_STEP;
  fx = fx < 0 ? 0 : fx > fogNx - 1.0001 ? fogNx - 1.0001 : fx; fz = fz < 0 ? 0 : fz > fogNz - 1.0001 ? fogNz - 1.0001 : fz;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * fogNx + i;
  return FOG[k] * (1 - u) * (1 - v) + FOG[k + 1] * u * (1 - v) + FOG[k + fogNx] * (1 - u) * v + FOG[k + fogNx + 1] * u * v;
}

// a camera at eye height on the left side of a named road, looking along it `ahead` metres
function streetShot(name, near, ahead) {
  const p = onRoad(name, near.x, near.z, 0.9), fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  const tx = p.x + fx * ahead, tz = p.z + fz * ahead;
  return { cam: [p.x, terrainY(p.x, p.z) + 1.8, p.z], target: [tx, terrainY(tx, tz) + 3, tz], fov: 60 };
}
export const level = {
  id: 'brisbane', name: 'Grammar Streets', seed: 4072, kind: 'terrain',
  title: { name: 'Grammar Streets', tagline: 'Brisbane · Spring Hill to the river', start: 'Hit the streets' },
  // the world modules this level is built from (src/main.js): the Brisbane builder replaces the grid city's street,
  // buildings, props, backdrop and river
  modules: ['brisbane', 'vehicles', 'characters', 'fx', 'audio', 'game'],
  origin: ORIGIN, map, roads, field: { x0: X0, z0: Z0, nx: NX, nz: NZ, cell: C }, maskAt, nearestRoad, terrainY, coverAt, surfaces, places: P,
  // the 2 m height field itself, for a height texture (a shader must interpolate it 'tri2' as terrainY does, or read
  // terrainY at vertices); lift: each surface kind's height above it
  groundField: { x0: X0, z0: Z0, nx: NX, nz: NZ, cell: C, data: F, interp: 'tri2', lift: LIFT },
  // the street-level data build-map exports (see its header): furniture nodes, walls and fences, bridge decks,
  // elevated paths, floating roof canopies
  furniture: map.furniture || [], walls: map.walls || [], bridges: map.bridges || [], elevatedPaths: map.elevatedPaths || [], canopies: map.canopies || [],
  fogDatumAt, fogDatum: fogDatumAt,
  curbH: CURB_H, waterY: WATER_Y, driveSide: 'left',
  trueNorth: [0, -1],
  districtAt, districts: DISTRICTS.map((d) => d.id),
  tod: { default: 'midday', order: ['midday', 'sunset', 'night'] }, todLevel: 'brisbane',
  // the sun's light for the modules that read it directly (the time of day sets the rest): early afternoon, north-west
  sun: { dir: [-0.35, 0.82, -0.45], color: 0xfff1dc, intensity: 34 },
  bounds, playable,
  streets: [], blocks: [], alleys: [], lots: [], intersections: [], cells, cellGrid, plazas: [], screens: [],
  parked,
  // (no robber on this level: far off the map, as the store door is, so kits that keep clear of him never throw)
  spawn: { player, police, release, robber: { x: 1e6, z: 1e6, heading: 0 }, robberPath: [] },
  anchors: { player_car, player_start: player },
  store: { door: { x: 1e6, z: 1e6 }, hidden: true },
  peds: { lines: [], walkers: [], groups: [], standers: [], pool: [], count: 0 },
  traffic: { count: 0, roam: false, opening: [] },
  attract: [
    { from: eye(P.vicPark, -60, 40, 28), to: eye(P.vicPark, -10, 10, 22), lookFrom: [P.bgs.x, 40, P.bgs.z], lookTo: [P.bgs.x, 44, P.bgs.z], fov: 50, dur: 12 },
    { from: eye(P.cityHall, 40, 80, 9), to: eye(P.cityHall, 20, 60, 11), lookFrom: [P.cityHall.x, 40, P.cityHall.z], lookTo: [P.cityHall.x, 55, P.cityHall.z], fov: 52, dur: 11 },
    { from: eye(player, -14, 10, 2.2), to: eye(player, -8, 4, 2.5), lookFrom: [player_car.x, terrainY(player_car.x, player_car.z) + 1, player_car.z], lookTo: [player_car.x, terrainY(player_car.x, player_car.z) + 1.4, player_car.z], fov: 44, dur: 10 },
  ],
  shots: {
    street_wide: { cam: eye(player, -12, 12, 3), target: [P.bgs.x, terrainY(P.bgs.x, P.bgs.z) + 10, P.bgs.z], fov: 55 },
    bgs: { cam: eye(P.gregoryBGS, 30, 45, 6), target: [P.bgs.x, terrainY(P.bgs.x, P.bgs.z) + 12, P.bgs.z], fov: 55 },
    roma: { cam: eye(P.romaSt, 90, -60, 40), target: [P.romaSt.x, terrainY(P.romaSt.x, P.romaSt.z), P.romaSt.z], fov: 55 },
    cbd: { cam: eye(P.cityHall, -120, -160, 70), target: [P.cbd.x, terrainY(P.cbd.x, P.cbd.z) + 20, P.cbd.z], fov: 55 },
    vicpark: { cam: eye(P.vicPark, 160, 150, 60), target: [P.vicPark.x, terrainY(P.vicPark.x, P.vicPark.z), P.vicPark.z], fov: 55 },
    overview: { cam: [-200, 900, 1500], target: [100, 20, -100], fov: 50 },
    // street level: down Gregory Terrace past the school, up George Street in the CBD, Roma Street, Wickham Terrace
    gregory: streetShot('Gregory Terrace', P.gregoryBGS, 60),
    george: streetShot('George Street', L(-27.4700, 153.0230), 70),
    roma_st: streetShot('Roma Street', L(-27.4660, 153.0185), 70),
    wickham: streetShot('Wickham Terrace', L(-27.4655, 153.0225), 60),
    herston: streetShot('Herston Road', L(-27.4525, 153.0235), 60),
    plan: { cam: [80, 2600, -100], target: [80, 0, -101], fov: 60 },
  },
};
export { inLotStub as inLot };
function inLotStub() { return false; }
