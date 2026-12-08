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
//              edge is left out. The clearance counts every static solid (walls, barriers, boxes, posts) and the
//              parked cars, sampled every metre; a lane's offset is then evened out between consecutive segments.
//              The graph is clipped 12 m inside the playable area (its edge is a barrier). One-way streets get an
//              edge against the traffic for the police (5x its length in cost; not motorways or trunk roads), dead
//              ends are joined to another part of the graph up to 30 m away over a clear line of road, and the graph's
//              strongly connected parts are labelled: the rail corridor and the river cut the at-grade roads into
//              islands (the bridges are not drivable), so a route to a goal in another part goes to the nearest node
//              of the start's part instead (path.partial), and parts under 200 nodes are not routed in.
//              Same interface as the grid levels' nav: nodes, nearestNode, route, lanePoint, loops; plus aimAlong,
//              and with the fixes on searchNode, clearLine, compOf (police.js uses them when present).
//              It also snaps the police spawn points onto those lanes (inside the playable area, clear of walls, each
//              tagged with its part of the graph) and the respawn points onto footpaths (or park paths).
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

const NONE = [];
// a uniform grid of items by bounding box
function grid(size) {
  const m = new Map(), key = (i, j) => i * 65536 + j;
  return {
    add(it, x0, z0, x1, z1) { for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++) for (let j = Math.floor(z0 / size); j <= Math.floor(z1 / size); j++) { const k = key(i, j); let l = m.get(k); if (!l) m.set(k, (l = [])); l.push(it); } },
    // each item once, in first-seen order (an array; a single cell is returned as it is)
    near(x, z, r) {
      const i0 = Math.floor((x - r) / size), i1 = Math.floor((x + r) / size), j0 = Math.floor((z - r) / size), j1 = Math.floor((z + r) / size);
      if (i0 === i1 && j0 === j1) return m.get(key(i0, j0)) || NONE;
      const out = new Set();
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = m.get(key(i, j)); if (l) for (let a = 0; a < l.length; a++) out.add(l[a]); }
      return out;
    },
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
const NO_CONTRA = /^(motorway|motorway_link|trunk|trunk_link)$/;   // no police against the traffic on these
const CONTRA_COST = 5;      // a one-way street driven the wrong way (police under lights) costs this many times its length
const STITCH_MAX = 30;      // a dead end is joined to another part of the graph this near, over a clear line of road
const MIN_COMP = 200;       // parts of the graph (strongly connected) smaller than this are not routed to
const PLAY_MARGIN = 12;     // the graph is clipped this far inside the playable area (its edge is a barrier)
const segD = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
// the solids a car on the lane point (x, z) would touch, at car heights over the ground there: every static wall, box
// and post (building walls, barriers, poles, signals, bins, trees), and the parked cars (L.parked, the axis-aligned box the
// engine gives a parked car, 0.1 m fatter, so that a lane passes them with a gap)
function makeSolids(C, gy, parked) {
  const pg = grid(16);
  // (a parked car's collision box is the axis-aligned box round its turned body, 0.1 m fatter here: a car parked
  // diagonally to the axes sticks out much further than a capsule round its length would)
  for (const p of parked) { const c = Math.abs(Math.cos(p.heading)), s = Math.abs(Math.sin(p.heading)), hx = 1.05 * c + 2.5 * s, hz = 1.05 * s + 2.5 * c; pg.add({ minX: p.x - hx, maxX: p.x + hx, minZ: p.z - hz, maxZ: p.z + hz, parked: p }, p.x - hx, p.z - hz, p.x + hx, p.z + hz); }
  // fn(solid, d) for every solid whose surface is within r of the point (d: the distance to it)
  function each(x, z, r, fn) {
    const y = gy(x, z);
    for (const o of C.near(x, z, r + 0.5)) {
      if (o.tag === 'vehicle' || o.y1 <= y + 0.25 || o.y0 >= y + 1.3) continue;
      let d;
      if (o._wall) d = segD(x, z, o.ax, o.az, o.bx, o.bz);
      else if (o._box) { if (o.minX === undefined) continue; d = Math.hypot(x - Math.max(o.minX, Math.min(x, o.maxX)), z - Math.max(o.minZ, Math.min(z, o.maxZ))); }
      else d = Math.hypot(x - o.x, z - o.z) - o.r;
      if (d < r) fn(o, d);
    }
    for (const q of pg.near(x, z, r)) { const d = Math.hypot(x - Math.max(q.minX, Math.min(x, q.maxX)), z - Math.max(q.minZ, Math.min(z, q.maxZ))); if (d < r) fn(q, d); }
  }
  let m;
  const minD = (o, d) => { if (d < m) m = d; };
  const clearance = (x, z, r) => { m = Infinity; each(x, z, r, minD); return m; };
  const kind = (o) => (o.parked ? 'parked' : o._wall ? (o.tag === 'building' ? 'wall' : 'otherWall') : o._box ? 'box' : 'post');
  return { each, clearance, kind };
}

