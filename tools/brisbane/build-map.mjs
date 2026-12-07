// Builds the Brisbane map the game loads, from the cached elevation (fetch-dem.mjs) and OpenStreetMap
// (fetch-osm.mjs, extract_osm.py) data. Writes public/data/brisbane/:
//   ground.bin / ground.json   the ground height, every 2 m, with roads graded flat across and smooth along
//   class.bin                  what covers the ground in each 2 m cell (paving, grass, water, ballast, sand)
//   surfaces.bin               road, footpath, path and rail-ballast triangles, plus kerb edges, indexed per 64 m tile
//                              (format: tools/brisbane/surfaces-format.md)
//   map.json                   roads, paths, rails, buildings, trees, furniture, walls, bridges, water, parks, names
// Usage: node tools/brisbane/build-map.mjs
// Map data © OpenStreetMap contributors (ODbL 1.0); elevation from AWS Terrain Tiles.
//
// GROUND. ground.json interp 'tri2': inside each 2 m cell (i, j) the height is the plane of one of its two triangles,
// split on (i,j)-(i+1,j+1) when i + j is even and on (i+1,j)-(i,j+1) when odd (the near terrain mesh's diagonals).
// The surfaces are cut on those triangles, so terrainY + lift is the drawn surface to the millimetre when terrainY
// interpolates the same way (a bilinear terrainY is off by up to the cell's twist, p99 5 cm on roads).
//
// BUILDINGS (map.buildings; heights in metres, y absolute like the ground):
//   base    lowest ground under the ring - 0.6: walls start here so nothing floats on a slope
//   y0      datum + minH. The datum is the mean ground under the ring (a part: its building's outline), but at most
//           max(2 m, 8% of the footprint's width) above the ring's lowest ground (the DEM has the CBD towers baked in
//           as bumps)
//   top     datum + height, raised if need be to clear the ground inside the footprint by 0.5 m; then bump = the
//           metres added (height and levels stay the building's own, so floors are not invented to fill a DEM bump)
//   height, minH       from OSM (height, min_height), else levels x the class's floor pitch (PITCH below: 4.0 m
//                      offices and civic, 3.3 apartments, 3.2 houses; plus roof:height, else 1.2 m on flat roofs and
//                      2 m on pitched), else the median of tagged buildings of the same class within 120 m, else a
//                      default by type. hSrc says which: height | levels | outline | neighbours | default | override
//                      (tools/brisbane/overrides/buildings.json; b.osm keeps OSM's own height and looks, b.ovr the key)
//   levels, minLevel   floors: building:levels / building:min_level when tagged, else derived from height with the same
//                      pitch, so levels and height agree
//   part, outline      building:part areas, and whole buildings 90% inside a bigger one, are their own extrusions
//                      (outline = their building's id); an outline 90% covered by its parts is dropped; the rest is the
//                      podium, cut back (several entries with one id) where ground-standing parts stand, as a part
//                      is where its taller siblings stand; parts that hang in the air (canopies) go to map.canopies
//   minH > 0           the walls start at y0 (stacked or raised parts), not at base
//   cls                height class (house, apartments, commercial, civic, industrial, small, parking, other). Only small
//                      residential buildings are houses: 4+ levels, 12 m+, or an untagged 600 m²+ footprint is apartments
// Decided constants (docs/brisbane/critique.md A1): kit-built facades use the facade kit's own grid, authoritative:
// ground floor 4.6 m, upper floors 3.5 m, parapet 1.1 m (height = 4.6 + (floors - 1) * 3.5 + 1.1); they re-derive
// their floors from height and their own datum. The pitch here only sets heights from levels; the flat builder keeps
// its 3.4 m floor from y0.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import earcut from 'earcut';
import { toLocal, EXTENT, ORIGIN, BBOX } from './geo.mjs';
const require = createRequire(import.meta.url);
const CL = require('clipper-lib');
const here = path.dirname(new URL(import.meta.url).pathname), cache = path.join(here, 'cache'), out = process.env.BNE_OUT || path.join(here, '../../public/data/brisbane');   // (BNE_OUT: write elsewhere, to compare a rebuild)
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

// sidewalk tags -> [left, right] of the way's direction, each 'yes', 'no', 'separate' (drawn as its own footway) or '' (untagged)
const sidewalks = (t) => {
  const v = (s) => (/^(no|none)$/.test(s) ? 'no' : s === 'separate' ? 'separate' : 'yes');
  const sw = t.sidewalk || '';
  let l = sw === 'both' || sw === 'yes' || sw === 'left' ? 'yes' : sw === 'right' || sw === 'no' || sw === 'none' ? 'no' : sw === 'separate' ? 'separate' : '';
  let r = sw === 'both' || sw === 'yes' || sw === 'right' ? 'yes' : sw === 'left' || sw === 'no' || sw === 'none' ? 'no' : sw === 'separate' ? 'separate' : '';
  if (t['sidewalk:both']) l = r = v(t['sidewalk:both']);
  if (t['sidewalk:left']) l = v(t['sidewalk:left']);
  if (t['sidewalk:right']) r = v(t['sidewalk:right']);
  return [l, r];
};
const roads = [], paths = [], rails = [], elevatedPaths = [];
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
    roads.push({ id: w.id, cls: hw, name: t.name || t.ref || '', width, widthTagged: !!num(t.width), walk, oneway: t.oneway === '-1' ? -1 : oneway ? 1 : 0, lanes: lanes || null,
      maxspeed: num(t.maxspeed), bridge: !!(t.bridge && t.bridge !== 'no'), tunnel: !!(t.tunnel && t.tunnel !== 'no'), layer: levelOf(t), atGrade: !elevated(t), pts, nodes: w.nodes,
      ref: t.ref || '', roundabout: t.junction === 'roundabout' || t.junction === 'circular', sidewalk: sidewalks(t), lit: t.lit || '', surface: t.surface || '',
      bridgeName: t['bridge:name'] || '', tunnelName: t['tunnel:name'] || '', structure: t['bridge:structure'] || '' });
  } else if (hw === 'pedestrian') {
    if (!elevated(t)) paths.push({ id: w.id, cls: 'pedestrian', name: t.name || '', width: num(t.width) || 8, raised: true, pts });
    else elevatedPaths.push({ id: w.id, cls: hw, name: t.name || '', width: num(t.width) || 8, t, pts });
  } else if (hw && PATHS[hw]) {
    if (/sidewalk|crossing/.test(t.footway || '')) continue;
    if (!elevated(t)) paths.push({ id: w.id, cls: hw, name: t.name || '', width: num(t.width) || PATHS[hw], pts });
    // footbridges, underpasses and covered walks are not draped; they go out as their own list for structures to build
    else elevatedPaths.push({ id: w.id, cls: hw, name: t.name || '', width: num(t.width) || PATHS[hw], t, pts });
  } else if (t.railway === 'rail' || t.railway === 'light_rail') {
    rails.push({ id: w.id, name: t.name || '', bridge: !!(t.bridge && t.bridge !== 'no'), tunnel: !!(t.tunnel && t.tunnel !== 'no'), atGrade: !elevated(t), service: t.service || '', pts,
      layer: levelOf(t), bridgeName: t['bridge:name'] || '', tunnelName: t['tunnel:name'] || '' });
  }
}
log('roads', roads.length, 'at grade', roads.filter((r) => r.atGrade).length, 'paths', paths.length, 'elevated paths', elevatedPaths.length, 'rails', rails.length);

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

