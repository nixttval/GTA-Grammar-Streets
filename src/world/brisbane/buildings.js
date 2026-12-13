// Brisbane's buildings, from their OpenStreetMap outlines and heights (tools/brisbane/build-map.mjs).
//
// Phase 2 (2-FAC): buildBrisbaneBuildings(G, L, SD) builds the city in layers that share one plan per building
// (style, floor datum, wall material, modelled floors), so nothing changes colour or floor rhythm at a LOD switch:
//   detail   the 'kit' buildings (render, sandstone, brick, concrete, glass) through Times Square's facade kit
//            (facades.js), one Batch / group per 256 m LOD cell, drawn while the cell is near (level.cells: 150 m)
//   far      the same buildings from the flat builder below (walls, window bands on their kit floors), twice: per cell
//            (drawn while another cell of its 4 x 4 block is near) and merged per block (drawn while none is)
//   always   the timber houses, metal sheds, tiny buildings and the City Hall clock tower from the flat builder;
//            towers above the kit's floor cap and raised / stacked parts from towers.js (backdrop tower shader)
// Collision: one wall per outline edge for every building, added here once, whatever draws it.
// Level of detail is this module's, not G.lod.track's: the detail, per-cell and per-block stand-ins and the shop
// lights must switch in the same frame, and per-cell stand-ins alone cost ~1000 draw calls looking across the city.
// A cell's detail is built when first needed: the cells round level.spawn.player inside this call, any cell that
// comes near at once (one cell: up to stats.kit.worstMs), the rest in the background, 6 ms a frame, nearest first.
//
// The flat builder (also what buildBuildings(G, group) draws on its own, everything 'always', for a caller without
// street data): walls stand from the lowest ground under the outline to the roof (a raised part from its own floor,
// with an underside); window panes on each floor; houses get a hipped iron roof. Every mesh carries aRfFloor
// (materials { floors: true }: rain streaks under the ledges follow the building's own floors on the slope).
//
// API (the integrator, world/brisbane/index.js):
//   const res = buildBrisbaneBuildings(G, G.level, G.streetData)   (SD = makeStreetData(G) from ./streetdata.js)
//   group.add(res.group)                 sun shadows already follow the time of day (sunshadow.js followSun, per group)
//   G.buildings = res.publish            { steamVents, lights, doors, store, lots: [], kit } before fx is created
//                                        (fx/weather.js copies steamVents at its create)
//   EVERY frame: res.update(dt)          LOD, on-demand and background cell builds, window TV flicker, tower shader
//                                        fog / sun / time, shop lights following their cell. Nothing switches without it.
//   res.stats                            plan counts, build ms; functions for what grows as cells build: pending(),
//                                        total() (triangles, meshes), lights(), steamVents(), atlas(); kit {tris, meshes,
//                                        cells, ms, worstMs, atlasUploads}
//   res.groups                           { always, far, farBlocks, detail (grows), towers }
// Do not G.lod.splitGroup / track res.group: visibility is managed here, and the detail meshes drop their JS arrays
// once uploaded (lean()). URL: ?facsync=1 builds every cell at once (deterministic totals and sign atlas);
// ?facbudget=<ms> the background budget (0 = only on demand).
// Wrap nothing: lights are registered inside G.render.lightState.with('buildings', fn, { grid: true }) here.
import * as THREE from 'three';
import earcut from 'earcut';
import { makeRng } from '../../core/util.js';
import { makeKit, finishBatch, Batch, lotParams, GROUND_H, FLOOR_H, PARAPET } from '../buildings/index.js';
import { floorDatum, kindOf, kitFloors } from './heights.js';
import { pickStyle, pickGround, bneStyle, KIT_CAP, makeFacadeBuilder, setFloors, floorsResolve } from './facades.js';
import { makeTowers, fixedTop } from './towers.js';
import { makeHouseBuilder, houseEave, houseRise } from './houses.js';
import { footprintOBB } from '../backdrop/footprint.js';
import { followSun } from '../sunshadow.js';
import { HERO_IDS } from './landmarks/ids.js';
import { makeLandmarks } from './landmarks/index.js';

