// Level data: "Times Square". The bowtie where Broadway crosses Seventh Avenue, 42nd to 47th Street,
// with a block of ordinary Midtown on every side so it does not end abruptly.
//
// FRAME. The game's axes are laid along the Manhattan street grid, not the compass:
//   -Z is "uptown" (the direction Seventh Avenue runs north, 28.9 degrees east of true north),
//   +X is "crosstown east" (toward Sixth Avenue). Seventh Avenue is the line x = 0, and z = 0 lies
//   midway between 44th and 45th Street, which is where Broadway crosses the avenue.
//   Everything else follows downtown.js: metres, Y up, road at y = 0, sidewalk top at y = CURB_H,
//   heading h faces (sin h, 0, cos h).
//
// LAYOUT. Positions come from measurements of the real place (centre lines and building footprints
// from OpenStreetMap, turned into this frame); the numbers and their sources are recorded as
// constants in tools/timessquare.mjs, which measures the built geometry against them.
//   Seventh Avenue is a straight north-south road, one way southbound, 30 m between building lines.
//   Broadway is the diagonal: 13.4 degrees off the avenue, east of it at 42nd St and west of it at
//   47th St. Between 42nd and 47th it has been closed to cars since 2009 and is pedestrian plaza,
//   so here it is paved at sidewalk height and only people use it. Cars keep to the avenue and the
//   cross streets, which is also what lets the grid-based traffic, police and nav code run unchanged.
//   The buildings that front Broadway have one diagonal face (`lot.diag`), so the plaza has the
//   real wedge shapes: One Times Square on the narrow island at the south end, the red steps on
//   Duffy Square at the north end.
import { makeRng } from '../../core/util.js';

export const CURB_H = 0.15;
const SEED = 4247;
const E = Math.PI / 2, W = -Math.PI / 2, N = Math.PI, S = 0;

// ---- the grid ------------------------------------------------------------------------------
const AVE = { eighth: -274, seventh: 0, sixth: 274 };                       // x of each avenue centre line
const ST = { 48: -278, 47: -199, 46: -120, 45: -40, 44: 40, 43: 119, 42: 205, 41: 290 };   // z of each street centre line
const AVE_HALF = 9, AVE_WALK = 6;      // 30 m between building lines (100 ft)
const ST_HALF = 5, ST_WALK = 4;        // 18 m between building lines (60 ft), a 10 m roadway
const BOUND = { minX: -330, maxX: 330, minZ: -330, maxZ: 340 };

// oneway: +1 = traffic runs toward +axis (south on an avenue, east on a street), -1 the other way.
const ave = (id, name, c, oneway) => ({ id, name, axis: 'z', c, half: AVE_HALF, sidewalk: AVE_WALK, from: BOUND.minZ, to: BOUND.maxZ,
  lanes: [-4.95, -1.65, 1.65, 4.95], parking: [-7.8, 7.8], major: true, oneway });
const st = (n, oneway) => ({ id: 'w' + n, name: `W ${n}${n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'} St`, axis: 'x', c: ST[n], half: ST_HALF, sidewalk: ST_WALK,
  from: BOUND.minX, to: BOUND.maxX, lanes: [0], parking: [-3.9, 3.9], oneway });
const streets = [
  ave('seventh', '7th Ave', AVE.seventh, 1), ave('eighth', '8th Ave', AVE.eighth, -1), ave('sixth', '6th Ave', AVE.sixth, -1),
  // 42nd Street is the wide two-way one; the rest alternate (odd numbers run west, even run east)
  { id: 'w42', name: 'W 42nd St', axis: 'x', c: ST[42], half: AVE_HALF, sidewalk: AVE_WALK, from: BOUND.minX, to: BOUND.maxX, lanes: [-4.95, -1.65, 1.65, 4.95], parking: [-7.8, 7.8], major: true },
  st(48, 1), st(47, -1), st(46, 1), st(45, -1), st(44, 1), st(43, -1), st(41, -1),
];
const street = (id) => streets.find((s) => s.id === id);

// ---- Broadway ------------------------------------------------------------------------------
// Building lines of the diagonal, as x at a given z. East line: the Broadway face of the blocks
// south of the crossing. West line: the Broadway face of the blocks north of it.
const BWAY_SLOPE = 0.238;                                     // tan(13.4 deg)
const bwayEast = (z) => 28 + BWAY_SLOPE * (z - 49.5);
const bwayWest = (z) => -41 + BWAY_SLOPE * (z + 127.5);
const bwayMid = (z) => (bwayEast(z) + bwayWest(z)) / 2;        // centre line of the old roadway

// ---- blocks --------------------------------------------------------------------------------
const colX = [[BOUND.minX, AVE.eighth - 15], [AVE.eighth + 15, -15], [15, AVE.sixth - 15], [AVE.sixth + 15, BOUND.maxX]];
const stLine = (n, side) => ST[n] + side * (n === 42 ? 15 : 9);
const rowZ = [[BOUND.minZ, stLine(48, -1)], [stLine(48, 1), stLine(47, -1)], [stLine(47, 1), stLine(46, -1)], [stLine(46, 1), stLine(45, -1)],
  [stLine(45, 1), stLine(44, -1)], [stLine(44, 1), stLine(43, -1)], [stLine(43, 1), stLine(42, -1)], [stLine(42, 1), stLine(41, -1)], [stLine(41, 1), BOUND.maxZ]];
const blocks = [];
for (let zi = 0; zi < rowZ.length; zi++) for (let xi = 0; xi < 4; xi++) {
  const outer = xi === 0 || xi === 3 || zi === 0 || zi === rowZ.length - 1;
  blocks.push({ id: 'ABCD'[xi] + zi, minX: colX[xi][0], maxX: colX[xi][1], minZ: rowZ[zi][0], maxZ: rowZ[zi][1], core: false, outer, paved: !outer });
}
const block = (id) => blocks.find((b) => b.id === id);
const alleys = [];

// ---- building lots -------------------------------------------------------------------------
// As downtown.js, plus:
//   diag: { f: 'W' | 'E', xN, xS }   that face is not square to the grid: it runs from x = xN at the
//                                    lot's north edge (minZ) to x = xS at its south edge (maxZ)
//   tower: { h, inset, kind }        above the modelled floors the building goes on up to h metres as a
//                                    plain shaft (drawn by the backdrop's facade shader): kind is
//                                    'glass' | 'modern' | 'masonry', inset the setback from the lot edge
//   signs: [{ f, y0, y1, u0, u1 }]   faces that carry screens (src/world/billboards): f is the face,
//                                    y0..y1 the band, u0..u1 the part of the face (metres from its left end
//                                    seen from outside; negative counts from the right end)
//   custom: 'name'                   not built by the buildings module at all (see src/world/landmarks)
const lots = [];
const rng = makeRng(SEED);
const STYLES = ['brick_commercial', 'stone_office', 'concrete_modern', 'glass_curtain', 'art_deco', 'stone_office', 'glass_curtain'];
// Archetypes for the buildings that carry no screens (src/world/buildings/styles.js), and the shaft each goes on up as.
// Dealt out in an order that never puts the same one, or two of the same family, side by side.
const ARCH = ['prewar_brick', 'curtain_blue', 'limestone_block', 'modern_slab', 'deco_tower', 'curtain_bronze', 'brick_commercial', 'curtain_green', 'stone_office', 'concrete_modern', 'art_deco', 'glass_curtain'];
const SHAFT = { prewar_brick: 'masonry', brick_commercial: 'masonry', limestone_block: 'masonry', stone_office: 'masonry', deco_tower: 'deco', art_deco: 'deco', modern_slab: 'modern', concrete_modern: 'modern',
  curtain_blue: 'glass', curtain_bronze: 'glass', curtain_green: 'glass', glass_curtain: 'glass' };
let archI = 0;
const nextArch = (skip = 0) => ARCH[(archI += 1 + skip) % ARCH.length];
const SHOP_NAMES = ['HALCYON PAWN', 'ORBIT LAUNDRY', 'NOODLE BAR 88', 'PEARL ST RECORDS', 'DUSK DINER', 'KIM’S TAILORING', 'CORONET BARBER', 'IRONWOOD GYM',
  'BLUE HERON BOOKS', 'VOLT ELECTRONICS', 'SALT & RYE', 'TIDEWATER BANK', 'LANTERN PHARMACY', 'OLD HARBOR TATTOO', 'MERIDIAN HOTEL', 'ALDER CAFE',
  'NIGHT OWL PIZZA', 'PARAGON THEATRE', 'HARBOR GIFTS', 'SQUARE SLICE', 'BOWTIE BAGELS', 'CROSSTOWN CAMERA', 'MIDTOWN LUGGAGE', 'STAGE DOOR DELI', 'UPTOWN SOUVENIRS'];
let shopI = 0;
function addLot(l) {
  const r = rng.fork('lot' + lots.length);
  const lot = { id: 'lot' + lots.length, style: r.pick(STYLES), floors: 6, groundFloor: 'retail', sign: null, seed: (r() * 1e9) | 0, hero: false, outer: false, fronts: ['S'], ...l };
  if (lot.diag) { if (lot.diag.f === 'W') lot.minX = Math.min(lot.diag.xN, lot.diag.xS); else lot.maxX = Math.max(lot.diag.xN, lot.diag.xS); }
  if (lot.groundFloor === 'retail' && !lot.sign) lot.sign = SHOP_NAMES[shopI++ % SHOP_NAMES.length];
  lot.height = 4.6 + (lot.floors - 1) * 3.5 + 1.1;
  if (lot.arch) {
    const touch = (o) => o.block === lot.block && (((Math.abs(o.maxX - lot.minX) < 0.1 || Math.abs(lot.maxX - o.minX) < 0.1) && Math.min(o.maxZ, lot.maxZ) - Math.max(o.minZ, lot.minZ) > 1)
      || ((Math.abs(o.maxZ - lot.minZ) < 0.1 || Math.abs(lot.maxZ - o.minZ) < 0.1) && Math.min(o.maxX, lot.maxX) - Math.max(o.minX, lot.minX) > 1));
    for (let i = 0; i < ARCH.length && lots.some((o) => touch(o) && o.style === lot.style); i++) lot.style = nextArch();
  }
  if (lot.tower && lot.tower.h < lot.height + 8) delete lot.tower;
  if (lot.tower && lot.arch) lot.tower.kind = SHAFT[lot.style] || lot.tower.kind;
  lots.push(lot);
  return lot;
}

