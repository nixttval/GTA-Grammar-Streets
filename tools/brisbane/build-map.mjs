// Builds the Brisbane map the game loads, from the cached elevation (fetch-dem.mjs) and OpenStreetMap
// (fetch-osm.mjs) data. Writes public/data/brisbane/:
//   ground.bin / ground.json   the ground height, every 2 m, with roads graded flat across and smooth along
//   class.bin                  what covers the ground in each 2 m cell (paving, grass, water, ballast, sand)
//   surfaces.bin               draped triangles for roads, footpaths, paths and rail ballast, plus kerb walls
//   map.json                   road centre lines, buildings, trees, water, parks and names
// Usage: node tools/brisbane/build-map.mjs
// Map data © OpenStreetMap contributors (ODbL 1.0); elevation from AWS Terrain Tiles.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import earcut from 'earcut';
import { toLocal, EXTENT, ORIGIN, BBOX } from './geo.mjs';
const require = createRequire(import.meta.url);
const CL = require('clipper-lib');
const here = path.dirname(new URL(import.meta.url).pathname), cache = path.join(here, 'cache'), out = path.join(here, '../../public/data/brisbane');
const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6) + 's', ...a);

// ---- elevation ------------------------------------------------------------------------------
const dm = JSON.parse(fs.readFileSync(path.join(cache, 'dem.json')));
const dq = new Uint16Array(fs.readFileSync(path.join(cache, 'dem.bin')).buffer.slice(0));
const dem = (x, z) => {
  const fx = Math.max(0, Math.min(dm.nx - 1.001, (x - dm.minX) / dm.spacing)), fz = Math.max(0, Math.min(dm.nz - 1.001, (z - dm.minZ) / dm.spacing));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = (ii, jj) => dq[jj * dm.nx + ii] * dm.scale + dm.base;
  return a(i, j) * (1 - u) * (1 - v) + a(i + 1, j) * u * (1 - v) + a(i, j + 1) * (1 - u) * v + a(i + 1, j + 1) * u * v;
};

// ---- the field: 2 m cells over the map and a margin of hills --------------------------------
const CELL = 2, MARGIN = 140;
const FX0 = Math.floor((EXTENT.minX - MARGIN) / 8) * 8, FZ0 = Math.floor((EXTENT.minZ - MARGIN) / 8) * 8;
const NX = Math.ceil((EXTENT.maxX + MARGIN - FX0) / 8) * 4 + 1, NZ = Math.ceil((EXTENT.maxZ + MARGIN - FZ0) / 8) * 4 + 1;
const FX1 = FX0 + (NX - 1) * CELL, FZ1 = FZ0 + (NZ - 1) * CELL;
const inField = (x, z) => x >= FX0 && x <= FX1 && z >= FZ0 && z <= FZ1;
log('field', NX + 'x' + NZ, 'from', FX0, FZ0);

// ---- OpenStreetMap ------------------------------------------------------------------------------
const osm = JSON.parse(fs.readFileSync(path.join(cache, 'osm.json')));
const P = (c) => toLocal(c[0], c[1]).map((v) => Math.round(v * 100) / 100);
const num = (s) => { const v = parseFloat(String(s || '').replace(',', '.')); return Number.isFinite(v) ? v : null; };

// carriageway width (both directions), footpath width each side
const ROAD = {
  motorway: [7.5, 0], motorway_link: [5, 0], trunk: [10, 3], trunk_link: [5.5, 0], primary: [12, 4], primary_link: [5.5, 2],
  secondary: [11, 3.5], secondary_link: [5, 2], tertiary: [9.5, 3], tertiary_link: [5, 2], residential: [7.5, 2.5],
  unclassified: [7, 2.5], living_street: [6, 2.5], service: [4.5, 0], busway: [7, 0], road: [7, 2],
};
const PATHS = { footway: 2.4, path: 2.2, cycleway: 2.6, steps: 2.4, bridleway: 2.2, track: 3 };
const levelOf = (t) => num(t.layer) || 0;
const elevated = (t) => (t.bridge && t.bridge !== 'no') || (t.tunnel && t.tunnel !== 'no') || t.covered === 'yes' || t.indoor === 'yes' || levelOf(t) !== 0;

