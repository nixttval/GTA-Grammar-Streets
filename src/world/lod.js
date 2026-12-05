// Level of detail for a city bigger than one view: the level is cut into cells (G.level.cells: rectangles with a
// `range`), and every static mesh a world module merged for the whole level is split along them. A cell's
// modelled detail (facades, kerbside furniture, lamp posts) is drawn while the camera is within `range` of the
// cell; further away it is hidden and the backdrop's facade shader draws the cell's buildings instead (one
// instanced box per lot, src/world/backdrop/city.js `proxies`). Ground surfaces (roads, pavements, plazas) are
// split too but always drawn, so the frustum still culls them cell by cell.
// A level without cells (downtown, Times Square on its own) gets none of this: every call is a no-op.
//
// Contract for world modules (G.lod is made in main.js before the world is built; use it as G.lod?.x):
// - cellAt(x, z): index of the cell holding world point (x, z); cells are half-open [min, max). Where cells
//   overlap the first listed wins; outside every cell, the nearest by |dx| + |dz| (ties: the first listed).
//   O(1) when the cells tile a regular grid (found by itself, or declared as level.cellGrid =
//   { x0, z0, size, nx, nz }), else a linear scan, which is what hand-made cells (Times Square) get.
// - split(mesh, mode, range): cuts by triangle centroid in the geometry's own coordinates, so only for meshes whose
//   world matrix is the identity (or a pure y lift). Disposes the old geometry when it cuts; the caller swaps the
//   returned meshes in for the old one. splitGroup() does the swap for every direct mesh child of a group.
// - splitInstanced(im, mode, range): cuts by instance position through im.matrixWorld, which must be current
//   (splitGroup updates it). Static instances only: later setMatrixAt on the old mesh reaches nothing.
// - track(obj, cell, mode, range): hands visibility of any Object3D (a group too) to the cell: cell is an index
//   (from cellAt) or an id. Modes: 'detail' visible within range, 'far' visible beyond it (the stand-in drawn
//   instead of the detail), 'ground' never toggled (only tagged with userData.lodCell). range is capped at the
//   cell's own. It may be called at any time, before or after the first frame: the next update() sets obj.visible,
//   and after that only touches it when the object crosses its range (with HYST of hysteresis), so a module
//   that sets .visible itself is overridden at the next crossing, not every frame.
// - update() runs every frame (main.js, order 950); the first one after frame 1 draws every tracked object once
//   off screen (prewarm) to upload buffers and compile shaders.
import * as THREE from 'three';

const HYST = 24;   // metres of hysteresis, so a camera standing on a cell's range does not flip it every frame

