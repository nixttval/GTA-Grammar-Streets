// Brisbane street furniture (2-FURN): lamps, utility poles and wires, signals (./signals.js), signs, name blades,
// ironwork, bus stops, bins, benches, bollards, cabinets, hydrants, and the paint and wear on the roads
// (./markings.js), all placed on the street data (./streetdata.js: KerbRuns, corners, junctions, crossings) and
// built with the shared Times Square kits (world/street/*, world/props/furniture_au.js), Australian style.
//
//   const { groups, publish, stats } = buildBrisbaneStreet(G, L, SD, opts?)
//     G   the game (G.render, G.collision, G.mats, G.lod, G.rng); L = G.level; SD = makeStreetData(G)
//     opts.only = { x, z, r }   build only what stands within r of (x, z) (for quick tests)
//     groups  [THREE.Group]  already LOD-tracked per 256 m cell (G.lod.track / splitGroup); add them to the scene
//     publish the G.street contract, the same shape the Times Square street module returns:
//       { group, lamps [{ x, y, z, light, kind, pole }], signals [S], treePits [{ x, y, z, size, hole, yaw }],
//         manholes [{ x, y, z, floorY }], drains [{ x, y, z }], poles [{ x, z, r, run, s, side }],
//         stopLines [{ x, z, heading, ax, az, bx, bz, junction, arm, kind }], crossings (SD.crossings),
//         signs [{ x, y, z, fx, fz, kinds }], obstacles [{ x, z, r, tag }] (everything standing on the footpaths),
//         signalAt(x, z, pad = 16) -> S | null, walkAt(crossing | id) -> 0 | 1 | 2 | null, signalOfCrossing(c) -> S,
//         update(dt) }
//       a signal S: { id, junction, x, y, z, r, halfX, halfZ, arms (SD junction arms), bearings, phases, phaseOf,
//         walkPhase, timing, offset, ph[], walk[], stateForArm(i), walkForArm(i), stateForHeading(h), stateFor('x'|'z'),
//         ew, ns, walkEW, walkNS (aliases of phases 0 and 1), lenses, glows, poles }
//     stats   { ms per part, counts, tris, meshes }
// Lights: lamps register in cat 'street', signals in 'signal', both as grid lights (render/lights.js), so midday
// gains turn the lamps off and the signals stay lit. Colliders stand on the local ground (y0 = base - 0.3).
import * as THREE from 'three';
import { Bufs, T, mat } from '../street/geom.js';
import { lampPole, LAMP_COLOR_LED } from '../street/lamps.js';
import { signPost } from '../street/signs.js';
import { signalKit } from '../street/signals.js';
import { manhole, drain, treePit } from '../street/ironwork.js';
import { makeIronAtlas, makeLeafAtlas } from '../street/iron_atlas.js';
import { makeAtlasAU, makeSignMaterial, makeLensMaterial } from '../street/atlas_au.js';
import { makeFurnitureAU, partsTemplate, resolveMat } from '../props/furniture_au.js';
import { Parts, xf } from '../props/kit.js';
import { kindOf } from './heights.js';
import { buildSignalsAU } from './signals.js';
import { buildMarkingsAU, buildWearAU } from './markings.js';

const PI = Math.PI;
export const MAJOR = /^(motorway|trunk|primary|secondary)(_link)?$|^busway$/;
export const ARTERIAL = /^(motorway|trunk|primary|secondary|tertiary)(_link)?$|^busway$/;
export const LOCAL = /^(residential|living_street|unclassified)$/;
const hash1 = (n) => { let h = (Math.floor(n) * 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };

// ---- materials -----------------------------------------------------------------------------------------------
// keys drawn flat on the ground (decals, paint): no shadow casting; 'ground' LOD for paint (seen from afar on the hills)
const PAINT = new Set(['paint_white', 'paint_yellow', 'paint_red']);
const FAR_RANGE = 150, NEAR_RANGE = 70, DECAL_RANGE = 55;   // m from the cell's edge (lod.js track ranges)
const DECAL = new Set(['@iron', '@tar', '@patch', '@void', '@leaves', '@tgsi', '@wear']);
const COLOR_KEYS = new Set(['@patch', '@au_lights', '@wear']);
const optsFor = (k) => (k === '@col' ? { color: true } : k[0] === '@' ? { uv: true, color: COLOR_KEYS.has(k) } : undefined);
// Small painted and plastic pieces (signal housings, bins, post boxes, marker posts, wheelie bins) share one
// vertex-coloured material, '@col', instead of a material each: a cell's furniture is then ~20 meshes, not ~45.
// (sRGB hex as the material library would take it; THREE.Color converts to the linear vertex colour)
const PAINTED = { metal_painted_black: 0x141517, metal_painted_blue: 0x1e3a66, metal_painted_red: 0x9a1f1a, metal_painted_green: 0x1f4a32,
  metal_painted_yellow: 0xd0a018, plastic_black: 0x141517, chrome: 0xb4b8bc, road_paint_white: 0xe2e0d8, metal_dark: 0x26282b, rubber: 0x101011, fabric_awning: 0x7a1a1a };
const colCache = new Map();
function paintedCol(k) {
  let c = colCache.get(k); if (c !== undefined) return c;
  const i = k.indexOf(':#'), base = i < 0 ? k : k.slice(0, i);
  c = PAINTED[base] === undefined ? null : (() => { const t = new THREE.Color(i < 0 ? PAINTED[base] : parseInt(k.slice(i + 2), 16)); return [t.r, t.g, t.b, 1]; })();
  colCache.set(k, c); return c;
}

function makeMaterials(G, au, iron) {
  const custom = new Map();
  const decal = (m, f = -2, u = -4) => { m.polygonOffset = true; m.polygonOffsetFactor = f; m.polygonOffsetUnits = u; m.userData = { ...(m.userData || {}), noCast: true }; return m; };
  custom.set('@au_signs', makeSignMaterial(au.tex));
  custom.set('@col', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.3, envMapIntensity: 0.7 }));
  custom.set('@au_lights', makeLensMaterial(au.tex));
  custom.set('@atlas_au', new THREE.MeshStandardMaterial({ map: au.tex, roughness: 0.55, metalness: 0 }));
  custom.set('@sign_back', new THREE.MeshStandardMaterial({ color: 0x7a7e80, roughness: 0.55, metalness: 0.6, envMapIntensity: 0.6 }));
  // the yellow retroreflective border on the black target boards (brighter than TS's, as Queensland's read)
  custom.set('@plate_edge', G.mats.get('metal_painted_yellow', { color: 0xc8a018 }));
  const lens = G.mats.emissive ? G.mats.emissive(0xfff0dc, 9) : new THREE.MeshStandardMaterial({ emissive: 0xfff0dc, emissiveIntensity: 9, color: 0 });
  lens.userData = { ...(lens.userData || {}), noCast: true }; custom.set('@lamp_lens', lens);
  custom.set('@iron', decal(new THREE.MeshStandardMaterial({ map: iron.map, normalMap: iron.normalMap, normalScale: new THREE.Vector2(1.6, 1.6), roughness: 0.42, metalness: 0.55, envMapIntensity: 0.7 }), -3, -8));
  // tactile ground indicators: the iron atlas' dome pad, tinted the Australian hazard yellow
  custom.set('@tgsi', decal(new THREE.MeshStandardMaterial({ map: iron.map, normalMap: iron.normalMap, color: 0xf0c030, roughness: 0.5, metalness: 0, envMapIntensity: 0.5 }), -3, -8));
  custom.set('@tar', decal(new THREE.MeshStandardMaterial({ color: 0x070708, roughness: 0.25, metalness: 0, envMapIntensity: 0.8 }), -2, -6));
  const patch = decal(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, roughness: 0.4, metalness: 0, envMapIntensity: 0.6 }), -1, -3);
  patch.userData.renderOrder = -10; custom.set('@patch', patch);
  const wear = decal(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, roughness: 0.62, metalness: 0, envMapIntensity: 0.4 }), -1, -3);
  wear.userData.renderOrder = -10; custom.set('@wear', wear);
  custom.set('@leaves', decal(new THREE.MeshStandardMaterial({ map: makeLeafAtlas().map, alphaTest: 0.5, roughness: 0.4, metalness: 0, envMapIntensity: 0.6 }), -3, -8));
  custom.set('@void', decal(new THREE.MeshBasicMaterial({ color: 0x030303 }), -2, -4));
  // paint: own colour variants (so nothing a Times Square material carries changes), biased toward the camera
  const paint = (name, color) => { const m = G.mats.get(name, { color }); if (!m.polygonOffset) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -6; } return m; };
  custom.set('paint_white', paint('road_paint_white', 0xf0eee6));
  custom.set('paint_yellow', paint('road_paint_yellow', 0xe0b020));
  custom.set('paint_red', paint('road_paint_white', 0x8c2a22));     // bus-only lanes: red surfacing
  const pages = () => { for (let i = 0; i < au.pages.length; i++) if (!custom.has('@au_names' + i)) custom.set('@au_names' + i, makeSignMaterial(au.pages[i].tex)); };
  const resolve = (k) => { if (k.startsWith('@au_names')) pages(); return custom.get(k) || resolveMat(G, k, {}); };
  return { custom, resolve };
}

// ---- per-cell buffers ------------------------------------------------------------------------------------------
// Every kit draws into ctx.B; this router hands it the buffers of the LOD cell last named by at(x, z), so each cell's
// furniture is its own set of meshes (tracked to the cell), and nothing city-wide is ever split afterwards. Keys in
// `global` (the signal lenses: the plan recolours them by vertex range) go to one set for the whole map.
function makeRouter(G, global) {
  const cells = new Map(), glob = new Bufs(); let cur = 0;
  const lod = G.lod && G.lod.on ? G.lod : null;
  const R = {
    cells, glob,
    // far: tall things seen from a distance (poles, signals, lamps, wires) go to the cell's far layer, drawn out to
    // the cell's full range; everything else to its near layer, drawn only close by (see FAR_RANGE / NEAR_RANGE)
    at(x, z, far = false) { cur = (lod ? lod.cellAt(x, z) : 0) * 2 + (far ? 1 : 0); return R; },
    get(name, opts) {
      if (global.has(name)) return glob.get(name, opts ?? optsFor(name));
      let b = cells.get(cur); if (!b) cells.set(cur, (b = new Bufs()));
      const col = paintedCol(name);
      if (col) { const cb = b.get('@col', { color: true }); cb.col = col; return cb; }    // (the caller draws at once: col holds)
      return b.get(name, opts ?? optsFor(name));
    },
  };
  return R;
}

