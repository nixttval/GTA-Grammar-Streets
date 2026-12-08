// Roma Street Parkland detail + the Anzac Square collision (Brisbane only; ?level=city never loads this). Sourced from
// map.json (park / garden / water / theatre polygons, the named paths and bridges) and the L6a research
// (docs/brisbane/landmarks/); the geometry and colours are inferred, no Google 3D tile data is used.
//
//   structure   one merged vertex-coloured mesh: timber decks + rails on the park's bridges (Allee Bridge, Fern Gully Bridge,
//               the lake boardwalks), the lake jetty, the amphitheatre stage and its curved seating edges, a pavilion
//   vegetation  one merged mesh: Weeping Fig Avenue figs, Fern Gully / The Forest rainforest trees and tree ferns, the
//               Pandanus Headland, palms, the boulders (collision circles on the trunks and boulders)
//   beds        InstancedMesh: flower beds (instanceColor) in the Spectacle Garden and Frangipani Lawn
//   rocks       InstancedMesh: rock edging round the lake
//   lamps       InstancedMesh: low bollard lamps along the boardwalks (collision circles)
// Everything stands on terrainY, only on grass / path ground inside the park (never on a road or in the water).
// Anzac Square: collision for the Shrine of Remembrance and the planting added by landmarks/heroes.js (heroes.js is three-free
// and registers no colliders): the terrace and reflecting pools as walls, the 18 columns, palms, pines and bottle trees.
import * as THREE from 'three';
import { followSun } from '../sunshadow.js';
import { SHRINE } from './landmarks/ids.js';
import { ANZAC, anzacPalms } from './landmarks/heroes.js';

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
    // a free triangle list (flat colour)
    tri(a, b, c, hex) { const col3 = colOf(hex), e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0]; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; for (const p of [a, b, c]) { pos.push(...p); nor.push(nx, ny, nz); col.push(col3.r, col3.g, col3.b); } },
    geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; },
    tris: () => pos.length / 9,
  };
}
const BOX = new THREE.BoxGeometry(1, 1, 1), box = (acc, hex, x, y0, z, w, h, d, ry = 0) => acc.add(BOX, M4(x, y0 + h / 2, z, ry, w, h, d), hex);
// tapered prism r0 (base) -> r1 (top): one cached unit frustum per (ratio, sides), scaled
const FR = new Map(), cyl = (acc, hex, x, y0, z, r0, r1, h, n = 6) => { const k = (r1 / r0).toFixed(3) + '|' + n; let g = FR.get(k); if (!g) { g = new THREE.CylinderGeometry(r1 / r0, 1, 1, n); FR.set(k, g); } acc.add(g, M4(x, y0 + h / 2, z, 0, r0, h, r0), hex); };
const ICO = new THREE.IcosahedronGeometry(1, 1);

