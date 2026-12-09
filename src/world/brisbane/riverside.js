// Eagle Street / Riverside river edge (Brisbane only; ?level=city never loads it): the Brisbane Riverwalk between the Customs House lawn and the
// Botanic Gardens' riverwalk, the Riverside CityCat terminal (pontoon, gangway, shelter) and a few street trees.
// Sources: map.json (the CBD west bank polygon edge x ~965-1030, z 205-935; places ferry_terminal "Riverside" (1007,410)-(1025,363); elevatedPath
// 508673084 "City Reach Boardwalk" over the water in front of Customs House (bridge=true, so not drawn by the game); parks polygon (958,230)-(1041,195)
// = the Customs House forecourt lawn; buildings 26253545 Customs House (a hero, untouched), 136558075 Riverside Centre podium), Wikipedia "Riverside Centre,
// Brisbane" (Harry Seidler 1986; plaza, CityCat wharf, Riverwalk between water and plaza), "Eagle Street Pier" (complex demolished 2023; ferry wharf
// closed 2020) and "Waterfront Brisbane" (Dexus, construction from 2023, first phase due 2028: nothing is built there yet, so the site is left as a plain
// concrete riverwalk with no tower and no pier). Deck level, widths, colours and furniture are inferred. No Google 3D tile data.
// The bank here is a 12-17 m retaining wall in the DEM (the real riverwalk is 2-4 m above the water), so the deck is a concrete boardwalk cantilevered over
// the water in front of the wall, on piles to the river bed, exactly as nbbridge.js / botanic.js build theirs.
//   structure  one merged vertex-coloured mesh: deck slab + cross beams + piles, river-side rail, lamp poles, benches, planters, two stair flights from the
//              wall top, the gangway, the pontoon, shelter, ticket pylon, dolphin piles
//   lights     one unlit HDR mesh: lamp heads (follows tod glow.fixtures; not drawn by day)
//   trees      G.bneTrees instances (one variant) in planters and on the Customs House lawn (never blobs)
// Walkable: the deck, the two stair flights (0.19 m risers, from the wall top at the Riverside plaza z ~335 and the Customs House lawn z ~255 down to the deck),
// the gangway and the pontoon are chains of thin AABB colliders (y1 = walking surface); the river-side rail is a 2.3 m AABB chain over a 1.1 m visual rail.
// Nothing here stands on a road: the deck is over water, and the lawn trees need surfaceAt() == 'grass' and are kept out of building footprints.
import * as THREE from 'three';
import { followSun } from '../sunshadow.js';

const UP = new THREE.Vector3(0, 1, 0);
const COL = new Map(), colOf = (h) => { let c = COL.get(h); if (!c) { c = new THREE.Color(h); COL.set(h, c); } return c; };
const BOX = new THREE.BoxGeometry(1, 1, 1);
let BOXNI = null;
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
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
function member(acc, hex, p0, p1, w, h) {
  bz.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]); const len = bz.length(); if (len < 1e-4) return; bz.divideScalar(len);
  if (Math.abs(bz.y) > 0.95) bx.set(1, 0, 0); else bx.crossVectors(UP, bz); bx.normalize();
  by.crossVectors(bz, bx);
  mFrom.makeBasis(bx, by, bz); bq.setFromRotationMatrix(mFrom); bp.set((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2); bs.set(w, h, len);
  acc.add(bm.compose(bp, bq, bs), hex);
}
const qy = new THREE.Quaternion(), sv = new THREE.Vector3();
// a sx x sy x sz box centred (cx,cy,cz), turned yaw about Y (local z points to (sin yaw, cos yaw))
function obox(acc, hex, cx, cy, cz, sx, sy, sz, yaw) { qy.setFromAxisAngle(UP, yaw); bp.set(cx, cy, cz); sv.set(sx, sy, sz); acc.add(bm.compose(bp, qy, sv), hex); }
const M4 = (x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), new THREE.Vector3(sx, sy, sz));

