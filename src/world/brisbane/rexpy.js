// Riverside Expressway (Brisbane; elevated Pacific Motorway viaduct along the CBD's western river edge, Coronation Dr -> Gardens Point / Captain Cook Bridge). Brisbane only.
// Tags: [D] data  [S] sourced (Wikipedia "Riverside Expressway")  [P] photo-observed (Commons: AUS Brisbane CBD Riverside Expressway 002, 205 North Quay Riverside Expressway Oct 2023 01)  [I] inferred.
//   [D] The main carriageway ways (M3 "Riverside Expressway": 1241497659, 8014724, 61959500, 199150598, 530170061/2, 1376954307, 92214345, 245397852) are bridge:true, layer 1-2, atGrade:false, so no module
//       drew or drove them: this module IS the deck (drivable colliders, like victoria.js). The chain runs (-425,445) -> (-282,533) -> (-146,671) -> (72,877) -> (257,1118) -> (465,1420) -> (550,1542), ~1.7 km;
//       the ground under most of the middle is the river bed (-2.5), so the viaduct stands on wet piers at the water's edge, as in the photos. The Captain Cook Bridge end lies beyond the playable area (z > 1595).
//   [S] "an elevated section of the Pacific Motorway on the western side of the CBD, made up of bridges and flyovers"; Coronation Dr to Captain Cook Bridge at Gardens Point, ~3 km; construction late 1968,
//       completed 1975, opened 22 Jul 1976; crossed by the Kurilpa Bridge and the Victoria Bridge.
//   [P] pale concrete box-girder deck, white balustrade, slim oblong column pairs every ~30 m, deck ~6-8 m above the riverwalk.
//   [D] probed at HEAD (pl.supportY from above along the axis): the Kurilpa deck crosses at chainage ~295 (RL 18-21), the Victoria deck at ~725 (RL 9.2) and the Goodwill Bridge deck at ~1055 (RL 14-16.6), all over the river
//       (bed -2.5). Ground under the axis: bank 9.9 at the NW end, river bed d 40-1040, land 3.5-8.5 beyond d 1080.
//   [I] deck RL: ramps from the ground at the NW end (9.9) to 15.2 (over the bank top) and 13.8 under Kurilpa, climbs 1.2 % to 18.2 to pass OVER the Victoria Bridge (4.5 m over its rails), falls to 10.4 to pass UNDER the
//       Goodwill Bridge (deck 14-16.6) and ramps down to the ground at chainage 1150; 16 m wide (two carriageways), box girder 2.8 m, piers every 30 m except ~90 m free spans at the three crossings; colours.
//   [D] L64: the deck continues past chainage 1150 (OSM 92214345, 245397852, 61960051 reversed) OVER the toilet block (OSM 1339440385, lowered to 3.5 m at load in data/brisbane/index.js), the shore strip and the
//       Gardens Point ridge to the playable edge (z 1594.8, chainage ~1550), where a closed cross wall + jersey barrier end it (as gobetween.js); RL 12.0 at 1150 -> 17.4 at the edge, never under the highest ground across
//       its width + 0.3 m. Piers shift off at-grade roads / cycleways / the toilet. L70: ramp A (Margaret St link, OSM 42748001 + 1241497662) is built as a drivable ramp deck beside the main deck; the other motorway_link chains are not drawn. The ground blend applies at the NW end only.
//       The axis is shifted up to 2.6 m (+-70 m) away from the Kurilpa bank pier (-191.8,621.1). Drivable like victoria.js: deck colliders, collider walls (open for the last 2 m), pier AABBs.
// structure  one merged vertex-coloured mesh;  lights  one unlit HDR mesh bound to tod glow.fixtures (off by day).
import * as THREE from 'three';
import { Acc, member, obox, makePath, lerpK } from './kpbridge.js';
import { rasterDeck, clearDeckPoles, endW, deckCell } from './jollybridge.js';

const CONC = 0xcdccc4, CONC2 = 0xb9b8b0, GIRD = 0xc3c2ba, ASPH = 0x424345, ASPHF = 0x1c1d20, RAILW = 0xe9eae6, POLE = 0x6d7175, EDGE = 0xd9d8d0;
const IDS = [61960051, 245397852, 92214345, 1376954307, 530170062, 530170061, 199150598, 61959500, 8014724, 1241497659];   // SE -> NW, each way runs SE -> NW

const chaikin = (P, n) => {
  for (let k = 0; k < n; k++) {
    const Q = [P[0]];
    for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1]; Q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
    Q.push(P[P.length - 1]); P = Q;
  }
  return P;
};

const RAMP_DEFS = [
  { name: 'Margaret', ways: [42748001, 1241497662], push: [45, 200, 235] },
  { name: 'William', ways: [157480212, 483669181, 953305906], push: [45, 200, 235], bumps: [{ s: 1050, w: 32, lat: 22.4 }], follow: 125, cross: true },
  { name: 'Herschel', ways: [1241497660, 157480213, 1049194874, 1299582216, 8081552], push: [45, 200, 235], bumps: [{ s: 297, w: 35, lat: 17.4 }], trim: 194, endBend: { back: 12, k0: 14, k1: 10 } },
  { name: 'Turbot', ways: [42747899, 1241497661, 61959262, 1414195162], push: [45, 200, 235], trim: 300, taper: 28, flare: { len: 26, left: 1.2, right: 5.6 } },
];

// L70/L80: a ramp's OSM chain junction -> far end, trimmed at def.trim (shared by the builder and rampEndZones)
function rampChain(def, roads) {
  const wr = def.ways.map((id) => roads.find((r) => r.id === id)); if (wr.some((w) => !w)) return null;
    let rp = [];   // ways chained junction -> far end (each way flipped so it starts at the previous tail; the first so it ends at the next way)
    wr.forEach((w, wi) => {
      const pts = w.pts.map((p) => [p[0], p[1]]), dd = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (wi === 0 && wr.length > 1) { const nx = wr[1].pts, ne = [nx[0], nx[nx.length - 1]]; if (Math.min(...ne.map((q) => dd(pts[0], q))) < Math.min(...ne.map((q) => dd(pts[pts.length - 1], q)))) pts.reverse(); }
      else if (wi > 0 && dd(pts[0], rp[rp.length - 1]) > dd(pts[pts.length - 1], rp[rp.length - 1])) pts.reverse();
      for (const p of pts) { const q = rp[rp.length - 1]; if (!q || Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.3) rp.push(p); }
    });
    if (def.trim) { const o = [rp[0]]; let acc = 0; for (let i = 1; i < rp.length; i++) { const l = Math.hypot(rp[i][0] - rp[i - 1][0], rp[i][1] - rp[i - 1][1]); if (acc + l >= def.trim) { const t = (def.trim - acc) / l; o.push([rp[i - 1][0] + (rp[i][0] - rp[i - 1][0]) * t, rp[i - 1][1] + (rp[i][1] - rp[i - 1][1]) * t]); break; } acc += l; o.push(rp[i]); } rp = o; }
  return rp;
}