// ---------------------------------------------------------------------------------------------------------------
// Anzac Square collision (the tholos, its terrace and pools, and the new planting)
function anzacCollision(G, L, stats) {
  const T = L.terrainY, C = SHRINE.c, u = SHRINE.u, v = [-u[1], u[0]], W = (a, b) => [C[0] + u[0] * a + v[0] * b, C[1] + u[1] * a + v[1] * b];
  let gmin = 1e9; for (const [a, b] of [[-11, -8], [11, -8], [11, 11], [-11, 11], [0, 0], [0, 9]]) gmin = Math.min(gmin, T(...W(a, b)));
  const g = T(C[0], C[1]), yp = g + 1.2;
  // an oriented rectangle (u0..u1, v0..v1) as four outward walls
  const rect = (u0, u1, v0, v1, top, tag) => {
    const P = [W(u0, v0), W(u1, v0), W(u1, v1), W(u0, v1)];
    const N = [[-v[0], -v[1]], [u[0], u[1]], [v[0], v[1]], [-u[0], -u[1]]];   // outward of edges 0-1 (v0), 1-2 (u1), 2-3 (v1), 3-0 (u0)
    for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4]; G.collision.addWall({ ax: a[0], az: a[1], bx: b[0], bz: b[1], nx: N[i][0], nz: N[i][1], y0: gmin - 1, y1: top, tag }); stats.shrine++; }
  };
  // the terrace (podium + forecourt + the columns' base) is a solid: the shrine is not enterable (no walkable stair/ramp is modelled)
  rect(-11, 11, -8, 6, yp, 'barrier');
  // the two reflecting pools beside the stair (sandstone kerbs 0.55 m)
  rect(-10, -4.6, 6, 8.8, g + 0.55, 'barrier'); rect(4.6, 10, 6, 8.8, g + 0.55, 'barrier');
  // the 18 Doric columns (ring radius 4.8 about the centre; first column at aSE + half a step) and the eternal flame
  const aSE = Math.atan2(0.755, 0.656), N = 18;
  for (let i = 0; i < N; i++) { const a = aSE + (i + 0.5) * Math.PI * 2 / N; G.collision.addCircle({ x: C[0] + Math.cos(a) * 4.8, z: C[1] + Math.sin(a) * 4.8, r: 0.5, y0: yp, y1: yp + 6, tag: 'prop' }); stats.shrine++; }
  G.collision.addCircle({ x: C[0], z: C[1], r: 0.9, y0: yp, y1: yp + 3, tag: 'prop' }); stats.shrine++;
  // South African War equestrian memorial (heroes.js: pedestal 2.6 x 1.6 m, frame D_NE)
  { const x = 580.7, z = 361.18, gm = T(x, z), ux = 0.755, uz = -0.656, cx = Math.abs(ux), cz = Math.abs(uz), hx = 1.3 * cx + 0.8 * cz, hz = 1.3 * cz + 0.8 * cx;
    G.collision.addBox({ minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz, y0: gm - 1, y1: gm + 5, tag: 'prop' }); stats.shrine++; }
  // the new planting: palm trunks, Bribie pines, bottle trees
  for (const [x, z] of anzacPalms()) { G.collision.addCircle({ x, z, r: 0.3, y0: T(x, z) - 1, y1: T(x, z) + 8, tag: 'tree' }); stats.shrine++; }
  for (const [x, z] of ANZAC.pines) { G.collision.addCircle({ x, z, r: 0.45, y0: T(x, z) - 1, y1: T(x, z) + 17, tag: 'tree' }); stats.shrine++; }
  ANZAC.bottles.forEach(([x, z], i) => { G.collision.addCircle({ x, z, r: 1.45 * [0.9, 1, 1.15][i], y0: T(x, z) - 1, y1: T(x, z) + 9, tag: 'tree' }); stats.shrine++; });
}

