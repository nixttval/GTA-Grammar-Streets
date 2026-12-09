// Kangaroo Point Green Bridge (Brisbane; opened 15 Dec 2024; 460-470 m single-mast cable-stayed pedestrian / cycle bridge, Alice St / Edward St CBD -> Kangaroo Point). Brisbane only.
// Tags: [D] data  [S] sourced (Wikipedia "Kangaroo Point Green Bridge", WSP / CaSE project notes)  [I] inferred from Commons photos (mast head-on, CBD from Kangaroo Point 2024 03, P1120806, P1120789), not measured.
//   [D] OSM elevatedPaths 1128360328 (cycleway, layer 2, 19 pts, 471 m): CBD end (973.5,968.5) -> long straight ESE->WNW river span -> Kangaroo Point landing (1376,792). The OSM outline bulges give the stilts-pavilion node (~chainage 170),
//       the mast pier (~chainage 353, ~(1267,818)) and the widened Kangaroo Point landing. Nothing else draws this deck, so this module is the deck.
//   [S] 15 Dec 2024; steel single-mast cable-stayed; main cable-stayed span ~183 m; deck 6.8 m; clearance 11.4-12.7 m over high water; mast ~95 m above the river; overwater restaurant ("stilts") at the city end.
//   [I] all-white painted steel (#e8e8e4), gold / ochre timber-look panel at the mast head, yellow-ochre top rails and shade canopies, pale concrete drum footing, light-grey stays, Y-piers under the deck, deck ~RL 13.4.
//   [D] the playable map ends at x 1174.14 (400 m 'barrier' boxes beyond): only the CBD half of the deck is walkable (colliders to x 1176); the mast and the Kangaroo Point half are a no-collider backdrop.
// structure  one merged vertex-coloured mesh;  lights  one unlit HDR mesh bound to tod glow.fixtures (off by day).
import * as THREE from 'three';

export const UP = new THREE.Vector3(0, 1, 0);
const COL = new Map(), colOf = (h) => { let c = COL.get(h); if (!c) { c = new THREE.Color(h); COL.set(h, c); } return c; };
const BOX = new THREE.BoxGeometry(1, 1, 1);
let BOXNI = null;
export function Acc() {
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
export const mFrom = new THREE.Matrix4(), bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3(), bp = new THREE.Vector3(), bs = new THREE.Vector3(), bq = new THREE.Quaternion(), bm = new THREE.Matrix4();
// a w x h x |p0p1| box from p0 to p1 (x across, horizontal; y up-ish; z along)
export function member(acc, hex, p0, p1, w, h) {
  bz.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]); const len = bz.length(); if (len < 1e-4) return; bz.divideScalar(len);
  if (Math.abs(bz.y) > 0.95) bx.set(1, 0, 0); else bx.crossVectors(UP, bz); bx.normalize();
  by.crossVectors(bz, bx);
  mFrom.makeBasis(bx, by, bz); bq.setFromRotationMatrix(mFrom); bp.set((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2); bs.set(w, h, len);
  acc.add(bm.compose(bp, bq, bs), hex);
}
const qy = new THREE.Quaternion(), sv = new THREE.Vector3();
export function obox(acc, hex, cx, cy, cz, sx, sy, sz, yaw) { qy.setFromAxisAngle(UP, yaw); bp.set(cx, cy, cz); sv.set(sx, sy, sz); acc.add(bm.compose(bp, qy, sv), hex); }
// a tapered n-gon tube from p0 (radius r0) to p1 (radius r1), smooth radial normals, capped at the top
export function tube(acc, hex, p0, p1, r0, r1, n = 8, cap = true) {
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
export function disc(acc, hex, hexUnder, cx, cy, cz, r, th, n = 16) {
  const pt = (k, y) => [cx + Math.cos(k * 2 * Math.PI / n) * r, y, cz + Math.sin(k * 2 * Math.PI / n) * r];
  for (let k = 0; k < n; k++) {
    const a = pt(k, cy), b = pt(k + 1, cy), c = pt(k, cy - th), d = pt(k + 1, cy - th);
    acc.tri([cx, cy, cz], b, a, hex, [0, 1, 0], [0, 1, 0], [0, 1, 0]);
    acc.tri([cx, cy - th, cz], c, d, hexUnder, [0, -1, 0], [0, -1, 0], [0, -1, 0]);
    acc.tri(a, b, c, hex); acc.tri(b, d, c, hex);
  }
}
// a thin slab: centre c, across axis X (unit), along Z (unit), sizes (wid across, th, len along)
export function slab(acc, hex, c, ex, ez, wid, th, len) {
  bx.set(ex[0], ex[1], ex[2]).normalize(); bz.set(ez[0], ez[1], ez[2]).normalize(); by.crossVectors(bz, bx).normalize();
  mFrom.makeBasis(bx, by, bz); bq.setFromRotationMatrix(mFrom); bp.set(c[0], c[1], c[2]); bs.set(wid, th, len); acc.add(bm.compose(bp, bq, bs), hex);
}
export const lerpK = (pts, s) => { if (s <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (s <= pts[i][0]) { const t = (s - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]); return pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1]); } return pts[pts.length - 1][1]; };
export const hash = (n) => { const x = Math.sin(n * 12.9898 + 4.1414) * 43758.5453; return x - Math.floor(x); };

