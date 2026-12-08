// Brisbane street data: kerbs, corners, junctions, lanes, crossings, bus stops, parking and building fronts, derived
// once from the level (src/data/brisbane/index.js: map.json + surfaces.bin). Pure data: no three.js, no meshes, so the
// facade (2-FAC) and furniture (2-FURN) adapters, the street-field bake (tools/brisbane/bake-street.mjs) and node tests
// all read the same numbers.
//
// FRAME: x east, z south (-z north), y up (metres above sea level). A heading h is atan2(dx, dz): the unit vector
// (sin h, cos h). Left of h is (cos h, -sin h). Brisbane drives on the LEFT: on a two-way road the lanes nearest the
// left kerb (seen along the road's pts) carry the traffic travelling along pts.
//
// ================================== INTERFACE (for 2-FAC, 2-FURN, 2-INT) ==================================
// import { makeStreetData } from './streetdata.js';
// const SD = makeStreetData(G or level)          // ~1.3 s at boot (node); build once: G.streetData = SD (2-INT)
//
// Heights (draped surfaces are terrainY + lift exactly, tools/brisbane/surfaces-format.md):
//   SD.surfY(x, z, kind?)  y of the drawn surface; kind 'road' | 'walk' | 'path' | 'ballast' | 'ground' (no lift);
//                          omitted: whatever the 1 m mask says is there (= level groundY)
//   SD.baseY(x, z, r = .3, kind?)  lowest surfY over the centre and 4 rim points: the foot of a plumb post or pole
//   SD.normalAt(x, z) -> [nx, ny, nz]  the ground triangle's normal (for decals laid on the surface)
//   SD.lift = { road: .02, walk: .17, path: .05, ballast: .06 }, SD.kerbH = .15, SD.driveSide = 'left'
//
// Roads (one per at-grade map road, same index as level.roads; ri below):
//   SD.roads[ri] = { ri, id, road (the map.json road), name, cls, major, width, oneway (1 along pts, -1 against, 0),
//     n (lanes), nFwd, nBack, laneW, parkL, parkR (kerbside parking width each side of pts, 0 = none), shoulder,
//     x0 (m from the left kerb to the first lane's edge: parkL + shoulder),
//     lanes: [{ off, dir, w }]   lane centres: off = metres LEFT of the centre line (seen along pts), dir +1 = travels
//                                along pts, -1 against; ordered from the left kerb
//     median (off of the line between the two directions, null on one-way roads), trackE: [left, right] (m in from
//     the kerb where wheel tracks start), maxspeed, district }
//   SD.laneFrame(ri, x, z) -> { s (m left of centre), across (m from the left kerb), dLane (lanes 3.3 apart, the street
//     field's G), lane (index or -1 in parking/shoulder), dir, heading (of pts there), side ('L'|'R'), park (bool), seg, t }
//   SD.nearestRoad(x, z, reach = 30) -> { ri, info, d, x, z, heading, seg, t } (at-grade centre lines)
//
// Kerbs (from surfaces.bin's kerb edges: the true kerb line, cm-exact):
//   SD.runs[i] = KerbRun { id, kind 'kerb', ri (road it borders, -1 if none), name, cls, major, side ('L'|'R' of the
//     road's pts), offset (kerb to centre line, m), walkW (measured footpath width behind it, median), park (parking
//     width alongside, 0 = none), kerbH .15, gutter .4 (concrete channel width: Brisbane kerb and channel), profile
//     ('barrier' | 'mountable'), len, pts Float32Array [x, z, ...], s Float32Array (arc length per point), closed,
//     startCorner, endCorner (corner ids or -1), startJ, endJ (junction ids or -1), edge (true when an end is the map
//     edge), district,
//     at(s, inset = 0) -> { x, z, y, tx, tz, nx, nz, heading }: n points to the ROAD, t along the run; inset > 0
//       moves into the footpath (y = walk surface), inset < 0 onto the road (y = road surface); heading = atan2(nx, nz)
//       faces the road (a bin's front), atan2(tx, tz) runs along the kerb
//     stations(step, inset, { from, to }) -> [at(s)...] every `step` m }
//   SD.backs: the same KerbRun shape for the footpath's other edges (to lots, paths, nothing): n points AWAY from the
//     footpath; ri is the nearest road. Building lines, fences, retaining walls stand along these.
//   SD.corners[i] = Corner { id, junction (id or -1), x, z, y (apex on the kerb, walk level), radius, turn (rad),
//     bisector [bx, bz] (unit, into the footpath), arc [[x, z]...] (kerb points), runA, sA (where the arc starts on
//     the run before it), runB, sB (where the run after it starts), armA, armB (junction arm indices or -1) }
//   SD.nearestRun(x, z, reach = 12, filter?) -> { run, s, d, x, z, side (+1 road side of the kerb, -1 footpath side) }
//   SD.runsNear(x, z, r) -> [run]; SD.cornersNear(x, z, r) -> [corner]
//
// Junctions (OSM nodes of degree >= 3 clustered: dual carriageways and slip lanes make one junction):
//   SD.junctions[i] = Junction { id, x, z, y, r (radius of the box: the arms' mouths), nodes [osm ids], roundabout,
//     control 'signals' | 'roundabout' | 'stop' | 'give_way' | 'none', signals [furniture], names [road names],
//     arms: [{ i, bearing (heading pointing OUT of the junction), dir [dx, dz], name, cls, roads [ri], width,
//       lanesIn, lanesOut, oneway ('in' | 'out' | ''), mouth (m from the centre where the arm's kerbs start),
//       signal (bool: a signal node controls traffic entering from this arm), control ('signals' | 'stop' |
//       'give_way' | ''), node (osm id of the signal / stop / give-way node that controls it, 0 if none),
//       stop: { x, z, heading (traffic's), ax, az, bx, bz (across the inbound lanes), node } | null (null when the arm
//       has no inbound lanes or no control), parts [{ ri, k, dir (+1: pts run outward), node, lanesIn, lanesOut,
//       bearing }] (the ways merged into the arm: both halves of a dual carriageway),
//       crossing: Crossing | null (the band across this arm), corners [ids] }],
//     corners [ids], phases [[arm indices]] (opposite arms run together; signalised only) }
//   SD.junctionAt(x, z, pad = 0) -> junction | null (inside r + pad); SD.nearestJunction(x, z, reach = 60)
//
// Crossings: SD.crossings[i] = { id (the osm crossing node; 'j<J>a<arm>' for a band added across a signalised arm
//   with none mapped; 's<osm>' for a mid-block signal with no crossing node), kind 'signal' | 'zebra' | 'marked' | 'unmarked',
//   x, z, y, heading (of the road; the crossing runs across it), ax, az, bx, bz (kerb to kerb), width (band, m),
//   ri, junction (id or -1), arm (index or -1), island (bool), button (bool), osm (the furniture node or null),
//   midblock (bool) }   SD.crossingsNear(x, z, r)
// Bus stops: SD.busStops[i] = { id, x, z (on the kerb line), y, run, s, heading (faces the road), name, ref, shelter,
//   bench, bin, lit, routes, osm }   SD.busStopsNear(x, z, r)
// Parking: SD.parking[i] = { run, s0, s1, w, ri, side } kerbside parking spans (kept clear of corners, crossings,
//   bus stops, junction mouths)
// Fronts (critique A4): SD.fronts.of(bi) -> one entry per edge k of level.map.buildings[bi].ring:
//   { bi, k, ax, az, bx, bz, len, nx, nz (outward unit normal), heading (atan2(nx, nz): the way the facade faces),
//     kind 'street' (a footpath or road within 8 m in front) | 'mall' (a pedestrian street) | 'path' (a footway or
//     park path within 8 m, no street within 25) | 'setback' (footpath 8-25 m off) | 'party' (another building within
//     1 m: a party wall, no facade) | 'none' (yards, edges under 1.5 m), dist (m to the footpath/road, Infinity if none), walkW (footpath depth in front),
//     street (name), ri, run (kerb run id or -1), kerbDist (m from the facade to the kerb line), y (footpath surface at
//     the facade), main (bool: the building's best street edge) }
//   SD.fronts.main(bi) -> the main front or null (the street front on the building's addr:street when it has one,
//     else the longest street/mall front); SD.fronts.near(x, z, r) -> fronts with a midpoint within r
// SD.stats: counts and boot ms.
// =========================================================================================================