// The lots round the square, hand-placed from the real footprints. h is the real roof height.
const T = (h, kind = 'glass', inset = 3) => ({ h, kind, inset });
const b = (id) => block(id);
const zN = (id) => b(id).minZ, zS = (id) => b(id).maxZ;
// west side of the bowtie, north to south ------------------------------------------------------
// 47th-48th: the island between Broadway and the avenue (the hotel whose south wall carries the stack of
// signs behind the red steps), and the bank tower across Broadway from it
addLot({ id: 'two_ts', block: 'B1', minX: -43, maxX: -15, minZ: zN('B1'), maxZ: zS('B1'), diag: { f: 'W', xN: -43, xS: -33 }, fronts: ['S', 'E', 'W', 'N'], floors: 9, style: 'concrete_modern',
  tower: T(101, 'modern', 2), groundFloor: 'retail', signs: [{ f: 'S', y0: 6, y1: 66, stack: true, nowrap: true, proud: 1.4 }, { f: 'E', y0: 6, y1: 30, u0: 0, u1: 26 }, { f: 'W', y0: 6, y1: 34, u0: -26, u1: -0.01 }] });
addLot({ id: 'bank_tower', block: 'B1', minX: -145, maxX: -60, minZ: zN('B1'), maxZ: zS('B1'), diag: { f: 'E', xN: -70, xS: -60 }, fronts: ['E', 'S', 'N'], floors: 8, style: 'glass_curtain',
  tower: T(209, 'glass', 6), groundFloor: 'lobby', signs: [{ f: 'E', y0: 6, y1: 28 }, { f: 'S', y0: 7, y1: 24, u0: -30, u1: -0.01 }] });
// 46th-47th: Duffy Square in front; a hotel tower at the 47th St corner and low shops south of it
addLot({ id: 'w_hotel', block: 'B2', minX: -99, maxX: 0, minZ: zN('B2'), maxZ: -161, diag: { f: 'E', xN: bwayWest(zN('B2')), xS: bwayWest(-161) }, fronts: ['E', 'N'], floors: 8, style: 'glass_curtain',
  tower: T(178, 'glass', 5), signs: [{ f: 'E', y0: 5.5, y1: 34 }, { f: 'N', y0: 6, y1: 26, u0: 0, u1: 26 }] });
addLot({ id: 'duffy_shops', block: 'B2', minX: -99, maxX: 0, minZ: -161, maxZ: zS('B2'), diag: { f: 'E', xN: bwayWest(-161), xS: bwayWest(zS('B2')) }, fronts: ['E', 'S'], floors: 5, style: 'brick_commercial',
  signs: [{ f: 'E', y0: 5.5, y1: 31 }, { f: 'S', y0: 6, y1: 24, u0: -24, u1: -0.01 }] });
// 45th-46th: the big hotel with the block-long screen (the feature screen)
addLot({ id: 'marquis', block: 'B3', minX: -152, maxX: 0, minZ: zN('B3'), maxZ: zS('B3'), diag: { f: 'E', xN: bwayWest(zN('B3')), xS: bwayWest(zS('B3')) }, fronts: ['E', 'S', 'N'], floors: 9, style: 'concrete_modern',
  tower: T(175, 'modern', 1), groundFloor: 'lobby', signs: [{ f: 'E', y0: 9, y1: 12, feature: true }, { f: 'N', y0: 6, y1: 30, u0: 0, u1: 30 }, { f: 'S', y0: 6, y1: 30, u0: -30, u1: -0.01 }] });
// 44th-45th, 43rd-44th, 42nd-43rd, 41st-42nd: square to the avenue
addLot({ id: 'astor', block: 'B4', minX: -112, maxX: -15, minZ: zN('B4'), maxZ: zS('B4'), fronts: ['E', 'N', 'S'], floors: 9, style: 'glass_curtain', tower: T(227, 'glass', 8),
  signs: [{ f: 'E', y0: 5.5, y1: 36 }, { f: 'N', y0: 6, y1: 26, u0: 0, u1: 22 }, { f: 'S', y0: 6, y1: 26, u0: -22, u1: -0.01 }] });
addLot({ id: 'paramount', block: 'B5', minX: -78, maxX: -15, minZ: zN('B5'), maxZ: zS('B5'), fronts: ['E', 'N', 'S'], floors: 10, style: 'art_deco', tower: T(119, 'masonry', 9),
  signs: [{ f: 'E', y0: 5.5, y1: 30 }, { f: 'N', y0: 6, y1: 22, u0: 0, u1: 18 }, { f: 'S', y0: 6, y1: 22, u0: -18, u1: -0.01 }] });
addLot({ id: 'three_ts', block: 'B6', minX: -65, maxX: -15, minZ: zN('B6'), maxZ: 180, fronts: ['E', 'S', 'N'], floors: 9, style: 'glass_curtain', tower: T(169, 'glass', 3),
  signs: [{ f: 'E', y0: 5.5, y1: 44 }, { f: 'N', y0: 6, y1: 26, u0: 0, u1: 20 }] });
addLot({ id: 'five_ts', block: 'B7', minX: -70, maxX: -15, minZ: zN('B7'), maxZ: zS('B7'), fronts: ['E', 'N', 'S'], floors: 9, style: 'glass_curtain', tower: T(175, 'glass', 3),
  signs: [{ f: 'E', y0: 5.5, y1: 30 }, { f: 'N', y0: 6, y1: 34, u0: 0, u1: 34 }] });
// east side, north to south ----------------------------------------------------------------------
addLot({ id: 'voco', block: 'C1', minX: 15, maxX: 51, minZ: zN('C1'), maxZ: -239, fronts: ['W', 'N'], floors: 7, style: 'stone_office', tower: T(114, 'masonry', 3), signs: [{ f: 'W', y0: 5.5, y1: 24 }] });
addLot({ id: 'twenty_ts', block: 'C1', minX: 15, maxX: 64, minZ: -239, maxZ: zS('C1'), fronts: ['W', 'S'], floors: 9, style: 'glass_curtain', tower: T(157, 'glass', 4),
  signs: [{ f: 'W', y0: 5.5, y1: 38 }, { f: 'S', y0: 6, y1: 38, u0: 0, u1: 40 }] });
addLot({ id: 'palace', block: 'C2', minX: 15, maxX: 78, minZ: zN('C2'), maxZ: -158, fronts: ['W', 'N'], floors: 10, style: 'glass_curtain', tower: T(177, 'glass', 5),
  signs: [{ f: 'W', y0: 5.5, y1: 42 }, { f: 'N', y0: 6, y1: 40, u0: -34, u1: -0.01 }] });
addLot({ id: 'voltex_store', block: 'C2', minX: 15, maxX: 39, minZ: -158, maxZ: zS('C2'), fronts: ['W', 'S'], floors: 2, custom: 'voltex', groundFloor: 'custom', sign: 'VOLTEX',
  // one very large screen stands on the roof and runs round the corner (src/world/billboards draws it; kind 'voltex' is the store's own artwork)
  signs: [{ f: 'W', y0: 9.7, y1: 27.5, whole: true, kind: 'voltex', own: 'voltex' }, { f: 'S', y0: 9.7, y1: 27.5, whole: true, kind: 'voltex', own: 'voltex' }] });
addLot({ id: 'equity', block: 'C2', minX: 39, maxX: 78, minZ: -158, maxZ: zS('C2'), fronts: ['S', 'W'], floors: 12, style: 'stone_office', tower: T(57, 'masonry', 2),
  signs: [{ f: 'W', y0: 12, y1: 44 }, { f: 'S', y0: 6, y1: 26, u0: 0, u1: 30 }] });
addLot({ id: 'bertelsmann', block: 'C3', minX: 15, maxX: 82, minZ: zN('C3'), maxZ: zS('C3'), fronts: ['W', 'S', 'N'], floors: 9, style: 'glass_curtain', tower: T(223, 'glass', 6),
  signs: [{ f: 'W', y0: 5.5, y1: 40 }, { f: 'S', y0: 6, y1: 28, u0: 0, u1: 26 }, { f: 'N', y0: 6, y1: 28, u0: -26, u1: -0.01 }] });
// 44th-45th: the low "bow tie" building; the diagonal starts part way down its front
addLot({ id: 'bowtie_n', block: 'C4', minX: 15, maxX: 96, minZ: zN('C4'), maxZ: -5, fronts: ['W', 'N'], floors: 5, style: 'brick_commercial', signs: [{ f: 'W', y0: 5.5, y1: 36 }, { f: 'N', y0: 6, y1: 30, u0: -30, u1: -0.01 }] });
addLot({ id: 'bowtie_s', block: 'C4', minX: 15, maxX: 96, minZ: -5, maxZ: zS('C4'), diag: { f: 'W', xN: 15, xS: bwayEast(zS('C4')) }, fronts: ['W', 'S'], floors: 5, style: 'brick_commercial',
  signs: [{ f: 'W', y0: 5.5, y1: 36 }, { f: 'S', y0: 6, y1: 30, u0: 0, u1: 30 }] });
addLot({ id: 'fifteen_hundred', block: 'C5', minX: 0, maxX: 79, minZ: zN('C5'), maxZ: zS('C5'), diag: { f: 'W', xN: bwayEast(zN('C5')), xS: bwayEast(zS('C5')) }, fronts: ['W', 'N', 'S'], floors: 9, style: 'concrete_modern',
  tower: T(119, 'modern', 5), signs: [{ f: 'W', y0: 5.5, y1: 40 }, { f: 'N', y0: 6, y1: 30, u0: -28, u1: -0.01 }, { f: 'S', y0: 6, y1: 30, u0: 0, u1: 28 }] });
addLot({ id: 'four_ts', block: 'C6', minX: 0, maxX: 125, minZ: 138, maxZ: zS('C6'), diag: { f: 'W', xN: bwayEast(138), xS: bwayEast(zS('C6')) }, fronts: ['W', 'S', 'N'], floors: 10, style: 'glass_curtain',
  tower: T(247, 'glass', 5), groundFloor: 'lobby', signs: [{ f: 'W', y0: 5.5, y1: 44 }, { f: 'S', y0: 6, y1: 40, u0: 0, u1: 36 }] });
