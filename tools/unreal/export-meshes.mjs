// U-MESHES: the Brisbane level's modelled geometry as GLB files for Unreal Engine 5 (Interchange glTF import).
//
//   node tools/unreal/export-meshes.mjs [--cells ix_iz,ix_iz...] [--layers Road,Kerb,...] [--allow-raw]
//
// Writes tools/unreal/out/meshes/:
//   SM_<Layer>_c<ix>_<iz>.glb        one per 256 m cell (the level's cellGrid) and layer, if the cell has any
//   SM_Landmark_<landmark>_<osmid>.glb  each landmark building (bgs, city_hall, roma_station, parliament, windmill,
//                                    st_stephens) on its own; SM_Landmark_<site>.glb the hero models
//                                    (src/world/brisbane/landmarks/heroes.js) whole, one per site, so the UE
//                                    script can swap it for a hero asset; left out of its cell's SM_Bldg
//   manifest.json                    every file: layer, cell, corner (game metres and UE cm), triangles, vertices,
//                                    bytes, material slots, bounds, Nanite / collision advice; the slot list
//   buildings.json                   one row per building: osm id, name, landmark, file, roof, wall family, datum
//
// Verify: node tools/unreal/lib/u-meshes-verify.mjs (Khronos glTF-Validator on every file + three.js renders).
//
// Layers: Road Walk Path Ballast (the draped surfaces of surfaces.bin), Kerb (kerb-and-channel profile swept along
// the road-facing kerb edges; a plain rounded edge on the footpath's other edges), Markings (AU road paint from the
// game's own markings.js, left-hand drive), Bldg (walls, roofs, undersides; not curtain glass), Glass (curtain-wall
// glass of the glass towers), Rail (Queensland 1067 mm gauge rails and concrete sleepers, at grade and on bridges),
// Bridge (bridge and elevated road / path / rail decks with slab, parapets and piers), Wall (map.walls: fences,
// walls, retaining walls, hedges, guard rails, jersey barriers), Water (river and pond surfaces).
//
// FRAME (../coords.mjs): glTF's own convention = the game frame (x east, y up, z south, metres, RH, CCW front). x and z
// are relative to the cell corner (corner in the manifest); y is absolute (metres above sea level). UE's importer
// converts axes; place each actor at toUE(corner.x, 0, corner.z) with identity rotation and scale 1.
// UV0 is in metres everywhere (ground: east/south from the cell corner; walls: along the wall from the ring start,
// and up from the building's floor datum; sweeps: along the line, rebased every 64 m, and across the profile).
// Metre UVs of up to a few hundred need FULL-PRECISION UVs in UE (default static-mesh UVs are 16-bit floats).
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
import { load, OUT, ROOT, fingerprint } from './load.mjs';
import { toUE } from './coords.mjs';
import { modelledRect, inRect, ringInRect, rectUE, attributionText } from './lib/modelled.mjs';
import { MeshBuf, writeGLB, checkGLB } from './lib/u-meshes-buf.mjs';
import { ringArea, centroid, cleanRing, isConvex, obb, clipHalf, inset, clipRect, triangulate, inRing } from './lib/u-meshes-poly.mjs';

