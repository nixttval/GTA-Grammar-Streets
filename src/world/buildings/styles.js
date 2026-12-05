// Facade styles. Each reads differently in rhythm (bay width, window proportion) and silhouette
// (cornice / parapet type). All material names are G.mats names from the contract.
//
// Brisbane archetypes (Phase 1, used by the Phase 2 adapter only): keys start with 'bne_' and no Times Square
// level lists them, so TS style selection is unchanged. BNE_STYLES maps map.json's bd.style family
// (render, stone, brick, concrete, glass) to its archetypes; timber and metal stay on the flat builder.
// None has fireEscape or a water tank (roof: 'plant'); most set verandah (the footpath awning, ground.js).
// New optional field: S.sideWalls (side and rear wall materials; default the TS list, one r.pick either way).
export const GROUND_H = 4.6, FLOOR_H = 3.5, PARAPET = 1.1;

export const STYLES = {
  brick_tenement: {
    walls: ['brick_red', 'brick_red', 'brick_brown', 'brick_tan'], trims: ['stone_limestone', 'brick_painted', 'terracotta'], base: ['stone_granite', 'cast_iron', 'brick_painted'],
    bay: [2.55, 3.05], winW: [1.05, 1.25], winH: 1.95, sill: 0.78, rev: 0.2, spRec: 0, pilaster: 0,
    cornice: 'bracket', corniceMats: ['metal_painted_green', 'cast_iron', 'terracotta', 'metal_painted_black', 'brick_painted'],
    frames: ['wood_painted', 'plastic_white', 'metal_painted_green', 'metal_painted_black'], lit: 'single', litP: 0.36, divX: 1, rail: 0.5,
    lintel: 0.26, sillProj: 0.07, ac: 0.16, fireEscape: true, roof: 'tank',
  },
  brick_commercial: {
    walls: ['brick_tan', 'brick_brown', 'brick_painted', 'brick_red'], trims: ['terracotta', 'stone_limestone'], base: ['stone_granite', 'cast_iron', 'stone_limestone'],
    bay: [3.5, 4.0], winW: [2.5, 2.9], winH: 2.25, sill: 0.72, rev: 0.22, spRec: 0.1, pilaster: 0.12,
    cornice: 'heavy', corniceMats: ['terracotta', 'stone_limestone', 'brick_painted'],
    frames: ['metal_painted_black', 'wood_painted', 'metal_painted_green'], lit: 'runs', litP: 0.34, divX: 3, rail: 0.74,
    lintel: 0.3, sillProj: 0.08, ac: 0.07, roof: 'tank',
  },
  stone_office: {
    walls: ['stone_limestone', 'stone_limestone', 'stucco'], trims: ['stone_limestone'], base: ['stone_granite'],
    bay: [3.0, 3.4], winW: [1.45, 1.65], winH: 2.2, sill: 0.8, rev: 0.25, spRec: 0.07, pilaster: 0.1,
    cornice: 'classical', corniceMats: ['stone_limestone'],
    frames: ['metal_dark', 'metal_painted_black', 'aluminium'], lit: 'runs', litP: 0.36, divX: 2, rail: 0.5,
    lintel: 0, sillProj: 0.09, ac: 0.02, belt: true, roof: 'plant',
  },
  concrete_modern: {
    walls: ['concrete_panel', 'concrete_dirty', 'concrete_panel'], trims: ['concrete_panel', 'concrete_dirty'], base: ['concrete_dirty', 'stone_granite', 'tile_black'],
    bay: [3.6, 4.0], winW: [3.2, 3.2], winH: 1.8, sill: 0.95, rev: 0.22, spRec: 0, pilaster: 0, ribbon: 0.34,
    cornice: 'flat', corniceMats: ['aluminium', 'metal_dark'],
    frames: ['aluminium', 'metal_dark'], lit: 'runs', litP: 0.4, divX: 3, rail: -1,
    lintel: 0, sillProj: 0.0, slab: true, ac: 0, roof: 'plant',
  },
  glass_curtain: {
    curtain: true, walls: ['glass_dark'], trims: ['aluminium', 'metal_dark'], base: ['stone_granite', 'tile_black', 'aluminium'],
    bay: [2.4, 2.9], lit: 'runs', litP: 0.42, divX: 2, rail: -1, cornice: 'cap', corniceMats: ['aluminium'], frames: ['aluminium'], roof: 'plant',
  },
  art_deco: {
    walls: ['stucco', 'stone_limestone', 'brick_tan'], trims: ['terracotta', 'stone_limestone', 'metal_painted_green'], base: ['stone_granite', 'tile_black', 'tile_green'],
    bay: [2.8, 3.2], winW: [1.35, 1.5], winH: 2.15, sill: 0.82, rev: 0.22, spRec: 0.2, pilaster: 0, fins: true,
    cornice: 'stepped', corniceMats: ['stone_limestone', 'terracotta'],
    frames: ['metal_dark', 'metal_painted_green', 'metal_painted_black'], lit: 'runs', litP: 0.33, divX: 2, rail: 0.33,
    lintel: 0, sillProj: 0.05, ac: 0.03, spandrelMats: ['terracotta', 'metal_painted_green', 'metal_dark', 'tile_green'], roof: 'plant',
  },
  // Alley and rear walls: plain, few small windows, no trim.
  service: {
    walls: ['brick_brown', 'concrete_dirty', 'brick_painted'], trims: ['concrete_dirty'], base: ['concrete_dirty'],
    bay: [3.2, 4.2], winW: [0.95, 1.15], winH: 1.5, sill: 1.1, rev: 0.16, spRec: 0, pilaster: 0,
    cornice: 'none', corniceMats: ['concrete_dirty'], frames: ['metal_dark', 'metal_rusty'], lit: 'single', litP: 0.2, divX: 1, rail: 0.5,
    lintel: 0.2, sillProj: 0.05, ac: 0.1, winP: 0.55,
  },
};

