// South Bank Parklands detail (Brisbane only; ?level=city never loads this). The Expo 88 site opposite the CBD.
// Sources: map.json (the OSM Grand Arbour footway 23034579, the Nepalese Pagoda 23731495 + its two side pavilions, the Wheel's ticket
// office and ponds, the Clem Jones Promenade cycleway 16186454, the river and pond polygons), Wikipedia (Wheel of Brisbane: 60 m, 42 gondolas,
// 2008; South Bank Grand Arbour: 443 curling steel columns, bougainvillea, ~1 km; Nepalese Peace Pagoda: three-level timber, Expo 88) and
// the L12a research. Shapes, colours, the Wheel's plane and the Streets Beach layout are inferred; no Google 3D tile data is used.
// Extent: only the northern ~55% of the parklands is modelled (map data stops at z 1607, the playable edge is ~1595). Streets Beach lies
// past it (invented geometry on terrain, an unreachable backdrop); the Arbour is built for the ~406 m inside.
//   structure   one merged vertex-coloured mesh: the Wheel's A-frames + platform, the Pagoda (+ pavilions, stupa), the riverside railing,
//               Streets Beach (sand, rock + kerb edge, boardwalk, lifeguard tower), palm trunks
//   water       the lagoon (flat, turquoise)
//   wheel       rim + spokes (rotating group) and 42 gondolas (InstancedMesh, kept upright every frame)
//   arbour      InstancedMesh: one steel rib per ~3.9 m + a second InstancedMesh of small bougainvillea clumps, sheared so the ribs lean and twist
//   trees       big figs through G.bneTrees (never blobs), palm fronds (InstancedMesh)
// The Wheel turns only if the coordinator calls the returned update(dt) (index.js: updaters.push).
import * as THREE from 'three';
import { followSun } from '../sunshadow.js';

const UP = new THREE.Vector3(0, 1, 0);
const M4 = (x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), new THREE.Vector3(sx, sy, sz));
const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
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
    // a free triangle; `ref` (a point inside the solid) or up=true picks the outward winding
    tri(a, b, c, hex, up = false, ref = null) {
      const k = colOf(hex), e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      let flip = up && ny < 0;
      if (ref) flip = nx * ((a[0] + b[0] + c[0]) / 3 - ref[0]) + ny * ((a[1] + b[1] + c[1]) / 3 - ref[1]) + nz * ((a[2] + b[2] + c[2]) / 3 - ref[2]) < 0;
      if (flip) { [b, c] = [c, b]; nx = -nx; ny = -ny; nz = -nz; }
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (const p of [a, b, c]) { pos.push(p[0], p[1], p[2]); nor.push(nx, ny, nz); col.push(k.r, k.g, k.b); }
    },
    quad(a, b, c, d, hex, up = false, ref = null) { this.tri(a, b, c, hex, up, ref); this.tri(a, c, d, hex, up, ref); },
    geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; },
    tris: () => pos.length / 9,
  };
}
const BOX = new THREE.BoxGeometry(1, 1, 1), CYL4 = new THREE.CylinderGeometry(0.5, 0.5, 1, 4), CYL6 = new THREE.CylinderGeometry(0.5, 0.5, 1, 6), CYL8 = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
const box = (acc, hex, x, y0, z, w, h, d, ry = 0) => acc.add(BOX, M4(x, y0 + h / 2, z, ry, w, h, d), hex);
const cyl = (acc, hex, x, y0, z, r, h, g = CYL6) => acc.add(g, M4(x, y0 + h / 2, z, 0, r * 2, h, r * 2), hex);
const _q = new THREE.Quaternion(), _d = new THREE.Vector3();
// a beam (box of thickness t) from a to b, optionally through a transform
const beam = (acc, hex, a, b, t, W = null) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b); if (W) { A.applyMatrix4(W); B.applyMatrix4(W); }
  _d.subVectors(B, A); const len = _d.length(); if (len < 1e-4) return; _d.divideScalar(len); _q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _d);
  acc.add(BOX, new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), _q, new THREE.Vector3(t, t, len)), hex);
};