// the island at the south end: the narrow tower with the stacked screens (built by src/world/landmarks)
addLot({ id: 'one_ts', block: 'C6', minX: 15, maxX: 0, minZ: 148, maxZ: zS('C6'), diag: { f: 'E', xN: 15 + 6.1, xS: 15 + 17.7 }, fronts: ['N', 'S', 'W', 'E'], floors: 3, style: 'stone_office', custom: 'one_ts', groundFloor: 'custom', towerH: 111,
  signs: [{ f: 'N', y0: 8, y1: 106, stack: true, nowrap: true, proud: 1.2, over: 1.6 }, { f: 'E', y0: 7, y1: 78, nowrap: true }, { f: 'W', y0: 7, y1: 78, nowrap: true }, { f: 'S', y0: 6, y1: 104, stack: true, nowrap: true, proud: 0.9 }] });
// 41st-42nd: the tower on the island south of 42nd, and the block across Broadway from it
addLot({ id: 'seven_ts', block: 'C7', minX: 15, maxX: 0, minZ: zN('C7'), maxZ: zS('C7'), diag: { f: 'E', xN: bwayEast(zN('C7')) - 27, xS: bwayEast(zS('C7')) - 27 }, fronts: ['N', 'W', 'E', 'S'], floors: 8, style: 'glass_curtain',
  tower: T(221, 'glass', 3), signs: [{ f: 'N', y0: 6, y1: 42 }, { f: 'W', y0: 5.5, y1: 28, u0: -26, u1: -0.01 }] });
addLot({ id: 'bush', block: 'C7', minX: 0, maxX: 130, minZ: zN('C7'), maxZ: zS('C7'), diag: { f: 'W', xN: bwayEast(zN('C7')), xS: bwayEast(zS('C7')) }, fronts: ['N', 'W', 'S'], floors: 9, style: 'stone_office',
  tower: T(132, 'masonry', 6), signs: [{ f: 'N', y0: 6, y1: 34, u0: -40, u1: -0.01 }, { f: 'W', y0: 5.5, y1: 26, u0: 0, u1: 24 }] });

// 42nd-43rd at Sixth Ave: One Bryant Park (Bank of America Tower), the tallest tower of the frame. 288 m roof, glass curtain wall.
addLot({ id: 'one_bryant', block: 'C6', minX: 126, maxX: 259, minZ: zN('C6'), maxZ: zS('C6'), fronts: ['E', 'N', 'S'], floors: 8, style: 'curtain_blue',
  tower: T(288, 'glass', 4), groundFloor: 'lobby', signs: [] });

// Everything else on the twelve long blocks: two rows of plainer buildings back to back, one facing
// each cross street, and one deep lot on the far avenue. Tall ones carry a shaft above the modelled floors.
// Real Midtown block character: mid-block loft/prewar buildings 6-12 storeys, taller only at avenue frontages.
const mapH = (v, a0, a1, b0, b1) => b0 + (v - a0) / (a1 - a0) * (b1 - b0);
const capH = (v, cx) => (Math.abs(cx) < 330 ? Math.min(v, 125) : v);
function fill(id, x0, x1, toward) {       // toward: -1 = the far avenue is to the west, +1 to the east
  const bl = b(id), r = rng.fork('fill' + id + x0), mid = Math.round((bl.minZ + bl.maxZ) / 2);
  const farW = r.range(34, 46), a = toward < 0 ? x0 + farW : x0, c = toward < 0 ? x1 : x1 - farW;
  // the avenue lot
  addLot({ block: id, minX: toward < 0 ? x0 : c, maxX: toward < 0 ? a : x1, minZ: bl.minZ, maxZ: bl.maxZ, fronts: [toward < 0 ? 'W' : 'E', 'N', 'S'], floors: 2 * r.int(4, 6), outer: true, style: nextArch(), arch: true,
    tower: r.chance(0.7) ? T(mapH(r.range(70, 170), 70, 170, 52, 110), r.pick(['glass', 'modern', 'masonry']), r.range(2, 6)) : null });
  let u = a;
  while (u < c - 1) {
    let w = r.range(38, 58); if (c - (u + w) < 30) w = c - u;
    const whole = r.chance(0.28);
    for (const row of whole ? [0] : [1, 2]) {
      const tall = r.chance(whole ? 0.75 : 0.4);
      addLot({ block: id, minX: u, maxX: u + w, minZ: row === 2 ? mid : bl.minZ, maxZ: row === 1 ? mid : bl.maxZ, fronts: row === 2 ? ['S'] : row === 1 ? ['N'] : ['N', 'S'], floors: 2 * r.int(3, 6), outer: true, style: nextArch(row === 2 ? 4 : 0), arch: true,
        groundFloor: r.pick(['retail', 'retail', 'lobby', 'retail', 'garage']), marquee: r.chance(0.3),
        tower: tall ? T(whole ? mapH(r.range(55, 190), 55, 190, 45, 95) : mapH(r.range(55, 130), 55, 130, 30, 66), r.pick(['glass', 'modern', 'masonry', 'glass']), r.range(2, 7)) : null });
    }
    u += w;
  }
}
for (let zi = 1; zi <= 7; zi++) {
  const idB = 'B' + zi, idC = 'C' + zi;
  const westEnd = Math.min(...lots.filter((l) => l.block === idB).map((l) => l.minX)), eastEnd = Math.max(...lots.filter((l) => l.block === idC).map((l) => l.maxX));
  fill(idB, b(idB).minX, westEnd, -1); fill(idC, eastEnd, b(idC).maxX, 1);
}
// The perimeter: one row of tall plain buildings that closes every view out of the level.
for (const bl of blocks) if (bl.outer) {
  const r = rng.fork('outer' + bl.id), alongX = bl.maxX - bl.minX > bl.maxZ - bl.minZ;
  const lo = alongX ? bl.minX : bl.minZ, hi = alongX ? bl.maxX : bl.maxZ;
  const fronts = []; if (bl.maxZ <= BOUND.minZ + 60) fronts.push('S'); if (bl.minZ >= BOUND.maxZ - 60) fronts.push('N'); if (bl.maxX <= BOUND.minX + 60) fronts.push('E'); if (bl.minX >= BOUND.maxX - 60) fronts.push('W');
  let u = lo;
  while (u < hi - 1) {
    let w = r.range(44, 70); if (hi - (u + w) < 34) w = hi - u;
    addLot({ block: bl.id, minX: alongX ? u : bl.minX, maxX: alongX ? u + w : bl.maxX, minZ: alongX ? bl.minZ : u, maxZ: alongX ? bl.maxZ : u + w, fronts: fronts.length ? fronts : ['S'], floors: r.int(3, 4), outer: true,
      groundFloor: r.pick(['retail', 'lobby', 'lobby', 'garage']), style: nextArch(), arch: true,
      tower: r.chance(0.8) ? T(capH(r.range(60, 200), alongX ? u + 25 : (bl.minX + bl.maxX) / 2), r.pick(['glass', 'modern', 'masonry', 'glass']), r.range(1, 5)) : null });
    u += w;
  }
}
// Round 4: the two round corner drums (4 Times Square's 8-storey cylinder at Broadway/43rd, 3 Times Square's 7-storey
// rotunda at 7th Ave/42nd). The corner square is carved out of the podium lot; src/world/landmarks builds the drum.
// Added before the lot82 splice so that no existing lot id (or rng draw) shifts.
addLot({ id: 'four_ts_n', block: 'C6', minX: 59.07, maxX: 125, minZ: 128, maxZ: 138, fronts: ['N'], floors: 10, style: 'glass_curtain', signs: [{ f: 'N', y0: 6, y1: 30, u0: -28, u1: -0.01 }], drum: { x: 59.07, z: 138, r: 10, floors: 8, kind: 'four' } });
addLot({ id: 'three_ts_s', block: 'B6', minX: -65, maxX: -25, minZ: 180, maxZ: 190, fronts: ['S'], floors: 9, style: 'glass_curtain', signs: [{ f: 'S', y0: 6, y1: 40, u0: -34, u1: -0.01 }], drum: { x: -25, z: 180, r: 10, floors: 7, kind: 'three' } });
// Round 6: 42nd Street theatre fronts (custom lots, built in src/world/landmarks/theatres.js), appended after the perimeter loop.
for (const t of [
  { id: 'new_amsterdam', custom: 'new_amsterdam', block: 'B7', minX: -93, maxX: -70, minZ: 220, maxZ: 281, fronts: ['N', 'S'], floors: 10, h: 46, style: 'limestone_block' },
  { id: 'eltinge_front', custom: 'eltinge', block: 'B7', minX: -190, maxX: -166, minZ: 220, maxZ: 251, fronts: ['N'], floors: 8, h: 34, style: 'limestone_block' },
  { id: 'new_victory', custom: 'new_victory', block: 'B6', minX: -86.7, maxX: -65, minZ: 159, maxZ: 190, fronts: ['S'], floors: 5, h: 21, style: 'brick_commercial' },
  // Round 7: Todd Haimes-style glass curtain wall (10 storeys) and Times Square Theater-style limestone front, west of the New Victory.
  // The real TST is ~32 m wide; its lot width is compressed to 22 m to fit the 45 m free span of lot77 (the Lyric arch is skipped).
  { id: 'todd_haimes', custom: 'todd_haimes', block: 'B6', minX: -141.2, maxX: -118.2, minZ: 159, maxZ: 190, fronts: ['S'], floors: 10, h: 53, style: 'glass_curtain' },
  { id: 'times_sq_theatre', custom: 'tst_theatre', block: 'B6', minX: -114.7, maxX: -92.7, minZ: 159, maxZ: 190, fronts: ['S'], floors: 3, h: 15, style: 'limestone_block' },
]) {
  const { h, ...o } = t; addLot({ ...o, groundFloor: 'custom', sign: null });
  lots[lots.length - 1].height = h;
}
// Round 9: the two narrow wings flanking the Times Square Theatre front (the Lyric's 42nd St frontage), cream terracotta.
for (const w of [{ id: 'lyric_e', minX: -92.7, maxX: -86.7 }, { id: 'lyric_w', minX: -118.2, maxX: -114.7 }]) {
  addLot({ id: w.id, custom: w.id, block: 'B6', minX: w.minX, maxX: w.maxX, minZ: 159, maxZ: 190, fronts: ['S'], floors: 4, groundFloor: 'custom', style: 'limestone_block', sign: null });
  lots[lots.length - 1].height = 15.5;
}
// Round 12: the 15-storey Renaissance Revival hotel at the 8th Ave / 43rd St corner (east side), appended so no lot id or rng draw shifts.
addLot({ id: 'tsq_hotel', block: 'B5', minX: -259, maxX: -216.4, minZ: 87, maxZ: 110, fronts: ['W', 'S'], floors: 4, style: 'limestone_block', groundFloor: 'retail', sign: 'HOTEL', outer: true, tower: T(55, 'masonry', 0) });
lots[lots.length - 1].height = 4.6 + 3 * 3.5 + 1.1;
// Round 13: the theatre blocks on 44th/45th (Broadhurst, Schoenfeld, Music Box; Shubert alley gap). Appended so no earlier rng draw shifts.
addLot({ id: 'broadhurst', block: 'B4', minX: -185, maxX: -154, minZ: 0, maxZ: 31, fronts: ['S'], floors: 5, style: 'limestone_block', groundFloor: 'retail', marquee: true, outer: true });
lots[lots.length - 1].height = 4.6 + 4 * 3.5 + 1.1;
addLot({ id: 'schoenfeld', block: 'B4', minX: -178, maxX: -149, minZ: -31, maxZ: 0, fronts: ['N'], floors: 6, style: 'brick_commercial', groundFloor: 'retail', marquee: true, outer: true });
lots[lots.length - 1].height = 4.6 + 5 * 3.5 + 1.1;
addLot({ id: 'music_box', block: 'B3', minX: -182, maxX: -152, minZ: -111, maxZ: -49, fronts: ['S'], floors: 3, style: 'limestone_block', groundFloor: 'custom', custom: 'music_box', sign: null, marquee: false, outer: true });
lots[lots.length - 1].height = 17.5;
// Round 14: Hayes-style brick front between the St James-style lot (lot66) and lot67 on W 44th (appended: no rng shift)
addLot({ id: 'hayes', custom: 'hayes', block: 'B5', minX: -178.5, maxX: -155.5, minZ: 49, maxZ: 110, fronts: ['N'], floors: 3, groundFloor: 'custom', style: 'prewar_brick', sign: null, outer: true });
lots[lots.length - 1].height = 14.2;
// Round 15 (L169): the Lambs Club Building (128-132 W 44th, 1905, six-storey Georgian front; 76 ft frontage) takes the east 23.2 m of lot73
// plus its 30.6 m depth; the Town Hall-height block behind it is the rear lot. Appended so no earlier rng draw shifts.
addLot({ id: 'lambs', custom: 'lambs', block: 'C5', minX: 147, maxX: 170.21085411310196, minZ: 49, maxZ: 79.6, fronts: ['N'], floors: 10, groundFloor: 'custom', style: 'prewar_brick', sign: null, outer: true });
lots[lots.length - 1].height = 40.5;
addLot({ id: 'lambs_rear', block: 'C5', minX: 147, maxX: 170.21085411310196, minZ: 79.6, maxZ: 110, fronts: ['S'], floors: 5, style: 'limestone_block', groundFloor: 'lobby', sign: null, outer: true });
lots[lots.length - 1].height = 4.6 + 4 * 3.5 + 1.1;
// Round 16 (L171): the 1903 Beaux-Arts theatre at 139-141 W 44th (13 m frontage) takes the west end of lot62 and is lowered to its real four storeys;
// its 45th St auditorium block (lot61's west end) is a five-storey tan-brick wall; the 22-storey annex stands east of it; the rest of lot62 keeps its old look.
addLot({ id: 'hudson', custom: 'hudson', block: 'C4', minX: 140.29, maxX: 153.29, minZ: 0, maxZ: 31, fronts: ['S'], floors: 4, groundFloor: 'custom', style: 'limestone_block', sign: null, outer: true });
lots[lots.length - 1].height = 16.9;
addLot({ id: 'hudson_aud', block: 'C4', minX: 140.29, maxX: 165.7, minZ: -31, maxZ: 0, fronts: ['N'], floors: 5, style: 'prewar_brick', groundFloor: 'lobby', sign: null, outer: true });
lots[lots.length - 1].height = 22;
addLot({ id: 'hudson_e', block: 'C4', minX: 171.65, maxX: 183.4, minZ: 0, maxZ: 31, fronts: ['S'], floors: 12, style: 'curtain_blue', groundFloor: 'lobby', sign: null, outer: true });
// the two glass-and-tile alley-end shops of Shubert Alley (x -121..-112 stays open between the Shubert/Booth and One Astor Plaza)
for (const [id, z0, z1, f] of [['alley_shop_s', 29, 31, 'S'], ['alley_shop_n', -31, -29, 'N']])
  { addLot({ id, block: 'B4', minX: -121, maxX: -112, minZ: z0, maxZ: z1, fronts: [f], floors: 2, style: 'glass_curtain', groundFloor: 'retail', sign: 'THEATRE', outer: true }); lots[lots.length - 1].height = 8; }
