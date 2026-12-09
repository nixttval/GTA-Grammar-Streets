// Queen's Wharf Brisbane / The Star Brisbane (opened 2024), Brisbane only. Sky Deck, the two curved 101 m hotel towers, the podium leisure deck
// and riverfront terrace detail, the Star tower crown.
// Sources: map.json (the "Casino" podium ring 18377129 and its three holes: hole 1 = the T4 residential tower, holes 2 and 3 are the two
// footprints that the OSM data leaves empty = the curved Star Grand towers T2 / T3; T1 Dorsett/Rosewood tower 1017694360; the south podium 1267671509),
// Wikipedia "Queen's Wharf, Brisbane" (towers 190 / 101 / 101 / 231 / 250 / 160 m; the Sky Deck is ~250 m of deck round the tops of two towers about
// 100 m above William St, a 175 t steel section lifted in 2022; the 12,000 m2 Leisure Deck; 350 lighting pillars), IDEA StatiCa / Cottee Parker
// snippets (steel spans of ~25 / 30 / 35 m link the towers), Commons photos 2025 (near-black reflective glass, bronze fins, white roof-edge ring,
// a thin pale arm projecting from the curved volume toward the T1 tower). Geometry / colours are inferred; no Google 3D tile data is used.
//   structure  one merged vertex-coloured mesh: podium fins + white fascia ring + leisure-deck paving / planter beds / lamps, riverside terrace,
//              the Sky Deck ribbon (white fascia, glass rail, planted inner strip, link spans, the arm toward T1), the T1 crown + spandrel bands
//   towers     one glass mesh: the two 101 m curved towers (extruded from the hole footprints) with bronze fins
//   trees      the map's own street-tree family (G.bneTrees), instanced on the leisure deck and terrace roofs (never blobs)
// The three podium parts (casino 18377129, west 1267671508, south 1267671509; HERO_IDS in landmarks/ids.js) are drawn here in dark glass with bronze
// vertical fins instead of the generic brick/retail box: the casino podium rises to the ~37 m Leisure Deck (y0 + 15.6) with a planted edge, the west
// podium is a three-tier bronze/glass crescent with planted terraces and a portal where the Neville Bonner Bridge (nbbridge.js, deck 14.6 at s = 0) lands.
// Their collision walls are the outline walls buildings.js keeps for 'hero' parts (the roofs and terraces are unreachable): no extra colliders here.
import * as THREE from 'three';
import { followSun } from '../sunshadow.js';

const UP = new THREE.Vector3(0, 1, 0);
const M4 = (x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), new THREE.Vector3(sx, sy, sz));
const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const COL = new Map(), colOf = (h) => { let c = COL.get(h); if (!c) { c = new THREE.Color(h); COL.set(h, c); } return c; };
const NI = new WeakMap(), ni = (g) => { let q = NI.get(g); if (!q) { q = g.index ? g.toNonIndexed() : g; NI.set(g, q); } return q; };
function Acc() {
  const pos = [], nor = [], col = [], v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  const A = {
    add(g, m, hex) {
      const gg = ni(g), c = colOf(hex); nm.getNormalMatrix(m);
      const P = gg.attributes.position, N = gg.attributes.normal;
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); }
    },
    // triangle; the winding is flipped so that the normal faces `out` (a direction vector), or +Y when out === true
    tri(a, b, c, hex, out = null) {
      const col3 = colOf(hex), e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      const d = out === true ? ny : out ? nx * out[0] + ny * out[1] + nz * out[2] : 1;
      if (d < 0) { [b, c] = [c, b]; nx = -nx; ny = -ny; nz = -nz; }
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (const p of [a, b, c]) { pos.push(p[0], p[1], p[2]); nor.push(nx, ny, nz); col.push(col3.r, col3.g, col3.b); }
    },
    quad(a, b, c, d, hex, out = null) { A.tri(a, b, c, hex, out); A.tri(a, c, d, hex, out); },
    geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; },
    tris: () => pos.length / 9,
  };
  return A;
}
const BOX = new THREE.BoxGeometry(1, 1, 1), box = (acc, hex, x, y0, z, w, h, d, ry = 0) => acc.add(BOX, M4(x, y0 + h / 2, z, ry, w, h, d), hex);
const FR = new Map(), cyl = (acc, hex, x, y0, z, r0, r1, h, n = 6) => { const k = (r1 / r0).toFixed(3) + '|' + n; let g = FR.get(k); if (!g) { g = new THREE.CylinderGeometry(r1 / r0, 1, 1, n); FR.set(k, g); } acc.add(g, M4(x, y0 + h / 2, z, 0, r0, h, r0), hex); };
const area = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };
const cen = (r) => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
// outward unit normal (x,z) of the edge a->b of ring r (the side away from the ring's interior)
const outN = (r, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, s = area(r) > 0 ? 1 : -1; return [s * dz / l, -s * dx / l]; };

