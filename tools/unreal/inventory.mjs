// Inventory of the Brisbane data for the Unreal export, plus the numbers the export plan rests on (landscape layout,
// height range, landscape-over-road poke-through, Cesium alignment). Read-only: writes out/inventory.json.
// Usage (from the repo root): node tools/unreal/inventory.mjs
import fs from 'node:fs'; import path from 'node:path';
import { loadRaw, loadLevelData, fingerprint, OUT, CACHE, DATA } from './load.mjs';
import { toLatLon, ORIGIN } from '../brisbane/geo.mjs';

const R = {}; const t0 = Date.now(); const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6) + 's', ...a);
const q = (arr, p) => arr.length ? arr[Math.min(arr.length - 1, Math.floor(p * arr.length))] : null;
const r2 = (v, d = 2) => (v == null || !Number.isFinite(v) ? v : +v.toFixed(d));

R.files = fingerprint(); log('fingerprint', JSON.stringify(R.files));
const raw = loadRaw(); log('raw loaded');
let L = null; try { L = await loadLevelData(); log('level loaded (repaired)'); } catch (e) { R.levelError = String(e.stack || e).split('\n').slice(0, 4); log('LEVEL FAILED', e.message); }
const D = L || raw; R.source = D.source; R.repairs = L?.level?.repairs;

