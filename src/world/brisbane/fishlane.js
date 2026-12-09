// Fish Lane + Fish Lane Town Square, South Brisbane (substitute for Fortitude Valley's Chinatown / Brunswick Street malls, which lie
// beyond the playable extent). Brisbane only.
// Sources: map.json (Fish Lane centreline, Town Square polygon, OSM artwork / bollard / bin nodes, frontage buildings),
// Wikimedia Commons photos of Fish Lane (blue hexagon-pattern carriageway, festoon lights, black-and-white fish mural, red-brick
// workshops, timber bollards). Geometry and colours are inferred; no Google 3D tile data is used.
//   paving     blue hexagon-tile carriageway draped on the lane centreline + yellow edge lines (own mesh, polygonOffset)
//   structure  one merged vertex-coloured mesh: timber bollards, lamps, cafe tables + chairs + awnings, murals, planters, benches,
//              signs, the "Big Jets of Steam" sculpture, festoon wires
//   bulbs      one InstancedMesh of emissive festoon bulbs (visual only)
//   trees      the map's own street-tree family (G.bneTrees, instanced) in the Town Square planters
// Everything stands on terrainY; colliders only for solid items (bollards, tables, sculpture, planters, lamps, benches).
import * as THREE from 'three';
import { followSun } from '../sunshadow.js';

const UP = new THREE.Vector3(0, 1, 0);
const M4 = (x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), new THREE.Vector3(sx, sy, sz));
const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const ringDist = (r, x, z) => { let d = 1e9; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const ax = r[j][0], az = r[j][1], bx = r[i][0], bz = r[i][1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return d; };
// distance along ray (x,z)+t(dx,dz), 0<t<max, to the nearest edge of a ring (or Infinity)
const rayRing = (r, x, z, dx, dz, max) => { let best = Infinity; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const ax = r[j][0], az = r[j][1], ex = r[i][0] - ax, ez = r[i][1] - az, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue; const t = ((ax - x) * ez - (az - z) * ex) / den, s = ((ax - x) * dz - (az - z) * dx) / den; if (t > 0 && t < max && s >= 0 && s <= 1 && t < best) best = t; } return best; };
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

// Fish Lane's centreline (map.json, living_street 4.3 m): the east leg, the Town Square bend and the asphalt continuation
const LANE = [[-287, 1118], [-295, 1123], [-299, 1125], [-316, 1135], [-325, 1140], [-337, 1148], [-345, 1152], [-375, 1170], [-381, 1174], [-378, 1180], [-383, 1183], [-395, 1190], [-465, 1232], [-472, 1236]];
const W = 4.3;
// Town Square (park polygon)
const SQUARE = [[-381, 1168], [-375, 1178], [-369, 1174], [-368, 1171], [-360, 1166], [-359, 1168], [-357, 1167], [-350, 1162], [-346, 1169], [-345, 1169], [-350, 1160], [-345, 1157], [-327, 1186]];

