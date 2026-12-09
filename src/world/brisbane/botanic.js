// Brisbane City Botanic Gardens detail (Brisbane only; ?level=city never loads this). Alice St / Gardens Point, est. 1855 (Walter Hill).
// Sourced from map.json: the "Brisbane City Botanic Gardens" park ring, the two "Bamboo Grove" wood rings, "The Lillyponds" (+ island),
// the elevatedPaths (Mangrove Walk 740689090, City Botanic Gardens Riverwalk 711022320/1, Hill's Avenue Boardwalk 757734452 + 1061054073,
// the two rainforest-pond boardwalks 1061054064 / 1164104260, Main Drive 44227508), the 'fountain' furniture nodes, the Roystonea tree tags,
// the footway network (lamps). Wikipedia (City Botanic Gardens): Walter Hill 1855, bunya pine avenue (1850s), weeping fig avenue (1870s),
// Cook pine avenue, rare palms / figs / cycads / bamboo, Walter Hill Fountain (1867). Species sizes, colours and exact avenue lines
// are inferred; no Google 3D tile data is used. Same patterns as vicpark.js.
// Extent: the playable edge is z 1594.8, so only the part north of z 1590 is built (Gardens Point tip, Riverstage, the southern third of the
// Mangrove Walk lie past it). The Curator's Residence (130011056) is a plain box already drawn by buildings.js: left alone.
//
//   structure  one merged vertex-coloured mesh: the Mangrove Walk (timber deck on posts over the river, rails), the Riverwalk (concrete/steel
//              cantilever), Hill's Avenue boardwalk, the two rainforest boardwalks, the riverside bank railing, Lillyponds rocks / reeds /
//              lilies / fountain jets, the Walter Hill Fountain, royal-palm and palm trunks, heritage lamp posts
//   trees      G.bneTrees variants (never blobs): Moreton Bay figs (wide), weeping-fig avenue along Main Drive (narrower, taller)
//   pines      InstancedMesh: bunya pines (tall domed whorled crown) and Cook / hoop pines (same tiers scaled narrow)
//   palms      InstancedMesh: frond crowns (royal palm ring + scattered palms)
//   bamboo     InstancedMesh: clumps of leaning culms with leaf tufts in the two Bamboo Grove rings
// Walkable decks: only those that sit on the ground (Hill's Avenue, the rainforest boardwalks) are; the Mangrove Walk and the Riverwalk are
// over the river bed (the player never leaves terrain), so they are visual + post / rail colliders.
import * as THREE from 'three';
import { followSun } from '../sunshadow.js';