// ---- the city's streets fitted to their building lines (Phase 2 fix) -----------------------------------------
// OSM's lanes tag counts travel lanes only, so Queen, Adelaide and Edward St came out 7-8 m wide with a 3 m footpath,
// and 78% of CBD frontage stood 1.6-15 m behind the footpath across bare lot or grass (no awnings, sunken corner
// strips). In the CBD and at Roma Street (URBAN) each named street is measured against its building lines: rays from
// its centre line every 6 m, both sides, to the first building edge within 30 m; per street name, the median of the
// nearer side's spare room past the carriageway (other roads count as obstacles at their kerb + 3 m, so a dual
// carriageway's halves never grow into each other). Where it leaves a footpath of 3.5 m or more, a kerbside lane
// (parking, loading, bus: 2.6 m, else 2.3; laneModel reads `kerbside`) is added on each side; the footpath then takes
// the rest, up to 6 m. The paving between it and the buildings is filled below (urbanFill).
const [CBDX, CBDZ] = toLocal(-27.4705, 153.0260), [ROMX, ROMZ] = toLocal(-27.4652, 153.0191);
const URBAN = (x, z) => Math.hypot(x - CBDX, z - CBDZ) < 650 || Math.hypot(x - ROMX, z - ROMZ) < 260;
const bldEarly = [];   // [{ ring, house }] ground-standing building outlines, before the buildings are built below
for (const a of osm.areas) {
  const t = a.tags; if (!t.building || /^(no|roof|carport)$/.test(t.building) || num(t.min_height) > 0 || num(t['building:min_level']) > 0 || elevated(t)) continue;
  for (const pl of a.polys) bldEarly.push({ ring: pl.outer.map(P), house: /^(house|detached|semidetached_house|bungalow|hut|cabin)$/.test(t.building), t });
}
const BG = 16, bEdges = new Map();
const addEdge = (a, b, pad, r) => { for (let gx = Math.floor(Math.min(a[0], b[0]) / BG); gx <= Math.floor(Math.max(a[0], b[0]) / BG); gx++) for (let gz = Math.floor(Math.min(a[1], b[1]) / BG); gz <= Math.floor(Math.max(a[1], b[1]) / BG); gz++) { const key = gx * 65536 + gz; (bEdges.get(key) || bEdges.set(key, []).get(key)).push([a[0], a[1], b[0], b[1], pad, r]); } };
for (const { ring } of bldEarly) for (let k = 0; k < ring.length; k++) addEdge(ring[k], ring[(k + 1) % ring.length], 0, null);
// other roads count as obstacles too, at their kerb plus 3 m of footpath (the other half of a dual carriageway, a
// parallel service road): a street is never widened into its neighbour
for (const r of grade) for (let k = 0; k + 1 < r.pts.length; k++) addEdge(r.pts[k], r.pts[k + 1], r.width / 2 + 3, r);
function rayHit(x, z, dx, dz, max, self) {   // distance to the first building edge along (dx, dz), or Infinity
  let best = Infinity; const seen = new Set();
  for (let s = 0; s <= max + BG; s += BG / 2) {
    const key = Math.floor((x + dx * s) / BG) * 65536 + Math.floor((z + dz * s) / BG); if (seen.has(key)) continue; seen.add(key);
    for (const [ax, az, bx, bz, pad, rr] of bEdges.get(key) || []) {
      if (rr === self) continue;
      const ex = bx - ax, ez = bz - az, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
      const t = ((ax - x) * ez - (az - z) * ex) / den, u = ((ax - x) * dz - (az - z) * dx) / den;
      if (t > 0 && u >= 0 && u <= 1 && t - pad < best) best = Math.max(0, t - pad);
    }
    if (best < s - BG) break;
  }
  return best <= max ? best : Infinity;
}
const FIT = /^(primary|secondary|tertiary|unclassified|residential)$/, corridor = new Map();
for (const r of grade) {
  if (!r.name || !FIT.test(r.cls) || r.roundabout || r.walk <= 0 || r.widthTagged) continue;
  const spare = corridor.get(r.name) || corridor.set(r.name, { spare: [], n: 0, roads: [] }).get(r.name);
  let inZone = 0, n = 0;
  for (let k = 0; k + 1 < r.pts.length; k++) {
    const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1], L = Math.hypot(bx - ax, bz - az); if (L < 1) continue;
    const ux = (bx - ax) / L, uz = (bz - az) / L;
    for (let s = 3; s < L - 2; s += 6) {
      const x = ax + ux * s, z = az + uz * s; n++; if (!URBAN(x, z)) continue; inZone++;
      const dl = rayHit(x, z, uz, -ux, 30, r), dr = rayHit(x, z, -uz, ux, 30, r);
      spare.n++; if (dl < Infinity && dr < Infinity) spare.spare.push(Math.min(dl, dr) - r.width / 2);
    }
  }
  if (n && inZone / n > 0.5) spare.roads.push(r);
}
let fitted = 0; const fitLog = [];
for (const [name, c] of corridor) {
  if (!c.roads.length || c.spare.length < 6 || c.spare.length < c.n * 0.4) continue;
  c.spare.sort((p, q) => p - q); const med = c.spare[c.spare.length >> 1];
  const kerb = med - 2.6 >= 3.5 ? 2.6 : med - 2.3 >= 3.5 ? 2.3 : 0, walk = Math.min(6, med - kerb);
  for (const r of c.roads) { if (kerb) { r.width += 2 * kerb; r.kerbside = kerb; } if (walk > r.walk) r.walk = +walk.toFixed(1); fitted++; }
  fitLog.push(name + ' ' + med.toFixed(1) + '>' + kerb + '/' + walk.toFixed(1));
}
log('streets fitted to their building lines', fitted, 'ways:', fitLog.join(', '));
const carriage = union(offsetLines(grade.map((r) => ({ pts: r.pts, r: r.width / 2 }))));
log('carriageway union', carriage.length, 'rings');
const pedAreas = osm.areas.filter((a) => a.tags['area:highway'] === 'pedestrian' || (a.tags.highway === 'pedestrian' && a.tags.area === 'yes') || a.tags.place === 'square');
// (an OSM ring comes in either winding: under the non-zero rule a clockwise square or mall cancelled the offset
// footways over it, which left Queen Street Mall's middle 8 m as bare lot between two kerbs. Each area is filled
// even-odd on its own first, which gives clipper's own winding; a pedestrian area's holes (kiosks, stair wells to
// the bus station) are paved over)
const areaCL = (rings) => { const c = new CL.Clipper(); c.AddPaths(rings.map(toCL), CL.PolyType.ptSubject, true); const sol = new CL.Paths(); c.Execute(CL.ClipType.ctUnion, sol, CL.PolyFillType.pftEvenOdd, CL.PolyFillType.pftEvenOdd); return sol; };
const walkRaw = union([
  ...offsetLines(grade.filter((r) => r.walk > 0).map((r) => ({ pts: r.pts, r: r.width / 2 + r.walk }))),
  ...offsetLines(paths.filter((p) => p.raised).map((p) => ({ pts: p.pts, r: p.width / 2 }))),
  ...pedAreas.flatMap((a) => a.polys.flatMap((pl) => areaCL([pl.outer.map(P)]))),
]);
// The city's paving reaches its buildings (Phase 2 fix): in URBAN, everything within 15 m of a footpath's outer edge
// is footpath too, up to the building lines (outlines shrunk 0.3 m, so the edge stays under the walls), except parks,
// gardens, pitches, water, car parks, railway land and other roads. No more lot or grass strips and sunken corner
// wedges between the footpath and the shopfronts, and the facades' fronts measure about 0 m to the footpath (awnings).
const URBAN_FILL = 15;
const circle = (x, z, r) => { const pts = []; for (let k = 0; k < 64; k++) pts.push([x + r * Math.cos(k * Math.PI / 32), z + r * Math.sin(k * Math.PI / 32)]); return toCL(pts); };
const zone = union([circle(CBDX, CBDZ, 650), circle(ROMX, ROMZ, 260)]);
const notPaving = (t) => /^(park|garden|pitch|golf_course|common|recreation_ground|playground|dog_park|nature_reserve|village_green)$/.test(t.leisure || '') ||
  /^(grass|meadow|village_green|cemetery|recreation_ground|allotments|orchard|flowerbed|greenfield|forest|railway|basin|reservoir)$/.test(t.landuse || '') ||
  /^(grassland|heath|scrub|wood|water)$/.test(t.natural || '') || t.waterway === 'riverbank' || t.amenity === 'parking';
const urbanRoads = grade.filter((r) => r.walk > 0 && r.cls !== 'service' && r.pts.some(([x, z]) => URBAN(x, z)));
const keepOut = union([
  ...carriage,
  ...osm.areas.filter((a) => !a.tags.building && notPaving(a.tags)).flatMap((a) => a.polys.flatMap((pl) => areaCL([pl.outer.map(P), ...pl.inner.map((r) => r.map(P))]))),
  ...offsetLines(rails.filter((r) => r.atGrade).map((r) => ({ pts: r.pts, r: 3 }))),
  ...(() => { const co = new CL.ClipperOffset(2, 0.25 * S), sol = new CL.Paths(); for (const { ring } of bldEarly) co.AddPaths(areaCL([ring]), CL.JoinType.jtMiter, CL.EndType.etClosedPolygon); co.Execute(sol, -0.3 * S); return sol; })(),
]);
const urbanFill = boolOp(CL.ClipType.ctDifference, boolOp(CL.ClipType.ctIntersection, union(offsetLines(urbanRoads.map((r) => ({ pts: r.pts, r: r.width / 2 + r.walk + URBAN_FILL })))), zone), keepOut);
const walk = boolOp(CL.ClipType.ctDifference, union([...walkRaw, ...urbanFill]), carriage);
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
  // rivers and creeks (tidal here) lie at WATER_Y; ponds, pools and basins at their own level, set from their banks below
  if (isWater(t)) water.push(...polys.map((p) => ({ ...p, name: t.name || '', river: t.water === 'river' || t.waterway === 'riverbank' || t.water === 'canal' || t.water === 'stream' })));
  else if (t.leisure === 'pitch') pitches.push(...polys.map((p) => ({ ...p, sport: t.sport || '' })));
  else if (grassy(t) || wooded(t)) parks.push(...polys.map((p) => ({ ...p, kind: wooded(t) ? 'wood' : t.leisure || t.landuse || t.natural, name: t.name || '', layer: levelOf(t) })));
  if (t.name && (t.leisure === 'park' || t.amenity || t.landuse === 'railway' || t.public_transport || t.railway)) namedAreas.push({ name: t.name, kind: t.leisure || t.amenity || t.railway || t.public_transport || t.landuse, polys });
}
log('cover classes done; water', water.length, 'parks', parks.length, 'pitches', pitches.length);