const T0 = Date.now(), log = (...a) => console.log(`[meshes ${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a);
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const onlyCells = arg('--cells') ? new Set(arg('--cells').split(',')) : null;
const onlyLayers = arg('--layers') ? new Set(arg('--layers').split(',')) : null;
const want = (layer) => !onlyLayers || onlyLayers.has(layer);
const DIR = path.join(OUT, 'meshes'); fs.mkdirSync(DIR, { recursive: true });

// ---- the level ------------------------------------------------------------------------------------------------------
const FP0 = fingerprint();
const D = await load();
if (D.fallback && !process.argv.includes('--allow-raw')) { console.error('the game level module did not load (' + D.fallback + '): refusing to export the unrepaired raw data. --allow-raw overrides.'); process.exit(2); }
const L = D.level, Ty = D.terrainY, LIFT = D.lift, CG = L.cellGrid, WATER_Y = D.waterY;
const imp = async (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
let SD;
try { SD = (await imp('src/world/brisbane/streetdata.js')).makeStreetData(L); }
catch (e) { console.error('!!! streetdata.js failed (it is being edited by another workflow): ' + (e.stack || e)); process.exit(3); }
log('level', D.source, 'cells', CG.nx + 'x' + CG.nz, 'streetdata', SD.stats?.ms ?? '');

const pad = (n) => String(n).padStart(2, '0');
const cellIx = (x, z) => [Math.max(0, Math.min(CG.nx - 1, Math.floor((x - CG.x0) / CG.size))), Math.max(0, Math.min(CG.nz - 1, Math.floor((z - CG.z0) / CG.size)))];
const cellKey = (ix, iz) => `c${pad(ix)}_${pad(iz)}`;
const cornerOf = (ix, iz) => [CG.x0 + ix * CG.size, CG.z0 + iz * CG.size];
const H = (n, k = 0) => { let h = ((n * 2654435761) ^ (k * 40503)) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };
// smooth terrain normal (central differences, 0.5 m): draped vertices share it across the 2 m lattice, so the
// surfaces shade smoothly; the faces themselves are exactly the ground triangles' planes + lift
const tn = (x, z) => { const e = 0.5, gx = (Ty(x + e, z) - Ty(x - e, z)) / (2 * e), gz = (Ty(x, z + e) - Ty(x, z - e)) / (2 * e); return [-gx, 1, -gz]; };

// ---- layer registry: layer -> cell key -> MeshBuf ---------------------------------------------------------------------
// the modelled rectangle (lib/modelled.mjs): every non-building triangle whose centroid falls outside is dropped in
// Prim.tri (counted per layer); buildings are kept or dropped whole, above
const RECT = modelledRect(), outsideRect = { buildings: 0, clipped: 0, pieces: 0 };
const keepTri = (x, z) => inRect(RECT, x, z);
const MESH_OPTS = { Bldg: { uv1: true, color: true }, Glass: { uv1: true, color: true }, Landmark: { uv1: true, color: true } };
const optsFor = (layer) => MESH_OPTS[layer] || { keep: keepTri };
const layers = new Map();
function mbFor(layer, x, z) {
  const [ix, iz] = cellIx(x, z), k = cellKey(ix, iz);
  let m = layers.get(layer); if (!m) layers.set(layer, (m = new Map()));
  let mb = m.get(k); if (!mb) m.set(k, (mb = Object.assign(new MeshBuf(`SM_${layer}_${k}`, optsFor(layer)), { layer, ix, iz, corner: cornerOf(ix, iz) })));
  return mb;
}
const manifest = { files: [] }, stats = {};
// What the UE side should do with each layer (see docs/unreal/SETUP.md and the build script): Nanite on all opaque
// geometry; complex-as-simple collision where something stands or drives (the Nanite fallback mesh must keep full
// detail for these, since complex collision is built from it); no collision for paint, water and rails.
const LAYER_INFO = {
  Road: { nanite: true, collision: 'complex_as_simple' }, Walk: { nanite: true, collision: 'complex_as_simple' },
  Path: { nanite: true, collision: 'complex_as_simple' }, Ballast: { nanite: true, collision: 'complex_as_simple' },
  Kerb: { nanite: true, collision: 'complex_as_simple' }, Markings: { nanite: true, collision: 'none', note: 'paint 6+ mm over the road: no depth bias with Nanite; turn Nanite off for this layer if it flickers at distance' },
  Bldg: { nanite: true, collision: 'complex_as_simple' }, Glass: { nanite: true, collision: 'complex_as_simple', note: 'curtain glass: opaque/masked glass material keeps Nanite; a translucent one needs Nanite OFF' },
  Landmark: { nanite: true, collision: 'complex_as_simple' }, Rail: { nanite: true, collision: 'none' },
  Bridge: { nanite: true, collision: 'complex_as_simple' }, Wall: { nanite: true, collision: 'complex_as_simple' },
  Water: { nanite: false, collision: 'none', note: 'flat water planes; a Water Body / single-layer-water material in UE' },
};
async function flush(layer) {
  const m = layers.get(layer); if (!m) return;
  const st = stats[layer] = stats[layer] || { files: 0, tris: 0, verts: 0, bytes: 0, flipped: 0, degenerate: 0 };
  for (const mb of [...m.values()].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (mb.empty) continue;
    if (onlyCells && !onlyCells.has(cellKey(mb.ix, mb.iz))) continue;
    await writeOne(mb, layer, st);
  }
  layers.delete(layer);
  log(layer, JSON.stringify(st));
}
async function writeOne(mb, layer, st, extra = {}) {
  for (const p of mb.prims.values()) { st.flipped += p.flipped; st.degenerate += p.degenerate; st.clippedOutsideRect = (st.clippedOutsideRect || 0) + p.clipped; }
  const file = mb.name + '.glb', r = await writeGLB(path.join(DIR, file), mb, mb.corner, extra.extras || {});
  st.files++; st.tris += r.tris; st.verts += r.verts; st.bytes += r.bytes;
  manifest.files.push({ file, name: mb.name, layer, cell: [mb.ix, mb.iz], corner: { game: [mb.corner[0], 0, mb.corner[1]], ue: toUE(mb.corner[0], 0, mb.corner[1]) },
    tris: r.tris, verts: r.verts, bytes: r.bytes, slots: r.slots, boundsLocal: r.bounds, ...LAYER_INFO[layer], ...(extra.meta || {}) });
}

// ---- a generic sweep: a cross-section profile along a polyline ------------------------------------------------------
// samples: [{ x, z, y, s }] (y = the base height there); profile: [[o, dh, mode, flag]...] listed from the bottom of
// the LEFT side (-R), up and over, down the right (+R side): o = metres along R (R = the line's right-hand unit
// normal, mitred at joints), dh = height over the base: mode 'c' the sample's own y, 'g' terrainY at the offset point
// (+ lift baked into dh). Outward normal of a profile segment (do, dh) is (-dh, do) in (R, up). flag 'r': add the
// sample's `raise` (kerb channel clearance). Each segment goes to prim(slotOf(segment), at its midpoint).
// Returns triangles emitted.
function sweep(samples, profile, primAt, { closed = false, uBase = 64, slots, drape = null, capture = null } = {}) {
  const n = samples.length; if (n < 2) return 0;
  // right-hand normals per segment, mitred per sample. Seen from above, with x east and z south, the right of
  // travel (tx, tz) is (-tz, tx).
  const segR = [];
  for (let k = 0; k + 1 < n; k++) { const a = samples[k], b = samples[k + 1], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; segR.push([-dz / l, dx / l]); }
  if (closed) { const a = samples[n - 1], b = samples[0], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; segR.push([-dz / l, dx / l]); }
  const R = samples.map((_, k) => {
    const prev = k > 0 ? segR[k - 1] : closed ? segR[segR.length - 1] : null, next = k < n - 1 ? segR[k] : closed ? segR[n - 1] : null;
    if (!prev) return [next[0], next[1], 1]; if (!next) return [prev[0], prev[1], 1];
    let mx = prev[0] + next[0], mz = prev[1] + next[1]; const ml = Math.hypot(mx, mz);
    if (ml < 1e-6) return [next[0], next[1], 1];
    mx /= ml; mz /= ml; return [mx, mz, 1 / Math.max(0.35, mx * next[0] + mz * next[1])];
  });
  // profile arc length (V)
  const pv = [0]; for (let j = 1; j < profile.length; j++) pv.push(pv[j - 1] + Math.hypot(profile[j][0] - profile[j - 1][0], profile[j][1] - profile[j - 1][1]));
  const P = (smp, r, j) => {
    const [o, dh, mode, flag] = profile[j], x = smp.x + r[0] * o * r[2], z = smp.z + r[1] * o * r[2];
    return [x, (mode === 'g' ? Ty(x, z) : mode === 'u' ? smp.hi : smp.y) + dh + (flag === 'r' ? smp.raise || 0 : 0), z];
  };
  let tris = 0;
  const segs = closed ? n : n - 1;
  for (let k = 0; k < segs; k++) {
    const a = samples[k], b = samples[(k + 1) % n], ra = R[k], rb = R[(k + 1) % n];
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, sb = closed && k === n - 1 ? a.s + Math.hypot(b.x - a.x, b.z - a.z) : b.s, base = Math.floor(a.s / uBase) * uBase;
    for (let j = 0; j + 1 < profile.length; j++) {
      const slot = slots ? slots[j] : null; if (slot === null || slot === undefined) continue;
      const pr = primAt(slot, mx, mz); if (!pr) continue;
      const { prim } = pr;
      const do_ = profile[j + 1][0] - profile[j][0], dh = profile[j + 1][1] - profile[j][1], nl = Math.hypot(do_, dh) || 1, no = -dh / nl, nh = do_ / nl;
      const A0 = P(a, ra, j), A1 = P(a, ra, j + 1), B0 = P(b, rb, j), B1 = P(b, rb, j + 1);
      // (capture: the exact quad of profile segment capture.j, mitred joins included, for decks.bin)
      if (capture && capture.j === j) for (const T of [[A0, A1, B1], [A0, B1, B0]]) { const cxm = (T[0][0] + T[1][0] + T[2][0]) / 3, czm = (T[0][2] + T[1][2] + T[2][2]) / 3; if (!capture.keep || capture.keep(cxm, czm)) { for (const v of T) capture.out.push(v[0], v[1], v[2]); capture.out.push(capture.lift); } }
      if (drape && drape.j === j) {   // this segment lies flat on the ground: cut it on the ground triangles instead
        const [cx, cz] = pr.mb.corner, q = [[A0[0], A0[2]], [A1[0], A1[2]], [B1[0], B1[2]], [B0[0], B0[2]]];
        tris += drapeTri(prim, q[0], q[1], q[2], drape.off, cx, cz) + drapeTri(prim, q[0], q[2], q[3], drape.off, cx, cz);
        continue;
      }
      const ia0 = prim.v(A0[0], A0[1], A0[2], ra[0] * no, nh, ra[1] * no, a.s - base, pv[j]);
      const ia1 = prim.v(A1[0], A1[1], A1[2], ra[0] * no, nh, ra[1] * no, a.s - base, pv[j + 1]);
      const ib0 = prim.v(B0[0], B0[1], B0[2], rb[0] * no, nh, rb[1] * no, sb - base, pv[j]);
      const ib1 = prim.v(B1[0], B1[1], B1[2], rb[0] * no, nh, rb[1] * no, sb - base, pv[j + 1]);
      prim.quad(ia0, ia1, ib1, ib0); tris += 2;
    }
  }
  return tris;
}
// samples along a polyline every <= step metres, base height y(x, z)
function resample(pts, step, yAt, closed = false) {
  const P = closed ? [...pts, pts[0]] : pts, out = []; let s = 0;
  for (let k = 0; k + 1 < P.length; k++) {
    const [ax, az] = P[k], [bx, bz] = P[k + 1], l = Math.hypot(bx - ax, bz - az); if (l < 1e-3) continue;
    const m = Math.max(1, Math.ceil(l / step));
    for (let q = 0; q < m; q++) { const t = q / m, x = ax + (bx - ax) * t, z = az + (bz - az) * t; out.push({ x, z, y: yAt(x, z), s: s + l * t }); }
    s += l;
  }
  const e = P[P.length - 1]; if (!closed || true) out.push({ x: e[0], z: e[1], y: yAt(e[0], e[1]), s });
  return out;
}
// A flat triangle (x, z corners) laid exactly on the ground at terrainY + off: cut on the 2 m lattice and each cell's
// diagonal (the triangles terrainY interpolates, ground.json interp 'tri2'), so every piece IS a ground triangle's
// plane + off and never dips into the draped road beside it. Returns triangles emitted.
const GF = D.ground;
function drapeTri(prim, a, b, c, off, cx, cz) {
  const C = GF.cell, x0 = GF.x0, z0 = GF.z0;
  const i0 = Math.floor((Math.min(a[0], b[0], c[0]) - x0) / C), i1 = Math.floor((Math.max(a[0], b[0], c[0]) - x0) / C);
  const j0 = Math.floor((Math.min(a[1], b[1], c[1]) - z0) / C), j1 = Math.floor((Math.max(a[1], b[1], c[1]) - z0) / C);
  let n = 0;
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const xi = x0 + i * C, zj = z0 + j * C;
    let poly = [a, b, c];
    poly = clipHalf(poly, (p) => xi - p[0]); if (poly.length < 3) continue;
    poly = clipHalf(poly, (p) => p[0] - xi - C); if (poly.length < 3) continue;
    poly = clipHalf(poly, (p) => zj - p[1]); if (poly.length < 3) continue;
    poly = clipHalf(poly, (p) => p[1] - zj - C); if (poly.length < 3) continue;
    const f = (i + j) & 1 ? (p) => (p[0] - xi) + (p[1] - zj) - C : (p) => (p[0] - xi) - (p[1] - zj);
    for (const half of [clipHalf(poly, f), clipHalf(poly, (p) => -f(p))]) {
      if (half.length < 3) continue;
      const ids = half.map(([x, z]) => { const nn = tn(x, z); return prim.v(x, Ty(x, z) + off, z, nn[0], nn[1], nn[2], x - cx, z - cz); });
      for (let k = 1; k + 1 < ids.length; k++) { prim.tri(ids[0], ids[k], ids[k + 1]); n++; }
    }
  }
  return n;
}
const primIn = (layer) => (slot, x, z) => { const mb = mbFor(layer, x, z); return { prim: mb.prim(slot), mb }; };

// =====================================================================================================================
// 1. draped surfaces: road, walk, path, ballast (surfaces.bin v2: exact on the tri2 ground + lift)
// =====================================================================================================================
const ROAD_SURF = { concrete: 'Road_Concrete', paving_stones: 'Road_Pavers', sett: 'Road_Pavers', unhewn_cobblestone: 'Road_Pavers', gravel: 'Road_Gravel' };
const roadSlot = (x, z) => { const n = L.nearestRoad(x, z, 15); return (n && ROAD_SURF[n.road.surface]) || 'Road_Asphalt'; };
const SURF = { road: 'Road', walk: 'Walk', path: 'Path', ballast: 'Ballast' };
for (const kind of ['road', 'walk', 'path', 'ballast']) {
  const layer = SURF[kind]; if (!want(layer)) continue;
  const lift = LIFT[kind]; let n = 0;
  for (const t of D.surfaces.tiles[kind]) {
    const cxm = t.x0 + 32, czm = t.z0 + 32, mb = mbFor(layer, cxm, czm), [cx, cz] = mb.corner;
    const tileSlot = kind === 'walk' ? ((L.districtAt?.(cxm, czm)?.id === 'cbd') ? 'Walk_Pavers' : 'Walk_Concrete') : kind === 'path' ? 'Path_Concrete' : kind === 'ballast' ? 'Ballast' : null;
    const { xz, idx } = t, nv = xz.length / 2;
    // vertices are emitted per (tile, slot) on first use
    const maps = new Map();
    const vert = (slot, i) => {
      let m = maps.get(slot); if (!m) maps.set(slot, (m = new Int32Array(nv).fill(-1)));
      if (m[i] >= 0) return m[i];
      const x = xz[i * 2], z = xz[i * 2 + 1], nn = tn(x, z);
      return (m[i] = mb.prim(slot).v(x, Ty(x, z) + lift, z, nn[0], nn[1], nn[2], x - cx, z - cz));
    };
    for (let k = 0; k + 2 < idx.length; k += 3) {
      const a = idx[k], b = idx[k + 1], c = idx[k + 2];
      const slot = tileSlot || roadSlot((xz[a * 2] + xz[b * 2] + xz[c * 2]) / 3, (xz[a * 2 + 1] + xz[b * 2 + 1] + xz[c * 2 + 1]) / 3);
      mb.prim(slot).tri(vert(slot, a), vert(slot, b), vert(slot, c)); n++;
    }
  }
  log(kind, n, 'triangles');
  await flush(layer);
}

// =====================================================================================================================
// 2. kerbs: Brisbane kerb and channel swept along the road-facing kerb edges; a rounded edge on the others
// =====================================================================================================================
// Profiles (o metres toward the road / away from the footpath, dh over terrainY; the footpath is at +LIFT.walk, the
// road at +LIFT.road). The footpath triangles end exactly on the kerb line (o = 0), so the whole kerb lies on the
// road side of it, over the road triangles (which run under it to the kerb line).
//   road-facing: top at the kerb line, a 2-segment rounded lip (r ~ 25 mm), a 15 mm battered face ~ 120 mm, a cove,
//   a 300 mm concrete channel falling 4 mm toward the kerb, and a skirt 150 mm under the road at its outer edge
//   (closes the profile toward the landscape below; hidden under the road surface).
//   back edges: the footpath slab's rounded arris and its edge face 0.3 m into the ground.
const W_ = LIFT.walk, R_ = LIFT.road, CHANNEL_UP = 0.006;
const KERB_ROAD = [   // o grows from the kerb line toward the road (+R of the sweep)
  [0.000, W_, 'c'], [0.014, W_ - 0.004, 'c'], [0.026, W_ - 0.018, 'c'], [0.042, 0.034, 'c'],
  [0.062, R_ + CHANNEL_UP, 'g'], [0.362, R_ + CHANNEL_UP, 'g'], [0.362, R_ - 0.15, 'g'],
];
// (segment 4, the 300 mm channel, is draped on the ground triangles: drapeTri, exactly CHANNEL_UP over the road)
const KERB_ROAD_SLOTS = ['Kerb_Concrete', 'Kerb_Concrete', 'Kerb_Concrete', 'Kerb_Concrete', 'Kerb_Channel', 'Kerb_Concrete'];
const KERB_BACK = [[0.000, W_, 'c'], [0.012, W_ - 0.012, 'c'], [0.016, -0.30, 'c']];
const KERB_BACK_SLOTS = ['Kerb_Edge', 'Kerb_Edge'];
if (want('Kerb')) {
  // all edges, globally. Each walk ring's edges come in ring order with (dz, -dx) pointing OUT of the footpath (to the
  // road on a kerb); consecutive edges chain end-to-start, also across tiles, by equal millimetre coordinates.
  const E = [];
  for (const t of D.surfaces.tiles.kerb) for (let k = 0; k + 1 < t.idx.length; k += 2) { const a = t.idx[k], b = t.idx[k + 1]; E.push([t.xz[a * 2], t.xz[a * 2 + 1], t.xz[b * 2], t.xz[b * 2 + 1]]); }
  const key = (x, z) => Math.round(x * 1000) * 8388608 + Math.round(z * 1000);
  // kind, as streetdata.js decides it (so our kerbs are its kerb runs): 1 = road 0.7 m out and footpath 0.7 m in,
  // else 0 (a back edge: to a lot, a path, grass); a stretch under 1.5 m whose neighbours agree takes their kind
  const ek = new Uint8Array(E.length);
  E.forEach((e, i) => { const dx = e[2] - e[0], dz = e[3] - e[1], l = Math.hypot(dx, dz) || 1, nx = dz / l, nz = -dx / l, mx = (e[0] + e[2]) / 2, mz = (e[1] + e[3]) / 2;
    ek[i] = L.maskAt(mx + nx * 0.7, mz + nz * 0.7) === 1 && L.maskAt(mx - nx * 0.7, mz - nz * 0.7) === 2 ? 1 : 0; });
  const starts = new Map(); E.forEach((e, i) => { const k = key(e[0], e[1]); const l = starts.get(k); if (l) l.push(i); else starts.set(k, [i]); });
  const used = new Uint8Array(E.length), rings = [];
  const nextOf = (i) => { for (const j of starts.get(key(E[i][2], E[i][3])) || []) if (!used[j]) return j; return -1; };
  for (let i0 = 0; i0 < E.length; i0++) { if (used[i0]) continue; const r = []; let i = i0; while (i >= 0 && !used[i]) { used[i] = 1; r.push(i); i = nextOf(i); } rings.push(r); }
  const runs = [];
  for (const ring of rings) {
    const n = ring.length, kinds = ring.map((i) => ek[i]), lens = ring.map((i) => Math.hypot(E[i][2] - E[i][0], E[i][3] - E[i][1]));
    const closed = n > 2 && key(E[ring[n - 1]][2], E[ring[n - 1]][3]) === key(E[ring[0]][0], E[ring[0]][1]);
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n;) {
      let j = i, len = 0; while (j < n && kinds[j] === kinds[i]) len += lens[j++];
      const prev = i > 0 ? kinds[i - 1] : closed ? kinds[n - 1] : -1, next = j < n ? kinds[j] : closed ? kinds[0] : -1;
      if (len < 1.5 && prev === next && prev >= 0 && !(i === 0 && j === n)) for (let k = i; k < j; k++) kinds[k] = prev;
      i = j;
    }
    let off = 0;
    if (closed) { off = -1; for (let i = 0; i < n; i++) if (kinds[i] !== kinds[(i + n - 1) % n]) { off = i; break; } }
    if (off < 0) { runs.push({ kind: kinds[0], edges: ring, closed: true }); continue; }
    let cur = null;
    for (let c = 0; c < n; c++) { const i = (c + off) % n; if (!cur || cur.kind !== kinds[i]) runs.push((cur = { kind: kinds[i], edges: [], closed: false })); cur.edges.push(ring[i]); }
  }
  // sweep each run REVERSED: the sweep's +R is the right of travel, (-tz, tx); reversing the edge makes it (dz, -dx)
  // of the original edge, i.e. out of the footpath (to the road on a kerb), which is where the profile's o grows.
  const primK = primIn('Kerb'); let tris = 0; const km = [0, 0];
  for (const run of runs) {
    const pts = []; for (const i of run.edges) pts.push([E[i][0], E[i][1]]);
    if (!run.closed) { const e = E[run.edges[run.edges.length - 1]]; pts.push([e[2], e[3]]); }
    pts.reverse();
    const samples = []; let s = 0;
    for (let k = 0; k < pts.length; k++) { if (k) s += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); samples.push({ x: pts[k][0], z: pts[k][1], y: Ty(pts[k][0], pts[k][1]), s }); }
    km[run.kind] += s / 1000;
    tris += run.kind === 1
      ? sweep(samples, KERB_ROAD, primK, { closed: run.closed, slots: KERB_ROAD_SLOTS, drape: { j: 4, off: R_ + CHANNEL_UP } })
      : sweep(samples, KERB_BACK, primK, { closed: run.closed, slots: KERB_BACK_SLOTS });
  }
  stats.kerbEdges = { edges: E.length, rings: rings.length, runs: runs.length, kerbAndChannelKm: +km[1].toFixed(1), plainEdgeKm: +km[0].toFixed(1) };
  log('kerb', JSON.stringify(stats.kerbEdges), tris, 'tris');
  await flush('Kerb');
}

// =====================================================================================================================
// 3. road markings: the game's own AU markings (src/world/brisbane/markings.js buildMarkingsAU), driven with a
//    stub context whose buffers are this exporter's per-cell prims
// =====================================================================================================================
if (want('Markings')) {
  let buildMarkingsAU;
  try { ({ buildMarkingsAU } = await imp('src/world/brisbane/markings.js')); }
  catch (e) { console.error('!!! markings.js failed to import (being edited by another workflow?): ' + (e.stack || e)); }
  if (buildMarkingsAU) {
    const SLOT = { paint_white: 'Paint_White', paint_red: 'Paint_Red', paint_yellow: 'Paint_Yellow' };
    let cur = [0, 0]; const clear = { min: Infinity, n: 0, below: 0 }; const allPrims = new Set();
    // Paint is re-laid on the ground triangles (drapeTri) at PAINT_UP over the road: the game's strips are straight
    // between vertices ~1.1 m apart and cut across the ground's creases, which in steep cells dips them into the road.
    const PAINT_UP = R_ + 0.008;
    const B = {
      at(x, z) { cur = [x, z]; },
      get(key) {
        const mb = mbFor('Markings', cur[0], cur[1]), prim = mb.prim(SLOT[key] || 'Paint_White'), [cx, cz] = mb.corner; allPrims.add(prim);
        const xz = [];
        const tri = (a, b, c) => { drapeTri(prim, xz[a], xz[b], xz[c], PAINT_UP, cx, cz); };
        return { v: (x, y, z) => xz.push([x, z]) - 1, tri, quad: (a, b, c, d) => { tri(a, b, c); tri(a, c, d); } };
      },
    };
    // signals.js fills crossingWalk (crossing id -> its signal set); markings only asks whether a signal crossing's
    // set belongs to a junction, to draw mid-block stop lines for the others. Stub that answer from streetdata.
    const crossingWalk = new Map(); for (const c of SD.crossings) if (c.kind === 'signal') crossingWalk.set(c.id, { S: { junction: c.junction } });
    const ctx = { SD, L, B, inArea: () => true, stopLines: [], counts: {}, count(k, n = 1) { ctx.counts[k] = (ctx.counts[k] || 0) + n; }, crossingWalk };
    try { buildMarkingsAU(ctx); } catch (e) { console.error('!!! buildMarkingsAU threw: ' + (e.stack || e)); }
    // clearance of the paint over the road at every triangle's centroid and edge midpoints
    for (const p of allPrims) {
      const P = p.P.a, I = p.I.view();
      for (let k = 0; k < I.length; k += 3) {
        const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3;
        for (const [wa, wb, wc] of [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]]) {
          const x = P[a] * wa + P[b] * wb + P[c] * wc, y = P[a + 1] * wa + P[b + 1] * wb + P[c + 1] * wc, z = P[a + 2] * wa + P[b + 2] * wb + P[c + 2] * wc;
          if (L.maskAt(x, z) !== 1) continue;   // (paint over the footpath edge at a kerb ramp is not compared)
          const d = y - (Ty(x, z) + LIFT.road); clear.n++; if (d < clear.min) clear.min = d; if (d < 0.001) clear.below++;
        }
      }
    }
    stats.markings = { counts: ctx.counts, stopLines: ctx.stopLines.length, clearance: { samples: clear.n, minM: +clear.min.toFixed(4), under1mm: clear.below } };
    log('markings', JSON.stringify(stats.markings));
  }
  await flush('Markings');
}

// =====================================================================================================================
// 4. buildings (plan shared with the game: src/world/brisbane/buildings.js planBuildings, heights.js floorDatum)
// =====================================================================================================================
const sRGB = (h) => { const c = [(h >> 16) & 255, (h >> 8) & 255, h & 255].map((v) => v / 255); return c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); };
const hexOf = (c) => { if (typeof c === 'number') return c; const m = /(?:0x|#)?([0-9a-f]{6})$/i.exec(c || ''); return m ? parseInt(m[1], 16) : null; };
const NAMED = { red: 0x8e3b2e, darkred: 0x6a2a22, green: 0x4f6b4a, darkgreen: 0x34483a, grey: 0x8a8a86, gray: 0x8a8a86, darkgrey: 0x55575a, black: 0x2c2c2c, white: 0xe8e6e0, brown: 0x6b4a32, blue: 0x46607a, silver: 0xb4b6b8, beige: 0xd4c4a0, yellow: 0xd8c26a, orange: 0xc07040, maroon: 0x5c2329 };
const DEF_TINT = { Sandstone: [0xb9a283, 0xc4ad8b, 0xa99474], Brick: [0x9a5a44, 0xa8654b, 0x8c5040, 0xb07a5a], Render: [0xd8cfc0, 0xc9bba3, 0xe2dccf, 0xd6c7a8, 0xc4c0b4], Concrete: [0xb5b1aa, 0xa8a49c, 0xc2beb6],
  Curtain: [0x6f8796, 0x58707e, 0x7d8f8e], Timber: [0xeeeae0, 0xe8e2c8, 0xc9d6cc, 0xbccbd6, 0xe3d3b5, 0xf1efe8], Metal: [0xb8bcbf, 0xa9adb0, 0xc6c8c4] };
const FAM_OF_KIT = { bne_bgs: 'Brick', bne_sandstone: 'Sandstone', bne_brick_heritage: 'Brick', bne_facebrick: 'Brick', bne_concrete70: 'Concrete', bne_concrete_band: 'Concrete', bne_render: 'Render', bne_render_deco: 'Render', bne_curtain: 'Curtain', bne_curtain_grey: 'Curtain' };
const famOfLook = (lk) => lk.glassy ? 'Curtain' : /^brick/.test(lk.wall[0]) ? 'Brick' : /^stone/.test(lk.wall[0]) ? 'Sandstone' : /^concrete/.test(lk.wall[0]) ? 'Concrete' : /^wood/.test(lk.wall[0]) ? 'Timber' : /^metal/.test(lk.wall[0]) ? 'Metal' : 'Render';
const HIP = /^(hipped|pyramidal|half-hipped|hipped-and-gabled|mansard|many|round|dome|onion|gambrel)$/;
const SLOPE = 0.47;    // hip roofs ~25 deg (Queensland iron roofs are 20-30 deg)
const buildingRows = [], landmarkMeshes = [], heroRows = [];
if (want('Bldg')) {
  const { planBuildings } = await imp('src/world/brisbane/buildings.js');
  const { floorDatum, kindOf } = await imp('src/world/brisbane/heights.js');
  const plan = planBuildings({}, L, SD);
  log('building plan', plan.length);
  // Queenslanders: the game's own house builder (src/world/brisbane/houses.js: stumps, weatherboards, verandah with posts,
  // rails and balusters, stairs, windows with hoods, hipped iron roof) is run here on a plain Batch (the game's
  // collector of per-material triangles; three.js is only used by its mesh builder, not called here) and its triangles
  // become the house's meshes, so the game and Unreal draw the same house. The flat box + hip roof below is the
  // fallback for a house the builder refuses or one cut by the modelled rectangle's edge.
  const { makeHouseBuilder } = await imp('src/world/brisbane/houses.js');
  const { setFloors } = await imp('src/world/brisbane/facades.js');
  const { Batch } = await imp('src/world/buildings/batch.js');
  const houseB = makeHouseBuilder({ params: {} }, L, SD, { state: { lights: [] } });
  const houseStats = { entries: plan.filter((q) => q.mode === 'house').length, built: 0, fallbackAtEdge: 0, fallbackRefused: 0, tris: 0 };
  const HOUSE_SLOT = (name) => name === '@card' ? 'Bldg_Curtain_Glass' : /^(metal|roof_tar)/.test(name) ? 'Roof_Metal' : /^brick/.test(name) ? 'Bldg_Brick_Wall' : /^stone/.test(name) ? 'Bldg_Sandstone_Wall' : /^stucco/.test(name) ? 'Bldg_Render_Wall' : /^concrete/.test(name) ? 'Bldg_Concrete_Wall' : 'Bldg_Timber_Wall';
  const HOUSE_TINT = { '@card': 0x5f7f96, wood_plank: 0x8a6a48, wood_dark: 0x3a2e24, concrete_dirty: 0x8e8a82, concrete_panel: 0xb5b1aa, brick_brown: 0x7a5238, brick_red: 0x9a5a44, brick_tan: 0xb89a72, metal_galvanized: 0xb8bcbf, roof_tar: 0x4a4a48, wood_painted: 0xf2efe6 };
  const B = L.map.buildings;
  // coincident walls: a building:part whose outline edge lies on its outline building's edge (or another part's),
  // facing the same way, would z-fight in UE. Key every outward edge (10 cm), keep the tallest, drop the walls that
  // the kept one covers.
  const ekey = (a, c) => `${Math.round(a[0] * 10)},${Math.round(a[1] * 10)},${Math.round(c[0] * 10)},${Math.round(c[1] * 10)}`;
  const edgeOwner = new Map();
  // The wall foot reaches 0.3 m under the LOWEST ground under the footprint: along the ring AND inside it (a hollow
  // inside the footprint, FV by Peppers, left its low corner 1.2 m in the air), and 1.5 m lower where the ground is a
  // river / pond cell (the landscape there is also carved below the 2 m ground).
  const groundMin = (outer, holes) => {
    let gmin = Infinity, wet = false;
    const probe = (x, z) => { gmin = Math.min(gmin, Ty(x, z)); if (!wet && L.coverAt(x, z) === 2) wet = true; };
    for (let k = 0; k < outer.length; k++) { const a = outer[k], c = outer[(k + 1) % outer.length], n = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]))); for (let t = 0; t < n; t++) probe(a[0] + (c[0] - a[0]) * t / n, a[1] + (c[1] - a[1]) * t / n); }
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of outer) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let x = x0 + 1; x < x1; x += 2) for (let z = z0 + 1; z < z1; z += 2) if (inRing(outer, x, z) && !holes.some((h) => inRing(h, x, z))) probe(x, z);
    return { gmin, wet };
  };
  // Buildings crossing the modelled rectangle's edge are CUT at it (clipper intersection; a concave footprint may give
  // several pieces; the cut face is closed by an ordinary wall on the edge): outside the rectangle the landscape is
  // holed and Google's tiles show the real building. Roof planes, kind and the ridge come from the whole footprint
  // (outer0) so the pitch carries on across the cut. Wholly outside, or a sliver under 2 m2: dropped.
  const SLIVER_M2 = 2;
  const preps = [];
  for (const e of plan) {
    const b = e.b, outer0 = cleanRing(b.ring), holes0 = (b.holes || []).map((h) => cleanRing(h)).filter((h) => h.length >= 3);
    if (outer0.length < 3 || Math.abs(ringArea(outer0)) < 1) continue;
    let pieces;
    if (ringInRect(RECT, outer0)) pieces = [{ outer: outer0, holes: holes0, clipped: false }];
    else {
      pieces = clipRect(outer0, holes0, RECT.minX, RECT.minZ, RECT.maxX, RECT.maxZ).map((q) => ({ outer: cleanRing(q.outer), holes: q.holes.map((h) => cleanRing(h)).filter((h) => h.length >= 3), clipped: true })).filter((q) => q.outer.length >= 3 && Math.abs(ringArea(q.outer)) >= SLIVER_M2);
      if (!pieces.length) { outsideRect.buildings++; continue; }
      outsideRect.clipped++; outsideRect.pieces += pieces.length;
    }
    for (const pc of pieces) {
      const { outer, holes } = pc, raised = !!e.underside, foot = e.foot ?? b.base;
      const { gmin, wet } = groundMin(outer, holes);
      const bottom = raised ? foot : Math.min(foot, gmin) - 0.3 - (wet ? 1.5 : 0), top = e.top;
      const rings = [outer, ...holes];
      for (const r of rings) for (let k = 0; k < r.length; k++) { const a = r[k], c = r[(k + 1) % r.length]; const kk = ekey(a, c); const o = edgeOwner.get(kk); if (!o || top > o.top) edgeOwner.set(kk, { bi: e.bi, top, bottom }); }
      preps.push({ e, b, outer, holes, outer0, clipped: pc.clipped, raised, foot, bottom, top });
    }
  }
  let droppedWalls = 0;
  const rs = { flat: 0, parapet: 0, hip: 0, gable: 0, skillion: 0, insetHip: 0, fallbackFlat: 0 };
  for (const pp of preps) {
    if (!pp) continue;
    const { e, b, outer, holes, outer0, clipped, raised, bottom, top } = pp;
    // a hero landmark (src/world/brisbane/landmarks/heroes.js) is written whole below, from the game's own geometry
    if (e.mode === 'hero') { heroRows.push(b); continue; }
    if (e.mode === 'house' && !clipped && !raised && outer.every(([x, z]) => inRect(RECT, x, z, 3))) {   // (3 m in: the verandah and eaves must not cross the edge)
      const hB = new Batch();
      let okH = false; try { okH = setFloors(hB, () => houseB.build(e, hB), [e.info.datum, e.info.f0, e.info.pitch]) !== false && hB.tris() > 0; } catch { okH = false; }
      if (okH) {
        const [hx, hz] = centroid(outer), mbH = mbFor('Bldg', hx, hz), mbHG = mbFor('Glass', hx, hz), f0h = e.info.f0, ph = e.info.pitch;
        for (const [key, bb] of hB.map) {
          if (!bb.idx.length) continue;
          const [name, col] = key.split('|'), hex = col ? Number(col) : (HOUSE_TINT[name] ?? 0xcccccc), slot = HOUSE_SLOT(name), glass = slot === 'Bldg_Curtain_Glass';
          const cv = [...sRGB(hex), H(b.id, 3)], mbX = glass ? mbHG : mbH, p = mbX.prim(slot); p.uv1 = [f0h, ph]; p.col = cv;
          for (let i = 0; i < bb.idx.length; i += 3) {
            const ids = [0, 1, 2].map((o) => { const vi = bb.idx[i + o], x = bb.pos[vi * 3], y = bb.pos[vi * 3 + 1], z = bb.pos[vi * 3 + 2], nx = bb.nor[vi * 3], ny = bb.nor[vi * 3 + 1], nz = bb.nor[vi * 3 + 2];
              return p.v(x, y, z, nx, ny, nz, Math.abs(ny) > 0.7 ? x - hx : Math.abs(nx) > Math.abs(nz) ? z - hz : x - hx, Math.abs(ny) > 0.7 ? z - hz : y); });
            p.tri(ids[0], ids[1], ids[2]);
          }
        }
        houseStats.built++; houseStats.tris += hB.tris();
        buildingRows.push({ id: b.id, name: b.name || '', landmark: '', file: `SM_Bldg_${cellKey(...cellIx(hx, hz))}.glb`, cell: cellIx(hx, hz), centroid: [+hx.toFixed(2), +hz.toFixed(2)], base: b.base, bottom: +bottom.toFixed(2), top: +top.toFixed(2),
          datum: +e.info.datum.toFixed(2), f0: f0h, pitch: ph, family: 'Timber', roof: 'queenslander', roofTag: (b.roof || '').toLowerCase(), raised: false, mode: 'house', kit: 'queenslander' });
        continue;
      }
      houseStats.fallbackRefused++;
    } else if (e.mode === 'house') houseStats.fallbackAtEdge++;
    const area = Math.abs(ringArea(outer0)), [bcx, bcz] = centroid(outer);
    let fam = e.mode === 'kit' ? (e.S?.curtain ? 'Curtain' : FAM_OF_KIT[e.styleKey] || 'Render') : famOfLook(e.look);
    if (b.landmark === 'city_hall' && fam === 'Curtain') fam = 'Sandstone';   // (the clock tower is tagged glass in OSM)
    let fd = null; try { fd = floorDatum(e.bi, SD); } catch { /* (a raised part with odd data) */ }
    const datum = raised ? pp.foot : fd ? fd.datum : Math.max(b.base, b.y0);
    const f0 = fd ? fd.f0 : 3.4, pitch = fd ? fd.pitch : 3.4;
    // tint: the game's own wall colour where it has one, else the family's palette by the building's hash
    let tint = null;
    if (e.mode === 'kit' && e.P?.wall) tint = hexOf(e.P.wall.split('|')[1]);
    else if (e.look?.wall?.[1] !== undefined) tint = hexOf(e.look.wall[1]);
    if (tint === null || fam === 'Curtain') { const p = DEF_TINT[fam]; tint = p[Math.floor(H(b.id, 7) * p.length)]; }
    if (b.colour && hexOf(b.colour) === null && NAMED[b.colour]) tint = NAMED[b.colour];
    const wallCol = [...sRGB(tint), H(b.id, 3)];
    const roofTintHex = NAMED[(b.roofColour || '').toLowerCase()] ?? hexOf(b.roofColour);
    const roofCol = roofTintHex != null ? [...sRGB(roofTintHex), H(b.id, 5)] : [1, 1, 1, H(b.id, 5)];
    // where it goes: a landmark on its own, else its cell's Bldg (glass to Glass)
    const lm = b.landmark || '';
    let mbW, mbG, mbR;
    if (lm) {
      const [ix, iz] = cellIx(bcx, bcz), mb = Object.assign(new MeshBuf(`SM_Landmark_${lm}_${b.id}`, MESH_OPTS.Landmark), { layer: 'Landmark', ix, iz, corner: cornerOf(ix, iz) });
      mbW = mbG = mbR = mb; landmarkMeshes.push({ mb, b, bcx, bcz });
    } else { mbW = mbR = mbFor('Bldg', bcx, bcz); mbG = mbFor('Glass', bcx, bcz); }
    const slotWall = fam === 'Curtain' ? 'Bldg_Curtain_Glass' : `Bldg_${fam}_Wall`, slotGround = `Bldg_${fam}_Ground`;
    const house = fd?.kind === 'house' || fam === 'Timber' || fam === 'Metal';
    const primW = (slot) => { const m = slot === 'Bldg_Curtain_Glass' ? mbG : mbW, p = m.prim(slot); p.uv1 = [f0, pitch]; p.col = wallCol; return p; };

    // ---- roof plan (decides the walls' tops)
    const tag = (b.roof || 'flat').toLowerCase();
    let kind = tag === 'flat' || !tag ? 'flat' : tag === 'gabled' ? 'gable' : tag === 'skillion' ? 'skillion' : HIP.test(tag) ? 'hip' : 'flat';
    if (holes.length && kind !== 'flat') kind = 'flat';
    // OSM height includes the roof: where the height is tagged, top is the ridge; where it came from levels or a
    // default (an eave-ish estimate), the roof goes on top of it (as the game's flat builder does)
    let rise = b.roofHeight > 0 ? b.roofHeight : Math.min(4.5, Math.max(1.2, 0.9 + Math.sqrt(area) * 0.12));
    let eave = b.hSrc === 'height' || b.hSrc === 'override' ? top - rise : top, ridge = eave + rise;
    if (kind !== 'flat' && eave < bottom + 2.4) { eave = Math.max(bottom + 2.4, Math.min(top, eave)); ridge = eave + rise; }
    const convex = isConvex(outer0), box = obb(outer0), fill = box ? area / (4 * box.L * box.W) : 0;
    if (kind === 'gable' && (!convex || fill < 0.8)) kind = 'hip';
    if (kind === 'skillion' && !convex) kind = 'hip';
    if (clipped && kind === 'hip' && !convex) kind = 'flat';   // (a cut piece of a concave hip: no inset roof across the cut)
    // planes over the footprint: h(p) = c0 + gx * x + gz * z; the roof is their lower envelope
    let planes = null;
    if (kind === 'hip' && convex) {
      const sA = Math.sign(ringArea(outer0)); planes = [];
      for (let k = 0; k < outer0.length; k++) {
        const a = outer0[k], c = outer0[(k + 1) % outer0.length], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1;
        const ix = -sA * dz / l, iz = sA * dx / l;   // inward unit normal
        planes.push({ g: [SLOPE * ix, SLOPE * iz], c0: eave - SLOPE * (ix * a[0] + iz * a[1]) });
      }
      planes.push({ g: [0, 0], c0: ridge });
    } else if (kind === 'gable') {
      const s = rise / Math.max(0.5, box.W), [bx, bz] = box.b, [ox, oz] = box.c;
      planes = [{ g: [-s * bx, -s * bz], c0: eave + s * box.W + s * (bx * ox + bz * oz) }, { g: [s * bx, s * bz], c0: eave + s * box.W - s * (bx * ox + bz * oz) }];
    } else if (kind === 'skillion') {
      const s = rise / Math.max(0.5, 2 * box.W), [bx, bz] = box.b, [ox, oz] = box.c;
      planes = [{ g: [s * bx, s * bz], c0: eave + s * box.W - s * (bx * ox + bz * oz) }];
    }
    const env = (x, z) => { let h = Infinity; for (const p of planes) h = Math.min(h, p.c0 + p.g[0] * x + p.g[1] * z); return h; };
    const wallTop = planes && kind !== 'hip' ? env : () => (kind === 'flat' ? top : eave);
    // gable: wall tops kink where an edge crosses the ridge line; split there
    const breaks = (a, c) => {
      if (kind !== 'gable') return [];
      const [bx, bz] = box.b, [ox, oz] = box.c, da = (a[0] - ox) * bx + (a[1] - oz) * bz, dc = (c[0] - ox) * bx + (c[1] - oz) * bz;
      return da * dc < 0 ? [da / (da - dc)] : [];
    };

    // ---- walls: per edge of the outer ring and the holes, from the bottom to the roof line; split at the ground
    // storey (datum + f0) into the _Ground slot (shopfronts, lobbies, plinths) and the upper wall slot
    const yg = house || raised ? -Infinity : datum + f0;   // (a raised part has no shopfronts in mid-air)
    for (const [ri, ring] of [outer, ...holes].entries()) {
      const sgn = Math.sign(ringArea(ring)) * (ri === 0 ? 1 : -1);
      let u = 0;
      for (let k = 0; k < ring.length; k++) {
        const a = ring[k], c = ring[(k + 1) % ring.length], dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz);
        if (len < 0.02) continue;
        const own = edgeOwner.get(ekey(a, c));
        if (own && own.bi !== e.bi && own.top >= top - 0.05 && own.bottom <= bottom + 0.05) { droppedWalls++; u += len; continue; }
        const nx = sgn * dz / len, nz = -sgn * dx / len;
        const ts = [0, ...breaks(a, c), 1];
        for (let q = 0; q + 1 < ts.length; q++) {
          const p0 = [a[0] + dx * ts[q], a[1] + dz * ts[q]], p1 = [a[0] + dx * ts[q + 1], a[1] + dz * ts[q + 1]];
          const t0 = wallTop(p0[0], p0[1]), t1 = wallTop(p1[0], p1[1]), u0 = u + len * ts[q], u1 = u + len * ts[q + 1];
          const band = (slot, y0a, y0b, y1a, y1b) => {
            if (y1a - y0a < 0.01 && y1b - y0b < 0.01) return;
            const p = primW(slot);
            const i0 = p.v(p0[0], y0a, p0[1], nx, 0, nz, u0, y0a - datum), i1 = p.v(p1[0], y0b, p1[1], nx, 0, nz, u1, y0b - datum);
            const i2 = p.v(p1[0], Math.max(y0b, y1b), p1[1], nx, 0, nz, u1, Math.max(y0b, y1b) - datum), i3 = p.v(p0[0], Math.max(y0a, y1a), p0[1], nx, 0, nz, u0, Math.max(y0a, y1a) - datum);
            p.quad(i0, i1, i2, i3);
          };
          if (yg > bottom && yg < Math.min(t0, t1)) { band(slotGround, bottom, bottom, yg, yg); band(slotWall, yg, yg, t0, t1); }
          else if (yg >= Math.min(t0, t1) && yg > bottom) band(slotGround, bottom, bottom, t0, t1);
          else band(slotWall, bottom, bottom, t0, t1);
        }
        u += len;
      }
    }

    // ---- roof
    const roofSlot = kind === 'flat' ? 'Roof_Flat' : (b.style === 'metal' || fam === 'Timber' || fam === 'Metal') ? 'Roof_Metal' : (house && (fam === 'Brick' || fam === 'Render') && H(b.id, 9) < 0.5) ? 'Roof_Tile' : 'Roof_Metal';
    const primR = (slot) => { const p = mbR.prim(slot); p.uv1 = [0, 0]; p.col = slot === 'Bldg_Coping' ? wallCol : roofCol; return p; };
    const capAt = (slot, out, hs, y, up = true) => {
      const { pts, tris } = triangulate(out, hs), p = primR(slot), ids = pts.map(([x, z]) => p.v(x, y, z, 0, up ? 1 : -1, 0, x - bcx, z - bcz));
      for (const [i, j, k] of tris) p.tri(ids[i], ids[j], ids[k]);
    };
    const triFlat = (slot, A, Bq, C) => {   // one triangle with its own face normal (pointing up)
      const ux = Bq[0] - A[0], uy = Bq[1] - A[1], uz = Bq[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const p = primR(slot); p.tri(...[A, Bq, C].map((P) => p.v(P[0], P[1], P[2], nx, ny, nz, P[0] - bcx, P[2] - bcz)));
    };
    if (kind === 'flat') {
      // a parapet on the bigger flat roofs (not houses): roof deck 0.9 m down, a 0.25 m coping band around it
      const ins = !house && !holes.length && top - bottom > 6 && area > 80 ? inset(outer, [], 0.25) : [];
      if (ins.length) {
        const PAR = 0.9, deckY = top - PAR; rs.parapet++;
        capAt('Bldg_Coping', outer, ins.map((q) => q.outer), top);
        for (const q of ins) {
          capAt(roofSlot, q.outer, q.holes, deckY);
          // inner face of the parapet: faces into the roof (toward the inset polygon's inside)
          for (const [ri, ring] of [q.outer, ...q.holes].entries()) {
            const sg = -Math.sign(ringArea(ring)) * (ri === 0 ? 1 : -1); let u = 0;
            for (let k = 0; k < ring.length; k++) {
              const a = ring[k], c = ring[(k + 1) % ring.length], dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz); if (len < 0.02) continue;
              const nx = sg * dz / len, nz = -sg * dx / len, p = primW(slotWall === 'Bldg_Curtain_Glass' ? 'Bldg_Concrete_Wall' : slotWall);
              p.quad(p.v(a[0], deckY, a[1], nx, 0, nz, u, deckY - datum), p.v(c[0], deckY, c[1], nx, 0, nz, u + len, deckY - datum), p.v(c[0], top, c[1], nx, 0, nz, u + len, top - datum), p.v(a[0], top, a[1], nx, 0, nz, u, top - datum));
              u += len;
            }
          }
        }
      } else { capAt(roofSlot, outer, holes, top); rs.flat++; }
    } else if (planes) {
      // exact lower envelope over a convex footprint: plane i owns where it is lowest (Sutherland-Hodgman clips)
      rs[kind]++;
      planes.forEach((pi, i) => {
        let reg = outer.slice();
        planes.forEach((pj, j) => { if (j !== i && reg.length >= 3) reg = clipHalf(reg, ([x, z]) => (pi.c0 - pj.c0) + (pi.g[0] - pj.g[0]) * x + (pi.g[1] - pj.g[1]) * z - 1e-9); });
        if (reg.length < 3 || Math.abs(ringArea(reg)) < 1e-4) return;
        const nx = -pi.g[0], nz = -pi.g[1], p = primR(roofSlot);
        const ids = reg.map(([x, z]) => p.v(x, pi.c0 + pi.g[0] * x + pi.g[1] * z, z, nx, 1, nz, x - bcx, z - bcz));
        for (let k = 1; k + 1 < ids.length; k++) p.tri(ids[0], ids[k], ids[k + 1]);
      });
    } else {
      // concave hip: the ring inset by d (clipper); the band between the ring (eave) and the inset (ridge height)
      // slopes, the inset is capped flat. d halves until the inset exists.
      let d = rise / SLOPE, ins = [];
      for (let tries = 0; tries < 6 && !ins.length; tries++, d /= 2) ins = inset(outer, [], d);
      if (!ins.length) { capAt(roofSlot, outer, [], eave); rs.fallbackFlat++; }
      else {
        rs.insetHip++;
        const yr = eave + SLOPE * d * 2;   // (the loop halved d once more after the successful try)
        const hs = ins.filter((q) => !q.holes.length).map((q) => q.outer);
        const { pts, tris } = triangulate(outer, hs), nOut = outer.length;
        for (const [i, j, k] of tris) triFlat(roofSlot, ...[i, j, k].map((t) => [pts[t][0], t < nOut ? eave : yr, pts[t][1]]));
        for (const q of ins) capAt(roofSlot, q.outer, q.holes, yr);
      }
    }
    if (raised) capAt('Bldg_Soffit', outer, holes, bottom, false);
    buildingRows.push({ id: b.id, name: b.name || '', landmark: lm, file: lm ? `SM_Landmark_${lm}_${b.id}.glb` : `SM_Bldg_${cellKey(...cellIx(bcx, bcz))}.glb`, cell: cellIx(bcx, bcz),
      centroid: [+bcx.toFixed(2), +bcz.toFixed(2)], base: b.base, bottom: +bottom.toFixed(2), top: +top.toFixed(2), datum: +datum.toFixed(2), f0, pitch, family: fam, roof: kind, roofTag: tag, raised, mode: e.mode, ...(clipped ? { clipped: true } : {}) });
  }
  // ---- the hero landmarks: the game's geometry (plain arrays per material key) into one SM_Landmark_<site> each.
  // Slots by material and facing: up-facing slate / tile -> Roof_Tile, painted metal and copper -> Roof_Metal, up-facing
  // masonry -> Bldg_Coping; walls by material family; glass -> Bldg_Curtain_Glass. COLOR_0 carries the key's tint.
  {
    const { buildHeroes } = await imp('src/world/brisbane/landmarks/heroes.js');
    const { sites } = buildHeroes(L);
    const heroIds = new Set(heroRows.map((b) => b.id));
    for (const site of sites) {
      let sx = 0, sz = 0, n = 0;
      for (const bb of site.M.out.values()) for (let i = 0; i < bb.pos.length; i += 9) { sx += bb.pos[i]; sz += bb.pos[i + 2]; n++; }
      if (!n) continue;
      const bcx = sx / n, bcz = sz / n;
      if (!inRect(RECT, bcx, bcz)) { outsideRect.buildings++; continue; }
      const [ix, iz] = cellIx(bcx, bcz), mb = Object.assign(new MeshBuf(`SM_Landmark_${site.key}`, MESH_OPTS.Landmark), { layer: 'Landmark', ix, iz, corner: cornerOf(ix, iz) });
      for (const [key, bb] of site.M.out) {
        const [name, col] = key.split('|'), hex = col ? Number(col) : null;
        const roofy = /^(stone_granite|terracotta)$/.test(name) || (name === 'metal_dark' && hex !== null && (hex & 1)) ? 'Roof_Tile'  /* [L65] hero tile roofs use metal_dark + odd blue LSB (heroes.js KEYS.roofT) */ : /^metal_painted|^metal_dark/.test(name) ? 'Roof_Metal' : null;
        const vegSlot = name === 'bark' ? 'Veg_Bark' : name === 'leaves' ? 'Veg_Foliage' : null;
        const wallSlot = vegSlot ? vegSlot : /^glass/.test(name) ? 'Bldg_Curtain_Glass' : /^brick/.test(name) ? 'Bldg_Brick_Wall' : /^stone_limestone|^stone_granite/.test(name) ? 'Bldg_Sandstone_Wall' : /^stucco/.test(name) ? 'Bldg_Render_Wall'
          : /^wood/.test(name) ? 'Bldg_Timber_Wall' : /^concrete/.test(name) ? 'Bldg_Concrete_Wall' : /^(metal|cast_iron)/.test(name) ? 'Bldg_Metal_Wall' : 'Bldg_Render_Wall';
        const cv = hex !== null ? [...sRGB(hex), H(site.key.length * 7919 + (hex & 0xffff), 3)] : [1, 1, 1, 0.5];
        for (let i = 0; i < bb.pos.length; i += 9) {
          const ny = bb.nor[i + 1], up = ny > 0.35;
          const slot = vegSlot ? vegSlot : up && roofy ? roofy : up && !/^glass/.test(name) && wallSlot !== 'Bldg_Metal_Wall' ? (roofy || 'Bldg_Coping') : roofy && ny > 0.05 ? roofy : wallSlot;
          const p = mb.prim(slot); p.uv1 = [3.4, 3.4]; p.col = cv;
          const ids = [0, 3, 6].map((o) => { const x = bb.pos[i + o], y = bb.pos[i + o + 1], z = bb.pos[i + o + 2], nx = bb.nor[i + o], nyy = bb.nor[i + o + 1], nz = bb.nor[i + o + 2];
            // UV0: world metres on the dominant plane (as the cell meshes' triplanar-ish mapping)
            const u = Math.abs(nyy) > 0.7 ? x - bcx : Math.abs(nx) > Math.abs(nz) ? z - bcz : x - bcx, w = Math.abs(nyy) > 0.7 ? z - bcz : y;
            return p.v(x, y, z, nx, nyy, nz, u, w); });
          p.tri(ids[0], ids[1], ids[2]);
        }
      }
      const ids = [...site.ids].filter((id) => heroIds.has(id));
      landmarkMeshes.push({ mb, b: { id: ids[0] || 0, landmark: site.key, name: site.name, base: 0, top: 0 }, bcx, bcz, site: { key: site.key, osmIds: [...site.ids] } });
      for (const b of heroRows.filter((q) => site.ids.has(q.id))) {
        const [cx, cz] = centroid(cleanRing(b.ring));
        buildingRows.push({ id: b.id, name: b.name || '', landmark: b.landmark || site.key, file: `SM_Landmark_${site.key}.glb`, cell: cellIx(cx, cz), centroid: [+cx.toFixed(2), +cz.toFixed(2)], base: b.base, bottom: b.base, top: b.top, datum: b.y0, f0: 3.4, pitch: 3.4, family: 'Hero', roof: 'hero', roofTag: b.roof || '', raised: false, mode: 'hero' });
      }
    }
    stats.heroes = { sites: sites.map((s) => s.key), rows: heroRows.length };
  }
  stats.houses = houseStats; log('queenslanders', JSON.stringify(houseStats));
  stats.buildings = { planned: plan.length, written: buildingRows.length, landmarks: landmarkMeshes.length, droppedCoincidentWalls: droppedWalls, roofs: rs };
  log('buildings', JSON.stringify(stats.buildings));
  const st = stats.Landmark = { files: 0, tris: 0, verts: 0, bytes: 0, flipped: 0, degenerate: 0 };
  for (const { mb, b, bcx, bcz } of landmarkMeshes) {
    if (onlyCells && !onlyCells.has(cellKey(mb.ix, mb.iz))) continue;
    await writeOne(mb, 'Landmark', st, { extras: { osmId: b.id, landmark: b.landmark, name: b.name || '' }, meta: { landmark: b.landmark, osmId: b.id, buildingName: b.name || '', centroid: [bcx, bcz], base: b.base, top: b.top } });
  }
  log('Landmark', JSON.stringify(st));
  await flush('Bldg'); await flush('Glass');
}

// =====================================================================================================================
// 5. rails (Queensland narrow gauge, 1067 mm) and their sleepers; at grade on the ballast, on bridges on the deck
// =====================================================================================================================
// rail: a simplified 50 kg/m section (150 mm tall: foot 130 mm, web 17 mm, head 70 mm), listed from the left foot
const RAIL = [[-0.065, 0, 'c'], [-0.065, 0.012, 'c'], [-0.009, 0.02, 'c'], [-0.009, 0.105, 'c'], [-0.035, 0.112, 'c'], [-0.035, 0.15, 'c'], [0.035, 0.15, 'c'], [0.035, 0.112, 'c'], [0.009, 0.105, 'c'], [0.009, 0.02, 'c'], [0.065, 0.012, 'c'], [0.065, 0, 'c']];
const RAIL_SLOTS = RAIL.slice(1).map(() => 'Rail_Steel');
const GAUGE = 1.067, RAIL_C = GAUGE / 2 + 0.035;          // rail centre lines (inner faces of the heads 1067 mm apart)
const SLEEPER = { len: 2.13, w: 0.22, pitch: 0.685, top: 0.05, bury: 0.13 };   // concrete sleepers, ~685 mm centres
function emitTrack(samples, baseOf, layer) {
  // samples: polyline samples with y = the surface the sleepers sit on (ballast top or deck top)
  const prim = primIn(layer); let tris = 0;
  for (const side of [-1, 1]) {
    const off = samples.map((s, k) => { const a = samples[Math.max(0, k - 1)], b = samples[Math.min(samples.length - 1, k + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return { x: s.x - dz / l * RAIL_C * side, z: s.z + dx / l * RAIL_C * side, y: s.y + SLEEPER.top, s: s.s }; });
    tris += sweep(off, RAIL, prim, { slots: RAIL_SLOTS });
  }
  // sleepers: boxes across the track (top and four sides), every pitch metres along s
  const total = samples[samples.length - 1].s;
  for (let s = SLEEPER.pitch / 2, k = 0; s < total; s += SLEEPER.pitch) {
    while (k + 1 < samples.length - 1 && samples[k + 1].s < s) k++;
    const a = samples[k], b = samples[k + 1], t = (s - a.s) / ((b.s - a.s) || 1), x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = baseOf(x, z, a, b, t);
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, tx = dx / l, tz = dz / l, rx = -tz, rz = tx;
    const { prim: p, mb } = prim('Rail_Sleeper', x, z), [cx, cz] = mb.corner;
    const hl = SLEEPER.len / 2, hw = SLEEPER.w / 2, y1 = y + SLEEPER.top, y0 = y - SLEEPER.bury;
    const C = (u, v, yy) => [x + rx * u + tx * v, yy, z + rz * u + tz * v];
    const face = (P4, n) => { const ids = P4.map((q) => p.v(q[0], q[1], q[2], n[0], n[1], n[2], q[0] - cx, q[2] - cz)); p.quad(...ids); tris += 2; };
    face([C(-hl, -hw, y1), C(hl, -hw, y1), C(hl, hw, y1), C(-hl, hw, y1)], [0, 1, 0]);
    face([C(-hl, -hw, y0), C(hl, -hw, y0), C(hl, -hw, y1), C(-hl, -hw, y1)], [-tx, 0, -tz]);
    face([C(-hl, hw, y0), C(hl, hw, y0), C(hl, hw, y1), C(-hl, hw, y1)], [tx, 0, tz]);
    face([C(-hl, -hw, y0), C(-hl, hw, y0), C(-hl, hw, y1), C(-hl, -hw, y1)], [-rx, 0, -rz]);
    face([C(hl, -hw, y0), C(hl, hw, y0), C(hl, hw, y1), C(hl, -hw, y1)], [rx, 0, rz]);
  }
  return tris;
}
if (want('Rail')) {
  let tris = 0, km = 0;
  for (const r of L.map.rails) {
    if (!r.atGrade || r.pts.length < 2) continue;
    // sampled every 3 m: the rails sit 0.11 m over the ballast, which bends on the 2 m ground triangles by far less
    const smp = resample(r.pts, 3, (x, z) => Ty(x, z) + LIFT.ballast);
    tris += emitTrack(smp, (x, z) => Ty(x, z) + LIFT.ballast, 'Rail'); km += smp[smp.length - 1].s / 1000;
  }
  stats.railAtGrade = { km: +km.toFixed(2), tris };
  log('rails at grade', JSON.stringify(stats.railAtGrade));
}

// =====================================================================================================================
// 6. bridges and elevated decks (roads, footbridges / skywalks, rail bridges): NOT in the data's heights. Approximate:
//    an end that meets an at-grade way sits on the ground (+ lift); other ends and the middle hold a clearance of
//    5.5 m per layer over the ground (8 m over the river's water), ramps at most 6% (roads), 8% (paths), 3% (rail)
//    from grounded ends, smoothed over ~10 m, never under the ground. Piers every 24 m where the deck is 2.5 m up.
// =====================================================================================================================
if (want('Bridge')) {
  const gkey = (x, z) => Math.round(x * 10) + ',' + Math.round(z * 10);
  const grounded = new Set();
  for (const r of L.map.roads) if (r.atGrade) for (const [x, z] of r.pts) grounded.add(gkey(x, z));
  // (not steps: a footbridge ending at its stairs is up in the air there, not at ground level)
  for (const r of L.map.paths) if (r.cls !== 'steps') for (const [x, z] of r.pts) grounded.add(gkey(x, z));
  for (const r of L.map.rails) if (r.atGrade) for (const [x, z] of r.pts) grounded.add(gkey(x, z));
  const ways = [];
  for (const r of L.map.roads) { if (r.atGrade || r.tunnel || r.pts.length < 2) continue; ways.push({ kind: 'road', w: r.width, layer: r.layer, elevated: r.bridge || r.layer > 0, pts: r.pts, id: r.id, name: r.name }); }
  for (const r of L.map.elevatedPaths) { if (r.tunnel || r.indoor || r.pts.length < 2) continue; const el = r.bridge || r.layer > 0; if (!el && r.covered) continue; ways.push({ kind: 'path', w: Math.max(1.5, r.width || 2), layer: r.layer, elevated: el, pts: r.pts, id: r.id, name: r.name }); }
  for (const r of L.map.rails) { if (r.atGrade || !r.bridge || r.pts.length < 2) continue; ways.push({ kind: 'rail', w: 4.4, layer: r.layer, elevated: true, pts: r.pts, id: r.id, name: r.name }); }
  const water = (x, z) => L.coverAt(x, z) === 2;
  const clr = (wy) => 5.5 * Math.max(1, wy.layer);
  const floorAt = (wy, x, z) => Math.max(Ty(x, z) + clr(wy), water(x, z) ? WATER_Y + 8 : -Infinity);
  const LIFT_OF = { road: LIFT.road, path: LIFT.path, rail: LIFT.ballast }, GRADE = { road: 0.06, path: 0.08, rail: 0.03 };
  // node heights: grounded ends on the ground; shared ends the highest floor of the elevated ways meeting there
  const node = new Map();
  for (const wy of ways) for (const p of [wy.pts[0], wy.pts[wy.pts.length - 1]]) {
    const k = gkey(p[0], p[1]); let n = node.get(k); if (!n) node.set(k, (n = { g: grounded.has(k), h: -Infinity }));
    n.h = n.g ? Math.max(n.h, Ty(p[0], p[1]) + LIFT_OF[wy.kind]) : Math.max(n.h, wy.elevated ? floorAt(wy, p[0], p[1]) : Ty(p[0], p[1]) + LIFT_OF[wy.kind]);
  }
  const primB = primIn('Bridge');
  let tris = 0, piers = 0, decksKm = 0, maxH = 0, ribbonKm = 0, piersMoved = 0, piersSkipped = 0; const deckTris = [];
  const clear0 = { n45: 0, n22: 0 }, clear1 = { n45: 0, n22: 0, min: Infinity }, overpassViews = [];
  for (const wy of ways) {
    const smp = resample(wy.pts, 2, () => 0), Ltot = smp[smp.length - 1].s;
    const A = node.get(gkey(...wy.pts[0])), Bn = node.get(gkey(...wy.pts[wy.pts.length - 1])), g = GRADE[wy.kind], lf = LIFT_OF[wy.kind];
    let h = smp.map((p) => {
      if (!wy.elevated) return Ty(p.x, p.z) + lf;
      const lerp = A.h + (Bn.h - A.h) * p.s / (Ltot || 1);
      let v = Math.max(lerp, floorAt(wy, p.x, p.z));
      if (A.g) v = Math.min(v, A.h + g * p.s); if (Bn.g) v = Math.min(v, Bn.h + g * (Ltot - p.s));
      return v;
    });
    if (wy.elevated) {   // smooth (+-5 samples = ~10 m), ends pinned
      const sm = h.map((_, k) => { if (k === 0 || k === h.length - 1) return h[k]; let s = 0, n = 0; for (let j = Math.max(0, k - 5); j <= Math.min(h.length - 1, k + 5); j++) { s += h[j]; n++; } return s / n; });
      h = sm;
    }
    const hw = wy.w / 2, depth = wy.kind === 'path' ? 0.6 : 1.2, top = wy.kind === 'road' ? 'Road_Asphalt' : wy.kind === 'path' ? 'Path_Concrete' : 'Ballast';
    // what passes under: the draped road (mask 1) or rail ballast (4) under the deck's centre or edges. Measured
    // before (clear0) and after (clear1) the fix: over those the underside keeps CLEAR_UNDER (AU road 4.6 m; rail
    // 5.5 m) as a hard rule, the deck rising toward it at up to twice its grade (pinned ends may then step)
    const under = smp.map((p, k) => {
      const a = smp[Math.max(0, k - 1)], b = smp[Math.min(smp.length - 1, k + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, rx = -dz / l, rz = dx / l;
      let m = 0; for (const o of [0, -hw * 0.8, hw * 0.8]) { const q = L.maskAt(p.x + rx * o, p.z + rz * o); if (q === 1 || q === 4) m = Math.max(m, q === 4 ? 5.5 : 4.6); }
      return m;
    });
    const endsClear = (p) => (!A.g || p.s > 15) && (!Bn.g || Ltot - p.s > 15);   // (the way's own approach road at a grounded end is not "under")
    const measure = (hh) => { let n45 = 0, n22 = 0, min = Infinity; smp.forEach((p, k) => { if (!under[k] || !endsClear(p)) return; const c = hh[k] - depth - (Ty(p.x, p.z) + LIFT.road); min = Math.min(min, c); if (c < 4.5) n45++; if (c < 2.2) n22++; }); return { n45, n22, min }; };
    if (wy.elevated) {
      const m0 = measure(h); clear0.n45 += m0.n45; clear0.n22 += m0.n22;
      const req = smp.map(() => -Infinity);
      smp.forEach((p0, k0) => { if (!under[k0] || !endsClear(p0)) return; const need = Ty(p0.x, p0.z) + LIFT.road + under[k0] + depth; smp.forEach((p, k) => { const v = need - 2 * g * Math.abs(p.s - p0.s); if (v > req[k]) req[k] = v; }); });
      h = h.map((v, k) => (k === 0 || k === h.length - 1 ? v : Math.max(v, req[k])));
      const m1 = measure(h); clear1.n45 += m1.n45; clear1.n22 += m1.n22; if (m1.min < clear1.min) clear1.min = m1.min;
      if (m0.n45 && wy.kind === 'road' && overpassViews.length < 6) { const k = under.findIndex((u, i) => u && endsClear(smp[i])); if (k >= 0) overpassViews.push({ id: wy.id, name: wy.name, x: smp[k].x, z: smp[k].z, deckY: h[k], heading: Math.atan2(smp[Math.min(k + 1, smp.length - 1)].x - smp[k].x, smp[Math.min(k + 1, smp.length - 1)].z - smp[k].z) }); }
    }
    smp.forEach((p, k) => { p.y = Math.max(h[k], Ty(p.x, p.z) + lf); maxH = Math.max(maxH, p.y - Ty(p.x, p.z)); });
    decksKm += Ltot / 1000;
    // the deck's walking / driving top, captured from the sweeps below exactly as written to the GLB (mitred joins
    // included), for the other exporters (decks.bin): export-terrain lowers the landscape under decks that come near
    // the ground (ribbons, ramps at pinned ends), export-placements keeps props out from under low decks. Ribbons are
    // flagged 'draped at terrainY + lift' (they are cut on the ground triangles).
    const cap = (j) => ({ j, out: deckTris, lift: wy.elevated ? NaN : lf, keep: keepTri });
    // a way off the ground model but not raised (a road in a cutting, layer -1): a ribbon cut on the ground triangles
    if (!wy.elevated) { tris += sweep(smp, [[-hw, lf, 'g'], [hw, lf, 'g']], primB, { slots: [top], drape: { j: 0, off: lf }, capture: cap(0) }); ribbonKm += Ltot / 1000; continue; }
    // cross-section from the left underside, up the left side and parapet, across the deck, down the right
    let prof, slots;
    if (wy.kind === 'path') {
      // a footbridge: slab, deck, and a 1.2 m railing panel each side (two-sided: inner and outer faces)
      prof = [[-hw, -depth, 'c'], [-hw, 0, 'c'], [hw, 0, 'c'], [hw, -depth, 'c'], [-hw, -depth, 'c']];
      slots = ['Bridge_Concrete', top, 'Bridge_Concrete', 'Bridge_Concrete'];
      tris += sweep(smp, prof, primB, { slots, capture: cap(1) });
      for (const sd of [-1, 1]) {
        const o = sd * (hw - 0.03);
        tris += sweep(smp, [[o - 0.02, 0, 'c'], [o - 0.02, 1.2, 'c'], [o + 0.02, 1.2, 'c'], [o + 0.02, 0, 'c']], primB, { slots: ['Bridge_Railing', 'Bridge_Railing', 'Bridge_Railing'] });
      }
    } else {
      // road / rail: slab, 0.3 m wide x 0.9 m concrete barriers on both edges, deck between
      prof = [[-hw, -depth, 'c'], [-hw, 0.9, 'c'], [-hw + 0.3, 0.9, 'c'], [-hw + 0.3, 0, 'c'], [hw - 0.3, 0, 'c'], [hw - 0.3, 0.9, 'c'], [hw, 0.9, 'c'], [hw, -depth, 'c'], [-hw, -depth, 'c']];
      slots = ['Bridge_Concrete', 'Bridge_Barrier', 'Bridge_Barrier', top, 'Bridge_Barrier', 'Bridge_Barrier', 'Bridge_Concrete', 'Bridge_Concrete'];
      tris += sweep(smp, prof, primB, { slots, capture: cap(3) });
      if (wy.kind === 'rail' && want('Rail')) tris += emitTrack(smp.map((p) => ({ ...p })), (x, z, a, b, t) => a.y + (b.y - a.y) * t, 'Rail');
    }
    // piers
    for (let s0 = 12; s0 < Ltot - 6; s0 += 24) {
      // not on a road or the ballast below: try the nominal spot, then 4, 8 and 12 m either way
      const onWay = (s) => { let k = 0; while (k + 1 < smp.length - 1 && smp[k + 1].s < s) k++; const a = smp[k], b = smp[k + 1], t = (s - a.s) / ((b.s - a.s) || 1), x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        for (const [ox, oz] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) { const q = L.maskAt(x + ox, z + oz); if (q === 1 || q === 4) return true; } return false; };
      let s = null; for (const d of [0, 4, -4, 8, -8, 12, -12]) if (s0 + d > 3 && s0 + d < Ltot - 3 && !onWay(s0 + d)) { s = s0 + d; break; }
      if (s === null) { piersSkipped++; continue; } if (s !== s0) piersMoved++;
      let k = 0; while (k + 1 < smp.length - 1 && smp[k + 1].s < s) k++;
      const a = smp[k], b = smp[k + 1], t = (s - a.s) / ((b.s - a.s) || 1), x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = a.y + (b.y - a.y) * t - depth, gy = Ty(x, z);
      if (y - gy < 2.5) continue;
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, tx = dx / l, tz = dz / l, rx = -tz, rz = tx;
      const ht = wy.kind === 'path' ? 0.3 : 0.5, hc = wy.kind === 'path' ? 0.3 : Math.max(0.6, hw * 0.6);
      const { prim: p, mb } = primB('Bridge_Pier', x, z), [cx, cz] = mb.corner, y0 = gy - 1;
      const C = (u, v, yy) => [x + rx * u + tx * v, yy, z + rz * u + tz * v];
      const face = (P4, n, uu) => { const ids = P4.map((q, i) => p.v(q[0], q[1], q[2], n[0], n[1], n[2], (i === 1 || i === 2) ? uu : 0, q[1] - y0)); p.quad(...ids); tris += 2; };
      face([C(-hc, -ht, y0), C(hc, -ht, y0), C(hc, -ht, y), C(-hc, -ht, y)], [-tx, 0, -tz], 2 * hc);
      face([C(-hc, ht, y0), C(hc, ht, y0), C(hc, ht, y), C(-hc, ht, y)], [tx, 0, tz], 2 * hc);
      face([C(-hc, -ht, y0), C(-hc, ht, y0), C(-hc, ht, y), C(-hc, -ht, y)], [-rx, 0, -rz], 2 * ht);
      face([C(hc, -ht, y0), C(hc, ht, y0), C(hc, ht, y), C(hc, -ht, y)], [rx, 0, rz], 2 * ht);
      piers++;
    }
  }
  // rails that are neither at grade, on a bridge, nor in a tunnel (layer != 0 or covered): not exported
  let railOtherKm = 0; for (const r of L.map.rails) if (!r.atGrade && !r.bridge && !r.tunnel) for (let k = 0; k + 1 < r.pts.length; k++) railOtherKm += Math.hypot(r.pts[k + 1][0] - r.pts[k][0], r.pts[k + 1][1] - r.pts[k][1]) / 1000;
  stats.bridges = { ways: ways.length, elevated: ways.filter((w) => w.elevated).length, km: +decksKm.toFixed(2), groundRibbonKm: +ribbonKm.toFixed(2), piers, piersMoved, piersSkippedOverRoad: piersSkipped, maxDeckOverGroundM: +maxH.toFixed(1),
    crossingSamplesUnder4_5m: { before: clear0.n45, after: clear1.n45 }, crossingSamplesUnder2_2m: { before: clear0.n22, after: clear1.n22 }, minUnderClearanceAfterM: +clear1.min.toFixed(2), railsNotExportedKm: +railOtherKm.toFixed(2), tris };
  manifest.overpassViews = overpassViews;
  {
    const F = Float32Array.from(deckTris), buf = Buffer.from(F.buffer);
    fs.writeFileSync(path.join(DIR, 'decks.bin'), buf);
    manifest.decks = { file: 'decks.bin', tris: F.length / 10, bytes: buf.length, sha256: (await import('node:crypto')).createHash('sha256').update(buf).digest('hex').slice(0, 16),
      format: 'Float32 little-endian, 10 per triangle: x0 y0 z0 x1 y1 z1 x2 y2 z2 (GAME metres, absolute) and lift: NaN = elevated deck at the given y; a number = ground-level ribbon draped at terrainY + lift (its mesh is cut on the 2 m ground triangles). Only triangles inside the modelled rectangle. Read by export-terrain (carve) and export-placements (props under low decks).' };
  }
  log('bridges', JSON.stringify(stats.bridges));
  await flush('Bridge');
}
if (want('Rail')) await flush('Rail');

// =====================================================================================================================
// 7. walls, fences, retaining walls, hedges, guard rails, jersey barriers (map.walls; heights mostly untagged)
// =====================================================================================================================
if (want('Wall')) {
  const primWl = primIn('Wall'); let tris = 0; const n = {};
  const MAT = { brick: 'Wall_Brick', stone: 'Wall_Stone', concrete: 'Wall_Concrete', wood: 'Fence_Timber', metal: 'Fence_Metal' };
  for (const w of L.map.walls) {
    if (!w.pts || w.pts.length < 2 || /^(kerb|embankment|cliff)$/.test(w.kind)) continue;
    const ht = w.height > 0 ? w.height : null, closed = !!w.closed && w.pts.length > 2;
    const pts = closed && Math.hypot(w.pts[0][0] - w.pts[w.pts.length - 1][0], w.pts[0][1] - w.pts[w.pts.length - 1][1]) < 0.01 ? w.pts.slice(0, -1) : w.pts;
    let smp = resample(pts, 2, (x, z) => Ty(x, z), closed); if (closed) smp.pop();
    let prof, slots;
    const box = (t, h0, h1, slot) => { prof = [[-t / 2, h0, 'c'], [-t / 2, h1, 'c'], [t / 2, h1, 'c'], [t / 2, h0, 'c']]; slots = [slot, slot, slot]; };
    switch (w.kind) {
      case 'fence': box(0.05, -0.1, ht ?? 1.8, MAT[w.material] && /^Fence/.test(MAT[w.material]) ? MAT[w.material] : 'Fence_Metal'); break;
      case 'wall': box(0.25, -0.3, ht ?? 1.6, MAT[w.material] && /^Wall/.test(MAT[w.material]) ? MAT[w.material] : 'Wall_Masonry'); break;
      case 'hedge': box(0.9, -0.1, ht ?? 1.3, 'Hedge'); break;
      case 'retaining_wall': {
        // as tall as the ground steps across it (terrain 1.5 m either side) + a 0.4 m upstand, from 0.3 m under the low side
        smp = smp.map((p, k) => { const a = smp[Math.max(0, k - 1)], b = smp[Math.min(smp.length - 1, k + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, rx = -dz / l * 1.5, rz = dx / l * 1.5;
          const y1 = Ty(p.x + rx, p.z + rz), y2 = Ty(p.x - rx, p.z - rz); return { ...p, y: Math.min(y1, y2, p.y), hi: Math.max(y1, y2, p.y) }; });
        // top per sample: 0.4 m over the high side there ('u': relative to sample.hi), at least 0.8 m over the low side
        smp.forEach((p) => { p.hi = Math.max(p.hi, p.y + 0.4); });
        if (ht) box(0.35, -0.3, ht, 'Wall_Retaining');
        else { prof = [[-0.175, -0.3, 'c'], [-0.175, 0.4, 'u'], [0.175, 0.4, 'u'], [0.175, -0.3, 'c']]; slots = ['Wall_Retaining', 'Wall_Retaining', 'Wall_Retaining']; }
        break;
      }
      case 'guard_rail':
        box(0.08, 0.45, 0.76, 'GuardRail_Steel'); break;
      case 'jersey_barrier':
        prof = [[-0.3, -0.05, 'c'], [-0.28, 0.08, 'c'], [-0.1, 0.33, 'c'], [-0.075, 0.81, 'c'], [0.075, 0.81, 'c'], [0.1, 0.33, 'c'], [0.28, 0.08, 'c'], [0.3, -0.05, 'c']];
        slots = prof.slice(1).map(() => 'Barrier_Concrete'); break;
      default: box(0.2, -0.2, ht ?? 1.2, 'Wall_Masonry');
    }
    tris += sweep(smp, prof, primWl, { slots, closed });
    if (w.kind === 'guard_rail') for (const p of smp) {   // posts every 2 m (each sample)
      const { prim, mb } = primWl('GuardRail_Post', p.x, p.z), [cx, cz] = mb.corner, y0 = p.y - 0.3, y1 = p.y + 0.76, e = 0.075;
      for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const tx = -nz, tz = nx, A = [p.x + nx * e - tx * e, p.z + nz * e - tz * e], Bq = [p.x + nx * e + tx * e, p.z + nz * e + tz * e];
        prim.quad(prim.v(A[0], y0, A[1], nx, 0, nz, A[0] - cx, 0), prim.v(Bq[0], y0, Bq[1], nx, 0, nz, Bq[0] - cx, 0), prim.v(Bq[0], y1, Bq[1], nx, 0, nz, Bq[0] - cx, 1.06), prim.v(A[0], y1, A[1], nx, 0, nz, A[0] - cx, 1.06)); tris += 2;
      }
    }
    n[w.kind] = (n[w.kind] || 0) + 1;
  }
  stats.walls = { counts: n, tris };
  log('walls', JSON.stringify(stats.walls));

  // ---- tunnel portals. Neither the game nor the data draws where a tunnel starts: the at-grade road just ends at a
  // hillside (the tunnelled way is dropped, 6. below). A PORTAL is a node where a tunnel road (rail) meets the end of a
  // non-tunnel at-grade road (rail), inside the modelled rectangle, once per node: a concrete headwall frame around the
  // opening (two jambs and a lintel, 0.7 m thick), a short cut-and-cover liner behind it (two side walls and a roof
  // slab, 9 m, dark Bldg_Soffit inside) and the way's own surface already runs up to it. APPROXIMATION: the terrain is
  // not cut, so on level ground it reads as a short covered stub; on the slopes the tunnels are bored into it is a
  // portal in the hillside. Slots Wall_Concrete / Bldg_Soffit (both already mapped), layer Wall.
  {
    const pkey = (p) => Math.round(p[0] * 10) + ',' + Math.round(p[1] * 10);
    const ends = { road: new Map(), rail: new Map() };
    for (const r of L.map.roads) if (r.atGrade && !r.tunnel && r.pts.length > 1) for (const q of [r.pts[0], r.pts[r.pts.length - 1]]) ends.road.set(pkey(q), r);
    for (const r of L.map.rails) if (r.atGrade && !r.tunnel && r.pts.length > 1) for (const q of [r.pts[0], r.pts[r.pts.length - 1]]) ends.rail.set(pkey(q), r);
    const seen = new Set(), portals = [];
    const consider = (kind, r) => {
      if (!r.tunnel || r.pts.length < 2) return;
      for (const [i, step] of [[0, 1], [r.pts.length - 1, -1]]) {
        const P = r.pts[i], k = kind + pkey(P); if (seen.has(k) || !ends[kind].has(pkey(P)) || !inRect(RECT, P[0], P[1], 12)) continue;
        let Q = null; for (let j = i + step; j >= 0 && j < r.pts.length; j += step) if (Math.hypot(r.pts[j][0] - P[0], r.pts[j][1] - P[1]) >= 2) { Q = r.pts[j]; break; }
        if (!Q) continue;
        seen.add(k); const l = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        portals.push({ kind, P, d: [(Q[0] - P[0]) / l, (Q[1] - P[1]) / l], w: kind === 'rail' ? 5.5 : Math.max(3.5, r.width || 7), name: r.tunnelName || r.name || '', id: r.id });
      }
    };
    for (const r of L.map.roads) consider('road', r);
    for (const r of L.map.rails) consider('rail', r);
    let ptris = 0;
    for (const po of portals) {
      const [px, pz] = po.P, [tx, tz] = po.d, rx = -tz, rz = tx, H = po.kind === 'rail' ? 6.2 : 5.2, ow = po.w / 2 + 0.6, JAM = 1.6, T = 0.7, LEN = 9, LT = 0.45, TOP = 1.2;
      const y0 = Math.min(Ty(px, pz), Ty(px + rx * (ow + JAM), pz + rz * (ow + JAM)), Ty(px - rx * (ow + JAM), pz - rz * (ow + JAM)), Ty(px + tx * LEN, pz + tz * LEN)) - 0.6, yr = Ty(px, pz) + LIFT.road;
      const { mb } = primWl('Wall_Concrete', px, pz), [cx] = mb.corner;
      // a box [a0,a1] along the tunnel x [b0,b1] across x [c0,c1] up, from P; all faces but the bottom; 'in' faces inward (the liner's inside)
      const box = (slot, a0, a1, b0, b1, c0, c1) => {
        const { prim } = primWl(slot, px, pz), pos = (a, b, c) => [px + tx * a + rx * b, c, pz + tz * a + rz * b];
        const face = (corners, n) => { const ids = corners.map((q) => { const [x, y, z] = pos(...q); return prim.v(x, y, z, n[0], n[1], n[2], x - cx, y); }); prim.quad(...ids); ptris += 2; };
        face([[a0, b0, c0], [a0, b1, c0], [a0, b1, c1], [a0, b0, c1]], [-tx, 0, -tz]);
        face([[a1, b1, c0], [a1, b0, c0], [a1, b0, c1], [a1, b1, c1]], [tx, 0, tz]);
        face([[a0, b1, c0], [a1, b1, c0], [a1, b1, c1], [a0, b1, c1]], [rx, 0, rz]);
        face([[a1, b0, c0], [a0, b0, c0], [a0, b0, c1], [a1, b0, c1]], [-rx, 0, -rz]);
        face([[a0, b0, c1], [a0, b1, c1], [a1, b1, c1], [a1, b0, c1]], [0, 1, 0]);
      };
      box('Wall_Concrete', 0, T, ow, ow + JAM, y0, yr + H + TOP); box('Wall_Concrete', 0, T, -ow - JAM, -ow, y0, yr + H + TOP);   // jambs
      box('Wall_Concrete', 0, T, -ow, ow, yr + H, yr + H + TOP);                                                                   // lintel
      box('Bldg_Soffit', T, LEN, ow - LT, ow, y0, yr + H); box('Bldg_Soffit', T, LEN, -ow, -ow + LT, y0, yr + H);                  // liner walls
      box('Bldg_Soffit', T, LEN, -ow, ow, yr + H, yr + H + LT);                                                                     // liner roof
    }
    stats.portals = { count: portals.length, road: portals.filter((q) => q.kind === 'road').length, rail: portals.filter((q) => q.kind === 'rail').length, tris: ptris, list: portals.map((q) => ({ kind: q.kind, id: q.id, name: q.name, x: +q.P[0].toFixed(1), z: +q.P[1].toFixed(1) })) };
    log('tunnel portals', JSON.stringify({ ...stats.portals, list: undefined }));
  }
  await flush('Wall');
}

// =====================================================================================================================
// 8. water: rivers at waterY, ponds at their own level (as the game: max(waterY, level)), clipped to the cells
// =====================================================================================================================
if (want('Water')) {
  let tris = 0;
  for (const w of L.map.water) {
    if (!w.outer || w.outer.length < 3) continue;
    const y = w.river === false ? Math.max(WATER_Y, w.level) : WATER_Y, slot = w.river ? 'Water_River' : 'Water_Pond';
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of w.outer) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let ix = 0; ix < CG.nx; ix++) for (let iz = 0; iz < CG.nz; iz++) {
      const [cx, cz] = cornerOf(ix, iz); if (cx > x1 || cx + CG.size < x0 || cz > z1 || cz + CG.size < z0) continue;
      // (clipped to the cell AND the modelled rectangle: water triangles are large, a centroid test is not enough)
      const rx0 = Math.max(cx, RECT.minX), rz0 = Math.max(cz, RECT.minZ), rx1 = Math.min(cx + CG.size, RECT.maxX), rz1 = Math.min(cz + CG.size, RECT.maxZ); if (rx0 >= rx1 || rz0 >= rz1) continue;
      for (const poly of clipRect(w.outer, w.inner || [], rx0, rz0, rx1, rz1)) {
        const { pts, tris: T } = triangulate(poly.outer, poly.holes), p = mbFor('Water', cx + 1, cz + 1).prim(slot);
        const ids = pts.map(([x, z]) => p.v(x, y, z, 0, 1, 0, x - cx, z - cz));
        for (const [a, b, c] of T) { p.tri(ids[a], ids[b], ids[c]); tris++; }
      }
    }
  }
  stats.water = { tris };
  await flush('Water');
}

// =====================================================================================================================
// manifest, building table, re-check of every file
// =====================================================================================================================
const FP1 = fingerprint();
const changed = Object.keys(FP0).filter((k) => JSON.stringify(FP0[k]) !== JSON.stringify(FP1[k]));
if (changed.length) console.warn('!!! input files changed during the export (another workflow rebuilt them): ' + changed.join(', ') + ' -- run again');
const slotsUsed = [...new Set(manifest.files.flatMap((f) => f.slots))].sort();
// the task's example names for the same slots (the UE script may use either: /Game/GrammarStreets/Materials/MI_<slot>)
const ALIAS = { Road_Asphalt: 'M_Road_Asphalt', Road_Concrete: 'M_Road_Concrete', Walk_Concrete: 'M_Footpath_Concrete', Walk_Pavers: 'M_Footpath_Pavers', Kerb_Concrete: 'M_Kerb_Concrete', Kerb_Channel: 'M_Kerb_Concrete',
  Kerb_Edge: 'M_Kerb_Concrete', Paint_White: 'M_Paint_White', Paint_Red: 'M_Paint_Red', Bldg_Sandstone_Wall: 'M_Wall_Sandstone', Bldg_Brick_Wall: 'M_Wall_Brick', Bldg_Render_Wall: 'M_Wall_Render', Bldg_Concrete_Wall: 'M_Wall_Concrete',
  Bldg_Curtain_Glass: 'M_Glass_Curtain', Roof_Metal: 'M_Roof_Metal', Roof_Tile: 'M_Roof_Tile', Roof_Flat: 'M_Roof_Concrete', Water_River: 'M_Water', Water_Pond: 'M_Water' };
Object.assign(manifest, {
  generator: 'tools/unreal/export-meshes.mjs', when: new Date().toISOString(), source: D.source, inputs: FP1, inputsChangedDuringExport: changed,
  frame: 'glTF 2.0 own convention = game frame: metres, +X east, +Y up, +Z south, right-handed, CCW front faces. Vertices x,z RELATIVE TO corner.game; y absolute (m above sea level). UE importer converts; place the actor at corner.ue (cm), rotation 0, scale 1.',
  uv: { UV0: 'metres (ground: east/south of the cell corner; walls: U along the wall from the ring start, V up from the floor datum; sweeps: U along the line rebased every 64 m, V across the profile). Needs full-precision UVs in UE.',
    UV1: 'Bldg / Glass / Landmark only: (ground-floor height f0, floor pitch) in metres, constant per building, for a facade material that draws floors: floor k starts at V = f0 + (k-1)*pitch. Not a lightmap UV (Lumen; let UE generate one in a new channel if baking).',
    COLOR_0: 'Bldg / Glass / Landmark only: linear RGB tint of the wall (or roof) per building, A = per-building random 0..1 for variation.' },
  import: { combineMeshes: false, bakeMeshes: true, uvPrecision: 'full', normals: 'import (do not recompute)', tangents: 'MikkTSpace in UE', collisionDefault: 'see each file: complex_as_simple / none; no UCX proxies are exported' },
  cellGrid: CG, slots: slotsUsed, slotAlias: ALIAS, stats,
  modelledRect: { game: RECT, ue: rectUE(RECT), rule: 'lib/modelled.mjs: non-building triangles kept when their centroid is inside; buildings wholly inside are kept whole, those crossing the edge are CUT at it (cut face closed by a wall; roof planes from the whole footprint), those wholly outside (or a sliver under 2 m2) are dropped', buildingsDropped: outsideRect.buildings, buildingsClipped: outsideRect.clipped, clippedPieces: outsideRect.pieces },
  attribution: attributionText(L.map),
});
// every file's extent against the rectangle (a triangle whose centroid is inside can reach out by part of its size)
{
  let worst = 0, worstFile = '';
  for (const f of manifest.files) { const c = f.corner.game, b = f.boundsLocal; const o = Math.max(RECT.minX - (c[0] + b.min[0]), (c[0] + b.max[0]) - RECT.maxX, RECT.minZ - (c[2] + b.min[2]), (c[2] + b.max[2]) - RECT.maxZ, 0); if (o > worst) { worst = o; worstFile = f.file; } }
  manifest.modelledRect.maxOvershootM = +worst.toFixed(2); manifest.modelledRect.maxOvershootFile = worstFile;
  const byLayer = {}; for (const f of manifest.files) { const c = f.corner.game, b = f.boundsLocal; const o = Math.max(RECT.minX - (c[0] + b.min[0]), (c[0] + b.max[0]) - RECT.maxX, RECT.minZ - (c[2] + b.min[2]), (c[2] + b.max[2]) - RECT.maxZ, 0); byLayer[f.layer] = Math.max(byLayer[f.layer] || 0, +o.toFixed(2)); }
  manifest.modelledRect.maxOvershootByLayerM = byLayer;
  log('modelled rectangle', JSON.stringify(RECT), 'buildings dropped', outsideRect.buildings, 'max file overshoot', worst.toFixed(2), 'm', worstFile, JSON.stringify(manifest.modelledRect.maxOvershootByLayerM));
}
// (a filtered run writes manifest.partial.json, so it never replaces the full manifest the UE script reads)
fs.writeFileSync(path.join(DIR, onlyCells || onlyLayers ? 'manifest.partial.json' : 'manifest.json'), JSON.stringify(manifest, null, 1));
if (buildingRows.length) fs.writeFileSync(path.join(DIR, 'buildings.json'), JSON.stringify(buildingRows));
// a full run owns the folder: GLBs of cells / landmarks that no longer exist (data changed, or now outside the
// modelled rectangle) are removed, so a zip of out/ never carries stale meshes
if (!onlyCells && !onlyLayers) { const keep = new Set(manifest.files.map((f) => f.file)); let n = 0; for (const f of fs.readdirSync(DIR)) if (f.endsWith('.glb') && !keep.has(f)) { fs.rmSync(path.join(DIR, f)); n++; } if (n) log('removed', n, 'stale GLB files'); }
// re-open every file: names, attributes, winding
let back = 0, errs = 0;
for (const f of manifest.files) {
  const r = await checkGLB(path.join(DIR, f.file), f.name, { color: /^(Bldg|Glass|Landmark)$/.test(f.layer), uv1: /^(Bldg|Glass|Landmark)$/.test(f.layer) });
  back += r.backFacing; if (r.errs.length) { errs++; console.error(f.file, r.errs); }
}
log('done', manifest.files.length, 'files', (manifest.files.reduce((s, f) => s + f.bytes, 0) / 1e6).toFixed(1), 'MB,', manifest.files.reduce((s, f) => s + f.tris, 0), 'tris; re-check: files with errors', errs, 'back-facing tris', back);
