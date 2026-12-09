// Roma Street station precinct (Brisbane only). Sources: map.json (the nine OSM platform-canopy strips map.canopies[2..10], platform
// polygons map.places kind=platform, at-grade rails, bus_stop nodes A-F of the Brisbane Coach Terminal on Parkland Crescent, the busway
// platform 2 polygon, buildings, trees), Wikipedia (Roma Street railway station: Cross River Rail platforms 11/12 still under
// construction, first services expected 2029 -> NOT modelled; the Brisbane Transit Centre was demolished and replaced by the coach
// terminal). OSM 1476696349 (the old Transit Centre deck, 10 m stone box) is suppressed (landmarks/ids.js) and drawn as the
// Cross River Rail Roma St works site instead (hoarding, bare pad, cabins, two tower cranes: [I] plausible, not surveyed). Colours and forms are inferred (OSM roof:colour=red, skillion / round); no Google 3D tile data is used.
//   platforms   concrete deck drape on the platform polygons, clear of the rails (>= 1.8 m) and buildings
//   canopies    nine long red platform shelters (skillion or barrel roof on a post row), posts only where they stand on a platform
//   busway      a light flat-roof shelter along the busway platform 2 polygon
//   coach bays  shelter, bench, bin, bay sign pole and kerb bollards at stops A-F
//   forecourt   paving on the free (non-ballast, non-road, non-building) ground south-east of the heritage building, a taxi rank
//   works site  CRR Roma St site on the demolished Brisbane Transit Centre ring: hoarding (posts collide), earth pad, cabins, 2 cranes
//   trees       the map's own street-tree family (G.bneTrees) in the forecourt and by the coach bays
// Everything stands on terrainY; colliders only for solid items (posts, shelters, signs, bollards, trunks).
import * as THREE from 'three';
import { followSun } from '../sunshadow.js';

const UP = new THREE.Vector3(0, 1, 0);
const M4 = (x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), new THREE.Vector3(sx, sy, sz));
const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const segDist = (ax, az, bx, bz, x, z) => { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
const ringDist = (r, x, z) => { let d = 1e9; for (let i = 0, j = r.length - 1; i < r.length; j = i++) d = Math.min(d, segDist(r[j][0], r[j][1], r[i][0], r[i][1], x, z)); return d; };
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
    tri(a, b, c, hex, up = false) {
      const col3 = colOf(hex), e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      if (up && ny < 0) { [b, c] = [c, b]; nx = -nx; ny = -ny; nz = -nz; }
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (const p of [a, b, c]) { pos.push(...p); nor.push(nx, ny, nz); col.push(col3.r, col3.g, col3.b); }
    },
    quad(a, b, c, d, hex, up = false) { this.tri(a, b, c, hex, up); this.tri(a, c, d, hex, up); },
    geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; },
    tris: () => pos.length / 9,
  };
}
const BOX = new THREE.BoxGeometry(1, 1, 1), box = (acc, hex, x, y0, z, w, h, d, ry = 0) => acc.add(BOX, M4(x, y0 + h / 2, z, ry, w, h, d), hex);
const FR = new Map(), cyl = (acc, hex, x, y0, z, r, h, n = 6) => { let g = FR.get(n); if (!g) { g = new THREE.CylinderGeometry(1, 1, 1, n); FR.set(n, g); } acc.add(g, M4(x, y0 + h / 2, z, 0, r, h, r), hex); };