export function makeLod(G) {
  const cells = (G.level.cells || []).map((c, i) => ({ ...c, i, near: true, dist: 0, objs: [] }));
  const on = cells.length > 1 && G.params.lod !== '0';
  // the linear scan: the rule (first listed holding the point, else the nearest) that the grid lookup must match
  const scan = (x, z) => {
    for (const c of cells) if (x >= c.minX && x < c.maxX && z >= c.minZ && z < c.maxZ) return c.i;
    let best = 0, bd = Infinity;   // outside every cell: the nearest one
    for (const c of cells) { const d = Math.max(c.minX - x, x - c.maxX, 0) + Math.max(c.minZ - z, z - c.maxZ, 0); if (d < bd) { bd = d; best = c.i; } }
    return best;
  };
  const grid = makeGrid(cells, G.level.cellGrid);
  // On a full grid the cells neither overlap nor leave gaps, so the holding cell is unique and the nearest from
  // outside is the clamped column and row (|dx| and |dz| are each least there). floor() on
  // (x - x0) / size can land one off the stored bounds by rounding, so the guess is checked against them.
  const cellAt = !grid ? scan : (x, z) => {
    const { x0, z0, sx, sz, nx, nz, at } = grid;
    let ix = Math.min(nx - 1, Math.max(0, Math.floor((x - x0) / sx))), iz = Math.min(nz - 1, Math.max(0, Math.floor((z - z0) / sz)));
    if (ix !== ix || iz !== iz) return scan(x, z);   // NaN
    let c = cells[at[iz * nx + ix]];
    if (x < c.minX && ix > 0) ix--; else if (x >= c.maxX && ix < nx - 1) ix++;
    if (z < c.minZ && iz > 0) iz--; else if (z >= c.maxZ && iz < nz - 1) iz++;
    const k = at[iz * nx + ix]; c = cells[k];
    // Outside the grid on one axis and exactly on a shared edge on the other, two cells are equally near and the
    // scan takes the first listed: do the same.
    const outX = x < c.minX || x >= c.maxX, outZ = z < c.minZ || z >= c.maxZ;
    if (outX && !outZ && iz > 0 && z === c.minZ) return Math.min(k, at[(iz - 1) * nx + ix]);
    if (outZ && !outX && ix > 0 && x === c.minX) return Math.min(k, at[iz * nx + ix - 1]);
    return k;
  };

  // Split a merged mesh into one mesh per cell, by triangle centroid. Returns the new meshes (or [mesh] when the
  // whole mesh lies in one cell); the caller puts them where the original was.
  function splitGeometry(geo) {
    const pos = geo.attributes.position, idx = geo.index, nTri = (idx ? idx.count : pos.count) / 3;
    const triCell = new Int16Array(nTri), counts = new Map();
    for (let t = 0; t < nTri; t++) {
      const a = idx ? idx.getX(t * 3) : t * 3, b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      const x = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3, z = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
      const k = cellAt(x, z); triCell[t] = k; counts.set(k, (counts.get(k) || 0) + 1);
    }
    if (counts.size < 2) return [{ cell: counts.keys().next().value ?? 0, geo }];
    const out = [], remap = new Int32Array(pos.count);
    for (const [k, n] of counts) {
      remap.fill(-1); let nv = 0;
      const newIdx = new Uint32Array(n * 3); let w = 0;
      for (let t = 0; t < nTri; t++) {
        if (triCell[t] !== k) continue;
        for (let j = 0; j < 3; j++) { const v = idx ? idx.getX(t * 3 + j) : t * 3 + j; if (remap[v] < 0) remap[v] = nv++; newIdx[w++] = remap[v]; }
      }
      const g = new THREE.BufferGeometry();
      for (const name in geo.attributes) {
        const A = geo.attributes[name], s = A.itemSize, src = A.array, dst = new src.constructor(nv * s);
        for (let v = 0; v < pos.count; v++) { const m = remap[v]; if (m < 0) continue; for (let q = 0; q < s; q++) dst[m * s + q] = src[v * s + q]; }
        g.setAttribute(name, new THREE.BufferAttribute(dst, s, A.normalized));
      }
      g.setIndex(new THREE.BufferAttribute(nv > 65535 ? newIdx : Uint16Array.from(newIdx), 1));
      g.computeBoundingSphere(); g.computeBoundingBox();
      out.push({ cell: k, geo: g });
    }
    return out;
  }

  // mode: 'detail' (drawn near only) | 'ground' (always drawn; split only for culling) | 'far' (drawn far only)
  function split(mesh, mode = 'detail', range) {
    if (!on || !mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || !mesh.geometry?.attributes?.position) return [mesh];
    const parts = splitGeometry(mesh.geometry);
    if (parts.length === 1) { track(mesh, parts[0].cell, mode, range); return [mesh]; }
    const meshes = parts.map(({ cell, geo }) => {
      const m = new THREE.Mesh(geo, mesh.material);
      m.name = cell === 0 ? mesh.name : mesh.name + '@' + cells[cell].id;   // (the first cell's part keeps the name: tools find meshes by it)
      m.castShadow = mesh.castShadow; m.receiveShadow = mesh.receiveShadow; m.renderOrder = mesh.renderOrder;
      m.layers.mask = mesh.layers.mask; m.frustumCulled = mesh.frustumCulled; m.userData = { ...mesh.userData, lodCell: cells[cell].id };
      m.position.copy(mesh.position); m.quaternion.copy(mesh.quaternion); m.scale.copy(mesh.scale);
      if (mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) m.onBeforeRender = mesh.onBeforeRender;
      track(m, cell, mode, range);
      return m;
    });
    mesh.geometry.dispose();
    return meshes;
  }
  // An instanced mesh of static things (litter, bags, crates): one instanced mesh per cell, by instance position.
  function splitInstanced(im, mode = 'detail', range) {
    if (!on || !im.isInstancedMesh) return [im];
    const n = im.count, by = new Map(), m4 = new THREE.Matrix4(), p = new THREE.Vector3();
    for (let i = 0; i < n; i++) { im.getMatrixAt(i, m4); p.setFromMatrixPosition(m4).applyMatrix4(im.matrixWorld); const k = cellAt(p.x, p.z); if (!by.has(k)) by.set(k, []); by.get(k).push(i); }
    if (by.size < 2) { track(im, by.size ? by.keys().next().value : 0, mode, range); return [im]; }
    const out = [], col = new THREE.Color();
    for (const [k, list] of by) {
      const o = new THREE.InstancedMesh(im.geometry, im.material, list.length);
      list.forEach((i, j) => { im.getMatrixAt(i, m4); o.setMatrixAt(j, m4); if (im.instanceColor) { im.getColorAt(i, col); o.setColorAt(j, col); } });
      o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true;
      o.name = im.name + '@' + cells[k].id; o.castShadow = im.castShadow; o.receiveShadow = im.receiveShadow; o.renderOrder = im.renderOrder;
      o.layers.mask = im.layers.mask; o.frustumCulled = im.frustumCulled; o.userData = { ...im.userData };
      o.position.copy(im.position); o.quaternion.copy(im.quaternion); o.scale.copy(im.scale);
      o.computeBoundingSphere(); track(o, k, mode, range); out.push(o);
    }
    return out;
  }
  // Split every direct mesh child of a group in place. modeOf(mesh) picks each one's mode (null: leave it whole).
  function splitGroup(group, modeOf = () => 'detail', range) {
    if (!on) return;
    group.updateMatrixWorld(true);
    for (const m of [...group.children]) {
      if (!m.isMesh) continue;
      const mode = modeOf(m); if (!mode) continue;
      const parts = m.isInstancedMesh ? splitInstanced(m, mode, range) : split(m, mode, range);
      if (parts.length > 1 || parts[0] !== m) { const i = group.children.indexOf(m); group.remove(m); for (const p of parts) group.add(p); void i; }
    }
  }
  // range: this object's own detail distance (small things, kerbside furniture, go sooner than buildings), else the cell's
  function track(obj, cell, mode = 'detail', range) {
    if (!on) return;
    const c = cells[typeof cell === 'number' ? cell : cells.findIndex((q) => q.id === cell)];
    if (!c) return;
    obj.userData.lodCell = c.id;
    if (mode !== 'ground') c.objs.push({ obj, mode, range: Math.min(range ?? c.range, c.range), near: null });
  }

  const cp = new THREE.Vector3();
  // Once, before the first frame: draw every cell's detail into a 1-pixel target, so its buffers are on the GPU and its
  // shaders compiled before the player first comes near it (otherwise the first sight of a street is a long frame).
  let warmed = false;
  function prewarm() {
    warmed = true;
    const R = G.renderer; if (!R) return;
    const rt = new THREE.WebGLRenderTarget(1, 1), objs = [], prevRT = R.getRenderTarget();
    for (const c of cells) for (const e of c.objs) { objs.push([e.obj, e.obj.visible, e.obj.frustumCulled]); e.obj.visible = true; e.obj.frustumCulled = false; }
    try { R.setRenderTarget(rt); R.render(G.scene, G.camera); } catch (err) { console.warn('[lod] prewarm: ' + (err && err.message)); }
    R.setRenderTarget(prevRT);
    for (const [o, v, f] of objs) { o.visible = v; o.frustumCulled = f; }
    rt.dispose();
  }
  function update() {
    if (!on) return;
    if (!warmed && G.time?.frame > 1) prewarm();
    cp.copy(G.camera.position);
    for (const c of cells) {
      const d = Math.hypot(Math.max(c.minX - cp.x, cp.x - c.maxX, 0), Math.max(c.minZ - cp.z, cp.z - c.maxZ, 0));
      c.dist = d;
      c.near = c.near ? d < c.range + HYST : d < c.range;
      for (const e of c.objs) {
        const near = e.near ? d < e.range + HYST : d < e.range;
        if (near === e.near) continue;
        e.near = near; e.obj.visible = e.mode === 'far' ? !near : near;
      }
    }
  }
  const api = {
    on, cells, cellAt, grid: !!grid, split, splitInstanced, splitGroup, track, update,
    // (for the checks) which cells are drawn in detail right now
    nearCells() { return cells.filter((c) => c.near).map((c) => c.id); },
  };
  return api;
}