// Round 18 (L176): 1903 Beaux-Arts theatre at 149-157 W 45th (26.8 m frontage) takes the west of lot50
addLot({ id: 'lyceum', custom: 'lyceum', block: 'C3', minX: 82, maxX: 108.8, minZ: -80, maxZ: -49, fronts: ['S'], floors: 5, groundFloor: 'custom', style: 'limestone_block', sign: null, outer: true });
lots[lots.length - 1].height = 26.5;
// Round 20 (L180): 1910 Beaux-Arts theatre at 205 W 46th (42.4 m frontage) takes the west of lot38, flush against the hotel stand-in lot36
addLot({ id: 'lunt', custom: 'lunt', block: 'B2', minX: -165.36, maxX: -122.98, minZ: -159, maxZ: -129, fronts: ['S'], floors: 4, groundFloor: 'custom', style: 'limestone_block', sign: null, outer: true });
lots[lots.length - 1].height = 22;
// Round 25 (L200): 1926 Spanish-style theatre at 256 W 47th (30.5 m frontage, flush against the Edison podium lot37), plus a low brick block for the lot36 remainder to the west
addLot({ id: 'krapp_spanish', custom: 'krapp_spanish', block: 'B2', minX: -195.84, maxX: -165.358, minZ: -190, maxZ: -162, fronts: ['N'], floors: 4, groundFloor: 'custom', style: 'brick_commercial', sign: null, marquee: false, outer: true });
lots[lots.length - 1].height = 18;
addLot({ id: 'b2_w47', block: 'B2', minX: -222.17003860417753, maxX: -195.84, minZ: -190, maxZ: -162, fronts: ['N'], floors: 4, style: 'prewar_brick', groundFloor: 'garage', sign: null, outer: true });
lots[lots.length - 1].height = 17;
// Round 28 (L215): the 1921 Georgian Revival hall on W 43rd St takes the south 30.6 m of lot74 (x 170.21-208.31); the remainders keep lot74's generic look (appended so no rng draw shifts)
addLot({ id: 'hall_rear', block: 'C5', minX: 170.21085411310196, maxX: 208.31, minZ: 49, maxZ: 79.4, fronts: ['N'], floors: 10, style: 'curtain_blue', groundFloor: 'garage', sign: null, outer: true });
lots[lots.length - 1].height = 37.2;
addLot({ id: 'hall_east', block: 'C5', minX: 208.31, maxX: 218.0975393112749, minZ: 49, maxZ: 110, fronts: ['N', 'S'], floors: 10, style: 'curtain_blue', groundFloor: 'garage', sign: null, outer: true });
lots[lots.length - 1].height = 37.2;
// Round 30 (L223): 1928 theatre front at 243 W 47th St (30.5 m frontage, flush against the Broadway tower podium); lot27 keeps the west 8 m as a low garage
addLot({ id: 'drama_1928', custom: 'drama_1928', block: 'B1', minX: -175.48, maxX: -145, minZ: -238, maxZ: -208, fronts: ['S'], floors: 4, groundFloor: 'custom', style: 'limestone_block', sign: null, marquee: false, outer: true });
lots[lots.length - 1].height = 19;
// Round 33 (L230): 1928 loft and office building at 151 W 46th St, the east 16 m of lot41 next to the church's clergy house
addLot({ id: 'loft_1928', custom: 'loft_1928', block: 'C2', minX: 101.855, maxX: 117.85501320753247, minZ: -159, maxZ: -129, fronts: ['S'], floors: 14, groundFloor: 'custom', style: 'prewar_brick', sign: null, marquee: false, outer: true });
lots[lots.length - 1].height = 51.2;
// Round 34 (L238): a row of three narrow walk-up pub and shop fronts around 121 W 45th St, the west 19.8 m of lot53. The lot height stays 23.2
// (above the modelled roofs) so the neighbours' party walls do not change.
addLot({ id: 'walkups_w45', custom: 'walkups_w45', block: 'C3', minX: 181.62750793341547, maxX: 201.4, minZ: -80, maxZ: -49, fronts: ['S'], floors: 5, groundFloor: 'custom', style: 'prewar_brick', sign: null, marquee: false, outer: true });
lots[lots.length - 1].height = 23.200000000000003;
// Shubert Alley stays a through passage: the two end shops were full-width and sealed it, so they are dropped here and the
// booth builder (theatres.js) puts narrower kiosks, bollards and paving in their place (splice, so lot rng seeds do not shift)
for (const id of ['alley_shop_s', 'alley_shop_n']) { const i = lots.findIndex((l) => l.id === id); if (i >= 0) lots.splice(i, 1); }
// Round 3: One Bryant Park's lot (podium + tower) replaces the random lot that overlapped it.
{ const i = lots.findIndex((l) => l.id === 'lot82'); if (i >= 0) lots.splice(i, 1); }
// Round 7: lot77 (x -213.7..-168.7 north of 42nd) is replaced by the two theatre fronts above.
{ const i = lots.findIndex((l) => l.id === 'lot77'); if (i >= 0) lots.splice(i, 1); }
{ const i = lots.findIndex((l) => l.id === 'hudson_e'); if (i >= 0) lots.splice(i, 1); }   // L212: now inside the lot62 'gerard' lot
// Round 3: the theatre rows between 7th and 8th Aves keep their real 5-6 storey fronts (Shubert/Booth, Broadhurst/Majestic).
{
  const low = (id, floors, extra) => {
    const l = lots.find((o) => o.id === id); if (!l) return;
    l.floors = floors; l.height = 4.6 + (floors - 1) * 3.5 + 1.1; delete l.tower; Object.assign(l, extra);
  };
  low('lot57', 5, { style: 'limestone_block' }); low('lot58', 6, { style: 'limestone_block', marquee: true });
  low('lot55', 5, { style: 'brick_commercial' }); low('lot56', 5, { style: 'brick_commercial', marquee: true });
  low('lot79', 5, {}); low('lot81', 5, {});
  // 620 Eighth Avenue: the cruciform glass tower (228 m roof) with its 4-storey podium
  const nyt = lots.find((o) => o.id === 'lot118');
  if (nyt) { nyt.floors = 4; nyt.height = 4.6 + 3 * 3.5 + 1.1; nyt.tower = T(228, 'glass', 0); }
  // 1 Bryant Park-adjacent Candler-style tower on 42nd, south side
  const cd = lots.find((o) => o.id === 'lot88'); if (cd) { cd.tower = T(107, 'masonry', 3); cd.style = 'limestone_block'; cd.floors = 5; cd.height = 4.6 + 4 * 3.5 + 1.1; cd.custom = 'candler'; }
  // Knickerbocker Hotel (1466 Broadway, 59 m, red brick shaft + copper mansard) beside the slim Bush Tower (130 W 42nd, 132 m)
  const kb = lots.find((o) => o.id === 'bush');
  if (kb) { kb.floors = 12; kb.height = 4.6 + 11 * 3.5 + 1.1; kb.style = 'prewar_brick'; kb.tower = T(132, 'masonry', 0); }
  // Round 6: three theatre fronts on 42nd between 7th and 8th (src/world/landmarks/theatres.js); they take their slices out of
  // the neighbouring random lots (x positions along the street are estimates; only the order of the buildings is documented).
  const nar = (id, o) => { const l = lots.find((q) => q.id === id); if (l) Object.assign(l, o); };
  nar('lot88', { maxX: -93 });        // Candler tower lot gives up its east 23 m to the Art Nouveau theatre
  nar('lot84', { maxX: -190 });       // and lot84 / lot86 each give a slice to the cream-terracotta arch front
  nar('lot86', { minX: -166 });
  // Round 10: south side of 42nd. lot86 = Tussauds/Liberty frontage under a 44-storey hotel shaft; lot84 = the AMC glass multiplex
  // (34 m, same height as the Eltinge glass box); Candler (lot88) gets a custom 5-storey podium (src/world/landmarks/theatres.js).
  nar('lot86', { floors: 8, height: 34, style: 'glass_curtain', tower: T(135, 'glass', 6), groundFloor: 'lobby', signs: [{ f: 'N', y0: 7, y1: 26, u0: 2, u1: -2 }] });
  nar('lot84', { floors: 8, height: 34, style: 'glass_curtain', groundFloor: 'lobby', marquee: true });
  // Round 9: the theatre group now abuts 3 Times Square (New Victory touches its west end); the generic filler moves west
  // to the Hotel Carter / Westin end of the block, beyond Todd Haimes.
  nar('lot81', { minX: -213.7, maxX: -175, floors: 5, height: 4.6 + 4 * 3.5 + 1.1, style: 'brick_commercial', groundFloor: 'retail', sign: 'DELI' });
  nar('lot79', { minX: -175, maxX: -141.2, floors: 10, height: 4.6 + 9 * 3.5 + 1.1, style: 'limestone_block', groundFloor: 'retail', sign: 'HOTEL' });
  // Round 12: 8th Ave east side. lot54 = a 27-storey gold-brick hotel (about 96 m on the avenue, 30 m-deep shaft, terracotta cornice;
  // times-square-towers.js 'lot54'); lot65 keeps its south part as a modest brick block, its north 23 m becomes the 15-storey
  // tan-brick hotel at 43rd ('tsq_hotel', appended after the perimeter loop); lot46 (45th-46th) stays generic, with lower brick.
  nar('lot54', { floors: 5, height: 4.6 + 4 * 3.5 + 1.1, style: 'brick_commercial', groundFloor: 'retail', sign: 'HOTEL', tower: T(96, 'masonry', 0) });
  nar('lot65', { maxZ: 87, floors: 6, height: 4.6 + 5 * 3.5 + 1.1, style: 'prewar_brick' });
  // Round 13: 44th/45th theatre rows (Majestic | Broadhurst | Shubert on 44th; Jacobs/Golden | Schoenfeld | Booth on 45th) + Shubert Alley gap
  nar('lot56', { maxX: -185, floors: 6, height: 4.6 + 5 * 3.5 + 1.1, style: 'brick_commercial' });
  nar('lot58', { minX: -154, maxX: -121, floors: 6, height: 4.6 + 5 * 3.5 + 1.1, custom: 'shubert', groundFloor: 'custom', sign: null, marquee: false });
  nar('lot55', { maxX: -178, floors: 6, height: 24, marquee: false, custom: 'golden_jacobs', groundFloor: 'custom', sign: null });
  // Round 14: St James-style front on lot66; Hayes sliver and a lower brick lot67
  nar('lot66', { maxX: -178.5, custom: 'st_james', groundFloor: 'custom', sign: null, floors: 5, height: 20.6, style: 'limestone_block', tower: null });
  nar('lot67', { minX: -155.5, floors: 5, height: 4.6 + 4 * 3.5 + 1.1, style: 'brick_commercial', sign: 'RESTAURANT', tower: null });
  nar('lot57', { minX: -149, maxX: -121, floors: 6, height: 4.6 + 5 * 3.5 + 1.1, style: 'limestone_block', custom: 'booth', groundFloor: 'custom', sign: null, marquee: false });
  nar('lot47', { maxX: -182 });
  nar('lot46', { floors: 7, height: 4.6 + 6 * 3.5 + 1.1, style: 'brick_commercial' });
  // Round 15 (L169): lot73 keeps the west 16 m as a cream-masonry tower stand-in; the Lambs Club Building takes the east end ('lambs').
  nar('lot73', { maxX: 147, floors: 17, height: 4.6 + 16 * 3.5 + 1.1, style: 'stone_office', sign: null, tower: null });
  // Round 16 (L171): Hudson-style theatre + auditorium wall take the west of lot62/lot61; lot62 keeps the 22-storey annex slice (x 153.29-171.65)
  nar('lot62', { minX: 153.29, maxX: 171.65, floors: 20, height: 4.6 + 19 * 3.5 + 1.1 });
  nar('lot61', { minX: 165.7 });
  // Round 17 (L174): Belasco-style front on lot64
  nar('lot64', { custom: 'belasco', groundFloor: 'custom', sign: null, marquee: false, floors: 5, height: 21.8, style: 'prewar_brick', tower: null });
  // Round 18 (L176): lot50 keeps the east remainder (about 30 m) beside the Lyceum-style front
  nar('lot50', { minX: 108.8 });
  // Round 19 (L178): Krapp-style neoclassical theatre front on the schoenfeld lot
  nar('schoenfeld', { custom: 'schoenfeld', groundFloor: 'custom', sign: null, marquee: false, floors: 6, height: 23.2, style: 'brick_commercial' });
  // Round 20 (L180): lot38 keeps the east 24 m as a plausible five-storey Broadway-corner block beside the theatre
  nar('lot38', { minX: -122.98, floors: 5, height: 19.7, style: 'brick_commercial', groundFloor: 'retail', sign: null });
  // Round 21 (L184): Krapp-style neoclassical theatre front on the broadhurst lot
  nar('broadhurst', { custom: 'broadhurst', groundFloor: 'custom', sign: null, marquee: false, floors: 6, height: 23.2, style: 'brick_commercial' });
  // Round 22 (L187): Spanish-style 1927 theatre front: lot56 widens west to x -229 (44 m) and lot54 keeps the west 30 m under its tower
  nar('lot54', { maxX: -229 });
  nar('lot56', { minX: -229, custom: 'majestic', groundFloor: 'custom', sign: null, marquee: false, floors: 6, height: 26, style: 'brick_commercial' });
  // Round 23 (L191): 1923 Krapp-style auditorium on W 46th St with an entrance wing on W 45th St (lot47, x -214.2..-182)
  nar('lot47', { custom: 'imperial', groundFloor: 'custom', sign: null, marquee: false, floors: 5, height: 22, style: 'limestone_block' });
  // Round 24 (L197): 1926 four-storey neo-Renaissance restaurant/office front at 234 W 44th St (lot67, x -155.5..-129.66)
  nar('lot67', { custom: 'dining_front', groundFloor: 'custom', sign: null, marquee: false, floors: 4, height: 16.8, fronts: ['N'], style: 'brick_commercial' });
  // Round 25 (L200): 1926 Spanish-style theatre front on W 47th St takes the east 30.5 m of lot36's north 28 m (the hotel stand-in keeps the rest)
  nar('lot36', { minZ: -162, fronts: ['S'] });
  // Round 26 (L203): 1895 Gothic church front with two brick houses on W 46th St (lot43)
  nar('lot43', { custom: 'gothic_church', groundFloor: 'custom', sign: null, marquee: false, floors: 4, height: 22, fronts: ['S'], style: 'limestone_block', tower: null });
  // Round 27 (L212): 1893 German-Renaissance apartment hotel (13 storeys, bowed bays, step gables) takes lot62 plus the former hudson_e slice (x 153.29-183.4, spliced below)
  nar('lot62', { minX: 153.29, maxX: 183.4, custom: 'gerard', groundFloor: 'custom', sign: null, marquee: false, floors: 13, height: 44.2, fronts: ['S'], style: 'limestone_block', tower: null });
  // Round 28 (L215): 1921 Georgian Revival concert-hall front on W 43rd St (lot74's south 30.6 m; remainders hall_rear / hall_east are appended above)
  nar('lot74', { maxX: 208.31, minZ: 79.4, custom: 'concert_hall', groundFloor: 'custom', sign: null, marquee: false, floors: 4, height: 24, fronts: ['S'], style: 'brick_commercial', tower: null });
  // Round 29 (L221): 1931 Art Deco hotel street front on W 47th St (lot37; extents, floors and height unchanged, the tower stays in the backdrop)
  nar('lot37', { custom: 'deco_hotel', groundFloor: 'custom', sign: null, marquee: false });
  // Round 30 (L223): lot27 gives its east 30.5 m to the 'drama_1928' theatre front (appended above)
  nar('lot27', { maxX: -175.48, floors: 5, height: 19.7, style: 'prewar_brick', groundFloor: 'lobby', sign: null, tower: null });
  // Round 31 (L225): 1926-27 office block and theatre wing on Broadway, 43rd to 44th (lot paramount; extents, floors, height, tower and screens unchanged)
  nar('paramount', { custom: 'paramount', groundFloor: 'custom', sign: null, marquee: false });
  // L228: the 1894 Romanesque school front on W 46th St (no rng draws, so nothing else moves)
  nar('lot52', { custom: 'school_1894', groundFloor: 'custom', sign: null, marquee: false, floors: 5, height: 21.7, style: 'brick_commercial', tower: null, fronts: ['N'] });
  // L230: lot41 gives its east 16 m to the 'loft_1928' front (appended above); the remainder keeps its look
  nar('lot41', { maxX: 101.855 });
  // L238: lot53 gives its west 19.8 m to the 'walkups_w45' row (appended above); the remainder is the tall tan-brick neighbour
  nar('lot53', { minX: 201.4, groundFloor: 'lobby', sign: null, tower: T(51, 'deco', 0.8) });
}
// 1585 Broadway: the real base is about six storeys (the setbacks and the curved mechanical band come at floors 4-5), the glass tower rises from it to 209 m.
{ const bt = lots.find((l) => l.id === 'bank_tower'); if (bt) { bt.floors = 6; bt.height = 4.6 + 5 * 3.5 + 1.1; bt.tower = T(209, 'glass', 0); bt.signs = [{ f: 'E', y0: 6, y1: 15 }, { f: 'S', y0: 7, y1: 21, u0: -30, u1: -0.01 }]; } }
// Times Square Tower: a sheer full-block prism (no setbacks), so the shaft takes the whole lot (inset 0).
{ const st = lots.find((l) => l.id === 'seven_ts'); if (st) st.tower = T(221, 'glass', 0); }
// 20 Times Square (EDITION hotel, 157 m roof): a ~30 m street wall under a wraparound LED screen; the shaft sets back from the street faces inside the branch (inset 0).
{ const t = lots.find((l) => l.id === 'twenty_ts'); if (t) { t.floors = 8; t.height = 30.5; t.tower = T(157.3, 'glass', 0); t.signs = [{ f: 'W', y0: 6.5, y1: 29, whole: true }, { f: 'S', y0: 6.5, y1: 29, u0: 0, u1: 30, whole: true }]; } }
// 1568 Broadway (46-storey tower, 177.3 m): wraparound LED screen on the ~33 m podium, sheer shaft in the branch (inset 0).
{ const t = lots.find((l) => l.id === 'palace'); if (t) { t.tower = T(177.3, 'glass', 0); t.signs = [{ f: 'W', y0: 6.5, y1: 33, whole: true }, { f: 'N', y0: 6.5, y1: 33, u0: 0, u1: 34, whole: true }]; } }
// 1500 Broadway (33 storeys, 119.5 m): a flush bronze glass slab over the full block front; the branch sets back 1.5 m itself (inset 0).
{ const t = lots.find((l) => l.id === 'fifteen_hundred'); if (t) { t.tower = T(119.5, 'glass', 0); t.signs = [{ f: 'W', y0: 6.5, y1: 33, whole: true }, { f: 'N', y0: 6, y1: 30, u0: -28, u1: -0.01 }, { f: 'S', y0: 6, y1: 30, u0: 0, u1: 28 }]; } }
const store = lots.find((l) => l.id === 'voltex_store');
store.door = { x: store.minX, z: -143.5, facing: 'W' };
// Screens placed outright (src/world/billboards): the store's two blades, standing out over the pavement at each end of
// its big screen, two-sided, so the name is read from far up and down the avenue. a to b is left to right seen from the front.
const screens = [];
for (const z of [store.minZ + 0.55, store.maxZ + 0.05]) {
  // (y1 58: tall enough to clear the neighbours' projecting screens in the sightline down the avenue from 150 m either way)
  const xa = store.minX - 5.6, xb = store.minX - 0.1, o = { y0: 9.7, y1: 58, kind: 'voltex', own: 'voltex', lot: 'voltex_store' };
  screens.push({ a: [xa, z + 0.25], b: [xb, z + 0.25], ...o }, { a: [xb, z - 0.25], b: [xa, z - 0.25], ...o });
}
// and a rooftop sign set back 2 m from the parapet, over the wrap-round screen, facing the avenue
screens.push({ a: [store.minX + 2, store.minZ + 2.5], b: [store.minX + 2, store.maxZ - 2.5], y0: 28.8, y1: 35, kind: 'voltex', own: 'voltex', lot: 'voltex_store' });