// the long axis, centre line and half widths of a strip-like ring: bins of `step` m along the principal axis
function strip(ring, step) {
  const pts = []; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[j], b = ring[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5)); for (let k = 0; k < n; k++) pts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
  let mx = 0, mz = 0; for (const p of pts) { mx += p[0]; mz += p[1]; } mx /= pts.length; mz /= pts.length;
  let sxx = 0, sxz = 0, szz = 0; for (const p of pts) { const dx = p[0] - mx, dz = p[1] - mz; sxx += dx * dx; sxz += dx * dz; szz += dz * dz; }
  const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz), ax = Math.cos(ang), az = Math.sin(ang), nx = -az, nz = ax;
  let t0 = 1e9, t1 = -1e9; for (const p of pts) { const t = (p[0] - mx) * ax + (p[1] - mz) * az; t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
  const nb = Math.max(2, Math.round((t1 - t0) / step)), lo = new Array(nb).fill(1e9), hi = new Array(nb).fill(-1e9);
  for (const p of pts) { const t = (p[0] - mx) * ax + (p[1] - mz) * az, s = (p[0] - mx) * nx + (p[1] - mz) * nz, k = Math.min(nb - 1, Math.max(0, Math.floor((t - t0) / (t1 - t0) * nb))); lo[k] = Math.min(lo[k], s); hi[k] = Math.max(hi[k], s); }
  const bins = []; for (let k = 0; k < nb; k++) if (hi[k] > lo[k]) bins.push({ t: t0 + (k + 0.5) * (t1 - t0) / nb, c: (hi[k] + lo[k]) / 2, w: (hi[k] - lo[k]) / 2 });
  // light smoothing of the centre line
  const sm = bins.map((b, i) => { const a = bins[Math.max(0, i - 1)], c = bins[Math.min(bins.length - 1, i + 1)]; return { t: b.t, c: (a.c + 2 * b.c + c.c) / 4, w: (a.w + 2 * b.w + c.w) / 4 }; });
  return { sm, at: (t, s) => [mx + ax * t + nx * s, mz + az * t + nz * s], ang, ax, az, nx, nz };
}

