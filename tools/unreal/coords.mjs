// The ONE place that defines how Grammar Streets coordinates become Unreal Engine 5 coordinates. Every exporter and
// every manifest the UE Python scripts read goes through here, so a sign can only be wrong in one file.
//
// ---------------------------------------------------------------------------------------------------------------
// GAME FRAME ("game"; three.js, tools/brisbane/geo.mjs): metres, +x east, +y up (metres above sea level, ~AHD),
//   +z SOUTH (-z north). Right-handed. Origin lat -27.4635, lon 153.0210 (equirectangular, see geo.mjs).
//   Heading h (streetdata.js, data/brisbane/index.js): direction (sin h, cos h) in (x, z); h = 0 faces south.
//   three.js rotation.y = r turns local +x toward -z (counter-clockwise seen from above).
//
// UNREAL FRAME ("ue"): centimetres, +X east, +Y SOUTH, +Z up. Left-handed (UE's own handedness).
//   X = x * 100,  Y = z * 100,  Z = y * 100.
//   This is a swap of two axes (determinant -1) plus a uniform scale: it is a proper change of handedness, not a
//   mirror of the world. It is also exactly the frame Cesium for Unreal uses at a CesiumGeoreference origin
//   (X east, Y south, Z up), so our level and the streamed Google 3D Tiles agree without any extra rotation when the
//   georeference origin is ORIGIN.
//   UE yaw (degrees) turns +X toward +Y: east toward south, i.e. CLOCKWISE seen from above.
//
// MESHES: exported as glTF 2.0 in glTF's OWN convention (right-handed, +Y up, metres, counter-clockwise front faces),
//   which for us is simply the game frame unchanged (x east, y up, z south). We do NOT pre-convert vertices to UE
//   axes: UE's glTF importer converts right-handed Y-up metres to its left-handed Z-up centimetres itself, and fixes
//   the winding while doing so. Pre-converting here as well would convert twice.
//   ASSUMED (cannot be checked without UE): the importer's result equals toUE() above (a Y/Z swap times 100).
//   So the UE side checks it: ue/import_meshes.py axis_check() compares the bounds UE reports for the first imported
//   meshes with toUE() of the bounds stored in out/meshes/manifest.json (boundsLocal + corner), tries all 48 axis
//   swaps / flips and 3 unit scales, applies the inverse rotation / scale to the actors if the importer used
//   another convention, and stops on a mirror. (No separate probe mesh is exported.)
//
// WINDING: a triangle that is front-face-up in the game frame satisfies, in plan,
//   (bx-ax)*(cz-az) - (bz-az)*(cx-ax) < 0   (surfaces-format.md).
//   With toUE() the plan test (BX-AX)*(CY-AY) - (BY-AY)*(CX-AX) has the SAME sign (X = 100x, Y = 100z), but what
//   it means changes: the right-handed 3D cross product (B-A) x (C-A) of those UE coordinates points DOWN (-Z),
//   because toUE() swaps handedness while the physical order of the corners seen from above is unchanged. Neither
//   sign is a bug; do not "fix" either by reordering indices. In glTF (game frame) the right-handed cross points up
//   and that is the front, which is all the exporters need. Only a mesh written directly in UE axes with no
//   importer conversion (FBX/OBJ with conversion off) would have to decide UE's front-face rule itself; we never
//   do that. The UE script also compares imported triangle windings with the stored normals (import_meshes.py,
//   a non-fatal check).
// ---------------------------------------------------------------------------------------------------------------

export const M_TO_CM = 100;
const D = 180 / Math.PI;

// position, game metres -> UE centimetres
export const toUE = (x, y, z) => [x * M_TO_CM, z * M_TO_CM, y * M_TO_CM];
// position, UE centimetres -> game metres [x, y, z]
export const fromUE = (X, Y, Z) => [X / M_TO_CM, Z / M_TO_CM, Y / M_TO_CM];
// direction (no scale), game -> UE
export const dirToUE = (x, y, z) => [x, z, y];

// The 3x3 matrix of toUE without the scale (rows = UE axes, columns = game axes). det = -1 (handedness change).
export const GAME_TO_UE_BASIS = [[1, 0, 0], [0, 0, 1], [0, 1, 0]];

// A facing heading h (game: direction (sin h, cos h) in x, z) -> UE yaw in degrees, for an asset whose front is +X
// (UE's convention for props: the front of a bench, lamp arm, sign face points along +X).
// Direction in UE = (X, Y) = (sin h, cos h), yaw = atan2(Y, X) = 90 deg - h.
export const yawFromHeading = (h) => wrapDeg(90 - h * D);
// three.js object rotation.y (radians) -> UE yaw (degrees), for a mesh exported through glTF in the game frame and
// imported by UE (whose importer maps its axes as toUE does): turning toward -z (north) is turning toward -Y.
export const yawFromThreeRotY = (ry) => wrapDeg(-ry * D);
// UE yaw (deg) -> game heading (rad); inverse of yawFromHeading
export const headingFromYaw = (yaw) => ((90 - yaw) / D);
export const wrapDeg = (a) => { a = ((a + 180) % 360 + 360) % 360 - 180; return a === -180 ? 180 : a; };