// ---- ground ------------------------------------------------------------------------------------------------
{
  const g = D.ground, F = g.F; let mn = Infinity, mx = -Infinity; for (const v of F) { if (v < mn) mn = v; if (v > mx) mx = v; }
  R.ground = { x0: g.x0, z0: g.z0, nx: g.nx, nz: g.nz, cell: g.cell, widthM: (g.nx - 1) * g.cell, depthM: (g.nz - 1) * g.cell, min: r2(mn), max: r2(mx), interp: raw.meta.interp, waterY: raw.meta.waterY, lift: raw.meta.lift, quantM: raw.meta.scale };
  if (L) {
    let changed = 0, lowered = 0, raised = 0, maxDown = 0, maxUp = 0; const rf = raw.ground.F;
    for (let i = 0; i < F.length; i++) { const d = F[i] - rf[i]; if (Math.abs(d) > 0.005) { changed++; if (d < 0) { lowered++; maxDown = Math.min(maxDown, d); } else { raised++; maxUp = Math.max(maxUp, d); } } }
    let rmn = Infinity, rmx = -Infinity; for (const v of rf) { if (v < rmn) rmn = v; if (v > rmx) rmx = v; }
    R.groundRepair = { nodes: F.length, changed, lowered, raised, maxDownM: r2(maxDown), maxUpM: r2(maxUp), rawMin: r2(rmn), rawMax: r2(rmx) };
  }
  // DEM cache and LiDAR presence
  const dem = path.join(CACHE, 'dem.json'); R.demCache = fs.existsSync(dem) ? JSON.parse(fs.readFileSync(dem)) : null;
  const tifs = fs.existsSync(CACHE) ? fs.readdirSync(CACHE, { recursive: true }).filter((f) => /\.(tif|tiff)$/i.test(f)) : [];
  R.lidarGeoTiffs = tifs;
}
// ---- cover classes -------------------------------------------------------------------------------------------
{
  const NAMES = ['paving', 'grass', 'water', 'ballast', 'sand', 'wood'], hist = (a) => { const h = {}; for (const v of a) { const k = NAMES[v] ?? 'code' + v; h[k] = (h[k] || 0) + 1; } return h; };
  R.cover = { cols: D.cls.cols, rows: D.cls.rows, cellM: D.cls.cell, histRaw: hist(raw.cls.data) };
  if (L) { R.cover.histLevel = hist(L.cls.data); let d = 0; for (let i = 0; i < L.cls.data.length; i++) if (L.cls.data[i] !== raw.cls.data[i]) d++; R.cover.cellsChangedByLevel = d; }
}
// ---- surfaces --------------------------------------------------------------------------------------------------
{
  const s = {}; let area = {};
  for (const k of D.surfaces.kinds) {
    const tiles = D.surfaces.tiles[k]; let v = 0, i = 0, a = 0;
    for (const t of tiles) {
      v += t.xz.length / 2; i += t.idx.length;
      if (k !== 'kerb') for (let n = 0; n < t.idx.length; n += 3) { const A = t.idx[n] * 2, B = t.idx[n + 1] * 2, C = t.idx[n + 2] * 2; a += Math.abs((t.xz[B] - t.xz[A]) * (t.xz[C + 1] - t.xz[A + 1]) - (t.xz[B + 1] - t.xz[A + 1]) * (t.xz[C] - t.xz[A])) / 2; }
      else for (let n = 0; n < t.idx.length; n += 2) { const A = t.idx[n] * 2, B = t.idx[n + 1] * 2; a += Math.hypot(t.xz[B] - t.xz[A], t.xz[B + 1] - t.xz[A + 1]); }
    }
    // glTF front face check: the right-handed normal of (b - a) x (c - a) in (x, y, z) has ny = dz1*dx2 - dx1*dz2 > 0
    let down = 0; if (k !== 'kerb') for (const t of tiles) for (let n = 0; n < t.idx.length; n += 3) { const A = t.idx[n] * 2, B = t.idx[n + 1] * 2, C = t.idx[n + 2] * 2; if ((t.xz[B + 1] - t.xz[A + 1]) * (t.xz[C] - t.xz[A]) - (t.xz[B] - t.xz[A]) * (t.xz[C + 1] - t.xz[A + 1]) <= 0) down++; }
    s[k] = k === 'kerb' ? { tiles: tiles.length, verts: v, edges: i / 2, lengthKm: r2(a / 1000, 1) } : { tiles: tiles.length, verts: v, tris: i / 3, areaKm2: r2(a / 1e6, 3), notFacingUpInGltf: down };
  }
  R.surfaces = s;
}
// ---- map.json ------------------------------------------------------------------------------------------------------
{
  const map = D.map, M = {};
  M.topKeys = Object.keys(map);
  for (const [k, v] of Object.entries(map)) {
    if (!Array.isArray(v)) { M[k] = typeof v === 'object' ? { type: 'object', keys: Object.keys(v).slice(0, 30), value: JSON.stringify(v).length < 300 ? v : undefined } : { type: typeof v, value: v }; continue; }
    const e = { count: v.length };
    if (v.length && Array.isArray(v[0])) { const lens = {}; for (const x of v) lens[x.length] = (lens[x.length] || 0) + 1; e.tupleLengths = lens; }
    else if (v.length && typeof v[0] === 'object') {
      // non-empty count per field (every record carries every key, often as '' / 0 / [] / false)
      const keys = {}, empty = (x) => x == null || x === '' || x === 0 || x === false || (Array.isArray(x) && !x.length);
      for (const x of v) for (const [kk, vv] of Object.entries(x)) keys[kk] = (keys[kk] || 0) + (empty(vv) ? 0 : 1); e.nonEmpty = keys;
    }
    M[k] = e;
  }
  const count = (arr, f) => { const h = {}; for (const x of arr || []) { const kk = f(x); if (kk == null) continue; h[kk] = (h[kk] || 0) + 1; } return Object.fromEntries(Object.entries(h).sort((a, b) => b[1] - a[1])); };
  const B = map.buildings || [];
  M.buildingsDetail = {
    cls: count(B, (b) => b.cls), material: count(B, (b) => b.material), style: count(B, (b) => b.style), roof: count(B, (b) => b.roof?.shape ?? (typeof b.roof === 'string' ? b.roof : b.roof ? JSON.stringify(Object.keys(b.roof)) : null)),
    hSrc: count(B, (b) => b.hSrc), colourSet: B.filter((b) => b.colour || b.color).length, landmarks: B.filter((b) => b.landmark).map((b) => (b.name || b.id) + (typeof b.landmark === 'string' ? ' [' + b.landmark + ']' : '')).slice(0, 60),
    landmarkCount: B.filter((b) => b.landmark).length, named: B.filter((b) => b.name).length, parts: B.filter((b) => b.part).length, withHoles: B.filter((b) => b.holes?.length || b.inner?.length).length,
    ringVerts: B.reduce((s, b) => s + (b.ring?.length || 0), 0),
  };
  { const hs = B.map((b) => b.height || 0).sort((a, b) => a - b), tops = B.map((b) => b.top || 0).sort((a, b) => a - b); M.buildingsDetail.height = { p50: q(hs, .5), p90: q(hs, .9), max: hs.at(-1) }; M.buildingsDetail.topMax = tops.at(-1); const tall = B.filter((b) => b.height > 100).map((b) => `${b.name || b.id}: ${b.height} m`); M.buildingsDetail.over100m = tall; }
  if (L) { let moved = 0, maxD = 0; const rawB = new Map(raw.map.buildings.map((b, i) => [i, b])); B.forEach((b, i) => { const o = rawB.get(i); if (o && o.id === b.id) { const d = Math.max(Math.abs((b.top || 0) - (o.top || 0)), Math.abs((b.base || 0) - (o.base || 0))); if (d > 0.01) { moved++; maxD = Math.max(maxD, d); } } }); M.buildingsDetail.movedByRepair = { count: moved, maxM: r2(maxD) }; }
  const T = map.trees || [];
  M.treesDetail = { mapped: T.filter((t) => t[2] > 0 || t.length > 3).length, filled: T.filter((t) => !(t[2] > 0 || t.length > 3)).length, genus: count(T, (t) => t[5] || null), species: Object.fromEntries(Object.entries(count(T, (t) => t[6] || null)).slice(0, 25)), speciesKinds: Object.keys(count(T, (t) => t[6] || null)).length, leaf: count(T, (t) => t[4] || null), denotation: count(T, (t) => t[7] || null) };
  { const hs = T.map((t) => t[2]).filter((h) => h > 0).sort((a, b) => a - b); M.treesDetail.heightMapped = { n: hs.length, p50: q(hs, .5), max: hs.at(-1) }; const cr = T.map((t) => t[8]).filter((c) => c > 0).sort((a, b) => a - b); M.treesDetail.crown = { n: cr.length, p50: q(cr, .5), max: cr.at(-1) }; }
  M.furnitureDetail = { kind: count(map.furniture, (f) => f.kind), onRoad: (map.furniture || []).filter((f) => f.on).length };
  M.roadsDetail = { cls: count(map.roads, (r) => r.cls), atGrade: (map.roads || []).filter((r) => r.atGrade).length, bridge: (map.roads || []).filter((r) => r.bridge).length, tunnel: (map.roads || []).filter((r) => r.tunnel).length, oneway: (map.roads || []).filter((r) => r.oneway).length, named: new Set((map.roads || []).map((r) => r.name).filter(Boolean)).size, lengthKm: r2((map.roads || []).reduce((s, r) => { let l = 0; for (let k = 1; k < r.pts.length; k++) l += Math.hypot(r.pts[k][0] - r.pts[k - 1][0], r.pts[k][1] - r.pts[k - 1][1]); return s + l; }, 0) / 1000, 1), lanes: count(map.roads, (r) => r.lanes) };
  M.pathsDetail = { cls: count(map.paths, (p) => p.cls || p.kind) };
  M.railsDetail = { cls: count(map.rails, (p) => p.cls || p.kind), layer: count(map.rails, (p) => p.layer) };
  M.wallsDetail = { kind: count(map.walls, (w) => w.kind || w.cls) };
  M.waterDetail = { river: count(map.water, (w) => String(w.river)) };
  M.parksDetail = { kind: count(map.parks, (p) => p.kind || p.cls) };
  M.placesDetail = (map.places || []).slice(0, 40).map((p) => p.name || JSON.stringify(p).slice(0, 80));
  R.map = M;
  // extents: map.extent vs the field vs the 256 m cell grid
  const g = D.ground, E = map.extent, cg = L?.level?.cellGrid;
  R.extents = { mapExtent: E, field: { minX: g.x0, maxX: g.x0 + (g.nx - 1) * g.cell, minZ: g.z0, maxZ: g.z0 + (g.nz - 1) * g.cell }, cellGrid: cg, cells: L?.level?.cells?.length };
  let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity; for (const b of B) for (const [x, z] of b.ring || []) { bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); bz0 = Math.min(bz0, z); bz1 = Math.max(bz1, z); }
  R.extents.buildings = { minX: r2(bx0), maxX: r2(bx1), minZ: r2(bz0), maxZ: r2(bz1) };
}
log('map inventoried');

