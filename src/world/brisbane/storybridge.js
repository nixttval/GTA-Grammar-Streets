// Story Bridge (1940 steel cantilever, Bradfield Hwy, Fortitude Valley - Kangaroo Point). Brisbane only; ?level=city never loads it.
// Sources: Wikipedia "Story Bridge" (777 m total, longest span 282 m, 24 m wide, 74 m overall height, 30.4 m clearance at mid-span, 3 lanes
// each way + a shared path each side, concrete deck, steel through-truss on the Jacques Cartier pattern, north end anchored into the
// Valley schist cliff, south main pier + anchor pier), the OSM Bradfield Highway decks in map.json (axis x ~1452..1463, z -198..790) and the
// river polygon (deck line over water z ~ -100..155). Member pattern, panel length, arm lengths, pier shapes and colours are inferred; no
// Google 3D tile data is used.
// The bridge stands 255-290 m east of the modelled rect (x 1186) and past the playable walls (x 1174), over the river: it is a backdrop
// landmark seen across the water, so there are no colliders, and since the game draws no ground out there the two banks are small
// embankment blocks of its own (the OSM at-grade roads / terrain stop at x 1328).
//   structure  one merged vertex-coloured mesh: piers, truss (chords, verticals, diagonals, sway bracing), deck, footpaths, railings
//   lights     one unlit HDR mesh of thin LED strips (top/bottom chords, tower posts + portals, deck edge); colour follows tod glow.fixtures: off and not drawn by day
//   banks      one small mesh: the two bank blocks the abutments stand on
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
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
    geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; },
    tris: () => pos.length / 9,
  };
}
const BOX = new THREE.BoxGeometry(1, 1, 1);
const mFrom = new THREE.Matrix4(), bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3(), bp = new THREE.Vector3(), bs = new THREE.Vector3(), bq = new THREE.Quaternion();
// a w x h x (|p0p1|) box from p0 to p1 (local frame: x lateral, y up, z along the axis); w across (horizontal-ish), h the other way
function member(acc, hex, p0, p1, w, h) {
  bz.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]); const len = bz.length(); if (len < 1e-4) return; bz.divideScalar(len);
  bx.crossVectors(Math.abs(bz.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : UP, bz); if (Math.abs(bz.y) > 0.95) bx.crossVectors(new THREE.Vector3(0, 0, 1), bz); bx.normalize();
  by.crossVectors(bz, bx);
  mFrom.makeBasis(bx, by, bz); bq.setFromRotationMatrix(mFrom); bp.set((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2); bs.set(w, h, len);
  acc.add(BOX, new THREE.Matrix4().compose(bp, bq, bs), hex);
}
const slab = (acc, hex, x0, x1, y0, y1, z0, z1) => member(acc, hex, [(x0 + x1) / 2, (y0 + y1) / 2, z0], [(x0 + x1) / 2, (y0 + y1) / 2, z1], x1 - x0, y1 - y0);
const lerpK = (pts, z) => { if (z <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (z <= pts[i][0]) { const t = (z - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]); return pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1]); } return pts[pts.length - 1][1]; };

