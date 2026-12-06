// Queenslanders (Phase 2 fix): Spring Hill's and Petrie Terrace's timber houses, which the flat builder drew as white
// weatherboard boxes standing on the grass, built close up into the per-cell detail batch (buildings.js) like the kit
// buildings; their far stand-in stays the flat builder's box, in the same paint and roof iron.
//
// A house (heights.js floorDatum kind 'house'): its floor on stumps above the highest ground under it, so the low
// side stands on tall stumps (highset) and the void under it reads dark; weatherboard walls (wood_painted in the
// stand-in's colour) from the floor bearer to the eaves; casement windows (the kit's window card: a room behind)
// with white architraves and a little iron hood on each; a hipped iron roof with 0.45 m eaves and a white soffit.
// On its main street front (streetdata fronts.main; else the edge facing the nearest road): a front verandah (deck,
// posts, top and bottom rails with balusters, its own skillion iron roof under the eaves), the front door, and stairs
// down to the ground at the middle. Highset houses get a timber batten screen between the front stumps.
// About 1-1.5k triangles a house; 683 houses.
//
// makeHouseBuilder(G, L, SD, kit) -> { build(e, B), stats }   e: a plan entry (mode 'house': b, bi, info, look)
import { edgeFrame, Frame } from '../buildings/index.js';
import { lightPattern } from '../buildings/windows.js';
import { capPoly, hipRoof } from './facades.js';

const TRIM = 'wood_painted|0xf2efe6', DECK = 'wood_plank', DARK = 'wood_dark', STUMP = 'concrete_dirty', VOID = 'wood_dark|0x15110e';
export const EAVE = 2.75;   // floor to eaves, one storey (a Queenslander's 10-11 ft ceilings plus the wall plate)

// (shared with the flat stand-in, buildings.js, so the eaves and the ridge stay put at the LOD switch)
export const houseEave = (info) => info.datum + EAVE + (Math.max(1, Math.min(2, info.floors || 1)) - 1) * 3.0;
export function houseRise(ring) { let a = 0; for (let k = 0; k < ring.length; k++) a += ring[k][0] * ring[(k + 1) % ring.length][1] - ring[(k + 1) % ring.length][0] * ring[k][1]; return Math.min(3.4, 1.1 + Math.sqrt(Math.abs(a) / 2) * 0.13); }