// Landscape heightmap encoding. UE: height_cm = (v - 32768) / 128 * ZScale, ZScale being the landscape actor's Z
// scale (100 -> +-256 m in 1/128 m steps; 50 -> +-128 m in 1/256 m steps). These two functions are the only place the heightmap code<->metres rule lives; LANDSCAPE below
// sets the numbers (decided in the scout report from the measured height range).
export const heightToCode = (yMetres, L = LANDSCAPE) => Math.max(0, Math.min(65535, Math.round(32768 + (yMetres - L.zOffsetM) * 12800 / L.scaleZ)));
export const codeToHeight = (v, L = LANDSCAPE) => (v - 32768) * L.scaleZ / 12800 + L.zOffsetM;

// Landscape layout (UE "Import from file"), from the scout's measurements (out/inventory.json): 1 heightmap pixel
// = 1 m (scale X/Y 100), Z scale 50 = steps of 1/256 m over -128..+128 m (the repaired ground spans -3..69.9 m).
// 127 quads per section, 2x2 sections per component, 10 x 15 components = 2540 x 3810 m, 2541 x 3811 px, 150
// components. The 2 m field is 2360 x 3616 m, but 74 buildings hang over its edge (by up to 26 m W, 49 m E, 36 m N,
// 48 m S), so the landscape starts 64 m west and 64 m north of the field (even offsets keep every other pixel on the
// 2 m lattice) and reaches 116 m east and 130 m south of it; outside the field terrainY clamps to the edge, which is
// also the height those buildings were based on. origin* = the game position of pixel (0, 0). Pixel rows run south
// (+z == UE +Y) and columns east (+x == UE +X), so the PNG needs no flip. ASSUMED (check in UE): a landscape actor's
// location is the position of its vertex (0, 0) (the New Landscape panel takes the CENTRE: landscape.json panelLocation);
// ue/landscape.py after_import() verifies with the bounds of the landscape's streaming proxies.
export const LANDSCAPE = {
  quadsPerSection: 127, sectionsPerComponent: 2, componentsX: 10, componentsY: 15,   // 2541 x 3811 px
  pixelM: 1, scaleXY: 100, scaleZ: 50, zOffsetM: 0,
  originX: -1096, originZ: -1928,
};
export const landscapePixels = (L = LANDSCAPE) => [L.quadsPerSection * L.sectionsPerComponent * L.componentsX + 1, L.quadsPerSection * L.sectionsPerComponent * L.componentsY + 1];
// UE actor transform for the landscape: location of pixel (0, 0) at height code 32768 (= zOffsetM), and its scale
export const landscapeActorUE = (L = LANDSCAPE) => ({ location: toUE(L.originX, L.zOffsetM, L.originZ), scale: [L.scaleXY, L.scaleXY, L.scaleZ] });


// Plan-view winding helpers (see WINDING above).
export const gamePlanCross = (a, b, c) => (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);   // a, b, c = [x, y, z]
export const uePlanCross = (A, B, C) => (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);       // A, B, C = [X, Y, Z]

// Self-check: node tools/unreal/coords.mjs
if (process.argv[1] && import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href) {
  const M = GAME_TO_UE_BASIS, det = M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
  const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
  ok(det === -1, 'basis determinant -1 (handedness change, not a mirror): ' + det);
  let worst = 0; for (let k = 0; k < 1000; k++) { const p = [Math.random() * 4000 - 2000, Math.random() * 200 - 10, Math.random() * 4000 - 2000], q = fromUE(...toUE(...p)); worst = Math.max(worst, ...q.map((v, i) => Math.abs(v - p[i]))); }
  ok(worst < 1e-9, 'round trip game -> UE -> game, max error ' + worst);
  // known directions: south h=0 -> yaw 90 (+Y); east h=pi/2 -> yaw 0 (+X); north h=pi -> yaw -90/270; west -> 180
  ok(yawFromHeading(0) === 90 && yawFromHeading(Math.PI / 2) === 0 && Math.abs(yawFromHeading(Math.PI) + 90) < 1e-9 && Math.abs(Math.abs(yawFromHeading(-Math.PI / 2)) - 180) < 1e-9, 'heading -> yaw on S, E, N, W');
  ok(Math.abs(yawFromThreeRotY(Math.PI / 2) + 90) < 1e-9, 'three rotation.y +90 (east -> north) = UE yaw -90 (toward -Y, north)');
  for (let k = 0; k < 100; k++) { const h = Math.random() * 6.28 - 3.14, yaw = yawFromHeading(h), r = yaw / D, [X, Y] = dirToUE(Math.sin(h), 0, Math.cos(h)); worst = Math.max(Math.abs(Math.cos(r) - X), Math.abs(Math.sin(r) - Y)); if (worst > 1e-9) break; }
  ok(worst < 1e-9, 'yaw direction equals dirToUE(heading direction)');
  const a = [0, 0, 0], b = [1, 0, 0], c = [0, 0, -1];   // front-face-up in game (plan cross < 0)
  const A = toUE(...a), B = toUE(...b), C = toUE(...c), cr = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const nG = cr(b.map((v, i) => v - a[i]), c.map((v, i) => v - a[i])), nU = cr(B.map((v, i) => v - A[i]), C.map((v, i) => v - A[i]));
  ok(gamePlanCross(a, b, c) < 0 && uePlanCross(A, B, C) < 0 && nG[1] > 0 && nU[2] < 0, `winding: plan tests ${gamePlanCross(a, b, c)} / ${uePlanCross(A, B, C)} (same sign); RH cross up in game (${nG}), down in UE axes (${nU}) as documented`);
  ok(codeToHeight(heightToCode(37.123)) - 37.123 < 1 / 512 && heightToCode(0) === 32768, 'heightmap code round trip within half a step (1/512 m)');
  console.log('landscape px', landscapePixels(), 'actor', JSON.stringify(landscapeActorUE()));
}