const UP = new THREE.Vector3(0, 1, 0);
const M4 = (x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), new THREE.Vector3(sx, sy, sz));
const BB = new WeakMap(), bbOf = (r) => { let b = BB.get(r); if (!b) { b = [1e9, -1e9, 1e9, -1e9]; for (const p of r) { if (p[0] < b[0]) b[0] = p[0]; if (p[0] > b[1]) b[1] = p[0]; if (p[1] < b[2]) b[2] = p[1]; if (p[1] > b[3]) b[3] = p[1]; } BB.set(r, b); } return b; };
const inRing = (r, x, z) => { const b = bbOf(r); if (x < b[0] || x > b[1] || z < b[2] || z > b[3]) return false; let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const COL = new Map(), colOf = (h) => { let c = COL.get(h); if (!c) { c = new THREE.Color(h); COL.set(h, c); } return c; };
const NI = new WeakMap(), ni = (g) => { let q = NI.get(g); if (!q) { q = g.index ? g.toNonIndexed() : g; NI.set(g, q); } return q; };
function Acc() {
  // growable typed buffers (less garbage than number arrays)
  let cap = 1 << 16, n = 0, pos = new Float32Array(cap), nor = new Float32Array(cap), col = new Float32Array(cap); const nm = new THREE.Matrix3();
  const need = (k) => { if (n + k <= cap) return; while (n + k > cap) cap *= 2; for (const nm_ of ['pos', 'nor', 'col']) { const o = nm_ === 'pos' ? pos : nm_ === 'nor' ? nor : col, q = new Float32Array(cap); q.set(o.subarray(0, n)); if (nm_ === 'pos') pos = q; else if (nm_ === 'nor') nor = q; else col = q; } };
  const put = (x, y, z, a, b, c, k) => { pos[n] = x; pos[n + 1] = y; pos[n + 2] = z; nor[n] = a; nor[n + 1] = b; nor[n + 2] = c; col[n] = k.r; col[n + 1] = k.g; col[n + 2] = k.b; n += 3; };
  return {
    add(g, m, hex) {
      const gg = ni(g), c = colOf(hex), e = m.elements; nm.getNormalMatrix(m); const ne = nm.elements;
      const P = gg.attributes.position.array, N = gg.attributes.normal.array, cnt = gg.attributes.position.count; need(cnt * 3);
      let lx = 1e9, ly = 0, lz = 0, ox = 0, oy = 0, oz = 0;
      for (let i = 0; i < cnt; i++) {
        const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
        const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
        if (nx !== lx || ny !== ly || nz !== lz) { lx = nx; ly = ny; lz = nz; ox = ne[0] * nx + ne[3] * ny + ne[6] * nz; oy = ne[1] * nx + ne[4] * ny + ne[7] * nz; oz = ne[2] * nx + ne[5] * ny + ne[8] * nz; const l = Math.hypot(ox, oy, oz) || 1; ox /= l; oy /= l; oz /= l; }
        put(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14], ox, oy, oz, c);
      }
    },
    // a free triangle (flat colour); up=true flips the winding so the normal points +Y
    tri(a, b, c, hex, up = false) {
      const k = colOf(hex), e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      if (up && ny < 0) { [b, c] = [c, b]; nx = -nx; ny = -ny; nz = -nz; }
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; need(9);
      for (const p of [a, b, c]) put(p[0], p[1], p[2], nx, ny, nz, k);
    },
    geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos.slice(0, n), 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor.slice(0, n), 3)); g.setAttribute('color', new THREE.BufferAttribute(col.slice(0, n), 3)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; },
    tris: () => n / 9,
  };
}
const BOX = new THREE.BoxGeometry(1, 1, 1), box = (acc, hex, x, y0, z, w, h, d, ry = 0) => acc.add(BOX, M4(x, y0 + h / 2, z, ry, w, h, d), hex);
const FR = new Map(), cyl = (acc, hex, x, y0, z, r0, r1, h, n = 6, caps = false) => { const k = (r1 / r0).toFixed(3) + '|' + n + caps; let g = FR.get(k); if (!g) { g = new THREE.CylinderGeometry(r1 / r0, 1, 1, n, 1, !caps); FR.set(k, g); } acc.add(g, M4(x, y0 + h / 2, z, 0, r0, h, r0), hex); };
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _m1 = new THREE.Matrix4(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _Z = new THREE.Vector3(0, 0, 1);
// a tilted beam from a to b (x,y,z): t thick, w wide (horizontal, across the run)
const beam = (acc, hex, a, b, t, w) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], h = Math.hypot(dx, dz), len = Math.hypot(h, dy); if (len < 1e-3) return;
  _q1.setFromAxisAngle(UP, Math.atan2(-dz, dx)); _q2.setFromAxisAngle(_Z, Math.atan2(dy, h)); _q1.multiply(_q2);
  _v1.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); _v2.set(len + 0.02, t, w); acc.add(BOX, _m1.compose(_v1, _q1, _v2), hex);
};