// ---- bare earth: the DEM's building roofs are replaced by a fill from the street level around them -----------------
// AWS Terrain Tiles are a surface model in the CBD (the towers are baked in as 20-60 m bumps: ground under the GPO read
// 18-38 m, Central Plaza's block 80-93 m). So before anything is graded, every OSM building footprint of 300 m² or more
// (parts included, none below ground) is dilated by a 3x3 node dilation of the 4 m DEM grid (5.7 m: the roof edges the
// 4 m resampling smears, and a tower's lean) and its DEM nodes are replaced by the harmonic (Laplace) fill from the
// unmasked nodes around it, never raised above the DEM. Water nodes are left alone. A block's ground is then a gentle
// surface between the streets around it, not a plateau. It is in the pipeline (not only at load): ground.json carries
// `bare`, and the loader (src/data/brisbane/index.js) then skips its footprint-blind opening (F_DSM) unless ?dtm=1.
// BARE=0 turns this off (the old DEM).
const BARE = process.env.BARE !== '0', BARE_MIN_AREA = 300, BARE_HALO = +(process.env.BARE_HALO || 36), BARE_FEATHER = 20, BARE_BLUR = +(process.env.BARE_BLUR || 16);
const bareStats = { masked: 0, lowered: 0, meanDrop: 0, maxDrop: 0 };
if (BARE) {
  const nx = dm.nx, nz = dm.nz, n = nx * nz, sp = dm.spacing, DEMH = new Float32Array(n);
  for (let k = 0; k < n; k++) DEMH[k] = dq[k] * dm.scale + dm.base;
  const rasterEO = (rings, cb) => {   // even-odd fill of rings (metres) onto the DEM nodes
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const r of rings) for (const [x, z] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let j = Math.max(0, Math.ceil((z0 - dm.minZ) / sp)); j <= Math.min(nz - 1, Math.floor((z1 - dm.minZ) / sp)); j++) {
      const z = dm.minZ + j * sp, xs = [];
      for (const r of rings) for (let a = 0, b = r.length - 1; a < r.length; b = a++) { const p = r[a], q = r[b]; if ((p[1] > z) !== (q[1] > z)) xs.push(p[0] + (z - p[1]) / (q[1] - p[1]) * (q[0] - p[0])); }
      xs.sort((u, v) => u - v);
      for (let m = 0; m + 1 < xs.length; m += 2) for (let i = Math.max(0, Math.ceil((xs[m] - dm.minX) / sp)); i <= Math.min(nx - 1, Math.floor((xs[m + 1] - dm.minX) / sp)); i++) cb(i, j);
    }
  };
  const fp = new Uint8Array(n), tall = new Uint8Array(n), wat = new Uint8Array(n);
  for (const a of osm.areas) {
    const t = a.tags; if (!(t.building || t['building:part'])) continue;
    if (t.building === 'no' || t['building:part'] === 'no' || t.location === 'underground' || levelOf(t) < 0 || /^(roof|carport)$/.test(t.building || '')) continue;
    for (const pl of areaPolys(a)) {
      let ar = 0; for (let k = 0; k < pl.outer.length; k++) { const p = pl.outer[k], q = pl.outer[(k + 1) % pl.outer.length]; ar += p[0] * q[1] - q[0] * p[1]; }
      if (Math.abs(ar) / 2 < BARE_MIN_AREA) continue;
      rasterEO([pl.outer], (i, j) => { fp[j * nx + i] = 1; });
      // a tall building's roof is smeared over BARE_HALO m of the 30 m source: in the CBD every footprint of 300 m² or more counts (most are untagged),
      // elsewhere those tagged 7 levels / 25 m or more
      const [cx, cz] = pl.outer[0], lv = num(t['building:levels']) || 0, hh = num(t.height) || 0;
      if (URBAN(cx, cz) || lv >= 7 || hh >= 25) rasterEO([pl.outer], (i, j) => { tall[j * nx + i] = 1; });
    }
  }
  for (const w of water) rasterEO([w.outer], (i, j) => { wat[j * nx + i] = 1; });
  const mask = new Uint8Array(n);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (fp[j * nx + i]) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < nx && jj < nz) mask[jj * nx + ii] = 1; }
  const chamfer = (src) => {   // distance to the nearest src node, metres (two-pass chamfer with 1 / 1.414 weights)
    const D = new Float32Array(n).fill(1e9), a = sp, b = sp * 1.4142;
    for (let k = 0; k < n; k++) if (src[k]) D[k] = 0;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; let d = D[k];
      if (i > 0) d = Math.min(d, D[k - 1] + a); if (j > 0) { d = Math.min(d, D[k - nx] + a); if (i > 0) d = Math.min(d, D[k - nx - 1] + b); if (i < nx - 1) d = Math.min(d, D[k - nx + 1] + b); } D[k] = d; }
    for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) { const k = j * nx + i; let d = D[k];
      if (i < nx - 1) d = Math.min(d, D[k + 1] + a); if (j < nz - 1) { d = Math.min(d, D[k + nx] + a); if (i < nx - 1) d = Math.min(d, D[k + nx + 1] + b); if (i > 0) d = Math.min(d, D[k + nx - 1] + b); } D[k] = d; }
    return D;
  };
  { const D = chamfer(tall); for (let k = 0; k < n; k++) if (D[k] <= BARE_HALO) mask[k] = 1; }   // the halo of the tall ones
  for (let k = 0; k < n; k++) if (wat[k]) mask[k] = 0;
  // the fill: start from the nearest anchor (breadth first), then successive over-relaxation of Laplace's equation
  const H = Float32Array.from(DEMH), list = []; for (let k = 0; k < n; k++) if (mask[k]) list.push(k);
  const seen = new Uint8Array(n); let front = []; for (let k = 0; k < n; k++) if (!mask[k]) seen[k] = 1;
  const nb = (k, cb) => { const i = k % nx; if (i > 0) cb(k - 1); if (i < nx - 1) cb(k + 1); if (k >= nx) cb(k - nx); if (k + nx < n) cb(k + nx); };
  for (const k of list) { let a = -1; nb(k, (m) => { if (a < 0 && !mask[m]) a = m; }); if (a >= 0) { front.push(k); seen[k] = 2; H[k] = DEMH[a]; } }
  while (front.length) { const nxt = []; for (const k of front) nb(k, (m) => { if (!seen[m]) { seen[m] = 2; H[m] = H[k]; nxt.push(m); } }); front = nxt; }
  const idx = Int32Array.from(list); let it = 0, delta = 1;
  for (; it < 6000 && delta > 0.002; it++) {
    delta = 0;
    for (const k of idx) {
      let s = 0, c = 0; nb(k, (m) => { s += H[m]; c++; });
      const v = H[k] + 1.9 * (s / c - H[k]); delta = Math.max(delta, Math.abs(v - H[k])); H[k] = v;
    }
  }
  // the 30 m source leaves the anchors jagged (3-4 m steps in 8 m along a street): the fill and a feather round it (BARE_FEATHER m)
  // are box-blurred (BARE_BLUR passes of 3x3 nodes: 16 is about 13 m sigma), and a node rises at most 1 m above its DEM
  const feather = chamfer(mask), W = new Float32Array(n); for (let k = 0; k < n; k++) W[k] = wat[k] ? 0 : Math.max(0, 1 - feather[k] / BARE_FEATHER);
  let A = H, B = new Float32Array(n);
  for (let pass = 0; pass < BARE_BLUR; pass++) {
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i; if (W[k] === 0) { B[k] = A[k]; continue; } let s = 0, c = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < nx && jj < nz && !wat[jj * nx + ii]) { s += A[jj * nx + ii]; c++; } }
      B[k] = c ? s / c : A[k];
    }
    [A, B] = [B, A];
  }
  const idx2 = []; for (let k = 0; k < n; k++) if (W[k] > 0) idx2.push(k);
  for (const k of idx2) H[k] = DEMH[k] * (1 - W[k]) + Math.min(DEMH[k] + 1, A[k]) * W[k];
  for (const k of idx2) {   // (the DEM is replaced by the fill: mask nodes, and the feather round them)
    if (mask[k]) bareStats.masked++; const d = DEMH[k] - H[k]; if (d <= 0.005) continue;
    bareStats.lowered++; bareStats.meanDrop += d; bareStats.maxDrop = Math.max(bareStats.maxDrop, d);
    dq[k] = Math.max(0, Math.round((H[k] - dm.base) / dm.scale));
  }
  // river-bank bias: the 30 m source reads ~15 m at the CBD bank where the water is at WATER_Y, and the fill anchors on that same bias.
  // The median excess of the CBD bank nodes (land within BANK_W m of water) over BANK_H (assumed real bank level, ~3 m AHD) is subtracted,
  // decaying with distance from the water (BIAS_L m) and tapering out at the edge of the CBD zone, so the bank meets the water.
  // BIAS=0 turns this off. Assumptions, not surveyed values: BANK_H, and a uniform bias over the CBD.
  if (process.env.BIAS !== '0') {
    const BANK_H = +(process.env.BANK_H || 3), BANK_W = 12, BIAS_L = +(process.env.BIAS_L || 300), Dw = chamfer(wat), ex = [];
    const dC = (k) => { const x = dm.minX + (k % nx) * sp, z = dm.minZ + Math.floor(k / nx) * sp; return Math.hypot(x - CBDX, z - CBDZ); };
    for (let k = 0; k < n; k++) if (!wat[k] && Dw[k] <= BANK_W && dC(k) < 700) ex.push(dq[k] * dm.scale + dm.base - BANK_H);
    // local bias: bank excess on a 64 m grid, spread by normalized convolution (40 passes of 3x3: ~330 m reach)
    const CS = 64, gx = Math.ceil(nx * sp / CS) + 1, gz = Math.ceil(nz * sp / CS) + 1, Sg = new Float32Array(gx * gz), Wg = new Float32Array(gx * gz);
    const cellOf = (k) => (Math.floor(Math.floor(k / nx) * sp / CS)) * gx + Math.floor((k % nx) * sp / CS);
    for (let k = 0; k < n; k++) if (!wat[k] && Dw[k] <= BANK_W && dC(k) < 900) { const c = cellOf(k), e = Math.max(0, dq[k] * dm.scale + dm.base - BANK_H); Sg[c] += e; Wg[c] += 1; }
    let S0 = Sg, W0 = Wg, S1 = new Float32Array(gx * gz), W1 = new Float32Array(gx * gz);
    for (let pass = 0; pass < 40; pass++) {
      for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) { let ss = 0, ww = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < gx && jj < gz) { ss += S0[jj * gx + ii]; ww += W0[jj * gx + ii]; } }
        S1[j * gx + i] = ss / 9; W1[j * gx + i] = ww / 9; }
      [S0, S1] = [S1, S0]; [W0, W1] = [W1, W0];
    }
    const biasAt = (k) => { const c = cellOf(k); return W0[c] > 1e-4 ? Math.min(14, S0[c] / W0[c]) : 0; };
    const bias = ex.length ? ex.sort((a, b) => a - b)[Math.floor(ex.length / 2)] : 0;
    let cnt = 0;
    for (let k = 0; k < n; k++) {
      if (wat[k]) continue; const taper = Math.max(0, Math.min(1, (800 - dC(k)) / 150)); if (!taper) continue;
      const sub = biasAt(k) * Math.exp(-Dw[k] / BIAS_L) * taper, h = dq[k] * dm.scale + dm.base;
      const nh = Math.max(0.6, h - sub); if (nh < h - 0.005) { dq[k] = Math.max(0, Math.round((nh - dm.base) / dm.scale)); cnt++; }
    }
    bareStats.bankBias = +bias.toFixed(2); bareStats.bankNodes = ex.length; bareStats.biasLowered = cnt;
    log('bank bias', bias.toFixed(2), 'm from', ex.length, 'bank nodes; lowered', cnt, 'nodes');
  }
  bareStats.meanDrop = +(bareStats.meanDrop / Math.max(1, bareStats.lowered)).toFixed(2); bareStats.maxDrop = +bareStats.maxDrop.toFixed(1);
  log('bare earth: masked', bareStats.masked, 'of', n, 'DEM nodes, lowered', bareStats.lowered, 'by', bareStats.meanDrop, 'm on average, up to', bareStats.maxDrop, 'm;', it, 'relaxation sweeps');
}

// ---- grading: the ground under every road is set to a smoothed profile of that road ------------------------
const F = new Float32Array(NX * NZ);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) F[j * NX + i] = dem(FX0 + i * CELL, FZ0 + j * CELL);
// the river's surface is drawn at WATER_Y (its bed is cut after grading, below)
const WATER_Y = 0.3;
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
// each water's surface height, from its banks before the bed is cut. The river's bed goes to -2.5 under WATER_Y; a pond
// (Roma Street Parklands' sit 20-40 m up) is drawn at its own level and dug 1.5 m below that, not into a pit under the
// river's level that pulled the footpaths round it down with it
const bed = new Float32Array(NX * NZ).fill(Infinity);
for (const w of water) {
  const hs = w.outer.map(([x, z]) => F[Math.max(0, Math.min(NZ - 1, Math.round((z - FZ0) / CELL))) * NX + Math.max(0, Math.min(NX - 1, Math.round((x - FX0) / CELL)))]).sort((a, b) => a - b);
  w.level = w.river ? WATER_Y : +Math.max(WATER_Y, hs[Math.floor(hs.length * 0.05)] - 0.3).toFixed(2);
  const d = w.river ? -2.5 : w.level - 1.5;
  fillRings([w.outer, ...w.inner], (i, j) => { for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const k = (j + b) * NX + i + a; bed[k] = Math.min(bed[k], d); } });
}
for (let i = 0; i < F.length; i++) F[i] = Math.min(F[i], bed[i]);
log('graded');

