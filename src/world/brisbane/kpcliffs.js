// Kangaroo Point Cliffs (Brisbane only; ?level=city never loads it): the ~18 m quarried Brisbane-tuff face on the east bank, opposite the
// City Botanic Gardens / CBD, with the cliff-top park, the base boardwalk / river path and the climbers' ropes.
// Sources: map.json (OSM cliff way 27787884, the "Kangaroo Point Cliffs" / "Kangaroo Point Park" polygons, River Terrace), the 2 m ground DEM
// (whose steep lip at x ~1316-1324 for z 1190-1500 is the real face smoothed into a gravel slope, and which stops at x 1328 / z 1752),
// Wikipedia "Kangaroo Point Cliffs" (Queensland Heritage Register 602400, 18 m, Brisbane tuff quarried 1826-1976, floodlit at night, base
// parkland with BBQs / boardwalk, climbing and abseiling). Colours, layering, ledges and the climbers are inferred; no Google 3D tile data.
// Everything here is a BACKDROP past the playable edge (x 1174): no colliders, and since terrainY clamps beyond the field the module draws its
// own face, cliff-top plateau (with the end skirts) and, where there is no DEM, the foot strip.
//   structure  one merged flat-shaded vertex-coloured mesh: face (layered pinkish-grey tuff, jagged blocks, ledges, dark streaks), plateau,
//              top path, base boardwalk / path, rails, posts, lamp poles, climbers and ropes
//   lights     one unlit HDR mesh: lamp heads + base floodlights; colour follows tod glow.fixtures (off and not drawn by day)
//   trees      G.bneTrees instances along the cliff top (never blobs)
import * as THREE from 'three';

const COL = new Map(), colOf = (h) => { let c = COL.get(h); if (!c) { c = new THREE.Color(h); COL.set(h, c); } return c; };
const NI = new WeakMap(), ni = (g) => { let q = NI.get(g); if (!q) { q = g.index ? g.toNonIndexed() : g; NI.set(g, q); } return q; };
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const sstep = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const vn = (x, sd) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i, sd) * (1 - u) + hash(i + 1, sd) * u; };
const vn2 = (x, y, sd) => { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), h = (a, b) => hash(a + b * 37.7, sd); return (h(i, j) * (1 - ux) + h(i + 1, j) * ux) * (1 - uy) + (h(i, j + 1) * (1 - ux) + h(i + 1, j + 1) * ux) * uy; };
const lerpK = (pts, z) => { if (z <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (z <= pts[i][0]) { const t = (z - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]); return pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1]); } return pts[pts.length - 1][1]; };
function Acc() {
  const pos = [], nor = [], col = [], v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3(), tmp = new THREE.Color();
  const push = (p, nx, ny, nz, c) => { pos.push(p[0], p[1], p[2]); nor.push(nx, ny, nz); col.push(c.r, c.g, c.b); };
  return {
    add(g, m, hex) {
      const gg = ni(g), c = typeof hex === 'number' ? colOf(hex) : hex; nm.getNormalMatrix(m);
      const P = gg.attributes.position, N = gg.attributes.normal;
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); }
    },
    // flat triangle, wound so its normal points to the side of `hint`; colour is a hex or a THREE.Color
    tri(a, b, c, hex, hint) {
      const cc = typeof hex === 'number' ? colOf(hex) : hex, e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      if (hint && nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) { const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; }
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      push(a, nx, ny, nz, cc); push(b, nx, ny, nz, cc); push(c, nx, ny, nz, cc);
    },
    // flat-normal triangle with a colour at each vertex (the rock face: no per-tile edges)
    triC(a, b, c, ca, cb, cc, hint) {
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      if (hint && nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) { let t = b; b = c; c = t; t = cb; cb = cc; cc = t; nx = -nx; ny = -ny; nz = -nz; }
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      push(a, nx, ny, nz, ca); push(b, nx, ny, nz, cb); push(c, nx, ny, nz, cc);
    },
    quadC(a, b, c, d, ca, cb, cc, cd, hint) { this.triC(a, b, c, ca, cb, cc, hint); this.triC(a, c, d, ca, cc, cd, hint); },
    quad(a, b, c, d, hex, hint) { this.tri(a, b, c, hex, hint); this.tri(a, c, d, hex, hint); },
    tint(hex, k, r = 0, g = 0, b = 0) { const c = colOf(hex); return tmp.clone().setRGB(Math.min(1, c.r * k + r), Math.min(1, c.g * k + g), Math.min(1, c.b * k + b)); },
    geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; },
    tris: () => pos.length / 9,
  };
}
const BOX = new THREE.BoxGeometry(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);
const mFrom = new THREE.Matrix4(), bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3(), bp = new THREE.Vector3(), bs = new THREE.Vector3(), bq = new THREE.Quaternion();
function member(acc, hex, p0, p1, w, h) {
  bz.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]); const len = bz.length(); if (len < 1e-4) return; bz.divideScalar(len);
  if (Math.abs(bz.y) > 0.95) bx.crossVectors(new THREE.Vector3(0, 0, 1), bz); else bx.crossVectors(UP, bz); bx.normalize();
  by.crossVectors(bz, bx);
  mFrom.makeBasis(bx, by, bz); bq.setFromRotationMatrix(mFrom); bp.set((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2); bs.set(w, h, len);
  acc.add(BOX, new THREE.Matrix4().compose(bp, bq, bs), hex);
}
const M4 = (x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), new THREE.Vector3(sx, sy, sz));

