// Cast iron and concrete hardware set into the ground: manhole covers, storm-drain grates and
// kerb inlets, utility covers on the sidewalk, tactile pads on the kerb ramps, tree pits.
//
// Exported kit (Phase 1). Every height argument y is either a number (flat, as on Times Square) or a function
// (x, z) -> surface height, evaluated per vertex so the piece drapes on a slope (Brisbane: (x, z) => Ty(x, z) + lift).
// ctx needs { B: Bufs, iron: makeIronAtlas() }; pieces go into B '@iron', '@tar', '@void', 'cast_iron', 'soil_planter'.
//   tarRing(buf, x, z, r0, r1, y, n = 20)            wavy tar seal round a cover
//   manhole(ctx, x, z, kind, yaw = 0, y = 0.005)     0.78 m cover (kind 0 manhole_a, 1 manhole_b) and its tar ring;
//                                                    y is the cover top (road surface + 5 mm). Returns { x, y, z }.
//   drain(ctx, p, y = 0, o = {})                     gutter grate + kerb inlet slot + hood at a kerb station
//       p = { x, z, nx, nz } on the kerb line, n the unit normal toward the road; y the road surface at the gutter.
//       o.len = 0.5 inlet half-length (an AU side-entry pit: 0.6 to 1.2), o.grate = true, o.hood = 'cast_iron'
//       (material key; 'concrete_dirty' for a cast lintel), o.slot = [0.012, 0.1] inlet bottom and top above y,
//       o.hoodH = 0.035. Returns { x, y, z } of the grate centre.
//   treePit(ctx, x, z, o = {})                       square iron grate with a round hole and soil, o.yaw = 0 (radians,
//       turn it to the kerb tangent), o.y = level.curbH (footpath surface), o.size = 1.5, o.hole = 0.33.
//       Pushes { x, y, z, size, hole, yaw } to ctx.treePits when that list exists, returns it.
import { T, mat } from './geom.js';
import { kerbRuns, alleyMouths, BAND, inShotLine } from './layout.js';
import { onStreet } from './markings.js';

const YR = 0.005;      // above the road
const yOf = (y) => (typeof y === 'function' ? y : () => y);

export function tarRing(tar, x, z, r0, r1, y, n = 20) {
  const Y = yOf(y);
  let pa = -1, pb = -1, fa = -1, fb = -1;
  for (let i = 0; i <= n; i++) {
    const t = i / n * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), w = 1 + 0.25 * Math.sin(t * 3 + x);
    const ax = x + c * r0, az = z + s * r0, bx = x + c * (r0 + (r1 - r0) * w), bz = z + s * (r0 + (r1 - r0) * w);
    const a = i === n ? fa : tar.v(ax, Y(ax, az), az), b = i === n ? fb : tar.v(bx, Y(bx, bz), bz);
    if (i === 0) { fa = a; fb = b; } else tar.quad(pa, a, b, pb);
    pa = a; pb = b;
  }
}

// up-facing unit normal of a height function at (x, z) (finite difference, 0.25 m)
function slopeN(Y, x, z) {
  const e = 0.25, gx = (Y(x + e, z) - Y(x - e, z)) / (2 * e), gz = (Y(x, z + e) - Y(x, z - e)) / (2 * e), l = Math.hypot(gx, 1, gz);
  return [-gx / l, 1 / l, -gz / l];
}

export function manhole(ctx, x, z, kind, yaw = 0, y = YR) {
  const { B } = ctx, uv = ctx.iron.uv, iron = B.get('@iron'), u = uv[kind ? 'manhole_b' : 'manhole_a'], R = 0.39;
  if (typeof y !== 'function') {
    iron.addGeo(T.disc24, mat(x, y, z, yaw, R, 1, R), u);
    tarRing(B.get('@tar'), x, z, 0.385, 0.45, y - 0.001);
    return { x, y, z };
  }
  // draped: the disc as a fan with a vertex height each (uvs as THREE.CircleGeometry's, turned by yaw like mat())
  const c = Math.cos(yaw), s = Math.sin(yaw), n = slopeN(y, x, z), N = 24;
  const ctr = iron.v(x, y(x, z), z, n[0], n[1], n[2], u[0] + (u[2] - u[0]) * 0.5, u[1] + (u[3] - u[1]) * 0.5);
  const rim = [];
  for (let k = 0; k < N; k++) {
    const a = k / N * Math.PI * 2, lx = Math.cos(a) * R, lz = -Math.sin(a) * R;
    const px = x + lx * c + lz * s, pz = z - lx * s + lz * c;
    rim.push(iron.v(px, y(px, pz), pz, n[0], n[1], n[2], u[0] + (u[2] - u[0]) * (Math.cos(a) + 1) / 2, u[1] + (u[3] - u[1]) * (Math.sin(a) + 1) / 2));
  }
  for (let k = 0; k < N; k++) iron.tri(ctr, rim[k], rim[(k + 1) % N]);
  tarRing(B.get('@tar'), x, z, 0.385, 0.45, (px, pz) => y(px, pz) - 0.001);
  return { x, y: y(x, z), z };
}

