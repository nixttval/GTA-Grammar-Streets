// Plain-array geometry for the hero landmarks (no three.js, no DOM: tools/unreal/export-meshes.mjs builds the same
// meshes in node). A MeshSet collects triangles per material key ('brick_red|0x73544b', ...); every triangle is
// oriented to the outward normal it is given, so callers never think about winding.
//
//   const M = meshSet()
//   M.tri(key, a, b, c, n?)  M.quad(key, a, b, c, d, n?)  M.fan(key, pts, n?)       (n: outward [x,y,z]; default: face)
//   M.box(key, frame, u0, u1, v0, v1, y0, y1, { bottom })                             axis box in a local frame
//   M.wallRing(key, ring, y0, y1)   extruded walls of a 2D ring (outward by its winding)
//   M.cap(key, ring, y, up)         flat polygon (earcut-free: fan for convex, ear clipping otherwise)
//   M.gable(...) M.hip(...) M.mansard(...) M.pyramid(...) M.cylinder(...) M.dome(...)   roofs and solids
//   M.arch(key, P, t, n, w, h, kind, off)   a window / opening: rectangle + pointed or round head, on a wall plane
//   M.out -> Map(key -> { pos: number[], nor: number[] })
// frames: obbFrame(ring) -> { c:[x,z], u:[ux,uz], v:[vx,vz], hu, hv } (local u along the long side);
// F.w(u, v) -> [x, z].  rectCells(ring, F) -> [[u0,u1,v0,v1]] a rectilinear plan cut into maximal rectangles.

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const area2 = (r) => { let s = 0; for (let k = 0; k < r.length; k++) { const p = r[k], q = r[(k + 1) % r.length]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; };
export const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
export const centroid = (r) => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];

