// Victoria Park / Barrambin detail (Brisbane only; ?level=city never loads this). Sourced from map.json (the two park rings,
// the landbridge polygon, the lake, the cycleway / footbridge decks, the tennis pitches, Gilchrist Avenue) and the L7a research;
// the geometry and colours are inferred, no Google 3D tile data is used. Same patterns as parkland.js.
//
//   structure   one merged vertex-coloured mesh: bridge decks + rails (Barrambin-Spring Hill green bridge, the lake footbridge,
//               the wooden cycleway bridge), the draped landbridge planting deck + kerbs + benches, the Centenary Pool (water,
//               paving apron, fence), two Terrace Tennis courts (surface, lines, nets, fence), the Brisbane Tuff gate piers,
//               the bronze statue + plinth at the lake's east end
//   trees       InstancedMesh x3 (instanceColor): trunks, crowns (large figs on the ridge + Gilchrist Avenue, eucalypts on the
//               fairway lawns, the Gundoo Memorial Grove, ornamental trees on the landbridge), palm crowns (pool, gate)
//   lake        InstancedMesh: lily pads, reed clumps, rock edging
//   lamps       InstancedMesh: path / Gilchrist Avenue / landbridge lamps (collision circles)
// Everything stands on terrainY, only on grass ground inside the park (never on a road, path, building or in the water).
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
    // a free triangle (flat colour); up=true flips the winding so the normal points +Y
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