const roads = [], paths = [], rails = [];
for (const w of osm.ways) {
  const t = w.tags, pts = w.coords.map(P);
  if (pts.length < 2) continue;
  const hw = t.highway;
  if (hw && ROAD[hw]) {
    if (hw === 'service' && /driveway|parking_aisle|drive-through/.test(t.service || '')) continue;
    const [w0, walk0] = ROAD[hw];
    const oneway = t.oneway === 'yes' || t.oneway === '1' || t.oneway === '-1' || hw === 'motorway' || t.junction === 'roundabout';
    const lanes = num(t.lanes);
    let width = num(t.width) || (lanes ? lanes * 3.3 + (oneway ? 0.6 : 1) : oneway ? w0 * 0.62 : w0);
    width = Math.max(3.5, Math.min(26, width));
    const walk = t.sidewalk === 'no' || t.sidewalk === 'none' ? 0 : walk0;
    roads.push({ id: w.id, cls: hw, name: t.name || t.ref || '', width, walk, oneway: t.oneway === '-1' ? -1 : oneway ? 1 : 0, lanes: lanes || null,
      maxspeed: num(t.maxspeed), bridge: !!(t.bridge && t.bridge !== 'no'), tunnel: !!(t.tunnel && t.tunnel !== 'no'), layer: levelOf(t), atGrade: !elevated(t), pts, nodes: w.nodes });
  } else if (hw === 'pedestrian') {
    if (!elevated(t)) paths.push({ id: w.id, cls: 'pedestrian', width: num(t.width) || 8, raised: true, pts });
  } else if (hw && PATHS[hw]) {
    if (/sidewalk|crossing/.test(t.footway || '')) continue;
    if (!elevated(t)) paths.push({ id: w.id, cls: hw, width: num(t.width) || PATHS[hw], pts });
  } else if (t.railway === 'rail' || t.railway === 'light_rail') {
    rails.push({ id: w.id, name: t.name || '', bridge: !!(t.bridge && t.bridge !== 'no'), tunnel: !!(t.tunnel && t.tunnel !== 'no'), atGrade: !elevated(t), service: t.service || '', pts });
  }
}
log('roads', roads.length, 'at grade', roads.filter((r) => r.atGrade).length, 'paths', paths.length, 'rails', rails.length);

// ---- polygons: offsetting and union (clipper works in integer centimetres) --------------------------
const S = 100;
const toCL = (pts) => pts.map(([x, z]) => ({ X: Math.round(x * S), Y: Math.round(z * S) }));
function offsetLines(lines) {   // [{pts, r}] -> clipper paths, round ends
  const all = [];
  for (const { pts, r } of lines) {
    const co = new CL.ClipperOffset(2, 0.25 * S); co.AddPath(toCL(pts), CL.JoinType.jtRound, CL.EndType.etOpenRound);
    const sol = new CL.Paths(); co.Execute(sol, r * S); all.push(...sol);
  }
  return all;
}
function boolOp(type, subj, clip = []) {
  const c = new CL.Clipper(); c.AddPaths(subj, CL.PolyType.ptSubject, true); if (clip.length) c.AddPaths(clip, CL.PolyType.ptClip, true);
  const sol = new CL.Paths(); c.Execute(type, sol, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero); return sol;
}
const union = (p) => boolOp(CL.ClipType.ctUnion, p);
const ringsToCL = (polys) => polys.flatMap((pl) => [toCL(pl.outer), ...pl.inner.map(toCL)]);

