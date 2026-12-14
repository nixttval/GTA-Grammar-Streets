// Queen Street Mall detail (Brisbane only; ?level=city never loads this). The mall is the map's two pedestrian
// ways "Queen Street Mall" + "Queen Street" (8 m wide in the data, ~17 m between the real facades), so everything is laid
// out along their centreline by arc length and kept to the walkable ground (surfaceAt sidewalk / path).
//
//   paving     one merged ribbon, vertex-coloured: dark granite with lighter bands and cross-strips (the 1999 scheme)
//   planters   InstancedMesh: raised planter + bench pair + tree, alternating sides every ~28 m
//   lamps      InstancedMesh: 7 m grey poles, alternating sides every ~30 m
//   kiosks     InstancedMesh: small kiosks near the Albert St crossing and mid-mall (collision boxes)
//   canopy     one merged mesh: the 15 m steel "sky roof" at the Queen / Albert crossing (post collision circles)
// Total: 5 draw calls. The centre ~9 m of the mall is never built on, so the walkable mall is not blocked; collision is
// added only for the kiosks and canopy posts. Positions are sourced from map.json; geometry and colours are inferred
// (see docs/brisbane/landmarks/cbd.md): no Google 3D tile data is used.
import * as THREE from 'three';
import { followSun } from '../sunshadow.js';

const CROSSING = [420, 683], UP = new THREE.Vector3(0, 1, 0);

// bake geometry g (transformed by matrix m, flat colour col) into the accumulator
function Acc() {
  const pos = [], nor = [], col = [], v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  return {
    add(g, m, hex) {
      const gg = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex); nm.getNormalMatrix(m);
      const P = gg.attributes.position, N = gg.attributes.normal;
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
        pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b);
      }
    },
    geo() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeBoundingSphere(); g.computeBoundingBox(); return g;
    },
    tris: () => pos.length / 9,
  };
}
const M4 = (x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), new THREE.Vector3(sx, sy, sz));
const box = (acc, hex, x, y, z, w, h, d, ry = 0) => acc.add(new THREE.BoxGeometry(1, 1, 1), M4(x, y + h / 2, z, ry, w, h, d), hex);

