// Brisbane gameplay fixes, applied at run time over the level data (map.json and the data pipeline stay as they are).
// Wired from world/brisbane/index.js right after the street data is built:  applyGameFixes(G, L, SD)
//
//   trees      OSM trees whose trunk stands in a traffic lane (within the lane's half-width + 0.5 m of its centre line)
//              are moved onto the nearest footpath (behind the kerb, outside every building), or dropped. Runs before
//              the street furniture (furniture.js lays tree pits under L.map.trees) and the tree meshes.
//   L.buildNav the AI lane graph (game/nav.js asks the level for it at the game module's create, by which time the
//              building walls are in G.collision): a node per road shape point, a directed edge per segment and travel
//              direction, each with its lane offsets (left of travel, metres; Brisbane drives on the left). Lanes that
//              would put a car (radius RAD) against a building wall or a post in the street (pole, signal, bin, tree)
//              are shifted across the carriageway, merged into one,
//              or, where no line through the carriageway is clear (a service lane under or through a building), the
//              edge is left out. Same interface as the grid levels' nav: nodes, nearestNode, route, lanePoint, loops.
//              It also snaps the police spawn points onto those lanes (inside the playable area, clear of walls) and the
//              respawn points onto footpaths.
//              It also builds the police cruiser's model at the game's create (not in the frame the first unit comes).
//   L.aiGroundY ground height for the police's sight lines, feelers and eyes (game/police.js uses it when the level
//              provides it; the flat levels do not, and keep their fixed heights). L.policeSpawnReach: spawn points
//              further than this from the player are not considered (each costs a sight-line test).
// ?gamefix=0 turns all of it off (the lane graph is still built, from the raw lanes, so police can drive): the
// "before" for every count. Counts: L.gamefix (and G.gamefix).

const NONDRIVE = /^(footway|pedestrian|path|steps|cycleway|track|bridleway|corridor|platform|construction|proposed|raceway)$/;
const SERVICEISH = /^(service|driveway|parking_aisle|alley|living_street|track)$/;
const RAD = 0.955;            // the sedan's collision radius (vehicles: ph.rad)
const CLEAR = RAD + 0.15;     // what an AI lane keeps from a building wall

// a uniform grid of items by bounding box
function grid(size) {
  const m = new Map(), key = (i, j) => i * 65536 + j;
  return {
    add(it, x0, z0, x1, z1) { for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++) for (let j = Math.floor(z0 / size); j <= Math.floor(z1 / size); j++) { const k = key(i, j); let l = m.get(k); if (!l) m.set(k, (l = [])); l.push(it); } },
    near(x, z, r) { const out = new Set(); for (let i = Math.floor((x - r) / size); i <= Math.floor((x + r) / size); i++) for (let j = Math.floor((z - r) / size); j <= Math.floor((z + r) / size); j++) { const l = m.get(key(i, j)); if (l) for (const it of l) out.add(it); } return out; },
  };
}
const drivable = (r) => !r.bridge && !r.tunnel && !NONDRIVE.test(r.cls);

// lane segments of every drivable road, for "is this point in a lane" (trees)
function laneIndex(L, SD) {
  const g = grid(32);
  L.roads.forEach((r, ri) => {
    if (!drivable(r)) return; const R = SD.roads[ri]; if (!R) return;
    const pad = R.width / 2 + 1;
    for (let k = 0; k + 1 < r.pts.length; k++) { const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1]; g.add([ri, k], Math.min(ax, bx) - pad, Math.min(az, bz) - pad, Math.max(ax, bx) + pad, Math.max(az, bz) + pad); }
  });
  // the lane a point stands in (within half-width + pad of a lane centre line), or null
  return (x, z, pad = 0.5) => {
    for (const [ri, k] of g.near(x, z, 0)) {
      const r = L.roads[ri], R = SD.roads[ri], [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < 0.01) continue;
      const t = ((x - ax) * dx + (z - az) * dz) / (l * l); if (t < 0 || t > 1) continue;
      const lat = ((x - ax) * dz - (z - az) * dx) / l;   // + = left of the pts direction (left of h is (cos h, -sin h) = (dz, -dx)/l)
      for (const ln of R.lanes) if (Math.abs(lat - ln.off) < ln.w / 2 + pad) return { ri, k, lane: ln, name: r.name, cls: r.cls };
    }
    return null;
  };
}

