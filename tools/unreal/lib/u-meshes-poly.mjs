// 2D polygon helpers for export-meshes.mjs (U-MESHES). Points are [x, z] in game metres.
import ClipperLib from 'clipper-lib';
import earcut from 'earcut';

export const ringArea = (r) => { let a = 0; for (let k = 0; k < r.length; k++) { const p = r[k], q = r[(k + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
export const centroid = (r) => { let x = 0, z = 0; for (const p of r) { x += p[0]; z += p[1]; } return [x / r.length, z / r.length]; };

// drop repeated closing point, near-duplicate points and (almost) collinear points: OSM rings often carry both
export function cleanRing(r, eps = 0.05) {
  let pts = r.slice(); if (pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-6) pts.pop();
  let changed = true;
  while (changed && pts.length > 3) {
    changed = false;
    for (let k = 0; k < pts.length && pts.length > 3; k++) {
      const a = pts[(k + pts.length - 1) % pts.length], b = pts[k], c = pts[(k + 1) % pts.length];
      const ab = Math.hypot(b[0] - a[0], b[1] - a[1]), cr = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])), ac = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      if (ab < eps || cr / ac < eps * 0.2) { pts.splice(k, 1); changed = true; k--; }
    }
  }
  return pts;
}

// convex (all turns the same way, tolerance in metres of deviation)
export function isConvex(r) {
  const s = Math.sign(ringArea(r)); if (!s) return false;
  for (let k = 0; k < r.length; k++) {
    const a = r[k], b = r[(k + 1) % r.length], c = r[(k + 2) % r.length];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (cr * s < -1e-3) return false;
  }
  return true;
}

// minimum-area oriented bounding box over the hull edges: { c: [x, z], a: [ux, uz] (long axis), b (short axis), L, W (half extents along a, b), area }
export function obb(r) {
  let best = null;
  for (let k = 0; k < r.length; k++) {
    const p = r[k], q = r[(k + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 1e-6) continue;
    const ux = (q[0] - p[0]) / l, uz = (q[1] - p[1]) / l;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const s of r) { const da = s[0] * ux + s[1] * uz, db = -s[0] * uz + s[1] * ux; a0 = Math.min(a0, da); a1 = Math.max(a1, da); b0 = Math.min(b0, db); b1 = Math.max(b1, db); }
    const area = (a1 - a0) * (b1 - b0);
    if (!best || area < best.area) {
      const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2;
      best = { area, c: [ca * ux - cb * uz, ca * uz + cb * ux], a: [ux, uz], b: [-uz, ux], L: (a1 - a0) / 2, W: (b1 - b0) / 2 };
    }
  }
  if (best && best.W > best.L) { const t = best.a; best.a = best.b; best.b = [-t[0], -t[1]]; const w = best.L; best.L = best.W; best.W = w; }
  return best;
}

// Sutherland-Hodgman: keep the part of convex-or-not polygon poly where f(p) <= 0 (f linear)
export function clipHalf(poly, f) {
  const out = [];
  for (let k = 0; k < poly.length; k++) {
    const a = poly[k], b = poly[(k + 1) % poly.length], fa = f(a), fb = f(b);
    if (fa <= 0) out.push(a);
    if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}

const SC = 1000;   // clipper works in integers: millimetres
const toC = (r) => r.map(([x, z]) => ({ X: Math.round(x * SC), Y: Math.round(z * SC) }));
const fromC = (r) => r.map((p) => [p.X / SC, p.Y / SC]);

// inward offset of a ring (with holes) by d metres (mitre joins): list of { outer, holes } (possibly empty)
export function inset(outer, holes, d) {
  const co = new ClipperLib.ClipperOffset(2, 0.25 * SC);
  const o = toC(outer); if (!ClipperLib.Clipper.Orientation(o)) o.reverse();
  co.AddPath(o, ClipperLib.JoinType.jtMiter, ClipperLib.EndType.etClosedPolygon);
  for (const h of holes || []) { const c = toC(h); if (ClipperLib.Clipper.Orientation(c)) c.reverse(); co.AddPath(c, ClipperLib.JoinType.jtMiter, ClipperLib.EndType.etClosedPolygon); }
  const tree = new ClipperLib.PolyTree(); co.Execute(tree, -d * SC);
  return treeToPolys(tree);
}

function treeToPolys(tree) {
  const out = [];
  const walk = (n) => { for (const c of n.Childs()) { if (!c.IsHole()) { out.push({ outer: fromC(c.Contour()), holes: c.Childs().map((h) => fromC(h.Contour())) }); for (const h of c.Childs()) walk(h); } } };
  walk(tree);
  return out;
}

// intersection of polygon (outer + holes) with an axis-aligned rectangle [x0, z0, x1, z1]: list of { outer, holes }
export function clipRect(outer, holes, x0, z0, x1, z1) {
  const c = new ClipperLib.Clipper();
  c.AddPath(toC(outer), ClipperLib.PolyType.ptSubject, true);
  for (const h of holes || []) c.AddPath(toC(h), ClipperLib.PolyType.ptSubject, true);
  c.AddPath(toC([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]), ClipperLib.PolyType.ptClip, true);
  const tree = new ClipperLib.PolyTree();
  c.Execute(ClipperLib.ClipType.ctIntersection, tree, ClipperLib.PolyFillType.pftEvenOdd, ClipperLib.PolyFillType.pftNonZero);
  return treeToPolys(tree);
}

// earcut a polygon with holes: [[a, b, c] indices into pts], pts
export function triangulate(outer, holes = []) {
  const flat = [], hs = [], pts = [];
  for (const p of outer) { flat.push(p[0], p[1]); pts.push(p); }
  for (const h of holes) { if (h.length < 3) continue; hs.push(pts.length); for (const p of h) { flat.push(p[0], p[1]); pts.push(p); } }
  const idx = earcut(flat, hs), tris = [];
  for (let k = 0; k < idx.length; k += 3) tris.push([idx[k], idx[k + 1], idx[k + 2]]);
  return { pts, tris };
}

// point in polygon (even-odd)
export function inRing(r, x, z) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; }