// a spatial hash of things standing on the footpath (poles, posts, bins), for clearances
function makeTaken(cell = 6) {
  const m = new Map(), key = (i, j) => i * 131071 + j;
  const T_ = {
    list: [],
    add(x, z, r = 0.3, o = {}) { const p = { x, z, r, ...o }; const k = key(Math.floor(x / cell), Math.floor(z / cell)); let l = m.get(k); if (!l) m.set(k, (l = [])); l.push(p); T_.list.push(p); return p; },
    push(p) { return T_.add(p.x, p.z, p.r ?? 0.12, p); },       // (the kits push { x, z } to ctx.taken)
    // nearest within reach, optionally of one tag
    near(x, z, reach, tag) {
      let best = null, bd = reach;
      for (let i = Math.floor((x - reach) / cell); i <= Math.floor((x + reach) / cell); i++) for (let j = Math.floor((z - reach) / cell); j <= Math.floor((z + reach) / cell); j++) {
        const l = m.get(key(i, j)); if (!l) continue;
        for (const p of l) { if (tag && p.tag !== tag) continue; const d = Math.hypot(p.x - x, p.z - z) - p.r; if (d < bd) { bd = d; best = p; } }
      }
      return best;
    },
    free(x, z, r, pad = 0.4) { return !T_.near(x, z, r + pad); },
  };
  return T_;
}

// ---- Parts of our own (Brisbane pieces the AU kit has not got) ----------------------------------------------------
function makeKitBNE(FA) {
  const K = {};
  // Timber power pole (Spring Hill, Petrie Terrace): HV crossarm toward the road (local +Z) with four pin insulators,
  // the LV aerial bundle lower down, and on every other pole a street-light bracket with a flat LED head.
  // Wire attach points (local) in K.WIRES.
  K.WIRES = [[0, 10.42, -0.95], [0, 10.42, -0.32], [0, 10.42, 0.32], [0, 10.42, 0.95]];
  K.LV = [0.16, 8.95, 0.0];
  K.LAMP = [0, 7.65, 2.05];         // the light under the bracket's head
  K.utilityPole = (lamp) => {
    const P = new Parts(), W = 'wood_dark:#4a3b2c';
    P.cyl(W, 0.12, 0.165, 11.0, 9, 0, 5.5, 0);
    P.cyl('metal_galvanized', 0.17, 0.17, 0.5, 9, 0, 0.25, 0, 0, 0, 0, true);                     // steel ground sleeve
    P.box(W, 0.11, 0.12, 2.5, 0, 10.2, 0.06);                                                        // HV crossarm
    for (const s of [-1, 1]) P.rod('metal_galvanized', [0.05, 10.18, s * 0.75], [0.05, 9.55, 0.02], 0.012, 4);   // arm braces
    for (const [, y, z] of K.WIRES) { P.cyl('metal_galvanized', 0.012, 0.012, 0.12, 4, 0, y - 0.16, z); P.cyl('metal_galvanized', 0.03, 0.055, 0.14, 7, 0, y - 0.05, z); }
    P.box('metal_galvanized', 0.08, 0.16, 0.14, 0.12, 8.95, 0.0);                                    // LV bundle clamp
    P.cyl('metal_galvanized', 0.03, 0.03, 2.6, 5, -0.17, 1.3 + 0.5, 0);                              // earth/riser
    P.box('metal_galvanized', 0.09, 0.12, 0.006, 0, 2.2, 0.162);                                    // pole number tag
    if (lamp) {
      P.tube('metal_galvanized', [[0, 7.25, 0.12], [0, 7.75, 0.6], [0, 7.98, 1.3], [0, 8.0, 1.75]], 0.035, 6, 10);
      P.rod('metal_galvanized', [0, 6.85, 0.13], [0, 7.62, 0.7], 0.016, 4);
      P.box('metal_galvanized', 0.26, 0.07, 0.6, 0, 7.82, 2.02, 0.05);
      P.box('metal_galvanized', 0.2, 0.03, 0.44, 0, 7.865, 2.02, 0.05);
      P.box('@lamp_lens', 0.2, 0.012, 0.4, 0, 7.775, 2.04, 0.05);
    }
    return P;
  };
  // Bus shelter: glass back and ends, a thin cantilevered roof, a perch bench, a lit panel at the downstream end.
  // Open toward +Z (the road), 3.6 m long.
  K.shelter = () => {
    const P = new Parts(), fr = 'metal_painted_black';
    for (const x of [-1.75, 0, 1.75]) { P.box(fr, 0.08, 2.55, 0.08, x, 1.275, -0.62); P.box(fr, 0.2, 0.02, 0.2, x, 0.01, -0.62); }
    P.box(fr, 3.7, 0.1, 0.08, 0, 2.55, -0.62);
    P.box('aluminium', 3.8, 0.06, 1.7, 0, 2.62, 0.18, -0.06);                                           // roof, falling to the back
    P.box(fr, 3.8, 0.12, 0.04, 0, 2.66, 1.02, -0.06);                                                   // fascia over the kerb
    P.box('glass_storefront', 3.4, 2.0, 0.012, 0, 1.2, -0.62);
    P.box('road_paint_white', 3.3, 0.05, 0.016, 0, 1.45, -0.61);                                        // manifestation strip
    P.box(fr, 0.06, 2.4, 0.06, -1.75, 1.2, 0.2); P.box('glass_storefront', 0.012, 2.0, 0.8, -1.75, 1.2, -0.2);   // upstream end screen
    // downstream end: an illuminated panel (a blank case: no adverts, no brands)
    P.box(fr, 0.16, 1.9, 1.3, 1.82, 1.2, -0.02); P.box('emissive_cool', 0.012, 1.7, 1.12, 1.905, 1.2, -0.02); P.box('emissive_cool', 0.012, 1.7, 1.12, 1.735, 1.2, -0.02);
    P.box('aluminium', 2.2, 0.04, 0.32, -0.55, 0.5, -0.4); P.box('aluminium', 2.2, 0.16, 0.025, -0.55, 0.78, -0.57, -0.15);
    for (const x of [-1.5, -0.55, 0.4]) P.box(fr, 0.05, 0.5, 0.05, x, 0.25, -0.45);
    aqFA(FA, P, 'au_timetable', 0.32, 0.64, -1.2, 1.5, -0.603);
    return P;
  };
  // Footpath bench: aluminium slats on black cast legs, with a back.
  K.bench = () => {
    const P = new Parts(), leg = 'metal_painted_black';
    for (const x of [-0.78, 0.78]) {
      P.box(leg, 0.06, 0.44, 0.06, x, 0.22, 0.18); P.box(leg, 0.06, 0.84, 0.06, x, 0.42, -0.22, 0.12);
      P.box(leg, 0.05, 0.05, 0.52, x, 0.43, -0.02); P.box(leg, 0.12, 0.012, 0.12, x, 0.006, 0.18); P.box(leg, 0.12, 0.012, 0.12, x, 0.006, -0.25);
      P.box(leg, 0.05, 0.04, 0.4, x, 0.64, 0.0);                                                       // arm rest
    }
    for (let i = 0; i < 5; i++) P.box('aluminium', 1.72, 0.03, 0.075, 0, 0.465, -0.2 + i * 0.09);
    for (let i = 0; i < 3; i++) P.box('aluminium', 1.72, 0.075, 0.025, 0, 0.6 + i * 0.1, -0.25 - i * 0.025, -0.25);
    return P;
  };
  // Signal controller cabinet (grey, louvred), on a concrete plinth; door toward +Z.
  K.cabinet = (tall = 1.45) => {
    const P = new Parts(), c = 'metal_galvanized';
    P.box('concrete_dirty', 1.0, 0.1, 0.64, 0, 0.05, 0);
    P.box(c, 0.86, tall, 0.5, 0, 0.1 + tall / 2, 0); P.box(c, 0.92, 0.05, 0.56, 0, 0.12 + tall, 0, 0.08);
    P.box(c, 0.82, tall - 0.12, 0.012, 0, 0.1 + tall / 2, 0.256);
    for (let i = 0; i < 5; i++) P.box('metal_dark', 0.5, 0.012, 0.01, 0, 0.3 + i * 0.05, 0.263);
    P.box('metal_dark', 0.03, 0.12, 0.03, 0.33, 0.85, 0.27);
    P.box('road_paint_white', 0.18, 0.08, 0.004, -0.25, tall - 0.05, 0.263);
    return P;
  };
  // Telecom / power pillar: a short squat box (low fence-line cabinets of the suburbs).
  K.pillar = () => { const P = new Parts(); P.box('plastic_black:#3f4a3c', 0.38, 0.9, 0.3, 0, 0.45, 0); P.box('plastic_black:#3f4a3c', 0.42, 0.05, 0.34, 0, 0.92, 0); return P; };
  // Galvanised hoop bike rack: two hoops in a row.
  K.bikeRack = () => { const P = new Parts(); for (const x of [-0.45, 0.45]) P.tube('metal_galvanized', [[x, 0, -0.35], [x, 0.7, -0.35], [x, 0.84, -0.2], [x, 0.84, 0.2], [x, 0.7, 0.35], [x, 0, 0.35]], 0.024, 6, 14); return P; };
  // Drinking fountain: a steel pedestal with a bowl.
  K.bubbler = () => { const P = new Parts(); P.cyl('metal_galvanized', 0.1, 0.13, 0.85, 10, 0, 0.425, 0); P.cyl('chrome', 0.2, 0.13, 0.1, 12, 0, 0.9, 0); P.cyl('chrome', 0.015, 0.015, 0.08, 5, 0.05, 0.98, 0); P.box('concrete_dirty', 0.6, 0.04, 0.6, 0, 0.02, 0); return P; };
  // Bollards: galvanised post with a reflective band; concrete cylinder in the CBD malls.
  K.bollard = (concrete) => {
    const P = new Parts();
    if (concrete) { P.cyl('concrete_dirty', 0.17, 0.19, 0.85, 12, 0, 0.425, 0); P.cyl('concrete_dirty', 0.13, 0.17, 0.08, 12, 0, 0.89, 0); }
    else { P.cyl('metal_galvanized', 0.055, 0.055, 1.0, 10, 0, 0.5, 0); P.cyl('metal_galvanized', 0.065, 0.055, 0.04, 10, 0, 1.0, 0); P.cyl('metal_painted_yellow', 0.0565, 0.0565, 0.1, 10, 0, 0.86, 0, 0, 0, 0, true); }
    return P;
  };
  // Pay-and-display parking machine: a grey pillar, a dark screen and keypad toward +Z, a small solar panel on top.
  K.payStation = () => {
    const P = new Parts(), c = 'metal_galvanized';
    P.box('concrete_dirty', 0.5, 0.05, 0.4, 0, 0.025, 0);
    P.box(c, 0.34, 1.45, 0.26, 0, 0.775, 0); P.box(c, 0.38, 0.06, 0.3, 0, 1.53, 0);
    P.box('glass_dark', 0.2, 0.14, 0.01, 0, 1.25, 0.131); P.box('metal_dark', 0.16, 0.16, 0.012, 0, 1.03, 0.131);
    P.box('metal_painted_blue', 0.3, 0.07, 0.006, 0, 1.43, 0.132); P.box('metal_dark', 0.1, 0.03, 0.02, 0, 0.82, 0.135);
    P.box('glass_dark', 0.36, 0.015, 0.26, 0, 1.6, -0.02, -0.35);
    return P;
  };
  // Cafe setting: a round aluminium table, two chairs, sometimes a market umbrella (colour hex) over it.
  K.cafe = (umbrella) => {
    const P = new Parts(), al = 'aluminium';
    P.cyl(al, 0.36, 0.36, 0.025, 16, 0, 0.74, 0); P.cyl(al, 0.025, 0.025, 0.72, 6, 0, 0.37, 0); P.cyl(al, 0.22, 0.24, 0.02, 12, 0, 0.01, 0);
    for (const s of [-1, 1]) {
      const z = s * 0.62, ry = s > 0 ? 0 : Math.PI, bz = z + s * 0.2;
      P.box('metal_painted_black', 0.42, 0.03, 0.4, 0, 0.46, z);
      P.box('metal_painted_black', 0.42, 0.36, 0.025, 0, 0.66, bz, s * 0.12);
      for (const [lx, lz] of [[-0.18, -0.17], [0.18, -0.17], [-0.18, 0.17], [0.18, 0.17]]) P.cyl(al, 0.012, 0.012, 0.46, 5, lx, 0.23, z + lz);
      void ry;
    }
    if (umbrella) {
      P.cyl(al, 0.02, 0.02, 2.3, 6, 0, 1.15, 0);
      P.cyl('fabric_awning:#' + umbrella.toString(16).padStart(6, '0'), 0.04, 1.25, 0.42, 8, 0, 2.2, 0, 0, Math.PI / 8, 0, true);
    }
    return P;
  };
  // Chalk A-frame sign board, its faces toward +-X (along the footpath).
  K.aFrame = () => {
    const P = new Parts();
    for (const s of [-1, 1]) { P.box('metal_painted_black:#2b2b2a', 0.02, 0.95, 0.6, s * 0.14, 0.47, 0, 0, 0, s * 0.16); P.box('metal_painted_black:#3c3f3a', 0.006, 0.7, 0.48, s * 0.163, 0.52, 0, 0, 0, s * 0.16); }
    return P;
  };
  // Payphone-style info kiosk post (generic: no operator marks).
  K.phone = () => { const P = new Parts(); P.box('metal_painted_blue:#2b4a6a', 0.7, 2.1, 0.12, 0, 1.05, -0.2); P.box('metal_dark', 0.5, 0.7, 0.2, 0, 1.2, -0.06); P.box('aluminium', 0.74, 0.06, 0.5, 0, 2.12, -0.05); return P; };
  return K;
}
function aqFA(FA, P, name, w, h, x, y, z) { if (FA._atlas) P.add('@atlas_au', FA._atlas.quad(name, w, h), xf(x, y, z)); }