// point in any building footprint (rings from map.json)
function buildingIndex(L) {
  const g = grid(32);
  for (const b of L.map.buildings) { const r = b.ring; if (!r || r.length < 3) continue; let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const [x, z] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } g.add(b, x0, z0, x1, z1); }
  const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
  return (x, z, pad = 0) => {
    for (const b of g.near(x, z, pad)) { if (inRing(b.ring, x, z)) return true; if (pad > 0) for (let a = 0; a < 8; a++) if (inRing(b.ring, x + pad * Math.cos(a * Math.PI / 4), z + pad * Math.sin(a * Math.PI / 4))) return true; }
    return false;
  };
}

// ---- 1. trees out of the traffic lanes ------------------------------------------------------------------------------
function fixTrees(G, L, SD, inLane, inBuilding, on) {
  const trees = L.map.trees, st = { total: trees.length, inLaneBefore: 0, moved: 0, dropped: 0, inLaneAfter: 0, ex: [] };
  const flagged = [];
  trees.forEach((t, i) => { const h = inLane(t[0], t[1]); if (h) flagged.push([i, h]); });
  st.inLaneBefore = flagged.length;
  if (!on) { st.inLaneAfter = st.inLaneBefore; return st; }
  const tg = grid(8); trees.forEach((t, i) => tg.add(i, t[0], t[1], t[0], t[1]));
  const crowded = (x, z, self) => { for (const j of tg.near(x, z, 1.6)) if (j !== self && Math.hypot(trees[j][0] - x, trees[j][1] - z) < 1.6) return true; return false; };
  const ok = (x, z, self) => L.surfaceAt(x, z) === 'sidewalk' && !inLane(x, z, 0.8) && !inBuilding(x, z, 0.5) && !crowded(x, z, self);
  const drop = new Set();
  for (const [i, h] of flagged) {
    const [x, z] = trees[i]; let best = null;
    // the kerb runs of nearby roads: a spot in the footpath 0.7-1.4 m behind the kerb, along the run near the tree
    const n = SD.nearestRun(x, z, 30);
    const runs = n ? [n] : [];
    for (const c of runs) for (const ds of [0, 2, -2, 4, -4, 7, -7, 10, -10]) for (const inset of [0.9, 1.3, 0.7, Math.min(2.2, (c.run.walkW || 2) * 0.5)]) {
      const s = c.s + ds; if (s < 0.5 || s > c.run.len - 0.5) continue;
      const p = c.run.at(s, inset); if (!Number.isFinite(p.x)) continue;
      const d = Math.hypot(p.x - x, p.z - z); if (d > 16 || (best && d >= best.d)) continue;
      if (ok(p.x, p.z, i)) best = { x: p.x, z: p.z, d };
    }
    if (best) { const old = [trees[i][0], trees[i][1]]; trees[i][0] = +best.x.toFixed(2); trees[i][1] = +best.z.toFixed(2); tg.add(i, best.x, best.z, best.x, best.z); st.moved++; if (st.ex.length < 12) st.ex.push({ road: h.name, from: old.map((v) => +v.toFixed(1)), to: [trees[i][0], trees[i][1]], d: +best.d.toFixed(1) }); }
    else { drop.add(i); if (st.ex.length < 12) st.ex.push({ road: h.name, from: [+x.toFixed(1), +z.toFixed(1)], dropped: true }); }
  }
  if (drop.size) { const keep = trees.filter((_, i) => !drop.has(i)); trees.length = 0; trees.push(...keep); }
  st.dropped = drop.size;
  for (const t of trees) if (inLane(t[0], t[1])) st.inLaneAfter++;
  return st;
}

