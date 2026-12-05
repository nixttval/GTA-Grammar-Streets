// Brisbane's buildings, from their OpenStreetMap outlines and heights (tools/brisbane/build-map.mjs), in the repo's
// facade materials: red, tan and brown brick, sandstone, concrete panel, stucco in sandstone and cream tones, painted
// weatherboard for the timber houses of Spring Hill, galvanised iron, and curtain-wall glass with concrete spandrels for
// the towers. Walls stand from the lowest ground under the outline (so nothing floats on a slope; a raised part from its
// own minH) to the roof; each floor gets windows; houses get a hipped iron roof. Every edge is also a collision wall.
// Landmarks get their own looks: the Brisbane Grammar School campus (brick and sandstone), Brisbane City Hall
// (sandstone, its clock tower, a copper-green roof) and the Roma Street station buildings.
import * as THREE from 'three';
import earcut from 'earcut';

const RENDER = [0xd8cfc0, 0xc9bba3, 0xe2dccf, 0xb7a892, 0xd6c7a8, 0xc4c0b4, 0xe0d2b4];
const PAINT = [0xeeeae0, 0xe8e2c8, 0xc9d6cc, 0xbccbd6, 0xe3d3b5, 0xf1efe8, 0xd8c9b0];
const ROOF_IRON = ['metal_galvanized', 'metal_galvanized', 'metal_painted_red', 'metal_painted_green', 'metal_galvanized'];
const FLOOR = 3.4, TILE = 256;