// ===================================================================================================================
export function buildBrisbaneStreet(G, L, SD, opts = {}) {
  const t0 = performance.now(), ms = {};
  const time = (label, fn) => { const t = performance.now(); try { return fn(); } catch (e) { console.error('[bne street] ' + label + ' failed: ' + (e && e.stack || e)); return null; } finally { ms[label] = Math.round(performance.now() - t); } };
  const rng = G.rng.fork('bne_street');
  const only = opts.only, inArea = only ? (x, z) => Math.hypot(x - only.x, z - only.z) <= only.r : () => true;

  // atlases: the AU regulatory page, and every road name on the blade pages up front (so the page count, and the
  // page materials, are known before anything draws)
  const names = [...new Set(SD.roads.map((r) => r.name).filter(Boolean))].sort();
  const au = makeAtlasAU({ names });
  const iron = makeIronAtlas();
  const M = makeMaterials(G, au, iron);
  const B = makeRouter(G, new Set(['@au_lights']));
  const FA = makeFurnitureAU({ atlas: au, key: '@atlas_au' }); FA._atlas = au;
  const KB = makeKitBNE(FA);
  const taken = makeTaken();
  const ctx = {
    G, L, SD, rng, B, au, iron, atlas: { uv: au.uv }, FA, KB, taken, inArea, opts,
    lamps: [], signals: [], signs: [], treePits: [], crossingWalk: new Map(), manholes: [], drains: [], poles: [], stopLines: [], updaters: [], meshes: {},
    counts: {}, instanced: [],
    count(k, n = 1) { ctx.counts[k] = (ctx.counts[k] || 0) + n; },
    circle(x, z, r, y, h, tag = 'prop') { if (r > 0) G.collision.addCircle({ x, z, r, y0: y - 0.3, y1: y + h, tag }); },
  };
  ctx.kit = signalKit(ctx, { uv: au.uv, lights: '@au_lights', signs: '@au_signs', back: '@sign_back', border: '@plate_edge', hand: 'au_stand', walk: 'au_walk', plaque: 'au_button', cat: 'signal' });
  ctx.taken = taken;
  // what lies in the way of a footpath item: the walk mask, other items, OSM trees, crossings' kerb ends, bus stops
  const trees = makeTaken(8); for (const t of L.map.trees) trees.add(t[0], t[1], 0.35);
  ctx.trees = trees;
  // building footprints (ground-level ones: a part raised on columns over the footpath does not count), 32 m buckets
  const bgrid = new Map(), BG = 32;
  for (const b of L.map.buildings) {
    if (!b.ring || b.ring.length < 3 || (b.minH || 0) > 2) continue;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const [x, z] of b.ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let i = Math.floor(x0 / BG); i <= Math.floor(x1 / BG); i++) for (let j = Math.floor(z0 / BG); j <= Math.floor(z1 / BG); j++) { const k = i * 65536 + j; (bgrid.get(k) || bgrid.set(k, []).get(k)).push(b.ring); }
  }
  const inRing = (x, z, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
  ctx.inBuilding = (x, z) => (bgrid.get(Math.floor(x / BG) * 65536 + Math.floor(z / BG)) || []).some((r) => inRing(x, z, r));
  ctx.onWalk = (x, z) => L.maskAt(x, z) === 2 && !ctx.inBuilding(x, z);
  ctx.nearCrossing = (x, z, pad = 1.2) => SD.crossingsNear(x, z, 30).some((c) => { const dx = c.bx - c.ax, dz = c.bz - c.az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - c.ax) * dx + (z - c.az) * dz) / l2)); return Math.hypot(x - c.ax - dx * t, z - c.az - dz * t) < c.width / 2 + pad; });
  ctx.nearStop = (x, z, pad = 4) => SD.busStopsNear(x, z, pad).length > 0;
  const sp = L.spawn || {};
  const keepClear = [sp.player, sp.police, sp.release].filter((p) => p && Number.isFinite(p.x));
  ctx.clearOfSpawn = (x, z) => keepClear.every((p) => Math.hypot(p.x - x, p.z - z) > 3.5);
  // L80: the touchdown of a deck ramp (L.rampZones from rexpy.rampEndZones): no furniture within 2 m behind to 17 m beyond the ramp end, inside its half width, so the drivable route past the end is not blocked by a pole
  ctx.inRampZone = (x, z) => (L.rampZones || []).some((e) => { const dx = x - e.x, dz = z - e.z, a = dx * e.tx + dz * e.tz, t = dx * -e.tz + dz * e.tx; return a > -2 && a < 17 && Math.abs(t) < e.half; });
  // a spot on a kerb run for an item of radius r: tries s, then nudges along the kerb; null if nothing fits
  ctx.spot = (run, s, inset, r, o = {}) => {
    const lo = o.lo ?? (run.startCorner >= 0 ? 3 : 0.5), hi = o.hi ?? run.len - (run.endCorner >= 0 ? 3 : 0.5);
    for (const ds of o.tries || [0, 1.4, -1.4, 2.8, -2.8, 4.2, -4.2]) {
      const v = s + ds; if (v < lo || v > hi) continue;
      const p = run.at(v, inset);
      if (!inArea(p.x, p.z) || !ctx.onWalk(p.x, p.z) || !ctx.clearOfSpawn(p.x, p.z)) continue;
      if (ctx.inRampZone(p.x, p.z)) continue;
      if (!taken.free(p.x, p.z, r, o.pad ?? 0.5)) continue;
      if (o.trees !== false && trees.near(p.x, p.z, r + (o.treePad ?? 1.2))) continue;
      if (o.crossing !== false && ctx.nearCrossing(p.x, p.z, o.crossPad ?? 1.0)) continue;
      if (o.busStop !== false && ctx.nearStop(p.x, p.z, o.stopPad ?? 4)) continue;
      p.s = v; return p;
    }
    return null;
  };
  // Parts baked into the cell buffers (one merged template per piece type)
  const tpls = new Map();
  ctx.bake = (name, make, x, y, z, heading = 0, s = 1) => {
    let t = tpls.get(name); if (!t) tpls.set(name, (t = partsTemplate(make())));
    const m = xf(x, y, z, 0, heading, 0, s); B.at(x, z);
    for (const { mat: k, geo } of t) B.get(k).addGeo(geo, m);
    ctx.count(name);
  };
  // instanced pieces (lamp columns, power poles): template parts [{ key, geo }] and a matrix per placement
  ctx.instance = (name, parts) => { const e = { name, parts, mats: [] }; ctx.instanced.push(e); return e; };

  const LS = G.render?.lightState;
  const withCat = (cat, fn) => (LS && LS.with ? LS.with(cat, fn, { grid: true }) : fn());

  time('signals', () => withCat('signal', () => buildSignalsAU(ctx)));
  time('lamps', () => withCat('street', () => buildLamps(ctx)));
  time('signs', () => buildSigns(ctx));
  time('furniture', () => buildFurniture(ctx));
  time('dining', () => buildDining(ctx));
  time('ironwork', () => buildIronwork(ctx));
  time('markings', () => buildMarkingsAU(ctx));
  time('wear', () => buildWearAU(ctx));

  // ---- meshes ----------------------------------------------------------------------------------------------------
  const groups = [];
  const ground = new THREE.Group(); ground.name = 'bne_street_ground';
  const detail = new THREE.Group(); detail.name = 'bne_street_detail';
  const inst = new THREE.Group(); inst.name = 'bne_street_instanced';
  let tris = 0, meshes = 0;
  const lod = G.lod && G.lod.on ? G.lod : null;
  const mk = (buf, k) => {
    const m = M.resolve(k); if (!m) { console.warn('[bne street] no material for ' + k); return null; }
    const mesh = new THREE.Mesh(buf.build(), m);
    const flat = PAINT.has(k) || DECAL.has(k);
    mesh.name = 'bne_street:' + k; mesh.userData.streetKey = k;
    mesh.castShadow = !flat && !(m.userData && m.userData.noCast); mesh.receiveShadow = !(m.userData && m.userData.noShadow);
    if (m.userData && m.userData.renderOrder) mesh.renderOrder = m.userData.renderOrder;
    tris += buf.tris; meshes++;
    return mesh;
  };
  time('build meshes', () => {
    for (const [slot, bufs] of B.cells) for (const [k, buf] of bufs.map) {
      if (!buf.count) continue;
      const mesh = mk(buf, k); if (!mesh) continue;
      const g = PAINT.has(k) ? ground : detail; g.add(mesh);
      // paint is drawn at any distance (split only for culling); the tall things out to the cell's range, the small
      // ones and the decals only near (a 256 m cell's detail shows while the camera is within range of its edge)
      const cell = slot >> 1, far = slot & 1;
      // (paint too, out to the cell's full range: drawn at any distance it was 55-82 meshes and 0.1-0.2 M triangles in
      // every view, and lane lines past ~150 m from a cell's edge are under a pixel wide anyway; fix round 1)
      if (lod) lod.track(mesh, cell, 'detail', DECAL.has(k) ? DECAL_RANGE : far || PAINT.has(k) ? FAR_RANGE : NEAR_RANGE);
    }
    for (const [k, buf] of B.glob.map) {
      if (!buf.count) continue;
      const mesh = mk(buf, k); if (!mesh) continue;
      detail.add(mesh); ctx.meshes[k] = mesh;      // (the lens mesh stays whole and always drawn: the plan recolours it)
    }
    const m4 = new THREE.Matrix4();
    for (const e of ctx.instanced) {
      if (!e.mats.length) continue;
      for (const { key, geo } of e.parts) {
        const m = M.resolve(key); if (!m) continue;
        const im = new THREE.InstancedMesh(geo, m, e.mats.length);
        e.mats.forEach((x, i) => im.setMatrixAt(i, x)); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
        im.name = 'bne_' + e.name + ':' + key; im.castShadow = !(m.userData && m.userData.noCast); im.receiveShadow = true;
        inst.add(im); tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3 * e.mats.length;
      }
      void m4;
    }
    if (lod) lod.splitGroup(inst, () => 'detail', FAR_RANGE);
    meshes += inst.children.length;
  });
  ctx.lensMesh = ctx.meshes['@au_lights'] || null;
  // the JS-array buffers are copied into the geometries now: let them go (the signal plan's closure keeps ctx alive)
  B.cells.clear(); B.glob.map.clear(); tpls.clear(); ctx.instanced.length = 0;
  groups.push(ground, detail, inst);
  // one plan step so the lenses are lit before the first frame
  for (const u of ctx.updaters) { try { u(0); } catch (e) { console.error('[bne street] first update failed: ' + (e && e.stack || e)); } }

  const signals = ctx.signals;
  const publish = {
    group: detail, groups, lamps: ctx.lamps, signals, treePits: ctx.treePits, manholes: ctx.manholes, drains: ctx.drains,
    poles: ctx.poles, stopLines: ctx.stopLines, crossings: SD.crossings, tris,
    signs: ctx.signs,                                       // [{ x, y, z, fx, fz, kinds }] sign posts and the way they face
    obstacles: taken.list,                                  // [{ x, z, r, tag }] everything standing on the footpaths
    // per approach: heads seen by the traffic entering from each arm (signal S.armHeads), for checks
    signalAt(x, z, pad = 16) { let best = null, bd = Infinity; for (const S of signals) { const d = Math.hypot(x - S.x, z - S.z); if (d <= S.r + pad && d < bd) { bd = d; best = S; } } return best; },
    // the walk state of a signal crossing (an SD crossing or its id): 0 don't walk, 1 walk, 2 flashing; null when the
    // crossing has no signals (the walker gives way)
    walkAt(c) { const e = ctx.crossingWalk.get(c && c.id !== undefined ? c.id : c); return e ? e.S.walk[e.phase] : null; },
    signalOfCrossing(c) { const e = ctx.crossingWalk.get(c && c.id !== undefined ? c.id : c); return e ? e.S : null; },
    update(dt = 1 / 60) { for (const u of ctx.updaters) u(dt); },
  };
  ms.total = Math.round(performance.now() - t0);
  const stats = { ms, tris: Math.round(tris), meshes, counts: ctx.counts, lamps: ctx.lamps.length, signals: signals.length, treePits: ctx.treePits.length, manholes: ctx.manholes.length, drains: ctx.drains.length, namePages: au.pages.length };
  return { groups, publish, stats };
}