// ---- 2. the AI lane graph -----------------------------------------------------------------------------------------
// solids that would touch a car on the lane point (x, z), at car heights over the ground there: building walls, and the
// posts in the street (poles, signals, bins, trees: static circles), as the clearance from the lane point
const isPost = (o) => !o._wall && !o._box && o.tag !== 'vehicle';
function wallClear(C, gy, x, z, r) {
  const y = gy(x, z); let dmin = Infinity;
  for (const o of C.near(x, z, r + 0.5)) {
    if (o.y1 <= y + 0.25 || o.y0 >= y + 1.3) continue;
    let d;
    if (o._wall && o.tag === 'building') { const rx = x - o.ax, rz = z - o.az, t = Math.max(0, Math.min(o.len, rx * o.ux + rz * o.uz)); d = Math.hypot(x - o.ax - o.ux * t, z - o.az - o.uz * t); }
    else if (isPost(o)) d = Math.hypot(x - o.x, z - o.z) - o.r;
    else continue;
    if (d < dmin) dmin = d;
  }
  return { d: dmin };
}
function wallsTouching(C, gy, x, z, r, into, posts) {
  const y = gy(x, z);
  for (const o of C.near(x, z, r + 0.5)) {
    if (o.y1 <= y + 0.25 || o.y0 >= y + 1.3) continue;
    if (isPost(o)) { if (Math.hypot(x - o.x, z - o.z) - o.r < r) posts.add(o); continue; }
    if (!o._wall || o.tag !== 'building') continue;
    const rx = x - o.ax, rz = z - o.az, t = rx * o.ux + rz * o.uz; if (t < -r || t > o.len + r) continue;
    const tc = Math.max(0, Math.min(o.len, t)), d = Math.hypot(x - o.ax - o.ux * tc, z - o.az - o.uz * tc);
    if (d < r) into.add(o);
  }
}

