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
//       The chain is built to chainage 1150 only: a 9.6 m 'building' (365-375, 1268-1282) stands on the axis at 1155-1172, and the rest (to 550,1542) is not drawn.
//       The axis is shifted up to 2.6 m (+-70 m) away from the Kurilpa bank pier (-191.8,621.1). Drivable like victoria.js: deck colliders, collider walls (open for the last 2 m), pier AABBs.
// structure  one merged vertex-coloured mesh;  lights  one unlit HDR mesh bound to tod glow.fixtures (off by day).
import * as THREE from 'three';
import { Acc, member, obox, makePath, lerpK } from './kpbridge.js';
import { rasterDeck, clearDeckPoles, endW, deckCell } from './jollybridge.js';

const CONC = 0xcdccc4, CONC2 = 0xb9b8b0, GIRD = 0xc3c2ba, ASPH = 0x424345, RAILW = 0xe9eae6, POLE = 0x6d7175, EDGE = 0xd9d8d0;
const IDS = [245397852, 92214345, 1376954307, 530170062, 530170061, 199150598, 61959500, 8014724, 1241497659];   // SE -> NW, each way runs SE -> NW

const chaikin = (P, n) => {
  for (let k = 0; k < n; k++) {
    const Q = [P[0]];
    for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1]; Q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
    Q.push(P[P.length - 1]); P = Q;
  }
  return P;
};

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
  const HS = 8, HR = 7.6, HC = 7.1, E = 30, DCUT = 1150;   // half widths; blend zone; the chain is built to chainage 1150 only (a 9.6 m building (365-375, 1268-1282) stands on the axis at 1155-1172: beyond it the OSM chain is not built)
  const base = makePath(chaikin(raw, 2)), TOT0 = Math.min(DCUT, base.TOT), col = G.collision;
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
  const addWallToward = (a, b, ref, y0, y1) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; let nx = dz / l, nz = -dx / l;
    if ((ref[0] - a[0]) * nx + (ref[1] - a[1]) * nz < 0) { nx = -nx; nz = -nz; }
    col.addWall({ ax: a[0], az: a[1], bx: b[0], bz: b[1], nx, nz, y0, y1, tag: 'prop' }); stats.walls++;
  };
  const sp = at(0), ep = at(TOT);
  const gE = (d, o) => { const e = at(d); return gY(e.x - e.uz * o, e.z + e.ux * o); };   // ground at lateral offset o
  const gC = (d) => gE(d, 0);   // the ends blend to the centreline ground +-1.2 m laterally: the NW end sits on a cliff-edge bank (lateral ground falls 14 m over 18 m), so a fully laterally blended deck would be unwalkable
  const g0 = gY(sp.x, sp.z), g1 = gY(ep.x, ep.z);
  const prof = [[0, g0 + 0.02], [90, 15.2], [335, 13.8], [690, 18.2], [760, 18.2], [1000, 10.4], [1060, 10.4], [TOT, g1 + 0.02]];   // [I] under Kurilpa, over Victoria, under Goodwill
  const FREE = [[255, 345], [695, 765], [1015, 1090]], inFree = (d) => FREE.some(([a, b]) => d > a && d < b);   // crossings: no piers, no lamps
  const deckY = (d) => lerpK(prof, d);
  const lat = (d, o) => Math.max(-1.2, Math.min(1.2, gE(d, o) - gC(d)));   // lateral ground relative to the centreline ground, clamped to +-1.2 m
  const surf = (d, o) => { const b = deckY(d), w = endW(d, TOT, E); return w ? b + w * lat(d, o) : b; };   // the centreline follows the profile (ends on the ground); the sides take the lateral ground deviation only, so a cliff-edge bank never drags the deck down
  const frame = (d) => { const e = at(d); return { ...e, d, y: surf(d, 0), nx: -e.uz, nz: e.ux }; };
  const pt = (f, o, dy = 0) => [f.x + f.nx * o, (o ? surf(f.d, o) : f.y) + dy, f.z + f.nz * o];
  const yawOf = (f) => Math.atan2(f.ux, f.uz);
  const STEP = 12, segs = [];
  for (let d = 0; d < TOT - 1e-6;) { const e = Math.min(TOT, d + STEP); segs.push([d, e]); d = e; }

  // ---- deck: slab + box girder + asphalt + median + parapets ----
  for (const [d0, d1] of segs) {
    const a = frame(d0), b = frame(d1);
    member(S, GIRD, pt(a, 0, -1.9), pt(b, 0, -1.9), 9.2, 2.8);                          // box girder
    if (Math.min(d0, TOT - d1) < E) {   // end zone: lateral strips following the blended surface (collider never proud of the slab)
      const NS = 8, sw = 2 * HS / NS, sub = 4;
      for (let q = 0; q < sub; q++) {
        const qa = frame(d0 + (d1 - d0) * q / sub), qb = frame(d0 + (d1 - d0) * (q + 1) / sub);
        for (let k = 0; k < NS; k++) { const c0 = -HS + k * sw, c1 = c0 + sw, cm = (c0 + c1) / 2; deckCell(S, Math.abs(cm) < HC ? ASPH : CONC, pt(qa, c0, -0.03), pt(qb, c0, -0.03), pt(qb, c1, -0.03), pt(qa, c1, -0.03)); }
      }
    } else {
      member(S, CONC, pt(a, 0, -0.25), pt(b, 0, -0.25), 2 * HS, 0.5);
      member(S, ASPH, pt(a, 0, -0.01), pt(b, 0, -0.01), 2 * HC, 0.04);
    }
    for (const sd of [1, -1]) {
      member(S, CONC2, pt(a, sd * (HS - 0.25), 0.3), pt(b, sd * (HS - 0.25), 0.3), 0.5, 0.9);   // parapet base
      member(S, RAILW, pt(a, sd * (HS - 0.25), 0.9), pt(b, sd * (HS - 0.25), 0.9), 0.14, 0.12);  // white top rail
      member(Lt, 0x4fd6ff, pt(a, sd * (HS + 0.03), 0.62), pt(b, sd * (HS + 0.03), 0.62), 0.16, 0.22);   // [I] continuous cyan edge line on the parapet outer face (as kurilpa.js edge lines): reads from road, riverbank and below
      member(Lt, 0xfff0d0, pt(a, sd * (HS - 0.25), 1.02), pt(b, sd * (HS - 0.25), 1.02), 0.16, 0.08);   // [I] warm line on top of the white rail
    }
  }
  stats.colliders += rasterDeck(col, Array.from({ length: Math.ceil(TOT / 2) + 1 }, (_, i) => frame(Math.min(TOT, i * 2))), HS, deckY, nearest, 'prop', { blend: { E, TOT, target: (x, z, d, b) => b + Math.max(-1.2, Math.min(1.2, gY(x, z) - gC(d))) } });
  stats.polesCleared = clearDeckPoles(col, at, nearest, TOT, HC + 0.5, deckY);   // L46: no street-furniture pole stands in a lane of the deck (cars drive it)
  for (const sd of [1, -1]) {
    for (let k = 0; k < segs.length; k++) {   // collider walls, none on the last 2 m at each end
      const [d0, d1] = segs[k], w0 = Math.max(d0, 2), w1 = Math.min(d1, TOT - 2);
      if (w1 - w0 < 0.5) continue;
      const pa = pt(frame(w0), sd * HR), pb = pt(frame(w1), sd * HR), c = frame((w0 + w1) / 2);
      addWallToward([pa[0], pa[2]], [pb[0], pb[2]], [c.x, c.z], Math.min(pa[1], pb[1]) - 0.3, Math.max(pa[1], pb[1]) + 2.3);
    }
    for (let d = 20 + (sd > 0 ? 0 : 16); d < TOT - 20; d += 32) {   // lamp poles with curved arms over the road
      if (inFree(d)) continue;
      const f = frame(d), p = pt(f, sd * (HS - 0.2)), top = [p[0], p[1] + 9, p[2]], arm = pt(f, sd * (HS - 3.4), 9.3);
      member(S, POLE, p, top, 0.22, 0.22); member(S, POLE, top, arm, 0.1, 0.1);
      // [I] night read: a 1.8 m luminaire aligned to the road (the jollybridge 0.6 m sliver faced world Z and vanished at 48 m spacing) + a warm halo under it
      member(Lt, 0xf4f8ff, [arm[0] - f.ux * 0.9, arm[1] - 0.12, arm[2] - f.uz * 0.9], [arm[0] + f.ux * 0.9, arm[1] - 0.12, arm[2] + f.uz * 0.9], 0.45, 0.16);
      member(Lt, 0xffe2b0, [arm[0] - f.ux * 0.6, arm[1] - 0.3, arm[2] - f.uz * 0.6], [arm[0] + f.ux * 0.6, arm[1] - 0.3, arm[2] + f.uz * 0.6], 0.8, 0.06); stats.lamps++;
    }
  }

  // ---- piers: oblong column pairs every ~30 m under the box girder, cross-head, to the ground / river bed ----
  for (let d = 15; d < TOT - 8; d += 30) {
    if (inFree(d)) continue;
    const f = frame(d), yaw = yawOf(f), yT = f.y - 3.3, g = Math.min(gY(f.x, f.z), gE(d, 4.4), gE(d, -4.4));
    if (yT - g < 1.2) continue;
    const yB = g - 0.8;
    obox(S, GIRD, f.x, yT - 0.4, f.z, 11.4, 0.8, 2.6, yaw);                              // cross-head
    for (const sd of [1, -1]) {
      const c = pt(f, sd * 3.6), gc = gE(d, sd * 3.6), yb = gc - 0.8;
      obox(S, CONC, c[0], (yb + yT - 0.8) / 2, c[2], 1.5, yT - 0.8 - yb, 2.4, yaw);
      if (gc < WY + 1) obox(S, CONC2, c[0], (yb + WY + 1.0) / 2, c[2], 2.1, WY + 1.0 - yb, 3.0, yaw);   // wet footing collar
      col.addBox({ minX: c[0] - 1.2, maxX: c[0] + 1.2, minZ: c[2] - 1.2, maxZ: c[2] + 1.2, y0: yb, y1: yT - 0.8, tag: 'prop' }); stats.colliders++;
    }
    stats.piers++;
  }

  // ---- assemble ----
  const out = new THREE.Group(); out.name = 'bne_rexpy'; group.add(out);
  const geo = S.geo(), mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.03 }));
  mesh.name = 'rexpy_structure'; out.add(mesh); stats.draws++; stats.tris = Math.round(geo.attributes.position.count / 3);
  if (Lt.tris()) {
    const lg = Lt.geo(), lm = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }); lm.color.setRGB(3, 3, 3);
    const lmesh = new THREE.Mesh(lg, lm); lmesh.name = 'rexpy_lights'; lmesh.frustumCulled = false; out.add(lmesh); stats.draws++; stats.tris += Math.round(lg.attributes.position.count / 3);
    if (G.tod) G.tod.bindColor(lm, 'fixtures'); else lm.visible = false;
  }
  stats.total = Math.round(TOT); stats.shift = +shift.toFixed(2); stats.axis = Array.from({ length: Math.ceil(TOT / 6) + 1 }, (_, i) => { const e = at(Math.min(TOT, i * 6)); return [+e.x.toFixed(1), +e.z.toFixed(1)]; }); stats.g = [+g0.toFixed(1), +g1.toFixed(1)];
  stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}