// ---- intersections -------------------------------------------------------------------------
const intersections = [];
for (const sx of streets.filter((s) => s.axis === 'z')) for (const sz of streets.filter((s) => s.axis === 'x')) {
  intersections.push({ id: `${sz.id}_${sx.id}`, x: sx.c, z: sz.c, halfX: sx.half, halfZ: sz.half, signals: true });
}

// ---- the plazas (for the street module's paving, the props and the pedestrians) --------------
// Each is the wedge of one block between the avenue's sidewalk and the Broadway building line.
const plazas = [
  { id: 'duffy', block: 'B2', z0: zN('B2'), z1: zS('B2'), line: bwayWest, side: -1 },
  { id: 'marquis', block: 'B3', z0: zN('B3'), z1: zS('B3'), line: bwayWest, side: -1 },
  { id: 'bowtie', block: 'C4', z0: -5, z1: zS('C4'), line: bwayEast, side: 1 },
  { id: 'recruiting', block: 'C5', z0: zN('C5'), z1: zS('C5'), line: bwayEast, side: 1 },
  { id: 'one_ts', block: 'C6', z0: zN('C6'), z1: zS('C6'), line: bwayEast, side: 1 },
  { id: 'south', block: 'C7', z0: zN('C7'), z1: zS('C7'), line: bwayEast, side: 1 },
];
// The red steps on Duffy Square (TKTS): a stair of glowing red glass rising to the north, the
// ticket booth under its high end. Footprint and rise are the real ones.
const redSteps = { minX: -28, maxX: -14, minZ: -189, maxZ: -171, rise: 4.9, steps: 27 };