const grade = roads.filter((r) => r.atGrade);
const carriage = union(offsetLines(grade.map((r) => ({ pts: r.pts, r: r.width / 2 }))));
log('carriageway union', carriage.length, 'rings');
const pedAreas = osm.areas.filter((a) => a.tags['area:highway'] === 'pedestrian' || (a.tags.highway === 'pedestrian' && a.tags.area === 'yes') || a.tags.place === 'square');
const walkRaw = union([
  ...offsetLines(grade.filter((r) => r.walk > 0).map((r) => ({ pts: r.pts, r: r.width / 2 + r.walk }))),
  ...offsetLines(paths.filter((p) => p.raised).map((p) => ({ pts: p.pts, r: p.width / 2 }))),
  ...pedAreas.flatMap((a) => ringsToCL(a.polys.map((pl) => ({ outer: pl.outer.map(P), inner: pl.inner.map((r) => r.map(P)) })))),
]);
const walk = boolOp(CL.ClipType.ctDifference, walkRaw, carriage);
const pathPoly = boolOp(CL.ClipType.ctDifference, union(offsetLines(paths.filter((p) => !p.raised).map((p) => ({ pts: p.pts, r: p.width / 2 })))), union([...carriage, ...walk]));
const ballast = boolOp(CL.ClipType.ctDifference, union(offsetLines(rails.filter((r) => r.atGrade).map((r) => ({ pts: r.pts, r: 2.1 })))), union([...carriage, ...walk]));
log('walk', walk.length, 'path', pathPoly.length, 'ballast', ballast.length, 'rings');

// ---- point in polygon on rasters (scanline fill of rings, even-odd) ------------------------------------
function fillRings(rings, cb) {   // rings in metres [[x,z],...]; calls cb(i, j) for each 2 m cell whose centre is inside
  let zmin = Infinity, zmax = -Infinity;
  for (const r of rings) for (const p of r) { zmin = Math.min(zmin, p[1]); zmax = Math.max(zmax, p[1]); }
  const j0 = Math.max(0, Math.ceil((zmin - FZ0) / CELL - 0.5)), j1 = Math.min(NZ - 2, Math.floor((zmax - FZ0) / CELL - 0.5));
  const xs = [];
  for (let j = j0; j <= j1; j++) {
    const z = FZ0 + (j + 0.5) * CELL; xs.length = 0;
    for (const r of rings) for (let k = 0, n = r.length; k < n; k++) {
      const a = r[k], b = r[(k + 1) % n];
      if ((a[1] <= z) !== (b[1] <= z)) xs.push(a[0] + (z - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k] - FX0) / CELL - 0.5)), i1 = Math.min(NX - 2, Math.floor((xs[k + 1] - FX0) / CELL - 0.5));
      for (let i = i0; i <= i1; i++) cb(i, j);
    }
  }
}
const clRings = (paths) => paths.map((p) => p.map((q) => [q.X / S, q.Y / S]));

// ---- ground cover classes ---------------------------------------------------------------------------
// 0 paving (urban ground), 1 grass, 2 water, 3 ballast/gravel, 4 sand, 5 garden/wood (grass with trees)
const CW = NX - 1, CH = NZ - 1, cls = new Uint8Array(CW * CH).fill(1);   // (unmapped ground: lawns and verges; built-up land is mapped)
const areaPolys = (a) => a.polys.map((pl) => ({ outer: pl.outer.map(P), inner: pl.inner.map((r) => r.map(P)) }));
const grassy = (t) => /^(park|garden|pitch|golf_course|common|recreation_ground|playground|dog_park|nature_reserve|village_green)$/.test(t.leisure || '') ||
  /^(grass|meadow|village_green|cemetery|recreation_ground|allotments|orchard|flowerbed|greenfield)$/.test(t.landuse || '') || /^(grassland|heath|scrub)$/.test(t.natural || '');
