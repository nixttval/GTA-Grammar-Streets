// Victoria Bridge (Brisbane; opened 14 Apr 1969; 313 m post-tensioned concrete box-girder, Queen St / North Quay <-> South Bank / Melbourne St; Brisbane Metro bus + walk + cycle only since 2021). Brisbane only.
// Tags: [D] data  [S] sourced (Wikipedia "Victoria Bridge, Brisbane", Arup/Austroads summary)  [I] inferred from Commons photos, not measured.
//   [D] the South East Busway ways 236363829 / 145890014 / 198255784 / 1490070745 are bridge:true, layer 3, atGrade:false: nothing draws or drives them, so this module IS the deck (walkable colliders like kpbridge.js).
//       map.bridges 483669189 is tagged "arch" in OSM but the bridge is a box girder; the outline gives the ~23 m width. Water along the axis: x -105 .. 125 (bed -2.5).
//   [S] 3 spans, concrete, 313 m, "anchor-cantilever" side spans + suspended central span, segmental box girder, three bus lanes + two footpaths + CityLink two-way bikeway.
//   [I] pier axes at 78 m and 235 m from the SW end; deck RL 9.2; girder haunched 3.2 m at the piers -> 1.8 m at mid-span; pale grey concrete; tapered solid wall piers; steel balustrade 1.2 m with ochre
//       top rail (bus-stop refit); black curved-arm lamp poles every 22 m. The 1897 abutment remnant is skipped: its site (-148,1040) is the Cultural Centre platform, steps and paths.
// structure  one merged vertex-coloured mesh;  lights  one unlit HDR mesh bound to tod glow.fixtures (off by day).
import * as THREE from 'three';
import { Acc, member, obox, tube, makePath, lerpK, smooth } from './kpbridge.js';
import { rasterDeck, clearDeckPoles, endW, deckCell } from './jollybridge.js';

const CONC = 0xcdccc4, CONC2 = 0xb9b8b0, GIRD = 0xc4c3bb, ASPH = 0x3f4042, BIKE = 0x8e5a50, FOOT = 0xbdbcb4, RAIL = 0xb2b7ba, OCHRE = 0xc79a45, POLE = 0x26282a;