// ---- gameplay anchors ----------------------------------------------------------------------
const kerb7E = AVE.seventh + 7.8;      // the parking lane along the avenue's east kerb
const anchors = {
  voltex_store_door: { x: store.door.x - 0.6, y: CURB_H, z: store.door.z, heading: E },        // standing on the sidewalk, facing the door
  voltex_store_kerb: { x: kerb7E, y: 0, z: store.door.z, heading: S },                          // a car's length of free kerb opposite the door
  // the lead starts on the avenue's west pavement by the red steps, his car at the kerb in front of him, nose down the
  // avenue with the traffic: the driver's door opens onto the traffic lane, the passenger's onto clear pavement
  player_start: { x: -10.9, y: CURB_H, z: -160.6, heading: E },   // (two steps from the car's kerb-side door, facing it)
  player_car: { x: -kerb7E, y: 0, z: -160, heading: S, type: 'supercar' },
  feature_billboard: null,                                                                       // filled in below, from the lot that carries it
  // A clockwise lap by car: down the avenue from 48th St, west on 42nd, up 8th Ave, back east on 48th. All with the traffic.
  chase_loop: [[-1.65, -250], [-1.65, -160], [-1.65, -60], [-1.65, 40], [-1.65, 140], [-1.65, 190], [-4.5, 199.5], [-13, 203.35], [-90, 203.35], [-180, 203.35], [-258, 203.35], [-267.5, 200.5],
    [-272.35, 191], [-272.35, 100], [-272.35, 0], [-272.35, -100], [-272.35, -200], [-272.35, -264], [-269.5, -273], [-260, ST[48]], [-180, ST[48]], [-90, ST[48]], [-14, ST[48]], [-5, -275], [-1.65, -266]],
};
{
  const m = lots.find((l) => l.id === 'marquis'), zc = (m.minZ + m.maxZ) / 2;
  anchors.feature_billboard = { x: bwayWest(zc) + 1.2, y: 22, z: zc, lot: 'marquis', face: 'E', width: 52, height: 20 };
}
const spawn = {
  player: anchors.player_start,
  // spots the title-screen camera frames (the robber and getaway car are no longer placed)
  robber: { x: 60, y: CURB_H, z: stLine(46, 1) - 1.2, heading: S },
  robberPath: [[60, stLine(46, 1) - 1.2], [90, stLine(46, 1) - 1.2]],
  getawayCar: { x: 96, y: 0, z: ST[46] + 3.9, heading: E, type: 'sedan' },
  release: [
    { x: 11.5, z: -60, heading: S, name: '7th Ave at 45th St' }, { x: -11.5, z: 80, heading: N, name: '7th Ave at 43rd St' },
    { x: 60, z: ST[42] - 11, heading: W, name: '42nd St' }, { x: -60, z: ST[47] + 7.5, heading: E, name: '47th St' },
  ],
  police: [
    { x: -1.65, z: BOUND.minZ + 20, heading: S }, { x: AVE.eighth + 1.65, z: BOUND.maxZ - 20, heading: N }, { x: AVE.sixth + 1.65, z: BOUND.maxZ - 20, heading: N },
    { x: BOUND.maxX - 20, z: ST[42] - 1.65, heading: W }, { x: BOUND.minX + 20, z: ST[42] + 1.65, heading: E }, { x: BOUND.minX + 20, z: ST[46], heading: E }, { x: BOUND.maxX - 20, z: ST[45], heading: W },
  ],
};