// ===================================================================================================================
// Lamps: an LED roadway light on a galvanised column every ~30 m along both kerbs of the arterials (staggered), every
// ~42 m along one kerb of a local street; in the old suburbs (everywhere but the CBD) a local street's lights hang
// from the power poles instead, which carry the wires. OSM lamps stand where they are mapped. Instanced: one column
// template per size, a managed spot light per lamp (cat 'street', grid).
const LAMP_V = {
  // (a little brighter than TS's 560 / 32: the heads stand a metre higher and 30-40 m apart, not 27)
  major: { h: 8.4, reach: 2.6, intensity: 760, distance: 38, halo: 1.5 },
  minor: { h: 6.0, reach: 1.5, intensity: 460, distance: 28, halo: 1.2 },
};
function lampTemplate(v) {
  const B = new Bufs(), lights = [];
  const shim = { G: { render: { addLight: (o) => { lights.push(o); return { pos: new THREE.Vector3(...o.pos), color: new THREE.Color(o.color) }; } }, collision: { addCircle() {} } }, B, lamps: [] };
  lampPole(shim, 0, 0, 0, 0, 1, { style: 'au', h: v.h, reach: v.reach, collide: false, light: { head: 'flat', color: LAMP_COLOR_LED } });
  return { parts: [...B.map].filter(([, b]) => b.count).map(([key, b]) => ({ key, geo: b.build() })), light: lights[0] };
}
function addLamp(ctx, x, y, z, heading, v, lightLocal, kind = 'street', pole = null) {
  const s = Math.sin(heading), c = Math.cos(heading), [lx, ly, lz] = lightLocal;
  const px = x + lx * c + lz * s, pz = z - lx * s + lz * c, py = y + ly;
  const light = ctx.G.render.addLight({ type: 'spot', pos: [px, py, pz], dir: [s * 0.12, -1, c * 0.12], color: LAMP_COLOR_LED, intensity: v.intensity, distance: v.distance,
    angle: 1.2, penumbra: 0.9, halo: true, haloSize: v.halo, cat: 'street', grid: true });
  const rec = { x: px, y: py, z: pz, light, kind, pole: pole || [x, z] };
  ctx.lamps.push(rec);
  return rec;
}