export function buildMall(G, L, group) {
  const t0 = performance.now(), Ty = L.groundY;
  const pa = L.map.paths.find((p) => p.name === 'Queen Street Mall' && p.cls === 'pedestrian'), pb = L.map.paths.find((p) => p.name === 'Queen Street' && p.cls === 'pedestrian');
  if (!pa || !pb) return null;
  // centreline resampled every 2 m
  const raw = [...pa.pts, ...pb.pts.slice(1)], pts = [], STEP = 2;
  for (let i = 0; i + 1 < raw.length; i++) {
    const [x0, z0] = raw[i], [x1, z1] = raw[i + 1], l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / STEP));
    for (let k = 0; k < n; k++) pts.push([x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n]);
  }
  pts.push(raw[raw.length - 1]);
  const N = pts.length, len = (N - 1) * STEP;
  // smooth tangent over +-3 samples, left normal (nx, nz) = (-tz, tx)
  const T = pts.map((p, i) => { const a = pts[Math.max(0, i - 3)], b = pts[Math.min(N - 1, i + 3)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; });
  const at = (s, lat) => { const f = Math.min(N - 1.001, Math.max(0, s / STEP)), i = Math.floor(f), u = f - i, t = T[i]; const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, z = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u; return { x: x - t[1] * lat, z: z + t[0] * lat, ang: Math.atan2(-t[1], t[0]) }; };
  const ok = (x, z) => { const s = L.surfaceAt(x, z); return s === 'sidewalk' || s === 'path'; };
  const clear = (x, z, r) => ok(x, z) && ok(x + r, z) && ok(x - r, z) && ok(x, z + r) && ok(x, z - r) && ok(x + r, z + r) && ok(x - r, z - r) && ok(x + r, z - r) && ok(x - r, z + r);
  // the station nearest the Albert crossing
  let sC = 0, dC = 1e9; for (let i = 0; i < N; i++) { const d = Math.hypot(pts[i][0] - CROSSING[0], pts[i][1] - CROSSING[1]); if (d < dC) { dC = d; sC = i * STEP; } }
  const nearCross = (x, z, r) => Math.hypot(x - pts[Math.round(sC / STEP)][0], z - pts[Math.round(sC / STEP)][1]) < r;
  const stats = { len: Math.round(len), draws: 0, tris: 0, planters: 0, lamps: 0, kiosks: 0, posts: 0 };

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05 });
  const matPave = G.mats ? G.mats.get('alley_concrete').clone() : new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 }); Object.assign(matPave, { vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); if (G.mats) matPave.color.setScalar(1.7);
  const out = new THREE.Group(); out.name = 'bne_mall'; group.add(out);

  // ---- paving: 2 m stations x 2 m lateral cells over +-10 m; cells kept where the ground is walkable paving ----
  {
    const acc = Acc(), LAT = 10, NJ = LAT, lift = 0.06, col = new THREE.Color();
    const pos = [], nor = [], cc = [];
    const V = (i, j) => { const q = at(i * STEP, -LAT + j * 2); return [q.x, Ty(q.x, q.z) + lift, q.z]; };
    const tint = (i, j) => {
      const lat = -LAT + j * 2 + 1;
      if ((i % 7 === 0)) return 0x8e9094;                         // cross strip every 14 m
      if (Math.abs(lat) > 6.9 && Math.abs(lat) < 9) return 0x7c7e82; // edge bands
      if (Math.abs(lat) < 1.1) return 0x74767a;                    // centre band
      return ((i + j) & 1) ? 0x4a4c4f : 0x4e5053;
    };
    for (let i = 0; i + 1 < N; i++) {
      if (i * STEP < 8 || i * STEP > len - 8) continue;
      const row0 = [], row1 = []; for (let j = 0; j <= NJ; j++) { row0.push(V(i, j)); row1.push(V(i + 1, j)); }
      for (let j = 0; j < NJ; j++) {
        const cx = (row0[j][0] + row1[j + 1][0]) / 2, cz = (row0[j][2] + row1[j + 1][2]) / 2;
        if (!ok(cx, cz) || !ok(row0[j][0], row0[j][2]) || !ok(row1[j + 1][0], row1[j + 1][2])) continue;
        col.set(tint(i, j));
        for (const p of [row0[j], row0[j + 1], row1[j + 1], row0[j], row1[j + 1], row1[j]]) { pos.push(...p); nor.push(0, 1, 0); cc.push(col.r, col.g, col.b); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
    // (winding: make sure the faces point up whichever way the path runs)
    const P = g.attributes.position; for (let k = 0; k < P.count; k += 3) { const ax = P.getX(k + 1) - P.getX(k), az = P.getZ(k + 1) - P.getZ(k), bx = P.getX(k + 2) - P.getX(k), bz = P.getZ(k + 2) - P.getZ(k); if (az * bx - ax * bz < 0) { for (const c of ['position']) { const a = P, x = a.getX(k + 1), y = a.getY(k + 1), z = a.getZ(k + 1); a.setXYZ(k + 1, a.getX(k + 2), a.getY(k + 2), a.getZ(k + 2)); a.setXYZ(k + 2, x, y, z); } } }
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, matPave); m.name = 'mall_paving'; m.receiveShadow = true; m.castShadow = false; out.add(m);
    stats.tris += pos.length / 9; stats.draws++;
  }

  const inst = (name, geo, list, shadow = true) => {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((m, i) => im.setMatrixAt(i, m)); im.instanceMatrix.needsUpdate = true;
    im.name = name; im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); out.add(im);
    stats.draws++; stats.tris += (geo.attributes.position.count / 3) * list.length; return im;
  };

  // ---- planters with benches and a tree: alternating sides every ~28 m, never within 20 m of the crossing ----
  {
    const a = Acc();
    box(a, 0x77736b, 0, 0, 0, 2.6, 0.45, 2.6); box(a, 0x3b3126, 0, 0.44, 0, 2.3, 0.06, 2.3);
    for (const sx of [-1, 1]) { box(a, 0x8a6a46, sx * 2.0, 0.42, 0, 0.5, 0.07, 2.0); box(a, 0x55575a, sx * 2.0, 0, -0.8, 0.4, 0.42, 0.08); box(a, 0x55575a, sx * 2.0, 0, 0.8, 0.4, 0.42, 0.08); }
    const list = [];
    let k = 0;
    for (let s = 14; s < len - 14; s += 28, k++) {
      for (const side of [k & 1 ? 1 : -1]) {
        for (const lat of [6.2, 5.4, 7.2]) {
          const q = at(s, side * lat); if (nearCross(q.x, q.z, 22) || !clear(q.x, q.z, 3.1)) continue;
          list.push(M4(q.x, Ty(q.x, q.z), q.z, q.ang + Math.PI / 2 * 0 )); break;
        }
      }
    }
    stats.planters = list.length; inst('mall_planters', a.geo(), list);
    const TV0 = G.bneTrees, TV = TV0 && TV0.variants.length > 3 ? { ...TV0, variants: [TV0.variants[1], TV0.variants[3]] } : null;
    if (TV) {
      const tl = TV.variants.map(() => []), e = new THREE.Vector3(), qq = new THREE.Quaternion(), sc = new THREE.Vector3(), pp = new THREE.Vector3();
      list.forEach((m, i) => { m.decompose(pp, qq, sc); const s = 1.1 + (i % 3) * 0.15; tl[i % tl.length].push(new THREE.Matrix4().compose(e.set(pp.x, pp.y + 0.45, pp.z), qq, sc.set(s, s * 1.1, s))); });
      const trees = new THREE.Group(); trees.name = 'mall_trees'; out.add(trees);
      for (const [k, parts] of TV.variants.entries()) if (tl[k].length) for (const { geo, mat: m } of parts) {
        const im = new THREE.InstancedMesh(geo, m, tl[k].length); tl[k].forEach((mm, i) => im.setMatrixAt(i, mm));
        im.castShadow = true; im.receiveShadow = true; im.name = 'mall_trees'; im.computeBoundingSphere(); trees.add(im); stats.draws++;
      }
    }
  }

  // ---- light poles ----
  {
    const a = Acc();
    a.add(new THREE.CylinderGeometry(0.07, 0.11, 7, 6), M4(0, 3.5, 0), 0x6c7075); box(a, 0x6c7075, 0.45, 6.85, 0, 1.0, 0.1, 0.1); box(a, 0xe8e4d0, 0.95, 6.7, 0, 0.5, 0.12, 0.3);
    const list = []; let k = 0;
    for (let s = 20; s < len - 14; s += 30, k++) {
      const side = k & 1 ? 1 : -1;
      for (const lat of [7.4, 6.4, 5.4]) {
        const q = at(s, side * lat); if (nearCross(q.x, q.z, 20) || !clear(q.x, q.z, 0.6)) continue;
        list.push(M4(q.x, Ty(q.x, q.z), q.z, q.ang + (side > 0 ? Math.PI : 0))); break;   // arm over the walkway
      }
    }
    stats.lamps = list.length; inst('mall_lamps', a.geo(), list);
  }

  // ---- kiosks (solid: collision boxes) ----
  {
    const a = Acc();
    box(a, 0x8b8f93, 0, 0, 0, 3.2, 0.3, 2.2); box(a, 0xc9c2b2, 0, 0.3, 0, 3.0, 2.2, 2.0); box(a, 0x2f3b45, 0, 1.0, 1.005, 2.4, 1.0, 0.02); box(a, 0x2f3b45, 0, 1.0, -1.005, 2.4, 1.0, 0.02);
    box(a, 0x4d5a63, 0, 2.5, 0, 3.8, 0.18, 2.8); box(a, 0xb04a32, 0, 2.68, 0, 3.0, 0.1, 2.0);
    const list = [], spots = [[sC - 26, 6.6], [sC + 26, -6.6], [sC - 52, -6.8], [sC + 50, 6.8], [len * 0.2, 6.8], [len * 0.78, -6.8]];
    for (const [s, lat] of spots) {
      if (s < 16 || s > len - 16) continue;
      for (const l2 of [lat, lat * 0.85, -lat]) {
        const q = at(s, l2); if (!clear(q.x, q.z, 2.4)) continue;
        const ang = q.ang, c = Math.abs(Math.cos(ang)), sn = Math.abs(Math.sin(ang)), hx = 1.9 * c + 1.4 * sn, hz = 1.9 * sn + 1.4 * c, y = Ty(q.x, q.z);
        list.push(M4(q.x, y, q.z, ang)); stats.kiosks++;
        G.collision.addBox({ minX: q.x - hx, maxX: q.x + hx, minZ: q.z - hz, maxZ: q.z + hz, y0: y - 0.5, y1: y + 3, tag: 'barrier' }); break;
      }
    }
    inst('mall_kiosks', a.geo(), list);
  }

  // ---- the sky roof at the Queen / Albert crossing: 15 m steel posts under three stacked shard-shaped plates ----
  {
    const cx = pts[Math.round(sC / STEP)][0], cz = pts[Math.round(sC / STEP)][1], y = Ty(cx, cz), a = Acc(), ang = at(sC, 0).ang;
    const posts = [[-7, -5.5, 12.5], [-1, -7, 15], [6.5, -4.5, 13.5], [8, 3, 12], [2.5, 6.5, 14.5], [-5, 5, 13], [0, 0.5, 15]];
    const c = Math.cos(ang), s = Math.sin(ang);
    for (const [lx, lz, h] of posts) {
      const x = cx + lx * c - lz * s, z = cz + lx * s + lz * c;
      a.add(new THREE.CylinderGeometry(0.1, 0.16, h, 6), M4(x - cx, h / 2, z - cz), 0x9aa0a6); stats.posts++;
      G.collision.addCircle({ x, z, r: 0.25, y0: y - 1, y1: y + h, tag: 'pole' });
    }
    const shards = [[[-9, -5], [8, -7], [10, 2], [2, 7], [-8, 5]], [[-7, -7], [9, -3], [6, 6], [-4, 8]], [[-6, -4], [7, -6], [8, 4], [-3, 6]]];
    shards.forEach((poly, k) => {
      const sh = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, z))), g = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false });
      g.rotateX(Math.PI / 2);   // plan (x, z) onto the horizontal plane, thickness down
      const m = M4(0, 11.8 + k * 1.5, 0, ang + 0.18 * (k - 1) + 0.12); a.add(g, m, k === 1 ? 0xb4bac0 : 0xa3a9af);
    });
    const geo = a.geo(), mesh = new THREE.Mesh(geo, mat); mesh.position.set(cx, y, cz); mesh.name = 'mall_canopy'; mesh.castShadow = true; mesh.receiveShadow = true; mesh.updateMatrixWorld(); mesh.matrixAutoUpdate = false;
    out.add(mesh); stats.draws++; stats.tris += a.tris();
  }

  followSun(G, out);
  stats.tris = Math.round(stats.tris); stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}