// ---- parked cars ---------------------------------------------------------------------------
const parked = [{ x: anchors.player_car.x, z: anchors.player_car.z, heading: anchors.player_car.heading, type: anchors.player_car.type, color: 1, hero: true }];
{
  const r = rng.fork('parked');
  const types = ['sedan', 'taxi', 'hatch', 'suv', 'taxi', 'sedan', 'pickup', 'taxi'];
  const keep = [anchors.player_car, anchors.voltex_store_kerb, spawn.getawayCar];
  for (const s of streets) for (const p of s.parking) {
    for (let t = s.from + 30; t < s.to - 30; t += r.range(6.6, 12)) {
      const x = s.axis === 'x' ? t : s.c + p, z = s.axis === 'x' ? s.c + p : t;
      const nearCross = intersections.some((i) => Math.abs(i.x - x) < i.halfX + 11 && Math.abs(i.z - z) < i.halfZ + 11);
      const central = Math.abs(x) < 150 && z > ST[48] && z < ST[41];
      // the avenue through the square is bus lane and taxi stand: few cars stand there
      const p0 = s.id === 'seventh' ? 0.14 : s.major ? 0.14 : central ? 0.3 : 0.08;
      if (nearCross || keep.some((k) => Math.hypot(x - k.x, z - k.z) < 13) || !r.chance(p0)) continue;
      const dir = s.oneway || (s.axis === 'x' ? Math.sign(p) : -Math.sign(p));
      parked.push({ x, z, heading: s.axis === 'x' ? (dir > 0 ? E : W) : (dir > 0 ? S : N), type: r.pick(types), color: r.int(0, 11) });
    }
  }
}

// ---- pedestrians (read by src/game/peds.js when a level provides it) --------------------------
// lines: where people walk. axis 'z' lines may slant (lat is x at s = s0, k the slope dx/dz), so a line
// can follow the Broadway plazas. `at` is the avenue or street whose signals the line obeys when it
// crosses a road. walkers: [line index, position along it, direction]. groups: [line, position, direction, n]:
// n (2 to 4) people who walk together. standers: [x, z, heading, pose, seat height]: pose is 'look' (up at the
// screens), 'photo' (a phone held up), 'sit' (on a bench) or nothing. umbrellas: the times of day in which the
// people who own an umbrella have it up. count is a cap; ?peds=N thins the same layout evenly.
// The square at night is crowded: about 380 people, most of them on the plazas and the avenue's pavements between
// 42nd and 47th Street, a few on each side street.
// Cameos: people who only stand somewhere and are seen (non-interactive, nobody to talk to; on-screen text only, no voice).
// src/game/peds.js places them: { id, who (a character kind), anchor (in anchors below), dx, dz (metres from it), heading }
const cameos = [];
const peds = { count: 420, umbrellas: ['dusk'], lines: [], walkers: [], groups: [], standers: [] };
{
  const r = rng.fork('peds'), PL = { minZ: BOUND.minZ + 34, maxZ: BOUND.maxZ - 34, minX: BOUND.minX + 34, maxX: BOUND.maxX - 34 };
  const L = (o) => peds.lines.push({ w: 1.2, k: 0, s0: 0, ...o }) - 1;
  const aveW = L({ axis: 'z', lat: -12, w: 1.7, min: PL.minZ, max: PL.maxZ, at: 0 }), aveE = L({ axis: 'z', lat: 12, w: 1.7, min: PL.minZ, max: PL.maxZ, at: 0 });
  // the north plaza (Broadway west of the avenue, 45th to 47th) and the south plaza (east of it, 44th to 42nd)
  const nA = L({ axis: 'z', lat: bwayWest(0) + 6, k: BWAY_SLOPE, w: 2.2, min: -192, max: -47, at: 0 }), nB = L({ axis: 'z', lat: bwayWest(0) + 14.5, k: BWAY_SLOPE, w: 2.4, min: -168, max: -126, at: 0 });
  const sA = L({ axis: 'z', lat: bwayEast(0) - 6, k: BWAY_SLOPE, w: 2.2, min: 36, max: 192, at: 0 }), sB = L({ axis: 'z', lat: bwayEast(0) - 15, k: BWAY_SLOPE, w: 2.4, min: 56, max: 144, at: 0 });
  const s42n = L({ axis: 'x', lat: ST[42] - 12, w: 1.6, min: -200, max: 200, at: ST[42] }), s42s = L({ axis: 'x', lat: ST[42] + 12, w: 1.6, min: -200, max: 200, at: ST[42] });
  const s46 = L({ axis: 'x', lat: ST[46] + 7, w: 0.9, min: -200, max: 200, at: ST[46] }), s44 = L({ axis: 'x', lat: ST[44] - 7, w: 0.9, min: -200, max: 200, at: ST[44] });
  const s45 = L({ axis: 'x', lat: ST[45] - 7, w: 0.9, min: -200, max: 200, at: ST[45] }), s43 = L({ axis: 'x', lat: ST[43] + 7, w: 0.9, min: -200, max: 200, at: ST[43] });
  const put = (li, n, lo, hi) => { for (let i = 0; i < n; i++) peds.walkers.push([li, r.range(lo, hi), r.chance(0.5) ? 1 : -1]); };
  const band = (li, n, lo, hi) => { for (let i = 0; i < n; i++) peds.groups.push([li, r.range(lo, hi), r.chance(0.5) ? 1 : -1, r.pick([2, 2, 2, 3, 3, 4])]); };
  // most of the crowd is on the plazas and the avenue's sidewalks between 42nd and 47th: singly and in twos, threes and fours
  put(nA, 18, -188, -52); put(nB, 9, -166, -128); put(sA, 18, 44, 188); put(sB, 10, 60, 142);
  band(nA, 7, -186, -54); band(nB, 4, -164, -130); band(sA, 7, 46, 186); band(sB, 4, 62, 140);
  put(aveW, 14, -190, 200); put(aveE, 14, -190, 200); put(aveW, 4, -280, 290); put(aveE, 4, -280, 290); band(aveW, 6, -180, 190); band(aveE, 6, -180, 190);
  // thinner on 42nd Street and thinner still on the side streets
  put(s42n, 6, -150, 150); put(s42s, 5, -150, 150); band(s42n, 2, -120, 120); band(s42s, 1, -120, 120);
  put(s46, 4, -150, 150); put(s44, 4, -150, 150); put(s45, 3, -150, 150); put(s43, 3, -150, 150);
  // at the kerbs of the avenue's crossings: twos and threes who arrive together and wait for the walk signal
  for (const n of [46, 45, 44, 43]) for (const li of [aveW, aveE]) for (const d of [1, -1]) { const k = r.int(1, 3); for (let i = 0; i < k; i++) peds.walkers.push([li, ST[n] - d * (ST_HALF + r.range(0.7, 3.4)), d]); }
  // people standing: looking up at the screens, photographing them and each other, at the foot of the red steps
  const stand = (x, z, look, pose, seatH) => peds.standers.push([x, z, look, pose, seatH]);
  const lookAt = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
  const fb = anchors.feature_billboard;
  const sights = [[fb.x, fb.z], [fb.x, fb.z], [15, -150], [15, -60], [-15, 60], [24, 160], [-15, 20], [22, 150]];
  const gaze = (x, z) => { const t = r.pick(sights); return lookAt(x, z, t[0] + r.range(-8, 8), t[1] + r.range(-12, 12)); };
  const northSpot = () => { const z = r.range(-170, -131), x = bwayWest(z) + r.range(8, 23); return [x, z]; };
  const midSpot = () => { const z = r.range(-108, -58), x = Math.min(-17.5, bwayWest(z) + r.range(2.5, 9)); return [x, z]; };
  const southSpot = () => { const z = r.range(58, 142), x = bwayEast(z) - r.range(7, 20); return [Math.max(17.5, x), z]; };
  const spots = [northSpot, northSpot, northSpot, midSpot, southSpot, southSpot, southSpot];
  for (let i = 0; i < 46; i++) { const [x, z] = spots[i % spots.length](); stand(x, z, gaze(x, z), r.chance(0.8) ? 'look' : undefined); }
  for (let i = 0; i < 9; i++) { const [x, z] = spots[i % spots.length](); stand(x, z, gaze(x, z), 'photo'); }
  // one photographs the other (or the other two), who stand with their backs to the view
  for (let i = 0; i < 8; i++) {
    const [x, z] = spots[(i * 3) % spots.length](), a = gaze(x, z), d = r.range(2.2, 3.2), sx = x + Math.sin(a) * d, sz = z + Math.cos(a) * d;
    stand(x, z, a, 'photo'); stand(sx, sz, a + Math.PI); if (r.chance(0.4)) stand(sx + Math.cos(a) * 0.6, sz - Math.sin(a) * 0.6, a + Math.PI + r.range(-0.2, 0.2));
  }
  for (let i = 0; i < 10; i++) { const x = r.range(redSteps.minX + 1, redSteps.maxX - 1), z = redSteps.maxZ + r.range(1.2, 5); stand(x, z, r.chance(0.6) ? N + r.range(-0.4, 0.4) : S + r.range(-0.5, 0.5), r.chance(0.4) ? 'look' : undefined); }
  for (let i = 0; i < 5; i++) stand(store.door.x - r.range(1.2, 4.5), store.door.z + r.range(-9, 9), E + r.range(-0.5, 0.5));
  // sitting on the granite benches (0.52 m high, 0.62 m deep; src/world/landmarks builds them): facing the avenue or the plaza
  for (const [x, a, c] of [[-15.6, zN('B2') + 26, zS('B2')], [-15.6, zN('B3'), zS('B3')], [15.6, 2, zS('C4')], [15.6, zN('C5'), zS('C5')], [15.6, zN('C6'), 144]]) {
    for (let z = a + 4.5; z + 2.5 < c; z += 9.5) {
      const n = r.int(1, 3), used = [];
      for (let i = 0; i < n; i++) { const side = r.chance(0.5) ? 1 : -1, u = r.range(-2.1, 2.1); if (used.some((q) => q[0] === side && Math.abs(q[1] - u) < 0.7)) continue; used.push([side, u]); stand(x + side * 0.13, z + u, side > 0 ? E : W, 'sit', 0.52); }
    }
  }
  // queues at the vendors' carts: three or four in a line from the side the cart serves from
  for (const c of [[-19.5, -136, W], [20, 66, E], [11.6, -26.5, E], [-11.6, 131.5, W], [30, 138, S], [-19, -54, W], [25, 196.2, N]]) {
    const n = r.int(2, 4); for (let i = 0; i < n; i++) stand(c[0] + Math.sin(c[2]) * (1.5 + 0.78 * i) + r.range(-0.08, 0.08), c[1] + Math.cos(c[2]) * (1.5 + 0.78 * i) + r.range(-0.08, 0.08), c[2] + Math.PI + r.range(-0.15, 0.15));
  }
  // Shubert Alley: a short walking line inside the passage (own rng fork, appended last so no earlier draw shifts)
  { const al = L({ axis: 'z', lat: -116.5, w: 3.0, min: -26, max: 26, at: -116.5 }), ar = rng.fork('alley_peds');
    for (let i = 0; i < 6; i++) peds.walkers.push([al, ar.range(-24, 24), ar.chance(0.5) ? 1 : -1]); }
}