// ---- surfaces: polygons cut along the 2 m lattice of the field, triangulated and draped ---------------------------
const Hf = (x, z) => {   // the field, bilinear
  const fx = Math.max(0, Math.min(NX - 1.0001, (x - FX0) / CELL)), fz = Math.max(0, Math.min(NZ - 1.0001, (z - FZ0) / CELL));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  return F[j * NX + i] * (1 - u) * (1 - v) + F[j * NX + i + 1] * u * (1 - v) + F[(j + 1) * NX + i] * (1 - u) * v + F[(j + 1) * NX + i + 1] * u * v;
};
const LIFT = { road: 0.02, walk: 0.17, path: 0.05, ballast: 0.06 };
const TILE = 64, PIECE = 8, UNIT = 0.001;
// Surfaces are clipped to the map (plus a little) and cut so that no triangle crosses a line of the 2 m field
// lattice or the diagonal the terrain mesh draws in that cell ((i + j) even: (i, j)-(i+1, j+1); odd: (i+1, j)-(i, j+1),
// as world/brisbane/index.js chunkGeo). Every piece then lies in one triangle of the ground's triangulation, so a
// surface draped at its corners (the game takes each vertex's height from ground.bin, plus the surface's lift) is
// exactly that triangle's plane + lift: it agrees with the drawn terrain and with a terrainY that interpolates the
// same triangles (ground.json interp 'tri2'), to the millimetre. (Against a bilinear terrainY it is off by the cell's
// twist: p99 5 cm on roads. Cut at 8 m the triangles sagged up to a metre below the ground on crests.)
// Clipper cuts 8 m pieces; earcut triangulates them; the triangles are split on the lattice and diagonal lines
// (convex clips, no clipper calls); a ground triangle the pieces fill is written as that one triangle.
// Stored indexed per 64 m tile in millimetres (tools/brisbane/surfaces-format.md).
const CORE = { minX: EXTENT.minX - 60, maxX: EXTENT.maxX + 60, minZ: EXTENT.minZ - 60, maxZ: EXTENT.maxZ + 60 };
const rectCL = (x0, z0, x1, z1) => [{ X: Math.round(x0 * S), Y: Math.round(z0 * S) }, { X: Math.round(x1 * S), Y: Math.round(z0 * S) }, { X: Math.round(x1 * S), Y: Math.round(z1 * S) }, { X: Math.round(x0 * S), Y: Math.round(z1 * S) }];
const cut = (subj, rect) => { const c = new CL.Clipper(); c.AddPaths(subj, CL.PolyType.ptSubject, true); c.AddPath(rect, CL.PolyType.ptClip, true); const t = new CL.PolyTree(); c.Execute(CL.ClipType.ctIntersection, t, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero); return CL.JS.PolyTreeToExPolygons(t); };
const exPaths = (e) => [e.outer, ...e.holes];
// a convex polygon split by the line g(p) = 0; the crossing point is computed from the edge's ends in a fixed order,
// so the two triangles sharing an edge get the same point (no cracks once welded)
function splitConvex(poly, g) {
  const lo = [], hi = [];
  for (let k = 0; k < poly.length; k++) {
    const p = poly[k], q = poly[(k + 1) % poly.length], dp = g(p), dq = g(q);
    if (dp <= 0) lo.push(p); if (dp >= 0) hi.push(p);
    if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
      const [a, b, ga, gb] = p[0] < q[0] || (p[0] === q[0] && p[1] < q[1]) ? [p, q, dp, dq] : [q, p, dq, dp], t = ga / (ga - gb);
      const m = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      lo.push(m); hi.push(m);
    }
  }
  return [lo, hi];
}
// the ground's triangulation as four families of lines, in cell units u = (x - x0) / 2, w = (z - z0) / 2:
// u = k, w = k, u - w = 2k and u + w = 2k (the diagonals of the even and odd cells)
const LINES = [[(p) => (p[0] - FX0) / CELL, 1], [(p) => (p[1] - FZ0) / CELL, 1], [(p) => (p[0] - FX0 - p[1] + FZ0) / CELL, 2], [(p) => (p[0] - FX0 + p[1] - FZ0) / CELL, 2]];
function latticeSplit(tri) {   // -> convex polygons, each inside one triangle of the ground
  let polys = [tri];
  for (const [f, step] of LINES) {
    const next = [];
    for (let poly of polys) {
      const vs = poly.map(f), k0 = Math.floor(Math.min(...vs) / step) + 1, k1 = Math.ceil(Math.max(...vs) / step) - 1;
      for (let k = k0; k <= k1; k++) { const [a, b] = splitConvex(poly, (p) => f(p) - k * step); if (a.length > 2) next.push(a); poly = b; if (poly.length < 3) break; }
      if (poly.length > 2) next.push(poly);
    }
    polys = next;
  }
  return polys;
}
// which ground triangle a point is in, and that triangle's corners
const groundTri = (x, z) => {
  const fu = (x - FX0) / CELL, fw = (z - FZ0) / CELL, i = Math.floor(fu), j = Math.floor(fw), u = fu - i, w = fw - j, odd = (i + j) & 1;
  return { key: (i * 4096 + j) * 2 + (odd ? (u + w <= 1 ? 0 : 1) : (u >= w ? 0 : 1)), i, j, odd, half: odd ? (u + w <= 1 ? 0 : 1) : (u >= w ? 0 : 1) };
};
const triCorners = ({ i, j, odd, half }) => {
  const P = (a, b) => [FX0 + (i + a) * CELL, FZ0 + (j + b) * CELL];
  return odd ? (half ? [P(1, 0), P(1, 1), P(0, 1)] : [P(0, 0), P(1, 0), P(0, 1)]) : half ? [P(0, 0), P(1, 1), P(0, 1)] : [P(0, 0), P(1, 0), P(1, 1)];
};
// per kind and 64 m tile: welded vertices (mm from the tile's corner) and indices
const KINDS = ['road', 'walk', 'path', 'ballast', 'kerb'], stiles = new Map();
const stile = (kind, tx, tz) => { const k = kind + '|' + tx + '|' + tz; let t = stiles.get(k); if (!t) stiles.set(k, (t = { kind: KINDS.indexOf(kind), tx, tz, v: [], idx: [], weld: new Map() })); return t; };
const vid = (t, x, z) => {
  const qx = Math.round((x - t.tx * TILE) / UNIT), qz = Math.round((z - t.tz * TILE) / UNIT), key = qx * 65536 + qz;
  if (qx < 0 || qz < 0 || qx > 65535 || qz > 65535) throw new Error('vertex outside its tile ' + x + ',' + z);
  let k = t.weld.get(key); if (k === undefined) { k = t.v.length / 2; t.v.push(qx, qz); t.weld.set(key, k); } return k;
};
const stat = { tris: {}, area: {} };
function drape(paths, kind) {
  paths = CL.Clipper.CleanPolygons(paths, 0.05 * S);
  // nested: 512 m blocks, then 64 m tiles, then 8 m pieces, each clipped from its parent's piece only
  const split = (subj, x0, z0, x1, z1, size, leaf) => {
    for (let gx = Math.floor(x0 / size); gx * size < x1; gx++) for (let gz = Math.floor(z0 / size); gz * size < z1; gz++) {
      const a0 = Math.max(x0, gx * size), b0 = Math.max(z0, gz * size), a1 = Math.min(x1, (gx + 1) * size), b1 = Math.min(z1, (gz + 1) * size);
      if (a1 - a0 < 0.01 || b1 - b0 < 0.01) continue;
      const part = cut(subj, rectCL(a0, b0, a1, b1)); if (part.length) leaf(part, a0, b0, a1, b1, gx, gz);
    }
  };
  let n = 0, area = 0;
  split(paths, CORE.minX, CORE.minZ, CORE.maxX, CORE.maxZ, 512, (blk, x0, z0, x1, z1) =>
    split(blk.flatMap(exPaths), x0, z0, x1, z1, TILE, (tile, a0, b0, a1, b1, tx, tz) => {
      const t = stile(kind, tx, tz);
      split(tile.flatMap(exPaths), a0, b0, a1, b1, PIECE, (pieces) => {
        for (const pe of pieces) {
          const flat = [], holes = [];
          for (const p of pe.outer) flat.push(p.X / S, p.Y / S);
          for (const h of pe.holes) { holes.push(flat.length / 2); for (const p of h) flat.push(p.X / S, p.Y / S); }
          const ix = earcut(flat, holes), groups = new Map();
          for (let k = 0; k < ix.length; k += 3) for (const poly of latticeSplit([0, 1, 2].map((q) => [flat[ix[k + q] * 2], flat[ix[k + q] * 2 + 1]]))) {
            let ar = 0, cx = 0, cz = 0;
            for (let q = 0; q < poly.length; q++) { const p = poly[q], r = poly[(q + 1) % poly.length]; ar += p[0] * r[1] - r[0] * p[1]; cx += p[0]; cz += p[1]; }
            const g = groundTri(cx / poly.length, cz / poly.length); let e = groups.get(g.key);
            if (!e) groups.set(g.key, (e = { g, area: 0, polys: [] }));
            e.area += Math.abs(ar) / 2; e.polys.push(poly);
          }
          // a ground triangle (2 m²) the pieces fill is written whole; in one they only part fill, the piece of the polygon
          // inside it is cut again (clipper) and triangulated afresh, which is a third as many triangles as earcut's
          // slivers chopped by the lattice. Edges meet in T-junctions, which are not cracks: the height is linear along
          // a ground triangle's edge.
          const subj = exPaths(pe), polysOf = (e) => {
            if (e.area > CELL * CELL / 2 - 1e-3) return [triCorners(e.g)];
            const out = [];
            for (const x of cut(subj, toCL(triCorners(e.g)))) {
              const fl = [], hl = [];
              for (const p of x.outer) fl.push(p.X / S, p.Y / S);
              for (const h of x.holes) { hl.push(fl.length / 2); for (const p of h) fl.push(p.X / S, p.Y / S); }
              const ix2 = earcut(fl, hl); for (let k = 0; k < ix2.length; k += 3) out.push([0, 1, 2].map((q) => [fl[ix2[k + q] * 2], fl[ix2[k + q] * 2 + 1]]));
            }
            return out.length ? out : e.polys;
          };
          for (const e of groups.values()) for (const poly of polysOf(e)) {
            const ids = poly.map(([x, z]) => vid(t, x, z));
            for (let q = 1; q + 1 < ids.length; q++) {
              let a = ids[0], b = ids[q], c = ids[q + 1]; if (a === b || b === c || a === c) continue;
              const cr = (t.v[b * 2] - t.v[a * 2]) * (t.v[c * 2 + 1] - t.v[a * 2 + 1]) - (t.v[b * 2 + 1] - t.v[a * 2 + 1]) * (t.v[c * 2] - t.v[a * 2]);
              if (Math.abs(cr) < 2) continue;   // (slivers under a square millimetre)
              if (cr > 0) [b, c] = [c, b];   // front face up: a negative cross product in plan (x east, z south)
              t.idx.push(a, b, c); n++; area += Math.abs(cr) / 2 * UNIT * UNIT;
            }
          }
        }
      });
    }));
  stat.tris[kind] = n; stat.area[kind] = Math.round(area);
}
// kerbs: one quad along every edge of the raised paving, cut where it crosses the ground's triangles so its top meets the
// footpath's vertices; stored as the edge's two ends in ring order (the game builds the face; (dz, -dx) faces the road)
function kerbs(paths) {
  let n = 0;
  for (const r of CL.Clipper.CleanPolygons(paths, 0.05 * S)) for (let k = 0; k < r.length; k++) {
    const a = r[k], b = r[(k + 1) % r.length], ax = a.X / S, az = a.Y / S, bx = b.X / S, bz = b.Y / S;
    if (Math.max(ax, bx) < CORE.minX || Math.min(ax, bx) > CORE.maxX || Math.max(az, bz) < CORE.minZ || Math.min(az, bz) > CORE.maxZ) continue;
    const ts = [0, 1];
    for (const [f, step] of LINES) {
      const p0 = f([ax, az]), p1 = f([bx, bz]); if (p0 === p1) continue;
      for (let q = Math.floor(Math.min(p0, p1) / step) + 1; q * step < Math.max(p0, p1); q++) ts.push((q * step - p0) / (p1 - p0));
    }
    ts.sort((p, q) => p - q);
    for (let q = 0; q + 1 < ts.length; q++) {
      if (ts[q + 1] - ts[q] < 1e-6) continue;
      const x0 = ax + (bx - ax) * ts[q], z0 = az + (bz - az) * ts[q], x1 = ax + (bx - ax) * ts[q + 1], z1 = az + (bz - az) * ts[q + 1];
      if (Math.hypot(x1 - x0, z1 - z0) < 0.005) continue;   // a cut a hair from a lattice line: a degenerate face
      const t = stile('kerb', Math.floor((x0 + x1) / 2 / TILE), Math.floor((z0 + z1) / 2 / TILE)), i0 = vid(t, x0, z0), i1 = vid(t, x1, z1);
      if (i0 !== i1) { t.idx.push(i0, i1); n++; }
    }
  }
  stat.tris.kerb = n;
}
drape(carriage, 'road'); drape(walk, 'walk'); drape(pathPoly, 'path'); drape(ballast, 'ballast'); kerbs(walk);
log('draped', Object.entries(stat.tris).map(([k, v]) => k + ' ' + v + (k === 'kerb' ? ' edges' : ' tris, ' + (stat.area[k] / 1e6).toFixed(3) + ' km²')).join('; '));

