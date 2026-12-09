// Kurilpa Bridge (Brisbane; opened 4 Oct 2009; Cox Rayner Architects + Arup): the 470 m tensegrity pedestrian / cycle bridge from Kurilpa Point (next to GOMA)
// across the river to Tank St / North Quay. Brisbane only; ?level=city never loads it.
// Tags: [D] data  [S] sourced  [I] inferred from photos (Commons: P1170749, GOMA P1200098, NorthQuay L10, covered ramp, sunset 01) and not measured.
//   [D] OSM elevatedPaths 47346485 "Kurilpa Bridge" (cycleway, layer 3, 40 pts, 429 m; 2.6 m wide in OSM, far too narrow): the Kurilpa Point spiral ramp (pts 0-30,
//       a 112 m U-turn loop), the straight river span A(-394.1,691) -> B(-173.8,614.9) (233 m, bearing 70.9 deg) and the CBD-side curve to Tank St (56 m).
//       The street builder never draws the OSM decks, and nothing else draws this one, so this module is the deck: walkable AABB chains like nbbridge.js.
//   [S] Wikipedia "Kurilpa Bridge": 470 m, deck 6.5 m between handrails, world's largest hybrid tensegrity bridge, 20 steel masts, 16 horizontal spars, 80 + 252 cables,
//       two viewing platforms, an all-weather canopy along the length (secondary tensegrity), programmable LED lighting. Oasys / Structurae: masts up to ~30 m long, spars up to 23 m.
//   [I] mast positions, lean, lengths, spar levels, cable fans, canopy panels, deck heights (south ramp rises from the ground to RL 9, the span climbs to the high CBD bank) and colours.
//       No Google 3D tile data is used.
//   structure  one merged vertex-coloured mesh: deck girder + slab, balustrades, piers, 20 white masts in 7 pods, 16 spars, the cable web, canopy panels, the ramp disc canopy
//   lights     one unlit HDR mesh (follows tod glow.fixtures; off by day): LED edge strips, floor discs, mast / spar tip lamps
// Walkable: the deck is a chain of thin AABB colliders (y1 = walking surface); balustrades are AABB chains 2.3 m above the deck (visual rail 1.2 m); piers are circles.
// Masts stand on outriggers beyond the rail, so they have no colliders and cannot block the deck.
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const COL = new Map(), colOf = (h) => { let c = COL.get(h); if (!c) { c = new THREE.Color(h); COL.set(h, c); } return c; };
const BOX = new THREE.BoxGeometry(1, 1, 1);
let BOXNI = null;
function Acc() {
  const pos = [], nor = [], col = [], v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  return {
    add(m, hex) {
      if (!BOXNI) BOXNI = BOX.toNonIndexed();
      const c = colOf(hex); nm.getNormalMatrix(m);
      const P = BOXNI.attributes.position, N = BOXNI.attributes.normal;
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); }
    },
    // one triangle (flat normal unless na/nb/nc given)
    tri(a, b, c, hex, na, nb, nc) {
      const k = colOf(hex);
      if (!na) { e1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); e2.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); n.crossVectors(e1, e2).normalize(); na = nb = nc = [n.x, n.y, n.z]; }
      for (const [p, q] of [[a, na], [b, nb], [c, nc]]) { pos.push(p[0], p[1], p[2]); nor.push(q[0], q[1], q[2]); col.push(k.r, k.g, k.b); }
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
const qy = new THREE.Quaternion(), sv = new THREE.Vector3();
function obox(acc, hex, cx, cy, cz, sx, sy, sz, yaw) { qy.setFromAxisAngle(UP, yaw); bp.set(cx, cy, cz); sv.set(sx, sy, sz); acc.add(bm.compose(bp, qy, sv), hex); }
// a tapered n-gon tube from p0 (radius r0) to p1 (radius r1), smooth radial normals, capped at the top
function tube(acc, hex, p0, p1, r0, r1, n = 8, cap = true) {
  const ax = new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]), len = ax.length(); if (len < 1e-4) return; ax.divideScalar(len);
  const a = Math.abs(ax.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : UP.clone(), u = new THREE.Vector3().crossVectors(a, ax).normalize(), w = new THREE.Vector3().crossVectors(ax, u);
  const ring = (p, r, k) => { const c = Math.cos(k * 2 * Math.PI / n), s = Math.sin(k * 2 * Math.PI / n); return [[p[0] + (u.x * c + w.x * s) * r, p[1] + (u.y * c + w.y * s) * r, p[2] + (u.z * c + w.z * s) * r], [u.x * c + w.x * s, u.y * c + w.y * s, u.z * c + w.z * s]]; };
  for (let k = 0; k < n; k++) {
    const [a0, na0] = ring(p0, r0, k), [a1, na1] = ring(p0, r0, k + 1), [b0, nb0] = ring(p1, r1, k), [b1, nb1] = ring(p1, r1, k + 1);
    acc.tri(a0, b0, a1, hex, na0, nb0, na1); acc.tri(a1, b0, b1, hex, na1, nb0, nb1);
    if (cap) acc.tri(b0, [p1[0] + ax.x * 0.02, p1[1] + ax.y * 0.02, p1[2] + ax.z * 0.02], b1, hex, [ax.x, ax.y, ax.z], [ax.x, ax.y, ax.z], [ax.x, ax.y, ax.z]);
  }
}
// a flat disc of thickness th (top + rim + underside), n sides
function disc(acc, hex, hexUnder, cx, cy, cz, r, th, n = 16) {
  const pt = (k, y) => [cx + Math.cos(k * 2 * Math.PI / n) * r, y, cz + Math.sin(k * 2 * Math.PI / n) * r];
  for (let k = 0; k < n; k++) {
    const a = pt(k, cy), b = pt(k + 1, cy), c = pt(k, cy - th), d = pt(k + 1, cy - th);
    acc.tri([cx, cy, cz], b, a, hex, [0, 1, 0], [0, 1, 0], [0, 1, 0]);
    acc.tri([cx, cy - th, cz], c, d, hexUnder, [0, -1, 0], [0, -1, 0], [0, -1, 0]);
    acc.tri(a, b, c, hex); acc.tri(b, d, c, hex);
  }
}
// a thin slab: centre c, across axis X (unit), along Z (unit), sizes (wid across, th, len along)
function slab(acc, hex, c, ex, ez, wid, th, len) {
  bx.set(ex[0], ex[1], ex[2]).normalize(); bz.set(ez[0], ez[1], ez[2]).normalize(); by.crossVectors(bz, bx).normalize();
  mFrom.makeBasis(bx, by, bz); bq.setFromRotationMatrix(mFrom); bp.set(c[0], c[1], c[2]); bs.set(wid, th, len); acc.add(bm.compose(bp, bq, bs), hex);
}
const lerpK = (pts, s) => { if (s <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (s <= pts[i][0]) { const t = (s - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]); return pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1]); } return pts[pts.length - 1][1]; };
const hash = (n) => { const x = Math.sin(n * 12.9898 + 4.1414) * 43758.5453; return x - Math.floor(x); };