export function drain(ctx, p, y = 0, o = {}) {
  const { B } = ctx, uv = ctx.iron.uv, iron = B.get('@iron'), Y = yOf(y);
  const len = o.len ?? 0.5, slot = o.slot || [0.012, 0.1], hoodH = o.hoodH ?? 0.035;
  const ax = -p.nz, az = p.nx;                                 // along the kerb
  const cx = p.x + p.nx * 0.27, cz = p.z + p.nz * 0.27;
  // grate (uv long axis along the kerb)
  if (o.grate !== false) {
    const q = [[cx - ax * 0.45 - p.nx * 0.25, cz - az * 0.45 - p.nz * 0.25], [cx + ax * 0.45 - p.nx * 0.25, cz + az * 0.45 - p.nz * 0.25],
      [cx + ax * 0.45 + p.nx * 0.25, cz + az * 0.45 + p.nz * 0.25], [cx - ax * 0.45 + p.nx * 0.25, cz - az * 0.45 + p.nz * 0.25]];
    iron.flat(...q.map(([qx, qz]) => [qx, Y(qx, qz) + YR, qz]), [0, 1, 0],
      [[uv.grate[0], uv.grate[1]], [uv.grate[2], uv.grate[1]], [uv.grate[2], uv.grate[3]], [uv.grate[0], uv.grate[3]]]);
  }
  // inlet slot in the kerb face
  const fx = p.x + p.nx * 0.004, fz = p.z + p.nz * 0.004, l0x = fx - ax * len, l0z = fz - az * len, l1x = fx + ax * len, l1z = fz + az * len;
  B.get('@void').flat([l0x, Y(l0x, l0z) + slot[0], l0z], [l1x, Y(l1x, l1z) + slot[0], l1z], [l1x, Y(l1x, l1z) + slot[1], l1z], [l0x, Y(l0x, l0z) + slot[1], l0z], [p.nx, 0, p.nz]);
  // hood (cast iron) or lintel over the opening
  const hx = p.x + p.nx * 0.012, hz = p.z + p.nz * 0.012, hl = len + 0.06, h0x = hx - ax * hl, h0z = hz - az * hl, h1x = hx + ax * hl, h1z = hz + az * hl;
  B.get(o.hood || 'cast_iron').flat([h0x, Y(h0x, h0z) + slot[1], h0z], [h1x, Y(h1x, h1z) + slot[1], h1z], [h1x, Y(h1x, h1z) + slot[1] + hoodH, h1z], [h0x, Y(h0x, h0z) + slot[1] + hoodH, h0z], [p.nx, 0, p.nz]);
  return { x: cx, y: Y(cx, cz), z: cz };
}

