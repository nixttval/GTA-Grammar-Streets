// Hero landmarks: hand-placed procedural models of the buildings a Brisbane player would recognise, built from the
// research dossiers (docs/brisbane/landmarks/{bgs,cbd}.md: storeys, roof forms, materials, colours; every height and
// hex there is an estimate unless the dossier marks it sourced). Pure data: buildHeroes(L) -> { sites, ids }, where
// each site is { key, name, ids: Set(osm ids it replaces), M (geom.js meshSet: per material key triangles) }.
// The game draws the sites (./index.js); tools/unreal/export-meshes.mjs writes them as SM_Landmark_* meshes.
// The generic builders (buildings.js) skip the ids in `ids` (their collision walls stay: the outline is the same).
//
// Material keys are G.mats names with an optional tint: 'brick_red|0x73544b'. Colours are snapped to a 4-bit
// palette per channel (snap()) so nearby heroes share materials.
import { meshSet, obbFrame, frame, rectCells, centroid, area2, inRing, earClip } from './geom.js';
import { SHRINE } from './ids.js';

const norm2 = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
const snap = (hex) => { const v = parseInt(String(hex).replace('#', ''), 16), q = (c) => Math.min(255, Math.round(c / 8) * 8); return '0x' + ((q((v >> 16) & 255) << 16) | (q((v >> 8) & 255) << 8) | q(v & 255)).toString(16).padStart(6, '0'); };
export const KEYS = {
  brick: (hex) => 'brick_red|' + snap(hex), stone: (hex) => 'stone_limestone|' + snap(hex), render: (hex) => 'stucco|' + snap(hex),
  slate: (hex) => 'stone_granite|' + snap(hex), tile: (hex) => 'terracotta|' + snap(hex), iron: (hex) => 'metal_painted_red|' + snap(hex),
  copper: (hex) => 'metal_painted_green|' + snap(hex), timber: (hex) => 'wood_painted|' + snap(hex), glass: 'glass_window', dark: 'glass_dark', castIron: 'cast_iron',
  granite: (hex) => 'stone_granite|' + snap(hex), concrete: 'concrete_panel',
  // [L62] rough (plaster-like, arm.g ~0.92) key for dark saturated pitched roofs: brick/terracotta are ~0.5 rough so the sun's GGX glint (neutral F0 4%) washes a dark red slope pale
  matte: (hex) => 'stucco|' + snap(hex),
  // [L65] rough painted sheet (metal_dark: rough 0.9*arm.g, metal 0.85, tinted by the override colour) for dark saturated pitched roofs that the sun's GGX glint washed pale. roofM = painted-metal roofs (export slot Roof_Metal via ^metal_dark).
  // roofT = tile/slate roofs: same material but blue-channel LSB forced odd (1/255, invisible) so tools/unreal/export-meshes.mjs keeps them in Roof_Tile.
  roofM: (hex) => 'metal_dark|' + snap(hex),
  roofT: (hex) => 'metal_dark|0x' + (parseInt(snap(hex), 16) | 1).toString(16).padStart(6, '0'),
};
const roofKey = (mat, hex) => (mat === 'slate' ? KEYS.slate(hex) : mat === 'tile' ? KEYS.tile(hex) : mat === 'copper' ? KEYS.copper(hex) : KEYS.iron(hex));

// ---- shared pieces -----------------------------------------------------------------------------------------------
const edgesOf = (ring) => {
  const s = Math.sign(area2(ring)), out = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.3) continue;
    out.push({ a, b, l, t: [dx / l, dz / l], n: [s * dz / l, -s * dx / l] });
  }
  return out;
};
// a projecting band (string course, cornice) round a ring: front face d proud, top and underside
function band(M, key, ring, y, h, d) {
  for (const e of edgesOf(ring)) {
    const o = (p, k) => [p[0] + e.n[0] * k, p[1] + e.n[1] * k], A = o(e.a, d), B = o(e.b, d), a = o(e.a, 0), b = o(e.b, 0);
    // (extended along the edge by d at each end so the corners close)
    const ex = (p, s) => [p[0] + e.t[0] * s, p[1] + e.t[1] * s], A2 = ex(A, -d), B2 = ex(B, d);
    M.quad(key, [A2[0], y, A2[1]], [B2[0], y, B2[1]], [B2[0], y + h, B2[1]], [A2[0], y + h, A2[1]], [e.n[0], 0, e.n[1]]);
    M.quad(key, [a[0], y + h, a[1]], [b[0], y + h, b[1]], [B2[0], y + h, B2[1]], [A2[0], y + h, A2[1]], [0, 1, 0]);
    M.quad(key, [a[0], y, a[1]], [b[0], y, b[1]], [B2[0], y, B2[1]], [A2[0], y, A2[1]], [0, -1, 0]);
  }
}
// thin glazing bars (flat quads proud of the glass): nv vertical + nh horizontal, in the rectangular part of a window of width w, height h at base point P (t, n 2D)
function glBars(M, key, P, t, n, w, h, nv, nh, off = 0.075, bw = 0.05, hRect = h) {
  const nm = [n[0], 0, n[1]], at = (u, y) => [P[0] + t[0] * u + n[0] * off, P[1] + y, P[2] + t[1] * u + n[1] * off];
  for (let i = 0; i < nv; i++) { const u = nv === 1 ? 0 : (i / (nv - 1) - 0.5) * w * 0.66; M.quad(key, at(u - bw / 2, 0.02), at(u + bw / 2, 0.02), at(u + bw / 2, h - 0.02), at(u - bw / 2, h - 0.02), nm); }
  for (let j = 1; j <= nh; j++) { const y = hRect * j / (nh + 1); M.quad(key, at(-w / 2, y - bw / 2), at(w / 2, y - bw / 2), at(w / 2, y + bw / 2), at(-w / 2, y + bw / 2), nm); }
}
// windows along every edge of a ring, per storey: { kind, w, h, sill, bay, fh, y0, storeys, surround (key), glass (key), skip(e) }
function windows(M, ring, o) {
  for (const e of edgesOf(ring)) {
    if (e.l < (o.minEdge ?? 2.6) || (o.skip && o.skip(e))) continue;
    const nb = Math.max(1, Math.floor(e.l / o.bay)), pitch = e.l / nb;
    for (let f = 0; f < o.storeys; f++) {
      const y = o.y0 + f * o.fh + o.sill, h = f === 0 && o.h0 ? o.h0 : o.h;
      if (o.yMax && y + h > o.yMax(e, f)) continue;
      for (let q = 0; q < nb; q++) {
        if (o.pattern && !o.pattern(q, nb, f)) continue;
        const s = (q + 0.5) * pitch, P = [e.a[0] + e.t[0] * s, y, e.a[1] + e.t[1] * s];
        if (o.pair) {
          if (o.hood && o.surround) M.arch(o.surround, [P[0], y - 0.1, P[2]], e.t, e.n, o.w * 2.24 + 0.4, h + 0.45, o.kind, 0.03);   // one cream hood over both lancets
          for (const sg of [-1, 1]) { const Q = [P[0] + e.t[0] * sg * o.w * 0.62, y, P[2] + e.t[1] * sg * o.w * 0.62]; if (o.surround && !o.hood) M.arch(o.surround, Q, e.t, e.n, o.w + 0.26, h + 0.16, o.kind, 0.025); M.arch(o.glass, Q, e.t, e.n, o.w, h, o.kind, 0.05); }
        } else {
          if (o.surround) M.arch(o.surround, [P[0], y - 0.08, P[2]], e.t, e.n, o.w + 0.3, h + 0.24, o.kind, 0.025);
          M.arch(o.glass, P, e.t, e.n, o.w, h, o.kind, 0.05);
          if (o.bars) glBars(M, o.bars, P, e.t, e.n, o.w, h, 1, 1, 0.075, 0.05, o.kind === 'round' ? h - o.w / 2 : h);
        }
      }
    }
  }
}
// buttresses at the ring's convex corners (and every `every` metres along edges longer than 2 * every)
function buttresses(M, key, capKey, ring, y0, y1, o = {}) {
  const s = Math.sign(area2(ring)), w = o.w ?? 0.55, d = o.d ?? 0.7;
  const one = (P, t, n) => {
    const F = frame(P, t), yMid = y0 + (y1 - y0) * 0.55;
    // (local u along the wall, v outward: frame's v is (-t.z, t.x); flip to the outward side)
    const vs = (F.v[0] * n[0] + F.v[1] * n[1]) > 0 ? 1 : -1;
    M.box(key, F, -w / 2, w / 2, vs > 0 ? 0 : -d, vs > 0 ? d : 0, y0, yMid);
    M.box(key, F, -w / 2, w / 2, vs > 0 ? 0 : -d * 0.6, vs > 0 ? d * 0.6 : 0, yMid, y1);
    if (capKey) {
      M.box(capKey, F, -w / 2 - 0.04, w / 2 + 0.04, vs > 0 ? 0 : -d * 0.6 - 0.05, vs > 0 ? d * 0.6 + 0.05 : 0, y1, y1 + 0.18);
      M.box(capKey, F, -w / 2 - 0.04, w / 2 + 0.04, vs > 0 ? d * 0.6 - 0.02 : -d - 0.05, vs > 0 ? d + 0.05 : -d * 0.6 + 0.02, yMid, yMid + 0.16);   // the weathering of the lower step
    }
  };
  const E = edgesOf(ring);
  for (let i = 0; i < E.length; i++) {
    const e = E[i], nx = E[(i + 1) % E.length], turn = (e.t[0] * nx.t[1] - e.t[1] * nx.t[0]) * s;
    if (turn > 0.3) {   // convex corner at e.b
      one([e.b[0] - e.t[0] * w * 0.6, e.b[1] - e.t[1] * w * 0.6], e.t, e.n);
      one([nx.a[0] + nx.t[0] * w * 0.6, nx.a[1] + nx.t[1] * w * 0.6], nx.t, nx.n);
    }
    if (o.every && e.l > o.every * 2) { const k = Math.floor(e.l / o.every); for (let q = 1; q < k; q++) one([e.a[0] + e.t[0] * e.l * q / k, e.a[1] + e.t[1] * e.l * q / k], e.t, e.n); }
  }
}
// gable-end triangles (both faces) and their parapet copings
function gableEnds(M, wallKey, copeKey, tris, F, alongU) {
  for (const [a, b, c] of tris) {
    const n = alongU ? [F.u[0], 0, F.u[1]] : [F.v[0], 0, F.v[1]];
    M.tri(wallKey, a, b, c, n); M.tri(wallKey, a, b, c, [-n[0], 0, -n[2]]);
    if (copeKey) for (const [p, q] of [[a, c], [b, c]]) {
      const lift = 0.28, w = 0.22, P = (pt, s, dy) => [pt[0] + n[0] * s, pt[1] + dy, pt[2] + n[2] * s];
      M.quad(copeKey, P(p, -w, lift), P(q, -w, lift), P(q, w, lift), P(p, w, lift), [0, 1, 0]);
      M.quad(copeKey, P(p, w, -0.2), P(q, w, -0.2), P(q, w, lift), P(p, w, lift), n);
      M.quad(copeKey, P(p, -w, -0.2), P(q, -w, -0.2), P(q, -w, lift), P(p, -w, lift), [-n[0], 0, -n[2]]);
    }
  }
}
// rectangles of a plan that touch each other along a side
const touches = (r, o, side, tol = 0.6) => {
  const ov = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0) > 1;
  if (side === 'u0') return Math.abs(r[0] - o[1]) < tol && ov(r[2], r[3], o[2], o[3]);
  if (side === 'u1') return Math.abs(r[1] - o[0]) < tol && ov(r[2], r[3], o[2], o[3]);
  if (side === 'v0') return Math.abs(r[2] - o[3]) < tol && ov(r[0], r[1], o[0], o[1]);
  return Math.abs(r[3] - o[2]) < tol && ov(r[0], r[1], o[0], o[1]);
};
// a roofscape on a rectilinear plan: one roof per rectangle, ridges along the run that links neighbours (a wing
// between two blocks runs between them; a bay off a range turns its gable outward)
function roofscape(M, F, rects, o) {
  for (const r of rects) {
    const others = rects.filter((q) => q !== r), lu = r[1] - r[0], lv = r[3] - r[2];
    const tu = ['u0', 'u1'].filter((s) => others.some((q) => touches(r, q, s))).length, tv = ['v0', 'v1'].filter((s) => others.some((q) => touches(r, q, s))).length;
    let alongU = tu > tv ? true : tv > tu ? false : lu >= lv;
    if (o.ridgeAlong) alongU = o.ridgeAlong(r, alongU);
    const span = alongU ? lv : lu, ye = o.eave(r), rise = Math.min(span / 2 * Math.tan((o.pitch ?? 50) * Math.PI / 180), o.maxRise ? o.maxRise(r) : 99), yr = ye + rise;
    // a frame whose u runs along the ridge
    const Fr = alongU ? F : frame(F.c, [F.v[0], F.v[1]]);
    const [u0, u1, v0, v1] = alongU ? r : [r[2], r[3], -r[1], -r[0]];
    const form = o.form ? o.form(r) : 'gable';
    if (form === 'hip') M.hip(o.roofKey, Fr, u0, u1, v0, v1, ye, yr, o.ov ?? 0.35);
    else if (form === 'mansard') M.mansard(o.roofKey, o.topKey || o.roofKey, Fr, u0, u1, v0, v1, ye, ye + (o.mansardH ?? 4.5), ye + (o.mansardH ?? 4.5) + 1.4, o.mansardD ?? 1.4);
    else if (form === 'gambrel') {
      // two pitches a side: steep to a knuckle a quarter in, then low to the ridge
      const P = (u, v, y) => { const q = Fr.w(u, v); return [q[0], y, q[1]]; }, vm = (v0 + v1) / 2, k = (v1 - v0) / 4, yk = ye + rise * 0.7, ov = o.ov ?? 0.35;
      for (const [va, vb, vc] of [[v0 - ov, v0 + k, vm], [v1 + ov, v1 - k, vm]]) {
        const up = (s) => [-Fr.v[0] * s, 1, -Fr.v[1] * s], sg = va < vm ? 1 : -1;
        M.quad(o.roofKey, P(u0 - ov, va, ye - 0.3), P(u1 + ov, va, ye - 0.3), P(u1 + ov, vb, yk), P(u0 - ov, vb, yk), up(sg));
        M.quad(o.roofKey, P(u0 - ov, vb, yk), P(u1 + ov, vb, yk), P(u1 + ov, vc, yr), P(u0 - ov, vc, yr), up(sg));
      }
      for (const u of [u0, u1]) { const pts = [P(u, v0, ye), P(u, v0 + k, yk), P(u, vm, yr), P(u, v1 - k, yk), P(u, v1, ye)]; const n = [Fr.u[0] * (u === u0 ? -1 : 1), 0, Fr.u[1] * (u === u0 ? -1 : 1)]; M.fan(o.gableKey || o.wallKey, pts, n); M.fan(o.gableKey || o.wallKey, pts, [-n[0], 0, -n[2]]); }
    } else {
      const tris = M.gable(o.roofKey, Fr, u0, u1, v0, v1, ye, yr, o.ov ?? 0.3);
      if (o.bandKey) {   // the fish-scale slate's lighter courses: strips along the slope, every other 0.9 m
        const ov = o.ov ?? 0.3, vm = (v0 + v1) / 2, drop = (yr - ye) * ov / ((v1 - v0) / 2), P = (u, v, y) => { const q = Fr.w(u, v); return [q[0], y, q[1]]; };
        const len = Math.hypot(vm - (v0 - ov), yr - (ye - drop)), nb = Math.floor(len / 1.8);
        for (const sd of [-1, 1]) for (let k = 0; k < nb; k++) {
          const ta = (k * 1.8 + 0.9) / len, tb = (k * 1.8 + 1.5) / len, vA = (sd < 0 ? v0 - ov : v1 + ov), L = (t) => [vA + (vm - vA) * t, ye - drop + (yr - ye + drop) * t];
          const a = L(ta), b = L(tb), lift = 0.03;
          M.quad(o.bandKey, P(u0 - ov, a[0], a[1] + lift), P(u1 + ov, a[0], a[1] + lift), P(u1 + ov, b[0], b[1] + lift), P(u0 - ov, b[0], b[1] + lift), [Fr.v[0] * sd * 0.7, 0.7, Fr.v[1] * sd * 0.7]);
        }
      }
      gableEnds(M, o.gableKey || o.wallKey, o.copeKey, tris, Fr, true);
      // a rose (round window) high in each gable end that faces out of the plan
      if ((typeof o.rose === 'function' ? o.rose(r) : o.rose) && span >= 7) for (const [a, b, c] of tris) {
        const ctr = [(a[0] + b[0]) / 2, a[1] + (c[1] - a[1]) * 0.42, (a[2] + b[2]) / 2], end = Math.hypot(ctr[0] - Fr.w(u0, 0)[0], ctr[2] - Fr.w(u0, 0)[1]) < Math.hypot(ctr[0] - Fr.w(u1, 0)[0], ctr[2] - Fr.w(u1, 0)[1]) ? -1 : 1;
        const n = [Fr.u[0] * end, Fr.u[1] * end], t = [-n[1], n[0]], rr = Math.min(1.1, span * 0.09);
        if (!inRing(o.ring, ctr[0] + n[0] * 1.5, ctr[2] + n[1] * 1.5)) { M.arch(o.copeKey || o.wallKey, [ctr[0], ctr[1] - rr - 0.15, ctr[2]], t, n, rr * 2 + 0.3, rr * 2 + 0.3, 'round', 0.03); M.arch(KEYS.glass, [ctr[0], ctr[1] - rr, ctr[2]], t, n, rr * 2, rr * 2, 'round', 0.06); }
      }
    }
    if (o.onRoof) o.onRoof(r, Fr, u0, u1, v0, v1, ye, yr);
  }
}
// verandah along one edge of a ring: posts, a skillion roof from the wall, an optional upper floor
function verandah(M, e, s0, s1, y0, y1, depth, o) {
  const P = (s, d, y) => [e.a[0] + e.t[0] * s + e.n[0] * d, y, e.a[1] + e.t[1] * s + e.n[1] * d];
  const n3 = [e.n[0], 0, e.n[1]], up = [e.n[0] * 0.25, 1, e.n[1] * 0.25];
  M.quad(o.roofKey, P(s0, -0.1, y1 + 0.6), P(s1, -0.1, y1 + 0.6), P(s1, depth + 0.3, y1), P(s0, depth + 0.3, y1), up);
  M.quad(o.roofKey, P(s0, -0.1, y1 + 0.58), P(s1, -0.1, y1 + 0.58), P(s1, depth + 0.3, y1 - 0.02), P(s0, depth + 0.3, y1 - 0.02), [0, -1, 0]);
  const n = Math.max(2, Math.round((s1 - s0) / (o.postEvery ?? 3)) + 1);
  for (let i = 0; i < n; i++) { const s = s0 + 0.2 + (s1 - s0 - 0.4) * i / (n - 1), F = frame([e.a[0] + e.t[0] * s + e.n[0] * depth, e.a[1] + e.t[1] * s + e.n[1] * depth], e.t); for (const dv of o.paired ? [-0.18, 0.18] : [0]) M.box(o.postKey, F, -0.07 + dv, 0.07 + dv, -0.07, 0.07, y0, y1, { top: false }); }
  if (o.floorY) { M.quad(o.floorKey || o.postKey, P(s0, 0, o.floorY), P(s1, 0, o.floorY), P(s1, depth + 0.1, o.floorY), P(s0, depth + 0.1, o.floorY), [0, 1, 0]); M.quad(o.floorKey || o.postKey, P(s0, depth + 0.1, o.floorY - 0.3), P(s1, depth + 0.1, o.floorY - 0.3), P(s1, depth + 0.1, o.floorY), P(s0, depth + 0.1, o.floorY), n3); }
  if (o.railKey) for (const yy of o.floorY ? [y0 + 1.0, o.floorY + 1.0] : [y0 + 1.0]) M.quad(o.railKey, P(s0, depth, yy - 0.06), P(s1, depth, yy - 0.06), P(s1, depth, yy), P(s0, depth, yy), n3);
}

// a building on its OSM outline: walls (and plinth), bands, windows, buttresses, roofscape. cfg: { wall, trim, plinth,
// roof (key), eaveH (m over b.y0) or eave(r), storeys, win {...}, buttress, rose, pitch, maxRise, form }
function block(M, b, cfg) {
  const ring = b.ring, y0 = b.y0, base = b.base, F = cfg.F || obbFrame(ring);
  const eaveH = cfg.eaveH, ye = y0 + eaveH;
  M.wallRing(cfg.plinth || cfg.wall, ring, base, y0 + 0.6);
  M.wallRing(cfg.wall, ring, y0 + 0.6, cfg.eaveAt ? y0 : ye);
  if (cfg.trim) { band(M, cfg.trim, ring, y0 + 0.5, 0.18, 0.06); band(M, cfg.trim, ring, ye - 0.32, 0.32, 0.12); for (let f = 1; f < cfg.storeys; f++) band(M, cfg.trim, ring, y0 + f * (eaveH / cfg.storeys) + 0.05, 0.16, 0.06); }
  if (cfg.win) windows(M, ring, { y0, fh: eaveH / cfg.storeys, storeys: cfg.storeys, glass: KEYS.glass, surround: cfg.trim, ...cfg.win });
  if (cfg.buttress) buttresses(M, cfg.wall, cfg.trim, ring, base, ye - 1.2, cfg.buttress);
  const rects = cfg.rects || rectCells(ring, F, 0.8, 2);
  roofscape(M, F, rects, { roofKey: cfg.roof, wallKey: cfg.wall, copeKey: cfg.cope, eave: cfg.eave || (() => ye), maxRise: cfg.maxRise, pitch: cfg.pitch, form: cfg.form, rose: cfg.rose, bandKey: cfg.bandKey, ring, ridgeAlong: cfg.ridgeAlong, onRoof: cfg.onRoof, mansardH: cfg.mansardH, mansardD: cfg.mansardD, topKey: cfg.topKey });
  return { F, rects, ye };
}

// ---- Brisbane Grammar School ------------------------------------------------------------------------------------
// Heritage core per the dossier: red-brown face brick with cream render dressings, steep pinkish fish-scale slate
// gables; no tower: the vertical accents are the Great Hall gables, the Administration Building's pyramidal fleche,
// and the War Memorial Library's octagonal slate roof. Main front faces College Road (south). The palette is kept to a
// dozen material keys on purpose (the site is one mesh per key): brick (Main), brick2 (Library, School House, Griffith),
// cream render, stone (porch, Library dressings), slate + slate band, tile, grey iron, cast iron, copper.
const BRICK = () => KEYS.brick('#7e4c3e'), BRICK2 = () => KEYS.brick('#a4503a'), CREAM = () => KEYS.render('#ecdfc0'), STONE = () => KEYS.stone('#cdbf98');
const SLATE = () => KEYS.slate('#c3b6b2'), SLATE_BAND = () => KEYS.slate('#a29692'), TILE = () => KEYS.roofT('#904a3a'), IRON = () => KEYS.iron('#808888');
// a gabled entry portico on a wall edge e at distance s along it: plinth, returns, a front wall with a dark arched opening
// (o.kind) under a stone surround, optional pilasters with rustication grooves, voussoirs and dentils, a cornice and a gable
// cap. o: { W, D, ph, gy, aw, ah, kind, rise, wall, stone, roof, groove, pw, dent, vouss, cope }
function portico(M, e, s, o) {
  const c = [e.a[0] + e.t[0] * s - e.n[0] * 0.05, e.a[1] + e.t[1] * s - e.n[1] * 0.05], F = frame(c, e.t), vs = (F.v[0] * e.n[0] + F.v[1] * e.n[1]) > 0 ? 1 : -1;
  const v = (a, b) => (vs > 0 ? [a, b] : [-b, -a]), W = o.W / 2, D = o.D, gy = o.gy, ph = gy + o.ph, at = (u, d, y) => { const q = F.w(u, vs * d); return [q[0], y, q[1]]; };
  const dk = KEYS.dark, n2 = [e.n[0], e.n[1]];
  M.box(o.stone, F, -W - 0.12, W + 0.12, ...v(0, D + 0.12), gy - 0.8, gy + 0.2);
  M.box(o.wall, F, -W, W, ...v(D - 0.5, D), gy + 0.2, ph);
  for (const sg of [-1, 1]) M.box(o.wall, F, sg > 0 ? W - 0.45 : -W, sg > 0 ? W : -W + 0.45, ...v(0, D - 0.5), gy + 0.2, ph);
  M.box(o.stone, F, -W - 0.25, W + 0.25, ...v(0, D + 0.25), ph, ph + 0.25);
  const sy = gy + 0.2, fw = o.aw + 0.7;
  M.arch(o.stone, at(0, D + 0.03, sy), e.t, n2, fw, o.ah + 0.45, o.kind, 0);
  M.arch(dk, at(0, D + 0.06, sy), e.t, n2, o.aw, o.ah, o.kind, 0);
  if (o.pw) for (const sg of [-1, 1]) {
    const u0 = sg > 0 ? W - o.pw : -W, u1 = sg > 0 ? W : -W + o.pw;
    M.box(o.wall, F, u0, u1, ...v(D, D + 0.12), gy + 0.2, ph);
    for (let y = gy + 0.55; y < ph - 0.2; y += 0.7) M.quad(o.groove, at(u0, D + 0.125, y), at(u1, D + 0.125, y), at(u1, D + 0.125, y + 0.07), at(u0, D + 0.125, y + 0.07), [n2[0], 0, n2[1]]);
  }
  if (o.vouss) {
    const hw = fw / 2, ys = sy + o.ah + 0.45 - hw;
    for (let i = 0; i < o.vouss; i++) { const a = (i + 0.5) / o.vouss * Math.PI, p = at(Math.cos(a) * (o.aw / 2 + 0.3), D + 0.1, ys + Math.sin(a) * (o.aw / 2 + 0.3) - 0.2); M.box(o.stone, frame([p[0], p[2]], e.t), -0.17, 0.17, ...v(-0.07, 0.09), p[1], p[1] + 0.4); }
  }
  if (o.dent) for (let u = -W + 0.15; u < W - 0.1; u += 0.3) M.box(o.stone, F, u - 0.07, u + 0.07, ...v(D, D + 0.15), ph - 0.2, ph, { top: false });
  const Fg = frame(F.w(0, vs * D / 2), n2);
  const tris = M.gable(o.roof, Fg, -D / 2 - 0.05, D / 2 + 0.25, -W - 0.1, W + 0.1, ph + 0.25, ph + 0.25 + o.rise, 0.1);
  gableEnds(M, o.wall, o.cope || o.stone, [tris[1]], Fg, true);
}
// a one-storey canted bay window on a wall: wall-keyed box, glazed front, cream sill, small hipped roof
function bayWin(M, e, s, o) {
  const c = [e.a[0] + e.t[0] * s, e.a[1] + e.t[1] * s], F = frame(c, e.t), vs = (F.v[0] * e.n[0] + F.v[1] * e.n[1]) > 0 ? 1 : -1, v = (a, b) => (vs > 0 ? [a, b] : [-b, -a]);
  const W = o.W / 2, P = o.P, y = o.y, n2 = [e.n[0], e.n[1]], q = F.w(0, vs * (P + 0.02));
  M.box(o.wall, F, -W, W, ...v(-0.1, P), y, y + o.h);
  M.box(o.trim, F, -W - 0.1, W + 0.1, ...v(0, P + 0.12), y - 0.3, y + 0.1);
  M.box(o.trim, F, -W - 0.1, W + 0.1, ...v(0, P + 0.1), y + o.h - 0.15, y + o.h);
  M.arch(KEYS.glass, [q[0], y + 0.5, q[1]], e.t, n2, o.W - 0.6, o.h - 1.1, 'flat', 0);
  for (const f of [-0.33, 0.33]) { const m = F.w(f * o.W, vs * (P + 0.04)); M.quad(KEYS.dark, [m[0] - e.t[0] * 0.03, y + 0.5, m[1] - e.t[1] * 0.03], [m[0] + e.t[0] * 0.03, y + 0.5, m[1] + e.t[1] * 0.03], [m[0] + e.t[0] * 0.03, y + o.h - 0.6, m[1] + e.t[1] * 0.03], [m[0] - e.t[0] * 0.03, y + o.h - 0.6, m[1] - e.t[1] * 0.03], [n2[0], 0, n2[1]]); }
  M.hip(o.roof, F, -W, W, ...v(-0.1, P), y + o.h, y + o.h + 0.95, 0.22);
}
// a cocos palm (trunk and 10 quad fronds) and a Lone Pine (stacked cones)
function palm(M, T, x, z, h, seed) {
  const g = T(x, z); M.cylinder('bark', x, z, 0.27, 0.17, g - 0.2, g + h, 7, true);
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * 6.2832 + seed, c = [Math.cos(a), Math.sin(a)], tg = [-c[1], c[0]], P = (r, w, y) => [x + c[0] * r + tg[0] * w, g + h + y, z + c[1] * r + tg[1] * w], L = 3.4 + (i % 3) * 0.4;
    for (const sg of [1, -1]) M.quad('leaves|0x3a6128', P(0, 0, 0.2), P(L * 0.5, -0.6, 0.9), P(L, 0, -1.2), P(L * 0.5, 0.6, 0.9), [0, sg, 0]);
  }
}
function pine(M, T, x, z, h) {
  const g = T(x, z); M.cylinder('bark', x, z, 0.35, 0.16, g - 0.2, g + h, 6, true);
  for (let k = 0; k < 5; k++) { const r0 = 2.6 * (1 - k / 6) + 0.5, y0 = g + h * 0.3 + k * h * 0.14; M.cylinder('leaves|0x14261a', x, z, r0, r0 * 0.35, y0, y0 + h * 0.17, 8, true); }
}
function bgs(L, byId) {
  const M = meshSet(), ids = new Set();
  const brick = BRICK(), trim = CREAM(), slate = SLATE();
  const get = (id) => byId.get(id) || [];
  // Main Building (Cowlishaw 1879-81): wings eaves ~8.5 m, ridges ~13; end and hall blocks cross them; hall ridge ~16.5
  for (const b of get(64142489)) {
    ids.add(b.id);
    const F = obbFrame(b.ring), ctr = centroid(b.ring), cl = F.l(ctr[0], ctr[1]);
    const rects = rectCells(b.ring, F, 0.8, 2), hall = rects.find((r) => cl[0] > r[0] && cl[0] < r[1] && r[3] - r[2] > 20) || null;
    // the OSM porch notch (7.4 m wide, 3.3 m proud of the hall bay) is modelled by the porch itself: the hall front stays straight
    const inHallU = (p) => { const l = F.l(p[0], p[1]); return hall && l[0] > hall[0] - 0.5 && l[0] < hall[1] + 0.5; };
    const ringS = hall ? b.ring.filter((p) => !(inHallU(p) && F.l(p[0], p[1])[1] > hall[3] + 1)) : b.ring, plan = hall ? rects.filter((r) => !(r[2] >= hall[3] - 0.5 && r[0] > hall[0] - 0.5 && r[1] < hall[1] + 0.5)) : rects;
    const onHallFront = (e) => { const l = F.l((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2); return hall && l[1] > hall[3] - 0.6 && l[0] > hall[0] - 0.5 && l[0] < hall[1] + 0.5; };
    block(M, { ...b, ring: ringS }, { F, rects: plan, wall: brick, trim, plinth: trim, roof: slate, bandKey: SLATE_BAND(), cope: trim, eaveH: 8.5, storeys: 2, pitch: 52, rose: (r) => r !== hall,
      maxRise: (r) => (r === hall ? 8 : r[3] - r[2] > 20 ? 5.5 : 4.5),
      win: { kind: 'pointed', w: 0.95, h: 2.4, h0: 2.6, sill: 1.0, bay: 3.7, pair: true, hood: true, skip: onHallFront }, buttress: { w: 0.6, d: 0.75, every: 9 } });
    const south = (e) => e.n[0] * F.v[0] + e.n[1] * F.v[1];
    const E = edgesOf(b.ring), oam = STONE(), dark = KEYS.dark;
    // the Great Hall's gable ends: one tall traceried lancet of stained glass under a cream hood (the south one is
    // half hidden by the porch); the OSM hall bay is the rectangle 'hall'
    if (hall) for (const sd of [1, -1]) {
      const pc = F.w((hall[0] + hall[1]) / 2, sd > 0 ? hall[3] : hall[2]), t = [F.u[0], F.u[1]], n = [F.v[0] * sd, F.v[1] * sd], y = b.y0 + 5.2;
      M.arch(trim, [pc[0], y - 0.1, pc[1]], t, n, 4.1, 9.4, 'pointed', 0.05); M.arch(dark, [pc[0], y, pc[1]], t, n, 3.2, 9.0, 'pointed', 0.1);
      for (const sg of [-0.8, 0.8]) M.box(trim, frame([pc[0] + t[0] * sg + n[0] * 0.11, pc[1] + t[1] * sg + n[1] * 0.11], t), -0.04, 0.04, -0.03, 0.03, y + 0.2, y + 6.4);   // the mullions
    }
    // the carriage porch (Oamaru stone): a loggia with three arched openings under a balustrade and a pedimented
    // centre with a roundel, pinnacled corners and arched returns; it fills the notch in the plan (7.4 m wide, the
    // front edge furthest south) and stands 3.3 m out from the hall bay
    const porch = E.filter((e) => south(e) > 0.9 && e.l > 5 && e.l < 10).map((e) => ({ e, d: Math.abs(F.l((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2)[0]) })).sort((a, c) => a.d - c.d)[0]?.e;
    if (porch) {
      const m = [(porch.a[0] + porch.b[0]) / 2 - porch.n[0] * 3.3, (porch.a[1] + porch.b[1]) / 2 - porch.n[1] * 3.3], Fp = frame(m, porch.t), vs = (Fp.v[0] * porch.n[0] + Fp.v[1] * porch.n[1]) > 0 ? 1 : -1;
      const yb = b.y0, v = (a, c) => (vs > 0 ? [a, c] : [-c, -a]), W = Math.min(3.7, porch.l / 2), D = 3.3, pn = [porch.n[0], porch.n[1]], at = (u, d, y) => [m[0] + porch.t[0] * u + pn[0] * d, y, m[1] + porch.t[1] * u + pn[1] * d];
      M.box(oam, Fp, -W - 0.15, W + 0.15, ...v(0, D + 0.15), yb - 1, yb + 0.35);   // plinth
      M.box(oam, Fp, -W, W, ...v(D - 0.7, D), yb + 0.3, yb + 4.7);                   // the front wall, arches drawn on it
      for (const sg of [-1, 1]) M.box(oam, Fp, sg > 0 ? W - 0.7 : -W, sg > 0 ? W : -W + 0.7, ...v(0, D), yb + 0.3, yb + 4.7);   // side walls (the returns)
      M.box(oam, Fp, -W, W, ...v(0, D), yb + 4.7, yb + 4.95);
      M.box(oam, Fp, -W - 0.25, W + 0.25, ...v(0, D + 0.25), yb + 4.95, yb + 5.2);   // the cornice
      M.box(oam, Fp, -W, W, ...v(D - 0.3, D), yb + 5.2, yb + 6.0);                    // the balustrade parapet
      const pn3 = [pn[0], 0, pn[1]];
      for (const [u, w, h] of [[0, 2.6, 3.5], [-2.55, 1.1, 2.6], [2.55, 1.1, 2.6]]) M.arch(dark, at(u, D + 0.03, yb + 0.3), porch.t, pn, w, h, 'round', 0.0);
      for (const sg of [-1, 1]) M.arch(dark, at(sg * (W + 0.03), D / 2, yb + 0.3), pn, [porch.t[0] * sg, porch.t[1] * sg], 1.7, 3.0, 'round', 0.0);   // arched entries E and W
      for (const u of [-2.9, -1.45, 1.45, 2.9]) M.arch(dark, at(u, D + 0.03, yb + 5.35), porch.t, pn, 0.38, 0.38, 'round', 0.0);   // pierced quatrefoils
      for (const sg of [-1, 1]) {   // corner pinnacles
        const p = at(sg * (W - 0.15), D - 0.15, 0), Fq = frame([p[0], p[2]], porch.t);
        M.box(oam, Fq, -0.2, 0.2, -0.2, 0.2, yb + 4.95, yb + 6.4); M.pyramid(oam, [Fq.w(-0.22, -0.22), Fq.w(0.22, -0.22), Fq.w(0.22, 0.22), Fq.w(-0.22, 0.22)], yb + 6.4, yb + 7.2);
      }
      const Fg = frame(Fp.w(0, vs * (D - 0.15)), [Fp.v[0] * vs, Fp.v[1] * vs]);   // the pedimented centre block over the middle arch
      const tris = M.gable(slate, Fg, -0.45, 0.45, -1.7, 1.7, yb + 6.0, yb + 7.2, 0.1);
      gableEnds(M, oam, oam, tris, Fg, true);
      const rc = at(0, D + 0.04, yb + 6.4); M.arch(dark, [rc[0], rc[1] - 0.25, rc[2]], porch.t, pn, 0.5, 0.5, 'round', 0.0);
    }
    // the arcade of the recessed stretches between the end bays and the hall bay (the end-bay fronts are solid
    // brick); timber verandahs only on the hall's north face
    const hu = hall ? [hall[0], hall[1]] : [0, 0];
    for (const e of E.filter((e2) => south(e2) > 0.9 && e2.l > 12)) verandah(M, e, 0.4, e.l - 0.4, b.y0, b.y0 + 3.6, 2.4, { roofKey: IRON(), postKey: KEYS.castIron, paired: true, postEvery: 3.2 });
    for (const e of E.filter((e2) => south(e2) < -0.9 && e2.l > 9 && hall && (() => { const u = F.l((e2.a[0] + e2.b[0]) / 2, (e2.a[1] + e2.b[1]) / 2)[0]; return u > hu[0] && u < hu[1]; })())) verandah(M, e, 0.4, e.l - 0.4, b.y0, b.y0 + 7.4, 2.6, { roofKey: IRON(), postKey: trim, floorY: b.y0 + 3.9, railKey: trim, postEvery: 2.8 });
    // the 1921 field gun (10.4 cm Feldkanone M.15) on its flagged plinth, on the lawn ~4 m out and west of the porch,
    // barrel to the north-east: two wheels, trail and barrel
    if (porch) {
      const wst = porch.t[0] < 0 ? porch.t : [-porch.t[0], -porch.t[1]], g = [porch.a[0] / 2 + porch.b[0] / 2 + porch.n[0] * 4.2 + wst[0] * 4.2, porch.a[1] / 2 + porch.b[1] / 2 + porch.n[1] * 4.2 + wst[1] * 4.2];
      const gy = L.terrainY(g[0], g[1]), Fg = frame(g, norm2([0.8, -0.6])), gun = IRON();
      for (const s of [-0.85, 0.85]) { const w = Fg.w(0, s); M.cylinder(gun, w[0], w[1], 0.65, 0.65, gy + 0.65 - 0.06, gy + 0.65 + 0.06, 10, true); }
      M.box(gun, Fg, -0.4, 2.6, -0.12, 0.12, gy + 0.6, gy + 0.85); M.box(gun, Fg, -3.4, -0.2, -0.25, 0.25, gy + 0.2, gy + 0.55); M.box(gun, Fg, -0.6, 0.6, -0.55, 0.55, gy + 0.7, gy + 1.4);
      { let hi = gy; for (const [u, v] of [[-3.6, -1.4], [-3.6, 1.4], [3, -1.4], [3, 1.4]]) { const q = Fg.w(u, v); hi = Math.max(hi, L.terrainY(q[0], q[1])); } M.box(STONE(), Fg, -3.6, 3.0, -1.4, 1.4, gy - 1.2, hi + 0.12); }
    }
  }
  // Administration Building (1912 Science Wing, G.D. Payne): parapeted gables, buttressed corners, pyramidal fleche
  // with weathervane above the ridge; 1928 memorial bellcote with a clock on the west gable; tiled roof (grey)
  for (const b of get(64142490)) {
    ids.add(b.id);
    block(M, b, { wall: brick, trim, plinth: trim, roof: slate, cope: trim, eaveH: 8, storeys: 2, pitch: 50, rose: true, maxRise: () => 5,
      win: { kind: 'pointed', w: 1.1, h: 2.6, sill: 1.0, bay: 3.2 }, buttress: { w: 0.55, d: 0.7 },
      onRoof: (r, Fr, u0, u1, v0, v1, ye, yr) => {
        if ((u1 - u0) * (v1 - v0) < 150) return;
        const c = Fr.w((u0 + u1) / 2, (v0 + v1) / 2), lead = KEYS.copper('#586060');
        M.box(lead, frame(c, Fr.u), -0.9, 0.9, -0.9, 0.9, yr - 1, yr + 1.4);
        M.pyramid(lead, [Fr.w((u0 + u1) / 2 - 1.1, (v0 + v1) / 2 - 1.1), Fr.w((u0 + u1) / 2 + 1.1, (v0 + v1) / 2 - 1.1), Fr.w((u0 + u1) / 2 + 1.1, (v0 + v1) / 2 + 1.1), Fr.w((u0 + u1) / 2 - 1.1, (v0 + v1) / 2 + 1.1)], yr + 1.4, b.y0 + 17);
        M.cylinder(KEYS.castIron, c[0], c[1], 0.03, 0.03, b.y0 + 17, b.y0 + 18.4, 4, false);
        // the bellcote and clock on the west gable end
        const west = Fr.u[0] < 0 ? u1 : u0, sg = Fr.u[0] < 0 ? 1 : -1, wc = Fr.w(west + sg * 0.1, (v0 + v1) / 2), Fw = frame(wc, Fr.v);
        M.box(trim, Fw, -0.9, 0.9, -0.5, 0.5, yr - 0.6, yr + 1.6); M.box(slate, Fw, -1.1, 1.1, -0.65, 0.65, yr + 1.6, yr + 1.85);
        M.arch(KEYS.dark, [wc[0] + Fr.u[0] * sg * 0.52, yr - 0.4, wc[1] + Fr.u[1] * sg * 0.52], Fr.v, [Fr.u[0] * sg, Fr.u[1] * sg], 0.9, 1.6, 'pointed', 0.0);
        M.cylinder(trim, wc[0] + Fr.u[0] * sg * 0.05, wc[1] + Fr.u[1] * sg * 0.05, 0.6, 0.6, ye - 2.2, ye - 2.15, 12, true);
      } });
  }
  // War Memorial Library (John Barr 1923-24): an orange-red English-bond brick octagon on a buff stone base, four tall
  // stepped buttresses (with thin pinnacles at every corner), a stone battlement, four flat-roofed cross gables
  // (clerestories) round a steep slate pyramid and a copper cap with a spike
  for (const b of get(480017436)) {
    ids.add(b.id);
    const F = obbFrame(b.ring), c = F.c, r = Math.min(F.hu, F.hv) * 1.02, yb = b.base, y0 = b.y0, lib = BRICK2(), sand = STONE();
    const oct = []; for (let i = 0; i < 8; i++) { const a = Math.atan2(F.u[1], F.u[0]) + (i + 0.5) / 8 * Math.PI * 2; oct.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]); }
    M.wallRing(sand, oct, yb, y0 + 0.6); M.wallRing(lib, oct, y0 + 0.6, y0 + 7.6);
    band(M, sand, oct, y0 + 7.6, 0.9, 0.1);
    // battlement: merlons on the band
    for (const e of edgesOf(oct)) for (let q = 0; q < 3; q++) { const s = (q + 0.5) * e.l / 3, Fm = frame([e.a[0] + e.t[0] * s + e.n[0] * 0.05, e.a[1] + e.t[1] * s + e.n[1] * 0.05], e.t); M.box(sand, Fm, -0.35, 0.35, -0.18, 0.18, y0 + 8.5, y0 + 9.1); }
    windows(M, oct, { y0, fh: 7, storeys: 1, glass: KEYS.glass, surround: sand, kind: 'pointed', w: 0.7, h: 3.2, sill: 3.0, bay: 1.6, pair: true, minEdge: 1.5 });
    buttresses(M, lib, sand, oct, yb, y0 + 7.4, { w: 0.5, d: 0.8 });
    for (const p of oct) { const d = [p[0] - c[0], p[1] - c[1]], l = Math.hypot(d[0], d[1]), q = [p[0] + d[0] / l * 0.5, p[1] + d[1] / l * 0.5]; M.cylinder(sand, q[0], q[1], 0.22, 0.0, y0 + 8.6, y0 + 11.0, 4, false, Math.PI / 4); }
    const roofR = oct.map((p) => [c[0] + (p[0] - c[0]) * 0.8, c[1] + (p[1] - c[1]) * 0.8]);
    M.pyramid(slate, roofR, y0 + 8.8, y0 + 18);
    // the cross gables: a brick clerestory box with a flat slate roof behind the parapet, a lancet on its face
    for (let i = 0; i < 8; i += 2) {
      const a = oct[i], bb = oct[(i + 1) % 8], m = [(a[0] + bb[0]) / 2, (a[1] + bb[1]) / 2], out = [m[0] - c[0], m[1] - c[1]], l = Math.hypot(out[0], out[1]), n = [out[0] / l, out[1] / l];
      const P = [m[0] - n[0] * 1.5, m[1] - n[1] * 1.5], Fd = frame(P, [-n[1], n[0]]);
      M.box(lib, Fd, -1.1, 1.1, -1.3, 1.3, y0 + 8.9, y0 + 11.6); M.box(slate, Fd, -1.2, 1.2, -1.4, 1.4, y0 + 11.6, y0 + 11.8);
      const fo = [P[0] + n[0] * 1.31, y0 + 8.95, P[1] + n[1] * 1.31]; M.arch(sand, fo, [-n[1], n[0]], n, 1.0, 2.2, 'pointed', 0.0); M.arch(KEYS.glass, [fo[0], fo[1] + 0.1, fo[2]], [-n[1], n[0]], n, 0.7, 1.9, 'pointed', 0.04);
    }
    M.cylinder(KEYS.copper('#586060'), c[0], c[1], 0.18, 0.02, y0 + 18, y0 + 20, 6, false);
  }
  // School House (1887, Richard Gailey): three storeys of painted brick, red terracotta tile roofs, gabled bays
  for (const b of get(62752010)) {
    ids.add(b.id);
    block(M, b, { wall: BRICK2(), trim, roof: TILE(), eaveH: 10.5, storeys: 3, pitch: 40, maxRise: () => 4.5,
      form: (r) => ((r[1] - r[0]) * (r[3] - r[2]) > 250 ? 'hip' : 'gable'), win: { kind: 'round', w: 1.0, h: 1.9, sill: 0.9, bay: 3.0 } });
    // QHR: two cream string courses a storey (sill and lintel), the south front's 1.5-storey entry portico (gable end over a
    // round arch) flanked by first-floor bay windows with small tiled roofs, and the small loggia at the east entry
    for (let f = 0; f < 3; f++) { band(M, trim, b.ring, b.y0 + f * 3.5 + 0.95, 0.2, 0.06); band(M, trim, b.ring, b.y0 + f * 3.5 + 2.85, 0.2, 0.06); }
    const Eb = edgesOf(b.ring), se = Eb.filter((e) => e.n[1] > 0.95 && e.l > 15).sort((p, q) => q.l - p.l)[0], ee = Eb.filter((e) => e.n[0] > 0.95 && e.l > 5 && e.l < 8)[0];
    if (se) {
      const m = se.l / 2, gy = L.terrainY(se.a[0] + se.t[0] * m, se.a[1] + se.t[1] * m);
      portico(M, se, m, { W: 4.6, D: 2.4, ph: 4.4, gy, aw: 2.2, ah: 2.9, kind: 'round', rise: 1.5, wall: trim, stone: trim, roof: TILE() });
      for (const sg of [-1, 1]) bayWin(M, se, m + sg * 5.7, { W: 2.4, P: 1.2, y: b.y0 + 3.7, h: 3.0, wall: BRICK2(), trim, roof: TILE() });
    }
    if (ee) {
      const m = ee.l / 2, c = [ee.a[0] + ee.t[0] * m, ee.a[1] + ee.t[1] * m], F = frame(c, ee.t), vs = (F.v[0] * ee.n[0] + F.v[1] * ee.n[1]) > 0 ? 1 : -1, v = (a, d) => (vs > 0 ? [a, d] : [-d, -a]), gy = L.terrainY(c[0] + ee.n[0] * 1.5, c[1] + ee.n[1] * 1.5);
      M.box(IRON(), F, -1.1, 1.1, ...v(0, 2.3), gy + 3.0, gy + 3.15); M.box(trim, F, -1.1, 1.1, ...v(0, 2.3), gy - 0.4, gy + 0.1);
      for (const sg of [-1, 1]) M.box(trim, F, sg * 1.0 - 0.07, sg * 1.0 + 0.07, ...v(2.15, 2.29), gy + 0.1, gy + 3.0, { top: false });
    }
  }
  // New Building (1916): brick, gambrel roof of red fibro slates, verandahs to the oval (north)
  for (const b of get(62753309)) {
    ids.add(b.id);
    const { F } = block(M, b, { wall: brick, trim, roof: TILE(), gableKey: trim, eaveH: 7, storeys: 2, form: () => 'gambrel', maxRise: () => 4,
      ridgeAlong: () => true, win: { kind: 'flat', w: 1.6, h: 2.0, sill: 0.9, bay: 3.2 } });
    for (const e of edgesOf(b.ring)) if (e.l > 12 && e.n[0] * F.v[0] + e.n[1] * F.v[1] < -0.8) verandah(M, e, 0.3, e.l - 0.3, b.base, b.y0 + 6.6, 2.4, { roofKey: IRON(), postKey: trim, floorY: b.y0 + 3.4, railKey: trim, paired: true });
    // QHR: cut into the escarpment (one storey above ground on the south, retained by a brick batter wall), entered from the
    // south over a timber bridge across the wall to the first floor, a gable end marking the entry on both sides; the south
    // verandah is the upper level only, with paired posts and a battened balustrade
    const Tn = L.terrainY, yF = b.y0 + 3.4, sE = edgesOf(b.ring).filter((e) => e.n[1] > 0.9 && e.l > 30)[0], timb = KEYS.timber('#e6d6a0');
    const gableEntry = (cp, n2, t2) => {
      const Fg = frame([cp[0] + n2[0] * 1.35, cp[1] + n2[1] * 1.35], n2), tris = M.gable(roofGable(), Fg, -1.35, 1.4, -1.6, 1.6, b.y0 + 6.8, b.y0 + 8.4, 0.1);
      gableEnds(M, timb, trim, [tris[1]], Fg, true);
      const tp = (u, y) => [cp[0] + n2[0] * 2.77 + t2[0] * u, y, cp[1] + n2[1] * 2.77 + t2[1] * u];
      M.arch(KEYS.dark, tp(0, b.y0 + 7.0), t2, n2, 0.5, 0.45, 'round', 0); for (const u of [-0.32, 0.32]) M.arch(KEYS.dark, tp(u, b.y0 + 7.35), t2, n2, 0.26, 0.4, 'round', 0);
      for (const sg of [-1, 1]) M.arch(trim, tp(sg * 1.1, b.y0 + 6.9), t2, n2, 0.4, 0.5, 'round', 0);   // the curved valances
    };
    const roofGable = () => TILE();
    if (sE) {
      const mid = sE.l / 2, cp = [sE.a[0] + sE.t[0] * mid, sE.a[1] + sE.t[1] * mid], nn = sE.n, tt = sE.t, Fm = frame(cp, tt), vs = (Fm.v[0] * nn[0] + Fm.v[1] * nn[1]) > 0 ? 1 : -1, v = (a, d) => (vs > 0 ? [a, d] : [-d, -a]);
      // the batter wall: brick face leaning out 1:8 from the first-floor line to the ground, cream coping
      const nS = Math.ceil(sE.l / 4);
      for (let k = 0; k < nS; k++) {
        const s0 = sE.l * k / nS, s1 = sE.l * (k + 1) / nS, P = (s, d, y) => [sE.a[0] + sE.t[0] * s + nn[0] * d, y, sE.a[1] + sE.t[1] * s + nn[1] * d];
        const g0 = Tn(P(s0, 0, 0)[0], P(s0, 0, 0)[2]), g1 = Tn(P(s1, 0, 0)[0], P(s1, 0, 0)[2]), yb0 = Math.min(g0 - 0.3, yF - 1.2), yb1 = Math.min(g1 - 0.3, yF - 1.2), yb = Math.min(yb0, yb1);
        M.quad(brick, P(s0, (yF - yb0) / 8, yb0), P(s1, (yF - yb1) / 8, yb1), P(s1, 0, yF), P(s0, 0, yF), [nn[0], 0.3, nn[1]]);
        M.box(trim, frame([(P(s0, 0, 0)[0] + P(s1, 0, 0)[0]) / 2 + nn[0] * 0.05, (P(s0, 0, 0)[2] + P(s1, 0, 0)[2]) / 2 + nn[1] * 0.05], tt), -(s1 - s0) / 2, (s1 - s0) / 2, -0.2, 0.2, yF, yF + 0.1);
      }
      const half = 1.75;
      verandah(M, sE, 0.3, mid - half, yF, b.y0 + 6.6, 2.4, { roofKey: IRON(), postKey: trim, floorY: yF, railKey: trim, paired: true });
      verandah(M, sE, mid + half, sE.l - 0.3, yF, b.y0 + 6.6, 2.4, { roofKey: IRON(), postKey: trim, floorY: yF, railKey: trim, paired: true });
      gableEntry(cp, nn, tt);
      // the bridge: 2.2 m of planked deck at first-floor level from the verandah to the plateau, paired posts and a battened balustrade
      const d0 = 2.4, d1 = 8.0, Pb = (u, d, y) => [cp[0] + tt[0] * u + nn[0] * d, y, cp[1] + tt[1] * u + nn[1] * d], Fb = frame([cp[0] + nn[0] * (d0 + d1) / 2, cp[1] + nn[1] * (d0 + d1) / 2], tt);
      M.box(KEYS.timber('#8a6a4a'), Fb, -1.1, 1.1, ...v(-(d1 - d0) / 2, (d1 - d0) / 2), yF - 0.16, yF);
      for (const d of [3.6, 5.2, 6.8]) for (const u of [-0.95, 0.95]) { const q = Pb(u, d, 0); M.box(KEYS.timber('#8a6a4a'), frame([q[0], q[2]], tt), -0.08, 0.08, -0.08, 0.08, Math.min(Tn(q[0], q[2]) - 0.3, yF - 0.8), yF - 0.16, { top: false }); }
      for (const sg of [-1, 1]) {
        for (let d = d0; d <= d1 + 0.01; d += 2.8) { const q = Pb(sg * 1.05, d, 0); M.box(trim, frame([q[0], q[2]], tt), -0.06, 0.06, -0.06, 0.06, yF, yF + 1.05, { top: true }); }
        M.quad(trim, Pb(sg * 1.05, d0, yF + 0.95), Pb(sg * 1.05, d1, yF + 0.95), Pb(sg * 1.05, d1, yF + 1.03), Pb(sg * 1.05, d0, yF + 1.03), [-tt[0] * sg, 0, -tt[1] * sg]);
        for (let d = d0 + 0.2; d < d1; d += 0.26) for (const f of [1, -1]) M.quad(trim, Pb(sg * 1.05, d - 0.02, yF + 0.1), Pb(sg * 1.05, d + 0.02, yF + 0.1), Pb(sg * 1.05, d + 0.02, yF + 0.95), Pb(sg * 1.05, d - 0.02, yF + 0.95), [tt[0] * sg * f, 0, tt[1] * sg * f]);
      }
    }
    const nE = edgesOf(b.ring).filter((e) => e.n[1] < -0.9 && e.l > 12);
    if (nE.length === 2) { const j = nE[0].b[0] === nE[1].a[0] && nE[0].b[1] === nE[1].a[1] ? nE[0].b : nE[0].a, nn = norm2([nE[0].n[0] + nE[1].n[0], nE[0].n[1] + nE[1].n[1]]); gableEntry(j, nn, [-nn[1], nn[0]]); }
  }
  // S.W. Griffith Building (1899): banded red brick, red corrugated-iron hipped roofs
  for (const b of get(62752069)) {
    ids.add(b.id);
    // QHR: banded red brick (sandstone and beige courses above and below the windows) on a deep blue-grey brick base,
    // red corrugated-iron hipped roof, and the south entry portico (rusticated brick pilasters, a sandstone arch with toothed
    // voussoirs, a brick gable end with a dentilled sandstone cornice) on the College Road front
    const blue = KEYS.brick('#5b6a73'), stoneG = STONE();
    block(M, b, { wall: BRICK2(), trim: stoneG, plinth: blue, roof: KEYS.roofM('#8e3b2e'), eaveH: 8, storeys: 2, pitch: 30, maxRise: () => 3.5, form: () => 'hip', win: { kind: 'flat', w: 1.1, h: 2.2, sill: 0.9, bay: 3.0 } });
    band(M, blue, b.ring, b.y0 + 0.6, 0.3, 0.04);
    for (const dy of [0.85, 3.1, 4.85, 7.1]) band(M, stoneG, b.ring, b.y0 + dy, 0.14, 0.05);
    const sf = edgesOf(b.ring).filter((e) => e.n[1] > 0.9 && e.l > 12 && e.l < 16 && e.a[0] < -505 && e.a[0] > -530)[0];
    if (sf) {
      const m = sf.l / 2, gy = L.terrainY(sf.a[0] + sf.t[0] * m + sf.n[0] * 1.3, sf.a[1] + sf.t[1] * m + sf.n[1] * 1.3);
      portico(M, sf, m, { W: 6.0, D: 2.6, ph: 4.7, gy, aw: 3.0, ah: 3.4, kind: 'round', rise: 1.25, wall: BRICK2(), stone: stoneG, roof: KEYS.roofM('#8e3b2e'), groove: BRICK(), pw: 1.3, dent: true, vouss: 9 });
    }
  }
  // the 1963 west addition and the heritage toilet block: brick under pitched roofs
  for (const b of get(64142488)) { ids.add(b.id); block(M, b, { wall: brick, roof: IRON(), eaveH: 7.6, storeys: 2, pitch: 15, maxRise: () => 1.4, form: () => 'hip', win: { kind: 'flat', w: 2.0, h: 1.3, sill: 1.1, bay: 2.8 } }); }   // 1963: plain brick, ribbon windows, low roof
  for (const b of get(62751996)) { ids.add(b.id); block(M, b, { wall: brick, roof: IRON(), eaveH: 5, storeys: 1, pitch: 30, maxRise: () => 2.5, form: () => 'hip', win: { kind: 'flat', w: 0.9, h: 0.6, sill: 3.4, bay: 2.4 } }); }
  // The Lilley Centre (2010, Wilson Architects): a dark zinc carapace four storeys over College Road and two to the campus, brick
  // datum walls west and south, a cast-glass 'barcode' and a 'Ned Kelly' slot on the south, vertical fins on the south-west
  // corner, a mirror-glass box with a low dark canopy at the north-east
  for (const b of get(62753308)) {
    ids.add(b.id);
    const Ty = L.terrainY, zinc = KEYS.iron('#4a5560'), roofK = KEYS.iron('#4a4f55'), dk = KEYS.dark, ring = b.ring, roofY = b.y0 + 13.2, E = edgesOf(ring), brk = BRICK();
    M.wallRing(zinc, ring, b.base, roofY + 0.45); M.cap(roofK, ring, roofY + 0.1, true);
    for (const e of E) {
      if (e.l < 2) continue;
      const P = (p, d, y) => [p[0] + e.n[0] * d, y, p[1] + e.n[1] * d], mid = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
      if (e.n[1] > 0.7 || e.n[0] < -0.7) M.quad(brk, P(e.a, 0.05, b.base), P(e.b, 0.05, b.base), P(e.b, 0.05, Ty(e.b[0], e.b[1]) + 3.2), P(e.a, 0.05, Ty(e.a[0], e.a[1]) + 3.2), [e.n[0], 0, e.n[1]]);
      if (e.n[0] > 0.3 && mid[0] > -396 && mid[1] > -372 && mid[1] < -354) {   // the mirror-glass box on the north-east chamfer
        const g0 = Ty(mid[0], mid[1]), g1 = g0 + 8;
        M.quad(KEYS.glass, P(e.a, 0.07, g0), P(e.b, 0.07, g0), P(e.b, 0.07, g1), P(e.a, 0.07, g1), [e.n[0], 0, e.n[1]]);
        for (const f of [0.33, 0.66]) { const q = [e.a[0] + (e.b[0] - e.a[0]) * f, e.a[1] + (e.b[1] - e.a[1]) * f]; M.box(dk, frame([q[0] + e.n[0] * 0.09, q[1] + e.n[1] * 0.09], e.t), -0.04, 0.04, -0.03, 0.03, g0, g1, { top: false }); }
        const cF = frame([mid[0] + e.n[0] * 2.3, mid[1] + e.n[1] * 2.3], e.t);
        M.box(dk, cF, -e.l / 2 - 1.2, e.l / 2 + 1.2, -2.3, 2.3, g0 + 4.4, g0 + 4.7);
        for (const u of [-e.l / 2 - 1, e.l / 2 + 1]) { const q = cF.w(u, 2.1); M.box(dk, frame(q, e.t), -0.08, 0.08, -0.08, 0.08, Ty(q[0], q[1]), g0 + 4.4, { top: false }); }
      }
      if (e.n[1] > 0.3 && e.n[0] < -0.2 && e.l > 5) for (let s = 0.6; s < e.l - 0.4; s += 1.2) {   // the south-west fins
        const q = [e.a[0] + e.t[0] * s + e.n[0] * 0.3, e.a[1] + e.t[1] * s + e.n[1] * 0.3], g = Ty(q[0], q[1]);
        M.box(dk, frame(q, e.t), -0.075, 0.075, -0.3, 0.3, g, g + 6.0);
      }
      if (e.n[1] > 0.9 && e.l > 25) {   // the south face: the cast-glass barcode and the slot window
        for (const f of [0.28, 0.45]) { const q0 = [e.a[0] + (e.b[0] - e.a[0]) * f, e.a[1] + (e.b[1] - e.a[1]) * f], q1 = [e.a[0] + (e.b[0] - e.a[0]) * (f + 0.14), e.a[1] + (e.b[1] - e.a[1]) * (f + 0.14)];
          M.quad(KEYS.glass, P(q0, 0.06, b.base + 4.5), P(q1, 0.06, b.base + 4.5), P(q1, 0.06, b.base + 13.5), P(q0, 0.06, b.base + 13.5), [e.n[0], 0, e.n[1]]);
          for (let k = 1; k < 5; k++) { const q = [q0[0] + (q1[0] - q0[0]) * k / 5, q0[1] + (q1[1] - q0[1]) * k / 5]; M.quad(dk, P(q, 0.08, b.base + 4.5), P([q[0] + e.t[0] * 0.05, q[1] + e.t[1] * 0.05], 0.08, b.base + 4.5), P([q[0] + e.t[0] * 0.05, q[1] + e.t[1] * 0.05], 0.08, b.base + 13.5), P(q, 0.08, b.base + 13.5), [e.n[0], 0, e.n[1]]); } }
        const q = [e.a[0] + e.t[0] * e.l * 0.78, e.a[1] + e.t[1] * e.l * 0.78]; M.arch(dk, [q[0] + e.n[0] * 0.06, b.base + 9, q[1] + e.n[1] * 0.06], e.t, e.n, 1.6, 0.35, 'flat', 0);
      }
    }
  }
  bgsSite(M, L);
  return { key: 'bgs', name: 'Brisbane Grammar School', ids, M };
}
// the grounds: the retaining wall along College Road (porphyry rubble), the escarpment walls, the boundary fence and
// gates on Gregory Terrace, and the main oval's picket fence and cricket square
function bgsSite(M, L) {
  const Ty = L.terrainY, map = L.map, inB = (x, z) => x > -575 && x < -210 && z > -480 && z < -290;
  const tuff = KEYS.stone('#9a7a74'), brk = BRICK(), trim = CREAM(), iron = KEYS.castIron, white = trim;
  const wallAlong = (pts, key, h, th, cap) => {
    for (let k = 0; k + 1 < pts.length; k++) {
      const a = pts[k], c = pts[k + 1], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l < 0.2) continue;
      const n = Math.max(1, Math.ceil(l / 4));
      for (let q = 0; q < n; q++) {
        const p0 = [a[0] + (c[0] - a[0]) * q / n, a[1] + (c[1] - a[1]) * q / n], p1 = [a[0] + (c[0] - a[0]) * (q + 1) / n, a[1] + (c[1] - a[1]) * (q + 1) / n];
        const F = frame([(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], [(c[0] - a[0]) / l, (c[1] - a[1]) / l]), g = Math.min(Ty(p0[0], p0[1]), Ty(p1[0], p1[1])), gt = Math.max(Ty(p0[0], p0[1]), Ty(p1[0], p1[1]));
        M.box(key, F, -l / n / 2 - 0.02, l / n / 2 + 0.02, -th / 2, th / 2, g - 0.8, gt + h);
        if (cap) M.box(cap, F, -l / n / 2 - 0.02, l / n / 2 + 0.02, -th / 2 - 0.05, th / 2 + 0.05, gt + h, gt + h + 0.12);
      }
    }
  };
  const palisade = (pts, h = 1.8, key = iron) => {
    for (let k = 0; k + 1 < pts.length; k++) {
      const a = pts[k], c = pts[k + 1], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l < 0.3) continue;
      const t = [(c[0] - a[0]) / l, (c[1] - a[1]) / l], n = Math.max(1, Math.round(l / 2.4));
      for (let q = 0; q <= n; q++) { const p = [a[0] + t[0] * l * q / n, a[1] + t[1] * l * q / n], g = Ty(p[0], p[1]); M.box(key, frame(p, t), -0.05, 0.05, -0.05, 0.05, g - 0.2, g + h); }
      for (let q = 0; q < n; q++) {
        const p0 = [a[0] + t[0] * l * q / n, a[1] + t[1] * l * q / n], p1 = [a[0] + t[0] * l * (q + 1) / n, a[1] + t[1] * l * (q + 1) / n], g0 = Ty(p0[0], p0[1]), g1 = Ty(p1[0], p1[1]);
        for (const yy of [0.25, h - 0.15]) M.quad(key, [p0[0], g0 + yy, p0[1]], [p1[0], g1 + yy, p1[1]], [p1[0], g1 + yy + 0.06, p1[1]], [p0[0], g0 + yy + 0.06, p0[1]], [-t[1], 0, t[0]]);
        // pickets: thin vertical bars every 0.2 m drawn as one quad per bay with both faces (cheap)
        const bars = Math.floor(l / n / 0.34);
        for (let s = 1; s < bars; s++) { const u = s / bars, p = [p0[0] + (p1[0] - p0[0]) * u, p0[1] + (p1[1] - p0[1]) * u], g = g0 + (g1 - g0) * u; for (const sg of [1, -1]) M.quad(key, [p[0] - t[0] * 0.012, g + 0.1, p[1] - t[1] * 0.012], [p[0] + t[0] * 0.012, g + 0.1, p[1] + t[1] * 0.012], [p[0] + t[0] * 0.012, g + h - 0.05, p[1] + t[1] * 0.012], [p[0] - t[0] * 0.012, g + h - 0.05, p[1] - t[1] * 0.012], [-t[1] * sg, 0, t[0] * sg]); }
      }
    }
  };
  for (const w of map.walls || []) {
    if (!w.pts.some(([x, z]) => inB(x, z))) continue;
    if (w.kind === 'retaining_wall') wallAlong(w.pts, w.pts.some(([, z]) => z > -360) ? tuff : brk, 1.0, 0.45, w.pts.some(([, z]) => z > -360) ? null : trim);
    else if (w.kind === 'wall') wallAlong(w.pts, tuff, w.height || 1.2, 0.35, null);
    else if (w.kind === 'fence') palisade(w.pts, w.height || 1.8);
  }
  // the boundary on Gregory Terrace: a palisade on a low brick wall, broken by the main gates on the avenue's axis
  const school = (map.places || []).find((p) => p.name === 'Brisbane Grammar School');
  if (school) {
    const ring = school.outer, gateZ = -400, gr = [];
    for (let k = 0; k < ring.length; k++) { const a = ring[k], c = ring[(k + 1) % ring.length]; if (a[0] > -300 && c[0] > -300 && Math.abs(c[1] - a[1]) > Math.abs(c[0] - a[0]) * 0.8) gr.push([a, c]); }
    let gate = null;
    for (const [a, c] of gr) { if ((a[1] - gateZ) * (c[1] - gateZ) <= 0) { const t = (gateZ - a[1]) / (c[1] - a[1]); gate = [a[0] + (c[0] - a[0]) * t, gateZ, a, c]; } }
    for (const [a, c] of gr) {
      const pieces = gate && (gate[2] === a) ? (() => { const l = Math.hypot(c[0] - a[0], c[1] - a[1]), t = [(c[0] - a[0]) / l, (c[1] - a[1]) / l], g = [gate[0], gate[1]], s = (g[0] - a[0]) * t[0] + (g[1] - a[1]) * t[1]; return [[a, [a[0] + t[0] * (s - 3.2), a[1] + t[1] * (s - 3.2)]], [[a[0] + t[0] * (s + 3.2), a[1] + t[1] * (s + 3.2)], c]]; })() : [[a, c]];
      for (const p of pieces) { wallAlong(p, brk, 0.5, 0.35, trim); palisade(p.map(([x, z]) => [x, z]), 2.0); }
    }
    if (gate) {
      const [, , a, c] = gate, l = Math.hypot(c[0] - a[0], c[1] - a[1]), t = [(c[0] - a[0]) / l, (c[1] - a[1]) / l], g = [gate[0], gate[1]], gy = Ty(g[0], g[1]);
      for (const s of [-3.4, 3.4]) { const p = [g[0] + t[0] * s, g[1] + t[1] * s], F = frame(p, t); M.box(brk, F, -0.4, 0.4, -0.4, 0.4, gy - 0.3, gy + 2.6); M.box(trim, F, -0.5, 0.5, -0.5, 0.5, gy + 2.6, gy + 2.85); M.pyramid(trim, [F.w(-0.35, -0.35), F.w(0.35, -0.35), F.w(0.35, 0.35), F.w(-0.35, 0.35)], gy + 2.85, gy + 3.3); }
      // the gates, standing open into the grounds
      for (const s of [-1, 1]) { const hinge = [g[0] + t[0] * s * 3.0, g[1] + t[1] * s * 3.0], d = [-t[1] * -1, t[0] * -1], tip = [hinge[0] + (d[0] * 0.8 - t[0] * s * 0.6) * 3.4, hinge[1] + (d[1] * 0.8 - t[1] * s * 0.6) * 3.4]; palisade([hinge, tip], 2.1); }
    }
  }
  // paved aprons round the heritage buildings (the hill's terrace walks) and the avenue from the Gregory Terrace gates
  // to the Main Building (the 1879 fig avenue's line), draped on the ground a few centimetres up
  const pave = trim;
  const strip = (pts, w, key) => {
    for (let k = 0; k + 1 < pts.length; k++) {
      const a = pts[k], c = pts[k + 1], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l < 0.2) continue;
      const t = [(c[0] - a[0]) / l, (c[1] - a[1]) / l], n = [-t[1], t[0]], m = Math.max(1, Math.ceil(l / 2));
      for (let q = 0; q < m; q++) {
        const p0 = [a[0] + t[0] * l * q / m, a[1] + t[1] * l * q / m], p1 = [a[0] + t[0] * l * (q + 1) / m, a[1] + t[1] * l * (q + 1) / m];
        const P = (p, s2) => { const x = p[0] + n[0] * s2, z = p[1] + n[1] * s2; return [x, Ty(x, z) + 0.06, z]; };
        M.quad(key, P(p0, -w / 2), P(p1, -w / 2), P(p1, w / 2), P(p0, w / 2), [0, 1, 0]);
      }
    }
  };
  const byId = new Map(map.buildings.map((b) => [b.id, b]));
  for (const id of [64142489, 64142490, 480017436]) {
    const b = byId.get(id); if (!b) continue;
    const s2 = Math.sign(area2(b.ring)), out = b.ring.map((p, k) => {   // the ring pushed out 1.6 m (mitred)
      const a = b.ring[(k + b.ring.length - 1) % b.ring.length], c = b.ring[(k + 1) % b.ring.length];
      const n1 = norm2([s2 * (p[1] - a[1]), -s2 * (p[0] - a[0])]), n2 = norm2([s2 * (c[1] - p[1]), -s2 * (c[0] - p[0])]), nm = norm2([n1[0] + n2[0], n1[1] + n2[1]]), cosh = Math.max(0.5, nm[0] * n1[0] + nm[1] * n1[1]);
      return [p[0] + nm[0] * 1.6 / cosh, p[1] + nm[1] * 1.6 / cosh];
    });
    strip([...out, out[0]], 3.2, pave);
  }
  // (the vista west from Gregory Terrace ends at the War Memorial Library: the dossier)
  const lib = byId.get(480017436);
  if (lib && school) { const c = centroid(lib.ring); strip([[-228, -400], [c[0] + 7, c[1]]], 4.5, pave); }
  // the main oval: a white picket fence round the playing area and the cricket square
  const oval = (map.pitches || []).find((p) => p.sport === 'cricket;rugby');
  if (oval) {
    const ring = oval.outer, c = centroid(ring), F = obbFrame(ring), pts = [];
    for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2, u = Math.cos(a) * (F.hu - 4), v = Math.sin(a) * (F.hv - 4); pts.push(F.w(u, v)); }
    palisade(pts, 0.9, white);
    const Fc = frame(c, F.v), lift = 0.04;
    for (let q = -10; q < 10; q += 2) { const p0 = Fc.w(q, 0), p1 = Fc.w(q + 2, 0), A = Fc.w(q, -1.6), B = Fc.w(q + 2, -1.6), C = Fc.w(q + 2, 1.6), D = Fc.w(q, 1.6), yy = (P) => Ty(P[0], P[1]) + lift; M.quad(STONE(), [A[0], yy(A), A[1]], [B[0], yy(B), B[1]], [C[0], yy(C), C[1]], [D[0], yy(D), D[1]], [0, 1, 0]); }
    // sightscreens at both ends
    for (const s of [-1, 1]) { const p = F.w(0, 0), q = Fc.w(s * (F.hu - 6), 0), Fs = frame(q, F.u), g = Ty(q[0], q[1]); M.box(white, Fs, -4, 4, -0.15, 0.15, g, g + 4); }
  }
  // ---- the grounds' planting and details (QHR; the photo-sourced Newell Quadrangle between the Centenary blocks) ----
  const HEDGE = 'leaves|0x4a7a2c', hedge = (p, q, h = 1.3, w = 0.6) => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(l / 5)), t = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    for (let k = 0; k < n; k++) {
      const a = [p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n], c = [p[0] + (q[0] - p[0]) * (k + 1) / n, p[1] + (q[1] - p[1]) * (k + 1) / n];
      M.box(HEDGE, frame([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], t), -l / n / 2, l / n / 2, -w / 2, w / 2, Math.min(Ty(a[0], a[1]), Ty(c[0], c[1])) - 0.3, Math.max(Ty(a[0], a[1]), Ty(c[0], c[1])) + h);
    }
  };
  const granite = KEYS.granite('#b9ad9c');
  // Newell Quadrangle: clipped hedges along the lawn, granite paving, then the five-riser stair between random-rubble planters
  hedge([-303, -398.4], [-275, -398.4]); hedge([-303, -411.8], [-275, -411.8]);
  for (let x = -296; x < -274; x += 3.7) for (let z = -411.6; z < -398.6; z += 3.25) {
    const x1 = Math.min(x + 3.7, -274), z1 = Math.min(z + 3.25, -398.6), P = (a, c) => [a, Ty(a, c) + 0.05, c];
    M.quad(granite, P(x, z), P(x1, z), P(x1, z1), P(x, z1), [0, 1, 0]);
  }
  { const g0 = Ty(-268, -405);
    for (let k = 1; k <= 5; k++) M.box(granite, frame([-270.5, -405], [1, 0]), -2.5, 2.5 - (k - 1), -6.5, 6.5, g0 - 0.6, g0 + 0.17 * k, { top: true });
    for (const z of [-398.3, -411.9]) { wallAlong([[-274, z], [-266, z]], tuff, 0.9, 0.7, STONE()); hedge([-273.6, z], [-266.4, z], 0.6, 0.5); }
    for (const z of [-401, -404, -407, -410]) M.cylinder(KEYS.castIron, -265.3, z, 0.1, 0.1, Ty(-265.3, z) - 0.1, Ty(-265.3, z) + 1.0, 6, true);
    M.box(KEYS.castIron, frame([-308, -405], [1, 0]), -0.6, 0.6, -0.3, 0.3, Ty(-308, -405) - 0.1, Ty(-308, -405) + 0.45);
  }
  // the Administration Building's lawn pocket and the octagonal sandstone fountain east of it
  hedge([-321.6, -417.4], [-321.6, -428]); { const g = Ty(-318, -423); M.cylinder(STONE(), -318, -423, 0.7, 0.6, g - 0.2, g + 0.85, 8, true, Math.PI / 8); M.cylinder(STONE(), -318, -423, 0.25, 0.2, g + 0.85, g + 1.3, 8, true); }
  // cocos palms (1918) on the north side of the drive and before the Main Building's east wing; four Lone Pines on the bank
  // by the field gun (1978). (The Moreton Bay figs are left to a tree pass that can use the map's makeTree trees.)
  [[-247, -417], [-241, -417.5], [-235, -417], [-229, -416.5]].forEach(([x, z], i) => palm(M, Ty, x, z, 11 + i % 3, i * 1.7));
  [[-355, -381], [-350, -380.5], [-345, -381], [-340, -380.5], [-335, -381]].forEach(([x, z], i) => palm(M, Ty, x, z, 10 + i % 3 * 1.5, i * 2.3));
  [[-366, -370], [-371, -369], [-361, -368], [-368, -364]].forEach(([x, z], i) => pine(M, Ty, x, z, 13 + i));
  // the terrace wall below the School House's west entry
  wallAlong([[-478.5, -411], [-478.5, -392]], tuff, 1.1, 0.4, null);
}

// ---- Brisbane City Hall (Hall & Prentice, 1920-30) --------------------------------------------------------------
// Helidon sandstone (#d8c6a2) on granite base courses; the clock tower after St Mark's Campanile rises 87.47 m above
// the ground (Wikipedia); four 4.8 m clock faces with an observation platform above; the copper dome (#5f7a6c) over the
// circular auditorium; the King George Square portico of Corinthian columns under a sculpted tympanum.
function cityHall(L, byId) {
  const M = meshSet(), ids = new Set(), sand = KEYS.stone('#d8c6a2'), dress = KEYS.stone('#e6d9bc'), gran = KEYS.granite('#8e8a85'), cop = KEYS.copper('#5f7a6c');
  for (const b of byId.get(243893440) || []) {
    ids.add(b.id);
    const F = obbFrame(b.ring), c = F.c, hw = Math.min(F.hu, F.hv) * 0.98, g = Math.max(b.y0, b.base + 0.6), top = g + 87.47;
    const yC = g + 60, yB = g + 69.5, yD = g + 73.5;
    M.box(gran, F, -hw - 0.2, hw + 0.2, -hw - 0.2, hw + 0.2, b.base - 1, g + 4);
    M.box(sand, F, -hw, hw, -hw, hw, g + 4, yC, { top: false });
    // corner piers the full height of the shaft, cornices at the clock stage and the belfry
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) M.box(dress, F, su > 0 ? hw - 1.3 : -hw - 0.25, su > 0 ? hw + 0.25 : -hw + 1.3, sv > 0 ? hw - 1.3 : -hw - 0.25, sv > 0 ? hw + 0.25 : -hw + 1.3, g + 4, yC);
    const ring = [F.w(-hw, -hw), F.w(hw, -hw), F.w(hw, hw), F.w(-hw, hw)];
    band(M, dress, ring, g + 18, 0.6, 0.35); band(M, dress, ring, yC - 0.2, 1.2, 0.55);
    // slit windows up the shaft, the clock faces (cream dials with dark hands) near the top
    for (const e of edgesOf(ring)) {
      const m = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
      for (let y = g + 22; y < g + 48; y += 6) M.arch(KEYS.dark, [m[0], y, m[1]], e.t, e.n, 0.9, 3.2, 'round', 0.04);
      const yc = g + 54.5, P = [m[0] + e.n[0] * 0.3, m[1] + e.n[1] * 0.3];
      // dial: a 16-gon disc on the face
      const dial = []; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; dial.push([P[0] + e.t[0] * Math.cos(a) * 2.4, yc + Math.sin(a) * 2.4, P[1] + e.t[1] * Math.cos(a) * 2.4]); }
      M.fan(KEYS.render('#f2ecdc'), dial, [e.n[0], 0, e.n[1]]);
      const H = (ang, len, wd) => { const dx = Math.sin(ang), dy = Math.cos(ang), q = (s, l2) => [P[0] + e.n[0] * 0.04 + e.t[0] * (dx * l2 + -dy * s), yc + dy * l2 + dx * s, P[1] + e.n[1] * 0.04 + e.t[1] * (dx * l2 + -dy * s)]; M.quad(KEYS.castIron, q(-wd, 0), q(wd, 0), q(wd, len), q(-wd, len), [e.n[0], 0, e.n[1]]); };
      H(Math.PI * 0.33, 1.4, 0.09); H(-Math.PI * 0.12, 2.1, 0.06);
    }
    // the belfry / observation stage: piers at the corners and open arches between them, a balustrade on the cornice
    M.box(sand, F, -hw + 0.6, hw - 0.6, -hw + 0.6, hw - 0.6, yC + 1, yB, { top: false });
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) M.box(sand, F, su > 0 ? hw - 2 : -hw, su > 0 ? hw : -hw + 2, sv > 0 ? hw - 2 : -hw, sv > 0 ? hw : -hw + 2, yC + 1, yB);
    for (const e of edgesOf(ring)) { const m = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2]; for (const s of [-1.9, 1.9]) M.arch(KEYS.dark, [m[0] + e.t[0] * s - e.n[0] * 0.58, yC + 1.6, m[1] + e.t[1] * s - e.n[1] * 0.58], e.t, e.n, 2.6, 6.0, 'round', 0.0); }
    band(M, dress, ring, yB, 0.9, 0.4);
    for (const e of edgesOf(ring)) for (let s = 0.6; s < e.l - 0.5; s += 0.55) { const p = [e.a[0] + e.t[0] * s + e.n[0] * 0.2, e.a[1] + e.t[1] * s + e.n[1] * 0.2]; M.box(dress, frame(p, e.t), -0.1, 0.1, -0.1, 0.1, yB + 0.9, yB + 1.8, { top: false }); }
    band(M, dress, ring, yB + 1.8, 0.2, 0.25);
    // drum, copper cupola, lantern and finial
    M.cylinder(sand, c[0], c[1], hw * 0.78, hw * 0.74, yB + 0.9, yD, 8, true, Math.PI / 8);
    M.dome(cop, c[0], c[1], hw * 0.8, yD, 7.0, 16, 5, 0.9);
    M.cylinder(cop, c[0], c[1], 1.0, 0.9, yD + 6.6, yD + 9.6, 8, true);
    M.cylinder(cop, c[0], c[1], 0.9, 0.05, yD + 9.6, top, 8, false);
  }
  for (const b of byId.get(10836280) || []) {
    // the hall body is built in full (hallBody); the dome over the circular auditorium stands at the hall's centre
    ids.add(b.id);
    hallBody(M, b, L, { sand, dress, gran, rust: KEYS.stone('#c9b78f'), col: KEYS.stone('#dcc4a2'), gl: KEYS.glass, dkg: KEYS.dark, dkb: KEYS.brick('#2a211c'), bronze: KEYS.iron('#6b5435'), awn: KEYS.timber('#2b231b') });
    const F = obbFrame(b.ring), c = F.c, roof = b.top;
    M.cylinder(sand, c[0], c[1], 15, 15, roof - 1, roof + 3.5, 32, true);
    band(M, dress, Array.from({ length: 32 }, (_, i) => [c[0] + Math.cos(i / 32 * Math.PI * 2) * 15, c[1] + Math.sin(i / 32 * Math.PI * 2) * 15]), roof + 3.5, 0.5, 0.3);
    M.dome(cop, c[0], c[1], 14.6, roof + 4, 9.5, 32, 7, 2.0);
    M.cylinder(cop, c[0], c[1], 2.2, 2.0, roof + 13.2, roof + 15.6, 12, false);
    M.dome(cop, c[0], c[1], 2.3, roof + 15.6, 1.6, 12, 3, 0);
  }
  return { key: 'city_hall', name: 'Brisbane City Hall', ids, M };
}

// ---- Parliament House (Charles Tiffin, 1865-68; French Second Empire) ---------------------------------------------
// Woogaroo sandstone (#c8a78c sampled). The OSM outline is an L of two wings meeting at the George / Alice St corner:
// the Alice St (north-west) wing 1889 and the George St (north-east) wing 1868, with a projecting central entrance
// pavilion (porte-cochere with a balustraded terrace above) and end pavilions. Dark slate/zinc mansards (the 1860s
// roofs were zinc / galvanised iron; the present sheet copper is not drawn) with iron cresting along the deck line,
// dormers (every bay on the street slopes, sparser to the rear), tall mansards on the pavilions, a curved mansard dome
// over the corner. Two-level round-arched loggias with pilasters and a cast-iron balcony rail on both street fronts.
// The plan is cut into explicit rectangles in a frame anchored on the north corner vertex, a' along George St, b' into
// the block (OSM facets run at exactly 49 / -41 degrees).
function parliament(L, byId) {
  const M = meshSet(), ids = new Set(), sand = KEYS.stone('#c8a78c'), dress = KEYS.stone('#d9bfa6'), slate = KEYS.slate('#505560'), zinc = KEYS.slate('#5e646a'), iron = KEYS.castIron, cresting = KEYS.slate('#2b2d31');
  for (const b of byId.get(8040447) || []) {
    ids.add(b.id);
    const F0 = obbFrame(b.ring), A = F0.u[0] < 0 ? [-F0.u[0], -F0.u[1]] : F0.u;
    const P0 = b.ring.reduce((m, p) => (Math.hypot(p[0] - 606.9, p[1] - 1278.7) < Math.hypot(m[0] - 606.9, m[1] - 1278.7) ? p : m), b.ring[0]);
    const Fa = frame(P0, A), eaveH = 17, ye = b.y0 + eaveH, y0 = b.y0;
    // rectangles [a0, a1, b0, b1] in Fa (a' east-north-east along George St, b' south-east into the block)
    const C = [-0.4, 26.1, 0, 23], AW = [-0.4, 27, 23, 51], SP = [-0.4, 27, 51, 73.7];
    const GL1 = [26.1, 35.1, 0.7, 19.5], GC = [35.1, 68.3, -3.8, 22.7], GL2 = [68.3, 80.5, 0.6, 19.4], GE = [80.5, 96.4, -1.2, 16.5];
    const unL = (n) => [n[0] * Fa.u[0] + n[1] * Fa.u[1], n[0] * Fa.v[0] + n[1] * Fa.v[1]];
    const kindOf = (e) => { const [nu, nv] = unL(e.n); return e.l >= 6 && nv < -0.9 ? 'G' : e.l >= 6 && nu < -0.9 ? 'A' : null; };   // street fronts: George (NE), Alice (NW)
    const PCa = 51.7, PCw = 6.7;   // porte-cochere centre (a') and half width incl. piers
    M.wallRing(KEYS.granite('#8e7f78'), b.ring, b.base, y0 + 1.2);
    M.wallRing(sand, b.ring, y0 + 1.2, ye);
    for (const y of [y0 + 1.2, y0 + 6.6, y0 + 11.9]) band(M, dress, b.ring, y, 0.35, 0.12);
    band(M, dress, b.ring, ye - 0.8, 0.8, 0.35);
    // windows (round-headed, three storeys) on the plain faces; on the street fronts only the top storey (the loggias below)
    windows(M, b.ring, { y0: y0 + 1.2, fh: 5.4, storeys: 3, glass: KEYS.glass, surround: dress, kind: 'round', w: 1.5, h: 3.4, sill: 0.8, bay: 3.6, skip: (e) => !!kindOf(e) });
    windows(M, b.ring, { y0: y0 + 1.2, fh: 5.4, storeys: 3, glass: KEYS.glass, surround: dress, kind: 'round', w: 1.5, h: 3.4, sill: 0.8, bay: 4.2, skip: (e) => !kindOf(e), yMax: (q, f) => (f < 2 ? -1e9 : 1e9) });
    // the loggias: two tiers of deep round arches between pilasters, a cast-iron balcony rail across the upper tier
    for (const e of edgesOf(b.ring)) {
      const k = kindOf(e); if (!k) continue;
      const nb = Math.floor(e.l / 4.2), pitch = e.l / nb, at = (s) => [e.a[0] + e.t[0] * s, e.a[1] + e.t[1] * s];
      const inPC = (s) => { if (k !== 'G') return false; const p = at(s), la = Fa.l(p[0], p[1])[0]; return Math.abs(la - PCa) < PCw + 1.2; };
      for (let q = 0; q <= nb; q++) {
        const s = q * pitch, P = at(s), Fp = frame(P, e.t), vs = (Fp.v[0] * e.n[0] + Fp.v[1] * e.n[1]) > 0 ? 1 : -1;
        if (inPC(s) && k === 'G') continue;
        M.box(dress, Fp, -0.26, 0.26, vs > 0 ? -0.05 : -0.3, vs > 0 ? 0.3 : 0.05, y0 + 1.2, ye - 0.8, { top: false });
      }
      for (let q = 0; q < nb; q++) {
        const s = (q + 0.5) * pitch; if (inPC(s)) continue;
        const P = at(s);
        for (const yy of [y0 + 1.4, y0 + 6.8]) M.arch(KEYS.dark, [P[0], yy, P[1]], e.t, e.n, 3.0, 4.6, 'round', 0.09);
        const p0 = (d) => [P[0] - e.t[0] * 1.5 + e.n[0] * d, y0 + 6.8, P[1] - e.t[1] * 1.5 + e.n[1] * d], p1 = (d) => [P[0] + e.t[0] * 1.5 + e.n[0] * d, y0 + 6.8, P[1] + e.t[1] * 1.5 + e.n[1] * d];
        const up = (p, h) => [p[0], p[1] + h, p[2]], a = p0(0.14), c = p1(0.14);
        M.quad(iron, a, c, up(c, 1.0), up(a, 1.0), [e.n[0], 0, e.n[1]]); M.quad(iron, a, c, up(c, 1.0), up(a, 1.0), [-e.n[0], 0, -e.n[1]]);
      }
    }
    // ---- roofs ---------------------------------------------------------------------------------------------------
    const crest = (p, q, y, n) => {   // iron cresting between two ground points at height y: a rail and fleur spikes
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]), t = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], at = (s, h) => [p[0] + t[0] * s, y + h, p[1] + t[1] * s], nn = [n[0], 0, n[1]], nm = [-n[0], 0, -n[1]];
      M.quad(cresting, at(0, 0), at(l, 0), at(l, 0.45), at(0, 0.45), nn); M.quad(cresting, at(0, 0), at(l, 0), at(l, 0.45), at(0, 0.45), nm);
      const k = Math.max(1, Math.floor(l / 1.4));
      for (let i = 0; i <= k; i++) { const s = l * i / k; M.tri(cresting, at(s - 0.13, 0.45), at(s + 0.13, 0.45), at(s, 1.1), nn); M.tri(cresting, at(s - 0.13, 0.45), at(s + 0.13, 0.45), at(s, 1.1), nm); }
    };
    const deco = (mH, D, chim) => (r, Fr, u0, u1, v0, v1) => {
      const slope = mH / (D + 0.25), ysk = ye + mH;
      for (const [s0, s1, c, sg, alongU] of [[u0, u1, v0, -1, true], [u0, u1, v1, 1, true], [v0, v1, u0, -1, false], [v0, v1, u1, 1, false]]) {
        const n = alongU ? [Fr.v[0] * sg, Fr.v[1] * sg] : [Fr.u[0] * sg, Fr.u[1] * sg], t = alongU ? Fr.u : Fr.v;
        const pt = (s, d) => (alongU ? Fr.w(s, c - sg * d) : Fr.w(c - sg * d, s));
        const mid = pt((s0 + s1) / 2, -3); if (inRing(b.ring, mid[0], mid[1])) continue;   // a side that faces another wing
        const [nu, nv] = unL(n), street = nv < -0.7 || nu < -0.7, L2 = s1 - s0, cnt = Math.max(1, Math.floor((L2 - 1.4) / (street ? 4.2 : 8.4)));
        crest(pt(s0 + D, D), pt(s1 - D, D), ysk, n);
        for (let i = 0; i < cnt; i++) {
          const s = s0 + L2 * (i + 0.5) / cnt, P = pt(s, 0.15), yb = ye + slope * 0.4 - 0.15, yt = yb + 2.6;
          const w = (u, d, y) => [P[0] + t[0] * u - n[0] * d, y, P[1] + t[1] * u - n[1] * d];
          const Fd = frame(P, t), vsn = (Fd.v[0] * n[0] + Fd.v[1] * n[1]) > 0 ? 1 : -1;
          M.box(dress, Fd, -0.65, 0.65, vsn > 0 ? -1.3 : 0, vsn > 0 ? 0 : 1.3, yb, yt, { top: false });
          M.arch(KEYS.glass, [P[0] + n[0] * 0.03, yb + 0.35, P[1] + n[1] * 0.03], t, n, 0.85, 1.75, 'round', 0.0);
          const nn = [n[0], 0, n[1]];
          M.tri(dress, w(-0.8, -0.02, yt), w(0.8, -0.02, yt), w(0, -0.02, yt + 0.95), nn);
          for (const sd of [-1, 1]) M.quad(slate, w(sd * 0.8, -0.02, yt), w(sd * 0.8, 1.3, yt), w(0, 1.3, yt + 0.95), w(0, -0.02, yt + 0.95), [sd * t[0] * 0.5, 0.8, sd * t[1] * 0.5]);
        }
      }
      if (chim) for (const u of [u0 + 1.2, u1 - 1.2]) M.box(dress, frame(Fr.w(u, (v0 + v1) / 2), Fr.u), -0.5, 0.5, -1.1, 1.1, ye + 4, ye + 8.2);
    };
    const roofs = (rects, mH, D, chim, top) => roofscape(M, Fa, rects, { roofKey: slate, topKey: top || zinc, wallKey: sand, eave: () => ye, form: () => 'mansard', mansardH: mH, mansardD: D, ring: b.ring, onRoof: deco(mH, D, chim) });
    roofs([AW, GL1, GL2], 5, 1.5, true);
    roofs([GC], 6.5, 3);
    roofs([SP], 7, 4);
    roofs([GE], 7, 3.5);
    roofs([C], 3, 3.2);
    // ---- the porte-cochere (George St central entrance): arched drive-through, balustraded terrace above, steps ------
    {
      const fl = y0 + 0.2, a0 = PCa - PCw, a1 = PCa + PCw, bF = -3.8, bD = -9.0, hh = fl + 5.2, W = (a, d) => Fa.w(a, d);
      const g = b.base - 0.4, nSt = Math.max(2, Math.ceil((fl - b.base) / 0.19)), tread = 0.3, rise = (fl - g) / nSt;
      M.box(dress, Fa, a0 - 0.6, a1 + 0.6, bD - 0.3, bF + 0.05, g, fl);
      for (let i = 1; i < nSt; i++) M.box(dress, Fa, PCa - 5.6, PCa + 5.6, bD - 0.3 - tread * (nSt - i), bD - 0.3 - tread * (nSt - i - 1), g, g + rise * (nSt - i) + 0.0, { top: true });
      M.box(sand, Fa, a0, a1, bD, bD + 0.9, fl, hh);   // front wall (arches drawn on it)
      for (const sg of [-1, 1]) M.box(sand, Fa, sg > 0 ? a1 - 0.9 : a0, sg > 0 ? a1 : a0 + 0.9, bD, bF, fl, hh);   // returns
      M.box(dress, Fa, a0 - 0.3, a1 + 0.3, bD - 0.3, bF, hh, hh + 0.5);   // cornice slab = terrace floor
      const fn = [-Fa.v[0], 0, -Fa.v[1]], nF = [-Fa.v[0], -Fa.v[1]], tA = Fa.u, p3 = (a, d, y) => { const q = W(a, d); return [q[0], y, q[1]]; };
      for (const x of [-4.55, 0, 4.55]) { const q = W(PCa + x, bD - 0.03); M.arch(dress, [q[0], fl, q[1]], tA, nF, 3.7, 4.55, 'round', 0.0); M.arch(KEYS.dark, [q[0], fl, q[1]], tA, nF, 3.0, 4.1, 'round', 0.04); }
      for (const sg of [-1, 1]) { const q = W(sg > 0 ? a1 + 0.03 : a0 - 0.03, (bD + bF) / 2), nn = [Fa.u[0] * sg, Fa.u[1] * sg]; M.arch(KEYS.dark, [q[0], fl, q[1]], [-Fa.v[0], -Fa.v[1]], nn, 3.0, 4.1, 'round', 0.03); }
      // the balustrade: cap rail, plinth rail and square balusters round the three open sides of the terrace
      const rail = (aa, ab, da, db) => { for (const [y0r, y1r, w] of [[hh + 0.5, hh + 0.7, 0.22], [hh + 1.35, hh + 1.55, 0.26]]) M.box(dress, Fa, Math.min(aa, ab) - w, Math.max(aa, ab) + w, Math.min(da, db) - w, Math.max(da, db) + w, y0r, y1r); };
      rail(a0 - 0.15, a1 + 0.15, bD - 0.15, bD - 0.15); rail(a0 - 0.15, a0 - 0.15, bD - 0.15, bF); rail(a1 + 0.15, a1 + 0.15, bD - 0.15, bF);
      const post = (a, d) => M.box(dress, Fa, a - 0.07, a + 0.07, d - 0.07, d + 0.07, hh + 0.7, hh + 1.35, { top: false });
      for (let a = a0 - 0.15; a <= a1 + 0.16; a += 0.6) post(a, bD - 0.15);
      for (let d = bD - 0.15 + 0.6; d < bF - 0.2; d += 0.6) { post(a0 - 0.15, d); post(a1 + 0.15, d); }
      for (const a of [a0 - 0.15, a1 + 0.15]) for (const d of [bD - 0.15]) M.box(dress, Fa, a - 0.2, a + 0.2, d - 0.2, d + 0.2, hh + 0.5, hh + 1.9);
      // the entrance proper: a tall arched door in the wall behind, framed
      { const q = W(PCa, bF - 0.03); M.arch(dress, [q[0], fl + 0.1, q[1]], tA, nF, 3.4, 4.9, 'round', 0.0); M.arch(KEYS.dark, [q[0], fl + 0.1, q[1]], tA, nF, 2.8, 4.3, 'round', 0.04); }
      void fn; void p3;
    }
    // ---- the corner pavilion's dome ---------------------------------------------------------------------------------
    {
      const cc = Fa.w((C[0] + C[1]) / 2, (C[2] + C[3]) / 2), rr = 8.2, Fc = frame(cc, Fa.u), yp = ye + 3.2 + 3;
      const ring = [Fc.w(-rr, -rr), Fc.w(rr, -rr), Fc.w(rr, rr), Fc.w(-rr, rr)];
      M.wallRing(sand, ring, ye + 1.5, yp); band(M, dress, ring, yp - 0.6, 0.6, 0.3);
      windows(M, ring, { y0: ye + 3.2, fh: 3.2, storeys: 1, glass: KEYS.glass, surround: dress, kind: 'round', w: 1.2, h: 2.0, sill: 0.4, bay: 3.2 });
      const roofR = [Fc.w(-rr - 0.3, -rr - 0.3), Fc.w(rr + 0.3, -rr - 0.3), Fc.w(rr + 0.3, rr + 0.3), Fc.w(-rr - 0.3, rr + 0.3)];
      const prof = [[1.0, 0], [0.97, 0.3], [0.88, 0.58], [0.7, 0.82], [0.45, 1.0]], Hd = Math.max(4, y0 + 28 - yp - 0.6), c0 = Fc.c;
      for (let j = 0; j + 1 < prof.length; j++) for (let i = 0; i < 4; i++) {
        const A2 = roofR[i], Bq = roofR[(i + 1) % 4], P = (p, k) => [c0[0] + (p[0] - c0[0]) * prof[k][0], yp + Hd * prof[k][1], c0[1] + (p[1] - c0[1]) * prof[k][0]];
        M.quad(zinc, P(A2, j), P(Bq, j), P(Bq, j + 1), P(A2, j + 1), [(A2[0] + Bq[0]) / 2 - c0[0], 0.7, (A2[1] + Bq[1]) / 2 - c0[1]]);
      }
      const top = (p) => [c0[0] + (p[0] - c0[0]) * 0.45, yp + Hd, c0[1] + (p[1] - c0[1]) * 0.45];
      M.fan(zinc, roofR.map(top), [0, 1, 0]);
      for (let i = 0; i < 4; i++) { const A2 = roofR[i], Bq = roofR[(i + 1) % 4]; crest([top(A2)[0], top(A2)[2]], [top(Bq)[0], top(Bq)[2]], yp + Hd, [(A2[0] + Bq[0]) / 2 - c0[0], (A2[1] + Bq[1]) / 2 - c0[1]]); }
      M.cylinder(iron, c0[0], c0[1], 0.07, 0.04, yp + Hd, yp + Hd + 7, 5, false);   // flagstaff
    }
  }
  return { key: 'parliament', name: 'Parliament House', ids, M };
}

// ---- the Old Windmill (1828, Wickham Terrace) ---------------------------------------------------------------------
// A circular tapering tower about 16 m high, 8.4 m across at the base and 4.5 m at the top, mock-ashlar render; on top
// a cantilevered observation platform with an iron railing, a small hexagonal timber cabin and the time ball on its
// timber mast (no cap or sails). Six narrow windows on part of the third floor.
function windmill(L, byId) {
  const M = meshSet(), ids = new Set(), rend = KEYS.render('#e2d8c2');
  for (const b of byId.get(1384456307) || []) {
    ids.add(b.id);
    const c = centroid(b.ring); let g = Infinity; for (const p of b.ring) g = Math.min(g, L.terrainY(p[0], p[1]));
    const top = g + 16;
    M.cylinder(KEYS.stone('#9a7a74'), c[0], c[1], 4.35, 4.3, g - 1, g + 0.6, 24, false);
    M.cylinder(rend, c[0], c[1], 4.2, 2.25, g + 0.6, top, 24, true);
    const rAt = (y) => 4.2 + (2.25 - 4.2) * (y - g - 0.6) / (top - g - 0.6);
    const slot = (ang, y, w, h) => { const r = rAt(y) + 0.04, n = [Math.cos(ang), Math.sin(ang)], t = [-n[1], n[0]]; M.arch(KEYS.dark, [c[0] + n[0] * r, y, c[1] + n[1] * r], t, n, w, h, 'flat', 0.0); };
    slot(Math.PI * 0.5, g + 0.6, 1.1, 2.2);   // the door (south)
    for (let f = 0; f < 3; f++) for (let k = 0; k < 4; k++) slot(k * Math.PI / 2 + f * 0.6 + 0.4, g + 3.6 + f * 3.4, 0.6, 1.1);
    for (let k = 0; k < 6; k++) slot(-Math.PI * 0.2 + k * 0.32, g + 11.4, 0.25, 1.3);
    // platform, railing, cabin, mast and ball
    M.cylinder(KEYS.timber('#6b5137'), c[0], c[1], 3.1, 3.1, top, top + 0.25, 24, true);
    for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; M.box(KEYS.castIron, frame([c[0] + Math.cos(a) * 2.95, c[1] + Math.sin(a) * 2.95], [-Math.sin(a), Math.cos(a)]), -0.025, 0.025, -0.025, 0.025, top + 0.25, top + 1.3, { top: false }); }
    M.cylinder(KEYS.castIron, c[0], c[1], 3.0, 3.0, top + 1.26, top + 1.32, 24, true);
    const cab = KEYS.timber('#efece4');
    M.cylinder(cab, c[0], c[1], 1.45, 1.45, top + 0.25, top + 2.6, 6, false);
    M.cylinder(KEYS.iron('#6d6d6a'), c[0], c[1], 1.7, 0.1, top + 2.6, top + 3.5, 6, true);
    for (let k = 0; k < 6; k++) { const a = (k + 0.5) / 6 * Math.PI * 2, n = [Math.cos(a), Math.sin(a)]; M.arch(KEYS.glass, [c[0] + n[0] * 1.27, top + 1.2, c[1] + n[1] * 1.27], [-n[1], n[0]], n, 0.9, 0.9, 'flat', 0.01); }
    M.cylinder(KEYS.timber('#5a4535'), c[0], c[1], 0.14, 0.09, top + 3.4, top + 10.5, 6, true);
    M.dome(KEYS.iron('#2c2c2c'), c[0], c[1], 0.7, top + 8.2, 0.7, 10, 3, 0); M.dome(KEYS.iron('#2c2c2c'), c[0], c[1], 0.7, top + 8.2, -0.7, 10, 3, 0);
  }
  return { key: 'windmill', name: 'The Old Windmill', ids, M };
}

// ---- Roma Street station (1873-75): face brick, a two-storey centre with single-storey wings, separately hipped
// slate roofs (#4d5359), round-arched upper windows with moulded hoods, a south arcade with a castellated parapet
function romaStation(L, byId) {
  const M = meshSet(), ids = new Set(), brick = KEYS.brick('#9a5a42'), dress = KEYS.render('#e3dac6'), slate = KEYS.slate('#4d5359');
  for (const b of byId.get(482272245) || []) {
    ids.add(b.id);
    const F = obbFrame(b.ring), cut = F.hu / 3;
    // split the outline at the centre block's ends so each piece has one height
    const rects0 = rectCells(b.ring, F, 0.8, 2), rects = [];
    for (const r of rects0) { let us = [r[0], r[1]]; for (const k of [-cut, cut]) if (k > us[0] + 1 && k < us[us.length - 1] - 1) { us.splice(us.length - 1, 0, k); us.sort((a, c) => a - c); } for (let i = 0; i + 1 < us.length; i++) rects.push([us[i], us[i + 1], r[2], r[3]]); }
    const centre = (r) => (r[0] + r[1]) / 2 > -cut && (r[0] + r[1]) / 2 < cut;
    for (const r of rects) {
      const ring = [F.w(r[0], r[2]), F.w(r[1], r[2]), F.w(r[1], r[3]), F.w(r[0], r[3])], eh = centre(r) ? 8.6 : 5;
      M.wallRing(brick, ring, b.base, b.y0 + eh); band(M, dress, ring, b.y0 + eh - 0.4, 0.4, 0.14); if (centre(r)) band(M, dress, ring, b.y0 + 4.3, 0.2, 0.08);
      windows(M, ring, { y0: b.y0, fh: 4.3, storeys: centre(r) ? 2 : 1, glass: KEYS.glass, surround: dress, kind: 'round', w: 1.2, h: 2.4, sill: 0.9, bay: 3.2,
        skip: (e) => rects.some((q) => q !== r && inRing([F.w(q[0], q[2]), F.w(q[1], q[2]), F.w(q[1], q[3]), F.w(q[0], q[3])], (e.a[0] + e.b[0]) / 2 + e.n[0] * 0.5, (e.a[1] + e.b[1]) / 2 + e.n[1] * 0.5)) });
    }
    roofscape(M, F, rects, { roofKey: slate, wallKey: brick, eave: (r) => b.y0 + (centre(r) ? 8.6 : 5), pitch: 32, maxRise: (r) => (centre(r) ? 3.2 : 2.4), form: () => 'hip', ring: b.ring, ridgeAlong: () => true });
  }
  return { key: 'roma_station', name: 'Roma Street station (1873)', ids, M };
}

// ---- St Stephen's Cathedral (Benjamin Backhouse 1863-74): Brisbane tuff walls with freestone dressings, steep slate
// gables, twin spire-topped sandstone towers flanking the west front (spires ~35 m: an estimate)
function stStephens(L, byId) {
  const M = meshSet(), ids = new Set(), wall = KEYS.stone('#d9cdb6'), dress = KEYS.stone('#e6dcc6'), slate = KEYS.slate('#575c61');
  for (const b of byId.get(148276861) || []) {
    ids.add(b.id);
    const F = obbFrame(b.ring), rects = rectCells(b.ring, F, 0.8, 2);
    const { ye } = block(M, b, { F, rects, wall, trim: dress, roof: slate, cope: dress, eaveH: 10, storeys: 1, pitch: 55, maxRise: () => 9, rose: true,
      win: { kind: 'pointed', w: 1.3, h: 5.0, sill: 2.2, bay: 3.6 }, buttress: { w: 0.6, d: 0.9, every: 3.6 } });
    // the west front: the OBB end with the lower x
    const west = F.w(-F.hu, 0)[0] < F.w(F.hu, 0)[0] ? -1 : 1, uW = west * F.hu, g = b.y0;
    // (the towers stand at the front's corners, inside the outline's width at that end)
    const endRects = rects.filter((r) => Math.abs((west < 0 ? r[0] : r[1]) - uW) < 1.5);
    let va = -F.hv, vb = F.hv; if (endRects.length) { va = Math.min(...endRects.map((r) => r[2])); vb = Math.max(...endRects.map((r) => r[3])); }
    const s = 3.0;
    for (const vc of [va + s, vb - s]) {
      const cu = uW - west * s, c = F.w(cu, vc), Ft = frame(c, F.u);
      M.box(wall, Ft, -s, s, -s, s, b.base, g + 24, { top: false });
      band(M, dress, [Ft.w(-s, -s), Ft.w(s, -s), Ft.w(s, s), Ft.w(-s, s)], g + 12, 0.3, 0.12);
      band(M, dress, [Ft.w(-s, -s), Ft.w(s, -s), Ft.w(s, s), Ft.w(-s, s)], g + 23.4, 0.6, 0.25);
      for (const e of edgesOf([Ft.w(-s, -s), Ft.w(s, -s), Ft.w(s, s), Ft.w(-s, s)])) { const m = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2]; M.arch(KEYS.dark, [m[0], g + 17.5, m[1]], e.t, e.n, 1.1, 4.2, 'pointed', 0.04); M.arch(KEYS.glass, [m[0], g + 6, m[1]], e.t, e.n, 0.8, 3.0, 'pointed', 0.04); }
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = Ft.w(su * (s - 0.3), sv * (s - 0.3)); M.cylinder(dress, p[0], p[1], 0.45, 0.0, g + 24, g + 27.5, 4, false, Math.PI / 4); }
      // octagonal spire
      M.cylinder(dress, c[0], c[1], s * 0.92, 0.12, g + 24, g + 35, 8, false, Math.PI / 8);
      M.cylinder(KEYS.castIron, c[0], c[1], 0.05, 0.05, g + 35, g + 36.4, 4, false);
    }
    // the great west window between the towers
    const wc = F.w(uW + west * 0.05, (va + vb) / 2), n = [F.u[0] * west, F.u[1] * west], t = [-n[1], n[0]];
    M.arch(dress, [wc[0], g + 3.6, wc[1]], t, n, 4.4, 8.4, 'pointed', 0.03); M.arch(KEYS.glass, [wc[0], g + 3.8, wc[1]], t, n, 3.8, 7.9, 'pointed', 0.06);
    void ye;
  }
  return { key: 'st_stephens', name: "St Stephen's Cathedral", ids, M };
}

// ---- L2: more CBD heritage heroes (Treasury, Lands Administration, Customs House, GPO, Old Museum, St John's,
// Albert Street Uniting). Dimensions are dossier estimates (docs/brisbane/landmarks/cbd.md + the L2a research) except
// where Wikipedia states them (Albert St spire 42 m, St John's 79 x 37 m). Compass in game metres: +X east, -Z north;
// the Brisbane grid's NW/SE/SW/NE directions below pick the facade a spec names.
const D_NW = [-0.656, -0.755], D_SE = [0.656, 0.755], D_SW = [-0.755, 0.656], D_NE = [0.755, -0.656];
const dotE = (e, d) => e.n[0] * d[0] + e.n[1] * d[1];
// like band() on a chosen set of edges, long enough
function bandE(M, key, E, y, h, d, minL = 0) {
  for (const e of E) {
    if (e.l < minL) continue;
    const o = (p, k) => [p[0] + e.n[0] * k, p[1] + e.n[1] * k], A = o(e.a, d), B = o(e.b, d), a = e.a, b = e.b;
    const ex = (p, s) => [p[0] + e.t[0] * s, p[1] + e.t[1] * s], A2 = ex(A, -d), B2 = ex(B, d);
    M.quad(key, [A2[0], y, A2[1]], [B2[0], y, B2[1]], [B2[0], y + h, B2[1]], [A2[0], y + h, A2[1]], [e.n[0], 0, e.n[1]]);
    M.quad(key, [a[0], y + h, a[1]], [b[0], y + h, b[1]], [B2[0], y + h, B2[1]], [A2[0], y + h, A2[1]], [0, 1, 0]);
  }
}
// frame on the ring's extreme facade toward dir: c at the OBB centre line pushed to the ring's furthest point, v = outward
function faceF(ring, F, dir) {
  let best = null;
  for (const a of [F.u, [-F.u[0], -F.u[1]], F.v, [-F.v[0], -F.v[1]]]) { const d = a[0] * dir[0] + a[1] * dir[1]; if (!best || d > best.d) best = { a, d }; }
  const n = best.a; let ext = -1e9; for (const p of ring) ext = Math.max(ext, (p[0] - F.c[0]) * n[0] + (p[1] - F.c[1]) * n[1]);
  return frame([F.c[0] + n[0] * ext, F.c[1] + n[1] * ext], [n[1], -n[0]]);
}
// a point on facade Ff (s along it, d inward-negative) kept inside the ring with a square of half-size h: first fit of sList x dList
function fitIn(ring, Ff, h, sList, dList) {
  for (const s of sList) for (const d of dList) {
    const c = Ff.w(s, -d), Fc = frame(c, Ff.u);
    if ([[-h, -h], [h, -h], [h, h], [-h, h]].every(([a, b]) => inRing(ring, ...Fc.w(a, b)))) return c;
  }
  return null;
}
// triangular pediment on facade Ff: spans s in +-half, depth d0..d1 (ridge along the outward direction)
function pediment(M, roofKey, wallKey, copeKey, Ff, half, d0, d1, ye, rise) {
  const Fr = frame(Ff.c, Ff.v);
  gableEnds(M, wallKey, copeKey, M.gable(roofKey, Fr, d0, d1, -half, half, ye, ye + rise, 0.12), Fr, true);
}
// open segmental pediment (a parabolic cap) slab on facade Ff
function segPed(M, key, Ff, half, d0, d1, y, rise, seg = 8) {
  const P = (s, d, yy) => { const q = Ff.w(s, d); return [q[0], yy, q[1]]; }, top = [];
  for (let i = 0; i <= seg; i++) { const s = -half + 2 * half * i / seg; top.push([s, y + rise * (1 - (s / half) ** 2)]); }
  const front = [P(-half, d1, y), P(half, d1, y), ...top.slice().reverse().map(([s, yy]) => P(s, d1, yy))];
  M.fan(key, front, [Ff.v[0], 0, Ff.v[1]]);
  M.fan(key, [P(-half, d0, y), P(half, d0, y), ...top.slice().reverse().map(([s, yy]) => P(s, d0, yy))], [-Ff.v[0], 0, -Ff.v[1]]);
  for (let i = 0; i < seg; i++) M.quad(key, P(top[i][0], d0, top[i][1]), P(top[i + 1][0], d0, top[i + 1][1]), P(top[i + 1][0], d1, top[i + 1][1]), P(top[i][0], d1, top[i][1]), [0, 1, 0]);
}
// engaged giant-order columns along edge e (s0..s1), proud d of the wall
function colonnade(M, e, o) {
  const s0 = o.s0 ?? 0.8, s1 = (o.s1 ?? e.l - 0.8), n = Math.max(2, Math.round((s1 - s0) / o.pitch) + 1);
  for (let i = 0; i < n; i++) {
    const s = s0 + (s1 - s0) * i / (n - 1), P = [e.a[0] + e.t[0] * s + e.n[0] * o.d, e.a[1] + e.t[1] * s + e.n[1] * o.d], r = o.r, Fc = frame(P, e.t);
    M.cylinder(o.key, P[0], P[1], r, r * 0.86, o.y0 + 0.35, o.y1 - 0.4, o.sides ?? 8, false);
    M.box(o.cap || o.key, Fc, -r * 1.35, r * 1.35, -r * 1.35, r * 1.35, o.y0, o.y0 + 0.35);
    M.box(o.cap || o.key, Fc, -r * 1.45, r * 1.45, -r * 1.45, r * 1.45, o.y1 - 0.4, o.y1);
  }
}
// a capped tower: box walls with trim bands, paired openings, then a dome (or spire) and finial
function capTower(M, c, u, h, base, y0, y1, o) {
  const Ft = frame(c, u), ring = [Ft.w(-h, -h), Ft.w(h, -h), Ft.w(h, h), Ft.w(-h, h)];
  M.wallRing(o.wall, ring, base, y1); band(M, o.trim, ring, y1 - 0.7, 0.7, 0.22);
  for (let k = 1; k <= (o.bands ?? 2); k++) band(M, o.trim, ring, y0 + (y1 - y0) * k / ((o.bands ?? 2) + 1), 0.25, 0.1);
  for (const e of edgesOf(ring)) {
    const m = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2], kind = o.kind || 'round';
    M.arch(o.trim, [m[0], y0 + 0.3, m[1]], e.t, e.n, 1.5, 4.1, kind, 0.03); M.arch(KEYS.dark, [m[0], y0 + 0.5, m[1]], e.t, e.n, 1.1, 3.7, kind, 0.06);
    if (o.low) M.arch(KEYS.glass, [m[0], y0 - o.low, m[1]], e.t, e.n, 1.0, 2.2, kind, 0.05);
  }
  return Ft;
}

// ---- 1. Treasury Building (1886-1928): four-storey sandstone block on a porphyry plinth, arcades (recessed loggias, two
// tiers) on the NE / NW / SW faces, corner pavilions, central towers a storey higher under a pediment. L10 finish: the
// heights follow the sources (main cornice top +16.6, parapet +17.8, pavilions +20.1, tower cornice +19.5, apex ~+23.1 over the
// floor datum y0), the stone reads in two stages (Highfields greyer buff = stages 1/2: William, Elizabeth and the first
// ~58 m of George; Helidon warmer = stage 3: the rest of George and Queen St), the arcades are 3.2 m deep loggias.
// ([P] = measured from a single photo of the Elizabeth St face, +-2 m; the recess depth is inferred.)
function bandEdge(M, key, e, y, h, d) {
  const o = (p, k) => [p[0] + e.n[0] * k, p[1] + e.n[1] * k], A = o(e.a, d), B = o(e.b, d), ex = (p, s) => [p[0] + e.t[0] * s, p[1] + e.t[1] * s], A2 = ex(A, -d), B2 = ex(B, d);
  M.quad(key, [A2[0], y, A2[1]], [B2[0], y, B2[1]], [B2[0], y + h, B2[1]], [A2[0], y + h, A2[1]], [e.n[0], 0, e.n[1]]);
  M.quad(key, [e.a[0], y + h, e.a[1]], [e.b[0], y + h, e.b[1]], [B2[0], y + h, B2[1]], [A2[0], y + h, A2[1]], [0, 1, 0]);
  M.quad(key, [e.a[0], y, e.a[1]], [e.b[0], y, e.b[1]], [B2[0], y, B2[1]], [A2[0], y, A2[1]], [0, -1, 0]);
}
function treasury(L, byId) {
  const M = meshSet(), ids = new Set(), roof = KEYS.iron('#55585a'), por = KEYS.granite('#8a7d78'), inside = KEYS.render('#b3a688'), shade = KEYS.stone('#6e6556');
  // the drawn ground (terrain + the surface lift): the level's own groundY; an export level without it gets the same sum
  const gnd = L.groundY ? L.groundY : (x, z) => L.terrainY(x, z) + (L.maskAt && L.groundField ? [0, L.groundField.lift.road, L.groundField.lift.walk, L.groundField.lift.path, L.groundField.lift.ballast][L.maskAt(x, z)] || 0 : 0);
  const ST = {
    1: { wall: KEYS.stone('#cdbf9f'), base: KEYS.stone('#c2b392'), trim: KEYS.stone('#ddd0b3') },    // Highfields (stages 1/2)
    3: { wall: KEYS.stone('#dcc597'), base: KEYS.stone('#cfb98a'), trim: KEYS.stone('#e6d7b0') },    // Helidon (stage 3)
  };
  for (const b of byId.get(7772386) || []) {
    ids.add(b.id);
    const E = edgesOf(b.ring), y0 = b.y0, gY = (p) => gnd(p[0], p[1]);
    const extreme = (f) => b.ring.reduce((m, p) => (f(p) > f(m) ? p : m), b.ring[0]);
    const EC = extreme((p) => p[0]), WC = extreme((p) => -p[0]), SC = extreme((p) => p[1]), NC = extreme((p) => -p[1]);
    // which stone: William / Elizabeth faces and the first ~58 m of George from the east corner are stage 1/2, the rest stage 3
    const stageOf = (e, u) => {
      const p = [e.a[0] + e.t[0] * u, e.a[1] + e.t[1] * u];
      if (dotE(e, D_NE) > 0.5) return Math.hypot(p[0] - EC[0], p[1] - EC[1]) <= 58 ? 1 : 3;
      if (dotE(e, D_NW) > 0.5) return Math.hypot(p[0] - WC[0], p[1] - WC[1]) < 12 ? 1 : 3;
      return 1;
    };
    const mains = new Map();   // arcade run edge (the longest edge per arcaded face) -> its direction
    for (const dir of [D_NE, D_NW, D_SW]) { const es = E.filter((e) => dotE(e, dir) > 0.9 && e.l >= 14), m = es.reduce((a, e) => (!a || e.l > a.l ? e : a), null); if (m) mains.set(m, dir); }
    const mainA = new Set([...mains.keys()].map((e) => e.a));
    const ptop = (p) => Math.max(b.base + 0.3, Math.min(y0 + 0.9, gY(p) + 0.8));   // porphyry plinth: <= 0.9 m, never more than 0.8 m over the ground
    const OB = (key, p, t, n, u0, u1, d0, d1, ya, yb, o) => { const F = frame(p, t), s = F.v[0] * n[0] + F.v[1] * n[1] > 0 ? 1 : -1; M.box(key, F, u0, u1, s > 0 ? d0 : -d1, s > 0 ? d1 : -d0, ya, yb, o); };
    for (const e of E) {
      const st = ST[stageOf(e, e.l / 2)], run = mains.has(e), q = [e.n[0], 0, e.n[1]];
      const wl = (key, ya, yb, yc, yd) => M.quad(key, [e.a[0], ya, e.a[1]], [e.b[0], yb, e.b[1]], [e.b[0], yd, e.b[1]], [e.a[0], yc, e.a[1]], q);
      wl(por, b.base, b.base, ptop(e.a), ptop(e.b));
      wl(st.base, ptop(e.a), ptop(e.b), y0 + 3.4, y0 + 3.4);
      if (run) wl(st.wall, y0 + 12.5, y0 + 12.5, y0 + 15.4, y0 + 15.4); else wl(st.wall, y0 + 3.4, y0 + 3.4, y0 + 15.4, y0 + 15.4);
      if (e.l >= 3) {
        for (const y of [y0 + 1.8, y0 + 2.6]) bandEdge(M, st.base, e, y, 0.14, 0.07);
        if (!run) { bandEdge(M, st.trim, e, y0 + 3.4, 0.25, 0.1); bandEdge(M, st.trim, e, y0 + 8.2, 0.3, 0.12); bandEdge(M, st.trim, e, y0 + 12.5, 0.3, 0.12); }
      }
      bandEdge(M, st.trim, e, y0 + 15.4, 1.2, 0.5);   // main cornice (+15.4..16.6)
      bandEdge(M, st.wall, e, y0 + 16.6, 1.1, 0.1);   // plain parapet; piers on the pilaster lines and ball finials
      const nb = Math.max(1, Math.round(e.l / 4.2)), pitch = e.l / nb;
      if (e.l >= 3) for (let k = e.l >= 9 ? 0 : 1; k <= (e.l >= 9 ? nb : nb - 1); k++) {
        const p = [e.a[0] + e.t[0] * k * pitch, e.a[1] + e.t[1] * k * pitch];
        OB(st.trim, p, e.t, e.n, -0.25, 0.25, -0.05, 0.45, y0 + 16.6, y0 + 18.1);
        M.cylinder(st.trim, p[0] + e.n[0] * 0.2, p[1] + e.n[1] * 0.2, 0.23, 0.02, y0 + 18.1, y0 + 18.55, 6, true);
      }
    }
    M.cap(roof, b.ring, y0 + 16.62);   // (stage 3: dark flat membrane roof; the stage 1/2 hipped iron roofs are hidden behind the parapet)
    // windows: pairs of round-headed lights under one hood per bay on the plain walls (the arcade runs have French doors in the loggia), square basement pairs, small square attic pairs
    const win = (o) => { for (const s of [1, 3]) windows(M, b.ring, { ...o, surround: ST[s].trim, minEdge: 4, bay: 4.2, skip: (e) => stageOf(e, e.l / 2) !== s || (o.noRun && mainA.has(e.a)) }); };
    win({ y0, fh: 3.4, storeys: 1, glass: KEYS.dark, kind: 'flat', pair: true, w: 0.85, h: 1.1, sill: 1.5 });
    win({ y0: y0 + 3.4, fh: 4.8, storeys: 1, glass: KEYS.dark, kind: 'round', pair: true, hood: true, w: 1.0, h: 3.0, sill: 1.1, noRun: true });
    win({ y0: y0 + 8.2, fh: 4.3, storeys: 1, glass: KEYS.dark, kind: 'round', pair: true, hood: true, w: 1.0, h: 2.7, sill: 0.8, noRun: true });
    win({ y0: y0 + 12.5, fh: 2.9, storeys: 1, glass: KEYS.glass, kind: 'flat', pair: true, w: 0.9, h: 1.4, sill: 0.6 });
    // corner pavilions (+2.3 m over the main block): the wall rises to a heavier cornice and a pierced balustrade with urns
    const pavs = [];
    for (const cv of [EC, SC, NC, WC]) {
      const iO = E.findIndex((e) => e.a === cv), iI = (iO - 1 + E.length) % E.length;
      let rem = 10.5; for (let k = iI; rem > 0.5; k = (k - 1 + E.length) % E.length) { const e = E[k], w = Math.min(e.l, rem); if (e.l >= 1.5) pavs.push([e, e.l - w, e.l, false]); rem -= e.l; }
      rem = 10.5; for (let k = iO; rem > 0.5; k = (k + 1) % E.length) { const e = E[k], w = Math.min(e.l, rem); if (e.l >= 1.5) pavs.push([e, 0, w, true]); rem -= e.l; }
    }
    for (const [e, uA, uB, atCorner] of pavs) {
      const S = ST[stageOf(e, (uA + uB) / 2)], at = (u) => [e.a[0] + e.t[0] * u, e.a[1] + e.t[1] * u];
      OB(S.wall, at(uA), e.t, e.n, 0, uB - uA, -2.5, 0, y0 + 15.4, y0 + 17.7, { top: false });
      OB(S.trim, at(uA), e.t, e.n, -0.1, uB - uA + 0.1, -2.5, 0.5, y0 + 17.7, y0 + 18.9);
      OB(S.trim, at(uA), e.t, e.n, 0, uB - uA, 0.05, 0.45, y0 + 18.9, y0 + 19.15); OB(S.trim, at(uA), e.t, e.n, 0, uB - uA, 0.05, 0.45, y0 + 19.9, y0 + 20.1);
      const nbal = Math.max(2, Math.round((uB - uA) / 0.6));
      for (let k = 0; k <= nbal; k++) { const p = at(uA + (uB - uA) * k / nbal); M.cylinder(S.trim, p[0] + e.n[0] * 0.25, p[1] + e.n[1] * 0.25, 0.1, 0.1, y0 + 19.15, y0 + 19.9, 4, false); }
      const pos = [uB === e.l && !atCorner ? null : uB, (uA + uB) / 2, uA === 0 && atCorner ? uA : (uA === 0 ? null : uA)].filter((u) => u !== null);
      for (const u of [uA, (uA + uB) / 2, uB]) {
        if (u === uB && !atCorner && uB === e.l) continue;   // (the corner end is drawn once, by the outgoing edge)
        const p = at(u); OB(S.trim, p, e.t, e.n, -0.3, 0.3, 0.0, 0.6, y0 + 18.9, y0 + 20.1);
        const cx = p[0] + e.n[0] * 0.3, cz = p[1] + e.n[1] * 0.3;
        M.cylinder(S.trim, cx, cz, 0.2, 0.3, y0 + 20.1, y0 + 20.5, 8, false); M.cylinder(S.trim, cx, cz, 0.3, 0.1, y0 + 20.5, y0 + 21.05, 8, true);
      }
      void pos;
    }
    // arcade faces: two-tier recessed loggias between the pavilions, the centre tower, the Queen St flight of steps
    const efl = (e) => { const f = frame(e.a, e.t); return f.v[0] * e.n[0] + f.v[1] * e.n[1] >= 0 ? { F: f, flip: false } : { F: frame(e.b, [-e.t[0], -e.t[1]]), flip: true }; };
    const BAY = 4.2, TH = 8.4, DEP = 3.2, PIER = 1.2, N = 6;
    for (const [e, dir] of mains) {
      const { F: Fe, flip } = efl(e), l = e.l, mid = l / 2, nrm = [Fe.v[0], 0, Fe.v[1]];
      const gmin = Math.min(...[0, 0.5, 1].map((k) => gnd(...Fe.w(l * k, 1)))) - 0.6, stg = (u) => ST[stageOf(e, flip ? l - u : u)];
      const P = (u, v, y) => { const q = Fe.w(u, v); return [q[0], y, q[1]]; };
      for (const [r0, r1] of [[PIER / 2, mid - TH], [mid + TH, l - PIER / 2]]) {
        const nb = Math.max(1, Math.round((r1 - r0) / BAY)), bw = (r1 - r0) / nb, hw = (bw - PIER) / 2, S = stg((r0 + r1) / 2);
        for (let k = 0; k <= nb; k++) { const u = r0 + k * bw; M.box(S.wall, Fe, u - PIER / 2, u + PIER / 2, -DEP, 0, y0 + 3.4, y0 + 12.5, { top: false }); }
        M.quad(inside, P(r0, -DEP, y0 + 3.4), P(r1, -DEP, y0 + 3.4), P(r1, -DEP, y0 + 12.5), P(r0, -DEP, y0 + 12.5), nrm);   // back wall (lined render)
        M.fan(por, [P(r0, -DEP, y0 + 3.4), P(r1, -DEP, y0 + 3.4), P(r1, 0, y0 + 3.4), P(r0, 0, y0 + 3.4)], [0, 1, 0]);               // loggia floor
        M.box(shade, Fe, r0, r1, -DEP, -0.6, y0 + 7.95, y0 + 8.4, { bottom: true }); M.box(S.trim, Fe, r0, r1, -0.6, 0.15, y0 + 7.9, y0 + 8.5);
        M.box(shade, Fe, r0, r1, -DEP, -0.6, y0 + 12.3, y0 + 12.6, { bottom: true }); M.box(S.trim, Fe, r0, r1, -0.6, 0.15, y0 + 12.3, y0 + 12.8);
        M.box(S.base, Fe, r0, r1, -0.5, -0.15, y0 + 8.5, y0 + 9.4);   // the upper tier's balustrade
        for (let k = 0; k < nb; k++) {
          const c = r0 + (k + 0.5) * bw;
          for (const [yc, yl, yd, hd] of [[y0 + 7.7, y0 + 7.9, y0 + 3.5, 3.9], [y0 + 12.0, y0 + 12.3, y0 + 8.6, 3.4]]) {
            const ys = yc - hw, ya = (s) => ys + Math.sqrt(Math.max(0, hw * hw - s * s));
            for (let i = 0; i < N * 2; i++) {
              const s0 = -hw + hw * i / N, s1 = -hw + hw * (i + 1) / N, y_0 = ya(s0), y_1 = ya(s1), sm = (s0 + s1) / 2;
              M.quad(S.wall, P(c + s0, 0, y_0), P(c + s1, 0, y_1), P(c + s1, 0, yl), P(c + s0, 0, yl), nrm);
              M.quad(S.trim, P(c + s0, 0, y_0), P(c + s1, 0, y_1), P(c + s1, -0.6, y_1), P(c + s0, -0.6, y_0), [-Fe.u[0] * sm, ys - (y_0 + y_1) / 2, -Fe.u[1] * sm]);
            }
            M.arch(S.trim, P(c, -DEP, yd), Fe.u, Fe.v, 2.5, hd + 0.2, 'round', 0.03); M.arch(KEYS.dark, P(c, -DEP, yd + 0.05), Fe.u, Fe.v, 2.2, hd, 'round', 0.06);
          }
        }
      }
      // central tower (one storey higher than the main block)
      const mp = Fe.w(mid, 0), Ft = frame(mp, [Fe.v[1], -Fe.v[0]]), nw = dir === D_NW, rise = nw ? 3.6 : 2.6, T = 2.4, S = stg(mid), yt = y0 + 19.5, pt0 = Math.max(gmin + 0.4, Math.min(y0 + 0.9, gnd(...Ft.w(0, T)) + 0.8));
      M.box(por, Ft, -TH - 0.05, TH + 0.05, -2, T + 0.05, gmin, pt0, { top: false });
      M.box(S.base, Ft, -TH, TH, -2, T, pt0, y0 + 3.4, { top: false });
      M.box(S.wall, Ft, -TH, TH, -4, T, y0 + 3.4, yt, { top: false });
      M.box(S.trim, Ft, -TH - 0.4, TH + 0.4, -4, T + 0.5, yt - 1.2, yt);
      for (const [y, h] of [[y0 + 3.4, 0.25], [y0 + 8.2, 0.35], [y0 + 12.5, 0.35]]) M.box(S.trim, Ft, -TH - 0.2, TH + 0.2, -4, T + 0.2, y, y + h);
      if (!nw) segPed(M, S.wall, Ft, TH + 0.4, -4, T + 0.5, yt, rise); else pediment(M, roof, S.wall, S.trim, Ft, TH + 0.4, -4, T + 0.5, yt, rise);
      const colE = { a: Ft.w(-TH, 0), t: Ft.u, n: Ft.v, l: 2 * TH };
      colonnade(M, colE, { s0: 1.5, s1: 2 * TH - 1.5, pitch: 4.6, d: T + 0.5, r: 0.5, y0: y0 + 3.6, y1: yt - 1.2, key: S.trim, cap: S.trim, sides: 10 });
      for (const s of [-4.6, 0, 4.6]) {
        const q = Ft.w(s, T + 0.04);
        for (const [yy, w, h, kind, key] of [[y0 + 3.7, 2.4, 4.2, 'round', KEYS.dark], [y0 + 8.9, 2.4, 3.4, 'round', KEYS.glass], [y0 + 13.4, 1.8, 3.2, 'round', KEYS.glass]]) {
          M.arch(S.trim, [q[0], yy - 0.1, q[1]], Ft.u, Ft.v, w + 0.4, h + 0.3, kind, 0.01); M.arch(key, [q[0], yy, q[1]], Ft.u, Ft.v, w, h, kind, 0.03);
        }
      }
      if (nw) {   // the Queen St flight: granite steps across the three doorways
        const g = gnd(...Ft.w(0, T + 3)), rs = y0 + 3.6 - g, n = Math.max(3, Math.min(14, Math.ceil(rs / 0.17)));
        for (let k = 0; k < n; k++) M.box(por, Ft, -6.8, 6.8, T, T + 0.45 * (n - k), g - 0.4, g + rs * (k + 1) / n);
      }
    }
  }
  return { key: 'treasury', name: 'Treasury Building', ids, M };
}

// ---- 2. Land Administration Building (1905-06, Edwardian Baroque): rusticated two-storey base, giant Ionic colonnade
// over two storeys on the Queens Gardens / George / William faces, pavilions with open segmental pediments
function lands(L, byId) {
  const M = meshSet(), ids = new Set(), sand = KEYS.stone('#d8c4a0'), trim = KEYS.stone('#e5d7b8'), col = KEYS.stone('#f3ecd8'), rust = KEYS.stone('#cdb88f'), gran = KEYS.granite('#7f7b78'), roof = KEYS.iron('#7d7f80');
  for (const b of byId.get(20588068) || []) {
    ids.add(b.id);
    const F = obbFrame(b.ring), E = edgesOf(b.ring), y0 = b.y0, top = y0 + 24, yc0 = y0 + 10, yc1 = y0 + 20.8;
    M.wallRing(gran, b.ring, b.base, y0 + 1);
    M.wallRing(rust, b.ring, y0 + 1, yc0);
    M.wallRing(sand, b.ring, yc0, top);
    for (let y = y0 + 2.5; y < yc0 - 0.5; y += 1.5) bandE(M, rust, E, y, 0.12, 0.06, 3);
    bandE(M, trim, E, yc0, 0.35, 0.18, 3); bandE(M, trim, E, yc1, 1.2, 0.9, 3); bandE(M, trim, E, top - 1.0, 1.0, 0.45, 0); bandE(M, trim, E, top, 0.15, 0.1, 0);
    const main = (e) => e.l > 6 && (dotE(e, D_NW) > 0.7 || dotE(e, D_NE) > 0.7 || dotE(e, D_SW) > 0.7);
    // ground floors: round-headed openings; colonnaded floors: recessed balcony openings behind the columns
    windows(M, b.ring, { y0: y0 + 1.2, fh: 4.4, storeys: 2, glass: KEYS.glass, surround: trim, kind: 'round', w: 1.5, h: 3.2, sill: 0.4, bay: 3.6, minEdge: 3.6 });
    windows(M, b.ring, { y0: yc0 + 0.6, fh: 5.2, storeys: 2, glass: KEYS.dark, surround: trim, kind: 'flat', w: 1.7, h: 3.7, sill: 0.4, bay: 3.6, minEdge: 3.6, skip: (e) => !main(e) });
    windows(M, b.ring, { y0: yc0 + 0.6, fh: 5.2, storeys: 2, glass: KEYS.glass, surround: trim, kind: 'flat', w: 1.4, h: 3.0, sill: 0.4, bay: 3.8, minEdge: 3.6, skip: (e) => main(e) });
    for (const e of E) if (main(e)) {
      colonnade(M, e, { pitch: 3.6, d: 0.95, r: 0.42, y0: yc0 + 0.35, y1: yc1, key: col, cap: trim, s0: 1.2, s1: e.l - 1.2 });
      M.quad(trim, [e.a[0] + e.n[0] * 0.5, y0 + 15.4, e.a[1] + e.n[1] * 0.5], [e.b[0] + e.n[0] * 0.5, y0 + 15.4, e.b[1] + e.n[1] * 0.5], [e.b[0] + e.n[0] * 0.5, y0 + 15.9, e.b[1] + e.n[1] * 0.5], [e.a[0] + e.n[0] * 0.5, y0 + 15.9, e.a[1] + e.n[1] * 0.5], [e.n[0], 0, e.n[1]]);
    }
    M.cap(roof, b.ring, top + 0.05);
    for (const [dir, w, pr] of [[D_NW, 7, 2], [D_NE, 5.5, 1.5], [D_SW, 5.5, 1.5]]) {
      const Ff = faceF(b.ring, F, dir);
      M.box(sand, Ff, -w, w, -3, pr, b.base + 0.5, top, { top: false });
      M.box(rust, Ff, -w - 0.2, w + 0.2, -3, pr + 0.2, y0 + 1, yc0);
      for (const s of [-w + 1.3, -w / 3, w / 3, w - 1.3]) colonnade(M, { a: Ff.w(s, 0), t: Ff.u, n: Ff.v, l: 0.01 }, { pitch: 1, d: pr + 0.3, r: 0.42, y0: yc0 + 0.35, y1: yc1, key: col, cap: trim, s0: 0, s1: 0.01 });
      segPed(M, trim, Ff, w + 0.4, -1, pr + 0.9, top, 3.2);
      const dc = Ff.w(0, pr + 0.02); M.arch(KEYS.dark, [dc[0], y0 + 1.3, dc[1]], Ff.u, Ff.v, 2.6, 4.8, 'round', 0.08);
      // the sculpture group (mining and agriculture): a few blocks on the pediment
      for (const s of [-w / 2, 0, w / 2]) M.box(trim, frame(Ff.w(s, 0.9), Ff.u), -0.5, 0.5, -0.4, 0.4, top + 2.2 * (1 - (s / (w + 0.4)) ** 2) + 0.1, top + 2.2 * (1 - (s / (w + 0.4)) ** 2) + 1.6);
    }
  }
  return { key: 'lands_admin', name: 'Land Administration Building', ids, M };
}

// ---- 3. Customs House (1886-89, Charles McLay): two-storey cream render on a stone basement with round-arched windows, a
// balustraded parapet round a low hipped corrugated-iron roof (the 1906 / 1940s roof; the original was flat), Corinthian
// porticoes (two storeys, columns before a recessed iron-balustraded balcony) under pediments on the middle bay of each long
// side and the Queen St (SW) end, and the semicircular river end carrying a low drum with small oculi and the verdigris copper
// dome. No chimneys (removed 1947). [L27: QHR text via Wikipedia + the Commons river-facade photo; column count, pediment
// rise and the drum height are read off that photo]
function custBalus(M, key, e, s0, s1, d, y, h) {
  if (s1 - s0 < 0.8) return;
  const n = Math.max(1, Math.round((s1 - s0) / 0.95)), m = (s0 + s1) / 2, Fm = ef(e, m, d), hw = (s1 - s0) / 2;
  M.box(key, Fm, -hw, hw, -0.14, 0.14, y, y + 0.25);
  M.box(key, Fm, -hw, hw, -0.12, 0.12, y + h - 0.15, y + h);
  for (let i = 0; i < n; i++) M.box(key, ef(e, s0 + (s1 - s0) * (i + 0.5) / n, d), -0.07, 0.07, -0.07, 0.07, y + 0.25, y + h - 0.15, { top: false });
}
// a two-storey Corinthian portico on edge e centred at s = sc: n columns at `pitch`, podium and balcony slab, iron balustrade
// between the columns at the upper floor, entablature and a triangular pediment over it
function custPortico(M, e, sc, o) {
  const { n, pitch, d, y0, yb, top, wallK, baseK, ci } = o, half = (n - 1) * pitch / 2, Fm = ef(e, sc, 0);
  colonnade(M, e, { pitch, d, r: o.r ?? 0.45, y0: y0 + 3.3, y1: y0 + 11.7, key: wallK, s0: sc - half, s1: sc + half, sides: 10 });
  M.box(baseK, Fm, -half - 0.9, half + 0.9, 0, d + 0.5, yb, y0 + 3.3);                          // the stone podium (and steps' top)
  M.box(wallK, Fm, -half - 0.8, half + 0.8, 0, d + 0.4, y0 + 7.15, y0 + 7.4);                   // upper balcony slab
  for (const sg of [1, -1]) {                                                                   // cast-iron balustrade (both faces)
    const P = (s, y) => eP(e, sc + s, d, y), nn = [e.n[0] * sg, 0, e.n[1] * sg];
    M.quad(ci, P(-half, y0 + 7.4), P(half, y0 + 7.4), P(half, y0 + 8.4), P(-half, y0 + 8.4), nn);
  }
  M.box(wallK, Fm, -half - 0.7, half + 0.7, -0.05, d + 0.55, y0 + 11.7, top);                   // entablature
  pediment(M, wallK, wallK, wallK, Fm, half + 0.6, -0.1, d + 0.65, top, o.rise);
  M.box(baseK, Fm, -half * 0.45, half * 0.45, d + 0.4, d + 0.7, top + 0.25, top + o.rise * 0.6);   // the relief in the tympanum
}
function customs(L, byId) {
  const M = meshSet(), ids = new Set(), wall = KEYS.render('#e2d3b2'), trim = KEYS.render('#efe6d2'), base0 = KEYS.stone('#a89677'), cop = KEYS.copper('#6aa595'), roof = KEYS.iron('#8f969a');
  for (const b of byId.get(26253545) || []) {
    ids.add(b.id);
    const F = obbFrame(b.ring), E = edgesOf(b.ring), y0 = b.y0, top = y0 + 13, long = F.u;
    const side = (e) => e.l > 6 && Math.abs(e.n[0] * long[0] + e.n[1] * long[1]) < 0.4;
    M.wallRing(base0, b.ring, b.base, y0 + 3);
    M.wallRing(wall, b.ring, y0 + 3, top);
    bandE(M, trim, E, y0 + 3, 0.3, 0.12, 2); bandE(M, trim, E, y0 + 7.4, 0.3, 0.1, 2); bandE(M, trim, E, top - 0.9, 0.9, 0.45, 0); bandE(M, trim, E, top, 0.2, 0.15, 0);
    windows(M, b.ring, { y0: y0 + 3.4, fh: 4.4, storeys: 2, glass: KEYS.dark, surround: trim, kind: 'flat', w: 1.6, h: 3.1, sill: 0.3, bay: 3.5, minEdge: 3.5, skip: (e) => !side(e) });
    windows(M, b.ring, { y0: y0 + 3.4, fh: 4.4, storeys: 2, glass: KEYS.glass, surround: trim, kind: 'round', w: 1.2, h: 2.8, sill: 0.4, bay: 3.2, minEdge: 3.2, skip: (e) => side(e) });
    windows(M, b.ring, { y0: y0 - 0.4, fh: 2, storeys: 1, glass: KEYS.dark, surround: base0, kind: 'round', w: 1.0, h: 1.7, sill: 0.4, bay: 3.5, minEdge: 3.5 });   // the basement's arched windows
    // porticoes: the middle segment of each long side, and the SW (Queen St) end
    const pc = new Map(), ci = KEYS.castIron, pk = { y0, yb: b.base, top, wallK: trim, baseK: base0, ci };
    for (const sg of [1, -1]) {
      const es = E.filter((e) => side(e) && Math.sign(e.n[0] * F.v[0] + e.n[1] * F.v[1]) === sg).sort((p, q) => ((p.a[0] + p.b[0]) * long[0] + (p.a[1] + p.b[1]) * long[1]) - ((q.a[0] + q.b[0]) * long[0] + (q.a[1] + q.b[1]) * long[1]));
      const e = es[Math.floor(es.length / 2)]; if (!e) continue;
      pc.set(e, [e.l / 2 - 5.9, e.l / 2 + 5.9]); custPortico(M, e, e.l / 2, { ...pk, n: 6, pitch: 2.0, d: 1.5, rise: 2.3 });
    }
    const se = E.filter((e) => e.l > 18 && dotE(e, D_SW) > 0.7).sort((p, q) => q.l - p.l)[0];
    if (se) { pc.set(se, [se.l / 2 - 8.3, se.l / 2 + 8.3]); custPortico(M, se, se.l / 2, { ...pk, n: 4, pitch: 4.6, d: 1.0, rise: 2.8, r: 0.5 }); }
    // the balustraded parapet round the roof (broken where a pediment stands)
    for (const e of E) {
      if (e.l < 2) continue;
      const r = pc.get(e);
      if (r) { custBalus(M, trim, e, 0.2, r[0], 0.2, top + 0.2, 1.0); custBalus(M, trim, e, r[1], e.l - 0.2, 0.2, top + 0.2, 1.0); }
      else custBalus(M, trim, e, 0.2, e.l - 0.2, 0.2, top + 0.2, 1.0);
    }
    M.cap(roof, b.ring, top + 0.05);
    const dir = F.u[0] * D_NE[0] + F.u[1] * D_NE[1] > 0 ? 1 : -1, dc = F.w(dir * (F.hu - 12), 0), R = 5.6, yd = top + 1.2, hd = 3.4;
    // the low hipped corrugated-iron roof behind the parapet, stopping short of the drum
    const hu0 = dir > 0 ? -F.hu + 2 : -(F.hu - 19.5), hu1 = dir > 0 ? F.hu - 19.5 : F.hu - 2;
    M.hip(roof, F, hu0, hu1, -(F.hv - 3), F.hv - 3, top + 0.05, top + 2.0, 0);
    M.cylinder(wall, dc[0], dc[1], R, R, top, yd + hd, 24, false, 0.2);
    for (let i = 0; i < 8; i += 1) { const a = 0.2 + (i + 0.5) / 8 * 6.2832, n = [Math.cos(a), Math.sin(a)]; M.arch(KEYS.dark, [dc[0] + n[0] * (R * 0.99 + 0.02), yd + 1.0, dc[1] + n[1] * (R * 0.99 + 0.02)], [-n[1], n[0]], n, 0.9, 1.3, 'round', 0.06); }
    M.cylinder(trim, dc[0], dc[1], R + 0.5, R + 0.5, yd + hd, yd + hd + 0.35, 24, true, 0.2);
    M.dome(cop, dc[0], dc[1], R + 0.2, yd + hd + 0.3, 5.0, 20, 4, 1.3);
    M.cylinder(KEYS.glass, dc[0], dc[1], 1.0, 1.0, yd + hd + 5.1, yd + hd + 6.2, 8, false);
    M.dome(cop, dc[0], dc[1], 1.2, yd + hd + 6.2, 1.2, 8, 2, 0);
    M.cylinder(cop, dc[0], dc[1], 0.08, 0.04, yd + hd + 7.3, yd + hd + 9.0, 4, true);   // the finial
  }
  return { key: 'customs_house', name: 'Customs House', ids, M };
}

// ---- 4. General Post Office (1872 / 1879 / 1908): two tall storeys of freestone with deep arcaded verandahs to
// Queen St, a central pedimented bay carrying the clock (no tower: the sources do not show one)
function gpo(L, byId) {
  const M = meshSet(), ids = new Set(), sand = KEYS.stone('#ddcdae'), trim = KEYS.stone('#ece2cc'), gran = KEYS.granite('#8a8581'), roof = KEYS.iron('#8f969a');
  for (const b of byId.get(17252786) || []) {
    ids.add(b.id);
    const F = obbFrame(b.ring), E = edgesOf(b.ring), y0 = b.y0, top = y0 + 14;
    M.wallRing(gran, b.ring, b.base, y0 + 1.2);
    M.wallRing(sand, b.ring, y0 + 1.2, top);
    bandE(M, trim, E, y0 + 6.9, 0.35, 0.15, 3); bandE(M, trim, E, top - 1.6, 1.6, 0.45, 0); bandE(M, trim, E, top, 0.15, 0.1, 0);
    const front = (e) => dotE(e, D_NW) > 0.7;
    windows(M, b.ring, { y0: y0 + 1.4, fh: 5.8, storeys: 1, glass: KEYS.dark, surround: trim, kind: 'round', w: 3.0, h: 4.8, sill: 0.1, bay: 4.5, minEdge: 4, skip: (e) => !front(e) });
    windows(M, b.ring, { y0: y0 + 7.4, fh: 5.0, storeys: 1, glass: KEYS.dark, surround: trim, kind: 'round', w: 3.0, h: 4.2, sill: 0.1, bay: 4.5, minEdge: 4, skip: (e) => !front(e) });
    windows(M, b.ring, { y0: y0 + 1.6, fh: 5.8, storeys: 2, glass: KEYS.glass, surround: trim, kind: 'round', w: 1.5, h: 3.6, sill: 0.8, bay: 4.3, minEdge: 4, skip: (e) => front(e) });
    for (const e of E) if (front(e) && e.l > 8) {   // verandah piers between the arches
      const nb = Math.max(1, Math.floor(e.l / 4.5)), pitch = e.l / nb;
      for (let i = 0; i <= nb; i++) { const s = Math.min(e.l - 0.3, Math.max(0.3, i * pitch)); M.box(trim, frame([e.a[0] + e.t[0] * s + e.n[0] * 0.2, e.a[1] + e.t[1] * s + e.n[1] * 0.2], e.t), -0.3, 0.3, -0.2, 0.25, y0 + 1.2, top - 1.6, { top: false }); }
    }
    M.cap(roof, b.ring, top + 0.05);
    const Ff = faceF(b.ring, F, D_NW), half = 4.6;
    M.box(sand, Ff, -half, half, -2, 1.2, b.base + 0.5, top, { top: false });
    M.box(trim, Ff, -half - 0.3, half + 0.3, -2, 1.5, top - 1.6, top + 0.3);
    pediment(M, roof, sand, trim, Ff, half + 0.3, -2, 1.5, top + 0.3, 3.5);
    const cc = Ff.w(0, 1.55); M.arch(KEYS.render('#f2efe2'), [cc[0], top + 0.9, cc[1]], Ff.u, Ff.v, 2.2, 2.2, 'round', 0.02);
    const dc = Ff.w(0, 1.25); M.arch(KEYS.dark, [dc[0], y0 + 1.3, dc[1]], Ff.u, Ff.v, 3.4, 5.6, 'round', 0.05);
    for (let k = 0; k < 8; k++) M.box(trim, frame(Ff.w(0, 2.2 + k * 0.01), Ff.u), -half + 0.2, half - 0.2, 0, 0.5, b.base + 0.5 + (y0 + 1.2 - b.base) * k / 8, b.base + 0.5 + (y0 + 1.2 - b.base) * (k + 1) / 8);
  }
  return { key: 'gpo', name: 'General Post Office', ids, M };
}

// ---- 5. Old Museum (1891, Addison): red-brick Indo-Saracenic / Federation Romanesque, cream polychrome bands, an
// arched portico with a terracotta frieze to Gregory Terrace, corner towers with domed caps, tiled gables
function oldMuseum(L, byId) {
  const M = meshSet(), ids = new Set(), brick = KEYS.brick('#a0503a'), trim = KEYS.render('#e3d3b3'), tile = KEYS.tile('#c0603f'), roofK = KEYS.roofT('#a87a46'), gran = KEYS.stone('#8f7f70');
  for (const b of byId.get(27150587) || []) {
    ids.add(b.id);
    const F = obbFrame(b.ring), E = edgesOf(b.ring), y0 = b.y0, ye = y0 + 11;
    M.wallRing(gran, b.ring, b.base, y0 + 0.8);
    M.wallRing(brick, b.ring, y0 + 0.8, ye);
    for (const y of [y0 + 0.8, y0 + 3.2, y0 + 5.2, y0 + 7.8, ye - 1.0]) bandE(M, trim, E, y, 0.3, 0.07, 3);
    windows(M, b.ring, { y0: y0 + 1.4, fh: 5.4, storeys: 2, glass: KEYS.glass, surround: trim, kind: 'round', w: 1.1, h: 3.0, sill: 0.2, bay: 4, minEdge: 3.6, pair: true });
    const rects = rectCells(b.ring, F, 1.8, 6);
    roofscape(M, F, rects, { roofKey: roofK, wallKey: brick, copeKey: trim, eave: () => ye, pitch: 35, maxRise: () => 4, form: () => 'gable', ring: b.ring });
    // the portico on the Gregory Terrace face: six round arches over a terracotta tile frieze
    const Fp = faceF(b.ring, F, [0.921, 0.391]);
    for (let i = -3; i < 3; i++) { const s = (i + 0.5) * 4, p = Fp.w(s, 0.06); M.arch(trim, [p[0], y0 + 0.8, p[1]], Fp.u, Fp.v, 3.6, 5.9, 'round', 0.03); M.arch(KEYS.dark, [p[0], y0 + 0.8, p[1]], Fp.u, Fp.v, 3.1, 5.4, 'round', 0.07); }
    for (let i = -3; i <= 3; i++) M.box(trim, frame(Fp.w(i * 4, 0.15), Fp.u), -0.3, 0.3, -0.15, 0.3, y0 + 0.8, y0 + 6.2);
    bandE(M, tile, [{ a: Fp.w(-12, 0), b: Fp.w(12, 0), l: 24, t: Fp.u, n: Fp.v }], y0 + 6.4, 1.3, 0.2);
    bandE(M, trim, [{ a: Fp.w(-12, 0), b: Fp.w(12, 0), l: 24, t: Fp.u, n: Fp.v }], y0 + 7.7, 0.3, 0.35);
    // towers: west (Bowen Bridge Rd side) and the Gregory Terrace corner
    const sL = [0, 4, -4, 8, -8, 12, -12, 16, -16], dL = [2.8, 3.6, 4.5, 6];
    const towers = [[faceF(b.ring, F, [-0.921, -0.391]), sL], [faceF(b.ring, F, [-0.391, 0.921]), [18, 15, 12, 9, 6, 3, 0]]];
    for (const [Ff, sl] of towers) {
      const c = fitIn(b.ring, Ff, 2.6, sl, dL); if (!c) continue;
      capTower(M, c, Ff.u, 2.6, b.base, y0 + 11, y0 + 19.5, { wall: brick, trim, bands: 3 });
      M.cylinder(tile, c[0], c[1], 3.4, 3.4, y0 + 19.5, y0 + 19.9, 8, true);
      M.dome(roofK, c[0], c[1], 3.2, y0 + 19.9, 4.2, 12, 4, 0);
      M.cylinder(KEYS.castIron, c[0], c[1], 0.12, 0.05, y0 + 24, y0 + 26.4, 4, false);
    }
  }
  return { key: 'old_museum', name: 'Old Museum Building', ids, M };
}

// ---- 6. St John's Cathedral (Pearson, 1901-): Brisbane tuff and sandstone, double-aisled nave, transepts, a central
// crossing tower and two west towers with copper-clad spires (heights are estimates)
function stJohns(L, byId) {
  const M = meshSet(), ids = new Set(), wall = KEYS.stone('#b39a8c'), trim = KEYS.stone('#d9c9a7'), slate = KEYS.slate('#555a5f'), cop = KEYS.copper('#7a5a4c');
  for (const b of byId.get(26384715) || []) {
    ids.add(b.id);
    const F = obbFrame(b.ring), rects = rectCells(b.ring, F, 1.5, 4), y0 = b.y0, g = b.base, ye = y0 + 12;
    const west = F.u[0] * D_NW[0] + F.u[1] * D_NW[1] > 0 ? 1 : -1;   // sign of F.u that points to the west front (NW)
    M.wallRing(KEYS.granite('#8e8078'), b.ring, g, y0 + 0.6);
    M.wallRing(wall, b.ring, y0 + 0.6, ye);
    bandE(M, trim, edgesOf(b.ring), y0 + 0.5, 0.2, 0.08, 2); bandE(M, trim, edgesOf(b.ring), ye - 0.4, 0.4, 0.2, 0);
    windows(M, b.ring, { y0: y0 + 0.6, fh: 11, storeys: 1, glass: KEYS.glass, surround: trim, kind: 'pointed', w: 1.5, h: 6.2, sill: 2.4, bay: 4.4, minEdge: 3.4 });
    buttresses(M, wall, trim, b.ring, g, ye - 1.2, { w: 0.7, d: 1.0 });
    roofscape(M, F, rects, { roofKey: slate, wallKey: wall, copeKey: trim, eave: () => ye, pitch: 38, maxRise: () => 4.5, form: () => 'gable', ring: b.ring, ridgeAlong: (r, a) => a });
    // the nave: a clerestory box up the centre line with its own high gabled roof
    const vN = 8;
    const lo = -F.hu + 14, hi = F.hu - 14;
    const ring2 = [F.w(lo, -vN), F.w(hi, -vN), F.w(hi, vN), F.w(lo, vN)];
    if (ring2.every((p) => inRing(b.ring, p[0], p[1]))) {
      M.wallRing(wall, ring2, ye - 0.5, y0 + 18);
      bandE(M, trim, edgesOf(ring2), y0 + 17.4, 0.6, 0.2, 0);
      for (const e of edgesOf(ring2)) if (e.l > 10) for (let s = 2.5; s < e.l - 1; s += 4.4) { const P = [e.a[0] + e.t[0] * s, y0 + 13.4, e.a[1] + e.t[1] * s]; M.arch(trim, [P[0], P[1] - 0.1, P[2]], e.t, e.n, 1.5, 3.6, 'pointed', 0.03); M.arch(KEYS.glass, P, e.t, e.n, 1.1, 3.4, 'pointed', 0.06); }
      const Fn = frame(F.c, F.u); gableEnds(M, wall, trim, M.gable(slate, Fn, lo, hi, -vN, vN, y0 + 18, y0 + 24, 0.4), Fn, true);
    }
    // west towers at the front corners
    const endR = rects.filter((r) => Math.abs((west > 0 ? r[1] : r[0]) - west * F.hu) < 1.6);
    let va = -F.hv, vb = F.hv; if (endR.length) { va = Math.min(...endR.map((r) => r[2])); vb = Math.max(...endR.map((r) => r[3])); }
    const hs = 4, Fw = frame(F.c, [F.u[0] * west, F.u[1] * west]);   // Fw.u points west, Fw.w(a, b): a toward west
    const cu = F.hu - hs - 0.3;
    for (const vc of [va + hs + 0.3, vb - hs - 0.3]) {
      const c = Fw.w(cu, west > 0 ? vc : -vc), Ft = frame(c, F.u);
      M.wallRing(wall, [Ft.w(-hs, -hs), Ft.w(hs, -hs), Ft.w(hs, hs), Ft.w(-hs, hs)], g, y0 + 32);
      for (const yy of [y0 + 10, y0 + 20, y0 + 31]) band(M, trim, [Ft.w(-hs, -hs), Ft.w(hs, -hs), Ft.w(hs, hs), Ft.w(-hs, hs)], yy, yy > y0 + 30 ? 0.9 : 0.35, yy > y0 + 30 ? 0.35 : 0.14);
      for (const e of edgesOf([Ft.w(-hs, -hs), Ft.w(hs, -hs), Ft.w(hs, hs), Ft.w(-hs, hs)])) { const m = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2]; M.arch(trim, [m[0], y0 + 22.3, m[1]], e.t, e.n, 2.0, 7.2, 'pointed', 0.03); M.arch(KEYS.dark, [m[0], y0 + 22.5, m[1]], e.t, e.n, 1.5, 6.8, 'pointed', 0.07); M.arch(KEYS.glass, [m[0], y0 + 11, m[1]], e.t, e.n, 1.2, 5.5, 'pointed', 0.05); }
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = Ft.w(su * (hs - 0.45), sv * (hs - 0.45)); M.cylinder(wall, p[0], p[1], 0.7, 0.7, y0 + 32, y0 + 34, 6, false); M.cylinder(cop, p[0], p[1], 0.8, 0.0, y0 + 34, y0 + 37.5, 6, false); }
      M.cylinder(cop, c[0], c[1], hs - 0.5, 0.18, y0 + 32, y0 + 50, 8, false, Math.PI / 8);
      M.cylinder(KEYS.castIron, c[0], c[1], 0.06, 0.06, y0 + 50, y0 + 52, 4, false);
    }
    // the great west window and door between the towers
    const wc = Fw.w(F.hu + 0.05, west > 0 ? (va + vb) / 2 : -(va + vb) / 2), n = [Fw.u[0], Fw.u[1]], t = [-n[1], n[0]];
    M.arch(trim, [wc[0], y0 + 7, wc[1]], t, n, 6.0, 12, 'pointed', 0.03); M.arch(KEYS.glass, [wc[0], y0 + 7.3, wc[1]], t, n, 5.2, 11.4, 'pointed', 0.07);
    M.arch(KEYS.dark, [wc[0], y0 + 0.6, wc[1]], t, n, 3.2, 5.8, 'pointed', 0.07);
    // the crossing tower
    const hc = 5, Fc = frame(F.c, F.u), cr = [Fc.w(-hc, -hc), Fc.w(hc, -hc), Fc.w(hc, hc), Fc.w(-hc, hc)];
    M.wallRing(wall, cr, y0 + 17, y0 + 32); band(M, trim, cr, y0 + 31, 1, 0.3);
    for (const e of edgesOf(cr)) { const m = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2]; M.arch(KEYS.dark, [m[0], y0 + 25, m[1]], e.t, e.n, 1.6, 5.2, 'pointed', 0.06); }
    M.pyramid(cop, cr.map(([x, z]) => [Fc.c[0] + (x - Fc.c[0]) * 1.05, Fc.c[1] + (z - Fc.c[1]) * 1.05]), y0 + 32, y0 + 39);
  }
  return { key: 'st_johns', name: "St John's Cathedral", ids, M };
}

// ---- 7. Albert Street Uniting Church (1888-89): Victorian Gothic in red brick with Oamaru trim, cruciform, an open
// three-arch porch at the nave end and an octagonal slate spire (42 m above the ground) beside the entry
function albertSt(L, byId) {
  const M = meshSet(), ids = new Set(), brick = KEYS.brick('#9e4d38'), trim = KEYS.render('#ece5d4'), slate = KEYS.slate('#4b5055');
  for (const b of byId.get(146577878) || []) {
    ids.add(b.id);
    const F = obbFrame(b.ring), rects = rectCells(b.ring, F, 1.4, 3), y0 = b.y0, g = b.base, ye = y0 + 9, E = edgesOf(b.ring);
    M.wallRing(KEYS.stone('#8a8078'), b.ring, g, y0 + 0.8);
    M.wallRing(brick, b.ring, y0 + 0.8, ye);
    for (const y of [y0 + 0.8, y0 + 3, y0 + 5.5, y0 + 7.4]) bandE(M, trim, E, y, 0.22, 0.07, 2);
    bandE(M, trim, E, ye - 0.35, 0.35, 0.15, 0);
    windows(M, b.ring, { y0: y0 + 0.8, fh: 8, storeys: 1, glass: KEYS.glass, surround: trim, kind: 'pointed', w: 1.2, h: 5.4, sill: 1.6, bay: 3.5, minEdge: 3 });
    buttresses(M, brick, trim, b.ring, g, ye - 0.8, { w: 0.55, d: 0.8 });
    roofscape(M, F, rects, { roofKey: slate, wallKey: brick, copeKey: trim, eave: () => ye, pitch: 56, maxRise: () => 7, form: () => 'gable', ring: b.ring, rose: true });
    // tower beside the entry: the south corner (nearest Albert St and Ann St)
    const south = b.ring.slice().sort((p, q) => (q[0] * -0.1 + q[1] * 1.41) - (p[0] * -0.1 + p[1] * 1.41))[0], ctr = centroid(b.ring);
    let c = null; for (let k = 2.2; k < 9 && !c; k += 0.5) { const f = k / Math.hypot(ctr[0] - south[0], ctr[1] - south[1]), p = [south[0] + (ctr[0] - south[0]) * f, south[1] + (ctr[1] - south[1]) * f], Ft = frame(p, F.u); if ([[-2.5, -2.5], [2.5, -2.5], [2.5, 2.5], [-2.5, 2.5]].every(([a, d]) => inRing(b.ring, ...Ft.w(a, d)))) c = p; }
    if (c) {
      const Ft = frame(c, F.u), hs = 2.5, sq = [Ft.w(-hs, -hs), Ft.w(hs, -hs), Ft.w(hs, hs), Ft.w(-hs, hs)], yt = y0 + 20;
      M.wallRing(brick, sq, g, yt); for (const yy of [y0 + 4, y0 + 8, y0 + 12, y0 + 16]) band(M, trim, sq, yy, 0.22, 0.1);
      band(M, trim, sq, yt - 0.5, 0.5, 0.2);
      for (const e of edgesOf(sq)) { const m = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2]; M.arch(KEYS.dark, [m[0], y0 + 13.3, m[1]], e.t, e.n, 1.0, 3.6, 'pointed', 0.05); M.arch(KEYS.glass, [m[0], y0 + 5, m[1]], e.t, e.n, 0.7, 2.4, 'pointed', 0.05); }
      const apex = g + 42;
      M.cylinder(slate, c[0], c[1], hs * 0.98, 0.1, yt, apex - 1.6, 8, false, Math.PI / 8);
      M.cylinder(KEYS.castIron, c[0], c[1], 0.05, 0.05, apex - 1.6, apex, 4, false);
      for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4, p = [c[0] + Math.cos(a) * 2.3, c[1] + Math.sin(a) * 2.3]; M.cylinder(trim, p[0], p[1], 0.35, 0.0, yt, yt + 3.2, 4, false); }
      for (let k = 0; k < 4; k++) {   // dormers on the four faces of the spire
        const a = k * Math.PI / 2, n = [Math.cos(a), Math.sin(a)], p = [c[0] + n[0] * 1.45, c[1] + n[1] * 1.45], Fd = frame(p, [-n[1], n[0]]);
        M.box(trim, Fd, -0.4, 0.4, -0.35, 0.35, y0 + 25.5, y0 + 27.2); M.arch(KEYS.dark, [p[0] + n[0] * 0.37, y0 + 25.7, p[1] + n[1] * 0.37], Fd.u, n, 0.5, 1.2, 'pointed', 0.02);
        M.pyramid(trim, [Fd.w(-0.5, -0.45), Fd.w(0.5, -0.45), Fd.w(0.5, 0.45), Fd.w(-0.5, 0.45)], y0 + 27.2, y0 + 28.6);
      }
      // the porch: three Gothic arches on the nave end (the long axis's south-west end)
      const Fp = faceF(b.ring, F, D_SW);
      M.box(brick, Fp, -4, 4, -0.2, 3.2, g, y0 + 6, { top: false });
      M.box(trim, Fp, -4.3, 4.3, -0.2, 3.5, y0 + 6, y0 + 6.4);
      for (let i = -1; i <= 1; i++) { const p = Fp.w(i * 2.5, 3.52); M.arch(trim, [p[0], y0 + 0.7, p[1]], Fp.u, Fp.v, 2.4, 4.6, 'pointed', 0.0); M.arch(KEYS.dark, [p[0], y0 + 0.7, p[1]], Fp.u, Fp.v, 2.0, 4.3, 'pointed', 0.04); }
      const Fg = frame(Fp.c, Fp.v);
      gableEnds(M, brick, trim, M.gable(slate, Fg, 0, 3.6, -4.4, 4.4, y0 + 6.4, y0 + 8.4, 0.2), Fg, true);
      const pw = Fp.w(0, 0.0); M.arch(trim, [pw[0], y0 + 6.6, pw[1]], Fp.u, Fp.v, 3.0, 5.2, 'pointed', 0.12); M.arch(KEYS.glass, [pw[0], y0 + 6.8, pw[1]], Fp.u, Fp.v, 2.5, 4.8, 'pointed', 0.16);
    }
  }
  return { key: 'albert_st_uniting', name: 'Albert Street Uniting Church', ids, M };
}

// ---- 14. Brisbane Arcade (Richard Gailey, 1923-24, QHR 600058): a 90 m strip of face brick with cement dressings, three
// storeys and five bays at each end (Queen St Mall to the SE, Adelaide St to the NW). Wrought-iron balconies on the end bays
// (Queen: both floors; Adelaide: first floor at the ends and centre), triangular pediments over the Queen St end bays,
// pale-green bracketed cornice, a lettered centre parapet panel, a dark-green verandah fascia and a central entry. The street
// falls ~3.7 m to Adelaide St, so each front stands on its own street and the parapet steps down with it (per the photo of
// the Adelaide front: shopfronts and awning at the pavement). Party walls stay plain brick.
function arcadeFront(M, Ff, W, fl, H, K, o, gmin) {
  const { cream, sage, fascia, gran, iron, glass, dark } = K;
  const bx = (key, s0, s1, d0, d1, y0, y1, top = true, bottom = false) => M.box(key, Ff, s0, s1, d0, d1, y0, y1, { top, bottom });
  const P = (s, d, y) => { const q = Ff.w(s, d); return [q[0], y, q[1]]; }, t = Ff.u, n = Ff.v, nv = [n[0], 0, n[1]];
  const hw = W / 2, pitch = (W - 1.2) / 5, sc = (k) => (k - 2) * pitch;
  bx(gran, -hw - 0.05, hw + 0.05, 0, 0.14, gmin - 0.5, fl + 0.02, false);   // granite plinth to the pavement
  bx(K.brick, -hw, hw, -0.4, -0.005, gmin - 1, fl + H + 0.9, false);   // backing: the front plane stands proud of the ring's kinked wall
  for (const y of [fl + 4.4, fl + 8.8]) bx(cream, -hw, hw, 0, 0.12, y - 0.15, y + 0.15);
  bx(sage, -hw - 0.1, hw + 0.1, 0, 0.6, fl + H - 0.45, fl + H, true, true);
  bx(cream, -hw - 0.05, hw + 0.05, 0, 0.2, fl + H - 1.2, fl + H - 0.45, false);
  for (let s = -hw + 0.6; s < hw - 0.3; s += 1.15) bx(cream, s - 0.12, s + 0.12, 0, 0.45, fl + H - 0.95, fl + H - 0.45, false);
  for (const sg of [-1, 1]) {   // end pilasters and parapet stubs
    const a = sg < 0 ? -hw : hw - 0.55; bx(cream, a, a + 0.55, 0, 0.16, fl + 3.6, fl + H - 1.2, false);
    const b = sg < 0 ? -hw - 0.05 : hw - 0.7; bx(cream, b, b + 0.75, 0, 0.25, fl + H, fl + H + 1.2);
  }
  // ground floor: granite piers, glazed shopfronts, recessed central entry, verandah fascia and sign panel
  for (let i = 0; i <= 5; i++) { const s = (i - 2.5) * pitch; bx(gran, s - 0.25, s + 0.25, 0, 0.2, fl, fl + 3.3, false); }
  for (let k = 0; k < 5; k++) {
    const s = sc(k);
    if (k === 2) { M.arch(dark, P(s, 0, fl + 0.05), t, [n[0], n[1]], 2.7, 3.1, 'flat', 0.09); bx(gran, s - 1.9, s - 1.35, 0, 0.32, fl, fl + 3.3, false); bx(gran, s + 1.35, s + 1.9, 0, 0.32, fl, fl + 3.3, false); }
    else { M.arch(glass, P(s, 0, fl + 0.5), t, n, pitch - 1.0, 2.6, 'flat', 0.06); }
  }
  bx(fascia, -hw - 0.1, hw + 0.1, 0, 2.5, fl + 3.35, fl + 3.6, true, true);
  bx(fascia, -hw - 0.1, hw + 0.1, 2.35, 2.5, fl + 2.85, fl + 3.35, false);
  bx(cream, -2.3, 2.3, 2.5, 2.56, fl + 2.95, fl + 3.4, false);
  // upper storeys
  const win = (s, yb, kind, w, h, hood) => {
    M.arch(cream, P(s, 0, yb + 0.6), t, n, w + 0.3, h + 0.22, kind, 0.03); M.arch(glass, P(s, 0, yb + 0.7), t, n, w, h, kind, 0.055);
    if (hood) bx(sage, s - w / 2 - 0.25, s + w / 2 + 0.25, 0, 0.22, yb + 0.7 + h + 0.12, yb + 0.7 + h + 0.34);
  };
  const balcony = (s, yb) => {
    M.arch(cream, P(s, 0, yb + 0.08), t, n, 1.5, 2.85, 'flat', 0.03); M.arch(glass, P(s, 0, yb + 0.15), t, n, 1.2, 2.7, 'flat', 0.055);
    bx(cream, s - 1.6, s + 1.6, 0, 1.15, yb - 0.18, yb + 0.1, true, true);
    for (const sg of [-0.9, 0.9]) bx(sage, s + sg - 0.1, s + sg + 0.1, 0.1, 0.9, yb - 0.6, yb - 0.18, false);
    bx(iron, s - 1.6, s + 1.6, 1.08, 1.14, yb + 0.98, yb + 1.04); bx(iron, s - 1.6, s - 1.54, 0, 1.14, yb + 0.98, yb + 1.04); bx(iron, s + 1.54, s + 1.6, 0, 1.14, yb + 0.98, yb + 1.04);
    for (let i = 0; i <= 10; i++) bx(iron, s - 1.55 + i * 0.31 - 0.014, s - 1.55 + i * 0.31 + 0.014, 1.09, 1.12, yb + 0.1, yb + 0.98, false);
    for (const sg of [-1, 1]) for (let i = 1; i <= 3; i++) bx(iron, s + sg * 1.57 - 0.014, s + sg * 1.57 + 0.014, i * 0.28, i * 0.28 + 0.028, yb + 0.1, yb + 0.98, false);
  };
  for (let f = 1; f <= 2; f++) {
    const yb = fl + 4.4 * f;
    for (let k = 0; k < 5; k++) {
      const s = sc(k), end = k === 0 || k === 4;
      if (o.queen) {
        if (end) balcony(s, yb);
        else { for (const sg of [-1, 1]) win(s + sg * 0.62, yb, 'flat', 0.95, 2.3, false); bx(sage, s - 1.45, s + 1.45, 0, 0.1, yb + 3.0, yb + 3.5, false); }
      } else if (f === 1 && (end || k === 2)) balcony(s, yb);
      else if (f === 2 && end) win(s, yb, 'round', 1.4, 3.0, false);
      else { for (const sg of [-1, 1]) win(s + sg * 0.62, yb, 'flat', 0.95, 2.3, true); }
    }
  }
  // parapet panel with its lettering, then the pediments (Queen) or raised sections (Adelaide)
  bx(cream, -2.9, 2.9, 0, 0.22, fl + H, fl + H + 1.7); bx(sage, -2.5, 2.5, 0.22, 0.26, fl + H + 0.3, fl + H + 1.4);
  for (let i = 0; i < 14; i++) bx(iron, -2.2 + i * 0.34, -2.2 + i * 0.34 + 0.2, 0.26, 0.29, fl + H + 0.58, fl + H + 1.1, false);
  const ys = fl + H + 0.9;
  for (const k of [0, 4]) {
    const s = sc(k);
    if (o.queen) {
      M.tri(sage, P(s - 1.7, 0.3, ys), P(s + 1.7, 0.3, ys), P(s, 0.3, ys + 1.3), nv);
      for (const sg of [-1, 1]) M.quad(cream, P(s + sg * 1.8, 0, ys), P(s, 0, ys + 1.45), P(s, 0.3, ys + 1.45), P(s + sg * 1.8, 0.3, ys), [0, 1, 0]);
      bx(cream, s - 1.8, s + 1.8, 0, 0.3, ys - 0.9, ys, false);
    } else bx(cream, s - 1.6, s + 1.6, 0, 0.2, fl + H, fl + H + 1.0);
  }
  if (!o.queen) bx(cream, -hw, hw, 0, 0.05, fl + H, fl + H + 0.05, false);
}
function arcade(L, byId) {
  const M = meshSet(), ids = new Set(), T = L.terrainY;
  const K = { brick: KEYS.brick('#a8553f'), cream: KEYS.render('#e6dcc3'), sage: KEYS.render('#a9bfa8'), fascia: KEYS.render('#2f5545'), gran: KEYS.granite('#4a4a48'), iron: KEYS.castIron, glass: KEYS.glass, dark: KEYS.dark };
  const brick = KEYS.brick('#a8553f'), roof = KEYS.iron('#7e8285');
  for (const b of byId.get(141298955) || []) {
    ids.add(b.id);
    const F = obbFrame(b.ring), H = 13.2, ends = [];
    for (const sg of [1, -1]) {
      const pts = b.ring.filter((p) => sg * F.l(p[0], p[1])[0] > F.hu - 1.6);
      if (pts.length < 2) continue;
      pts.sort((p, q) => F.l(p[0], p[1])[1] - F.l(q[0], q[1])[1]);
      const A = pts[0], B = pts[pts.length - 1], out = [F.u[0] * sg, F.u[1] * sg], m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
      let u = norm2([B[0] - A[0], B[1] - A[1]]); if (-u[1] * out[0] + u[0] * out[1] < 0) u = [-u[0], -u[1]];
      const vv = [-u[1], u[0]], bulge = Math.max(0, ...pts.map((p) => (p[0] - m[0]) * vv[0] + (p[1] - m[1]) * vv[1])), Ff = frame([m[0] + vv[0] * (bulge + 0.01), m[1] + vv[1] * (bulge + 0.01)], u), W = Math.hypot(B[0] - A[0], B[1] - A[1]), gs = [-0.45, -0.2, 0, 0.2, 0.45].map((f) => T(...Ff.w(f * W, 2.5)));
      ends.push({ Ff, W, gmax: Math.max(...gs), gmin: Math.min(...gs), us: F.l(m[0], m[1])[0] });
    }
    if (ends.length !== 2) continue;
    ends.sort((p, q) => q.gmax - p.gmax); const [qE, aE] = ends;   // Queen St end is the high one
    const flQ = qE.gmax + 0.15, flA = aE.gmax + 0.15;   // each front stands on its own street: three storeys at both ends
    // parapet top follows the fall of the street (linear in position along the strip)
    const topAt = (x, z) => { const t = Math.max(0, Math.min(1, (F.l(x, z)[0] - aE.us) / (qE.us - aE.us))); return flA + H + 0.9 + (flQ - flA) * t; };
    for (const e of edgesOf(b.ring)) {
      const ya = topAt(e.a[0], e.a[1]), yb = topAt(e.b[0], e.b[1]);
      M.quad(brick, [e.a[0], b.base, e.a[1]], [e.b[0], b.base, e.b[1]], [e.b[0], yb, e.b[1]], [e.a[0], ya, e.a[1]], [e.n[0], 0, e.n[1]]);
    }
    for (const [p, q, r] of earClip(b.ring)) M.tri(roof, [p[0], topAt(...p) - 0.87, p[1]], [q[0], topAt(...q) - 0.87, q[1]], [r[0], topAt(...r) - 0.87, r[1]], [0, 1, 0]);
    arcadeFront(M, qE.Ff, qE.W, flQ, H, K, { queen: true }, qE.gmin);
    arcadeFront(M, aE.Ff, aE.W, flA, H, K, { queen: false }, aE.gmin);
  }
  return { key: 'brisbane_arcade', name: 'Brisbane Arcade', ids, M };
}

// ---- 15. Anzac Square: the Shrine of Remembrance (1930; a Greek tholos of 18 Doric columns in Helidon sandstone on a
// three-tier granite base, open to the sky round the Eternal Flame) on its sandstone terrace with the checkerboard forecourt,
// the stair down to the lawn flanked by two reflecting pools, and the South African War equestrian memorial. Sited on OSM's
// memorial node (no building): the park's ground is flat, so the terrace stands proud of the lawn.
function anzacShrine(L) {
  const M = meshSet(), T = L.terrainY, C = SHRINE.c, Fs = frame(C, SHRINE.u), W = (u, v) => Fs.w(u, v);
  const sand = KEYS.stone('#d8c49c'), sand2 = KEYS.stone('#cdb98f'), gran = KEYS.granite('#8a8a86'), cream = KEYS.stone('#e4d8bc'), iron = KEYS.castIron, bronze = KEYS.copper('#7a5a2e'), water = KEYS.dark;
  let gmin = 1e9; for (const [u, v] of [[-11, -8], [11, -8], [11, 11], [-11, 11], [0, 0], [0, 9]]) gmin = Math.min(gmin, T(...W(u, v)));
  const g = T(C[0], C[1]), yp = g + 1.2, yb = yp + 0.9, yc = yb + 4.0;
  M.box(sand, Fs, -11, 11, -8, 6, gmin - 0.4, yp, { top: false });
  for (let i = 0; i < 11; i++) for (let j = 0; j < 7; j++) {   // checkerboard forecourt
    const u0 = -11 + i * 2, v0 = -8 + j * 2, p = (u, v) => { const q = W(u, v); return [q[0], yp, q[1]]; };
    M.quad((i + j) % 2 ? gran : cream, p(u0, v0), p(u0 + 2, v0), p(u0 + 2, v0 + 2), p(u0, v0 + 2), [0, 1, 0]);
  }
  for (let k = 0; k < 6; k++) M.box(k % 2 ? sand2 : sand, Fs, -4, 4, 6, 6 + 0.4 * (6 - k), gmin - 0.3, g + 0.2 * (k + 1), { top: true });
  for (const sg of [-1, 1]) {     // reflecting pools beside the stair
    const u0 = sg < 0 ? -10 : 4.6, u1 = sg < 0 ? -4.6 : 10;
    M.box(sand, Fs, u0, u1, 6, 8.8, gmin - 0.3, g + 0.55, { top: false });
    const p = (u, v) => { const q = W(u, v); return [q[0], g + 0.56, q[1]]; };
    M.quad(sand2, p(u0, 6), p(u1, 6), p(u1, 8.8), p(u0, 8.8), [0, 1, 0]);
    const q2 = (u, v) => { const q = W(u, v); return [q[0], g + 0.58, q[1]]; };
    M.quad(water, q2(u0 + 0.35, 6.35), q2(u1 - 0.35, 6.35), q2(u1 - 0.35, 8.45), q2(u0 + 0.35, 8.45), [0, 1, 0]);
  }
  for (let k = 0; k < 3; k++) M.cylinder(gran, C[0], C[1], 6.0 - k * 0.4, 6.0 - k * 0.4, yp + k * 0.3, yp + (k + 1) * 0.3, 28, true);
  const aSE = Math.atan2(D_SE[1], D_SE[0]), N = 18, step = Math.PI * 2 / N, RC = 4.8;
  const pc = (r, a) => [C[0] + Math.cos(a) * r, C[1] + Math.sin(a) * r];
  for (let i = 0; i < N; i++) {
    const a = aSE + (i + 0.5) * step, [x, z] = pc(RC, a), Fc = frame([x, z], [-Math.sin(a), Math.cos(a)]);
    M.cylinder(sand, x, z, 0.34, 0.28, yb + 0.25, yc - 0.3, 10, false);
    M.box(sand, Fc, -0.42, 0.42, -0.42, 0.42, yb, yb + 0.25); M.box(sand, Fc, -0.5, 0.5, -0.5, 0.5, yc - 0.3, yc);
    if (i < N - 1) {   // iron railing in the gap to the next column (the last gap faces the stair: open)
      const [x2, z2] = pc(RC, a + step), m = [(x + x2) / 2, (z + z2) / 2], tt = norm2([x2 - x, z2 - z]), Fr = frame(m, tt);
      M.box(iron, Fr, -0.5, 0.5, -0.03, 0.03, yb + 0.92, yb + 0.98); M.box(iron, Fr, -0.5, 0.5, -0.03, 0.03, yb + 0.25, yb + 0.31);
      for (let q = -2; q <= 2; q++) M.box(iron, Fr, q * 0.22 - 0.012, q * 0.22 + 0.012, -0.012, 0.012, yb + 0.31, yb + 0.92, { top: false });
    }
  }
  // entablature: outer and inner faces, soffit, top, cornice; rosettes on the frieze
  const Rin = 4.1, Rout = 5.5, ring = (r, y, n2 = 36) => Array.from({ length: n2 }, (_, i) => [C[0] + Math.cos(i / n2 * 6.2832) * r, y, C[1] + Math.sin(i / n2 * 6.2832) * r]);
  const n2 = 36, ro = ring(Rout, yc), ri = ring(Rin, yc), roT = ring(Rout, yc + 1.2), riT = ring(Rin, yc + 1.2), rc = ring(Rout + 0.25, yc + 1.2), rcT = ring(Rout + 0.25, yc + 1.5);
  for (let i = 0; i < n2; i++) {
    const j = (i + 1) % n2, am = (i + 0.5) / n2 * 6.2832, nn = [Math.cos(am), 0, Math.sin(am)], nI = [-nn[0], 0, -nn[2]];
    M.quad(sand, ro[i], ro[j], roT[j], roT[i], nn); M.quad(sand, ri[i], ri[j], riT[j], riT[i], nI);
    M.quad(sand2, ro[i], ro[j], ri[j], ri[i], [0, -1, 0]); M.quad(sand, roT[i], roT[j], rc[j], rc[i], [0, 1, 0]);
    M.quad(sand, rc[i], rc[j], rcT[j], rcT[i], nn); M.quad(sand, rcT[i], rcT[j], riT[j], riT[i], [0, 1, 0]);
  }
  for (let i = 0; i < N; i++) { const a = aSE + (i + 0.5) * step, [x, z] = pc(Rout + 0.04, a); M.box(cream, frame([x, z], [-Math.sin(a), Math.cos(a)]), -0.22, 0.22, -0.04, 0.1, yc + 0.35, yc + 0.8, { top: false }); }
  // the Eternal Flame in its urn on a granite plinth
  M.cylinder(gran, C[0], C[1], 0.9, 0.9, yb, yb + 0.35, 12, true);
  M.cylinder(bronze, C[0], C[1], 0.45, 0.62, yb + 0.35, yb + 1.15, 12, true);
  M.cylinder(bronze, C[0], C[1], 0.3, 0.0, yb + 1.15, yb + 1.9, 8, false);
  // South African War memorial (1919): bronze horse and rider on a granite pedestal
  const Fm = frame([580.7, 361.18], D_NE), gm = T(580.7, 361.18);
  M.box(gran, Fm, -1.3, 1.3, -0.8, 0.8, gm - 0.3, gm + 0.4); M.box(gran, Fm, -1.0, 1.0, -0.55, 0.55, gm + 0.4, gm + 3.0);
  M.box(bronze, Fm, -1.0, 1.0, -0.3, 0.3, gm + 3.0, gm + 4.1); M.box(bronze, Fm, -0.25, 0.25, -0.25, 0.25, gm + 4.1, gm + 5.0);
  M.box(bronze, Fm, 0.7, 1.15, -0.2, 0.2, gm + 3.8, gm + 4.7);
  return { key: 'anzac_shrine', name: 'Shrine of Remembrance, Anzac Square', ids: new Set(), M };
}

// ---- 16. Anzac Square's planting (the OSM trees stay): Washingtonia-like palms along the Ann St side, tall dark Bribie
// Island pines on the lawns and three bottle trees
export const ANZAC = { pines: [[528, 334], [574, 320], [583, 331], [541, 347]], bottles: [[543, 340], [588, 350], [592, 356]], palmS: [3, 7, 12, 44, 49, 53], palmA: [512, 325.7], palmTo: [555.5, 287.8] };
// palm trunk positions (x, z), shared with the collision (parkland.js)
export function anzacPalms() { const A = ANZAC.palmA, d = norm2([ANZAC.palmTo[0] - A[0], ANZAC.palmTo[1] - A[1]]), n = [-d[1], d[0]]; return ANZAC.palmS.map((s) => [A[0] + d[0] * s + n[0] * 3.4, A[1] + d[1] * s + n[1] * 3.4]); }
function anzacTrees(L) {
  const M = meshSet(), T = L.terrainY, bark = 'bark', pl = 'leaves|0x3a6128', pn = 'leaves|0x14261a', bt = 'leaves|0x486a2c';
  const A = [512, 325.7], d = norm2([555.5 - 512, 287.8 - 325.7]), nrm = [-d[1], d[0]];
  for (const s of [3, 7, 12, 44, 49, 53]) {
    const x = A[0] + d[0] * s + nrm[0] * 3.4, z = A[1] + d[1] * s + nrm[1] * 3.4, g = T(x, z), h = 6.5 + (s % 5) * 0.5;
    M.cylinder(bark, x, z, 0.24, 0.16, g - 0.2, g + h, 7, true);
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * 6.2832 + s, c = [Math.cos(a), Math.sin(a)], tg = [-c[1], c[0]], P = (r, w, y) => [x + c[0] * r + tg[0] * w, g + h + y, z + c[1] * r + tg[1] * w];
      for (const sg of [1, -1]) M.quad(pl, P(0, 0, 0.1), P(1.6, -0.5, 0.5), P(3.0, 0, -0.7), P(1.6, 0.5, 0.5), [0, sg, 0]);
    }
  }
  for (const [x, z] of ANZAC.pines) {
    const g = T(x, z);
    M.cylinder(bark, x, z, 0.42, 0.2, g - 0.2, g + 17, 8, true);
    for (let k = 0; k < 6; k++) { const r0 = 3.3 * (1 - k / 6.5) + 0.7, y0 = g + 5.5 + k * 2.0; M.cylinder(pn, x, z, r0, r0 * 0.35, y0, y0 + 2.4, 9, true); }
  }
  // Queensland bottle trees (Brachychiton rupestris; Wikipedia + two Commons photos): a fat belly low on the trunk (widest
  // ~1.2 m up), narrowing to a neck where it forks, 5-6 stout limbs and an open, rounded crown of leaf blobs (not a flat cap)
  ANZAC.bottles.forEach(([x, z], bi) => {
    const g = T(x, z), sc = [0.9, 1.0, 1.15][bi % 3], prof = [[0, 1.25], [1.2, 1.65], [3, 1.45], [5, 0.95], [7, 0.55], [8, 0.45]];
    for (let i = 0; i + 1 < prof.length; i++) M.cylinder(bark, x, z, prof[i][1] * sc, prof[i + 1][1] * sc, g - 0.2 + prof[i][0] * sc, g + prof[i + 1][0] * sc, 12, i + 2 === prof.length);
    const neck = g + 8 * sc, nR = 0.45 * sc;
    for (let k = 0; k < 6; k++) {   // limbs: 5-sided tapered tubes, tilted 35-50 degrees up and outward
      const a = k / 6 * 6.2832 + bi * 0.9, el = (35 + (k * 7) % 16) * Math.PI / 180, len = (3 + (k % 2)) * sc, c = [Math.cos(a), Math.sin(a)];
      const p0 = [x + c[0] * nR * 0.6, neck - 0.3, z + c[1] * nR * 0.6], p1 = [p0[0] + c[0] * Math.cos(el) * len, p0[1] + Math.sin(el) * len, p0[2] + c[1] * Math.cos(el) * len];
      const tg = [-c[1], c[0]], R0 = 0.28 * sc, R1 = 0.12 * sc, ring = (p, r, i) => { const b2 = i / 5 * 6.2832, o = [Math.cos(b2) * r, Math.sin(b2) * r]; return [p[0] + tg[0] * o[0], p[1] + o[1], p[2] + tg[1] * o[0]]; };
      for (let i = 0; i < 5; i++) { const b2 = (i + 0.5) / 5 * 6.2832; M.quad(bark, ring(p0, R0, i), ring(p0, R0, i + 1), ring(p1, R1, i + 1), ring(p1, R1, i), [tg[0] * Math.cos(b2), Math.sin(b2), tg[1] * Math.cos(b2)]); }
    }
    // crown: 6 leaf blobs (squashed 8 x 4 spheres, ~64 triangles each), centres 8.5-11 m up, 2-3.5 m off the axis
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * 6.2832 + 0.5 + bi * 1.3, off = (k === 5 ? 0.4 : 2 + (k % 3) * 0.7) * sc, r = (2.2 + (k % 3) * 0.45) * sc, hh = (2.0 + (k % 2) * 0.5) * sc;
      const cx = x + Math.cos(a) * off, cz = z + Math.sin(a) * off, cy = g + (k === 5 ? 11 : 8.7 + (k % 3) * 0.9) * sc, key = k % 2 ? bt : 'leaves|0x5b8038';
      const P = (i, j) => { const th = i / 8 * 6.2832, ph = -Math.PI / 2 + j / 4 * Math.PI, rr = Math.cos(ph) * r; return [cx + Math.cos(th) * rr, cy + Math.sin(ph) * hh, cz + Math.sin(th) * rr]; };
      for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) {
        const A = P(i, j), B = P(i + 1, j), C2 = P(i + 1, j + 1), D = P(i, j + 1), m = [(A[0] + C2[0]) / 2 - cx, (A[1] + C2[1]) / 2 - cy, (A[2] + C2[2]) / 2 - cz];
        if (j === 0) M.tri(key, A, C2, D, m); else M.quad(key, A, B, C2, D, m);
      }
    }
  });
  return { key: 'anzac_trees', name: 'Anzac Square planting', ids: new Set(), M };
}

// every hero site, from the level's map (L.map.buildings, L.terrainY); byId: osm id -> map records

// ---- L23: Queen's Wharf heritage (Old State Library, Government Printing Office, Harris Terrace, Commissariat Store,
// Queens Gardens). Sources: Queensland Heritage Register entries 600177 / 600114 / 600121 / 600176 and the Queens Gardens
// entry (via Wikipedia); map.json footprints; every colour is an estimate and every height follows the QHR storey counts.
const eP = (e, s, d, y) => [e.a[0] + e.t[0] * s + e.n[0] * d, y, e.a[1] + e.t[1] * s + e.n[1] * d];
const ef = (e, s, d = 0) => frame([e.a[0] + e.t[0] * s + e.n[0] * d, e.a[1] + e.t[1] * s + e.n[1] * d], [e.n[1], -e.n[0]]);   // v = outward
const wallE = (M, key, e, y0, y1) => M.quad(key, [e.a[0], y0, e.a[1]], [e.b[0], y0, e.b[1]], [e.b[0], y1, e.b[1]], [e.a[0], y1, e.a[1]], [e.n[0], 0, e.n[1]]);
const longest = (E, f) => E.filter(f).sort((a, c) => c.l - a.l)[0];
// a dormer on a roof slope: cheeks, a small gable roof, a round-headed window; e = the eave edge, d = metres in from it
function dormer(M, e, s, d, ye, wallK, roofK, glassK, w = 0.7) {
  const c = [e.a[0] + e.t[0] * s - e.n[0] * d, e.a[1] + e.t[1] * s - e.n[1] * d], F = frame(c, [-e.n[0], -e.n[1]]);
  M.box(wallK, F, 0, 2.2, -w, w, ye + 0.2, ye + 2.3);
  M.gable(roofK, F, -0.1, 2.3, -w, w, ye + 2.3, ye + 3.0, 0.12);
  M.arch(glassK, [c[0], ye + 0.55, c[1]], e.t, e.n, w * 1.2, 1.5, 'round', 0.03);
}

// ---- 17. Old State Library (1879 Italianate, F.D.G. Stanley): a sandstone block on a rusticated base, a double-height
// colonnade (lotus-leaf capitals) in front of the upper two storeys, arched windows, a small pediment over the centre, a
// balustraded parapet. The 1959 modernist extension (copper roof, concrete fins to the river, Lindsay Edwards' mosaic) is the
// outline polygon 23579443.
function oldStateLibrary(L, byId) {
  const M = meshSet(), ids = new Set(), sand = KEYS.stone('#d6c3a0'), trim = KEYS.stone('#e5d7b8'), rust = KEYS.stone('#c9b48c'), col = KEYS.stone('#ddcdae');
  for (const b of byId.get(927498188) || []) {
    ids.add(b.id);
    const E = edgesOf(b.ring), y0 = b.y0, top = y0 + 12.4, yc0 = y0 + 4.6, yc1 = y0 + 10.6, fac = longest(E, (e) => e.l > 20 && dotE(e, D_NE) > 0.7);
    M.wallRing(rust, b.ring, b.base, yc0); M.wallRing(sand, b.ring, yc0, top);
    for (let y = y0 + 1.0; y < yc0 - 0.4; y += 0.9) bandE(M, rust, E, y, 0.1, 0.05, 3);
    bandE(M, trim, E, yc0, 0.3, 0.12, 3);
    bandE(M, trim, E.filter((e) => e !== fac), top - 0.9, 0.9, 0.35, 0);
    windows(M, b.ring, { y0: y0 + 1.0, fh: 3.8, storeys: 3, glass: KEYS.glass, surround: trim, kind: 'round', w: 1.3, h: 2.4, sill: 0.5, bay: 4.2, minEdge: 4, skip: (e) => e === fac });
    M.cap(KEYS.iron('#8f969a'), b.ring, top + 0.05);
    if (!fac) continue;
    const s0 = 2.0, s1 = fac.l - 2.0, pitch = (s1 - s0) / 5;
    colonnade(M, fac, { pitch, d: 0.7, r: 0.4, y0: yc0 + 0.3, y1: yc1, key: col, cap: trim, s0, s1 });
    bandE(M, trim, [fac], yc1, top - yc1, 1.5);
    for (let i = 0; i < 5; i++) {
      const s = s0 + pitch * (i + 0.5), mid = i === 2, P = (y) => eP(fac, s, 0, y);
      M.arch(trim, P(y0 + 0.9), fac.t, fac.n, mid ? 3.0 : 2.4, mid ? 4.0 : 3.5, 'round', 0.03);
      M.arch(mid ? KEYS.dark : KEYS.glass, P(y0 + 0.9), fac.t, fac.n, mid ? 2.5 : 2.0, mid ? 3.6 : 3.1, 'round', 0.06);
      for (const [yy, hh] of [[y0 + 5.2, 2.5], [y0 + 8.4, 1.9]]) { M.arch(trim, P(yy - 0.1), fac.t, fac.n, 1.9, hh + 0.2, 'round', 0.03); M.arch(KEYS.glass, P(yy), fac.t, fac.n, 1.5, hh, 'round', 0.06); }
    }
    const Ff = ef(fac, fac.l / 2, 0);
    pediment(M, trim, sand, trim, Ff, 3.4, -0.6, 1.5, top, 1.7);
    M.box(trim, Ff, -2.6, 2.6, 0.6, 1.0, yc0 + 0.3, yc0 + 5.6);   // the aedicula's surround
    for (let s = 0.6; s < fac.l - 0.4; s += 1.4) if (Math.abs(s - fac.l / 2) > 3.6) M.box(trim, ef(fac, s, 0), -0.13, 0.13, -0.1, 0.1, top, top + 0.85);
    M.box(trim, ef(fac, fac.l / 2, 0), -fac.l / 2 + 0.4, fac.l / 2 - 0.4, -0.1, 0.1, top + 0.8, top + 1.0);
  }
  const conc = KEYS.concrete, cop = KEYS.copper('#6f8f7c');
  for (const b of byId.get(23579443) || []) {
    ids.add(b.id);
    const E = edgesOf(b.ring), y0 = b.y0, top = y0 + 6.6;
    M.wallRing(conc, b.ring, b.base, top);
    bandE(M, conc, E, top - 0.3, 0.45, 0.15, 0);
    windows(M, b.ring, { y0: y0 + 1.2, fh: 2.8, storeys: 2, glass: KEYS.glass, kind: 'flat', w: 2.6, h: 1.5, sill: 0.4, bay: 4.6, minEdge: 5 });
    M.cap(cop, b.ring, top + 0.05);
    for (const e of E) if (e.l > 6 && dotE(e, D_SW) > 0.7) for (let s = 1.2; s < e.l - 0.6; s += 2.4) M.box(conc, ef(e, s, 0), -0.14, 0.14, 0, 0.55, y0 - 0.5, top);   // the river-side fins
    const w = longest(E, (e) => e.l > 7 && dotE(e, D_NW) > 0.6);
    if (w) {   // the glass mosaic mural on the west wall
      const cols = [KEYS.render('#2f5f9a'), KEYS.render('#d9a02b'), KEYS.render('#b8402e'), KEYS.render('#3f8f6a')], n = Math.floor((w.l - 1) / 1.1);
      for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const s = 0.5 + i * 1.1, yy = y0 + 1.2 + j * 1.2; M.quad(cols[(i * 3 + j * 7) % 4], eP(w, s, 0.05, yy), eP(w, s + 1.05, 0.05, yy), eP(w, s + 1.05, 0.05, yy + 1.15), eP(w, s, 0.05, yy + 1.15), [w.n[0], 0, w.n[1]]); }
    }
  }
  return { key: 'old_state_library', name: 'Old State Library Building', ids, M };
}

// ---- 18. Queensland Government Printing Office (1883 William St building, 1908-10 George St building): the William St
// wing is red face brick on a rusticated sandstone plinth under a steep slate mansard, a five-arch pointed colonnade between
// rendered end bays; the George St building is Classical Revival, smooth cream render on a porphyry base, an entrance bay
// with double Ionic pilasters under a pediment, parapet pedestals with sculpted devils.
function printingOffice(L, byId) {
  const M = meshSet(), ids = new Set(), brick = KEYS.brick('#8a4a38'), stoneK = KEYS.stone('#d6c3a0'), rend = KEYS.render('#e0d2b0'), slate = KEYS.slate('#4c5157'), iron = KEYS.iron('#8f969a'), gran = KEYS.granite('#7f6a60');
  for (const b of byId.get(141453775) || []) {
    ids.add(b.id);
    const E = edgesOf(b.ring), y0 = b.y0, eave = y0 + 10.6, fac = longest(E, (e) => e.l > 20 && dotE(e, D_SW) > 0.7);
    block(M, b, { wall: brick, plinth: stoneK, trim: stoneK, roof: slate, topKey: iron, cope: stoneK, eaveH: 10.6, storeys: 3, form: () => 'mansard', mansardH: 3.8, mansardD: 2.4,
      win: { kind: 'flat', w: 1.1, h: 1.9, sill: 0.9, bay: 3.8, minEdge: 3.5, skip: (e) => e === fac } });
    // chimneys at the Stephens Lane end
    const far = E.slice().sort((a, c) => Math.hypot((a.a[0] + a.b[0]) / 2 - 385.5, (a.a[1] + a.b[1]) / 2 - 1064.6) - Math.hypot((c.a[0] + c.b[0]) / 2 - 385.5, (c.a[1] + c.b[1]) / 2 - 1064.6))[0];
    for (const s of [far.l / 2 - 2.4, far.l / 2 + 2.4]) { const Fc = ef(far, s, -1.8); M.box(brick, Fc, -0.5, 0.5, -0.4, 0.4, eave + 0.5, y0 + 16.4); M.box(stoneK, Fc, -0.62, 0.62, -0.5, 0.5, y0 + 16.4, y0 + 16.8); }
    if (!fac) continue;
    for (const s of [2.1, fac.l - 2.1]) M.box(rend, ef(fac, s, 0), -2.1, 2.1, 0, 0.3, y0 + 0.6, eave);   // rendered end bays
    const np = 5, s0 = 4.2, pitch = (fac.l - 8.4) / np;
    for (let i = 0; i < np; i++) {
      const s = s0 + pitch * (i + 0.5), P = (y) => eP(fac, s, 0, y);
      M.arch(stoneK, P(y0 + 0.9), fac.t, fac.n, 2.7, 3.3, 'pointed', 0.03); M.arch(KEYS.dark, P(y0 + 0.9), fac.t, fac.n, 2.2, 2.9, 'pointed', 0.07);
      M.arch(stoneK, P(y0 + 4.2), fac.t, fac.n, 1.5, 2.3, 'flat', 0.03); M.arch(KEYS.glass, P(y0 + 4.3), fac.t, fac.n, 1.1, 2.0, 'flat', 0.07);
      M.arch(stoneK, P(y0 + 7.5), fac.t, fac.n, 1.8, 2.7, 'round', 0.03); M.arch(KEYS.glass, P(y0 + 7.6), fac.t, fac.n, 1.4, 2.4, 'round', 0.07);
    }
    for (const s of [2.1, fac.l - 2.1]) for (const sg of [-0.6, 0.6]) for (const yy of [y0 + 1.6, y0 + 4.4, y0 + 7.6]) { M.arch(stoneK, eP(fac, s + sg, 0.3, yy - 0.08), fac.t, fac.n, 0.8, 2.2, 'pointed', 0.02); M.arch(KEYS.glass, eP(fac, s + sg, 0.3, yy), fac.t, fac.n, 0.55, 2.0, 'pointed', 0.05); }
    for (let k = 0; k < 4; k++) M.box(stoneK, ef(fac, fac.l / 2, 0), -2.2, 2.2, 0, 0.35 + 0.5 * (3 - k), y0 - 1.5, y0 - 1.0 + 0.4 * (k + 1));   // the central stone stair
  }
  for (const b of byId.get(141453765) || []) {
    ids.add(b.id);
    const E = edgesOf(b.ring), y0 = b.y0, top = y0 + 14.0, ygf = y0 + 4.8, fac = longest(E, (e) => e.l > 30 && dotE(e, D_NE) > 0.7);
    M.wallRing(gran, b.ring, b.base, y0 + 1.6);
    for (const e of E) wallE(M, e === fac || dotE(e, D_NE) > 0.5 ? rend : brick, e, y0 + 1.6, top);
    bandE(M, stoneK, E, ygf, 0.4, 0.25, 3); bandE(M, stoneK, E.filter((e) => e !== fac), top - 1.0, 1.0, 0.5, 0);
    M.cap(iron, b.ring, top + 0.05);
    windows(M, b.ring, { y0: y0 + 2.0, fh: 1, storeys: 1, glass: KEYS.glass, surround: stoneK, kind: 'flat', w: 1.4, h: 2.3, sill: 0, bay: 4.2, minEdge: 4, skip: (e) => e === fac });
    windows(M, b.ring, { y0: ygf + 0.7, fh: 4.4, storeys: 2, glass: KEYS.glass, surround: stoneK, kind: 'flat', w: 1.4, h: 2.7, sill: 0, bay: 4.2, minEdge: 4, skip: (e) => e === fac });
    if (!fac) continue;
    const mid = fac.l / 2, keep = (q, nb) => Math.abs((q + 0.5) * fac.l / nb - mid) > 6.6;
    windows(M, b.ring, { y0: y0 + 2.0, fh: 1, storeys: 1, glass: KEYS.glass, surround: stoneK, kind: 'flat', w: 1.4, h: 2.3, sill: 0, bay: 4.2, minEdge: 4, skip: (e) => e !== fac, pattern: keep });
    windows(M, b.ring, { y0: ygf + 0.7, fh: 4.4, storeys: 2, glass: KEYS.glass, surround: stoneK, kind: 'flat', w: 1.4, h: 2.7, sill: 0, bay: 4.2, minEdge: 4, skip: (e) => e !== fac, pattern: keep });
    for (const s of [0.4, 8.2, fac.l - 8.2, fac.l - 0.4]) M.box(stoneK, ef(fac, s, 0), -0.3, 0.3, 0, 0.25, y0 + 1.6, top);   // pavilion pilasters
    const Fc = ef(fac, mid, 0);
    M.box(gran, Fc, -6.3, 6.3, 0, 1.7, b.base, y0 + 1.6);
    M.box(rend, Fc, -6, 6, 0, 1.4, y0 + 1.6, top);
    const dc = Fc.w(0, 1.42); M.arch(stoneK, [dc[0], y0 + 1.7, dc[1]], Fc.u, Fc.v, 4.0, 4.5, 'round', 0.0); M.arch(KEYS.dark, [dc[0], y0 + 1.7, dc[1]], Fc.u, Fc.v, 3.4, 4.1, 'round', 0.05);
    for (let k = 0; k < 5; k++) M.box(stoneK, Fc, -3.0, 3.0, 1.4, 1.4 + 0.45 * (5 - k), b.base, y0 + 0.2 + 0.3 * k);
    for (const sg of [-3.4, 0, 3.4]) for (const yy of [y0 + 5.7, y0 + 9.6]) { const p = Fc.w(sg, 1.42); M.arch(stoneK, [p[0], yy - 0.1, p[1]], Fc.u, Fc.v, 1.9, 2.8, 'flat', 0.0); M.arch(KEYS.glass, [p[0], yy, p[1]], Fc.u, Fc.v, 1.5, 2.5, 'flat', 0.05); }
    for (const s of [-5.7, -5.0, 5.0, 5.7]) { M.box(stoneK, Fc, s - 0.25, s + 0.25, 1.4, 1.75, ygf, top - 1.0); M.box(stoneK, Fc, s - 0.36, s + 0.36, 1.4, 1.85, top - 1.4, top - 1.0); }
    bandE(M, stoneK, [{ a: Fc.w(-6.2, 0), b: Fc.w(6.2, 0), l: 12.4, t: Fc.u, n: Fc.v }], ygf, 0.5, 1.6);
    pediment(M, stoneK, rend, stoneK, Fc, 6.3, -1.0, 1.9, top, 2.3);
    M.box(KEYS.copper('#8a6a2a'), Fc, -0.7, 0.7, 1.9, 2.0, top + 0.4, top + 1.5);   // the coat of arms
    bandE(M, stoneK, [fac], top, 0.9, 0.12);
    for (const s of [0.7, fac.l - 0.7]) { const Fp = ef(fac, s, 0); M.box(stoneK, Fp, -0.5, 0.5, -0.1, 0.5, top, top + 1.3); M.box(KEYS.concrete, Fp, -0.25, 0.25, 0, 0.3, top + 1.3, top + 2.1); }   // pedestals and their devils
  }
  return { key: 'printing_office', name: 'Queensland Government Printing Office', ids, M };
}

// ---- 19. Harris Terrace (1865-66): six brick houses under one tiled gable roof, a two-storey cast-iron verandah along the street
// (bull-nose iron roof), a parapet with the plaque, six chimneys, a barrel dormer to each house, round-arched rear wings.
function harrisTerrace(L, byId) {
  const M = meshSet(), ids = new Set(), brick = KEYS.brick('#9a5640'), cream = KEYS.render('#e6dcc4'), tile = KEYS.slate('#4d545c'), iron = KEYS.iron('#8f969a'), ci = KEYS.castIron;   // slate per the QHR history (L27), not terracotta
  for (const b of byId.get(23579352) || []) {
    ids.add(b.id);
    const E = edgesOf(b.ring), y0 = b.y0, eaveH = 7.6, ye = y0 + eaveH, fac = longest(E, (e) => e.l > 30 && dotE(e, D_NE) > 0.7);
    block(M, b, { wall: brick, plinth: KEYS.stone('#b8a888'), trim: cream, roof: tile, eaveH, storeys: 2, pitch: 40, maxRise: () => 3.9,
      win: { kind: 'round', w: 1.0, h: 1.9, sill: 0.9, bay: 3.4, minEdge: 3, skip: (e) => e === fac } });
    if (!fac) continue;
    const sw = fac.l / 6;
    verandah(M, fac, 0.3, fac.l - 0.3, y0, y0 + 6.6, 2.4, { roofKey: iron, postKey: ci, postEvery: sw / 2, floorY: y0 + 3.6, floorKey: KEYS.timber('#6a5a48'), railKey: ci });
    for (let k = 0; k < 6; k++) {
      const s0 = k * sw;
      for (const f of [0.2, 0.5, 0.8]) { const P = eP(fac, s0 + sw * f, 0, y0 + 3.9); M.arch(cream, P, fac.t, fac.n, 1.2, 2.5, 'flat', 0.02); M.arch(KEYS.glass, P, fac.t, fac.n, 0.95, 2.35, 'flat', 0.05); }
      for (const f of [0.17, 0.83]) { const P = eP(fac, s0 + sw * f, 0, y0 + 1.0); M.arch(cream, P, fac.t, fac.n, 1.3, 1.9, 'flat', 0.02); M.arch(KEYS.glass, P, fac.t, fac.n, 1.0, 1.8, 'flat', 0.05); }
      M.arch(KEYS.timber('#4a3a30'), eP(fac, s0 + sw * 0.5, 0, y0 + 0.3), fac.t, fac.n, 1.1, 2.4, 'round', 0.05);
      dormer(M, fac, s0 + sw * 0.5, 1.2, ye, brick, tile, KEYS.glass);
    }
    bandE(M, cream, [fac], ye, 1.0, 0.15);
    M.box(KEYS.stone('#efe6d2'), ef(fac, fac.l / 2, 0), -1.5, 1.5, 0.15, 0.25, ye + 0.15, ye + 0.85);
    for (let k = 1; k <= 6; k++) { const Fc = ef(fac, Math.min(fac.l - 0.8, k * sw), -5.4); M.box(brick, Fc, -0.5, 0.5, -0.35, 0.35, ye + 0.8, ye + 5.6); M.box(cream, Fc, -0.62, 0.62, -0.47, 0.47, ye + 5.6, ye + 5.85); }
  }
  return { key: 'harris_terrace', name: 'Harris Terrace', ids, M };
}

// ---- 20. Commissariat Store (1828-29, convict-built): three storeys, the lower two sandstone / Brisbane tuff and the top
// rendered brick (1913), a hipped iron roof with a fleche, a gable over the river elevation's central bay with a bullseye
// window, a double door with fanlight, an arched hood over the William St doors, two dormers to William St.
function commissariat(L, byId) {
  const M = meshSet(), ids = new Set(), tuff = KEYS.stone('#a8908a'), cream = KEYS.render('#d6cdbd'), trim = KEYS.stone('#bdb8ae'), roof = KEYS.iron('#5f666a');
  for (const b of byId.get(23579447) || []) {
    ids.add(b.id);
    const E = edgesOf(b.ring), F = obbFrame(b.ring), y0 = b.y0, yl = y0 + 6.9, ye = y0 + 10.0;
    const river = longest(E, (e) => e.l > 20 && dotE(e, D_SW) > 0.7), ne = E.filter((e) => e.l > 10 && dotE(e, D_NE) > 0.7);
    M.wallRing(tuff, b.ring, b.base, yl); M.wallRing(cream, b.ring, yl, ye);
    bandE(M, trim, E, yl, 0.25, 0.1, 2); bandE(M, trim, E, ye - 0.3, 0.3, 0.2, 0);
    const wopt = { y0: y0 + 0.9, fh: 3.4, storeys: 2, glass: KEYS.glass, surround: trim, kind: 'flat', w: 0.9, h: 1.5, sill: 0.5, bay: 3.7, minEdge: 3 };
    windows(M, b.ring, { ...wopt, skip: (e) => e === river });
    windows(M, b.ring, { ...wopt, skip: (e) => e !== river, pattern: (q, nb, f) => !(q === Math.floor(nb / 2) && f < 2) });
    windows(M, b.ring, { ...wopt, y0: y0 + 7.1, storeys: 1, h: 1.7, w: 1.0 });
    roofscape(M, F, rectCells(b.ring, F, 0.8, 2), { roofKey: roof, wallKey: cream, copeKey: trim, eave: () => ye, pitch: 28, maxRise: () => 2.4, form: () => 'hip', ring: b.ring });
    const c = centroid(b.ring);
    M.cylinder(roof, c[0], c[1], 0.9, 0.9, ye + 1.8, ye + 3.4, 8, false); M.cylinder(roof, c[0], c[1], 1.15, 0.0, ye + 3.4, ye + 6.2, 8, false);
    if (river) {
      const Ff = ef(river, river.l / 2, 0);
      M.box(tuff, Ff, -4.2, 4.2, 0, 0.5, b.base, yl); M.box(cream, Ff, -4.2, 4.2, 0, 0.5, yl, ye);
      pediment(M, roof, cream, trim, Ff, 4.4, -3.0, 0.6, ye, 3.0);
      const bp = Ff.w(0, 0.62); M.arch(trim, [bp[0], ye + 0.7, bp[1]], Ff.u, Ff.v, 1.5, 1.5, 'round', 0.0); M.arch(KEYS.glass, [bp[0], ye + 0.85, bp[1]], Ff.u, Ff.v, 1.1, 1.1, 'round', 0.05);
      for (const [yy, hh, kd] of [[y0 + 0.3, 3.2, 'round'], [yl + 0.4, 2.4, 'flat']]) { const dp = Ff.w(0, 0.52); M.arch(trim, [dp[0], yy - 0.1, dp[1]], Ff.u, Ff.v, 2.6, hh + 0.3, kd, 0.0); M.arch(KEYS.dark, [dp[0], yy, dp[1]], Ff.u, Ff.v, 2.1, hh, kd, 0.05); }
    }
    for (const e of ne) dormer(M, e, e.l / 2, 1.2, ye, cream, roof, KEYS.glass);
    if (ne.length) {   // the arched hood on twin corbels over the William St doors
      const e = ne[0], Fh = ef(e, e.l, 0);
      M.box(trim, Fh, -1.5, 1.5, 0, 1.0, y0 + 3.3, y0 + 3.6); for (const u of [-1.2, 1.2]) M.box(trim, Fh, u - 0.18, u + 0.18, 0, 0.7, y0 + 2.7, y0 + 3.3);
      const dp = Fh.w(0, 0.04); M.arch(KEYS.dark, [dp[0], y0 + 0.3, dp[1]], Fh.u, Fh.v, 2.2, 2.9, 'round', 0.03);
    }
  }
  return { key: 'commissariat_store', name: 'Commissariat Store', ids, M };
}

// ---- 20b. Department of Primary Industries Building (former Immigration Depot, 1865-66, Charles Tiffin; extended 1898, Thomas
// Pye / John Murdoch; Queensland Heritage Register 601093; now National Trust House, William St). Sources: Wikipedia
// "Department of Primary Industries Building" + QHR. Unpainted natural-toned render on the William St front (painted render
// on the rear wing), a porphyry basement, tall paired timber sashes in a regular rhythm, a central two-storey gabled projection
// with a round-arched door and a date shield ("1898"), jettied eaves and a hipped galvanised-iron roof. The OSM ring is the
// post-1994 cruciform footprint. [I]: the front is the longest facade turned to William St (north-east). The site falls ~10 m
// from William St to the rear, so every level is taken from the terrain: the eave is one level for the whole building
// (2 storeys over the high ground at the front, 3-4 levels incl. the lower ground at the rear) and no roof sits below a wall.
function dpiBuilding(L, byId) {
  const M = meshSet(), ids = new Set(), front_ = KEYS.render('#cdbb98'), rear_ = KEYS.render('#c3b08e'), trim = KEYS.stone('#ddd0b0'), por = KEYS.stone('#6e5650'), roof = KEYS.iron('#4a5155');
  const G = (x, z) => L.terrainY(x, z);
  for (const b of byId.get(23579480) || []) {
    ids.add(b.id);
    const E = edgesOf(b.ring), F = obbFrame(b.ring), base = b.base;
    const front = longest(E, (e) => e.l > 5 && dotE(e, D_NE) > 0.85);
    let gmax = -1e9; for (const p of b.ring) gmax = Math.max(gmax, G(p[0], p[1]));
    const gF = front ? G(front.a[0] + front.t[0] * front.l / 2 + front.n[0] * 0.5, front.a[1] + front.t[1] * front.l / 2 + front.n[1] * 0.5) : b.y0 + 8;
    const ye = Math.max(gF + 8.6, gmax + 4.4);   // eave level (jettied eave band top)
    const isFront = (e) => dotE(e, D_NE) > 0.3 || dotE(e, D_NW) > 0.3 && dotE(e, D_NE) > -0.2;
    // walls: porphyry basement stepping with the ground, render above, in ~2.4 m runs
    for (const e of E) {
      const k = Math.max(1, Math.round(e.l / 2.4)), wall = isFront(e) ? front_ : rear_;
      for (let i = 0; i < k; i++) {
        const s0 = e.l * i / k, s1 = e.l * (i + 1) / k, A = [e.a[0] + e.t[0] * s0, e.a[1] + e.t[1] * s0], B = [e.a[0] + e.t[0] * s1, e.a[1] + e.t[1] * s1];
        const g = Math.max(G(A[0] + e.n[0], A[1] + e.n[1]), G(B[0] + e.n[0], B[1] + e.n[1])), pt = Math.min(Math.max(base + 1, g + 0.9), ye - 3);
        const q = (key, y0, y1) => M.quad(key, [A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]], [e.n[0], 0, e.n[1]]);
        q(por, base, pt); q(wall, pt, ye);
      }
    }
    bandE(M, trim, E, ye - 0.35, 0.35, 0.35, 0);   // jettied eave
    bandE(M, trim, E, ye - 1 - 3.9 * 1 + 0.2, 0.2, 0.08, 2.5);   // first-floor sill band of the top storey
    const fl = (k) => ye - 3.6 - 3.9 * k;   // window bottom of storey k (k = 0 top)
    for (const e of E) {
      if (e.l < 3.2) continue;
      const nb = Math.max(1, Math.floor(e.l / 2.5)), pitch = e.l / nb, mid = e.l / 2;
      for (let q = 0; q < nb; q++) {
        const s = (q + 0.5) * pitch, P0 = [e.a[0] + e.t[0] * s, e.a[1] + e.t[1] * s], g = G(P0[0] + e.n[0], P0[1] + e.n[1]);
        const nearDoor = front && e === front && Math.abs(s - mid) < 3.4;
        for (let k = 0; k < 6; k++) {
          const y = fl(k); if (y < g + 0.5 || y < base + 0.9) break;
          if (nearDoor) continue;
          M.arch(trim, [P0[0], y - 0.1, P0[1]], e.t, e.n, 1.85, 2.75, 'flat', 0.03);
          for (const sg of [-1, 1]) { const Q = [P0[0] + e.t[0] * sg * 0.42, y, P0[1] + e.t[1] * sg * 0.42]; M.arch(KEYS.glass, Q, e.t, e.n, 0.66, 2.45, 'flat', 0.06); }
        }
      }
    }
    // roofs: one hip per rectangle of the plan, all at the one eave level, so every roof sits on walls
    roofscape(M, F, rectCells(b.ring, F, 0.8, 2), { roofKey: roof, wallKey: front_, copeKey: trim, eave: () => ye, pitch: 28, maxRise: () => 2.6, form: () => 'hip', ring: b.ring });
    if (front) {
      const Ff = ef(front, front.l / 2, 0), hw = Math.min(2.6, front.l / 2 - 0.4), gm = [-hw - 0.2, 0, hw + 0.2].map((u) => G(...Ff.w(u, 0.8))), gl = Math.min(...gm), gd = Math.max(...gm), yd = gd + 0.2;
      M.box(front_, Ff, -hw, hw, 0, 0.7, gl - 0.6, ye); M.box(trim, Ff, -hw - 0.2, hw + 0.2, 0, 0.75, gl - 0.6, yd + 3.9);
      pediment(M, roof, front_, trim, Ff, hw + 0.2, -0.2, 0.7, ye, 2.2);
      const bp = Ff.w(0, 0.76); M.arch(trim, [bp[0], yd, bp[1]], Ff.u, Ff.v, 2.0, 3.3, 'round', 0.0); M.arch(KEYS.dark, [bp[0], yd + 0.1, bp[1]], Ff.u, Ff.v, 1.5, 2.8, 'round', 0.05);
      const yw = fl(0); M.arch(trim, [bp[0], yw - 0.1, bp[1]], Ff.u, Ff.v, 1.5, 2.8, 'flat', 0.0); M.arch(KEYS.glass, [bp[0], yw, bp[1]], Ff.u, Ff.v, 0.9, 2.4, 'flat', 0.04);
      M.box(trim, Ff, -0.45, 0.45, 0.7, 0.85, ye + 0.6, ye + 1.5);   // the date shield in the pediment
      for (const sg of [-1, 1]) { const Pc = Ff.w(sg * (hw + 1.6), 0.15), gc = G(Pc[0], Pc[1]); M.box(por, Ff, sg * (hw + 1.6) - 0.5, sg * (hw + 1.6) + 0.5, 0.0, 0.3, gc - 0.5, gc + 0.9); }   // lightwell coping each side of the entrance
    }
  }
  return { key: 'dpi_building', name: 'Department of Primary Industries Building (National Trust House)', ids, M };
}

// ---- 22. Old Government House (Charles Tiffin, 1860-62; OSM 361550693; QHR 600118). Hand-placed on the OSM ring in a local
// frame (u = bearing 49 deg NE, v = bearing 139 deg SE) whose origin is ring vertex 27. The FRONT is the SE face (ring edges
// 27-31, v = 0..5.1): proved by matching the footprint to the Commons "Front facade view" photo, a symmetric face with a
// central projecting portico between two arcaded runs; the two bows sit on the NE (garden) and SW flanks, the stepped
// service wings on the NW. [S] sourced (photos, Wikipedia, ring) / [I] inferred.
//   [S] two storeys, sandstone, 3-bay round-arched ground arcades with an upper verandah either side of the portico,
//   [S] flat-roofed 4-support portico (2 piers + 2 columns) with an arched door, pedimented upper block with 3 louvred windows,
//   [S] two semicircular bows with a ground Ionic colonnade, upper balcony on posts and a conical-hip metal cap,
//   [S] low hipped metal roofs, tall plain chimney stacks; [I] stack positions, storey heights, the courtyard filled in.
function oldGovHouse(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const sand = KEYS.stone('#d4bf9b'), trim = KEYS.stone('#e7dcc4'), roof = KEYS.iron('#6a7476'), dark = KEYS.dark, glass = KEYS.glass, ci = KEYS.castIron, plinth = KEYS.stone('#a99573');
  for (const b of byId.get(361550693) || []) {
    ids.add(b.id);
    const R = b.ring, F = frame(R[27], norm2([Math.sin(49 * Math.PI / 180), -Math.cos(49 * Math.PI / 180)])), W = (u, v) => F.w(u, v);
    const yF = b.y0 - 0.2, Y = (k) => yF + k;
    const EV = 10.0, EV_REAR = 9.0, EV_TAIL = 6.6, EV_BOW = 9.4;   // eave heights above the floor
    const loc = R.map((p) => F.l(p[0], p[1]));
    // wall plan (local u,v): the ring with the four arcade runs cut back 2.8 m (the verandah stands on the ring line) and the portico removed
    const D = 2.8, plan = [];
    loc.forEach(([u, v], i) => {
      if (i === 26) plan.push([D, -10.4]);
      else if (i === 27) plan.push([D, -D], [10.6, -D]);
      else if (i === 29 || i === 30) { /* portico: separate */ }
      else if (i === 31) plan.push([18.1, 0], [18.1, -D], [26.4, -D], [26.4, -15.3]);
      else if (i === 32) { /* NE run: replaced above */ }
      else if (i === 43) plan.push([u, v], [27.0, -22.6], [27.0, -38.2]);   // the NE arcade NW of bow B (Brisbane_03 "side view")
      else if ((i >= 14 && i <= 20) || (i >= 35 && i <= 41)) { const c = i < 30 ? [-2.1, -18.15] : [30.9, -18.95], k = 2.35 / 3.65; plan.push([c[0] + (u - c[0]) * k, c[1] + (v - c[1]) * k]); }   // bow walls pulled back behind the colonnade
      else if (i === 28) plan.push([10.6, -D], [10.6, 0]);
      else plan.push([u, v]);
    });
    // i==28 pushes (10.6,-D) again after i==27 did: drop exact repeats
    const pl = plan.filter((p, i) => { const q = plan[(i + plan.length - 1) % plan.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05; });
    const wr = pl.map((p) => W(p[0], p[1]));
    const E = edgesOf(wr);
    const eaveAt = (u, v) => {
      if (v < -44.1) return EV_TAIL;
      if (v < -38.3) return EV_REAR;
      if ((u < -0.4 || u > 30.0) && v < -14.2 && v > -22.9) return EV_BOW;
      return EV;
    };
    const gmin = (e) => Math.min(G(e.a[0], e.a[1]), G(e.b[0], e.b[1]), G((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2));
    // walls: plinth to yF, sandstone above, per edge with its eave
    for (const e of E) {
      const [lu, lv] = F.l((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2), ye = Y(eaveAt(lu, lv)), g = gmin(e) - 0.5, n = [e.n[0], 0, e.n[1]];
      const P = (p, y) => [p[0], y, p[1]];
      if (g < yF - 0.05) M.quad(plinth, P(e.a, g), P(e.b, g), P(e.b, yF), P(e.a, yF), n);
      M.quad(sand, P(e.a, Math.max(g, yF)), P(e.b, Math.max(g, yF)), P(e.b, ye), P(e.a, ye), n);
      if (e.l > 1.2) { bandEdge(M, trim, e, yF - 0.05, 0.28, 0.1); bandEdge(M, trim, e, ye - 0.5, 0.5, 0.25); if (ye > Y(8)) bandEdge(M, trim, e, Y(5.0), 0.3, 0.1); }
    }
    // arcade ends left open where an arcade run meets a wing: closed by the wall plan's end returns; fill the SW arcade's open v = -D end
    // ---- windows on the plain walls (not the bows, not the arcade back walls: those follow their bays below)
    const inBow = (u, v) => (u < -0.4 || u > 30.0) && v < -14.2 && v > -22.9;
    const arcadeBack = (e) => { const [u, v] = F.l((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2); return (Math.abs(v + D) < 0.1 && e.l > 3) || ((Math.abs(u - D) < 0.1 && v > -10.5 && v < 0) || (Math.abs(u - 26.4) < 0.1 && v < -D && v > -15.4) || (Math.abs(u - 27.0) < 0.1 && v < -22.5 && v > -38.3)) && e.l > 3; };
    const win = (e, s, yBot, h, wd = 1.0) => {
      const P0 = [e.a[0] + e.t[0] * s, yBot, e.a[1] + e.t[1] * s];
      if (yBot < G(P0[0] + e.n[0], P0[2] + e.n[1]) + 0.2 - 0.3) return;
      M.arch(trim, [P0[0], yBot - 0.12, P0[2]], e.t, e.n, wd + 0.5, h + 0.2, 'flat', 0.03); M.arch(glass, P0, e.t, e.n, wd, h, 'flat', 0.07);
      for (const sg of [-1, 1]) M.arch(dark, [P0[0] + e.t[0] * sg * (wd / 2 + 0.17), yBot, P0[2] + e.t[1] * sg * (wd / 2 + 0.17)], e.t, e.n, 0.3, h, 'flat', 0.09);   // shutters
    };
    for (const e of E) {
      if (e.l < 2.4 || arcadeBack(e)) continue;
      const [lu, lv] = F.l((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2); if (inBow(lu, lv) && e.l < 2.2) continue;
      const ye = eaveAt(lu, lv), nb = Math.max(1, Math.floor(e.l / 3.2)), pitch = e.l / nb;
      for (let i = 0; i < nb; i++) { const s = (i + 0.5) * pitch; win(e, s, Y(0.9), 2.6); if (ye > 8) win(e, s, Y(5.7), 2.6); }
    }
    // ---- arcade runs: piers on the ring line, a round-arched ground arcade, an upper verandah behind slim posts
    const run = (o, nl, len) => {
      const tl = [nl[1], -nl[0]], tw = norm2([F.u[0] * tl[0] + F.v[0] * tl[1], F.u[1] * tl[0] + F.v[1] * tl[1]]), nw = [-tw[1], tw[0]];
      const O = (s, d) => W(o[0] + tl[0] * s + nl[0] * d, o[1] + tl[1] * s + nl[1] * d), nb = Math.max(2, Math.round(len / 3.45)), bw = len / nb, Fm = (s) => frame(O(s, 0), tw);
      const gl = Math.min(...[0, len / 2, len].map((s) => { const p = O(s, 0.4); return G(p[0], p[1]); })) - 0.5;
      const ysp = Y(3.4), ytop = Y(5.0), pw = 0.42;
      for (let i = 0; i <= nb; i++) {   // piers and the upper posts
        const s = i * bw; M.box(sand, Fm(s), -pw, pw, -2 * pw, 0.02, gl, ysp); M.box(trim, Fm(s), -pw - 0.06, pw + 0.06, -2 * pw - 0.04, 0.06, ysp, ysp + 0.2);
        M.box(ci, Fm(s), -0.1, 0.1, -0.3, -0.1, ytop + 0.35, Y(9.1));
      }
      M.box(plinth, Fm(len / 2), -len / 2, len / 2, -D, 0.05, gl, yF);   // the arcade floor (on a raised podium)
      M.box(trim, Fm(len / 2), -len / 2 - 0.1, len / 2 + 0.1, -D, 0.2, ytop, ytop + 0.35);   // floor entablature / upper verandah deck
      M.box(ci, Fm(len / 2), -len / 2, len / 2, -0.2, -0.12, ytop + 0.35, ytop + 0.45); M.box(ci, Fm(len / 2), -len / 2, len / 2, -0.2, -0.12, ytop + 1.25, ytop + 1.35);
      { const a = O(0, -0.14), c3 = O(len, -0.14); M.quad(ci, [a[0], ytop + 0.45, a[1]], [c3[0], ytop + 0.45, c3[1]], [c3[0], ytop + 1.25, c3[1]], [a[0], ytop + 1.25, a[1]], [nw[0], 0, nw[1]]); M.quad(ci, [a[0], ytop + 0.45, a[1]], [c3[0], ytop + 0.45, c3[1]], [c3[0], ytop + 1.25, c3[1]], [a[0], ytop + 1.25, a[1]], [-nw[0], 0, -nw[1]]); }
      for (let i = 0; i < nb; i++) {
        const sm = (i + 0.5) * bw, a = i * bw + pw, c2 = (i + 1) * bw - pw, hw = (c2 - a) / 2, yc = ysp + hw;
        // spandrels over the round head, on the pier plane
        const Pp = (s, y) => { const p = O(s, 0.0); return [p[0], y, p[1]]; };
        for (const sg of [-1, 1]) {
          const edge = sg < 0 ? a : c2, pts = [Pp(edge, ytop), Pp(edge, ysp)];
          for (let k = 1; k <= 4; k++) { const th = k / 4 * Math.PI / 2; pts.push(Pp(sm + sg * Math.cos(th) * hw, ysp + Math.sin(th) * hw)); }
          pts.push(Pp(sm, ytop)); M.fan(sand, pts, [nw[0], 0, nw[1]]);
        }
        // the recess: doorway below, window above, on the back wall
        const Bk = O(sm, -D + 0.02), b0 = [Bk[0], yF, Bk[1]], bu = [Bk[0], Y(5.7), Bk[1]];
        M.arch(trim, b0, tw, nw, 1.9, 3.4, 'round', 0.02); M.arch(dark, b0, tw, nw, 1.4, 3.1, 'round', 0.06);
        M.arch(trim, [bu[0], bu[1] - 0.12, bu[2]], tw, nw, 1.5, 2.7, 'flat', 0.02); M.arch(glass, bu, tw, nw, 1.0, 2.5, 'flat', 0.06);
      }
      // verandah roof: a low skillion over the upper floor from the back wall to the ring line
      const A = O(0, -D), B2 = O(len, -D), A2 = O(0, 0.5), B3 = O(len, 0.5);
      M.quad(roof, [A[0], Y(9.7), A[1]], [B2[0], Y(9.7), B2[1]], [B3[0], Y(9.0), B3[1]], [A2[0], Y(9.0), A2[1]], [nw[0] * 0.2, 1, nw[1] * 0.2]);
      M.quad(roof, [A[0], Y(9.7), A[1]], [B2[0], Y(9.7), B2[1]], [B3[0], Y(9.0), B3[1]], [A2[0], Y(9.0), A2[1]], [-nw[0] * 0.2, -1, -nw[1] * 0.2]);   // soffit
      M.quad(trim, [A2[0], Y(9.0), A2[1]], [B3[0], Y(9.0), B3[1]], [B3[0], Y(8.7), B3[1]], [A2[0], Y(8.7), A2[1]], [nw[0], 0, nw[1]]);
    };
    run([0, 0], [0, 1], 10.6); run([18.1, 0], [0, 1], 11.1); run([0, -10.4], [-1, 0], 10.4); run([29.2, 0], [1, 0], 15.3); run([29.8, -22.6], [1, 0], 15.6);
    // the SW and NE arcade ends open to the verandah; close the arcade cells with a stone return at the front corners and the wing ends
    // ---- portico: 4 supports (2 piers, 2 columns), arched door and side lights, flat roof with a parapet, steps
    {
      const Fp = frame(W(14.35, 0), F.u), pw = 3.75, gl = Math.min(...[[-pw, 5.1], [pw, 5.1], [0, 5.1]].map(([a, d]) => G(...Fp.w(a, d)))) - 0.5, yt = Y(5.0);
      for (const sx of [-3.4, 3.4]) M.box(sand, Fp, sx - 0.5, sx + 0.5, 4.4, 5.1, gl, yt - 0.7);
      for (const sx of [-1.25, 1.25]) { M.cylinder(sand, ...Fp.w(sx, 4.75), 0.36, 0.3, gl, yt - 0.7, 10, false); M.box(trim, Fp, sx - 0.55, sx + 0.55, 4.2, 5.3, yt - 0.7, yt - 0.5); }
      for (const sx of [-3.4, 3.4]) M.box(trim, Fp, sx - 0.62, sx + 0.62, 4.28, 5.2, yt - 0.7, yt - 0.5);
      for (const sg of [-1, 1]) for (const dd of [0.45]) M.box(sand, Fp, sg * 3.4 - 0.4, sg * 3.4 + 0.4, dd - 0.4, dd + 0.4, gl, yt - 0.7);   // back piers against the wall
      M.box(trim, Fp, -pw - 0.2, pw + 0.2, 0, 5.3, yt - 0.5, yt + 0.15);   // entablature and flat roof slab
      M.box(sand, Fp, -pw - 0.1, pw + 0.1, 4.9, 5.2, yt + 0.15, yt + 1.0);   // front parapet
      for (const sg of [-1, 1]) M.box(sand, Fp, sg * (pw + 0.1) - (sg > 0 ? 0.3 : 0), sg * (pw + 0.1) + (sg < 0 ? 0.3 : 0), 0, 5.2, yt + 0.15, yt + 1.0);
      const wp = Fp.w(0, 0.03), wn = [F.v[0], F.v[1]];
      M.arch(trim, [wp[0], yF, wp[1]], F.u, wn, 2.6, 4.0, 'round', 0.02); M.arch(dark, [wp[0], yF, wp[1]], F.u, wn, 2.0, 3.6, 'round', 0.06);
      for (const sg of [-1, 1]) { const q = Fp.w(sg * 2.15, 0.03); M.arch(trim, [q[0], yF, q[1]], F.u, wn, 1.1, 3.0, 'round', 0.02); M.arch(glass, [q[0], yF, q[1]], F.u, wn, 0.8, 2.7, 'round', 0.06); }
      M.box(plinth, Fp, -pw - 0.2, pw + 0.2, 0, 5.3, gl, yF);   // portico floor
      for (let k = 0; k < 7; k++) { const g = G(...Fp.w(0, 5.3 + k * 0.4)); if (yF - 0.24 * k < g + 0.05) break; M.box(plinth, Fp, -pw - 0.4 - k * 0.2, pw + 0.4 + k * 0.2, 5.1, 5.5 + k * 0.4, g - 0.3, yF - 0.24 * k - 0.0); }
      // upper pedimented block: three louvred windows, a pediment on the front plane
      const Fb = frame(W(14.35, 0), F.u), hw = 3.75;
      M.box(sand, Fb, -hw, hw, -D, 0, Y(5.0), Y(EV));
      pediment(M, roof, sand, trim, Fb, hw + 0.2, -D, 0.35, Y(EV), 1.9);
      for (const sx of [-2.2, 0, 2.2]) { const q = Fb.w(sx, 0.02); M.arch(trim, [q[0], Y(5.6), q[1]], F.u, wn, 1.3, 3.0, 'flat', 0.02); M.arch(dark, [q[0], Y(5.7), q[1]], F.u, wn, 0.95, 2.7, 'flat', 0.06); }
    }
    // ---- the two bows: ground Ionic colonnade, balcony rail on slim posts, conical-hip metal cap
    const bow = (cu, cv, r, face) => {
      const C = W(cu, cv), n = 9;
      for (let i = 0; i < n; i++) {
        const th = (i / (n - 1) - 0.5) * Math.PI, dl = [Math.cos(th) * face, Math.sin(th)], dw = [F.u[0] * dl[0] + F.v[0] * dl[1], F.u[1] * dl[0] + F.v[1] * dl[1]], P = [C[0] + dw[0] * (r + 0.4), C[1] + dw[1] * (r + 0.4)], g = G(P[0], P[1]);
        M.cylinder(sand, P[0], P[1], 0.3, 0.26, Math.max(g - 0.4, yF - 0.6), Y(4.4), 8, false); M.box(trim, frame(P, F.u), -0.4, 0.4, -0.4, 0.4, Y(4.4), Y(5.0));
        M.cylinder(ci, P[0], P[1], 0.07, 0.07, Y(5.0), Y(8.9), 4, false);
      }
      const arc = (rr, y0, y1, key, k = 14) => { for (let i = 0; i < k; i++) { const t0 = (i / k - 0.5) * Math.PI, t1 = ((i + 1) / k - 0.5) * Math.PI, p = (t, y) => { const dl = [Math.cos(t) * face, Math.sin(t)]; return [C[0] + (F.u[0] * dl[0] + F.v[0] * dl[1]) * rr, y, C[1] + (F.u[1] * dl[0] + F.v[1] * dl[1]) * rr]; }, tm = (t0 + t1) / 2, dl = [Math.cos(tm) * face, Math.sin(tm)]; M.quad(key, p(t0, y0), p(t1, y0), p(t1, y1), p(t0, y1), [F.u[0] * dl[0] + F.v[0] * dl[1], 0, F.u[1] * dl[0] + F.v[1] * dl[1]]); } };
      { const k = 14, pt = (rr, t, y) => { const dl = [Math.cos(t) * face, Math.sin(t)]; return [C[0] + (F.u[0] * dl[0] + F.v[0] * dl[1]) * rr, y, C[1] + (F.u[1] * dl[0] + F.v[1] * dl[1]) * rr]; };
        for (let i = 0; i < k; i++) { const t0 = (i / k - 0.5) * Math.PI, t1 = ((i + 1) / k - 0.5) * Math.PI;
          M.quad(plinth, pt(2.35, t0, Y(5.0)), pt(2.35, t1, Y(5.0)), pt(r + 0.55, t1, Y(5.0)), pt(r + 0.55, t0, Y(5.0)), [0, -1, 0]); M.quad(plinth, pt(2.35, t0, Y(5.45)), pt(2.35, t1, Y(5.45)), pt(r + 0.55, t1, Y(5.45)), pt(r + 0.55, t0, Y(5.45)), [0, 1, 0]);
          M.tri(plinth, [C[0], yF, C[1]], pt(r + 0.45, t0, yF), pt(r + 0.45, t1, yF), [0, 1, 0]); }   // ground-floor apron
        arc(r + 0.45, Math.min(...[0, 1, 2, 3, 4].map((q) => { const p = pt(r + 0.45, (q / 4 - 0.5) * Math.PI, 0); return G(p[0], p[2]); })) - 0.5, yF, plinth); }
      arc(r + 0.55, Y(5.0), Y(5.45), trim); arc(r + 0.5, Y(5.45), Y(6.4), ci); arc(r + 0.5, Y(8.9), Y(9.3), trim);
      M.cylinder(roof, C[0], C[1], r + 1.0, 0.2, Y(9.3), Y(11.5), 12, false);
    };
    bow(-2.1, -18.15, 3.65, -1); bow(30.9, -18.95, 3.65, 1);
    for (const sg of [-1, 1]) { const q = W(36.2, -18.95 + sg * 2.5), g = G(q[0], q[1]); M.cylinder(sand, q[0], q[1], 0.4, 0.36, g - 0.2, g + 0.85, 8, true); }   // the two stone spheres at the NE bow steps [S: photos 2, 4]
    // ---- roofs: hips on each range (eaves above the walls)
    const hip = (u0, u1, v0, v1, ye, rise, ov = 0.45) => M.hip(roof, F, u0, u1, v0, v1, Y(ye), Y(ye + rise), ov);
    hip(2.8, 26.4, -14.6, -D, EV, 2.3); hip(-2.1, 31.0, -22.9, -14.5, EV, 1.7); hip(0, 29.8, -38.2, -22.7, EV, 2.2); hip(0, 29.8, -44.2, -38.2, EV_REAR, 1.2); hip(5.2, 30.5, -50, -44.2, EV_TAIL, 1.5, 0.4);
    // ---- chimneys: tall plain sandstone stacks [I positions]
    for (const [u, v, h] of [[8, -8.7, 13.4], [21, -8.7, 13.4], [14.5, -18.8, 12.9], [6, -30, 12.4], [24, -30, 12.4], [14, -41, 11.2], [26, -47, 9.3]]) {
      const Fc = frame(W(u, v), F.u); M.box(sand, Fc, -0.6, 0.6, -0.6, 0.6, Y(EV - 0.5), Y(h)); M.box(trim, Fc, -0.75, 0.75, -0.75, 0.75, Y(h), Y(h + 0.3));
    }
    { const P = (u, y) => { const q = W(u, -44.2); return [q[0], y, q[1]]; }; M.quad(sand, P(5.2, Y(EV_TAIL)), P(29.8, Y(EV_TAIL)), P(29.8, Y(EV_REAR)), P(5.2, Y(EV_REAR)), [-F.v[0], 0, -F.v[1]]);   // NW wall of the rear block above the low tail wing
      for (let u = 8; u < 29; u += 4.2) { const q = W(u, -44.22); M.arch(trim, [q[0], Y(EV_TAIL) + 0.4, q[1]], F.u, [-F.v[0], -F.v[1]], 1.6, 1.9, 'flat', 0.03); M.arch(glass, [q[0], Y(EV_TAIL) + 0.5, q[1]], F.u, [-F.v[0], -F.v[1]], 1.1, 1.6, 'flat', 0.06); } }
    // rear carriage entry: a round-arched opening on the NW end (edge 60) [S: "rear view" photo]
    const e60 = E.reduce((best, e) => { const [lu, lv] = F.l((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2); return lv < -48 && e.l > (best ? best.l : 0) ? e : best; }, null);
    if (e60) { const m = [(e60.a[0] + e60.b[0]) / 2, (e60.a[1] + e60.b[1]) / 2]; M.arch(trim, [m[0], yF, m[1]], e60.t, e60.n, 3.4, 4.3, 'round', 0.03); M.arch(dark, [m[0], yF, m[1]], e60.t, e60.n, 2.8, 3.9, 'round', 0.07); }
  }
  return { key: 'old_government_house', name: 'Old Government House (QUT Gardens Point)', ids, M };
}

// ---- 21. Queens Gardens (node-sited like the Shrine: no OSM ids; the map's park polygon, paths and trees stay): the Queen
// Victoria statue (Brock replica, 1906) on its granite steps and sandstone pedestal with the 1915 Krupp gun behind it, the
// T.J. Ryan statue (MacKennal, 1925), the lily pond, and cast-iron lamps along the diagonal path.
function queensGardens(L) {
  const M = meshSet(), T = L.terrainY, gran = KEYS.granite('#7f7b78'), sand = KEYS.stone('#b89a68'), bronze = KEYS.copper('#4f4a36'), ci = KEYS.castIron;
  const g4 = (C, h) => { const v = [T(C[0], C[1])]; for (const [a, b] of [[h, h], [-h, h], [h, -h], [-h, -h]]) v.push(T(C[0] + a, C[1] + b)); return [Math.min(...v), Math.max(...v)]; };
  const figure = (F, y, h, key) => {
    M.cylinder(key, F.c[0], F.c[1], h * 0.2, h * 0.11, y, y + h * 0.5, 8, true);
    M.box(key, F, -h * 0.13, h * 0.13, -h * 0.08, h * 0.08, y + h * 0.5, y + h * 0.82);
    M.box(key, F, -h * 0.06, h * 0.06, -h * 0.06, h * 0.06, y + h * 0.82, y + h * 0.96);
    M.box(key, F, -h * 0.19, -h * 0.13, -h * 0.05, h * 0.05, y + h * 0.58, y + h * 0.78);
    M.box(key, F, h * 0.13, h * 0.19, -h * 0.05, h * 0.05, y + h * 0.58, y + h * 0.78);
  };
  const face = (C, to) => { const f = norm2([to[0] - C[0], to[1] - C[1]]); return frame(C, [f[1], -f[0]]); };   // v = facing
  // Queen Victoria: faces away from the gun
  { const C = [336.84, 994.03], F = face(C, [2 * 336.84 - 356.74, 2 * 994.03 - 980.26]), [g0, g1] = g4(C, 2), y = g1;
    for (let k = 0; k < 3; k++) M.box(gran, F, -2.0 + 0.3 * k, 2.0 - 0.3 * k, -2.0 + 0.3 * k, 2.0 - 0.3 * k, g0 - 0.3, y + 0.18 * (k + 1));
    M.box(gran, F, -1.2, 1.2, -1.2, 1.2, y + 0.54, y + 2.0); M.box(gran, F, -1.0, 1.0, -1.0, 1.0, y + 2.0, y + 2.25);
    M.box(sand, F, -0.85, 0.85, -0.85, 0.85, y + 2.25, y + 3.9); M.box(sand, F, -1.0, 1.0, -1.0, 1.0, y + 3.9, y + 4.15);
    figure(F, y + 4.15, 2.6, bronze); M.cylinder(bronze, C[0] + F.u[0] * 0.55, C[1] + F.u[1] * 0.55, 0.04, 0.04, y + 4.9, y + 6.6, 4, false);
  }
  // T.J. Ryan: faces the William / Elizabeth corner
  { const C = [283, 974.5], F = face(C, [255, 973]), [g0, g1] = g4(C, 1.4), y = g1;
    M.box(gran, F, -1.4, 1.4, -1.4, 1.4, g0 - 0.3, y + 0.25); M.box(gran, F, -1.1, 1.1, -1.1, 1.1, y + 0.25, y + 1.2);
    M.box(sand, F, -0.8, 0.8, -0.8, 0.8, y + 1.2, y + 2.6); M.box(gran, F, -0.95, 0.95, -0.95, 0.95, y + 2.6, y + 2.8);
    M.box(KEYS.copper('#8a6a2a'), F, -0.4, 0.4, 0.8, 0.86, y + 1.6, y + 2.2);
    figure(F, y + 2.8, 2.3, bronze);
  }
  // the 1915 Krupp gun behind the Queen
  { const C = [356.74, 980.26], F = face(C, [336.84, 994.03]), y = T(C[0], C[1]);
    M.box(gran, F, -1.1, 1.1, -1.5, 1.5, y - 0.3, y + 0.25); M.box(bronze, F, -0.45, 0.45, -1.2, 0.6, y + 0.25, y + 0.95);
    M.box(bronze, F, -0.75, 0.75, 0.5, 0.6, y + 0.4, y + 1.5); M.box(bronze, F, -0.17, 0.17, -0.3, 3.0, y + 0.8, y + 1.15);
    for (const sg of [-1, 1]) M.box(ci, F, sg * 0.62 - 0.08, sg * 0.62 + 0.08, -0.7, 0.3, y + 0.25, y + 1.1);
  }
  // the lily pond west of the Queen, coping and still water
  { const C = [319, 997.5], u = norm2([-0.945, -0.325]), F = frame(C, u), hu = 3.2, hv = 2.2; let g0 = 1e9, g1 = -1e9;
    for (const [a, b] of [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv], [0, 0]]) { const q = F.w(a, b), t = T(q[0], q[1]); g0 = Math.min(g0, t); g1 = Math.max(g1, t); }
    const yt = g1 + 0.3;
    M.box(gran, F, -hu - 0.35, hu + 0.35, hv, hv + 0.35, g0 - 0.4, yt); M.box(gran, F, -hu - 0.35, hu + 0.35, -hv - 0.35, -hv, g0 - 0.4, yt);
    M.box(gran, F, -hu - 0.35, -hu, -hv, hv, g0 - 0.4, yt); M.box(gran, F, hu, hu + 0.35, -hv, hv, g0 - 0.4, yt);
    const P = (a, b) => { const q = F.w(a, b); return [q[0], g1 + 0.14, q[1]]; };
    M.quad(KEYS.dark, P(-hu, -hv), P(hu, -hv), P(hu, hv), P(-hu, hv), [0, 1, 0]);
  }
  // cast-iron lamps along the diagonal path
  const A = [331.3, 991.8], d = norm2([285.7 - 331.3, 976.1 - 991.8]), n = [-d[1], d[0]];
  for (const s of [8, 16, 24, 32, 40]) {
    const x = A[0] + d[0] * s + n[0] * 1.8, z = A[1] + d[1] * s + n[1] * 1.8, y = T(x, z), Fl = frame([x, z], d);
    M.cylinder(ci, x, z, 0.1, 0.05, y, y + 3.6, 6, false); M.box(ci, Fl, -0.1, 0.1, -0.1, 0.1, y + 3.6, y + 3.95); M.box(ci, Fl, -0.14, 0.14, -0.14, 0.14, y + 3.95, y + 4.02);
  }
  return { key: 'queens_gardens', name: "Queens Gardens (statues, pond, lamps)", ids: new Set(), M };
}

// ---- 24. Gallery of Modern Art (Architectus, 2006; OSM 24228971). The 7-point ring is a 102 x 66 m rectangle whose long axis
// runs bearing 49/229 (local u = 49 deg NE toward the river, v = 139 deg SE toward the plaza), origin ring vertex 0.
// Evidence: Commons photos (Kurilpa Bridge 2009, Stanley Place SW end, main entrance), Wikipedia, ring + map.json.
//   [S] NE end (river): two-three levels of clear glazing on exposed steel framing, a dark solid bay at its NW corner,
//   [S] one huge thin flat roof plane tapering to its edges, cantilevered several metres past every wall, a small plant box on top,
//   [S] SW end (Stanley Place): a dark charcoal-clad box cantilevered over a recessed ground floor of pale concrete columns and
//       glazing, a ribbon window with angled fins about 2/3 up, a roof skylight slot toward the far end,
//   [I] SE long side (plaza, 0 m from the footway): glazed pavilion wall with bracket struts under the roof edge,
//   [I] NW long side: no evidence, plain charcoal panel wall with slot windows; [I] the ring is the roof edge, walls stand 4-6 m inside it,
//   [I] heights (map.json's 12 m is a default): roof underside 11.4 m over the floor, slab 0.3 m at the edge to 0.8 m at the wall.
function goma(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const panel = KEYS.iron('#34373b'), under = KEYS.iron('#b8bcc0'), top_ = KEYS.iron('#dde0e1'), col = KEYS.render('#cfcdc6'), steel = KEYS.iron('#454a50'), fin = KEYS.iron('#8d9298'), pod = KEYS.concrete;
  for (const b of byId.get(24228971) || []) {
    ids.add(b.id);
    const R = b.ring, a49 = 49 * Math.PI / 180, F = frame(R[0], [Math.sin(a49), -Math.cos(a49)]), W = (u, v) => F.w(u, v);
    const loc = R.map((p) => F.l(p[0], p[1])), U0 = Math.min(...loc.map((p) => p[0])), U1 = Math.max(...loc.map((p) => p[0])), V0 = Math.min(...loc.map((p) => p[1])), V1 = Math.max(...loc.map((p) => p[1]));
    let yF = 0; for (let v = V0 + 4; v <= V1 - 4; v += 4) yF = Math.max(yF, G(...W(U0 + 8, v))); yF = Math.min(yF + 0.1, 7.3);
    const yR = yF + 11.4, P3 = (u, v, y) => { const q = W(u, v); return [q[0], y, q[1]]; };
    const wu0 = U0 + 6, wu1 = U1 - 5, wv0 = V0 + 4, wv1 = V1 - 4, ua = U0 + 38;   // walls: A (dark box, SW) u wu0..ua, B (glazed, NE) ua..wu1
    // podium on the ring (concrete), its skirt following the falling ground to the river
    M.cap(pod, R, yF - 0.05, true);
    for (const e of edgesOf(R)) {
      const k = Math.max(1, Math.round(e.l / 4));
      for (let i = 0; i < k; i++) {
        const A = [e.a[0] + e.t[0] * e.l * i / k, e.a[1] + e.t[1] * e.l * i / k], B = [e.a[0] + e.t[0] * e.l * (i + 1) / k, e.a[1] + e.t[1] * e.l * (i + 1) / k];
        const yb = Math.min(G(A[0] + e.n[0] * 0.5, A[1] + e.n[1] * 0.5), G(B[0] + e.n[0] * 0.5, B[1] + e.n[1] * 0.5)) - 0.5;
        if (yb < yF - 0.05) M.quad(pod, [A[0], yb, A[1]], [B[0], yb, B[1]], [B[0], yF - 0.05, B[1]], [A[0], yF - 0.05, A[1]], [e.n[0], 0, e.n[1]]);
      }
    }
    // a wall plane in (u,v): from (ua,va) to (ub,vb) between y0..y1, outward normal n (local), pushed out by o
    const wall = (key, ua_, va, ub, vb, y0, y1, n, o = 0) => {
      const nw = [F.u[0] * n[0] + F.v[0] * n[1], F.u[1] * n[0] + F.v[1] * n[1]], P = (u, v, y) => { const q = W(u + n[0] * o, v + n[1] * o); return [q[0], y, q[1]]; };
      M.quad(key, P(ua_, va, y0), P(ub, vb, y0), P(ub, vb, y1), P(ua_, va, y1), [nw[0], 0, nw[1]]);
    };
    const glaz = (a, va, b2, vb, y0, y1, n, back = KEYS.iron('#8e9ca3')) => { wall(back, a, va, b2, vb, y0, y1, n, -0.25); wall(KEYS.glass, a, va, b2, vb, y0, y1, n); };   // glass over a dark interior
    // ---- A: dark charcoal box over a recessed ground floor (SW end)
    const yA = yF + 4.4;
    wall(panel, wu0, wv0, wu0, wv1, yA, yR, [-1, 0]);           // SW face (Stanley Place)
    wall(panel, wu0, wv0, ua, wv0, yA, yR, [0, -1]);            // NW side
    wall(panel, wu0, wv1, ua, wv1, yA, yR, [0, 1]);             // SE side
    // ribbon window with angled fins on the SW face, about 2/3 up [S]
    { const y0 = yF + 7.3, y1 = yF + 8.9; wall(KEYS.dark, wu0, wv0 + 5, wu0, wv1 - 5, y0, y1, [-1, 0], 0.06);
      for (let v = wv0 + 5; v <= wv1 - 5 + 0.01; v += 2.2) { const a = P3(wu0, v, y0), c = P3(wu0 - 0.55, v + 0.9, y0), d = P3(wu0 - 0.55, v + 0.9, y1), e2 = P3(wu0, v, y1); M.quad(fin, a, c, d, e2, [-F.u[0], 0, -F.u[1]]); M.quad(fin, a, c, d, e2, [F.u[0], 0, F.u[1]]); } }
    // two reveal lines in the panelling (staggered joints read as lighter lines)
    for (const yy of [yF + 6.2, yF + 9.9]) { wall(KEYS.iron('#505459'), wu0, wv0, wu0, wv1, yy, yy + 0.12, [-1, 0], 0.03); wall(KEYS.iron('#505459'), wu0, wv0, ua, wv0, yy, yy + 0.12, [0, -1], 0.03); wall(KEYS.iron('#505459'), wu0, wv1, ua, wv1, yy, yy + 0.12, [0, 1], 0.03); }
    for (let u = wu0 + 9; u < ua - 4; u += 8) { wall(KEYS.dark, u, wv0, u + 4.5, wv0, yF + 8.4, yF + 9.4, [0, -1], 0.05); wall(KEYS.dark, u, wv1, u + 4.5, wv1, yF + 8.4, yF + 9.4, [0, 1], 0.05); }
    // soffit of the box over the arcade, recessed glazing and pale columns
    M.quad(under, P3(wu0, wv0, yA), P3(ua, wv0, yA), P3(ua, wv1, yA), P3(wu0, wv1, yA), [0, -1, 0]);
    const gu = wu0 + 5.5, gv0 = wv0 + 3.5, gv1 = wv1 - 3.5;
    glaz(gu, gv0, gu, gv1, yF, yA, [-1, 0], KEYS.dark); glaz(gu, gv0, ua, gv0, yF, yA, [0, -1], KEYS.dark); glaz(gu, gv1, ua, gv1, yF, yA, [0, 1], KEYS.dark);
    wall(panel, ua, wv0, ua, gv0, yF, yA, [-1, 0]); wall(panel, ua, gv1, ua, wv1, yF, yA, [-1, 0]);   // the arcades end against B's dark return walls
    for (let v = wv0 + 1; v <= wv1; v += (wv1 - wv0 - 2) / 6) M.cylinder(col, ...W(wu0 + 0.8, v), 0.4, 0.4, yF, yA, 8, false);
    for (let u = wu0 + 12; u < ua; u += 12) for (const v of [wv0 + 0.8, wv1 - 0.8]) M.cylinder(col, ...W(u, v), 0.4, 0.4, yF, yA, 8, false);
    // ---- B: glazed pavilion (NE): glass to the roof on steel, floor edges at +3.8 and +7.6
    const mull = (face, u0, v0, u1, v1, step) => {   // vertical steel mullions along a face
      const len = Math.hypot(u1 - u0, v1 - v0), k = Math.max(1, Math.round(len / step)), t = [(u1 - u0) / len, (v1 - v0) / len];
      for (let i = 0; i <= k; i++) { const q = [u0 + t[0] * len * i / k, v0 + t[1] * len * i / k], c = W(q[0] + face[0] * 0.12, q[1] + face[1] * 0.12); M.box(steel, frame(c, F.u), -0.09, 0.09, -0.09, 0.09, yF, yR, { top: false }); }
    };
    const vd = wv0 + 13;   // the dark solid bay at the NW corner of the NE end [S]
    glaz(wu1, vd, wu1, wv1, yF, yR, [1, 0]); wall(panel, wu1, wv0, wu1, vd, yF, yR, [1, 0]);
    mull([1, 0], wu1, vd, wu1, wv1, 3.3);
    glaz(ua, wv1, wu1, wv1, yF, yR, [0, 1]); mull([0, 1], ua, wv1, wu1, wv1, 3.0);   // plaza side [I]
    wall(panel, ua, wv0, wu1, wv0, yF, yR, [0, -1]);                                            // NW side [I]
    for (let u = ua + 5; u < wu1 - 4; u += 9) for (const yy of [yF + 3.4, yF + 7.2]) wall(KEYS.dark, u, wv0, u + 5.5, wv0, yy, yy + 1.1, [0, -1], 0.05);
    for (const yy of [yF + 3.8, yF + 7.6]) {   // floor-edge bands behind the glass
      M.box(under, frame(W((wu1 + ua) / 2, wv1), F.u), -(wu1 - ua) / 2, (wu1 - ua) / 2, 0.02, 0.28, yy - 0.3, yy + 0.3);
      M.box(under, frame(W(wu1, (vd + wv1) / 2), F.u), -0.28, -0.02, -(wv1 - vd) / 2, (wv1 - vd) / 2, yy - 0.3, yy + 0.3);
    }
    // SW-end plane between A and B on the glazed (SE) side already glass; plaza-side struts bracing the roof edge [I]
    for (let u = ua + 4; u < wu1; u += 6) {
      const a = P3(u, wv1, yR - 3.0), c = P3(u, wv1 + 3.4, yR + 0.05), d = P3(u, wv1, yR);
      M.tri(steel, a, c, d, [F.v[0], 0, F.v[1]]); M.tri(steel, a, c, d, [-F.v[0], 0, -F.v[1]]);
    }
    // ---- the roof: one thin flat plane, tapering to the edge, over the whole ring
    const yt = yR + 0.8, ye = yR + 0.5, I = [[wu0 - 0.3, wv0 - 0.3], [wu1 + 0.3, wv0 - 0.3], [wu1 + 0.3, wv1 + 0.3], [wu0 - 0.3, wv1 + 0.3]], O = [[U0, V0], [U1, V0], [U1, V1], [U0, V1]];
    M.quad(top_, P3(...O[0], yt), P3(...O[1], yt), P3(...O[2], yt), P3(...O[3], yt), [0, 1, 0]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, ou = O[j][0] - O[i][0], ov = O[j][1] - O[i][1], l = Math.hypot(ou, ov), n = [ov / l, -ou / l], nw = [F.u[0] * n[0] + F.v[0] * n[1], F.u[1] * n[0] + F.v[1] * n[1]];
      if ((n[0] * (I[0][0] - O[i][0]) + n[1] * (I[0][1] - O[i][1])) > 0) { n[0] = -n[0]; n[1] = -n[1]; nw[0] = -nw[0]; nw[1] = -nw[1]; }
      M.quad(top_, P3(...O[i], ye), P3(...O[j], ye), P3(...O[j], yt), P3(...O[i], yt), [nw[0], 0, nw[1]]);   // edge
      M.quad(under, P3(...O[i], ye), P3(...O[j], ye), P3(...I[j], yR), P3(...I[i], yR), [-nw[0] * 0.15, -1, -nw[1] * 0.15]);   // tapering soffit
    }
    M.quad(under, P3(...I[0], yR), P3(...I[1], yR), P3(...I[2], yR), P3(...I[3], yR), [0, -1, 0]);
    M.quad(KEYS.dark, P3(ua - 3, wv0 + 8, yt + 0.03), P3(ua + 1, wv0 + 8, yt + 0.03), P3(ua + 1, wv1 - 8, yt + 0.03), P3(ua - 3, wv1 - 8, yt + 0.03), [0, 1, 0]);   // skylight slot [S]
    M.box(under, frame(W(wu1 - 24, (wv0 + wv1) / 2 - 6), F.u), -5, 5, -3.5, 3.5, yt, yt + 2.4);   // small plant box [S]
  }
  return { key: 'goma', name: 'Gallery of Modern Art (GOMA)', ids, M };
}

// ---- 25. State Library of Queensland (Robin Gibson 1988; Donovan Hill + Peddle Thorp 2006; OSM 146305691). The 27-point ring
// is rectilinear in a frame rotated bearing 59 (u toward the river, v = 149 deg), origin ring vertex 0; it is built as the
// maximal rectangles of that plan, each with its own height, so the stepped river front (ring edges 8-16) steps up away
// from the water. Only the faces the photos show are detailed.
//   [S] river face: a long low off-white concrete band with continuous dark ribbon windows under a planted roof (SE half);
//       the NW end taller off-white bays with ribbon windows under a flat glazed canopy with a green-glass roof-edge strip;
//       lower terraces (timber deck) at the front with an orange-red box on glass above [S: Commons riverside 2007, from river 2014]
//   [S] Wikipedia: 1988 straight-faced concrete and glass C shape, 2006 fifth floor + river addition, Stanley Place side
//   [I] Knowledge Walk = the 17 x 29 m slot cut into the NW side (ring edges 22-25): glazed on its three sides, open to the NW
//   [I] rect heights (the step pattern follows the ring and the 5 levels of map.json), SW/SE faces plain (no photo of them)
function slq(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const conc = KEYS.render('#d8d2c2'), conc2 = KEYS.stone('#bcb5a3'), dkG = KEYS.dark, glass = KEYS.glass, green = KEYS.copper('#566b3c'), deck = KEYS.timber('#8a6a46'), orange = KEYS.iron('#c0462c'), steel = KEYS.iron('#454a50');
  const gglass = 'glass_window|' + snap('#7fb59f');
  for (const b of byId.get(146305691) || []) {
    ids.add(b.id);
    const R = b.ring, a59 = 59 * Math.PI / 180, F = frame(R[0], [Math.sin(a59), -Math.cos(a59)]), W = (u, v) => F.w(u, v);
    const rects = rectCells(R, F, 1.5, 2).map((r) => {
      const cu = (r[0] + r[1]) / 2, cv = (r[2] + r[3]) / 2;
      const d = cu < 2 ? 13.5 : r[1] < 21 ? 21.5 : r[1] < 38 ? 28.0 : r[1] < 50 ? 24.0 : r[0] > 88 ? (cv < 50 ? 7.6 : 8.4) : cv < 20 ? 21.6 : 11.8, top = b.top - 28.05 + d;   // heights below the 5-level block: offsets from its top
      return { r, top, kind: cu < 2 ? 'A' : r[1] < 21 ? 'F' : r[1] < 38 ? 'B' : r[1] < 50 ? 'D' : r[0] > 88 ? 'T' : cv < 20 ? 'C' : 'E' };
    });
    const at = (u, v) => rects.find((q) => u > q.r[0] - 0.9 && u < q.r[1] + 0.9 && v > q.r[2] - 0.9 && v < q.r[3] + 0.9);
    const slotFace = (u, v) => u > 2.4 && u < 20.3 && v > -1.2 && v < 29.4;
    const nrm = (n) => [F.u[0] * n[0] + F.v[0] * n[1], 0, F.u[1] * n[0] + F.v[1] * n[1]];
    for (const q of rects) {
      const [u0, u1, v0, v1] = q.r, top = q.top;
      // roof
      const roofKey = q.kind === 'E' ? green : q.kind === 'T' ? deck : conc2;
      M.quad(roofKey, ...[[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => { const p = W(u, v); return [p[0], top, p[1]]; }), [0, 1, 0]);
      // four faces, each cut where neighbouring rects start/stop and every ~5 m for the ground
      for (const [n, a, c] of [[[1, 0], [u1, v0], [u1, v1]], [[-1, 0], [u0, v1], [u0, v0]], [[0, 1], [u1, v1], [u0, v1]], [[0, -1], [u0, v0], [u1, v0]]]) {
        const al = n[0] === 0 ? 0 : 1, lo = Math.min(a[al], c[al]), hi = Math.max(a[al], c[al]), cuts = new Set([lo, hi]);
        for (const o of rects) for (const x of [o.r[al * 2], o.r[al * 2 + 1]]) if (x > lo + 0.5 && x < hi - 0.5) cuts.add(x);
        const sorted = [...cuts].sort((x, y) => x - y), pieces = [];
        for (let i = 0; i + 1 < sorted.length; i++) { const k = Math.max(1, Math.round((sorted[i + 1] - sorted[i]) / 5)); for (let j = 0; j < k; j++) pieces.push([sorted[i] + (sorted[i + 1] - sorted[i]) * j / k, sorted[i] + (sorted[i + 1] - sorted[i]) * (j + 1) / k]); }
        const fixed = n[0] === 0 ? a[1] : a[0];
        for (const [s0, s1] of pieces) {
          const P = (s) => (n[0] === 0 ? [s, fixed] : [fixed, s]), A = P(s0), B = P(s1), mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
          const nb = at(mid[0] + n[0] * 1.3, mid[1] + n[1] * 1.3), hn = nb ? nb.top : null; if (hn !== null && hn >= top - 0.05) continue;
          const wm = W(mid[0] + n[0] * 0.6, mid[1] + n[1] * 0.6), g = G(wm[0], wm[1]), y0 = hn !== null ? hn : g - 0.5; if (y0 >= top - 0.2) continue;
          // wall direction a->b must have outward-facing normal: quad normal passed explicitly
          const Q = (key, ya, yb, o = 0) => { const pa = W(A[0] + n[0] * o, A[1] + n[1] * o), pb = W(B[0] + n[0] * o, B[1] + n[1] * o); M.quad(key, [pa[0], ya, pa[1]], [pb[0], ya, pb[1]], [pb[0], yb, pb[1]], [pa[0], yb, pa[1]], nrm(n)); };
          const slot = slotFace(mid[0], mid[1]) && hn === null, river = n[0] === 1 && q.r[1] > 88;
          if (slot && hn === null) { Q(dkG, y0, top, -0.2); Q(glass, y0, top, 0.02); const k = Math.max(1, Math.round(Math.hypot(B[0] - A[0], B[1] - A[1]) / 3)); for (let i = 0; i <= k; i++) { const p = W(A[0] + (B[0] - A[0]) * i / k + n[0] * 0.1, A[1] + (B[1] - A[1]) * i / k + n[1] * 0.1); M.box(steel, frame(p, F.u), -0.08, 0.08, -0.08, 0.08, Math.max(y0, g), top, { top: false }); } continue; }
          Q(conc, y0, top);
          // continuous ribbon windows, one per ~3.9 m storey counted down from the roof
          for (let k = 0; k < (hn === null && ((n[0] === -1 && n[1] === 0) || (n[0] === 0 && n[1] === 1)) ? 0 : 6); k++) {   // SW and SE faces stay plain (no photo)
            const yw = top - 3.9 * (k + 1) + 1.0; if (yw < y0 + 0.4) break; if (hn !== null && yw < hn + 0.1) break;
            if (q.kind === 'C' && river && k === 0) Q(glass, yw - 0.3, top - 0.35, 0.05); else Q(dkG, yw, yw + 1.7, 0.05);
          }
          if (q.kind === 'C' && n[0] === 1 && !slot) Q(gglass, top - 1.5, top - 0.1, 0.09);   // green-glass strip along the canopy edge [S]
        }
      }
      // parapet / planted-roof kerb
      if (q.kind !== 'T') for (const e of edgesOf([[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => W(u, v)))) {
        const nb = at(...F.l(e.a[0] + e.n[0] * 1.3 + e.t[0] * e.l / 2, e.a[1] + e.n[1] * 1.3 + e.t[1] * e.l / 2)); if (nb && nb.top >= top - 0.05) continue;
        const Fe = frame([(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2], e.t); M.box(conc2, Fe, -e.l / 2, e.l / 2, e.n[0] * Fe.v[0] + e.n[1] * Fe.v[1] > 0 ? -0.35 : 0, e.n[0] * Fe.v[0] + e.n[1] * Fe.v[1] > 0 ? 0 : 0.35, top, top + 0.45, { top: true });
      }
      if (q.kind === 'C') { const p = (u, v) => { const w = W(u, v); return [w[0], top + 0.72, w[1]]; }; const f = frame(W((u0 + u1) / 2 + 0.7, (v0 + v1) / 2), F.u); M.box(conc2, f, -(u1 - u0) / 2 - 0.7, (u1 - u0) / 2 + 0.7, -(v1 - v0) / 2 + 0.2, (v1 - v0) / 2 - 0.2, top + 0.45, top + 0.7, { top: false, bottom: true }); M.quad(glass, p(u0 + 0.5, v0 + 1), p(u1 + 1.4, v0 + 1), p(u1 + 1.4, v1 - 1), p(u0 + 0.5, v1 - 1), [0, 1, 0]); }   // flat glazed canopy over the top level, overhanging the river side
      if (q.kind === 'T' && v0 > 20 && v1 < 50) { const f = frame(W(u1 - 3.2, (v0 + v1) / 2), F.u); M.box(orange, f, -3.0, 3.0, -4.6, 4.6, top, top + 3.4); const d = frame(W(u1 - 3.2, (v0 + v1) / 2), F.u); M.box(glass, d, 2.95, 3.05, -3.8, 3.8, top + 0.3, top + 3.0, { top: false }); }   // orange-red box over the deck [S]
    }
  }
  return { key: 'slq', name: 'State Library of Queensland', ids, M };
}

// ---- 26. Queensland Performing Arts Centre (Robin Gibson, 1985; Playhouse 1998; Glasshouse 2026). OSM 146305201 (main ring) and
// 558992192 (Glasshouse). Both rings are on one grid: bearing 58/238 (u = 58 deg toward the river, v = 148 deg toward Russell St).
//   [S] pale sand / off-white board-formed concrete stacked boxes, flat roofs, no cornice; the Grey St face (SW, ring edges 0-2) has a
//       low podium with a street canopy and, above it, a dark glazed foyer bay behind deep vertical concrete fins that step shorter
//       toward the NW (Commons "Grey Street facade"); tallest blank box at the SE end; river side stepped terraces with glazed foyers
//       (Commons 217 George St, night 2017); main entrance on the NW (Melbourne St / Victoria Bridge) side (Wikipedia)
//   [M] ring edges and terrain from map.json; box heights/steps are [I] (photo scale, +-30%), the map's 55 m top is a placeholder
//   [S] Glasshouse (Blight Rayner + Snohetta, Commons construction photo May 2025): open undercroft with round columns, foyer box
//       cantilevered over it wrapped in rippling pale blue-green glass, thin pale roof edge; glass faces SW (Grey St) and SE [I: which faces]
//   NOT built (inconclusive): forecourt, courtyards, Lyric / Concert Hall / Cremorne tower assignment, plant detail, murals
function qpac(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const conc = KEYS.render('#d4c7a8'), conc2 = KEYS.render('#a89b7e'), roofK = KEYS.stone('#b9b1a0'), dk = KEYS.dark, steel = KEYS.iron('#6a6e72');
  const gglass = 'glass_window|' + snap('#b0d4c9'), white = KEYS.iron('#e6e9e8'), soffit = KEYS.concrete;
  const main = (byId.get(146305201) || [])[0], gh = (byId.get(558992192) || [])[0];
  if (!main) return { key: 'qpac', name: 'Queensland Performing Arts Centre', ids, M };
  ids.add(main.id); if (gh) ids.add(gh.id);
  const R = main.ring, a58 = 58 * Math.PI / 180, F = frame(R[0], [Math.sin(a58), -Math.cos(a58)]), W = (u, v) => F.w(u, v);
  const nrm = (n) => [F.u[0] * n[0] + F.v[0] * n[1], 0, F.u[1] * n[0] + F.v[1] * n[1]];
  // main boxes in (u0,u1,v0,v1,top ASL, kind) [I heights]
  const GHT = 21.0, B = [
    [-1, 10.9, 0, 99.2, 19.5, 'pod'],            // Grey St podium + canopy
    [10.9, 31, -1.9, 45, 28.5, 'mid'],           // lower fly box, NW half of the Grey St block
    [10.9, 31, 45, 99.2, 33, 'mid'],             // taller blank box toward the SE end
    [31, 58, 0, 56.6, 40, 'tw'], [58, 76, 0, 56.6, 32, 'tr'], [76, 90, 0, 56.6, 25, 'tr'],       // NW tower and river terraces
    [31, 58, 56.6, 99.2, 42, 'tw'], [58, 76, 56.6, 99.2, 33, 'tr'], [76, 88, 56.6, 99.2, 25.5, 'tr'],
    [36.8, 60, 99.2, 138.4, 30, 'tw'], [60, 88, 99.2, 138.4, 26, 'tr'], [31, 36.8, 123.3, 138.4, 24, 'tw'],
    [40.4, 88, 138.4, 160.3, 26, 'tr'],          // Playhouse end
  ].map(([u0, u1, v0, v1, top, kind]) => ({ u0, u1, v0, v1, top, kind }));
  const ghRing = gh ? gh.ring : null;
  const topAt = (u, v, x, z) => { for (const q of B) if (u > q.u0 - 0.6 && u < q.u1 + 0.6 && v > q.v0 - 0.6 && v < q.v1 + 0.6) return q.top; return ghRing && inRing(ghRing, x, z) ? GHT : null; };
  const P3 = (u, v, y) => { const q = W(u, v); return [q[0], y, q[1]]; };
  for (const q of B) {
    const { u0, u1, v0, v1, top } = q;
    M.quad(roofK, P3(u0, v0, top), P3(u1, v0, top), P3(u1, v1, top), P3(u0, v1, top), [0, 1, 0]);
    for (const [n, a, c] of [[[1, 0], [u1, v0], [u1, v1]], [[-1, 0], [u0, v1], [u0, v0]], [[0, 1], [u1, v1], [u0, v1]], [[0, -1], [u0, v0], [u1, v0]]]) {
      const al = n[0] === 0 ? 0 : 1, lo = Math.min(a[al], c[al]), hi = Math.max(a[al], c[al]), cuts = new Set([lo, hi]);
      for (const o of B) for (const x of [al === 0 ? o.u0 : o.v0, al === 0 ? o.u1 : o.v1]) if (x > lo + 0.5 && x < hi - 0.5) cuts.add(x);
      const sorted = [...cuts].sort((x, y) => x - y), pieces = [];
      for (let i = 0; i + 1 < sorted.length; i++) { const k = Math.max(1, Math.round((sorted[i + 1] - sorted[i]) / 14)); for (let j = 0; j < k; j++) pieces.push([sorted[i] + (sorted[i + 1] - sorted[i]) * j / k, sorted[i] + (sorted[i + 1] - sorted[i]) * (j + 1) / k]); }
      const fixed = n[0] === 0 ? a[1] : a[0];
      for (const [s0, s1] of pieces) {
        const PP = (s) => (n[0] === 0 ? [s, fixed] : [fixed, s]), A = PP(s0), Bq = PP(s1), mid = [(A[0] + Bq[0]) / 2, (A[1] + Bq[1]) / 2];
        const probe = W(mid[0] + n[0] * 1.4, mid[1] + n[1] * 1.4), hn = topAt(mid[0] + n[0] * 1.4, mid[1] + n[1] * 1.4, probe[0], probe[1]);
        if (hn !== null && hn >= top - 0.05) continue;
        const gA = W(A[0] + n[0] * 0.5, A[1] + n[1] * 0.5), gB = W(Bq[0] + n[0] * 0.5, Bq[1] + n[1] * 0.5);
        const yA = hn !== null ? hn : G(gA[0], gA[1]) - 0.6, yB = hn !== null ? hn : G(gB[0], gB[1]) - 0.6, y0 = Math.min(yA, yB), yz = Math.max(yA, yB);
        if (yz >= top - 0.2) continue;
        const Q = (key, ya, yb, o = 0, sa = 0, sb = 1) => {
          const l = Math.hypot(Bq[0] - A[0], Bq[1] - A[1]), tt = [(Bq[0] - A[0]) / l, (Bq[1] - A[1]) / l];
          const pa = W(A[0] + tt[0] * l * sa + n[0] * o, A[1] + tt[1] * l * sa + n[1] * o), pb = W(A[0] + tt[0] * l * sb + n[0] * o, A[1] + tt[1] * l * sb + n[1] * o);
          M.quad(key, [pa[0], ya, pa[1]], [pb[0], ya, pb[1]], [pb[0], yb, pb[1]], [pa[0], yb, pa[1]], nrm(n));
        };
        // sloped skirt: bottom follows the ground at both ends
        { const pa = W(A[0], A[1]), pb = W(Bq[0], Bq[1]); M.quad(conc, [pa[0], yA, pa[1]], [pb[0], yB, pb[1]], [pb[0], top, pb[1]], [pa[0], top, pa[1]], nrm(n)); }
        // horizontal board-formed reveal lines, one per ~4.1 m storey down from the roof (outer faces only; not on the Glasshouse side)
        const outer = hn === null;
        if (outer && !(n[1] === 1 && Math.abs(fixed - 99.2) < 3)) for (let k = 0; k < 7; k++) { const yy = top - 4.1 * (k + 1); if (yy < yz + 1) break; Q(conc2, yy, yy + 0.14, 0.04); }
        // river (NE) face and NW face: glazed foyer storeys between deep ribs, under a projecting concrete band
        const river = n[0] === 1 && fixed > 87, nw = n[1] === -1;
        if (outer && (river || nw) && q.kind !== 'tw') {
          const gTop = Math.min(top - 1.2, yz + 8.2);
          if (gTop > yz + 3) { Q(dk, yz + 1.2, gTop, 0.1); Q(steel, gTop - 0.01, gTop + 0.3, 0.2); }
        }
        if (outer && nw && q.kind === 'tw') { const gTop = yz + 6.5; Q(dk, yz + 1.2, gTop, 0.1); Q(conc2, gTop, gTop + 0.5, 0.5); }
        // tall blank towers: a few dark recessed slot windows high up [S: small dark slots]
        if (outer && q.kind === 'tw' && top - yz > 22 && (n[1] === 1 || n[0] === 1)) Q(dk, top - 9.5, top - 8.2, 0.05, 0.3, 0.7);
      }
    }
  }
  // deep concrete ribs shading the NE (river) foyers and the NW entrance front [S wiki: ribs carrying steel grids]
  { const ribs = (u, v0, v1, step, dep, dir) => { for (let v = v0; v <= v1 + 0.01; v += step) { const g = G(...W(u + dir * 1, v)), top = Math.min(g + 9.5, 24); M.box(conc, frame(W(u + dir * dep / 2, v), F.u), -dep / 2, dep / 2, -0.35, 0.35, g - 0.4, top, { top: true, bottom: false }); } };
    ribs(88.5, 62, 158, 6.2, 1.6, 1);
    // NW front: ribs on the u 31..90 tower front, glazed foyer behind
    for (let u = 36; u <= 88; u += 6) { const g = G(...W(u, -1)), top = Math.min(g + 10, 24); M.box(conc, frame(W(u, -0.8), F.u), -0.35, 0.35, -0.9, 0.9, g - 0.4, top, { top: true, bottom: false }); }
  }
  // ---- Grey St (SW) face [S photo]: dark foyer bay behind deep tapering fins above the podium roof; podium dark ribbon + canopy
  { const yP = 19.5, uF = 10.9, vA = 20, vB = 78, yT = 27;
    M.quad(dk, P3(uF, vA, yP), P3(uF, vB, yP), P3(uF, vB, yT), P3(uF, vA, yT), [-F.u[0], 0, -F.u[1]]);
    M.quad(conc2, P3(uF - 0.1, vA - 0.4, yT), P3(uF - 0.1, vB + 0.4, yT), P3(uF - 0.1, vB + 0.4, yT + 0.8), P3(uF - 0.1, vA - 0.4, yT + 0.8), [-F.u[0], 0, -F.u[1]]);
    const nF = Math.round((vB - vA) / 2.5);
    for (let i = 0; i <= nF; i++) {
      const v = vA + (vB - vA) * i / nF, t = i / nF, d = 0.9 + 2.3 * t, h = yT - 0.6 - (1 - t) * 1.8;   // deeper and taller toward the SE, shorter toward the NW
      M.box(conc, frame(W(uF - d / 2, v), F.u), -d / 2, d / 2, -0.28, 0.28, yP, h, { top: true, bottom: false });
    }
    // podium: dark ribbon window and the entrance canopy on the SW face
    const gv = (v) => G(...W(-1.6, v));
    for (let v = 8; v < 95; v += 18) { const e = Math.min(v + 12, 95), g = gv((v + e) / 2); M.quad(dk, P3(-1.02, v, g + 2.6), P3(-1.02, e, g + 2.6), P3(-1.02, e, g + 4.2), P3(-1.02, v, g + 4.2), [-F.u[0], 0, -F.u[1]]); }
    { const v0 = 58, v1 = 78, g = gv(68); M.box(conc2, frame(W(-4.5, (v0 + v1) / 2), F.u), -3.5, 3.5, -(v1 - v0) / 2, (v1 - v0) / 2, g + 4.0, g + 4.6, { top: true, bottom: true }); M.quad(dk, P3(-1.03, v0, g + 0.3), P3(-1.03, v1, g + 0.3), P3(-1.03, v1, g + 4.0), P3(-1.03, v0, g + 4.0), [-F.u[0], 0, -F.u[1]]); }
  }
  // ---- Glasshouse [S/I]: the polygon's exposed edges are SW (Grey St, e0-e2) and SE (e3,e4); the NE edges abut the main ring
  if (gh) {
    const GR = gh.ring, s = Math.sign(area2(GR)), ex = [];
    for (let i = 0; i < GR.length; i++) {
      const a = GR[i], b = GR[(i + 1) % GR.length], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < 3) continue;
      const n = [s * dz / l, -s * dx / l], t = [dx / l, dz / l], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      // exposed = the point 2 m out is not inside the main ring
      if (inRing(R, mid[0] + n[0] * 2, mid[1] + n[1] * 2)) continue;
      ex.push({ a, b, l, t, n, sw: n[0] * (-F.u[0]) + n[1] * (-F.u[1]) > 0.7 });
    }
    M.cap(white, GR, GHT, true);
    const ySoff = 15.0, yF = 20.5;
    for (const e of ex) {
      const k = Math.max(1, Math.round(e.l / (e.sw ? 3 : 6)));
      for (let i = 0; i < k; i++) {
        const s0 = e.l * i / k, s1 = e.l * (i + 1) / k, pa = [e.a[0] + e.t[0] * s0, e.a[1] + e.t[1] * s0], pb = [e.a[0] + e.t[0] * s1, e.a[1] + e.t[1] * s1];
        const ga = G(pa[0] + e.n[0], pa[1] + e.n[1]), gb = G(pb[0] + e.n[0], pb[1] + e.n[1]);
        const wob = e.sw ? (i % 2 ? 0.9 : 0) : 0;   // the foyer box overhangs the undercroft; glass ripples in plan on the SW face
        const X = (p, o) => [p[0] + e.n[0] * o, p[1] + e.n[1] * o];
        const gA = X(pa, wob * (i % 2 ? 0 : 1)), gB = X(pb, wob * (i % 2 ? 1 : 0));
        const tn = [e.n[0], 0, e.n[1]];
        // glass wall (rippling on the SW face) and thin pale fascia
        M.quad(gglass, [gA[0], ySoff, gA[1]], [gB[0], ySoff, gB[1]], [gB[0], yF, gB[1]], [gA[0], yF, gA[1]], tn);
        M.quad(white, [gA[0], yF, gA[1]], [gB[0], yF, gB[1]], [gB[0], GHT, gB[1]], [gA[0], GHT, gA[1]], tn);
        if (e.sw) {
          // undercroft: dark recessed wall, concrete soffit, round columns
          const ra = X(pa, -5), rb = X(pb, -5);
          M.quad(dk, [ra[0], Math.min(ga, gb) - 0.5, ra[1]], [rb[0], Math.min(ga, gb) - 0.5, rb[1]], [rb[0], ySoff, rb[1]], [ra[0], ySoff, ra[1]], tn);
          M.quad(soffit, [ra[0], ySoff, ra[1]], [rb[0], ySoff, rb[1]], [gB[0], ySoff, gB[1]], [gA[0], ySoff, gA[1]], [0, -1, 0]);
          if (i % 2 === 0) { const cx = pa[0] + e.n[0] * -1.2, cz = pa[1] + e.n[1] * -1.2; M.cylinder(conc, cx, cz, 0.45, 0.45, ga - 0.5, ySoff, 8, false); }
        } else {
          // SE face: pale concrete plinth below the glass
          M.quad(conc, [pa[0], ga - 0.6, pa[1]], [pb[0], gb - 0.6, pb[1]], [pb[0], ySoff, pb[1]], [pa[0], ySoff, pa[1]], tn);
        }
      }
    }
  }
  return { key: 'qpac', name: 'Queensland Performing Arts Centre', ids, M };
}

// ---- L34. Queensland Art Gallery (Robin Gibson, 1982; OSM 7698202) and Queensland Museum (Gibson, 1986; OSM 18157403).
// Tags: [S] sourced (map.json rings, Wikipedia, Commons photos: QAG river facade 03 / Entrance 1, QM Facade 01+02), [I] inferred.
//   [S] the two rings share one 94.5 m wall (QAG e7 = QM e23 and the jog QAG e0-e6 = QM e24-e31): drawn once, as a seam; the
//       QM wall shows above the QAG roof only. The rings' long axis is bearing 58/238; the river is to the NE (e23/e25, brg 58)
//   [S] QAG river face: planted parapet terraces over deeply shaded loggias on square columns, a planter wall at the foot
//   [I] the terraces are drawn as three projecting planted bands over dark slots on the face (ring = footprint, no set-back)
//   [S] QAG SE end (e10, brg 149): wide stair to a recessed entrance, a cantilevered 'ART GALLERY' sign block above (no lettering)
//   [S] QAG courtyards = the two map holes (open to the sky); [U] the Water Mall skylight is not drawn
//   [S] QM SE face (e12, brg 149): board-formed face with two rows of dark recessed slots, glass entrance box + dark canopy and a
//       grey fin at its NE end, shallow stair [I: glass box 12.5 m wide]; the Melbourne St footbridge is outside the ring: not built
//   [I] heights: flat roofs, QAG 21.5 m ASL (~13-15 m over the plaza), QM 27.5 m ASL (~20 m over the plaza), roof plant boxes +3/+4;
//       the map's 34 / 43 m tops are levels x 4.15 placeholders. The low-confidence NW tower of QM is not built.
const segD = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t); };
const nearRing = (p, ring, tol = 0.35) => ring.some((a, i) => segD(p, a, ring[(i + 1) % ring.length]) < tol);
const segX = (a, b, c, d) => { const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b); };
// merge holes into the outer ring along a bridge each (earClip takes one simple polygon)
function bridgeHoles(ring, holes) {
  let R = ring.slice(); const s = Math.sign(area2(R));
  for (const h0 of holes) {
    const H = Math.sign(area2(h0)) === s ? h0.slice().reverse() : h0.slice(), all = [R, ...holes.map((q) => q)];
    let best = null;
    for (let i = 0; i < R.length; i++) for (let j = 0; j < H.length; j++) {
      const d = Math.hypot(R[i][0] - H[j][0], R[i][1] - H[j][1]); if (best && d >= best.d) continue;
      let ok = true;
      for (const P of all) for (let k = 0; k < P.length && ok; k++) { const c = P[k], e = P[(k + 1) % P.length]; if (c === R[i] || e === R[i] || c === H[j] || e === H[j] || (c[0] === H[j][0] && c[1] === H[j][1])) continue; if (segX(R[i], H[j], c, e)) ok = false; }
      if (ok) best = { d, i, j };
    }
    if (!best) continue;
    const { i, j } = best, mid = []; for (let k = 0; k <= H.length; k++) mid.push(H[(j + k) % H.length]);
    R = [...R.slice(0, i + 1), ...mid, ...R.slice(i)];
  }
  return R;
}
// wall of one ring edge in pieces <= step m, bottom following the ground (or fixed yb)
function skirtE(M, key, e, yTop, G, step = 6, yb = null) {
  const k = Math.max(1, Math.ceil(e.l / step));
  for (let i = 0; i < k; i++) {
    const A = [e.a[0] + e.t[0] * e.l * i / k, e.a[1] + e.t[1] * e.l * i / k], B = [e.a[0] + e.t[0] * e.l * (i + 1) / k, e.a[1] + e.t[1] * e.l * (i + 1) / k];
    const ya = yb ?? G(A[0] + e.n[0] * 0.5, A[1] + e.n[1] * 0.5) - 0.6, yc = yb ?? G(B[0] + e.n[0] * 0.5, B[1] + e.n[1] * 0.5) - 0.6;
    M.quad(key, [A[0], ya, A[1]], [B[0], yc, B[1]], [B[0], yTop, B[1]], [A[0], yTop, A[1]], [e.n[0], 0, e.n[1]]);
  }
}
const slotE = (M, key, e, s0, s1, y0, y1, off = 0.06) => M.quad(key, eP(e, s0, off, y0), eP(e, s1, off, y0), eP(e, s1, off, y1), eP(e, s0, off, y1), [e.n[0], 0, e.n[1]]);
// stair of n steps up to a landing at the wall: edge e, s0..s1 along it
function stairE(M, key, e, s0, s1, yTop, G, n, run) {
  const sm = (s0 + s1) / 2, F = ef(e, sm), P = [e.a[0] + e.t[0] * sm + e.n[0] * (n * run + 0.4), e.a[1] + e.t[1] * sm + e.n[1] * (n * run + 0.4)], yf = G(P[0], P[1]);
  for (let i = 0; i < n; i++) { const y = yf + (yTop - yf) * (i + 1) / n; M.box(key, F, -(s1 - s0) / 2, (s1 - s0) / 2, 0, (n - i) * run, yf - 0.5, y); }   // v outward: each tread reaches the wall, the higher ones are shorter
}
const plantBox = (M, key, ring, holes, F, cu, cv, du, dv, y0, h) => {
  const c = [[cu - du, cv - dv], [cu + du, cv - dv], [cu + du, cv + dv], [cu - du, cv + dv]].map(([u, v]) => F.w(u, v));
  if (!c.every((q) => inRing(ring, q[0], q[1]) && !holes.some((H) => inRing(H, q[0], q[1])))) return;
  M.box(key, F, cu - du, cu + du, cv - dv, cv + dv, y0 - 0.2, y0 + h);
};
function qag(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const conc = KEYS.render('#d4c8ac'), conc2 = KEYS.render('#b3a98e'), dk = KEYS.dark, green = KEYS.copper('#566b3c'), roofK = KEYS.stone('#c9c2b0'), steel = KEYS.iron('#5a5e62');
  for (const b of byId.get(7698202) || []) {
    ids.add(b.id);
    const R = b.ring, Hs = b.holes || [], qm = (byId.get(18157403) || [])[0], YT = 21.5;
    const E = edgesOf(R), shared = (e) => qm && nearRing(e.a, qm.ring) && nearRing(e.b, qm.ring) && nearRing([(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2], qm.ring);
    const a58 = 58 * Math.PI / 180, c0 = centroid(R), F = frame(c0, [Math.sin(a58), -Math.cos(a58)]);
    M.cap(roofK, bridgeHoles(R, Hs), YT, true);
    for (const e of E) {
      if (shared(e)) continue;
      skirtE(M, conc, e, YT, G);
      if (e.l < 6) continue;
      const brg = (Math.atan2(e.n[0], -e.n[1]) * 180 / Math.PI + 360) % 360;
      // pale fascia, board-formed reveal lines
      slotE(M, conc2, e, 0, e.l, YT - 0.8, YT, 0.25);
      for (const yy of [YT - 4.1, YT - 8.2, YT - 12.3]) slotE(M, conc2, e, 0, e.l, yy, yy + 0.12, 0.04);
      const river = Math.abs(brg - 58) < 6 && e.l > 15;
      if (river) {   // [S] planted terraces over shaded loggias on square columns; [I] drawn as projecting bands
        for (const yc of [YT - 0.5, YT - 4.3, YT - 8.1, YT - 11.9]) {
          const lo = yc - 0.5, nb = Math.max(2, Math.round(e.l / 4.4));
          M.quad(conc, eP(e, 0, 1.3, lo), eP(e, e.l, 1.3, lo), eP(e, e.l, 1.3, yc), eP(e, 0, 1.3, yc), [e.n[0], 0, e.n[1]]);
          M.quad(conc, eP(e, 0, 0, yc), eP(e, e.l, 0, yc), eP(e, e.l, 1.3, yc), eP(e, 0, 1.3, yc), [0, 1, 0]);
          M.quad(green, eP(e, 0.3, 1.1, yc + 0.4), eP(e, e.l - 0.3, 1.1, yc + 0.4), eP(e, e.l - 0.3, 1.1, yc), eP(e, 0.3, 1.1, yc), [e.n[0], 0, e.n[1]]);
          M.quad(green, eP(e, 0.3, 0.3, yc + 0.4), eP(e, e.l - 0.3, 0.3, yc + 0.4), eP(e, e.l - 0.3, 1.1, yc + 0.4), eP(e, 0.3, 1.1, yc + 0.4), [0, 1, 0]);
          slotE(M, dk, e, 0.4, e.l - 0.4, lo - 2.3, lo, 0.08);
          for (let q = 0; q <= nb; q++) { const s = e.l * q / nb, f = ef(e, s, 0.5); M.box(conc, f, -0.25, 0.25, -0.2, 0.2 + 0.4, lo - 2.4, lo, { top: false }); }
        }
      } else if (e.l > 9) {   // other faces: dark recessed ribbon slots in two rows [S: slots on the photographed SE end]
        const nb = Math.max(1, Math.floor(e.l / 11)), pit = e.l / nb;
        for (const [y0, y1] of [[YT - 4.3, YT - 2.6], [YT - 9.2, YT - 7.5]]) for (let q = 0; q < nb; q++) slotE(M, dk, e, q * pit + 1.5, (q + 1) * pit - 1.5, y0, y1, 0.06);
      }
      // SE entrance end (e10): stair, dark entrance bay, cantilevered sign block [S Entrance 1 photo]
      if (e.l > 30 && Math.abs(brg - 149) < 6) {
        const yL = G(...eP(e, 13, 0, 0).filter((_, i) => i !== 1)) + 2.4;
        stairE(M, conc2, e, 6.5, 20.5, yL, G, 12, 0.36);
        slotE(M, dk, e, 8.5, 18.5, yL + 0.1, yL + 5.2, 0.1);
        for (const s of [8.2, 13.5, 18.8]) M.box(conc, ef(e, s, 0.4), -0.3, 0.3, -0.3, 0.3, yL, yL + 5.4, { top: false });
        const fS = ef(e, 13, 1.8); M.box(conc, fS, -7.5, 7.5, -2.2, 2.2, yL + 5.4, yL + 6.2, { bottom: true });   // canopy slab
        M.box(conc, ef(e, 13, 1.4), -9, 9, -1.4, 1.4, YT - 0.2, YT + 3.4, { bottom: true });                       // sign block [S: 'ART GALLERY' band, no lettering]
        slotE(M, dk, e, 5, 21, YT + 0.8, YT + 2.4, 2.84);
      }
    }
    // courtyards [S map holes]: inner walls, floor
    for (const H of Hs) { const gy = G(...centroid(H)); M.wallRing(conc, H, gy - 0.3, YT - 0.8, true); M.cap(KEYS.stone('#a8a090'), H, gy + 0.05, true); const e0 = edgesOf(H); for (const e of e0) if (e.l > 6) slotE(M, dk, { ...e, n: [-e.n[0], -e.n[1]] }, 1.5, e.l - 1.5, gy + 2.2, gy + 5.5, 0.1); }
    // roof: plant boxes (+3) and two taller windowless blocks (+4.5) [I positions; photo 1/3: boxes on the roof]
    plantBox(M, conc, R, Hs, F, -12, 4, 3.5, 3.5, YT, 3);
    plantBox(M, conc, R, Hs, F, 14, -12, 3.5, 3.5, YT, 3);
    plantBox(M, conc, R, Hs, F, -22, 20, 3, 3, YT, 3);
    plantBox(M, conc, R, Hs, F, 4, 22, 8, 7, YT, 4.5);
    plantBox(M, conc, R, Hs, F, -18, -16, 7, 7, YT, 4.5);
  }
  return { key: 'qag', name: 'Queensland Art Gallery', ids, M };
}

function qmuseum(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const conc = KEYS.render('#c4b9a0'), conc2 = KEYS.render('#a39982'), dk = KEYS.dark, roofK = KEYS.stone('#b9b2a2'), fin = KEYS.iron('#a5a9ab'), canopy = KEYS.iron('#4a4e52'), steel = KEYS.iron('#6a6e72');
  const tint = 'glass_window|0x80b8a0', YT = 27.5, YQ = 21.5;
  for (const b of byId.get(18157403) || []) {
    ids.add(b.id);
    const R = b.ring, qag = (byId.get(7698202) || [])[0], E = edgesOf(R);
    const shared = (e) => qag && nearRing(e.a, qag.ring) && nearRing(e.b, qag.ring) && nearRing([(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2], qag.ring);
    M.cap(roofK, R, YT, true);
    for (const e of E) {
      if (shared(e)) { skirtE(M, conc, e, YT, G, 12, YQ); continue; }   // seam: the QM wall above the QAG roof only
      skirtE(M, conc, e, YT, G);
      if (e.l < 6) continue;
      const brg = (Math.atan2(e.n[0], -e.n[1]) * 180 / Math.PI + 360) % 360, se = e.l > 20 && Math.abs(brg - 149) < 6;
      slotE(M, conc2, e, 0, e.l, YT - 0.7, YT, 0.2);
      for (const yy of [YT - 4.7, YT - 9.4, YT - 14.1]) slotE(M, conc2, e, 0, e.l, yy, yy + 0.12, 0.04);
      const nb = Math.max(1, Math.floor(e.l / 13)), pit = e.l / nb, s0 = se ? 0 : 0;
      if (se) {   // [S Facade 01/02]: two rows of two slots on the left, small window low left; glass entrance box NE
        for (const [y0, y1] of [[YT - 4.6, YT - 2.8], [YT - 9.3, YT - 7.5]]) for (const [a, c] of [[11, 17.4], [18.5, 24.4]]) { if (c <= e.l) slotE(M, dk, e, a, c - 0.5, y0, y1, 0.07); }
        slotE(M, dk, e, 3, 8, YT - 7.5, YT - 5.9, 0.07);
        const yL = G(...[e.a[0] + e.t[0] * 15 + e.n[0] * 5, e.a[1] + e.t[1] * 15 + e.n[1] * 5]) + 0.2;
        stairE(M, KEYS.stone('#cfc8b8'), e, 5, e.l + 1, yL + 2.2, G, 12, 0.42);
        const sc = 0.66 * e.l, fb = ef(e, sc, 0);
        M.box(tint, fb, -6.25, 6.25, 0, 4.2, yL + 2.2, yL + 10.2, { top: false });                    // glass entrance box [I: 12.5 m wide, 2 storeys]
        M.box(canopy, ef(e, sc, 0), -7.5, 7.5, 0, 6.5, yL + 10.2, yL + 10.9, { bottom: true });
        for (let q = 0; q <= 8; q++) M.box(steel, ef(e, sc - 6.25 + q * 12.5 / 8, 4.25), -0.07, 0.07, -0.07, 0.07, yL + 2.2, yL + 10.2, { top: false });   // glazing mullions
        M.box(steel, ef(e, sc, 4.25), -6.3, 6.3, -0.1, 0.1, yL + 6.1, yL + 6.4);                           // cantilevered canopy
        M.box(fin, ef(e, Math.min(e.l - 1, sc + 7.6), 0), -0.9, 0.9, 0, 4.4, yL + 2.2, yL + 15.5);    // grey cladding fin [S Queensland_Museum.jpg]
      } else {
        const rows = [[YT - 4.6, YT - 2.8], [YT - 9.3, YT - 7.5]];
        for (const [y0, y1] of rows) for (let q = 0; q < nb; q++) if (e.l > 12) slotE(M, dk, e, q * pit + 2, (q + 1) * pit - 2, y0, y1, 0.06);
      }
    }
    // rooftop plant box [S photo: small box on the SE roof] and one more mid-roof [I]
    const a58 = 58 * Math.PI / 180, c0 = centroid(R), F = frame(c0, [Math.sin(a58), -Math.cos(a58)]);
    plantBox(M, conc, R, [], F, 6, 18, 3.5, 3.5, YT, 3);
    plantBox(M, conc, R, [], F, 0, -14, 4, 4, YT, 2.6);
  }
  return { key: 'qmuseum', name: 'Queensland Museum', ids, M };
}

// ---- L36: three tall CBD towers (overlays only) ------------------------------------------------------------------
// The generic shader shaft (towers.js: lit windows, haze, LOD, exact footprint) stays: these sites add only what stands
// proud of it, so their `ids` are empty (the buildings are NOT in HERO_IDS). Evidence: Commons photos of each tower
// (research L36a); [S] seen in a photo, [I] inferred. Heights: map 'top' is absolute, shaft = top - base.
const wingLine = (M, key, e, s, y0, y1, w, d) => { const t = [e.n[1], -e.n[0]], F = frame([e.a[0] + e.t[0] * s, e.a[1] + e.t[1] * s], t); M.box(key, F, -w / 2, w / 2, -0.1, d, y0, y1); };
function nearOnRing(ring, p) {
  let best = null;
  for (const e of edgesOf(ring)) {
    const s = Math.max(0, Math.min(e.l, (p[0] - e.a[0]) * e.t[0] + (p[1] - e.a[1]) * e.t[1])), q = [e.a[0] + e.t[0] * s, e.a[1] + e.t[1] * s], dd = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (!best || dd < best.dd) best = { dd, e, s };
  }
  return best;
}
// a band whose depth undulates along each edge (the wavy terraces)
function waveBand(M, key, ring, y, h, d0, amp, wl, ph = 0) {
  for (const e of edgesOf(ring)) {
    const n = Math.max(1, Math.round(e.l / 2.4)), P = (s, d) => [e.a[0] + e.t[0] * s + e.n[0] * d, e.a[1] + e.t[1] * s + e.n[1] * d];
    const dep = (s) => e.l < 4 ? d0 : d0 + amp * (0.5 + 0.5 * Math.sin(2 * Math.PI * s / wl + ph));
    for (let i = 0; i < n; i++) {
      const s0 = e.l * i / n, s1 = e.l * (i + 1) / n, a = P(s0, dep(s0)), b = P(s1, dep(s1)), a0 = P(s0, 0), b0 = P(s1, 0);
      M.quad(key, [a[0], y, a[1]], [b[0], y, b[1]], [b[0], y + h, b[1]], [a[0], y + h, a[1]], e.n);
      M.quad(key, [a0[0], y + h, a0[1]], [b0[0], y + h, b0[1]], [b[0], y + h, b[1]], [a[0], y + h, a[1]], [0, 1, 0]);
    }
  }
}
const topCap = (M, key, ring, y, h, d) => band(M, key, ring, y, h, d);

function skytower(L, byId) {
  const M = meshSet(), ids = new Set(), white = KEYS.render('#f0f2f2'), dk = KEYS.dark, louv = KEYS.iron('#262a2f');
  for (const b of byId.get(683336940) || []) {
    const R = b.ring, y0 = b.base, H = b.top - b.base, Y = (f) => y0 + f * H;
    // [S sky_kp2020/kp2025] thin white slab-edge lines: singles low, 3 + glazed ring + 3 at ~0.7, singles to the roof
    for (const f of [0.1, 0.17, 0.24, 0.31, 0.36, 0.45, 0.52, 0.59, 0.635, 0.672, 0.68, 0.688, 0.73, 0.738, 0.746, 0.78, 0.84, 0.90, 0.95]) band(M, white, R, Y(f), 0.4, 0.3);
    band(M, louv, R, Y(0.395), 2.6, 0.22);              // [I] darker louvre/plant band at ~0.40
    band(M, dk, R, Y(0.696), 7, 0.16);                  // [S] glazed amenity ring (reads recessed between the lines)
    band(M, white, R, b.top, 1.0, 0.2);                 // roof parapet / railing line [S]
    band(M, louv, R, b.top + 1.0, 0.18, 0.12);
  }
  return { key: 'skytower', name: 'Brisbane Skytower', ids, M };
}

function riparian(L, byId) {
  const M = meshSet(), ids = new Set(), buff = KEYS.render('#b8b3a6'), slot = KEYS.iron('#2c2f33'), white = KEYS.render('#e9ecee'), dk = KEYS.dark, louv = KEYS.iron('#30343a'), mast = KEYS.iron('#d4d8d8'), alu = KEYS.iron('#a8acae');
  for (const b of byId.get(140808831) || []) {
    const R = b.ring, y0 = b.base, y1 = b.top, H = y1 - y0, Y = (f) => y0 + f * H, F = obbFrame(R), cen = centroid(R);
    // podium 0..0.22 [S rip_2020/rip_street]: grey-buff precast skin with vertical slot louvres, ledges
    band(M, buff, R, y0, 0.22 * H, 0.32);
    for (const e of edgesOf(R)) {
      if (e.l < 5) continue;
      const n = Math.floor(e.l / 3.2), pit = e.l / n;
      for (let q = 0; q < n; q++) for (const [a, c] of [[0.02, 0.105], [0.125, 0.215]]) wingLine(M, slot, e, (q + 0.5) * pit, Y(a), Y(c), 0.55, 0.36);
    }
    for (const f of [0.115, 0.22]) band(M, white, R, Y(f), 0.5, 0.5);
    // pilotis level above it [S]: round white columns, then the cantilevered office slab
    for (const e of edgesOf(R)) { const n = Math.max(1, Math.round(e.l / 7)); for (let q = 0; q < n; q++) { const s = (q + 0.5) * e.l / n; M.cylinder(white, e.a[0] + e.t[0] * s + e.n[0] * 0.8, e.a[1] + e.t[1] * s + e.n[1] * 0.8, 0.4, 0.4, Y(0.222), Y(0.262), 8, false); } }
    band(M, white, R, Y(0.262), 1.3, 1.1);
    // office shaft 0.27..0.68 [S]: white precast spandrel per floor over the dark ribbon glazing
    for (let y = Y(0.285); y < Y(0.675); y += 3.9) band(M, white, R, y, 0.9, 0.22);
    band(M, louv, R, Y(0.678), 6, 0.3); band(M, white, R, Y(0.678) + 6, 0.5, 0.6);   // plant/transition band
    // apartment zone 0.71..0.95 [S]: wavy white terrace bands
    let k = 0; for (let y = Y(0.715); y < Y(0.945); y += 3.5, k++) { waveBand(M, white, R, y, 0.5, 0.5, 1.3, 11, k * 0.9); band(M, alu, R, y + 0.5, 0.12, 0.35); }
    // crown 0.95..1: white block with notches; twin drums and the lattice mast [S rip_street]
    band(M, white, R, Y(0.95), 0.05 * H, 0.45);
    for (const e of edgesOf(R)) { if (e.l < 8) continue; const n = Math.floor(e.l / 7); for (let q = 0; q < n; q++) wingLine(M, dk, e, (q + 0.5) * e.l / n, Y(0.972), Y(0.995), 2.4, 0.5); }
    band(M, white, R, y1, 1.0, 0.45);
    for (const sg of [-1, 1]) { const P = F.w(sg * 6.5, 0); M.cylinder(white, P[0], P[1], 5.4, 5.4, y1, y1 + 4.5, 20, true); M.cylinder(dk, P[0], P[1], 5.45, 5.45, y1 + 1.4, y1 + 3.2, 20, false); }
    M.cylinder(mast, cen[0], cen[1], 0.7, 0.2, y1, y1 + 45, 8, true);
    M.cylinder(mast, cen[0], cen[1], 1.4, 1.4, y1 + 12, y1 + 13, 8, true);
  }
  return { key: 'riparian', name: 'Riparian Plaza', ids, M };
}

// L40c: Waterfront Place, 1 Eagle St. Add-on over the generic shader shaft (keeps its lit night windows). Map: the OSM outline
// (140804995, 28.5 default, a 4.5 m podium rim) holds ONE hole that the 11 building:parts (162 spine / 154 / 146 tiers, all from
// the ground) tile exactly, so the tower's real facade is the HOLE ring, not the outline ring (an outline-ring band at the 162 m
// roof floated 4.5 m proud of the tower and hid its stepped crown). Everything here follows the hole ring, each piece at the
// roof of the part behind it. [S] Wikipedia: 162 m, 40 floors, polished granite. [P] Commons photo from the east (WP_Nov2019):
// north half = dark navy faceted sawtooth glass (~#1e2d4a) rising above the rest; south half = smooth curved teal glass with
// pale stone spandrel bands, two louvred plant bands (~38 % and ~68 %) and a pale louvred crown drum.
function waterfront(L, byId) {
  const M = meshSet(), ids = new Set(), stone = KEYS.render('#c4bcaa'), granite = KEYS.granite('#6a645c'), navy = KEYS.iron('#141b2c'), teal = KEYS.iron('#34606c'),
    louv = KEYS.iron('#3a3d40'), plant = KEYS.iron('#8a867c'), drum = KEYS.render('#b4ae9e');
  const all = byId.get(140804995) || [], out = all.find((b) => !b.part), parts = L.map.buildings.filter((b) => b.part && b.outline === 140804995);
  ids.add(140804995);   // the outline itself is suppressed (ids.js): its 162 m rim would wrap and hide the part tiers
  const hole = out && out.holes && out.holes[0]; if (!hole || !parts.length) return { key: 'waterfront', name: 'Waterfront Place', ids, M };
  const y0 = parts[0].y0, yg = parts[0].base, flr = 4.0;
  const topAt = (x, z) => { let t = 0; for (const q of parts) if (q.top > t && inRing(q.ring, x, z)) t = q.top; return t; };
  // turn sign per hole vertex: the sawtooth faces alternate convex/reflex, the smooth curved faces keep one sign
  const n = hole.length, sg = Math.sign(area2(hole)), turn = hole.map((p, k) => { const a = hole[(k + n - 1) % n], c = hole[(k + 1) % n]; return Math.sign(((p[0] - a[0]) * (c[1] - p[1]) - (p[1] - a[1]) * (c[0] - p[0])) * sg); });
  const E = []; for (let k = 0; k < n; k++) { const a = hole[k], b = hole[(k + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.3) continue; E.push({ a, b, l, t: [dx / l, dz / l], n: [sg * dz / l, -sg * dx / l], saw: turn[k] !== turn[(k + 1) % n] }); }
  // a panel d proud of the hole ring; cap = true adds a 0.15 m top ledge (only where it reads: bands, crowns)
  const face = (key, e, s0, s1, ya, yb, d, cap = true) => {
    const P = (s, y) => [e.a[0] + e.t[0] * s + e.n[0] * d, y, e.a[1] + e.t[1] * s + e.n[1] * d];
    M.quad(key, P(s0, ya), P(s1, ya), P(s1, yb), P(s0, yb), [e.n[0], 0, e.n[1]]);
    if (cap) M.quad(key, P(s0, yb), P(s1, yb), [P(s1, yb)[0] + e.n[0] * 0.15, yb, P(s1, yb)[2] + e.n[1] * 0.15], [P(s0, yb)[0] + e.n[0] * 0.15, yb, P(s0, yb)[2] + e.n[1] * 0.15], [0, 1, 0]);
  };
  for (const e of E) {
    // (the sawtooth's short faces are one piece; the long curved faces are cut every ~7 m so each piece takes its own tier's top)
    const pieces = Math.max(1, Math.ceil(e.l / 7));
    for (let q = 0; q < pieces; q++) {
      const s0 = e.l * q / pieces, s1 = e.l * (q + 1) / pieces, sm = (s0 + s1) / 2, top = topAt(e.a[0] + e.t[0] * sm - e.n[0] * 0.8, e.a[1] + e.t[1] * sm - e.n[1] * 0.8);
      if (!top) continue;
      const H = top - y0;
      face(granite, e, s0, s1, yg, y0 + 5.5, 0.3);                                       // granite lobby base [S]
      if (e.saw) {
        // dark navy glass skin on every floor (a 1.2 m slit between floors keeps the shader's lit windows)
        for (let y = y0 + 5.5; y < top - 1; y += flr) face(navy, e, s0, s1, y + 0.05, Math.min(top - 0.5, y + 2.8), 0.1, false);
        face(navy, e, s0, s1, top, top + 5, 0.1);                                        // the taller dark crown fins
        face(louv, e, s0, s1, top + 4.4, top + 5.2, 0.16);
      } else {
        for (let y = y0 + 5.5; y < top - 10; y += flr) {
          face(stone, e, s0, s1, y, y + 0.55, 0.24, false);                              // pale stone spandrel bands
          face(teal, e, s0, s1, y + 0.6, Math.min(top - 10, y + 3.0), 0.12, false);      // teal glass skin
        }
        for (const f of [0.38, 0.68]) {                                                  // louvred plant bands
          const ya = y0 + f * H; face(plant, e, s0, s1, ya, ya + 7.5, 0.3, false); face(stone, e, s0, s1, ya - 0.5, ya, 0.36); face(stone, e, s0, s1, ya + 7.5, ya + 8, 0.36);
        }
        face(drum, e, s0, s1, top - 10, top, 0.32);                                      // crown drum
        face(louv, e, s0, s1, top - 4.6, top - 1.6, 0.4, false);                         // louvre band
        face(granite, e, s0, s1, top, top + 0.9, 0.4);
      }
    }
  }
  return { key: 'waterfront', name: 'Waterfront Place', ids, M };
}

// L38: One William Street. The override top is the roof (the mast tip is the CTBUH 259.8 m architectural height; the
// roof is ~224 m, Brisbane Development "without the spire 224 m"). Generic shaft stays; this adds the roof border and two
// D-shaped lobes split by a stem with plant, white drum lights, the SE slot-line pair, a louvred plant band and the mast.
function oneWilliam(L, byId) {
  const M = meshSet(), ids = new Set(), white = KEYS.render('#e7eaea'), louv = KEYS.iron('#262a2f'), plant = KEYS.iron('#8c9194'), mast = KEYS.iron('#f0f2f2');
  for (const b of byId.get(483361173) || []) {
    const R = b.ring, y0 = b.base, roof = b.top, H = roof - y0, Y = (f) => y0 + f * H, F = obbFrame(R), cen = centroid(R), tip = b.y0 + 259.8;
    // [S wst_2017 crown] white rounded roof border; the stem divides the two D-shaped lobes [S]
    band(M, white, R, roof, 1.1, 0.25);
    band(M, white, R, roof + 1.1, 0.25, 0.12);
    const sw = 1.2, su = F.hu * 0.86; M.box(white, frame(cen, F.u), -su, su, -sw, sw, roof, roof + 0.7);
    M.box(plant, frame(cen, F.u), -su * 0.5, su * 0.5, -sw * 0.8, sw * 0.8, roof + 0.7, roof + 3.2);
    M.box(plant, frame(F.w(su * 0.72, 0), F.u), -2.2, 2.2, -sw * 0.8, sw * 0.8, roof + 0.7, roof + 2.2);
    for (const sg of [-1, 1]) for (const k of [-0.45, 0.45]) { const P = F.w(k * F.hu, sg * F.hv * 0.45); M.cylinder(white, P[0], P[1], 1.4, 1.4, roof, roof + 1.3, 12, true); }
    // [S wst_2017] pair of thin white vertical slot lines ~5 m apart on the SE corner arc, full height to the border
    for (const brg of [125, 135]) {
      const a = brg * Math.PI / 180, nr = nearOnRing(R, [cen[0] + Math.sin(a) * 60, cen[1] - Math.cos(a) * 60]);
      wingLine(M, white, nr.e, nr.s, y0 + 1.5, roof, 0.6, 0.3);
    }
    // [S] louvred plant band at ~0.36 of roof height
    band(M, louv, R, Y(0.36), 5.5, 0.28); band(M, white, R, Y(0.36) - 0.5, 0.5, 0.35); band(M, white, R, Y(0.36) + 5.5, 0.5, 0.35);
    // thin white mast from the stem to the architectural tip (abs 270.3 = y0 + 259.8)
    M.cylinder(mast, cen[0], cen[1], 0.55, 0.18, roof + 3.2, tip, 8, true);
    M.cylinder(mast, cen[0], cen[1], 1.0, 1.0, roof + 3.2, roof + 3.6, 8, true);
  }
  return { key: 'one_william', name: 'One William Street', ids, M };
}

// ---- L39: Brisbane Convention & Exhibition Centre (Cox 1995; Grey St extension 2012) --------------------------------
// FULL replacement of the three OSM rings (their map heights are placeholders: main ring hSrc 'default'). Frame of the
// main hall [S map]: centre (-250,1420), axis a = (-0.515,-0.857) (NW, bearing 329/149), n = (-0.857,0.515) toward the
// SW (Merivale St); world = c + s a + t n. Hall s -205..202 (SE..NW), t -38 (NE, Grey St side) .. +70 (SW, Merivale St),
// with five triangular rib bumps on the SW face at s = -125, -53, 19, 91, 163 [S map] = the five hyperbolic paraboloids
// of the roof [S Wikipedia, I: bump-to-bay match]. Roof: six spans between the ribs, each a saddle (alternating twist so
// the rib lines are continuous) under a shallow cross vault; ridge ~24 m over the ground, eave corners ~12 m [I].
// Extension [I, photos bcec_grey_ext/_grey_st/_main]: the raked canopy + black sign box end is the NW nose of 145078167
// (by Melbourne St / South Brisbane Station); the long glazed Grey St face (outward 58) of both extension rings carries a
// dark fin screen over glass, a white plinth, raked white V-columns and balcony slabs.
function bcec(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const roofK = KEYS.iron('#a9b0b5'), ribK = KEYS.iron('#8a9096'), wallK = KEYS.iron('#aeb4b8'), plinthK = KEYS.concrete, cream = KEYS.render('#cfc3a8'),
    glassK = 'glass_window|0x80b8a0', darkK = KEYS.dark, white = KEYS.render('#e8e6e0'), black = KEYS.iron('#1b1f26'), char = KEYS.iron('#2c2f34'), soffit = KEYS.iron('#33363a');
  const C = [-250, 1420], A = [-0.515, -0.857], N = [-0.857, 0.515];
  const W = (s, t) => [C[0] + A[0] * s + N[0] * t, C[1] + A[1] * s + N[1] * t], ST = (x, z) => [(x - C[0]) * A[0] + (z - C[1]) * A[1], (x - C[0]) * N[0] + (z - C[1]) * N[1]];
  const RIBS = [-125, -53, 19, 91, 163], S0 = -207, S1 = 204, T0 = -38, T1 = 70;
  const spanOf = (s) => { let i = 0; while (i < RIBS.length && s > RIBS[i]) i++; return i; };
  const spanBounds = (i) => [i === 0 ? S0 : RIBS[i - 1], i === RIBS.length ? S1 : RIBS[i]];
  // eave datum along the hall: the ground on the centre line, thinned to a coarse polyline
  const dPts = []; for (let s = S0; s <= S1 + 1; s += 41) dPts.push([s, G(...W(s, 15))]);
  const datum = (s) => { for (let i = 0; i + 1 < dPts.length; i++) if (s <= dPts[i + 1][0]) { const [a, ya] = dPts[i], [b, yb] = dPts[i + 1]; return ya + (yb - ya) * Math.max(0, (s - a) / (b - a)); } return dPts[dPts.length - 1][1]; };
  const roofY = (s, t) => {
    const i = spanOf(s), [a, b] = spanBounds(i), p = Math.max(0, Math.min(1, (s - a) / (b - a))), q = Math.max(0, Math.min(1, (t - T0) / (T1 - T0))), sg = i % 2 ? -1 : 1;
    return datum(s) + 13 + 6.2 * (1 - (2 * q - 1) ** 2) + sg * 4.4 * (2 * p - 1) * (2 * q - 1);
  };
  const main = (byId.get(565816564) || [])[0];
  if (main) {
    ids.add(main.id);
    const R = main.ring, st = R.map((p) => ST(p[0], p[1]));
    // walls: every ring edge in ~5 m pieces, foot on the ground, top on the roof surface
    for (const e of edgesOf(R)) {
      const k = Math.max(1, Math.ceil(e.l / 5));
      for (let i = 0; i < k; i++) {
        const pa = [e.a[0] + e.t[0] * e.l * i / k, e.a[1] + e.t[1] * e.l * i / k], pb = [e.a[0] + e.t[0] * e.l * (i + 1) / k, e.a[1] + e.t[1] * e.l * (i + 1) / k];
        const sa = ST(...pa), sb = ST(...pb), ya = roofY(sa[0], sa[1]), yb = roofY(sb[0], sb[1]);
        M.quad(wallK, [pa[0], G(...pa) - 0.6, pa[1]], [pb[0], G(...pb) - 0.6, pb[1]], [pb[0], yb, pb[1]], [pa[0], ya, pa[1]], [e.n[0], 0, e.n[1]]);
      }
    }
    // envelope of the ring at s (min / max t over the crossings)
    const env = (s) => {
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < st.length; i++) { const a = st[i], b = st[(i + 1) % st.length]; if ((a[0] - s) * (b[0] - s) > 0 || a[0] === b[0]) continue; const t = a[1] + (b[1] - a[1]) * (s - a[0]) / (b[0] - a[0]); lo = Math.min(lo, t); hi = Math.max(hi, t); }
      return lo <= hi ? [lo, hi] : null;
    };
    const sl = []; for (let s = S0; s < S1; s += 4) sl.push(s); for (const r of RIBS) sl.push(r - 0.01, r + 0.01); sl.sort((a, b) => a - b);
    const cols = sl.map((s) => ({ s, e: env(s) })).filter((c) => c.e);
    const NT = 8, vtx = (s, t) => { const q = W(s, t); return [q[0], roofY(s, t), q[1]]; };
    for (let j = 0; j + 1 < cols.length; j++) {
      const c0 = cols[j], c1 = cols[j + 1]; if (c1.s - c0.s > 6) continue;
      if (spanOf((c0.s + c1.s) / 2) !== spanOf(c0.s + 0.001) && Math.abs(c1.s - c0.s) > 0.1) continue;
      for (let k = 0; k < NT; k++) {
        const f0 = k / NT, f1 = (k + 1) / NT, ta = c0.e[0] + (c0.e[1] - c0.e[0]) * f0, tb = c0.e[0] + (c0.e[1] - c0.e[0]) * f1, tc = c1.e[0] + (c1.e[1] - c1.e[0]) * f1, td = c1.e[0] + (c1.e[1] - c1.e[0]) * f0;
        M.quad(roofK, vtx(c0.s, ta), vtx(c0.s, tb), vtx(c1.s, tc), vtx(c1.s, td), [0, 1, 0]);
      }
    }
    // steel ribs along the five rib lines, over the roof
    for (const r of RIBS) { const e0 = env(r); if (!e0) continue; const n = 12; for (let k = 0; k < n; k++) { const ta = e0[0] + (e0[1] - e0[0]) * k / n, tb = e0[0] + (e0[1] - e0[0]) * (k + 1) / n, o = (v) => [v[0], v[1] + 0.25, v[2]]; M.quad(ribK, o(vtx(r - 0.7, ta)), o(vtx(r - 0.7, tb)), o(vtx(r + 0.7, tb)), o(vtx(r + 0.7, ta)), [0, 1, 0]); } }
    // glazed ribbon along the Merivale (SW) chords and a plinth, cream stair/lift towers at the rib bumps [I]
    for (const e of edgesOf(R)) {
      const mid = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2], ms = ST(...mid);
      if (e.l < 12 || ms[1] < 55) continue;
      const g = Math.max(G(...e.a), G(...e.b), G(...mid));
      slotE(M, glassK, e, 1.5, e.l - 1.5, g + 1.8, g + 6.4, 0.12);
    }
    for (const r of RIBS) {
      const c = W(r, 70), F = frame(c, A);   // F.u along the axis; F.v = (0.857,-0.515) points NE: the tower sits on the SW side (-v)
      const gb = Math.min(G(...W(r, 64)), G(...W(r, 76))), yT = datum(r) + 32;
      M.box(cream, F, -3.2, 3.2, -6.5, 4.5, gb - 0.6, yT);
      const o = F.w(0, -6.56); M.quad(darkK, [o[0] - A[0] * 0.8, yT - 14, o[1] - A[1] * 0.8], [o[0] + A[0] * 0.8, yT - 14, o[1] + A[1] * 0.8], [o[0] + A[0] * 0.8, yT - 3, o[1] + A[1] * 0.8], [o[0] - A[0] * 0.8, yT - 3, o[1] - A[1] * 0.8], [N[0], 0, N[1]]);
      M.box(ribK, F, -3.5, 3.5, -6.8, 4.8, yT, yT + 0.5);
    }
  }
  // extension rings: flat roof at the Grey St frontage + 25 m [S wiki 5 levels, ~25 m; I]
  for (const id of [145078167, 565765970]) for (const b of byId.get(id) || []) {
    ids.add(b.id);
    const R = b.ring, E = edgesOf(R), face = E.filter((e) => e.n[0] * 0.848 + e.n[1] * -0.53 > 0.93).sort((a, c) => c.l - a.l)[0];
    if (!face) continue;
    const g0 = G(...face.a), g1 = G(...face.b), yR = (g0 + g1) / 2 + 26, ds = (s) => g0 + (g1 - g0) * s / face.l;
    M.wallRing(KEYS.iron('#5a5f65'), R, (x, z) => G(x, z) - 0.6, yR); M.cap(roofK, R, yR, true); band(M, white, R, yR, 0.7, 0.25);
    const l = face.l;
    // dark fin screen over glass: five ribbon levels (straight lines on the sloping ground), fins every 3 m
    for (let k = 0; k < 5; k++) {
      const yk = (s) => ds(s) + 1.8 + k * (yR - ds(s) - 3.2) / 5, hk = (s) => (yR - ds(s) - 3.2) / 5 * 0.62;
      M.quad(glassK, eP(face, 0.5, 0.1, yk(0.5)), eP(face, l - 0.5, 0.1, yk(l - 0.5)), eP(face, l - 0.5, 0.1, yk(l - 0.5) + hk(l)), eP(face, 0.5, 0.1, yk(0.5) + hk(0)), [face.n[0], 0, face.n[1]]);
    }
    for (let s = 1.5; s < l - 1; s += 3) M.box(char, frame([face.a[0] + face.t[0] * s + face.n[0] * 0.55, face.a[1] + face.t[1] * s + face.n[1] * 0.55], face.t), -0.11, 0.11, -0.35, 0.35, ds(s) + 8.4, yR - 0.6);
    for (let s = 0; s < l; s += 6) { const s1 = Math.min(l, s + 6); M.quad(plinthK, eP(face, s, 0.35, ds(s) - 0.4), eP(face, s1, 0.35, ds(s1) - 0.4), eP(face, s1, 0.35, ds(s1) + 1.2), eP(face, s, 0.35, ds(s) + 1.2), [face.n[0], 0, face.n[1]]); }
    // ground colonnade: raked white V-columns leaning out to a balcony slab with a glass balustrade at level 2 [S photos]
    const yb = (s) => ds(s) + 8.2;
    for (let s = 3.5; s < l - 2; s += 7) {
      const f = (d, y, h) => [face.a[0] + face.t[0] * s + face.n[0] * d, y, face.a[1] + face.t[1] * s + face.n[1] * d];
      const a = f(0.4, ds(s) - 0.4), b = f(3.0, yb(s)), hw = 0.55, tx = face.t[0] * hw, tz = face.t[1] * hw;
      const P = [[a[0] - tx, a[1], a[2] - tz], [a[0] + tx, a[1], a[2] + tz], [b[0] + tx, b[1], b[2] + tz], [b[0] - tx, b[1], b[2] - tz]];
      M.quad(white, P[0], P[1], P[2], P[3], [face.n[0], 0.4, face.n[1]]); M.quad(white, P[1], P[0], P[3], P[2], [-face.n[0], -0.4, -face.n[1]]);
      M.quad(white, P[1], [a[0] + tx + face.n[0] * 0.45, a[1], a[2] + tz + face.n[1] * 0.45], [b[0] + tx + face.n[0] * 0.45, b[1], b[2] + tz + face.n[1] * 0.45], P[2], face.t);
      M.quad(white, [a[0] - tx + face.n[0] * 0.45, a[1], a[2] - tz + face.n[1] * 0.45], P[0], P[3], [b[0] - tx + face.n[0] * 0.45, b[1], b[2] - tz + face.n[1] * 0.45], [-face.t[0], 0, -face.t[1]]);
    }
    for (const lv of [8.2, 14]) {
      const y0 = (s) => ds(s) + lv;
      M.quad(white, eP(face, 0, 3.0, y0(0)), eP(face, l, 3.0, y0(l)), eP(face, l, 3.0, y0(l) + 0.45), eP(face, 0, 3.0, y0(0) + 0.45), [face.n[0], 0, face.n[1]]);
      M.quad(white, eP(face, 0, 0.1, y0(0) + 0.45), eP(face, l, 0.1, y0(l) + 0.45), eP(face, l, 3.0, y0(l) + 0.45), eP(face, 0, 3.0, y0(0) + 0.45), [0, 1, 0]);
      M.quad(white, eP(face, 0, 0.1, y0(0)), eP(face, l, 0.1, y0(l)), eP(face, l, 3.0, y0(l)), eP(face, 0, 3.0, y0(0)), [0, -1, 0]);
      M.quad(glassK, eP(face, 0, 2.9, y0(0) + 0.45), eP(face, l, 2.9, y0(l) + 0.45), eP(face, l, 2.9, y0(l) + 1.45), eP(face, 0, 2.9, y0(0) + 1.45), [face.n[0], 0, face.n[1]]);
    }
  }
  // the canopy end: black sign box and the raked, sloping dark-soffit canopy at the NW nose of 145078167 [I: photos]
  for (const b of byId.get(145078167) || []) {
    const P1 = [-192, 1296], P2 = [-205, 1307], P0 = [-177, 1314], nrm = norm2([-0.629, -0.777]), ent = [P2[0] - P1[0], P2[1] - P1[1]], len = Math.hypot(...ent), ut = [ent[0] / len, ent[1] / len];
    const top = (() => { const f = edgesOf(b.ring).filter((e) => e.n[0] * 0.848 + e.n[1] * -0.53 > 0.93).sort((a, c) => c.l - a.l)[0]; return (G(...f.a) + G(...f.b)) / 2 + 26; })();
    const F = frame([(P1[0] + P2[0]) / 2, (P1[1] + P2[1]) / 2], ut);   // F.v = outward (NW)
    M.box(black, F, -len / 2 + 0.6, len / 2 - 0.6, 0, 1.3, top - 14.5, top - 6.5);
    const lb = F.w(0, 1.35); M.quad(KEYS.iron('#e6e8ea'), [lb[0] - ut[0] * 6, top - 11.2, lb[1] - ut[1] * 6], [lb[0] + ut[0] * 6, top - 11.2, lb[1] + ut[1] * 6], [lb[0] + ut[0] * 6, top - 9.8, lb[1] + ut[1] * 6], [lb[0] - ut[0] * 6, top - 9.8, lb[1] - ut[1] * 6], [nrm[0], 0, nrm[1]]);
    const reach = 11.5, ya = top - 5.5, yt = top - 2.5, pt = (p, k, y) => [p[0] + nrm[0] * reach * k, y, p[1] + nrm[1] * reach * k];
    const mk = (p, k, y) => pt(p, k, y);
    M.quad(roofK, [P2[0], ya + 0.5, P2[1]], [P1[0], ya + 0.5, P1[1]], mk(P1, 1, yt + 0.5), mk(P2, 1, yt + 0.5), [0, 1, 0]);
    M.quad(soffit, [P2[0], ya, P2[1]], [P1[0], ya, P1[1]], mk(P1, 1, yt), mk(P2, 1, yt), [0, -1, 0]);
    M.quad(roofK, [P1[0], ya + 0.5, P1[1]], [P0[0], ya + 0.5, P0[1]], mk(P0, 0.55, yt - 0.3 + 0.5), mk(P1, 1, yt + 0.5), [0, 1, 0]);
    M.quad(soffit, [P1[0], ya, P1[1]], [P0[0], ya, P0[1]], mk(P0, 0.55, yt - 0.3), mk(P1, 1, yt), [0, -1, 0]);
    for (const p of [P1, P2]) { const q = mk(p, 1, 0); M.cylinder(KEYS.iron('#6f757a'), q[0], q[2], 0.3, 0.3, G(q[0], q[2]) - 0.3, yt, 8, true); }
  }
  return { key: 'bcec', name: 'Brisbane Convention & Exhibition Centre', ids, M };
}

// ---- L39: Brisbane Square (Denton Corker Marshall 2006): the base ---------------------------------------------------
// ADD-ON style: the 38-storey shaft (963343038/39/40) stays the generic glass shader tower (night windows kept, 151 m
// [S wiki]); the six 3-level podium strips (963343041..46) are REPLACED by the four coloured pods, and the tower gets the
// three round steel pipe columns up its NE end (George St, outward 49), pilotis in the NW undercroft and a dark glass
// crown (top ~27 m, cantilevered at the NE end) [S photos bsq_george/_adelaide_pods/_northquay/_reddacliff; I: colours,
// sizes]. Frame: u (0.755,-0.656) NE along the long axis, v (0.656,0.755) SE; tower u -36..36, v -15..15 [S map].
function brisbaneSquare(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z), silver = KEYS.iron('#b9bdbf'), crown = KEYS.dark, roofG = KEYS.iron('#9aa0a4');
  const POD = { 963343045: '#2f6fd6', 963343044: '#f2d020', 963343043: '#e8962a', 963343042: '#b4babd', 963343041: '#f2d020', 963343046: '#7fc21f' };
  for (const [id, hex] of Object.entries(POD)) for (const b of byId.get(+id) || []) {
    ids.add(b.id);
    const R = b.ring, wall = KEYS.iron(hex), c = centroid(R), F = obbFrame(R);
    let gmax = G(c[0], c[1]); for (const p of R) gmax = Math.max(gmax, G(p[0], p[1]));
    const yT = gmax + 10.6, gc = G(c[0], c[1]);
    M.wallRing(wall, R, (x, z) => G(x, z) - 0.6, yT); M.cap(roofG, R, yT, true); band(M, roofG, R, yT, 0.35, 0.12);
    // diagonal glass slashes on the two long faces [S photos]
    for (const e of edgesOf(R)) {
      if (e.l < 30) continue;
      const y0 = gc + 2.2, y1 = Math.min(gc + 8.6, yT - 1);
      for (let s = 5; s + 8 < e.l; s += 13) M.quad(KEYS.dark, eP(e, s, 0.07, y0), eP(e, s + 2.6, 0.07, y0), eP(e, s + 7, 0.07, y1), eP(e, s + 4.4, 0.07, y1), [e.n[0], 0, e.n[1]]);
    }
  }
  const t = (byId.get(963343038) || [])[0];
  if (t) {
    const R = t.ring, F = frame(obbFrame(R).c, [Math.sin(49 * Math.PI / 180), -Math.cos(49 * Math.PI / 180)]), top = t.top, W = (u, v) => F.w(u, v);
    const cb = top - 27;
    // dark crown wrapping the top ~27 m, cantilevered 4 m beyond the NE end face
    band(M, crown, R, cb, 27, 0.4);
    M.box(crown, F, 30, 40.4, -15.4, 15.4, cb, top + 0.2, { bottom: true });
    // three round steel pipe columns up the NE end, braced in pairs with Z diagonals every ~12 m [S bsq_george]
    const vs = [-9, 0, 9], uP = 37.2;
    for (const v of vs) { const p = W(uP, v); M.cylinder(silver, p[0], p[1], 0.55, 0.55, G(p[0], p[1]) - 0.4, cb, 8, true); }
    const nU = [F.u[0], 0, F.u[1]];
    for (let k = 0, y = G(...W(uP, 0)) + 2; y + 12 < cb; k++, y += 12) for (let j = 0; j < 2; j++) {
      const va = vs[j] + 0.5, vb = vs[j + 1] - 0.5, [a, b] = k % 2 ? [va, vb] : [vb, va], pa = W(uP, a), pb = W(uP, b);
      M.quad(silver, [pa[0], y, pa[1]], [pb[0], y + 12, pb[1]], [pb[0], y + 12.5, pb[1]], [pa[0], y + 0.5, pa[1]], nU);
      M.quad(silver, [pa[0], y, pa[1]], [pb[0], y + 12, pb[1]], [pb[0], y + 12.5, pb[1]], [pa[0], y + 0.5, pa[1]], [-nU[0], 0, -nU[2]]);
    }
    // pilotis in the open undercroft along the NW face (silver round columns ~2 m) [S photos]
    for (const u of [-30, -18, -6, 6]) { const p = W(u, -13.2); M.cylinder(silver, p[0], p[1], 1.0, 1.0, G(p[0], p[1]) - 0.4, G(p[0], p[1]) + 11, 12, true); }
  }
  return { key: 'brisbane_square', name: 'Brisbane Square', ids, M };
}

// ---- L42: heritage churches and the Masonic Temple (research L42a; [S] sourced, [I] inferred from Commons photos) -------
// Every plan is built in a frame whose u runs from the street front into the building, so the front elevation is the
// plane u = 0 (the ring edge facing the street) and 'outward' is -u. Heights above the floor datum y0; every height
// is [I] unless the dossier says otherwise (the OSM heights of 12 / 13.2 / 12 m are placeholders; the Masonic 27 m is a tag).
const wpt = (F, u, v, y) => { const q = F.w(u, v); return [q[0], y, q[1]]; };
// the floor datum: the map's y0, raised to the ground at the front where the level's terrain stands higher (capped at +2 m)
const floorAt = (b, g) => Math.max(b.y0, Math.min(g - 0.2, b.y0 + 2.0));
const ringEdge = (R, i) => edgesOf(R).find((e) => e.a === R[i] && e.b === R[(i + 1) % R.length]);
// a flat disc facing n (horizontal unit [x,z]); c = world centre; off = metres proud
function disc(M, key, c, t, n, r, off, seg = 14) {
  const pts = [];
  for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2, cs = Math.cos(a) * r, sn = Math.sin(a) * r; pts.push([c[0] + t[0] * cs + n[0] * off, c[1] + sn, c[2] + t[1] * cs + n[1] * off]); }
  M.fan(key, pts, [n[0], 0, n[1]]);
}
// a semicircular bay bulging toward -u from the plane u = cu
function bayHalf(M, key, F, cu, cv, r, y0, y1, seg = 8) {
  const pt = (a, rr, y) => { const q = F.w(cu - rr * Math.cos(a), cv + rr * Math.sin(a)); return [q[0], y, q[1]]; }, top = [];
  for (let i = 0; i < seg; i++) {
    const a0 = -Math.PI / 2 + Math.PI * i / seg, a1 = -Math.PI / 2 + Math.PI * (i + 1) / seg, am = (a0 + a1) / 2, n = [-Math.cos(am) * F.u[0] + Math.sin(am) * F.v[0], 0, -Math.cos(am) * F.u[1] + Math.sin(am) * F.v[1]];
    M.quad(key, pt(a0, r, y0), pt(a1, r, y0), pt(a1, r, y1), pt(a0, r, y1), n);
  }
  for (let i = 0; i <= seg; i++) top.push(pt(-Math.PI / 2 + Math.PI * i / seg, r, y1));
  M.fan(key, top, [0, 1, 0]);
}
// a gabled porch on wall edge e at s: walls, a gable roof, a pointed or round door in the front
function gabledPorch(M, e, s, o) {
  const c = [e.a[0] + e.t[0] * s - e.n[0] * 0.05, e.a[1] + e.t[1] * s - e.n[1] * 0.05], Fp = frame(c, e.n), W = o.w / 2, ye = o.y0 + o.eave;
  M.box(o.wall, Fp, 0, o.d, -W, W, o.base, ye, { top: false });
  const tris = M.gable(o.roof, Fp, -0.1, o.d, -W, W, ye, o.y0 + o.ridge, 0.2);
  gableEnds(M, o.wall, o.dress, [tris[1]], Fp, true);
  const m = Fp.w(o.d, 0), P = [m[0], o.y0, m[1]];
  M.arch(o.dress, P, Fp.v, Fp.u, o.dw + 0.5, o.dh + 0.5, o.kind || 'pointed', 0.05);
  M.arch(o.door || KEYS.dark, P, Fp.v, Fp.u, o.dw, o.dh, o.kind || 'pointed', 0.09);
  return Fp;
}

// ---- St Stephen's Chapel (Old St Stephen's, Pugin attrib., 1850; QHR 600108): honey sandstone, plain nave, west gable to Elizabeth St
function stStephensChapel(L, byId) {
  const M = meshSet(), ids = new Set(), stone = KEYS.stone('#c6b08a'), dress = KEYS.stone('#ddd0ae'), slate = KEYS.slate('#55504b'), dk = KEYS.dark, gl = KEYS.glass;
  for (const b of byId.get(23892775) || []) {
    ids.add(b.id);
    const R = b.ring, base = b.base, W0 = [(R[7][0] + R[0][0]) / 2, (R[7][1] + R[0][1]) / 2], F = frame(W0, norm2([R[1][0] - R[0][0], R[1][1] - R[0][1]])), y0 = floorAt(b, L.terrainY(W0[0], W0[1]));
    const hw = 4.2, NL = 15.7, CL = 22.0, E = 4.2, RN = 9.0, RC = 7.8, nW = [-F.u[0], -F.u[1]], nE = F.u, t = F.v;
    M.wallRing(stone, R, base, y0 + 0.5); M.wallRing(stone, R, y0 + 0.5, y0 + E);
    band(M, dress, R, y0 + 0.5, 0.16, 0.08); band(M, dress, R, y0 + E - 0.22, 0.22, 0.1);
    // roofs: nave ridge 9.0, chancel 7.8 (slate)
    const t1 = M.gable(slate, F, 0, NL, -hw, hw, y0 + E, y0 + RN, 0.2); gableEnds(M, stone, dress, t1, F, true);
    const t2 = M.gable(slate, F, NL, CL, -3.5, 3.2, y0 + E, y0 + RC, 0.2); gableEnds(M, stone, dress, [t2[1]], F, true);
    // west gable: door, string course, five-light traceried window, stepped corner buttresses, bell-cote
    M.arch(dress, wpt(F, 0, 0, y0), t, nW, 2.2, 2.7, 'pointed', 0.05); M.arch(dk, wpt(F, 0, 0, y0), t, nW, 1.35, 2.15, 'pointed', 0.09);
    M.box(dress, F, -0.14, 0, -hw - 0.1, hw + 0.1, y0 + 2.75, y0 + 2.95);
    M.arch(dress, wpt(F, 0, 0, y0 + 3.0), t, nW, 3.3, 4.3, 'pointed', 0.05); M.arch(dk, wpt(F, 0, 0, y0 + 3.15), t, nW, 2.8, 3.9, 'pointed', 0.09);
    for (const v of [-1.05, -0.35, 0.35, 1.05]) M.box(dress, F, -0.16, -0.02, v - 0.04, v + 0.04, y0 + 3.15, y0 + 6.1);
    for (const sg of [-1, 1]) {
      const a = sg > 0 ? hw - 0.45 : -hw - 0.45, c = sg > 0 ? hw + 0.45 : -hw + 0.45;
      M.box(stone, F, -0.7, 0.4, Math.min(a, c) - (sg > 0 ? 0 : 0), Math.max(a, c), base, y0 + 2.2);
      M.box(stone, F, -0.5, 0.4, Math.min(a, c) + 0.08, Math.max(a, c) - 0.08, y0 + 2.2, y0 + 4.0);
      M.box(dress, F, -0.55, 0.4, Math.min(a, c) + 0.03, Math.max(a, c) - 0.03, y0 + 4.0, y0 + 4.16);
    }
    // bell-cote on the apex: stone shaft, open arched bell, small gabled cap and cross (top about 13 m)
    M.box(stone, F, 0, 0.6, -0.9, 0.9, y0 + 8.1, y0 + 10.6); M.box(dress, F, -0.06, 0.66, -1.0, 1.0, y0 + 10.5, y0 + 10.7);
    M.arch(dress, wpt(F, 0, 0, y0 + 8.6), t, nW, 1.3, 1.9, 'pointed', 0.03); M.arch(dk, wpt(F, 0, 0, y0 + 8.7), t, nW, 0.9, 1.6, 'pointed', 0.07);
    const tc = M.gable(stone, F, -0.06, 0.66, -0.95, 0.95, y0 + 10.7, y0 + 11.9, 0.0); gableEnds(M, stone, dress, tc, F, true);
    M.box(dress, frame(F.w(0.3, 0), F.u), -0.06, 0.06, -0.06, 0.06, y0 + 11.9, y0 + 13.2); M.box(dress, frame(F.w(0.3, 0), F.u), -0.06, 0.06, -0.35, 0.35, y0 + 12.4, y0 + 12.55);
    // SW porch (gable to the street side wall) and the lancets
    const e0 = ringEdge(R, 0);
    gabledPorch(M, e0, 5.9, { w: 2.4, d: 2.5, eave: 3.0, ridge: 4.9, y0, base, wall: stone, roof: slate, dress, dw: 1.1, dh: 2.2 });
    const wo = { y0, fh: 4, storeys: 1, glass: gl, surround: dress, kind: 'pointed', w: 0.78, h: 2.5, sill: 0.95, bay: 3.8, minEdge: 6 };
    windows(M, R, { ...wo, skip: (e) => e.n[0] * F.v[0] + e.n[1] * F.v[1] > 0.7 || e.n[0] * F.u[0] + e.n[1] * F.u[1] > 0.7 || e.n[0] * F.u[0] + e.n[1] * F.u[1] < -0.7 });
    windows(M, R, { ...wo, skip: (e) => !(e.n[0] * F.v[0] + e.n[1] * F.v[1] > 0.7), pattern: (q) => q !== 1 });
    // east end: three lancets and a small rose in the gable
    for (const v of [-1.55, -0.15, 1.25]) { M.arch(dress, wpt(F, CL, v, y0 + 1.1), t, nE, 0.85, 2.5, 'pointed', 0.03); M.arch(gl, wpt(F, CL, v, y0 + 1.2), t, nE, 0.55, 2.2, 'pointed', 0.06); }
    disc(M, dress, wpt(F, CL, -0.15, y0 + 5.7), t, nE, 0.55, 0.03, 10); disc(M, gl, wpt(F, CL, -0.15, y0 + 5.7), t, nE, 0.4, 0.06, 10);
  }
  return { key: 'st_stephens_chapel', name: "St Stephen's Chapel (Old St Stephen's)", ids, M };
}

// ---- Ann Street Presbyterian Church (1873 rebuild, 1897 additions; QHR 600071): cream render, steep red-brown iron gables;
// the Ann St gable has the 3 m wheel window, two lancets, a projecting double-door porch and stepped corner buttresses [S/I photo]
function annStPresbyterian(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const cream = KEYS.render('#eee5c8'), trim = KEYS.render('#d8c698'), roofK = KEYS.roofM('#848280'), brown = KEYS.timber('#6a3f2c'), stoneK = KEYS.stone('#bfb49a'), dk = KEYS.dark, gl = KEYS.glass, ironK = KEYS.castIron;
  for (const b of byId.get(101469384) || []) {
    ids.add(b.id);
    const R = b.ring, base = b.base, mid = [(R[7][0] + R[0][0]) / 2, (R[7][1] + R[0][1]) / 2], F = frame(mid, norm2([R[1][0] - R[0][0], R[1][1] - R[0][1]])), y0 = floorAt(b, G(mid[0], mid[1]));
    const t = F.v, n = [-F.u[0], -F.u[1]], rects = rectCells(R, F, 0.8, 2), fr = (v, y, d = 0) => { const q = F.w(-d, v); return [q[0], y, q[1]]; };
    block(M, b, { F, rects, wall: cream, plinth: stoneK, trim, roof: roofK, cope: brown, eaveH: 5.0, storeys: 1, pitch: 51, maxRise: () => 6.2,
      win: { kind: 'pointed', w: 0.75, h: 2.7, sill: 1.5, bay: 3.8, minEdge: 10, glass: gl } });
    // the Ann St gable: wheel window, quatrefoil, lancets, double-door porch
    disc(M, trim, fr(0, y0 + 5.3), t, n, 1.5, 0.03, 16); disc(M, dk, fr(0, y0 + 5.3), t, n, 1.3, 0.06, 16);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; disc(M, trim, fr(Math.cos(a) * 0.82, y0 + 5.3 + Math.sin(a) * 0.82), t, n, 0.3, 0.09, 8); }
    disc(M, trim, fr(0, y0 + 5.3), t, n, 0.3, 0.1, 8);
    disc(M, trim, fr(0, y0 + 7.9), t, n, 0.55, 0.03, 10); disc(M, dk, fr(0, y0 + 7.9), t, n, 0.42, 0.06, 4);
    for (const v of [-2.9, 2.9]) { M.arch(trim, fr(v, y0 + 1.9), t, n, 1.1, 2.4, 'pointed', 0.03); M.arch(gl, fr(v, y0 + 2.0), t, n, 0.75, 2.1, 'pointed', 0.06); }
    M.box(trim, F, -0.45, 0, -2.15, 2.15, base, y0 + 3.3); M.box(trim, F, -0.58, 0.05, -2.3, 2.3, y0 + 3.3, y0 + 3.55);
    for (const v of [-0.72, 0.72]) { M.arch(trim, fr(v, y0, 0.45), t, n, 1.5, 2.65, 'pointed', 0.02); M.arch(KEYS.render('#b8c4d0'), fr(v, y0, 0.45), t, n, 1.2, 2.35, 'pointed', 0.05); }
    for (const sg of [-1, 1]) {   // stepped corner buttresses
      const v0 = sg > 0 ? 3.85 : -5.6, v1 = v0 + 1.75;
      M.box(cream, F, -0.75, 0.3, v0, v1, base, y0 + 2.8); M.box(cream, F, -0.5, 0.3, v0 + 0.3, v1 - 0.3, y0 + 2.8, y0 + 4.3); M.box(trim, F, -0.56, 0.3, v0 + 0.24, v1 - 0.24, y0 + 4.3, y0 + 4.45);
    }
    // steps down from the porch to the Ann St garden, gate piers and an iron palisade
    const gy = Math.min(y0 - 0.4, G(...F.w(-5, 0))), ns = Math.max(3, Math.min(13, Math.round((y0 - gy) / 0.2) + 1)), rise = (y0 - gy) / ns, run = 0.42;
    for (let k = 0; k < ns; k++) M.box(stoneK, F, -0.45 - run * (k + 1), -0.45 - run * k, -1.35, 1.35, gy - 0.3, y0 - rise * (k + 1) + rise * 0.999);
    const fu = -(0.45 + run * ns + 0.5);
    for (const v of [-1.6, 1.6]) { const g = G(...F.w(fu, v)); M.box(trim, frame(F.w(fu, v), F.u), -0.3, 0.3, -0.3, 0.3, g - 0.3, g + 1.55); M.box(trim, frame(F.w(fu, v), F.u), -0.36, 0.36, -0.36, 0.36, g + 1.55, g + 1.7); }
    const bars = []; for (let v = -9.0; v <= 9.01; v += 0.5) if (Math.abs(v) > 1.95) bars.push(v);
    for (let i = 0; i < bars.length; i++) {
      const g = G(...F.w(fu, bars[i])); M.box(ironK, frame(F.w(fu, bars[i]), F.u), -0.02, 0.02, -0.02, 0.02, g - 0.2, g + 1.2, { top: true });
      if (i + 1 < bars.length && bars[i + 1] - bars[i] < 0.6) M.box(ironK, frame(F.w(fu, (bars[i] + bars[i + 1]) / 2), F.u), -0.015, 0.015, -0.25, 0.25, g + 1.0, g + 1.04);
    }
  }
  return { key: 'ann_st_presbyterian', name: 'Ann Street Presbyterian Church', ids, M };
}

// ---- St Andrew's Uniting Church (Payne 1905; QHR 600086): Romanesque Revival red brick, Creek St gable, 45-degree corner tower
function stAndrews(L, byId) {
  const M = meshSet(), ids = new Set(), brick = KEYS.brick('#a4503a'), brick2 = KEYS.brick('#bb6040'), trim = KEYS.stone('#d4bd94'), tile = KEYS.roofT('#5e4a40'), dk = KEYS.dark, gl = KEYS.glass, iron = KEYS.castIron;
  for (const b of byId.get(185028159) || []) {
    ids.add(b.id);
    const R = b.ring, base = b.base, mid = [(R[0][0] + R[1][0]) / 2, (R[0][1] + R[1][1]) / 2], d = norm2([R[1][0] - R[0][0], R[1][1] - R[0][1]]), F = frame(mid, [d[1], -d[0]]), y0 = floorAt(b, L.terrainY(mid[0], mid[1]));
    const t = F.v, n = [-F.u[0], -F.u[1]], fr = (v, y, dd = 0) => { const q = F.w(-dd, v); return [q[0], y, q[1]]; };
    const rects = rectCells(R, F, 0.8, 2);
    block(M, b, { F, rects, wall: brick, plinth: brick2, trim, roof: tile, cope: trim, eaveH: 9.0, storeys: 1, pitch: 28, maxRise: () => 5.2,
      win: { kind: 'round', w: 1.15, h: 3.0, sill: 4.6, bay: 4.2, minEdge: 8, glass: gl, surround: trim, skip: (e) => e.n[0] * F.u[0] + e.n[1] * F.u[1] < -0.9 } });
    // Creek St front: ground-floor entrance arcade, cornice, the great arch with its semicircular bay, flanking windows
    M.box(trim, F, -0.7, 0.05, -8.2, 8.9, y0 + 4.0, y0 + 4.4);
    for (const v of [-4.3, 0, 4.3]) { M.arch(trim, fr(v, y0 + 0.2), t, n, 3.0, 3.9, 'round', 0.03); M.arch(dk, fr(v, y0 + 0.2), t, n, 2.3, 3.4, 'round', 0.07); }
    for (const v of [-2.15, 2.15, 6.45, -6.45]) for (const dv of [-0.2, 0.2]) { const q = F.w(-0.12, v + dv); M.cylinder(trim, q[0], q[1], 0.13, 0.13, y0 + 0.2, y0 + 3.6, 6, true); }
    M.arch(brick2, fr(0, y0 + 4.4), t, n, 10.4, 9.8, 'round', 0.03); M.arch(dk, fr(0, y0 + 4.4), t, n, 9.0, 8.6, 'round', 0.06);
    bayHalf(M, brick, F, 0.2, 0, 3.6, y0 + 4.4, y0 + 10.0, 10); bayHalf(M, trim, F, 0.2, 0, 3.85, y0 + 9.7, y0 + 10.1, 10); bayHalf(M, brick2, F, 0.2, 0, 3.7, y0 + 7.2, y0 + 7.6, 10);
    for (const a of [-0.6, 0, 0.6]) { const q = F.w(0.2 - 3.6 * Math.cos(a * 1.1), 3.6 * Math.sin(a * 1.1)), nn = [-Math.cos(a * 1.1) * F.u[0] + Math.sin(a * 1.1) * F.v[0], -Math.cos(a * 1.1) * F.u[1] + Math.sin(a * 1.1) * F.v[1]]; M.arch(dk, [q[0], y0 + 7.9, q[1]], [-nn[1], nn[0]], nn, 0.7, 2.0, 'round', 0.05); }
    for (const v of [-6.9, 6.9]) { M.arch(trim, fr(v, y0 + 5.6), t, n, 1.9, 2.9, 'round', 0.03); M.arch(gl, fr(v, y0 + 5.7), t, n, 1.5, 2.6, 'round', 0.06); }
    // Ann St side: porch to the Session House
    const e11 = ringEdge(R, 11);
    if (e11) gabledPorch(M, e11, 5.1, { w: 3.6, d: 2.0, eave: 4.6, ridge: 6.8, y0, base, wall: brick, roof: tile, dress: trim, dw: 1.6, dh: 3.0, kind: 'round' });
    // the tower at the W corner, set 45 degrees to the grid (compass-aligned square 4.4 m)
    const tc = [625.6, 223.1], Ft = frame(tc, [1, 0]), h = 2.2, TR = [Ft.w(-h, -h), Ft.w(h, -h), Ft.w(h, h), Ft.w(-h, h)], yb = y0 + 20.0;
    M.wallRing(brick, TR, base, yb);
    for (const yy of [y0 + 4.2, y0 + 10.0, y0 + 15.0]) band(M, trim, TR, yy, 0.25, 0.1);
    band(M, trim, TR, yb - 0.5, 0.5, 0.35); band(M, trim, TR, yb, 0.5, 0.2);
    for (const e of edgesOf(TR)) {
      const m = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
      M.arch(brick2, [m[0], y0 + 15.7, m[1]], e.t, e.n, 1.5, 3.7, 'round', 0.03); M.arch(dk, [m[0], y0 + 15.8, m[1]], e.t, e.n, 1.0, 3.3, 'round', 0.07);
      M.arch(trim, [m[0], y0 + 7.8, m[1]], e.t, e.n, 0.9, 2.0, 'round', 0.03); M.arch(gl, [m[0], y0 + 7.9, m[1]], e.t, e.n, 0.6, 1.8, 'round', 0.06);
    }
    const dw = [-1, 0], dm = [623.5, 223.0];   // the great arched entrance on the W face
    M.arch(trim, [dm[0], y0 + 0.2, dm[1]], [0, 1], dw, 3.4, 4.8, 'round', 0.04);
    M.arch(dk, [dm[0], y0 + 0.2, dm[1]], [0, 1], dw, 2.5, 4.2, 'round', 0.08);
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = Ft.w(su * (h - 0.05), sv * (h - 0.05)); M.cylinder(trim, p[0], p[1], 0.3, 0.2, yb + 0.5, yb + 1.9, 4, true, Math.PI / 4); }
    M.pyramid(tile, [Ft.w(-h + 0.15, -h + 0.15), Ft.w(h - 0.15, -h + 0.15), Ft.w(h - 0.15, h - 0.15), Ft.w(-h + 0.15, h - 0.15)], yb + 0.5, yb + 5.0);
    M.cylinder(iron, tc[0], tc[1], 0.06, 0.03, yb + 5.0, yb + 6.6, 4, false);
  }
  return { key: 'st_andrews', name: "St Andrew's Uniting Church", ids, M };
}

// ---- Masonic Temple (Atkinson, Powell & Conrad 1930; QHR 600074): Yangan sandstone, six fluted giant Corinthian columns
// across the Ann St front on a granite base, deep modillion cornice and cresting parapet; plain flanks, flat roof (27 m [S: OSM tag])
function masonicTemple(L, byId) {
  const M = meshSet(), ids = new Set(), sand = KEYS.stone('#d2b07c'), dress = KEYS.stone('#dcc392'), gran = KEYS.granite('#8a8782'), roofK = KEYS.iron('#5c5f62'), dk = KEYS.dark, gl = KEYS.glass, bronze = KEYS.iron('#6b5430');
  for (const b of byId.get(49233019) || []) {
    ids.add(b.id);
    const R = b.ring, base = b.base, front = ringEdge(R, 7), E = edgesOf(R), FW = 11.9, fm = [(front.a[0] + front.b[0]) / 2, (front.a[1] + front.b[1]) / 2], y0 = floorAt(b, L.terrainY(fm[0], fm[1]));
    const F = frame(fm, [-front.n[0], -front.n[1]]), t = F.v, n = [-F.u[0], -F.u[1]];
    const isFront = (e) => dotE(e, D_NW) > 0.7, flank = E.filter((e) => !isFront(e));
    for (const e of flank) { wallE(M, gran, e, base, y0 + 0.6); wallE(M, sand, e, y0 + 0.6, y0 + 26.0); }
    bandE(M, dress, flank.filter((e) => dotE(e, D_SW) < 0.7), y0 + 24.2, 0.5, 0.4, 0);
    M.cap(roofK, R, y0 + 25.4);
    // portico: granite plinth, recessed wall, end piers, entablature, cornice, parapet, six columns
    M.box(gran, F, -0.3, 2.6, -FW, FW, base, y0 + 0.6);
    M.quad(sand, wpt(F, 2.6, -FW, y0 + 0.6), wpt(F, 2.6, FW, y0 + 0.6), wpt(F, 2.6, FW, y0 + 19.0), wpt(F, 2.6, -FW, y0 + 19.0), n);
    for (const sg of [-1, 1]) M.box(sand, F, 0, 2.6, sg > 0 ? 10.95 : -FW, sg > 0 ? FW : -10.95, y0 + 0.6, y0 + 19.0, { top: false });
    M.box(sand, F, -0.1, 2.6, -FW, FW, y0 + 19.0, y0 + 22.4, { bottom: true });
    M.box(dress, F, -0.1, 2.6, -FW, FW, y0 + 19.0, y0 + 19.3); M.box(dress, F, -0.14, 2.6, -FW, FW, y0 + 21.0, y0 + 21.25);
    M.box(dress, F, -1.0, 2.6, -FW - 0.05, FW + 0.05, y0 + 22.4, y0 + 24.4, { bottom: true });
    for (let v = -FW + 0.4; v <= FW - 0.3; v += 0.8) M.box(dress, F, -1.0, -0.8, v - 0.12, v + 0.12, y0 + 22.0, y0 + 22.4);   // modillions
    M.box(sand, F, -0.3, 1.2, -FW, FW, y0 + 24.4, y0 + 27.0);
    M.box(dress, F, -0.4, 1.3, -FW, FW, y0 + 26.7, y0 + 27.0);
    for (let v = -10.5; v <= 10.6; v += 3.5) M.box(dress, F, -0.35, 0.9, v - 0.4, v + 0.4, y0 + 27.0, y0 + 27.9);
    for (let i = 0; i < 6; i++) {
      const v = -10.25 + i * 4.1, q = F.w(1.0, v);
      M.cylinder(sand, q[0], q[1], 0.78, 0.66, y0 + 0.9, y0 + 17.6, 14, false);
      M.cylinder(gran, q[0], q[1], 1.05, 0.95, y0 + 0.6, y0 + 0.9, 14, true);
      M.cylinder(dress, q[0], q[1], 0.66, 1.0, y0 + 17.6, y0 + 19.0, 12, false);
      M.box(dress, frame(q, F.u), -1.15, 1.15, -1.15, 1.15, y0 + 18.85, y0 + 19.05);
    }
    // entrance in the central bay (a little right of centre): bronze door under a hood, leadlight window above, side windows
    const dv = 0.25;
    M.arch(dress, wpt(F, 2.6, dv, y0 + 0.6), t, n, 2.6, 4.0, 'flat', 0.03); M.arch(bronze, wpt(F, 2.6, dv, y0 + 0.6), t, n, 2.0, 3.5, 'flat', 0.06); M.arch(dk, wpt(F, 2.6, dv, y0 + 0.6), t, n, 1.7, 3.0, 'flat', 0.1);
    M.box(dress, F, 1.7, 2.6, dv - 1.6, dv + 1.6, y0 + 4.6, y0 + 5.0);
    M.arch(dress, wpt(F, 2.6, 0, y0 + 6.4), t, n, 2.5, 5.6, 'flat', 0.03); M.arch(gl, wpt(F, 2.6, 0, y0 + 6.6), t, n, 2.1, 5.2, 'flat', 0.06);
    for (const v of [-6.15, 6.15, -10.0, 10.0]) { M.arch(dress, wpt(F, 2.6, v, y0 + 2.0), t, n, 1.9, 2.7, 'flat', 0.03); M.arch(gl, wpt(F, 2.6, v, y0 + 2.1), t, n, 1.5, 2.3, 'flat', 0.06); }
    for (let k = 0; k < 3; k++) M.box(gran, F, -0.3 - 0.45 * (3 - k), 0, dv - 1.8, dv + 1.8, base, y0 + 0.6 - 0.2 * (3 - k));
    for (const v of [-3.6, 3.6]) { const q = F.w(0.5, v); M.cylinder(KEYS.castIron, q[0], q[1], 0.05, 0.035, y0 + 0.6, y0 + 10.5, 5, false); }
    // flanks: four storeys of plain windows on the NE flank (Hutton Lane) and the rear; the SW side is a party wall
    windows(M, R, { y0: y0 + 0.9, fh: 6, storeys: 4, glass: gl, surround: dress, kind: 'flat', w: 1.3, h: 2.3, sill: 1.5, bay: 4.6, minEdge: 14, skip: (e) => isFront(e) || dotE(e, D_SW) > 0.7 });
  }
  return { key: 'masonic_temple', name: 'Masonic Temple (Ann St)', ids, M };
}

// ---- L44: three more landmarks the generic builders drew: Former Queensland National Bank (308 Queen St), Riverside Centre
// (123 Eagle St, add-on) and the Baptist City Tabernacle (163 Wickham Tce). Edge tables, heights and colours: L44a research
// ([S] Wikipedia/QHR text or map data, [P] read from a Commons photo +-2 m, [I] inferred).

// ---- Former Queensland National Bank (F.D.G. Stanley 1881-85, QHR 600153): three storeys, rusticated sandstone ground storey,
// giant Corinthian order of Oamaru limestone from the first-floor balcony. Ring edges 3..7 = QUEEN ST front (bearing 139; centre
// porch e5 projects 2 m, door at its middle), edge 8 = CREEK ST (bearing 47; recessed colonnade between end pylons); the rest are
// party walls. [P] heights: ground storey 7.0, giant order 8.1..18.6, entablature to 21.0, parapet 22.3, Queen St attic block 24.3.
function qnBank(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const sand = KEYS.stone('#cdb48f'), lime = KEYS.stone('#dcd0b4'), gran = KEYS.granite('#8d8a84'), door = KEYS.timber('#2a2018'), irn = KEYS.iron('#1a1a1a'), dk = KEYS.dark, gl = KEYS.glass, roofK = KEYS.concrete;
  for (const b of byId.get(90942499) || []) {
    ids.add(b.id);
    const R = b.ring, eQ = ringEdge(R, 3), eC = ringEdge(R, 8), eD = ringEdge(R, 5);
    if (!eQ || !eC || !eD || R.length !== 14) continue;
    // the map's y0/base for this lot disagree with the game terrain (the site falls ~10 m from Queen St to the Creek St end), so the hero
    // follows L.terrainY: floor datum = the Queen St footpath at the porch plus two steps; the walls start below the lowest ring ground
    const y0 = G((R[5][0] + R[6][0]) / 2 + eD.n[0] * 1.5, (R[5][1] + R[6][1]) / 2 + eD.n[1] * 1.5) + 0.45, Y = (h) => y0 + h, YE = 18.6;
    const base = Math.min(b.base, ...R.map((p) => G(p[0], p[1]))) - 1.0, rusc = KEYS.stone('#b9a27c');
    const U = [R[0], R[1], R[2], R[3], R[8], R[9], R[10], R[11], R[12], R[13]];   // body above the ground storey: the porch step removed
    // ground storey: granite plinth, rusticated sandstone, round-arched windows, string courses; porch top = first-floor balcony floor
    M.wallRing(rusc, R, base, Y(-0.3)); M.wallRing(gran, R, Y(-0.3), Y(0.9)); M.wallRing(sand, R, Y(0.9), Y(7.0));
    band(M, lime, R, Y(0.9), 0.25, 0.1); band(M, lime, R, Y(6.55), 0.45, 0.22); M.cap(sand, R, Y(7.0));
    const sel = new Set([R[3], R[5], R[7], R[8]]);
    windows(M, R, { y0: Y(0), fh: 7, storeys: 1, glass: gl, surround: lime, kind: 'round', w: 1.5, h: 4.6, sill: 1.1, bay: 4.2, minEdge: 5, skip: (e) => !sel.has(e.a) });
    // Creek St end: the street falls ~10 m below the Queen St datum, so the arched ground storey steps down with the terrain (rows of arches
    // on the Creek St face and the corner pylon face, each snapped to the footpath, none further than ~5 m above it) [I: the real arcade sits at street level]
    {
      const arches = (e, n, w) => {
        const pitch = e.l / n;
        for (let q = 0; q < n; q++) {
          const s = (q + 0.5) * pitch, P = eP(e, s, 0, 0), g = Math.max(G(P[0], P[2]), G(P[0] + e.n[0] * 2, P[2] + e.n[1] * 2));
          const ys = [];
          if (Y(1.1) - (g + 0.5) > 5) {
            ys.push(Math.max(g + 0.5, Y(-5.9)));
            if (Y(-5.9) - (g + 0.5) > 5) ys.push(Math.max(g + 0.5, Y(-12.9)));
          }
          for (const y of ys) { M.arch(lime, [P[0], y - 0.08, P[2]], e.t, e.n, w + 0.3, 4.84, 'round', 0.025); M.arch(gl, [P[0], y, P[2]], e.t, e.n, w, 4.6, 'round', 0.05); }
        }
      };
      arches(eC, Math.max(1, Math.floor(eC.l / 4.2)), 1.5);
      const e9 = ringEdge(R, 9);
      if (e9) {
        const P = eP(e9, e9.l / 2, 0, 0), g = Math.max(G(P[0], P[2]), G(P[0] + e9.n[0] * 2, P[2] + e9.n[1] * 2));
        for (const y of [Y(1.1), Math.max(g + 0.5, Y(-5.0)), Math.max(g + 0.5, Y(-12.9))]) if (y >= g + 0.4 && y + 4.6 < Y(6.6)) { M.arch(lime, [P[0], y - 0.08, P[2]], e9.t, e9.n, 1.8, 4.84, 'round', 0.025); M.arch(gl, [P[0], y, P[2]], e9.t, e9.n, 1.5, 4.6, 'round', 0.05); }
      }
    }
    // arched entrance at the middle of the porch: granite steps, rusticated piers, dark cedar leaves, iron fanlight
    const dm = eP(eD, eD.l / 2, 0, Y(0)), Fd = frame([dm[0], dm[2]], eD.n);
    M.box(gran, Fd, 0, 0.9, -1.9, 1.9, Y(-1.0), Y(-0.22)); M.box(gran, Fd, 0.9, 1.5, -1.9, 1.9, Y(-1.4), Y(-0.44));
    M.arch(lime, dm, eD.t, eD.n, 3.4, 5.5, 'round', 0.05); M.arch(door, dm, eD.t, eD.n, 2.6, 4.7, 'round', 0.1);
    M.arch(irn, [dm[0], Y(3.4), dm[2]], eD.t, eD.n, 2.2, 1.2, 'round', 0.14);
    // plain party walls up to the cornice and parapet; roof flat
    const plain = edgesOf(U).filter((e) => e.a !== R[3] && e.a !== R[8]);
    for (const e of plain) { wallE(M, sand, e, Y(7.0), Y(21.0)); wallE(M, sand, e, Y(21.0), Y(22.3)); }
    bandE(M, lime, plain, Y(18.8), 2.2, 0.5); M.cap(roofK, U, Y(21.0));
    // giant-order helpers
    const col = (x, z, t) => {
      const Fc = frame([x, z], t);
      M.cylinder(lime, x, z, 0.55, 0.47, Y(8.1) + 0.35, Y(YE) - 1.2, 12, false);
      M.box(lime, Fc, -0.75, 0.75, -0.75, 0.75, Y(8.1), Y(8.1) + 0.35);
      M.cylinder(lime, x, z, 0.47, 0.82, Y(YE) - 1.2, Y(YE) - 0.25, 10, false);
      M.box(lime, Fc, -0.85, 0.85, -0.85, 0.85, Y(YE) - 0.25, Y(YE));
    };
    // QUEEN ST: end pylons, recessed first-floor wall behind seven free columns, balustrade, entablature, parapet, name attic
    {
      const FQ = frame(eQ.a, eQ.n), sq = Math.sign(FQ.v[0] * eQ.t[0] + FQ.v[1] * eQ.t[1]) || 1, W = Math.hypot(R[8][0] - R[3][0], R[8][1] - R[3][1]);
      const bq = (k, u0, u1, s0, s1, ya, yb, o) => M.box(k, FQ, u0, u1, Math.min(s0 * sq, s1 * sq), Math.max(s0 * sq, s1 * sq), ya, yb, o);
      const qP = (s, u, y) => eP(eQ, s, u, y), n3 = [eQ.n[0], 0, eQ.n[1]], pw = 4.4, ur = -3.2, nC = 7, pc = 3.9, s00 = (W - pc * (nC - 1)) / 2;
      M.quad(sand, qP(pw, ur, Y(7)), qP(W - pw, ur, Y(7)), qP(W - pw, ur, Y(YE)), qP(pw, ur, Y(YE)), n3);
      for (const [s0, s1] of [[0, pw], [W - pw, W]]) bq(sand, ur, 0, s0, s1, Y(7), Y(YE), { top: false });
      bq(lime, -0.4, -0.05, pw, W - pw, Y(7), Y(8.1)); bq(lime, -0.5, 0.05, pw, W - pw, Y(8.0), Y(8.2));
      bq(lime, 1.6, 2.0, W / 2 - 8.55, W / 2 + 8.55, Y(7), Y(8.1)); bq(lime, 1.5, 2.1, W / 2 - 8.55, W / 2 + 8.55, Y(8.0), Y(8.2));
      for (let i = 0; i < nC; i++) { const P = qP(s00 + i * pc, -0.6, 0); col(P[0], P[2], eQ.t); }
      for (let i = 0; i < nC - 1; i++) { const s = s00 + (i + 0.5) * pc; M.arch(lime, qP(s, ur, Y(8.4)), eQ.t, eQ.n, 2.0, 5.9, 'round', 0.04); M.arch(gl, qP(s, ur, Y(8.5)), eQ.t, eQ.n, 1.5, 5.4, 'round', 0.08); }
      for (const s of [pw / 2, W - pw / 2]) {
        M.arch(lime, qP(s, 0, Y(9.4)), eQ.t, eQ.n, 1.7, 3.9, 'round', 0.04); M.arch(gl, qP(s, 0, Y(9.5)), eQ.t, eQ.n, 1.2, 3.5, 'round', 0.08);
        bq(lime, 0, 0.55, s - 1.0, s + 1.0, Y(8.8), Y(9.3)); M.fan(lime, [qP(s - 1.1, 0.06, Y(13.6)), qP(s + 1.1, 0.06, Y(13.6)), qP(s, 0.06, Y(14.5))], n3);
        for (const ds of [-1, 1]) { const s2 = s + ds * (pw / 2 - 0.45); bq(lime, 0, 0.3, s2 - 0.3, s2 + 0.3, Y(8.1), Y(YE)); bq(lime, 0, 0.4, s2 - 0.4, s2 + 0.4, Y(YE) - 0.6, Y(YE)); }
      }
      bq(sand, ur, 0.5, 0, W, Y(YE), Y(21.0)); bq(lime, ur, 0.65, 0, W, Y(20.0), Y(21.0)); bq(lime, ur, 0.55, 0, W, Y(YE), Y(YE) + 0.25);
      bq(sand, -0.8, 0.2, 0, W, Y(21.0), Y(22.3)); bq(lime, -0.9, 0.3, 0, W, Y(22.1), Y(22.3));
      bq(sand, -2.9, -0.9, pw, W - pw, Y(22.3), Y(24.3)); bq(lime, -3.0, -0.8, pw, W - pw, Y(24.3), Y(24.55));
      M.arch(dk, qP(W / 2, -0.9, Y(22.7)), eQ.t, eQ.n, W - 2 * pw - 2, 1.2, 'flat', 0.03);
    }
    // CREEK ST: pylons each end, six columns across a colonnade recessed 3.5 m, tall arched windows behind, parapet
    {
      const FC = frame(eC.a, eC.n), sc = Math.sign(FC.v[0] * eC.t[0] + FC.v[1] * eC.t[1]) || 1, W = eC.l;
      const bc = (k, u0, u1, s0, s1, ya, yb, o) => M.box(k, FC, u0, u1, Math.min(s0 * sc, s1 * sc), Math.max(s0 * sc, s1 * sc), ya, yb, o);
      const cP = (s, u, y) => eP(eC, s, u, y), n8 = [eC.n[0], 0, eC.n[1]], pw = 5.5, ur = -3.5;
      M.quad(sand, cP(pw, ur, Y(7)), cP(W - pw, ur, Y(7)), cP(W - pw, ur, Y(YE)), cP(pw, ur, Y(YE)), n8);
      for (const [s0, s1] of [[0, pw], [W - pw, W]]) bc(sand, ur, 0, s0, s1, Y(7), Y(YE), { top: false });
      bc(lime, -0.4, -0.05, pw, W - pw, Y(7), Y(8.1)); bc(lime, -0.5, 0.05, pw, W - pw, Y(8.0), Y(8.2));
      for (let i = 0; i < 6; i++) { const P = cP(10.1 + i * 4.6, -0.75, 0); col(P[0], P[2], eC.t); }
      for (const s of [7.8, 12.4, 17.0, 21.6, 26.2, 30.8, 35.2]) { M.arch(lime, cP(s, ur, Y(8.4)), eC.t, eC.n, 2.0, 5.9, 'round', 0.04); M.arch(gl, cP(s, ur, Y(8.5)), eC.t, eC.n, 1.5, 5.4, 'round', 0.08); }
      for (const s of [pw / 2, W - pw / 2]) {
        M.arch(lime, cP(s, 0, Y(9.4)), eC.t, eC.n, 1.7, 3.9, 'round', 0.04); M.arch(gl, cP(s, 0, Y(9.5)), eC.t, eC.n, 1.2, 3.5, 'round', 0.08);
        bc(lime, 0, 0.55, s - 1.0, s + 1.0, Y(8.8), Y(9.3)); M.fan(lime, [cP(s - 1.1, 0.06, Y(13.6)), cP(s + 1.1, 0.06, Y(13.6)), cP(s, 0.06, Y(14.5))], n8);
        for (const s2 of [s - 1.9, s + 1.9]) { bc(lime, 0, 0.3, s2 - 0.3, s2 + 0.3, Y(8.1), Y(YE)); bc(lime, 0, 0.4, s2 - 0.4, s2 + 0.4, Y(YE) - 0.6, Y(YE)); }
      }
      bc(sand, ur, 0.5, 0, W, Y(YE), Y(21.0)); bc(lime, ur, 0.65, 0, W, Y(20.0), Y(21.0)); bc(lime, ur, 0.55, 0, W, Y(YE), Y(YE) + 0.25);
      bc(sand, -0.8, 0.2, 0, W, Y(21.0), Y(22.3)); bc(lime, -0.9, 0.3, 0, W, Y(22.1), Y(22.3));
    }
  }
  return { key: 'qld_national_bank', name: 'Former Queensland National Bank (308 Queen St)', ids, M };
}

// ---- Riverside Centre (Harry Seidler 1986, QHR 602401): add-on over the generic glass shaft (keeps its lit night windows). Pearl
// granite base, a projecting 'eyelid' ledge every floor on every face, plain crown block with dark notches, glass foyer and canopy
// on the Eagle St (west) flat face, two recessed sky-terrace notches on the river side. Floor pitch 3.6 m [I]; 142 m roof [S].
function riverside(L, byId) {
  const M = meshSet(), ids = new Set(), cream = KEYS.granite('#d8d3c6'), pearl = KEYS.granite('#d2cdc0'), crown = KEYS.granite('#e6e2d8'), dk = KEYS.iron('#2a3036'), steel = KEYS.iron('#8a8e90');
  for (const b of byId.get(134816031) || []) {
    const R = b.ring, y0 = b.y0, top = b.top, base = b.base, H = top - y0;
    if (R.length !== 16) continue;
    band(M, pearl, R, base, y0 + 15 - base, 0.3);
    for (let y = y0 + 15.5; y < top - 6; y += 3.6) band(M, cream, R, y, 0.45, 0.9);
    band(M, crown, R, top - 5, 5.0, 0.5); band(M, crown, R, top, 0.7, 0.4);
    for (const i of [4, 10, 15]) { const e = ringEdge(R, i); if (!e) continue; for (const f of [0.2, 0.5, 0.8]) wingLine(M, dk, e, e.l * f, top - 4.2, top - 1.2, 3.6, 0.55); }
    for (const [i, f] of [[7, 0.45], [10, 0.7]]) { const e = ringEdge(R, i); if (e) wingLine(M, dk, e, e.l / 2, y0 + H * f, y0 + H * f + 7.2, Math.min(6, e.l * 0.8), 1.0); }
    const ef = ringEdge(R, 15);
    if (ef) {
      wingLine(M, KEYS.glass, ef, ef.l / 2, y0 + 0.2, y0 + 11, 14, 0.36);
      wingLine(M, KEYS.glass, ef, ef.l / 2, y0 + 5.0, y0 + 5.25, 8, 5.0);
      for (const ds of [-3.6, -1.2, 1.2, 3.6]) { const P = eP(ef, ef.l / 2 + ds, 4.6, 0); M.cylinder(steel, P[0], P[2], 0.18, 0.12, y0, y0 + 5.0, 8, false); }
    }
  }
  return { key: 'riverside_centre', name: 'Riverside Centre (123 Eagle St)', ids, M };
}

// ---- Baptist City Tabernacle (Richard Gailey 1889-90, QHR 600175): cement-rendered Venetian classicism. Front (S, ring edge 7, bearing
// 163) on Wickham Tce with the rose window, arched door and a triangular pediment; the 4-stage tower with dome stands at the SW corner
// (ring edges 4-6); E (edge 10, Upper Edward St) and W (edge 2) central pediments; hipped iron roof behind the parapet with a lantern.
// Heights from the lowest street level (b.base) [P]: parapet 12.5, pediment apex 15.5, belfry cornice 16, dome crown 21.5, finial 23.5.
function tabernacle(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const rend = KEYS.render('#cbb088'), rus = KEYS.render('#b49c78'), cream = KEYS.render('#dccaa2'), domeK = KEYS.slate('#b9bdbd'), iron = KEYS.iron('#8f969a'), door = KEYS.timber('#7a3a2c'), dk = KEYS.dark, gl = KEYS.glass, step = KEYS.stone('#bba98a');
  for (const b of byId.get(44363539) || []) {
    ids.add(b.id);
    const R = b.ring;
    if (R.length !== 12) continue;
    const base = Math.min(...R.map((p) => G(p[0], p[1]))) - 0.3;   // the map's y0/base sit ~7 m above the game terrain here: follow L.terrainY (lowest street level at the rear)
    const e7 = ringEdge(R, 7), e10 = ringEdge(R, 10), e2 = ringEdge(R, 2), e11 = ringEdge(R, 11), e5 = ringEdge(R, 5);
    const y0 = G((e7.a[0] + e7.b[0]) / 2 + e7.n[0] * 1.5, (e7.a[1] + e7.b[1]) / 2 + e7.n[1] * 1.5) + 0.45, Y = (h) => base + h, topP = Y(12.5), yc = Y(10.9);
    M.wallRing(rend, R, base, topP); band(M, rus, R, base, y0 - base + 0.1, 0.12);
    band(M, cream, R, y0 + 1.1, 0.28, 0.12); band(M, cream, R, yc, 1.1, 0.5); band(M, cream, R, topP - 0.3, 0.3, 0.14);
    M.cap(iron, R, topP);
    // hipped iron roof behind the parapet and the louvred lantern
    const tf = e7.t, loc = R.filter((p) => p !== R[5] && p !== R[6]), Fh = frame(centroid(loc), tf), ll = loc.map((p) => Fh.l(p[0], p[1]));
    const u0 = Math.min(...ll.map((p) => p[0])) + 1.8, u1 = Math.max(...ll.map((p) => p[0])) - 1.8, v0 = Math.min(...ll.map((p) => p[1])) + 1.8, v1 = Math.max(...ll.map((p) => p[1])) - 1.8;
    M.hip(iron, Fh, u0, u1, v0, v1, topP, topP + 2.8, 0);
    { const c = Fh.w((u0 + u1) / 2, (v0 + v1) / 2), Fl = frame(c, tf);
      M.box(cream, Fl, -1.2, 1.2, -1.2, 1.2, topP + 1.5, Y(16.2)); for (const [a, bb] of [[-1.2, 0], [1.2, 0], [0, -1.2], [0, 1.2]]) { const q = Fl.w(a, bb), nn = [Math.sign(a) * Fl.u[0] + Math.sign(bb) * Fl.v[0], Math.sign(a) * Fl.u[1] + Math.sign(bb) * Fl.v[1]]; M.arch(dk, [q[0], Y(14.6), q[1]], [-nn[1], nn[0]], nn, 0.9, 1.4, 'round', 0.04); }
      M.pyramid(iron, [Fl.w(-1.4, -1.4), Fl.w(1.4, -1.4), Fl.w(1.4, 1.4), Fl.w(-1.4, 1.4)], Y(16.2), Y(17.1)); M.cylinder(KEYS.castIron, c[0], c[1], 0.06, 0.02, Y(17.1), Y(18.0), 4, false); }
    // windows: lower-ground row, tall paired arched first-floor row, pilasters between bays, corner quoins
    const tp = new Set([R[4], R[5], R[6]]);
    windows(M, R, { y0: base + 0.5, fh: 3, storeys: 1, glass: gl, surround: cream, kind: 'round', w: 0.85, h: Math.max(0.9, Math.min(1.9, y0 - base - 0.9)), sill: 0.2, bay: 3.4, minEdge: 3.2, skip: (e) => tp.has(e.a) || e.a === R[7] || e.a === R[9] });
    windows(M, R, { y0: y0 + 1.5, fh: 7, storeys: 1, glass: gl, surround: cream, kind: 'round', pair: true, w: 0.95, h: 5.3, sill: 0, bay: 5.2, minEdge: 3.2, skip: (e) => tp.has(e.a) });
    for (const i of [0, 2, 7, 9, 10, 11]) {
      const e = ringEdge(R, i), nb = Math.max(1, Math.floor(e.l / 5.2)), pit = e.l / nb;
      for (let k = 1; k < nb; k++) wingLine(M, cream, e, k * pit, y0 + 0.2, yc, 0.7, 0.16);
      for (const s of [0.35, e.l - 0.35]) wingLine(M, cream, e, s, base + 0.2, yc, 0.9, 0.2);
    }
    // central pediments (S, E, W) with rose windows; the rear (N) central bay carries a rose too
    const ped = (e, s, half) => { const c = eP(e, s, 0, 0); pediment(M, cream, rend, cream, frame([c[0], c[2]], [e.n[1], -e.n[0]]), half, -2.4, 0.35, topP, 3.0); };
    ped(e7, e7.l / 2, 5.8); ped(e10, e10.l / 2, 5.8); ped(e2, e2.l / 2, 4.6);
    const rose = (e, s, y, r) => { const c = eP(e, s, 0, y); disc(M, cream, c, e.t, e.n, r, 0.04, 16); disc(M, dk, c, e.t, e.n, r * 0.82, 0.08, 16); disc(M, cream, c, e.t, e.n, r * 0.2, 0.11, 8); for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; disc(M, cream, [c[0] + e.t[0] * Math.cos(a) * r * 0.5, c[1] + Math.sin(a) * r * 0.5, c[2] + e.t[1] * Math.cos(a) * r * 0.5], e.t, e.n, r * 0.12, 0.1, 6); } };
    rose(e7, e7.l / 2, y0 + 6.3, 1.55); rose(e10, e10.l / 2, y0 + 6.3, 1.3); rose(e2, e2.l / 2, y0 + 6.3, 1.1); rose(e11, e11.l / 2, y0 + 6.3, 1.3);
    // front entrance: round-arched red door on the central bay, steps down to Wickham Tce
    const dm = eP(e7, e7.l / 2, 0, y0);
    M.arch(cream, dm, e7.t, e7.n, 2.9, 4.6, 'round', 0.05); M.arch(door, dm, e7.t, e7.n, 2.2, 4.1, 'round', 0.09);
    const Fe = frame([dm[0], dm[2]], e7.n), gy = Math.min(y0 - 0.2, G(dm[0] + e7.n[0] * 4, dm[2] + e7.n[1] * 4)), ns = Math.max(1, Math.min(14, Math.ceil((y0 - gy) / 0.2))), rise = (y0 - gy) / ns;
    for (let k = 0; k < ns; k++) M.box(step, Fe, 0.45 * k, 0.45 * (k + 1) + (k === 0 ? 0.45 : 0), -2.4, 2.4, gy - 0.3, y0 - rise * k - 0.02);
    // the SW tower: three stages, belfry cornice, drum, dome, lantern, finial and four corner pinnacles
    const n5 = e5.n, T = [R[5], R[6], [R[6][0] - n5[0] * 7.1, R[6][1] - n5[1] * 7.1], [R[5][0] - n5[0] * 7.1, R[5][1] - n5[1] * 7.1]], tc = centroid(T);
    M.wallRing(rend, T, base, Y(16.0)); band(M, rus, T, base, y0 - base + 0.1, 0.12);
    band(M, cream, T, Y(8.2), 0.35, 0.16); band(M, cream, T, Y(12.4), 0.35, 0.16); band(M, cream, T, Y(15.0), 1.0, 0.45);
    const tw = { glass: gl, surround: cream, kind: 'round', pair: true, w: 0.9, h: 2.4, sill: 0, bay: 7, minEdge: 3 };
    windows(M, T, { ...tw, y0: y0 + 1.4, fh: 5, storeys: 1, skip: (e) => e.a === T[1] || e.a === T[2] });
    windows(M, T, { ...tw, y0: Y(9.0), fh: 5, storeys: 1, skip: (e) => e.a === T[1] || e.a === T[2] });
    windows(M, T, { ...tw, y0: Y(12.8), fh: 5, storeys: 1, h: 2.0, glass: dk });
    M.cylinder(rend, tc[0], tc[1], 3.0, 3.0, Y(16.0), Y(17.5), 16, false); M.cylinder(cream, tc[0], tc[1], 3.3, 3.3, Y(17.3), Y(17.5), 16, true);
    M.dome(domeK, tc[0], tc[1], 3.1, Y(17.5), 4.0, 16, 5); M.cylinder(cream, tc[0], tc[1], 0.4, 0.3, Y(21.4), Y(22.6), 8, true); M.cylinder(KEYS.castIron, tc[0], tc[1], 0.15, 0.02, Y(22.6), Y(23.5), 6, false);
    for (const p of T) { const q = [p[0] + (tc[0] - p[0]) * 0.1, p[1] + (tc[1] - p[1]) * 0.1]; M.cylinder(cream, q[0], q[1], 0.4, 0.3, Y(16.0), Y(17.2), 8, true); M.dome(domeK, q[0], q[1], 0.4, Y(17.2), 0.6, 8, 3); }
  }
  return { key: 'baptist_city_tabernacle', name: 'Baptist City Tabernacle (163 Wickham Tce)', ids, M };
}


// ---- L49 helpers ----------------------------------------------------------------------------------------------------
const P3 = (F, u, v, y) => { const q = F.w(u, v); return [q[0], y, q[1]]; };
// an open balustrade along F.u from u0 to u1 at offset v: posts, top rail and a plinth rail
function balus(M, key, F, u0, u1, v, y0, h, pitch = 0.34, post = 0.05) {
  M.box(key, F, u0, u1, v - 0.08, v + 0.08, y0 + h - 0.1, y0 + h); M.box(key, F, u0, u1, v - 0.07, v + 0.07, y0, y0 + 0.14);
  const n = Math.max(1, Math.round((u1 - u0) / pitch)), p = (u1 - u0) / n;
  for (let i = 0; i <= n; i++) { const u = u0 + i * p; M.box(key, F, u - post / 2, u + post / 2, v - post / 2, v + post / 2, y0 + 0.14, y0 + h - 0.1, { top: false }); }
}
// the front face of a round-arched opening between piers (spandrels) and the curved soffit going back `depth` (plane v, spring ys, fill up to yt)
function archSpan(M, key, soff, F, u0, u1, v, ys, yt, depth, seg = 5) {
  const hw = (u1 - u0) / 2, uc = (u0 + u1) / 2, n3 = [F.v[0], 0, F.v[1]], arc = [];
  for (let i = 0; i <= seg * 2; i++) { const a = Math.PI - i / (seg * 2) * Math.PI; arc.push([uc + hw * Math.cos(a), ys + hw * Math.sin(a)]); }
  const L = [[u0, yt], ...arc.slice(0, seg + 1), [uc, yt]], R2 = [[u1, yt], ...arc.slice(seg, seg * 2 + 1).reverse(), [uc, yt]];
  for (const poly of [L, R2]) M.fan(key, poly.map(([u, y]) => P3(F, u, v, y)), n3);
  for (let i = 0; i < seg * 2; i++) {
    const a = arc[i], b = arc[i + 1], mu = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, nn = [F.u[0] * (uc - mu) / hw, (ys - my) / hw, F.u[1] * (uc - mu) / hw];
    M.quad(soff, P3(F, a[0], v, a[1]), P3(F, b[0], v, b[1]), P3(F, b[0], v - depth, b[1]), P3(F, a[0], v - depth, a[1]), nn);
  }
}
// a stepped ground strip along F.u at offset v whose base and top follow the terrain
function wallStrip(M, key, F, u0, u1, v, G, up, thick = 0.3, step = 2.0) {
  const n = Math.max(1, Math.ceil((u1 - u0) / step));
  for (let i = 0; i < n; i++) {
    const a = u0 + (u1 - u0) * i / n, b = u0 + (u1 - u0) * (i + 1) / n, ga = G(...F.w(a, v)), gb = G(...F.w(b, v));
    const o = (s) => thick / 2 * s, A = [F.w(a, v + o(1)), F.w(b, v + o(1))], B = [F.w(a, v - o(1)), F.w(b, v - o(1))];
    M.quad(key, [A[0][0], ga - 0.3, A[0][1]], [A[1][0], gb - 0.3, A[1][1]], [A[1][0], gb + up, A[1][1]], [A[0][0], ga + up, A[0][1]], [F.v[0], 0, F.v[1]]);
    M.quad(key, [B[0][0], ga - 0.3, B[0][1]], [B[1][0], gb - 0.3, B[1][1]], [B[1][0], gb + up, B[1][1]], [B[0][0], ga + up, B[0][1]], [-F.v[0], 0, -F.v[1]]);
    M.quad(key, [A[0][0], ga + up, A[0][1]], [A[1][0], gb + up, A[1][1]], [B[1][0], gb + up, B[1][1]], [B[0][0], ga + up, B[0][1]], [0, 1, 0]);
  }
}
// an urn (base, bowl, rim) at a world point
function urn(M, key, x, z, y, s = 1) { M.cylinder(key, x, z, 0.28 * s, 0.2 * s, y, y + 0.35 * s, 8, false); M.cylinder(key, x, z, 0.2 * s, 0.38 * s, y + 0.35 * s, y + 0.85 * s, 8, false); M.cylinder(key, x, z, 0.4 * s, 0.4 * s, y + 0.85 * s, y + 0.95 * s, 8, true); }

// ---- Queensland Club (F.D.G. Stanley 1882-84, QHR 600113; 19 George St / Alice St): three-storey rendered Italianate, H plan. [S] Wikipedia/QHR + Commons
// qc_front_2019/qc_01: the Alice St front (ring edges 3-17, bearing ~139) has projecting two-storey bay windows at the wing ends, a central block recessed 2.3 m
// behind a two-level verandah (Tuscan columns below, slender cast-iron above, cast-iron balustrade), steps and a round fanlight door, and a classical pediment
// over the entry; open balustraded parapet with urns at the wing corners; hip roofs behind. George St is the SW end. Heights [I]: parapet 12.5 m above the floor.
function qldClub(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const cream = KEYS.render('#e0d3b2'), trim = KEYS.render('#eadfc4'), shade = KEYS.render('#d4cbb2'), iron = KEYS.castIron, roofK = KEYS.iron('#4e7a62'), door = KEYS.timber('#2a2018'), stone = KEYS.stone('#cfc6ae'), dk = KEYS.dark, gl = KEYS.glass;
  for (const b of byId.get(28741969) || []) {
    ids.add(b.id);
    const R = b.ring; if (R.length !== 26) continue;
    const F = frame(R[3], norm2([R[10][0] - R[9][0], R[10][1] - R[9][1]])), t = F.u, n = F.v;
    const y0 = G(...F.w(19.5, 2.4)) + 0.9, Y = (h) => y0 + h, base = Math.min(...R.map((p) => G(p[0], p[1]))) - 0.6, YE = 12.5;
    // [L52] the recess back wall (ring edge R9->R10) is replaced by a deeper pocket at v = -4.1 (was -2.3): walls per edge, the back edge only below the plinth and above the verandah roof
    for (const e of edgesOf(R)) {
      if (e.a === R[9]) { wallE(M, shade, e, base, Y(0)); wallE(M, cream, e, Y(9.0), Y(YE)); continue; }
      wallE(M, shade, e, base, Y(1.0)); wallE(M, cream, e, Y(1.0), Y(YE));
    }
    band(M, trim, R, Y(1.0), 0.2, 0.07); band(M, trim, R, Y(4.5), 0.28, 0.1); band(M, trim, R, Y(8.7), 0.3, 0.12); band(M, trim, R, Y(11.5), 0.9, 0.35);
    M.cap(roofK, R, Y(YE));
    // hip roofs behind the parapet (pavilion wings a little higher), chimneys
    const rects = rectCells(R, F, 1.2, 3);
    roofscape(M, F, rects, { roofKey: roofK, wallKey: cream, eave: () => Y(YE), pitch: 22, maxRise: () => 2.9, form: () => 'hip', ring: R, ov: 0.1 });
    for (const [u, v] of [[4.5, -9], [37, -12], [20, -26], [4.5, -24], [37, -30]]) { const c = F.w(u, v); M.box(cream, frame(c, t), -0.45, 0.45, -0.45, 0.45, Y(YE), Y(YE + 3.4)); M.box(trim, frame(c, t), -0.55, 0.55, -0.55, 0.55, Y(YE + 3.4), Y(YE + 3.65)); }
    // ---- Alice St: windows on the wing fronts and bays (3 storeys), the recessed centre's French windows between the verandah columns
    const wf = new Set([R[4], R[5], R[6], R[7], R[11], R[12], R[13], R[14], R[15], R[16], R[17]]), skipFront = new Set([...wf, R[9]]);
    for (const [yy, hh, sl, w] of [[0, 2.9, 0.8, 1.0], [4.5, 3.2, 0.5, 1.0], [8.7, 1.7, 0.9, 0.9]]) {
      windows(M, R, { y0: Y(yy), fh: 4, storeys: 1, glass: gl, surround: trim, kind: 'flat', w, h: hh, sill: sl, bay: 3.0, minEdge: 1.8, skip: (e) => !wf.has(e.a) });
      windows(M, R, { y0: Y(yy), fh: 4, storeys: 1, glass: gl, surround: trim, kind: 'flat', w: w + 0.2, h: hh, sill: sl, bay: 3.6, minEdge: 4, skip: (e) => skipFront.has(e.a) });
    }
    // centre recess [I: 3.8-4.2 m deep from qc_alice_1 / qc_01]: back wall at v = vb, half-shaded render (darker below), side returns, dark soffits and floors, 7 bays 2.886 m, the middle one the entry
    const pc = 20.2 / 7, u00 = 9.4, vb = -4.1, nvv = [n[0], 0, n[1]], rd1 = KEYS.render('#5e5444'), rd2 = KEYS.render('#7e745e'), sof = KEYS.render('#3a342a'), glT = 'glass_window|' + snap('#3c464e'), rev = KEYS.render('#5a5040');
    M.quad(rd1, P3(F, u00, vb, Y(0)), P3(F, 29.6, vb, Y(0)), P3(F, 29.6, vb, Y(4.2)), P3(F, u00, vb, Y(4.2)), nvv);
    M.quad(rd2, P3(F, u00, vb, Y(4.2)), P3(F, 29.6, vb, Y(4.2)), P3(F, 29.6, vb, Y(8.3)), P3(F, u00, vb, Y(8.3)), nvv);
    for (const [uu, sg] of [[u00, 1], [29.6, -1]]) {   // side returns, facing into the recess
      const rn = [t[0] * sg, 0, t[1] * sg];
      M.quad(rd1, P3(F, uu, -2.3, Y(0)), P3(F, uu, vb, Y(0)), P3(F, uu, vb, Y(4.2)), P3(F, uu, -2.3, Y(4.2)), rn);
      M.quad(rd2, P3(F, uu, -2.3, Y(4.2)), P3(F, uu, vb, Y(4.2)), P3(F, uu, vb, Y(8.3)), P3(F, uu, -2.3, Y(8.3)), rn);
    }
    for (const yy of [4.2, 8.3]) M.quad(sof, P3(F, u00, vb, Y(yy)), P3(F, 29.6, vb, Y(yy)), P3(F, 29.6, 0.15, Y(yy)), P3(F, u00, 0.15, Y(yy)), [0, -1, 0]);   // verandah ceilings
    for (const yy of [0.04, 4.57]) M.quad(sof, P3(F, u00, vb, y0 + yy), P3(F, 29.6, vb, y0 + yy), P3(F, 29.6, 0, y0 + yy), P3(F, u00, 0, y0 + yy), [0, 1, 0]);   // dark floors
    for (let k = 0; k < 7; k++) {
      const u = u00 + (k + 0.5) * pc;
      if (k === 3) {
        M.arch(rev, P3(F, u, vb, Y(0.9)), t, n, 2.4, 3.7, 'round', 0.03); M.arch(trim, P3(F, u, vb, Y(0.9)), t, n, 2.2, 3.6, 'round', 0.04); M.arch(door, P3(F, u, vb, Y(0.9)), t, n, 1.7, 3.2, 'round', 0.08); M.arch(glT, P3(F, u, vb, Y(2.4)), t, n, 1.2, 1.4, 'round', 0.11);
      } else {
        for (const [yy, hh] of [[0.9, 3.0], [4.8, 3.3]]) { M.arch(rev, P3(F, u, vb, Y(yy - 0.08)), t, n, 1.45, hh + 0.2, 'flat', 0.02); M.arch(trim, P3(F, u, vb, Y(yy)), t, n, 1.25, hh + 0.12, 'flat', 0.03); M.arch(glT, P3(F, u, vb, Y(yy + 0.06)), t, n, 1.05, hh, 'flat', 0.06); }
      }
      M.arch(trim, P3(F, u, -2.3, Y(9.4)), t, n, 1.1, 1.9, 'round', 0.03); M.arch(gl, P3(F, u, -2.3, Y(9.45)), t, n, 0.9, 1.75, 'round', 0.06);
    }
    // two-level verandah (floor slabs and the roof deck now run back to the pocket); dark fascias under the beams
    M.box(trim, F, u00, 29.6, vb, 0.15, Y(4.2), Y(4.55)); M.box(trim, F, u00, 29.6, vb, 0.2, Y(8.3), Y(8.75)); M.box(roofK, F, u00 - 0.1, 29.7, vb, 0.4, Y(8.75), Y(9.0));
    M.box(sof, F, u00, 29.6, 0.15, 0.3, Y(3.9), Y(4.2), { top: false }); M.box(sof, F, u00, 29.6, 0.2, 0.35, Y(8.0), Y(8.3), { top: false });
    M.box(stone, F, u00, 29.6, vb, 0.12, y0 - 0.3, y0 + 0.02);
    for (let k = 0; k <= 7; k++) {
      const u = u00 + 0.28 + k * ((20.2 - 0.56) / 7), c = F.w(u, -0.25);
      M.cylinder(trim, c[0], c[1], 0.3, 0.24, Y(0.25), Y(4.1), 10, false); M.box(trim, frame(c, t), -0.34, 0.34, -0.34, 0.34, Y(0), Y(0.25)); M.box(trim, frame(c, t), -0.32, 0.32, -0.32, 0.32, Y(4.1), Y(4.2));
      M.cylinder(iron, c[0], c[1], 0.07, 0.07, Y(4.65), Y(8.25), 6, false); M.box(iron, frame(c, t), -0.13, 0.13, -0.13, 0.13, Y(8.1), Y(8.3));
    }
    balus(M, iron, F, u00 + 0.2, 29.4, -0.1, Y(4.55), 1.05, 0.28, 0.035);
    // entry: pediment above the verandah roof, finial, five steps and gate piers
    { const c = F.w(19.5, -2.3), Fr = frame(c, n), tr = M.gable(trim, Fr, 0, 0.7, -3.4, 3.4, Y(YE), Y(YE + 3.0), 0.08); M.tri(trim, ...tr[1], [n[0], 0, n[1]]); M.tri(cream, ...tr[0], [-n[0], 0, -n[1]]);
      const f = F.w(19.5, -1.9); M.cylinder(trim, f[0], f[1], 0.2, 0.05, Y(YE + 3.0), Y(YE + 3.9), 6, false); }
    { const gy = Math.min(y0 - 0.4, G(...F.w(19.5, 2.4))), ns = Math.max(2, Math.min(8, Math.ceil((y0 - gy) / 0.2))), rise = (y0 - gy) / ns;
      for (let k = 0; k < ns; k++) M.box(stone, F, 18.4, 20.6, 0.1, 0.1 + 0.34 * (ns - k), gy - 0.3, y0 - rise * k - 0.02); }
    // parapet balustrades on the front edges and urns at the wing corners
    for (const e of edgesOf(R)) {
      if (!wf.has(e.a) || e.l < 1.4) continue;
      const Fe = frame(e.a, e.t), sg = Math.sign(Fe.v[0] * e.n[0] + Fe.v[1] * e.n[1]) || 1;
      balus(M, trim, Fe, 0.15, e.l - 0.15, -0.2 * sg, Y(YE), 0.95, 0.4, 0.07);
    }
    for (const [u, v] of [[0.3, 0.3], [8.9, 0.3], [30.3, 0.3], [41.2, -1.1], [0.3, -31]]) { const c = F.w(u, v); urn(M, stone, c[0], c[1], Y(YE), 1.1); }
    // low rendered retaining wall with an iron railing along Alice St (6 m out of the wall line, [I]) and the ogee gate piers at the steps
    { const gv = 6.4;
      wallStrip(M, trim, F, -0.5, 18.2, gv, G, 0.95, 0.3); wallStrip(M, trim, F, 20.8, 43.0, gv, G, 0.95, 0.3);
      for (const [a, c] of [[-0.5, 18.2], [20.8, 43.0]]) for (let u = a + 0.3; u < c; u += 0.55) { const q = F.w(u, gv), g = G(q[0], q[1]); M.box(iron, frame(q, t), -0.02, 0.02, -0.02, 0.02, g + 0.95, g + 1.75, { top: false }); }
      for (const [a, c] of [[-0.5, 18.2], [20.8, 43.0]]) { const q0 = F.w(a, gv), q1 = F.w(c, gv); M.quad(iron, [q0[0], G(...q0) + 1.7, q0[1]], [q1[0], G(...q1) + 1.7, q1[1]], [q1[0], G(...q1) + 1.78, q1[1]], [q0[0], G(...q0) + 1.78, q0[1]], [n[0], 0, n[1]]); }
      for (const u of [18.5, 20.5]) { const q = F.w(u, gv), g = G(q[0], q[1]); M.box(trim, frame(q, t), -0.3, 0.3, -0.3, 0.3, g - 0.3, g + 1.7); M.box(stone, frame(q, t), -0.38, 0.38, -0.38, 0.38, g + 1.7, g + 1.85); }
      { const q = F.w(19.5, gv), g = G(q[0], q[1]); M.arch(iron, [q[0], g + 1.7, q[1]], t, n, 1.8, 0.8, 'round', 0.02); } }
  }
  return { key: 'qld_club', name: 'Queensland Club (19 George St)', ids, M };
}

// ---- The Mansions (G.H.M. Addison 1888-89, QHR-listed 1992; 40 George St): six attached Victorian terrace houses, three storeys of red face brick with
// cream Oamaru limestone dressings. [S] mansions_2020 / mansions_4 / mansions_parliament + QHR text: the George St front (ring edge 14-15, 43.1 m, bearing 51) is a
// two-level loggia of round arches (the wall stands 2.4 m behind the arch plane [I]), a balustraded terrace above, then a gabled top storey per house with paired arched
// windows, rust-red corrugated hip roofs with chimneys; the bigger corner house at the Margaret St (NW) end has a pyramid roof. Margaret St face = ring edge 15-0 (door side).
function mansions(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const brick = KEYS.brick('#a4553f'), brick2 = KEYS.brick('#94493a'), lime = KEYS.stone('#e3d3ac'), roofK = KEYS.roofM('#845a54'), iron = KEYS.castIron, gl = KEYS.glass, dk = KEYS.dark, door = KEYS.timber('#3a2418'), brickD = KEYS.brick('#341912'), floorD = KEYS.slate('#3a3531');
  for (const b of byId.get(140792955) || []) {
    ids.add(b.id);
    const R = b.ring; if (R.length !== 16) continue;
    const F = frame(R[14], norm2([R[15][0] - R[14][0], R[15][1] - R[14][1]])), t = F.u, n = F.v, W = Math.hypot(R[15][0] - R[14][0], R[15][1] - R[14][1]);
    const y0 = G(...F.w(W / 2, 1.5)) + 0.5, Y = (h) => y0 + h, base = Math.min(...R.map((p) => G(p[0], p[1]))) - 0.6, EV = 11.6, wv = -2.4;
    // walls: every ring edge except the George St front (the recessed loggia wall stands behind it)
    for (const e of edgesOf(R)) if (e.a !== R[14]) { wallE(M, lime, e, base, Y(0.8)); wallE(M, brick, e, Y(0.8), Y(EV)); }
    M.quad(brickD, P3(F, 0, wv, base), P3(F, W, wv, base), P3(F, W, wv, Y(8.4)), P3(F, 0, wv, Y(8.4)), [n[0], 0, n[1]]); M.quad(brick2, P3(F, 0, wv, Y(8.4)), P3(F, W, wv, Y(8.4)), P3(F, W, wv, Y(EV)), P3(F, 0, wv, Y(EV)), [n[0], 0, n[1]]);
    { const E = edgesOf(R).filter((e) => e.a !== R[14]); bandE(M, lime, E, Y(4.3), 0.2, 0.08); bandE(M, lime, E, Y(8.2), 0.2, 0.08); bandE(M, lime, E, Y(EV - 0.5), 0.5, 0.25); }
    M.box(floorD, F, 0, W, wv, -0.05, base, Y(0.05)); M.box(brick, F, 0, W, -0.05, 0.2, base, Y(0.05), { top: false });
    M.box(lime, F, 0, W, -0.05, 0.25, Y(0.03), Y(0.12));
    M.cap(roofK, R, Y(EV));
    // top-storey cornice and string courses on the recessed wall
    M.box(lime, F, 0, W, wv, wv + 0.1, Y(4.1), Y(4.4)); M.box(lime, F, 0, W, wv, wv + 0.1, Y(8.0), Y(8.3)); M.box(lime, F, 0, W, wv, wv + 0.25, Y(EV - 0.35), Y(EV));
    const Wh = W / 6, pH = Wh / 4;
    // two arcades: ground (floor 0, spring 2.9, fill to 4.0) and first (floor 4.4, spring 7.0, fill to 8.0)
    for (const [yb, ys, yt] of [[0, 2.9, 4.0], [4.4, 7.0, 8.0]]) {
      for (let i = 0; i < 24; i++) {
        const u0 = i * pH + 0.2, u1 = (i + 1) * pH - 0.2, uc = (u0 + u1) / 2, hw = (u1 - u0) / 2;
        archSpan(M, brick, brickD, F, u0, u1, 0, Y(ys), Y(yt), 2.35, 4);
        // cream limestone arch ring on the face
        for (let k = 0; k < 8; k++) { const a1 = Math.PI - k / 8 * Math.PI, a2 = Math.PI - (k + 1) / 8 * Math.PI, r0 = hw, r1 = hw + 0.2;
          M.quad(lime, P3(F, uc + r0 * Math.cos(a1), 0.02, Y(ys) + r0 * Math.sin(a1)), P3(F, uc + r0 * Math.cos(a2), 0.02, Y(ys) + r0 * Math.sin(a2)), P3(F, uc + r1 * Math.cos(a2), 0.02, Y(ys) + r1 * Math.sin(a2)), P3(F, uc + r1 * Math.cos(a1), 0.02, Y(ys) + r1 * Math.sin(a1)), [n[0], 0, n[1]]); }
      }
      // red brick piers with a cream impost block at the spring of the arches
      for (let i = 0; i <= 24; i++) { const s0 = i * pH, a = Math.max(0, s0 - 0.2), c = Math.min(W, s0 + 0.2); M.box(brick, F, a, c, wv + 0.3, 0.0, Y(yb), Y(ys), { top: false }); M.box(lime, F, a - 0.05, c + 0.05, -0.1, 0.06, Y(ys - 0.14), Y(ys)); }
      M.box(lime, F, 0, W, 0, 0.12, Y(yt), Y(yt + 0.4)); M.box(floorD, F, 0, W, wv, 0, Y(yt - 0.02), Y(yt + 0.4), { bottom: true });
    }
    // loggia back-wall openings: arched glazing per bay (doors on the ground floor), paired top-storey windows per house
    for (let i = 0; i < 24; i++) {
      const u = (i + 0.5) * pH;
      for (const [yy, hh] of [[0.1, 3.5], [4.5, 3.4]]) { M.arch(lime, P3(F, u, wv, Y(yy)), t, n, 1.2, hh, 'round', 0.03); M.arch(i % 4 === 1 && yy < 1 ? door : dk, P3(F, u, wv, Y(yy + 0.05)), t, n, 1.0, hh - 0.14, 'round', 0.06); }
    }
    for (let h = 0; h < 6; h++) for (const dv of [-0.65, 0.65]) { const u = (h + 0.5) * Wh + dv; M.arch(lime, P3(F, u, wv, Y(8.9)), t, n, 1.0, 2.3, 'round', 0.03); M.arch(gl, P3(F, u, wv, Y(8.95)), t, n, 0.8, 2.15, 'round', 0.06); }
    // low brick-pier fence with wrought-iron panels along the George St frontage (terrain-following), gap at the centre entrance
    { const FV = 0.9, np = Math.round(W / 3.0), gap = (k) => k === Math.round(np / 2);
      for (let k = 0; k <= np; k++) { const u = W * k / np, q = F.w(u, FV), g = G(q[0], q[1]); M.box(brick, frame(q, t), -0.22, 0.22, -0.22, 0.22, g - 0.3, g + 1.05); M.box(lime, frame(q, t), -0.28, 0.28, -0.28, 0.28, g + 1.05, g + 1.15); }
      for (let k = 0; k < np; k++) { if (gap(k)) continue; const u0 = W * k / np + 0.22, u1 = W * (k + 1) / np - 0.22, qa = F.w(u0, FV), qb = F.w(u1, FV), ga = G(qa[0], qa[1]), gb = G(qb[0], qb[1]);
        wallStrip(M, brick, F, u0, u1, FV, G, 0.35, 0.3, 1.5);
        for (let j = 0; j <= 7; j++) { const f = j / 7, qq = F.w(u0 + (u1 - u0) * f, FV), g = ga + (gb - ga) * f; M.box(iron, frame(qq, t), -0.02, 0.02, -0.02, 0.02, g + 0.35, g + 1.0, { top: false }); }
        for (const [o, h] of [[0.35, 0.42], [0.95, 1.02]]) { const A = [qa[0], ga + o, qa[1]], B2 = [qb[0], gb + o, qb[1]], A2 = [qa[0], ga + h, qa[1]], B3 = [qb[0], gb + h, qb[1]]; M.quad(iron, A, B2, B3, A2, [n[0], 0, n[1]]); M.quad(iron, A2, B3, B2, A, [-n[0], 0, -n[1]]); } } }
    // terrace balustrade above the first arcade
    balus(M, lime, F, 0.1, W - 0.1, -0.05, Y(8.4), 0.95, 0.3, 0.05);
    for (const s of [0.4, W - 0.4]) { const c = F.w(s, -0.05); urn(M, lime, c[0], c[1], Y(8.4 + 0.95), 1.0); }
    // gabled pavilion per house (ridge back from the loggia wall), pyramid roof on the NW corner house; rear hips behind
    for (let h = 0; h < 6; h++) {
      const c = F.w((h + 0.5) * Wh, wv), Fh = frame(c, n), hw = Wh / 2 - 0.2, corner = h === 5;
      if (corner) {
        M.hip(roofK, Fh, 0, 9.5, -hw, hw, Y(EV), Y(EV + 5.4), 0.25);
        const cc = Fh.w(3.8, 0); M.box(brick, frame(cc, t), -0.5, 0.5, -0.5, 0.5, Y(EV + 3), Y(EV + 6.2)); M.box(lime, frame(cc, t), -0.6, 0.6, -0.6, 0.6, Y(EV + 6.2), Y(EV + 6.45));
      } else {
        const tr = M.gable(roofK, Fh, 0, 9.0, -hw, hw, Y(EV), Y(EV + 4.1), 0.2); gableEnds(M, brick, lime, [tr[0]], Fh, true);
        const cc = Fh.w(6.5, 0); M.box(brick, frame(cc, t), -0.45, 0.45, -0.45, 0.45, Y(EV + 2.2), Y(EV + 5.6)); M.box(lime, frame(cc, t), -0.55, 0.55, -0.55, 0.55, Y(EV + 5.6), Y(EV + 5.85));
        const f = F.w((h + 0.5) * Wh, wv + 0.05); M.cylinder(lime, f[0], f[1], 0.12, 0.04, Y(EV + 4.1), Y(EV + 4.9), 5, false);
      }
    }
    // per-house rear hip roofs over everything behind the recessed wall (no single flat slab): one hip per house per ~8 m of depth
    for (const r of rectCells(R, F, 1.0, 2)) {
      const vb = Math.min(r[3], wv), va = r[2];
      if (vb - va < 2) continue;
      const nv = Math.max(1, Math.round((vb - va) / 8));
      for (let h = 0; h < 6; h++) { const ua = Math.max(r[0], h * Wh), ub = Math.min(r[1], (h + 1) * Wh); if (ub - ua < 2) continue;
        for (let k = 0; k < nv; k++) { const v0 = va + (vb - va) * k / nv, v1 = va + (vb - va) * (k + 1) / nv; M.hip(roofK, F, ua, ub, v0, v1, Y(EV), Y(EV + Math.min(2.8, 0.26 * Math.min(ub - ua, v1 - v0))), 0.15); } }
    }
    // two limestone cats on the George St parapet (a pair either side of the centre) [S Wikipedia] and cat heads
    for (const s of [W * 0.5 - 4.6, W * 0.5 + 4.6]) { const c = F.w(s, -0.05), Fc = frame(c, t); M.box(lime, Fc, -0.45, 0.45, -0.18, 0.18, Y(8.4 + 0.95), Y(8.4 + 1.45)); M.box(lime, Fc, 0.3, 0.7, -0.18, 0.18, Y(8.4 + 1.2), Y(8.4 + 1.85)); }
    // Margaret St (edge 15 -> 0): arched windows each storey and the entrance
    { const e = ringEdge(R, 15), skipM = new Set(edgesOf(R).filter((q) => q.a !== R[15]).map((q) => q.a));
      for (const [yy, hh, kind] of [[0.9, 3.0, 'round'], [4.9, 3.0, 'round'], [8.9, 1.9, 'round']]) windows(M, R, { y0: Y(yy), fh: 4, storeys: 1, glass: gl, surround: lime, kind, w: 1.1, h: hh, sill: 0, bay: 3.4, minEdge: 6, skip: (q) => skipM.has(q.a) });
      const dm = eP(e, 5.5, 0, Y(0.1)); M.arch(lime, dm, e.t, e.n, 2.0, 3.5, 'round', 0.05); M.arch(door, dm, e.t, e.n, 1.5, 3.1, 'round', 0.09);
      for (let k = 0; k < 3; k++) M.box(lime, frame([dm[0], dm[2]], e.n), 0, 0.5 + 0.4 * (3 - k), -1.0, 1.0, base + 0.2, Y(-0.1 * k)); }
    // roofs are single-sided faces: add a ceiling under the flat roof and a reversed copy of every roof face so they are solid seen from below
    M.cap(roofK, R, Y(EV) - 0.02, false);
    { const rb = M.out.get(roofK); if (rb) { const np = rb.pos.length; for (let i = 0; i < np; i += 9) { const a = rb.pos.slice(i, i + 9), na = rb.nor.slice(i, i + 9); rb.pos.push(a[0], a[1], a[2], a[6], a[7], a[8], a[3], a[4], a[5]); rb.nor.push(-na[0], -na[1], -na[2], -na[6], -na[7], -na[8], -na[3], -na[4], -na[5]); } } }
  }
  return { key: 'mansions', name: 'The Mansions (40 George St)', ids, M };
}

// ---- National Australia Bank, 180 Queen St (A&K Henderson 1929-30, QHR 1992): seven-storey steel frame clad in Yangan sandstone over a granite plinth. [S] nab_mall /
// nab_ground_2015 / nab_full_width_2015: Queen St Mall front = ring edge 1 (17.1 m, bearing 139): five bays, four free Doric columns on granite pedestals flanking three
// arched entrances, an entablature carrying "THE NATIONAL BANK OF AUSTRALASIA LIMITED", a balustraded first-floor balcony, three central bays between giant pilasters, the top row
// round-arched, a heavy cornice and parapet; the SW side wall is bare cream-painted render with bank lettering (visible above the 13 m neighbour). Heights [I] +-2 m.
function nab(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const sand = KEYS.stone('#cfae86'), sand2 = KEYS.stone('#c0a07a'), gran = KEYS.granite('#8b8b90'), cream = KEYS.render('#e6dcc0'), lett = KEYS.iron('#3a3a38'), green = KEYS.iron('#2e5a4c'), dk = KEYS.dark, gl = KEYS.glass, mast = KEYS.iron('#b8bcbc');
  for (const b of byId.get(130636821) || []) {
    ids.add(b.id);
    const R = b.ring; if (R.length !== 5) continue;
    const F = frame(R[1], norm2([R[2][0] - R[1][0], R[2][1] - R[1][1]])), t = F.u, n = F.v, W = Math.hypot(R[2][0] - R[1][0], R[2][1] - R[1][1]);
    const y0 = G(...F.w(W / 2, 2.4)) + 0.4, Y = (h) => y0 + h, base = Math.min(...R.map((p) => G(p[0], p[1]))) - 0.6, YP = 29.8;
    const eF = ringEdge(R, 1);
    // walls: sandstone front, cream-painted sides and rear
    for (const e of edgesOf(R)) { if (e === eF) { wallE(M, gran, e, base, Y(1.0)); wallE(M, sand, e, Y(1.0), Y(YP)); } else { wallE(M, cream, e, base, Y(YP)); } }
    M.cap(KEYS.concrete, R, Y(YP));
    // bare SW wall: big dark bank lettering (two lines) above the neighbour
    { const eS = ringEdge(R, 0); if (eS) for (const [s0, s1, y, h] of [[12, 41, 24.2, 1.3], [12, 41, 21.0, 0.7], [17, 37, 17.4, 1.0]]) M.quad(lett, eP(eS, s0, 0.04, Y(y)), eP(eS, s1, 0.04, Y(y)), eP(eS, s1, 0.04, Y(y + h)), eP(eS, s0, 0.04, Y(y + h)), [eS.n[0], 0, eS.n[1]]); }
    const pw = 2.1, pc = 4.3, uc = [pw / 2, pw + pc / 2, pw + pc * 1.5, pw + pc * 2.5, W - pw / 2], up = [pw, pw + pc, pw + pc * 2, pw + pc * 3];
    // ground storey (to the entablature at 7.0): arched entrances in the three central bays, tall windows in the end bays
    for (let k = 1; k <= 3; k++) {
      const u = uc[k], c = P3(F, u, 0, Y(0.2));
      M.arch(sand2, c, t, n, 3.7, 5.5, 'round', 0.05); M.arch(dk, c, t, n, 3.2, 5.1, 'round', 0.09); M.arch(green, P3(F, u, 0, Y(3.7)), t, n, 3.0, 1.55, 'round', 0.13); M.arch(gl, P3(F, u, 0, Y(3.75)), t, n, 2.7, 1.4, 'round', 0.15);
      for (let s = 0; s < 3; s++) M.box(gran, F, u - 1.6, u + 1.6, 0.0, 0.3 * (3 - s), Y(-0.3 * (s + 1)), Y(-0.3 * s));
    }
    for (const k of [0, 4]) { const u = uc[k]; M.arch(sand2, P3(F, u, 0, Y(1.6)), t, n, 1.35, 3.6, 'flat', 0.03); M.arch(gl, P3(F, u, 0, Y(1.7)), t, n, 1.1, 3.4, 'flat', 0.07); }
    for (const u of up) {   // Doric columns on granite pedestals
      const c = F.w(u, 0.55), Fc = frame(c, t);
      M.box(gran, Fc, -0.85, 0.85, -0.85, 0.85, base, Y(1.0)); M.box(gran, Fc, -0.95, 0.95, -0.95, 0.95, Y(1.0), Y(1.2));
      M.cylinder(sand, c[0], c[1], 0.52, 0.44, Y(1.2), Y(6.55), 12, false); M.box(sand, Fc, -0.62, 0.62, -0.62, 0.62, Y(6.55), Y(7.0));
    }
    M.box(sand, F, -0.1, W + 0.1, 0.0, 1.0, Y(6.9), Y(8.1)); M.box(sand2, F, -0.1, W + 0.1, 0.0, 0.5, Y(7.0), Y(8.0));   // entablature
    M.box(lett, F, 2.6, W - 2.6, 1.0, 1.04, Y(7.3), Y(7.75));                                                           // THE NATIONAL BANK OF AUSTRALASIA LIMITED
    M.box(sand, F, -0.2, W + 0.2, 0.0, 1.1, Y(8.1), Y(8.3));
    balus(M, sand, F, pw - 0.1, W - pw + 0.1, 0.85, Y(8.3), 1.0, 0.3, 0.07);
    // upper floors: five rows of windows between giant pilasters (centre three bays), end bays plain; top row round-arched
    for (const u of up) M.box(sand, F, u - 0.45, u + 0.45, 0, 0.3, Y(8.3), Y(27.0));
    for (let f = 0; f < 5; f++) {
      const yf = 8.1 + f * 3.6 + 0.9, arched = f === 4;
      for (let k = 0; k < 5; k++) {
        const u = uc[k], cen = k >= 1 && k <= 3, w = cen ? 1.7 : 0.95, h = arched && cen ? 2.5 : 2.0;
        const kd = arched && cen ? 'round' : 'flat';
        M.arch(sand2, P3(F, u, 0, Y(yf)), t, n, w + 0.35, h + 0.15, kd, 0.03); M.arch(green, P3(F, u, 0, Y(yf + 0.05)), t, n, w, h, kd, 0.06); M.arch(gl, P3(F, u, 0, Y(yf + 0.12)), t, n, w - 0.22, h - 0.2, kd, 0.08);
      }
      if (f < 4) M.box(sand, F, 0, W, 0, 0.12, Y(8.1 + (f + 1) * 3.6 - 0.2), Y(8.1 + (f + 1) * 3.6));
    }
    // attic, heavy cornice, parapet, flag mast
    M.box(sand, F, 0, W, 0, 0.08, Y(26.1), Y(28.0)); M.box(sand, F, -0.1, W + 0.1, 0, 1.0, Y(27.6), Y(28.9)); M.box(sand2, F, -0.2, W + 0.2, 0, 1.15, Y(28.7), Y(29.0));
    balus(M, sand, F, 0.2, W - 0.2, 0.55, Y(29.0), 0.85, 0.34, 0.08);
    { const c = F.w(W / 2, -1.5); M.cylinder(mast, c[0], c[1], 0.09, 0.05, Y(YP), Y(YP + 4.6), 6, false); }
  }
  return { key: 'nab_queen', name: 'National Australia Bank (180 Queen St)', ids, M };
}

// ---- L51 helpers -----------------------------------------------------------------------------------------------------
const foF = (p, n) => frame(p, [n[1], -n[0]]);   // frame at p whose v axis is the outward direction n
// a solid triangular pediment slab on frame F (v outward): base y over u0..u1, back plane v0, front plane v1
function triPed(M, key, F, u0, u1, v0, v1, y, rise) {
  const uc = (u0 + u1) / 2, hw = (u1 - u0) / 2, P = (u, v, yy) => P3(F, u, v, yy), n = [F.v[0], 0, F.v[1]];
  M.tri(key, P(u0, v1, y), P(u1, v1, y), P(uc, v1, y + rise), n); M.tri(key, P(u0, v0, y), P(u1, v0, y), P(uc, v0, y + rise), [-n[0], 0, -n[2]]);
  M.quad(key, P(u0, v0, y), P(uc, v0, y + rise), P(uc, v1, y + rise), P(u0, v1, y), [-rise * F.u[0], hw, -rise * F.u[1]]);
  M.quad(key, P(u1, v0, y), P(uc, v0, y + rise), P(uc, v1, y + rise), P(u1, v1, y), [rise * F.u[0], hw, rise * F.u[1]]);
}

// ---- Naldham House (McCredie Bros & Chambers 1888-89 for AUSN, QHR 600133; 193 Mary St): three-storey painted-render block on a rusticated base with a two-level
// colonnade on the Mary St face and an octagonal belfry + green copper dome at the river (NE) end. [S] Wikipedia/QHR + Commons nal_2024 / nal_1935. The Mary face is ring
// edge 11 (R[11] -> R[0], outward bearing 319; the 2024 photo from the NE end shows the colonnade receding to the NW with the tower at the left of the NE face). Ground
// arcade of round arches on piers, open first-floor loggia of paired columns behind a balustrade (both read DARK: shaded recess with dark panels), second floor of round-arched
// windows between paired pilasters, cornice and balustrade. Heights [I] from the photo proportion: floors 4.4 / 4.2 / 4.6, parapet top +14.7, dome apex ~+22.8 (map 17.2 is low).
function naldham(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const cream = KEYS.render('#efe9dc'), shade = KEYS.render('#d9d2c0'), rec = KEYS.render('#2e2820'), soff = KEYS.render('#2a241c'), floorD = KEYS.slate('#3e3a36'), green = KEYS.copper('#9bb5a2'), dk = KEYS.dark, gl = 'glass_window|' + snap('#3c464e'), barK = KEYS.iron('#e8e4dc'), roofK = KEYS.concrete;   // [S nal_2024] mid-grey panes, white frames and glazing bars; plain KEYS.glass reads near-black by day
  for (const b of byId.get(23892825) || []) {
    ids.add(b.id);
    const R = b.ring; if (R.length !== 12) continue;
    const Fm = frame(R[11], norm2([R[0][0] - R[11][0], R[0][1] - R[11][1]])), W = Math.hypot(R[0][0] - R[11][0], R[0][1] - R[11][1]), t = Fm.u, n = Fm.v;
    const y0 = G(...Fm.w(W * 0.5, 0)) + 0.5, Y = (h) => y0 + h, base = Math.min(...R.map((p) => G(p[0], p[1]))) - 0.6, YE = 13.7, rd = 2.4;
    const E = edgesOf(R).filter((e) => e.a !== R[11]);
    for (const e of E) { wallE(M, shade, e, base, Y(1.0)); wallE(M, cream, e, Y(1.0), Y(YE)); }
    M.cap(roofK, R, Y(YE));
    bandE(M, cream, E, Y(4.2), 0.28, 0.1); bandE(M, cream, E, Y(YE - 0.55), 0.55, 0.28);
    // ---- Mary St face: plinth, ground arcade (10 round arches on piers), loggia, arched second floor
    const p = W / 10, aw = 2.5, pw = p - aw;
    M.box(shade, Fm, 0, W, -rd, 0.05, base, Y(0), { top: false });
    M.quad(floorD, P3(Fm, 0, -rd, Y(0.01)), P3(Fm, W, -rd, Y(0.01)), P3(Fm, W, 0.05, Y(0.01)), P3(Fm, 0, 0.05, Y(0.01)), [0, 1, 0]);
    M.quad(rec, P3(Fm, 0, -rd, Y(0)), P3(Fm, W, -rd, Y(0)), P3(Fm, W, -rd, Y(8.3)), P3(Fm, 0, -rd, Y(8.3)), [n[0], 0, n[1]]);   // shaded back wall of arcade and loggia
    for (let k = 0; k <= 10; k++) {
      const uk = k * p, a = Math.max(0, uk - pw / 2), c = Math.min(W, uk + pw / 2);
      M.box(cream, Fm, a, c, -rd, 0, Y(0), Y(3.95), { top: false });
    }
    const pv = 8 * p;   // [I] the NE end pavilion (two bays, u pv..W): solid wall, no arcade or loggia (nal_2024)
    for (let k = 0; k < 8; k++) {
      const u0 = k * p + pw / 2, u1 = (k + 1) * p - pw / 2, uc = (u0 + u1) / 2;
      archSpan(M, cream, soff, Fm, u0, u1, 0, Y(2.55), Y(3.95), rd, 5);
      M.arch(dk, P3(Fm, uc, -rd + 0.02, Y(0.02)), t, n, aw - 0.1, 3.7, 'round', 0.03);
      M.box(shade, Fm, uc - 0.16, uc + 0.16, 0, 0.12, Y(3.55), Y(3.95), { top: false });
      // loggia: dark back panel behind the paired columns
      M.arch(dk, P3(Fm, uc, -rd + 0.02, Y(4.8)), t, n, 2.2, 3.1, 'flat', 0.03);
    }
    M.box(cream, Fm, -0.1, W + 0.1, -rd, 0.2, Y(3.95), Y(4.6));
    for (let k = 0; k <= 10; k++) for (const s of [-1, 1]) {
      const u = k * p + s * 0.24; if (u < 0.3 || u > pv + 0.01) continue;
      const c = Fm.w(u, -0.45), Fc = frame(c, t);
      M.box(cream, Fc, -0.22, 0.22, -0.22, 0.22, Y(4.6), Y(4.85), { top: false }); M.cylinder(cream, c[0], c[1], 0.17, 0.15, Y(4.85), Y(8.0), 8, false);
      M.box(cream, Fc, -0.26, 0.26, -0.26, 0.26, Y(8.0), Y(8.3));
    }
    balus(M, cream, Fm, 0.15, pv - 0.1, -0.05, Y(4.6), 1.0, 0.3, 0.06);
    M.quad(cream, P3(Fm, pv, 0.05, Y(0)), P3(Fm, W, 0.05, Y(0)), P3(Fm, W, 0.05, Y(YE - 0.55)), P3(Fm, pv, 0.05, Y(YE - 0.55)), [n[0], 0, n[1]]);
    for (const uc of [pv + p * 0.5, pv + p * 1.5]) {
      M.arch(shade, P3(Fm, uc, 0.05, Y(0.8)), t, n, 1.5, 2.6, 'flat', 0.03); M.arch(gl, P3(Fm, uc, 0.05, Y(0.9)), t, n, 1.2, 2.4, 'flat', 0.06);
      for (const yy of [4.85, 9.15]) { M.arch(shade, P3(Fm, uc, 0.05, Y(yy)), t, n, 1.7, 3.25, 'round', 0.03); M.arch(gl, P3(Fm, uc, 0.05, Y(yy + 0.1)), t, n, 1.35, 3.0, 'round', 0.06); glBars(M, barK, P3(Fm, uc, 0.05, Y(yy + 0.1)), t, n, 1.35, 3.0, 1, 1, 0.075, 0.05, 3.0 - 0.675); }
    }
    M.box(cream, Fm, -0.1, W + 0.1, -rd, 0.12, Y(8.3), Y(8.65));
    M.quad(cream, P3(Fm, 0, 0, Y(8.65)), P3(Fm, W, 0, Y(8.65)), P3(Fm, W, 0, Y(YE - 0.55)), P3(Fm, 0, 0, Y(YE - 0.55)), [n[0], 0, n[1]]);
    for (let k = 0; k < 8; k++) {
      const uc = (k + 0.5) * p;
      M.arch(shade, P3(Fm, uc, 0, Y(9.15)), t, n, 1.95, 3.55, 'round', 0.03); M.arch(gl, P3(Fm, uc, 0, Y(9.25)), t, n, 1.6, 3.35, 'round', 0.06); glBars(M, barK, P3(Fm, uc, 0, Y(9.25)), t, n, 1.6, 3.35, 1, 1, 0.075, 0.05, 3.35 - 0.8);
    }
    for (let k = 0; k <= 10; k++) {
      const uk = k * p;
      if (k > 8 && k < 10) continue;
      if (k === 0 || k === 10) { const a = k === 0 ? 0 : W - 0.5; M.box(cream, Fm, a, a + 0.5, 0, 0.16, Y(8.65), Y(YE - 0.55), { top: false }); continue; }
      for (const s of [-1, 1]) M.box(cream, Fm, uk + s * 0.2 - 0.13, uk + s * 0.2 + 0.13, 0, 0.14, Y(8.65), Y(YE - 0.55), { top: false });
      M.box(shade, Fm, uk - 0.5, uk + 0.5, 0, 0.2, Y(12.4), Y(12.8));
    }
    M.box(cream, Fm, -0.3, W + 0.3, -0.1, 0.55, Y(YE - 0.55), Y(YE));
    balus(M, cream, Fm, 0.2, W - 0.2, 0.1, Y(YE), 1.0, 0.34, 0.07);
    for (const u of [0.35, W - 0.35]) { const c = Fm.w(u, 0.1); urn(M, cream, c[0], c[1], Y(YE + 1.0), 1.0); }
    // other faces: parapet balustrade (not round the tower notch), windows
    const skipTower = new Set([R[7], R[8], R[9]]);
    for (const e of E) {
      if (skipTower.has(e.a) || e.l < 1.4) continue;
      const Fe = frame(e.a, e.t), sg = Math.sign(Fe.v[0] * e.n[0] + Fe.v[1] * e.n[1]) || 1;
      balus(M, cream, Fe, 0.15, e.l - 0.15, -0.2 * sg, Y(YE), 0.95, 0.4, 0.07);
    }
    const skipM = (e) => e.a === R[11];
    windows(M, R, { y0: Y(0), fh: 4.4, storeys: 1, glass: gl, surround: shade, kind: 'flat', w: 1.15, h: 2.5, sill: 1.0, bay: 2.6, minEdge: 2.4, skip: skipM, bars: barK });
    windows(M, R, { y0: Y(4.4), fh: 4.2, storeys: 1, glass: gl, surround: shade, kind: 'flat', w: 1.15, h: 2.7, sill: 0.8, bay: 2.6, minEdge: 2.4, skip: skipM, bars: barK });
    windows(M, R, { y0: Y(8.6), fh: 4.6, storeys: 1, glass: gl, surround: shade, kind: 'round', w: 1.3, h: 3.3, sill: 0.7, bay: 2.6, minEdge: 2.4, skip: skipM, bars: barK });
    // ---- the octagonal belfry and green dome on the tower pavilion at the NE end (ring notch u 35.7-39.7, v 5.2-11.1 in the bearing-49 frame from R[0])
    const Fs = frame(R[0], norm2([R[11][0] - R[0][0], R[11][1] - R[0][1]])), c8 = Fs.w(37.65, 8.1), R8 = 2.3, ap = R8 * Math.cos(Math.PI / 8);
    M.box(cream, Fs, 35.7, 39.7, 5.2, 11.1, Y(YE - 0.1), Y(YE + 1.3), { top: false }); M.box(shade, Fs, 35.6, 39.8, 5.1, 11.2, Y(YE + 1.1), Y(YE + 1.3));
    for (const [u, v] of [[35.85, 5.35], [39.55, 5.35], [39.55, 10.95], [35.85, 10.95]]) { const q = Fs.w(u, v); M.cylinder(cream, q[0], q[1], 0.18, 0.1, Y(YE + 1.3), Y(YE + 1.8), 6, true); }
    M.cylinder(cream, c8[0], c8[1], R8, R8, Y(YE + 1.3), Y(YE + 4.3), 8, false, Math.PI / 8);
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4, nn = [Math.cos(a), Math.sin(a)], tt = [-Math.sin(a), Math.cos(a)];
      for (const s of [-0.4, 0.4]) {
        const P = [c8[0] + nn[0] * ap + tt[0] * s, Y(YE + 1.9), c8[1] + nn[1] * ap + tt[1] * s];
        M.arch(shade, [P[0], P[1] - 0.05, P[2]], tt, nn, 0.75, 2.0, 'round', 0.025); M.arch(dk, P, tt, nn, 0.52, 1.85, 'round', 0.05);
      }
    }
    M.cylinder(cream, c8[0], c8[1], R8 + 0.22, R8 + 0.22, Y(YE + 4.3), Y(YE + 4.6), 8, true, Math.PI / 8);
    M.dome(green, c8[0], c8[1], R8 + 0.15, Y(YE + 4.6), 3.0, 16, 5);
    M.cylinder(cream, c8[0], c8[1], 0.45, 0.4, Y(YE + 7.5), Y(YE + 8.3), 8, true); M.cylinder(green, c8[0], c8[1], 0.1, 0.02, Y(YE + 8.3), Y(YE + 9.4), 5, false);
  }
  return { key: 'naldham_house', name: 'Naldham House (193 Mary St)', ids, M };
}

// ---- Old Mineral House (Smellie & Co warehouse, Richard Gailey 1888 + two storeys late 1890s, QHR 600092; 2 Edward St / Alice St): five storeys of cream-painted render.
// [S] Wikipedia/QHR + Commons mh_1920 / mh_2015 / mh_alice_2013 (camera at the E corner: Edward face 3 bays on the right, Alice face 5 bays on the left). Alice face = ring edge
// R[2]->R[3] (outward bearing 139), Edward face = R[3]->R[4] (outward 49). Ground: rusticated piers and big arched recesses with paired dark windows (Edward centre = entry
// arch); two floors of paired round-headed windows between pilaster strips; the original cornice above the 3rd level (+12.6); triple windows, then round-arched windows;
// parapet with a triangular pediment over the centre bay of each face. Heights [I]: ground 4.8, upper floors 3.9, parapet +21.0, pediment apex +22.5 (map 16 is low).
function mineralHouse(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const cream = KEYS.render('#e6d9a8'), trim = KEYS.render('#efe6c4'), shade = KEYS.render('#cfc08c'), rec = KEYS.render('#4a4030'), soff = KEYS.render('#3a3226'), dk = KEYS.dark, gl = KEYS.glass, door = KEYS.timber('#2a2018'), roofK = KEYS.slate('#7d7f80'), lett = KEYS.iron('#3a3226');
  for (const b of byId.get(48850876) || []) {
    ids.add(b.id);
    const R = b.ring; if (R.length !== 6) continue;
    const Fa = frame(R[2], norm2([R[3][0] - R[2][0], R[3][1] - R[2][1]])), Wa = Math.hypot(R[3][0] - R[2][0], R[3][1] - R[2][1]);
    const Fe = frame(R[3], norm2([R[4][0] - R[3][0], R[4][1] - R[3][1]])), We = Math.hypot(R[4][0] - R[3][0], R[4][1] - R[3][1]);
    const y0 = (G(R[2][0], R[2][1]) + G(R[3][0], R[3][1]) + G(R[4][0], R[4][1])) / 3 + 0.4, Y = (h) => y0 + h, base = Math.min(...R.map((q) => G(q[0], q[1]))) - 0.6, YT = 21.0;
    const E = edgesOf(R).filter((e) => e.a !== R[2] && e.a !== R[3]);
    for (const e of E) { wallE(M, cream, e, base, Y(YT)); }
    M.cap(roofK, R, Y(YT));
    windows(M, R, { y0: Y(5.2), fh: 3.9, storeys: 4, glass: gl, surround: trim, kind: 'round', w: 1.1, h: 2.4, sill: 0.4, bay: 3.2, minEdge: 3, skip: (e) => e.a === R[2] || e.a === R[3] });
    const face = (F, W, nb, big) => {
      const t = F.u, n = F.v, nv = [n[0], 0, n[1]], p = W / nb, aw = Math.min(5.0, p * 0.62), hw = aw / 2, mid = Math.floor(nb / 2), rdp = 0.6;
      const ent = big;   // the Edward face has the entry bay
      const arches = [];
      for (let k = 0; k < nb; k++) { const uc = (k + 0.5) * p, a = (ent && k === mid) ? 2.8 : aw; arches.push([uc - a / 2, uc + a / 2, uc, a, ent && k === mid]); }
      M.box(shade, F, 0, W, -rdp, 0.04, base, Y(0), { top: false });
      M.quad(rec, P3(F, 0, -rdp, Y(0)), P3(F, W, -rdp, Y(0)), P3(F, W, -rdp, Y(4.8)), P3(F, 0, -rdp, Y(4.8)), nv);
      let prev = 0;
      const seg = (a, c) => {
        if (c - a < 0.05) return;
        M.box(cream, F, a, c, -rdp, 0, base, Y(4.8), { top: false });
        for (const h of [0.9, 1.8, 2.7, 3.6]) M.box(shade, F, a, c, 0, 0.04, Y(h), Y(h + 0.1), { top: false });
      };
      for (const [u0, u1, uc, a, entry] of arches) {
        seg(prev, u0); prev = u1;
        const ys = 4.45 - a / 2;
        archSpan(M, cream, soff, F, u0, u1, 0, Y(ys), Y(4.8), rdp, 5);
        M.box(shade, F, uc - 0.16, uc + 0.16, 0, 0.1, Y(4.4), Y(4.8), { top: false });
        if (entry) { M.arch(door, P3(F, uc, -rdp + 0.02, Y(0.2)), t, n, 1.7, 3.3, 'round', 0.03); M.arch(dk, P3(F, uc, -rdp + 0.03, Y(3.0)), t, n, 1.3, 1.1, 'round', 0.05); }
        else for (const s of [-1, 1]) M.arch(dk, P3(F, uc + s * (a / 4), -rdp + 0.02, Y(0.7)), t, n, a / 2 - 0.3, Math.min(3.4, ys + a / 4 - 0.6), 'round', 0.03);
      }
      seg(prev, W);
      M.box(trim, F, -0.15, W + 0.15, 0, 0.2, Y(4.8), Y(5.15));
      M.quad(cream, P3(F, 0, 0, Y(5.15)), P3(F, W, 0, Y(5.15)), P3(F, W, 0, Y(YT)), P3(F, 0, 0, Y(YT)), nv);
      M.box(trim, F, -0.1, W + 0.1, 0, 0.12, Y(8.6), Y(8.8), { top: false }); M.box(trim, F, -0.1, W + 0.1, 0, 0.1, Y(16.4), Y(16.6), { top: false });
      // pilaster strips between the bays (rusticated corner piers)
      for (let k = 0; k <= nb; k++) {
        const uk = k * p, w2 = (k === 0 || k === nb) ? 0.9 : 0.7, a = k === 0 ? 0 : k === nb ? W - w2 : uk - w2 / 2;
        M.box(trim, F, a, a + w2, 0, 0.15, Y(5.15), Y(20.4), { top: false });
      }
      for (let k = 0; k < nb; k++) {
        const uc = (k + 0.5) * p;
        for (const yy of [4.8 + 0.7, 8.7 + 0.7]) for (const s of [-1, 1]) {
          const u = uc + s * p * 0.17;
          M.arch(trim, P3(F, u, 0, Y(yy - 0.1)), t, n, 1.5, 2.8, 'round', 0.03); M.arch(gl, P3(F, u, 0, Y(yy)), t, n, 1.15, 2.5, 'round', 0.06);
        }
        const w3 = Math.min(3.4, p * 0.42);
        M.arch(trim, P3(F, uc, 0, Y(13.3)), t, n, w3 + 0.35, 2.55, 'flat', 0.03); M.arch(gl, P3(F, uc, 0, Y(13.4)), t, n, w3, 2.3, 'flat', 0.06);
        for (const s of [-1, 1]) M.box(trim, F, uc + s * w3 / 6 - 0.05, uc + s * w3 / 6 + 0.05, 0, 0.1, Y(13.4), Y(15.7), { top: false });
        M.arch(trim, P3(F, uc, 0, Y(17.0)), t, n, 2.2, 3.45, 'round', 0.03); M.arch(gl, P3(F, uc, 0, Y(17.1)), t, n, 1.7, 3.2, 'round', 0.06);
      }
      M.box(shade, F, -0.1, W + 0.1, 0, 0.3, Y(12.0), Y(12.4)); M.box(trim, F, -0.2, W + 0.2, 0, 0.6, Y(12.4), Y(12.95));
      M.box(trim, F, -0.1, W + 0.1, 0, 0.3, Y(20.4), Y(YT));
      const uc = (mid + (nb % 2 ? 0.5 : 0)) * p, pw2 = big ? 3.7 : 3.4;
      triPed(M, trim, F, uc - pw2, uc + pw2, -0.2, 0.3, Y(YT), big ? 1.75 : 1.5);
      if (big) M.box(lett, F, uc - 2.0, uc + 2.0, 0.3, 0.36, Y(YT + 0.2), Y(YT + 0.6));
    };
    face(Fa, Wa, 5, false); face(Fe, We, 3, true);
  }
  return { key: 'mineral_house', name: 'Old Mineral House (2 Edward St)', ids, M };
}

// ---- Tattersalls Club (Hall & Prentice 1925-26 Edward St front; Queen St Art Deco extension T R Hall & L B Phillips 1936-39, QHR 600093; 206 Edward / 215 Queen St).
// [S] Wikipedia/QHR + Commons tat_edward_2021 / tat_queen_2019. Edward front (EVIDENCE: photo viewed, 25 m = ring edges 2-3 of 128689093): brown brick wings with arched windows,
// balconies and brick pediments, a central three-bay order of cream pilasters (paired at the ends) with dark spandrels, frieze and dentil cornice, green steel awning over a dark
// shopfront. Heights [I] from the photo scale: central cornice +14.1, wing cornice +15.0, pediment apex +17.0. The footprint is the union of the two ids (46.5 m along Edward x 40 m).
// Queen St Mall face (ring edge of the part at the NW, outward 319): [I] the Art Deco bays (3 bays, giant pilasters, stepped parapet) are placed mid-face and the rest is plain buff
// block; only the style is from a photo, the extent on the ring is inferred. Behind rises a plain 21.2 m block (map h 21.2).
function tattersalls(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const A = (byId.get(128689093) || [])[0]; for (const b of [...(byId.get(128689093) || []), ...(byId.get(140809488) || [])]) ids.add(b.id);
  if (!A || A.ring.length !== 12) return { key: 'tattersalls', name: 'Tattersalls Club', ids, M };
  const R = A.ring, U = norm2([R[4][0] - R[2][0], R[4][1] - R[2][1]]), Fs = frame(R[2], U), w = (u, v) => Fs.w(u, v);
  const brick = KEYS.brick('#8a4a38'), cream = KEYS.render('#eee7d4'), buff = KEYS.stone('#d8bfa2'), buff2 = KEYS.stone('#c8ac8c'), greenW = KEYS.timber('#2f5a45'), awn = KEYS.iron('#2f5a45'), iron = KEYS.castIron, navy = KEYS.render('#2a3040'), dk = KEYS.dark, gl = KEYS.glass, hood = KEYS.iron('#b8bcbc'), lett = KEYS.iron('#5a4a38'), glT = 'glass_window|' + snap('#3c464e'), barK = KEYS.iron('#e8e4dc'), deco = KEYS.stone('#d9bfa3'), decoD = KEYS.stone('#b89c80'), flute = KEYS.stone('#8a7258'), lett2 = KEYS.iron('#3c3050');
  const y0 = G(...w(12, -0.3)) + 0.3, Y = (h) => y0 + h, base = Math.min(...R.map((q) => G(q[0], q[1]))) - 0.6;
  // masses (bearing-139 frame from R[2]; u along Edward, v into the block): classical front, west buff wing (Queen St), tall rear block
  M.box(cream, Fs, 0, 24.9, -0.3, 12, base, Y(15.0)); M.box(buff, Fs, -21.6, 0, -0.3, 40.1, base, Y(17.8)); M.box(buff, Fs, 0, 25, 12, 39.2, base, Y(21.2));
  // ---- Edward front (frame Ft: u from the SE end to the NW, v outward at bearing 49)
  const Ft = frame(w(24.9, -0.3), [-U[0], -U[1]]), t = Ft.u, n = Ft.v, nv = [n[0], 0, n[1]], W1 = 24.9;
  const qd = (key, u0, u1, y0_, y1_, v) => M.quad(key, P3(Ft, u0, v, Y(y0_)), P3(Ft, u1, v, Y(y0_)), P3(Ft, u1, v, Y(y1_)), P3(Ft, u0, v, Y(y1_)), nv);
  for (const [a, c] of [[0, 6.3], [18.6, 24.9]]) { qd(brick, a, c, 5.1, 15.0, 0.05); M.box(cream, Ft, a - 0.1, c + 0.1, 0, 0.7, Y(14.3), Y(15.0)); }
  for (const uw of [3.15, 21.75]) {
    M.arch(cream, P3(Ft, uw, 0.05, Y(5.7)), t, n, 2.2, 2.35, 'flat', 0.03); M.arch(glT, P3(Ft, uw, 0.05, Y(5.85)), t, n, 1.8, 2.05, 'flat', 0.07);
    M.box(cream, Ft, uw - 1.2, uw + 1.2, 0, 0.9, Y(8.2), Y(8.5)); balus(M, iron, Ft, uw - 1.15, uw + 1.15, 0.85, Y(8.5), 0.95, 0.22, 0.03);
    M.arch(cream, P3(Ft, uw, 0.05, Y(8.9)), t, n, 2.6, 4.0, 'round', 0.03); M.arch(glT, P3(Ft, uw, 0.05, Y(9.0)), t, n, 1.9, 3.5, 'round', 0.07);
    triPed(M, brick, Ft, uw - 2.7, uw + 2.7, -0.1, 0.3, Y(15.0), 2.0); M.cylinder(cream, ...Ft.w(uw, 0.34), 0.28, 0.28, Y(15.5), Y(15.55), 8, true);
  }
  qd(brick, 6.3, 18.6, 14.1, 15.0, 0.03);
  for (const c of [7.0 - 0.35, 7.0 + 0.35, 10.7, 14.2, 17.9 - 0.35, 17.9 + 0.35]) { M.box(cream, Ft, c - 0.25, c + 0.25, 0, 0.25, Y(5.1), Y(12.9), { top: false }); M.box(cream, Ft, c - 0.32, c + 0.32, 0, 0.32, Y(12.5), Y(12.9)); }
  for (const uc of [8.9, 12.45, 16.0]) {
    M.arch(greenW, P3(Ft, uc, 0.02, Y(5.9)), t, n, 2.7, 2.45, 'flat', 0.03); M.arch(glT, P3(Ft, uc, 0.02, Y(6.0)), t, n, 2.4, 2.2, 'flat', 0.06);
    M.arch(navy, P3(Ft, uc, 0.03, Y(8.3)), t, n, 2.7, 1.35, 'flat', 0.05);
    M.arch(greenW, P3(Ft, uc, 0.02, Y(9.8)), t, n, 2.7, 2.5, 'flat', 0.03); M.arch(glT, P3(Ft, uc, 0.02, Y(9.9)), t, n, 2.4, 2.25, 'flat', 0.06);
  }
  M.box(cream, Ft, 6.2, 18.7, 0, 0.2, Y(12.9), Y(13.5)); M.box(lett, Ft, 8.2, 16.7, 0.2, 0.24, Y(13.0), Y(13.35)); M.box(cream, Ft, 6.0, 18.9, 0, 0.8, Y(13.5), Y(14.1));
  // ground: dark shopfronts under a green steel awning with the arched entry
  for (let k = 0; k < 7; k++) { const u0 = 0.4 + k * 3.55; qd(dk, u0, u0 + 3.2, 0.1, 4.5, 0.03); }
  M.box(awn, Ft, 0, 36, 0, 2.8, Y(4.6), Y(5.1), { bottom: true });
  M.arch(awn, P3(Ft, 12.45, 2.8, Y(4.6)), t, n, 3.0, 1.1, 'round', 0.0);
  // ---- Edward frontage of the west buff wing (plain, with shopfront and sun-hoods)
  for (let k = 0; k < 7; k++) { const u0 = W1 + 0.5 + k * 3.0; qd(dk, u0, u0 + 2.7, 0.1, 4.5, 0.03); }
  const rows = [5.4, 8.7, 12.0, 15.1];
  for (let k = 0; k < 7; k++) {
    const uc = W1 + 0.5 + 1.35 + k * 3.0;
    for (const yy of rows) { M.arch(buff2, P3(Ft, uc, 0.02, Y(yy)), t, n, 2.1, 2.1, 'flat', 0.02); M.arch(glT, P3(Ft, uc, 0.02, Y(yy + 0.1)), t, n, 1.8, 1.9, 'flat', 0.05); M.box(hood, Ft, uc - 1.1, uc + 1.1, 0, 0.5, Y(yy + 2.05), Y(yy + 2.15)); }
  }
  M.box(buff2, Ft, W1, 46.5, 0, 0.15, Y(17.4), Y(17.8));
  // ---- Queen St Mall face (frame Fq at the NW end: u along the face from the Edward corner, v outward at bearing 319)
  const Fq = foF(w(-21.6, -0.3), [-U[0], -U[1]]), tq = Fq.u, nq = Fq.v, nqv = [nq[0], 0, nq[1]];
  const qq = (key, u0, u1, y0_, y1_, v) => M.quad(key, P3(Fq, u0, v, Y(y0_)), P3(Fq, u1, v, Y(y0_)), P3(Fq, u1, v, Y(y1_)), P3(Fq, u0, v, Y(y1_)), nqv);
  for (let k = 0; k < 12; k++) { const u0 = 0.5 + k * 3.3; qq(dk, u0, u0 + 3.0, 0.1, 4.5, 0.03); }
  M.box(KEYS.iron('#3b4a3e'), Fq, 5, 39.5, 0, 2.6, Y(4.5), Y(4.8), { bottom: true });
  // the plain buff wing (u 2-24.5): sun-hooded windows in 7 bays
  for (let k = 0; k < 7; k++) {
    const uc = 3.5 + k * 3.0;
    for (const yy of rows) { M.arch(buff2, P3(Fq, uc, 0.02, Y(yy)), tq, nq, 2.1, 2.1, 'flat', 0.02); M.arch(glT, P3(Fq, uc, 0.02, Y(yy + 0.1)), tq, nq, 1.8, 1.9, 'flat', 0.05); M.box(hood, Fq, uc - 1.1, uc + 1.1, 0, 0.5, Y(yy + 2.05), Y(yy + 2.15)); }
  }
  // ---- the 1936-39 Art Deco front (Hall & Phillips): [S tat_queen_2009 / tat_mall_frontage] a narrow self-contained facade ~14 m wide, four reeded piers (outer ones carry a square
  // relief panel), three recessed window bays with two rows of steel-sash windows and an eagle spandrel between them, reeded lintel, lettered band, reeded cap with a shield crest.
  // [I] placed at the SW end of the Queen face (u 25.4-40, medium confidence: from the camera side of tat_queen_2009), heights scaled from a 3.9 m storey (+/-1 m).
  {
    const U0 = 25.4, U1 = 40.0, UC = 32.7, yT = 16.0, pk = [26.3, 30.65, 35.0, 39.1], pwd = [1.2, 1.2, 1.2, 1.7];
    M.box(deco, Fq, U0, U1, 0, 0.15, Y(4.8), Y(yT));
    for (let i = 0; i < 4; i++) {
      const c = pk[i], hw = pwd[i] / 2, a0 = Math.max(U0, c - hw), a1 = Math.min(U1, c + hw);
      M.box(deco, Fq, a0, a1, 0, 0.45, Y(4.8), Y(15.0), { top: false });
      const nf = 4, fp = (a1 - a0) / (nf + 1);
      for (let f = 1; f <= nf; f++) for (const [ya, yb] of [[5.0, 12.9], [13.9, 14.9]]) qq(flute, a0 + f * fp - 0.045, a0 + f * fp + 0.045, ya, yb, 0.46);
      if (i !== 1 && i !== 2) { M.box(decoD, Fq, c - 0.4, c + 0.4, 0.45, 0.55, Y(13.0), Y(13.8)); qq(deco, c - 0.25, c + 0.25, 13.3, 13.5, 0.56); }
    }
    for (let b = 0; b < 3; b++) {
      const uc = (pk[b] + pk[b + 1]) / 2, ww = b === 1 ? 2.1 : 1.5, vw = 0.15;
      for (const [y1, y2] of [[5.2, 8.0], [9.2, 11.9]]) {
        const hh = y2 - y1;
        M.arch(decoD, P3(Fq, uc, vw, Y(y1 - 0.12)), tq, nq, ww + 0.34, hh + 0.24, 'flat', 0.02); M.arch(glT, P3(Fq, uc, vw, Y(y1)), tq, nq, ww, hh, 'flat', 0.05);
        glBars(M, barK, P3(Fq, uc, vw, Y(y1)), tq, nq, ww, hh, 3, 2, 0.085, 0.05);
      }
      M.arch(decoD, P3(Fq, uc, vw, Y(8.2)), tq, nq, ww + 0.3, 0.8, 'flat', 0.03);                    // spandrel panel between the rows
      if (b === 1) M.box(deco, Fq, uc - 0.5, uc + 0.5, vw, vw + 0.12, Y(8.3), Y(8.9));              // the eagle-and-scroll relief
      else M.box(deco, Fq, uc - 0.3, uc + 0.3, vw, vw + 0.1, Y(8.35), Y(8.85));
    }
    M.box(deco, Fq, U0, U1, 0, 0.27, Y(12.0), Y(12.5));                                              // reeded lintel band
    for (let k = 0; k < 14; k++) { const u = U0 + 0.5 + k * (U1 - U0 - 1.0) / 13; qq(flute, u - 0.04, u + 0.04, 12.05, 12.45, 0.28); }
    // lettering "TATTERSALLS / CLVB": two lines of block capitals built from thin flat strokes (dark purple), centred on the front
    M.box(deco, Fq, 27.6, 37.8, 0, 0.5, Y(12.55), Y(14.6));                                          // a low-relief lettering plate over the pier tops so the letters stand clear of the reeded piers
    letters(M, lett2, Fq, UC, 0.51, Y(13.65), 'TATTERSALLS', 0.2, 0.16, 0.22); letters(M, lett2, Fq, UC, 0.51, Y(12.7), 'CLVB', 0.2, 0.16, 0.3);
    M.box(deco, Fq, U0, U1, 0, 0.35, Y(15.0), Y(15.6));                                              // reeded cap
    for (let k = 0; k < 20; k++) { const u = U0 + 0.4 + k * (U1 - U0 - 0.8) / 19; qq(flute, u - 0.035, u + 0.035, 15.05, 15.55, 0.36); }
    M.box(deco, Fq, 30.3, 35.1, 0, 0.3, Y(15.6), Y(16.3)); M.box(decoD, Fq, UC - 0.3, UC + 0.3, 0.3, 0.4, Y(16.3), Y(16.9));   // stepped crest and shield
  }
  // the tall block's NW face above the wing (windows only) and the SW rear
  const Fr = foF(w(0, 12), [-U[0], -U[1]]);
  for (let k = 0; k < 8; k++) { const uc = 1.8 + k * 3.2; M.arch(buff2, P3(Fr, uc, 0.02, Y(18.6)), Fr.u, Fr.v, 2.0, 1.9, 'flat', 0.02); M.arch(glT, P3(Fr, uc, 0.02, Y(18.7)), Fr.u, Fr.v, 1.7, 1.7, 'flat', 0.05); }
  return { key: 'tattersalls', name: 'Tattersalls Club (206 Edward / 215 Queen St)', ids, M };
}

// ---- L53 helpers ----------------------------------------------------------------------------------------------------------
// 3x5 block-letter glyphs (rows top to bottom) for the lettering on frieze / plaque / sign bands
const GLY = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', E: '111100110100111', F: '111100110100100', H: '101101111101101', I: '111010010010111',
  L: '100100100100111', N: '101111111101101', O: '111101101101111', P: '110101110100100', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  V: '101101101101010', Y: '101101010010010', U: '101101101101111', 1: '010110010010111', 9: '111101111001111', 0: '111101101101111',
};
// text centred on u = uc of frame F, at plane offset v, base height y; cw x ch = one glyph cell (a glyph is 3 x 5 cells), gap between glyphs. Thin flat quads (runs of cells merged).
function letters(M, key, F, uc, v, y, text, cw, ch, gap) {
  const pitch = 3 * cw + gap, nv = [F.v[0], 0, F.v[1]];
  let u = uc - (text.length * pitch - gap) / 2;
  for (const c of text) {
    const g = GLY[c];
    if (g) for (let r = 0; r < 5; r++) {
      let k = 0;
      while (k < 3) {
        if (g[r * 3 + k] !== '1') { k++; continue; }
        let k2 = k; while (k2 < 3 && g[r * 3 + k2] === '1') k2++;
        const ya = y + (4 - r) * ch, yb = ya + ch;
        M.quad(key, P3(F, u + k * cw, v, ya), P3(F, u + k2 * cw, v, ya), P3(F, u + k2 * cw, v, yb), P3(F, u + k * cw, v, yb), nv);
        k = k2;
      }
    }
    u += pitch;
  }
}
// a gable roof (ridge along F.u) that is solid from both sides: sloped tops, an offset underside, and barge boards on the rake. Returns the end triangles (as M.gable).
function gabSolid(M, top, under, barge, F, u0, u1, v0, v1, ye, yr, ov = 0.3, th = 0.08) {
  const vm = (v0 + v1) / 2, hw = (v1 - v0) / 2, k = (yr - ye) / hw, l = Math.hypot(1, k), drop = k * ov, ya = ye - drop, P = (u, v, y) => P3(F, u, v, y);
  const e0 = [P(u0 - ov, v0 - ov, ya), P(u1 + ov, v0 - ov, ya)], e1 = [P(u0 - ov, v1 + ov, ya), P(u1 + ov, v1 + ov, ya)], r = [P(u0 - ov, vm, yr), P(u1 + ov, vm, yr)];
  const n0 = [-F.v[0] * k / l, 1 / l, -F.v[1] * k / l], n1 = [F.v[0] * k / l, 1 / l, F.v[1] * k / l], dn = (n) => [-n[0], -n[1], -n[2]], dw = (p) => [p[0], p[1] - th, p[2]];
  M.quad(top, e0[0], e0[1], r[1], r[0], n0); M.quad(top, e1[0], e1[1], r[1], r[0], n1);
  M.quad(under, dw(e0[0]), dw(e0[1]), dw(r[1]), dw(r[0]), dn(n0)); M.quad(under, dw(e1[0]), dw(e1[1]), dw(r[1]), dw(r[0]), dn(n1));
  if (barge) for (const e of [e0, e1]) { const nu = [F.u[0], 0, F.u[1]], dd = (p) => [p[0], p[1] - 0.32, p[2]]; M.quad(barge, e[1], r[1], dd(r[1]), dd(e[1]), nu); }
  return [[P(u0, v0, ye), P(u0, v1, ye), P(u0, vm, yr)], [P(u1, v0, ye), P(u1, v1, ye), P(u1, vm, yr)]];
}
// a hipped roof solid from below: M.hip plus a flat soffit plate under the eave overhang
function hipSolid(M, top, under, F, u0, u1, v0, v1, ye, yr, ov = 0.5) {
  M.hip(top, F, u0, u1, v0, v1, ye, yr, ov);
  const ys = ye - (yr - ye) * ov / ((v1 - v0) / 2) - 0.06;
  M.quad(under, P3(F, u0 - ov, v0 - ov, ys), P3(F, u1 + ov, v0 - ov, ys), P3(F, u1 + ov, v1 + ov, ys), P3(F, u0 - ov, v1 + ov, ys), [0, -1, 0]);
}
// rows of window openings on a face of frame F (u positions us, sill heights ys): surround + glass; kind 'flat' | 'round'
function winRows(M, F, us, ys, w, h, trimK, glK, kind = 'flat', v = 0.02) {
  for (const y of ys) for (const u of us) { M.arch(trimK, P3(F, u, v, y - 0.1), F.u, F.v, w + 0.3, h + 0.2, kind, 0.01); M.arch(glK, P3(F, u, v, y), F.u, F.v, w, h, kind, 0.05); }
}

// ---- Naval Offices (1900-01, 3 Edward St; Arts & Crafts, two storeys, single-storey Tuscan portico). [S] Commons naval_2019_02 / _03 (front from Edward St looking NE; SE corner oblique):
// hipped red roof on deep cream eaves with a square lantern cupola on the ridge, two stuccoed corner chimneys, dark red brick ground floor with cream banded piers, cream render upper floor
// with brick strips, a four-pier portico (cartouche pediment with a blue medallion and 1900) over a dark arched door, the NAVAL OFFICES plaque under an arched hooded window at the NW end,
// a square window at the SE end, and a low balustrade fence along the SE side. Ring 24317203 is a plain 13.8 x 14.1 rectangle: front edge 0 = Edward St (outward 229). Heights [I] +-1 m.
function navalOffices(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const brick = KEYS.brick('#5e3226'), cream = KEYS.render('#dcc78e'), trim = KEYS.render('#eadcb0'), shade = KEYS.render('#c9b682'), roofK = KEYS.matte('#6a261e'), soffit = KEYS.render('#e0d2aa');
  const dk = KEYS.dark, gl = KEYS.glass, copper = KEYS.copper('#5f9a8a'), louv = KEYS.timber('#3a2a20'), lett = KEYS.iron('#4a3a2c'), blue = KEYS.render('#2f5a9a');
  for (const b of byId.get(24317203) || []) {
    ids.add(b.id);
    const R = b.ring; if (R.length !== 4) continue;
    const U = norm2([R[1][0] - R[0][0], R[1][1] - R[0][1]]), F = frame(R[0], U), W = Math.hypot(R[1][0] - R[0][0], R[1][1] - R[0][1]), D = Math.hypot(R[3][0] - R[0][0], R[3][1] - R[0][1]);
    const y0 = G(...F.w(W / 2, 0.8)) + 0.35, Y = (h) => y0 + h, base = Math.min(...R.map((q) => G(q[0], q[1]))) - 0.6, nvF = [F.v[0], 0, F.v[1]];
    const qd = (key, u0, u1, ya, yb, v) => M.quad(key, P3(F, u0, v, Y(ya)), P3(F, u1, v, Y(ya)), P3(F, u1, v, Y(yb)), P3(F, u0, v, Y(yb)), nvF);
    // walls: brick ground floor, cream upper floor, plinth and string course
    M.box(brick, F, 0, W, -D, 0, base, Y(3.9), { top: false }); M.box(cream, F, 0, W, -D, 0, Y(3.9), Y(7.8), { top: false });
    M.box(shade, F, -0.08, W + 0.08, -D - 0.08, 0.1, base, Y(0.55)); M.box(trim, F, -0.08, W + 0.08, -D - 0.08, 0.12, Y(3.8), Y(4.12));
    // eaves board (flat soffit underneath) and a truncated hip: 35 deg slopes (steeper than the real ~22 deg so the roof clears the eave line from street level) rising to a flat deck that carries the lantern
    { const ov = 0.55, ins = 3.4, tn = 0.7, yd = 7.82 + ins * tn, ye = 7.82 - ov * tn, k = 1 / Math.hypot(1, tn), sn = tn * k;
      M.box(soffit, F, -ov, W + ov, -D - ov, ov, Y(ye - 0.14), Y(ye + 0.01), { top: false });
      const eo = (u, v) => P3(F, u, v, Y(ye)), dp = (u, v) => P3(F, u, v, Y(yd));
      M.quad(roofK, eo(-ov, ov), eo(W + ov, ov), dp(W - ins, -ins), dp(ins, -ins), [F.v[0] * sn, k, F.v[1] * sn]);
      M.quad(roofK, eo(W + ov, ov), eo(W + ov, -D - ov), dp(W - ins, -D + ins), dp(W - ins, -ins), [F.u[0] * sn, k, F.u[1] * sn]);
      M.quad(roofK, eo(W + ov, -D - ov), eo(-ov, -D - ov), dp(ins, -D + ins), dp(W - ins, -D + ins), [-F.v[0] * sn, k, -F.v[1] * sn]);
      M.quad(roofK, eo(-ov, -D - ov), eo(-ov, ov), dp(ins, -ins), dp(ins, -D + ins), [-F.u[0] * sn, k, -F.u[1] * sn]);
      M.quad(roofK, dp(ins, -ins), dp(W - ins, -ins), dp(W - ins, -D + ins), dp(ins, -D + ins), [0, 1, 0]); }
    // cream banded corner piers on the ground floor and brick strips on the upper floor (front)
    // banded ground floor: a dark brick core with cream bands (0.3 m at 0.6 m pitch), on the NW end pier, the right flank of the arched window and the SE end pier
    const bandPier = (a, c, ya, yb) => { M.box(brick, F, a, c, 0, 0.1, Y(ya), Y(yb), { top: false }); for (let y = ya + 0.05; y + 0.3 <= yb + 0.001; y += 0.6) M.box(trim, F, a - 0.02, c + 0.02, 0, 0.17, Y(y), Y(y + 0.3), { top: false }); };
    bandPier(0, 1.65, 0.55, 3.8); bandPier(5.3, 5.9, 1.75, 3.8); bandPier(W - 0.95, W, 0.55, 3.8);
    for (const uu of [0.3, 1.9, 6.85, 8.7, 10.4, 11.7, W - 0.3]) M.box(brick, F, uu - 0.17, uu + 0.17, 0, 0.07, Y(4.12), Y(7.55), { top: false });
    // NW wing: plaque band, NAVAL OFFICES, hooded arched paired window
    M.box(trim, F, 0.95, 5.9, 0, 0.12, Y(0.55), Y(1.65)); letters(M, lett, F, 3.45, 0.13, Y(0.88), 'NAVAL OFFICES', 0.065, 0.05, 0.075);
    M.arch(trim, P3(F, 3.45, 0, Y(1.75)), F.u, F.v, 3.5, 2.4, 'round', 0.04); M.arch(gl, P3(F, 3.45, 0, Y(1.82)), F.u, F.v, 3.0, 2.1, 'round', 0.09);
    M.box(trim, F, 3.4, 3.5, 0.08, 0.14, Y(1.82), Y(3.4)); M.box(trim, F, 3.2, 3.7, 0.04, 0.2, Y(3.85), Y(4.0));
    // SE wing: square window; upper floor windows
    M.arch(trim, P3(F, 11.0, 0, Y(1.1)), F.u, F.v, 1.5, 2.55, 'flat', 0.03); M.arch(gl, P3(F, 11.0, 0, Y(1.2)), F.u, F.v, 1.15, 2.3, 'flat', 0.07);
    winRows(M, F, [7.8], [Y(4.75)], 1.0, 1.4, trim, gl); winRows(M, F, [11.0], [Y(4.65)], 1.15, 2.2, trim, gl);
    // portico: four banded piers (two front, two engaged), entablature, segmental cartouche pediment, medallion, 1900, dark arched door and ceiling
    const uc = 0.565 * W, Fp = frame(F.w(uc, 0), F.u);
    M.box(trim, F, uc - 1.9, uc + 1.9, 0, 1.55, base, Y(0.22));                                  // portico step / floor
    for (const s of [-1, 1]) {
      M.box(brick, Fp, s * 1.5 - 0.26, s * 1.5 + 0.26, 0.75, 1.27, Y(0.22), Y(3.6), { top: false }); M.box(brick, Fp, s * 1.5 - 0.26, s * 1.5 + 0.26, -0.05, 0.32, Y(0.22), Y(3.6), { top: false });
      for (let y = 0.4; y + 0.3 <= 3.6; y += 0.6) { M.box(trim, Fp, s * 1.5 - 0.3, s * 1.5 + 0.3, 0.71, 1.31, Y(y), Y(y + 0.3), { top: false }); M.box(trim, Fp, s * 1.5 - 0.3, s * 1.5 + 0.3, -0.09, 0.36, Y(y), Y(y + 0.3), { top: false }); }
    }
    M.box(trim, Fp, -2.0, 2.0, -0.05, 1.35, Y(3.6), Y(4.12));
    M.quad(dk, P3(Fp, -1.24, 0.3, Y(3.58)), P3(Fp, 1.24, 0.3, Y(3.58)), P3(Fp, 1.24, 1.27, Y(3.58)), P3(Fp, -1.24, 1.27, Y(3.58)), [0, -1, 0]);
    segPed(M, trim, Fp, 1.85, -0.05, 1.35, Y(4.12), 1.0, 8);
    disc(M, blue, P3(Fp, 0, 1.36, Y(4.95)), F.u, F.v, 0.34, 0.02, 10); letters(M, lett, Fp, 0, 1.37, Y(4.2), '1900', 0.045, 0.04, 0.05);
    M.arch(dk, P3(Fp, 0, 0.02, Y(0.22)), F.u, F.v, 1.7, 3.3, 'round', 0.05); M.arch(gl, P3(Fp, 0, 0.02, Y(0.4)), F.u, F.v, 1.1, 2.6, 'round', 0.09);
    // lantern on the roof deck (brick base, louvres, copper skirt and cap, finial) and the two corner chimneys
    const Fc = frame(F.w(W / 2, -D / 2), F.u), yd = 7.82 + 3.4 * 0.7;
    M.box(brick, Fc, -1.0, 1.0, -1.0, 1.0, Y(yd), Y(yd + 0.6), { top: false }); M.box(louv, Fc, -0.75, 0.75, -0.75, 0.75, Y(yd + 0.6), Y(yd + 1.9), { top: false });
    M.box(copper, Fc, -0.95, 0.95, -0.95, 0.95, Y(yd + 1.9), Y(yd + 2.05), { bottom: true });
    M.pyramid(copper, [Fc.w(-0.9, -0.9), Fc.w(0.9, -0.9), Fc.w(0.9, 0.9), Fc.w(-0.9, 0.9)], Y(yd + 2.05), Y(yd + 3.1)); M.cylinder(copper, ...Fc.w(0, 0), 0.05, 0.03, Y(yd + 3.1), Y(yd + 4.0), 5, true);
    for (const uu of [1.4, W - 1.9]) {
      const Fh = frame(F.w(uu, -1.6), F.u);
      M.box(cream, Fh, 0, 0.95, 0, 0.95, Y(6.8), Y(11.0), { top: false }); M.box(brick, Fh, -0.03, 0.98, -0.03, 0.98, Y(10.1), Y(10.45), { top: false }); M.box(trim, Fh, -0.12, 1.07, -0.12, 1.07, Y(11.0), Y(11.3), { bottom: true });
    }
    // SE side wall (outward = U): brick ground floor with 4 openings, cream upper floor with 3 windows, low balustrade fence on a brick plinth
    const Fe = foF(F.w(W, 0), U);
    winRows(M, Fe, [2.2, 5.2, 8.3, 11.4], [Y(1.0)], 1.1, 2.3, trim, gl, 'flat'); winRows(M, Fe, [3.2, 7.0, 10.8], [Y(4.6)], 1.1, 2.0, trim, gl);
    { const gy = G(...Fe.w(D / 2, 1.8)) + 0.05; M.box(brick, Fe, 0, D, 1.7, 1.9, gy - 0.5, gy + 0.4); balus(M, trim, Fe, 0.1, D - 0.1, 1.8, gy + 0.4, 0.75, 0.28, 0.07); }
    // NW side and NE rear (plain rendered walls, regular windows)
    const Fw = foF(F.w(0, 0), [-U[0], -U[1]]), Fr = foF(F.w(W, -D), [-F.v[0], -F.v[1]]);
    winRows(M, Fw, [-3.0, -7.2, -11.4], [Y(1.0)], 1.0, 2.1, trim, gl); winRows(M, Fw, [-3.0, -7.2, -11.4], [Y(4.7)], 1.0, 2.0, trim, gl);
    winRows(M, Fr, [2.3, 6.9, 11.5], [Y(1.0), Y(4.7)], 1.0, 2.0, trim, gl);
  }
  return { key: 'naval_offices', name: 'Naval Offices (3 Edward St)', ids, M };
}

// ---- Spencers Building (F.D.G. Stanley 1889-90, 43-51 Edward St; four storeys, two identical halves). [S] Commons spencers_51 (frontal low-angle from Edward St looking NE): six bays, 3 per half,
// a central rusticated pier and banded end piers, arched ground openings over a dark maroon plinth, arched windows on floors 1 and 2 (a triangular pediment over the middle window of each half on
// floor 1), rectangular windows on floor 3 under the parapet, string courses with maroon corbels, two pedimented caps. [I] Merged footprint 18.1 x 21 of lots 49748199 (NW half) + 49748198 (SE
// half); front outward 228 (Edward St); NW side free, SE side a party wall with R Martin & Co. Heights [I] from the foreshortened photo: ground 4.6, floors 4.0 / 3.7 / 3.3, parapet to 16.5.
function spencers(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const cream = KEYS.render('#ece6d6'), shade = KEYS.render('#d4cdb8'), pedS = KEYS.render('#8a8068'), mar = KEYS.render('#7a2a2a'), dk = KEYS.dark, gl = KEYS.glass, roofK = KEYS.slate('#9a9894');
  const A = (byId.get(49748199) || [])[0], Bb = (byId.get(49748198) || [])[0];
  for (const b of [...(byId.get(49748199) || []), ...(byId.get(49748198) || [])]) ids.add(b.id);
  if (!A || !Bb || A.ring.length !== 4 || Bb.ring.length !== 4) return { key: 'spencers_building', name: 'Spencers Building', ids, M };
  const U = norm2([A.ring[1][0] - A.ring[0][0], A.ring[1][1] - A.ring[0][1]]), F = frame(A.ring[0], U);
  const W = Math.hypot(A.ring[1][0] - A.ring[0][0], A.ring[1][1] - A.ring[0][1]) + Math.hypot(Bb.ring[1][0] - Bb.ring[0][0], Bb.ring[1][1] - Bb.ring[0][1]), D = 21.0;
  const y0 = G(...F.w(W / 2, 0.8)) + 0.3, Y = (h) => y0 + h, base = Math.min(...[...A.ring, ...Bb.ring].map((q) => G(q[0], q[1]))) - 0.6, nvF = [F.v[0], 0, F.v[1]];
  const qd = (key, u0, u1, ya, yb, v) => M.quad(key, P3(F, u0, v, Y(ya)), P3(F, u1, v, Y(ya)), P3(F, u1, v, Y(yb)), P3(F, u0, v, Y(yb)), nvF);
  const YF = [4.6, 8.6, 12.3, 15.6];
  M.box(cream, F, 0, W, -D, 0, base, Y(15.6), { top: false });
  M.quad(roofK, P3(F, 0, 0, Y(15.6)), P3(F, W, 0, Y(15.6)), P3(F, W, -D, Y(15.6)), P3(F, 0, -D, Y(15.6)), [0, 1, 0]);
  M.box(cream, F, 0, W, -0.38, 0.06, Y(15.6), Y(16.5)); M.box(cream, F, 0, W, -D, -D + 0.35, Y(15.6), Y(16.4)); M.box(cream, F, 0, 0.35, -D, 0, Y(15.6), Y(16.4)); M.box(cream, F, W - 0.35, W, -D, 0, Y(15.6), Y(16.4));
  M.box(shade, F, -0.08, W + 0.08, -D - 0.08, 0.06, base, Y(0.9));
  M.box(mar, F, -0.1, W + 0.1, -0.05, 0.1, base, Y(0.95), { top: true });
  const hp = W / 2, cp = 0.5, ep = 0.95, bays = [];
  for (const [a, c] of [[ep, hp - cp], [hp + cp, W - ep]]) for (let k = 0; k < 3; k++) bays.push([a + (c - a) * (k + 0.5) / 3, (c - a) / 3]);
  // piers: banded rustication, corbelled maroon caps
  for (const [a, c] of [[0, ep], [hp - cp, hp + cp], [W - ep, W]]) {
    M.box(cream, F, a, c, 0, 0.14, Y(0.95), Y(15.2), { top: false });
    for (let y = 1.4; y < 15; y += 0.85) qd(shade, a + 0.03, c - 0.03, y, y + 0.1, 0.145);
    for (const yc of YF.slice(0, 3)) M.box(mar, F, a + 0.1, c - 0.1, 0, 0.3, Y(yc - 0.45), Y(yc), { top: false });
  }
  for (const yc of YF.slice(0, 3)) M.box(cream, F, -0.1, W + 0.1, -0.1, 0.26, Y(yc), Y(yc + 0.3));
  M.box(cream, F, -0.1, W + 0.1, -0.1, 0.4, Y(15.2), Y(15.7)); for (const [c] of bays) M.box(mar, F, c - 0.14, c + 0.14, 0, 0.2, Y(14.72), Y(15.2), { top: false });
  bays.forEach(([c, p], i) => {
    const mid = i % 3 === 1, ww = Math.min(1.4, p * 0.58), at = (y) => P3(F, c, 0.02, Y(y));
    // ground: arched shopfront opening (glazed fanlight over a dark shopfront)
    M.arch(shade, P3(F, c, 0.02, Y(0.9)), F.u, F.v, p * 0.82, 3.55, 'round', 0.02); M.arch(gl, P3(F, c, 0.02, Y(1.0)), F.u, F.v, p * 0.72, 3.3, 'round', 0.07); M.arch(dk, P3(F, c, 0.02, Y(1.0)), F.u, F.v, p * 0.72, 2.2, 'flat', 0.1);
    // floors 1-2 arched, floor 3 rectangular
    for (const [yb, h, kind] of [[YF[0] + 0.85, 2.6, 'round'], [YF[1] + 0.8, 2.4, 'round'], [YF[2] + 0.75, 1.9, 'flat']]) { M.arch(cream, at(yb - 0.12), F.u, F.v, ww + 0.34, h + 0.26, kind, 0.015); M.arch(gl, at(yb), F.u, F.v, ww, h, kind, 0.06); }
    if (mid) {   // floor-1 pediment: sits on the ground string course just under the window sills, shaded tympanum and base slab so it reads
      triPed(M, cream, F, c - 1.5, c + 1.5, -0.1, 0.45, Y(YF[0] + 0.3), 0.5);
      M.box(pedS, F, c - 1.6, c + 1.6, -0.1, 0.5, Y(YF[0] + 0.3), Y(YF[0] + 0.4));
      M.tri(pedS, P3(F, c - 1.0, 0.47, Y(YF[0] + 0.4)), P3(F, c + 1.0, 0.47, Y(YF[0] + 0.4)), P3(F, c, 0.47, Y(YF[0] + 0.7)), nvF);
    }
  });
  for (const hc of [bays[1][0], bays[4][0]]) triPed(M, cream, F, hc - 1.8, hc + 1.8, -0.38, 0.06, Y(16.5), 1.3);
  // NW side (free), NE rear: windows in rows; SE is a party wall (plain)
  const Fw = foF(F.w(0, 0), [-U[0], -U[1]]), Fr = foF(F.w(W, -D), [-F.v[0], -F.v[1]]);
  winRows(M, Fw, [-2.6, -7.2, -11.8, -16.4], [Y(1.2), Y(5.6), Y(9.2), Y(12.6)], 1.2, 2.2, shade, gl);
  winRows(M, Fr, [2.0, 5.6, 9.2, 12.8, 16.2], [Y(1.2), Y(5.6), Y(9.2), Y(12.6)], 1.2, 2.2, shade, gl);
  return { key: 'spencers_building', name: 'Spencers Building (43-51 Edward St)', ids, M };
}

// ---- Metro Arts (1890, 109-117 Edward St; five storeys, five bays, pilasters, dentil cornice). [S] Commons metroarts (frontal low-angle from Edward St looking NE): A-B-A-B-A bays (A narrow, two
// windows per storey; B wide, three), bandless pilaster strips, triangular pediments over the A-bay ground entries and over the A-bay windows of the second upper floor, a heavy dark-brown dentil cornice
// under a flat parapet. [I] bay widths 4.0 / 5.7 from the 23.4 m front, storeys 4.5 + 4 x 3.9, total 21.2 m (the map's 25.2 m is a 6-level guess). Front = ring edge 0 (outward 229, Edward St);
// the SE side is a party wall with Youngs Building, the rest plain buff render with regular windows.
function metroArts(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const cream = KEYS.render('#cdb98a'), cream2 = KEYS.render('#f1e6c4'), brown = KEYS.render('#6f4a3a'), gl = KEYS.glass, dk = KEYS.dark, roofK = KEYS.slate('#8f969a');
  for (const b of byId.get(49748194) || []) {
    ids.add(b.id);
    const R = b.ring; if (R.length !== 8) continue;
    const U = norm2([R[1][0] - R[0][0], R[1][1] - R[0][1]]), F = frame(R[0], U), W = Math.hypot(R[1][0] - R[0][0], R[1][1] - R[0][1]), H = 21.2;
    const y0 = G(...F.w(W / 2, 0.8)) + 0.3, Y = (h) => y0 + h, base = Math.min(...R.map((q) => G(q[0], q[1]))) - 0.6, nvF = [F.v[0], 0, F.v[1]];
    const qd = (key, u0, u1, ya, yb, v) => M.quad(key, P3(F, u0, v, Y(ya)), P3(F, u1, v, Y(ya)), P3(F, u1, v, Y(yb)), P3(F, u0, v, Y(yb)), nvF);
    M.wallRing(cream, R, (x, z) => G(x, z) - 0.6, Y(H)); M.cap(roofK, R, Y(H));
    windows(M, R, { y0: Y(4.5), fh: 3.9, storeys: 4, glass: gl, surround: cream2, kind: 'flat', w: 1.1, h: 2.0, sill: 0.8, bay: 3.2, minEdge: 3, skip: (e) => e.a === R[0] || e.a === R[1] || e.a === R[2] || e.a === R[7] });
    // front: ground band, bays, pilasters, cornice
    const widths = [4.0, 5.7, 4.0, 5.7, 4.0], bay = []; let u = 0; for (let i = 0; i < 5; i++) { bay.push([u + widths[i] / 2, widths[i], i % 2 === 0]); u += widths[i]; }
    M.box(brown, F, -0.05, W + 0.05, -0.05, 0.3, Y(4.3), Y(4.6)); M.box(cream2, F, -0.05, W + 0.05, 0, 0.1, base, Y(0.6));
    for (const [c, w, isA] of bay) {
      if (isA) {
        // entry recess (dark) with a lit door panel, pediment hood
        M.arch(brown, P3(F, c, 0, Y(0.55)), F.u, F.v, 2.3, 3.45, 'flat', 0.03); M.arch(dk, P3(F, c, 0, Y(0.6)), F.u, F.v, 1.9, 3.3, 'flat', 0.07); M.arch(gl, P3(F, c, 0, Y(0.65)), F.u, F.v, 1.0, 2.5, 'flat', 0.1);
        triPed(M, brown, F, c - 1.3, c + 1.3, -0.1, 0.35, Y(3.95), 0.62);
      } else for (const s of [-1.75, 0, 1.75]) { M.arch(brown, P3(F, c + s, 0, Y(0.85)), F.u, F.v, 1.35, 2.7, 'flat', 0.025); M.arch(gl, P3(F, c + s, 0, Y(0.95)), F.u, F.v, 1.1, 2.5, 'flat', 0.06); }
      const wins = isA ? [-0.95, 0.95] : [-1.75, 0, 1.75], ww = isA ? 1.1 : 1.05;
      for (let f = 0; f < 4; f++) {
        const yb = Y(4.5 + f * 3.9 + 0.9);
        for (const s of wins) { M.arch(brown, P3(F, c + s, 0, yb - 0.1), F.u, F.v, ww + 0.28, 2.3, 'flat', 0.025); M.arch(gl, P3(F, c + s, 0, yb), F.u, F.v, ww, 2.1, 'flat', 0.06); glBars(M, brown, P3(F, c + s, 0, yb), F.u, F.v, ww, 2.1, 1, 2, 0.085, 0.05); }
      }
      if (isA) triPed(M, brown, F, c - 1.3, c + 1.3, -0.1, 0.35, Y(11.65), 0.7);
      if (isA) M.box(cream2, F, c - 1.45, c + 1.45, -0.1, 0.35, Y(H), Y(H + 0.55));
      for (const s of isA ? [0] : [-0.875, 0.875]) { M.box(cream2, F, c + s - 0.2, c + s + 0.2, 0, 0.3, Y(4.6), Y(19.5), { top: false }); for (let f = 1; f <= 3; f++) M.box(brown, F, c + s - 0.25, c + s + 0.25, 0, 0.35, Y(4.5 + f * 3.9 - 0.29), Y(4.5 + f * 3.9 - 0.14), { top: false }); }
    }
    for (const bu of [0, 4.0, 9.7, 13.7, 19.4, W]) { const a = Math.max(0, bu - 0.35), c2 = Math.min(W, bu + 0.35); M.box(cream2, F, a, c2, 0, 0.4, Y(4.6), Y(19.7), { top: false }); for (let f = 1; f <= 3; f++) M.box(brown, F, a - 0.03, c2 + 0.03, 0, 0.45, Y(4.5 + f * 3.9 - 0.29), Y(4.5 + f * 3.9 - 0.14), { top: false }); }
    // projecting string courses at the floor lines, each with a dark drip strip under it
    for (let f = 1; f <= 3; f++) { M.box(cream2, F, -0.05, W + 0.05, -0.1, 0.32, Y(4.5 + f * 3.9), Y(4.8 + f * 3.9)); M.box(brown, F, -0.05, W + 0.05, 0, 0.2, Y(4.5 + f * 3.9 - 0.14), Y(4.5 + f * 3.9), { top: false }); }
    // heavy brown dentil cornice and flat parapet
    M.box(brown, F, -0.1, W + 0.1, -0.1, 0.62, Y(19.9), Y(20.4)); M.box(brown, F, -0.1, W + 0.1, -0.1, 0.4, Y(20.4), Y(H));
    for (let k = 0; k < Math.floor(W / 0.5); k++) M.box(brown, F, 0.12 + k * 0.5, 0.12 + k * 0.5 + 0.26, 0, 0.32, Y(19.5), Y(19.9), { top: false });
  }
  return { key: 'metro_arts', name: 'Metro Arts (109-117 Edward St)', ids, M };
}

// ---- The Port Office (Stanley 1879-80, built by John Petrie; 39 Edward St; two storeys, three gabled bays joined by two-level verandahs). [S] QHR/Wikipedia + Commons portoffice_2019 / po_2010 / po_1889:
// the central bay (9.7 m wide) has a four-column porch with rusticated end piers, "THE PORT OFFICE" in the frieze, three dark arched openings behind (central door), steps, a pale balustraded balcony
// and a tall pedimented gable with an oculus and three round-headed windows; the two wing bays (7 m, project 1.4 m) are gabled with oculi; slim round ground-floor columns, round-arch infill and dark open loggias
// (ground and upper, cast-iron balustrade) join them; the NW end wall has arched louvred windows on both floors under a hipped roof with big chimneys. Frame: O = ring corner 0, u along Edward St at bearing 140
// (NW to SE), +v outward (SW, Edward St); the front faces outward 230 [S+M: the photos show the porch with Stamford Plaza behind, camera facing NE]. Heights [I] from the 4.2 m columns in portoffice_2019:
// colonnade 4.9, eave 8.5, wing gable apex 10.2, central apex 11.2, chimneys ~12. Footprint is the map ring with the porch/verandah projections (which are not in OSM) added in front.
function portOffice(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const rend = KEYS.render('#e4c390'), shade = KEYS.render('#c9a46a'), colK = KEYS.render('#dcb982'), colP = KEYS.render('#f4e8c8'), backK = KEYS.render('#b78a52'), barge = KEYS.timber('#6b2b2b'), soffG = KEYS.timber('#7fae8a'), iron = KEYS.iron('#3d6b4f'), roofK = KEYS.iron('#7e8c7c');
  const dk = KEYS.dark, gl = KEYS.glass, ceil = KEYS.timber('#2a2018'), louv = KEYS.timber('#44503c'), brickK = KEYS.brick('#9a5640'), lett = KEYS.iron('#5a3a2a'), pale = KEYS.render('#eadcb8');
  for (const b of byId.get(48850870) || []) {
    ids.add(b.id);
    const R = b.ring; if (R.length !== 26) continue;
    const ub = 140 * Math.PI / 180, U = [Math.sin(ub), -Math.cos(ub)], F = frame(R[0], U), W = 57.3;
    const y0 = G(...F.w(29, 2.5)) + 0.4, Y = (h) => y0 + h, base = Math.min(...R.map((q) => G(q[0], q[1]))) - 0.6, YE = 8.5;
    const uv = [[0, -0.3], [2.9, -0.3], [2.9, 1.4], [9.8, 1.4], [9.8, -0.55], [48.1, -0.55], [48.1, 1.15], [55.2, 1.15], [55.2, -0.3], [57.3, -0.3], [57.3, -12.1], [48.5, -12.1], [48.5, -14.4], [33.9, -14.3], [33.9, -12.6], [24.6, -12.5], [24.6, -13.9], [8.5, -13.8], [8.5, -11.2], [2.4, -11.2], [2.4, -9.9], [0, -9.9]];
    const Rm = uv.map(([u, v]) => F.w(u, v));
    M.wallRing(rend, Rm, (x, z) => G(x, z) - 0.6, Y(YE));
    M.box(shade, F, -0.1, W + 0.1, -0.7, 0.0, base, Y(0.5), { top: false });   // low plinth (on the recessed run)
    // ---- hipped main roof and the two small rear hips, solid from below; ridge cresting; chimneys
    hipSolid(M, roofK, soffG, F, 0, W, -11.6, -0.55, Y(YE), Y(10.3), 0.5);
    hipSolid(M, roofK, soffG, F, 8.5, 24.6, -13.9, -9.0, Y(YE), Y(9.6), 0.35); hipSolid(M, roofK, soffG, F, 33.9, 48.5, -14.4, -9.0, Y(YE), Y(9.6), 0.35);
    M.box(iron, F, 5.5, 51.8, -6.15, -6.05, Y(10.3), Y(10.85), { top: false });
    for (const [cu, cv, cw, cd] of [[13.5, -7.5, 1.0, 0.8], [29.0, -8.6, 1.1, 0.8], [43.5, -7.2, 1.0, 0.8], [3.2, -5.0, 1.0, 1.4], [54.0, -6.0, 1.0, 1.4]]) {
      M.box(brickK, F, cu - cw / 2, cu + cw / 2, cv - cd / 2, cv + cd / 2, Y(8.6), Y(11.6), { top: false }); M.box(colK, F, cu - cw / 2 - 0.1, cu + cw / 2 + 0.1, cv - cd / 2 - 0.1, cv + cd / 2 + 0.1, Y(11.6), Y(12.0), { bottom: true });
      M.box(colK, F, cu - cw / 2 - 0.05, cu + cw / 2 + 0.05, cv - cd / 2 - 0.05, cv + cd / 2 + 0.05, Y(10.2), Y(10.35), { top: false });
    }
    // ---- gabled bays: ridge runs along v. Fg: u' = v (outward), v' = -u
    const Fg = frame(F.w(0, 0), F.v), nOut = [F.v[0], 0, F.v[1]];
    const gable = (ua, ub2, vf, yr, ov) => {
      const tris = gabSolid(M, roofK, soffG, barge, Fg, -6.5, vf, -ub2, -ua, Y(YE), Y(yr), ov);
      M.tri(rend, ...tris[1], nOut);
    };
    gable(2.9, 9.8, 1.4, 10.2, 0.4); gable(48.1, 55.2, 1.15, 10.2, 0.4); gable(24.2, 33.9, -0.55, 11.2, 0.4);
    // ---- wing bays: stringcourse, round-arched windows both floors, oculus, keyed corner pilasters
    for (const [ua, ub2, vf] of [[2.9, 9.8, 1.4], [48.1, 55.2, 1.15]]) {
      const uc = (ua + ub2) / 2;
      for (const uu of [ua, ub2 - 0.4]) M.box(colK, F, uu, uu + 0.4, vf - 0.4, vf + 0.1, base, Y(YE), { top: false });
      M.box(colK, F, ua - 0.05, ub2 + 0.05, vf - 0.3, vf + 0.14, Y(4.6), Y(4.9));
      for (const s of [-1.55, 1.55]) {
        M.arch(colK, P3(F, uc + s, vf, Y(0.55)), F.u, F.v, 1.7, 3.6, 'round', 0.02); M.arch(dk, P3(F, uc + s, vf, Y(0.6)), F.u, F.v, 1.35, 3.3, 'round', 0.06); M.arch(gl, P3(F, uc + s, vf, Y(0.9)), F.u, F.v, 1.0, 2.9, 'round', 0.09);
        M.arch(colK, P3(F, uc + s, vf, Y(5.35)), F.u, F.v, 1.5, 2.85, 'round', 0.02); M.arch(gl, P3(F, uc + s, vf, Y(5.45)), F.u, F.v, 1.15, 2.5, 'round', 0.06);
      }
      disc(M, colK, P3(F, uc, vf, Y(9.35)), F.u, F.v, 0.55, 0.02, 12); disc(M, dk, P3(F, uc, vf, Y(9.35)), F.u, F.v, 0.4, 0.05, 12);
    }
    // ---- central bay: rusticated end piers, four round columns, entablature + THE PORT OFFICE, dark arched openings and ceiling, steps, balcony, three windows, oculus
    const uC = 29.05;
    M.box(colK, F, 24.2, 33.9, -0.55, 2.0, base, Y(0.2));
    for (const [a, c] of [[24.2, 25.15], [32.95, 33.9]]) { M.box(colP, F, a, c, -0.55, 2.0, Y(0.2), Y(4.0), { top: false }); for (let k = 0; k < 5; k++) M.box(shade, F, a - 0.02, c + 0.02, -0.55, 2.02, Y(0.7 + k * 0.7), Y(0.8 + k * 0.7), { top: false }); }
    for (const cu of [25.5, 27.8, 30.3, 32.7]) {
      const [cx, cz] = F.w(cu, 1.7);
      M.cylinder(colP, cx, cz, 0.4, 0.38, Y(0.2), Y(0.55), 10, false); M.cylinder(colP, cx, cz, 0.3, 0.29, Y(0.55), Y(3.7), 12, false); M.cylinder(colP, cx, cz, 0.38, 0.4, Y(3.7), Y(4.0), 10, false);
    }
    for (const [d, y] of [[0.0, -0.2], [0.6, -0.4]]) M.box(colK, F, 25.6, 32.5, 2.0 + d, 2.6 + d, base, Y(y));
    M.quad(ceil, P3(F, 25.15, -0.55, Y(3.98)), P3(F, 32.95, -0.55, Y(3.98)), P3(F, 32.95, 2.0, Y(3.98)), P3(F, 25.15, 2.0, Y(3.98)), [0, -1, 0]);
    // darker ochre back wall of the porch (just proud of the wall plane) so the pale columns stand clear of it; big dark openings
    M.quad(backK, P3(F, 25.15, -0.53, Y(0.2)), P3(F, 32.95, -0.53, Y(0.2)), P3(F, 32.95, -0.53, Y(3.98)), P3(F, 25.15, -0.53, Y(3.98)), nOut);
    for (const [s, w, h] of [[0, 2.6, 3.5], [-2.7, 1.8, 3.3], [2.7, 1.8, 3.3]]) {
      M.arch(shade, P3(F, uC + s, -0.55, Y(0.2)), F.u, F.v, w + 0.3, h + 0.2, 'round', 0.04); M.arch(dk, P3(F, uC + s, -0.55, Y(0.2)), F.u, F.v, w, h, 'round', 0.06);
      if (s !== 0) M.arch(gl, P3(F, uC + s, -0.55, Y(0.6)), F.u, F.v, w - 1.1, h - 0.9, 'round', 0.09); else M.arch(gl, P3(F, uC, -0.55, Y(0.9)), F.u, F.v, 1.1, 2.0, 'round', 0.09);
    }
    M.box(colP, F, 24.2, 33.9, -0.55, 2.05, Y(4.0), Y(4.9)); letters(M, lett, F, uC, 2.06, Y(4.28), 'THE PORT OFFICE', 0.085, 0.085, 0.1);
    M.box(colK, F, 23.95, 34.15, -0.55, 2.25, Y(4.9), Y(5.2), { bottom: true });
    balus(M, pale, F, 24.3, 33.8, 2.05, Y(5.2), 1.0, 0.28, 0.07); M.box(pale, F, 24.2, 24.4, -0.55, 2.2, Y(5.2), Y(6.0)); M.box(pale, F, 33.7, 33.9, -0.55, 2.2, Y(5.2), Y(6.0));
    M.box(colK, F, 24.3, 33.8, -0.7, -0.43, Y(5.55), Y(5.8));
    for (const s of [-2.9, 0, 2.9]) { M.arch(colK, P3(F, uC + s, -0.55, Y(5.8)), F.u, F.v, 1.6, 2.7, 'round', 0.02); M.arch(gl, P3(F, uC + s, -0.55, Y(5.9)), F.u, F.v, 1.15, 2.3, 'round', 0.07); }
    disc(M, colK, P3(F, uC, -0.55, Y(9.9)), F.u, F.v, 0.7, 0.02, 12); disc(M, dk, P3(F, uC, -0.55, Y(9.9)), F.u, F.v, 0.5, 0.05, 12);
    // ---- two-level verandahs (u 9.8-24.2 and 33.9-48.1): ground columns on plinths with round-arch infill over a dark loggia, deck, thin upper posts, iron balustrade, low roof
    for (const [a, c] of [[9.8, 24.2], [33.9, 48.1]]) {
      const n = Math.round((c - a) / 2.8), p = (c - a) / n;
      M.box(shade, F, a, c, -0.55, 1.4, Y(4.6), Y(4.9));
      M.quad(ceil, P3(F, a, -0.55, Y(4.58)), P3(F, c, -0.55, Y(4.58)), P3(F, c, 1.4, Y(4.58)), P3(F, a, 1.4, Y(4.58)), [0, -1, 0]);
      M.box(shade, F, a, c, 0.9, 1.5, Y(4.15), Y(4.6));   // flat architrave carried on slim columns (no front arches: po_1889 / portoffice_2019)
      for (let k = 0; k < n; k++) {
        const ua = a + k * p, ub2 = ua + p, cc = (ua + ub2) / 2;
        M.arch(shade, P3(F, cc, -0.55, Y(0.3)), F.u, F.v, 2.4, 3.8, 'round', 0.02); M.arch(dk, P3(F, cc, -0.55, Y(0.3)), F.u, F.v, 2.0, 3.6, 'round', 0.05);
        if (k % 2 === 0) M.arch(gl, P3(F, cc, -0.55, Y(0.7)), F.u, F.v, 1.2, 2.6, 'round', 0.08);
        M.arch(shade, P3(F, cc, -0.55, Y(5.35)), F.u, F.v, 2.3, 3.0, 'round', 0.02); M.arch(dk, P3(F, cc, -0.55, Y(5.35)), F.u, F.v, 1.9, 2.8, 'round', 0.05);
        if (k % 2 === 1) M.arch(gl, P3(F, cc, -0.55, Y(5.7)), F.u, F.v, 1.1, 2.0, 'round', 0.08);
      }
      for (let k = 1; k < n; k++) {
        const uu = a + k * p, [cx, cz] = F.w(uu, 1.2);
        M.box(shade, F, uu - 0.3, uu + 0.3, 0.9, 1.5, Y(0.0), Y(0.6)); M.cylinder(colP, cx, cz, 0.19, 0.18, Y(0.6), Y(4.0), 10, false); M.box(colP, F, uu - 0.26, uu + 0.26, 0.94, 1.46, Y(4.0), Y(4.15));
        M.box(iron, F, uu - 0.045, uu + 0.045, 1.255, 1.345, Y(4.9), Y(8.15), { top: false });
      }
      for (const uu of [a, c]) M.box(iron, F, uu - 0.045 - (uu === c ? 0.1 : -0.1), uu + 0.045 - (uu === c ? 0.1 : -0.1), 1.255, 1.345, Y(4.9), Y(8.15), { top: false });
      balus(M, iron, F, a + 0.15, c - 0.15, 1.3, Y(4.9), 0.95, 0.2, 0.03);
      const sl = 0.35 / 2.1, nTop = [F.v[0] * sl, 1, F.v[1] * sl], nBot = [-nTop[0], -1, -nTop[2]];
      M.quad(roofK, P3(F, a, 1.6, Y(8.15)), P3(F, c, 1.6, Y(8.15)), P3(F, c, -0.55, Y(8.5)), P3(F, a, -0.55, Y(8.5)), nTop);
      M.quad(ceil, P3(F, a, 1.6, Y(8.07)), P3(F, c, 1.6, Y(8.07)), P3(F, c, -0.55, Y(8.42)), P3(F, a, -0.55, Y(8.42)), nBot);
      M.box(barge, F, a, c, 1.55, 1.62, Y(8.0), Y(8.2), { top: false });
    }
    // ---- NW end wall (outward 320): arched louvred windows on both floors; SE end and rear: plain windows
    const Fw = foF(F.w(0, 0), [-U[0], -U[1]]), Fs = foF(F.w(W, 0), U);
    winRows(M, Fw, [-1.8, -4.3, -6.8, -9.1], [Y(0.9), Y(5.3)], 1.1, 2.9, colK, louv, 'round');
    winRows(M, Fs, [2.6, 5.8, 9.0], [Y(0.9), Y(5.3)], 1.1, 2.7, colK, gl, 'round');
    windows(M, Rm, { y0: Y(0), fh: 4.6, storeys: 2, glass: gl, surround: colK, kind: 'round', w: 1.1, h: 2.4, sill: 1.0, bay: 3.6, minEdge: 2.5, skip: (e) => e.n[0] * F.v[0] + e.n[1] * F.v[1] > -0.9 });
  }
  return { key: 'port_office', name: 'The Port Office (39 Edward St)', ids, M };
}

// ---- L56 helpers ----------------------------------------------------------------------------------------------------
const dirB = (deg) => [Math.sin(deg * Math.PI / 180), -Math.cos(deg * Math.PI / 180)];   // compass bearing (clockwise from -Z) -> [x, z]
// the four sides of a rectangle F.u 0..W x F.v 0..D as frames Fo whose v points OUTWARD and whose u (the run s) goes round the plan:
// 0: v=0 (s from u=W to 0), 1: u=W (s from v=D to 0), 2: v=D (s from u=0 to W), 3: u=0 (s from v=0 to D)
const rectSides = (F, W, D) => [
  { Fo: foF(F.w(W, 0), [-F.v[0], -F.v[1]]), len: W }, { Fo: foF(F.w(W, D), F.u), len: D },
  { Fo: foF(F.w(0, D), F.v), len: W }, { Fo: foF(F.w(0, 0), [-F.u[0], -F.u[1]]), len: D },
];
const nOf = (Fo) => [Fo.v[0], 0, Fo.v[1]];
// a flat panel on side Fo (s0..s1, y0..y1) at offset d
const panel = (M, key, Fo, s0, s1, d, y0, y1, flip = false) => M.quad(key, P3(Fo, s0, d, y0), P3(Fo, s1, d, y0), P3(Fo, s1, d, y1), P3(Fo, s0, d, y1), flip ? [-Fo.v[0], 0, -Fo.v[1]] : nOf(Fo));
// a window: a stone surround and the glass, w wide and h to the apex, sill base y
const win = (M, Fo, s, d, y, w, h, kind, gl, sur, off = 0.06) => {
  if (sur) M.arch(sur, P3(Fo, s, d, y - 0.1), Fo.u, Fo.v, w + 0.36, h + 0.26, kind, off - 0.035);
  M.arch(gl, P3(Fo, s, d, y), Fo.u, Fo.v, w, h, kind, off);
};
// a free column: base block, 12-gon shaft, capital block
function column(M, key, cap, Fo, s, d, y0, y1, r, capH = 0.5) {
  const q = Fo.w(s, d), Fc = frame(q, Fo.u);
  M.box(cap, Fc, -r * 1.35, r * 1.35, -r * 1.35, r * 1.35, y0, y0 + 0.3);
  M.cylinder(key, q[0], q[1], r, r * 0.88, y0 + 0.3, y1 - capH, 12, false);
  M.box(cap, Fc, -r * 1.45, r * 1.45, -r * 1.45, r * 1.45, y1 - capH, y1);
}
// a raking cornice (sloping bar) on a pediment frame Fg (u along, v outward): from (ua, ya) to (ub, yb), thickness th, depth d0..d1
function rake(M, key, Fg, ua, ya, ub, yb, th, d0, d1) {
  const P = (u, y, d) => P3(Fg, u, d, y);
  M.quad(key, P(ua, ya - th, d1), P(ub, yb - th, d1), P(ub, yb, d1), P(ua, ya, d1), nOf(Fg));
  M.quad(key, P(ua, ya, d0), P(ub, yb, d0), P(ub, yb, d1), P(ua, ya, d1), [0, 1, 0]);
  M.quad(key, P(ua, ya - th, d0), P(ub, yb - th, d0), P(ub, yb - th, d1), P(ua, ya - th, d1), [0, -1, 0]);
  M.quad(key, P(ua, ya - th, d0), P(ub, yb - th, d0), P(ub, yb, d0), P(ua, ya, d0), [-Fg.v[0], 0, -Fg.v[1]]);
}
// both-sided roofs: add a reversed copy of every triangle of the key
function twoSided(M, key) {
  const rb = M.out.get(key); if (!rb) return;
  const np = rb.pos.length;
  for (let i = 0; i < np; i += 9) { const a = rb.pos.slice(i, i + 9), na = rb.nor.slice(i, i + 9); rb.pos.push(a[0], a[1], a[2], a[6], a[7], a[8], a[3], a[4], a[5]); rb.nor.push(-na[0], -na[1], -na[2], -na[6], -na[7], -na[8], -na[3], -na[4], -na[5]); }
}
const minG = (G, F, W, D) => { let m = 1e9; for (const u of [0, W / 2, W]) for (const v of [0, D / 2, D]) { const q = F.w(u, v); m = Math.min(m, G(q[0], q[1])); } return m; };

// ---- Brisbane City Hall, the hall body (Hall & Prentice 1920-30, QHR 600065). [S] Wikipedia/QHR + Commons ch1 / ch2019 / ch_adel: Helidon freestone over a granite base; the King George
// Square front (NE, bearing 49 outward) has an eight-column Corinthian portico (columns ~13.5 m) under a pediment holding Daphne Mayo's tympanum, a flat bronze awning over three doorways, and
// wings with a rusticated round-arched ground storey and a giant fluted Ionic colonnade over tall windows; the same colonnade runs along the middle of the Adelaide St (SE) and Ann St (NW) sides
// (Ann mirrored [I]); the Albert St (SW) rear is plain [I]. Frame: O = (248.4, 548.3), u bearing 139 (along the front toward Adelaide St), v into the hall. [M] ring 82 x 80 m.
function hallBody(M, b, L, k) {
  const F = frame([248.4, 548.3], dirB(139)), W = 82.2, D = 80.3, Yd = b.y0, R = b.top, G = (x, z) => L.terrainY(x, z), base = minG(G, F, W, D) - 0.6;
  M.box(k.gran, F, -0.25, W + 0.25, -0.25, D + 0.25, base, Yd + 1.2);
  M.box(k.sand, F, 0, W, 0, D, Yd + 1.2, R);
  const S = rectSides(F, W, D), PORT = [29.5, 52.3];
  S.forEach((sd, i) => {
    const { Fo, len } = sd, front = i === 0, flank = i === 1 || i === 3;
    const cols = front ? [[1.4, 28.0], [54.2, 80.8]] : flank ? [[20.1, 60.2]] : [];
    const free = front ? [[0, PORT[0]], [PORT[1], len]] : [[0, len]];
    // rusticated ground storey: shallow bands and round-arched windows
    for (const [a, c] of free) {
      for (let j = 0; j < 5; j++) { const y = Yd + 1.5 + j * 0.95; panel(M, k.rust, Fo, a, c, 0.02, y, y + 0.1); }
      const n = Math.max(1, Math.floor((c - a) / 4.3)), p = (c - a) / n;
      for (let q = 0; q < n; q++) win(M, Fo, a + (q + 0.5) * p, 0, Yd + 1.7, 1.9, 3.6, 'round', k.gl, k.dress, 0.07);
    }
    M.box(k.dress, Fo, -0.1, len + 0.1, 0, 0.3, Yd + 6.1, Yd + 6.5);   // string course under the upper order
    // upper storey: colonnade ranges and plain windowed ranges
    const plain = []; let cur = 0;
    for (const [c0, c1] of cols) { if (c0 - 0.7 > cur) plain.push([cur, c0 - 0.7]); cur = c1 + 0.7; }
    if (len > cur) plain.push([cur, len]);
    for (const [a, c] of plain) {
      if (front && a > 20 && a < 60) continue;
      const lo = front && a === 0 ? 1.0 : a, hi = c; if (hi - lo < 2.5) continue;
      const n = Math.max(1, Math.floor((hi - lo) / 4.3)), p = (hi - lo) / n;
      for (let q = 0; q < n; q++) win(M, Fo, lo + (q + 0.5) * p, 0, Yd + 7.3, 2.0, 4.8, 'flat', k.gl, k.dress, 0.06);
    }
    for (const [c0, c1] of cols) {
      const nc = Math.round((c1 - c0) / 4.5) + 1, pc = (c1 - c0) / (nc - 1);
      for (let q = 0; q < nc; q++) column(M, k.col, k.dress, Fo, c0 + q * pc, 1.1, Yd + 6.5, Yd + 13.9, 0.5, 0.6);
      for (let q = 0; q < nc - 1; q++) win(M, Fo, c0 + (q + 0.5) * pc, 0, Yd + 7.3, 2.3, 4.8, 'flat', k.gl, k.dress, 0.06);
      M.box(k.dress, Fo, c0 - 0.7, c1 + 0.7, 0, 1.6, Yd + 13.9, Yd + 15.6);   // entablature over the order
      M.box(k.dress, Fo, c0 - 0.8, c1 + 0.8, 0, 1.95, Yd + 15.6, Yd + 16.4);
      M.box(k.dress, Fo, c0 - 0.7, c1 + 0.7, 0, 1.6, Yd + 6.1, Yd + 6.5);
    }
    M.box(k.dress, Fo, -0.3, len + 0.3, 0, 0.75, R - 1.6, R - 0.8);   // main cornice
    M.box(k.sand, Fo, -0.1, len + 0.1, -0.45, 0.12, R, R + 0.9);   // solid parapet
    M.box(k.dress, Fo, -0.3, len + 0.3, -0.5, 0.35, R + 0.9, R + 1.05);
  });
  // the King George Square portico: steps, eight fluted Corinthian columns paired with corner piers, a dark back wall with three bronze-framed doors under a flat awning, entablature, pediment
  const uc = 41.3, Fg = foF(F.w(uc, 0), [-F.v[0], -F.v[1]]);   // Fg: v outward (NE), u = -F.u
  for (let s = 0; s < 3; s++) M.box(k.gran, Fg, -11.4 + s * 0.5, 11.4 - s * 0.5, -0.2, 3.8 - s * 0.6, base, Yd + 0.3 + s * 0.3);
  const yb = Yd + 0.9, yc = Yd + 14.7, dc = 1.9;
  panel(M, k.dkb, Fg, -10.6, 10.6, 0.04, yb, yc);   // dark back wall
  M.quad(k.dkb, P3(Fg, -10.6, 0, yc - 0.02), P3(Fg, 10.6, 0, yc - 0.02), P3(Fg, 10.6, 2.8, yc - 0.02), P3(Fg, -10.6, 2.8, yc - 0.02), [0, -1, 0]);   // soffit
  for (const sx of [-1, 1]) {
    M.box(k.dress, Fg, sx > 0 ? 10.0 : -11.4, sx > 0 ? 11.4 : -10.0, 0, 2.9, yb, yc);
    for (let q = 0; q < 4; q++) column(M, k.col, k.dress, Fg, sx * (1.3 + q * 2.55), dc, yb, yc, 0.58, 1.0);
  }
  for (const sx of [-6.4, 0, 6.4]) {
    M.arch(k.bronze, P3(Fg, sx, 0.05, yb + 0.05), Fg.u, Fg.v, 3.0, 3.9, 'flat', 0.05); M.arch(k.dkg, P3(Fg, sx, 0.05, yb + 0.1), Fg.u, Fg.v, 2.5, 3.7, 'flat', 0.1);
    M.arch(k.bronze, P3(Fg, sx, 0.05, yb + 7.3), Fg.u, Fg.v, 2.5, 5.6, 'flat', 0.05); M.arch(k.gl, P3(Fg, sx, 0.05, yb + 7.4), Fg.u, Fg.v, 2.1, 5.3, 'flat', 0.1);
  }
  // the bronze awning (ch1 photo): a flat dark slab projecting over the doors low in the recess (clear of the string course and entablature), with a deeper front fascia and a thin pale soffit line
  M.box(k.awn, Fg, -11.0, 11.0, 0, 2.7, Yd + 5.0, Yd + 5.3); M.box(k.awn, Fg, -11.1, 11.1, 2.55, 2.8, Yd + 4.6, Yd + 5.3);
  M.box(k.dress, Fg, -11.4, 11.4, 0, 3.15, yc, yc + 1.7);   // entablature (architrave, frieze) with the cornice stepped above
  M.box(k.dress, Fg, -11.7, 11.7, 0, 3.55, yc + 1.2, yc + 1.7);
  const yp = yc + 1.7, rise = 3.7, hw = 11.6;
  triPed(M, k.sand, Fg, -hw, hw, -0.2, 2.9, yp, rise);
  rake(M, k.dress, Fg, -hw - 0.3, yp - 0.05, 0, yp + rise + 0.25, 0.6, 2.4, 3.5); rake(M, k.dress, Fg, hw + 0.3, yp - 0.05, 0, yp + rise + 0.25, 0.6, 2.4, 3.5);
  for (const [u, h] of [[-8.5, 0.9], [-6, 1.5], [-3.4, 1.9], [-1.1, 2.3], [1.1, 2.3], [3.4, 1.9], [6, 1.5], [8.5, 0.9]]) M.box(k.rust, Fg, u - 0.7, u + 0.7, 2.9, 3.15, yp + 0.15, yp + 0.15 + h);   // the sculpted figures of the tympanum
  for (const u of [-hw - 0.2, hw + 0.2]) M.box(k.dress, Fg, u - 0.4, u + 0.4, 2.3, 3.5, yp - 0.05, yp + 0.8);
  M.box(k.dress, Fg, -0.5, 0.5, 2.3, 3.5, yp + rise + 0.2, yp + rise + 1.0);
}

// ---- MacArthur Chambers / former AMP Building, 201 Edward St (F. R. Hall 1931-34, QHR 600147). [S] Wikipedia/QHR + Commons mac_2021: nine storeys and an attic, Helidon freestone on a polished grey
// granite base. The QUEEN St front (NW, the shorter symmetrical one) has a ground-floor Corinthian colonnade and arched openings, flush stone bays above, a three-bay Corinthian colonnade in the top
// two storeys and a raised central parapet; the longer EDWARD St front (SW) has banded rusticated corners, a pilaster portico at the entry, pedimented first-floor windows. Frame: O = (607.5, 538.5),
// u bearing 49 along Queen St (NE), v bearing 139 along Edward St (SE, into the building). [M] ring 28.9 x 38.4 m. Heights [I].
function macarthur(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const sand = KEYS.stone('#cfaa7c'), rust = KEYS.stone('#b08658'), dress = KEYS.stone('#dcc197'), gran = KEYS.granite('#8d8a86'), roofK = KEYS.slate('#7d776c'), dkb = KEYS.brick('#2a211c'), gl = KEYS.glass, dkg = KEYS.dark, bronze = KEYS.iron('#5a4630');
  for (const b of byId.get(140809008) || []) {
    ids.add(b.id);
    const F = frame([607.5, 538.5], dirB(49)), W = 28.9, D = 38.4, Yd = Math.max(G(...F.w(0, 0)), G(...F.w(W, 0))), base = minG(G, F, W, D) - 0.6, RT = Yd + 46;
    M.box(gran, F, -0.2, W + 0.2, -0.2, D + 0.2, base, Yd + 1.2);
    M.box(sand, F, 0, W, 0, D, Yd + 1.2, RT);
    M.box(sand, F, 4, W - 4, 4, D - 4, RT, RT + 3.2);   // attic block (setback)
    const S = rectSides(F, W, D), PB = 3.2;
    S.forEach((sd, i) => {
      const { Fo, len } = sd, street = i === 0 || i === 3, nb = street ? Math.round((len - 2 * PB) / 3.2) : Math.round(len / 3.6), x0 = street ? PB : 0, pitch = (len - 2 * x0) / nb;
      const sc = (q) => x0 + (q + 0.5) * pitch;
      if (street) for (const [a, c] of [[0, PB], [len - PB, len]]) { M.box(rust, Fo, a - (a === 0 ? 0.1 : 0), c + (a === 0 ? 0 : 0.1), 0, 0.3, Yd + 1.2, RT); for (let j = 0; j < 28; j++) M.box(dress, Fo, a, c, 0.3, 0.4, Yd + 1.9 + j * 1.5, Yd + 2.15 + j * 1.5); }
      M.box(dress, Fo, -0.2, len + 0.2, 0, 0.55, Yd + 10.5, Yd + 11.2);   // cornice over the two-storey base
      M.box(dress, Fo, -0.2, len + 0.2, 0, 0.3, Yd + 5.9, Yd + 6.2);
      M.box(dress, Fo, -0.3, len + 0.3, 0, 0.5, Yd + 43.0, Yd + 43.4); M.box(dress, Fo, -0.4, len + 0.4, 0, 0.95, Yd + 43.4, Yd + 44.6);   // heavy dentilled cornice
      M.box(sand, Fo, -0.1, len + 0.1, -0.45, 0.12, RT, RT + 1.0); M.box(dress, Fo, -0.3, len + 0.3, -0.5, 0.35, RT + 1.0, RT + 1.15);
      const qCol = i === 0 ? [2, 4] : null, portal = i === 3 ? [4, 5] : null;   // Queen: three central bays; Edward: the portico
      for (let q = 0; q < nb; q++) {
        const s = sc(q), inCol = qCol && q >= qCol[0] && q <= qCol[1], inPort = portal && q >= portal[0] && q <= portal[1];
        // ground storey
        if (!inCol && !inPort) win(M, Fo, s, 0, Yd + 1.5, 2.2, 4.3, 'round', dkg, dress, 0.07);
        // first floor (street faces: tall windows over a balcony strip; others plain)
        win(M, Fo, s, 0, Yd + 6.9, 1.7, 2.9, 'flat', gl, dress, 0.06);
        if (street) { M.box(dress, Fo, s - 1.2, s + 1.2, 0, 0.35, Yd + 6.5, Yd + 6.9); if (i === 3 && q >= 3 && q <= 6) triPed(M, dress, Fo, s - 1.3, s + 1.3, 0, 0.5, Yd + 10.0, 0.5); }
        // shaft: six floors of paired sash windows
        for (let f = 0; f < 6; f++) { const y = Yd + 11.4 + f * 3.9; win(M, Fo, s, 0, y, 2.2, 2.4, 'flat', dkb, null, 0.04); for (const o of [-0.55, 0.55]) M.arch(gl, P3(Fo, s + o, 0, y + 0.1), Fo.u, Fo.v, 0.85, 2.2, 'flat', 0.08); }
        // crown floors
        for (let f = 0; f < 2; f++) { const y = Yd + 34.7 + f * 4.5; if (i === 0 && inCol) { M.arch(gl, P3(Fo, s, 0.04, y), Fo.u, Fo.v, 2.0, 3.0, 'flat', 0.05); } else win(M, Fo, s, 0, y, 1.9, 2.8, 'flat', gl, dress, 0.06); }
      }
      if (i === 0) {   // Queen St: ground colonnade (projecting porch with a dark soffit), crown colonnade, raised central parapet
        const a = sc(2) - pitch / 2, c = sc(4) + pitch / 2;
        panel(M, dkb, Fo, a, c, 0.04, Yd + 1.2, Yd + 6.0); for (let q = 2; q <= 4; q++) { win(M, Fo, sc(q), 0.04, Yd + 1.5, 2.2, 4.0, 'round', dkg, bronze, 0.07); }
        M.quad(dkb, P3(Fo, a, 0, Yd + 5.95), P3(Fo, c, 0, Yd + 5.95), P3(Fo, c, 1.3, Yd + 5.95), P3(Fo, a, 1.3, Yd + 5.95), [0, -1, 0]);
        for (let q = 0; q < 4; q++) column(M, sand, dress, Fo, a + 0.5 + q * (c - a - 1.0) / 3, 1.05, Yd + 1.2, Yd + 5.95, 0.36, 0.5);
        M.box(dress, Fo, a - 0.2, c + 0.2, 0, 1.45, Yd + 5.95, Yd + 6.5);
        panel(M, dkb, Fo, a, c, 0.03, Yd + 34, Yd + 43);
        M.quad(dkb, P3(Fo, a, 0, Yd + 42.95), P3(Fo, c, 0, Yd + 42.95), P3(Fo, c, 1.3, Yd + 42.95), P3(Fo, a, 1.3, Yd + 42.95), [0, -1, 0]);
        for (let q = 0; q < 4; q++) column(M, sand, dress, Fo, a + 0.5 + q * (c - a - 1.0) / 3, 1.05, Yd + 34.1, Yd + 42.95, 0.34, 0.6);
        M.box(dress, Fo, a - 0.2, c + 0.2, 0, 1.4, Yd + 33.7, Yd + 34.1);
        balus(M, dress, Fo, a, c, 1.3, Yd + 34.1, 0.8, 0.55, 0.06);
        M.box(sand, Fo, a - 0.2, c + 0.2, -0.45, 0.4, RT + 1.15, RT + 3.8); M.box(dress, Fo, a - 0.4, c + 0.4, -0.5, 0.6, RT + 3.8, RT + 4.1);
      }
      if (i === 3) {   // Edward St: the pilaster portico at the entry
        const a = sc(4) - pitch / 2, c = sc(5) + pitch / 2, m = (a + c) / 2;
        panel(M, dkb, Fo, a, c, 0.04, Yd + 1.2, Yd + 5.9);
        M.arch(bronze, P3(Fo, m, 0.05, Yd + 1.3), Fo.u, Fo.v, 3.0, 4.5, 'round', 0.05); M.arch(dkg, P3(Fo, m, 0.05, Yd + 1.4), Fo.u, Fo.v, 2.5, 4.3, 'round', 0.1);
        for (const sx of [a - 0.1, c - 0.7]) M.box(dress, Fo, sx, sx + 0.8, 0, 0.5, Yd + 1.2, Yd + 5.9);
        M.box(dress, Fo, a - 0.3, c + 0.3, 0, 0.75, Yd + 5.9, Yd + 6.5);
        for (let q = 0; q < 3; q++) M.box(gran, Fo, a - 0.5 - q * 0.0, c + 0.5, -0.0, 1.6 - q * 0.5, base, Yd + 0.4 + q * 0.3);
      }
    });
    M.box(gran, F, W / 2 - 5.2, W / 2 + 5.2, -1.4, 0.2, base, Yd + 0.6);   // Queen St entry steps
    M.cap(roofK, [F.w(0, 0), F.w(W, 0), F.w(W, D), F.w(0, D)], RT + 0.01, true);
  }
  return { key: 'macarthur_chambers', name: 'MacArthur Chambers (AMP Building)', ids, M };
}

// ---- People's Palace, 308 Edward St (Colonel Saunders 1910-11, two storeys added 1913, QHR 600096). [S] Wikipedia/QHR + Commons pp_2025: red brick with cream render trims, continuous white
// cast-iron-balustraded verandahs on three levels along Ann St (NW, the long face) and Edward St (NE), an octagonal corner tower with a bell roof at the Ann/Edward corner, a plain brick lift tower
// beside it and a steep tiled top storey with dormers. Roof tile colour uncertain (photo reads grey, Wikipedia red). Frame: O = (407.9, 408.4) the SW end of the Ann St face, u bearing 49,
// v into the block (SE). [M] ring 41.6 x 22.5 m. Heights [I]. The verandahs sit inside the footprint (the brick wall is recessed 2.2 m behind them).
function peoplesPalace(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const brick = KEYS.brick('#9a5640'), brickD = KEYS.brick('#7c4332'), cream = KEYS.render('#e3dac6'), white = KEYS.render('#f1ece2'), iron = KEYS.castIron, roofK = KEYS.slate('#6c7076'), roofT = KEYS.slate('#585c62'), bell = KEYS.slate('#7a8086'), liftB = KEYS.brick('#b98350'), liftD = KEYS.brick('#9a6238'), gl = KEYS.glass, dkg = KEYS.dark, gran = KEYS.granite('#8d8a86'), dkb = KEYS.brick('#2a211c'), timber = KEYS.timber('#3a2418');
  for (const b of byId.get(1188913743) || []) {
    ids.add(b.id);
    const F = frame([407.9, 408.4], dirB(49)), W = 41.6, D = 22.5, Yd = 29.2, base = minG(G, F, W, D) - 0.6, T = [4.4, 8.2, 12.0, 15.8], yE = Yd + 18.8;
    M.box(gran, F, -0.1, W + 0.1, -0.1, D + 0.1, base, Yd + 0.8);
    M.box(brick, F, 0, W, 0, D, Yd + 0.8, Yd + T[0]);
    const Wu = W - 2.2, Du = D - 2.2, Fu = frame(F.w(0, 2.2), F.u);
    M.box(brick, Fu, 0, Wu, 0, Du, Yd + T[0], yE);   // the recessed upper block
    const S = rectSides(F, W, D), SU = rectSides(Fu, Wu, Du);
    // ground storey: round-headed windows with cream sills, a cream fascia band at the first verandah floor
    S.forEach((sd, i) => {
      const { Fo, len } = sd, p = 3.8, n = Math.floor(len / p), pp = len / n;
      for (let q = 0; q < n; q++) {
        const s = (q + 0.5) * pp, skip = (i === 0 && s < 12.4) || (i === 1 && s > D - 6.9);
        if (!skip) { win(M, Fo, s, 0, Yd + 1.0, 1.4, 2.8, 'round', dkg, cream, 0.06); M.box(cream, Fo, s - 0.9, s + 0.9, 0, 0.18, Yd + 0.85, Yd + 1.0); }
      }
      M.box(cream, Fo, -0.05, len + 0.05, 0, 0.12, Yd + 4.15, Yd + T[0]);
    });
    // verandahs: Ann St (side 0, s 12.4..41.6) and Edward St (side 1, s 0..15.7), three tiers
    for (const [si, a, c] of [[0, 12.4, 41.6], [1, 0, 15.7]]) {
      const { Fo } = S[si], nb = Math.round((c - a) / 3.8), pp = (c - a) / nb;
      for (let t = 0; t < 3; t++) {
        const y = Yd + T[t], yt = Yd + T[t + 1];
        M.box(cream, Fo, a, c, -2.3, 0.08, y - 0.28, y);   // the verandah floor edge
        for (let q = 0; q <= nb; q++) { const s = a + q * pp; M.box(white, Fo, s - 0.13, s + 0.13, -0.42, -0.16, y, yt - 0.3); }
        panel(M, white, Fo, a, c, -0.2, y + 0.05, y + 1.0); panel(M, white, Fo, a, c, -0.2, y + 0.05, y + 1.0, true);   // balustrade band
        panel(M, iron, Fo, a, c, -0.2, y + 1.0, y + 1.12); panel(M, iron, Fo, a, c, -0.2, y + 1.0, y + 1.12, true);
        panel(M, iron, Fo, a, c, -0.2, yt - 0.85, yt - 0.3); panel(M, iron, Fo, a, c, -0.2, yt - 0.85, yt - 0.3, true);   // the lacy frieze under the tier above
        for (let q = 0; q < nb; q++) { const s = a + (q + 0.5) * pp; win(M, Fo, s, -2.2, y + 0.5, 1.15, 2.3, 'round', dkg, cream, 0.05); }
      }
      M.box(roofT, Fo, a - 0.1, c + 0.1, -2.4, 0.15, Yd + T[3] - 0.28, Yd + T[3] + 0.05);   // verandah roof edge (dark)
    }
    // top storey on the recessed block: cream band, windows, then a steep mansard with dormers
    SU.forEach((sd, i) => {
      const { Fo, len } = sd, n = Math.floor(len / 3.8), pp = len / n;
      M.box(cream, Fo, -0.05, len + 0.05, 0, 0.14, Yd + 15.8, Yd + 16.5);
      M.box(cream, Fo, -0.1, len + 0.1, 0, 0.3, yE - 0.5, yE);
      for (let q = 0; q < n; q++) { const s = (q + 0.5) * pp; if (i > 1) for (const t of [0, 1, 2]) win(M, Fo, s, 0, Yd + T[t] + 0.7, 1.1, 2.3, 'round', gl, cream, 0.05); win(M, Fo, s, 0, Yd + 16.7, 1.1, 1.8, 'round', gl, cream, 0.05); }
    });
    M.mansard(roofK, roofT, Fu, 0, Wu, 0, Du, yE, yE + 4.0, yE + 5.7, 3.2, 0.3);
    SU.forEach((sd, i) => {
      if (i === 2) return;
      const { Fo, len } = sd, n = Math.floor(len / 3.8), pp = len / n;
      for (let q = 0; q < n; q++) {
        if ((i === 0 && (q + 0.5) * pp < 10.5) || (i === 1 && (q + 0.5) * pp > len - 5)) continue;
        const s = (q + 0.5) * pp, c = Fo.w(s, -1.0), Fh = frame(c, [-Fo.v[0], -Fo.v[1]]);
        M.box(cream, Fh, 0, 2.0, -0.62, 0.62, yE + 1.35, yE + 3.3);
        const tr = M.gable(roofT, Fh, -0.1, 2.0, -0.7, 0.7, yE + 3.3, yE + 4.1, 0.12); gableEnds(M, cream, cream, [tr[0]], Fh, true);
        M.arch(gl, P3(Fo, s, -0.97, yE + 1.7), Fo.u, Fo.v, 0.8, 1.4, 'round', 0.03);
      }
    });
    // the octagonal corner tower (Ann/Edward corner) with a bell roof; the brick lift tower beside it on the Ann St side
    const c = F.w(W - 3.0, 3.0), dv = [F.w(1, -1)[0] - F.w(0, 0)[0], F.w(1, -1)[1] - F.w(0, 0)[1]], rot = Math.atan2(dv[1], dv[0]), r = 3.4, yT = Yd + 22.0;
    M.cylinder(brick, c[0], c[1], r, r, base, yT, 8, false, rot);
    for (const [y0, rr, hh] of [[Yd + 4.15, r + 0.18, 0.5], [Yd + 15.8, r + 0.18, 0.7], [yT - 0.5, r + 0.4, 0.5]]) M.cylinder(cream, c[0], c[1], rr, rr, y0, y0 + hh, 8, true, rot);
    M.cylinder(bell, c[0], c[1], r + 0.4, 2.3, yT, yT + 3.4, 8, false, rot); M.cylinder(bell, c[0], c[1], 2.3, 0.35, yT + 3.4, yT + 6.9, 8, false, rot); M.cylinder(iron, c[0], c[1], 0.2, 0.05, yT + 6.9, yT + 8.0, 6, false);
    for (let k = 0; k < 8; k++) {
      const a = rot + (k + 0.5) * Math.PI / 4, nx = Math.cos(a), nz = Math.sin(a), du = nx * F.u[0] + nz * F.u[1], dvv = nx * F.v[0] + nz * F.v[1], ap = r * Math.cos(Math.PI / 8);
      const pt = (off) => [c[0] + nx * (ap + off), 0, c[1] + nz * (ap + off)], t = [-nz, nx];
      if (dvv > -0.3 && du < 0.3) continue;
      for (const [y, h] of [[8.6, 2.4], [12.6, 2.4], [17.0, 2.6]]) { const p = pt(0.04); M.arch(cream, [p[0], Yd + y - 0.1, p[2]], t, [nx, nz], 1.35, h + 0.3, 'round', 0.0); const q = pt(0.09); M.arch(dkg, [q[0], Yd + y, q[2]], t, [nx, nz], 1.0, h, 'round', 0.0); }
      const p2 = pt(0.1); M.arch(timber, [p2[0], Yd + 0.9, p2[2]], t, [nx, nz], 1.6, 3.0, 'round', 0.0);
      // dormer-like caps on the bell
      const q = [c[0] + nx * (r + 0.3 - 1.0), 0, c[1] + nz * (r + 0.3 - 1.0)]; M.box(cream, frame(q, [nx, nz]), -0.1, 0.55, -0.3, 0.3, yT + 0.7, yT + 1.7);
    }
    { const Fl = frame(F.w(29.6, 0), F.u); M.box(liftB, Fl, 0, 4.8, -0.1, 5.2, Yd + 4.4, Yd + 27); for (const yb of [9, 13, 17.5, 21.5, 25]) M.box(liftD, Fl, -0.04, 4.84, -0.14, 5.24, Yd + yb, Yd + yb + 0.35); M.box(cream, Fl, -0.15, 4.95, -0.25, 5.35, Yd + 27, Yd + 27.5); M.box(cream, Fl, -0.1, 4.9, -0.2, 5.3, Yd + 15.8, Yd + 16.3);
      for (const y of [10, 14, 19, 23]) M.arch(dkg, P3(Fl, 2.4, -0.1, Yd + y), F.u, [-F.v[0], -F.v[1]], 0.8, 1.8, 'round', 0.03); }
    twoSided(M, roofK); twoSided(M, roofT);
  }
  return { key: 'peoples_palace', name: "People's Palace", ids, M };
}

// ---- Regent Theatre / Regent Building, 167 Queen St (Gailey, Hollinshed & Bolot 1928-29, QHR 600140). [S] Wikipedia/QHR + Commons regent_2020: a palazzo facade with an Art Deco flavour onto the Queen
// St Mall (NW): marble ground storey under a flat awning, rusticated first floor with three round-arched windows, giant pilasters over the 2nd/3rd floors, a bracketed cornice with a terracotta
// lip and a parapet of solid blocks and baluster runs; 4th floor stepped back and windowless; orange-brick SW side wall (visible from the Mall), the Wintergarden abuts the NE side [S].
// Frame: O = (484.7, 639.0) the front centre, u bearing 49, v into the building (SE). [M] ring 12.6 x 47 m; the auditorium behind is plain brick [I]. Heights [I].
function regent(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const rend = KEYS.render('#e6dcc2'), trim = KEYS.render('#efe6d2'), marble = KEYS.stone('#b9aea0'), brick = KEYS.brick('#b86a45'), tile = KEYS.tile('#a8553a'), awn = KEYS.render('#e4e4e0'), awnD = KEYS.render('#4a4c50'), mDk = KEYS.stone('#8a8278'), mLt = KEYS.stone('#cfc6b8'), bz = KEYS.timber('#2e2820'), frm = KEYS.timber('#5a4a2e'), medal = KEYS.render('#d4c7a6'), gl = KEYS.glass, dkg = KEYS.dark, roofK = KEYS.slate('#7d776c'), door = KEYS.timber('#4a2f1c');
  for (const b of byId.get(1357127285) || []) {
    ids.add(b.id);
    const F = frame(F2o(), dirB(49)), W = 12.6, D = 47, Yd = Math.max(G(...F.w(0.1, 0)), G(...F.w(W - 0.1, 0))) + 0.05, base = minG(G, F, W, D) - 0.6, YT = Yd + 21.3;
    M.box(brick, F, 0, W, 0, 15, base, YT); M.box(brick, F, 0, W, 15, D, base, Yd + 19.5);
    M.box(rend, F, 0.05, W - 0.05, 3, 15, YT, Yd + 25);   // the stepped-back, windowless 4th floor
    const S = rectSides(F, W, D), Fo = S[0].Fo, len = W;   // front: s 0 = NE (Wintergarden side) .. s 12.6 = SW (the viewer's right)
    // ground storey: marble, shop glass (left), entrance hall (right), awning
    panel(M, marble, Fo, 0, len, 0.02, base, Yd + 5.5);
    M.arch(bz, P3(Fo, 3.3, 0.05, Yd + 0.55), Fo.u, Fo.v, 5.2, 3.5, 'flat', 0.04); M.arch(gl, P3(Fo, 3.3, 0.05, Yd + 0.7), Fo.u, Fo.v, 4.8, 3.3, 'flat', 0.08);
    M.arch(bz, P3(Fo, 9.2, 0.05, Yd + 0.05), Fo.u, Fo.v, 4.1, 4.2, 'flat', 0.04); M.arch(door, P3(Fo, 9.2, 0.05, Yd + 0.1), Fo.u, Fo.v, 3.7, 4.0, 'flat', 0.08); M.arch(gl, P3(Fo, 9.2, 0.05, Yd + 0.7), Fo.u, Fo.v, 3.3, 2.9, 'flat', 0.12);
    M.box(awnD, Fo, -1.5, len + 1.5, 0, 3.0, Yd + 4.95, Yd + 5.1); M.box(awn, Fo, -1.5, len + 1.5, 0, 3.0, Yd + 5.1, Yd + 5.3); M.box(awn, Fo, -1.5, len + 1.5, 2.9, 3.05, Yd + 4.65, Yd + 5.3);   // neutral white awning (photo): pale fascia, grey soffit
    // shopfront: polished marble stall risers, mullions and a transom bar, marble pilasters and a dark marble entrance surround
    M.box(mDk, Fo, 0.7, 5.9, 0, 0.14, Yd + 0.0, Yd + 0.75); M.box(mLt, Fo, 0.55, 6.05, 0, 0.18, Yd + 4.2, Yd + 4.55);
    for (const s of [0.55, 1.75, 3.3, 4.85, 6.05]) M.box(bz, Fo, s - 0.05, s + 0.05, 0, 0.12, Yd + 0.75, Yd + 4.2);
    M.box(bz, Fo, 0.7, 5.9, 0, 0.12, Yd + 3.2, Yd + 3.28);
    for (const s of [0.28, 6.45, 12.3]) M.box(mLt, Fo, s - 0.3, s + 0.3, 0, 0.16, Yd + 0.0, Yd + 5.0);
    M.box(mDk, Fo, 7.0, 11.4, 0, 0.14, Yd + 4.25, Yd + 4.55); for (const s of [7.0, 11.4]) M.box(mDk, Fo, s - 0.12, s + 0.12, 0, 0.14, Yd + 0.0, Yd + 4.55);
    // first floor: rusticated, three round-arched windows with keystones
    panel(M, rend, Fo, 0, len, 0.03, Yd + 5.5, Yd + 10.3);
    for (let j = 0; j < 7; j++) panel(M, trim, Fo, 0, len, 0.05, Yd + 5.7 + j * 0.62, Yd + 5.77 + j * 0.62);
    M.box(trim, Fo, -0.1, len + 0.1, 0, 0.35, Yd + 5.5, Yd + 5.7); M.box(trim, Fo, -0.1, len + 0.1, 0, 0.4, Yd + 10.1, Yd + 10.4);
    const bays = [2.9, 6.3, 9.7];
    for (const s of bays) { win(M, Fo, s, 0.03, Yd + 6.4, 1.9, 3.4, 'round', gl, trim, 0.1); M.box(trim, Fo, s - 0.25, s + 0.25, 0, 0.35, Yd + 9.6, Yd + 10.1); }
    // 2nd / 3rd floors: plain render, giant pilasters, windows with baluster sills, medallions
    panel(M, rend, Fo, 0, len, 0.03, Yd + 10.4, Yd + 19.2);
    for (const s of [0.45, 1.35, 4.4, 8.2, 11.25, 12.15]) { M.box(trim, Fo, s - 0.34, s + 0.34, 0, 0.3, Yd + 10.4, Yd + 18.6); M.box(trim, Fo, s - 0.5, s + 0.5, 0, 0.42, Yd + 18.6, Yd + 19.3); M.box(trim, Fo, s - 0.45, s + 0.45, 0, 0.36, Yd + 10.4, Yd + 10.8); }
    for (const s of bays) for (const [y, f] of [[Yd + 11.5, 0], [Yd + 15.5, 1]]) {
      win(M, Fo, s, 0.03, y - 0.15, 1.8, 3.0, 'flat', gl, frm, 0.08); balus(M, trim, Fo, s - 1.15, s + 1.15, 0.2, y - 0.62, 0.55, 0.36, 0.06);
      if (f) M.box(medal, Fo, s - 0.35, s + 0.35, 0, 0.1, y - 1.35, y - 0.75);
    }
    for (const s of bays) M.box(medal, Fo, s - 0.9, s + 0.9, 0, 0.08, Yd + 18.3, Yd + 18.6);   // festoon panel under the cornice
    // frieze, bracketed cornice with terracotta lip, parapet
    panel(M, trim, Fo, 0, len, 0.05, Yd + 19.3, Yd + 20.2);
    for (const s of [2.9, 6.3, 9.7]) for (const o of [-0.9, 0.9]) M.cylinder(medal, ...Fo.w(s + o, 0.1), 0.18, 0.18, Yd + 19.5, Yd + 19.9, 8, true);
    for (let s = 0.4; s < len; s += 0.62) M.box(trim, Fo, s - 0.13, s + 0.13, 0, 0.95, Yd + 19.9, Yd + 20.3);
    M.box(trim, Fo, -0.2, len + 0.2, 0, 1.15, Yd + 20.3, Yd + 20.8); M.box(tile, Fo, -0.25, len + 0.25, 0, 1.3, Yd + 20.8, Yd + 21.1);
    for (const s of [0.45, 1.35, 4.4, 8.2, 11.25, 12.15]) M.box(trim, Fo, s - 0.42, s + 0.42, 0, 0.5, Yd + 21.1, Yd + 22.5);
    for (const [a, c] of [[1.8, 3.95], [4.85, 7.75], [8.65, 10.8]]) balus(M, trim, Fo, a, c, 0.22, Yd + 21.1, 0.9, 0.34, 0.07);
    M.box(trim, Fo, -0.2, len + 0.2, 0, 0.55, Yd + 22.5, Yd + 22.7);
    // the SW side wall (orange brick, concrete-framed bay window on a small awning) and the NE party wall
    const Sw = S[3].Fo, sl = S[3].len;
    M.box(trim, Sw, 7.5, 12.5, 0, 1.0, Yd + 11.0, Yd + 15.5); M.arch(gl, P3(Sw, 10, 1.0, Yd + 11.6), Sw.u, Sw.v, 3.6, 3.1, 'flat', 0.04); M.box(awn, Sw, 6.8, 13.2, 0, 1.6, Yd + 10.4, Yd + 10.6);
    for (const y of [11.5, 15.5]) for (let s = 17; s < sl - 2; s += 4.6) win(M, Sw, s, 0, Yd + y, 1.3, 1.9, 'flat', gl, trim, 0.05);
    for (let s = 6; s < sl - 2; s += 5) win(M, Sw, s, 0, Yd + 1.4, 1.3, 2.4, 'flat', dkg, trim, 0.05);
    M.cap(roofK, [F.w(0.05, 3), F.w(W - 0.05, 3), F.w(W - 0.05, 15), F.w(0.05, 15)], Yd + 25.01, true);
  }
  return { key: 'regent_theatre', name: 'Regent Theatre', ids, M };
}
const F2o = () => { const d = dirB(49), v = [-d[1], d[0]]; return [484.7 - 6.3 * d[0], 639.0 - 6.3 * d[1]]; };

// ---- night glow: a realistic subset of heritage windows lit (plain arrays in site.glow = { pos, col }, NOT in M.out so the
// Unreal exporter ignores it). landmarks/index.js merges every site.glow into one unlit mesh bound to tod glow.fixtures.
// ---- Victory Hotel, 127 Edward St at Charlotte St (OSM 49748193). [S] Wikipedia: pub on the Edward/Charlotte corner, Brisbane City Council Heritage Register (Wikipedia: built 1855 ?, rebuilt after a 2008 fire, reopened 2009);
// category says 1885 but text says 1855, register entry cited as 1990 or 2055 ? - not stated as certain. [P] vic1.jpg / vp3.jpg: two-storey red rendered corner pub, hipped low roof, chamfered corner with a sandstone-quoined door,
// modern cantilever awning round both fronts, pale-surrounded upper windows. Frames: FE along Edward from the corner R0 (u toward Metro Arts), FC along Charlotte from R15 to R0 (corner at u = lenC), chamfer FH.
// The SE party wall (R1-R2) is built by Metro Arts; the rear/yard wing is plain walls under a low flat cap.
function victoryHotel(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const rUp = KEYS.render('#b04528'), rGr = KEYS.render('#9c4631'), dado = KEYS.matte('#3a1410'), eave = KEYS.render('#bb5230'), roofK = KEYS.roofM('#9a3c34'), seam = KEYS.render('#a63f26');
  const fascC = KEYS.matte('#40454a'), fascE = KEYS.matte('#2f3a30'), topE = KEYS.roofM('#3a4a3a'), soff = KEYS.matte('#2c2a28'), signK = KEYS.matte('#6e716e');
  const fT = 3.75;
  const stone = KEYS.render('#70624c'), surr = KEYS.render('#a8a29a'), gl = 'glass_window|' + snap('#2c363c'), frameK = KEYS.matte('#1c1412'), timb = KEYS.timber('#6a4422'), dark = KEYS.matte('#1a1612');
  const paintA = KEYS.render('#b8b2a4'), paintB = KEYS.render('#a8a090');
  for (const b of byId.get(49748193) || []) {
    ids.add(b.id);
    const R = b.ring; if (R.length !== 16) continue;
    const un = (a, c) => { const l = Math.hypot(c[0] - a[0], c[1] - a[1]); return [(c[0] - a[0]) / l, (c[1] - a[1]) / l]; };
    const R0 = R[0], R1 = R[1], R2 = R[2], R15 = R[15];
    const lenE = Math.hypot(R1[0] - R0[0], R1[1] - R0[1]), lenC = Math.hypot(R0[0] - R15[0], R0[1] - R15[1]);
    const FE = frame(R0, un(R0, R1)), FC = frame(R15, un(R15, R0)), cut = 2.0;
    const PE = FE.w(cut, 0), PC = FC.w(lenC - cut, 0), FH = frame(PC, un(PC, PE)), lenH = Math.hypot(PE[0] - PC[0], PE[1] - PC[1]);
    let gmax = -1e9; for (const [F, l] of [[FE, lenE], [FC, lenC]]) for (let u = 0; u <= l; u += 1.5) { const q = F.w(u, 0); gmax = Math.max(gmax, G(q[0], q[1])); }
    const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...R.map((p) => G(p[0], p[1]))) - 0.6, sg = Math.sign(area2(R));
    const dd = 2.4, hT = 6.2;
    // rear / side walls: ring edges 2..14 (edges 0, 15 are the fronts, 1 is Metro Arts' wall)
    for (let i = 2; i <= 14; i++) { const a = R[i], c = R[i + 1], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.05) continue;
      M.quad(i % 2 ? paintB : paintA, [a[0], base, a[1]], [c[0], base, c[1]], [c[0], Y(hT), c[1]], [a[0], Y(hT), a[1]], [sg * dz / l, 0, -sg * dx / l]); }
    // flat cap over the whole ring (covers the stepped wing) and the hipped roof over the front block
    M.cap(roofK, R, Y(hT - 0.08), true);
    { const V = (u, v, h) => { const q = FE.w(u, v); return [q[0], Y(h), q[1]]; }, e = hT, rd = 9.3, ra = V(9.2, -11, rd), rb = V(13.2, -11, rd);
      const T = (a, b2, c) => { const ux = b2[0] - a[0], uy = b2[1] - a[1], uz = b2[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; n = n.map((x) => x / l); if (n[1] < 0) n = n.map((x) => -x); M.tri(roofK, a, b2, c, n); };
      const pe = V(cut, 0, e), r1 = V(lenE, 0, e), r2 = [R2[0], Y(e), R2[1]], r15 = [R15[0], Y(e), R15[1]], pc = [PC[0], Y(e), PC[1]];
      T(pe, r1, rb); T(pe, rb, ra); T(r1, r2, rb); T(r2, r15, ra); T(r2, ra, rb); T(r15, pc, ra); T(pc, pe, ra);
      twoSided(M, roofK); }
    // one planar front: walls, dado, eave moulding
    const front = (F, u0, u1, ep) => {
      M.box(rGr, F, u0, u1, -0.4, 0, base, Y(4.25)); M.box(rUp, F, u0, u1, -0.4, 0, Y(4.25), Y(hT));
      M.box(dado, F, u0, u1, 0, 0.04, Y(-0.4), Y(0.7));
      M.box(eave, F, u0, u1, 0, ep, Y(5.95), Y(6.35));
    };
    front(FE, cut, lenE, 0.3); front(FC, 0, lenC - cut, 0.3); front(FH, 0, lenH, 0.15);
    // upper windows (pale surround + projecting sill)
    const up = (F, u, w, h) => { win(M, F, u, 0.03, Y(4.25), w, h, 'flat', gl, surr, 0.06); glBars(M, frameK, P3(F, u, 0.1, Y(4.25)), F.u, F.v, w, h, w > 1 ? 2 : 1, 1, 0.0, 0.04); M.box(surr, F, u - w / 2 - 0.14, u + w / 2 + 0.14, 0, 0.1, Y(4.15), Y(4.25)); };
    up(FE, 4.3, 1.5, 1.55); for (const u of [8.1, 11.0, 14.1, 16.4, 18.7, 20.8]) up(FE, u, 0.7, 1.35);
    up(FC, 17.99, 1.5, 1.55); for (const u of [14.39, 12.99, 9.39, 6.79, 3.99, 1.39]) up(FC, u, 0.7, 1.35);
    // ground floor
    const tw = (F, u, w, h, sill = 0.9) => { win(M, F, u, 0.03, Y(sill), w, h, 'flat', gl, timb, 0.06); glBars(M, frameK, P3(F, u, 0.1, Y(sill)), F.u, F.v, w, h, 2, 1, 0.0, 0.04); };
    const door = (F, u, w, h, dp) => { panel(M, dark, F, u - w / 2, u + w / 2, dp, Y(0), Y(h)); panel(M, gl, F, u - w / 2 + 0.3, u + w / 2 - 0.3, dp + 0.03, Y(0.15), Y(h - 0.2));
      for (const s of [-1, 1]) M.box(frameK, F, u + s * (w / 2 - 0.3) - 0.05, u + s * (w / 2 - 0.3) + 0.05, 0, dp + 0.07, Y(0.1), Y(h - 0.15)); M.box(frameK, F, u - w / 2 + 0.3, u + w / 2 - 0.3, 0, dp + 0.07, Y(h - 0.25), Y(h - 0.15));
      M.box(frameK, F, u - w / 2 - 0.1, u - w / 2, 0, 0.08, Y(0), Y(h)); M.box(frameK, F, u + w / 2, u + w / 2 + 0.1, 0, 0.08, Y(0), Y(h)); };
    tw(FE, 4.9, 1.1, 1.9); tw(FE, 8.2, 0.9, 1.9); door(FE, 11.0, 2.6, 2.5, 0.04); panel(M, dark, FE, 14.6, 16.2, 0.04, Y(1.0), Y(2.4)); panel(M, seam, FE, 19.2, 22.1, 0.03, Y(0.7), Y(3.0));
    tw(FC, 17.7, 1.4, 1.9); tw(FC, 12.9, 1.0, 1.9); door(FC, 8.8, 1.8, 2.4, 0.04);
    for (const u of [6.6, 3.9, 1.3]) { win(M, FC, u, 0.03, Y(0.9), 1.2, 1.6, 'flat', gl, frameK, 0.06); glBars(M, frameK, P3(FC, u, 0.1, Y(0.9)), FC.u, FC.v, 1.2, 1.6, 1, 1, 0.0, 0.04); }
    // chamfer door in a sandstone quoin surround (the sign above is left out)
    { const uc = lenH / 2, hw = 0.65;
      panel(M, dark, FH, uc - hw, uc + hw, 0.04, Y(0), Y(2.4)); panel(M, gl, FH, uc - hw + 0.1, uc + hw - 0.1, 0.07, Y(0.15), Y(2.3));
      M.box(frameK, FH, uc - 0.04, uc + 0.04, 0, 0.1, Y(0.1), Y(2.3)); M.box(timb, FH, uc - hw, uc + hw, 0, 0.1, Y(2.2), Y(2.4));
      for (const s of [-1, 1]) for (let j = 0; j < 6; j++) { const w = j % 2 ? 0.45 : 0.62, a = uc + s * hw, c = uc + s * (hw + w); M.box(stone, FH, Math.min(a, c), Math.max(a, c), 0, 0.1, Y(j * 0.4), Y(j * 0.4 + 0.38)); }
      M.box(stone, FH, uc - hw - 0.62, uc + hw + 0.62, 0, 0.12, Y(2.4), Y(2.8)); }
    // awning: Charlotte, the corner arc (r 2.4 about R0) and Edward; fascia 3.0-fT, blank pale panel on the middle arc segments
    { const d = dd, a0 = Math.atan2(FC.v[1], FC.v[0]); let da = Math.atan2(FE.v[1], FE.v[0]) - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
      const arc = []; for (let j = 0; j <= 6; j++) { const an = a0 + da * j / 6; arc.push([R0[0] + Math.cos(an) * d, R0[1] + Math.sin(an) * d]); }
      const st = FC.w(0, d), en = FE.w(lenE, d), chain = [st, ...arc, en];
      for (const [k, h, ny] of [[topE, fT, 1], [soff, 3.0, -1]]) {
        const w = (q) => [q[0], Y(h), q[1]], upn = [0, ny, 0];
        M.quad(k, w(R15), w(st), w(arc[0]), w(R0), upn); for (let j = 0; j < 6; j++) M.tri(k, w(R0), w(arc[j]), w(arc[j + 1]), upn); M.quad(k, w(R0), w(arc[6]), w(en), w(R1), upn);
        twoSided(M, k);
      }
      for (let i = 0; i + 1 < chain.length; i++) {
        const a = chain[i], c = chain[i + 1], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz), n = [-dz / l, dx / l], fk = i < 4 ? fascC : fascE;
        M.quad(fk, [a[0], Y(3.0), a[1]], [c[0], Y(3.0), c[1]], [c[0], Y(fT), c[1]], [a[0], Y(fT), a[1]], [n[0], 0, n[1]]);
        if (i >= 3 && i <= 5) M.quad(signK, [a[0], Y(fT), a[1]], [c[0], Y(fT), c[1]], [c[0], Y(fT + 0.75), c[1]], [a[0], Y(fT + 0.75), a[1]], [n[0], 0, n[1]]);
      }
      M.quad(fascC, [R15[0], Y(3.0), R15[1]], [st[0], Y(3.0), st[1]], [st[0], Y(fT), st[1]], [R15[0], Y(fT), R15[1]], [-FC.u[0], 0, -FC.u[1]]);
      M.quad(fascE, [en[0], Y(3.0), en[1]], [R1[0], Y(3.0), R1[1]], [R1[0], Y(fT), R1[1]], [en[0], Y(fT), en[1]], [FE.u[0], 0, FE.u[1]]);
    }
  }
  return { key: 'victory_hotel', name: 'Victory Hotel (127 Edward St)', ids, M };
}

const OFFICE = [[1.0, 0.72, 0.36], [1.0, 0.8, 0.5], [0.95, 0.66, 0.3]];
// church windows: muted stained-glass tints (desaturated, then pulled toward lamp amber in litGlass) so a lit nave reads as warm light behind coloured glass, not neon fills
const STAINED = [[1.0, 0.66, 0.3], [0.86, 0.46, 0.34], [0.5, 0.56, 0.82], [0.46, 0.7, 0.52], [0.96, 0.8, 0.46], [0.9, 0.62, 0.4]];
const AMBER = [1.0, 0.68, 0.32];
const ORIENT_WARM = [[1.0, 0.58, 0.22], [0.95, 0.5, 0.2], [1.0, 0.7, 0.36], [0.9, 0.42, 0.16], [1.0, 0.78, 0.5]];
const WARM = [[1.0, 0.58, 0.22], [0.95, 0.52, 0.18], [1.0, 0.64, 0.28]];   // deep amber palette for the large panes of the Edward St heroes (no clipping to cream)
const HECK_INT = KEYS.matte('#0f0d0b'), BOX_INT = KEYS.matte('#171210');   // [L144] dark warm interior panes of the ground arches: matte so they read dark by day (glass reflected the sky mid-grey); litGlass lights them dimly at night via profile[6]
// ---- [L172] Palings Building, 86 Queen St Mall (Richard Gailey 1885, 4th storey added before 1911; QHR). [S] Wikipedia/QHR + Commons City_International_Duty_Free_(2009).jpg: one of four identical Gailey
// bays, Italianate: keyed rusticated pilasters between narrow bays, first floor rectangular openings, second floor round-headed with keystones, an added fourth storey whose large segmental arch is
// broken into narrow vertical lights with floral panels at each side (pediment removed). Painted brick: pale grey-lavender render, sea-green mouldings. Ground floor, first floor and the Burnett Lane
// rear have no photo [I]. Front = ring edge 1 (SE onto the Queen St Mall), rear = edge 4 (Burnett Lane), party walls both sides. Heights are relative to the pavement (L.terrainY), not map y0.
function palingsBuilding(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z), key = 'palings_building', name = 'Palings Building (Queen St Mall)';
  const wall = KEYS.render('#d9d3d6'), pier = KEYS.render('#e2dde0'), mint = KEYS.render('#a0d0b0'), rev = KEYS.render('#8a9c94'), rearK = KEYS.render('#d6d6ca'), sideK = KEYS.render('#dcdccf');
  const roofK = KEYS.roofM('#9ea4a8'), awnT = KEYS.render('#c8cabf'), gl = 'glass_window|' + snap('#7c8890'), glR = 'glass_window|' + snap('#445468'), rearDoor = KEYS.matte('#5c6064');
  const R = (byId.get(141281678) || [])[0];
  if (R) ids.add(R.id);
  if (!R || R.ring.length !== 5) return { key, name, ids, M };
  const ring = R.ring, E = edgesOf(ring); if (E.length !== 5) return { key, name, ids, M };
  const F = foF(ring[1], E[1].n), W = Math.hypot(ring[2][0] - ring[1][0], ring[2][1] - ring[1][1]), D = 41.9;
  { const m = F.w(W / 2, -D / 2); if (!inRing(ring, m[0], m[1])) return { key, name, ids, M }; }   // unexpected winding: keep the placeholder
  const Gf = (u) => { const q = F.w(u, 0); return G(q[0], q[1]); };
  let gmax = -1e9; for (let u = 0; u <= W; u += 1.0) gmax = Math.max(gmax, Gf(u));
  const Yd = gmax + 0.2, Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, YT = Y(17.2);
  const Fe = foF(F.w(W, 0), F.u), Fs = foF(F.w(0, 0), [-F.u[0], -F.u[1]]), Fr = foF(F.w(W, -D), [-F.v[0], -F.v[1]]);
  const q3 = (Fo, s, v, y) => P3(Fo, s, v, y), wq = (k, Fo, s0, s1, y0, y1, v = 0) => { if (s1 - s0 > 1e-4 && y1 - y0 > 1e-4) M.quad(k, q3(Fo, s0, v, y0), q3(Fo, s1, v, y0), q3(Fo, s1, v, y1), q3(Fo, s0, v, y1), nOf(Fo)); };
  // plain party walls, rear wall and roofs
  wq(sideK, Fs, -D, 0, base, YT); wq(sideK, Fe, 0, D, base, YT); wq(rearK, Fr, 0, W, base, YT);
  M.cap(roofK, [F.w(0, 0), F.w(W, 0), F.w(W, -D), F.w(0, -D)], Y(17.0), true);
  { const bx = [0.3, 6.5, -D + 1.5, -D + 6.5]; M.box(rearK, F, bx[0], bx[1], bx[2], bx[3], YT - 0.2, Y(19.8), { top: false }); M.cap(roofK, [F.w(bx[0], bx[2]), F.w(bx[1], bx[2]), F.w(bx[1], bx[3]), F.w(bx[0], bx[3])], Y(19.8), true); }
  twoSided(M, roofK);
  // ---- an opening row in the front wall plane: ops = {a, b, sill, top, kind, d, g}; wall pieces between, reveals to a back panel at depth d
  const bays = (s0, s1, y0, y1, ops) => {
    let s = s0; for (const o of ops) { wq(wall, F, s, o.a, y0, y1); s = o.b; } wq(wall, F, s, s1, y0, y1);
    for (const { a, b, sill, top, kind, d, g } of ops) {
      const uc = (a + b) / 2, w = b - a, ys = kind === 'round' ? top - w / 2 : top;
      wq(wall, F, a, b, y0, sill);
      if (kind === 'round') archSpan(M, wall, rev, F, a, b, 0, ys, y1, d); else { wq(wall, F, a, b, top, y1); M.quad(rev, q3(F, a, 0, top), q3(F, b, 0, top), q3(F, b, -d, top), q3(F, a, -d, top), [0, -1, 0]); }
      M.quad(rev, q3(F, a, 0, sill), q3(F, b, 0, sill), q3(F, b, -d, sill), q3(F, a, -d, sill), [0, 1, 0]);
      M.quad(rev, q3(F, a, 0, sill), q3(F, a, -d, sill), q3(F, a, -d, ys), q3(F, a, 0, ys), [F.u[0], 0, F.u[1]]);
      M.quad(rev, q3(F, b, 0, sill), q3(F, b, -d, sill), q3(F, b, -d, ys), q3(F, b, 0, ys), [-F.u[0], 0, -F.u[1]]);
      M.arch(g, q3(F, uc, -d, sill), F.u, F.v, w, top - sill, kind, 0);
    }
  };
  // ribbon of constant face between two polylines [[u, y]] at relief v (flat moulding with a visible edge)
  const ribbon = (k, inner, outer, v) => {
    for (let i = 0; i + 1 < inner.length; i++) {
      M.quad(k, q3(F, inner[i][0], v, inner[i][1]), q3(F, inner[i + 1][0], v, inner[i + 1][1]), q3(F, outer[i + 1][0], v, outer[i + 1][1]), q3(F, outer[i][0], v, outer[i][1]), nOf(F));
      const du = outer[i][0] - inner[i][0], dy = outer[i][1] - inner[i][1], l = Math.hypot(du, dy) || 1;
      M.quad(k, q3(F, outer[i][0], 0, outer[i][1]), q3(F, outer[i + 1][0], 0, outer[i + 1][1]), q3(F, outer[i + 1][0], v, outer[i + 1][1]), q3(F, outer[i][0], v, outer[i][1]), [F.u[0] * du / l, dy / l, F.u[1] * du / l]);
    }
  };
  const C = [W / 2 - 1.76, W / 2, W / 2 + 1.76], PW = 0.75, B0 = PW, B1 = W - PW;
  // ---- ground floor [L177]: two glazed shop windows either side of a recessed door, mullions + transoms, mint stall risers, flush mint fascia band (no lettering); xglow = lit shop interior at night
  const xgp = [], xgc = [];
  { const s0 = 0.9, s1 = W - 0.9, dw = 1.0, gap = 0.14, ww = (s1 - s0 - dw - 2 * gap) / 2, dA = s0 + ww + gap, dB = dA + dw, sillW = Y(0.7), topW = Y(3.7);
    const ops = [{ a: s0, b: s0 + ww, sill: sillW, top: topW, kind: 'flat', d: 0.11, g: PAL_INT }, { a: dA, b: dB, sill: Y(0.0), top: Y(2.7), kind: 'flat', d: 0.55, g: PAL_INT }, { a: s1 - ww, b: s1, sill: sillW, top: topW, kind: 'flat', d: 0.11, g: PAL_INT }];
    bays(B0, B1, base, Y(4.6), ops);
    for (const o of [ops[0], ops[2]]) {
      const uc = (o.a + o.b) / 2, w = o.b - o.a;
      M.box(pier, F, o.a, o.b, -0.11, -0.02, Y(2.75), Y(2.9), { top: false });                                       // transom
      glBars(M, pier, q3(F, uc, -0.11, o.sill), F.u, F.v, w, 3.0, 2, 0, 0.1, 0.06, 3.0);                           // two mullions
      M.box(mint, F, o.a - 0.1, o.b + 0.1, 0, 0.1, base, Y(0.62));                                                   // stall riser panel
      for (let k = 0; k < 4; k++) { const u0 = o.a + 0.08 + k * (w - 0.16) / 4, u1 = u0 + (w - 0.16) / 4 - 0.06; const A = q3(F, u0, -0.05, o.sill + 0.1), B = q3(F, u1, -0.05, o.sill + 0.1), C2 = q3(F, u1, -0.05, o.top - 0.1), D2 = q3(F, u0, -0.05, o.top - 0.1);
        xgp.push(...A, ...B, ...C2, ...A, ...C2, ...D2); for (let i = 0; i < 6; i++) xgc.push(...[0.5, 0.33, 0.16].map((v) => v * (0.7 + 0.3 * ((k + i) % 2)))); } }
    // recessed door: transom bar, leaf frame bars and a lit interior behind
    { const o = ops[1], uc = (o.a + o.b) / 2, d = o.d;
      M.box(pier, F, o.a, o.b, -d, -d + 0.09, Y(2.05), Y(2.17), { top: false });
      glBars(M, pier, q3(F, uc, -d, o.sill + 0.1), F.u, F.v, dw, 1.95, 2, 0, 0.1, 0.06, 1.95);
      M.box(mint, F, o.a - 0.1, o.b + 0.1, 0, 0.1, Y(2.7), Y(2.9));                                                  // lintel band over the door
      for (let k = 0; k < 2; k++) { const u0 = o.a + 0.1 + k * 0.45, u1 = u0 + 0.35; const A = q3(F, u0, -d + 0.06, o.sill + 0.2), B = q3(F, u1, -d + 0.06, o.sill + 0.2), C2 = q3(F, u1, -d + 0.06, Y(2.0)), D2 = q3(F, u0, -d + 0.06, Y(2.0));
        xgp.push(...A, ...B, ...C2, ...A, ...C2, ...D2); for (let i = 0; i < 6; i++) xgc.push(...[0.5, 0.33, 0.16].map((v) => v * 0.8)); } }
    // fascia: the wall band Y3.7-4.3 becomes a flush mint band in a pier-coloured frame (0.1 m)
    M.box(pier, F, B0, B1, 0, 0.1, Y(4.3), Y(4.6));
    M.box(pier, F, 0.9, W - 0.9, 0, 0.1, Y(3.75), Y(3.85)); M.box(pier, F, 0.9, W - 0.9, 0, 0.1, Y(4.15), Y(4.25));
    M.box(mint, F, 0.9, W - 0.9, 0, 0.1, Y(3.85), Y(4.15), { top: false, bottom: false }); }
  // ---- first floor: three rectangular sashes with mint architraves
  { const ops = C.map((c) => ({ a: c - 0.5, b: c + 0.5, sill: Y(5.2), top: Y(7.5), kind: 'flat', d: 0.11, g: gl }));
    bays(B0, B1, Y(4.6), Y(8.5), ops);
    for (const c of C) { glBars(M, pier, q3(F, c, -0.11, Y(5.2)), F.u, F.v, 1.0, 2.3, 1, 2, 0.1, 0.05, 2.3);
      M.box(mint, F, c - 0.62, c - 0.5, 0, 0.1, Y(5.2), Y(7.5)); M.box(mint, F, c + 0.5, c + 0.62, 0, 0.1, Y(5.2), Y(7.5));
      M.box(mint, F, c - 0.66, c + 0.66, 0, 0.12, Y(7.5), Y(7.72)); M.box(mint, F, c - 0.62, c + 0.62, 0, 0.14, Y(5.04), Y(5.2), { bottom: true }); } }
  // first-floor cornice: mint frieze then a pale bracket cornice
  wq(wall, F, B0, B1, Y(8.5), Y(9.2)); M.box(mint, F, 0, W, 0, 0.1, Y(8.5), Y(8.85)); M.box(pier, F, -0.02, W + 0.02, 0, 0.28, Y(8.85), Y(9.2), { bottom: true });
  // ---- second floor: three round-headed windows, hood mouldings with keystones, paired pilaster shafts
  { const ops = C.map((c) => ({ a: c - 0.6, b: c + 0.6, sill: Y(10.0), top: Y(12.5), kind: 'round', d: 0.11, g: gl }));
    bays(B0, B1, Y(9.2), Y(13.1), ops);
    for (const c of C) { glBars(M, pier, q3(F, c, -0.11, Y(10.0)), F.u, F.v, 1.2, 2.5, 2, 1, 0.1, 0.06, 1.9);
      const inn = [], out = []; for (let i = 0; i <= 10; i++) { const a = Math.PI - i / 10 * Math.PI, cs = Math.cos(a), sn = Math.sin(a); inn.push([c + cs * 0.66, Y(11.9) + sn * 0.66]); out.push([c + cs * 0.8, Y(11.9) + sn * 0.8]); }
      ribbon(mint, inn, out, 0.1);
      for (const sg of [-1, 1]) M.box(mint, F, c + sg * 0.66 - (sg > 0 ? 0 : 0.14), c + sg * 0.66 + (sg > 0 ? 0.14 : 0), 0, 0.1, Y(10.0), Y(11.9));
      M.box(mint, F, c - 0.14, c + 0.14, 0, 0.13, Y(12.62), Y(12.98)); }
    for (const g of [(C[0] + C[1]) / 2 + 0.0, (C[1] + C[2]) / 2]) { M.box(pier, F, g - 0.17, g + 0.17, 0, 0.1, Y(9.5), Y(11.8)); M.box(mint, F, g - 0.26, g + 0.26, 0, 0.13, Y(11.8), Y(12.05)); } }
  // main cornice: mint frieze, modillion row, heavy bracketed cornice
  wq(wall, F, B0, B1, Y(13.1), Y(14.0)); M.box(mint, F, 0, W, 0, 0.12, Y(13.1), Y(13.55));
  for (let u = 0.3; u < W - 0.2; u += 0.45) M.box(mint, F, u, u + 0.22, 0.12, 0.3, Y(13.35), Y(13.55), { top: false });
  M.box(pier, F, -0.02, W + 0.02, 0, 0.35, Y(13.55), Y(14.0), { bottom: true });
  // ---- third storey: five narrow lights inside a segmental arch, mint panels between, mint arch moulding
  { const tops = [15.6, 16.0, 16.2, 16.0, 15.6], ops = []; for (let i = 0; i < 5; i++) { const c = W / 2 + (i - 2) * 0.98; ops.push({ a: c - 0.275, b: c + 0.275, sill: Y(14.25), top: Y(tops[i]), kind: 'round', d: 0.11, g: gl }); }
    bays(B0, B1, Y(14.0), Y(16.5), ops);
    for (const o of ops) glBars(M, pier, q3(F, (o.a + o.b) / 2, -0.11, o.sill), F.u, F.v, 0.55, o.top - o.sill, 1, 2, 0.1, 0.045, o.top - o.sill - 0.275);
    for (let i = 0; i < 4; i++) { const u0 = ops[i].b + 0.1, u1 = ops[i + 1].a - 0.1; M.box(mint, F, u0, u1, 0, 0.1, Y(14.25), Y(Math.min(tops[i], tops[i + 1]) - 0.3)); }
    const arcY = (u) => { const t = (u - W / 2) / 2.55; return 15.3 + 1.2 * (1 - t * t); }, inn = [], out = [];
    for (let i = 0; i <= 14; i++) { const u = W / 2 - 2.55 + 5.1 * i / 14; inn.push([u, Y(arcY(u) - 0.17)]); out.push([u, Y(arcY(u))]); }
    ribbon(mint, inn, out, 0.1);
    for (const sg of [0, 1]) { const u = sg ? W / 2 + 2.55 : W / 2 - 2.55; M.box(mint, F, u - 0.08, u + 0.08, 0, 0.1, Y(14.25), Y(arcY(u))); } }
  // parapet: plain, no pediment, coping
  wq(wall, F, B0, B1, Y(16.5), YT); M.box(pier, F, -0.02, W + 0.02, -0.05, 0.14, Y(17.05), YT);
  // ---- edge piers: keyed rusticated pilasters, full height, shallow relief; rustication grooves and diaper panels as flat quads
  for (const [u0, u1] of [[0, PW], [W - PW, W]]) {
    M.box(pier, F, u0, u1, 0, 0.1, base, Y(17.05));
    for (let y = 0.6; y < 8.4; y += 0.7) M.quad(rev, q3(F, u0, 0.11, Y(y)), q3(F, u1, 0.11, Y(y)), q3(F, u1, 0.11, Y(y + 0.05)), q3(F, u0, 0.11, Y(y + 0.05)), nOf(F));
    for (const [y0, y1] of [[9.5, 13.0], [14.2, 16.4]]) { const uc = (u0 + u1) / 2; M.quad(mint, q3(F, uc - 0.22, 0.11, Y(y0)), q3(F, uc + 0.22, 0.11, Y(y0)), q3(F, uc + 0.22, 0.11, Y(y1)), q3(F, uc - 0.22, 0.11, Y(y1)), nOf(F)); } }
  // ---- footpath verandah (the generic builder gave every CBD shopfront one): flat galvanised deck 4.4 m deep, fascia board on the outer edge, flush with its neighbours' run
  M.box(roofK, F, 0, W, 0.1, 4.4, Y(3.87), Y(3.99), { bottom: true }); M.box(awnT, F, 0, W, 4.3, 4.4, Y(3.75), Y(4.25), { bottom: true });
  // ---- rear (Burnett Lane): plain rendered concrete, two window columns x four levels, service door
  for (const s of [1.7, W - 1.7]) for (const [yb, h] of [[1.2, 1.3], [5.4, 1.3], [9.7, 1.3], [14.3, 1.3]]) win(M, Fr, s, 0, Y(yb), 1.0, h, 'flat', glR, awnT, 0.05);
  win(M, Fr, W / 2, 0, Y(0.1), 1.8, 2.5, 'flat', rearDoor, awnT, 0.05);
  return { key, name, ids, M, xglow: { pos: xgp, col: xgc } };
}

// ---- St Martin's House (Lange Powell 1922, QHR; 373 Ann St): former St Martin's War Memorial Hospital, now Anglican Diocese offices. [S] Wikipedia/QHR + Commons category photos
// (sm_annfacade, sm_p1040256, sm_dscf7623, sm_court1/2, sm_rotunda): Brisbane tuff base, sandstone ground floor to the first-floor sill, face brick above with two sandstone string courses,
// high-pitched terracotta shingle roofs, six-pane pivot sashes, a service tower with a corbelled blind arcade, a conical-roofed rotunda (the old operating theatre) at the NE end of the SE arm.
// Ring 26385311 (12 pts): edge 0 is the long SW face (an alley, 2.5-5 m from taller neighbours), edge 11 the Ann St end gable (brick gable with a niche), edge 10 / 4 the NE (cathedral courtyard)
// faces, edge 8 the tower portal, edge 2 the rotunda end. Heights [I] +-1 m from photo scale: eaves 7.6, ridge 11.8, tower 12.0 / 13.5.
function stMartinsHouse(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z), key = 'st_martins_house', name = "St Martin's House (373 Ann St)";
  const R0 = (byId.get(26385311) || [])[0];
  if (R0) ids.add(R0.id);
  if (!R0 || R0.ring.length !== 12) return { key, name, ids, M };
  const ring = R0.ring, E = edgesOf(ring); if (E.length !== 12) return { key, name, ids, M };
  const stone = KEYS.stone('#d2b078'), belt = KEYS.stone('#d8bc84'), plinthK = KEYS.stone('#a08c6e'), brick = KEYS.brick('#a86840'), brickD = KEYS.brick('#a0603c'), carve = KEYS.stone('#c8a672');
  const roofK = KEYS.roofT('#685040'), soff = KEYS.matte('#8a5a44'), white = KEYS.matte('#eeeadf'), timb = KEYS.timber('#6e4e34'), panelK = KEYS.render('#f0eadc'), door = KEYS.matte('#702c28');
  const canopy = KEYS.roofM('#8a4a3a'), iron = KEYS.matte('#5e4e40'), gutter = KEYS.matte('#7a4228'), hood = KEYS.stone('#e4c898');
  const flatK = KEYS.roofM('#8c8a86'), gl = 'glass_window|' + snap('#6a7c8c'), glD = KEYS.matte('#52565a');
  const F = foF(ring[0], E[0].n);
  { const m = F.w(35, -5); if (!inRing(ring, m[0], m[1])) return { key, name, ids, M }; }   // unexpected winding: keep the placeholder
  const Yd = Math.max(...[4, 5, 6, 7, 8, 9, 10].map((i) => G(ring[i][0], ring[i][1]))) + 0.15, Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6;
  const FR = (i) => foF(ring[i], E[i].n);
  const wq = (k, Fo, s0, s1, y0, y1, v = 0) => { if (s1 - s0 > 1e-4 && y1 - y0 > 1e-4) M.quad(k, P3(Fo, s0, v, y0), P3(Fo, s1, v, y0), P3(Fo, s1, v, y1), P3(Fo, s0, v, y1), nOf(Fo)); };
  const EV = 7.6;
  // a six-pane sash with a painted surround, flat on the wall (v = depth of the plane it sits on)
  const sash = (Fo, s, y, w, h, kind = 'flat', sur = white, v = 0, seg = 3) => {
    const P = P3(Fo, s, v, Y(y));
    M.arch(sur, P3(Fo, s, v, Y(y) - 0.1), Fo.u, Fo.v, w + 0.3, h + 0.2, kind, v + 0.025, seg);
    M.arch(gl, P, Fo.u, Fo.v, w, h, kind, v + 0.06, seg);
    glBars(M, white, P, Fo.u, Fo.v, w, h, 1, 2, v + 0.075, 0.04, kind === 'round' ? h - w / 2 : h);
  };
  // wall of a face: tuff plinth, sandstone ground floor to the sill belt, brick storey with sandstone string courses (flat, 0.1 proud), eaves gutter
  const wallFace = (Fo, s0, s1, top, o = {}) => {
    wq(plinthK, Fo, s0, s1, base, Y(0.7)); wq(stone, Fo, s0, s1, Y(0.7), Y(4.2)); wq(brick, Fo, s0, s1, Y(4.2), Y(top));
    M.box(belt, Fo, s0, s1, 0, 0.12, Y(4.2), Y(4.45), { top: false });
    M.box(belt, Fo, s0, s1, 0, 0.1, Y(4.95), Y(5.1), { top: false }); M.box(belt, Fo, s0, s1, 0, 0.1, Y(6.95), Y(7.1), { top: false });
    if (top > 9) { M.box(belt, Fo, s0, s1, 0, 0.1, Y(8.7), Y(8.85), { top: false }); }
    if (o.gutter !== false && top <= 8) M.box(gutter, Fo, s0, s1, 0, 0.14, Y(7.45), Y(7.6));
  };
  const tbox = (Fo, s, w = 3.4) => {   // half-timbered window box under the tile eaves: white panels in dark timber, a six-pane casement band
    M.box(panelK, Fo, s - w / 2, s + w / 2, 0, 0.1, Y(5.15), Y(7.4), { top: false });
    for (let i = 0; i <= 4; i++) { const u = s - w / 2 + 0.06 + i * (w - 0.12) / 4; M.quad(timb, P3(Fo, u - 0.06, 0.115, Y(5.15)), P3(Fo, u + 0.06, 0.115, Y(5.15)), P3(Fo, u + 0.06, 0.115, Y(7.4)), P3(Fo, u - 0.06, 0.115, Y(7.4)), nOf(Fo)); }
    for (const y of [5.15, 6.95, 7.28]) M.quad(timb, P3(Fo, s - w / 2, 0.115, Y(y)), P3(Fo, s + w / 2, 0.115, Y(y)), P3(Fo, s + w / 2, 0.115, Y(y + 0.12)), P3(Fo, s - w / 2, 0.115, Y(y + 0.12)), nOf(Fo));
    const P = P3(Fo, s, 0.1, Y(5.7)), bw = w - 0.8;
    M.arch(gl, P, Fo.u, Fo.v, bw, 1.15, 'flat', 0.1 + 0.025, 3);
    glBars(M, white, P, Fo.u, Fo.v, bw, 1.15, 3, 1, 0.1 + 0.04, 0.05, 1.15);
  };
  const Fs = FR(0), Fnw = FR(11), Fne = FR(10), Fne2 = FR(4), Fse = FR(1), Fan = FR(3);
  // ---- SW long face (alley): plain banding, round-arched ground windows, paired brick-storey sashes
  { const l = E[0].l;
    wallFace(Fs, 0, 30.1, EV); wallFace(Fs, 30.1, 40.5, 12.0, { gutter: false }); wallFace(Fs, 40.5, l, EV);
    for (let k = 0; k < 12; k++) { const c = 2.9 + k * (l - 5.8) / 11;
      sash(Fs, c, 0.9, 1.25, 3.0, 'round', hood, 0, 3); sash(Fs, c - 0.75, 5.2, 0.8, 1.5); sash(Fs, c + 0.75, 5.2, 0.8, 1.5);
      if (c > 30.5 && c < 40) sash(Fs, c, 9.6, 0.8, 1.4, 'round', white); }
    for (const c of [17.4, 52.2]) tbox(Fs, c, 2.8); }
  // ---- NW (Ann St) end: sandstone ground floor, brick storey, brick gable with a niche and sandstone cope
  { const l = E[11].l; wallFace(Fnw, 0, l, EV, { gutter: false });
    sash(Fnw, 3.0, 1.3, 1.5, 1.7, 'flat', hood); sash(Fnw, l - 3.0, 1.3, 1.5, 1.7, 'flat', hood); sash(Fnw, l / 2, 0.9, 0.9, 2.5, 'round', hood);
    sash(Fnw, 3.0, 5.2, 0.9, 1.5); sash(Fnw, l - 3.0, 5.2, 0.9, 1.5); sash(Fnw, l / 2, 5.2, 1.0, 1.5);
    const hw = l / 2, ya = EV, yr = 14.0, rs = (yr - ya) / hw, gu = (y) => (y - ya) / rs;   // [L177] tall brick gable (apex 14 m) standing as a parapet above the 11.8 m ridge; gu = half-width of the gable's clear brick at height y
    const gv = (u, y, d) => P3(Fnw, u, d, Y(y));
    M.tri(brick, gv(0, ya, 0), gv(l, ya, 0), gv(hw, yr, 0), nOf(Fnw));
    M.tri(brickD, gv(0, ya, -0.3), gv(hw, yr, -0.3), gv(l, ya, -0.3), [-nOf(Fnw)[0], 0, -nOf(Fnw)[2]]);   // back-fill so the parapet is not hollow
    M.box(belt, Fnw, 0, l, 0, 0.1, Y(ya - 0.18), Y(ya), { top: false });
    rake(M, belt, Fnw, 0, Y(ya), hw, Y(yr), 0.24, -0.3, 0.12); rake(M, belt, Fnw, l, Y(ya), hw, Y(yr), 0.24, -0.3, 0.12);
    M.box(belt, Fnw, hw - 0.22, hw + 0.22, -0.3, 0.16, Y(yr - 0.02), Y(yr + 0.3));   // apex cap
    // sandstone string courses across the gable (broken at the niche)
    for (const y of [ya + 1.3, ya + 2.6]) { const e = gu(y) - 0.3; if (e > 0.5) for (const [a, b] of [[hw - e, hw - 0.85], [hw + 0.85, hw + e]]) if (b - a > 0.2) M.box(belt, Fnw, a, b, 0, 0.1, Y(y), Y(y + 0.14), { top: false }); }
    // the statue niche [L177]: stone surround (two quoin posts + lintel), recessed-looking carved panel, pointed hood with a corbel below, no figure
    const nc = ya + 3.0;
    M.box(belt, Fnw, hw - 0.3, hw + 0.3, 0, 0.14, Y(nc - 1.05), Y(nc - 0.8));                                    // corbel
    M.box(belt, Fnw, hw - 0.62, hw - 0.44, 0, 0.1, Y(nc - 0.8), Y(nc + 0.6)); M.box(belt, Fnw, hw + 0.44, hw + 0.62, 0, 0.1, Y(nc - 0.8), Y(nc + 0.6));   // quoins
    M.quad(carve, gv(hw - 0.35, nc - 0.75, 0.1), gv(hw + 0.35, nc - 0.75, 0.1), gv(hw + 0.35, nc + 0.45, 0.1), gv(hw - 0.35, nc + 0.45, 0.1), nOf(Fnw));
    M.box(hood, Fnw, hw - 0.7, hw + 0.7, 0, 0.16, Y(nc + 0.6), Y(nc + 0.78));                                       // hood lintel
    rake(M, hood, Fnw, hw - 0.62, Y(nc + 0.78), hw, Y(nc + 1.3), 0.17, 0.0, 0.16); rake(M, hood, Fnw, hw + 0.62, Y(nc + 0.78), hw, Y(nc + 1.3), 0.17, 0.0, 0.16);
    M.box(hood, Fnw, hw - 0.07, hw + 0.07, 0, 0.18, Y(nc + 1.3), Y(nc + 1.5));                                      // finial
    M.quad(glD, gv(hw - 0.05, yr - 1.5, 0.1), gv(hw + 0.05, yr - 1.5, 0.1), gv(hw + 0.05, yr - 0.7, 0.1), gv(hw - 0.05, yr - 0.7, 0.1), nOf(Fnw)); }
  // ---- NE face of the long wing (courtyard): sandstone sashes and a big arched window, brick storey with half-timbered boxes
  { const l = E[10].l; wallFace(Fne, 0, l, EV);
    for (const c of [3.4, 7.4, 16.8, 21.0, 25.2]) sash(Fne, c, 1.0, 1.1, 2.3, 'flat', hood);
    sash(Fne, 12.0, 0.9, 2.6, 3.5, 'round', hood);
    for (const c of [6.4, 14.0, 23.2]) tbox(Fne, c, 3.4); for (const c of [10.2, 18.6, 27.0]) sash(Fne, c, 5.2, 0.9, 1.5); }
  // ---- NE face of the SE wing (u 40.8..61.7) with the cloister bay
  { const l = E[4].l; wallFace(Fne2, 0, l, EV);
    for (const c of [2.4, 13.0, 18.0]) sash(Fne2, c, 1.0, 1.1, 2.3, 'flat', hood);
    for (const c of [13.6, 18.6]) tbox(Fne2, c, 3.2); sash(Fne2, 2.4, 5.2, 0.9, 1.5); sash(Fne2, 9.8, 5.2, 0.9, 1.5);
    // cloister bay (single storey, gabled, pointed Gothic opening on a shallow dark recess)
    const sb = 7.4, Fb = frame(Fne2.w(sb, 0), [Fne2.v[0], Fne2.v[1]]);
    M.box(stone, Fb, 0, 2.6, -1.9, 1.9, Y(0.7), Y(4.6), { top: false }); M.box(plinthK, Fb, -0.05, 2.65, -1.95, 1.95, base, Y(0.7));
    const gt = gabSolid(M, roofK, soff, belt, Fb, -0.1, 2.7, -1.9, 1.9, Y(4.6), Y(6.9), 0.2);
    M.tri(stone, gt[1][0], gt[1][1], gt[1][2], [Fb.u[0], 0, Fb.u[1]]);
    const Fg = foF(Fb.w(2.6, 0), [Fb.u[0], Fb.u[1]]);
    M.arch(hood, P3(Fg, 0, 0, Y(0.2)), Fg.u, Fg.v, 2.2, 3.9, 'pointed', 0.03, 4); M.arch(MARTIN_INT, P3(Fg, 0, 0, Y(0.3)), Fg.u, Fg.v, 1.6, 3.5, 'pointed', 0.07, 4);
    for (const sg of [-1, 1]) { M.box(belt, Fb, 0, 2.7, sg * 1.9 - 0.05, sg * 1.9 + 0.05, Y(4.5), Y(4.7), { top: false }); } }
  // ---- SE end (Adelaide St side) and the arm's NW face: banded, round-arched ground windows over paired sashes
  { const l = E[1].l, sEnd = 20.8; wallFace(Fse, 0, sEnd, 7.5, { gutter: false });
    for (const c of [3.2, 8.6, 14.0, 19.0]) { sash(Fse, c, 0.9, 1.25, 3.0, 'round', hood); sash(Fse, c, 5.2, 0.9, 1.5); }
    const l3 = E[3].l; wallFace(Fan, 6.57, l3, 7.5, { gutter: false });
    for (const c of [8.6, 12.2]) { sash(Fan, c, 0.9, 1.25, 3.0, 'round', hood); sash(Fan, c, 5.2, 0.9, 1.5); }
    void l; }
  // ---- tower: crown, balcony, portal. stub block (T2) on edge 8 (the NE end, d 22), side faces edges 7 / 9, low T1 faces edges 5 / 6
  { const F5 = FR(5), F6 = FR(6), F7 = FR(7), F8 = FR(8), F9 = FR(9);
    wallFace(F5, 0, E[5].l, 12.0, { gutter: false }); wallFace(F6, 0, E[6].l, 12.0, { gutter: false });
    wallFace(F7, 0, E[7].l, 13.5, { gutter: false }); wallFace(F9, 0, E[9].l, 13.5, { gutter: false });
    wallFace(F8, 0, E[8].l, 13.5, { gutter: false });
    for (const c of [2.5]) { sash(F6, c, 1.0, 1.0, 2.3, 'flat', hood); sash(F6, c, 5.2, 0.9, 1.5); sash(F6, c, 9.6, 0.8, 1.4, 'round', white); }
    sash(F7, 2.8, 5.2, 0.9, 1.5); sash(F7, 2.8, 9.6, 0.8, 1.4, 'round', white); sash(F9, 3.4, 1.0, 0.7, 2.2, 'round', hood); sash(F9, 3.4, 5.2, 0.9, 1.5); sash(F9, 3.4, 9.6, 0.8, 1.4, 'round', white);
    const l8 = E[8].l, c8 = l8 / 2;
    // entry portal: hood arch (stone), recessed double doors (oxblood), carved panel above, three steps, small tin canopy
    M.arch(belt, P3(F8, c8, 0, Y(0)), F8.u, F8.v, 3.5, 3.9, 'round', 0.03, 4); M.arch(MARTIN_INT, P3(F8, c8, 0, Y(0)), F8.u, F8.v, 3.0, 3.4, 'round', 0.06, 4);
    M.arch(door, P3(F8, c8, 0, Y(0)), F8.u, F8.v, 2.5, 2.55, 'flat', 0.09, 3);
    for (const sg of [-1, 1]) M.box(belt, F8, c8 + sg * 1.62 - 0.1, c8 + sg * 1.62 + 0.1, 0, 0.12, Y(0), Y(2.6), { top: false });
    for (let i = 0; i < 3; i++) M.box(stone, F8, c8 - 1.9 - i * 0.1, c8 + 1.9 + i * 0.1, 0, 0.35 * (3 - i), base, Y(-0.15 * i));
    M.quad(carve, P3(F8, c8 - 0.8, 0.09, Y(4.15)), P3(F8, c8 + 0.8, 0.09, Y(4.15)), P3(F8, c8 + 0.8, 0.09, Y(4.95)), P3(F8, c8 - 0.8, 0.09, Y(4.95)), nOf(F8));
    sash(F8, 0.9, 1.1, 0.5, 2.2, 'round', hood); sash(F8, l8 - 0.9, 1.1, 0.5, 2.2, 'round', hood);
    // balcony: sandstone corbel box, open iron balustrade, arched French door above
    M.box(belt, F8, c8 - 1.15, c8 + 1.15, 0, 0.55, Y(4.45), Y(5.1)); balus(M, iron, F8, c8 - 1.15, c8 + 1.15, 0.5, Y(5.1), 0.95, 0.3, 0.05);
    M.arch(white, P3(F8, c8, 0, Y(5.1) - 0.1), F8.u, F8.v, 1.3, 2.7, 'round', 0.025, 3); M.arch(gl, P3(F8, c8, 0, Y(5.1)), F8.u, F8.v, 1.0, 2.4, 'round', 0.06, 3);
    glBars(M, white, P3(F8, c8, 0, Y(5.1)), F8.u, F8.v, 1.0, 2.4, 1, 2, 0.075, 0.04, 1.9);
    const cp = [P3(F8, c8 - 0.8, 0.1, Y(3.95)), P3(F8, c8 + 0.8, 0.1, Y(3.95)), P3(F8, c8 + 0.8, 0.95, Y(3.6)), P3(F8, c8 - 0.8, 0.95, Y(3.6))];
    M.quad(canopy, cp[0], cp[1], cp[2], cp[3], [0, 1, 0]);
    // crown: blind arcade of five round arches (darker brick), corbel course, parapet with coping, small stepped pinnacle
    for (let i = 0; i < 5; i++) { const c = 0.85 + i * (l8 - 1.7) / 4; M.arch(brickD, P3(F8, c, 0, Y(9.3)), F8.u, F8.v, 0.75, 1.9, 'round', 0.08, 3); M.arch(MARTIN_INT, P3(F8, c, 0, Y(9.45)), F8.u, F8.v, 0.4, 1.4, 'round', 0.1, 3); }
    M.box(belt, F8, 0, l8, 0, 0.18, Y(11.3), Y(11.65)); M.box(belt, F8, -0.05, l8 + 0.05, -0.05, 0.14, Y(13.35), Y(13.6));
    for (const [Fx, ll] of [[F7, E[7].l], [F9, E[9].l]]) { M.box(belt, Fx, 0, ll, 0, 0.18, Y(11.3), Y(11.65), { top: false }); M.box(belt, Fx, -0.05, ll + 0.05, -0.05, 0.14, Y(13.35), Y(13.6), { top: false }); }
    M.box(brick, F8, c8 - 0.6, c8 + 0.6, -0.05, 0.4, Y(13.6), Y(14.9)); M.box(belt, F8, c8 - 0.7, c8 + 0.7, -0.1, 0.45, Y(14.9), Y(15.15));
    // brick chimney on the NW side of the crown
    { const q = F9.w(7.0, -0.9), Fc = frame(q, F9.u); M.box(brick, Fc, -0.4, 0.4, -0.4, 0.4, Y(13.5), Y(19.4), { top: false }); M.box(belt, Fc, -0.55, 0.55, -0.55, 0.55, Y(19.4), Y(19.7)); }
    // flat roofs of the two tower blocks, set on the wall tops
    const cap1 = [F.w(30.12, -0.05), F.w(40.5, -0.05), F.w(40.6, -16.3), F.w(35.5, -16.3), F.w(35.5, -14.2), F.w(30.12, -14.2)];
    M.cap(flatK, cap1, Y(12.0), true); M.cap(flatK, [F.w(30.12, -14.2), F.w(35.45, -14.2), F.w(35.4, -22.0), F.w(30.1, -22.0)], Y(13.5), true);
    // tower walls above the wings (NW face towards the Ann St wing, SE face towards the SE wing)
    M.quad(brick, P3(F, 30.1, -0.05, Y(EV)), P3(F, 30.1, -14.2, Y(EV)), P3(F, 30.1, -14.2, Y(12.0)), P3(F, 30.1, -0.05, Y(12.0)), [-F.u[0], 0, -F.u[1]]);
    M.quad(brick, P3(F, 40.5, -0.05, Y(EV)), P3(F, 40.5, -13.3, Y(EV)), P3(F, 40.5, -13.3, Y(12.0)), P3(F, 40.5, -0.05, Y(12.0)), [F.u[0], 0, F.u[1]]);
  }
  // ---- roofs: tile; wing 1 gabled to the Ann St end, wing 2 hipped, the arm gabled behind the rotunda
  gabSolid(M, roofK, soff, belt, F, 0.3, 30.1, -14.1, 0, Y(EV), Y(11.8), 0.3);
  hipSolid(M, roofK, soff, F, 40.5, 70.4, -13.4, 0, Y(EV), Y(11.8), 0.35);
  const Fa = frame(F.w(66.0, 0), [-F.v[0], -F.v[1]]);
  { const gt = gabSolid(M, roofK, soff, belt, Fa, 7.5, 20.8, -4.4, 4.4, Y(7.5), Y(11.0), 0.35);
    M.fan(brick, [P3(Fa, 20.8, -4.4, Y(6.2)), P3(Fa, 20.8, 4.4, Y(6.2)), P3(Fa, 20.8, 4.4, Y(7.5)), gt[1][2], P3(Fa, 20.8, -4.4, Y(7.5))], [Fa.u[0], 0, Fa.u[1]]);
  }
  // ---- rotunda: octagonal sandstone drum, three tall round-arched windows between piers, stepped turret and conical tile roof
  { const th = Math.atan2(-F.v[1], -F.v[0]), RR = 4.75, ap = RR * Math.cos(Math.PI / 8), cc = F.w(66.0, -22.8), rot = th - Math.PI / 8;
    M.cylinder(plinthK, cc[0], cc[1], RR, RR, base, Y(0.7), 8, false, rot); M.cylinder(stone, cc[0], cc[1], RR, RR, Y(0.7), Y(6.0), 8, false, rot);
    M.cylinder(belt, cc[0], cc[1], RR + 0.1, RR + 0.1, Y(6.0), Y(6.35), 8, true, rot);
    M.cylinder(belt, cc[0], cc[1], RR + 0.08, RR + 0.08, Y(4.2), Y(4.4), 8, false, rot);
    const face = (k) => { const a = th + k * Math.PI / 4, n = [Math.cos(a), Math.sin(a)]; return foF([cc[0] + n[0] * ap, cc[1] + n[1] * ap], n); };
    for (const k of [-1, 0, 1]) { const Fd = face(k);
      M.arch(hood, P3(Fd, 0, 0, Y(1.2)), Fd.u, Fd.v, 2.1, 4.1, 'round', 0.03, 4);
      M.arch(glD, P3(Fd, 0, 0, Y(1.3)), Fd.u, Fd.v, 1.8, 3.9, 'round', 0.06, 4);
      M.arch(gl, P3(Fd, 0, 0, Y(1.3)), Fd.u, Fd.v, 1.7, 1.5, 'flat', 0.075, 3); glBars(M, white, P3(Fd, 0, 0, Y(1.3)), Fd.u, Fd.v, 1.7, 1.5, 1, 1, 0.09, 0.05, 1.5); }
    for (const k of [-1.5, -0.5, 0.5, 1.5]) { const a = th + k * Math.PI / 4, n = [Math.cos(a), Math.sin(a)], q = [cc[0] + n[0] * RR, cc[1] + n[1] * RR], Fp = foF(q, n);
      M.box(belt, Fp, -0.42, 0.42, -0.05, 0.2, Y(0.7), Y(5.85), { top: false }); M.box(carve, Fp, -0.46, 0.46, -0.05, 0.26, Y(5.85), Y(6.1)); }
    M.cylinder(stone, cc[0], cc[1], 2.5, 2.4, Y(6.35), Y(8.4), 8, true, rot);
    for (const k of [-1, 1]) { const a = th + k * Math.PI / 4, n = [Math.cos(a), Math.sin(a)], Fd = foF([cc[0] + n[0] * 2.45 * Math.cos(Math.PI / 8), cc[1] + n[1] * 2.45 * Math.cos(Math.PI / 8)], n); sash(Fd, 0, 6.9, 0.8, 1.1, 'flat', white, 0, 3); }
    M.cylinder(belt, cc[0], cc[1], 2.6, 2.6, Y(8.4), Y(8.6), 8, true, rot);
    M.cylinder(roofK, cc[0], cc[1], 3.0, 0.06, Y(8.6), Y(10.9), 8, false, rot); M.cylinder(iron, cc[0], cc[1], 0.06, 0.04, Y(10.9), Y(11.9), 4, false);
    twoSided(M, roofK); }
  return { key, name, ids, M };
}

// ---- Ballow Chambers (Lange Powell 1924-26, QHR 600164; 121 Wickham Tce). [S] QHR/Wikipedia + Commons ballow_2020_01/02: three storeys to a 13.8 m parapet (NOT the map's 20 m 6-storey slab), banded dark
// face brick with cream-rendered quoin strips and string courses, a central three-arch peach porch (stair, piers, a balcony with balusters on modillion brackets), terracotta soldier hoods, lattice fanlights,
// a dentilled cornice and a balustraded parapet. The east flank (plaza side) is plain dark brick with a continuous cream hood at each floor. Front = ring edge 7 (19.47 m, outward bearing ~162), frame Fo at
// vertex 7 (west end), u runs east. Datum Yd = the pavement at the front centre (the map y0 is a DEM mean with building bumps in it). Name frieze band and plaques left blank (no lettering).
function ballowChambers(L, byId) {
  const M = meshSet(), ids = new Set(), key = 'ballow_chambers', name = 'Ballow Chambers (121 Wickham Tce)';
  const R0 = (byId.get(187141408) || [])[0];
  if (!R0 || R0.ring.length !== 10) return { key, name, ids, M };
  const ring = R0.ring, E = edgesOf(ring); if (E.length !== 10) return { key, name, ids, M };
  const e7 = E[7], WF = e7.l; if (Math.abs(WF - 19.47) > 0.6 || e7.n[1] < 0.8) return { key, name, ids, M };   // unexpected outline / winding: keep the placeholder
  ids.add(R0.id);
  const brickF = KEYS.brick('#886850'), brickS = KEYS.brick('#6c4c3c'), cream = KEYS.render('#e0c8a0'), peach = KEYS.render('#dcc09a'), peachS = KEYS.render('#c8a47c'), hoodK = KEYS.brick('#a8604e');
  const awn = KEYS.matte('#e2d6bc'), frameK = KEYS.render('#e8e2d4'), doorK = KEYS.matte('#3a4a40'), backK = KEYS.brick('#8a4a3c'), dkB = KEYS.matte('#5a4a40'), flatK = KEYS.roofM('#8c8a86'), gl = KEYS.glass;
  const Yd = 38.55, Y = (h) => Yd + h, base = Yd - 2.2;
  const Fo = foF(ring[7], e7.n), F6 = foF(ring[6], E[6].n), F8 = foF(ring[8], E[8].n), l6 = E[6].l, l8 = E[8].l;
  const cS = WF / 2, cols = [3.13, 6.77, 9.73, 12.69, 16.33];
  const strip = (Fo2, s0, s1, y0, y1, k, d = 0.04) => panel(M, k, Fo2, s0, s1, d, Y(y0), Y(y1));
  // walls: dark face brick on the front, redder brick on the flanks and returns; flat roof behind the parapet
  for (const e of E) { const k = e === e7 ? brickF : brickS, n3 = [e.n[0], 0, e.n[1]]; M.quad(k, [e.a[0], base, e.a[1]], [e.b[0], base, e.b[1]], [e.b[0], Y(13.5), e.b[1]], [e.a[0], Y(13.5), e.a[1]], n3); }
  M.cap(flatK, ring, Y(13.8), true);
  band(M, cream, ring, Y(13.5), 0.3, 0.1);                       // coping
  band(M, cream, ring, Y(11.95), 0.15, 0.55); band(M, cream, ring, Y(12.1), 0.45, 0.65);   // cornice bed + fascia, returns round the whole plan
  for (let s = 0.3; s < WF - 0.2; s += 0.34) M.box(cream, Fo, s, s + 0.18, 0, 0.3, Y(11.7), Y(11.95), { top: false, bottom: true });   // dentils
  for (const [F, lo, hi] of [[F8, 0.15, 0.85], [F6, l6 - 0.85, l6 - 0.15]]) for (let s = lo; s < hi; s += 0.34) M.box(cream, F, s, s + 0.18, 0, 0.3, Y(11.7), Y(11.95), { top: false, bottom: true });
  // plinth and string courses (0.1 proud) across the front
  M.box(cream, Fo, 0, WF, 0, 0.08, Y(0), Y(0.26), { top: false });
  for (const [a, b] of [[6.78, 7.15], [8.95, 9.35], [10.9, 11.2]]) M.box(cream, Fo, 0, WF, 0, 0.1, Y(a), Y(b), { top: false });
  // quoin strips at both corners (flush, wrapping 0.25 m onto the flanks) and pier strips between the F1 windows
  for (let y = 0.3; y + 0.32 <= 13.5; y += 0.63) {
    strip(Fo, 0, 1.25, y, y + 0.32, cream); strip(Fo, WF - 1.25, WF, y, y + 0.32, cream);
    panel(M, cream, F6, l6 - 0.25, l6, 0.04, Y(y), Y(y + 0.32)); panel(M, cream, F8, 0, 0.25, 0.04, Y(y), Y(y + 0.32));
  }
  for (const c of [(cols[1] + cols[2]) / 2, (cols[2] + cols[3]) / 2]) for (let y = 5.35; y + 0.28 <= 6.7; y += 0.34) strip(Fo, c - 0.75, c + 0.75, y, y + 0.28, cream);
  // front windows: cream frame, glass, bars; fanlights over the first and second floor; terracotta hoods
  const fwin = (s, y, w, h, gk, bv, bh) => {
    M.arch(frameK, P3(Fo, s, 0, Y(y - 0.06)), Fo.u, Fo.v, w + 0.24, h + 0.12, 'flat', 0.025);
    M.arch(gk, P3(Fo, s, 0, Y(y)), Fo.u, Fo.v, w, h, 'flat', 0.06);
    glBars(M, frameK, P3(Fo, s, 0, Y(y)), Fo.u, Fo.v, w, h, bv, bh, 0.14, 0.05);
  };
  const fan = (s, y) => {
    M.arch(frameK, P3(Fo, s, 0, Y(y - 0.06)), Fo.u, Fo.v, 1.5, 0.47, 'flat', 0.025);
    M.arch(BALLOW_INT, P3(Fo, s, 0, Y(y)), Fo.u, Fo.v, 1.35, 0.35, 'flat', 0.05);
    glBars(M, frameK, P3(Fo, s, 0, Y(y)), Fo.u, Fo.v, 1.35, 0.35, 5, 0, 0.13, 0.04);
  };
  for (const s of cols) { fwin(s, 5.4, 1.35, 1.3, gl, 3, 1); fwin(s, 9.35, 1.35, 1.45, gl, 3, 1); fan(s, 7.15); fan(s, 11.2); M.box(hoodK, Fo, s - 0.9, s + 0.9, 0, 0.12, Y(7.55), Y(7.9), { top: false }); }
  for (const s of [cols[0], cols[4]]) {
    M.box(cream, Fo, s - 0.85, s + 0.85, 0, 0.12, Y(0.68), Y(0.94), { top: false });
    fwin(s, 0.95, 1.35, 2.35, gl, 3, 3);
    M.box(hoodK, Fo, s - 0.85, s + 0.85, 0, 0.1, Y(3.4), Y(3.7), { top: false });
  }
  // parapet balustrade panels over the window columns
  for (const s of cols) {
    M.box(cream, Fo, s - 0.7, s + 0.7, 0, 0.08, Y(12.75), Y(12.87), { top: false }); M.box(cream, Fo, s - 0.7, s + 0.7, 0, 0.08, Y(13.2), Y(13.3), { top: false });
    for (let i = 0; i < 7; i++) { const u = s - 0.6 + i * 0.2; M.box(cream, Fo, u - 0.045, u + 0.045, 0, 0.08, Y(12.87), Y(13.2), { top: false }); }
  }
  // porch: four piers 0.8 m proud of the wall, three round arches with deep brick reveals and glazed double doors, floor and three steps
  const piers = [[4.7, 5.83], [7.74, 8.75], [10.71, 11.72], [13.65, 14.8]], arcs = [6.78, 9.73, 12.68];
  for (const [a, b] of piers) { M.box(peach, Fo, a, b, 0, 0.8, Y(-0.3), Y(4.35), { top: false }); M.box(peach, Fo, a - 0.06, b + 0.06, 0, 0.88, Y(2.45), Y(2.6), { top: false }); M.box(peach, Fo, a - 0.06, b + 0.06, 0, 0.86, Y(-0.3), Y(0.4), { top: false }); }
  M.box(peach, Fo, 4.9, 14.6, 0.1, 0.8, Y(-0.3), Y(0.6));
  for (let i = 0; i < 3; i++) M.box(peach, Fo, 4.9, 14.6, 0.8, 1.7 - i * 0.3, Y(-0.3), Y(0.2 + i * 0.2));
  for (const uc of arcs) {
    archSpan(M, peach, peachS, Fo, uc - 0.96, uc + 0.96, 0.8, Y(2.55), Y(4.35), 0.7, 6);
    M.arch(backK, P3(Fo, uc, 0.1, Y(0.6)), Fo.u, Fo.v, 1.92, 2.91, 'round', 0, 6);
    for (const sg of [-1, 1]) panel(M, doorK, Fo, uc + sg * 0.03, uc + sg * 0.72, 0.14, Y(0.65), Y(2.75));
    M.arch(gl, P3(Fo, uc, 0.14, Y(2.8)), Fo.u, Fo.v, 1.2, 0.5, 'flat', 0.02);
    glBars(M, frameK, P3(Fo, uc, 0.14, Y(2.8)), Fo.u, Fo.v, 1.2, 0.5, 3, 0, 0.04, 0.04);
    for (const y of [1.4, 1.75]) for (const sg of [-1, 1]) panel(M, frameK, Fo, uc + sg * (0.03 + 0.05), uc + sg * 0.67, 0.155, Y(y), Y(y + 0.05));   // rails on the leaves
    const seg = 8; for (let i = 0; i < seg; i++) {   // archivolt ring
      const a0 = Math.PI - i / seg * Math.PI, a1 = Math.PI - (i + 1) / seg * Math.PI, R0_ = 0.96, R1 = 1.2;
      const q = (R, a) => P3(Fo, uc + R * Math.cos(a), 0.86, Y(2.55) + R * Math.sin(a));
      M.quad(cream, q(R0_, a0), q(R1, a0), q(R1, a1), q(R0_, a1), nOf(Fo));
    }
  }
  // balcony over the porch: cream slab, modillion brackets, three baluster groups between cream panels
  M.box(peach, Fo, 4.55, 14.95, 0, 1.2, Y(4.35), Y(4.85));
  for (let u = 4.9; u < 14.7; u += 0.65) M.box(cream, Fo, u - 0.125, u + 0.125, 0.86, 1.15, Y(3.95), Y(4.35), { top: false });
  M.box(cream, Fo, 4.55, 14.95, 1.0, 1.2, Y(5.3), Y(5.45));
  for (const [a, b] of [[4.55, 5.9], [7.65, 8.8], [10.65, 11.8], [13.6, 14.95]]) M.box(cream, Fo, a, b, 1.0, 1.2, Y(4.85), Y(5.3));
  for (const uc of arcs) for (let i = -2; i <= 2; i++) M.box(dkB, Fo, uc + i * 0.3 - 0.05, uc + i * 0.3 + 0.05, 1.05, 1.15, Y(4.85), Y(5.3), { top: false });
  // flank windows (matte mid-tone interiors, cream frames), the west return and the east flank; continuous cream hoods with scroll brackets on the east flank
  const fl = (F, s, y, w, h) => {
    M.arch(frameK, P3(F, s, 0, Y(y - 0.06)), F.u, F.v, w + 0.24, h + 0.12, 'flat', 0.025);
    M.arch(BALLOW_INT, P3(F, s, 0, Y(y)), F.u, F.v, w, h, 'flat', 0.05);
    glBars(M, frameK, P3(F, s, 0, Y(y)), F.u, F.v, w, h, 1, 1, 0.065, 0.045);
  };
  const rows = [[0.95, 2.0], [5.0, 2.1], [9.0, 2.0]];
  for (const [y, h] of rows) { for (const s of [1.5, 4.2]) fl(F6, s, y, 1.0, h); for (let s = 1.4; s < l8 - 1.2; s += 2.2) fl(F8, s, y, 1.0, h); }
  for (const yh of [3.5, 7.5, 11.2]) {
    const A = (u, v, y) => P3(F8, u, v, Y(y)), n3 = [F8.v[0], 0, F8.v[1]], t = 0.06, dr = 0.4, pr = 1.1;
    M.quad(awn, A(0, 0, yh), A(l8, 0, yh), A(l8, pr, yh - dr), A(0, pr, yh - dr), [0, 1, 0]);
    M.quad(awn, A(0, 0, yh - t), A(l8, 0, yh - t), A(l8, pr, yh - dr - t), A(0, pr, yh - dr - t), [0, -1, 0]);
    M.quad(awn, A(0, pr, yh - dr), A(l8, pr, yh - dr), A(l8, pr, yh - dr - t), A(0, pr, yh - dr - t), n3);
    for (const u of [0, l8]) M.quad(awn, A(u, 0, yh), A(u, pr, yh - dr), A(u, pr, yh - dr - t), A(u, 0, yh - t), [u ? F8.u[0] : -F8.u[0], 0, u ? F8.u[1] : -F8.u[1]]);
    for (let u = 2.5; u < l8 - 1; u += 2.2) for (const du of [-0.55, 0.55]) {   // thin scroll brackets: a triangular plate under the hood
      const p0 = A(u + du, 0, yh - 0.06), p1 = A(u + du, pr - 0.05, yh - dr - t - 0.02), p2 = A(u + du, 0, yh - 0.85);
      M.tri(awn, p0, p1, p2, F8.u ? [F8.u[0], 0, F8.u[1]] : undefined); M.tri(awn, p0, p1, p2, [-F8.u[0], 0, -F8.u[1]]);
    }
  }
  return { key, name, ids, M };
}

// ---- Lister House (Raymond C Nowland for J I Green & Son 1930, QHR 600171-class; 79 Wickham Tce, the Brisbane Clinic). [S] QHR/Wikipedia + Commons "Lister House, Wickham Terrace, 2015" (landscape and portrait):
// a two-storey face-brick building (plus basement) between Inchcolm (east, front 2.4 m further forward) and a party wall to the west. Front = ring edge 1 (10.32 m, bearing ~174), frame Fo at ring[1], u runs east.
// Dark maroon face brick with cream-rendered alternating quoins at both corners, an arched entry in a stepped keyed render surround (crest above, a lamp each side, a deeply recessed timber door under a fanlight),
// two arched ground windows with exaggerated keystones and iron grilles, three upper windows in moulded render frames, a heavy rendered cornice and a hipped tile roof behind. No awning, no lettering.
// Flanks are party walls (west) / Inchcolm's wall (east), so only the front and the (enclosed) back are drawn. Datum Yd = the pavement at the front centre (the map y0 is a DEM mean with building bumps in it).
function listerHouse(L, byId) {
  const M = meshSet(), ids = new Set(), key = 'lister_house', name = 'Lister House (79 Wickham Tce)';
  const R0 = (byId.get(186994808) || [])[0];
  if (!R0 || R0.ring.length !== 4) return { key, name, ids, M };
  const ring = R0.ring, E = edgesOf(ring); if (E.length !== 4) return { key, name, ids, M };
  const WF = E[1].l; if (Math.abs(WF - 10.32) > 0.3 || E[1].n[1] < 0.8) return { key, name, ids, M };   // unexpected outline / winding: keep the placeholder
  ids.add(R0.id);
  const brick = KEYS.brick('#684838'), cream = KEYS.render('#e6e0cc'), crest = KEYS.render('#d2c8a6'), tileK = KEYS.matte('#52302a'), tileA = KEYS.matte('#472a24'), tileL = KEYS.matte('#44302c'), flatK = KEYS.roofM('#5a5450'), gl = KEYS.glass;
  const sash = KEYS.matte('#4a6a58'), blind = KEYS.matte('#9ab8a0'), lampK = KEYS.matte('#5a8068'), backK = KEYS.matte('#78685a'), leafK = KEYS.timber('#7a5438'), panK = KEYS.timber('#664630'), revK = KEYS.render('#a89878'), floorK = KEYS.granite('#8a8680');
  const Yd = 41.02, Y = (h) => Yd + h, base = Yd - 1.0, Fo = foF(ring[1], E[1].n), nn = nOf(Fo);
  const Q = (k, a, b, c, d, n) => {   // a quad wound to match its normal
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0) M.quad(k, d, c, b, a, n); else M.quad(k, a, b, c, d, n);
  };
  const U = [Fo.u[0], 0, Fo.u[1]], mU = [-Fo.u[0], 0, -Fo.u[1]];
  // reveal of a hole [u0,u1] x [y0,y1] (heights above Yd), depth d: both jambs, sill, and the lintel when flat
  const reveal = (k, u0, u1, y0, y1, d, lintel) => {
    Q(k, P3(Fo, u0, 0, Y(y0)), P3(Fo, u0, -d, Y(y0)), P3(Fo, u0, -d, Y(y1)), P3(Fo, u0, 0, Y(y1)), U);
    Q(k, P3(Fo, u1, 0, Y(y0)), P3(Fo, u1, -d, Y(y0)), P3(Fo, u1, -d, Y(y1)), P3(Fo, u1, 0, Y(y1)), mU);
    Q(k, P3(Fo, u0, 0, Y(y0)), P3(Fo, u1, 0, Y(y0)), P3(Fo, u1, -d, Y(y0)), P3(Fo, u0, -d, Y(y0)), [0, 1, 0]);
    if (lintel) Q(k, P3(Fo, u0, 0, Y(y1)), P3(Fo, u1, 0, Y(y1)), P3(Fo, u1, -d, Y(y1)), P3(Fo, u0, -d, Y(y1)), [0, -1, 0]);
  };
  // the front wall: brick below the cornice with rectangular holes (u0,u1,y0,y1)
  const upW = [2.42, 5.16, 7.90], grW = [2.31, 8.01], dC = 5.2;
  const holes = [[dC - 0.73, dC + 0.73, 0.44, 3.69]];
  for (const c of upW) holes.push([c - 0.53, c + 0.53, 5.5, 7.2]);
  for (const c of grW) holes.push([c - 0.555, c + 0.555, 1.38, 3.53]);
  {
    const ys = new Set([-1.0, 8.0]); for (const h of holes) { ys.add(h[2]); ys.add(h[3]); }
    const yy = [...ys].sort((a, b) => a - b);
    for (let i = 0; i + 1 < yy.length; i++) {
      const a = yy[i], b = yy[i + 1], m = (a + b) / 2; let u = 0;
      for (const h of holes.filter((q) => m > q[2] && m < q[3]).sort((p, q) => p[0] - q[0])) { if (h[0] > u) panel(M, brick, Fo, u, h[0], 0, Y(a), Y(b)); u = h[1]; }
      if (u < WF) panel(M, brick, Fo, u, WF, 0, Y(a), Y(b));
    }
  }
  // back wall (edge 3) plain, roof deck behind the cornice, tile hip over the middle
  { const e = E[3], n3 = [e.n[0], 0, e.n[1]]; M.quad(brick, [e.a[0], base, e.a[1]], [e.b[0], base, e.b[1]], [e.b[0], Y(9.3), e.b[1]], [e.a[0], Y(9.3), e.a[1]], n3); }
  M.cap(flatK, ring, Y(9.3), true);
  {   // hip with true slope normals (M.hip lights every face as flat-up and washes the tile pale)
    const u0 = 1.0, u1 = 9.3, v0 = -7.0, v1 = -0.2, vm = (v0 + v1) / 2, run = Math.min((v1 - v0) / 2, (u1 - u0) / 2), ye = Y(9.42), yr = Y(12.0);
    const c = [P3(Fo, u0, v0, ye), P3(Fo, u1, v0, ye), P3(Fo, u1, v1, ye), P3(Fo, u0, v1, ye)], ra = P3(Fo, u0 + run, vm, yr), rb = P3(Fo, u1 - run, vm, yr);
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cro = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const face = (pts) => { let n = cro(sub(pts[1], pts[0]), sub(pts[2], pts[0])); if (n[1] < 0) n = n.map((x) => -x); const l = Math.hypot(...n); n = n.map((x) => x / l); Q(tileK, pts[0], pts[1], pts[2], pts[pts.length - 1], n); };
    const lp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], bandK = [tileK, tileA, tileK, tileL, tileA, tileK, tileA, tileK];   // weathered tile: flush vertical bands + grey lichen strip
    const banded = (e0, e1, r0, r1, off) => { for (let i = 0; i < 8; i++) { const a = lp(e0, e1, i / 8), b = lp(e0, e1, (i + 1) / 8), d = lp(r0, r1, (i + 1) / 8), e = lp(r0, r1, i / 8); let n = cro(sub(b, a), sub(d, a)); if (n[1] < 0) n = n.map((x) => -x); const l = Math.hypot(...n); Q(bandK[(i + off) % 8], a, b, d, e, n.map((x) => x / l)); } };
    banded(c[0], c[1], ra, rb, 0); banded(c[3], c[2], ra, rb, 3);
    for (const t of [[c[1], c[2], rb], [c[3], c[0], ra]]) { let n = cro(sub(t[1], t[0]), sub(t[2], t[0])); if (n[1] < 0) n = n.map((x) => -x); const l = Math.hypot(...n); const nu = n.map((x) => x / l); M.tri(tileA, t[0], t[1], t[2], nu); M.tri(tileA, t[0], t[2], t[1], nu); }   // both windings: the hip ends were back-face culled, exposing the pale deck as a beige strip
  }
  // plinth, cornice bed, cornice, frieze and cap band across the whole front (flush at both ends, no returns)
  M.box(cream, Fo, 0, WF, 0, 0.06, Y(-0.2), Y(0.44));
  M.box(cream, Fo, 0, WF, 0, 0.12, Y(7.82), Y(8.0), { top: false });
  M.box(cream, Fo, 0, WF, 0, 0.28, Y(8.0), Y(8.35), { bottom: true });
  M.box(cream, Fo, 0, WF, 0, 0.08, Y(8.35), Y(9.2), { top: false });
  M.box(cream, Fo, 0, WF, 0, 0.17, Y(9.2), Y(9.42), { bottom: true });
  // alternating quoins at both corners
  for (let k = 0; k < 9; k++) {
    const y = 0.44 + k * 0.82, w = k % 2 ? 0.85 : 1.05, w2 = k % 2 ? 1.05 : 0.85;
    M.box(cream, Fo, 0, w, 0, 0.04, Y(y), Y(y + 0.72), { top: false }); M.box(cream, Fo, WF - w2, WF, 0, 0.04, Y(y), Y(y + 0.72), { top: false });
  }
  // upper windows: moulded render frame, sill, glass set back 0.1 with lattice head bars and louvre blinds below
  for (const c of upW) {
    reveal(brick, c - 0.53, c + 0.53, 5.5, 7.2, 0.10, true);
    M.box(cream, Fo, c - 0.73, c - 0.53, 0, 0.06, Y(5.4), Y(7.45), { top: false }); M.box(cream, Fo, c + 0.53, c + 0.73, 0, 0.06, Y(5.4), Y(7.45), { top: false });
    M.box(cream, Fo, c - 0.73, c + 0.73, 0, 0.06, Y(7.2), Y(7.45)); M.box(cream, Fo, c - 0.53, c + 0.53, 0, 0.06, Y(5.4), Y(5.5), { top: false });
    M.box(cream, Fo, c - 0.85, c + 0.85, 0, 0.12, Y(5.26), Y(5.4));
    panel(M, gl, Fo, c - 0.53, c + 0.53, -0.1, Y(6.63), Y(7.2));
    panel(M, blind, Fo, c - 0.53, c + 0.53, -0.1, Y(5.5), Y(6.63));
    for (let y = 5.62; y < 6.6; y += 0.16) panel(M, sash, Fo, c - 0.53, c + 0.53, -0.07, Y(y), Y(y + 0.035));
    for (let i = -2; i <= 2; i++) panel(M, sash, Fo, c + i * 0.2 - 0.02, c + i * 0.2 + 0.02, -0.07, Y(6.63), Y(7.2));
    panel(M, sash, Fo, c - 0.53, c + 0.53, -0.07, Y(6.9), Y(6.94)); panel(M, sash, Fo, c - 0.53, c + 0.53, -0.07, Y(6.6), Y(6.7));
  }
  // ground arched windows: render surround with a round head, exaggerated keystone, grille over a dark green back
  const ringArch = (k, uc, ysp, r0, r1, v, seg = 8) => {
    for (let i = 0; i < seg; i++) {
      const a0 = Math.PI - i / seg * Math.PI, a1 = Math.PI - (i + 1) / seg * Math.PI, q = (r, a) => P3(Fo, uc + r * Math.cos(a), v, Y(ysp + r * Math.sin(a)));
      Q(k, q(r0, a0), q(r1, a0), q(r1, a1), q(r0, a1), nn);
    }
  };
  for (const c of grW) {
    const ysp = 3.53 - 0.555, hw = 0.555;
    reveal(brick, c - hw, c + hw, 1.38, ysp, 0.10, false);
    archSpan(M, brick, brick, Fo, c - hw, c + hw, 0, Y(ysp), Y(3.53), 0.10, 6);
    M.arch(LISTER_INT, P3(Fo, c, -0.1, Y(1.38)), Fo.u, Fo.v, 1.11, 2.15, 'round', 0, 6);
    glBars(M, sash, P3(Fo, c, 0, Y(1.38)), Fo.u, Fo.v, 1.11, 2.15, 3, 3, -0.04, 0.04, ysp - 1.38);
    for (const sg of [-1, 1]) panel(M, cream, Fo, c + sg * hw, c + sg * 0.825, 0.05, Y(1.16), Y(ysp));
    panel(M, cream, Fo, c - 0.825, c + 0.825, 0.05, Y(1.16), Y(1.38)); M.box(cream, Fo, c - 0.9, c + 0.9, 0, 0.1, Y(1.06), Y(1.16), { top: false });
    ringArch(cream, c, ysp, hw, 0.825, 0.05);
    Q(cream, P3(Fo, c - 0.15, 0.08, Y(3.53)), P3(Fo, c + 0.15, 0.08, Y(3.53)), P3(Fo, c + 0.25, 0.08, Y(4.27)), P3(Fo, c - 0.25, 0.08, Y(4.27)), nn);
  }
  // entry: recessed 0.9 m (reveals, soffit, floor, back wall, timber leaf, fanlight), stepped keyed surround, crest and lamps
  {
    const hw = 0.73, c = dC, ysp = 3.69 - hw;
    reveal(revK, c - hw, c + hw, 0.44, ysp, 0.9, false);
    archSpan(M, brick, revK, Fo, c - hw, c + hw, 0, Y(ysp), Y(3.69), 0.9, 8);
    Q(floorK, P3(Fo, c - hw, 0, Y(0.44)), P3(Fo, c + hw, 0, Y(0.44)), P3(Fo, c + hw, -0.9, Y(0.44)), P3(Fo, c - hw, -0.9, Y(0.44)), [0, 1, 0]);
    M.arch(backK, P3(Fo, c, -0.9, Y(0.44)), Fo.u, Fo.v, 1.46, 3.25, 'round', 0, 8);
    panel(M, leafK, Fo, c - 0.62, c + 0.62, -0.8, Y(0.44), Y(2.75));
    for (const [a, b] of [[-0.54, -0.04], [0.04, 0.54]]) for (const [y0, y1] of [[0.62, 1.5], [1.62, 2.6]]) panel(M, panK, Fo, c + a, c + b, -0.76, Y(y0), Y(y1));
    M.arch(gl, P3(Fo, c, -0.8, Y(2.75)), Fo.u, Fo.v, 1.24, 0.8, 'round', 0, 6);
    glBars(M, sash, P3(Fo, c, -0.8, Y(2.75)), Fo.u, Fo.v, 1.24, 0.8, 3, 0, 0.03, 0.04, 0.2);
    for (let k = 0; k < 6; k++) {   // alternating long/short jamb blocks
      const y = 0.44 + k * 0.5, w = k % 2 ? 0.45 : 0.63;
      M.box(cream, Fo, c - hw - w, c - hw, 0, 0.09, Y(y), Y(y + 0.46), { top: false }); M.box(cream, Fo, c + hw, c + hw + w, 0, 0.09, Y(y), Y(y + 0.46), { top: false });
    }
    ringArch(cream, c, ysp, hw, 1.36, 0.09, 10);
    M.box(cream, Fo, c - 0.27, c + 0.27, 0, 0.13, Y(3.69), Y(4.5), { top: false });
    M.tri(crest, P3(Fo, c - 0.25, 0.08, Y(5.05)), P3(Fo, c + 0.25, 0.08, Y(4.85)), P3(Fo, c + 0.25, 0.08, Y(5.05)), nn); M.fan(crest, [P3(Fo, c - 0.25, 0.08, Y(5.05)), P3(Fo, c - 0.25, 0.08, Y(4.85)), P3(Fo, c, 0.08, Y(4.62)), P3(Fo, c + 0.25, 0.08, Y(4.85)), P3(Fo, c + 0.25, 0.08, Y(5.05))], nn);
    for (const s of [3.5, 7.0]) { M.box(lampK, Fo, s - 0.05, s + 0.05, 0, 0.07, Y(1.85), Y(3.1), { top: false }); M.box(lampK, Fo, s - 0.14, s + 0.14, 0.07, 0.3, Y(2.55), Y(3.05)); }
  }
  return { key, name, ids, M };
}

const LISTER_INT = KEYS.matte('#5a6e62');   // [L181] Lister House lifted dark-green window backing (dim night glow via profile[6])
const BALLOW_INT = KEYS.matte('#6a5f55');   // [L179] Ballow Chambers mid-tone matte flank / fanlight interiors (dim night glow via profile[6])
const MARTIN_INT = KEYS.matte('#6a6e72');   // [L175] St Martin's House mid-tone matte interiors (dim night glow via profile[6])
const TARA_INT = KEYS.matte('#171410');   // [L148] Tara House dark matte window / shopfront interiors (litGlass lights them dimly via profile[6])
const MOONEY_INT = KEYS.matte('#15120f');   // [L150] Mooneys Building dark matte window interiors (litGlass lights them dimly via profile[6])
const PERK_INT = KEYS.matte('#14100d');   // [L152] Perkins storehouse dark matte window interiors (litGlass lights them dimly via profile[6])
const MARY169_INT = KEYS.matte('#14100d');   // [L154] 169 Mary St dark matte window interiors (litGlass lights them dimly via profile[6])
const CHARL_INT = KEYS.matte('#2a2622');   // [L159] Charlotte House dark matte window interiors (dim night glow via profile[6])
const WATSON_INT = KEYS.matte('#2a2622');   // [L161] Watson Brothers Building dark matte window interiors (dim night glow via profile[6])
const ACME_INT = KEYS.matte('#9c9078');   // [L162] Acme Engineering Works dark matte window interiors (dim night glow via profile[6])
const PAL_INT = KEYS.matte('#8a8e92');   // [L172] Palings Building mid-tone shopfront / door interiors (dim night glow via profile[6])
const TC_INT = KEYS.matte('#8a8e92');   // [L168] Transcontinental Hotel mid-dark grey ground-floor openings (dim night glow via profile[6])
const FAULD_INT = KEYS.matte('#5a5446');   // [L164] Faulding warehouse mid-tone matte window interiors (dim night glow via profile[6])
const TELECOM_INT = KEYS.matte('#14100d');   // [L158] Telecommunications House dark matte window interiors (litGlass lights them dimly via profile[6])
const ROWES_INT = KEYS.matte('#14100d'), ROWES_SHOP = KEYS.matte('#52483c');   // [L156] Rowes / Rothwells dark matte window and shopfront interiors (litGlass lights them dimly via profile[6])
const DEAN_INT = KEYS.matte('#8a969a');   // [L185] The Deanery barred ground-floor / French-door interiors: mid grey-blue by day, dim night glow via profile[6]
const MCD_INT = KEYS.matte('#8a8ea0');   // [L201] McDonnell & East mid grey-blue window interiors (dim night glow via profile[6])
const DH_INT = KEYS.matte('#8a8ea0');   // [L205] Brisbane Dental Hospital window / door interiors: mid grey-blue by day, dim night glow via profile[6]
const BREW_INT = KEYS.matte('#8a8ea0');   // [L202] Queensland Brewery building window / door interiors: mid grey-blue by day, dim night glow via profile[6]
const PERKINS_INT = KEYS.matte('#8a8ea0');   // [L196] Castlemaine Perkins Building mid grey-blue window interiors (dim night glow via profile[6])
const TRUST_INT = KEYS.matte('#8a8ea0');   // [L190] Trustees Chambers French-door leaves: mid grey-lilac by day, dim night glow via profile[6]
const ROW_INT = KEYS.matte('#8a8ea0');   // [L193] Queen St row shopfront / oriel interiors: mid grey-lilac by day, dim night glow via profile[6]
const GLOW_PROFILE = {
  qld_national_bank: ['office', 0.3], treasury: ['office', 0.22], parliament: ['office', 0.25], customs_house: ['office', 0.5], gpo: ['office', 0.25],
  lands_admin: ['office', 0.25], old_state_library: ['office', 0.25], printing_office: ['office', 0.25], harris_terrace: ['office', 0.2], commissariat: ['office', 0.25],
  dpi_building: ['office', 0.25], old_museum: ['office', 0.2], old_gov_house: ['office', 0.2], roma_station: ['office', 0.2],
  st_stephens: ['church', 0.65], st_stephens_chapel: ['church', 0.65], ann_st_presbyterian: ['church', 0.65], st_andrews: ['church', 0.6],
  masonic_temple: ['church', 0.5], st_johns: ['church', 0.65], albert_st_uniting: ['church', 0.65], baptist_city_tabernacle: ['church', 0.6],
  qld_club: ['office', 0.25], mansions: ['office', 0.42], nab_queen: ['office', 0.3],
  naldham_house: ['office', 0.4], mineral_house: ['office', 0.3], tattersalls: ['office', 0.3],
  port_office: ['office', 0.35, 0.95, WARM], metro_arts: ['office', 0.4], naval_offices: ['office', 0.4, 0.95, WARM], spencers_building: ['office', 0.35],
  city_hall: ['office', 0.22], macarthur_chambers: ['office', 0.35], peoples_palace: ['office', 0.4, 0.95, WARM], regent_theatre: ['office', 0.4, 0.95, WARM],
  perry_house: ['office', 0.4, 0.95, WARM], commonwealth_offices: ['office', 0.3], anzac_square_building: ['office', 0.3, 0.95, WARM], manor_apartments: ['office', 0.4, 0.95, WARM],
  shell_house: ['office', 0.35, 0.95, WARM], colonial_mutual: ['office', 0.6, 0.95, WARM],
  brisbane_synagogue: ['church', 0.65], bank_nsw: ['office', 0.35, 0.95, WARM],
  craigston: ['office', 0.5, 0.95, WARM], webber_house: ['office', 0.55, 0.95, WARM],
  church_house: ['office', 0.4, 0.95, WARM], inchcolm: ['office', 0.45, 0.95, WARM], wickham_house: ['office', 0.5, 0.95, WARM], orient_hotel: ['office', 0.5, 1.5, ORIENT_WARM, 0.12, 0.6], treasury_hotel: ['office', 0.45, 0.95, WARM], hunters_buildings: ['office', 0.5, 0.95, WARM, 0.2], theosophical: ['office', 0.45, 0.95, WARM],
  john_mills_himself: ['office', 0.5, 0.95, WARM, 0.2],
  st_lukes: ['church', 0.7],
  smellies_building: ['office', 0.4, 0.95, WARM, 0.2],
  catholic_centre: ['office', 0.4, 0.95, WARM, 0.2],
  exchange_hotel: ['office', 0.5, 0.95, WARM, 0.2],
  victory_hotel: ['office', 0.5, 0.95, WARM, 0.2],
  youngs_building: ['office', 0.5, 0.95, WARM, 0.2],
  r_martin_co_building: ['office', 0.4, 0.95, WARM, 0.2],
  embassy_hotel: ['office', 0.5, 0.95, WARM, 0.2],
  invicta_house: ['office', 0.5, 0.95, WARM, 0.2],
  pioneer_house: ['office', 0.5, 0.95, WARM, 0.2],
  heckelmanns_building: ['office', 0.5, 0.95, WARM, 0.2, undefined, [HECK_INT, 0.12]],
  henry_box_building: ['office', 0.45, 0.95, WARM, 0.2, undefined, [BOX_INT, 0.35]],
  palings_building: ['office', 0.3, 0.22, WARM, 0.2, 0.8, [PAL_INT, 0.12]],   // [L177] lunettes dimmer + varied (were flat saturated yellow); shopfront lit via xglow
  ballow_chambers: ['office', 0.4, 0.3, [[1.0, 0.84, 0.62], [0.9, 0.86, 0.78], [1.0, 0.92, 0.8], [0.82, 0.84, 0.86]], 0.2, 0.9, [BALLOW_INT, 0.08]],   // [L179]
  lister_house: ['office', 0.4, 0.5, WARM, 0.2, undefined, [LISTER_INT, 0.12]],   // [L181]
  st_martins_house: ['office', 0.3, 0.95, WARM, 0.2, undefined, [MARTIN_INT, 0.12]],
  tara_house: ['office', 0.5, 0.95, WARM, 0.2, undefined, [TARA_INT, 0.3]],
  mooneys_building: ['office', 0.5, 0.95, WARM, 0.2, undefined, [MOONEY_INT, 0.3]],
  perkins_storehouse_138: ['office', 0.5, 0.95, WARM, 0.2, undefined, [PERK_INT, 0.32]],
  mary_169_warehouse: ['office', 0.5, 0.95, WARM, 0.2, undefined, [MARY169_INT, 0.3]],
  rowes_rothwells: ['office', 0.5, 0.95, WARM, 0.2, undefined, [ROWES_INT, 0.3]],
  telecommunications_house: ['office', 0.5, 0.95, WARM, 0.2, undefined, [TELECOM_INT, 0.14]],
  charlotte_house: ['office', 0.5, 0.95, WARM, 0.2, undefined, [CHARL_INT, 0.14]],
  watson_brothers_building: ['office', 0.5, 0.95, WARM, 0.2, undefined, [WATSON_INT, 0.12]],
  acme_engineering_works: ['office', 1.0, 0.95, WARM, 0.2, undefined, [ACME_INT, 0.8]],   // [L170] single-storey: every opening lit, matte interiors brighter
  faulding_warehouse: ['office', 0.5, 0.95, WARM, 0.2, undefined, [FAULD_INT, 0.26]],
  transcontinental_hotel: ['office', 0.45, 0.5, ORIENT_WARM, 0.1, 0.8, [TC_INT, 0.3]],   // [L170] French lights dimmer; matte interiors (annex arches + ground openings) share the old dim level (0.55*0.22 ~ 0.12)
  the_deanery: ['office', 0.35, 0.95, WARM, 0.2, undefined, [DEAN_INT, 0.12]],   // [L185]
  trustees_chambers: ['office', 0.35, 0.13, [[1.0, 0.80, 0.55], [0.95, 0.82, 0.62], [1.0, 0.86, 0.68], [0.9, 0.84, 0.74]], 0.2, 0.9, [TRUST_INT, 0.12]],   // [L190] [L195] softer warm-white palette, lower gain
  queen_st_row: ['office', 0.55, 0.24, [[1.0, 0.82, 0.58], [0.96, 0.84, 0.66], [1.0, 0.88, 0.74], [0.9, 0.85, 0.76]], 0.3, 0.9, [ROW_INT, 0.12]],   // [L193]
  castlemaine_perkins: ['office', 0.4, 0.95, WARM, 0.12, undefined, [PERKINS_INT, 0.12]],   // [L196]
  mcdonnell_east_building: ['office', 0.4, 0.95, WARM, 0.2, undefined, [MCD_INT, 0.12]],   // [L201]
  queensland_brewery: ['office', 0.55, 1.5, [[1.0, 0.74, 0.4], [1.0, 0.8, 0.5], [0.96, 0.68, 0.34]], 0.5, undefined, [BREW_INT, 0.75]],   // [L202][L210] warm storey-grouped office light
  brisbane_dental_hospital: ['office', 0.35, 1.0, [[1.0, 0.84, 0.58], [0.98, 0.86, 0.64], [1.0, 0.9, 0.72]], 0.12, undefined, [DH_INT, 0.85]],   // [L205][L210]
  port_office_hotel: ['office', 0.35, 0.5, [[0.55, 0.26, 0.09], [0.5, 0.22, 0.07], [0.6, 0.3, 0.12]], 0.35, 0.5],
};
const hash01 = (str, a, b) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= Math.round(a * 4) * 374761393; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= Math.round(b * 4) * 668265263; h = Math.imul(h ^ (h >>> 15), 2246822519); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
function litGlass(s) {
  const prof = GLOW_PROFILE[s.key]; if (!prof) return;
  const [kind, p] = prof, pos = [], col = [];
  for (const [key, b] of s.M.out) {
    if (!/^glass/.test(key) && !(prof[6] && key === prof[6][0])) continue;
    const P = b.pos, n = P.length / 9, vk = (i) => P[i * 3].toFixed(2) + ',' + P[i * 3 + 1].toFixed(2) + ',' + P[i * 3 + 2].toFixed(2);
    let i = 0;
    while (i < n) {
      let j = i + 1; const seen = new Set([vk(i * 3), vk(i * 3 + 1), vk(i * 3 + 2)]);
      while (j < n) { const t = [vk(j * 3), vk(j * 3 + 1), vk(j * 3 + 2)]; if (!t.some((v) => seen.has(v))) break; t.forEach((v) => seen.add(v)); j++; }
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let k = i * 9; k < j * 9; k += 3) { x0 = Math.min(x0, P[k]); x1 = Math.max(x1, P[k]); y0 = Math.min(y0, P[k + 1]); y1 = Math.max(y1, P[k + 1]); z0 = Math.min(z0, P[k + 2]); z1 = Math.max(z1, P[k + 2]); }
      const w = Math.hypot(x1 - x0, z1 - z0), h = y1 - y0, nm = b.nor, ny = nm[i * 9 + 1], cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const ok = Math.abs(ny) < 0.35 && h >= 1.0 && w <= 3.5 && !(key === 'glass_dark' && h < 1.2) && (kind === 'church' || w < 3.5);
      if (ok) {
        // offices: whole storeys light together (hash by storey), churches: per window
        const sw = prof[4] ?? 0.65, r = kind === 'office' ? hash01(s.key, Math.floor(y0 / 3.4), 0) * sw + hash01(s.key, cx + cz, y0) * (1 - sw) : hash01(s.key, cx + cz * 1.7, y0);
        if (r < p) {
          const pal = kind === 'church' ? STAINED : (prof[3] || OFFICE), c = pal[Math.floor(hash01(s.key + 'c', cx * 1.3 + cz, y0) * pal.length) % pal.length];
          let g = kind === 'church' ? 0.9 : (prof[2] ?? 1.7), cc = c; const off = 0.05;
          if (kind === 'church') { const mix = 0.45 + 0.2 * hash01(s.key + 'm', cx - cz, y0), vary = 0.72 + 0.28 * hash01(s.key + 'v', cx + cz, y0 * 1.3); cc = [c[0] + (AMBER[0] - c[0]) * mix, c[1] + (AMBER[1] - c[1]) * mix, c[2] + (AMBER[2] - c[2]) * mix]; g *= vary; }
          if (kind !== 'church' && prof[5]) g *= (1 - prof[5]) + prof[5] * 2 * hash01(s.key + 'g', cx * 0.7 + cz, y0 * 1.7);
          if (prof[6] && key === prof[6][0]) g *= prof[6][1];
          for (let k = i * 9; k < j * 9; k += 3) {
            const t = Math.floor(k / 9);
            pos.push(P[k] + nm[t * 9] * off, P[k + 1] + nm[t * 9 + 1] * off, P[k + 2] + nm[t * 9 + 2] * off);
            col.push(cc[0] * g, cc[1] * g, cc[2] * g);
          }
        }
      }
      i = j;
    }
  }
  if (s.xglow) { pos.push(...s.xglow.pos); col.push(...s.xglow.col); }   // [L144] a site's own faint extra glow (plain arrays)
  if (pos.length) s.glow = { pos, col };
}

// ---- L61 helpers ----------------------------------------------------------------------------------------------------
// a face of a rectangular plan in frame F: plane axis ('u' | 'v') = c, running a..b along the other axis, outward = sgn x that axis. Returns the outward frame Fo
// (v out, s along the face), its length and a mapper from the run coordinate to s.
function faceFrame(F, axis, c, a, b, sgn) {
  const nr = axis === 'u' ? F.u : F.v, run = axis === 'u' ? F.v : F.u, n = [nr[0] * sgn, nr[1] * sgn], uo = [n[1], -n[0]];
  const along = uo[0] * run[0] + uo[1] * run[1] > 0, r0 = along ? a : b, p = axis === 'u' ? F.w(c, r0) : F.w(r0, c);
  return { Fo: foF(p, n), len: b - a, s: (x) => (along ? x - a : b - x) };
}
// a row of n evenly pitched windows between s0 and s1 on a face
function winRow(M, Fo, s0, s1, y, h, pitch, w, kind, gl, sur, d = 0.03, off = 0.06) {
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), p = (s1 - s0) / n;
  for (let q = 0; q < n; q++) win(M, Fo, s0 + (q + 0.5) * p, d, y, w, h, kind, gl, sur, off);
}

// ---- Perry House / Royal Albert Hotel (C. W. Chambers 1911-13, +1 storey 1923; QHR 600103; Albert / Elizabeth St). [S] QHR/Wikipedia + Commons perry_corner / perry_2015 / perry_top: dark red brick
// piers (corner piers rise as block turrets with a cream fan arch and stepped stripes) between recessed cream render bands with tall narrow windows, a two-storey cream podium of round arches
// (dark mesh infill) under a dark-green coping and a green awning fascia, striped top storey, brick parapet lettered PERRY HOUSE, low grey roof. Frame: O = (507.5, 767.9) the Albert/Elizabeth
// corner, u bearing 49 along Elizabeth St (40.6 m, NW face = side 0), v bearing 139 along Albert St (22.8 m, SW face = side 3). Heights [I] +-2 m: podium 8.6, piers 32.4, parapet 34, turrets 36.
function perryHouse(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const brick = KEYS.brick('#6b2e27'), brickP = KEYS.brick('#5e2822'), cream = KEYS.render('#e8dfc9'), green = KEYS.iron('#2f4a3a'), dkI = KEYS.render('#1c1b19'), roofK = KEYS.iron('#8f969a'), gl = KEYS.glass, dkg = KEYS.dark;
  for (const b of byId.get(140806847) || []) {
    ids.add(b.id);
    const F = frame([507.5, 767.9], dirB(49)), W = 40.6, D = 22.8, Yd = b.y0, base = minG(G, F, W, D) - 0.6, YP = Yd + 34, S = rectSides(F, W, D);
    const R = [F.w(0, 0), F.w(W, 0), F.w(W, D), F.w(0, D)];
    M.wallRing(brick, R, base, YP); M.wallRing(brick, R, YP - 0.45, YP, true); M.cap(roofK, R, YP - 0.45, true); band(M, cream, R, YP - 0.12, 0.12, 0.2);
    M.box(brick, F, 19.3, 34.1, D - 0.1, 25.3, base, Yd + 31);   // rear stair / lift core
    M.box(cream, F, -0.06, W + 0.06, -0.06, D + 0.06, base, Yd + 8.6);   // the cream podium
    M.box(green, F, -0.3, W + 0.3, -0.3, D + 0.3, Yd + 8.6, Yd + 9.0, { bottom: true });   // dark-green coping
    // corner turrets
    for (const cu of [-0.12, W - 2.28]) for (const cv of [-0.12, D - 2.28]) {
      M.box(brickP, F, cu, cu + 2.4, cv, cv + 2.4, Yd + 8.6, Yd + 36);
      for (const [y0, y1] of [[Yd + 34.3, Yd + 34.7], [Yd + 35.0, Yd + 35.4]]) M.box(cream, F, cu - 0.06, cu + 2.46, cv - 0.06, cv + 2.46, y0, y1);
      M.box(cream, F, cu - 0.2, cu + 2.6, cv - 0.2, cv + 2.6, Yd + 36, Yd + 36.35, { bottom: true });
    }
    S.forEach((sd, i) => {
      const { Fo, len } = sd, prim = i === 0 || i === 3, nb = Math.max(1, Math.round((len - 4.8) / 4.4)), pb = (len - 4.8) / nb;
      // recessed cream bands between the turrets, brick piers on the bay lines
      panel(M, cream, Fo, 2.3, len - 2.3, 0.04, Yd + 8.6, Yd + 32.4);
      for (let k = 1; k < nb; k++) { const s = 2.4 + k * pb; M.box(brickP, Fo, s - 0.8, s + 0.8, -0.02, 0.28, Yd + 8.6, Yd + 32.4); }
      for (let k = 0; k < nb; k++) { const s = 2.4 + (k + 0.5) * pb; for (let f = 0; f < 7; f++) win(M, Fo, s, 0.05, Yd + 9.2 + f * 3.4, 1.9, 2.3, 'flat', gl, null, 0.05); }
      // 1923 top storey: stripes, parapet
      for (let j = 0; j < 4; j++) panel(M, j % 2 ? cream : brickP, Fo, 2.3, len - 2.3, 0.1, Yd + 32.4 + j * 0.4, Yd + 32.8 + j * 0.4);
      panel(M, brickP, Fo, 2.3, len - 2.3, 0.1, Yd + 34.0 - 0.0, Yd + 34.0);
      M.box(brickP, Fo, 2.3, len - 2.3, 0, 0.2, Yd + 33.9, Yd + 34.0);
      if (i === 0 || i === 3) letters(M, cream, Fo, len / 2, 0.21, Yd + 33.0, 'PERRY HOUSE', 0.16, 0.16, 0.2);
      // podium: green awning + shopfronts (primary faces), arches
      const na = Math.max(1, Math.round(len / 4.5)), pa = len / na;
      if (prim) {
        M.box(green, Fo, 0, len, 0, 2.6, Yd + 4.4, Yd + 4.8, { bottom: true });
        for (let k = 0; k < na; k++) win(M, Fo, (k + 0.5) * pa, 0.04, Yd + 0.4, pa - 0.7, 3.5, 'flat', dkg, green, 0.05);
        for (let k = 0; k < na; k++) { const s = (k + 0.5) * pa; win(M, Fo, s, 0.05, Yd + 4.95, 3.0, 3.6, 'round', dkI, null, 0.05); M.box(cream, Fo, s - 0.25, s + 0.25, 0, 0.1, Yd + 8.1, Yd + 8.5); }
      } else {
        for (let k = 0; k < na; k++) { const s = (k + 0.5) * pa; win(M, Fo, s, 0.04, Yd + 0.8, 1.4, 2.4, 'flat', dkg, null, 0.05); win(M, Fo, s, 0.04, Yd + 5.0, 1.4, 2.4, 'flat', gl, null, 0.05); }
      }
      // fan arches on the turret faces
      for (const s of [1.2, len - 1.2]) { M.arch(cream, P3(Fo, s, 0.14, Yd + 31.2), Fo.u, Fo.v, 1.9, 2.4, 'round', 0.0); M.arch(dkI, P3(Fo, s, 0.15, Yd + 31.6), Fo.u, Fo.v, 0.7, 0.9, 'round', 0.0); }
    });
    twoSided(M, roofK);
  }
  return { key: 'perry_house', name: 'Perry House / Royal Albert Hotel', ids, M };
}

// ---- Commonwealth Government Offices, 232 Adelaide St (J. S. Murdoch 1933-36, QHR; two of the seven-storey design's wings built). [S] QHR/Wikipedia + Commons cw_adel (Adelaide face front-on) /
// asb_sq (Anzac Square face, attributed [I]): granite plinth, two rusticated sandstone storeys with large steel windows between two arched entries, a band course, four rendered storeys with
// giant pilasters, a top storey behind a balustrade, projecting dentilled cornice; the Anzac Square face is two wings round a recess (open from level 3, arched opening, lift tower behind). The
// map says glass h69 (wrong). Frame: u bearing 318 from the Adelaide corner of the square face (O = ring[0] + 52 along bearing 138), v bearing 48 into the building; faces: Anzac Sq (outward 228, 52 m)
// and Adelaide St (outward 138, 25.3 m). Heights [I]: levels 4.2 / 3.9, cornice 29.4, lift tower +4.6. Recess 21.5-30.5 along the square face, 7 m deep [I].
function commonwealth(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const sand = KEYS.stone('#cfae85'), sand2 = KEYS.stone('#bf9f78'), gran = KEYS.granite('#7d8884'), rend = KEYS.render('#e3d2ae'), corn = KEYS.render('#e6d6b2'), spand = KEYS.render('#d6c4a0'), steel = KEYS.iron('#26332f'), bz = KEYS.timber('#6a5535'), dkI = KEYS.render('#2a2622'), roofK = KEYS.concrete, gl = KEYS.glass, dkg = KEYS.dark;
  for (const b of byId.get(90723941) || []) {
    ids.add(b.id);
    const O = [577.2 + 52 * dirB(138)[0], 305.9 + 52 * dirB(138)[1]], F = frame(O, dirB(318)), W = 52, D = 25.3, Yd = b.y0, base = Math.min(...b.ring.map((p) => G(p[0], p[1]))) - 0.6, YB = Yd + 8.4, YT = Yd + 29.4;
    M.wallRing(sand, b.ring, base, YB); M.cap(roofK, b.ring, YB, true);   // the base walls follow the true ring (rear notch included)
    for (const [a, c, v0, v1] of [[0, 21.5, 0, D], [21.5, 30.5, 7, D], [30.5, W, 0, 6.7], [30.5, 38.5, 6.7, D]]) { M.box(rend, F, a, c, v0, v1, YB, YT); M.cap(roofK, [F.w(a, v0), F.w(c, v0), F.w(c, v1), F.w(a, v1)], YT + 0.03, true); }
    // lift tower behind the recess, with its keyed arch
    { const lt = faceFrame(F, 'v', 7, 22.8, 29.2, -1); M.box(rend, F, 22.8, 29.2, 7, 11.2, YT, YT + 4.6); M.arch(dkI, P3(lt.Fo, 3.2, 0.04, YT + 0.8), lt.Fo.u, lt.Fo.v, 2.4, 3.2, 'round', 0.0); M.box(corn, F, 22.6, 29.4, 6.9, 11.4, YT + 4.6, YT + 4.9, { bottom: true }); }
    const base2 = (fr, ends) => {
      const { Fo, len } = fr;
      panel(M, gran, Fo, 0, len, 0.05, base, Yd + 1.5);
      for (let j = 0; j < 6; j++) panel(M, sand2, Fo, 0, len, 0.03, Yd + 1.7 + j * 1.0, Yd + 1.82 + j * 1.0);
      const e0 = ends ? 4.4 : 0, e1 = ends ? len - 4.4 : len;
      for (const y of [Yd + 1.9, Yd + 5.2]) winRow(M, Fo, e0 + 0.4, e1 - 0.4, y, 2.9, 4.2, 2.3, 'flat', gl, sand2, 0.05, 0.08);
      if (ends) for (const s of [2.2, len - 2.2]) {
        M.arch(sand2, P3(Fo, s, 0.04, Yd + 0.6), Fo.u, Fo.v, 3.8, 5.4, 'round', 0.02); M.arch(dkI, P3(Fo, s, 0.04, Yd + 0.6), Fo.u, Fo.v, 3.0, 4.9, 'round', 0.1); M.arch(bz, P3(Fo, s, 0.04, Yd + 0.6), Fo.u, Fo.v, 2.4, 3.0, 'flat', 0.14);
        for (let t = 0; t < 3; t++) M.box(gran, Fo, s - 1.4, s + 1.4, 0, 0.3 * (3 - t), Yd - 0.3 * (t + 1), Yd - 0.3 * t);
        win(M, Fo, s, 0.04, Yd + 5.4, 1.6, 2.7, 'flat', gl, sand2, 0.08);
      }
      M.box(corn, Fo, -0.05, len + 0.05, 0, 0.35, Yd + 8.1, Yd + 8.5, { bottom: true });   // band course
    };
    const upper = (fr) => {
      const { Fo, len } = fr, nb = Math.max(2, Math.round(len / 4.2)), pb = len / nb;
      for (let k = 0; k <= nb; k++) { const s = k * pb; M.box(corn, Fo, Math.max(-0.05, s - 0.55), Math.min(len + 0.05, s + 0.55), 0, 0.32, YB + 0.1, Yd + 24.0); }
      for (let k = 0; k < nb; k++) {
        const s = (k + 0.5) * pb;
        for (let f = 0; f < 4; f++) { const y = YB + 0.9 + f * 3.9, q = P3(Fo, s, 0, y); win(M, Fo, s, 0.04, y, 1.8, 2.4, 'flat', gl, steel, 0.07); glBars(M, steel, q, Fo.u, Fo.v, 1.8, 2.4, 2, 2, 0.1); if (f < 3) M.box(spand, Fo, s - 0.9, s + 0.9, 0, 0.1, y + 2.8, y + 3.5); }
        win(M, Fo, s, 0.04, Yd + 25.2, 1.8, 2.5, 'flat', dkg, steel, 0.07);
      }
      balus(M, corn, Fo, 0.2, len - 0.2, 0.3, Yd + 24.2, 0.9, 0.5, 0.07);
      M.box(corn, Fo, -0.1, len + 0.1, 0, 0.5, Yd + 23.9, Yd + 24.2, { bottom: true });
      M.box(corn, Fo, -0.25, len + 0.25, 0, 1.5, Yd + 28.6, Yd + 29.4, { bottom: true });
      for (let s = 0.3; s < len - 0.3; s += 0.9) M.box(corn, Fo, s, s + 0.4, 0.4, 1.55, Yd + 28.3, Yd + 28.6, { top: false });
    };
    const adel = faceFrame(F, 'u', 0, 0, D, -1), sq = faceFrame(F, 'v', 0, 0, W, -1);
    base2(adel, true); upper(adel);
    base2(sq, false);
    upper(faceFrame(F, 'v', 0, 0, 21.5, -1)); upper(faceFrame(F, 'v', 0, 30.5, W, -1));
    { const r = faceFrame(F, 'v', 7, 21.5, 30.5, -1);   // the recess back wall: two storeys of windows and the arched opening above the base
      winRow(M, r.Fo, 0.6, 8.4, YB + 0.9, 2.4, 3.0, 1.8, 'flat', gl, steel, 0.05, 0.07); winRow(M, r.Fo, 0.6, 8.4, YB + 4.8, 2.4, 3.0, 1.8, 'flat', gl, steel, 0.05, 0.07);
      M.arch(dkI, P3(r.Fo, 4.5, 0.03, YB + 8.6), r.Fo.u, r.Fo.v, 3.2, 4.4, 'round', 0.0); }
    twoSided(M, roofK);
  }
  return { key: 'commonwealth_offices', name: 'Commonwealth Government Offices', ids, M };
}

// ---- Queensland Government Offices / Anzac Square Building (Murdoch, Leven 1931-60, QHR; Adelaide / Edward / Ann St and Anzac Square). [S] QHR text + Commons asb_adel / asb_sq2: seven storeys round
// courtyards, a two-storey Helidon sandstone podium on granite, five upper storeys in banded cream render with red-brown windows and ochre spandrels, separated by recessed light courts with towers
// behind, copper awning on Adelaide St and part of Edward St, classical balustrade and cornice. Two OSM ids (A 141456051 and B 90723937 'Hotel Adina') drawn as one 65 x 82 m block. Frame:
// O = Edward/Ann corner (456.6, 370.7), u bearing 49 along Ann St (65.2 m), v bearing 139 along Edward St (81.9 m). Faces: side 0 Ann (outward 319), 1 Anzac Sq (49), 2 Adelaide (139), 3 Edward
// (229). Light courts [I]: Edward and Square faces at v 24-30 and 52-58, 8 m deep; Adelaide at u 29-35. Heights [I]: podium 8.6, upper 3.5 x 5, parapet RL 57.3 (+28.5), towers +3.5.
function anzacSquareBuilding(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const sand = KEYS.stone('#c0985f'), gran = KEYS.granite('#7a7266'), cream = KEYS.render('#e6dcbc'), ochre = KEYS.render('#b9a872'), corn = KEYS.render('#e8dfc4'), frm = KEYS.iron('#6c3f36'), cop = KEYS.copper('#7a9484'), roofK = KEYS.concrete, gl = KEYS.glass, dkI = KEYS.render('#2a2622');
  const bs = [...(byId.get(141456051) || []), ...(byId.get(90723937) || [])]; if (!bs.length) return { key: 'anzac_square_building', name: 'Anzac Square Building', ids, M };
  for (const b of bs) ids.add(b.id);
  const F = frame([456.6, 370.7], dirB(49)), W = 65.2, D = 81.9, Yd = 28.8, base = Math.min(...bs.flatMap((b) => b.ring.map((p) => G(p[0], p[1])))) - 0.6, YB = Yd + 8.6, YP = Yd + 28.5, YC = Yd + 26.4;
  const NV = [[24, 30], [52, 58]], NA = [29, 35], dep = 8;
  M.box(gran, F, -0.1, W + 0.1, -0.1, D + 0.1, base, Yd + 1.4);
  M.box(sand, F, 0, W, 0, D, Yd + 1.4, YB, { bottom: false });
  M.cap(roofK, [F.w(0, 0), F.w(W, 0), F.w(W, D), F.w(0, D)], YB + 0.02, true);
  // the upper mass as strips along v, minus the light courts
  const strips = [[0, NV[0][0], 0, W], [NV[0][0], NV[0][1], dep, W - dep], [NV[0][1], NV[1][0], 0, W], [NV[1][0], NV[1][1], dep, W - dep], [NV[1][1], D - dep, 0, W]];
  for (const [v0, v1, u0, u1] of strips) { M.box(cream, F, u0, u1, v0, v1, YB, YP); M.cap(roofK, [F.w(u0, v0), F.w(u1, v0), F.w(u1, v1), F.w(u0, v1)], YP + 0.02, true); }
  for (const [u0, u1] of [[0, NA[0]], [NA[1], W]]) { M.box(cream, F, u0, u1, D - dep, D, YB, YP); M.cap(roofK, [F.w(u0, D - dep), F.w(u1, D - dep), F.w(u1, D), F.w(u0, D)], YP + 0.02, true); }
  M.box(cream, F, NA[0], NA[1], D - dep - 0.01, D - dep + 0.01, YB, YP);
  // towers behind the light courts
  for (const [u0, u1, v0, v1] of [[dep, dep + 5, NV[0][0] + 0.5, NV[0][1] - 0.5], [dep, dep + 5, NV[1][0] + 0.5, NV[1][1] - 0.5], [W - dep - 5, W - dep, NV[0][0] + 0.5, NV[0][1] - 0.5], [W - dep - 5, W - dep, NV[1][0] + 0.5, NV[1][1] - 0.5], [NA[0] + 0.5, NA[1] - 0.5, D - dep - 5, D - dep]]) { M.box(cream, F, u0, u1, v0, v1, YP, YP + 3.5); M.box(corn, F, u0 - 0.15, u1 + 0.15, v0 - 0.15, v1 + 0.15, YP + 3.5, YP + 3.8, { bottom: true }); }
  const podium = (fr, awn) => {
    const { Fo, len } = fr;
    // the site falls away from Ann St: the podium rows follow the street level of each face (granite plinth from the footing up)
    const q = Fo.w(len / 2, 1.5), Gf = Math.min(Yd, Math.max(G(q[0], q[1]), Yd - 6)) + 0.2, y0 = Gf + 1.6;
    panel(M, gran, Fo, 0, len, 0.12, base, Gf + 1.4);
    for (let j = 0; j < 7; j++) if (Gf + 2.0 + j * 1.1 < Yd + 7.5) panel(M, corn, Fo, 0, len, 0.03, Gf + 2.0 + j * 1.1, Gf + 2.1 + j * 1.1);
    for (let y = y0; y + 2.6 < Yd + 7.4; y += 3.4) winRow(M, Fo, 0.5, len - 0.5, y, 2.6, 4.2, 1.9, 'flat', gl, frm, 0.05, 0.07);
    M.box(corn, Fo, -0.05, len + 0.05, 0, 0.5, Yd + 7.7, Yd + 8.1); M.box(corn, Fo, -0.1, len + 0.1, 0, 0.8, Yd + 8.1, YB, { bottom: true });
    if (awn) M.box(cop, Fo, awn[0], awn[1], 0, 2.4, Gf + 4.3, Gf + 4.6, { bottom: true });
  };
  const upper = (fr) => {
    const { Fo, len } = fr, nb = Math.max(1, Math.round(len / 3.6)), pb = len / nb;
    panel(M, ochre, Fo, 0, len, 0.03, YB + 0.2, YC - 0.4);
    for (let k = 0; k <= nb; k++) { const s = k * pb; M.box(cream, Fo, Math.max(-0.05, s - 0.55), Math.min(len + 0.05, s + 0.55), 0, 0.3, YB + 0.1, YC); }
    for (let k = 0; k < nb; k++) for (let f = 0; f < 5; f++) win(M, Fo, (k + 0.5) * pb, 0.04, YB + 0.7 + f * 3.5, 1.3, 2.2, 'flat', gl, frm, 0.06);
    M.box(corn, Fo, -0.25, len + 0.25, 0, 1.3, YC, YC + 1.0, { bottom: true });
    M.box(cream, Fo, -0.1, len + 0.1, 0, 0.4, YC + 1.0, YP);
    for (let s = 0.4; s < len - 0.4; s += 2.4) M.box(corn, Fo, s, s + 0.7, -0.05, 0.5, YC + 1.0, YP);
  };
  // exposed runs of each side: outer runs between the light courts, the light-court back walls
  const runs = [];
  const cut = (lo, hi, gaps) => { const o = []; let c = lo; for (const [a, d2] of gaps) { o.push([c, a]); c = d2; } o.push([c, hi]); return o; };
  for (const [a, c] of cut(0, D, NV)) { runs.push(faceFrame(F, 'u', 0, a, c, -1)); runs.push(faceFrame(F, 'u', W, a, c, 1)); }
  for (const [a, c] of NV) { runs.push(faceFrame(F, 'u', dep, a, c, -1)); runs.push(faceFrame(F, 'u', W - dep, a, c, 1)); }
  for (const [a, c] of cut(0, W, [NA])) runs.push(faceFrame(F, 'v', D, a, c, 1));
  runs.push(faceFrame(F, 'v', D - dep, NA[0], NA[1], 1)); runs.push(faceFrame(F, 'v', 0, 0, W, -1));
  for (const fr of runs) if (fr.len > 2.5) upper(fr);
  // podium faces over the whole sides; copper awnings: Adelaide full length, Edward two thirds (the A part)
  podium(faceFrame(F, 'v', 0, 0, W, -1), null); podium(faceFrame(F, 'u', W, 0, D, 1), null);
  podium(faceFrame(F, 'v', D, 0, W, 1), [0, W]); { const e = faceFrame(F, 'u', 0, 0, D, -1); podium(e, [0, e.len * 0.62]); }
  twoSided(M, roofK);
  return { key: 'anzac_square_building', name: 'Queensland Government Offices (Anzac Square Building)', ids, M };
}

// ---- The Manor Apartment Hotel (Colonial Mutual Life Building / Newspaper House, Hennessey Hennessey 1930-31, QHR; 289 Queen St). [S] QHR/Wikipedia + Commons manor1 / manor2: ten storeys of
// Benedict stone in pink / green / buff bands, Art Deco with Norman touches: three double-height round arches over the Queen St frontage (and at each end of the long side), paired arched windows
// above, three paired window bays per floor, balconied double-height bays near the top, lions and eagle gargoyles on brackets, raised parapet blocks, steep terracotta roofs over the lift room and
// flat, two masts. The front facade is repeated at the rear (Edison Lane); the SW side is a party wall. Frame: O = N corner (707.9, 445.1), u bearing 228 along Queen St (10 m), v bearing 138
// along the long NE side (41.8 m). Sides: 0 Queen (outward 318), 3 NE (48), 2 rear (138), 1 SW party wall (228). Heights [M/I]: parapet +40, roofs +4.5, masts +10.
function manor(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const pink = KEYS.stone('#cdaa95'), green = KEYS.stone('#b9bea0'), buff = KEYS.stone('#dcc3a2'), trim = KEYS.stone('#c8ad96'), tile = KEYS.roofT('#984622'), awn = KEYS.iron('#2a2d2c'), dkI = KEYS.render('#241f1c'), win0 = KEYS.timber('#7a4a2c'), mast = KEYS.iron('#b8bcbc'), gl = KEYS.glass;
  for (const b of byId.get(93414426) || []) {
    ids.add(b.id);
    const F = frame([707.9, 445.1], dirB(228)), W = 10.0, D = 41.8, Yd = b.y0, base = minG(G, F, W, D) - 0.6, YP = Yd + 40, S = rectSides(F, W, D);
    M.box(pink, F, 0, W, 0, D, base, YP);
    M.box(trim, F, -0.15, W + 0.15, -0.15, D + 0.15, YP - 0.5, YP + 0.6, { bottom: true });
    // steep tile roofs over the lift room and caretaker flat, masts
    { const Fr = frame(F.w(2.2, 2.2), F.u); hipSolid(M, tile, tile, Fr, 0, W - 4.4, 0, 8.5, YP + 0.6, YP + 7.5, 0.3); M.box(buff, Fr, 0.1, W - 4.5, 0.1, 8.4, YP + 0.6, YP + 1.4);
      const Fq = frame(F.w(2.2, D - 10.7), F.u); hipSolid(M, tile, tile, Fq, 0, W - 4.4, 0, 8.5, YP + 0.6, YP + 6.5, 0.3); M.box(buff, Fq, 0.1, W - 4.5, 0.1, 8.4, YP + 0.6, YP + 1.4); }
    for (const [u, v] of [[2.6, 3.4], [7.4, 4.4]]) { const c = F.w(u, v); M.cylinder(mast, c[0], c[1], 0.07, 0.04, YP + 0.6, YP + 10.6, 6, false); }
    S.forEach((sd, i) => {
      const { Fo, len } = sd; if (i === 1) return;
      const front = i === 0 || i === 2, nb = 3, pb = len / 3;
      // banding: green and buff strips between floors
      for (let f = 0; f < 10; f++) { const y = Yd + 4.0 * f + 3.2; panel(M, f % 2 ? green : buff, Fo, 0, len, 0.03, y, y + 0.7); }
      M.box(trim, Fo, -0.1, len + 0.1, 0, 0.5, Yd + 7.8, Yd + 8.3, { bottom: true }); M.box(trim, Fo, -0.1, len + 0.1, 0, 0.45, YP - 1.0, YP - 0.5, { bottom: true });
      const seg = front ? [[0, len]] : [[0, 10], [len - 10, len]];
      for (const [a, c] of seg) {
        const w = (c - a) / 3;
        for (let k = 0; k < 3; k++) {
          const s = a + (k + 0.5) * w;
          M.arch(trim, P3(Fo, s, 0.04, Yd + 0.4), Fo.u, Fo.v, w - 0.5, 7.4, 'round', 0.02); M.arch(dkI, P3(Fo, s, 0.04, Yd + 0.4), Fo.u, Fo.v, w - 1.0, 7.0, 'round', 0.12);
          M.box(pink, Fo, s - (w - 1.0) / 2 - 0.2, s - (w - 1.0) / 2, 0, 0.35, Yd + 0.4, Yd + 4.0); M.box(pink, Fo, s + (w - 1.0) / 2, s + (w - 1.0) / 2 + 0.2, 0, 0.35, Yd + 0.4, Yd + 4.0);
          for (const o of [-0.5, 0.5]) win(M, Fo, s + o, 0.04, Yd + 8.6, 0.8, 2.2, 'round', gl, win0, 0.06);
          for (let f = 3; f < 9; f++) for (const o of [-0.65, 0.65]) win(M, Fo, s + o, 0.04, Yd + 4.0 * f - 0.2 + 0.4, 0.8, 1.9, f >= 7 ? 'round' : 'flat', gl, win0, 0.06);
          for (const y of [Yd + 30.2, Yd + 34.2]) balus(M, trim, Fo, s - w / 2 + 0.4, s + w / 2 - 0.4, 0.45, y, 0.8, 0.4, 0.07);
          M.box(trim, Fo, s - 0.3, s + 0.3, 0, 0.7, Yd + 8.3, Yd + 8.9);
          M.box(buff, Fo, s - 0.28, s + 0.28, 0, 0.6, YP - 0.5, YP + 1.1);   // raised parapet block + gargoyle
          M.box(trim, Fo, s - 0.1, s + 0.1, 0.5, 1.4, YP - 0.4, YP - 0.1);
        }
      }
      if (!front) for (let s = 12.2; s < len - 11.5; s += 3.4) { for (let f = 2; f < 10; f++) win(M, Fo, s, 0.03, Yd + 4.0 * f + 0.4, 1.0, 1.9, 'flat', gl, win0, 0.05); win(M, Fo, s, 0.03, Yd + 2.0, 1.2, 2.2, 'flat', gl, win0, 0.05); }
      if (i === 0) M.box(awn, Fo, 0, len, 0, 2.4, Yd + 4.3, Yd + 4.6, { bottom: true });
      // [L62] vertical Benedict-stone piers up the full height, pinnacled buttresses above the parapet, stepped central gable (front and rear)
      { const pw = len / 3, ps = front ? [0, pw, 2 * pw, len] : [0, 3.33, 6.67, 10, 13.9, 17.3, 20.7, 24.1, 27.5, 31.8, len - 6.67, len - 3.33, len];
        for (const s of ps) { M.box(buff, Fo, s - 0.35, s + 0.35, 0, 0.3, Yd + 8.9, YP - 0.5); M.box(trim, Fo, s - 0.42, s + 0.42, 0, 0.36, YP - 0.5, YP - 0.1); }
        const pin = (s, hh, cap) => { const v = -0.3, c = (a, b) => Fo.w(a, b);
          M.box(buff, Fo, s - 0.25, s + 0.25, v - 0.25, v + 0.25, YP + 0.6, YP + hh); M.box(trim, Fo, s - 0.31, s + 0.31, v - 0.31, v + 0.31, YP + hh, YP + hh + 0.15);
          M.pyramid(trim, [c(s - 0.3, v - 0.3), c(s + 0.3, v - 0.3), c(s + 0.3, v + 0.3), c(s - 0.3, v + 0.3)], YP + hh + 0.15, YP + hh + cap); };
        const pp = front ? [0.3, pw, 2 * pw, len - 0.3] : ps.slice(1, -1);
        for (const s of pp) { const cor = front && (s < 0.5 || s > len - 0.5); pin(s, cor ? 2.4 : 1.8, cor ? 1.4 : 1.0); } }
      if (front) {
        const c = len / 2;
        M.box(buff, Fo, c - 2.8, c + 2.8, 0, 0.45, YP + 0.6, YP + 1.6); M.box(buff, Fo, c - 2.0, c + 2.0, 0, 0.45, YP + 1.6, YP + 2.6);
        M.box(trim, Fo, c - 1.2, c + 1.2, 0, 0.45, YP + 2.6, YP + 3.6); M.box(pink, Fo, c - 1.0, c + 1.0, 0.45, 0.95, YP + 3.6, YP + 4.4);
        M.arch(dkI, P3(Fo, c, 0.47, YP + 1.75), Fo.u, Fo.v, 0.9, 0.7, 'pointed', 0);
        M.box(green, Fo, c - 1.8, c + 1.8, 0, 0.5, YP - 2.4, YP - 1.0);   // chevron-panel / tablet field under the gable
        for (const o of [-1.3, -0.65, 0, 0.65, 1.3]) M.box(trim, Fo, c + o - 0.07, c + o + 0.07, 0.5, 0.56, YP - 2.3, YP - 1.1);
      }
    });
    twoSided(M, tile);
  }
  return { key: 'manor_apartments', name: 'The Manor Apartment Hotel', ids, M };
}

// ---- Shell House / Rothbury on Ann (Hall & Phillips 1933, Art Deco; 301 Ann St; BCC heritage 302). [S] Wikipedia + Commons Shell_House_Brisbane_01 / StateLibQld 1933: seven storeys of coursed pink-buff ashlar
// on a dusty-pink ground storey of shopfronts between reeded piers under a zigzag frieze; five window columns, fluted-pilaster end bays with carved panels and little stone balconies, a three-bay
// loggia under a balustraded balcony at the top, deep dentilled cornice, flat roof with a mast. Ann St front = ring edge 11 (outward 319); frame O = its NE end, u bearing 229 (17 m), v outward.
// Heights [I] +-1.5 m: podium 6.0, six upper storeys x 3.8, crown to +30.
function shellHouse(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const stone = KEYS.stone('#cdbb9a'), course = KEYS.stone('#bba98a'), blush = KEYS.stone('#c4a08e'), pink = KEYS.stone('#a68a7a'), pinkL = KEYS.stone('#b39d8c'), trim = KEYS.stone('#d6c8a6'), shade = KEYS.stone('#8f857a'),
    steel = KEYS.iron('#3a3836'), gl = KEYS.glass, dkg = KEYS.dark, awn = KEYS.iron('#22304a'), roofK = KEYS.matte('#6b6560'), mast = KEYS.iron('#b8bcbc'),
    // [L69] shopfront glass: near-black neutral green like the photo (tinted dark glass over a matte stall riser) and deeper-shaded flutes / carved panels
    gdk = 'glass_dark|0x0a0f0d', blk = KEYS.matte('#131716'), pinkD = KEYS.stone('#6f5b50'), grooveK = KEYS.stone('#6e6054'), backK = KEYS.stone('#9a8574'), carvK = KEYS.stone('#8a786b');
  for (const b of byId.get(185028090) || []) {
    ids.add(b.id);
    const ring = b.ring, Yd = b.y0, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, top = Yd + 30, W = 17.0;
    const Fo = frame([674.44, 176.78], dirB(229)), nF = [Fo.v[0], Fo.v[1]], YP = Yd + 6.0, FH = 3.8, rowY = (k) => YP + FH * k;
    M.wallRing(pink, ring, base, YP);
    M.wallRing(stone, ring, YP, top + 0.5);
    M.cap(roofK, ring, top - 0.2, true); twoSided(M, roofK);
    band(M, trim, ring, top - 1.7, 0.2, 0.18); band(M, trim, ring, top - 0.6, 0.6, 0.3);
    band(M, trim, ring, YP, 0.3, 0.14);
    // ashlar coursing and a few pink-flushed blocks on the Ann St face
    for (let y = YP + 0.9; y < top - 1.8; y += 0.9) panel(M, course, Fo, 0, W, 0.012, y, y + 0.05);
    for (let r = 0, y = YP + 0.4; y < top - 2.4; r++, y += 0.9) for (let s = (r % 2) * 0.45; s < W - 0.9; s += 0.9) if (hash01('shell', s, y) < 0.22) panel(M, blush, Fo, s + 0.04, s + 0.86, 0.016, y + 0.05, y + 0.85);
    // ground storey: five shop bays between reeded piers
    const w = 2.52, pw = [0.8, 0.7, 0.7, 0.7, 0.7, 0.8]; let s0 = 0;
    for (let k = 0; k <= 5; k++) {
      const a = s0, c = a + pw[k]; M.box(pinkL, Fo, a, c, 0, 0.28, base + 0.5, YP - 0.55);
      for (let f = 1; f < 4; f++) panel(M, pinkD, Fo, a + (c - a) * f / 4 - 0.04, a + (c - a) * f / 4 + 0.04, 0.3, base + 0.9, YP - 0.9);
      M.box(trim, Fo, a - 0.04, c + 0.04, -0.02, 0.32, YP - 0.55, YP - 0.3);
      s0 = c;
      if (k < 5) {
        const mid = c + w / 2, gK = gdk;
        panel(M, blk, Fo, c + 0.05, c + w - 0.05, 0.03, Yd + 0.5, Yd + 1.0);   // stall riser
        panel(M, blk, Fo, c + 0.05, c + w - 0.05, 0.03, Yd + 1.0, Yd + 3.2); panel(M, gK, Fo, c + 0.05, c + w - 0.05, 0.03, Yd + 3.35, Yd + 4.3);   // (sky reflection washes tinted glass grey at street level, so the lower lights are matte near-black, the transom lights stay glass)
        M.box(steel, Fo, c, c + w, 0, 0.1, Yd + 4.3, Yd + 4.5); M.box(steel, Fo, c + 0.05, c + w - 0.05, 0.02, 0.12, Yd + 3.2, Yd + 3.35);
        for (const mm of [c + w / 3, c + 2 * w / 3]) M.box(steel, Fo, mm - 0.04, mm + 0.04, 0.03, 0.12, Yd + 0.5, Yd + 4.3);
        panel(M, blush, Fo, c + 0.1, c + w - 0.1, 0.03, Yd + 4.55, YP - 0.6);
        s0 = c + w;
      }
    }
    M.box(awn, Fo, 0.1, 2.3, 0, 1.3, Yd + 3.4, Yd + 3.75, { bottom: true });   // entrance canopy (unlettered)
    for (let s = 0.2; s < W - 0.2; s += 0.5) { const z = (a, y) => P3(Fo, a, 0.05, y); M.tri(trim, z(s, YP - 0.28), z(s + 0.5, YP - 0.28), z(s + 0.25, YP - 0.12), nOf(Fo)); }   // zigzag frieze
    for (const s of [0.4, 4.1, 8.5, 12.9, 16.6]) M.box(shade, Fo, s - 0.12, s + 0.12, 0.3, 0.42, YP + 0.05, YP + 0.3);   // patera bosses
    // upper storeys: five window columns, end bays framed by fluted pilasters
    const C = W / 2, cols = [C - 6.4, C - 2.5, C, C + 2.5, C + 6.4];
    for (let k = 0; k < 6; k++) {
      const y = rowY(k) + 1.0;
      for (let c = 0; c < 5; c++) {
        const s = cols[c], end = c === 0 || c === 4, loggia = k === 5 && !end, ww = loggia ? 1.5 : 1.2, hh = loggia ? 2.0 : 1.7, yy = loggia ? y + 0.1 : y;
        win(M, Fo, s, 0.02, yy, ww, hh, 'flat', gl, trim, 0.06);
        glBars(M, steel, P3(Fo, s, 0.02, yy), Fo.u, Fo.v, ww, hh, 3, 2, 0.1, 0.045);
        if (!loggia) M.box(trim, Fo, s - ww / 2 - 0.18, s + ww / 2 + 0.18, 0, 0.12, yy - 0.14, yy - 0.04);
      }
    }
    for (const sg of [-1, 1]) {
      const sc = C + sg * 6.4, yA = rowY(1) + 0.5, yB = rowY(5) + 1.9;
      // [L69] fluted pilasters: a dark shadow strip behind each, a deeper shaft, two dark flutes cut down its face, a capital block
      for (const o of [-0.95, 0.95]) {
        panel(M, backK, Fo, sc + o - 0.19, sc + o + 0.19, 0.015, yA, yB);
        for (let f = 0; f < 6; f++) M.box(trim, Fo, sc + o - 0.15, sc + o + 0.15, 0, 0.34, yA + (yB - yA) * f / 6, yA + (yB - yA) * (f + 1) / 6 - 0.06);
        for (const g of [-0.05, 0.05]) M.box(grooveK, Fo, sc + o + g - 0.014, sc + o + g + 0.014, 0.3, 0.36, yA + 0.05, yB - 0.1);
        M.box(trim, Fo, sc + o - 0.22, sc + o + 0.22, 0, 0.4, yB - 0.1, yB);
      }
      for (let k = 1; k < 5; k++) { M.box(carvK, Fo, sc - 0.7, sc + 0.7, 0, 0.07, rowY(k) + 2.7, rowY(k) + 3.4); M.box(shade, Fo, sc - 0.3, sc + 0.3, 0.07, 0.13, rowY(k) + 2.85, rowY(k) + 3.25); }
      M.box(trim, Fo, sc - 0.95, sc + 0.95, 0, 0.7, rowY(1) + 0.55, rowY(1) + 0.8, { bottom: true });
      for (const o of [-0.7, 0, 0.7]) M.box(trim, Fo, sc + o - 0.1, sc + o + 0.1, 0, 0.45, rowY(1) + 0.1, rowY(1) + 0.55);
      balus(M, shade, Fo, sc - 0.85, sc + 0.85, 0.62, rowY(1) + 0.8, 0.8, 0.3, 0.06);
      M.box(trim, Fo, sc - 1.0, sc + 1.0, 0, 0.5, yB, yB + 0.25, { bottom: true });
    }
    // loggia pilasters and the top balcony
    for (let i = 0; i < 6; i++) { const s = C - 3.9 + i * 1.56; M.box(trim, Fo, s - 0.2, s + 0.2, 0, 0.25, rowY(5) + 0.45, rowY(5) + 3.3); M.box(shade, Fo, s - 0.26, s + 0.26, 0, 0.3, rowY(5) + 3.3, rowY(5) + 3.55); }
    for (let i = 0; i < 3; i++) panel(M, blush, Fo, C - 3.5 + i * 2.6, C - 2.3 + i * 2.6, 0.03, rowY(5) + 2.95, rowY(5) + 3.25);
    M.box(trim, Fo, C - 3.8, C + 3.8, 0, 0.8, rowY(5) + 0.1, rowY(5) + 0.4, { bottom: true });
    for (const o of [-3.2, -1.1, 1.1, 3.2]) M.box(trim, Fo, C + o - 0.12, C + o + 0.12, 0, 0.55, rowY(5) - 0.5, rowY(5) + 0.1);
    balus(M, shade, Fo, C - 3.7, C + 3.7, 0.72, rowY(5) + 0.4, 0.8, 0.3, 0.06);
    // crown: dentil band and cornice
    for (let s = 0.1; s < W; s += 0.7) M.box(trim, Fo, s, s + 0.35, 0, 0.28, top - 1.65, top - 1.15);
    M.box(trim, Fo, -0.3, W + 0.3, 0, 0.55, top - 0.7, top - 0.2, { bottom: true });
    // sides and rear: plain stone with paired narrow windows / single rear windows
    const wopt = { y0: YP, fh: FH, storeys: 6, sill: 1.1, h: 1.4, minEdge: 4, glass: gl, kind: 'flat' };
    windows(M, ring, { ...wopt, bay: 2.3, w: 0.42, pair: true, skip: (e) => Math.abs(e.n[0] * nF[0] + e.n[1] * nF[1]) > 0.3 });
    windows(M, ring, { ...wopt, bay: 3.2, w: 1.1, skip: (e) => e.n[0] * nF[0] + e.n[1] * nF[1] > -0.9 });
    const mc = Fo.w(5, -9); M.cylinder(mast, mc[0], mc[1], 0.09, 0.05, top + 0.5, top + 6.5, 6, false);
  }
  return { key: 'shell_house', name: 'Shell House (Rothbury on Ann)', ids, M };
}

// ---- Colonial Mutual Chambers (Richard Gailey 1883, QHR 600160; 62 Queen St Mall). [S] Wikipedia + Commons cmc_mall: a narrow three-storey Gothic Revival front in cream render: central oriel on a floral
// corbel course over a shopfront, two storeys of arched lights in 24 panes, ogee niches either side, turret buttresses with crocketed finials, castellated parapet with a central crest; rear (Burnett
// Lane) a plain scribed render wall with four Tudor-arched windows a level. Front = ring edge 1 (bearing 49, outward 139, 8.7 m); frame O = its SW end. Heights [I]: parapet +13, battlement +14.2, finials +16.7.
function colonialMutual(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const cream = KEYS.render('#e8d9b0'), trim = KEYS.render('#f0e4c4'), rear = KEYS.render('#d0c2ab'), shade = KEYS.render('#c4b595'), gl = KEYS.glass, dkI = KEYS.render('#4a4a50'), dkg = KEYS.dark, awn = KEYS.iron('#4a4a50'), roofK = KEYS.matte('#6b6560');
  for (const b of byId.get(130996364) || []) {
    ids.add(b.id);
    const ring = b.ring, Yd = b.y0, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, YT = Yd + 13.0, W = 8.7, C = W / 2;
    const Fo = foF([285.61, 782.68], dirB(139));
    M.wallRing(cream, ring, base, YT);
    M.cap(roofK, ring, YT - 0.1, true); twoSided(M, roofK);
    band(M, trim, ring, YT - 0.4, 0.4, 0.12);
    // ground floor: dark shopfront under a flat awning, corbel course
    panel(M, dkg, Fo, 0.9, W - 0.9, 0.03, Yd + 0.4, Yd + 3.6); M.box(dkI, Fo, 0.9, W - 0.9, 0, 0.08, Yd + 3.6, Yd + 4.0);
    M.box(awn, Fo, 0.4, W - 0.4, 0, 1.8, Yd + 3.7, Yd + 3.9, { bottom: true });
    M.box(trim, Fo, 0, W, 0, 0.3, Yd + 4.0, Yd + 4.4, { bottom: true });
    // oriel: floral corbels, 4 x 3 lights a storey, badge band, ogee niches
    const o0 = C - 2.25, o1 = C + 2.25;
    for (let i = 0; i < 6; i++) M.box(shade, Fo, o0 + 0.2 + i * 0.77, o0 + 0.5 + i * 0.77, 0.3, 0.55, Yd + 4.4, Yd + 4.9);
    M.box(cream, Fo, o0, o1, 0, 0.6, Yd + 4.4, Yd + 12.2);
    for (const y0 of [Yd + 4.9, Yd + 8.7]) for (let c = 0; c < 4; c++) {
      const s = o0 + 0.5 + c * 1.1;
      // [L69] two rows of lancet lights with pointed heads (stone hood each, a lancet bar, a transom between the rows)
      for (const yy of [y0, y0 + 1.9]) { win(M, Fo, s, 0.6, yy, 0.85, 1.7, 'pointed', gl, trim, 0.06); M.box(trim, Fo, s - 0.025, s + 0.025, 0.6, 0.7, yy + 0.05, yy + 1.15); }
      M.box(trim, Fo, s - 0.5, s + 0.5, 0.58, 0.7, y0 + 1.72, y0 + 1.88);
    }
    for (const y of [Yd + 8.2, Yd + 12.0]) M.box(trim, Fo, o0 - 0.1, o1 + 0.1, 0, 0.72, y, y + 0.35, { bottom: true });
    for (let i = 0; i < 6; i++) M.box(shade, Fo, o0 + 0.25 + i * 0.75, o0 + 0.6 + i * 0.75, 0.72, 0.78, Yd + 8.3, Yd + 8.55);
    for (const sg of [-1, 1]) {
      const sc = C + sg * 3.05;
      for (const y of [Yd + 4.9, Yd + 8.9]) { M.arch(dkI, P3(Fo, sc, 0.02, y), Fo.u, Fo.v, 0.6, 2.0, 'pointed', 0.02); M.box(trim, Fo, sc - 0.22, sc + 0.22, 0, 0.15, y + 2.0, y + 2.25); }
      M.box(trim, Fo, sc - 0.6, sc + 0.6, 0, 0.12, Yd + 8.2, Yd + 8.5);
      // turret buttress at each end: panelled, crocketed finial above the parapet
      const bu = C + sg * (C - 0.45), pt = (a, c) => Fo.w(a, c);
      M.box(cream, Fo, bu - 0.4, bu + 0.4, 0, 0.35, Yd + 4.4, YT + 1.2);
      for (let i = 0; i < 3; i++) panel(M, shade, Fo, bu - 0.28, bu + 0.28, 0.37, Yd + 5.2 + i * 2.6, Yd + 7.4 + i * 2.6);
      M.box(trim, Fo, bu - 0.46, bu + 0.46, -0.02, 0.4, YT - 0.1, YT + 0.1);
      M.box(cream, Fo, bu - 0.28, bu + 0.28, 0.03, 0.31, YT + 1.2, YT + 3.0);
      M.pyramid(trim, [pt(bu - 0.34, -0.01), pt(bu + 0.34, -0.01), pt(bu + 0.34, 0.37), pt(bu - 0.34, 0.37)], YT + 3.0, YT + 3.9);
    }
    // castellated parapet and central crest
    M.box(trim, Fo, 0.85, W - 0.85, 0, 0.35, YT - 0.1, YT + 0.2, { bottom: true });
    for (let s = 1.0; s < W - 1.1; s += 0.9) M.box(cream, Fo, s, s + 0.5, 0, 0.3, YT + 0.2, YT + 1.2);
    M.box(cream, Fo, C - 0.5, C + 0.5, 0, 0.3, YT + 0.2, YT + 2.0); M.box(trim, Fo, C - 0.6, C + 0.6, -0.02, 0.34, YT + 2.0, YT + 2.2);
    M.arch(shade, P3(Fo, C, 0.31, YT + 0.5), Fo.u, Fo.v, 0.5, 1.2, 'pointed', 0.0);
    // rear (Burnett Lane): scribed render, four Tudor-arched windows a level under a hood mould
    const Fr = foF([264.62, 745.92], dirB(319)), RW = 7.7;
    panel(M, rear, Fr, 0, RW, 0.02, base, YT);
    for (let f = 0; f < 3; f++) {
      const y = Yd + 4.4 * f + 1.0;
      for (let k = 0; k < 4; k++) win(M, Fr, (k + 0.5) * RW / 4, 0.03, y, 0.9, 2.0, 'pointed', gl, trim, 0.06);
      M.box(trim, Fr, 0.2, RW - 0.2, 0, 0.1, y + 2.3, y + 2.42);
    }
  }
  return { key: 'colonial_mutual', name: 'Colonial Mutual Chambers (62 Queen St)', ids, M };
}

// ---- Brisbane Synagogue (Arthur Morry 1885-86, QHR 600127; 98 Margaret St). [S] QHR/Wikipedia + Commons syn1/syn2/syn3: stuccoed brick, Byzantine/Romanesque: a low-pitched pedimented nave front
// (round-arched entrance, rose window in a round-arched recess, corbel table, oculus) between two square minaret-like towers with arcaded belfries and bulbous red metal caps, a low aisle wing
// each side with paired lancets over a round window; the sides are a row of tall round-arched windows under low red aisle roofs; a cream forecourt wall with piers and an iron gate. No lettering.
// Front = ring edge 1->2 (14.7 m, outward bearing ~140 toward Margaret St); frame O = its SW end (u runs NE), v outward. Heights [I]: aisle eave 7.5, nave eave 11, ridge 13.5, tower cornice 13, caps to 17.6, finials to 18.5.
function synagogue(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const cream = KEYS.render('#e8dcbc'), trim = KEYS.render('#f0e6cc'), shade = KEYS.render('#d2c6a6'), plinthK = KEYS.render('#c0b498'), roofK = KEYS.roofM('#8e4038'),
    gl = KEYS.glass, dkg = KEYS.dark, iron = KEYS.iron('#33342f'), door = KEYS.timber('#4a3a2c');
  const disc = (Fo, key, s, d, y, r, n = 12) => { const pts = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pts.push(P3(Fo, s + Math.cos(a) * r, d, y + Math.sin(a) * r)); } M.fan(key, pts, nOf(Fo)); };
  const lanc = (Fo, s, y, w, h, off) => { M.arch(trim, P3(Fo, s, 0, y - 0.05), Fo.u, Fo.v, w + 0.22, h + 0.14, 'round', off - 0.03); M.arch(gl, P3(Fo, s, 0, y), Fo.u, Fo.v, w, h, 'round', off); };
  for (const b of byId.get(49748178) || []) {
    ids.add(b.id);
    const ring = b.ring, Yd = b.y0, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, nF = [0.6383, 0.7695], W = 14.71, C = W / 2;
    const Fo = foF([589.92, 1101.14], nF), EA = Yd + 7.5, AR = Yd + 9.6, NE = Yd + 11.0, NR = Yd + 13.5, U1 = 4.36, U2 = 10.35, DEEP = 21.0;
    // body: plinth, cream walls, aisle cornice, flat rear catch-roof
    M.wallRing(plinthK, ring, base, Yd + 0.9); M.wallRing(cream, ring, Yd + 0.9, EA);
    band(M, trim, ring, Yd + 0.9, 0.2, 0.08); band(M, trim, ring, EA - 0.4, 0.4, 0.22);
    M.cap(roofK, ring, EA - 0.05, true);
    // nave: clerestory walls, pedimented front, red low-pitch roof with raking cornices
    M.box(cream, Fo, U1, U2, -DEEP, 0, EA, NE, { top: false });
    M.tri(cream, P3(Fo, U1, 0, NE), P3(Fo, U2, 0, NE), P3(Fo, C, 0, NR), nOf(Fo));
    M.tri(cream, P3(Fo, U1, -DEEP, NE), P3(Fo, U2, -DEEP, NE), P3(Fo, C, -DEEP, NR), [-Fo.v[0], 0, -Fo.v[1]]);
    rake(M, trim, Fo, U1 - 0.12, NE + 0.1, C, NR + 0.12, 0.3, 0, 0.3); rake(M, trim, Fo, C, NR + 0.12, U2 + 0.12, NE + 0.1, 0.3, 0, 0.3);
    const up = (sg) => [-Fo.u[0] * sg * 0.5, 1, -Fo.u[1] * sg * 0.5];
    M.quad(roofK, P3(Fo, U1 - 0.3, 0.35, NE - 0.25), P3(Fo, U1 - 0.3, -DEEP - 0.2, NE - 0.25), P3(Fo, C, -DEEP - 0.2, NR + 0.02), P3(Fo, C, 0.35, NR + 0.02), up(1));
    M.quad(roofK, P3(Fo, U2 + 0.3, 0.35, NE - 0.25), P3(Fo, U2 + 0.3, -DEEP - 0.2, NE - 0.25), P3(Fo, C, -DEEP - 0.2, NR + 0.02), P3(Fo, C, 0.35, NR + 0.02), up(-1));
    // aisle lean-to roofs
    M.quad(roofK, P3(Fo, -0.3, 0.3, EA - 0.1), P3(Fo, -0.3, -DEEP, EA - 0.1), P3(Fo, U1, -DEEP, AR), P3(Fo, U1, 0.3, AR), up(1));
    M.quad(roofK, P3(Fo, W + 0.3, 0.3, EA - 0.1), P3(Fo, W + 0.3, -DEEP, EA - 0.1), P3(Fo, U2, -DEEP, AR), P3(Fo, U2, 0.3, AR), up(-1));
    // clerestory lights
    const FsL = foF(Fo.w(U1, 0), [-Fo.u[0], -Fo.u[1]]), FsR = foF(Fo.w(U2, 0), Fo.u);
    for (const [Fs, sg] of [[FsL, -1], [FsR, 1]]) for (let k = 0; k < 4; k++) { const s = sg * (3.2 + k * 4.4); M.arch(trim, P3(Fs, s, 0, AR + 0.15), Fs.u, Fs.v, 0.82, 1.5, 'round', 0.02); M.arch(gl, P3(Fs, s, 0, AR + 0.2), Fs.u, Fs.v, 0.6, 1.3, 'round', 0.05); }
    // front central bay: corbel table, string course, rose window, entrance
    for (let s = U1 + 0.1; s < U2 - 0.2; s += 0.4) M.box(shade, Fo, s, s + 0.22, 0, 0.2, NE - 0.7, NE - 0.3);
    M.box(trim, Fo, U1, U2, 0, 0.14, NE - 0.3, NE - 0.15);
    disc(Fo, trim, C, 0.03, NE + 0.95, 0.5); disc(Fo, dkg, C, 0.05, NE + 0.95, 0.36);
    M.box(trim, Fo, U1, U2, 0, 0.14, Yd + 4.9, Yd + 5.1);
    for (let s = U1 + 0.15; s < U2 - 0.2; s += 0.42) M.box(shade, Fo, s, s + 0.2, 0, 0.12, Yd + 4.65, Yd + 4.9);
    const RY = Yd + 7.55;   // rose window centre
    M.arch(trim, P3(Fo, C, 0, Yd + 5.2), Fo.u, Fo.v, 4.9, 4.9, 'round', 0.03); M.arch(shade, P3(Fo, C, 0, Yd + 5.2), Fo.u, Fo.v, 4.5, 4.5, 'round', 0.05);
    disc(Fo, trim, C, 0.07, RY, 2.05, 20); disc(Fo, shade, C, 0.08, RY, 1.9, 20);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + Math.PI / 8; disc(Fo, gl, C + Math.cos(a) * 1.4, 0.1, RY + Math.sin(a) * 1.4, 0.52, 10); }
    disc(Fo, gl, C, 0.1, RY, 0.56, 12);
    M.arch(trim, P3(Fo, C, 0, Yd), Fo.u, Fo.v, 4.7, 5.2, 'round', 0.04); M.arch(shade, P3(Fo, C, 0, Yd), Fo.u, Fo.v, 4.1, 4.7, 'round', 0.07); M.arch(dkg, P3(Fo, C, 0, Yd), Fo.u, Fo.v, 3.6, 4.3, 'round', 0.1);
    M.arch(gl, P3(Fo, C, 0, Yd + 1.1), Fo.u, Fo.v, 3.0, 3.2, 'round', 0.13); panel(M, door, Fo, C - 1.5, C + 1.5, 0.14, Yd, Yd + 1.1);
    glBars(M, iron, P3(Fo, C, 0.13, Yd + 1.1), Fo.u, Fo.v, 3.0, 3.2, 3, 2, 0.02, 0.05, 3.2 - 1.5);
    for (const sg of [-1, 1]) { M.box(trim, Fo, C + sg * 2.45 - 0.14, C + sg * 2.45 + 0.14, 0, 0.3, Yd, Yd + 3.8); disc(Fo, shade, C + sg * 2.85, 0.03, Yd + 4.2, 0.28, 8); }
    M.box(plinthK, Fo, C - 2.3, C + 2.3, 0, 1.0, base, Yd + 0.15); M.box(plinthK, Fo, C - 2.1, C + 2.1, 0, 0.6, Yd + 0.15, Yd + 0.3);
    // towers
    for (const u0 of [U1 - 2.61, U2]) {
      const u1 = u0 + 2.61, cu = (u0 + u1) / 2, side = u0 < C ? -1 : 1;
      M.box(cream, Fo, u0, u1, -2.61, 0.3, base, Yd + 12.6);
      M.box(plinthK, Fo, u0 - 0.08, u1 + 0.08, -2.7, 0.38, base, Yd + 1.1); M.box(trim, Fo, u0 - 0.1, u1 + 0.1, -2.7, 0.4, Yd + 1.1, Yd + 1.3);
      M.box(trim, Fo, u0 - 0.1, u1 + 0.1, -2.7, 0.4, Yd + 9.1, Yd + 9.35);
      M.box(trim, Fo, u0 - 0.35, u1 + 0.35, -2.95, 0.65, Yd + 12.6, Yd + 13.0, { bottom: true });
      M.arch(dkg, P3(Fo, cu, 0.3, Yd + 5.4), Fo.u, Fo.v, 0.28, 1.7, 'round', 0.01);
      for (const k of [-1, 0, 1]) { M.arch(dkg, P3(Fo, cu + k * 0.78, 0.3, Yd + 10.1), Fo.u, Fo.v, 0.5, 1.7, 'round', 0.02); }
      const Ft = foF(Fo.w(side < 0 ? u0 : u1, 0), [side * Fo.u[0], side * Fo.u[1]]);
      for (const k of [-1, 0, 1]) M.arch(dkg, P3(Ft, side * 1.15 + k * 0.78, 0, Yd + 10.1), Ft.u, Ft.v, 0.5, 1.7, 'round', 0.02);
      M.arch(dkg, P3(Ft, side * 1.15, 0, Yd + 5.4), Ft.u, Ft.v, 0.28, 1.7, 'round', 0.02);
      const cx = Fo.w(cu, -1.15), prof = [[13.0, 1.5], [13.35, 1.62], [14.2, 1.35], [15.4, 0.85], [16.8, 0.5], [18.2, 0.25], [19.6, 0.08]];
      for (let i = 0; i + 1 < prof.length; i++) M.cylinder(roofK, cx[0], cx[1], prof[i][1], prof[i + 1][1], Yd + prof[i][0], Yd + prof[i + 1][0], 12, false);
      M.cylinder(iron, cx[0], cx[1], 0.09, 0.03, Yd + 19.6, Yd + 20.8, 6, true);
      M.cylinder(trim, cx[0], cx[1], 1.68, 1.68, Yd + 13.0, Yd + 13.15, 12, false);
    }
    // aisle wings: paired lancets over a round window
    for (const sc of [0.875, W - 0.875]) {
      for (const o of [-0.4, 0.4]) lanc(Fo, sc + o, Yd + 1.2, 0.58, 1.9, 0.05);
      disc(Fo, trim, sc, 0.04, Yd + 5.9, 0.72); disc(Fo, gl, sc, 0.07, Yd + 5.9, 0.56);
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; M.quad(trim, P3(Fo, sc + Math.cos(a) * 0.04, 0.09, Yd + 5.9 + Math.sin(a) * 0.04), P3(Fo, sc + Math.cos(a) * 0.56 - Math.sin(a) * 0.03, 0.09, Yd + 5.9 + Math.sin(a) * 0.56 + Math.cos(a) * 0.03), P3(Fo, sc + Math.cos(a) * 0.56 + Math.sin(a) * 0.03, 0.09, Yd + 5.9 + Math.sin(a) * 0.56 - Math.cos(a) * 0.03), nOf(Fo)); }
    }
    // sides: a row of tall round-arched windows
    windows(M, ring, { y0: Yd, fh: 99, storeys: 1, sill: 1.5, h: 4.6, w: 1.1, bay: 2.9, kind: 'round', glass: gl, surround: trim, minEdge: 4, skip: (e) => Math.abs(e.n[0] * nF[0] + e.n[1] * nF[1]) > 0.5 });
    // forecourt: cream wall, gate piers and iron railings
    const V = 2.4, wy0 = Yd - 0.5;
    for (const [a, c] of [[-1.0, C - 1.55], [C + 1.55, W + 1.0]]) {
      M.box(cream, Fo, a, c, V - 0.18, V + 0.18, wy0, Yd + 0.85); M.box(trim, Fo, a - 0.03, c + 0.03, V - 0.24, V + 0.24, Yd + 0.85, Yd + 1.0);
      balus(M, iron, Fo, a + 0.1, c - 0.1, V, Yd + 1.0, 0.8, 0.3, 0.04);
    }
    for (const s of [C - 1.7, C + 1.7]) { M.box(cream, Fo, s - 0.25, s + 0.25, V - 0.25, V + 0.25, wy0, Yd + 1.7); M.box(trim, Fo, s - 0.32, s + 0.32, V - 0.32, V + 0.32, Yd + 1.7, Yd + 1.85); }
    balus(M, iron, Fo, C - 1.45, C + 1.45, V, Yd + 0.1, 1.4, 0.25, 0.04);
    twoSided(M, roofK);
  }
  return { key: 'brisbane_synagogue', name: 'Brisbane Synagogue (98 Margaret St)', ids, M };
}

// ---- Bank of New South Wales (Hall & Devereux 1928-30, QHR 600154; 33 Queen St at George St). [S] QHR/Wikipedia + Commons bnsw1-3: six-storey steel frame faced in Helidon freestone on a polished grey Uralla granite
// plinth: two rusticated storeys of round-arched grilled windows and a round-arched doorway, a console-bracketed cornice slab, then a recessed loggia behind FOUR giant fluted Ionic columns (three bays of windows
// with swag panels over three floors) between two solid corner piers, a dentilled entablature (frieze left plain: the real one is lettered), an attic storey and a parapet with a raised centre roundel.
// Seven window bays a floor on the side faces. Queen St (mall) front = ring edge 3->0 (25.6 m, outward bearing ~320, onto the pedestrian Queen St 13 m off, Members Equity Bank building behind to the SE); frame O = its NE end, u runs SW toward George St (right of the viewer); ring depth 26.4 m. Heights [I]: parapet 27.7, roundel 29.
function bankNSW(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const sand = KEYS.stone('#c8b894'), sandL = KEYS.stone('#d6c9ac'), joint = KEYS.stone('#ae9f84'), colK = KEYS.stone('#cfc5b0'), flute = KEYS.stone('#ada088'), gran = KEYS.granite('#8e9395'), granL = KEYS.granite('#a3a9ab'),
    granR = KEYS.granite('#7a4a3a'), bronze = KEYS.iron('#5a4a2a'), grille = KEYS.iron('#6f5a2a'), dkI = KEYS.iron('#3a3226'), gl = KEYS.glass, dkg = KEYS.dark, roofK = KEYS.matte('#8a8478'), shade = KEYS.stone('#b8aa8c'), deep = KEYS.stone('#7d7464'), backK = KEYS.stone('#b0a186');
  const disc = (Fo, key, s, d, y, r, n = 10) => { const pts = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pts.push(P3(Fo, s + Math.cos(a) * r, d, y + Math.sin(a) * r)); } M.fan(key, pts, nOf(Fo)); };
  for (const b of byId.get(141001956) || []) {
    ids.add(b.id);
    const ring = b.ring, Yd = b.y0, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, nF = [-0.6461, -0.7631], W = 25.57, D = 26.4, C = W / 2;
    const Fo = foF([287.87, 812.59], nF), Yp = Yd + 9.9, Ye = Yd + 21.1, Yc = Yd + 23.75, Yt = Yd + 27.7, FH = 3.73, PW = 5.0, LD = 2.2;
    const ring2 = [ring[0], ring[1], ring[2], ring[3], Fo.w(PW, 0), Fo.w(PW, -LD), Fo.w(W - PW, -LD), Fo.w(W - PW, 0)];
    // inset ring for the attic (0.75 m behind the cornice)
    const ri = ring.map((p) => { const [u, v] = Fo.l(p[0], p[1]); return Fo.w(u + (u < C ? 0.75 : -0.75), v + (v < -D / 2 ? 0.75 : -0.75)); });
    // walls: granite plinth, rusticated sandstone, bracketed cornice slab, piano nobile (recessed loggia), entablature, attic
    M.wallRing(gran, ring, base, Yd + 1.9); band(M, granL, ring, Yd + 1.75, 0.15, 0.08);
    M.wallRing(sand, ring, Yd + 1.9, Yd + 9.2); band(M, sandL, ring, Yd + 9.2, 0.7, 0.55);
    M.wallRing(sand, ring2, Yd + 9.2, Ye);
    M.quad(sandL, P3(Fo, PW, -LD, Yp), P3(Fo, W - PW, -LD, Yp), P3(Fo, W - PW, 0, Yp), P3(Fo, PW, 0, Yp), [0, 1, 0]);
    M.quad(sandL, P3(Fo, PW, -LD, Ye), P3(Fo, W - PW, -LD, Ye), P3(Fo, W - PW, 0, Ye), P3(Fo, PW, 0, Ye), [0, -1, 0]);
    band(M, sandL, ring, Ye, 0.9, 0.3);
    M.wallRing(sand, ring, Ye, Yc);
    band(M, sandL, ring, Yd + 23.0, 0.25, 0.3); band(M, sandL, ring, Yd + 23.25, 0.5, 0.75);
    for (let s = 0.2; s < W - 0.3; s += 0.6) M.box(sandL, Fo, s, s + 0.3, 0.3, 0.42, Yd + 23.0, Yd + 23.25, { top: false });   // dentils (front)
    M.wallRing(sand, ri, Yc, Yt); band(M, sandL, ri, Yt - 0.45, 0.45, 0.22);
    M.cap(roofK, ri, Yt, true);
    M.box(sand, Fo, 6.8, W - 6.8, -6, -0.75, Yt, Yt + 1.3); M.box(sandL, Fo, 6.6, W - 6.6, -6.2, -0.6, Yt + 1.3, Yt + 1.5);
    disc(Fo, sandL, C, -0.72, Yt + 0.7, 0.5, 14); disc(Fo, shade, C, -0.7, Yt + 0.7, 0.36, 14);
    // rustication on all faces (horizontal joints) and staggered vertical joints on the three street-side faces
    for (const e of edgesOf(ring)) {
      const nn = (x) => [e.n[0], 0, e.n[1]], pt = (s, y) => [e.a[0] + e.t[0] * s + e.n[0] * 0.012, y, e.a[1] + e.t[1] * s + e.n[1] * 0.012];
      for (let r = 0, y = Yd + 2.3; y < Yd + 9.0; r++, y += 0.62) {
        M.quad(joint, pt(0, y), pt(e.l, y), pt(e.l, y + 0.035), pt(0, y + 0.035), nn());
        if (e.l > 8) for (let s = (r % 2) * 0.8 + 0.8; s < e.l - 0.3; s += 1.6) M.quad(joint, pt(s, y), pt(s + 0.035, y), pt(s + 0.035, y + 0.62), pt(s, y + 0.62), nn());
      }
    }
    // Queen St front, ground storey and mezzanine: five arched openings (door in the middle)
    const bayU = [C - 10.3, C - 5.15, C, C + 5.15, C + 10.3];
    for (let i = 0; i < 5; i++) {
      const s = bayU[i];
      if (i === 2) {
        M.arch(granR, P3(Fo, s, 0, Yd), Fo.u, Fo.v, 3.4, 5.7, 'round', 0.05); M.arch(bronze, P3(Fo, s, 0, Yd), Fo.u, Fo.v, 2.7, 5.0, 'round', 0.09); M.arch(dkg, P3(Fo, s, 0, Yd + 0.5), Fo.u, Fo.v, 2.3, 4.2, 'round', 0.12);
        panel(M, bronze, Fo, s - 1.15, s + 1.15, 0.13, Yd + 0.45, Yd + 1.6);
        for (let k = 0; k < 3; k++) M.box(gran, Fo, s - 2.1, s + 2.1, 0, 0.9 - k * 0.3, Yd + k * 0.15, Yd + k * 0.15 + 0.15);
        M.box(sandL, Fo, s - 0.25, s + 0.25, 0, 0.25, Yd + 5.8, Yd + 6.35);
      } else {
        const w = (i === 0 || i === 4) ? 1.5 : 1.9;
        M.arch(sandL, P3(Fo, s, 0, Yd + 2.1), Fo.u, Fo.v, w + 0.5, 4.8, 'round', 0.03);
        M.arch(gl, P3(Fo, s, 0, Yd + 2.3), Fo.u, Fo.v, w, 4.4, 'round', 0.06);
        glBars(M, grille, P3(Fo, s, 0, Yd + 2.3), Fo.u, Fo.v, w, 4.4, 5, 3, 0.1, 0.05, 4.4 - w / 2);
        M.box(sandL, Fo, s - 0.2, s + 0.2, 0, 0.22, Yd + 6.75, Yd + 7.25);
      }
      win(M, Fo, s, 0, Yd + 7.45, 0.9, 1.0, 'flat', gl, sandL, 0.05); glBars(M, grille, P3(Fo, s, 0, Yd + 7.45), Fo.u, Fo.v, 0.9, 1.0, 3, 1, 0.08, 0.04);
    }
    // console brackets and frieze panels on the cornice slab
    for (let k = 0; k < 7; k++) { const s = 0.9 + k * (W - 1.8) / 6; M.box(sandL, Fo, s - 0.25, s + 0.25, 0, 0.45, Yd + 8.45, Yd + 9.2); M.box(shade, Fo, s - 0.18, s + 0.18, 0.45, 0.5, Yd + 8.6, Yd + 9.1); }
    for (const s of [C - 7.2, C, C + 7.2]) { panel(M, shade, Fo, s - 2.6, s + 2.6, 0.56, Yd + 9.35, Yd + 9.75); disc(Fo, sandL, s, 0.58, Yd + 9.55, 0.16, 8); }
    // piano nobile: four giant fluted Ionic columns
    const colS = [C - 6.45, C - 2.15, C + 2.15, C + 6.45];
    for (const s of colS) {
      const q = Fo.w(s, -0.15), Fc = frame(q, Fo.u);
      M.box(colK, Fc, -0.78, 0.78, -0.78, 0.78, Yp, Yp + 0.35);
      M.cylinder(colK, q[0], q[1], 0.58, 0.5, Yp + 0.35, Ye - 1.0, 16, false);
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), rr = 0.575 - 0.06 * 0.5, tx = -sa * 0.045, tz = ca * 0.045, nn = [ca, 0, sa];
        const at = (y, sg) => { const t = (y - Yp - 0.35) / (Ye - 1.0 - Yp - 0.35), r = 0.58 - 0.08 * t + 0.006; return [q[0] + ca * r + tx * sg, y, q[1] + sa * r + tz * sg]; };
        M.quad(flute, at(Yp + 0.8, -1), at(Yp + 0.8, 1), at(Ye - 1.4, 1), at(Ye - 1.4, -1), nn);
      }
      M.cylinder(colK, q[0], q[1], 0.5, 0.72, Ye - 1.0, Ye - 0.8, 16, false);
      for (const sg of [-1, 1]) M.box(colK, Fc, sg > 0 ? 0.5 : -0.9, sg > 0 ? 0.9 : -0.5, -0.55, 0.55, Ye - 1.0, Ye - 0.4);
      M.box(sandL, Fc, -0.9, 0.9, -0.62, 0.62, Ye - 0.4, Ye);
    }
    // loggia back wall: three bays of windows over three floors, swag panels between, wreath roundels
    M.quad(backK, P3(Fo, PW, -LD + 0.012, Yp), P3(Fo, W - PW, -LD + 0.012, Yp), P3(Fo, W - PW, -LD + 0.012, Ye), P3(Fo, PW, -LD + 0.012, Ye), nOf(Fo));
    for (const s of [C - 4.3, C, C + 4.3]) for (let f = 0; f < 3; f++) {
      const y = Yp + f * FH + 0.95, d0 = -LD + 0.02;
      panel(M, deep, Fo, s - 1.0, s + 1.0, d0, y - 0.2, y + 1.95);
      M.box(sandL, Fo, s - 1.05, s + 1.05, d0, d0 + 0.14, y - 0.3, y - 0.12);
      M.box(sandL, Fo, s - 1.05, s + 1.05, d0, d0 + 0.14, y + 1.85, y + 2.0);
      for (const sg of [-1, 1]) M.box(sandL, Fo, s + sg * 0.88 - 0.1, s + sg * 0.88 + 0.1, d0, d0 + 0.12, y - 0.12, y + 1.85);
      win(M, Fo, s, -LD + 0.04, y, 1.5, 1.7, 'flat', gl, null, 0.05); glBars(M, dkI, P3(Fo, s, -LD + 0.04, y), Fo.u, Fo.v, 1.5, 1.7, 3, 2, 0.09, 0.05);
      if (f < 2) { panel(M, shade, Fo, s - 0.9, s + 0.9, -LD + 0.03, y + 2.0, y + 3.0); disc(Fo, sandL, s, -LD + 0.05, y + 2.5, 0.27, 10); }
    }
    for (const s of [C - 4.3, C, C + 4.3]) { panel(M, deep, Fo, s - 0.85, s + 0.85, -LD + 0.02, Yp + 0.1, Yp + 1.1); M.box(sandL, Fo, s - 0.95, s + 0.95, -LD + 0.02, -LD + 0.16, Yp, Yp + 0.12); win(M, Fo, s, -LD + 0.04, Yp + 0.2, 1.5, 0.8, 'flat', gl, null, 0.05); glBars(M, dkI, P3(Fo, s, -LD + 0.04, Yp + 0.2), Fo.u, Fo.v, 1.5, 0.8, 3, 1, 0.09, 0.04); }
    // corner piers: a window a floor, shallow pilaster strips, floor belts
    for (const s of [PW / 2, W - PW / 2]) for (let f = 0; f < 3; f++) { const y = Yp + f * FH + 1.0; win(M, Fo, s, 0, y, 1.1, 1.5, 'flat', gl, sandL, 0.05); glBars(M, dkI, P3(Fo, s, 0, y), Fo.u, Fo.v, 1.1, 1.5, 2, 2, 0.09, 0.045); }
    for (const [a, c] of [[PW - 0.6, PW], [W - PW, W - PW + 0.6]]) M.box(sandL, Fo, a, c, 0, 0.16, Yp, Ye);
    // entablature: blank frieze with a roundel at each end
    for (const s of [PW + 0.5, W - PW - 0.5]) { disc(Fo, dkI, s, 0.02, Yd + 22.5, 0.3, 10); disc(Fo, sand, s, 0.03, Yd + 22.5, 0.2, 10); }
    // attic windows (front)
    for (const s of [PW / 2, C - 4.3, C, C + 4.3, W - PW / 2]) { win(M, Fo, s, -0.75, Yc + 0.9, 1.1, 1.5, 'flat', gl, sandL, 0.05); }
    // side faces (George St / north-east / rear): arched ground windows, small mezzanine lights, three floors of windows, attic
    const skipF = (e) => e.n[0] * nF[0] + e.n[1] * nF[1] > 0.5;
    windows(M, ring, { y0: Yd, fh: 1, storeys: 1, sill: 2.3, h: 4.2, w: 1.4, bay: 3.6, kind: 'round', glass: gl, surround: sandL, bars: grille, minEdge: 4, skip: skipF });
    windows(M, ring, { y0: Yd, fh: 1, storeys: 1, sill: 7.4, h: 1.0, w: 0.8, bay: 3.6, kind: 'flat', glass: gl, surround: sandL, minEdge: 4, skip: skipF });
    windows(M, ring, { y0: Yp, fh: FH, storeys: 3, sill: 1.0, h: 1.6, w: 1.1, bay: 3.6, kind: 'flat', glass: gl, surround: sandL, bars: dkI, minEdge: 4, skip: skipF });
    windows(M, ri, { y0: Yc, fh: 1, storeys: 1, sill: 0.9, h: 1.5, w: 1.1, bay: 3.6, kind: 'flat', glass: gl, surround: sandL, minEdge: 4, skip: skipF });
    // corner door on George St: polished granite surround
    { const Fg = foF([268.55, 829.46], [-0.757, 0.653]), s = 2.8, q = Fg.w(s, 0), gy = G(q[0], q[1]);
      M.box(granL, Fg, s - 1.35, s + 1.35, 0, 0.3, gy, gy + 0.3); panel(M, dkg, Fg, s - 0.9, s + 0.9, 0.06, gy + 0.3, gy + 3.5);
      for (const sg of [-1, 1]) M.box(gran, Fg, s + sg * 1.05 - 0.2, s + sg * 1.05 + 0.2, 0, 0.3, gy + 0.3, gy + 3.9);
      M.box(gran, Fg, s - 1.35, s + 1.35, 0, 0.4, gy + 3.9, gy + 4.4); M.box(granL, Fg, s - 1.5, s + 1.5, 0, 0.5, gy + 4.4, gy + 4.6, { bottom: true }); }
    twoSided(M, roofK);
  }
  return { key: 'bank_nsw', name: 'Bank of New South Wales (33 Queen St)', ids, M };
}

// ---- Craigston (Atkinson & Conrad 1927, QHR 600165; 217 Wickham Tce). [S] QHR + Commons craig1/craig2: eight-storey Spanish Mission apartments in pale painted render (the old map override
// painted it brick-red: wrong). Front (SSE, onto Wickham Tce) = ring edge 1->2 (17.2 m, outward bearing 156): a rounded oriel tower on the left (a stacked half-round bow a floor over a corbel, tile hip cap over a
// three-arch top storey), a shaped Mission gable bay in the middle (three window columns, arched red-hooded top row, oculus, round-arched entrance with granite steps and two balconettes), a right bay with wide
// multi-light casements under a projecting tile eave. The east flank (stepped, two small notches) is ribbon casements with louvres. Frame Fo: O = ring vertex 1 (west end of the front), u runs ESE, v outward.
// Heights [I] +-1 m: ground storey 4.0, floors 3.6, parapet 29.6, tile hips to 31.9, gable peak 33.2 (the map's 33.2 m). No numerals or plaques.
function craigston(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const wall = KEYS.render('#d8d4c6'), trim = KEYS.render('#ece6d6'), sashK = KEYS.render('#f4f0e4'), hoodK = KEYS.render('#9a4a3e'), granite = KEYS.stone('#9a8f86'), tileK = KEYS.roofT('#8a4a38'),
    flatK = KEYS.matte('#85817a'), door = KEYS.timber('#5a3a22'), iron = KEYS.iron('#33342f'), gl = KEYS.glass, dkg = KEYS.dark;
  const dsc = (Fo, key, s, d, y, r, n = 14) => { const pts = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pts.push(P3(Fo, s + Math.cos(a) * r, d, y + Math.sin(a) * r)); } M.fan(key, pts, nOf(Fo)); };
  for (const b of byId.get(44362503) || []) {
    ids.add(b.id);
    const ring = b.ring, Yd = b.y0, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, nF = dirB(156), eF = dirB(66);
    const Fo = foF([247.43, 222.38], nF), G0 = Yd + 4.0, FH = 3.6, YT = Yd + 29.6, F2 = frame(Fo.c, Fo.u);
    const front = (e) => e.n[0] * nF[0] + e.n[1] * nF[1] > 0.5, east = (e) => e.n[0] * eF[0] + e.n[1] * eF[1] > 0.5;
    // body
    M.wallRing(granite, ring, base, Yd + 0.7); M.wallRing(wall, ring, Yd + 0.7, YT);
    M.cap(flatK, ring, YT - 0.05, true); twoSided(M, flatK);
    band(M, trim, ring, YT - 0.5, 0.5, 0.2); band(M, trim, ring, G0 - 0.1, 0.22, 0.1);
    for (const s of [4.6, 12.0]) M.box(trim, Fo, s - 0.14, s + 0.14, 0, 0.1, G0, YT - 0.5);
    // left tower: stacked half-round bows over a corbel, three-arch top storey, tile hip cap
    { const cu = 2.3, R = 1.9, NS = 8, bp = (r, a, y) => P3(Fo, cu + r * Math.cos(a), r * Math.sin(a), y), bn = (a) => [Fo.u[0] * Math.cos(a) + Fo.v[0] * Math.sin(a), 0, Fo.u[1] * Math.cos(a) + Fo.v[1] * Math.sin(a)];
      const c = Fo.w(cu, 0); M.cylinder(trim, c[0], c[1], 0.9, R + 0.2, G0 - 1.0, G0 + 0.15, 10, false);
      for (let k = 0; k < 6; k++) {
        const yb = G0 + k * FH;
        for (let i = 0; i < NS; i++) {
          const a0 = i / NS * Math.PI, a1 = (i + 1) / NS * Math.PI, am = (a0 + a1) / 2;
          M.quad(wall, bp(R, a0, yb + 0.15), bp(R, a1, yb + 0.15), bp(R, a1, yb + 3.0), bp(R, a0, yb + 3.0), bn(am));
          M.quad(gl, bp(R + 0.03, a0 + 0.1, yb + 0.75), bp(R + 0.03, a1 - 0.1, yb + 0.75), bp(R + 0.03, a1 - 0.1, yb + 2.65), bp(R + 0.03, a0 + 0.1, yb + 2.65), bn(am));
          M.quad(sashK, bp(R + 0.04, a0 - 0.02, yb + 0.75), bp(R + 0.04, a0 + 0.02, yb + 0.75), bp(R + 0.04, a0 + 0.02, yb + 2.65), bp(R + 0.04, a0 - 0.02, yb + 2.65), bn(a0));
          M.quad(sashK, bp(R + 0.04, a0, yb + 1.68), bp(R + 0.04, a1, yb + 1.68), bp(R + 0.04, a1, yb + 1.74), bp(R + 0.04, a0, yb + 1.74), bn(am));
          M.quad(trim, bp(R + 0.2, a0, yb + 3.0), bp(R + 0.2, a1, yb + 3.0), bp(R + 0.2, a1, yb + 3.18), bp(R + 0.2, a0, yb + 3.18), bn(am));
        }
        const pts = [bp(0, 0, yb + 3.18)]; for (let i = 0; i <= NS; i++) pts.push(bp(R + 0.2, i / NS * Math.PI, yb + 3.18)); M.fan(trim, pts, [0, 1, 0]);
      }
      for (const s of [1.0, 2.3, 3.6]) win(M, Fo, s, 0, G0 + 6 * FH + 0.9, 0.7, 1.5, 'round', gl, hoodK, 0.06);
      M.hip(tileK, Fo, 0, 4.6, -6.2, 0, YT, YT + 2.3, 0.7);
    }
    // centre bay: three window columns, arched red-hooded top row, balconettes, shaped gable with oculus
    for (const s of [6.2, 8.3, 10.4]) {
      for (let k = 0; k < 6; k++) { const yw = G0 + k * FH + 0.9; win(M, Fo, s, 0, yw, 0.95, 1.7, 'flat', gl, sashK, 0.06); glBars(M, sashK, P3(Fo, s, 0, yw), Fo.u, Fo.v, 0.95, 1.7, 3, 1, 0.075, 0.08); }
      win(M, Fo, s, 0, G0 + 6 * FH + 0.9, 0.9, 1.6, 'round', gl, hoodK, 0.06);
    }
    for (const s of [6.2, 10.4]) { const yb = G0 + 3 * FH; M.box(trim, Fo, s - 0.75, s + 0.75, 0, 0.6, yb + 0.1, yb + 0.28); balus(M, iron, Fo, s - 0.7, s + 0.7, 0.56, yb + 0.28, 0.95, 0.3, 0.04); }
    { const pts = [[4.8, 0], [4.8, 0.5], [5.35, 0.9], [5.5, 1.5], [6.0, 1.7], [6.6, 2.3], [7.2, 3.1], [7.7, 3.4], [8.3, 3.6], [8.9, 3.4], [9.4, 3.1], [10.0, 2.3], [10.6, 1.7], [11.1, 1.5], [11.25, 0.9], [11.8, 0.5], [11.8, 0]];
      const Y = YT - 0.1, cc = [8.3, 1.6];
      for (const [a, c2, d2] of earClip(pts)) { M.tri(wall, P3(Fo, a[0], 0.02, Y + a[1]), P3(Fo, c2[0], 0.02, Y + c2[1]), P3(Fo, d2[0], 0.02, Y + d2[1]), nOf(Fo)); M.tri(wall, P3(Fo, a[0], -0.4, Y + a[1]), P3(Fo, c2[0], -0.4, Y + c2[1]), P3(Fo, d2[0], -0.4, Y + d2[1]), [-Fo.v[0], 0, -Fo.v[1]]); }
      for (let i = 1; i < pts.length - 1; i++) { const p = pts[i], q = pts[i + 1], hn = [(p[0] + q[0]) / 2 - cc[0], (p[1] + q[1]) / 2 - cc[1]], l = Math.hypot(hn[0], hn[1]) || 1;
        M.quad(trim, P3(Fo, p[0], 0.02, Y + p[1]), P3(Fo, q[0], 0.02, Y + q[1]), P3(Fo, q[0], -0.4, Y + q[1]), P3(Fo, p[0], -0.4, Y + p[1]), [Fo.u[0] * hn[0] / l, hn[1] / l, Fo.u[1] * hn[0] / l]); }
      dsc(Fo, hoodK, 8.3, 0.04, Y + 1.7, 0.55, 16); dsc(Fo, dkg, 8.3, 0.06, Y + 1.7, 0.36, 16); }
    // entrance: moulded round arch, timber double door, fanlight, granite steps, piers
    M.arch(trim, P3(Fo, 8.3, 0, Yd + 0.5), Fo.u, Fo.v, 3.9, 4.3, 'round', 0.05); M.arch(wall, P3(Fo, 8.3, 0, Yd + 0.5), Fo.u, Fo.v, 3.5, 3.9, 'round', 0.08); M.arch(dkg, P3(Fo, 8.3, 0, Yd + 0.5), Fo.u, Fo.v, 3.1, 3.5, 'round', 0.11);
    panel(M, door, Fo, 7.4, 9.2, 0.14, Yd + 0.5, Yd + 2.9); win(M, Fo, 8.3, 0.12, Yd + 2.95, 1.8, 0.8, 'round', gl, null, 0.05);
    for (let i = 0; i < 4; i++) M.box(granite, Fo, 6.7, 9.9, 0, 0.4 * (i + 1), base, Yd + 0.5 - 0.15 * i);
    for (const s of [6.35, 10.25]) M.box(trim, Fo, s - 0.2, s + 0.2, 0, 0.3, Yd + 0.5, Yd + 1.6);
    for (const s of [1.2, 3.4, 5.2, 11.5, 13.0, 15.9]) win(M, Fo, s, 0, Yd + 1.0, 0.5, 1.8, 'flat', gl, trim, 0.06);
    // right bay: wide multi-light casements, small arched top pair, projecting tile eave
    for (let k = 0; k < 6; k++) {
      const yb = G0 + k * FH + 0.9; win(M, Fo, 14.6, 0, yb, 3.0, 1.7, 'flat', gl, trim, 0.06); glBars(M, trim, P3(Fo, 14.6, 0, yb), Fo.u, Fo.v, 3.0, 1.7, 6, 2, 0.075, 0.06);
      M.box(trim, Fo, 12.8, 16.4, 0, 0.14, yb - 0.14, yb);
    }
    for (const s of [13.5, 15.7]) win(M, Fo, s, 0, G0 + 6 * FH + 0.9, 0.8, 1.4, 'round', gl, trim, 0.06);
    M.hip(tileK, Fo, 12.0, 17.23, -8.7, 0, YT, YT + 2.2, 0.9);
    M.hip(tileK, Fo, 11.6, 16.85, -21.6, -12.5, YT, YT + 2.0, 0.8);
    twoSided(M, tileK);
    // side faces: ground slits, east ribbon casements with louvres, single windows west and rear
    windows(M, ring, { y0: Yd, fh: 1, storeys: 1, sill: 1.0, h: 1.7, w: 0.7, bay: 3.0, kind: 'flat', glass: gl, surround: trim, bars: trim, minEdge: 3, skip: front });
    windows(M, ring, { y0: G0, fh: FH, storeys: 7, sill: 0.9, h: 1.7, w: 2.1, bay: 3.0, kind: 'flat', glass: gl, surround: trim, bars: trim, minEdge: 3, skip: (e) => !east(e) });
    windows(M, ring, { y0: G0, fh: FH, storeys: 7, sill: 0.9, h: 1.6, w: 0.95, bay: 3.0, kind: 'flat', glass: gl, surround: trim, bars: trim, minEdge: 3, skip: (e) => front(e) || east(e) });
  }
  return { key: 'craigston', name: 'Craigston (217 Wickham Tce)', ids, M };
}

// ---- Webber House (1904, QHR 600079; 439 Ann St beside St John's Cathedral). [S] QHR + Commons webber1: a Gothic Revival two-storey building (NOT the map's six-level box: the 25 m height is a neighbour
// guess): pale tuff/sandstone ashlar ground storey, orange-red face brick above with stone string courses, steep tiled gables (pinkish patchwork on the cross-gable, dark brown on the long wing), pointed lancets
// with stone hoods, a pointed-arch porch, a low wing with slit windows, a grey sheet-metal rear roof. Plan [M]: the 12-vertex ring is read as five blocks in a frame F at ring vertex 0 (u bearing 49, v bearing 139
// into the site; the street front is v = 0, 23 m): a low hipped wing (u 0..5.1), the main cross-gable B (5.1..17.3, ridge along v), the porch (17.3..23.1), the long wing C (17.3..27.2: tile front, sheet-metal
// rear) and the SW wing A (-4.3..5.1, set back). Heights [I] (photo has no scale): eave 7.0, ridges 12-13.3, low eave 4.2, porch 4.4. No signage.
function webberHouse(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const stoneK = KEYS.stone('#b4a088'), stoneL = KEYS.stone('#c8b99f'), brick = KEYS.brick('#864428'), tileA = KEYS.roofT('#6a5058'), tileB = KEYS.roofT('#9a6a58'), tileC = KEYS.roofT('#8a6256'),
    sheet = KEYS.roofM('#8fa2b8'), gl = KEYS.glass, door = KEYS.timber('#4a3424'), dkg = KEYS.dark;
  for (const b of byId.get(186247884) || []) {
    ids.add(b.id);
    const ring = b.ring, Yd = b.y0, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, F = frame(ring[0], dirB(49)), Fr = frame(F.c, F.v), P = (u, v, y) => P3(F, u, v, y);
    const inR = (u, v, r) => u >= r[0] - 0.01 && u <= r[1] + 0.01 && v >= r[2] - 0.01 && v <= r[3] + 0.01;
    const PORCH = [17.3, 23.3, -0.5, 5.8], LOW = [-0.5, 5.1, -0.5, 6.0], C2 = [17.29, 28, 15.2, 22], EA = 7.0;
    const Hf = (u, v) => inR(u, v, PORCH) ? 4.4 : inR(u, v, LOW) ? 4.2 : inR(u, v, C2) ? 6.0 : EA;
    const edgeRuns = (e) => {
      const n = Math.max(1, Math.ceil(e.l / 0.25)), st = e.l / n, out = [];
      for (let k = 0; k < n; k++) {
        const s = (k + 0.5) * st, q = F.l(e.a[0] + e.t[0] * s - e.n[0] * 0.3, e.a[1] + e.t[1] * s - e.n[1] * 0.3), H = Hf(q[0], q[1]), l = out[out.length - 1];
        if (l && l.H === H) l.s1 = (k + 1) * st; else out.push({ s0: k * st, s1: (k + 1) * st, H });
      }
      return out;
    };
    const eAt = (e, s, d, y) => [e.a[0] + e.t[0] * s + e.n[0] * d, y, e.a[1] + e.t[1] * s + e.n[1] * d];
    const E = edgesOf(ring), idx = (e) => ring.indexOf(e.a);
    // walls: ashlar ground storey, brick above, string courses where the wall is tall enough
    for (const e of E) for (const r of edgeRuns(e)) {
      const nn = [e.n[0], 0, e.n[1]];
      M.quad(stoneK, eAt(e, r.s0, 0, base), eAt(e, r.s1, 0, base), eAt(e, r.s1, 0, Yd + 3.4), eAt(e, r.s0, 0, Yd + 3.4), nn);
      M.quad(brick, eAt(e, r.s0, 0, Yd + 3.4), eAt(e, r.s1, 0, Yd + 3.4), eAt(e, r.s1, 0, Yd + r.H), eAt(e, r.s0, 0, Yd + r.H), nn);
      for (const [y, h, d] of [[3.4, 0.26, 0.08], [6.2, 0.2, 0.06]]) if (r.H > y + h + 0.05) {
        M.quad(stoneL, eAt(e, r.s0, d, Yd + y), eAt(e, r.s1, d, Yd + y), eAt(e, r.s1, d, Yd + y + h), eAt(e, r.s0, d, Yd + y + h), nn);
        M.quad(stoneL, eAt(e, r.s0, 0, Yd + y + h), eAt(e, r.s1, 0, Yd + y + h), eAt(e, r.s1, d, Yd + y + h), eAt(e, r.s0, d, Yd + y + h), [0, 1, 0]);
      }
    }
    // walls that stand above the lower roofs where two blocks meet
    const wallU = (u, v0, v1, y0, y1, sg) => M.quad(brick, P(u, v0, Yd + y0), P(u, v1, Yd + y0), P(u, v1, Yd + y1), P(u, v0, Yd + y1), [F.u[0] * sg, 0, F.u[1] * sg]);
    const wallV = (v, u0, u1, y0, y1, sg) => M.quad(brick, P(u0, v, Yd + y0), P(u1, v, Yd + y0), P(u1, v, Yd + y1), P(u0, v, Yd + y1), [F.v[0] * sg, 0, F.v[1] * sg]);
    wallU(5.1, 0, 5.9, 4.2, EA, -1); wallV(5.9, -0.14, 5.1, 4.2, EA, -1); wallU(17.3, 0, 5.7, 4.4, EA, 1); wallV(5.7, 17.3, 23.2, 4.4, EA, -1); wallV(15.2, 17.3, 27.2, 6.0, EA, 1);
    // roofs: gables (ridge along v: frame Fr has u along F.v), a hip over the low wing
    const rise = (span, deg) => span / 2 * Math.tan(deg * Math.PI / 180);
    const gab = (key, u0, u1, v0, v1, ye, rs) => M.gable(key, Fr, v0, v1, -u1, -u0, Yd + ye, Yd + ye + rs, 0.3);
    const rA = rise(9.4, 47), rB = Math.min(rise(12.2, 46), 6.3), rC = rise(9.9, 46), rP = rise(5.8, 43);
    gab(tileC, -4.3, 5.1, 5.9, 20.5, EA, rA); gab(tileB, 5.1, 17.3, 0, 15.3, EA, rB); gab(tileA, 17.3, 27.2, 5.7, 15.2, EA, rC); gab(sheet, 17.3, 27.2, 15.2, 21.2, 6.0, 3.7); gab(tileB, 17.3, 23.1, 0, 5.7, 4.4, rP);
    M.hip(tileC, F, 0, 5.1, 0, 5.9, Yd + 4.2, Yd + 6.0, 0.3);
    // patchwork tiles: lighter and darker squares laid 0.03 m proud of the slopes (ridge along v)
    const patch = (u0, u1, v0, v1, ye, rs, kLo, kHi) => {
      const um = (u0 + u1) / 2, nr = 4, nc = Math.max(2, Math.round((v1 - v0) / 1.3)), cw = (v1 - v0) / nc;
      for (let sd = 0; sd < 2; sd++) for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) {
        const h = (i * 7 + j * 13 + sd * 5 + Math.round(u0 + v0)) % 11; if (h > 4) continue;
        const ua = sd ? u1 + (um - u1) * i / nr : u0 + (um - u0) * i / nr, ub = sd ? u1 + (um - u1) * (i + 1) / nr : u0 + (um - u0) * (i + 1) / nr, ya = Yd + ye + rs * i / nr, yb = Yd + ye + rs * (i + 1) / nr, va = v0 + j * cw + 0.12, vb = v0 + (j + 1) * cw - 0.12;
        const dy = 0.04 + (sd ? 0 : 0); M.quad(h % 2 ? kLo : kHi, P(ua, va, ya + dy), P(ua, vb, ya + dy), P(ub, vb, yb + dy), P(ub, va, yb + dy), [0, 1, 0]);
      }
    };
    const pLo = KEYS.roofT('#7a5a56'), pHi = KEYS.roofT('#c8a89c');
    patch(5.1, 17.3, 0, 15.3, EA, rB, pLo, pHi); patch(17.3, 23.1, 0, 5.7, 4.4, rP, pLo, pHi); patch(-4.3, 5.1, 5.9, 20.5, EA, rA, pLo, pHi);
    twoSided(M, pLo); twoSided(M, pHi);
    for (const k of [tileA, tileB, tileC, sheet]) twoSided(M, k);
    // gable ends: brick triangle, stone coping, two string courses, and a window or quatrefoil
    const gE = (u0, u1, v, sg, ye, rs, fn) => {
      const um = (u0 + u1) / 2, yA = Yd + ye, yR = yA + rs, n = [F.v[0] * sg, 0, F.v[1] * sg], span = u1 - u0;
      M.tri(brick, P(u0, v, yA), P(u1, v, yA), P(um, v, yR), n);
      const Fg = sg < 0 ? foF(F.w(u1, v), [-F.v[0], -F.v[1]]) : foF(F.w(u0, v), F.v);
      rake(M, stoneL, Fg, -0.15, yA - 0.05, span / 2, yR + 0.12, 0.3, -0.04, 0.12); rake(M, stoneL, Fg, span / 2, yR + 0.12, span + 0.15, yA - 0.05, 0.3, -0.04, 0.12);
      for (const f of [0.3, 0.58]) { const y = yA + f * rs, w = span / 2 * (1 - f) - 0.25; if (w > 0.2) panel(M, stoneL, Fg, span / 2 - w, span / 2 + w, 0.04, y, y + 0.17); }
      if (fn) fn(Fg, span, yA, rs);
    };
    const quatre = (Fg, s, y) => { for (const [a, r] of [[0, 0.62]]) { const pts = []; for (let i = 0; i < 12; i++) { const t = i / 12 * Math.PI * 2; pts.push(P3(Fg, s + Math.cos(t) * r, 0.06, y + Math.sin(t) * r)); } M.fan(stoneL, pts, nOf(Fg)); }
      for (let i = 0; i < 4; i++) { const t = i * Math.PI / 2 + Math.PI / 4, pts = []; for (let j = 0; j < 8; j++) { const a2 = j / 8 * Math.PI * 2; pts.push(P3(Fg, s + Math.cos(t) * 0.24 + Math.cos(a2) * 0.18, 0.09, y + Math.sin(t) * 0.24 + Math.sin(a2) * 0.18)); } M.fan(dkg, pts, nOf(Fg)); } };
    const lanc = (Fg, s, y, h) => { for (const o of [-0.3, 0.3]) win(M, Fg, s + o, 0.04, y, 0.45, h, 'pointed', gl, stoneL, 0.06); };
    gE(5.1, 17.3, 0, -1, EA, rB, (Fg, sp, yA) => lanc(Fg, sp / 2, yA + 2.0, 1.5));
    gE(5.1, 17.3, 15.3, 1, EA, rB, (Fg, sp, yA) => lanc(Fg, sp / 2, yA + 2.0, 1.5));
    gE(-4.3, 5.1, 5.9, -1, EA, rA, (Fg, sp, yA) => lanc(Fg, sp / 2, yA + 1.4, 1.5));
    gE(-4.3, 5.1, 20.5, 1, EA, rA, (Fg, sp, yA) => lanc(Fg, sp / 2, yA + 1.4, 1.5));
    gE(17.3, 27.2, 5.7, -1, EA, rC, (Fg, sp, yA, rs) => quatre(Fg, sp / 2, yA + rs * 0.7));
    gE(17.3, 27.2, 15.2, 1, EA, rC, null);
    gE(17.3, 27.2, 21.2, 1, 6.0, 3.7, null);
    gE(17.3, 23.1, 0, -1, 4.4, rP, (Fg, sp, yA, rs) => quatre(Fg, sp / 2, yA + rs * 0.55));
    // street front, helper: the outward frame on a face v = c (s runs from u = uB down to uA)
    const sf = (v, sg, uA, uB) => sg < 0 ? { Fo: foF(F.w(uB, v), [-F.v[0], -F.v[1]]), s: (u) => uB - u } : { Fo: foF(F.w(uA, v), F.v), s: (u) => u - uA };
    const doorway = (Fo, s, w, h) => { M.arch(stoneL, P3(Fo, s, 0, Yd + 0.2), Fo.u, Fo.v, w + 0.7, h + 0.5, 'pointed', 0.06); M.arch(door, P3(Fo, s, 0, Yd + 0.2), Fo.u, Fo.v, w, h, 'pointed', 0.1); M.arch(dkg, P3(Fo, s, 0, Yd + 0.2 + h * 0.7), Fo.u, Fo.v, w * 0.5, h * 0.3, 'pointed', 0.12); };
    // low wing: pointed door and slit windows
    { const { Fo, s } = sf(0, -1, 0, 5.1); doorway(Fo, s(1.4), 1.1, 2.5); for (const u of [2.9, 3.7, 4.5]) win(M, Fo, s(u), 0, Yd + 1.1, 0.4, 1.5, 'flat', gl, stoneL, 0.06); M.box(stoneK, F, 0.6, 2.3, -0.8, 0, base, Yd + 0.2); }
    // main cross-gable: buttresses, two pairs of ground lancets, the tall upper lancet pair under a hood
    { const { Fo, s } = sf(0, -1, 5.1, 17.3);
      for (const u of [5.1, 16.7]) { M.box(stoneK, F, u, u + 0.6, -0.5, 0, base, Yd + 4.2); M.box(stoneL, F, u - 0.08, u + 0.68, -0.58, 0, Yd + 4.2, Yd + 4.4); }
      for (const u of [8.0, 14.4]) lanc(Fo, s(u), Yd + 0.9, 1.9);
      for (const u of [7.4, 15.0]) win(M, Fo, s(u), 0, Yd + 4.6, 0.45, 1.4, 'pointed', gl, stoneL, 0.06);
      M.arch(stoneL, P3(Fo, s(11.2), 0, Yd + 3.95), Fo.u, Fo.v, 2.3, 3.5, 'pointed', 0.05);
      for (const o of [-0.5, 0.5]) M.arch(gl, P3(Fo, s(11.2) + o, 0, Yd + 4.15), Fo.u, Fo.v, 0.8, 2.9, 'pointed', 0.08);
      M.box(stoneL, F, 10.15, 12.25, -0.1, 0, Yd + 3.7, Yd + 3.95); }
    // porch: pointed-arch entrance, steps
    { const { Fo, s } = sf(0, -1, 17.3, 23.1); doorway(Fo, s(20.2), 1.6, 3.2); M.box(stoneK, F, 18.7, 21.7, -0.9, 0, base, Yd + 0.2); M.box(stoneK, F, 19.0, 21.4, -1.3, -0.9, base, Yd + 0.05); }
    // long wing front (v = 5.7, u 23.2..27.2): ground lancets between piers; SW wing front (v = 5.9, u -4.3..-0.1)
    { const { Fo, s } = sf(5.7, -1, 23.2, 27.2); for (const u of [24.0, 25.2, 26.4]) win(M, Fo, s(u), 0, Yd + 1.0, 0.5, 2.3, 'pointed', gl, stoneL, 0.06); for (const u of [23.6, 24.6, 25.8, 27.0]) M.box(stoneK, F, u - 0.2, u + 0.2, 5.2, 5.7, base, Yd + 3.4); }
    { const { Fo, s } = sf(5.9, -1, -4.3, -0.1); for (const u of [-3.4, -1.2]) { win(M, Fo, s(u), 0, Yd + 1.0, 0.5, 1.8, 'pointed', gl, stoneL, 0.06); win(M, Fo, s(u), 0, Yd + 4.6, 0.5, 1.6, 'pointed', gl, stoneL, 0.06); } }
    // side faces: pointed windows ground and upper, each edge not handled above
    for (const e of E) {
      const i = idx(e); if (e.l < 4.4 || [0, 1, 9, 10, 11].includes(i)) continue;
      const nb = Math.max(1, Math.floor(e.l / 3.0)), pitch = e.l / nb;
      for (let q = 0; q < nb; q++) {
        const s = (q + 0.5) * pitch, rr = edgeRuns(e).find((r) => s >= r.s0 && s <= r.s1), H = rr ? rr.H : EA;
        for (const [y, h] of H > 6.5 ? [[1.0, 1.9], [4.5, 1.7]] : [[1.0, 1.7]]) {
          const Pp = eAt(e, s, 0, Yd + y);
          M.arch(stoneL, [Pp[0], Pp[1] - 0.08, Pp[2]], e.t, e.n, 0.86, h + 0.2, 'pointed', 0.025); M.arch(gl, Pp, e.t, e.n, 0.6, h, 'pointed', 0.05);
        }
      }
    }
  }
  return { key: 'webber_house', name: 'Webber House (439 Ann St)', ids, M };
}

// [L52] Customs House at night: a floodlit cream facade and lit dome. [I] from the building's known floodlighting; no night photo was found. Copies of the facade / trim / dome
// triangles, nudged 0.04-0.06 m along their normals (under the window glass at 0.05), go into site.glow with a warm cream gradient (brightest low, fading to the parapet).
function floodPass(s) {
  const kWall = KEYS.render('#e2d3b2'), kTrim = KEYS.render('#efe6d2'), kBase = KEYS.stone('#a89677'), kCop = KEYS.copper('#6aa595');
  const w = s.M.out.get(kWall); if (!w) return;
  let yb = 1e9; for (let i = 1; i < w.pos.length; i += 3) yb = Math.min(yb, w.pos[i]);
  const y0 = yb - 3, top = y0 + 13, pos = [], col = [];
  const cream = (y, k) => { const h = y - y0; const f = h < 7 ? 1 : Math.max(0.4, 1 - (h - 7) / 7.5 * 0.6); return [Math.min(0.55, 0.5 * f * k), Math.min(0.45, 0.4 * f * k), Math.min(0.3, 0.26 * f * k)]; };
  for (const [key, k] of [[kWall, 1], [kTrim, 1.3], [kBase, 1]]) {
    const b = s.M.out.get(key); if (!b) continue;
    for (let t = 0; t < b.pos.length / 9; t++) {
      const o = t * 9; if (Math.abs(b.nor[o + 1]) >= 0.35) continue;
      const ym = Math.min(b.pos[o + 1], b.pos[o + 4], b.pos[o + 7]); if (ym <= y0 + 2.8) continue;
      for (let v = 0; v < 3; v++) { const q = o + v * 3, y = b.pos[q + 1]; pos.push(b.pos[q] + b.nor[q] * 0.04, y + b.nor[q + 1] * 0.04, b.pos[q + 2] + b.nor[q + 2] * 0.04); const c = y > top ? [0.55, 0.44, 0.28] : cream(y, k); col.push(c[0], c[1], c[2]); }
    }
  }
  const cp = s.M.out.get(kCop);
  if (cp) {
    let yLo = 1e9, yHi = -1e9; for (let i = 1; i < cp.pos.length; i += 3) { yLo = Math.min(yLo, cp.pos[i]); yHi = Math.max(yHi, cp.pos[i]); }
    for (let t = 0; t < cp.pos.length / 9; t++) {
      const o = t * 9, xs = [cp.pos[o], cp.pos[o + 3], cp.pos[o + 6]], ys = [cp.pos[o + 1], cp.pos[o + 4], cp.pos[o + 7]], zs = [cp.pos[o + 2], cp.pos[o + 5], cp.pos[o + 8]];
      if (Math.max(...xs) - Math.min(...xs) < 0.45 && Math.max(...zs) - Math.min(...zs) < 0.45) continue;   // the finial
      for (let v = 0; v < 3; v++) {
        const q = o + v * 3, y = cp.pos[q + 1], h = Math.min(1, Math.max(0, (y - yLo) / Math.max(1, yHi - yLo))), g = 1.5 - 0.9 * h;
        pos.push(cp.pos[q] + cp.nor[q] * 0.06, y + cp.nor[q + 1] * 0.06, cp.pos[q + 2] + cp.nor[q + 2] * 0.06); col.push(0.14 * g, 0.34 * g, 0.3 * g);
      }
    }
  }
  if (pos.length) s.glow = { pos: [...(s.glow ? s.glow.pos : []), ...pos], col: [...(s.glow ? s.glow.col : []), ...col] };
}

// ---- Church House (QHR 600077; Ann St beside St John's Cathedral). [S] Wikipedia/QHR + Commons ch_2009 (full Ann St elevation): two-storey red brick with sandstone bands, a steep tiled gable roof (ridge along Ann St)
// with green gutter and fascia, a broad pointed-arch entry with stone hood, pointed lancets on the ground floor, square-headed upper openings, three cantilevered concrete balconies with green iron rails and a brick oriel.
// NOT the map's four-storey box. Front = NW edge (bearing 320 outward), frame Fo at ring vertex 3 (NE end), u runs SW (left to right from the street), v outward. Heights [I]: plinth 0.6, eaves 7.5, ridge 11.3.
function churchHouse(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const brick = KEYS.brick('#6a3222'), stone = KEYS.stone('#c9a672'), tileK = KEYS.roofT('#5e2c26'), green = KEYS.timber('#2f6b4a'), conc = KEYS.concrete, iron = KEYS.iron('#2f6b4a'), gl = KEYS.glass, dkg = KEYS.dark;
  for (const b of byId.get(106225768) || []) {
    ids.add(b.id);
    const ring = b.ring, Yd = b.y0, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, nF = dirB(320), Fo = foF(ring[3], nF), W = 19.4, D = 12.4, YE = Yd + 7.5, YR = Yd + 11.3;
    const front = (e) => e.a === ring[3];
    M.wallRing(stone, ring, base, Yd + 0.6); M.wallRing(brick, ring, Yd + 0.6, YE);
    for (const [y, h] of [[0.55, 0.2], [2.65, 0.2], [4.0, 0.25], [6.0, 0.25]]) band(M, stone, ring, Yd + y, h, 0.05);
    // roof: gable, ridge along Ann St; raking brick gable ends with stone copes
    const tris = M.gable(tileK, Fo, 0, W, -D, 0, YE, YR, 0.7); twoSided(M, tileK);
    gableEnds(M, brick, stone, tris, Fo, true);
    M.box(green, Fo, -0.7, W + 0.7, 0.64, 0.72, YE - 0.45, YE - 0.1, { top: false });   // gutter / fascia
    // quoins at the front corners
    for (const s0 of [0, W]) for (let k = 0; k < 9; k++) { const w = k % 2 ? 0.5 : 0.8, a = s0 === 0 ? 0 : W - w; M.box(stone, Fo, a, a + w, 0, 0.06, Yd + 0.8 + k * 0.7, Yd + 1.4 + k * 0.7); }
    // ground floor: left doorway, lancets, the great pointed entry
    M.arch(stone, P3(Fo, 2.1, 0, Yd + 0.6), Fo.u, Fo.v, 1.7, 3.0, 'round', 0.05); M.arch(dkg, P3(Fo, 2.1, 0, Yd + 0.6), Fo.u, Fo.v, 1.2, 2.4, 'round', 0.07);
    // lancets: buff pointed head (hood), shadowed reveal, green frame with a mullion and transoms, dark glass, projecting sill
    const reveal = KEYS.matte('#2a2622'), lanG = KEYS.timber('#1f4a34');
    for (const f of [0.23, 0.33, 0.45, 0.70, 0.81, 0.92]) {
      const sx = f * W, y = Yd + 0.9, o = sx * 0.0093 + 0.02;   // the ring edge is skewed ~0.5 deg off the frame: push every layer out with the wall
      M.arch(stone, P3(Fo, sx, o, y - 0.05), Fo.u, Fo.v, 1.0, 2.75, 'pointed', 0.05);
      M.arch(reveal, P3(Fo, sx, o, y + 0.03), Fo.u, Fo.v, 0.78, 2.5, 'pointed', 0.075);
      M.arch(lanG, P3(Fo, sx, o, y + 0.1), Fo.u, Fo.v, 0.56, 2.3, 'pointed', 0.1);
      M.arch(dkg, P3(Fo, sx, o, y + 0.16), Fo.u, Fo.v, 0.46, 2.12, 'pointed', 0.115);
      glBars(M, lanG, P3(Fo, sx, o, y + 0.16), Fo.u, Fo.v, 0.46, 1.6, 1, 3, 0.125, 0.035);
      M.box(stone, Fo, sx - 0.5, sx + 0.5, o, o + 0.16, y - 0.12, y + 0.04);
    }
    { const s = 0.57 * W, P = (y) => P3(Fo, s, 0, y);
      M.arch(stone, P(Yd + 0.6), Fo.u, Fo.v, 3.8, 5.6, 'pointed', 0.03); M.arch(stone, P(Yd + 0.6), Fo.u, Fo.v, 3.2, 4.9, 'pointed', 0.05);
      M.arch(green, P(Yd + 0.6), Fo.u, Fo.v, 2.6, 4.4, 'pointed', 0.08); M.arch(dkg, P(Yd + 0.6), Fo.u, Fo.v, 2.2, 4.1, 'pointed', 0.1);
      panel(M, green, Fo, s - 1.1, s - 0.04, 0.12, Yd + 0.6, Yd + 3.3); panel(M, green, Fo, s + 0.04, s + 1.1, 0.12, Yd + 0.6, Yd + 3.3); }
    // upper floor: square-headed windows, oriel, three balconies
    const bal = (s, w, d) => { M.box(conc, Fo, s - w / 2, s + w / 2, 0, d, Yd + 4.0, Yd + 4.3); balus(M, iron, Fo, s - w / 2 + 0.05, s + w / 2 - 0.05, d - 0.08, Yd + 4.3, 1.0, 0.16, 0.03); };
    win(M, Fo, 0.57 * W, 0, Yd + 4.3, 1.2, 2.4, 'flat', gl, green, 0.06); bal(0.57 * W, 2.3, 0.8);
    win(M, Fo, 0.34 * W, 0, Yd + 4.6, 0.9, 1.9, 'flat', gl, stone, 0.06); bal(0.34 * W, 1.3, 0.5);
    for (const s of [14.4, 15.5]) win(M, Fo, s, 0, Yd + 4.6, 0.85, 1.9, 'flat', gl, stone, 0.06);
    win(M, Fo, 16.7, 0, Yd + 4.3, 0.95, 2.2, 'flat', gl, green, 0.06); bal(16.7, 1.5, 0.5);
    { const c = 2.9; M.box(brick, Fo, c - 1.05, c + 1.05, 0, 0.6, Yd + 4.1, Yd + 6.7); M.box(stone, Fo, c - 1.15, c + 1.15, -0.02, 0.66, Yd + 3.8, Yd + 4.1); M.box(stone, Fo, c - 1.15, c + 1.15, -0.02, 0.66, Yd + 6.7, Yd + 6.85);
      for (const o of [-0.62, 0, 0.62]) win(M, Fo, c + o, 0.6, Yd + 4.7, 0.5, 1.6, 'flat', gl, green, 0.05); }
    // side and rear walls
    const skipF = (e) => front(e);
    windows(M, ring, { y0: Yd, fh: 1, storeys: 1, sill: 0.9, h: 1.8, w: 0.7, bay: 3.2, kind: 'pointed', glass: gl, surround: stone, minEdge: 3, skip: skipF });
    windows(M, ring, { y0: Yd, fh: 1, storeys: 1, sill: 4.6, h: 1.8, w: 0.85, bay: 3.2, kind: 'flat', glass: gl, surround: stone, minEdge: 3, skip: skipF });
  }
  return { key: 'church_house', name: 'Church House (Ann St)', ids, M };
}

// ---- Inchcolm (J I Green & Son 1930, QHR 600170; 73 Wickham Tce). [S] Wikipedia/QHR + Commons inch_2020/2015: four storeys to the parapet (NOT the map's six), English-bond red brick over a rendered ground storey scored as
// ashlar, Georgian front: three bays of white-surrounded 12-pane sashes, a dark arched portico with a canopy and a balcony over it, window boxes, a modillion cornice, a white balustraded parapet and a set-back
// attic under a low tile gable. Front = the 10.8 m south end (ring edge 3 -> 4, outward bearing ~174), frame Fo at ring vertex 3 (west end), u runs east. Heights [I]: ground 4.2, brick to 14.1, cornice 15.6, parapet 17.0, ridge 18.6. No signage.
function inchcolm(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const brick = KEYS.brick('#a35a40'), rend = KEYS.render('#dedad0'), white = KEYS.render('#f0ede4'), joint = KEYS.render('#b8b4a6'), tileK = KEYS.roofT('#a8573a'), dark = KEYS.matte('#26262a'), hedge = KEYS.matte('#3a5a30'), canopyK = KEYS.matte('#18181c'), balK = KEYS.matte('#4a2a26'), flatK = KEYS.matte('#85817a'), gl = KEYS.glass, dkg = KEYS.dark;
  for (const b of byId.get(186079887) || []) {
    ids.add(b.id);
    const ring = b.ring, Yd = b.y0, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, a = ring[3], bb = ring[4], WF = Math.hypot(bb[0] - a[0], bb[1] - a[1]), tF = [(bb[0] - a[0]) / WF, (bb[1] - a[1]) / WF];
    const Fo = foF(a, [-tF[1], tF[0]]), front = (e) => e.a === ring[3], cS = WF / 2, YP = Yd + 15.6, YT = Yd + 17.0;
    M.wallRing(rend, ring, base, Yd + 4.2); M.wallRing(brick, ring, Yd + 4.2, Yd + 15.0);
    band(M, white, ring, Yd + 4.2, 0.18, 0.08); band(M, white, ring, Yd + 14.1, 0.9, 0.1); band(M, white, ring, Yd + 15.0, 0.6, 0.5);
    M.cap(flatK, ring, YP, true); twoSided(M, flatK);
    // parapet: solid on the flanks, a balustrade over the front
    for (const e of edgesOf(ring)) {
      if (front(e)) continue;
      const n3 = [e.n[0], 0, e.n[1]], A = [e.a[0], 0, e.a[1]], B = [e.b[0], 0, e.b[1]];
      M.quad(white, [A[0], YP, A[2]], [B[0], YP, B[2]], [B[0], YT, B[2]], [A[0], YT, A[2]], n3); M.quad(white, [A[0], YP, A[2]], [B[0], YP, B[2]], [B[0], YT, B[2]], [A[0], YT, A[2]], [-n3[0], 0, -n3[2]]);
    }
    band(M, white, ring, YT - 0.1, 0.1, 0.15);
    M.box(white, Fo, 0, WF, 0, 0.3, YP, YP + 0.55); balus(M, dark, Fo, 0.4, WF - 0.4, 0.15, YP + 0.55, 0.8, 0.28, 0.07);
    for (const s of [0.1, cS - 3.0, cS + 3.0, WF - 0.1]) M.box(white, Fo, s - 0.3, s + 0.3, -0.05, 0.35, YP, YT);
    for (const s of [cS - 1.5, cS + 1.5]) M.box(white, Fo, s - 0.2, s + 0.2, 0, 0.3, YP + 0.55, YT - 0.05);
    // dentils under the cornice
    for (let s = 0.3; s < WF - 0.2; s += 0.34) M.box(white, Fo, s, s + 0.18, 0, 0.16, Yd + 14.9, Yd + 15.0, { top: false });
    // set-back attic under a low tile gable, dark pediment end
    const Fr = frame(Fo.c, Fo.v), a0 = 1.5, a1 = WF - 1.5, d1 = 2.3, d0 = 20;
    M.box(dark, Fo, a0, a1, -d0, -d1, YP, Yd + 17.6, { top: false });
    gableEnds(M, dark, white, M.gable(tileK, Fr, -d0, -d1, -a1, -a0, Yd + 17.6, Yd + 18.7, 0.35), Fr, true); twoSided(M, tileK);
    // front: ashlar joints, quoin strips, strings
    for (let y = 0.5; y < 4.1; y += 0.5) M.box(joint, Fo, 0, WF, 0, 0.025, Yd + y, Yd + y + 0.03, { top: false });
    for (let k = 0; Yd + 4.35 + k * 0.62 + 0.55 <= Yd + 14.1; k++) { const w = k % 2 ? 0.28 : 0.42, y = Yd + 4.35 + k * 0.62; M.box(white, Fo, 0, w, 0, 0.045, y, y + 0.55); M.box(white, Fo, WF - w, WF, 0, 0.045, y, y + 0.55); }   // [L79] alternating quoin blocks, not a solid strip
    M.box(white, Fo, 0, WF, 0, 0.07, Yd + 11.1, Yd + 11.4);
    // ground: two arched windows, the portico, canopy and balcony
    for (const s of [cS - 2.9, cS + 2.9]) { win(M, Fo, s, 0, Yd + 0.5, 1.4, 2.6, 'round', gl, white, 0.06); glBars(M, white, P3(Fo, s, 0, Yd + 0.5), Fo.u, Fo.v, 1.4, 2.6, 3, 2, 0.085, 0.04, 1.9); }
    M.box(dark, Fo, cS - 1.8, cS + 1.8, 0, 0.55, Yd, Yd + 4.2);
    M.arch(dkg, P3(Fo, cS, 0, Yd + 0.3), Fo.u, Fo.v, 2.2, 3.1, 'round', 0.58); panel(M, KEYS.timber('#3a2a20'), Fo, cS - 0.95, cS + 0.95, 0.6, Yd + 0.3, Yd + 2.4);
    M.box(canopyK, Fo, cS - 2.0, cS + 2.0, 0, 1.3, Yd + 3.15, Yd + 3.3);
    M.box(white, Fo, cS - 1.9, cS + 1.9, -0.05, 1.0, Yd + 4.2, Yd + 4.5); balus(M, white, Fo, cS - 1.8, cS + 1.8, 0.92, Yd + 4.5, 0.95, 0.2, 0.06);
    for (const s of [cS - 1.8, cS + 1.8]) M.box(white, Fo, s - 0.2, s + 0.2, 0.75, 1.0, Yd + 4.5, Yd + 5.5);
    // upper windows: floors 2-4, white surrounds and 12-pane sashes; planters under floors 2 and 3
    const rows = [[4.9, 2.5, true], [8.4, 2.3, true], [11.5, 2.2, false]];
    for (const [sill, h, pl] of rows) for (const o of [-2.9, 0, 2.9]) {
      const s = cS + o, mid = o === 0 && sill < 5;
      const sl = mid ? 4.7 : sill, hh = mid ? 2.7 : h;
      win(M, Fo, s, 0, Yd + sl, 1.3, hh, 'flat', gl, white, 0.06); glBars(M, white, P3(Fo, s, 0, Yd + sl), Fo.u, Fo.v, 1.3, hh, 2, 3, 0.085, 0.04);
      if (mid) { M.tri(white, P3(Fo, s - 1.0, 0.06, Yd + sl + hh + 0.2), P3(Fo, s + 1.0, 0.06, Yd + sl + hh + 0.2), P3(Fo, s, 0.06, Yd + sl + hh + 0.8), nOf(Fo)); }
      if (pl && o !== 0) { M.box(dark, Fo, s - 0.8, s + 0.8, 0, 0.35, Yd + sill - 0.6, Yd + sill - 0.12); M.box(hedge, Fo, s - 0.75, s + 0.75, 0.03, 0.32, Yd + sill - 0.12, Yd + sill + 0.12); }
    }
    // flank windows
    windows(M, ring, { y0: Yd, fh: 1, storeys: 1, sill: 0.9, h: 1.9, w: 1.0, bay: 3.2, kind: 'flat', glass: gl, minEdge: 3, skip: front });
    windows(M, ring, { y0: Yd + 4.2, fh: 3.3, storeys: 3, sill: 0.9, h: 2.0, w: 1.1, bay: 3.2, kind: 'flat', glass: gl, minEdge: 3, skip: front });
  }
  return { key: 'inchcolm', name: 'Inchcolm (73 Wickham Tce)', ids, M };
}

// ---- United Service Club Premises (183 Wickham Tce, QHR; Montpelier c1910 + the Green House c1907). [S] Wikipedia + Commons usc_montelier / usc_green (2015): to the west a three-storey red brick block (Montpelier)
// over an open brick-pier ground verandah with cream stucco spandrels, brick piers rising to stubs, a tall round-arched white panel and pointed brick gable on the centre bay, a low iron roof behind a parapet and tall
// chimneys; to the east the two-storey timber Green House: gabled projecting bay with fretwork bargeboards, faceted bay windows with red skillion hoods, two-level verandahs and a corner turret with a copper-pink dome.
// Both stand behind a brick retaining wall with white coping, piers, hedges and a dark iron fence, with an entry stair. The map's 17.2 m white box is wrong. Front = ring edge 5 -> 6 (outward bearing ~164), frame Fo
// at ring vertex 5 (west end), u east, v outward. Ring y0 is below the street, so the decks are taken from the terrain at the wall. Heights [I] from photo scale. No signage.
function unitedService(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const brick = KEYS.brick('#78382a'), wallK = KEYS.brick('#6e3428'), cream = KEYS.render('#e0d6c0'), white = KEYS.render('#f0ece0'), cope = KEYS.render('#d8d0c0'), roofI = KEYS.roofM('#8f969a'), roofR = KEYS.roofM('#7a3430');
  const board = KEYS.timber('#b8b378'), trimW = KEYS.timber('#f0ece0'), gutter = KEYS.timber('#1f4a34'), dome = KEYS.iron('#a05a54'), chim = KEYS.brick('#5a3a2c'), hedge = KEYS.matte('#3a5a30'), lawn = KEYS.matte('#4a6a38');
  const canopy = KEYS.matte('#2c5a60'), dkk = KEYS.matte('#26221e'), gl = KEYS.glass, dkg = KEYS.dark;
  for (const b of byId.get(188543073) || []) {
    ids.add(b.id);
    const ring = b.ring; if (ring.length !== 17) continue;
    const a = ring[5], c6 = ring[6], WF = Math.hypot(c6[0] - a[0], c6[1] - a[1]), tF = [(c6[0] - a[0]) / WF, (c6[1] - a[1]) / WF];
    const Fo = foF(a, [-tF[1], tF[0]]), W = WF;
    const base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6;
    const Gw = (() => { const q = Fo.w(W / 2, 3.7); return G(q[0], q[1]); })();
    const T = Gw + 1.7, Yd = T + 0.35, Yg = Yd - 1.0;
    // skirt and the Green House level
    M.wallRing(wallK, ring, base, Yg); M.cap(wallK, ring, Yg - 0.02, true);
    // retaining wall, terrace, hedge, fence, stair
    M.box(wallK, Fo, -3, W, -2.0, 3.35, base, T - 0.3); M.box(lawn, Fo, -3, W, -2.0, 3.35, T - 0.3, T - 0.02);
    M.box(wallK, Fo, W, 38, -2.0, 3.35, base, Yg - 0.1); M.box(lawn, Fo, W, 38, -2.0, 3.35, Yg - 0.1, Yg + 0.2);
    const piersU = [-3.0, 1.4, 5.8, 8.3, 11.3, 15.7, 20.1, 24.5, 28.9, 33.3, 37.7];
    for (let i = 0; i < piersU.length - 1; i++) {
      const u0 = piersU[i], u1 = piersU[i + 1]; if (u0 === 8.3) continue;
      const q0 = Fo.w(u0, 3.8), q1 = Fo.w(u1, 3.8), bs = Math.min(G(q0[0], q0[1]), G(q1[0], q1[1])) - 0.6;
      M.box(wallK, Fo, u0, u1, 3.55, 4.05, bs, T - 0.2); M.box(cope, Fo, u0, u1, 3.4, 4.2, T - 0.2, T);
      if (u0 < 26 && u1 <= 26.1) M.box(hedge, Fo, u0 + 0.3, u1 - 0.3, 2.6, 3.35, T, T + 1.1);
    }
    for (const u of piersU) { const q = Fo.w(u, 3.8), bs = G(q[0], q[1]) - 0.6; M.box(wallK, Fo, u - 0.3, u + 0.3, 3.35, 4.25, bs, T + 0.3); M.box(cope, Fo, u - 0.38, u + 0.38, 3.27, 4.33, T + 0.3, T + 0.42); }
    balus(M, gutter, Fo, 26.6, 37.4, 3.8, T, 1.0, 0.55, 0.04);
    { const q = Fo.w(9.8, 6.0), gs = G(q[0], q[1]); for (let k = 1; k <= 8; k++) M.box(cope, Fo, 8.5, 11.1, 3.6, 3.6 + 0.3 * k, gs - 0.6, T - (k - 1) * (T - gs) / 8); }
    // ---- Montpelier ----
    const D = 25.8, YT = Yd + 11.9, YB = Yd + 2.3;
    M.box(brick, Fo, -0.3, W, -D, 0, Yg - 0.2, Yd - 0.02);
    M.box(brick, Fo, -0.3, W, -D, 0, YB, YT);
    M.box(brick, Fo, 12.7, 18.7, -52, -D, Yg - 0.2, Yd + 9.0);
    M.box(dkk, Fo, 0.7, 18.8, -2.5, -2.2, Yd, YB); M.box(cream, Fo, -0.3, W, -D, -0.0, Yd + 11.85, Yd + 12.0, { top: true });
    // ground storey: brick piers; stucco beam and spandrels
    for (const u of [0.4, 3.6, 6.8, 7.95, 12.2, 15.4, 19.0]) M.box(brick, Fo, u - 0.33, u + 0.33, -0.3, 0.35, Yd, YB);
    M.box(cream, Fo, -0.3, W, -0.1, 0.08, Yd + 2.3, Yd + 2.75); M.box(cream, Fo, 0.4, 7.95, -0.3, 0.12, Yd + 2.3, Yd + 2.5);
    for (const [u0, u1] of [[0.73, 7.6], [12.55, 18.7]]) {
      M.box(cream, Fo, u0, u1, 0, 0.06, Yd + 2.75, Yd + 4.5); M.box(cream, Fo, u0, u1, 0, 0.06, Yd + 6.9, Yd + 8.3);
      M.box(cream, Fo, u0, u1, 0, 0.1, Yd + 10.6, Yd + 10.8);
    }
    M.box(cream, Fo, 8.3, 11.85, 0, 0.06, Yd + 2.75, Yd + 4.5); M.box(cream, Fo, 8.3, 11.85, 0, 0.06, Yd + 6.9, Yd + 8.3);
    for (const u of [7.95, 12.2, 0.4, 19.0]) M.box(brick, Fo, u - 0.33, u + 0.33, -0.05, 0.3, YB, YT + (u > 7 && u < 13 ? 0.9 : 0.5));
    for (const u of [4.35, 15.6]) M.box(brick, Fo, u - 0.17, u + 0.17, -0.05, 0.12, Yd + 4.5, YT);
    // windows: sashes with white frames
    for (const [y, h] of [[4.5, 2.4], [8.3, 2.3]]) for (const u of [1.9, 4.2, 6.5, 13.5, 15.6, 17.7]) {
      win(M, Fo, u, 0.0, Yd + y, 1.5, h, 'flat', gl, white, 0.07); glBars(M, white, P3(Fo, u, 0.0, Yd + y), Fo.u, Fo.v, 1.5, h, 3, 2, 0.1, 0.04);
    }
    win(M, Fo, 10.08, 0, Yd + 4.5, 3.0, 2.4, 'flat', gl, white, 0.07); glBars(M, white, P3(Fo, 10.08, 0, Yd + 4.5), Fo.u, Fo.v, 3.0, 2.4, 5, 2, 0.1, 0.04);
    // centre bay: white round-arched panel, window group, pointed brick gable with coping
    M.arch(white, P3(Fo, 10.08, 0, Yd + 7.6), Fo.u, Fo.v, 3.7, 5.0, 'round', 0.07); win(M, Fo, 10.08, 0.0, Yd + 8.3, 3.0, 2.4, 'flat', gl, null, 0.12); glBars(M, white, P3(Fo, 10.08, 0, Yd + 8.3), Fo.u, Fo.v, 3.0, 2.4, 5, 2, 0.15, 0.04);
    gableEnds(M, brick, cope, [[P3(Fo, 7.62, 0, YT), P3(Fo, 12.53, 0, YT), P3(Fo, 10.08, 0, Yd + 14.3)]], Fo, false);
    // low iron roof behind the parapet, rear wing roof, chimneys
    M.gable(roofI, Fo, -0.3, W, -D, 0, YT, Yd + 13.1, 0.1); twoSided(M, roofI);
    { const Fr = frame(Fo.c, Fo.v); gableEnds(M, brick, cope, M.gable(roofI, Fr, -52, -D, -18.7, -12.7, Yd + 9.0, Yd + 11.0, 0.3), Fr, true); twoSided(M, roofI); }
    for (const [u, v] of [[0.9, -5], [18.4, -5], [15.5, -24]]) { M.box(brick, Fo, u - 0.45, u + 0.45, v - 0.45, v + 0.45, YT, Yd + 15.2); M.box(cope, Fo, u - 0.55, u + 0.55, v - 0.55, v + 0.55, Yd + 15.2, Yd + 15.4); for (const o of [-0.2, 0.2]) { const q = Fo.w(u + o, v); M.cylinder(white, q[0], q[1], 0.12, 0.1, Yd + 15.4, Yd + 16.2, 8, true); } }
    // canopy over the entry
    M.box(canopy, Fo, 8.3, 11.85, 0.1, 1.7, Yd + 2.3, Yd + 2.5, { bottom: true });
    // east face and rear windows (above the Green House eave)
    { const Fe = foF(Fo.w(W, 0), Fo.u); for (const y of [4.5, 8.3]) winRows(M, Fe, [4, 7.2, 10.4, 13.6, 16.8, 20], [Yd + y], 1.3, 2.2, white, gl, 'flat', 0.02); }
    { const Fb = foF(Fo.w(15.7, -52), [-Fo.v[0], -Fo.v[1]]); winRows(M, Fb, [-1.6, 1.6], [Yd + 2.0, Yd + 5.2], 1.3, 2.2, white, gl, 'flat', 0.02); }
    // ---- Green House ----
    const E = Yg + 7.0, wv = -3.4;
    M.box(board, Fo, 19.45, 26.4, -26, wv, Yg - 0.02, E); M.box(board, Fo, 26.4, 36.0, -26, -6.4, Yg - 0.02, E);
    const Fr = frame(Fo.c, Fo.v);
    gableEnds(M, board, trimW, M.gable(roofR, Fr, -26, wv, -26.4, -19.45, E, Yg + 10.0, 0.7), Fr, true); twoSided(M, roofR);
    gableEnds(M, board, trimW, M.gable(roofR, Fr, -26, -6.4, -36.0, -26.4, E, Yg + 9.2, 0.5), Fr, true); twoSided(M, roofR);
    M.box(gutter, Fo, 19.0, 26.9, wv + 0.4, wv + 0.5, E - 0.35, E - 0.05, { top: false });
    // west bay: lattice gable, louvre, bargeboard
    { const cu = 22.9, P = (u, y) => P3(Fo, u, wv + 0.75, y);
      M.tri(trimW, P(cu - 2.7, E + 0.4), P(cu + 2.7, E + 0.4), P(cu, Yg + 9.7), nOf(Fo));
      M.tri(board, P(cu - 2.0, E + 0.55), P(cu + 2.0, E + 0.55), P(cu, Yg + 9.0), nOf(Fo));
      M.arch(dkg, P3(Fo, cu, wv + 0.78, E + 0.6), Fo.u, Fo.v, 1.5, 1.8, 'round', 0.01);
      for (let k = 0; k < 6; k++) { const y = E + 0.9 + k * 0.28, w = 0.65 - k * 0.04; M.box(trimW, Fo, cu - w, cu + w, wv + 0.76, wv + 0.82, y, y + 0.06, { top: false }); } }
    // ground bay window (three lights, red skillion) and the first-floor bay with a hood
    M.box(board, Fo, 21.5, 24.3, wv, wv + 0.7, Yg + 0.5, Yg + 3.3); M.box(board, Fo, 21.5, 24.3, wv, wv + 0.7, Yg + 0.5, Yg + 0.9);
    M.quad(roofR, P3(Fo, 21.2, wv + 1.0, Yg + 3.3), P3(Fo, 24.6, wv + 1.0, Yg + 3.3), P3(Fo, 24.6, wv, Yg + 4.0), P3(Fo, 21.2, wv, Yg + 4.0), [0, 1, 0]); twoSided(M, roofR);
    M.box(gutter, Fo, 21.2, 24.6, wv + 0.95, wv + 1.05, Yg + 3.15, Yg + 3.35, { top: false });
    for (const u of [22.0, 22.9, 23.8]) { win(M, Fo, u, wv + 0.7, Yg + 1.1, 0.7, 1.9, 'flat', gl, trimW, 0.04); glBars(M, trimW, P3(Fo, u, wv + 0.7, Yg + 1.1), Fo.u, Fo.v, 0.7, 1.9, 3, 3, 0.07, 0.03); }
    M.box(board, Fo, 21.5, 24.3, wv, wv + 0.5, Yg + 4.4, Yg + 6.6);
    for (const u of [22.3, 23.5]) { win(M, Fo, u, wv + 0.5, Yg + 4.7, 0.7, 1.6, 'flat', gl, trimW, 0.04); glBars(M, trimW, P3(Fo, u, wv + 0.5, Yg + 4.7), Fo.u, Fo.v, 0.7, 1.6, 2, 3, 0.07, 0.03); }
    M.box(gutter, Fo, 21.3, 24.5, wv, wv + 0.7, Yg + 6.6, Yg + 6.8);
    for (const u of [20.4, 25.4]) { win(M, Fo, u, wv, Yg + 1.2, 0.8, 1.8, 'flat', gl, trimW, 0.05); win(M, Fo, u, wv, Yg + 4.7, 0.8, 1.7, 'flat', gl, trimW, 0.05); }
    // verandahs: lower and upper decks, posts, balustrades, roof with a lattice gable, turret
    const vF = -4.0, vB = -6.4;
    M.box(trimW, Fo, 26.4, 34.4, vF - 0.2, vB, Yg, Yg + 0.15); M.box(trimW, Fo, 26.4, 34.4, vF - 0.2, vB, Yg + 4.2, Yg + 4.45);
    for (const u of [27.0, 29.6, 32.2, 34.2]) for (const [y0, y1] of [[Yg + 0.15, Yg + 4.2], [Yg + 4.45, Yg + 6.9]]) column(M, trimW, trimW, Fo, u, vF, y0, y1, 0.09, 0.25);
    M.box(trimW, Fo, 26.4, 34.4, vF - 0.15, vF + 0.05, Yg + 3.9, Yg + 4.2); M.box(trimW, Fo, 26.4, 34.4, vF - 0.15, vF + 0.05, Yg + 6.55, Yg + 6.9);
    balus(M, trimW, Fo, 26.7, 34.2, vF, Yg + 4.45, 1.0, 0.42, 0.05); balus(M, trimW, Fo, 26.7, 34.2, vF, Yg + 0.15, 0.9, 0.42, 0.05);
    M.box(roofR, Fo, 26.2, 34.8, vB - 0.1, vF - 0.35, Yg + 6.9, Yg + 7.05); twoSided(M, roofR); M.box(gutter, Fo, 26.2, 34.8, vF - 0.4, vF - 0.3, Yg + 6.8, Yg + 7.1);
    { const cu = 28.5; gableEnds(M, trimW, trimW, M.gable(roofR, Fr, vB, vF - 0.3, -cu - 1.7, -cu + 1.7, Yg + 6.95, Yg + 8.3, 0.25), Fr, true); twoSided(M, roofR);
      M.tri(trimW, P3(Fo, cu - 1.5, vF - 0.2, Yg + 7.1), P3(Fo, cu + 1.5, vF - 0.2, Yg + 7.1), P3(Fo, cu, vF - 0.2, Yg + 8.1), nOf(Fo)); }
    for (const u of [28.0, 31.0]) { win(M, Fo, u, vB, Yg + 4.7, 0.9, 1.9, 'flat', gl, trimW, 0.04); win(M, Fo, u, vB, Yg + 0.5, 0.9, 2.2, 'flat', gl, trimW, 0.04); }
    { const q = Fo.w(34.5, -9.0), r = 2.1;
      M.cylinder(board, q[0], q[1], r, r, Yg, Yg + 7.1, 8, false, Math.PI / 8); M.cylinder(gutter, q[0], q[1], r + 0.35, r + 0.35, Yg + 7.0, Yg + 7.3, 8, true, Math.PI / 8);
      M.cylinder(cream, q[0], q[1], r - 0.2, r - 0.2, Yg + 7.3, Yg + 8.8, 8, false, Math.PI / 8); M.dome(dome, q[0], q[1], r + 0.1, Yg + 8.8, 1.9, 12, 4);
      M.cylinder(trimW, q[0], q[1], 0.07, 0.04, Yg + 10.6, Yg + 11.4, 6, true); }
    { const q = Fo.w(30.5, -19); M.box(chim, frame(q, Fo.u), -0.5, 0.5, -0.5, 0.5, E, Yg + 11.2); }
    return { key: 'united_service_club', name: 'United Service Club Premises (183 Wickham Tce)', ids, M };
  }
  return { key: 'united_service_club', name: 'United Service Club Premises (183 Wickham Tce)', ids, M };
}

// ---- Wickham House (F. R. Hall 1923-24, QHR 601180; 155-157 Wickham Tce at Upper Edward St). [S] Wikipedia + Commons (Kerry Raymond): Georgian-style render-over-brick, five levels: rusticated ground storey under a dark
// fascia canopy, four sash floors (three-light splayed oriels on floors 1-3 at the ends of both fronts, curved balcony over a centre bay, scroll-shaped parapets over the oriels), a dentil cornice and a 1960s
// attic of continuous dark windows between thin cream piers. The 6-vertex ring: edge 0 = Upper Edward St (29.7 m, 7 bays), edge 1 = Wickham Tce (11.1 m, 3 bays); the east flank abuts a tower and the
// rear is plain. Heights [I]: ground 5.0, floors 3.3, cornice at 18.2, attic to 21.0. No lettering.
function wickhamHouse(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const wall = KEYS.render('#cdbb8c'), rust = KEYS.render('#a08f62'), joint = KEYS.render('#74694c'), trim = KEYS.render('#d9cca4'), frameK = KEYS.matte('#1f2a24'), canopy = KEYS.matte('#26382e'),
    roofK = KEYS.matte('#8f8c86'), stepK = KEYS.stone('#b8b0a0'), gl = KEYS.glass, dkg = KEYS.dark;
  for (const b of byId.get(187141249) || []) {
    ids.add(b.id);
    const ring = b.ring; if (ring.length !== 6) continue;
    const E = edgesOf(ring), eE = E.find((e) => e.l > 20 && e.n[0] < -0.8), eT = E.find((e) => e.l > 9 && e.n[1] > 0.9); if (!eE || !eT) continue;
    const sideF = (e) => { const u = [e.n[1], -e.n[0]]; return foF(u[0] * e.t[0] + u[1] * e.t[1] > 0 ? e.a : e.b, e.n); };
    const FE = sideF(eE), FT = sideF(eT), Yd = b.y0, YT = Yd + 21, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6;
    const Y0 = Yd + 5.0, FH = 3.3, CORN = Yd + 18.2;
    const gAt = (Fo, s) => { const q = Fo.w(s, 0); return G(q[0], q[1]); };
    // body: rusticated ground storey, render above, flat double-sided roof, cornice, coping
    M.wallRing(rust, ring, base, Y0); M.wallRing(wall, ring, Y0, YT);
    M.cap(roofK, ring, YT - 0.05, true); twoSided(M, roofK);
    band(M, trim, ring, Y0 - 0.1, 0.3, 0.12); band(M, trim, ring, CORN, 0.4, 0.55); band(M, trim, ring, YT - 0.25, 0.3, 0.2);
    // rustication joints and string courses on both fronts
    for (const [Fo, len] of [[FE, eE.l], [FT, eT.l]]) {
      const n = Math.ceil(len / 2.2);
      for (let i = 0; i < n; i++) {
        const s0 = len * i / n, s1 = len * (i + 1) / n, g = Math.min(gAt(Fo, s0), gAt(Fo, s1));
        for (let y = Y0 - 0.65; y > g + 0.25; y -= 0.65) panel(M, joint, Fo, s0, s1, 0.012, y, y + 0.05);
      }
      for (let k = 1; k <= 4; k++) M.box(trim, Fo, 0, len, 0, 0.07, Y0 + (k - 1) * FH + 0.55, Y0 + (k - 1) * FH + 0.7);
      // dentils
      const nd = Math.floor(len / 0.5);
      for (let i = 0; i < nd; i++) { const s = (i + 0.5) * len / nd; M.box(trim, Fo, s - 0.1, s + 0.1, 0, 0.33, CORN - 0.3, CORN, { top: false }); }
    }
    // sash window: cream architrave, dark-green frame, glass, glazing bars, sill
    const sash = (Fo, s, d, yb, w, h) => {
      win(M, Fo, s, d, yb, w, h, 'flat', gl, trim, 0.05);
      glBars(M, frameK, P3(Fo, s, d, yb), Fo.u, Fo.v, w, h, 1, 1, 0.075, 0.07, h);
      M.box(trim, Fo, s - w / 2 - 0.2, s + w / 2 + 0.2, d, d + 0.13, yb - 0.18, yb - 0.04);
    };
    // canted three-light oriel on floors 1-3: back width wb, front wf, projecting pr
    const oriel = (Fo, s, wb, wf, pr) => {
      const pts = [[s - wb / 2, 0], [s - wf / 2, pr], [s + wf / 2, pr], [s + wb / 2, 0]], y0 = Y0 + 0.25, y1 = Y0 + 2 * FH + 3.0 - 0.1 + 0.1;
      for (let i = 0; i < 3; i++) {
        const [p, q] = [pts[i], pts[i + 1]], du = q[0] - p[0], dv = q[1] - p[1], l = Math.hypot(du, dv), nu = -dv / l, nv = du / l;
        const nw = [Fo.u[0] * nu + Fo.v[0] * nv, Fo.u[1] * nu + Fo.v[1] * nv], tw = [Fo.u[0] * du / l + Fo.v[0] * dv / l, Fo.u[1] * du / l + Fo.v[1] * dv / l];
        M.quad(wall, P3(Fo, p[0], p[1], y0), P3(Fo, q[0], q[1], y0), P3(Fo, q[0], q[1], y1), P3(Fo, p[0], p[1], y1), [nw[0], 0, nw[1]]);
        for (let k = 0; k < 3; k++) {
          const yb = Y0 + k * FH + 0.8, w = i === 1 ? 1.15 : 0.5, h = i === 1 ? 1.9 : 1.7, c = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], P = P3(Fo, c[0], c[1], yb);
          M.arch(trim, [P[0] - nw[0] * 0 , yb - 0.1, P[2]], tw, nw, w + 0.3, h + 0.22, 'flat', 0.015);
          M.arch(gl, P, tw, nw, w, h, 'flat', 0.035);
          glBars(M, frameK, P, tw, nw, w, h, 1, 1, 0.06, 0.06, h);
        }
      }
      for (const [yy, up] of [[y0, false], [y1, true]]) M.fan(up ? trim : wall, pts.map(([u, v]) => P3(Fo, u, v, yy)), [0, up ? 1 : -1, 0]);
      M.box(trim, Fo, s - wb / 2 - 0.25, s + wb / 2 + 0.25, 0, pr + 0.4, y1, y1 + 0.3);                 // moulded hood
      M.box(trim, Fo, s - wb / 2 - 0.15, s + wb / 2 + 0.15, 0, 0.2, y1 + 0.3, y1 + 1.0);                 // shaped parapet block
      M.tri(trim, P3(Fo, s - 1.0, 0.2, y1 + 1.0), P3(Fo, s + 1.0, 0.2, y1 + 1.0), P3(Fo, s, 0.2, y1 + 1.55), nOf(Fo));
      M.box(trim, Fo, s - wb / 2 - 0.2, s + wb / 2 + 0.2, 0, pr * 0.6, y0 - 0.3, y0);                    // corbel course
    };
    const balcony = (Fo, s, yb) => { M.box(trim, Fo, s - 1.2, s + 1.2, 0, 0.6, yb, yb + 0.16); balus(M, trim, Fo, s - 1.15, s + 1.15, 0.55, yb + 0.16, 0.8, 0.22, 0.07);
      for (const k of [-0.9, 0.9]) M.box(trim, Fo, s + k - 0.1, s + k + 0.1, 0, 0.35, yb - 0.45, yb); };
    const cart = (Fo, s, y) => { M.box(trim, Fo, s - 0.35, s + 0.35, 0, 0.06, y, y + 0.55); M.box(trim, Fo, s - 0.6, s + 0.6, 0, 0.14, y - 0.12, y - 0.04); };
    // attic: continuous dark windows between thin cream piers
    const attic = (Fo, len) => {
      const n = Math.max(1, Math.round(len / 3.7)), pitch = len / n, y = CORN + 0.8;
      for (let i = 0; i < n; i++) {
        const s = (i + 0.5) * pitch, w = pitch - 0.5, P = P3(Fo, s, 0, y);
        M.arch(gl, P, Fo.u, Fo.v, w, 1.4, 'flat', 0.03); glBars(M, frameK, P, Fo.u, Fo.v, w, 1.4, Math.max(2, Math.round(w / 0.9)), 1, 0.06, 0.06, 1.4);
        M.box(trim, Fo, s - w / 2 - 0.1, s + w / 2 + 0.1, 0, 0.1, y - 0.1, y - 0.04);
      }
    };
    // ---- Wickham Tce front (3 bays): oriels at both ends, centre windows, balcony over the middle
    { const Fo = FT, len = eT.l, mid = len / 2;
      oriel(Fo, 1.95, 3.2, 1.9, 0.75); oriel(Fo, len - 1.95, 3.2, 1.9, 0.75);
      for (let k = 0; k < 4; k++) { if (k === 2) continue; sash(Fo, mid, 0, Y0 + k * FH + 0.8, 1.05, 1.9); }
      sash(Fo, mid, 0, Y0 + 2 * FH + 0.9, 1.05, 1.8); balcony(Fo, mid, Y0 + 2 * FH + 0.45); cart(Fo, mid, Y0 + FH + 0.1 - 0.6);
      for (const s of [0.95, 1.95, 2.95, len - 2.95, len - 1.95, len - 0.95]) sash(Fo, s, 0, Y0 + 3 * FH + 1.0, 0.7, 1.7);
      attic(Fo, len);
      // canopy, piers, shopfronts
      M.box(canopy, Fo, -0.3, len + 0.3, 0, 1.6, Yd + 3.7, Yd + 4.55); M.box(canopy, Fo, -0.3, len + 0.3, 0.0, 1.6, Yd + 3.6, Yd + 3.7);
      for (const s of [0.15, 4.5, 6.6, len - 0.45]) M.box(rust, Fo, s, s + 0.45, 0, 0.3, Yd, Yd + 3.6);
      for (const [a, c] of [[0.8, 4.4], [7.1, len - 0.6]]) { M.arch(gl, P3(Fo, (a + c) / 2, 0.06, Yd + 0.4), Fo.u, Fo.v, c - a, 2.9, 'flat', 0.0); glBars(M, frameK, P3(Fo, (a + c) / 2, 0.06, Yd + 0.4), Fo.u, Fo.v, c - a, 2.9, 3, 1, 0.07, 0.06, 2.9); }
      M.arch(dkg, P3(Fo, mid, 0.06, Yd + 0.1), Fo.u, Fo.v, 1.9, 3.3, 'flat', 0.0);
    }
    // ---- Upper Edward St front (7 bays): oriels at both ends, round-arched entry in the middle bay
    { const Fo = FE, len = eE.l, n = 7, pitch = len / n, c = (i) => (i + 0.5) * pitch;
      oriel(Fo, c(0), 3.2, 1.9, 0.75); oriel(Fo, c(6), 3.2, 1.9, 0.75);
      for (const i of [1, 2, 4, 5]) for (let k = 0; k < 4; k++) sash(Fo, c(i), 0, Y0 + k * FH + 0.8, 1.05, 1.9);
      for (const sg of [-1, 1]) for (let k = 0; k < 4; k++) { if (k === 2) continue; sash(Fo, c(3) + sg * 0.85, 0, Y0 + k * FH + 0.8, 0.9, 1.9); }
      for (const sg of [-1, 1]) sash(Fo, c(3) + sg * 0.85, 0, Y0 + 2 * FH + 0.9, 0.9, 1.8);
      balcony(Fo, c(3), Y0 + 2 * FH + 0.45); cart(Fo, c(3), Y0 + FH + 0.35);
      for (const i of [0, 6]) for (const sg of [-1, 0, 1]) sash(Fo, c(i) + sg * 0.95, 0, Y0 + 3 * FH + 1.0, 0.7, 1.7);
      attic(Fo, len);
      // ground storey: barred windows with keystones, basement slots, canopy return near the corner
      const gc = gAt(Fo, c(3)), yD = gc + 1.2, dh = Math.min(2.7, Y0 - 0.4 - yD - 0.9);
      for (let i = 0; i < n; i++) {
        if (i === 3) continue;
        const gl0 = gAt(Fo, c(i)), yb = Math.max(Yd + 0.9, gl0 + 1.0);
        if (yb + 2.2 < Y0 - 0.2) { win(M, Fo, c(i), 0, yb, 1.0, 2.2, 'flat', gl, trim, 0.04); glBars(M, frameK, P3(Fo, c(i), 0, yb), Fo.u, Fo.v, 1.0, 2.2, 3, 2, 0.06, 0.06, 2.2); M.box(trim, Fo, c(i) - 0.2, c(i) + 0.2, 0, 0.1, yb + 2.3, yb + 2.65); }
        if (gl0 + 1.6 < yb - 0.3) win(M, Fo, c(i), 0, gl0 + 0.5, 0.9, 0.7, 'flat', dkg, trim, 0.04);
      }
      for (let i = 0; i < 4; i++) M.box(stepK, Fo, c(3) - 1.3, c(3) + 1.3, 0, 0.35 * (i + 1), Math.min(gc, yD - (i + 1) * 0.3) - 0.5, yD - i * 0.3, { bottom: false });
      M.arch(trim, P3(Fo, c(3), 0, yD), Fo.u, Fo.v, 2.5, dh + 1.2, 'round', 0.06); M.arch(dkg, P3(Fo, c(3), 0, yD), Fo.u, Fo.v, 1.6, dh + 0.5, 'round', 0.1);
      for (const sg of [-1, 1]) M.box(trim, Fo, c(3) + sg * 1.45 - 0.15, c(3) + sg * 1.45 + 0.15, 0, 0.3, yD, yD + dh);
      M.box(trim, Fo, c(3) - 1.5, c(3) + 1.5, 0, 0.5, yD + dh + 0.2, yD + dh + 0.4);
      M.box(canopy, Fo, len - 11, len + 0.3, 0, 1.6, Yd + 3.7, Yd + 4.55);
    }
  }
  return { key: 'wickham_house', name: 'Wickham House (155-157 Wickham Tce)', ids, M };
}

// ---- Theosophical Society Building (Callender House, 355 Wickham Tce, QHR 600169; 1863-64, Robin Dods rear extension 1910-12). [S] Wikipedia + Commons ts_2009: a two-storey painted-brick house in cream-yellow
// under a steep dull-red corrugated-iron gable roof (ridge parallel to the street, brick chimney near the south gable), a two-storey timber verandah across the Wickham Tce front (green posts, bracket
// frieze, cream X-pattern fence below and a cream picket balustrade above, low iron skirt roof), tall dark double-hung sashes, gable ends with narrow windows and an attic light, and lower cream weatherboard
// wings with iron roofs behind. Map footprint is 15 vertices (front = edge 0, 9.9 m, facing west). Frame Fo: u runs south along the front, v west (outward). Heights [I]: ground 3.3, eaves 6.8, ridge 10.3.
function theosophical(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const wall = KEYS.render('#a38f62'), cream = KEYS.timber('#aa9d70'), green = KEYS.timber('#21402f'), frameK = KEYS.matte('#18302a'), roofK = KEYS.roofM('#4e1f1a'), boardK = KEYS.render('#85734a'),
    stoneK = KEYS.stone('#8a8372'), plinthK = KEYS.render('#a38f62'), gl = KEYS.glass, dkg = KEYS.dark, chim = KEYS.render('#a08556');
  for (const b of byId.get(646139850) || []) {
    ids.add(b.id);
    const ring = b.ring; if (ring.length !== 15) continue;
    const Yd = b.y0, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6;
    const t0 = [ring[1][0] - ring[0][0], ring[1][1] - ring[0][1]], tl = Math.hypot(...t0), nW = [-t0[1] / tl, t0[0] / tl], Fo = foF(ring[0], nW);
    const FW = Fo.l(ring[1][0], ring[1][1]), W = FW[0], D = 8.6, YE = Yd + 6.8, YR = Yd + 10.3, YL = Yd + 5.3, YU = Yd + 3.3;
    // walls: whole plan to the low eave, then the two-storey main block above it
    M.wallRing(wall, ring, base, YL);
    M.box(wall, Fo, 0, W, -D, 0, YL - 0.01, YE, { top: false });
    band(M, cream, ring, Yd + 0.5, 0.12, 0.05);
    // weatherboard lines on the wings (every edge except the street front and the main block's north wall)
    for (const e of edgesOf(ring)) {
      if (e.a === ring[0] || e.a === ring[14] || e.l < 3) continue;
      for (let y = Yd + 0.5; y < YL - 0.2; y += 0.3) { const o = (p) => [p[0] + e.n[0] * 0.025, y, p[1] + e.n[1] * 0.025], A = o(e.a), B = o(e.b); M.quad(boardK, A, B, [B[0], y + 0.05, B[2]], [A[0], y + 0.05, A[2]], [e.n[0], 0, e.n[1]]); }
    }
    // roofs: main steep gable (ridge along the street), lower hips over the rear and side wings
    const tris = M.gable(roofK, Fo, 0, W, -D, 0, YE, YR, 0.5);
    gableEnds(M, wall, cream, tris, Fo, true);
    M.hip(roofK, Fo, 0, W + 0.7, -16.4, -7.4, YL, Yd + 8.2, 0.25);
    M.hip(roofK, Fo, 2.5, 10.8, -26.3, -15.9, YL, Yd + 8.0, 0.25);
    M.hip(roofK, Fo, 10.4, 17.4, -26.3, -1.4, YL, Yd + 7.6, 0.25);
    // chimney near the south gable
    M.box(chim, Fo, 7.9, 8.8, -5.0, -3.9, YR - 1.4, YR + 1.2); M.box(cream, Fo, 7.8, 8.9, -5.1, -3.8, YR + 1.2, YR + 1.4);
    // ---- street front: windows, door, verandah
    const sash = (F, s, d, y, w, h) => { win(M, F, s, d, y, w, h, 'flat', gl, frameK, 0.05); glBars(M, frameK, P3(F, s, d, y), F.u, F.v, w, h, 1, 1, 0.07, 0.05, h); M.box(cream, F, s - w / 2 - 0.12, s + w / 2 + 0.12, d, d + 0.1, y - 0.14, y - 0.04); };
    for (const s of [1.9, 7.6]) sash(Fo, s, 0, Yd + 3.75, 0.95, 2.1);
    sash(Fo, 4.75, 0, Yd + 3.75, 0.95, 2.1);
    sash(Fo, 1.9, 0, Yd + 0.75, 1.0, 2.0); sash(Fo, 7.6, 0, Yd + 0.75, 1.0, 2.0);
    win(M, Fo, 4.75, 0, Yd + 0.15, 1.05, 2.45, 'flat', dkg, green, 0.05);
    // verandah: z = 2.55 m deep, 4 bays
    const V = 2.55, u0 = -0.25, u1 = W + 0.25, nb = 4, pitch = (u1 - u0) / nb, ub = (k) => u0 + k * pitch;
    const stepY = Math.min(G(...Fo.w(u0, V)), G(...Fo.w(u1, V))) - 0.3;
    M.box(plinthK, Fo, u0, u1, 0, V + 0.2, stepY, Yd - 0.08);                      // painted-render plinth under the deck
    M.box(cream, Fo, u0 - 0.04, u1 + 0.04, -0.04, V + 0.24, Yd - 0.08, Yd + 0.05);   // thin cream cap course
    M.box(cream, Fo, u0, u1, 0, V + 0.15, Yd + 0.05, Yd + 0.12);                   // ground deck
    M.box(green, Fo, u0 - 0.05, u1 + 0.05, 0, V + 0.1, YU - 0.3, YU);               // upper deck edge beam
    M.box(cream, Fo, u0, u1, 0, V, YU, YU + 0.12);                                  // upper deck
    for (let k = 0; k <= nb; k++) {
      const u = ub(k);
      M.box(green, Fo, u - 0.07, u + 0.07, V - 0.07, V + 0.07, Yd + 0.12, YU - 0.3);                 // lower posts
      M.box(green, Fo, u - 0.05, u + 0.05, V - 0.05, V + 0.05, YU + 0.12, YU + 2.5);                 // upper posts
      for (const sg of [-1, 1]) { const a = u + sg * 0.12, c = u + sg * 0.55; M.tri(green, P3(Fo, a, V, YU - 0.3), P3(Fo, c, V, YU - 0.3), P3(Fo, a, V, YU - 0.75), nOf(Fo)); M.tri(green, P3(Fo, a, V, YU - 0.3), P3(Fo, c, V, YU - 0.3), P3(Fo, a, V, YU - 0.75), [-Fo.v[0], 0, -Fo.v[1]]); }
    }
    for (let k = 0; k < nb; k++) {
      const a = ub(k) + 0.15, c = ub(k + 1) - 0.15;
      for (let i = 1; i < 6; i++) { const s = a + (c - a) * i / 6; M.box(green, Fo, s - 0.02, s + 0.02, V - 0.02, V + 0.02, YU - 0.75, YU - 0.3, { top: false }); }
      // lower cream X-pattern fence
      M.box(cream, Fo, a - 0.1, c + 0.1, V - 0.04, V + 0.04, Yd + 0.12, Yd + 0.2); M.box(cream, Fo, a - 0.1, c + 0.1, V - 0.04, V + 0.04, Yd + 0.95, Yd + 1.03);
      const strip = (s0, y0, s1, y1) => { const w = 0.05; for (const fl of [false, true]) M.quad(cream, P3(Fo, s0, V, y0), P3(Fo, s0 + w, V, y0), P3(Fo, s1, V, y1), P3(Fo, s1 - w, V, y1), fl ? [-Fo.v[0], 0, -Fo.v[1]] : nOf(Fo)); };
      for (let i = 0; i < 2; i++) { const s0 = a + (c - a) * i / 2, s1 = a + (c - a) * (i + 1) / 2; strip(s0, Yd + 0.2, s1 - 0.05, Yd + 0.95); strip(s1 - 0.05, Yd + 0.2, s0, Yd + 0.95); }
    }
    balus(M, cream, Fo, u0 + 0.1, u1 - 0.1, V, YU + 0.12, 1.0, 0.24, 0.04);
    // skirt roof from under the main eave to a front beam, with gutter
    const ya = YE - 0.45, yb = YU + 2.62;
    M.box(green, Fo, u0 - 0.05, u1 + 0.05, V - 0.08, V + 0.08, YU + 2.5, YU + 2.62);
    M.quad(roofK, P3(Fo, u0 - 0.25, 0.3, ya), P3(Fo, u1 + 0.25, 0.3, ya), P3(Fo, u1 + 0.25, V + 0.3, yb + 0.12), P3(Fo, u0 - 0.25, V + 0.3, yb + 0.12), [0, 1, 0]);
    twoSided(M, roofK);
    // brackets + stair stub at the front
    for (let i = 0; i < 4; i++) M.box(plinthK, Fo, 3.9, 5.6, V + 0.2, V + 0.2 + 0.28 * (i + 1), Yd - 0.3 * i - 0.25, Yd + 0.05 - 0.3 * i, { bottom: false });
    // ---- gable ends: narrow windows, attic lights
    const gableFace = (F, sList, floors, attic) => {
      for (const s of sList) for (const [y, h] of floors) sash(F, s, 0, y, 0.8, h);
      M.arch(gl, P3(F, attic, 0, Yd + 7.7), F.u, F.v, 0.6, 1.0, 'flat', 0.04); glBars(M, frameK, P3(F, attic, 0, Yd + 7.7), F.u, F.v, 0.6, 1.0, 1, 1, 0.07, 0.04, 1.0);
    };
    gableFace(foF(Fo.w(0, -D), [-Fo.u[0], -Fo.u[1]]), [2.0, 6.0], [[Yd + 0.85, 1.9], [Yd + 3.85, 1.9]], D / 2);
    gableFace(foF(Fo.w(W, 0), Fo.u), [2.4, 6.4], [[Yd + 3.85, 1.9]], D / 2);
    // rear and side wings: two rows of sashes on each weatherboard edge (not the street front or the main block's north wall)
    for (const e of edgesOf(ring)) {
      if (e.a === ring[0] || e.a === ring[14] || e.l < 3) continue;
      const uu = [e.n[1], -e.n[0]], Fe = foF(uu[0] * e.t[0] + uu[1] * e.t[1] > 0 ? e.a : e.b, e.n);
      for (let s = 1.4; s < e.l - 1; s += 2.6) for (const y of [Yd + 1.3, Yd + 3.8]) sash(Fe, s, 0, y, 0.85, 1.5);
    }
  }
  return { key: 'theosophical', name: 'Theosophical Society Building (355 Wickham Tce)', ids, M };
}

// ---- Orient Hotel (formerly Excelsior Hotel), 560 Queen St at Ann St (Richard Gailey 1875, extended 1884; QHR 1999). [S] Wikipedia + Commons (Nov 2019 photo, viewed): a three-storeyed rendered masonry hotel on an acute
// corner site under a hipped corrugated-iron roof, a rounded tip where Queen St (east) meets Ann St (north-west), two continuous shingle-clad window hoods on shaped brackets (over the first- and second-floor
// sashes) that run round the tip, and a ground-floor awning on steel tie-rods carried round the corner. The map says 4 levels / 17.2 m (neighbour-guessed, wrong). Ring: edge 0 = south wing end wall (A-B), edge 1 =
// Queen St (B-tip, ~26 m), a rounded tip (the OSM chamfer replaced by a 2.6 m fillet), last edge = Ann St (~35 m). Heights [I]: ground 4.2, upper floors 3.5, eaves 11.4, ridge 15. No lettering, no billboard.
function orientHotel(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const wall = KEYS.render('#9a7e62'), trim = KEYS.render('#a08c70'), frameK = KEYS.matte('#2c2520'), roofK = KEYS.roofM('#7a8084'), shingle = KEYS.matte('#4a3a30'), shA = KEYS.matte('#4e4638'), shB = KEYS.matte('#62584a'), shF = KEYS.matte('#33281f'), awnTop = KEYS.matte('#5c5a54'),
    awnFace = KEYS.matte('#b0a48c'), stepK = KEYS.stone('#a8a090'), dado = KEYS.matte('#3c3a2e'), gl = KEYS.glass, dkg = KEYS.dark;
  for (const b of byId.get(186586595) || []) {
    ids.add(b.id);
    if (b.ring.length !== 6) continue;
    const [A, B, C1, , , C4] = b.ring, Yd = b.y0, base = Math.min(...b.ring.map((p) => G(p[0], p[1]))) - 0.6;
    const Y1 = Yd + 4.2, Y2 = Y1 + 3.5, YE = Y2 + 3.5 - 0.3, YR = YE + 3.2;   // floor lines, eaves, ridge
    // rounded tip: a 2.6 m fillet between the Queen St and Ann St lines
    const sub = (p, q) => [p[0] - q[0], p[1] - q[1]], dot = (p, q) => p[0] * q[0] + p[1] * q[1], len2 = (p) => Math.hypot(p[0], p[1]), unit = (p) => { const l = len2(p) || 1; return [p[0] / l, p[1] / l]; };
    const d1v = sub(C1, B), d2v = sub(A, C4), den = d1v[0] * d2v[1] - d1v[1] * d2v[0], tt = ((C4[0] - B[0]) * d2v[1] - (C4[1] - B[1]) * d2v[0]) / den, Pt = [B[0] + d1v[0] * tt, B[1] + d1v[1] * tt];
    const e1 = unit(sub(B, Pt)), e2 = unit(sub(A, Pt)), th = Math.acos(dot(e1, e2)), R = 2.6, td = R / Math.tan(th / 2), bis = unit([e1[0] + e2[0], e1[1] + e2[1]]);
    const T1 = [Pt[0] + e1[0] * td, Pt[1] + e1[1] * td], T2 = [Pt[0] + e2[0] * td, Pt[1] + e2[1] * td], cc = [Pt[0] + bis[0] * R / Math.sin(th / 2), Pt[1] + bis[1] * R / Math.sin(th / 2)];
    const a1 = Math.atan2(T1[1] - cc[1], T1[0] - cc[0]);
    let da = Math.atan2(T2[1] - cc[1], T2[0] - cc[0]) - a1; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    const NA = 6, arc = []; for (let k = 1; k < NA; k++) arc.push([cc[0] + R * Math.cos(a1 + da * k / NA), cc[1] + R * Math.sin(a1 + da * k / NA)]);
    const ring = [A, B, T1, ...arc, T2], n = ring.length, E = edgesOf(ring); if (E.length !== n) continue;
    const mit = (i, d) => { const p = ring[i], n1 = E[(i + n - 1) % n].n, n2 = E[i].n, k = d / Math.max(0.35, 1 + dot(n1, n2)); return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k]; };
    const frameOf = (e) => { const u = [e.n[1], -e.n[0]]; return foF(dot(u, e.t) > 0 ? e.a : e.b, e.n); };
    const at = (e, s) => [e.a[0] + e.t[0] * s, e.a[1] + e.t[1] * s], eQ = E[1], eA = E[n - 1], eW = E[0];
    // body, cornice, soffit
    M.wallRing(wall, ring, base, YE); band(M, trim, ring, YE - 0.4, 0.4, 0.2); band(M, trim, ring, Y1 - 0.12, 0.24, 0.07);
    const out = ring.map((_, i) => mit(i, 0.5));
    for (let i = 0; i < n; i++) { const a = out[i], c = out[(i + 1) % n], a0 = ring[i], c0 = ring[(i + 1) % n]; M.quad(trim, [a0[0], YE - 0.1, a0[1]], [c0[0], YE - 0.1, c0[1]], [c[0], YE - 0.1, c[1]], [a[0], YE - 0.1, a[1]], [0, -1, 0]); }
    // hipped iron roof: every eave vertex runs up to its nearest point on a ridge along the tip's bisector
    const tAB = ((A[0] - Pt[0]) * (B[1] - A[1]) - (A[1] - Pt[1]) * (B[0] - A[0])) / (bis[0] * (B[1] - A[1]) - bis[1] * (B[0] - A[0]));
    const R0 = [Pt[0] + bis[0] * (tAB - 7.5), Pt[1] + bis[1] * (tAB - 7.5)], R1 = [Pt[0] + bis[0] * 8.5, Pt[1] + bis[1] * 8.5], rd = unit(sub(R1, R0)), rl = len2(sub(R1, R0));
    const proj = (p) => { const s = Math.max(0, Math.min(rl, dot(sub(p, R0), rd))); return [R0[0] + rd[0] * s, R0[1] + rd[1] * s]; };
    const tanH = Math.tan(th / 2), rise = YR - YE, hAt = (p) => Math.min(rise, 0.5 * Math.max(0, dot(sub(p, Pt), bis)) * tanH);   // ridge height ramps with wedge width: no spike
    const tops = ring.map((_, i) => { const tip = i >= 2 && i <= n - 1, r = tip ? R1 : proj(ring[i]), p = tip ? [R1[0] + (ring[i][0] - R1[0]) * 0.28, R1[1] + (ring[i][1] - R1[1]) * 0.28] : r; return [p[0], YE + hAt(r), p[1]]; });
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = out[i], c = out[j], pa = [a[0], YE - 0.1, a[1]], pc = [c[0], YE - 0.1, c[1]], qa = tops[i], qb = tops[j];
      if (Math.hypot(qa[0] - qb[0], qa[2] - qb[2]) < 0.05) M.tri(roofK, pa, pc, qa, [0, 1, 0]); else M.quad(roofK, pa, pc, qb, qa, [0, 1, 0]);
    }
    { const ctr = [R1[0], YE + hAt(R1), R1[1]]; for (let k = 2; k < n - 1; k++) M.tri(roofK, tops[k], tops[k + 1], ctr, [0, 1, 0]); }   // flat cap over the rounded tip
    twoSided(M, roofK);
    // chimney stacks along the sloping ridge
    for (const tq of [0.12, 0.38, 0.64, 0.9]) { const p = [R0[0] + rd[0] * rl * tq, R0[1] + rd[1] * rl * tq], Fc = frame(p, rd), yb = YE + hAt(p); M.box(wall, Fc, -0.4, 0.4, -0.35, 0.35, yb - 0.6, yb + 1.9); M.box(trim, Fc, -0.5, 0.5, -0.45, 0.45, yb + 1.9, yb + 2.1, { bottom: true }); }
    // window hoods (shingle on brackets) over the first- and second-floor sashes, mitred round the whole plan
    const hoodD = 0.9, hv = ring.map((_, i) => mit(i, hoodD));
    for (const Yf of [Y1, Y2]) {
      const yt = Yf + 0.85 + 1.6 + 0.3, yo = yt - 0.4;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, a = ring[i], c = ring[j], qa = hv[i], qc = hv[j], nn = E[i].n;
        const Lp = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        for (let k = 0; k < 5; k++) {   // stepped shingle courses
          const t0 = k / 5, t1 = (k + 1) / 5, a0 = Lp(a, qa, t0), a1 = Lp(a, qa, t1), c0 = Lp(c, qc, t0), c1 = Lp(c, qc, t1), y0 = yt + (yo - yt) * t0, y1 = yt + (yo - yt) * t1;
          M.quad(k % 2 ? shB : shA, [a0[0], y0, a0[1]], [c0[0], y0, c0[1]], [c1[0], y1, c1[1]], [a1[0], y1, a1[1]], [nn[0] * 0.37, 0.93, nn[1] * 0.37]);
        }
        M.quad(shF, [qa[0], yo - 0.14, qa[1]], [qc[0], yo - 0.14, qc[1]], [qc[0], yo, qc[1]], [qa[0], yo, qa[1]], [nn[0], 0, nn[1]]);
      }
      for (const e of E) if (e.l > 4) {
        const nb = Math.max(1, Math.round(e.l / 2.4)), pt = e.l / nb;
        for (let q = 0; q <= nb; q++) {
          if (q === 0 || q === nb) continue;
          const p = at(e, q * pt), w = [p[0] + e.n[0] * 0.02, p[1] + e.n[1] * 0.02], o = [p[0] + e.n[0] * (hoodD - 0.08), p[1] + e.n[1] * (hoodD - 0.08)];
          const tn = [e.t[0], 0, e.t[1]];
          M.tri(shingle, [w[0], yt - 0.05, w[1]], [w[0], yo - 0.75, w[1]], [o[0], yo - 0.04, o[1]], tn); M.tri(shingle, [w[0], yt - 0.05, w[1]], [o[0], yo - 0.04, o[1]], [w[0], yo - 0.75, w[1]], [-tn[0], 0, -tn[2]]);
        }
      }
    }
    twoSided(M, shA); twoSided(M, shB); twoSided(M, shF);
    // sashes (cream architrave, dark frame, leadlight bars)
    const sash = (p, nn, yb, w, h) => { const Fo = foF(p, nn); win(M, Fo, 0, 0, yb, w, h, 'flat', gl, trim, 0.05); glBars(M, frameK, P3(Fo, 0, 0, yb), Fo.u, Fo.v, w, h, 2, 1, 0.075, 0.05, h); M.box(trim, Fo, -w / 2 - 0.16, w / 2 + 0.16, 0, 0.14, yb - 0.17, yb - 0.04, { bottom: true }); };
    const rows = (e, s0, s1, skipG) => {
      const len = s1 - s0, nb = Math.max(1, Math.round(len / 2.4)), pt = len / nb;
      for (let q = 0; q < nb; q++) {
        const s = s0 + (q + 0.5) * pt, p = at(e, s);
        sash(p, e.n, Y1 + 0.85, 1.0, 1.6); sash(p, e.n, Y2 + 0.85, 1.0, 1.6);
        if (!skipG(s)) { const g = G(p[0], p[1]), yb = g + 0.45, h = Math.min(2.4, g + 2.95 - yb); sash(p, e.n, yb, 1.1, h); }
      }
    };
    rows(eQ, 0.9, eQ.l - 0.5, (s) => s < 4.6); rows(eA, 0.5, eA.l - 0.9, (s) => Math.round(s / 2.4) % 2 === 1);
    for (const f of [1, 2, 0]) for (const s of [eW.l / 3, 2 * eW.l / 3]) { const p = at(eW, s), g = G(p[0], p[1]); sash(p, eW.n, f === 0 ? g + 0.7 : (f === 1 ? Y1 : Y2) + 0.85, 1.0, f === 0 ? 1.8 : 1.6); }
    for (const q of [1, 3, 5]) { const m = [(ring[2 + q][0] + ring[3 + q][0]) / 2, (ring[2 + q][1] + ring[3 + q][1]) / 2], nn = unit([E[2 + q].n[0], E[2 + q].n[1]]); const g = G(m[0], m[1]); sash(m, nn, Y1 + 0.85, 1.0, 1.6); sash(m, nn, Y2 + 0.85, 1.0, 1.6); sash(m, nn, g + 0.45, 1.1, Math.min(2.4, g + 2.95 - g - 0.45)); }
    // Queen St entrance up a short flight, recessed doors, tiled dado either side
    { const p = at(eQ, 2.6), Fo = foF(p, eQ.n), g = G(p[0], p[1]), yD = g + 0.55;
      for (let i = 0; i < 3; i++) M.box(stepK, Fo, -1.3, 1.3, 0, 0.35 * (i + 1), g - 0.5, yD - i * 0.17, { bottom: false });
      win(M, Fo, 0, 0, yD, 1.7, 2.45, 'flat', dkg, trim, 0.06); M.box(trim, Fo, -1.15, 1.15, 0, 0.14, yD + 2.6, yD + 2.9);
      for (const sg of [-1, 1]) panel(M, dado, Fo, sg * 1.2 + (sg > 0 ? 0 : -1.6) , sg * 1.2 + (sg > 0 ? 1.6 : 0), 0.03, yD, yD + 1.0);
    }
    // ground-floor awning on tie-rods: Queen St, round the tip, and the tip end of Ann St
    const sAnn = Math.min(16, eA.l - 1), chain = [];
    const push = (p, nn) => chain.push({ p, n: nn });
    { const segs = (e, s0, s1) => { const k = Math.max(1, Math.ceil((s1 - s0) / 3)); for (let i = 0; i <= k; i++) { if (i === 0 && chain.length) continue; push(at(e, s0 + (s1 - s0) * i / k), e.n); } };
      segs(eQ, 0, eQ.l);
      for (let i = 3; i <= 2 + NA - 1; i++) push(ring[i], unit([mit(i, 1)[0] - ring[i][0], mit(i, 1)[1] - ring[i][1]]));
      push(ring[n - 1], unit([mit(n - 1, 1)[0] - ring[n - 1][0], mit(n - 1, 1)[1] - ring[n - 1][1]]));
      const k = Math.ceil(sAnn / 3); for (let i = 1; i <= k; i++) push(at(eA, sAnn * i / k), eA.n);
    }
    for (let i = 0; i < chain.length; i++) { const c = chain[i], nxt = chain[i + 1], prv = chain[i - 1]; if (!prv || !nxt) continue; const m = unit([prv.n[0] + c.n[0], prv.n[1] + c.n[1]]), k = 1 / Math.max(0.4, dot(m, c.n)); c.n = [m[0] * k, m[1] * k]; }
    const AD = 2.4;
    for (const c of chain) { c.o = [c.p[0] + c.n[0] * AD, c.p[1] + c.n[1] * AD]; c.yo = G(c.o[0], c.o[1]) + 3.2; }
    for (let i = 0; i + 1 < chain.length; i++) {
      const a = chain[i], c = chain[i + 1], nn = unit([a.n[0] + c.n[0], a.n[1] + c.n[1]]);
      const wa = [a.p[0], a.yo + 0.5, a.p[1]], wc = [c.p[0], c.yo + 0.5, c.p[1]], oa = [a.o[0], a.yo, a.o[1]], oc = [c.o[0], c.yo, c.o[1]];
      M.quad(awnTop, wa, wc, oc, oa, [nn[0] * 0.2, 0.98, nn[1] * 0.2]);
      M.quad(awnFace, [oa[0], oa[1] - 0.38, oa[2]], [oc[0], oc[1] - 0.38, oc[2]], [oc[0], oc[1] + 0.1, oc[2]], [oa[0], oa[1] + 0.1, oa[2]], [nn[0], 0, nn[1]]);
      M.quad(awnFace, [wa[0], wa[1] - 0.1, wa[2]], [oa[0], oa[1] - 0.38, oa[2]], [oc[0], oc[1] - 0.38, oc[2]], [wc[0], wc[1] - 0.1, wc[2]], [0, -1, 0]);
      if (i % 2 === 0 && i > 0) { const w0 = [a.p[0], a.yo + 1.6, a.p[1]], o0 = [a.o[0] - a.n[0] * 0.05, a.yo + 0.08, a.o[1] - a.n[1] * 0.05], sd = [-a.n[1] * 0.03, 0, a.n[0] * 0.03];
        const q4 = [[w0[0] - sd[0], w0[1], w0[2] - sd[2]], [w0[0] + sd[0], w0[1], w0[2] + sd[2]], [o0[0] + sd[0], o0[1], o0[2] + sd[2]], [o0[0] - sd[0], o0[1], o0[2] - sd[2]]];
        M.quad(frameK, q4[0], q4[1], q4[2], q4[3], [-a.n[1], 0, a.n[0]]); M.quad(frameK, q4[1], q4[0], q4[3], q4[2], [a.n[1], 0, -a.n[0]]); }
    }
    twoSided(M, awnTop);
    // cast-iron palisade along the Ann St footpath beyond the awning
    { const Fo = frameOf(eA), flip = dot(Fo.u, eA.t) < 0, k = Math.max(1, Math.ceil((eA.l - sAnn - 3) / 3));
      for (let i = 0; i < k; i++) { const s0 = sAnn + 1 + (eA.l - sAnn - 3) * i / k, s1 = sAnn + 1 + (eA.l - sAnn - 3) * (i + 1) / k, pm = at(eA, (s0 + s1) / 2), u0 = flip ? eA.l - s1 : s0, u1 = flip ? eA.l - s0 : s1;
        balus(M, KEYS.castIron, Fo, u0, u1, 0.5, G(pm[0], pm[1]) + 0.05, 0.95, 0.42, 0.04); }
    }
  }
  return { key: 'orient_hotel', name: 'Orient Hotel (560 Queen St)', ids, M };
}

// ---- Treasury Hotel, 175 George St at Elizabeth St (John Hall & Son 1887-88, QHR 1993). [S] Wikipedia + Commons (photo viewed): a three-storeyed rendered masonry hotel on a corner site, cream walls, a chamfered
// corner with the entrance, a ground-floor awning and (set over it) a first-floor verandah with an iron balustrade under a dark bull-nose roof wrapped round both street fronts, sash windows on the
// second floor, a bracketed cornice and a balustraded parapet with piers and urns, the corner pier carried higher. Ring (10 vertices): edge 0 = tiny chamfer on the party wall, edge 1 = George St front (SW, ~16 m),
// edge 2 = the 1.5 m corner chamfer, edge 3 = Elizabeth St front (SE, ~23 m), edge 4 = end wall (NE), 5-8 = the courtyard notch, 9 = party wall. Map says 3 levels / 13.2 m (kept). No lettering, no signage.
function treasuryHotel(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const wall = KEYS.render('#a29678'), trim = KEYS.render('#aca084'), frameK = KEYS.matte('#2c2520'), roofK = KEYS.roofM('#4a4e50'), vRoof = KEYS.roofM('#2c3234'), dado = KEYS.matte('#2a3432'),
    slab = KEYS.matte('#5a564e'), gl = KEYS.glass, dkg = KEYS.dark, iron = KEYS.castIron;
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1], unit = (p) => { const l = Math.hypot(p[0], p[1]) || 1; return [p[0] / l, p[1] / l]; };
  for (const b of byId.get(141002667) || []) {
    ids.add(b.id);
    const ring = b.ring, n = ring.length; if (n !== 10) continue;
    const E = edgesOf(ring); if (E.length !== n) continue;
    const base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, Yd = Math.max(...[1, 2, 3, 4].map((i) => G(ring[i][0], ring[i][1]))) + 0.2;
    const Y1 = Yd + 4.3, Y2 = Y1 + 3.9, YE = Y2 + 3.6;
    const mit = (i, d) => { const p = ring[i], n1 = E[(i + n - 1) % n].n, n2 = E[i].n, k = d / Math.max(0.35, 1 + dot(n1, n2)); return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k]; };
    const at = (e, s) => [e.a[0] + e.t[0] * s, e.a[1] + e.t[1] * s];
    const frameOf = (e) => { const u = [e.n[1], -e.n[0]]; return foF(dot(u, e.t) > 0 ? e.a : e.b, e.n); };
    // body, string courses, bracketed cornice, balustraded parapet, flat roof
    M.wallRing(wall, ring, base, YE); band(M, trim, ring, Y1 - 0.12, 0.24, 0.07); band(M, trim, ring, Y2 - 0.12, 0.24, 0.07); band(M, trim, ring, YE - 0.55, 0.55, 0.32);
    M.wallRing(wall, ring, YE, YE + 0.5); M.wallRing(wall, ring, YE, YE + 0.5, true); band(M, trim, ring, YE + 0.44, 0.1, 0.1);
    M.cap(roofK, ring, YE + 0.03, true); twoSided(M, roofK);
    for (const i of [1, 3]) {
      const e = E[i], Fo = frameOf(e), nb = Math.max(2, Math.round(e.l / 3.2)), pt = e.l / nb;
      balus(M, trim, Fo, 0.35, e.l - 0.35, -0.14, YE + 0.54, 0.85, 0.3, 0.07);
      for (let q = 0; q <= nb; q++) { const p = at(e, q * pt), Fc = foF(p, e.n); const sx = q === 0 ? 0.2 : q === nb ? -0.2 : 0; const pp = [p[0] + e.t[0] * sx, p[1] + e.t[1] * sx], Fq = foF(pp, e.n);
        M.box(trim, Fq, -0.24, 0.24, -0.3, 0.1, YE + 0.5, YE + 1.5); M.box(trim, Fq, -0.3, 0.3, -0.36, 0.16, YE + 1.5, YE + 1.65); M.cylinder(trim, pp[0] - e.n[0] * 0.1, pp[1] - e.n[1] * 0.1, 0.17, 0.09, YE + 1.65, YE + 2.05, 8, true); }
    }
    { const e = E[2], pm = at(e, e.l / 2), Fo = foF(pm, e.n);   // the corner pier, carried higher
      M.box(wall, Fo, -0.75, 0.75, -0.45, 0.2, YE + 0.5, YE + 2.0); M.box(trim, Fo, -0.85, 0.85, -0.55, 0.3, YE + 2.0, YE + 2.22); M.cylinder(trim, pm[0] - e.n[0] * 0.12, pm[1] - e.n[1] * 0.12, 0.25, 0.12, YE + 2.22, YE + 2.9, 8, true);
      panel(M, trim, Fo, -0.45, 0.45, 0.24, YE + 0.75, YE + 1.7); }
    // sashes
    const sash = (p, nn, yb, w, h, hood) => { const Fo = foF(p, nn); win(M, Fo, 0, 0, yb, w, h, 'flat', gl, trim, 0.05); glBars(M, frameK, P3(Fo, 0, 0, yb), Fo.u, Fo.v, w, h, 2, 1, 0.075, 0.05, h); M.box(trim, Fo, -w / 2 - 0.16, w / 2 + 0.16, 0, 0.14, yb - 0.17, yb - 0.04, { bottom: true });
      if (hood) { M.box(trim, Fo, -w / 2 - 0.26, w / 2 + 0.26, 0, 0.22, yb + h + 0.1, yb + h + 0.3); M.tri(trim, P3(Fo, -w / 2 - 0.26, 0.22, yb + h + 0.3), P3(Fo, w / 2 + 0.26, 0.22, yb + h + 0.3), P3(Fo, 0, 0.22, yb + h + 0.62), nOf(Fo)); } };
    const fronts = [[E[1], 5], [E[3], 7]];
    for (const [e, nb] of fronts) {
      const pt = e.l / nb;
      for (let q = 0; q < nb; q++) {
        const p = at(e, (q + 0.5) * pt), g = G(p[0], p[1]), Fo = foF(p, e.n);
        sash(p, e.n, Y1 + 0.25, 1.1, 2.55, false);       // first floor: tall sashes onto the verandah
        sash(p, e.n, Y2 + 0.8, 1.0, 1.95, true);          // second floor
        if (q === 1 && e === E[3]) { win(M, Fo, 0, 0, g + 0.12, 1.6, 2.7, 'flat', dkg, trim, 0.06); M.box(trim, Fo, -1.0, 1.0, 0, 0.16, g + 2.9, g + 3.15); }
        else { panel(M, dado, Fo, -pt / 2 + 0.2, pt / 2 - 0.2, 0.03, g - 0.1, g + 1.0); win(M, Fo, 0, 0, g + 1.05, 1.9, 1.95, 'flat', gl, trim, 0.05); glBars(M, frameK, P3(Fo, 0, 0, g + 1.05), Fo.u, Fo.v, 1.9, 1.95, 2, 1, 0.075, 0.05, 1.95); }
      }
    }
    { const e = E[2], pm = at(e, e.l / 2), Fo = foF(pm, e.n), g = G(pm[0], pm[1]);   // corner: door, one window per upper floor
      win(M, Fo, 0, 0, g + 0.12, 1.0, 2.7, 'flat', dkg, trim, 0.06); M.box(trim, Fo, -0.7, 0.7, 0, 0.16, g + 2.9, g + 3.15);
      sash(pm, e.n, Y1 + 0.25, 0.9, 2.55, false); sash(pm, e.n, Y2 + 0.8, 0.9, 1.95, true); }
    { const e = E[4], nb = 3, pt = e.l / nb;   // NE end wall: plain upper sashes
      for (let q = 0; q < nb; q++) { const p = at(e, (q + 0.5) * pt); sash(p, e.n, Y1 + 0.4, 1.0, 1.9, false); sash(p, e.n, Y2 + 0.8, 1.0, 1.9, false); } }
    for (const i of [5, 7]) { const e = E[i]; if (e.l < 4) continue; const nb = Math.max(1, Math.round(e.l / 3)), pt = e.l / nb; for (let q = 0; q < nb; q++) { const p = at(e, (q + 0.5) * pt); sash(p, e.n, Y1 + 0.4, 1.0, 1.9, false); sash(p, e.n, Y2 + 0.8, 1.0, 1.9, false); } }
    // verandah and awning chain over the street fronts: ring 1 -> 2 -> 3 -> 4
    const chainOf = (D) => { const c = []; for (const i of [1, 2, 3, 4]) { const nn = i === 1 ? E[1].n : i === 4 ? E[3].n : null, o = nn ? [ring[i][0] + nn[0] * D, ring[i][1] + nn[1] * D] : mit(i, D); c.push({ p: ring[i], o }); } return c; };
    const VD = 2.0, AD = 2.5, vc = chainOf(VD), ac = chainOf(AD);
    const segE = (a, c) => { const dx = c.o[0] - a.o[0], dz = c.o[1] - a.o[1], l = Math.hypot(dx, dz), t = [dx / l, dz / l]; return { a: a.o, b: c.o, l, t, n: [-t[1], t[0]] }; };
    for (let i = 0; i + 1 < vc.length; i++) {
      const a = vc[i], c = vc[i + 1], se = segE(a, c), ne = E[i === 0 ? 1 : i === 1 ? 2 : 3], nn = ne.n;
      if (dot(se.n, nn) < 0) { se.n = [-se.n[0], -se.n[1]]; }
      const wa = [a.p[0], Y1, a.p[1]], wc = [c.p[0], Y1, c.p[1]], oa = [a.o[0], Y1, a.o[1]], oc = [c.o[0], Y1, c.o[1]];
      M.quad(slab, wa, wc, oc, oa, [0, 1, 0]); M.quad(slab, [wa[0], Y1 - 0.2, wa[2]], [oa[0], Y1 - 0.2, oa[2]], [oc[0], Y1 - 0.2, oc[2]], [wc[0], Y1 - 0.2, wc[2]], [0, -1, 0]);
      M.quad(slab, [oa[0], Y1 - 0.2, oa[2]], [oa[0], Y1, oa[2]], [oc[0], Y1, oc[2]], [oc[0], Y1 - 0.2, oc[2]], [nn[0], 0, nn[1]]);
      // verandah roof (bull-nose sloped sheet) and valance
      const ya = Y2 - 0.35, yw = Y2 + 0.45, ra = [oa[0], ya, oa[2]], rc = [oc[0], ya, oc[2]], rwa = [a.p[0], yw, a.p[1]], rwc = [c.p[0], yw, c.p[1]];
      M.quad(vRoof, rwa, rwc, rc, ra, [nn[0] * 0.3, 0.95, nn[1] * 0.3]); M.quad(vRoof, [ra[0], ya - 0.3, ra[2]], [rc[0], ya - 0.3, rc[2]], rc, ra, [nn[0], 0, nn[1]]);
      // iron balustrade on the slab edge and posts
      const Fo = frameOf(se), fl = dot(Fo.u, se.t) < 0;
      const ins = (se.l > 0.8) ? 0.12 : 0; if (ins && se.l > 1.2) balus(M, iron, Fo, 0.0, se.l, -0.12, Y1, 1.05, 0.3, 0.05);
      const k = Math.max(1, Math.round(se.l / 3));
      for (let q = (i === 0 ? 0 : 1); q <= k - (i === vc.length - 2 ? 0 : 1) + (i === vc.length - 2 ? 0 : 0); q++) { if (q > k) break; const pp = [oa[0] + se.t[0] * se.l * q / k - nn[0] * 0.1, oa[2] + se.t[1] * se.l * q / k - nn[1] * 0.1], Fq = foF(pp, nn); M.box(slab, Fq, -0.09, 0.09, -0.09, 0.09, Y1, ya - 0.3); }
    }
    twoSided(M, vRoof);
    for (let i = 0; i + 1 < ac.length; i++) {
      const a = ac[i], c = ac[i + 1], nn = E[i === 0 ? 1 : i === 1 ? 2 : 3].n;
      const ya = G(a.o[0], a.o[1]) + 3.1, yc = G(c.o[0], c.o[1]) + 3.1, yw = Y1 - 0.5;
      const wa = [a.p[0], yw, a.p[1]], wc = [c.p[0], yw, c.p[1]], oa = [a.o[0], ya, a.o[1]], oc = [c.o[0], yc, c.o[1]];
      M.quad(roofK, wa, wc, oc, oa, [nn[0] * 0.2, 0.98, nn[1] * 0.2]); M.quad(roofK, [oa[0], ya - 0.35, oa[2]], [oc[0], yc - 0.35, oc[2]], [oc[0], yc + 0.08, oc[2]], [oa[0], ya + 0.08, oa[2]], [nn[0], 0, nn[1]]);
      M.quad(roofK, [wa[0], wa[1] - 0.1, wa[2]], [oa[0], ya - 0.35, oa[2]], [oc[0], yc - 0.35, oc[2]], [wc[0], wc[1] - 0.1, wc[2]], [0, -1, 0]);
    }
    twoSided(M, roofK);
  }
  return { key: 'treasury_hotel', name: 'Treasury Hotel (175 George St)', ids, M };
}

// ---- Hunters Buildings, 179-191 George St (Treasury Chambers / St Francis House / Symons Building, Gailey 1886, QHR). [S] Wikipedia + Commons Treasury_Chambers_George_Street_frontage_(2009) (photo viewed): one cream rendered
// three-storey front, a pedimented pavilion at the NW end (beside the glass tower), pilasters on the bay lines, tall round-arched windows on the top floor (keystones) over smaller square-headed ones, a rosette string course,
// a bracketed cornice and a balustraded parapet with piers and ball finials, modern dark shopfronts under a flat awning. Three OSM lots (129998388 + 129998387 + 141002668) share one collinear 29 m frontage (frontage
// NW end (298.22,863.83), SE end (317.25,885.72), 9 bays of ~3.2 m); the back and party walls are plain. No lettering, no signage.
function huntersBuildings(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const wall = KEYS.render('#a08a6c'), trim = KEYS.render('#ac9678'), frameK = KEYS.matte('#2c2520'), roofK = KEYS.roofM('#4a4e50'), shop = KEYS.matte('#2a2a2c'), awn = KEYS.matte('#3a3836'), gl = KEYS.glass, dkg = KEYS.dark;
  const lots = [];
  for (const id of [129998388, 129998387, 141002668]) for (const b of byId.get(id) || []) { ids.add(b.id); lots.push(b); }
  if (!lots.length) return { key: 'hunters_buildings', name: 'Hunters Buildings (179-191 George St)', ids, M };
  const A = [298.22, 863.83], B = [317.25, 885.72], len = Math.hypot(B[0] - A[0], B[1] - A[1]), t = [(B[0] - A[0]) / len, (B[1] - A[1]) / len];
  const c0 = centroid(lots[0].ring); let nn = [-t[1], t[0]]; if ((c0[0] - A[0]) * nn[0] + (c0[1] - A[1]) * nn[1] > 0) nn = [t[1], -t[0]];   // outward = away from the lots
  const F = foF(A, nn);
  let gmax = -1e9, gmin = 1e9; for (let u = 0; u <= len; u += 2) { const q = F.w(u, 0), g = G(q[0], q[1]); gmax = Math.max(gmax, g); gmin = Math.min(gmin, g); }
  const Yd = gmax + 0.1, Y1 = Yd + 4.2, Y2 = Y1 + 4.0, YE = Y2 + 4.0;
  const base = Math.min(...lots.map((b) => Math.min(...b.ring.map((p) => G(p[0], p[1]))))) - 0.6;
  // The OSM lot fronts are a slightly bent polyline (up to 0.23 m behind the straight frontage line A-B), so the facade features
  // (pilasters, string courses, window reveals) hovered 0-0.23 m in front of a sloping wall and their shadows smeared over it.
  // The frontage is therefore one planar wall exactly on F's v = 0; the lots keep only their party/rear walls.
  const onFront = (p) => Math.abs((p[0] - A[0]) * nn[0] + (p[1] - A[1]) * nn[1]) < 0.5 && (p[0] - A[0]) * t[0] + (p[1] - A[1]) * t[1] > -0.5 && (p[0] - A[0]) * t[0] + (p[1] - A[1]) * t[1] < len + 0.5;
  for (const b of lots) {
    const sg = Math.sign(area2(b.ring));
    for (let i = 0; i < b.ring.length; i++) {
      const a = b.ring[i], c = b.ring[(i + 1) % b.ring.length], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz);
      if (l < 0.02 || (onFront(a) && onFront(c))) continue;
      M.quad(wall, [a[0], base, a[1]], [c[0], base, c[1]], [c[0], YE + 0.05, c[1]], [a[0], YE + 0.05, a[1]], [sg * dz / l, 0, -sg * dx / l]);
    }
    M.cap(roofK, b.ring, YE + 0.05, true);
  }
  { const qa = F.w(0, 0), qb = F.w(len, 0); M.quad(wall, [qa[0], base, qa[1]], [qb[0], base, qb[1]], [qb[0], YE + 0.05, qb[1]], [qa[0], YE + 0.05, qa[1]], nOf(F));
    M.cap(roofK, [qa, [308.93, 875.8], [313.96, 881.94], qb], YE + 0.05, true); }
  twoSided(M, roofK);
  const nb = 9, bw = len / nb, PAV = 3 * bw;
  // pilasters, capitals, string courses, cornice
  for (let i = 0; i <= nb; i++) { const u = Math.min(len - 0.23, Math.max(0.23, i * bw)); const g = G(F.w(u, 0)[0], F.w(u, 0)[1]);
    M.box(trim, F, u - 0.23, u + 0.23, 0, 0.16, g - 0.1, YE - 0.5); M.box(trim, F, u - 0.3, u + 0.3, 0, 0.26, YE - 1.0, YE - 0.5); M.box(trim, F, u - 0.3, u + 0.3, 0, 0.22, Y1 - 0.2, Y1 + 0.15); }
  M.box(trim, F, 0, len, 0, 0.1, Y2 - 0.18, Y2 + 0.17);                       // string course (rosette band) under the arched storey
  M.box(trim, F, 0, len, 0, 0.12, Y1 - 0.18, Y1 + 0.1);
  M.box(trim, F, 0, len, 0, 0.55, YE - 0.5, YE); M.box(trim, F, 0, len, 0, 0.3, YE - 0.75, YE - 0.5);   // bracketed cornice (the brackets are the pilaster capitals)
  // parapet: solid plinth, balustrade with arcaded openings, piers with ball finials
  M.box(trim, F, 0, len, 0.05, 0.35, YE, YE + 0.35);
  balus(M, trim, F, PAV, len - 0.3, 0.2, YE + 0.35, 0.75, 0.3, 0.07); balus(M, trim, F, 0.3, PAV - 0.3, 0.2, YE + 0.35, 0.75, 0.3, 0.07);
  for (let i = 0; i <= nb; i++) { const u = Math.min(len - 0.28, Math.max(0.28, i * bw)), q = F.w(u, 0.2);
    M.box(trim, F, u - 0.28, u + 0.28, -0.08, 0.48, YE + 0.35, YE + 1.35); M.box(trim, F, u - 0.34, u + 0.34, -0.14, 0.54, YE + 1.35, YE + 1.5);
    if (i % 3 !== 0 || i === 0 || i === nb) M.cylinder(trim, q[0], q[1], 0.2, 0.1, YE + 1.5, YE + 1.95, 8, true); }
  // the pedimented NW pavilion (3 bays): raked cornices on a plain tympanum, a bay oriel on the centre bay
  { const Fg = F, ya = YE + 0.35, yp = ya + 1.9, um = PAV / 2;
    M.tri(wall, P3(Fg, 0.1, 0.12, ya), P3(Fg, PAV - 0.1, 0.12, ya), P3(Fg, um, 0.12, yp), nOf(Fg));
    rake(M, trim, Fg, 0, ya, um, yp + 0.1, 0.32, 0, 0.55); rake(M, trim, Fg, PAV, ya, um, yp + 0.1, 0.32, 0, 0.55);
    M.arch(trim, P3(Fg, um, 0.15, ya + 0.35), Fg.u, Fg.v, 0.9, 0.9, 'round', 0.0); M.arch(dkg, P3(Fg, um, 0.15, ya + 0.45), Fg.u, Fg.v, 0.6, 0.6, 'round', 0.03);
    M.box(wall, F, um - 1.0, um + 1.0, 0, 0.7, Y1 + 0.5, Y2 - 0.25); M.box(trim, F, um - 1.15, um + 1.15, 0, 0.82, Y1 + 0.38, Y1 + 0.5); M.box(trim, F, um - 1.15, um + 1.15, 0, 0.82, Y2 - 0.25, Y2 - 0.12);
    win(M, F, um, 0.7, Y1 + 0.85, 1.0, 2.0, 'flat', gl, null, 0.04); }
  // windows: small square-headed first floor, tall round-arched top floor with keystones and sills
  for (let i = 0; i < nb; i++) { const c = (i + 0.5) * bw, gq = F.w(c, 0), g = G(gq[0], gq[1]);
    if (i !== 1) { win(M, F, c, 0, Y1 + 1.0, 1.0, 1.9, 'flat', gl, trim, 0.06); glBars(M, frameK, P3(F, c, 0, Y1 + 1.0), F.u, F.v, 1.0, 1.9, 1, 1, 0.075, 0.05, 1.9); M.box(trim, F, c - 0.62, c + 0.62, 0, 0.14, Y1 + 0.85, Y1 + 0.95, { bottom: true }); }
    win(M, F, c, 0, Y2 + 0.8, 1.1, 2.55, 'round', gl, trim, 0.06); glBars(M, frameK, P3(F, c, 0, Y2 + 0.8), F.u, F.v, 1.1, 2.55, 1, 1, 0.075, 0.05, 2.0);
    M.box(trim, F, c - 0.62, c + 0.62, 0, 0.14, Y2 + 0.65, Y2 + 0.75, { bottom: true }); M.box(trim, F, c - 0.14, c + 0.14, 0, 0.2, Y2 + 3.3, Y2 + 3.62);
    // modern dark shopfront in the bay
    panel(M, shop, F, c - bw / 2 + 0.3, c + bw / 2 - 0.3, 0.05, g - 0.1, Yd + 3.3); win(M, F, c, 0.05, g + 0.5, bw - 0.9, 2.5, 'flat', dkg, null, 0.07); M.box(frameK, F, c - bw / 2 + 0.3, c + bw / 2 - 0.3, 0, 0.1, g - 0.1, g + 0.5, { top: false }); }
  // flat steel awning over the footpath
  M.box(awn, F, 0, len, 0, 2.5, Yd + 3.15, Yd + 3.4, { bottom: true }); M.box(trim, F, 0, len, 2.5 - 0.05, 2.5 + 0.05, Yd + 2.95, Yd + 3.4, { top: false });
  return { key: 'hunters_buildings', name: 'Hunters Buildings (179-191 George St)', ids, M };
}

// ---- John Mills Himself Building (40 Charlotte St; 1919, QHR 1992). [S] Wikipedia + Commons frontal photo: three-storey face-brick front with cream render bands, brick pilasters, a wide
// centre bay (three-light windows) between two narrow bays, a blue-tile band under the top-floor windows, a dark frieze, a tall parapet with a raised cream panel (the lettering is not modelled),
// stepped end piers and a small pedimented clerestory over the centre. One planar front wall on the frontage edge (ring edge 1); the lot ring gives only the party and rear walls.
function johnMills(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const brick = KEYS.brick('#7a4030'), dbrick = KEYS.brick('#4a2c24'), cream = KEYS.render('#a89878'), tile = KEYS.matte('#36424e'), frieze = KEYS.matte('#3a2e28'), roofK = KEYS.roofM('#4a4e50');
  const frameK = KEYS.matte('#d2c9b2'), dkg = KEYS.dark, gl = 'glass_window|' + snap('#3c464e'), door = KEYS.matte('#241c18');
  for (const b of byId.get(316746073) || []) {
    ids.add(b.id);
    const R = b.ring; if (R.length !== 4) continue;
    const A = R[1], B = R[2], len = Math.hypot(B[0] - A[0], B[1] - A[1]), t = [(B[0] - A[0]) / len, (B[1] - A[1]) / len], c0 = centroid(R);
    let nn = [-t[1], t[0]]; if ((c0[0] - A[0]) * nn[0] + (c0[1] - A[1]) * nn[1] > 0) nn = [t[1], -t[0]];
    const F = foF(A, nn);
    let gmax = -1e9; for (let u = 0; u <= len; u += 1.5) { const q = F.w(u, 0); gmax = Math.max(gmax, G(q[0], q[1])); }
    const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...R.map((p) => G(p[0], p[1]))) - 0.6, YR = Y(10.5), YP = Y(15.3), sg = Math.sign(area2(R)), nF = nOf(F);
    // party and rear walls (the frontage edge is built as the planar wall below)
    for (let i = 0; i < 4; i++) {
      if (i === 1) continue;
      const a = R[i], c = R[(i + 1) % 4], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz);
      M.quad(brick, [a[0], base, a[1]], [c[0], base, c[1]], [c[0], YR, c[1]], [a[0], YR, a[1]], [sg * dz / l, 0, -sg * dx / l]);
    }
    M.cap(roofK, R, YR + 0.02, true); twoSided(M, roofK);
    // front wall slab (planar front face on v = 0), brick, rising to the parapet; sloping wings run back to the roof
    M.box(brick, F, 0, len, -0.4, 0, base, YP);
    for (const [u, s] of [[-0.02, -1], [len + 0.02, 1]]) { const w = (v, y) => P3(F, u, v, y); M.tri(brick, w(-0.4, YP), w(-4.5, YR), w(-0.4, YR), [s * F.u[0], 0, s * F.u[1]]); M.tri(brick, w(-0.4, YP), w(-0.4, YR), w(-4.5, YR), [-s * F.u[0], 0, -s * F.u[1]]); }
    // bays (u): piers 0-0.62, 2.43-3.19, 7.12-7.99, 9.8-10.42 scaled to the frontage
    const k = len / 10.42, PI = [[0, 0.62], [2.43, 3.19], [7.12, 7.99], [9.8, 10.42]].map(([a, c]) => [a * k, c * k]);
    const bays = [[PI[0][1], PI[1][0]], [PI[1][1], PI[2][0]], [PI[2][1], PI[3][0]]], cu = bays.map(([a, c]) => (a + c) / 2);
    for (const [a, c] of PI) { M.box(brick, F, a, c, 0, 0.12, base, Y(13.0)); M.box(cream, F, a - 0.04, c + 0.04, 0, 0.16, Y(12.8), Y(13.05)); }
    // plinth, bands (cream, proud 0.1), blue tile band between the first and second floors
    M.box(dbrick, F, 0, len, 0, 0.1, base, Y(0.8));
    for (const [y0, y1] of [[3.95, 4.4], [7.0, 7.4], [8.2, 8.5], [11.5, 11.95]]) M.box(cream, F, 0, len, 0, 0.12, Y(y0), Y(y1));
    for (const [a, c] of bays) M.box(tile, F, a, c, 0, 0.06, Y(7.4), Y(8.2));
    // ground floor: two dark doorways and the shop window group
    for (const s of [0, 2]) { const [a, c] = bays[s]; M.box(frameK, F, a + 0.1, c - 0.1, 0, 0.1, Y(0.8), Y(3.65)); panel(M, door, F, a + 0.25, c - 0.25, 0.12, Y(0.8), Y(3.5)); }
    M.box(dbrick, F, bays[0][0] + 0.1, bays[0][1] - 0.1, 0, 0.55, base, Y(0.2)); M.box(dbrick, F, bays[0][0] + 0.1, bays[0][1] - 0.1, 0, 0.3, Y(0.2), Y(0.5));
    { const [a, c] = bays[1]; M.box(frameK, F, a + 0.15, c - 0.15, 0, 0.1, Y(0.75), Y(3.65)); win(M, F, cu[1], 0.08, Y(0.95), c - a - 0.5, 2.55, 'flat', gl, null, 0.04); glBars(M, frameK, P3(F, cu[1], 0.08, Y(0.95)), F.u, F.v, c - a - 0.5, 2.55, 3, 1, 0.075, 0.05, 2.55); }
    // upper floors: narrow bays one window, centre bay three lights
    const sill = (u, w, y) => M.box(cream, F, u - w / 2 - 0.1, u + w / 2 + 0.1, 0, 0.18, Y(y) - 0.12, Y(y));
    for (const [y, h] of [[5.0, 1.8], [9.3, 1.75]]) {
      for (const s of [0, 2]) { const w = bays[s][1] - bays[s][0] - 0.5; win(M, F, cu[s], 0.04, Y(y), w, h, 'flat', gl, frameK, 0.06); glBars(M, frameK, P3(F, cu[s], 0.04, Y(y)), F.u, F.v, w, h, 1, 1, 0.075, 0.05, h); sill(cu[s], w, y); }
      const wl = (bays[1][1] - bays[1][0] - 0.5) / 3 - 0.12;
      for (const d of [-1, 0, 1]) { const u = cu[1] + d * (wl + 0.18); win(M, F, u, 0.04, Y(y), wl, h, 'flat', gl, frameK, 0.06); glBars(M, frameK, P3(F, u, 0.04, Y(y)), F.u, F.v, wl, h, 1, 1, 0.075, 0.05, h); }
      sill(cu[1], bays[1][1] - bays[1][0] - 0.5, y);
    }
    // dark frieze panels, cornice, parapet panels
    for (const [a, c] of bays) panel(M, frieze, F, a + 0.1, c - 0.1, 0.04, Y(12.05), Y(12.8));
    M.box(cream, F, 0, len, 0, 0.55, Y(13.0), Y(13.45)); M.box(cream, F, 0, len, 0, 0.3, Y(13.45), Y(13.7)); M.box(cream, F, -0.05, len + 0.05, 0, 0.1, Y(13.7), Y(14.0));
    M.box(cream, F, bays[1][0] - 0.5, bays[1][1] + 0.5, 0, 0.14, Y(13.9), Y(15.0)); M.box(cream, F, bays[1][0] - 0.6, bays[1][1] + 0.6, 0, 0.26, Y(15.0), YP);
    for (const [a, c] of [[bays[0][0] + 0.1, bays[0][1] - 0.1], [bays[2][0] + 0.1, bays[2][1] - 0.1]]) M.box(cream, F, a, c, 0, 0.08, Y(14.0), Y(15.0));
    M.box(cream, F, 0, len, 0, 0.32, Y(15.0), YP);
    // stepped end piers, cap and cornice
    for (const [a, c] of [[0, PI[0][1] + 0.18 * k], [PI[3][0] - 0.18 * k, len]]) { M.box(brick, F, a, c, -0.1, 0.22, YP, YP + 2.45); M.box(cream, F, a - 0.08, c + 0.08, -0.16, 0.3, YP + 2.2, YP + 2.45); M.box(cream, F, a - 0.14, c + 0.14, -0.2, 0.36, YP + 2.45, YP + 2.75); }
    // clerestory posts (6), entablature and pediment over the centre
    { const ua = PI[0][1] + 0.3, ub = PI[3][0] - 0.3, pt = (ub - ua) / 5;
      balus(M, cream, F, ua + 0.05, ub - 0.05, 0.05, YP, 1.0, pt, 0.2);
      M.box(cream, F, ua - 0.3, ub + 0.3, -0.1, 0.32, YP + 1.0, YP + 1.55);
      triPed(M, cream, F, ua - 0.4, ub + 0.4, -0.1, 0.28, YP + 1.55, 1.25);
      rake(M, cream, F, ua - 0.4, YP + 1.55, (ua + ub) / 2, YP + 2.8, 0.2, 0.28, 0.4); rake(M, cream, F, ub + 0.4, YP + 1.55, (ua + ub) / 2, YP + 2.8, 0.2, 0.28, 0.4); }
  }
  return { key: 'john_mills_himself', name: 'John Mills Himself Building (40 Charlotte St)', ids, M };
}

// ---- St Luke's Church of England (J. S. Murdoch, 1904; QHR 1992; 18 Charlotte St). [S] Wikipedia/QHR + Commons frontal photo: Romanesque Revival face brick with polychrome bands and cream stone dressings;
// the chancel end is the street front: a recessed arched porch under a small hip roof on the left, an octagonal brick tower behind it, a plain left shoulder, the tall nave gable with a polychrome
// relieving arch holding five lancets over a basement arcade of small arched windows, a plain right shoulder and a low right wing with an arched side door under a silver skillion roof. Heights are [I] from the photo.
// One planar front wall on the frontage edge (ring edge 3, u 0 at the porch); the lot ring gives only the side and rear walls.
function stLukes(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const brick = KEYS.brick('#94654a'), red = KEYS.brick('#9a4630'), towerK = KEYS.brick('#84563f'), dbrick = KEYS.brick('#6a3a2c'), cream = KEYS.render('#a8906e'), roofS = KEYS.roofM('#6a6c6e'), roofK = KEYS.roofM('#4a4d50'), capK = KEYS.roofM('#4a4440');
  const gl = 'glass_window|' + snap('#1c3a30'), louv = KEYS.matte('#26382e'), door = KEYS.matte('#2a1a14'), gold = KEYS.matte('#8a6a1e');
  for (const b of byId.get(140799320) || []) {
    ids.add(b.id);
    const R = b.ring; if (R.length !== 7) continue;
    const A = R[3], B = R[4], len = Math.hypot(B[0] - A[0], B[1] - A[1]), t = [(B[0] - A[0]) / len, (B[1] - A[1]) / len], c0 = centroid(R);
    let nn = [-t[1], t[0]]; if ((c0[0] - A[0]) * nn[0] + (c0[1] - A[1]) * nn[1] > 0) nn = [t[1], -t[0]];
    const F = foF(A, nn), W = (u, v) => F.w(u, v), P = (u, v, y) => P3(F, u, v, y), nF = nOf(F);
    let gmax = -1e9; for (let u = 0; u <= len; u += 1.5) { const q = W(u, 0); gmax = Math.max(gmax, G(q[0], q[1])); }
    const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...R.map((p) => G(p[0], p[1]))) - 0.6, sg = Math.sign(area2(R)), Rl = R.map((p) => F.l(p[0], p[1]));
    const H = 8.6, HL = 5.8, GE = 9.15, GR = 11.2;   // shoulder top, nave eaves, nave ridge (all [I] from the frontal photo, above the footpath at the arcade foot)
    // side and rear walls from the lot ring (the frontage edge 3 is the planar wall below)
    for (let i = 0; i < 7; i++) {
      if (i === 3) continue;
      const a = R[i], c = R[(i + 1) % 7], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz), hh = (i === 1 || i === 2) ? 4.65 : (i === 0 || i === 6) ? HL : H;
      M.quad(brick, [a[0], base, a[1]], [c[0], base, c[1]], [c[0], Y(hh), c[1]], [a[0], Y(hh), a[1]], [sg * dz / l, 0, -sg * dx / l]);
    }
    // step wall behind the tower and porch (low to the left of the tower), the left face of the left shoulder, flat roofs split at u 3.9 (left aisle low, right side at shoulder height)
    { const e0 = Rl[0], e1 = Rl[1], k = (-4.2 - e0[1]) / (e1[1] - e0[1]), uc = e0[0] + (e1[0] - e0[0]) * k;
      M.quad(brick, P(uc, -4.2, base), P(1.85, -4.2, base), P(1.85, -4.2, Y(HL)), P(uc, -4.2, Y(HL)), nF);
      M.quad(brick, P(1.85, -4.2, base), P(3.9, -4.2, base), P(3.9, -4.2, Y(H)), P(1.85, -4.2, Y(H)), nF);
      M.quad(brick, P(3.9, -4.2, base), P(3.9, -0.4, base), P(3.9, -0.4, Y(H)), P(3.9, -4.2, Y(H)), [-F.u[0], 0, -F.u[1]]);
      const poly = [[3.9, -0.4], [len, -0.4], Rl[4], Rl[5], Rl[6], [uc, -4.2], [3.9, -4.2]];
      const clip = (pl, sgn) => { const o = [], inn = (p) => (p[0] - 3.9) * sgn >= -1e-9; for (let i = 0; i < pl.length; i++) { const a = pl[i], b = pl[(i + 1) % pl.length], ia = inn(a), ib = inn(b); if (ia) o.push(a); if (ia !== ib) { const f = (3.9 - a[0]) / (b[0] - a[0]); o.push([3.9, a[1] + (b[1] - a[1]) * f]); } } return o; };
      const rp = clip(poly, 1), lp = clip(poly, -1), edge = rp.filter((p) => Math.abs(p[0] - 3.9) < 1e-6).map((p) => p[1]), vr = Math.min(...edge);
      if (rp.length > 2) M.cap(roofK, rp.map(([u, v]) => W(u, v)), Y(H), true);
      if (lp.length > 2) M.cap(roofK, lp.map(([u, v]) => W(u, v)), Y(HL), true);
      M.quad(brick, P(3.9, vr, Y(HL)), P(3.9, -4.2, Y(HL)), P(3.9, -4.2, Y(H)), P(3.9, vr, Y(H)), [-F.u[0], 0, -F.u[1]]);
    }
    // aisle roofs against the nave
    M.quad(roofK, P(3.9, -0.4, Y(H)), P(6.4, -0.4, Y(GE)), P(6.4, -22.4, Y(GE)), P(3.9, -22.4, Y(H)), [0, 1, 0]);
    M.quad(roofK, P(10.5, -0.4, Y(GE)), P(len, -0.4, Y(H)), P(len, -22.4, Y(H)), P(10.5, -22.4, Y(GE)), [0, 1, 0]);
    twoSided(M, roofK);
    // nave: steep rolled-iron gable with its ridge along the long axis, gable ends in brick
    { const F2 = frame(W(8.45, 0), [-nn[0], -nn[1]]), P2 = (u, v, y) => { const q = F2.w(u, v); return [q[0], y, q[1]]; };
      gabSolid(M, roofK, roofK, null, F2, 0, 22, -2.05, 2.05, Y(GE), Y(GR), 0.12, 0.08);
      M.tri(brick, P(6.4, 0, Y(GE)), P(10.5, 0, Y(GE)), P(8.45, 0, Y(GR)), nF);
      M.tri(brick, P2(22, -2.05, Y(GE)), P2(22, 2.05, Y(GE)), P2(22, 0, Y(GR)), [F2.u[0], 0, F2.u[1]]);
      rake(M, cream, F, 6.4, Y(GE + 0.2), 8.45, Y(GR + 0.2), 0.2, -0.05, 0.22); rake(M, cream, F, 10.5, Y(GE + 0.2), 8.45, Y(GR + 0.2), 0.2, -0.05, 0.22);
      M.box(gold, F, 8.45 - 0.035, 8.45 + 0.035, -0.03, 0.04, Y(11.4), Y(12.1)); M.box(gold, F, 8.45 - 0.2, 8.45 + 0.2, -0.03, 0.04, Y(11.77), Y(11.84));
      M.box(louv, F, 8.35, 8.55, 0, 0.05, Y(9.5), Y(10.5)); M.box(cream, F, 8.29, 8.61, 0, 0.1, Y(10.5), Y(10.62)); }
    // planar front wall (all faces on v = 0)
    M.box(brick, F, 0, 1.15, -2.2, 0, base, Y(4.65)); M.box(brick, F, 2.95, 3.9, -2.2, 0, base, Y(4.65));
    M.box(brick, F, 1.15, 2.95, -2.2, 0, base, Y(0.6));
    for (let k = 0; k < 3; k++) M.box(red, F, 1.15, 2.95, 0.2 * k, 0.2 * (k + 1), base, Y(0.45 - 0.15 * k));
    archSpan(M, brick, red, F, 1.15, 2.95, 0, 3.0, 4.65, 0.9, 5);
    M.quad(brick, P(1.15, -0.9, Y(0.6)), P(2.95, -0.9, Y(0.6)), P(2.95, -0.9, Y(4.65)), P(1.15, -0.9, Y(4.65)), nF);
    M.arch(door, P(2.05, -0.87, Y(0.6)), F.u, F.v, 1.5, 2.8, 'round', 0.0);
    { const n = 8, rr = [0.95, 1.15];   // cream arch hood
      for (let i = 0; i < n; i++) { const a0 = Math.PI - i / n * Math.PI, a1 = Math.PI - (i + 1) / n * Math.PI, q = (a, r) => P(2.05 + Math.cos(a) * r, 0.05, Y(3.0) + Math.sin(a) * r);
        M.quad(cream, q(a0, rr[0]), q(a0, rr[1]), q(a1, rr[1]), q(a1, rr[0]), nF); } }
    for (const [a, c] of [[0.8, 1.15], [2.95, 3.3]]) M.box(cream, F, a, c, 0, 0.1, Y(2.9), Y(3.1));
    // left shoulder (stepped parapet), pier with silver flashing, cream plinth
    M.box(brick, F, 3.9, 5.3, -0.4, 0, base, Y(H)); M.box(cream, F, 3.84, 5.3, -0.4, 0.06, Y(H), Y(H + 0.1));
    M.box(brick, F, 5.3, 6.4, -0.4, 0, base, Y(9.6)); M.box(roofS, F, 5.2, 6.5, -0.4, 0.1, Y(9.6), Y(9.85));
    M.box(cream, F, 3.6, 5.0, 0, 0.08, base, Y(1.0)); M.box(cream, F, 3.55, 5.05, 0, 0.14, Y(1.0), Y(1.1));
    M.box(roofS, F, 3.995, 4.075, 0.0, 0.08, Y(2.5), Y(7.8));
    // nave front wall and right shoulder / wing
    M.box(brick, F, 6.4, 10.5, -0.4, 0, base, Y(GE));
    M.box(brick, F, 10.5, 12.3, -0.4, 0, base, Y(8.1)); M.box(cream, F, 10.4, 12.4, -0.4, 0.1, Y(8.1), Y(8.2));
    M.box(brick, F, 12.3, len, -0.4, 0, base, Y(7.5));
    // porch roof (hip with a dark fascia), silver skillion over the right wing
    M.hip(roofS, F, 0, 3.9, -2.2, 0, Y(4.65), Y(5.6), 0.3); M.box(louv, F, -0.3, 4.2, 0.22, 0.3, Y(4.26), Y(4.42));
    M.quad(roofS, P(12.1, 0, Y(7.5)), P(len + 0.1, 0, Y(7.5)), P(len + 0.1, 0.9, Y(6.5)), P(12.1, 0.9, Y(6.5)), [0, 1, 0]);
    twoSided(M, roofS);
    // string course under the lancets (red brick)
    M.box(red, F, 6.2, 10.7, 0, 0.08, Y(4.4), Y(4.65));
    // relieving arch: three thin red bands on buff brick, tapering from the crown to the springing
    { const n = 20, cy = Y(7.25), Ro = 2.05, rin = (a) => 1.9 - 0.3 * Math.sin(a), q = (a, tt, vv) => { const r0 = rin(a), r = r0 + tt * (Ro - r0); return P(8.45 + Math.cos(a) * r, vv, cy + Math.sin(a) * r); };
      for (let i = 0; i < n; i++) { const a0 = Math.PI - i / n * Math.PI, a1 = Math.PI - (i + 1) / n * Math.PI;
        for (const [ta, tb] of [[0.78, 1.0], [0.4, 0.62], [0, 0.22]]) M.quad(red, q(a0, ta, 0.09), q(a0, tb, 0.09), q(a1, tb, 0.09), q(a1, ta, 0.09), nF); }
      M.box(cream, F, 6.4, 6.65, 0, 0.1, cy - 0.06, cy + 0.06); M.box(cream, F, 10.25, 10.5, 0, 0.1, cy - 0.06, cy + 0.06); }
    // five lancets with red-brick hoods and cream imposts
    for (const [u, h] of [[6.86, 2.45], [7.63, 3.3], [8.4, 3.55], [9.17, 3.3], [9.94, 2.45]]) {
      M.arch(gl, P(u, 0.03, Y(5.0)), F.u, F.v, 0.34, h, 'round', 0.04);
      const cy = Y(5.0 + h - 0.17), qq = (a, r) => P(u + Math.cos(a) * r, 0.05, cy + Math.sin(a) * r);
      for (let i = 0; i < 6; i++) { const a0 = Math.PI - i / 6 * Math.PI, a1 = Math.PI - (i + 1) / 6 * Math.PI; M.quad(red, qq(a0, 0.17), qq(a0, 0.25), qq(a1, 0.25), qq(a1, 0.17), nF); }
      for (const s of [-1, 1]) M.box(cream, F, s < 0 ? u - 0.31 : u + 0.17, s < 0 ? u - 0.17 : u + 0.31, 0, 0.09, cy - 0.05, cy + 0.05);
    }
    // basement: two rows of rectangular flat-headed windows, cream lintel, two red segmental arches above
    for (const u of [7.65, 8.35, 9.05, 9.75]) {
      M.arch(cream, P(u, 0.02, Y(0.52)), F.u, F.v, 0.64, 0.9, 'flat', 0.02); M.arch(louv, P(u, 0.04, Y(0.6)), F.u, F.v, 0.5, 0.75, 'flat', 0.06);
      M.arch(louv, P(u, 0.03, Y(0.05)), F.u, F.v, 0.45, 0.5, 'flat', 0.04);
    }
    for (const u of [7.3, 8.0, 8.7, 9.4, 10.1]) M.box(cream, F, u - 0.1, u + 0.1, 0, 0.07, base, Y(0.6));
    M.box(cream, F, 7.0, 10.1, 0, 0.1, Y(1.45), Y(1.6)); M.box(cream, F, 7.0, 7.4, 0, 0.12, Y(1.4), Y(1.65)); M.box(cream, F, 9.7, 10.1, 0, 0.12, Y(1.4), Y(1.65));
    for (const [ua, ub] of [[7.1, 8.5], [8.75, 9.95]]) {
      const cw = ub - ua, rise = 0.35, Rr = cw * cw / (8 * rise) + rise / 2, th0 = Math.asin(cw / 2 / Rr), cy = Y(1.95) - Rr, qs = (a, r) => P((ua + ub) / 2 + Math.cos(a) * r, 0.05, cy + Math.sin(a) * r);
      for (let i = 0; i < 6; i++) { const a0 = Math.PI / 2 + th0 - i / 6 * 2 * th0, a1 = Math.PI / 2 + th0 - (i + 1) / 6 * 2 * th0; M.quad(red, qs(a0, Rr - 0.08), qs(a0, Rr), qs(a1, Rr), qs(a1, Rr - 0.08), nF); }
    }
    // right wing side door and hood; louvre slit
    { const q = W(13.2, 0), g = G(q[0], q[1]) + 0.05;
      M.arch(cream, P(13.2, 0.02, g), F.u, F.v, 1.1, 2.15, 'round', 0.03); M.arch(door, P(13.2, 0.04, g), F.u, F.v, 0.8, 2.0, 'round', 0.07);
      M.box(cream, F, 12.6, 13.8, 0, 0.3, g + 2.25, g + 2.4); M.box(cream, F, 12.67, 13.73, 0, 0.2, g + 2.15, g + 2.25); }
    M.box(louv, F, 12.6, 12.8, 0, 0.05, Y(5.4), Y(6.4));
    // octagonal tower: slim brick drum standing clear of the shoulder, slits on the oblique faces, corbelled cornice, lantern and shallow dome
    { const c = W(2.35, -3.2), a0 = Math.atan2(nn[1], nn[0]), rot = a0 - Math.PI / 8, d0 = Y(0) - base, rr = (h) => 0.95 - 0.07 * (h + d0) / (10.6 + d0);
      M.cylinder(towerK, c[0], c[1], 0.95, 0.88, base, Y(10.6), 8, false, rot);
      M.cylinder(cream, c[0], c[1], 0.88, 1.08, Y(10.6), Y(10.95), 8, true, rot);
      for (let k = 0; k < 8; k++) { const a = rot + k / 8 * Math.PI * 2; M.cylinder(cream, c[0] + Math.cos(a) * 0.98, c[1] + Math.sin(a) * 0.98, 0.1, 0.1, Y(10.6), Y(10.87), 4, true, Math.PI / 4); }
      M.cylinder(towerK, c[0], c[1], 0.82, 0.82, Y(10.95), Y(11.2), 8, false, rot);
      M.dome(capK, c[0], c[1], 0.85, Y(11.2), 0.35, 12, 3, 0);
      for (let k = 0; k < 8; k++) { const a = a0 + k * Math.PI / 4, o = [Math.cos(a), Math.sin(a)], tt = [-o[1], o[0]], ap = 0.82 * Math.cos(Math.PI / 8) + 0.015;
        M.arch(louv, [c[0] + o[0] * ap, Y(11.0), c[1] + o[1] * ap], tt, o, 0.1, 0.2, 'flat', 0.0); }
      for (let k = 0; k < 4; k++) { const a = a0 + Math.PI / 4 + k * Math.PI / 2, o = [Math.cos(a), Math.sin(a)], tt = [-o[1], o[0]], ap = rr(9.3) * Math.cos(Math.PI / 8) + 0.02;
        M.arch(red, [c[0] + o[0] * (ap - 0.005), Y(8.7), c[1] + o[1] * (ap - 0.005)], tt, o, 0.55, 1.6, 'round', 0.0);
        M.arch(gl, [c[0] + o[0] * (ap + 0.02), Y(8.7), c[1] + o[1] * (ap + 0.02)], tt, o, 0.25, 1.3, 'round', 0.0);
        const Ft = foF([c[0] + o[0] * ap, c[1] + o[1] * ap], o); M.box(cream, Ft, -0.3, 0.3, 0, 0.1, Y(8.5), Y(8.6)); }
      { const a = a0 + Math.PI / 4 + Math.PI / 2, o = [Math.cos(a), Math.sin(a)], tt = [-o[1], o[0]], ap = rr(6.5) * Math.cos(Math.PI / 8) + 0.03; M.arch(louv, [c[0] + o[0] * ap, Y(6.0), c[1] + o[1] * ap], tt, o, 0.12, 1.0, 'flat', 0.0); } }
    // SW side wall: small arched windows (hidden behind the tower for the first 4 m)
    { const a = R[0], c = R[1], l = Math.hypot(c[0] - a[0], c[1] - a[1]), d = [(c[0] - a[0]) / l, (c[1] - a[1]) / l]; let o = [d[1], -d[0]]; if ((c0[0] - a[0]) * o[0] + (c0[1] - a[1]) * o[1] > 0) o = [-o[0], -o[1]];
      const Fw = foF(a, o);
      for (let s = 3.5; s < l - 2; s += 3) { const q = Fw.w(s, 0), g = G(q[0], q[1]); win(M, Fw, s, 0, g + 3.6, 0.7, 1.4, 'round', KEYS.dark, cream, 0.05); } }
  }
  return { key: 'st_lukes', name: "St Luke's Church of England (18 Charlotte St)", ids, M };
}

// ---- Smellie's Building (C. W. Chambers 1895-96, QHR 600097; 32 Edward St). [S] Wikipedia/QHR + Commons Smellie's_Building,_Brisbane.jpg (frontal, sunlit): polychrome tuck-pointed red-brick
// warehouse front. A pedimented centre block between two stepped brick pilasters (stone capitals, small gablet piers) holds a big round-headed window (three lights, moulded hood) over a dark
// recessed entry with a glass canopy; flanking wings each have a brick end pilaster with a stepped stone capital and gablet, a two-light upper window under a blind-arch hood over a smaller
// white-framed ground group; a bracketed stone cornice runs across at 9.3, a brick parapet with stone coping above, a Greek-key render band and porphyry-dark plinth below. The lettered
// panels (firm name, date, HARDWARE, MACHINERY) are not modelled. Heights [I] from the photo (about 39 px/m, +-5%). One planar front wall on the Edward St edge (ring edge 2); the lot ring
// gives only the party and rear walls.
function smelliesBuilding(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const brick = KEYS.brick('#8c4a38'), dbrick = KEYS.brick('#3a2e2a'), stone = KEYS.render('#8a7c64'), frameK = KEYS.matte('#b8ae98'), roofK = KEYS.roofM('#5a5e5e');
  const gl = 'glass_window|' + snap('#3c464e'), door = KEYS.matte('#241c18'), canopy = KEYS.matte('#2c3236'), key = KEYS.matte('#2a2420');
  for (const b of byId.get(48850877) || []) {
    ids.add(b.id);
    const R = b.ring; if (R.length !== 5) continue;
    const A = R[2], B = R[3], len = Math.hypot(B[0] - A[0], B[1] - A[1]), t = [(B[0] - A[0]) / len, (B[1] - A[1]) / len], c0 = centroid(R);
    let nn = [-t[1], t[0]]; if ((c0[0] - A[0]) * nn[0] + (c0[1] - A[1]) * nn[1] > 0) nn = [t[1], -t[0]];
    const F = foF(A, nn), k = len / 22.35, U = (u) => u * k;
    let gmax = -1e9; for (let u = 0; u <= len; u += 1.5) { const q = F.w(u, 0); gmax = Math.max(gmax, G(q[0], q[1])); }
    const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...R.map((p) => G(p[0], p[1]))) - 0.6, YP = Y(11.0), YR = Y(10.4), sg = Math.sign(area2(R));
    // party and rear walls (the frontage edge is the planar wall below)
    for (let i = 0; i < 5; i++) {
      if (i === 2) continue;
      const a = R[i], c = R[(i + 1) % 5], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz);
      M.quad(brick, [a[0], base, a[1]], [c[0], base, c[1]], [c[0], YP, c[1]], [a[0], YP, a[1]], [sg * dz / l, 0, -sg * dx / l]);
    }
    M.cap(roofK, R, YR, true); twoSided(M, roofK);
    const u0 = U(6.5), u1 = U(16.0), pa = [U(6.5), U(8.2)], pb = [U(14.4), U(16.0)], uc = U(11.25), ew = [[0, U(1.9)], [len - U(1.85), len]];
    M.box(brick, F, 0, len, -0.4, 0, base, YP);
    M.box(brick, F, u0, u1, -0.4, 0.05, YP, Y(12.6));
    // plinth: dark brick, Greek-key band (render with dark key squares), porphyry-style stone cap
    M.box(dbrick, F, 0, len, 0, 0.12, base, Y(1.3));
    M.box(stone, F, 0, len, 0.12, 0.2, Y(0.88), Y(1.22));
    for (let u = 0.2; u < len - 0.3; u += 0.6) panel(M, key, F, u, u + 0.28, 0.21, Y(0.96), Y(1.14));
    M.box(stone, F, -0.03, len + 0.03, 0, 0.26, Y(1.22), Y(1.38));
    // string at 4.2 and sills (wings and centre), bracketed cornice at 9.3-9.8, parapet coping
    for (const [a, c] of [[0, pa[0]], [pb[1], len]]) M.box(stone, F, a, c, 0, 0.1, Y(4.1), Y(4.3));
    M.box(stone, F, U(9.25), U(13.25), 0, 0.14, Y(4.2), Y(4.42));
    M.box(stone, F, -0.05, len + 0.05, 0, 0.42, Y(9.3), Y(9.55)); M.box(stone, F, -0.05, len + 0.05, 0, 0.28, Y(9.55), Y(9.82));
    for (let u = 0.5; u < len - 0.2; u += 1.5) M.box(stone, F, u - 0.12, u + 0.12, 0, 0.32, Y(8.95), Y(9.3));
    for (const [a, c] of [[0, pa[0]], [pb[1], len]]) M.box(stone, F, a - 0.05, c + 0.05, -0.45, 0.14, YP, YP + 0.12, { bottom: true });
    // centre block: pilasters, impost blocks, capitals, gablet piers, pediment
    for (const [a, c] of [pa, pb]) {
      M.box(brick, F, a, c, 0, 0.2, Y(1.3), Y(11.0));
      M.box(stone, F, a - 0.08, c + 0.08, 0, 0.32, Y(5.6), Y(6.0));
      M.box(stone, F, a - 0.1, c + 0.1, 0, 0.38, Y(10.85), Y(11.4));
      M.box(brick, F, a + 0.12, c - 0.12, 0, 0.2, Y(11.4), Y(12.6));
      triPed(M, stone, F, a + 0.02, c - 0.02, -0.02, 0.28, Y(12.6), 0.45);
    }
    triPed(M, brick, F, u0 + 0.3, u1 - 0.3, -0.35, 0.05, Y(12.6), 1.3);
    triPed(M, stone, F, u0 + 0.3, u1 - 0.3, 0.05, 0.14, Y(12.6), 1.3);
    rake(M, stone, F, u0 + 0.2, Y(12.6), (u0 + u1) / 2, Y(13.9), 0.22, 0.05, 0.34); rake(M, stone, F, u1 - 0.2, Y(12.6), (u0 + u1) / 2, Y(13.9), 0.22, 0.05, 0.34);
    M.box(stone, F, pa[1], pb[0], 0, 0.1, Y(12.5), Y(12.7));
    // blank signboard: a thin stone frame in the brick field (the lettering is not modelled)
    for (const y of [10.0, 10.95]) M.box(stone, F, pa[1] + 0.3, pb[0] - 0.3, 0.05, 0.12, Y(y), Y(y + 0.1));
    for (const u of [pa[1] + 0.3, pb[0] - 0.4]) M.box(stone, F, u, u + 0.1, 0.05, 0.12, Y(10.0), Y(11.05));
    // wing end pilasters, stepped capitals, gablet piers
    ew.forEach(([a, c]) => {
      M.box(brick, F, a, c, 0, 0.16, Y(1.3), Y(11.0));
      M.box(stone, F, a - 0.05, c + 0.05, 0, 0.3, Y(7.8), Y(8.2));
      M.box(brick, F, a + 0.12, c - 0.12, 0, 0.16, YP, Y(11.6));
      M.box(stone, F, a + 0.05, c - 0.05, -0.05, 0.26, Y(11.6), Y(11.78));
      triPed(M, stone, F, a + 0.05, c - 0.05, -0.05, 0.24, Y(11.78), 0.4);
    });
    // wing windows: upper two-light group under a blind-arch hood, ground group with sill band
    const archBand = (uCtr, ys, r, th, v) => {
      let prev = null;
      for (let i = 0; i <= 10; i++) { const a = Math.PI * i / 10, p = [[uCtr + Math.cos(a) * r, ys + Math.sin(a) * r], [uCtr + Math.cos(a) * (r + th), ys + Math.sin(a) * (r + th)]]; if (prev) M.quad(stone, P3(F, prev[0][0], v, Y(prev[0][1])), P3(F, p[0][0], v, Y(p[0][1])), P3(F, p[1][0], v, Y(p[1][1])), P3(F, prev[1][0], v, Y(prev[1][1])), nOf(F)); prev = p; }
    };
    for (const cu of [U(4.1), U(18.2)]) {
      for (const d of [-0.7, 0.7]) {
        win(M, F, cu + d, 0.04, Y(4.4), 1.1, 2.1, 'flat', gl, frameK, 0.06); glBars(M, frameK, P3(F, cu + d, 0.04, Y(4.4)), F.u, F.v, 1.1, 2.1, 1, 2, 0.075, 0.05, 2.1);
        win(M, F, cu + d, 0.04, Y(1.75), 1.1, 1.75, 'flat', gl, frameK, 0.06); glBars(M, frameK, P3(F, cu + d, 0.04, Y(1.75)), F.u, F.v, 1.1, 1.75, 1, 1, 0.075, 0.05, 1.75);
      }
      M.box(stone, F, cu - 1.5, cu + 1.5, 0, 0.14, Y(4.2), Y(4.4)); M.box(stone, F, cu - 1.45, cu + 1.45, 0, 0.14, Y(1.58), Y(1.75));
      archBand(cu, 6.75, 1.6, 0.2, 0.06);
    }
    // centre bay: round-headed three-light window under a moulded hood, dark recessed entry, glass canopy
    M.arch(frameK, P3(F, uc, 0.03, Y(4.4)), F.u, F.v, 3.5, 3.5, 'round', 0.04);
    { const lw = 1.06, gap = 0.12;
      for (const d of [-1, 0, 1]) {
        const u = uc + d * (lw + gap); M.quad(gl, P3(F, u - lw / 2, 0.08, Y(4.5)), P3(F, u + lw / 2, 0.08, Y(4.5)), P3(F, u + lw / 2, 0.08, Y(6.15)), P3(F, u - lw / 2, 0.08, Y(6.15)), nOf(F));
        glBars(M, frameK, P3(F, u, 0.08, Y(4.5)), F.u, F.v, lw, 1.65, 1, 1, 0.04, 0.05, 1.65);
      }
      M.arch(gl, P3(F, uc, 0.08, Y(6.15)), F.u, F.v, 3.3, 1.65, 'round', 0.0, 5);
      glBars(M, frameK, P3(F, uc, 0.08, Y(6.15)), F.u, F.v, 3.3, 1.6, 5, 0, 0.04, 0.05); }
    archBand(uc, 6.15, 1.85, 0.24, 0.1);
    M.box(stone, F, uc - 2.09, uc - 1.85, 0, 0.12, Y(5.9), Y(6.15)); M.box(stone, F, uc + 1.85, uc + 2.09, 0, 0.12, Y(5.9), Y(6.15));
    panel(M, door, F, U(9.5), U(13.0), 0.03, Y(1.3), Y(3.6));
    M.box(stone, F, U(9.38), U(9.5), 0, 0.12, Y(1.3), Y(3.7)); M.box(stone, F, U(13.0), U(13.12), 0, 0.12, Y(1.3), Y(3.7));
    M.box(canopy, F, U(9.1), U(13.4), 0, 1.5, Y(3.7), Y(3.82)); M.box(canopy, F, U(9.1), U(13.4), 1.4, 1.5, Y(3.35), Y(3.82));
  }
  return { key: 'smellies_building', name: "Smellie's Building (32 Edward St)", ids, M };
}

// ---- Catholic Centre / Edwards Dunlop & Co warehouse (Slatyer & Cosh 1900, QHR 600091; 143/149 Edward St). [S] QHR/Wikipedia + Commons Catholic_Centre_(2008).jpg (oblique from the SE, ~62 px/m at the near end;
// heights [I] +-1 m): polychrome tuck-pointed red brick warehouse, four storeys over a stone plinth. Eight bays: the upper three levels sit between nine brick giant-order pilasters (stone impost caps)
// that carry cut-stone semicircular arches over the top-storey windows; the lower two storeys have flat-headed windows with dark stone hood moulds and stone sills; stone string at 6.1, banded frieze,
// stone cornice, and a parapet of four shallow concave curves between projecting piers (ends 19.6, centre 19.4, quarter piers 19.0). Ground floor: later maroon corrugated-iron sun-hood on cast-iron brackets
// over arched windows (bays 1-5), carriageway arch (bay 6), main entry arch under a projecting stone hood (bay 8, at the SE end per the photo). Basement windows between rusticated piers. The side and rear
// walls are painted render (QHR); the rear tank stand and the NW flank are inferred [I]. Shop and door sign panels are left out. One planar front wall on ring edge 0 (R0 -> R1); the other edges are plain walls.
function catholicCentre(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const brick = KEYS.brick('#864838'), dbrick = KEYS.brick('#3b3a44'), stone = KEYS.render('#9c8058'), dstone = KEYS.render('#55585c'), frameK = KEYS.matte('#5a2230'), hood = KEYS.roofM('#3e2428');
  const gl = 'glass_window|' + snap('#3c464e'), dark = KEYS.matte('#241c18'), paintA = KEYS.render('#b8b2a4'), paintB = KEYS.render('#a8a090'), roofK = KEYS.roofM('#4a4e50'), alarm = KEYS.matte('#7a1c1c');
  for (const b of byId.get(140808685) || []) {
    ids.add(b.id);
    const R = b.ring; if (R.length !== 9) continue;
    const A = R[0], B = R[1], len = Math.hypot(B[0] - A[0], B[1] - A[1]), t = [(B[0] - A[0]) / len, (B[1] - A[1]) / len], c0 = centroid(R);
    let nn = [-t[1], t[0]]; if ((c0[0] - A[0]) * nn[0] + (c0[1] - A[1]) * nn[1] > 0) nn = [t[1], -t[0]];
    const F = foF(A, nn), k = len / 22.23, U = (u) => u * k;
    let gmax = -1e9; for (let u = 0; u <= len; u += 1.5) { const q = F.w(u, 0); gmax = Math.max(gmax, G(q[0], q[1])); }
    const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...R.map((p) => G(p[0], p[1]))) - 0.6, YR = Y(18.2), sg = Math.sign(area2(R));
    // side and rear walls: SE (edge 1) and rear (2-6) painted cream, NW (7, 8) a shade darker
    for (let i = 1; i < 9; i++) {
      const a = R[i], c = R[(i + 1) % 9], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.05) continue;
      const key = i >= 7 ? paintB : paintA;
      M.quad(key, [a[0], base, a[1]], [c[0], base, c[1]], [c[0], YR, c[1]], [a[0], YR, a[1]], [sg * dz / l, 0, -sg * dx / l]);
    }
    M.cap(roofK, R, YR, true); twoSided(M, roofK);
    // front plane (v = 0), plinth, bands
    M.box(brick, F, 0, len, -0.4, 0, base, YR);
    const bayC = (i) => U(0.5 + 2.65 * (i + 0.5)), pilU = (j) => [U(2.65 * j), U(2.65 * j + 1.0)];
    const gapS = [bayC(5), bayC(7)], gapW = 1.3;
    const plinthSegs = []; { let u = 0; for (const g of gapS) { plinthSegs.push([u, g - gapW]); u = g + gapW; } plinthSegs.push([u, len]); }
    for (const [a, c] of plinthSegs) { M.box(stone, F, a, c, 0, 0.1, base, Y(1.0)); M.box(stone, F, a - 0.03, c + 0.03, 0, 0.16, Y(0.88), Y(1.0)); }
    for (let i = 0; i < 5; i++) { const u = bayC(i); panel(M, dark, F, u - 0.7, u + 0.7, 0.11, Y(0.3), Y(0.85)); glBars(M, KEYS.iron('#2a2a2a'), P3(F, u, 0.12, Y(0.3)), F.u, F.v, 1.4, 0.55, 9, 0, 0.0, 0.03); }
    for (const y of [1.3, 5.5]) M.box(dbrick, F, 0, len, 0, 0.03, Y(y), Y(y + 0.18));
    M.box(stone, F, -0.05, len + 0.05, 0, 0.15, Y(6.1), Y(6.5));
    // sun-hood (bays 1-5): maroon corrugated slope on iron brackets
    { const h0 = U(0.3), h1 = U(13.6), nq = [F.v[0] * 0.55, 0.85, F.v[1] * 0.55];
      M.quad(hood, P3(F, h0, 0, Y(4.5)), P3(F, h1, 0, Y(4.5)), P3(F, h1, 1.5, Y(3.2)), P3(F, h0, 1.5, Y(3.2)), nq);
      for (let u = h0 + 0.2; u < h1 - 0.1; u += 0.5) M.quad(hood, P3(F, u, 0.0, Y(4.55)), P3(F, u + 0.12, 0.0, Y(4.55)), P3(F, u + 0.12, 1.5, Y(3.25)), P3(F, u, 1.5, Y(3.25)), nq);
      M.quad(hood, P3(F, h0, 1.5, Y(3.2)), P3(F, h1, 1.5, Y(3.2)), P3(F, h1, 1.5, Y(3.05)), P3(F, h0, 1.5, Y(3.05)), nOf(F));
      M.quad(dark, P3(F, h0, 0, Y(4.5)), P3(F, h1, 0, Y(4.5)), P3(F, h1, 1.5, Y(3.2)), P3(F, h0, 1.5, Y(3.2)), [0, -1, 0]);
      for (const sd of [h0, h1]) { M.tri(hood, P3(F, sd, 0, Y(4.5)), P3(F, sd, 1.5, Y(3.2)), P3(F, sd, 0, Y(3.2)), [F.u[0] * (sd === h0 ? -1 : 1), 0, F.u[1] * (sd === h0 ? -1 : 1)]); }
      for (let i = 0; i <= 5; i++) { const u = U(0.5 + 2.65 * i) + 0.5, kb = KEYS.iron('#1c1c1c'); for (const s of [-1, 1]) M.tri(kb, P3(F, u + s * 0.03, 0.02, Y(3.2)), P3(F, u + s * 0.03, 1.4, Y(3.2)), P3(F, u + s * 0.03, 0.02, Y(4.45)), [F.u[0] * s, 0, F.u[1] * s]); }
      for (let i = 0; i < 5; i++) win(M, F, bayC(i), 0.03, Y(1.5), 1.4, 2.4, 'round', gl, frameK, 0.06); }
    // arch band helper (cut-stone voussoirs)
    const archBand = (uCtr, ys, r, th, v, key) => {
      let prev = null;
      for (let i = 0; i <= 8; i++) { const a = Math.PI * i / 8, p = [[uCtr + Math.cos(a) * r, ys + Math.sin(a) * r], [uCtr + Math.cos(a) * (r + th), ys + Math.sin(a) * (r + th)]]; if (prev) M.quad(key, P3(F, prev[0][0], v, Y(prev[0][1])), P3(F, p[0][0], v, Y(p[0][1])), P3(F, p[1][0], v, Y(p[1][1])), P3(F, prev[1][0], v, Y(prev[1][1])), nOf(F)); prev = p; }
    };
    // carriageway (bay 6) and main entry (bay 8): dark arched recess, voussoirs; entry gets a glazed door and a projecting stone hood
    for (const u of gapS) { M.arch(dark, P3(F, u, 0.02, Yd), F.u, F.v, 2.2, 4.1, 'round', 0.04); archBand(u, 3.0, 1.1, 0.3, 0.06, stone); M.box(stone, F, u - 1.4, u - 1.1, 0, 0.1, Y(1.0), Y(3.0)); M.box(stone, F, u + 1.1, u + 1.4, 0, 0.1, Y(1.0), Y(3.0)); }
    { const u = gapS[1]; M.quad(gl, P3(F, u - 0.7, 0.1, Y(0.1)), P3(F, u + 0.7, 0.1, Y(0.1)), P3(F, u + 0.7, 0.1, Y(2.2)), P3(F, u - 0.7, 0.1, Y(2.2)), nOf(F)); glBars(M, frameK, P3(F, u, 0.1, Y(0.1)), F.u, F.v, 1.4, 2.1, 1, 0, 0.03, 0.05);
      M.box(stone, F, u - 1.0, u + 1.0, 0, 0.5, Y(2.45), Y(2.7)); M.box(stone, F, u - 0.8, u + 0.8, 0, 0.45, Y(2.7), Y(2.85)); for (const s of [-0.9, 0.9]) M.box(stone, F, u + s - 0.08, u + s + 0.08, 0, 0.42, Y(2.0), Y(2.45)); }
    M.box(alarm, F, bayC(6) - 0.12, bayC(6) + 0.12, 0, 0.1, Y(2.2), Y(2.5));
    // upper storeys: windows with sills and hood moulds; top storey round-headed under stone voussoirs
    for (let i = 0; i < 8; i++) {
      const u = bayC(i);
      for (const s of [6.6, 10.2]) {
        win(M, F, u, 0.04, Y(s + 0.1), 1.4, 2.4, 'flat', gl, frameK, 0.06); glBars(M, frameK, P3(F, u, 0.04, Y(s + 0.1)), F.u, F.v, 1.4, 2.4, 1, 1, 0.075, 0.05, 2.4);
        M.box(stone, F, u - 0.9, u + 0.9, 0, 0.2, Y(s - 0.02), Y(s + 0.12)); M.box(dstone, F, u - 0.95, u + 0.95, 0, 0.14, Y(s + 2.55), Y(s + 2.9));
      }
      win(M, F, u, 0.04, Y(13.9), 1.4, 2.1, 'round', gl, frameK, 0.06); glBars(M, frameK, P3(F, u, 0.04, Y(13.9)), F.u, F.v, 1.4, 2.1, 1, 1, 0.075, 0.05, 1.4);
      M.box(stone, F, u - 0.9, u + 0.9, 0, 0.2, Y(13.78), Y(13.92)); archBand(u, 15.3, 0.75, 0.45, 0.1, stone);
    }
    // giant-order pilasters (6.1 -> 16.6) with stone bases and impost caps
    for (let j = 0; j <= 8; j++) { const [a, c] = pilU(j);
      M.box(brick, F, a, c, 0, 0.2, Y(6.5), Y(16.6)); M.box(stone, F, a - 0.06, c + 0.06, 0, 0.26, Y(6.5), Y(6.95)); M.box(stone, F, a - 0.1, c + 0.1, 0, 0.32, Y(15.2), Y(15.6)); }
    // frieze: brick with buff and dark strips, stone cornice
    M.box(brick, F, 0, len, 0, 0.1, Y(16.6), Y(17.7));
    for (const y of [16.75, 17.1, 17.45]) M.box(stone, F, 0, len, 0, 0.14, Y(y), Y(y + 0.1));
    M.box(dbrick, F, 0, len, 0, 0.12, Y(16.95), Y(17.05));
    M.box(stone, F, -0.1, len + 0.1, 0, 0.3, Y(17.7), Y(17.95)); M.box(stone, F, -0.1, len + 0.1, 0, 0.5, Y(17.95), Y(18.2));
    for (let u = U(0.4); u < len - 0.3; u += 0.9) M.box(stone, F, u - 0.12, u + 0.12, 0, 0.4, Y(17.55), Y(17.7));
    // parapet: four shallow concave curves between the piers
    const pierTop = { 0: 19.6, 2: 19.0, 4: 19.4, 6: 19.0, 8: 19.6 };
    for (const j of [0, 2, 4, 6, 8]) { const [a, c] = pilU(j), top = pierTop[j];
      M.box(brick, F, a + 0.05, c - 0.05, 0.02, 0.4, YR, Y(top - 0.3)); M.box(stone, F, a - 0.08, c + 0.08, -0.05, 0.55, Y(top - 0.32), Y(top));
      if (j % 4 === 0) M.box(stone, F, a - 0.02, c + 0.02, 0.1, 0.62, Y(top - 0.6), Y(top - 0.32)); }
    for (const j of [0, 2, 4, 6]) {
      const a = pilU(j)[1] + 0.03, c = pilU(j + 2)[0] - 0.03, h0 = pierTop[j] - 0.3, h1 = pierTop[j + 2] - 0.3, lo = 18.5, n = 12;
      const hh = (s) => lo + (h0 + (h1 - h0) * s - lo) * Math.pow(Math.abs(2 * s - 1), 2);
      for (let q = 0; q < n; q++) {
        const s0 = q / n, s1 = (q + 1) / n, u0 = a + (c - a) * s0, u1 = a + (c - a) * s1, y0 = hh(s0), y1 = hh(s1), sl = (y1 - y0) / (u1 - u0);
        M.quad(brick, P3(F, u0, 0.4, YR), P3(F, u1, 0.4, YR), P3(F, u1, 0.4, Y(y1)), P3(F, u0, 0.4, Y(y0)), nOf(F));
        M.quad(brick, P3(F, u0, 0.02, YR), P3(F, u1, 0.02, YR), P3(F, u1, 0.02, Y(y1)), P3(F, u0, 0.02, Y(y0)), [-F.v[0], 0, -F.v[1]]);
        M.quad(dstone, P3(F, u0, 0.0, Y(y0)), P3(F, u1, 0.0, Y(y1)), P3(F, u1, 0.45, Y(y1 + 0.07)), P3(F, u0, 0.45, Y(y0 + 0.07)), [-sl * F.u[0], 1, -sl * F.u[1]]);
      }
    }
    // rear tank stand (inferred): two posts, a lintel and a cross brace on the roof, centred at u 11.1 near the rear wall
    { const cu = U(11.1), v0 = -39.6, ki = KEYS.matte('#4a4640');
      for (const s of [-2.5, 2.5]) M.box(ki, F, cu + s - 0.2, cu + s + 0.2, v0 - 0.2, v0 + 0.2, YR, Y(18.2 + 4.5));
      M.box(ki, F, cu - 2.9, cu + 2.9, v0 - 0.25, v0 + 0.25, Y(22.4), Y(22.9)); M.box(ki, F, cu - 2.3, cu + 2.3, v0 - 0.12, v0 + 0.12, Y(20.2), Y(20.45)); }
  }
  return { key: 'catholic_centre', name: 'Catholic Centre (149 Edward St)', ids, M };
}

// ---- Port Office Hotel (Cowlishaw 1876, QHR 600098; 40 Edward St at Margaret St). [S] Wikipedia/QHR + Commons Port_Office_Hotel_Edward_St_and_Margaret_St P1410737 / P1410741: two-storey scribed render
// with quoin piers between bays, a continuous cantilevered awning (blue-grey top, navy fascia, pale scalloped valance, slim black posts) on both street fronts and the chamfered corner, an enclosed
// black-framed upper verandah (pale panels over a louvre band), low hipped iron roof, no chimneys (1955). The ring is not straight on Edward St (a set-back 6 m bay, a 1.6 m jog, then the long front), so
// every street front is its own planar wall on its own frame and none of those ring edges is wallRing'd; the ring is used only for the party / rear walls. The "store" that fills the L is not an OSM
// feature: it is rebuilt here on the Margaret frontage (u 18.5..23.8). Sign panel left blank. Heights [I] from the photo +-0.3 m.
function portOfficeHotel(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const render = KEYS.render('#85774f'), quoin = KEYS.render('#8f805c'), scribe = KEYS.render('#7e7050'), plinthK = KEYS.matte('#1c1812'), roofK = KEYS.roofM('#3c4a58'), awnTop = KEYS.roofM('#4a5560');
  const fascia = KEYS.matte('#141a22'), valK = KEYS.matte('#6c695d'), frameK = KEYS.matte('#0a0d10'), louvre = KEYS.matte('#0e1114'), slatK = KEYS.matte('#07090b'), backK = KEYS.render('#52482f'), ceilK = KEYS.matte('#221e18'), floorK = KEYS.matte('#26231f'), lead = KEYS.matte('#0a0d10'), surK = KEYS.render('#6e6244'), soff = KEYS.matte('#4a4f55'), party = KEYS.render('#8a8068');
  const pnlK = KEYS.matte('#4d5153'), glB = 'glass_window|' + snap('#14262f'), glBig = 'glass_dark|' + snap('#0e1c26'), door = KEYS.matte('#241c18'), sign = KEYS.matte('#101214');
  for (const b of byId.get(125140110) || []) {
    ids.add(b.id);
    const R = b.ring; if (R.length !== 9) continue;
    const fr = (a, c) => { const l = Math.hypot(c[0] - a[0], c[1] - a[1]); return { F: frame(a, [(c[0] - a[0]) / l, (c[1] - a[1]) / l]), len: l }; };
    const E2 = fr(R[2], R[3]), E = fr(R[4], R[5]), C = fr(R[5], R[6]), Mg = fr(R[6], R[7]), sg = Math.sign(area2(R));
    let gmax = -1e9; for (const f of [E2, E, C, Mg]) for (let u = 0; u <= f.len; u += 1.5) { const q = f.F.w(u, 0); gmax = Math.max(gmax, G(q[0], q[1])); }
    const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...R.map((p) => G(p[0], p[1]))) - 0.6, Y0 = Y(-0.3);
    // party / rear / notch walls (the street fronts are the planar walls below)
    for (const [i, h] of [[0, 9.0], [1, 9.0], [7, 6.6], [8, 6.0]]) {
      const a = R[i], c = R[(i + 1) % 9], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz);
      M.quad(party, [a[0], base, a[1]], [c[0], base, c[1]], [c[0], Y(h), c[1]], [a[0], Y(h), a[1]], [sg * dz / l, 0, -sg * dx / l]);
    }
    // street walls to the eave, the E2 -> E jog, plinths, scribed courses
    for (const f of [E2, E, C, Mg]) {
      const F = f.F, rd = f === C ? 1.5 : 2.0; M.box(render, F, 0, f.len, -0.4, 0, Y(3.8), Y(6.6));
      // arcade: shaded back wall and floor 2 m behind the pier line (visual only; the colliders stay on the ring)
      M.box(backK, F, 0, f.len, -rd - 0.15, -rd, base, Y(3.45)); M.box(floorK, F, 0, f.len, -rd, 0, base, Y(0.02));
      M.quad(ceilK, P3(F, 0, -rd, Y(3.44)), P3(F, f.len, -rd, Y(3.44)), P3(F, f.len, 0, Y(3.44)), P3(F, 0, 0, Y(3.44)), [0, -1, 0]);
    }
    { const a = R[3], c = R[4], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz); M.quad(render, [a[0], base, a[1]], [c[0], base, c[1]], [c[0], Y(6.6), c[1]], [a[0], Y(6.6), a[1]], [-dz / l, 0, dx / l]); }
    // bays: quoin piers, windows / doors, upper verandah (pale panels over louvres), per front
    const bays = (f, nb, doorBay, wd, rd = 2.0) => {
      const F = f.F, bw = f.len / nb, ow = bw - 0.56, hw = ow / 2, rise = 0.3, R = (hw * hw + rise * rise) / (2 * rise), ys = Y(3.15), yt = ys + rise;
      for (let i = 0; i <= nb; i++) { const u = i * bw, u0 = Math.max(0, u - 0.28), u1 = Math.min(f.len, u + 0.28); M.box(quoin, F, u0, u1, -rd, 0.06, base, Y(3.8)); M.box(plinthK, F, u0, u1, 0.06, 0.1, Y0, Y(0.5)); }
      M.box(quoin, F, 0, f.len, -rd, 0.06, Y(3.45), Y(3.8), { bottom: true });
      for (let i = 0; i < nb; i++) {
        const uc = (i + 0.5) * bw, ww = Math.max(1.0, Math.min(bw - 1.3, 2.1));
        // scalloped head: a shallow segmental arc, spandrels to the lintel line
        const at = (k) => { const x = -hw + ow * k / 8; return [uc + x, ys + Math.sqrt(Math.max(0, R * R - x * x)) - (R - rise)]; };
        for (let k = 0; k < 8; k++) { const [a, ya] = at(k), [c, yc] = at(k + 1); M.quad(quoin, P3(F, a, 0.07, ya), P3(F, c, 0.07, yc), P3(F, c, 0.07, yt), P3(F, a, 0.07, yt), nOf(F)); }
        if (i === doorBay) {
          M.arch(door, P3(F, uc, -rd + 0.04, Y(0.02)), F.u, F.v, 1.5, 2.8, 'round', 0);
          M.arch(KEYS.dark, P3(F, uc, -rd + 0.04, Y(0.12)), F.u, F.v, 1.1, 2.4, 'round', 0.03);
          glBars(M, lead, P3(F, uc, -rd + 0.04, Y(0.12)), F.u, F.v, 1.1, 2.4, 2, 3, 0.07, 0.05, 1.6);
        } else {
          win(M, F, uc, -rd, Y(0.9), ww, 2.0, 'round', KEYS.dark, surK, 0.04);
          glBars(M, lead, P3(F, uc, -rd, Y(0.9)), F.u, F.v, ww, 2.0, 3, 2, 0.09, 0.05, 1.4);
        }
      }
      M.box(frameK, F, 0, f.len, 0, 0.3, Y(3.8), Y(6.6));
      for (let i = 0; i <= nb; i++) { const u = i * bw; M.box(frameK, F, Math.max(0, u - 0.07), Math.min(f.len, u + 0.07), 0.3, 0.36, Y(3.8), Y(6.6)); }
      M.box(frameK, F, 0, f.len, 0.3, 0.36, Y(4.9), Y(5.25)); M.box(frameK, F, 0, f.len, 0, 0.4, Y(6.4), Y(6.62));
      for (let i = 0; i < nb; i++) {
        const pw = (bw - 0.5) / 3;
        for (let j = 0; j < 3; j++) { const u0 = i * bw + 0.11 + j * (pw + 0.14); panel(M, pnlK, F, u0, u0 + pw, 0.32, Y(4.1), Y(4.9)); }
      }
      panel(M, louvre, F, 0, f.len, 0.31, Y(5.25), Y(6.4));
      for (let k = 0; k < 7; k++) { const y = Y(5.30 + 0.17 * k); M.quad(slatK, P3(F, 0, 0.4, y), P3(F, f.len, 0.4, y), P3(F, f.len, 0.31, y + 0.12), P3(F, 0, 0.31, y + 0.12), [F.v[0] * 0.5, 0.8, F.v[1] * 0.5]); }
    };
    bays(E2, 2, -1, 1.1); bays(E, 4, 2, 1.3); bays(Mg, 6, 1, 1.1);
    // chamfer: 1.5 m deep recess with a dark door, blank sign panel and one dark glass pane above
    { const F = C.F, uc = C.len / 2, rd = 1.5;
      for (const u of [0, C.len]) { M.box(quoin, F, Math.max(0, u - 0.28), Math.min(C.len, u + 0.28), -rd, 0.06, base, Y(3.8)); M.box(plinthK, F, Math.max(0, u - 0.28), Math.min(C.len, u + 0.28), 0.06, 0.1, Y0, Y(0.5)); }
      M.box(quoin, F, 0, C.len, -rd, 0.06, Y(3.45), Y(3.8), { bottom: true });
      { const hw = C.len / 2 - 0.28, rise = 0.3, R = (hw * hw + rise * rise) / (2 * rise), ys = Y(3.15), yt = ys + rise;
        const at = (k) => { const x = -hw + 2 * hw * k / 8; return [uc + x, ys + Math.sqrt(Math.max(0, R * R - x * x)) - (R - rise)]; };
        for (let k = 0; k < 8; k++) { const [a, ya] = at(k), [c, yc] = at(k + 1); M.quad(quoin, P3(F, a, 0.07, ya), P3(F, c, 0.07, yc), P3(F, c, 0.07, yt), P3(F, a, 0.07, yt), nOf(F)); } }
      M.arch(door, P3(F, uc, -rd + 0.04, Y(0.02)), F.u, F.v, 1.5, 2.8, 'round', 0);
      M.arch(KEYS.dark, P3(F, uc, -rd + 0.04, Y(0.12)), F.u, F.v, 1.1, 2.4, 'round', 0.03);
      glBars(M, lead, P3(F, uc, -rd + 0.04, Y(0.12)), F.u, F.v, 1.1, 2.4, 2, 3, 0.07, 0.05, 1.6);
      M.box(frameK, F, 0, C.len, 0, 0.3, Y(3.8), Y(6.6));
      panel(M, sign, F, uc - 1.5, uc + 1.5, 0.32, Y(3.9), Y(4.7));
      panel(M, glBig, F, uc - 1.1, uc + 1.1, 0.32, Y(4.9), Y(6.3));
      M.box(frameK, F, uc - 1.5, uc + 1.5, 0.3, 0.36, Y(6.4), Y(6.55)); M.box(frameK, F, uc - 1.5, uc + 1.5, 0.3, 0.36, Y(4.7), Y(4.9)); }
    // awning: one mitred slab round Edward, the chamfer and Margaret (outer edge d from each front)
    { const d = 1.7, ln = (f, dd) => ({ p: f.F.w(0, dd), t: f.F.u });
      const ix = (A, B) => { const dx = B.p[0] - A.p[0], dz = B.p[1] - A.p[1], det = -A.t[0] * B.t[1] + B.t[0] * A.t[1], a = (-dx * B.t[1] + B.t[0] * dz) / det; return [A.p[0] + A.t[0] * a, A.p[1] + A.t[1] * a]; };
      const lE = ln(E, d), lC = ln(C, d), lM = ln(Mg, d), EC = ix(lE, lC), CM = ix(lC, lM), us = E.F.l(R[2][0], R[2][1])[0], st = E.F.w(us, d), en = Mg.F.w(Mg.len, d);
      const poly = [R[7], R[6], R[5], R[4], R[3], R[2], st, EC, CM, en];
      M.cap(awnTop, poly, Y(3.62), true); M.cap(soff, poly, Y(3.47), false);
      const chain = [st, EC, CM, en];
      for (let i = 0; i + 1 < chain.length; i++) {
        const a = chain[i], c = chain[i + 1], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz), t = [dx / l, dz / l], n = [-t[1], t[0]], nv = [n[0], 0, n[1]];
        const A = (p, y, k = 0) => [p[0] - n[0] * k, y, p[1] - n[1] * k];
        M.quad(fascia, A(a, Y(3.47)), A(c, Y(3.47)), A(c, Y(3.92)), A(a, Y(3.92)), nv);
        M.quad(fascia, A(a, Y(3.92)), A(c, Y(3.92)), A(c, Y(3.92), 0.12), A(a, Y(3.92), 0.12), [0, 1, 0]);
        M.quad(fascia, A(a, Y(3.47), 0.12), A(c, Y(3.47), 0.12), A(c, Y(3.92), 0.12), A(a, Y(3.92), 0.12), [-nv[0], 0, -nv[2]]);
        M.quad(valK, A(a, Y(3.25), 0.02), A(c, Y(3.25), 0.02), A(c, Y(3.47), 0.02), A(a, Y(3.47), 0.02), nv);
        const ns = Math.max(1, Math.round(l / 0.9)), w = l / ns;
        for (let k = 0; k < ns; k++) {
          const cc = [a[0] + t[0] * w * (k + 0.5), a[1] + t[1] * w * (k + 0.5)], pts = [A(cc, Y(3.25), 0.02)];
          for (let j = 0; j <= 5; j++) { const an = Math.PI * j / 5; pts.push(A([cc[0] + t[0] * Math.cos(an) * w / 2, cc[1] + t[1] * Math.cos(an) * w / 2], Y(3.25 - Math.sin(an) * 0.28), 0.02)); }
          M.fan(valK, pts, nv);
        }
      }
      // posts, one per bay
      const post = (F, u, v) => M.box(frameK, F, u - 0.06, u + 0.06, v - 0.06, v + 0.06, Y0, Y(3.47));
      const pu = [us, us + 3.0]; for (let i = 0; i <= 4; i++) pu.push(i * E.len / 4); for (const u of pu) post(E.F, u, d - 0.1);
      for (let i = 1; i <= 6; i++) post(Mg.F, i * Mg.len / 6, d - 0.1);
      post(E.F, E.F.l(EC[0], EC[1])[0], d - 0.1); post(Mg.F, Mg.F.l(CM[0], CM[1])[0], d - 0.1);
      // awning end faces at the party wall and at the store
      for (const [p, q] of [[R[2], st], [R[7], en]]) M.quad(fascia, [p[0], Y(3.47), p[1]], [q[0], Y(3.47), q[1]], [q[0], Y(3.62), q[1]], [p[0], Y(3.62), p[1]], [p[1] - q[1], 0, q[0] - p[0]]);
    }
    // roof: low hip, front-right corner cut by the chamfer plane; rear wing along Smellie's wall
    { const ov = 0.4, off = (f, dd) => ({ p: f.F.w(0, dd), t: f.F.u });
      const ix = (A, B) => { const dx = B.p[0] - A.p[0], dz = B.p[1] - A.p[1], det = -A.t[0] * B.t[1] + B.t[0] * A.t[1], a = (-dx * B.t[1] + B.t[0] * dz) / det; return [A.p[0] + A.t[0] * a, A.p[1] + A.t[1] * a]; };
      const lE = off(E, ov), lC = off(C, ov), lM = off(Mg, ov), rear = { p: E.F.w(0, -21.7), t: E.F.u };
      const w2 = (q, y) => [q[0], y, q[1]], ye = Y(6.52), yr = Y(9.2);
      const V0 = E.F.w(-5.6, ov), V1 = ix(lE, lC), V2 = ix(lC, lM), V3 = ix(lM, rear), V4 = E.F.w(-5.6, -21.7), ra = E.F.w(5.45, -10.65), rb = E.F.w(8.0, -10.65);
      const up = [0, 1, 0], RA = w2(ra, yr), RB = w2(rb, yr);
      M.quad(roofK, w2(V0, ye), w2(V1, ye), RB, RA, up); M.tri(roofK, w2(V1, ye), w2(V2, ye), RB, up); M.tri(roofK, w2(V2, ye), w2(V3, ye), RB, up);
      M.quad(roofK, w2(V3, ye), w2(V4, ye), RA, RB, up); M.tri(roofK, w2(V4, ye), w2(V0, ye), RA, up);
      M.cap(soff, [V0, V1, V2, V3, V4], ye - 0.1, false);
      hipSolid(M, roofK, soff, E.F, -5.6, 13.9, -26.6, -21.0, Y(6.0), Y(7.4), 0.3);
    }
    // the store that fills the L: a low front on Margaret St (u 18.5..23.8) with a small hip and a dark shop window
    { const F = Mg.F, u0 = Mg.len, u1 = 23.8;
      M.box(render, F, u0, u1, -0.4, 0, base, Y(5.0)); M.box(plinthK, F, u0, u1, 0, 0.08, Y0, Y(0.5));
      for (const u of [u0, u1]) M.box(quoin, F, u - 0.25, u + 0.25, 0, 0.06, Y(0.5), Y(5.0));
      for (const u of [u0 + 1.4, u0 + 3.9]) win(M, F, u, 0.04, Y(1.0), 1.2, 2.0, 'flat', glB, quoin, 0.06);
      M.box(frameK, F, u0, u1, 0, 0.12, Y(3.9), Y(5.0));
      M.quad(render, P3(F, u1, -1.17, Y0), P3(F, u1, 0, Y0), P3(F, u1, 0, Y(5.0)), P3(F, u1, -1.17, Y(5.0)), [F.u[0], 0, F.u[1]]);
      hipSolid(M, roofK, soff, F, u0, u1, -5.0, 0, Y(5.0), Y(6.4), 0.2);
    }
  }
  return { key: 'port_office_hotel', name: 'Port Office Hotel (40 Edward St)', ids, M };
}

// ---- Exchange (Stock Exchange) Hotel, 131 Edward St at Charlotte St (Brisbane Heritage Register 2056; facade lettering reads 1863, not a confirmed build date). [S] Commons
// "Stock Exchange Hotel, Edward Street during the COVID-19 pandemic" (one view of both fronts): two-storey painted render, grey-taupe upper walls over a dusty mauve ground floor on a dark dado, a dark cantilever
// awning with a pale soffit round both fronts and the corner, a chamfered corner (arched door, narrow upper window, raised pier with a blank panel), a cream parapet band over a moulded cornice, round-headed
// ground windows near the corner, large dark shopfront panes and recessed doors further along, narrow upper sashes. Sign band and banners left blank. Ring (22 x 40.4 m rectangle): A-B Edward front, B-C Charlotte
// front, E-A the party wall with the Catholic Centre (it builds that flank), C-D-E rear. Every street front is its own planar wall on its own frame (none is wallRing'd); the chamfer is visual only (collision stays on the
// ring). Heights [I] from the photo +-0.4 m, colours pre-darkened ~20%.
function exchangeHotel(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const rUp = KEYS.render('#70686a'), rGr = KEYS.render('#6a5c5a'), dado = KEYS.matte('#14161f'), cream = KEYS.render('#a89c8e'), pier = KEYS.render('#6c6466');
  const fasc = KEYS.matte('#3c3a3a'), soff = KEYS.matte('#6a665c'), awnTop = KEYS.roofM('#3a3a3a'), frameK = KEYS.matte('#1a1d22'), gl = 'glass_window|' + snap('#2a3640');
  const dark = KEYS.matte('#1a1612'), paintA = KEYS.render('#b8b2a4'), paintB = KEYS.render('#a8a090'), roofK = KEYS.roofM('#4a4a48'), sign = KEYS.matte('#7a6f66'), tie = KEYS.matte('#c8c4bc'), garden = KEYS.matte('#3e4e32'), screenK = KEYS.timber('#5a4630');
  for (const b of byId.get(108292994) || []) {
    ids.add(b.id);
    const R = b.ring; if (R.length !== 5) continue;
    const A = R[0], B = R[1], C = R[2], D = R[3], E = R[4], un = (a, c) => { const l = Math.hypot(c[0] - a[0], c[1] - a[1]); return [(c[0] - a[0]) / l, (c[1] - a[1]) / l]; };
    const lenE = Math.hypot(B[0] - A[0], B[1] - A[1]), lenC = Math.hypot(C[0] - B[0], C[1] - B[1]);
    const FE = frame(A, un(A, B)), FC = frame(B, un(B, C)), cut = 1.41;
    const P1 = FE.w(lenE - cut, 0), P2 = FC.w(cut, 0), FH = frame(P1, un(P1, P2)), lenH = Math.hypot(P2[0] - P1[0], P2[1] - P1[1]), uE = lenE - cut;
    let gmax = -1e9; for (const [F, l] of [[FE, lenE], [FC, lenC]]) for (let u = 0; u <= l; u += 1.5) { const q = F.w(u, 0); gmax = Math.max(gmax, G(q[0], q[1])); }
    const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...R.map((p) => G(p[0], p[1]))) - 0.6, sg = Math.sign(area2(R));
    // rear walls (the party wall E-A is built by the Catholic Centre)
    for (const [a, c] of [[C, D], [D, E]]) { const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.05) continue;
      M.quad(paintA, [a[0], base, a[1]], [c[0], base, c[1]], [c[0], Y(9.35), c[1]], [a[0], Y(9.35), a[1]], [sg * dz / l, 0, -sg * dx / l]); }
    const foot = [A, P1, P2, C, D, E]; M.cap(roofK, foot, Y(8.8), true); twoSided(M, roofK);
    // one planar front: walls, dado, cornice, parapet band, end piers
    const front = (F, u0, u1, endPier) => {
      M.box(rGr, F, u0, u1, -0.4, 0, base, Y(3.4)); M.box(rUp, F, u0, u1, -0.4, 0, Y(3.4), Y(8.2));
      M.box(dado, F, u0, u1, 0, 0.06, Y(-0.4), Y(0.85));
      M.box(cream, F, u0, u1, 0, 0.2, Y(8.2), Y(8.3)); M.box(cream, F, u0, u1, 0, 0.35, Y(8.3), Y(8.45));
      M.box(cream, F, u0, u1, -0.4, 0.12, Y(8.45), Y(9.35));
      for (const [s, e] of endPier) M.box(cream, F, s, e, 0, 0.2, Y(8.45), Y(9.5));
    };
    front(FE, 0, uE, [[0, 0.4]]); front(FC, cut, lenC, [[lenC - 0.4, lenC]]); front(FH, 0, lenH, []);
    // blank sign-band panels (left blank)
    panel(M, sign, FE, 0.8, uE - 0.6, 0.13, Y(8.7), Y(9.15)); panel(M, sign, FC, cut + 0.6, lenC - 0.8, 0.13, Y(8.7), Y(9.15));
    // chamfer: arched dark door, narrow upper window, raised pier with a blank panel
    { const uc = lenH / 2;
      M.arch(dark, P3(FH, uc, 0.02, Yd), FH.u, FH.v, 1.2, 2.6, 'round', 0.04); M.box(frameK, FH, uc - 0.7, uc + 0.7, 0, 0.08, Y(2.6), Y(2.75));
      win(M, FH, uc, 0.04, Y(5.0), 0.8, 1.65, 'flat', gl, frameK, 0.06); glBars(M, frameK, P3(FH, uc, 0.1, Y(5.0)), FH.u, FH.v, 0.8, 1.65, 1, 1, 0.0, 0.04);
      M.box(pier, FH, uc - 1.1, uc + 1.1, 0, 0.15, Y(6.9), Y(9.7)); M.box(cream, FH, uc - 1.2, uc + 1.2, 0, 0.2, Y(9.7), Y(9.82));
      panel(M, cream, FH, uc - 0.75, uc + 0.75, 0.16, Y(7.4), Y(8.9)); }
    // upper sashes
    const upper = (F, u, d = 0.03) => { win(M, F, u, d, Y(5.0), 0.95, 1.6, 'flat', gl, frameK, 0.06); glBars(M, frameK, P3(F, u, d + 0.07, Y(5.0)), F.u, F.v, 0.95, 1.6, 1, 1, 0.0, 0.04); M.box(cream, F, u - 0.65, u + 0.65, 0, 0.1, Y(4.9), Y(5.0)); };
    for (let i = 0; i < 7; i++) upper(FE, 1.5 + 2.92 * i);
    for (let i = 0; i < 12; i++) upper(FC, 2.4 + 3.2 * i);
    // ground floor
    const rnd = (F, u, w = 1.2, h = 2.3) => { win(M, F, u, 0.03, Y(0.95), w, h, 'round', gl, frameK, 0.06); glBars(M, frameK, P3(F, u, 0.1, Y(0.95)), F.u, F.v, w, h, 1, 2, 0.0, 0.04, h - w / 2); };
    const rect = (F, u, w, h, sill) => { win(M, F, u, 0.03, Y(sill), w, h, 'flat', gl, frameK, 0.06); glBars(M, frameK, P3(F, u, 0.1, Y(sill)), F.u, F.v, w, h, 1, 1, 0.0, 0.04); };
    const pane = (F, u, w) => { panel(M, gl, F, u - w / 2, u + w / 2, 0.04, Y(0.5), Y(2.8)); for (const s of [-1, 1]) M.box(frameK, F, u + s * w / 2 - 0.07, u + s * w / 2 + 0.07, 0, 0.09, Y(0.4), Y(2.9)); M.box(frameK, F, u - w / 2, u + w / 2, 0, 0.09, Y(2.8), Y(2.92)); M.box(frameK, F, u - w / 2, u + w / 2, 0, 0.09, Y(0.4), Y(0.5)); glBars(M, frameK, P3(F, u, 0.1, Y(0.5)), F.u, F.v, w, 2.3, 1, 1, 0.0, 0.04); };
    const recess = (F, u, w, h, arched) => { if (arched) M.arch(dark, P3(F, u, 0.03, Yd), F.u, F.v, w, h, 'round', 0.04); else panel(M, dark, F, u - w / 2, u + w / 2, 0.04, Y(0.05), Y(h)); M.box(frameK, F, u - w / 2 - 0.12, u - w / 2, 0, 0.08, Y(0.0), Y(h)); M.box(frameK, F, u + w / 2, u + w / 2 + 0.12, 0, 0.08, Y(0.0), Y(h)); };
    rnd(FE, 18.4); rnd(FE, 15.6); pane(FE, 9.5, 2.4); recess(FE, 5.5, 1.1, 2.5, false); rect(FE, 2.0, 1.2, 2.0, 0.95);
    rnd(FC, 3.2); rnd(FC, 6.2); rect(FC, 10.4, 1.2, 2.0, 0.95); recess(FC, 14.5, 1.3, 2.6, true);
    panel(M, sign, FC, 16.6, 19.4, 0.04, Y(1.3), Y(2.6)); for (const u of [22, 27, 32]) pane(FC, u, 1.9); recess(FC, 37.5, 1.1, 2.5, false);
    // awning: one slab round Edward, the corner arc (r 2.4 about B) and Charlotte; dark fascia, pale soffit
    { const d = 2.4, st = FE.w(0.02, d), en = FC.w(lenC, d), a0 = Math.atan2(FE.v[1], FE.v[0]); let da = Math.atan2(FC.v[1], FC.v[0]) - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
      const arc = []; for (let j = 0; j <= 6; j++) { const an = a0 + da * j / 6; arc.push([B[0] + Math.cos(an) * d, B[1] + Math.sin(an) * d]); }
      const chain = [st, ...arc, en], a0w = FE.w(0.02, 0);
      for (const [k, h, ny] of [[awnTop, 4.0, 1], [soff, 3.4, -1]]) {
        const w = (q) => [q[0], Y(h), q[1]], up = [0, ny, 0];
        M.quad(k, w(a0w), w(st), w(arc[0]), w(B), up); for (let j = 0; j < 6; j++) M.tri(k, w(B), w(arc[j]), w(arc[j + 1]), up); M.quad(k, w(B), w(arc[6]), w(en), w(C), up);
        twoSided(M, k);
      }
      for (let i = 0; i + 1 < chain.length; i++) {
        const a = chain[i], c = chain[i + 1], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz), n = [-dz / l, dx / l];
        M.quad(fasc, [a[0], Y(3.4), a[1]], [c[0], Y(3.4), c[1]], [c[0], Y(4.0), c[1]], [a[0], Y(4.0), a[1]], [n[0], 0, n[1]]);
      }
      M.quad(fasc, [A[0], Y(3.4), A[1]], [st[0], Y(3.4), st[1]], [st[0], Y(4.0), st[1]], [A[0], Y(4.0), A[1]], [-FE.u[0], 0, -FE.u[1]]);
      M.quad(fasc, [en[0], Y(3.4), en[1]], [C[0], Y(3.4), C[1]], [C[0], Y(4.0), C[1]], [en[0], Y(4.0), en[1]], [FC.u[0], 0, FC.u[1]]);
      // thin tie-rods up to the wall
      for (const [F, us] of [[FE, [3, 9, 15]], [FC, [8, 16, 24, 32]]]) for (const u of us) { M.box(tie, F, u - 0.02, u + 0.02, 0.1, d - 0.3, Y(4.0), Y(4.04)); M.box(tie, F, u - 0.02, u + 0.02, 0.0, 0.06, Y(4.0), Y(5.0)); }
    }
    // roof: a little rooftop garden and timber screens at the rear
    M.box(garden, FE, 7, 19, -39.5, -33, Y(8.8), Y(9.1)); M.box(screenK, FE, 4, 6.5, -40, -39.8, Y(8.8), Y(10.3)); M.box(screenK, FE, 7, 9.5, -40, -39.8, Y(8.8), Y(10.3));
  }
  return { key: 'exchange_hotel', name: 'Exchange (Stock Exchange) Hotel (131 Edward St)', ids, M };
}

// ---- Youngs Building, 93-103 Edward St at Mary St (QHR 600102, listed 1995). [S] Wikipedia/QHR: built 1910, repaired 1912 after a fire that took the corner section's top storey (never rebuilt), so three storeys throughout
// over a basement exposed at the Mary corner; face brick with rendered decoration. Edward St front = four equal bays, each two narrow raised sections (slightly higher parapet) round a broad recessed centre; the two centre
// bays carry a broad round arch (render voussoirs, breaking the string course) over the top level, the two outer bays 3 tall windows per upper level with small brick-arched openings over the top ones and semicircular
// raised parapets; string courses at ground-ceiling, first-floor-sill and second-floor-head levels. A brick wall curves round onto Mary St, whose front has a raised portion at the corner then broad arches above paired windows.
// [P] Commons "Youngs Building.JPG" (2015). [M] OSM ring 49748205/206/207 (brick strips) + 49748208 (render corner lot) are collinear within 5 mm: one Edward frame FE (45.25 m, 4 bays of 11.31 m) and one Mary frame FM
// (36.26 m). Heights [I] +-1.5 m above the Edward footpath: ground string 5.4-5.85, parapet 14.8, raised piers 16.2, corner pier 16.4. Name panels / shop signs are left out. Metro Arts builds the NW party wall.
function youngsBuilding(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const brick = KEYS.brick('#87493b'), brickD = KEYS.brick('#6a392e'), rearK = KEYS.brick('#5e342b'), hoodK = KEYS.brick('#6a3a30');
  const hoodD = KEYS.brick('#4c2820'), glD = KEYS.dark;
  const cream = KEYS.render('#bdb7a6'), vous = KEYS.render('#c4bead'), gl = 'glass_window|' + snap('#2c363c'), frameK = KEYS.matte('#1f1a18');
  const canK = KEYS.matte('#33353a'), canTop = KEYS.roofM('#3a3c40'), roofK = KEYS.roofM('#5a5550');
  const need = { 49748205: 5, 49748206: 4, 49748207: 4, 49748208: 5 }, rings = new Map();
  for (const id of Object.keys(need)) for (const b of byId.get(+id) || []) { ids.add(b.id); rings.set(b.id, b.ring); }
  const key = 'youngs_building', name = 'Youngs Building (93-103 Edward St)';
  if (!Object.keys(need).every((id) => rings.get(+id) && rings.get(+id).length === need[id])) return { key, name, ids, M };
  const un = (a, c) => { const l = Math.hypot(c[0] - a[0], c[1] - a[1]); return [(c[0] - a[0]) / l, (c[1] - a[1]) / l]; };
  const R5 = rings.get(49748205), R6 = rings.get(49748206), R8 = rings.get(49748208);
  const P0 = R5[0], P4 = R8[1], PM = R8[2];
  const FE = frame(P0, un(P0, P4)), lenE = Math.hypot(P4[0] - P0[0], P4[1] - P0[1]), FM = frame(P4, un(P4, PM)), lenM = Math.hypot(PM[0] - P4[0], PM[1] - P4[1]);
  let gmax = -1e9; for (const [F, l] of [[FE, lenE], [FM, lenM]]) for (let u = 0; u <= l; u += 1.5) { const q = F.w(u, 0); gmax = Math.max(gmax, G(q[0], q[1])); }
  const Yd = gmax + 0.1, Y = (h) => Yd + h, poly = [P0, P4, PM, R8[3], R8[4], R6[2], R5[2], R5[3], R5[4]];
  const base = Math.min(...poly.map((p) => G(p[0], p[1]))) - 0.6, sg = Math.sign(area2(poly));
  const rc = 1.2, eE = lenE - rc, bp = lenE / 4, nE = nOf(FE);
  // plain rear / side walls (edges 2..7; the Edward and Mary fronts are drawn below, the last edge is Metro Arts' wall) and the flat cap inside the parapets
  for (let i = 2; i <= 7; i++) { const a = poly[i], c = poly[i + 1], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.05) continue;
    M.quad(rearK, [a[0], base, a[1]], [c[0], base, c[1]], [c[0], Y(15.0), c[1]], [a[0], Y(15.0), a[1]], [sg * dz / l, 0, -sg * dx / l]); }
  M.cap(roofK, poly, Y(14.6), true);
  { const q = FE.w(15.5, -21), Ft = frame(q, FE.u); M.box(rearK, Ft, -1.2, 1.2, -1.2, 1.2, Y(14.6), Y(17.4)); M.box(roofK, Ft, -1.3, 1.3, -1.3, 1.3, Y(17.4), Y(17.6)); }   // rear brick water-tank stand [S]
  // walls: dark brick ground storey, brick above, to the parapet
  M.box(brickD, FE, 0, eE, -0.4, 0, base, Y(5.4)); M.box(brick, FE, 0, eE, -0.4, 0, Y(5.4), Y(14.8));
  M.box(brickD, FM, rc, lenM, -0.4, 0, base, Y(5.4)); M.box(brick, FM, rc, lenM, -0.4, 0, Y(5.4), Y(14.8));
  const strip = (k, F, u0, u1, pr, y0, y1, gaps = []) => { let a = u0; for (const [g0, g1] of [...gaps, [u1, u1]].sort((p, q) => p[0] - q[0])) { if (g0 - a > 0.05) M.box(k, F, a, g0, 0, pr, y0, y1); a = Math.max(a, g1); } };
  const centres = [0, 1, 2, 3].map((k) => k * bp + bp / 2);
  const gapE = [1, 2].map((k) => [centres[k] - 2.9, centres[k] + 2.9]), gapM = [7.0, 11.9, 16.8, 21.7, 26.6].map((u) => [u - 1.1, u + 1.1]);
  strip(cream, FE, 0, eE, 0.2, Y(5.4), Y(5.85)); strip(cream, FE, 0, eE, 0.2, Y(6.6), Y(6.8)); strip(cream, FE, 0, eE, 0.2, Y(13.55), Y(13.8), gapE);
  strip(cream, FM, rc, lenM, 0.2, Y(5.4), Y(5.85)); strip(cream, FM, rc, lenM, 0.2, Y(6.6), Y(6.8)); strip(cream, FM, rc, lenM, 0.2, Y(14.12), Y(14.36));   // [L130] one continuous cream band above the arch heads (was broken into dashes by the arch gaps)
  M.box(cream, FE, 0, eE, -0.45, 0.1, Y(14.8), Y(15.0)); M.box(cream, FM, rc, lenM, -0.45, 0.24, Y(14.8), Y(15.05));
  // plinth
  M.box(brickD, FE, 0, eE, 0, 0.06, Y(-0.4), Y(0.5)); M.box(brickD, FM, rc, lenM, 0, 0.06, Y(-0.4), Y(0.5));
  // window helper: glass (+ surround) and thin glazing bars
  const W = (F, u, d, sill, w, h, kind, sur, nv = 1, nh = 1, hr, g = gl) => { win(M, F, u, d, Y(sill), w, h, kind, g, sur, 0.06); if (nv || nh) glBars(M, frameK, P3(F, u, d + (g === glD ? 0.1 : 0.04), Y(sill)), F.u, F.v, w, h, nv, nh, 0.0, 0.04, hr ?? h); };
  // ---- Edward St: four bays, A = SE (u 33.9-45.3) .. D = NW (u 0-11.3); raised sections 2.5 m, recess 6.3 m
  for (let k = 0; k < 4; k++) {
    const ub = k * bp, uc = centres[k], outer = k === 0 || k === 3, raised = [[ub, ub + 2.5], [ub + bp - 2.5, Math.min(ub + bp, eE)]];
    raised.forEach(([a, b], ri) => {
      const corner = k === 3 && ri === 1, top = outer ? (corner ? 16.2 : 15.0) : 15.6;
      M.box(brick, FE, a, b, 0, 0.15, Y(5.85), Y(top));
      if (!outer || corner) M.box(cream, FE, a - 0.05, b + 0.05, 0, 0.22, Y(top), Y(top + 0.2));
      else { const mu = (a + b) / 2, pts = []; for (let j = 0; j <= 8; j++) { const t = Math.PI * j / 8; pts.push(P3(FE, mu + 1.25 * Math.cos(t), 0.15, Y(top) + 1.25 * Math.sin(t))); } M.fan(brick, pts, nE);
        M.box(cream, FE, a - 0.05, b + 0.05, 0, 0.22, Y(top - 0.12), Y(top)); }
      const mu = (a + b) / 2, w = corner ? 0.7 : 0.8;
      W(FE, mu, 0.15, 6.9, w, 2.5, 'flat', cream); W(FE, mu, 0.15, 11.1, w, 2.4, 'flat', cream);
    });
    if (outer) {
      for (const du of [-1.9, 0, 1.9]) { W(FE, uc + du, 0.0, 6.9, 1.1, 2.5, 'flat', cream); W(FE, uc + du, 0.0, 11.1, 1.1, 2.4, 'flat', cream);
        M.arch(brickD, P3(FE, uc + du, 0.02, Y(13.95)), FE.u, FE.v, 0.6, 0.6, 'round', 0.05, 3); }
    } else {
      // first level: one wide window of three lights; top level: a broad round arch (render ring, alternating voussoirs) over two round-headed lights
      M.box(cream, FE, uc - 1.7, uc + 1.7, 0, 0.08, Y(6.8), Y(9.6));
      for (const du of [-1.0, 0, 1.0]) W(FE, uc + du, 0.1, 6.95, 0.85, 2.5, 'flat', null, 1, 1);
      M.arch(cream, P3(FE, uc, 0.02, Y(10.6)), FE.u, FE.v, 5.4, 4.1, 'round', 0.06, 6);
      M.arch(brickD, P3(FE, uc, 0.02, Y(10.75)), FE.u, FE.v, 4.8, 3.65, 'round', 0.1, 6);
      for (const du of [-1.1, 1.1]) { M.arch(gl, P3(FE, uc + du, 0.02, Y(10.95)), FE.u, FE.v, 1.8, 3.3, 'round', 0.14, 4); glBars(M, frameK, P3(FE, uc + du, 0.06, Y(10.95)), FE.u, FE.v, 1.8, 3.3, 1, 1, 0.14, 0.04, 2.4); }
      for (let j = 0; j < 17; j += 2) { const a0 = Math.PI * j / 17 + 0.012, a1 = Math.PI * (j + 1) / 17 - 0.012, p = (r, a) => P3(FE, uc + r * Math.cos(a), 0.15, Y(12.0) + r * Math.sin(a));
        M.quad(vous, p(2.38, a0), p(2.38, a1), p(2.86, a1), p(2.86, a0), nE); }
    }
    // ground-floor shopfronts (dark frames), none where the corner pier starts
    for (const f of [1 / 6, 1 / 2, 5 / 6]) { const u = ub + bp * f; if (u + 1.4 > eE - 0.3) continue; W(FE, u, 0.03, 0.5, 2.8, 3.2, 'flat', frameK, 3, 1, undefined, glD);
      M.box(frameK, FE, u - 1.5, u + 1.5, 0, 0.1, Y(2.6), Y(2.72)); M.box(frameK, FE, u - 1.5, u + 1.5, 0, 0.09, Y(0.5), Y(1.15)); }   // [L130] transom + dark bulkhead, darker glass
  }
  // ---- curved corner pier: quarter cylinder (5 facets) radius rc about Cc, from the Edward wall end to the Mary wall start
  { const Cc = FE.w(eE, -rc), at = (r, t, y) => [Cc[0] + r * (FE.v[0] * Math.cos(t) + FE.u[0] * Math.sin(t)), y, Cc[1] + r * (FE.v[1] * Math.cos(t) + FE.u[1] * Math.sin(t))];
    const ring = (r, y0, y1, k) => { for (let i = 0; i < 5; i++) { const t0 = i / 5 * Math.PI / 2, t1 = (i + 1) / 5 * Math.PI / 2, tm = (t0 + t1) / 2;
      M.quad(k, at(r, t0, y0), at(r, t1, y0), at(r, t1, y1), at(r, t0, y1), [FE.v[0] * Math.cos(tm) + FE.u[0] * Math.sin(tm), 0, FE.v[1] * Math.cos(tm) + FE.u[1] * Math.sin(tm)]); } };
    ring(rc, base, Y(5.4), brickD); ring(rc, Y(5.4), Y(16.4), brick); ring(rc + 0.2, Y(5.4), Y(5.85), cream); ring(rc + 0.12, Y(6.6), Y(6.8), cream); ring(rc + 0.12, Y(13.55), Y(13.8), cream); ring(rc + 0.2, Y(16.4), Y(16.6), cream);
    M.fan(cream, [[Cc[0], Y(16.6), Cc[1]], ...[0, 1, 2, 3, 4, 5].map((i) => at(rc + 0.2, i / 5 * Math.PI / 2, Y(16.6)))], [0, 1, 0]);
    // canopy: Edward u 33..eE, round the corner, Mary u 0..6 (soffit 3.9, top 4.6, 1.6 m deep)
    const I = [FE.w(33, 0)], O = [FE.w(33, 1.6)]; for (let i = 0; i <= 5; i++) { const t = i / 5 * Math.PI / 2, a = at(rc, t, 0), c = at(rc + 1.6, t, 0); I.push([a[0], a[2]]); O.push([c[0], c[2]]); }
    I.push(FM.w(6, 0)); O.push(FM.w(6, 1.6));
    const Wp = (q, h) => [q[0], Y(h), q[1]];
    for (let j = 0; j + 1 < I.length; j++) {
      M.quad(canTop, Wp(I[j], 4.6), Wp(I[j + 1], 4.6), Wp(O[j + 1], 4.6), Wp(O[j], 4.6), [0, 1, 0]); M.quad(canK, Wp(I[j], 3.9), Wp(I[j + 1], 3.9), Wp(O[j + 1], 3.9), Wp(O[j], 3.9), [0, -1, 0]);
      const dx = O[j + 1][0] - O[j][0], dz = O[j + 1][1] - O[j][1], l = Math.hypot(dx, dz) || 1; let n = [-dz / l, dx / l]; if (n[0] * (O[j][0] - I[j][0]) + n[1] * (O[j][1] - I[j][1]) < 0) n = [-n[0], -n[1]];
      M.quad(canK, Wp(O[j], 3.9), Wp(O[j + 1], 3.9), Wp(O[j + 1], 4.6), Wp(O[j], 4.6), [n[0], 0, n[1]]);
    }
    { const e = O.length - 1; M.quad(canK, Wp(I[0], 3.9), Wp(O[0], 3.9), Wp(O[0], 4.6), Wp(I[0], 4.6), [-FE.u[0], 0, -FE.u[1]]); M.quad(canK, Wp(O[e], 3.9), Wp(I[e], 3.9), Wp(I[e], 4.6), Wp(O[e], 4.6), [FM.u[0], 0, FM.u[1]]); }
    twoSided(M, canTop); twoSided(M, canK);
  }
  // ---- Mary St: raised portions at the corner and the far end, five broad arches over paired windows
  for (const [a, b] of [[rc, 4.4], [29.4, lenM]]) { M.box(brick, FM, a, b, 0, 0.15, Y(5.85), Y(16.2)); M.box(cream, FM, a - 0.05, b + 0.05, 0, 0.22, Y(16.2), Y(16.4)); }
  for (const u of [2.8, 31.4]) { W(FM, u, 0.15, 1.9, 0.9, 1.8, 'flat', hoodK, 1, 2, undefined, glD); W(FM, u, 0.15, 6.9, 0.9, 2.4, 'flat', hoodK); W(FM, u, 0.15, 11.2, 0.9, 2.3, 'flat', hoodK); }
  for (const u of [7.0, 11.9, 16.8, 21.7, 26.6]) {
    for (const s of [-0.55, 0.55]) { W(FM, u + s, 0.0, 1.9, 0.9, 1.8, 'flat', hoodK, 1, 2, undefined, glD); W(FM, u + s, 0.0, 6.9, 0.75, 2.4, 'flat', hoodK); }
    M.arch(cream, P3(FM, u, 0.0, Y(11.0)), FM.u, FM.v, 2.22, 3.1, 'round', 0.03, 6);   // [L130] cream voussoir ring behind a darker hood
    W(FM, u, 0.0, 11.2, 1.6, 2.7, 'round', hoodD, 1, 1, 1.9);
  }
  for (const u of [7.0, 11.9, 31.4]) M.arch(frameK, P3(FM, u, 0.02, Y(0.05)), FM.u, FM.v, 1.2, 0.9, 'round', 0.05, 3);   // basement openings at footpath level
  return { key, name, ids, M };
}

// ---- L130: R Martin & Co Building (41 Edward St; A. B. Wilson, built 1885-86 by Thomas Rees, QHR 600099). [S] Wikipedia/QHR text + Commons m01/m02 (frontal): three-storey rendered brick on a porphyry base, painted white;
// symmetrical three-bay Edward St front, a string course at each floor, a single window per bay, pilaster pairs between the bays (plain at level 2, recessed panels at the top), a tall centre window flanked by
// shorter ones with a small triangular pediment and scroll brackets above the centre, side balustrade zones with small arched slots, three dark round-arched shopfront openings below a bold cornice.
// Heights [M] from the photo (+-0.25 m): ground cornice 4.27, L1 sill 5.3, dentil course 7.57, L2 sill 8.6, side balustrade cap 11.4, tower caps 12.68, pediment apex 13.45. [I] the Margaret St (SE) side
// (no photo; QHR: austere, plain openings, string courses continuing in line with the front, side scored to imitate ashlar). Party wall with Spencers on the NW; rear not visible. No signs, name panel left blank.
function rMartinCo(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const wall = KEYS.render('#e6d3a8'), wallG = KEYS.render('#e6d4ab'), trim = KEYS.render('#ecdfbc'), panel = KEYS.render('#8a7a5c'), tymp = KEYS.render('#b0a384'), joint = KEYS.render('#bba98a'), shade = KEYS.render('#6a5c44');
  const dk = KEYS.matte('#26292e'), glS = KEYS.dark, gl = 'glass_window|' + snap('#2c363c'), plinthK = KEYS.matte('#393436'), capK = KEYS.roofM('#3a4452'), roofK = KEYS.roofM('#5a5a58');
  const R = (byId.get(49748197) || [])[0], key = 'r_martin_co_building', name = 'R Martin & Co Building (41 Edward St)';
  if (R) ids.add(R.id);
  if (!R || R.ring.length !== 7) return { key, name, ids, M };
  const ring = R.ring, P0 = ring[0], P1 = ring[1], P2 = ring[2];
  const fu = norm2([P1[0] - P0[0], P1[1] - P0[1]]), F = frame(P0, fu), W = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]), nF = nOf(F);
  const su = norm2([P2[0] - P1[0], P2[1] - P1[1]]), Fs = frame(P1, su), D = Math.hypot(P2[0] - P1[0], P2[1] - P1[1]), nS = nOf(Fs);   // SE wall: s along the depth, v outward (east)
  let gmax = -1e9; for (let u = 0; u <= W + 0.01; u += 2) { const q = F.w(Math.min(u, W), 0); gmax = Math.max(gmax, G(q[0], q[1])); }
  const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, sg = Math.sign(area2(ring));
  const TOP = 11.4;
  // plain rear and stub walls (ring edges 2..5; edge 1 is the SE wall drawn below, edge 6 the Spencers party wall: not drawn, it would be coplanar with Spencers' face) and the flat roof
  for (let i = 1; i <= 5; i++) { const a = ring[i], c = ring[i + 1], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.05) continue;
    M.quad(wall, [a[0], base, a[1]], [c[0], base, c[1]], [c[0], Y(TOP), c[1]], [a[0], Y(TOP), a[1]], [sg * dz / l, 0, -sg * dx / l]); }
  M.cap(roofK, ring, Y(TOP) - 0.02, true);
  // front wall slab: ground storey and upper wall
  M.box(wallG, F, 0, W, -0.4, 0, base, Y(4.27), { top: false }); M.box(wall, F, 0, W, -0.4, 0, Y(4.27), Y(TOP), { top: false });
  const qd = (k, u0, u1, ya, yb, v) => M.quad(k, P3(F, u0, v, Y(ya)), P3(F, u1, v, Y(ya)), P3(F, u1, v, Y(yb)), P3(F, u0, v, Y(yb)), nF);
  const U0 = 0.12;   // trims start clear of the Spencers string-course ends (they overshoot 0.1)
  // plinth and storey courses
  M.box(plinthK, F, U0, W, 0, 0.06, Y(-0.4), Y(0.5));
  M.box(trim, F, U0, W + 0.0, 0, 0.2, Y(4.27), Y(4.64));            // bold ground cornice
  M.box(trim, F, U0, W, 0, 0.07, Y(5.15), Y(5.3));                  // sill band
  M.box(trim, F, U0, W, 0, 0.14, Y(7.69), Y(7.87));                 // dentil course: band + teeth
  for (let u = U0 + 0.06; u < W - 0.1; u += 0.24) M.box(trim, F, u, u + 0.12, 0, 0.14, Y(7.57), Y(7.69));
  M.box(trim, F, U0, W, 0, 0.14, Y(10.2), Y(10.4));                 // bracketed frieze shelf (sides)
  M.box(trim, F, 0, W, -0.4, 0.1, Y(TOP), Y(TOP + 0.15));           // continuous cream parapet cap
  // pilasters: end piers and the pairs flanking the central tower
  const piers = [[U0, 0.45], [2.70, 2.98], [3.12, 3.40], [4.82, 5.10], [5.24, 5.52], [7.77, W]];
  piers.forEach(([a, c], i) => { const tower = i === 1 || i === 2 || i === 3 || i === 4, top = tower ? 12.68 : 11.76;
    M.box(trim, F, a, c, 0, 0.2, Y(4.64), Y(top)); M.box(trim, F, a - 0.04, c + 0.04, 0, 0.25, Y(top), Y(top + 0.14));
    const sh = (x0, x1) => qd(shade, x0, x1, 4.64, x0 >= 2.69 && x1 <= 5.53 ? top : Math.min(top, TOP), 0.012);   // shade beside each pilaster (relief), clear of the wall edge above the parapet
    if (i > 0) sh(a - 0.1, a); if (i < 5) sh(c, c + 0.1);
    const pnl = (ya, yb) => { qd(panel, a + 0.05, c - 0.05, ya, yb, 0.205); qd(shade, a + 0.05, c - 0.05, yb - 0.14, yb, 0.215); qd(shade, a + 0.05, a + 0.1, ya, yb, 0.215); };
    pnl(8.95, 10.95); if (i === 0 || i === 5) pnl(5.7, 7.1); });
  // centre tower above the parapet line and its low pediment (dark roof-sheet cap)
  M.box(wall, F, 2.70, 5.52, -0.4, 0.0, Y(TOP), Y(12.68), { top: false });
  qd(panel, 3.5, 4.72, 11.85, 12.45, 0.01);
  triPed(M, tymp, F, 2.62, 5.60, -0.4, 0.08, Y(12.68), 0.77);
  for (const [ua, ya, ub, yb] of [[2.58, 12.68, 4.11, 13.47], [4.11, 13.47, 5.64, 12.68]]) rake(M, capK, F, ua, Yd + ya, ub, Yd + yb, 0.1, -0.4, 0.2);
  M.box(trim, F, 3.7, 4.52, 0, 0.1, Y(12.0), Y(12.12));
  // parapet balustrade slots in the side zones (5 small arched slots per side)
  for (const zc of [1.57, W - 1.57]) for (let k = -2; k <= 2; k++) M.arch(dk, P3(F, zc + k * 0.3, 0.02, Y(10.78)), F.u, F.v, 0.14, 0.5, 'round', 0.02, 2);
  // windows
  const win1 = (u) => { win(M, F, u, 0.0, Y(5.3), 0.78, 1.75, 'round', gl, trim, 0.06); glBars(M, dk, P3(F, u, 0.0, Y(5.3)), F.u, F.v, 0.78, 1.75, 1, 2, 0.09, 0.04, 1.35);
    M.box(dk, F, u - 0.15, u + 0.15, 0, 0.14, Y(7.22), Y(7.55)); };
  [1.81, 4.11, 6.41].forEach(win1);
  for (const u of [1.81, 6.41]) { win(M, F, u, 0.0, Y(8.6), 0.8, 1.1, 'round', gl, trim, 0.06); glBars(M, dk, P3(F, u, 0.0, Y(8.6)), F.u, F.v, 0.8, 1.1, 1, 1, 0.09, 0.04, 0.7); M.box(dk, F, u - 0.14, u + 0.14, 0, 0.14, Y(10.0), Y(10.3)); }
  win(M, F, 4.11, 0.0, Y(8.58), 0.8, 2.4, 'round', gl, trim, 0.06); glBars(M, dk, P3(F, 4.11, 0.0, Y(8.58)), F.u, F.v, 0.8, 2.4, 1, 3, 0.09, 0.04, 2.0); M.box(dk, F, 3.96, 4.26, 0, 0.14, Y(11.1), Y(11.4));
  // ground storey: three dark round-arched shopfront openings, darker glass with a mullion and a transom, corbel over each; no signs
  for (const [c, wo] of [[1.5, 1.75], [3.65, 2.3], [6.1, 2.3]]) {
    M.arch(dk, P3(F, c, 0.0, Y(0.2)), F.u, F.v, wo, 3.55, 'round', 0.03, 5);
    const gw = wo - 0.44, gh = 3.3, hr = gh - gw / 2; M.arch(glS, P3(F, c, 0.0, Y(0.3)), F.u, F.v, gw, gh, 'round', 0.07, 5);
    glBars(M, dk, P3(F, c, 0.0, Y(0.3)), F.u, F.v, gw, gh, 1, 1, 0.10, 0.06, hr);
    M.box(dk, F, c - 0.2, c + 0.2, 0, 0.16, Y(3.95), Y(4.25)); }
  // ---- Margaret St (SE) wall [I]: render, scored ashlar to the ground cornice, courses continuing the front's, plain rectangular openings, a door
  const qs = (k, s0, s1, ya, yb, v) => M.quad(k, P3(Fs, s0, v, ya), P3(Fs, s1, v, ya), P3(Fs, s1, v, yb), P3(Fs, s0, v, yb), nS);
  for (let h = 0.1; h < 4.2; h += 0.5) qs(joint, 0.1, D - 0.1, Y(h), Y(h) + 0.04, 0.012);
  M.box(trim, Fs, -0.2, D, 0, 0.2, Y(4.27), Y(4.64)); M.box(trim, Fs, 0, D, 0, 0.06, Y(5.15), Y(5.3)); M.box(trim, Fs, 0, D, 0, 0.1, Y(7.57), Y(7.87)); M.box(trim, Fs, 0, D, 0, 0.12, Y(10.2), Y(10.4));
  M.box(trim, Fs, -0.1, D, 0, 0.15, Y(TOP), Y(TOP + 0.15));
  for (const s of [3.6, 7.4, 11.2, 15.0, 18.8, 22.6]) for (const sill of [5.3, 8.6]) { win(M, Fs, s, 0.0, Y(sill), 0.9, 1.4, 'flat', gl, trim, 0.05); glBars(M, dk, P3(Fs, s, 0.0, Y(sill)), Fs.u, Fs.v, 0.9, 1.4, 1, 1, 0.08, 0.04); }
  for (const s of [7.4, 15.0, 22.6]) { const q = Fs.w(s, 0), sill = Math.max(Y(1.0), G(q[0], q[1]) + 0.9); win(M, Fs, s, 0.0, sill, 0.9, Y(3.5) - sill, 'flat', gl, trim, 0.05); }
  { const q = Fs.w(3.6, 0), g0 = G(q[0], q[1]); M.box(dk, Fs, 2.9, 4.3, 0, 0.08, g0, g0 + 2.4); M.box(trim, Fs, 2.75, 4.45, 0, 0.12, g0 + 2.4, g0 + 2.6); }
  return { key, name, ids, M };
}

// ---- L131: Embassy Hotel / Hotel Embassy (178 Edward St at Elizabeth St, OSM 140809613; Brisbane City Council Heritage Register 2060 [S] Wikipedia "Edward Street, Brisbane"; the OSM ring is labelled 188 Edward St).
// No build date or architect is stated here: the BCC/QHR entries were not reachable. [P] Commons "Hotel Embassy Elizabeth St and Edward St" P1010705-07 (J. R. McPherson, CC-BY-SA 4.0) + "Embassy Hotel, 2015" + Elizabeth St 007:
// red face-brick corner hotel on a pale-stone shopfront storey under a deep dark awning round both fronts; three floors and an attic above, banded brick piers, arched first-floor windows on the Elizabeth wall (plain on the chamfer and
// the short Edward face), curved iron balconies under the second-floor sashes, a grey string course, a grey frieze (lettering left out) and a dentil cornice, small arched attic windows. Heights [M] from the photos (+-0.3 m above the
// corner footpath): awning 3.2-4.2, string course 7.0-7.3, balcony slab 10.1, cornice 14.0-14.5, attic top 16.2. Frames: FE along Elizabeth from V1 (corner at u = 32.2, the wall stops 2.3 m short), FD along Edward from D0 (2.3 m past the corner),
// FH the chamfer between them (wider than the 1.8 m OSM stub). [I] the Edward wing beyond the tall corner block (2-storey brick, ~7.4 m, lowered stepped roof) and the plain SW end wall; NW is a party wall with 190 Edward (not drawn).
function embassyHotel(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const brick = KEYS.brick('#5c352c'), pierK = KEYS.brick('#6e4538'), hdr = KEYS.brick('#3e231c'), diap = KEYS.brick('#8a5240');
  const grey = KEYS.render('#4c5156'), greyD = KEYS.render('#363a3e'), sash = KEYS.matte('#4a5056'), gl = 'glass_window|' + snap('#2c363c'), iron = KEYS.matte('#1a1a1e');
  const fasc = KEYS.matte('#262e38'), awTop = KEYS.roofM('#32363c'), soff = KEYS.matte('#2a2c2e'), stoneG = KEYS.render('#827a6c'), shopG = KEYS.dark, shopBack = KEYS.matte('#1c2228'), roofK = KEYS.roofM('#5a5550');
  const R = (byId.get(140809613) || [])[0], key = 'embassy_hotel', name = 'Embassy Hotel (178 Edward St)';
  if (R) ids.add(R.id);
  if (!R || R.ring.length !== 5) return { key, name, ids, M };
  const ring = R.ring, [V0, V1, V2, V3, V4] = ring, sg = Math.sign(area2(ring));
  const fe = norm2([V2[0] - V1[0], V2[1] - V1[1]]), FE = frame(V1, fe), ud = norm2([V4[0] - V3[0], V4[1] - V3[1]]);
  // corner = intersection of the two front lines
  const ix = (p, dp, q, dq) => { const dt = dp[0] * (-dq[1]) + dq[0] * dp[1], s = ((q[0] - p[0]) * (-dq[1]) + dq[0] * (q[1] - p[1])) / dt; return [p[0] + dp[0] * s, p[1] + dp[1] * s, s]; };
  const Cx = ix(V1, fe, V3, ud), CH = 2.3, uE = Cx[2] - CH;
  const P1 = FE.w(uE, 0), D0 = [Cx[0] + ud[0] * CH, Cx[1] + ud[1] * CH], FD = frame(D0, ud), LD = Math.hypot(V4[0] - D0[0], V4[1] - D0[1]);
  const lenH = Math.hypot(D0[0] - P1[0], D0[1] - P1[1]), FH = frame(P1, norm2([D0[0] - P1[0], D0[1] - P1[1]]));
  let gmax = -1e9; const smp = (F, u1) => { for (let u = 0; u <= u1 + 1e-6; u += 1) { const q = F.w(u, 0); gmax = Math.max(gmax, G(q[0], q[1])); } };
  smp(FE, uE); smp(FH, lenH); smp(FD, 2.5);
  const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6;
  const TOP = 16.2, UT = 4.3, WT = 8.0;
  const gAt = (F, u) => { const q = F.w(u, 0); return G(q[0], q[1]); };
  const kS = (gAt(FD, LD) - gAt(FD, 0)) / LD;           // footpath slope along the Edward wing
  const yaW = (u) => Yd + 3.2 + kS * u;                 // awning soffit on Edward
  // ---- shell
  const solid = (F, u0, u1) => { M.box(shopBack, F, u0, u1, -0.4, 0, base, Y(3.2), { top: false }); M.box(brick, F, u0, u1, -0.4, 0, Y(3.2), Y(TOP), { top: false }); };
  solid(FE, 0, uE); solid(FH, 0, lenH); solid(FD, 0, UT + 0.5);
  // wing: sloping trapezoids (ground storey dark, upper brick)
  { const a = UT + 0.5, nD = nOf(FD), pt = (u, y) => P3(FD, u, 0, y), t0 = (u) => yaW(u) + 0.5;
    M.quad(shopBack, pt(a, base), pt(LD, base), pt(LD, t0(LD)), pt(a, t0(a)), nD); M.quad(brick, pt(a, t0(a)), pt(LD, t0(LD)), pt(LD, Y(WT)), pt(a, Y(WT)), nD); }
  // L135: the wing now runs the full depth behind the Edward front at WT; the tall block ends at its pier (pq) with an end wall broken up by piers, windows and a capped cornice return (no photo shows a blank step wall)
  const pq = FD.w(UT + 0.5, 0), qb = [pq[0] + V0[0] - V4[0], pq[1] + V0[1] - V4[1]], FX = frame(pq, [ud[1], -ud[0]]), LX = Math.hypot(qb[0] - pq[0], qb[1] - pq[1]);
  M.cap(roofK, [V1, P1, D0, pq, qb], Y(TOP) - 0.02, true); M.cap(roofK, [pq, V4, V0, qb], Y(WT) - 0.02, true);
  M.quad(brick, [pq[0], Y(WT), pq[1]], [qb[0], Y(WT), qb[1]], [qb[0], Y(TOP), qb[1]], [pq[0], Y(TOP), pq[1]], [ud[0], 0, ud[1]]);
  { const dx = V1[0] - V0[0], dz = V1[1] - V0[1], l = Math.hypot(dx, dz);   // SW end wall above the 2-level neighbour
    M.quad(brick, [V0[0], Y(11.4), V0[1]], [V1[0], Y(11.4), V1[1]], [V1[0], Y(TOP), V1[1]], [V0[0], Y(TOP), V0[1]], [sg * dz / l, 0, -sg * dx / l]); }
  // ---- grey courses, piers, cornice per tall front
  const PW = 0.5, pierU = { E: [[0, PW + 0.05], [11.1, 11.6], [14.8, 15.3], [25.1, 25.6], [uE - PW, uE]], H: [[0, PW], [lenH - PW, lenH]], D: [[0, PW], [UT - 0.2, UT + 0.5]] };
  const bandsOn = (F, a, b, y0, y1) => { for (let y = y0 + 0.2; y < y1; y += 0.45) M.quad(hdr, P3(F, a, 0.104, y), P3(F, b, 0.104, y), P3(F, b, 0.104, y + 0.07), P3(F, a, 0.104, y + 0.07), nOf(F)); };
  const tall = [[FE, 0, uE, pierU.E], [FH, 0, lenH, pierU.H], [FD, 0, UT + 0.5, pierU.D]];
  for (const [F, u0, u1, ps] of tall) {
    for (const [a, b] of ps) { M.box(pierK, F, a, b, 0, 0.1, Y(3.2), Y(TOP), { top: false }); M.box(pierK, F, a, b, -0.05, 0.1, Y(TOP), Y(TOP + 0.5)); bandsOn(F, a, b, 3.2, TOP); }
    M.box(grey, F, u0, u1, 0, 0.13, Y(7.0), Y(7.3));                        // string course
    M.box(grey, F, u0, u1, 0, 0.12, Y(12.9), Y(14.0), { top: false });      // frieze, blank
    M.quad(greyD, P3(F, u0, 0.13, Y(12.9)), P3(F, u1, 0.13, Y(12.9)), P3(F, u1, 0.13, Y(13.4)), P3(F, u0, 0.13, Y(13.4)), nOf(F));   // shadow band under the cornice
    M.box(greyD, F, u0, u1, 0, 0.9, Y(13.75), Y(14.0), { top: false });   // deep dark cornice soffit course
    M.box(grey, F, u0 - (u0 === 0 && F === FD ? 0.5 : 0), u1 + (F === FE ? 0.5 : 0), 0, 1.0, Y(14.0), Y(14.5)); // projecting cornice
    for (let u = u0 + 0.3; u < u1 - 0.1; u += 0.5) M.quad(hdr, P3(F, u, 0.125, Y(13.45)), P3(F, u + 0.22, 0.125, Y(13.45)), P3(F, u + 0.22, 0.125, Y(13.95)), P3(F, u, 0.125, Y(13.95)), nOf(F));   // dentils
    M.box(grey, F, u0, u1, -0.4, 0.15, Y(TOP), Y(TOP + 0.2));              // parapet cap
  }
  { const nD = nOf(FD); M.box(grey, FD, UT + 0.5, LD, -0.4, 0.15, Y(WT), Y(WT + 0.22), { top: false }); M.box(grey, FD, UT + 0.5, LD, 0, 0.12, Y(WT - 0.45), Y(WT - 0.15)); }
  // balustrade zone over the awning (Elizabeth), baluster slots
  for (const [a, b] of [[0.8, 11.0], [11.7, 14.7], [15.4, 25.0], [25.7, uE - PW]]) {
    M.box(grey, FE, a, b, 0, 0.2, Y(4.2), Y(4.85), { top: false }); M.box(grey, FE, a, b, 0, 0.27, Y(4.85), Y(4.98));
    for (let u = a + 0.2; u < b - 0.15; u += 0.3) M.quad(hdr, P3(FE, u, 0.205, Y(4.35)), P3(FE, u + 0.1, 0.205, Y(4.35)), P3(FE, u + 0.1, 0.205, Y(4.78)), P3(FE, u, 0.205, Y(4.78)), nOf(FE)); }
  // diaper panels
  for (const [F, a, b] of [[FE, 11.8, 14.6], [FH, 0.35, lenH - 0.35]]) M.quad(diap, P3(F, a, 0.012, Y(7.38)), P3(F, b, 0.012, Y(7.38)), P3(F, b, 0.012, Y(7.95)), P3(F, a, 0.012, Y(7.95)), nOf(F));
  // ---- windows
  const wn = (F, u, sill, w, h, kind, bars) => { win(M, F, u, 0.0, Y(sill), w, h, kind, gl, sash, 0.05); if (bars) glBars(M, sash, P3(F, u, 0.0, Y(sill)), F.u, F.v, w, h, bars, 0, 0.07, 0.04);
    M.box(grey, F, u - w / 2 - 0.1, u + w / 2 + 0.1, 0, 0.11, Y(sill) - 0.1, Y(sill));
    if (kind === 'flat') M.box(hdr, F, u - w / 2 - 0.12, u + w / 2 + 0.12, 0, 0.05, Y(sill + h + 0.13), Y(sill + h + 0.3)); };
  const balc = (F, u, w = 1.2) => { M.box(iron, F, u - 0.25, u + 0.25, 0, 0.3, Y(9.65), Y(10.05)); M.box(iron, F, u - w / 2, u + w / 2, 0, 0.85, Y(10.05), Y(10.2));
    M.box(iron, F, u - w / 2, u + w / 2, 0.8, 0.85, Y(11.0), Y(11.07), { top: false }); for (const s of [-1, 1]) M.box(iron, F, u + s * w / 2 - 0.015, u + s * w / 2 + 0.015, 0.8, 0.85, Y(10.2), Y(11.07), { top: false });
    for (let k = -2; k <= 2; k++) M.box(iron, F, u + k * 0.22 - 0.012, u + k * 0.22 + 0.012, 0.81, 0.83, Y(10.2), Y(11.0), { top: false }); };
  const eU = [1.9, 4.3, 6.7, 9.1, 12.45, 13.75, 16.4, 19.225, 20.375, 23.2, 27.4, 28.6], eB = [4.3, 13.1, 19.8, 28.0], isB = (u) => eB.some((b) => Math.abs(u - b) < 0.8);
  for (const u of eU) { const w = [12.45, 13.75, 19.225, 20.375, 27.4, 28.6].includes(u) ? 0.7 : 0.9;
    wn(FE, u, 5.0, w, 1.9, 'round', 1); wn(FE, u, 8.0, w, 1.5, 'flat', 1);
    if (isB(u)) wn(FE, u, 10.3, w, 2.0, 'flat', 1); else wn(FE, u, 10.9, w, 1.4, 'flat', 1); }
  for (const b of eB) balc(FE, b);
  for (const u of [2.6, 6.0, 9.4, 13.1, 19.8, 28.0]) wn(FE, u, 15.0, 0.6, 1.1, 'round', 0);
  { const uc = lenH / 2; wn(FH, uc, 5.0, 0.9, 1.5, 'flat', 1); wn(FH, uc, 8.0, 0.9, 1.5, 'flat', 1); wn(FH, uc, 10.9, 0.9, 1.4, 'flat', 1); wn(FH, uc, 15.0, 0.6, 1.1, 'round', 0); }
  for (const u of [1.5, 3.3]) { wn(FD, u, 5.0, 0.9, 1.5, 'flat', 1); wn(FD, u, 8.0, 0.9, 1.5, 'flat', 1); if (u === 3.3) wn(FD, u, 10.3, 0.8, 2.0, 'flat', 1); else wn(FD, u, 10.9, 0.9, 1.4, 'flat', 1); }
  balc(FD, 3.3, 1.0); wn(FD, 2.4, 15.0, 0.6, 1.1, 'round', 0);
  for (let u = 6.4; u < LD - 0.8; u += 2.7) { const sl = gAt(FD, u) + 5.0 - Yd; wn(FD, u, sl, 0.9, 1.4, 'flat', 1); }
  { const nb = 6, pitch = LX / nb;   // L135: tall block's end wall above the wing: piers, two window rows, cornice return and parapet cap
    M.box(grey, FX, 0, LX, -0.4, 0.15, Y(TOP), Y(TOP + 0.2)); M.box(grey, FX, 0, LX, 0, 0.7, Y(14.0), Y(14.5)); M.box(greyD, FX, 0, LX, 0, 0.6, Y(13.75), Y(14.0), { top: false }); M.box(grey, FX, 0, LX, 0, 0.1, Y(WT + 0.2), Y(WT + 0.5));
    for (let k = 0; k <= nb; k++) { const a = Math.min(Math.max(k * pitch - 0.25, 0), LX - 0.5); M.box(pierK, FX, a, a + 0.5, 0, 0.1, Y(WT + 0.5), Y(TOP), { top: false }); M.box(pierK, FX, a - 0.03, a + 0.53, -0.05, 0.12, Y(TOP), Y(TOP + 0.3)); }
    for (let k = 0; k < nb; k++) { const u = (k + 0.5) * pitch; wn(FX, u, 9.2, 0.9, 1.4, 'flat', 1); wn(FX, u, 11.9, 0.9, 1.4, 'flat', 1); } }
  // ---- shopfronts: pale stone piers and dark glass, no signs
  const shop = (F, u0, u1, piers, topAt) => {
    const pts = [u0]; for (const [a, b] of piers) if (a >= u0 && b <= u1) pts.push(a, b); pts.push(u1);
    const gaps = []; for (let i = 0; i + 1 < pts.length; i += 2) gaps.push([pts[i], pts[i + 1]]);
    for (const [a, b] of gaps) { const n = Math.max(1, Math.ceil((b - a) / 3.3)), w = (b - a - 0.5 * (n - 1)) / n;
      for (let k = 0; k < n; k++) { const s0 = a + k * (w + 0.5), s1 = s0 + w, gl0 = gAt(F, (s0 + s1) / 2), sill = Math.max(Yd + 0.5, gl0 + 0.5), top = topAt((s0 + s1) / 2) - 0.2;
        M.quad(shopG, P3(F, s0, 0.03, sill), P3(F, s1, 0.03, sill), P3(F, s1, 0.03, top), P3(F, s0, 0.03, top), nOf(F)); M.box(stoneG, F, s0, s1, 0, 0.1, gl0 - 0.3, sill, { top: false });
        if (k < n - 1) M.box(stoneG, F, s1, s1 + 0.5, 0, 0.14, gl0 - 0.3, topAt(s1) - 0.1); } }
    for (const [a, b] of piers) if (a >= u0 && b <= u1) M.box(stoneG, F, a, b, 0, 0.14, gAt(F, (a + b) / 2) - 0.3, topAt((a + b) / 2) - 0.1); };
  shop(FE, 0, uE, pierU.E, () => Y(3.2)); shop(FH, 0, lenH, pierU.H, () => Y(3.2));
  shop(FD, 0, LD, [...pierU.D, [8.8, 9.3], [13.7, 14.2], [17.9, 18.4]].filter(([a, b]) => b <= LD), (u) => (u < UT + 0.5 ? Y(3.2) : yaW(u)));
  // ---- awning round both fronts (mitred about the chamfer); the Edward run slopes with the footpath
  { const d = 2.8, off = (F, u) => F.w(u, d), c0 = off(FE, 0), c1 = ix(off(FE, 0), fe, off(FH, 0), FH.u), c2 = ix(off(FH, 0), FH.u, off(FD, 0), ud), c3 = off(FD, LD);
    const chain = [c0, c1, c2, c3], wall = [FE.w(0, 0), P1, D0, FD.w(LD, 0)], ya = [Y(3.2), Y(3.2), Y(3.2), yaW(LD)], fy = (i) => ya[i];
    for (let i = 0; i < 3; i++) { const a = chain[i], b = chain[i + 1], wa = wall[i], wb = wall[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), n = [-dz / l, 0, dx / l];
      const Q = (p, y) => [p[0], y, p[1]];
      M.quad(fasc, Q(a, fy(i)), Q(b, fy(i + 1)), Q(b, fy(i + 1) + 1.0), Q(a, fy(i) + 1.0), n);
      M.quad(awTop, Q(wa, fy(i) + 1.0), Q(wb, fy(i + 1) + 1.0), Q(b, fy(i + 1) + 1.0), Q(a, fy(i) + 1.0), [0, 1, 0]);
      M.quad(soff, Q(wa, fy(i)), Q(wb, fy(i + 1)), Q(b, fy(i + 1)), Q(a, fy(i)), [0, -1, 0]); }
    const Q = (p, y) => [p[0], y, p[1]];
    M.quad(fasc, Q(wall[0], Y(3.2)), Q(c0, Y(3.2)), Q(c0, Y(4.2)), Q(wall[0], Y(4.2)), [-fe[0], 0, -fe[1]]); M.quad(fasc, Q(c3, yaW(LD)), Q(wall[3], yaW(LD)), Q(wall[3], yaW(LD) + 1.0), Q(c3, yaW(LD) + 1.0), [ud[0], 0, ud[1]]); }
  return { key, name, ids, M };
}

// ---- L135: Invicta House (172 Edward St at Elizabeth St, OSM 140806952, labelled with a retail name in OSM; Brisbane City Council Heritage Register 2059 [S] Wikipedia "Edward Street, Brisbane"; 1923 per a BCC summary, unverified here).
// [P] Commons "Invicta House at 171 Edward Street, Brisbane" (corner view), "Invicta House Edward St Brisbane P1010710" (Elizabeth wall) and "Pioneer House at 166 Edward Street": a red-brown face-brick corner building, four storeys over a
// cream stone-clad ground storey under a deep dark awning round both fronts. Each bay is a pair of tall narrow dark sashes on a cream sill band under a cream lintel band, over a darker basketweave brick spandrel; the first-floor pairs have
// small white canvas hoods (no lettering). Brick piers between bays, a cream top band, a brick parapet with a cream coping and pier caps, terracotta diamond panels in the Edward parapet and a blank cream panel in a raised middle parapet.
// Edward 3 bays, Elizabeth 6 bays (square corner, no chamfer). Heights [M] from photo proportion (+-0.6 m above the corner footpath): awning 3.4-4.4, base cap 4.5-4.9, sills 5.5/8.95/12.4/15.85 (1.7 m sashes), top band 17.9-18.15, coping 19.0-19.3.
// [I] the plain SE party wall with Pioneer House (168), and the SW end wall above the 2-level neighbour (plain brick with two small windows): no photo shows them.
function invictaHouse(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const brick = KEYS.brick('#5c3a31'), pierK = KEYS.brick('#633f36'), diap = KEYS.brick('#4a2c27'), terra = KEYS.brick('#8a5a48'), cream = KEYS.render('#a39a7e'), stone = KEYS.render('#958a70'), plinth = KEYS.matte('#3c3a36');
  const fasc = KEYS.matte('#3a2e28'), awTop = KEYS.roofM('#2e2c2a'), soff = KEYS.matte('#2a2c2e'), hood = KEYS.matte('#b8b0a2'), gl = 'glass_window|' + snap('#2c363c'), sash = KEYS.matte('#1c1c20');
  const shopG = KEYS.dark, shopBack = KEYS.matte('#1c2228'), roofK = KEYS.roofM('#5a5550'), doorK = KEYS.matte('#101418');
  const R = (byId.get(140806952) || [])[0], key = 'invicta_house', name = 'Invicta House (172 Edward St)';
  if (R) ids.add(R.id);
  if (!R || R.ring.length !== 5) return { key, name, ids, M };
  const ring = R.ring, [V0, V1, V2, V3, V4] = ring, dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ud = norm2([V4[0] - V3[0], V4[1] - V3[1]]), FD = frame(V3, ud), LD = dist(V3, V4);      // Edward front, u toward the corner V4
  const ue = norm2([V0[0] - V4[0], V0[1] - V4[1]]), FE = frame(V4, ue), LE = dist(V4, V0);      // Elizabeth front, u away from the corner
  const f0 = norm2([V1[0] - V0[0], V1[1] - V0[1]]), F0 = frame(V0, f0), L0 = dist(V0, V1);       // SW end wall
  const f1 = norm2([V2[0] - V1[0], V2[1] - V1[1]]), F1 = frame(V1, f1), L1 = dist(V1, V2);
  const f2 = norm2([V3[0] - V2[0], V3[1] - V2[1]]), F2 = frame(V2, f2), L2 = dist(V2, V3);       // SE party wall
  const gAt = (F, u) => { const q = F.w(u, 0); return G(q[0], q[1]); };
  let gmax = -1e9; for (const [F, Lf] of [[FD, LD], [FE, LE]]) for (let u = 0; u <= Lf + 1e-6; u += 1) gmax = Math.max(gmax, gAt(F, u));
  const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, TOP = 19.0;
  const kD = (gAt(FD, LD) - gAt(FD, 0)) / LD, kE = (gAt(FE, LE) - gAt(FE, 0)) / LE;
  const yaD = (u) => Yd + 3.4 + kD * (u - LD), yaE = (u) => Yd + 3.4 + kE * u;                 // awning soffit follows the footpath
  const fronts = [[FD, LD, yaD], [FE, LE, yaE]];
  // ---- shell
  for (const [F, Lf, ya] of fronts) { M.box(shopBack, F, 0, Lf, -0.4, 0, base, Y(3.4) + 0.5, { top: false }); M.box(brick, F, 0, Lf, -0.4, 0, Y(3.4) + 0.5, Y(TOP), { top: false }); }
  M.cap(roofK, ring, Y(TOP) - 0.02, true);
  { M.quad(brick, P3(F0, 0, 0, Y(7.8)), P3(F0, L0, 0, Y(7.8)), P3(F0, L0, 0, Y(TOP)), P3(F0, 0, 0, Y(TOP)), nOf(F0));   // SW end wall above the 2-level neighbour
    M.quad(brick, P3(F1, 0, 0, base), P3(F1, L1, 0, base), P3(F1, L1, 0, Y(TOP)), P3(F1, 0, 0, Y(TOP)), nOf(F1));
    M.quad(brick, P3(F2, 0, 0, Y(14)), P3(F2, L2, 0, Y(14)), P3(F2, L2, 0, Y(TOP)), P3(F2, 0, 0, Y(TOP)), nOf(F2));
    for (const [F, Lf] of [[F0, L0], [F1, L1], [F2, L2]]) M.box(cream, F, 0, Lf, -0.3, 0.12, Y(TOP), Y(TOP + 0.3));
    for (const u of [0.6, L0 - 0.6]) M.box(cream, F0, u - 0.3, u + 0.3, 0, 0.16, Y(TOP - 0.45), Y(TOP));
    for (const u of [4.0, 9.0, 14.0]) { M.arch(sash, P3(F0, u, 0, Y(12.3)), F0.u, F0.v, 1.04, 1.52, 'flat', 0.02); M.arch(gl, P3(F0, u, 0, Y(12.4)), F0.u, F0.v, 0.9, 1.4, 'flat', 0.05); M.box(cream, F0, u - 0.55, u + 0.55, 0, 0.1, Y(12.2), Y(12.3)); } }
  // ---- bays and piers
  const layout = (Lf, nb, bw, p0, p1) => { const pw = (Lf - p0 - p1 - nb * bw) / (nb - 1), bays = [], piers = [[0, p0]]; let u = p0; for (let i = 0; i < nb; i++) { bays.push([u, u + bw]); u += bw; if (i < nb - 1) { piers.push([u, u + pw]); u += pw; } } piers.push([Lf - p1, Lf]); return { bays, piers }; };
  const lay = new Map([[FD, layout(LD, 3, 2.4, 0.9, 1.3)], [FE, layout(LE, 6, 2.4, 1.3, 0.9)]]);
  const SILL = [5.5, 8.95, 12.4, 15.85], WH = 1.7;
  for (const [F, Lf, ya] of fronts) {
    const { bays, piers } = lay.get(F), nF = nOf(F);
    M.box(stone, F, 0, Lf, 0, 0.06, Y(3.4), Y(4.5), { top: false });                              // stone-clad storey above the awning
    M.box(cream, F, 0, Lf, 0, 0.15, Y(4.5), Y(4.9));                                                // base cap
    M.box(cream, F, 0, Lf, 0, 0.1, Y(17.9), Y(18.15));                                              // top lintel band
    M.box(cream, F, 0, Lf, -0.4, 0.16, Y(TOP), Y(TOP + 0.3));                                      // coping
    for (const [a, b] of piers) { M.box(pierK, F, a, b, 0, 0.1, Y(4.9), Y(TOP), { top: false }); M.box(cream, F, a - 0.05, b + 0.05, 0, 0.2, Y(TOP - 0.45), Y(TOP)); }
    for (const [a, b] of bays) {
      const c = (a + b) / 2;
      for (let r = 0; r < 4; r++) {
        const s = SILL[r];
        M.box(cream, F, a + 0.025, b - 0.025, 0, 0.12, Y(s - 0.15), Y(s), { top: false });
        if (r < 3) M.box(cream, F, a + 0.025, b - 0.025, 0, 0.1, Y(s + WH + 0.1), Y(s + WH + 0.33));
        M.quad(diap, P3(F, a + 0.1, 0.012, Y(Math.max(s - 0.85, 4.95))), P3(F, b - 0.1, 0.012, Y(Math.max(s - 0.85, 4.95))), P3(F, b - 0.1, 0.012, Y(s - 0.15)), P3(F, a + 0.1, 0.012, Y(s - 0.15)), nF);
        for (const sgn of [-1, 1]) { const u = c + sgn * 0.6;
          M.arch(sash, P3(F, u, 0, Y(s) - 0.05), F.u, F.v, 0.99, WH + 0.1, 'flat', 0.02);
          M.arch(gl, P3(F, u, 0, Y(s)), F.u, F.v, 0.85, WH, 'flat', 0.05);
          glBars(M, sash, P3(F, u, 0, Y(s)), F.u, F.v, 0.85, WH, 0, 1, 0.07, 0.04, WH); }
      }
      { const x0 = a + 0.1, x1 = b - 0.1, wl = (u, d, y) => P3(F, u, d, y), yw = Y(7.25), yf = Y(6.8), yl = Y(6.55), d1 = 0.85;         // canvas hood over the first-floor pair
        M.quad(hood, wl(x0, 0.05, yw), wl(x1, 0.05, yw), wl(x1, d1, yf), wl(x0, d1, yf), [F.v[0] * 0.5, 0.85, F.v[1] * 0.5]);
        M.quad(hood, wl(x0, d1, yf), wl(x1, d1, yf), wl(x1, d1, yl), wl(x0, d1, yl), nF);
        M.tri(hood, wl(x0, 0.05, yw), wl(x0, d1, yl), wl(x0, d1, yf), [-F.u[0], 0, -F.u[1]]); M.tri(hood, wl(x1, 0.05, yw), wl(x1, d1, yf), wl(x1, d1, yl), [F.u[0], 0, F.u[1]]); }
    }
  }
  // ---- Edward parapet: raised middle with a blank cream panel, terracotta diamonds
  { const F = FD, { bays, piers } = lay.get(F), [a, b] = bays[1], dm = (u, y, h, v) => M.quad(terra, P3(F, u - h, v, y), P3(F, u, v, y - h), P3(F, u + h, v, y), P3(F, u, v, y + h), nOf(F));
    M.box(brick, F, a + 0.1, b - 0.1, -0.4, 0.1, Y(TOP), Y(20.3), { top: false }); M.box(cream, F, a, b, -0.4, 0.16, Y(20.3), Y(20.55));
    M.quad(cream, P3(F, a + 0.3, 0.105, Y(19.5)), P3(F, b - 0.3, 0.105, Y(19.5)), P3(F, b - 0.3, 0.105, Y(20.1)), P3(F, a + 0.3, 0.105, Y(20.1)), nOf(F));
    for (const k of [0, 2]) dm((bays[k][0] + bays[k][1]) / 2, Y(18.6), 0.34, 0.015);
    for (const [pa, pb] of piers.slice(1, -1)) { dm((pa + pb) / 2, Y(8.1), 0.22, 0.105); dm((pa + pb) / 2, Y(11.5), 0.22, 0.105); dm((pa + pb) / 2, Y(14.95), 0.22, 0.105); } }
  // ---- ground storey: stone piers over the upper piers, dark glass between, deep awning
  for (const [F, Lf, ya] of fronts) {
    const { bays, piers } = lay.get(F), top = (u) => ya(u) - 0.1;
    const lastP = piers.length - 1;
    piers.forEach(([a, b], i) => { const e = (i === 0 || i === lastP) ? 0 : 0.2; M.box(stone, F, a + e, b - e, 0, 0.14, gAt(F, (a + b) / 2) - 0.3, top((a + b) / 2)); });   // interior piers narrowed to match the photo
    for (const [a0, b0] of bays) {
      const a = a0 - (a0 > 0.01 ? 0.2 : 0), b = b0 + (b0 < Lf - 0.01 ? 0.2 : 0), n = 2, w = (b - a - 0.35 * (n - 1)) / n;
      for (let k = 0; k < n; k++) { const s0 = a + k * (w + 0.35), s1 = s0 + w, g0 = gAt(F, (s0 + s1) / 2), sill = Math.max(Yd + 0.5, g0 + 0.6) - (g0 > Yd ? 0 : 0), tp = ya((s0 + s1) / 2) - 0.2;
        M.quad(shopG, P3(F, s0, 0.03, sill), P3(F, s1, 0.03, sill), P3(F, s1, 0.03, tp), P3(F, s0, 0.03, tp), nOf(F));
        M.box(plinth, F, s0, s1, 0, 0.1, g0 - 0.3, g0 + 0.3, { top: false }); M.box(stone, F, s0, s1, 0, 0.1, g0 + 0.3, sill, { top: false });
        if (k < n - 1) M.box(stone, F, s1, s1 + 0.35, 0, 0.14, g0 - 0.3, top(s1)); } }
  }
  { const [a, b] = lay.get(FD).bays[1], c = (a + b) / 2, g0 = gAt(FD, c);   // entrance recess: a dark panel, no signs
    M.quad(doorK, P3(FD, c - 0.9, 0.06, g0 + 0.1), P3(FD, c + 0.9, 0.06, g0 + 0.1), P3(FD, c + 0.9, 0.06, yaD(c) - 0.25), P3(FD, c - 0.9, 0.06, yaD(c) - 0.25), nOf(FD)); }
  { const d = 2.8, A0 = FD.w(0, d), Ac = [V4[0] + d * (FD.v[0] + FE.v[0]), V4[1] + d * (FD.v[1] + FE.v[1])], A2 = FE.w(LE, d);
    const chain = [A0, Ac, A2], wall = [V3, V4, V0], ya = [yaD(0), Y(3.4), yaE(LE)], nn = [nOf(FD), nOf(FE)], Q = (p, y) => [p[0], y, p[1]];
    for (let i = 0; i < 2; i++) { const a = chain[i], b = chain[i + 1], wa = wall[i], wb = wall[i + 1];
      M.quad(fasc, Q(a, ya[i]), Q(b, ya[i + 1]), Q(b, ya[i + 1] + 1.0), Q(a, ya[i] + 1.0), nn[i]);
      M.quad(awTop, Q(wa, ya[i] + 1.0), Q(wb, ya[i + 1] + 1.0), Q(b, ya[i + 1] + 1.0), Q(a, ya[i] + 1.0), [0, 1, 0]);
      M.quad(soff, Q(wa, ya[i]), Q(wb, ya[i + 1]), Q(b, ya[i + 1]), Q(a, ya[i]), [0, -1, 0]); }
    M.quad(fasc, Q(V3, ya[0]), Q(A0, ya[0]), Q(A0, ya[0] + 1.0), Q(V3, ya[0] + 1.0), [-ud[0], 0, -ud[1]]); M.quad(fasc, Q(A2, ya[2]), Q(V0, ya[2]), Q(V0, ya[2] + 1.0), Q(A2, ya[2] + 1.0), [ue[0], 0, ue[1]]); }
  return { key, name, ids, M };
}

// ---- L137: Pioneer House (166 Edward St, OSM 140806953, labelled with a retail name and numbered 168 in OSM; listed on the Brisbane heritage register per Wikipedia "Edward Street, Brisbane"; no date asserted).
// [P] Commons "Pioneer House at 166 Edward Street, Brisbane, Queensland" 01/02: a five-level face-brick building, narrow (10.7 m) Edward frontage SE of Invicta House. Ground storey of dark shopfronts under a continuous dark awning;
// above it two narrow windows over herringbone brick panels flank a wide four-light window group per floor with dark spandrel panels between floors; a dark painted parapet with a hood-moulded frieze plaque (left blank) at the top.
// Heights [M] from the photos (+-1 m): awning soffit 3.4, sills 5.2/8.6/11.9/15.0, parapet top 18.0 above the footpath at the Invicta end (L135's 16 m guess was too low: Invicta's top stands only ~1-1.7 m over it in both photos).
// [I] the plain SE party wall (162 Edward St, 2 levels) and the SW rear wall with a few small sashes: no photo shows them. Edward front continues Invicta's front plane (shared vertex), so the awnings meet at the same height.
function pioneerHouse(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const brick = KEYS.brick('#683c2c'), pierK = KEYS.brick('#70483a'), herr = KEYS.brick('#5c3a2e'), rearK = KEYS.brick('#5f3f31'), dark = KEYS.render('#37383c'), hoodK = KEYS.matte('#2f3135');
  const fasc = KEYS.matte('#3a2e28'), awTop = KEYS.roofM('#2e2c2a'), soff = KEYS.matte('#2a2c2e'), gl = 'glass_window|' + snap('#2c363c'), sash = KEYS.matte('#1c1c20'), plinth = KEYS.matte('#3c3a36');
  const shopG = KEYS.dark, shopBack = KEYS.matte('#1c2228'), roofK = KEYS.roofM('#5a5550'), doorK = KEYS.matte('#101418'), pipe = KEYS.matte('#101012');
  const R = (byId.get(140806953) || [])[0], key = 'pioneer_house', name = 'Pioneer House (166 Edward St)';
  if (R) ids.add(R.id);
  if (!R || R.ring.length !== 5) return { key, name, ids, M };
  const ring = R.ring, [V0, V1, V2, V3, V4] = ring, dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ud = norm2([V4[0] - V3[0], V4[1] - V3[1]]), FD = frame(V3, ud), LD = dist(V3, V4);      // Edward front, u from the SE end toward Invicta
  const f0 = norm2([V1[0] - V0[0], V1[1] - V0[1]]), F0 = frame(V0, f0), L0 = dist(V0, V1);       // SW rear wall
  const f1 = norm2([V2[0] - V1[0], V2[1] - V1[1]]), F1 = frame(V1, f1), L1 = dist(V1, V2);
  const f2 = norm2([V3[0] - V2[0], V3[1] - V2[1]]), F2 = frame(V2, f2), L2 = dist(V2, V3);       // SE party wall with 162
  const gAt = (F, u) => { const q = F.w(u, 0); return G(q[0], q[1]); };
  const Yd = gAt(FD, LD) + 0.1, Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, TOP = 18.0;
  const kP = (gAt(FD, LD) - gAt(FD, 0)) / LD, yaP = (u) => Yd + 3.4 + kP * (u - LD);              // awning soffit follows the footpath, meets Invicta's at u = LD
  // ---- shell
  M.box(shopBack, FD, 0, LD, -0.4, 0, base, Y(3.4) + 0.5, { top: false });
  M.box(brick, FD, 0, LD, -0.4, 0, Y(3.4) + 0.5, Y(TOP), { top: false });
  M.cap(roofK, ring, Y(TOP) - 0.02, true);
  M.quad(rearK, P3(F0, 0, 0, base), P3(F0, L0, 0, base), P3(F0, L0, 0, Y(TOP)), P3(F0, 0, 0, Y(TOP)), nOf(F0));
  M.quad(rearK, P3(F1, 0, 0, Y(7.4)), P3(F1, L1, 0, Y(7.4)), P3(F1, L1, 0, Y(TOP)), P3(F1, 0, 0, Y(TOP)), nOf(F1));
  M.quad(rearK, P3(F2, 0, 0, Y(7.4)), P3(F2, L2, 0, Y(7.4)), P3(F2, L2, 0, Y(TOP)), P3(F2, 0, 0, Y(TOP)), nOf(F2));
  for (const [F, Lf] of [[F0, L0], [F1, L1], [F2, L2]]) M.box(dark, F, 0, Lf, -0.3, 0.1, Y(TOP), Y(TOP + 0.25));
  for (const u of [1.8, 4.2, 6.6, 9.0]) for (const h of [4.0, 7.4, 10.8, 14.2]) { M.arch(sash, P3(F0, u, 0, Y(h) - 0.04), F0.u, F0.v, 0.94, 1.38, 'flat', 0.02); M.arch(gl, P3(F0, u, 0, Y(h)), F0.u, F0.v, 0.82, 1.3, 'flat', 0.05); }
  // ---- Edward front above the awning, u from the SE end
  const S = [5.2, 8.6, 11.9, 15.0], HT = [7.2, 10.4, 13.7, 16.8];
  M.box(dark, FD, 0, LD, -0.4, 0.05, Y(16.8), Y(TOP), { top: false });                             // dark painted parapet
  M.box(pierK, FD, 0, 1.4, 0, 0.1, Y(3.9), Y(16.8), { top: false }); M.box(pierK, FD, 2.5, 3.75, 0, 0.1, Y(3.9), Y(16.8), { top: false });
  M.box(pierK, FD, 7.65, 8.8, 0, 0.1, Y(3.9), Y(16.8), { top: false }); M.box(pierK, FD, 9.8, LD, 0, 0.1, Y(3.9), Y(16.8), { top: false });
  const win = (u, w, s, hgt, nl) => { const lw = w / nl;
    for (let i = 0; i < nl; i++) { const c = u - w / 2 + lw * (i + 0.5);
      M.arch(sash, P3(FD, c, 0, Y(s) - 0.05), FD.u, FD.v, lw + 0.1, hgt + 0.1, 'flat', 0.02);
      M.arch(gl, P3(FD, c, 0, Y(s)), FD.u, FD.v, lw - 0.04, hgt, 'flat', 0.05);
      glBars(M, sash, P3(FD, c, 0, Y(s)), FD.u, FD.v, lw - 0.04, hgt, 0, 1, 0.07, 0.04, hgt); } };
  for (let r = 0; r < 4; r++) {
    const s = S[r], hgt = HT[r] - s;
    for (const cu of [1.95, 9.3]) { win(cu, 0.92, s, hgt, 2);
      M.box(sash, FD, cu - 0.55, cu + 0.55, 0, 0.1, Y(s) - 0.12, Y(s) - 0.05);
      M.quad(herr, P3(FD, cu - 0.55, 0.012, Y(s - 0.9)), P3(FD, cu + 0.55, 0.012, Y(s - 0.9)), P3(FD, cu + 0.55, 0.012, Y(s - 0.1)), P3(FD, cu - 0.55, 0.012, Y(s - 0.1)), nOf(FD)); }
    win(5.675, 3.45, s, hgt, 4);
    M.box(sash, FD, 3.95, 7.4, 0, 0.1, Y(s + hgt * 0.7) - 0.03, Y(s + hgt * 0.7) + 0.05);             // transom
    if (r < 3) for (const [a, b] of [[3.75, 7.65]]) M.box(hoodK, FD, a, b, 0, 0.2, Y(HT[r] + 0.05), Y(HT[r] + 0.23));
    if (r < 3) { if (r === 0) { M.quad(dark, P3(FD, 3.75, 0.04, Y(7.4)), P3(FD, 7.65, 0.04, Y(7.4)), P3(FD, 7.65, 0.04, Y(8.5)), P3(FD, 3.75, 0.04, Y(8.5)), nOf(FD)); }
      else { const lo = r === 1 ? 10.6 : 13.9, hi = r === 1 ? 11.8 : 14.9; M.quad(dark, P3(FD, 3.75, 0.04, Y(lo)), P3(FD, 7.65, 0.04, Y(lo)), P3(FD, 7.65, 0.04, Y(hi)), P3(FD, 3.75, 0.04, Y(hi)), nOf(FD)); } }
  }
  M.quad(KEYS.matte('#3a3c40'), P3(FD, 4.6, 0.06, Y(7.65)), P3(FD, 6.75, 0.06, Y(7.65)), P3(FD, 6.75, 0.06, Y(8.25)), P3(FD, 4.6, 0.06, Y(8.25)), nOf(FD));   // blank plaque
  M.box(dark, FD, 3.7, 7.65, 0, 0.08, Y(16.8), Y(17.3));                                           // blank frieze plaque
  for (const u of [0.45, 10.3]) { M.box(pipe, FD, u - 0.05, u + 0.05, 0, 0.1, Y(3.4), Y(16.4)); M.box(pipe, FD, u - 0.15, u + 0.15, 0, 0.2, Y(15.9), Y(16.5)); }
  // ---- ground storey: plinth, dark glass, dark mullions, door recess, awning
  { const g = (u) => gAt(FD, u), top = (u) => yaP(u) - 0.1, bays = [[0.3, 4.3], [7.3, 10.4]];
    for (const [a0, b0] of bays) { const n = 2, w = (b0 - a0 - 0.2 * (n - 1)) / n;
      for (let k = 0; k < n; k++) { const s0 = a0 + k * (w + 0.2), s1 = s0 + w, g0 = g((s0 + s1) / 2), sill = g0 + 0.45, tp = yaP((s0 + s1) / 2) - 0.2;
        M.quad(shopG, P3(FD, s0, 0.03, sill), P3(FD, s1, 0.03, sill), P3(FD, s1, 0.03, tp), P3(FD, s0, 0.03, tp), nOf(FD));
        M.box(plinth, FD, s0, s1, 0, 0.1, g0 - 0.3, sill, { top: false });
        if (k < n - 1) M.box(sash, FD, s1, s1 + 0.2, 0, 0.1, g0 - 0.3, top(s1)); } }
    M.box(sash, FD, 0, 0.3, 0, 0.12, g(0) - 0.3, top(0)); M.box(sash, FD, 4.3, 4.6, 0, 0.12, g(4.3) - 0.3, top(4.3)); M.box(sash, FD, 7.0, 7.3, 0, 0.12, g(7.0) - 0.3, top(7.0)); M.box(sash, FD, 10.4, LD, 0, 0.12, g(10.4) - 0.3, top(10.4));
    M.quad(doorK, P3(FD, 4.6, 0.06, g(4.6) + 0.05), P3(FD, 7.0, 0.06, g(7.0) + 0.05), P3(FD, 7.0, 0.06, yaP(7.0) - 0.25), P3(FD, 4.6, 0.06, yaP(4.6) - 0.25), nOf(FD)); }
  { const d = 2.8, A0 = FD.w(0, d), A1 = FD.w(LD, d), Q = (p, y) => [p[0], y, p[1]], ya0 = yaP(0), ya1 = yaP(LD);
    M.quad(fasc, Q(A0, ya0), Q(A1, ya1), Q(A1, ya1 + 1.0), Q(A0, ya0 + 1.0), nOf(FD));
    M.quad(awTop, Q(V3, ya0 + 1.0), Q(V4, ya1 + 1.0), Q(A1, ya1 + 1.0), Q(A0, ya0 + 1.0), [0, 1, 0]);
    M.quad(soff, Q(V3, ya0), Q(V4, ya1), Q(A1, ya1), Q(A0, ya0), [0, -1, 0]);
    M.quad(fasc, Q(V3, ya0), Q(A0, ya0), Q(A0, ya0 + 1.0), Q(V3, ya0 + 1.0), [-ud[0], 0, -ud[1]]); }
  return { key, name, ids, M };
}

// ---- L139: Henry Box & Son Coachbuilders Building, former (104 Edward St, OSM 124476474; Brisbane City Council Heritage Register entry 276 per Wikipedia "Edward Street, Brisbane"; no date or architect asserted; the OSM name is a tenant, not used).
// [P] Commons "104 Edward Street former Henry Box & Son - Coachbuilders Building, Brisbane" and "102-104 Edward Street": a narrow (6.9 m) two-storey rendered Italianate front, ~7.2 m to the parapet, squeezed between a 5-level brick neighbour (106) and a glass tower (100 Edward).
// Ground storey: three round-arched openings with moulded archivolts and dark keystone brackets between rusticated piers; string course; first floor a central round-headed window in a rusticated archivolt flanked by two architraved flat-headed windows;
// bracketed frieze and a projecting cornice under a low parapet. [M] heights from the photo (+-0.4 m). [I] the plain side wall (only a thin shaded strip is visible) and its cornice return. No signage, awning or lettering modelled.
function henryBoxBuilding(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const wall = KEYS.render('#bcb8ae'), trim = KEYS.render('#cac6bb'), rough = KEYS.render('#c3beb1'), soffK = KEYS.matte('#a09c92'), shadK = KEYS.matte('#7a766d');
  const frameK = KEYS.matte('#2a2622'), gl = 'glass_window|' + snap('#2c363c'), backK = KEYS.matte('#14141a'), roofK = KEYS.roofM('#6a6762');
  const archK = KEYS.render('#d9d5c9'), ringK = KEYS.matte('#4e4a42'), grooveK = KEYS.matte('#6a665c'), barK = KEYS.matte('#55504a');   // [L144] stronger archivolt / shadow ring / pier groove contrast
  const R = (byId.get(124476474) || [])[0], key = 'henry_box_building', name = 'Henry Box & Son Coachbuilders Building, former (104 Edward St)';
  if (R) ids.add(R.id);
  if (!R || R.ring.length !== 5) return { key, name, ids, M };
  const ring = R.ring, [V0, V1, V2, V3, V4] = ring, dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const FD = frame(V3, norm2([V4[0] - V3[0], V4[1] - V3[1]])), LD = dist(V3, V4);               // Edward front, u from the south end
  const FS = frame(V2, norm2([V3[0] - V2[0], V3[1] - V2[1]])), LS = dist(V2, V3);               // south side wall (exposed: the tower stands behind the front plane)
  const gAt = (F, u) => { const q = F.w(u, 0); return G(q[0], q[1]); };
  const Yd = gAt(FD, LD) + 0.1, Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, TOP = 7.2, g = (u) => gAt(FD, u) + 0.08;
  // ---- shell: front wall slab, flat roof, side wall
  M.box(wall, FD, 0, LD, -0.4, 0, base, Y(TOP), { top: false });
  M.cap(roofK, ring, Y(TOP) - 0.02, true);
  M.quad(wall, P3(FS, 0, 0, base), P3(FS, LS, 0, base), P3(FS, LS, 0, Y(TOP)), P3(FS, 0, 0, Y(TOP)), nOf(FS));
  // ---- cornice: shelf, bracketed frieze, projecting cornice with mid-grey soffit, parapet
  M.box(trim, FD, 0, LD, 0, 0.12, Y(6.3), Y(6.45));
  M.box(wall, FD, 0, LD, -0.4, 0.05, Y(6.45), Y(6.85), { top: false });
  for (const u of [0.2, 1.55, 2.8, 4.1, 5.35, 6.7]) {
    if (u < 0.5 || u > 6.4) M.box(trim, FD, u - 0.07, u + 0.07, 0.05, 0.17, Y(6.5), Y(6.8));
    else for (const d of [-0.14, 0.14]) M.box(trim, FD, u + d - 0.05, u + d + 0.05, 0.05, 0.17, Y(6.5), Y(6.8));
  }
  M.box(trim, FD, -0.1, LD + 0.1, 0, 0.3, Y(6.85), Y(7.05), { top: false });
  M.quad(soffK, P3(FD, -0.1, 0, Y(6.85) - 0.004), P3(FD, LD + 0.1, 0, Y(6.85) - 0.004), P3(FD, LD + 0.1, 0.3, Y(6.85) - 0.004), P3(FD, -0.1, 0.3, Y(6.85) - 0.004), [0, -1, 0]);
  M.box(wall, FD, 0, LD, -0.4, 0.05, Y(7.05), Y(TOP));
  M.box(trim, FS, 0, LS, 0, 0.3, Y(6.85), Y(7.05), { top: false });                              // cornice return along the south wall
  M.quad(soffK, P3(FS, 0, 0, Y(6.85) - 0.004), P3(FS, LS, 0, Y(6.85) - 0.004), P3(FS, LS, 0.3, Y(6.85) - 0.004), P3(FS, 0, 0.3, Y(6.85) - 0.004), [0, -1, 0]);
  M.box(trim, FD, 0, LD, 0, 0.1, Y(2.85), Y(3.05));                                              // string course
  for (const [a, b] of [[0, 0.45], [LD - 0.45, LD]]) M.box(trim, FD, a, b, 0, 0.06, Y(3.05), Y(6.3));   // quoin strips
  // ---- ground storey: three round arches with archivolt, shadow ring, dark glazed opening, keystone bracket; rusticated piers
  const arches = [[1.25, 1.2], [3.45, 1.55], [5.65, 1.2]];
  for (const [uc, w] of arches) {
    const y0 = g(uc);
    M.arch(archK, P3(FD, uc, 0, y0 - 0.05), FD.u, FD.v, w + 0.5, 2.6 + 0.3, 'round', 0.02);
    M.arch(ringK, P3(FD, uc, 0, y0 - 0.05), FD.u, FD.v, w + 0.26, 2.6 + 0.12, 'round', 0.035);
    M.arch(backK, P3(FD, uc, 0, y0), FD.u, FD.v, w, 2.6, 'round', 0.05);
    M.arch(BOX_INT, P3(FD, uc, 0, y0), FD.u, FD.v, w - 0.16, 2.5, 'round', 0.07);
    glBars(M, barK, P3(FD, uc, 0, y0), FD.u, FD.v, w - 0.16, 2.0, 1, 1, 0.14, 0.05, 2.0);   // off 0.14 clears the night glow overlay (0.12)
    M.box(shadK, FD, uc - 0.175, uc + 0.175, 0, 0.1, Y(2.5), Y(2.95));
  }
  for (const [a, b] of [[0, 0.45], [2.05, 2.47], [4.43, 4.85], [6.45, LD]]) {
    for (let h = 0.35; h < 1.9; h += 0.35) M.box(grooveK, FD, a, b, 0, 0.04, g((a + b) / 2) + h - 0.03, g((a + b) / 2) + h + 0.04, { top: false });
    M.box(trim, FD, a, b, 0, 0.05, g((a + b) / 2) + 1.9, g((a + b) / 2) + 2.0);                   // impost
  }
  // ---- first floor: central round-headed window in a voussoir archivolt, rough panel under the sill, two architraved flat-headed windows
  const cu = LD / 2;
  M.quad(rough, P3(FD, cu - 0.75, 0.012, Y(3.05)), P3(FD, cu + 0.75, 0.012, Y(3.05)), P3(FD, cu + 0.75, 0.012, Y(3.9)), P3(FD, cu - 0.75, 0.012, Y(3.9)), nOf(FD));
  M.arch(frameK, P3(FD, cu, 0, Y(3.95) - 0.04), FD.u, FD.v, 1.6, 1.84, 'round', 0.03);
  M.arch(gl, P3(FD, cu, 0, Y(3.95)), FD.u, FD.v, 1.45, 1.8, 'round', 0.06);
  M.box(frameK, FD, cu - 0.025, cu + 0.025, 0, 0.1, Y(3.95), Y(5.0)); M.box(frameK, FD, cu - 0.75, cu + 0.75, 0, 0.1, Y(4.7), Y(4.76));
  M.box(trim, FD, cu - 0.8, cu + 0.8, 0, 0.12, Y(3.85), Y(3.95));                                // sill
  { const yc = Y(5.025), r0 = 0.8, r1 = 1.25, N = 10;
    for (let i = 0; i < N; i++) { const a0 = Math.PI * i / N, a1 = Math.PI * (i + 1) / N, p = (a, r) => P3(FD, cu + Math.cos(a) * r, 0.03, yc + Math.sin(a) * r);
      M.quad(i % 2 ? rough : trim, p(a0, r0), p(a0, r1), p(a1, r1), p(a1, r0), nOf(FD)); }
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const y = Y(3.95) + k * 0.36, u0 = cu + s * 0.8, u1 = cu + s * 1.25; M.box(k % 2 ? trim : rough, FD, Math.min(u0, u1), Math.max(u0, u1), 0, 0.05, y, y + (k === 2 ? 0.1 : 0.34)); }
    M.box(trim, FD, cu - 0.22, cu + 0.22, 0, 0.12, Y(6.0), Y(6.3)); }                              // keystone
  for (const uc of [1.45, 5.45]) {
    M.arch(frameK, P3(FD, uc, 0, Y(3.85) - 0.06), FD.u, FD.v, 1.0, 1.42, 'flat', 0.03);
    M.arch(gl, P3(FD, uc, 0, Y(3.85)), FD.u, FD.v, 0.87, 1.3, 'flat', 0.06);
    M.box(frameK, FD, uc - 0.02, uc + 0.02, 0, 0.1, Y(3.85), Y(5.15)); M.box(frameK, FD, uc - 0.45, uc + 0.45, 0, 0.1, Y(4.45), Y(4.5));
    for (const s of [-1, 1]) M.box(trim, FD, uc + s * 0.55 - 0.075, uc + s * 0.55 + 0.075, 0, 0.07, Y(3.7), Y(5.35), { top: false });
    M.box(trim, FD, uc - 0.7, uc + 0.7, 0, 0.09, Y(5.2), Y(5.4)); M.box(trim, FD, uc - 0.3, uc + 0.3, 0, 0.1, Y(5.4), Y(5.8));
    M.box(trim, FD, uc - 0.65, uc + 0.65, 0, 0.12, Y(3.7), Y(3.8)); M.box(trim, FD, uc - 0.45, uc + 0.45, 0, 0.08, Y(3.55), Y(3.7));
  }
  return { key, name, ids, M };
}

// ---- L142: Heckelmanns Building (171 Elizabeth St, OSM 128686899, labelled 169 in OSM; QHR 600104, listed 1992 per Wikipedia "Heckelmanns Building").
// [S] Stombuco 1884, rebuilt after the Dec 1890 fire in 1891 on the original foundations and ground-floor facade; 66 ft frontage; two identical three-bay sections (central bay narrower),
// arched ground storey with pilasters and a broad central arched door, fluted giant pilasters over two upper floors, heavy cornice, an ornate pediment with urns over each section's central bay.
// [P] Commons "Heckelmanns Building, Brisbane, 2019" / "2015 - 1": cream stucco. Heights [M] from the photos (+-0.8 m). Pediment initials and date are left blank. [I] side/rear walls plain.
function heckelmannsBuilding(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const wallK = KEYS.render('#b0a78a'), trim = KEYS.render('#bcb398'), shade = KEYS.matte('#8e8468'), lite = KEYS.render('#c4bb9c'), gnd = KEYS.render('#a8a08a');
  const fasc = KEYS.matte('#262e2a'), plinth = KEYS.matte('#2c2c30'), doorK = KEYS.matte('#101418'), roofK = KEYS.roofM('#5a5550'), warm = KEYS.matte('#4a3a28');
  const gl = 'glass_window|' + snap('#2c363c'), sash = KEYS.matte('#1c1c20');
  const R = (byId.get(128686899) || [])[0], key = 'heckelmanns_building', name = 'Heckelmanns Building (171 Elizabeth St)';
  if (R) ids.add(R.id);
  if (!R || R.ring.length !== 4) return { key, name, ids, M };
  const ring = R.ring, [V0, V1, V2, V3] = ring, dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const F = frame(V3, norm2([V0[0] - V3[0], V0[1] - V3[1]])), LF = dist(V3, V0), nF = nOf(F);          // Elizabeth front, u from the NE end
  const F0 = frame(V0, norm2([V1[0] - V0[0], V1[1] - V0[1]])), L0 = dist(V0, V1);                      // SW side wall
  const F1 = frame(V1, norm2([V2[0] - V1[0], V2[1] - V1[1]])), L1 = dist(V1, V2);                      // rear wall on the lane
  const F2 = frame(V2, norm2([V3[0] - V2[0], V3[1] - V2[1]])), L2 = dist(V2, V3);                      // NE party wall
  const gAt = (Fr, u) => { const q = Fr.w(u, 0); return G(q[0], q[1]); };
  let gmax = -1e9; for (let u = 0; u <= LF + 1e-6; u += 1) gmax = Math.max(gmax, gAt(F, u));
  const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, TOP = 15.4;
  // ---- shell
  M.box(wallK, F, 0, LF, -0.4, 0, base, Y(TOP), { top: false });
  M.cap(roofK, ring, Y(TOP) - 0.02, true);
  { const ins = (Fr, Lf, y0) => M.quad(wallK, P3(Fr, 0, -0.03, y0), P3(Fr, Lf, -0.03, y0), P3(Fr, Lf, -0.03, Y(TOP)), P3(Fr, 0, -0.03, Y(TOP)), nOf(Fr));
    ins(F0, L0, Y(9.8)); ins(F2, L2, Y(13.5)); ins(F1, L1, base);
    for (const [Fr, Lf] of [[F0, L0], [F1, L1], [F2, L2]]) M.box(trim, Fr, 0, Lf, -0.3, 0.12, Y(TOP), Y(TOP + 0.25));
    for (const [r0, r1] of [[3.3, 5.1], [8.4, 10.2], [11.6, 13.4]]) for (const u of [2.6, 7.6, 12.6, 17.6]) {      // plain sashes on the lane side
      M.arch(trim, P3(F1, u, 0, Y(r0) - 0.08), F1.u, F1.v, 1.2, r1 - r0 + 0.16, 'flat', 0.02); M.arch(gl, P3(F1, u, 0, Y(r0)), F1.u, F1.v, 1.0, r1 - r0, 'flat', 0.05); } }
  // ---- front: pilasters, bays
  const PU = [0.3, 3.6, 6.3, 9.9, 13.5, 16.2, LF - 0.3], NARROW = new Set([1, 4]);
  const win = (uc, w, sill, h) => {
    M.arch(trim, P3(F, uc, 0, Y(sill) - 0.1), F.u, F.v, w + 0.34, h + 0.3, 'flat', 0.02);
    M.arch(warm, P3(F, uc, 0, Y(sill)), F.u, F.v, w, h, 'flat', 0.04);
    M.arch(gl, P3(F, uc, 0, Y(sill)), F.u, F.v, w, h, 'flat', 0.07);
    glBars(M, trim, P3(F, uc, 0, Y(sill)), F.u, F.v, w, h, 1, 1, 0.17, 0.06, h);   // off 0.17: above the 0.12 night glow overlay so the mullions stay visible
    M.box(trim, F, uc - w / 2 - 0.2, uc + w / 2 + 0.2, 0, 0.15, Y(sill) - 0.14, Y(sill));
    M.box(trim, F, uc - w / 2 - 0.2, uc + w / 2 + 0.2, 0, 0.16, Y(sill + h) + 0.1, Y(sill + h) + 0.3);
  };
  // plinth, ground pilasters with capitals
  PU.forEach((uc, i) => { const g = gAt(F, uc), e = (i === 0 || i === PU.length - 1) ? 0.27 : 0.25, a = Math.max(0, uc - e), b = Math.min(LF, uc + e);
    M.box(plinth, F, a - 0.05, b + 0.05, 0, 0.2, g - 0.3, g + 0.6);
    M.box(gnd, F, a, b, 0, 0.16, g + 0.6, Y(5.2), { top: false });
    M.box(gnd, F, a - 0.08, b + 0.08, 0, 0.24, Y(5.0), Y(5.4)); });
  // dark fascia, cream baluster zone
  M.box(fasc, F, 0, LF, -0.3, 0.1, Y(5.4), Y(6.6));
  const XG = meshSet(), XC = [0.02, 0.026, 0.022];                                                          // [L144] faint night tint so the dark fascia reads dark green-grey, not pitch black (street-light spill)
  XG.quad('x', P3(F, 0.02, 0.118, Y(5.45)), P3(F, LF - 0.02, 0.118, Y(5.45)), P3(F, LF - 0.02, 0.118, Y(6.55)), P3(F, 0.02, 0.118, Y(6.55)), nF);
  const xglow = { pos: XG.out.get('x').pos.slice(), col: XG.out.get('x').pos.map((_, i) => XC[i % 3]) };
  M.box(trim, F, 0, LF, 0, 0.1, Y(6.6), Y(7.6));
  M.box(trim, F, 0, LF, 0, 0.22, Y(7.5), Y(7.6));
  for (let i = 0; i < PU.length - 1; i++) {
    const a = PU[i] + 0.3, b = PU[i + 1] - 0.3, w = b - a;
    M.quad(shade, P3(F, a, 0.105, Y(6.75)), P3(F, b, 0.105, Y(6.75)), P3(F, b, 0.105, Y(7.4)), P3(F, a, 0.105, Y(7.4)), nF);
    const n = Math.max(6, Math.round(w / 0.3)); for (let k = 0; k < n; k++) { const u = a + 0.12 + (w - 0.24) * k / (n - 1); M.quad(lite, P3(F, u - 0.045, 0.12, Y(6.8)), P3(F, u + 0.045, 0.12, Y(6.8)), P3(F, u + 0.045, 0.12, Y(7.35)), P3(F, u - 0.045, 0.12, Y(7.35)), nF); } }
  // ground storey openings
  for (let i = 0; i < PU.length - 1; i++) {
    const a = PU[i], b = PU[i + 1], c = (a + b) / 2, top = Y(4.8);
    if (NARROW.has(i)) {                                                                                    // broad arched door, dark panel with a glazed fanlight (no sign)
      const g = gAt(F, c), w = 1.9, y0 = g + 0.12;
      M.arch(gnd, P3(F, c, 0, y0 - 0.05), F.u, F.v, w + 0.5, top - y0 + 0.2, 'round', 0.03);
      M.arch(warm, P3(F, c, 0, y0), F.u, F.v, w, top - y0, 'round', 0.05);
      M.arch(doorK, P3(F, c, 0, y0), F.u, F.v, w - 0.1, Y(3.2) - y0, 'flat', 0.08);
      M.arch(HECK_INT, P3(F, c, 0, Y(3.25)), F.u, F.v, w - 0.1, top - Y(3.25) - 0.05, 'round', 0.08);
      glBars(M, trim, P3(F, c, 0, Y(3.25)), F.u, F.v, w - 0.1, top - Y(3.25) - 0.05, 3, 1, 0.17, 0.05, 0.55);
      M.box(plinth, F, c - w / 2 - 0.1, c + w / 2 + 0.1, 0, 0.12, g - 0.3, g + 0.1);
    } else for (const s of [-1, 1]) {                                                                    // two arched windows; glazed to the ground in the SW half
      const uc = c + s * 0.82, g = gAt(F, uc), w = 1.2, y0 = (c < 9.9) ? g + 0.9 : g + 0.15;
      M.arch(gnd, P3(F, uc, 0, y0 - 0.1), F.u, F.v, w + 0.4, top - y0 + 0.3, 'round', 0.03);
      M.arch(warm, P3(F, uc, 0, y0), F.u, F.v, w, top - y0, 'round', 0.05);
      M.arch(HECK_INT, P3(F, uc, 0, y0), F.u, F.v, w - 0.04, top - y0 - 0.04, 'round', 0.08);
      glBars(M, trim, P3(F, uc, 0, y0), F.u, F.v, w - 0.04, top - y0 - 0.04, 1, 2, 0.17, 0.05, top - y0 - 0.04 - w / 2);
      M.box(plinth, F, uc - w / 2 - 0.2, uc + w / 2 + 0.2, 0, 0.12, g - 0.3, (c < 9.9) ? g + 0.5 : g + 0.06);
      if (c < 9.9) M.box(gnd, F, uc - w / 2 - 0.15, uc + w / 2 + 0.15, 0, 0.14, g + 0.5, y0);
    }
  }
  // upper floors: fluted giant pilasters with capitals, paired / single sashes
  PU.forEach((uc, i) => { const e = (i === 0 || i === PU.length - 1) ? 0.27 : 0.25, a = Math.max(0, uc - e), b = Math.min(LF, uc + e);
    for (const [y0, y1] of [[7.6, 9.8], [10.9, 13.4]]) {
      M.box(trim, F, a, b, 0, 0.18, Y(y0), Y(y1), { top: false });
      for (const f of [-0.12, 0, 0.12]) M.quad(shade, P3(F, uc + f - 0.025, 0.185, Y(y0 + 0.2)), P3(F, uc + f + 0.025, 0.185, Y(y0 + 0.2)), P3(F, uc + f + 0.025, 0.185, Y(y1 - 0.2)), P3(F, uc + f - 0.025, 0.185, Y(y1 - 0.2)), nF);
      M.box(trim, F, a - 0.07, b + 0.07, 0, 0.26, Y(y1) - 0.2, Y(y1)); M.box(trim, F, a - 0.05, b + 0.05, 0, 0.23, Y(y0), Y(y0) + 0.15); } });
  for (let i = 0; i < PU.length - 1; i++) {
    const c = (PU[i] + PU[i + 1]) / 2;
    for (const [sill, h] of [[7.6 + 0.2, 2.0], [10.9 + 0.1, 2.2]]) {
      if (NARROW.has(i)) win(c, 1.1, sill, h); else for (const s of [-1, 1]) win(c + s * 0.78, 0.95, sill, h);
    }
  }
  // string course between the floors
  M.box(trim, F, 0, LF, 0, 0.28, Y(10.3), Y(10.65));
  M.box(shade, F, 0, LF, 0, 0.1, Y(9.85), Y(10.3), { top: false });
  // [L144] relief: lozenge panels on the mid-height frieze, a console bracket over each pilaster in the entablature frieze, a raised lower-floor architrave band
  for (let i = 0; i < PU.length - 1; i++) { const a = PU[i] + 0.4, b = PU[i + 1] - 0.4, n = Math.max(2, Math.round((b - a) / 0.55));
    for (let k = 0; k < n; k++) { const u = a + (b - a) * (k + 0.5) / n, y = Y(10.075); M.fan(lite, [P3(F, u - 0.17, 0.115, y), P3(F, u, 0.115, y - 0.13), P3(F, u + 0.17, 0.115, y), P3(F, u, 0.115, y + 0.13)], nF); } }
  PU.forEach((uc) => { M.box(lite, F, uc - 0.15, uc + 0.15, 0.06, 0.17, Y(13.8), Y(14.28)); M.box(trim, F, uc - 0.2, uc + 0.2, 0.06, 0.2, Y(14.22), Y(14.3)); });
  M.box(lite, F, 0, LF, 0.1, 0.18, Y(7.6), Y(7.72));
  // entablature: architrave, frieze with foliage panels, dentils, projecting cornice, parapet
  M.box(trim, F, 0, LF, 0, 0.14, Y(13.4), Y(13.75));
  M.box(wallK, F, 0, LF, 0, 0.06, Y(13.75), Y(14.3));
  for (let i = 0; i < PU.length - 1; i++) { const a = PU[i] + 0.4, b = PU[i + 1] - 0.4;
    M.quad(shade, P3(F, a, 0.065, Y(13.85)), P3(F, b, 0.065, Y(13.85)), P3(F, b, 0.065, Y(14.22)), P3(F, a, 0.065, Y(14.22)), nF);
    M.quad(lite, P3(F, a + 0.1, 0.08, Y(13.9)), P3(F, b - 0.1, 0.08, Y(13.9)), P3(F, b - 0.1, 0.08, Y(14.17)), P3(F, a + 0.1, 0.08, Y(14.17)), nF); }
  for (let u = 0.2; u < LF - 0.1; u += 0.4) M.box(trim, F, u, u + 0.2, 0, 0.2, Y(14.3), Y(14.5), { top: false });
  M.box(trim, F, -0.05, LF + 0.05, 0, 0.5, Y(14.5), Y(14.9));
  M.quad(shade, P3(F, -0.05, 0, Y(14.5) - 0.004), P3(F, LF + 0.05, 0, Y(14.5) - 0.004), P3(F, LF + 0.05, 0.5, Y(14.5) - 0.004), P3(F, -0.05, 0.5, Y(14.5) - 0.004), [0, -1, 0]);
  M.box(trim, F, 0, LF, 0, 0.12, Y(14.9), Y(TOP + 0.2));
  for (let i = 0; i < PU.length - 1; i++) { const a = PU[i] + 0.4, b = PU[i + 1] - 0.4; if (NARROW.has(i)) continue;
    M.quad(shade, P3(F, a, 0.125, Y(15.0)), P3(F, b, 0.125, Y(15.0)), P3(F, b, 0.125, Y(15.3)), P3(F, a, 0.125, Y(15.3)), nF); }
  // pediments over the central bays [L144, Commons 2019/2015 photos]: a tall attic block with a blank cartouche panel and console wings, a moulded segmental hood and an urn finial,
  // rising ~2 m over the parapet; plus an urn at each end and at the party-wall break. Initials/date in the real tympanum are left blank.
  const P0 = Y(TOP + 0.2);
  const urn = (u, y, k = 1) => {                                                                          // stepped urn: foot, belly, neck, lip, finial
    M.box(trim, F, u - 0.26 * k, u + 0.26 * k, 0.02, 0.34, y, y + 0.22 * k); M.box(trim, F, u - 0.17 * k, u + 0.17 * k, 0.08, 0.28, y + 0.22 * k, y + 0.42 * k);
    M.box(trim, F, u - 0.27 * k, u + 0.27 * k, 0.03, 0.33, y + 0.42 * k, y + 0.7 * k); M.box(trim, F, u - 0.12 * k, u + 0.12 * k, 0.1, 0.26, y + 0.7 * k, y + 0.86 * k);
    M.box(trim, F, u - 0.22 * k, u + 0.22 * k, 0.05, 0.31, y + 0.86 * k, y + 0.98 * k); M.box(trim, F, u - 0.08 * k, u + 0.08 * k, 0.12, 0.24, y + 0.98 * k, y + 1.2 * k); };
  for (const [c, hw] of [[4.95, 1.95], [14.85, 1.95]]) {
    const yb = P0 + 1.0, rise = 1.05, N = 10;                                                             // block top / hood spring, hood rise
    const arc = (k, d, v, y0 = yb) => { const o = []; for (let j = 0; j <= N; j++) { const x = -hw * k + 2 * hw * k * j / N; o.push(P3(F, c + x, v, y0 + d * (1 - (x / (hw * k)) * (x / (hw * k))))); } return o; };
    M.box(trim, F, c - hw - 0.15, c + hw + 0.15, 0, 0.3, Y(TOP), P0 + 0.1);                                  // base plinth on the parapet
    M.box(wallK, F, c - hw, c + hw, 0, 0.26, P0 + 0.1, yb);                                                // attic block
    M.box(trim, F, c - hw - 0.08, c + hw + 0.08, 0, 0.33, yb - 0.14, yb);                                  // block cornice / hood springing
    M.quad(shade, P3(F, c - hw + 0.3, 0.265, P0 + 0.25), P3(F, c + hw - 0.3, 0.265, P0 + 0.25), P3(F, c + hw - 0.3, 0.265, yb - 0.25), P3(F, c - hw + 0.3, 0.265, yb - 0.25), nF);   // recessed panel
    M.box(trim, F, c - hw + 0.22, c - hw + 0.34, 0.26, 0.31, P0 + 0.2, yb - 0.2); M.box(trim, F, c + hw - 0.34, c + hw - 0.22, 0.26, 0.31, P0 + 0.2, yb - 0.2);   // panel jambs
    { const o = []; for (let j = 0; j < 12; j++) { const a = j / 12 * Math.PI * 2; o.push(P3(F, c + Math.cos(a) * 0.62, 0.3, (P0 + yb) / 2 + 0.04 + Math.sin(a) * 0.3)); } M.fan(lite, o, nF);   // blank oval cartouche
      const o2 = []; for (let j = 0; j < 12; j++) { const a = j / 12 * Math.PI * 2; o2.push(P3(F, c + Math.cos(a) * 0.4, 0.315, (P0 + yb) / 2 + 0.04 + Math.sin(a) * 0.17)); } M.fan(shade, o2, nF); }
    for (const sg of [-1, 1]) { const u0 = c + sg * (hw + 0.08), u1 = c + sg * (hw + 0.85), q = (u, y, v = 0.22) => P3(F, u, v, y);                  // console wing: sloped scroll to the parapet
      M.fan(trim, [q(u0, P0), q(u1, P0), q(u1 - sg * 0.12, P0 + 0.22), q(u0 + sg * 0.12, yb - 0.1), q(u0, yb - 0.1)], nF);
      M.quad(trim, q(u0, yb - 0.1, 0.22), q(u0 + sg * 0.12, yb - 0.1, 0.22), q(u0 + sg * 0.12, yb - 0.1, 0), q(u0, yb - 0.1, 0), [0, 1, 0]);
      M.quad(trim, q(u1 - sg * 0.12, P0 + 0.22, 0.22), q(u0 + sg * 0.12, yb - 0.1, 0.22), q(u0 + sg * 0.12, yb - 0.1, 0.02), q(u1 - sg * 0.12, P0 + 0.22, 0.02), [0, 1, 0.3]);
      M.box(lite, F, Math.min(u0, u1) + 0.15, Math.max(u0, u1) - 0.15, 0.22, 0.26, P0, P0 + 0.12);
      urn(c + sg * (hw + 0.62), P0 + 0.12, 0.62); }
    const rimO = arc(1.0, rise, 0.33), rimI = arc(0.86, rise * 0.8, 0.33, yb + 0.06), bk = arc(1.0, rise, 0.0);                       // hood rim (moulded) and tympanum
    for (let j = 0; j < N; j++) { M.quad(trim, rimO[j], rimO[j + 1], rimI[j + 1], rimI[j], nF); M.quad(trim, rimO[j], rimO[j + 1], bk[j + 1], bk[j], [0, 1, 0]); }
    M.fan(shade, rimI.map((p) => [p[0], p[1], p[2] - 0.04]), nF);
    { const sh = []; for (let j = 0; j <= 8; j++) { const a = Math.PI * j / 8; sh.push(P3(F, c + Math.cos(a) * 0.62, 0.31, yb + 0.12 + Math.sin(a) * 0.5)); } M.fan(lite, sh, nF);             // blank scallop relief
      for (let j = 1; j < 8; j++) { const a = Math.PI * j / 8; M.quad(shade, P3(F, c, 0.318, yb + 0.12), P3(F, c + Math.cos(a) * 0.6 + 0.015, 0.318, yb + 0.12 + Math.sin(a) * 0.48), P3(F, c + Math.cos(a) * 0.6 - 0.015, 0.318, yb + 0.12 + Math.sin(a) * 0.48), P3(F, c, 0.318, yb + 0.14), nF); } }
    M.box(trim, F, c - 0.3, c + 0.3, 0.08, 0.33, yb + rise - 0.02, yb + rise + 0.2);                          // crest block
    urn(c, yb + rise + 0.18, 0.8);
  }
  for (const u of [0.35, 9.9, LF - 0.35]) urn(u, Y(TOP + 0.2), 1.0);
  return { key, name, ids, M, xglow };
}

function taraHouse(L, byId) {
  // [L148] Tara House (Irish Club), 175-179 Elizabeth St: Richard Gailey 1878, QHR 600105 (listed 1992). Ten round-arched upper bays in two groups under an
  // entablature, balustraded parapet with two pedimented bays and three urns; modern shopfront and awning below. Current white-painted scheme (Commons 2019).
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const wallK = KEYS.render('#aeaca7'), trim = KEYS.render('#bab7b0'), lite = KEYS.render('#c4c1ba'), shade = KEYS.matte('#8c8983'), gnd = KEYS.render('#a9a7a1');
  const plinth = KEYS.matte('#2c2c30'), awn = KEYS.matte('#8a7a64'), mull = KEYS.matte('#1c1a18'), roofK = KEYS.roofM('#5a5550'), hwall = KEYS.render('#b0a78a'), SHOP_INT = KEYS.matte('#0e0b08');
  const R = (byId.get(128686898) || [])[0], key = 'tara_house', name = 'Tara House (175 Elizabeth St)';
  if (R) ids.add(R.id);
  if (!R || R.ring.length < 4) return { key, name, ids, M };
  let ring = R.ring; const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  { let bi = 0, bd = 1e9; ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], d = Math.hypot((p[0] + q[0]) / 2 - 591.49, (p[1] + q[1]) / 2 - 695.16); if (d < bd) { bd = d; bi = i; } });   // the Elizabeth St front edge
    ring = ring.map((_, i) => ring[(i + bi + 1) % ring.length]); }                                           // rotate so ring[n-1] -> ring[0] is the front
  const n = ring.length, V5 = ring[n - 1], V0 = ring[0];
  const F = frame(V5, norm2([V0[0] - V5[0], V0[1] - V5[1]])), LF = dist(V5, V0), nF = nOf(F);                // u from the NE end (photo left) to the Heckelmanns end
  const gAt = (u) => { const q = F.w(u, 0); return G(q[0], q[1]); };
  let gmax = -1e9; for (let u = 0; u <= LF + 1e-6; u += 1) gmax = Math.max(gmax, gAt(u));
  const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, TOP = 11.4;
  const sgn = Math.sign(area2(ring));
  // ---- shell: front wall, NE return, rear, NE party wall (the SW party wall is Heckelmanns' side)
  M.quad(wallK, P3(F, 0, 0, base), P3(F, LF, 0, base), P3(F, LF, 0, Y(TOP)), P3(F, 0, 0, Y(TOP)), nF);
  for (let i = 1; i < n - 1; i++) { const a = ring[i], b = ring[(i + 1) % n], l = dist(a, b), nn = [sgn * (b[1] - a[1]) / l, 0, -sgn * (b[0] - a[0]) / l];
    M.quad(wallK, [a[0], base, a[1]], [b[0], base, b[1]], [b[0], Y(TOP), b[1]], [a[0], Y(TOP), a[1]], nn); }
  M.cap(roofK, ring, Y(TOP) - 0.02, true);
  { // fill the missing Heckelmanns NE party wall above Tara's roof (its own quad starts at its Y(13.5)); same colour, 5 cm proud of that quad, facing NE
    const H = (byId.get(128686899) || [])[0];
    if (H && H.ring.length === 4) { const [h0, h1, h2, h3] = H.ring, hF = frame(h3, norm2([h0[0] - h3[0], h0[1] - h3[1]])), hL = dist(h3, h0);
      let hg = -1e9; for (let u = 0; u <= hL + 1e-6; u += 1) { const q = hF.w(u, 0); hg = Math.max(hg, G(q[0], q[1])); }
      const yTop = hg + 0.1 + 13.5 + 0.1, a = V0, b = ring[1], l = dist(a, b), o = [-sgn * (b[1] - a[1]) / l * -0.02, 0, sgn * (b[0] - a[0]) / l * -0.02];   // 2 cm toward Tara
      const nn = [-sgn * (b[1] - a[1]) / l, 0, sgn * (b[0] - a[0]) / l];                                                                   // faces into Tara (NE)
      M.quad(hwall, [a[0] + o[0], Y(TOP) - 0.3, a[1] + o[2]], [b[0] + o[0], Y(TOP) - 0.3, b[1] + o[2]], [b[0] + o[0], yTop, b[1] + o[2]], [a[0] + o[0], yTop, a[1] + o[2]], nn); } }
  // ---- ground storey: stone piers + plinth, glazed panes (dark matte interior) between bronze mullions, level tan awning
  M.quad(gnd, P3(F, 0, 0.05, gAt(0) - 0.3), P3(F, LF, 0.05, gAt(LF) - 0.3), P3(F, LF, 0.05, Y(4.4)), P3(F, 0, 0.05, Y(4.4)), nF);
  for (const [a, b] of [[0, 0.9], [LF - 1.1, LF]]) { M.box(plinth, F, a, b, 0, 0.12, Math.min(gAt(a), gAt(b)) - 0.3, Y(2.8), { top: false }); }
  const MU = [0.9, 4.0, 7.1, 10.2, 13.3, 16.4, LF - 1.1];
  for (let i = 0; i < MU.length - 1; i++) { const a = MU[i] + 0.07, b = MU[i + 1] - 0.07, c = (a + b) / 2, g = gAt(c), y0 = g + 0.5, y1 = Y(2.75), w = b - a;
    M.box(plinth, F, a - 0.07, b + 0.07, 0, 0.1, g - 0.3, y0, { top: false });
    M.arch(SHOP_INT, P3(F, c, 0, y0), F.u, F.v, w, y1 - y0, 'flat', 0.06);   // unlit dark matte (not in the glow profile: the big panes read as flat yellow slabs at night)
    glBars(M, mull, P3(F, c, 0, y0), F.u, F.v, w, y1 - y0, 1, 1, 0.17, 0.07, y1 - y0);
    if (i === 2 || i === 3) { const dc = i === 2 ? b - 0.9 : a + 0.9; glBars(M, mull, P3(F, dc, 0, y0), F.u, F.v, 1.6, y1 - y0, 2, 0, 0.17, 0.07); } }
  for (const u of MU) M.box(mull, F, u - 0.07, u + 0.07, 0, 0.14, Math.min(gAt(u) - 0.1, Y(0)), Y(2.8), { top: false });
  { const a = 0.3, b = LF - 0.3, d = 1.2, ap = (u, v, y) => P3(F, u, v, y);                                  // awning: fascia box, sloping top, light underside
    M.box(awn, F, a, b, d - 0.1, d, Y(2.8), Y(3.35), { top: false });
    M.quad(awn, ap(a, d, Y(3.35)), ap(b, d, Y(3.35)), ap(b, 0, Y(3.6)), ap(a, 0, Y(3.6)), [F.v[0] * 0.2, 1, F.v[1] * 0.2]);
    M.quad(trim, ap(a, d - 0.1, Y(2.8)), ap(b, d - 0.1, Y(2.8)), ap(b, 0, Y(3.0)), ap(a, 0, Y(3.0)), [0, -1, 0]);
    for (const [u, s] of [[a, -1], [b, 1]]) M.fan(awn, [ap(u, 0, Y(3.0)), ap(u, d - 0.1, Y(2.8)), ap(u, d, Y(2.8)), ap(u, d, Y(3.35)), ap(u, 0, Y(3.6))], [F.u[0] * s, 0, F.u[1] * s]); }
  // ---- upper storey geometry in u (symmetric about LF/2)
  const WU = [1.8, 3.45, 5.5, 7.75, 9.4, 11.2, 12.85, 15.1, 17.15, 18.8], PU = [0.5, 4.2, 6.7, 10.3, 13.9, 16.4, LF - 0.5];
  // lunettes above the awning (dark flat-bottomed semi-discs), thin lintel + recessed frieze + string cornice
  for (const uc of WU) { M.arch(trim, P3(F, uc, 0, Y(3.5)), F.u, F.v, 1.3, 0.7, 'round', 0.06); M.arch(TARA_INT, P3(F, uc, 0, Y(3.55)), F.u, F.v, 1.05, 0.55, 'round', 0.08); }
  M.box(trim, F, 0, LF, 0, 0.1, Y(4.3), Y(4.4));
  M.quad(shade, P3(F, 0.2, 0.06, Y(4.4)), P3(F, LF - 0.2, 0.06, Y(4.4)), P3(F, LF - 0.2, 0.06, Y(4.9)), P3(F, 0.2, 0.06, Y(4.9)), nF);
  M.box(trim, F, 0, LF, 0, 0.26, Y(4.9), Y(5.2));
  // dado with pierced-circle panels, sill course
  M.box(trim, F, 0, LF, 0, 0.06, Y(5.2), Y(5.9), { top: false });
  for (const uc of WU) { M.quad(shade, P3(F, uc - 0.55, 0.07, Y(5.3)), P3(F, uc + 0.55, 0.07, Y(5.3)), P3(F, uc + 0.55, 0.07, Y(5.7)), P3(F, uc - 0.55, 0.07, Y(5.7)), nF);
    for (const k of [-0.3, 0, 0.3]) { const o = []; for (let j = 0; j < 8; j++) { const t = j / 8 * Math.PI * 2; o.push(P3(F, uc + k + Math.cos(t) * 0.12, 0.085, Y(5.5) + Math.sin(t) * 0.12)); } M.fan(lite, o, nF); }
    M.box(trim, F, uc - 0.7, uc + 0.7, 0, 0.16, Y(5.84), Y(5.95)); }
  // ten arched windows: archivolt, recessed reveal, dark curtained interior, glazing bar
  for (const uc of WU) {
    M.arch(trim, P3(F, uc, 0, Y(5.9)), F.u, F.v, 1.65, 3.1, 'round', 0.05);
    M.arch(shade, P3(F, uc, 0, Y(5.95)), F.u, F.v, 1.25, 2.75, 'round', 0.07);
    M.arch(TARA_INT, P3(F, uc, 0, Y(5.95)), F.u, F.v, 0.95, 2.55, 'round', 0.1);
    glBars(M, mull, P3(F, uc, 0, Y(5.95)), F.u, F.v, 0.95, 2.55, 1, 1, 0.17, 0.05, 2.55 - 0.475);
    M.box(lite, F, uc - 0.2, uc + 0.2, 0, 0.2, Y(9.0), Y(9.3)); }
  // fluted pilasters with capitals
  PU.forEach((uc, i) => { const e = (i === 0 || i === PU.length - 1) ? 0.275 : 0.225, a = Math.max(0, uc - e), b = Math.min(LF, uc + e);
    M.box(trim, F, a, b, 0, 0.17, Y(5.95), Y(9.0), { top: false });
    for (const f of [-0.1, 0.1]) M.quad(shade, P3(F, uc + f - 0.025, 0.175, Y(6.15)), P3(F, uc + f + 0.025, 0.175, Y(6.15)), P3(F, uc + f + 0.025, 0.175, Y(8.8)), P3(F, uc + f - 0.025, 0.175, Y(8.8)), nF);
    M.box(trim, F, Math.max(0, a - 0.04), Math.min(LF, b + 0.04), 0, 0.2, Y(5.95), Y(6.15));
    M.box(trim, F, Math.max(0, a - 0.07), Math.min(LF, b + 0.07), 0, 0.24, Y(9.0), Y(9.3)); });
  // entablature: architrave, frieze (shade panels, console over each pilaster), dentils, projecting cornice
  M.box(trim, F, 0, LF, 0, 0.14, Y(9.4), Y(9.85));
  M.box(wallK, F, 0, LF, 0, 0.07, Y(9.85), Y(10.15));
  for (let i = 0; i < PU.length - 1; i++) { const a = PU[i] + 0.3, b = PU[i + 1] - 0.3; M.quad(shade, P3(F, a, 0.075, Y(9.9)), P3(F, b, 0.075, Y(9.9)), P3(F, b, 0.075, Y(10.1)), P3(F, a, 0.075, Y(10.1)), nF); }
  PU.forEach((uc) => M.box(lite, F, Math.max(0, uc - 0.14), Math.min(LF, uc + 0.14), 0, 0.17, Y(9.85), Y(10.15)));
  for (let u = 0.1; u < LF - 0.2; u += 0.35) M.box(trim, F, u, u + 0.18, 0, 0.2, Y(10.15), Y(10.35), { top: false });
  M.box(trim, F, 0, LF, 0, 0.4, Y(10.35), Y(10.7));
  M.quad(shade, P3(F, 0, 0, Y(10.35) - 0.004), P3(F, LF, 0, Y(10.35) - 0.004), P3(F, LF, 0.4, Y(10.35) - 0.004), P3(F, 0, 0.4, Y(10.35) - 0.004), [0, -1, 0]);
  // balustrade, end and centre posts, three urns
  const PED = [5.45, LF - 5.45], inPed = (u) => PED.some((c) => Math.abs(u - c) < 1.6);
  M.box(trim, F, 0, LF, 0.04, 0.3, Y(10.7), Y(10.85));
  M.box(trim, F, 0, LF, 0.04, 0.3, Y(11.2), Y(11.38));
  M.quad(shade, P3(F, 0.9, 0.12, Y(10.85)), P3(F, LF - 0.9, 0.12, Y(10.85)), P3(F, LF - 0.9, 0.12, Y(11.2)), P3(F, 0.9, 0.12, Y(11.2)), nF);
  for (let u = 1.1; u < LF - 1.0; u += 0.28) if (!inPed(u) && Math.abs(u - LF / 2) > 0.5) M.quad(lite, P3(F, u - 0.06, 0.16, Y(10.85)), P3(F, u + 0.06, 0.16, Y(10.85)), P3(F, u + 0.06, 0.16, Y(11.2)), P3(F, u - 0.06, 0.16, Y(11.2)), nF);
  for (const [a, b] of [[0, 0.9], [LF / 2 - 0.5, LF / 2 + 0.5], [LF - 0.9, LF]]) M.box(trim, F, a, b, 0.02, 0.32, Y(10.7), Y(11.38));
  const urn = (u, y, k) => {
    M.box(trim, F, u - 0.26 * k, u + 0.26 * k, 0.02, 0.34, y, y + 0.22 * k); M.box(trim, F, u - 0.17 * k, u + 0.17 * k, 0.08, 0.28, y + 0.22 * k, y + 0.42 * k);
    M.box(trim, F, u - 0.27 * k, u + 0.27 * k, 0.03, 0.33, y + 0.42 * k, y + 0.7 * k); M.box(trim, F, u - 0.12 * k, u + 0.12 * k, 0.1, 0.26, y + 0.7 * k, y + 0.86 * k);
    M.box(trim, F, u - 0.22 * k, u + 0.22 * k, 0.05, 0.31, y + 0.86 * k, y + 0.98 * k); M.box(trim, F, u - 0.08 * k, u + 0.08 * k, 0.12, 0.24, y + 0.98 * k, y + 1.2 * k); };
  for (const u of [0.45, LF / 2, LF - 0.45]) urn(u, Y(TOP - 0.02) + 0.0, 1.0);
  // pedimented bays: attic block with a blank recessed panel, geison, triangular pediment with raking moulding and a blank tympanum
  for (const c of PED) {
    const y0 = Y(11.58), apex = Y(12.5), hw = 1.5, q = (u, v, y) => P3(F, u, v, y);
    M.box(trim, F, c - 1.35, c + 1.35, 0, 0.26, Y(10.7), Y(11.4), { bottom: false });
    M.quad(shade, q(c - 1.0, 0.27, Y(10.82)), q(c + 1.0, 0.27, Y(10.82)), q(c + 1.0, 0.27, Y(11.3)), q(c - 1.0, 0.27, Y(11.3)), nF);
    M.quad(lite, q(c - 0.6, 0.28, Y(10.95)), q(c + 0.6, 0.28, Y(10.95)), q(c + 0.6, 0.28, Y(11.17)), q(c - 0.6, 0.28, Y(11.17)), nF);
    M.box(trim, F, c - hw - 0.1, c + hw + 0.1, 0, 0.34, Y(11.4), y0);
    M.tri(shade, q(c - hw + 0.25, 0.14, y0), q(c + hw - 0.25, 0.14, y0), q(c, 0.14, apex - 0.28), nF);
    for (const s of [-1, 1]) { const o0 = q(c + s * (hw + 0.1), 0.34, y0), o1 = q(c, 0.34, apex + 0.05), i0 = q(c + s * (hw - 0.3), 0.34, y0), i1 = q(c, 0.34, apex - 0.3);
      M.quad(trim, o0, o1, i1, i0, nF);
      M.quad(trim, q(c + s * (hw + 0.1), 0.0, y0), q(c, 0.0, apex + 0.05), o1, o0, [-s * (apex - y0) * F.u[0] * 0.3, 1, -s * (apex - y0) * F.u[1] * 0.3]); }
    M.box(trim, F, c - 0.22, c + 0.22, 0.04, 0.3, apex - 0.1, apex + 0.3); }
  return { key, name, ids, M };
}

function mooneysBuilding(L, byId) {
  // [L150] Mooneys Building, 130-132 Mary St: F. D. G. Stanley, built 1883 for William Mooney, QHR 600130. Two storeys over a basement, two symmetrical portions of three
  // round-arched bays, rendered banded facade with pilasters, keystones, rosettes, an urn-topped parapet and a triangular pediment over each portion; unrendered porphyry side
  // walls, gabled roofs. Colours and proportions read off the Commons photos (dusk frontal, SW obliques). Name plate and lettering left blank.
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const wallK = KEYS.render('#b4b0a2'), trim = KEYS.render('#c4bfb0'), lite = KEYS.render('#cfcabb'), shade = KEYS.matte('#8e8a7c'), buff = KEYS.render('#a6936a');
  const dado = KEYS.matte('#4a372c'), doorK = KEYS.matte('#33221a'), roofK = KEYS.roofM('#5a5550'), stone = KEYS.render('#74594a'), brick = KEYS.render('#6a3f32'), sashK = KEYS.matte('#1c1c20');
  const R = (byId.get(49748167) || [])[0], key = 'mooneys_building', name = 'Mooneys Building (130-132 Mary St)';
  if (R) ids.add(R.id);
  if (!R || R.ring.length < 6) return { key, name, ids, M };
  const ring = R.ring, dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const fr = (i) => { const a = ring[i], b = ring[(i + 1) % ring.length]; return [frame(a, norm2([b[0] - a[0], b[1] - a[1]])), dist(a, b)]; };
  const [F, LF] = fr(1), nF = nOf(F), [F2, L2] = fr(2);                                                    // Mary St front, lane (east) wall
  const gAt = (Fr, u) => { const q = Fr.w(u, 0); return G(q[0], q[1]); };
  let gmax = -1e9; for (let u = 0; u <= LF + 1e-6; u += 1) gmax = Math.max(gmax, gAt(F, u));
  const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, TOP = 9.6;
  // ---- shell
  M.box(wallK, F, 0, LF, -0.4, 0, base, Y(TOP), { top: false });
  M.cap(roofK, ring, Y(TOP) - 0.02, true);
  for (let i = 0; i < ring.length; i++) { if (i === 1) continue; const [Fr, Lf] = fr(i), k = i === 2 ? stone : wallK;
    M.quad(k, P3(Fr, 0, -0.03, base), P3(Fr, Lf, -0.03, base), P3(Fr, Lf, -0.03, Y(TOP)), P3(Fr, 0, -0.03, Y(TOP)), nOf(Fr)); }
  M.box(trim, F2, 0, L2, -0.3, 0.1, Y(TOP), Y(TOP + 0.25));
  for (const u of [3.6, 8.3, 13.0, 17.7, 22.4, 27.0]) for (const [s0, h] of [[1.8, 2.5], [5.8, 2.1]]) {                // coursed porphyry lane wall: arched openings, brick heads
    M.arch(brick, P3(F2, u, 0, Y(s0) - 0.1), F2.u, F2.v, 1.5, h + 0.25, 'round', 0.02); M.arch(MOONEY_INT, P3(F2, u, 0, Y(s0)), F2.u, F2.v, 1.1, h, 'round', 0.05); }
  const gab = [];
  for (const [v0, v1] of [[-8.2, 0], [-16.4, -8.2]]) gab.push(...M.gable(roofK, F2, 0.4, L2 - 1.0, v0, v1, Y(TOP), Y(TOP) + 1.5, 0.15));
  for (const t of gab) M.tri(wallK, t[0], t[1], t[2], [F2.u[0], 0, F2.u[1]]);
  // ---- front
  const BC = [2.05, 4.1, 6.15, 10.25, 12.3, 14.35], PIL = [[0.55, 0.4], [3.075, 0.15], [5.125, 0.15], [8.2, 0.45], [11.275, 0.15], [13.325, 0.15], [LF - 0.55, 0.4]];
  for (let k = 0; k < 8; k++) { const a = k * LF / 8, b = (k + 1) * LF / 8, g = gAt(F, (a + b) / 2);                       // dado and buff plinth following the footpath
    M.box(dado, F, a, b, 0, 0.06, g - 0.3, Y(0.65)); M.box(buff, F, a, b, 0, 0.04, Y(0.65), Y(1.6)); }
  for (const u of [3.0, 13.4]) for (const s of [-0.6, 0.6]) M.arch(shade, P3(F, u + s, 0, gAt(F, u) - 0.1), F.u, F.v, 0.7, 0.35, 'round', 0.08);   // vent grilles
  M.box(trim, F, 0, LF, 0, 0.12, Y(1.6), Y(1.8));
  M.box(trim, F, 0, LF, 0, 0.14, Y(4.85), Y(5.2));
  PIL.forEach(([uc, e]) => { const a = uc - e, b = uc + e;
    M.box(trim, F, a, b, 0, 0.16, Y(1.8), Y(8.15), { top: false });
    for (const y of [4.55, 8.0]) M.box(lite, F, a - 0.08, b + 0.08, 0, 0.24, Y(y), Y(y + 0.3)); });
  const opening = (uc, w, sill, crown, door) => {
    const h = crown - sill;
    M.arch(trim, P3(F, uc, 0, Y(sill) - 0.1), F.u, F.v, w + 0.5, h + 0.45, 'round', 0.03);                      // archivolt, full width
    M.arch(shade, P3(F, uc, 0, Y(sill)), F.u, F.v, w + 0.12, h + 0.06, 'round', 0.06);
    M.arch(MOONEY_INT, P3(F, uc, 0, Y(sill)), F.u, F.v, w, h, 'round', 0.08);
    glBars(M, sashK, P3(F, uc, 0, Y(sill)), F.u, F.v, w, h, 1, 1, 0.17, 0.06, h - w / 2);
    M.box(lite, F, uc - 0.2, uc + 0.2, 0.03, 0.2, Y(crown) + 0.3, Y(crown) + 0.62);                              // keystone
    M.box(trim, F, uc - w / 2 - 0.2, uc + w / 2 + 0.2, 0, 0.15, Y(sill) - 0.14, Y(sill));
  };
  for (const c of BC) {
    if (c === 12.3) {                                                                                         // door: timber leaves, dark round fanlight, stone step
      const w = 1.6, g = gAt(F, c);
      M.arch(trim, P3(F, c, 0, Y(0.1)), F.u, F.v, w + 0.5, 4.5, 'round', 0.03);
      M.arch(shade, P3(F, c, 0, Y(0.15)), F.u, F.v, w + 0.12, 4.1, 'round', 0.06);
      M.arch(doorK, P3(F, c, 0, Y(0.15)), F.u, F.v, w, 2.85, 'flat', 0.1);
      M.arch(MOONEY_INT, P3(F, c, 0, Y(3.05)), F.u, F.v, w, 1.2, 'round', 0.1);
      glBars(M, sashK, P3(F, c, 0, Y(3.05)), F.u, F.v, w, 1.2, 3, 0, 0.17, 0.05, 0.6);
      M.box(lite, F, c - 0.2, c + 0.2, 0.03, 0.2, Y(4.55), Y(4.87));
      M.box(buff, F, c - w / 2 - 0.3, c + w / 2 + 0.3, 0, 0.5, g - 0.3, Y(0.05));
    } else opening(c, 1.15, 1.8, 4.25);
    opening(c, 1.15, 5.8, 7.9);
  }
  // entablature: frieze with rosettes, modillion band, cornice, blocking course with shade panels
  M.box(wallK, F, 0, LF, 0, 0.06, Y(8.15), Y(8.55));
  for (const [uc] of PIL) { const o = []; for (let j = 0; j < 10; j++) { const a = j / 10 * Math.PI * 2; o.push(P3(F, uc + Math.cos(a) * 0.17, 0.12, Y(8.35) + Math.sin(a) * 0.17)); } M.fan(lite, o, nF); }
  for (let u = 0.2; u < LF - 0.1; u += 0.4) M.box(trim, F, u, u + 0.2, 0, 0.3, Y(8.55), Y(8.8), { top: false });
  M.box(lite, F, -0.05, LF + 0.05, 0, 0.45, Y(8.8), Y(9.0));
  M.box(trim, F, 0, LF, 0, 0.15, Y(9.0), Y(TOP + 0.1));
  for (let i = 0; i < PIL.length - 1; i++) { const a = PIL[i][0] + PIL[i][1] + 0.25, b = PIL[i + 1][0] - PIL[i + 1][1] - 0.25; if (b - a < 0.5) continue;
    M.quad(shade, P3(F, a, 0.155, Y(9.15)), P3(F, b, 0.155, Y(9.15)), P3(F, b, 0.155, Y(9.45)), P3(F, a, 0.155, Y(9.45)), nF); }
  const urn = (u, y, k = 1) => {
    M.box(trim, F, u - 0.26 * k, u + 0.26 * k, 0.02, 0.34, y, y + 0.22 * k); M.box(trim, F, u - 0.17 * k, u + 0.17 * k, 0.08, 0.28, y + 0.22 * k, y + 0.42 * k);
    M.box(trim, F, u - 0.27 * k, u + 0.27 * k, 0.03, 0.33, y + 0.42 * k, y + 0.7 * k); M.box(trim, F, u - 0.12 * k, u + 0.12 * k, 0.1, 0.26, y + 0.7 * k, y + 0.86 * k);
    M.box(trim, F, u - 0.22 * k, u + 0.22 * k, 0.05, 0.31, y + 0.86 * k, y + 0.98 * k); M.box(trim, F, u - 0.08 * k, u + 0.08 * k, 0.12, 0.24, y + 0.98 * k, y + 1.2 * k); };
  for (const u of [0.3, 8.2, LF - 0.3]) { M.box(trim, F, u - 0.3, u + 0.3, 0.02, 0.4, Y(TOP + 0.1), Y(10.2)); urn(u, Y(10.2), 1.2); }
  for (const c of [4.1, 12.3]) {                                                                              // big triangular pediments, ~2 m over the parapet, blank tympanum
    const hw = 1.7, y0 = Y(10.0), apex = Y(11.7), q = (u, v, y) => P3(F, u, v, y);
    M.box(trim, F, c - hw - 0.1, c + hw + 0.1, 0, 0.3, Y(TOP + 0.1), y0);
    M.quad(shade, q(c - hw + 0.3, 0.31, Y(9.85)), q(c + hw - 0.3, 0.31, Y(9.85)), q(c + hw - 0.3, 0.31, Y(9.98)), q(c - hw + 0.3, 0.31, Y(9.98)), nF);
    M.tri(shade, q(c - hw + 0.3, 0.14, y0 + 0.06), q(c + hw - 0.3, 0.14, y0 + 0.06), q(c, 0.14, apex - 0.35), nF);
    for (const s of [-1, 1]) { const o0 = q(c + s * (hw + 0.1), 0.3, y0), o1 = q(c, 0.3, apex + 0.05), i0 = q(c + s * (hw - 0.3), 0.3, y0), i1 = q(c, 0.3, apex - 0.35);
      M.quad(trim, o0, o1, i1, i0, nF);
      M.quad(trim, q(c + s * (hw + 0.1), 0, y0), q(c, 0, apex + 0.05), o1, o0, [-s * (apex - y0) * F.u[0] * 0.3, 1, -s * (apex - y0) * F.u[1] * 0.3]); }
    const o = []; for (let j = 0; j < 12; j++) { const a = j / 12 * Math.PI * 2; o.push(q(c + Math.cos(a) * 0.3, 0.2, y0 + 0.55 + Math.sin(a) * 0.3)); } M.fan(lite, o, nF);   // blank roundel
    M.box(trim, F, c - 0.2, c + 0.2, 0.05, 0.28, apex - 0.05, apex + 0.25);
  }
  return { key, name, ids, M };
}

function perkinsStorehouse(L, byId) {
  // [L152] Perkins & Co wine and spirit storehouse (Buzzards and Perkins Wine & Spirit Store), 138 Mary St, QHR 600131: c1901 (building erected by 1902), probably Richard Gailey.
  // Single-level rendered brick facade on a half-exposed stone basement: two near-identical symmetrical portions of three round-arched openings (middle one wider), triangular
  // pediments on moulded brackets over each middle opening, coursed ashlar-pattern plinth, string course, dentilled cornice. Lanes down both sides, plain brick rear. Name plate left blank.
  // Facade proportions measured from the Commons frontals (2019); the pediments are drawn slightly taller than measured so they read from street level. Rear depth/height are inferred.
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const wallK = KEYS.render('#b8b4a4'), trim = KEYS.render('#c8c3b2'), lite = KEYS.render('#d2cdbc'), plinK = KEYS.render('#aaa698'), shade = KEYS.matte('#8e8a7c');
  const sashK = KEYS.matte('#2a2018'), doorK = KEYS.matte('#2c2018'), darkK = KEYS.matte('#1a1511'), brick = KEYS.render('#6c4a3a'), roofK = KEYS.roofM('#5a5550');
  const R = (byId.get(49748188) || [])[0], key = 'perkins_storehouse_138', name = 'Perkins & Co Wine and Spirit Store (138 Mary St)';
  if (R) ids.add(R.id);
  if (!R || R.ring.length < 6) return { key, name, ids, M };
  const ring = R.ring, dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const fr = (i) => { const a = ring[i], b = ring[(i + 1) % ring.length]; return [frame(a, norm2([b[0] - a[0], b[1] - a[1]])), dist(a, b)]; };
  const [F, LF] = fr(1), nF = nOf(F), [F0, L0] = fr(0), [F2, L2] = fr(2);                                  // Mary St front, SW lane wall, NE side wall
  const gAt = (Fr, u) => { const q = Fr.w(u, 0); return G(q[0], q[1]); };
  let gmax = -1e9; for (let u = 0; u <= LF + 1e-6; u += 1) gmax = Math.max(gmax, gAt(F, u));
  const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, TOP = 6.4, PAR = 6.55, DR = 13;
  // ---- shell
  M.box(wallK, F, 0, LF, -0.4, 0, base, Y(PAR), { top: false });
  M.cap(roofK, ring, Y(TOP) - 0.02, true);
  const wallQuad = (Fr, a, b, k) => M.quad(k, P3(Fr, a, -0.03, base), P3(Fr, b, -0.03, base), P3(Fr, b, -0.03, Y(TOP)), P3(Fr, a, -0.03, Y(TOP)), nOf(Fr));
  wallQuad(F0, 0, L0 - DR, brick); wallQuad(F0, L0 - DR, L0, wallK);                                         // SW lane wall: render beside the front block, brick behind
  wallQuad(F2, 0, DR, wallK); wallQuad(F2, DR, L2, brick);                                                   // NE side wall
  for (const i of [3, 4, 5]) { const [Fr, Lf] = fr(i); wallQuad(Fr, 0, Lf, brick); }                         // rear faces; edges 6 and 7 are party walls (cap only)
  M.box(trim, F0, L0 - DR, L0, -0.25, 0.08, Y(TOP), Y(TOP + 0.15)); M.box(trim, F2, 0, DR, -0.25, 0.08, Y(TOP), Y(TOP + 0.15));
  for (let k = 0; k < 4; k++) { const d = 1.9 + k * 3.0;                                                       // square-headed lane openings
    M.arch(darkK, P3(F0, L0 - d, 0, Y(1.5)), F0.u, F0.v, 1.0, 1.7, 'flat', 0.05); M.arch(darkK, P3(F2, d, 0, Y(1.5)), F2.u, F2.v, 1.0, 1.7, 'flat', 0.05); }
  for (let d = 16.5; d < L0 - 1.5; d += 4.4) M.arch(darkK, P3(F0, L0 - d, 0, Y(1.6)), F0.u, F0.v, 1.5, 2.5, 'round', 0.05);   // shallow broad-arched rear openings
  for (const d of [16.5, 19.5]) M.arch(darkK, P3(F2, d, 0, Y(1.6)), F2.u, F2.v, 1.5, 2.5, 'round', 0.05);
  // ---- front: plinth, string course, vents
  M.box(plinK, F, 0, LF, 0, 0.08, base + 0.3, Y(1.8));
  for (const y of [1.17, 1.34, 1.55]) M.quad(shade, P3(F, 0, 0.085, Y(y - 0.015)), P3(F, LF, 0.085, Y(y - 0.015)), P3(F, LF, 0.085, Y(y + 0.015)), P3(F, 0, 0.085, Y(y + 0.015)), nF);
  M.box(trim, F, -0.04, LF + 0.04, 0, 0.14, Y(1.8), Y(1.92));
  const BC = [1.85, 4.12, 6.55, 9.93, 12.36, 14.63];
  for (const c of BC) { if (c === 12.36) continue; const vw = 1.3;                                           // barred basement vents
    M.box(shade, F, c - vw / 2 - 0.1, c + vw / 2 + 0.1, 0.08, 0.1, Y(0.2), Y(1.0));
    M.arch(darkK, P3(F, c, 0, Y(0.27)), F.u, F.v, vw, 0.66, 'flat', 0.115);
    glBars(M, sashK, P3(F, c, 0, Y(0.27)), F.u, F.v, vw, 0.66, 6, 0, 0.14, 0.05); }
  // ---- six round-arched openings and the door
  const bar = (u0, y0, u1, y1, bw, off) => { const dx = u1 - u0, dy = y1 - y0, l = Math.hypot(dx, dy), px = -dy / l * bw / 2, py = dx / l * bw / 2;
    M.quad(sashK, P3(F, u0 + px, off, Y(y0 + py)), P3(F, u1 + px, off, Y(y1 + py)), P3(F, u1 - px, off, Y(y1 - py)), P3(F, u0 - px, off, Y(y0 - py)), nF); };
  const fan = (c, w, spring, off) => { const r = w / 2; bar(c - r, spring, c + r, spring, 0.07, off);
    for (const a of [Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75]) bar(c, spring, c + Math.cos(a) * r * 0.97, spring + Math.sin(a) * r * 0.97, 0.05, off); };
  const opening = (c, w, crown) => {
    const sill = 2.3, h = crown - sill, spring = crown - w / 2;
    M.arch(trim, P3(F, c, 0, Y(sill) - 0.1), F.u, F.v, w + 0.5, h + 0.35, 'round', 0.03);                      // archivolt, full width
    M.arch(shade, P3(F, c, 0, Y(sill)), F.u, F.v, w + 0.12, h + 0.06, 'round', 0.06);
    M.arch(PERK_INT, P3(F, c, 0, Y(sill)), F.u, F.v, w, h, 'round', 0.08);
    glBars(M, sashK, P3(F, c, 0, Y(sill)), F.u, F.v, w, h, 3, 5, 0.17, 0.06, spring - sill);
    fan(c, w, spring, 0.18);
    M.box(lite, F, c - 0.14, c + 0.14, 0.03, 0.2, Y(crown) + 0.2, Y(crown) + 0.5);                              // keystone
    M.box(sashK, F, c - 0.1, c + 0.1, 0.03, 0.14, Y(crown) + 0.5, Y(crown) + 0.62);                             // small dark bracket
    M.box(sashK, F, c - w / 2 - 0.1, c + w / 2 + 0.1, 0, 0.18, Y(sill) - 0.1, Y(sill) + 0.02);                  // projecting sill slab
  };
  for (const c of BC) {
    if (c === 12.36) {                                                                                        // door: dark leaf, glazed fanlight
      const w = 1.5, crown = 4.65, spring = crown - w / 2;
      M.arch(trim, P3(F, c, 0, Y(0.1)), F.u, F.v, w + 0.5, crown + 0.2, 'round', 0.03);
      M.arch(shade, P3(F, c, 0, Y(0.15)), F.u, F.v, w + 0.12, crown - 0.12, 'round', 0.06);
      M.arch(doorK, P3(F, c, 0, Y(0.15)), F.u, F.v, w, spring - 0.15, 'flat', 0.1);
      for (const y of [0.9, 1.9]) M.box(sashK, F, c - w / 2 + 0.08, c + w / 2 - 0.08, 0.1, 0.14, Y(y), Y(y + 0.1));   // leaf rails
      M.arch(PERK_INT, P3(F, c, 0, Y(spring)), F.u, F.v, w, w / 2, 'round', 0.1);
      glBars(M, sashK, P3(F, c, 0, Y(spring)), F.u, F.v, w, w / 2, 3, 0, 0.17, 0.05, 0.4); fan(c, w, spring, 0.18);
      M.box(lite, F, c - 0.14, c + 0.14, 0.03, 0.2, Y(crown) + 0.2, Y(crown) + 0.5); M.box(sashK, F, c - 0.1, c + 0.1, 0.03, 0.14, Y(crown) + 0.5, Y(crown) + 0.62);
      M.box(plinK, F, c - w / 2 - 0.2, c + w / 2 + 0.2, 0, 0.45, base + 0.3, Y(0.05));                         // stone step
    } else opening(c, c === 4.12 ? 1.4 : 1.2, c === 4.12 ? 4.65 : 4.55);
  }
  // ---- entablature, pilaster tabs, parapet
  for (const c of [2.87, 5.37, 11.11, 13.61]) { M.box(trim, F, c - 0.25, c + 0.25, 0, 0.14, Y(3.95), Y(5.0), { top: false });
    for (const du of [-0.12, 0.12]) M.quad(shade, P3(F, c + du - 0.025, 0.145, Y(4.0)), P3(F, c + du + 0.025, 0.145, Y(4.0)), P3(F, c + du + 0.025, 0.145, Y(4.95)), P3(F, c + du - 0.025, 0.145, Y(4.95)), nF);
    M.box(lite, F, c - 0.3, c + 0.3, 0, 0.2, Y(4.95), Y(5.1)); }
  M.box(trim, F, 0, LF, 0, 0.1, Y(5.0), Y(5.2));                                                             // architrave
  M.box(wallK, F, 0, LF, 0, 0.05, Y(5.2), Y(5.4));                                                           // frieze
  for (let u = 0.15; u < LF - 0.1; u += 0.3) M.box(lite, F, u, u + 0.16, 0, 0.2, Y(5.4), Y(5.52), { top: false });   // dentils
  M.box(trim, F, -0.04, LF + 0.04, 0, 0.3, Y(5.52), Y(5.75));                                                // cornice
  for (const [a, b] of [[0, 1.2], [7.3, 9.18], [15.1, LF]]) { M.box(wallK, F, a, b, 0, 0.04, Y(PAR), Y(6.8)); M.box(trim, F, a - 0.06, b + 0.06, 0, 0.12, Y(6.8), Y(6.92)); }   // raised piers
  M.box(trim, F, 0, LF, 0, 0.1, Y(PAR), Y(PAR + 0.1));                                                       // parapet coping
  for (const c of [4.12, 12.36]) {                                                                           // big triangular pediments on brackets, blank tympanum
    const hw = 1.85, y0 = Y(5.75), apex = Y(7.1), q = (u, v, y) => P3(F, u, v, y);
    for (const s of [-1, 1]) M.box(trim, F, c + s * (hw - 0.2) - 0.14, c + s * (hw - 0.2) + 0.14, 0.03, 0.34, Y(5.35), Y(5.75));
    M.quad(shade, q(c - hw + 0.3, 0.12, y0 + 0.06), q(c + hw - 0.3, 0.12, y0 + 0.06), q(c + hw - 0.3, 0.12, y0 + 0.14), q(c - hw + 0.3, 0.12, y0 + 0.14), nF);
    M.tri(shade, q(c - hw + 0.3, 0.14, y0 + 0.14), q(c + hw - 0.3, 0.14, y0 + 0.14), q(c, 0.14, apex - 0.36), nF);
    for (const s of [-1, 1]) { const o0 = q(c + s * (hw + 0.1), 0.3, y0), o1 = q(c, 0.3, apex + 0.05), i0 = q(c + s * (hw - 0.3), 0.3, y0), i1 = q(c, 0.3, apex - 0.36);
      M.quad(trim, o0, o1, i1, i0, nF);
      M.quad(lite, q(c + s * (hw + 0.1), 0, y0), q(c, 0, apex + 0.05), o1, o0, [-s * (apex - y0) * F.u[0] * 0.3, 1, -s * (apex - y0) * F.u[1] * 0.3]); }
    M.box(trim, F, c - hw - 0.1, c + hw + 0.1, 0, 0.3, y0 - 0.18, y0);
    M.box(lite, F, c - 0.2, c + 0.2, 0.05, 0.28, apex - 0.05, apex + 0.25);
  }
  return { key, name, ids, M };
}

function maryStreet169(L, byId) {
  // [L154] 169 Mary St (Coal Board Building), QHR 600132: Richard Gailey, builder T Game, tenders Jan 1887, completed 1888 for William Allan and William Graham.
  // Three-storeyed rendered masonry warehouse over a basement on the Edward / Mary corner. Mary St: two equal portions of three bays between pilasters, cornices between floors,
  // solid parapet with a central triangular pediment flanked by globe finials, one street door in the middle bay of the corner portion, big ground sashes, twin shallow-arched
  // first-floor sashes over concrete balustrades, twin round-headed second-floor sashes. Edward St: four bays treated the same without pediments. Rear / SE wall plain brick.
  // Proportions are inferred from one Commons oblique (2021) plus the QHR bay counts; the pediments are drawn a little tall so they read from the street. Name panels left blank.
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const wallK = KEYS.render('#c4a66c'), trim = KEYS.render('#d0b886'), lite = KEYS.render('#d9c698'), plinK = KEYS.render('#b79e68'), shade = KEYS.matte('#8f7f5c');
  const sashK = KEYS.matte('#2a2018'), doorK = KEYS.matte('#2c2018'), darkK = KEYS.matte('#1a1511'), awnK = KEYS.matte('#4a4a46'), brick = KEYS.render('#6e4a3a'), roofK = KEYS.roofM('#6a6e70');
  const R = (byId.get(49748203) || [])[0], key = 'mary_169_warehouse', name = '169 Mary St (Coal Board Building)';
  if (R) ids.add(R.id);
  if (!R || R.ring.length < 5) return { key, name, ids, M };
  const ring = R.ring, dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const fr = (i) => { const a = ring[i], b = ring[(i + 1) % ring.length]; return [frame(a, norm2([b[0] - a[0], b[1] - a[1]])), dist(a, b)]; };
  const [F, LF] = fr(4), [E, LE] = fr(0), [S1, LS] = fr(1), [S2, L2] = fr(2), [S3, L3] = fr(3);   // Mary front, Edward front, SE wall, party walls
  const gAt = (Fr, u) => { const q = Fr.w(u, 0); return G(q[0], q[1]); };
  let gmax = -1e9; for (const [Fr, Lf] of [[F, LF], [E, LE]]) for (let u = 0; u <= Lf + 1e-6; u += 1) gmax = Math.max(gmax, gAt(Fr, u));
  const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, PAR = 15.3;
  // ---- shell
  M.box(wallK, F, 0, LF, -0.4, 0, base, Y(PAR), { top: false });
  M.cap(roofK, ring, Y(14.9), true);
  const wallQuad = (Fr, Lf, k) => M.quad(k, P3(Fr, 0, -0.03, base), P3(Fr, Lf, -0.03, base), P3(Fr, Lf, -0.03, Y(PAR)), P3(Fr, 0, -0.03, Y(PAR)), nOf(Fr));
  wallQuad(E, LE, wallK); wallQuad(S1, LS, brick); wallQuad(S2, L2, brick); wallQuad(S3, L3, brick);
  M.box(trim, S1, 0, LS, -0.2, 0.14, Y(PAR), Y(PAR + 0.14));                                              // coping round the SE return
  for (const u of [2.6, 6.4, 10.2]) for (const [s0, h] of [[1.6, 2.2], [5.9, 2.4], [10.8, 2.4]]) M.arch(darkK, P3(S1, u, 0, Y(s0)), S1.u, S1.v, 1.0, h, 'round', 0.05);
  // segmental-headed flat shape (window, hood, fanlight) on a front, sill..crown, arc rise
  const seg = (k, Fr, uc, w, sill, crown, rise, off) => {
    const hw = w / 2, Rr = (hw * hw + rise * rise) / (2 * rise), cy = crown - Rr, ys = crown - rise;
    const pts = [P3(Fr, uc - hw, off, Y(sill)), P3(Fr, uc + hw, off, Y(sill)), P3(Fr, uc + hw, off, Y(ys))];
    for (let i = 1; i < 6; i++) { const x = hw - w * i / 6; pts.push(P3(Fr, uc + x, off, Y(cy + Math.sqrt(Math.max(0, Rr * Rr - x * x))))); }
    pts.push(P3(Fr, uc - hw, off, Y(ys))); M.fan(k, pts, nOf(Fr));
  };
  const facade = (Fr, Lf, o) => {
    const nF = nOf(Fr), q = (u, v, y) => P3(Fr, u, v, y);
    const keep = (u0, u1) => o.door === undefined ? [[u0, u1]] : [[u0, Math.min(u1, o.door - 0.95)], [Math.max(u0, o.door + 0.95), u1]].filter(([a, b]) => b > a);
    const bnd = (k, d, y0, y1) => { const a = o.corner === 'left' ? 0 : -0.04, b = o.corner === 'right' ? Lf + d : Lf + 0.04; M.box(k, Fr, a, b, 0, d, y0, y1); };
    // plinth following the footpath, string course on top
    for (let a = 0; a < Lf - 1e-6; a += 1) { const b = Math.min(Lf, a + 1), m = (a + b) / 2; if (o.door !== undefined && Math.abs(m - o.door) < 0.95) continue; M.box(plinK, Fr, a, b, 0, 0.08, gAt(Fr, m) - 0.3, Y(0.95)); }
    for (const [a, b] of keep(0, Lf)) M.box(trim, Fr, a, b, 0, 0.12, Y(0.95), Y(1.07));
    // piers and pilasters with scribed joints on the ground storey
    for (const [uc, hw] of o.piers) {
      M.box(trim, Fr, uc - hw, uc + hw, 0, 0.12, Y(1.07), Y(13.2), { top: false });
      M.box(lite, Fr, uc - hw - 0.07, uc + hw + 0.07, 0, 0.2, Y(12.95), Y(13.2));
      for (let y = 1.67; y < 4.5; y += 0.6) M.quad(shade, q(uc - hw, 0.125, Y(y)), q(uc + hw, 0.125, Y(y)), q(uc + hw, 0.125, Y(y + 0.04)), q(uc - hw, 0.125, Y(y + 0.04)), nF);
    }
    // string courses
    bnd(trim, 0.25, Y(4.6), Y(5.15)); bnd(trim, 0.25, Y(9.4), Y(9.95));
    for (const { c, bw } of o.bays) {
      const ww = bw * 0.37, col = bw > 3 ? 0.2 : 0.15, uL = c - bw / 2 + 0.05, uR = c + bw / 2 - 0.05, isDoor = c === o.door;
      // balustrades under the first and second floor windows
      for (const y0 of [5.15, 9.95]) {
        M.box(lite, Fr, uL, uR, 0, 0.12, Y(y0), Y(y0 + 0.12)); M.box(lite, Fr, uL, uR, 0, 0.14, Y(y0 + 0.62), Y(y0 + 0.75));
        M.quad(shade, q(uL, 0.05, Y(y0 + 0.12)), q(uR, 0.05, Y(y0 + 0.12)), q(uR, 0.05, Y(y0 + 0.62)), q(uL, 0.05, Y(y0 + 0.62)), nF);
        const n = Math.round((uR - uL) / 0.3), p = (uR - uL) / n;
        for (let i = 0; i <= n; i++) { const u = uL + i * p; M.quad(lite, q(u - 0.05, 0.1, Y(y0 + 0.12)), q(u + 0.05, 0.1, Y(y0 + 0.12)), q(u + 0.05, 0.1, Y(y0 + 0.62)), q(u - 0.05, 0.1, Y(y0 + 0.62)), nF); }
      }
      // twin windows: shallow segmental heads on the first floor, round heads on the second; full-width archivolts
      for (const [sill, crown, kind] of [[5.9, 8.1, 'seg'], [10.7, 13.1, 'round']]) {
        const rise = kind === 'seg' ? 0.4 : ww / 2, hR = crown - rise - sill;
        for (const s of [-1, 1]) {
          const u = c + s * (ww / 2 + col / 2);
          if (kind === 'seg') { seg(trim, Fr, u, ww + 0.34, sill - 0.1, crown + 0.2, rise + 0.05, 0.03); seg(shade, Fr, u, ww + 0.12, sill - 0.02, crown + 0.05, rise + 0.01, 0.06); seg(MARY169_INT, Fr, u, ww, sill, crown, rise, 0.08); }
          else { M.arch(trim, P3(Fr, u, 0, Y(sill) - 0.1), Fr.u, Fr.v, ww + 0.34, crown - sill + 0.3, 'round', 0.03); M.arch(shade, P3(Fr, u, 0, Y(sill) - 0.02), Fr.u, Fr.v, ww + 0.12, crown - sill + 0.06, 'round', 0.06); M.arch(MARY169_INT, P3(Fr, u, 0, Y(sill)), Fr.u, Fr.v, ww, crown - sill, 'round', 0.08); }
          glBars(M, sashK, P3(Fr, u, 0, Y(sill)), Fr.u, Fr.v, ww, crown - sill, 1, 2, 0.17, 0.05, hR);
          M.box(trim, Fr, u - ww / 2 - 0.12, u + ww / 2 + 0.12, 0, 0.17, Y(sill) - 0.12, Y(sill));
        }
        M.box(trim, Fr, c - col / 2, c + col / 2, 0, 0.13, Y(sill), Y(crown - rise + 0.1));                       // colonette between the twins
      }
      // ground storey: one big sash per bay (or the door), basement vent below
      if (isDoor) {
        const w = 1.5;
        seg(trim, Fr, c, w + 0.46, 0.1, 3.78, 0.5, 0.03); seg(shade, Fr, c, w + 0.14, 0.1, 3.62, 0.46, 0.06);
        M.box(doorK, Fr, c - w / 2, c + w / 2, 0.08, 0.12, Y(0.1), Y(2.75));
        M.box(sashK, Fr, c - 0.04, c + 0.04, 0.12, 0.16, Y(0.1), Y(2.75));
        for (const y of [0.9, 1.9]) M.box(sashK, Fr, c - w / 2 + 0.1, c + w / 2 - 0.1, 0.12, 0.16, Y(y), Y(y + 0.1));
        M.box(sashK, Fr, c - w / 2, c + w / 2, 0.08, 0.14, Y(2.75), Y(2.85));
        seg(MARY169_INT, Fr, c, w, 2.85, 3.5, 0.4, 0.1); glBars(M, sashK, P3(Fr, c, 0, Y(2.85)), Fr.u, Fr.v, w, 0.65, 3, 0, 0.17, 0.05);
        M.box(plinK, Fr, c - w / 2 - 0.3, c + w / 2 + 0.3, 0, 0.55, gAt(Fr, c) - 0.3, Y(0.06));                // stone step
        M.box(awnK, Fr, c - 1.1, c + 1.1, 0, 1.0, Y(3.8), Y(3.92));                                           // plain small awning, no stripes or text
      } else {
        const w = bw > 3 ? 2.0 : 1.6;
        M.arch(shade, P3(Fr, c, 0, Y(1.1)), Fr.u, Fr.v, w + 0.14, 2.57, 'flat', 0.06);
        M.arch(MARY169_INT, P3(Fr, c, 0, Y(1.17)), Fr.u, Fr.v, w, 2.43, 'flat', 0.08);
        glBars(M, sashK, P3(Fr, c, 0, Y(1.17)), Fr.u, Fr.v, w, 2.43, 3, 1, 0.17, 0.05);
        M.box(trim, Fr, c - w / 2 - 0.2, c + w / 2 + 0.2, 0, 0.14, Y(3.67), Y(3.9)); M.box(trim, Fr, c - w / 2 - 0.12, c + w / 2 + 0.12, 0, 0.17, Y(0.98), Y(1.12));
        const vw = 1.0; M.arch(shade, P3(Fr, c, 0, Y(0.12)), Fr.u, Fr.v, vw + 0.16, 0.7, 'round', 0.06); M.arch(MARY169_INT, P3(Fr, c, 0, Y(0.17)), Fr.u, Fr.v, vw, 0.6, 'round', 0.08);
        glBars(M, sashK, P3(Fr, c, 0, Y(0.17)), Fr.u, Fr.v, vw, 0.6, 4, 0, 0.14, 0.04);
      }
      // parapet panel
      M.quad(shade, q(c - bw / 2 + 0.4, 0.045, Y(14.5)), q(c + bw / 2 - 0.4, 0.045, Y(14.5)), q(c + bw / 2 - 0.4, 0.045, Y(15.05)), q(c - bw / 2 + 0.4, 0.045, Y(15.05)), nF);
    }
    // segmental pediments over the central ground-floor bay of each portion
    for (const c of o.hoods || []) {
      M.box(trim, Fr, c - 1.6, c + 1.6, 0, 0.3, Y(3.9), Y(4.05));
      seg(trim, Fr, c, 3.2, 4.05, 4.58, 0.5, 0.24); seg(shade, Fr, c, 2.3, 4.1, 4.4, 0.3, 0.27);
    }
    // entablature: frieze, dentil band, cornice, parapet, coping
    bnd(trim, 0.08, Y(13.2), Y(13.6)); bnd(lite, 0.2, Y(13.6), Y(13.82));
    for (let u = 0.2; u < Lf - 0.1; u += 0.36) M.quad(shade, q(u, 0.205, Y(13.64)), q(u + 0.16, 0.205, Y(13.64)), q(u + 0.16, 0.205, Y(13.78)), q(u, 0.205, Y(13.78)), nF);
    bnd(trim, 0.45, Y(13.82), Y(14.2)); bnd(trim, 0.1, Y(PAR), Y(PAR + 0.15));
    // globe finials on plinths
    for (const u of o.finials) { M.box(lite, Fr, u - 0.26, u + 0.26, -0.3, 0.2, Y(PAR + 0.15), Y(PAR + 0.5)); const c2 = Fr.w(u, -0.05); M.dome(lite, c2[0], c2[1], 0.3, Y(PAR + 0.5), 0.6, 8, 3); }
    // big triangular pediments
    for (const c of o.peds || []) {
      const hw = 1.55, y0 = Y(PAR + 0.15), apex = Y(PAR + 2.6);
      M.box(trim, Fr, c - hw - 0.1, c + hw + 0.1, 0, 0.3, y0 - 0.0, y0 + 0.2);
      M.tri(shade, q(c - hw + 0.3, 0.14, y0 + 0.26), q(c + hw - 0.3, 0.14, y0 + 0.26), q(c, 0.14, apex - 0.4), nF);
      for (const s of [-1, 1]) { const y1 = y0 + 0.2, o0 = q(c + s * (hw + 0.1), 0.3, y1), o1 = q(c, 0.3, apex + 0.05), i0 = q(c + s * (hw - 0.3), 0.3, y1), i1 = q(c, 0.3, apex - 0.4);
        M.quad(trim, o0, o1, i1, i0, nF);
        M.quad(lite, q(c + s * (hw + 0.1), 0, y1), q(c, 0, apex + 0.05), o1, o0, [-s * (apex - y1) * Fr.u[0] * 0.3, 1, -s * (apex - y1) * Fr.u[1] * 0.3]); }
      const o2 = []; for (let j = 0; j < 12; j++) { const a = j / 12 * Math.PI * 2; o2.push(q(c + Math.cos(a) * 0.3, 0.2, y0 + 0.95 + Math.sin(a) * 0.3)); } M.fan(lite, o2, nF);
      M.box(trim, Fr, c - 0.22, c + 0.22, 0.05, 0.3, apex - 0.05, apex + 0.3);
    }
  };
  facade(F, LF, { corner: 'right', door: 14.6, hoods: [4.94, 14.6], peds: [4.94, 14.6],
    bays: [1.90, 4.94, 7.98, 11.56, 14.60, 17.64].map((c) => ({ c, bw: 2.59 })),
    piers: [[0.3, 0.3], [3.42, 0.225], [6.46, 0.225], [9.76, 0.5], [13.08, 0.225], [16.12, 0.225], [19.57, 0.65]], finials: [0.3, 2.94, 6.94, 9.76, 12.6, 16.6] });
  facade(E, LE, { corner: 'left',
    bays: [3.02, 6.91, 10.80, 14.69].map((c) => ({ c, bw: 3.44 })),
    piers: [[0.65, 0.65], [4.965, 0.225], [8.855, 0.225], [12.745, 0.225], [16.8, 0.4]], finials: [4.965, 8.855, 12.745, 16.8] });
  // raised corner block with a large globe
  M.box(trim, F, LF - 1.0, LF, -1.0, 0.0, Y(PAR + 0.15), Y(PAR + 0.75));
  { const c2 = F.w(LF - 0.5, -0.5); M.dome(lite, c2[0], c2[1], 0.5, Y(PAR + 0.75), 0.95, 10, 4); }
  return { key, name, ids, M };
}

function rowesRothwells(L, byId) {
  // [L156] Rothwells Building (237 Edward St, QHR 600094) and Rowes Building (235 Edward St, QHR 600095, listed 21 Oct 1992): one OSM way (1153872936) covers both.
  // Built together in 1885 (W Macfarlane): five storeys over a basement, wide segmental-headed windows between engaged columns on levels 1-2, round-headed keystoned windows on
  // levels 3-4, bracketed cornice, a triangular pediment over Rothwells and a small gable tablet over Rowes (both name panels left blank). Ground storey is a modern refit under a
  // slab canopy. The Rowes Lane wall is a simplified round-headed version of the front. Heights are +-1 m, measured from one rectified Commons photo (2021); pediments drawn tall to read.
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const wallK = KEYS.render('#c5c2b8'), trim = KEYS.render('#d2cfc4'), lite = KEYS.render('#dedbd0'), pierK = KEYS.render('#aaa49d'), laneK = KEYS.render('#a8a498'), laneBase = KEYS.render('#6c6b64');
  const shade = KEYS.matte('#8f8b80'), sashK = KEYS.matte('#2b3232'), canK = KEYS.matte('#6a6050'), soffK = KEYS.matte('#5e4a32'), brick = KEYS.render('#6e4a3a'), roofK = KEYS.roofM('#6a6e70');
  const R = (byId.get(1153872936) || [])[0], key = 'rowes_rothwells', name = 'Rothwells and Rowes Buildings (235-237 Edward St)';
  if (R) ids.add(R.id);
  if (!R || R.ring.length < 4) return { key, name, ids, M };
  const ring = R.ring, dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const fr = (i) => { const a = ring[i], b = ring[(i + 1) % ring.length]; return [frame(a, norm2([b[0] - a[0], b[1] - a[1]])), dist(a, b)]; };
  const [E, LE] = fr(0), [S1, LS] = fr(1), [S2, L2] = fr(2), [S3, L3] = fr(3);   // Edward front (u from the Rothwells end), Rowes Lane wall, back wall, NW party wall
  const gAt = (Fr, u) => { const q = Fr.w(u, 0); return G(q[0], q[1]); };
  let gmax = -1e9; for (const [Fr, Lf] of [[E, LE], [S1, LS]]) for (let u = 0; u <= Lf + 1e-6; u += 1) gmax = Math.max(gmax, gAt(Fr, u));
  const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, PAR = 23.4;
  M.cap(roofK, ring, Y(23.0), true);
  const wallQuad = (Fr, Lf, k) => M.quad(k, P3(Fr, 0, -0.03, base), P3(Fr, Lf, -0.03, base), P3(Fr, Lf, -0.03, Y(PAR)), P3(Fr, 0, -0.03, Y(PAR)), nOf(Fr));
  wallQuad(E, LE, wallK); wallQuad(S1, LS, laneK); wallQuad(S2, L2, brick); wallQuad(S3, L3, brick);   // NW wall: hidden against the 50 m neighbour, inset so it cannot z-fight
  const seg = (k, Fr, uc, w, sill, crown, rise, off) => {
    const hw = w / 2, Rr = (hw * hw + rise * rise) / (2 * rise), cy = crown - Rr, ys = crown - rise;
    const pts = [P3(Fr, uc - hw, off, Y(sill)), P3(Fr, uc + hw, off, Y(sill)), P3(Fr, uc + hw, off, Y(ys))];
    for (let i = 1; i < 6; i++) { const x = hw - w * i / 6; pts.push(P3(Fr, uc + x, off, Y(cy + Math.sqrt(Math.max(0, Rr * Rr - x * x))))); }
    pts.push(P3(Fr, uc - hw, off, Y(ys))); M.fan(k, pts, nOf(Fr));
  };
  const nF = nOf(E), q = (u, v, y) => P3(E, u, v, y);
  // plinth following the footpath, string course on top
  for (let a = 0; a < LE - 1e-6; a += 1) { const b = Math.min(LE, a + 1); M.box(laneBase, E, a, b, 0, 0.08, gAt(E, (a + b) / 2) - 0.3, Y(0.5)); }
  // ---- quoin piers (rusticated) up to the pier caps
  const piers = [[0, 1.15, 25.6], [10.23, 11.42, 25.6], [20.1, LE + 0.1, 24.8]];
  for (const [u0, u1, top] of piers) {
    M.box(pierK, E, u0, u1, 0, 0.18, Y(0.5), Y(top), { top: false });
    M.box(lite, E, u0 - 0.1, u1 + 0.1, 0, 0.4, Y(top - 0.4), Y(top));
    for (let y = 0.56; y < top - 0.5; y += 0.56) M.quad(shade, q(u0, 0.185, Y(y)), q(u1, 0.185, Y(y)), q(u1, 0.185, Y(y + 0.05)), q(u0, 0.185, Y(y + 0.05)), nF);
  }
  M.box(pierK, E, 11.42, 12.4, 0, 0.18, Y(0.5), Y(4.5));   // wider stone pier beside the Rowes shopfront
  // ---- string courses
  M.box(trim, E, 1.15, 10.23, 0, 0.3, Y(6.2), Y(6.7)); M.box(trim, E, 11.42, 20.1, 0, 0.3, Y(6.2), Y(6.7));
  for (const [y0, y1, d] of [[10.7, 10.95, 0.16], [18.7, 19.2, 0.3], [14.3, 14.6, 0.2], [14.6, 15.3, 0.12]]) for (const [a, b] of [[1.15, 10.23], [11.42, 20.1]]) M.box(y0 === 14.3 ? lite : trim, E, a, b, 0, d, Y(y0), Y(y1));
  for (const [a, b] of [[1.6, 9.8]]) M.quad(shade, q(a, 0.13, Y(14.72)), q(b, 0.13, Y(14.72)), q(b, 0.13, Y(15.18)), q(a, 0.13, Y(15.18)), nF);   // blank name frieze
  // ---- levels 1-2: wide segmental windows between engaged columns
  for (const uc of [2.77, 5.81, 8.83, 12.9, 15.67, 18.49]) {
    for (const [sill, crown] of [[6.7, 8.95], [11.0, 13.25]]) {
      seg(trim, E, uc, 2.5, sill - 0.12, crown + 0.3, 0.45, 0.03); seg(shade, E, uc, 2.28, sill - 0.04, crown + 0.08, 0.4, 0.06); seg(ROWES_INT, E, uc, 2.1, sill, crown, 0.35, 0.08);
      glBars(M, sashK, P3(E, uc, 0, Y(sill)), E.u, E.v, 2.1, crown - sill - 0.35, 3, 1, 0.17, 0.05);
      M.box(trim, E, uc - 1.25, uc + 1.25, 0, 0.2, Y(sill) - 0.2, Y(sill) - 0.05);
      M.box(lite, E, uc - 0.12, uc + 0.12, 0, 0.18, Y(crown + 0.25), Y(crown + 0.55));   // keystone
    }
  }
  for (const uc of [1.4, 4.3, 7.3, 14.3, 17.0, 19.76]) for (const [y0, y1] of [[6.7, 9.2], [11.0, 13.5]]) {
    M.box(trim, E, uc - 0.14, uc + 0.14, 0, 0.17, Y(y0), Y(y1)); M.box(lite, E, uc - 0.24, uc + 0.24, 0, 0.24, Y(y1 - 0.2), Y(y1 + 0.1));
  }
  // ---- levels 3-4: round-headed keystoned windows, full-bay hoods
  const arches = [2.05, 3.5, 4.98, 6.46, 7.97, 9.45, 12.03, 13.43, 14.8, 16.2, 17.55, 18.85];
  for (const [sill, crown] of [[15.3, 17.2], [19.4, 20.7]]) for (const uc of arches) {
    const ww = 0.9, hh = crown - sill;
    M.arch(trim, P3(E, uc, 0, Y(sill) - 0.1), E.u, E.v, ww + 0.5, hh + 0.4, 'round', 0.03); M.arch(shade, P3(E, uc, 0, Y(sill) - 0.03), E.u, E.v, ww + 0.2, hh + 0.12, 'round', 0.06);
    M.arch(ROWES_INT, P3(E, uc, 0, Y(sill)), E.u, E.v, ww, hh, 'round', 0.08);
    glBars(M, sashK, P3(E, uc, 0, Y(sill)), E.u, E.v, ww, hh, 1, 1, 0.17, 0.05, hh - ww / 2);
    M.box(lite, E, uc - 0.1, uc + 0.1, 0, 0.17, Y(crown) + 0.08, Y(crown) + 0.3);
    M.box(trim, E, uc - ww / 2 - 0.25, uc + ww / 2 + 0.25, 0, 0.16, Y(sill) - 0.14, Y(sill) - 0.04);
  }
  for (const uc of [2.78, 4.24, 5.72, 7.22, 8.71, 12.73, 14.11, 15.5, 16.88, 18.2]) for (const [y0, y1] of [[15.3, 17.0], [19.4, 20.5]]) M.box(trim, E, uc - 0.07, uc + 0.07, 0, 0.14, Y(y0), Y(y1));
  // ---- bracketed cornice, bracket band, parapet
  M.box(trim, E, 0.9, LE, 0, 0.12, Y(21.9), Y(22.9)); M.box(trim, E, 0.9, LE, 0, 0.5, Y(22.9), Y(PAR - 0.0));
  for (let u = 1.3; u < LE - 0.3; u += 0.62) M.box(lite, E, u - 0.1, u + 0.1, 0, 0.42, Y(22.1), Y(22.9));
  // ---- Rothwells triangular pediment (blank tympanum) and Rowes gable tablet
  const ped = (c, hw, y0, rise, o) => {
    const apex = Y(y0 + rise), yb = Y(y0);
    M.box(trim, E, c - hw - 0.1, c + hw + 0.1, 0, 0.3, yb - 0.0, yb + 0.25);
    M.tri(shade, q(c - hw + 0.3, 0.14, yb + 0.3), q(c + hw - 0.3, 0.14, yb + 0.3), q(c, 0.14, apex - 0.45), nF);
    for (const s of [-1, 1]) { const o0 = q(c + s * (hw + 0.1), 0.3, yb + 0.25), o1 = q(c, 0.3, apex + 0.05), i0 = q(c + s * (hw - 0.3), 0.3, yb + 0.25), i1 = q(c, 0.3, apex - 0.45);
      M.quad(trim, o0, o1, i1, i0, nF);
      M.quad(lite, q(c + s * (hw + 0.1), 0, yb + 0.25), q(c, 0, apex + 0.05), o1, o0, [-s * (apex - yb) * E.u[0] * 0.3, 1, -s * (apex - yb) * E.u[1] * 0.3]); }
    M.box(lite, E, c - 0.25, c + 0.25, 0.05, 0.3, apex - 0.05, apex + 0.35);
  };
  M.box(trim, E, 1.3, 10.0, 0, 0.25, Y(PAR), Y(24.0)); ped(5.65, 4.35, 24.0, 2.9);
  M.box(trim, E, 13.7, 17.2, 0, 0.25, Y(PAR), Y(24.6)); ped(15.45, 1.75, 24.6, 1.6);
  M.box(trim, E, 0, LE, -0.04, 0.1, Y(PAR), Y(PAR + 0.3));   // parapet coping (low) between the pediments
  const XG = meshSet();   // [L156] night-lit shopfront interiors
  // ---- ground storey: modern shopfronts under a light slab canopy (thin lip, pale soffit)
  M.box(canK, E, 0.2, LE - 0.1, 0.0, 2.4, Y(3.95), Y(4.2), { bottom: false }); M.box(canK, E, 0.2, LE - 0.1, 2.3, 2.4, Y(3.7), Y(4.5), { bottom: false });
  M.quad(soffK, q(0.2, 0, Y(3.95)), q(LE - 0.1, 0, Y(3.95)), q(LE - 0.1, 2.4, Y(3.95)), q(0.2, 2.4, Y(3.95)), [0, -1, 0]);
  for (const [a, b] of [[1.15, 10.23], [12.4, 20.1]]) {
    const n = 3, pw = (b - a - 0.25 * (n + 1)) / n;
    for (let i = 0; i < n; i++) {
      const u0 = a + 0.25 + i * (pw + 0.25), c = u0 + pw / 2;
      M.arch(shade, P3(E, c, 0, Y(0.45)), E.u, E.v, pw + 0.16, 3.1, 'flat', 0.06); M.arch(ROWES_SHOP, P3(E, c, 0, Y(0.5)), E.u, E.v, pw, 3.0, 'flat', 0.08);
      XG.quad('x', P3(E, c - pw / 2 + 0.05, 0.12, Y(0.55)), P3(E, c + pw / 2 - 0.05, 0.12, Y(0.55)), P3(E, c + pw / 2 - 0.05, 0.12, Y(3.45)), P3(E, c - pw / 2 + 0.05, 0.12, Y(3.45)), nF);   // [L156] warm lit shop interior (always on at night)
      glBars(M, sashK, P3(E, c, 0, Y(0.5)), E.u, E.v, pw, 3.0, 3, 1, 0.17, 0.06);
      M.box(pierK, E, u0 - 0.25, u0, 0, 0.15, Y(0.5), Y(3.7));
    }
    M.box(pierK, E, b - 0.25, b, 0, 0.15, Y(0.5), Y(3.7));
    M.quad(shade, q(a + 0.3, 0.05, Y(4.7)), q(b - 0.3, 0.05, Y(4.7)), q(b - 0.3, 0.05, Y(6.1)), q(a + 0.3, 0.05, Y(6.1)), nF);   // blank fascia panel above the canopy
  }
  // ---- Rowes Lane wall: simplified round-headed bays between flat pilasters
  const nS = nOf(S1), s1 = (u, v, y) => P3(S1, u, v, y);
  M.box(laneBase, S1, 0, LS, 0, 0.06, base + 0.6 - 0.3, Y(1.2));
  M.box(pierK, S1, 0, 1.0, 0, 0.18, Y(0.5), Y(24.8));
  M.box(trim, S1, 0, LS, 0, 0.35, Y(22.9), Y(PAR));
  for (let u = 0.6; u < 3.6; u += 0.62) M.box(lite, S1, u - 0.1, u + 0.1, 0, 0.3, Y(22.1), Y(22.9));
  M.box(trim, S1, 0, LS, 0, 0.14, Y(6.35), Y(6.55)); M.box(trim, S1, 0, LS, 0, 0.14, Y(10.65), Y(10.85)); M.box(trim, S1, 0, LS, 0, 0.14, Y(14.9), Y(15.1)); M.box(trim, S1, 0, LS, 0, 0.14, Y(18.9), Y(19.1));
  const bays = []; for (let c = 2.2; c < LS - 1.0; c += 2.25) bays.push(c);
  for (const c of bays) {
    for (const [sill, h] of [[6.7, 2.1], [11.0, 2.1], [15.3, 1.9], [19.4, 1.4]]) {
      M.arch(trim, P3(S1, c, 0, Y(sill) - 0.1), S1.u, S1.v, 1.3, h + 0.3, 'round', 0.03); M.arch(ROWES_INT, P3(S1, c, 0, Y(sill)), S1.u, S1.v, 0.95, h, 'round', 0.07);
      glBars(M, sashK, P3(S1, c, 0, Y(sill)), S1.u, S1.v, 0.95, h, 1, 1, 0.14, 0.05, h - 0.475);
    }
    M.box(trim, S1, c + 1.125 - 0.06, c + 1.125 + 0.06, 0, 0.12, Y(1.2), Y(22.9));
    if (c > 4.0 && !(c > 4.4 && c < 6.2)) { M.arch(shade, P3(S1, c, 0, Y(1.2)), S1.u, S1.v, 1.0, 1.0, 'round', 0.04); }   // blind low niches
  }
  M.arch(shade, P3(S1, 1.5, 0, Y(0.45)), S1.u, S1.v, 2.4, 3.1, 'flat', 0.05); M.arch(ROWES_SHOP, P3(S1, 1.5, 0, Y(0.5)), S1.u, S1.v, 2.2, 3.0, 'flat', 0.07);
  XG.quad('x', P3(S1, 0.45, 0.11, Y(0.55)), P3(S1, 2.55, 0.11, Y(0.55)), P3(S1, 2.55, 0.11, Y(3.45)), P3(S1, 0.45, 0.11, Y(3.45)), nS);   // corner shopfront
  glBars(M, sashK, P3(S1, 1.5, 0, Y(0.5)), S1.u, S1.v, 2.2, 3.0, 3, 1, 0.14, 0.06);
  M.arch(shade, P3(S1, 5.4, 0, Y(0.1)), S1.u, S1.v, 1.3, 2.5, 'flat', 0.05); M.box(sashK, S1, 4.8, 6.0, 0.06, 0.1, Y(0.1), Y(2.5));   // plain service door
  const xp = XG.out.get('x').pos.slice();
  return { key, name, ids, M, xglow: { pos: xp, col: xp.map((_, i) => [0.5, 0.33, 0.16][i % 3]) } };
}

function telecomHouse(L, byId) {
  // [L158] Telecommunications House / Corbett Chambers, 283 Elizabeth St (QHR 600110, listed 2004): Claude William Chambers, built 1906-07 as the Commercial Travellers' Association
  // clubhouse, extended c1914. Four storeys over a basement in red face brick with cream rendered detail. The Elizabeth St front is five arched bays about a wider centre bay:
  // a ground-floor entry portico (paired Tuscan columns, small pediment), arcaded verandahs with wrought-iron balustrades and keystones on the three upper levels, paired brick then
  // paired rendered Corinthian pilasters, a heavy balcony string over the centre, bracketed cornice with dentils, balustraded parapet and a central classical pediment (crest left plain).
  // The NE flank is plain cream render with square windows and a couple of arched openings. Heights and bay widths are estimated from two Commons photos (2013, 2015) as ratios of the 16.5 m
  // OSM front; flank/rear colours and window layout are inferred (not photographed). No lettering: the name plaque is blank.
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const brickK = KEYS.brick('#8a4a38'), pilB = KEYS.brick('#7e4535'), trim = KEYS.render('#cfc6ae'), lite = KEYS.render('#d8cfb8'), flankK = KEYS.render('#b9ae90'), plinK = KEYS.matte('#2c2d33');
  const shade = KEYS.matte('#8a7e68'), ironK = KEYS.matte('#2a2020'), sashK = KEYS.matte('#262626'), doorK = KEYS.matte('#3a1c18'), doorP = KEYS.matte('#2a1210'), flPl = KEYS.render('#7d7566'), roofK = KEYS.roofM('#6a6e70'), stepK = KEYS.render('#9c9588');
  const R = (byId.get(108179952) || [])[0], key = 'telecommunications_house', name = 'Telecommunications House (Corbett Chambers), 283 Elizabeth St';
  if (R) ids.add(R.id);
  if (!R || R.ring.length < 7) return { key, name, ids, M };
  const ring = R.ring, dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const mk = (i, j) => [frame(ring[i], norm2([ring[j][0] - ring[i][0], ring[j][1] - ring[i][1]])), dist(ring[i], ring[j])];
  const [F, W] = mk(6, 0), [NE, LN] = mk(5, 6), [SW, LS] = mk(0, 3), [RE, LR] = mk(3, 5);   // Elizabeth St front, NE flank, SW flank, rear
  const gAt = (Fr, u) => { const q = Fr.w(u, 0); return G(q[0], q[1]); };
  let gmax = -1e9; for (let u = 0; u <= W + 1e-6; u += 1) gmax = Math.max(gmax, gAt(F, u));
  const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, PAR = 18.9, c = W / 2;
  M.cap(roofK, ring, Y(18.5), true);
  const wallQuad = (Fr, Lf, k) => M.quad(k, P3(Fr, 0, -0.03, base), P3(Fr, Lf, -0.03, base), P3(Fr, Lf, -0.03, Y(PAR)), P3(Fr, 0, -0.03, Y(PAR)), nOf(Fr));
  wallQuad(F, W, brickK); wallQuad(NE, LN, flankK); wallQuad(SW, LS, flankK); wallQuad(RE, LR, flankK);
  for (const [Fr, Lf] of [[NE, LN], [SW, LS], [RE, LR]]) M.box(trim, Fr, 0, Lf, -0.05, 0.12, Y(PAR), Y(PAR + 0.15));   // flank coping
  const nF = nOf(F), q = (u, v, y) => P3(F, u, v, y);
  // ---- plinth following the footpath (blue-black brick), cream sill band
  for (let a = 0; a < W - 1e-6; a += 1) { const b = Math.min(W, a + 1), m = (a + b) / 2; if (Math.abs(m - c) < 1.6) continue; M.box(plinK, F, a, b, 0, 0.08, gAt(F, m) - 0.3, Y(1.2)); }
  M.box(trim, F, 0, W, 0, 0.14, Y(1.2), Y(1.42));
  for (const [Fr, Lf] of [[NE, LN], [SW, LS], [RE, LR]]) for (let a = 0; a < Lf - 1e-6; a += 3) { const b = Math.min(Lf, a + 3), m = (a + b) / 2; M.box(flPl, Fr, a, b, 0, 0.06, gAt(Fr, m) - 0.3, Y(0.9)); }
  // ---- string courses and the heavy balcony band
  M.box(trim, F, 0, W, 0, 0.25, Y(5.6), Y(6.0)); M.box(trim, F, 0, W, 0, 0.2, Y(9.7), Y(10.1));
  M.box(trim, F, 0, W, 0, 0.28, Y(13.4), Y(13.8)); M.box(lite, F, 0, W, 0, 0.36, Y(13.62), Y(13.8));
  // ---- arcaded verandahs on the three upper levels
  const bays = [{ u: c - 5.6, w: 1.6 }, { u: c - 3.5, w: 1.6 }, { u: c, w: 2.2 }, { u: c + 3.5, w: 1.6 }, { u: c + 5.6, w: 1.6 }];
  for (const [s, cr] of [[6.1, 9.2], [10.2, 12.9], [13.9, 16.7]]) for (const { u, w } of bays) {
    const h = cr - s;
    M.arch(trim, P3(F, u, 0, Y(s)), F.u, F.v, w + 0.44, h + 0.22, 'round', 0.03);              // full-width archivolt
    M.arch(shade, P3(F, u, 0, Y(s)), F.u, F.v, w + 0.12, h + 0.04, 'round', 0.05);
    M.arch(TELECOM_INT, P3(F, u, 0, Y(s)), F.u, F.v, w, h, 'round', 0.07);                      // recessed dark interior
    M.box(lite, F, u - 0.14, u + 0.14, 0, 0.17, Y(cr + 0.04), Y(cr + 0.38));                      // keystone
    for (const sd of [-1, 1]) M.box(lite, F, u + sd * (w / 2 + 0.1) - 0.13, u + sd * (w / 2 + 0.1) + 0.13, 0, 0.14, Y(cr - w / 2 - 0.1), Y(cr - w / 2 + 0.1));   // imposts
    // wrought-iron balustrade across the bay
    M.box(ironK, F, u - w / 2, u + w / 2, 0.1, 0.17, Y(s + 0.85), Y(s + 0.93)); M.box(ironK, F, u - w / 2, u + w / 2, 0.1, 0.16, Y(s + 0.05), Y(s + 0.12));
    const n = Math.round(w / 0.22);
    for (let i = 0; i <= n; i++) { const x = u - w / 2 + 0.05 + i * (w - 0.1) / n; M.quad(ironK, q(x - 0.025, 0.12, Y(s + 0.12)), q(x + 0.025, 0.12, Y(s + 0.12)), q(x + 0.025, 0.12, Y(s + 0.85)), q(x - 0.025, 0.12, Y(s + 0.85)), nF); }
  }
  // ---- paired pilasters: brick on the lower two levels, cream (Corinthian heads) on the top level
  for (const [uc, pw] of [[c - 7.2, 0.5], [c + 7.2, 0.5], [c - 2.05, 0.35], [c + 2.05, 0.35]]) for (const sd of [-1, 1]) {
    const u0 = uc + sd * (pw / 2 + 0.05) - pw / 2, u1 = u0 + pw;
    M.box(pilB, F, u0, u1, 0, 0.18, Y(6.0), Y(13.4), { top: false });
    M.box(trim, F, u0, u1, 0, 0.16, Y(13.8), Y(16.95)); M.box(lite, F, u0 - 0.07, u1 + 0.07, 0, 0.24, Y(16.55), Y(17.2));
  }
  // ---- ground storey: arched windows over blind basement vents, entry portico
  for (const u of [c - 5.6, c - 3.5, c + 3.5, c + 5.6]) {
    M.arch(trim, P3(F, u, 0, Y(1.7)), F.u, F.v, 2.0, 3.65, 'round', 0.03);
    M.arch(shade, P3(F, u, 0, Y(1.8)), F.u, F.v, 1.62, 3.4, 'round', 0.06);
    M.arch(TELECOM_INT, P3(F, u, 0, Y(1.9)), F.u, F.v, 1.5, 3.2, 'round', 0.08);
    glBars(M, sashK, P3(F, u, 0, Y(1.9)), F.u, F.v, 1.5, 3.2, 1, 2, 0.17, 0.05, 2.45);
    M.box(lite, F, u - 0.13, u + 0.13, 0, 0.16, Y(5.1), Y(5.45));
    M.box(trim, F, u - 1.15, u + 1.15, 0, 0.2, Y(1.42), Y(1.58));                                // sill
    M.box(trim, F, u - 0.75, u + 0.75, 0, 0.08, Y(0.3), Y(0.95)); M.arch(shade, P3(F, u, 0, Y(0.38)), F.u, F.v, 1.0, 0.5, 'flat', 0.1);   // basement vent
    glBars(M, sashK, P3(F, u, 0, Y(0.38)), F.u, F.v, 1.0, 0.5, 5, 0, 0.13, 0.04);
  }
  const door = () => {
    M.arch(trim, P3(F, c, 0, Y(0.3)), F.u, F.v, 2.7, 4.95, 'round', 0.03); M.arch(shade, P3(F, c, 0, Y(0.35)), F.u, F.v, 2.3, 4.7, 'round', 0.06);
    M.arch(TELECOM_INT, P3(F, c, 0, Y(0.4)), F.u, F.v, 2.0, 4.55, 'round', 0.08);
    M.box(doorK, F, c - 0.95, c + 0.95, 0.08, 0.14, Y(0.3), Y(3.55)); M.box(plinK, F, c - 0.03, c + 0.03, 0.14, 0.17, Y(0.3), Y(3.55));
    for (const y of [0.9, 2.3]) for (const sd of [-1, 1]) M.box(doorP, F, c + sd * 0.15 - (sd < 0 ? 0.65 : 0), c + sd * 0.15 + (sd > 0 ? 0.65 : 0), 0.14, 0.16, Y(y), Y(y + 1.0));   // raised door panels
    glBars(M, sashK, P3(F, c, 0, Y(3.6)), F.u, F.v, 2.0, 0.95, 5, 0, 0.17, 0.05);
    M.box(stepK, F, c - 1.5, c + 1.5, 0, 1.15, gAt(F, c) - 0.3, Y(0.0)); M.box(stepK, F, c - 1.3, c + 1.3, 0, 0.75, gAt(F, c) - 0.3, Y(0.15));
    // portico: paired Tuscan columns carrying an entablature and a small pediment with scroll brackets
    M.box(stepK, F, c - 2.75, c + 2.75, 0, 1.2, Y(0.0), Y(0.3), { top: true });
    for (const sd of [-1, 1]) for (const du of [1.55, 2.05]) { const p = F.w(c + sd * du, 0.7); M.cylinder(trim, p[0], p[1], 0.22, 0.19, Y(0.3), Y(4.95), 8, true); M.box(lite, F, c + sd * du - 0.3, c + sd * du + 0.3, 0.4, 1.0, Y(0.3), Y(0.6)); M.box(lite, F, c + sd * du - 0.3, c + sd * du + 0.3, 0.4, 1.0, Y(4.75), Y(5.0)); }
    M.box(trim, F, c - 2.8, c + 2.8, 0, 1.15, Y(4.95), Y(5.55)); M.box(lite, F, c - 2.9, c + 2.9, 0, 1.3, Y(5.45), Y(5.62));
    for (const sd of [-1, 1]) M.box(lite, F, c + sd * 2.5 - 0.17, c + sd * 2.5 + 0.17, 0, 0.35, Y(5.62), Y(6.4));   // scroll brackets flanking the pediment
    const y0 = Y(5.62), apex = Y(7.05), hw = 2.1, vv = 1.3;
    M.tri(shade, q(c - hw + 0.25, vv - 0.1, y0 + 0.08), q(c + hw - 0.25, vv - 0.1, y0 + 0.08), q(c, vv - 0.1, apex - 0.38), nF);
    for (const sd of [-1, 1]) { const o0 = q(c + sd * hw, vv, y0), o1 = q(c, vv, apex), i0 = q(c + sd * (hw - 0.25), vv, y0), i1 = q(c, vv, apex - 0.38); M.quad(trim, o0, o1, i1, i0, nF);
      M.quad(lite, q(c + sd * hw, 0, y0), q(c, 0, apex), o1, o0, [-sd * (apex - y0) * F.u[0] * 0.3, 1, -sd * (apex - y0) * F.u[1] * 0.3]); }
    M.box(trim, F, c - hw - 0.1, c + hw + 0.1, 0, vv, y0 - 0.02, y0 + 0.1); M.box(lite, F, c - 0.2, c + 0.2, 0.9, vv, y0 + 0.5, y0 + 1.0);
  };
  door();
  // blank name plaque beside the door (no lettering)
  M.quad(shade, q(c + 2.9, 0.05, Y(1.7)), q(c + 3.3, 0.05, Y(1.7)), q(c + 3.3, 0.05, Y(2.6)), q(c + 2.9, 0.05, Y(2.6)), nF);
  // ---- balcony slab and iron rail over the centre
  M.box(trim, F, c - 3.0, c + 3.0, 0, 0.8, Y(13.2), Y(13.62)); M.box(lite, F, c - 3.1, c + 3.1, 0, 0.9, Y(13.55), Y(13.7));
  M.box(ironK, F, c - 2.95, c + 2.95, 0.72, 0.8, Y(13.7), Y(14.6));
  for (let u = c - 2.9; u <= c + 2.95; u += 0.3) M.quad(ironK, q(u - 0.03, 0.78, Y(13.7)), q(u + 0.03, 0.78, Y(13.7)), q(u + 0.03, 0.78, Y(14.6)), q(u - 0.03, 0.78, Y(14.6)), nF);
  // ---- cornice: frieze, dentils, bracketed cornice, balustraded parapet, central pediment
  M.box(trim, F, 0, W, 0, 0.1, Y(17.2), Y(17.62)); M.box(lite, F, 0, W, 0, 0.22, Y(17.62), Y(17.82));
  for (let u = 0.2; u < W - 0.1; u += 0.34) M.quad(shade, q(u, 0.225, Y(17.66)), q(u + 0.15, 0.225, Y(17.66)), q(u + 0.15, 0.225, Y(17.78)), q(u, 0.225, Y(17.78)), nF);
  M.box(trim, F, -0.1, W + 0.1, 0, 0.55, Y(17.82), Y(18.25)); M.box(lite, F, -0.1, W + 0.1, 0, 0.6, Y(18.25), Y(18.4));
  for (const [Fr, Lf, a, b] of [[NE, LN, LN - 1.4, LN + 0.1], [SW, LS, -0.1, 1.4]]) M.box(trim, Fr, a, b, 0, 0.55, Y(17.82), Y(18.4));   // cornice returns
  for (const u of [0.2, 3.0, 5.7, 8.27, 10.8, 13.5, W - 0.2]) M.box(trim, F, u - 0.2, u + 0.2, 0, 0.3, Y(18.4), Y(PAR));
  for (const [a, b] of [[0.4, 2.8], [3.2, 5.5], [5.9, 8.0], [8.5, 10.6], [11.0, 13.3], [13.7, W - 0.4]]) M.quad(shade, q(a, 0.12, Y(18.5)), q(b, 0.12, Y(18.5)), q(b, 0.12, Y(18.8)), q(a, 0.12, Y(18.8)), nF);
  M.box(trim, F, -0.1, W + 0.1, 0, 0.25, Y(PAR), Y(PAR + 0.15));
  {
    const hw = 2.95, y0 = Y(PAR + 0.15), apex = Y(PAR + 2.55);
    M.box(trim, F, c - hw - 0.1, c + hw + 0.1, 0, 0.32, y0, y0 + 0.22);
    M.tri(shade, q(c - hw + 0.35, 0.14, y0 + 0.28), q(c + hw - 0.35, 0.14, y0 + 0.28), q(c, 0.14, apex - 0.5), nF);
    for (const sd of [-1, 1]) { const y1 = y0 + 0.22, o0 = q(c + sd * (hw + 0.1), 0.32, y1), o1 = q(c, 0.32, apex + 0.05), i0 = q(c + sd * (hw - 0.35), 0.32, y1), i1 = q(c, 0.32, apex - 0.5);
      M.quad(trim, o0, o1, i1, i0, nF);
      M.quad(lite, q(c + sd * (hw + 0.1), 0, y1), q(c, 0, apex + 0.05), o1, o0, [-sd * (apex - y1) * F.u[0] * 0.3, 1, -sd * (apex - y1) * F.u[1] * 0.3]); }
    const o2 = []; for (let j = 0; j < 14; j++) { const a = j / 14 * Math.PI * 2; o2.push(q(c + Math.cos(a) * 0.5, 0.2, y0 + 0.95 + Math.sin(a) * 0.5)); } M.fan(lite, o2, nF);   // plain crest disc
    M.box(lite, F, c - 0.3, c + 0.3, 0.05, 0.34, apex - 0.05, apex + 0.45);
  }
  // ---- NE flank: plain cream render, square windows with a few tall arched openings
  const winCol = (Fr, u0, u1, pitch, arches) => {
    for (let u = u0; u <= u1; u += pitch) for (const [s, hh] of [[2.1, 1.9], [6.9, 1.9], [10.9, 1.9], [14.4, 1.9]]) {
      if (arches && arches.some((a) => Math.abs(a - u) < 0.6) && s > 6 && s < 13) continue;
      M.arch(shade, P3(Fr, u, 0, Y(s) - 0.08), Fr.u, Fr.v, 1.4, hh + 0.16, 'flat', 0.03); M.arch(TELECOM_INT, P3(Fr, u, 0, Y(s)), Fr.u, Fr.v, 1.1, hh, 'flat', 0.05);
      glBars(M, sashK, P3(Fr, u, 0, Y(s)), Fr.u, Fr.v, 1.1, hh, 1, 1, 0.1, 0.045);
    }
    for (const a of arches || []) { M.arch(trim, P3(Fr, a, 0, Y(7.3) - 0.08), Fr.u, Fr.v, 1.4, 4.1, 'round', 0.03); M.arch(TELECOM_INT, P3(Fr, a, 0, Y(7.3)), Fr.u, Fr.v, 1.0, 3.9, 'round', 0.05); glBars(M, sashK, P3(Fr, a, 0, Y(7.3)), Fr.u, Fr.v, 1.0, 3.9, 1, 2, 0.1, 0.045, 3.4); }
  };
  winCol(NE, 2.2, LN - 2.2, 3.2, [LN - 9.6, LN - 12.8]);
  winCol(SW, 3.0, LS - 2.0, 6.4, null);
  for (const dy of [0, 0.5]) M.box(lite, NE, LN - 0.4, LN - 0.05, 0, 0.3 - dy * 0.2, Y(16.4 + dy), Y(17.2));   // small corbels at the flank / front corner
  return { key, name, ids, M };
}

function charlotteHouse(L, byId) {
  // [L159] Charlotte House, 139-145 Charlotte St (QHR 600082, listed): John Joseph Lough for Wallace Warren & Co, built 1888-89 (James Baker). Four storeys over a basement, timber frame
  // with brick and cement render. One street front (NW) of a carriage-entrance bay at the NE end plus six window bays between large pilasters, Greek and Egyptian motifs, two string courses
  // (the upper with a Greek-pattern frieze and dentils), fluted brackets at the major pilasters, palmette acroteria along the parapet and a pediment over the carriage bay. Measured from two
  // Commons photos (2018 frontal, oblique) with a perspective correction; the pediment is drawn taller than the photo so it reads from the street. The flanks and rear are hidden by
  // neighbours (plain render, inferred windows). The facade lettering is painted: every panel here is left blank, no lettering.
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const trim = KEYS.render('#a89f86'), lite = KEYS.render('#bcb39a'), shade = KEYS.matte('#7e7766'), plinK = KEYS.matte('#50252f'), flankK = KEYS.render('#9f967e');
  const ironK = KEYS.matte('#1c1b1d'), sashK = KEYS.matte('#a8a493'), doorK = KEYS.matte('#3a2620'), roofK = KEYS.roofM('#6a6e70'), brickL = KEYS.brick('#6a4034');
  const voidK = KEYS.matte('#0b0a0c'), shutK = KEYS.matte('#4a4b4d'), glzK = KEYS.matte('#4c4d52'), lobK = KEYS.matte('#52483c'), stepK = KEYS.render('#9c9588');
  const R = (byId.get(141195653) || [])[0], key = 'charlotte_house', name = 'Charlotte House, 139-145 Charlotte St';
  if (R) ids.add(R.id);
  if (!R || R.ring.length !== 4) return { key, name, ids, M };
  const ring = R.ring, dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const mk = (i, j) => [frame(ring[i], norm2([ring[j][0] - ring[i][0], ring[j][1] - ring[i][1]])), dist(ring[i], ring[j])];
  const [F, W] = mk(3, 0), [SW, LS] = mk(0, 1), [RE, LR] = mk(1, 2), [NE, LN] = mk(2, 3);   // Charlotte St front (u from the NE end), SW flank, rear, NE flank
  const gAt = (Fr, u) => { const p = Fr.w(u, 0); return G(p[0], p[1]); };
  let gmax = -1e9; for (let u = 0; u <= W + 1e-6; u += 1) gmax = Math.max(gmax, gAt(F, u));
  const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, PAR = 16.7;
  M.cap(roofK, ring, Y(16.4), true);
  const wallQuad = (Fr, Lf, k) => M.quad(k, P3(Fr, 0, -0.03, base), P3(Fr, Lf, -0.03, base), P3(Fr, Lf, -0.03, Y(PAR)), P3(Fr, 0, -0.03, Y(PAR)), nOf(Fr));
  wallQuad(F, W, trim); wallQuad(NE, LN, flankK); wallQuad(SW, LS, flankK); wallQuad(RE, LR, flankK);
  for (const [Fr, Lf] of [[NE, LN], [SW, LS], [RE, LR]]) M.box(trim, Fr, 0, Lf, -0.05, 0.12, Y(PAR), Y(PAR + 0.15));
  const nF = nOf(F), q = (u, v, y) => P3(F, u, v, y);
  const C = [6.1, 8.45, 10.8, 13.15, 15.5, 17.85], MIN = [7.28, 9.63, 11.98, 14.33, 16.68];
  const CAR0 = 1.9, CAR1 = 4.5;
  // ---- maroon basement plinth following the footpath (open at the carriage entry), cream cap
  for (let a = 0; a < W - 1e-6; a += 1) { const b = Math.min(W, a + 1), m = (a + b) / 2; if (m > CAR0 && m < CAR1) continue; M.box(plinK, F, a, b, 0, 0.08, gAt(F, m) - 0.3, Y(2.0)); }
  M.box(trim, F, 0, W, 0, 0.14, Y(2.0), Y(2.1));
  for (let a = 0; a < Math.min(LS, 12) - 1e-6; a += 3) { const b = a + 3, m = (a + b) / 2; M.box(plinK, SW, a, b, 0, 0.06, gAt(SW, m) - 0.3, Y(0.9)); }
  // ---- pilasters: major P0 / P1 and end pilaster, five minor; cream, with Greek-key capitals
  const piers = [[0, 1.5, 17.0], [4.25, 5.45, 17.0], [W - 1.46, W, PAR]].concat(MIN.map((m) => [m - 0.475, m + 0.475, PAR]));
  for (const [u0, u1, top] of piers) {
    M.box(lite, F, u0, u1, 0, 0.16, Y(2.1), Y(top), { top: top > PAR });
    if (u1 - u0 < 1.3 || top > PAR) { for (let k = 1; k <= 3; k++) { const g = u0 + (u1 - u0) * k / 4; M.quad(shade, q(g - 0.02, 0.165, Y(2.4)), q(g + 0.02, 0.165, Y(2.4)), q(g + 0.02, 0.165, Y(4.1)), q(g - 0.02, 0.165, Y(4.1)), nF); } }
    M.box(lite, F, u0 - 0.06, u1 + 0.06, 0, 0.24, Y(4.25), Y(4.55));
    M.box(lite, F, u0 - 0.06, u1 + 0.06, 0, 0.22, Y(13.9), Y(14.5)); M.quad(shade, q(u0 + 0.1, 0.225, Y(14.0)), q(u1 - 0.1, 0.225, Y(14.0)), q(u1 - 0.1, 0.225, Y(14.4)), q(u0 + 0.1, 0.225, Y(14.4)), nF);   // Greek-key capital panel
  }
  M.box(lite, F, 0, 1.2, 0, 0.2, Y(PAR), Y(17.0)); 
  // ---- string courses and frieze bands
  M.box(lite, F, 0, W, 0, 0.1, Y(5.0), Y(5.5));
  for (let i = 0; i < C.length; i++) M.quad(shade, q(C[i] - 0.7, 0.105, Y(5.1)), q(C[i] + 0.7, 0.105, Y(5.1)), q(C[i] + 0.7, 0.105, Y(5.4)), q(C[i] - 0.7, 0.105, Y(5.4)), nF);   // blank name panels
  M.box(trim, F, 0, W, 0, 0.28, Y(5.5), Y(6.05));
  M.box(lite, F, 0, W, 0, 0.12, Y(11.5), Y(11.9));
  for (let i = 0; i < C.length; i++) for (const du of [-0.5, 0, 0.5]) M.quad(shade, q(C[i] + du - 0.2, 0.125, Y(11.6)), q(C[i] + du + 0.2, 0.125, Y(11.6)), q(C[i] + du + 0.2, 0.125, Y(11.8)), q(C[i] + du - 0.2, 0.125, Y(11.8)), nF);   // Greek pattern
  M.box(trim, F, 0, W, 0, 0.18, Y(11.9), Y(12.1));
  for (let u = 0.1; u < W - 0.1; u += 0.32) M.quad(shade, q(u, 0.185, Y(11.93)), q(u + 0.15, 0.185, Y(11.93)), q(u + 0.15, 0.185, Y(12.07)), q(u, 0.185, Y(12.07)), nF);   // dentils
  M.box(lite, F, 0, W, 0, 0.3, Y(12.1), Y(12.35));
  // blank lettering band (left plain, recessed panels)
  for (let i = 0; i < C.length; i++) M.quad(shade, q(C[i] - 0.7, 0.03, Y(14.7)), q(C[i] + 0.7, 0.03, Y(14.7)), q(C[i] + 0.7, 0.03, Y(15.6)), q(C[i] - 0.7, 0.03, Y(15.6)), nF);
  M.quad(shade, q(1.6, 0.03, Y(14.7)), q(4.15, 0.03, Y(14.7)), q(4.15, 0.03, Y(15.6)), q(1.6, 0.03, Y(15.6)), nF);
  // ---- upper windows: recessed dark interior, off-white sash bars, sill
  const win = (u, w, s, h) => {
    M.arch(shade, P3(F, u, 0, Y(s) - 0.08), F.u, F.v, w + 0.25, h + 0.16, 'flat', 0.04); M.arch(CHARL_INT, P3(F, u, 0, Y(s)), F.u, F.v, w, h, 'flat', 0.07);
    glBars(M, sashK, P3(F, u, 0, Y(s)), F.u, F.v, w, h, 2, 1, 0.13, 0.05);
    M.box(trim, F, u - w / 2 - 0.15, u + w / 2 + 0.15, 0, 0.2, Y(s) - 0.14, Y(s) - 0.02);
  };
  for (const u of C) {
    for (const [s, h] of [[6.1, 1.7], [9.1, 1.9], [12.45, 1.5]]) win(u, 1.2, s, h);
    for (const dx of [-0.3, 0, 0.3]) M.quad(ironK, q(u + dx - 0.12, 0.05, Y(8.35)), q(u + dx + 0.12, 0.05, Y(8.35)), q(u + dx + 0.12, 0.05, Y(8.5)), q(u + dx - 0.12, 0.05, Y(8.5)), nF);   // slot vents
  }
  // carriage bay triplets with colonnettes
  for (const [s, h] of [[7.1, 0.7], [9.1, 1.9], [12.45, 1.5]]) {
    for (const [u, w] of [[2.25, 0.45], [3.125, 0.85], [3.975, 0.45]]) win(u, w, s, h);
    for (const u of [2.68, 3.62]) M.box(lite, F, u - 0.08, u + 0.08, 0, 0.16, Y(s), Y(s + h));
  }
  // small pediment on the first string over the carriage bay
  {
    const hw = 1.5, c0 = 3.125, y0 = Y(6.05), apex = Y(6.85);
    M.tri(shade, q(c0 - hw + 0.2, 0.12, y0 + 0.1), q(c0 + hw - 0.2, 0.12, y0 + 0.1), q(c0, 0.12, apex - 0.22), nF);
    for (const sd of [-1, 1]) { const o0 = q(c0 + sd * hw, 0.2, y0), o1 = q(c0, 0.2, apex), i0 = q(c0 + sd * (hw - 0.2), 0.2, y0), i1 = q(c0, 0.2, apex - 0.22); M.quad(lite, o0, o1, i1, i0, nF); }
    M.box(lite, F, c0 - 0.2, c0 + 0.2, 0, 0.22, apex - 0.02, apex + 0.28);
  }
  // ---- ground storey
  const hood = (a, b) => M.box(lite, F, a, b, 0, 0.3, Y(4.55), Y(5.0));
  // carriage entry: dark opening between brick and render jambs under a roller-shutter band
  M.arch(shade, P3(F, 3.2, 0, gAt(F, 3.2) - 0.1), F.u, F.v, CAR1 - CAR0 + 0.3, Y(4.55) - gAt(F, 3.2) + 0.1, 'flat', 0.03);
  M.arch(voidK, P3(F, 3.2, 0, gAt(F, 3.2) - 0.05), F.u, F.v, CAR1 - CAR0, Y(4.0) - gAt(F, 3.2) + 0.05, 'flat', 0.06);
  M.box(shutK, F, CAR0, CAR1, 0.02, 0.1, Y(3.9), Y(4.6));
  M.box(brickL, F, CAR0 - 0.05, CAR0 + 0.25, 0, 0.14, gAt(F, CAR0) - 0.3, Y(4.55));
  hood(CAR0 - 0.25, CAR1 + 0.25);
  const bars = (u, w, s, h) => {
    M.arch(shade, P3(F, u, 0, Y(s) - 0.08), F.u, F.v, w + 0.3, h + 0.16, 'flat', 0.04); M.arch(glzK, P3(F, u, 0, Y(s)), F.u, F.v, w, h, 'flat', 0.07);
    for (let x = -w / 2 + 0.1; x < w / 2; x += 0.14) M.quad(ironK, q(u + x - 0.015, 0.11, Y(s)), q(u + x + 0.015, 0.11, Y(s)), q(u + x + 0.015, 0.11, Y(s + h)), q(u + x - 0.015, 0.11, Y(s + h)), nF);
    for (const y of [s + 0.05, s + h / 2, s + h - 0.08]) M.box(ironK, F, u - w / 2, u + w / 2, 0.09, 0.14, Y(y), Y(y + 0.05));
  };
  const vent = (u) => { M.box(trim, F, u - 0.55, u + 0.55, 0, 0.1, Y(0.15), Y(0.95)); M.arch(shade, P3(F, u, 0, Y(0.2)), F.u, F.v, 0.9, 0.7, 'round', 0.12); for (let x = -0.35; x <= 0.36; x += 0.12) M.quad(ironK, q(u + x - 0.015, 0.13, Y(0.22)), q(u + x + 0.015, 0.13, Y(0.22)), q(u + x + 0.015, 0.13, Y(0.8)), q(u + x - 0.015, 0.13, Y(0.8)), nF); };
  for (const i of [0, 2, 3, 5]) { bars(C[i], 1.2, 2.1, 2.45); hood(C[i] - 0.95, C[i] + 0.95); if (i !== 3) vent(C[i]); }
  M.box(doorK, F, C[3] - 0.6, C[3] + 0.6, 0.1, 0.16, Y(0.0), Y(1.9)); M.box(trim, F, C[3] - 0.7, C[3] + 0.7, 0.08, 0.14, Y(1.9), Y(2.0));
  { // entry with four steps and a glazed lobby
    const u = C[1];
    M.arch(shade, P3(F, u, 0, Y(0.6) - 0.02), F.u, F.v, 1.7, 3.97, 'flat', 0.04); M.arch(lobK, P3(F, u, 0, Y(0.6)), F.u, F.v, 1.4, 3.9, 'flat', 0.07);
    M.arch(CHARL_INT, P3(F, u, 0, Y(3.5)), F.u, F.v, 1.2, 1.0, 'flat', 0.1); glBars(M, sashK, P3(F, u, 0, Y(3.5)), F.u, F.v, 1.2, 1.0, 2, 0, 0.14, 0.05);
    glBars(M, ironK, P3(F, u, 0, Y(0.6)), F.u, F.v, 1.4, 2.9, 3, 1, 0.12, 0.05);
    for (let k = 0; k < 4; k++) M.box(stepK, F, u - 0.75, u + 0.75, 0, 0.7 - k * 0.17, gAt(F, u) - 0.3, Y(0.15 * (k + 1)));
    hood(u - 0.95, u + 0.95);
  }
  { // tall timber double door with transom and three steps
    const u = C[4];
    M.arch(shade, P3(F, u, 0, Y(0.3) - 0.02), F.u, F.v, 1.6, 4.27, 'flat', 0.04); M.arch(doorK, P3(F, u, 0, Y(0.3)), F.u, F.v, 1.3, 3.0, 'flat', 0.08);
    M.box(ironK, F, u - 0.02, u + 0.02, 0.09, 0.12, Y(0.3), Y(3.3));
    M.arch(doorK, P3(F, u, 0, Y(3.3)), F.u, F.v, 1.3, 1.25, 'flat', 0.07); glBars(M, sashK, P3(F, u, 0, Y(3.3)), F.u, F.v, 1.3, 1.25, 3, 0, 0.12, 0.04);
    for (let k = 0; k < 3; k++) M.box(stepK, F, u - 0.8, u + 0.8, 0, 0.6 - k * 0.2, gAt(F, u) - 0.3, Y(0.1 * (k + 1)));
    hood(u - 0.95, u + 0.95);
  }
  // ---- cornice, dentils, parapet coping
  for (let u = 0.1; u < W - 0.1; u += 0.3) M.quad(shade, q(u, 0.26, Y(15.72)), q(u + 0.14, 0.26, Y(15.72)), q(u + 0.14, 0.26, Y(15.93)), q(u, 0.26, Y(15.93)), nF);
  M.box(trim, F, -0.1, W + 0.1, 0, 0.25, Y(15.7), Y(16.5)); M.box(lite, F, -0.1, W + 0.1, 0, 0.5, Y(16.5), Y(PAR));
  for (const [Fr, Lf, a, b] of [[NE, LN, LN - 1.4, LN + 0.1], [SW, LS, -0.1, 1.4]]) M.box(trim, Fr, a, b, 0, 0.5, Y(15.7), Y(PAR));
  M.box(trim, F, -0.1, W + 0.1, 0, 0.5, Y(PAR), Y(PAR + 0.12));
  // acroteria (palmette blocks) along the parapet
  for (const u of [0.75, 4.85, 7.28, 9.63, 11.98, 14.33, 16.68, 19.4]) {
    M.box(lite, F, u - 0.3, u + 0.3, 0.05, 0.3, Y(PAR + 0.12), Y(PAR + 0.65)); M.tri(lite, q(u - 0.3, 0.3, Y(PAR + 0.65)), q(u + 0.3, 0.3, Y(PAR + 0.65)), q(u, 0.3, Y(PAR + 1.0)), nF);
    M.tri(lite, q(u - 0.3, 0.05, Y(PAR + 0.65)), q(u + 0.3, 0.05, Y(PAR + 0.65)), q(u, 0.05, Y(PAR + 1.0)), [-nF[0], 0, -nF[2]]);
  }
  // ---- roof pediment over the carriage bay (drawn taller than the photo for street-level legibility)
  {
    const c0 = 2.875, hw = 1.675, y0 = Y(PAR + 0.12), apex = Y(19.0);
    M.box(lite, F, c0 - hw - 0.1, c0 + hw + 0.1, 0, 0.4, y0, y0 + 0.3);
    M.tri(shade, q(c0 - hw + 0.3, 0.15, y0 + 0.35), q(c0 + hw - 0.3, 0.15, y0 + 0.35), q(c0, 0.15, apex - 0.55), nF);
    for (const sd of [-1, 1]) { const y1 = y0 + 0.3, o0 = q(c0 + sd * (hw + 0.1), 0.4, y1), o1 = q(c0, 0.4, apex + 0.05), i0 = q(c0 + sd * (hw - 0.3), 0.4, y1), i1 = q(c0, 0.4, apex - 0.55);
      M.quad(trim, o0, o1, i1, i0, nF);
      M.quad(lite, q(c0 + sd * (hw + 0.1), 0, y1), q(c0, 0, apex + 0.05), o1, o0, [-sd * (apex - y1) * F.u[0] * 0.3, 1, -sd * (apex - y1) * F.u[1] * 0.3]);
      M.box(lite, F, c0 + sd * (hw - 0.1) - 0.2, c0 + sd * (hw - 0.1) + 0.2, 0.05, 0.4, y0 + 0.3, y0 + 1.0); }
    M.box(lite, F, c0 - 0.25, c0 + 0.25, 0.05, 0.4, apex - 0.05, apex + 0.45);
  }
  // ---- flanks: plain render; sparse square windows on the SW flank, the NE and rear walls are hidden by neighbours
  for (let u = 1.5; u <= 10; u += 3) for (const [s, h] of [[7.0, 1.3], [10.0, 1.3], [13.0, 1.3]]) {
    M.arch(shade, P3(SW, u, 0, Y(s) - 0.08), SW.u, SW.v, 1.1, h + 0.16, 'flat', 0.03); M.arch(CHARL_INT, P3(SW, u, 0, Y(s)), SW.u, SW.v, 0.9, h, 'flat', 0.05);
    glBars(M, sashK, P3(SW, u, 0, Y(s)), SW.u, SW.v, 0.9, h, 1, 1, 0.1, 0.04);
  }
  return { key, name, ids, M };
}

function watsonBrothersBuilding(L, byId) {
  // [L161] Watson Brothers Building, 129 Margaret St (QHR 600126, listed): Richard Gailey, 1887. Three-storey brick warehouse, rendered Margaret St facade in three equal 6.8 m portions
  // (66 ft frontage), fluted giant-order Corinthian pilasters, segmental first-floor and round second-floor heads with maroon hood moulds, balustrading in the window bases, a dentilled cornice, an
  // open balustrade with urns and a pedimented arch over each portion. The two NE portions have lost their ground storey to vehicle openings (green roller shutter, deep carriage void); the SW
  // portion keeps three segmental-arched openings. Flanks and rear are plain brick (NE flank on Beatrice Lane), three gable ends behind. Measured from Commons photos (+/-0.7 m); pediments are drawn
  // taller than the photo for street legibility. Painted lettering is left blank, no lettering. The OSM way 125442484 is labelled 219 Margaret St (14-level glass placeholder) but matches the QHR plot (20 x 24 m).
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const render = KEYS.render('#a68c55'), lite = KEYS.render('#b09860'), trim = KEYS.render('#98804e'), shade = KEYS.matte('#5c4a30'), hoodK = KEYS.matte('#43202a');
  const gpil = KEYS.render('#a78d63'), shutK = KEYS.matte('#2a3c32'), slatK = KEYS.matte('#1f2e27'), doorK = KEYS.matte('#2f4538'), glzK = KEYS.matte('#3f4a52');
  const voidWall = KEYS.matte('#6b5238'), voidFloor = KEYS.matte('#5a5040'), voidCeil = KEYS.matte('#8c7f66'), beamK = KEYS.matte('#3a2c1e'), courtK = KEYS.matte('#c2b68f');
  const brickR = KEYS.brick('#9a7048'), brickL = KEYS.brick('#a4795a'), creamK = KEYS.render('#b8a47c'), roofK = KEYS.roofM('#767a7a'), sashK = KEYS.matte('#8c7a55'), stepK = KEYS.render('#a09676'), urnK = KEYS.render('#b09860');
  const R = (byId.get(125442484) || [])[0], key = 'watson_brothers_building', name = 'Watson Brothers Building, 129 Margaret St';
  if (R) ids.add(R.id);
  if (!R || R.ring.length !== 4) return { key, name, ids, M };
  const ring = R.ring, dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const mk = (i, j) => [frame(ring[i], norm2([ring[j][0] - ring[i][0], ring[j][1] - ring[i][1]])), dist(ring[i], ring[j])];
  const [F, W] = mk(3, 0), [SW, LS] = mk(0, 1), [RE, LR] = mk(1, 2), [NE, LN] = mk(2, 3);   // Margaret St front (u from the NE end), SW flank, rear, NE (Beatrice Lane) flank
  const gAt = (Fr, u) => { const p = Fr.w(u, 0); return G(p[0], p[1]); };
  let gmax = -1e9; for (let u = 0; u <= W + 1e-6; u += 1) gmax = Math.max(gmax, gAt(F, u));
  const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6, PAR = 15.0, EAVE = 14.0, RIDGE = 16.6;
  const nF = nOf(F), q = (u, v, y) => P3(F, u, v, y), D = (u, hh) => gAt(F, u) + hh;
  const strip = (Fr, u0, u1, k, y0, y1, v = -0.03) => M.quad(k, P3(Fr, u0, v, y0), P3(Fr, u1, v, y0), P3(Fr, u1, v, y1), P3(Fr, u0, v, y1), nOf(Fr));
  const CV0 = 7.4, CV1 = 12.9, VD = LS - 0.2, vyc = Y(3.4), vfl = D(10.15, 0.03);
  // ---- walls: front with the carriage void cut out, brick flanks and rear
  strip(F, 0, CV0, render, base, Y(PAR)); strip(F, CV1, W, render, base, Y(PAR)); strip(F, CV0, CV1, render, vyc, Y(PAR));
  const wallTop = (Fr, Lf, k, a0, a1, topA, topB) => { strip(Fr, 0, a0, k, base, topA); strip(Fr, a0, Lf, k, base, topB); };
  strip(NE, 0, LN - 5, brickL, base, Y(EAVE + 0.4)); strip(NE, LN - 5, LN, brickL, base, Y(PAR));
  strip(SW, 5, LS, brickR, base, Y(EAVE + 0.4)); strip(SW, 0, 5, brickR, base, Y(PAR));
  strip(RE, 0, LR, brickR, base, Y(EAVE));
  for (const [Fr, a, b, yy] of [[NE, 0, LN - 5, EAVE + 0.4], [NE, LN - 5, LN, PAR], [SW, 5, LS, EAVE + 0.4], [SW, 0, 5, PAR]]) M.box(trim, Fr, a, b, -0.05, 0.1, Y(yy), Y(yy + 0.12));
  // NE flank: painted pale lower storey stepping with the lane's fall, one low arched opening towards the rear
  for (let a = 0; a < LN - 1e-6; a += 2.45) { const b = Math.min(LN, a + 2.45), m = (a + b) / 2; strip(NE, a, b, creamK, base, gAt(NE, m) + 3.7, 0.0); }
  M.arch(shade, P3(NE, 5.0, 0.0, gAt(NE, 5.0) + 0.05), NE.u, NE.v, 2.4, 2.8, 'round', 0.03);
  M.arch(KEYS.matte('#2a221b'), P3(NE, 5.0, 0.0, gAt(NE, 5.0) + 0.05), NE.u, NE.v, 2.0, 2.6, 'round', 0.06);
  // ---- roofs: three gables running front to back (grey corrugated iron), gable ends at the rear
  for (const c of [3.4, 10.2, 17.0]) {
    const sl = (RIDGE - EAVE) / 3.4;
    for (const sd of [-1, 1]) M.quad(roofK, q(c + sd * 3.4, -0.0, Y(EAVE)), q(c + sd * 3.4, -LN, Y(EAVE)), q(c, -LN, Y(RIDGE)), q(c, -0.0, Y(RIDGE)), [-sd * sl * F.u[0], 1, -sd * sl * F.u[1]]);
    const cr = W - c;   // rear frame runs the other way
    M.tri(brickR, P3(RE, cr - 3.4, -0.03, Y(EAVE)), P3(RE, cr + 3.4, -0.03, Y(EAVE)), P3(RE, cr, -0.03, Y(RIDGE)), nOf(RE));
    M.arch(shade, P3(RE, cr, 0, Y(3.0)), RE.u, RE.v, 1.9, 8.2, 'round', 0.04); M.arch(KEYS.matte('#3a2e22'), P3(RE, cr, 0, Y(3.0)), RE.u, RE.v, 1.6, 8.0, 'round', 0.08);
    M.box(beamK, RE, cr - 0.12, cr + 0.12, 0, 0.8, Y(RIDGE - 0.3), Y(RIDGE - 0.05));
    for (const sd of [-1, 1]) for (const s of [5.0, 9.0]) {
      M.arch(shade, P3(RE, cr + sd * 2.35, 0, Y(s) - 0.06), RE.u, RE.v, 0.95, 1.9, 'round', 0.03); M.arch(WATSON_INT, P3(RE, cr + sd * 2.35, 0, Y(s)), RE.u, RE.v, 0.75, 1.75, 'round', 0.06);
    }
  }
  // flank windows: arched, sparse, on the lane wall only (SW flank is a party wall)
  for (let u = 2.2; u <= LN - 4.0; u += 3.4) for (const s of [6.3, 10.3]) {
    M.arch(trim, P3(NE, u, 0, Y(s) - 0.06), NE.u, NE.v, 1.2, 2.1, 'round', 0.03); M.arch(WATSON_INT, P3(NE, u, 0, Y(s)), NE.u, NE.v, 0.95, 1.95, 'round', 0.06);
    glBars(M, sashK, P3(NE, u, 0, Y(s)), NE.u, NE.v, 0.95, 1.95, 1, 1, 0.1, 0.04, 1.45);
  }
  // ---- plinth following the footpath (open at the carriage void)
  for (let a = 0; a < W - 1e-6; a += 1) { const b = Math.min(W, a + 1), m = (a + b) / 2; if (m > CV0 && m < CV1) continue; M.box(gpil, F, a, b, 0, 0.1, D(m, -0.3), D(m, 0.6)); }
  // ---- ground pilasters (render imitating stone coursework), caps
  for (const c of [0.6, 6.8, 13.6, 19.8]) {
    const u0 = Math.max(0, c - 0.625), u1 = Math.min(W, c + 0.625), gp = gAt(F, c);
    M.box(gpil, F, u0, u1, 0, 0.16, gp - 0.3, Y(4.7)); M.box(lite, F, u0 - 0.08, u1 + 0.08, 0, 0.26, Y(4.7), Y(5.15));
    for (let y = gp + 0.9; y < Y(4.6); y += 0.62) M.quad(shade, q(u0, 0.165, y), q(u1, 0.165, y), q(u1, 0.165, y + 0.04), q(u0, 0.165, y + 0.04), nF);
  }
  // ---- ground cornice with dentils and a thin dark flashing line
  M.box(trim, F, -0.12, W + 0.12, 0, 0.6, Y(5.15), Y(5.8)); M.box(shade, F, -0.12, W + 0.12, 0.2, 0.62, Y(5.8), Y(5.86));
  for (let u = 0.1; u < W - 0.1; u += 0.36) M.quad(shade, q(u, 0.605, Y(5.28)), q(u + 0.17, 0.605, Y(5.28)), q(u + 0.17, 0.605, Y(5.48)), q(u, 0.605, Y(5.48)), nF);
  // ---- ground openings
  // NE portion: wide green roller shutter, blank pale band above
  M.arch(shade, q(3.4, 0.0, D(3.4, -0.0)), F.u, F.v, 5.8, Y(4.45) - gAt(F, 3.4), 'flat', 0.03);
  M.box(shutK, F, 0.65, 6.15, 0.02, 0.12, D(3.4, -0.2), Y(4.3));
  for (let y = D(3.4, 0.25); y < Y(4.25); y += 0.34) M.quad(slatK, q(0.65, 0.125, y), q(6.15, 0.125, y), q(6.15, 0.125, y + 0.05), q(0.65, 0.125, y + 0.05), nF);
  M.box(lite, F, 0.65, 6.15, 0, 0.1, Y(4.5), Y(5.0));
  // central carriage void: a real box 24 m deep with floor, ceiling, brick side walls, cross beams and a lit courtyard patch at the far end
  const nU = [F.u[0], 0, F.u[1]], nUn = [-F.u[0], 0, -F.u[1]], vv = -0.03;
  M.quad(voidFloor, q(CV0, vv, vfl), q(CV1, vv, vfl), q(CV1, -VD, vfl), q(CV0, -VD, vfl), [0, 1, 0]);
  M.quad(voidCeil, q(CV0, vv, vyc), q(CV1, vv, vyc), q(CV1, -VD, vyc), q(CV0, -VD, vyc), [0, -1, 0]);
  M.quad(voidWall, q(CV0, vv, vfl), q(CV0, -VD, vfl), q(CV0, -VD, vyc), q(CV0, vv, vyc), nU);
  M.quad(voidWall, q(CV1, vv, vfl), q(CV1, -VD, vfl), q(CV1, -VD, vyc), q(CV1, vv, vyc), nUn);
  M.quad(voidWall, q(CV0, -VD, vfl), q(CV1, -VD, vfl), q(CV1, -VD, vyc), q(CV0, -VD, vyc), nF);
  M.arch(courtK, q(10.15, -VD + 0.05, vfl), F.u, F.v, 2.0, 2.8, 'round', 0);
  for (const bv of [-4, -9, -14, -19]) M.box(beamK, F, CV0, CV1, bv - 0.15, bv + 0.15, vyc - 0.4, vyc);
  M.box(brickL, F, CV0 - 0.22, CV0, 0, 0.14, vfl - 0.3, Y(4.4)); M.box(brickL, F, CV1, CV1 + 0.22, 0, 0.14, vfl - 0.3, Y(4.4));
  M.box(shutK, F, CV0, CV1, 0.02, 0.14, vyc, Y(4.4)); M.box(lite, F, CV0, CV1, 0, 0.1, Y(4.4), Y(5.0));
  for (let y = vyc + 0.1; y < Y(4.35); y += 0.28) M.quad(slatK, q(CV0, 0.145, y), q(CV1, 0.145, y), q(CV1, 0.145, y + 0.04), q(CV0, 0.145, y + 0.04), nF);
  // SW portion: three segmental-arched openings with maroon hoods and keystones
  const seg = (k, u, w, y0, h, rise, off) => {
    const pts = [q(u - w / 2, off, y0), q(u + w / 2, off, y0)], yt = y0 + h - rise;
    for (let i = 0; i <= 6; i++) { const t = i / 6, uu = u + w / 2 - t * w, yy = yt + rise * (1 - Math.pow((2 * t - 1), 2)); pts.push(q(uu, off, yy)); }
    M.fan(k, pts, nF);
  };
  const headHood = (u, w, y0, h, rise, over) => { seg(hoodK, u, w + 0.4, y0, h + over, rise, 0.045); M.box(lite, F, u - 0.13, u + 0.13, 0, 0.14, y0 + h + over - 0.05, y0 + h + over + 0.38); };
  for (const [u, kind] of [[15.0, 'door'], [17.0, 'glazed'], [19.0, 'window']]) {
    const g0 = D(u, 0.05), cr = Y(3.9) - g0;
    headHood(u, 1.5, g0, cr, 0.35, 0.3);
    seg(shade, u, 1.5, g0, cr, 0.35, 0.06);
    if (kind === 'door') {
      M.box(doorK, F, u - 0.65, u + 0.65, 0.04, 0.14, g0, Y(2.7)); M.quad(shade, q(u - 0.5, 0.15, g0 + 0.3), q(u - 0.05, 0.15, g0 + 0.3), q(u - 0.05, 0.15, Y(2.5)), q(u - 0.5, 0.15, Y(2.5)), nF); M.quad(shade, q(u + 0.05, 0.15, g0 + 0.3), q(u + 0.5, 0.15, g0 + 0.3), q(u + 0.5, 0.15, Y(2.5)), q(u + 0.05, 0.15, Y(2.5)), nF);
      seg(WATSON_INT, u, 1.3, Y(2.8), Y(3.8) - Y(2.8), 0.3, 0.09); glBars(M, sashK, q(u, 0, Y(2.8)), F.u, F.v, 1.3, 0.9, 3, 0, 0.12, 0.04);
    } else if (kind === 'glazed') {
      M.box(doorK, F, u - 0.7, u + 0.0, 0.04, 0.14, g0, Y(3.0)); M.arch(glzK, q(u - 0.55, 0.15, g0 + 0.3), F.u, F.v, 0.8, Y(2.6) - g0 - 0.3, 'flat', 0.02);
      M.arch(glzK, q(u + 0.38, 0.1, g0 + 0.1), F.u, F.v, 0.62, Y(3.0) - g0 - 0.1, 'flat', 0.04); seg(WATSON_INT, u, 1.3, Y(3.05), Y(3.8) - Y(3.05), 0.3, 0.09);
    } else {
      M.arch(glzK, q(u, 0.1, Y(1.0)), F.u, F.v, 1.3, Y(3.8) - Y(1.0), 'flat', 0.05); M.box(trim, F, u - 0.85, u + 0.85, 0, 0.18, Y(0.85), Y(1.0)); M.box(hoodK, F, u - 0.75, u + 0.75, 0.04, 0.1, g0, Y(0.85));
      glBars(M, sashK, q(u, 0, Y(1.0)), F.u, F.v, 1.3, 2.8, 1, 2, 0.14, 0.05);
    }
    if (kind !== 'window') M.box(stepK, F, u - 0.85, u + 0.85, 0, 0.4, g0 - 0.3, g0 + 0.06);
  }
  // ---- upper storeys: windows (3 per portion per floor)
  const CS = [3.4, 10.2, 17.0];
  const hood2 = (u, w, y0, h) => { M.arch(hoodK, q(u, 0, y0 - 0.05), F.u, F.v, w + 0.42, h + 0.4, 'round', 0.04); M.box(lite, F, u - 0.13, u + 0.13, 0, 0.14, y0 + h + 0.2, y0 + h + 0.58); };
  for (const c of CS) for (const du of [-1.95, 0, 1.95]) {
    const u = c + du;
    // first floor: balustrade panel, segmental glass, hood
    M.quad(shade, q(u - 0.55, 0.05, Y(5.95)), q(u + 0.55, 0.05, Y(5.95)), q(u + 0.55, 0.05, Y(6.8)), q(u - 0.55, 0.05, Y(6.8)), nF); M.quad(lite, q(u - 0.35, 0.07, Y(6.375)), q(u, 0.07, Y(6.0)), q(u + 0.35, 0.07, Y(6.375)), q(u, 0.07, Y(6.75)), nF);
    M.box(trim, F, u - 0.78, u + 0.78, 0, 0.2, Y(6.8), Y(6.9));
    seg(hoodK, u, 1.55, Y(6.95), 2.3, 0.3, 0.04); M.box(lite, F, u - 0.13, u + 0.13, 0, 0.14, Y(9.2), Y(9.6));
    seg(WATSON_INT, u, 1.1, Y(6.95), 1.95, 0.3, 0.08); glBars(M, sashK, q(u, 0, Y(6.95)), F.u, F.v, 1.1, 1.65, 1, 1, 0.12, 0.045);
    // second floor: balustrade panel, round-headed glass
    M.quad(shade, q(u - 0.55, 0.05, Y(10.05)), q(u + 0.55, 0.05, Y(10.05)), q(u + 0.55, 0.05, Y(10.5)), q(u - 0.55, 0.05, Y(10.5)), nF);
    M.box(trim, F, u - 0.78, u + 0.78, 0, 0.2, Y(10.5), Y(10.6));
    hood2(u, 1.1, Y(10.65), 1.85); M.arch(WATSON_INT, q(u, 0, Y(10.65)), F.u, F.v, 1.1, 1.85, 'round', 0.08); glBars(M, sashK, q(u, 0, Y(10.65)), F.u, F.v, 1.1, 1.85, 1, 1, 0.12, 0.045, 1.3);
  }
  // string course with rosettes
  M.box(trim, F, 0, W, 0, 0.16, Y(9.65), Y(10.0));
  for (let u = 0.9; u < W; u += 1.95) M.quad(lite, q(u - 0.12, 0.165, Y(9.7)), q(u, 0.165, Y(9.66)), q(u + 0.12, 0.165, Y(9.7)), q(u, 0.165, Y(9.94)), nF);
  // ---- giant fluted Corinthian pilasters with capitals and masks
  for (const [u0, u1] of [[0, 0.9], [6.35, 7.25], [13.15, 14.05], [19.5, 20.4]]) {
    M.box(lite, F, u0, u1, 0, 0.2, Y(5.86), Y(12.6)); M.box(lite, F, u0 - 0.06, u1 + 0.06, 0, 0.26, Y(5.86), Y(6.3));
    for (let k = 1; k <= 4; k++) { const g = u0 + (u1 - u0) * k / 5; M.quad(shade, q(g - 0.025, 0.205, Y(6.5)), q(g + 0.025, 0.205, Y(6.5)), q(g + 0.025, 0.205, Y(12.1)), q(g - 0.025, 0.205, Y(12.1)), nF); }
    M.box(lite, F, u0 - 0.1, u1 + 0.1, 0, 0.32, Y(12.6), Y(13.3));
    M.quad(shade, q((u0 + u1) / 2 - 0.18, 0.325, Y(12.7)), q((u0 + u1) / 2 + 0.18, 0.325, Y(12.7)), q((u0 + u1) / 2 + 0.18, 0.325, Y(13.15)), q((u0 + u1) / 2 - 0.18, 0.325, Y(13.15)), nF);
  }
  // frieze (blank) and main cornice
  for (const c of CS) M.quad(shade, q(c - 2.5, 0.03, Y(13.04)), q(c + 2.5, 0.03, Y(13.04)), q(c + 2.5, 0.03, Y(13.27)), q(c - 2.5, 0.03, Y(13.27)), nF);
  M.box(trim, F, -0.12, W + 0.12, 0, 0.65, Y(13.3), Y(14.0));
  for (let u = 0.1; u < W - 0.1; u += 0.36) M.quad(shade, q(u, 0.655, Y(13.4)), q(u + 0.18, 0.655, Y(13.4)), q(u + 0.18, 0.655, Y(13.62)), q(u, 0.655, Y(13.62)), nF);
  // ---- balustrade, pedestal piers with urns
  const PI = [0.45, 6.8, 13.6, 19.95];
  M.box(lite, F, -0.1, W + 0.1, 0.1, 0.4, Y(14.0), Y(14.18)); M.box(lite, F, -0.1, W + 0.1, 0.1, 0.4, Y(14.82), Y(15.0));
  const edges = [0, 6.8 - 0.35, 6.8 + 0.35, 13.6 - 0.35, 13.6 + 0.35, W]; 
  for (let i = 0; i < edges.length; i += 2) M.quad(shade, q(edges[i], 0.02, Y(14.18)), q(edges[i + 1], 0.02, Y(14.18)), q(edges[i + 1], 0.02, Y(14.82)), q(edges[i], 0.02, Y(14.82)), nF);
  for (let u = 0.8; u < W - 0.5; u += 0.3) { if (PI.some((p) => Math.abs(p - u) < 0.55) || CS.some((c) => Math.abs(c - u) < 1.45)) continue; M.quad(lite, q(u - 0.07, 0.25, Y(14.18)), q(u + 0.07, 0.25, Y(14.18)), q(u + 0.045, 0.25, Y(14.5)), q(u - 0.045, 0.25, Y(14.5)), nF); M.quad(lite, q(u - 0.045, 0.25, Y(14.5)), q(u + 0.045, 0.25, Y(14.5)), q(u + 0.07, 0.25, Y(14.82)), q(u - 0.07, 0.25, Y(14.82)), nF); }
  for (const u of PI) {
    const a = Math.max(-0.05, u - 0.38), b = Math.min(W + 0.05, u + 0.38), c0 = Math.max(0.3, Math.min(W - 0.3, u)), p = F.w(c0, 0.2);
    M.box(lite, F, a, b, 0.05, 0.45, Y(14.0), Y(15.12)); M.box(trim, F, a - 0.07, b + 0.07, 0.03, 0.5, Y(15.12), Y(15.26));
    M.cylinder(urnK, p[0] + F.v[0] * 0.05, p[1] + F.v[1] * 0.05, 0.3, 0.13, Y(15.26), Y(15.95), 8, true); M.cylinder(urnK, p[0] + F.v[0] * 0.05, p[1] + F.v[1] * 0.05, 0.12, 0.2, Y(15.95), Y(16.4), 8, true);
  }
  // ---- portion pediments: tall arched pedestal block, scroll consoles, triangular pediment, finial
  for (const c of CS) {
    const y0 = Y(PAR + 1.6), apex = Y(PAR + 3.2), hw = 1.6;
    M.box(lite, F, c - 1.3, c + 1.3, 0.05, 0.4, Y(PAR), y0); M.arch(shade, q(c, 0.41, Y(PAR + 0.35)), F.u, F.v, 1.5, 1.1, 'round', 0);
    for (const sd of [-1, 1]) {
      M.quad(lite, q(c + sd * 1.3, 0.3, Y(PAR)), q(c + sd * 2.3, 0.3, Y(PAR)), q(c + sd * 1.75, 0.3, Y(PAR + 0.6)), q(c + sd * 1.3, 0.3, Y(PAR + 1.3)), nF);
      const o = []; for (let j = 0; j < 10; j++) { const a = j / 10 * Math.PI * 2; o.push(q(c + sd * 1.95 + Math.cos(a) * 0.27, 0.32, Y(PAR + 0.5) + Math.sin(a) * 0.27)); } M.fan(shade, o, nF);
    }
    M.box(trim, F, c - 1.75, c + 1.75, 0.02, 0.5, y0, y0 + 0.2);
    M.tri(shade, q(c - hw + 0.3, 0.2, y0 + 0.25), q(c + hw - 0.3, 0.2, y0 + 0.25), q(c, 0.2, apex - 0.5), nF);
    for (const sd of [-1, 1]) { const y1 = y0 + 0.2, o0 = q(c + sd * (hw + 0.15), 0.5, y1), o1 = q(c, 0.5, apex + 0.05), i0 = q(c + sd * (hw - 0.3), 0.5, y1), i1 = q(c, 0.5, apex - 0.5);
      M.quad(trim, o0, o1, i1, i0, nF); M.quad(lite, q(c + sd * (hw + 0.15), 0.05, y1), q(c, 0.05, apex + 0.05), o1, o0, [-sd * (apex - y1) * F.u[0] * 0.3, 1, -sd * (apex - y1) * F.u[1] * 0.3]); }
    M.box(lite, F, c - 0.28, c + 0.28, 0.1, 0.45, apex - 0.05, apex + 0.45);
  }
  return { key, name, ids, M };
}

function acmeEngineeringWorks(L, byId) {
  // [L162] Acme Engineering Works / HB Sales, 125 Margaret St (QHR listed): Frank Longland, 1912 (G. E. Day). A single-storey brick workshop (the OSM way 125718781, labelled "B.B. Sales 215 Margaret", is a
  // 13-level glass placeholder on the same 9.7 x 30 m plot). Freestyle Margaret St facade symmetrical about a wide central opening with arched double-hung sash windows either side, each opening under a
  // canvas awning; edge pilasters with rainwater heads, a rendered panel over the centre, a blank lettering band, a parapet with inverted semicircular cut-outs round a raised dentilled centrepiece with a
  // curved-top triangular pediment, and a gable roof behind. Rear: galvanised-iron extension and a water closet (extant 1913). One Commons photo (+/-0.7 m); the SW flank and rear are inferred (low confidence)
  // and the building steps down the 3.5 m fall to the rear. Abuts the SW wall of Watson Brothers (party wall not drawn); all front projections start 0.2 m clear of it. No lettering.
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const render = KEYS.render('#bc9564'), lite = KEYS.render('#c4a070'), trim = KEYS.render('#c09a6a'), shade = KEYS.matte('#8a7c66'), paint = KEYS.render('#c4aa7e'), plinK = KEYS.render('#8a7860');
  const awnK = KEYS.matte('#c8aa80'), valK = KEYS.matte('#b49870'), sashK = KEYS.matte('#988868'), roofK = KEYS.roofM('#767a7a'), ironK = KEYS.roofM('#7c807a'), ironR = KEYS.roofM('#757872'), doorK = KEYS.matte('#4a4034');
  const voidWall = KEYS.matte('#b0a488'), voidFloor = KEYS.matte('#988a70'), voidCeil = KEYS.matte('#b8aa90'), stepK = KEYS.render('#908468');
  const R = (byId.get(125718781) || [])[0], key = 'acme_engineering_works', name = 'Acme Engineering Works / HB Sales, 125 Margaret St';
  if (R) ids.add(R.id);
  if (!R || R.ring.length !== 5) return { key, name, ids, M };
  const ring = R.ring, dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const mk = (i, j) => [frame(ring[i], norm2([ring[j][0] - ring[i][0], ring[j][1] - ring[i][1]])), dist(ring[i], ring[j])];
  const [F, W] = mk(4, 0), [RE, LR] = mk(1, 2);   // Margaret St front (u from the Watson end, v outward NW); rear edge
  const gAt = (Fr, u) => { const p = Fr.w(u, 0); return G(p[0], p[1]); };
  const Yd = gAt(F, W / 2), Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6;
  const nF = nOf(F), q = (u, v, y) => P3(F, u, v, y), D = (u, hh) => gAt(F, u) + hh, DEP = dist(ring[4], ring[2]);
  const PAR = 6.5, EAVE = 6.0, RIDGE = 9.3, SLOPE = (RIDGE - EAVE) / (W / 2);
  const strip = (Fr, u0, u1, k, y0, y1, v = -0.03) => M.quad(k, P3(Fr, u0, v, y0), P3(Fr, u1, v, y0), P3(Fr, u1, v, y1), P3(Fr, u0, v, y1), nOf(Fr));
  // body point: a 0 = NE (Watson) edge .. 1 = SW edge, t 0 = street front .. 1 = rear (bilinear over the ring)
  const bp = (a, t, y) => { const f = [ring[4][0] * (1 - a) + ring[0][0] * a, ring[4][1] * (1 - a) + ring[0][1] * a], r = [ring[2][0] * (1 - a) + ring[1][0] * a, ring[2][1] * (1 - a) + ring[1][1] * a]; return [f[0] * (1 - t) + r[0] * t, y, f[1] * (1 - t) + r[1] * t]; };
  const nSW = [F.u[0], 0, F.u[1]], nNE = [-F.u[0], 0, -F.u[1]], nRE = [-F.v[0], 0, -F.v[1]];
  // tiers stepping down the fall: main block, mid block, iron extension (v < -20)
  const T0 = 0.004, TIERS = [[T0, 12 / DEP, 0, false], [12 / DEP, 20 / DEP, 1.4, false], [20 / DEP, 1, 2.8, true]];
  const tierAt = (t) => TIERS.find((x) => t >= x[0] && t <= x[1] + 1e-9) || TIERS[2];
  // ---- front wall (v = -0.03) with three openings; painted brick below the impost, render above
  const WIN = [1.45, 8.25], WW = 1.05, CO = [3.4, 6.3], SILL = 1.0, HEAD = 3.1, CHEAD = 3.15, IMP = 3.55, CF = D(CO[1], 0.03);
  const cols = [[0, WIN[0] - WW / 2, 0], [WIN[0] - WW / 2, WIN[0] + WW / 2, 1], [WIN[0] + WW / 2, CO[0], 0], [CO[0], CO[1], 2], [CO[1], WIN[1] - WW / 2, 0], [WIN[1] - WW / 2, WIN[1] + WW / 2, 1], [WIN[1] + WW / 2, W, 0]];
  for (const [a, b, kind] of cols) {
    const m = (a + b) / 2, gm = gAt(F, m);
    const lo0 = base, lo1 = Y(IMP), cap = (y0, y1, k) => strip(F, a, b, k, y0, y1);
    if (kind === 0) { cap(lo0, lo1, paint); cap(lo1, Y(6.1), render); }
    else if (kind === 1) { cap(lo0, D(m, SILL), paint); cap(D(m, HEAD), lo1, paint); cap(lo1, Y(6.1), render); }
    else { cap(lo0, CF, plinK); cap(D(m, CHEAD), lo1, paint); cap(lo1, Y(6.1), render); }
  }
  // wall above 6.1: side parapets with inverted semicircular cut-outs, raised centrepiece to the cornice
  const NC = [1.2, W - 1.2], NR = 0.4, CP = [2.2, 7.5];
  strip(F, CP[0], CP[1], render, Y(6.1), Y(7.0));
  for (const [a, b, c] of [[0, CP[0], NC[0]], [CP[1], W, NC[1]]]) {
    strip(F, a, c - NR, render, Y(6.1), Y(PAR)); strip(F, c + NR, b, render, Y(6.1), Y(PAR));
    for (const sd of [-1, 1]) { const pts = [q(c + sd * NR, -0.03, Y(6.1))]; for (let i = 6; i >= 0; i--) { const an = i / 6 * Math.PI / 2; pts.push(q(c + sd * NR * Math.cos(an), -0.03, Y(PAR) - NR * Math.sin(an))); } M.fan(render, pts, nF); }
  }
  // coping
  for (const [a, b] of [[0.2, NC[0] - NR], [NC[0] + NR, CP[0]], [CP[1], NC[1] - NR], [NC[1] + NR, W]]) M.box(trim, F, a, b, -0.03, 0.1, Y(PAR), Y(PAR + 0.1));
  // ---- plinth, impost, band, panel
  for (let a = 0.2; a < W - 1e-6; a += 1) { const b = Math.min(W, a + 1), m = (a + b) / 2; if (m > CO[0] - 0.2 && m < CO[1] + 0.2) continue; M.box(plinK, F, a, b, -0.03, 0.06, D(m, -0.3), D(m, 1.0)); }
  M.box(trim, F, 0.75, W - 0.6, -0.03, 0.08, Y(IMP - 0.06), Y(IMP + 0.06));
  M.box(trim, F, 0.75, W - 0.6, -0.03, 0.04, Y(5.5), Y(5.65));
  M.box(trim, F, 2.8, 6.9, -0.03, 0.04, Y(6.3), Y(6.85));
  for (const [a, b, y0, y1] of [[2.9, 6.8, 4.6, 4.7], [2.9, 6.8, 5.8, 5.9], [2.9, 3.0, 4.6, 5.9], [6.7, 6.8, 4.6, 5.9]]) M.box(lite, F, a, b, -0.03, 0.05, Y(y0), Y(y1));
  // ---- pilasters with caps and rainwater heads (start at u = 0.2: Watson overhangs 0.14 beyond the party wall)
  for (const [a, b] of [[0.2, 0.75], [W - 0.55, W]]) {
    const gp = gAt(F, (a + b) / 2);
    M.box(lite, F, a, b, -0.03, 0.12, gp - 0.25, Y(6.9)); M.box(trim, F, Math.max(0.2, a - 0.04), Math.min(W, b + 0.04), -0.03, 0.17, Y(6.9), Y(7.02));
    M.box(shade, F, a + 0.15, b - 0.15, 0.12, 0.28, Y(5.5), Y(5.78));
  }
  // ---- dentilled cornice and curved-top pediment over the centrepiece
  M.box(trim, F, 2.2, 7.5, -0.03, 0.14, Y(7.0), Y(7.2));
  for (let u = 2.3; u < 7.4; u += 0.26) M.box(lite, F, u, u + 0.12, 0.14, 0.18, Y(7.0), Y(7.1));
  const PC = W / 2, PS = 0.5 / 1.45, pp = (du, y) => q(PC + du, 0.05, y);   // [L170] pediment flattened onto the wall (no deep coplanar gap for SSAO)
  const PH = 0.5;   // shoulder height; apex 0.75 m above the base (low curved-top pediment)
  const ped = [pp(-2.45, Y(7.2)), pp(2.45, Y(7.2)), pp(1.0, Y(7.2 + PH)), pp(0.5, Y(7.2 + PH + 0.17)), pp(0, Y(7.2 + PH + 0.25)), pp(-0.5, Y(7.2 + PH + 0.17)), pp(-1.0, Y(7.2 + PH))];
  M.fan(lite, ped, nF);
  for (const sd of [-1, 1]) { const o0 = q(PC + sd * 2.5, 0.08, Y(7.2)), o1 = q(PC + sd * 1.0, 0.08, Y(7.2 + PH + 0.06)), i0 = q(PC + sd * 2.1, 0.08, Y(7.2)), i1 = q(PC + sd * 0.9, 0.08, Y(7.2 + PH - 0.12)); M.quad(trim, o0, o1, i1, i0, nF); }
  M.box(trim, F, PC - 2.5, PC + 2.5, -0.03, 0.08, Y(7.2), Y(7.26));
  // gable end closing the roof behind the pediment (set back so it never fights the wall)
  const gb = (a, y) => bp(a, T0, y);
  M.tri(render, gb(0, Y(EAVE)), gb(1, Y(EAVE)), gb(0.5, Y(RIDGE)), nF);
  // ---- ground openings
  // centre opening: deep shop recess (3 m) with lit floor / back wall, transom glass, bars, piers' corbels
  const CY1 = D(4.85, CHEAD), CV = 3.0;
  M.quad(voidFloor, q(CO[0], -0.03, CF), q(CO[1], -0.03, CF), q(CO[1], -CV, CF), q(CO[0], -CV, CF), [0, 1, 0]);
  M.quad(voidCeil, q(CO[0], -0.03, CY1), q(CO[1], -0.03, CY1), q(CO[1], -CV, CY1), q(CO[0], -CV, CY1), [0, -1, 0]);
  M.quad(voidWall, q(CO[0], -0.03, CF), q(CO[0], -CV, CF), q(CO[0], -CV, CY1), q(CO[0], -0.03, CY1), [F.u[0], 0, F.u[1]]);
  M.quad(voidWall, q(CO[1], -0.03, CF), q(CO[1], -CV, CF), q(CO[1], -CV, CY1), q(CO[1], -0.03, CY1), [-F.u[0], 0, -F.u[1]]);
  M.quad(voidWall, q(CO[0], -CV, CF), q(CO[1], -CV, CF), q(CO[1], -CV, CY1), q(CO[0], -CV, CY1), nF);
  M.arch(ACME_INT, q(4.85, -0.5, Y(2.55)), F.u, F.v, 2.9, CY1 - Y(2.55), 'flat', 0);   // transom glass (night glow)
  M.box(sashK, F, CO[0], CO[1], -0.55, -0.45, Y(2.45), Y(2.55)); M.box(sashK, F, CO[0], CO[1], -0.55, -0.45, CF, CF + 0.1);
  for (const u of [3.4 + 0.05, 4.85, 6.3 - 0.05]) M.box(sashK, F, u - 0.04, u + 0.04, -0.55, -0.45, Y(2.55), CY1);
  M.box(sashK, F, 4.85 - 0.04, 4.85 + 0.04, -0.55, -0.45, CF, Y(2.55));
  // flanking double-hung sashes in 0.5 m reveals
  for (const c of WIN) {
    const g0 = D(c, SILL), g1 = D(c, HEAD), a = c - WW / 2, b = c + WW / 2, RV = 0.14;
    M.quad(trim, q(a, -0.03, g0), q(b, -0.03, g0), q(b, -RV, g0), q(a, -RV, g0), [0, 1, 0]); M.quad(trim, q(a, -0.03, g1), q(b, -0.03, g1), q(b, -RV, g1), q(a, -RV, g1), [0, -1, 0]);
    M.quad(trim, q(a, -0.03, g0), q(a, -RV, g0), q(a, -RV, g1), q(a, -0.03, g1), [F.u[0], 0, F.u[1]]); M.quad(trim, q(b, -0.03, g0), q(b, -RV, g0), q(b, -RV, g1), q(b, -0.03, g1), [-F.u[0], 0, -F.u[1]]);
    M.arch(ACME_INT, q(c, -RV, g0), F.u, F.v, WW, g1 - g0, 'flat', 0);
    glBars(M, sashK, q(c, -0.03, g0), F.u, F.v, WW, g1 - g0, 2, 2, -0.08, 0.06); M.box(sashK, F, a, b, -0.11, -0.07, (g0 + g1) / 2 - 0.05, (g0 + g1) / 2 + 0.05); M.box(sashK, F, a, b, -0.11, -0.07, g0, g0 + 0.09); M.box(sashK, F, a, b, -0.11, -0.07, g1 - 0.09, g1);
    M.box(trim, F, a - 0.08, b + 0.08, -0.03, 0.1, g0 - 0.07, g0);   // sill
  }
  // corbels at each jamb (start clear of the left pilaster)
  for (const [a, b] of [[0.78, WIN[0] - WW / 2], [WIN[0] + WW / 2, WIN[0] + WW / 2 + 0.28], [CO[0] - 0.28, CO[0]], [CO[1], CO[1] + 0.28], [WIN[1] - WW / 2 - 0.28, WIN[1] - WW / 2], [WIN[1] + WW / 2, W - 0.55]])
    M.box(trim, F, a, b, -0.03, 0.08, Y(2.7), Y(3.5));
  // ---- canvas awnings [L170]: a real sloped canopy (wall arc at the impost, bowed front edge ~1 m out and lower) with a thin valance, so there is a clear lit gap instead of a coplanar skirt
  const awning = (c, w, apex) => {
    const N = 10, rise = apex - IMP, pts = [];
    for (let i = 0; i <= N; i++) { const s = -1 + 2 * i / N, k = Math.sqrt(Math.max(0, 1 - s * s)); pts.push([q(c + s * w / 2, 0.045, Y(IMP) + rise * k), q(c + s * w / 2, 0.07 + 0.04 * k, Y(3.5)), q(c + s * w / 2, 0.07 + 0.04 * k, Y(3.3))]); }
    for (let i = 0; i < N; i++) {
      const a = pts[i], b = pts[i + 1];
      for (const sd of [1, -1]) {
        M.quad(awnK, a[0], b[0], b[1], a[1], [0, sd, 0]); M.quad(valK, a[1], b[1], b[2], a[2], [sd * F.v[0], 0, sd * F.v[1]]);
      }
    }
  };
  awning(4.85, 3.45, 4.5); awning(WIN[0], 1.75, 4.4); awning(WIN[1], 1.75, 4.4);
  // ---- roofs: gable along the plot, stepping down the fall; no overhang NE (Watson wall) or front/rear, 0.25 m eave on the SW side
  const ov = (a, t, y) => { const p = bp(a, t, y); return a >= 1 ? [p[0] + F.u[0] * 0.25, y - 0.25 * SLOPE, p[2] + F.u[1] * 0.25] : p; };
  for (const [t0, t1, drop, isIron] of TIERS) {
    const e = Y(EAVE - drop), r = Y(RIDGE - drop), rk = isIron ? ironR : roofK;
    M.quad(rk, bp(0, t0, e), bp(0, t1, e), bp(0.5, t1, r), bp(0.5, t0, r), [-F.u[0] * SLOPE, 1, -F.u[1] * SLOPE]);
    M.quad(rk, ov(1, t0, e), ov(1, t1, e), bp(0.5, t1, r), bp(0.5, t0, r), [F.u[0] * SLOPE, 1, F.u[1] * SLOPE]);
    // ridge cap + corrugation ribs
    M.box(isIron ? ironK : trim, frame(bp(0.5, t0, 0).filter((_, i) => i !== 1), norm2([ring[2][0] - ring[4][0], ring[2][1] - ring[4][1]])), 0, (t1 - t0) * DEP, -0.1, 0.1, r, r + 0.08);
  }
  // risers between tiers (main wall rising above the lower block) and the rear gable end
  for (let i = 0; i < TIERS.length - 1; i++) {
    const t = TIERS[i][1], dh = TIERS[i + 1][2], d0 = TIERS[i][2];
    for (const [a0, a1] of [[0, 0.5], [1, 0.5]]) {
      const lowE = Y(EAVE - dh), lowR = Y(RIDGE - dh), hiE = Y(EAVE - d0), hiR = Y(RIDGE - d0);
      M.quad(i === 0 ? paint : paint, bp(a0, t, lowE), bp(a1, t, lowR), bp(a1, t, hiR), bp(a0, t, hiE), nRE);
    }
    void d0;
  }
  const rEave = Y(EAVE - 2.8), rRidge = Y(RIDGE - 2.8);
  M.quad(ironK, bp(0, 1, base), bp(1, 1, base), bp(1, 1, rEave), bp(0, 1, rEave), nRE); M.tri(ironK, bp(0, 1, rEave), bp(1, 1, rEave), bp(0.5, 1, rRidge), nRE);
  // ---- SW flank: painted brick for the first 20 m, galvanised iron beyond; NE stub (exposed beyond Watson) in iron; party wall not drawn
  for (const [t0, t1, drop, isIron] of TIERS) {
    const top = Y(EAVE - drop);
    M.quad(isIron ? ironK : paint, bp(1, t0, base), bp(1, t1, base), bp(1, t1, top), bp(1, t0, top), nSW);
    const ts = Math.max(t0, 24.5 / DEP);
    if (isIron) { M.quad(ironK, bp(0, ts, base), bp(0, t1, base), bp(0, t1, top), bp(0, ts, top), nNE); }
    if (isIron) {
      const L2 = (t1 - t0) * DEP;
      for (let s = 0.6; s < L2 - 0.3; s += 0.6) { const t = t0 + s / DEP; M.quad(ironR, bp(1, t - 0.02 / DEP, base + 1.2), bp(1, t + 0.04 / DEP, base + 1.2), bp(1, t + 0.04 / DEP, top - 0.1), bp(1, t - 0.02 / DEP, top - 0.1), nSW); }
    }
  }
  // SW flank sparse small windows (kept brown, not black) and the rear wall's door and window
  const swW = [[2.5, 0], [6.5, 0], [10.0, 0], [14.5, 1.4], [18.0, 1.4]];
  for (const [s, drop] of swW) {
    const t = s / DEP, P = bp(1, t, Y(1.0 - drop) + 0.35);
    M.arch(trim, [P[0] - 0, P[1] - 0.08, P[2]], [-F.v[0], -F.v[1]], F.u.slice(), 1.3, 1.78, 'flat', 0.03);
    M.arch(ACME_INT, P, [-F.v[0], -F.v[1]], F.u.slice(), 1.1, 1.6, 'flat', 0.06);
    glBars(M, sashK, P, [-F.v[0], -F.v[1]], F.u.slice(), 1.1, 1.6, 1, 1, 0.1, 0.045);
  }
  { const P = bp(0.7, 1, Y(-2.8) + 0.05); M.box(doorK, frame([P[0], P[2]], norm2([ring[2][0] - ring[1][0], ring[2][1] - ring[1][1]])), -0.5, 0.5, 0.0, 0.07, P[1], P[1] + 2.1); }
  // ---- water closet stub at the rear, NE side
  { const w0 = LR - 0.3 - 1.8, w1 = LR - 0.3, y0 = base, y1 = Y(-2.8) + 2.45;
    M.box(ironK, RE, w0, w1, 0, 1.4, y0, y1, { top: true });
    M.quad(ironR, ...[[w0, 1.45], [w1, 1.45], [w1, -0.02], [w0, -0.02]].map(([u, v], i) => P3(RE, u, v, y1 + (i < 2 ? 0.0 : 0.35))), [0, 1, 0]);
    M.box(doorK, RE, w0 + 0.45, w0 + 1.25, 1.4, 1.46, Y(-2.8) + 0.05, Y(-2.8) + 2.0); }
  return { key, name, ids, M };
}

function faulding(L, byId) {
  // [L164] F. H. Faulding & Co Warehouse, 168 Charlotte St (Brisbane Heritage Register): a single-storey rendered Edwardian/classical shopfront between the Exchange Hotel (SW, party wall drawn by
  // the hotel) and a lawn (NE). OSM way 108180190 (labelled "Queensland Holocaust Museum", 1-level concrete box) is replaced. Charlotte St front, 9.6 m: terracotta-painted plinth, pale cream render piers,
  // two blue-grey glass-block panels flanking a timber door with lattice transom, a wide 3-light window over a recessed panel, a blank notice window, a khaki head course, frieze, cornice, plain parapet and a
  // raised centre parapet with low curved slopes, a central rib and urn finial. One Commons photo (+/-0.2 m); the NE flank, rear and roof are inferred. No lettering, no awning.
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z);
  const wall = KEYS.render('#cdbc9e'), flk = KEYS.render('#c4b8a0'), trim = KEYS.render('#bca884'), plin = KEYS.render('#7c4c3c'), doorK = KEYS.matte('#c4aa78'), blockK = KEYS.matte('#706e6c'), mortar = KEYS.matte('#a4a8a6');
  const roofK = KEYS.roofM('#6a6e6e'), voidFloor = KEYS.matte('#b4a688'), voidCeil = KEYS.matte('#c0b498'), voidWall = KEYS.matte('#c4b898'), rearK = KEYS.render('#c4b8a0');
  const R = (byId.get(108180190) || [])[0], key = 'faulding_warehouse', name = 'F. H. Faulding & Co Warehouse, 168 Charlotte St';
  if (R) ids.add(R.id);
  if (!R || R.ring.length < 4) return { key, name, ids, M };
  const ring = R.ring, n = ring.length, dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  // street front = the single ~9.6 m edge (ring 1 -> 2 in OSM order); u runs from the hotel (SW) end, v outward to Charlotte St
  let fi = -1; for (let i = 0; i < n; i++) { const l = dist(ring[i], ring[(i + 1) % n]); if (l > 8.6 && l < 10.6) { fi = i; break; } }
  if (fi < 0) return { key, name, ids, M };
  const B = ring[fi], C = ring[(fi + 1) % n], W = dist(B, C);
  const F = frame(B, norm2([C[0] - B[0], C[1] - B[1]]));
  { const mid = F.w(W / 2, 0.5); if (inRing(ring, mid[0], mid[1])) return { key, name, ids, M }; }   // unexpected winding: keep the placeholder rather than mirror the photo
  const gAt = (u, v = 0) => { const p = F.w(u, v); return G(p[0], p[1]); };
  const Yd = Math.max(gAt(0), gAt(W / 2), gAt(W)) + 0.1, Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6;
  const nF = nOf(F), q = (u, v, y) => P3(F, u, v, y), nU = [F.u[0], 0, F.u[1]], nUm = [-F.u[0], 0, -F.u[1]];
  const strip = (u0, u1, k, y0, y1, v = 0) => { if (u1 - u0 < 1e-4 || y1 - y0 < 1e-4) return; M.quad(k, q(u0, v, y0), q(u1, v, y0), q(u1, v, y1), q(u0, v, y1), nF); };
  const PAR = 5.3, HEAD = 3.95, PL = 0.85;
  // openings: [u0, u1, sill, head, kind]
  const OP = [[0.59, 1.53, PL, 3.69, 'block'], [1.53, 2.56, 0.0, 3.26, 'door'], [2.56, 3.41, PL, 3.69, 'block'], [4.37, 7.40, 1.96, 3.69, 'win'], [8.46, 9.32, 0.95, 2.9, 'note']];
  // ---- front wall (v = 0): piers full height, plinth strip, wall above each opening, below-sill panels
  const cuts = [0, ...OP.flatMap((o) => [o[0], o[1]]), W].sort((a, b) => a - b);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], b = cuts[i + 1], m = (a + b) / 2, o = OP.find((p) => m > p[0] && m < p[1]);
    if (!o) { strip(a, b, plin, base, Y(PL)); strip(a, b, wall, Y(PL), Y(PAR)); continue; }
    if (o[4] === 'door') { strip(a, b, plin, base, Y(0.05)); strip(a, b, wall, Y(o[3]), Y(PAR)); continue; }
    strip(a, b, plin, base, Y(PL)); if (o[2] > PL) strip(a, b, wall, Y(PL), Y(o[2])); strip(a, b, wall, Y(o[3]), Y(PAR));
  }
  // ---- openings: real reveals to a back plane, then the fill
  const RV = 0.3;
  const reveal = (a, b, y0, y1, rv, kF, kC, kW) => {
    M.quad(kF, q(a, 0, y0), q(b, 0, y0), q(b, -rv, y0), q(a, -rv, y0), [0, 1, 0]);
    M.quad(kC, q(a, 0, y1), q(b, 0, y1), q(b, -rv, y1), q(a, -rv, y1), [0, -1, 0]);
    M.quad(kW, q(a, 0, y0), q(a, -rv, y0), q(a, -rv, y1), q(a, 0, y1), nU);
    M.quad(kW, q(b, 0, y0), q(b, -rv, y0), q(b, -rv, y1), q(b, 0, y1), nUm);
  };
  const back = (a, b, y0, y1, rv, k) => M.quad(k, q(a, -rv, y0), q(b, -rv, y0), q(b, -rv, y1), q(a, -rv, y1), nF);
  // glass-block panels: recessed 0.25 with a blue-grey face and a pale mortar grid
  for (const [a, b] of [[0.59, 1.53], [2.56, 3.41]]) {
    const y0 = Y(PL), y1 = Y(3.69), w = b - a, rv = 0.25;
    reveal(a, b, y0, y1, rv, trim, trim, trim); back(a, b, y0, y1, rv, blockK);
    glBars(M, mortar, q((a + b) / 2, 0, y0), F.u, F.v, w, y1 - y0, 4, 12, -rv + 0.02, 0.025, y1 - y0);
    M.box(trim, F, a - 0.0, b, -rv, -rv + 0.04, y1 - 0.4, y1 - 0.34);   // lattice transom rail
  }
  // door: recess 0.3, khaki leaf with X-brace panel, lattice transom above a plain infill
  { const [a, b] = [1.53, 2.56], rv = 0.3;
    reveal(a, b, Y(0.05), Y(3.69), rv, voidFloor, trim, trim);
    back(a, b, Y(0.05), Y(3.69), rv, voidWall);
    M.box(doorK, F, a + 0.06, b - 0.06, -rv - 0.0, -rv + 0.08, Y(0.1), Y(2.10));
    M.box(trim, F, a + 0.18, b - 0.18, -rv + 0.08, -rv + 0.11, Y(0.3), Y(1.9));
    M.box(doorK, F, a + 0.06, b - 0.06, -rv, -rv + 0.06, Y(2.10), Y(3.26));
    M.arch(FAULD_INT, q((a + b) / 2, -rv + 0.06, Y(3.28)), F.u, F.v, b - a - 0.12, 0.38, 'flat', 0);
    glBars(M, doorK, q((a + b) / 2, -rv + 0.06, Y(3.28)), F.u, F.v, b - a - 0.12, 0.38, 4, 1, 0.02, 0.03, 0.38); }
  // main window: 0.6 m void, glazed back at -0.45 in a khaki frame (3 x 2 lights + 3 small top lights), recessed panel below
  { const [a, b] = [4.37, 7.40], y0 = Y(1.96), y1 = Y(3.69), cx = (a + b) / 2, w = b - a;
    reveal(a, b, y0, y1, RV, trim, trim, trim); back(a, b, y0, y1, RV, voidWall);
    M.arch(FAULD_INT, q(cx, -0.22, y0), F.u, F.v, w, y1 - y0, 'flat', 0);
    M.box(doorK, F, a, b, -0.26, -0.18, y0, y0 + 0.07); M.box(doorK, F, a, b, -0.26, -0.18, y1 - 0.07, y1); M.box(doorK, F, a, b, -0.26, -0.18, Y(3.28), Y(3.34));
    for (let i = 0; i <= 3; i++) { const u = a + (w - 0.07) * i / 3; M.box(doorK, F, u, u + 0.07, -0.26, -0.18, y0, y1); }
    M.box(doorK, F, a, b, -0.26, -0.18, (y0 + Y(3.28)) / 2, (y0 + Y(3.28)) / 2 + 0.06);
    // rendered panel below the sill with a shallow moulded frame
    const p0 = Y(PL + 0.14), p1 = Y(1.96 - 0.14);
    for (const [u0, u1, v0, v1] of [[a + 0.1, b - 0.1, p0, p0 + 0.07], [a + 0.1, b - 0.1, p1 - 0.07, p1], [a + 0.1, a + 0.17, p0, p1], [b - 0.17, b - 0.1, p0, p1]]) M.box(trim, F, u0, u1, 0, 0.04, v0, v1);
    M.box(trim, F, a - 0.06, b + 0.06, 0, 0.06, y0 - 0.07, y0); }
  // notice window (blank): 0.4 void, dim interior, pale frame
  { const [a, b] = [8.46, 9.32], y0 = Y(0.95), y1 = Y(2.9);
    reveal(a, b, y0, y1, 0.3, trim, trim, trim); back(a, b, y0, y1, 0.3, voidWall);
    M.arch(FAULD_INT, q((a + b) / 2, -0.22, y0), F.u, F.v, b - a, y1 - y0, 'flat', 0);
    M.box(doorK, F, a, b, -0.26, -0.2, y0, y0 + 0.06); M.box(doorK, F, a, b, -0.26, -0.2, y1 - 0.06, y1); M.box(doorK, F, a, a + 0.06, -0.26, -0.2, y0, y1); M.box(doorK, F, b - 0.06, b, -0.26, -0.2, y0, y1);
    M.box(trim, F, a - 0.05, b + 0.05, 0, 0.06, y0 - 0.07, y0); }
  // ---- head course, frieze and cornice (relief kept small and clear of the hotel pier)
  M.box(trim, F, 0.05, W, 0, 0.05, Y(3.69 + 0.02), Y(HEAD));
  M.box(trim, F, 0.05, W, 0, 0.12, Y(4.20), Y(4.30));
  M.box(trim, F, 0.05, W, 0, 0.18, Y(4.30), Y(4.63));
  for (let u = 0.2; u < W - 0.15; u += 0.4) M.box(trim, F, u, u + 0.12, 0.18, 0.2, Y(4.30), Y(4.42));   // sparse dentils
  M.box(trim, F, 0.05, W, 0, 0.06, Y(PAR - 0.07), Y(PAR));   // parapet cap line
  // ---- raised centre parapet: flat shoulders at 5.56, low curved slopes to a 6.0 peak at u 5.88, rib and urn
  { const c0 = 5.88, hw = 2.52, SH = 5.56, PK = 6.0, prof = [];
    for (let i = 0; i <= 20; i++) { const u = c0 - hw + 2 * hw * i / 20, d = Math.abs(u - c0), k = d > 1.45 ? 0 : 0.5 * (1 + Math.cos(Math.PI * d / 1.45)); prof.push([u, SH + (PK - SH) * k]); }
    const T = 0.3, bot = [[c0 - hw, PAR], [c0 + hw, PAR]];
    M.fan(wall, [q(bot[0][0], 0, Y(PAR)), q(bot[1][0], 0, Y(PAR)), ...prof.slice().reverse().map(([u, h]) => q(u, 0, Y(h)))], nF);
    M.fan(wall, [q(bot[0][0], -T, Y(PAR)), q(bot[1][0], -T, Y(PAR)), ...prof.slice().reverse().map(([u, h]) => q(u, -T, Y(h)))], [-nF[0], 0, -nF[2]]);
    for (let i = 0; i + 1 < prof.length; i++) { const [u0, h0] = prof[i], [u1, h1] = prof[i + 1]; M.quad(trim, q(u0, 0.04, Y(h0)), q(u1, 0.04, Y(h1)), q(u1, -T, Y(h1)), q(u0, -T, Y(h0)), [0, 1, 0]); }
    M.quad(wall, q(c0 - hw, 0, Y(PAR)), q(c0 - hw, -T, Y(PAR)), q(c0 - hw, -T, Y(SH)), q(c0 - hw, 0, Y(SH)), nUm);
    M.quad(wall, q(c0 + hw, 0, Y(PAR)), q(c0 + hw, -T, Y(PAR)), q(c0 + hw, -T, Y(SH)), q(c0 + hw, 0, Y(SH)), nU);
    M.box(trim, F, c0 - 0.2, c0 + 0.2, 0, 0.04, Y(PAR + 0.1), Y(5.95));   // central rib
    for (const u of [3.2, 8.55]) M.box(trim, F, u - 0.08, u + 0.08, -0.1, 0.06, Y(PAR), Y(5.6));   // scroll acroteria
    const cp = F.w(c0, -0.15); M.cylinder(trim, cp[0], cp[1], 0.12, 0.2, Y(PK), Y(PK + 0.22), 10, true); M.cylinder(trim, cp[0], cp[1], 0.12, 0.05, Y(PK + 0.22), Y(PK + 0.4), 10, true); M.box(trim, F, c0 - 0.2, c0 + 0.2, -0.35, 0.05, Y(PK - 0.03), Y(PK)); }
  // ---- NE flank (C -> D), rear and roof; the SW party wall (A-B) belongs to the Exchange Hotel
  const iC = (fi + 1) % n, iB = fi, iA = (fi + n - 1) % n, iD = (fi + 2) % n;
  const yP = Y(PAR), yR = Y(4.4);
  { const c = ring[iC], d = ring[iD], nn = norm2([d[1] - c[1], c[0] - d[0]]), sgn = inRing(ring, (c[0] + d[0]) / 2 + nn[0], (c[1] + d[1]) / 2 + nn[1]) ? -1 : 1;
    M.quad(flk, [c[0], base, c[1]], [d[0], base, d[1]], [d[0], yR, d[1]], [c[0], yP, c[1]], [sgn * nn[0], 0, sgn * nn[1]]);
 }
  {
    for (let k = 0; k < n; k++) { const i = (iD + k) % n, j = (i + 1) % n; if (i === iA) break; const a = ring[i], b = ring[j];
      const nn = norm2([b[1] - a[1], a[0] - b[0]]), sg = inRing(ring, (a[0] + b[0]) / 2 + nn[0] * 0.3, (a[1] + b[1]) / 2 + nn[1] * 0.3) ? -1 : 1;
      M.quad(rearK, [a[0], base, a[1]], [b[0], base, b[1]], [b[0], yR, b[1]], [a[0], yR, a[1]], [sg * nn[0], 0, sg * nn[1]]); } }
  M.cap(roofK, ring, yR);
  // inner face of the front wall above the roof (parapet backs), so the roof edge reads
  M.quad(wall, q(0, -0.02, yR), q(W, -0.02, yR), q(W, -0.02, yP), q(0, -0.02, yP), [-nF[0], 0, -nF[2]]);
  return { key, name, ids, M };
}

// ---- Transcontinental Hotel, 462-468 George St (F. D. G. Stanley 1883-84, QHR 600122). [S] Wikipedia/QHR text + Commons Transcontinental_Hotel_Brisbane_2021 / from_North-East_2016 / Roma_St P1220543:
// a three-storey rendered hotel block (74 ft = 22.5 m, eight bays of French lights) with two cast-iron filigree balconies (1.4 m deep, post-supported, curved sheet-iron roof over the top one), a post-supported curved
// awning over the footpath, a bracketed cornice and balustraded parapet with end piers and a central segmental gable holding a plain disc (the 1884 date and the name are not modelled), standing beside a lower
// two-storey annex (arched first-floor windows, cornice, balustrade, flat shop awning). The whole building is painted off-white (2021 photos). OSM way 153774395 (36.9 x 14.0 m): front on the long SE side
// (ring edge 1, u from the annex end at 0 to the hotel end at W), annex u 0..14.4, hotel u 14.4..W. The end and rear walls are plain render with sashes [I]. Heights [I] +-0.3 m from the photo: first floor 4.2,
// second floor 8.1, cornice 12.3, parapet 13.0, gable disc 14.7, annex parapet 9.6. No lettering, no signs.
function transcontinentalHotel(L, byId) {
  const M = meshSet(), ids = new Set(), G = (x, z) => L.terrainY(x, z), key = 'transcontinental_hotel', name = 'Transcontinental Hotel (George St)';
  const wall = KEYS.render('#b8b8b0'), trim = KEYS.render('#c0c0b8'), annW = KEYS.render('#bababa'), slab = KEYS.render('#b0b0aa'), sashK = KEYS.render('#d0d0c8'), bal = KEYS.iron('#d0d0c8'), post = KEYS.iron('#c8c8c0');
  const roofK = KEYS.roofM('#6a6e70'), balRoof = KEYS.roofM('#5e6264'), awnK = KEYS.roofM('#6a6e70'), discK = KEYS.render('#a4a49c'), gl = 'glass_window|' + snap('#7c8890');
  const R = (byId.get(153774395) || [])[0];
  if (R) ids.add(R.id);
  if (!R || R.ring.length !== 5) return { key, name, ids, M };
  const ring = R.ring, E = edgesOf(ring); if (E.length !== 5) return { key, name, ids, M };
  const F = foF(ring[1], E[1].n), W = Math.hypot(ring[2][0] - ring[1][0], ring[2][1] - ring[1][1]), D = 14.0, UA = 14.4, UH = W - UA;
  { const m = F.w(W / 2, -D / 2); if (!inRing(ring, m[0], m[1])) return { key, name, ids, M }; }   // unexpected winding: keep the placeholder
  const Gf = (u, v = 0) => { const q = F.w(u, v); return G(q[0], q[1]); };
  let gmax = -1e9; for (let u = 0; u <= W; u += 1.5) gmax = Math.max(gmax, Gf(u, 0));
  const Yd = gmax + 0.2, Y = (h) => Yd + h, base = Math.min(...ring.map((p) => G(p[0], p[1]))) - 0.6;
  const Y1 = Y(4.2), Y2 = Y(8.1), YE = Y(12.3), YPT = Y(13.0), YA = Y(8.75);
  const Fe = foF(F.w(W, 0), F.u), Fs = foF(F.w(0, 0), [-F.u[0], -F.u[1]]), Fr = foF(F.w(W, -D), [-F.v[0], -F.v[1]]), Fh = foF(F.w(UA, 0), [-F.u[0], -F.u[1]]);
  const q3 = (Fo, s, v, y) => P3(Fo, s, v, y), wq = (k, Fo, s0, s1, y0, y1, v = 0) => { if (s1 - s0 > 1e-4 && y1 - y0 > 1e-4) M.quad(k, q3(Fo, s0, v, y0), q3(Fo, s1, v, y0), q3(Fo, s1, v, y1), q3(Fo, s0, v, y1), nOf(Fo)); };
  // ---- plain wall planes: rear (NW), SW end, hotel party wall above the annex, hotel roof and annex roof
  wq(wall, Fr, 0, UH, base, YPT); wq(annW, Fr, UH, W, base, YA);
  wq(annW, Fs, -D, 0, base, YA); wq(wall, Fh, -D, 0, YA, YPT);
  M.cap(roofK, [F.w(UA, 0), F.w(W, 0), F.w(W, -D), F.w(UA, -D)], YE, true); M.cap(roofK, [F.w(0, 0), F.w(UA, 0), F.w(UA, -D), F.w(0, -D)], YA - 0.05, true); twoSided(M, roofK);
  // ---- opening helper: a ground-floor wall plane (v = 0) in frame Fo from s0..s1 up to yz, with real reveals to a back panel at depth.
  // op = [a, b, sill, apex, kind, depth]; the pieces between openings, under sills and over heads are separate quads.
  const ground = (Fo, s0, s1, ops, yz, wk) => {
    const cuts = [s0, ...ops.flatMap((o) => [o[0], o[1]]), s1];
    for (let i = 0; i + 1 < cuts.length; i += 2) wq(wk, Fo, cuts[i], cuts[i + 1], base, yz);
    for (const [a, b, y0, top, kind, d] of ops) {
      const uc = (a + b) / 2, w = b - a, hw = w / 2, ys = kind === 'round' ? top - hw : top;
      wq(wk, Fo, a, b, base, y0);
      if (kind === 'round') archSpan(M, wk, trim, Fo, a, b, 0, ys, yz, d); else { wq(wk, Fo, a, b, top, yz); M.quad(trim, q3(Fo, a, 0, top), q3(Fo, b, 0, top), q3(Fo, b, -d, top), q3(Fo, a, -d, top), [0, -1, 0]); }
      M.quad(trim, q3(Fo, a, 0, y0), q3(Fo, b, 0, y0), q3(Fo, b, -d, y0), q3(Fo, a, -d, y0), [0, 1, 0]);
      M.quad(trim, q3(Fo, a, 0, y0), q3(Fo, a, -d, y0), q3(Fo, a, -d, ys), q3(Fo, a, 0, ys), [Fo.u[0], 0, Fo.u[1]]);
      M.quad(trim, q3(Fo, b, 0, y0), q3(Fo, b, -d, y0), q3(Fo, b, -d, ys), q3(Fo, b, 0, ys), [-Fo.u[0], 0, -Fo.u[1]]);
      M.arch(TC_INT, q3(Fo, uc, -d, y0), Fo.u, Fo.v, w, top - y0, kind, 0);
      glBars(M, sashK, q3(Fo, uc, -d, y0), Fo.u, Fo.v, w, top - y0, 1, 1, 0.05, 0.05, kind === 'round' ? top - y0 - hw : top - y0);
    }
  };
  // ---- front: hotel block ground floor (8 bays), annex ground floor (5 shop bays)
  const BW = UH / 8, bc = (i) => UA + BW * (i + 0.5);
  { const ops = []; for (let i = 0; i < 8; i++) { if (i === 4) ops.push([bc(i) - 0.9, bc(i) + 0.9, Y(0.15), Y(3.45), 'round', 0.6]); else if (i === 7) ops.push([bc(i) - 0.65, bc(i) + 0.65, Y(0.15), Y(3.2), 'round', 0.5]); else ops.push([bc(i) - 0.55, bc(i) + 0.55, Y(0.9), Y(3.4), 'round', 0.35]); }
    ground(F, UA, W, ops, Y(3.5), wall); }
  { const AW = UA / 5, ops = []; for (let i = 0; i < 5; i++) ops.push([AW * (i + 0.5) - 1.1, AW * (i + 0.5) + 1.1, Y(0.45), Y(3.0), 'flat', 0.07]);
    ground(F, 0, UA, ops, Y(3.3), annW); }
  wq(wall, F, UA, W, Y(3.5), YE); wq(annW, F, 0, UA, Y(3.3), YA);
  // French lights: eight bays per floor onto the balconies
  for (let i = 0; i < 8; i++) for (const yb of [Y1 + 0.15, Y2 + 0.15]) { win(M, F, bc(i), 0, yb, 1.3, 2.3, 'flat', gl, trim, 0.05); glBars(M, sashK, q3(F, bc(i), 0, yb), F.u, F.v, 1.3, 2.3, 2, 2, 0.075, 0.05, 2.3); }
  // ---- NE end (George St side) of the hotel block: painted rendered end elevation. [L170] Three bays: ground arched openings, first-floor arched sashes with keystones, second-floor sashes
  // with flat hoods, corner pilasters, frieze, bracketed cornice and a raised central parapet; all flat trim at >= 0.1 m relief.
  { ground(Fe, 0, D, [[3.5 - 0.55, 3.5 + 0.55, Y(0.9), Y(3.4), 'round', 0.35], [7 - 0.55, 7 + 0.55, Y(0.9), Y(3.4), 'round', 0.35], [10.5 - 0.7, 10.5 + 0.7, Y(0.15), Y(3.3), 'round', 0.45]], Y(3.5), wall);
    wq(wall, Fe, 0, D, Y(3.5), YE);
    for (const s of [3.5, 7, 10.5]) {
      { const yb = Y1 + 0.4, h = 2.1; win(M, Fe, s, 0, yb, 1.1, h, 'round', TC_INT, trim, 0.05); glBars(M, sashK, q3(Fe, s, 0, yb), Fe.u, Fe.v, 1.1, h, 1, 1, 0.075, 0.05, h - 0.55); M.box(trim, Fe, s - 0.14, s + 0.14, 0, 0.12, yb + h + 0.02, yb + h + 0.34); }
      { const yb = Y2 + 0.6, h = 2.1; win(M, Fe, s, 0, yb, 1.1, h, 'flat', TC_INT, trim, 0.05); glBars(M, sashK, q3(Fe, s, 0, yb), Fe.u, Fe.v, 1.1, h, 2, 2, 0.075, 0.05, h); M.box(trim, Fe, s - 0.8, s + 0.8, 0, 0.12, yb + h + 0.13, yb + h + 0.3); M.box(trim, Fe, s - 0.8, s + 0.8, 0, 0.12, yb - 0.2, yb - 0.1); }
    }
    for (const [a, b] of [[0.0, 0.45], [D - 0.45, D]]) M.box(trim, Fe, a, b, 0, 0.1, base, YE - 0.55);
    M.box(trim, Fe, 0, D, 0, 0.1, Y(3.5), Y(3.7));
    M.box(trim, Fe, 0.45, D - 0.45, 0, 0.08, YE - 1.05, YE - 0.55);
    for (let u = 0.6; u < D - 0.4; u += 0.8) M.box(trim, Fe, u, u + 0.2, 0.35, 0.45, YE - 0.5, YE - 0.1);
    M.box(trim, Fe, 0, D, -0.05, 0.4, YE, YE + 0.18);
    M.box(trim, Fe, 5.0, 9.0, 0, 0.3, YE + 0.18, YE + 0.75); M.box(trim, Fe, 4.85, 9.15, -0.05, 0.36, YE + 0.75, YE + 0.9);
    M.box(trim, F, W, W + 0.08, -D, 0, Y1 - 0.12, Y1 + 0.12); M.box(trim, F, W, W + 0.08, -D, 0, Y2 - 0.12, Y2 + 0.12); }
  // ---- rear (NW): hotel part and annex part, sashes only
  for (const s of [2.4, 6.8, 11.2, 15.6, 20.0]) for (const [yb, h] of [[Y(0.9), 1.6], [Y1 + 0.4, 2.1], [Y2 + 0.6, 2.1]]) { if (s > UH - 0.8) continue; win(M, Fr, s, 0, yb, 1.0, h, 'flat', gl, trim, 0.05); glBars(M, sashK, q3(Fr, s, 0, yb), Fr.u, Fr.v, 1.0, h, 2, 2, 0.075, 0.05, h); }
  for (const s of [UH + 3.0, UH + 7.2, UH + 11.4]) for (const yb of [Y(0.9), Y(4.9)]) { win(M, Fr, s, 0, yb, 1.0, yb === Y(0.9) ? 1.6 : 2.1, yb === Y(0.9) ? 'flat' : 'round', gl, trim, 0.05); }
  // ---- annex SW end wall: two arched first-floor windows and a door-less plain ground storey
  for (const s of [-3.5, -10.5]) { win(M, Fs, s, 0, Y(4.9), 1.1, 2.1, 'round', TC_INT, trim, 0.05); glBars(M, sashK, q3(Fs, s, 0, Y(4.9)), Fs.u, Fs.v, 1.1, 2.1, 1, 1, 0.075, 0.05, 1.55); }
  // ---- annex front: arched windows with keystones, pilasters, string course, cornice, balustrade
  { const AW = UA / 5;
    for (let i = 0; i <= 5; i++) { const u = Math.min(UA - 0.2, Math.max(0.2, i * AW)); M.box(trim, F, u - 0.2, u + 0.2, 0, 0.1, Y(3.3), Y(8.3)); }
    for (let i = 0; i < 5; i++) { const c = AW * (i + 0.5); win(M, F, c, 0, Y(4.9), 1.1, 2.15, 'round', TC_INT, trim, 0.05); glBars(M, sashK, q3(F, c, 0, Y(4.9)), F.u, F.v, 1.1, 2.15, 1, 1, 0.075, 0.05, 1.6); M.box(trim, F, c - 0.14, c + 0.14, 0, 0.12, Y(4.9 + 2.15 + 0.05), Y(4.9 + 2.15 + 0.4)); M.box(trim, F, c - 0.7, c + 0.7, 0, 0.1, Y(4.78), Y(4.9)); }
    M.box(trim, F, 0, UA, 0, 0.1, Y(4.05), Y(4.4));
    M.box(trim, F, 0, UA, 0, 0.3, Y(8.2), Y(8.55)); M.box(trim, F, -0.05, UA, 0, 0.36, Y(8.55), Y(8.75), { bottom: true });
    balus(M, trim, F, 0.3, UA - 0.3, 0.15, Y(8.75), 0.85, 0.42, 0.07);
    M.box(trim, F, -0.05, 0.3, -0.02, 0.36, Y(8.75), Y(9.6)); M.box(trim, F, UA - 0.3, UA, -0.02, 0.36, Y(8.75), Y(9.6));
    M.box(trim, Fs, -D, 0, 0, 0.3, Y(8.2), Y(8.55));   // SW end cornice
  }
  // flat shop awning over the annex
  M.box(awnK, F, 0.1, UA - 0.1, 0.06, 2.3, Y(3.4), Y(3.58), { bottom: true });
  // ---- hotel front: corner piers, bracketed cornice, balustraded parapet with piers and ball finials, central segmental gable with a plain disc
  for (const u of [UA + 0.05, W - 0.45]) M.box(trim, F, u, u + 0.4, 0, 0.1, Y(3.5), YE - 0.55);
  M.box(trim, F, UA, W, 0, 0.06, Y(11.35), Y(11.5));
  M.box(trim, F, UA, W + 0.35, 0, 0.35, YE - 0.55, YE, { bottom: true });
  for (let u = UA + 0.4; u < W - 0.2; u += 0.8) M.box(trim, F, u, u + 0.2, 0.35, 0.45, YE - 0.5, YE - 0.1);   // modillions
  M.box(trim, F, UA, W + 0.35, -0.05, 0.4, YE, YE + 0.18);
  balus(M, trim, F, UA + 0.55, W - 0.55, 0.2, YE + 0.18, 0.62, 0.42, 0.07);
  M.box(trim, F, W, W + 0.35, -D, 0, YE - 0.55, YE);
  balus(M, trim, Fe, 0.55, D - 0.55, 0.2, YE + 0.18, 0.62, 0.42, 0.07);
  for (const u of [UA + 0.35, W - 0.35]) { M.box(trim, F, u - 0.28, u + 0.28, -0.05, 0.5, YE, YE + 0.9); M.box(trim, F, u - 0.34, u + 0.34, -0.1, 0.56, YE + 0.9, YE + 1.0); const p = F.w(u, 0.22); M.cylinder(trim, p[0], p[1], 0.17, 0.1, YE + 1.0, YE + 1.34, 8, true); }
  { const uc = UA + UH / 2 - 0.1, hw = 3.1, prof = [], top = (du) => { const a = Math.abs(du); if (a <= 2.0) return 13.9 + 0.8 * Math.cos(Math.PI / 2 * a / 2.0); return 13.0 + 0.9 * (hw - a) / (hw - 2.0); };
    for (let i = 0; i <= 24; i++) { const du = -hw + 2 * hw * i / 24; prof.push([uc + du, top(du)]); }
    const fp = (v) => [q3(F, uc - hw, v, YPT - 0.05), q3(F, uc + hw, v, YPT - 0.05), ...prof.slice().reverse().map(([u, h]) => q3(F, u, v, Yd + h))];
    M.fan(wall, fp(0.1), nOf(F)); M.fan(wall, fp(-0.2), [-nOf(F)[0], 0, -nOf(F)[2]]);
    for (let i = 0; i + 1 < prof.length; i++) { const [u0, h0] = prof[i], [u1, h1] = prof[i + 1]; M.quad(trim, q3(F, u0, 0.1, Yd + h0), q3(F, u1, 0.1, Yd + h1), q3(F, u1, -0.2, Yd + h1), q3(F, u0, -0.2, Yd + h0), [0, 1, 0]); }
    const dc = F.w(uc, 0.16), disc = []; for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; disc.push(q3(F, uc + Math.cos(a) * 0.62, 0.16, Yd + 14.05 + Math.sin(a) * 0.62)); }
    M.fan(discK, disc, nOf(F));
    const ring2 = []; for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; ring2.push(q3(F, uc + Math.cos(a) * 0.8, 0.14, Yd + 14.05 + Math.sin(a) * 0.8)); }
    M.fan(trim, ring2, nOf(F));
    M.cylinder(trim, F.w(uc, 0)[0] + F.v[0] * 0.0, F.w(uc, 0)[1], 0.07, 0.03, Yd + 14.85, Yd + 15.5, 6, true); void dc; }
  // ---- two cast-iron balconies (1.4 m deep) and the post-supported curved awning, over the hotel block
  const VD = 1.4, AD = 2.6;
  for (const [yy, ysn] of [[Y1, 0], [Y2, 1]]) {
    M.box(slab, F, UA, W, 0.06, VD, yy - 0.2, yy, { bottom: true });
    M.box(slab, F, UA, W, VD - 0.04, VD + 0.04, yy - 0.45, yy - 0.2, { top: false });   // filigree frieze under the slab edge (flat band)
    balus(M, bal, F, UA + 0.05, W - 0.05, VD - 0.1, yy, 1.0, 0.4, 0.05);
    balus(M, bal, Fe, -VD + 0.1, -0.1, -0.1, yy, 1.0, 0.4, 0.05); balus(M, bal, Fh, 0.1, VD - 0.1, -0.1, yy, 1.0, 0.4, 0.05); void ysn;
  }
  // iron posts every two bays, ground to the top-balcony roof
  for (let k = 0; k <= 4; k++) { const u = UA + 0.3 + k * (UH - 0.6) / 4; M.box(post, F, u - 0.06, u + 0.06, VD - 0.16, VD - 0.04, Y1, Y2 - 0.2); M.box(post, F, u - 0.06, u + 0.06, VD - 0.16, VD - 0.04, Y2, Y(10.6)); }
  // curved top-balcony roof (sheet iron): eave 10.5 at the rail, rising to 11.5 at the wall
  { const pr = [[VD + 0.1, 10.5], [VD * 0.62, 10.95], [0.4, 11.3], [0.08, 11.5]], u0 = UA - 0.05, u1 = W + 0.05;
    for (let i = 0; i + 1 < pr.length; i++) M.quad(balRoof, q3(F, u0, pr[i][0], Yd + pr[i][1]), q3(F, u1, pr[i][0], Yd + pr[i][1]), q3(F, u1, pr[i + 1][0], Yd + pr[i + 1][1]), q3(F, u0, pr[i + 1][0], Yd + pr[i + 1][1]), [F.v[0] * 0.4, 0.9, F.v[1] * 0.4]);
    M.quad(trim, q3(F, u0, VD + 0.1, Y(10.2)), q3(F, u1, VD + 0.1, Y(10.2)), q3(F, u1, VD + 0.1, Y(10.55)), q3(F, u0, VD + 0.1, Y(10.55)), nOf(F));   // valance
    for (const [uu, sg] of [[u0, -1], [u1, 1]]) M.fan(trim, [...pr.map(([v, h]) => q3(F, uu, v, Yd + h)), q3(F, uu, 0.08, Y(10.5))], [sg * F.u[0], 0, sg * F.u[1]]); }
  twoSided(M, balRoof);
  // curved footpath awning on posts: 4.0 at the wall to a 3.55 fascia at 2.6 m
  { const pr = [[0.1, 4.02], [1.3, 3.96], [2.0, 3.8], [AD, 3.58]], u0 = UA - 0.15, u1 = W + 0.15;
    for (let i = 0; i + 1 < pr.length; i++) M.quad(roofK, q3(F, u0, pr[i][0], Yd + pr[i][1]), q3(F, u1, pr[i][0], Yd + pr[i][1]), q3(F, u1, pr[i + 1][0], Yd + pr[i + 1][1]), q3(F, u0, pr[i + 1][0], Yd + pr[i + 1][1]), [F.v[0] * 0.3, 0.95, F.v[1] * 0.3]);
    M.quad(slab, q3(F, u0, AD, Y(3.25)), q3(F, u1, AD, Y(3.25)), q3(F, u1, AD, Y(3.62)), q3(F, u0, AD, Y(3.62)), nOf(F));   // fascia
    M.quad(roofK, q3(F, u0, 0.1, Y(3.98)), q3(F, u0, AD, Y(3.58)), q3(F, u1, AD, Y(3.58)), q3(F, u1, 0.1, Y(3.98)), [0, -1, 0]);
    for (let k = 0; k <= 4; k++) { const u = UA + 0.3 + k * (UH - 0.6) / 4, g = Gf(u, AD - 0.1); M.box(post, F, u - 0.06, u + 0.06, AD - 0.16, AD - 0.04, g - 0.3, Y(3.25)); } }
  twoSided(M, roofK);
  return { key, name, ids, M };
}

// ---- The Deanery (Adelaide House), 417 Ann St (Andrew Petrie c1853 for Dr Hobbs, two-level timber verandahs Robin Dods c1909; QHR 600078). [S] Wikipedia/QHR + Commons dean_adel1 / dean_hobbs1 / dean_sw / dean_built:
// 600 mm random Brisbane tuff with sandstone dressings, two storeys plus attic under a nearly pyramidal silver-metal hip with hipped dormers (two a side), chimneys at the end hips, a lower rendered rear wing,
// and a two-level timber verandah on the Adelaide St (SE) front with a pedimented entry bay and a freestone pilastered porch; the NE end of the upper verandah is enclosed in white weatherboard.
// Plan from the 18-vertex ring: frame O = ring[17], u bearing 49.6 (NE, along the SE front), v = SE toward Adelaide St. Main block u -6.7..10.2 x v 5.4..17.7, verandah v 17.7..19.4 (entry v 20.0),
// rear wing u -9.56..2.0 x v 0..6.56 (the small notch at u 0..2, v 0..1.9 is closed). Heights [I] +-0.3 m from photo scaling: plinth +0.5, deck +3.5, eaves +7.2, apex +9.9, chimneys +11.
// Datum: groundY (flat 29.0 over the site; the real cliff is not in the game terrain), plinth skirt to the lowest ground under the plan.
function deanery(L, byId) {
  const M = meshSet(), ids = new Set(), key = 'the_deanery', name = 'The Deanery (417 Ann St)';
  const R0 = (byId.get(106225770) || [])[0];
  if (!R0 || R0.ring.length !== 18) return { key, name, ids, M };
  const ring = R0.ring, O = ring[17]; if (Math.hypot(O[0] - 946.32, O[1] - 28.27) > 0.6) return { key, name, ids, M };   // unexpected outline: keep the placeholder
  ids.add(R0.id);
  const gnd = L.groundY ? L.groundY : (x, z) => L.terrainY(x, z) + (L.maskAt && L.groundField ? [0, L.groundField.lift.road, L.groundField.lift.walk, L.groundField.lift.path, L.groundField.lift.ballast][L.maskAt(x, z)] || 0 : 0);
  const F = frame(O, [0.76154, -0.64812]);
  const stone = KEYS.stone('#6a5440'), dress = KEYS.stone('#cdb48a'), plinthK = KEYS.stone('#97805a'), roofK = KEYS.matte('#05182c'), roofV = KEYS.matte('#0a1a28');
  const BARK = KEYS.matte('#2a2d30'), post = KEYS.timber('#d8cfa6'), white = KEYS.timber('#f2f2ec'), paint = KEYS.matte('#dde3e2'), rendK = KEYS.render('#e6d6b6'), soffK = KEYS.matte('#e6dcc0'), chimK = KEYS.brick('#7a4a38'), chimB = KEYS.brick('#6a4030');
  const Yd = gnd(955, 38), Y = (h) => Yd + h;
  let gmin = 1e9; for (const [a, b] of [[-9, 0], [-9, 6], [0, 2], [-6, 12], [0, 12], [9, 12], [9, 6], [-6, 18], [0, 19], [6, 18], [-9, 3]]) { const q = F.w(a, b); gmin = Math.min(gmin, gnd(q[0], q[1])); }
  const base = Math.min(gmin, Yd) - 0.3, EV = 7.2, APX = 9.9;
  const [MU0, MU1, MV0, MV1] = [-6.7, 10.2, 5.4, 17.7], VD = 12.3, MW = 16.9;
  const Q = (k, a, b, c, d, n) => M.quad(k, a, b, c, d, n);
  // frames for the four faces of a rectangle (v outward, s along): 0 NW (s from u1 to u0), 1 NE, 2 SE (s from u0), 3 SW (s from v0)
  const sides = (u0, v0, W, D) => rectSides(frame(F.w(u0, v0), F.u), W, D);
  const MS = sides(MU0, MV0, MW, VD), WS = sides(-9.56, 0, 11.56, 6.56);
  // a barred sash: white surround + frame, mid-tone glass interior (lit dimly at night), vertical rods or a muntin grid
  const sash = (Fo, s, y, w, h, o = {}) => {
    const d0 = o.d || 0;
    M.arch(white, P3(Fo, s, d0, Y(y) - 0.08), Fo.u, Fo.v, w + 0.24, h + 0.16, 'flat', 0.02, 3);
    M.arch(DEAN_INT, P3(Fo, s, d0, Y(y)), Fo.u, Fo.v, w, h, 'flat', 0.045, 3);
    glBars(M, o.bar || white, P3(Fo, s, d0, Y(y)), Fo.u, Fo.v, w, h, o.nv ?? 2, o.nh ?? 1, 0.065, o.bar ? 0.08 : 0.05, h);
    if (o.sill !== false) M.box(dress, Fo, s - w / 2 - 0.1, s + w / 2 + 0.1, d0, d0 + 0.12, Y(y) - 0.16, Y(y) - 0.08, { bottom: true });
  };
  const rods = (Fo, s, y, w, h, n) => { for (let i = 0; i < n; i++) { const u = s + (i / (n - 1) - 0.5) * (w - 0.08); M.quad(BARK, P3(Fo, u - 0.03, 0.1, Y(y)), P3(Fo, u + 0.03, 0.1, Y(y)), P3(Fo, u + 0.03, 0.1, Y(y + h)), P3(Fo, u - 0.03, 0.1, Y(y + h)), nOf(Fo)); } };
  // ---- main stone block
  M.box(stone, F, MU0, MU1, MV0, MV1, base, Y(EV));
  M.box(plinthK, F, MU0 - 0.06, MU1 + 0.06, MV0 - 0.06, MV1 + 0.06, base, Y(0.55), { top: true });
  M.box(dress, F, MU0 - 0.08, MU1 + 0.08, MV0 - 0.08, MV1 + 0.08, Y(3.2), Y(3.5), { bottom: true });   // tooled sandstone band at the first-floor deck
  // rubble tuff: flush courses of small random blocks (0.012 proud), brown tones with sandstone, seeded per face
  const BLK = [KEYS.stone('#6a5644'), KEYS.stone('#76604a'), KEYS.stone('#7e664f'), KEYS.stone('#94795c'), KEYS.stone('#52402f')];
  MS.forEach(({ Fo, len }, si) => { let row = 0; for (let yy = 0.15; yy < 6.9; yy += 0.24, row++) { if (yy > 2.95 && yy < 3.6) continue;
    let s0 = hash01('dr' + si, row, 9) * 0.3, k = 0; while (s0 < len - 0.25) { const w = 0.16 + Math.pow(hash01('dr' + si, row, k + 20), 1.6) * 0.75, r = hash01('dr' + si, row * 31 + k, 5);
      if (r < 0.78) { const q = hash01('dr' + si, row * 17 + k, 6), ci = q < 0.16 ? 4 : q < 0.4 ? 0 : q < 0.68 ? 1 : q < 0.92 ? 2 : 3, w2 = Math.min(w, len - 0.1 - s0), h = 0.2 + hash01('dr' + si, row, k + 50) * 0.03;
        M.quad(BLK[ci], P3(Fo, s0, 0.012, Y(yy)), P3(Fo, s0 + w2, 0.012, Y(yy)), P3(Fo, s0 + w2, 0.012, Y(yy + h)), P3(Fo, s0, 0.012, Y(yy + h)), nOf(Fo)); }
      s0 += w + 0.03; k++; } } });
  // ---- SE (Adelaide St) face windows: ground storey barred, upper level French doors behind the verandah
  { const Fo = MS[2].Fo; for (const u of [-4.7, -2.3, 3.5, 5.3, 8.3]) { const s = u - MU0; sash(Fo, s, 0.9, 0.9, 1.4, { nv: 1, nh: 1, bar: BARK }); rods(Fo, s, 0.9, 0.9, 1.4, 5); }
    for (const u of [-4.8, -2.4, 0.3, 3.0, 5.4]) { sash(Fo, u - MU0, 3.65, 0.95, 2.35, { nv: 2, nh: 3, sill: false }); M.box(dress, Fo, u - MU0 - 0.7, u - MU0 + 0.7, 0, 0.12, Y(6.16), Y(6.4), { bottom: true }); } }
  // ---- SW side (alley)
  { const Fo = MS[3].Fo; for (const v of [9.2, 14.6]) sash(Fo, v - MV0, 4.85, 0.93, 1.6, { nv: 2, nh: 2 });
    for (const [v, w] of [[9.2, 0.93], [12.0, 0.65], [14.7, 0.93]]) { sash(Fo, v - MV0, 1.6, w, 1.4, { nv: 1, nh: 1, bar: BARK }); rods(Fo, v - MV0, 1.6, w, 1.4, 4); } }
  // ---- NE side: assumed 2 + 2 windows
  { const Fo = MS[1].Fo; for (const v of [9.8, 14.2]) { const s = MV1 - v; sash(Fo, s, 4.85, 0.93, 1.6, { nv: 2, nh: 2 }); sash(Fo, s, 1.6, 0.93, 1.4, { nv: 1, nh: 1, bar: BARK }); rods(Fo, s, 1.6, 0.93, 1.4, 4); } }
  // ---- NW rear (the part above the wing)
  { const Fo = MS[0].Fo; for (const u of [4.6, 8.4]) { const s = MU1 - u; sash(Fo, s, 4.85, 0.93, 1.6, { nv: 2, nh: 2 }); sash(Fo, s, 1.6, 0.93, 1.4, { nv: 1, nh: 1, bar: BARK }); rods(Fo, s, 1.6, 0.93, 1.4, 4); } }
  // ---- sandstone quoins at the four corners of the main block (0.1 m proud, alternating long and short)
  for (const [cu, cv, su, sv] of [[MU0, MV0, -1, -1], [MU1, MV0, 1, -1], [MU1, MV1, 1, 1], [MU0, MV1, -1, 1]]) for (let k = 0, yy = 0.6; yy < EV - 0.4; k++, yy += 0.4) { if (yy > 2.9 && yy < 3.6) continue; const ln = k % 2 ? 0.28 : 0.5, ln2 = k % 2 ? 0.5 : 0.28, ua = su < 0 ? cu - 0.1 : cu - ln, ub = su < 0 ? cu + ln : cu + 0.1, va = sv < 0 ? cv - 0.1 : cv - ln2, vb = sv < 0 ? cv + ln2 : cv + 0.1; M.box(dress, F, ua, ub, va, vb, Y(yy), Y(yy + 0.34), { top: false }); }
  // ---- hipped silver roof (rise 2.7 over a 6.15 run), pale soffit under the 0.7 m eaves
  M.hip(roofK, F, MU0, MU1, MV0, MV1, Y(EV), Y(APX), 0.7);
  { const o = 0.7, ys = Y(EV - 0.3), pts = [[MU0, MV0], [MU1, MV0], [MU1, MV1], [MU0, MV1]], out = [[MU0 - o, MV0 - o], [MU1 + o, MV0 - o], [MU1 + o, MV1 + o], [MU0 - o, MV1 + o]];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, a = F.w(...pts[i]), b = F.w(...pts[j]), c = F.w(...out[j]), d = F.w(...out[i]); M.quad(soffK, [a[0], ys, a[1]], [b[0], ys, b[1]], [c[0], ys, c[1]], [d[0], ys, d[1]], [0, -1, 0]); } }
  // eave fascia (white) all round, bottom:true
  { const o = 0.7, drop = (APX - EV) * o / (VD / 2), y0 = Y(EV) - drop - 0.14, y1 = Y(EV) - drop;
    for (const [a, b] of [[MU0 - o, MU1 + o]]) { M.box(white, F, a, b, MV0 - o - 0.02, MV0 - o + 0.02, y0, y1, { top: false }); M.box(white, F, a, b, MV1 + o - 0.02, MV1 + o + 0.02, y0, y1, { top: false }); }
    M.box(white, F, MU0 - o - 0.02, MU0 - o + 0.02, MV0 - o, MV1 + o, y0, y1, { top: false }); M.box(white, F, MU1 + o - 0.02, MU1 + o + 0.02, MV0 - o, MV1 + o, y0, y1, { top: false }); }
  // ---- dormers: Fd origin on the wall plane at the dormer's u, v outward; inset e metres up the slope. Roof surface y = EV + 0.439 e
  const hr = (e) => Y(EV + (APX - EV) / (VD / 2) * e);
  const dormer = (Fd, e0, e1) => {
    const hw = 0.85, yb = hr(e0) - 0.06, wt = hr(e0) + 1.1, rg = wt + 0.55, nz = (sx) => [sx * Fd.u[0], 0, sx * Fd.u[1]];
    const pt = (s, d, y) => P3(Fd, s, d, y);
    M.quad(paint, pt(-hw, -e0, yb), pt(hw, -e0, yb), pt(hw, -e0, wt), pt(-hw, -e0, wt), nOf(Fd));
    M.tri(paint, pt(-hw, -e0, wt), pt(hw, -e0, wt), pt(0, -e0, rg), nOf(Fd));
    M.quad(paint, pt(-hw, -e1, hr(e1) - 0.05), pt(hw, -e1, hr(e1) - 0.05), pt(hw, -e1, wt), pt(-hw, -e1, wt), [-Fd.v[0], 0, -Fd.v[1]]);
    M.tri(paint, pt(-hw, -e1, wt), pt(hw, -e1, wt), pt(0, -e1, rg), [-Fd.v[0], 0, -Fd.v[1]]);
    for (const sx of [-1, 1]) M.quad(paint, pt(sx * hw, -e0, yb), pt(sx * hw, -e1, hr(e1) - 0.05), pt(sx * hw, -e1, wt), pt(sx * hw, -e0, wt), nz(sx));
    for (const sx of [-1, 1]) { const q = (s, d, y) => pt(s, d, y);
      M.quad(roofK, q(sx * (hw + 0.14), -e0 + 0.2, wt - 0.08), q(sx * (hw + 0.14), -e1, wt - 0.08), q(0, -e1, rg + 0.03), q(0, -e0 + 0.2, rg + 0.03), [sx * 0.45 * Fd.u[0], 1, sx * 0.45 * Fd.u[1]]);
      M.quad(soffK, q(sx * hw, -e0, wt - 0.01), q(sx * (hw + 0.14), -e0 + 0.2, wt - 0.09), q(sx * (hw + 0.14), -e1, wt - 0.09), q(sx * hw, -e1, wt - 0.01), [0, -1, 0]); }
    M.tri(roofK, pt(-hw - 0.14, -e0 + 0.2, wt - 0.08), pt(hw + 0.14, -e0 + 0.2, wt - 0.08), pt(0, -e0 + 0.2, rg + 0.03), nOf(Fd));   // front closure of the gable roof (rare view)
    // six-pane window on the front, white frame + bars
    M.arch(white, pt(0, -e0 + 0.02, yb + 0.12), Fd.u, Fd.v, 1.14, 0.84, 'flat', 0.0, 3);
    M.arch(DEAN_INT, pt(0, -e0 + 0.02, yb + 0.18), Fd.u, Fd.v, 0.98, 0.72, 'flat', 0.03, 3);
    glBars(M, white, pt(0, -e0 + 0.02, yb + 0.18), Fd.u, Fd.v, 0.98, 0.72, 2, 1, 0.055, 0.04, 0.72);
  };
  for (const u of [-3.0, 3.2]) { dormer(frame(F.w(u, MV1), F.u), 1.6, 3.8); dormer(frame(F.w(u, MV0), [-F.u[0], -F.u[1]]), 1.6, 3.8); }
  // ---- chimneys at the end hips
  for (const u of [-5.4, 8.9]) { const c = frame(F.w(u, 11.6), F.u); M.box(chimK, c, -0.55, 0.55, -0.4, 0.4, Y(6.6), Y(10.9)); M.box(dress, c, -0.65, 0.65, -0.5, 0.5, Y(10.6), Y(11.15), { bottom: true });
    for (let yy = 6.85; yy < 10.45; yy += 0.3) { for (const sg of [-1, 1]) { M.quad(chimB, P3(c, -0.55, sg * 0.412, Y(yy)), P3(c, 0.55, sg * 0.412, Y(yy)), P3(c, 0.55, sg * 0.412, Y(yy + 0.1)), P3(c, -0.55, sg * 0.412, Y(yy + 0.1)), [sg * c.v[0], 0, sg * c.v[1]]); M.quad(chimB, P3(c, sg * 0.562, -0.4, Y(yy)), P3(c, sg * 0.562, 0.4, Y(yy)), P3(c, sg * 0.562, 0.4, Y(yy + 0.1)), P3(c, sg * 0.562, -0.4, Y(yy + 0.1)), [sg * c.u[0], 0, sg * c.u[1]]); } } }
  // ---- SE verandah: deck, fascia, posts, pickets, shallow silver roof, pedimented entry bay
  const VU0 = -6.04, VU1 = 6.63, VV = 19.4, PU0 = -1.3, PU1 = 1.8, PV = 20.0;
  const deck = (u0, u1, v1) => { M.box(post, F, u0, u1, MV1 - 0.02, v1, Y(3.15), Y(3.5), { bottom: true }); M.box(soffK, F, u0 + 0.05, u1 - 0.05, MV1, v1 - 0.05, Y(3.12), Y(3.16), { bottom: true, top: false }); };
  deck(VU0, VU1, VV); deck(PU0 - 0.05, PU1 + 0.05, PV);
  const px = (u, v, h0, h1, k = post, s = 0.09) => M.box(k, F, u - s, u + s, v - s, v + s, Y(h0), Y(h1));
  for (const u of [-5.95, -3.8, -1.3, 1.8, 3.9, 6.55]) px(u, VV - 0.12, 3.5, 6.6);
  for (const u of [-5.95, -3.8, 3.9, 6.55]) px(u, MV1 + 0.14, 3.5, 6.6);
  for (const u of [-1.2, 1.7]) px(u, PV - 0.12, 3.5, 6.6);
  // balustrade: top rail, bottom rail, pickets (front run, porch bay, returns kept simple)
  const rail = (ua, va, ub, vb) => { const du = ub - ua, dv = vb - va, len = Math.hypot(du, dv), n = Math.max(1, Math.round(len / 0.2));
    const L1 = frame(F.w(ua, va), [du / len * F.u[0] + dv / len * F.v[0], du / len * F.u[1] + dv / len * F.v[1]]);
    M.box(white, L1, 0, len, -0.04, 0.04, Y(4.5), Y(4.6)); M.box(white, L1, 0, len, -0.04, 0.04, Y(3.58), Y(3.66));
    for (let i = 0; i < n; i++) { const s = (i + 0.5) * len / n; M.box(white, L1, s - 0.025, s + 0.025, -0.025, 0.025, Y(3.6), Y(4.5), { top: false }); } };
  rail(VU0 + 0.1, VV - 0.12, PU0, VV - 0.12); rail(PU1, VV - 0.12, VU1 - 0.05, VV - 0.12); rail(PU0, VV - 0.12, PU0, PV - 0.12); rail(PU1, VV - 0.12, PU1, PV - 0.12); rail(PU0, PV - 0.12, PU1, PV - 0.12);
  // verandah roof: shallow silver sheet from the eave (6.6) up to the wall (7.05), soffit pale; entry bay gable with a white pediment face
  { const y0 = Y(6.62), y1 = Y(7.02), vE = VV + 0.28;
    const sl = (u0, u1, vf) => { Q(roofV, P3(F, u0, vf, y0), P3(F, u1, vf, y0), P3(F, u1, MV1, y1), P3(F, u0, MV1, y1), [0.25 * F.v[0], 1, 0.25 * F.v[1]]); Q(soffK, P3(F, u0, vf, y0 - 0.02), P3(F, u1, vf, y0 - 0.02), P3(F, u1, MV1, y1 - 0.02), P3(F, u0, MV1, y1 - 0.02), [0, -1, 0]); M.box(white, F, u0, u1, vf - 0.03, vf + 0.01, y0 - 0.16, y0, { top: false }); };
    sl(VU0 - 0.2, PU0 - 0.15, vE); sl(PU1 + 0.15, VU1 + 0.2, vE);
    // entry bay: a gabled roof over u PU0..PU1 running out to PV, pediment face white
    const gu0 = PU0 - 0.15, gu1 = PU1 + 0.15, gm = (gu0 + gu1) / 2, vg = PV + 0.25, gy = Y(6.62), gr = Y(7.45);
    Q(roofV, P3(F, gu0, vg, gy), P3(F, gm, vg, gr), P3(F, gm, MV1, gr + 0.05), P3(F, gu0, MV1, gy + 0.05), [-0.6 * F.u[0], 1, -0.6 * F.u[1]]);
    Q(roofV, P3(F, gu1, vg, gy), P3(F, gm, vg, gr), P3(F, gm, MV1, gr + 0.05), P3(F, gu1, MV1, gy + 0.05), [0.6 * F.u[0], 1, 0.6 * F.u[1]]);
    M.tri(white, P3(F, gu0, vg - 0.04, gy - 0.16), P3(F, gu1, vg - 0.04, gy - 0.16), P3(F, gm, vg - 0.04, gr - 0.04), [F.v[0], 0, F.v[1]]);
    M.box(white, F, gu0, gu1, vg - 0.05, vg - 0.01, gy - 0.18, gy - 0.02, { bottom: true, top: false });
    rake(M, white, frame(F.w(0, 0), F.u), gu0, gy - 0.02, gm, gr - 0.02, 0.1, vg - 0.06, vg + 0.04); rake(M, white, frame(F.w(0, 0), F.u), gu1, gy - 0.02, gm, gr - 0.02, 0.1, vg - 0.06, vg + 0.04);
    M.quad(soffK, P3(F, gu0, vg, gy - 0.02), P3(F, gu1, vg, gy - 0.02), P3(F, gu1, MV1, gy - 0.02), P3(F, gu0, MV1, gy - 0.02), [0, -1, 0]); }
  // ---- ground-floor porch: two sandstone piers each side, freestone entablature at the deck, double leadlight door set in the wall (mid-tone glass)
  for (const u of [PU0 + 0.15, PU1 - 0.15]) M.box(dress, F, u - 0.2, u + 0.2, PV - 0.35, PV + 0.05, Y(0.0) - 0.2, Y(3.15));
  for (const u of [PU0 + 0.15, PU1 - 0.15]) M.box(dress, F, u - 0.2, u + 0.2, MV1 + 0.0, MV1 + 0.4, base, Y(3.15));
  { const Fs = MS[2].Fo, sc = 0.3 - MU0;
    M.box(white, F, 0.3 - 0.85, 0.3 + 0.85, MV1 - 0.02, MV1 + 0.1, Y(0.0), Y(2.6), { top: false });   // door leaf frame
    M.arch(DEAN_INT, P3(Fs, sc, 0, Y(0.08)), Fs.u, Fs.v, 1.5, 2.4, 'flat', 0.14, 3);
    glBars(M, white, P3(Fs, sc, 0, Y(0.08)), Fs.u, Fs.v, 1.5, 2.4, 3, 3, 0.16, 0.05, 2.4);
    M.box(dress, F, 0.3 - 1.0, 0.3 + 1.0, MV1 + 0.0, MV1 + 0.14, Y(2.7), Y(3.12), { bottom: true }); }
  // steps to the porch (three treads, SE)
  for (let k = 0; k < 3; k++) M.box(dress, F, PU0 + 0.1, PU1 - 0.1, PV + 0.05 + k * 0.32, PV + 0.37 + k * 0.32, base, Y(0.5 - k * 0.18) - 0.0);
  // enclosed NE end of the upper verandah: white weatherboard bay with a louvre window
  M.box(paint, F, VU1, MU1 - 0.1, MV1, MV1 + 0.35, Y(3.5), Y(6.95), { top: false });
  { const Fs = MS[2].Fo; sash(Fs, 8.4 - MU0, 3.85, 1.5, 1.5, { d: 0.35, nv: 3, nh: 1, sill: false }); }
  // ---- rear wing: pale render, gabled silver roof (ridge along u at +6.3, eaves +4.0)
  { const [wu0, wu1, wv0, wv1] = [-9.56, 2.0, 0.0, 6.56], WH = 4.0, WR = 6.3;
    M.box(plinthK, F, wu0 - 0.05, wu1 + 0.05, wv0 - 0.05, wv1 + 0.05, base, Y(0.45));
    M.box(rendK, F, wu0, wu1, wv0, wv1, base, Y(WH));
    const gt = M.gable(roofK, F, wu0, wu1, wv0, wv1, Y(WH), Y(WR), 0.45);
    gt.forEach((t, i) => M.tri(rendK, t[0], t[1], t[2], [i ? F.u[0] : -F.u[0], 0, i ? F.u[1] : -F.u[1]]));
    M.box(white, F, wu0 - 0.45, wu1 + 0.45, wv0 - 0.47, wv0 - 0.43, Y(WH) - 0.3, Y(WH) - 0.15, { top: false }); M.box(white, F, wu0 - 0.45, wu1 + 0.45, wv1 + 0.43, wv1 + 0.47, Y(WH) - 0.3, Y(WH) - 0.15, { top: false });
    for (const [i, ss] of [[0, [2.8, 8.4, 10.6]], [3, [1.8, 4.7]], [2, [1.2]]]) { const Fo = WS[i].Fo; for (const s of ss) sash(Fo, s, 1.0, 0.9, 1.5, { nv: 2, nh: 2 }); }
    // rear porch hood + door on the NW wall
    { const Fo = WS[0].Fo, s = 11.56 - 6.0; M.arch(DEAN_INT, P3(Fo, s, 0, Y(0.05)), Fo.u, Fo.v, 0.95, 2.1, 'flat', 0.05, 3); M.box(white, Fo, s - 0.9, s + 0.9, 0, 0.9, Y(2.35), Y(2.5), { bottom: true }); } }
  twoSided(M, roofK); twoSided(M, roofV);
  return { key, name, ids, M };
}

// ---- L190: Trustees Chambers / ANZ Bank building (Addison & Corrie, built c.1900 by Walter Taylor; QHR 600157), 43 Queen St (OSM 129902331). [S] Wikipedia/QHR + Commons anz1991 (the only frontal photo)
// + b2026/b02 (the lilac and maroon scheme persists): two-storey brick painted lilac with white render detail, classical Queen St Mall front. Ground storey a modern glazed shopfront; the first floor an arcaded
// verandah (loggia, 2.2 m deep) of three round arches on engaged paired/single columns with maroon florid capitals, behind a balustrade; square-headed windows in the end bays between pilasters; dark architrave, plain
// frieze with dentils, bracketed cornice and a parapet with a blank central panel, scrolled end piers and finials. Party walls NE (Uptown) and SW (Bank of NSW) are not drawn; rear hipped roofs and a chimney [I].
// Frame: O = ring end (299.03, 802.84), u along the front (toward the SW, 14.82 m), v outward to the Mall (NW). Heights [I] +-0.4 m from the 1991 frontal scaled to the 14.82 m front: deck 4.6, cornice 9.4-9.67, parapet 10.2, piers 11.1.
function trusteesChambers(L, byId) {
  const M = meshSet(), ids = new Set(), key = 'trustees_chambers', name = 'Trustees Chambers (43 Queen St)';
  const R0 = (byId.get(129902331) || [])[0];
  if (!R0 || R0.ring.length !== 7) return { key, name, ids, M };
  const ring = R0.ring, O = ring[6]; if (Math.hypot(O[0] - 299.03, O[1] - 802.84) > 0.6) return { key, name, ids, M };   // unexpected outline: keep the placeholder
  ids.add(R0.id);
  const gnd = L.groundY ? L.groundY : (x, z) => L.terrainY(x, z) + (L.maskAt && L.groundField ? [0, L.groundField.lift.road, L.groundField.lift.walk, L.groundField.lift.path, L.groundField.lift.ballast][L.maskAt(x, z)] || 0 : 0);
  const tf = norm2([ring[0][0] - O[0], ring[0][1] - O[1]]), F = foF(O, [-tf[1], tf[0]]);   // u along the front, v outward (NW, to the Mall)
  const W = Math.hypot(ring[0][0] - O[0], ring[0][1] - O[1]), nF = nOf(F), sg = Math.sign(area2(ring));
  let gmax = -1e9, gmin = 1e9; for (let u = 0; u <= W + 0.01; u += 1) { const q = F.w(Math.min(u, W), 0); gmax = Math.max(gmax, gnd(q[0], q[1])); }
  for (const p of ring) gmin = Math.min(gmin, L.terrainY(p[0], p[1]));
  const Yd = gmax + 0.1, Y = (h) => Yd + h, base = Math.min(gmin, Yd) - 0.6;
  const lil = KEYS.render('#ae97ca'), cream = KEYS.render('#eee6da'), pink = KEYS.render('#e6d6dc'), marn = KEYS.render('#6e212a'), dkb = KEYS.render('#574576'), back = KEYS.render('#c6a0c4'), deck = KEYS.render('#beb0cb');
  const timb = KEYS.timber('#9a6248'), rear = KEYS.render('#d9d0c0'), roofF = KEYS.matte('#8a8c90'), roofH = KEYS.matte('#7a8088'), brk = KEYS.brick('#9a5a48'), gl = 'glass_window|' + snap('#5a6e7c'), bars = KEYS.matte('#e6e0d6');
  // ---- ground storey: modern glazed shopfront in three bays (two panes each) behind cream piers; blank fascia, no signs
  M.box(deck, F, 0, W, -0.4, -0.1, base, Y(0.2), { top: false });
  M.box(cream, F, 0, W, -0.4, -0.1, Y(3.1), Y(4.0), { top: false });
  for (const [a, b] of [[0, 0.6], [4.9, 5.2], [9.6, 9.9], [14.2, W]]) M.box(cream, F, a, b, -0.4, -0.1, Y(0.2), Y(3.1), { top: false });
  M.box(KEYS.matte('#5c6068'), F, 0.5, W - 0.5, -1.1, -0.75, Y(0), Y(4.0), { top: false });   // shop interior (mid tone, never a black void)
  for (const [a, b] of [[0.6, 4.9], [5.2, 9.6], [9.9, 14.2]]) {
    const m = (a + b) / 2;
    for (const [p, q] of [[a, m - 0.05], [m + 0.05, b]]) { M.quad(gl, P3(F, p, -0.25, Y(0.2)), P3(F, q, -0.25, Y(0.2)), P3(F, q, -0.25, Y(3.1)), P3(F, p, -0.25, Y(3.1)), nF); glBars(M, bars, P3(F, (p + q) / 2, -0.25, Y(0.2)), F.u, F.v, q - p, 2.9, 1, 1, 0.1, 0.07, 2.9); }
    M.box(cream, F, m - 0.05, m + 0.05, -0.4, -0.1, Y(0.2), Y(3.1), { top: false });
  }
  // ---- deck of the verandah (4.0-4.6), a cornice course and brackets under it
  M.box(deck, F, 0, W, -2.2, 0, Y(4.0), Y(4.6), { bottom: true });
  M.box(deck, F, 0, W, -0.2, 0.12, Y(4.0), Y(4.2), { bottom: true });
  for (let u = 0.45; u < W - 0.2; u += 0.9) M.box(deck, F, u - 0.09, u + 0.09, -0.1, 0.12, Y(3.78), Y(4.0), { bottom: true });
  // ---- first floor: end blocks (window bays), pilasters, the arcade piers/spandrels, loggia back wall, ceiling
  const U1 = 2.58, U2 = W - 2.58;
  M.box(lil, F, 0, U1, -2.2, -0.3, Y(4.6), Y(8.3), { top: false }); M.box(lil, F, U2, W, -2.2, -0.3, Y(4.6), Y(8.3), { top: false });
  for (const [a, b, c] of [[0.15, 0.7, 0], [W - 0.7, W - 0.15, 0]]) { M.box(lil, F, a, b, -0.3, c, Y(4.6), Y(8.0), { top: false }); M.box(marn, F, a - 0.04, b + 0.04, -0.3, c + 0.04, Y(8.0), Y(8.3), { top: false }); }
  const piers = [[U1, 3.63], [5.83, 6.31], [8.51, 8.99], [11.19, U2]];
  for (const [a, b] of piers) M.box(lil, F, a, b, -0.3, 0, Y(4.6), Y(8.3), { top: false });
  const ARCH = [4.73, 7.41, 10.09], HW = 1.1, YS = 4.6 + 2.35;
  for (const c of ARCH) {
    archSpan(M, lil, back, F, c - HW, c + HW, 0, Y(YS), Y(8.3), 0.3, 6);
    // archivolt moulding (cream ring, flush) and its legs
    const seg = 10, r0 = HW, r1 = HW + 0.2, pt = (r, i, v) => { const a = Math.PI - i / seg * Math.PI; return P3(F, c + r * Math.cos(a), v, Y(YS) + r * Math.sin(a)); };
    for (let i = 0; i < seg; i++) M.quad(cream, pt(r0, i, 0.02), pt(r1, i, 0.02), pt(r1, i + 1, 0.02), pt(r0, i + 1, 0.02), nF);
    for (const s of [-1, 1]) M.quad(cream, P3(F, c + s * r0, 0.02, Y(4.6)), P3(F, c + s * r1, 0.02, Y(4.6)), P3(F, c + s * r1, 0.02, Y(YS)), P3(F, c + s * r0, 0.02, Y(YS)), nF);
    // maroon keystone / console above the crown
    M.box(marn, F, c - 0.18, c + 0.18, -0.02, 0.12, Y(YS + HW + 0.28), Y(YS + HW + 0.62), { bottom: true });
    // double timber French doors on the back wall (mid-tone glazed leaves, dim at night), a pale surround
    M.box(cream, F, c - 0.75, c + 0.75, -2.2, -2.1, Y(4.6), Y(7.55), { top: false });
    M.box(timb, F, c - 0.66, c + 0.66, -2.1, -2.04, Y(4.6), Y(7.4), { top: false });
    for (const s of [-1, 1]) { const a = c + s * 0.03, b = c + s * 0.6; M.quad(TRUST_INT, P3(F, Math.min(a, b), -2.03, Y(4.95)), P3(F, Math.max(a, b), -2.03, Y(4.95)), P3(F, Math.max(a, b), -2.03, Y(7.2)), P3(F, Math.min(a, b), -2.03, Y(7.2)), nF); }
    glBars(M, timb, P3(F, c, -2.03, Y(4.95)), F.u, F.v, 1.2, 2.25, 3, 3, 0.04, 0.06, 2.25);
  }
  M.quad(back, P3(F, U1, -2.2, Y(4.6)), P3(F, U2, -2.2, Y(4.6)), P3(F, U2, -2.2, Y(8.3)), P3(F, U1, -2.2, Y(8.3)), nF);   // back wall (deeper lilac)
  M.box(back, F, U1, U2, -2.2, -0.3, Y(8.05), Y(8.3), { bottom: true, top: false });                                       // loggia ceiling
  // dado panel strip along the back wall foot
  M.box(deck, F, U1, U2, -2.2, -2.12, Y(4.6), Y(5.0), { top: true });
  // end-bay windows (square headed) between white pilasters, maroon keystone panel above
  for (const c of [1.71, W - 1.71]) {
    win(M, F, c, -0.3, Y(5.85), 1.1, 2.1, 'flat', gl, cream, 0.06);
    glBars(M, timb, P3(F, c, -0.3, Y(5.85)), F.u, F.v, 1.1, 2.1, 2, 3, 0.12, 0.06, 2.1);
    for (const s of [-1, 1]) { const a = c + s * 0.55 + (s > 0 ? 0.0 : -0.26), b = a + 0.26; M.box(cream, F, a, b, -0.3, -0.12, Y(4.6), Y(8.1), { top: false }); M.box(marn, F, a - 0.03, b + 0.03, -0.3, -0.1, Y(7.85), Y(8.1)); }
    M.box(marn, F, c - 0.4, c + 0.4, -0.3, -0.12, Y(7.98), Y(8.25));
  }
  // ---- columns (paired at the ends, singles between the arches) on cream pedestals behind the balustrade
  const colAt = (u) => { const q = F.w(u, -0.05); M.cylinder(cream, q[0], q[1], 0.21, 0.19, Y(5.55), Y(7.72), 12, false);
    const Fc = frame(q, F.u); M.box(marn, Fc, -0.2, 0.2, -0.2, 0.2, Y(7.72), Y(8.0)); M.box(marn, Fc, -0.25, 0.25, -0.25, 0.25, Y(8.0), Y(8.3), { bottom: true }); };
  for (const u of [2.79, 3.39, 6.07, 8.75, 11.43, 12.03]) colAt(u);
  const ped = [[2.54, 3.64], [5.82, 6.32], [8.5, 9.0], [11.18, 12.28]];
  for (const [a, b] of ped) M.box(cream, F, a, b, -0.25, 0.25, Y(4.6), Y(5.55), { bottom: false });
  const spans = [[0.7, 2.54], [3.64, 5.82], [6.32, 8.5], [9.0, 11.18], [12.28, W - 0.7]];
  for (const [a, b] of spans) balus(M, cream, F, a, b, -0.12, Y(4.6), 0.95, 0.3, 0.07);
  // ---- entablature: dark architrave, pink-cream frieze with a dentil course, bracketed cornice slab
  M.box(dkb, F, 0, W, -0.3, 0.1, Y(8.3), Y(8.45), { bottom: true });
  M.box(pink, F, 0, W, -0.3, 0, Y(8.45), Y(9.4), { top: false });
  for (let u = 0.2; u < W - 0.15; u += 0.36) M.box(cream, F, u, u + 0.16, 0, 0.1, Y(9.2), Y(9.4), { top: false });
  M.box(cream, F, 0, W, -0.3, 0.35, Y(9.4), Y(9.67), { bottom: true });
  // ---- parapet, blank central panel with knobs, scrolled end piers, small wing finials
  M.box(cream, F, 0, W, -0.3, -0.02, Y(9.67), Y(10.2), { top: true });
  M.box(cream, F, 0, W, -0.3, 0.1, Y(10.2), Y(10.28), { bottom: true });
  M.box(pink, F, 3.55, 11.27, -0.3, -0.06, Y(10.28), Y(10.62));
  for (const u of [5.9, 7.41, 8.9]) { const q = F.w(u, -0.2); M.cylinder(marn, q[0], q[1], 0.16, 0.12, Y(10.62), Y(10.92), 8, true); }
  for (const [a, b] of [[2.55, 3.55], [W - 3.55, W - 2.55]]) {
    M.box(cream, F, a, b, -0.3, 0.1, Y(10.28), Y(11.0), { top: false }); M.box(marn, F, a - 0.08, b + 0.08, -0.34, 0.14, Y(11.0), Y(11.16), { bottom: true });
    const c = (a + b) / 2, q = F.w(c, -0.1); M.cylinder(marn, q[0], q[1], 0.22, 0.1, Y(11.16), Y(11.4), 8, true);
  }
  for (const [a, b] of [[0.15, 0.8], [W - 0.8, W - 0.15]]) { M.box(cream, F, a, b, -0.3, 0.05, Y(10.28), Y(10.45), { top: false }); M.box(marn, F, a - 0.05, b + 0.05, -0.34, 0.09, Y(10.45), Y(10.6), { bottom: true }); }
  // ---- roofs and rear (not visible from the street): flat front block, two hipped blocks, a chimney, a low rear wing; party walls not drawn
  M.box(roofF, F, 0, W, -12, -0.3, Y(9.5), Y(9.67), { bottom: false });
  M.quad(rear, P3(F, 0, -12, Y(7.0)), P3(F, W, -12, Y(7.0)), P3(F, W, -12, Y(9.5)), P3(F, 0, -12, Y(9.5)), [-F.v[0], 0, -F.v[1]]);
  M.hip(roofH, F, 0, W, -33.6, -22.8, Y(7.0), Y(9.0), 0.1); M.hip(roofH, F, 0, W, -22.8, -12, Y(7.0), Y(9.0), 0.1); twoSided(M, roofH);
  M.box(brk, F, 11.65, 12.35, -20.35, -19.65, Y(8.2), Y(10.3));
  for (let i = 2; i <= 4; i++) { const a = ring[i], c = ring[i + 1], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.05) continue; const hh = i === 2 ? 7.0 : 4.2;
    M.quad(rear, [a[0], base, a[1]], [c[0], base, c[1]], [c[0], Y(hh), c[1]], [a[0], Y(hh), a[1]], [sg * dz / l, 0, -sg * dx / l]); }
  { const wing = [F.w(0, -33.7), F.w(4.1, -33.7), F.w(4.1, -43.6), F.w(0, -43.6)]; M.cap(roofF, wing, Y(4.2), true); }
  return { key, name, ids, M };
}

// ---- L193: Queen Street Mall Victorian row, 114-120 Queen St: Gardams (1881, QHR 600137), Hardy Brothers (J. J. Clark / Gailey 1881, QHR 600138) and Edwards & Chapman (Stanley 1881-82, QHR 600139);
// OSM 141278427 / 141278409 / 141278384, three adjoining 3-level placeholder strips. [S] Wikipedia/QHR + Commons (hardy.jpg frontal 2014, sportsgirl.jpg oblique 2009; no frontal Edwards & Chapman, no own Gardams photo).
// Edwards & Chapman: first-floor open arcade (8 bays, round columns, Corinthian capitals) with a central glazed oriel, eight round-headed second-floor windows with hood moulds, Corinthian entablature,
// balustraded parapet with a central pediment and vases [S/I]; cream stucco. Hardy Brothers: three arched openings on round columns (centre one wider), roundel dado, floral label moulds, bracketed cornice,
// balustrade and a pediment with three tiny arches, mid sage-grey paint. Gardams: ochre, three narrow arches with big keystones, maroon hood moulds, white columns, urns. Ground storeys are modern glazed
// shopfronts under a deep awning (blank fascia, no signs). Frame: O = west corner of the 114 front, u along the front (NE), v outward to the Mall (SE). Heights [I] +-0.4 m from hardy.jpg (~104 px/m).
function queenStRow(L, byId) {
  const M = meshSet(), ids = new Set(), key = 'queen_st_row', name = 'Queen St Mall row (114-120 Queen St)';
  const RG = (byId.get(141278427) || [])[0], RH = (byId.get(141278409) || [])[0], RE = (byId.get(141278384) || [])[0];
  if (!RG || !RH || !RE || RG.ring.length !== 4 || RH.ring.length !== 4 || RE.ring.length !== 5) return { key, name, ids, M };
  if (Math.hypot(RG.ring[0][0] - 340.52, RG.ring[0][1] - 679.19) > 0.6) return { key, name, ids, M };   // unexpected outline: keep the placeholders
  for (const r of [RG, RH, RE]) ids.add(r.id);
  const gnd = L.groundY ? L.groundY : (x, z) => L.terrainY(x, z) + (L.maskAt && L.groundField ? [0, L.groundField.lift.road, L.groundField.lift.walk, L.groundField.lift.path, L.groundField.lift.ballast][L.maskAt(x, z)] || 0 : 0);
  const O = RG.ring[1], tf = norm2([RG.ring[2][0] - O[0], RG.ring[2][1] - O[1]]), F = frame(O, tf), nF = [F.v[0], 0, F.v[1]];   // v outward (SE, to the Mall)
  const VF = 0.2, REC = 0.12, uLot = (r, i) => F.l(r.ring[i][0], r.ring[i][1])[0];
  const uG0 = 0, uH0 = uLot(RG, 2), uE0 = uLot(RH, 2), uE1 = uLot(RE, 2);   // lot starts / end along the front
  const datum = (a, b) => { let m = -1e9; for (let u = a; u <= b + 0.01; u += 1) { const q = F.w(Math.min(u, b), 0.3); m = Math.max(m, gnd(q[0], q[1])); } return m + 0.1; };
  const YG = datum(uG0, uH0), YH = datum(uH0, uE0), YE = datum(uE0, uE1);
  let Yd = YE; const Y = (h) => Yd + h;
  const gl = 'glass_window|' + snap('#46525a'), roofK = KEYS.matte('#8a8c90'), brk = KEYS.brick('#583e2e'), bars = KEYS.matte('#ece8dc');
  const wq = (k, a, b, h0, h1, v = VF) => M.quad(k, P3(F, a, v, Y(h0)), P3(F, b, v, Y(h0)), P3(F, b, v, Y(h1)), P3(F, a, v, Y(h1)), nF);   // flat wall face
  const bx = (k, a, b, v0, v1, h0, h1, o) => M.box(k, F, a, b, VF + v0, VF + v1, Y(h0), Y(h1), o);   // box relative to the wall plane
  const awnK = KEYS.render('#c4bba6'), awnF = KEYS.render('#cbc1a8'), awnS = KEYS.matte('#b7ab90'), shopCream = KEYS.render('#ecdcaa');
  const ROWIN2 = KEYS.matte('#5f6468'), GLV = ['#46525a', '#4c5a56', '#3e4a52', '#4a5658'].map((h) => 'glass_window|' + snap(h)), INTK = ['#7a746a', '#6a6e76', '#8a8478', '#5f6468', '#74706a'].map((h) => KEYS.matte(h)), SHELF = KEYS.matte('#8c8576');
  // ground storey: modern glazed shopfront (mid-tone interior, blank fascia) under a deep flat awning, per lot
  const shop = (a, b, nb, trimK, lot, entry) => {
    bx(trimK, a, b, -0.4, 0, 3.1, 3.9, { top: false });
    for (let i = 0; i <= nb; i++) { const x = a + (b - a) * i / nb, w = i === 0 || i === nb ? 0.3 : 0.1; bx(trimK, Math.max(a, x - w / 2 - (i === nb ? 0.15 : 0)), Math.min(b, x + w / 2 + (i === 0 ? 0.15 : 0)), -0.4, 0, 0.2, 3.1, { top: false }); }
    const pw = (b - a) / nb;
    for (let i = 0; i < nb; i++) {
      const p = a + pw * i + (i === 0 ? 0.3 : 0.05), q = a + pw * (i + 1) - (i === nb - 1 ? 0.3 : 0.05), rec = i === entry, gv = VF - 0.25 - (rec ? 0.3 : 0);
      const gk = GLV[Math.floor(hash01('rsg' + lot, i, 3) * 4) % 4], ik = INTK[Math.floor(hash01('rsi' + lot, i, 5) * 5) % 5], ik2 = INTK[(Math.floor(hash01('rsi' + lot, i, 5) * 5) + 2) % 5], dv = rec ? -1.6 : -1.3;
      if (rec) { bx(trimK, p - 0.05, p + 0.05, -0.55, -0.25, 0.2, 3.1, { top: false }); bx(trimK, q - 0.05, q + 0.05, -0.55, -0.25, 0.2, 3.1, { top: false }); }
      bx(ik, p, q, dv, dv + 0.35, 0, 3.9, { top: false });                       // mid-tone matte interior behind this pane
      bx(SHELF, p + 0.1, q - 0.1, dv + 0.35, dv + 0.6, 1.0 + 0.1 * (i % 3), 1.06 + 0.1 * (i % 3), { top: false });   // shelf-like bands
      bx(ik2, p + 0.1, q - 0.1, dv + 0.35, dv + 0.55, 2.05, 2.12, { top: false });
      M.quad(gk, P3(F, p, gv, Y(0.2)), P3(F, q, gv, Y(0.2)), P3(F, q, gv, Y(3.1)), P3(F, p, gv, Y(3.1)), nF);
      glBars(M, bars, P3(F, (p + q) / 2, gv, Y(0.2)), F.u, F.v, q - p, 2.9, rec ? 3 : 1, 1, 0.1, 0.06, 2.9);
    }
    // [L207] flat awning: slim dark soffit, deep pale fascia, dark reveal lines, tie rods up to the wall
    { const dA = 2.8, TOPK = KEYS.matte('#8c8a84'), yS = 3.9, yF = 4.5, ROD = KEYS.matte('#3a3c40'), SOF = KEYS.matte('#5e584e'), REV = KEYS.matte('#3a362f');
      M.quad(SOF, P3(F, a, VF, Y(yS)), P3(F, b, VF, Y(yS)), P3(F, b, VF + dA, Y(yS)), P3(F, a, VF + dA, Y(yS)), [0, -1, 0]);
      M.quad(TOPK, P3(F, a, VF, Y(yF + 0.05)), P3(F, b, VF, Y(yF + 0.05)), P3(F, b, VF + dA, Y(yF)), P3(F, a, VF + dA, Y(yF)), [0, 1, 0]);
      for (const [u, sg] of [[a, -1], [b, 1]]) M.quad(awnK, P3(F, u, VF, Y(yS)), P3(F, u, VF + dA, Y(yS)), P3(F, u, VF + dA, Y(yF)), P3(F, u, VF, Y(yF + 0.05)), [sg * F.u[0], 0, sg * F.u[1]]);
      bx(KEYS.render('#e8dfc4'), a, b, dA - 0.1, dA, yS - 0.04, yF + 0.04, { top: false });                       // fascia face 0.6 m tall
      bx(REV, a, b, dA - 0.12, dA - 0.1, yS - 0.04, yS + 0.12, { top: false }); bx(REV, a, b, dA - 0.12, dA - 0.1, yF - 0.06, yF + 0.04, { top: false });   // dark reveal lines
      for (const u of [a + 0.35, b - 0.35]) M.quad(ROD, P3(F, u - 0.07, dA - 0.15, Y(yF + 0.05)), P3(F, u + 0.07, dA - 0.15, Y(yF + 0.05)), P3(F, u + 0.07, 0.12, Y(7.2)), P3(F, u - 0.07, 0.12, Y(7.2)), [nF[0] * 0.6, 0.8, nF[2] * 0.6]); }
  };
  // a row of round-arched openings between piers: recessed glass + bars, spandrels, soffits, label moulds (optional)
  const archRow = (spans, sill, spring, top, wallK, pierK, soffK, nv, nh, hoodK, hoodW) => {
    spans.forEach(([a, b], i) => {
      const c = (a + b) / 2, w = b - a, rect = spring - sill;
      archSpan(M, wallK, soffK, F, a, b, VF, Y(spring), Y(top), REC, 6);
      M.arch(gl, P3(F, c, VF - REC, Y(sill)), F.u, F.v, w, rect + w / 2, 'round', 0, 6);
      glBars(M, bars, P3(F, c, VF, Y(sill)), F.u, F.v, w, rect + w / 2, nv, nh, -0.03, 0.05, rect);
      if (i > 0) { const pa = spans[i - 1][1]; bx(pierK, pa, a, -REC, 0, sill, spring, { top: false }); wq(wallK, pa, a, spring, top); }
      if (hoodK) {   // label mould ring (hood) proud of the spandrel, rising 0.05 off it
        const r0 = w / 2 + 0.03, r1 = r0 + hoodW, seg = 8, pt = (r, k) => { const t = Math.PI - k / seg * Math.PI; return P3(F, c + r * Math.cos(t), VF + 0.05, Y(spring) + r * Math.sin(t)); };
        for (let k = 0; k < seg; k++) M.quad(hoodK, pt(r0, k), pt(r1, k), pt(r1, k + 1), pt(r0, k + 1), nF);
      }
    });
  };
  const dentils = (k, a, b, h0, h1, pitch, d) => { const n = Math.floor((b - a) / pitch); for (let i = 0; i < n; i++) { const u = a + (i + 0.5) * (b - a) / n; bx(k, u - pitch * 0.28, u + pitch * 0.28, 0, d, h0, h1, { top: false }); } };
  const urnAt = (k, u, v, h, s) => { const q = F.w(u, VF + v); urn(M, k, q[0], q[1], Y(h), s); };
  const smallArches = (k, k2, c, y, n, pitch) => { for (let i = 0; i < n; i++) { const u = c + (i - (n - 1) / 2) * pitch; M.arch(k2, P3(F, u, VF + 0.04, Y(y)), F.u, F.v, 0.26, 0.55, 'round', 0, 4); } };
  const BRK_T = ['#624834', '#4a3629', '#54463e', '#3c2e26', '#605650'].map((h) => KEYS.brick(h));
  const sideWalls = (lot, topAbs, shared) => {   // brick side / back walls; shared[i]=[yFromAbs] draws that edge only above yFromAbs; null skips
    const ring = lot.ring, sg = Math.sign(area2(ring));
    let gmin = 1e9; for (const p of ring) gmin = Math.min(gmin, L.terrainY(p[0], p[1]));
    const base = gmin - 0.6;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], c = ring[(i + 1) % ring.length], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.3) continue;
      if (shared[i] === 'front' || shared[i] === 'skip') continue;
      const y0 = shared[i] === undefined ? base : shared[i]; if (y0 >= topAbs - 0.05) continue;
      M.quad(brk, [a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], topAbs, c[1]], [a[0], topAbs, a[1]], [sg * dz / l, 0, -sg * dx / l]);
      // [L195] weathered flush tonal variation: patches 0.015 proud in three alternate tones, a dark band under the parapet, a few paint-patched rectangles
      const nx = sg * dz / l, nz = -sg * dx / l, ux = dx / l, uz = dz / l, nn = [nx, 0, nz], PQ = (s0, y) => [a[0] + ux * s0 + nx * 0.015, y, a[1] + uz * s0 + nz * 0.015], sd = 'rw' + lot.id + '_' + i;
      const pq = (k, s0, s1, ya, yb) => M.quad(k, PQ(s0, ya), PQ(s1, ya), PQ(s1, yb), PQ(s0, yb), nn);
      if (l > 2.5 && topAbs - y0 > 2.5) {
        for (let s0 = 0.3, k = 0; s0 < l - 0.8; k++) {
          const w = Math.min(l - 0.2 - s0, 2.0 + hash01(sd + 'w', k, 1) * 2.4);
          for (let y = y0 + 0.4, r = 0; y < topAbs - 1.3; r++) {
            const h = Math.min(topAbs - 1.2 - y, 1.1 + hash01(sd + 'h', k, r) * 1.9), q = hash01(sd + 'c', k * 3 + 1, r);
            if (q < 0.7) { const tk = BRK_T[Math.floor(q / 0.7 * 3) % 3], i0 = hash01(sd + 'i', k, r) * 0.25, i1 = hash01(sd + 'j', k, r) * 0.25; pq(tk, s0 + i0, s0 + w - i1, y + 0.05, y + h - 0.05); }
            y += h + 0.1;
          }
          s0 += w + 0.1;
        }
        pq(BRK_T[3], 0.05, l - 0.05, topAbs - 1.15, topAbs - 0.1);
        for (let k = 0; k < 3; k++) { const s0 = 0.8 + hash01(sd + 'p', k, 1) * (l - 2.6), y = y0 + 1.5 + hash01(sd + 'p', k, 2) * Math.max(0.1, topAbs - y0 - 4.2); pq(BRK_T[4], s0, s0 + 0.7 + hash01(sd + 'p', k, 3) * 0.6, y, y + 0.9 + hash01(sd + 'p', k, 4) * 0.8); }
      }
    }
    M.cap(roofK, ring, topAbs, true);
  };
  // ================= Gardams (114): ochre, three narrow arches, maroon hoods, white columns, urns =================
  { Yd = YG; const W = uH0 - uG0, a0 = uG0, ochre = KEYS.render('#fadc8c'), white = KEYS.render('#ece8dc'), maroon = KEYS.render('#9a423a'), soff = KEYS.render('#d8bc72'), pierK = KEYS.render('#fcdf94');
    shop(a0, a0 + W, 2, shopCream, 0, 1);
    wq(ochre, a0, a0 + W, 4.8, 5.1); bx(white, a0, a0 + W, 0, 0.12, 5.0, 5.2, { bottom: true });
    bx(ochre, a0, a0 + W, -0.3, 0, 5.2, 5.9); for (const c of [a0 + 1.30, a0 + 2.54, a0 + 3.78]) bx(white, c - 0.3, c + 0.3, 0, 0.04, 5.3, 5.8);
    const spans = [[a0 + 0.53, a0 + 1.53], [a0 + 2.03, a0 + 3.03], [a0 + 3.53, a0 + 4.53]], SPR = 7.75, TOP = 9.2;
    archRow(spans, 5.9, SPR, TOP, ochre, pierK, soff, 2, 1, maroon, 0.1);
    for (const [a, b] of spans) { const c = (a + b) / 2; bx(white, c - 0.2, c + 0.2, 0, 0.12, SPR + 0.55, SPR + 1.05); }   // big keystones
    for (const c of [a0 + 0.265 + 0.0, a0 + W - 0.265]) bx(white, c - 0.265, c + 0.265, 0, 0.1, 5.9, 9.2, { top: false });   // end pilasters
    for (const c of [a0 + 1.78, a0 + 3.28]) { const q = F.w(c, VF + 0.03); M.cylinder(white, q[0], q[1], 0.16, 0.14, Y(5.9), Y(SPR - 0.05), 8, false); bx(white, c - 0.24, c + 0.24, -0.04, 0.2, SPR - 0.05, SPR + 0.3, { bottom: true }); }
    wq(ochre, a0, a0 + W, TOP, 9.3);
    bx(white, a0, a0 + W, 0, 0.5, 9.3, 9.9, { bottom: true }); dentils(white, a0 + 0.1, a0 + W - 0.1, 9.1, 9.3, 0.3, 0.12);   // bracketed cornice with dentils
    for (let i = 0; i < 8; i++) { const u = a0 + 0.3 + i * (W - 0.6) / 7; bx(maroon, u - 0.07, u + 0.07, 0, 0.3, 9.45, 9.9, { top: false }); }
    bx(ochre, a0, a0 + W, -0.3, 0, 9.9, 10.4); balus(M, white, F, a0 + 0.5, a0 + W - 0.5, VF - 0.05, Y(9.9), 0.5, 0.3, 0.07);
    bx(white, a0, a0 + 0.5, -0.2, 0.2, 9.9, 10.4); bx(white, a0 + W - 0.5, a0 + W, -0.2, 0.2, 9.9, 10.4);
    bx(white, a0 + W / 2 - 1.3, a0 + W / 2 + 1.3, -0.3, 0.1, 9.9, 10.4, {});   // central die under the pediment
    triPed(M, white, F, a0 + W / 2 - 1.3, a0 + W / 2 + 1.3, VF - 0.3, VF + 0.1, Y(10.4), 0.8);
    for (const u of [a0 + 0.25, a0 + W - 0.25]) urnAt(white, u, 0, 10.4, 0.6); urnAt(white, a0 + W / 2, -0.1, 11.15, 0.5);
    sideWalls(RG, Y(9.8), [undefined, 'front', YH + 10.3, undefined]);
  }
  // ================= Hardy Brothers (116): sage-grey paint, three arches on round columns, bracket cornice, pediment =================
  { Yd = YH; const W = uE0 - uH0, a0 = uH0, wal = KEYS.render('#cbb28c'), pil = KEYS.render('#d5c19a'), soff = KEYS.render('#b8a07e'), dado = KEYS.render('#c0aa88');
    shop(a0, a0 + W, 3, shopCream, 1, 0);
    wq(wal, a0, a0 + W, 4.8, 5.1); bx(pil, a0, a0 + W, 0, 0.14, 5.0, 5.2, { bottom: true });
    bx(wal, a0, a0 + W, -0.3, 0, 5.2, 5.9);
    const sp0 = a0 + 0.7, sp1 = a0 + 0.7 + 1.4, sp2 = sp1 + 0.55, sp3 = sp2 + 2.1, sp4 = sp3 + 0.55, sp5 = sp4 + 1.4;
    const spans = [[sp0, sp1], [sp2, sp3], [sp4, sp5]], SPR = 7.85, TOP = 9.2;
    for (const [a, b] of spans) for (let k = 0; k < 3; k++) { const x = a + (b - a) * (k + 0.5) / 3; bx(dado, x - 0.2, x + 0.2, 0, 0.04, 5.35, 5.8); }   // roundel panels
    archRow(spans, 5.9, SPR, TOP, wal, pil, soff, 2, 2, pil, 0.14);
    for (const [a, b] of [[sp1, sp2], [sp3, sp4]]) { const c = (a + b) / 2, q = F.w(c, VF + 0.03); M.cylinder(pil, q[0], q[1], 0.21, 0.19, Y(5.9), Y(SPR - 0.3), 10, false); bx(pil, c - 0.32, c + 0.32, -0.04, 0.2, SPR - 0.3, SPR + 0.1, { bottom: true }); }   // column + capital
    for (const [a, b] of [[a0, sp0], [sp5, a0 + W]]) { bx(pil, a, b, 0, 0.12, 5.9, 9.2, { top: false }); bx(pil, a - 0.0, b, -0.04, 0.2, SPR - 0.3, SPR + 0.1, { bottom: true }); }   // end pilasters + capitals
    { const c = (sp2 + sp3) / 2; bx(bars, c - 0.04, c + 0.04, -REC + 0.05, 0.0, 5.9, SPR + 0.3); M.arch(KEYS.matte('#8a8ea0'), P3(F, c, VF + 0.03, Y(SPR + 0.55)), F.u, F.v, 0.45, 0.45, 'round', 0, 4); }   // colonnette + small circular light
    for (let k = 0; k < 3; k++) { const c = [(sp0 + sp1) / 2, (sp2 + sp3) / 2, (sp4 + sp5) / 2][k], r = spans[k][1] - spans[k][0]; bx(dado, c - 0.14, c + 0.14, 0, 0.06, SPR + r / 2 + 0.2, SPR + r / 2 + 0.55); }   // floral spandrel tablets
    wq(wal, a0, a0 + W, TOP, 9.3); bx(pil, a0, a0 + W, 0, 0.12, 9.2, 9.5);
    for (let i = 0; i < 12; i++) { const u = a0 + 0.35 + i * (W - 0.7) / 11; bx(pil, u - 0.07, u + 0.07, 0, 0.32, 9.5, 9.8, { top: false }); }
    dentils(pil, a0 + 0.1, a0 + W - 0.1, 9.9, 10.05, 0.25, 0.2); bx(pil, a0, a0 + W, 0, 0.45, 9.8, 10.3, { bottom: true });
    bx(wal, a0, a0 + W, -0.3, 0, 10.3, 10.9); balus(M, pil, F, a0 + 0.7, a0 + W / 2 - 1.5, VF - 0.05, Y(10.3), 0.55, 0.3, 0.07); balus(M, pil, F, a0 + W / 2 + 1.5, a0 + W - 0.7, VF - 0.05, Y(10.3), 0.55, 0.3, 0.07);
    for (const [a, b] of [[a0, a0 + 0.7], [a0 + W - 0.7, a0 + W]]) bx(pil, a, b, -0.3, 0.14, 10.3, 10.9);
    bx(wal, a0 + W / 2 - 1.45, a0 + W / 2 + 1.45, -0.3, 0.06, 10.3, 11.05);
    triPed(M, pil, F, a0 + W / 2 - 1.55, a0 + W / 2 + 1.55, VF - 0.3, VF + 0.1, Y(11.05), 0.55);
    smallArches(pil, KEYS.matte('#6f7480'), a0 + W / 2, 10.45, 3, 0.7);
    for (const u of [a0 + 0.35, a0 + W - 0.35]) { bx(pil, u - 0.28, u + 0.28, -0.2, 0.2, 10.9, 11.3); urnAt(pil, u, 0, 11.3, 0.7); } urnAt(pil, a0 + W / 2, -0.1, 11.55, 0.5);
    sideWalls(RH, Y(10.3), [YG + 9.8, 'front', 'skip', undefined]);
  }
  // ================= Edwards & Chapman (120): cream stucco, arcade + oriel, arched upper windows, Corinthian entablature =================
  { Yd = YE; const W = uE1 - uE0, a0 = uE0, cr = KEYS.render('#eddb9e'), tr = KEYS.render('#f0e0aa'), soff = KEYS.render('#d0c080'), pierK = KEYS.render('#e9d79a');
    const IN0 = a0 + 0.5, P = (W - 1.0) / 8, bnd = (i) => IN0 + i * P;
    shop(a0, a0 + W, 5, shopCream, 2, 2);
    wq(cr, a0, a0 + W, 4.8, 4.9); bx(tr, a0, a0 + W, -0.3, 0, 4.9, 5.9);   // first-floor dado
    for (let i = 0; i < 8; i++) { if (i === 3 || i === 4) continue; const c = bnd(i) + P / 2; bx(tr, c - 0.5, c + 0.5, 0, 0.04, 5.15, 5.7); }   // roundel panels
    // arcade: bays 0-2 and 5-7 (arches), 3-4 oriel
    const arch = (i) => [bnd(i) + 0.15, bnd(i + 1) - 0.15];
    const SPR = 8.9, TOP = 10.2;
    for (const grp of [[0, 1, 2], [5, 6, 7]]) {
      archRow(grp.map(arch), 5.9, SPR, TOP, cr, pierK, soff, 2, 3, tr, 0.12);
      for (const i of grp) { const [a, b] = arch(i), c = (a + b) / 2; bx(tr, c - 0.12, c + 0.12, 0, 0.1, SPR + 0.7 + 0.12, SPR + 1.0); }   // keystone blocks
    }
    for (const [x0, x1] of [[bnd(0), arch(0)[0]], [arch(2)[1], bnd(3)], [bnd(5), arch(5)[0]], [arch(7)[1], bnd(8)]]) { bx(pierK, x0, x1, -REC, 0, 5.9, SPR, { top: false }); wq(cr, x0, x1, SPR, TOP); }
    // oriel in bays 3-4
    { const o0 = bnd(3), o1 = bnd(5), D = 0.9, shade = KEYS.render('#b6a671'), cw = 0.5, gv = D - 0.16, vv = (nu, nv) => [nu * F.u[0] + nv * F.v[0], 0, nu * F.u[1] + nv * F.v[1]];
      wq(cr, o0 - 0.15, o1 + 0.15, 5.9, TOP);
      // panelled apron: shaded core, framed by stiles and rails 0.11 m proud so the panels read as recesses
      bx(shade, o0, o1, 0, D - 0.11, 4.9, 6.0, { bottom: true });
      for (let k = 0; k <= 4; k++) { const c = o0 + k * (o1 - o0) / 4; bx(tr, Math.max(o0, c - 0.09), Math.min(o1, c + 0.09), D - 0.11, D, 4.9, 6.0, { top: false }); }
      bx(tr, o0, o1, D - 0.11, D, 4.9, 5.04, { top: false }); bx(tr, o0, o1, D - 0.11, D, 5.86, 6.0, { top: false });
      bx(tr, o0 - 0.05, o1 + 0.05, 0, D + 0.1, 6.0, 6.1, { bottom: true });   // sill moulding
      // returns: shaded cheeks and corner piers (the bay is three-faced: a front glazed face and two canted glazed returns)
      for (const [x0, x1, sg] of [[o0, o0 + 0.12, 1], [o1 - 0.12, o1, -1]]) bx(shade, x0, x1, 0, D, 6.1, 8.5, { top: false });
      bx(tr, o0, o0 + cw, gv, D, 6.1, 8.5, { top: false }); bx(tr, o1 - cw, o1, gv, D, 6.1, 8.5, { top: false });
      bx(ROWIN2, o0 + 0.35, o1 - 0.35, 0.05, 0.3, 6.1, 8.15, { top: false });
      const GT = 8.15;
      // canted side panes
      for (const sg of [-1, 1]) { const ue = sg < 0 ? o0 + cw : o1 - cw, uw = sg < 0 ? o0 + 0.12 : o1 - 0.12, nrm = vv(sg * (gv - 0.15), (cw - 0.12));
        M.quad(gl, P3(F, ue, VF + gv, Y(6.2)), P3(F, uw, VF + 0.15, Y(6.2)), P3(F, uw, VF + 0.15, Y(GT)), P3(F, ue, VF + gv, Y(GT)), nrm);
        const mu = (ue + uw) / 2, mvv = (gv + 0.15) / 2, du = uw - ue, dv = 0.15 - gv, ln = Math.hypot(du, dv), nl = Math.hypot(nrm[0], nrm[2]);
        glBars(M, bars, P3(F, mu, VF + mvv, Y(6.2)), [(du * F.u[0] + dv * F.v[0]) / ln, (du * F.u[1] + dv * F.v[1]) / ln], [nrm[0] / nl, nrm[2] / nl], ln, 1.95, 0, 1, 0.07, 0.05, 1.95); }
      // front glass: five panes, wide mullions, two cream transoms
      const m = 3, g0 = o0 + cw, g1 = o1 - cw;
      for (let k = 0; k < m; k++) { const a = g0 + (g1 - g0) * k / m + 0.03, b = g0 + (g1 - g0) * (k + 1) / m - 0.03; M.quad(gl, P3(F, a, VF + gv, Y(6.2)), P3(F, b, VF + gv, Y(6.2)), P3(F, b, VF + gv, Y(GT)), P3(F, a, VF + gv, Y(GT)), nF); glBars(M, tr, P3(F, (a + b) / 2, VF + gv, Y(6.2)), F.u, F.v, b - a, 1.95, 0, 0, 0.1, 0.1, 1.95); }
      for (const h of [7.3]) bx(tr, g0, g1, gv, gv + 0.08, h, h + 0.06, { top: false });
      for (let k = 0; k <= m; k++) { const c = g0 + (g1 - g0) * k / m; bx(tr, Math.max(g0, c - 0.035), Math.min(g1, c + 0.035), gv, gv + 0.08, 6.2, GT, { top: false }); }
      // frieze (0.11 recessed) with brackets, then the deeper cornice
      bx(shade, o0, o1, 0, D - 0.11, GT, 8.5, { top: false });
      for (let k = 0; k <= 6; k++) { const c = o0 + 0.3 + k * (o1 - o0 - 0.6) / 6; bx(tr, c - 0.08, c + 0.08, 0, D, GT, 8.5, { top: false }); }
      bx(tr, o0 - 0.05, o1 + 0.05, 0, D + 0.2, 8.5, 8.95, { bottom: true });
    }
    // columns + capitals (round columns on the dado), end pilasters
    for (const i of [1, 2, 3, 5, 6, 7]) { const c = bnd(i), q = F.w(c, VF + 0.03); M.cylinder(tr, q[0], q[1], 0.17, 0.15, Y(5.9), Y(8.45), 10, false); bx(tr, c - 0.25, c + 0.25, -0.04, 0.22, 8.45, 8.95, { bottom: true }); }
    for (const [a, b] of [[a0, a0 + 0.5], [a0 + W - 0.5, a0 + W]]) { bx(tr, a, b, 0, 0.14, 4.9, 16.1, { top: false }); bx(tr, a - 0.03, b + 0.03, -0.02, 0.22, 8.4, 8.95, { bottom: true }); bx(tr, a - 0.03, b + 0.03, -0.02, 0.22, 14.5, 15.0, { bottom: true }); }
    // string and bracket course, second-floor sill band
    wq(cr, a0, a0 + W, TOP, 10.9); bx(tr, a0, a0 + W, 0, 0.22, 10.2, 10.6, { bottom: true });
    for (let i = 1; i < 8; i++) bx(tr, bnd(i) - 0.1, bnd(i) + 0.1, 0, 0.2, 9.9, 10.2, { top: false });
    bx(tr, a0, a0 + W, 0, 0.1, 10.7, 10.95, { bottom: true });
    // second floor: eight round-headed windows over the arcade bays
    const win2 = []; for (let i = 0; i < 8; i++) { const c = bnd(i) + P / 2; win2.push([c - 0.55, c + 0.55]); }
    const SPR2 = 13.2, TOP2 = 14.8;
    archRow(win2, 10.9, SPR2, TOP2, cr, pierK, soff, 2, 3, tr, 0.13);
    for (const [a, b] of win2) { const c = (a + b) / 2; bx(tr, c - 0.14, c + 0.14, 0, 0.1, SPR2 + 0.55 + 0.13, SPR2 + 0.95); }   // keystone tablets
    for (const [x0, x1] of [[bnd(0), win2[0][0]], [win2[7][1], bnd(8)]]) { bx(pierK, x0, x1, -REC, 0, 10.9, SPR2, { top: false }); wq(cr, x0, x1, SPR2, TOP2); }
    for (let i = 1; i < 8; i++) bx(tr, bnd(i) - 0.19, bnd(i) + 0.19, 0, 0.06, 11.3, 13.0);   // panelled pilasters between the windows
    // entablature: dentil string, architrave + frieze, modillions, cornice, balustraded parapet
    bx(tr, a0, a0 + W, 0, 0.12, 14.8, 15.0, { bottom: true }); dentils(tr, a0 + 0.55, a0 + W - 0.55, 14.6, 14.8, 0.3, 0.1);
    bx(cr, a0, a0 + W, -0.3, 0.1, 15.0, 16.1); 
    for (let i = 0; i < 26; i++) { const u = a0 + 0.3 + i * (W - 0.6) / 25; bx(tr, u - 0.09, u + 0.09, 0.1, 0.4, 15.75, 16.1, { top: false }); }
    bx(tr, a0, a0 + W, 0, 0.5, 16.1, 16.7, { bottom: true });
    bx(cr, a0, a0 + W, -0.3, 0, 16.7, 17.6);
    balus(M, tr, F, a0 + 0.5, a0 + W * 0.5 - 2.0, VF - 0.05, Y(16.7), 0.8, 0.3, 0.07); balus(M, tr, F, a0 + W * 0.5 + 2.0, a0 + W - 0.5, VF - 0.05, Y(16.7), 0.8, 0.3, 0.07);
    for (const u of [a0 + W * 0.25, a0 + W * 0.75]) bx(tr, u - 0.18, u + 0.18, -0.2, 0.2, 16.7, 17.6);
    for (const [a, b] of [[a0, a0 + 0.55], [a0 + W - 0.55, a0 + W]]) bx(tr, a, b, -0.3, 0.2, 16.7, 17.95);
    bx(cr, a0 + W / 2 - 2.0, a0 + W / 2 + 2.0, -0.3, 0.08, 16.7, 17.6, {});
    triPed(M, tr, F, a0 + W / 2 - 2.2, a0 + W / 2 + 2.2, VF - 0.3, VF + 0.15, Y(17.6), 2.0);
    for (const u of [a0 + 0.28, a0 + W - 0.28]) urnAt(tr, u, 0, 17.95, 0.5);
    sideWalls(RE, Y(17.05), [YH + 10.3, 'front', undefined, undefined, undefined]);
  }
  return { key, name, ids, M };
}

// ---- Castlemaine Perkins Building (Castlemaine Brewery and Quinlan, Gray & Co Building), 418-420 Adelaide St (T. R. Hall 1918-19, G. A. Baumber builder, rear extension 1928-29; QHR listed 2009). [S] Wikipedia/QHR + Commons
// "Castlemaine Perkins Building, Brisbane in February 2020", "...Brisbane", "...Building.jpeg": three storeys, nine window columns (single, pair, single either side of a projecting cream centre bay), dark maroon render plinth, cream
// ashlar-grooved ground storey with tall white-framed windows under stepped grey keystones, mottled red face brick upper storeys with grey-sage window-group bands and cream dentil cornice hoods, brick parapet with cream cap and piers, and a
// centre bay with an arched door, blank tablet, arch-headed upper window and pediment block. Pale cream rendered Clark Lane (NE) wall on a maroon base, buff brick SW wall, red brick rear. Two parallel corrugated-metal gables (three-storey part to f=33 m,
// two-storey rear part lower). Ring: 4 vertices, E[1] = Adelaide St front (24.97 m; the real frontage is ~30 m), outward (0.659, 0.752). Heights above the floor datum [I] +-0.4 m: plinth 1.2, ground storey 5.2, parapet 13.5, centre piers 15.0.
// Datum: groundY (about flat 29.0 across the site), plinth skirt to the lowest ground under the plan.
function castlemainePerkins(L, byId) {
  const M = meshSet(), ids = new Set(), key = 'castlemaine_perkins', name = 'Castlemaine Perkins Building (418 Adelaide St)';
  const R0 = (byId.get(186247899) || [])[0];
  if (!R0 || R0.ring.length !== 4) return { key, name, ids, M };
  const ring = R0.ring, E = edgesOf(ring); if (E.length !== 4) return { key, name, ids, M };
  const WF = E[1].l, LD = E[0].l; if (Math.abs(WF - 24.97) > 0.4 || Math.abs(LD - 49.3) > 0.6 || Math.hypot(E[1].n[0] - 0.659, E[1].n[1] - 0.752) > 0.06) return { key, name, ids, M };   // unexpected outline / winding: keep the placeholder
  ids.add(R0.id);
  const gnd = L.groundY ? L.groundY : (x, z) => L.terrainY(x, z) + (L.maskAt && L.groundField ? [0, L.groundField.lift.road, L.groundField.lift.walk, L.groundField.lift.path, L.groundField.lift.ballast][L.maskAt(x, z)] || 0 : 0);
  const Fo = foF(ring[1], E[1].n), Fn = foF(ring[2], E[2].n), Fs = foF(ring[0], E[0].n), Fr = foF(ring[3], E[3].n);   // front, NE (Clark Lane), SW, rear faces (v out, s along)
  const Yd = (() => { const q = Fo.w(WF / 2, -1); return gnd(q[0], q[1]); })(), Y = (h) => Yd + h;
  let gmin = Yd; for (const p of ring) gmin = Math.min(gmin, gnd(p[0], p[1])); for (const [u, v] of [[0, -10], [WF / 2, -10], [WF, -10], [0, -30], [WF, -30], [WF / 2, -45]]) { const q = Fo.w(u, v); gmin = Math.min(gmin, gnd(q[0], q[1])); }
  const B = gmin - 0.6 - Yd;   // wall base (h)
  const MAROON = KEYS.render('#73493a'), CREAM = KEYS.render('#f4e1b0'), GROOVE = KEYS.render('#cdbd92'), KEYST = KEYS.render('#c9c6b0'), SAGE = KEYS.render('#cac8ac'), TABL = KEYS.render('#d6c8a0');
  const BRICK = KEYS.brick('#a06c44'), BRICK_S = KEYS.brick('#c5aa86'), BRICK_R = KEYS.brick('#a2694a'), LANE = KEYS.render('#e8d6a6'), WHITE = KEYS.timber('#f3f1e8'), DOOR = KEYS.timber('#8c6046'), DOORP = KEYS.timber('#6e4a35'), ROOF = KEYS.matte('#586064');
  const nF = nOf(Fo), nR = [-Fo.v[0], 0, -Fo.v[1]], U = (F) => [F.u[0], 0, F.u[1]], mU = (F) => [-F.u[0], 0, -F.u[1]];
  // panels over s0..s1 x h0..h1 on a face F, v = d, with rectangular holes [u0,u1,h0,h1] (heights above the datum)
  const wallP = (k, F, s0, s1, h0, h1, holes, d = 0) => {
    const ys = new Set([h0, h1]); for (const h of holes) if (h[3] > h0 && h[2] < h1) { ys.add(Math.max(h0, h[2])); ys.add(Math.min(h1, h[3])); }
    const yy = [...ys].sort((a, b) => a - b);
    for (let i = 0; i + 1 < yy.length; i++) {
      const a = yy[i], b = yy[i + 1], m = (a + b) / 2; let u = s0;
      for (const h of holes.filter((q) => m > q[2] && m < q[3] && q[1] > s0 && q[0] < s1).sort((p, q) => p[0] - q[0])) { if (h[0] > u) panel(M, k, F, u, h[0], d, Y(a), Y(b)); u = Math.max(u, h[1]); }
      if (u < s1) panel(M, k, F, u, s1, d, Y(a), Y(b));
    }
  };
  // reveal of a hole on face F: jambs, sill, lintel, from plane v = vs back by depth d
  const reveal = (k, F, u0, u1, h0, h1, vs, d, lintel = true) => {
    const Q = (a, b, c, e, n) => M.quad(k, a, b, c, e, n);
    Q(P3(F, u0, vs, Y(h0)), P3(F, u0, vs - d, Y(h0)), P3(F, u0, vs - d, Y(h1)), P3(F, u0, vs, Y(h1)), U(F));
    Q(P3(F, u1, vs, Y(h0)), P3(F, u1, vs - d, Y(h0)), P3(F, u1, vs - d, Y(h1)), P3(F, u1, vs, Y(h1)), mU(F));
    Q(P3(F, u0, vs, Y(h0)), P3(F, u1, vs, Y(h0)), P3(F, u1, vs - d, Y(h0)), P3(F, u0, vs - d, Y(h0)), [0, 1, 0]);
    if (lintel) Q(P3(F, u0, vs, Y(h1)), P3(F, u1, vs, Y(h1)), P3(F, u1, vs - d, Y(h1)), P3(F, u0, vs - d, Y(h1)), [0, -1, 0]);
  };
  // a white-framed barred window (glass recessed 0.11 behind the wall plane, bars in front of the night-glow plane)
  const sash = (F, uc, w, h0, h1, nh, vs = 0, nv = 1) => {
    const g = vs - 0.11, hh = h1 - h0;
    M.arch(PERKINS_INT, P3(F, uc, g, Y(h0)), F.u, F.v, w, hh, 'flat', 0, 3);
    glBars(M, WHITE, P3(F, uc, g, Y(h0)), F.u, F.v, w, hh, nv, nh, 0.09, 0.05, hh);
    panel(M, WHITE, F, uc - w / 2, uc - w / 2 + 0.06, g + 0.09, Y(h0), Y(h1)); panel(M, WHITE, F, uc + w / 2 - 0.06, uc + w / 2, g + 0.09, Y(h0), Y(h1));
    panel(M, WHITE, F, uc - w / 2, uc + w / 2, g + 0.09, Y(h0), Y(h0 + 0.06)); panel(M, WHITE, F, uc - w / 2, uc + w / 2, g + 0.09, Y(h1 - 0.06), Y(h1));
  };
  const UC = WF / 2, HW = 0.475, COLS = [-10.9, -8.0, -6.3, -3.2, 0, 3.2, 6.3, 8.0, 10.9], FE = 11.7, FR = 8.2, FSTEP = 33;
  // ---------------- front (Adelaide St) ----------------
  const holes = [], bayH = [], DOORW = 0.55;
  for (const c of COLS) {
    if (c !== 0) holes.push([UC + c - HW, UC + c + HW, 1.2, 3.1]);
    holes.push([UC + c - HW, UC + c + HW, 5.25, 7.15]);
    holes.push([UC + c - (c ? HW : 0.5), UC + c + (c ? HW : 0.5), 8.9, c ? 10.9 : 11.1]);
  }
  holes.push([UC - DOORW, UC + DOORW, 0.1, 3.4]);
  bayH.push([UC - DOORW, UC + DOORW, 0.1, 3.4], [UC - HW, UC + HW, 5.25, 7.15], [UC - 0.5, UC + 0.5, 8.9, 11.1]);
  wallP(MAROON, Fo, 0, WF, B, 1.2, holes); wallP(CREAM, Fo, 0, WF, 1.2, 5.2, holes); for (const [r0, r1] of [[5.2, 7.9], [7.9, 10.6], [10.6, 13.1]]) wallP(BRICK, Fo, 0, WF, r0, r1, holes);   // [L204] single brick key (the 1-2.6 m tinted cells read blocky)
  M.box(CREAM, Fo, 0, WF, 0, 0.07, Y(4.7), Y(5.2), { bottom: true });   // heavy plain cream band under the first-storey brick
  M.box(CREAM, Fo, 0, WF, 0, 0.13, Y(13.1), Y(13.5), { bottom: true });   // parapet cap
  for (let h = 1.7; h < 4.5; h += 0.5) {   // shallow ashlar grooves between the ground windows
    const hs = holes.filter((q) => h + 0.015 > q[2] && h < q[3]).sort((p, q) => p[0] - q[0]); let u = 0;
    for (const q of hs) { if (q[0] > u + 0.05) panel(M, GROOVE, Fo, u, q[0], 0.015, Y(h), Y(h + 0.035)); u = q[1]; }
    if (u < WF) panel(M, GROOVE, Fo, u, WF, 0.015, Y(h), Y(h + 0.035));
  }
  for (const c of COLS) {
    const u = UC + c;
    if (c !== 0) {   // ground window with its stepped keystone
      reveal(CREAM, Fo, u - HW, u + HW, 1.2, 3.1, 0, 0.11); sash(Fo, u, 2 * HW, 1.2, 3.1, 3);
      for (const [h0, h1, hw] of [[3.15, 3.5, 0.2], [3.5, 3.75, 0.32], [3.75, 4.0, 0.45]]) M.box(KEYST, Fo, u - hw, u + hw, 0, 0.08, Y(h0), Y(h1), { top: false });
    }
    reveal(BRICK, Fo, u - HW, u + HW, 5.25, 7.15, 0, 0.11); sash(Fo, u, 2 * HW, 5.25, 7.15, 3);
    M.box(CREAM, Fo, u - 0.58, u + 0.58, 0, 0.09, Y(5.15), Y(5.25), { bottom: true });
    if (c !== 0) { reveal(BRICK, Fo, u - HW, u + HW, 8.9, 10.9, 0, 0.11); sash(Fo, u, 2 * HW, 8.9, 10.9, 3); M.box(CREAM, Fo, u - 0.58, u + 0.58, 0, 0.09, Y(8.8), Y(8.9), { bottom: true }); }
  }
  // grey-sage bands over each window group, cream dentil cornice hoods
  for (const g of [[-10.9, -10.9], [-8.0, -6.3], [-3.2, -3.2], [3.2, 3.2], [6.3, 8.0], [10.9, 10.9]]) {
    const a = UC + g[0] - HW - 0.12, b = UC + g[1] + HW + 0.12;
    M.box(SAGE, Fo, a, b, 0, 0.07, Y(7.3), Y(7.8), { bottom: true });
    M.box(CREAM, Fo, a - 0.1, b + 0.1, 0, 0.1, Y(11.2), Y(11.45), { bottom: true });
    for (let u = a - 0.02; u < b + 0.08; u += 0.3) M.box(CREAM, Fo, u, u + 0.15, 0, 0.2, Y(11.45), Y(11.7), { bottom: true, top: false });
    M.box(CREAM, Fo, a - 0.15, b + 0.15, 0, 0.3, Y(11.7), Y(12.3), { bottom: true });
  }
  // parapet piers
  for (const [u0, u1, ht] of [[0, 0.6, 14.4], [WF - 0.6, WF, 14.4], [UC - 4.75 - 0.25, UC - 4.75 + 0.25, 14.0], [UC + 4.75 - 0.25, UC + 4.75 + 0.25, 14.0], [UC - 9.45 - 0.25, UC - 9.45 + 0.25, 14.0], [UC + 9.45 - 0.25, UC + 9.45 + 0.25, 14.0]]) {
    M.box(CREAM, Fo, u0, u1, 0, 0.1, Y(12.3), Y(ht), { bottom: true }); M.box(CREAM, Fo, u0 - 0.04, u1 + 0.04, 0, 0.14, Y(ht), Y(ht + 0.15), { bottom: true });
  }
  // centre bay: cream ashlar, projects 0.15, arched door, blank tablet, framed panel, arch-headed window, pediment block
  {
    const bu0 = UC - 1.5, bu1 = UC + 1.5, BV = 0.15;
    wallP(CREAM, Fo, bu0, bu1, 5.2, 12.0, bayH, BV); M.quad(CREAM, P3(Fo, bu0, 0, Y(5.2)), P3(Fo, bu1, 0, Y(5.2)), P3(Fo, bu1, BV, Y(5.2)), P3(Fo, bu0, BV, Y(5.2)), [0, -1, 0]);
    M.quad(CREAM, P3(Fo, bu0, 0, Y(5.2)), P3(Fo, bu0, BV, Y(5.2)), P3(Fo, bu0, BV, Y(12.0)), P3(Fo, bu0, 0, Y(12.0)), mU(Fo));
    M.quad(CREAM, P3(Fo, bu1, 0, Y(5.2)), P3(Fo, bu1, BV, Y(5.2)), P3(Fo, bu1, BV, Y(12.0)), P3(Fo, bu1, 0, Y(12.0)), U(Fo));
    for (let h = 1.7; h < 1.7; h += 0.5) { const hs = bayH.filter((q) => h + 0.015 > q[2] && h < q[3]); let u = bu0; for (const q of hs) { if (q[0] > u + 0.05) panel(M, GROOVE, Fo, u, q[0], BV + 0.015, Y(h), Y(h + 0.035)); u = q[1]; } if (u < bu1) panel(M, GROOVE, Fo, u, bu1, BV + 0.015, Y(h), Y(h + 0.035)); }
    for (const sg of [-1, 1]) M.box(CREAM, Fo, sg > 0 ? bu1 : bu0 - 0.2, sg > 0 ? bu1 + 0.2 : bu0, 0, 0.1, Y(7.2), Y(8.0), { bottom: true });   // stepped shoulders
    // door: round-headed, recessed leaf with panels and a fanlight
    const dsp = 2.85;
    reveal(CREAM, Fo, UC - DOORW, UC + DOORW, 0.1, dsp, 0, 0.25, false);
    archSpan(M, CREAM, CREAM, Fo, UC - DOORW, UC + DOORW, 0, Y(dsp), Y(3.4), 0.25, 6);
    panel(M, DOOR, Fo, UC - DOORW, UC + DOORW, -0.1, Y(0.1), Y(dsp));
    for (const [a, b] of [[-0.46, -0.04], [0.04, 0.46]]) for (const [h0, h1] of [[0.35, 1.45], [1.6, 2.65]]) panel(M, DOORP, Fo, UC + a, UC + b, -0.07, Y(h0), Y(h1));
    M.arch(PERKINS_INT, P3(Fo, UC, -0.1, Y(dsp)), Fo.u, Fo.v, 2 * DOORW, DOORW, 'round', 0, 6);
    glBars(M, WHITE, P3(Fo, UC, -0.1, Y(dsp)), Fo.u, Fo.v, 2 * DOORW, DOORW - 0.05, 1, 0, 0.06, 0.05, DOORW - 0.05);
    panel(M, TABL, Fo, UC - 0.6, UC + 0.6, 0.015, Y(4.0), Y(4.8));   // blank "418" tablet (flush: no frame box, avoids SSAO halo)
    // first storey window
    reveal(CREAM, Fo, UC - HW, UC + HW, 5.25, 7.15, BV, 0.26); sash(Fo, UC, 2 * HW, 5.25, 7.15, 3, 0);
    M.box(CREAM, Fo, UC - 0.58, UC + 0.58, BV, BV + 0.09, Y(5.15), Y(5.25), { bottom: true });
    M.box(CREAM, Fo, UC - 0.7, UC + 0.7, BV, BV + 0.07, Y(7.4), Y(8.6), { top: false }); panel(M, TABL, Fo, UC - 0.52, UC + 0.52, BV + 0.1, Y(7.58), Y(8.42));
    // arch-headed second storey window
    reveal(CREAM, Fo, UC - 0.5, UC + 0.5, 8.9, 10.6, BV, 0.26, false); archSpan(M, CREAM, CREAM, Fo, UC - 0.5, UC + 0.5, BV, Y(10.6), Y(11.1), 0.26, 6);
    M.arch(PERKINS_INT, P3(Fo, UC, -0.11, Y(8.9)), Fo.u, Fo.v, 1.0, 2.2, 'round', 0, 6); glBars(M, WHITE, P3(Fo, UC, -0.11, Y(8.9)), Fo.u, Fo.v, 1.0, 1.7, 1, 3, 0.09, 0.05, 1.7);
    for (const [h0, h1, hw] of [[11.2, 11.55, 0.2], [11.55, 11.85, 0.34], [11.85, 12.2, 0.5]]) M.box(KEYST, Fo, UC - hw, UC + hw, BV, BV + 0.08, Y(h0), Y(h1), { top: false });
    // pediment block, tablet, garland scroll, flanking piers
    M.box(CREAM, Fo, UC - 1.0, UC + 1.0, 0, 0.2, Y(12.0), Y(13.8), { top: false }); panel(M, TABL, Fo, UC - 0.62, UC + 0.62, 0.24, Y(12.45), Y(13.45));
    M.box(CREAM, Fo, UC - 1.0, UC + 1.0, 0, 0.24, Y(13.75), Y(13.95), { bottom: true });
    M.box(CREAM, Fo, UC - 0.45, UC + 0.45, 0, 0.18, Y(13.95), Y(14.4), { bottom: true }); M.tri(CREAM, P3(Fo, UC - 0.55, 0.19, Y(14.4)), P3(Fo, UC + 0.55, 0.19, Y(14.4)), P3(Fo, UC, 0.19, Y(14.85)), nF);
    for (const sg of [-1, 1]) { const a = UC + sg * 1.25; M.box(CREAM, Fo, a - 0.25, a + 0.25, 0, 0.25, Y(12.0), Y(15.0), { bottom: true }); M.box(CREAM, Fo, a - 0.31, a + 0.31, 0, 0.31, Y(15.0), Y(15.2), { bottom: true }); }
  }
  // ---------------- side, rear walls ----------------
  // NE (Clark Lane): maroon base, pale cream render, plain flat windows. f = distance from the front.
  {
    const hs = [], win = []; for (let i = 0; i < 11; i++) { const f = 3.0 + 4.4 * i, rows = f < FSTEP - 0.5 ? [1.6, 5.4, 9.0] : [1.6, 5.4]; if (f > LD - 1.6) continue; for (const s of rows) { hs.push([f - 0.45, f + 0.45, s, s + 1.5]); win.push([f, s]); } }
    wallP(MAROON, Fn, 0, LD, B, 1.5, hs); wallP(LANE, Fn, 0, FSTEP, 1.5, FE, hs); wallP(LANE, Fn, FSTEP, LD, 1.5, FR, hs);
    for (const [f, s] of win) { reveal(LANE, Fn, f - 0.45, f + 0.45, s, s + 1.5, 0, 0.11); sash(Fn, f, 0.9, s, s + 1.5, 2); M.box(CREAM, Fn, f - 0.55, f + 0.55, 0, 0.08, Y(s - 0.1), Y(s), { bottom: true }); }
    M.box(CREAM, Fn, 0, FSTEP, 0, 0.12, Y(FE - 0.3), Y(FE), { bottom: true }); M.box(CREAM, Fn, FSTEP, LD, 0, 0.12, Y(FR - 0.3), Y(FR), { bottom: true });
    M.box(BRICK, Fn, 0, 1.3, -0.4, 0, Y(FE), Y(13.1)); M.box(CREAM, Fn, 0, 1.3, -0.42, 0.1, Y(13.1), Y(13.5), { bottom: true });   // front parapet return
  }
  // SW: unpainted buff brick against the hill, sparse windows
  {
    const hs = [], win = []; for (const f of [4.0, 10.5, 17.0, 23.5, 30.0, 36.5, 43.0]) for (const s of (f < FSTEP - 0.5 ? [1.6, 5.4, 9.0] : [1.6, 5.4])) { hs.push([LD - f - 0.45, LD - f + 0.45, s, s + 1.5]); win.push([LD - f, s]); }
    wallP(BRICK_S, Fs, 0, LD - FSTEP, B, FR, hs); wallP(BRICK_S, Fs, LD - FSTEP, LD, B, FE, hs);
    for (const [s, h] of win) { reveal(BRICK_S, Fs, s - 0.45, s + 0.45, h, h + 1.5, 0, 0.11); sash(Fs, s, 0.9, h, h + 1.5, 2); M.box(CREAM, Fs, s - 0.55, s + 0.55, 0, 0.08, Y(h - 0.1), Y(h), { bottom: true }); }
    M.box(CREAM, Fs, LD - FSTEP, LD, 0, 0.12, Y(FE - 0.3), Y(FE), { bottom: true }); M.box(CREAM, Fs, 0, LD - FSTEP, 0, 0.12, Y(FR - 0.3), Y(FR), { bottom: true });
    M.box(BRICK_S, Fs, LD - 1.3, LD, -0.4, 0, Y(FE), Y(13.1)); M.box(CREAM, Fs, LD - 1.3, LD, -0.42, 0.1, Y(13.1), Y(13.5), { bottom: true });
  }
  // rear: plain red brick, two gable ends
  {
    const hs = [], win = []; for (const s of [3.5, 8.5, 13.5, 18.5, 23.0]) for (const h of [1.6, 5.4]) { hs.push([s - 0.45, s + 0.45, h, h + 1.5]); win.push([s, h]); }
    const RL = E[3].l; wallP(BRICK_R, Fr, 0, RL, B, FR, hs);
    for (const [s, h] of win) { reveal(BRICK_R, Fr, s - 0.45, s + 0.45, h, h + 1.5, 0, 0.11); sash(Fr, s, 0.9, h, h + 1.5, 2); }
    const rear = (uA, uB) => { const a = Fr.w(uA, 0), b = Fr.w(uB, 0), m = Fr.w((uA + uB) / 2, 0); M.tri(BRICK_R, [a[0], Y(FR), a[1]], [b[0], Y(FR), b[1]], [m[0], Y(10.0), m[1]], [Fr.v[0], 0, Fr.v[1]]); };
    rear(0, RL / 2); rear(RL / 2, RL);
  }
  // roofs: two parallel corrugated-metal gables per part, ridges along the depth (matte: no pale sheen on the up-slopes)
  {
    const gab = (uA, uB, v0, v1, ye, yr, ovA, ovB) => {
      const um = (uA + uB) / 2, k = (yr - ye) / (um - uA), l = Math.hypot(1, k);
      const nl = [-Fo.u[0] * k / l, 1 / l, -Fo.u[1] * k / l], nr = [Fo.u[0] * k / l, 1 / l, Fo.u[1] * k / l];
      M.quad(ROOF, P3(Fo, uA - ovA, v0, ye - k * ovA), P3(Fo, um, v0, yr), P3(Fo, um, v1, yr), P3(Fo, uA - ovA, v1, ye - k * ovA), nl);
      M.quad(ROOF, P3(Fo, um, v0, yr), P3(Fo, uB + ovB, v0, ye - k * ovB), P3(Fo, uB + ovB, v1, ye - k * ovB), P3(Fo, um, v1, yr), nr);
    };
    const endTri = (k, uA, uB, v, ye, yr) => M.tri(k, P3(Fo, uA, v, ye), P3(Fo, uB, v, ye), P3(Fo, (uA + uB) / 2, v, yr), nR);
    const uL = -0.17, uR = WF - 0.17, uM = (uL + uR) / 2, ye1 = Y(FE), yr1 = Y(13.5);
    gab(uL, uM, -0.05, -FSTEP, ye1, yr1, 0.25, 0); gab(uM, uR, -0.05, -FSTEP, ye1, yr1, 0, 0.25);
    // step wall at the junction (brick gable ends facing the rear roof)
    M.quad(BRICK, P3(Fo, uL, -FSTEP, Y(FR)), P3(Fo, uR, -FSTEP, Y(FR)), P3(Fo, uR, -FSTEP, ye1), P3(Fo, uL, -FSTEP, ye1), nR);
    endTri(BRICK, uL, uM, -FSTEP, ye1, yr1); endTri(BRICK, uM, uR, -FSTEP, ye1, yr1);
    const uL2 = -0.22, uR2 = WF - 0.22, uM2 = (uL2 + uR2) / 2;
    gab(uL2, uM2, -FSTEP, -LD, Y(FR), Y(10.0), 0.25, 0); gab(uM2, uR2, -FSTEP, -LD, Y(FR), Y(10.0), 0, 0.25);
  }
  return { key, name, ids, M };
}

// ---- McDonnell & East Ltd Building ("White Store"), 414 George St (T. R. Hall 1912-13, extended Hall & Prentice 1925-28 to match; QHR 600120). [S] Wikipedia/QHR + Commons category photos
// (George front straight-on, corner, Tank St from above). Three storeys over a basement: red brick with cream-painted render, Arts & Crafts / Art Nouveau. George St front (NE, bearing 50): six
// window bays in two sections of three, the middle bay of each section cream render under a pediment and a raised parapet, raised blank tablets over the brick bays, cream stringcourse,
// sills on corbels. Tank St front (NW, bearing 319): alternating brick and cream bays, round-arched upper windows in the cream bays under brick arch bands, brick pilaster strips with
// downpipes. Modern shopfronts under a flat awning. Heights [I] +-0.3 m from the straight-on photo; SE party wall, rear and the low metal gable roof are inferred (no good photos).
// Ring 153545832 is a near-perfect 31.5 x 60.2 m rectangle (E[3]+E[4] = George front, E[5] = Tank front, E[0] = rear, B-D = SE wall). No lettering: the name panels stay blank.
function mcdonnellEast(L, byId) {
  const M = meshSet(), ids = new Set(), key = 'mcdonnell_east_building', name = 'McDonnell & East Ltd Building (414 George St)';
  const R0 = (byId.get(153545832) || [])[0];
  if (!R0 || R0.ring.length !== 6) return { key, name, ids, M };
  const ring = R0.ring, E = edgesOf(ring); if (E.length !== 6) return { key, name, ids, M };
  if (Math.abs(E[3].l - 20.16) > 0.3 || Math.abs(E[5].l - 60.15) > 0.5 || Math.hypot(E[3].n[0] - 0.763, E[3].n[1] + 0.646) > 0.05) return { key, name, ids, M };   // unexpected outline / winding: keep the placeholder
  ids.add(R0.id);
  const gnd = L.groundY ? L.groundY : (x, z) => L.terrainY(x, z) + (L.maskAt && L.groundField ? [0, L.groundField.lift.road, L.groundField.lift.walk, L.groundField.lift.path, L.groundField.lift.ballast][L.maskAt(x, z)] || 0 : 0);
  const Fg = foF(ring[3], E[3].n), WG = E[3].l + E[4].l;   // George St front: u from D to the corner F (viewer's left to right), v out
  const Ft = foF(ring[5], E[5].n), WT = E[5].l;   // Tank St front: s from the corner F to the far end A
  const Fr = foF(ring[0], E[0].n), WR = E[0].l;   // rear (SW): A -> B
  const tS = norm2([ring[3][0] - ring[1][0], ring[3][1] - ring[1][1]]), WS = Math.hypot(ring[3][0] - ring[1][0], ring[3][1] - ring[1][1]), Fs = frame(ring[1], tS);   // SE party wall B -> D (chord)
  const at = (F, u, v) => { const q = F.w(u, v); return gnd(q[0], q[1]); };
  const Yd = at(Fg, WG / 2, 0.5), Y = (h) => Yd + h;
  let gmin = Yd; for (const p of ring) gmin = Math.min(gmin, gnd(p[0], p[1]));
  for (const u of [0, 8, 16, 24, WG]) for (const v of [0.5, 4]) gmin = Math.min(gmin, at(Fg, u, v));
  for (const s of [0, 15, 30, 45, WT]) for (const v of [0.5, 4]) gmin = Math.min(gmin, at(Ft, s, v));
  const B = gmin - 0.6 - Yd;   // wall base (h)
  const BRK = ['#94604c', '#8a5744', '#9c6652', '#8d5a47'].map((h) => KEYS.brick(h)), CRM = KEYS.render('#f1dcae'), CRM2 = KEYS.render('#e4cd9e'), HOOD = KEYS.render('#f4e3bb'), PIPE = KEYS.render('#d9c9a3');
  const WHITE = KEYS.timber('#f3f1e8'), DARK = KEYS.timber('#3c4046'), SHOPG = KEYS.dark, RISER = KEYS.render('#4d524c'), PIER = KEYS.render('#5e5a54');   // [L204] shop glass dark reflective (was flat pale blue matte)
  const AWN_F = KEYS.render('#cdb88e'), AWN_T = KEYS.render('#c9ba94'), AWN_U = KEYS.matte('#a99a7c'), ROOF = KEYS.matte('#3a3d40');   // [L204] dark membrane
  const nF = (F) => [F.v[0], 0, F.v[1]], U = (F) => [F.u[0], 0, F.u[1]], mU = (F) => [-F.u[0], 0, -F.u[1]];
  const pn = (k, F, u0, u1, h0, h1, d = 0) => { if (u1 - u0 > 0.004 && h1 - h0 > 0.004) panel(M, k, F, u0, u1, d, Y(h0), Y(h1)); };
  // panels over u0..u1 x h0..h1 with rectangular holes [u0,u1,h0,h1]
  const wallP = (k, F, s0, s1, h0, h1, holes, d = 0) => {
    const ys = new Set([h0, h1]); for (const h of holes) if (h[3] > h0 && h[2] < h1 && h[1] > s0 && h[0] < s1) { ys.add(Math.max(h0, h[2])); ys.add(Math.min(h1, h[3])); }
    const yy = [...ys].sort((a, b) => a - b);
    for (let i = 0; i + 1 < yy.length; i++) {
      const a = yy[i], b = yy[i + 1], m = (a + b) / 2; let u = s0;
      for (const h of holes.filter((q) => m > q[2] && m < q[3] && q[1] > s0 && q[0] < s1).sort((p, q) => p[0] - q[0])) { if (h[0] > u) pn(k, F, u, Math.min(h[0], s1), a, b, d); u = Math.max(u, h[1]); }
      if (u < s1) pn(k, F, u, s1, a, b, d);
    }
  };
  // brick in colour-varied chunks (about 1.8 m x 2.4 m)
  const brickP = (F, u0, u1, h0, h1, holes, tag = 0) => {
    const nc = Math.max(1, Math.round((u1 - u0) / 1.8)), nr = Math.max(1, Math.round((h1 - h0) / 2.4));
    for (let i = 0; i < nc; i++) for (let j = 0; j < nr; j++) wallP(BRK[Math.floor(hash01('mcd' + tag, i + u0 * 3, j + h0) * 4) % 4], F, u0 + (u1 - u0) * i / nc, u0 + (u1 - u0) * (i + 1) / nc, h0 + (h1 - h0) * j / nr, h0 + (h1 - h0) * (j + 1) / nr, holes);
  };
  const reveal = (k, F, u0, u1, h0, h1, d, lintel = true) => {
    const Q = (a, b, c, e, n) => M.quad(k, a, b, c, e, n), vs = 0;
    Q(P3(F, u0, vs, Y(h0)), P3(F, u0, vs - d, Y(h0)), P3(F, u0, vs - d, Y(h1)), P3(F, u0, vs, Y(h1)), U(F));
    Q(P3(F, u1, vs, Y(h0)), P3(F, u1, vs - d, Y(h0)), P3(F, u1, vs - d, Y(h1)), P3(F, u1, vs, Y(h1)), mU(F));
    Q(P3(F, u0, vs, Y(h0)), P3(F, u1, vs, Y(h0)), P3(F, u1, vs - d, Y(h0)), P3(F, u0, vs - d, Y(h0)), [0, 1, 0]);
    if (lintel) Q(P3(F, u0, vs, Y(h1)), P3(F, u1, vs, Y(h1)), P3(F, u1, vs - d, Y(h1)), P3(F, u0, vs - d, Y(h1)), [0, -1, 0]);
  };
  // a ring of angular width between radii r0..r1 (round arch band) at plane v, spring h
  const archBand = (k, F, uc, hs, r0, r1, v, seg = 6) => {
    for (let i = 0; i < seg; i++) {
      const a0 = Math.PI - i / seg * Math.PI, a1 = Math.PI - (i + 1) / seg * Math.PI, P = (r, a) => P3(F, uc + r * Math.cos(a), v, Y(hs + r * Math.sin(a)));
      M.quad(k, P(r0, a0), P(r1, a0), P(r1, a1), P(r0, a1), nF(F));
    }
  };
  // a white-framed window: glass 0.11 behind the wall plane, bars in front of the night-glow plane (glass+0.05).
  // o: cols main columns, tf transom height fraction from the top, top small lights, round (arched head)
  const sash = (F, uc, w, h0, h1, o = {}) => {
    const g = -0.11, bf = g + 0.09, hh = h1 - h0, bw = 0.06, cols = o.cols || 2, hw = w / 2, hr = o.round ? hh - hw : hh, hs = h0 + hr;
    M.arch(MCD_INT, P3(F, uc, g, Y(h0)), F.u, F.v, w, hh, o.round ? 'round' : 'flat', 0, 3);
    pn(WHITE, F, uc - hw, uc - hw + bw, h0, hs, bf); pn(WHITE, F, uc + hw - bw, uc + hw, h0, hs, bf); pn(WHITE, F, uc - hw, uc + hw, h0, h0 + bw, bf);
    if (o.round) { archBand(WHITE, F, uc, hs, hw - bw, hw, bf, 5); pn(WHITE, F, uc - 0.025, uc + 0.025, h0, h1 - bw, bf); pn(WHITE, F, uc - hw, uc + hw, hs - 0.03, hs + 0.03, bf); }
    else {
      pn(WHITE, F, uc - hw, uc + hw, h1 - bw, h1, bf);
      const yT = o.tf ? h1 - o.tf * hh : null;
      for (let i = 1; i < cols; i++) { const u = uc + (i / cols - 0.5) * w; pn(WHITE, F, u - 0.025, u + 0.025, h0, yT ? yT : h1, bf); }
      if (yT) { pn(WHITE, F, uc - hw, uc + hw, yT - 0.03, yT + 0.03, bf); const tc = o.top || cols; for (let i = 1; i < tc; i++) { const u = uc + (i / tc - 0.5) * w; pn(WHITE, F, u - 0.02, u + 0.02, yT, h1, bf); } }
    }
  };
  // a sill slab on three corbels
  const sillS = (F, uc, w, h, k = CRM) => {
    M.box(k, F, uc - w / 2 - 0.2, uc + w / 2 + 0.2, 0, 0.12, Y(h - 0.1), Y(h + 0.05), { bottom: true });
    for (const du of [-w / 2 + 0.1, 0, w / 2 - 0.1]) M.box(k, F, uc + du - 0.07, uc + du + 0.07, 0, 0.1, Y(h - 0.4), Y(h - 0.1), { top: false });
  };
  const pipe = (F, u, v) => { const q = F.w(u, v); M.cylinder(PIPE, q[0], q[1], 0.06, 0.06, Y(4.4), Y(13.0), 6, false); };
  // one street front: segs [{u0,u1,t: 'b' brick | 'c' cream | 'r' render, wins:[{c,w1,w2,arch}], ped}]
  const upper = (F, segs) => {
    for (const sg of segs) {
      const { u0, u1, t } = sg, uc = (u0 + u1) / 2, brick = t === 'b', top = sg.raise ? 13.0 : 13.0, holes = [];
      const YS = 10.75;
      for (const w of sg.wins) { holes.push([w.c - w.w1 / 2, w.c + w.w1 / 2, 5.5, 8.2]); holes.push([w.c - w.w2 / 2, w.c + w.w2 / 2, 9.6, w.arch ? YS + w.w2 / 2 : 11.2]); }
      if (brick) { holes.push([uc - 1.3, uc + 1.3, 8.7, 9.4], [uc - 1.6, uc + 1.6, 11.4, 12.0]); }
      else if (t === 'c') holes.push([uc - 1.45, uc + 1.45, 8.7, 9.4]);
      if (brick) { brickP(F, u0, u1, 4.4, 8.3, holes, 1); brickP(F, u0, u1, 8.7, top, holes, 2); } else { wallP(CRM, F, u0, u1, 4.4, 8.3, holes); wallP(CRM, F, u0, u1, 8.7, top, holes); }
      pn(CRM2, F, u0, u1, 8.3, 8.7);   // cream stringcourse
      if (brick || t === 'c') { const wc = sg.wins[0].c; pn(CRM2, F, wc - (brick ? 1.3 : 1.45), wc + (brick ? 1.3 : 1.45), 8.7, 9.4); }
      for (const w of sg.wins) {
        const rk = brick ? BRK[0] : CRM;
        reveal(rk, F, w.c - w.w1 / 2, w.c + w.w1 / 2, 5.5, 8.2, 0.11); sash(F, w.c, w.w1, 5.5, 8.2, { cols: 3, tf: 0.28, top: 5 }); sillS(F, w.c, w.w1, 5.5);
        if (w.arch) {
          const hw = w.w2 / 2, hs = YS;
          reveal(rk, F, w.c - hw, w.c + hw, 9.6, hs, 0.11, false); archSpan(M, CRM, CRM, F, w.c - hw, w.c + hw, 0, Y(hs), Y(hs + hw), 0.11, 3);
          sash(F, w.c, w.w2, 9.6, hs + hw, { round: true }); archBand(BRK[0], F, w.c, hs, hw, hw + 0.3, 0.02, 6);
          M.box(CRM, F, w.c - hw - 0.1, w.c + hw + 0.1, 0, 0.1, Y(9.5), Y(9.6), { bottom: true });
        } else {
          reveal(rk, F, w.c - w.w2 / 2, w.c + w.w2 / 2, 9.6, 11.2, 0.11); sash(F, w.c, w.w2, 9.6, 11.2, { cols: 4, tf: 0.35 });
          M.box(CRM, F, w.c - w.w2 / 2 - 0.15, w.c + w.w2 / 2 + 0.15, 0, 0.12, Y(9.4), Y(9.55), { bottom: true });   // bracketed sill under the lettering panel above
        }
      }
      if (brick) {
        pn(CRM2, F, uc - 1.6, uc + 1.6, 11.4, 12.0);   // blank lettering tablet
        M.box(HOOD, F, uc - 1.85, uc + 1.85, 0, 0.2, Y(12.0), Y(12.35), { bottom: true });   // cornice hood
        M.box(BRK[1], F, uc - 1.6, uc + 1.6, -0.3, 0, Y(13.0), Y(14.0), { top: false });   // raised tablet over the brick bay
        pn(CRM2, F, uc - 1.1, uc + 1.1, 13.3, 13.8, 0.02);
        for (const sg2 of [-1, 1]) M.box(CRM, F, uc + sg2 * 1.6 - (sg2 < 0 ? 0.4 : 0), uc + sg2 * 1.6 + (sg2 > 0 ? 0.4 : 0), -0.3, 0, Y(13.0), Y(13.5));
        M.box(CRM, F, uc - 1.75, uc + 1.75, -0.3, 0.1, Y(14.0), Y(14.2), { bottom: true });
        M.box(CRM, F, u0, u1, -0.3, 0.1, Y(13.0), Y(13.2), { bottom: true });
      } else if (t === 'c') {
        // cream bay: pediment over the upper window, raised parapet with a blank tablet
        M.box(HOOD, F, uc - 1.85, uc + 1.85, 0, 0.2, Y(11.45), Y(11.6), { bottom: true });   // [L204] reliefs reduced / flush to stop night SSAO smudge
        triPed(M, CRM, F, uc - 1.7, uc + 1.7, 0, 0.12, Y(11.6), 0.78);
        rake(M, HOOD, F, uc - 1.85, Y(11.6), uc, Y(12.45), 0.14, 0, 0.22); rake(M, HOOD, F, uc + 1.85, Y(11.6), uc, Y(12.45), 0.14, 0, 0.22);
        M.box(CRM2, F, uc - 0.3, uc + 0.3, 0.12, 0.24, Y(11.8), Y(12.15));   // small garland panel
        pn(CRM2, F, uc - 0.8, uc + 0.8, 12.6, 13.0, 0);
        M.box(CRM, F, u0, u1, -0.3, 0, Y(13.0), Y(14.0), { top: false });
        pn(CRM2, F, uc - 0.8, uc + 0.8, 13.4, 13.8, 0);
        M.box(CRM, F, u0, u1, -0.3, 0.1, Y(14.0), Y(14.2), { bottom: true });
      } else {   // render bay on Tank St: cornice, blank frieze, coping
        M.box(HOOD, F, u0, u1, 0, 0.2, Y(12.0), Y(12.3), { bottom: true });
        pn(CRM2, F, u0, u1, 12.3, 13.0, 0.02);
        M.box(CRM, F, u0, u1, -0.3, 0.1, Y(13.0), Y(13.2), { bottom: true });
      }
    }
  };
  // ground floor: bronze shopfronts in bays between 0.45 m piers; the glass bottom follows the pavement, a stall riser below
  const shops = (F, edges, awnTop = 4.4, vOut = 0.8) => {
    for (let i = 0; i + 1 < edges.length; i++) {
      const b0 = edges[i], b1 = edges[i + 1], u0 = b0 + 0.45, u1 = b1 - 0.45, uc = (u0 + u1) / 2, hs = Math.max(0.45, at(F, uc, vOut) - Yd + 0.15), g = -0.12, ht = 3.45;
      pn(PIER, F, b0, u0, B, awnTop); pn(PIER, F, u1, b1, B, awnTop); pn(PIER, F, u0, u1, ht, awnTop); pn(RISER, F, u0, u1, B, hs);
      reveal(PIER, F, u0, u1, hs, ht, 0.12);
      M.quad(SHOPG, P3(F, u0, g, Y(hs)), P3(F, u1, g, Y(hs)), P3(F, u1, g, Y(ht)), P3(F, u0, g, Y(ht)), nF(F));
      const bf = g + 0.03, w = u1 - u0, n3 = Math.max(2, Math.round(w / 1.5));
      pn(DARK, F, u0, u0 + 0.07, hs, ht, bf); pn(DARK, F, u1 - 0.07, u1, hs, ht, bf); pn(DARK, F, u0, u1, ht - 0.08, ht, bf); pn(DARK, F, u0, u1, hs, hs + 0.1, bf); pn(DARK, F, u0, u1, 2.75, 2.82, bf);
      for (let k = 1; k < n3; k++) { const u = u0 + w * k / n3; pn(DARK, F, u - 0.035, u + 0.035, hs, ht, bf); }
    }
  };
  const awning = (F, u0, u1, dep, capL, capR) => {
    const y0 = 3.55, y1 = 4.4;
    M.quad(AWN_T, P3(F, u0, 0, Y(y1)), P3(F, u1, 0, Y(y1)), P3(F, u1, dep, Y(y1)), P3(F, u0, dep, Y(y1)), [0, 1, 0]);
    M.quad(AWN_U, P3(F, u0, 0, Y(y0)), P3(F, u1, 0, Y(y0)), P3(F, u1, dep, Y(y0)), P3(F, u0, dep, Y(y0)), [0, -1, 0]);
    M.box(AWN_F, F, u0, u1, dep - 0.12, dep, Y(y0), Y(y1), { top: false });
    if (capL) M.box(AWN_F, F, u0, u0 + 0.12, 0, dep - 0.12, Y(y0), Y(y1), { top: false });
    if (capR) M.box(AWN_F, F, u1 - 0.12, u1, 0, dep - 0.12, Y(y0), Y(y1), { top: false });
  };
  // ---------------- George St front ----------------
  const BG = WG / 6, gSeg = (i, t) => { const u0 = i * BG, u1 = (i + 1) * BG, c = (u0 + u1) / 2; return { u0, u1, t, wins: [t === 'b' ? { c, w1: 2.5, w2: 2.2 } : { c, w1: 2.9, w2: 2.5 }] }; };
  upper(Fg, [gSeg(0, 'b'), gSeg(1, 'c'), gSeg(2, 'b'), gSeg(3, 'b'), gSeg(4, 'c'), gSeg(5, 'b')]);
  shops(Fg, [0, 1, 2, 3, 4, 5, 6].map((i) => i * BG));
  awning(Fg, 0, WG + 2.8, 3.3, true, true);
  for (const u of [WG / 2 - 0.35, WG / 2 + 0.35, 0.25, WG - 0.25]) pipe(Fg, u, 0.1);
  for (const i of [1, 4]) { const q = Fg.w((i + 0.5) * BG, -0.6); M.cylinder(WHITE, q[0], q[1], 0.04, 0.04, Y(14.2), Y(17.5), 5, false); }
  // ---------------- Tank St front ----------------
  {
    const segs = [], ST = [[0, 5, 'b'], [5, 15, 'r'], [15, 20, 'b'], [20, 30, 'r'], [30, 35, 'b'], [35, 55, 'r'], [55, WT, 'b']];
    for (const [u0, u1, t] of ST) {
      const wins = [];
      if (t === 'b') { const c = (u0 + u1) / 2; wins.push({ c, w1: 2.3, w2: 2.1 }); } else for (let c = u0 + 2.5; c < u1; c += 5) wins.push({ c, w1: 2.2, w2: 1.9, arch: true });
      segs.push({ u0, u1, t, wins });
    }
    upper(Ft, segs);
    for (const s of [10, 25, 45]) { M.box(BRK[2], Ft, s - 0.25, s + 0.25, 0, 0.08, Y(4.4), Y(12.0), { top: false }); pipe(Ft, s, 0.15); }
    const ed = []; for (let s = 0; s < WT - 0.5; s += 5) ed.push(s); ed.push(WT);
    shops(Ft, ed, 4.4, 0.8);
    awning(Ft, 0, WT, 2.8, false, true);
  }
  // ---------------- SE party wall (400 George abuts the first 39 m from D) and the rear ----------------
  {
    const side = (F, W, wins, rows, wk) => {
      const holes = []; for (const c of wins) for (const [h0, h1] of rows) holes.push([c - 0.6, c + 0.6, h0, h1]);
      wallP(wk, F, 0, W, B, 13.0, holes);
      for (const c of wins) for (const [h0, h1] of rows) { reveal(wk, F, c - 0.6, c + 0.6, h0, h1, 0.11); sash(F, c, 1.2, h0, h1, { cols: 2, tf: 0.3 }); }
      M.box(CRM, F, 0, W, -0.3, 0, Y(13.0), Y(13.2));
    };
    side(Fs, WS, [3.5, 8.5, 13.5, 18.5], [[2.4, 3.8], [5.6, 7.2], [9.6, 11.2]], CRM2);
    side(Fr, WR, [3.5, 9.0, 15.0, 21.0, 26.5], [[2.4, 3.8], [5.6, 7.2], [9.6, 11.2]], BRK[3]);
  }
  // ---------------- low metal gable roof: ridge parallel to Tank St (George-frame mid), eaves at the 13.0 parapets ----------------
  {
    const d0 = -0.3, d1 = -(WG - 0.1), dm = (d0 + d1) / 2, ye = Y(13.0), yr = Y(13.9), s0 = 0.1, s1 = WT - 0.1;
    const k = (yr - ye) / (dm - d0), l = Math.hypot(1, k);
    M.quad(ROOF, P3(Ft, s0, d0, ye), P3(Ft, s1, d0, ye), P3(Ft, s1, dm, yr), P3(Ft, s0, dm, yr), [Ft.v[0] * k / l, 1 / l, Ft.v[1] * k / l]);
    M.quad(ROOF, P3(Ft, s0, d1, ye), P3(Ft, s1, d1, ye), P3(Ft, s1, dm, yr), P3(Ft, s0, dm, yr), [-Ft.v[0] * k / l, 1 / l, -Ft.v[1] * k / l]);
    M.tri(BRK[3], P3(Ft, s0, d0, ye), P3(Ft, s0, d1, ye), P3(Ft, s0, dm, yr), mU(Ft)); M.tri(BRK[3], P3(Ft, s1, d0, ye), P3(Ft, s1, d1, ye), P3(Ft, s1, dm, yr), U(Ft));
  }
  return { key, name, ids, M };
}

// ---- Brisbane Dental Hospital and College, 168 Turbot St (R. C. Nowland, Qld Dept of Public Works 1938-41; QHR 600xxx, listed 1999). [S] Wikipedia/QHR + Commons photos (Kgbo 2013, 2020).
// Neo-Georgian: cement-rendered brick over a rusticated granite base, two tall storeys plus a squat service mezzanine row, symmetrical Turbot St front about a projecting Ionic porch
// (rusticated piers, two fluted columns, entablature, balustraded attic) at the head of a monumental three-lane concrete stair, slightly projecting rusticated end bays, heavy mutuled cornice and a
// balustraded parapet; the 1949 roof-top accommodation sits set back behind it. Frames: Turbot St = E[1] (v1->v2, 40.28 m, the main front, u toward the NE), Albert St = E[0] (41.82 m, same three window rows,
// no porch), E[3] the Wickham Park (NE) wing and E[4] the rear (NW) [I: only the Turbot front is photographed]. D = floor/base-top datum (granite plinth below it, up to about 4 m at the Turbot x Albert corner).
function brisbaneDentalHospital(L, byId) {
  const M = meshSet(), ids = new Set(), key = 'brisbane_dental_hospital', name = 'Brisbane Dental Hospital and College (168 Turbot St)', none = { key, name, ids, M };
  const R0 = (byId.get(24515019) || [])[0];
  if (!R0 || R0.ring.length !== 5) return none;
  const ring = R0.ring, E = edgesOf(ring); if (E.length !== 5) return none;
  if (Math.abs(E[0].l - 41.82) > 0.5 || Math.abs(E[1].l - 40.28) > 0.5 || E[2].l > 1.5 || Math.abs(E[3].l - 40.88) > 0.5 || Math.abs(E[4].l - 40.28) > 0.5 || Math.hypot(E[1].n[0] - 0.6594, E[1].n[1] - 0.7518) > 0.05) return none;   // unexpected outline / winding: keep the placeholder
  ids.add(R0.id);
  const gnd = L.groundY ? L.groundY : (x, z) => L.terrainY(x, z) + (L.maskAt && L.groundField ? [0, L.groundField.lift.road, L.groundField.lift.walk, L.groundField.lift.path, L.groundField.lift.ballast][L.maskAt(x, z)] || 0 : 0);
  const Ft = foF(E[1].a, E[1].n), WT = E[1].l, Fa = foF(E[0].a, E[0].n), WA = E[0].l, Fj = foF(E[2].a, E[2].n), WJ = E[2].l, Fn = foF(E[3].a, E[3].n), WN = E[3].l, Fw = foF(E[4].a, E[4].n), WW = E[4].l;
  const at = (F, u, v) => { const q = F.w(u, v); return gnd(q[0], q[1]); };
  const UC = WT / 2, D = at(Ft, UC, 0) + 2.0, Y = (h) => D + h;
  let gmin = D; for (const p of ring) gmin = Math.min(gmin, gnd(p[0], p[1]));
  for (const [F, W] of [[Ft, WT], [Fa, WA], [Fn, WN], [Fw, WW]]) for (const f of [0, 0.25, 0.5, 0.75, 1]) gmin = Math.min(gmin, at(F, W * f, 0.4));
  const B = gmin - 0.6 - D;   // wall base (h)
  const WALL = KEYS.render('#eddcaa'), WALLS = KEYS.render('#e2d198'), TRIM = KEYS.render('#f2e4b8'), QUOIN = KEYS.render('#f6ecc4'), CHEEK = KEYS.render('#f1e6c4');
  const GRAN = KEYS.granite('#c2bcb2'), STAIR = KEYS.matte('#aa9c7f'), DOOR = KEYS.timber('#4a3028'), DOORG = KEYS.matte('#30323c'), LAMP = KEYS.matte('#243a22'), ROOF = KEYS.matte('#3e4144');
  const BAR = KEYS.timber('#f1e8d0'), RTW = KEYS.render('#e6d5a2'), PLANT = KEYS.matte('#6e7176');
  const nF = (F) => [F.v[0], 0, F.v[1]], U = (F) => [F.u[0], 0, F.u[1]], mU = (F) => [-F.u[0], 0, -F.u[1]];
  const pn = (k, F, u0, u1, h0, h1, d = 0) => { if (u1 - u0 > 0.004 && h1 - h0 > 0.004) panel(M, k, F, u0, u1, d, Y(h0), Y(h1)); };
  const wallP = (k, F, s0, s1, h0, h1, holes) => {
    const ys = new Set([h0, h1]); for (const h of holes) if (h[3] > h0 && h[2] < h1 && h[1] > s0 && h[0] < s1) { ys.add(Math.max(h0, h[2])); ys.add(Math.min(h1, h[3])); }
    const yy = [...ys].sort((a, b) => a - b);
    for (let i = 0; i + 1 < yy.length; i++) {
      const a = yy[i], b = yy[i + 1], m = (a + b) / 2; let u = s0;
      for (const h of holes.filter((q) => m > q[2] && m < q[3] && q[1] > s0 && q[0] < s1).sort((p, q) => p[0] - q[0])) { if (h[0] > u) pn(k, F, u, Math.min(h[0], s1), a, b); u = Math.max(u, h[1]); }
      if (u < s1) pn(k, F, u, s1, a, b);
    }
  };
  const reveal = (k, F, u0, u1, h0, h1, d, lintel = true) => {
    const Q = (a, b, c, e, n) => M.quad(k, a, b, c, e, n);
    Q(P3(F, u0, 0, Y(h0)), P3(F, u0, -d, Y(h0)), P3(F, u0, -d, Y(h1)), P3(F, u0, 0, Y(h1)), U(F));
    Q(P3(F, u1, 0, Y(h0)), P3(F, u1, -d, Y(h0)), P3(F, u1, -d, Y(h1)), P3(F, u1, 0, Y(h1)), mU(F));
    Q(P3(F, u0, 0, Y(h0)), P3(F, u1, 0, Y(h0)), P3(F, u1, -d, Y(h0)), P3(F, u0, -d, Y(h0)), [0, 1, 0]);
    if (lintel) Q(P3(F, u0, 0, Y(h1)), P3(F, u1, 0, Y(h1)), P3(F, u1, -d, Y(h1)), P3(F, u0, -d, Y(h1)), [0, -1, 0]);
  };
  // one opening: recessed pane (matte grey-blue, lit at night via the profile) with painted bars in front of the glow plane. kind: 'arch' (ground), 'mezz', 'coll'
  const G0 = -0.11, BF = -0.02;
  const opening = (F, wk, uc, kind, hi) => {
    const w = kind === 'arch' ? 1.1 : kind === 'mezz' ? 1.3 : (hi === 2 ? 1.6 : 1.15), h0 = kind === 'arch' ? 0.9 : kind === 'mezz' ? 4.4 : 6.6, h1 = kind === 'arch' ? 3.2 : kind === 'mezz' ? 5.25 : 8.45, hw = w / 2;
    reveal(wk, F, uc - hw, uc + hw, h0, h1, 0.11, !!hi);
    if (kind === 'arch' && hi) {
      const hs = h1 - hw;
      M.arch(DH_INT, P3(F, uc, G0, Y(h0)), F.u, F.v, w, h1 - h0, 'round', 0, 3);
      for (const sg of [-1, 1]) M.fan(wk, [P3(F, uc + sg * hw, G0, Y(hs)), P3(F, uc + sg * hw * 0.866, G0, Y(hs + hw * 0.5)), P3(F, uc + sg * hw * 0.5, G0, Y(hs + hw * 0.866)), P3(F, uc, G0, Y(h1)), P3(F, uc + sg * hw, G0, Y(h1))], nF(F));
      pn(BAR, F, uc - 0.025, uc + 0.025, h0, h1 - 0.02, BF); pn(BAR, F, uc - hw, uc + hw, hs - 0.03, hs + 0.03, BF);
    } else {
      M.arch(DH_INT, P3(F, uc, G0, Y(h0)), F.u, F.v, w, h1 - h0, 'flat', 0, 2);
      if (hi) {
        pn(BAR, F, uc - 0.025, uc + 0.025, h0, h1, BF);
        if (kind === 'coll') pn(BAR, F, uc - hw, uc + hw, h0 + 1.3, h0 + 1.36, BF);
      }
    }
  };
  // one face: window columns per row (u lists), holes, panels, architraves; hi: 0 plain, 1 bars, 2 (Turbot) with the wider centre college window
  const face = (F, W, wk, cols, hi, extra = []) => {
    const holes = extra.slice(), ops = [];
    for (const u of cols.g) if (at(F, u, 0.5) + 0.3 < Y(0.9)) { holes.push([u - 0.55, u + 0.55, 0.9, 3.2]); ops.push([u, 'arch']); }
    for (const u of cols.m) { holes.push([u - 0.65, u + 0.65, 4.4, 5.25]); ops.push([u, 'mezz']); }
    for (const u of cols.c) { const wc = (hi === 2 && Math.abs(u - UC) < 0.1) ? 0.8 : 0.575, ar = hi ? 0.15 : 0; holes.push([u - wc - ar, u + wc + ar, 6.6 - (hi ? 0.15 : 0), 8.45 + ar]); ops.push([u, 'coll', Math.abs(u - UC) < 0.1 ? hi : (hi ? 1 : 0)]); }
    wallP(wk, F, 0, W, 0, 9.75, holes);
    for (const [u, kind, hh] of ops) {
      if (kind === 'coll') {
        opening(F, wk, u, kind, hh);
        if (hi) { const wc = hh === 2 ? 0.8 : 0.575; pn(TRIM, F, u - wc - 0.15, u - wc, 6.45, 8.6); pn(TRIM, F, u + wc, u + wc + 0.15, 6.45, 8.6); pn(TRIM, F, u - wc, u + wc, 8.45, 8.6); pn(TRIM, F, u - wc, u + wc, 6.45, 6.6); }
      } else opening(F, wk, u, kind, kind === 'arch' ? hi : (hi ? 1 : 0));
    }
    // rusticated end bays (quoins)
    M.box(QUOIN, F, 0, 1.4, 0, 0.12, Y(0), Y(9.0), { top: false }); M.box(QUOIN, F, W - 1.4, W, 0, 0.12, Y(0), Y(9.0), { top: false });
  };
  // ---- column grids
  const even = (F, W, n) => { const a = []; for (let i = 0; i < n; i++) a.push(2.3 + i * (W - 4.6) / (n - 1)); return a; };
  const cT = { g: [], m: [], c: [] };
  for (const c of [4, 6, 8, 10, 12, 14, 16, 18]) for (const s of [-1, 1]) { cT.g.push(UC + s * c); cT.m.push(UC + s * c); }
  for (let c = -18; c <= 18; c += 2) cT.c.push(UC + c);
  const cA = { g: even(Fa, WA, 20), m: even(Fa, WA, 20), c: even(Fa, WA, 20) }, cN = { g: even(Fn, WN, 20), m: even(Fn, WN, 20), c: even(Fn, WN, 20) }, cW = { g: even(Fw, WW, 20), m: even(Fw, WW, 20), c: even(Fw, WW, 20) };
  // ---- granite base to D, ledge, walls
  M.wallRing(GRAN, ring, B + D, Y(0)); band(M, GRAN, ring, Y(-0.3), 0.3, 0.1);
  face(Ft, WT, WALL, cT, 2, [[UC - 1.0, UC + 1.0, 0, 2.95]]);
  face(Fa, WA, WALL, cA, 1); face(Fn, WN, WALLS, cN, 1); face(Fw, WW, WALLS, cW, 1);
  pn(WALL, Fj, 0, WJ, 0, 9.75);
  band(M, TRIM, ring, Y(6.3), 0.25, 0.12);   // first-floor string course
  band(M, TRIM, ring, Y(9.0), 0.35, 0.3); band(M, TRIM, ring, Y(9.35), 0.4, 0.65);   // mutule band + crown cornice (bottom faces drawn)
  // sill bands (ground row), split round the porch
  M.box(TRIM, Ft, 0, UC - 3.0, 0, 0.1, Y(0.82), Y(0.98), { bottom: true }); M.box(TRIM, Ft, UC + 3.0, WT, 0, 0.1, Y(0.82), Y(0.98), { bottom: true });
  for (const [F, W] of [[Fa, WA]]) M.box(TRIM, F, 0, W, 0, 0.1, Y(0.82), Y(0.98), { bottom: true });
  // mutule blocks under the crown (Turbot + Albert)
  for (const [F, W] of [[Ft, WT], [Fa, WA]]) for (let u = 0.9; u < W - 0.5; u += 1.1) {
    M.quad(TRIM, P3(F, u - 0.15, 0.4, Y(9.0)), P3(F, u + 0.15, 0.4, Y(9.0)), P3(F, u + 0.15, 0.4, Y(9.35)), P3(F, u - 0.15, 0.4, Y(9.35)), nF(F));
    M.quad(TRIM, P3(F, u - 0.15, 0.3, Y(9.0)), P3(F, u + 0.15, 0.3, Y(9.0)), P3(F, u + 0.15, 0.4, Y(9.0)), P3(F, u - 0.15, 0.4, Y(9.0)), [0, -1, 0]);
  }
  // ---- roof, balustraded parapet
  M.cap(ROOF, ring, Y(9.75), true);
  const inset = (d) => ring.map((p, i) => { const a = E.find((e) => e.b === p), b = E.find((e) => e.a === p); if (!a || !b) return p; const k = d / (1 + a.n[0] * b.n[0] + a.n[1] * b.n[1]); return [p[0] - (a.n[0] + b.n[0]) * k, p[1] - (a.n[1] + b.n[1]) * k]; });
  {
    const o1 = inset(0.1), o2 = inset(0.5), o3 = inset(0.05);
    M.wallRing(TRIM, o1, Y(9.75), Y(10.2)); M.wallRing(TRIM, o2, Y(9.75), Y(10.2), true);
    for (let i = 0; i < 5; i++) { const j = (i + 1) % 5, q = (r, y) => [[r[i][0], y, r[i][1]], [r[j][0], y, r[j][1]]]; const [a, b] = q(o1, Y(10.2)), [c, d] = q(o2, Y(10.2)); M.quad(TRIM, a, b, d, c, [0, 1, 0]); }
    M.wallRing(TRIM, o3, Y(10.9), Y(11.1)); M.wallRing(TRIM, o2, Y(10.9), Y(11.1), true);
    for (let i = 0; i < 5; i++) { const j = (i + 1) % 5; const A = (r, y) => [r[i][0], y, r[i][1]], Bq = (r, y) => [r[j][0], y, r[j][1]]; M.quad(TRIM, A(o3, Y(11.1)), Bq(o3, Y(11.1)), Bq(o2, Y(11.1)), A(o2, Y(11.1)), [0, 1, 0]); M.quad(TRIM, A(o3, Y(10.9)), Bq(o3, Y(10.9)), Bq(o2, Y(10.9)), A(o2, Y(10.9)), [0, -1, 0]); }
    for (const [F, W] of [[Ft, WT], [Fa, WA]]) for (let u = 0.8; u < W - 0.6; u += 0.55) pn(TRIM, F, u - 0.09, u + 0.09, 10.2, 10.9, -0.25);
    for (const [F, W] of [[Fn, WN], [Fw, WW], [Fj, WJ]]) pn(WALLS, F, 0, W, 10.2, 10.9, -0.25);
  }
  // ---- 1949 roof-top accommodation, set back from the Turbot parapet
  {
    M.box(RTW, Ft, 3, 15, -11, -5, Y(9.75), Y(14.2)); M.box(RTW, Ft, 15, 29, -9, -5, Y(9.75), Y(13.4));
    M.quad(KEYS.glass, P3(Ft, 3.2, -4.95, Y(12.1)), P3(Ft, 14.8, -4.95, Y(12.1)), P3(Ft, 14.8, -4.95, Y(13.1)), P3(Ft, 3.2, -4.95, Y(13.1)), nF(Ft));
    M.quad(KEYS.glass, P3(Ft, 15.2, -4.95, Y(11.9)), P3(Ft, 28.8, -4.95, Y(11.9)), P3(Ft, 28.8, -4.95, Y(12.7)), P3(Ft, 15.2, -4.95, Y(12.7)), nF(Ft));
    M.box(PLANT, Ft, 33, 38, -10, -6, Y(9.75), Y(10.95));
    for (const [s, v] of [[7, -2.6], [17, -2.6], [26, -2.6], [34, -2.6]]) M.box(PLANT, Ft, s - 1, s + 1, v - 1, v + 1, Y(9.75), Y(10.55));
  }
  // ---- Turbot St porch (centre UC): rusticated piers, two fluted Ionic columns, entablature, balustraded attic; doorway behind
  {
    const dep = 2.6;
    for (const s of [-1, 1]) {
      const a = UC + s * 1.68, b = UC + s * 2.6; M.box(QUOIN, Ft, Math.min(a, b), Math.max(a, b), 0.0, dep, Y(0.1), Y(4.1), { top: false });
      { const cq = Ft.w(UC + s * 1.4, 2.2), COL = KEYS.render('#d6caa6'), FL = KEYS.matte('#8f8466');
        M.cylinder(COL, cq[0], cq[1], 0.3, 0.27, Y(0.35), Y(3.4), 12, false);
        for (let f = 0; f < 12; f++) { const th = (f + 0.5) / 12 * Math.PI * 2, r = 0.285, cx = cq[0] + Math.cos(th) * r, cz = cq[1] + Math.sin(th) * r, tx = -Math.sin(th) * 0.03, tz = Math.cos(th) * 0.03, nn = [Math.cos(th), 0, Math.sin(th)];
          M.quad(FL, [cx - tx, Y(0.4), cz - tz], [cx + tx, Y(0.4), cz + tz], [cx + tx, Y(3.35), cz + tz], [cx - tx, Y(3.35), cz - tz], nn); } }
      M.box(TRIM, Ft, UC + s * 1.4 - 0.42, UC + s * 1.4 + 0.42, 1.78, 2.62, Y(0.1), Y(0.35)); M.box(TRIM, Ft, UC + s * 1.4 - 0.42, UC + s * 1.4 + 0.42, 1.78, 2.62, Y(3.4), Y(3.65), { bottom: true });
    }
    M.box(TRIM, Ft, UC - 2.6, UC + 2.6, 0, dep, Y(3.65), Y(4.1), { bottom: true });   // architrave + frieze (blank)
    M.box(TRIM, Ft, UC - 2.97, UC + 2.97, 0, dep + 0.35, Y(4.1), Y(4.7), { bottom: true });   // cornice
    M.box(TRIM, Ft, UC - 2.2, UC + 2.2, 0, 2.2, Y(4.7), Y(5.9));   // attic
    { const SH = KEYS.matte('#a89c7c'); M.quad(SH, P3(Ft, UC - 2.6, 0, Y(3.45)), P3(Ft, UC + 2.6, 0, Y(3.45)), P3(Ft, UC + 2.6, dep, Y(3.45)), P3(Ft, UC - 2.6, dep, Y(3.45)), [0, -1, 0]);   // soffit (shaded)
      pn(SH, Ft, UC - 1.68, UC - 1.25, 0.1, 3.45, 0.1); pn(SH, Ft, UC + 1.25, UC + 1.68, 0.1, 3.45, 0.1); }
    // doorway: surround, mahogany leaves with pale glazing, transom
    pn(TRIM, Ft, UC - 1.25, UC - 1.0, 0, 3.2, 0.1); pn(TRIM, Ft, UC + 1.0, UC + 1.25, 0, 3.2, 0.1); pn(TRIM, Ft, UC - 1.0, UC + 1.0, 2.95, 3.2, 0.1);
    reveal(TRIM, Ft, UC - 1.0, UC + 1.0, 0, 2.95, 0.1);
    for (const s of [-1, 1]) { const a = UC + s * 0.02, b = UC + s * 0.98; pn(DOOR, Ft, Math.min(a, b), Math.max(a, b), 0.05, 2.25, -0.1); pn(DOORG, Ft, Math.min(a + s * 0.12, b - s * 0.12), Math.max(a + s * 0.12, b - s * 0.12), 0.95, 2.05, -0.09); }
    M.arch(DOORG, P3(Ft, UC, -0.1, Y(2.3)), Ft.u, Ft.v, 2.0, 0.65, 'flat', 0, 2); pn(BAR, Ft, UC - 1.0, UC + 1.0, 2.25, 2.32, -0.05);
  }
  // ---- terrace and the three-lane stair (visual only: collision is the outline), green rails between lanes, cheek walls, lamp standards
  {
    const Yp = D + 0.1, dep = 2.6, RS = 0.17, RN = 0.55, X = [-7.7, -2.6, 2.6, 7.7].map((x) => UC + x);
    M.quad(STAIR, P3(Ft, X[0], 0.0, Yp), P3(Ft, X[3], 0.0, Yp), P3(Ft, X[3], dep, Yp), P3(Ft, X[0], dep, Yp), [0, 1, 0]);
    let N = 0;
    for (let i = 0; i < 26; i++) { const d1 = dep + RN * (i + 1), yt = Yp - RS * (i + 1); N = i + 1; if (yt <= Math.min(at(Ft, X[0], d1), at(Ft, X[3], d1), at(Ft, UC, d1)) + 0.02) break; }
    for (let l = 0; l < 3; l++) for (let i = 0; i < N; i++) {
      const d0 = dep + RN * i, d1 = d0 + RN, yt = Yp - RS * (i + 1), yb = Math.min(at(Ft, X[l], d0), at(Ft, X[l + 1], d0), yt - RS) - 0.3;
      M.quad(STAIR, P3(Ft, X[l], d0, yt), P3(Ft, X[l + 1], d0, yt), P3(Ft, X[l + 1], d1, yt), P3(Ft, X[l], d1, yt), [0, 1, 0]);
      M.quad(STAIR, P3(Ft, X[l], d0, yb), P3(Ft, X[l + 1], d0, yb), P3(Ft, X[l + 1], d0, yt), P3(Ft, X[l], d0, yt), nF(Ft));
    }
    const dEnd = dep + RN * N, topAt = (d) => Yp - RS * Math.max(0, (d - dep) / RN) + 0.35;
    for (const s of [-1, 1]) {   // cheek walls: segments of 3 steps
      const ui = s < 0 ? X[0] : X[3], uo = ui + s * 0.45, nrm = [s * Ft.u[0], 0, s * Ft.u[1]];
      for (let d0 = 0; d0 < dEnd - 0.01; d0 += (d0 < dep ? dep : RN * 3)) {
        const d1 = Math.min(dEnd, d0 < dep ? dep : d0 + RN * 3), b0 = Math.min(at(Ft, uo, d0), at(Ft, uo, d1)) - 0.4, t0 = topAt(d0), t1 = topAt(d1);
        M.quad(CHEEK, P3(Ft, uo, d0, b0), P3(Ft, uo, d1, b0), P3(Ft, uo, d1, t1), P3(Ft, uo, d0, t0), nrm);
        M.quad(CHEEK, P3(Ft, ui, d0, t0), P3(Ft, uo, d0, t0), P3(Ft, uo, d1, t1), P3(Ft, ui, d1, t1), [0, 1, 0]);
        M.quad(CHEEK, P3(Ft, ui, d0, b0), P3(Ft, ui, d1, b0), P3(Ft, ui, d1, t1), P3(Ft, ui, d0, t0), [-nrm[0], 0, -nrm[2]]);
      }
    }
    for (const u of [X[1], X[2]]) {   // green rails: a thin vertical panel following the treads, two-sided
      const t0 = topAt(dep) + 0.55, t1 = topAt(dEnd) + 0.55;
      for (const du of [-0.03, 0.03]) M.quad(LAMP, P3(Ft, u + du, dep, t0 - 0.12), P3(Ft, u + du, dEnd, t1 - 0.12), P3(Ft, u + du, dEnd, t1), P3(Ft, u + du, dep, t0), [Ft.u[0] * Math.sign(du), 0, Ft.u[1] * Math.sign(du)]);
    }
    const lamp = (u, v, y0) => {
      const q = Ft.w(u, v); M.cylinder(LAMP, q[0], q[1], 0.16, 0.1, y0, y0 + 0.6, 6, false); M.cylinder(LAMP, q[0], q[1], 0.06, 0.05, y0 + 0.6, y0 + 2.3, 6, false);
      M.cylinder(LAMP, q[0], q[1], 0.22, 0.26, y0 + 2.3, y0 + 3.0, 6, true);
    };
    lamp(UC - 3.4, 2.0, Yp); lamp(UC + 3.4, 2.0, Yp);
    for (const s of [-1, 1]) { const u = UC + s * 7.2; lamp(u, dEnd - 0.3, at(Ft, u, dEnd - 0.3) + 0.1); }
  }
  return { key, name, ids, M };
}

// ---- Queensland Brewery Company Building (Credit Union / RACQ building), 501 Ann St (H. S. Macdonald of Addison & Macdonald 1940-42; QHR 600080). [S] Wikipedia/QHR + Commons photos (Rhys 2011/2014, 2017, 2020).
// Functionalist with Art Deco motifs: three storeys of honey-gold brick, long white sill and lintel bands round strip rows of narrow double-hung windows, and a corner tower: a glazed three-strip bay
// between tall brick fin masses, zigzag stone caps over the glazing, a brick drum with a stepped frieze and an olive cap behind, a curved white cantilever canopy sweeping round the corner and onto both wings
// over the entry and steps. Ann St wing (NW, bearing 311, 39 m) steps down with the street (the NE end is buried 3.4 m); Boundary St wing (S, bearing 189, 27 m); Dodge Lane (SE) and the NE rear are plain
// brick. Olive metal rooftop pavilions. Heights [I] from the p12 door scale: floors 4.2 m, Ann parapet 12.3, Boundary 12.9, bay masses 15.4 (Ann side) / 13.8 (Boundary side), drum top 16.1. No lettering.
// Ring 236155563: 12 pts, E[9]=Ann front (R9->R10), E[4]=Boundary front (R4->R5), E[5]=Dodge Lane, E[6]=NE end, E[7],E[8]=the NE notch, E[10..3]=the circular corner (centre C, r 5.35).
function queenslandBrewery(L, byId) {
  const M = meshSet(), ids = new Set(), key = 'queensland_brewery', name = 'Queensland Brewery Company Building (501 Ann St)', none = { key, name, ids, M };
  const R0 = (byId.get(236155563) || [])[0];
  if (!R0 || R0.ring.length !== 12) return none;
  const ring = R0.ring, E = edgesOf(ring); if (E.length !== 12) return none;
  const gl4 = (i, v) => Math.abs(E[i].l - v) <= 0.5;
  if (!gl4(9, 39.3) || !gl4(4, 27.0) || !gl4(5, 34.4) || !gl4(6, 22.8) || Math.hypot(E[9].n[0] + 0.7518, E[9].n[1] + 0.6592) > 0.06) return none;   // unexpected outline / winding: keep the placeholder
  const C = [1082.02, -186.77], RC = 5.35;
  for (const i of [10, 0, 1, 2, 3, 4]) if (Math.abs(Math.hypot(ring[i][0] - C[0], ring[i][1] - C[1]) - RC) > 0.2) return none;
  ids.add(R0.id);
  const gnd = L.groundY ? L.groundY : (x, z) => L.terrainY(x, z) + (L.maskAt && L.groundField ? [0, L.groundField.lift.road, L.groundField.lift.walk, L.groundField.lift.path, L.groundField.lift.ballast][L.maskAt(x, z)] || 0 : 0);
  const FA = foF(ring[9], E[9].n), WA = E[9].l;   // Ann St front, u from the NE end (R9) to the corner (R10)
  const FB = foF(ring[4], E[4].n), WB = E[4].l;   // Boundary St front, u from the corner (R4) east
  const FD = foF(ring[5], E[5].n), WD = E[5].l;   // Dodge Lane (SE), R5 -> R6
  const FN = foF(ring[6], E[6].n), WN = E[6].l;   // NE end, R6 -> R7
  const F7 = foF(ring[7], E[7].n), W7 = E[7].l, F8 = foF(ring[8], E[8].n), W8 = E[8].l;   // the notch
  const at = (F, u, v) => { const q = F.w(u, v); return gnd(q[0], q[1]); };
  const Yd = at(FB, WB / 2, 0.5), Y = (h) => Yd + h;
  let gmin = Yd; for (const p of ring) gmin = Math.min(gmin, gnd(p[0], p[1]));
  for (const [F, W] of [[FA, WA], [FB, WB], [FD, WD], [FN, WN]]) for (let i = 0; i <= 6; i++) gmin = Math.min(gmin, at(F, W * i / 6, 0.5), at(F, W * i / 6, 3));
  const B = gmin - 0.6 - Yd;   // wall base (h)
  const BRK = ['#9a7456', '#926c50', '#a27c5c', '#967052'].map((h) => KEYS.brick(h)), PLINTH = KEYS.brick('#7e624f'), FIN = KEYS.brick('#a68460');   // [L204] darker honey-gold (sunlit faces blew out pale yellow)
  const WHITE = KEYS.render('#f1ead8'), UNDER = KEYS.render('#cfc8b6'), STONE = KEYS.render('#c4b996'), STONE2 = KEYS.render('#ddd2ac'), STEP = KEYS.render('#d6c8a0');
  const OLIVE = KEYS.matte('#8a8660'), OLIVE2 = KEYS.matte('#7d7a56'), ROOFD = KEYS.matte('#7b7b74'), BAYG = KEYS.matte('#c2c2a2'), DOORG = KEYS.matte('#bcbca2'), FRAME = KEYS.timber('#3c4046'), DOORF = KEYS.render('#e4ddc6'), IRON = KEYS.iron('#3a3d40');
  const nF = (F) => [F.v[0], 0, F.v[1]];
  const pn = (k, F, u0, u1, h0, h1, d = 0) => { if (u1 - u0 > 0.004 && h1 - h0 > 0.004) panel(M, k, F, u0, u1, d, Y(h0), Y(h1)); };
  const wallP = (k, F, s0, s1, h0, h1, holes) => {   // panels over s0..s1 x h0..h1 with rectangular holes [u0,u1,h0,h1]
    const ys = new Set([h0, h1]); for (const h of holes) if (h[3] > h0 && h[2] < h1 && h[1] > s0 && h[0] < s1) { ys.add(Math.max(h0, h[2])); ys.add(Math.min(h1, h[3])); }
    const yy = [...ys].sort((a, b) => a - b);
    for (let i = 0; i + 1 < yy.length; i++) {
      const a = yy[i], b = yy[i + 1], m = (a + b) / 2; let u = s0;
      for (const h of holes.filter((q) => m > q[2] && m < q[3] && q[1] > s0 && q[0] < s1).sort((p, q) => p[0] - q[0])) { if (h[0] > u) pn(k, F, u, Math.min(h[0], s1), a, b); u = Math.max(u, h[1]); }
      if (u < s1) pn(k, F, u, s1, a, b);
    }
  };
  const brickP = (F, u0, u1, h0, h1, holes, tag) => {   // brick in colour-varied chunks (about 4 m wide)
    const nc = Math.max(1, Math.round((u1 - u0) / 4));
    for (let i = 0; i < nc; i++) wallP(BRK[Math.floor(hash01('brew' + tag, i + u0 * 3, h0) * 4) % 4], F, u0 + (u1 - u0) * i / nc, u0 + (u1 - u0) * (i + 1) / nc, h0, h1, holes);
  };
  // ---- a street wall with strip windows. o: top, u0w/u1w window span, pitch, w, rows [[floorY, allowed(uc)]], bars, bands
  const WINW = 0.85, g = -0.11;
  const winOpen = (F, c, h0, h1, bars) => {
    const hw = WINW / 2, y0 = Y(h0), y1 = Y(h1), Q = (a, b, c2, d, n) => M.quad(BRK[0], a, b, c2, d, n);
    Q(P3(F, c - hw, 0, y0), P3(F, c - hw, g, y0), P3(F, c - hw, g, y1), P3(F, c - hw, 0, y1), [F.u[0], 0, F.u[1]]);
    Q(P3(F, c + hw, 0, y0), P3(F, c + hw, g, y0), P3(F, c + hw, g, y1), P3(F, c + hw, 0, y1), [-F.u[0], 0, -F.u[1]]);
    Q(P3(F, c - hw, 0, y0), P3(F, c + hw, 0, y0), P3(F, c + hw, g, y0), P3(F, c - hw, g, y0), [0, 1, 0]);
    M.arch(BREW_INT, P3(F, c, g, y0), F.u, F.v, WINW, h1 - h0, 'flat', 0, 3);
    if (bars) { const bf = g + 0.09, hm = (h0 + h1) / 2; pn(FRAME, F, c - hw, c + hw, hm - 0.03, hm + 0.03, bf); pn(FRAME, F, c - 0.025, c + 0.025, h0, h1, bf); }
  };
  const street = (F, W, o) => {
    const holes = [], wins = [], p = (o.u1w - o.u0w) / Math.max(1, Math.round((o.u1w - o.u0w) / (o.pitch || 1.5)));
    for (const f of o.floors) {
      for (let c = o.u0w + p / 2; c < o.u1w; c += p) { if (f.ok && !f.ok(c)) continue; holes.push([c - WINW / 2, c + WINW / 2, f.y + 1.2, f.y + 2.7]); wins.push([c, f.y + 1.2, f.y + 2.7]); }
    }
    const segs = [[B, 0.6, 'p'], [0.6, o.floors[0].y + 1.2, 'w']];
    o.floors.forEach((f, j) => { segs.push([f.y + 1.2, f.y + 2.7, 'r']); segs.push([f.y + 2.7, j + 1 < o.floors.length ? o.floors[j + 1].y + 1.2 : o.top, 'w']); });
    segs.forEach(([a, b, t], i) => {
      if (t === 'r') wallP(BRK[(i >> 1) % 4], F, 0, W, a, b, holes.filter((h) => h[2] >= a - 0.01 && h[3] <= b + 0.01));
      else if (t === 'p') wallP(PLINTH, F, 0, W, a, b, []); else brickP(F, 0, W, a, b, [], 'w' + i);
    });
    for (const [c, h0, h1] of wins) winOpen(F, c, h0, h1, o.bars);
    return wins;
  };
  const bandsFor = (F, f, uA, uB) => {   // white sill band and lintel hood of one floor row
    if (uB - uA < 1) return;
    M.box(WHITE, F, uA, uB, -0.02, 0.35, Y(f + 0.85), Y(f + 1.2), { bottom: true });
    M.box(WHITE, F, uA, uB, -0.02, 0.35, Y(f + 2.7), Y(f + 3.0), { bottom: true });
  };
  const coping = (F, u0, u1, top) => { M.box(WHITE, F, u0, u1, -0.45, 0.14, Y(top), Y(top + 0.26), { bottom: true }); };
  // ---- Boundary St wing
  const tB = 12.9, tA = 12.3, tO = 12.6, deck = 12.0;
  {
    const uA = 1.7, uB = WB - 1.1;
    street(FB, WB, { top: tB, u0w: uA, u1w: uB, bars: true, floors: [{ y: 0 }, { y: 4.2 }, { y: 8.4 }] });
    for (const f of [0, 4.2, 8.4]) bandsFor(FB, f, uA - 0.3, uB + 0.3);
    coping(FB, 0, WB, tB);
  }
  // ---- Ann St wing: the ground floor opens only where the street is close to the datum
  {
    const gd = (c) => at(FA, c, 0.8) - Yd, uA = 1.3, uB = WA - 1.7;
    street(FA, WA, { top: tA, u0w: uA, u1w: uB, bars: true, floors: [{ y: 0, ok: (c) => gd(c) < 0.55 }, { y: 4.2 }, { y: 8.4 }] });
    let g0 = null; for (let c = uA; c <= uB; c += 0.5) if (gd(c) < 0.55) { g0 = c; break; }
    if (g0 !== null) bandsFor(FA, 0, g0 - 0.3, uB + 0.3);
    for (const f of [4.2, 8.4]) bandsFor(FA, f, uA - 0.3, uB + 0.3);
    coping(FA, 0, WA, tA);
  }
  // ---- Dodge Lane (SE) and the NE rear: plain brick, the same strip rhythm, no ornament
  {
    const gdD = (c) => at(FD, c, 0.8) - Yd, gdN = (c) => at(FN, c, 0.8) - Yd;
    street(FD, WD, { top: tO, u0w: 1.5, u1w: WD - 1.5, pitch: 1.8, bars: true, floors: [{ y: 0, ok: (c) => gdD(c) < 0.85 }, { y: 4.2 }, { y: 8.4 }] });
    street(FN, WN, { top: tO, u0w: 1.5, u1w: WN - 1.5, pitch: 1.8, bars: true, floors: [{ y: 0, ok: (c) => gdN(c) < 0.85 }, { y: 4.2 }, { y: 8.4 }] });
    brickP(F7, 0, W7, B, tO, [], 'n7'); brickP(F8, 0, W8, B, tA, [], 'n8');
    for (const [F, W, t] of [[FD, WD, tO], [FN, WN, tO], [F7, W7, tO], [F8, W8, tA]]) M.box(BRK[1], F, 0, W, -0.45, 0.06, Y(t), Y(t + 0.22), { bottom: true });   // plain brick-on-edge capping
  }
  // ---- roof deck and the inner faces of the parapets
  {
    M.cap(ROOFD, ring, Y(deck), true);
    const tops = { 9: tA, 4: tB, 5: tO, 6: tO, 7: tO, 8: tA };
    for (let i = 0; i < 12; i++) { const e = E[i]; if (!tops[i]) continue; const a = e.a, b = e.b, h = tops[i] + 0.2; M.quad(BRK[3], [a[0], Y(deck), a[1]], [b[0], Y(deck), b[1]], [b[0], Y(h), b[1]], [a[0], Y(h), a[1]], [-e.n[0], 0, -e.n[1]]); }
  }
  // ---- corner tower: bearings (clockwise from north) on the fitted circle
  const bear = (p) => ((Math.atan2(p[0] - C[0], -(p[1] - C[1])) * 180 / Math.PI) + 360) % 360;
  const aS = bear(ring[4]), aE = bear(ring[10]), rad = Math.PI / 180;
  const Pa = (r, th) => [C[0] + r * Math.sin(th * rad), C[1] - r * Math.cos(th * rad)];
  const arcQ = (k, a, b, r, h0, h1, seg = 0) => {   // outward arc wall from bearing a to b
    const n = seg || Math.max(1, Math.ceil((b - a) / 8));
    for (let i = 0; i < n; i++) {
      const t0 = a + (b - a) * i / n, t1 = a + (b - a) * (i + 1) / n, p = Pa(r, t0), q = Pa(r, t1), tm = (t0 + t1) / 2 * rad;
      M.quad(k, [p[0], Y(h0), p[1]], [q[0], Y(h0), q[1]], [q[0], Y(h1), q[1]], [p[0], Y(h1), p[1]], [Math.sin(tm), 0, -Math.cos(tm)]);
    }
  };
  const arcIn = (k, a, b, r, h0, h1) => {   // inward-facing arc wall (parapet backs)
    const n = Math.max(1, Math.ceil((b - a) / 8));
    for (let i = 0; i < n; i++) {
      const t0 = a + (b - a) * i / n, t1 = a + (b - a) * (i + 1) / n, p = Pa(r, t0), q = Pa(r, t1), tm = (t0 + t1) / 2 * rad;
      M.quad(k, [p[0], Y(h0), p[1]], [q[0], Y(h0), q[1]], [q[0], Y(h1), q[1]], [p[0], Y(h1), p[1]], [-Math.sin(tm), 0, Math.cos(tm)]);
    }
  };
  const sec = (k, a, b, r0, r1, y, up, seg = 0) => {   // annular sector at height y
    const n = seg || Math.max(1, Math.ceil((b - a) / 8));
    for (let i = 0; i < n; i++) {
      const t0 = a + (b - a) * i / n, t1 = a + (b - a) * (i + 1) / n, p0 = Pa(r0, t0), p1 = Pa(r1, t0), q1 = Pa(r1, t1), q0 = Pa(r0, t1);
      M.quad(k, [p0[0], y, p0[1]], [p1[0], y, p1[1]], [q1[0], y, q1[1]], [q0[0], y, q0[1]], [0, up ? 1 : -1, 0]);
    }
  };
  const radEnd = (k, th, r0, r1, h0, h1, sgn) => {   // a flat radial end face (normal along +/- the tangent)
    const p = Pa(r0, th), q = Pa(r1, th), tr = th * rad, nn = [sgn * Math.cos(tr), 0, sgn * Math.sin(tr)];
    M.quad(k, [p[0], Y(h0), p[1]], [q[0], Y(h0), q[1]], [q[0], Y(h1), q[1]], [p[0], Y(h1), p[1]], nn);
  };
  const fin = (th, k, y0, y1, hw = 0.17, d = 0.3) => { const p = Pa(RC - 0.1, th), n = [Math.sin(th * rad), -Math.cos(th * rad)]; M.box(k, foF(p, n), -hw, hw, 0, d + 0.1, Y(y0), Y(y1)); };
  const xp = [], xc = [];
  const bayA = 228, bayB = 272, hA = 15.4, hB = 13.8, hBay = 12.7, hGl0 = 4.4, hGl1 = 11.2;
  // plinth, brick masses (Boundary side aS..bayA, Ann side bayB..aE), coping
  arcQ(PLINTH, aS, aE, RC, B, 0.6);
  arcQ(BRK[2], aS, bayA, RC, 0.6, hB); arcQ(BRK[0], bayB, aE, RC, 0.6, hA);
  for (const [a, b, h] of [[aS, bayA, hB], [bayB, aE, hA]]) {
    arcQ(WHITE, a, b, RC + 0.25, h, h + 0.32); sec(WHITE, a, b, RC - 0.3, RC + 0.25, Y(h + 0.32), true); sec(WHITE, a, b, RC, RC + 0.25, Y(h), false);
    arcIn(BRK[3], a, b, RC - 0.3, deck, h + 0.32);
  }
  radEnd(BRK[1], aE, RC - 0.3, RC, tA + 0.2, hA + 0.32, 1); radEnd(BRK[1], aS, RC - 0.3, RC, tB + 0.2, hB + 0.32, -1);
  radEnd(BRK[1], bayB, RC - 0.3, RC, hBay, hA + 0.32, -1); radEnd(BRK[1], bayA, RC - 0.3, RC, hBay, hB + 0.32, 1);
  for (const th of [199, 207, 217]) fin(th, FIN, hGl0, hB - 0.05, 0.26, 0.45);   // [L204] bolder fins
  for (const th of [281, 303, 311]) fin(th, FIN, hGl0, hA - 0.05, 0.26, 0.45);
  // [L204] forward-stepped pier beside the bay on each side (0.35 forward of the ring, white-capped), from the canopy top up
  for (const [a, b, h] of [[bayA - 7, bayA, hB], [bayB, bayB + 7, hA]]) {
    const ph = h + 0.9, y0 = 4.38;
    arcQ(BRK[h === hB ? 2 : 0], a, b, RC + 0.35, y0, ph);
    arcIn(BRK[3], a, b, RC - 0.3, h + 0.32, ph + 0.3);
    arcQ(WHITE, a, b, RC + 0.6, ph, ph + 0.3); sec(WHITE, a, b, RC - 0.3, RC + 0.6, Y(ph + 0.3), true); sec(WHITE, a, b, RC + 0.35, RC + 0.6, Y(ph), false);
    for (const [th, sg] of [[a, -1], [b, 1]]) { radEnd(BRK[1], th, RC, RC + 0.35, y0, h + 0.32, sg); radEnd(BRK[1], th, RC - 0.3, RC + 0.35, h + 0.32, ph, sg); radEnd(WHITE, th, RC - 0.3, RC + 0.6, ph, ph + 0.3, sg); }
  }
  // the bay: three flat glazed strips (0.15 recessed), brick mullions with fins, zigzag stone caps, flat roof with a coping
  {
    const strips = [[230, 239.5], [243, 257], [260.5, 270]], gR = RC - 0.15;
    strips.forEach(([a, b], i) => {
      arcQ(BAYG, a, b, gR, hGl0, hGl1, 1);
      const p = Pa(gR + 0.06, a), q = Pa(gR + 0.06, b), tm = (a + b) / 2 * rad, nn = [Math.sin(tm), 0, -Math.cos(tm)];
      xp.push(p[0], Y(hGl0 + 0.3), p[1], q[0], Y(hGl0 + 0.3), q[1], q[0], Y(hGl1 - 0.3), q[1], p[0], Y(hGl0 + 0.3), p[1], q[0], Y(hGl1 - 0.3), q[1], p[0], Y(hGl1 - 0.3), p[1]);
      for (let k = 0; k < 6; k++) xc.push(0.16, 0.10, 0.04);
      for (const [th, sg] of [[a, 1], [b, -1]]) { const p0 = Pa(RC, th), p1 = Pa(gR, th); M.quad(BRK[0], [p0[0], Y(hGl0), p0[1]], [p1[0], Y(hGl0), p1[1]], [p1[0], Y(hGl1), p1[1]], [p0[0], Y(hGl1), p0[1]], [sg * Math.cos(th * rad), 0, sg * Math.sin(th * rad)]); }
      // transoms: two bars across each strip, in front of the glow plane
      for (const h of [6.2, 8.3]) { const f = Pa(gR + 0.1, a), f2 = Pa(gR + 0.1, b); M.quad(WHITE, [f[0], Y(h), f[1]], [f2[0], Y(h), f2[1]], [f2[0], Y(h + 0.07), f2[1]], [f[0], Y(h + 0.07), f[1]], nn); }
    });
    for (const [a, b] of [[bayA, 230], [239.5, 243], [257, 260.5], [270, bayB]]) arcQ(BRK[0], a, b, RC, hGl0, hGl1, 1);
    for (const th of [241.25, 258.75]) fin(th, FIN, hGl0, 12.0, 0.15, 0.22);
    // cap: stone panels over the glazing with zigzag chevrons, then brick to the bay roof
    arcQ(STONE, bayA, bayB, RC, hGl1, 11.55);
    const nz = 8; for (let i = 0; i < nz; i++) { const t0 = bayA + (bayB - bayA) * i / nz, t1 = bayA + (bayB - bayA) * (i + 1) / nz, tm = (t0 + t1) / 2, a = Pa(RC + 0.03, t0), b2 = Pa(RC + 0.03, t1), m = Pa(RC + 0.03, tm), nn = [Math.sin(tm * rad), 0, -Math.cos(tm * rad)]; M.tri(STONE2, [a[0], Y(11.6), a[1]], [m[0], Y(12.15), m[1]], [b2[0], Y(11.6), b2[1]], nn); }
    arcQ(STONE2, bayA, bayB, RC, 11.55, hBay);
    arcQ(WHITE, bayA, bayB, RC + 0.15, hBay, hBay + 0.22); sec(WHITE, bayA, bayB, 3.6, RC + 0.15, Y(hBay + 0.22), true); sec(WHITE, bayA, bayB, RC, RC + 0.15, Y(hBay), false);
  }
  // ---- entry: stone steps, glazed doors between white piers, a curved cantilever canopy that sweeps onto both wings
  {
    const dA = 233, dB = 267, dR = RC - 0.14;
    for (let k = 0; k < 3; k++) { const r1 = RC + 0.5 * (3 - k), h = 0.2 + 0.175 * k; sec(STEP, bayA + 2, bayB - 2, RC - 0.05, r1, Y(h), true); arcQ(STEP, bayA + 2, bayB - 2, r1, -0.35, h); }
    arcQ(BRK[1], bayA, dA, RC, 0.6, hGl0, 1); arcQ(BRK[1], dB, bayB, RC, 0.6, hGl0, 1); arcQ(BRK[1], dA, dB, RC, 3.1, hGl0);
    sec(BRK[1], dA, dB, dR, RC, Y(3.1), false);
    for (const [th, sg] of [[dA, 1], [dB, -1]]) { const p0 = Pa(RC, th), p1 = Pa(dR, th); M.quad(BRK[1], [p0[0], Y(0.55), p0[1]], [p1[0], Y(0.55), p1[1]], [p1[0], Y(3.1), p1[1]], [p0[0], Y(3.1), p0[1]], [sg * Math.cos(th * rad), 0, sg * Math.sin(th * rad)]); }
    const nd = 4; for (let i = 0; i < nd; i++) {
      const a = dA + (dB - dA) * i / nd, b = dA + (dB - dA) * (i + 1) / nd; arcQ(DOORG, a, b, dR, 0.55, 3.1, 1); { const p = Pa(dR + 0.06, a), q = Pa(dR + 0.06, b); xp.push(p[0], Y(0.8), p[1], q[0], Y(0.8), q[1], q[0], Y(2.9), q[1], p[0], Y(0.8), p[1], q[0], Y(2.9), q[1], p[0], Y(2.9), p[1]); for (let k = 0; k < 6; k++) xc.push(0.12, 0.075, 0.03); }
    }
    for (let i = 0; i <= nd; i++) { const th = dA + (dB - dA) * i / nd, p = Pa(dR + 0.16, th), n = [Math.sin(th * rad), -Math.cos(th * rad)]; M.box(FRAME, foF(p, n), -0.035, 0.035, 0, 0.03, Y(0.55), Y(3.1), { top: false }); }
    for (let i = 0; i < nd; i++) { const a = dA + (dB - dA) * i / nd, b = dA + (dB - dA) * (i + 1) / nd, p = Pa(dR + 0.16, a), q = Pa(dR + 0.16, b), tm = (a + b) / 2 * rad; for (const h of [2.2]) M.quad(FRAME, [p[0], Y(h), p[1]], [q[0], Y(h), q[1]], [q[0], Y(h + 0.06), q[1]], [p[0], Y(h + 0.06), p[1]], [Math.sin(tm), 0, -Math.cos(tm)]); }
    for (const th of [227.5, 272.5]) { const p = Pa(RC, th), n = [Math.sin(th * rad), -Math.cos(th * rad)]; M.box(WHITE, foF(p, n), -0.5, 0.5, -0.05, 0.3, Y(0.5), Y(3.3), { top: false }); }
    // canopy: inner path along the walls, outer path 2.5 m out; slab 3.3..4.2 with a 0.9 m fascia and a stepped ledge
    const sw = 8.3, ap = [], op = [];
    ap.push(FA.w(WA - sw, 0)); op.push(FA.w(WA - sw, 2.5)); ap.push(FA.w(WA, 0)); op.push(FA.w(WA, 2.5));
    for (let th = aE; th >= aS - 0.001; th -= (aE - aS) / 12) { ap.push(Pa(RC, th)); op.push(Pa(RC + 2.5, th)); }
    ap.push(FB.w(0, 0)); op.push(FB.w(0, 2.5)); ap.push(FB.w(8, 0)); op.push(FB.w(8, 2.5));
    for (let i = 0; i + 1 < ap.length; i++) {
      const a0 = ap[i], a1 = ap[i + 1], o0 = op[i], o1 = op[i + 1]; if (Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) < 0.02) continue;
      const mx = (o0[0] + o1[0]) / 2 - (a0[0] + a1[0]) / 2, mz = (o0[1] + o1[1]) / 2 - (a0[1] + a1[1]) / 2, ml = Math.hypot(mx, mz) || 1;
      const V = (p, y) => [p[0], Y(y), p[1]];
      M.quad(WHITE, V(a0, 4.2), V(o0, 4.2), V(o1, 4.2), V(a1, 4.2), [0, 1, 0]);
      M.quad(UNDER, V(a0, 3.3), V(a1, 3.3), V(o1, 3.3), V(o0, 3.3), [0, -1, 0]);
      const fo0 = [o0[0], o0[1]], fo1 = [o1[0], o1[1]];
      M.quad(WHITE, V(fo0, 3.3), V(fo1, 3.3), V(fo1, 4.2), V(fo0, 4.2), [mx / ml, 0, mz / ml]);
      const l0 = [o0[0] - (o0[0] - a0[0]) * 0.1, o0[1] - (o0[1] - a0[1]) * 0.1], l1 = [o1[0] - (o1[0] - a1[0]) * 0.1, o1[1] - (o1[1] - a1[1]) * 0.1];
      M.quad(WHITE, V(l0, 4.2), V(l1, 4.2), V(l1, 4.38), V(l0, 4.38), [mx / ml, 0, mz / ml]);
      M.quad(WHITE, V(a0, 4.38), V(l0, 4.38), V(l1, 4.38), V(a1, 4.38), [0, 1, 0]);
    }
    for (const [a, o] of [[ap[0], op[0]], [ap[ap.length - 1], op[op.length - 1]]]) { const V = (p, y) => [p[0], Y(y), p[1]]; M.quad(WHITE, V(a, 3.3), V(o, 3.3), V(o, 4.2), V(a, 4.2)); }
  }
  // ---- the drum behind the bay: brick, stepped stone frieze, olive cap
  {
    M.cylinder(BRK[1], C[0], C[1], 4.0, 4.0, Y(deck), Y(15.3), 20, false);
    M.cylinder(STONE, C[0], C[1], 4.12, 4.12, Y(15.3), Y(15.7), 20, false); M.cylinder(STONE2, C[0], C[1], 4.2, 4.2, Y(15.62), Y(15.7), 20, false);
    M.cylinder(OLIVE, C[0], C[1], 4.22, 4.22, Y(15.7), Y(16.1), 20, true);
  }
  // ---- olive metal pavilions on the roof (matte: no pale sheen) if they lie inside the outline
  {
    const inside = (F, u0, u1, v0, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].every(([u, v]) => { const q = F.w(u, v); return inRing(ring, q[0], q[1]); });
    if (inside(FB, 12, 24, -14, -6)) { M.box(OLIVE, FB, 12, 24, -14, -6, Y(deck), Y(14.5)); if (inside(FB, 14, 22, -12, -8)) M.box(OLIVE2, FB, 14, 22, -12, -8, Y(14.5), Y(15.4)); }
    if (inside(FA, 10, 16, -9, -7)) M.box(OLIVE2, FA, 10, 16, -9, -7, Y(deck), Y(14.0));
  }
  return { key, name, ids, M, xglow: { pos: xp, col: xc } };
}

export function buildHeroes(L) {
  const byId = new Map(); for (const b of L.map.buildings) { if (!byId.has(b.id)) byId.set(b.id, []); byId.get(b.id).push(b); }
  const sites = [];
  for (const f of [bgs, cityHall, parliament, windmill, romaStation, stStephens, treasury, lands, customs, gpo, oldMuseum, stJohns, albertSt, arcade, anzacShrine, anzacTrees, oldStateLibrary, printingOffice, harrisTerrace, commissariat, dpiBuilding, oldGovHouse, goma, slq, qpac, qag, qmuseum, queensGardens, skytower, riparian, waterfront, oneWilliam, bcec, brisbaneSquare, stStephensChapel, annStPresbyterian, stAndrews, masonicTemple, qnBank, riverside, tabernacle, qldClub, mansions, nab, naldham, mineralHouse, tattersalls, portOffice, metroArts, navalOffices, spencers, macarthur, peoplesPalace, regent, perryHouse, commonwealth, anzacSquareBuilding, manor, shellHouse, colonialMutual, synagogue, bankNSW, craigston, webberHouse, churchHouse, inchcolm, unitedService, wickhamHouse, theosophical, orientHotel, treasuryHotel, huntersBuildings, johnMills, stLukes, smelliesBuilding, portOfficeHotel, catholicCentre, exchangeHotel, victoryHotel, youngsBuilding, rMartinCo, embassyHotel, invictaHouse, pioneerHouse, henryBoxBuilding, heckelmannsBuilding, taraHouse, mooneysBuilding, perkinsStorehouse, maryStreet169, rowesRothwells, telecomHouse, charlotteHouse, watsonBrothersBuilding, acmeEngineeringWorks, faulding, transcontinentalHotel, palingsBuilding, stMartinsHouse, ballowChambers, listerHouse, deanery, trusteesChambers, queenStRow, castlemainePerkins, mcdonnellEast, queenslandBrewery, brisbaneDentalHospital]) {
    try { const s = f(L, byId); try { litGlass(s); if (s.key === 'customs_house') floodPass(s); } catch (e2) { console.warn('[landmarks] glow ' + f.name + ': ' + e2); } if (s.M.out.size) sites.push(s); } catch (err) { console.warn('[landmarks] ' + f.name + ': ' + (err && err.stack || err)); }
  }
  const ids = new Set(); for (const s of sites) for (const id of s.ids) ids.add(id);
  return { sites, ids };
}