function buildLamps(ctx) {
  const { SD, L, taken, KB } = ctx;
  const T = { major: lampTemplate(LAMP_V.major), minor: lampTemplate(LAMP_V.minor) };
  const I = { major: ctx.instance('lamp_major', T.major.parts), minor: ctx.instance('lamp_minor', T.minor.parts) };
  const upParts = (lamp) => partsTemplate(KB.utilityPole(lamp)).map(({ mat: key, geo }) => ({ key, geo }));
  const U = { lamp: ctx.instance('power_pole_lamp', upParts(true)), bare: ctx.instance('power_pole', upParts(false)) };
  const place = (kind, p, heading, run, s) => {
    const v = LAMP_V[kind], y = ctx.SD.baseY(p.x, p.z, 0.2, 'walk') - 0.02, t = T[kind].light;
    I[kind].mats.push(xf(p.x, y, p.z, 0, heading));
    addLamp(ctx, p.x, y, p.z, heading, v, [t.pos[0], t.pos[1], t.pos[2]]);
    taken.add(p.x, p.z, 0.25, { tag: 'lamp' });
    ctx.poles.push({ x: p.x, z: p.z, r: 0.2, run: run ? run.id : -1, s, side: run ? run.side : '', kind: 'lamp' });
    ctx.G.collision.addCircle({ x: p.x, z: p.z, r: 0.18, y0: y - 0.3, y1: y + v.h + 1.6, tag: 'pole' });
    ctx.count('lamp_' + kind);
  };
  const insetOf = (run) => Math.max(0.35, Math.min(0.6, (run.walkW || 1.5) * 0.4));
  // OSM lamps first, where mapped
  for (const f of ctx.L.furniture || L.map.furniture) {
    if (f.kind !== 'lamp' || !ctx.inArea(f.x, f.z)) continue;
    const h = SD.nearestRun(f.x, f.z, 6); if (!h) continue;
    const run = h.run, kind = MAJOR.test(run.cls) || run.cls === 'tertiary' ? 'major' : 'minor';
    const p = ctx.spot(run, h.s, insetOf(run), 0.2, { trees: false, pad: 0.3 }); if (!p) continue;
    place(kind, p, p.heading, run, p.s);
  }
  // power-pole streets: local streets and tertiary roads outside the CBD
  const powered = (run) => run.district !== 'cbd' && (LOCAL.test(run.cls) || run.cls === 'tertiary');
  // the side the line runs on: one per street (by name, so it does not swap at every OSM way), seen along the street's
  // own general direction (sides are relative to each way's pts, which may run either way)
  const nameHash = (s) => { let h = 7; for (const c of String(s || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return hash1(h); };
  const ends = [];
  const lineSide = (run) => {
    const p = L.roads[run.ri]?.pts; if (!p) return 'L';
    const fwd = (p[p.length - 1][0] - p[0][0]) + (p[p.length - 1][1] - p[0][1]) >= 0;    // the way runs east/south-ish
    const want = nameHash(run.name || run.ri) < 0.5;
    return want === fwd ? 'L' : 'R';
  };
  for (const run of SD.runs) {
    if (run.ri < 0 || run.len < 10 || /service|motorway/.test(run.cls) && !/link/.test(run.cls)) continue;
    if (/^(service|footway|pedestrian|track)$/.test(run.cls)) continue;
    const art = ARTERIAL.test(run.cls), pw = powered(run);
    if (!art && !LOCAL.test(run.cls)) continue;
    if ((LOCAL.test(run.cls) || pw) && run.side !== lineSide(run)) continue;    // one side only
    const kind = MAJOR.test(run.cls) ? 'major' : run.cls === 'tertiary' && !pw ? 'major' : 'minor';
    const step = pw ? 40 : run.district === 'cbd' && art ? 25 : MAJOR.test(run.cls) ? 30 : art ? 34 : 42;
    const lo = run.startCorner >= 0 ? 4 : 2, hi = run.len - (run.endCorner >= 0 ? 4 : 2);
    if (hi - lo < 6) continue;
    const n = Math.max(1, Math.round((hi - lo) / step));
    const phase = run.side === 'R' && !pw ? 0.5 : 0;
    const prev = [];
    for (let i = 0; i <= n; i++) {
      const s0 = lo + (hi - lo) * Math.min(1, (i + phase) / n);
      const at = run.at(s0, 0);
      if (taken.near(at.x, at.z, step * 0.45, pw ? 'power' : 'lamp')) continue;   // an OSM lamp (or the run before) covers it
      const p = ctx.spot(run, s0, pw ? 0.35 : insetOf(run), 0.25, { treePad: 0.9 }); if (!p) continue;
      if (pw) {
        const y = ctx.SD.baseY(p.x, p.z, 0.2, 'walk') - 0.03, lamp = prev.length % 2 === 0;
        (lamp ? U.lamp : U.bare).mats.push(xf(p.x, y, p.z, 0, p.heading));
        if (lamp) addLamp(ctx, p.x, y, p.z, p.heading, LAMP_V.minor, KB.LAMP);
        taken.add(p.x, p.z, 0.3, { tag: 'power' });
        ctx.poles.push({ x: p.x, z: p.z, r: 0.2, run: run.id, s: p.s, side: run.side, kind: 'power' });
        ctx.G.collision.addCircle({ x: p.x, z: p.z, r: 0.2, y0: y - 0.3, y1: y + 11, tag: 'pole' });
        prev.push({ x: p.x, y, z: p.z, h: p.heading, s: p.s });
        ctx.count(lamp ? 'power_pole_lamp' : 'power_pole');
      } else place(kind, p, p.heading, run, p.s);
    }
    if (pw && prev.length > 1) wires(ctx, prev, run);
    if (pw && prev.length) { ends.push({ p: prev[0], run }); if (prev.length > 1) ends.push({ p: prev[prev.length - 1], run }); }
  }
  // the line goes on past the end of each OSM way: span the end poles of neighbouring runs of the same street
  const done = new Set();
  for (const a of ends) {
    let best = null, bd = 48;
    for (const b of ends) { if (b.run === a.run || b.run.name !== a.run.name) continue; const d = Math.hypot(b.p.x - a.p.x, b.p.z - a.p.z); if (d > 6 && d < bd) { bd = d; best = b; } }
    if (!best) continue;
    const key = [a.run.id, best.run.id].sort().join(':'); if (done.has(key)) continue; done.add(key);
    // (only when the span stays over the street: its midpoint must not be inside a building)
    if (ctx.inBuilding((a.p.x + best.p.x) / 2, (a.p.z + best.p.z) / 2)) continue;
    wires(ctx, [a.p, best.p], null); ctx.count('wire_link');
  }
}

// Sagging conductors between consecutive power poles of a run, and a service drop to each house in reach.
function wireStrip(buf, a, b, sag, r) {
  // a three-sided tube, 8 segments, its own vertices (no TubeGeometry per span)
  const n = 8, pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]); }
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, px = -dz / l, pz = dx / l;
  const ring = [[0, 1], [px * 0.866, -0.5, pz * 0.866], [-px * 0.866, -0.5, -pz * 0.866]].map((v) => (v.length === 2 ? [0, 1, 0] : v));
  let prev = null;
  for (const p of pts) {
    const ids = ring.map((o) => buf.v(p[0] + o[0] * r, p[1] + o[1] * r, p[2] + o[2] * r, o[0], o[1], o[2]));
    if (prev) for (let k = 0; k < 3; k++) buf.quad(prev[k], ids[k], ids[(k + 1) % 3], prev[(k + 1) % 3]);
    prev = ids;
  }
}
function wires(ctx, poles, run) {
  const { B, KB, SD, L } = ctx;
  const W = (p, [lx, ly, lz]) => { const s = Math.sin(p.h), c = Math.cos(p.h); return [p.x + lx * c + lz * s, p.y + ly, p.z - lx * s + lz * c]; };
  for (let i = 0; i + 1 < poles.length; i++) {
    const a = poles[i], b = poles[i + 1], d = Math.hypot(b.x - a.x, b.z - a.z); if (d > 70 || d < 5) continue;
    const buf = B.at((a.x + b.x) / 2, (a.z + b.z) / 2, true).get('metal_dark');
    for (const w of KB.WIRES) wireStrip(buf, W(a, w), W(b, w), d * 0.012, 0.008);
    wireStrip(B.get('plastic_black'), W(a, KB.LV), W(b, KB.LV), d * 0.02, 0.022);       // the LV aerial bundle, fatter, sagging more
  }
  // service drops: each house whose main front faces this run gets a cable from the nearest pole to its eave
  if (run) for (const p of poles) {
    for (const f of SD.fronts.near(p.x, p.z, 26)) {
      if (!f.main || f.run !== run.id && f.kerbDist > 14) continue;
      const bd = L.map.buildings[f.bi]; if (!bd || kindOf(bd) !== 'house') continue;
      const mx = (f.ax + f.bx) / 2 + f.nx * 0.05, mz = (f.az + f.bz) / 2 + f.nz * 0.05;
      let best = poles[0], bdd = Infinity; for (const q of poles) { const dd = Math.hypot(q.x - mx, q.z - mz); if (dd < bdd) { bdd = dd; best = q; } }
      if (best !== p || bdd > 28) continue;
      const a = W(p, KB.LV), y = (f.y || SD.surfY(mx, mz)) + 3.4;
      wireStrip(B.at(mx, mz, true).get('plastic_black'), a, [mx, y, mz], bdd * 0.025, 0.007);
      ctx.count('service_drop');
    }
  }
}