export function buildBuildings(G, group) {
  const L = G.level, B = L.map.buildings;
  const hash = (n, k = 0) => { let h = ((n * 2654435761) ^ (k * 40503)) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };
  const mats = new Map();
  const mat = (name, color) => { const k = name + '|' + (color ?? ''); if (!mats.has(k)) mats.set(k, G.mats.get(name, color !== undefined ? { color } : undefined)); return mats.get(k); };
  const buckets = new Map();   // tile|matkey -> { mat, pos, nor }
  const bucket = (x, z, m, key) => { const k = Math.floor(x / TILE) + ',' + Math.floor(z / TILE) + '|' + key; let b = buckets.get(k); if (!b) { b = { mat: m, pos: [], nor: [] }; buckets.set(k, b); } return b; };
  const stats = { buildings: 0, walls: 0, windows: 0 };

  // a quad p0 p1 p2 p3 (counter-clockwise seen from outside) facing n
  const quad = (b, p0, p1, p2, p3, n) => {
    b.pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    for (let k = 0; k < 6; k++) b.nor.push(n[0], n[1], n[2]);
  };
  const tri = (b, a, c, d, n) => { b.pos.push(...a, ...c, ...d); for (let k = 0; k < 3; k++) b.nor.push(n[0], n[1], n[2]); };

  for (const bd of B) {
    const ring = bd.ring, n = ring.length; if (n < 3) continue;
    stats.buildings++;
    const r = hash(bd.id), cx = ring.reduce((s, p) => s + p[0], 0) / n, cz = ring.reduce((s, p) => s + p[1], 0) / n;
    let top = bd.top, base = bd.base, y0 = Math.max(base, bd.y0 - (bd.y0 > base + 0.8 ? 0 : 2));
    // a raised or stacked part (minH: Brisbane Square's upper block from 100 m) starts at its own floor, with an
    // underside, rather than at the ground inside the piece below it
    const raised = bd.minH > 0 && bd.y0 > base + 0.8, foot = raised ? bd.y0 : base;
    const lm = bd.landmark, name = bd.name || '';
    // ---- style -> wall material, windows, roof
    let wall, wallKey, glassy = false, roof = 'flat', roofMat = mat('roof_tar'), roofKey = 'roof_tar';
    const pick = (list, k) => list[Math.floor(hash(bd.id, k) * list.length)];
    switch (bd.style) {
      case 'brick': { const b2 = pick(['brick_red', 'brick_red', 'brick_tan', 'brick_brown'], 1); wall = mat(b2); wallKey = b2; break; }
      case 'stone': wall = mat('stone_limestone'); wallKey = 'stone'; break;
      case 'glass': glassy = true; wall = mat('concrete_panel'); wallKey = 'concrete_panel'; roofMat = mat('concrete_panel'); roofKey = 'concrete_panel'; break;
      case 'concrete': wall = mat('concrete_panel'); wallKey = 'concrete_panel'; break;
      case 'timber': { const c = pick(PAINT, 2); wall = mat('wood_painted', c); wallKey = 'wood|' + c; break; }
      case 'metal': wall = mat('metal_galvanized'); wallKey = 'galv'; roofMat = mat('metal_galvanized'); roofKey = 'galv'; break;
      default: { const c = pick(RENDER, 3); wall = mat('stucco', c); wallKey = 'stucco|' + c; }
    }
    if (bd.style === 'timber' || (bd.roof && bd.roof !== 'flat' && bd.height < 14)) { roof = 'hip'; const rm = pick(ROOF_IRON, 4); roofMat = mat(rm); roofKey = rm; }
    if (lm === 'city_hall') {
      glassy = false; wall = mat('stone_limestone'); wallKey = 'stone';
      if (/clock tower/i.test(name) && bd.height < 60) top = Math.max(top, (bd.y0 || base) + 92);
      if (/clock tower/i.test(name)) { roof = 'spire'; roofMat = mat('metal_painted_green'); roofKey = 'copper'; }
    }
    if (lm === 'roma_station' && !glassy) { wall = mat('brick_red'); wallKey = 'brick_red'; }
    if (lm === 'bgs' && /great hall/i.test(name)) { wall = mat('stone_limestone'); wallKey = 'stone'; roof = 'hip'; roofMat = mat('metal_painted_red'); roofKey = 'metal_painted_red'; }
    const height = top - y0;
    // ring orientation: outward normal of edge a->b is (dz, -dx) when the shoelace sum is positive
    let area = 0; for (let k = 0; k < n; k++) { const p = ring[k], q = ring[(k + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
    const sgn = area > 0 ? 1 : -1;
    const glass = mat('glass_window');
    for (let k = 0; k < n; k++) {
      const a = ring[k], b = ring[(k + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz); if (len < 0.05) continue;
      const nx = sgn * dz / len, nz = -sgn * dx / len, N = [nx, 0, nz];
      // counter-clockwise from outside: with the outward normal (nx, nz), going from a to b is to the viewer's left when
      // sgn > 0; order the corners so the face points out
      const A = sgn > 0 ? a : b, Bp = sgn > 0 ? b : a;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      if (glassy) {
        // curtain wall: a concrete spandrel band and a glass band each floor
        const wb = bucket(mx, mz, wall, wallKey), gb = bucket(mx, mz, mat('glass_dark'), 'glass_dark');
        quad(wb, [Bp[0], foot, Bp[1]], [A[0], foot, A[1]], [A[0], y0 + 4.5, A[1]], [Bp[0], y0 + 4.5, Bp[1]], N);
        for (let y = y0 + 4.5; y < top - 0.3; y += FLOOR) {
          const yg = Math.min(top, y + 2.5), yt = Math.min(top, y + FLOOR);
          quad(gb, [Bp[0], y, Bp[1]], [A[0], y, A[1]], [A[0], yg, A[1]], [Bp[0], yg, Bp[1]], N);
          if (yt > yg) quad(wb, [Bp[0], yg, Bp[1]], [A[0], yg, A[1]], [A[0], yt, A[1]], [Bp[0], yt, Bp[1]], N);
        }
      } else {
        quad(bucket(mx, mz, wall, wallKey), [Bp[0], foot, Bp[1]], [A[0], foot, A[1]], [A[0], top, A[1]], [Bp[0], top, Bp[1]], N);
        // windows: a glass pane every ~3.3 m along the wall, on each floor (set 4 cm proud of the wall)
        if (len > 2.6 && height > 2.8 && bd.style !== 'metal') {
          const gb = bucket(mx, mz, glass, 'glass_window'), cols = Math.max(1, Math.floor(len / 3.3)), pitch = len / cols;
          const w = Math.min(1.7, pitch * 0.55), ux = (Bp[0] - A[0]) / len, uz = (Bp[1] - A[1]) / len, ox = nx * 0.04, oz = nz * 0.04;
          const floors = Math.max(1, Math.floor((height - 0.6) / FLOOR)), house = bd.style === 'timber';
          for (let f = 0; f < floors && f < 60; f++) {
            const ya = y0 + f * FLOOR + (house ? 1.0 : 1.05), yb = ya + (house ? 1.4 : 1.65); if (yb > top - 0.4) break;
            for (let c = 0; c < cols; c++) {
              const t0 = c * pitch + (pitch - w) / 2, t1 = t0 + w;
              const p0 = [A[0] + ux * t0 + ox, ya, A[1] + uz * t0 + oz], p1 = [A[0] + ux * t1 + ox, ya, A[1] + uz * t1 + oz];
              // (A -> Bp runs right to left seen from outside, so the pane's corners go p1, p0)
              quad(gb, [p1[0], ya, p1[2]], [p0[0], ya, p0[2]], [p0[0], yb, p0[2]], [p1[0], yb, p1[2]], N);
              stats.windows++;
            }
          }
        }
      }
      G.collision.addWall({ ax: a[0], az: a[1], bx: b[0], bz: b[1], nx, nz, y0: raised ? foot : base - 2, y1: top, tag: 'building', ref: bd });
      stats.walls++;
    }
    // ---- roof
    const rb = bucket(cx, cz, roofMat, roofKey), UP = [0, 1, 0];
    // flat: the ring (and its holes) at y, facing up, or down for a raised part's underside
    const cap = (b, y, up) => {
      const flat = [], holes = [];
      for (const p of ring) flat.push(p[0], p[1]);
      for (const h of bd.holes || []) { holes.push(flat.length / 2); for (const p of h) flat.push(p[0], p[1]); }
      const idx = earcut(flat, holes);
      for (let k = 0; k < idx.length; k += 3) {
        const P = [0, 1, 2].map((q) => [flat[idx[k + q] * 2], y, flat[idx[k + q] * 2 + 1]]);
        const cr = (P[1][0] - P[0][0]) * (P[2][2] - P[0][2]) - (P[1][2] - P[0][2]) * (P[2][0] - P[0][0]);
        if ((cr < 0) === up) tri(b, P[0], P[1], P[2], up ? UP : [0, -1, 0]); else tri(b, P[0], P[2], P[1], up ? UP : [0, -1, 0]);
      }
    };
    if (raised) cap(bucket(cx, cz, wall, wallKey), foot, false);
    if (roof === 'flat') cap(rb, top, true);
    else {
      // hipped (or a spire): every edge slopes up to a ridge point over the centre
      const rise = roof === 'spire' ? 14 : Math.min(3.2, 0.9 + Math.sqrt(Math.abs(area / 2)) * 0.12), apex = [cx, top + rise, cz];
      for (let k = 0; k < n; k++) {
        const a = ring[k], b = ring[(k + 1) % n], A = sgn > 0 ? a : b, Bp = sgn > 0 ? b : a;
        const p0 = [Bp[0], top, Bp[1]], p1 = [A[0], top, A[1]];
        const ux = p1[0] - p0[0], uz = p1[2] - p0[2], vx = apex[0] - p0[0], vy = apex[1] - p0[1], vz = apex[2] - p0[2];
        // (p1 - p0) x (apex - p0): outward and up, the triangle's own front
        const nx = -uz * vy, ny = uz * vx - ux * vz, nz = ux * vy, l = Math.hypot(nx, ny, nz) || 1;
        tri(rb, p0, p1, apex, [nx / l, ny / l, nz / l]);
      }
    }
  }
  // ---- one mesh per tile and material
  for (const b of buckets.values()) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, b.mat); m.castShadow = true; m.receiveShadow = true; m.name = 'building'; group.add(m);
  }
  stats.meshes = buckets.size;
  return stats;
}
