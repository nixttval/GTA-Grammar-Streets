// Brisbane facades (Phase 2, 2-FAC): every 'kit' building of map.json (render, stone, brick, concrete, glass; not the
// timber houses or metal sheds, which stay on the flat builder in buildings.js) gets Times Square's facade kit
// (src/world/buildings: buildLot, Frame/edgeFrame, buildUpper, ground.street, extras.roof) on each edge of its OSM
// outline, stood on its floor datum (heights.js floorDatum: the footpath at the building's highest street front).
//
// What each edge gets (from streetdata.js fronts, merged along straight runs of the outline):
//   street / mall / setback / path  'street': the style's upper floors over shopfronts, lobbies or garages whose units
//                                   step down the footpath (unitFrame); a Queensland street awning (S.verandah) where
//                                   the facade stands on the footpath (walkW > 0)
//   party                           a blank party wall with flashing where it stands above its neighbour
//   none (yards, lanes)             service walls (small windows, doors, vents) when the ground there is near the
//                                   datum; else service windows over a plain plinth wall down to the ground
// Buildings that should not have shops (schools, churches, civic, walk-up flats off the main roads, the Grammar
// School) get 'plain' fronts instead: the style's windows from a raised ground floor 0.9 m over the footpath, on a
// plinth, with an entrance porch on the main front.
// Roofs: the outline at the roof deck (earcut, holes kept) with the kit's roof furniture (plant, vents, bulkheads,
// dishes) on the largest rectangle that fits in its oriented bounding box; a hipped iron roof behind the parapet for
// low heritage buildings tagged hipped/gabled.
//
// Exports (used by buildings.js, which plans, batches per LOD cell, and adds collision):
//   pickStyle(b, floors, district, h) -> archetype key (BNE_STYLES / 'bne_bgs'; map style families, the research
//                                         overrides' landmark tags);  bneStyle(key) -> S
//   pickGround(b, floors, district, fronts) -> 'retail' | 'lobby' | 'garage' | 'plain'
//   KIT_CAP = { masonry, glass }: floors modelled by the kit; taller buildings continue as a tower shaft (towers.js)
//   makeFacadeBuilder(G, L, SD, kit) -> { build(entry, B), stats }   one building into Batch B
//   capPoly(B, key, ring, holes, y, up, flo?) / hipRoof(B, key, ring, y, rise, flo?)   raw polygon geometry into a Batch
//   setFloors(B, fn, value)   run fn (which fills B) and tag every vertex it added with aRfFloor = value (vec3 + 0)
//   floorsResolve(G, kit)     kit.resolve that gives wall materials their { floors: true } variant + aRfFloor
import earcut from 'earcut';
import { buildLot, edgeFrame, Frame, STYLES, BNE_STYLES, GROUND_H, FLOOR_H, PARAPET } from '../buildings/index.js';
import { buildUpper, buildBlank } from '../buildings/facade.js';
import { makeExtras } from '../buildings/extras.js';
import { lightPattern } from '../buildings/windows.js';
import { footprintOBB } from '../backdrop/footprint.js';

// Floors (ground included) the kit models; above that a building continues as a backdrop-shader shaft. Curtain walls
// cost 2-4 triangles a pane against about 46 for a punched window, so glass is modelled higher.
export const KIT_CAP = { masonry: 10, glass: 14 };
const KERB = 0.15;

// The Grammar School's own look for its buildings the hero kit (landmarks/heroes.js) does not model: per the
// research dossier (docs/brisbane/landmarks/bgs.md) the campus is dark red-brown face brick with cream render
// dressings (Collegiate Gothic), not sandstone: tall narrow windows close together between buttress-like pilasters,
// deep reveals, a stepped parapet. (b.colour / b.trim from the overrides tint it per building.)
const BNE_EXTRA = {
  bne_bgs: { ...STYLES.bne_sandstone,
    walls: ['brick_red|0x705048', 'brick_red|0x785850', 'brick_red|0x684840'], trims: ['stucco|0xe8e0d0', 'stucco|0xe0d8c8'],
    base: ['brick_red|0x584038', 'stone_granite|0x6c6056'], bay: [2.3, 2.7], winW: [0.85, 1.0], winH: 2.75, sill: 0.8, rev: 0.36, spRec: 0.1, pilaster: 0.24,
    cornice: 'stepped', corniceMats: ['stucco|0xe8e0d0'], frames: ['wood_dark', 'metal_painted_black'], divX: 1, rail: 0.7, lintel: 0.34, litP: 0.26, verandah: false },
};
export const bneStyle = (key) => BNE_EXTRA[key] || STYLES[key] || STYLES.bne_render;

