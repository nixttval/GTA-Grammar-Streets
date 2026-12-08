// Neville Bonner Bridge (Brisbane; opened 28 Aug 2024): the cable-stayed pedestrian bridge from the Queen's Wharf terrace (William St precinct)
// across the river to South Bank, beside the Wheel of Brisbane. Brisbane only; ?level=city never loads it.
// Sources: OSM in public/data/brisbane/map.json (elevatedPaths 956590152 deck, 4.5 m wide, layer 3, bearing -71.3 deg, A=(349.3,1171.7) -> B=(21.2,1282.6);
// bridges[] 956590153 outline: the pier/lookout bulge about s=170..250, widest 16.5 m; ramp 1313153856 and stairs 1313153855 at the South Bank end),
// Wikipedia "Neville Bonner Bridge" (320 m, two spans 145 m / 120 m with ONE river pier, single white mast 75 m tall, two arches over the south span,
// pedestrian only), Grimshaw|WSP architectural and engineering statement 2017 (south landing RL 7.5 on the 4.0 m ground, Clem Jones Promenade RL 2.5,
// 11.4-12.7 m clearance over the water, North landing = Queen's Wharf Riverview Terrace). Deck profile, stay count, member sizes, colours and the
// lean of the mast are inferred from photos (Commons 2024/2026). No Google 3D tile data is used.
//   structure  one merged vertex-coloured mesh: deck girder + surface, balustrades, lamp posts, pier column + cap, the mast, the arches, hangers, stays,
//              abutment footings, the South Bank landing, stairs and ramp
// Walkable: the deck, landing, stairs and ramp are chains of thin AABB colliders (y1 = walking surface, stair risers 0.18 m), the balustrades are
// AABB chains 2.3 m above the deck (visual rail 1.2 m; a 1 m jump cannot clear the collider). The mast foot and arch springings are circles. Cars are not routed here (it is not in the road graph).
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const COL = new Map(), colOf = (h) => { let c = COL.get(h); if (!c) { c = new THREE.Color(h); COL.set(h, c); } return c; };
const BOX = new THREE.BoxGeometry(1, 1, 1);
let BOXNI = null;
function Acc() {
  const pos = [], nor = [], col = [], v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  return {
    add(m, hex) {
      if (!BOXNI) BOXNI = BOX.toNonIndexed();
      const c = colOf(hex); nm.getNormalMatrix(m);
      const P = BOXNI.attributes.position, N = BOXNI.attributes.normal;
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); }
    },
    geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; },
    tris: () => pos.length / 9,
  };
}
const mFrom = new THREE.Matrix4(), bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3(), bp = new THREE.Vector3(), bs = new THREE.Vector3(), bq = new THREE.Quaternion(), bm = new THREE.Matrix4();
// a w x h x |p0p1| box from p0 to p1 (x across, horizontal; y up-ish; z along)
function member(acc, hex, p0, p1, w, h) {
  bz.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]); const len = bz.length(); if (len < 1e-4) return; bz.divideScalar(len);
  if (Math.abs(bz.y) > 0.95) bx.set(1, 0, 0); else bx.crossVectors(UP, bz); bx.normalize();
  by.crossVectors(bz, bx);
  mFrom.makeBasis(bx, by, bz); bq.setFromRotationMatrix(mFrom); bp.set((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2); bs.set(w, h, len);
  acc.add(bm.compose(bp, bq, bs), hex);
}
const qy = new THREE.Quaternion(), ev = new THREE.Vector3(), sv = new THREE.Vector3();
// a sx x sy x sz box centred (cx,cy,cz), turned yaw about Y (local z points to (sin yaw, cos yaw))
function obox(acc, hex, cx, cy, cz, sx, sy, sz, yaw) { qy.setFromAxisAngle(UP, yaw); bp.set(cx, cy, cz); sv.set(sx, sy, sz); acc.add(bm.compose(bp, qy, sv), hex); }
const lerpK = (pts, s) => { if (s <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (s <= pts[i][0]) { const t = (s - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]); return pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1]); } return pts[pts.length - 1][1]; };
const sm = (t) => t * t * (3 - 2 * t);

