// Navigation graphs for AI in Unreal (export-placements.mjs): the road LANE graph and the PEDESTRIAN graph.
// Game frame in here (x east, z south, metres); the exporter converts to UE cm with coords.mjs on the way out.
//
// LANE GRAPH. Topology comes from the OSM node ids of ALL map.json roads (at grade, bridges and tunnels): every way
// is cut at every node it shares with another way (interior nodes too: OSM ways run straight through junctions) and
// at junction nodes, and lanes are joined node by node. Using streetdata's junctions for topology instead would lose
// the 2-way joins between ways, the bridges and tunnels (streetdata only knows the 2408 at-grade roads) and every
// junction streetdata does not cluster; streetdata is used only to ANNOTATE (junction id, arm, control, signal phase).
//   - Lanes: streetdata.js laneModel() (the game's own lane layout; LEFT-hand traffic: on a two-way road the lanes
//     left of the centre line, seen along pts, travel along pts). Offset from the centre line, mitred, densified to
//     <= 2 m (the terrain is tri2 on 2 m cells, so longer straight segments would cut through crests and dips).
//   - Lane ends are pulled back from nodes where 3+ ways meet (half the widest road there + 1 m) so the connection
//     curves have room; at simple 2-way joins they are not.
//   - Connections at a node: approach lanes ranked from the LEFT kerb (rank 0); left turns from the leftmost lane(s),
//     right turns from the rightmost, straight ahead from all (split between exits if a road forks); target lanes
//     the same way. Every lane gets at least one way out and one way in where geometry allows. U-turns only at dead
//     ends (cul-de-sacs and the map edge), tagged.
//   - Turn type from the heading change d = hOut - hIn (game heading h = atan2(dx, dz)): d > 0 is a LEFT turn (left
//     of h is (cos h, -sin h)). straight |d| < 30 deg, left / right otherwise, uturn |d| > 150 deg.
//   - Heights: at-grade lanes sit on the drawn road (terrainY + lift.road at every point). Bridges and tunnels are
//     not modelled by the game (no deck heights anywhere in the data), so their heights are interpolated along the
//     way chain between the nodes where they meet at-grade roads ('yApprox': true). The UE side should line-trace
//     those against the Cesium / modelled bridge decks if it needs better.
import { wrapPi, headingOf, leftOf, polyLen, offsetPoly, densify, clipCircle, pointGrid, components } from './u-place-util.mjs';

const D = 180 / Math.PI;
const SPEED_BY_CLASS = { motorway: 80, motorway_link: 60, trunk: 60, trunk_link: 50, primary: 60, primary_link: 50, secondary: 60, secondary_link: 50, tertiary: 50, tertiary_link: 50,
  residential: 50, unclassified: 50, living_street: 10, service: 20, busway: 80 };
// speed limit guess (km/h): the OSM maxspeed tag if set; else Queensland's urban default by class, 40 in the CBD
// (Brisbane's CBD is a 40 km/h area) except on motorways and trunk roads
export const speedOf = (r, district) => r.maxspeed > 0 ? r.maxspeed : district === 'cbd' && !/^(motorway|trunk)/.test(r.cls) ? 40 : SPEED_BY_CLASS[r.cls] ?? 50;