// ===================================================================================================================
// Signs: GIVE WAY and STOP at controlled arms, speed limits leaving the signalised junctions, parking plates along the
// kerbside parking, no-stopping and clearway plates along the arterials, bus-zone plates, and green name blades on a
// post at the corners of every unsignalised junction (the signal poles carry their own).
const SIGN_OPTS = (ctx, y) => ({
  uv: ctx.au.uv, signs: '@au_signs', back: '@sign_back',
  size: (k) => ctx.au.signSize('sign_' + k),
  plate: (k, w, h) => (ctx.au.signShape('sign_' + k) === 'rect' ? null : ctx.au.plate('sign_' + k, w, h)),
  collide: { y0: y - 0.3, y1: y + 3 }, take: false, jitter: ctx.rng.range(-0.06, 0.06), lean: ctx.rng.range(-0.02, 0.02),
});
export function sign(ctx, x, z, fx, fz, kinds, o = {}) {
  const y = ctx.SD.baseY(x, z, 0.08, 'walk') - 0.02;
  ctx.B.at(x, z);
  signPost(ctx, x, y, z, fx, fz, kinds, { ...SIGN_OPTS(ctx, y), ...o });
  for (const k of kinds) ctx.count('sign_' + k);
  ctx.signs.push({ x, y, z, fx, fz, kinds });
  return y;
}
// the travel heading of the kerb lane next to a run (left-hand traffic: from the lane model, not the side alone)
export function kerbTravel(ctx, run) {
  const R = ctx.SD.roads[run.ri]; if (!R || !R.lanes.length) return null;
  const lane = run.side === 'L' ? R.lanes[0] : R.lanes[R.lanes.length - 1];
  return lane.dir;   // +1 along pts, -1 against
}
function buildSigns(ctx) {
  const { SD, au, rng } = ctx;
  // ---- junction control: GIVE WAY / STOP at the left kerb just before the line, facing the traffic -------------
  for (const J of SD.junctions) {
    for (const A of J.arms) {
      const kind = A.control === 'stop' ? 'au_stop' : A.control === 'give_way' || J.roundabout ? 'au_give_way' : null;
      if (!kind || !A.stop) continue;
      const st = A.stop, h = st.heading, fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h);
      // the stop line end on the left of the traffic is the kerb end
      const ea = (st.ax - st.x) * lx + (st.az - st.z) * lz, ex = ea > 0 ? st.ax : st.bx, ez = ea > 0 ? st.az : st.bz;
      const hr = SD.nearestRun(ex - fx * 1.2, ez - fz * 1.2, 5); if (!hr) continue;
      const p = ctx.spot(hr.run, hr.s, 0.45, 0.1, { trees: false, crossing: false, busStop: false, pad: 0.3, tries: [0, -1, -2, 1, -3, 2] }); if (!p) continue;
      sign(ctx, p.x, p.z, -fx, -fz, [kind], { h: 2.3 });
      ctx.taken.add(p.x, p.z, 0.1, { tag: 'sign' });
    }
  }
  // ---- per kerb run: speed signs after signalised junctions, parking, no stopping, clearway -------------------
  for (const run of SD.runs) {
    if (run.ri < 0 || run.len < 12) continue;
    const R = SD.roads[run.ri], dir = kerbTravel(ctx, run); if (!dir) continue;
    // traffic on this kerb travels along the run when the run's own direction agrees with the lane's: the run's t
    // points along the kerb; its sense against the road's pts decides
    const a0 = run.at(run.len * 0.5, 0), rf = SD.laneFrame(run.ri, a0.x, a0.z), sense = Math.sign(Math.sin(rf.heading) * a0.tx + Math.cos(rf.heading) * a0.tz) || 1;
    const along = dir * sense;   // +1: traffic runs with increasing s
    const face = (p) => [-p.tx * along, -p.tz * along];          // a plate faces the oncoming traffic
    const turn = (p, ang = 0.35) => { const [fx, fz] = face(p), c = Math.cos(ang * along), s = Math.sin(ang * along); return [fx * c - fz * s, fx * s + fz * c]; };
    void turn;
    const major = MAJOR.test(run.cls) || run.cls === 'tertiary';
    const entryJ = along > 0 ? run.startJ : run.endJ;
    // speed: on leaving a signalised junction, 20 m on
    if (entryJ >= 0 && SD.junctions[entryJ]?.control === 'signals' && (major || R.maxspeed)) {
      const sp = R.maxspeed || (run.district === 'cbd' ? 40 : major ? 60 : 50), k = 'au_speed_' + (sp <= 40 ? 40 : sp <= 50 ? 50 : 60);
      const s = along > 0 ? 22 : run.len - 22;
      if (s > 4 && s < run.len - 4) { const p = ctx.spot(run, s, 0.4, 0.1, { pad: 0.6 }); if (p) { const [fx, fz] = face(p); sign(ctx, p.x, p.z, fx, fz, [k]); ctx.taken.add(p.x, p.z, 0.1, { tag: 'sign' }); } }
    }
    // no stopping on the approach to a junction on the arterials (and the plate at the start of a clearway)
    const exitJ = SD.junctions[along > 0 ? run.endJ : run.startJ];
    if (major && exitJ && (exitJ.control === 'signals' || exitJ.arms.some((A) => MAJOR.test(A.cls) && A.name !== run.name))) {
      const s = along > 0 ? run.len - 9 : 9;
      if (run.len > 26) { const p = ctx.spot(run, s, 0.4, 0.1, { pad: 0.6 }); if (p) { const [fx, fz] = face(p); sign(ctx, p.x, p.z, fx, fz, [/^(trunk|primary)/.test(run.cls) && run.district !== 'cbd' && rng.chance(0.5) ? 'au_clearway' : 'au_no_stopping']); ctx.taken.add(p.x, p.z, 0.1, { tag: 'sign' }); } }
    }
  }
  // ---- the CBD's arterial kerbs without parking: a regulatory plate every ~32 m (no stopping, loading, taxi zone) ---
  const parked = new Set(SD.parking.map((P) => P.run));
  for (const run of SD.runs) {
    if (run.district !== 'cbd' || run.ri < 0 || run.len < 30 || parked.has(run.id) || !ARTERIAL.test(run.cls)) continue;
    const dir = kerbTravel(ctx, run); if (!dir) continue;
    const a0 = run.at(run.len * 0.5, 0), rf = SD.laneFrame(run.ri, a0.x, a0.z), along = dir * (Math.sign(Math.sin(rf.heading) * a0.tx + Math.cos(rf.heading) * a0.tz) || 1);
    for (let s = 14 + hash1(run.id * 3) * 10; s < run.len - 12; s += 32) {
      const p = ctx.spot(run, s, 0.4, 0.1, { pad: 0.9 }); if (!p || ctx.taken.near(p.x, p.z, 12, 'sign')) continue;
      const k = hash1(run.id * 17 + s), kind = k < 0.55 ? 'au_no_stopping' : k < 0.8 ? 'au_loading' : /^(trunk|primary)/.test(run.cls) ? 'au_clearway' : 'au_1p';
      sign(ctx, p.x, p.z, -p.tx * along, -p.tz * along, [kind]);
      ctx.taken.add(p.x, p.z, 0.1, { tag: 'sign' });
    }
  }
  // ---- parking: a plate at each end of a bay span and every ~28 m along it -------------------------------------
  for (const P of SD.parking) {
    const run = SD.runs[P.run]; if (!run) continue;
    const dir = kerbTravel(ctx, run); if (!dir) continue;
    const a0 = run.at((P.s0 + P.s1) / 2, 0), rf = SD.laneFrame(run.ri, a0.x, a0.z), along = dir * (Math.sign(Math.sin(rf.heading) * a0.tx + Math.cos(rf.heading) * a0.tz) || 1);
    const kind = run.district === 'cbd' ? (rng.chance(0.5) ? 'au_2p_ticket' : 'au_1p') : rng.chance(0.15) ? 'au_loading' : 'au_2p';
    const n = Math.max(1, Math.round((P.s1 - P.s0) / 28));
    for (let i = 0; i <= n; i++) {
      const s = P.s0 + 0.8 + (P.s1 - P.s0 - 1.6) * i / n;
      const p = ctx.spot(run, s, 0.4, 0.1, { pad: 0.5 }); if (!p) continue;
      sign(ctx, p.x, p.z, -p.tx * along, -p.tz * along, [kind]);
      ctx.taken.add(p.x, p.z, 0.1, { tag: 'sign' });
    }
  }
  // ---- bus zone plates ahead of each stop ------------------------------------------------------------------
  for (const bs of SD.busStops) {
    const run = SD.runs[bs.run]; if (!run || !ctx.inArea(bs.x, bs.z)) continue;
    const dir = kerbTravel(ctx, run); if (!dir) continue;
    const a0 = run.at(bs.s, 0), rf = SD.laneFrame(run.ri, a0.x, a0.z), along = dir * (Math.sign(Math.sin(rf.heading) * a0.tx + Math.cos(rf.heading) * a0.tz) || 1);
    const p = ctx.spot(run, bs.s - along * 14, 0.4, 0.1, { busStop: false, pad: 0.5 }); if (!p) continue;
    sign(ctx, p.x, p.z, -p.tx * along, -p.tz * along, ['au_bus_zone']);
    ctx.taken.add(p.x, p.z, 0.1, { tag: 'sign' });
  }
  // ---- name blades at the corners of unsignalised junctions ----------------------------------------------------
  for (const J of SD.junctions) {
    if (J.control === 'signals' || !ctx.inArea(J.x, J.z)) continue;
    const named = J.arms.filter((A) => A.name);
    if (new Set(named.map((A) => A.name)).size < 2 && J.arms.length < 3) continue;
    const corners = J.corners.map((i) => SD.corners[i]).filter(Boolean);
    // one post per junction (two on the bigger ones, diagonally), on the corner between the two most different names
    corners.sort((a, b) => (b.radius || 0) - (a.radius || 0));
    const want = J.arms.length >= 4 ? 2 : 1;
    let made = 0;
    for (const c of corners) {
      if (made >= want) break;
      const A = J.arms[c.armA], Bm = J.arms[c.armB]; if (!A || !Bm || !A.name || !Bm.name) continue;
      const px = c.x + c.bisector[0] * 0.75, pz = c.z + c.bisector[1] * 0.75;
      if (!ctx.onWalk(px, pz) || !ctx.taken.free(px, pz, 0.1, 0.5)) continue;
      bladePost(ctx, px, pz, [A, Bm].filter((a, i, arr) => arr.findIndex((q) => q.name === a.name) === i));
      made++;
    }
  }
  void au;
}
// a galvanised post with the street names on blades at its top, each blade parallel to its street
export function bladePost(ctx, px, pz, arms, o = {}) {
  const { SD, B, au, kit } = ctx, y = SD.baseY(px, pz, 0.08, 'walk') - 0.02, h = o.h ?? 3.05;
  B.at(px, pz, true).get('metal_galvanized').addGeo(T.box, mat(px, y + h / 2, pz, 0.2, 0.06, h, 0.06));
  B.get('metal_galvanized').addGeo(T.cyl8c, mat(px, y + h, pz, 0, 0.04, 0.03, 0.04));
  arms.slice(0, 2).forEach((A, i) => {
    const r = au.name(A.name), along = [Math.sin(A.bearing), Math.cos(A.bearing)], nrm = [along[1], -along[0]];
    kit.blade(px, pz, y + h - 0.16 - i * 0.2, along, nrm, 0.5, r.uv, { signs: '@au_names' + r.page, w: 0.9, h: 0.17 });
  });
  ctx.G.collision.addCircle({ x: px, z: pz, r: 0.06, y0: y - 0.3, y1: y + h, tag: 'pole' });
  ctx.taken.add(px, pz, 0.1, { tag: 'blade' });
  ctx.count('blade_post');
}