export function buildRomaSt(G, L, group) {
  const t0 = performance.now(), T0 = L.terrainY, surf = (x, z) => L.surfaceAt(x, z);
  const stats = { draws: 0, tris: 0, ms: 0, colliders: 0, canopies: 0, posts: 0, postsSkipped: 0, platformCells: 0, forecourtCells: 0, shelters: 0, bays: 0, bollards: 0, signs: 0, trees: 0, taxi: 0 };
  const rnd = (() => { let s = 0x9e3779b1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
  const addC = (x, z, r, h, tag = 'pole', y = T0(x, z)) => { G.collision.addCircle({ x, z, r, y0: y - 1, y1: y + h, tag }); stats.colliders++; };
  const addRB = (x, z, w, d, ry, y, h, tag = 'prop') => { const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry)), hx = (w * c + d * s) / 2, hz = (w * s + d * c) / 2; G.collision.addBox({ minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz, y0: y - 1, y1: y + h, tag }); stats.colliders++; };

  const M = L.map, inX = (x, a, b) => x > a && x < b;
  const ids = new Set([482267967, 482267968, 482267969, 482267970, 482267971, 482267972, 482267973, 482267974, 482267975]);
  const canopies = M.canopies.filter((c) => ids.has(c.id) && c.ring);
  const platforms = M.places.filter((p) => p.kind === 'platform' && p.outer && p.outer.length > 3 && inX(p.outer[0][0], -480, -80) && inX(p.outer[0][1], 100, 300) && !/busway/i.test(p.name || '')).map((p) => p.outer);
  const buswayP = M.places.find((p) => p.kind === 'platform' && /busway/i.test(p.name || '') && p.outer && inX(p.outer[0][0], -200, -100));
  const rails = []; for (const r of M.rails) if (r.atGrade && r.pts) for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], b = r.pts[i]; if (Math.max(a[0], b[0]) > -500 && Math.min(a[0], b[0]) < -60 && Math.max(a[1], b[1]) > 60 && Math.min(a[1], b[1]) < 340) rails.push([a[0], a[1], b[0], b[1]]); }
  // rail segments in a 16 m hash grid; distance is capped at 4 m (callers only compare against 1.4 .. 4)
  const RG = new Map(), rk = (i, j) => i * 4096 + j;
  for (const s of rails) { const i0 = Math.floor((Math.min(s[0], s[2]) - 4) / 16), i1 = Math.floor((Math.max(s[0], s[2]) + 4) / 16), j0 = Math.floor((Math.min(s[1], s[3]) - 4) / 16), j1 = Math.floor((Math.max(s[1], s[3]) + 4) / 16); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = rk(i + 100, j + 100); let a = RG.get(k); if (!a) RG.set(k, a = []); a.push(s); } }
  const railDist = (x, z) => { const a = RG.get(rk(Math.floor(x / 16) + 100, Math.floor(z / 16) + 100)); let d = 4; if (a) for (const s of a) d = Math.min(d, segDist(s[0], s[1], s[2], s[3], x, z)); return d; };
  const TC_ID = 1476696349, tcB = M.buildings.find((b) => b.id === TC_ID), tcRing = tcB && tcB.ring;   // the demolished Brisbane Transit Centre (2020) footprint = the works site
  const inWorks = (x, z, m = 2) => !!tcRing && (inRing(tcRing, x, z) || ringDist(tcRing, x, z) < m);
  const blds = M.buildings.filter((b) => b.id !== TC_ID && b.ring && b.ring[0] && !b.part && inX(b.ring[0][0], -420, 40) && inX(b.ring[0][1], 40, 420)).map((b) => b.ring);
  const bAABB = blds.map((r) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const p of r) { a = Math.min(a, p[0]); b = Math.max(b, p[0]); c = Math.min(c, p[1]); d = Math.max(d, p[1]); } return [a, b, c, d]; });
  const bldNear = (x, z, m = 0) => blds.some((r, i) => { const q = bAABB[i]; return x > q[0] - m && x < q[1] + m && z > q[2] - m && z < q[3] + m && (inRing(r, x, z) || (m > 0 && ringDist(r, x, z) < m)); });
  const onPlatform = (x, z) => platforms.some((r) => inRing(r, x, z));
  const S = Acc(), PV = Acc();
  const STEEL = 0x595e63, ROOF = 0x93302a, ROOFU = 0xcfcac0, CONC = 0x8f8d86, CONC2 = 0x97948d, YEL = 0xd4b84a, SIGNB = 0x1d4f91, BLK = 0x33373b, TIMBER = 0x7a5c3c, GLASS = 0x9fc3c8, ALU = 0xa5a9ac;

  // ---- platform decks: 2.5 m cells inside the platform polygons, 1.8 m clear of any at-grade rail, off buildings ----
  const P2 = (x, z) => [x, T0(x, z) + 0.16, z];
  for (const r of platforms) {
    let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const p of r) { a = Math.min(a, p[0]); b = Math.max(b, p[0]); c = Math.min(c, p[1]); d = Math.max(d, p[1]); }
    const cs = 4, n = r.length;
    for (let z = Math.floor(c / cs) * cs; z < d; z += cs) {
      const mz = z + cs / 2, xs = [];   // scanline crossings of the polygon at this row: cells between pairs are inside
      for (let i = 0, j = n - 1; i < n; j = i++) { const zi = r[i][1], zj = r[j][1]; if ((zi > mz) !== (zj > mz)) xs.push((r[j][0] - r[i][0]) * (mz - zi) / (zj - zi) + r[i][0]); }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.ceil((xs[k] + 0.5) / cs) * cs - cs / 2; x + cs / 2 < xs[k + 1] - 0.5; x += cs) {
        const mx = x + cs / 2, x0 = x, z0 = z;
        if (railDist(mx, mz) < 1.8 || railDist(x0, z0) < 1.4 || railDist(x0 + cs, z0 + cs) < 1.4 || bldNear(mx, mz, 0.5) || surf(mx, mz) === 'road') continue;
        const hex = 0x85837d;
        PV.quad(P2(x0, z0), P2(x0 + cs, z0), P2(x0 + cs, z0 + cs), P2(x0, z0 + cs), hex, true); stats.platformCells++;
      }
    }
  }

  // ---- a roof over a strip: bins of 4 m, a cross-section of K steps, top, underside and two fascias ----
  // kind: 'skillion' (one-way fall of `rise`), 'round' (a shallow barrel of `rise`), 'flat'
  function roof(sp, hClear, thick, rise, kind, tilt, roofHex, underHex, over, postGap, postHex, validPost) {
    const bins = sp.sm, K = kind === 'flat' ? 1 : 4;
    const yc = bins.map((b) => { const [x, z] = sp.at(b.t, b.c); return T0(x, z); });
    const ys = yc.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - 3); j <= Math.min(yc.length - 1, i + 3); j++) { s += yc[j]; n++; } return s / n; });
    const prof = (u) => kind === 'skillion' ? tilt * rise * (u - 0.5) * 2 / 2 + rise / 2 : kind === 'round' ? rise * (1 - (2 * u - 1) ** 2) : 0;
    const sec = (i) => { const b = bins[i], out = []; for (let k = 0; k <= K; k++) { const u = k / K, s = b.c + (u * 2 - 1) * (b.w + over), [x, z] = sp.at(b.t, s); out.push([x, ys[i] + hClear + prof(u), z]); } return out; };
    const secs = bins.map((_, i) => sec(i));
    for (let i = 0; i + 1 < bins.length; i++) for (let k = 0; k < K; k++) {
      const a = secs[i][k], b = secs[i][k + 1], c = secs[i + 1][k + 1], d = secs[i + 1][k];
      S.quad(a, d, c, b, roofHex, true);
      const dn = (p) => [p[0], p[1] - thick, p[2]];
      S.quad(dn(a), dn(b), dn(c), dn(d), underHex);
    }
    for (let i = 0; i + 1 < bins.length; i++) for (const k of [0, K]) { const a = secs[i][k], d = secs[i + 1][k]; S.quad(a, [a[0], a[1] - thick, a[2]], [d[0], d[1] - thick, d[2]], d, roofHex); }
    // posts: on the centre line every postGap m, moved sideways (up to the strip's half width) to a valid standing place
    let nextT = bins[0].t + postGap / 2;
    for (let i = 0; i < bins.length; i++) {
      if (bins[i].t < nextT) continue; nextT += postGap;
      let spot = null;
      for (const off of [0, 1, -1, 2, -2, 3, -3, 4, -4]) { if (Math.abs(off) > bins[i].w - 0.3) break; const [x, z] = sp.at(bins[i].t, bins[i].c + off); if (validPost(x, z)) { spot = [x, z]; break; } }
      if (!spot) { stats.postsSkipped++; continue; }
      const [x, z] = spot, y = T0(x, z), top = secs[i][Math.floor(K / 2)][1] - thick;
      box(S, postHex, x, y, z, 0.32, top - y, 0.32, sp.ang); box(S, postHex, x, y, z, 0.6, 0.12, 0.6, sp.ang); addC(x, z, 0.22, top - y, 'pole', y); stats.posts++;
    }
  }
  const platPost = (x, z) => onPlatform(x, z) && railDist(x, z) > 1.8 && !bldNear(x, z, 0.6);
  for (const c of canopies) {
    const sp = strip(c.ring, 4); if (sp.sm.length < 4) continue;
    roof(sp, 4.6, 0.22, c.roof === 'round' ? 0.9 : 0.7, c.roof === 'round' ? 'round' : 'skillion', c.id % 2 ? 1 : -1, ROOF, ROOFU, 0.1, 9, STEEL, platPost);
    stats.canopies++;
  }
  // busway platform 2: a light flat shelter on the platform polygon (posts clear of roads and buildings)
  if (buswayP) {
    const sp = strip(buswayP.outer, 4);
    if (sp.sm.length >= 4) roof(sp, 2.9, 0.16, 0, 'flat', 1, 0x7e868b, ROOFU, 0.5, 7, ALU, (x, z) => surf(x, z) !== 'road' && !bldNear(x, z, 0.4));
  }

  // ---- coach terminal bays A-F (Parkland Crescent): shelter + bench + bin + bay sign + bollards at each bus_stop node ----
  const bays = M.furniture.filter((f) => f.kind === 'bus_stop' && /^[A-F]$/.test(f.tags.ref || f.tags.name || '') && inX(f.x, -260, -140) && inX(f.z, 60, 140));
  const roadDir = (x, z) => { let sx = 0, sz = 0, n = 0; for (let a = 0; a < 24; a++) for (const r of [3, 5, 7]) { const dx = Math.cos(a * Math.PI / 12), dz = Math.sin(a * Math.PI / 12); if (surf(x + dx * r, z + dz * r) === 'road') { sx += dx; sz += dz; n++; } } return n ? [sx / n, sz / n, n] : null; };
  const free = (x, z) => surf(x, z) !== 'road' && surf(x, z) !== 'ballast' && !bldNear(x, z, 0.5);
  for (const f of bays) {
    const rd = roadDir(f.x, f.z), len = rd ? Math.hypot(rd[0], rd[1]) : 0;
    const tx = rd && len > 0.05 ? rd[0] / len : 0, tz = rd && len > 0.05 ? rd[1] / len : 1;   // towards the carriageway
    const ry = Math.atan2(-tx, tz) + 0, cx = f.x - tx * 1.6, cz = f.z - tz * 1.6;               // a shelter set back, its long side parallel to the kerb
    const sx = -tz, sz = tx, lab = (f.tags.ref || f.tags.name || 'A')[0];
    const ok = [-1.7, 0, 1.7].every((u) => [-0.8, 0.8].every((v) => free(cx + sx * u + tx * v, cz + sz * u + tz * v)));
    const y = T0(cx, cz);
    if (ok) {
      const ang = Math.atan2(-sz, sx);   // box x axis along (sx, sz)
      for (const u of [-1.7, 1.7]) for (const v of [-0.7, 0.7]) box(S, STEEL, cx + sx * u + tx * v, y, cz + sz * u + tz * v, 0.12, 2.5, 0.12, ang);
      box(S, 0x5d6a72, cx, y + 2.5, cz, 4.0, 0.14, 1.9, ang);                                          // roof
      box(S, GLASS, cx - tx * 0.72, y + 0.25, cz - tz * 0.72, 3.3, 1.9, 0.05, ang);                    // back panel
      box(S, TIMBER, cx - tx * 0.45, y + 0.45, cz - tz * 0.45, 2.4, 0.07, 0.45, ang); box(S, STEEL, cx - tx * 0.45, y, cz - tz * 0.45, 2.2, 0.45, 0.08, ang);   // bench
      addRB(cx, cz, 3.8, 1.8, ang, y, 2.6); stats.shelters++;
    }
    // bay sign pole (blue plate, white letter plate) and a bin at the kerb side, bollards along the kerb
    const px = f.x + sx * 2.9, pz = f.z + sz * 2.9;
    if (free(px, pz)) { cyl(S, STEEL, px, T0(px, pz), pz, 0.045, 3.1, 5); box(S, SIGNB, px + tx * 0.05, T0(px, pz) + 2.5, pz + tz * 0.05, 0.6, 0.6, 0.04, Math.atan2(-sz, sx)); box(S, 0xe8e8e8, px + tx * 0.08, T0(px, pz) + 2.6, pz + tz * 0.08, 0.28 + (lab === 'D' ? 0.04 : 0), 0.34, 0.03, Math.atan2(-sz, sx)); addC(px, pz, 0.12, 3.1); stats.signs++; }
    const bx = f.x + sx * 2.2 + tx * 0.2, bz = f.z + sz * 2.2 + tz * 0.2;
    if (free(bx, bz)) { cyl(S, BLK, bx, T0(bx, bz), bz, 0.24, 0.85, 8); addC(bx, bz, 0.26, 0.85); }
    for (const u of [-3.2, -1.6, 1.6]) { const qx = f.x + tx * 3.1 + sx * u, qz = f.z + tz * 3.1 + sz * u; if (free(qx, qz)) { cyl(S, ALU, qx, T0(qx, qz), qz, 0.07, 0.8, 6); addC(qx, qz, 0.09, 0.8); stats.bollards++; } }
    stats.bays++;
  }

  // ---- forecourt paving: free ground SE of the heritage building (not ballast / road / building) and a taxi rank on the Roma St kerb ----
  const FC = 4, fOK = (x, z) => { const v = surf(x, z); return !inWorks(x, z) && v !== 'road' && v !== 'ballast' && v !== 'water' && !bldNear(x, z, 1.5) && railDist(x, z) >= 4; };
  for (let x = -252; x < -126; x += FC) for (let z = 248; z < 300; z += FC) {
    const mx = x + FC / 2, mz = z + FC / 2;
    if (!fOK(mx, mz) || !fOK(x, z) || !fOK(x + FC, z + FC) || onPlatform(mx, mz)) continue;
    const hex = (Math.floor(x / FC) + Math.floor(z / FC)) & 1 ? 0x4c4a46 : 0x484642;
    PV.quad(P2(x, z), P2(x + FC, z), P2(x + FC, z + FC), P2(x, z + FC), hex, true); stats.forecourtCells++;
  }
  // taxi rank: a sidewalk spot on the Roma Street kerb west of the Transit Centre site (demolished 2020; works hoarding now)
  { let best = null;
    for (let x = -300; x < -170; x += 2) for (let z = 290; z < 340; z += 2) { if (surf(x, z) !== 'sidewalk' || bldNear(x, z, 2) || inWorks(x, z, 4)) continue; const rd = roadDir(x, z); if (!rd || rd[2] < 6) continue; const sc = rd[2]; if (!best || sc > best.sc) best = { x, z, sc, rd }; }
    if (best) {
      const len = Math.hypot(best.rd[0], best.rd[1]) || 1, tx = best.rd[0] / len, tz = best.rd[1] / len, sx = -tz, sz = tx, ang = Math.atan2(-sz, sx);
      const px = best.x, pz = best.z, y = T0(px, pz);
      if (free(px, pz)) {
        cyl(S, STEEL, px, y, pz, 0.05, 3.0, 5); box(S, 0xf2c316, px + tx * 0.05, y + 2.35, pz + tz * 0.05, 0.7, 0.7, 0.05, ang); box(S, BLK, px + tx * 0.09, y + 2.5, pz + tz * 0.09, 0.45, 0.14, 0.03, ang); addC(px, pz, 0.12, 3.0); stats.signs++;
        for (const u of [-4, 0, 4, 8]) { const qx = px + sx * u + tx * 0.2, qz = pz + sz * u + tz * 0.2; if (free(qx, qz)) { cyl(S, ALU, qx, T0(qx, qz), qz, 0.07, 0.8, 6); addC(qx, qz, 0.09, 0.8); stats.bollards++; } }
        stats.taxi = 1;
      }
    } }


  // ---- Cross River Rail Roma St works site on the demolished Brisbane Transit Centre footprint ([I]: plausible, not surveyed) ----
  if (tcRing) {
    const HOARD = [0x3f5f86, 0x4a6a8f], HPOST = 0x4a4f54, EARTH = 0x5c5348, EARTH2 = 0x645a4d, ORG = 0xe0701f, CAB = [0xe4e4dc, 0x3c6e9c, 0xb8bcbf];
    const sgn = Math.sign(tcRing.reduce((a, p, i) => { const q = tcRing[(i + 1) % tcRing.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) || 1;
    // earth pad: 4 m cells inside the ring at the surrounding ground (the old deck height y0 34.79 is not used), clear of rails and the busway road
    const WC = 4; let a0 = 1e9, a1 = -1e9, c0 = 1e9, c1 = -1e9; for (const p of tcRing) { a0 = Math.min(a0, p[0]); a1 = Math.max(a1, p[0]); c0 = Math.min(c0, p[1]); c1 = Math.max(c1, p[1]); }
    for (let x = Math.floor(a0 / WC) * WC; x < a1; x += WC) for (let z = Math.floor(c0 / WC) * WC; z < c1; z += WC) {
      if (![[0, 0], [WC, 0], [WC, WC], [0, WC], [WC / 2, WC / 2]].every(([u, v]) => inRing(tcRing, x + u, z + v) && railDist(x + u, z + v) > 1.5 && surf(x + u, z + v) !== 'road')) continue;
      PV.quad(P2(x, z), P2(x + WC, z), P2(x + WC, z + WC), P2(x, z + WC), (Math.floor(x / WC) + Math.floor(z / WC)) & 1 ? EARTH : EARTH2, true);
    }
    // hoarding: 2.4 m corrugated panels (alternating blue-grey) on posts along the ring, except where the outside is ballast / rail
    let hp = 0;
    for (let i = 0; i < tcRing.length; i++) {
      const a = tcRing[i], b = tcRing[(i + 1) % tcRing.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1) continue;
      const tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, nx = sgn * tz, nz = -sgn * tx, ns = Math.max(1, Math.round(l / 2.4));
      for (let k = 0; k < ns; k++) {
        const s0 = l * k / ns, s1 = l * (k + 1) / ns, m = (s0 + s1) / 2, ox = a[0] + tx * m + nx * 2, oz = a[1] + tz * m + nz * 2;
        if (surf(ox, oz) === 'ballast' || railDist(ox, oz) < 3 || bldNear(ox, oz, 0)) continue;
        const pa = [a[0] + tx * s0 - nx * 0.3, a[1] + tz * s0 - nz * 0.3], pb = [a[0] + tx * s1 - nx * 0.3, a[1] + tz * s1 - nz * 0.3];
        const ya = T0(pa[0], pa[1]) - 0.1, yb = T0(pb[0], pb[1]) - 0.1, hex = HOARD[(i + k) & 1];
        S.quad([pa[0], ya, pa[1]], [pb[0], yb, pb[1]], [pb[0], yb + 2.4, pb[1]], [pa[0], ya + 2.4, pa[1]], hex);
        S.quad([pa[0], ya + 2.3, pa[1]], [pb[0], yb + 2.3, pb[1]], [pb[0], yb + 2.4, pb[1]], [pa[0], ya + 2.4, pa[1]], ORG);   // hazard-orange top rail
        if ((hp++ & 1) === 0) { box(S, HPOST, pa[0], ya, pa[1], 0.14, 2.6, 0.14, Math.atan2(-tz, tx)); addC(pa[0], pa[1], 0.2, 2.6, 'pole', ya); stats.workPosts = (stats.workPosts || 0) + 1; }
      }
    }
    // site cabins and a stacked container, [I] positions inside the ring
    const cab = (cx, cz, ry, hex, stack) => {
      const c = Math.cos(ry), sn = Math.sin(ry);
      if (![[-3.2, -1.4], [3.2, -1.4], [3.2, 1.4], [-3.2, 1.4]].every(([u, v]) => inRing(tcRing, cx + u * c - v * sn, cz + u * sn + v * c)) || railDist(cx, cz) <= 3) return;
      const y = T0(cx, cz); box(S, hex, cx, y + 0.3, cz, 6.4, 2.6, 2.8, ry); box(S, ORG, cx, y + 2.9, cz, 6.4, 0.12, 2.8, ry); addRB(cx, cz, 6.4, 2.8, ry, y, 3.0, 'prop');
      if (stack) box(S, CAB[1], cx, y + 3.02, cz, 6.4, 2.6, 2.8, ry);
    };
    [[-196, 296, 0.31, CAB[0], false], [-189, 301, 0.31, CAB[2], true], [-205, 307, 0.31, CAB[0], false], [-178, 306, 0.31, CAB[1], false], [-215, 311, 0.31, CAB[2], false]].forEach((q) => cab(...q));
    // two tower cranes: a lattice mast (four legs, a brace ring every 5 m), slewing ring + cab, 40 m jib with rungs, counterweight
    const crane = (cx, cz, ry, H) => {
      if (!inRing(tcRing, cx, cz)) return;
      const y = T0(cx, cz), YEL2 = 0xe3b21b;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(S, YEL2, cx + u * 1.0, y, cz + v * 1.0, 0.22, H, 0.22);
      for (let h = 2.5; h < H; h += 5) { box(S, YEL2, cx, y + h, cz - 1.0, 2.2, 0.14, 0.14); box(S, YEL2, cx, y + h, cz + 1.0, 2.2, 0.14, 0.14); box(S, YEL2, cx - 1.0, y + h, cz, 0.14, 0.14, 2.2); box(S, YEL2, cx + 1.0, y + h, cz, 0.14, 0.14, 2.2); }
      box(S, STEEL, cx, y + H, cz, 2.6, 0.8, 2.6); box(S, 0xc8c8c0, cx, y + H + 0.8, cz, 2.4, 2.0, 2.0, ry);   // slewing ring, cab
      const J = (u, v, hh) => [cx + Math.cos(ry) * u - Math.sin(ry) * v, y + H + 0.8 + hh, cz - Math.sin(ry) * u + Math.cos(ry) * v];
      for (const [side, hh] of [[-0.6, 0], [0.6, 0], [0, 1.2]]) { const m = J(14, side, hh); box(S, YEL2, m[0], m[1], m[2], 52, 0.18, 0.18, ry); }
      for (let u = -10; u <= 38; u += 4) { const p = J(u, 0, 0); box(S, YEL2, p[0], p[1], p[2], 0.1, 1.3, 1.2, ry); }
      const tw = J(-11, 0, 0); box(S, 0x6f6f6a, tw[0], tw[1] - 1.3, tw[2], 3.0, 1.6, 2.0, ry);   // counterweight
      const A = J(0, 0, 1.2); box(S, YEL2, A[0], A[1], A[2], 0.3, 3.4, 0.3);   // A-frame stub
      const hk = J(28, 0, 0); box(S, STEEL, hk[0], hk[1] - 8, hk[2], 0.08, 8, 0.08); box(S, ORG, hk[0], hk[1] - 8.6, hk[2], 0.5, 0.6, 0.5);
      addC(cx, cz, 1.7, H, 'pole', y); stats.cranes = (stats.cranes || 0) + 1;
    };
    crane(-190, 310, 0.52, 52); crane(-211, 317, 2.05, 46);
  }

  // ---- trees (G.bneTrees): forecourt edges and behind the coach bays, on grass only ----
  const TV0 = G.bneTrees, TV = TV0 && TV0.variants.length > 1 ? { ...TV0, variants: [TV0.variants[1]] } : null, tl = [];
  const tree0 = M.trees.filter((t) => inX(t[0], -300, -100) && inX(t[1], 40, 340));
  const placed = [];
  const treeOK = (x, z) => surf(x, z) === 'grass' && [[3, 0], [-3, 0], [0, 3], [0, -3]].every(([a, b]) => surf(x + a, z + b) !== 'road' && surf(x + a, z + b) !== 'path' && surf(x + a, z + b) !== 'ballast') && !bldNear(x, z, 4) && !tree0.some((t) => Math.hypot(t[0] - x, t[1] - z) < 5) && !placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 6);
  if (TV) for (const [x0, x1, z0, z1, dens, cap] of [[-245, -155, 70, 128, 0.16, 16], [-252, -198, 250, 266, 0.22, 8]]) {
    let n = 0;
    for (let x = x0; x < x1 && n < cap; x += 4) for (let z = z0; z < z1 && n < cap; z += 4) {
      if (rnd() > dens) continue;
      const tx = x + (rnd() - 0.5) * 2.5, tz = z + (rnd() - 0.5) * 2.5; if (!treeOK(tx, tz)) continue;
      const s = 1.0 + rnd() * 0.5, y = T0(tx, tz); tl.push(M4(tx, y - 0.1, tz, rnd() * 6.28, s, s * (0.9 + rnd() * 0.25), s)); placed.push([tx, tz]); addC(tx, tz, 0.4, 6, 'tree', y); n++; stats.trees++;
    }
  }

  // ---- assemble ----
  const out = new THREE.Group(); out.name = 'bne_romast'; group.add(out);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.02, side: THREE.DoubleSide });
  const pmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  const mk = (geo, m, name, shadow) => { const mesh = new THREE.Mesh(geo, m); mesh.name = name; mesh.castShadow = shadow; mesh.receiveShadow = true; out.add(mesh); stats.draws++; stats.tris += geo.attributes.position.count / 3; return mesh; };
  if (S.tris()) mk(S.geo(), mat, 'romast_structure', true);
  if (PV.tris()) { const m = mk(PV.geo(), pmat, 'romast_paving', false); m.renderOrder = 1; }
  if (TV && tl.length) {
    const trees = new THREE.Group(); trees.name = 'romast_trees'; out.add(trees);
    for (const { geo, mat: m } of TV.variants[0]) {
      const im = new THREE.InstancedMesh(geo, m, tl.length); tl.forEach((mm, i) => im.setMatrixAt(i, mm));
      im.castShadow = true; im.receiveShadow = true; im.name = 'romast_trees'; im.computeBoundingSphere(); trees.add(im); stats.draws++; stats.tris += geo.attributes.position.count / 3 * tl.length;
    }
    if (TV.farGeo) {
      const far = new THREE.Group(); far.name = 'romast_trees_far'; out.add(far);
      const im = new THREE.InstancedMesh(TV.farGeo, TV.foliage.mat, tl.length); tl.forEach((mm, i) => im.setMatrixAt(i, mm));
      im.castShadow = true; im.receiveShadow = true; im.name = 'romast_trees_far'; im.computeBoundingSphere(); far.add(im); stats.draws++;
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