export function buildLaneGraph({ map, SD, laneModel, surfY, terrainY, planPhases, extent, districtAt, bounds }) {
  const clipped = { cut: 0, dropped: 0 };
  const roads = map.roads.filter((r) => r.pts.length >= 2 && r.nodes && r.nodes.length === r.pts.length);
  const riById = new Map(SD.roads.map((R) => [R.id, R.ri]));
  // node -> junction, and each junction's phase plan
  const nodeJ = new Map(); for (const J of SD.junctions) for (const n of J.nodes) nodeJ.set(n, J);
  const plans = new Map(); for (const J of SD.junctions) if (J.control === 'signals') plans.set(J.id, planPhases(J));
  // node use count (distinct ways) and position
  const nodeWays = new Map(), nodePos = new Map();
  for (const r of roads) { const seen = new Set(); r.nodes.forEach((n, k) => { nodePos.set(n, r.pts[k]); if (seen.has(n)) return; seen.add(n); nodeWays.set(n, (nodeWays.get(n) || 0) + 1); }); }
  const isAtGrade = (r) => r.atGrade !== false && !r.bridge && !r.tunnel;
  const anchorNodes = new Set(); for (const r of roads) if (isAtGrade(r)) for (const n of r.nodes) anchorNodes.add(n);

  // ---- heights of the non-at-grade ways: linear along chains between at-grade anchors ---------------------------
  // key vertices: anchors and vertices of degree != 2 in the bridge/tunnel subgraph; key heights relaxed over the
  // small key graph, then every vertex linear by arc length between its chain's keys
  const nodeY = new Map();
  {
    const adj = new Map(), addE = (a, b, l) => { (adj.get(a) || adj.set(a, []).get(a)).push([b, l]); };
    for (const r of roads) if (!isAtGrade(r)) for (let k = 0; k + 1 < r.nodes.length; k++) { const l = Math.hypot(r.pts[k + 1][0] - r.pts[k][0], r.pts[k + 1][1] - r.pts[k][1]); addE(r.nodes[k], r.nodes[k + 1], l); addE(r.nodes[k + 1], r.nodes[k], l); }
    const isKey = (n) => anchorNodes.has(n) || (adj.get(n) || []).length !== 2;
    for (const n of adj.keys()) if (anchorNodes.has(n)) { const p = nodePos.get(n); nodeY.set(n, surfY(p[0], p[1], 'road')); }
    // chains from each key vertex along each edge to the next key vertex
    const chains = [], doneE = new Set();
    for (const n0 of adj.keys()) if (isKey(n0)) for (const [n1] of adj.get(n0)) {
      if (doneE.has(n0 + ':' + n1)) continue;
      const path = [n0], lens = [0]; let prev = n0, cur = n1, s = 0;
      while (true) {
        doneE.add(prev + ':' + cur); doneE.add(cur + ':' + prev);
        s += adj.get(prev).find(([b]) => b === cur)[1]; path.push(cur); lens.push(s);
        if (isKey(cur)) break;
        const nx = adj.get(cur).find(([b]) => b !== prev); if (!nx) break; prev = cur; cur = nx[0];
        if (path.length > 5000) break;
      }
      chains.push({ path, lens });
    }
    // relax unknown key heights (Gauss-Seidel on the key graph, weights 1 / chain length)
    const keyAdj = new Map(); for (const c of chains) { const a = c.path[0], b = c.path[c.path.length - 1], L = Math.max(1, c.lens[c.lens.length - 1]); (keyAdj.get(a) || keyAdj.set(a, []).get(a)).push([b, L]); (keyAdj.get(b) || keyAdj.set(b, []).get(b)).push([a, L]); }
    const unknown = [...keyAdj.keys()].filter((n) => !nodeY.has(n));
    for (const n of unknown) { const p = nodePos.get(n); nodeY.set(n, terrainY(p[0], p[1])); }
    for (let it = 0; it < 400; it++) for (const n of unknown) { let s = 0, w = 0; for (const [b, L] of keyAdj.get(n)) { s += nodeY.get(b) / L; w += 1 / L; } if (w) nodeY.set(n, s / w); }
    for (const c of chains) { const ya = nodeY.get(c.path[0]), yb = nodeY.get(c.path[c.path.length - 1]), L = c.lens[c.lens.length - 1] || 1; c.path.forEach((n, i) => { if (!nodeY.has(n) || i > 0 && i < c.path.length - 1) nodeY.set(n, ya + (yb - ya) * c.lens[i] / L); }); }
  }

  // ---- pieces: each way cut at shared nodes ----------------------------------------------------------------------
  const pieces = [];
  for (const r of roads) {
    const n = r.nodes.length, cuts = [];
    for (let k = 0; k < n; k++) if (k === 0 || k === n - 1 || nodeWays.get(r.nodes[k]) >= 2 || nodeJ.has(r.nodes[k])) cuts.push(k);
    const ri = riById.has(r.id) ? riById.get(r.id) : -1;
    const M = ri >= 0 ? SD.roads[ri] : laneModel(r, -1);
    const mid = r.pts[n >> 1], district = M.district || (districtAt ? districtAt(mid[0], mid[1]).id : '');
    for (let c = 0; c + 1 < cuts.length; c++) {
      const a = cuts[c], b = cuts[c + 1]; if (b <= a) continue;
      const na = r.nodes[a], nb = r.nodes[b], Ja = nodeJ.get(na), Jb = nodeJ.get(nb);
      let pts = r.pts.slice(a, b + 1), ys = isAtGrade(r) ? null : r.nodes.slice(a, b + 1).map((nd) => nodeY.get(nd)), A_ = na, B_ = nb;
      // clip to the modelled area (the landscape): OSM ways run on far past it (Legacy Way to x = -4160). A cut end
      // gets a node id of its own ('edge:...'), so it joins nothing and becomes a map-edge end, paired below.
      if (bounds) {
        const inB = (p) => p[0] >= bounds.minX && p[0] <= bounds.maxX && p[1] >= bounds.minZ && p[1] <= bounds.maxZ;
        if (!pts.every(inB)) {
          let i0 = pts.findIndex(inB); if (i0 < 0) { clipped.dropped++; continue; }
          let i1 = i0; while (i1 + 1 < pts.length && inB(pts[i1 + 1])) i1++;
          const cut = (o, i) => { const p = pts[o], q = pts[i]; let lo = 0, hi = 1; for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if (inB([q[0] + (p[0] - q[0]) * m, q[1] + (p[1] - q[1]) * m])) lo = m; else hi = m; } return [[q[0] + (p[0] - q[0]) * lo, q[1] + (p[1] - q[1]) * lo], ys ? ys[i] + (ys[o] - ys[i]) * lo : 0]; };
          const P2 = pts.slice(i0, i1 + 1), Y2 = ys ? ys.slice(i0, i1 + 1) : null;
          if (i0 > 0) { const [p, y] = cut(i0 - 1, i0); P2.unshift(p); if (Y2) Y2.unshift(y); A_ = 'edge:' + r.id + ':' + (a + i0); }
          if (i1 < pts.length - 1) { const [p, y] = cut(i1 + 1, i1); P2.push(p); if (Y2) Y2.push(y); B_ = 'edge:' + r.id + ':' + (a + i1 + 1); }
          if (P2.length < 2 || polyLen(P2) < 0.5) { clipped.dropped++; continue; }
          pts = P2; ys = Y2; clipped.cut++;
          nodePos.set(A_, pts[0]); nodePos.set(B_, pts[pts.length - 1]);
        }
      }
      pieces.push({ id: pieces.length, r, ri, M, a, b, na: A_, nb: B_, pts, ys,
        grade: r.bridge ? 'bridge' : r.tunnel ? 'tunnel' : r.atGrade === false ? 'layer' : 'ground', inJunction: Ja && Ja === Jb ? Ja.id : -1, district, speed: speedOf(r, district) });
    }
  }
  // pull-back radius at a node: half the widest way there + 1 m at nodes of 3+ ways (0 at 2-way joins)
  const pull = new Map();
  for (const P of pieces) for (const nd of [P.na, P.nb]) if (nodeWays.get(nd) >= 3 || (nodeJ.has(nd) && nodeWays.get(nd) >= 2)) pull.set(nd, Math.max(pull.get(nd) || 0, Math.min(14, P.r.width / 2 + 1)));

  // ---- lanes -----------------------------------------------------------------------------------------------------
  const lanes = [], assert = { twoWayChecked: 0, modelWrongSide: 0, geometryWrongSide: 0, examples: [] };
  for (const P of pieces) {
    // trim the centre line at both ends (never more than 40 % of the piece each way)
    const L0 = polyLen(P.pts), C = P.pts, ys = P.ys;
    // centre line with heights carried along (y of bridge / tunnel vertices) -> densify both together
    let CY = C.map((p, i) => [p[0], p[1], ys ? ys[i] : 0]);
    const dens = []; for (let i = 0; i < CY.length; i++) { if (i === 0) { dens.push(CY[0]); continue; } const A = CY[i - 1], B = CY[i], d = Math.hypot(B[0] - A[0], B[1] - A[1]), m = Math.max(1, Math.ceil(d / 2)); for (let k = 1; k <= m; k++) dens.push([A[0] + (B[0] - A[0]) * k / m, A[1] + (B[1] - A[1]) * k / m, A[2] + (B[2] - A[2]) * k / m]); }
    CY = dens;
    for (const [nd, fromStart] of [[P.na, true], [P.nb, false]]) {
      const rr = Math.min(pull.get(nd) || 0, 0.4 * L0); if (rr < 0.05) continue;
      const pos = nodePos.get(nd);
      const clipped = clipCircle(CY, pos[0], pos[1], rr, fromStart); if (!clipped || clipped.length < 2) continue;
      // (clipCircle makes the new end point from x, z only: give it its neighbour's height; only bridges and tunnels
      // use these heights, and the cut is a few metres)
      CY = clipped.map((p, i, arr) => (p.length < 3 ? [p[0], p[1], (arr[i + 1] || arr[i - 1])[2]] : p));
    }
    const M = P.M, twoWay = !P.r.oneway; let medianLine = null;
    M.lanes.forEach((ln, li) => {
      // (interpolated heights kept on the right side of the ground: a bridge deck not under it, a tunnel not over it;
      // still approximate, yApprox)
      const yb = (x, z, y) => (P.grade === 'bridge' ? Math.max(y, terrainY(x, z) + 0.02) : P.grade === 'tunnel' ? Math.min(y, terrainY(x, z)) : y);
      let pts = offsetPoly(CY.map((p) => [p[0], p[1]]), ln.off).map((p, i) => [p[0], p[1], ys ? yb(p[0], p[1], CY[i][2]) : surfY(p[0], p[1], 'road')]);
      if (ln.dir < 0) pts = pts.reverse();
      if (pts.length < 2) return;
      // LEFT-hand traffic check: on a two-way road the line between the two directions (the model's median) is on
      // each lane's RIGHT. Two tests: the lane model itself ((off - median) * dir > 0), and the built geometry (the
      // lane's middle vertex against the median polyline, by the cross product with the nearest median segment)
      if (twoWay && M.median != null) {
        assert.twoWayChecked++;
        if ((ln.off - M.median) * ln.dir <= 0) assert.modelWrongSide++;
        const med = medianLine || (medianLine = offsetPoly(CY.map((p) => [p[0], p[1]]), M.median)), m = pts.length >> 1, p = pts[m];
        let bd = Infinity, side = 0;
        for (let k = 0; k + 1 < med.length; k++) {
          const [ax, az] = med[k], [bx, bz] = med[k + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-12, t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / l2));
          const d = Math.hypot(p[0] - ax - dx * t, p[1] - az - dz * t); if (d < bd) { bd = d; side = (p[0] - ax) * Math.cos(headingOf(ax, az, bx, bz)) - (p[1] - az) * Math.sin(headingOf(ax, az, bx, bz)); }
        }
        // side > 0: the lane is LEFT of the median seen along pts; a lane travelling along pts (dir +1) must be there
        if (side * ln.dir <= 0) { assert.geometryWrongSide++; if (assert.examples.length < 5) assert.examples.push({ way: P.r.id, name: P.r.name, off: ln.off, median: M.median, dir: ln.dir, at: [Math.round(p[0]), Math.round(p[1])] }); }
      }
      const startNode = ln.dir > 0 ? P.na : P.nb, endNode = ln.dir > 0 ? P.nb : P.na;
      lanes.push({ id: lanes.length, piece: P.id, way: P.r.id, ri: P.ri, name: P.r.name || '', ref: P.r.ref || '', cls: P.r.cls, dir: ln.dir, laneOff: ln.off, width: ln.w,
        // rank from the left kerb among the lanes of this direction (0 = kerbside)
        rank: 0, nDir: M.lanes.filter((q) => q.dir === ln.dir).length, speedKmh: P.speed, grade: P.grade, yApprox: !!ys, inJunction: P.inJunction, busOnly: P.r.cls === 'busway',
        startNode, endNode, pts, len: polyLen(pts), out: [], in: [] });
    });
    // ranks: lanes of one direction, ordered by off (dir +1: larger off = further left; dir -1: smaller off = further left of its travel)
    for (const dir of [1, -1]) { const L = lanes.filter((l) => l.piece === P.id && l.dir === dir).sort((a, b) => dir * (b.laneOff - a.laneOff)); L.forEach((l, i) => (l.rank = i)); }
  }

  // ---- connections at nodes --------------------------------------------------------------------------------------
  const conns = [], byEnd = new Map(), byStart = new Map();
  for (const l of lanes) { (byEnd.get(l.endNode) || byEnd.set(l.endNode, []).get(l.endNode)).push(l); (byStart.get(l.startNode) || byStart.set(l.startNode, []).get(l.startNode)).push(l); }
  const hEnd = (l) => { const p = l.pts, n = p.length; return headingOf(p[n - 2][0], p[n - 2][1], p[n - 1][0], p[n - 1][1]); };
  const hStart = (l) => headingOf(l.pts[0][0], l.pts[0][1], l.pts[1][0], l.pts[1][1]);
  const E = bounds || extent, nearEdge = (x, z) => x < E.minX + 30 || x > E.maxX - 30 || z < E.minZ + 30 || z > E.maxZ - 30;
  // annotation: the streetdata arm an approach lane enters the junction from
  const armOf = (J, l) => {
    // (a link inside a clustered junction box is not an approach: no arm, no stop, no signal inside the box)
    if (!J || l.inJunction === J.id) return null;
    const P = pieces[l.piece], endsHere = l.dir > 0;   // dir +1 travels a -> b: the piece ends at the node (pts run inward)
    const want = endsHere ? -1 : 1;
    if (P.ri >= 0) for (const A of J.arms) if (A.parts.some((q) => q.ri === P.ri && q.node === l.endNode && q.dir === want)) return A;
    // (bridges, and ways streetdata merged differently: the arm whose bearing matches the approach within 30 deg)
    const n = l.pts.length, b = headingOf(J.x, J.z, l.pts[n - 1][0], l.pts[n - 1][1]); let best = null, bd = 0.52;
    for (const A of J.arms) { const d = Math.abs(wrapPi(A.bearing - b)); if (d < bd) { bd = d; best = A; } }
    return best;
  };
  const bez = (a, ha, b, hb, y0, y1) => {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d < 0.05) return [a, b];
    const k = d / 3, c1 = [a[0] + Math.sin(ha) * k, a[1] + Math.cos(ha) * k], c2 = [b[0] - Math.sin(hb) * k, b[1] - Math.cos(hb) * k], out = [], n = Math.max(2, Math.min(10, Math.ceil(d / 2)));
    for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; const x = u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0], z = u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1]; out.push([x, z, y0 + (y1 - y0) * t]); }
    return out;
  };
  const connect = (from, to, node, type, d, extra = {}) => {
    if (from.out.some((c) => conns[c].to === to.id)) return;
    const a = from.pts[from.pts.length - 1], b = to.pts[0], J = nodeJ.get(node), A = armOf(J, from);
    const yFlat = from.yApprox || to.yApprox;
    let pts = bez(a, hEnd(from), b, hStart(to), a[2], b[2]);
    if (!yFlat) pts = pts.map((p, i) => (i === 0 || i === pts.length - 1 ? p : [p[0], p[1], surfY(p[0], p[1], 'road')]));
    const plan = J && plans.get(J.id);
    const c = { id: conns.length, from: from.id, to: to.id, node, junction: J ? J.id : -1, arm: A ? A.i : -1, turn: type, turnDeg: Math.round(d * D),
      control: J && J.control === 'roundabout' && from.inJunction !== J.id ? 'roundabout' : A ? A.control || '' : '', phase: plan && A ? plan.phaseOf[A.i] : -1, pts, len: polyLen(pts), ...extra };
    conns.push(c); from.out.push(c.id); to.in.push(c.id);
  };
  const typeOf = (d) => (Math.abs(d) > 150 / D ? 'uturn' : d >= 30 / D ? 'left' : d <= -30 / D ? 'right' : 'straight');
  const nodes = new Set([...byEnd.keys()]);
  const deadEnds = { cul: 0, edge: 0, oneWayOut: 0 };
  for (const node of nodes) {
    const ins = byEnd.get(node) || [], outs = byStart.get(node) || [];
    const pos = nodePos.get(node);
    // approaches and exits grouped by piece
    const group = (L) => { const m = new Map(); for (const l of L) (m.get(l.piece) || m.set(l.piece, []).get(l.piece)).push(l); for (const g of m.values()) g.sort((a, b) => a.rank - b.rank); return m; };
    const G_in = group(ins), G_out = group(outs);
    for (const [pin, IL] of G_in) {
      const hIn = hEnd(IL[0]);
      const exits = [];
      for (const [pout, OL] of G_out) { if (pout === pin) continue; const d = wrapPi(hStart(OL[0]) - hIn); if (Math.abs(d) > 150 / D) continue; exits.push({ OL, d, type: typeOf(d) }); }
      if (!exits.length) {
        // dead end: U-turn onto this piece's other direction, if it has one
        const back = G_out.get(pin);
        if (back) { const edge = nearEdge(pos[0], pos[1]); deadEnds[edge ? 'edge' : 'cul']++; IL.forEach((l, i) => connect(l, back[Math.max(0, Math.min(back.length - 1, back.length - 1 - (IL.length - 1 - i)))], node, 'uturn', Math.PI, { deadEnd: edge ? 'mapEdge' : 'culDeSac' })); }
        else deadEnds.oneWayOut++;
        continue;
      }
      exits.sort((a, b) => b.d - a.d);   // most left first
      const n = IL.length, straight = exits.filter((e) => e.type === 'straight');
      for (const e of exits) {
        let ranks;
        if (e.type === 'left') ranks = straight.length ? [0] : [...Array(Math.ceil(n / 2)).keys()];
        else if (e.type === 'right') ranks = straight.length ? [n - 1] : [...Array(n).keys()].filter((i) => i >= Math.floor(n / 2));
        else { const j = straight.indexOf(e), m = straight.length; const lo = Math.floor(j * n / m), hi = Math.max(lo, Math.ceil((j + 1) * n / m) - 1); ranks = []; for (let i = lo; i <= hi; i++) ranks.push(i); }
        const O = e.OL, no = O.length;
        for (const i of ranks) {
          let t;
          if (e.type === 'left') t = 0; else if (e.type === 'right') t = no - 1;
          else { const k = ranks.indexOf(i), m = ranks.length; t = m === 1 ? (no === 1 ? 0 : Math.round(ranks[0] / Math.max(1, n - 1) * (no - 1))) : Math.round(k * (no - 1) / (m - 1)); }
          connect(IL[i], O[Math.max(0, Math.min(no - 1, t))], node, e.type, e.d);
        }
      }
      // every approach lane has a way out: the exit nearest straight ahead, nearest rank
      for (const l of IL) if (!l.out.length) { const e = [...exits].sort((a, b) => Math.abs(a.d) - Math.abs(b.d))[0]; connect(l, e.OL[Math.min(e.OL.length - 1, l.rank)], node, e.type, e.d); }
    }
    // every exit lane is fed: from the approach nearest straight ahead, nearest rank
    for (const [pout, OL] of G_out) for (const o of OL) if (!o.in.length) {
      let best = null, bd = Infinity;
      for (const [pin, IL] of G_in) { if (pin === pout) continue; const d = wrapPi(hStart(o) - hEnd(IL[0])); if (Math.abs(d) < bd && Math.abs(d) <= 150 / D) { bd = Math.abs(d); best = { IL, d }; } }
      if (best) connect(best.IL[Math.min(best.IL.length - 1, o.rank)], o, node, typeOf(best.d), best.d);
    }
  }
  // map edge: a one-way lane that runs off the map has no way on, and one that runs in has no way in, so the whole
  // motorway network would fall out of the strongly connected part. Pair each such sink with the nearest source lane
  // at the edge heading back the other way (within 150 m) by a VIRTUAL link (turn 'uturn', deadEnd 'mapEdge',
  // virtual true): Unreal's traffic should despawn a car at the sink and may respawn it at the source; never drive it.
  const edgeLinks = {};
  const sinks = lanes.filter((l) => !l.out.length && nearEdge(l.pts[l.pts.length - 1][0], l.pts[l.pts.length - 1][1]));
  const sources = lanes.filter((l) => !l.in.length && nearEdge(l.pts[0][0], l.pts[0][1]));
  // nearest first, one source per sink while unused sources remain (twin tunnel tubes, dual carriageways), then any
  const pairs = [];
  for (const s of sinks) { const e = s.pts[s.pts.length - 1], hs = hEnd(s); for (const o of sources) { const d = Math.hypot(o.pts[0][0] - e[0], o.pts[0][1] - e[1]); if (d < 150 && Math.abs(wrapPi(hStart(o) - hs)) > 2.1) pairs.push([d, s, o]); } }
  pairs.sort((a, b) => a[0] - b[0]);
  const sinkDone = new Set(), srcDone = new Set();
  for (const [, s, o] of pairs) { if (sinkDone.has(s) || srcDone.has(o)) continue; connect(s, o, s.endNode, 'uturn', Math.PI, { deadEnd: 'mapEdge', virtual: true }); sinkDone.add(s); srcDone.add(o); }
  for (const [, s, o] of pairs) { if (!sinkDone.has(s)) { connect(s, o, s.endNode, 'uturn', Math.PI, { deadEnd: 'mapEdge', virtual: true }); sinkDone.add(s); } if (!srcDone.has(o)) { connect(s, o, s.endNode, 'uturn', Math.PI, { deadEnd: 'mapEdge', virtual: true }); srcDone.add(o); } }
  edgeLinks.sinks = sinks.length; edgeLinks.sources = sources.length; edgeLinks.sinksLinked = sinkDone.size; edgeLinks.sourcesLinked = srcDone.size;
  return { lanes, conns, pieces, deadEnds, edgeLinks, clipped, assert, nodeY };
}