// resampling of an OSM polyline [[x,z],...]: arc length cum, at(d) -> {x,z,ux,uz}, nearest(x,z) -> d
export function makePath(P) {
  const cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const TOT = cum[cum.length - 1];
  const at = (d) => { d = Math.max(0, Math.min(TOT, d)); let i = 1; while (i < P.length - 1 && cum[i] < d) i++; const t = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), a = P[i - 1], b = P[i]; const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return { x: a[0] + dx * t, z: a[1] + dz * t, ux: dx / l, uz: dz / l }; };
  const nearest = (x, z) => { let bd = 0, bb = 1e18; for (let d = 0; d <= TOT; d += 0.5) { const p = at(d), q = (p.x - x) ** 2 + (p.z - z) ** 2; if (q < bb) { bb = q; bd = d; } } return bd; };
  return { cum, TOT, at, nearest };
}
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export { smooth };

const WHITE = 0xe8e8e4, WHITE2 = 0xd8d9d6, GOLD = 0xc8a060, CONC = 0xc9c9c4, DECKTOP = 0xb4b4b0, YEL = 0xd8a830, GLASS = 0xa9bfc4, TIMBER = 0xb98a4a, STAY = 0xcfd2d6, PAD = 0x9c9c98;
const PLAYABLE_X = 1176;   // colliders stop where the 400 m barrier boxes begin (x 1174.14)

