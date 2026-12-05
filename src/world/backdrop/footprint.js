// Backdrop towers on any footprint, standing on any ground: the API a level that is not a grid (Brisbane)
// uses to build towers with the backdrop's tower builder and draw them with its facade shader.
//
//   const sink = makeSink(rng);                       // collects boxes and light points (buildCity's defaults)
//   towerOnFootprint({ sink, r, poly, y, ground, H, kind?, tier = 0, face?, shaft = false, shadowH? })
//       poly: [[x, z], ...] footprint (any winding, convex or not); built in the frame of its minimum-area
//       bounding rectangle (footprintOBB), so a very irregular plan overhangs: use edgeWalls for those.
//       y: where the building stands (its base), H: height above y, ground: terrain y under it (feeds the
//       facade's ground-relative terms; defaults to y). face: world [x, z] the signs should look toward.
//       shaft: it stands on modelled floors (no shop band, no screens or roof billboards).
//       shadowH: override every part's west-sun shadow line (m above ground). towerLook picks 22..58 m, a dusk
//       Manhattan assumption that darkens the lower floors at midday; 0 = sunlit to the ground.
//       Returns the rectangle { x, z, yaw, w, d } or null when the footprint is under 4 m.
//   edgeWalls({ sink, r, poly, y, H, ground, kind?, look?, shaft = false, shadowH?, t = 0.4 })
//       One thin box per polygon edge, the outer face on the edge, windows running along it. No roof:
//       cap it with your own polygon mesh. Returns the look used ({ seed, kind, col, style, ... }).
//   footprintOBB(poly) -> { x, z, yaw, w, d }: w along the rectangle's local x (world (cos yaw, -sin yaw)).
//   frameSink(sink, { x, z, yaw, y, ground, shaft, shadowH }) -> { box, point } that map frame-local parts to world.
//
// Then draw: boxMesh(sink.boxes, { material: makeFacadeMaterial(U, sceneFog, false, { ground: true }) }) and
// makePointsLayer(sink.points, U, sceneFog, { ground: true }) (index.js / ground.js). Every box carries
// `ground`; boxMesh writes it to the iGnd attribute when the material has BD_GROUND_Y.
import { makeTowerBuilder, towerLook } from './city.js';

// The same defaults as buildCity's box() and point() (one rng draw each, as there).
export const boxDefaults = (rng, o) => ({ yaw: 0, style: 3, seed: rng() * 100, fH: 3.5, bW: 3, lit: 0.3, gH: 0, taper: 1, shadowH: 40, col: [0.1, 0.1, 0.1], ...o });
export const pointDefaults = (rng, o) => ({ vx: 0, vy: 0, vz: 0, type: 0, phase: rng(), range: 1, size: 1, r: 1, g: 1, b: 1, ...o });

export function makeSink(rng) {
  const boxes = [], points = [];
  return { rng, boxes, points, box: (o) => { boxes.push(boxDefaults(rng, o)); }, point: (o) => { points.push(pointDefaults(rng, o)); } };
}

// Parts built in a local frame (x, z, yaw) are rotated into the world and stood on y; each gets `ground`.
export function frameSink(sink, f) {
  const c = Math.cos(f.yaw || 0), s = Math.sin(f.yaw || 0), y0 = f.y || 0, g = f.ground ?? y0;
  const wx = (x, z) => f.x + x * c + z * s, wz = (x, z) => f.z - x * s + z * c;
  return {
    box(o) {
      const b = { ...o, x: wx(o.x, o.z), z: wz(o.x, o.z), y: o.y + y0, yaw: (o.yaw || 0) + (f.yaw || 0), ground: g };
      if (f.shaft) b.gH = 0;                 // a shaft has no shop band; its shadowH stays relative to ground
      if (f.shadowH != null) b.shadowH = f.shadowH;
      sink.box(b);
    },
    point(o) {
      const vx = o.vx || 0, vz = o.vz || 0;
      sink.point({ ...o, x: wx(o.x, o.z), z: wz(o.x, o.z), y: o.y + y0, vx: vx * c + vz * s, vz: -vx * s + vz * c, ground: g });
    },
  };
}

function hull(pts) {
  const p = pts.map((q) => [q[0], q[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

// Minimum-area bounding rectangle (rotating calipers over the hull's edges).
export function footprintOBB(poly) {
  const h = hull(poly);
  let best = null;
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length], ex = b[0] - a[0], ez = b[1] - a[1], l = Math.hypot(ex, ez);
    if (l < 1e-6) continue;
    const yaw = Math.atan2(-ez, ex), c = Math.cos(yaw), s = Math.sin(yaw);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of h) { const u = x * c - z * s, v = x * s + z * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const A = (u1 - u0) * (v1 - v0);
    if (!best || A < best.A - 1e-9) {
      const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2;
      best = { A, x: uc * c + vc * s, z: -uc * s + vc * c, yaw, w: u1 - u0, d: v1 - v0 };
    }
  }
  if (!best) return null;
  delete best.A;
  return best;
}

// A tower from the backdrop builder (setbacks, wings, crowns, plant, lit bands, name boards) on poly's rectangle.
export function towerOnFootprint({ sink, r, poly, y = 0, ground = y, H, kind, tier = 0, face = null, shaft = false, shadowH = null, stats }) {
  const R = footprintOBB(poly);
  if (!R || R.w < 4 || R.d < 4) return null;
  const fs = frameSink(sink, { ...R, y, ground, shaft, shadowH });
  // signs face `face` (world direction), turned into the frame's nearest axis
  const c = Math.cos(R.yaw), s = Math.sin(R.yaw);
  const toward = () => {
    if (!face) return [0, 1];
    const lx = face[0] * c - face[1] * s, lz = face[0] * s + face[1] * c;
    return Math.abs(lx) > Math.abs(lz) ? [Math.sign(lx), 0] : [0, Math.sign(lz) || 1];
  };
  const T = makeTowerBuilder({ rng: sink.rng, box: fs.box, point: fs.point, towardLevel: toward, stats, state: { shaft } });
  T.building(r, -R.w / 2, R.w / 2, -R.d / 2, R.d / 2, H, tier, kind);
  return R;
}

// Signed area in x-z (positive: counter-clockwise when x points right and z points up the page).
const area = (poly) => { let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

// One thin wall box per edge: for footprints a rectangle fits badly (the facades report's option two).
export function edgeWalls({ sink, r, poly, y = 0, ground = y, H, kind, look = null, shaft = false, shadowH = null, t = 0.4 }) {
  const L = look || towerLook(r, H, kind);
  const out = area(poly) > 0 ? 1 : -1;      // outward normal = out * (ez, -ex) / len
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ez = b[1] - a[1], len = Math.hypot(ex, ez);
    if (len < 0.3) continue;
    const nx = out * ez / len, nz = -out * ex / len;
    sink.box({ x: (a[0] + b[0]) / 2 - nx * t / 2, y, z: (a[1] + b[1]) / 2 - nz * t / 2, sx: len, sy: H, sz: t, yaw: Math.atan2(-ez, ex),
      col: L.col, style: L.style, seed: L.seed, fH: L.fH, bW: L.bW, lit: L.lit, shadowH: shadowH ?? L.shadowH, gH: shaft ? 0 : 4.6, ground });
  }
  return L;
}