export function buildNBBridge(G, L, group) {
  const t0 = performance.now();
  const stats = { draws: 0, tris: 0, ms: 0, colliders: 0, deckBoxes: 0, railBoxes: 0, stairSteps: 0, stays: 0, lamps: 0 };
  const WY = L.waterY ?? 0.3;
  const gY = (x, z) => (G.groundY ? G.groundY(x, z) : L.terrainY(x, z));
  const S = Acc();
  const WHITE = 0xe9ebec, GREY = 0xc9ccce, DECK = 0xb7b9ba, CONC = 0xcfccc4, CONC2 = 0xb9b6ae, RAIL = 0xaeb3b6, LAMP = 0x26292c, TOPRAIL = 0xd9dcde;
  // ---- axis: s from A (CBD end, on the Queen's Wharf podium wall) to B (South Bank landing) ----
  const AX = 349.3, AZ = 1171.7, UX = -0.9473, UZ = 0.3202, NX = -0.3202, NZ = -0.9474, SB = 346.3;
  const px = (s, o) => AX + UX * s + NX * o, pz = (s, o) => AZ + UZ * s + NZ * o;
  // deck walking surface (top of the slab); the river pier (s ~ 213) is the high point; RL 7.5 at the South Bank landing
  const deckY = (s) => lerpK([[0, 14.6], [4, 13.9], [14, 13.9], [45, 14.3], [213, 13.0], [325, 8.7], [336, 7.5], [SB, 7.5]], s);
  // deck half width: 2.25 m, widening into the pier lookout (OSM outline: 16.5 m at s ~ 210)
  const halfW = (s) => { let w = 2.25; if (s > 168 && s < 252) { const t = s < 210 ? (s - 168) / 42 : (252 - s) / 42; w = 2.25 + sm(Math.min(1, t * 1.6)) * 5.4; } return w; };
  const DEPTH = 0.95;
  // ---- colliders ----
  const col = G.collision;
  const addBox = (x0, x1, z0, z1, y0, y1) => { col.addBox({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0, y1, tag: 'prop' }); stats.colliders++; };
  // a strip along a polyline of [x,z,y] points: oriented visual boxes and an AABB chain; halfw(t) in metres
  const strip = (pts, hw, o = {}) => {
    const dsV = o.dsV || 4, dsC = o.dsC || 1.4;
    let tot = 0; const cum = [0];
    for (let i = 1; i < pts.length; i++) { tot += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); cum.push(tot); }
    const at = (d) => { let i = 1; while (i < pts.length - 1 && cum[i] < d) i++; const t = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), a = pts[i - 1], b = pts[i]; const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return { x: a[0] + dx * t, z: a[1] + dz * t, y: a[2] + (b[2] - a[2]) * t, ux: dx / l, uz: dz / l, w: hw(d) }; };
    // visual
    const nV = Math.max(1, Math.round(tot / dsV));
    for (let k = 0; k < nV; k++) {
      const a = at(tot * k / nV), b = at(tot * (k + 1) / nV);
      const w = Math.max(a.w, b.w) * 2;
      const gy = o.solid ? Math.min(gY(a.x, a.z), gY(b.x, b.z)) - 0.5 : null;
      const yTop = (a.y + b.y) / 2, y0 = gy !== null ? Math.min(gy, yTop - DEPTH) : yTop - DEPTH;
      if (o.solid) { obox(S, o.hex || CONC, (a.x + b.x) / 2, (y0 + yTop - 0.1) / 2, (a.z + b.z) / 2, w, yTop - 0.1 - y0, Math.hypot(b.x - a.x, b.z - a.z) + 0.05, Math.atan2(b.x - a.x, b.z - a.z)); member(S, DECK, [a.x, a.y - 0.05, a.z], [b.x, b.y - 0.05, b.z], w - 0.1, 0.12); }
      else { member(S, o.hex || WHITE, [a.x, a.y - 0.55, a.z], [b.x, b.y - 0.55, b.z], w - 0.5, DEPTH - 0.1); member(S, DECK, [a.x, a.y - 0.08, a.z], [b.x, b.y - 0.08, b.z], w, 0.16); }
    }
    // collision chain
    const nC = Math.max(1, Math.round(tot / dsC));
    for (let k = 0; k < nC; k++) {
      const a = at(tot * k / nC), b = at(tot * (k + 1) / nC);
      const xs = [], zs = [];
      for (const e of [a, b]) { const nx = -e.uz, nz = e.ux; xs.push(e.x + nx * e.w, e.x - nx * e.w); zs.push(e.z + nz * e.w, e.z - nz * e.w); }
      const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
      const yTop = (a.y + b.y) / 2, gmin = Math.min(gY(x0, z0), gY(x1, z1), gY(x0, z1), gY(x1, z0), gY(a.x, a.z));
      const y0 = o.solid ? gmin - 0.5 : yTop - 0.3;
      addBox(x0, x1, z0, z1, y0, yTop); stats.deckBoxes++;
    }
    return { at, tot };
  };
  // balustrades along an offset edge: sides = [+1 (north/right), -1]; gaps = [[x,z,r]] or a (x,z) predicate; pieces where the terrain is level with the deck are skipped
  const rails = (at, tot, sides, gaps, o = {}) => {
    const dsV = 4, dsC = 1.4, post = o.post || 4;
    const gapAt = (x, z) => typeof gaps === 'function' ? gaps(x, z) : gaps.some((g) => (x - g[0]) ** 2 + (z - g[1]) ** 2 < g[2] * g[2]);
    for (const sd of sides) {
      const edge = (d) => { const e = at(d), nx = -e.uz, nz = e.ux; return [e.x + nx * e.w * sd, e.z + nz * e.w * sd, e.y]; };
      const nV = Math.max(1, Math.round(tot / dsV));
      for (let k = 0; k < nV; k++) {
        const a = edge(tot * k / nV), b = edge(tot * (k + 1) / nV), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
        if (gapAt(mx, mz) || gY(mx, mz) > (a[2] + b[2]) / 2 - 0.4) continue;
        member(S, RAIL, [a[0], a[2] + 0.62, a[1]], [b[0], b[2] + 0.62, b[1]], 0.05, 0.95);       // mesh infill
        member(S, TOPRAIL, [a[0], a[2] + 1.16, a[1]], [b[0], b[2] + 1.16, b[1]], 0.1, 0.1);       // handrail
        member(S, TOPRAIL, [a[0], a[2] + 0.12, a[1]], [b[0], b[2] + 0.12, b[1]], 0.1, 0.12);      // toe rail
        if (k % 2 === 0) member(S, GREY, [a[0], a[2], a[1]], [a[0], a[2] + 1.2, a[1]], 0.1, 0.1);   // post
      }
      const nC = Math.max(1, Math.round(tot / dsC));
      for (let k = 0; k < nC; k++) {
        const a = edge(tot * k / nC), b = edge(tot * (k + 1) / nC), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
        if (gapAt(mx, mz) || gY(mx, mz) > (a[2] + b[2]) / 2 - 0.4) continue;
        const y = Math.min(a[2], b[2]);
        addBox(Math.min(a[0], b[0]) - 0.12, Math.max(a[0], b[0]) + 0.12, Math.min(a[1], b[1]) - 0.12, Math.max(a[1], b[1]) + 0.12, y - 0.3, Math.max(a[2], b[2]) + 2.3); stats.railBoxes++;   // (collider taller than the visual 1.2 m rail: a 1 m jump cannot clear it)
      }
    }
  };
  // ---- DECK: A -> B along the axis ----
  const sPts = []; for (let s = 0; s <= SB + 1e-6; s += 2) sPts.push(s); if (sPts[sPts.length - 1] < SB) sPts.push(SB);
  const deckPts = sPts.map((s) => [px(s, 0), pz(s, 0), deckY(s)]);
  // the polyline's parameter is arc length = s (the axis is straight)
  const SOLID_FROM = 329;
  const main = strip(deckPts.filter((p, i) => sPts[i] <= SOLID_FROM + 2), (d) => halfW(d), {});
  const south = strip(deckPts.filter((p, i) => sPts[i] >= SOLID_FROM), (d) => halfW(SOLID_FROM + d), { solid: true });
  // landing / ramp / stairs geometry (OSM): ramp B -> (11.6,1308.5) -> (9.5,1330.7), stairs B -> (6.4,1287.5) -> (2.3,1288.8)
  const Bx = px(SB, 0), Bz = pz(SB, 0), LY = deckY(SB);
  // landing patch where the deck, the stairs and the ramp meet (flat at RL 7.5)
  const LS1 = 353.9, LO0 = -7, LO1 = 2.25;   // landing patch: s 336..353.9, o -7..+2.25, flat at RL 7.5
  const land = strip([[px(336, (LO0 + LO1) / 2), pz(336, (LO0 + LO1) / 2), LY], [px(LS1, (LO0 + LO1) / 2), pz(LS1, (LO0 + LO1) / 2), LY]], () => (LO1 - LO0) / 2, { solid: true, dsC: 1.4, dsV: 6 });
  const so = (x, z) => [(x - AX) * UX + (z - AZ) * UZ, (x - AX) * NX + (z - AZ) * NZ];   // world -> (s, o)
  // ramp: 3 m wide, level 7.5 at B rising to ground 9.0 at the foot (the hill)
  const RP = [[21.2, 1282.6], [11.6, 1308.5], [9.5, 1330.7]];
  const rampLen = Math.hypot(RP[1][0] - RP[0][0], RP[1][1] - RP[0][1]) + Math.hypot(RP[2][0] - RP[1][0], RP[2][1] - RP[1][1]);
  const footY = Math.max(LY, gY(RP[2][0], RP[2][1]));
  const rampPts = []; { let acc = 0; for (let i = 0; i < RP.length; i++) { if (i) acc += Math.hypot(RP[i][0] - RP[i - 1][0], RP[i][1] - RP[i - 1][1]); rampPts.push([RP[i][0], RP[i][1], LY + (footY - LY) * Math.max(0, acc - 8) / (rampLen - 8)]); } }
  const ramp = strip(rampPts, () => 1.5, { solid: true, dsC: 1.2, dsV: 5, hex: CONC });
  // stairs: 2.4 m wide, ~0.18 m risers from the landing down to the promenade
  const SP = [[px(LS1, 0), pz(LS1, 0)], [6.4, 1287.5], [2.3, 1288.8]];
  const stLen = Math.hypot(SP[1][0] - SP[0][0], SP[1][1] - SP[0][1]) + Math.hypot(SP[2][0] - SP[1][0], SP[2][1] - SP[1][1]);
  const stG = gY(SP[2][0], SP[2][1]), nSt = Math.max(2, Math.ceil((LY - stG) / 0.18)), stRise = (LY - stG) / nSt, stRun = (stLen - 1.6) / nSt;
  const stAt = (d) => { const l1 = Math.hypot(SP[1][0] - SP[0][0], SP[1][1] - SP[0][1]); const a = d <= l1 ? SP[0] : SP[1], b = d <= l1 ? SP[1] : SP[2], t = d <= l1 ? d / l1 : (d - l1) / (stLen - l1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, b[0] - a[0], b[1] - a[1]]; };
  for (let k = 0; k < nSt; k++) {
    const d0 = k === 0 ? 0 : 1.6 + k * stRun, d1 = 1.6 + (k + 1) * stRun, p0 = stAt(d0), p1 = stAt(d1), pm = stAt((d0 + d1) / 2);
    const y = LY - stRise * (k + 1), yy = Math.max(y, stG + 0.02), l = Math.hypot(pm[2], pm[3]) || 1, ux = pm[2] / l, uz = pm[3] / l, nx = -uz, nz = ux, hw = 1.2;
    const xs = [p0[0] + nx * hw, p0[0] - nx * hw, p1[0] + nx * hw, p1[0] - nx * hw], zs = [p0[1] + nz * hw, p0[1] - nz * hw, p1[1] + nz * hw, p1[1] - nz * hw];
    const gb = Math.min(gY(Math.min(...xs), Math.min(...zs)), gY(Math.max(...xs), Math.max(...zs)), stG) - 0.5;
    addBox(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), gb, yy); stats.stairSteps++;
    obox(S, CONC2, pm[0], (gb + yy) / 2, pm[1], 2 * hw, yy - gb, (d1 - d0) + 0.05, Math.atan2(ux, uz));
  }
  // balustrades: the deck edges, the landing perimeter (open at the stairs mouth and the ramp mouth), the ramp and the stairs
  // polyline rails (w = 0: the rail runs along the points themselves)
  const polyRail = (spts) => { const pts = spts.map(([s2, o2]) => [px(s2, o2), pz(s2, o2), LY]); let tot = 0; const cum = [0]; for (let i = 1; i < pts.length; i++) { tot += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); cum.push(tot); }
    const at = (d) => { let i = 1; while (i < pts.length - 1 && cum[i] < d) i++; const t = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return { x: a[0] + dx * t, z: a[1] + dz * t, y: LY, ux: dx / l, uz: dz / l, w: 0 }; };
    rails(at, tot, [1], []); };
  rails(main.at, main.tot, [1, -1], []);
  rails(south.at, south.tot, [1], []);
  rails(south.at, south.tot, [-1], (x, z) => so(x, z)[0] > 335.5);        // the south edge continues round the landing
  polyRail([[SB, LO1], [LS1, LO1], [LS1, 1.4]]);                          // north edge to the stairs mouth
  polyRail([[LS1, -1.4], [LS1, LO0]]);                                    // end edge, stairs mouth to the ramp mouth
  polyRail([[336, -2.25], [336, LO0], [350.1, LO0]]);                     // closing the notch, then the south edge up to the ramp mouth
  rails(ramp.at, ramp.tot, [1, -1], (x, z) => { const q = so(x, z); return q[0] < LS1 + 0.2 && q[0] > 335 && q[1] > LO0 + 0.2; });
  rails((d) => { const p = stAt(d), l = Math.hypot(p[2], p[3]) || 1; return { x: p[0], z: p[1], y: LY - stRise * (1 + Math.max(0, (d - 1.6) / stRun)) + 0.3, ux: p[2] / l, uz: p[3] / l, w: 1.2 }; }, stLen, [1, -1], []);
  // ---- lamp posts every ~24 m on the north rail, and a rail-light strip is left out (lighting is not documented) ----
  for (let s = 12; s < 325; s += 24) {
    const w = halfW(s), x = px(s, w + 0.06), z = pz(s, w + 0.06), y = deckY(s);
    if (gY(x, z) > y - 0.4) continue;
    member(S, LAMP, [x, y, z], [x, y + 3.6, z], 0.1, 0.1); member(S, LAMP, [x, y + 3.6, z], [x + NX * -0.5, y + 3.6, z + NZ * -0.5], 0.08, 0.12); stats.lamps++;
  }
  // ---- piers ----
  const PS = 213, PY = deckY(PS), pX = px(PS, 0), pZ = pz(PS, 0);
  // (a round column from three crossed boxes would look worse than a 12-gon: build it as a 12-gon prism of box slabs)
  const prism = (cx, cz, r, ya, yb, hex, n = 12) => { const sw = 2 * r * Math.tan(Math.PI / n); for (let k = 0; k < n; k++) { const a = (k + 0.5) * 2 * Math.PI / n; obox(S, hex, cx + Math.cos(a) * r, (ya + yb) / 2, cz + Math.sin(a) * r, sw + 0.02, yb - ya, 0.3, Math.PI / 2 - a); } };
  // pile cap aligned with the flow, then the round column up to the lookout
  const capY0 = WY - 2.5, capY1 = WY + 1.6;
  obox(S, CONC, pX, (capY0 + capY1) / 2, pZ, 8, capY1 - capY0, 24, Math.atan2(NX, NZ));   // pile cap aligned with the flow (across the deck axis)
  prism(pX, pZ, 2.6, capY1, PY - DEPTH, CONC, 14);
  obox(S, WHITE, pX, PY - 0.9, pZ, 11, 1.1, 30, Math.atan2(UX, UZ));   // lookout girder
  col.addCircle({ x: pX, z: pZ, r: 2.8, y0: capY0, y1: PY - 1, tag: 'prop' }); stats.colliders++;
  // land piers under the CBD approach (s = 18, 36, 62) and the south span abutment footing wedges
  for (const s of [18, 38, 64]) {
    const x = px(s, 0), z = pz(s, 0), y = deckY(s), g = Math.min(gY(x, z), WY) - 0.5;
    prism(x, z, 0.9, Math.min(g, gY(x, z) - 0.5), y - DEPTH, CONC, 8);
    if (gY(x, z) < y - 2.6) { col.addCircle({ x, z, r: 1.0, y0: gY(x, z) - 1, y1: y - 1, tag: 'prop' }); stats.colliders++; }
  }
  // ---- mast (75 m, white round tube leaning towards the CBD over the long 145 m span) ----
  const LEAN = 26, MH = 75, mastP = (t) => [px(PS - LEAN * t * t * 1.0, 0), PY + MH * t, pz(PS - LEAN * t * t * 1.0, 0)];
  const nM = 14;
  for (let k = 0; k < nM; k++) { const t0m = k / nM, t1m = (k + 1) / nM, r = 1.15 - 0.6 * t0m; const a = mastP(t0m), b = mastP(t1m); member(S, WHITE, a, b, 2 * r, 2 * r); member(S, WHITE, [a[0], a[1], a[2]], [b[0], b[1], b[2]], 2 * r * 0.72, 2 * r * 0.72); }
  // the mast foot and the arch springings stand on the lookout: solid
  col.addCircle({ x: pX, z: pZ, r: 1.4, y0: PY - 0.5, y1: PY + 12, tag: 'prop' }); stats.colliders++;
  for (const sd of [1, -1]) { col.addCircle({ x: px(222, sd * 3.1), z: pz(222, sd * 3.1), r: 0.8, y0: deckY(222) - 0.5, y1: deckY(222) + 8, tag: 'prop' }); stats.colliders++; }
  // ---- stays: a fan from the mast down to the CBD span, two planes, plus the backstay to the arch crown ----
  const STAYS = [[0.93, 190], [0.84, 170], [0.75, 150], [0.66, 128], [0.56, 106], [0.46, 84], [0.37, 62], [0.28, 40]];
  for (const [t, s] of STAYS) for (const sd of [1, -1]) { const a = mastP(t), o = sd * 0.9, ax = a[0] + NX * o, az = a[2] + NZ * o; member(S, WHITE, [ax, a[1], az], [px(s, sd * halfW(s)), deckY(s) + 0.1, pz(s, sd * halfW(s))], 0.09, 0.09); stats.stays++; }
  // ---- arches over the south span: two white tubes from the pier cap, crown ~30 m above the water, down to the abutment footings ----
  const AS0 = 222, AS1 = 334, ACR = 268;
  const archY = (s) => { if (s <= ACR) { const t = (s - AS0) / (ACR - AS0); return (deckY(AS0) - 0.4) + (31 - (deckY(AS0) - 0.4)) * (1 - (1 - t) ** 2); } const t = (s - ACR) / (AS1 - ACR); return (deckY(AS1) + 0.3) + (31 - (deckY(AS1) + 0.3)) * (1 - t * t); };
  const archO = (s) => { const t = s <= ACR ? (s - AS0) / (ACR - AS0) : (AS1 - s) / (AS1 - ACR); return 3.1 - 1.0 * Math.max(0, Math.min(1, t)) ** 2; };   // lean inwards towards the crown
  const nA = 22;
  for (const sd of [1, -1]) {
    for (let k = 0; k < nA; k++) {
      const sa = AS0 + (AS1 - AS0) * k / nA, sb = AS0 + (AS1 - AS0) * (k + 1) / nA;
      member(S, WHITE, [px(sa, sd * archO(sa)), archY(sa), pz(sa, sd * archO(sa))], [px(sb, sd * archO(sb)), archY(sb), pz(sb, sd * archO(sb))], 1.0, 1.0);
    }
    // hangers from the arch to the deck edge, every 8 m
    for (let s = AS0 + 8; s < AS1 - 3; s += 8) { const o = archO(s), w = halfW(s); member(S, GREY, [px(s, sd * o), archY(s), pz(s, sd * o)], [px(s, sd * w), deckY(s) + 0.1, pz(s, sd * w)], 0.07, 0.07); stats.stays++; }
    // concrete footing wedge at the South Bank end
    const fx = px(AS1, sd * 3.1), fz = pz(AS1, sd * 3.1), fg = gY(fx, fz);
    prism(fx, fz, 2.0, Math.min(fg, WY) - 1, archY(AS1) - 0.2, CONC, 8);
    // backstay: mast top to the arch crown
  }
  for (const sd of [1, -1]) { const top = mastP(1), a = [px(ACR, sd * archO(ACR)), archY(ACR), pz(ACR, sd * archO(ACR))]; member(S, WHITE, [top[0] + NX * 0.4 * sd, top[1] - 0.5, top[2] + NZ * 0.4 * sd], a, 0.12, 0.12); stats.stays++; }
  // ---- assemble ----
  const out = new THREE.Group(); out.name = 'bne_nbbridge'; group.add(out);
  const geo = S.geo(), mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.15 }));
  mesh.name = 'nbbridge_structure'; mesh.castShadow = false; mesh.receiveShadow = false; out.add(mesh); stats.draws++;
  stats.tris = Math.round(geo.attributes.position.count / 3);
  stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}