// ---------------------------------------------------------------------------------------------------------------
export function buildParkland(G, L, group) {
  const t0 = performance.now(), Ty = L.terrainY, stats = { draws: 0, tris: 0, ms: 0, shrine: 0, bridges: 0, figs: 0, forest: 0, ferns: 0, beds: 0, rocks: 0, lamps: 0, colliders: 0 };
  anzacCollision(G, L, stats);
  const park = L.map.parks.find((p) => p.name === 'Roma Street Parklands');
  if (!park) return { group: null, stats };
  const ring = park.outer, lake = L.map.water.find((w) => w.river === false && w.outer.length > 40 && Math.abs(w.outer[0][0] + 360) < 60 && Math.abs(w.outer[0][1] + 100) < 60);
  const wl = lake ? Math.max(L.waterY, lake.level) : L.waterY;
  const lb = lake ? [Math.min(...lake.outer.map((p) => p[0])), Math.max(...lake.outer.map((p) => p[0])), Math.min(...lake.outer.map((p) => p[1])), Math.max(...lake.outer.map((p) => p[1]))] : null;
  const nearLake = (x, z, d = 0) => lake && x > lb[0] - d - 2 && x < lb[1] + d + 2 && z > lb[2] - d - 2 && z < lb[3] + d + 2 && (inRing(lake.outer, x, z) || (d > 0 && lake.outer.some((p, i) => i % 3 === 0 && Math.hypot(p[0] - x, p[1] - z) < d)));
  const grass = (x, z) => L.surfaceAt(x, z) === 'grass';
  const land = (x, z, r) => inRing(ring, x, z) && !nearLake(x, z, r + 1.5) && grass(x, z) && grass(x + r, z) && grass(x - r, z) && grass(x, z + r) && grass(x, z - r);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.02 });
  const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  const out = new THREE.Group(); out.name = 'bne_parkland'; group.add(out);
  const colliders = []; const addC = (x, z, r, h, tag = 'tree') => { G.collision.addCircle({ x, z, r, y0: Ty(x, z) - 1, y1: Ty(x, z) + h, tag }); stats.colliders++; };
  const rnd = (() => { let s = 0x6a09e667; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
  const S = Acc(), V = Acc();
  const TIMBER = 0x7a5c3c, TIMBER2 = 0x6a4e32, STEEL = 0x8a8f94;

  // ---- boardwalks: a timber deck + rails along the park's bridges (the path surface under them stays the walkable ground) ----
  const lampList = [];
  {
    const decks = L.map.elevatedPaths.filter((e) => e.bridge && e.pts.length >= 2 && e.pts[0][0] > -460 && e.pts[0][0] < -100 && e.pts[0][1] > -360 && e.pts[0][1] < 200 && !e.tunnel && e.pts.some((p) => inRing(ring, p[0], p[1])) && e.pts.every((p) => p[0] > -460 && p[0] < -100));
    const dy = (x, z) => { const t = Ty(x, z); return (nearLake(x, z, 6) ? Math.max(t, wl + 0.18) : t) + 0.1; };
    for (const e of decks) {
      // resample every 4 m
      const pts = []; for (let i = 0; i + 1 < e.pts.length; i++) { const [x0, z0] = e.pts[i], [x1, z1] = e.pts[i + 1], l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / 6)); for (let k = 0; k < n; k++) pts.push([x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n]); }
      pts.push(e.pts[e.pts.length - 1]); const hw = (e.width || 2.4) / 2;
      const N = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [-dz / l, dx / l]; });
      const side = (i, s, w) => [pts[i][0] + N[i][0] * s * w, pts[i][1] + N[i][1] * s * w];
      for (let i = 0; i + 1 < pts.length; i++) {
        const y0 = dy(...pts[i]), y1 = dy(...pts[i + 1]);
        const a = side(i, -1, hw), b = side(i, 1, hw), c = side(i + 1, 1, hw), d = side(i + 1, -1, hw), col = (i & 1) ? TIMBER : TIMBER2;
        S.tri([a[0], y0 + 0.04, a[1]], [d[0], y1 + 0.04, d[1]], [c[0], y1 + 0.04, c[1]], col); S.tri([a[0], y0 + 0.04, a[1]], [c[0], y1 + 0.04, c[1]], [b[0], y0 + 0.04, b[1]], col);
        for (const s of [-1, 1]) {   // top rail ribbon + a paling panel below it (thin quads), a post every 5 m
          const p = side(i, s, hw - 0.05), q = side(i + 1, s, hw - 0.05), ya = y0 + 1.0, yb = y1 + 1.0, ym = 0.25;
          S.tri([p[0], ya, p[1]], [q[0], yb, q[1]], [q[0], yb - 0.1, q[1]], STEEL); S.tri([p[0], ya, p[1]], [q[0], yb - 0.1, q[1]], [p[0], ya - 0.1, p[1]], STEEL);
          S.tri([p[0], ya - 0.1, p[1]], [q[0], yb - 0.1, q[1]], [q[0], y1 + ym, q[1]], 0xe4e0d4); S.tri([p[0], ya - 0.1, p[1]], [q[0], y1 + ym, q[1]], [p[0], y0 + ym, p[1]], 0xe4e0d4);
          S.tri([p[0], ya - 0.1, p[1]], [q[0], y1 + ym, q[1]], [q[0], yb - 0.1, q[1]], 0xcfcabc); S.tri([p[0], ya - 0.1, p[1]], [p[0], y0 + ym, p[1]], [q[0], y1 + ym, q[1]], 0xcfcabc);
          cyl(S, 0x5c4630, p[0], y0, p[1], 0.06, 0.05, 1.0, 4);
        }
        if (i % 3 === 1) { const q = side(i, (i / 5 | 0) & 1 ? 1 : -1, hw + 0.45); if (land(q[0], q[1], 0.2) || nearLake(q[0], q[1], 8)) lampList.push([q[0], dy(q[0], q[1]) - 0.1, q[1]]); }
      }
      stats.bridges++;
    }
  }

  // ---- the lake: a timber jetty into the water at the foot of the planted bank, rock edging, a boulder headland ----
  const rockList = [];
  if (lake) {
    const o = lake.outer;
    for (let i = 0; i < o.length; i++) {
      const a = o[i], b = o[(i + 1) % o.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let s = 0; s < l; s += 5.5) {
        const x = a[0] + (b[0] - a[0]) * s / l + (rnd() - 0.5) * 0.8, z = a[1] + (b[1] - a[1]) * s / l + (rnd() - 0.5) * 0.8;
        if (rnd() < 0.3) continue;
        const sc = 0.4 + rnd() * 0.45; rockList.push(M4(x, Math.max(wl, Ty(x, z)) - 0.08, z, rnd() * 6.28, sc * 1.5, sc * 0.8, sc * 1.1)); stats.rocks++;
      }
    }
    // the jetty: from the south bank vertex nearest (-312,-52) heading into the lake
    let jb = o[0], jd = 1e9; for (const p of o) { const d = Math.hypot(p[0] + 312, p[1] + 52); if (d < jd) { jd = d; jb = p; } }
    const cx = lake.outer.reduce((s, p) => s + p[0], 0) / o.length, cz = lake.outer.reduce((s, p) => s + p[1], 0) / o.length;
    let dx = cx - jb[0], dz = cz - jb[1]; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const ang = Math.atan2(-dz, dx), jx = jb[0] + dx * 3, jz = jb[1] + dz * 3, jy = wl + 0.35;
    box(S, TIMBER, jx, jy - 0.12, jz, 7, 0.14, 2.2, ang);
    for (const [u, w] of [[-3.2, -0.95], [-3.2, 0.95], [0, -0.95], [0, 0.95], [3.2, -0.95], [3.2, 0.95]]) { const px = jx + dx * u - dz * w, pz = jz + dz * u + dx * w; box(S, 0x4e3b28, px, wl - 1.2, pz, 0.14, 1.9, 0.14); }
    for (const w of [-1, 1]) box(S, STEEL, jx - dz * w * 1.05, jy + 0.55, jz + dx * w * 1.05, 7, 0.06, 0.06, ang);
  }

  // ---- amphitheatre: a stage (collision box) on the NW edge and curved seating edges stepping up the bowl ----
  {
    const amph = L.map.places.find((p) => p.kind === 'theatre' && /Amphitheatre/.test(p.name || '')) || null;
    if (amph) {
      const o = amph.outer, cx = o.reduce((s, p) => s + p[0], 0) / o.length, cz = o.reduce((s, p) => s + p[1], 0) / o.length;
      const sx = -108.5, sz = -70, ax = cx - sx, az = cz - sz, al = Math.hypot(ax, az), ux = ax / al, uz = az / al, ang = Math.atan2(-uz, ux);   // bowl axis, stage -> bowl
      const gy = Ty(sx, sz);
      // stage: 10 x 7 m platform 0.9 m up, a back wall and a sail roof on four masts
      box(S, 0x8c8780, sx, gy - 0.5, sz, 7.5, 1.4, 11, ang); box(S, TIMBER2, sx, gy + 0.9, sz, 7.2, 0.08, 10.7, ang);
      const hx = Math.abs(ux) * 3.75 + Math.abs(uz) * 5.5, hz = Math.abs(uz) * 3.75 + Math.abs(ux) * 5.5;
      G.collision.addBox({ minX: sx - hx, maxX: sx + hx, minZ: sz - hz, maxZ: sz + hz, y0: gy - 1, y1: gy + 1, tag: 'prop' }); stats.colliders++;
      for (const [u, w] of [[-3.4, -5], [-3.4, 5], [3.2, -5], [3.2, 5]]) { const px = sx + ux * u - uz * w, pz = sz + uz * u + ux * w; cyl(S, STEEL, px, gy + 0.9, pz, 0.12, 0.1, 5.2, 6); addC(px, pz, 0.15, 5, 'pole'); }
      const sail = (u, w, h) => [sx + ux * u - uz * w, gy + 0.9 + h, sz + uz * u + ux * w];
      S.tri(sail(-3.4, -5, 5.2), sail(-3.4, 5, 5.2), sail(3.2, 5, 4.2), 0xd9d4c4); S.tri(sail(-3.4, -5, 5.2), sail(3.2, 5, 4.2), sail(3.2, -5, 4.2), 0xd9d4c4);
      S.tri(sail(-3.4, -5, 5.2), sail(3.2, 5, 4.2), sail(-3.4, 5, 5.2), 0xb9b4a4); S.tri(sail(-3.4, -5, 5.2), sail(3.2, -5, 4.2), sail(3.2, 5, 4.2), 0xb9b4a4);
      // seating: arcs about the stage, radius 14..40 m every 3.4 m, only inside the theatre polygon, low stone edges on the ground
      for (let r = 14; r <= 40; r += 3.4) {
        for (let a = -1.5; a <= 1.5; a += 1.5 / r) {
          const bx = sx + (ux * Math.cos(a) - uz * Math.sin(a)) * r, bz = sz + (uz * Math.cos(a) + ux * Math.sin(a)) * r;
          if (!inRing(o, bx, bz) || !inRing(o, sx + (ux * Math.cos(a + 0.05) - uz * Math.sin(a + 0.05)) * r, sz + (uz * Math.cos(a + 0.05) + ux * Math.sin(a + 0.05)) * r)) continue;
          box(S, 0xa39d92, bx, Ty(bx, bz) - 0.02, bz, 1.6, 0.34, 0.45, Math.atan2(-(uz * Math.cos(a) + ux * Math.sin(a)), ux * Math.cos(a) - uz * Math.sin(a)) + Math.PI / 2);
        }
      }
    }
  }

  // ---- pavilion: a hexagonal timber shelter on the lawn S of the lake (the Hub, the Garden Room and the picnic shelters
  // are OSM buildings / furniture already) ----
  {
    let spot = null;
    for (const [px, pz] of [[-300, -38], [-285, -42], [-270, -30], [-310, -30], [-260, -45], [-295, -20]]) if (land(px, pz, 4)) { spot = [px, pz]; break; }
    if (spot) {
      const [px, pz] = spot, gy = Ty(px, pz);
      for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832, x = px + Math.cos(a) * 3, z = pz + Math.sin(a) * 3; cyl(S, 0x6a5238, x, gy - 0.1, z, 0.13, 0.11, 3.0, 6); addC(x, z, 0.16, 3, 'pole'); }
      for (let i = 0; i < 6; i++) { const a0 = i / 6 * 6.2832, a1 = (i + 1) / 6 * 6.2832; S.tri([px + Math.cos(a0) * 3.6, gy + 2.9, pz + Math.sin(a0) * 3.6], [px + Math.cos(a1) * 3.6, gy + 2.9, pz + Math.sin(a1) * 3.6], [px, gy + 4.4, pz], 0x9a5a3e); S.tri([px + Math.cos(a1) * 3.6, gy + 2.9, pz + Math.sin(a1) * 3.6], [px + Math.cos(a0) * 3.6, gy + 2.9, pz + Math.sin(a0) * 3.6], [px, gy + 2.7, pz], 0x5a4632); }
      box(S, 0x8c8780, px, gy, pz, 2.2, 0.12, 2.2); box(S, TIMBER, px, gy + 0.12, pz, 1.8, 0.7, 0.8);   // paved base + a picnic table
      stats.pavilion = [px, pz];
    }
  }

  // ---- vegetation (merged, one mesh): geometry prototypes baked at each position ----
  {
        const frondStar = (x, y, z, n, len, droop, hex, w = 0.35) => { for (let i = 0; i < n; i++) { const a = i / n * 6.2832 + x, c = [Math.cos(a), Math.sin(a)], t = [-c[1], c[0]]; const tip = [x + c[0] * len, y - droop, z + c[1] * len], mid = [x + c[0] * len * 0.5, y + 0.25, z + c[1] * len * 0.5]; V.tri([x, y, z], [mid[0] + t[0] * w, mid[1], mid[2] + t[1] * w], tip, hex); V.tri([x, y, z], tip, [mid[0] - t[0] * w, mid[1], mid[2] - t[1] * w], hex); V.tri([x, y, z], [mid[0] + t[0] * w, mid[1], mid[2] + t[1] * w], [mid[0] - t[0] * w, mid[1], mid[2] - t[1] * w], hex); } };
    const place = (x, z, r) => land(x, z, r);
    // Weeping Fig Avenue: figs every ~16 m on both sides of the avenue's line
    const fa = L.map.paths.find((p) => p.name === 'Weeping Fig Avenue');
    if (fa) {
      let acc = 0, k = 0;
      for (let i = 0; i + 1 < fa.pts.length; i++) {
        const [x0, z0] = fa.pts[i], [x1, z1] = fa.pts[i + 1], l = Math.hypot(x1 - x0, z1 - z0), tx = (x1 - x0) / l, tz = (z1 - z0) / l;
        for (let s = (16 - acc) % 16; s < l && stats.figs < 12; s += 16, k++) {
          for (const sd of [k & 1 ? 1 : -1]) for (const off of [6.5, 8.5, 10.5]) {
            const x = x0 + tx * s - tz * sd * off, z = z0 + tz * s + tx * sd * off; if (!place(x, z, 3.5)) continue;
            const y = Ty(x, z), sc = 0.85 + rnd() * 0.35;
            cyl(V, 0x6f6558, x, y, z, 1.15 * sc, 0.75 * sc, 3.8 * sc, 8);
            for (let q = 0; q < 6; q++) { const a = q / 6 * 6.2832, rr = (q === 5 ? 0 : 3.2) * sc; V.add(ICO, M4(x + Math.cos(a) * rr, y + (7.2 + (q % 3) * 0.7) * sc, z + Math.sin(a) * rr, 0, 4.6 * sc * (q === 5 ? 1 : 0.85), 0.78 * (4.6 * sc * (q === 5 ? 1 : 0.85)), 4.6 * sc * (q === 5 ? 1 : 0.85)),q % 2 ? 0x2f5a2c : 0x3a6a33); }
            addC(x, z, 0.9 * sc, 8, 'tree'); stats.figs++; break;
          }
        }
        acc = (acc + l) % 16;
      }
    }
    // Fern Gully / The Forest: tall rainforest trees and a dense tree-fern + cordyline understorey on the dark floor
    const forest = (x0, x1, z0, z1, nTree, nFern) => {
      for (let n = 0, g = 0; n < nTree && g < nTree * 8; g++) {
        const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); if (!place(x, z, 2.5)) continue; n++;
        const y = Ty(x, z), h = 9 + rnd() * 7, sc = 0.8 + rnd() * 0.5;
        cyl(V, 0x5a4a3a, x, y, z, 0.5 * sc, 0.3 * sc, h, 6);
        for (let q = 0; q < 3; q++) { const a = rnd() * 6.2832, rr = q ? 1.3 : 0; V.add(ICO, M4(x + Math.cos(a) * rr, y + h - 0.4 + q * 0.8, z + Math.sin(a) * rr, 0, 2.6 * sc * (q ? 0.8 : 1), 0.8 * (2.6 * sc * (q ? 0.8 : 1)), 2.6 * sc * (q ? 0.8 : 1)),q === 1 ? 0x2c5230 : 0x24472a); }
        addC(x, z, 0.4 * sc, 6, 'tree'); stats.forest++;
      }
      for (let n = 0, g = 0; n < nFern && g < nFern * 8; g++) {
        const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); if (!place(x, z, 1.5)) continue; n++;
        const y = Ty(x, z), h = 1.2 + rnd() * 2.2;
        cyl(V, 0x4a3a2c, x, y, z, 0.2, 0.14, h, 5);
        frondStar(x, y + h, z, 7, 1.7 + rnd() * 0.5, 0.5, rnd() < 0.5 ? 0x3d7a36 : 0x4a8a3c);
        addC(x, z, 0.22, h, 'tree'); stats.ferns++;
      }
    };
    forest(-415, -322, -200, -125, 16, 22);   // Fern Gully, The Forest, Freshwater-Saltwater Story: no lawns here
    forest(-360, -318, -140, -112, 4, 5);     // the lake's tail / Pandanus Headland
    // Pandanus Headland: stilt-rooted pandanus with a spiral leaf crown on the lake's NW shore
    for (let n = 0, g = 0; n < 8 && g < 60; g++) {
      const x = -341 + (rnd() - 0.5) * 22, z = -129 + (rnd() - 0.5) * 18; if (!place(x, z, 2)) continue; n++;
      const y = Ty(x, z);
      for (let q = 0; q < 4; q++) { const a = q / 4 * 6.2832; cyl(V, 0x6e5a40, x + Math.cos(a) * 0.35, y, z + Math.sin(a) * 0.35, 0.08, 0.01, 1.3, 4); }
      cyl(V, 0x6e6250, x, y + 0.3, z, 0.26, 0.18, 2.6, 6);
      frondStar(x, y + 2.8, z, 9, 2.4, 1.0, 0x5b8a3a, 0.28); addC(x, z, 0.3, 3, 'tree');
    }
    // Palm Garden / Palm Tree Court: tall palms
    for (const [cx, cz, n] of [[-399, -227, 6], [-79, 43, 5]]) {
      for (let k = 0, g = 0; k < n && g < 60; g++) {
        const x = cx + (rnd() - 0.5) * 30, z = cz + (rnd() - 0.5) * 24; if (!place(x, z, 2)) continue; k++;
        const y = Ty(x, z), h = 7 + rnd() * 5;
        cyl(V, 0x7a6c58, x, y, z, 0.3, 0.2, h, 6); frondStar(x, y + h, z, 10, 3.2, 1.3, 0x3a6a2c, 0.5); addC(x, z, 0.3, h, 'tree');
      }
    }
    // boulders in the gully (a massive boulder in the Fern Gully photo): solid, collision circles
    for (const [bx, bz, br] of [[-381, -172, 1.7], [-366, -186, 1.3], [-403, -150, 1.5], [-345, -140, 1.1]]) {
      if (!inRing(ring, bx, bz) || nearLake(bx, bz, 1)) continue;
      const y = Ty(bx, bz); V.add(ICO, M4(bx, y + br * 0.35, bz, rnd() * 6, 1.2 * br, 0.75 * br, br), 0x6f6f6a); addC(bx, bz, br * 0.9, br, 'prop');
    }
  }

  // ---- flower beds (instanced, per-instance colour): Spectacle Garden + Frangipani Lawn (map parks of kind garden) ----
  const bedList = [], bedCols = [];
  {
    const PAL = [0xd8322e, 0xe8b830, 0xc0489a, 0xe8e0d0, 0x7a4cb0, 0xe86a2a, 0xf08aa8];
    for (const gd of L.map.parks.filter((p) => p.name === 'Spectacle Garden' || p.name === 'Frangipani Lawn')) {
      const xs = gd.outer.map((p) => p[0]), zs = gd.outer.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
      for (let x = x0; x < x1; x += 5) for (let z = z0; z < z1; z += 5) {
        const px = x + (rnd() - 0.5) * 1.2, pz = z + (rnd() - 0.5) * 1.2; if (!inRing(gd.outer, px, pz) || !inRing(ring, px, pz) || !land(px, pz, 1.4) || bedList.length >= 150) continue;
        const c = PAL[(((px * 0.31 + pz * 0.17) | 0) % PAL.length + PAL.length) % PAL.length], sc = 1.1 + rnd() * 0.8;
        bedList.push(M4(px, Ty(px, pz) + 0.02, pz, rnd() * 6.28, sc, 1, sc * (0.7 + rnd() * 0.4))); bedCols.push(new THREE.Color(c)); stats.beds++;
      }
    }
  }

  // ---- assemble ----
  const mk = (geo, m, name, shadow) => { const mesh = new THREE.Mesh(geo, m); mesh.name = name; mesh.castShadow = shadow; mesh.receiveShadow = true; out.add(mesh); stats.draws++; stats.tris += geo.attributes.position.count / 3; return mesh; };
  if (S.tris()) mk(S.geo(), mat, 'parkland_structure', true);
  if (V.tris()) mk(V.geo(), leafMat, 'parkland_vegetation', true);
  const inst = (name, geo, list, m, shadow, cols) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, m, list.length); list.forEach((mm, i) => { im.setMatrixAt(i, mm); if (cols) im.setColorAt(i, cols[i]); });
    im.instanceMatrix.needsUpdate = true; if (cols) im.instanceColor.needsUpdate = true; im.name = name; im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); out.add(im);
    stats.draws++; stats.tris += (geo.attributes.position.count / 3) * list.length;
  };
  { const bg = new THREE.CylinderGeometry(0.32, 0.5, 0.12, 8); bg.translate(0, 0.06, 0); const w = new Float32Array(bg.attributes.position.count * 3).fill(1); bg.setAttribute('color', new THREE.BufferAttribute(w, 3)); inst('parkland_beds', bg, bedList, new THREE.MeshStandardMaterial({ roughness: 0.9 }), false, bedCols); }
  { const rg = new THREE.IcosahedronGeometry(1, 0), n = rg.attributes.position.count; rg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.52), 3)); inst('parkland_rocks', rg, rockList, mat, true); }
  {
    const lg = Acc(); cyl(lg, 0x3c4146, 0, 0, 0, 0.07, 0.06, 1.1, 6); lg.add(new THREE.OctahedronGeometry(0.16, 0), M4(0, 1.18, 0), 0xf2e6b8);
    const list = []; for (const [x, y, z] of lampList) { list.push(M4(x, y, z)); G.collision.addCircle({ x, z, r: 0.12, y0: y - 0.5, y1: y + 1.3, tag: 'pole' }); stats.lamps++; stats.colliders++; }
    inst('parkland_lamps', lg.geo(), list, mat, true);
  }
  try { followSun(G, out); } catch (e) { /* (node test: no scene) */ }
  stats.tris = Math.round(stats.tris); stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}