// ring offset by d metres (d > 0 = inwards) with mitred vertex normals (the miter factor is clamped)
const offRing = (r, d) => r.map((p, i) => {
  const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length], n0 = outN(r, a, p), n1 = outN(r, p, b);
  let mx = n0[0] + n1[0], mz = n0[1] + n1[1]; const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
  const k = 1 / Math.max(0.55, mx * n1[0] + mz * n1[1]);
  return [p[0] - mx * d * k, p[1] - mz * d * k];
});

export function buildQWharf(G, L, group) {
  const t0 = performance.now(), stats = { draws: 0, tris: 0, ms: 0, colliders: 0, towers: 0, fins: 0, lamps: 0, trees: 0, skyDeckLen: 0, skyDeckY: 0 };
  const bld = (id) => L.map.buildings.find((b) => b.id === id);
  const cas = bld(18377129), t1 = bld(1017694360), sp = bld(1267671509), wp = bld(1267671508), t4 = bld(1267671507);
  if (!cas || !t1 || !cas.holes || cas.holes.length < 3) return { stats };
  const S = Acc(), GL = Acc();
  const gnd = (x, z) => { try { const y = G.groundY ? G.groundY(x, z) : L.terrainY(x, z); return Number.isFinite(y) ? y : null; } catch (e) { return null; } };
  const BLK = 0x1b2128, GLASS = 0x232d36, BRONZE = 0x6b5237, WHITE = 0xeceeef, STONE = 0xbdb8ae, STONE2 = 0xa7a39a, GREEN = 0x3f5a2a, RAIL = 0xc9d3d8, LAMP = 0x2c3034, TIMBER = 0x7d5f40, STEEL = 0x8f979c;
  const rnd = (() => { let s = 0x51a7f3d1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
  const slabTop = cas.y0 + 15.6;   // the Leisure Deck: ~37 m above the street (the generic podium roof, 32.6, was ~5 m too low)

  // the two empty podium holes (not T4) are the T2 / T3 footprints; T4 hole is the one containing the T4 centroid
  const t4c = t4 ? cen(t4.ring) : [480, 1179];
  const holes = cas.holes.filter((h) => !inRing(h, t4c[0], t4c[1]));
  const hs = holes.map((h) => ({ r: h, c: cen(h) }));
  hs.sort((a, b) => a.c[1] - b.c[1]);   // [0] north (T3 hole at ~434,1116), [1] south (~417,1171)

  // ---- levels (game datum: ground at William St ~13.2, the T1..T4 podium y0 21.84) ----
  const groundRef = cas.base ?? 13.2;
  const towerTop = groundRef + 103;      // 101 m towers (+2 m of crown plant / roof)
  const deckY = groundRef + 99;          // the Sky Deck, ~100 m above William St
  stats.skyDeckY = deckY;

  // ---- T2 / T3 curved towers: extruded hole footprints, dark glass, bronze fins, set-back crown ----
  for (const h of hs) {
    const r = h.r, n = r.length, y0 = cas.y0;
    for (let i = 0; i < n; i++) {
      const a = r[i], b = r[(i + 1) % n];
      const rr = r;
      const o = outN(rr, a, b), f = [o[0], 0, o[1]];   // outN = away from the ring interior = out of the tower
      GL.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], towerTop, b[1]], [a[0], towerTop, a[1]], GLASS, f);
      // horizontal spandrel bands every ~16 m (bronze)
      for (let y = y0 + 22; y < towerTop - 4; y += 16) S.quad([a[0] + f[0] * 0.25, y, a[1] + f[2] * 0.25], [b[0] + f[0] * 0.25, y, b[1] + f[2] * 0.25], [b[0] + f[0] * 0.25, y + 0.9, b[1] + f[2] * 0.25], [a[0] + f[0] * 0.25, y + 0.9, a[1] + f[2] * 0.25], BRONZE, f);
      if (i % 2 === 0) { box(S, BRONZE, a[0] + f[0] * 0.3, y0, a[1] + f[2] * 0.3, 0.55, towerTop - y0, 0.55, 0); stats.fins++; }
    }
    // flat roof with a parapet band + mechanical crown block
    const c = h.c, tri = (a, b) => GL.tri([c[0], towerTop, c[1]], [a[0], towerTop, a[1]], [b[0], towerTop, b[1]], 0x3a4650, true);
    for (let i = 0; i < n; i++) tri(r[i], r[(i + 1) % n]);
    const ca = Math.atan2(r[0][1] - c[1], r[0][0] - c[0]);
    box(S, STEEL, c[0], towerTop, c[1], 9, 3, 7, ca);
    stats.towers++;
  }

  // ---- Sky Deck: a stadium-shaped ring (~250 m) round the tops of the two towers, deckY, 8 m wide ----
  const cN = hs[0].c, cS = hs[1].c, ax = [cN[0] - cS[0], cN[1] - cS[1]], axl = Math.hypot(ax[0], ax[1]), ux = ax[0] / axl, uz = ax[1] / axl;   // axis south -> north
  const R = 22.5, W = 8, HW = W / 2;
  const path = [];   // closed polyline of the deck centreline
  { const nA = 14, nS = 10;
    // north cap (centre cN), sweeping from the east side round the north to the west side
    const a0 = Math.atan2(uz, ux);   // direction of the axis
    for (let i = 0; i <= nA; i++) { const a = a0 - Math.PI / 2 + Math.PI * i / nA; path.push([cN[0] + Math.cos(a) * R, cN[1] + Math.sin(a) * R]); }
    for (let i = 1; i < nS; i++) { const t = i / nS; path.push([cN[0] + Math.cos(a0 + Math.PI / 2) * R - ux * axl * t, cN[1] + Math.sin(a0 + Math.PI / 2) * R - uz * axl * t]); }
    for (let i = 0; i <= nA; i++) { const a = a0 + Math.PI / 2 + Math.PI * i / nA; path.push([cS[0] + Math.cos(a) * R, cS[1] + Math.sin(a) * R]); }
    for (let i = 1; i < nS; i++) { const t = i / nS; path.push([cS[0] + Math.cos(a0 - Math.PI / 2) * R + ux * axl * t, cS[1] + Math.sin(a0 - Math.PI / 2) * R + uz * axl * t]); }
  }
  const NP = path.length; let len = 0;
  const frame = path.map((p, i) => { const q = path[(i + 1) % NP], o = path[(i + NP - 1) % NP], tx = q[0] - o[0], tz = q[1] - o[1], l = Math.hypot(tx, tz); len += Math.hypot(q[0] - p[0], q[1] - p[1]); return { p, nx: tz / l, nz: -tx / l }; });   // (nx,nz) = the outward side (ring is CCW or CW: fixed by a test below)
  { const m = cen(path), f0 = frame[0]; if ((f0.p[0] - m[0]) * f0.nx + (f0.p[1] - m[1]) * f0.nz < 0) for (const f of frame) { f.nx = -f.nx; f.nz = -f.nz; } }
  const P = (f, o, y) => [f.p[0] + f.nx * o, y, f.p[1] + f.nz * o];   // o > 0 outward
  const yT = deckY, yB = deckY - 1.1;
  const inT1 = (f, o) => inRing(t1.ring, f.p[0] + f.nx * o, f.p[1] + f.nz * o); let drawn = 0;
  for (let i = 0; i < NP; i++) {
    const f = frame[i], g = frame[(i + 1) % NP];
    if (inT1(f, HW + 1) || inT1(g, HW + 1) || inT1(f, -HW - 1) || inT1(g, -HW - 1)) continue;   // the ring runs into the T1 tower: open it there (deck ends meet the facade)
    drawn++;
    const on = [(f.nx + g.nx) / 2, 0, (f.nz + g.nz) / 2];
    const inn = [-on[0], 0, -on[2]];
    const Q = (A, B, C, D, hex, out) => S.quad(A, B, C, D, hex, out);
    // walking surface (stone), planted inner strip (green), underside
    Q(P(f, -HW, yT), P(g, -HW, yT), P(g, -HW + 2.4, yT), P(f, -HW + 2.4, yT), GREEN, true);
    Q(P(f, -HW + 2.4, yT), P(g, -HW + 2.4, yT), P(g, HW, yT), P(f, HW, yT), STONE, true);
    Q(P(f, -HW, yB), P(g, -HW, yB), P(g, HW, yB), P(f, HW, yB), 0x808689, [0, -1, 0]);
    // white fascia (outer + inner faces, 1.1 m deep) and a pale glass balustrade 1.2 m high on the outer edge
    Q(P(f, HW, yB), P(g, HW, yB), P(g, HW, yT), P(f, HW, yT), WHITE, on);
    Q(P(f, -HW, yB), P(g, -HW, yB), P(g, -HW, yT), P(f, -HW, yT), WHITE, inn);
    Q(P(f, HW - 0.1, yT), P(g, HW - 0.1, yT), P(g, HW - 0.1, yT + 1.25), P(f, HW - 0.1, yT + 1.25), RAIL, on);
    Q(P(f, HW - 0.1, yT), P(g, HW - 0.1, yT), P(g, HW - 0.1, yT + 1.25), P(f, HW - 0.1, yT + 1.25), RAIL, inn);
    Q(P(f, HW - 0.15, yT + 1.25), P(g, HW - 0.15, yT + 1.25), P(g, HW + 0.1, yT + 1.25), P(f, HW + 0.1, yT + 1.25), WHITE, true);
    if (i % 5 === 0) { const x = f.p[0] + f.nx * (HW - 1.2), z = f.p[1] + f.nz * (HW - 1.2); cyl(S, LAMP, x, yT, z, 0.07, 0.05, 3.2, 5); box(S, 0xfff0c0, x, yT + 3.2, z, 0.3, 0.12, 0.3); stats.lamps++; }
  }
  // link spans between the ring and the towers
  const link = (x0, z0, x1, z1, w, y = deckY) => {
    const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz), ry = Math.atan2(dx, dz), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    box(S, WHITE, mx, y - 1.5, mz, w, 1.5, l, ry); box(S, STONE, mx, y, mz, w - 0.6, 0.1, l, ry);
    box(S, RAIL, mx - Math.cos(ry) * (w / 2 - 0.1), y, mz + Math.sin(ry) * (w / 2 - 0.1), 0.08, 1.2, l, ry); box(S, RAIL, mx + Math.cos(ry) * (w / 2 - 0.1), y, mz - Math.sin(ry) * (w / 2 - 0.1), 0.08, 1.2, l, ry);
  };
  for (const h of hs) for (const a of [0.9, 3.3]) { const rr = R - HW, c = h.c; link(c[0] + Math.cos(a) * 9, c[1] + Math.sin(a) * 9, c[0] + Math.cos(a) * (R - HW + 0.2), c[1] + Math.sin(a) * (R - HW + 0.2), 4, deckY - 0.1); }
  stats.skyDeckLen = Math.round(len * drawn / NP);
  // ---- T1 crown (Dorsett / Rosewood tower): a slanted dark cap with a pale rim, 14 m tall (the game's T1 is ~17 m short of the real 190 m) + spandrel bands ----
  { const r = t1.ring, n = r.length, c = cen(r), top = t1.top, H = 16;
    const hAt = (p) => { const k = ((p[0] - c[0]) * 0.8 + (p[1] - c[1]) * 0.6) / 28; return top + H * (0.35 + 0.65 * Math.max(0, Math.min(1, 0.5 + k * 0.5))); };
    for (let i = 0; i < n; i++) {
      const a = r[i], b = r[(i + 1) % n], o = outN(r, a, b), ya = hAt(a), yb = hAt(b), ins = 1.4;
      const ai = [a[0] + (c[0] - a[0]) * 0.04, a[1] + (c[1] - a[1]) * 0.04], bi = [b[0] + (c[0] - b[0]) * 0.04, b[1] + (c[1] - b[1]) * 0.04];
      GL.quad([a[0], top, a[1]], [b[0], top, b[1]], [b[0], yb, b[1]], [a[0], ya, a[1]], GLASS, [o[0], 0, o[1]]);
      S.quad([a[0], ya, a[1]], [b[0], yb, b[1]], [bi[0], yb + 0.1, bi[1]], [ai[0], ya + 0.1, ai[1]], WHITE, true);
      GL.tri([c[0], hAt(c), c[1]], [ai[0], ya + 0.1, ai[1]], [bi[0], yb + 0.1, bi[1]], 0x34414c, true);
      // pale spandrel bands every 26 m on the shaft, thin
      for (let y = t1.y0 + 20; y < top; y += 26) S.quad([a[0] + o[0] * 0.2, y, a[1] + o[1] * 0.2], [b[0] + o[0] * 0.2, y, b[1] + o[1] * 0.2], [b[0] + o[0] * 0.2, y + 1.0, b[1] + o[1] * 0.2], [a[0] + o[0] * 0.2, y + 1.0, a[1] + o[1] * 0.2], 0xd8dee0, [o[0], 0, o[1]]);
    }
  }

  // ---- podium walls: dark glass + bronze vertical fins + thin bronze bands, from foot(p) up to yTop ----
  const BRZ2 = 0x5a4430, SOIL = 0x2f4721;
  const podiumWalls = (r, foot, yTop, sp, fd, bandEvery) => {
    const n = r.length;
    for (let i = 0; i < n; i++) {
      const a = r[i], b = r[(i + 1) % n], o = outN(r, a, b), f = [o[0], 0, o[1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), fa = foot(a), fb = foot(b), fm = Math.min(fa, fb);
      GL.quad([a[0], fa, a[1]], [b[0], fb, b[1]], [b[0], yTop, b[1]], [a[0], yTop, a[1]], GLASS, f);
      const q = (y0, y1, off, hex) => S.quad([a[0] + o[0] * off, y0, a[1] + o[1] * off], [b[0] + o[0] * off, y0, b[1] + o[1] * off], [b[0] + o[0] * off, y1, b[1] + o[1] * off], [a[0] + o[0] * off, y1, a[1] + o[1] * off], hex, f);
      q(yTop - 1.2, yTop, 0.12, BRONZE);
      for (let y = fm + bandEvery; y < yTop - 2; y += bandEvery) q(y, y + 0.5, 0.1, BRZ2);
      const nf = Math.max(1, Math.round(l / sp)), ry = Math.atan2(b[0] - a[0], b[1] - a[1]);
      for (let k = 0; k < nf; k++) { const t = (k + 0.5) / nf; box(S, BRONZE, a[0] + (b[0] - a[0]) * t + o[0] * fd / 2, fm, a[1] + (b[1] - a[1]) * t + o[1] * fd / 2, fd, yTop - fm + 0.1, 0.3, ry); stats.fins++; }
    }
  };
  // a planted / paved band between inward offsets d0 < d1 of ring r (top at yt, rising from yb)
  const strip = (r, d0, d1, yb, yt, hex, side = SOIL) => {
    const A = offRing(r, d0), B = offRing(r, d1), n = r.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a0 = A[i], a1 = A[j], b0 = B[i], b1 = B[j];
      S.quad([a0[0], yt, a0[1]], [a1[0], yt, a1[1]], [b1[0], yt, b1[1]], [b0[0], yt, b0[1]], hex, true);
      if (yt - yb > 0.05) {
        const o = outN(r, r[i], r[j]);
        S.quad([a0[0], yb, a0[1]], [a1[0], yb, a1[1]], [a1[0], yt, a1[1]], [a0[0], yt, a0[1]], side, [o[0], 0, o[1]]);
        S.quad([b0[0], yb, b0[1]], [b1[0], yb, b1[1]], [b1[0], yt, b1[1]], [b0[0], yt, b0[1]], side, [-o[0], 0, -o[1]]);
      }
    }
  };

  // ---- podium: bronze vertical fins + white fascia ring + leisure-deck paving / planting / lamps on the casino roof ----
  const ring = cas.ring, nR = ring.length, topY = slabTop;
  podiumWalls(ring, (p) => Math.min(cas.base, gnd(p[0], p[1]) ?? cas.base) - 0.3, topY, 3.6, 0.7, 6.5);
  strip(ring, 0.6, 2.8, topY + 0.1, topY + 0.7, GREEN);   // the planted deck edge
  const treeSpots = [];
  const inHole = (x, z) => cas.holes.some((h) => inRing(h, x, z));
  const onDeck = (x, z) => inRing(ring, x, z) && !inHole(x, z);
  for (let i = 0; i < nR; i++) {
    const a = ring[i], b = ring[(i + 1) % nR], o = outN(ring, a, b), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // white fascia / parapet round the roof edge (1.1 m high, 0.5 m thick), set in 0.2 m
    S.quad([a[0] + o[0] * 0.35, topY, a[1] + o[1] * 0.35], [b[0] + o[0] * 0.35, topY, b[1] + o[1] * 0.35], [b[0] + o[0] * 0.35, topY + 1.2, b[1] + o[1] * 0.35], [a[0] + o[0] * 0.35, topY + 1.2, a[1] + o[1] * 0.35], WHITE, [o[0], 0, o[1]]);
    S.quad([a[0] - o[0] * 0.3, topY + 1.2, a[1] - o[1] * 0.3], [b[0] - o[0] * 0.3, topY + 1.2, b[1] - o[1] * 0.3], [b[0] + o[0] * 0.35, topY + 1.2, b[1] + o[1] * 0.35], [a[0] + o[0] * 0.35, topY + 1.2, a[1] + o[1] * 0.35], WHITE, true);
    // planted setback strip 4 m in from the edge: trees every ~11 m, lamp every ~22 m
    const n2 = Math.max(1, Math.floor(l / 11));
    for (let k = 0; k < n2; k++) { const t = (k + 0.5) / n2, x = a[0] + (b[0] - a[0]) * t - o[0] * 1.7, z = a[1] + (b[1] - a[1]) * t - o[1] * 1.7; if (onDeck(x, z) && onDeck(x - o[0] * 2, z - o[1] * 2)) { treeSpots.push([x, topY + 0.2, z]); if (k % 2 === 0) { const lx = x - o[0] * 4.5, lz = z - o[1] * 4.5; if (onDeck(lx, lz)) { cyl(S, LAMP, lx, topY, lz, 0.1, 0.06, 5, 6); box(S, 0xfff0c0, lx, topY + 5, lz, 0.4, 0.15, 0.4); stats.lamps++; } } } }
    for (let h = 0; h < cas.holes.length; h++) void h;
  }
  // parapet round the three podium holes (the towers rise through the roof)
  for (const hr of cas.holes) for (let i = 0; i < hr.length; i++) { const a = hr[i], b = hr[(i + 1) % hr.length], o = outN(hr, a, b), f = [o[0], o[1]]; S.quad([a[0] + f[0] * 0.1, topY, a[1] + f[1] * 0.1], [b[0] + f[0] * 0.1, topY, b[1] + f[1] * 0.1], [b[0] + f[0] * 0.1, topY + 1.1, b[1] + f[1] * 0.1], [a[0] + f[0] * 0.1, topY + 1.1, a[1] + f[1] * 0.1], WHITE, [f[0], 0, f[1]]); }
  // pale paving plate over the whole leisure deck (triangulated with the holes), laid 0.1 m above the generic roof
  { const V = (p) => new THREE.Vector2(p[0], p[1]), tris = THREE.ShapeUtils.triangulateShape(ring.map(V), cas.holes.map((h) => h.map(V))), all = ring.concat(...cas.holes);
    for (const t of tris) S.tri([all[t[0]][0], topY + 0.1, all[t[0]][1]], [all[t[1]][0], topY + 0.1, all[t[1]][1]], [all[t[2]][0], topY + 0.1, all[t[2]][1]], STONE, true); }

  // ---- riverfront terrace on the south podium (1267671509): timber deck, bronze fins, planters, lamps ----
  if (sp) {
    const r = sp.ring, n = r.length, y = sp.top;
    const V = (p) => new THREE.Vector2(p[0], p[1]), tt = THREE.ShapeUtils.triangulateShape(r.map(V), []);
    for (const t of tt) S.tri([r[t[0]][0], y + 0.1, r[t[0]][1]], [r[t[1]][0], y + 0.1, r[t[1]][1]], [r[t[2]][0], y + 0.1, r[t[2]][1]], TIMBER, true);
    podiumWalls(r, (p) => Math.min(sp.base, gnd(p[0], p[1]) ?? sp.base) - 0.3, y, 3.2, 0.6, 6);
    for (let i = 0; i < n; i++) {
      const a = r[i], b = r[(i + 1) % n], o = outN(r, a, b), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      S.quad([a[0] + o[0] * 0.3, y, a[1] + o[1] * 0.3], [b[0] + o[0] * 0.3, y, b[1] + o[1] * 0.3], [b[0] + o[0] * 0.3, y + 1.1, b[1] + o[1] * 0.3], [a[0] + o[0] * 0.3, y + 1.1, a[1] + o[1] * 0.3], RAIL, [o[0], 0, o[1]]);
      const n2 = Math.max(1, Math.floor(l / 9));
      for (let k = 0; k < n2; k++) { const t = (k + 0.5) / n2, x = a[0] + (b[0] - a[0]) * t - o[0] * 3, z = a[1] + (b[1] - a[1]) * t - o[1] * 3; if (inRing(r, x, z) && inRing(r, x - o[0] * 2, z - o[1] * 2)) { treeSpots.push([x, y, z]); box(S, STONE2, x, y, z, 2.8, 0.5, 2.8, 0); box(S, 0x4a3b2a, x, y + 0.5, z, 2.4, 0.05, 2.4, 0); if (k % 2) { const lx = x - o[0] * 2.6, lz = z - o[1] * 2.6; if (inRing(r, lx, lz)) { cyl(S, LAMP, lx, y, lz, 0.09, 0.06, 4.2, 6); box(S, 0xfff0c0, lx, y + 4.2, lz, 0.35, 0.12, 0.35); stats.lamps++; } } } }
    }
  }

  // ---- west podium (1267671508): three bronze/glass tiers with planted terraces; the Neville Bonner Bridge lands on its west face ----
  if (wp) {
    const r = wp.ring, base = wp.base, tiers = [[base + 11.5, 0], [base + 18.5, 2.4], [wp.top, 4.8]];
    let prev = null;
    tiers.forEach(([yt, d], ti) => {
      const rr = d ? offRing(r, d) : r;
      podiumWalls(rr, ti ? () => tiers[ti - 1][0] : (p) => Math.min(base, gnd(p[0], p[1]) ?? base) - 0.3, yt, ti ? 4 : 3.2, 0.6, 6);
      if (prev) { const A = prev.ring, B = rr, n = A.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n; S.quad([A[i][0], prev.y + 0.04, A[i][1]], [A[j][0], prev.y + 0.04, A[j][1]], [B[j][0], prev.y + 0.04, B[j][1]], [B[i][0], prev.y + 0.04, B[i][1]], STONE2, true); } }
      if (ti < tiers.length - 1) { strip(r, d + 0.5, d + 1.6, yt + 0.04, yt + 0.6, GREEN); for (let i = ti % 2; i < rr.length; i += 3) { const p = offRing(r, d + 1.05)[i]; treeSpots.push([p[0], yt + 0.15, p[1]]); } }
      prev = { ring: rr, y: yt };
    });
    // the roof of the top tier: stone with a planted rim and a few trees
    const top = offRing(r, tiers[2][1]), V = (p) => new THREE.Vector2(p[0], p[1]);
    for (const t of THREE.ShapeUtils.triangulateShape(top.map(V), [])) S.tri([top[t[0]][0], wp.top + 0.06, top[t[0]][1]], [top[t[1]][0], wp.top + 0.06, top[t[1]][1]], [top[t[2]][0], wp.top + 0.06, top[t[2]][1]], STONE, true);
    strip(r, tiers[2][1] + 0.4, tiers[2][1] + 1.8, wp.top + 0.06, wp.top + 0.6, GREEN);
    { const ti = offRing(r, tiers[2][1] + 1.1); for (let i = 1; i < ti.length; i += 4) treeSpots.push([ti[i][0], wp.top + 0.15, ti[i][1]]); }
    // the bridge portal on the straight west face (x = 349.3): bronze frame round a dark opening at the deck end (nbbridge deckY(0) = 14.6)
    const pa = r[1], pz = pa[1], pd = 14.6, fx = pa[0] - 0.12;
    S.quad([fx, pd, pz - 2.5], [fx, pd, pz + 2.5], [fx, pd + 3.4, pz + 2.5], [fx, pd + 3.4, pz - 2.5], 0x0a0d10, [-1, 0, 0]);
    box(S, BRONZE, pa[0] - 0.3, pd - 0.6, pz - 3, 0.7, 4.6, 0.7); box(S, BRONZE, pa[0] - 0.3, pd - 0.6, pz + 3, 0.7, 4.6, 0.7); box(S, BRONZE, pa[0] - 0.3, pd + 3.4, pz, 0.7, 0.9, 6.7);
    stats.westTiers = tiers.length;
  }

  // ---- assemble ----
  const out = new THREE.Group(); out.name = 'bne_qwharf'; group.add(out);
  const mk = (geo, m, name, shadow) => { const mesh = new THREE.Mesh(geo, m); mesh.name = name; mesh.castShadow = shadow; mesh.receiveShadow = true; out.add(mesh); stats.draws++; stats.tris += geo.attributes.position.count / 3; stats[name] = geo.attributes.position.count / 3; return mesh; };
  if (S.tris()) mk(S.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.1 }), 'qwharf_structure', true);
  if (GL.tris()) mk(GL.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.65 }), 'qwharf_glass', true);
  const TV0 = G.bneTrees, TV = TV0 && TV0.variants.length > 3 ? { ...TV0, variants: [TV0.variants[1], TV0.variants[3]] } : null;
  if (TV && treeSpots.length) {
    const tl = TV.variants.map(() => []);
    const keep = treeSpots.filter((_, i) => Math.floor(i * 26 / treeSpots.length) !== Math.floor((i - 1) * 26 / treeSpots.length) || i === 0);   // ~26 trees (each ~1k tris: keeps the module inside the 40k budget)
    for (const [x, y, z] of keep) { const k = Math.floor(rnd() * tl.length), s = 0.9 + rnd() * 0.35; tl[k].push(M4(x, y + 0.5, z, rnd() * 6.28, s, s * 1.1, s)); stats.trees++; }
    const trees = new THREE.Group(); trees.name = 'qwharf_trees'; out.add(trees);
    for (let k = 0; k < tl.length; k++) if (tl[k].length) for (const { geo, mat } of TV.variants[k]) {
      const im = new THREE.InstancedMesh(geo, mat, tl[k].length); tl[k].forEach((mm, i) => im.setMatrixAt(i, mm));
      im.castShadow = true; im.receiveShadow = true; im.name = 'qwharf_trees'; im.computeBoundingSphere(); trees.add(im); stats.draws++;
      stats.tris += geo.attributes.position.count / 3 * tl[k].length; stats.treeTris = (stats.treeTris || 0) + geo.attributes.position.count / 3 * tl[k].length;
    }
    const all = tl.flat();
    if (TV.farGeo && all.length) {
      const far = new THREE.Group(); far.name = 'qwharf_trees_far'; out.add(far);
      const im = new THREE.InstancedMesh(TV.farGeo, TV.foliage.mat, all.length); all.forEach((mm, i) => im.setMatrixAt(i, mm));
      im.castShadow = true; im.receiveShadow = true; im.name = 'qwharf_trees_far'; im.computeBoundingSphere(); far.add(im); stats.draws++;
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
