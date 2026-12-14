// The Brisbane world (level src/data/brisbane): the terrain, the roads, footpaths and kerbs draped on it, the river,
// the buildings, the trees, the rail and the edges of the map. Everything is built from the files tools/brisbane
// writes, in the repo's own materials (src/materials: asphalt, brushed-concrete footpaths, kerbs, brick, sandstone,
// concrete, stucco, painted weatherboard, glass), all mapped in world space, so the hills need no UVs.
//
// Terrain: 128 m chunks of the 2 m height field, drawn at 2 m near the camera and 8 m beyond NEAR, each quad in the
// material of the ground cover under it (paving, lawn, gravel, ...), with skirts so the two resolutions never gap.
//
// Phase 2 integration, in this order (each later one reads what the earlier ones made):
//   G.streetData   streetdata.js: kerb runs, corners, junctions, crossings, fronts (pure data)
//   street         furniture.js: lamps, signals, signs, ironwork, furniture, markings and wear; publishes G.street
//   buildings      buildings.js: kit facades per cell (own LOD), flat stand-ins, towers; publishes G.buildings
// Shading: level.rfShading (data/brisbane) turns on the ground field and any-angle walls at materials' create, and
// level.streetField the street field, so kerbs, gutters, slabs and wear follow the slopes.
// Lights: each adapter registers its own in lightState.with('street' | 'signal' | 'buildings', fn, { grid: true }).
// LOD: surfaces and rails are split here per 256 m cell as 'ground' (always drawn, culled per cell); trees as 'detail'
// within the cell's range with an 8-triangle 'far' stand-in beyond; terrain beyond NEAR draws 512 m blocks; the street
// adapter tracks its own meshes; the buildings adapter switches its own (do not split its group).
import * as THREE from 'three';
import { makeFoliage } from '../props/atlas.js';
import { makeTree } from '../props/tree.js';
import { followSun } from '../sunshadow.js';
import { makeRng } from '../../core/util.js';
import { makeMinimap } from './minimap.js';
import { makeStreetData } from './streetdata.js';
import { applyGameFixes } from './gamefix.js';
import { buildBrisbaneStreet } from './furniture.js';
import { buildBrisbaneBuildings } from './buildings.js';
import { makeCrowdLayout, makeCrowdPool } from './crowd.js';
import { makeTiles3d } from './tiles3d.js';
import { buildMall } from './mall.js';
import { buildParkland } from './parkland.js';
import { buildVicPark } from './vicpark.js';
import { buildKGSquare } from './kgsquare.js';
import { buildStoryBridge } from './storybridge.js';
import { buildSouthBank } from './southbank.js';
import { buildNBBridge } from './nbbridge.js';
import { buildKurilpa } from './kurilpa.js';
import { buildKPBridge } from './kpbridge.js';
import { buildGoodwill } from './goodwill.js';
import { buildJollyBridge } from './jollybridge.js';
import { buildVictoria } from './victoria.js';
import { buildRiversideExpy, rampEndZones } from './rexpy.js';
import { buildGoBetween } from './gobetween.js';
import { buildQWharf } from './qwharf.js';
import { buildRomaSt } from './romast.js';
import { buildFishLane } from './fishlane.js';
import { buildBotanic } from './botanic.js';
import { buildKPCliffs } from './kpcliffs.js';
import { buildRiverside } from './riverside.js';
import { inShrine } from './landmarks/ids.js';

const CHUNK = 128, NEAR = 360, HYST = 30;

