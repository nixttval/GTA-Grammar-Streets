// Static world collision and ray queries. Static solids are AABBs (buildings, barriers), vertical cylinders (poles,
// hydrants, trees) and walls: vertical faces on a segment of any angle, with an outward side (the outline of a
// building on a real street map, src/world/brisbane). A level on hills sets `ground(x, z)`: rays then stop at the
// terrain instead of the plane y = 0.
// Dynamic things (people, cars) register as targets so bullets and line-of-sight can find them.
//
// Static solids are kept in a uniform grid (CELL metres), so a query only looks at the solids near it:
// the city has many thousands of them. Boxes tagged 'vehicle' move every frame (cars on rails update
// their box in place), so they stay out of the grid and are tested every time. `boxes` and `circles`
// still hold everything in the order it was added, for code that walks them itself.
import * as THREE from 'three';

const CELL = 16;
const key = (ix, iz) => (ix + 32768) * 65536 + (iz + 32768);

export function makeCollision() {
  const boxes = [];   // { minX, maxX, minZ, maxZ, y0, y1, tag, ref }
  const circles = []; // { x, z, r, y0, y1, tag, ref }
  const targets = []; // { tag, ref, shape: () => ({ x, z, r, y0, y1 }) | null }
  const walls = [];   // { ax, az, bx, bz, nx, nz (outward unit normal), y0, y1, tag, ref }
  const moving = [];  // the boxes tagged 'vehicle'
  let seq = 0, stamp = 0, grid = null, sgrid = null;   // grid: Map cell -> [solid], rebuilt after any add or remove (rays walk it); sgrid: the same without the deck boxes, which rectangle queries take from deckGrid's finer cells instead
  const cand = [];
  // the moving boxes go into a coarser grid of their own, rebuilt once a frame (tick()); a box may have moved a
  // frame's worth since, so their queries are widened by MPAD
  const MCELL = 32, MPAD = 3;
  let mgrid = new Map(), mFrame = -1, frameNo = 0;
  function buildMoving() {
    mgrid = new Map(); mFrame = frameNo;
    for (const b of moving) for (let ix = Math.floor(b.minX / MCELL); ix <= Math.floor(b.maxX / MCELL); ix++) for (let iz = Math.floor(b.minZ / MCELL); iz <= Math.floor(b.maxZ / MCELL); iz++) {
      const k = key(ix, iz); let a = mgrid.get(k); if (!a) { a = []; mgrid.set(k, a); } a.push(b);
    }
  }
  function gatherMoving(x0, x1, z0, z1) {
    if (mFrame !== frameNo) buildMoving();
    for (let ix = Math.floor((x0 - MPAD) / MCELL); ix <= Math.floor((x1 + MPAD) / MCELL); ix++) for (let iz = Math.floor((z0 - MPAD) / MCELL); iz <= Math.floor((z1 + MPAD) / MCELL); iz++) {
      const a = mgrid.get(key(ix, iz)); if (!a) continue;
      for (let i = 0; i < a.length; i++) { const o = a[i]; if (o._st !== stamp) { o._st = stamp; cand.push(o); } }
    }
  }

  function build() {
    grid = new Map(); sgrid = new Map();
    const put = (o, x0, x1, z0, z1) => {
      for (let ix = Math.floor(x0 / CELL); ix <= Math.floor(x1 / CELL); ix++) for (let iz = Math.floor(z0 / CELL); iz <= Math.floor(z1 / CELL); iz++) {
        const k = key(ix, iz); let a = grid.get(k); if (!a) { a = []; grid.set(k, a); } a.push(o);
        if (!o.deck) { a = sgrid.get(k); if (!a) { a = []; sgrid.set(k, a); } a.push(o); }
      }
    };
    for (const b of boxes) if (b.tag !== 'vehicle') put(b, b.minX, b.maxX, b.minZ, b.maxZ);
    for (const c of circles) put(c, c.x - c.r, c.x + c.r, c.z - c.r, c.z + c.r);
    for (const w of walls) put(w, Math.min(w.ax, w.bx), Math.max(w.ax, w.bx), Math.min(w.az, w.bz), Math.max(w.az, w.bz));
  }
  // true if a 16 m cell holding deck boxes lies within the rectangle (a flat bitmap over the decks' extent; a superset after remove)
  function deckAny(x0, x1, z0, z1) {
    if (!deckBM) {
      let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity; const L = deckCellList;
      for (let q = 0; q < L.length; q += 2) { if (L[q] < i0) i0 = L[q]; if (L[q] > i1) i1 = L[q]; if (L[q + 1] < j0) j0 = L[q + 1]; if (L[q + 1] > j1) j1 = L[q + 1]; }
      bmI0 = i0; bmJ0 = j0; bmNI = i1 - i0 + 1; bmNJ = j1 - j0 + 1; deckBM = new Uint8Array(Math.max(1, bmNI * bmNJ));
      for (let q = 0; q < L.length; q += 2) deckBM[(L[q] - i0) * bmNJ + (L[q + 1] - j0)] = 1;
    }
    let ia = Math.floor(x0 / CELL) - bmI0, ib = Math.floor(x1 / CELL) - bmI0, ja = Math.floor(z0 / CELL) - bmJ0, jb = Math.floor(z1 / CELL) - bmJ0;
    if (ib < 0 || jb < 0 || ia >= bmNI || ja >= bmNJ) return false;
    if (ia < 0) ia = 0; if (ja < 0) ja = 0; if (ib >= bmNI) ib = bmNI - 1; if (jb >= bmNJ) jb = bmNJ - 1;
    for (let i = ia; i <= ib; i++) for (let j = ja; j <= jb; j++) if (deckBM[i * bmNJ + j]) return true;
    return false;
  }
  // every solid whose footprint may reach the rectangle, each once, in the order it was added
  // (ylo/yhi: solids that end at or below ylo or begin at or above yhi are left out; resolveCircle skips exactly those)
  function gather(x0, x1, z0, z1, withMoving = true, ylo = -Infinity, yhi = Infinity, decks = true) {
    if (!grid) build();
    stamp++; cand.length = 0;
    for (let ix = Math.floor(x0 / CELL), ix1 = Math.floor(x1 / CELL); ix <= ix1; ix++) for (let iz = Math.floor(z0 / CELL), iz1 = Math.floor(z1 / CELL); iz <= iz1; iz++) {
      const a = sgrid.get(key(ix, iz)); if (!a) continue;
      for (let i = 0; i < a.length; i++) { const o = a[i]; if (o._st !== stamp) { o._st = stamp; if (!(o.y1 <= ylo || o.y0 >= yhi)) cand.push(o); } }
    }
    // the bridge decks: thousands of small boxes, so only those within DM of the rectangle (2 m cells), not a whole 16 m cell of them
    if (nDeck && decks && deckAny(x0 - DM, x1 + DM, z0 - DM, z1 + DM)) {
      const X0 = x0 - DM, X1 = x1 + DM, Z0 = z0 - DM, Z1 = z1 + DM;
      for (let i = Math.floor(X0 / DC), i1 = Math.floor(X1 / DC); i <= i1; i++) for (let j = Math.floor(Z0 / DC), j1 = Math.floor(Z1 / DC); j <= j1; j++) {
        const a = deckGrid.get(dk(i, j)); if (!a) continue;
        for (let q = 0; q < a.length; q++) { const o = a[q]; if (o._st !== stamp) { o._st = stamp; if (o.maxX >= X0 && o.minX <= X1 && o.maxZ >= Z0 && o.minZ <= Z1 && !(o.y1 <= ylo || o.y0 >= yhi)) cand.push(o); } }
      }
    }
    if (withMoving) gatherMoving(x0, x1, z0, z1);
    const n = cand.length;
    if (n > 1) {
      if (n > 40) cand.sort((a, b) => a._id - b._id);
      else for (let i = 1; i < n; i++) { const o = cand[i], id = o._id; let j = i - 1; while (j >= 0 && cand[j]._id > id) { cand[j + 1] = cand[j]; j--; } cand[j + 1] = o; }   // (a short list: insertion sort, same order)
    }
    return cand;
  }
  // the cells a ray crosses in plan (a 2D walk), gathering their solids
  function gatherRay(ox, oz, dx, dz, len) {
    if (!grid) build();
    stamp++; cand.length = 0;
    let ix = Math.floor(ox / CELL), iz = Math.floor(oz / CELL);
    const ex = Math.floor((ox + dx * len) / CELL), ez = Math.floor((oz + dz * len) / CELL);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const tdx = Math.abs(dx) > 1e-9 ? CELL / Math.abs(dx) : Infinity, tdz = Math.abs(dz) > 1e-9 ? CELL / Math.abs(dz) : Infinity;
    let tx = Math.abs(dx) > 1e-9 ? ((dx > 0 ? (ix + 1) * CELL - ox : ox - ix * CELL) / Math.abs(dx)) : Infinity;
    let tz = Math.abs(dz) > 1e-9 ? ((dz > 0 ? (iz + 1) * CELL - oz : oz - iz * CELL) / Math.abs(dz)) : Infinity;
    for (let n = 0; n < 100000; n++) {
      const a = grid.get(key(ix, iz));
      if (a) for (let i = 0; i < a.length; i++) { const o = a[i]; if (o._st !== stamp) { o._st = stamp; cand.push(o); } }
      if (ix === ex && iz === ez) break;
      if (tx < tz) { if (tx > len) break; tx += tdx; ix += sx; } else { if (tz > len) break; tz += tdz; iz += sz; }
    }
    // moving boxes: the box round the whole ray (rays are short: bullets, sight lines)
    gatherMoving(Math.min(ox, ox + dx * len), Math.max(ox, ox + dx * len), Math.min(oz, oz + dz * len), Math.max(oz, oz + dz * len));
    return cand;
  }

  let nDeck = 0;   // boxes flagged deck:true (drivable/walkable bridge decks)
  let DC = 2, DM = 2, deckGrid = new Map(), deckCellList = [], deckBM = null, bmI0 = 0, bmJ0 = 0, bmNI = 0, bmNJ = 0, deckCoarse = new Set(), dk = (i, j) => i * 100003 + j, circleFilters = [];   // deck boxes only, filed in 2 m cells: deckTop never gathers the whole solid grid
  const api = {
    boxes, circles, targets, walls,
    ground: null,   // (x, z) -> terrain height, for a level that is not flat
    // tag: 'building' | 'barrier' | 'prop' | 'pole' | ... ; ref: anything you want back from a hit.
    deckVer: 0,   // bumped whenever a deck box is added (a cached deckNear answer is only good for one version)
    addBox(b) { const o = { y0: 0, y1: 100, tag: 'building', ref: null, ...b, _id: seq++, _box: true }; boxes.push(o); if (o.deck) { nDeck++; api.deckVer++; for (let i = Math.floor(o.minX / CELL), i1 = Math.floor(o.maxX / CELL); i <= i1; i++) for (let j = Math.floor(o.minZ / CELL), j1 = Math.floor(o.maxZ / CELL); j <= j1; j++) { deckCellList.push(i, j); deckBM = null; } for (let i = Math.floor(o.minX / DC), i1 = Math.floor(o.maxX / DC); i <= i1; i++) for (let j = Math.floor(o.minZ / DC), j1 = Math.floor(o.maxZ / DC); j <= j1; j++) { deckCoarse.add(dk(j >> 1, i >> 1)); const k = dk(i, j); let a = deckGrid.get(k); if (!a) deckGrid.set(k, a = []); a.push(o); } } if (o.tag === 'vehicle') { moving.push(o); mFrame = -1; } else grid = null; return o; },
    // once a frame (src/main.js): the moving boxes are re-filed
    tick() { frameNo++; },
    addCircle(c) { const o = { y0: 0, y1: 4, tag: 'pole', ref: null, ...c, _id: seq++ }; for (let i = 0; i < circleFilters.length; i++) if (circleFilters[i](o)) return o;   // (refused: never stored)
      circles.push(o); grid = null; return o; },
    // a wall from (ax, az) to (bx, bz); n is its outward side (default: the left of a -> b in plan, x right, z down)
    addWall(w) {
      const dx = w.bx - w.ax, dz = w.bz - w.az, L = Math.hypot(dx, dz) || 1;
      const o = { y0: 0, y1: 100, tag: 'building', ref: null, nx: dz / L, nz: -dx / L, ...w, len: L, ux: dx / L, uz: dz / L, _id: seq++, _wall: true };
      walls.push(o); grid = null; return o;
    },
    addTarget(t) { targets.push(t); return t; },
    removeTarget(t) { const i = targets.indexOf(t); if (i >= 0) targets.splice(i, 1); },
    remove(o) {
      let i = boxes.indexOf(o); if (i >= 0) { boxes.splice(i, 1); if (o.deck) { nDeck--; for (const a of deckGrid.values()) { const q = a.indexOf(o); if (q >= 0) a.splice(q, 1); } } }
      i = circles.indexOf(o); if (i >= 0) circles.splice(i, 1);
      i = walls.indexOf(o); if (i >= 0) walls.splice(i, 1);
      i = moving.indexOf(o); if (i >= 0) { moving.splice(i, 1); mFrame = -1; } else grid = null;
    },
    // The static solids (and moving boxes) whose footprint may reach within r of (x, z), in the order they were added.
    // The array is reused by the next query: copy it to keep it.
    near(x, z, r) { return gather(x - r, x + r, z - r, z + r); },
    // The top of the highest deck box (addBox({ deck: true })) under (x, z) that is no higher than `reach`; -Infinity if none.
    // (Vehicles use it: a bridge deck is a floor for a car that is on it, never one to snap up onto from underneath.)
    // a predicate every later addCircle is tested against: true = the circle is not added (street furniture built after a bridge module)
    addCircleFilter(fn) { circleFilters.push(fn); },
    // true if a deck box lies within r (a coarse 4 m test, no false negatives): vehicles ask once a frame and skip the per-wheel deck queries elsewhere
    deckNear(x, z, r) {
      if (!nDeck) return false;
      const i0 = Math.floor((x - r) / 4), i1 = Math.floor((x + r) / 4), j0 = Math.floor((z - r) / 4), j1 = Math.floor((z + r) / 4);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (deckCoarse.has(dk(j, i))) return true;
      return false;
    },
    deckTop(x, z, reach, r = 0.05, soft = false) {   // r: also decks within r of the point (a footprint)
      if (!nDeck) return -Infinity;
      let top = -Infinity, up = Infinity;
      {   // 4 m coarse cells (never unmarked): nothing deck-like within r of the point -> out at once
        const ci0 = Math.floor((x - r) / 4), ci1 = Math.floor((x + r) / 4), cj0 = Math.floor((z - r) / 4), cj1 = Math.floor((z + r) / 4); let any = false;
        for (let i = ci0; i <= ci1 && !any; i++) for (let j = cj0; j <= cj1; j++) if (deckCoarse.has(dk(j, i))) { any = true; break; }
        if (!any) return -Infinity;
      }
      for (let i = Math.floor((x - r) / DC), i1 = Math.floor((x + r) / DC); i <= i1; i++) for (let j = Math.floor((z - r) / DC), j1 = Math.floor((z + r) / DC); j <= j1; j++) {
        const a = deckGrid.get(dk(i, j)); if (!a) continue;
        for (let q = 0; q < a.length; q++) { const b = a[q]; if (x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r) { if (b.y1 <= reach) { if (b.y1 > top) top = b.y1; } else if (b.y1 < up) up = b.y1; } }
      }
      // soft: no deck row at or below `reach`, but one a little above it (a step in the deck's own rows, e.g. a ramp lip): hold at `reach`, so a wheel that is on the deck never drops to the ground through the seam
      if (soft && top === -Infinity && up <= reach + 1.2) return reach;
      return top;
    },

    // Push a circle (pos.x, pos.z, radius) out of all static solids that overlap its height span.
    // Mutates pos. Returns { hit, nx, nz, tag, depth } for the deepest contact.
    resolveCircle(pos, radius, opts = {}) {
      const y = opts.y ?? 0, h = opts.height ?? 1.8;
      let hit = false, nx = 0, nz = 0, tag = null, depth = 0;
      for (let iter = 0; iter < 2; iter++) {
        const list = gather(pos.x - radius - 0.5, pos.x + radius + 0.5, pos.z - radius - 0.5, pos.z + radius + 0.5, true, y + 0.25, y + h, opts.deck !== false);   // opts.deck false: the caller knows no deck box is within reach (vehicles: deckNear)
        for (let k = 0; k < list.length; k++) {
          const b = list[k];
          if (b.y1 <= y + 0.25 || b.y0 >= y + h) continue;
          if (b._wall) {
            // the circle is pushed out to the wall's outward side, if it overlaps the face (or is just behind it)
            const rx = pos.x - b.ax, rz = pos.z - b.az, t = rx * b.ux + rz * b.uz;
            if (t < -radius || t > b.len + radius) continue;
            const sd = rx * b.nx + rz * b.nz;   // signed distance from the face, + outside
            if (sd >= radius || sd < -radius - 1.2) continue;
            let pen, ux, uz;
            if (t < 0 || t > b.len) {   // past an end: round the corner
              const ex = t < 0 ? b.ax : b.bx, ez = t < 0 ? b.az : b.bz, dx = pos.x - ex, dz = pos.z - ez, d = Math.hypot(dx, dz);
              if (d >= radius || sd < 0) continue;
              pen = radius - d; ux = dx / (d || 1); uz = dz / (d || 1);
            } else { pen = radius - sd; ux = b.nx; uz = b.nz; }
            pos.x += ux * pen; pos.z += uz * pen; hit = true;
            if (pen > depth) { depth = pen; nx = ux; nz = uz; tag = b.tag; }
            continue;
          }
          if (b._box) {
            const cx = Math.max(b.minX, Math.min(pos.x, b.maxX)), cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
            const dx = pos.x - cx, dz = pos.z - cz, d2 = dx * dx + dz * dz;
            if (d2 >= radius * radius) continue;
            let pen, ux, uz;
            if (d2 > 1e-9) { const d = Math.sqrt(d2); pen = radius - d; ux = dx / d; uz = dz / d; } else {
              // centre is inside the box: leave by the nearest face
              const l = pos.x - b.minX, r = b.maxX - pos.x, t = pos.z - b.minZ, bt = b.maxZ - pos.z, m = Math.min(l, r, t, bt);
              if (m === l) { ux = -1; uz = 0; } else if (m === r) { ux = 1; uz = 0; } else if (m === t) { ux = 0; uz = -1; } else { ux = 0; uz = 1; }
              pen = m + radius;
            }
            pos.x += ux * pen; pos.z += uz * pen; hit = true;
            if (pen > depth) { depth = pen; nx = ux; nz = uz; tag = b.tag; }
          }
        }
        // (circles after boxes, as before: a pole is pushed out of after the walls)
        for (let k = 0; k < list.length; k++) {
          const c = list[k];
          if (c._box || c._wall || c.y1 <= y + 0.25 || c.y0 >= y + h) continue;
          const dx = pos.x - c.x, dz = pos.z - c.z, rr = radius + c.r, d2 = dx * dx + dz * dz;
          if (d2 >= rr * rr) continue;
          const d = Math.sqrt(d2) || 1e-4, pen = rr - d;
          pos.x += (dx / d) * pen; pos.z += (dz / d) * pen; hit = true;
          if (pen > depth) { depth = pen; nx = dx / d; nz = dz / d; tag = c.tag; }
        }
        if (!hit) break;   // nothing moved the circle, so a second pass over the same solids would find the same (nothing)
      }
      return { hit, nx, nz, tag, depth };
    },

    // Ray against the ground plane (y = 0), static solids and dynamic targets.
    // origin, dir: THREE.Vector3 (dir normalised). Returns null or
    // { dist, point: Vector3, normal: Vector3, tag, ref, kind: 'ground' | 'box' | 'circle' | 'target' }.
    // opts: { staticOnly, noGround, ignoreRef, ignore(solid) }
    raycast(origin, dir, maxDist = 200, opts = {}) {
      let best = maxDist, out = null;
      const set = (dist, nx, ny, nz, tag, ref, kind) => { best = dist; out = { nx, ny, nz, tag, ref, kind }; };
      if (!opts.noGround && api.ground) {
        // terrain: march along the ray, then refine the crossing
        const g = api.ground, step = 1.5;
        let tp = 0, above = origin.y - g(origin.x, origin.z);
        if (above > -0.05) for (let t = step; t < best + step; t += step) {
          const tt = Math.min(t, best), h = origin.y + dir.y * tt - g(origin.x + dir.x * tt, origin.z + dir.z * tt);
          if (h < 0) {
            let lo = tp, hi = tt;
            for (let k = 0; k < 7; k++) { const m = (lo + hi) / 2; if (origin.y + dir.y * m - g(origin.x + dir.x * m, origin.z + dir.z * m) < 0) hi = m; else lo = m; }
            const px = origin.x + dir.x * hi, pz = origin.z + dir.z * hi, e = 0.5;
            const nx = g(px - e, pz) - g(px + e, pz), nz = g(px, pz - e) - g(px, pz + e), l = Math.hypot(nx, 2 * e, nz);
            set(hi, nx / l, 2 * e / l, nz / l, 'ground', null, 'ground'); break;
          }
          if (tt >= best) break;
          tp = tt;
        }
      } else if (!opts.noGround && dir.y < -1e-6) { const t = -origin.y / dir.y; if (t > 0 && t < best) set(t, 0, 1, 0, 'ground', null, 'ground'); }
      const o = [origin.x, origin.y, origin.z], d = [dir.x, dir.y, dir.z];
      const hl = Math.hypot(dir.x, dir.z), list = gatherRay(origin.x, origin.z, hl > 1e-9 ? dir.x / hl : 0, hl > 1e-9 ? dir.z / hl : 0, best * hl + 1);
      const cyl = (c, tag, ref, kind) => {
        const ox = origin.x - c.x, oz = origin.z - c.z;
        const a = dir.x * dir.x + dir.z * dir.z; if (a < 1e-9) return;
        const bq = 2 * (ox * dir.x + oz * dir.z), cq = ox * ox + oz * oz - c.r * c.r;
        const disc = bq * bq - 4 * a * cq; if (disc < 0) return;
        const t = (-bq - Math.sqrt(disc)) / (2 * a); if (t <= 0 || t >= best) return;
        const y = origin.y + dir.y * t; if (y < c.y0 || y > c.y1) return;
        const px = ox + dir.x * t, pz = oz + dir.z * t, l = Math.hypot(px, pz) || 1;
        set(t, px / l, 0, pz / l, tag, ref, kind);
      };
      for (let k = 0; k < list.length; k++) {
        const b = list[k];
        if (opts.ignore && opts.ignore(b)) continue;
        if (b._wall) {
          // a vertical face: where the ray crosses the wall's line in plan, between its ends and its heights
          const den = dir.x * b.nx + dir.z * b.nz; if (Math.abs(den) < 1e-9) continue;
          const t = ((b.ax - origin.x) * b.nx + (b.az - origin.z) * b.nz) / den; if (t <= 0 || t >= best) continue;
          const px = origin.x + dir.x * t, pz = origin.z + dir.z * t, u = (px - b.ax) * b.ux + (pz - b.az) * b.uz; if (u < 0 || u > b.len) continue;
          const py = origin.y + dir.y * t; if (py < b.y0 || py > b.y1) continue;
          const s = den < 0 ? 1 : -1; set(t, b.nx * s, 0, b.nz * s, b.tag, b.ref, 'wall'); continue;
        }
        if (!b._box) { cyl(b, b.tag, b.ref, 'circle'); continue; }
        const mins = [b.minX, b.y0, b.minZ], maxs = [b.maxX, b.y1, b.maxZ];
        let t0 = 0, t1 = best, axis = -1, sign = 0, miss = false;
        for (let a = 0; a < 3; a++) {
          if (Math.abs(d[a]) < 1e-9) { if (o[a] < mins[a] || o[a] > maxs[a]) { miss = true; break; } continue; }
          let ta = (mins[a] - o[a]) / d[a], tb = (maxs[a] - o[a]) / d[a], s = -1;
          if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; s = 1; }
          if (ta > t0) { t0 = ta; axis = a; sign = s; }
          if (tb < t1) t1 = tb;
          if (t0 > t1) { miss = true; break; }
        }
        if (miss || axis < 0 || t0 <= 0 || t0 >= best) continue;
        set(t0, axis === 0 ? sign : 0, axis === 1 ? sign : 0, axis === 2 ? sign : 0, b.tag, b.ref, 'box');
      }
      if (!opts.staticOnly) for (const t of targets) {
        if (opts.ignoreRef && t.ref === opts.ignoreRef) continue;
        const s = t.shape(); if (s) cyl(s, t.tag, t.ref, 'target');
      }
      if (!out) return null;
      return { dist: best, point: new THREE.Vector3().copy(origin).addScaledVector(dir, best), normal: new THREE.Vector3(out.nx, out.ny, out.nz), tag: out.tag, ref: out.ref, kind: out.kind };
    },

    // True if nothing static blocks the straight segment a -> b ({x, y, z}).
    lineOfSight(a, b) {
      const o = new THREE.Vector3(a.x, a.y, a.z), d = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
      const len = d.length(); if (len < 1e-6) return true; d.multiplyScalar(1 / len);
      return api.raycast(o, d, len, { staticOnly: true, noGround: true }) === null;
    },
  };
  return api;
}
