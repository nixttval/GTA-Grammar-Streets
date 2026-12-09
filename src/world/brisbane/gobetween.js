// Go Between Bridge (Brisbane; Hale Street Link toll bridge, opened 5 Jul 2010; West End / Coronation Dr <-> Milton Rd side across the river). Brisbane only.
// Tags: [D] data  [S] sourced (Wikipedia "Go Between Bridge")  [P] photo-observed (Commons: four lane toll-bridge, Coronation Dr overpass and Go Between Bridge)  [I] inferred.
//   [D] ways 37889836 + 53260180 "Go Between Bridge" (two 7.2 m carriageways, bridge:true, layer 1, atGrade:false) and the walkway 47397098 (3 m): nothing drew or drove them, so the approach roads ended in the
//       water. The axis is the mid-line of the two carriageways, (-951,592) -> (-778,811), ~280 m. The playable area ends at x -877.6: only the ~160 m south part has colliders; the north part is a
//       no-collider backdrop (the deck is clipped at the edge, the barrier boxes beyond it stop anybody).
//   [S] opened 5 Jul 2010; four lanes; "a pedestrian path on the east (city) side and a cycleway on the west (Toowong) side", the pathways 3.6 m wide; three spans, twin concrete box girder, balanced cantilever; main span 117 m; the footpath is a
//       separate structure at a lesser grade.
//   [P] pale grey-cream box girders, concrete parapets with a galvanised rail, a roofed (white canopy) walkway along one side, tall galvanised lamp poles with long arms.
//   [I] deck RL 12.5 over the river rising from the south bank (ground ~7.8); river piers at chainage 72 and 189 (117 m apart; the south one near (-832,742)); pedestrian path east with the canopy (so the [P] roofed walkway), cycleway west: [D] way 47397098 is cls=cycleway and lies ~8 m west of the axis, which agrees with [S]. The north end (outside the playable area) is held at deck level on the bank.
// structure  one merged vertex-coloured mesh;  lights  one unlit HDR mesh bound to tod glow.fixtures (off by day).
import * as THREE from 'three';
import { Acc, member, obox, makePath, lerpK } from './kpbridge.js';
import { rasterDeck, endW, deckCell } from './jollybridge.js';

const GIRD = 0xcfcdc3, CONC = 0xd6d4ca, CONC2 = 0xbdbbb2, ASPH = 0x404143, PATH = 0x8d9094, CYC = 0x8e5a50, GALV = 0xa9b0b4, POLE = 0x9aa2a6, ROOF = 0xeef2f3;
const MINX = -877.6;