const TAU = Math.PI * 2;
const wrapPi = (a) => { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };
const hash1 = (n) => { let h = (Math.floor(n) * 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };

const EMPTY = [];
// a uniform grid of items keyed by their bounding boxes
function makeGrid(size) {
  const m = new Map(), key = (i, j) => i * 65536 + j;
  return {
    add(item, x0, z0, x1, z1) {
      for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++) for (let j = Math.floor(z0 / size); j <= Math.floor(z1 / size); j++) { const k = key(i, j); let l = m.get(k); if (!l) m.set(k, (l = [])); l.push(item); }
    },
    // the items of the cells the circle's box touches, each once, in first-seen order (an array: one cell is returned as is)
    near(x, z, r) {
      const i0 = Math.floor((x - r) / size), i1 = Math.floor((x + r) / size), j0 = Math.floor((z - r) / size), j1 = Math.floor((z + r) / size);
      if (i0 === i1 && j0 === j1) return m.get(key(i0, j0)) || EMPTY;
      const out = new Set();
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = m.get(key(i, j)); if (l) for (let a = 0; a < l.length; a++) out.add(l[a]); }
      return out;
    },
  };
}
// the same, the parameter t left in segT (no array per call)
let segT = 0;
const segD = (x, z, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-12, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
  segT = t; return Math.hypot(x - ax - dx * t, z - az - dz * t);
};

const MAJOR = /^(motorway|trunk|primary|secondary)(_link)?$|^busway$/;
const PARKABLE = /^(residential|living_street|unclassified|tertiary)$/;
const RESID = /^(residential|living_street|unclassified)$/;
const PARK_W = 2.1;

// the lane layout of one road (see the interface): lane count from the tag, else from the width; kerbside parking
// where a non-major road is wide enough for it after its lanes
export function laneModel(r, ri = 0) {
  const W = r.width, ow = r.oneway, res = RESID.test(r.cls), major = MAJOR.test(r.cls);
  let n = r.lanes || (ow ? Math.max(1, Math.round(W / 3.4)) : res || W < 9 ? 2 : Math.max(2, 2 * Math.round(W / 6.8)));
  if (!ow && n < 2) n = 2;
  const minLane = res ? 2.7 : 3.0;
  if (n * minLane > W + 0.2) n = Math.max(ow ? 1 : 2, Math.floor((W + 0.2) / minLane));
  let parkL = 0, parkR = 0;
  // a city street fitted to its building lines (build-map: kerbside) has a kerbside lane each side, major or not
  // (parking, loading zones, bus stops): the lanes keep their own width and the parking lines mark it
  if (r.kerbside > 0) parkL = parkR = r.kerbside;
  else if (!major && !r.roundabout && PARKABLE.test(r.cls) && !(r.cls === 'tertiary' && r.lanes >= 4)) {
    const spare = W - n * minLane + 0.05;   // (7.5 m residential = two 2.7 m lanes + one 2.1 m bay, not a hair short)
    // (one side only: on a two-way road either kerb; on a one-way road the left of travel, as signs mostly allow)
    if (spare >= 2 * PARK_W) parkL = parkR = PARK_W;
    else if (spare >= PARK_W) { if (ow ? ow > 0 : hash1(r.id) < 0.5) parkL = PARK_W; else parkR = PARK_W; }
  }
  let laneW = (W - parkL - parkR) / n, shoulder = 0;
  if (laneW > 3.7) { shoulder = ((laneW - 3.7) * n) / 2; laneW = 3.7; }
  const nBack = ow > 0 ? 0 : ow < 0 ? n : Math.floor(n / 2), nFwd = n - nBack;
  const x0 = parkL + shoulder, lanes = [];
  for (let i = 0; i < n; i++) lanes.push({ off: +(W / 2 - (x0 + (i + 0.5) * laneW)).toFixed(3), dir: ow > 0 ? 1 : ow < 0 ? -1 : i < nFwd ? 1 : -1, w: +laneW.toFixed(3) });
  const median = ow ? null : +(W / 2 - (x0 + nFwd * laneW)).toFixed(3);
  // wheel tracks start this far in from each kerb (the street field's R): past the parking bay, else past the gutter
  const trackE = [parkL ? parkL + 0.2 : shoulder + 0.45, parkR ? parkR + 0.2 : shoulder + 0.45];
  return { ri, id: r.id, road: r, name: r.name, cls: r.cls, major, width: W, oneway: ow, n, nFwd, nBack, laneW, parkL, parkR, shoulder, x0, lanes, median, trackE, maxspeed: r.maxspeed };
}