export function meshSet() {
  const out = new Map();
  const buf = (k) => { let b = out.get(k); if (!b) { b = { pos: [], nor: [] }; out.set(k, b); } return b; };
  const M = {
    out,
    tris: () => { let n = 0; for (const b of out.values()) n += b.pos.length / 9; return n; },
    tri(k, a, b, c, n) {
      let f = cross(sub(b, a), sub(c, a)); const l = Math.hypot(f[0], f[1], f[2]); if (l < 1e-9) return;
      f = [f[0] / l, f[1] / l, f[2] / l];
      if (n && dot(f, n) < 0) { const t = b; b = c; c = t; f = [-f[0], -f[1], -f[2]]; }
      const q = buf(k); q.pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) q.nor.push(f[0], f[1], f[2]);
    },
    quad(k, a, b, c, d, n) { M.tri(k, a, b, c, n); M.tri(k, a, c, d, n); },
    fan(k, pts, n) { for (let i = 1; i + 1 < pts.length; i++) M.tri(k, pts[0], pts[i], pts[i + 1], n); },
    // flat polygon at y (ear clipping: the plans here are small)
    cap(k, ring, y, up = true) {
      const n = [0, up ? 1 : -1, 0];
      for (const [a, b, c] of earClip(ring)) M.tri(k, [a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], n);
    },
    wallRing(k, ring, y0, y1, inward = false) {
      const s = Math.sign(area2(ring)) * (inward ? -1 : 1);
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.02) continue;
        const n = [s * dz / l, 0, -s * dx / l];
        const ya = typeof y0 === 'function' ? y0(a[0], a[1]) : y0, yb = typeof y0 === 'function' ? y0(b[0], b[1]) : y0;
        M.quad(k, [a[0], ya, a[1]], [b[0], yb, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], n);
      }
    },
    // axis box in a local frame (u0..u1 along F.u, v0..v1 along F.v)
    box(k, F, u0, u1, v0, v1, y0, y1, o = {}) {
      const p = [F.w(u0, v0), F.w(u1, v0), F.w(u1, v1), F.w(u0, v1)], c = F.w((u0 + u1) / 2, (v0 + v1) / 2);
      for (let i = 0; i < 4; i++) {
        const a = p[i], b = p[(i + 1) % 4], m = [(a[0] + b[0]) / 2 - c[0], 0, (a[1] + b[1]) / 2 - c[1]];
        M.quad(k, [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], norm(m));
      }
      if (o.top !== false) M.fan(k, p.map((q) => [q[0], y1, q[1]]), [0, 1, 0]);
      if (o.bottom) M.fan(k, p.map((q) => [q[0], y0, q[1]]), [0, -1, 0]);
    },
    // a prism on a 2D polygon (any winding), with a top
    prism(k, ring, y0, y1, top = true) { M.wallRing(k, ring, y0, y1); if (top) M.cap(k, ring, y1, true); },
    // gabled roof on a local rectangle, ridge along u; returns the two gable-end triangles (world) for the caller's walls
    gable(k, F, u0, u1, v0, v1, ye, yr, ov = 0.3) {
      const vm = (v0 + v1) / 2, P = (u, v, y) => { const q = F.w(u, v); return [q[0], y, q[1]]; };
      const drop = (yr - ye) * ov / ((v1 - v0) / 2);
      const e0 = [P(u0 - ov, v0 - ov, ye - drop), P(u1 + ov, v0 - ov, ye - drop)], e1 = [P(u0 - ov, v1 + ov, ye - drop), P(u1 + ov, v1 + ov, ye - drop)], r = [P(u0 - ov, vm, yr), P(u1 + ov, vm, yr)];
      const up = (vx) => norm([-F.v[0] * vx, 1, -F.v[1] * vx]);
      M.quad(k, e0[0], e0[1], r[1], r[0], up(1)); M.quad(k, e1[0], e1[1], r[1], r[0], up(-1));
      // soffits under the overhang (seen from the street below)
      return [[P(u0, v0, ye), P(u0, v1, ye), P(u0, vm, yr)], [P(u1, v0, ye), P(u1, v1, ye), P(u1, vm, yr)]];
    },
    hip(k, F, u0, u1, v0, v1, ye, yr, ov = 0.3) {
      const P = (u, v, y) => { const q = F.w(u, v); return [q[0], y, q[1]]; }, hw = (v1 - v0) / 2, vm = (v0 + v1) / 2, run = Math.min(hw, (u1 - u0) / 2);
      const drop = (yr - ye) * ov / hw, y0 = ye - drop;
      const c = [P(u0 - ov, v0 - ov, y0), P(u1 + ov, v0 - ov, y0), P(u1 + ov, v1 + ov, y0), P(u0 - ov, v1 + ov, y0)];
      const ra = P(u0 + run, vm, yr), rb = P(u1 - run, vm, yr);
      M.quad(k, c[0], c[1], rb, ra, [0, 1, 0]); M.quad(k, c[2], c[3], ra, rb, [0, 1, 0]);
      M.tri(k, c[1], c[2], rb, [0, 1, 0]); M.tri(k, c[3], c[0], ra, [0, 1, 0]);
    },
    // mansard: a steep lower slope (rise ys over inset d) and a low hip above it to yr
    mansard(k, kTop, F, u0, u1, v0, v1, ye, ys, yr, d, ov = 0.25) {
      const P = (u, v, y) => { const q = F.w(u, v); return [q[0], y, q[1]]; };
      const lo = [P(u0 - ov, v0 - ov, ye), P(u1 + ov, v0 - ov, ye), P(u1 + ov, v1 + ov, ye), P(u0 - ov, v1 + ov, ye)];
      const hi = [P(u0 + d, v0 + d, ys), P(u1 - d, v0 + d, ys), P(u1 - d, v1 - d, ys), P(u0 + d, v1 - d, ys)];
      const c = P((u0 + u1) / 2, (v0 + v1) / 2, ye);
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, m = [(lo[i][0] + lo[j][0]) / 2 - c[0], 0.6, (lo[i][2] + lo[j][2]) / 2 - c[2]]; M.quad(k, lo[i], lo[j], hi[j], hi[i], norm(m)); }
      M.hip(kTop, F, u0 + d, u1 - d, v0 + d, v1 - d, ys, yr, 0);
    },
    pyramid(k, ring, y0, apex) { const c = centroid(ring); for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; M.tri(k, [a[0], y0, a[1]], [b[0], y0, b[1]], [c[0], apex, c[1]], norm([(a[0] + b[0]) / 2 - c[0], 0.5, (a[1] + b[1]) / 2 - c[1]])); } },
    // n-gon cylinder / cone frustum (smooth-ish: per-face normals tilted with the batter), optional top cap
    cylinder(k, cx, cz, r0, r1, y0, y1, n = 16, top = true, rot = 0) {
      const pt = (r, i, y) => { const a = rot + i / n * Math.PI * 2; return [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]; };
      for (let i = 0; i < n; i++) { const a = rot + (i + 0.5) / n * Math.PI * 2; M.quad(k, pt(r0, i, y0), pt(r0, i + 1, y0), pt(r1, i + 1, y1), pt(r1, i, y1), norm([Math.cos(a), (r0 - r1) / Math.max(0.01, y1 - y0), Math.sin(a)])); }
      if (top && r1 > 0.01) { const ring = []; for (let i = 0; i < n; i++) { const p = pt(r1, i, y1); ring.push(p); } M.fan(k, ring, [0, 1, 0]); }
    },
    // dome: a quarter-ellipse profile of radius r and height h on y0 (rings bands), optional lantern hole radius rh
    dome(k, cx, cz, r, y0, h, n = 24, rings = 6, rh = 0) {
      const prof = []; for (let j = 0; j <= rings; j++) { const t = j / rings * Math.PI / 2; prof.push([Math.max(rh, r * Math.cos(t)), y0 + h * Math.sin(t)]); }
      for (let j = 0; j < rings; j++) {
        const [ra, ya] = prof[j], [rb, yb] = prof[j + 1]; if (ra - rb < 1e-3 && j > 0 && rb <= rh) break;
        for (let i = 0; i < n; i++) {
          const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, am = (a0 + a1) / 2, P = (r2, a, y) => [cx + Math.cos(a) * r2, y, cz + Math.sin(a) * r2];
          const nm = norm([Math.cos(am) * (yb - ya), ra - rb, Math.sin(am) * (yb - ya)]);
          if (rb < 1e-3) M.tri(k, P(ra, a0, ya), P(ra, a1, ya), [cx, yb, cz], nm); else M.quad(k, P(ra, a0, ya), P(ra, a1, ya), P(rb, a1, yb), P(rb, a0, yb), nm);
        }
      }
    },
    // an opening on a wall plane: base centre P (world [x,y,z] at the sill), tangent t [x,z] (unit), outward n [x,z];
    // w wide, h to the apex; kind 'pointed' | 'round' | 'flat'; off: metres proud of the wall
    arch(k, P, t, n, w, h, kind = 'pointed', off = 0.04, seg = 4) {
      const hw = w / 2, rise = kind === 'flat' ? 0 : kind === 'round' ? hw : Math.min(h * 0.45, hw * 1.35), ys = h - rise;
      const at = (s, y) => [P[0] + t[0] * s + n[0] * off, P[1] + y, P[2] + t[1] * s + n[1] * off];
      const pts = [at(-hw, 0), at(hw, 0), at(hw, ys)];
      if (kind === 'round') for (let i = 1; i < seg * 2; i++) { const a = i / (seg * 2) * Math.PI; pts.push(at(Math.cos(a) * hw, ys + Math.sin(a) * hw)); }
      else if (kind === 'pointed') {
        // two arcs of radius R = w * 0.85 centred inside the opposite jamb (an equilateral-ish lancet)
        const R = Math.max(hw * 1.05, (hw * hw + rise * rise) / (2 * hw)), cxr = hw - R, cxl = -hw + R;
        for (let i = 1; i <= seg; i++) { const y = rise * i / seg, s = cxr + Math.sqrt(Math.max(0, R * R - y * y)); pts.push(at(Math.min(hw, s), ys + y)); }
        for (let i = seg - 1; i >= 1; i--) { const y = rise * i / seg, s = cxl - Math.sqrt(Math.max(0, R * R - y * y)); pts.push(at(Math.max(-hw, s), ys + y)); }
      }
      pts.push(at(-hw, ys));
      M.fan(k, pts, [n[0], 0, n[1]]);
    },
  };
  return M;
}