export function buildRiverside(G, L, group) {
  const t0 = performance.now();
  const stats = { draws: 0, tris: 0, ms: 0, deckLenM: 0, deckSegs: 0, piles: 0, lamps: 0, benches: 0, planters: 0, trees: 0, stairSteps: 0, colliders: 0, deckBoxes: 0, railBoxes: 0, bowed: 0 };
  const WY = L.waterY ?? 0.3, DY = WY + 2.4;   // deck walking surface 2.7 m
  const gY = (x, z) => (G.groundY ? G.groundY(x, z) : L.terrainY(x, z));
  const S = Acc(), Lt = Acc();
  const CONC = 0xb4b1a8, CONC2 = 0x9a978f, BEAM = 0x8c8a84, STEEL = 0x6f7479, DARK = 0x33373b, TIMBER = 0x7a5c3c, WARM = 0xfff1d6;
  const col = G.collision;
  const addBox = (x0, x1, z0, z1, y0, y1) => { col.addBox({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0, y1, tag: 'prop' }); stats.colliders++; };
  const segBox = (ax, az, bx2, bz2, hw, y0, y1) => {   // AABB of a w = 2*hw strip a -> b
    const dx = bx2 - ax, dz = bz2 - az, l = Math.hypot(dx, dz) || 1, nx = -dz / l * hw, nz = dx / l * hw;
    addBox(Math.min(ax + nx, ax - nx, bx2 + nx, bx2 - nx), Math.max(ax + nx, ax - nx, bx2 + nx, bx2 - nx), Math.min(az + nz, az - nz, bz2 + nz, bz2 - nz), Math.max(az + nz, az - nz, bz2 + nz, bz2 - nz), y0, y1);
  };

  // ---- 1. the bank line: the first x (from the east) where the ground rises above 2 m, per z; median + mean smoothed ----
  const Z0 = 205, Z1 = 932, DZ = 4, nZ = Math.floor((Z1 - Z0) / DZ) + 1;
  const xe0 = [];
  for (let k = 0; k < nZ; k++) { const z = Z0 + k * DZ; let xe = null; for (let x = 1050; x > 940; x -= 2) if (gY(x, z) > 2.0) { xe = x + 1; break; } xe0.push(xe == null ? 1010 : xe); }
  const med = xe0.map((_, k) => { const a = []; for (let q = -3; q <= 3; q++) a.push(xe0[Math.max(0, Math.min(nZ - 1, k + q))]); a.sort((p, q) => p - q); return a[3]; });
  const XE = med.map((_, k) => { let s = 0, n = 0; for (let q = -2; q <= 2; q++) { s += med[Math.max(0, Math.min(nZ - 1, k + q))]; n++; } return s / n; });
  const zOf = (k) => Z0 + k * DZ;
  // deck centre line: 2.0 m seaward of the wall foot, 3.2 m wide (inner edge 0.4 m under the wall lip, outer edge 3.6 m out)
  const HW = 1.6, OFF = 2.0;
  const C = XE.map((x, k) => [x + OFF, zOf(k)]);
  // buildings whose OSM footprint reaches out over the water (Riverside Centre podium, x to 1017 at z 358-375) would sit across the deck and their
  // wall colliders block it, so the deck bows seaward round them (0.5 m clear of the footprint edge), eased in and out at a 1:2 slope
  { const rings = (L.map.buildings || []).map((b) => b.ring).filter((r) => r && r.length > 2 && r.some((p) => p[0] > 960 && p[0] < 1060 && p[1] > Z0 - 20 && p[1] < Z1 + 20));
    const need = C.map(([cx, cz]) => {
      let req = -1e9;
      for (const r of rings) {
        const xsC = []; let covers = false;
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > cz) !== (zj > cz)) xsC.push((xj - xi) * (cz - zi) / (zj - zi) + xi); }
        for (let o = -HW - 0.4; o <= HW + 0.4; o += 0.4) if (inRing(r, cx + o, cz)) covers = true;
        if (covers && xsC.length) req = Math.max(req, Math.max(...xsC) + 0.5 + HW);
      }
      return req;
    });
    let any = false; for (let k = 0; k < nZ; k++) if (need[k] > C[k][0]) { any = true; break; }
    if (any) {
      const X = C.map((c, k) => Math.max(c[0], need[k]));
      for (let k = 1; k < nZ; k++) X[k] = Math.max(X[k], X[k - 1] - 2);
      for (let k = nZ - 2; k >= 0; k--) X[k] = Math.max(X[k], X[k + 1] - 2);
      for (let k = 0; k < nZ; k++) { if (X[k] > C[k][0] + 0.01) stats.bowed++; C[k][0] = X[k]; }
    }
  }
  const dirAt = (k) => { const a = C[Math.max(0, k - 1)], b = C[Math.min(nZ - 1, k + 1)]; const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
  const NRM = C.map((_, k) => { const d = dirAt(k); return [d[1], -d[0]]; });   // east / river side
  const edge = (k, o) => [C[k][0] + NRM[k][0] * o, C[k][1] + NRM[k][1] * o];
  const zk = (z) => Math.max(0, Math.min(nZ - 1, Math.round((z - Z0) / DZ)));

  // ---- stairs / gangway positions (rail gaps) ----
  const STAIRS = [{ zTop: 334, dir: 1 }, { zTop: 256, dir: -1 }];   // Riverside plaza (flight runs south), Customs House lawn (flight runs north)
  const gapZ = [];
  const GANG_Z = 404;

  // ---- 2. deck: slab, edge beam + outer pile every segment, river-side rail ----
  for (let k = 0; k < nZ - 1; k++) {
    const a = C[k], b = C[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    obox(S, k % 2 ? CONC : 0xbab7ae, mx, DY - 0.11, mz, HW * 2, 0.22, len + 0.12, yaw);
    // river-side edge beam
    const n = NRM[k], ex = mx + n[0] * (HW - 0.12), ez = mz + n[1] * (HW - 0.12);
    obox(S, BEAM, ex, DY - 0.5, ez, 0.26, 0.5, len + 0.12, yaw);
    // pile
    const g = gY(ex, ez), y0 = Math.min(g, DY - 0.8) - 0.2;
    obox(S, 0x77746e, ex, (y0 + DY - 0.75) / 2, ez, 0.42, DY - 0.75 - y0, 0.42, yaw); stats.piles++;
    segBox(a[0], a[1], b[0], b[1], HW, DY - 0.45, DY); stats.deckBoxes++;
    stats.deckSegs++; stats.deckLenM += len;
  }
  stats.deckLenM = Math.round(stats.deckLenM);
  const inGap = (z) => {
    for (const s of STAIRS) { const zEnd = s.zTop + s.dir * 24; if (z > Math.min(s.zTop, zEnd) - 1 && z < Math.max(s.zTop, zEnd) + 1) return true; }
    return Math.abs(z - GANG_Z) < 2.4;
  };
  void gapZ;
  // rail: top rail on posts every segment, river side
  for (let k = 0; k < nZ - 1; k++) {
    const a = edge(k, HW - 0.1), b = edge(k + 1, HW - 0.1), mz = (a[1] + b[1]) / 2;
    if (inGap(mz)) continue;
    member(S, STEEL, [a[0], DY + 1.08, a[1]], [b[0], DY + 1.08, b[1]], 0.07, 0.07);
    member(S, STEEL, [a[0], DY, a[1]], [a[0], DY + 1.08, a[1]], 0.07, 0.07);
    const hz = 2;   // collision pieces: 2 per segment, 2.3 m above the deck
    for (let h = 0; h < hz; h++) { const u0 = h / hz, u1 = (h + 1) / hz; const p = [a[0] + (b[0] - a[0]) * u0, a[1] + (b[1] - a[1]) * u0], q = [a[0] + (b[0] - a[0]) * u1, a[1] + (b[1] - a[1]) * u1]; addBox(Math.min(p[0], q[0]) - 0.12, Math.max(p[0], q[0]) + 0.12, Math.min(p[1], q[1]) - 0.12, Math.max(p[1], q[1]) + 0.12, DY - 0.3, DY + 2.3); stats.railBoxes++; }
  }
  // ---- 2b. link: the deck's last point -> the Botanic Gardens Riverwalk start (elevatedPath 711022320, same deck level wl + 2.4), ~17 m ----
  // The same concrete slab / edge beams / piles / steel rail as the deck, a rail on both sides (the wall falls away west of it), tapering from the
  // deck's 3.2 m to the Botanic deck's 2.84 m. The Botanic Riverwalk itself is drawn by botanic.js (rail walls only), so its first stretch over the
  // water also gets walkable deck colliders here (where the ground is more than 0.3 m below the deck), so the player can walk on into the Gardens.
  const RWP = (L.map.elevatedPaths || []).find((e) => e.id === 711022320);
  if (RWP && RWP.pts && RWP.pts.length > 1) {
    const A = C[nZ - 1], B = RWP.pts[0], ldx = B[0] - A[0], ldz = B[1] - A[1], ll = Math.hypot(ldx, ldz), lyaw = Math.atan2(ldx, ldz);
    const nL = Math.max(2, Math.round(ll / 3.5)), ln = [ldz / ll, -ldx / ll], hwAt = (u) => HW + (1.42 - HW) * u;
    for (let q = 0; q < nL; q++) {
      const u0 = q / nL, u1 = (q + 1) / nL, a = [A[0] + ldx * u0, A[1] + ldz * u0], b = [A[0] + ldx * u1, A[1] + ldz * u1], len = ll / nL, um = (u0 + u1) / 2, hw = hwAt(um);
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      obox(S, q % 2 ? 0xbab7ae : CONC, mx, DY - 0.11, mz, hw * 2, 0.22, len + 0.12, lyaw);
      for (const sd of [-1, 1]) {
        const ex = mx + ln[0] * sd * (hw - 0.12), ez = mz + ln[1] * sd * (hw - 0.12);
        obox(S, BEAM, ex, DY - 0.5, ez, 0.26, 0.5, len + 0.12, lyaw);
        const g = gY(ex, ez), y0 = Math.min(g, DY - 0.8) - 0.2;
        obox(S, 0x77746e, ex, (y0 + DY - 0.75) / 2, ez, 0.42, DY - 0.75 - y0, 0.42, lyaw); stats.piles++;
        const ra = [a[0] + ln[0] * sd * (hwAt(u0) - 0.1), a[1] + ln[1] * sd * (hwAt(u0) - 0.1)], rb = [b[0] + ln[0] * sd * (hwAt(u1) - 0.1), b[1] + ln[1] * sd * (hwAt(u1) - 0.1)];
        member(S, STEEL, [ra[0], DY + 1.08, ra[1]], [rb[0], DY + 1.08, rb[1]], 0.07, 0.07);
        member(S, STEEL, [ra[0], DY + 0.55, ra[1]], [rb[0], DY + 0.55, rb[1]], 0.04, 0.04);
        member(S, STEEL, [ra[0], DY, ra[1]], [ra[0], DY + 1.08, ra[1]], 0.07, 0.07);
        for (let h = 0; h < 2; h++) { const v0 = h / 2, v1 = (h + 1) / 2, p = [ra[0] + (rb[0] - ra[0]) * v0, ra[1] + (rb[1] - ra[1]) * v0], r2 = [ra[0] + (rb[0] - ra[0]) * v1, ra[1] + (rb[1] - ra[1]) * v1]; addBox(Math.min(p[0], r2[0]) - 0.12, Math.max(p[0], r2[0]) + 0.12, Math.min(p[1], r2[1]) - 0.12, Math.max(p[1], r2[1]) + 0.12, DY - 0.3, DY + 2.3); stats.railBoxes++; }
      }
      // (walking surface: a little longer at each end so no seam; 1.3 m half width keeps the player inside the rail colliders)
      const ux = ldx / ll, uz = ldz / ll; segBox(a[0] - ux * 0.25, a[1] - uz * 0.25, b[0] + ux * 0.25, b[1] + uz * 0.25, Math.min(hw - 0.1, 1.4), DY - 0.45, DY); stats.deckBoxes++;
      stats.deckSegs++; stats.deckLenM += len;
    }
    // the first stretch of the Botanic Riverwalk (walk surface only; botanic.js draws the deck, posts and rail walls)
    let ztail = 0;
    for (let i = 0; i + 1 < RWP.pts.length && ztail < 1; i++) {
      const [x0, z0] = RWP.pts[i], [x1, z1] = RWP.pts[i + 1], l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(l / 3)), ux = (x1 - x0) / l, uz = (z1 - z0) / l;
      for (let k = 0; k < n; k++) {
        const ax = x0 + (x1 - x0) * k / n, az = z0 + (z1 - z0) * k / n, bx2 = x0 + (x1 - x0) * (k + 1) / n, bz2 = z0 + (z1 - z0) * (k + 1) / n;
        if (bz2 > 1590) { ztail = 1; break; }
        const g = gY((ax + bx2) / 2, (az + bz2) / 2);
        if (g + 0.22 > DY + 2.2) { ztail = 1; break; }   // botanic.js stops its deck where the ground climbs out of reach
        if (g < DY - 0.3) segBox(ax - ux * 0.25, az - uz * 0.25, bx2 + ux * 0.25, bz2 + uz * 0.25, 1.3, DY - 0.45, DY);
      }
    }
  }
  // lamps every ~16 m on the inner side (head leans over the walk), benches every ~28 m facing the river, planters with a small tree every ~44 m
  // (benches / planters hug the wall side, 1.2 m off the centre line, so the free lane beside them is ~1.4 m wide and a player on the centre line never snags)
  const lampP = [], treeP = [];
  for (let k = 2; k < nZ - 2; k++) {
    const z = zOf(k);
    if (inGap(z) || Math.abs(z - GANG_Z) < 8) continue;
    const ip = edge(k, -(HW - 0.45)), n = NRM[k], d = dirAt(k);
    if (k % 4 === 1) {   // 16 m
      member(S, DARK, [ip[0], DY, ip[1]], [ip[0], DY + 3.6, ip[1]], 0.1, 0.1);
      member(S, DARK, [ip[0], DY + 3.6, ip[1]], [ip[0] + n[0] * 0.55, DY + 3.62, ip[1] + n[1] * 0.55], 0.07, 0.07);
      member(Lt, WARM, [ip[0] + n[0] * 0.5, DY + 3.55, ip[1] + n[1] * 0.5], [ip[0] + n[0] * 0.8, DY + 3.55, ip[1] + n[1] * 0.8], 0.3, 0.14); stats.lamps++;
    } else if (k % 7 === 3) {   // 28 m: bench
      const bc = edge(k, -(HW - 0.4)), yaw = Math.atan2(d[0], d[1]);
      obox(S, TIMBER, bc[0], DY + 0.45, bc[1], 0.5, 0.07, 2.0, yaw);
      obox(S, TIMBER, bc[0] - n[0] * 0.27, DY + 0.8, bc[1] - n[1] * 0.27, 0.06, 0.4, 2.0, yaw);
      for (const s of [-0.85, 0.85]) obox(S, DARK, bc[0], DY + 0.22, bc[1] + d[1] * s, 0.4, 0.45, 0.07, yaw + 0);
      addBox(bc[0] - 0.4, bc[0] + 0.4, bc[1] - 1.0, bc[1] + 1.0, DY, DY + 0.5); stats.benches++;
    } else if (k % 11 === 6) {   // 44 m: planter
      const pc = edge(k, -(HW - 0.4)), yaw = Math.atan2(d[0], d[1]);
      obox(S, 0x8e8b84, pc[0], DY + 0.25, pc[1], 0.9, 0.5, 2.0, yaw); obox(S, 0x4a3a2c, pc[0], DY + 0.51, pc[1], 0.74, 0.04, 1.84, yaw);
      addBox(pc[0] - 0.45, pc[0] + 0.45, pc[1] - 1.0, pc[1] + 1.0, DY, DY + 0.5); stats.planters++;
      treeP.push([pc[0], DY + 0.5, pc[1], 0.5, 0.55]);
    }
  }
  // ---- 3. stair flights from the wall top (two spots) ----
  const xoAt = (z) => C[zk(z)][0] + HW;   // deck outer edge x
  for (const st of STAIRS) {
    const zEnd = st.zTop + st.dir * 24;
    let xs = -1e9; for (let z = Math.min(st.zTop, zEnd); z <= Math.max(st.zTop, zEnd); z += DZ) xs = Math.max(xs, xoAt(z)); xs += 1.0 + 0.8;
    const xLip = XE[zk(st.zTop)] - 1.4, ht = gY(xLip, st.zTop), top = ht + 0.05;
    const nSt = Math.max(8, Math.ceil((top - DY) / 0.19)), rise = (top - DY) / nSt, run = 0.3, SW = 1.0;
    // top landing from the wall lip out to the flight, 2.4 m along the walk
    const lx0 = xLip - 0.4, lx1 = xs + SW, lz0 = st.zTop - 1.2, lz1 = st.zTop + 1.2;
    obox(S, CONC, (lx0 + lx1) / 2, top - 0.15, st.zTop, lx1 - lx0, 0.3, 2.4, 0);
    addBox(lx0, lx1, lz0, lz1, top - 0.5, top); stats.colliders += 0;
    for (const x of [lx1 - 0.3]) for (const z of [lz0 + 0.3, lz1 - 0.3]) { const g = gY(x, z); obox(S, 0x77746e, x, (Math.min(g, DY - 0.8) - 0.2 + top - 0.3) / 2, z, 0.4, top - 0.3 - (Math.min(g, DY - 0.8) - 0.2), 0.4, 0); stats.piles++; }
    const zS = st.zTop + st.dir * 1.2;
    for (let k = 0; k < nSt; k++) {
      const yTop = top - rise * (k + 1), zc = zS + st.dir * (k + 0.5) * run, za = zc - run / 2, zb = zc + run / 2;
      obox(S, 0xa8a59d, xs, yTop - 0.05, zc, SW * 2, 0.1, run + 0.01, 0);
      addBox(xs - SW, xs + SW, Math.min(za, zb), Math.max(za, zb), yTop - 0.5, yTop); stats.stairSteps++;
    }
    const zF = zS + st.dir * nSt * run;
    // stringers (two sloped beams) + piles every ~6 m under the flight + the river-side handrail
    for (const sd of [-1, 1]) { member(S, BEAM, [xs + sd * (SW - 0.08), top - 0.25, zS], [xs + sd * (SW - 0.08), DY - 0.25, zF], 0.14, 0.3); }
    member(S, STEEL, [xs + SW - 0.05, top + 1.0, zS], [xs + SW - 0.05, DY + 1.0, zF], 0.06, 0.06);
    for (let k = 0; k <= nSt; k += 5) { const zz = zS + st.dir * k * run, yy = top - rise * k; member(S, STEEL, [xs + SW - 0.05, yy - 0.1, zz], [xs + SW - 0.05, yy + 1.0, zz], 0.06, 0.06); }
    for (let k = 4; k < nSt; k += 20) { const zz = zS + st.dir * (k + 0.5) * run, yy = top - rise * (k + 1) - 0.3; for (const sd of [-1, 1]) { const g = gY(xs + sd * 0.8, zz), y0 = Math.min(g, yy - 0.5) - 0.2; obox(S, 0x77746e, xs + sd * 0.8, (y0 + yy) / 2, zz, 0.36, yy - y0, 0.36, 0); stats.piles++; } }
    // bottom landing: joins the flight to the deck at deck height
    const xd = xoAt(zF) - 0.6, bz0 = zF - 1.1, bz1 = zF + 1.1;
    obox(S, CONC, (xd + xs + SW) / 2, DY - 0.11, zF, xs + SW - xd, 0.22, 2.2, 0); addBox(xd, xs + SW, bz0, bz1, DY - 0.45, DY);
  }
  // ---- 4. the Riverside CityCat terminal: gangway from the deck to a floating pontoon ----
  const Dn = [0.3, -0.95], En = [0.95, 0.3], PL = 28, PW = 6, PY = 0.9;
  const kC = zk(381), PC = [xoAt(381) + 9.5, 381];
  let pontoonOk = true; for (const u of [-14, 0, 14]) for (const e of [-3, 3]) if (gY(PC[0] + Dn[0] * u + En[0] * e, PC[1] + Dn[1] * u + En[1] * e) > -0.5) pontoonOk = false;
  void kC;
  if (!pontoonOk) PC[0] += 4;
  const pt = (u, e) => [PC[0] + Dn[0] * u + En[0] * e, PC[1] + Dn[1] * u + En[1] * e];
  const pyaw = Math.atan2(Dn[0], Dn[1]);
  // pontoon: hull slab, deck, fender strip; collider as 4 m AABB pieces along the axis
  obox(S, 0xb9b6ae, PC[0], (PY + 0.1) / 2 - 0.05, PC[1], PW, PY - 0.2, PL, pyaw);
  obox(S, 0xd9a52a, PC[0], 0.45, PC[1], PW + 0.18, 0.2, PL + 0.18, pyaw);
  for (let u = -PL / 2 + 2; u < PL / 2; u += 4) { const a = pt(u - 2, 0), b = pt(u + 2, 0); segBox(a[0], a[1], b[0], b[1], PW / 2, 0.1, PY); stats.deckBoxes++; }
  // gangway: from the deck's river edge (south) up the bank to the pontoon's west edge
  const T = pt(-9, -PW / 2 + 0.3), kS = zk(GANG_Z), SP0 = edge(kS, HW - 0.3);
  const gl = Math.hypot(T[0] - SP0[0], T[1] - SP0[1]), gux = (T[0] - SP0[0]) / gl, guz = (T[1] - SP0[1]) / gl, gyaw = Math.atan2(gux, guz), GW = 1.1;
  const gy = (u) => DY + (PY - DY) * u;
  const nG = Math.ceil(gl / 1.2);
  for (let q = 0; q < nG; q++) {
    const u0 = q / nG, u1 = (q + 1) / nG, a = [SP0[0] + (T[0] - SP0[0]) * u0, SP0[1] + (T[1] - SP0[1]) * u0], b = [SP0[0] + (T[0] - SP0[0]) * u1, SP0[1] + (T[1] - SP0[1]) * u1];
    member(S, 0xc8c5bd, [a[0], gy(u0) - 0.1, a[1]], [b[0], gy(u1) - 0.1, b[1]], GW * 2, 0.14);
    segBox(a[0], a[1], b[0], b[1], GW, Math.min(gy(u0), gy(u1)) - 0.4, Math.max(gy(u0), gy(u1)) - 0.02); stats.deckBoxes++;
  }
  for (const sd of [-1, 1]) {
    const o = [-guz * GW * sd, gux * GW * sd];
    member(S, STEEL, [SP0[0] + o[0], DY + 1.05, SP0[1] + o[1]], [T[0] + o[0], PY + 1.05, T[1] + o[1]], 0.06, 0.06);
    member(S, STEEL, [SP0[0] + o[0], DY + 0.5, SP0[1] + o[1]], [T[0] + o[0], PY + 0.5, T[1] + o[1]], 0.04, 0.04);
    for (let q = 0; q <= nG; q += 2) { const u = q / nG, px = SP0[0] + (T[0] - SP0[0]) * u + o[0], pz = SP0[1] + (T[1] - SP0[1]) * u + o[1]; member(S, STEEL, [px, gy(u), pz], [px, gy(u) + 1.05, pz], 0.06, 0.06); }
  }
  void gyaw;
  // dolphin piles on the river side, shelter, ticket pylon, benches
  for (const u of [-10, 10]) { const p = pt(u, PW / 2 + 1.3); obox(S, 0x6e6b66, p[0], (-2.6 + 4.2) / 2, p[1], 0.55, 6.8, 0.55, 0); obox(S, STEEL, p[0], 3.4, p[1], 0.7, 0.14, 0.7, 0); col.addCircle({ x: p[0], z: p[1], r: 0.3, y0: -2.6, y1: 4.2, tag: 'prop' }); stats.colliders++; }
  { const rz = 3.1, rl = 20;
    obox(S, 0x5d7683, PC[0] + En[0] * 0.2, PY + rz, PC[1] + En[1] * 0.2, 3.7, 0.16, rl, pyaw);
    obox(S, 0xe3e5e6, PC[0] + En[0] * 0.2, PY + rz + 0.14, PC[1] + En[1] * 0.2, 3.9, 0.1, rl + 0.2, pyaw);
    for (const u of [-9.4, 0, 9.4]) for (const e of [-1.45, 1.85]) { const p = pt(u, e); member(S, STEEL, [p[0], PY, p[1]], [p[0], PY + rz, p[1]], 0.12, 0.12); col.addCircle({ x: p[0], z: p[1], r: 0.15, y0: PY, y1: PY + rz, tag: 'prop' }); stats.colliders++; }
    for (const u of [-6, 6]) { const p = pt(u, -0.8), yawb = pyaw; obox(S, TIMBER, p[0], PY + 0.45, p[1], 0.5, 0.07, 2.0, yawb); obox(S, TIMBER, p[0] - En[0] * 0.27, PY + 0.8, p[1] - En[1] * 0.27, 0.06, 0.4, 2.0, yawb); obox(S, DARK, p[0], PY + 0.22, p[1], 0.4, 0.45, 1.7, yawb); addBox(p[0] - 0.7, p[0] + 0.7, p[1] - 1.0, p[1] + 1.0, PY, PY + 0.5); stats.benches++; }
    const py2 = pt(-12, 1.4); obox(S, 0x1f6f8b, py2[0], PY + 1.15, py2[1], 0.55, 2.3, 0.55, pyaw); obox(S, 0xffffff, py2[0] + En[0] * 0.28, PY + 1.5, py2[1] + En[1] * 0.28, 0.02, 0.9, 0.4, pyaw);
    col.addCircle({ x: py2[0], z: py2[1], r: 0.35, y0: PY, y1: PY + 2.3, tag: 'prop' }); stats.colliders++;
    // pontoon edge posts (lamps) at the ends
    for (const u of [-13, 13]) { const p = pt(u, PW / 2 - 0.3); member(S, DARK, [p[0], PY, p[1]], [p[0], PY + 3.2, p[1]], 0.1, 0.1); member(Lt, WARM, [p[0] - En[0] * 0.2, PY + 3.15, p[1] - En[1] * 0.2], [p[0] - En[0] * 0.5, PY + 3.15, p[1] - En[1] * 0.5], 0.3, 0.14); stats.lamps++; }
  }
  // ---- 5. trees (G.bneTrees; one variant: 2 + 1 draws): planters on the deck + the Customs House forecourt lawn ----
  const TV0 = G.bneTrees, TV = TV0 && TV0.variants.length > 3 ? { ...TV0, variants: [TV0.variants[3]] } : null;
  const tl = [];
  if (TV) {
    for (const [x, y, z, w, h] of treeP) { tl.push(M4(x, y - 0.05, z, hash(x, z) * 6.28, w, h, w)); stats.trees++; }
    const park = L.map.parks.find((p) => p.outer && p.outer.some((q) => Math.abs(q[0] - 1008) < 2 && Math.abs(q[1] - 244) < 2));
    const blds = (L.map.buildings || []).filter((b) => b.ring && b.ring[0] && Math.abs(b.ring[0][0] - 1000) < 120 && Math.abs(b.ring[0][1] - 225) < 90);
    const inBld = (x, z) => blds.some((b) => inRing(b.ring, x, z) || b.ring.some((p) => Math.hypot(p[0] - x, p[1] - z) < 6));
    const placed = [];
    if (park) for (let q = 0; q < 400 && placed.length < 5; q++) {
      const x = 958 + hash(q, 1) * 84, z = 176 + hash(q, 2) * 72;
      if (!inRing(park.outer, x, z) || L.surfaceAt(x, z) !== 'grass' || inBld(x, z) || gY(x, z) < 3) continue;
      if (placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 9)) continue;
      placed.push([x, z]);
      const w = 1.3 + hash(q, 3) * 0.4, h = w * (1.8 + hash(q, 4) * 0.5), y = gY(x, z);
      tl.push(M4(x, y - 0.1, z, hash(q, 5) * 6.28, w, h, w)); stats.trees++; col.addCircle({ x, z, r: 0.35, y0: y - 1, y1: y + 4, tag: 'tree' }); stats.colliders++;
    }
  }
  // ---- assemble ----
  const out = new THREE.Group(); out.name = 'bne_riverside'; group.add(out);
  const mk = (geo, m, name) => { const mesh = new THREE.Mesh(geo, m); mesh.name = name; mesh.castShadow = false; mesh.receiveShadow = false; out.add(mesh); stats.draws++; stats.tris += geo.attributes.position.count / 3; return mesh; };
  mk(S.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05 }), 'riverside_structure');
  if (Lt.tris()) {
    const lm = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }); lm.color.setRGB(3.2, 3.2, 3.2);
    mk(Lt.geo(), lm, 'riverside_lights').frustumCulled = false;
    if (G.tod) G.tod.bindColor(lm, 'fixtures'); else lm.visible = false;
  }
  if (TV && tl.length) {
    const trees = new THREE.Group(); trees.name = 'riverside_trees'; out.add(trees);
    for (const { geo, mat } of TV.variants[0]) {
      const im = new THREE.InstancedMesh(geo, mat, tl.length); tl.forEach((m, q) => im.setMatrixAt(q, m));
      im.castShadow = false; im.receiveShadow = false; im.name = 'riverside_trees'; im.computeBoundingSphere(); trees.add(im); stats.draws++; stats.tris += geo.attributes.position.count / 3 * tl.length;
    }
    let far = null;
    if (TV.farGeo) {
      far = new THREE.Group(); far.name = 'riverside_trees_far'; out.add(far);
      const im = new THREE.InstancedMesh(TV.farGeo, TV.foliage.mat, tl.length); tl.forEach((m, q) => im.setMatrixAt(q, m));
      im.castShadow = false; im.receiveShadow = false; im.name = 'riverside_trees_far'; im.computeBoundingSphere(); far.add(im); stats.draws++;
      G.lod?.splitGroup(trees, () => 'detail', 120); G.lod?.splitGroup(far, () => 'far', 120);
      if (!G.lod?.on) far.visible = false;
      try { followSun(G, far); } catch (e) { /* node test */ }
    }
    try { followSun(G, trees); } catch (e) { /* node test */ }
  }
  stats.tris = Math.round(stats.tris); stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}