function makeBrisbaneNav(G, L, SD, on, stats) {
  const C = G.collision, gy = G.groundY, t0 = performance.now(), P = L.playable;
  const inPlay = (x, z, m = PLAY_MARGIN) => x > P.minX + m && x < P.maxX - m && z > P.minZ + m && z < P.maxZ - m;
  const S = makeSolids(C, gy, on ? L.parked : []);
  const nodes = [], byKey = new Map(), key = (p) => Math.round(p[0] * 20) + ',' + Math.round(p[1] * 20);
  const nodeAt = (p) => { const k = key(p); let n = byKey.get(k); if (!n) { n = { id: nodes.length, x: p[0], z: p[1], edges: [] }; nodes.push(n); byKey.set(k, n); } return n; };
  const ns = { roads: 0, segs: 0, clipped: 0, lanesBefore: 0, shifted: 0, merged: 0, droppedSeg: 0, droppedService: 0, droppedRoad: 0, contra: 0, stitched: 0, byCls: {}, ex: [] };
  // the solids touching a car on the lanes (in the playable area), by kind: before (the raw lanes) and after
  const touchB = new Map(), touchA = new Map(), note = (into) => (o, d) => { if (d < RAD) into.set(o, S.kind(o)); }, noteB = note(touchB), noteA = note(touchA);
  const STEP = 1;
  L.roads.forEach((r, ri) => {
    if (!drivable(r)) return; const R = SD.roads[ri]; if (!R || r.pts.length < 2) return;
    ns.roads++;
    const recs = [];   // this road's segments, for the smoothing below
    for (let k = 0; k + 1 < r.pts.length; k++) {
      const a = r.pts[k], b = r.pts[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz); if (len < 0.05) continue;
      ns.segs++;
      const play = inPlay(a[0], a[1]) && inPlay(b[0], b[1]);
      if (on && !play) { ns.clipped++; continue; }   // (outside the playable area, or crossing its edge: the barrier)
      const lx = dz / len, lz = -dx / len;   // left of the pts direction
      const samples = []; for (let s = 0; s <= len + 1e-6; s += Math.min(STEP, len)) samples.push(Math.min(1, s / len)); if (samples[samples.length - 1] < 1) samples.push(1);
      const at = (t, off) => [a[0] + dx * t + lx * off, a[1] + dz * t + lz * off];
      const clearAt = (off) => { let mm = Infinity; for (const t of samples) { const [x, z] = at(t, off); const c = S.clearance(x, z, CLEAR + 0.5); if (c < mm) mm = c; if (mm < CLEAR) return mm; } return mm; };
      const raw = R.lanes.map((ln) => ln.off);
      if (play) for (const off of raw) { ns.lanesBefore++; for (const t of samples) { const [x, z] = at(t, off); S.each(x, z, RAD, noteB); } }
      let lanes = R.lanes.map((ln, j) => ({ off: ln.off, dir: ln.dir, src: j }));
      let clr = null;
      const dirs = new Set(lanes.map((q) => q.dir));
      if (on) {
        // each lane: keep it if it is clear; else the nearest offset in the carriageway (kerb to kerb, a car's radius in)
        // that is clear, then lanes of one direction that land on the same line are merged
        const lim = Math.max(0, R.width / 2 - RAD - 0.2), cand = [];   // (a car's side at least 0.2 m off the kerb)
        for (let o = -lim; o <= lim + 1e-6; o += 0.1) cand.push(+o.toFixed(2));
        const cache = new Map(); clr = (o) => { let v = cache.get(o); if (v === undefined) cache.set(o, (v = clearAt(o))); return v; };
        const out = [];
        for (const ln of lanes) {
          if (clr(ln.off) >= CLEAR) { out.push(ln); continue; }
          let best = null; for (const o of cand) if (clr(o) >= CLEAR && (best === null || Math.abs(o - ln.off) < Math.abs(best - ln.off))) best = o;
          if (best === null) continue;
          ns.shifted++;
          const dup = out.find((q) => q.dir === ln.dir && Math.abs(q.off - best) < 1.5);
          if (dup) { ns.merged++; continue; }
          out.push({ off: best, dir: ln.dir, src: ln.src, shifted: +(best - ln.off).toFixed(2) });
        }
        // a direction left with no lane: the segment is not drivable that way
        for (const d of dirs) if (!out.some((q) => q.dir === d)) { const svc = SERVICEISH.test(r.cls) || !!r.service; ns[svc ? 'droppedService' : 'droppedRoad']++; ns.droppedSeg++; ns.byCls[r.cls] = (ns.byCls[r.cls] || 0) + 1; if (ns.ex.length < 16) ns.ex.push({ road: r.name || '-', cls: r.cls, service: r.service, w: r.width, x: +((a[0] + b[0]) / 2).toFixed(1), z: +((a[1] + b[1]) / 2).toFixed(1), dir: d }); }
        lanes = out;
      }
      recs.push({ k, a, b, len, play, samples, at, lanes, dirs, clr });
    }
    // lanes shifted segment by segment jump across the road between one segment and the next (a car weaves): where two
    // consecutive segments put a lane more than 1 m apart, both take one offset that is clear on both, if there is one
    // (the other's, or the middle), the one nearer the lane's own line
    if (on) for (let pass = 0; pass < 2; pass++) for (let i = 0; i + 1 < recs.length; i++) {
      const s1 = recs[i], s2 = recs[i + 1]; if (s2.k !== s1.k + 1 || !s1.clr || !s2.clr) continue;
      for (const q of s1.lanes) {
        const w = s2.lanes.find((x) => x.src === q.src && x.dir === q.dir); if (!w || Math.abs(w.off - q.off) <= 1) continue;
        const own = R.lanes[q.src].off, opts = [w.off, q.off, +((w.off + q.off) / 2).toFixed(1)].filter((o) => s1.clr(o) >= CLEAR && s2.clr(o) >= CLEAR).sort((x, y) => Math.abs(x - own) - Math.abs(y - own));
        if (!opts.length) continue;
        q.off = w.off = opts[0]; ns.smoothed = (ns.smoothed || 0) + 1;
      }
    }
    for (const { k, a, b, len, play, samples, at, lanes, dirs } of recs) {
      if (play) for (const ln of lanes) for (const t of samples) { const [x, z] = at(t, ln.off); S.each(x, z, RAD, noteA); }
      const A = nodeAt(a), B = nodeAt(b);
      // directed edges: along pts carry the dir +1 lanes, against pts the dir -1 ones; lane offsets left of TRAVEL
      const fw = lanes.filter((q) => q.dir > 0).map((q) => q.off), bw = lanes.filter((q) => q.dir < 0).map((q) => -q.off);
      if (fw.length) A.edges.push({ to: B, len, cost: len, lanes: fw, ri, k, rev: false, street: null });
      if (bw.length) B.edges.push({ to: A, len, cost: len, lanes: bw, ri, k, rev: true, street: null });
      // a one-way street: the police (under lights) may drive it against the traffic, at a cost, so that the one-way
      // CBD grid does not cut the graph into pieces (Brisbane has no civilian traffic to meet)
      if (on && dirs.size === 1 && lanes.length && !NO_CONTRA.test(r.cls)) {
        const d = [...dirs][0], offs = lanes.map((q) => (d > 0 ? -q.off : q.off));
        if (d > 0) B.edges.push({ to: A, len, cost: len * CONTRA_COST, lanes: offs, ri, k, rev: true, contra: true, street: null });
        else A.edges.push({ to: B, len, cost: len * CONTRA_COST, lanes: offs, ri, k, rev: false, contra: true, street: null });
        ns.contra++;
      }
    }
  });
  const count = (m) => { const o = { total: m.size }; for (const v of m.values()) o[v] = (o[v] || 0) + 1; return o; };
  ns.touchBefore = count(touchB); ns.touchAfter = count(touchA);
  ns.wallsBefore = ns.touchBefore.wall || 0; ns.wallsAfter = ns.touchAfter.wall || 0;
  ns.postsBefore = ns.touchBefore.post || 0; ns.postsAfter = ns.touchAfter.post || 0;

  // dead ends joined to a nearby part of the graph over a clear line of road (the data has short gaps where ways meet
  // off a shared node)
  if (on) {
    const par = new Int32Array(nodes.length).map((_, i) => i), f = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    const nb = nodes.map(() => new Set());
    for (const n of nodes) for (const e of n.edges) { nb[n.id].add(e.to.id); nb[e.to.id].add(n.id); const x = f(n.id), y = f(e.to.id); if (x !== y) par[x] = y; }
    const ngr = grid(16); for (const n of nodes) ngr.add(n, n.x, n.z, n.x, n.z);
    const lineOk = (p, q) => {
      const l = Math.hypot(q.x - p.x, q.z - p.z), k = Math.max(1, Math.ceil(l)); let py = gy(p.x, p.z);
      for (let i = 0; i <= k; i++) {
        const x = p.x + (q.x - p.x) * (i / k), z = p.z + (q.z - p.z) * (i / k), y = gy(x, z);
        if (L.surfaceAt(x, z) !== 'road' || Math.abs(y - py) > 0.4 || S.clearance(x, z, RAD) < RAD) return false;
        py = y;
      }
      return true;
    };
    for (const n of nodes) {
      if (nb[n.id].size !== 1 || !inPlay(n.x, n.z)) continue;
      const cands = [...ngr.near(n.x, n.z, STITCH_MAX)].filter((m) => m !== n && f(m.id) !== f(n.id)).map((m) => [Math.hypot(m.x - n.x, m.z - n.z), m]).filter((c) => c[0] <= STITCH_MAX).sort((p, q) => p[0] - q[0]).slice(0, 6);
      for (const [d, m] of cands) {
        if (!lineOk(n, m)) continue;
        n.edges.push({ to: m, len: d, cost: d * 1.5, lanes: [0], stitch: true, street: null });
        m.edges.push({ to: n, len: d, cost: d * 1.5, lanes: [0], stitch: true, street: null });
        nb[n.id].add(m.id); nb[m.id].add(n.id); par[f(n.id)] = f(m.id); ns.stitched++;
        if (ns.stitchEx === undefined) ns.stitchEx = []; if (ns.stitchEx.length < 8) ns.stitchEx.push([Math.round(n.x), Math.round(n.z), +d.toFixed(1)]);
        break;
      }
    }
  }
  // the police's lane on an edge: the one nearest the middle of the road (smallest offset left of travel)
  // (of an edge's lanes the one nearest the road surface along its length, and of those the one nearest the middle
  // of the carriageway: on a two-way street the one nearest the centre line, on a wide one-way street a middle lane,
  // not one against the kerb and its posts; of two equally near, the left one. A lane only part on the road, as where
  // the street's centre line hugs a car park or the footpath, is the worse lane whichever side it is)
  let ne = 0;
  // how far a lane is from the road surface, on average along it (m, 0 = on it; to 6: a point is as far as the
  // nearest road surface across the lane's width)
  const roadGap = (a, b, off) => {
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, k = Math.max(1, Math.ceil(l / 2)), px = dz / l, pz = -dx / l; let sum = 0;
    for (let i = 0; i <= k; i++) {
      const t = i / k, x = a.x + dx * t + px * off, z = a.z + dz * t + pz * off; let g = 7;
      for (let m = 0; m <= 6 && g === 7; m++) if (L.surfaceAt(x + px * m, z + pz * m) === 'road' || L.surfaceAt(x - px * m, z - pz * m) === 'road') g = m;
      sum += g;
    }
    return sum / (k + 1);
  };
  for (const n of nodes) for (const e of n.edges) {
    if (!on) e.off = Math.min(...e.lanes);
    else if (e.lanes.length === 1) e.off = e.lanes[0];
    else {
      const fr = e.lanes.map((o) => roadGap(n, e.to, o)), top = Math.min(...fr); let best = null;
      e.lanes.forEach((o, i) => { if (fr[i] > top + 0.3) return; if (best === null || Math.abs(o) < Math.abs(best) - 1e-6 || (Math.abs(Math.abs(o) - Math.abs(best)) <= 1e-6 && o > best)) best = o; });
      e.off = best;
    }
    e.id = ne++; e.from = n; e.hd = Math.atan2(e.to.x - n.x, e.to.z - n.z);
  }

  // strongly connected parts (Tarjan, iterative): a route from one part to another may not exist
  const nn = nodes.length, idx = new Int32Array(nn).fill(-1), low = new Int32Array(nn), onst = new Uint8Array(nn), comp = new Int32Array(nn).fill(-1), stk = [];
  let ix = 0, nc = 0;
  for (let s0 = 0; s0 < nn; s0++) {
    if (idx[s0] >= 0) continue;
    const cs = [[s0, 0]]; idx[s0] = low[s0] = ix++; stk.push(s0); onst[s0] = 1;
    while (cs.length) {
      const top = cs[cs.length - 1], v = top[0], es = nodes[v].edges;
      if (top[1] < es.length) { const w = es[top[1]++].to.id; if (idx[w] < 0) { idx[w] = low[w] = ix++; stk.push(w); onst[w] = 1; cs.push([w, 0]); } else if (onst[w] && idx[w] < low[v]) low[v] = idx[w]; }
      else { cs.pop(); if (cs.length) { const p = cs[cs.length - 1][0]; if (low[v] < low[p]) low[p] = low[v]; } if (low[v] === idx[v]) { let w; do { w = stk.pop(); onst[w] = 0; comp[w] = nc; } while (w !== v); nc++; } }
    }
  }
  const csize = new Int32Array(nc); for (let i = 0; i < nn; i++) csize[comp[i]]++;
  for (const n of nodes) { n.comp = comp[n.id]; n.sig = !on || csize[n.comp] >= MIN_COMP; }
  { const sizes = [...csize].sort((p, q) => q - p); ns.parts = { n: nc, sig: sizes.filter((v) => v >= MIN_COMP).length, largest: sizes.slice(0, 6), inSig: nodes.filter((n) => n.sig && n.edges.length).length }; }

  // nearestNode: a grid; only nodes with a way out, in a part of the graph worth routing in; `comp`: in that part only
  const NG = 24, ng = new Map(), gk = (i, j) => i * 65536 + j;
  for (const n of nodes) if (n.edges.length && n.sig) { const k = gk(Math.floor(n.x / NG), Math.floor(n.z / NG)); let l = ng.get(k); if (!l) ng.set(k, (l = [])); l.push(n); }
  function nearestNode(x, z, comp = -1) {
    const i0 = Math.floor(x / NG), j0 = Math.floor(z / NG); let best = null, bd = Infinity;
    for (let r = 0; r < 200; r++) {
      for (let i = i0 - r; i <= i0 + r; i++) for (let j = j0 - r; j <= j0 + r; j++) {
        if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r) continue;
        const l = ng.get(gk(i, j)); if (l) for (const n of l) { if (comp >= 0 && n.comp !== comp) continue; const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; } }
      }
      if (best && Math.sqrt(bd) < r * NG) break;
    }
    return best;
  }
  // A* over the directed edges (binary heap; the state is the edge being driven, so that a route never turns back on the
  // edge it came along, which no car can: a dead-end spur is a hairpin there and back; and a sharp turn costs a little),
  // memoised per (from, to): the police ask every frame. A goal in another part of the graph (no route there): the
  // route goes to that part's nearest node to it instead (path.partial). Only if no route avoids turning back (a
  // dead end is the only way) is one that does allowed.
  const memo = new Map();
  const edgeList = []; for (const n of nodes) for (const e of n.edges) edgeList[e.id] = e;
  const gsc = new Float64Array(ne), prevE = new Int32Array(ne), seen = new Uint32Array(ne); let gen = 0;
  const TURN_MID = 1.8, TURN_HARD = 2.4;   // radians
  function search(from, to, strict) {
    gen++; const heap = [], push = (f, id) => { heap.push([f, id]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let s = i; if (l < heap.length && heap[l][0] < heap[s][0]) s = l; if (r < heap.length && heap[r][0] < heap[s][0]) s = r; if (s === i) break; [heap[s], heap[i]] = [heap[i], heap[s]]; i = s; } } return top; };
    const h = (n) => Math.hypot(n.x - to.x, n.z - to.z);
    for (const e of from.edges) { const g = e.cost ?? e.len; seen[e.id] = gen; gsc[e.id] = g; prevE[e.id] = -1; push(g + h(e.to), e.id); }
    let pops = 0;
    while (heap.length && pops++ < 150000) {
      const [, id] = pop(), e1 = edgeList[id], b = e1.to; if (b === to) { const es = []; for (let c = id; c >= 0; c = prevE[c]) es.push(edgeList[c]); es.reverse(); return [from, ...es.map((q) => q.to)]; }
      const gn = gsc[id];
      for (const e2 of b.edges) {
        let da = Math.abs(e2.hd - e1.hd); if (da > Math.PI) da = 2 * Math.PI - da;
        if (strict && e2.to === e1.from) continue;
        const nd = gn + (e2.cost ?? e2.len) + (on ? (da > TURN_HARD ? 600 : da > TURN_MID ? 30 : 0) : 0), j = e2.id;
        if (seen[j] !== gen || nd < gsc[j]) { seen[j] = gen; gsc[j] = nd; prevE[j] = id; push(nd + h(e2.to), j); }
      }
    }
    return null;
  }
  function route(from, to) {
    if (!from || !to) return from ? [from] : [];
    let partial = false;
    if (on && from.comp !== to.comp) { const t2 = nearestNode(to.x, to.z, from.comp); if (t2) { to = t2; partial = true; } }
    if (from === to) { const p = [from]; if (partial) p.partial = true; return p; }
    const mk = from.id * 1048576 + to.id, m = memo.get(mk); if (m) return m;
    let path = on ? (search(from, to, true) || search(from, to, false)) : null;
    if (!on) path = search(from, to, false);
    if (!path) { if (on) { path = [from]; partial = true; } else path = [from, to]; }   // (cannot happen within one strongly connected part)
    if (partial) path.partial = true;
    if (memo.size > 4000) memo.clear();
    memo.set(mk, path);
    return path;
  }
  // a point on the lane from a to b (left of travel), t along it
  function lanePoint(a, b, t) {
    const e = a.edges.find((q) => q.to === b), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, off = e ? e.off : 0;
    return { x: a.x + dx * t + (dz / l) * off, z: a.z + dz * t - (dx / l) * off };
  }
  // the lane's ends on an edge (cached on it)
  function ends(e) {
    if (e.p0) return e;
    const a = e.from, b = e.to, dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, off = e.off;
    e.p0 = { x: a.x + (dz / l) * off, z: a.z - (dx / l) * off }; e.p1 = { x: b.x + (dz / l) * off, z: b.z - (dx / l) * off }; e.ux = dx / l; e.uz = dz / l; e.ll = l;
    return e;
  }
  // The turn from one lane onto the next at a node: the lanes of the two edges do not meet (other offsets, another
  // road, another heading), and a car steered along them jumps the gap, or cuts the corner into the post standing
  // there. The join is a smooth curve (a cubic from `k1` m before the end of the first lane to `k2` m into the next,
  // as wide as the lanes allow, and clear of every solid by a car's radius, else a tighter one), or straight from
  // lane to lane if none is clear. { k1, k2, pts: the curve from the first lane's trimmed end to the next's start }
  const corners = new Map(), FILLETS = [8, 5, 3, 1.5];
  function corner(e1, e2) {
    const key = e1.id * 262144 + e2.id; let c = corners.get(key); if (c) return c;
    const P1 = e1.p1, P2 = e2.p0, gap = Math.hypot(P2.x - P1.x, P2.z - P1.z), cosT = e1.ux * e2.ux + e1.uz * e2.uz;
    if (gap < 0.2 && cosT > 0.99) c = { k1: 0, k2: 0, pts: [] };
    else {
      for (const K of FILLETS) {
        const k1 = Math.min(K, e1.ll * 0.5), k2 = Math.min(K, e2.ll * 0.5);
        const A = { x: P1.x - e1.ux * k1, z: P1.z - e1.uz * k1 }, B = { x: P2.x + e2.ux * k2, z: P2.z + e2.uz * k2 };
        const ch = Math.hypot(B.x - A.x, B.z - A.z), hh = ch * 0.4, n = Math.max(3, Math.ceil(ch / 1.5));
        const c1 = { x: A.x + e1.ux * hh, z: A.z + e1.uz * hh }, c2 = { x: B.x - e2.ux * hh, z: B.z - e2.uz * hh }, pts = [A];
        let ok = true;
        for (let i = 1; i < n && ok; i++) {
          const t = i / n, u = 1 - t, w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
          const x = w0 * A.x + w1 * c1.x + w2 * c2.x + w3 * B.x, z = w0 * A.z + w1 * c1.z + w2 * c2.z + w3 * B.z;
          if (S.clearance(x, z, RAD + 0.4) < RAD + 0.1) ok = false; else pts.push({ x, z });
        }
        if (ok) { pts.push(B); c = { k1, k2, pts }; break; }
      }
      if (!c) c = { k1: 0, k2: 0, pts: [P1, P2] };
    }
    corners.set(key, c); return c;
  }
  // the path's lanes as segments (the lanes joined by their corners), and where the car (pos) is beside them:
  // { segs, bi (segment), bt (t on it), bd (distance) }; `max` edges of the path
  function onPath(path, pos, max = 12) {
    const segs = [], tag = [], es = [], cnt = Math.min(path.length - 1, max);
    for (let i = 0; i < cnt; i++) { const e = path[i].edges.find((q) => q.to === path[i + 1]); if (!e) break; es.push(ends(e)); }
    for (let i = 0; i < es.length; i++) {
      const e = es[i], ts = i > 0 ? corner(es[i - 1], e).k2 : 0, cn = i + 1 < es.length ? corner(e, es[i + 1]) : null, te = cn ? cn.k1 : 0;
      segs.push([e.p0.x + e.ux * ts, e.p0.z + e.uz * ts, e.p1.x - e.ux * te, e.p1.z - e.uz * te]); tag.push(i);
      if (cn) for (let j = 0; j + 1 < cn.pts.length; j++) { const p = cn.pts[j], q = cn.pts[j + 1]; if (Math.abs(q.x - p.x) + Math.abs(q.z - p.z) > 0.05) { segs.push([p.x, p.z, q.x, q.z]); tag.push(i); } }
    }
    let bi = 0, bt = 0, bd = Infinity;
    for (let i = 0; i < segs.length && tag[i] < 6; i++) {
      const [ax, az, bx, bz] = segs[i], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((pos.x - ax) * dx + (pos.z - az) * dz) / l2)), d = Math.hypot(pos.x - ax - dx * t, pos.z - az - dz * t);
      if (d < bd - 0.01) { bd = d; bi = i; bt = t; }
    }
    // (a car still short of the path's first lane (on the edge that leads to its start node) is not beside the path further
    // on, where it comes back past the car: a route that turns round, or goes round the block, runs back alongside the start.
    // Steered at that later part, the car cuts across the footpath and the lot or verge beside the road for it. It is at
    // the start of the path until it has driven up to it: when the nearest part is more than 15 m of path past where the
    // car's own distance to the start would put it.)
    if (on && bi > 0) {
      const [ax, az, bx, bz] = segs[0], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, d0 = Math.hypot(pos.x - ax, pos.z - az);
      if (((pos.x - ax) * dx + (pos.z - az) * dz) / l < 0) {
        let cum = 0; for (let i = 0; i < bi; i++) cum += Math.hypot(segs[i][2] - segs[i][0], segs[i][3] - segs[i][1]);
        cum += bt * Math.hypot(segs[bi][2] - segs[bi][0], segs[bi][3] - segs[bi][1]);
        if (cum - d0 > 15) { bi = 0; bt = 0; bd = d0; }
      }
    }
    return { segs, bi, bt, bd };
  }
  // the point `ahead` metres on along the path's lanes from where the car (pos) is beside them (police.js: the graph's
  // edges are a road's shape segments, a few metres long, so aiming at the end of the first one would weave)
  function aimAlong(path, pos, ahead) {
    const { segs, bi, bt, bd } = onPath(path, pos);
    if (!segs.length) return path.length ? { x: path[0].x, z: path[0].z } : { x: pos.x, z: pos.z };
    if (bd > 20) return { x: segs[0][0], z: segs[0][1] };
    const pointAt = (dist) => {
      let left = dist;
      for (let i = bi; i < segs.length; i++) {
        const [ax, az, bx, bz] = segs[i], l = Math.hypot(bx - ax, bz - az), t0 = i === bi ? bt : 0, rem = l * (1 - t0);
        if (rem >= left) { const t = t0 + left / (l || 1); return { x: ax + (bx - ax) * t, z: az + (bz - az) * t }; }
        left -= rem;
      }
      const q = segs[segs.length - 1]; return { x: q[2], z: q[3] };
    };
    // (a car steered at a point far along the lane cuts the corner: into the post or the wall standing on the inside
    // of it. The aim is the furthest point, up to `ahead` on, that the car can drive straight at with room to spare;
    // a car already beside a solid, off its lane, takes the full distance)
    let aim = pointAt(ahead);
    if (!on || bd > 3) return aim;
    for (const f of [1, 0.75, 0.55, 0.4, 0.28]) {
      aim = pointAt(Math.max(3, ahead * f));
      const dx = aim.x - pos.x, dz = aim.z - pos.z, l = Math.hypot(dx, dz); let ok = true;
      for (let q = 2.5; q < l && ok; q += 1.5) if (S.clearance(pos.x + (dx * q) / l, pos.z + (dz * q) / l, RAD + 0.5) < RAD + 0.08) ok = false;
      if (ok) break;
    }
    return aim;
  }
  // how far the path turns (radians, the largest heading change from the car's segment) within `dist` metres on: the
  // police slow for a junction turn instead of cutting across its corner at speed
  function turnAhead(path, pos, dist) {
    const { segs, bi, bt, bd } = onPath(path, pos, 30);
    if (segs.length < 2 || bd > 20) return 0;
    const hd = (q) => Math.atan2(q[2] - q[0], q[3] - q[1]), h0 = hd(segs[bi]);
    let left = dist, turn = 0;
    for (let i = bi; i < segs.length && left > 0; i++) {
      const q = segs[i], l = Math.hypot(q[2] - q[0], q[3] - q[1]);
      if (l > 0.5) { let d = hd(q) - h0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; turn = Math.max(turn, Math.abs(d)); }
      left -= i === bi ? l * (1 - bt) : l;
    }
    return turn;
  }
  // where a searching unit goes next (police.js): a node 60-150 m on along the lanes from the car, by a random walk
  // that does not turn back or go against a one-way street, in the car's part of the graph
  function searchNode(pos, rng) {
    const start = nearestNode(pos.x, pos.z); if (!start) return null;
    const want = 60 + rng() * 90; let cur = start, prv = null, dist = 0, good = start;
    const ways = (n) => n.edges.filter((e) => !e.contra && !e.stitch && e.to.comp === start.comp).length;
    for (let i = 0; i < 400 && dist < want; i++) {
      let opts = cur.edges.filter((e) => e.to !== prv && !e.contra && e.to.comp === start.comp);
      if (!opts.length) break;   // (a dead end: not into it)
      const e = opts[Math.floor(rng() * opts.length) % opts.length]; dist += e.len; prv = cur; cur = e.to;
      if (ways(cur) >= 2) good = cur;
    }
    // (end on a node with a way on, not in a dead-end stub: the last one passed)
    return ways(cur) >= 2 ? cur : good;
  }
  // a straight run from a to b on the road all the way, the car's width of it (police.js drives straight at a goal only
  // then, and not from off the road): every 2 m, past the first 3 m (the car itself) and short of the last 8 m (the goal
  // may stand on the footpath); 1.3 m to either side of the line too
  function clearLine(a, b) {
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, px = (b.z - a.z) / l, pz = -(b.x - a.x) / l;
    if (on && L.surfaceAt(a.x, a.z) !== 'road') return false;
    for (let s = 3; s < l - 8; s += 2) {
      const x = a.x + ((b.x - a.x) * s) / l, z = a.z + ((b.z - a.z) * s) / l;
      if (L.surfaceAt(x, z) !== 'road') return false;
      if (on && (L.surfaceAt(x + px * 1.3, z + pz * 1.3) !== 'road' || L.surfaceAt(x - px * 1.3, z - pz * 1.3) !== 'road')) return false;
    }
    return true;
  }
  // how far (m) the car is from the path's lanes
  const laneDev = (path, pos) => onPath(path, pos).bd;
  const compOf = (x, z) => nearestNode(x, z)?.comp ?? -1;
  // where a car on the road starts its route: the end of the lane it is driving along (the edge nearest it that runs
  // the way it faces), not the nearest node, which flips between the two sides of a road (or a node behind it) as the
  // car moves, and a route from a node behind sends it round the block, again and again
  const eg = grid(16);
  for (const n of nodes) if (n.sig) for (const e of n.edges) if (!e.stitch && e.to.comp === n.comp) eg.add([n, e], Math.min(n.x, e.to.x), Math.min(n.z, e.to.z), Math.max(n.x, e.to.x), Math.max(n.z, e.to.z));
  function startNode(x, z, heading, goal = null) {
    const fx = Math.sin(heading), fz = Math.cos(heading); let best = null, bs = Infinity;
    for (const [n, e] of eg.near(x, z, 12)) {
      const dx = e.to.x - n.x, dz = e.to.z - n.z, l = Math.hypot(dx, dz) || 1, al = (dx * fx + dz * fz) / l;
      if (al < 0.3) continue;
      const p0 = lanePoint(n, e.to, 0), p1 = lanePoint(n, e.to, 1), d = segD(x, z, p0.x, p0.z, p1.x, p1.z) + (e.contra ? 3 : 0) + (1 - al) * 4;
      if (d < 12 && d < bs) { bs = d; best = e.to; }
    }
    best = best || nearestNode(x, z);
    // (off the lanes, e.g. on a verge between two parts of the graph: the goal's part, if a node of it is near)
    if (goal && best && best.comp !== goal.comp) { const g = nearestNode(x, z, goal.comp); if (g && Math.hypot(g.x - x, g.z - z) < 40) best = g; }
    return best;
  }
  // metres of road from a car (x, z, facing heading) to (gx, gz) (Infinity: not that way, another part of the graph)
  function routeLen(x, z, heading, gx, gz) {
    const to = nearestNode(gx, gz), from = startNode(x, z, heading, to), p = route(from, to); if (p.partial) return Infinity;
    let l = 0; for (let i = 0; i + 1 < p.length; i++) l += p[i].edges.find((e) => e.to === p[i + 1]).len; return l;
  }
  ns.nodes = nodes.length; ns.edges = nodes.reduce((s, n) => s + n.edges.length, 0); ns.ms = Math.round(performance.now() - t0);
  stats.lanes = ns;
  const nav = { nodes, nearestNode, route, lanePoint, aimAlong, loops: [], kind: 'lanes', RAD, CLEAR };
  if (on) Object.assign(nav, { searchNode, clearLine, compOf, turnAhead, startNode, routeLen, laneDev });
  return nav;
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
    for (const n of nav.nodes) for (const e of n.edges) if (!e.contra && !e.stitch && n.sig && e.to.comp === n.comp) eg.add([n, e], Math.min(n.x, e.to.x) - 4, Math.min(n.z, e.to.z) - 4, Math.max(n.x, e.to.x) + 4, Math.max(n.z, e.to.z) + 4);
    const out = [], taken = grid(16);
    for (const s of pol) {
      let best = null;
      for (const [n, e] of eg.near(s.x, s.z, 12)) {
        const dx = e.to.x - n.x, dz = e.to.z - n.z, l = Math.hypot(dx, dz); if (l < 6) continue;
        const h = Math.atan2(dx, dz), t = Math.max(0.2, Math.min(0.8, ((s.x - n.x) * dx + (s.z - n.z) * dz) / (l * l)));
        const p = nav.lanePoint(n, e.to, t), d = Math.hypot(p.x - s.x, p.z - s.z) + (Math.cos(h - s.heading) < 0.5 ? 4 : 0);
        if (d < 12 && (!best || d < best.d)) best = { x: p.x, z: p.z, heading: h, d, comp: n.comp };
      }
      if (!best || !inPlay(best.x, best.z, 20) || L.surfaceAt(best.x, best.z) !== 'road') continue;
      // clear of walls and posts for a car (2.4 m ahead and behind too), and not on top of another spawn point
      const fx = Math.sin(best.heading), fz = Math.cos(best.heading); let clear = true;
      for (const u of [-2.2, 0, 2.2]) { const x = best.x + fx * u, z = best.z + fz * u; if (L.surfaceAt(x, z) !== 'road' || inBuilding(x, z, 0.3)) { clear = false; break; } const y = G.groundY(x, z); for (const o of C.near(x, z, RAD + 0.3)) { if (o.tag === 'vehicle' || o.y1 <= y + 0.25 || o.y0 >= y + 1.3) continue; let d; if (o._wall) { const rx = x - o.ax, rz = z - o.az, tt = Math.max(0, Math.min(o.len, rx * o.ux + rz * o.uz)); d = Math.hypot(x - o.ax - o.ux * tt, z - o.az - o.uz * tt); } else if (o._box) { d = Math.hypot(x - Math.max(o.minX, Math.min(x, o.maxX)), z - Math.max(o.minZ, Math.min(z, o.maxZ))); } else d = Math.hypot(x - o.x, z - o.z) - o.r; if (d < RAD + 0.2) { clear = false; break; } } if (!clear) break; }
      if (!clear) continue;
      let dup = false; for (const q of taken.near(best.x, best.z, 10)) if (Math.hypot(q.x - best.x, q.z - best.z) < 10) { dup = true; break; }
      if (dup) continue;
      // (comp: police.js prefers spawn points in the player's part of the graph)
      const q = { x: +best.x.toFixed(2), z: +best.z.toFixed(2), heading: best.heading, comp: best.comp }; out.push(q); taken.add(q, q.x, q.z, q.x, q.z);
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
      // (no footpath along the nearest kerb there: the nearest footpath or park path round the point, clear of buildings and solids)
      if (!fixed) for (let r = 1; r <= 150 && !fixed; r += 1) for (let a = 0; a < 24; a++) {
        const x = p.x + r * Math.cos((a * Math.PI) / 12), z = p.z + r * Math.sin((a * Math.PI) / 12);
        const sf = L.surfaceAt(x, z); if ((sf !== 'sidewalk' && sf !== 'path') || inBuilding(x, z, 0.6) || !inPlay(x, z, 20)) continue;
        if ([[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]].some(([u, v]) => L.surfaceAt(x + u, z + v) !== sf)) continue;   // (not on its edge)
        let blocked = false; const y = G.groundY(x, z); for (const o of C.near(x, z, 1)) { if (o.tag === 'vehicle' || o.y1 <= y + 0.25 || o.y0 >= y + 1.8) continue; const d = o._wall ? segD(x, z, o.ax, o.az, o.bx, o.bz) : o._box ? (o.minX === undefined ? 9 : Math.hypot(x - Math.max(o.minX, Math.min(x, o.maxX)), z - Math.max(o.minZ, Math.min(z, o.maxZ)))) : Math.hypot(x - o.x, z - o.z) - o.r; if (d < 0.6) { blocked = true; break; } }
        if (blocked) continue;
        const k = SD.nearestRun(x, z, 30); p.x = +x.toFixed(2); p.z = +z.toFixed(2); if (k) { const q = k.run.at(k.s, 0); if (Number.isFinite(q.tx)) p.heading = Math.atan2(q.tx, q.tz); } fixed = 'spiral'; break;
      }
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