export function buildStoryBridge(G, L, group) {
  const t0 = performance.now(), stats = { draws: 0, tris: 0, ms: 0, members: 0, piers: 0, panels: 0 };
  const WY = L.waterY ?? 0.3;
  const X0 = 1457, TILT = Math.atan(0.025);   // OSM carriageways: x ~1452 at z -198, 1463 at z 244
  const S = Acc(), B = Acc();
  const STEEL = 0x555b61, STEEL2 = 0x4a5056, CONC = 0x9a9892, CONC2 = 0xa9a79f, PITCH = 0x303236, PATH = 0xa4a29b, LINE = 0xd8d4c4, ROCK = 0x6b6458, GRASS = 0x4a5636, RAIL = 0x6f7479;
  // ---- profile (local z along the axis; the north towards -z) ----
  const ZA = -214, ZB = 420;                                   // first / last deck station
  const deckY = (z) => lerpK([[ZA, 27.5], [-60, 30.7], [166, 30.7], [290, 24.5], [ZB, 14.5]], z);   // top of the road surface
  const ZT = [-116, 166];                                       // the two cantilever towers (main piers)
  const topY = (z) => lerpK([[-200, 39], [-116, 74], [-31, 46], [25, 47.5], [81, 46], [166, 74], [280, 33]], z);
  const KEY = [-200, -116, -31, 81, 166, 280];
  const TX = 10.2;                                              // truss line offset
  const HALF = 12;                                              // half deck width (24 m)
  // ---- deck: structural slab + road + footpaths + railings, piecewise on the profile ----
  const dz = [ZA, -60, 166, 290, ZB];
  for (let i = 0; i < dz.length - 1; i++) {
    const a = dz[i], b = dz[i + 1], ya = deckY(a), yb = deckY(b);
    member(S, CONC, [0, ya - 0.7, a], [0, yb - 0.7, b], 2 * HALF, 1.4);                // slab
    member(S, PITCH, [0, ya + 0.04, a], [0, yb + 0.04, b], 2 * (TX - 0.7), 0.16);      // road (Trinidad pitch)
    member(S, LINE, [0, ya + 0.14, a], [0, yb + 0.14, b], 0.5, 0.04);                   // centre line
    for (const sx of [-1, 1]) {
      member(S, PATH, [sx * (TX + 1.7), ya + 0.18, a], [sx * (TX + 1.7), yb + 0.18, b], 2.9, 0.4);   // shared path
      member(S, RAIL, [sx * (HALF - 0.1), ya + 1.45, a], [sx * (HALF - 0.1), yb + 1.45, b], 0.12, 0.1);   // top rail
      member(S, RAIL, [sx * (HALF - 0.1), ya + 0.75, a], [sx * (HALF - 0.1), yb + 0.75, b], 0.08, 0.08);   // mid rail
      const n = Math.max(1, Math.round((b - a) / 5));
      for (let k = 0; k <= n; k++) { const z = a + (b - a) * k / n, y = deckY(z); member(S, RAIL, [sx * (HALF - 0.1), y + 0.3, z], [sx * (HALF - 0.1), y + 1.45, z], 0.12, 0.12); }
      member(S, CONC2, [sx * (TX - 0.5), ya + 0.4, a], [sx * (TX - 0.5), yb + 0.4, b], 0.35, 0.3);   // kerb between road and path
    }
    // cross girders under the slab
    const n = Math.round((b - a) / 12);
    for (let k = 1; k < n; k++) { const z = a + (b - a) * k / n; member(S, STEEL2, [-HALF, deckY(z) - 2.0, z], [HALF, deckY(z) - 2.0, z], 0.5, 1.2); }
    for (const sx of [-0.5, 0.5]) member(S, STEEL2, [sx * (TX * 1.1), ya - 1.9, a], [sx * (TX * 1.1), yb - 1.9, b], 0.7, 1.2);
  }
  // ---- the truss: two planar through-trusses (x = +-TX) ----
  const st = [];
  for (let i = 0; i < KEY.length - 1; i++) { const a = KEY[i], b = KEY[i + 1], n = Math.max(1, Math.round((b - a) / 12.5)); for (let k = (i ? 1 : 0); k <= n; k++) st.push(a + (b - a) * k / n); }
  const tower = (z) => ZT.reduce((m, t) => (Math.abs(z - t) < Math.abs(m - z) ? t : m), ZT[0]);
  const pt = (x, z) => [x, topY(z), z], pb = (x, z) => [x, deckY(z) - 0.4, z];
  for (const sx of [-1, 1]) {
    const x = sx * TX;
    for (let i = 0; i < st.length; i++) {
      const z = st[i], t = pt(x, z), b = pb(x, z), dep = t[1] - b[1], near = Math.abs(z - tower(z)) < 14;
      member(S, STEEL, b, t, near ? 2.4 : 1.1, near ? 2.4 : 1.1);                         // vertical (posts at the towers are heavy)
      if (i < st.length - 1) {
        const z2 = st[i + 1], t2 = pt(x, z2), b2 = pb(x, z2), mid = (z + z2) / 2, tz = tower(mid), inSusp = mid > -31 && mid < 81;
        const wc = Math.max(1.2, Math.min(2.4, dep / 14));
        member(S, STEEL, t, t2, wc, wc); member(S, STEEL, b, b2, wc * 0.9, wc * 0.9);       // chords
        const up = inSusp ? (i % 2 === 0) : tz > mid;                                       // diagonals lean towards their tower
        const d0 = up ? b : t, d1 = up ? t2 : b2;
        member(S, STEEL2, d0, d1, 0.9, 0.9);
        if (Math.max(dep, t2[1] - b2[1]) > 24) member(S, STEEL2, up ? t : b, up ? b2 : t2, 0.9, 0.9);   // X-braced where the truss is deep
        stats.panels++;
      }
      // lateral struts: top and bottom, across the deck
      if (sx > 0) member(S, STEEL2, [-TX, t[1] - 0.4, z], [TX, t[1] - 0.4, z], 0.9, 0.9);
    }
  }
  // portal / sway bracing at the towers + over the carriageway where the truss is high enough
  for (const zt of ZT) for (const f of [0.18, 0.45, 0.72, 0.97]) {
    const yb = deckY(zt) + 5.5 + (topY(zt) - deckY(zt) - 6) * f * 0.97;
    member(S, STEEL, [-TX, yb, zt], [TX, yb, zt], 1.5, 1.5);
    if (f < 0.9) { const yn = yb + (topY(zt) - deckY(zt) - 6) * 0.27; member(S, STEEL2, [-TX, yb, zt], [TX, yn, zt], 0.8, 0.8); member(S, STEEL2, [TX, yb, zt], [-TX, yn, zt], 0.8, 0.8); }
  }
  // ---- piers: pairs of concrete legs under each truss line, with a cross-wall and a cap ----
  const pier = (z, y0, w, d, topYv, tier) => {
    for (const sx of [-1, 1]) {
      slab(S, CONC, sx * TX - w * 0.6, sx * TX + w * 0.6, y0, y0 + tier, z - d * 0.62, z + d * 0.62);        // footing
      slab(S, CONC, sx * TX - w / 2, sx * TX + w / 2, y0 + tier, topYv, z - d / 2, z + d / 2);              // shaft
    }
    slab(S, CONC2, -TX - w / 2, TX + w / 2, topYv - 2.4, topYv, z - d * 0.55, z + d * 0.55);                 // cap beam
    slab(S, CONC, -TX + w / 2, TX - w / 2, Math.max(WY - 3, y0), topYv - 8, z - d * 0.3, z + d * 0.3);       // cross-wall
    stats.piers++;
  };
  pier(ZT[0], -9, 8.5, 14, deckY(ZT[0]) - 1.6, 5);
  pier(ZT[1], -9, 8.5, 14, deckY(ZT[1]) - 1.6, 5);
  // anchor pier (south) and the approach piers on the Kangaroo Point side
  const GS = 9.5;
  pier(280, GS - 2, 5.5, 8, deckY(280) - 1.6, 2);
  for (const z of [330, 375, 420]) pier(z, GS - 2, 4.5, 6, deckY(z) - 1.6, 2);
  // north abutment: a block into the schist cliff
  slab(S, CONC, -HALF - 1, HALF + 1, 14, deckY(ZA) - 1.4, ZA - 8, ZA + 6);
  // ---- the banks: small blocks the abutments stand on (no terrain is drawn out here) ----
  const bank = (z0, z1, top, hexTop) => {
    slab(B, ROCK, -46, 46, WY - 6, top - 0.6, z0, z1);
    slab(B, hexTop, -46, 46, top - 0.6, top, z0, z1);
  };
  bank(-360, -104, 22, GRASS);       // Fortitude Valley cliff top (~22 m)
  bank(158, 470, GS, GRASS);         // Kangaroo Point
  // ---- night lights: thin emissive LED strips on the top chords, tower posts and portals, the deck edge (one unlit mesh) ----
  // (no real lights: an unlit material whose colour follows preset.glow.fixtures, so it is off (and not drawn) by day and on at sunset / night)
  const Lt = Acc(), LW = 0xfff1d6, LB = 0x9cc4ff, LP = 0xd9a8ff;
  // continuous chord outlines: one strip per truss panel along the whole top chord (all spans + anchor arms) and the bottom chord (outer face of the deck slab edge)
  for (let i = 0; i < st.length - 1; i++) for (const sx of [-1, 1]) {
    const a = st[i], b = st[i + 1], x = sx * TX;
    member(Lt, LW, [x, topY(a) + 1.3, a - 0.15], [x, topY(b) + 1.3, b + 0.15], 0.8, 0.5);                      // top chord (brighter, thicker)
    member(Lt, LW, [sx * (HALF + 0.35), deckY(a) - 1.5, a - 0.15], [sx * (HALF + 0.35), deckY(b) - 1.5, b + 0.15], 0.45, 0.4);   // bottom chord
  }
  for (const sx of [-1, 1]) {
    for (let i = 0; i < st.length; i++) {      // verticals: a strip on the outer face of each post
      const z = st[i], near = Math.abs(z - tower(z)) < 14, ox = sx * (TX + (near ? 1.35 : 0.7));
      const near0 = Math.abs(z - tower(z)) < 0.5;
      member(Lt, near0 ? LP : LB, [ox, deckY(z) + 1.8, z], [ox, topY(z) - 0.5, z], near0 ? 0.5 : 0.2, 0.2);
    }
    for (let i = 0; i < dz.length - 1; i++) member(Lt, LW, [sx * (HALF + 0.2), deckY(dz[i]) - 0.2, dz[i]], [sx * (HALF + 0.2), deckY(dz[i + 1]) - 0.2, dz[i + 1]], 0.3, 0.3);   // deck edge
  }
  for (const zt of ZT) {   // portal outline at each tower: the tops and the cross bracing, face-on from the river
    for (const f of [0.18, 0.45, 0.72, 0.97]) { const yb = deckY(zt) + 5.5 + (topY(zt) - deckY(zt) - 6) * f * 0.97; member(Lt, LP, [-TX, yb + 0.9, zt - 1.5], [TX, yb + 0.9, zt - 1.5], 0.4, 0.3); }
    for (const sx of [-1, 1]) member(Lt, LP, [sx * TX, topY(zt) + 1.8, zt - 1.5], [sx * TX, topY(zt) + 1.8, zt + 1.5], 0.7, 0.5);   // tower-head beacons
  }
  // ---- assemble ----
  const out = new THREE.Group(); out.name = 'bne_storybridge'; out.position.set(X0, 0, 0); out.rotation.y = TILT; group.add(out);
  const mk = (geo, m, name) => { const mesh = new THREE.Mesh(geo, m); mesh.name = name; mesh.castShadow = false; mesh.receiveShadow = false; out.add(mesh); stats.draws++; stats.tris += geo.attributes.position.count / 3; return mesh; };
  mk(S.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.25 }), 'storybridge_structure');
  mk(B.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }), 'storybridge_banks');
  const lm = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }); lm.color.setRGB(3.2, 3.2, 3.2);   // HDR: past the bloom threshold
  mk(Lt.geo(), lm, 'storybridge_lights').frustumCulled = false;
  if (G.tod) G.tod.bindColor(lm, 'fixtures'); else lm.visible = false;
  stats.members = Math.round(S.tris() / 12);
  stats.tris = Math.round(stats.tris); stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}