const wooded = (t) => t.natural === 'wood' || t.landuse === 'forest';
const isWater = (t) => t.natural === 'water' || t.waterway === 'riverbank' || t.water === 'river' || t.landuse === 'basin' || t.landuse === 'reservoir';
const PRI = [
  [(t) => t.landuse === 'residential' || t.amenity === 'school' || t.amenity === 'university' || t.landuse === 'education', 1],
  [grassy, 1], [wooded, 5],
  [(t) => t.landuse === 'railway', 3],
  [(t) => /^(commercial|retail|industrial|construction|brownfield)$/.test(t.landuse || '') || t.amenity === 'parking', 0],
  [(t) => t.leisure === 'pitch' || t.leisure === 'park', 1],
  [(t) => t.natural === 'beach' || t.natural === 'sand', 4],
  [isWater, 2],
];
const water = [], parks = [], pitches = [], namedAreas = [];
for (const [test, c] of PRI) for (const a of osm.areas) {
  if (a.tags.building || !test(a.tags)) continue;
  for (const pl of areaPolys(a)) fillRings([pl.outer, ...pl.inner], (i, j) => { cls[j * CW + i] = c; });
}
for (const a of osm.areas) {
  const t = a.tags; if (t.building) continue;
  const polys = areaPolys(a);
  if (isWater(t)) water.push(...polys.map((p) => ({ ...p, name: t.name || '' })));
  else if (t.leisure === 'pitch') pitches.push(...polys.map((p) => ({ ...p, sport: t.sport || '' })));
  else if (grassy(t) || wooded(t)) parks.push(...polys.map((p) => ({ ...p, kind: wooded(t) ? 'wood' : t.leisure || t.landuse || t.natural })));
  if (t.name && (t.leisure === 'park' || t.amenity || t.landuse === 'railway' || t.public_transport || t.railway)) namedAreas.push({ name: t.name, kind: t.leisure || t.amenity || t.railway || t.public_transport || t.landuse, polys });
}
log('cover classes done; water', water.length, 'parks', parks.length, 'pitches', pitches.length);

// ---- grading: the ground under every road is set to a smoothed profile of that road ------------------------
const F = new Float32Array(NX * NZ);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) F[j * NX + i] = dem(FX0 + i * CELL, FZ0 + j * CELL);
// river bed under the water polygons (the water surface is drawn at WATER_Y)
const WATER_Y = 0.3;
const wet = new Uint8Array(NX * NZ);
for (const pl of water) fillRings([pl.outer, ...pl.inner], (i, j) => { for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) wet[(j + b) * NX + i + a] = 1; });
// a smoothed height profile along each at-grade road, resampled every 2 m
const segs = [];   // [ax, az, ah, bx, bz, bh, reach, core]
for (const r of grade) {
  const s = [];
  for (let k = 0; k + 1 < r.pts.length; k++) {
    const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 2));
    for (let q = 0; q < n; q++) s.push([ax + (bx - ax) * q / n, az + (bz - az) * q / n]);
  }
  s.push(r.pts[r.pts.length - 1]);
  const h = s.map(([x, z]) => dem(x, z)), hs = h.map((_, q) => { let a = 0, n = 0; for (let d = -7; d <= 7; d++) { const v = h[q + d]; if (v !== undefined) { const w = 8 - Math.abs(d); a += v * w; n += w; } } return a / n; });
  r.profile = hs;
  const core = r.width / 2 + r.walk + 0.5, reach = core + 9;
  for (let q = 0; q + 1 < s.length; q++) segs.push([s[q][0], s[q][1], hs[q], s[q + 1][0], s[q + 1][1], hs[q + 1], reach, core]);
}
const SG = 16, sgrid = new Map();
segs.forEach((sg, k) => {
  const r = sg[6], x0 = Math.floor((Math.min(sg[0], sg[3]) - r) / SG), x1 = Math.floor((Math.max(sg[0], sg[3]) + r) / SG);
  const z0 = Math.floor((Math.min(sg[1], sg[4]) - r) / SG), z1 = Math.floor((Math.max(sg[1], sg[4]) + r) / SG);
  for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) { const key = gx * 65536 + gz; (sgrid.get(key) || sgrid.set(key, []).get(key)).push(k); }
});
const smooth = (e) => (e <= 0 ? 0 : e >= 1 ? 1 : e * e * (3 - 2 * e));
const G2 = new Float32Array(F);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
  const x = FX0 + i * CELL, z = FZ0 + j * CELL, list = sgrid.get(Math.floor(x / SG) * 65536 + Math.floor(z / SG)); if (!list) continue;
  let best = Infinity, bh = 0, bw = 0, wsum = 0, hsum = 0;
  for (const k of list) {
    const [ax, az, ah, bx, bz, bh2, reach, core] = segs[k], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d > reach) continue;
    const w = 1 - smooth((d - core) / (reach - core)), hh = ah + (bh2 - ah) * t;
    // nearest road decides the height; overlapping roads (junctions) are averaged by their weight
    if (w > 0.999) { wsum += 1; hsum += hh; }
    if (d < best) { best = d; bh = hh; bw = w; }
  }
  if (best === Infinity) continue;
  const target = wsum > 0 ? hsum / wsum : bh;
  G2[j * NX + i] = F[j * NX + i] * (1 - bw) + target * bw;
}
F.set(G2);
for (let i = 0; i < F.length; i++) if (wet[i]) F[i] = Math.min(F[i], -2.5);
log('graded');

