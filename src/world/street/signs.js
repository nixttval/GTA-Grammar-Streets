// Regulation signs on posts along the kerbs: parking rules, loading zones, a speed limit per street.
//
// Exported kit (Phase 1):
//   signPost(ctx, x, y, z, faceX, faceZ, kinds, o = {}) -> { x, z, h }   a square galvanised post standing at ground
//       height y with one plate per entry of kinds (top down), facing (faceX, faceZ). ctx = { G, B: Bufs, atlas: { uv } }.
//       o.uv = ctx.atlas.uv (uv rects keyed 'sign_' + kind; an AU page: makeAtlasAU().uv), o.signs = '@signs' and
//       o.back = '@sign_back' (buffer keys: a level with its own sign page passes its own), o.lean = 0, o.jitter = 0
//       (added to the heading), o.h = post height (2.75, +0.35 with two plates), o.size(kind) -> [w, h] plate size,
//       o.plate(kind, w, h) -> BufferGeometry for a shaped plate (octagon, triangle: makeAtlasAU().plate) or null for a
//       rectangle, o.collide = { y0, y1 } (default y - 0.3 .. y + h; TS passes 0 .. 3) or false, o.take = true (push
//       { x, z } to ctx.taken when that list exists).
//   SIGN_SIZE(kind) -> [w, h]   the TS plate sizes
import { T, mat } from './geom.js';
import { kerbRuns, alleyMouths, distToRobberPath, inShotLine } from './layout.js';
import { onStreet } from './markings.js';

export const SIGN_SIZE = (k) => (k === 'speed' || k === 'noturn' ? [0.46, 0.575] : [0.3, 0.45]);

export function signPost(ctx, x, y, z, faceX, faceZ, kinds, o = {}) {
  const { G, B } = ctx, uv = o.uv || ctx.atlas.uv, lean = o.lean || 0, size = o.size || SIGN_SIZE;
  const steel = B.get('metal_galvanized'), alu = B.get(o.back || '@sign_back'), signs = B.get(o.signs || '@signs', { uv: true });
  const ry = Math.atan2(faceX, faceZ) + (o.jitter || 0);
  const h = o.h ?? 2.75 + (kinds.length > 1 ? 0.35 : 0);
  // square perforated post, very slightly out of plumb
  steel.addGeo(T.box, mat(x, y + h / 2 - 0.02, z, ry, 0.048, h, 0.048, lean, lean * 0.6));
  const fx = Math.sin(ry), fz = Math.cos(ry);
  let top = y + h - 0.12;
  kinds.forEach((k, i) => {
    const u = uv['sign_' + k], [w, hh] = size(k);
    const geo = o.plate ? o.plate(k, w, hh) : null;
    if (!geo) {
      // (a stack of the TS default sizes keeps its literal formula, bit for bit; any other stack runs down from the top)
      const py = o.size || o.plate ? top - hh / 2 : y + h - 0.12 - hh / 2 - i * (hh + 0.03);
      alu.addGeo(T.box, mat(x + fx * 0.03, py, z + fz * 0.03, ry, w + 0.006, hh + 0.006, 0.008, lean));
      signs.addGeo(T.plane, mat(x + fx * 0.036, py, z + fz * 0.036, ry, w, hh, 1, lean), u);
    } else {
      // a shaped plate: the printed face and, turned round behind it, the bare aluminium back
      const py = top - hh / 2;
      signs.addGeo(geo, mat(x + fx * 0.036, py, z + fz * 0.036, ry, 1, 1, 1, lean));
      alu.addGeo(geo, mat(x + fx * 0.03, py, z + fz * 0.03, ry + Math.PI, 1.01, 1.01, 1, -lean));
    }
    top -= hh + 0.03;
  });
  if (o.collide !== false) { const c = o.collide || { y0: y - 0.3, y1: y + h }; G.collision.addCircle({ x, z, r: 0.06, y0: c.y0, y1: c.y1, tag: 'pole' }); }
  if (o.take !== false && ctx.taken) ctx.taken.push({ x, z });
  return { x, z, h };
}

export function buildSigns(ctx) {
  const { G, B } = ctx, level = G.level, H = level.curbH, uv = ctx.atlas.uv;
  const steel = B.get('metal_galvanized'), alu = B.get('@sign_back'), signs = B.get('@signs');
  const r = ctx.rng.fork('signs');
  const KINDS = ['two_hour', 'two_hour', 'cleaning', 'no_standing', 'loading'];

  void steel; void alu; void signs; void uv;
  const post = (x, z, faceX, faceZ, kinds, lean) => {
    const pc = ctx.G.level.anchors?.player_car; if (pc && Math.abs(x - pc.x) < 3.3 && Math.abs(z - pc.z) < 4.7) return;   // (the apron round the lead's car)
    signPost(ctx, x, H, z, faceX, faceZ, kinds, { lean, jitter: r.range(-0.12, 0.12), collide: { y0: 0, y1: 3 } });
  };

  for (const s of level.streets) {
    for (const side of [-1, 1]) {
      const mouths = alleyMouths(level, s, side);
      // signs face the traffic on their side of the street
      const tdir = s.axis === 'x' ? side : -side;                 // travel direction along the axis on this side
      const face = s.axis === 'x' ? [-tdir, 0] : [0, -tdir];
      kerbRuns(level, s).forEach((run, ri) => {
        const a = run.a0 === s.from ? run.a0 + 8 : run.a0 + 12.5, b = run.b0 === s.to ? run.b0 - 8 : run.b0 - 12.5;
        const n = Math.max(1, Math.round((b - a) / 23));
        for (let i = 0; i <= n; i++) {
          let t = a + (b - a) * i / n + r.range(-1.5, 1.5);
          if (mouths.some((m) => Math.abs(t - m.t) < 4.4)) t += 5.5;
          const [x, z] = onStreet(s, t, side * (s.half + 0.42));
          let tries = 0, px = x, pz = z;
          while (ctx.taken.some((p) => Math.abs(p.x - px) < 1.1 && Math.abs(p.z - pz) < 1.1) && tries++ < 4) { t += 1.7; [px, pz] = onStreet(s, t, side * (s.half + 0.42)); }
          // rotate toward the road by about 25 degrees so drivers and walkers can both read it
          const ang = 0.45 * (s.axis === 'x' ? side * tdir : -side * tdir);
          const c = Math.cos(ang), sn = Math.sin(ang);
          const fx = face[0] * c - face[1] * sn, fz = face[0] * sn + face[1] * c;
          if (distToRobberPath(level, px, pz) < 0.9) continue;       // keep the robber's escape line clear
          if (inShotLine(level, px, pz)) continue;                   // and the level's composed shots
          const first = (i === 0 && ri === 0) || (i === n && ri === 3);
          const kinds = first && tdir > 0 === (i === 0) ? ['speed'] : (r.chance(0.3) ? [r.pick(KINDS), r.pick(KINDS)] : [r.pick(KINDS)]);
          post(px, pz, fx, fz, kinds, r.range(-0.03, 0.03));
        }
      });
    }
  }
}