// ---- street data (src/world/brisbane/streetdata.js) in node ----------------------------------------------------------
if (L) {
  try { const { makeStreetData } = await import('../../src/world/brisbane/streetdata.js'); const t = Date.now(); const SD = makeStreetData(L.level); R.streetData = { ok: true, ms: Date.now() - t, stats: { ...SD.stats }, runsKm: r2(SD.runs.reduce((a, r) => a + r.len, 0) / 1000, 1), backsKm: r2(SD.backs.reduce((a, r) => a + r.len, 0) / 1000, 1), runsWithRoad: SD.runs.filter((r) => r.ri >= 0).length }; for (const k of Object.keys(R.streetData.stats)) if (typeof R.streetData.stats[k] === 'object' && JSON.stringify(R.streetData.stats[k]).length > 400) R.streetData.stats[k] = '(long)'; }
  catch (e) { R.streetData = { ok: false, error: String(e.stack || e).split('\n').slice(0, 4) }; }
  log('streetdata', R.streetData.ok);
}

// ---- 256 m cells (the game's cellGrid): what each would hold, by centroid (buildings) / tile (surfaces) ----------------
{
  const cg = L?.level?.cellGrid || { x0: -1280, z0: -2048, size: 256, nx: 11, nz: 15 }, N = cg.nx * cg.nz, cellOf = (x, z) => { const i = Math.floor((x - cg.x0) / cg.size), j = Math.floor((z - cg.z0) / cg.size); return i < 0 || j < 0 || i >= cg.nx || j >= cg.nz ? -1 : j * cg.nx + i; };
  const tris = new Float64Array(N), bld = new Float64Array(N), bverts = new Float64Array(N); let surfOut = 0, bOut = 0;
  for (const k of ['road', 'walk', 'path', 'ballast']) for (const t of D.surfaces.tiles[k]) { const c = cellOf(t.x0 + 32, t.z0 + 32); if (c < 0) surfOut++; else tris[c] += t.idx.length / 3; }
  for (const b of D.map.buildings) { if (!b.ring?.length) continue; let cx = 0, cz = 0; for (const [x, z] of b.ring) { cx += x; cz += z; } cx /= b.ring.length; cz /= b.ring.length; const c = cellOf(cx, cz); if (c < 0) { bOut++; continue; } bld[c]++; bverts[c] += b.ring.length; }
  const st = (a) => { const v = [...a].filter((x) => x > 0).sort((p, q2) => p - q2); return { nonEmpty: v.length, empty: N - v.length, min: v[0], p50: q(v, .5), max: v.at(-1) }; };
  R.cells = { grid: cg, total: N, surfaceTris: st(tris), surfaceTilesOutsideGrid: surfOut, buildings: st(bld), buildingRingVerts: st(bverts), buildingsCentroidOutsideGrid: bOut };
  const g = D.ground, f = { minX: g.x0, maxX: g.x0 + (g.nx - 1) * g.cell, minZ: g.z0, maxZ: g.z0 + (g.nz - 1) * g.cell }; let outside = 0, partly = 0;
  for (const b of D.map.buildings) { let o = 0; for (const [x, z] of b.ring || []) if (x < f.minX || x > f.maxX || z < f.minZ || z > f.maxZ) o++; if (o === b.ring?.length) outside++; else if (o) partly++; }
  R.cells.buildingsVsField = { whollyOutsideField: outside, partlyOutside: partly };
}
// ---- landscape layouts: (quads per section) x (sections per component, 1 or 2 per side) x components + 1 -------------
{
  const g = D.ground, W = (g.nx - 1) * g.cell, H = (g.nz - 1) * g.cell, cand = [];
  for (const pxM of [1, 2]) for (const qps of [7, 15, 31, 63, 127, 255]) for (const sps of [1, 2]) {
    const qpc = qps * sps, cx = Math.ceil(W / pxM / qpc), cy = Math.ceil(H / pxM / qpc);
    cand.push({ pxM, quadsPerSection: qps, sectionsPerComponent: sps + 'x' + sps, components: cx + 'x' + cy, nComp: cx * cy, px: (cx * qpc + 1) + 'x' + (cy * qpc + 1), padEastM: cx * qpc * pxM - W, padSouthM: cy * qpc * pxM - H });
  }
  R.landscapeCandidates = cand.filter((c) => c.nComp <= 1024 && c.nComp >= 16).sort((a, b) => a.pxM - b.pxM || a.nComp - b.nComp);
  // the height range -> Z scale
  const mn = R.ground.min, mx = R.ground.max;
  R.heightRange = { min: mn, max: mx, span: r2(mx - mn) };
  R.zScaleOptions = [25, 50, 100].map((zs) => ({ scaleZ: zs, rangeM: [-(32768 * zs / 12800), 32767 * zs / 12800], stepMm: r2(zs / 128 * 10, 3), fits: mn > -(32768 * zs / 12800) && mx < 32767 * zs / 12800 }));
}