export function buildSouthBank(G, L, group) {
  const t0 = performance.now(), Ty = L.terrainY, stats = { draws: 0, tris: 0, ms: 0, wheel: null, columns: 0, ribs: 0, rails: 0, palms: 0, figs: 0, colliders: 0, pagoda: 0, beach: 0 };
  const surf = (x, z) => L.surfaceAt(x, z);
  const rnd = (() => { let s = 0x51ba7e12; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
  const addC = (x, z, r, h, tag = 'prop', y = Ty(x, z)) => { G.collision.addCircle({ x, z, r, y0: y - 1, y1: y + h, tag }); stats.colliders++; };
  const ZMAX = 1595;

  // ---- what stands here: buildings and ponds (bounding boxes first) ----
  const X0 = -260, X1 = 520, Z0 = 1040, Z1 = 1790;
  const blds = [];
  for (const b of L.map.buildings) {
    const r = b.ring; if (!r || !r.length) continue; let a0 = 1e9, a1 = -1e9, c0 = 1e9, c1 = -1e9;
    for (const p of r) { a0 = Math.min(a0, p[0]); a1 = Math.max(a1, p[0]); c0 = Math.min(c0, p[1]); c1 = Math.max(c1, p[1]); }
    if (a1 > X0 && a0 < X1 && c1 > Z0 && c0 < Z1) blds.push({ b0: a0 - 1, b1: a1 + 1, c0: c0 - 1, c1: c1 + 1, r, top: b.top || 0, id: b.id });
  }
  const bldAt = (x, z, pad = 0) => { for (const b of blds) if (x > b.b0 - pad && x < b.b1 + pad && z > b.c0 - pad && z < b.c1 + pad && (inRing(b.r, x, z) || (pad > 0 && b.r.some((p, i) => Math.hypot(p[0] - x, p[1] - z) < pad)))) return b; return null; };
  // ponds by polygon; the river (3500 points) by the dug river bed instead: ground at or under the water line
  const ponds = L.map.water.filter((w) => w.river === false && w.outer.length > 2 && w.outer.some((p) => p[0] > X0 && p[0] < X1 && p[1] > Z0 && p[1] < Z1));
  const wet0 = (x, z) => Ty(x, z) < L.waterY + 0.9 || ponds.some((w) => inRing(w.outer, x, z));
  const wetAt = (x, z, pad = 0) => wet0(x, z) || (pad > 0 && (wet0(x + pad, z) || wet0(x - pad, z) || wet0(x, z + pad) || wet0(x, z - pad)));
  const free = (x, z, pad = 0, zmax = ZMAX) => z < zmax && !bldAt(x, z, pad) && !wetAt(x, z, pad) && surf(x, z) !== 'road';

  const S = Acc();
  const WHITE = 0xe9ecee, STEELC = 0x7d8c8e, TIMBER = 0x5a3e2a, DARK = 0x3b2a20, GOLD = 0xc9a24a;

  // ---- grid-drape: terrain-following quads over a rotated rectangle / predicate (skips cells that fail ok) ----
  const drapeCells = (hex, x0, x1, z0, z1, cs, dy, ok, yf = Ty) => {
    for (let x = x0; x < x1; x += cs) for (let z = z0; z < z1; z += cs) {
      const mx = x + cs / 2, mz = z + cs / 2; if (!ok(mx, mz)) continue;
      const p = (a, b) => [a, yf(a, b) + dy, b];
      S.quad(p(x, z), p(x + cs, z), p(x + cs, z + cs), p(x, z + cs), hex, true);
    }
  };

  // =============================================================================================================================
  // THE WHEEL OF BRISBANE: 60 m, 42 gondolas, hub ~31 m, rim radius 28.5 m; plane parallel to the river bank, axis across it
  // =============================================================================================================================
  const R = 28.5, H = 31, NG = 42, RING_Z = 0.75;
  const ux = 0.52 / Math.hypot(0.52, 0.85), uz = 0.85 / Math.hypot(0.52, 0.85);   // along the bank (plane direction)
  let best = null;
  const cands = []; for (let dx = -12; dx <= 56; dx += 6) for (let dz = -24; dz <= 44; dz += 6) cands.push([dx, dz, Math.hypot(dx, dz) * 0.35]);
  cands.sort((p, q) => p[2] - q[2]);   // nearest the OSM ticket office first; the first clear site wins
  for (const [dx, dz, dpen] of cands) {
    if (best && best.pen <= dpen) break;
    const cx = -14 + dx, cz = 1314 + dz; let pen = dpen, bad = false;
    // base level: highest ground under the two A-frame feet and the platform; reject water / building / road under them
    let base = -1e9;
    for (const s of [-12, 0, 12]) for (const a of [-4.5, 4.5]) {
      const x = cx + ux * s - uz * a, z = cz + uz * s + ux * a;
      if (!free(x, z, 1.2)) { bad = true; break; } base = Math.max(base, Ty(x, z));
    }
    if (bad) continue;
    // the rim and the gondolas swing close above the ground: the ground and buildings along the plane must stay below them
    for (let s = -29; s <= 29; s += 3) for (const a of [-3.2, 3.2]) {
      const x = cx + ux * s - uz * a, z = cz + uz * s + ux * a, low = base + H - Math.sqrt(Math.max(0, R * R - s * s)) - 2.9;
      if (Ty(x, z) > low - 0.3 && Math.abs(s) > 3) pen += 4 + (Ty(x, z) - low);
      const bb = bldAt(x, z); if (bb && bb.top > low - 0.5) { bad = true; break; }
      if (wetAt(x, z) && low < 3.2) pen += 1;
    }
    if (bad) continue;
    if (!best || pen < best.pen) best = { cx, cz, base, pen };
  }
  const WP = best || { cx: 10, cz: 1325, base: Ty(10, 1325), pen: 99 };
  const wheelRot = Math.atan2(-uz, ux);
  const WM = new THREE.Matrix4().compose(new THREE.Vector3(WP.cx, WP.base, WP.cz), new THREE.Quaternion().setFromAxisAngle(UP, wheelRot), new THREE.Vector3(1, 1, 1));   // local x along the bank, z = hub axis
  const wp = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(WM);
  stats.wheel = { x: +WP.cx.toFixed(1), z: +WP.cz.toFixed(1), base: +WP.base.toFixed(2), pen: +WP.pen.toFixed(1) };
  {
    // A-frames either side of the rim (z = +-2.3): legs from the axle bearing to splayed feet, cross braces, the axle, a boarding platform
    const zs = [-2.3, 2.3];
    for (const zz of zs) {
      for (const sx of [-1, 1]) {
        beam(S, WHITE, [0, H, zz], [sx * 12, 0.1, zz * 1.55], 0.75, WM);
        beam(S, STEELC, [sx * 6, H * 0.5, zz * 1.25], [sx * 6.2, H * 0.5 - 0.1, zz * 1.25], 0.5, WM);
        const f = wp(sx * 12, 0, zz * 1.55); box(S, 0x9a9a94, f.x, Ty(f.x, f.z) - 0.4, f.z, 2.2, base0(f) + 0.8, 2.2, wheelRot); addC(f.x, f.z, 1.2, 4, 'prop');
      }
      beam(S, STEELC, [-6.6, H * 0.45, zz * 1.27], [6.6, H * 0.45, zz * 1.27], 0.45, WM);
    }
    beam(S, STEELC, [0, H, -3.2], [0, H, 3.2], 1.0, WM);
    for (const sx of [-1, 1]) beam(S, STEELC, [sx * 12, 0.3, -3.6], [sx * 12, 0.3, 3.6], 0.6, WM);
    // boarding platform + ramp under the lowest gondola (plus a rail)
    const pl = wp(0, 0, 0); S.add(BOX, new THREE.Matrix4().compose(new THREE.Vector3(pl.x, WP.base + 0.1, pl.z), new THREE.Quaternion().setFromAxisAngle(UP, wheelRot), new THREE.Vector3(14, 0.35, 4.4)), 0x8a8478);
    function base0(f) { return WP.base - Ty(f.x, f.z); }
  }
  // rotating part: rim (two rings), spokes, cross links, hub drum -- local coords about the hub
  const rimAcc = Acc(), rimW = 0.3;
  for (let i = 0; i < NG; i++) {
    const a0 = i / NG * Math.PI * 2, a1 = (i + 1) / NG * Math.PI * 2;
    for (const z of [-RING_Z, RING_Z]) {
      const p0 = [R * Math.cos(a0), R * Math.sin(a0), z], p1 = [R * Math.cos(a1), R * Math.sin(a1), z];
      beam(rimAcc, WHITE, p0, p1, rimW * 1.6);
      beam(rimAcc, 0xd8dcde, [p0[0] * 0.0, p0[1] * 0.0, z * 1.5], p0, 0.12);   // spoke from the hub
    }
    beam(rimAcc, 0xcfd4d6, [R * Math.cos(a0), R * Math.sin(a0), -RING_Z], [R * Math.cos(a0), R * Math.sin(a0), RING_Z], 0.22);
    // half-way truss between the rings (zig-zag)
    const am = (a0 + a1) / 2; beam(rimAcc, 0xcfd4d6, [R * Math.cos(a0), R * Math.sin(a0), -RING_Z], [R * Math.cos(am), R * Math.sin(am), RING_Z], 0.1);
  }
  rimAcc.add(CYL8, new THREE.Matrix4().compose(new THREE.Vector3(0, 0, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2), new THREE.Vector3(3.2, 3.6, 3.2)), 0xb8bdc0);
  const wheelGroup = new THREE.Group(); wheelGroup.name = 'bne_wheel'; wheelGroup.position.set(WP.cx, WP.base, WP.cz); wheelGroup.rotation.y = wheelRot;
  const rot = new THREE.Group(); rot.position.set(0, H, 0); wheelGroup.add(rot);

  // gondolas: enclosed capsule cabins (white/glass tint), hung from the rim, kept upright every frame
  const gg = (() => {
    const A = Acc();
    A.add(CYL6, M4(0, -1.35, 0, 0, 2.5, 2.0, 2.5), 0xf4f6f6);                                    // cabin body
    A.add(CYL6, M4(0, -1.35, 0, 0, 2.54, 0.9, 2.54), 0x6aa0b6);                                   // glazing band
    A.add(new THREE.CylinderGeometry(0.2, 1.25, 0.45, 8), M4(0, -0.12, 0), 0xe0e4e6);             // roof cap
    A.add(CYL4, M4(0, -2.45, 0, 0, 2.2, 0.2, 2.2), 0x8d9396);                                     // floor
    A.add(BOX, M4(0, 0.45, 0, 0, 0.12, 0.7, 0.12), 0x9aa2a4);                                      // hanger
    return A.geo();
  })();
  const gmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 });
  const gond = new THREE.InstancedMesh(gg, gmat, NG); gond.name = 'wheel_gondolas'; gond.frustumCulled = false; gond.castShadow = true; gond.receiveShadow = true;
  const gcol = [0xffffff, 0xf3e9ef, 0xe8f2ff]; for (let i = 0; i < NG; i++) gond.setColorAt(i, colOf(gcol[i % 3]));
  wheelGroup.add(gond);
  let wheelAng = rnd() * 6.28; const WSPEED = Math.PI * 2 / 720;   // one turn in 12 min
  const gm = new THREE.Matrix4();
  const setGond = () => {
    for (let i = 0; i < NG; i++) { const a = wheelAng + i / NG * Math.PI * 2; gm.makeTranslation(R * Math.cos(a), H + R * Math.sin(a), 0); gond.setMatrixAt(i, gm); }
    gond.instanceMatrix.needsUpdate = true; rot.rotation.z = wheelAng;
  };
  setGond();

  // =============================================================================================================================
  // THE NEPALESE PEACE PAGODA (OSM 23731495) + the two side pavilions, wrapped round the generic 9 m box that buildings.js draws
  // =============================================================================================================================
  const pagodaOf = (ring, topAbs, scale, hex, withTop = true) => {
    // frame from the ring: centre, axis u along the first edge, half sizes
    const c = ring.reduce((s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length], [0, 0]);
    let ex = ring[1][0] - ring[0][0], ez = ring[1][1] - ring[0][1]; const el = Math.hypot(ex, ez) || 1; ex /= el; ez /= el;
    const nx = -ez, nz = ex; let hu = 0, hv = 0;
    for (const p of ring) { hu = Math.max(hu, Math.abs((p[0] - c[0]) * ex + (p[1] - c[1]) * ez)); hv = Math.max(hv, Math.abs((p[0] - c[0]) * nx + (p[1] - c[1]) * nz)); }
    const gy = ring.reduce((m, p) => Math.max(m, Ty(p[0], p[1])), Ty(c[0], c[1]));
    const P = (a, b, y) => [c[0] + ex * a + nx * b, y, c[1] + ez * a + nz * b];
    const w = Math.max(hu, hv) + 0.35 * scale, yBase = gy - 0.5, yCore = withTop ? Math.max(topAbs + 0.3, gy + 9.4 * scale) : gy + 9.4 * scale;   // (the little pavilions keep their own 4 m height, not the OSM box's)
    const core = [c[0], (yBase + yCore) / 2, c[1]];
    // plinth + dark timber core walls with a lighter band at each tier
    const wall = (y0, y1, ww, col) => {
      const q = [[-ww, -ww], [ww, -ww], [ww, ww], [-ww, ww]];
      for (let k = 0; k < 4; k++) { const A = q[k], B = q[(k + 1) % 4]; S.quad(P(A[0], A[1], y0), P(B[0], B[1], y0), P(B[0], B[1], y1), P(A[0], A[1], y1), col, false, core); }
    };
    wall(yBase, gy + 0.45, w + 0.5, 0x8a867c);                                    // stone plinth
    wall(gy + 0.45, yCore, w, hex);
    // carved struts: gold brackets under each eave, at the corners and mid-sides
    const roof = (yEave, hwE, yTop, hwT, col, strut) => {
      const q = (h, y) => [[-h, -h], [h, -h], [h, h], [-h, h]].map((s) => P(s[0], s[1], y));
      const E = q(hwE, yEave), T = q(hwT, yTop), rf = [c[0], yTop + 1, c[1]];
      for (let k = 0; k < 4; k++) {
        const k2 = (k + 1) % 4; S.quad(E[k], E[k2], T[k2], T[k], col, false, [c[0], yEave - 3, c[1]]);
        // upturned eave corner + fascia board
        const ek = E[k]; const mid = [(E[k][0] + E[k2][0]) / 2, yEave - 0.25, (E[k][2] + E[k2][2]) / 2];
        S.tri([E[k][0], yEave, E[k][2]], [E[k2][0], yEave, E[k2][2]], [E[k2][0], yEave - 0.35, E[k2][2]], DARK, false, [c[0], yEave + 5, c[1]]); void ek; void mid; void rf;
        S.tri([E[k][0], yEave, E[k][2]], [E[k2][0], yEave - 0.35, E[k2][2]], [E[k][0], yEave - 0.35, E[k][2]], DARK, false, [c[0], yEave + 5, c[1]]);
        if (strut) for (const f of [0.18, 0.5, 0.82]) { const px = E[k][0] + (E[k2][0] - E[k][0]) * f, pz = E[k][2] + (E[k2][2] - E[k][2]) * f, inx = (c[0] - px), inz = (c[1] - pz), il = Math.hypot(inx, inz) || 1; beam(S, GOLD, [px, yEave - 0.15, pz], [px + inx / il * (hwE - w) * 0.95, yEave - 1.0 * scale, pz + inz / il * (hwE - w) * 0.95], 0.13 * scale); }
      }
      // underside soffit
      S.quad(E[0], E[3], E[2], E[1], DARK, false, [c[0], yEave + 3, c[1]]);
    };
    const tier = (yEave, drop, hwE, col) => roof(yEave, hwE, yEave + drop, w + 0.05, col, true);
    const TILE = 0x4a3a34;
    tier(gy + 4.0 * scale, 2.6 * scale, w + 3.4 * scale, TILE);
    tier(gy + 7.0 * scale, 2.3 * scale, w + 2.8 * scale, TILE);
    if (withTop) {
      roof(yCore, w + 2.3 * scale, yCore + 4.2 * scale, 0.5 * scale, TILE, true);
      cyl(S, GOLD, c[0], yCore + 4.0 * scale, c[1], 0.17 * scale, 1.3 * scale, CYL6);
      S.add(new THREE.OctahedronGeometry(0.38 * scale, 0), M4(c[0], yCore + 5.4 * scale, c[1]), GOLD);
      // carved door + 'om' lintel, small windows
      const d = P(0, w + 0.03, 0); void d;
      const dp = (a, y) => P(a, w + 0.04, y)[0] * 0;
      void dp;
      S.quad(P(-0.9, w + 0.04, gy + 0.45), P(0.9, w + 0.04, gy + 0.45), P(0.9, w + 0.04, gy + 2.7), P(-0.9, w + 0.04, gy + 2.7), 0x1f1510, false, core);
      S.quad(P(-1.2, w + 0.05, gy + 2.7), P(1.2, w + 0.05, gy + 2.7), P(1.2, w + 0.05, gy + 3.1), P(-1.2, w + 0.05, gy + 3.1), GOLD, false, core);
      for (const a of [-3.3, 3.3]) S.quad(P(a - 0.6, w + 0.04, gy + 5.3), P(a + 0.6, w + 0.04, gy + 5.3), P(a + 0.6, w + 0.04, gy + 6.5), P(a - 0.6, w + 0.04, gy + 6.5), 0x2a1c14, false, core);
    }
    return { c, ex, ez, nx, nz, w, gy, yCore };
  };
  let pagodaInfo = null;
  {
    const get = (id) => L.map.buildings.find((b) => b.id === id);
    const main = get(23731495);
    if (main) {
      pagodaInfo = pagodaOf(main.ring, main.top, 1, TIMBER);
      stats.pagoda = 1;
      for (const id of [1460165987, 1460165999]) { const b = get(id); if (b) { pagodaOf(b.ring, b.top, 0.42, 0x6a4a30, false); stats.pagoda++; } }
      // the Peace Bell stupa: a small white dome on a plinth beside the pagoda
      const { c, ex, ez, nx, nz, w, gy } = pagodaInfo;
      for (const [a, b] of [[w + 6, 2], [w + 6, -4], [-w - 6, 0], [0, w + 7], [0, -w - 7]]) {
        const x = c[0] + ex * a + nx * b, z = c[1] + ez * a + nz * b;
        if (!free(x, z, 3) || surf(x, z) === 'sidewalk') continue;
        const y = Ty(x, z);
        cyl(S, 0xb4aea0, x, y - 0.2, z, 1.6, 0.7, CYL8); S.add(new THREE.SphereGeometry(1.15, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), M4(x, y + 0.5, z), 0xf1eee6);
        cyl(S, GOLD, x, y + 1.6, z, 0.25, 1.3, CYL6); addC(x, z, 1.6, 3, 'prop', y); break;
      }
    }
  }

  // =============================================================================================================================
  // THE GRAND ARBOUR: steel ribs every ~3.9 m along the OSM footway, sheared so they lean and twist, under magenta bougainvillea
  // =============================================================================================================================

  // bougainvillea sprig cards: a crossed pair of quads (4 tris), alpha-tested canvas texture of small bracts / leaves, no sorting.
  // Normals point up so the cards shade like a soft mass and never go black from below.
  const sprigTex = {};
  function sprigMat(mag) {
    const key = mag ? 'm' : 'l';
    if (sprigTex[key]) return sprigTex[key];
    let map = null;
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
      let sd = mag ? 7 : 19; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
      const dot = (x, y, rad, col, ell) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rad, rad * ell, r() * 6.28, 0, 6.28); g.fill(); };
      const MG = ['#b0206c', '#c9308a', '#d9459c', '#9a1860', '#e05aa8'], GR = ['#3d6b2c', '#2f5a24', '#4f7f33', '#25461d', '#5d8c3a'];
      // twigs
      g.strokeStyle = '#3a2a1c'; g.lineWidth = 2; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(64 + (r() - 0.5) * 60, 128); g.quadraticCurveTo(64, 64, r() * 128, r() * 70); g.stroke(); }
      for (let i = 0; i < (mag ? 40 : 34); i++) dot(8 + r() * 112, 8 + r() * 112, 4 + r() * 4, GR[Math.floor(r() * GR.length)], 0.55);
      if (mag) for (let i = 0; i < 70; i++) { const x = 8 + r() * 112, y = 8 + r() * 112, col = MG[Math.floor(r() * MG.length)]; dot(x, y, 5 + r() * 4, col, 0.75); if (r() < 0.3) dot(x, y, 1.6, '#f3e6a0', 1); }
      else for (let i = 0; i < 28; i++) dot(8 + r() * 112, 8 + r() * 112, 5 + r() * 3, GR[Math.floor(r() * GR.length)], 0.5);
      if (!mag) for (let i = 0; i < 8; i++) dot(8 + r() * 112, 8 + r() * 112, 4 + r() * 3, MG[Math.floor(r() * MG.length)], 0.75);
      // pixel alpha: make the canvas hard-edged for alphaTest
      const id = g.getImageData(0, 0, 128, 128), d = id.data; for (let i = 3; i < d.length; i += 4) d[i] = d[i] > 110 ? 255 : 0; g.putImageData(id, 0, 0);
      map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    }
    const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.85, metalness: 0, side: THREE.DoubleSide, color: map ? 0xffffff : (mag ? 0xc2237c : 0x35592a) });
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'); };
    return (sprigTex[key] = m);
  }
  let sprigG = null;
  function sprigGeo() {
    if (sprigG) return sprigG;
    const pos = [], uv = [], nor = [], idx = [];
    const quad = (ax) => { const b = pos.length / 3, h = 0.5; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const a = (u - 0.5) * 2 * h, y = v * 2 * h - h; pos.push(ax ? a : 0, y, ax ? 0 : a); uv.push(u, v); nor.push(0, 1, 0); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    quad(true); quad(false);
    sprigG = new THREE.BufferGeometry(); sprigG.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sprigG.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); sprigG.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); sprigG.setIndex(idx);
    return sprigG;
  }
  const arbPath = L.map.paths.find((p) => p.id === 23034579);
  let nArb = 0, arbMesh = null, arbClumps = null;
  const arbPts = [];
  if (arbPath) {
    // resample the footway every 3.9 m (inside the modelled area)
    const pts = arbPath.pts, STEP = 3.9; let carry = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], l = Math.hypot(x1 - x0, z1 - z0); if (l < 1e-3) continue;
      const tx = (x1 - x0) / l, tz = (z1 - z0) / l;
      for (let s = carry; s < l; s += STEP) { arbPts.push({ x: x0 + tx * s, z: z0 + tz * s, tx, tz }); carry = s + STEP - l; }
    }
    const W = 2.3, HH = 5.4, N = 6;
    const profile = (k, ww, hh) => { const a = Math.PI * k / N; return [-Math.cos(a) * ww, Math.sin(a) * hh]; };
    const A = Acc(), rt = 0.17, rl = 0.16;
    // steel rib (a flat section, thin along the walk, deeper across): legs sunk 1 m
    for (let k = 0; k < N; k++) {
      const p0 = profile(k, W, HH), p1 = profile(k + 1, W, HH), pi0 = profile(k, W - 0.28, HH - 0.1), pi1 = profile(k + 1, W - 0.28, HH - 0.1);
      const v = (p, z) => [p[0], p[1], z];
      A.quad(v(p0, -rl), v(p1, -rl), v(pi1, -rl), v(pi0, -rl), 0x3b403a);
      A.quad(v(p0, rl), v(pi0, rl), v(pi1, rl), v(p1, rl), 0x3b403a);
      A.quad(v(p0, -rl), v(p0, rl), v(p1, rl), v(p1, -rl), 0x464b43);
      A.quad(v(pi0, -rl), v(pi1, -rl), v(pi1, rl), v(pi0, rl), 0x2a2e29);
    }
    for (const sg of [-1, 1]) { const x = sg * W, xi = sg * (W - 0.28); A.quad([x, -1.0, -rl], [xi, -1.0, -rl], [xi, 0, -rl], [x, 0, -rl], 0x3b403a); A.quad([x, -1.0, rl], [x, 0, rl], [xi, 0, rl], [xi, -1.0, rl], 0x3b403a); A.quad([x, -1.0, -rl], [x, 0, -rl], [x, 0, rl], [x, -1.0, rl], 0x464b43); A.quad([xi, -1.0, -rl], [xi, -1.0, rl], [xi, 0, rl], [xi, 0, -rl], 0x2a2e29); }
    arbMesh = A.geo();
    stats.arbourTrisEach = Math.round(arbMesh.attributes.position.count / 3);
    const inst = [], cols = [], clumpM = [], clumpC = [], leafM = [], leafC = [];
    const MAG = [0xffffff, 0xf2d6ea, 0xffe3f2, 0xd9a9c8], GRN = [0xffffff, 0xd8e8c4, 0xb9d19a, 0xeaf2d6];   // tints on the sprig textures
    const cq = new THREE.Quaternion(), ce = new THREE.Euler(), cp = new THREE.Vector3(), cs = new THREE.Vector3();
    const bm = new THREE.Matrix4(), sh = new THREE.Matrix4(), basis = new THREE.Matrix4(), X = new THREE.Vector3(), Z = new THREE.Vector3();
    for (let i = 0; i < arbPts.length; i++) {
      const p = arbPts[i]; if (p.z > ZMAX - 3) continue;
      const xl = p.x - p.tz * W, zl = p.z + p.tx * W, xr = p.x + p.tz * W, zr = p.z - p.tx * W;
      if (surf(p.x, p.z) === 'road' || surf(xl, zl) === 'road' || surf(xr, zr) === 'road' || bldAt(xl, zl) || bldAt(xr, zr) || wetAt(p.x, p.z)) continue;
      const y = Math.min(Ty(p.x, p.z), Ty(xl, zl), Ty(xr, zr));
      X.set(p.tz, 0, -p.tx); Z.set(p.tx, 0, p.tz);
      basis.makeBasis(X, UP, Z).setPosition(p.x, y, p.z);
      const k = 0.26 * Math.sin(i * 0.37) + 0.1 * Math.sin(i * 0.11 + 1), hs = 0.9 + 0.25 * (0.5 + 0.5 * Math.sin(i * 0.23 + 2));
      sh.set(1, k, 0, 0,  0, hs, 0, 0,  0, 0, 1, 0,  0, 0, 0, 1);
      bm.multiplyMatrices(basis, sh); inst.push(bm.clone()); cols.push(i);
      // columns: both legs stand on the ground (the legs lean with the shear only above the ground)
      // bougainvillea: broken masses of small clumps (0.4-0.9 m) of magenta flowers and green leaves clinging to the upper rib, sky gaps between
      {
        const patch = 0.5 + 0.5 * Math.sin(i * 0.9 + 1.3) * Math.sin(i * 0.31);   // coherent thin/thick stretches along the walk
        const nS = Math.round(3 + 6.6 * patch * (0.5 + rnd()));
        for (let c = 0; c < nS; c++) {
          const a0 = Math.PI * (0.5 + (rnd() - 0.5) * (rnd() < 0.3 ? 1.4 : 0.6)), z0 = (rnd() + rnd() + rnd() - 1.5) * 1.2, nb = 6 + Math.floor(rnd() * 4);
          const mag = rnd() < 0.2 + 0.55 * Math.sin(Math.min(Math.PI * 0.86, Math.max(Math.PI * 0.14, a0)));   // flowers over the top, leaves lower down
          for (let q = 0; q < nb; q++) {
            const ta = Math.min(Math.PI * 0.86, Math.max(Math.PI * 0.14, a0 + (rnd() - 0.5) * 0.28)), off = 0.02 + rnd() * 0.3, z = z0 + (rnd() - 0.5) * 1.0;
            cp.set(-Math.cos(ta) * (W + off), Math.sin(ta) * (HH + off * 0.6), z).applyMatrix4(bm);
            const sz = 0.55 + rnd() * 0.5, hang = rnd() < 0.14;
            if (hang) cp.y -= 0.5 + rnd() * 0.9;   // trailing sprigs hanging below the rib
            cq.setFromEuler(ce.set((rnd() - 0.5) * (hang ? 0.5 : 2.2), rnd() * 6.28, (rnd() - 0.5) * (hang ? 0.5 : 2.2))); cs.set(sz, sz * (hang ? 1.5 : 1), sz);
            const isMag = hang ? rnd() < 0.5 : (mag ? rnd() < 0.72 : rnd() < 0.12), pal = isMag ? MAG : GRN;
            (isMag ? clumpM : leafM).push(new THREE.Matrix4().compose(cp.clone(), cq.clone(), cs.clone()));
            (isMag ? clumpC : leafC).push(colOf(pal[Math.floor(rnd() * pal.length)]));
          }
        }
      }
      for (const sg of [-1, 1]) { addC(p.x + sg * X.x * W, p.z + sg * X.z * W, 0.2, 2.6, 'pole', Ty(p.x + sg * X.x * W, p.z + sg * X.z * W)); stats.columns++; }
    }
    nArb = inst.length; stats.ribs = nArb;
    if (nArb) {
      const amat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05, side: THREE.DoubleSide });
      const im = new THREE.InstancedMesh(arbMesh, amat, nArb); inst.forEach((m, i) => im.setMatrixAt(i, m));
      im.name = 'arbour'; im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); im.instanceMatrix.needsUpdate = true;
      arbMesh = im;
      arbClumps = [];
      for (const [isMag, ms, cs2] of [[true, clumpM, clumpC], [false, leafM, leafC]]) {
        if (!ms.length) continue;
        const ci = new THREE.InstancedMesh(sprigGeo(), sprigMat(isMag), ms.length); ms.forEach((m, i) => { ci.setMatrixAt(i, m); ci.setColorAt(i, cs2[i]); });
        ci.instanceColor.needsUpdate = true; ci.name = isMag ? 'arbour_blossom' : 'arbour_leaves'; ci.castShadow = true; ci.receiveShadow = true; ci.computeBoundingSphere();
        arbClumps.push(ci); stats.clumps = (stats.clumps || 0) + ms.length;
      }
    } else arbMesh = null;
  }

  // =============================================================================================================================
  // CLEM JONES PROMENADE railing: steel posts + top rail on the river side of the cycleway (inside the modelled area)
  // =============================================================================================================================
  {
    const cw = L.map.paths.find((p) => p.id === 16186454) || L.map.elevatedPaths.find((p) => p.id === 16186454);
    const existing = L.map.walls.filter((w) => w.pts && w.pts.some((p) => p[0] > X0 && p[0] < X1 && p[1] > Z0 && p[1] < Z1) && /rail|fence|metal/.test(w.kind + (w.sub || '') + (w.material || '')));
    const nearOld = (x, z) => existing.some((w) => w.pts.some((p) => Math.hypot(p[0] - x, p[1] - z) < 4));
    if (cw) {
      const pts = cw.pts, OFF = 2.3, STEP = 3.0; let carry = 0, prev = null;
      const RC = 0x8b9396;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], l = Math.hypot(x1 - x0, z1 - z0); if (l < 1e-3) continue;
        const tx = (x1 - x0) / l, tz = (z1 - z0) / l, nx = tz, nz = -tx;   // river side: east / north of a NW->SE walk
        for (let s = carry; s < l; s += STEP) {
          const x = x0 + tx * s + nx * OFF, z = z0 + tz * s + nz * OFF; carry = s + STEP - l;
          if (z > ZMAX - 6 || z < Z0 + 20) { prev = null; continue; }
          if (surf(x, z) === 'road' || bldAt(x, z, 1) || wetAt(x, z, 1) || nearOld(x, z)) { prev = null; continue; }
          const y = Ty(x, z), dy = y - Ty(x0 + tx * s, z0 + tz * s);
          if (Math.abs(dy) > 3) { prev = null; continue; }
          cyl(S, RC, x, y - 0.1, z, 0.04, 1.15, CYL4);
          if (prev && Math.hypot(x - prev.x, z - prev.z) < STEP * 1.6) {
            beam(S, RC, [prev.x, prev.y + 1.08, prev.z], [x, y + 1.08, z], 0.07); beam(S, RC, [prev.x, prev.y + 0.55, prev.z], [x, y + 0.55, z], 0.035);
          }
          prev = { x, y, z }; stats.rails++;
        }
      }
    }
  }

  // =============================================================================================================================
  // STREETS BEACH (past the map data: invented layout, an unreachable backdrop): lagoon, sand, rock + kerb edge, boardwalk, lifeguard tower
  // =============================================================================================================================
  let waterGeo = null;
  const arbNear = (x, z, d) => arbPts.some((p) => Math.hypot(p.x - x, p.z - z) < d) || (arbPath && arbPath.pts.some((p, i) => i && Math.hypot((p[0] + arbPath.pts[i - 1][0]) / 2 - x, (p[1] + arbPath.pts[i - 1][1]) / 2 - z) < d));
  {
    const C = [246, 1645], A = 25, B = 12.5, ang = 1.45, ca = Math.cos(ang), sa = Math.sin(ang);
    const lag = []; for (let k = 0; k < 40; k++) { const t = k / 40 * Math.PI * 2, r = 1 + 0.1 * Math.sin(t * 3 + 1) + 0.06 * Math.cos(t * 2); const px = Math.cos(t) * A * r, pz = Math.sin(t) * B * r; lag.push([C[0] + ca * px - sa * pz, C[1] + sa * px + ca * pz]); }
    const onLag = (x, z, pad = 0) => inRing(lag, x, z) || (pad > 0 && lag.some((p) => Math.hypot(p[0] - x, p[1] - z) < pad));
    // the Arbour's far path and the OSM sand strip stay as they are; flat pool level a little above the highest bank
    const top = lag.reduce((m, p) => Math.max(m, Ty(p[0], p[1])), -1e9) + 0.4, bot = lag.reduce((m, p) => Math.min(m, Ty(p[0], p[1])), 1e9);
    const wy = top - 0.18;
    // water (a fan) + the pool floor (pale sand, just under it)
    const wp2 = [], wn = [], cx = lag.reduce((s, p) => s + p[0], 0) / lag.length, cz = lag.reduce((s, p) => s + p[1], 0) / lag.length;
    for (let k = 0; k < lag.length; k++) { const a = lag[k], b = lag[(k + 1) % lag.length]; wp2.push(cx, wy, cz, b[0], wy, b[1], a[0], wy, a[1]); for (let q = 0; q < 3; q++) wn.push(0, 1, 0); }
    waterGeo = new THREE.BufferGeometry(); waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(wp2, 3)); waterGeo.setAttribute('normal', new THREE.Float32BufferAttribute(wn, 3)); waterGeo.computeBoundingSphere();
    // concrete kerb wall round the lagoon, from below the ground up to the pool level, with rock blocks on the outside
    for (let k = 0; k < lag.length; k++) {
      const a = lag[k], b = lag[(k + 1) % lag.length], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ry = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
      box(S, 0xb4b0a4, mx, bot - 0.8, mz, l + 0.1, top - bot + 1.0, 0.8, ry);
      if (k % 2 === 0) for (let q = 0; q < 2; q++) { const ox = (rnd() - 0.5) * 1.6, oz = (rnd() - 0.5) * 1.6, sc = 0.7 + rnd() * 0.8; if (onLag(mx + ox * 2, mz + oz * 2)) continue; S.add(new THREE.IcosahedronGeometry(1, 0), M4(mx + ox * 2, Math.max(Ty(mx + ox * 2, mz + oz * 2), top - 0.6) + 0.1, mz + oz * 2, rnd() * 6, sc * 1.5, sc * 0.85, sc), q ? 0x77726a : 0x66625c); }
    }
    // pool floor + the sand skirt on the land side, draped on the terrain (skipped under paths / roads / buildings)
    for (let k = 0; k < lag.length; k++) { const a = lag[k], b = lag[(k + 1) % lag.length]; S.tri([cx, wy - 0.5, cz], [a[0], wy - 0.5, a[1]], [b[0], wy - 0.5, b[1]], 0xd8c8a0, true); }
    const sandOK = (x, z) => z < 1750 && !onLag(x, z, 0) && onLag(x, z, 1) === false && Math.hypot(x - C[0], z - C[1]) < 40 && !arbNear(x, z, 7) && !bldAt(x, z, 2) && !wetAt(x, z) && !['road', 'sidewalk'].includes(surf(x, z)) && (() => { const dx = x - C[0], dz = z - C[1], u = (ca * dx + sa * dz) / A, v = (-sa * dx + ca * dz) / B; return u * u + v * v < 3.0; })();
    drapeCells(0xe6d2a0, C[0] - 45, C[0] + 45, C[1] - 45, C[1] + 45, 3, 0.07, sandOK);
    // timber boardwalk along the lagoon's west edge, with palms behind it
    for (let k = 0; k < 9; k++) {
      const t = Math.PI * (0.62 + k * 0.095), px = Math.cos(t) * (A + 4.5), pz = Math.sin(t) * (B + 4.5), x = C[0] + ca * px - sa * pz, z = C[1] + sa * px + ca * pz;
      if (onLag(x, z, 1) || surf(x, z) === 'road' || bldAt(x, z, 2)) continue;
      const tl = [-A * Math.sin(t), B * Math.cos(t)], wx = ca * tl[0] - sa * tl[1], wz = sa * tl[0] + ca * tl[1];
      box(S, 0x8a6a46, x, Ty(x, z) + 0.05, z, 5.2, 0.2, 2.6, Math.atan2(-wz, wx));
    }
    // lifeguard tower: timber stilts, a red cabin, a white roof and a flag, on the sand east of the lagoon
    for (const [lx, lz] of [[C[0] + 18, C[1] - 4], [C[0] + 20, C[1] + 8], [C[0] + 16, C[1] + 14]]) {
      if (!free(lx, lz, 3, 1800) || onLag(lx, lz, 3)) continue;
      const y = Ty(lx, lz);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) beam(S, 0x6a4e32, [lx + a * 1.1, y - 0.1, lz + b * 1.1], [lx + a * 0.9, y + 2.4, lz + b * 0.9], 0.18);
      box(S, 0x7a5c3c, lx, y + 2.4, lz, 2.6, 0.15, 2.6); box(S, 0xd8342c, lx, y + 2.55, lz, 2.2, 1.7, 2.2); box(S, 0xf2f2ee, lx, y + 3.2, lz, 2.25, 0.35, 2.25);
      box(S, 0xf2f2ee, lx, y + 4.25, lz, 3.0, 0.14, 3.0); beam(S, 0xcfcfca, [lx + 1.3, y + 4.3, lz + 1.3], [lx + 1.3, y + 6.6, lz + 1.3], 0.07);
      S.quad([lx + 1.3, y + 6.5, lz + 1.3], [lx + 2.4, y + 6.3, lz + 1.3], [lx + 2.4, y + 5.8, lz + 1.3], [lx + 1.3, y + 6.0, lz + 1.3], 0xf0c838);
      G.collision.addBox({ minX: lx - 1.3, maxX: lx + 1.3, minZ: lz - 1.3, maxZ: lz + 1.3, y0: y - 1, y1: y + 4.6, tag: 'prop' }); stats.colliders++; stats.beach++;
      break;
    }
    stats.beach += 1; stats.lagoon = { cx: C[0], cz: C[1], level: +wy.toFixed(2), area: Math.round(Math.PI * A * B) };
    // palms ring: east of the lagoon on the sand, west beyond the boardwalk
    G.__sbPalms = [];
    for (let k = 0, g = 0; k < 12 && g < 120; g++) { const t = rnd() * 6.28, d = 1.2 + rnd() * 0.5, px = Math.cos(t) * A * d, pz = Math.sin(t) * B * d, x = C[0] + ca * px - sa * pz, z = C[1] + sa * px + ca * pz; if (onLag(x, z, 3) || !free(x, z, 3, 1800) || arbNear(x, z, 4)) continue; G.__sbPalms.push([x, z]); k++; }
  }

  // ---- palms (trunk in the structure mesh, fronds instanced) ----
  const palmL = [], palmC = [];
  const addPalm = (x, z) => { const y = Ty(x, z), h = 7 + rnd() * 4.5; cyl(S, 0x7a6c58, x, y - 0.1, z, 0.22, h, CYL6); palmL.push(M4(x, y + h, z, rnd() * 6, 1, 1, 1)); palmC.push(colOf(rnd() < 0.5 ? 0x3a6a2c : 0x4a7a34)); addC(x, z, 0.28, h, 'tree', y); stats.palms++; };
  for (const [x, z] of G.__sbPalms || []) addPalm(x, z); delete G.__sbPalms;
  // a row of palms along the river side of the Piazza / promenade and round the Wheel
  for (let k = 0, g = 0; k < 14 && g < 200; g++) { const x = -20 + rnd() * 160, z = 1280 + rnd() * 300; if (!free(x, z, 3) || surf(x, z) !== 'grass') continue; if (bldAt(x, z, 6)) continue; if (arbPts.some((p) => Math.hypot(p.x - x, p.z - z) < 6)) continue; addPalm(x, z); k++; }

  // ---- big figs via G.bneTrees (xz scale 2.6-3.6): Rainforest Green, the Wheel's lawn, the Pagoda's yard ----
  const TV0 = G.bneTrees, TV = TV0 && TV0.variants.length > 1 ? TV0 : null, figL = [];
  const nearTree = [];
  for (const t of L.map.trees) if (t[0] > X0 && t[0] < X1 && t[1] > Z0 && t[1] < Z1) nearTree.push(t);
  if (TV) {
    const spots = [];
    for (let g = 0; g < 700 && spots.length < 3; g++) {
      const x = -30 + rnd() * 190, z = 1310 + rnd() * 270;
      if (!free(x, z, 6) || surf(x, z) !== 'grass' || bldAt(x, z, 8)) continue;
      if (arbPts.some((p) => Math.hypot(p.x - x, p.z - z) < 8)) continue;
      if (spots.some((q) => Math.hypot(q[0] - x, q[1] - z) < 14) || nearTree.some((t) => Math.hypot(t[0] - x, t[1] - z) < 7)) continue;
      if (Math.hypot(x - WP.cx, z - WP.cz) < 24) continue;
      if (pagodaInfo && Math.hypot(x - pagodaInfo.c[0], z - pagodaInfo.c[1]) < 26) continue;
      spots.push([x, z]);
    }
    for (const [x, z] of spots) { const s = 2.6 + rnd() * 1.0, y = Ty(x, z); figL.push(M4(x, y - 0.1, z, rnd() * 6.28, s, s * (0.85 + rnd() * 0.2), s)); addC(x, z, 1.0, 9, 'tree', y); stats.figs++; }
  }

  // ---- assemble ----
  const out = new THREE.Group(); out.name = 'bne_southbank'; group.add(out);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05 });
  stats.by = {};
  const count = (geo, n = 1, tag = 'x') => { const t = (geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3) * n; stats.draws++; stats.tris += t; stats.by[tag] = Math.round((stats.by[tag] || 0) + t); };
  { const g = S.geo(), m = new THREE.Mesh(g, mat); m.name = 'southbank_structure'; m.castShadow = true; m.receiveShadow = true; out.add(m); count(g, 1, 'structure'); }
  if (waterGeo) { const wm = new THREE.MeshPhysicalMaterial({ color: 0x1fb5c4, roughness: 0.05, metalness: 0, clearcoat: 0.4, transparent: true, opacity: 0.88 }); const m = new THREE.Mesh(waterGeo, wm); m.name = 'streets_beach_water'; m.receiveShadow = true; out.add(m); count(waterGeo, 1, 'water'); }
  {
    const g = rimAcc.geo(), m = new THREE.Mesh(g, mat); m.name = 'wheel_rim'; m.castShadow = true; m.receiveShadow = true; rot.add(m); count(g, 1, 'rim');
    out.add(wheelGroup); count(gg, NG, 'gondolas'); wheelGroup.updateMatrixWorld(true);
    // colliders: the feet were added above; the hub area is above head height
  }
  if (arbMesh) { out.add(arbMesh); count(arbMesh.geometry, nArb, 'ribs'); }
  for (const ci of arbClumps || []) { out.add(ci); count(ci.geometry, ci.count, 'clumps'); }
  if (figL.length) {
    const trees = new THREE.Group(); trees.name = 'southbank_figs'; out.add(trees);
    for (const { geo, mat: m } of TV.variants[1]) { const im = new THREE.InstancedMesh(geo, m, figL.length); figL.forEach((mm, i) => im.setMatrixAt(i, mm)); im.castShadow = true; im.receiveShadow = true; im.name = 'southbank_figs'; im.computeBoundingSphere(); trees.add(im); count(geo, figL.length, 'figs'); }
    if (TV.farGeo) {
      const far = new THREE.Group(); far.name = 'southbank_figs_far'; out.add(far);
      const im = new THREE.InstancedMesh(TV.farGeo, TV.foliage.mat, figL.length); figL.forEach((mm, i) => im.setMatrixAt(i, mm)); im.castShadow = true; im.receiveShadow = true; im.name = 'southbank_figs_far'; im.computeBoundingSphere(); far.add(im); stats.draws++;
      G.lod?.splitGroup(trees, () => 'detail', 120); G.lod?.splitGroup(far, () => 'far', 120);
      if (!G.lod?.on) far.visible = false;
      try { followSun(G, far); } catch (e) { /* node test */ }
    }
    try { followSun(G, trees); } catch (e) { /* node test */ }
  }
  if (palmL.length) {
    const P = Acc(), fr = (a, hex) => { const c = [Math.cos(a), Math.sin(a)], t = [-c[1] * 0.45, c[0] * 0.45]; P.tri([0, 0, 0], [c[0] * 1.6 + t[0], 0.45, c[1] * 1.6 + t[1]], [c[0] * 3.3, -1.2, c[1] * 3.3], hex); P.tri([0, 0, 0], [c[0] * 3.3, -1.2, c[1] * 3.3], [c[0] * 1.6 - t[0], 0.45, c[1] * 1.6 - t[1]], hex); };
    for (let i = 0; i < 9; i++) fr(i / 9 * 6.2832, 0xffffff);
    const pg = P.geo(); pg.deleteAttribute('color');
    const im = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), palmL.length);
    palmL.forEach((mm, i) => { im.setMatrixAt(i, mm); im.setColorAt(i, palmC[i]); }); im.instanceColor.needsUpdate = true; im.name = 'southbank_palms'; im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); out.add(im); count(pg, palmL.length, 'palms');
  }
  try { followSun(G, out); } catch (e) { /* (node test: no scene) */ }
  stats.tris = Math.round(stats.tris); stats.ms = Math.round(performance.now() - t0);
  return {
    group: out, stats,
    update(dt) { wheelAng = (wheelAng + WSPEED * Math.min(dt || 0, 0.1)) % (Math.PI * 2); setGond(); },
  };
}