export function buildKurilpa(G, L, group) {
  const t0 = performance.now();
  const stats = { draws: 0, tris: 0, ms: 0, colliders: 0, masts: 0, spars: 0, cables: 0, panels: 0, piers: 0, lamps: 0 };
  const WY = L.waterY ?? 0.3;
  const gY = (x, z) => (G.groundY ? G.groundY(x, z) : L.terrainY(x, z));
  const path = (L.map.elevatedPaths || []).find((e) => e.id === 47346485);
  if (!path || path.pts.length < 32) return { group: null, stats };
  const S = Acc(), Lt = Acc();
  const WHITE = 0xeceeef, WHITE2 = 0xdadddf, STEEL = 0x3d4146, DECK = 0x45494e, SLAB = 0xb6b3ab, CABLE = 0x4c5157, RAIL = 0xb8bec2, TOPRAIL = 0xe4e7e9, CONC = 0xc2bfb7, BEIGE = 0xd9c9a6, BEIGE2 = 0xefe6d0;
  const col = G.collision;
  const addBox = (x0, x1, z0, z1, y0, y1) => { col.addBox({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0, y1, tag: 'prop' }); stats.colliders++; };

  // ---- the polyline, resampled; arc length d (pts 0..30 = ramp loop, 30->31 = the straight river span, 31..39 = CBD curve) ----
  const P = path.pts, cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const TOT = cum[cum.length - 1], D_A = cum[30], D_B = cum[31], SPAN0 = D_B - D_A;
  const at = (d) => { d = Math.max(0, Math.min(TOT, d)); let i = 1; while (i < P.length - 1 && cum[i] < d) i++; const t = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), a = P[i - 1], b = P[i]; const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return { x: a[0] + dx * t, z: a[1] + dz * t, ux: dx / l, uz: dz / l }; };
  const yS = gY(P[0][0], P[0][1]), yE = gY(P[39][0], P[39][1]), yB = gY(P[31][0], P[31][1]) + 0.2;
  const yTop = Math.max(yE + 0.1, yB);
  const prof = [[0, yS + 0.04], [D_A, 9.0], [D_B, 9.0 + (yTop - 9.0) * (SPAN0 / (TOT - D_A)) * 1.0], [TOT, yTop]];   // ramp up to RL 9, then one even climb to the high CBD bank (RL ~24 at Tank St)
  const deckY = (d) => { const p = at(d); return Math.max(lerpK(prof, d), gY(p.x, p.z) + 0.08 * (d < 3 || d > TOT - 3 ? 0 : 1)); };
  const halfW = (d) => (d < D_A ? 2.5 : 3.25);       // ramp 5 m wide; the bridge 6.5 m between the handrails [S]
  const DEPTH = 1.0;
  const frame = (d) => { const e = at(d), y = deckY(d), w = halfW(d); return { ...e, y, w, nx: -e.uz, nz: e.ux }; };   // (nx,nz) = left of travel

  // ---- deck: visual girder + slab every ~4 m, colliders every 1.2 m ----
  const stepV = (d) => (d < D_A ? 3.2 : 5.5);
  const segs = []; for (let d = 0; d < TOT - 1e-6;) { const e = Math.min(TOT, d + stepV(d)); segs.push([d, e]); d = e; }
  for (const [d0, d1] of segs) {
    const a = frame(d0), b = frame(d1), w = (a.w + b.w);
    const low = Math.min(a.y, b.y) - Math.min(gY(a.x, a.z), gY(b.x, b.z)) < 1.4;
    member(S, low ? CONC : DECK, [a.x, a.y - 0.6, a.z], [b.x, b.y - 0.6, b.z], w - 0.7, DEPTH - 0.2);
    member(S, SLAB, [a.x, a.y - 0.08, a.z], [b.x, b.y - 0.08, b.z], w, 0.16);
  }
  const nC = Math.ceil(TOT / 1.2);
  for (let k = 0; k < nC; k++) {
    const a = frame(TOT * k / nC), b = frame(TOT * (k + 1) / nC), xs = [], zs = [];
    for (const e of [a, b]) { xs.push(e.x + e.nx * e.w, e.x - e.nx * e.w); zs.push(e.z + e.nz * e.w, e.z - e.nz * e.w); }
    addBox(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), Math.min(a.y, b.y) - 0.35, Math.max(a.y, b.y));
  }
  // ---- balustrades: glazed mesh infill + top rail, both sides; colliders 2.3 m high; skipped where the ground is level with the deck (the ramp foot, the Tank St end) ----
  const edge = (d, sd) => { const e = frame(d); return [e.x + e.nx * e.w * sd, e.y, e.z + e.nz * e.w * sd]; };
  for (const sd of [1, -1]) {
    for (let k = 0; k < segs.length; k++) {
      const [d0, d1] = segs[k], a = edge(d0, sd), b = edge(d1, sd), mx = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2;
      if (gY(mx, mz) > (a[1] + b[1]) / 2 - 0.4) continue;
      member(S, RAIL, [a[0], a[1] + 0.62, a[2]], [b[0], b[1] + 0.62, b[2]], 0.05, 0.95);
      member(S, TOPRAIL, [a[0], a[1] + 1.16, a[2]], [b[0], b[1] + 1.16, b[2]], 0.1, 0.1);
      if (k % 2 === 0) member(S, WHITE2, [a[0], a[1], a[2]], [a[0], a[1] + 1.2, a[2]], 0.09, 0.09);
    }
    for (let k = 0; k < nC; k++) {
      const a = edge(TOT * k / nC, sd), b = edge(TOT * (k + 1) / nC, sd), mx = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2;
      if (gY(mx, mz) > (a[1] + b[1]) / 2 - 0.4) continue;
      addBox(Math.min(a[0], b[0]) - 0.12, Math.max(a[0], b[0]) + 0.12, Math.min(a[2], b[2]) - 0.12, Math.max(a[2], b[2]) + 0.12, Math.min(a[1], b[1]) - 0.3, Math.max(a[1], b[1]) + 2.3); stats.colliders += 0;
    }
  }
  // ---- piers: round concrete columns under the ramp (every ~15 m) and the two river-bank piers on the span (s = 22 and 214) ----
  const pier = (d, r) => {
    const f = frame(d), g = Math.min(gY(f.x, f.z), WY) - 0.6;
    if (f.y - gY(f.x, f.z) < 2.4 && gY(f.x, f.z) > WY + 0.5) return;
    tube(S, CONC, [f.x, g, f.z], [f.x, f.y - DEPTH, f.z], r, r * 0.85, 10, false);
    obox(S, CONC, f.x, f.y - DEPTH - 0.25, f.z, f.w * 2 - 0.9, 0.5, 1.6, Math.atan2(f.ux, f.uz));
    col.addCircle({ x: f.x, z: f.z, r: r + 0.1, y0: g, y1: f.y - DEPTH, tag: 'prop' }); stats.colliders++; stats.piers++;
  };
  for (let d = 14; d < D_A - 4; d += 15) pier(d, 0.7);
  pier(D_A + 22, 1.15); pier(D_A + 214, 1.15);
  for (let d = D_B + 14; d < TOT - 6; d += 14) pier(d, 0.8);

  // ---- the masts: 20 steel tubes in 7 pods on both sides of the river span [S count 20; positions, lean, lengths I] ----
  const SA = [P[30][0], P[30][1]], SU = [(P[31][0] - P[30][0]) / (D_B - D_A), (P[31][1] - P[30][1]) / (D_B - D_A)], SN = [-SU[1], SU[0]];   // SN = left of travel (the CBD-bound deck's north side is -Z)
  const SPAN = D_B - D_A;
  const sp = (s, o) => [SA[0] + SU[0] * s + SN[0] * o, SA[1] + SU[1] * s + SN[1] * o];
  const sy = (s) => deckY(D_A + s);
  const PODS = [[18, 3, 16], [52, 3, 18], [82, 3, 21], [112, 3, 25], [142, 3, 30], [172, 3, 27], [200, 2, 22]];   // [s, masts, base length]
  const masts = [];   // {base, tip, dir, side, pod, k}
  PODS.forEach(([ps, nm, len], pi) => {
    for (let k = 0; k < nm; k++) {
      const side = k === 1 ? -1 : 1, r1 = hash(pi * 7 + k * 3 + 1), r2 = hash(pi * 5 + k * 11 + 2), r3 = hash(pi * 3 + k * 5 + 3);
      const s = ps + (k - 1) * 3.4 + (r1 - 0.5) * 2, L0 = len * (0.72 + 0.28 * (k === 1 ? 1 : r2)), out = (k === 1 ? 14 : (k === 0 ? 6 : 17)) * Math.PI / 180 * (0.7 + 0.6 * r3), al = (r2 - 0.5) * 2 * 14 * Math.PI / 180;
      const o = side * 3.95, bse = sp(s, o), by0 = sy(s) + 0.1;
      const dx = Math.sin(al), dh = Math.sin(out) * side;
      const dir = new THREE.Vector3(SU[0] * dx + SN[0] * dh, Math.cos(out) * Math.cos(al), SU[1] * dx + SN[1] * dh).normalize();
      masts.push({ base: [bse[0], by0, bse[1]], dir, len: L0, side, pod: pi, k, s, tip: [bse[0] + dir.x * L0, by0 + dir.y * L0, bse[1] + dir.z * L0], r: 0.26 + 0.1 * (L0 / 30) });
    }
  });
  const at_h = (m, h) => { const t = h / m.dir.y; return [m.base[0] + m.dir.x * t, m.base[1] + m.dir.y * t, m.base[2] + m.dir.z * t]; };
  for (const m of masts) {
    tube(S, WHITE, m.base, m.tip, m.r, m.r * 0.5, 8, true);
    tube(S, WHITE2, [m.tip[0] - m.dir.x * 0.6, m.tip[1] - m.dir.y * 0.6, m.tip[2] - m.dir.z * 0.6], [m.tip[0] + m.dir.x * 0.5, m.tip[1] + m.dir.y * 0.5, m.tip[2] + m.dir.z * 0.5], m.r * 0.62, m.r * 0.62, 8, true);   // cap
    // outrigger stub carrying the foot, from the deck edge out under the mast base, with a base plate
    const f = at(D_A + m.s), e = [m.base[0] - m.dir.x * 0, m.base[2]];
    obox(S, DECK, m.base[0] - SN[0] * m.side * 0.35, m.base[1] - 0.3, m.base[2] - SN[1] * m.side * 0.35, 1.5, 0.5, 1.5, Math.atan2(SU[0], SU[1]));
    tube(S, STEEL, [m.base[0], m.base[1] - 0.05, m.base[2]], [m.base[0], m.base[1] + 0.35, m.base[2]], m.r * 1.5, m.r * 1.2, 8, true);
    void f; void e;
    Lt.add(bm.compose(bp.set(m.tip[0] + m.dir.x * 0.6, m.tip[1] + m.dir.y * 0.6, m.tip[2] + m.dir.z * 0.6), new THREE.Quaternion(), sv.set(0.45, 0.45, 0.45)), m.pod % 2 ? 0x59d4ff : 0xffd9a0); stats.lamps++;
    stats.masts++;
  }
  // ---- spars: 16 horizontal white tubes tying mast pairs across the deck at 5-15 m [S count 16; levels I] ----
  const SPARS = [];
  for (let pi = 0; pi < PODS.length; pi++) {
    const pm = masts.filter((m) => m.pod === pi);
    const pair = (a, b, h) => { if (!a || !b) return; SPARS.push([a, b, h]); };
    pair(pm[0], pm[1], 6.5 + hash(pi) * 3); pair(pm[1], pm[2], 11 + hash(pi + 9) * 3);
    if (pi >= 3 && pi <= 5) pair(pm[0], pm[1], 14 + hash(pi + 4) * 3);
  }
  for (const [a, b, h] of SPARS.slice(0, 16)) {
    const p = at_h(a, h), q = at_h(b, h * 0.96), ex = [q[0] - p[0], 0, q[2] - p[2]], l = Math.hypot(ex[0], ex[2]) || 1;
    const p2 = [p[0] - ex[0] / l * 0.25, p[1], p[2] - ex[2] / l * 0.25], q2 = [q[0] + ex[0] / l * 0.25, q[1], q[2] + ex[2] / l * 0.25];
    member(S, WHITE, p2, q2, 0.34, 0.34); stats.spars++;
    Lt.add(bm.compose(bp.set(p[0], p[1] - 0.3, p[2]), new THREE.Quaternion(), sv.set(0.3, 0.3, 0.3)), 0xff6fd0); stats.lamps++;
  }
  // ---- the cable web: a fan from every mast tip (and mid-mast) to the deck edge, tip-to-spar and tip-to-tip links ----
  const cable = (p, q, wd = 0.06) => { member(S, CABLE, p, q, wd, wd); stats.cables++; };
  for (const m of masts) {
    for (const off of [-30, -22, -14, -7, 7, 14, 22, 30]) {
      const s = m.s + off + (hash(m.s + off) - 0.5) * 3; if (s < 0.5 || s > SPAN - 0.5) continue;
      const q = sp(s, m.side * 3.25); cable(m.tip, [q[0], sy(s) + 0.05, q[1]], 0.05 + 0.04 * hash(s));
    }
    const mid = at_h(m, m.len * 0.55 * m.dir.y);
    for (const off of [-12, -5, 5, 12]) { const s = m.s + off; if (s < 0.5 || s > SPAN - 0.5) continue; const q = sp(s, m.side * 3.25); cable(mid, [q[0], sy(s) + 0.05, q[1]], 0.045); }
  }
  for (const [a, b, h] of SPARS.slice(0, 16)) { const p = at_h(a, h), q = at_h(b, h * 0.96); cable(a.tip, q, 0.05); cable(b.tip, p, 0.05); cable(a.tip, b.tip, 0.07); }
  for (let i = 0; i + 1 < masts.length; i++) if (masts[i].pod !== masts[i + 1].pod) cable(masts[i].tip, masts[i + 1].tip, 0.06);   // pod to pod
  // ---- canopy panels: sloped beige perforated-metal planes 3 m above the walkway on posts at the outer edge, alternating sides ----
  const PAN = [[38, 1], [67, -1], [97, 1], [127, -1], [157, 1], [187, -1]];
  for (const [ps, sd] of PAN) {
    const len = 17;
    for (let q = 0; q <= 3; q++) {   // posts on the rail line, tall enough to carry the panel's high edge
      const s = ps - len / 2 + q * len / 3, pp = sp(s, sd * 3.25), y = sy(s);
      member(S, WHITE2, [pp[0], y, pp[1]], [pp[0], y + 3.9, pp[1]], 0.1, 0.1);
    }
    const c0 = sp(ps, sd * 2.0), c1 = sp(ps, sd * 3.25), yc = sy(ps) + 3.6;
    const ex = [(c1[0] - c0[0]), 0.55, (c1[1] - c0[1])], el = Math.hypot(...ex);   // across, rising towards the outer post
    slab(S, BEIGE, [c0[0] + (c1[0] - c0[0]) * 0.5, yc + 0.28, c0[1] + (c1[1] - c0[1]) * 0.5], [ex[0] / el, ex[1] / el, ex[2] / el], [SU[0], (sy(ps + 5) - sy(ps - 5)) / 10, SU[1]], 3.4, 0.1, len);
    slab(S, BEIGE2, [c0[0] + (c1[0] - c0[0]) * 0.5, yc + 0.34, c0[1] + (c1[1] - c0[1]) * 0.5], [ex[0] / el, ex[1] / el, ex[2] / el], [SU[0], (sy(ps + 5) - sy(ps - 5)) / 10, SU[1]], 3.4, 0.03, len - 0.4);
    stats.panels++;
  }
  // ---- Kurilpa Point: the disc canopy over the U-turn of the spiral ramp [S: ~20 m disc on white columns; layout I] ----
  {
    const C = [-425.5, 679.2], R = 13.2; let ymax = -1e9; const cols = [];
    for (let i = 0; i < 8; i++) { const d = 30 + i * 8.2, f = frame(d), ox = f.x - C[0], oz = f.z - C[1], l = Math.hypot(ox, oz) || 1; const x = f.x + ox / l * (f.w - 0.35), z = f.z + oz / l * (f.w - 0.35); cols.push([x, f.y, z]); ymax = Math.max(ymax, f.y); }
    const top = ymax + 4.6;
    for (const [x, y, z] of cols) { tube(S, WHITE, [x, y, z], [x, top, z], 0.17, 0.17, 8, false); }
    disc(S, BEIGE, BEIGE2, C[0], top + 0.1, C[1], R, 0.14, 20);
    tube(S, WHITE2, [C[0], top - 0.05, C[1]], [C[0], top + 0.45, C[1]], 0.3, 0.12, 8, true);
    stats.panels++;
  }
  // ---- LEDs: edge strips under the top rail, floor discs along the walkway, a soffit line (unlit mesh, night only) ----
  for (const sd of [1, -1]) for (const [d0, d1] of segs) { const a = edge(d0, sd), b = edge(d1, sd); if (gY((a[0] + b[0]) / 2, (a[2] + b[2]) / 2) > (a[1] + b[1]) / 2 - 0.4) continue; member(Lt, 0x4fd6ff, [a[0], a[1] + 0.2, a[2]], [b[0], b[1] + 0.2, b[2]], 0.05, 0.05); }
  for (let d = 2; d < TOT - 2; d += 5.5) { const f = frame(d); for (const o of [-1, 1]) { const x = f.x + f.nx * o * (f.w - 1.1), z = f.z + f.nz * o * (f.w - 1.1); obox(Lt, 0xffe2b0, x, f.y + 0.02, z, 0.4, 0.03, 0.4, 0); } }
  for (const [d0, d1] of segs) { const a = frame(d0), b = frame(d1); member(Lt, 0xb58cff, [a.x, a.y - 1.05, a.z], [b.x, b.y - 1.05, b.z], 0.14, 0.05); }

  // ---- assemble ----
  const out = new THREE.Group(); out.name = 'bne_kurilpa'; group.add(out);
  const geo = S.geo(), mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 }));
  mesh.name = 'kurilpa_structure'; mesh.castShadow = false; mesh.receiveShadow = false; out.add(mesh); stats.draws++;
  stats.tris = Math.round(geo.attributes.position.count / 3);
  if (Lt.tris()) {
    const lg = Lt.geo(), lm = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }); lm.color.setRGB(3, 3, 3);
    const lmesh = new THREE.Mesh(lg, lm); lmesh.name = 'kurilpa_lights'; lmesh.frustumCulled = false; out.add(lmesh); stats.draws++; stats.tris += Math.round(lg.attributes.position.count / 3);
    if (G.tod) G.tod.bindColor(lm, 'fixtures'); else lm.visible = false;
  }
  stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}