// ear clipping for small simple polygons (any winding)
export function earClip(ring) {
  const pts = ring.slice(); if (pts.length < 3) return [];
  const s = Math.sign(area2(pts)) || 1, out = [];
  const convex = (a, b, c) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * s > 1e-9;
  const inside = (p, a, b, c) => { const d = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]); const d1 = d(a, b, p) * s, d2 = d(b, c, p) * s, d3 = d(c, a, p) * s; return d1 > 1e-9 && d2 > 1e-9 && d3 > 1e-9; };
  let guard = 0;
  while (pts.length > 3 && guard++ < 5000) {
    let cut = false;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
      if (!convex(a, b, c)) continue;
      if (pts.some((p) => p !== a && p !== b && p !== c && inside(p, a, b, c))) continue;
      out.push([a, b, c]); pts.splice(i, 1); cut = true; break;
    }
    if (!cut) { pts.splice(0, 1); }
  }
  if (pts.length === 3) out.push([pts[0], pts[1], pts[2]]);
  return out;
}

// the minimum-area rectangle's frame (u along its longer side unless along is given)
export function obbFrame(ring, along) {
  let best = null;
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k], c = ring[(k + 1) % ring.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l < 0.5) continue;
    const ux = (c[0] - a[0]) / l, uz = (c[1] - a[1]) / l;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of ring) { const u = x * ux + z * uz, v = -x * uz + z * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const A = (u1 - u0) * (v1 - v0); if (!best || A < best.A - 1e-6) best = { A, ux, uz, u0, u1, v0, v1 };
  }
  let { ux, uz, u0, u1, v0, v1 } = best;
  if ((along === undefined && v1 - v0 > u1 - u0) || along === 'short') { [ux, uz] = [-uz, ux]; [u0, u1, v0, v1] = [v0, v1, -u1, -u0]; }
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, c = [cu * ux - cv * uz, cu * uz + cv * ux];
  return frame(c, [ux, uz], (u1 - u0) / 2, (v1 - v0) / 2);
}
export function frame(c, u, hu = 0, hv = 0) {
  const v = [-u[1], u[0]];
  return { c, u, v, hu, hv, w: (a, b) => [c[0] + u[0] * a + v[0] * b, c[1] + u[1] * a + v[1] * b], l: (x, z) => [(x - c[0]) * u[0] + (z - c[1]) * u[1], (x - c[0]) * v[0] + (z - c[1]) * v[1]] };
}