export function treePit(ctx, x, z, o = {}) {
  const { B } = ctx, uv = ctx.iron.uv, iron = B.get('@iron'), soil = B.get('soil_planter');
  const SIZE = o.size ?? 1.5, HOLE = o.hole ?? 0.33, yaw = o.yaw ?? 0, Y = yOf(o.y ?? ctx.G.level.curbH);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const RX = (lx, lz) => x + lx * c + lz * s, RZ = (lx, lz) => z - lx * s + lz * c;   // local -> world, as mat()'s Y turn
  // square grate with a round hole: a ring of quads from the hole to the square's edge
  const n = 32, u = uv.tree_grate;
  let pa = -1, pb = -1, fa = -1, fb = -1;
  for (let i = 0; i <= n; i++) {
    const t = i / n * Math.PI * 2, ct = Math.cos(t), st = Math.sin(t), m = Math.max(Math.abs(ct), Math.abs(st));
    const ox = ct / m * SIZE / 2, oz = st / m * SIZE / 2, ix = ct * HOLE, iz = st * HOLE;
    const U = (px) => u[0] + (u[2] - u[0]) * (px / SIZE + 0.5), V = (pz) => u[1] + (u[3] - u[1]) * (pz / SIZE + 0.5);
    const iwx = RX(ix, iz), iwz = RZ(ix, iz), owx = RX(ox, oz), owz = RZ(ox, oz);
    const a = i === n ? fa : iron.v(iwx, Y(iwx, iwz) + 0.012, iwz, 0, 1, 0, U(ix), V(iz)), b = i === n ? fb : iron.v(owx, Y(owx, owz) + 0.012, owz, 0, 1, 0, U(ox), V(oz));
    if (i === 0) { fa = a; fb = b; } else iron.quad(pa, a, b, pb);
    pa = a; pb = b;
  }
  // grate edge (it stands 12 mm proud) and soil in the hole
  for (const [lx, lz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const dx = lx * c + lz * s, dz = -lx * s + lz * c;
    const ex = x + dx * SIZE / 2, ez = z + dz * SIZE / 2, px = -dz * SIZE / 2, pz = dx * SIZE / 2;
    const y0 = Y(ex - px, ez - pz), y1 = Y(ex + px, ez + pz);
    iron.flat([ex - px, y0, ez - pz], [ex + px, y1, ez + pz], [ex + px, y1 + 0.012, ez + pz], [ex - px, y0 + 0.012, ez - pz], [dx, 0, dz],
      [[u[0], u[1]], [u[2], u[1]], [u[2], u[1] + 0.004], [u[0], u[1] + 0.004]]);
  }
  const yc = Y(x, z);
  soil.addGeo(T.disc16, mat(x, yc + 0.008, z, 0, HOLE + 0.01, 1, HOLE + 0.01));
  const rec = { x, y: yc, z, size: SIZE, hole: HOLE };
  if (yaw) rec.yaw = yaw;
  if (ctx.treePits) ctx.treePits.push(rec);
  return rec;
}
export function buildIronwork(ctx) {
  const { G, B, L } = ctx, level = G.level, H = level.curbH, uv = ctx.iron.uv;
  const iron = B.get('@iron'), tar = B.get('@tar');
  const r = ctx.rng.fork('iron');
  const manholes = [];

  void tar;
  const manhole_ = (x, z, kind) => { manhole(ctx, x, z, kind, r() * 6.28); manholes.push({ x, z }); };

  // ---- manholes: a few in every intersection, then along the lanes --------------------------------
  for (const it of level.intersections) {
    manhole_(it.x + r.range(-2.5, 2.5), it.z + r.range(-2.5, 2.5), 0);
    if (r.chance(0.7)) manhole_(it.x + r.range(-0.8, 0.8) * it.halfX, it.z + r.range(-0.8, 0.8) * it.halfZ, 1);
  }
  for (const s of level.streets) {
    for (const run of kerbRuns(level, s)) {
      for (let t = run.a0 + r.range(12, 24); t < run.b0 - 10; t += r.range(26, 46)) {
        const o = r.pick(s.lanes) + r.range(-0.5, 0.5);
        const [x, z] = onStreet(s, t, o); manhole_(x, z, r.chance(0.35) ? 1 : 0);
        if (r.chance(0.3)) { const [x2, z2] = onStreet(s, t + r.range(2.5, 5), -o * 0.6 + r.range(-0.6, 0.6)); manhole_(x2, z2, 1); }
      }
    }
  }

  // ---- storm drains: a grate in the gutter and an inlet in the kerb face, either side of a corner ---
  const drains = [];
  for (const blk of L.blocks) {
    const ch = blk.chain;
    for (const e of ch.elems) if (e.type === 'arc') {
      for (const sv of [e.s0 - 3.1, e.s0 + e.len + 3.1]) {
        let s2 = sv; if (ch.closed) s2 = ((sv % ch.total) + ch.total) % ch.total;
        if (s2 < 0.6 || s2 > ch.total - 0.6) continue;
        const p = ch.evalAt(s2); if (p.e.type !== 'line') continue;
        const d = drain(ctx, p, 0);
        drains.push({ x: d.x, z: d.z });
      }
    }
  }

  // ---- tactile pads on the pedestrian ramps -------------------------------------------------------------
  for (const blk of L.blocks) {
    const ch = blk.chain;
    for (const rp of ch.ramps) if (rp.kind === 'ped') {
      const N = 4, half = 0.78, d0 = 0.24, d1 = 0.86, u = uv.tactile;
      let prev = null;
      for (let i = 0; i <= N; i++) {
        let sv = rp.s0 - half + 2 * half * i / N; if (ch.closed) sv = ((sv % ch.total) + ch.total) % ch.total;
        if (sv < 0 || sv > ch.total) { prev = null; continue; }
        const p = ch.evalAt(sv), lip = ch.lipAt(sv);
        const y0 = lip + (H - lip) * (d0 / BAND) + 0.006, y1 = lip + (H - lip) * (d1 / BAND) + 0.006;
        const uu = u[0] + (u[2] - u[0]) * i / N;
        const a = iron.v(p.x - p.nx * d0, y0, p.z - p.nz * d0, 0, 1, 0, uu, u[1]), b = iron.v(p.x - p.nx * d1, y1, p.z - p.nz * d1, 0, 1, 0, uu, u[3]);
        if (prev) iron.quad(prev[0], a, b, prev[1]);
        prev = [a, b];
      }
    }
  }

  // ---- utility covers on the sidewalks -----------------------------------------------------------------
  const YS = H + 0.004;
  for (const s of level.streets) for (const side of [-1, 1]) {
    const mouths = alleyMouths(level, s, side);
    for (const run of kerbRuns(level, s)) {
      for (let t = run.a0 + r.range(7, 12); t < run.b0 - 7; t += r.range(7, 17)) {
        if (mouths.some((m) => Math.abs(t - m.t) < 5.5)) continue;
        const d = r.range(1.75, s.sidewalk - 0.7), lat = side * (s.half + d);
        const [x, z] = onStreet(s, t, lat);
        const k = r(), ry = s.axis === 'x' ? 0 : Math.PI / 2;
        if (k < 0.4) iron.addGeo(T.disc16, mat(x, YS, z, r() * 6.28, 0.11, 1, 0.11), uv.valve);
        else if (k < 0.8) { iron.rectO(x, z, s.axis === 'x' ? 1 : 0, s.axis === 'x' ? 0 : 1, 0.25, 0.18, YS, [uv.cover_small[0], uv.cover_small[3], uv.cover_small[2], uv.cover_small[1]]); }
        else { const [x2, z2] = onStreet(s, t, side * (s.half + Math.min(d, s.sidewalk - 1.1))); iron.rectO(x2, z2, s.axis === 'x' ? 1 : 0, s.axis === 'x' ? 0 : 1, 0.6, 0.375, YS, uv.vault); }
        void ry;
      }
    }
  }
  return { manholes, drains };
}

// Tree pits with iron grates along the kerb. Returns their positions for the props module.
export function buildTreePits(ctx) {
  const { G, B } = ctx, level = G.level, H = level.curbH;
  B.get('@iron'); B.get('soil_planter');                 // (buffer order as before the kit was extracted)
  const pit = (x, z) => {
    if (ctx.taken.some((p) => Math.abs(p.x - x) < 1.5 && Math.abs(p.z - z) < 1.5)) return;
    if (inShotLine(level, x, z)) return;                 // a tree here would stand in a composed camera shot
    treePit(ctx, x, z, { y: H });
    ctx.taken.push({ x, z, r: 0.8 });
  };
  for (const s of level.streets) {
    if (level.trees === false || !(s.major || s.id === 'fourth' || s.id === 'alder' || s.id === 'cask')) continue;
    const gap = s.major ? 14.5 : 21;
    for (const side of [-1, 1]) {
      const mouths = alleyMouths(level, s, side);
      kerbRuns(level, s).forEach((run, ri) => {
        const a = run.a0 === s.from ? run.a0 + 6 : run.a0 + 13, b = run.b0 === s.to ? run.b0 - 6 : run.b0 - 13;
        const n = Math.max(1, Math.round((b - a) / gap));
        for (let i = 0; i <= n; i++) {
          const t = a + (b - a) * i / n + (side > 0 ? 2.2 : -2.2);
          if (mouths.some((m) => Math.abs(t - m.t) < 5.2)) continue;
          const [x, z] = onStreet(s, t, side * (s.half + 1.22));
          pit(x, z);
        }
        void ri;
      });
    }
  }
}