// ---- traffic (read by src/game/traffic.js when a level provides it) ---------------------------
// opening: [street id, lane offset, position along the street, speed]. Yellow cabs make up half of it.
const traffic = {
  count: 22,
  types: ['taxi', 'sedan', 'taxi', 'suv', 'taxi', 'hatch', 'sedan', 'taxi', 'pickup', 'taxi', 'suv'],
  opening: [
    ['seventh', -1.65, -86, 9], ['seventh', 1.65, -40, 9.5], ['seventh', -4.95, 14, 9], ['seventh', 4.95, 70, 9], ['seventh', -1.65, 100, 10], ['seventh', 1.65, 150, 9],
    ['seventh', -4.95, -230, 9], ['seventh', 1.65, -260, 9], ['w42', -1.65, 70, 9], ['w42', 1.65, -80, 9], ['w42', 4.95, 40, 9], ['w42', -4.95, -150, 9],
    ['w46', 0, -150, 8], ['w46', 0, 90, 8], ['w45', 0, 120, 8], ['w44', 0, -120, 8], ['w43', 0, 150, 8], ['w47', 0, -80, 8],
    ['eighth', 1.65, 150, 9], ['eighth', -1.65, -60, 9], ['sixth', 1.65, 80, 9], ['sixth', -4.95, -150, 9], ['w48', 0, 60, 8], ['w41', 0, -60, 8],
  ],
};

// ---- street life (src/world/landmarks builds the subway stairs and benches, src/world/props the rest) ----
const life = {
  // stairs down to the subway, at the kerb: heading is the way you face going down
  subways: [
    { x: -10.3, z: 178, heading: N, name: '42 ST' }, { x: 10.3, z: 234, heading: S, name: '42 ST' }, { x: -10.3, z: 62, heading: S, name: 'TIMES SQ' },
    { x: 10.3, z: -64, heading: N, name: '49 ST' }, { x: -10.3, z: -224, heading: N, name: '49 ST' },
  ],
  // the long granite benches between the avenue's sidewalk and the plazas
  benches: [],
  // vendors' carts: heading is the side they serve from
  carts: [{ x: -19.5, z: -136, heading: W }, { x: 20, z: 66, heading: E }, { x: 11.6, z: -26.5, heading: E }, { x: -11.6, z: 131.5, heading: W }, { x: 30, z: 138, heading: S }, { x: -19, z: -54, heading: W }, { x: 25, z: 196.2, heading: N }],
  // sidewalk sheds (scaffolding over the pavement): the lot and the face it stands against
  sheds: [{ lot: 'paramount', f: 'E', len: 18 }, { lot: 'bertelsmann', f: 'S', len: 16 }, { lot: 'three_ts', f: 'N', len: 16 }, { lot: 'voco', f: 'W', len: 14 }],
};
for (const [x, a, c] of [[-15.6, zN('B2') + 26, zS('B2')], [-15.6, zN('B3'), zS('B3')], [15.6, 2, zS('C4')], [15.6, zN('C5'), zS('C5')], [15.6, zN('C6'), 144]]) {
  for (let z = a + 4.5; z + 2.5 < c; z += 9.5) life.benches.push({ x, z, len: 5, heading: 0 });
}

// ---- fixed cameras (also the six proof shots) --------------------------------------------------
const shots = {
  street_wide: { cam: [-3.2, 1.7, 196], target: [-2, 16, 40], fov: 62 },                      // wide from the south, up the bowtie
  north_wide: { cam: [2.6, 3.2, -232], target: [-12, 9, -150], fov: 64 },                     // wide from the north, over the red steps
  crowd: { cam: [-27.5, 1.65, -150], target: [-6, 9, -60], fov: 68 },                         // street level on the north plaza
  storefront: { cam: [-5.5, 1.7, -127], target: [store.door.x + 4, 4.2, store.door.z + 1], fov: 55 },
  rooftop: { cam: [22, 44, 58], target: [-22, 10, -90], fov: 62 },                              // roof height at 44th St, looking north-west across the crossing
  plan: { cam: [0, 2100, 6], target: [0, 0, 5], fov: 19 },                                    // (north is up)
  corner: { cam: [-30, 1.7, 128], target: [22, 24, 168], fov: 62 },                           // the narrow tower from 43rd St
};

export const level = {
  id: 'times_square', name: 'Times Square', seed: SEED, curbH: CURB_H,
  brand: { name: 'Times Square', logo: '/assets/ui/times-square-title.webp' },
  // true north on the ground, [x, z]: Manhattan's avenues run 29 degrees east of north (uptown is -Z, west is -X), so
  // true north lies 29 degrees to the west of uptown (the map's N marker: src/game/hud.js)
  trueNorth: [-Math.sin(29 * Math.PI / 180), -Math.cos(29 * Math.PI / 180)],
  sun: { dir: [-0.975, 0.105, 0.195], color: 0xffb27a, intensity: 3.2 },
  bounds: BOUND,
  playable: { minX: BOUND.minX + 18, maxX: BOUND.maxX - 18, minZ: BOUND.minZ + 18, maxZ: BOUND.maxZ - 18 },
  tod: { default: 'night', order: ['night', 'dusk', 'sunset', 'midday'] },
  trees: false,                         // the square has none
  variety: true,                        // every building is its own version of its archetype (window height, sills, bars, lit rooms)
  plainPoles: true,                     // nor overhead wires or banners on its lamp posts
  propZone: { minX: -165, maxX: 165, minZ: -292, maxZ: 302 },   // street furniture and litter: the square and a block round it
  ledDaylight: true,                    // T2: LED boards stay vivid by day (billboards/led.js)
  steamThin: true,                      // T2: thin, low steam plumes (fx/index.js)
  skyFade: [220, 820],                  // T3: far towers go see-through over the real sky sooner (default 260..1250)
  towerRoofscape: true,                 // T2: crowns, setbacks, penthouses on the backdrop towers (backdrop/city.js)
  plazaPaving: true,                    // the Broadway plazas get their own pale paving and street furniture (src/world/street, src/world/props)
  leanMirror: true,                     // the road, what lies flat on it and small furniture are left out of the road's mirror pass
  duffyMonument: true,                 // the Duffy Square statue block is dressed as a granite plinth, Celtic cross and bronze figure (landmarks/theatres.js)
  tktsBooth: true,                     // the Duffy Square ticket booth is a glass-walled hall with a ticket wall, ribbed ceiling and bollards (landmarks/theatres.js)
  streets, blocks, alleys, lots, intersections, spawn, parked, shots, store,
  anchors, plazas, redSteps, peds, traffic, life, screens, cameos,
  broadway: { slope: BWAY_SLOPE, east: bwayEast, west: bwayWest, mid: bwayMid },
  grid: { AVE, ST },
  // the city beyond the level continues this grid (src/world/backdrop)
  backdrop: { gridX: 274, gridZ: 80, offZ: 40, halfX: 9, walkX: 15, halfZ: 5, walkZ: 9, tall: 1.5 },
  attract: [
    { from: [-3, 1.2, 214], to: [-3, 2.4, 176], lookFrom: [0, 14, 60], lookTo: [0, 20, 60], fov: 58, dur: 12 },
    { from: [-34, 1.6, -128], to: [-22, 1.7, -160], lookFrom: [-20, 5, -185], lookTo: [-21, 6, -190], fov: 55, dur: 11 },
    { from: [-6, 1.5, -122], to: [3, 1.6, -136], lookFrom: [18, 4, -143], lookTo: [18, 4.5, -144], fov: 48, dur: 10 },
    { from: [40, 40, 150], to: [20, 64, 210], lookFrom: [-10, 8, 20], lookTo: [-12, 6, -30], fov: 58, dur: 12 },
  ],
};

// ---- queries -------------------------------------------------------------------------------
// Is (x, z) inside a lot's footprint (the rectangle, cut by its diagonal face if it has one)?
export function inLot(l, x, z) {
  if (x < l.minX || x > l.maxX || z < l.minZ || z > l.maxZ) return false;
  if (!l.diag) return true;
  const xd = l.diag.xN + (l.diag.xS - l.diag.xN) * (z - l.minZ) / (l.maxZ - l.minZ);
  return l.diag.f === 'W' ? x >= xd : x <= xd;
}
const lotGrid = new Map();   // 40 m cells -> lots, so the query stays cheap with a few hundred lots
for (const l of lots) for (let gx = Math.floor(l.minX / 40); gx <= Math.floor(l.maxX / 40); gx++) for (let gz = Math.floor(l.minZ / 40); gz <= Math.floor(l.maxZ / 40); gz++) {
  const k = gx * 1000 + gz; if (!lotGrid.has(k)) lotGrid.set(k, []); lotGrid.get(k).push(l);
}
export function surfaceAt(x, z) {
  for (const s of streets) {
    const d = s.axis === 'x' ? Math.abs(z - s.c) : Math.abs(x - s.c);
    if (d <= s.half) return 'road';
  }
  const cell = lotGrid.get(Math.floor(x / 40) * 1000 + Math.floor(z / 40));
  if (cell) for (const l of cell) if (inLot(l, x, z)) return 'lot';
  return 'sidewalk';
}
export function groundY(x, z) { return surfaceAt(x, z) === 'road' ? 0 : CURB_H; }