export function makeStreetData(src) {
  const t0 = (globalThis.performance || Date).now();
  const L = src.level || src;
  const map = L.map, Ty = L.terrainY, maskAt = L.maskAt, lift = L.groundField?.lift || { road: 0.02, walk: 0.17, path: 0.05, ballast: 0.06 };
  const LIFTS = [0, lift.road, lift.walk, lift.path, lift.ballast], KL = { road: lift.road, walk: lift.walk, path: lift.path, ballast: lift.ballast, ground: 0 };
  const districtOf = (x, z) => (L.districtAt ? L.districtAt(x, z).id : '');

  // ---- heights ------------------------------------------------------------------------------------------
  const surfY = (x, z, kind) => Ty(x, z) + (kind ? KL[kind] ?? 0 : LIFTS[maskAt(x, z)]);
  const baseY = (x, z, r = 0.3, kind) => Math.min(surfY(x, z, kind), surfY(x + r, z, kind), surfY(x - r, z, kind), surfY(x, z + r, kind), surfY(x, z - r, kind));
  const normalAt = (x, z) => {
    // the plane of the ground triangle: differences inside the 2 m cell's triangle (eps small enough to stay in it
    // except on its diagonal, where either plane is right)
    const e = 0.05, gx = (Ty(x + e, z) - Ty(x - e, z)) / (2 * e), gz = (Ty(x, z + e) - Ty(x, z - e)) / (2 * e), l = Math.hypot(gx, 1, gz);
    return [-gx / l, 1 / l, -gz / l];
  };

  // ---- roads: lane models and a centre-line index -------------------------------------------------------
  const roadsL = L.roads, rIndex = new Map(), byId = new Map();
  const roads = roadsL.map((r, ri) => { rIndex.set(r, ri); byId.set(r.id, ri); const m = laneModel(r, ri); const mid = r.pts[r.pts.length >> 1]; m.district = districtOf(mid[0], mid[1]); return m; });
  const rgrid = makeGrid(32);
  roadsL.forEach((r, ri) => { for (let k = 0; k + 1 < r.pts.length; k++) { const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1]; rgrid.add([ri, k], Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz)); } });
  const nearestRoad = (x, z, reach = 30, filter = null) => {
    let best = null, bd = reach;
    for (const [ri, k] of rgrid.near(x, z, reach)) {
      if (filter && !filter(roads[ri])) continue;
      const p = roadsL[ri].pts, d = segD(x, z, p[k][0], p[k][1], p[k + 1][0], p[k + 1][1]);
      if (d < bd) { const t = segT; bd = d; const dx = p[k + 1][0] - p[k][0], dz = p[k + 1][1] - p[k][1]; best = { ri, info: roads[ri], d, x: p[k][0] + dx * t, z: p[k][1] + dz * t, heading: Math.atan2(dx, dz), seg: k, t }; }
    }
    return best;
  };
  // the lane frame of road ri at (x, z): nearest segment of that road only
  const laneFrame = (ri, x, z) => {
    const R = roads[ri], p = roadsL[ri].pts; let bd = Infinity, bk = 0, bt = 0;
    for (let k = 0; k + 1 < p.length; k++) { const d = segD(x, z, p[k][0], p[k][1], p[k + 1][0], p[k + 1][1]); if (d < bd) { bd = d; bk = k; bt = segT; } }
    const dx = p[bk + 1][0] - p[bk][0], dz = p[bk + 1][1] - p[bk][1], h = Math.atan2(dx, dz), fx = p[bk][0] + dx * bt, fz = p[bk][1] + dz * bt;
    const s = (x - fx) * Math.cos(h) - (z - fz) * Math.sin(h), across = R.width / 2 - s;
    const li = Math.floor((across - R.x0) / R.laneW), lane = li >= 0 && li < R.n ? li : -1;
    return { s, across, dLane: ((across - R.x0) * 3.3) / R.laneW, lane, dir: lane >= 0 ? R.lanes[lane].dir : 0, heading: h, side: s >= 0 ? 'L' : 'R',
      park: (s >= 0 && R.parkL > 0 && across < R.parkL) || (s < 0 && R.parkR > 0 && across > R.width - R.parkR), seg: bk, t: bt };
  };

  // ---- kerb edges -> chains -------------------------------------------------------------------------------
  const K = L.surfaces.kerb, nE = K.length / 4, q = (v) => Math.round(v * 1000), pkey = (x, z) => q(x) * 8388608 + q(z);
  const starts = new Map();
  for (let e = 0; e < nE; e++) { const k = pkey(K[e * 4], K[e * 4 + 1]); const l = starts.get(k); if (l === undefined) starts.set(k, e); else if (Array.isArray(l)) l.push(e); else starts.set(k, [l, e]); }
  // edge kind: 1 kerb (road on the +n side, footpath on the -n side), 0 any other footpath edge
  const ekind = new Uint8Array(nE);
  for (let e = 0; e < nE; e++) {
    const ax = K[e * 4], az = K[e * 4 + 1], bx = K[e * 4 + 2], bz = K[e * 4 + 3], l = Math.hypot(bx - ax, bz - az) || 1, nx = (bz - az) / l, nz = -(bx - ax) / l, mx = (ax + bx) / 2, mz = (az + bz) / 2;
    ekind[e] = maskAt(mx + nx * 0.7, mz + nz * 0.7) === 1 && maskAt(mx - nx * 0.7, mz - nz * 0.7) === 2 ? 1 : 0;
  }
  const used = new Uint8Array(nE), chains = [];
  const nextOf = (e) => { const l = starts.get(pkey(K[e * 4 + 2], K[e * 4 + 3])); if (l === undefined) return -1; if (!Array.isArray(l)) return used[l] ? -1 : l; for (const c of l) if (!used[c]) return c; return -1; };
  // walk every ring once (rings are closed: start anywhere, follow end -> start)
  for (let e0 = 0; e0 < nE; e0++) {
    if (used[e0]) continue;
    const ring = []; let e = e0;
    while (e >= 0 && !used[e]) { used[e] = 1; ring.push(e); e = nextOf(e); }
    chains.push(ring);
  }
  // within each ring, smooth the kind (a lone mislabelled 1 m piece where the 1 m mask straddles) and cut into runs
  const rawRuns = [];
  for (const ring of chains) {
    const n = ring.length, kinds = ring.map((e) => ekind[e]), lens = ring.map((e) => Math.hypot(K[e * 4 + 2] - K[e * 4], K[e * 4 + 3] - K[e * 4 + 1]));
    const closed = n > 2 && pkey(K[ring[n - 1] * 4 + 2], K[ring[n - 1] * 4 + 3]) === pkey(K[ring[0] * 4], K[ring[0] * 4 + 1]);
    // flip a stretch under 1.5 m long whose neighbours on both sides agree with each other
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; ) {
      let j = i, len = 0; while (j < n && kinds[j] === kinds[i]) len += lens[j++];
      const prev = i > 0 ? kinds[i - 1] : closed ? kinds[n - 1] : -1, next = j < n ? kinds[j] : closed ? kinds[0] : -1;
      if (len < 1.5 && prev === next && prev >= 0 && !(i === 0 && j === n)) for (let k = i; k < j; k++) kinds[k] = prev;
      i = j;
    }
    // runs of one kind; a closed ring that is all one kind is one closed run; else rotate to start at a kind change
    let off = 0;
    if (closed) { off = -1; for (let i = 0; i < n; i++) if (kinds[i] !== kinds[(i + n - 1) % n]) { off = i; break; } }
    if (off < 0) { rawRuns.push({ kind: kinds[0], edges: ring, closed: true }); continue; }
    let cur = null;
    for (let c = 0; c < n; c++) { const i = (c + off) % n; if (!cur || cur.kind !== kinds[i]) rawRuns.push((cur = { kind: kinds[i], edges: [], closed: false })); cur.edges.push(ring[i]); }
  }
  // polyline points of a run, collinear lattice cuts merged (they are one clipper edge cut on the 2 m lattice)
  const polyOf = (edges, closed) => {
    const P = [K[edges[0] * 4], K[edges[0] * 4 + 1]];
    for (const e of edges) P.push(K[e * 4 + 2], K[e * 4 + 3]);
    if (closed) P.length -= 2;
    const out = [P[0], P[1]];
    for (let i = 2; i < P.length; i += 2) {
      const m = out.length;
      if (m >= 4 && i + 2 <= P.length) {
        const ax = out[m - 4], az = out[m - 3], bx = out[m - 2], bz = out[m - 1], cx = P[i], cz = P[i + 1];
        const cr = (bx - ax) * (cz - az) - (bz - az) * (cx - ax), l = Math.hypot(cx - ax, cz - az);
        if (l > 0 && Math.abs(cr) / l < 0.004 && (bx - ax) * (cx - bx) + (bz - az) * (cz - bz) > 0) { out[m - 2] = cx; out[m - 1] = cz; continue; }
      }
      out.push(P[i], P[i + 1]);
    }
    return out;
  };

  // ---- corners: where a kerb turns tighter than ~20 m radius through more than 30 degrees (kerb returns) ---------
  const runs = [], backs = [], corners = [];
  const CORE = { minX: L.bounds.minX - 55, maxX: L.bounds.maxX + 55, minZ: L.bounds.minZ - 55, maxZ: L.bounds.maxZ + 55 };
  const atEdge = (x, z) => x < CORE.minX || x > CORE.maxX || z < CORE.minZ || z > CORE.maxZ;
  const makeRun = (kind, P, closed) => {
    const n = P.length / 2, s = new Float32Array(n);
    for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(P[i * 2] - P[i * 2 - 2], P[i * 2 + 1] - P[i * 2 - 1]);
    const run = { id: -1, kind, ri: -1, name: '', cls: '', major: false, side: '', offset: 0, walkW: 0, park: 0, kerbH: lift.walk - lift.road, gutter: 0.4, profile: 'barrier',
      len: s[n - 1] + (closed ? Math.hypot(P[0] - P[n * 2 - 2], P[1] - P[n * 2 - 1]) : 0), pts: Float32Array.from(P), s, closed, startCorner: -1, endCorner: -1, startJ: -1, endJ: -1, edge: false, district: '' };
    if (closed) { run.pts = Float32Array.from([...P, P[0], P[1]]); run.s = Float32Array.from([...s, run.len]); }
    run.at = (sv, inset = 0) => runAt(run, sv, inset);
    run.stations = (step, inset = 0, o = {}) => { const out = [], a = o.from ?? 0, b = o.to ?? run.len; for (let v = a; v <= b + 1e-6; v += step) out.push(runAt(run, Math.min(v, b), inset)); return out; };
    return run;
  };
  function runAt(run, sv, inset) {
    const S = run.s, P = run.pts, n = S.length; sv = Math.max(0, Math.min(run.len, sv));
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= sv) lo = m; else hi = m; }
    const ax = P[lo * 2], az = P[lo * 2 + 1], bx = P[hi * 2], bz = P[hi * 2 + 1], l = Math.hypot(bx - ax, bz - az) || 1, f = (sv - S[lo]) / (S[hi] - S[lo] || 1);
    const tx = (bx - ax) / l, tz = (bz - az) / l, nx = tz, nz = -tx;   // (dz, -dx): to the road for a kerb run
    const x = ax + (bx - ax) * f - nx * inset, z = az + (bz - az) * f - nz * inset;
    const kind = run.kind === 'kerb' ? (inset >= 0 ? 'walk' : 'road') : inset >= 0 ? 'walk' : undefined;
    return { x, z, y: surfY(x, z, kind), tx, tz, nx, nz, heading: Math.atan2(nx, nz) };
  }
  // turning per point (signed, radians) over a +-2 m window; marks corner stretches on kerb runs
  const findCorners = (P, closed) => {
    const n = P.length / 2; if (n < 3) return [];
    const S = [0]; for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(P[i * 2] - P[i * 2 - 2], P[i * 2 + 1] - P[i * 2 - 1]));
    const tot = S[n - 1], ang = (i) => Math.atan2(P[Math.min(n - 1, i + 1) * 2] - P[Math.max(0, i) * 2], P[Math.min(n - 1, i + 1) * 2 + 1] - P[Math.max(0, i) * 2 + 1]);
    // segment headings, and a corner: consecutive segments whose heading changes by > 30 deg within a short arc
    const hs = []; for (let i = 0; i + 1 < n; i++) hs.push(ang(i));
    const out = []; let i = 0;
    while (i < hs.length - 1) {
      // grow an arc from segment i while each step turns the same way and the step's turn rate is > 2.5 deg/m
      let j = i, turn = 0, sign = 0;
      while (j + 1 < hs.length) {
        const d = wrapPi(hs[j + 1] - hs[j]), segL = Math.max(0.3, S[j + 2] - S[j + 1] + (S[j + 1] - S[j])) / 2;
        if (Math.abs(d) < 0.02 || Math.abs(d) / segL < 0.044 || (sign && Math.sign(d) !== sign)) break;
        sign = Math.sign(d); turn += d; j++;
      }
      if (Math.abs(turn) > 0.52 && S[j] - S[i + 1] < 45) out.push({ i0: i + 1, i1: j, s0: S[i + 1], s1: S[j], turn });
      i = Math.max(j, i + 1);
    }
    return out.map((c) => {
      // a corner of a single vertex (a sharp concave corner of the carriageway union): give it a 1 m arc either side
      if (c.s1 - c.s0 < 0.5) { c.s0 = Math.max(0, c.s0 - 1); c.s1 = Math.min(tot, c.s1 + 1); }
      return c;
    });
  };
  for (const rr of rawRuns) {
    const P = polyOf(rr.edges, rr.closed);
    if (P.length < 4) continue;
    if (rr.kind !== 1) { const b = makeRun('back', P, rr.closed); backs.push(b); continue; }
    // split a kerb chain at its corners: the arcs become Corner records, the stretches between them KerbRuns
    const cs = findCorners(rr.closed ? [...P, P[0], P[1]] : P, rr.closed);
    const whole = makeRun('kerb', P, rr.closed);
    const cuts = [];
    for (const c of cs) {
      const a = runAt(whole, (c.s0 + c.s1) / 2, 0), arc = [];
      for (let v = c.s0; v <= c.s1 + 1e-6; v += Math.max(0.5, (c.s1 - c.s0) / 8)) { const p = runAt(whole, v, 0); arc.push([+p.x.toFixed(3), +p.z.toFixed(3)]); }
      // bisector into the footpath: -n at the apex
      const corner = { id: corners.length, junction: -1, x: a.x, z: a.z, y: surfY(a.x, a.z, 'walk'), radius: Math.max(0.5, (c.s1 - c.s0) / Math.abs(c.turn)), turn: c.turn, bisector: [-a.nx, -a.nz], arc, runA: -1, sA: 0, runB: -1, sB: 0, armA: -1, armB: -1 };
      corners.push(corner); cuts.push({ s0: c.s0, s1: c.s1, corner });
    }
    // stretches between cuts (a closed ring wraps from its last cut to its first)
    const pieces = [];
    if (!cuts.length) pieces.push({ s0: 0, s1: whole.len, cA: null, cB: null, closed: rr.closed });
    else {
      if (!rr.closed) pieces.push({ s0: 0, s1: cuts[0].s0, cA: null, cB: cuts[0].corner });
      for (let k = 0; k + 1 < cuts.length; k++) pieces.push({ s0: cuts[k].s1, s1: cuts[k + 1].s0, cA: cuts[k].corner, cB: cuts[k + 1].corner });
      if (!rr.closed) pieces.push({ s0: cuts[cuts.length - 1].s1, s1: whole.len, cA: cuts[cuts.length - 1].corner, cB: null });
      else pieces.push({ s0: cuts[cuts.length - 1].s1, s1: cuts[0].s0 + whole.len, cA: cuts[cuts.length - 1].corner, cB: cuts[0].corner, wrap: true });
    }
    for (const pc of pieces) {
      if (pc.s1 - pc.s0 < 0.3) continue;
      // the points of [s0, s1] of the whole run (wrapping for a closed ring)
      const Q = [], W = whole, step = (v) => { const p = runAt(W, v > W.len ? v - W.len : v, 0); return [p.x, p.z]; };
      const s0 = pc.s0, s1 = pc.s1;
      Q.push(...step(s0));
      for (let lap = 0; lap < 2; lap++) for (let i = 0; i < W.s.length; i++) { const v = W.s[i] + lap * W.len; if (v > s0 + 1e-4 && v < s1 - 1e-4) Q.push(W.pts[i * 2], W.pts[i * 2 + 1]); }
      Q.push(...step(s1));
      const run = makeRun('kerb', Q, !!pc.closed);
      if (pc.cA) { run.startCorner = pc.cA.id; pc.cA.runB = runs.length; pc.cA.sB = 0; }
      if (pc.cB) { run.endCorner = pc.cB.id; pc.cB.runA = runs.length; pc.cB.sA = run.len; }
      run.id = runs.length; runs.push(run);
    }
  }
  backs.forEach((b, i) => { b.id = i; });

  // ---- runs: their road, side, offset, footpath width, parking --------------------------------------------
  const assignRoad = (run, reach) => {
    const votes = new Map(), step = Math.max(1, Math.min(4, run.len / 6));
    let offSum = 0, offN = 0;
    for (let v = step / 2; v < run.len; v += step) {
      const p = runAt(run, v, 0), probe = run.kind === 'kerb' ? 1.0 : -1.0;
      const nr = nearestRoad(p.x + p.nx * probe, p.z + p.nz * probe, reach);
      if (!nr) continue;
      votes.set(nr.ri, (votes.get(nr.ri) || 0) + 1);
    }
    let best = -1, bv = 0; for (const [ri, v] of votes) if (v > bv || (v === bv && ri < best)) { bv = v; best = ri; }
    if (best < 0) return;
    run.ri = best; const R = roads[best];
    let sides = 0;
    for (let v = step / 2; v < run.len; v += step) { const p = runAt(run, v, 0), f = laneFrame(best, p.x, p.z); sides += Math.sign(f.s); offSum += Math.abs(f.s); offN++; }
    run.side = sides >= 0 ? 'L' : 'R'; run.offset = offN ? +(offSum / offN).toFixed(2) : 0;
    run.name = R.name; run.cls = R.cls; run.major = R.major;
  };
  for (const run of runs) {
    assignRoad(run, 30);
    const R = run.ri >= 0 ? roads[run.ri] : null;
    run.park = R ? (run.side === 'L' ? R.parkL : R.parkR) : 0;
    run.profile = R && RESID.test(R.cls) ? 'mountable' : 'barrier';
    const mid = runAt(run, run.len / 2, 0); run.district = districtOf(mid.x, mid.z);
    // footpath width: march from the kerb into the footpath until the 1 m mask stops saying walk (median of probes)
    const ws = [];
    for (let v = 1; v < run.len; v += Math.max(2, run.len / 8)) { const p = runAt(run, v, 0); let d = 0.5; while (d < 15 && maskAt(p.x - p.nx * d, p.z - p.nz * d) === 2) d += 0.5; ws.push(d - 0.25); }
    ws.sort((a, b) => a - b); run.walkW = ws.length ? ws[ws.length >> 1] : 0;
    run.edge = atEdge(run.pts[0], run.pts[1]) || atEdge(run.pts[run.pts.length - 2], run.pts[run.pts.length - 1]);
  }
  for (const b of backs) { assignRoad(b, 40); }
  const kgrid = makeGrid(32), cgrid = makeGrid(32);
  for (const run of runs) for (let i = 0; i + 1 < run.s.length; i++) { const P = run.pts; kgrid.add([run, i], Math.min(P[i * 2], P[i * 2 + 2]), Math.min(P[i * 2 + 1], P[i * 2 + 3]), Math.max(P[i * 2], P[i * 2 + 2]), Math.max(P[i * 2 + 1], P[i * 2 + 3])); }
  for (const c of corners) cgrid.add(c, c.x, c.z, c.x, c.z);
  const nearestRun = (x, z, reach = 12, filter = null) => {
    let best = null, bd = reach;
    for (const [run, i] of kgrid.near(x, z, reach)) {
      if (filter && !filter(run)) continue;
      const P = run.pts, d = segD(x, z, P[i * 2], P[i * 2 + 1], P[i * 2 + 2], P[i * 2 + 3]);
      if (d < bd) {
        const t = segT;
        bd = d; const ax = P[i * 2], az = P[i * 2 + 1], dx = P[i * 2 + 2] - ax, dz = P[i * 2 + 3] - az;
        best = { run, s: run.s[i] + (run.s[i + 1] - run.s[i]) * t, d, x: ax + dx * t, z: az + dz * t, side: (x - ax) * dz - (z - az) * dx >= 0 ? 1 : -1 };
      }
    }
    return best;
  };
  const runsNear = (x, z, r) => { const s = new Set(); for (const [run] of kgrid.near(x, z, r)) s.add(run); return [...s]; };
  const cornersNear = (x, z, r) => [...cgrid.near(x, z, r)].filter((c) => Math.hypot(c.x - x, c.z - z) <= r);

  // ---- junctions: nodes shared by 3+ road ends, clustered ----------------------------------------------------
  const deg = new Map(), nodePos = new Map(), nodeRoads = new Map();
  roadsL.forEach((r, ri) => r.nodes.forEach((nd, k) => {
    deg.set(nd, (deg.get(nd) || 0) + (k === 0 || k === r.nodes.length - 1 ? 1 : 2));
    if (!nodePos.has(nd)) nodePos.set(nd, r.pts[k]);
    let l = nodeRoads.get(nd); if (!l) nodeRoads.set(nd, (l = [])); l.push([ri, k]);
  }));
  const jnodes = [...deg].filter(([nd, d]) => d >= 3).map(([nd]) => nd);
  const widthAt = (nd) => Math.max(...nodeRoads.get(nd).map(([ri]) => roads[ri].width));
  const parent = new Map(jnodes.map((n) => [n, n])), find = (a) => { while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a); } return a; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent.set(a, b); };
  {
    const ng = makeGrid(24); for (const nd of jnodes) { const p = nodePos.get(nd); ng.add(nd, p[0], p[1], p[0], p[1]); }
    for (const nd of jnodes) {
      const p = nodePos.get(nd), wa = widthAt(nd);
      for (const o of ng.near(p[0], p[1], 24)) {
        if (o === nd) continue; const po = nodePos.get(o), d = Math.hypot(po[0] - p[0], po[1] - p[1]);
        // dual carriageways and slip lanes: closer than the two widest roads' half widths plus 6 m (Gregory Tce /
        // College Rd: its College Rd and Wickham Tce nodes are 14 m apart across a 21 m carriageway)
        if (d < (wa + widthAt(o)) / 2 + 6) union(nd, o);
      }
    }
    // a roundabout is one junction: all the junction nodes of its ring
    for (const R of roads) if (R.road.roundabout) { const js = R.road.nodes.filter((n) => parent.has(n)); for (let k = 1; k < js.length; k++) union(js[0], js[k]); }
  }
  const clusters = new Map(); for (const nd of jnodes) { const r = find(nd); let l = clusters.get(r); if (!l) clusters.set(r, (l = [])); l.push(nd); }
  const junctions = [], nodeJ = new Map();
  for (const nodes of clusters.values()) {
    const set = new Set(nodes); let cx = 0, cz = 0;
    for (const nd of nodes) { const p = nodePos.get(nd); cx += p[0]; cz += p[1]; }
    cx /= nodes.length; cz /= nodes.length;
    let rad = 0; for (const nd of nodes) { const p = nodePos.get(nd); rad = Math.max(rad, Math.hypot(p[0] - cx, p[1] - cz)); }
    const reachD = rad + 15, rawArms = [], roundabout = nodes.some((nd) => nodeRoads.get(nd).some(([ri]) => roads[ri].road.roundabout));
    for (const nd of nodes) for (const [ri, k] of nodeRoads.get(nd)) {
      const R = roadsL[ri], p = R.pts;
      if (roundabout && R.roundabout) continue;   // (the ring itself is the junction, not an arm)
      for (const dir of [1, -1]) {
        if ((dir > 0 && k >= p.length - 1) || (dir < 0 && k <= 0)) continue;
        // walk outward until reachD from the centre; give up on links to another node of this cluster
        let i = k, end = null, internal = false;
        while (true) {
          const j = i + dir; if (j < 0 || j >= p.length) break;
          if (set.has(R.nodes[j]) && R.nodes[j] !== nd) { internal = true; break; }
          const ax = p[i][0], az = p[i][1], bx = p[j][0], bz = p[j][1], da = Math.hypot(ax - cx, az - cz), db = Math.hypot(bx - cx, bz - cz);
          if (db >= reachD) { const t = da < reachD ? (reachD - da) / Math.max(1e-6, db - da) : 0; end = [ax + (bx - ax) * Math.min(1, t), az + (bz - az) * Math.min(1, t)]; break; }
          i = j; end = [bx, bz];
        }
        if (internal || !end || Math.hypot(end[0] - cx, end[1] - cz) < 3) continue;
        const M = roads[ri], out = dir > 0 ? M.nFwd : M.nBack, inn = dir > 0 ? M.nBack : M.nFwd;
        rawArms.push({ bearing: Math.atan2(end[0] - cx, end[1] - cz), ri, k, dir, node: nd, name: M.name, cls: M.cls, width: M.width, lanesIn: inn, lanesOut: out });
      }
    }
    // merge arms of one street within 35 degrees (the two halves of a dual carriageway, a way split at the node)
    rawArms.sort((a, b) => a.bearing - b.bearing);
    const arms = [];
    for (const a of rawArms) {
      const m = arms.find((g) => (g.name === a.name || !g.name || !a.name) && Math.abs(wrapPi(g.bearing - a.bearing)) < 0.61);
      if (m) { m.parts.push(a); const sx = m.parts.reduce((s, q) => s + Math.sin(q.bearing), 0), sz = m.parts.reduce((s, q) => s + Math.cos(q.bearing), 0); m.bearing = Math.atan2(sx, sz); m.lanesIn += a.lanesIn; m.lanesOut += a.lanesOut; if (!m.roads.includes(a.ri)) { m.roads.push(a.ri); m.width += a.width; } if (!m.name) m.name = a.name; if (MAJOR.test(a.cls)) m.cls = a.cls; }
      else arms.push({ bearing: a.bearing, name: a.name, cls: a.cls, roads: [a.ri], width: a.width, lanesIn: a.lanesIn, lanesOut: a.lanesOut, parts: [a] });
    }
    if (arms.length < 3 && !roundabout) continue;
    arms.sort((a, b) => wrapPi(a.bearing) - wrapPi(b.bearing));
    const J = { id: junctions.length, x: cx, z: cz, y: surfY(cx, cz, 'road'), r: 0, nodes, control: roundabout ? 'roundabout' : 'none', signals: [], names: [...new Set(arms.map((a) => a.name).filter(Boolean))], arms: [], corners: [], phases: [], roundabout };
    arms.forEach((a, i) => {
      // the arm's mouth: past the carriageways of the arms either side (half width / sin of the angle between)
      let mouth = rad + 2;
      for (const b of arms) if (b !== a) { const ang = Math.abs(wrapPi(b.bearing - a.bearing)); mouth = Math.max(mouth, rad + b.width / 2 / Math.max(0.35, Math.sin(Math.min(ang, Math.PI / 2))) + 1); }
      mouth = Math.min(mouth, rad + 28);
      J.arms.push({ i, bearing: a.bearing, dir: [Math.sin(a.bearing), Math.cos(a.bearing)], name: a.name, cls: a.cls, roads: a.roads, width: +a.width.toFixed(2), lanesIn: a.lanesIn, lanesOut: a.lanesOut,
        oneway: !a.lanesIn ? 'out' : !a.lanesOut ? 'in' : '', mouth: +mouth.toFixed(2), signal: false, control: '', stop: null, crossing: null, corners: [], parts: a.parts });
    });
    J.r = Math.max(...J.arms.map((a) => a.mouth));
    for (const nd of nodes) nodeJ.set(nd, J.id);
    junctions.push(J);
  }
  const jgrid = makeGrid(64); for (const J of junctions) jgrid.add(J, J.x - J.r, J.z - J.r, J.x + J.r, J.z + J.r);
  const junctionAt = (x, z, pad = 0) => { let best = null, bd = Infinity; for (const J of jgrid.near(x, z, pad + 1)) { const d = Math.hypot(x - J.x, z - J.z); if (d <= J.r + pad && d < bd) { bd = d; best = J; } } return best; };
  const nearestJunction = (x, z, reach = 60) => { let best = null, bd = reach; for (const J of jgrid.near(x, z, reach)) { const d = Math.hypot(x - J.x, z - J.z); if (d < bd) { bd = d; best = J; } } return best; };
  const armToward = (J, x, z) => { const b = Math.atan2(x - J.x, z - J.z); let best = -1, bd = Infinity; for (const a of J.arms) { const d = Math.abs(wrapPi(a.bearing - b)); if (d < bd) { bd = d; best = a.i; } } return best; };

  // corners -> junctions and arms (the arm on each side of the apex's bearing)
  for (const c of corners) {
    const J = junctionAt(c.x, c.z, 14); if (!J) continue;
    c.junction = J.id; J.corners.push(c.id);
    const b = Math.atan2(c.x - J.x, c.z - J.z); let lo = -1, hi = -1, dlo = Infinity, dhi = Infinity;
    for (const a of J.arms) { const d = wrapPi(a.bearing - b); if (d <= 0 && -d < dlo) { dlo = -d; lo = a.i; } if (d > 0 && d < dhi) { dhi = d; hi = a.i; } }
    if (lo < 0) lo = J.arms.reduce((m, a) => (wrapPi(a.bearing - b) < wrapPi(J.arms[m].bearing - b) ? a.i : m), 0);
    if (hi < 0) hi = J.arms.reduce((m, a) => (wrapPi(a.bearing - b) > wrapPi(J.arms[m].bearing - b) ? a.i : m), 0);
    c.armA = lo; c.armB = hi; J.arms[lo].corners.push(c.id); if (hi !== lo) J.arms[hi].corners.push(c.id);
  }
  for (const run of runs) {
    if (run.startCorner >= 0) run.startJ = corners[run.startCorner].junction;
    if (run.endCorner >= 0) run.endJ = corners[run.endCorner].junction;
    // a run that ends without a corner inside a junction box (a splayed or straight-through kerb) still ends there
    if (run.startJ < 0) { const J = junctionAt(run.pts[0], run.pts[1], 6); if (J) run.startJ = J.id; }
    if (run.endJ < 0) { const n = run.pts.length; const J = junctionAt(run.pts[n - 2], run.pts[n - 1], 6); if (J) run.endJ = J.id; }
  }

  // ---- control: signals, stop and give-way nodes, attached along the road to the junction they serve -------------
  // OSM signals sit on the approach (the stop line), not on the junction node: walk the way (and on through plain
  // joins into the next way) until a junction node, up to `max` m; 'forward' / 'backward' tags fix the direction
  const walkTo = (ri, k, dir, max) => {
    let d = 0, seen = 0;
    while (seen++ < 8) {
      const R = roadsL[ri];
      while (true) {
        const nd = R.nodes[k]; if (nodeJ.has(nd)) return { J: junctions[nodeJ.get(nd)], d, ri, k, dir };
        const j = k + dir; if (j < 0 || j >= R.pts.length) break;
        d += Math.hypot(R.pts[j][0] - R.pts[k][0], R.pts[j][1] - R.pts[k][1]); k = j; if (d > max) return null;
      }
      // the way ended at a plain join: continue on a way that shares the node (the same name first)
      const nd = R.nodes[k], next = (nodeRoads.get(nd) || []).filter(([r2]) => r2 !== ri).sort((a, b) => (roadsL[b[0]].name === R.name) - (roadsL[a[0]].name === R.name))[0];
      if (!next) return null;
      const [r2, k2] = next; ri = r2; k = k2; dir = k2 === 0 ? 1 : k2 === roadsL[r2].pts.length - 1 ? -1 : dir;
    }
    return null;
  };
  // which arm a walk arriving at J on road ri (travelling `dir` along it) came in by
  const armOfArrival = (J, hit, fx, fz) => {
    for (const a of J.arms) for (const p of a.parts) if (p.ri === hit.ri && p.dir === -hit.dir) return a.i;
    return armToward(J, fx, fz);
  };
  const furn = map.furniture || [], midSignals = [];
  const attach = (f, max, apply) => {
    const ons = (f.on || []).filter(([id]) => byId.has(id));
    let best = null;
    const dirTag = f.tags['traffic_signals:direction'] || f.tags.direction || '';
    for (const [id, k] of ons) {
      const ri = byId.get(id);
      for (const dir of [1, -1]) {
        if ((dirTag === 'forward' && dir < 0) || (dirTag === 'backward' && dir > 0)) continue;
        const h = walkTo(ri, k, dir, max); if (h && (!best || h.d < best.d)) best = h;
      }
    }
    if (!best && !ons.length) { const J = nearestJunction(f.x, f.z, max * 0.8); if (J) best = { J, d: Math.hypot(J.x - f.x, J.z - f.z), ri: -1, dir: 0 }; }
    if (!best) return false;
    apply(best.J, best.ri >= 0 ? armOfArrival(best.J, best, f.x, f.z) : armToward(best.J, f.x, f.z), best.d);
    return true;
  };
  for (const f of furn) {
    if (f.kind === 'signals') {
      const ped = f.tags.traffic_signals === 'pedestrian_crossing' || f.tags.traffic_signals === 'crossing';
      const ok = attach(f, ped ? 25 : 60, (J, ai, d) => {
        if (ped && d > 25) return;
        J.control = J.roundabout ? 'roundabout' : 'signals'; J.signals.push(f);
        const A = J.arms[ai]; A.signal = true; A.control = 'signals';
        // the signal node is the stop line of that approach (OSM's convention): keep the nearest one
        if (!A.stop || A.stop.d > d) A.stop = { x: f.x, z: f.z, d, node: f.id };
      });
      if (!ok) midSignals.push(f);
    } else if (f.kind === 'stop' || f.kind === 'give_way') {
      attach(f, 40, (J, ai, d) => {
        const A = J.arms[ai]; if (A.control !== 'signals') A.control = f.kind;
        if (!A.stop || A.stop.d > d) A.stop = { x: f.x, z: f.z, d, node: f.id };
        if (J.control === 'none' || (J.control === 'give_way' && f.kind === 'stop')) J.control = f.kind;
      });
    }
  }
  // stop lines: across the inbound lanes, at the tagged node if it is near the mouth, else 1 m back from the crossing
  const pointOnArm = (J, A, dist, P = A.parts[0]) => {
    // along the centre line of one of the arm's roads (its first by default), from the junction node outward
    const R = roadsL[P.ri], p = R.pts; let i = P.k, left = dist;
    const nd = nodePos.get(P.node); let x = nd[0], z = nd[1], h = A.bearing;
    // start from the junction centre's projection: distances count from the centre
    left -= Math.hypot(x - J.x, z - J.z);
    while (left > 0) {
      const j = i + P.dir; if (j < 0 || j >= p.length) { x += Math.sin(h) * left; z += Math.cos(h) * left; break; }
      const l = Math.hypot(p[j][0] - x, p[j][1] - z); h = Math.atan2(p[j][0] - x, p[j][1] - z);
      if (l >= left) { x += Math.sin(h) * left; z += Math.cos(h) * left; left = 0; break; }
      left -= l; x = p[j][0]; z = p[j][1]; i = j;
    }
    return { x, z, h, ri: P.ri };
  };
  const crossings = [];
  for (const J of junctions) {
    for (const A of J.arms) {
      // (attach() left the controlling node as a bare { x, z, d, node }: kept as A.node; A.stop is the line or null)
      A.node = A.stop ? A.stop.node : 0;
      if (!A.lanesIn || (!A.control && J.control !== 'signals')) { A.stop = null; continue; }
      const tagged = A.stop && A.stop.d < A.mouth + 12 ? A.stop : null;
      const along = tagged ? Math.max(A.mouth, Math.hypot(tagged.x - J.x, tagged.z - J.z)) : A.mouth + (J.control === 'signals' || A.control === 'signals' ? 4.5 : 0.8);
      const P = A.parts.find((q) => q.lanesIn > 0) || A.parts[0], p = pointOnArm(J, A, along, P), R = roads[p.ri];
      // inbound traffic keeps left, so its lanes lie to the RIGHT of the outward direction: (-cos h, sin h). A two-way
      // road's stop line runs from its centre line to that kerb; a one-way inbound road's from kerb to kerb.
      const rx = -Math.cos(p.h), rz = Math.sin(p.h), half = R.width / 2, u0 = R.oneway ? -half : 0;
      A.stop = { x: p.x + rx * (u0 + half) / 2, z: p.z + rz * (u0 + half) / 2, heading: wrapPi(p.h + Math.PI), ax: p.x + rx * u0, az: p.z + rz * u0, bx: p.x + rx * half, bz: p.z + rz * half, node: tagged ? tagged.node : 0 };
    }
  }
  // crossings from OSM crossing nodes on roads, and signal bands across signalised arms that have none mapped
  const ckind = (t) => {
    if (t.crossing === 'traffic_signals' || t.crossing_ref === 'pelican' || t.crossing_ref === 'toucan' || t.traffic_signals) return 'signal';
    if (t.crossing === 'zebra' || t.crossing_ref === 'zebra' || t['crossing:markings'] === 'zebra') return 'zebra';
    if (t.crossing === 'unmarked' || t['crossing:markings'] === 'no') return 'unmarked';
    return 'marked';
  };
  const addCrossing = (o) => { o.id = o.id ?? 'x' + crossings.length; crossings.push(o); return o; };
  const crossFrom = (x, z, ri, kind, extra) => {
    const R = roads[ri], f = laneFrame(ri, x, z), lx = Math.cos(f.heading), lz = -Math.sin(f.heading);
    // centre the band on the road's centre line, kerb to kerb
    const cx = x - lx * f.s, cz = z - lz * f.s, half = R.width / 2;
    return { kind, x: cx, z: cz, y: surfY(cx, cz, 'road'), heading: f.heading, ax: cx + lx * half, az: cz + lz * half, bx: cx - lx * half, bz: cz - lz * half, width: kind === 'zebra' ? 3.0 : kind === 'signal' ? 3.6 : 2.4, ri, junction: -1, arm: -1, island: false, button: false, osm: null, midblock: true, ...extra };
  };
  for (const f of furn) {
    if (f.kind !== 'crossing' || f.tags.railway) continue;
    const on = (f.on || []).find(([id]) => byId.has(id));
    let ri = on ? byId.get(on[0]) : -1;
    if (ri < 0) { const nr = nearestRoad(f.x, f.z, 6); if (!nr) continue; ri = nr.ri; }
    const c = crossFrom(f.x, f.z, ri, ckind(f.tags), { id: f.id, osm: f, island: f.tags['crossing:island'] === 'yes', button: f.tags.button_operated === 'yes' || ckind(f.tags) === 'signal' });
    const J = nearestJunction(c.x, c.z, 70);
    if (J && Math.hypot(c.x - J.x, c.z - J.z) < J.r + 22) {
      c.junction = J.id; c.midblock = false; c.arm = armToward(J, c.x, c.z);
      const A = J.arms[c.arm]; if (!A.crossing || Math.hypot(A.crossing.x - J.x, A.crossing.z - J.z) > Math.hypot(c.x - J.x, c.z - J.z)) A.crossing = c;
    }
    addCrossing(c);
  }
  // signalised junctions: every arm gets a signal crossing band just outside its mouth unless one is mapped
  // (Brisbane CBD junctions have them on almost every arm; a mapped node wins)
  for (const J of junctions) if (J.control === 'signals') for (const A of J.arms) {
    if (A.crossing) continue;
    const p = pointOnArm(J, A, A.mouth + 1.9);
    A.crossing = addCrossing({ ...crossFrom(p.x, p.z, p.ri, 'signal', {}), id: 'j' + J.id + 'a' + A.i, junction: J.id, arm: A.i, midblock: false, button: true });
  }
  // mid-block pedestrian signals with no crossing node near them
  for (const f of midSignals) {
    if (crossings.some((c) => Math.hypot(c.x - f.x, c.z - f.z) < 12)) continue;
    const on = (f.on || []).find(([id]) => byId.has(id)); if (!on) continue;
    addCrossing(crossFrom(f.x, f.z, byId.get(on[0]), 'signal', { id: 's' + f.id, osm: f, button: true }));
  }
  // signal phases: arms within 35 degrees of opposite run together (the same rule as signals.js armPhases)
  for (const J of junctions) if (J.control === 'signals') {
    const done = new Set();
    for (const A of J.arms) {
      if (done.has(A.i)) continue; const ph = [A.i]; done.add(A.i);
      for (const B of J.arms) if (!done.has(B.i) && Math.abs(wrapPi(B.bearing - A.bearing - Math.PI)) < 0.61) { ph.push(B.i); done.add(B.i); }
      J.phases.push(ph);
    }
  }
  const xgrid = makeGrid(32); for (const c of crossings) xgrid.add(c, c.x, c.z, c.x, c.z);
  const crossingsNear = (x, z, r) => [...xgrid.near(x, z, r)].filter((c) => Math.hypot(c.x - x, c.z - z) <= r);

  // ---- bus stops on the kerb ---------------------------------------------------------------------------
  const busStops = [];
  for (const f of furn) {
    if (f.kind !== 'bus_stop') continue;
    const h = nearestRun(f.x, f.z, 22, (r) => r.ri >= 0); if (!h) continue;
    const a = h.run.at(h.s, 0), t = f.tags;
    busStops.push({ id: f.id, x: a.x, z: a.z, y: surfY(a.x, a.z, 'walk'), run: h.run.id, s: h.s, heading: a.heading, name: t.name || '', ref: t.ref || '', shelter: t.shelter === 'yes', bench: t.bench === 'yes', bin: t.bin === 'yes', lit: t.lit === 'yes', routes: t.route_ref || '', osm: f });
  }
  const bgrid2 = makeGrid(64); for (const b of busStops) bgrid2.add(b, b.x, b.z, b.x, b.z);
  const busStopsNear = (x, z, r) => [...bgrid2.near(x, z, r)].filter((b) => Math.hypot(b.x - x, b.z - z) <= r);

  // ---- kerbside parking spans: a run on a parked side, kept clear of corners, crossings, bus stops and mouths ----
  const parking = [];
  for (const run of runs) {
    if (!run.park || run.len < 12) continue;
    const bad = [];
    for (const c of crossingsNear(run.pts[0], run.pts[1], run.len + 30)) { const h = nearestRun(c.x, c.z, 12, (r) => r === run); if (h) bad.push([h.s - 6, h.s + 6]); }
    for (const b of busStops) if (b.run === run.id) bad.push([b.s - 20, b.s + 6]);
    for (let v = 0; v < run.len; v += 2) { const p = run.at(v); if (junctionAt(p.x, p.z, 3)) bad.push([v - 2, v + 2]); }
    bad.push([-1e9, run.startCorner >= 0 || run.startJ >= 0 ? 10 : 2], [run.endCorner >= 0 || run.endJ >= 0 ? run.len - 10 : run.len - 2, 1e9]);
    bad.sort((a, b) => a[0] - b[0]);
    let s = 0;
    for (const [a, b] of bad) { if (a - s >= 6) parking.push({ run: run.id, s0: +s.toFixed(2), s1: +a.toFixed(2), w: run.park, ri: run.ri, side: run.side }); s = Math.max(s, b); }
    if (run.len - s >= 6) parking.push({ run: run.id, s0: +s.toFixed(2), s1: +run.len.toFixed(2), w: run.park, ri: run.ri, side: run.side });
  }

  // ---- building fronts (critique A4): what each footprint edge faces ---------------------------------------------
  const B = map.buildings, pathsG = makeGrid(32), mall = (map.paths || []).filter((p) => p.cls === 'pedestrian');
  mall.forEach((p) => { for (let k = 0; k + 1 < p.pts.length; k++) { const [ax, az] = p.pts[k], [bx, bz] = p.pts[k + 1]; pathsG.add([p, k], Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz)); } });
  const nearestMall = (x, z, reach) => { let best = null, bd = reach; for (const [p, k] of pathsG.near(x, z, reach)) { const d = segD(x, z, p.pts[k][0], p.pts[k][1], p.pts[k + 1][0], p.pts[k + 1][1]); if (d < bd) { bd = d; best = p; } } return best; };
  const frontsBy = new Array(B.length), fgrid = makeGrid(32), bgridF = makeGrid(32), CHECK = new Set([0.75, 1.75, 3.25, 5.25, 8.25, 12.25, 18.25]);
  const inRing = (x, z, r) => { let c = false; for (let k = 0, m = r.length - 1; k < r.length; m = k++) { const a = r[k], b = r[m]; if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  // (raised parts and canopies hang over the street or a podium: they do not block)
  B.forEach((b, bi) => { if (b.minH > 2.5) return; const xs = b.ring.map((p) => p[0]), zs = b.ring.map((p) => p[1]); bgridF.add(bi, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)); });
  const inOther = (x, z, bi) => { for (const o of bgridF.near(x, z, 0)) if (o !== bi && inRing(x, z, B[o].ring)) return true; return false; };
  const ringArea = (r) => { let a = 0; for (let k = 0; k < r.length; k++) { const p = r[k], q2 = r[(k + 1) % r.length]; a += p[0] * q2[1] - q2[0] * p[1]; } return a / 2; };
  for (let bi = 0; bi < B.length; bi++) {
    const ring = B[bi].ring, n = ring.length, sg = ringArea(ring) > 0 ? 1 : -1, list = [];
    for (let k = 0; k < n; k++) {
      const [ax, az] = ring[k], [bx, bz] = ring[(k + 1) % n], len = Math.hypot(bx - ax, bz - az) || 1e-6;
      // outward normal: (dz, -dx) for a ring of positive signed area in (x, z) (it runs clockwise seen from above)
      const nx = (sg * (bz - az)) / len, nz = (sg * -(bx - ax)) / len;
      const fr = { bi, k, ax, az, bx, bz, len, nx, nz, heading: Math.atan2(nx, nz), kind: 'none', dist: Infinity, walkW: 0, street: '', ri: -1, run: -1, kerbDist: Infinity, y: NaN, main: false };
      if (len >= 1.5) {
        // probe from three points along the edge, out to 25 m: the nearest footpath or road wins
        let best = Infinity, hit = null, code = 0, blocked = 0, selfHit = 0;
        for (const f of len > 6 ? [0.2, 0.5, 0.8] : [0.5]) {
          const px = ax + (bx - ax) * f, pz = az + (bz - az) * f;
          for (let d = 0.25; d < 25 && d < best; d += 0.5) {
            const m = maskAt(px + nx * d, pz + nz * d); if (m === 1 || m === 2) { best = d; hit = [px, pz]; code = m; break; }
            // a probe that runs into another building stops there: a party wall, or a street behind a neighbour
            if (CHECK.has(d) && inOther(px + nx * d, pz + nz * d, bi)) { if (d < 1) blocked++; break; }
            // (or back into this building: the inside of an L or U footprint's re-entrant corner)
            if (CHECK.has(d) && inRing(px + nx * d, pz + nz * d, ring)) { selfHit++; break; }
          }
        }
        if (hit) {
          fr.dist = +best.toFixed(2);
          const hx = hit[0] + nx * best, hz = hit[1] + nz * best;
          let w = 0; if (code === 2) { while (w < 20 && maskAt(hx + nx * (w + 0.5), hz + nz * (w + 0.5)) === 2) w += 0.5; }
          fr.walkW = w; fr.y = surfY(hx + nx * 0.3, hz + nz * 0.3);
          const kr = nearestRun(hx + nx * w, hz + nz * w, 6, (r) => r.ri >= 0);
          const mp = nearestMall(hx, hz, 10), nr = nearestRoad(hx + nx * (w + 1), hz + nz * (w + 1), 30);
          if (kr) { fr.run = kr.run.id; fr.kerbDist = +(best + Math.hypot(kr.x - hx, kr.z - hz)).toFixed(2); fr.ri = kr.run.ri; fr.street = kr.run.name; }
          else if (nr) { fr.ri = nr.ri; fr.street = nr.info.name; }
          fr.kind = best > 8 ? 'setback' : mp && (!kr || Math.hypot(kr.x - hx, kr.z - hz) > w + 4) ? 'mall' : 'street';
          if (fr.kind === 'mall') fr.street = mp.name || fr.street;
        } else if (blocked) fr.kind = 'party';
        else if (selfHit) fr.kind = 'none';
        else {
          // a footway or park path in front (no road or footpath within 25 m)
          for (let d = 0.25; d < 8; d += 0.5) if (maskAt(ax + (bx - ax) / 2 + nx * d, az + (bz - az) / 2 + nz * d) === 3) { fr.kind = 'path'; fr.dist = d; break; }
        }
      }
      list.push(fr); fgrid.add(fr, (ax + bx) / 2, (az + bz) / 2, (ax + bx) / 2, (az + bz) / 2);
    }
    // the main front: the edge on its addr:street if it has one, else the longest street (or mall) edge, closer and
    // on a bigger road breaking ties
    let m = null, ms = -Infinity;
    for (const f of list) if (f.kind === 'street' || f.kind === 'mall') { const sc = f.len - f.dist * 0.5 + (f.ri >= 0 && roads[f.ri].major ? 4 : 0) + (B[bi].addrStreet && f.street === B[bi].addrStreet ? 25 : 0); if (sc > ms) { ms = sc; m = f; } }
    if (m) m.main = true;
    frontsBy[bi] = list;
  }
  const fronts = { of: (bi) => frontsBy[bi] || [], main: (bi) => (frontsBy[bi] || []).find((f) => f.main) || null, near: (x, z, r) => [...fgrid.near(x, z, r)].filter((f) => Math.hypot((f.ax + f.bx) / 2 - x, (f.az + f.bz) / 2 - z) <= r) };

  const ms = (globalThis.performance || Date).now() - t0;
  const fk = {}; for (const l of frontsBy) for (const f of l) fk[f.kind] = (fk[f.kind] || 0) + 1;
  const jc = {}; for (const J of junctions) jc[J.control] = (jc[J.control] || 0) + 1;
  const xc = {}; for (const c of crossings) xc[c.kind] = (xc[c.kind] || 0) + 1;
  const stats = { ms: Math.round(ms), runs: runs.length, kerbKm: +(runs.reduce((s, r) => s + r.len, 0) / 1000).toFixed(1), backs: backs.length, corners: corners.length, junctions: junctions.length, control: jc,
    crossings: xc, busStops: busStops.length, parkingKm: +(parking.reduce((s, p) => s + p.s1 - p.s0, 0) / 1000).toFixed(1), fronts: fk };
  return { level: L, driveSide: 'left', lift, kerbH: lift.walk - lift.road, surfY, baseY, normalAt, roads, laneFrame, nearestRoad,
    runs, backs, corners, nearestRun, runsNear, cornersNear, junctions, junctionAt, nearestJunction, crossings, crossingsNear, busStops, busStopsNear, parking, fronts, stats };
}