// ---- buildings ------------------------------------------------------------------------------------------------
// Height, in order: a sane height tag; building:levels x the class's floor pitch (+ roof:height, or 1.2 m of parapet and
// plant on flat roofs, 2 m on pitched); for untagged buildings the median of tagged ones of the same class within 120 m;
// else a default by type. Parts (building:part) are their own extrusions from min_height; an outline whose parts cover
// 90% of it is dropped (the parts are the building), otherwise it stays as the podium.
const area2 = (r) => { let a = 0; for (let k = 0; k < r.length; k++) { const p = r[k], q = r[(k + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const simplify = (r) => { const o = []; for (const p of r) { const q = o[o.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.25) o.push(p); } if (o.length > 2 && Math.hypot(o[0][0] - o[o.length - 1][0], o[0][1] - o[o.length - 1][1]) < 0.25) o.pop(); return o; };
const HOUSE = /^(house|detached|semidetached_house|terrace|bungalow|residential|hut|cabin)$/;
const HERITAGE = /^(church|cathedral|chapel|civic|government|public|school|university|college|train_station|transportation|museum|courthouse)$/;
const SMALL = /garage|shed|carport|kiosk|toilets/;
// class -> floor-to-floor pitch (m). Offices measured 4.29 median (height/levels over 74 tagged commercial in Brisbane;
// 4.42 over all with levels > 2), apartments 3.44, houses 3.3.
const PITCH = { house: 3.2, small: 3.0, apartments: 3.3, civic: 4.0, commercial: 4.0, industrial: 4.5, parking: 3.0, other: 4.0 };
const classOf = (type) => HOUSE.test(type) ? 'house' : SMALL.test(type) ? 'small' : /^(apartments|dormitory)$/.test(type) ? 'apartments' :
  HERITAGE.test(type) ? 'civic' : /^(commercial|office|retail|hotel|tower|supermarket|hospital|mixed_use)$/.test(type) ? 'commercial' :
  /^(industrial|warehouse|manufacture|depot|hangar)$/.test(type) ? 'industrial' : /^(parking|carport)$/.test(type) ? 'parking' : 'other';
// building=residential (and house, terrace...) is a class of use, not a form: in Brisbane it tags Spring Hill's
// Queenslanders and the CBD's apartment towers alike (Phase 0 drew 38-level towers in weatherboard). A house-class
// building is apartments when it has 4 or more levels or a height of 12 m or more, or, untagged, a footprint of
// 600 m² or more (houses here: p99 341 m²; residential p90 348 m²). Small untagged ones stay houses. A last pass after
// the heights are resolved (outline and neighbour heights) moves any house still 12 m or taller to apartments too.
const FLATS_AREA = 600, FLATS_LEVELS = 4, FLATS_H = 12;
const houseOrFlats = (cls, t, ar) => {
  if (cls !== 'house') return cls;
  const lv = okL(num(t['building:levels'])), h = okH(num(t.height));
  return lv >= FLATS_LEVELS || h >= FLATS_H || (!lv && !h && ar >= FLATS_AREA) ? 'apartments' : 'house';
};
// which tagged neighbours an untagged building may borrow a height from ('yes' and friends borrow from any big class)
const KIN = { house: ['house'], small: ['small'], apartments: ['apartments', 'other'], civic: ['civic', 'other'], commercial: ['commercial', 'other'],
  industrial: ['industrial'], parking: ['parking'], other: ['other', 'commercial', 'apartments', 'civic'] };
const defaultHeight = (type, cls, ar) => cls === 'house' ? 6.5 : cls === 'small' ? 3.2 : type === 'apartments' || (cls === 'apartments' && HOUSE.test(type)) ? 16 : cls === 'civic' ? 12 :
  /^(commercial|office|tower)$/.test(type) ? Math.min(40, 10 + Math.sqrt(ar) * 0.4) : 9;
const okH = (v, lo = 2) => (v !== null && v >= lo && v <= 400 ? v : null);   // height '0', '1' or 9999 is noise
const okL = (v) => (v !== null && v >= 1 && v <= 120 ? Math.round(v) : null);
const pitched = (t, cls) => (t['roof:shape'] ? t['roof:shape'] !== 'flat' : cls === 'house');
const recs = [], byKey = new Map();
for (const a of osm.areas) {
  const t = a.tags, part = !t.building && !!t['building:part'];
  if (!t.building && !part) continue;
  if (t.building === 'no' || t['building:part'] === 'no' || t.location === 'underground' || levelOf(t) < 0) continue;
  if ((t.building === 'roof' || t['building:part'] === 'roof') && !t.height && !t.min_height && !t['building:min_level']) continue;
  const key = (a.from_way ? 'w' : 'r') + a.id;
  for (const pl of areaPolys(a)) {
    const ring = simplify(pl.outer); if (ring.length < 3) continue;
    const ar = Math.abs(area2(ring)); if (ar < (part ? 2 : 10)) continue;
    const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    if (!inField(cx, cz)) continue;
    const type = t.building || t['building:part'], rec = { id: a.id, key, t, part, type, cls: houseOrFlats(classOf(type), t, ar), ring, inner: pl.inner, ar, cx, cz, parts: [], outline: null };
    recs.push(rec); if (!byKey.has(key)) byKey.set(key, []); byKey.get(key).push(rec);
  }
}
const inRing = (x, z, r) => { let c = false; for (let k = 0, m = r.length - 1; k < r.length; m = k++) { const a = r[k], b = r[m]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const gridOf = (list) => { const g = new Map(); list.forEach((b, k) => { const xs = b.ring.map((p) => p[0]), zs = b.ring.map((p) => p[1]); for (let gx = Math.floor(Math.min(...xs) / SG); gx <= Math.floor(Math.max(...xs) / SG); gx++) for (let gz = Math.floor(Math.min(...zs) / SG); gz <= Math.floor(Math.max(...zs) / SG); gz++) { const key = gx * 65536 + gz; (g.get(key) || g.set(key, []).get(key)).push(k); } }); return g; };
// parts to outlines: the type=building relation if there is one, else the smallest outline around the part's centre
const outlines = recs.filter((r) => !r.part), partsAll = recs.filter((r) => r.part), ogrid = gridOf(outlines);
for (const rel of osm.relations || []) {
  const o = rel.members.filter((m) => m.role === 'outline').flatMap((m) => byKey.get(m.type + m.ref) || []).filter((r) => !r.part)[0];
  if (o) for (const m of rel.members) if (m.role === 'part') for (const p of byKey.get(m.type + m.ref) || []) if (p !== o && !p.outline) { p.outline = o; o.parts.push(p); }
}
for (const p of partsAll) if (!p.outline) {
  let best = null;
  for (const k of ogrid.get(Math.floor(p.cx / SG) * 65536 + Math.floor(p.cz / SG)) || []) { const o = outlines[k]; if (inRing(p.cx, p.cz, o.ring) && (!best || o.ar < best.ar)) best = o; }
  if (best) { p.outline = best; best.parts.push(p); }
}
// a whole building inside another (a tower mapped as its own building=* within its block's outline) is that block's
// part: it held 49 pairs, and the block took a neighbour median, e.g. an 80 m slab round Aurora Tower. The block must
// hold 85% of it and be bigger (of two duplicate outlines the higher id); chains go to the outermost block. A duplicate
// then covers its block, which is dropped like any outline its parts cover.
const interArea = (a, b) => boolOp(CL.ClipType.ctIntersection, [toCL(a)], [toCL(b)]).reduce((s, q) => s + Math.abs(CL.Clipper.Area(q)), 0) / (S * S);
const nestIn = new Map();
for (const r of outlines) if (!r.parts.length) {
  let best = null;
  for (const k of ogrid.get(Math.floor(r.cx / SG) * 65536 + Math.floor(r.cz / SG)) || []) {
    const o = outlines[k]; if (o === r || o.ar < r.ar || (o.ar === r.ar && o.id <= r.id) || (best && o.ar >= best.ar)) continue;
    if (interArea(r.ring, o.ring) >= 0.85 * r.ar) best = o;
  }
  if (best) nestIn.set(r, best);
}
let nested = 0; const nestedIds = new Set();
for (const [r] of nestIn) {
  let o = nestIn.get(r); while (nestIn.has(o)) o = nestIn.get(o);
  r.part = true; r.nested = true; r.outline = o; o.parts.push(r); nested++; nestedIds.add(r.id);
}
// own height from tags (null when untagged)
const tagged = (r) => {
  const t = r.t, f = PITCH[r.cls] || 4, lv = okL(num(t['building:levels']));
  let roofH = okH(num(t['roof:height']), 0.3) || (okL(num(t['roof:levels'])) || 0) * f * 0.75;
  // a roof over half the height of the floors under it is a mistag (185 Wharf St: 30 levels, roof:height 138.25)
  if (lv && roofH > 0.5 * lv * f) roofH = 0;
  let h = okH(num(t.height), r.part ? 0.5 : 2);
  // so is under 2.2 m a floor on a tall building (Heritage Lanes: height 39, 34 levels): the levels win
  if (h && lv >= 10 && h / lv < 2.2) h = null;
  if (h) return { h, src: 'height', roofH };
  if (lv) return { h: lv * f + (roofH || (pitched(t, r.cls) ? 2 : 1.2)), src: 'levels', roofH };
  return { h: null, src: '', roofH };
};
for (const r of recs) Object.assign(r, tagged(r));
// an outline mostly covered by its parts is dropped; one that is not is the podium, and if its own tag is the tower's
// height (1 William St tags the outline 179 m) it is treated as untagged so it does not become a 179 m slab
const covered = (o) => {
  const inter = boolOp(CL.ClipType.ctIntersection, union(o.parts.map((p) => toCL(p.ring))), [toCL(o.ring)]);
  return inter.reduce((s, q) => s + CL.Clipper.Area(q), 0) / (S * S) / o.ar;
};
let dropped = 0;
for (const o of outlines) if (o.parts.length) {
  o.cover = covered(o);
  const top = Math.max(...o.parts.map((p) => p.h || 0));
  if (o.cover >= 0.9) { o.drop = true; dropped++; }
  else if (o.h && top && o.h >= 0.8 * top) { o.h = null; o.src = ''; o.podiumCap = top; }
}
// neighbour medians, from tagged whole buildings only (parts are tower pieces, podiums are partial)
const sources = recs.filter((r) => !r.part && !r.parts.length && r.h), SN = 120, ngrid = new Map();
sources.forEach((s, k) => { const key = Math.floor(s.cx / SN) * 65536 + Math.floor(s.cz / SN); (ngrid.get(key) || ngrid.set(key, []).get(key)).push(k); });
for (const r of recs) {
  if (r.h || r.drop) continue;
  const def = defaultHeight(r.type, r.cls, r.ar);
  if (r.parts.length) {
    // a podium (the part of the outline its parts leave uncovered): its type's default, no taller than the lowest
    // part standing on the ground, never a neighbour median (that made 60-90 m slabs round 20-60 m towers)
    const lows = r.parts.map((p) => p.h).filter((h, k) => h && !(num(r.parts[k].t.min_height) > 2.5) && !(num(r.parts[k].t['building:min_level']) > 0));
    r.h = Math.min(def, lows.length ? Math.min(...lows) : def); r.src = 'default';
  } else if (!r.part) {
    const hs = [], gx = Math.floor(r.cx / SN), gz = Math.floor(r.cz / SN);
    for (let i = gx - 1; i <= gx + 1; i++) for (let j = gz - 1; j <= gz + 1; j++) for (const k of ngrid.get(i * 65536 + j) || []) {
      const s = sources[k]; if (KIN[r.cls].includes(s.cls) && Math.hypot(s.cx - r.cx, s.cz - r.cz) <= SN) hs.push(s.h);
    }
    if (hs.length >= 3) {
      hs.sort((a, b) => a - b);
      // a small footprint does not become a tall stick: at most 3x its width (or its type's default)
      r.h = Math.min(hs[hs.length >> 1], Math.max(def, 3 * Math.sqrt(r.ar))); r.src = 'neighbours';
    }
  } else if (r.outline && r.outline.h && r.outline.src !== 'neighbours') { r.h = r.outline.h; r.src = 'outline'; }
  if (!r.h) { r.h = def; r.src = 'default'; }
  if (r.podiumCap) r.h = Math.min(r.h, r.podiumCap);
}
let reclassed = 0;
for (const r of recs) if (r.cls === 'house' && r.h >= FLATS_H) { r.cls = 'apartments'; reclassed++; }
const buildings = [];
let hashSeed = 0; const hash = (n) => { let h = (n * 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };
const groundOf = (ring) => { const hs = ring.map(([x, z]) => Hf(x, z)); return { lo: Math.min(...hs), mid: hs.reduce((s, v) => s + v, 0) / hs.length }; };
// the datum (ground floor level): the mean ground under the ring, but no more than a slope's worth (8% of the
// footprint's width, at least 2 m) above its lowest point. The DEM is a surface model in the CBD with the towers baked
// in as 20-50 m bumps (Riverside Centre's ring spans 24.5-73.6 m), and a mean datum drew Riverside 30 m too tall.
// Where a bump inside a footprint still stands above the roof (a podium round its tower's bump, a low building on
// one), that piece's top is raised to clear it by 0.5 m rather than the datum, so a tower's pieces keep one datum.
const hiInside = (rc) => {
  // the 85th percentile of the ground under the piece, not its maximum: a tower's bump in the DEM leaks into the ring
  // and the grid of every podium or neighbour round it (GPO read 12.7 m too tall from one such sample)
  const hs = rc.ring.map(([x, z]) => Hf(x, z));
  const xs = rc.ring.map((p) => p[0]), zs = rc.ring.map((p) => p[1]);
  for (let x = Math.min(...xs) + 2; x < Math.max(...xs); x += 4) for (let z = Math.min(...zs) + 2; z < Math.max(...zs); z += 4) if (inRing(x, z, rc.ring) && !rc.inner.some((h) => inRing(x, z, h))) hs.push(Hf(x, z));
  hs.sort((a, b) => a - b);
  return hs[Math.min(hs.length - 1, Math.floor(0.85 * hs.length))];
};
// how far a top may be raised to clear the ground in its footprint: a slope's worth (the datum's allowance) and at most a
// fifth of the building's own height (at least 1 m), not the whole of a DEM bump. Raised parts (minH > 0) are not raised.
const raiseCap = (rc, height) => Math.min(Math.max(2, 0.08 * Math.sqrt(rc.ar)), Math.max(1, 0.2 * height));
const datumOf = (rc) => {
  if (rc.datum === undefined) {
    const g = groundOf(rc.ring);
    rc.datum = Math.min(g.mid, g.lo + Math.max(2, 0.08 * Math.sqrt(rc.ar)));
  }
  return rc.datum;
};
const minHOf = (rc) => okH(num(rc.t.min_height), 0) ?? ((okL(num(rc.t['building:min_level'])) || 0) * (PITCH[rc.cls] || 4));
// where a building's ground-standing pieces overlap, the lower one is cut back so their walls do not coincide: a podium
// loses its parts' footprints, a part those of its taller siblings (ties: the higher id wins). Raised parts are not
// cut and do not cut (they stand on minH). The cut can leave a hole where a tower stands; the tower's walls fill it.
const standing = (rc) => !(minHOf(rc) > 2.5);
const above = (a, b) => (a.h || 0) > (b.h || 0) || ((a.h || 0) === (b.h || 0) && a.id > b.id);
let cutCount = 0, raisedTops = 0;
const piecesOf = (rc) => {
  const whole = [{ ring: rc.ring, inner: rc.inner }];
  if (!standing(rc)) return whole;
  const cutters = rc.parts.length ? rc.parts.filter(standing) : rc.outline ? rc.outline.parts.filter((p) => p !== rc && standing(p) && above(p, rc)) : [];
  const box = (r) => { const xs = r.ring.map((p) => p[0]), zs = r.ring.map((p) => p[1]); return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]; };
  const b0 = box(rc), near = cutters.filter((c) => { const b = box(c); return b[0] < b0[2] && b[2] > b0[0] && b[1] < b0[3] && b[3] > b0[1]; });
  if (!near.length) return whole;
  const c = new CL.Clipper(); c.AddPaths([toCL(rc.ring), ...rc.inner.map(toCL)], CL.PolyType.ptSubject, true); c.AddPaths(near.map((p) => toCL(p.ring)), CL.PolyType.ptClip, true);
  const tree = new CL.PolyTree(); c.Execute(CL.ClipType.ctDifference, tree, CL.PolyFillType.pftEvenOdd, CL.PolyFillType.pftNonZero);
  const back = (q) => simplify(q.map((p) => [p.X / S, p.Y / S]));
  const out = CL.JS.PolyTreeToExPolygons(tree).map((e) => ({ ring: back(e.outer), inner: e.holes.map(back) }))
    // no slivers (under 4 m², or thinner than about 0.6 m) from outlines that do not quite share their parts' nodes
    .filter((e) => { if (e.ring.length < 3) return false; const a = Math.abs(area2(e.ring)); let per = 0; e.ring.forEach((p, k) => { const q = e.ring[(k + 1) % e.ring.length]; per += Math.hypot(q[0] - p[0], q[1] - p[1]); }); return a >= 4 && a / per >= 0.3; });
  const net = (e) => Math.abs(area2(e.ring)) - e.inner.reduce((s, h) => s + Math.abs(area2(h)), 0);
  const same = out.length === 1 && Math.abs(net(out[0]) - net(whole[0])) < 0.5;
  if (!same) cutCount++;
  return same ? whole : out;
};
// ---- per-building overrides (tools/brisbane/overrides/buildings.json, from the landmark research dossiers): applied
// after the OSM tags are read. Heights here (the record's own extrusion, so top, levels and the piece cuts agree);
// looks (style, colours, roof, landmark) after the school pass below. An overridden record keeps what OSM alone gave in
// b.osm, and b.ovr names the override (its dossier key).
const OVR = (() => { try { return JSON.parse(fs.readFileSync(path.join(here, 'overrides/buildings.json'))); } catch { return { byId: {}, byName: [] }; } })();
const ovrUsed = new Set();
// (a name fallback only within 150 m of where the dossier found it: names like "Administration Building" repeat)
const ctr = (ring) => [ring.reduce((a, p) => a + p[0], 0) / ring.length, ring.reduce((a, p) => a + p[1], 0) / ring.length];
const ovrFor = (id, name, ring) => OVR.byId[String(id)] || (name && ring ? OVR.byName.find((q) => { if (q.name !== name || !q.at) return false; const c = ctr(ring); return Math.hypot(c[0] - q.at[0], c[1] - q.at[1]) < 150; }) : null) || null;
for (const rc of recs) {
  if (rc.drop) continue;
  const ov = ovrFor(rc.id, rc.t.name || (rc.outline && rc.outline.drop ? rc.outline.t.name : ''), rc.ring);
  const t = rc.t, o = rc.outline, ot = o ? o.t : {}, type = rc.type, height = ov?.height ?? rc.h, f = PITCH[rc.cls] || 4;
  const osmH = rc.h, osmSrc = rc.src;
  // a part stands on its building's datum, so a tower's pieces stack on one level
  const datum = datumOf(o || rc);
  let minH = minHOf(rc);
  if (minH >= height) minH = 0;
  const roofH = Math.min(ov?.roofHeight ?? (rc.roofH || 0), height - minH);
  const levels = ov?.levels ?? (okL(num(t['building:levels'])) || Math.max(1, Math.round((height - (roofH || (pitched(t, rc.cls) ? 2 : 1.2))) / f)));
  const minLevel = okL(num(t['building:min_level'])) || Math.round(minH / f);
  const r = hash(rc.id);
  // names and addresses: a part with none takes its building's (so a dropped outline's name lives on in its parts)
  const inh = (k) => t[k] || (o && o.drop ? ot[k] || '' : '');
  const name = inh('name');
  const mat = (t['building:material'] || t['building:facade:material'] || ot['building:material'] || '').toLowerCase();
  let style;
  if (/sand|stone|tuff/.test(mat)) style = 'stone'; else if (/brick/.test(mat)) style = 'brick'; else if (/glass/.test(mat)) style = 'glass';
  else if (/concrete/.test(mat)) style = 'concrete'; else if (/wood|timber/.test(mat)) style = 'timber'; else if (/metal/.test(mat)) style = 'metal';
  else if (height >= 45) style = 'glass';
  else if (rc.cls === 'house') style = r < 0.7 ? 'timber' : r < 0.85 ? 'render' : 'brick';
  else if (HERITAGE.test(type)) style = r < 0.55 ? 'brick' : 'stone';
  else if (/garage|shed|carport|industrial|warehouse|roof/.test(type)) style = 'metal';
  else style = height > 22 ? (r < 0.5 ? 'concrete' : r < 0.8 ? 'glass' : 'render') : r < 0.35 ? 'brick' : r < 0.7 ? 'render' : 'concrete';
  // landmarks get their own looks (planned: src/world/brisbane/landmarks.js)
  let landmark = '';
  if (/brisbane grammar|great hall/i.test(name)) landmark = 'bgs';
  if (/city hall/i.test(name)) landmark = 'city_hall';
  if (/old windmill/i.test(name)) landmark = 'windmill';   // (1828 convict-built stone tower mill on Wickham Terrace)
  if (/roma street/i.test(name) && /station|transportation|train/.test(type + (t.railway || '') + (t.public_transport || ''))) landmark = 'roma_station';
  for (const pc of piecesOf(rc)) {
  const g = groundOf(pc.ring), wg = groundOf((o || rc).ring), hi = minH > 0 ? -Infinity : hiInside(pc), top = Math.max(datum + height, Math.min(hi + 0.5, datum + height + raiseCap(o || rc, height)));   // (a piece's own ring can run along a tower's DEM bump: its walls start no higher than the whole building's lowest ground)
  if (top > datum + height) raisedTops++;
  buildings.push({ id: rc.id, name, type, cls: rc.cls, part: rc.part, outline: o ? o.id : 0, style, landmark,
    colour: t['building:colour'] || '', roofColour: t['roof:colour'] || '', material: mat,
    roof: t['roof:shape'] || (rc.cls === 'house' ? 'hipped' : 'flat'), roofHeight: +roofH.toFixed(1),
    levels, minLevel, hSrc: ov?.height ? 'override' : rc.src, ...(ov?.height ? { osm: { height: +osmH.toFixed(1), hSrc: osmSrc } } : {}), addrStreet: inh('addr:street'), addrNum: inh('addr:housenumber'), shop: inh('shop'), amenity: inh('amenity'),
    base: +(Math.min(g.lo, wg.lo) - 0.6).toFixed(2), y0: +(datum + minH).toFixed(2), top: +top.toFixed(2), height: +height.toFixed(1), ...(top > datum + height ? { bump: +(top - datum - height).toFixed(1) } : {}), minH: +minH.toFixed(1),
    ring: pc.ring.map(([x, z]) => [+x.toFixed(2), +z.toFixed(2)]), holes: pc.inner.map(simplify).filter((h) => h.length > 2 && Math.abs(area2(h)) > 6).map((h) => h.map(([x, z]) => [+x.toFixed(2), +z.toFixed(2)])) });
  }
}
// buildings inside the Brisbane Grammar School grounds are the school's, whatever they are called
const school = osm.areas.filter((a) => a.tags.amenity === 'school' && /brisbane grammar/i.test(a.tags.name || '')).flatMap((a) => areaPolys(a));
for (const b of buildings) {
  const cx = b.ring.reduce((s, p) => s + p[0], 0) / b.ring.length, cz = b.ring.reduce((s, p) => s + p[1], 0) / b.ring.length;
  if (!b.landmark && school.some((pl) => inRing(cx, cz, pl.outer))) { b.landmark = 'bgs'; if (b.style !== 'glass') b.style = hash(b.id + 7) < 0.6 ? 'brick' : 'stone'; }
}
// the overrides' looks (after the school pass, which would re-pick a school building's style)
{
  const LOOK = ['style', 'colour', 'roofColour', 'roof', 'material', 'landmark'], EXTRA = ['trim', 'glass', 'roofMaterial'];
  let n = 0;
  for (const b of buildings) {
    const ov = ovrFor(b.id, b.name, b.ring); if (!ov) continue;
    ovrUsed.add(OVR.byId[String(b.id)] ? String(b.id) : 'name:' + b.name);
    const was = b.osm || {};
    for (const k of LOOK) if (ov[k] !== undefined && ov[k] !== b[k]) { was[k] = b[k]; b[k] = ov[k]; }
    for (const k of EXTRA) if (ov[k] !== undefined) b[k] = ov[k];
    if (Object.keys(was).length) b.osm = was;
    b.ovr = ov.key || 'manual'; n++;
  }
  const missing = Object.keys(OVR.byId).filter((id) => !ovrUsed.has(id));
  log('overrides', n, 'records from', ovrUsed.size, 'of', Object.keys(OVR.byId).length, 'ids' + (missing.length ? '; not in the map: ' + missing.join(', ') : ''));
}
// parts that hang in the air (canopies, roofs on columns) are kept apart: nothing draws map.canopies yet (a later pass: they want columns, not walls)
const canopies = [];
for (let k = buildings.length - 1; k >= 0; k--) {
  // (a whole building nested in a block is a part only by adoption: Kelvin Grove's 12-21 m block over its plaza stays)
  const b = buildings[k]; if (!b.part || b.minH <= 2.5 || nestedIds.has(b.id)) continue;
  const cx = b.ring.reduce((s, p) => s + p[0], 0) / b.ring.length, cz = b.ring.reduce((s, p) => s + p[1], 0) / b.ring.length;
  if (!buildings.some((o) => o !== b && o.height >= b.minH - 1 && inRing(cx, cz, o.ring))) canopies.push(...buildings.splice(k, 1));
}
{
  const count = (list) => { const c = {}; for (const b of list) c[b.hSrc] = (c[b.hSrc] || 0) + 1; return JSON.stringify(c); };
  log('buildings', buildings.length, '(' + buildings.filter((b) => b.part).length + ' parts, ' + nested + ' of them whole buildings nested in another; ' + dropped + ' outlines dropped under their parts; ' + cutCount + ' cut back under taller pieces; ' + raisedTops + ' tops raised over a bump in the ground); canopies', canopies.length);
  const cc = {}; for (const b of buildings) cc[b.cls] = (cc[b.cls] || 0) + 1;
  log('  classes', JSON.stringify(cc), '; house-type buildings made apartments', buildings.filter((b) => b.cls === 'apartments' && HOUSE.test(b.type)).length, '(' + reclassed + ' by resolved height)');
  log('  height sources, whole buildings', count(buildings.filter((b) => !b.part)), 'parts', count(buildings.filter((b) => b.part)));
  const inf = buildings.filter((b) => b.hSrc === 'neighbours').map((b) => b.height).sort((a, b) => a - b), q = (p) => inf[Math.floor(p * (inf.length - 1))];
  log('  inferred heights p10/p50/p90/max', q(0.1), q(0.5), q(0.9), q(1));
  for (const re of [/one residences/i, /aurizon/i, /one william|^1 william/i, /skytower/i, /infinity/i]) {
    const hit = buildings.filter((b) => re.test(b.name) || re.test(b.addrNum + ' ' + b.addrStreet));
    log('  ' + re.source + ':', hit.length ? hit.map((b) => (b.part ? 'part ' : '') + b.id + ' ' + b.height + ' m (' + b.hSrc + ')').join(', ') : 'not in the map extract');
  }
  log('  landmarks', buildings.filter((b) => b.landmark).map((b) => b.landmark + ':' + (b.name || b.id)).slice(0, 12).join(' | '));
}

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
// (a mapped street tree whose point falls in the carriageway, OSM's or ours widened to the building lines, would stand
// in a traffic lane: Edward St, Ann St, the Petrie Terrace busway)
const cgrid = new Map();
grade.forEach((r) => { for (let k = 0; k + 1 < r.pts.length; k++) { const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1], h = r.width / 2; for (let gx = Math.floor((Math.min(ax, bx) - h) / SG); gx <= Math.floor((Math.max(ax, bx) + h) / SG); gx++) for (let gz = Math.floor((Math.min(az, bz) - h) / SG); gz <= Math.floor((Math.max(az, bz) + h) / SG); gz++) { const key = gx * 65536 + gz; (cgrid.get(key) || cgrid.set(key, []).get(key)).push([ax, az, bx, bz, h]); } } });
const inCarriage = (x, z) => (cgrid.get(Math.floor(x / SG) * 65536 + Math.floor(z / SG)) || []).some(([ax, az, bx, bz, h]) => { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); return Math.hypot(x - ax - dx * t, z - az - dz * t) < h + 0.3; });
let treesInRoad = 0;
const trees = [];
// a mapped tree is [x, z, height, id, leaf_type, genus, species, denotation, crown diameter]; a filled-in one just [x, z, 0]
for (const n of osm.nodes) if (n.tags.natural === 'tree') {
  const t = n.tags, [x, z] = P([n.lat, n.lon]); if (!inField(x, z) || inBuilding(x, z) || inCarriage(x, z)) continue;
  trees.push([+x.toFixed(1), +z.toFixed(1), +(okH(num(t.height), 1) || 0), n.id, t.leaf_type || '', t.genus || '', t.species || t['species:en'] || '', t.denotation || '', +(num(t.diameter_crown) || 0)]);
}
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

// ---- street furniture, traffic control, walls, structures ----------------------------------------------------
// Every tagged node the game may place, with its OSM id and the tags that decide its look. Control nodes (signals,
// crossings, give_way, stop) also say which roads they sit on: on = [[road id, index into that road's pts], ...].
const FURN = [
  ['signals', (t) => t.highway === 'traffic_signals'], ['crossing', (t) => t.highway === 'crossing' || t.railway === 'crossing' || t.railway === 'level_crossing'],
  ['give_way', (t) => t.highway === 'give_way'], ['stop', (t) => t.highway === 'stop'], ['lamp', (t) => t.highway === 'street_lamp'],
  ['bus_stop', (t) => t.highway === 'bus_stop'], ['bench', (t) => t.amenity === 'bench'], ['bin', (t) => t.amenity === 'waste_basket'],
  ['recycling', (t) => t.amenity === 'recycling'], ['post_box', (t) => t.amenity === 'post_box'], ['bicycle_parking', (t) => t.amenity === 'bicycle_parking'],
  ['drinking_water', (t) => t.amenity === 'drinking_water'], ['bollard', (t) => t.barrier === 'bollard'], ['kerb', (t) => t.barrier === 'kerb' || (!!t.kerb && !t.highway)],
  ['gate', (t) => t.barrier === 'gate' || t.barrier === 'lift_gate'], ['hydrant', (t) => t.emergency === 'fire_hydrant'], ['emergency_phone', (t) => t.emergency === 'phone'],
  ['defibrillator', (t) => t.emergency === 'defibrillator'], ['cabinet', (t) => t.man_made === 'street_cabinet'], ['camera', (t) => t.man_made === 'surveillance'],
  ['flagpole', (t) => t.man_made === 'flagpole'], ['manhole', (t) => t.man_made === 'manhole'], ['traffic_calming', (t) => !!t.traffic_calming],
  ['traffic_sign', (t) => !!t.traffic_sign || t.highway === 'traffic_sign'], ['telephone', (t) => t.amenity === 'telephone'],
  ['vending', (t) => t.amenity === 'vending_machine'], ['toilets', (t) => t.amenity === 'toilets'], ['fountain', (t) => t.amenity === 'fountain'],
  ['clock', (t) => t.amenity === 'clock'], ['bbq', (t) => t.amenity === 'bbq'], ['shelter', (t) => t.amenity === 'shelter'], ['picnic_table', (t) => t.leisure === 'picnic_table'],
  ['artwork', (t) => t.tourism === 'artwork'], ['memorial', (t) => t.historic === 'memorial' || t.historic === 'monument'], ['information', (t) => t.tourism === 'information'],
  ['subway_entrance', (t) => t.railway === 'subway_entrance' || t.railway === 'train_station_entrance'], ['elevator', (t) => t.highway === 'elevator'],
  ['parking_entrance', (t) => t.amenity === 'parking_entrance'], ['charging_station', (t) => t.amenity === 'charging_station'], ['taxi', (t) => t.amenity === 'taxi'],
  ['motorcycle_parking', (t) => t.amenity === 'motorcycle_parking'], ['advertising', (t) => !!t.advertising], ['entrance', (t) => !!t.entrance],
  ['turning_circle', (t) => t.highway === 'turning_circle' || t.highway === 'mini_roundabout'], ['speed_camera', (t) => t.highway === 'speed_camera'],
  ['power', (t) => !!t.power],
];
const FKEEP = ['name', 'ref', 'direction', 'traffic_signals:direction', 'traffic_signals', 'crossing', 'crossing:markings', 'crossing_ref', 'crossing:island',
  'button_operated', 'tactile_paving', 'kerb', 'shelter', 'bench', 'bin', 'lit', 'route_ref', 'operator', 'network', 'support', 'lamp_mount', 'lamp_type', 'light:colour',
  'height', 'colour', 'material', 'backrest', 'seats', 'capacity', 'bicycle_parking', 'covered', 'street_cabinet', 'surveillance:type', 'traffic_calming',
  'traffic_sign', 'maxspeed', 'stop', 'vending', 'artwork_type', 'memorial', 'information', 'entrance', 'advertising', 'fire_hydrant:type', 'collection_times',
  'railway', 'highway', 'amenity', 'barrier', 'man_made', 'emergency', 'power', 'level', 'layer'];
const onRoad = new Map();
for (const r of roads) r.nodes.forEach((n, k) => { if (!onRoad.has(n)) onRoad.set(n, []); onRoad.get(n).push([r.id, k]); });
const furniture = [];
for (const n of osm.nodes) {
  const t = n.tags, kind = (FURN.find(([, f]) => f(t)) || [])[0]; if (!kind) continue;
  const [x, z] = P([n.lat, n.lon]); if (!inField(x, z)) continue;
  const tags = {}; for (const k of FKEEP) if (t[k] !== undefined) tags[k] = t[k];
  const f = { id: n.id, kind, x: +x.toFixed(2), z: +z.toFixed(2), tags };
  if (onRoad.has(n.id)) f.on = onRoad.get(n.id);
  furniture.push(f);
}
{ const c = {}; for (const f of furniture) c[f.kind] = (c[f.kind] || 0) + 1; log('furniture', furniture.length, JSON.stringify(c)); }
// walls, retaining walls, fences, guard rails, hedges, embankments and cliffs as polylines (height when tagged)
const WALL = (t) => /^(wall|retaining_wall|fence|guard_rail|hedge|jersey_barrier|city_wall|handrail|kerb|railing)$/.test(t.barrier || '') ? t.barrier :
  t.man_made === 'embankment' || t.embankment === 'yes' ? 'embankment' : t.natural === 'cliff' ? 'cliff' : t.man_made === 'retaining_wall' ? 'retaining_wall' : '';
const walls = [];
for (const w of osm.ways) {
  const t = w.tags, kind = WALL(t); if (!kind) continue;
  const pts = w.coords.map(P); if (pts.length < 2 || !pts.some(([x, z]) => inField(x, z))) continue;
  walls.push({ id: w.id, kind, sub: t.wall || t.fence_type || t.retaining_wall || t.guard_rail || '', height: okH(num(t.height), 0.2), material: t.material || '',
    closed: w.nodes[0] === w.nodes[w.nodes.length - 1], pts: pts.map(([x, z]) => [+x.toFixed(2), +z.toFixed(2)]) });
}
{ const c = {}; for (const f of walls) c[f.kind] = (c[f.kind] || 0) + 1; log('walls', walls.length, JSON.stringify(c)); }
// bridge decks (man_made=bridge outlines) and the walks that are not on the ground
const bridges = osm.areas.filter((a) => a.tags.man_made === 'bridge').flatMap((a) => areaPolys(a).map((pl) => ({ id: a.id, name: a.tags.name || a.tags['bridge:name'] || '',
  layer: levelOf(a.tags), structure: a.tags['bridge:structure'] || '', outer: pl.outer, inner: pl.inner }))).filter((b) => b.outer.some(([x, z]) => inField(x, z)));
log('bridges', bridges.length, 'elevated or underground walks', elevatedPaths.length);

// ---- write ---------------------------------------------------------------------------------------------------
fs.mkdirSync(out, { recursive: true });
let lo = Infinity; for (const v of F) lo = Math.min(lo, v); const base = Math.floor(lo) - 1;
const q = new Uint16Array(F.length); for (let i = 0; i < F.length; i++) q[i] = Math.round((F[i] - base) * 100);
fs.writeFileSync(path.join(out, 'ground.bin'), Buffer.from(q.buffer));
fs.writeFileSync(path.join(out, 'class.bin'), Buffer.from(cls.buffer));
// surfaces.bin: a tile table, then every tile's vertices, then every tile's indices (tools/brisbane/surfaces-format.md)
{
  const list = [...stiles.values()].filter((t) => t.idx.length).sort((a, b) => a.kind - b.kind || a.tz - b.tz || a.tx - b.tx);
  const nv = list.reduce((s, t) => s + t.v.length / 2, 0), ni = list.reduce((s, t) => s + t.idx.length, 0);
  const table = new Int32Array(list.length * 7), verts = new Uint16Array(nv * 2), index = new Uint16Array(ni);
  let v0 = 0, i0 = 0, maxV = 0;
  list.forEach((t, k) => {
    const n = t.v.length / 2; maxV = Math.max(maxV, n); if (n > 65536) throw new Error('tile has too many vertices for Uint16 indices: ' + n);
    table.set([t.kind, t.tx, t.tz, v0, n, i0, t.idx.length], k * 7); verts.set(t.v, v0 * 2); index.set(t.idx, i0); v0 += n; i0 += t.idx.length;
  });
  const tb = table.byteLength, vb = verts.byteLength;
  fs.writeFileSync(path.join(out, 'surfaces.bin'), Buffer.concat([Buffer.from(table.buffer), Buffer.from(verts.buffer), Buffer.from(index.buffer)]));
  // (no 'surfaces' key: a loader still reading the old Float32 ranges fails loudly instead of drawing garbage)
  const surf = { version: 2, file: 'surfaces.bin', tile: TILE, unit: UNIT, kinds: KINDS, table: [0, list.length], verts: [tb, nv], index: [tb + vb, ni] };
  fs.writeFileSync(path.join(out, 'ground.json'), JSON.stringify({ cell: CELL, x0: FX0, z0: FZ0, nx: NX, nz: NZ, base, scale: 0.01, classCols: CW, classRows: CH, waterY: WATER_Y, lift: LIFT, ...(BARE ? { bare: 'footprint-fill v1', bareStats } : {}),
    interp: 'tri2', interpNote: 'height inside a 2 m cell: the plane of its triangle; diagonal (i,j)-(i+1,j+1) when i+j is even, (i+1,j)-(i,j+1) when odd', surf }, null, 1));
  log('surfaces.bin', list.length, 'tiles,', nv, 'vertices,', ni, 'indices; most vertices in a tile', maxV);
}
const r2 = (pts) => pts.map(([x, z]) => [+x.toFixed(1), +z.toFixed(1)]);
const map = {
  attribution: 'Map data © OpenStreetMap contributors (ODbL 1.0), via BBBike; elevation: AWS Terrain Tiles',
  origin: ORIGIN, bbox: BBOX, extent: EXTENT, built: new Date().toISOString().slice(0, 10),
  roads: roads.map((r) => ({ id: r.id, cls: r.cls, name: r.name, ref: r.ref, width: +r.width.toFixed(1), walk: r.walk, sidewalk: r.sidewalk, oneway: r.oneway, lanes: r.lanes, maxspeed: r.maxspeed,
    roundabout: r.roundabout, lit: r.lit, surface: r.surface, bridge: r.bridge, tunnel: r.tunnel, layer: r.layer, bridgeName: r.bridgeName, tunnelName: r.tunnelName, structure: r.structure,
    atGrade: r.atGrade, ...(r.kerbside ? { kerbside: r.kerbside } : {}), pts: r2(r.pts), nodes: r.nodes })),
  paths: paths.map((p) => ({ id: p.id, cls: p.cls, name: p.name, width: p.width, ...(p.raised ? { raised: true } : {}), pts: r2(p.pts) })),
  elevatedPaths: elevatedPaths.map(({ id, cls, name, width, t, pts }) => ({ id, cls, name, width, layer: levelOf(t), bridge: !!(t.bridge && t.bridge !== 'no'), tunnel: !!(t.tunnel && t.tunnel !== 'no'),
    covered: t.covered === 'yes', indoor: t.indoor === 'yes', bridgeName: t['bridge:name'] || '', tunnelName: t['tunnel:name'] || '', structure: t['bridge:structure'] || '', pts: r2(pts) })),
  rails: rails.map((r) => ({ id: r.id, name: r.name, bridge: r.bridge, tunnel: r.tunnel, layer: r.layer, bridgeName: r.bridgeName, tunnelName: r.tunnelName, atGrade: r.atGrade, service: r.service, pts: r2(r.pts) })),
  bridges: bridges.map((b) => ({ id: b.id, name: b.name, layer: b.layer, structure: b.structure, outer: r2(b.outer), inner: b.inner.map(r2) })),
  walls, furniture,
  water: water.map((p) => ({ name: p.name, river: p.river, level: p.level, outer: r2(p.outer), inner: p.inner.map(r2) })),
  parks: parks.map((p) => ({ kind: p.kind, name: p.name, layer: p.layer, outer: r2(p.outer), inner: p.inner.map(r2) })),
  pitches: pitches.map((p) => ({ sport: p.sport, outer: r2(p.outer), inner: p.inner.map(r2) })),
  places: namedAreas.map((a) => ({ name: a.name, kind: a.kind, outer: r2(a.polys[0].outer) })),
  buildings, canopies, trees,
};
fs.writeFileSync(path.join(out, 'map.json'), JSON.stringify(map));
await (await import('./pack-bins.mjs')).packBins(out);   // the wire formats of ground / class / surfaces (src/data/brisbane/pack.js)
for (const f of fs.readdirSync(out)) log(f, (fs.statSync(path.join(out, f)).size / 1e6).toFixed(2), 'MB');
