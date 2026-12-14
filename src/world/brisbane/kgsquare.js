// King George Square (in front of Brisbane City Hall, Adelaide St) + the Brisbane Grammar School Moreton Bay figs. Brisbane only.
// Sources: map.json (City Hall ring -> the square's frame, buildings / gardens / furniture nodes), Wikipedia (King George Square,
// the 2009 UrbisJHD redevelopment: granite paving, terrace canopy, 30 m water feature, King George V statue, Petrie Tableau,
// Speakers' Corner, busway station lift / stair pavilions), docs/brisbane/landmarks/bgs.md (1879 fig avenue). Geometry and colours
// are inferred; no Google 3D tile data is used.
//   structure  one merged vertex-coloured mesh: granite plaza drape + inlay, forecourt landing, planters, water feature, statues,
//              lift pavilions, palms, bollards, lamps, flagpoles, benches
//   trees      the map's own street-tree family (G.bneTrees), instanced larger: planter trees + the BGS figs (same pattern as vicpark.js)
// Everything stands on terrainY; colliders only for solid items.
import * as THREE from 'three';
import { followSun } from '../sunshadow.js';

const UP = new THREE.Vector3(0, 1, 0);
const M4 = (x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), new THREE.Vector3(sx, sy, sz));
const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const ringDist = (r, x, z) => { let d = 1e9; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const ax = r[j][0], az = r[j][1], bx = r[i][0], bz = r[i][1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return d; };
const COL = new Map(), colOf = (h) => { let c = COL.get(h); if (!c) { c = new THREE.Color(h); COL.set(h, c); } return c; };
const NI = new WeakMap(), ni = (g) => { let q = NI.get(g); if (!q) { q = g.index ? g.toNonIndexed() : g; NI.set(g, q); } return q; };
function Acc() {
  const pos = [], nor = [], col = [], v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  return {
    add(g, m, hex) {
      const gg = ni(g), c = colOf(hex); nm.getNormalMatrix(m);
      const P = gg.attributes.position, N = gg.attributes.normal;
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); }
    },
    tri(a, b, c, hex, up = false) {
      const col3 = colOf(hex), e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      if (up && ny < 0) { [b, c] = [c, b]; nx = -nx; ny = -ny; nz = -nz; }
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (const p of [a, b, c]) { pos.push(...p); nor.push(nx, ny, nz); col.push(col3.r, col3.g, col3.b); }
    },
    geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; },
    tris: () => pos.length / 9,
  };
}
const BOX = new THREE.BoxGeometry(1, 1, 1), box = (acc, hex, x, y0, z, w, h, d, ry = 0) => acc.add(BOX, M4(x, y0 + h / 2, z, ry, w, h, d), hex);
const FR = new Map(), cyl = (acc, hex, x, y0, z, r0, r1, h, n = 6) => { const k = (r1 / r0).toFixed(3) + '|' + n; let g = FR.get(k); if (!g) { g = new THREE.CylinderGeometry(r1 / r0, 1, 1, n); FR.set(k, g); } acc.add(g, M4(x, y0 + h / 2, z, 0, r0, h, r0), hex); };
const ICO = new THREE.IcosahedronGeometry(1, 0), blob = (acc, hex, x, y, z, rx, ry, rz) => acc.add(ICO, M4(x, y, z, 0, rx, ry, rz), hex);   // (small bronze heads / bodies only, never trees)

// the square's frame (from the City Hall ring): u along the hall facade towards Adelaide St, v outward from the hall front
const OX = 247.4, OZ = 549.2, UX = 0.670, UZ = 0.743, VX = 0.743, VZ = -0.670, ANG = Math.atan2(UZ, UX), RY = -ANG;
const fx = (u, v) => OX + UX * u + VX * v, fz = (u, v) => OZ + UZ * u + VZ * v;