export function buildGoBetween(G, L, group) {
  const t0 = performance.now();
  const stats = { draws: 0, tris: 0, ms: 0, colliders: 0, walls: 0, piers: 0, lamps: 0 };
  const WY = L.waterY ?? 0.3;
  const gY = (x, z) => (G.groundY ? G.groundY(x, z) : L.terrainY(x, z));
  const roads = L.map.roads || [];
  if (!roads.find((r) => r.id === 37889836) || !roads.find((r) => r.id === 53260180)) return { group: null, stats };
  const { TOT, at, nearest } = makePath([[-951, 592], [-778, 811]]), col = G.collision;
  const S = Acc(), Lt = Acc();
  const addWallToward = (a, b, ref, y0, y1) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; let nx = dz / l, nz = -dx / l;
    if ((ref[0] - a[0]) * nx + (ref[1] - a[1]) * nz < 0) { nx = -nx; nz = -nz; }
    col.addWall({ ax: a[0], az: a[1], bx: b[0], bz: b[1], nx, nz, y0, y1, tag: 'prop' }); stats.walls++;
  };
  // layout (+o = west): median 0, carriageways 0.6..8.4, parapet line 8.7, paths 8.9..12.5 (west +o = cycleway, east -o = roofed pedestrian path), outer parapet 12.6
  const HS = 12.8, HR = 12.4, E = 22, DECK = 12.5, dPier = [72, 189], dSide = [16, 250];
  const sp = at(0), ep = at(TOT);
  const gE = (d, o) => { const e = at(d); return gY(e.x - e.uz * o, e.z + e.ux * o); };
  const prof = [[0, DECK], [TOT - 65, DECK], [TOT, gY(ep.x, ep.z) + 0.02]];
  const deckY = (d) => lerpK(prof, d);
  // only the south end blends into the ground (north end = backdrop, held at deck level)
  const surf = (d, o) => { const b = deckY(d), w = d > TOT / 2 ? endW(d, TOT, E) : 0; return w ? b + (gE(d, o) + 0.02 - b) * w : b; };
  const frame = (d) => { const e = at(d); return { ...e, d, y: surf(d, 0), nx: -e.uz, nz: e.ux }; };
  const pt = (f, o, dy = 0) => [f.x + f.nx * o, (o ? surf(f.d, o) : f.y) + dy, f.z + f.nz * o];
  const yawOf = (f) => Math.atan2(f.ux, f.uz);
  const PD = (d) => Math.min(...dPier.map((p) => Math.abs(d - p)));
  const dep = (d) => 2.2 + 2.3 * Math.pow(Math.max(0, 1 - PD(d) / 45), 1.3);   // [S] balanced cantilever: deeper at the piers
  const STEP = 8, segs = [];
  for (let d = 0; d < TOT - 1e-6;) { const e = Math.min(TOT, d + STEP); segs.push([d, e]); d = e; }

  // ---- deck ----
  for (const [d0, d1] of segs) {
    const a = frame(d0), b = frame(d1), dm = dep((d0 + d1) / 2);
    for (const sd of [1, -1]) member(S, GIRD, pt(a, sd * 5.0, -0.5 - dm / 2), pt(b, sd * 5.0, -0.5 - dm / 2), 8.2, dm);   // twin box girders
    if (Math.min(d0, TOT - d1) < E) {
      const NS = 16, sw = 2 * HS / NS, sub = 4;
      for (let q = 0; q < sub; q++) {
        const qa = frame(d0 + (d1 - d0) * q / sub), qb = frame(d0 + (d1 - d0) * (q + 1) / sub);
        for (let k = 0; k < NS; k++) { const c0 = -HS + k * sw, c1 = c0 + sw, cm = (c0 + c1) / 2, ac = Math.abs(cm); deckCell(S, ac < 0.6 ? CONC : ac < 8.5 ? ASPH : cm > 0 ? CYC : PATH, pt(qa, c0, -0.03), pt(qb, c0, -0.03), pt(qb, c1, -0.03), pt(qa, c1, -0.03)); }
      }
    } else {
      member(S, CONC, pt(a, 0, -0.25), pt(b, 0, -0.25), 2 * HS, 0.5);
      for (const sd of [1, -1]) {
        member(S, ASPH, pt(a, sd * 4.5, -0.01), pt(b, sd * 4.5, -0.01), 7.8, 0.04);
        member(S, sd > 0 ? CYC : PATH, pt(a, sd * 10.7, -0.01), pt(b, sd * 10.7, -0.01), 3.6, 0.04);
      }
    }
    member(S, CONC2, pt(a, 0, 0.3), pt(b, 0, 0.3), 0.8, 0.9);                                    // median barrier
    for (const sd of [1, -1]) {
      member(S, CONC, pt(a, sd * 8.7, 0.35), pt(b, sd * 8.7, 0.35), 0.4, 0.8);                     // path-side barrier
      member(S, CONC, pt(a, sd * HR, 0.3), pt(b, sd * HR, 0.3), 0.4, 0.7);                         // outer parapet
      member(S, GALV, pt(a, sd * HR, 1.0), pt(b, sd * HR, 1.0), 0.08, 0.3);                        // galvanised rail band
      member(Lt, 0xe6f0ff, pt(a, sd * 9.5, -0.5 - dm + 0.05), pt(b, sd * 9.5, -0.5 - dm + 0.05), 0.1, 0.06);
    }
    // roofed walkway on the west side: posts every 8 m and a white canopy sloping up to the outer edge
    member(S, ROOF, pt(a, -10.7, 3.3), pt(b, -10.7, 3.3), 4.6, 0.12);
    member(S, GALV, pt(a, -8.9, 3.15), pt(b, -8.9, 3.15), 0.12, 0.12);
    member(S, GALV, pt(a, -HR, 3.15), pt(b, -HR, 3.15), 0.12, 0.12);
    member(S, GALV, pt(a, -8.9), pt(a, -8.9, 3.2), 0.14, 0.14); member(S, GALV, pt(a, -HR), pt(a, -HR, 3.2), 0.14, 0.14);
  }
  stats.colliders += rasterDeck(col, Array.from({ length: Math.ceil(TOT / 2) + 1 }, (_, i) => frame(Math.min(TOT, i * 2))), HS, deckY, nearest, 'prop', { blend: { E, TOT, ground: gY }, minX: MINX });
  for (const sd of [1, -1]) {
    for (let k = 0; k < segs.length - 1; k++) {   // outer collider walls (none on the last segment: open south end)
      const [d0, d1] = segs[k], pa = pt(frame(d0), sd * HR), pb = pt(frame(d1), sd * HR), c = frame((d0 + d1) / 2);
      if (Math.max(pa[0], pb[0]) < MINX) continue;
      addWallToward([pa[0], pa[2]], [pb[0], pb[2]], [c.x, c.z], Math.min(pa[1], pb[1]) - 0.3, Math.max(pa[1], pb[1]) + 2.3);
    }
    for (let d = 18 + (sd > 0 ? 0 : 20); d < TOT - 10; d += 40) {   // tall galvanised poles with long arms [P]
      const f = frame(d), p = pt(f, sd * (HR + 0.1)), top = [p[0], p[1] + 11, p[2]], arm = pt(f, sd * (HR - 5.5), 11.4);
      member(S, POLE, p, top, 0.24, 0.24); member(S, POLE, top, arm, 0.11, 0.11);
      member(Lt, 0xfff6e0, [arm[0], arm[1] - 0.1, arm[2]], [arm[0], arm[1] - 0.1, arm[2] + 0.001], 0.7, 0.16); stats.lamps++;
    }
  }

  // ---- river piers: a wall-pier under each box girder, with a cross-head, down to the river bed ----
  for (const d of [...dSide, ...dPier]) {
    const f = frame(d), yaw = yawOf(f), dm = dep(d), yT = f.y - 0.5 - dm, g = Math.min(gY(f.x, f.z), gE(d, 5), gE(d, -5)), yB = Math.min(g - 0.8, g < WY + 1 ? -3.2 : g - 0.8);
    if (yT - g < 1.0) continue;
    obox(S, GIRD, f.x, yT - 0.4, f.z, 21, 0.8, 3.4, yaw);
    for (const sd of [1, -1]) {
      const c = pt(f, sd * 5.0);
      obox(S, CONC, c[0], (yB + yT - 0.8) / 2, c[2], 6.2, yT - 0.8 - yB, 2.6, yaw);
      if (g < WY + 1) obox(S, CONC2, c[0], (yB + WY + 1.2) / 2, c[2], 7.2, WY + 1.2 - yB, 3.6, yaw);
      if (c[0] > MINX + 4) for (let k = -2; k <= 2; k++) { const q = pt(f, sd * 5.0 + k * 1.4); col.addBox({ minX: q[0] - 1.6, maxX: q[0] + 1.6, minZ: q[2] - 1.6, maxZ: q[2] + 1.6, y0: yB, y1: yT - 0.8, tag: 'prop' }); stats.colliders++; }
    }
    stats.piers++;
  }
  {   // playable-edge cross wall on the deck (the barrier boxes beyond may be lower than the deck)
    const dE = nearest(MINX, at(0).z + (MINX - at(0).x) * (at(TOT).z - at(0).z) / (at(TOT).x - at(0).x)), f = frame(dE);
    col.addWall({ ax: MINX + 0.3, az: f.z - 16, bx: MINX + 0.3, bz: f.z + 16, nx: 1, nz: 0, y0: f.y - 1, y1: f.y + 3, tag: 'prop' }); stats.walls++;
  }

  // ---- assemble ----
  const out = new THREE.Group(); out.name = 'bne_gobetween'; group.add(out);
  const geo = S.geo(), mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.04 }));
  mesh.name = 'gobetween_structure'; out.add(mesh); stats.draws++; stats.tris = Math.round(geo.attributes.position.count / 3);
  if (Lt.tris()) {
    const lg = Lt.geo(), lm = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }); lm.color.setRGB(3, 3, 3);
    const lmesh = new THREE.Mesh(lg, lm); lmesh.name = 'gobetween_lights'; lmesh.frustumCulled = false; out.add(lmesh); stats.draws++; stats.tris += Math.round(lg.attributes.position.count / 3);
    if (G.tod) G.tod.bindColor(lm, 'fixtures'); else lm.visible = false;
  }
  stats.total = Math.round(TOT); stats.g = [+gY(sp.x, sp.z).toFixed(1), +gY(ep.x, ep.z).toFixed(1)];
  stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}
