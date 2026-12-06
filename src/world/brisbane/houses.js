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
  const stats = { houses: 0, verandahs: 0, stairs: 0, windows: 0, stumps: 0, lights: 0 };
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
    const outV = front && front.len >= 5 ? Math.min(2.4, room) : 0, inset = outV >= 1.5 || !front || front.len < 5.5 ? 0 : 2.0;
    const V = inset || outV, verandah = V >= 1.5;
    const pat = lightPattern(r, 1, 24, 'single', 0.32);
    let wi = 0;
    for (const q of E) {
      const { len } = q, isFront = verandah && q === front;
      const F = isFront && inset ? new Frame(B, q.F.ox - q.F.nx * inset, q.F.oz - q.F.nz * inset, q.F.rx, q.F.rz, q.F.nx, q.F.nz, len) : q.F;
      const ga = gY(F.wx(0.2, 0.3), F.wz(0.2, 0.3)), gb = gY(F.wx(len - 0.2, 0.3), F.wz(len - 0.2, 0.3)), gLo = Math.min(ga, gb) - 0.15;
      // weatherboards from the bearer to the eaves; the bearer and skirt board under them
      F.faceD(wall, 0, 0, len, datum - 0.1, yE);
      F.box(DARK, 0, len, datum - 0.42, datum - 0.1, -0.05, 0.04, 'k');
      // the void under the floor (dark, set in) and the stumps along the edge
      if (datum - 0.42 > gLo + 0.05) {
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
      F.box(DECK, 0, len, datum - 0.24, datum, 0.04, V, 'k');
      F.box(DARK, 0, len, datum - 0.42, datum - 0.24, V - 0.12, V, 'kt');   // (the edge beam)
      const np = Math.max(2, Math.round(len / 2.6));
      for (let i = 0; i <= np; i++) {
        const u = 0.12 + (len - 0.24) * i / np;
        F.box(TRIM, u - 0.065, u + 0.065, datum, yR, V - 0.2, V - 0.07, 'kb');
        const g = gY(F.wx(u, V - 0.13), F.wz(u, V - 0.13)) - 0.1;   // (the post's stump under the deck)
        if (datum - 0.42 > g + 0.1) F.box(STUMP, u - 0.09, u + 0.09, g, datum - 0.42, V - 0.22, V - 0.04, 'kb');
      }
      // rails both sides of the stair gap, balusters every 12 cm
      for (const [ua, ub] of [[0.12, mid - sw / 2], [mid + sw / 2, len - 0.12]]) {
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
      // stairs down to the ground in front: 18 cm risers, 26 cm treads, a stringer each side
      const gS = gY(F.wx(mid, V + 1), F.wz(mid, V + 1)), rise = datum - gS;
      if (rise > 0.25) {
        const nS = Math.min(18, Math.round(rise / 0.18)), h = rise / nS;
        for (let i = 1; i <= nS; i++) { const yt = datum - i * h, d0 = V + (i - 1) * 0.26; F.box(DECK, mid - sw / 2 + 0.06, mid + sw / 2 - 0.06, yt - 0.04, yt, d0, d0 + 0.3, 'k'); }
        const d1 = V + nS * 0.26;
        for (const u of [mid - sw / 2, mid + sw / 2 - 0.06]) {
          F.quadN(TRIM, [u, gS, d1], [u, datum, V], [u, datum + 0.9, V], [u, gS + 0.9, d1]);
          F.quadN(TRIM, [u + 0.06, gS + 0.9, d1], [u + 0.06, datum + 0.9, V], [u + 0.06, datum, V], [u + 0.06, gS, d1]);
        }
        stats.stairs++;
      }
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
    stats.houses++;
    return true;
  }
  return { build, stats };
}