export function buildVictoria(G, L, group) {
  const t0 = performance.now();
  const stats = { draws: 0, tris: 0, ms: 0, colliders: 0, walls: 0, piers: 0 };
  const WY = L.waterY ?? 0.3;
  const gY = (x, z) => (G.groundY ? G.groundY(x, z) : L.terrainY(x, z));
  const ids = [236363829, 145890014, 198255784, 1490070745], roads = L.map.roads || [];
  const ways = ids.map((id) => roads.find((r) => r.id === id));
  if (ways.some((w) => !w)) return { group: null, stats };
  const pts = [ways[0].pts[0], ...ways.map((w) => w.pts[w.pts.length - 1])];   // SW abutment -> (-93.8,1039) -> (71,944) -> (96,929) -> (142,902)
  const { TOT, at, nearest } = makePath(pts), col = G.collision;
  const S = Acc(), Lt = Acc();
  const addWallToward = (a, b, ref, y0, y1) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; let nx = dz / l, nz = -dx / l;
    if ((ref[0] - a[0]) * nx + (ref[1] - a[1]) * nz < 0) { nx = -nx; nz = -nz; }
    col.addWall({ ax: a[0], az: a[1], bx: b[0], bz: b[1], nx, nz, y0, y1, tag: 'prop' }); stats.walls++;
  };
  const DECK = 9.2, sp = at(0), ep = at(TOT);
  const E = 18, gE = (d, o) => { const e = at(d); return gY(e.x - e.uz * o, e.z + e.ux * o); };   // end blend zone [m]; ground at lateral offset o
  const latMin = (e) => Math.min(gY(e.x, e.z), gY(e.x - e.uz * 10.5, e.z + e.ux * 10.5), gY(e.x + e.uz * 10.5, e.z - e.ux * 10.5));   // lowest ground across the deck width: the ends meet the ground without a kerb
  const prof = [[0, gY(sp.x, sp.z) + 0.02], [45, DECK], [TOT - 40, DECK], [TOT, gY(ep.x, ep.z) + 0.02]];   // plain longitudinal deck; the lateral meeting with the terrain is the end blend
  const deckY = (d) => { const p = at(d); return Math.max(lerpK(prof, d), gY(p.x, p.z) + 0.06); };
  const surf = (d, o) => { const b = deckY(d), w = endW(d, TOT, E); return w ? b + (gE(d, o) + 0.02 - b) * w : b; };   // deck surface at lateral offset o: blended into the terrain within E m of each end
  const HS = 11.5, HR = 11.1, HC = 5.5;   // slab half width [D outline ~23 m], balustrade line, bus carriageway half width (3 lanes, 10.9 m [D])
  const frame = (d) => { const e = at(d); return { ...e, d, y: surf(d, 0), nx: -e.uz, nz: e.ux }; };
  const pt = (f, o, dy = 0) => [f.x + f.nx * o, (o ? surf(f.d, o) : f.y) + dy, f.z + f.nz * o];
  const f0x = (d) => at(d).x, f0z = (d) => at(d).z;
  const yawOf = (f) => Math.atan2(f.ux, f.uz);
  const dPier = [78, 235], PD = (d) => Math.min(...dPier.map((p) => Math.abs(d - p)));
  const dep = (d) => 1.8 + 1.4 * Math.pow(Math.max(0, 1 - PD(d) / 45), 1.3);   // [I] haunched box girder

  // ---- deck: top slab, bus carriageway, bikeway, box girder (haunched), lip ----
  const STEP = 4, segs = [];
  for (let d = 0; d < TOT - 1e-6;) { const e = Math.min(TOT, d + STEP); segs.push([d, e]); d = e; }
  for (const [d0, d1] of segs) {
    const a = frame(d0), b = frame(d1), dm = dep((d0 + d1) / 2);
    if (Math.min(d0, TOT - d1) < E) {   // end zone: lateral strips following the blended surface (the collider never sits proud of the slab)
      const NS = 24, sw = 2 * HS / NS, sub = 2;
      for (let q = 0; q < sub; q++) {
        const qa = frame(d0 + (d1 - d0) * q / sub), qb = frame(d0 + (d1 - d0) * (q + 1) / sub);
        for (let k = 0; k < NS; k++) { const c0 = -HS + k * sw, c1 = c0 + sw, cm = (c0 + c1) / 2; deckCell(S, cm > -9.9 && cm < -7.3 ? BIKE : (cm > -4.7 && cm < 6.3 ? ASPH : FOOT), pt(qa, c0, -0.03), pt(qb, c0, -0.03), pt(qb, c1, -0.03), pt(qa, c1, -0.03)); }
      }
      for (const sd of [1, -1]) member(S, CONC2, pt(a, sd * (HS - 0.2), -0.45), pt(b, sd * (HS - 0.2), -0.45), 0.4, 0.8);   // slab edge fascia
      member(S, GIRD, pt(a, 0, -0.5 - dm / 2), pt(b, 0, -0.5 - dm / 2), 13, dm);
      for (const sd of [1, -1]) member(S, CONC, pt(a, sd * (HS - 0.15), 0.1), pt(b, sd * (HS - 0.15), 0.1), 0.3, 0.25);
      continue;
    }
    member(S, FOOT, pt(a, 0, -0.27), pt(b, 0, -0.27), 2 * HS, 0.5);
    member(S, ASPH, pt(a, 0.8, -0.025), pt(b, 0.8, -0.025), 2 * HC, 0.05);
    member(S, BIKE, pt(a, -8.6, -0.025), pt(b, -8.6, -0.025), 2.6, 0.05);
    member(S, GIRD, pt(a, 0, -0.5 - dm / 2), pt(b, 0, -0.5 - dm / 2), 13, dm);
    for (const sd of [1, -1]) {
      member(S, CONC2, pt(a, sd * (HS - 1.7), -0.5 - dm * 0.35), pt(b, sd * (HS - 1.7), -0.5 - dm * 0.35), 3.2, 0.3);   // cantilever wing soffit
      member(S, CONC, pt(a, sd * (HS - 0.15), 0.1), pt(b, sd * (HS - 0.15), 0.1), 0.3, 0.25);
    }
  }
  stats.colliders += rasterDeck(col, Array.from({ length: Math.ceil(TOT / 2) + 1 }, (_, i) => frame(Math.min(TOT, i * 2))), HS, deckY, nearest, 'prop', { blend: { E, TOT, ground: gY } });
  stats.polesCleared = clearDeckPoles(col, at, nearest, TOT, HC + 0.5, deckY);   // L46: no street-furniture pole stands in a lane of the deck (cars drive it)

  // ---- balustrade (steel, ochre top rail) + collider walls; black curved-arm lamps every 22 m ----
  for (const sd of [1, -1]) {
    for (let k = 0; k < segs.length; k++) {
      const [d0, d1] = segs[k], a = frame(d0), b = frame(d1), pa = pt(a, sd * HR), pb = pt(b, sd * HR);
      member(S, OCHRE, [pa[0], pa[1] + 1.2, pa[2]], [pb[0], pb[1] + 1.2, pb[2]], 0.1, 0.07);
      member(S, RAIL, [pa[0], pa[1] + 0.55, pa[2]], [pb[0], pb[1] + 0.55, pb[2]], 0.04, 0.8);
      member(S, RAIL, pa, [pa[0], pa[1] + 1.2, pa[2]], 0.09, 0.09);
      const c0 = pt(a, 0), c1 = pt(b, 0);
      const w0 = Math.max(d0, 2), w1 = Math.min(d1, TOT - 2);   // no wall on the last 2 m at each end: walk on/off the deck at any lateral offset
      if (w1 - w0 > 0.5) { const wa = pt(frame(w0), sd * HR), wb = pt(frame(w1), sd * HR); addWallToward([wa[0], wa[2]], [wb[0], wb[2]], [(c0[0] + c1[0]) / 2, (c0[2] + c1[2]) / 2], Math.min(wa[1], wb[1]) - 0.3, Math.max(wa[1], wb[1]) + 2.3); }
    }
    for (let d = 12; d < TOT - 4; d += 22) {
      if (Math.hypot(f0x(d) - 110, f0z(d) - 919) < 22) continue;   // the Riverside Expressway (rexpy.js) passes over the deck here (soffit RL ~15): no lamp poles through it
      const f = frame(d), p = pt(f, sd * (HR + 0.15)), top = [p[0], p[1] + 9, p[2]], arm = pt(f, sd * (HR - 2.4), 9.3);
      member(S, POLE, p, top, 0.2, 0.2); member(S, POLE, top, arm, 0.1, 0.1);
      member(Lt, 0xf4f8ff, [arm[0], arm[1] - 0.1, arm[2]], [arm[0], arm[1] - 0.1, arm[2] + 0.001], 0.55, 0.14);
    }
  }
  for (const [d0, d1] of segs) { const a = frame(d0), b = frame(d1), dm = dep((d0 + d1) / 2); member(Lt, 0xdfeeff, pt(a, 6.55, -0.5 - dm + 0.05), pt(b, 6.55, -0.5 - dm + 0.05), 0.1, 0.06); }

  // ---- two river piers: tapered solid wall piers on footings to the bed (y -3.6); small abutment blocks at the ends ----
  const BED = -3.6;
  for (const d of dPier) {
    const f = frame(d), yaw = yawOf(f), soffit = f.y - 0.5 - dep(d), yP = WY + 1.2;
    obox(S, CONC2, f.x, (BED + yP) / 2, f.z, 24, yP - BED, 6, yaw);   // footing
    {   // tapered wall: a frustum from the footing (22 x 4.4) to the soffit (17 x 2.6), flat shaded
      const r = (w, l, y) => [[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]].map(([a, b]) => [f.x + f.nx * a + f.ux * b, y, f.z + f.nz * a + f.uz * b]);
      const lo = r(22, 4.4, yP), hi = r(17, 2.6, soffit);
      const quad = (a, b, c) => {   // outward-facing triangle (winding fixed against the pier centre)
        const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const out = n[0] * ((a[0] + b[0] + c[0]) / 3 - f.x) + n[2] * ((a[2] + b[2] + c[2]) / 3 - f.z);
        if (out >= 0) S.tri(a, b, c, CONC); else S.tri(a, c, b, CONC);
      };
      for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; quad(lo[k], lo[k2], hi[k2]); quad(lo[k], hi[k2], hi[k]); }
    }
    for (let k = -5; k <= 5; k++) {   // colliders: a chain of 2.4 m squares along the pier wall
      const c = pt(f, k * 2.1); col.addBox({ minX: c[0] - 1.8, maxX: c[0] + 1.8, minZ: c[2] - 1.8, maxZ: c[2] + 1.8, y0: BED, y1: soffit, tag: 'prop' }); stats.colliders++;
    }
    stats.piers++;
  }
  for (const [d, dir] of [[0, -1], [TOT, 1]]) { const f = frame(d), g = gY(f.x, f.z); if (f.y - g > 0.8) obox(S, CONC, f.x + f.ux * dir * 1.5, (f.y - 0.6 + g - 0.3) / 2, f.z + f.uz * dir * 1.5, 2 * HS - 1, f.y - 0.6 - (g - 0.3), 3, yawOf(f)); }

  // ---- assemble ----
  const out = new THREE.Group(); out.name = 'bne_victoria'; group.add(out);
  const geo = S.geo(), mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05 }));
  mesh.name = 'victoria_structure'; out.add(mesh); stats.draws++; stats.tris = Math.round(geo.attributes.position.count / 3);
  if (Lt.tris()) {
    const lg = Lt.geo(), lm = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }); lm.color.setRGB(3, 3, 3);
    const lmesh = new THREE.Mesh(lg, lm); lmesh.name = 'victoria_lights'; lmesh.frustumCulled = false; out.add(lmesh); stats.draws++; stats.tris += Math.round(lg.attributes.position.count / 3);
    if (G.tod) G.tod.bindColor(lm, 'fixtures'); else lm.visible = false;
  }
  stats.total = Math.round(TOT);
  stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}