// Archetype from the map's material family, district and height (h(k): the building's own hash in [0, 1)).
export function pickStyle(b, floors, district, h) {
  // (a school building the dossier says is glass, concrete or render keeps that family's archetype)
  if (b.landmark === 'bgs' && !/^(glass|concrete|render)$/.test(b.style)) return 'bne_bgs';
  if (b.landmark === 'roma_station') return 'bne_brick_heritage';
  if (b.landmark === 'city_hall' || b.landmark === 'parliament' || b.landmark === 'st_stephens') return 'bne_sandstone';
  const cbd = district === 'cbd' || district === 'roma';
  switch (b.style) {
    case 'glass': return h(1) < 0.55 ? 'bne_curtain' : 'bne_curtain_grey';
    case 'stone': return 'bne_sandstone';
    case 'brick': return floors >= 5 ? 'bne_facebrick' : (cbd ? h(1) < 0.7 : h(1) < 0.35) ? 'bne_brick_heritage' : 'bne_facebrick';
    case 'concrete': return floors >= 4 ? (h(1) < 0.55 ? 'bne_concrete70' : 'bne_concrete_band') : h(1) < 0.5 ? 'bne_concrete_band' : 'bne_render';
    default:
      // the CBD's low older stock is a mix of Helidon sandstone and render; inter-war deco render everywhere
      if (cbd && floors <= 5 && h(1) < 0.24) return 'bne_sandstone';
      if (floors >= 9) return h(2) < 0.5 ? 'bne_concrete70' : 'bne_curtain_grey';
      return floors <= 4 && h(1) < 0.3 ? 'bne_render_deco' : 'bne_render';
  }
}

// What the ground floor holds. 'plain': no shops (see the header).
const MAJOR = /^(primary|secondary|tertiary|trunk)/;
export function pickGround(b, floors, district, fronts, SD) {
  const t = b.type, cls = b.cls, shop = b.shop || /^(cafe|restaurant|pub|bar|fast_food|bank|pharmacy|ice_cream|convenience|supermarket)$/.test(b.amenity);
  if (b.landmark === 'bgs' || b.landmark === 'city_hall' || b.landmark === 'parliament' || b.landmark === 'st_stephens') return 'plain';
  if (/^(school|university|college|kindergarten|church|temple|hospital|government|parliament|museum|civic|public|police|courthouse)$/.test(t) || cls === 'civic') return 'plain';
  if (cls === 'parking' || t === 'parking' || t === 'garages') return 'garage';
  if (shop || t === 'retail' || (t === 'commercial' && floors <= 4)) return 'retail';
  const onMajor = fronts.some((f) => f.ri >= 0 && MAJOR.test(SD.roads[f.ri]?.cls || '')), mall = fronts.some((f) => f.kind === 'mall');
  if (t === 'office' || t === 'hotel' || t === 'commercial' || t === 'tower') return 'lobby';
  // (Roma Street's blocks are city blocks too: their fronts open on the street like the CBD's)
  const city = district === 'cbd' || district === 'roma';
  if (t === 'apartments' || t === 'residential' || cls === 'apartments') return onMajor || mall || city ? 'lobby' : 'plain';
  if (city || mall) return floors <= 4 ? 'retail' : 'lobby';
  return onMajor ? (floors <= 3 ? 'retail' : 'lobby') : 'plain';
}

// Invented shop names, Brisbane-flavoured (no real businesses). Words from the kit's THEMES pick the interior.
const NAMES = ['TERRACE NEWS', 'WICKHAM CAFE', 'PETRIE BAKERY', 'GREGORY PHARMACY', 'SPRING HILL BOOKS', 'RIVER CITY NOODLES', 'JACARANDA FLOWERS',
  'MORETON DELI', 'SOUTHERN CROSS TRAVEL', 'VERANDAH REALTY', 'GOLDEN WATTLE CAFE', 'MANGO TREE BAR', 'CORNER BARBER', 'BOTTLEBRUSH LIQUOR',
  'SUNSHINE TAILOR', 'CITY OPTICAL', 'TROPICAL PIZZA', 'SANDSTONE CAFE', 'TUFF ST COPY', 'FIG TREE TEA', 'BARRAMBIN BOOKS', 'KANGAROO PT NAILS',
  'STOREY BRIDGE DINER', 'CORNER POCKET BILLIARDS', 'MAROON MARKET', 'GUM LEAF FLOWERS', 'CROWS NEST KEYS', 'BRUNSWICK SHOE REPAIR', 'HILLTOP GYM', 'SHEAF RECORDS',
  'ROMA ST CHEMIST', 'QUEENSLANDER HOMEWARES', 'BLUE GUM SUSHI', 'TOWN HALL NEWSAGENCY', 'MULGARA THREADS', 'PANDANUS JUICE BAR', 'TRAMLINE ESPRESSO',
  'ARCADE JEWELLERS', 'SUBTROPIC SURF', 'ELIZABETH ST DUMPLINGS', 'PALM GROVE PHONES', 'RAINBOW LORIKEET TOYS', 'BUNYA PINE BOOKS', 'WATTLEBIRD BAKEHOUSE',
  'RIVER FERRY TRAVEL', 'GREY ST TAILORS', 'BOOMERANG SOUVENIRS', 'POINCIANA THAI', 'ANZAC SQ BARBER', 'NORTH QUAY PAWNBROKERS', 'BRIDGE ST PHARMACY',
  'TURBOT ST FRAMING', 'LOWER HOUSE CAFE', 'REDBANK FISH & CHIPS', 'CORAL SEA OPTOMETRY', 'MANGROVE GELATO', 'THE MEAT PIE CO', 'SANDGATE STATIONERS'];
