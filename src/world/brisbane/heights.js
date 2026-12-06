// Floor datums for Brisbane's buildings (critique A1): where a building's ground floor is, how tall that floor is,
// and the floor pitch above it, so facade windows, the shader's floor-ledge bands (aRfFloor) and anything placed per
// floor all agree. Pure data (no three.js).
//
// The rule (A1, decided): kit-built facades use the facade kit's own grid, which is authoritative: ground floor 4.6 m,
// upper floors 3.5 m, parapet 1.1 m (world/buildings/styles.js GROUND_H, FLOOR_H, PARAPET). Their datum is the
// footpath at the facade of the building's highest street front (the shop floors step down the hill under it, as the
// facade kit's unit frames do), else the build's datum (map.json y0). Floors are re-derived from top - datum with the
// kit's formula; map.json levels only set the height. Queenslanders (houses) stand on stumps above their highest
// ground; the flat builder (world/brisbane/buildings.js) keeps its 3.4 m floors from y0.
//
// INTERFACE (for 2-FAC; SD = makeStreetData(G) from ./streetdata.js):
//   floorDatum(bdOrIndex, SD, kind?) -> {
//     kind      'kit' | 'house' | 'flat'  (default from the building: houses -> 'house', metal sheds and small
//               buildings -> 'flat', the rest (bne_* styles: render, stone, brick, concrete, glass) -> 'kit')
//     datum     absolute y of the ground floor (kit y = 0)
//     f0        ground floor height (m): 4.6 kit, 3.0 house, 3.4 flat
//     pitch     upper floor pitch (m): 3.5 kit, 3.0 house, 3.4 flat
//     parapet   1.1 kit, 0 house (a roof), 1.2 flat
//     floors    floors from the datum to the top (>= 1), by the kit formula for 'kit'
//     height    the kit's exact height for those floors: f0 + (floors - 1) * pitch + parapet (kit lots want exactly this)
//     floor0    the first floor this piece has (0 standing on the ground; a raised part (minH) starts higher)
//     base, top (map.json), lo, hi (lowest, highest ground under the ring), drop (datum - lo: plinth/stumps to fill)
//     fronts    the building's street/mall fronts used (streetdata fronts), main (its main front or null)
//     highset   (houses) true when the stumps are tall enough to stand under (> 2.2 m on the low side)
//   }
//   aRfFloor(info) -> [datum, f0, pitch]    the shader attribute (materials: get(name, { floors: true }))
//   floorY(info, k) -> y of floor k's floor (k = 0 the ground floor)
//   kitFloors(top, datum, cap = 80) -> floors by the kit formula
import { GROUND_H, FLOOR_H, PARAPET } from '../buildings/styles.js';

export const KIT = { f0: GROUND_H, pitch: FLOOR_H, parapet: PARAPET };
export const HOUSE = { f0: 3.0, pitch: 3.0, parapet: 0, stump: 0.9 };   // floor to floor of a timber house; stumps on its high side
export const FLAT = { f0: 3.4, pitch: 3.4, parapet: 1.2 };              // world/brisbane/buildings.js FLOOR, build-map's flat-roof allowance

export const kitFloors = (top, datum, cap = 80) => Math.max(1, Math.min(cap, Math.round((top - datum - KIT.f0 - KIT.parapet) / KIT.pitch) + 1));
export const aRfFloor = (d) => [d.datum, d.f0, d.pitch];
export const floorY = (d, k) => d.datum + (k <= 0 ? 0 : d.f0 + (k - 1) * d.pitch);

const index = new WeakMap();
export function kindOf(b) {
  if (b.cls === 'house' || b.style === 'timber') return 'house';
  if (b.style === 'metal' || b.cls === 'small' || b.cls === 'parking') return 'flat';
  return 'kit';
}

export function floorDatum(bOrI, SD, kind) {
  const B = SD.level.map.buildings;
  let bi = typeof bOrI === 'number' ? bOrI : index.get(bOrI);
  if (bi === undefined) { B.forEach((b, i) => index.set(b, i)); bi = index.get(bOrI); }
  const b = B[bi]; kind = kind || kindOf(b);
  let lo = Infinity, hi = -Infinity;
  for (const [x, z] of b.ring) { const y = SD.surfY(x, z, 'ground'); if (y < lo) lo = y; if (y > hi) hi = y; }
  const fronts = SD.fronts.of(bi).filter((f) => (f.kind === 'street' || f.kind === 'mall') && f.dist <= 8 && Number.isFinite(f.y)), main = SD.fronts.main(bi);
  const raised = b.minH > 0.5, ground = raised ? b.y0 - b.minH : b.y0;   // (a raised part's floors continue its building's grid)
  let out;
  if (kind === 'house') {
    // on stumps: the floor clears the highest ground under it by a stump; the low side's stumps are what the slope makes
    // (a brick or rendered house is masonry, on a slab: its floor a step above the highest ground, no stumps; build-map
    // gives houses those styles at random, 30% of them, as no material is mapped)
    const masonry = b.style === 'brick' || b.style === 'render' || /brick|concrete|stone|masonry/.test(b.material || '');
    const datum = masonry ? Math.max(Math.min(hi + 0.15, b.top - HOUSE.f0), b.base + 0.15) : Math.max(Math.min(hi + HOUSE.stump, b.top - HOUSE.f0), b.base + 0.6), floors = Math.max(1, Math.min(3, b.levels || 1));
    out = { kind, datum, ...HOUSE, floors, height: HOUSE.f0 + (floors - 1) * HOUSE.pitch, highset: !masonry && datum - lo > 2.2, masonry };
  } else if (kind === 'flat') {
    const floors = Math.max(1, Math.round((b.top - b.y0 - FLAT.parapet) / FLAT.pitch));
    out = { kind, datum: Math.max(b.y0, b.base), ...FLAT, floors, height: FLAT.f0 + (floors - 1) * FLAT.pitch + FLAT.parapet };
  } else {
    // the highest street front's footpath, held within the slope the build allows (y0 is at most max(2 m, 8% of the
    // width) over the lowest ground) and no lower than the base; else the build's datum
    let datum = fronts.length ? Math.max(...fronts.map((f) => f.y)) : ground;
    datum = Math.min(datum, hi + 0.3, b.top - KIT.f0 - KIT.parapet); datum = Math.max(datum, b.base + 0.6);
    if (raised) datum = Math.min(ground, b.y0);   // (stacked parts share their building's grid; never above their own floor)
    const floors = kitFloors(b.top, datum);
    out = { kind, datum, ...KIT, floors, height: KIT.f0 + (floors - 1) * KIT.pitch + KIT.parapet };
  }
  out.floor0 = raised ? Math.max(0, Math.round((b.y0 - out.datum - out.f0) / out.pitch) + 1) : 0;
  return Object.assign(out, { base: b.base, top: b.top, lo, hi, drop: Math.max(0, out.datum - lo), fronts, main, bi });
}