// ---- more archetypes: each is one of the families above re-proportioned and re-coloured, so that a
// street of them reads as different buildings. A material name may carry its own colour: 'name|0xrrggbb'.
const B = STYLES;
Object.assign(STYLES, {
  // pre-war brick walk-up: small paired sashes, bracketed cornice, fire escapes, a water tank on the roof
  prewar_brick: { ...B.brick_tenement, walls: ['brick_red', 'brick_brown', 'brick_red|0x9a5644', 'brick_tan|0xb0906c', 'brick_brown|0x64463a'], bay: [2.9, 3.5], winW: [1.15, 1.45], winH: 2.1, sill: 0.74, litP: 0.42, ac: 0.12, fireEscapeFar: true },
  // limestone office block: wide deep-set windows between pilasters, belt course, classical cornice
  limestone_block: { ...B.stone_office, walls: ['stone_limestone', 'stone_limestone|0xd6ccb4', 'stone_limestone|0xa9a18f', 'stone_granite|0x8e8d88'], bay: [3.5, 4.3], winW: [2.0, 2.5], winH: 2.4, sill: 0.7, rev: 0.32, pilaster: 0.16, divX: 3, litP: 0.4 },
  // plain modern slab: long ribbon windows between concrete bands
  modern_slab: { ...B.concrete_modern, walls: ['concrete_panel', 'concrete_panel|0xbdb8aa', 'concrete_dirty|0x8c8a82', 'stucco|0xd9d3c3'], bay: [4.3, 5.4], winH: 1.55, sill: 1.08, ribbon: 0.26, divX: 4, litP: 0.46 },
  // art-deco: narrow tall windows between fins that run past the parapet, coloured spandrels
  deco_tower: { ...B.art_deco, walls: ['brick_tan', 'stone_limestone|0xcdbc9c', 'brick_tan|0xb49472', 'terracotta|0xae7c5c'], bay: [2.5, 2.9], winW: [1.2, 1.35], winH: 2.35, sill: 0.7, spRec: 0.26, litP: 0.36 },
  // three curtain walls: blue with a fine mullion grid, bronze with wide panes and deep spandrels, green with deep fins
  curtain_blue: { ...B.glass_curtain, spandrel: 'glass_dark|0x1d3d62', trims: ['aluminium'], bay: [1.5, 1.9], spH: 0.7, fin: 0.14, divX: 1, litP: 0.5 },
  curtain_bronze: { ...B.glass_curtain, spandrel: 'glass_dark|0x4d3b25', trims: ['metal_dark', 'metal_painted_black'], bay: [3.1, 3.7], spH: 1.3, fin: 0.07, divX: 1, litP: 0.34 },
  curtain_green: { ...B.glass_curtain, spandrel: 'glass_dark|0x1f4d42', trims: ['aluminium', 'chrome'], bay: [2.2, 2.6], spH: 0.5, fin: 0.32, divX: 2, litP: 0.42 },
});
// ---- Brisbane. Tints stand in for the scan sets Phase 4 adds (Helidon sandstone, Brisbane tuff, face brick).
const RENDER_T = ['0xd8cfc0', '0xc9bba3', '0xe2dccf', '0xb7a892', '0xd6c7a8', '0xc4c0b4', '0xe0d2b4'];
const BNE_SIDE = ['stucco|0xcfc6b4', 'concrete_dirty', 'stucco|0xb9ae9a', 'brick_brown|0x8a6a52'];
Object.assign(STYLES, {
  // rendered masonry (interwar and post-war shops and offices): painted render, plain punched windows, flat parapet, street awning
  bne_render: {
    walls: RENDER_T.map((c) => 'stucco|' + c), trims: ['stucco|0xeee8da', 'concrete_panel|0xd2ccbe', 'stucco|0xb3a68f'], base: ['stone_granite', 'tile_black', 'stucco|0x8d8577', 'tile_green'],
    bay: [3.0, 3.6], winW: [1.5, 2.0], winH: 1.8, sill: 0.9, rev: 0.14, spRec: 0, pilaster: 0.06,
    cornice: 'flat', corniceMats: ['stucco|0xeee8da', 'concrete_panel'], frames: ['aluminium', 'wood_painted', 'metal_painted_black', 'aluminium'],
    lit: 'runs', litP: 0.32, divX: 2, rail: 0.5, lintel: 0, sillProj: 0.04, ac: 0.12, roof: 'plant', verandah: true, sideWalls: BNE_SIDE,
  },
  // inter-war deco render: vertical fins, stepped parapet with a raised name panel, coloured spandrels
  bne_render_deco: {
    walls: ['stucco|0xe6dcc4', 'stucco|0xd9c9a6', 'stucco|0xe9e3d2', 'stucco|0xcdb995'], trims: ['stucco|0xf2ecdc', 'terracotta|0xc08a6a', 'metal_painted_green'], base: ['tile_black', 'tile_green', 'stone_granite'],
    bay: [2.7, 3.2], winW: [1.3, 1.5], winH: 2.0, sill: 0.85, rev: 0.18, spRec: 0.12, pilaster: 0, fins: true,
    cornice: 'stepped', corniceMats: ['stucco|0xf2ecdc', 'terracotta|0xc08a6a'], frames: ['metal_dark', 'metal_painted_green', 'wood_painted'],
    lit: 'runs', litP: 0.3, divX: 2, rail: 0.33, lintel: 0, sillProj: 0.05, ac: 0.08, spandrelMats: ['stucco|0xb9a07a', 'metal_painted_green', 'terracotta|0xa86f50'], roof: 'plant', verandah: true, sideWalls: BNE_SIDE,
  },
  // Brisbane sandstone (Helidon / Murphys Creek freestone, tuff base): deep reveals between pilasters, belt courses, classical cornice
  bne_sandstone: {
    walls: ['stone_limestone|0xcfae7e', 'stone_limestone|0xc4a171', 'stone_limestone|0xd8bc90', 'stone_limestone|0xb99668'], trims: ['stone_limestone|0xd9c39c', 'stone_limestone|0xc8aa7c'],
    base: ['stone_granite|0x7c5e56', 'stone_granite|0x8a6c60', 'stone_limestone|0x9c805e'],
    bay: [3.2, 3.8], winW: [1.4, 1.7], winH: 2.3, sill: 0.85, rev: 0.32, spRec: 0.06, pilaster: 0.14,
    cornice: 'classical', corniceMats: ['stone_limestone|0xd9c39c'], frames: ['wood_painted', 'wood_dark', 'metal_painted_black'],
    lit: 'runs', litP: 0.3, divX: 2, rail: 0.62, lintel: 0.28, sillProj: 0.09, ac: 0.02, belt: true, roof: 'plant', sideWalls: ['brick_red|0x9a5a44', 'stucco|0xc9b48f', 'brick_brown'],
  },
  // Queensland face brick (1950s-80s walk-ups and offices): cream or liver brick, wide aluminium sliders, concrete lintels and slab edges
  bne_facebrick: {
    walls: ['brick_tan|0xcaa67a', 'brick_tan|0xd8bd94', 'brick_brown|0x8b5a3a', 'brick_tan|0xb98e62', 'brick_red|0x9c5a40'], trims: ['concrete_panel|0xcfcabd', 'concrete_panel', 'brick_painted|0xe8e2d2'],
    base: ['brick_brown|0x6e4a34', 'stone_granite', 'tile_black'],
    bay: [2.8, 3.4], winW: [1.7, 2.2], winH: 1.5, sill: 0.95, rev: 0.1, spRec: 0, pilaster: 0,
    cornice: 'flat', corniceMats: ['concrete_panel|0xcfcabd', 'aluminium'], frames: ['aluminium', 'aluminium|0x5a4a38', 'aluminium'],
    lit: 'single', litP: 0.38, divX: 2, rail: -1, lintel: 0.14, sillProj: 0.05, ac: 0.2, roof: 'plant', verandah: true, sideWalls: ['brick_tan|0xcaa67a', 'brick_brown|0x8b5a3a', 'concrete_dirty'],
  },
  // red-brick warehouse or federation shop (Valley, Petrie Terrace): tall windows between pilasters, heavy parapet
  bne_brick_heritage: { ...B.brick_commercial, walls: ['brick_red|0x9a5644', 'brick_red', 'brick_brown|0x7a4c38', 'brick_tan|0xb08860'], trims: ['stone_limestone|0xd2b88e', 'brick_painted|0xe2d8c4', 'stucco|0xd8ccb0'],
    base: ['stone_granite|0x7c5e56', 'brick_painted', 'cast_iron'], ac: 0.05, roof: 'plant', verandah: true, sideWalls: ['brick_red|0x8f5240', 'brick_brown', 'stucco|0xc9b48f'] },
  // 1970s precast concrete: deep-set windows between projecting columns, slab edges every floor
  bne_concrete70: {
    walls: ['concrete_panel|0xbdb6a6', 'concrete_panel|0xa9a294', 'concrete_dirty|0x9c978c', 'concrete_panel'], trims: ['concrete_panel|0xc9c2b2', 'concrete_dirty'], base: ['concrete_dirty', 'stone_granite', 'tile_black'],
    bay: [3.0, 3.6], winW: [1.9, 2.4], winH: 1.75, sill: 0.95, rev: 0.36, spRec: 0, pilaster: 0.3,
    cornice: 'flat', corniceMats: ['concrete_panel|0xc9c2b2', 'metal_dark'], frames: ['aluminium|0x5a4a38', 'metal_dark', 'aluminium'],
    lit: 'runs', litP: 0.42, divX: 2, rail: -1, lintel: 0, sillProj: 0, slab: true, ac: 0.04, roof: 'plant', verandah: true, sideWalls: ['concrete_dirty', 'concrete_panel|0xa9a294'],
  },
  // 1970s-80s banded office: ribbon windows between concrete spandrel bands
  bne_concrete_band: { ...B.concrete_modern, walls: ['concrete_panel|0xc8c1b0', 'concrete_panel|0xb3ad9e', 'stucco|0xd6cfbf'], bay: [3.8, 4.8], winH: 1.6, sill: 1.0, ribbon: 0.3, divX: 3, litP: 0.44, ac: 0.03,
    frames: ['aluminium|0x5a4a38', 'aluminium'], roof: 'plant', verandah: true, sideWalls: ['concrete_dirty', 'concrete_panel|0xb3ad9e'] },
  // glass curtain walls: blue-green glass with deep sun-shading fins, and a dark grey grid
  bne_curtain: { ...B.glass_curtain, spandrel: 'glass_dark|0x2c4a56', trims: ['aluminium', 'metal_dark'], bay: [1.5, 1.9], spH: 0.9, fin: 0.22, divX: 1, litP: 0.46, sideWalls: ['concrete_panel', 'concrete_dirty'] },
  bne_curtain_grey: { ...B.glass_curtain, spandrel: 'glass_dark|0x3a4246', trims: ['metal_dark', 'aluminium'], bay: [2.4, 3.0], spH: 1.1, fin: 0.1, divX: 2, litP: 0.4, sideWalls: ['concrete_panel', 'concrete_dirty'] },
});
// map.json building style family -> Brisbane archetypes (timber and metal: none, the flat builder keeps them)
export const BNE_STYLES = {
  render: ['bne_render', 'bne_render', 'bne_render_deco'], stone: ['bne_sandstone'], brick: ['bne_facebrick', 'bne_facebrick', 'bne_brick_heritage'],
  concrete: ['bne_concrete70', 'bne_concrete_band'], glass: ['bne_curtain', 'bne_curtain_grey'],
};