const nameOf = (id, k) => NAMES[(Math.imul(id ^ 0x5bd1e995, 2654435761) >>> 7 + (k % 3)) % NAMES.length];

// ---- raw polygon geometry into a Batch buffer (the kit's Frame only does quads) ----------------------------------
export function capPoly(B, key, ring, holes, y, up = true) {
  const flat = [], hs = [];
  for (const p of ring) flat.push(p[0], p[1]);
  for (const h of holes || []) { if (h.length < 3) continue; hs.push(flat.length / 2); for (const p of h) flat.push(p[0], p[1]); }
  const idx = earcut(flat, hs), b = B.buf(key), i0 = b.n, ny = up ? 1 : -1;
  for (let k = 0; k < flat.length; k += 2) { b.pos.push(flat[k], y, flat[k + 1]); b.nor.push(0, ny, 0); b.uv.push(0, 0); }
  b.n += flat.length / 2;
  for (let k = 0; k < idx.length; k += 3) {
    const A = idx[k], C = idx[k + 1], D = idx[k + 2];
    // earcut keeps the ring's winding: face up (counter-clockwise seen from +y, i.e. cross < 0 in x/z) or down
    const cr = (flat[C * 2] - flat[A * 2]) * (flat[D * 2 + 1] - flat[A * 2 + 1]) - (flat[C * 2 + 1] - flat[A * 2 + 1]) * (flat[D * 2] - flat[A * 2]);
    if ((cr < 0) === up) b.idx.push(i0 + A, i0 + C, i0 + D); else b.idx.push(i0 + A, i0 + D, i0 + C);
  }
  return idx.length / 3;
}
// Hipped roof: every edge slopes up to one apex over the centroid (good for the near-convex footprints it is used on).
export function hipRoof(B, key, ring, y, rise) {
  const n = ring.length; let cx = 0, cz = 0, s = 0;
  for (const p of ring) { cx += p[0] / n; cz += p[1] / n; }
  for (let k = 0; k < n; k++) { const p = ring[k], q = ring[(k + 1) % n]; s += p[0] * q[1] - q[0] * p[1]; }
  const b = B.buf(key), ap = [cx, y + rise, cz];
  for (let k = 0; k < n; k++) {
    const a = ring[k], c = ring[(k + 1) % n], A = s > 0 ? a : c, C = s > 0 ? c : a;
    const p0 = [C[0], y, C[1]], p1 = [A[0], y, A[1]];
    const ux = p1[0] - p0[0], uz = p1[2] - p0[2], vx = ap[0] - p0[0], vy = ap[1] - p0[1], vz = ap[2] - p0[2];
    const nx = -uz * vy, ny = uz * vx - ux * vz, nz = ux * vy, l = Math.hypot(nx, ny, nz) || 1, i = b.n;
    for (const p of [p0, p1, ap]) { b.pos.push(p[0], p[1], p[2]); b.nor.push(nx / l, ny / l, nz / l); b.uv.push(0, 0); }
    b.idx.push(i, i + 1, i + 2); b.n += 3;
  }
}