export function makeHouseBuilder(G, L, SD, kit) {
  const stats = { houses: 0, verandahs: 0, stairs: 0, turned: 0, masonry: 0, windows: 0, stumps: 0, lights: 0 };
  const gY = (x, z) => SD.surfY(x, z, 'ground');
  function build(e, B) {
    const { b, info, look, r } = e, ring = b.ring, n = ring.length;
    if (n < 3) return false;
    const wall = look.wall[0] + (look.wall[1] !== undefined ? '|0x' + Number(look.wall[1]).toString(16).padStart(6, '0') : ''), roofKey = look.roofKey;
    const datum = info.datum, floors = Math.max(1, Math.min(2, info.floors || 1)), yE = houseEave(info);
    let s2 = 0, cx = 0, cz = 0; for (let k = 0; k < n; k++) { const p = ring[k], q = ring[(k + 1) % n]; s2 += p[0] * q[1] - q[0] * p[1]; cx += p[0] / n; cz += p[1] / n; }
    // edges left to right seen from outside (batch.js ringSign: a negative ring as given, a positive one reversed)
    const E = [];
    for (let j = 0; j < n; j++) {
      const k = s2 < 0 ? j : n - 1 - j, p = ring[k], q = ring[(k + 1) % n], a = s2 < 0 ? p : q, c = s2 < 0 ? q : p;
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]); if (len < 0.3) continue;
      E.push({ k, a, c, len, F: edgeFrame(B, a[0], a[1], c[0], c[1]) });
    }
    if (E.length < 3) return false;
    // the main front: streetdata's, else the longest edge facing the nearest road
    const main = SD.fronts.main(e.bi);
    let front = main ? E.find((q) => q.k === main.k) : null;
    if (!front) {
      const nr = SD.nearestRoad(cx, cz, 40);
      if (nr) { const dx = nr.x - cx, dz = nr.z - cz, l = Math.hypot(dx, dz) || 1; front = E.reduce((best, q) => { const sc = (q.F.nx * dx + q.F.nz * dz) / l * Math.min(q.len, 12); return sc > (best?.sc ?? 0.3) ? { ...q, sc } : best; }, null); front = front && E.find((q) => q.k === front.k); }
    }
    const room = main && Number.isFinite(main.dist) ? main.dist - 0.4 : 3;   // (a verandah must not reach the footpath)
    // out in front of the wall where the garden allows; else let into the house under the main roof (the front wall
    // 2 m back, the side walls closing the verandah's ends), as most of Spring Hill's narrow-fronted cottages are
    // (an outside verandah leaves 1.5 m of garden for a flight of stairs turned along the front, below)
    const outV = front && front.len >= 5 ? Math.min(2.4, room - 1.5) : 0, inset = outV >= 1.5 || !front || front.len < 5.5 ? 0 : 2.0;
    const V = inset || outV, verandah = V >= 1.5;
    const pat = lightPattern(r, 1, 24, 'single', 0.32);
    let wi = 0;
    for (const q of E) {
      const { len } = q, isFront = verandah && q === front;
      const F = isFront && inset ? new Frame(B, q.F.ox - q.F.nx * inset, q.F.oz - q.F.nz * inset, q.F.rx, q.F.rz, q.F.nx, q.F.nz, len) : q.F;
      const ga = gY(F.wx(0.2, 0.3), F.wz(0.2, 0.3)), gb = gY(F.wx(len - 0.2, 0.3), F.wz(len - 0.2, 0.3)), gLo = Math.min(ga, gb) - 0.15;
      // weatherboards from the bearer to the eaves; the bearer and skirt board under them
      F.faceD(wall, 0, 0, len, datum - 0.1, yE);
      // a masonry house (brick or rendered, heights.js): its wall carries on down to the ground as a plinth, a darker
      // course at the floor line; no stumps
      if (info.masonry) { F.faceD(wall, 0, 0, len, gLo, datum - 0.1); F.box(STUMP, 0, len, datum - 0.22, datum - 0.1, -0.02, 0.03, 'k'); }
      else F.box(DARK, 0, len, datum - 0.42, datum - 0.1, -0.05, 0.04, 'k');
      // the void under the floor (dark, set in) and the stumps along the edge
      if (!info.masonry && datum - 0.42 > gLo + 0.05) {
        F.faceD(VOID, -1.1, 0, len, gLo, datum - 0.42);
        const ns = Math.max(1, Math.round(len / 2.4));
        for (let i = 0; i <= ns; i++) {
          const u = 0.15 + (len - 0.3) * i / ns, g = gY(F.wx(u, -0.15), F.wz(u, -0.15)) - 0.1;
          if (datum - 0.42 - g < 0.1) continue;
          F.box(STUMP, u - 0.09, u + 0.09, g, datum - 0.42, -0.26, -0.08, 'kb'); stats.stumps++;
        }
        // a timber batten screen between the front stumps (highset houses: the room under is used)
        if (q === front && datum - gLo > 1.6) for (let u = 0.3; u < len - 0.3; u += 0.16) F.faceD(DARK, -0.06, u, u + 0.075, gLo, datum - 0.45);
      }
      // the windows: casement pairs on the floor's grid, white architraves, an iron hood over each
      const doorU = isFront ? len / 2 : -9, nW = Math.floor((len - 0.8) / 2.7);
      for (let f = 0; f < floors; f++) for (let i = 0; i < nW; i++) {
        const c = 0.4 + (len - 0.8) * (i + 0.5) / nW; if (Math.abs(c - doorU) < 1.4 && f === 0) continue;
        const ww = isFront ? 1.3 : 1.05, wh = 1.55, y0 = datum + f * 3.0 + 0.85, y1 = y0 + wh, u0 = c - ww / 2, u1 = c + ww / 2, st = pat[0][wi++ % 24];
        F.card(u0, u1, y0, y1, 0.02, st.c1, [ww, wh, st.blind, st.seed], [1, st.curtain, 0.9, 0.5]);
        F.box(TRIM, u0 - 0.09, u1 + 0.09, y1, y1 + 0.1, 0, 0.05, 'kb'); F.box(TRIM, u0 - 0.12, u1 + 0.12, y0 - 0.08, y0, 0, 0.08, 'k');
        F.box(TRIM, u0 - 0.09, u0, y0, y1, 0, 0.05, 'ktb'); F.box(TRIM, u1, u1 + 0.09, y0, y1, 0, 0.05, 'ktb');
        F.box(TRIM, c - 0.025, c + 0.025, y0, y1, 0, 0.035, 'ktb');   // (the mullion between the two casements)
        // the hood: a short skillion of roof iron on two brackets
        const hy = y1 + 0.42, hd = 0.5;
        F.quadN(roofKey, [u0 - 0.2, hy - 0.3, hd], [u1 + 0.2, hy - 0.3, hd], [u1 + 0.2, hy, 0.02], [u0 - 0.2, hy, 0.02]);
        F.quadN(TRIM, [u0 - 0.2, hy, 0.02], [u1 + 0.2, hy, 0.02], [u1 + 0.2, hy - 0.3, hd], [u0 - 0.2, hy - 0.3, hd]);
        stats.windows++;
      }
      if (!isFront) continue;
      // ---- the front verandah: deck, posts, rails and balusters, its own roof, the door, the stairs
      stats.verandahs++;
      const yR = inset ? yE - 0.4 : Math.min(yE - 0.35, datum + 2.55), mid = len / 2, sw = 1.3;
      // the stairs first (stairPlan): a flight let into the verandah (inner) takes its front band over [ua, ub]
      const st = stairPlan({ len, V, inset: !!inset, avail: (inset ? room : room - V) - 0.3, datum, mid, sw, gAt: (u, d) => gY(F.wx(u, d), F.wz(u, d)), free: (u, d) => !/^(sidewalk|road)$/.test(L.surfaceAt(F.wx(u, d), F.wz(u, d))) });
      const cut = st?.inner ? [st.u0, st.u0 + st.run, V - st.sw] : null, uEnd = cut ? cut[0] : len;   // (deck, beam and rail stop at the flight)
      if (info.masonry && !inset) {   // (a masonry verandah: a tiled slab on a solid base in the wall's brick or render)
        const g0 = Math.min(gY(F.wx(0.2, V), F.wz(0.2, V)), gY(F.wx(len - 0.2, V), F.wz(len - 0.2, V))) - 0.15;
        F.box(wall, 0, len, g0, datum - 0.24, 0.04, V, 'kt'); F.box('concrete_panel', 0, len, datum - 0.24, datum, 0.04, V + 0.05, 'k');
      } else if (cut) { F.box(DECK, 0, len, datum - 0.24, datum, 0.04, cut[2], 'k'); F.box(DECK, 0, uEnd, datum - 0.24, datum, cut[2], V, 'kr'); }
      else F.box(DECK, 0, len, datum - 0.24, datum, 0.04, V, 'k');
      F.box(DARK, 0, uEnd, datum - 0.42, datum - 0.24, V - 0.12, V, 'kt');   // (the edge beam)
      const np = Math.max(2, Math.round(len / 2.6));
      for (let i = 0; i <= np; i++) {
        const u = 0.12 + (len - 0.24) * i / np;
        if (cut && u > cut[0] - 0.1 && u < cut[1] + 0.1) continue;
        F.box(TRIM, u - 0.065, u + 0.065, datum, yR, V - 0.2, V - 0.07, 'kb');
        const g = gY(F.wx(u, V - 0.13), F.wz(u, V - 0.13)) - 0.1;   // (the post's stump under the deck)
        if (!info.masonry && datum - 0.42 > g + 0.1) F.box(STUMP, u - 0.09, u + 0.09, g, datum - 0.42, V - 0.22, V - 0.04, 'kb');
      }
      // rails both sides of the stair gap, balusters every 12 cm
      for (const [ua, ub] of cut ? [[0.12, cut[0] - 0.02]] : [[0.12, mid - sw / 2], [mid + sw / 2, len - 0.12]]) {
        if (ub - ua < 0.3) continue;
        F.box(TRIM, ua, ub, datum + 0.86, datum + 0.94, V - 0.17, V - 0.07, 'k');
        F.box(TRIM, ua, ub, datum + 0.1, datum + 0.16, V - 0.16, V - 0.08, 'kt');
        for (let u = ua + 0.08; u < ub - 0.04; u += 0.12) F.faceD(TRIM, V - 0.1, u - 0.02, u + 0.02, datum + 0.16, datum + 0.86);
      }
      // the verandah roof: a skillion from under the eaves out past the posts, a white lined ceiling under it (let in:
      // the main roof covers it; only the lined ceiling)
      if (inset) F.faceY(TRIM, yE - 0.05, 0, len, 0, V, -1);
      else F.quadN(roofKey, [-0.1, yR, V + 0.3], [len + 0.1, yR, V + 0.3], [len + 0.1, yE - 0.05, 0], [-0.1, yE - 0.05, 0]);
      if (!inset) {
        F.quadN(TRIM, [-0.1, yE - 0.05, 0], [len + 0.1, yE - 0.05, 0], [len + 0.1, yR, V + 0.3], [-0.1, yR, V + 0.3]);
        F.box(TRIM, -0.1, len + 0.1, yR - 0.18, yR, V + 0.18, V + 0.3, 'kt');   // fascia
      } else F.box(TRIM, 0, len, yE - 0.4, yE - 0.05, V - 0.16, V - 0.04, 'kt');   // (the verandah beam under the eaves)
      // the front door with a fanlight, in a white frame
      F.faceD(DARK, 0.02, mid - 0.46, mid + 0.46, datum, datum + 2.1);
      F.card(mid - 0.42, mid + 0.42, datum + 2.15, datum + 2.45, 0.02, pat[0][(wi + 3) % 24].c1, [0.84, 0.3, 0, 7], [1, 0, 0.9, 0.5]);
      F.box(TRIM, mid - 0.56, mid - 0.46, datum, datum + 2.5, 0, 0.06, 'kt'); F.box(TRIM, mid + 0.46, mid + 0.56, datum, datum + 2.5, 0, 0.06, 'kt');
      F.box(TRIM, mid - 0.56, mid + 0.56, datum + 2.1, datum + 2.16, 0, 0.06, 'k'); F.box(TRIM, mid - 0.56, mid + 0.56, datum + 2.45, datum + 2.55, 0, 0.07, 'k');
      // stairs down to the ground: straight out at the middle where the garden is deep enough, else turned along the
      // front from a landing at the rail gap (stairPlan); masonry houses get solid steps
      if (st) {
        drawStairs(F, st, info.masonry ? wall : null); stats.stairs++; if (st.turned) stats.turned++;
        // (for node checks, ?debug lists: where the flight's far corners land, in world x, z)
        if (stats.list) { const c = st.inner ? [[st.u0 + st.run, V - st.sw + 0.1], [st.u0 + st.run, V - 0.2]] : st.turned ? [[st.u0 + st.dir * st.run, st.d0], [st.u0 + st.dir * st.run, st.d0 + st.sw]] : [[st.u0 - st.sw / 2, st.d0 + st.run], [st.u0 + st.sw / 2, st.d0 + st.run]]; stats.list.push({ bi: e.bi, turned: st.turned, inner: !!st.inner, nS: st.nS, pts: c.map(([u, d]) => [F.wx(u, d), F.wz(u, d)]) }); }
      } else if (stats.list) stats.list.push({ bi: e.bi, none: true, rise: datum - gY(F.wx(mid, V + 0.5), F.wz(mid, V + 0.5)), avail: (inset ? room : room - V) - 0.3, inset, V, len });
      // a porch light for some (the 'buildings' category: on at night with the cell's detail)
      if (r.chance(0.45) && G.render?.addLight) {
        const h = G.render.addLight({ type: 'point', pos: [F.wx(mid + 0.9, 0.35), datum + 2.35, F.wz(mid + 0.9, 0.35)], color: 0xffc888, intensity: 22, distance: 9, halo: true, haloSize: 0.5 });
        if (h) { kit.state.lights.push(h); stats.lights++; }
        F.box('glass_window', mid + 0.84, mid + 0.96, datum + 2.3, datum + 2.45, 0.02, 0.14, 'k');
      }
    }
    // the roof: hipped iron from the eaves, pushed out 0.45 m all round, a white soffit under the overhang
    const out = ring.map(([x, z]) => { const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1; return [x + dx / l * 0.55, z + dz / l * 0.55]; });
    let area = 0; for (let k = 0; k < n; k++) area += ring[k][0] * ring[(k + 1) % n][1] - ring[(k + 1) % n][0] * ring[k][1];
    capPoly(B, TRIM, out, null, yE - 0.02, false);
    hipRoof(B, roofKey, out, yE, houseRise(ring));
    stats.houses++; if (info.masonry) stats.masonry++;
    return true;
  }
  return { build, stats };
}