// ===================================================================================================================
// Furniture: bus stops (J-pole, shelter, bench, bin per their OSM tags), OSM benches, bins, post boxes, bollards,
// cabinets, bike racks, bubblers, phones; council bins along the CBD's busy kerbs; wheelie bins out on the kerb in
// the suburbs (collection day); hydrant markers.
function buildFurniture(ctx) {
  const { SD, L, FA, KB, rng } = ctx;
  const sz = (k) => FA.sizes[k] || { r: 0.3, h: 1 };
  // foot: the half-length of the footprint (the base stands at its lowest point; a long piece on a slope sinks its
  // uphill end into the footpath a little rather than float its downhill end)
  const put = (name, make, x, z, heading, r, h, kind, foot = r) => {
    const y = SD.baseY(x, z, Math.max(0.15, foot), kind) - 0.02;
    if (SD.surfY(x, z, kind) - y > 0.45) return null;     // (a stair or a bank under it: leave it out rather than float it)
    ctx.bake(name, make, x, y, z, heading);
    ctx.circle(x, z, r, y, h);
    ctx.taken.add(x, z, r, { tag: name });
    return y;
  };
  const kindAt = (x, z) => ['ground', 'road', 'walk', 'path', 'ballast'][L.maskAt(x, z)] || 'ground';
  // ---- bus stops --------------------------------------------------------------------------------------------------
  for (const bs of SD.busStops) {
    if (!ctx.inArea(bs.x, bs.z)) continue;
    const run = SD.runs[bs.run]; if (!run) continue;
    const walk = run.walkW || 2;
    const p = ctx.spot(run, bs.s, 0.45, 0.1, { busStop: false, trees: false, crossing: false, pad: 0.2, tries: [0, 1, -1, 2, -2] }); if (!p) continue;
    put('au_busstop', () => FA.busStop(), p.x, p.z, p.heading, 0.08, 3.1, 'walk');
    const dir = kerbTravel(ctx, run) || 1;
    if (bs.shelter && walk >= 3.0) {
      const q = ctx.spot(run, bs.s + 2.6 * dir, Math.min(walk - 0.95, 2.0), 1.6, { busStop: false, trees: false, pad: 0.2 });
      if (q && put('bne_shelter', () => KB.shelter(), q.x, q.z, q.heading, 0, 0, 'walk', 1.2) !== null) {
        // colliders: the back screen as three posts' worth of circles along it
        const ax = -Math.cos(q.heading), az = Math.sin(q.heading), bx = -Math.sin(q.heading) * 0.62, bz = -Math.cos(q.heading) * 0.62;
        for (const o of [-1.4, 0, 1.4]) { ctx.circle(q.x + ax * o + bx, q.z + az * o + bz, 0.45, q.y, 2.6); ctx.taken.add(q.x + ax * o, q.z + az * o, 0.8, { tag: 'shelter' }); }
      }
    } else if (bs.bench && walk >= 2.2) {
      const q = ctx.spot(run, bs.s + 2.2, Math.min(walk - 0.6, 1.4), 0.9, { busStop: false, pad: 0.2 });
      if (q) put('bne_bench', () => KB.bench(), q.x, q.z, q.heading, 0.5, 0.9, 'walk', 0.8);
    }
    if (bs.bin) { const q = ctx.spot(run, bs.s - 1.6, 0.6, 0.4, { busStop: false, pad: 0.2 }); if (q) put('au_bin_litter', () => FA.councilBin('litter'), q.x, q.z, q.heading, 0.42, 1.15, 'walk'); }
  }
  // ---- OSM nodes --------------------------------------------------------------------------------------------------
  const facing = (f) => {
    const h = SD.nearestRun(f.x, f.z, 8);
    if (h) { const a = h.run.at(h.s, 0); return { heading: a.heading + (h.side < 0 ? 0 : PI), run: h.run, s: h.s }; }
    return { heading: (f.id % 628) / 100, run: null };
  };
  for (const f of L.map.furniture) {
    if (!ctx.inArea(f.x, f.z) || f.tags?.level || f.tags?.layer && f.tags.layer !== '0') continue;
    const m = L.maskAt(f.x, f.z); if (m === 1 || ctx.inBuilding(f.x, f.z)) continue;   // never in the carriageway or a building
    if (!ctx.taken.free(f.x, f.z, 0.3, 0.1)) continue;
    const k = f.kind, fc = () => facing(f);
    if (k === 'bench') { if (ctx.taken.free(f.x, f.z, 0.8, 0.2)) put('bne_bench', () => KB.bench(), f.x, f.z, fc().heading, 0.5, 0.9, kindAt(f.x, f.z)); }
    else if (k === 'bin' || k === 'recycling') { if (ctx.taken.free(f.x, f.z, 0.4, 0.2)) put(k === 'bin' ? 'au_bin_litter' : 'au_bin_recycle', () => FA.councilBin(k === 'bin' ? 'litter' : 'recycle'), f.x, f.z, fc().heading, 0.42, 1.15, kindAt(f.x, f.z)); }
    else if (k === 'post_box') put('au_postbox', () => FA.postBox(), f.x, f.z, fc().heading, 0.32, 1.25, kindAt(f.x, f.z));
    else if (k === 'bollard') { const con = m === 3 || L.districtAt?.(f.x, f.z)?.id === 'cbd'; put(con ? 'bne_bollard_c' : 'bne_bollard', () => KB.bollard(con), f.x, f.z, 0, 0.12, 1, kindAt(f.x, f.z)); }
    else if (k === 'cabinet') { const h = fc(); put('bne_pillar', () => KB.pillar(), f.x, f.z, h.heading, 0.25, 0.95, kindAt(f.x, f.z)); }
    else if (k === 'bicycle_parking') put('bne_bikerack', () => KB.bikeRack(), f.x, f.z, fc().heading + PI / 2, 0.5, 0.85, kindAt(f.x, f.z));
    else if (k === 'drinking_water') put('bne_bubbler', () => KB.bubbler(), f.x, f.z, 0, 0.2, 1, kindAt(f.x, f.z));
    else if (k === 'telephone') put('bne_phone', () => KB.phone(), f.x, f.z, fc().heading, 0.35, 2.15, kindAt(f.x, f.z));
  }
  // ---- generated, per kerb run ------------------------------------------------------------------------------------
  const parkBy = new Map(); for (const P of SD.parking) (parkBy.get(P.run) || parkBy.set(P.run, []).get(P.run)).push(P);
  for (const run of SD.runs) {
    if (run.ri < 0 || run.len < 16) continue;
    const cbd = run.district === 'cbd', major = MAJOR.test(run.cls) || run.cls === 'tertiary', walk = run.walkW || 1.5;
    const mid = run.at(run.len / 2, 0); if (!ctx.inArea(mid.x, mid.z) && (!ctx.opts.only || Math.hypot(mid.x - ctx.opts.only.x, mid.z - ctx.opts.only.z) > ctx.opts.only.r + run.len)) continue;
    // council bins near each end of the CBD's busy runs, and every ~70 m between
    if (cbd && major && walk >= 2.4) {
      const n = Math.max(1, Math.round(run.len / 40));
      for (let i = 0; i <= n; i++) {
        const s = 7 + (run.len - 14) * i / n, p = ctx.spot(run, s, 0.62, 0.42, { pad: 0.8 }); if (!p) continue;
        if (ctx.taken.near(p.x, p.z, 18, 'au_bin_litter')) continue;
        const rec = hash1(p.x * 3.1 + p.z) < 0.3;
        put(rec ? 'au_bin_recycle' : 'au_bin_litter', () => FA.councilBin(rec ? 'recycle' : 'litter'), p.x, p.z, p.heading, 0.42, 1.15, 'walk');
      }
    }
    // hydrant: a footpath lid and a marker post every ~90 m, alternate sides; a blue cat's eye on the centre line
    if (run.len > 30 && hash1(run.id * 13) < 0.65) {
      for (let s = 20 + hash1(run.id) * 40; s < run.len - 10; s += 90) {
        const p = ctx.spot(run, s, 0.25, 0.08, { pad: 0.6 }); if (!p) continue;
        put('au_hydrant_marker', () => FA.hydrantMarker(), p.x, p.z, p.heading, 0.05, 1.0, 'walk');
        const c = run.at(p.s, Math.min(1.0, walk - 0.3)); if (ctx.onWalk(c.x, c.z)) ctx.bake('au_hydrant_cover', () => FA.hydrantCover(), c.x, ctx.SD.surfY(c.x, c.z, 'walk') + 0.001, c.z, c.heading);
        const rd = run.at(p.s, -Math.abs(run.offset || 4)); if (ctx.L.maskAt(rd.x, rd.z) === 1) ctx.bake('au_catseye', () => FA.catsEye(), rd.x, ctx.SD.surfY(rd.x, rd.z, 'road'), rd.z, rd.heading);
      }
    }
    // the CBD's busier kerbs: bike hoops and seats where the footpath is wide
    if (cbd && walk >= 3.5 && run.len > 30) {
      for (let s = 18 + hash1(run.id * 5) * 30; s < run.len - 12; s += 85) { const p = ctx.spot(run, s, 0.75, 0.6, { pad: 0.6 }); if (p) put('bne_bikerack', () => KB.bikeRack(), p.x, p.z, p.heading + PI / 2, 0.5, 0.85, 'walk', 0.5); }
      if (walk >= 4) for (let s = 45 + hash1(run.id * 9) * 40; s < run.len - 12; s += 110) { const p = ctx.spot(run, s, Math.min(1.4, walk - 2.4), 0.9, { pad: 0.6 }); if (p) put('bne_bench', () => KB.bench(), p.x, p.z, p.heading + PI, 0.5, 0.9, 'walk', 0.8); }
    }
    // pay-and-display machines along the CBD's kerbside parking
    if (cbd) for (const P of parkBy.get(run.id) || []) {
      for (let s = P.s0 + 4; s < P.s1 - 2; s += 38) { const p = ctx.spot(run, s, 0.55, 0.3, { pad: 0.5 }); if (p) put('bne_paystation', () => KB.payStation(), p.x, p.z, p.heading + PI, 0.25, 1.6, 'walk'); }
    }
    // wheelie bins: collection day in the suburbs, a pair at the kerb in front of some houses
    if (!cbd && LOCAL.test(run.cls)) {
      for (let s = 6; s < run.len - 6; s += 9) {
        if (hash1(run.id * 977 + s) > 0.08) continue;
        const p = ctx.spot(run, s, 0.4, 0.8, { pad: 0.3 }); if (!p) continue;
        const ax = -Math.cos(p.heading), az = Math.sin(p.heading);     // along the kerb
        if (!ctx.onWalk(p.x - ax * 0.4, p.z - az * 0.4) || !ctx.onWalk(p.x + ax * 0.4, p.z + az * 0.4)) continue;
        put('au_wheelie_red', () => FA.wheelieBin('red'), p.x - ax * 0.35, p.z - az * 0.35, p.heading, 0.33, 1.07, 'walk');
        put(hash1(s) < 0.5 ? 'au_wheelie_yellow' : 'au_wheelie_lime', () => FA.wheelieBin(hash1(s) < 0.5 ? 'yellow' : 'lime'), p.x + ax * 0.35, p.z + az * 0.35, p.heading + 0.1, 0.33, 1.07, 'walk');
      }
    }
  }
}