export async function create(G) {
  const L = G.level, F = L.field, Ty = L.terrainY, coverAt = L.coverAt;
  const group = new THREE.Group(); group.name = 'brisbane'; G.scene.add(group);
  const rng = G.rng.fork('brisbane');
  const updaters = [], ms = {};
  let lap = performance.now();
  const timed = (k) => { const t = performance.now(); ms[k] = Math.round(t - lap); lap = t; };
  const own = (m, props) => { const c = m.clone(); Object.assign(c, props); return c; };

  // ---- terrain -----------------------------------------------------------------------------------------
  // cover: 0 paving, 1 grass, 2 river bed, 3 ballast, 4 sand, 5 woodland floor
  // (paving in the footpaths' concrete: the alley concrete read as sandy dirt in the forecourts and frontages)
  const coverMats = [G.mats.get('sidewalk_concrete'), G.mats.get('grass_lawn'), G.mats.get('dirt'), G.mats.get('gravel'), G.mats.get('dirt'), G.mats.get('grass_shade')];
  // per 2 m field cell: does any surface (road, footpath, path, ballast) touch it (1 m samples)
  const FC = L.groundField.data, CWc = F.nx - 1, CHc = F.nz - 1, cellMask = new Uint8Array(CWc * CHc);
  for (let j = 0; j < CHc; j++) for (let i = 0; i < CWc; i++) {
    const x = F.x0 + i * F.cell, z = F.z0 + j * F.cell;
    cellMask[j * CWc + i] = L.maskAt(x + 0.5, z + 0.5) || L.maskAt(x + 1.5, z + 0.5) || L.maskAt(x + 0.5, z + 1.5) || L.maskAt(x + 1.5, z + 1.5) ? 1 : 0;
  }
  function coarseY(x, z, step) {
    const i = Math.round((x - F.x0) / F.cell), j = Math.round((z - F.z0) / F.cell); let any = false, mn = Infinity;
    for (let cj = Math.max(0, j - step); cj < Math.min(CHc, j + step) && !any; cj++) for (let ci = Math.max(0, i - step); ci < Math.min(CWc, i + step); ci++) if (cellMask[cj * CWc + ci]) { any = true; break; }
    if (!any) return Ty(x, z);
    for (let nj = Math.max(0, j - step); nj <= Math.min(F.nz - 1, j + step); nj++) for (let ni = Math.max(0, i - step); ni <= Math.min(F.nx - 1, i + step); ni++) mn = Math.min(mn, FC[nj * F.nx + ni]);
    return Math.min(Ty(x, z), mn) - 0.3;
  }
  const nCx = Math.ceil(((F.nx - 1) * F.cell) / CHUNK), nCz = Math.ceil(((F.nz - 1) * F.cell) / CHUNK);
  function chunkGeo(ci, cj, step, span = CHUNK) {
    const s = F.cell * step, x0 = F.x0 + ci * span, z0 = F.z0 + cj * span;
    const n = Math.min(Math.round(span / s), Math.round((F.x0 + (F.nx - 1) * F.cell - x0) / s)), m = Math.min(Math.round(span / s), Math.round((F.z0 + (F.nz - 1) * F.cell - z0) / s));
    if (n <= 0 || m <= 0) return null;
    const pos = [], nor = [], idx = coverMats.map(() => []);
    const h = (x, z) => Ty(x, z);
    const vert = (x, z, y) => { const e = s; const nx = h(x - e, z) - h(x + e, z), nz = h(x, z - e) - h(x, z + e), l = Math.hypot(nx, 2 * e, nz); pos.push(x, y, z); nor.push(nx / l, 2 * e / l, nz / l); return pos.length / 3 - 1; };
    // (under a road, footpath or path the ground is sunk out of sight: the surfaces' big flat pieces would otherwise
    // let the curved ground show through them). The coarse (8 m) chunks span four field cells a quad, so a sag of the
    // field between their vertices put the chord above the 2 m draped surfaces (3.1% of the surfaces' area, up to
    // 20 m by the river banks): there a vertex near any surface goes to the lowest field node of the quads round it,
    // less 0.3 m, so every quad lies under the field it covers (measured: 0 of 1.6 M masked metres poke through).
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
      const x = x0 + i * s, z = z0 + j * s;
      vert(x, z, step === 1 ? h(x, z) - (L.maskAt(x, z) ? 0.45 : 0) : coarseY(x, z, step));
    }
    const V = (i, j) => j * (n + 1) + i;
    const cov = (i, j) => coverAt(x0 + (i + 0.5) * s, z0 + (j + 0.5) * s);
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      let c = cov(i, j); const a = V(i, j), b = V(i + 1, j), cc = V(i + 1, j + 1), d = V(i, j + 1);
      if (c === 1 || c === 5) { // steep natural ground (river banks, cliffs): bare rock/gravel, a shaded band before it, not sunlit lawn
        const ya = pos[a * 3 + 1], yb = pos[b * 3 + 1], yc = pos[cc * 3 + 1], yd = pos[d * 3 + 1];
        const sl = Math.hypot(yb + yc - ya - yd, yd + yc - ya - yb) / (2 * s);
        if (sl > 1.0) c = 3; else if (sl > 0.65 && c === 1) c = 5;
      }
      if ((i + j) & 1) idx[c].push(a, d, b, b, d, cc); else idx[c].push(a, d, cc, a, cc, b);
    }
    // skirts: each edge hangs a strip 3 m down (in the cover of the quad above it)
    const skirt = (ia, ja, ib, jb, qi, qj, flip) => {
      const a = V(ia, ja), b = V(ib, jb);
      const a2 = vert(pos[a * 3], pos[a * 3 + 2], pos[a * 3 + 1] - 3), b2 = vert(pos[b * 3], pos[b * 3 + 2], pos[b * 3 + 1] - 3);
      const c = cov(qi, qj); if (flip) idx[c].push(a, b, b2, a, b2, a2); else idx[c].push(a, b2, b, a, a2, b2);
    };
    for (let i = 0; i < n; i++) { skirt(i, 0, i + 1, 0, i, 0, false); skirt(i, m, i + 1, m, i, m - 1, true); }
    for (let j = 0; j < m; j++) { skirt(0, j, 0, j + 1, 0, j, true); skirt(n, j, n, j + 1, n - 1, j, false); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const all = []; let start = 0;
    idx.forEach((list, k) => { if (!list.length) return; for (const v of list) all.push(v); g.addGroup(start, list.length, k); start += list.length; });
    g.setIndex(all); g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
  const chunks = [];
  for (let cj = 0; cj < nCz; cj++) for (let ci = 0; ci < nCx; ci++) {
    const lo = chunkGeo(ci, cj, 4); if (!lo) continue;
    const mesh = new THREE.Mesh(lo, coverMats); mesh.receiveShadow = true; mesh.castShadow = false; mesh.name = `terrain_${ci}_${cj}`;
    group.add(mesh);
    chunks.push({ ci, cj, mesh, lo, hi: null, cx: F.x0 + (ci + 0.5) * CHUNK, cz: F.z0 + (cj + 0.5) * CHUNK, near: false });
  }
  // Far blocks: 4 x 4 chunks (512 m) as one coarse mesh, drawn instead of its 16 chunks while none of them is near:
  // the terrain's draw calls were a third of a street view's (16 chunks x up to 6 cover materials each). Same 8 m
  // vertices as the chunks' coarse meshes, so nothing moves at the switch.
  const BLK = 4, blocks = new Map();
  for (const c of chunks) { const k = Math.floor(c.ci / BLK) + ',' + Math.floor(c.cj / BLK); let b = blocks.get(k); if (!b) blocks.set(k, (b = { bi: Math.floor(c.ci / BLK), bj: Math.floor(c.cj / BLK), list: [], mesh: null, on: null })); b.list.push(c); }
  for (const b of blocks.values()) {
    const g = chunkGeo(b.bi, b.bj, 4, CHUNK * BLK); if (!g) continue;
    b.mesh = new THREE.Mesh(g, coverMats); b.mesh.receiveShadow = true; b.mesh.castShadow = false; b.mesh.name = `terrain_block_${b.bi}_${b.bj}`; b.mesh.visible = false;
    group.add(b.mesh);
  }
  // near chunks are built at full resolution on first approach (a few per frame), and swapped by distance
  let hiBudget = 0;
  function updateTerrain() {
    // (one chunk a frame, more only within 3 ms: three at once cost up to 16 ms a frame driving into new ground)
    const cam = G.camera.position, t0 = performance.now(); hiBudget = 1;
    for (const c of chunks) {
      const d = Math.max(Math.abs(cam.x - c.cx), Math.abs(cam.z - c.cz)) - CHUNK / 2;
      const want = c.near ? d < NEAR + HYST : d < NEAR;
      if (want && !c.hi && (hiBudget-- > 0 || performance.now() - t0 < 3)) c.hi = chunkGeo(c.ci, c.cj, 1);
      const near = want && !!c.hi;
      if (near !== c.near) { c.near = near; c.mesh.geometry = near ? c.hi : c.lo; }
    }
    for (const b of blocks.values()) {
      const on = !!b.mesh && !b.list.some((c) => c.near || c.mesh.geometry === c.hi);
      if (on === b.on) continue;
      b.on = on; if (b.mesh) b.mesh.visible = on; for (const c of b.list) c.mesh.visible = !on;
    }
  }
  // build the chunks round the start now, so the first frame is not coarse
  for (let k = 0; k < 40; k++) { const before = chunks.filter((c) => c.hi).length; updateTerrain(); if (chunks.filter((c) => c.hi).length === before) break; }
  updaters.push(updateTerrain);

  // ---- roads, footpaths, paths, ballast, kerbs ------------------------------------------------------------
  const lift = { road: 0.02, walk: 0.17, path: 0.05, ballast: 0.06 };
  const off = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
  const surfMats = {
    road: own(G.mats.get('asphalt_sun'), off), walk: own(G.mats.get('sidewalk_concrete'), off), path: own(G.mats.get('alley_concrete'), off),
    ballast: own(G.mats.get('gravel'), off), kerb: own(G.mats.get('curb'), { side: THREE.DoubleSide }),
  };
  const TILE = 256;
  const gnorm = (x, z) => { const e = 1.5, nx = Ty(x - e, z) - Ty(x + e, z), nz = Ty(x, z - e) - Ty(x, z + e), l = Math.hypot(nx, 2 * e, nz); return [nx / l, 2 * e / l, nz / l]; };
  // The surfaces (level L.surfaces, surfaces.bin v2) come in 64 m tiles of welded, indexed vertices: they are merged
  // into one indexed mesh per kind and 256 m tile (the LOD cell), straight into typed arrays (1.6 M triangles and
  // 0.38 M kerb edges: JS arrays would cost hundreds of MB on the way). Every vertex is draped at terrainY + lift.
  const surfMeshes = [];
  const meshOf = (kind, pos, nor, index) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (index) g.setIndex(new THREE.BufferAttribute(index, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    const m = new THREE.Mesh(g, surfMats[kind]); m.receiveShadow = true; m.name = 'surface_' + kind; m.renderOrder = kind === 'kerb' ? 0 : -1; surfMeshes.push(m); return m;
  };
  {
    const S = L.surfaces, PER = TILE / S.tile;
    for (const kind of ['road', 'walk', 'path', 'ballast', 'kerb']) {
      const groups = new Map();
      for (const t of S.tiles[kind] || []) { const k = Math.floor(t.tx / PER) + ',' + Math.floor(t.tz / PER); (groups.get(k) || groups.set(k, []).get(k)).push(t); }
      for (const rows of groups.values()) {
        if (kind !== 'kerb') {
          const up = lift[kind], nv = rows.reduce((s, t) => s + t.xz.length / 2, 0), ni = rows.reduce((s, t) => s + t.idx.length, 0);
          const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
          let v = 0, w = 0;
          for (const { xz, idx } of rows) {
            const base = v;
            for (let k = 0; k < xz.length; k += 2, v++) { const x = xz[k], z = xz[k + 1], nn = gnorm(x, z); pos[v * 3] = x; pos[v * 3 + 1] = Ty(x, z) + up; pos[v * 3 + 2] = z; nor[v * 3] = nn[0]; nor[v * 3 + 1] = nn[1]; nor[v * 3 + 2] = nn[2]; }
            for (let k = 0; k < idx.length; k++) index[w++] = base + idx[k];   // (already wound front face up)
          }
          meshOf(kind, pos, nor, index);
        } else {
          // each edge P0 -> P1 a face from 0.45 m under the ground to the footpath's top, facing (dz, -dx): the road
          const ne = rows.reduce((s, t) => s + t.idx.length / 2, 0), nv = ne * 4;
          const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), index = nv > 65535 ? new Uint32Array(ne * 6) : new Uint16Array(ne * 6);
          let v = 0, w = 0;
          for (const { xz, idx } of rows) for (let k = 0; k + 1 < idx.length; k += 2) {
            const x0 = xz[idx[k] * 2], z0 = xz[idx[k] * 2 + 1], x1 = xz[idx[k + 1] * 2], z1 = xz[idx[k + 1] * 2 + 1];
            const h0 = Ty(x0, z0), h1 = Ty(x1, z1), dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, nx = dz / l, nz = -dx / l;
            pos.set([x0, h0 - 0.45, z0, x1, h1 - 0.45, z1, x1, h1 + lift.walk, z1, x0, h0 + lift.walk, z0], v * 3);
            for (let c = v; c < v + 4; c++) { nor[c * 3] = nx; nor[c * 3 + 2] = nz; }
            index[w++] = v; index[w++] = v + 1; index[w++] = v + 2; index[w++] = v; index[w++] = v + 2; index[w++] = v + 3;
            v += 4;
          }
          meshOf(kind, pos, nor, index);
        }
      }
    }
  }
  // (each mesh lies in one 256 m LOD cell: tag it there as ground, always drawn, so later cell-aware code finds it)
  // The kerb faces only while their cell is near (0.34-0.6 M triangles and a mesh a cell in every view; the 17 cm step
  // is under a pixel from 150 m past a cell's edge). (fix round 1)
  for (const m of surfMeshes) { group.add(m); const c = m.geometry.boundingBox.getCenter(new THREE.Vector3()); G.lod?.track(m, G.lod.cellAt(c.x, c.z), m.name === 'surface_kerb' ? 'detail' : 'ground'); }
  timed('surfaces');

  // ---- rails: two steel bars per track on the ballast ------------------------------------------------------
  {
    const pos = [], nor = [];
    const bar = (ax, az, bx, bz) => {
      const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, px = -dz / l * 0.04, pz = dx / l * 0.04, ha = Ty(ax, az) + lift.ballast + 0.16, hb = Ty(bx, bz) + lift.ballast + 0.16;
      pos.push(ax - px, ha, az - pz, bx - px, hb, bz - pz, bx + px, hb, bz + pz, ax - px, ha, az - pz, bx + px, hb, bz + pz, ax + px, ha, az + pz);
      for (let k = 0; k < 6; k++) nor.push(0, 1, 0);
    };
    for (const r of L.map.rails) if (r.atGrade) for (let k = 0; k + 1 < r.pts.length; k++) {
      const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(l / 6)), ox = -dz / (l || 1) * 0.72, oz = dx / (l || 1) * 0.72;
      for (let q = 0; q < n; q++) {
        const x0 = ax + dx * q / n, z0 = az + dz * q / n, x1 = ax + dx * (q + 1) / n, z1 = az + dz * (q + 1) / n;
        bar(x0 + ox, z0 + oz, x1 + ox, z1 + oz); bar(x0 - ox, z0 - oz, x1 - ox, z1 - oz);
      }
    }
    if (pos.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      const m = new THREE.Mesh(g, G.mats.get('metal_galvanized')); m.name = 'rails'; m.receiveShadow = true;
      const rails = new THREE.Group(); rails.name = 'bne_rails'; rails.add(m); group.add(rails);
      G.lod?.splitGroup(rails, () => 'ground');
    }
  }

  // ---- the river -------------------------------------------------------------------------------------------
  {
    // the river at waterY; a pond at its own level (the ground under it is dug to that level - 1.5 by build-map)
    const shapes = new Map();
    for (const w of L.map.water) {
      if (w.outer.length < 3) continue;
      const wy = w.river === false ? Math.max(L.waterY, w.level) : L.waterY;
      // visual plane only: a pond on sloped lawn must not hover above its bank (collision wall keeps wy)
      let vy = wy;
      if (w.river === false) { let mn = Infinity; for (const [x, z] of w.outer) mn = Math.min(mn, Ty(x, z)); if (Number.isFinite(mn)) vy = Math.min(wy, Math.max(mn + 0.15, wy - 1.2)); }
      const sh = new THREE.Shape(w.outer.map(([x, z]) => new THREE.Vector2(x, -z)));
      for (const h of w.inner) if (h.length > 2) sh.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
      (shapes.get(vy) || shapes.set(vy, []).get(vy)).push(sh);
      // a low wall along the bank keeps everyone out of the water (its outward side is the land)
      const area = w.outer.reduce((s, p, k) => { const q = w.outer[(k + 1) % w.outer.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
      for (let k = 0; k < w.outer.length; k++) {
        const a = w.outer[k], b = w.outer[(k + 1) % w.outer.length];
        if (Math.max(Math.abs(a[0]), Math.abs(b[0])) > 4000) continue;
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, s = area > 0 ? 1 : -1;
        const top = Math.max(wy, Ty(a[0], a[1]), Ty(b[0], b[1])) + 1.4;
        G.collision.addWall({ ax: a[0], az: a[1], bx: b[0], bz: b[1], nx: s * dz / l, nz: -s * dx / l, y0: wy - 10, y1: top, tag: 'barrier' });
      }
    }
    const wm = new THREE.MeshPhysicalMaterial({ color: 0x3b4a36, roughness: 0.07, metalness: 0, envMapIntensity: 1.0, clearcoat: 0.3 });
    for (const [wy, list] of shapes) {
      const g = new THREE.ShapeGeometry(list); g.rotateX(-Math.PI / 2); g.translate(0, wy, 0);
      const m = new THREE.Mesh(g, wm); m.name = 'river'; m.receiveShadow = true; group.add(m);
    }
  }

  timed('terrain+rails+river');

  // ---- street data, street furniture, buildings (Phase 2 adapters) ----------------------------------------------
  // G.street, G.buildings and G.props are published here, inside brisbane's create: fx (a later module) reads them
  // once at its own create.
  const SD = G.streetData || (G.streetData = makeStreetData(G));
  timed('streetData');
  applyGameFixes(G, L, SD);   // gamefix.js: trees out of the lanes (before the furniture's tree pits), the AI lane graph
  parkCars(G, L, SD);
  // the crowd (ahead of Phase 5): level.peds for game/peds.js, laid along the measured footpaths, and a pool that
  // follows the camera (crowd.js); ?peds=0 none
  let crowdPool = null;
  if (G.params?.peds !== '0') {
    const layout = makeCrowdLayout(L, SD, L.places);
    L.peds = layout; crowdPool = makeCrowdPool(G, layout); crowdPool.layout = layout.stats; updaters.push(() => crowdPool.update());
  }
  timed('crowd');
  try { L.rampZones = rampEndZones(L); } catch (err) { L.rampZones = []; }   // L80: ramp touchdown keep-clear for the street furniture
  const street = buildBrisbaneStreet(G, L, SD);   // (lights inside lightState.with('signal' | 'street'), grid)
  for (const g of street.groups) { group.add(g); followSun(G, g); }   // (already LOD-tracked: not split again)
  G.street = street.publish;
  updaters.push((dt) => street.publish.update(dt));
  timed('street');
  const bres = buildBrisbaneBuildings(G, L, SD);   // (own LOD and followSun; lights inside lightState.with('buildings'))
  group.add(bres.group);
  G.buildings = bres.publish;
  updaters.push((dt) => bres.update(dt));
  timed('buildings');
  // no props module on this level: an empty group (render/planar.js reads G.props.group) and no vents of its own
  const propsGroup = new THREE.Group(); propsGroup.name = 'bne_props'; group.add(propsGroup);
  G.props = { group: propsGroup, steamVents: [] };

  // Riverside Expressway viaduct (drivable): rexpy.js. Built before the trees so they can keep clear of its decks (rexpy.stats.keepOut)
  let rexpy = null;
  try { rexpy = buildRiversideExpy(G, L, group); } catch (err) { console.warn('[bne rexpy] ' + (err && err.stack || err)); }
  timed('rexpy');
  // ---- trees: the repo's street tree, grown green (Brisbane's are evergreen), instanced over the map ---------------
  {
    const foliage = makeFoliage(G, rng.fork('foliage'), 'summer');
    const variants = [];
    for (let i = 0; i < 5; i++) {
      const P = makeTree(rng.fork('tree' + i), foliage, { leafy: 0.97, trunk: rng.range(2.6, 3.6) });
      const byMat = new Map(); for (const p of P.list) (byMat.get(p.mat) || byMat.set(p.mat, []).get(p.mat)).push(p.geo);
      const parts = [];
      for (const [mk, geos] of byMat) {
        const merged = mergeGeos(geos); if (!merged) continue;
        parts.push({ geo: merged, mat: mk === '@foliage' ? foliage.mat : G.mats.get(mk) });
      }
      variants.push(parts);
    }
    const lists = variants.map(() => []);
    const tm = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
    for (const [x, z, h] of L.map.trees) {
      if (inShrine(x, z)) continue;   // the Shrine of Remembrance's terrace (landmarks/heroes.js)
      const k = Math.floor(rng() * variants.length), s = h > 3 ? Math.min(2.6, Math.max(0.8, h / 8)) : rng.range(1.0, 1.9);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI * 2); sv.set(s, s * rng.range(0.9, 1.15), s); pv.set(x, Ty(x, z) - 0.1, z);
      if (rexpy?.stats.keepOut?.(x, z, 5.2 * s, Ty(x, z) + 2 * s, Ty(x, z) + 9.8 * s)) { (rexpy.stats.treesCut ||= []).push([x, z]); continue; }   // L76: a crown through a Rex / ramp deck (after all the rng draws, so no other tree changes)
      lists[k].push(tm.compose(pv, q, sv).clone());
      G.collision.addCircle({ x, z, r: 0.28 * s, y0: Ty(x, z) - 1, y1: Ty(x, z) + 4 * s, tag: 'tree' });
    }
    const trees = new THREE.Group(); trees.name = 'bne_trees'; group.add(trees);
    variants.forEach((parts, k) => {
      const ml = lists[k]; if (!ml.length) return;
      for (const { geo, mat } of parts) {
        const im = new THREE.InstancedMesh(geo, mat, ml.length); ml.forEach((m, i) => im.setMatrixAt(i, m));
        im.castShadow = true; im.receiveShadow = true; im.name = 'trees'; im.computeBoundingSphere(); trees.add(im);
      }
    });
    // Far stand-in: about 1200 triangles a tree is 7 M for the map's 5969, and 5 variants x 2 parts per cell was
    // ~600 draw calls looking down George St. Within the cell's range the full tree; beyond it three crossed cards of
    // the dense crown tile and a flat one on top (8 triangles), sized to the variants' mean crown, the same
    // instance matrices, and the same foliage material, so the switch is a change of detail, not of colour.
    const far = new THREE.Group(); far.name = 'bne_trees_far'; group.add(far);
    {
      const box = new THREE.Box3(), crown = new THREE.Box3();
      for (const parts of variants) for (const { geo, mat } of parts) if (mat === foliage.mat) { geo.computeBoundingBox(); box.copy(geo.boundingBox); crown.isEmpty() ? crown.copy(box) : crown.union(box); }
      const w = Math.max(crown.max.x - crown.min.x, crown.max.z - crown.min.z) * 0.85, h = (crown.max.y - crown.min.y) * 0.95, y0 = crown.min.y + (crown.max.y - crown.min.y) * 0.03;
      const geos = [0, 1, 2].map((a) => { const g = foliage.card(3, w, h).toNonIndexed(); g.rotateY(a * Math.PI / 3); g.translate(0, y0, 0); return g; });
      const top = foliage.card(3, w * 0.8, w * 0.8).toNonIndexed(); top.translate(0, -w * 0.4, 0); top.rotateX(-Math.PI / 2); top.translate(0, y0 + h * 0.62, 0); geos.push(top);
      const g = mergeGeos(geos.map((q) => { q.deleteAttribute('normal'); return q; }));
      // the crown's outward direction as the shading normal and a mid-grey occlusion colour, as the full tree's cards
      const P = g.attributes.position, nor = new Float32Array(P.count * 3), col = new Float32Array(P.count * 3), cy = y0 + h / 2;
      for (let i = 0; i < P.count; i++) { const v = new THREE.Vector3(P.getX(i), (P.getY(i) - cy) * 0.6 + h * 0.25, P.getZ(i)).normalize(); nor.set([v.x, v.y, v.z], i * 3); const c = 0.55 + 0.35 * Math.max(0, (P.getY(i) - y0) / h); col.set([c, c, c], i * 3); }
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const all = lists.flat(), im = new THREE.InstancedMesh(g, foliage.mat, all.length);
      all.forEach((m, i) => im.setMatrixAt(i, m)); im.computeBoundingSphere();
      im.castShadow = true; im.receiveShadow = true; im.name = 'trees_far'; far.add(im);
    }
    G.bneTrees = { foliage, variants, farGeo: far.children[0]?.geometry };   // (vicpark.js reuses the same family at a larger scale)
    G.lod?.splitGroup(trees, () => 'detail');
    G.lod?.splitGroup(far, () => 'far');
    if (!G.lod?.on) far.visible = false;   // (?lod=0: the full trees everywhere, no stand-ins inside them)
    followSun(G, trees); followSun(G, far);   // (after the split: it swaps the meshes)
    timed('trees');
  }

  // ---- Queen Street Mall detail: paving, planters, lamps, kiosks, the sky-roof canopy (mall.js; instanced, 5 draws) ----
  let mall = null;
  try { mall = buildMall(G, L, group); } catch (err) { console.warn('[bne mall] ' + (err && err.stack || err)); }
  timed('mall');
  // Roma Street Parkland detail + the Anzac Square collision (parkland.js)
  let parkland = null;
  try { parkland = buildParkland(G, L, group); } catch (err) { console.warn('[bne parkland] ' + (err && err.stack || err)); }
  timed('parkland');
  let vicpark = null;
  try { vicpark = buildVicPark(G, L, group); } catch (err) { console.warn('[bne vicpark] ' + (err && err.stack || err)); }
  timed('vicpark');
  // King George Square plaza + the BGS figs (kgsquare.js; after vicpark so G.bneTrees exists)
  let kgsquare = null;
  try { kgsquare = buildKGSquare(G, L, group); } catch (err) { console.warn('[bne kgsquare] ' + (err && err.stack || err)); }
  timed('kgsquare');
  // Story Bridge: a distant backdrop east of the playable area (storybridge.js)
  let storybridge = null;
  try { storybridge = buildStoryBridge(G, L, group); } catch (err) { console.warn('[bne storybridge] ' + (err && err.stack || err)); }
  timed('storybridge');
  // South Bank Parklands: the Wheel of Brisbane, the Grand Arbour, the Nepal Peace Pagoda, Streets Beach, promenade railing (southbank.js)
  let southbank = null;
  try { southbank = buildSouthBank(G, L, group); if (southbank?.update) updaters.push((dt) => southbank.update(dt)); } catch (err) { console.warn('[bne southbank] ' + (err && err.stack || err)); }
  timed('southbank');
  // Neville Bonner Bridge: walkable cable-stayed footbridge from Queen's Wharf to South Bank (nbbridge.js)
  let nbbridge = null;
  try { nbbridge = buildNBBridge(G, L, group); } catch (err) { console.warn('[bne nbbridge] ' + (err && err.stack || err)); }
  timed('nbbridge');
  // Kurilpa Bridge: walkable tensegrity footbridge, Kurilpa Point to Tank St (kurilpa.js)
  let kurilpa = null;
  try { kurilpa = buildKurilpa(G, L, group); } catch (err) { console.warn('[bne kurilpa] ' + (err && err.stack || err)); }
  timed('kurilpa');
  // Kangaroo Point Green Bridge (walkable CBD half, mast + KP half backdrop) and Goodwill Bridge (backdrop): kpbridge.js, goodwill.js
  let kpbridge = null, goodwill = null;
  try { kpbridge = buildKPBridge(G, L, group); } catch (err) { console.warn('[bne kpbridge] ' + (err && err.stack || err)); }
  timed('kpbridge');
  try { goodwill = buildGoodwill(G, L, group); } catch (err) { console.warn('[bne goodwill] ' + (err && err.stack || err)); }
  timed('goodwill');
  // William Jolly Bridge (1932 concrete-encased steel through-arch, walkable/drivable deck) and Victoria Bridge (1969 box girder, bus/walk/cycle deck): jollybridge.js, victoria.js
  let jollybridge = null, victoria = null;
  try { jollybridge = buildJollyBridge(G, L, group); } catch (err) { console.warn('[bne jollybridge] ' + (err && err.stack || err)); }
  timed('jollybridge');
  try { victoria = buildVictoria(G, L, group); } catch (err) { console.warn('[bne victoria] ' + (err && err.stack || err)); }
  timed('victoria');
  // Riverside Expressway viaduct (drivable) and Go Between Bridge (partial: playable south half): rexpy.js, gobetween.js
  let gobetween = null;   // (rexpy is built before the trees: L76 deck keep-out)
  try { gobetween = buildGoBetween(G, L, group); } catch (err) { console.warn('[bne gobetween] ' + (err && err.stack || err)); }
  timed('gobetween');
  // Queen's Wharf Brisbane: Sky Deck, T2/T3 curved towers, leisure deck + terrace, T1 crown (qwharf.js)
  let qwharf = null;
  try { qwharf = buildQWharf(G, L, group); } catch (err) { console.warn('[bne qwharf] ' + (err && err.stack || err)); }
  timed('qwharf');
  // Roma Street station precinct (romast.js)
  let romast = null;
  try { romast = buildRomaSt(G, L, group); } catch (err) { console.warn('[bne romast] ' + (err && err.stack || err)); }
  timed('romast');
  // Fish Lane + Town Square, South Brisbane (fishlane.js)
  let fishlane = null;
  try { fishlane = buildFishLane(G, L, group); } catch (err) { console.warn('[bne fishlane] ' + (err && err.stack || err)); }
  timed('fishlane');
  // City Botanic Gardens: signature trees, Mangrove Walk, Lillyponds, Bamboo Grove, riverside railings (botanic.js)
  let botanic = null;
  try { botanic = buildBotanic(G, L, group); } catch (err) { console.warn('[bne botanic] ' + (err && err.stack || err)); }
  timed('botanic');
  // Kangaroo Point Cliffs: the quarried tuff face, cliff-top park edge and base boardwalk across the river (kpcliffs.js; backdrop, no colliders)
  let kpcliffs = null;
  try { kpcliffs = buildKPCliffs(G, L, group); } catch (err) { console.warn('[bne kpcliffs] ' + (err && err.stack || err)); }
  timed('kpcliffs');
  // Eagle St / Riverside river edge: the Brisbane Riverwalk deck, Riverside CityCat pontoon and gangway, stairs, lamps, benches, trees (riverside.js)
  let riverside = null;
  try { riverside = buildRiverside(G, L, group); } catch (err) { console.warn('[bne riverside] ' + (err && err.stack || err)); }
  timed('riverside');

  // ---- the edge of the map: tall invisible walls (the hills go on beyond it) ----------------------------------
  {
    const p = L.playable, b = { minX: p.minX - 30, maxX: p.maxX + 30, minZ: p.minZ - 30, maxZ: p.maxZ + 30 };
    G.collision.addBox({ minX: b.minX, maxX: p.minX, minZ: b.minZ, maxZ: b.maxZ, y0: -50, y1: 400, tag: 'barrier' });
    G.collision.addBox({ minX: p.maxX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, y0: -50, y1: 400, tag: 'barrier' });
    G.collision.addBox({ minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: p.minZ, y0: -50, y1: 400, tag: 'barrier' });
    G.collision.addBox({ minX: b.minX, maxX: b.maxX, minZ: p.maxZ, maxZ: b.maxZ, y0: -50, y1: 400, tag: 'barrier' });
  }

  // ---- the map on the HUD ------------------------------------------------------------------------------------
  L.drawMap = () => makeMinimap(L);

  // ---- real-world 3D tiles (tiles3d.js): optional, nothing at all happens without a Cesium ion token ------------------
  const tiles = makeTiles3d(G, { group, buildingsGroup: bres.group });

  return {
    group, streetData: SD, street, buildings: bres, crowd: crowdPool, tiles,
    mall, parkland, vicpark, kgsquare, storybridge, southbank, nbbridge, kurilpa, kpbridge, goodwill, jollybridge, victoria, rexpy, gobetween, qwharf, romast,
    stats: { chunks: chunks.length, ms, mall: mall?.stats, parkland: parkland?.stats, vicpark: vicpark?.stats, kgsquare: kgsquare?.stats, storybridge: storybridge?.stats, southbank: southbank?.stats, nbbridge: nbbridge?.stats, kurilpa: kurilpa?.stats, kpbridge: kpbridge?.stats, goodwill: goodwill?.stats, jollybridge: jollybridge?.stats, victoria: victoria?.stats, rexpy: rexpy?.stats, gobetween: gobetween?.stats, qwharf: qwharf?.stats, romast: romast?.stats, fishlane: fishlane?.stats, botanic: botanic?.stats, kpcliffs: kpcliffs?.stats, riverside: riverside?.stats, street: street.stats, buildings: bres.stats },
    update(dt) { for (const u of updaters) u(dt); },
  };
}

// merge non-indexed geometries with the same attributes (position, normal, and colour/uv if all have them)
export function mergeGeos(geos) {
  if (!geos.length) return null;
  const list = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const names = Object.keys(list[0].attributes).filter((n) => list.every((g) => g.attributes[n] && g.attributes[n].itemSize === list[0].attributes[n].itemSize));
  const out = new THREE.BufferGeometry();
  for (const n of names) {
    const size = list[0].attributes[n].itemSize, total = list.reduce((s, g) => s + g.attributes[n].count, 0), arr = new Float32Array(total * size);
    let o = 0; for (const g of list) { const a = g.attributes[n]; for (let i = 0; i < a.count; i++) for (let c = 0; c < size; c++) arr[o++] = a.array[i * size + c] ?? a.getComponent(i, c); }
    out.setAttribute(n, new THREE.BufferAttribute(arr, size));
  }
  out.computeBoundingSphere();
  return out;
}

// Parked cars (fix round 1: the level had only the hero car): in streetdata's kerbside parking spans (which markings.js
// draws bays for), a slot every 6.4 m, about one in three taken, facing the traffic of their side (Brisbane: the left
// kerb's along the road's points, the right kerb's against, both along a one-way road), set into the bay. Capped at
// 520 (Times Square parks 558; each is a vehicle the vehicles module spawns at its create, which runs after this one),
// the city's and Roma Street's kerbs first. Clear of the hero car and the player's spawn.
const CAR_TYPES = ['sedan', 'sedan', 'hatch', 'suv', 'hatch', 'pickup', 'sedan', 'suv', 'taxi'];
function parkCars(G, L, SD) {
  if (G.params?.noparked) return;
  const r = makeRng('bne-parked'), keep = [L.spawn.player, ...L.parked], slots = [];
  // a car's footprint (4.4 x 1.8 m) must lie on the road: its corners and side middles, 5 cm in from its sides
  // (the mask is a 1 m raster: a slot is nudged up to 0.4 m toward the road's middle before it is given up)
  const onRoad = (x, z, fx, fz) => { for (const u of [-2.2, 0, 2.2]) for (const v of [-0.85, 0.85]) if (L.surfaceAt(x + fx * u + fz * v, z + fz * u - fx * v) !== 'road') return false; return true; };
  const stats = { cand: 0, junction: 0, footprint: 0, nudged: 0 };
  for (const p of SD.parking) {
    const run = SD.runs[p.run], R = SD.roads[p.ri]; if (!run || !R) continue;
    for (let s = p.s0 + 3.6; s < p.s1 - 3.2; s += 6.4) {
      let a = run.at(s, -p.w / 2); if (!Number.isFinite(a.x)) continue;
      if (keep.some((k) => Math.hypot(a.x - k.x, a.z - k.z) < 9)) continue;
      stats.cand++;
      // no stopping within 10 m of a junction, 20 m of one with signals (Australian road rules); this also keeps the
      // kerb returns clear
      const J = SD.nearestJunction(a.x, a.z, 70);
      if (J && Math.hypot(a.x - J.x, a.z - J.z) < J.r + (J.control === 'signals' ? 20 : 10)) { stats.junction++; continue; }
      const f = SD.laneFrame(p.ri, a.x, a.z); if (!f) continue;
      const fx = Math.sin(f.heading), fz = Math.cos(f.heading);
      let ok = false;
      for (let d = 0; d <= 0.4 + 1e-6 && !ok; d += 0.1) {
        const x = a.x + a.nx * d, z = a.z + a.nz * d;
        if (onRoad(x, z, fx, fz)) { ok = true; if (d > 0) { a = { x, z }; stats.nudged++; } }
      }
      if (!ok) { stats.footprint++; continue; }
      const fwd = R.oneway ? R.oneway > 0 : f.side === 'L';
      const d = L.districtAt(a.x, a.z).id, w = d === 'cbd' || d === 'roma' ? 0.42 : 0.3;
      slots.push({ x: a.x, z: a.z, heading: f.heading + (fwd ? 0 : Math.PI), w, u: r() });
    }
  }
  L.parkStats = stats;
  // (taken by a hash per slot; past the cap, the least likely go first, so the CBD keeps its density)
  const taken = slots.filter((q) => q.u < q.w).sort((a, b) => a.u / a.w - b.u / b.w).slice(0, 520);
  for (const q of taken) L.parked.push({ x: +q.x.toFixed(2), z: +q.z.toFixed(2), heading: q.heading, type: r.pick(CAR_TYPES), color: r.int(0, 11), fewLit: true });
}