// Tag the vertices fn adds to B with aRfFloor (the materials' { floors: true } variant reads it: rain streaks under
// the window ledges follow this building's floors, not Times Square's grid from y = 0).
export function setFloors(B, fn, v) {
  const before = new Map(); for (const [k, b] of B.map) before.set(k, b.n);
  const out = fn();
  for (const [k, b] of B.map) {
    const a = b.aRfFloor || (b.aRfFloor = []);
    while (a.length < (before.get(k) || 0) * 4) a.push(0, 0, 0, 0);   // (vertices nobody tagged: the shader's fallback)
    while (a.length < b.n * 4) a.push(v[0], v[1], v[2], 0);
  }
  return out;
}
// Wall materials (the ones whose shader draws ledge streaks) resolve to their floors variant and carry aRfFloor.
const FLOOR_MATS = /^(brick|stone|stucco|concrete|terracotta|cast_iron)/;
export function floorsResolve(G, kit) {
  const base = kit.resolve;
  return (key) => {
    const r = base(key);
    if (!r || key[0] === '@') return r;
    const [name, color] = key.split('|');
    if (!FLOOR_MATS.test(name)) return r;
    return { ...r, material: G.mats.get(name, color ? { color: Number(color), floors: true } : { floors: true }), attrs: [...(r.attrs || []), 'aRfFloor'] };
  };
}

// Merge a ring's edges into faces along straight runs. ring: [[x, z]...] in any winding; fr(k): the streetdata front
// of edge k (ring[k] -> ring[k+1]). Returns faces left-to-right seen from outside (each: a, b = left and right end),
// with the edge indices they cover.
const CLASS = { street: 'street', mall: 'street', setback: 'set', path: 'set', none: 'none', party: 'party' };
export function ringFaces(ring, fr) {
  const n = ring.length; let s = 0;
  for (let k = 0; k < n; k++) { const p = ring[k], q = ring[(k + 1) % n]; s += p[0] * q[1] - q[0] * p[1]; }
  // edges in left-to-right order: as given for a negative ring, reversed for a positive one (batch.js ringSign)
  const E = [];
  for (let j = 0; j < n; j++) {
    const k = s < 0 ? j : n - 1 - j, p = ring[k], q = ring[(k + 1) % n];
    const a = s < 0 ? p : q, b = s < 0 ? q : p, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.05) continue;
    const f = fr(k);
    E.push({ a, b, len, k: [k], f: f ? [f] : [], cls: CLASS[f?.kind] || 'none', dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len });
  }
  if (E.length < 3) return [];
  const turn = (e1, e2) => Math.atan2(e1.dx * e2.dz - e1.dz * e2.dx, e1.dx * e2.dx + e1.dz * e2.dz);
  // start at the sharpest corner, so no straight run is cut in two by the ring's seam
  let st = 0, best = -1; for (let j = 0; j < E.length; j++) { const t = Math.abs(turn(E[(j + E.length - 1) % E.length], E[j])); if (t > best) { best = t; st = j; } }
  const R = E.slice(st).concat(E.slice(0, st)), out = [];
  for (const e of R) {
    const c = out[out.length - 1];
    if (c) {
      const t = Math.abs(turn(c, e)), same = c.cls === e.cls || e.len < 1.6 || c.len < 1.6;
      // straight enough: every merged vertex stays within 0.3 m of the merged face's chord
      if (t < 0.17 && same) {
        const ax = c.a[0], az = c.a[1], bx = e.b[0], bz = e.b[1], L = Math.hypot(bx - ax, bz - az) || 1;
        const off = (p) => Math.abs((p[0] - ax) * (bz - az) - (p[1] - az) * (bx - ax)) / L;
        if (off(c.b) < 0.3 && (c.mid || []).every((p) => off(p) < 0.3)) {
          (c.mid || (c.mid = [])).push(c.b);
          const cl = (c.len >= e.len ? c.cls : e.cls); c.lens = c.lens || { [c.cls]: c.len }; c.lens[e.cls] = (c.lens[e.cls] || 0) + e.len;
          c.cls = Object.entries(c.lens).sort((x, y) => y[1] - x[1])[0][0] || cl;
          c.b = e.b; c.len = L; c.k.push(...e.k); c.f.push(...e.f); c.dx = (bx - ax) / L; c.dz = (bz - az) / L;
          continue;
        }
      }
    }
    out.push({ ...e, k: [...e.k], f: [...e.f] });
  }
  // the last face may continue straight into the first
  if (out.length > 3) {
    const c = out[out.length - 1], e = out[0];
    if (Math.abs(turn(c, e)) < 0.17 && (c.cls === e.cls || c.len < 1.6 || e.len < 1.6)) {
      const ax = c.a[0], az = c.a[1], bx = e.b[0], bz = e.b[1], L = Math.hypot(bx - ax, bz - az) || 1;
      const off = (p) => Math.abs((p[0] - ax) * (bz - az) - (p[1] - az) * (bx - ax)) / L;
      if ([c.b, ...(c.mid || []), ...(e.mid || [])].every((p) => off(p) < 0.3)) {
        e.mid = [...(c.mid || []), c.b, ...(e.mid || [])]; e.cls = c.len > e.len ? c.cls : e.cls; e.a = c.a; e.len = L; e.k = [...c.k, ...e.k]; e.f = [...c.f, ...e.f]; e.dx = (bx - ax) / L; e.dz = (bz - az) / L;
        out.pop();
      }
    }
  }
  // the turn at each face's left end (from the face before it; the same number is the turn at that face's right end).
  // Faces run left to right seen from outside, outward normal (-dz, dx): a convex corner turns negative (-pi/2 square)
  for (let j = 0; j < out.length; j++) { const p = out[(j + out.length - 1) % out.length], c = out[j], t = turn(p, c); c.turnL = t; p.turnR = t; }
  return out;
}