export function buildBotanic(G, L, group) {
  const t0 = performance.now(), Ty = L.terrainY, stats = { draws: 0, tris: 0, ms: 0, figs: 0, weeping: 0, bunya: 0, cook: 0, palms: 0, royal: 0, bamboo: 0, boardwalks: 0, railM: 0, lamps: 0, lilies: 0, reeds: 0, rocks: 0, fountains: 0, colliders: 0, tris_struct: 0, tris_pines: 0, tris_palms: 0, tris_bamboo: 0, tris_trees_inst: 0 };
  const park = L.map.parks.find((p) => p.name === 'Brisbane City Botanic Gardens');
  if (!park) return { group: null, stats };
  const ring = park.outer, ZMAX = 1590;
  const bam = L.map.parks.filter((p) => p.name === 'Bamboo Grove').map((p) => p.outer);
  const ponds = L.map.water.filter((w) => w.river === false && w.outer.length > 8 && w.outer[0][0] > 700 && w.outer[0][0] < 1100 && w.outer[0][1] > 1100 && w.outer[0][1] < 1600);
  const lily = ponds.find((w) => w.name === 'The Lillyponds');
  const wl = L.waterY;
  const surf = (x, z) => L.surfaceAt(x, z);
  const grass = (x, z, r = 0) => surf(x, z) === 'grass' && (!r || (surf(x + r, z) === 'grass' && surf(x - r, z) === 'grass' && surf(x, z + r) === 'grass' && surf(x, z - r) === 'grass'));
  const rnd = (() => { let s = 0x2b07a115; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
  const addC = (x, z, r, h, tag = 'tree', y = Ty(x, z)) => { G.collision.addCircle({ x, z, r, y0: y - 1, y1: y + h, tag }); stats.colliders++; };
  // spatial hash: the generic map trees, + buildings, + what is placed here
  const CELL = 6, hash = new Map(), hk = (x, z) => ((Math.floor(x / CELL) + 4096) * 8192) + Math.floor(z / CELL) + 4096;
  const hadd = (x, z, r) => { const k = hk(x, z); let a = hash.get(k); if (!a) hash.set(k, a = []); a.push(x, z, r); };
  const hnear = (x, z, r) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = hash.get(hk(x + i * CELL, z + j * CELL)); if (a) for (let q = 0; q < a.length; q += 3) if (Math.hypot(a[q] - x, a[q + 1] - z) < r + a[q + 2]) return true; } return false; };
  let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9; for (const p of ring) { bx0 = Math.min(bx0, p[0]); bx1 = Math.max(bx1, p[0]); bz0 = Math.min(bz0, p[1]); bz1 = Math.max(bz1, p[1]); }
  const inPark = (x, z) => x > bx0 && x < bx1 && z > bz0 && z < Math.min(bz1, ZMAX) && inRing(ring, x, z);
  for (const t of L.map.trees) if (t[0] > bx0 - 8 && t[0] < bx1 + 8 && t[1] > bz0 - 8 && t[1] < bz1 + 8) hadd(t[0], t[1], 0.4);
  const blds = []; for (const b of L.map.buildings) { const r = b.ring; if (!r || !r[0]) continue; let a0 = 1e9, a1 = -1e9, c0 = 1e9, c1 = -1e9; for (const p of r) { a0 = Math.min(a0, p[0]); a1 = Math.max(a1, p[0]); c0 = Math.min(c0, p[1]); c1 = Math.max(c1, p[1]); } if (a1 > bx0 - 30 && a0 < bx1 + 30 && c1 > bz0 - 30 && c0 < bz1 + 30) blds.push([a0 - 3, a1 + 3, c0 - 3, c1 + 3, r]); }
  const inBld = (x, z) => blds.some((b) => x > b[0] && x < b[1] && z > b[2] && z < b[3] && (inRing(b[4], x, z) || b[4].some((p, i) => i % 2 === 0 && Math.hypot(p[0] - x, p[1] - z) < 4)));
  const inPond = (x, z, d = 0) => ponds.some((w) => { const b = bbOf(w.outer); return x > b[0] - d && x < b[1] + d && z > b[2] - d && z < b[3] + d; }) && ponds.some((w) => inRing(w.outer, x, z) || (d > 0 && w.outer.some((p, i) => i % 2 === 0 && Math.hypot(p[0] - x, p[1] - z) < d)));
  const okAt = (x, z, r, avenue = false) => !hnear(x, z, r) && (avenue || inPark(x, z)) && !inPond(x, z, r + 3) && grass(x, z, r * 0.4) && !inBld(x, z);

  const S = Acc();
  const TIMBER = 0x7a5c3c, TIMBER2 = 0x6a4e32, POST = 0x4a3a2a, CONC = 0xa8a59c, STEEL = 0x8a8f94, LAMP = 0x2c3a30;

  // ---- trees (G.bneTrees variants, like vicpark.js) ----
  const TV0 = G.bneTrees, TV = TV0 && TV0.variants.length > 3 ? { ...TV0, variants: [TV0.variants[1], TV0.variants[3]] } : null, nV = TV ? 2 : 0, tl = TV ? TV.variants.map(() => []) : [];
  const putTree = (x, y, z, sxz, sy) => { if (!TV) return; const k = Math.floor(rnd() * nV); tl[k].push(M4(x, y - 0.1, z, rnd() * 6.28, sxz, sy, sxz)); };
  const pineL = [], palmL = [], palmC = [], bamL = [];
  const tree = (kind, x, z, y = Ty(x, z)) => {
    if (kind === 'fig') {            // Moreton Bay fig: huge spreading crown, buttressed trunk
      const s = 2.9 + rnd() * 0.8; putTree(x, y, z, s, s * (0.82 + rnd() * 0.18));
      addC(x, z, 1.5, 12, 'tree', y); hadd(x, z, s * 2.2); stats.figs++;
    } else if (kind === 'weep') {    // weeping fig (Ficus benjamina) avenue tree: taller, narrower, dense
      const s = 1.6 + rnd() * 0.35; putTree(x, y, z, s, s * (1.25 + rnd() * 0.2));
      addC(x, z, 0.5, 12, 'tree', y); hadd(x, z, s * 1.6); stats.weeping++;
    } else if (kind === 'bunya' || kind === 'cook') {
      const b = kind === 'bunya', s = b ? 0.8 + rnd() * 0.35 : 0.85 + rnd() * 0.3;
      pineL.push({ m: M4(x, y - 0.1, z, rnd() * 6.28, b ? s : s * 0.5, b ? s : s * 1.15, b ? s : s * 0.5), c: colOf(b ? 0xffffff : (rnd() < 0.5 ? 0xe4f0dc : 0xf2f6e8)) });
      addC(x, z, b ? 0.7 : 0.4, 20, 'tree', y); hadd(x, z, b ? 4 : 2); stats[kind]++;
    } else if (kind === 'royal') {   // Roystonea regia: smooth pale trunk, bulge, green crownshaft
      const h = 14 + rnd() * 4;
      cyl(S, 0xbab4a6, x, y, z, 0.42, 0.28, h, 7); cyl(S, 0x5a8a3a, x, y + h - 1.6, z, 0.3, 0.3, 1.6, 6);
      palmL.push(M4(x, y + h, z, rnd() * 6, 1.8, 1.7, 1.8)); palmC.push(colOf(rnd() < 0.5 ? 0x3a6a2c : 0x4a7a34));
      addC(x, z, 0.4, h, 'tree', y); hadd(x, z, 1.6); stats.royal++;
    } else {                         // palm
      const h = 6 + rnd() * 5;
      cyl(S, 0x7a6c58, x, y, z, 0.3, 0.2, h, 6);
      palmL.push(M4(x, y + h, z, rnd() * 6, 1, 1, 1)); palmC.push(colOf(rnd() < 0.5 ? 0x3a6a2c : 0x4a7a34));
      addC(x, z, 0.3, h, 'tree', y); hadd(x, z, 1.2); stats.palms++;
    }
  };
  const scatter = (kind, n, x0, x1, z0, z1, r, filt, tries = 14) => {
    for (let k = 0, g = 0; k < n && g < n * tries; g++) {
      const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
      if (filt && !filt(x, z)) continue; if (!okAt(x, z, r)) continue; tree(kind, x, z); k++;
    }
  };

  // ---- walkways: timber / concrete decks on posts with rails ----
  // o: w (m), deck / rail / post (hex), floor(x, z) -> the lowest deck height there (null: follow the ground), cut (m above floor where the ground
  // stops the deck), steel (round balusters), tag
  const BIG = -1e9;
  const walk = (pts, o) => {
    const P = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / (o.seg || 4.2)));
      for (let k = 0; k < n; k++) P.push([x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n]);
    }
    P.push(pts[pts.length - 1]);
    // clip at the playable edge, and where the ground climbs out of reach of a floored deck
    const Q = [];
    for (const p of P) {
      if (p[1] > ZMAX) { const q = Q[Q.length - 1]; if (q) { const t = (ZMAX - q[1]) / (p[1] - q[1]); Q.push([q[0] + (p[0] - q[0]) * t, ZMAX]); } break; }
      const fl = o.floor ? o.floor(p[0], p[1]) : BIG;
      if (fl > BIG && Ty(p[0], p[1]) + 0.22 > fl + (o.cut || 2.5)) break;
      Q.push(p);
    }
    if (Q.length < 2) return;
    const g = Q.map(([x, z]) => Ty(x, z) + 0.22), fl = Q.map(([x, z]) => (o.floor ? o.floor(x, z) : BIG));
    let y = g.map((v, i) => Math.max(v, fl[i]));
    for (let pass = 0; pass < 2; pass++) y = y.map((v, i) => Math.max(g[i], fl[i], (y[Math.max(0, i - 1)] + v * 2 + y[Math.min(y.length - 1, i + 1)]) / 4));
    const hw = o.w / 2 + 0.12;
    for (let i = 0; i + 1 < Q.length; i++) {
      const [x0, z0] = Q[i], [x1, z1] = Q[i + 1], l = Math.hypot(x1 - x0, z1 - z0) || 1, nx = -(z1 - z0) / l, nz = (x1 - x0) / l;
      beam(S, o.deck, [x0, y[i] - 0.07, z0], [x1, y[i + 1] - 0.07, z1], 0.14, hw * 2);
      for (const sd of [-1, 1]) {
        const ax = x0 + nx * hw * sd, az = z0 + nz * hw * sd, bx = x1 + nx * hw * sd, bz = z1 + nz * hw * sd;
        beam(S, o.rail, [ax, y[i] + 1.02, az], [bx, y[i + 1] + 1.02, bz], 0.07, 0.09);
        beam(S, o.rail, [ax, y[i] + 0.52, az], [bx, y[i + 1] + 0.52, bz], 0.04, 0.05);
        if (i % 2 === 0) cyl(S, o.rail, ax, y[i] - 0.05, az, 0.04, 0.04, 1.05, 4);
        // collider: keep the player on the deck (the wall's solid side is outside the deck)
        const yy = Math.min(y[i], y[i + 1]);
        G.collision.addWall({ ax, az, bx, bz, nx: -nx * sd, nz: -nz * sd, y0: yy - 0.4, y1: yy + 1.2, tag: 'barrier' }); stats.colliders++;
      }
      if (i % 2 === 0) {   // trestle: a post under each edge + a cross beam
        let pGround = 1e9; for (const sd of [-1, 1]) { const px = x0 + nx * (hw - 0.2) * sd, pz = z0 + nz * (hw - 0.2) * sd, gy = Ty(px, pz); pGround = Math.min(pGround, gy); const hgt = y[i] - 0.14 - (gy - 0.1); if (hgt > 0.3) { cyl(S, o.post, px, gy - 0.1, pz, 0.11, 0.1, hgt, 5); if (hgt > 1.2) addC(px, pz, 0.14, hgt, 'prop', gy - 0.1); } }
        if (y[i] - 0.14 - pGround > 0.9) box(S, o.post, x0, y[i] - 0.3, z0, 0.12, 0.14, hw * 2 - 0.1, Math.atan2(-(z1 - z0), x1 - x0));
      }
    }
    // end caps: a rail across the open end that sits over water
    stats.boardwalks++; stats.railM += Math.round(Q.length * (o.seg || 4.2));
  };

  // pond floor: the deck must clear the water of whichever pond it crosses
  const pondFloor = (x, z) => { for (const w of ponds) if (inRing(w.outer, x, z)) return Math.max(w.level, wl) + 0.35; return BIG; };
  const E = (id) => L.map.elevatedPaths.find((e) => e.id === id);
  // Mangrove Walk (timber over the west bank, deck ~1.8 m above the water)
  { const e = E(740689090); if (e) walk(e.pts, { w: e.width || 2.4, deck: TIMBER, rail: TIMBER2, post: POST, floor: () => wl + 1.8, cut: 2.6 }); }
  // City Botanic Gardens Riverwalk: a concrete cycleway + footway cantilevered over the river
  for (const id of [711022320]) { const e = E(id); if (e) walk(e.pts, { w: e.width || 2.4, deck: CONC, rail: STEEL, post: 0x8d8a82, floor: () => wl + 2.4, cut: 2.2 }); }
  // Hill's Avenue boardwalk down the escarpment, and the rainforest-pond boardwalks
  for (const id of [757734452, 1061054073, 1061054064, 1164104260]) { const e = E(id); if (e) walk(e.pts, { w: e.width || 2.4, deck: TIMBER, rail: TIMBER2, post: POST, floor: id > 1e9 ? pondFloor : null, cut: 2.6, seg: 3.2 }); }

  // ---- riverside railing: along the top of the east bank, scanned from the terrain (the river is where the ground drops below ~1 m) ----
  {
    const pts = [];
    for (let z = 1102; z <= ZMAX - 2; z += 7) {
      let xb = null;
      if (Ty(930, z) < 1.2) { pts.push(null); continue; }
      for (let x = 930; x < 1120; x += 2) { const t = Ty(x, z); if (t < 0.9 || Ty(x + 3, z) < t - 2.2) { xb = x; break; } }   // the top of the bank
      if (xb === null) { pts.push(null); continue; }
      const xi = xb - 0.8;
      if (surf(xi, z) === 'water' || surf(xi, z) === 'road' || inBld(xi, z)) { pts.push(null); continue; }
      pts.push([xi, z]);
    }
    let run = [];
    const flush = () => {
      if (run.length >= 3) {
        for (let i = 0; i < run.length; i++) {
          const [x, z] = run[i], y = Ty(x, z);
          cyl(S, STEEL, x, y, z, 0.05, 0.045, 1.1, 5);
          if (i + 1 < run.length) {
            const [x1, z1] = run[i + 1], y1 = Ty(x1, z1);
            beam(S, STEEL, [x, y + 1.08, z], [x1, y1 + 1.08, z1], 0.05, 0.05); beam(S, STEEL, [x, y + 0.6, z], [x1, y1 + 0.6, z1], 0.035, 0.035);
            if (true) { const x2 = run[i + 1]; G.collision.addWall({ ax: x, az: z, bx: x2[0], bz: x2[1], nx: -1, nz: 0, y0: Math.min(y, y1) - 1, y1: Math.max(y, y1) + 1.3, tag: 'barrier' }); stats.colliders++; }
          }
        }
        stats.railM += Math.round(run.length * 7);
      }
      run = [];
    };
    for (const p of pts) { if (!p || (run.length && Math.abs(p[0] - run[run.length - 1][0]) > 9)) { flush(); } if (p) run.push(p); }
    flush();
  }

  // ---- Lillyponds: rocks round the shore, reeds, lilies, the island's fountain jets ----
  if (lily) {
    const o = lily.outer, inn = lily.inner && lily.inner[0], lv = Math.max(lily.level, wl);
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of o) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    const inWater = (x, z) => inRing(o, x, z) && !(inn && inRing(inn, x, z));
    for (let k = 0, g = 0; k < 40 && g < 240; g++) {
      const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); if (!inWater(x, z) || !inWater(x + 2.5, z - 2.5) || !inWater(x - 2.5, z + 2.5)) continue;
      const r = 0.35 + rnd() * 0.3, a0 = rnd() * 6.28, hex = rnd() < 0.2 ? 0xe8a0c0 : (rnd() < 0.5 ? 0x4f8a3c : 0x3d7634);
      for (let q = 0; q < 5; q++) { const a = a0 + q * 1.2566, b = a + 1.2566; S.tri([x, lv + 0.05, z], [x + Math.cos(a) * r, lv + 0.05, z + Math.sin(a) * r], [x + Math.cos(b) * r, lv + 0.05, z + Math.sin(b) * r], hex, true); }
      k++; stats.lilies++;
    }
    const edge = (ring) => {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let s = 0; s < l; s += 5) {
          const x = a[0] + (b[0] - a[0]) * s / l + (rnd() - 0.5), z = a[1] + (b[1] - a[1]) * s / l + (rnd() - 0.5), r = rnd();
          if (r < 0.15) { const sc = 0.35 + rnd() * 0.4; S.add(ROCK, M4(x, Math.max(lv, Ty(x, z)) - 0.05, z, rnd() * 6, sc * 1.4, sc * 0.8, sc), 0x6f6f68); stats.rocks++; }
          else if (r < 0.75 && stats.reeds < 40) { for (let q = 0; q < 2; q++) { const h = 0.9 + rnd() * 0.9, qx = x + (rnd() - 0.5) * 1.1, qz = z + (rnd() - 0.5) * 1.1, hex = rnd() < 0.5 ? 0x7a8a46 : 0x5f7a3a; S.tri([qx - 0.05, lv - 0.1, qz], [qx + 0.05, lv - 0.1, qz], [qx + (rnd() - 0.5) * 0.5, lv + h, qz + (rnd() - 0.5) * 0.5], hex); S.tri([qx, lv - 0.1, qz - 0.05], [qx, lv - 0.1, qz + 0.05], [qx + (rnd() - 0.5) * 0.4, lv + h * 0.9, qz + (rnd() - 0.5) * 0.4], hex); } stats.reeds++; }
        }
      }
    };
    edge(o); if (inn) edge(inn);
    // the OSM fountain nodes that stand in the pond: a plinth and a thin jet
    for (const f of L.map.furniture) if (f.kind === 'fountain' && f.x > x0 && f.x < x1 && f.z > z0 && f.z < z1 && inWater(f.x, f.z)) {
      cyl(S, 0x8c8780, f.x, lv - 0.2, f.z, 0.6, 0.5, 0.7, 8, true); cyl(S, 0xdfeaf0, f.x, lv + 0.5, f.z, 0.1, 0.02, 2.4, 5); S.add(new THREE.OctahedronGeometry(0.3, 0), M4(f.x, lv + 0.7, f.z, 0, 1, 0.5, 1), 0xcfe0e8);
      addC(f.x, f.z, 0.6, 1, 'prop', lv - 0.3); stats.fountains++;
    }
  }
  // Walter Hill Fountain (1867): tiered stone basin (furniture 'fountain' node at 934,1372)
  { const f = L.map.furniture.find((q) => q.kind === 'fountain' && Math.hypot(q.x - 934, q.z - 1372) < 12);
    if (f) { const y = Ty(f.x, f.z);
      cyl(S, 0xb8b4a8, f.x, y - 0.3, f.z, 2.4, 2.3, 0.9, 12, true); cyl(S, 0x9fc6d2, f.x, y + 0.55, f.z, 2.1, 2.1, 0.04, 12, true); cyl(S, 0xa8a49a, f.x, y + 0.5, f.z, 0.55, 0.35, 2.0, 8);
      cyl(S, 0xb8b4a8, f.x, y + 2.3, f.z, 1.2, 0.9, 0.3, 10, true); cyl(S, 0x9fc6d2, f.x, y + 2.58, f.z, 1.0, 1.0, 0.04, 10, true); cyl(S, 0xa8a49a, f.x, y + 2.5, f.z, 0.22, 0.14, 1.3, 6); cyl(S, 0xdfeaf0, f.x, y + 3.5, f.z, 0.06, 0.02, 0.8, 5);
      addC(f.x, f.z, 2.4, 4, 'prop', y); hadd(f.x, f.z, 3); stats.fountains++; } }

  // ---- trees ----
  const md = E(44227508);
  if (md) {   // Main Drive (mapped as 'elevated', never drawn): weeping figs both sides at +-8.5 m; bunya pines on an outer line at +-17 m
    const pts = md.pts; let acc = 0, side = 1, accB = 7;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.5) continue; const ux = (x1 - x0) / l, uz = (z1 - z0) / l;
      for (let s = acc; s < l; s += 33) for (const sd of [-1, 1]) { const x = x0 + ux * s - uz * 8.5 * sd, z = z0 + uz * s + ux * 8.5 * sd; if (okAt(x, z, 2.2, true)) tree('weep', x, z); }
      acc = ((acc + Math.ceil(Math.max(0, l - acc) / 33) * 33) - l);
      for (let s = accB; s < l; s += 26) for (const sd of [-1, 1]) { const x = x0 + ux * s - uz * 17 * sd, z = z0 + uz * s + ux * 17 * sd; if (okAt(x, z, 3.2, true)) tree('bunya', x, z); }
      accB = ((accB + Math.ceil(Math.max(0, l - accB) / 26) * 26) - l);
    }
  }
  scatter('fig', 5, 690, 1010, 1130, 1570, 6);
  scatter('bunya', 6, 760, 1010, 1120, 1560, 4);
  // Cook pine avenue: a ring of narrow tiered pines round the Formal Flower Garden (inferred line)
  for (let a = 0; a < 6.28; a += 0.7) { const x = 903 + Math.cos(a) * 26, z = 1237 + Math.sin(a) * 26; if (okAt(x, z, 2)) tree('cook', x, z); }
  scatter('cook', 4, 700, 1000, 1280, 1560, 3);
  // the royal palm circle (Roystonea regia tags on the NE lawn, centre ~888,1085): an inner ring, the tagged trees stay as they are
  for (let a = 0; a < 6.28; a += 0.45) { const x = 888 + Math.cos(a) * 11, z = 1085 + Math.sin(a) * 11; if (okAt(x, z, 1.5)) tree('royal', x, z); }
  scatter('palm', 12, 700, 1010, 1140, 1560, 2);

  // ---- Bamboo Grove: clumps inside the two wood rings ----
  if (bam.length) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const r of bam) for (const p of r) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    for (let k = 0, g = 0; k < 60 && g < 1200; g++) {
      const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
      if (!bam.some((r) => inRing(r, x, z)) || hnear(x, z, 1.7) || surf(x, z) !== 'grass' || inBld(x, z)) continue;
      const s = 0.7 + rnd() * 0.55; bamL.push(M4(x, Ty(x, z) - 0.05, z, rnd() * 6.28, s, s * (0.9 + rnd() * 0.2), s));
      addC(x, z, 0.7, 6, 'tree'); hadd(x, z, 1.1); k++; stats.bamboo++;
    }
  }

  // ---- heritage lamp posts along the footways and Main Drive (dark green cast iron) ----
  const lampList = [];
  for (const p of L.map.paths) {
    if (p.cls !== 'footway' && p.cls !== 'cycleway' && p.cls !== 'pedestrian') continue; if (!(p.width >= 2.4 || p.cls !== 'footway')) continue; if (!p.pts.some((q) => inPark(q[0], q[1]))) continue;
    let acc = 22;
    for (let i = 0; i + 1 < p.pts.length && lampList.length < 24; i++) {
      const [x0, z0] = p.pts[i], [x1, z1] = p.pts[i + 1], l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.5) continue; const ux = (x1 - x0) / l, uz = (z1 - z0) / l;
      for (let s = acc; s < l; s += 48) { const x = x0 + ux * s - uz * 2.2, z = z0 + uz * s + ux * 2.2; if (inPark(x, z) && grass(x, z, 0.4) && !hnear(x, z, 0.8) && !inBld(x, z) && !inPond(x, z, 3)) { lampList.push([x, Ty(x, z), z]); hadd(x, z, 0.3); } acc = s + 48 - l; }
    }
  }
  const lg = Acc(); cyl(lg, LAMP, 0, 0, 0, 0.13, 0.07, 3.0, 6); cyl(lg, LAMP, 0, 0, 0, 0.2, 0.15, 0.35, 6, true); box(lg, LAMP, 0, 3.0, 0, 0.34, 0.08, 0.34); lg.add(new THREE.OctahedronGeometry(0.2, 0), M4(0, 3.28, 0, 0, 1, 1.3, 1), 0xf2e6b8); cyl(lg, LAMP, 0, 3.45, 0, 0.18, 0.02, 0.2, 6);
  const lgeo = lg.geo();
  for (const [x, y, z] of lampList) { S.add(lgeo, M4(x, y, z, rnd() * 6.28), 0xffffff); addC(x, z, 0.14, 3.3, 'pole', y); stats.lamps++; }

  // ---- assemble ----
  const out = new THREE.Group(); out.name = 'bne_botanic'; group.add(out);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.02 });
  const mk = (geo, m, name, shadow) => { const mesh = new THREE.Mesh(geo, m); mesh.name = name; mesh.castShadow = shadow; mesh.receiveShadow = true; out.add(mesh); stats.draws++; return mesh; };
  if (S.tris()) { stats.tris_struct = Math.round(S.tris()); mk(S.geo(), mat, 'botanic_structure', true); }
  const cnt = (geo) => (geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3);
  if (TV) {
    const trees = new THREE.Group(); trees.name = 'botanic_trees'; out.add(trees);
    for (let k = 0; k < TV.variants.length; k++) {
      const ml = tl[k]; if (!ml.length) continue;
      for (const { geo, mat: m } of TV.variants[k]) {
        const im = new THREE.InstancedMesh(geo, m, ml.length); ml.forEach((mm, i) => im.setMatrixAt(i, mm));
        im.castShadow = true; im.receiveShadow = true; im.name = 'botanic_trees'; im.computeBoundingSphere(); trees.add(im); stats.draws++; stats.tris_trees_inst += Math.round(cnt(geo) * ml.length);
      }
    }
    const all = tl.flat();
    if (TV.farGeo && all.length) {
      const far = new THREE.Group(); far.name = 'botanic_trees_far'; out.add(far);
      const im = new THREE.InstancedMesh(TV.farGeo, TV.foliage.mat, all.length); all.forEach((mm, i) => im.setMatrixAt(i, mm));
      im.castShadow = true; im.receiveShadow = true; im.name = 'botanic_trees_far'; im.computeBoundingSphere(); far.add(im); stats.draws++;
      G.lod?.splitGroup(trees, () => 'detail', 120); G.lod?.splitGroup(far, () => 'far', 120);
      if (!G.lod?.on) far.visible = false;
      try { followSun(G, far); } catch (e) { /* node test */ }
    }
    try { followSun(G, trees); } catch (e) { /* node test */ }
  }
  const inst = (name, geo, list, cols, m, shadow) => {
    if (!list.length) return 0;
    const im = new THREE.InstancedMesh(geo, m, list.length); list.forEach((mm, i) => im.setMatrixAt(i, mm)); if (cols) { cols.forEach((c, i) => im.setColorAt(i, c)); im.instanceColor.needsUpdate = true; }
    im.instanceMatrix.needsUpdate = true; im.name = name; im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); out.add(im); stats.draws++;
    return Math.round(cnt(geo) * list.length);
  };
  // pines: a bare straight trunk, then whorled tiers of drooping branch-cones (bunya: domed crown to ~30 m; Cook / hoop pine: the same, squeezed narrow)
  if (pineL.length) {
    const P = Acc(), NT = 16, GR = [0x2a4624, 0x35552c, 0x2f4f2a, 0x3d5e30, 0x26421f];
    cyl(P, 0x5a4a3c, 0, 0, 0, 0.65, 0.3, 31, 6);
    // many shallow overlapping whorls with a rounded (sin) envelope: soft silhouette, domed top
    for (let i = 0; i < NT; i++) { const t = i / (NT - 1), r = 1.6 + 4.3 * Math.sin(Math.PI * (0.12 + 0.78 * Math.min(1, t * 0.95 + 0.05))) * (1 - 0.15 * t), g = new THREE.ConeGeometry(r, 2.8, 8, 1, true); g.rotateY(i * 0.7); P.add(g, M4(0, 12.8 + i * 1.0 + 1.4, 0, 0, 1, 1, 1), GR[(i * 2 + (i % 3)) % 5]); }
    const dome = new THREE.SphereGeometry(2.4, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2); P.add(dome, M4(0, 28.6, 0, 0.3, 1, 0.7, 1), 0x3a5c2e);
    const pg = P.geo(); stats.tris_pines = inst('botanic_pines', pg, pineL.map((p) => p.m), pineL.map((p) => p.c), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), true);
  }
  if (palmL.length) {
    const P = Acc(), fr = (a, hex) => { const c = [Math.cos(a), Math.sin(a)], t = [-c[1] * 0.45, c[0] * 0.45]; P.tri([0, 0, 0], [c[0] * 1.6 + t[0], 0.45, c[1] * 1.6 + t[1]], [c[0] * 3.3, -1.2, c[1] * 3.3], hex); P.tri([0, 0, 0], [c[0] * 3.3, -1.2, c[1] * 3.3], [c[0] * 1.6 - t[0], 0.45, c[1] * 1.6 - t[1]], hex); };
    for (let i = 0; i < 9; i++) fr(i / 9 * 6.2832, 0xffffff);
    const pg = P.geo(); pg.deleteAttribute('color'); stats.tris_palms = inst('botanic_palms', pg, palmL, palmC, new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), true);
  }
  if (bamL.length) {   // one clump: 9 culms leaning out, olive-yellow, with leaf tufts at the tips
    const B = Acc();
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4 + 0.3, r0 = 0.15 + (i % 3) * 0.2, lean = 0.5 + (i % 4) * 0.35, h = 8.5 + (i % 5) * 0.9, tx = Math.cos(a) * (r0 + lean * 1.4), tz = Math.sin(a) * (r0 + lean * 1.4), bx = Math.cos(a) * r0, bz = Math.sin(a) * r0;
      const hex = i % 2 ? 0x8a9a44 : 0x7a8a3c, hw = 0.045;
      // culm: tapered triangular prism from base to tip
      const b = [[bx - hw, 0, bz - hw], [bx + hw, 0, bz - hw], [bx, 0, bz + hw]], t = [[tx - 0.015, h, tz - 0.015], [tx + 0.015, h, tz - 0.015], [tx, h, tz + 0.015]];
      for (let k = 0; k < 3; k++) { const k2 = (k + 1) % 3; B.tri(b[k], b[k2], t[k2], hex); B.tri(b[k], t[k2], t[k], hex); }
      for (let q = 0; q < 2; q++) {   // leaf fans (a drooping tuft at the tip and one lower on the culm)
        const f = 1 - q * 0.25, cx = bx + (tx - bx) * f, cy = h * f, cz = bz + (tz - bz) * f, la = a + q * 2.1;
        for (let k = 0; k < 2; k++) { const ka = la + k * 3.14; B.tri([cx, cy + 0.1, cz], [cx + Math.cos(ka) * 1.4, cy - 0.5, cz + Math.sin(ka) * 1.4], [cx + Math.cos(ka + 0.8) * 1.0, cy - 0.15, cz + Math.sin(ka + 0.8) * 1.0], q ? 0x5f8a34 : 0x6f9a3a); }
      }
    }
    const bg = B.geo(); stats.tris_bamboo = inst('botanic_bamboo', bg, bamL, null, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), true);
  }
  try { followSun(G, out); } catch (e) { /* (node test: no scene) */ }
  stats.tris = stats.tris_struct + stats.tris_pines + stats.tris_palms + stats.tris_bamboo + stats.tris_trees_inst;
  stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}
const ROCK = new THREE.IcosahedronGeometry(1, 0);