export function buildKPBridge(G, L, group) {
  const t0 = performance.now();
  const stats = { draws: 0, tris: 0, ms: 0, colliders: 0, walls: 0, piers: 0, stays: 0, walkableTo: 0 };
  const WY = L.waterY ?? 0.3;
  const gY = (x, z) => (G.groundY ? G.groundY(x, z) : L.terrainY(x, z));
  const path = (L.map.elevatedPaths || []).find((e) => e.id === 1128360328);
  if (!path || path.pts.length < 15) return { group: null, stats };
  const S = Acc(), Lt = Acc(), col = G.collision;
  const addBox = (x0, x1, z0, z1, y0, y1) => { col.addBox({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0, y1, tag: 'prop' }); stats.colliders++; };
  const addWallToward = (a, b, ref, y0, y1) => {   // a thin collider wall whose outward side is the one facing `ref`
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; let nx = dz / l, nz = -dx / l;
    if ((ref[0] - a[0]) * nx + (ref[1] - a[1]) * nz < 0) { nx = -nx; nz = -nz; }
    col.addWall({ ax: a[0], az: a[1], bx: b[0], bz: b[1], nx, nz, y0, y1, tag: 'prop' }); stats.walls++;
  };
  const { TOT, at, nearest } = makePath(path.pts);
  const dM = nearest(1267, 818), dP = nearest(1121, 927);          // mast pier, stilts pavilion [D: OSM outline bulges]
  const yStart = gY(path.pts[0][0], path.pts[0][1]), yEnd = gY(path.pts[path.pts.length - 1][0], path.pts[path.pts.length - 1][1]);
  const DECKY = 13.4;   // [I] RL of the river-span deck (clearance 11.4-12.7 + high water + deck depth)
  const prof = [[0, yStart + 0.04], [115, DECKY], [TOT - 85, DECKY], [TOT, Math.max(yEnd + 0.12, 5)]];
  const deckY = (d) => { const p = at(d); return Math.max(lerpK(prof, d), gY(p.x, p.z) + 0.06); };
  const HW = 3.4;                                                      // [S] 6.8 m deck
  const PAVL = 6.5, PAVH = 14;                                          // stilts pavilion platform: extra 6.5 m to the left, 28 m long [D outline 28 m]
  const wl = (d) => HW + PAVL * (1 - smooth(PAVH, PAVH + 5, Math.abs(d - dP)));
  const frame = (d) => { const e = at(d), y = deckY(d); return { ...e, y, wl: wl(d), wr: HW, nx: -e.uz, nz: e.ux }; };
  const pt = (f, o, dy = 0) => [f.x + f.nx * o, f.y + dy, f.z + f.nz * o];   // o > 0 left of travel

  // ---- deck: white steel girder + concrete slab every 3 m ----
  const STEP = 3, segs = [];
  for (let d = 0; d < TOT - 1e-6;) { const e = Math.min(TOT, d + STEP); segs.push([d, e]); d = e; }
  for (const [d0, d1] of segs) {
    const a = frame(d0), b = frame(d1), off = (a.wl - a.wr + b.wl - b.wr) / 4, w = (a.wl + a.wr + b.wl + b.wr) / 2;
    const low = Math.min(a.y, b.y) - Math.min(gY(a.x, a.z), gY(b.x, b.z)) < 1.4;
    member(S, low ? CONC : WHITE, pt(a, off, -0.75), pt(b, off, -0.75), w - 0.5, 1.0);
    member(S, DECKTOP, pt(a, off, -0.1), pt(b, off, -0.1), w, 0.2);
  }
  // walkable colliders: 1 m pitch, only where the playable map exists
  const nC = Math.ceil(TOT / 1.0);
  for (let k = 0; k < nC; k++) {
    const a = frame(TOT * k / nC), b = frame(TOT * (k + 1) / nC), xs = [], zs = [];
    for (const e of [a, b]) { xs.push(e.x + e.nx * e.wl, e.x - e.nx * e.wr); zs.push(e.z + e.nz * e.wl, e.z - e.nz * e.wr); }
    const x0 = Math.min(...xs); if (x0 > PLAYABLE_X) break;
    addBox(x0, Math.max(...xs), Math.min(...zs), Math.max(...zs), Math.min(a.y, b.y) - 0.35, Math.max(a.y, b.y));
    stats.walkableTo = Math.max(stats.walkableTo, TOT * (k + 1) / nC);
  }
  // ---- balustrades: ochre top rail + mid rail + white posts; colliders = thin walls facing the deck ----
  for (const sd of [1, -1]) {
    const offOf = (f) => (sd > 0 ? f.wl : -f.wr);
    for (let k = 0; k < segs.length; k++) {
      const [d0, d1] = segs[k], a = frame(d0), b = frame(d1), pa = pt(a, offOf(a)), pb = pt(b, offOf(b)), mx = (pa[0] + pb[0]) / 2, mz = (pa[2] + pb[2]) / 2;
      if (gY(mx, mz) > (pa[1] + pb[1]) / 2 - 0.4) continue;
      member(S, TIMBER, [pa[0], pa[1] + 1.1, pa[2]], [pb[0], pb[1] + 1.1, pb[2]], 0.09, 0.07);
      member(S, WHITE2, [pa[0], pa[1] + 0.45, pa[2]], [pb[0], pb[1] + 0.45, pb[2]], 0.04, 0.5);
      if (k % 2 === 0) member(S, WHITE, pa, [pa[0], pa[1] + 1.1, pa[2]], 0.08, 0.08);
      if (Math.min(pa[0], pb[0]) <= PLAYABLE_X) {
        const ref = pt(a, 0), ref2 = pt(b, 0);
        addWallToward([pa[0], pa[2]], [pb[0], pb[2]], [(ref[0] + ref2[0]) / 2, (ref[2] + ref2[2]) / 2], Math.min(pa[1], pb[1]) - 0.3, Math.max(pa[1], pb[1]) + 2.3);
      }
      member(Lt, 0xfff0c8, [pa[0], pa[1] + 0.28, pa[2]], [pb[0], pb[1] + 0.28, pb[2]], 0.05, 0.05);
    }
  }
  // ---- Y-piers to the river bed (piers need y0 <= -3) ----
  const BED = -3.6;
  const pier = (d, r, big = false) => {
    const f = frame(d), g = gY(f.x, f.z);
    if (f.y - g < 3 && g > WY + 0.5) return;   // on the bank: the ramp sits on the ground
    const bot = Math.min(g, WY) - 1.1 > BED ? BED : Math.min(g, WY) - 1.1;
    const yt = f.y - 1.2;
    if (g < WY + 0.5) tube(S, CONC, [f.x, bot, f.z], [f.x, WY + 0.9, f.z], r * 1.7, r * 1.5, 12, true);   // footing drum
    tube(S, WHITE, [f.x, WY + 0.8, f.z], [f.x, yt - 2.4, f.z], r, r * 0.8, 10, false);
    for (const sd of [1, -1]) tube(S, WHITE, [f.x, yt - 2.6, f.z], pt(f, sd * 3.0, -1.2), r * 0.55, r * 0.45, 8, true);
    obox(S, WHITE, f.x + f.nx * (f.wl - f.wr) / 2, yt + 0.1, f.z + f.nz * (f.wl - f.wr) / 2, 1.8, 0.9, f.wl + f.wr - 0.6, Math.atan2(f.ux, f.uz) + 0);
    if (f.x < PLAYABLE_X) col.addCircle({ x: f.x, z: f.z, r: r * 1.5, y0: bot, y1: yt - 0.2, tag: 'prop' });
    stats.piers++;
  };
  for (const d of [52, 112]) pier(d, 0.95);
  pier(dP, 1.25);
  for (const d of [dM + 62, dM + 100]) if (d < TOT - 10) pier(d, 0.95);
  // ---- stilts pavilion [S overwater restaurant ~100 seats; D node]: white glazed 2-storey box, canopy roof, left of the deck ----
  {
    const L0 = 28, off0 = HW + 0.4, off1 = HW + PAVL - 0.5, mid = (off0 + off1) / 2, wd = off1 - off0, f = frame(dP), yaw = Math.atan2(f.ux, f.uz), H = 5.6;
    const c = pt(f, mid);
    obox(S, GLASS, c[0], f.y + H / 2 + 0.05, c[2], wd, H - 0.1, L0, yaw);
    obox(S, WHITE, c[0], f.y + H + 0.2, c[2], wd + 2.4, 0.4, L0 + 2.4, yaw);                       // canopy roof
    obox(S, WHITE, c[0], f.y + H * 0.5 + 0.05, c[2], wd + 0.25, 0.3, L0 + 0.25, yaw);            // mid-floor band
    for (let i = 0; i <= 7; i++) { const s = -L0 / 2 + i * L0 / 7; for (const o of [off0, off1]) { const e = at(dP + s), ff = { ...e, y: f.y, nx: -e.uz, nz: e.ux }; const p = pt(ff, o); member(S, WHITE, [p[0], f.y, p[2]], [p[0], f.y + H, p[2]], 0.22, 0.22); } }
    const A = [at(dP - L0 / 2), at(dP + L0 / 2)], fa = { ...A[0], y: f.y, nx: -A[0].uz, nz: A[0].ux }, fb = { ...A[1], y: f.y, nx: -A[1].uz, nz: A[1].ux };
    const c00 = pt(fa, off0), c01 = pt(fa, off1), c10 = pt(fb, off0), c11 = pt(fb, off1), y0 = f.y - 0.3, y1 = f.y + H;
    const mm = (p) => [p[0], p[2]];
    addWallToward(mm(c00), mm(c10), mm(pt(f, 0)), y0, y1);            // walkway face
    addWallToward(mm(c00), mm(c01), mm(pt(fa, -8)), y0, y1);          // CBD end face
    addWallToward(mm(c10), mm(c11), mm(pt(fb, 8)), y0, y1);           // KP end face
    addWallToward(mm(c01), mm(c11), mm(pt(f, off1 + 4)), y0, y1);     // outer face
    // lamps: warm glow behind the glazing
    obox(Lt, 0xffe2b0, c[0], f.y + 1.3, c[2], wd - 0.4, 0.12, L0 - 0.6, yaw); obox(Lt, 0xffe2b0, c[0], f.y + 4.0, c[2], wd - 0.4, 0.12, L0 - 0.6, yaw);
  }
  // ---- yellow shade canopies (two nodes: chainage ~48 and ~397) [I] ----
  for (const [dc, sd] of [[48, 1], [397, 1]]) {
    const n = 4, len = 16;
    for (let q = 0; q < n; q++) { const s = dc - len / 2 + q * len / (n - 1), e = at(s), f = { ...e, y: deckY(s), nx: -e.uz, nz: e.ux }; const p = pt(f, sd * HW); member(S, WHITE, [p[0], f.y, p[2]], [p[0], f.y + 3.9, p[2]], 0.12, 0.12); }
    const e = at(dc), f = { ...e, y: deckY(dc), nx: -e.uz, nz: e.ux }, c = pt(f, sd * (HW - 1.3), 3.95), yaw = Math.atan2(e.ux, e.uz);
    obox(S, YEL, c[0], c[1], c[2], 3.8, 0.1, len + 1.2, yaw);
    obox(S, WHITE, c[0] + f.nx * sd * 1.95, c[1] - 0.05, c[2] + f.nz * sd * 1.95, 0.12, 0.25, len + 1.2, yaw);
    obox(S, WHITE, c[0] - f.nx * sd * 1.95, c[1] - 0.05, c[2] - f.nz * sd * 1.95, 0.12, 0.25, len + 1.2, yaw);
  }
  // ---- the mast [S ~95 m above the river, single mast near the Kangaroo Point side; I: two white legs 12 m apart at the base joined by a cross-tie, gold head panel] ----
  {
    const f = frame(dM), yTop = 95, yBase = f.y, LEAN = 9;
    // pier: drum footing in the river + tapered column + Y arms
    const g = gY(f.x, f.z), bot = Math.min(g, WY) - 1.1 > BED ? BED : Math.min(g, WY) - 1.1;
    tube(S, CONC, [f.x, bot, f.z], [f.x, WY + 2.4, f.z], 7.2, 6.4, 18, true);
    tube(S, WHITE, [f.x, WY + 2.3, f.z], [f.x, f.y - 3.2, f.z], 4.2, 3.0, 14, false);
    for (const sd of [1, -1]) tube(S, WHITE, [f.x, f.y - 3.4, f.z], pt(f, sd * 6.2, -0.3), 1.4, 1.0, 8, true);
    obox(S, WHITE, f.x, f.y - 0.55, f.z, 3.2, 1.0, 14, Math.atan2(f.ux, f.uz));
    const leg = (sd) => {
      const b = pt(f, sd * 6.2, 0), top = [f.x + f.ux * LEAN + f.nx * sd * 0.8, yTop - 12, f.z + f.uz * LEAN + f.nz * sd * 0.8];
      return { b, top, at: (h) => { const t = (h - b[1]) / (top[1] - b[1]); return [b[0] + (top[0] - b[0]) * t, h, b[2] + (top[2] - b[2]) * t]; } };
    };
    const legs = [leg(1), leg(-1)];
    for (const lg of legs) tube(S, WHITE, [lg.b[0], lg.b[1] - 0.5, lg.b[2]], lg.top, 1.55, 0.85, 10, true);
    // cross-tie ~25 m above the deck, and a second light one near the head
    for (const h of [yBase + 26, yBase + 52]) member(S, WHITE, legs[0].at(h), legs[1].at(h), 0.9, 1.1);
    // head: legs join in one block with the gold panel
    const hc = [f.x + f.ux * LEAN, yTop - 6, f.z + f.uz * LEAN], yaw = Math.atan2(f.ux, f.uz);
    obox(S, WHITE, hc[0], hc[1], hc[2], 3.0, 12, 2.6, yaw);
    obox(S, GOLD, hc[0] - f.ux * 1.35, hc[1] + 0.5, hc[2] - f.uz * 1.35, 2.2, 9.5, 0.2, yaw);
    obox(S, GOLD, hc[0] + f.ux * 1.35, hc[1] + 0.5, hc[2] + f.uz * 1.35, 2.2, 9.5, 0.2, yaw);
    tube(S, WHITE, [hc[0], yTop - 0.2, hc[2]], [hc[0], yTop + 3, hc[2]], 0.5, 0.05, 6, true);
    // stays: 8 per side to the CBD span (anchors 22..165 m back), 6 per side back-stays to the Kangaroo Point side
    const cable = (p, q, w = 0.13) => { member(S, STAY, p, q, w, w); stats.stays++; };
    legs.forEach((lg, li) => {
      const sd = li === 0 ? 1 : -1;
      for (let i = 0; i < 8; i++) { const h = 52 + i * 5.3, d = dM - (22 + i * 20.5), fa = frame(d); cable(lg.at(h), pt(fa, sd * HW, 0.15)); }
      for (let i = 0; i < 6; i++) { const h = 56 + i * 6.2, d = dM + 14 + i * 9, fa = frame(Math.min(d, TOT - 1)); cable(lg.at(h), pt(fa, sd * HW, 0.15), 0.12); }
    });
    Lt.add(bm.compose(bp.set(hc[0], hc[1] + 2, hc[2]), qy.set(0, 0, 0, 1), sv.set(3.2, 9, 2.8)), 0xffd9a0);
    for (const lg of legs) obox(Lt, 0xe8f0ff, lg.b[0], lg.b[1] + 1.0, lg.b[2], 1.2, 0.25, 1.2, 0);
  }
  // ---- Kangaroo Point landing: the deck ends on the clamped cliff-top ground; a short concrete abutment ----
  { const f = frame(TOT); obox(S, CONC, f.x, f.y - 1.0, f.z, f.wl + f.wr, 1.2, 3, Math.atan2(f.ux, f.uz)); }
  // ---- LED under the deck edge (night) ----
  for (const [d0, d1] of segs) { const a = frame(d0), b = frame(d1), off = (a.wl - a.wr + b.wl - b.wr) / 4; member(Lt, 0x9fd8ff, pt(a, off, -1.28), pt(b, off, -1.28), 0.12, 0.05); }

  // ---- assemble ----
  const out = new THREE.Group(); out.name = 'bne_kpbridge'; group.add(out);
  const geo = S.geo(), mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 }));
  mesh.name = 'kpbridge_structure'; out.add(mesh); stats.draws++;
  stats.tris = Math.round(geo.attributes.position.count / 3);
  if (Lt.tris()) {
    const lg = Lt.geo(), lm = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }); lm.color.setRGB(3, 3, 3);
    const lmesh = new THREE.Mesh(lg, lm); lmesh.name = 'kpbridge_lights'; lmesh.frustumCulled = false; out.add(lmesh); stats.draws++; stats.tris += Math.round(lg.attributes.position.count / 3);
    if (G.tod) G.tod.bindColor(lm, 'fixtures'); else lm.visible = false;
  }
  stats.dM = Math.round(dM); stats.dP = Math.round(dP); stats.total = Math.round(TOT);
  stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}