// The shaft a tall building of each archetype continues as above its modelled floors (src/world/backdrop).
export const SHAFT_KIND = { prewar_brick: 'masonry', brick_tenement: 'masonry', brick_commercial: 'masonry', limestone_block: 'masonry', stone_office: 'masonry', deco_tower: 'deco', art_deco: 'deco',
  modern_slab: 'modern', concrete_modern: 'modern', curtain_blue: 'glass', curtain_bronze: 'glass', curtain_green: 'glass', glass_curtain: 'glass',
  bne_render: 'modern', bne_render_deco: 'deco', bne_sandstone: 'masonry', bne_facebrick: 'masonry', bne_brick_heritage: 'masonry', bne_concrete70: 'modern', bne_concrete_band: 'modern', bne_curtain: 'glass', bne_curtain_grey: 'glass' };

// One building's own version of its archetype: window height, sill, glazing bars, how many rooms are lit.
// (Used on levels that ask for it with level.variety, so the first level keeps the look it shipped with.)
export function varyStyle(S, r) {
  if (!S.winH) return { ...S, litP: S.litP * r.range(0.7, 1.4) };
  return { ...S, winH: S.winH * r.range(0.9, 1.12), sill: S.sill * r.range(0.86, 1.18), rev: S.rev * r.range(0.8, 1.35), litP: S.litP * r.range(0.65, 1.45),
    divX: r.chance(0.4) ? r.pick([1, 2, 3]) : S.divX, rail: r.chance(0.35) ? r.pick([0.5, 0.33, 0.74, -1]) : S.rail };
}

// Per-lot choices, fixed by lot.seed.
export function lotParams(lot, S, r) {
  return {
    wall: r.pick(S.walls), trim: r.pick(S.trims), base: r.pick(S.base), bayW: r.range(S.bay[0], S.bay[1]),
    winW: S.winW ? r.range(S.winW[0], S.winW[1]) : 2, frame: r.pick(S.frames), cornice: r.pick(S.corniceMats),
    spandrel: S.spandrelMats ? r.pick(S.spandrelMats) : null,
    sideWall: r.pick(S.sideWalls || ['brick_brown', 'brick_painted', 'concrete_dirty', 'brick_brown']),
  };
}