// ---- landscape over the surfaces: a 1 m landscape sampled from terrainY at its nodes (quantised to 1/256 m) and drawn
// with one fixed quad diagonal, against the drawn surface (terrainY + lift, tri2). Positive = the landscape pokes up
// through the road / footpath. Dense 0.25 m samples over the 1 m surface mask (the level's maskAt).
if (L) {
  const g = D.ground, ty = D.terrainY, lift = D.lift, KIND = [null, 'road', 'walk', 'path', 'ballast'];
  const X0 = g.x0, Z0 = g.z0, NXp = (g.nx - 1) * g.cell + 1, NZp = (g.nz - 1) * g.cell + 1, Hn = new Float32Array(NXp * NZp);
  for (let j = 0; j < NZp; j++) for (let i = 0; i < NXp; i++) Hn[j * NXp + i] = Math.round(ty(X0 + i, Z0 + j) * 256) / 256;
  const land = (x, z, diag) => {   // diag 0: split (0,0)-(1,1); 1: split (1,0)-(0,1)
    const fx = x - X0, fz = z - Z0, i = Math.min(NXp - 2, fx | 0), j = Math.min(NZp - 2, fz | 0), u = fx - i, v = fz - j, k = j * NXp + i;
    const a = Hn[k], b = Hn[k + 1], c = Hn[k + NXp + 1], d = Hn[k + NXp];
    if (diag) return u + v <= 1 ? a + (b - a) * u + (d - a) * v : c + (d - c) * (1 - u) + (b - c) * (1 - v);
    return u >= v ? a + (b - a) * u + (c - b) * v : a + (d - a) * v + (c - d) * u;
  };
  const res = {};
  for (const diag of [0, 1]) {
    const per = { road: [], walk: [], path: [], ballast: [] }, cnt = { road: 0, walk: 0, path: 0, ballast: 0 };
    for (let z = Z0 + 0.125; z < Z0 + NZp - 1; z += 0.25) for (let x = X0 + 0.125; x < X0 + NXp - 1; x += 0.25) {
      const m = L.level.maskAt(x, z); if (!m) continue; const k = KIND[m];
      const d = land(x, z, diag) - (ty(x, z) + lift[k]); cnt[k]++; if (d > 0) per[k].push(d);
    }
    res['diag' + diag] = Object.fromEntries(Object.entries(per).map(([k, a]) => { a.sort((p, q2) => p - q2); return [k, { samples: cnt[k], pokeFrac: r2(a.length / cnt[k], 5), p99cm: r2(q(a, .99) * 100), p999cm: r2(q(a, .999) * 100), maxCm: r2((a.at(-1) || 0) * 100) }]; }));
    // and with no lift at all: the landscape's own error against tri2 (both signs)
  }
  // the landscape vs tri2 itself (no lift), both signs
  for (const diag of [0, 1]) { const e = []; for (let n = 0; n < 2e6; n++) { const x = X0 + Math.random() * (NXp - 1), z = Z0 + Math.random() * (NZp - 1); e.push(Math.abs(land(x, z, diag) - ty(x, z))); } e.sort((a, b) => a - b); res['vsTri2_diag' + diag] = { p50cm: r2(q(e, .5) * 100), p99cm: r2(q(e, .99) * 100), p999cm: r2(q(e, .999) * 100), maxCm: r2(e.at(-1) * 100) }; }
  // The fix the plan proposes. A 1 m quad is "touched" when any surface triangle overlaps it (exact triangle / square
  // separating-axis test). For each touched quad, its four corners must not stand above the quad's LOWEST original
  // corner: tri2 inside a 1 m quad never dips below its lowest corner (a 2 m cell's diagonal runs corner to corner
  // through the 1 m quads it crosses), and a landscape quad is a blend of its corners, so whichever diagonal UE draws
  // the landscape cannot rise through the surface. Each node takes the min over its touched quads, minus SINK.
  {
    const CLEAR = 0.01, QX = NXp - 1, QZ = NZp - 1, touched = new Uint8Array(QX * QZ);   // touched: 0 none, else min lift in cm
    const triQuad = (ax, az, bx, bz, cx, cz, i, j) => {   // SAT: unit square [i, i+1] x [j, j+1] vs triangle
      const ps = [[ax, az], [bx, bz], [cx, cz]];
      for (let e = 0; e < 3; e++) {
        const p = ps[e], q2 = ps[(e + 1) % 3], r = ps[(e + 2) % 3], nx = q2[1] - p[1], nz = p[0] - q2[0], side = Math.sign(nx * (r[0] - p[0]) + nz * (r[1] - p[1]));
        let allOut = true; for (const [sx, sz] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) if (Math.sign(nx * (sx - p[0]) + nz * (sz - p[1])) * side > -1e-9 * 0 && (nx * (sx - p[0]) + nz * (sz - p[1])) * side > -1e-7) { allOut = false; break; }
        if (allOut) return false;
      }
      return true;
    };
    for (const kind of ['road', 'walk', 'path', 'ballast']) for (const { xz, idx } of D.surfaces.tiles[kind]) for (let n = 0; n < idx.length; n += 3) {
      const A = idx[n] * 2, B = idx[n + 1] * 2, C = idx[n + 2] * 2, ax = xz[A] - X0, az = xz[A + 1] - Z0, bx = xz[B] - X0, bz = xz[B + 1] - Z0, cx = xz[C] - X0, cz = xz[C + 1] - Z0;
      const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(QX - 1, Math.ceil(Math.max(ax, bx, cx)) - 1), j0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), j1 = Math.min(QZ - 1, Math.ceil(Math.max(az, bz, cz)) - 1);
      const lc = Math.round(lift[kind] * 100);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const o = j * QX + i; if ((!touched[o] || touched[o] > lc) && triQuad(ax, az, bx, bz, cx, cz, i, j)) touched[o] = lc; }
    }
    // kerb faces go 0.45 m below terrainY and stand on the edge between road and walk, which both quads already cover
    // Inside a 1 m quad tri2 and the landscape are both planar per triangle and agree at the corners; they differ only
    // where the 2 m cell's diagonal crosses the quad and UE splits it the other way, by at most half the quad's twist
    // |a + c - b - d| / 2 (at its centre). So lower a touched quad's four corners by just enough that
    // twist / 2 + quantisation stays CLEAR below the lowest surface's lift; quads with no twist are left exact.
    const H2 = Float32Array.from(Hn); let tq = 0, fixedQ = 0;
    for (let j = 0; j < QZ; j++) for (let i = 0; i < QX; i++) {
      const lc = touched[j * QX + i]; if (!lc) continue; tq++;
      const k = j * NXp + i, half = Math.abs(Hn[k] + Hn[k + NXp + 1] - Hn[k + 1] - Hn[k + NXp]) / 2 + 1 / 256, need = half - (lc / 100 - CLEAR);
      if (need <= 0) continue; fixedQ++;
      for (const kk of [k, k + 1, k + NXp, k + NXp + 1]) { const v = Math.floor((Hn[kk] - need) * 256) / 256; if (H2[kk] > v) H2[kk] = v; }
    }
    let lowered = 0; for (let k = 0; k < H2.length; k++) if (H2[k] < Hn[k]) lowered++;
    const land2 = (x, z, diag) => { const fx = x - X0, fz = z - Z0, i = Math.min(NXp - 2, fx | 0), j = Math.min(NZp - 2, fz | 0), u = fx - i, v = fz - j, k = j * NXp + i; const a = H2[k], b = H2[k + 1], c = H2[k + NXp + 1], d = H2[k + NXp]; if (diag) return u + v <= 1 ? a + (b - a) * u + (d - a) * v : c + (d - c) * (1 - u) + (b - c) * (1 - v); return u >= v ? a + (b - a) * u + (c - b) * v : a + (d - a) * v + (c - d) * u; };
    const out = { clearanceM: CLEAR, touchedQuads: tq, loweredQuads: fixedQ, quadsTotal: QX * QZ, nodesLowered: lowered, nodesTotal: NXp * NZp };
    // check on the triangles themselves: 15 barycentric points per triangle (corners, edge points, inside)
    const BARY = []; for (let a = 0; a <= 4; a++) for (let b = 0; a + b <= 4; b++) BARY.push([a / 4, b / 4, 1 - a / 4 - b / 4]);
    for (const diag of [0, 1]) {
      let poke = 0, n = 0, worst = -Infinity;
      for (const kind of ['road', 'walk', 'path', 'ballast']) for (const { xz, idx } of D.surfaces.tiles[kind]) for (let t = 0; t < idx.length; t += 3) {
        const A = idx[t] * 2, B = idx[t + 1] * 2, C = idx[t + 2] * 2;
        for (const [wa, wb, wc] of BARY) { const x = wa * xz[A] + wb * xz[B] + wc * xz[C], z = wa * xz[A + 1] + wb * xz[B + 1] + wc * xz[C + 1], d = land2(x, z, diag) - (ty(x, z) + lift[kind]); n++; if (d > 0) poke++; if (d > worst) worst = d; }
      }
      out['diag' + diag] = { triSamples: n, poke, worstAboveSurfaceCm: r2(worst * 100) };
    }
    // what shows: the lowered landscape where no surface covers it (quads only partly covered), against tri2
    const dips = []; for (let z = Z0 + 0.125; z < Z0 + NZp - 1; z += 0.25) for (let x = X0 + 0.125; x < X0 + NXp - 1; x += 0.25) {
      const i = Math.floor(x - X0), j = Math.floor(z - Z0); if (!touched[j * QX + i] || L.level.maskAt(x, z)) continue; dips.push(ty(x, z) - land2(x, z, 0));
    }
    dips.sort((a, b) => a - b); out.dipOffSurface = { samples025: dips.length, areaM2: dips.length / 16, p50cm: r2(q(dips, .5) * 100), p90cm: r2(q(dips, .9) * 100), p99cm: r2(q(dips, .99) * 100), maxCm: r2(dips.at(-1) * 100) };
    // where the fix had to lower a lot: a surface over a quad with metres of twist (a road or path draped down a
    // cliff or dug bed in the source terrain); the ten worst, for the build step to look at
    const worst = [];
    for (let j = 0; j < QZ; j++) for (let i = 0; i < QX; i++) { const lc = touched[j * QX + i]; if (!lc) continue; const k = j * NXp + i, half = Math.abs(Hn[k] + Hn[k + NXp + 1] - Hn[k + 1] - Hn[k + NXp]) / 2; if (half > 1) worst.push([half, i, j, lc]); }
    worst.sort((a, b) => b[0] - a[0]); out.bigTwistQuads = worst.length;
    out.worstTwist = worst.slice(0, 12).map(([h, i, j, lc]) => { const x = X0 + i + 0.5, z = Z0 + j + 0.5, n = L.level.nearestRoad(x, z, 60); return { x: r2(x, 1), z: r2(z, 1), halfTwistM: r2(h), lowestLiftCm: lc, surface: L.level.surfaceAt(x, z), cover: L.level.coverAt(x, z), nearRoad: n ? n.road.name || n.road.cls : null, y: r2(ty(x, z)) }; });
    // UE draws distant landscape from coarser mips. Point-decimate the fixed heights to 2 m and 4 m nodes (a mip that
    // averages would be lower still in hollows and higher on crests) and count surface samples it rises through.
    for (const step of [2, 4, 8]) {
      const nx = Math.floor((NXp - 1) / step) + 1, nz = Math.floor((NZp - 1) / step) + 1, Hd = new Float32Array(nx * nz);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) Hd[j * nx + i] = H2[j * step * NXp + i * step];
      const ld = (x, z) => { const fx = (x - X0) / step, fz = (z - Z0) / step, i = Math.min(nx - 2, fx | 0), j = Math.min(nz - 2, fz | 0), u = fx - i, v = fz - j, k = j * nx + i; const a = Hd[k], b = Hd[k + 1], c = Hd[k + nx + 1], d = Hd[k + nx]; return u >= v ? a + (b - a) * u + (c - b) * v : a + (d - a) * v + (c - d) * u; };
      const per = {}; for (const kind of ['road', 'walk', 'path', 'ballast']) { let n = 0, p = 0, p10 = 0; for (const { xz, idx } of D.surfaces.tiles[kind]) for (let t = 0; t < idx.length; t += 3) { const A = idx[t] * 2, B = idx[t + 1] * 2, C = idx[t + 2] * 2; const x = (xz[A] + xz[B] + xz[C]) / 3, z = (xz[A + 1] + xz[B + 1] + xz[C + 1]) / 3, d = ld(x, z) - (ty(x, z) + lift[kind]); n++; if (d > 0) p++; if (d > 0.1) p10++; } per[kind] = { centroids: n, pokeFrac: r2(p / n, 4), over10cmFrac: r2(p10 / n, 4) }; }
      out['lod' + step + 'm'] = per;
    }
    res.erodedFix = out;
  }
  R.landscapePoke = res; log('poke measured');
}