// ---- surfaces: polygons cut into 4 m grid pieces, triangulated and draped --------------------------------
const Hf = (x, z) => {   // the field, bilinear
  const fx = Math.max(0, Math.min(NX - 1.0001, (x - FX0) / CELL)), fz = Math.max(0, Math.min(NZ - 1.0001, (z - FZ0) / CELL));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  return F[j * NX + i] * (1 - u) * (1 - v) + F[j * NX + i + 1] * u * (1 - v) + F[(j + 1) * NX + i] * (1 - u) * v + F[(j + 1) * NX + i + 1] * u * v;
};
const LIFT = { road: 0.02, walk: 0.17, path: 0.05, ballast: 0.06 };
const TILE = 64, PIECE = 8;
// Surfaces are clipped to the map (plus a little), cut into 8 m grid pieces so they follow the ground, and
// stored as x, z pairs only: the game takes each vertex's height from ground.bin (plus the surface's lift).
const CORE = { minX: EXTENT.minX - 60, maxX: EXTENT.maxX + 60, minZ: EXTENT.minZ - 60, maxZ: EXTENT.maxZ + 60 };
const rectCL = (x0, z0, x1, z1) => [{ X: Math.round(x0 * S), Y: Math.round(z0 * S) }, { X: Math.round(x1 * S), Y: Math.round(z0 * S) }, { X: Math.round(x1 * S), Y: Math.round(z1 * S) }, { X: Math.round(x0 * S), Y: Math.round(z1 * S) }];
const cut = (subj, rect) => { const c = new CL.Clipper(); c.AddPaths(subj, CL.PolyType.ptSubject, true); c.AddPath(rect, CL.PolyType.ptClip, true); const t = new CL.PolyTree(); c.Execute(CL.ClipType.ctIntersection, t, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero); return CL.JS.PolyTreeToExPolygons(t); };
const exPaths = (e) => [e.outer, ...e.holes];
function drape(paths) {
  const xz = [];
  paths = CL.Clipper.CleanPolygons(paths, 0.05 * S);
  // nested: 512 m blocks, then 64 m tiles, then 8 m pieces, each clipped from its parent's piece only
  const split = (subj, x0, z0, x1, z1, size, leaf) => {
    for (let gx = Math.floor(x0 / size); gx * size < x1; gx++) for (let gz = Math.floor(z0 / size); gz * size < z1; gz++) {
      const a0 = Math.max(x0, gx * size), b0 = Math.max(z0, gz * size), a1 = Math.min(x1, (gx + 1) * size), b1 = Math.min(z1, (gz + 1) * size);
      if (a1 - a0 < 0.01 || b1 - b0 < 0.01) continue;
      const part = cut(subj, rectCL(a0, b0, a1, b1)); if (part.length) leaf(part, a0, b0, a1, b1);
    }
  };
  split(paths, CORE.minX, CORE.minZ, CORE.maxX, CORE.maxZ, 512, (blk, x0, z0, x1, z1) =>
    split(blk.flatMap(exPaths), x0, z0, x1, z1, TILE, (tile, a0, b0, a1, b1) =>
      split(tile.flatMap(exPaths), a0, b0, a1, b1, PIECE, (pieces) => {
        for (const pe of pieces) {
          const flat = [], holes = [];
          for (const p of pe.outer) flat.push(p.X / S, p.Y / S);
          for (const h of pe.holes) { holes.push(flat.length / 2); for (const p of h) flat.push(p.X / S, p.Y / S); }
          for (const i of earcut(flat, holes)) xz.push(+flat[i * 2].toFixed(2), +flat[i * 2 + 1].toFixed(2));
        }
      })));
  return xz;
}
// kerbs: one quad along every edge of the raised paving (stored as the edge's two ends; the game builds the face)
function kerbs(paths) {
  const xz = [];
  for (const r of CL.Clipper.CleanPolygons(paths, 0.05 * S)) for (let k = 0; k < r.length; k++) {
    const a = r[k], b = r[(k + 1) % r.length], ax = a.X / S, az = a.Y / S, bx = b.X / S, bz = b.Y / S;
    if (Math.max(ax, bx) < CORE.minX || Math.min(ax, bx) > CORE.maxX || Math.max(az, bz) < CORE.minZ || Math.min(az, bz) > CORE.maxZ) continue;
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 6));
    for (let q = 0; q < n; q++) xz.push(+(ax + (bx - ax) * q / n).toFixed(2), +(az + (bz - az) * q / n).toFixed(2), +(ax + (bx - ax) * (q + 1) / n).toFixed(2), +(az + (bz - az) * (q + 1) / n).toFixed(2));
  }
  return xz;
}
const surf = { road: drape(carriage), walk: drape(walk), path: drape(pathPoly), ballast: drape(ballast), kerb: kerbs(walk) };
log('draped', Object.entries(surf).map(([k, v]) => k + ' ' + (k === 'kerb' ? v.length / 4 + ' edges' : v.length / 6 + ' tris')).join(', '));

