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
//   [I] deck RL: ramps from the ground at the NW end to 13.8 (under Kurilpa), climbs 1.2 % to 18.2 to pass OVER the Victoria Bridge (4.5 m over its rails), falls 3 % to 10.5 to pass UNDER the Goodwill Bridge, then
//       lands on the SE end of the chain; 16 m wide (two carriageways), box girder 2.8 m, piers every 30 m except 90 m free spans at the three crossings; colours.
// structure  one merged vertex-coloured mesh;  lights  one unlit HDR mesh bound to tod glow.fixtures (off by day).
import * as THREE from 'three';
import { Acc, member, obox, makePath, lerpK } from './kpbridge.js';
import { rasterDeck, endW, deckCell } from './jollybridge.js';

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
  const { TOT, at, nearest } = makePath(chaikin(raw, 2)), col = G.collision;
  const S = Acc(), Lt = Acc();
  const addWallToward = (a, b, ref, y0, y1) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; let nx = dz / l, nz = -dx / l;
    if ((ref[0] - a[0]) * nx + (ref[1] - a[1]) * nz < 0) { nx = -nx; nz = -nz; }
    col.addWall({ ax: a[0], az: a[1], bx: b[0], bz: b[1], nx, nz, y0, y1, tag: 'prop' }); stats.walls++;
  };
  const sp = at(0), ep = at(TOT), HS = 8, HR = 7.6, HC = 7.1, E = 30;
  const gE = (d, o) => { const e = at(d); return gY(e.x - e.uz * o, e.z + e.ux * o); };
  const g0 = gY(sp.x, sp.z), g1 = gY(ep.x, ep.z);
  const prof = [[0, g0 + 0.02], [60, 13.8], [335, 13.8], [690, 18.2], [760, 18.2], [1000, 10.5], [Math.max(1100, TOT - 60), 10.5], [TOT, g1 + 0.02]];   // [I] under Kurilpa, over Victoria, under Goodwill
  const FREE = [[255, 345], [695, 765], [1015, 1095]], inFree = (d) => FREE.some(([a, b]) => d > a && d < b);   // crossings: no piers, no lamps
  const deckY = (d) => lerpK(prof, d);
  const surf = (d, o) => { const b = deckY(d), w = endW(d, TOT, E); return w ? b + (gE(d, o) + 0.02 - b) * w : b; };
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
    }
  }
  stats.colliders += rasterDeck(col, Array.from({ length: Math.ceil(TOT / 2) + 1 }, (_, i) => frame(Math.min(TOT, i * 2))), HS, deckY, nearest, 'prop', { blend: { E, TOT, ground: gY } });
  for (const sd of [1, -1]) {
    for (let k = 1; k < segs.length - 1; k++) {   // collider walls; none on the first / last segment so the ends are open
      const [d0, d1] = segs[k], pa = pt(frame(d0), sd * HR), pb = pt(frame(d1), sd * HR), c = frame((d0 + d1) / 2);
      addWallToward([pa[0], pa[2]], [pb[0], pb[2]], [c.x, c.z], Math.min(pa[1], pb[1]) - 0.3, Math.max(pa[1], pb[1]) + 2.3);
    }
    for (let d = 20 + (sd > 0 ? 0 : 24); d < TOT - 20; d += 48) {   // lamp poles with curved arms over the road
      if (inFree(d)) continue;
      const f = frame(d), p = pt(f, sd * (HS - 0.2)), top = [p[0], p[1] + 9, p[2]], arm = pt(f, sd * (HS - 3.4), 9.3);
      member(S, POLE, p, top, 0.22, 0.22); member(S, POLE, top, arm, 0.1, 0.1);
      member(Lt, 0xf4f8ff, [arm[0], arm[1] - 0.1, arm[2]], [arm[0], arm[1] - 0.1, arm[2] + 0.001], 0.6, 0.14); stats.lamps++;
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
  stats.total = Math.round(TOT); stats.g = [+g0.toFixed(1), +g1.toFixed(1)];
  stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}