export function buildKGSquare(G, L, group) {
  const t0 = performance.now(), T0 = L.terrainY, Ty = (x, z) => T0(x, z) + 0.2, stats = { draws: 0, tris: 0, ms: 0, colliders: 0, planters: 0, palms: 0, lamps: 0, bollards: 0, benches: 0, statues: 0, pavilions: 0, trees: 0, figs: 0 };
  const surf = (x, z) => L.surfaceAt(x, z);
  const rnd = (() => { let s = 0x2b7e1516; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
  const addB = (x0, x1, z0, z1, y, h, tag = 'prop') => { G.collision.addBox({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0: y - 1, y1: y + h, tag }); stats.colliders++; };
  const addC = (x, z, r, h, tag = 'prop', y = Ty(x, z)) => { G.collision.addCircle({ x, z, r, y0: y - 1, y1: y + h, tag }); stats.colliders++; };
  // a (rotated) box collider as its AABB
  const addRB = (x, z, w, d, ry, y, h) => { const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry)), hx = (w * c + d * s) / 2, hz = (w * s + d * c) / 2; addB(x - hx, x + hx, z - hz, z + hz, y, h); };

  // buildings near the square (drawn as plain boxes by the building builder): nothing of ours goes inside / right against them
  const blds = L.map.buildings.filter((b) => b.ring && b.ring[0] && Math.abs(b.ring[0][0] - 300) < 140 && Math.abs(b.ring[0][1] - 560) < 140).map((b) => b.ring);
  const inBld = (x, z, m = 0) => blds.some((r) => inRing(r, x, z) || (m > 0 && ringDist(r, x, z) < m));
  const onRoad = (x, z) => surf(x, z) === 'road';
  const S = Acc(), PV = Acc(), PV2 = Acc();   // PV: granite paving, PV2: inlay + tactile (own meshes with a stronger polygonOffset than the footpath surface below)
  const GRAN = 0x9d9a92, GRAN2 = 0xaaa7a0, INLAY = 0x5a5a5c, TACT = 0xd4b84a, STONE = 0x6e6e6a, DARK = 0x3d4440, PLINTH = 0x2f3335, GLASS = 0xa8d0d4, STEEL = 0x8d9195, BRONZE = 0x6b5a3a, VERD = 0x5c6a4a, TIMBER = 0x7a5c3c, BLK = 0x3c4146;

  // ---- drape a rectangle of the local frame on the terrain (skip(x,z) drops cells) ----
  const drapeUV = (hex, u0, u1, v0, v1, dy, cs = 4, skip = null, A = PV) => {
    const nu = Math.max(1, Math.round((u1 - u0) / cs)), nv = Math.max(1, Math.round((v1 - v0) / cs));
    const P = (u, v) => { const x = fx(u, v), z = fz(u, v); return [x, Ty(x, z) + dy, z]; };
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a0 = u0 + (u1 - u0) * i / nu, a1 = u0 + (u1 - u0) * (i + 1) / nu, b0 = v0 + (v1 - v0) * j / nv, b1 = v0 + (v1 - v0) * (j + 1) / nv;
      const mx = fx((a0 + a1) / 2, (b0 + b1) / 2), mz = fz((a0 + a1) / 2, (b0 + b1) / 2);
      if (skip && skip(mx, mz)) continue;
      const p00 = P(a0, b0), p10 = P(a1, b0), p11 = P(a1, b1), p01 = P(a0, b1);
      A.tri(p00, p10, p11, hex, true); A.tri(p00, p11, p01, hex, true);
    }
  };
  // a box in the frame (centre u,v; size along u,v) standing on the terrain at its centre
  const boxUV = (hex, u, v, w, d, y0, h, lift = 0) => { const x = fx(u, v), z = fz(u, v); box(S, hex, x, Ty(x, z) + y0 + lift, z, w, h, d, RY); return [x, z]; };

  // ---- granite plaza: the open square u 3..87, v 7..84, minus buildings, the carriageways and the hall footprint ----
  const skipPlaza = (x, z) => inBld(x, z, 0.5) || onRoad(x, z);
  // (the footpath surface under the plaza sits at terrainY+0.17 with a polygonOffset: the paving is lifted to +0.40, sampled on the 2 m
  // field and drawn from its own meshes with a stronger polygonOffset, so it reads as one continuous granite from above)
  drapeUV(GRAN, 3, 88, 7, 85, 0.2, 2, skipPlaza);
  // forecourt landing in front of the portico steps (u 28..55, v 5..13), a paler granite
  drapeUV(GRAN2, 28, 55, 12, 19, 0.24, 2, (x, z) => inBld(x, z, 0.3));
  // thin dark inlay bands (every 8 m along u and v) + yellow tactile strip along the Adelaide St kerb
  for (let u = 11; u < 88; u += 8) drapeUV(INLAY, u - 0.12, u + 0.12, 8, 84, 0.28, 2, skipPlaza, PV2);
  for (let v = 14; v < 85; v += 8) drapeUV(INLAY, 4, 87, v - 0.12, v + 0.12, 0.28, 2, skipPlaza, PV2);
  drapeUV(TACT, 86.6, 87.2, 7, 85, 0.32, 2, skipPlaza, PV2);

  // ---- planter boxes + trees (the 5 map garden spots) ----
  const TV0 = G.bneTrees, TV = TV0 && TV0.variants.length > 3 ? { ...TV0, variants: [TV0.variants[1], TV0.variants[3]] } : null, tl = TV ? TV.variants.map(() => []) : [];
  const putTree = (x, y, z, sxz, sy) => { if (!TV) return; const k = Math.floor(rnd() * tl.length); tl[k].push(M4(x, y - 0.1, z, rnd() * 6.28, sxz, sy, sxz)); stats.trees++; };
  const planters = [[55.5, 23], [65, 25.5], [73, 27.5], [65, 46.5], [57, 45.5]];
  for (const [u, v] of planters) {
    const x = fx(u, v), z = fz(u, v);
    if (inBld(x, z, 1) || onRoad(x, z)) continue;
    const gy = Ty(x, z);
    box(S, STONE, x, gy - 0.2, z, 4.2, 1.1, 5, RY); box(S, 0x4a3b2a, x, gy + 0.85, z, 3.6, 0.06, 4.4, RY);
    addRB(x, z, 4.2, 5, RY, gy, 0.9); putTree(x, gy + 0.85, z, 1.2 + rnd() * 0.4, 1.3 + rnd() * 0.3); addC(x, z, 0.4, 6, 'tree', gy); stats.planters++;
  }
  // long planting beds in front of the hall wings
  for (const [u0, u1] of [[3, 27], [57, 82]]) { const x = fx((u0 + u1) / 2, 4.2), z = fz((u0 + u1) / 2, 4.2); box(S, STONE, x, Ty(x, z) - 0.1, z, u1 - u0, 0.6, 1.4, RY); box(S, 0x3f5a2a, x, Ty(x, z) + 0.45, z, u1 - u0 - 0.3, 0.1, 1.1, RY); }

  // ---- water feature (30 m, soft edge of the amphitheatre / canopy) at the NW end of the terrace ----
  { const u0 = 12, u1 = 42, v = 55.5; const x = fx((u0 + u1) / 2, v), z = fz((u0 + u1) / 2, v);
    if (!inBld(x, z, 0)) { const gy = Ty(x, z); box(S, 0x8a8780, x, gy - 0.2, z, 30, 0.65, 2.4, RY); box(S, 0x4a8fa8, x, gy + 0.43, z, 29, 0.05, 1.8, RY); addRB(x, z, 30, 2.4, RY, gy, 0.5); }
    // terrace steps stepping down in front of the canopy block
    for (let k = 0; k < 4; k++) { const vv = 52.5 - k * 0.9, xs = fx(27, vv), zs = fz(27, vv); if (!inBld(xs, zs, 0.2)) box(S, 0xaaa79f, xs, Ty(xs, zs) - 0.1 - k * 0.0, zs, 40 - k * 1.5, 0.2 + k * 0.05, 0.9, RY); } }

  // ---- statues ----
  const pedestal = (x, z, w, d, h, ry) => { const gy = Ty(x, z); box(S, 0x8c8780, x, gy - 0.2, z, w + 0.5, 0.45, d + 0.5, ry); box(S, PLINTH, x, gy + 0.2, z, w, h, d, ry); addRB(x, z, w + 0.5, d + 0.5, ry, gy, h + 0.3); return gy + 0.2 + h; };
  const horse = (x, y, z, ry, s, hex) => {
    const c = Math.cos(ry), sn = Math.sin(ry);
    const P = (a, h, b) => [x + (c * a - sn * b) * s, y + h * s, z + (-sn * a - c * b) * s];   // a along the horse, b sideways
    const bp = P(0, 1.55, 0); box(S, hex, bp[0], bp[1] - 0.35 * s, bp[2], 1.9 * s, 0.7 * s, 0.55 * s, ry);
    for (const [a, b] of [[0.75, 0.2], [0.75, -0.2], [-0.75, 0.2], [-0.75, -0.2]]) { const q = P(a, 0, b); cyl(S, hex, q[0], q[1], q[2], 0.09 * s, 0.07 * s, 1.2 * s, 5); }
    const nk = P(1.05, 2.0, 0); box(S, hex, nk[0], nk[1] - 0.4 * s, nk[2], 0.4 * s, 1.0 * s, 0.3 * s, ry); const hd = P(1.35, 2.15, 0); box(S, hex, hd[0], hd[1] - 0.2 * s, hd[2], 0.7 * s, 0.28 * s, 0.24 * s, ry);
    const tl2 = P(-1.0, 1.4, 0); box(S, hex, tl2[0], tl2[1] - 0.4 * s, tl2[2], 0.15 * s, 0.8 * s, 0.15 * s, ry);
    return P(0, 1.9, 0);
  };
  const figure = (x, y, z, s, hex, ry = 0, arm = true) => { cyl(S, hex, x, y, z, 0.2 * s, 0.14 * s, 0.9 * s, 5); cyl(S, hex, x, y + 0.9 * s, z, 0.2 * s, 0.17 * s, 0.7 * s, 5); blob(S, hex, x, y + 1.78 * s, z, 0.14 * s, 0.17 * s, 0.14 * s); if (arm) box(S, hex, x + Math.cos(ry) * 0.25 * s, y + 1.2 * s, z, 0.1 * s, 0.6 * s, 0.1 * s); };
  { // King George V (OSM node (265,547) -> u10.2 v14.6): dark stone cuboid, glazed aqua long face, bronze equestrian figure
    const u = 10.2, v = 14.6, x = fx(u, v), z = fz(u, v), top = pedestal(x, z, 3.2, 1.9, 2.8, RY);
    const gx = x + VX * 0.97, gz = z + VZ * 0.97; box(S, GLASS, gx, Ty(x, z) + 0.5, gz, 2.6, 2.0, 0.06, RY);
    const hp = horse(x, top, z, RY + 0.0, 0.95, BRONZE); const rp = [hp[0], hp[1], hp[2]];
    cyl(S, DARK, rp[0], rp[1] - 0.15, rp[2], 0.26, 0.2, 0.9, 5); blob(S, DARK, rp[0], rp[1] + 0.92, rp[2], 0.15, 0.18, 0.15); cyl(S, DARK, rp[0], rp[1] + 1.05, rp[2], 0.2, 0.22, 0.12, 6);
    stats.statues++; }
  { // Petrie Tableau (OSM node (279,530) -> u6.9 v36.4): pioneer family on a dark plinth beside Ann St
    const u = 6.9, v = 36.4, x = fx(u, v), z = fz(u, v);
    if (!inBld(x, z, 1)) {
      const top = pedestal(x, z, 4.5, 3, 2.6, RY);
      box(S, GLASS, x - UX * 2.28, Ty(x, z) + 0.5, z - UZ * 2.28, 0.06, 1.8, 2.4, RY);
      const f = (a, b) => [x + UX * a + VX * b, z + UZ * a + VZ * b];
      let q = f(-1.2, 0.2); figure(q[0], top, q[1], 1.25, BRONZE); q = f(0.2, -0.3); figure(q[0], top, q[1], 1.35, BRONZE);
      for (const [a, b, s] of [[-0.6, -0.9, 0.7], [0.9, 0.7, 0.6], [1.5, -0.7, 0.55], [-1.6, 0.9, 0.5]]) { q = f(a, b); figure(q[0], top, q[1], s, VERD, 0, false); }
      q = f(1.0, 0.0); horse(q[0], top, q[1], RY + Math.PI / 2, 0.55, BRONZE);
      for (const [a, b] of [[-1.9, -1.1], [1.9, -1.2]]) { q = f(a, b); box(S, BRONZE, q[0], top, q[1], 0.5, 0.5, 0.2, RY); }
      stats.statues++;
    } }
  // Speakers' Corner: Steele Rudd, Emma Miller, Sir Charles Lilley (positions inferred), on low plinths on the open NW terrace
  for (const [u, v] of [[16, 49], [20, 49], [24, 49]]) { const x = fx(u, v), z = fz(u, v); if (inBld(x, z, 1.2)) continue; const top = pedestal(x, z, 1.1, 1.1, 0.9, RY); figure(x, top, z, 1.1, BRONZE); stats.statues++; }
  // the two bronze lions at the portico steps
  for (const u of [26.5, 46.5]) { const x = fx(u, 14.5), z = fz(u, 14.5); const gy = Ty(x, z); box(S, 0x8c8780, x, gy - 0.1, z, 1.2, 1.1, 2.2, RY); box(S, BRONZE, x, gy + 1.0, z, 0.7, 0.7, 1.6, RY); blob(S, BRONZE, x + VX * 0.9, gy + 1.8, z + VZ * 0.9, 0.35, 0.4, 0.35); addRB(x, z, 1.2, 2.2, RY, gy, 1.9); stats.statues++; }

  // ---- busway station lift / stair pavilions (glass box + steel frame, ~3 x 3 x 3 m) ----
  for (const [px, pz] of [[327, 571], [311, 586], [312, 592], [326, 570]]) {
    let x = px, z = pz; if (inBld(x, z, 0.5) || onRoad(x, z)) { let ok = false; for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4], [6, 6], [-6, -6]]) if (!inBld(px + dx, pz + dz, 1) && !onRoad(px + dx, pz + dz)) { x = px + dx; z = pz + dz; ok = true; break; } if (!ok) continue; }
    if (stats.pavilions && Math.hypot(x - px, z - pz) < 0.1 && stats.pavilions > 2) continue;
    const gy = Ty(x, z); box(S, GLASS, x, gy, z, 3, 2.9, 3, RY); box(S, STEEL, x, gy + 2.9, z, 3.4, 0.18, 3.4, RY);
    for (const [a, b] of [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]]) cyl(S, STEEL, x + UX * a + VX * b, gy, z + UZ * a + VZ * b, 0.09, 0.09, 2.9, 4);
    addRB(x, z, 3.2, 3.2, RY, gy, 3.1); stats.pavilions++;
  }

  // ---- palms (royal / Alexandra palm: slender grey trunk, fan of fronds) in front of the hall colonnades ----
  for (const u of [5, 20, 52, 75]) {
    const x = fx(u, 14), z = fz(u, 14); if (inBld(x, z, 1) || onRoad(x, z)) continue;
    const gy = Ty(x, z), h = 9 + rnd() * 3; cyl(S, 0x8a857c, x, gy, z, 0.28, 0.17, h, 6);
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.2832 + u, c = [Math.cos(a), Math.sin(a)], t = [-c[1] * 0.4, c[0] * 0.4], hx = rnd() < 0.5 ? 0x3a6a2c : 0x4a7a34, top = [x, gy + h, z];
      S.tri(top, [x + c[0] * 1.6 + t[0], gy + h + 0.45, z + c[1] * 1.6 + t[1]], [x + c[0] * 3.4, gy + h - 1.3, z + c[1] * 3.4], hx); S.tri(top, [x + c[0] * 3.4, gy + h - 1.3, z + c[1] * 3.4], [x + c[0] * 1.6 - t[0], gy + h + 0.45, z + c[1] * 1.6 - t[1]], hx); }
    addC(x, z, 0.3, h, 'tree', gy); stats.palms++;
  }

  // ---- flagpoles on the hall front, tall lamp poles, bollards, benches ----
  for (const u of [14, 58, 70]) { const x = fx(u, 4.2), z = fz(u, 4.2), gy = Ty(x, z); cyl(S, 0xd8d8d4, x, gy, z, 0.07, 0.04, 9, 6); box(S, [0x2a3f8a, 0x8a2a2a, 0x2a6a3a][u % 3], x + UX * 0.7, gy + 8.0, z + UZ * 0.7, 1.3, 0.8, 0.02, RY); addC(x, z, 0.1, 9, 'pole', gy); }
  const lamp = (x, z) => { const gy = Ty(x, z); cyl(S, 0x70757a, x, gy, z, 0.11, 0.07, 9, 6); box(S, 0x70757a, x + UX * 0.55, gy + 8.85, z + UZ * 0.55, 1.1, 0.08, 0.08, RY); box(S, 0x4b5054, x + UX * 1.1, gy + 8.7, z + UZ * 1.1, 0.5, 0.18, 0.3, RY); addC(x, z, 0.12, 9, 'pole', gy); stats.lamps++; };
  for (let v = 12; v < 85; v += 24) { const x = fx(85.5, v), z = fz(85.5, v); if (!inBld(x, z, 0.8) && !onRoad(x, z)) lamp(x, z); }
  for (const [u, v] of [[30, 30], [50, 30], [30, 50], [50, 70], [70, 40], [12, 26]]) { const x = fx(u, v), z = fz(u, v); if (!inBld(x, z, 1.2) && !onRoad(x, z)) lamp(x, z); }
  const bollard = (x, z) => { const gy = Ty(x, z); cyl(S, BLK, x, gy, z, 0.08, 0.075, 0.9, 6); stats.bollards++; };
  for (let u = 4; u < 88; u += 6) { const x = fx(u, 12.8), z = fz(u, 12.8); if (!inBld(x, z, 0.6) && !onRoad(x, z) && Math.abs(u - 36.4) > 8) bollard(x, z); }
  for (let v = 10; v < 84; v += 8) { const x = fx(88.2, v), z = fz(88.2, v); if (!inBld(x, z, 0.6) && !onRoad(x, z)) bollard(x, z); }
  for (const [px, pz] of [[263, 552], [271, 530], [300, 594], [334, 584]]) if (!inBld(px, pz, 0.5)) bollard(px, pz);
  const bench = (x, z, ry) => { const gy = Ty(x, z); box(S, TIMBER, x, gy + 0.4, z, 1.7, 0.08, 0.5, ry); box(S, BLK, x, gy, z, 1.5, 0.4, 0.3, ry); stats.benches++; };
  for (const [u, v] of [[40, 26], [48, 26], [40, 44], [48, 44], [30, 16], [60, 16]]) { const x = fx(u, v), z = fz(u, v); if (!inBld(x, z, 1) && !onRoad(x, z)) bench(x, z, RY); }
  for (const [px, pz] of [[283, 565], [293, 576], [348, 543], [348, 547], [346, 555]]) if (!inBld(px, pz, 0.6) && !onRoad(px, pz)) bench(px, pz, RY);

  // ---- Brisbane Grammar School: Moreton Bay figs, remnants of the 1879 avenue (not in heroes.js) ----
  const grass = (x, z, r) => surf(x, z) === 'grass' && surf(x + r, z) === 'grass' && surf(x - r, z) === 'grass' && surf(x, z + r) === 'grass' && surf(x, z - r) === 'grass';
  const allB = L.map.buildings.filter((b) => b.ring && b.ring[0] && (Math.hypot(b.ring[0][0] + 245, b.ring[0][1] + 392) < 160 || Math.hypot(b.ring[0][0] + 452, b.ring[0][1] + 493) < 160)).map((b) => b.ring);
  const clearOf = (x, z) => !allB.some((r) => inRing(r, x, z) || ringDist(r, x, z) < 9) && !L.map.trees.some((t) => Math.hypot(t[0] - x, t[1] - z) < 7) && !L.map.paths.some((p) => p.pts.some((q, i) => i && ringDist([p.pts[i - 1], q], x, z) < 3.5));
  const figOK = (x, z) => grass(x, z, 3) && clearOf(x, z);
  for (const [fx0, fz0] of [[-241, -400], [-238, -392.5], [-446, -489], [-448, -496]]) {
    let p = null; for (let r = 0; r < 14 && !p; r += 1.5) for (let a = 0; a < 6.28 && !p; a += 0.6) { const x = fx0 + Math.cos(a) * r, z = fz0 + Math.sin(a) * r; if (figOK(x, z)) p = [x, z]; }
    if (!p) continue;
    const s = 2.6 + rnd() * 1.0, y = T0(p[0], p[1]); putTree(p[0], y, p[1], s, s * (0.85 + rnd() * 0.2)); addC(p[0], p[1], 1.0, 9, 'tree', y); stats.figs++;
  }

  // ---- assemble ----
  const out = new THREE.Group(); out.name = 'bne_kgsquare'; group.add(out);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.02 });
  const mk = (geo, m, name, shadow) => { const mesh = new THREE.Mesh(geo, m); mesh.name = name; mesh.castShadow = shadow; mesh.receiveShadow = true; out.add(mesh); stats.draws++; stats.tris += geo.attributes.position.count / 3; return mesh; };
  if (S.tris()) mk(S.geo(), mat, 'kgsquare_structure', true);
  const pmat = (f, u) => Object.assign(G.mats ? G.mats.get('alley_concrete').clone() : new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.02 }), { vertexColors: true, polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: u });
  if (PV.tris()) { const m = mk(PV.geo(), pmat(-3, -6), 'kgsquare_paving', false); m.renderOrder = 1; }
  if (PV2.tris()) { const m = mk(PV2.geo(), pmat(-5, -10), 'kgsquare_inlay', false); m.renderOrder = 2; }
  if (TV) {
    const trees = new THREE.Group(); trees.name = 'kgsquare_trees'; out.add(trees);
    const used = TV.variants.map((parts, k) => ({ parts, ml: tl[k] })).filter((u) => u.ml.length);
    for (const { parts, ml } of used) for (const { geo, mat: m } of parts) {
      const im = new THREE.InstancedMesh(geo, m, ml.length); ml.forEach((mm, i) => im.setMatrixAt(i, mm));
      im.castShadow = true; im.receiveShadow = true; im.name = 'kgsquare_trees'; im.computeBoundingSphere(); trees.add(im); stats.draws++;
      stats.tris += geo.attributes.position.count / 3 * ml.length;
    }
    const all = tl.flat();
    if (TV.farGeo && all.length) {
      const far = new THREE.Group(); far.name = 'kgsquare_trees_far'; out.add(far);
      const im = new THREE.InstancedMesh(TV.farGeo, TV.foliage.mat, all.length); all.forEach((mm, i) => im.setMatrixAt(i, mm));
      im.castShadow = true; im.receiveShadow = true; im.name = 'kgsquare_trees_far'; im.computeBoundingSphere(); far.add(im); stats.draws++;
      G.lod?.splitGroup(trees, () => 'detail', 120); G.lod?.splitGroup(far, () => 'far', 120);
      if (!G.lod?.on) far.visible = false;
      try { followSun(G, far); } catch (e) { /* node test */ }
    }
    try { followSun(G, trees); } catch (e) { /* node test */ }
  }
  try { followSun(G, out); } catch (e) { /* (node test: no scene) */ }
  stats.tris = Math.round(stats.tris); stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}