// ---- Cesium alignment: our equirectangular metres vs the true local East-North-Up frame at ORIGIN (WGS84) ---------------
{
  const a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), D2R = Math.PI / 180;
  const ecef = (lat, lon, h) => { const s = Math.sin(lat * D2R), c = Math.cos(lat * D2R), N = a / Math.sqrt(1 - e2 * s * s); return [(N + h) * c * Math.cos(lon * D2R), (N + h) * c * Math.sin(lon * D2R), (N * (1 - e2) + h) * s]; };
  const o = ecef(ORIGIN.lat, ORIGIN.lon, 0), sl = Math.sin(ORIGIN.lat * D2R), cl = Math.cos(ORIGIN.lat * D2R), so = Math.sin(ORIGIN.lon * D2R), co = Math.cos(ORIGIN.lon * D2R);
  const enu = (p) => { const d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]]; return [-so * d[0] + co * d[1], -sl * co * d[0] - sl * so * d[1] + cl * d[2], cl * co * d[0] + cl * so * d[1] + sl * d[2]]; };
  const g = D.ground, pts = { NW: [g.x0, g.z0], NE: [g.x0 + (g.nx - 1) * g.cell, g.z0], SW: [g.x0, g.z0 + (g.nz - 1) * g.cell], SE: [g.x0 + (g.nx - 1) * g.cell, g.z0 + (g.nz - 1) * g.cell], mapCornerSE: [D.map.extent.maxX, D.map.extent.maxZ] };
  R.cesium = {};
  for (const [k, [x, z]] of Object.entries(pts)) { const [lat, lon] = toLatLon(x, z), [E, N, U] = enu(ecef(lat, lon, 0)); R.cesium[k] = { x, z, lat: r2(lat, 6), lon: r2(lon, 6), dEastCm: r2((E - x) * 100, 1), dNorthCm: r2((N + z) * 100, 1), dropBelowTangentCm: r2(-U * 100, 1), distM: r2(Math.hypot(x, z), 0) }; }
}

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'inventory.json'), JSON.stringify(R, null, 1));
log('wrote', path.join(OUT, 'inventory.json'), fs.statSync(path.join(OUT, 'inventory.json')).size, 'bytes');