// A yard or lane wall, cheaply: one wall quad from the ground to the parapet, window cards laid on it (the card shader
// draws the room behind, so no reveal is needed) with a sill, on the building's floors (shift: the kit grid's offset,
// for plain lots whose floors start 0.9 m up). About 6 triangles a window against the kit's 40-odd: these faces are
// half of all faces and seen across back yards.
function backFace(ctx, F, lot, shift, gl, S) {
  const { r, P } = ctx, L = F.len, top = lot.height + shift, yR = top - PARAPET, wall = P.sideWall;
  F.faceD(wall, 0, 0, L, Math.min(gl - 0.4, 0), top);
  F.faceD(wall, -0.3, 0, L, yR, top, -1);
  F.box('concrete_dirty', 0, L, top, top + 0.08, -0.34, 0.0, 'b');
  // offices and towers: wider panes, nearly every bay; flats and houses: small windows, some bays blank
  const office = S.lit === 'runs', n = Math.floor((L - 0.6) / (office ? 3.0 : 3.4)); if (n < 1) return;
  const bw = (L - 0.6) / n, ww = Math.min(office ? 1.8 : 1.3, bw - 0.9), wh = office ? 1.7 : 1.45, sill = office ? 0.9 : 1.0, pw = office ? 0.86 : 0.62;
  // floors: the ground floor too when the yard is at its level; then every upper floor
  const ys = []; if (shift === 0 && gl < 0.8) ys.push(Math.max(gl, -0.5) + 0.9);
  for (let f = 0; f < lot.floors - 1; f++) ys.push(shift + GROUND_H + f * FLOOR_H + sill);
  const pat = lightPattern(r, ys.length, n, S.lit === 'runs' ? 'single' : S.lit || 'single', (S.litP || 0.3) * 0.8);
  ys.forEach((sy, f) => {
    if (sy + wh > yR - 0.2) return;
    for (let b = 0; b < n; b++) {
      if (!r.chance(pw)) continue;
      const c = 0.3 + (b + 0.5) * bw, u0 = c - ww / 2, u1 = c + ww / 2, st = pat[f][b];
      F.card(u0, u1, sy, sy + wh, 0.025, st.c1, [ww, wh, st.blind, st.seed], [1, st.curtain, sill, 0.5]);
      F.faceD('concrete_dirty', 0.09, u0 - 0.06, u1 + 0.06, sy - 0.08, sy, 1); F.faceY('concrete_dirty', sy, u0 - 0.06, u1 + 0.06, 0, 0.09, 1);
    }
  });
}