// The stairs from a verandah at `datum` down to the ground, in the house's front frame (u along the front, d out):
// 18 cm risers, 26 cm treads, the foot re-sampled until it settles (the ground falls away in front of a highset house).
// Straight out from the rail gap at `mid` when its run fits in `avail` (m of garden in front of the deck); else turned
// 90 degrees: a landing outside the gap, then the flight along the front toward the end with more room. null when
// the deck is within 25 cm of the ground or there is no room even for the landing (avail < 1.2).
// -> { turned, nS, h, run, gS, u0, dir (turned: +1 / -1 along u), d0 (deck edge), sw, datum }
export function stairPlan({ len, V, inset, avail, datum, mid, sw, gAt, free }) {
  const settle = (foot) => {
    let nS = 1, h = 0.18, gS = gAt(...foot(0.26));
    for (let it = 0; it < 4; it++) { const rise = datum - gS; if (rise <= 0.25) return null; nS = Math.min(18, Math.max(2, Math.round(rise / 0.18))); h = rise / nS; gS = gAt(...foot(nS * 0.26 + 0.25)); }
    const rise = datum - gS; if (rise <= 0.25) return null;
    nS = Math.min(18, Math.max(2, Math.round(rise / 0.18))); return { nS, h: rise / nS, run: nS * 0.26, gS };
  };
  const straight = settle((r) => [mid, V + r]);
  if (straight && straight.run <= avail) return { turned: false, ...straight, u0: mid, dir: 1, d0: V, sw, datum };
  if (!straight) return null;
  if (avail < 1.2) {
    // no garden in front (a cottage on the footpath line): a let-in verandah takes the flight in its front band, along
    // the front from beside the door down to the end post, a metre-wide walk left behind it from the door
    if (!inset) return null;
    const iw = 1.0, t = settle((r) => [len - 0.25 - 0.1, V - iw / 2 + 0 * r]); if (!t || t.run > len - 0.25 - mid - 0.3) return null;
    return { turned: true, inner: true, ...t, u0: len - 0.25 - t.run, dir: 1, d0: V - iw, sw: iw, datum };
  }
  // (either way along the front: the first whose foot is clear of footpath and road, free(u, d))
  for (const dir of [1, -1]) {
    const u0 = mid + dir * sw / 2, dc = V + sw / 2, t = settle((r) => [u0 + dir * r, dc]); if (!t) return null;
    if (free && !(free(u0 + dir * t.run, V + 0.1) && free(u0 + dir * t.run, V + sw))) continue;
    return { turned: true, ...t, u0, dir, d0: V, sw, datum };
  }
  return null;
}
const RAIL = 'wood_painted|0xf2efe6', TREAD = 'wood_plank';
// both faces of a strip from a to b ([u, y, d]) hanging dy down
function strip(F, key, a, b, dy) {
  const a1 = [a[0], a[1] - dy, a[2]], b1 = [b[0], b[1] - dy, b[2]];
  F.quadN(key, a1, b1, b, a); F.quadN(key, a, b, b1, a1);
}
export function drawStairs(F, st, solid) {
  const { nS, h, gS, sw, datum, d0, dir, u0 } = st, T = 0.26;
  // p(t, side): a point t m along the flight from its top, side -1 / +1 across it, at height y
  let P;
  if (!st.turned) P = (t, side, y) => [u0 + side * sw / 2, y, d0 + t];
  else if (st.inner) P = (t, side, y) => [u0 + t, y, d0 + sw / 2 + side * sw / 2];
  else {
    F.box(TREAD, Math.min(u0, u0 - dir * sw), Math.max(u0, u0 - dir * sw), datum - 0.24, datum, d0, d0 + sw, 'k');   // the landing
    if (!solid) for (const e of [d0 + 0.1, d0 + sw - 0.1]) { const uu = u0 - dir * 0.1, g = gS; F.box('concrete_dirty', uu - 0.08, uu + 0.08, Math.min(g, datum - 0.5), datum - 0.24, e - 0.08, e + 0.08, 'kb'); }
    P = (t, side, y) => [u0 + dir * t, y, d0 + sw / 2 + side * sw / 2];
  }
  const box = (t0, t1, s0, s1, y0, y1, key) => {
    const p = P(t0, s0, 0), q = P(t1, s1, 0);
    F.box(key, Math.min(p[0], q[0]), Math.max(p[0], q[0]), y0, y1, Math.min(p[2], q[2]), Math.max(p[2], q[2]), 'k');
  };
  for (let i = 1; i <= nS; i++) {
    const yt = datum - i * h, t0 = (i - 1) * T;
    if (solid) box(t0, t0 + T, -1, 1, gS - 0.05, yt, 'concrete_panel');   // (a masonry house's solid concrete steps)
    else box(t0, t0 + T + 0.04, -0.92, 0.92, yt - 0.04, yt, TREAD);
  }
  if (solid) return;
  const run = nS * T;
  for (const side of [-1, 1]) {
    // the stringer: a 25 cm board along the nosings; the handrail 0.9 m above them; balusters every 0.2 m
    const top = P(0, side * 0.97, datum + 0.02), bot = P(run, side * 0.97, gS + 0.02);
    strip(F, 'wood_dark', top, bot, 0.25);
    if (st.turned && !st.inner && side === -1) continue;   // (the turned flight's inner side is against the deck: no rail)
    strip(F, RAIL, [top[0], top[1] + 0.92, top[2]], [bot[0], bot[1] + 0.92, bot[2]], 0.07);
    const n = Math.max(2, Math.round(run / 0.2));
    for (let i = 0; i <= n; i++) {
      const t = run * i / n, y = datum + 0.02 - (datum - gS) * (t / run);
      const a = P(Math.max(0, t - 0.02), side * 0.97, y), b = P(Math.min(run, t + 0.02), side * 0.97, y);
      F.quadN(RAIL, a, b, [b[0], y + 0.88, b[2]], [a[0], y + 0.88, a[2]]); F.quadN(RAIL, [a[0], y + 0.88, a[2]], [b[0], y + 0.88, b[2]], b, a);
    }
  }
}