// ---- pedestrian graph ----------------------------------------------------------------------------------------------
// Footpath centre lines (streetdata kerb runs, walkW / 2 into the footpath), OSM footways / paths / steps / cycleways
// (map.paths; OSM shares nodes between them, which arrive here as identical coordinates, so vertices within 0.3 m
// merge), elevated paths (pedestrian bridges: heights linear between their ends, yApprox) and the crossings
// (streetdata, kerb to kerb). Loose ends join the nearest vertex within 6 m. Undirected.
export function buildPedGraph({ map, SD, surfY, groundY, planPhases, maskAt, step = 3 }) {
  const V = [], E = [], grid = pointGrid(8), exact = pointGrid(2), owner = [];   // owner: the polyline a vertex was made for
  let poly = 0;
  const addV = (x, z, y, kind, merge = false) => {
    if (merge) { const h = exact.nearest(x, z, 0.3); if (h) return h.item; }
    const id = V.length; V.push([x, z, y, kind]); owner.push(poly); grid.add(x, z, id); if (merge) exact.add(x, z, id); return id;
  };
  const addE = (a, b, kind, extra) => { if (a !== b) E.push([a, b, kind, extra || null]); };
  const ends = [];
  // footpath centre lines
  for (const run of SD.runs) {
    if (run.len < 1) continue; poly++;
    const inset = Math.max(0.6, Math.min(2.5, (run.walkW || 1.5) / 2));
    const st = run.stations(step, inset); if (run.len % step > 0.5) st.push(run.at(run.len, inset));
    const ids = st.map((p) => addV(p.x, p.z, surfY(p.x, p.z, 'walk'), 'walk'));
    for (let i = 1; i < ids.length; i++) addE(ids[i - 1], ids[i], 'walk');
    if (run.closed && ids.length > 2) addE(ids[ids.length - 1], ids[0], 'walk'); else ends.push(ids[0], ids[ids.length - 1]);
  }
  // OSM paths (at grade)
  for (const p of map.paths || []) {
    if (p.pts.length < 2) continue; poly++;
    const kind = p.cls === 'steps' ? 'steps' : p.cls === 'cycleway' ? 'cycleway' : 'path';
    let prev = -1;
    for (let i = 0; i < p.pts.length; i++) {
      const [x, z] = p.pts[i], id = addV(x, z, groundY(x, z), kind, true);
      if (i > 0) { const [ax, az] = p.pts[i - 1], d = Math.hypot(x - ax, z - az), n = Math.ceil(d / step); let a = prev; for (let k = 1; k < n; k++) { const t = k / n, mx = ax + (x - ax) * t, mz = az + (z - az) * t, m = addV(mx, mz, groundY(mx, mz), kind); addE(a, m, kind); a = m; } addE(a, id, kind); }
      prev = id; if (i === 0 || i === p.pts.length - 1) ends.push(id);
    }
  }
  // elevated paths (bridges): linear heights between the ends
  for (const p of map.elevatedPaths || []) {
    if (p.pts.length < 2 || p.tunnel || p.indoor) continue; poly++;
    const P = densify(p.pts, step), L = polyLen(P), y0 = groundY(P[0][0], P[0][1]), y1 = groundY(P[P.length - 1][0], P[P.length - 1][1]);
    let s = 0, prev = -1;
    P.forEach((q, i) => { if (i) s += Math.hypot(q[0] - P[i - 1][0], q[1] - P[i - 1][1]); const id = addV(q[0], q[1], y0 + (y1 - y0) * s / (L || 1), 'bridge'); V[id].push('yApprox'); if (prev >= 0) addE(prev, id, 'bridge'); prev = id; if (i === 0 || i === P.length - 1) ends.push(id); });
  }
  // loose ends: join the nearest other vertex within 6 m that is not its own neighbour
  const nb = new Map(); for (const [a, b] of E) { (nb.get(a) || nb.set(a, new Set()).get(a)).add(b); (nb.get(b) || nb.set(b, new Set()).get(b)).add(a); }
  // (never onto its own polyline: a run's last vertex is always within 6 m of the one two back, and that join would
  // stand in for the real one; never across a road: a join is a short walk on footpath or grass, not a jaywalk)
  const overRoad = (a, b, ts) => ts.some((t) => maskAt(V[a][0] + (V[b][0] - V[a][0]) * t, V[a][1] + (V[b][1] - V[a][1]) * t) === 1);
  let joins = 0, rejectedOwn = 0, rejectedRoad = 0;
  for (const id of ends) {
    const [x, z] = V[id], own = nb.get(id) || new Set();
    let best = -1, bd = 6;
    for (const [px, pz, j] of grid.near(x, z, 6)) {
      if (j === id || own.has(j)) continue; const d = Math.hypot(px - x, pz - z); if (!(d < bd && d > 1e-3)) continue;
      if (owner[j] === owner[id]) { rejectedOwn++; continue; }
      if (overRoad(id, j, [0.25, 0.5, 0.75])) { rejectedRoad++; continue; }
      bd = d; best = j;
    }
    if (best >= 0) { addE(id, best, 'join'); joins++; }
  }
  // crossings: kerb to kerb, each end joined to the nearest walk / path vertex within 6 m
  const plans = new Map(); for (const J of SD.junctions) if (J.control === 'signals') plans.set(J.id, planPhases(J));
  let crossings = 0, crossingsUnjoined = 0;
  for (const c of SD.crossings) {
    const a = addV(c.ax, c.az, surfY(c.ax, c.az, 'road'), 'crossing'), b = addV(c.bx, c.bz, surfY(c.bx, c.bz, 'road'), 'crossing');
    const plan = c.junction >= 0 ? plans.get(c.junction) : null;
    addE(a, b, 'crossing', { id: String(c.id), kind: c.kind, junction: c.junction, arm: c.arm, walkPhase: plan && c.arm >= 0 ? plan.walkPhase[c.arm] : -1, button: !!c.button, midblock: !!c.midblock });
    crossings++;
    for (const e of [a, b]) {
      // (6 m: the footpath centre behind the kerb; failing that 15 m, for a crossing onto a wide plaza or a path that
      // starts back from the road)
      const [x, z] = V[e]; let best = -1;
      for (const R of [6, 15]) { let bd = R; for (const [px, pz, j] of grid.near(x, z, R)) { const k = V[j][3]; if (k === 'crossing') continue; const d = Math.hypot(px - x, pz - z); if (d < bd && !overRoad(e, j, [0.5, 0.75, 0.95])) { bd = d; best = j; } } if (best >= 0) break; }
      if (best >= 0) addE(e, best, 'join'); else crossingsUnjoined++;
    }
  }
  const comp = components(V.length, E);
  return { V, E, stats: { vertices: V.length, edges: E.length, joins, joinsRejectedOwnPolyline: rejectedOwn, joinsRejectedOverRoad: rejectedRoad, crossings, crossingEndsUnjoined: crossingsUnjoined }, comp };
}