// ---- the builder ----------------------------------------------------------------------------------------------
export function makeFacadeBuilder(G, L, SD, kit) {
  const stats = { buildings: 0, faces: 0, street: 0, plain: 0, alley: 0, back: 0, party: 0, blank: 0, flipped: 0, roofs: 0, hips: 0, porches: 0 };
  const B_ = L.map.buildings;
  // building whose outline holds a point (party-wall neighbour heights)
  const grid = new Map(), GS = 32;
  B_.forEach((b, i) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of b.ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let gx = Math.floor(x0 / GS); gx <= Math.floor(x1 / GS); gx++) for (let gz = Math.floor(z0 / GS); gz <= Math.floor(z1 / GS); gz++) { const k = gx * 65536 + gz; (grid.get(k) || grid.set(k, []).get(k)).push(i); }
  });
  const inRing = (ring, x, z) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, zi] = ring[i], [xj, zj] = ring[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
  const topAt = (x, z, self) => { let t = -Infinity; for (const i of grid.get(Math.floor(x / GS) * 65536 + Math.floor(z / GS)) || []) if (i !== self && inRing(B_[i].ring, x, z)) t = Math.max(t, B_[i].top); return t; };
  const gY = (x, z) => SD.surfY(x, z);

  // e: the plan entry (buildings.js planBuildings): { bi, b, info, S, P, r, styleKey, gf, floors, height, oy, capped, hip, district }
  function build(e, B) {
    // lod 1 (no glazing bars, AC units, per-bay grime) on buildings of 6 floors and more: a third fewer triangles a
    // window, and from the footpath their windows are seen from metres below, where the bars do not read
    const { b, S, P, r } = e, lod = e.floors >= 6 ? 1 : 0;
    const plain = e.gf === 'plain';
    // plain fronts: the style's own windows from a ground floor raised 0.9 m on a plinth, so the kit's first upper
    // floor (local GROUND_H) is that floor and the lot has one floor more
    const oy = e.oy, lot = { id: 'bne' + b.id, seed: b.id % 99991, style: e.styleKey, floors: e.floors, height: e.height, groundFloor: plain ? 'office' : e.gf,
      sign: nameOf(b.id, 0), names: NAMES, neonP: e.district === 'cbd' ? 0.6 : 0.25, district: e.district, fronts: [] };
    const ctx = { G, B, r, lot, S, P, lod, atl: kit.atl, state: kit.state, ac: kit.state.ac, uniforms: kit.uniforms };
    const fr = SD.fronts.of(e.bi), byK = new Map(fr.map((f) => [f.k, f]));
    const faces = ringFaces(b.ring, (k) => byK.get(k));
    if (!faces.length) return false;
    stats.buildings++;
    const exposed = (f) => f.cls !== 'party';
    let main = faces.find((f) => f.f.some((q) => q.main)) || null;
    if (!main) main = faces.filter((f) => f.cls === 'street').sort((x, y) => y.len - x.len)[0] || faces.filter((f) => f.cls === 'set').sort((x, y) => y.len - x.len)[0] || null;
    // the Grammar School's halls stand in their grounds, every side seen across lawns: all their faces are full
    // sandstone facades (the style's tall windows, pilasters, cornice), the longest with the porch when none is on a street
    const allRound = e.styleKey === 'bne_bgs' && plain;
    if (!main && allRound) main = faces.filter((f) => f.cls !== 'party').sort((x, y) => y.len - x.len)[0] || null;
    const depthOf = Math.max(4, Math.min(20, (e.obb ? Math.min(e.obb.w, e.obb.d) : 12)));
    const kitFaces = [], own = [], units = [];
    // a free-standing building (no party wall) is the same material all round: its yard and lane walls take the
    // facade's wall, not the archetype's side-wall brick or render
    if (!faces.some((f) => f.cls === 'party') && !S.curtain) P.sideWall = P.wall;
    // a curtain wall's ground floor and plain bits are granite or aluminium, not more glass
    if (S.curtain && /^glass/.test(P.wall)) P.wall = /^(stone_granite|aluminium)/.test(P.base) ? P.base : 'stone_granite';
    // CBD and Valley streets: a footpath awning on every shopfront, whatever the archetype (the sandstone banks and the
    // Grammar School excepted); elsewhere the archetype decides
    const awn = (e.district === 'cbd' || e.district === 'roma') && e.styleKey !== 'bne_bgs' && e.styleKey !== 'bne_sandstone' ? true : undefined;
    faces.forEach((fc, j) => {
      const F = edgeFrame(B, fc.a[0], fc.a[1], fc.b[0], fc.b[1], depthOf, oy, 0);
      // (checked against streetdata's outward normal: a face built inside out would show its back)
      const fn = fc.f[0]; if (fn && F.nx * fn.nx + F.nz * fn.nz < 0.5) stats.flipped++;
      F.roadSpill = false;
      const prev = faces[(j + faces.length - 1) % faces.length], next = faces[(j + 1) % faces.length];
      // a run course or cornice may only wrap a convex corner near 90 degrees (left end: turn from the face before)
      const cornerOk = (t) => t < -1.05 && t > -2.1;
      const extL = exposed(prev) && cornerOk(fc.turnL), extR = exposed(next) && cornerOk(fc.turnR);
      const isMain = fc === main;
      const mid = (u, d) => [F.wx(u, d), F.wz(u, d)];
      let gLo = Infinity; for (const u of [0.3, fc.len / 2, fc.len - 0.3]) { const [x, z] = mid(u, 0.5); gLo = Math.min(gLo, gY(x, z)); }
      const key = String(j);
      stats.faces++;
      if (fc.len < 1.2 || (fc.cls === 'party' && fc.len < 2.5)) { kitFaces.push({ key, F, kind: 'edge', drop: Math.max(0, oy - gLo + 0.3) }); stats.blank++; return; }
      if (fc.cls === 'street' || fc.cls === 'set') {
        const sf = fc.f.filter((q) => q.kind === 'street' || q.kind === 'mall');
        // the awning only where the facade stands on the footpath
        F.walkW = sf.length && Math.min(...sf.map((q) => q.dist)) < 1.6 ? Math.max(2.2, Math.min(5, Math.min(...sf.map((q) => q.walkW || 3)))) : 0;
        if (plain) { own.push({ key, F, kind: 'plain', isMain, extL, extR, gLo }); stats.plain++; return; }
        stats.street++;
        kitFaces.push({ key, F, kind: 'street', isMain, extL, extR, depth: depthOf, drop: 0.45, verandah: awn,
          // each ground-floor unit at the footpath in front of it (stepping down the hill under one upper facade)
          // (up to 0.5 m over the datum: a unit's fascia may overlap the first floor's sill zone a little rather than be buried)
          unitFrame: (u0, u1, F0) => {
            const [x, z] = [F0.wx((u0 + u1) / 2, 0.7), F0.wz((u0 + u1) / 2, 0.7)], y = gY(x, z), o = Math.min(F0.oy + 0.5, y - KERB);
            units.push({ F: F0, u0, u1, oy: o });
            return F0.at(o, Math.max(0.02, Math.min(0.6, y - o)));
          } });
        return;
      }
      if (fc.cls === 'party') {
        const [x, z] = mid(fc.len / 2, 0.8), nt = topAt(x, z, e.bi), nh = Number.isFinite(nt) ? Math.max(0, nt - oy) : 0;
        kitFaces.push({ key, F, kind: 'party', nh, drop: Math.max(0, oy - gLo + 0.3) }); stats.party++;
        return;
      }
      if (allRound && fc.len >= 4) { own.push({ key, F, kind: 'plain', isMain, extL, extR, gLo }); stats.plain++; return; }
      // yards and lanes: the kit's service wall when the ground there is near the datum, else our own (windows over a plinth)
      if (!plain && Math.abs(gLo - oy) < 0.7 && fc.len >= 3) { kitFaces.push({ key, F, kind: 'alley', drop: Math.max(0, oy - gLo + 0.3) }); stats.alley++; }
      else { own.push({ key, F, kind: 'back', extL, extR, gLo }); stats.back++; }
    });
    // roof: the outline at the deck, furniture on the rectangle that fits
    const yDeck = lot.height - PARAPET;
    let roof = false;
    if (!e.capped && !e.hip && e.obb && e.obb.w > 5 && e.obb.d > 5) {
      const R = e.obb, c = Math.cos(R.yaw), s = Math.sin(R.yaw), rx = c, rz = -s;
      // frame: u along the rectangle's w axis from its corner, d along (-rz, rx)
      const ox = R.x - rx * R.w / 2 - (-rz) * R.d / 2, oz = R.z - rz * R.w / 2 - rx * R.d / 2;
      const W = new Frame(B, ox, oz, rx, rz, -rz, rx, R.w, 0, oy);
      // shrink the rectangle about its centre until its corners lie inside the outline
      let k = 0.86, rect = null;
      for (; k > 0.3; k -= 0.08) {
        const u0 = R.w * (1 - k) / 2, u1 = R.w - u0, d0 = R.d * (1 - k) / 2, d1 = R.d - d0;
        if ([[u0, d0], [u1, d0], [u1, d1], [u0, d1]].every(([u, d]) => inRing(b.ring, W.wx(u, d), W.wz(u, d)))) { rect = { minX: u0 + 0.4, maxX: u1 - 0.4, minZ: d0 + 0.4, maxZ: d1 - 0.4 }; break; }
      }
      if (rect && rect.maxX - rect.minX > 3 && rect.maxZ - rect.minZ > 3) roof = { frame: W, rect, deck: false, billboard: e.district === 'cbd' && r.chance(0.12) ? undefined : false };
    }
    if (plain || own.length) {
      // our own faces need the kit's pieces with this lot's rng and parameters
      const raisedLot = { ...lot, floors: lot.floors + 1, height: lot.height - 0.9 + GROUND_H };
      for (const o of own) {
        const t0 = B.tris();
        // (plain: the kit's frame shifted so its GROUND_H is the raised floor; the plinth below is drawn in F)
        const F = o.F, Fu = o.kind === 'plain' ? F.at(oy + 0.9 - GROUND_H, 0) : F, lu = o.kind === 'plain' ? raisedLot : lot;
        if (o.kind === 'back') { backFace(ctx, F, plain ? raisedLot : lot, plain ? 0.9 - GROUND_H : 0, o.gLo - oy, S); stats.tris_back = (stats.tris_back || 0) + B.tris() - t0; continue; }
        const up = buildUpper(ctx, Fu, lu, S, P, { lod, extL: o.extL, extR: o.extR, isMain: o.isMain });
        if (o.kind === 'plain') {
          // the plinth: base course from below the ground to the raised floor, a porch on the main front
          const yl = o.gLo - oy - 0.4, top = 0.9;
          F.box(P.base, 0, F.len, yl, top, 0, 0.07, 'k');
          F.box(P.trim, -0.05, F.len + 0.05, top - 0.12, top, 0.07, 0.14, 'k');
          if (o.isMain && F.len > 8) {
            const c = F.len / 2, w = Math.min(3.2, F.len * 0.3), D = 1.6, yt = 0.9 + 3.0;
            F.box(P.trim, c - w / 2, c + w / 2, yl, yt, 0.07, D, 'k');                  // porch block
            F.faceD('wood_dark', D + 0.005, c - 0.7, c + 0.7, o.gLo - oy + 0.15, yt - 0.7);   // door
            F.box(P.base, c - w / 2 - 0.4, c + w / 2 + 0.4, yl, o.gLo - oy + 0.15, D, D + 1.0, 'k');   // step
            F.box(P.trim, c - w / 2 - 0.1, c + w / 2 + 0.1, yt, yt + 0.25, 0.0, D + 0.12, 'k');   // cornice of the porch
            stats.porches++;
          }
          // the wall between the porch-less plinth top and the first windows is the kit's (from GROUND_H of the shifted frame)
        }
        extrasOf(o.kind === 'plain' ? { ...ctx, lot: raisedLot } : ctx).streetFace(Fu, { lod, isMain: o.isMain, extL: o.extL, extR: o.extR, kind: 'street' }, up);
        stats['tris_' + o.kind] = (stats['tris_' + o.kind] || 0) + B.tris() - t0;
      }
    }
    { const t0 = B.tris(); buildLot(kit, B, lot, kitFaces, { r, S, P, lod, roof: plain ? false : roof }); stats.tris_lot = (stats.tris_lot || 0) + B.tris() - t0; }
    if (plain && roof) {
      const frames = {}, kinds = {}; for (const f of [...kitFaces, ...own]) { frames[f.key] = f.F; kinds[f.key] = f.kind === 'plain' ? 'street' : f.kind; }
      extrasOf(ctx).roof(frames, kinds, roof);
    }
    if (roof) stats.roofs++;
    // where the street falls away under a unit, the kit fills the storey between its fascia and the upper floors with
    // plain wall: give that mezzanine windows (cards on the wall, the card shader draws the room behind)
    for (const U of units) {
      const d = U.F.oy - U.oy, w = U.u1 - U.u0; if (d < 2.4 || w < 3) continue;
      const n = Math.max(1, Math.floor((w - 0.6) / 2.6)), bw = (w - 0.6) / n, ww = Math.min(1.6, bw - 0.7);
      const pat = lightPattern(r, Math.floor((d - 0.6) / 3.2) + 1, n, 'runs', 0.3);
      for (let y = 4.05 + 0.75 - d, f = 0; y + 1.7 < GROUND_H - 0.5; y += 3.2, f++) for (let b = 0; b < n; b++) {
        const c = U.u0 + 0.3 + (b + 0.5) * bw, st = pat[f]?.[b] || pat[0][0];
        U.F.card(c - ww / 2, c + ww / 2, y, y + 1.7, 0.025, st.c1, [ww, 1.7, st.blind, st.seed], [2, 0, 1, -1]);
        U.F.faceD(P.trim, 0.08, c - ww / 2 - 0.06, c + ww / 2 + 0.06, y - 0.08, y, 1); U.F.faceY(P.trim, y, c - ww / 2 - 0.06, c + ww / 2 + 0.06, 0, 0.08, 1);
        stats.mezz = (stats.mezz || 0) + 1;
      }
    }
    // the deck over the whole outline (the kit's furniture stands on it), a hipped iron roof behind low heritage parapets
    capPoly(B, e.capped ? 'concrete_dirty' : 'roof_tar', b.ring, b.holes, oy + yDeck + 0.005, true);
    if (e.hip) { hipRoof(B, e.hipKey, b.ring, oy + yDeck + 0.2, e.hipRise); stats.hips++; }
    return true;
  }
  const extrasCache = new WeakMap();
  function extrasOf(ctx) { let x = extrasCache.get(ctx); if (!x) extrasCache.set(ctx, (x = makeExtras(ctx))); return x; }
  return { build, stats };
}