// Do the cells tile a full nx × nz grid of equal rectangles? Returns { x0, z0, sx, sz, nx, nz, at } (at: grid slot,
// row-major from (x0, z0), to cell index) or null. A declared level.cellGrid is checked the same way; one that
// does not match its cells is reported and ignored, so a wrong descriptor costs speed, never correctness.
function makeGrid(cells, decl) {
  if (cells.length < 2) return null;
  const c0 = cells[0], sx = decl ? decl.size : c0.maxX - c0.minX, sz = decl ? decl.size : c0.maxZ - c0.minZ;
  if (!(sx > 0 && sz > 0)) return null;
  const eps = 1e-6 * Math.max(sx, sz);
  const x0 = decl ? decl.x0 : Math.min(...cells.map((c) => c.minX)), z0 = decl ? decl.z0 : Math.min(...cells.map((c) => c.minZ));
  const nx = decl ? decl.nx : Math.round((Math.max(...cells.map((c) => c.maxX)) - x0) / sx), nz = decl ? decl.nz : Math.round((Math.max(...cells.map((c) => c.maxZ)) - z0) / sz);
  const fail = (why) => { if (decl) console.warn('[lod] level.cellGrid ignored: ' + why); return null; };
  if (nx * nz !== cells.length) return fail(nx + 'x' + nz + ' slots for ' + cells.length + ' cells');
  const at = new Int32Array(nx * nz).fill(-1);
  for (const c of cells) {
    const fx = (c.minX - x0) / sx, fz = (c.minZ - z0) / sz, ix = Math.round(fx), iz = Math.round(fz);
    if (Math.abs(c.maxX - c.minX - sx) > eps || Math.abs(c.maxZ - c.minZ - sz) > eps) return fail('cell ' + c.id + ' is not ' + sx + ' x ' + sz);
    if (Math.abs(fx - ix) * sx > eps || Math.abs(fz - iz) * sz > eps) return fail('cell ' + c.id + ' is off the grid');
    if (ix < 0 || ix >= nx || iz < 0 || iz >= nz || at[iz * nx + ix] >= 0) return fail('cell ' + c.id + ' is outside the grid or doubles another');
    at[iz * nx + ix] = c.i;
  }
  // neighbours must share their edge exactly, else a point could fall between two stored bounds
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const c = cells[at[iz * nx + ix]];
    if (ix + 1 < nx && cells[at[iz * nx + ix + 1]].minX !== c.maxX) return fail('a gap or overlap after cell ' + c.id);
    if (iz + 1 < nz && cells[at[(iz + 1) * nx + ix]].minZ !== c.maxZ) return fail('a gap or overlap after cell ' + c.id);
    if (ix > 0 && (cells[at[iz * nx + ix - 1]].minZ !== c.minZ || cells[at[iz * nx + ix - 1]].maxZ !== c.maxZ)) return fail('cell ' + c.id + ' is not level with its row');
    if (iz > 0 && (cells[at[(iz - 1) * nx + ix]].minX !== c.minX || cells[at[(iz - 1) * nx + ix]].maxX !== c.maxX)) return fail('cell ' + c.id + ' is not in line with its column');
  }
  return { x0, z0, sx, sz, nx, nz, at };
}