function makeBrisbaneNav(G, L, SD, on, stats) {
  const C = G.collision, gy = G.groundY, t0 = performance.now();
  const nodes = [], byKey = new Map(), key = (p) => Math.round(p[0] * 20) + ',' + Math.round(p[1] * 20);
  const nodeAt = (p) => { const k = key(p); let n = byKey.get(k); if (!n) { n = { id: nodes.length, x: p[0], z: p[1], edges: [] }; nodes.push(n); byKey.set(k, n); } return n; };
  const ns = { roads: 0, segs: 0, lanesBefore: 0, shifted: 0, merged: 0, droppedSeg: 0, droppedService: 0, droppedRoad: 0, wallsBefore: 0, wallsAfter: 0, byCls: {}, ex: [] };
  const wallsB = new Set(), wallsA = new Set(), postsB = new Set(), postsA = new Set();
  const STEP = 2;
  L.roads.forEach((r, ri) => {
    if (!drivable(r)) return; const R = SD.roads[ri]; if (!R || r.pts.length < 2) return;
    ns.roads++;
    for (let k = 0; k + 1 < r.pts.length; k++) {
      const a = r.pts[k], b = r.pts[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz); if (len < 0.05) continue;
      ns.segs++;
      const lx = dz / len, lz = -dx / len;   // left of the pts direction
      const samples = []; for (let s = 0; s <= len + 1e-6; s += Math.min(STEP, len)) samples.push(Math.min(1, s / len)); if (samples[samples.length - 1] < 1) samples.push(1);
      const at = (t, off) => [a[0] + dx * t + lx * off, a[1] + dz * t + lz * off];
      const clearAt = (off) => { let m = Infinity; for (const t of samples) { const [x, z] = at(t, off); const c = wallClear(C, gy, x, z, CLEAR + 0.5); if (c.d < m) m = c.d; if (m < CLEAR) return m; } return m; };
      // the raw lanes (SD), and the walls they touch (the "before")
      const raw = R.lanes.map((ln) => ln.off);
      for (const off of raw) { ns.lanesBefore++; for (const t of samples) { const [x, z] = at(t, off); wallsTouching(C, gy, x, z, RAD, wallsB, postsB); } }
      let lanes = R.lanes.map((ln) => ({ off: ln.off, dir: ln.dir }));
      let dropped = false;
      if (on) {
        // each lane: keep it if it is clear; else the nearest offset in the carriageway (kerb to kerb, a car's radius in)
        // that is clear, then lanes of one direction that land on the same line are merged
        const lim = Math.max(0, R.width / 2 - RAD + 0.25), cand = [];
        for (let o = -lim; o <= lim + 1e-6; o += 0.1) cand.push(+o.toFixed(2));
        const cache = new Map(), clr = (o) => { let v = cache.get(o); if (v === undefined) cache.set(o, (v = clearAt(o))); return v; };
        const out = [];
        for (const ln of lanes) {
          if (clr(ln.off) >= CLEAR) { out.push(ln); continue; }
          let best = null; for (const o of cand) if (clr(o) >= CLEAR && (best === null || Math.abs(o - ln.off) < Math.abs(best - ln.off))) best = o;
          if (best === null) continue;
          ns.shifted++;
          const dup = out.find((q) => q.dir === ln.dir && Math.abs(q.off - best) < 1.5);
          if (dup) { ns.merged++; continue; }
          out.push({ off: best, dir: ln.dir, shifted: +(best - ln.off).toFixed(2) });
        }
        // a direction left with no lane: the segment is not drivable that way
        const dirs = new Set(lanes.map((q) => q.dir));
        for (const d of dirs) if (!out.some((q) => q.dir === d)) { dropped = true; const svc = SERVICEISH.test(r.cls) || !!r.service; ns[svc ? 'droppedService' : 'droppedRoad']++; ns.droppedSeg++; ns.byCls[r.cls] = (ns.byCls[r.cls] || 0) + 1; if (ns.ex.length < 16) ns.ex.push({ road: r.name || '-', cls: r.cls, service: r.service, w: r.width, x: +((a[0] + b[0]) / 2).toFixed(1), z: +((a[1] + b[1]) / 2).toFixed(1), dir: d }); }
        lanes = out;
      }
      for (const ln of lanes) for (const t of samples) { const [x, z] = at(t, ln.off); wallsTouching(C, gy, x, z, RAD, wallsA, postsA); }
      void dropped;
      const A = nodeAt(a), B = nodeAt(b);
      // directed edges: along pts carry the dir +1 lanes, against pts the dir -1 ones; lane offsets left of TRAVEL
      const fw = lanes.filter((q) => q.dir > 0).map((q) => q.off), bw = lanes.filter((q) => q.dir < 0).map((q) => -q.off);
      if (fw.length) A.edges.push({ to: B, len, lanes: fw, ri, k, rev: false, street: null });
      if (bw.length) B.edges.push({ to: A, len, lanes: bw, ri, k, rev: true, street: null });
    }
  });
  ns.wallsBefore = wallsB.size; ns.wallsAfter = wallsA.size; ns.postsBefore = postsB.size; ns.postsAfter = postsA.size;
  // the police's lane on an edge: the one nearest the middle of the road (smallest offset left of travel)
  for (const n of nodes) for (const e of n.edges) e.off = Math.min(...e.lanes);
  // nearestNode: a grid; only nodes with a way out (a search picks a random edge of it)
  const NG = 24, ng = new Map(), gk = (i, j) => i * 65536 + j;
  for (const n of nodes) if (n.edges.length) { const k = gk(Math.floor(n.x / NG), Math.floor(n.z / NG)); let l = ng.get(k); if (!l) ng.set(k, (l = [])); l.push(n); }
  function nearestNode(x, z) {
    const i0 = Math.floor(x / NG), j0 = Math.floor(z / NG); let best = null, bd = Infinity;
    for (let r = 0; r < 200; r++) {
      for (let i = i0 - r; i <= i0 + r; i++) for (let j = j0 - r; j <= j0 + r; j++) {
        if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r) continue;
        const l = ng.get(gk(i, j)); if (l) for (const n of l) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; } }
      }
      if (best && Math.sqrt(bd) < r * NG) break;
    }
    return best;
  }
  // A* over the directed edges (binary heap), memoised per (from, to): the police ask every frame
  const memo = new Map();
  const gsc = new Float64Array(nodes.length), prev = new Int32Array(nodes.length), seen = new Uint32Array(nodes.length); let gen = 0;
  function route(from, to) {
    if (!from || !to) return from ? [from] : [];
    if (from === to) return [from];
    const mk = from.id * 1048576 + to.id, m = memo.get(mk); if (m) return m;
    gen++; const heap = [], push = (f, id) => { heap.push([f, id]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let s = i; if (l < heap.length && heap[l][0] < heap[s][0]) s = l; if (r < heap.length && heap[r][0] < heap[s][0]) s = r; if (s === i) break; [heap[s], heap[i]] = [heap[i], heap[s]]; i = s; } } return top; };
    const h = (n) => Math.hypot(n.x - to.x, n.z - to.z);
    seen[from.id] = gen; gsc[from.id] = 0; prev[from.id] = -1; push(h(from), from.id);
    let found = false, pops = 0;
    while (heap.length && pops++ < 60000) {
      const [, id] = pop(); if (id === to.id) { found = true; break; }
      const n = nodes[id], gn = gsc[id];
      for (const e of n.edges) { const j = e.to.id, nd = gn + e.len; if (seen[j] !== gen || nd < gsc[j]) { seen[j] = gen; gsc[j] = nd; prev[j] = id; push(nd + h(e.to), j); } }
    }
    let path;
    if (found) { path = []; for (let c = to.id; c >= 0; c = prev[c]) path.unshift(nodes[c]); } else path = [from, to];
    if (memo.size > 4000) memo.clear();
    memo.set(mk, path);
    return path;
  }
  // a point on the lane from a to b (left of travel), t along it
  function lanePoint(a, b, t) {
    const e = a.edges.find((q) => q.to === b), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, off = e ? e.off : 0;
    return { x: a.x + dx * t + (dz / l) * off, z: a.z + dz * t - (dx / l) * off };
  }
  // the point `ahead` metres on along the path's lanes from where the car (pos) is beside them (police.js: the graph's
  // edges are a road's shape segments, a few metres long, so aiming at the end of the first one would weave)
  function aimAlong(path, pos, ahead) {
    const segs = [];
    for (let i = 0; i + 1 < path.length && segs.length < 12; i++) { const p = lanePoint(path[i], path[i + 1], 0), q = lanePoint(path[i], path[i + 1], 1); segs.push([p.x, p.z, q.x, q.z]); }
    let bi = 0, bt = 0, bd = Infinity;
    for (let i = 0; i < Math.min(segs.length, 6); i++) {
      const [ax, az, bx, bz] = segs[i], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((pos.x - ax) * dx + (pos.z - az) * dz) / l2)), d = Math.hypot(pos.x - ax - dx * t, pos.z - az - dz * t);
      if (d < bd - 0.01) { bd = d; bi = i; bt = t; }
    }
    if (bd > 20) return { x: segs[0][0], z: segs[0][1] };
    let left = ahead;
    for (let i = bi; i < segs.length; i++) {
      const [ax, az, bx, bz] = segs[i], l = Math.hypot(bx - ax, bz - az), t0 = i === bi ? bt : 0, rem = l * (1 - t0);
      if (rem >= left) { const t = t0 + left / (l || 1); return { x: ax + (bx - ax) * t, z: az + (bz - az) * t }; }
      left -= rem;
    }
    const s = segs[segs.length - 1]; return { x: s[2], z: s[3] };
  }
  ns.nodes = nodes.length; ns.edges = nodes.reduce((s, n) => s + n.edges.length, 0); ns.ms = Math.round(performance.now() - t0);
  stats.lanes = ns;
  return { nodes, nearestNode, route, lanePoint, aimAlong, loops: [], kind: 'lanes', RAD, CLEAR };
}