// ---- buildings ------------------------------------------------------------------------------------------------
const area2 = (r) => { let a = 0; for (let k = 0; k < r.length; k++) { const p = r[k], q = r[(k + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const simplify = (r) => { const o = []; for (const p of r) { const q = o[o.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.25) o.push(p); } if (o.length > 2 && Math.hypot(o[0][0] - o[o.length - 1][0], o[0][1] - o[o.length - 1][1]) < 0.25) o.pop(); return o; };
const HOUSE = /^(house|detached|semidetached_house|terrace|bungalow|residential|hut|cabin)$/;
const HERITAGE = /^(church|cathedral|chapel|civic|government|public|school|university|college|train_station|transportation|museum|courthouse)$/;
const buildings = [];
let hashSeed = 0; const hash = (n) => { let h = (n * 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };
for (const a of osm.areas) {
  const t = a.tags; if (!t.building || t.building === 'no' || t.location === 'underground' || levelOf(t) < 0) continue;
  if (t.building === 'roof' && !t.height && !t.min_height) continue;
  for (const pl of areaPolys(a)) {
    const ring = simplify(pl.outer); if (ring.length < 3) continue;
    const ar = Math.abs(area2(ring)); if (ar < 10) continue;
    const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    if (!inField(cx, cz)) continue;
    const levels = num(t['building:levels']), type = t.building;
    let height = num(t.height) || (levels ? levels * 3.4 + 1.2 : null);
    if (!height) height = HOUSE.test(type) ? 6.5 : /garage|shed|carport|kiosk|toilets/.test(type) ? 3.2 : type === 'apartments' ? 16 : HERITAGE.test(type) ? 12 : type === 'commercial' || type === 'office' ? Math.min(40, 10 + Math.sqrt(ar) * 0.4) : 9;
    const minH = num(t.min_height) || (num(t['building:min_level']) ? num(t['building:min_level']) * 3.4 : 0);
    const hs = ring.map(([x, z]) => Hf(x, z)), lo = Math.min(...hs), mid = hs.reduce((s, v) => s + v, 0) / hs.length;
    const r = hash(a.id);
    const name = t.name || '', mat = (t['building:material'] || t['building:facade:material'] || '').toLowerCase();
    let style;
    if (/sand|stone|tuff/.test(mat)) style = 'stone'; else if (/brick/.test(mat)) style = 'brick'; else if (/glass/.test(mat)) style = 'glass';
    else if (/concrete/.test(mat)) style = 'concrete'; else if (/wood|timber/.test(mat)) style = 'timber'; else if (/metal/.test(mat)) style = 'metal';
    else if (height >= 45) style = 'glass';
    else if (HOUSE.test(type)) style = r < 0.7 ? 'timber' : r < 0.85 ? 'render' : 'brick';
    else if (HERITAGE.test(type)) style = r < 0.55 ? 'brick' : 'stone';
    else if (/garage|shed|carport|industrial|warehouse|roof/.test(type)) style = 'metal';
    else style = height > 22 ? (r < 0.5 ? 'concrete' : r < 0.8 ? 'glass' : 'render') : r < 0.35 ? 'brick' : r < 0.7 ? 'render' : 'concrete';
    // landmarks get their own looks (src/world/brisbane/landmarks.js)
    let landmark = '';
    if (/brisbane grammar|great hall/i.test(name)) landmark = 'bgs';
    if (/city hall/i.test(name)) landmark = 'city_hall';
    if (/roma street/i.test(name) && /station|transportation|train/.test(type + (t.railway || '') + (t.public_transport || ''))) landmark = 'roma_station';
    buildings.push({ id: a.id, name, type, style, landmark, colour: t['building:colour'] || '', roof: t['roof:shape'] || (HOUSE.test(type) ? 'hipped' : 'flat'),
      base: +(lo - 0.6).toFixed(2), y0: +(mid + minH).toFixed(2), top: +(mid + height).toFixed(2), height: +height.toFixed(1),
      ring: ring.map(([x, z]) => [+x.toFixed(2), +z.toFixed(2)]), holes: pl.inner.map(simplify).filter((h) => h.length > 2 && Math.abs(area2(h)) > 6).map((h) => h.map(([x, z]) => [+x.toFixed(2), +z.toFixed(2)])) });
  }
}
// buildings inside the Brisbane Grammar School grounds are the school's, whatever they are called
const school = osm.areas.filter((a) => a.tags.amenity === 'school' && /brisbane grammar/i.test(a.tags.name || '')).flatMap((a) => areaPolys(a));
const inRing = (x, z, r) => { let c = false; for (let k = 0, m = r.length - 1; k < r.length; m = k++) { const a = r[k], b = r[m]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
for (const b of buildings) {
  const cx = b.ring.reduce((s, p) => s + p[0], 0) / b.ring.length, cz = b.ring.reduce((s, p) => s + p[1], 0) / b.ring.length;
  if (!b.landmark && school.some((pl) => inRing(cx, cz, pl.outer))) { b.landmark = 'bgs'; if (b.style !== 'glass') b.style = hash(b.id + 7) < 0.6 ? 'brick' : 'stone'; }
}
log('buildings', buildings.length, 'landmarks', buildings.filter((b) => b.landmark).map((b) => b.landmark + ':' + (b.name || b.id)).slice(0, 30).join(' | '));

// ---- trees: the mapped ones, and woods and parks filled in -------------------------------------------------
const blocked = (x, z, r) => {
  const i = Math.floor((x - FX0) / CELL), j = Math.floor((z - FZ0) / CELL); if (i < 0 || j < 0 || i >= CW || j >= CH) return true;
  if (cls[j * CW + i] === 2 || cls[j * CW + i] === 3) return true;
  const list = sgrid.get(Math.floor(x / SG) * 65536 + Math.floor(z / SG));
  if (list) for (const k of list) { const [ax, az, , bx, bz, , , core] = segs[k], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); if (Math.hypot(x - ax - dx * t, z - az - dz * t) < core + r) return true; }
  return false;
};
const bgrid = new Map();
buildings.forEach((b, k) => { const xs = b.ring.map((p) => p[0]), zs = b.ring.map((p) => p[1]); for (let gx = Math.floor(Math.min(...xs) / SG); gx <= Math.floor(Math.max(...xs) / SG); gx++) for (let gz = Math.floor(Math.min(...zs) / SG); gz <= Math.floor(Math.max(...zs) / SG); gz++) { const key = gx * 65536 + gz; (bgrid.get(key) || bgrid.set(key, []).get(key)).push(k); } });
const inBuilding = (x, z) => (bgrid.get(Math.floor(x / SG) * 65536 + Math.floor(z / SG)) || []).some((k) => inRing(x, z, buildings[k].ring));
const trees = [];
for (const n of osm.nodes) if (n.tags.natural === 'tree') { const [x, z] = P([n.lat, n.lon]); if (inField(x, z) && !inBuilding(x, z)) trees.push([+x.toFixed(1), +z.toFixed(1), +(num(n.tags.height) || 0)]); }
const mapped = trees.length;
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (const p of parks) {
  const dens = p.kind === 'wood' ? 1 / 90 : /park|common|recreation_ground|nature_reserve/.test(p.kind) ? 1 / 700 : 0;
  if (!dens) continue;
  const xs = p.outer.map((q) => q[0]), zs = p.outer.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const n = Math.min(4000, Math.round(Math.abs(area2(p.outer)) * dens));
  for (let k = 0, tries = 0; k < n && tries < n * 4; tries++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
    if (!inField(x, z) || !inRing(x, z, p.outer) || p.inner.some((h) => inRing(x, z, h)) || blocked(x, z, 2) || inBuilding(x, z)) continue;
    trees.push([+x.toFixed(1), +z.toFixed(1), 0]); k++;
  }
}
log('trees', trees.length, '(' + mapped + ' mapped)');

// ---- write ---------------------------------------------------------------------------------------------------
fs.mkdirSync(out, { recursive: true });
let lo = Infinity; for (const v of F) lo = Math.min(lo, v); const base = Math.floor(lo) - 1;
const q = new Uint16Array(F.length); for (let i = 0; i < F.length; i++) q[i] = Math.round((F[i] - base) * 100);
fs.writeFileSync(path.join(out, 'ground.bin'), Buffer.from(q.buffer));
fs.writeFileSync(path.join(out, 'class.bin'), Buffer.from(cls.buffer));
const order = ['road', 'walk', 'path', 'ballast', 'kerb'], ranges = {}; let off = 0;
const all = new Float32Array(order.reduce((s, k) => s + surf[k].length, 0));
for (const k of order) { all.set(surf[k], off); ranges[k] = [off, surf[k].length]; off += surf[k].length; }
fs.writeFileSync(path.join(out, 'surfaces.bin'), Buffer.from(all.buffer));
fs.writeFileSync(path.join(out, 'ground.json'), JSON.stringify({ cell: CELL, x0: FX0, z0: FZ0, nx: NX, nz: NZ, base, scale: 0.01, classCols: CW, classRows: CH, waterY: WATER_Y, lift: LIFT, surfaces: ranges }, null, 1));
const r2 = (pts) => pts.map(([x, z]) => [+x.toFixed(1), +z.toFixed(1)]);
const map = {
  attribution: 'Map data © OpenStreetMap contributors (ODbL 1.0), via BBBike; elevation: AWS Terrain Tiles',
  origin: ORIGIN, bbox: BBOX, extent: EXTENT, built: new Date().toISOString().slice(0, 10),
  roads: roads.map((r) => ({ id: r.id, cls: r.cls, name: r.name, width: +r.width.toFixed(1), walk: r.walk, oneway: r.oneway, lanes: r.lanes, maxspeed: r.maxspeed, bridge: r.bridge, tunnel: r.tunnel, layer: r.layer, atGrade: r.atGrade, pts: r2(r.pts), nodes: r.nodes })),
  paths: paths.map((p) => ({ cls: p.cls, width: p.width, pts: r2(p.pts) })),
  rails: rails.map((r) => ({ name: r.name, bridge: r.bridge, tunnel: r.tunnel, atGrade: r.atGrade, service: r.service, pts: r2(r.pts) })),
  water: water.map((p) => ({ name: p.name, outer: r2(p.outer), inner: p.inner.map(r2) })),
  parks: parks.map((p) => ({ kind: p.kind, outer: r2(p.outer), inner: p.inner.map(r2) })),
  pitches: pitches.map((p) => ({ sport: p.sport, outer: r2(p.outer), inner: p.inner.map(r2) })),
  places: namedAreas.map((a) => ({ name: a.name, kind: a.kind, outer: r2(a.polys[0].outer) })),
  buildings, trees,
};
fs.writeFileSync(path.join(out, 'map.json'), JSON.stringify(map));
for (const f of fs.readdirSync(out)) log(f, (fs.statSync(path.join(out, f)).size / 1e6).toFixed(2), 'MB');