export function buildFishLane(G, L, group) {
  const t0 = performance.now(), Ty = L.terrainY, stats = { draws: 0, tris: 0, ms: 0, colliders: 0, paving: 0, bollards: 0, lamps: 0, tables: 0, festoons: 0, bulbs: 0, murals: 0, benches: 0, planters: 0, trees: 0, signs: 0 };
  const surf = (x, z) => L.surfaceAt(x, z);
  const rnd = (() => { let s = 0x5f3a1c27; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
  const addB = (x0, x1, z0, z1, y, h, tag = 'prop') => { G.collision.addBox({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0: y - 1, y1: y + h, tag }); stats.colliders++; };
  const addC = (x, z, r, h, tag = 'prop', y = Ty(x, z)) => { G.collision.addCircle({ x, z, r, y0: y - 1, y1: y + h, tag }); stats.colliders++; };
  const addRB = (x, z, w, d, ry, y, h) => { const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry)), hx = (w * c + d * s) / 2, hz = (w * s + d * c) / 2; addB(x - hx, x + hx, z - hz, z + hz, y, h); };

  const CX = -350, CZ = 1160, blds = L.map.buildings.filter((b) => b.ring && b.ring.length > 2 && b.ring.some((p) => Math.hypot(p[0] - CX, p[1] - CZ) < 150)).map((b) => b.ring);
  const inBld = (x, z, m = 0) => blds.some((r) => inRing(r, x, z) || (m > 0 && ringDist(r, x, z) < m));
  const onRoad = (x, z) => surf(x, z) === 'road';
  const free = (x, z, m = 0.5) => !inBld(x, z, m) && !onRoad(x, z);
  // nearest free spot (not in/against a building, not on a road) within r of (x,z), on a spiral; null if none
  const laneDist = (x, z) => { let d = 1e9; for (const g of seg) { const t = Math.max(0, Math.min(1, ((x - g.a[0]) * g.tx + (z - g.a[1]) * g.tz) / g.l)); d = Math.min(d, Math.hypot(x - g.a[0] - g.tx * g.l * t, z - g.a[1] - g.tz * g.l * t)); } return d; };
  const spot = (x, z, r = 7, m = 1.0, ld = 0) => { for (let d = 0; d <= r; d += 1) for (let a = 0; a < (d ? 8 : 1); a++) { const t = a * Math.PI / 4 + d, px = x + Math.cos(t) * d, pz = z + Math.sin(t) * d; if (free(px, pz, m) && (ld <= 0 || laneDist(px, pz) >= ld)) return [px, pz]; } return null; };
  const S = Acc(), PV = Acc(), PV2 = Acc();
  const HEX1 = 0x1e2c52, HEX2 = 0x23335c, HEX3 = 0x1a2748, HEXL = 0x3d527e, YEL = 0xc9a428, TIMBER = 0x7a4a2a, BLK = 0x3c4146, GREY = 0x6e757b, AWN = 0x1d2128, STEEL = 0xa9b0b6, BRICK = 0x8a3f32, TOP = 0x8a5a36;

  // ---- lane geometry: cumulative length, point/tangent at s ----
  const seg = []; let tot = 0;
  for (let i = 1; i < LANE.length; i++) { const a = LANE[i - 1], b = LANE[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); seg.push({ a, b, l, s0: tot, tx: (b[0] - a[0]) / l, tz: (b[1] - a[1]) / l }); tot += l; }
  const at = (s) => { const q = seg.find((g) => s <= g.s0 + g.l) || seg[seg.length - 1], t = Math.min(1, Math.max(0, (s - q.s0) / q.l)); return { x: q.a[0] + (q.b[0] - q.a[0]) * t, z: q.a[1] + (q.b[1] - q.a[1]) * t, tx: q.tx, tz: q.tz }; };

  // ---- blue hexagon-pattern carriageway: rows across the lane, alternate rows offset half a cell, three tile shades ----
  { const CW = 0.9, RW = 0.78, nc = Math.round(W / CW), cw = W / nc, nrow = Math.floor(tot / RW);
    for (let r = 0; r < nrow; r++) {
      const sA = r * RW, sB = sA + RW * 0.92, off = (r & 1) ? cw / 2 : 0;
      for (let c = -1; c < nc; c++) {
        const u0 = -W / 2 + c * cw + off, u1 = u0 + cw * 0.9; const a = Math.max(u0, -W / 2 + 0.28), b = Math.min(u1, W / 2 - 0.28); if (b - a < 0.15) continue;
        const P = (s, u) => { const p = at(s); return [p.x - p.tz * u, Ty(p.x - p.tz * u, p.z + p.tx * u) + 0.075, p.z + p.tx * u]; };
        const h = rnd(), hex = h < 0.4 ? HEX1 : h < 0.75 ? HEX2 : HEX3, p00 = P(sA, a), p10 = P(sB, a), p11 = P(sB, b), p01 = P(sA, b);
        PV.tri(p00, p10, p11, hex, true); PV.tri(p00, p11, p01, hex, true); stats.paving++;
      }
    }
    // pale-blue stripes between every 6th row, yellow kerb-edge lines
    for (let r = 0; r < nrow; r += 6) { const sA = r * RW + RW * 0.92, sB = sA + RW * 0.08 + 0.05; const P = (s, u) => { const p = at(s); return [p.x - p.tz * u, Ty(p.x - p.tz * u, p.z + p.tx * u) + 0.085, p.z + p.tx * u]; }; const a = -W / 2 + 0.28, b = W / 2 - 0.28; PV2.tri(P(sA, a), P(sB, a), P(sB, b), HEXL, true); PV2.tri(P(sA, a), P(sB, b), P(sA, b), HEXL, true); }
    for (const side of [-1, 1]) for (let s = 0; s < tot - 2; s += 2) { const P = (ss, u) => { const p = at(Math.min(ss, tot)); return [p.x - p.tz * u, Ty(p.x - p.tz * u, p.z + p.tx * u) + 0.1, p.z + p.tx * u]; }; const u0 = side * (W / 2 - 0.12), u1 = side * (W / 2 - 0.2); PV2.tri(P(s, u0), P(s + 2, u0), P(s + 2, u1), YEL, true); PV2.tri(P(s, u0), P(s + 2, u1), P(s, u1), YEL, true); }
  }

  // ---- timber bollards: the 8 OSM nodes round the Town Square + a few at the lane edges ----
  const bollard = (x, z) => { if (inBld(x, z, 0.1)) return; const gy = Ty(x, z); cyl(S, TIMBER, x, gy, z, 0.125, 0.125, 1.0, 6); cyl(S, 0x5a3418, x, gy + 1.0, z, 0.125, 0.125, 0.03, 6); addC(x, z, 0.16, 1.0); stats.bollards++; };
  for (const [x, z] of [[-370, 1172], [-370, 1171], [-368, 1170], [-367, 1168], [-374, 1167], [-372, 1166], [-371, 1165], [-370, 1165]]) bollard(x, z);
  for (let s = 12; s < 112; s += 14) { const p = at(s), side = (Math.floor(s / 14) & 1) ? 1 : -1, x = p.x - p.tz * side * (W / 2 + 0.6), z = p.z + p.tx * side * (W / 2 + 0.6); if (free(x, z, 0.4)) bollard(x, z); }

  // ---- lamp poles (grey, 6 m, one arm over the lane) ----
  const lamp = (x, z, dx, dz) => { const gy = Ty(x, z); cyl(S, GREY, x, gy, z, 0.07, 0.05, 6, 6); box(S, GREY, x + dx * 0.6, gy + 5.9, z + dz * 0.6, Math.abs(dx) * 1.2 + 0.06, 0.06, Math.abs(dz) * 1.2 + 0.06); box(S, 0x4b5054, x + dx * 1.2, gy + 5.8, z + dz * 1.2, 0.4, 0.14, 0.25); addC(x, z, 0.1, 6, 'pole'); stats.lamps++; };
  for (const s of [30, 70, 105, 150]) { const p = at(s), side = s % 2 ? 1 : -1, x = p.x - p.tz * side * (W / 2 + 0.8), z = p.z + p.tx * side * (W / 2 + 0.8); if (free(x, z, 0.5)) lamp(x, z, p.tz * side, -p.tx * side); }

  // ---- signs: STOP at the Grey St end, ONE WAY ----
  const sign = (x, z, hex, w) => { if (!free(x, z, 0.3)) return; const gy = Ty(x, z); cyl(S, GREY, x, gy, z, 0.04, 0.04, 2.2, 5); box(S, hex, x, gy + 1.9, z, w, w, 0.03); addC(x, z, 0.06, 2.2, 'pole'); stats.signs++; };
  for (const [x, z, hex, w] of [[-299, 1125, 0xb02020, 0.6], [-322.5, 1137.5, 0x1f3f8a, 0.5]]) { const p = spot(x, z, 6, 0.4); if (p) sign(p[0], p[1], hex, w); }

  // ---- cafe frontage: tables + chairs + dark awning umbrellas (Southside Restaurant, Terminus) ----
  const table = (x, z, ry = 0) => {
    if (!free(x, z, 0.5)) return; const gy = Ty(x, z);
    cyl(S, 0x2a2d30, x, gy, z, 0.04, 0.04, 0.72, 5); cyl(S, 0xc9b79a, x, gy + 0.72, z, 0.4, 0.4, 0.04, 8); cyl(S, 0x2a2d30, x, gy, z, 0.2, 0.2, 0.03, 6);
    for (let k = 0; k < 4; k++) { const a = ry + k * Math.PI / 2, cx = x + Math.cos(a) * 0.62, cz = z + Math.sin(a) * 0.62; box(S, 0x34383c, cx, gy + 0.42, cz, 0.38, 0.04, 0.38, a); box(S, 0x34383c, cx + Math.cos(a) * 0.17, gy + 0.62, cz + Math.sin(a) * 0.17, 0.04, 0.36, 0.36, a); box(S, 0x34383c, cx, gy, cz, 0.05, 0.42, 0.05); }
    cyl(S, 0x9aa0a4, x, gy, z, 0.025, 0.025, 2.3, 4); const um = new THREE.ConeGeometry(1.35, 0.4, 8); S.add(um, M4(x, gy + 2.5, z, 0), AWN);
    addC(x, z, 0.9, 0.8); stats.tables++;
  };
  // tables: the planned frontage spots, each moved to the nearest spot clear of buildings (1.4 m: chairs + umbrella), off the lane carriageway (>= W/2+0.7 from the centreline), then
  // extra sets along both lane edges; at least 4 m apart
  { const placed = []; const tryT = (x, z, r, rad = 6) => { const p = spot(x, z, rad, 1.4, W / 2 + 0.7); if (!p || placed.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 4)) return; const n = stats.tables; table(p[0], p[1], r); if (stats.tables > n) placed.push(p); };
    for (const [x, z, r] of [[-352, 1158, 0.3], [-353.2, 1155.2, 0.8], [-349.5, 1161.2, 0.1], [-372, 1171, 0.2], [-373, 1176, 0.5], [-366, 1165.5, 0.9]]) tryT(x, z, r);
    for (let s = 14, k = 0; s < tot - 10 && placed.length < 9; s += 13, k++) { const p = at(s), side = k & 1 ? 1 : -1, o = W / 2 + 2.4; tryT(p.x - p.tz * side * o, p.z + p.tx * side * o, 0.4 * k, 3); } }

  // ---- bike stand, bins, recycling (OSM nodes) ----
  { const x = -342, z = 1139; if (!inBld(x, z, 0.2)) { const gy = Ty(x, z); for (let k = 0; k < 4; k++) { box(S, STEEL, x + k * 0.45 * 0.8, gy, z + k * 0.45 * 0.5, 0.04, 0.8, 0.04); box(S, STEEL, x + k * 0.45 * 0.8, gy + 0.8, z + k * 0.45 * 0.5, 0.04, 0.04, 0.5); } addB(x - 0.3, x + 1.6, z - 0.4, z + 1.2, gy, 0.8); } }
  for (const [x, z, hex] of [[-366, 1207, 0x3a4a3a], [-283, 1139, 0x3a4a3a], [-282, 1140, 0xc8a020], [-366, 1208, 0xc8a020]]) if (!inBld(x, z, 0.2)) { const gy = Ty(x, z); cyl(S, hex, x, gy, z, 0.28, 0.28, 0.95, 8); addC(x, z, 0.3, 1); }

  // ---- murals on end walls: nearest building edge to the anchor, quad pushed 6 cm out ----
  const mural = (ax, az, w, h, y0, kind) => {
    let best = null, bd = 1e9;
    for (const r of blds) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [px, pz] = r[j], [qx, qz] = r[i], dx = qx - px, dz = qz - pz, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((ax - px) * dx + (az - pz) * dz) / l2)), d = Math.hypot(ax - px - dx * t, az - pz - dz * t);
      if (d < bd && Math.sqrt(l2) > 3) { bd = d; best = { px, pz, qx, qz, t, l: Math.sqrt(l2), r }; }
    }
    if (!best || bd > 9) return false;
    let ux = (best.qx - best.px) / best.l, uz = (best.qz - best.pz) / best.l, nx = -uz, nz = ux;
    const cx = best.px + (best.qx - best.px) * best.t, cz = best.pz + (best.qz - best.pz) * best.t;
    if (inRing(best.r, cx + nx * 0.5, cz + nz * 0.5)) { nx = -nx; nz = -nz; ux = -ux; uz = -uz; }   // outward normal
    const ww = Math.min(w, best.l - 0.6), gy = Ty(cx, cz) + y0;
    let off = 0.06; const P = (uu, vv) => [cx + ux * uu + nx * off, gy + vv, cz + uz * uu + nz * off];
    const quad = (u0, u1, v0, v1, hex) => { S.tri(P(u0, v0), P(u1, v0), P(u1, v1), hex); S.tri(P(u0, v0), P(u1, v1), P(u0, v1), hex); };
    if (kind === 'fish') {
      quad(-ww / 2, ww / 2, 0, h, 0xe8e8e8);
      const u = (f) => (f - 0.5) * ww * 0.9, v = (f) => h * (0.12 + f * 0.76), B = 0x202428;
      off = 0.1; const body = [[0, 0.5], [0.12, 0.72], [0.35, 0.86], [0.62, 0.78], [0.78, 0.58], [0.74, 0.42], [0.6, 0.24], [0.35, 0.14], [0.12, 0.28]];
      for (let i = 0; i < body.length; i++) { const a = body[i], b = body[(i + 1) % body.length]; S.tri(P(u(0.4), v(0.5)), P(u(a[0]), v(a[1])), P(u(b[0]), v(b[1])), B); }
      S.tri(P(u(0.78), v(0.5)), P(u(1), v(0.78)), P(u(0.98), v(0.22)), B);                      // tail
      for (const f of [0.28, 0.46, 0.62]) { off = 0.13; quad(u(f) - 0.12, u(f) + 0.12, v(0.3), v(0.7), 0xe8e8e8); }   // white scale bands
      off = 0.13; quad(u(0.12), u(0.2), v(0.55), v(0.65), 0xe8e8e8);                                          // eye
    } else {
      const cols = [0xe8c020, 0xd0402a, 0x2f4a8f, 0x4f9a5c, 0xf0f0f0, 0x202428];
      quad(-ww / 2, ww / 2, 0, h, 0xf2ead8); off = 0.1;
      for (let k = 0; k < 6; k++) { const u0 = -ww / 2 + k * ww / 6; quad(u0 + 0.1, u0 + ww / 6 - 0.1, 0.2 + (k % 3) * 0.2, h - 0.2 - ((k + 1) % 3) * 0.25, cols[k]); }
    }
    (stats.muralAt = stats.muralAt || []).push([+cx.toFixed(1), +cz.toFixed(1), +nx.toFixed(2), +nz.toFixed(2)]); stats.murals++; return true;
  };
  mural(-384, 1180, 7, 4.2, 3.7, 'fish');   // above the shopfront awning/signage, not over it
  mural(-308, 1163, 12, 2.6, 0.5, 'timeline');   // the long edge of the lane-side block ((-312,1155)-(-303,1171)), facing the lane/square

  // ---- Town Square: planters + trees, benches, the "Big Jets of Steam" sculpture ----
  const TV0 = G.bneTrees, TV = TV0 && TV0.variants.length > 3 ? { ...TV0, variants: [TV0.variants[1]] } : null, tl = TV ? TV.variants.map(() => []) : [];
  if (!TV) console.warn('[bne fishlane] G.bneTrees missing or <=3 variants: no trees');
  const putTree = (x, y, z, sxz, sy) => { if (!TV) return; tl[0].push(M4(x, y - 0.1, z, rnd() * 6.28, sxz, sy, sxz)); stats.trees++; };
  for (let [x, z, a] of [[-356, 1160, 0.4], [-364, 1170, 0.9], [-338, 1175, 0.2], [-347, 1166, 0.6], [-372, 1181, 0.3], [-331, 1166, 0.7]]) {
    const p = spot(x, z, 10, 1.9, W / 2 + 1.6); if (!p) continue; [x, z] = [p[0], p[1]];
    const gy = Ty(x, z); box(S, 0x8a8780, x, gy - 0.2, z, 2.6, 0.9, 2.6, a); box(S, 0x4a3b2a, x, gy + 0.68, z, 2.3, 0.05, 2.3, a); addRB(x, z, 2.6, 2.6, a, gy, 0.7);
    putTree(x, gy + 0.7, z, 0.9 + rnd() * 0.25, 1.0 + rnd() * 0.25); addC(x, z, 0.4, 6, 'tree', gy); stats.planters++;
  }
  for (let [x, z, a] of [[-362, 1165, 0.5], [-352, 1167, 0.3], [-342, 1170, 0.3], [-334, 1178, 0.5], [-324, 1182, 0.4]]) {
    const p = spot(x, z, 6, 1.0); if (!p) continue; x = p[0]; z = p[1]; const gy = Ty(x, z); box(S, TIMBER, x, gy + 0.42, z, 1.7, 0.07, 0.5, a); box(S, BLK, x, gy, z, 1.5, 0.42, 0.3, a); addRB(x, z, 1.7, 0.5, a, gy, 0.5); stats.benches++;
  }
  { // sculpture: tapering stacked steel plumes, 4 m, at the OSM node
    const x = -379, z = 1167; const gy = Ty(x, z); box(S, 0x4b5054, x, gy, z, 1.4, 0.35, 1.4);
    const plumes = [[0, 0, 4.0, 0.22], [0.35, 0.2, 3.2, 0.17], [-0.3, 0.25, 2.8, 0.17], [0.15, -0.35, 2.3, 0.14], [-0.4, -0.15, 1.8, 0.12]];
    for (const [dx, dz, h, r] of plumes) { const n = 5; for (let k = 0; k < n; k++) { const t = k / n, rr = r * (1.35 - t * 0.9); cyl(S, k % 2 ? 0xb8bec4 : 0x8d9398, x + dx + Math.sin(t * 4 + dx * 5) * 0.12, gy + 0.35 + (h - 0.35) * t, z + dz + Math.cos(t * 4 + dz * 5) * 0.12, rr, rr * 0.8, (h - 0.35) / n, 7); } }
    addC(x, z, 0.85, 4.2, 'statue'); stats.colliders += 0;
  }

  // ---- festoon lights: across the lane between the frontage walls (or posts) every ~9 m, sagging ~0.8 m, 9 bulbs a span ----
  const bulbs = [];
  for (let s = 8; s < tot - 6; s += 9.5) {
    const p = at(s), nx = -p.tz, nz = p.tx, dL = rayRing; let lo = Infinity, hi = Infinity;
    for (const r of blds) { lo = Math.min(lo, dL(r, p.x, p.z, -nx, -nz, 9)); hi = Math.min(hi, dL(r, p.x, p.z, nx, nz, 9)); }
    if (!isFinite(lo) || !isFinite(hi) || lo < 1.8 || hi < 1.8) continue;   // needs a wall both sides
    const ax = p.x - nx * (lo - 0.15), az = p.z - nz * (lo - 0.15), bx = p.x + nx * (hi - 0.15), bz = p.z + nz * (hi - 0.15), y = Ty(p.x, p.z) + 5.4 + (s % 3) * 0.2, sag = 0.8, N = 10, wire = [];
    for (let k = 0; k <= N; k++) { const t = k / N; wire.push([ax + (bx - ax) * t, y - sag * 4 * t * (1 - t), az + (bz - az) * t]); }
    for (let k = 0; k < N; k++) { const a = wire[k], b = wire[k + 1], d = 0.025; S.tri([a[0], a[1] + d, a[2]], [b[0], b[1] + d, b[2]], [b[0], b[1] - d, b[2]], 0x202428); S.tri([a[0], a[1] + d, a[2]], [b[0], b[1] - d, b[2]], [a[0], a[1] - d, a[2]], 0x202428); S.tri([a[0], a[1] + d, a[2]], [b[0], b[1] - d, b[2]], [b[0], b[1] + d, b[2]], 0x202428); S.tri([a[0], a[1] + d, a[2]], [a[0], a[1] - d, a[2]], [b[0], b[1] - d, b[2]], 0x202428); }
    for (let k = 1; k < 10; k++) { const t = k / 10; bulbs.push(ax + (bx - ax) * t, y - sag * 4 * t * (1 - t) - 0.1, az + (bz - az) * t); }
    stats.festoons++;
  }
  stats.bulbs = bulbs.length / 3;

  // ---- assemble ----
  const out = new THREE.Group(); out.name = 'bne_fishlane'; group.add(out);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05, side: THREE.DoubleSide });
  const mk = (geo, m, name, shadow) => { const mesh = new THREE.Mesh(geo, m); mesh.name = name; mesh.castShadow = shadow; mesh.receiveShadow = true; out.add(mesh); stats.draws++; stats.tris += geo.attributes.position.count / 3; return mesh; };
  if (S.tris()) mk(S.geo(), mat, 'fishlane_structure', true);
  const pmat = (f, u) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: u });
  if (PV.tris()) { const m = mk(PV.geo(), pmat(-3, -6), 'fishlane_paving', false); m.renderOrder = 1; }
  if (PV2.tris()) { const m = mk(PV2.geo(), pmat(-5, -10), 'fishlane_lines', false); m.renderOrder = 2; }
  if (bulbs.length) {
    const g = new THREE.BoxGeometry(0.14, 0.14, 0.14), im = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0xffd98a }), bulbs.length / 3);
    for (let i = 0; i < bulbs.length; i += 3) im.setMatrixAt(i / 3, M4(bulbs[i], bulbs[i + 1], bulbs[i + 2]));
    im.name = 'fishlane_bulbs'; im.computeBoundingSphere(); out.add(im); stats.draws++; stats.tris += 12 * bulbs.length / 3;
  }
  if (TV && tl[0].length) {
    const trees = new THREE.Group(); trees.name = 'fishlane_trees'; out.add(trees);
    for (const { geo, mat: m } of TV.variants[0]) {
      const im = new THREE.InstancedMesh(geo, m, tl[0].length); tl[0].forEach((mm, i) => im.setMatrixAt(i, mm));
      im.castShadow = true; im.receiveShadow = true; im.name = 'fishlane_trees'; im.computeBoundingSphere(); trees.add(im); stats.draws++; stats.tris += geo.attributes.position.count / 3 * tl[0].length;
    }
    G.lod?.splitGroup(trees, () => 'detail', 120);
    try { followSun(G, trees); } catch (e) { /* node test */ }
  }
  try { followSun(G, out); } catch (e) { /* (node test: no scene) */ }
  stats.tris = Math.round(stats.tris); stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}