const RENDER = [0xd8cfc0, 0xc9bba3, 0xe2dccf, 0xb7a892, 0xd6c7a8, 0xc4c0b4, 0xe0d2b4];
const PAINT = [0xeeeae0, 0xe8e2c8, 0xc9d6cc, 0xbccbd6, 0xe3d3b5, 0xf1efe8, 0xd8c9b0];
// (Spring Hill's iron is mostly galvanised or pale; the painted ones faded: Indian red, heritage green, off-white)
const ROOF_IRON = ['metal_galvanized', 'metal_galvanized', 'metal_galvanized', 'metal_painted_red|0x42241f', 'metal_painted_green|0x3e4c40', 'metal_painted_red|0xc8c4b8', 'metal_galvanized', 'metal_painted_red|0x9a9c98'];
const FLOOR = 3.4, TILE = 256, BLOCK = 4, HYST = 24;   // (HYST: src/world/lod.js's)
const hash = (n, k = 0) => { let h = ((n * 2654435761) ^ (k * 40503)) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };
const ringArea = (ring) => { let a = 0; for (let k = 0; k < ring.length; k++) { const p = ring[k], q = ring[(k + 1) % ring.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const inRing = (ring, x, z) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, zi] = ring[i], [xj, zj] = ring[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const hexOf = (c) => { const m = /^#?([0-9a-f]{6})$/i.exec(c || ''); return m ? parseInt(m[1], 16) : null; };
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };   // (Color.set from hex is already linear in three's colour management)
// map.json colours (OSM building:colour, or the research overrides' hex) snapped to steps of 8 per channel, so nearby
// buildings of one colour share a material (and a draw call) per cell; null when the value is not a hex colour
const snapHex = (c) => { const v = hexOf(c); if (v === null) return null; const q = (k) => Math.min(255, Math.round(((v >> k) & 255) / 8) * 8) << k; return q(16) | q(8) | q(0); };
const tintKey = (key, hex) => key.split('|')[0] + '|0x' + hex.toString(16).padStart(6, '0');
// a roof material for a map roof colour and material word (slate, tile, copper, metal)
const roofTint = (b, fallback) => {
  const c = snapHex(b.roofColour); if (c === null) return fallback;
  const m = b.roofMaterial || '';
  return tintKey(m === 'slate' ? 'stone_granite' : m === 'tile' ? 'terracotta' : m === 'copper' ? 'metal_painted_green' : 'metal_painted_red', c);
};

// ---- the old builder's look for a building drawn flat (houses, sheds, landmarks it special-cases) ----------------
function legacyLook(b) {
  const pick = (list, k) => list[Math.floor(hash(b.id, k) * list.length)];
  let wall, glassy = false, roof = 'flat', roofKey = 'roof_tar';
  switch (b.style) {
    case 'brick': wall = [pick(['brick_red', 'brick_red', 'brick_tan', 'brick_brown'], 1)]; break;
    case 'stone': wall = ['stone_limestone']; break;
    case 'glass': glassy = true; wall = ['concrete_panel']; roofKey = 'concrete_panel'; break;
    case 'concrete': wall = ['concrete_panel']; break;
    case 'timber': wall = ['wood_painted', pick(PAINT, 2)]; break;
    case 'metal': wall = ['metal_galvanized']; roofKey = 'metal_galvanized'; break;
    default: wall = ['stucco', pick(RENDER, 3)];
  }
  if (b.style === 'timber' || (b.roof && b.roof !== 'flat' && b.height < 14)) { roof = 'hip'; roofKey = pick(ROOF_IRON, 4); }
  const name = b.name || '';
  if (b.landmark === 'city_hall' || b.landmark === 'parliament' || b.landmark === 'st_stephens') { glassy = false; wall = ['stone_limestone']; if (/clock tower/i.test(name)) { roof = 'spire'; roofKey = 'metal_painted_green'; } }
  if (b.landmark === 'roma_station' && !glassy) wall = ['brick_red'];
  // the map's own colours (OSM building:colour / roof:colour, or the research overrides) where they are hex
  const wc = snapHex(b.colour); if (wc !== null && !glassy && b.style !== 'timber') wall = [wall[0], wc];
  if (roof !== 'flat' || b.roofMaterial) roofKey = roofTint(b, roofKey);
  // the Old Windmill (1828, Wickham Terrace): a tapering rendered stone tower under a low dark cap (until Phase 4's
  // landmark kit); taper and cap are drawn in buildFlat
  if (b.landmark === 'windmill') { glassy = false; wall = ['stucco', 0xd9cdb2]; roof = 'hip'; roofKey = 'metal_dark'; }
  return { wall, glassy, roof, roofKey };
}

// ---- the plan: one decision per building, shared by every layer --------------------------------------------------
export function planBuildings(G, L, SD) {
  const B = L.map.buildings, plan = [];
  const byOutline = new Map();
  B.forEach((b, i) => { const k = b.part ? b.outline : b.id; if (k) (byOutline.get(k) || byOutline.set(k, []).get(k)).push(i); });
  const cellAt = (x, z) => (G.lod?.cellAt ? G.lod.cellAt(x, z) : 0);
  const district = (x, z) => (L.districtAt ? L.districtAt(x, z).id : 'cbd');
  B.forEach((b, bi) => {
    const ring = b.ring, n = ring.length; if (n < 3) return;
    let cx = 0, cz = 0; for (const p of ring) { cx += p[0] / n; cz += p[1] / n; }
    const area = Math.abs(ringArea(ring)), top = fixedTop(b);
    let maxE = 0; for (let k = 0; k < n; k++) maxE = Math.max(maxE, Math.hypot(ring[(k + 1) % n][0] - ring[k][0], ring[(k + 1) % n][1] - ring[k][1]));
    const e = { bi, b, cx, cz, area, top, cell: cellAt(cx, cz), district: district(cx, cz), look: legacyLook(b) };
    // a hero landmark (landmarks/heroes.js) draws itself; the plan keeps it for the collision walls
    if (HERO_IDS.has(b.id)) { e.mode = 'hero'; plan.push(e); return; }
    // a raised part (min_height) starts at its own floor; a part standing inside a lower part of the same building
    // (a tower in its podium's outline) starts at that part's roof: neither gets ground floors
    const raised = b.minH > 0.5 && b.y0 > b.base + 0.8;
    let host = null;
    if (!raised && b.part) for (const j of byOutline.get(b.outline) || []) {
      const o = B[j]; if (j === bi || o.minH > 0.5 || o.top > top - 3 || Math.abs(ringArea(o.ring)) <= area) continue;
      if (inRing(o.ring, cx, cz) && (!host || o.top > host.top)) host = o;
    }
    if (raised || host) {
      const y0 = raised ? b.y0 : host.top;
      e.foot = y0; e.underside = raised;
      if (top - y0 > 10 && area >= 40 && maxE >= 4) { e.mode = 'part'; e.shaft = { y0, y1: top, part: true }; }
      else e.mode = 'flat';
      plan.push(e); return;
    }
    const clock = (b.landmark === 'city_hall' && /clock tower/i.test(b.name || '')) || b.landmark === 'windmill';   // (the flat builder's own shapes)
    // a Queenslander (houses.js): detail close up, the flat box far off
    if (kindOf(b) === 'house' && SD && !b.part && area >= 30 && area <= 700 && maxE >= 3.5) {
      e.mode = 'house'; e.info = floorDatum(bi, SD, 'house'); e.r = makeRng('bneh_' + b.id);
      e.flatTop = houseEave(e.info); e.hipRise = houseRise(ring);   // (the far box's eaves and ridge where the detail's are)
      plan.push(e); return;
    }
    if (kindOf(b) !== 'kit' || clock || area < 30 || maxE < 3.5 || !SD) { e.mode = 'flat'; plan.push(e); return; }
    // ---- a kit building
    const info = floorDatum(bi, SD), oy = info.datum, floors = kitFloors(top, oy);
    const h = (k) => hash(b.id, 10 + k);
    const styleKey = pickStyle(b, floors, e.district, h), S = bneStyle(styleKey);
    const gf = pickGround(b, floors, e.district, info.fronts, SD);
    const cap = S.curtain ? KIT_CAP.glass : KIT_CAP.masonry, mf = Math.min(floors, cap);
    const height = GROUND_H + (mf - 1) * FLOOR_H + PARAPET;
    const r = makeRng('bne_' + b.id), P = lotParams(null, S, r);
    // the map's colours on the kit: walls (any masonry, render or concrete), dressings and cornices (b.trim), a
    // curtain wall's glass (b.glass: its spandrel glass, darkened to the archetype's depth); snapped (snapHex)
    const tint = snapHex(b.colour); if (tint !== null && !S.curtain && /^(stucco|brick|stone|concrete|terracotta)/.test(P.wall)) P.wall = tintKey(P.wall, tint);
    const trim = snapHex(b.trim); if (trim !== null && !S.curtain) { if (/^(stucco|brick|stone|concrete|terracotta)/.test(P.trim || '')) P.trim = tintKey(P.trim, trim); if (/^(stucco|brick|stone|concrete|terracotta)/.test(P.cornice || '')) P.cornice = tintKey(P.cornice, trim); }
    let SS = S;
    const gl = hexOf(b.glass); if (gl !== null && S.curtain) { const d = snapHex('#' + [16, 8, 0].map((k) => Math.round(((gl >> k) & 255) * 0.42).toString(16).padStart(2, '0')).join('')); SS = { ...S, spandrel: tintKey(S.spandrel || 'glass_dark', d) }; }
    Object.assign(e, { mode: 'kit', info, oy, floors: mf, allFloors: floors, height, styleKey, S: SS, P, r, gf, capped: floors > cap, obb: footprintOBB(ring) });
    // (the Grammar School's old stone and brick halls get their steep pitched iron roofs whatever the map says: its
    // outlines are mapped flat, and a flat parapet read as a modern block across Gregory Tce)
    const bgsOld = b.landmark === 'bgs' && /stone|brick/.test(b.style) && area <= 2600;
    if (!e.capped && !S.curtain && mf <= 3 && (bgsOld || /hip|gabl|pyramid|mansard|gambrel/.test(b.roof || ''))) {
      e.hip = true; e.hipKey = roofTint(b, b.landmark === 'bgs' ? 'metal_painted_red|0x4a2822' : ROOF_IRON[Math.floor(h(5) * ROOF_IRON.length)]);
      e.hipRise = bgsOld ? Math.min(6.5, 1.5 + Math.sqrt(area) * 0.15) : Math.min(3.6, 1.0 + Math.sqrt(area) * 0.12);
    }
    // (the shaft stands on the parapet top: from the roof slab it would share 1.1 m of wall plane with the parapet)
    if (e.capped) e.shaft = { y0: oy + height, y1: top };
    plan.push(e);
  });
  return plan;
}

// ---- the flat builder -------------------------------------------------------------------------------------------
// entries: plan entries; each drawn in layer e.layer ('always' | 'far'), from e.foot (or the lowest ground) to e.flatTop
// (or its top). sink(e) -> bucket set id. Returns { meshes, tris }.
function buildFlat(G, entries, into) {
  const mats = new Map();
  const mat = (name, color) => { if (color === undefined && name.includes('|')) { const q = name.split('|'); name = q[0]; color = Number(q[1]); }   // (a tinted key: 'metal_painted_red|0x42241f')
    const k = name + '|' + (color ?? ''); if (!mats.has(k)) mats.set(k, G.mats.get(name, color !== undefined ? { color, floors: true } : { floors: true })); return mats.get(k); };
  const buckets = new Map();
  const stats = { buildings: 0, windows: 0, tris: 0 };
  // night glow for the far stand-ins' windows (the near kit and the tower shafts light their own): one additive unlit
  // material shared by every far set, black by day (glow.skyline 0, bindColor also hides it), so the day look is unchanged
  let farLit = null;
  const farLitMat = () => { if (!farLit) { farLit = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, toneMapped: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); farLit.name = 'bne_farlit'; G.tod?.bindColor?.(farLit, 'skyline'); } return farLit; };
  for (const e of entries) {
    const b = e.b, ring = b.ring, n = ring.length;
    const sets = [].concat(into(e)), lk = e.look, w0 = stats.windows;
    // (a building is built once into scratch buckets, then appended to each of its sets: the far stand-ins go to both
    // their cell and their block)
    const scratch = new Map();
    const bucket = (key, m) => { let q = scratch.get(key); if (!q) { q = { mat: m, key, pos: [], nor: [], flo: [], col: m.vertexColors ? [] : null }; scratch.set(key, q); } return q; };
    stats.buildings++;
    const base = b.base, raised = !!e.underside, foot = e.foot ?? base, top = e.flatTop ?? e.top, kit = e.mode === 'kit';
    // the floor grid this building's windows and streaks follow
    const F0 = kit ? [e.oy, GROUND_H, FLOOR_H] : [Math.max(base, b.y0 - (b.y0 > base + 0.8 ? 0 : 2)), FLOOR, FLOOR];
    const quad = (q, p0, p1, p2, p3, nv) => { q.pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3); for (let k = 0; k < 6; k++) { q.nor.push(nv[0], nv[1], nv[2]); q.flo.push(F0[0], F0[1], F0[2]); } };
    const tri = (q, a, c, d, nv) => { q.pos.push(...a, ...c, ...d); for (let k = 0; k < 3; k++) { q.nor.push(nv[0], nv[1], nv[2]); q.flo.push(F0[0], F0[1], F0[2]); } };
    // look: the kit's own wall and glass for its far stand-in, the old look otherwise
    let wallKey, wallMat, glassy, glassKey = 'glass_window', roof = kit ? (e.hip ? 'hip' : 'flat') : lk.roof, roofKey = kit ? (e.hip ? e.hipKey : 'roof_tar') : lk.roofKey;
    if (kit) {
      glassy = !!e.S.curtain;
      const w = glassy ? (e.S.spandrel || 'glass_dark') : e.P.wall, [nm, col] = w.split('|');
      // (the stand-in is seen from 150 m on, through haze: its tint is snapped to a coarse palette, so a whole block of
      // stand-ins shares a handful of wall materials, i.e. draw calls)
      const q = col ? Number(col) : undefined, qc = q === undefined ? undefined : [16, 8, 0].reduce((a, sh) => a | (Math.min(255, Math.round(((q >> sh) & 255) / 20) * 20) << sh), 0);
      wallKey = nm + '|' + qc; wallMat = mat(nm, qc); if (glassy) glassKey = 'glass_dark';
    } else { glassy = lk.glassy; wallKey = lk.wall.join('|'); wallMat = mat(lk.wall[0], lk.wall[1]); if (glassy) glassKey = 'glass_dark'; }
    if (e.mode === 'kit' && e.capped) roof = 'none';
    // window rows [ya, yb]: the kit's floors (a far stand-in) or 3.4 m floors from y0 (the old builder)
    const rows = [];
    if (kit) {
      const S = e.S, plain = e.gf === 'plain', sill = S.sill || 0.9, wh = S.winH || 1.8;
      if (!plain && !glassy) rows.push([e.oy + 0.45, e.oy + 3.3, 'shop']);
      const f0 = plain ? e.oy + 0.9 : e.oy + GROUND_H, nUp = plain ? e.floors : e.floors - 1;
      for (let f = 0; f < nUp; f++) rows.push(glassy ? [f0 + f * FLOOR_H + (S.spH || 0.95), f0 + (f + 1) * FLOOR_H] : [f0 + f * FLOOR_H + sill, f0 + f * FLOOR_H + sill + wh]);
    } else if (!glassy) {
      const house = b.style === 'timber', y0 = F0[0];
      for (let f = 0; f < 60; f++) { const ya = y0 + f * FLOOR + (house ? 1.0 : 1.05), yb = ya + (house ? 1.4 : 1.65); if (yb > top - 0.4) break; rows.push([ya, yb]); }
    }
    let area = 0; for (let k = 0; k < n; k++) { const p = ring[k], q = ring[(k + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
    const sgn = area > 0 ? 1 : -1;
    // (a tapering tower: its top ring drawn in toward the centre; only the windmill)
    const taper = b.landmark === 'windmill' ? 0.64 : 1;
    let tcx = 0, tcz = 0; for (const p of ring) { tcx += p[0] / n; tcz += p[1] / n; }
    const tp = (p) => (taper === 1 ? p : [tcx + (p[0] - tcx) * taper, tcz + (p[1] - tcz) * taper]);
    if (taper !== 1) rows.length = 0;
    for (let k = 0; k < n; k++) {
      const a = ring[k], c = ring[(k + 1) % n], dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz); if (len < 0.05) continue;
      const nx = sgn * dz / len, nz = -sgn * dx / len, N = [nx, 0, nz];
      // counter-clockwise from outside: corners ordered so the face points out
      const A = sgn > 0 ? a : c, Bp = sgn > 0 ? c : a;
      if (glassy && !kit) {
        // curtain wall: a concrete spandrel band and a glass band each floor (the old look)
        const wb = bucket(wallKey, wallMat), gb = bucket('glass_dark', mat('glass_dark')), y0 = F0[0];
        quad(wb, [Bp[0], foot, Bp[1]], [A[0], foot, A[1]], [A[0], y0 + 4.5, A[1]], [Bp[0], y0 + 4.5, Bp[1]], N);
        for (let y = y0 + 4.5; y < top - 0.3; y += FLOOR) {
          const yg = Math.min(top, y + 2.5), yt = Math.min(top, y + FLOOR);
          quad(gb, [Bp[0], y, Bp[1]], [A[0], y, A[1]], [A[0], yg, A[1]], [Bp[0], yg, Bp[1]], N);
          if (yt > yg) quad(wb, [Bp[0], yg, Bp[1]], [A[0], yg, A[1]], [A[0], yt, A[1]], [Bp[0], yt, Bp[1]], N);
        }
      } else {
        const At = tp(A), Bt = tp(Bp);
        quad(bucket(wallKey, wallMat), [Bp[0], foot, Bp[1]], [A[0], foot, A[1]], [At[0], top, At[1]], [Bt[0], top, Bt[1]], N);
        // the windmill: small deep-set windows staggered up the tower (dark panes 0.75 x 1.2 m on every other face, 5 cm
        // proud of the battered wall), so it reads as a tower and not a silo
        if (taper !== 1 && k % 2 === 0) {
          const gb = bucket('glass_dark', mat('glass_dark'));
          for (let f = 0; f < 4; f++) {
            if ((f + (k >> 1)) % 2) continue;
            const ya = foot + 2.2 + f * (top - foot - 4) / 4, yb = ya + 1.2, ta = (ya - foot) / (top - foot), tb = (yb - foot) / (top - foot);
            const at = (P, Q, t) => [P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t];
            const a0 = at(A, At, ta), b0 = at(Bp, Bt, ta), a1 = at(A, At, tb), b1 = at(Bp, Bt, tb), mid = (P, Q, u) => [P[0] + (Q[0] - P[0]) * u + nx * 0.05, P[1] + (Q[1] - P[1]) * u + nz * 0.05];
            const wl = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]), u0 = 0.5 - 0.375 / wl, u1 = 0.5 + 0.375 / wl; if (wl < 1) continue;
            const p0 = mid(a0, b0, u0), p1 = mid(a0, b0, u1), q0 = mid(a1, b1, u0), q1 = mid(a1, b1, u1);
            quad(gb, [p1[0], ya, p1[1]], [p0[0], ya, p0[1]], [q0[0], yb, q0[1]], [q1[0], yb, q1[1]], N);
          }
        }
        // windows: a pane every ~3.3 m along the wall (a full-width band for a curtain wall), on each row, 4 cm proud
        if (len > 2.6 && b.style !== 'metal' && rows.length) {
          const gb = bucket(glassKey, mat(glassKey)), band = glassy, cols = band ? 1 : Math.max(1, Math.floor(len / 3.3)), pitch = len / cols;
          const w = band ? len - 0.2 : Math.min(kit ? e.P.winW || 1.7 : 1.7, pitch * 0.55), ux = (Bp[0] - A[0]) / len, uz = (Bp[1] - A[1]) / len, ox = nx * 0.04, oz = nz * 0.04;
          // (a kit stand-in's lit windows at night, kept dim and warm-dominant so floors read as lit glass, not clipped white: office floors lit across the face or in part, each building with its own
          // busyness, a few left dark; deterministic from the building id, independent of the pane layout hashes)
          const litOn = kit && e.layer === 'far', busy = !litOn ? 0 : glassy ? (hash(b.id, 200) < 0.08 ? 0.04 : 0.20 + 0.30 * hash(b.id, 201)) : 0.14 + 0.2 * hash(b.id, 201);
          const litQuad = (t0, t1, ya, yb, c) => {
            const lb = bucket('@bne_farlit', farLitMat()), o2 = 0.06, p0 = [A[0] + ux * t0 + nx * o2, A[1] + uz * t0 + nz * o2], p1 = [A[0] + ux * t1 + nx * o2, A[1] + uz * t1 + nz * o2];
            quad(lb, [p1[0], ya, p1[1]], [p0[0], ya, p0[1]], [p0[0], yb, p0[1]], [p1[0], yb, p1[1]], N); for (let v = 0; v < 6; v++) lb.col.push(c[0], c[1], c[2]);
          };
          let ri = -1;
          for (const [ya, yb, kind] of rows) {
            ri++;
            if (litOn && kind !== 'shop' && yb <= top - 0.4) {
              const fh = hash(b.id, 210 + ri), full = fh < busy * 0.8, part = !full && fh < busy * 1.6;
              if (full || part) {
                const nseg = band ? Math.max(1, Math.round(len / 6)) : cols, segW = band ? (len - 0.2) / nseg : pitch;
                for (let sg = 0; sg < nseg; sg++) {
                  if (!full && hash(b.id * 31 + k, 400 + ri * 8 + (sg & 7)) >= 0.5) continue;
                  if (!band && hash(b.id * 17 + k, 500 + ri * 16 + (sg & 15)) < 0.25) continue;   // (a masonry floor: its windows light one by one)
                  const cc = hash(b.id, 220 + (ri >> 1)) < 0.75 ? [1.0, 0.78, 0.5] : [0.75, 0.88, 1.0], g = 0.55 + 0.35 * hash(b.id * 13 + k, 600 + ri * 8 + (sg & 7));
                  const c0 = band ? 0.1 + sg * segW : sg * pitch + (pitch - w) / 2, c1 = band ? c0 + segW - 0.4 : c0 + w;
                  if (c1 - c0 > 0.5) litQuad(c0, c1, ya, yb, [cc[0] * g, cc[1] * g, cc[2] * g]);
                }
              }
            }
            if (yb > top - 0.4) break;
            if (kind === 'shop') { const t0 = 0.4, t1 = len - 0.4; if (t1 - t0 > 1) { const p0 = [A[0] + ux * t0 + ox, A[1] + uz * t0 + oz], p1 = [A[0] + ux * t1 + ox, A[1] + uz * t1 + oz]; quad(gb, [p1[0], ya, p1[1]], [p0[0], ya, p0[1]], [p0[0], yb, p0[1]], [p1[0], yb, p1[1]], N); } continue; }
            for (let q = 0; q < cols; q++) {
              const t0 = q * pitch + (pitch - w) / 2, t1 = t0 + w;
              const p0 = [A[0] + ux * t0 + ox, A[1] + uz * t0 + oz], p1 = [A[0] + ux * t1 + ox, A[1] + uz * t1 + oz];
              // (A -> Bp runs right to left seen from outside, so the pane's corners go p1, p0)
              quad(gb, [p1[0], ya, p1[1]], [p0[0], ya, p0[1]], [p0[0], yb, p0[1]], [p1[0], yb, p1[1]], N);
              stats.windows++;
            }
          }
        }
      }
    }
    // ---- roof (and a raised part's underside)
    const UP = [0, 1, 0];
    const cap = (q, y, up) => {
      const flat = [], holes = [];
      for (const p of ring) flat.push(p[0], p[1]);
      for (const h of b.holes || []) { holes.push(flat.length / 2); for (const p of h) flat.push(p[0], p[1]); }
      const idx = earcut(flat, holes);
      for (let k = 0; k < idx.length; k += 3) {
        const P = [0, 1, 2].map((t) => [flat[idx[k + t] * 2], y, flat[idx[k + t] * 2 + 1]]);
        const cr = (P[1][0] - P[0][0]) * (P[2][2] - P[0][2]) - (P[1][2] - P[0][2]) * (P[2][0] - P[0][0]);
        if ((cr < 0) === up) tri(q, P[0], P[1], P[2], up ? UP : [0, -1, 0]); else tri(q, P[0], P[2], P[1], up ? UP : [0, -1, 0]);
      }
    };
    if (raised) cap(bucket(wallKey, wallMat), foot, false);
    if (roof === 'flat') cap(bucket(roofKey, mat(roofKey)), top, true);
    else if (roof === 'hip' || roof === 'spire') {
      // hipped (or a spire): every edge slopes up to a ridge point over the centre
      let cx = 0, cz = 0; for (const p of ring) { cx += p[0] / n; cz += p[1] / n; }
      const yr = kit ? top - PARAPET + 0.2 : top, rise = roof === 'spire' ? 14 : kit || e.mode === 'house' ? e.hipRise : taper !== 1 ? 3.0 : Math.min(3.2, 0.9 + Math.sqrt(Math.abs(area / 2)) * 0.12), apex = [cx, yr + rise, cz];
      const rb = bucket(roofKey, mat(roofKey));
      if (kit) cap(bucket('roof_tar', mat('roof_tar')), top - PARAPET, true);
      // (the windmill's cap overhangs its tapered top by a fifth)
      const tr = (p) => { const q = tp(p); return taper === 1 ? q : [tcx + (q[0] - tcx) * 1.2, tcz + (q[1] - tcz) * 1.2]; };
      if (taper !== 1) for (let k = 0; k < n; k++) {   // (the overhang's soffit, both windings: seen from below)
        const a = tp(ring[k]), c = tp(ring[(k + 1) % n]), a2 = tr(ring[k]), c2 = tr(ring[(k + 1) % n]), q = bucket(roofKey, mat(roofKey)), D = [0, -1, 0];
        quad(q, [a[0], yr, a[1]], [c[0], yr, c[1]], [c2[0], yr, c2[1]], [a2[0], yr, a2[1]], D); quad(q, [a2[0], yr, a2[1]], [c2[0], yr, c2[1]], [c[0], yr, c[1]], [a[0], yr, a[1]], D);
      }
      for (let k = 0; k < n; k++) {
        const a = tr(ring[k]), c = tr(ring[(k + 1) % n]), A = sgn > 0 ? a : c, Bp = sgn > 0 ? c : a;
        const p0 = [Bp[0], yr, Bp[1]], p1 = [A[0], yr, A[1]];
        const ux = p1[0] - p0[0], uz = p1[2] - p0[2], vx = apex[0] - p0[0], vy = apex[1] - p0[1], vz = apex[2] - p0[2];
        const nx = -uz * vy, ny = uz * vx - ux * vz, nz = ux * vy, l = Math.hypot(nx, ny, nz) || 1;
        tri(rb, p0, p1, apex, [nx / l, ny / l, nz / l]);
      }
    }
    // (the scratch arrays are shared by the sets: no copy, the meshes join them into typed arrays below)
    for (const set of sets) for (const s of scratch.values()) {
      const k = set + '|' + s.key; let q = buckets.get(k); if (!q) { q = { set, mat: s.mat, parts: [], n: 0 }; buckets.set(k, q); }
      q.parts.push(s); q.n += s.pos.length;
    }
    if (e.layer === 'far') { stats.farBuildings = (stats.farBuildings || 0) + 1; stats.farWindows = (stats.farWindows || 0) + stats.windows - w0; }
  }
  // ---- one mesh per bucket set and material
  const out = [];
  for (const q of buckets.values()) {
    const pos = new Float32Array(q.n), nor = new Float32Array(q.n), flo = new Float32Array(q.n), col = q.mat.vertexColors ? new Float32Array(q.n) : null;
    for (let i = 0, o = 0; i < q.parts.length; o += q.parts[i++].pos.length) { const r = q.parts[i]; pos.set(r.pos, o); nor.set(r.nor, o); flo.set(r.flo, o); if (col) col.set(r.col, o); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aRfFloor', new THREE.BufferAttribute(flo, 3)); if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeBoundingSphere(); g.computeBoundingBox();
    const m = new THREE.Mesh(g, q.mat); m.castShadow = !col; m.receiveShadow = !col; m.name = 'building'; m.userData.set = q.set;
    if (q.set[0] === 'K') stats.farTris = (stats.farTris || 0) + q.n / 9; else stats.tris += q.n / 9;
    out.push(m);
  }
  stats.meshes = out.length;
  return { meshes: out, stats };
}

// The old entry point: every building flat (no street data needed), always drawn, with collision.
export function buildBuildings(G, group) {
  const L = G.level;
  const plan = planBuildings(G, L, null);
  for (const e of plan) e.layer = 'always';
  const { meshes, stats } = buildFlat(G, plan, (e) => 'A' + Math.floor(e.cx / TILE) + ',' + Math.floor(e.cz / TILE));
  for (const m of meshes) group.add(m);
  addCollision(G, plan);
  return { buildings: stats.buildings, walls: plan.reduce((s, e) => s + e.b.ring.length, 0), windows: stats.windows, meshes: meshes.length };
}

// One collision wall per outline edge (a raised part from its own floor), whatever draws the building.
function addCollision(G, plan) {
  let walls = 0;
  for (const e of plan) {
    const b = e.b, ring = b.ring, n = ring.length, raised = !!e.underside && e.b.minH > 0.5;
    let s = 0; for (let k = 0; k < n; k++) { const p = ring[k], q = ring[(k + 1) % n]; s += p[0] * q[1] - q[0] * p[1]; }
    const sgn = s > 0 ? 1 : -1;
    for (let k = 0; k < n; k++) {
      const a = ring[k], c = ring[(k + 1) % n], dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz); if (len < 0.05) continue;
      G.collision.addWall({ ax: a[0], az: a[1], bx: c[0], bz: c[1], nx: sgn * dz / len, nz: -sgn * dx / len, y0: raised ? e.foot : b.base - 2, y1: e.top, tag: 'building', ref: b });
      walls++;
    }
  }
  return walls;
}

// Memory: the street field already holds about 900 MB, so the kit's meshes keep only what they draw with. World-mapped
// materials (every G.mats name) need no uv; and once a buffer is on the GPU its JS copy goes (nothing reads these
// meshes on the CPU: collision is the outline walls, the LOD never splits them, raycasts only hit vehicles).
// Smaller vertices too: normals as normalised bytes, the floor attribute and the window cards' parameters as half
// floats (a datum to 6 cm at 100 m is plenty for rain streaks; card sizes, seeds and light levels are small numbers):
// about 22 bytes a vertex instead of 40, on some 20 M vertices once every cell is built.
function lean(meshes, prefix) {
  const free = function () { this.array = null; };
  for (const m of meshes) {
    const key = m.name.startsWith(prefix) ? m.name.slice(prefix.length) : '@';
    const g = m.geometry;
    if (key[0] !== '@') g.deleteAttribute('uv');
    const n = g.attributes.normal;
    if (n && n.array instanceof Float32Array) { const a = new Int8Array(n.count * 3); for (let i = 0; i < a.length; i++) a[i] = Math.round(Math.max(-1, Math.min(1, n.array[i])) * 127); g.setAttribute('normal', new THREE.BufferAttribute(a, 3, true)); }
    for (const name of ['aRfFloor', 'c1', 'c2', 'c3']) {
      const A = g.attributes[name]; if (!A || !(A.array instanceof Float32Array)) continue;
      const k = name === 'aRfFloor' ? 3 : A.itemSize, u = new Uint16Array(A.count * k), half = THREE.DataUtils.toHalfFloat;
      for (let i = 0; i < A.count; i++) for (let c = 0; c < k; c++) u[i * k + c] = half(A.array[i * A.itemSize + c]);
      g.setAttribute(name, new THREE.Float16BufferAttribute(u, k));
    }
    for (const a of Object.values(g.attributes)) a.onUpload(free);
    g.index?.onUpload(free);
  }
}

// ---- Phase 2: the whole city --------------------------------------------------------------------------------------
export function buildBrisbaneBuildings(G, L = G.level, SD = G.streetData) {
  const T0 = performance.now(), ms = {};
  const lap = (k, t) => { ms[k] = Math.round(performance.now() - t); return performance.now(); };
  let t = T0;
  const root = new THREE.Group(); root.name = 'brisbane_buildings';
  const plan = planBuildings(G, L, SD); t = lap('plan', t);
  const lodOn = !!G.lod?.on, cells = G.lod?.cells || [];
  const cellId = (k) => cells[k]?.id ?? 'c' + k;
  // ---- flat: always-drawn buildings by 512 m tile; the kit buildings' far stand-ins twice: per cell, and merged per
  // block of BLOCK x BLOCK cells (drawn while none of the block's cells is near: a few dozen draw calls for the whole
  // skyline instead of one set of materials per cell)
  const grid = G.level.cellGrid, nx = grid?.nx || 1;
  const blockOf = (k) => (grid ? Math.floor((k % nx) / BLOCK) + ',' + Math.floor(Math.floor(k / nx) / BLOCK) : '0,0');
  for (const e of plan) {
    e.layer = e.mode === 'kit' || e.mode === 'house' ? 'far' : 'always';
    if (e.mode === 'kit' && e.capped) e.flatTop = e.shaft.y0;   // (the shaft is always drawn above it: no coplanar walls)
  }
  const flatAll = buildFlat(G, plan.filter((e) => e.mode !== 'part' && e.mode !== 'hero'), (e) => (e.layer === 'far' ? ['F' + e.cell, 'K' + blockOf(e.cell)] : 'A' + Math.floor(e.cx / (TILE * 2)) + ',' + Math.floor(e.cz / (TILE * 2))));
  const flat = { meshes: flatAll.meshes.filter((m) => m.userData.set[0] !== 'K') }, farK = { meshes: flatAll.meshes.filter((m) => m.userData.set[0] === 'K') };
  { const S = flatAll.stats; flat.stats = { buildings: S.buildings, windows: S.windows, tris: S.tris, meshes: flat.meshes.length };
    farK.stats = { buildings: S.farBuildings || 0, windows: S.farWindows || 0, tris: S.farTris || 0, meshes: farK.meshes.length }; }
  const farGroups = new Map(), blockGroups = new Map(), always = new THREE.Group(); always.name = 'bne_flat';
  for (const m of flat.meshes) {
    const s = m.userData.set;
    if (s[0] === 'F') {
      const k = Number(s.slice(1)); let g = farGroups.get(k);
      if (!g) { g = new THREE.Group(); g.name = 'bne_far@' + cellId(k); g.visible = false; farGroups.set(k, g); root.add(g); }
      g.add(m);
    } else { always.add(m); }
  }
  for (const m of farK.meshes) {
    const b = m.userData.set.slice(1); let g = blockGroups.get(b);
    if (!g) { g = new THREE.Group(); g.name = 'bne_farblock@' + b; blockGroups.set(b, g); root.add(g); }
    g.add(m);
  }
  root.add(always);
  lean(flat.meshes, '\u0000'); lean(farK.meshes, '\u0000');   // (no uv to drop: free the JS copies after upload)
  t = lap('flat', t);
  // ---- detail: the facade kit, one batch (and group) per cell
  const kit = makeKit(G, { atlas: { guard: true } });
  kit.resolve = floorsResolve(G, kit);
  const fb = makeFacadeBuilder(G, L, SD, kit);
  const hb = makeHouseBuilder(G, L, SD, kit);
  const byCell = new Map(); for (const e of plan) if (e.mode === 'kit' || e.mode === 'house') (byCell.get(e.cell) || byCell.set(e.cell, []).get(e.cell)).push(e);
  const detail = [];
  const kitStats = { tris: 0, meshes: 0, ac: 0, cells: 0, ms: 0, worstMs: 0, atlasUploads: 0 };
  let atlasState = '';
  const LS = G.render?.lightState, withLights = (fn) => (LS ? LS.with('buildings', fn, { grid: true }) : fn());
  // A cell's detail is built when it is first needed (it comes near the camera: built at once, before that frame is
  // drawn) or, before that, in the background a few milliseconds a frame, nearest cells first. Until then its far
  // stand-in is drawn. ?facsync=1 builds every cell now (benchmarks, tests that read totals).
  const jobs = new Map([...byCell].map(([k, list]) => [k, { k, list, i: 0, B: null, l0: 0, done: false, g: null, lights: [], on: true }]));
  function step(job, until) {
    if (job.done) return true;
    const t0 = performance.now();
    if (!job.B) { job.B = new Batch(); job.l0 = kit.state.lights.length; job.lights = []; job.work = 0; }
    const B = job.B;
    withLights(() => {
      while (job.i < job.list.length) {
        const e = job.list[job.i++], l0 = kit.state.lights.length;
        if (e.mode === 'house') setFloors(B, () => hb.build(e, B), [e.info.datum, e.info.f0, e.info.pitch]);
        else { const tb = performance.now(); setFloors(B, () => fb.build(e, B), [e.oy, GROUND_H, FLOOR_H]); kitStats.buildingWorst = Math.max(kitStats.buildingWorst || 0, Math.round(performance.now() - tb)); }
        // (off as collected: a cell built over several frames must not light its shops before its detail is drawn;
        // the visibility pass turns them on with the detail)
        for (let i = l0; i < kit.state.lights.length; i++) { const h = kit.state.lights[i]; h.on = false; job.lights.push(h); }
        if (until && performance.now() > until) break;
      }
    });
    if (job.i < job.list.length) { kitStats.ms += performance.now() - t0; job.work += performance.now() - t0; return false; }
    const g = new THREE.Group(); g.name = 'bne_detail@' + cellId(job.k); g.visible = false;
    kitStats.tris += B.tris();
    const tf = performance.now();
    const res = finishBatch(kit, B, g, { label: cellId(job.k), split: false });
    lean(res.meshes, 'bld_' + cellId(job.k) + '_');
    kitStats.finishWorst = Math.max(kitStats.finishWorst || 0, Math.round(performance.now() - tf));
    // The kit's glass casts no shadow (Times Square's canyons hide it), so under Brisbane's high sun a curtain-wall
    // tower threw a ladder of light through every window band across the street: its glass casts here (2-INT).
    for (const m of res.meshes) if (!m.castShadow && m.name.startsWith('bld_' + cellId(job.k) + '_glass')) m.castShadow = true;
    // (the AC entries hold their frames, which hold the batch: let both go, the meshes have what they need)
    kit.state.ac = kit.state.ac.filter((q) => q.F.B !== B); B.map.clear(); job.B = null;
    kitStats.meshes += res.meshes.length + (res.ac ? 1 : 0); if (res.ac) { kitStats.tris += res.ac.count * 12; kitStats.ac += res.ac.count; }
    for (const h of job.lights) h.on = false;   // (the visibility pass below turns them on with the detail)
    job.on = false; job.g = g; job.done = true; root.add(g); detail.push(g); kitStats.cells++;
    followSun(G, g);   // (a group finished after the caller's followSun(root) would keep its shadows at night)
    // signs drawn into the atlases after their first upload must be uploaded again (only when this cell drew any:
    // the brand, number and blade caches stop drawing once the names have all been seen)
    const st = JSON.stringify(kit.atl.stats?.() || {});
    if (st !== atlasState) { atlasState = st; kitStats.atlasUploads++; for (const k of ['@sign', '@neon']) { const m = kit.atl.materials[k]?.material; for (const t of [m?.map, m?.emissiveMap]) if (t && t.isTexture && t.image && t.image.getContext) t.needsUpdate = true; } }
    kitStats.ms += performance.now() - t0; job.work += performance.now() - t0; kitStats.worstMs = Math.max(kitStats.worstMs, Math.round(job.work));   // (a cell's whole cost: the hitch when it is built on demand)
    return true;
  }
  if (G.params?.facsync === '1') for (const job of jobs.values()) step(job);
  else {
    // the cells round the spawn now, so the first frame has them and their roof steam vents are published before fx
    // reads G.buildings.steamVents (once, at its create)
    const sp = L.spawn?.player;
    if (sp) for (const job of jobs.values()) { const c = cells[job.k]; if (c && Math.hypot(Math.max(c.minX - sp.x, sp.x - c.maxX, 0), Math.max(c.minZ - sp.z, sp.z - c.maxZ, 0)) < c.range) step(job); }
  }
  t = lap('kit', t);
  // ---- towers above the cap, raised and stacked parts
  const T = makeTowers(G);
  const SHAFT = { bne_curtain: 'glass', bne_curtain_grey: 'glass', bne_concrete70: 'modern', bne_concrete_band: 'modern', bne_render: 'modern', bne_render_deco: 'deco', bne_sandstone: 'masonry', bne_bgs: 'masonry', bne_facebrick: 'masonry', bne_brick_heritage: 'masonry' };
  const FAMILY = { glass: 'glass', concrete: 'modern', render: 'modern', stone: 'masonry', brick: 'masonry' };
  for (const e of plan) {
    if (!e.shaft) continue;
    const b = e.b, kind = e.S ? SHAFT[e.styleKey] || 'modern' : FAMILY[b.style] || 'modern';
    // the shaft takes the kit's wall colour (masonry, concrete) so the podium and the tower read as one building
    let col = null;
    if (e.P && kind !== 'glass') { const c = e.P.wall.split('|')[1]; if (c) col = lin(Number(c)); }
    // (a curtain wall with a researched glass colour: the backdrop palette's depth, ~0.3 of the daylight hex)
    const gl = hexOf(b.glass); if (kind === 'glass' && gl !== null) col = lin([16, 8, 0].reduce((a, k) => a | (Math.round(((gl >> k) & 255) * 0.3) << k), 0));
    T.add({ id: b.id, ring: b.ring, holes: b.holes, y0: e.shaft.y0, y1: e.shaft.y1, ground: e.oy ?? b.base + 0.6, kind, col, underside: !!e.underside, part: !!e.shaft.part });
  }
  const tw = T.finish(root);
  // ---- the hero landmarks (landmarks/: Grammar School, City Hall, Parliament House, the Old Windmill, Roma Street,
  // St Stephen's), drawn whole and always (their plan entries are 'hero': collision only)
  let LM = null;
  try { LM = makeLandmarks(G, L); root.add(LM.group); followSun(G, LM.group); } catch (err) { console.warn('[bne buildings] landmarks: ' + (err && err.stack || err)); }
  t = lap('landmarks', t);
  // sun shadows off at night (src/world/sunshadow.js) for everything built so far; each later cell does its own in step()
  for (const g of [always, ...farGroups.values(), ...blockGroups.values(), ...(tw.roof || []), ...detail]) followSun(G, g);
  t = lap('towers', t);
  const walls = addCollision(G, plan);
  t = lap('collision', t);
  // ---- level of detail, by the cells of level.cells (src/world/lod.js's rule: a cell is near within its range of the
  // camera, with HYST of hysteresis), managed here rather than by G.lod.track so the detail, the per-cell and the
  // per-block stand-ins switch in the same frame: a cell's detail while it is near; else its own stand-in while any
  // cell of its block is near; else the block's merged stand-in. Shop, door and roof lights follow their cell's detail.
  const used = new Set([...farGroups.keys(), ...jobs.keys()]);
  const C = [...used].map((k) => ({ k, c: cells[k], near: false, block: blockOf(k), job: jobs.get(k), far: farGroups.get(k) })).filter((q) => q.c);
  const blocks = new Map(); for (const q of C) (blocks.get(q.block) || blocks.set(q.block, []).get(q.block)).push(q);
  let first = true, warmed = !lodOn, last = null, demanded = false;
  const ON_DEMAND = Number(G.params?.facdemand ?? 8);
  const setVis = (o, v) => { if (o && o.visible !== v) o.visible = v; };
  const showDetail = (job, v) => { if (!job || !job.done) return; setVis(job.g, v); if (job.on !== v) { job.on = v; for (const h of job.lights) h.on = v; } };
  const dist = (c, p) => Math.hypot(Math.max(c.minX - p.x, p.x - c.maxX, 0), Math.max(c.minZ - p.z, p.z - c.maxZ, 0));
  function lod() {
    if (!lodOn) {
      // no cells: every building in detail (built on the first update), no stand-ins
      if (first) { for (const q of C) { if (q.job) step(q.job); setVis(q.far, false); showDetail(q.job, true); } for (const g of blockGroups.values()) setVis(g, false); }
      first = false; return;
    }
    const p = G.camera.position;
    // A cell that comes near is built on demand, but at most ON_DEMAND ms a frame (its far stand-in shows until it is
    // done): built whole in one frame it stalled for 30-200 ms (2-INT review, George St at 25 m/s). The first frame
    // and a jump of the camera (a shot, a respawn) still build whole, so that frame has its detail.
    const jump = !last || Math.hypot(p.x - last.x, p.z - last.z) > 60; last = { x: p.x, z: p.z };
    const until = first || jump ? 0 : performance.now() + ON_DEMAND;
    for (const q of C) { const d = dist(q.c, p); q.near = first ? d < q.c.range : q.near ? d < q.c.range + HYST : d < q.c.range; if (q.near && q.job && !q.job.done && (!until || performance.now() < until)) { step(q.job, until || undefined); demanded = true; } }
    first = false;
    for (const [b, list] of blocks) {
      const any = list.some((q) => q.near);
      setVis(blockGroups.get(b), !any);
      for (const q of list) { const d = q.near && q.job?.done; setVis(q.far, any && !d); showDetail(q.job, !!d); }
    }
  }
  // background: the nearest unbuilt cell, BUDGET ms a frame
  const BUDGET = Number(G.params?.facbudget ?? 6);
  let pending = [...jobs.values()].filter((j) => !j.done);
  function background() {
    if (!pending.length || !(BUDGET > 0)) return;
    const p = G.camera.position;
    pending = pending.filter((j) => !j.done);
    if (!pending.length) return;
    let best = pending[0], bd = Infinity;
    for (const j of pending) { if (j.B) { best = j; break; } const d = dist(cells[j.k] || { minX: 0, maxX: 0, minZ: 0, maxZ: 0 }, p); if (d < bd) { bd = d; best = j; } }
    step(best, performance.now() + BUDGET);
  }
  // Once, after the first frame: draw everything into a 1-pixel target, so buffers are uploaded and shaders compiled
  // before the player first comes near (the meshes' JS copies are then dropped, see lean()).
  // (split over frames: root's children (hundreds of groups) a slice per frame, so no single frame carries the ~2 s)
  let warmI = -1, warmKids = null;
  function prewarm() {
    const R = G.renderer; if (!R) { warmed = true; return; }
    if (warmI < 0) { warmKids = root.children.slice(); warmI = 0; }
    const per = Math.max(1, Math.ceil(warmKids.length / 12)), part = warmKids.slice(warmI, warmI + per); warmI += per;
    if (warmI >= warmKids.length) warmed = true;
    const rt = new THREE.WebGLRenderTarget(1, 1), prev = R.getRenderTarget(), objs = [];
    for (const k of part) k.traverse((o) => { objs.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
    try { R.setRenderTarget(rt); R.render(G.scene, G.camera); } catch (err) { console.warn('[bne buildings] prewarm: ' + (err && err.message)); }
    R.setRenderTarget(prev); for (const [o, v, f] of objs) { o.visible = v; o.frustumCulled = f; }
    rt.dispose();
  }
  const update = (dt) => {
    kit.uniforms.uTime.value += dt || 0;
    T.update();
    demanded = false;
    lod();
    if (!warmed && (G.time?.frame ?? 2) > 1) prewarm();   // (one slice a frame)
    else if (!demanded) background();   // (an on-demand build already took this frame's time)
  };
  const count = (o) => { let tris = 0, meshes = 0; o.traverse((m) => { if (!m.isMesh) return; meshes++; const g = m.geometry, n = g.index ? g.index.count / 3 : g.attributes.position.count / 3; tris += m.isInstancedMesh ? n * m.count : n; }); return { tris: Math.round(tris), meshes }; };
  // (detail counts grow as cells are built: read stats.kit after stats.pending() === 0 for totals)
  const stats = {
    buildings: plan.length, kitBuildings: plan.filter((e) => e.mode === 'kit').length, flatAlways: plan.filter((e) => e.layer === 'always' && e.mode !== 'part').length,
    capped: plan.filter((e) => e.capped).length, parts: plan.filter((e) => e.mode === 'part').length, heroes: plan.filter((e) => e.mode === 'hero').length, landmarks: LM?.stats, cellsWithKit: jobs.size, walls,
    facade: fb.stats, houses: hb.stats, flat: { ...flat.stats }, farBlocks: { groups: blockGroups.size, ...farK.stats }, towers: tw.stats, atlas: () => kit.atl.stats?.(),
    kit: kitStats, lights: () => kit.state.lights.length, steamVents: () => kit.state.steamVents.length,
    pending: () => [...jobs.values()].filter((j) => !j.done).length,
    total: () => count(root), ms: { ...ms, total: Math.round(performance.now() - T0) },
  };
  const publish = {
    steamVents: kit.state.steamVents, lights: kit.state.lights, doors: kit.state.doors, lots: [], kit,
    store: { door: new THREE.Vector3(1e6, 0, 1e6), inside: new THREE.Vector3(1e6, 0, 1e6) },
  };
  return { group: root, groups: { always, far: [...farGroups.values()], farBlocks: [...blockGroups.values()], detail, towers: tw.mesh, landmarks: LM?.group }, plan, stats, publish, update };
}