// Footpath dining: tables (some under umbrellas) along the facade of the cafes, restaurants, pubs and bars, and in
// front of about one CBD shopfront in eight on a footpath of 4 m or more; a chalk A-frame at the door of some others.
function buildDining(ctx) {
  const { SD, L, KB } = ctx, B = L.map.buildings;
  const UMB = [0x1f3b5a, 0x2d4a2a, 0x7a1a1a, 0xd8d4c8, 0x1d1d1f, 0x6b4a2a];
  for (let bi = 0; bi < B.length; bi++) {
    const b = B[bi], f = SD.fronts.main(bi); if (!f || f.kind !== 'street' || !ctx.inArea(f.ax, f.az)) continue;
    const eat = /^(cafe|restaurant|pub|bar|fast_food|ice_cream)$/.test(b.amenity || '');
    const cbd = L.districtAt?.((f.ax + f.bx) / 2, (f.az + f.bz) / 2)?.id === 'cbd';
    if (!eat && !(cbd && b.cls !== 'house')) continue;
    const roll = hash1(bi * 31 + 7);
    const walk = f.walkW || 0;
    if (f.len < 6 || walk < 2.2) continue;
    if (walk >= 2.8 && (eat || roll < 0.12)) {
      // a row of settings 1.1 m off the facade, every 2.4 m along the middle of the front
      const n = Math.min(5, Math.floor((f.len - 2) / 2.4)), ux = (f.bx - f.ax) / f.len, uz = (f.bz - f.az) / f.len, umb = UMB[Math.floor(hash1(bi) * UMB.length)];
      const c0 = f.len / 2 - (n - 1) * 1.2;
      for (let i = 0; i < n; i++) {
        const t = c0 + i * 2.4, x = f.ax + ux * t + f.nx * 1.15, z = f.az + uz * t + f.nz * 1.15;
        if (!ctx.onWalk(x, z) || !ctx.taken.free(x, z, 0.8, 0.2) || ctx.trees.near(x, z, 1.4)) continue;
        const um = walk >= 3.6 && hash1(bi + i) < 0.6;
        const y = SD.baseY(x, z, 0.6, 'walk') - 0.01;
        ctx.bake(um ? 'bne_cafe_u' + umb : 'bne_cafe', () => KB.cafe(um ? umb : 0), x, y, z, Math.atan2(ux, uz) + (hash1(i + bi) - 0.5) * 0.5);
        ctx.circle(x, z, 0.45, y, 0.8); ctx.taken.add(x, z, 0.75, { tag: 'cafe' });
      }
    } else if (roll < 0.28) {
      const t = f.len * (0.3 + 0.4 * hash1(bi * 3)), x = f.ax + (f.bx - f.ax) * t / f.len + f.nx * 1.6, z = f.az + (f.bz - f.az) * t / f.len + f.nz * 1.6;
      if (ctx.onWalk(x, z) && ctx.taken.free(x, z, 0.4, 0.3)) { const y = SD.baseY(x, z, 0.3, 'walk') - 0.01; ctx.bake('bne_aframe', () => KB.aFrame(), x, y, z, Math.atan2(f.nx, f.nz)); ctx.circle(x, z, 0.3, y, 0.95); ctx.taken.add(x, z, 0.35, { tag: 'aframe' }); }
    }
  }
}

// ===================================================================================================================
// Ironwork: side-entry pits in the kerb (a grate in the channel, the inlet under a concrete lintel) either side of
// every corner and every ~55 m; manholes in the lanes; telecom pits and valve lids in the footpaths; yellow tactile
// pads at the crossings; tree pits under the street trees that stand in the footpath.
function buildIronwork(ctx) {
  const { SD, L, B, iron, rng } = ctx;
  const yRoad = (x, z) => SD.surfY(x, z, 'road'), yWalk = (x, z) => SD.surfY(x, z, 'walk');
  // ---- side-entry pits ----------------------------------------------------------------------------------------
  for (const run of SD.runs) {
    if (run.ri < 0 || run.len < 6) continue;
    const at = [];
    if (run.startCorner >= 0) at.push(2.2);
    if (run.endCorner >= 0) at.push(run.len - 2.2);
    for (let s = 30 + hash1(run.id * 3) * 20; s < run.len - 15; s += 55) at.push(s);
    for (const s of at) {
      if (s < 0.8 || s > run.len - 0.8) continue;
      const p = run.at(s, 0); if (!ctx.inArea(p.x, p.z) || ctx.nearCrossing(p.x, p.z, 1.5) || ctx.nearStop(p.x, p.z, 8)) continue;
      if (L.maskAt(p.x + p.nx * 0.6, p.z + p.nz * 0.6) !== 1) continue;
      B.at(p.x, p.z);
      const d = drain(ctx, p, yRoad, { len: 0.75, hood: 'concrete_dirty', hoodH: 0.03, slot: [0.02, 0.12] });
      ctx.drains.push({ x: d.x, y: yRoad(d.x, d.z), z: d.z });
    }
  }
  // ---- manholes along the lanes ----------------------------------------------------------------------------------
  L.roads.forEach((r, ri) => {
    const R = SD.roads[ri]; if (!R || !R.lanes.length || r.width < 5) return;
    let acc = hash1(r.id) * 40, step = 45 + hash1(r.id * 5) * 40;
    for (let k = 0; k + 1 < r.pts.length; k++) {
      const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1], len = Math.hypot(bx - ax, bz - az); if (len < 0.1) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len, lx = uz, lz = -ux;    // left of pts
      while (acc < len) {
        const lane = R.lanes[Math.floor(hash1(r.id + k * 31 + acc) * R.lanes.length)], o = lane.off + (hash1(acc * 7 + k) - 0.5) * 0.8;
        const x = ax + ux * acc + lx * o, z = az + uz * acc + lz * o;
        acc += step;
        if (!ctx.inArea(x, z) || L.maskAt(x, z) !== 1 || SD.junctionAt(x, z, 2) || ctx.nearCrossing(x, z, 2)) continue;
        B.at(x, z);
        const m = manhole(ctx, x, z, hash1(x * 3 + z) < 0.5 ? 0 : 1, Math.atan2(ux, uz) + hash1(z) * 6, (px, pz) => yRoad(px, pz) + 0.004);
        ctx.manholes.push({ x: m.x, y: m.y, z: m.z, floorY: m.y });
      }
      acc -= len;
    }
  });
  // junction boxes: one or two covers in the bigger ones
  for (const J of SD.junctions) {
    if (J.arms.length < 3 || !ctx.inArea(J.x, J.z) || J.control === 'none' && hash1(J.id) < 0.5) continue;
    for (let i = 0; i < (J.control === 'signals' ? 2 : 1); i++) {
      const a = hash1(J.id * 7 + i) * PI * 2, d = J.r * (0.25 + 0.4 * hash1(J.id + i * 3)), x = J.x + Math.sin(a) * d, z = J.z + Math.cos(a) * d;
      if (L.maskAt(x, z) !== 1) continue;
      B.at(x, z);
      const m = manhole(ctx, x, z, i & 1, a, (px, pz) => yRoad(px, pz) + 0.004);
      ctx.manholes.push({ x: m.x, y: m.y, z: m.z, floorY: m.y });
    }
  }
  // ---- footpath lids: telecom pits and valve covers ------------------------------------------------------------
  const lid = (x, z, w, d, yaw, uvr) => {
    const c = Math.cos(yaw), s = Math.sin(yaw), q = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([a, b]) => [x + a * c + b * s, z - a * s + b * c]);
    const buf = B.at(x, z).get('@iron');
    buf.flat(...q.map(([qx, qz]) => [qx, yWalk(qx, qz) + 0.004, qz]), [0, 1, 0], [[uvr[0], uvr[1]], [uvr[2], uvr[1]], [uvr[2], uvr[3]], [uvr[0], uvr[3]]]);
  };
  for (const run of SD.runs) {
    if (run.ri < 0 || run.len < 12 || (run.walkW || 0) < 1.6) continue;
    const cbd = run.district === 'cbd', step = cbd ? 18 : 55;
    for (let s = 5 + hash1(run.id * 11) * step; s < run.len - 4; s += step * (0.7 + 0.6 * hash1(s + run.id))) {
      const inset = Math.min(run.walkW - 0.5, 0.9 + hash1(s * 3) * 1.4), p = run.at(s, inset);
      if (!ctx.inArea(p.x, p.z) || !ctx.onWalk(p.x, p.z) || !ctx.taken.free(p.x, p.z, 0.5, 0.2)) continue;
      const k = hash1(s * 7 + run.id), yaw = Math.atan2(p.tx, p.tz);
      if (k < 0.55) lid(p.x, p.z, 0.3, 0.45, yaw, iron.uv.vault);
      else if (k < 0.85) lid(p.x, p.z, 0.2, 0.28, yaw, iron.uv.cover_small);
      else lid(p.x, p.z, 0.14, 0.14, yaw, iron.uv.valve);
      ctx.count('footpath_lid');
    }
  }
  // ---- tactile pads at both kerb ends of every marked crossing ----------------------------------------------------
  for (const c of SD.crossings) {
    if (c.kind === 'unmarked' && !c.button || !ctx.inArea(c.x, c.z)) continue;
    const dx = c.bx - c.ax, dz = c.bz - c.az, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
    for (const [ex, ez, sg] of [[c.ax, c.az, -1], [c.bx, c.bz, 1]]) {
      // step back onto the footpath, away from the road
      let x = ex + ux * sg * 0.55, z = ez + uz * sg * 0.55;
      if (!ctx.onWalk(x, z)) { x = ex + ux * sg * 0.95; z = ez + uz * sg * 0.95; if (!ctx.onWalk(x, z)) continue; }
      const yaw = Math.atan2(ux, uz), w = Math.min(1.2, (c.width || 3) * 0.4), d = 0.3, cc = Math.cos(yaw), ss = Math.sin(yaw);
      const q = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([a, b]) => [x + a * cc + b * ss, z - a * ss + b * cc]), u = iron.uv.tactile;
      B.at(x, z).get('@tgsi').flat(...q.map(([qx, qz]) => [qx, yWalk(qx, qz) + 0.005, qz]), [0, 1, 0], [[u[0], u[1]], [u[2], u[1]], [u[2], u[3]], [u[0], u[3]]]);
      ctx.count('tgsi');
    }
  }
  // ---- tree pits under the trees that stand in a footpath -----------------------------------------------------------
  for (const t of L.map.trees) {
    const [x, z] = t; if (!ctx.inArea(x, z) || !ctx.onWalk(x, z)) continue;
    const h = SD.nearestRun(x, z, 6); const yaw = h ? Math.atan2(h.run.at(h.s, 0).tx, h.run.at(h.s, 0).tz) : 0;
    const size = h && h.run.walkW < 2.6 ? 1.0 : 1.3;
    B.at(x, z);
    const pit = treePit(ctx, x, z, { yaw, y: (px, pz) => yWalk(px, pz) + 0.002, size, hole: 0.3 });
    if (pit && !ctx.treePits.includes(pit)) ctx.treePits.push(pit);
  }
  void rng;
}