export function buildKPCliffs(G, L, group) {
  const t0 = performance.now(), Ty = L.terrainY, WY = L.waterY ?? 0.3;
  const stats = { draws: 0, tris: 0, ms: 0, cols: 0, faceTris: 0, lamps: 0, floods: 0, climbers: 0, trees: 0, lengthM: 0 };
  const way = L.map.walls.find((w) => w.id === 27787884);
  if (!way) return { group: null, stats };
  const Tc = (x, z) => Ty(Math.min(x, 1328), Math.min(z, 1752));   // the DEM stops at x 1328 / z 1752
  // ---- 1. the face base line: the DEM lip for the northern reach (z 1192..1484), the OSM line (set 5 m out) for the southern ----
  const ctl = [];
  { let prev = 1316; const raw = [];
    for (let z = 1192; z <= 1514; z += 3) { let xl = null; for (let x = 1296; x <= 1330; x += 2) if (Tc(x, z) > 1 && Tc(x - 2, z) < -1) { xl = x - 2 + 0.5; break; } raw.push(xl); }
    for (let i = 0; i < raw.length; i++) { if (raw[i] == null) raw[i] = prev; else prev = raw[i]; }
    for (let i = 0; i < raw.length; i++) { let s = 0, n = 0; for (let k = -4; k <= 4; k++) { const j = Math.max(0, Math.min(raw.length - 1, i + k)); s += raw[j]; n++; } ctl.push([s / n, 1192 + i * 3]); } }
  const wp = way.pts, osm = [];
  for (let i = 0; i < wp.length; i++) {
    if (wp[i][1] < 1556) continue;
    const a = wp[Math.max(0, i - 1)], b = wp[Math.min(wp.length - 1, i + 1)]; let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    osm.push([wp[i][0] + -tz * 5, wp[i][1] + tx * 5]);
  }
  // the join (z ~1515-1556: the DEM has an inlet there): an S-curve from the end of the DEM lip to the first OSM point, so the base line bends instead of cutting a straight chord
  { const a = ctl[ctl.length - 1], b = osm[0];
    for (let k = 1; k <= 6; k++) { const u = k / 7, z = a[1] + (b[1] - a[1]) * u; ctl.push([a[0] + (b[0] - a[0]) * sstep(u), z]); } }
  for (const q of osm) ctl.push(q);
  // resample every ~3 m, then smooth
  let pts = [];
  for (let i = 0; i < ctl.length - 1; i++) {
    const a = ctl[i], b = ctl[i + 1], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(d / 3));
    for (let k = 0; k < n; k++) pts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  }
  pts.push(ctl[ctl.length - 1]);
  for (let pass = 0; pass < 3; pass++) { const q = pts.map((p) => p.slice()); for (let i = 3; i < pts.length - 3; i++) { let sx = 0, sz = 0; for (let k = -3; k <= 3; k++) { sx += pts[i + k][0]; sz += pts[i + k][1]; } q[i] = [sx / 7, sz / 7]; } pts = q; }
  const N = pts.length; stats.cols = N;
  // tangent (south) and the outward (river-side, west) normal n = (-tz, tx)
  const S = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N - 1, i + 1)]; let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; return { x: p[0], z: p[1], tx, tz, nx: -tz, nz: tx }; });
  for (let i = 1; i < N; i++) stats.lengthM += Math.hypot(S[i].x - S[i - 1].x, S[i].z - S[i - 1].z);
  stats.lengthM = Math.round(stats.lengthM);
  const smooth = (arr, w) => arr.map((_, i) => { let s = 0, n = 0; for (let k = -w; k <= w; k++) { const j = i + k; if (j < 0 || j >= arr.length) continue; s += arr[j]; n++; } return s / n; });
  // ---- 2. heights: foot yf and top yt per column ----
  const TBL = [[1190, 9], [1230, 13], [1290, 19], [1330, 21], [1440, 21], [1500, 20], [1580, 19.5]];
  const Wp = (z) => 40 + 50 * (1 - sstep((z - 1470) / 110));      // cliff-top plateau width
  let yf = S.map((s) => {
    if (s.z < 1470) return 0.8;
    const fx = s.x + s.nx * 1, fz = s.z + s.nz * 1;
    const dem = Math.max(0.8, Tc(fx, fz));
    if (s.z <= 1752) return dem;
    return dem + (4 - dem) * sstep((s.z - 1752) / 110);
  });
  yf = smooth(yf, 6);
  let yt = S.map((s, i) => {
    const w = sstep((s.z - 1580) / 80), a = lerpK(TBL, s.z), b = yf[i] + 15;
    let y = (1 - w) * a + w * b;
    if (s.z < 1620) { let m = -9; for (let v = 0; v <= 40; v += 4) m = Math.max(m, Tc(s.x - s.nx * v, s.z - s.nz * v)); y = Math.max(y, m + 0.8); }
    return y;
  });
  yt = smooth(yt, 3);
  // ---- 3. the face: weathered tuff. Vertical pillars with sparse recessed joints, a few irregular ledges (heights and recess drift along the
  // face, pinching out in places), a continuous grey-pink palette from low-frequency noise, vertex-coloured so there are no tile edges ----
  const A = Acc();
  const NR = 12, LEDGE = [4, 8];
  const GP = colOf(0x857a74), WM = colOf(0x9a8678), OLIVE = 0x4f5c36;
  const rowT = (i) => { const L1 = 0.30 + 0.15 * vn(i / 9, 31), L2 = 0.62 + 0.16 * vn(i / 11, 37), m = (L2 - L1) / 3; return [0, 0.1, 0.2, L1, L1, L1 + m, L1 + 2 * m, L2, L2, L2 + (1 - L2) * 0.45, L2 + (1 - L2) * 0.8, 1]; };
  // streak strength per column: broad dark runs, smoothed
  let st = S.map((_, i) => (hash(Math.floor(i / 6), 5) < 0.15 ? 1 : 0));
  for (let pass = 0; pass < 2; pass++) st = st.map((_, i) => (st[Math.max(0, i - 1)] + st[i] * 2 + st[Math.min(N - 1, i + 1)]) / 4);
  const P = [], TOP = [], OUT = [], CV = [], TT = [];   // P[i][j] = vertex, CV colour, TOP[i] = rim, OUT[i] = outermost offset
  for (let i = 0; i < N; i++) {
    const s = S[i], H = yt[i] - yf[i], pil = Math.floor(i / 4), T = rowT(i), col = [], cc = [];
    const po = (hash(pil, 71) - 0.5) * 0.7, joint = i % 4 === 0 && hash(pil, 73) < 0.55, jrec = joint ? 0.5 + 0.5 * hash(pil, 74) : 0;
    let rec = 0, outer = -9;
    for (let j = 0; j < NR; j++) {
      const t = T[j], isL = LEDGE.includes(j);
      if (isL) { const e = vn(i / 7, 50 + j), amt = e < 0.2 ? 0 : (0.3 + 1.1 * (e - 0.2) / 0.8) * Math.min(1, H / 14); rec += amt; }
      const o = (j === 0 ? 0.1 * (hash(pil, 72) - 0.5) : po + (vn(i / 2.5, 80 + j) - 0.5) * 0.2 - jrec) - rec;
      const y = yf[i] + t * H + (j > 0 && j < NR - 1 && !isL ? (hash(i, j) - 0.5) * 0.1 : 0);
      col.push([s.x + s.nx * o, y, s.z + s.nz * o]); if (o > outer) outer = o;
      // vertex colour: grey-pink base drifting to a warm tint by smooth noise, low-frequency brightness, tapered streaks, dark joints, damp base
      const n = vn2(s.z / 10, t * 3, 90), mix = 0.35 * vn2(s.z / 23, t * 2, 91);
      let k = (0.8 + 0.4 * n) * (0.93 + 0.14 * vn(i / 1.5, 95)) + (hash(i, j) - 0.5) * 0.06, r = 0, g = 0;
      if (j === 3 || j === 7) k *= 0.78; else if (j === 4 || j === 8) k *= 0.88;   // shadow under each ledge and in the back of its tread
      if (t > 0.1) { const sk = st[i] * (0.45 + 0.55 * t); k *= 1 - 0.2 * sk; r += 0.015 * sk; }
      if (joint && j > 0) k *= 0.62;
      if (t < 0.12) { k *= 0.8; g += 0.01; }
      cc.push(new THREE.Color(Math.min(1, (GP.r + (WM.r - GP.r) * mix) * k + r), Math.min(1, (GP.g + (WM.g - GP.g) * mix) * k + g), Math.min(1, (GP.b + (WM.b - GP.b) * mix) * k)));
    }
    // keep ledge pairs at the same height
    for (const j of LEDGE) col[j][1] = col[j - 1][1];
    P.push(col); CV.push(cc); TT.push(T); OUT.push(outer);
    TOP.push([col[NR - 1][0], col[NR - 1][1], col[NR - 1][2]]);
  }
  for (let i = 0; i < N - 1; i++) {
    const s = S[i], hint = [s.nx, 0.6, s.nz];
    for (let j = 0; j < NR - 1; j++) {
      const a = P[i][j], bb = P[i + 1][j], cc = P[i + 1][j + 1], d = P[i][j + 1];
      if (LEDGE.includes(j + 1)) {   // the ledge top: mostly bare grey rock, a little darker olive turf
        const c = hash(Math.floor(i / 3), j + 1) < 0.2 ? A.tint(OLIVE, 0.9 + hash(i, j) * 0.3) : A.tint(0x6f6761, 0.9 + hash(i, j) * 0.2);
        if (Math.abs(a[0] - d[0]) + Math.abs(a[2] - d[2]) > 0.03) A.quad(a, bb, cc, d, c, hint);
      } else A.quadC(a, bb, cc, d, CV[i][j], CV[i + 1][j], CV[i + 1][j + 1], CV[i][j + 1], hint);
    }
  }
  stats.faceTris = Math.round(A.tris());
  // ---- 4. the cliff-top plateau (grass, verge, a top path) from the rim inland, plus end / outer skirts ----
  const GR = [0x62803f, 0x6c8646, 0x587636];
  const vs = (W) => [0, 1.2, 3.5, 9, 11.5, 18, Math.max(24, W * 0.45), W];
  for (let i = 0; i < N - 1; i++) {
    const s = S[i], s2 = S[i + 1], W = Wp(s.z), V = vs(W), up = [0, 1, 0];
    for (let k = 0; k < V.length - 1; k++) {
      const pa = [TOP[i][0] - s.nx * V[k], yt[i], TOP[i][2] - s.nz * V[k]], pb = [TOP[i + 1][0] - s2.nx * V[k], yt[i + 1], TOP[i + 1][2] - s2.nz * V[k]];
      const pc = [TOP[i + 1][0] - s2.nx * V[k + 1], yt[i + 1], TOP[i + 1][2] - s2.nz * V[k + 1]], pd = [TOP[i][0] - s.nx * V[k + 1], yt[i], TOP[i][2] - s.nz * V[k + 1]];
      let c;
      if (k === 0) c = A.tint(0x8a7a5e, 0.9 + 0.2 * hash(i, 2));                                // sandy verge / soil on the rim
      else if (k === 3) c = A.tint(0xb7a98c, 0.92 + 0.12 * hash(i, 3));                         // the cliff-top path
      else c = A.tint(GR[Math.floor(hash(Math.floor(i / 4), k) * 3)], 0.9 + 0.2 * hash(i, k + 20));
      A.quad(pa, pb, pc, pd, c, up);
    }
    // outer edge skirt (down 9 m)
    const pe = [TOP[i][0] - s.nx * W, yt[i], TOP[i][2] - s.nz * W], pf = [TOP[i + 1][0] - s2.nx * W, yt[i + 1], TOP[i + 1][2] - s2.nz * W];
    const pe2 = [pe[0] - s.nx * 8, yt[i] - 9, pe[2] - s.nz * 8], pf2 = [pf[0] - s2.nx * 8, yt[i + 1] - 9, pf[2] - s2.nz * 8];
    A.quad(pe, pf, pf2, pe2, 0x4a6232, [-s.nx, 0.5, -s.nz]);
  }
  for (const e of [0, N - 1]) {   // end skirts: slope the plateau down and away along the tangent
    const s = S[e], W = Wp(s.z), V = vs(W), sg = e === 0 ? -1 : 1, i2 = e === 0 ? 1 : N - 2;
    for (let k = 0; k < V.length - 1; k++) {
      const a = [TOP[e][0] - s.nx * V[k], yt[e], TOP[e][2] - s.nz * V[k]], b = [TOP[e][0] - s.nx * V[k + 1], yt[e], TOP[e][2] - s.nz * V[k + 1]];
      const a2 = [a[0] + s.tx * sg * 8, yt[e] - 9, a[2] + s.tz * sg * 8], b2 = [b[0] + s.tx * sg * 8, yt[e] - 9, b[2] + s.tz * sg * 8];
      A.quad(a, b, b2, a2, 0x4a6232, [s.tx * sg, 0.5, s.tz * sg]);
    }
    // face end: close the profile with a flat cap (rows to the foot)
    const col = P[e], tcap = [s.tx * sg * 0.01, 0, s.tz * sg * 0.01];
    for (let j = 0; j < NR - 1; j++) { const a = col[j], b = col[j + 1], a2 = [TOP[e][0], yf[e] - 1, TOP[e][2]]; A.tri(a, b, a2, 0x7d7068, [s.tx * sg, 0, s.tz * sg]); }
    void i2; void tcap;
  }
  // ---- 5. the foot: boardwalk over the water (north) / path strip (south) ----
  const TIMBER = 0x7a5c3c, TIMBER2 = 0x6a4e32, RAILC = 0x6f7479, PATHC = 0xa89c86;
  const lampPts = [], floodPts = [];
  for (let i = 0; i < N - 1; i++) {
    const s = S[i], s2 = S[i + 1], south = s.z > 1520, y0 = south ? yf[i] + 0.18 : 1.35, y1 = south ? yf[i + 1] + 0.18 : 1.35;
    const o0 = south ? 0.2 : 0.5, o1 = south ? 3.8 : 3.6;
    const f = (q, o, y) => [P[q][0][0] + S[q].nx * o, y, P[q][0][2] + S[q].nz * o];
    A.quad(f(i, o0, y0), f(i + 1, o0, y1), f(i + 1, o1, y1), f(i, o1, y0), south ? A.tint(PATHC, 0.92 + 0.12 * hash(i, 41)) : A.tint(TIMBER, 0.85 + 0.3 * hash(i, 43)), [0, 1, 0]);
    // river-side balustrade: a post every second column, two thin rails
    const rx = (q, o, y) => f(q, o, y);
    const oR = o1 - 0.15;
    for (const [h, w] of [[1.05, 0.12], [0.55, 0.07]]) {
      const a = rx(i, oR, y0 + h), b = rx(i + 1, oR, y1 + h);
      A.quad([a[0], a[1] + w / 2, a[2]], [b[0], b[1] + w / 2, b[2]], [b[0], b[1] - w / 2, b[2]], [a[0], a[1] - w / 2, a[2]], RAILC, [S[i].nx, 0, S[i].nz]);
      A.quad([a[0], a[1] + w / 2, a[2]], [b[0], b[1] + w / 2, b[2]], [b[0], b[1] - w / 2, b[2]], [a[0], a[1] - w / 2, a[2]], RAILC, [-S[i].nx, 0, -S[i].nz]);
    }
    if (i % 2 === 0) { const a = rx(i, oR, y0), b = rx(i, oR, y0 + 1.1); member(A, RAILC, a, b, 0.1, 0.1); }
    if (!south && i % 3 === 0) { const a = f(i, 2, 1.35), b = f(i, 2, -1.2); member(A, TIMBER2, a, b, 0.22, 0.22); }   // piles under the deck
    if (south && s.z > 1745) {   // no DEM past z 1752: a rock embankment from the path edge down to the water
      const q0 = f(i, o1, y0), q1 = f(i + 1, o1, y1), d = 12, q2 = [q1[0] + s2.nx * d, 0.1, q1[2] + s2.nz * d], q3 = [q0[0] + s.nx * d, 0.1, q0[2] + s.nz * d];
      A.quad(q0, q1, q2, q3, A.tint(0x6f6a5f, 0.9 + 0.2 * hash(i, 47)), [s.nx, 0.6, s.nz]);
    }
    if (i % 8 === 4) { lampPts.push({ p: f(i, south ? 0.9 : 3.0, y0), n: s }); }
    if (i % 10 === 2) floodPts.push({ p: f(i, south ? 2.4 : 2.6, y0), n: s, i });
  }
  // lamp poles (structure) + heads and floodlights (lights mesh)
  const Lt = Acc(), LW = 0xfff1d6;
  for (const l of lampPts) { member(A, 0x3b3f44, [l.p[0], l.p[1], l.p[2]], [l.p[0], l.p[1] + 3.6, l.p[2]], 0.12, 0.12); member(Lt, LW, [l.p[0] + l.n.nx * 0.25, l.p[1] + 3.7, l.p[2] + l.n.nz * 0.25], [l.p[0], l.p[1] + 3.7, l.p[2]], 0.38, 0.2); stats.lamps++; }
  for (const f of floodPts) {
    const aim = (f.n.nx * 0.0), p = f.p; void aim;
    member(A, 0x3b3f44, [p[0], p[1], p[2]], [p[0], p[1] + 0.8, p[2]], 0.18, 0.18);
    member(Lt, LW, [p[0], p[1] + 0.9, p[2]], [p[0] - f.n.nx * 0.5, p[1] + 1.05, p[2] - f.n.nz * 0.5], 0.7, 0.35); stats.floods++;
  }
  // ---- 6. cliff-top railing: posts + two thin rails 1.5 m inland of the rim ----
  for (let i = 0; i < N - 1; i++) {
    const s = S[i], s2 = S[i + 1], inl = 1.6;
    const a = [TOP[i][0] - s.nx * inl, yt[i], TOP[i][2] - s.nz * inl], b = [TOP[i + 1][0] - s2.nx * inl, yt[i + 1], TOP[i + 1][2] - s2.nz * inl];
    for (const [h, w] of [[1.1, 0.12], [0.6, 0.07]]) {
      const pa = [a[0], a[1] + h + w / 2, a[2]], pb = [b[0], b[1] + h + w / 2, b[2]], pc = [b[0], b[1] + h - w / 2, b[2]], pd = [a[0], a[1] + h - w / 2, a[2]];
      A.quad(pa, pb, pc, pd, RAILC, [s.nx, 0, s.nz]); A.quad(pa, pb, pc, pd, RAILC, [-s.nx, 0, -s.nz]);
    }
    if (i % 2 === 0) member(A, RAILC, a, [a[0], a[1] + 1.15, a[2]], 0.1, 0.1);
  }
  // ---- 7. climbers: ropes from anchors on the rim down the face to small figures ----
  const SUIT = [0xd9622b, 0x2f6fb5, 0xd6b52a, 0xb23a48, 0x3a9a63];
  const cl = [0.1, 0.17, 0.23, 0.31, 0.38, 0.47, 0.55, 0.64, 0.74, 0.86];
  for (let q = 0; q < cl.length; q++) {
    const i = Math.min(N - 2, Math.floor(cl[q] * N)), s = S[i], H = yt[i] - yf[i]; if (H < 11) continue;
    const yy = yf[i] + 3 + hash(q, 3) * (H - 8), o = OUT[i] + 0.3;
    const fig = [P[i][0][0] + s.nx * o + (OUT[i] - (P[i][0][0] - s.x) / (s.nx || 1) * 0), yy, 0];
    fig[0] = s.x + s.nx * o; fig[2] = s.z + s.nz * o;
    const anchor = [TOP[i][0] - s.nx * 0.6, yt[i] + 0.15, TOP[i][2] - s.nz * 0.6];
    member(A, 0xe8e2d0, anchor, [fig[0], yy + 0.6, fig[2]], 0.045, 0.045);
    const col = SUIT[q % SUIT.length];
    member(A, col, [fig[0], yy - 0.4, fig[2]], [fig[0], yy + 0.5, fig[2]], 0.42, 0.3);
    member(A, 0xe9e9ea, [fig[0], yy + 0.55, fig[2]], [fig[0], yy + 0.8, fig[2]], 0.26, 0.26);
    member(A, 0x2d3036, [fig[0], yy - 0.9, fig[2]], [fig[0], yy - 0.35, fig[2]], 0.3, 0.2);
    stats.climbers++;
  }
  // ---- 8. trees on the cliff top (G.bneTrees; never blobs) ----
  const TV0 = G.bneTrees, TV = TV0 && TV0.variants.length > 3 ? { ...TV0, variants: [TV0.variants[1], TV0.variants[3]] } : null;
  const tl = TV ? TV.variants.map(() => []) : [];
  if (TV) {
    for (let i = 3; i < N - 3; i += 3) {
      const s = S[i], W = Wp(s.z);
      for (const [v, p] of [[6 + hash(i, 61) * 3, 0.9], [14 + hash(i, 62) * 6, 0.55], [24 + hash(i, 63) * 12, 0.3]]) {
        if (v > W - 6 || hash(i, Math.floor(v)) > p) continue;
        if (v > 8.2 && v < 12.5) continue;
        const x = TOP[i][0] - s.nx * v, z = TOP[i][2] - s.nz * v, y = yt[i], k = hash(i, 64) < 0.45 ? 0 : 1, big = hash(i, 65);
        const w = k === 0 ? 1.8 + big * 1.0 : 1.0 + big * 0.4, h = k === 0 ? w * (0.85 + big * 0.2) : w * (1.7 + big * 0.6);
        tl[k].push(M4(x, y - 0.1, z, hash(i, 66) * 6.28, w, h, w)); stats.trees++;
      }
    }
  }
  // ---- assemble ----
  const out = new THREE.Group(); out.name = 'bne_kpcliffs'; group.add(out);
  const mk = (geo, m, name) => { const mesh = new THREE.Mesh(geo, m); mesh.name = name; mesh.castShadow = false; mesh.receiveShadow = false; out.add(mesh); stats.draws++; stats.tris += geo.attributes.position.count / 3; return mesh; };
  mk(A.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }), 'kpcliffs_structure');
  if (Lt.tris()) {
    const lm = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }); lm.color.setRGB(3.2, 3.2, 3.2);
    mk(Lt.geo(), lm, 'kpcliffs_lights').frustumCulled = false;
    if (G.tod) G.tod.bindColor(lm, 'fixtures'); else lm.visible = false;
  }
  if (TV && stats.trees) {
    const trees = new THREE.Group(); trees.name = 'kpcliffs_trees'; out.add(trees);
    for (let k = 0; k < tl.length; k++) {
      if (!tl[k].length) continue;
      for (const { geo, mat } of TV.variants[k]) {
        const im = new THREE.InstancedMesh(geo, mat, tl[k].length); tl[k].forEach((m, q) => im.setMatrixAt(q, m));
        im.castShadow = false; im.receiveShadow = false; im.name = 'kpcliffs_trees'; im.computeBoundingSphere(); trees.add(im); stats.draws++;
      }
    }
    if (TV.farGeo) {
      const far = new THREE.Group(); far.name = 'kpcliffs_trees_far'; out.add(far);
      const all = tl.flat(), im = new THREE.InstancedMesh(TV.farGeo, TV.foliage.mat, all.length); all.forEach((m, q) => im.setMatrixAt(q, m));
      im.castShadow = false; im.receiveShadow = false; im.name = 'kpcliffs_trees_far'; im.computeBoundingSphere(); far.add(im); stats.draws++;
      G.lod?.splitGroup(trees, () => 'detail', 120); G.lod?.splitGroup(far, () => 'far', 120);
      if (!G.lod?.on) far.visible = false;
    }
  }
  stats.tris = Math.round(stats.tris); stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}