export function buildVicPark(G, L, group) {
  const t0 = performance.now(), Ty = L.terrainY, stats = { draws: 0, tris: 0, ms: 0, figs: 0, eucs: 0, grove: 0, palms: 0, bridges: 0, lamps: 0, lilies: 0, reeds: 0, rocks: 0, courts: 0, pools: 0, colliders: 0 };
  const rings = L.map.parks.filter((p) => p.name === 'Victoria Park / Barrambin').map((p) => p.outer);
  const lbp = L.map.parks.find((p) => p.name === 'Victoria Park landbridge');
  if (!rings.length) return { group: null, stats };
  const lake = L.map.water.find((w) => w.river === false && w.outer.length > 40 && Math.abs(w.outer[0][0] - 150) < 80 && Math.abs(w.outer[0][1] + 900) < 120);
  const wl = lake ? Math.max(L.waterY, lake.level) : L.waterY;
  const inLake = (x, z, d = 0) => lake && inRing(lake.outer, x, z) || (d > 0 && lake && lake.outer.some((p, i) => i % 2 === 0 && Math.hypot(p[0] - x, p[1] - z) < d));
  const surf = (x, z) => L.surfaceAt(x, z);
  const grass = (x, z, r = 0) => surf(x, z) === 'grass' && (!r || (surf(x + r, z) === 'grass' && surf(x - r, z) === 'grass' && surf(x, z + r) === 'grass' && surf(x, z - r) === 'grass'));
  const rnd = (() => { let s = 0x3c6ef372; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
  const addC = (x, z, r, h, tag = 'tree', y = Ty(x, z)) => { G.collision.addCircle({ x, z, r, y0: y - 1, y1: y + h, tag }); stats.colliders++; };
  // a spatial hash of what is already standing: the generic map trees (furniture.js tree pits) + buildings + what we place
  const CELL = 6, hash = new Map(), hk = (x, z) => ((Math.floor(x / CELL) + 4096) * 8192) + Math.floor(z / CELL) + 4096;
  const hadd = (x, z, r) => { const k = hk(x, z); let a = hash.get(k); if (!a) hash.set(k, a = []); a.push(x, z, r); };
  const hnear = (x, z, r) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = hash.get(hk(x + i * CELL, z + j * CELL)); if (a) for (let q = 0; q < a.length; q += 3) if (Math.hypot(a[q] - x, a[q + 1] - z) < r + a[q + 2]) return true; } return false; };
  let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9; for (const r of rings) for (const p of r) { bx0 = Math.min(bx0, p[0]); bx1 = Math.max(bx1, p[0]); bz0 = Math.min(bz0, p[1]); bz1 = Math.max(bz1, p[1]); }
  const inPark = (x, z) => x > bx0 && x < bx1 && z > bz0 && z < bz1 && rings.some((r) => inRing(r, x, z));
  for (const t of L.map.trees) if (t[0] > bx0 - 8 && t[0] < bx1 + 8 && t[1] > bz0 - 8 && t[1] < bz1 + 8) hadd(t[0], t[1], 0.4);
  const blds = []; for (const b of L.map.buildings) { const r = b.ring; if (!r || !r[0] || r[0][0] < bx0 - 150 || r[0][0] > bx1 + 150 || r[0][1] < bz0 - 150 || r[0][1] > bz1 + 150) continue; let a0 = 1e9, a1 = -1e9, c0 = 1e9, c1 = -1e9; for (const p of r) { a0 = Math.min(a0, p[0]); a1 = Math.max(a1, p[0]); c0 = Math.min(c0, p[1]); c1 = Math.max(c1, p[1]); } if (a1 > bx0 && a0 < bx1 && c1 > bz0 && c0 < bz1) blds.push([a0 - 3, a1 + 3, c0 - 3, c1 + 3, r]); }
  const inBld = (x, z) => blds.some((b) => x > b[0] && x < b[1] && z > b[2] && z < b[3] && (inRing(b[4], x, z) || b[4].some((p, i) => i % 2 === 0 && Math.hypot(p[0] - x, p[1] - z) < 4)));
  const okAt = (x, z, r) => !hnear(x, z, r) && inPark(x, z) && !inLake(x, z, r + 4) && grass(x, z, r * 0.4) && !inBld(x, z);

  const S = Acc();
  const CONC = 0xa8a59c, TIMBER = 0x7a5c3c, TIMBER2 = 0x6a4e32, STEEL = 0x8a8f94, TUFF = 0x8d8068;

  // ---- grid-drape: a rotated rectangle (or a ring) as terrain-following quads (cells ~cs m) at +dy ----
  const drape = (hex, cx, cz, hu, hv, ang, dy, cs = 4, ring = null) => {
    const c = Math.cos(ang), s = Math.sin(ang), nu = Math.max(1, Math.round(hu * 2 / cs)), nv = Math.max(1, Math.round(hv * 2 / cs));
    const P = (a, b) => { const x = cx + c * a - s * b, z = cz + s * a + c * b; return [x, Ty(x, z) + dy, z]; };
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a0 = -hu + i * hu * 2 / nu, a1 = a0 + hu * 2 / nu, b0 = -hv + j * hv * 2 / nv, b1 = b0 + hv * 2 / nv;
      if (ring) { const m = P((a0 + a1) / 2, (b0 + b1) / 2); if (!inRing(ring, m[0], m[2])) continue; }
      const p00 = P(a0, b0), p10 = P(a1, b0), p11 = P(a1, b1), p01 = P(a0, b1);
      S.tri(p00, p10, p11, hex, true); S.tri(p00, p11, p01, hex, true);
    }
  };
  // outward-facing collision walls round a (possibly rotated) rectangle: a fence
  const fenceRect = (cx, cz, hu, hv, ang, y, post = 3, h = 1.2, hex = STEEL, wall = true) => {
    const c = Math.cos(ang), s = Math.sin(ang), W = (a, b) => [cx + c * a - s * b, cz + s * a + c * b];
    const cn = [W(-hu, -hv), W(hu, -hv), W(hu, hv), W(-hu, hv)];
    for (let i = 0; i < 4; i++) {
      const a = cn[i], b = cn[(i + 1) % 4], l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, n = Math.max(1, Math.round(l / post));
      let nx = dz, nz = -dx; if ((nx * ((a[0] + b[0]) / 2 - cx) + nz * ((a[1] + b[1]) / 2 - cz)) < 0) { nx = -nx; nz = -nz; }
      for (let k = 0; k <= n; k++) { const x = a[0] + dx * l * k / n, z = a[1] + dz * l * k / n; cyl(S, hex, x, y(x, z), z, 0.045, 0.04, h, 4); }
      for (let k = 0; k < n; k++) {
        const x0 = a[0] + dx * l * k / n, z0 = a[1] + dz * l * k / n, x1 = a[0] + dx * l * (k + 1) / n, z1 = a[1] + dz * l * (k + 1) / n, ry = Math.atan2(-dz, dx), sg = l / n;
        for (const hh of [h - 0.04, h * 0.5, 0.1]) box(S, hex, (x0 + x1) / 2, y((x0 + x1) / 2, (z0 + z1) / 2) + hh, (z0 + z1) / 2, sg, 0.04, 0.04, ry);
      }
      if (wall) { const yy = Math.min(Ty(a[0], a[1]), Ty(b[0], b[1])); G.collision.addWall({ ax: a[0], az: a[1], bx: b[0], bz: b[1], nx, nz, y0: yy - 1, y1: yy + h + 0.5, tag: 'barrier' }); stats.colliders++; }
    }
  };

  const lampList = [];
  // trees: the map's own street-tree variants (index.js, G.bneTrees: same branching skeleton, foliage material, far stand-in),
  // instanced at larger scale: wide figs, tall narrow eucalypts, small ornamentals. Palms keep their own trunk + frond mesh.
  const TV0 = G.bneTrees, TV = TV0 && TV0.variants.length > 3 ? { ...TV0, variants: [TV0.variants[1], TV0.variants[3]] } : null, nV = TV ? 2 : 0, tl = TV ? TV.variants.map(() => []) : [];
  const putTree = (x, y, z, sxz, sy) => { if (!TV) return; const k = Math.floor(rnd() * nV); tl[k].push(M4(x, y - 0.1, z, rnd() * 6.28, sxz, sy, sxz)); };
  const palmL = [], palmC = [];
  const tree = (kind, x, z, y = Ty(x, z), sc = 1) => {
    if (kind === 'fig') {
      const s = (2.6 + rnd() * 1.0) * sc;
      putTree(x, y, z, s, s * (0.85 + rnd() * 0.2));
      addC(x, z, 1.0 * sc, 9, 'tree', y); hadd(x, z, s * 2.4); stats.figs++;
    } else if (kind === 'euc') {
      const w = 1.05 + rnd() * 0.45, h = 2.1 + rnd() * 0.8;
      putTree(x, y, z, w, w * h);
      addC(x, z, 0.35 * w, 12, 'tree', y); hadd(x, z, 2.4); stats.eucs++;
    } else if (kind === 'orn') {
      putTree(x, y, z, 1.3, 1.3);
      addC(x, z, 0.22, 4, 'tree', y); hadd(x, z, 1.8);
    } else {   // palm
      const h = 6 + rnd() * 5;
      cyl(S, 0x7a6c58, x, y, z, 0.3, 0.2, h, 6);
      palmL.push(M4(x, y + h, z, rnd() * 6, 1, 1, 1)); palmC.push(colOf(rnd() < 0.5 ? 0x3a6a2c : 0x4a7a34));
      addC(x, z, 0.3, h, 'tree', y); hadd(x, z, 1.2); stats.palms++;
    }
  };
  const scatter = (kind, n, x0, x1, z0, z1, r, filt, tries = 12) => {
    for (let k = 0, g = 0; k < n && g < n * tries; g++) {
      const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
      if (filt && !filt(x, z)) continue; if (!okAt(x, z, r)) continue; tree(kind, x, z); k++;
    }
  };

  // ---- bridges (decks + rails; the OSM decks are never drawn by the street builder) ----
  const decks = L.map.elevatedPaths.filter((e) => e.bridge && !e.tunnel && [65584411, 13861830, 8597144].includes(e.id));
  const gbId = 65584411;
  for (const e of decks) {
    const green = e.id === gbId, hw = (e.width || 2.4) / 2 + 0.15, deckHex = green ? 0xb4b0a4 : TIMBER, railHex = green ? STEEL : (e.id === 13861830 ? 0x6b6f72 : TIMBER2);
    const dy = (x, z) => (inLake(x, z, 3) ? Math.max(Ty(x, z), wl + 0.1) : Ty(x, z)) + 0.2;
    const pts = []; for (let i = 0; i + 1 < e.pts.length; i++) { const [x0, z0] = e.pts[i], [x1, z1] = e.pts[i + 1], l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / 3.5)); for (let k = 0; k < n; k++) pts.push([x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n]); }
    pts.push(e.pts[e.pts.length - 1]);
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], l = Math.hypot(x1 - x0, z1 - z0) + 0.05, ry = Math.atan2(-(z1 - z0), x1 - x0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, y = dy(mx, mz), nx = -(z1 - z0) / l, nz = (x1 - x0) / l;
      box(S, deckHex, mx, y - 0.14, mz, l, 0.18, hw * 2, ry);
      for (const sd of [-1, 1]) {
        const px = mx + nx * hw * sd, pz = mz + nz * hw * sd;
        box(S, railHex, px, y + 0.98, pz, l, 0.07, 0.07, ry); box(S, railHex, px, y + 0.5, pz, l, 0.04, 0.04, ry);
        if (i % 2 === 0) cyl(S, railHex, px, y - 0.05, pz, 0.05, 0.04, 1.05, 4);
      }
      if (i % 4 === 1) { const px = mx + nx * (hw + 0.6), pz = mz + nz * (hw + 0.6); if (grass(px, pz) && inPark(px, pz) && green) lampList.push([px, Ty(px, pz), pz]); }
    }
    stats.bridges++;
  }

  // ---- landbridge: the planted deck draped over the ICB cut (grass + a paved central walk), kerbs, benches, trees, lamps ----
  if (lbp) {
    const o = lbp.outer.slice(0, lbp.outer[0][0] === lbp.outer[lbp.outer.length - 1][0] && lbp.outer[0][1] === lbp.outer[lbp.outer.length - 1][1] ? -1 : undefined);
    let cx = 0, cz = 0; for (const p of o) { cx += p[0]; cz += p[1]; } cx /= o.length; cz /= o.length;
    // principal axis from the longest ring chord
    let best = 0, ang = 0; for (let i = 0; i < o.length; i++) for (let j = i + 1; j < o.length; j++) { const d = Math.hypot(o[j][0] - o[i][0], o[j][1] - o[i][1]); if (d > best) { best = d; ang = Math.atan2(o[j][1] - o[i][1], o[j][0] - o[i][0]); } }
    const ext = best / 2 + 4;
    drape(0x4f5f28, cx, cz, ext, 20, ang, 0.09, 3, o);
    // low concrete kerb round the ring
    for (let i = 0; i < o.length; i++) {
      const a = o[i], b = o[(i + 1) % o.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.5) continue;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; box(S, 0x9c9a94, mx, Ty(mx, mz) - 0.05, mz, l, 0.32, 0.35, Math.atan2(-(b[1] - a[1]), b[0] - a[0]));
    }
    // benches + lamps along the ring, ornamental trees inside
    for (let i = 0; i < o.length; i += 3) {
      const a = o[i], b = o[(i + 1) % o.length], dx = cx - a[0], dz = cz - a[1], dl = Math.hypot(dx, dz) || 1, x = a[0] + dx / dl * 2, z = a[1] + dz / dl * 2;
      if (i % 6 === 0) { box(S, TIMBER, x, Ty(x, z) + 0.4, z, 1.6, 0.08, 0.45, Math.atan2(-(b[1] - a[1]), b[0] - a[0])); box(S, 0x3c4146, x, Ty(x, z), z, 1.4, 0.4, 0.3, Math.atan2(-(b[1] - a[1]), b[0] - a[0])); }
      else lampList.push([x, Ty(x, z), z]);
    }
    for (let k = 0, g = 0; k < 8 && g < 200; g++) { const x = cx + (rnd() - 0.5) * ext * 1.6, z = cz + (rnd() - 0.5) * 30; if (!inRing(o, x, z) || hnear(x, z, 4.5)) continue; tree('orn', x, z); k++; }
  }

  // ---- lake: lilies, reeds, rock edging, the bronze statue + plinth at the east end ----
  const lilyL = [], lilyC = [], reedL = [], reedC = [], rockL = [], rockC = [];
  if (lake) {
    const o = lake.outer; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of o) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    for (let k = 0, g = 0; k < 50 && g < 500; g++) {
      const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); if (!inRing(o, x, z) || !inRing(o, x + 4, z - 4) || !inRing(o, x - 4, z + 4)) continue;
      if (decks.some((d) => d.pts.some((p, i) => i && Math.hypot((p[0] + d.pts[i - 1][0]) / 2 - x, (p[1] + d.pts[i - 1][1]) / 2 - z) < 4))) continue;
      const sc = 0.3 + rnd() * 0.3; lilyL.push(M4(x, wl + 0.05, z, rnd() * 6, sc, 1, sc)); lilyC.push(colOf(rnd() < 0.18 ? 0xe8a0c0 : (rnd() < 0.5 ? 0x4f8a3c : 0x3d7634))); k++; stats.lilies++;
    }
    for (let i = 0; i < o.length; i++) {
      const a = o[i], b = o[(i + 1) % o.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let s = 0; s < l; s += 6) {
        const x = a[0] + (b[0] - a[0]) * s / l + (rnd() - 0.5), z = a[1] + (b[1] - a[1]) * s / l + (rnd() - 0.5), r = rnd();
        if (r < 0.35) { const sc = 0.4 + rnd() * 0.5; rockL.push(M4(x, Math.max(wl, Ty(x, z)) - 0.1, z, rnd() * 6, sc * 1.4, sc * 0.75, sc)); rockC.push(colOf(0x6f6f68)); stats.rocks++; }
        else if (r < 0.8 && stats.reeds < 90) { for (let q = 0; q < 3; q++) { const sc = 0.8 + rnd() * 0.9, qx = x + (rnd() - 0.5) * 1.2, qz = z + (rnd() - 0.5) * 1.2; reedL.push(M4(qx, wl - 0.1, qz, rnd() * 6, 1, sc, 1)); reedC.push(colOf(rnd() < 0.5 ? 0x7a8a46 : 0x5f7a3a)); } stats.reeds++; }
      }
    }
    // statue at the east end (bronze figure on a stone plinth), shifted onto dry grass
    let sx = 233, sz = -1015; for (let k = 0; k < 14 && (inLake(sx, sz, 3) || !grass(sx, sz)); k++) sx += 2;
    if (grass(sx, sz) && inPark(sx, sz)) {
      const gy = Ty(sx, sz), gMin = Math.min(gy, Ty(sx - 1.1, sz - 1.1), Ty(sx + 1.1, sz - 1.1), Ty(sx - 1.1, sz + 1.1), Ty(sx + 1.1, sz + 1.1)); box(S, 0x8c8780, sx, gMin - 0.4, sz, 2.2, gy + 0.4 - (gMin - 0.4), 2.2); box(S, 0x9a958c, sx, gy + 0.4, sz, 1.4, 1.5, 1.4);
      cyl(S, 0x5c4a2e, sx, gy + 1.9, sz, 0.32, 0.22, 1.1, 6); S.add(new THREE.IcosahedronGeometry(0.2, 0), M4(sx, gy + 3.15, sz), 0x5c4a2e); cyl(S, 0x5c4a2e, sx, gy + 3.0, sz, 0.12, 0.1, 0.15, 6);
      G.collision.addBox({ minX: sx - 1.1, maxX: sx + 1.1, minZ: sz - 1.1, maxZ: sz + 1.1, y0: gy - 1, y1: gy + 3.4, tag: 'prop' }); stats.colliders++;
    }
  }

  // ---- Centenary Pool (leisure=swimming_pool 29336886 at 500,-945; 29336889 at 478,-967), lined with a paving apron and a fence ----
  for (let [px, pz, w, d, ang] of [[500, -945, 40, 23, 0], [478, -967, 21, 11, 0]]) {
    const hitB = (qx, qz) => { for (const b of blds) if (qx > b[0] && qx < b[1] && qz > b[2] && qz < b[3] && inRing(b[4], qx, qz)) return true; return false; };
    const hits = (qx, qz) => { for (let a = -w / 2 - 4; a <= w / 2 + 4; a += 3) for (const b of [-d / 2 - 4, -d / 4, 0, d / 4, d / 2 + 4]) if (hitB(qx + a, qz + b)) return true; return false; };
    if (hits(px, pz)) { let ok = false; for (const [ox, oz] of [[0, 8], [0, -8], [8, 0], [-8, 0], [0, 16], [0, -16], [16, 0], [-16, 0], [12, 12], [-12, 12], [12, -12], [-12, -12]]) if (!hits(px + ox, pz + oz)) { px += ox; pz += oz; ok = true; break; } if (!ok) continue; }
    drape(0xd9d5c8, px, pz, w / 2 + 3, d / 2 + 3, ang, 0.06, 4);
    drape(0x2f9ec4, px, pz, w / 2, d / 2, ang, 0.12, 4);
    for (let l = 1; l < 5 && w > 30; l++) drape(0xe8f0f2, px, pz + (l - 2.5) * d / 5, w / 2 - 0.5, 0.06, ang, 0.15, 6);
    fenceRect(px, pz, w / 2 + 3.2, d / 2 + 3.2, ang, (x, z) => Ty(x, z), 3.5, 1.2, 0xb8bcc0, true);
    if (w > 30) { box(S, 0xd8d2c4, px - w / 2 - 1, Ty(px - w / 2 - 1, pz) + 2.4, pz, 4, 0.1, 6); for (const dz of [-2.6, 2.6]) cyl(S, STEEL, px - w / 2 - 1 - 1.6, Ty(px - w / 2 - 2.6, pz + dz), pz + dz, 0.06, 0.05, 2.5, 6); }
    for (let a = -w / 2; a <= w / 2; a += 6) hadd(px + a, pz, d / 2 + 6);
    stats.pools++;
  }

  // ---- Terrace Tennis: the two pitch polygons -> courts (surface, lines, net, fence) ----
  for (const p of L.map.pitches.filter((q) => q.sport === 'tennis' && q.outer[0][0] > 300 && q.outer[0][0] < 400 && q.outer[0][1] < -800 && q.outer[0][1] > -900)) {
    const o = p.outer, a = o[0], b = o[1], c = o[2], l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), cx = (a[0] + c[0]) / 2, cz = (a[1] + c[1]) / 2, hu = l1 / 2, hv = l2 / 2, long = hu >= hv, ca = Math.cos(ang), sa = Math.sin(ang);
    drape(0x3e7a56, cx, cz, hu, hv, ang, 0.06, 4);
    drape(0xf2f2ea, cx, cz, hu - 1.2, 0.05, ang, 0.12, 6); drape(0xf2f2ea, cx, cz, 0.05, hv - 1.2, ang, 0.12, 6);
    for (const sg of [-1, 1]) { drape(0xf2f2ea, cx + ca * sg * (hu - 1.2), cz + sa * sg * (hu - 1.2), 0.05, hv - 1.2, ang, 0.12, 6); drape(0xf2f2ea, cx - sa * sg * (hv - 1.2), cz + ca * sg * (hv - 1.2), hu - 1.2, 0.05, ang, 0.12, 6); }
    const na = long ? ang + Math.PI / 2 : ang, nl = long ? hv : hu; box(S, 0xe8e8e0, cx, Ty(cx, cz) + 0.1, cz, 0.04, 0.9, nl * 2 - 2, na + Math.PI / 2 * 0);
    fenceRect(cx, cz, hu + 0.8, hv + 0.8, ang, (x, z) => Ty(x, z), 3, 2.6, 0x2f3a34, true);
    for (let a = -hu; a <= hu; a += 6) for (let b2 = -hv; b2 <= hv; b2 += 6) hadd(cx + ca * a - sa * b2, cz + sa * a + ca * b2, 5);
    stats.courts++;
  }

  // ---- Brisbane Tuff gate piers at the Bowen Bridge Rd entrance (position inferred, near the substation at 760,-1218) ----
  {
    let pair = null;
    for (let r = 0; r < 40 && !pair; r += 4) for (let a = 0; a < 6.28 && !pair; a += 0.7) {
      const x = 775 + Math.cos(a) * r, z = -1212 + Math.sin(a) * r;
      if (inPark(x, z) && inPark(x, z + 6) && grass(x, z, 1) && grass(x, z + 6, 1) && !inBld(x, z) && !inBld(x, z + 6)) pair = [x, z];
    }
    if (pair) for (const dz of [0, 6]) {
      const x = pair[0], z = pair[1] + dz, y = Ty(x, z);
      box(S, TUFF, x, y - 0.2, z, 1.5, 1.2, 1.5); cyl(S, 0x9a8c72, x, y + 1.0, z, 0.62, 0.45, 2.2, 4); box(S, TUFF, x, y + 3.15, z, 1.0, 0.18, 1.0); cyl(S, 0x3c4146, x, y + 3.33, z, 0.1, 0.07, 0.5, 6);
      S.add(new THREE.OctahedronGeometry(0.18, 0), M4(x, y + 3.95, z), 0xf2e6b8);
      G.collision.addBox({ minX: x - 0.75, maxX: x + 0.75, minZ: z - 0.75, maxZ: z + 0.75, y0: y - 1, y1: y + 4, tag: 'prop' }); stats.colliders++;
    }
  }

  // ---- trees ----
  // figs: the Gregory Terrace ridge edge (south of the lawns) and Gilchrist Avenue's verges
  scatter('fig', 8, 280, 720, -1010, -760, 8, (x, z) => Ty(x, z) > 28);
  const gil = L.map.roads.filter((r) => r.name === 'Gilchrist Avenue' && r.atGrade && r.pts.some((p) => inPark(p[0], p[1])));
  for (const r of gil) for (let i = 0; i + 1 < r.pts.length; i++) {
    const [x0, z0] = r.pts[i], [x1, z1] = r.pts[i + 1], l = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / l, uz = (z1 - z0) / l;
    for (let s = 6; s < l - 3; s += 38) {
      const sd = (i + (s / 38 | 0)) & 1 ? 1 : -1, hw = (r.width || 4) / 2 + 9, x = x0 + ux * s - uz * sd * hw, z = z0 + uz * s + ux * sd * hw;
      if (stats.figs < 14 && okAt(x, z, 8)) tree('fig', x, z, undefined, 0.85);
    }
    // path/road lamps: both verges every ~45 m
    for (let s = 12; s < l - 3; s += 45) { const sd = (s / 45 | 0) & 1 ? 1 : -1, hw = (r.width || 4) / 2 + 2.6, x = x0 + ux * s - uz * sd * hw, z = z0 + uz * s + ux * sd * hw; if (inPark(x, z) && grass(x, z, 0.4) && !hnear(x, z, 0.5)) lampList.push([x, Ty(x, z), z]); }
  }
  // eucalypts on the fairway lawns, the Gundoo Memorial Grove, palms at the pool and the gate
  for (const r of rings.slice(0, 2)) {
    let a0 = 1e9, a1 = -1e9, c0 = 1e9, c1 = -1e9; for (const p of r) { a0 = Math.min(a0, p[0]); a1 = Math.max(a1, p[0]); c0 = Math.min(c0, p[1]); c1 = Math.max(c1, p[1]); }
    scatter('euc', r === rings[0] ? 11 : 4, a0, a1, c0, c1, 3.5);
  }
  { const n0 = stats.eucs; scatter('euc', 4, 718, 774, -1230, -1170, 3); stats.grove = stats.eucs - n0; }
  scatter('palm', 24, 440, 560, -1010, -890, 2);
  scatter('palm', 8, 750, 800, -1235, -1190, 2);
  // path lamps: footway / cycleway pieces inside the park, every ~55 m, kept off the carriageway
  for (const p of L.map.paths) {
    if (p.cls !== 'footway' && p.cls !== 'cycleway') continue; if (!(p.width >= 2.4 || p.cls === 'cycleway')) continue; let acc = 25; if (!p.pts.some((q) => inPark(q[0], q[1]))) continue;
    for (let i = 0; i + 1 < p.pts.length && lampList.length < 140; i++) {
      const [x0, z0] = p.pts[i], [x1, z1] = p.pts[i + 1], l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.5) continue; const ux = (x1 - x0) / l, uz = (z1 - z0) / l;
      for (let s = acc; s < l; s += 55) { const x = x0 + ux * s - uz * 2.1, z = z0 + uz * s + ux * 2.1; if (inPark(x, z) && grass(x, z, 0.4) && !hnear(x, z, 0.8) && !inLake(x, z, 3) && !inBld(x, z)) { lampList.push([x, Ty(x, z), z]); hadd(x, z, 0.3); } acc = s + 55 - l; }
    }
  }

  // ---- assemble ----
  const out = new THREE.Group(); out.name = 'bne_vicpark'; group.add(out);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.02 });
  const flat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, flatShading: true });
  const mk = (geo, m, name, shadow) => { const mesh = new THREE.Mesh(geo, m); mesh.name = name; mesh.castShadow = shadow; mesh.receiveShadow = true; out.add(mesh); stats.draws++; stats.tris += geo.attributes.position.count / 3; return mesh; };
  const inst = (name, geo, list, cols, m, shadow) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, m, list.length); list.forEach((mm, i) => { im.setMatrixAt(i, mm); im.setColorAt(i, cols[i]); });
    im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.name = name; im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); out.add(im);
    stats.draws++; stats.tris += (geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3) * list.length;
  };
  if (S.tris()) mk(S.geo(), mat, 'vicpark_structure', true);
  if (TV) {
    const trees = new THREE.Group(); trees.name = 'vicpark_trees'; out.add(trees);
    // two variants only (4 draws): figs and eucs share them, each instance has its own scale and yaw
    const used = TV.variants.map((parts, k) => ({ parts, ml: tl[k] })).filter((u) => u.ml.length);
    for (const { parts, ml } of used) for (const { geo, mat: m } of parts) {
      const im = new THREE.InstancedMesh(geo, m, ml.length); ml.forEach((mm, i) => im.setMatrixAt(i, mm));
      im.castShadow = true; im.receiveShadow = true; im.name = 'vicpark_trees'; im.computeBoundingSphere(); trees.add(im); stats.draws++;
      stats.tris += geo.attributes.position.count / 3 * ml.length;
    }
    const all = tl.flat();
    if (TV.farGeo && all.length) {
      const far = new THREE.Group(); far.name = 'vicpark_trees_far'; out.add(far);
      const im = new THREE.InstancedMesh(TV.farGeo, TV.foliage.mat, all.length); all.forEach((mm, i) => im.setMatrixAt(i, mm));
      im.castShadow = true; im.receiveShadow = true; im.name = 'vicpark_trees_far'; im.computeBoundingSphere(); far.add(im); stats.draws++;
      G.lod?.splitGroup(trees, () => 'detail', 120); G.lod?.splitGroup(far, () => 'far', 120);
      if (!G.lod?.on) far.visible = false;
      try { followSun(G, far); } catch (e) { /* node test */ }
    }
    try { followSun(G, trees); } catch (e) { /* node test */ }
  }
  if (palmL.length) {
    const P = Acc(), fr = (a, hex) => { const c = [Math.cos(a), Math.sin(a)], t = [-c[1] * 0.45, c[0] * 0.45]; P.tri([0, 0, 0], [c[0] * 1.6 + t[0], 0.45, c[1] * 1.6 + t[1]], [c[0] * 3.3, -1.2, c[1] * 3.3], hex); P.tri([0, 0, 0], [c[0] * 3.3, -1.2, c[1] * 3.3], [c[0] * 1.6 - t[0], 0.45, c[1] * 1.6 - t[1]], hex); };
    for (let i = 0; i < 9; i++) fr(i / 9 * 6.2832, 0xffffff);
    const pg = P.geo(); pg.deleteAttribute('color'); inst('vicpark_palms', pg, palmL, palmC, new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), true);
  }
  { const g = new THREE.CircleGeometry(1, 12); g.rotateX(-Math.PI / 2); inst('vicpark_lilies', g, lilyL, lilyC, new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }), false); }
  { const g = new THREE.ConeGeometry(0.06, 1.3, 3, 1, true); g.translate(0, 0.65, 0); inst('vicpark_reeds', g, reedL, reedC, new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), false); }
  inst('vicpark_rocks', new THREE.IcosahedronGeometry(1, 0), rockL, rockC, flat, true);
  {
    const lg = Acc(); cyl(lg, 0x3c4146, 0, 0, 0, 0.08, 0.06, 3.2, 6); box(lg, 0x3c4146, 0.28, 3.1, 0, 0.6, 0.06, 0.1); lg.add(new THREE.OctahedronGeometry(0.17, 0), M4(0.55, 3.0, 0), 0xf2e6b8);
    const list = [], cols = []; for (const [x, y, z] of lampList) { list.push(M4(x, y, z, rnd() * 6.28)); cols.push(colOf(0xffffff)); addC(x, z, 0.12, 3.2, 'pole', y); stats.lamps++; }
    if (list.length) { const g = lg.geo(), im = new THREE.InstancedMesh(g, mat, list.length); list.forEach((mm, i) => im.setMatrixAt(i, mm)); im.name = 'vicpark_lamps'; im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); out.add(im); stats.draws++; stats.tris += g.attributes.position.count / 3 * list.length; }
  }
  try { followSun(G, out); } catch (e) { /* (node test: no scene) */ }
  stats.tris = Math.round(stats.tris); stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}