// a rectilinear plan (in F) as maximal rectangles: snap the outline's u and v to a grid of the distinct coordinates,
// mark the cells inside, merge runs along u, then stack equal runs along v. tol merges coordinates closer than it.
export function rectCells(ring, F, tol = 0.8, minSide = 2) {
  const loc = ring.map(([x, z]) => F.l(x, z));
  const uniq = (vals) => { const s = vals.slice().sort((a, b) => a - b), o = []; for (const v of s) if (!o.length || v - o[o.length - 1] > tol) o.push(v); return o; };
  const us = uniq(loc.map((p) => p[0])), vs = uniq(loc.map((p) => p[1]));
  const ni = us.length - 1, nj = vs.length - 1, inside = [];
  for (let j = 0; j < nj; j++) { inside.push([]); for (let i = 0; i < ni; i++) inside[j].push(inRing(loc, (us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2)); }
  const used = inside.map((r) => r.map(() => false)), out = [];
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
    if (!inside[j][i] || used[j][i]) continue;
    let i1 = i; while (i1 + 1 < ni && inside[j][i1 + 1] && !used[j][i1 + 1]) i1++;
    let j1 = j; while (j1 + 1 < nj) { let ok = true; for (let q = i; q <= i1; q++) if (!inside[j1 + 1][q] || used[j1 + 1][q]) { ok = false; break; } if (!ok) break; j1++; }
    for (let jj = j; jj <= j1; jj++) for (let q = i; q <= i1; q++) used[jj][q] = true;
    const r = [us[i], us[i1 + 1], vs[j], vs[j1 + 1]];
    if (r[1] - r[0] >= minSide && r[3] - r[2] >= minSide) out.push(r);
  }
  return out;
}