export function buildRiversideExpy(G, L, group) {
  const t0 = performance.now();
  const stats = { draws: 0, tris: 0, ms: 0, colliders: 0, walls: 0, piers: 0, lamps: 0 };
  const WY = L.waterY ?? 0.3;
  const gY = (x, z) => (G.groundY ? G.groundY(x, z) : L.terrainY(x, z));
  const roads = L.map.roads || [];
  const ways = IDS.map((id) => roads.find((r) => r.id === id));
  if (ways.some((w) => !w)) return { group: null, stats };
  let raw = [];
  for (const w of ways) for (const p of w.pts) { const q = raw[raw.length - 1]; if (!q || Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.5) raw.push([p[0], p[1]]); }
  raw.reverse();   // NW -> SE
  const HS = 8, HR = 7.6, HC = 7.1, E = 30;   // half widths; NW end blend zone (L64: the SE end is a closed barrier at the playable edge, not a ramp)
  const base = makePath(chaikin(raw, 2)), col = G.collision;
  // L64: the deck runs on to the playable edge (z 1594.8), where a closed cross wall stops it (as gobetween.js): TOT0 = first chainage at the edge + 1.5 m
  let TOT0 = base.TOT; { const zE = (L.playable ? L.playable.maxZ : 1594.76) - 0.3; for (let d = 0; d < base.TOT; d += 0.5) if (base.at(d).z >= zE) { TOT0 = Math.min(base.TOT, d + 1.5); break; } }
  // [D] the Kurilpa bank pier (kurilpa.js: circle r 1.25 at (-191.8,621.1), bed to RL 17.9) stands ~7 m beside the axis: shift the axis away from it over +-70 m so the deck edge clears it
  const KP = [-191.8, 621.1], dn = base.nearest(KP[0], KP[1]), en = base.at(dn), kpLat = (KP[0] - en.x) * (-en.uz) + (KP[1] - en.z) * en.ux, need = HS + 0.2 + 1.25 + 0.8;
  const shift = Math.abs(kpLat) < need ? -Math.sign(kpLat || 1) * (need - Math.abs(kpLat)) : 0, bump = (d) => { const u = Math.abs(d - dn) / 70; return u >= 1 ? 0 : 0.5 * (1 + Math.cos(Math.PI * u)); };
  // [D] L60: the NW cliff-top bank (terrain 0.2-2 m above the deck on the left edge at chainage 38-50, a cliff beyond it) rose through lane -5.5, so a car there straddled the bank and the slab: shift the axis 1.8 m riverward over +-20 m of chainage 44
  const RIV = 1.8, bump2 = (d) => { const u = Math.abs(d - 44) / 20; return u >= 1 ? 0 : 0.5 * (1 + Math.cos(Math.PI * u)); };
  const P2 = [];
  for (let d = 0; d < TOT0 + 1e-6; d += 3) { const e = base.at(Math.min(d, TOT0)), o = shift * bump(d) + RIV * bump2(d); P2.push([e.x - e.uz * o, e.z + e.ux * o]); }
  { const e = base.at(TOT0), o = shift * bump(TOT0) + RIV * bump2(TOT0); const q = [e.x - e.uz * o, e.z + e.ux * o], l = P2[P2.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 0.5) P2.push(q); }
  const { TOT, at, nearest: nearestSlow } = makePath(P2);
  // fast nearest-chainage: a 2 m resample hashed into 8 m cells (the 1.5 km deck makes the exact polyline search the slowest part of the boot), refined on the two neighbouring sub-segments
  const R = [], CELL = 8, grid = new Map();
  for (let d = 0; d < TOT + 1e-6; d += 2) { const e = at(Math.min(TOT, d)), k = Math.floor(e.x / CELL) * 100003 + Math.floor(e.z / CELL); R.push([e.x, e.z, Math.min(TOT, d)]); (grid.get(k) || grid.set(k, []).get(k)).push(R.length - 1); }
  const nearest = (x, z) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL); let bi = -1, bd = 1e18;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const l = grid.get((cx + i) * 100003 + cz + j); if (!l) continue; for (const q of l) { const dd = (R[q][0] - x) ** 2 + (R[q][1] - z) ** 2; if (dd < bd) { bd = dd; bi = q; } } }
    if (bi < 0) return nearestSlow(x, z);
    let best = R[bi][2], bb = bd;
    for (const [a, b] of [[bi - 1, bi], [bi, bi + 1]]) {
      if (a < 0 || b >= R.length) continue;
      const ax = R[a][0], az = R[a][1], dx = R[b][0] - ax, dz = R[b][1] - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), px = ax + dx * t, pz = az + dz * t, dd = (px - x) ** 2 + (pz - z) ** 2;
      if (dd < bb) { bb = dd; best = R[a][2] + (R[b][2] - R[a][2]) * t; }
    }
    return best;
  };
  const S = Acc(), Lt = Acc();
  const Fa = { pos: [], nor: [] };   // L86: flare deck tops, built in the ground road's own material (colour/texture/shadow match the street)
  const addWallToward = (a, b, ref, y0, y1) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; let nx = dz / l, nz = -dx / l;
    if ((ref[0] - a[0]) * nx + (ref[1] - a[1]) * nz < 0) { nx = -nx; nz = -nz; }
    col.addWall({ ax: a[0], az: a[1], bx: b[0], bz: b[1], nx, nz, y0, y1, tag: 'prop' }); stats.walls++;
  };
  const sp = at(0), ep = at(TOT);
  const gE = (d, o) => { const e = at(d); return gY(e.x - e.uz * o, e.z + e.ux * o); };   // ground at lateral offset o
  const gC = (d) => gE(d, 0);   // the ends blend to the centreline ground +-1.2 m laterally: the NW end sits on a cliff-edge bank (lateral ground falls 14 m over 18 m), so a fully laterally blended deck would be unwalkable
  const g0 = gY(sp.x, sp.z), g1 = gY(ep.x, ep.z), ENDN = 1e9;   // (endW with a huge TOT: the ground blend applies to the NW end only)
  const prof = [[0, g0 + 0.02], [90, 15.2], [335, 13.8], [690, 18.2], [760, 18.2], [1000, 10.4], [1060, 10.4], [1150, 12.0], [1340, 12.7], [1440, 13.7], [1500, 15.3], [1530, 16.4], [TOT, 17.4]];   // [I] under Kurilpa, over Victoria, under Goodwill, then over the toilet block and the Gardens Point shore strip, climbing the ridge to the Captain Cook Bridge approach
  const FREE = [[255, 345], [695, 765], [1015, 1090]], inFree = (d) => FREE.some(([a, b]) => d > a && d < b);   // crossings: no piers, no lamps
  // L64: SE of chainage 1100 the deck is never lower than the highest ground across its width + 0.3 m (the Gardens Point ridge rises 15 -> 18 m at the playable edge), raised at <= 4.5 % grade
  const DK0 = 1100, DKS = 2, DKN = Math.ceil((TOT - DK0) / DKS) + 1, dk = new Float32Array(DKN);
  for (let i = 0; i < DKN; i++) { const d = DK0 + i * DKS; let m = -1e9; for (const o of [-HS, -4, 0, 4, HS]) m = Math.max(m, gE(Math.min(d, TOT), o)); dk[i] = Math.max(lerpK(prof, d), m + 0.3); }
  for (let i = 1; i < DKN; i++) dk[i] = Math.max(dk[i], dk[i - 1] - 0.045 * DKS);
  for (let i = DKN - 2; i >= 0; i--) dk[i] = Math.max(dk[i], dk[i + 1] - 0.045 * DKS);
  const deckY = (d) => { if (d <= DK0) return lerpK(prof, d); const u = (d - DK0) / DKS, i = Math.min(DKN - 2, Math.floor(u)), t = Math.min(1, u - i); return dk[i] + (dk[i + 1] - dk[i]) * t; };
  const lat = (d, o) => Math.max(-2.4, Math.min(2.4, gE(d, o) - gC(d)));   // lateral ground relative to the centreline ground, clamped to +-2.4 m (L90: was 1.2, left a collider lip on the NW cliff bank)
  const surf = (d, o) => { const b = deckY(d), w = endW(d, ENDN, E); return w ? b + w * lat(d, o) : b; };   // the centreline follows the profile (ends on the ground); the sides take the lateral ground deviation only, so a cliff-edge bank never drags the deck down
  const frame = (d) => { const e = at(d); return { ...e, d, y: surf(d, 0), nx: -e.uz, nz: e.ux }; };
  const pt = (f, o, dy = 0) => [f.x + f.nx * o, (o ? surf(f.d, o) : f.y) + dy, f.z + f.nz * o];
  const yawOf = (f) => Math.atan2(f.ux, f.uz);
  const gE2 = (f, o) => gY(f.x + f.nx * o, f.z + f.nz * o);
  const STEP = 12, segs = [];
  for (let d = 0; d < TOT - 1e-6;) { const e = Math.min(TOT, d + STEP); segs.push([d, e]); d = e; }

  // ---- L70 ramps: OSM motorway_link chains leaving the deck (decks of their own, drivable like the Rex deck) ----
  // [D] chain A: 42748001 (L2, w7.2) + 1241497662 (L1, w7.2) leave the deck at chainage ~1485 (lat 0.2) and run beside it (lat 11-12) down to the at-grade link 785480295 at (400,1328), OSM bridge:true so nothing drew them.
  //     The other chains (B Alice, C, D Elizabeth, R1-R4) join the undrawn opposite carriageway, or cross over the Rex / the Kurilpa and Victoria bridges and the bank, and are NOT built here.
  // [I] the ramp starts on the deck axis, peels off at ~10 deg and runs flush beside the slab (lateral 12.8 = slab 8 + half ramp 4.4 + 0.4), the slab edge parapet opens over the merge; the deck follows the
  //     Rex deck for the first 45 m then descends linearly to the ground at the at-grade link (4.5 % grade). Same deck construction as the Rex (box girder, slab, asphalt, parapets, piers, same collider mechanism).
  const HSr = 4.4, HRr = 4.3, HCr = 3.6, LATMIN = 13.4, RAMP_Y_GAP = 0.06, RAMP_MERGE = 45, RAMP_GRADE = 0.07, GORE_FAR = 4;
  const ssm = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
  const rexLat = (x, z, s) => { const e = at(s); return (x - e.x) * -e.uz + (z - e.z) * e.ux; };
  // L73: more chains, per-ramp options: bumps (lateral outward bumps keyed on the Rex chainage, to clear a pier beside the deck), follow (metres the ramp follows the Rex deck height, default RAMP_MERGE),
  //     cross (the ramp crosses OVER the Rex: >= 6.1 m above the Rex deck while within the slab footprint + 8 m), trim (cut the OSM chain at this arclength).
  // [D] D William/Elizabeth: 157480212 + 483669181 + 953305906 (L0 road, deck ends on it) from the Rex at chainage 1145 (lat 0), runs beside the deck at lat 13.4 (bump to 22.4 at s1050 to clear the nbbridge pier circle (288.7,1192.2)),
  //     under nbbridge (follows the Rex deck 125 m), then climbs 7 % over the Rex (chainage 895-872) and on to William St.
  // [D] R3 Herschel St: 1241497660, 157480213, 1049194874, 1299582216, 8081552 from chainage 366 (lat -0.4) beside the deck at lat -13.4 (bump to -17.4 at s297 to clear the Kurilpa bank pier (-191.8,621.1)) up to the sea wall at (-251,528).
  // [D] R2 Turbot St: 42747899, 1241497661, 61959262, 1414195162 from chainage 667 (lat -0.1), along the river at lat -13.4 then up over the bank to Turbot St, trimmed at 300 m (the at-grade 1049192984 is a drawn road).
  const ramps = [], openings = [];
  for (const def of RAMP_DEFS) {
    const rp = rampChain(def, roads); if (!rp) continue;
    const pre = makePath(chaikin(rp, 2)), Q = [], lcs = [];
    const e45 = pre.at(Math.min(pre.TOT, 45)), sgn = Math.sign(rexLat(e45.x, e45.z, nearest(e45.x, e45.z))) || 1;
    for (let m = 0; m < pre.TOT + 1e-6; m += 3) {
      const mm = Math.min(m, pre.TOT), e0 = pre.at(mm), s = nearest(e0.x, e0.z), e = at(s), lat = rexLat(e0.x, e0.z, s);
      let l2 = lat;
      if (mm < def.push[2]) {
        let tgt = sgn * LATMIN * ssm(mm / def.push[0]);
        for (const b of def.bumps || []) { const u = Math.abs(s - b.s) / b.w; if (u < 1) tgt = sgn * Math.max(Math.abs(tgt), LATMIN + (b.lat - LATMIN) * 0.5 * (1 + Math.cos(Math.PI * u))); }
        const latP = Math.abs(lat) > Math.abs(tgt) && Math.sign(lat) === sgn ? lat : tgt, w = mm <= def.push[1] ? 1 : 1 - ssm((mm - def.push[1]) / (def.push[2] - def.push[1])); l2 = lat + (latP - lat) * w; }
      Q.push([e.x - e.uz * l2, e.z + e.ux * l2]); lcs.push(sgn * l2);
    }
    if (def.endBend) {   // L76: the OSM hairpin at the sea wall (heading turns 110 deg in ~14 m, radius ~5 m) stalled the outer lanes: the last `back` samples become a cubic Bezier from the same start tangent to the same end point and tangent (min radius ~7.6 m)
      const { back, k0, k1 } = def.endBend, n = Q.length, i0 = n - 1 - back;
      if (i0 >= 1) {
        const P0 = Q[i0], P3 = Q[n - 1], Pm = Q[i0 - 1], Pe = Q[n - 2], un = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
        const t0 = un(Pm, P0), t1 = un(Pe, P3), C1 = [P0[0] + t0[0] * k0, P0[1] + t0[1] * k0], C2 = [P3[0] - t1[0] * k1, P3[1] - t1[1] * k1];
        Q.length = i0 + 1;
        for (let i = 1; i <= 25; i++) { const t = i / 25, u = 1 - t; Q.push([u * u * u * P0[0] + 3 * u * u * t * C1[0] + 3 * u * t * t * C2[0] + t * t * t * P3[0], u * u * u * P0[1] + 3 * u * u * t * C1[1] + 3 * u * t * t * C2[1] + t * t * t * P3[1]]); }
      }
    }
    const RP = makePath(Q), Lr = RP.TOT, rat = RP.at, rnear = RP.nearest;
    const N = Math.ceil(Lr / 2) + 1, ys = new Float32Array(N), gEnd = gY(rat(Lr).x, rat(Lr).z) + 0.02;
    const rxs = (m) => { const e = rat(Math.min(m, Lr)); return nearest(e.x, e.z); };
    const fol = def.follow || RAMP_MERGE, yM = deckY(rxs(fol)) - RAMP_Y_GAP;
    for (let i = 0; i < N; i++) {
      const m = Math.min(Lr, i * 2);
      ys[i] = m <= fol ? deckY(rxs(m)) - RAMP_Y_GAP : yM + (gEnd - yM) * (m - fol) / (Lr - fol);
      if (def.cross && m > 100) { const e = rat(m), s = nearest(e.x, e.z); if (Math.abs(rexLat(e.x, e.z, s)) < HSr + 7.9) ys[i] = Math.max(ys[i], deckY(s) + 6.1); }   // over the Rex: soffit 2.8 m above the Rex wall tops
      if (m <= Lr - 25) { const e = rat(m); let mg = -1e9; for (const o of [-HSr, 0, HSr]) mg = Math.max(mg, gY(e.x - e.uz * o, e.z + e.ux * o)); ys[i] = Math.max(ys[i], mg + 0.3); }
    }
    for (let i = 1; i < N; i++) ys[i] = Math.max(ys[i], ys[i - 1] - RAMP_GRADE * 2);
    for (let i = N - 2; i >= 0; i--) ys[i] = Math.max(ys[i], ys[i + 1] - RAMP_GRADE * 2);
    const yR = (m) => { const u = Math.max(0, Math.min(N - 1.001, m / 2)), i = Math.floor(u); return ys[i] + (ys[i + 1] - ys[i]) * (u - i); };
    const rf = (m) => { const e = rat(m); return { ...e, d: m, y: yR(m), nx: -e.uz, nz: e.ux }; };
    // which ramp side faces away from the Rex: outer parapet starts where its line meets the slab parapet line (lateral 7.75); inner parapet where the ramp inner face clears the slab (lateral >= 8.1)
    const m100 = Math.min(100, Lr / 2), f100 = rf(m100), s100 = nearest(f100.x, f100.z), outer = Math.sign((rexLat(f100.x + f100.nx, f100.z + f100.nz, s100) - rexLat(f100.x, f100.z, s100)) * sgn) || 1;
    let mA = Lr, mB = Lr;
    for (let m = 0; m <= Lr; m += 1) { const e = rat(m), lt = sgn * rexLat(e.x, e.z, nearest(e.x, e.z)); if (mA === Lr && lt >= 3.6) mA = m; if (lt >= 13.3) { mB = m; break; } }   // (L73: measured on the final path, not on the pre-push index)
    let mEB = 0; for (let m = 0; m <= Lr; m += 2) { const e = rat(m); let mg = 1e9; for (const o of [-HSr, 0, HSr]) mg = Math.min(mg, gY(e.x - e.uz * o, e.z + e.ux * o)); if (yR(m) - mg >= 0.8) mEB = m; }
    const eA = rat(mA), eB = rat(mB), sA = nearest(eA.x, eA.z), sB = nearest(eB.x, eB.z);
    // L73: the opening is 6 m longer at the junction end (the Rex edge wall tip must not stand where the outer lane crosses the slab edge)
    openings.push({ sd: sgn, a: Math.min(sA, sB) - (sA < sB ? 6 : GORE_FAR), b: Math.max(sA, sB) + (sA < sB ? GORE_FAR : 6) });
    ramps.push({ def, RP, Lr, rat, rnear, yR, rf, outer, mA, mB, mEB, sgn, sA, sB });
  }
  // L73: a Rex lamp pole / arm that stands inside (or within 0.3 m of) a ramp deck footprint is dropped
  const rampPts = ramps.map((R) => Array.from({ length: Math.ceil(R.Lr / 2) + 1 }, (_, i) => { const e = R.rat(Math.min(R.Lr, i * 2)); return [e.x, e.z]; }));
  const underRamp = (x, z) => rampPts.some((P) => P.some((q) => Math.hypot(q[0] - x, q[1] - z) < HSr + 0.3));
  const cutPieces = (d0, d1, sd) => {   // [d0,d1] minus the slab-edge openings on side sd
    let P = [[d0, d1]];
    for (const o of openings) { if (o.sd !== sd) continue; const Q2 = []; for (const [a, b] of P) { if (b <= o.a || a >= o.b) { Q2.push([a, b]); continue; } if (a < o.a) Q2.push([a, o.a]); if (b > o.b) Q2.push([o.b, b]); } P = Q2; }
    return P.filter(([a, b]) => b - a > 0.05);
  };

  // L94: visual parapet pieces. In the NW end zone (d < 60) the lateral blend puts the deck edge at/above the terrain beside it (the street bank) while the +side stays over the cliff;
  // split into 3 m pieces so the parapet follows the blended edge and drop pieces whose terrain is within 0.5 m of the edge (nothing to guard, a wall standing on the street).
  const PAR_END = 60, parBuried = (d, sd) => { const o = sd * (HS - 0.25); return gE(d, o) > surf(d, o) - 0.5; };
  const parapetPieces = (d0, d1, sd) => {
    const out = [];
    for (const [a, b] of cutPieces(d0, d1, sd)) {
      if (a >= PAR_END) { out.push([a, b]); continue; }
      for (let t = a; t < b - 1e-6; t += 3) { const u = Math.min(b, t + 3); if (!(parBuried(t, sd) && parBuried(u, sd))) out.push([t, u]); }
    }
    return out;
  };

  // ---- deck: slab + box girder + asphalt + median + parapets ----
  for (const [d0, d1] of segs) {
    const a = frame(d0), b = frame(d1);
    if (d0 < E) {   // L98: end zone: the girder top follows the lowered blended deck (4 x 3 m pieces, top 0.55 m under the lowest deck point across the girder width) so it never stands proud of the +side edge as a white wedge
      const gTop = (d) => { let m = 1e9; for (const o of [-4.6, -2.3, 0, 2.3, 4.6]) m = Math.min(m, surf(d, o)); return m - 0.55 - 1.4; };
      for (let q = 0; q < 4; q++) { const da = d0 + (d1 - d0) * q / 4, db = d0 + (d1 - d0) * (q + 1) / 4, fa = frame(da), fb = frame(db); member(S, GIRD, [fa.x, gTop(da), fa.z], [fb.x, gTop(db), fb.z], 9.2, 2.8); }
    } else member(S, GIRD, pt(a, 0, -1.9), pt(b, 0, -1.9), 9.2, 2.8);                          // box girder
    if (d0 < E) {   // end zone: lateral strips following the blended surface (collider never proud of the slab)
      const NS = 8, sw = 2 * HS / NS, sub = 4;
      for (let q = 0; q < sub; q++) {
        const qa = frame(d0 + (d1 - d0) * q / sub), qb = frame(d0 + (d1 - d0) * (q + 1) / sub);
        for (let k = 0; k < NS; k++) { const c0 = -HS + k * sw, c1 = c0 + sw, cm = (c0 + c1) / 2; deckCell(S, Math.abs(cm) < HC ? ASPH : CONC, pt(qa, c0, -0.03), pt(qb, c0, -0.03), pt(qb, c1, -0.03), pt(qa, c1, -0.03)); }
      }
    } else {
      member(S, CONC, pt(a, 0, -0.25), pt(b, 0, -0.25), 2 * HS, 0.5);
      member(S, ASPH, pt(a, 0, -0.01), pt(b, 0, -0.01), 2 * HC, 0.04);
    }
    for (const sd of [1, -1]) for (const [pa0, pb0] of parapetPieces(d0, d1, sd)) {   // (L70: the slab-edge parapet opens where a ramp leaves the deck)
      const a = pa0 === d0 ? frame(d0) : frame(pa0), b = pb0 === d1 ? frame(d1) : frame(pb0);
      member(S, CONC2, pt(a, sd * (HS - 0.25), 0.3), pt(b, sd * (HS - 0.25), 0.3), 0.5, 0.9);   // parapet base
      member(S, RAILW, pt(a, sd * (HS - 0.25), 0.9), pt(b, sd * (HS - 0.25), 0.9), 0.14, 0.12);  // white top rail
      member(Lt, 0x4fd6ff, pt(a, sd * (HS + 0.03), 0.62), pt(b, sd * (HS + 0.03), 0.62), 0.16, 0.22);   // [I] continuous cyan edge line on the parapet outer face (as kurilpa.js edge lines): reads from road, riverbank and below
      member(Lt, 0xfff0d0, pt(a, sd * (HS - 0.25), 1.02), pt(b, sd * (HS - 0.25), 1.02), 0.16, 0.08);   // [I] warm line on top of the white rail
    }
  }
  stats.colliders += rasterDeck(col, Array.from({ length: Math.ceil(TOT / 2) + 1 }, (_, i) => frame(Math.min(TOT, i * 2))), HS, deckY, nearest, 'prop', { blend: { E, TOT: ENDN, target: (x, z, d, b) => b + Math.max(-2.4, Math.min(2.4, gY(x, z) - gC(d))) } });
  stats.polesCleared = clearDeckPoles(col, at, nearest, TOT, HC + 0.5, deckY);   // L46: no street-furniture pole stands in a lane of the deck (cars drive it)
  for (const sd of [1, -1]) {
    for (let k = 0; k < segs.length; k++) for (const [w0, w1] of cutPieces(Math.max(segs[k][0], 2), segs[k][1], sd)) {   // collider walls, none on the first 2 m of the NW end (the SE end is closed); L70: open over a ramp merge
      if (w1 - w0 < 0.5) continue;
      const pa = pt(frame(w0), sd * HR), pb = pt(frame(w1), sd * HR), c = frame((w0 + w1) / 2);
      addWallToward([pa[0], pa[2]], [pb[0], pb[2]], [c.x, c.z], Math.min(pa[1], pb[1]) - 0.3, Math.max(pa[1], pb[1]) + 2.3);
    }
    for (let d = 20 + (sd > 0 ? 0 : 16); d < TOT - 20; d += 32) {   // lamp poles with curved arms over the road
      if (inFree(d)) continue;
      const f = frame(d), p = pt(f, sd * (HS - 0.2)), top = [p[0], p[1] + 9, p[2]], arm = pt(f, sd * (HS - 3.4), 9.3);
      if (underRamp(p[0], p[2]) || underRamp(arm[0], arm[2])) continue;
      member(S, POLE, p, top, 0.22, 0.22); member(S, POLE, top, arm, 0.1, 0.1);
      // [I] night read: a 1.8 m luminaire aligned to the road (the jollybridge 0.6 m sliver faced world Z and vanished at 48 m spacing) + a warm halo under it
      member(Lt, 0xf4f8ff, [arm[0] - f.ux * 0.9, arm[1] - 0.12, arm[2] - f.uz * 0.9], [arm[0] + f.ux * 0.9, arm[1] - 0.12, arm[2] + f.uz * 0.9], 0.45, 0.16);
      member(Lt, 0xffe2b0, [arm[0] - f.ux * 0.6, arm[1] - 0.3, arm[2] - f.uz * 0.6], [arm[0] + f.ux * 0.6, arm[1] - 0.3, arm[2] + f.uz * 0.6], 0.8, 0.06); stats.lamps++;
    }
  }

  {   // L64: closed end at the playable edge: a cross wall across the deck (the barrier boxes beyond may be lower than the deck) and a visible jersey barrier + rail
    const f = frame(TOT - 0.8), a = pt(f, -HR), b = pt(f, HR), g = frame(TOT - 8);
    addWallToward([a[0], a[2]], [b[0], b[2]], [g.x, g.z], f.y - 1, f.y + 3);
    const fe = frame(TOT - 1.2);
    member(S, CONC2, pt(fe, -HS + 0.25, 0.65), pt(fe, HS - 0.25, 0.65), 0.6, 1.3);
    member(S, RAILW, pt(fe, -HS + 0.25, 1.4), pt(fe, HS - 0.25, 1.4), 0.2, 0.14);
  }

  // ---- piers: oblong column pairs every ~30 m under the box girder, cross-head, to the ground / river bed ----
  // L64: SE of the toilet block a pier is shifted along the deck (0, -4, +4, -8, +8, -12, +12 m) off the at-grade roads, cycleways and the toilet; failing that its columns slide in to +-2.0 m
  const grd = (L.map.roads || []).filter((r) => r.pts && !r.bridge && (r.layer || 0) <= 0), cyc = (L.map.paths || []).filter((p) => /cycleway/.test(p.cls) && p.pts);
  const toil = (L.map.buildings || []).find((b) => b.id === 1339440385), toilRing = toil ? [...toil.ring, toil.ring[0]] : null;
  const dseg = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
  const dpoly = (x, z, P) => { let m = 1e9; for (let i = 0; i + 1 < P.length; i++) m = Math.min(m, dseg(x, z, P[i], P[i + 1])); return m; };
  const ptClear = (x, z, grdThr = 1.9) => {
    if (toilRing && dpoly(x, z, toilRing) < 2.8) return false;
    for (const r of grd) if (dpoly(x, z, r.pts) - (r.width || 4) / 2 < grdThr) return false;
    for (const p of cyc) if (dpoly(x, z, p.pts) - (p.width || 2) / 2 < 1.6) return false;
    return true;
  };
  const colClear = (d, lt, grdThr = 1.9) => {
    const f = frame(d);
    for (const sd of [1, -1]) { const c = pt(f, sd * lt); if (!ptClear(c[0], c[2], grdThr)) return false; }
    return true;
  };
  const sideClear = (d, sdn, lt, grdThr) => { const c = pt(frame(d), sdn * lt); return ptClear(c[0], c[2], grdThr); };
  for (let d0 = 15; d0 < TOT - 6; d0 += 30) {
    if (inFree(d0)) continue;
    let d = d0, LCp = 3.6, LCn = 3.6;
    if (d0 >= 1150) {
      let ok = false;
      for (const sh of [0, -4, 4, -8, 8, -12, 12]) if (d0 + sh < TOT - 6 && colClear(d0 + sh, 3.6)) { d = d0 + sh; ok = true; break; }
      if (!ok) for (const sh of [0, -4, 4]) if (d0 + sh < TOT - 6 && colClear(d0 + sh, 2.0)) { d = d0 + sh; LCp = LCn = 2.0; ok = true; break; }
      // L70: the service road OSM 785480299 runs parallel to the deck at lateral -5.2..-5.7 (carriageway edge 3.3-3.8 m off the axis), so no shift along the deck clears it: slide only the offending column
      // inboard (3.0 -> 1.4 m; AABB +-1.2 m, so 0.1+ m clear of the carriageway), keep the other at 3.6, the cross-head spans both
      if (!ok) for (const sh of [0, -4, 4, -8, 8]) {
        if (d0 + sh >= TOT - 6) continue;
        const pick = (sdn) => [3.6, 3.0, 2.4, 1.8, 1.4].find((lt) => sideClear(d0 + sh, sdn, lt, 1.35));
        const a = pick(1), b = pick(-1);
        if (a && b) { d = d0 + sh; LCp = a; LCn = b; ok = true; break; }
      }
      if (!ok) continue;   // L90: nowhere clear (chainage 1215: the at-grade link 785480295 and the Margaret ramp run under the deck there): no pier, instead of a column standing on the road
    }
    const f = frame(d), yaw = yawOf(f), yT = f.y - 3.3, g = Math.min(gY(f.x, f.z), gE(d, 4.4), gE(d, -4.4));
    if (yT - g < 1.2) continue;
    const ch = pt(f, (LCp - LCn) / 2);
    obox(S, GIRD, ch[0], yT - 0.4, ch[2], LCp + LCn + 4.2, 0.8, 2.6, yaw);                              // cross-head
    for (const [sd, LC] of [[1, LCp], [-1, LCn]]) {
      const c = pt(f, sd * LC), gc = gE(d, sd * LC), yb = gc - 0.8;
      obox(S, CONC, c[0], (yb + yT - 0.8) / 2, c[2], 1.5, yT - 0.8 - yb, 2.4, yaw);
      if (gc < WY + 1) obox(S, CONC2, c[0], (yb + WY + 1.0) / 2, c[2], 2.1, WY + 1.0 - yb, 3.0, yaw);   // wet footing collar
      col.addBox({ minX: c[0] - 1.2, maxX: c[0] + 1.2, minZ: c[2] - 1.2, maxZ: c[2] + 1.2, y0: yb, y1: yT - 0.8, tag: 'prop' }); stats.colliders++;
    }
    stats.piers++;
  }

  // ---- L70 ramp decks: same construction as the Rex deck (box girder, slab, asphalt, parapets, collider walls, piers) on their own path; the deck boxes are deck:true, so cars sample them like the Rex ----
  stats.ramps = 0;
  for (const R of ramps) {
    const { Lr, rat, rnear, yR, rf, outer, mA, mB, mEB } = R, rpt = (f, o, dy = 0) => [f.x + f.nx * o, f.y + dy, f.z + f.nz * o];
    const TP = R.def.taper || 0, tE = Lr - TP, TLAT = 1.2, FL = R.def.flare, ssm = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
    // L80: flare - over the last FL.len m the deck fans out (smoothstep) from +-HSr to [-HSr-left, +HSr+right] so it merges into the ground road beside it instead of a plain taper
    const hwOf = (d) => { const u = FL ? ssm((d - (Lr - FL.len)) / FL.len) : 0; return FL ? [HSr + FL.left * u, HSr + FL.right * u] : [HSr, HSr]; };
    // L86: visual-only rounded nose (the collider keeps hwOf): the fan closes in an ellipse over the last NR m instead of a straight cut
    const NR = 8, nose = (d) => FL && d > Lr - NR ? Math.sqrt(Math.max(0, 1 - ((d - (Lr - NR)) / NR) ** 2)) : 1, hwVis = (d) => { const h = hwOf(d), m = nose(d); return [h[0] * m, h[1] * m]; };
    const tpt = (f, o) => { const w = endW(Lr - f.d, 1e9, TP), g0 = gY(f.x, f.z), y = f.y + (o && w ? w * Math.max(-TLAT, Math.min(TLAT, gY(f.x + f.nx * o, f.z + f.nz * o) - g0)) : 0) - 0.03 - (FL ? 0.1 * ssm((f.d - (Lr - 4)) / 4) : 0); return [f.x + f.nx * o, y, f.z + f.nz * o]; };   // (the tip sinks 0.13 m so it is buried under the ground, never coplanar)
    const flareCell = (p00, p01, p11, p10, th = 0.5) => {   // L86: up-facing top into Fa (road material), underside into S (so nothing shows through)
      const put = (a, b, c, up) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        if ((ny >= 0) !== up) { [b, c] = [c, b]; nx = -nx; ny = -ny; nz = -nz; } Fa.pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) Fa.nor.push(nx, ny, nz); };
      put(p00, p01, p11, true); put(p00, p11, p10, true);
      const dn = (p) => [p[0], p[1] - th, p[2]], dd = (a, b, c, up) => { const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]); if ((ny >= 0) === up) S.tri(a, b, c, GIRD); else S.tri(a, c, b, GIRD); };
      dd(dn(p00), dn(p01), dn(p11), false); dd(dn(p00), dn(p11), dn(p10), false);
    };
    for (let d0 = 0; d0 < Lr - 1e-6; d0 += STEP) {
      const d1 = Math.min(Lr, d0 + STEP), a = rf(d0), b = rf(d1);
      member(S, GIRD, rpt(a, 0, -1.9), rpt(b, 0, -1.9), 5.1, 2.8);
      const dm = TP ? Math.min(d1, Math.max(d0, tE)) : d1;   // L76: past tE (taper option) the deck surface is laid as lateral strips that follow the ground to meet it at every offset
      if (dm > d0 + 1e-6) {
        const ma = rf(d0), mb = rf(dm);
        member(S, CONC, rpt(ma, 0, -0.25), rpt(mb, 0, -0.25), 2 * HSr, 0.5);
        if (FL && G.mats) {   // L86: fade the deck asphalt toward the (darker, textured) ground road tone over the 40 m before the flare
          for (let q0 = ma.d; q0 < mb.d - 1e-6; q0 += 4) { const q1 = Math.min(mb.d, q0 + 4), qa = rf(q0), qb = rf(q1), t = ssm(((q0 + q1) / 2 - (tE - 40)) / 40);
            member(S, new THREE.Color(ASPH).lerp(new THREE.Color(ASPHF), t).getHex(), rpt(qa, 0, -0.01), rpt(qb, 0, -0.01), 2 * HCr, 0.04); }
        } else member(S, ASPH, rpt(ma, 0, -0.01), rpt(mb, 0, -0.01), 2 * HCr, 0.04);
      }
      if (dm < d1 - 1e-6) {
        const NS = FL ? 10 : 8, sub = Math.max(1, Math.ceil((d1 - dm) / 3));
        for (let q = 0; q < sub; q++) {
          const qa = rf(dm + (d1 - dm) * q / sub), qb = rf(dm + (d1 - dm) * (q + 1) / sub), ha = hwVis(qa.d), hb = hwVis(qb.d);
          for (let k = 0; k < NS; k++) {
            const a0 = -ha[0] + k * (ha[0] + ha[1]) / NS, a1 = -ha[0] + (k + 1) * (ha[0] + ha[1]) / NS, b0 = -hb[0] + k * (hb[0] + hb[1]) / NS, b1 = -hb[0] + (k + 1) * (hb[0] + hb[1]) / NS, cm = (a0 + a1 + b0 + b1) / 4;
            const asph = FL ? true : Math.abs(cm) < HCr;   // L86: the whole flare is road (no cream edge cells)
            if (FL && G.mats) flareCell(tpt(qa, a0), tpt(qb, b0), tpt(qb, b1), tpt(qa, a1));
            else deckCell(S, asph ? ASPH : CONC, tpt(qa, a0), tpt(qb, b0), tpt(qb, b1), tpt(qa, a1));
          }
        }
      }
      for (const sd of [outer, -outer]) {
        const from = sd === outer ? mA : mB, p0 = Math.max(d0, from), p1 = Math.min(d1, mEB, FL ? tE : Lr);   // (L80: the rails stop where the flare starts)
        if (p1 - p0 < 0.3) continue;
        for (let q0 = p0; q0 < p1 - 1e-6; q0 += 4) {   // L73: 4 m pieces: on the bends a 12 m chord cut into the inside lane
          const q1 = Math.min(p1, q0 + 4), pa = rf(q0), pb = rf(q1), o = sd * (HSr - 0.25);
          member(S, CONC2, rpt(pa, o, 0.3), rpt(pb, o, 0.3), 0.5, 0.9);
          member(S, RAILW, rpt(pa, o, 0.9), rpt(pb, o, 0.9), 0.14, 0.12);
          member(Lt, 0x4fd6ff, rpt(pa, sd * (HSr + 0.03), 0.62), rpt(pb, sd * (HSr + 0.03), 0.62), 0.16, 0.22);
          member(Lt, 0xfff0d0, rpt(pa, o, 1.02), rpt(pb, o, 1.02), 0.16, 0.08);
          const wa = rpt(pa, sd * HRr), wb = rpt(pb, sd * HRr), c = rf((q0 + q1) / 2);
          addWallToward([wa[0], wa[2]], [wb[0], wb[2]], [c.x, c.z], Math.min(wa[1], wb[1]) - 0.3, Math.max(wa[1], wb[1]) + 2.3);
        }
      }
    }
    if (R.def.closed) {   // L73: a ramp that ends mid-bank (R3: the OSM chain turns 90 deg into the sea wall, too tight for a deck) is closed like the Rex end: cross wall + jersey barrier + rail
      const f = rf(Lr - 0.8), a = rpt(f, -HRr), b = rpt(f, HRr), g = rf(Lr - 8);
      addWallToward([a[0], a[2]], [b[0], b[2]], [g.x, g.z], f.y - 1, f.y + 3);
      const fe = rf(Lr - 1.2);
      member(S, CONC2, rpt(fe, -HSr + 0.25, 0.65), rpt(fe, HSr - 0.25, 0.65), 0.6, 1.3);
      member(S, RAILW, rpt(fe, -HSr + 0.25, 1.4), rpt(fe, HSr - 0.25, 1.4), 0.2, 0.14);
    }
    const frames = Array.from({ length: Math.ceil(Lr / 2) + 1 }, (_, i) => { const f = rf(Math.min(Lr, i * 2)); if (!FL || f.d <= Lr - FL.len) return f; const [hl, hr] = hwOf(f.d), k = (hl + hr) / 2 / HSr, sh = (hr - hl) / 2; return { ...f, x: f.x + f.nx * sh, z: f.z + f.nz * sh, nx: f.nx * k, nz: f.nz * k }; });   // L80: the collider follows the fan (centre shifted, normal scaled)
    stats.colliders += TP
      ? rasterDeck(col, frames, HSr, (d) => yR(Lr - d), (x, z) => Lr - rnear(x, z), 'prop', { blend: { E: TP, TOT: 1e9, target: (x, z, d, b) => { const e = rat(Lr - d); return b + Math.max(-TLAT, Math.min(TLAT, gY(x, z) - gY(e.x, e.z))); } } })   // (the chainage reversed, so the blend acts on the far end only)
      : rasterDeck(col, frames, HSr, yR, rnear, 'prop');
    stats.polesCleared += clearDeckPoles(col, rat, rnear, Lr, HCr + 0.5, (m) => yR(m) - 6.5, 4);   // (L73: a pole on the ground within 8.5 m under a low ramp deck pierces it: cleared, as on the Rex)
    for (let m0 = 60; m0 < Lr - 10; m0 += 30) {   // single column under the centreline, shifted along the ramp off at-grade roads
      let m = m0, ok = false;
      for (const sh of [0, -4, 4, -8, 8, -12, 12]) { const q = rat(m0 + sh); if (m0 + sh < Lr - 10 && ptClear(q.x, q.z, 3.0)) { m = m0 + sh; ok = true; break; } }
      if (!ok) continue;
      { const e = rat(m), s = nearest(e.x, e.z); if (Math.abs(rexLat(e.x, e.z, s)) < 10.5) continue; }   // L73: no ramp pier on the Rex slab footprint (D crossing over the Rex)
      const f = rf(m), yT = f.y - 3.3, g = Math.min(gY(f.x, f.z), gE2(f, 3.2), gE2(f, -3.2));
      if (yT - g < 1.2) continue;
      const yaw = Math.atan2(f.ux, f.uz), yb = gY(f.x, f.z) - 0.8;
      obox(S, GIRD, f.x, yT - 0.4, f.z, 2 * HSr - 1.0, 0.8, 2.2, yaw);
      obox(S, CONC, f.x, (yb + yT - 0.8) / 2, f.z, 2.6, yT - 0.8 - yb, 2.0, yaw);
      col.addBox({ minX: f.x - 1.4, maxX: f.x + 1.4, minZ: f.z - 1.4, maxZ: f.z + 1.4, y0: yb, y1: yT - 0.8, tag: 'prop' }); stats.colliders++; stats.piers++;
    }
    stats.ramps++; (stats.rampInfo ||= []).push({ name: R.def.name, len: Math.round(Lr), y0: +yR(0).toFixed(2), yM: +yR(RAMP_MERGE).toFixed(2), yEnd: +yR(Lr).toFixed(2), mA: Math.round(mA), mB: Math.round(mB), mEB: Math.round(mEB), axis: Array.from({ length: Math.ceil(Lr / 4) + 1 }, (_, i) => { const e = rat(Math.min(Lr, i * 4)); return [+e.x.toFixed(1), +e.z.toFixed(1)]; }), sA: Math.round(R.sA), sB: Math.round(R.sB), start: [+rat(0).x.toFixed(1), +rat(0).z.toFixed(1)], end: [+rat(Lr).x.toFixed(1), +rat(Lr).z.toFixed(1)] });
  }

  // ---- assemble ----
  const out = new THREE.Group(); out.name = 'bne_rexpy'; group.add(out);
  const geo = S.geo(), mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.03 }));
  mesh.name = 'rexpy_structure'; out.add(mesh); stats.draws++; stats.tris = Math.round(geo.attributes.position.count / 3);
  if (Fa.pos.length && G.mats) {   // L86: the flare's road surface: the ground road's material (planar world-XZ texture), a step stronger polygon offset so it wins where it is buried
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Fa.pos), 3)); fg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(Fa.nor), 3)); fg.computeBoundingSphere(); fg.computeBoundingBox();
    const rm = G.mats.get('sidewalk_concrete').clone(); Object.assign(rm, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const fm = new THREE.Mesh(fg, rm); fm.name = 'rexpy_flare_road'; fm.receiveShadow = true; fm.renderOrder = -1; out.add(fm); stats.draws++; stats.tris += Fa.pos.length / 9;
  }
  if (Lt.tris()) {
    const lg = Lt.geo(), lm = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }); lm.color.setRGB(3, 3, 3);
    const lmesh = new THREE.Mesh(lg, lm); lmesh.name = 'rexpy_lights'; lmesh.frustumCulled = false; out.add(lmesh); stats.draws++; stats.tris += Math.round(lg.attributes.position.count / 3);
    if (G.tod) G.tod.bindColor(lm, 'fixtures'); else lm.visible = false;
  }
  stats.total = Math.round(TOT); stats.shift = +shift.toFixed(2); stats.axis = Array.from({ length: Math.ceil(TOT / 6) + 1 }, (_, i) => { const e = at(Math.min(TOT, i * 6)); return [+e.x.toFixed(1), +e.z.toFixed(1)]; }); stats.g = [+g0.toFixed(1), +g1.toFixed(1)];
  // L76: deck keep-out for the tree placer (index.js): a tree whose crown (radius rc, heights y0..y1) would poke through / into the Rex or a ramp deck (slab top +-, soffit 3.3 m below) is reported
  const KC = 16, kgrid = new Map(), kadd = (x, z, y, hw) => { const k = Math.floor(x / KC) * 100003 + Math.floor(z / KC); (kgrid.get(k) || kgrid.set(k, []).get(k)).push([x, z, y, hw]); };
  for (let d = 0; d <= TOT; d += 2) { const e = at(d); kadd(e.x, e.z, deckY(d), HS); }
  for (const R of ramps) for (let m = 0; m <= R.Lr; m += 2) { const e = R.rat(m); kadd(e.x, e.z, R.yR(m), HSr); }
  stats.keepOut = (x, z, rc, y0, y1) => {
    const cx = Math.floor(x / KC), cz = Math.floor(z / KC);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const l = kgrid.get((cx + i) * 100003 + cz + j); if (!l) continue;
      for (const q of l) { const r = q[3] + 0.8 * rc; if ((q[0] - x) ** 2 + (q[1] - z) ** 2 < r * r && y1 > q[2] - 3.3 && y0 < q[2] + 1.3) return true; }
    }
    return false;
  };
  stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}

// L80: where a tapered ramp (Turbot) meets the ground: end point + unit tangent, so street furniture (lamp columns) can keep clear of the touchdown route. Pure: no collision / ground access
export function rampEndZones(L) {
  const roads = L.map.roads || [], out = [];
  for (const def of RAMP_DEFS) {
    if (!def.taper) continue;
    const rp = rampChain(def, roads); if (!rp || rp.length < 2) continue;
    const e = rp[rp.length - 1], q = rp[rp.length - 2], l = Math.hypot(e[0] - q[0], e[1] - q[1]) || 1;
    out.push({ x: e[0], z: e[1], tx: (e[0] - q[0]) / l, tz: (e[1] - q[1]) / l, half: 4.3 });
  }
  return out;
}
