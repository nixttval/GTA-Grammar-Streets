// The Brisbane world (level src/data/brisbane): the terrain, the roads, footpaths and kerbs draped on it, the river,
// the buildings, the trees, the rail and the edges of the map. Everything is built from the files tools/brisbane
// writes, in the repo's own materials (src/materials: asphalt, brushed-concrete footpaths, kerbs, brick, sandstone,
// concrete, stucco, painted weatherboard, glass), all mapped in world space, so the hills need no UVs.
//
// Terrain: 128 m chunks of the 2 m height field, drawn at 2 m near the camera and 8 m beyond NEAR, each quad in the
// material of the ground cover under it (paving, lawn, gravel, ...), with skirts so the two resolutions never gap.
import * as THREE from 'three';
import { makeFoliage } from '../props/atlas.js';
import { makeTree } from '../props/tree.js';
import { makeMinimap } from './minimap.js';
import { buildBuildings } from './buildings.js';

const CHUNK = 128, NEAR = 360, HYST = 30;

export async function create(G) {
  const L = G.level, F = L.field, Ty = L.terrainY, coverAt = L.coverAt;
  const group = new THREE.Group(); group.name = 'brisbane'; G.scene.add(group);
  const rng = G.rng.fork('brisbane');
  const updaters = [];
  const own = (m, props) => { const c = m.clone(); Object.assign(c, props); return c; };

  // ---- terrain -----------------------------------------------------------------------------------------
  // cover: 0 paving, 1 grass, 2 river bed, 3 ballast, 4 sand, 5 woodland floor
  const coverMats = [G.mats.get('alley_concrete'), G.mats.get('grass_lawn'), G.mats.get('dirt'), G.mats.get('gravel'), G.mats.get('dirt'), G.mats.get('grass_shade')];
  const nCx = Math.ceil(((F.nx - 1) * F.cell) / CHUNK), nCz = Math.ceil(((F.nz - 1) * F.cell) / CHUNK);
  function chunkGeo(ci, cj, step) {
    const s = F.cell * step, x0 = F.x0 + ci * CHUNK, z0 = F.z0 + cj * CHUNK;
    const n = Math.min(Math.round(CHUNK / s), Math.round((F.x0 + (F.nx - 1) * F.cell - x0) / s)), m = Math.min(Math.round(CHUNK / s), Math.round((F.z0 + (F.nz - 1) * F.cell - z0) / s));
    if (n <= 0 || m <= 0) return null;
    const pos = [], nor = [], idx = coverMats.map(() => []);
    const h = (x, z) => Ty(x, z);
    const vert = (x, z, y) => { const e = s; const nx = h(x - e, z) - h(x + e, z), nz = h(x, z - e) - h(x, z + e), l = Math.hypot(nx, 2 * e, nz); pos.push(x, y, z); nor.push(nx / l, 2 * e / l, nz / l); return pos.length / 3 - 1; };
    // (under a road, footpath or path the ground is sunk out of sight: the surfaces' big flat pieces would otherwise
    // let the curved ground show through them)
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const x = x0 + i * s, z = z0 + j * s; vert(x, z, h(x, z) - (L.maskAt(x, z) ? 0.45 : 0)); }
    const V = (i, j) => j * (n + 1) + i;
    const cov = (i, j) => coverAt(x0 + (i + 0.5) * s, z0 + (j + 0.5) * s);
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const c = cov(i, j), a = V(i, j), b = V(i + 1, j), cc = V(i + 1, j + 1), d = V(i, j + 1);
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
  // near chunks are built at full resolution on first approach (a few per frame), and swapped by distance
  let hiBudget = 0;
  function updateTerrain() {
    const cam = G.camera.position; hiBudget = 3;
    for (const c of chunks) {
      const d = Math.max(Math.abs(cam.x - c.cx), Math.abs(cam.z - c.cz)) - CHUNK / 2;
      const want = c.near ? d < NEAR + HYST : d < NEAR;
      if (want && !c.hi && hiBudget-- > 0) c.hi = chunkGeo(c.ci, c.cj, 1);
      const near = want && !!c.hi;
      if (near !== c.near) { c.near = near; c.mesh.geometry = near ? c.hi : c.lo; }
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
  const tiles = new Map();   // key -> { [kind]: {pos, nor} } (the lane paint, built here as triangle soup)
  const tileOf = (x, z) => { const k = Math.floor(x / TILE) * 1000 + Math.floor(z / TILE); let t = tiles.get(k); if (!t) { t = {}; tiles.set(k, t); } return t; };
  const push = (t, kind, x, y, z, nx, ny, nz) => { const b = t[kind] || (t[kind] = { pos: [], nor: [] }); b.pos.push(x, y, z); b.nor.push(nx, ny, nz); };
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
  // ---- lane markings: white, Australian style (3 m dashes, 9 m gaps), kept clear of junctions --------------------
  {
    const uses = new Map(); for (const r of L.roads) for (const n of r.nodes || []) uses.set(n, (uses.get(n) || 0) + 1);
    const LINE = 0.12, ON = 3, PERIOD = 12, CLEAR = 11;
    const dashes = (pts, offset, clearAt) => {
      // walk the line, offset to the side (left of travel positive), dashing where it is clear of junction points
      let s = 0;
      for (let k = 0; k + 1 < pts.length; k++) {
        const [ax, az] = pts[k], [bx, bz] = pts[k + 1], dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz); if (len < 0.01) continue;
        const ux = dx / len, uz = dz / len, lx = uz, lz = -ux;   // (left of travel in this frame)
        for (let t = 0; t < len; t += 1.5) {
          const t1 = Math.min(len, t + 1.5), sm = s + (t + t1) / 2;
          if (sm % PERIOD > ON) continue;
          const x0 = ax + ux * t + lx * offset, z0 = az + uz * t + lz * offset, x1 = ax + ux * t1 + lx * offset, z1 = az + uz * t1 + lz * offset;
          if (clearAt.some(([cx, cz]) => Math.hypot((x0 + x1) / 2 - cx, (z0 + z1) / 2 - cz) < CLEAR)) continue;
          const tl = tileOf(x0, z0), wx = lx * LINE / 2, wz = lz * LINE / 2;
          const P0 = [x0 - wx, z0 - wz], P1 = [x1 - wx, z1 - wz], P2 = [x1 + wx, z1 + wz], P3 = [x0 + wx, z0 + wz];
          for (const [x, z] of [P0, P1, P2, P0, P2, P3]) { const nn = gnorm(x, z); push(tl, 'paint', x, Ty(x, z) + lift.road + 0.012, z, nn[0], nn[1], nn[2]); }
        }
        s += len;
      }
    };
    for (const r of L.roads) {
      if (r.cls === 'service' || r.width < 6) continue;
      const junctions = []; (r.nodes || []).forEach((n, k) => { if (uses.get(n) > 1 && r.pts[k]) junctions.push(r.pts[k]); });
      junctions.push(r.pts[0], r.pts[r.pts.length - 1]);
      const lanes = r.lanes || Math.max(1, Math.round(r.width / 3.4));
      if (!r.oneway) dashes(r.pts, 0, junctions);
      if (r.oneway && lanes > 1) for (let i = 1; i < lanes; i++) dashes(r.pts, -r.width / 2 + i * r.width / lanes, junctions);
      else if (!r.oneway && lanes >= 4) for (const sgn of [-1, 1]) dashes(r.pts, sgn * r.width / 4, junctions);
    }
  }
  surfMats.paint = G.mats.get('road_paint_white', { color: 0xf2f0e8 });
  for (const t of tiles.values()) for (const [kind, b] of Object.entries(t)) meshOf(kind, new Float32Array(b.pos), new Float32Array(b.nor), null);
  // (each mesh lies in one 256 m LOD cell: tag it there as ground, always drawn, so later cell-aware code finds it)
  for (const m of surfMeshes) { group.add(m); const c = m.geometry.boundingBox.getCenter(new THREE.Vector3()); G.lod?.track(m, G.lod.cellAt(c.x, c.z), 'ground'); }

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
      const m = new THREE.Mesh(g, G.mats.get('metal_galvanized')); m.name = 'rails'; m.receiveShadow = true; group.add(m);
    }
  }

  // ---- the river -------------------------------------------------------------------------------------------
  {
    // the river at waterY; a pond at its own level (the ground under it is dug to that level - 1.5 by build-map)
    const shapes = new Map();
    for (const w of L.map.water) {
      if (w.outer.length < 3) continue;
      const wy = w.river === false ? Math.max(L.waterY, w.level) : L.waterY;
      const sh = new THREE.Shape(w.outer.map(([x, z]) => new THREE.Vector2(x, -z)));
      for (const h of w.inner) if (h.length > 2) sh.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
      (shapes.get(wy) || shapes.set(wy, []).get(wy)).push(sh);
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

  // ---- buildings -------------------------------------------------------------------------------------------
  const bstats = buildBuildings(G, group);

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
      const k = Math.floor(rng() * variants.length), s = h > 3 ? Math.min(2.6, Math.max(0.8, h / 8)) : rng.range(1.0, 1.9);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI * 2); sv.set(s, s * rng.range(0.9, 1.15), s); pv.set(x, Ty(x, z) - 0.1, z);
      lists[k].push(tm.compose(pv, q, sv).clone());
      G.collision.addCircle({ x, z, r: 0.28 * s, y0: Ty(x, z) - 1, y1: Ty(x, z) + 4 * s, tag: 'tree' });
    }
    variants.forEach((parts, k) => {
      const ms = lists[k]; if (!ms.length) return;
      for (const { geo, mat } of parts) {
        const im = new THREE.InstancedMesh(geo, mat, ms.length); ms.forEach((m, i) => im.setMatrixAt(i, m));
        im.castShadow = true; im.receiveShadow = true; im.name = 'trees'; im.computeBoundingSphere(); group.add(im);
      }
    });
  }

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

  return {
    group, stats: { chunks: chunks.length, ...bstats },
    update() { for (const u of updaters) u(); },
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