// ---- 4. police spawn points on the AI lanes; respawn points on footpaths ----------------------------------------------
function fixSpawns(G, L, SD, nav, inBuilding, on, stats) {
  const P = L.playable, C = G.collision, pol = L.spawn.police;
  const inPlay = (x, z, m) => x > P.minX + m && x < P.maxX - m && z > P.minZ + m && z < P.maxZ - m;
  const st = { before: { n: pol.length, offRoad: 0, outside: 0 }, after: null, release: [] };
  for (const s of pol) { if (L.surfaceAt(s.x, s.z) !== 'road') st.before.offRoad++; if (!inPlay(s.x, s.z, 0)) st.before.outside++; }
  if (on) {
    // every directed edge's lane, indexed for snapping
    const eg = grid(16);
    for (const n of nav.nodes) for (const e of n.edges) eg.add([n, e], Math.min(n.x, e.to.x) - 4, Math.min(n.z, e.to.z) - 4, Math.max(n.x, e.to.x) + 4, Math.max(n.z, e.to.z) + 4);
    const out = [], taken = grid(16);
    for (const s of pol) {
      let best = null;
      for (const [n, e] of eg.near(s.x, s.z, 12)) {
        const dx = e.to.x - n.x, dz = e.to.z - n.z, l = Math.hypot(dx, dz); if (l < 6) continue;
        const h = Math.atan2(dx, dz), t = Math.max(0.2, Math.min(0.8, ((s.x - n.x) * dx + (s.z - n.z) * dz) / (l * l)));
        const p = nav.lanePoint(n, e.to, t), d = Math.hypot(p.x - s.x, p.z - s.z) + (Math.cos(h - s.heading) < 0.5 ? 4 : 0);
        if (d < 12 && (!best || d < best.d)) best = { x: p.x, z: p.z, heading: h, d };
      }
      if (!best || !inPlay(best.x, best.z, 20) || L.surfaceAt(best.x, best.z) !== 'road') continue;
      // clear of walls and posts for a car (2.4 m ahead and behind too), and not on top of another spawn point
      const fx = Math.sin(best.heading), fz = Math.cos(best.heading); let clear = true;
      for (const u of [-2.2, 0, 2.2]) { const x = best.x + fx * u, z = best.z + fz * u; if (L.surfaceAt(x, z) !== 'road' || inBuilding(x, z, 0.3)) { clear = false; break; } const y = G.groundY(x, z); for (const o of C.near(x, z, RAD + 0.3)) { if (o.tag === 'vehicle' || o.y1 <= y + 0.25 || o.y0 >= y + 1.3) continue; let d; if (o._wall) { const rx = x - o.ax, rz = z - o.az, tt = Math.max(0, Math.min(o.len, rx * o.ux + rz * o.uz)); d = Math.hypot(x - o.ax - o.ux * tt, z - o.az - o.uz * tt); } else if (o._box) { d = Math.hypot(x - Math.max(o.minX, Math.min(x, o.maxX)), z - Math.max(o.minZ, Math.min(z, o.maxZ))); } else d = Math.hypot(x - o.x, z - o.z) - o.r; if (d < RAD + 0.2) { clear = false; break; } } if (!clear) break; }
      if (!clear) continue;
      let dup = false; for (const q of taken.near(best.x, best.z, 10)) if (Math.hypot(q.x - best.x, q.z - best.z) < 10) { dup = true; break; }
      if (dup) continue;
      const q = { x: +best.x.toFixed(2), z: +best.z.toFixed(2), heading: best.heading }; out.push(q); taken.add(q, q.x, q.z, q.x, q.z);
    }
    pol.length = 0; pol.push(...out);
  }
  st.after = { n: pol.length, offRoad: 0, outside: 0 };
  for (const s of pol) { if (L.surfaceAt(s.x, s.z) !== 'road') st.after.offRoad++; if (!inPlay(s.x, s.z, 0)) st.after.outside++; }
  // respawn points: on a footpath, out of the buildings
  for (const p of L.spawn.release) {
    const before = L.surfaceAt(p.x, p.z); let fixed = false;
    if (on && (before !== 'sidewalk' || inBuilding(p.x, p.z, 0.4))) {
      const n = SD.nearestRun(p.x, p.z, 80);
      if (n) for (const ds of [0, 3, -3, 6, -6, 10, -10]) { const q = n.run.at(Math.max(0.5, Math.min(n.run.len - 0.5, n.s + ds)), Math.min(1.5, (n.run.walkW || 2) * 0.5)); if (L.surfaceAt(q.x, q.z) === 'sidewalk' && !inBuilding(q.x, q.z, 0.4)) { p.x = +q.x.toFixed(2); p.z = +q.z.toFixed(2); p.heading = Math.atan2(q.tx, q.tz); fixed = true; break; } }
    }
    st.release.push({ before, after: L.surfaceAt(p.x, p.z), fixed });
  }
  stats.spawns = st;
}

export function applyGameFixes(G, L, SD) {
  const on = G.params?.gamefix !== '0', t0 = performance.now();
  const stats = { on };
  const inLane = laneIndex(L, SD), inBuilding = buildingIndex(L);
  stats.trees = fixTrees(G, L, SD, inLane, inBuilding, on);
  if (on) { L.aiGroundY = (x, z) => G.groundY(x, z); L.policeSpawnReach = 260; }
  // built when the game module asks (game/nav.js), after the buildings have put their walls in G.collision
  L.buildNav = () => {
    const nav = makeBrisbaneNav(G, L, SD, on, stats);
    fixSpawns(G, L, SD, nav, inBuilding, on, stats);
    G.brisbaneNav = nav;
    // the police cruiser's model is built the first time one is spawned (~130 ms in the frame the first unit arrives):
    // build it now, at the game's create, with the rest of the boot
    if (on) { const t = performance.now(); try { G.vehicles?.info?.('cruiser'); } catch (e) { console.warn('[gamefix] cruiser prewarm: ' + e.message); } stats.prewarmMs = Math.round(performance.now() - t); }
    return nav;
  };
  stats.ms = Math.round(performance.now() - t0);
  L.gamefix = G.gamefix = stats;
  return stats;
}
