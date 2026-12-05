// Australian (Brisbane) street furniture, as props Parts (modelled facing local +Z, origin on the ground, real sizes),
// plus helpers to draw any Parts as instanced meshes, one InstancedMesh per material, so thousands of placements cost
// one draw call per material and a slope-following matrix per placement is free. Nothing here runs on Times Square.
// Wording on the graphics is generic and invented, no real logos (street/atlas_au.js draws them).
//
// API (Phase 2 adapters):
//   const FA = makeFurnitureAU({ atlas: au, key = '@atlas_au' })   au = makeAtlasAU() (street/atlas_au.js); key is the
//       custom material key the printed faces use: pass { [key]: someMaterial with map = au.tex } as `custom` below
//   FA.councilBin(kind = 'litter' | 'recycle')   footpath litter enclosure over a 240 L bin, 0.74 x 1.15 x 0.66 m
//   FA.wheelieBin(lid = 'red' | 'yellow' | 'lime', body = 0x24432c)   240 L kerbside bin, handle and wheels at -Z
//   FA.postBox()                                 red posting pillar with a white band, slot facing +Z
//   FA.busStop()                                 J-pole: 3.1 m pole, hook toward +Z (the road), yellow flag across it
//                                                (readable along the kerb), timetable case at hand height
//   FA.hydrantMarker()                           white kerbside marker post with a blue band and an H plate facing +Z
//   FA.hydrantCover()                            cast-iron footpath lid with a yellow-painted rim (flush, 15 mm)
//   FA.catsEye()                                 blue raised pavement marker for the road centre line (hydrant locator)
//   FA.sizes[name] = { r, h }                    collision radius and height for each piece
//   partsTemplate(parts) -> [{ mat, geo }]       one merged geometry per material key
//   instanceParts(G, parts, matrices, custom = {}, name = 'au') -> THREE.Group of InstancedMeshes (castShadow on,
//       except for flat decals); matrices: THREE.Matrix4[] (e.g. kit.js xf(x, y, z, 0, heading)). Material keys resolve
//       as props/kit.js Batch does: '@x' -> custom['@x'], 'name:#rrggbb' -> G.mats.get(name, { color }), else G.mats.get.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Parts, xf, extrudeGeo } from './kit.js';

const PI = Math.PI;
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const LID = { red: 0xa81c18, yellow: 0xe0b31a, lime: 0x8cbf34 };

export function makeFurnitureAU({ atlas, key = '@atlas_au' } = {}) {
  // a printed face from the AU atlas, front-facing only
  const aq = (P, name, w, h, x, y, z, rx = 0, ry = 0, rz = 0) => atlas ? P.add(key, atlas.quad(name, w, h), xf(x, y, z, rx, ry, rz)) : P;
  // profile [[z, y], ...] (z toward +Z, y up), extruded along X, centred
  const side = (P, mat, profile, width) => { const g = extrudeGeo(profile, width); g.rotateY(-PI / 2); return P.add(mat, g); };
  // collision radius and height per piece (static, so a placer can read them before building any)
  const FA = { sizes: { councilBin: { r: 0.45, h: 1.15 }, wheelieBin: { r: 0.38, h: 1.07 }, postBox: { r: 0.32, h: 1.25 }, busStop: { r: 0.08, h: 3.1 },
    hydrantMarker: { r: 0.06, h: 1.0 }, hydrantCover: { r: 0, h: 0 }, catsEye: { r: 0, h: 0 } } };

  // Footpath litter bin: a powder-coated enclosure over a wheelie bin, angled hood, a dark slot on the front.
  FA.councilBin = (kind = 'litter') => {
    const P = new Parts(), body = 'metal_painted_black:#2d3231', trim = kind === 'recycle' ? 'metal_painted_yellow' : 'metal_painted_green';
    P.box('concrete_dirty', 0.84, 0.05, 0.76, 0, 0.025, 0);
    P.box(body, 0.72, 0.94, 0.64, 0, 0.52, 0);
    side(P, body, [[-0.33, 0.98], [0.33, 0.98], [0.33, 1.06], [0.12, 1.15], [-0.33, 1.15]], 0.74);      // hood, sloping to the front
    P.box('plastic_black', 0.5, 0.075, 0.03, 0, 1.03, 0.335);                                              // posting slot
    P.box(trim, 0.74, 0.035, 0.66, 0, 0.965, 0);                                                           // coloured band
    for (const s of [-1, 1]) P.box(body, 0.03, 0.9, 0.03, s * 0.36, 0.5, 0.32);                           // door frame edges
    P.box('chrome', 0.1, 0.02, 0.03, 0.22, 0.75, 0.335);                                                    // door latch
    aq(P, kind === 'recycle' ? 'au_bin_recycle' : 'au_bin_litter', 0.42, 0.56, 0, 0.6, 0.3215);
    return P;
  };

  // 240 L wheelie bin: a slightly tapering body (narrow at the foot), lid with an overhang, axle and two wheels behind.
  FA.wheelieBin = (lid = 'red', body = 0x24432c) => {
    const P = new Parts(), b = 'plastic_black:' + hex(body), l = 'plastic_black:' + hex(LID[lid] ?? lid);
    side(P, b, [[-0.33, 0.05], [0.27, 0.05], [0.33, 1.0], [-0.36, 1.0]], 0.56);
    side(P, b, [[-0.36, 0.86], [0.34, 0.86], [0.34, 1.0], [-0.36, 1.0]], 0.6);                           // rim
    P.box(l, 0.62, 0.04, 0.76, 0, 1.025, 0.0);                                                               // lid
    P.box(l, 0.6, 0.06, 0.03, 0, 1.0, 0.385);                                                                // lid lip at the front
    P.box(b, 0.5, 0.05, 0.05, 0, 0.98, -0.39);                                                               // hinge bar
    P.cyl('plastic_black', 0.018, 0.018, 0.52, 6, 0, 0.98, -0.42, 0, 0, PI / 2);                             // handle
    P.cyl('metal_dark', 0.012, 0.012, 0.6, 6, 0, 0.1, -0.31, 0, 0, PI / 2);                                  // axle
    for (const s of [-1, 1]) { P.cyl('rubber', 0.1, 0.1, 0.05, 12, s * 0.3, 0.1, -0.31, 0, 0, PI / 2); P.cyl('plastic_black', 0.05, 0.05, 0.052, 8, s * 0.3, 0.1, -0.31, 0, 0, PI / 2); }
    P.box(b, 0.5, 0.07, 0.07, 0, 0.035, 0.24);                                                               // front foot
    return P;
  };

  // Posting pillar: red, white band near the top, domed cap, slot under the band.
  FA.postBox = () => {
    const P = new Parts(), red = 'metal_painted_red';
    P.box('concrete_dirty', 0.6, 0.05, 0.52, 0, 0.025, 0);
    P.box(red, 0.46, 1.06, 0.4, 0, 0.6, 0);
    side(P, red, [[-0.2, 1.13], [0.2, 1.13], [0.2, 1.17], [0.1, 1.24], [-0.1, 1.24], [-0.2, 1.17]], 0.46); // rounded cap
    P.box('road_paint_white', 0.464, 0.13, 0.404, 0, 0.96, 0);                                              // white band (sides, back)
    aq(P, 'au_post', 0.46, 0.23, 0, 0.96, 0.2035);
    P.box('plastic_black', 0.3, 0.03, 0.02, 0, 0.82, 0.2);                                                   // slot
    P.box(red, 0.34, 0.05, 0.06, 0, 0.86, 0.21, 0.35);                                                       // rain hood over the slot
    P.box('metal_dark', 0.36, 0.26, 0.01, 0, 0.4, 0.2);                                                      // collection door
    P.box('chrome', 0.05, 0.05, 0.02, 0.12, 0.45, 0.207);
    return P;
  };

  // J-pole bus stop: the pole curves over toward the road, the flag hangs across the kerb line.
  FA.busStop = () => {
    const P = new Parts(), pole = 'metal_galvanized';
    P.cyl('concrete_dirty', 0.12, 0.13, 0.04, 10, 0, 0.02, 0);
    P.tube(pole, [[0, 0, 0], [0, 2.7, 0], [0, 2.98, 0.07], [0, 3.06, 0.3], [0, 3.02, 0.52]], 0.038, 8, 16);
    P.cyl(pole, 0.012, 0.012, 0.16, 5, 0, 2.92, 0.52);                                                       // hanger
    P.box('metal_dark', 0.03, 0.66, 0.46, 0, 2.5, 0.52);                                                     // flag blade, across the kerb line
    aq(P, 'au_busstop', 0.42, 0.62, 0.0155, 2.5, 0.52, 0, PI / 2); aq(P, 'au_busstop', 0.42, 0.62, -0.0155, 2.5, 0.52, 0, -PI / 2);
    P.box('metal_dark', 0.32, 0.6, 0.06, 0, 1.45, 0.06);                                                     // timetable case on the road face
    P.box('glass_storefront', 0.28, 0.56, 0.006, 0, 1.45, 0.092);
    aq(P, 'au_timetable', 0.27, 0.54, 0, 1.45, 0.0885);
    for (const y of [1.2, 1.7]) P.box('metal_dark', 0.08, 0.03, 0.06, 0, y, 0.02);                          // clamps
    return P;
  };

  // Kerbside hydrant marker: white post, blue band, H plate.
  FA.hydrantMarker = () => {
    const P = new Parts();
    P.box('road_paint_white', 0.07, 1.0, 0.07, 0, 0.5, 0);
    P.box('metal_painted_blue', 0.072, 0.12, 0.072, 0, 0.9, 0);
    P.box('metal_galvanized', 0.13, 0.19, 0.008, 0, 0.7, 0.04);
    aq(P, 'au_hydrant', 0.12, 0.18, 0, 0.7, 0.0445);
    return P;
  };
  // Footpath hydrant lid, painted rim: sits flush (put its origin at the footpath surface).
  FA.hydrantCover = () => {
    const P = new Parts();
    P.box('cast_iron', 0.42, 0.012, 0.28, 0, 0.006, 0);
    for (const s of [-1, 1]) { P.box('metal_painted_yellow', 0.5, 0.014, 0.04, 0, 0.007, s * 0.16); P.box('metal_painted_yellow', 0.04, 0.014, 0.28, s * 0.23, 0.007, 0); }
    return P;
  };
  // Raised pavement marker, blue, two reflective faces across the road (along local Z).
  FA.catsEye = () => {
    const P = new Parts();
    side(P, 'metal_painted_blue', [[-0.05, 0], [0.05, 0], [0.025, 0.018], [-0.025, 0.018]], 0.1);
    for (const s of [-1, 1]) P.box('chrome', 0.07, 0.008, 0.002, 0, 0.009, s * 0.038, s * 0.62);
    return P;
  };
  return FA;
}

// ---- instancing ----------------------------------------------------------------------------------------------
export function partsTemplate(parts) {
  const by = new Map();
  for (const p of parts.list) { let l = by.get(p.mat); if (!l) { l = []; by.set(p.mat, l); } l.push(p.geo); }
  const out = [];
  for (const [mat, list] of by) { const geo = list.length === 1 ? list[0].clone() : mergeGeometries(list, false); if (geo) out.push({ mat, geo }); }
  return out;
}

export function resolveMat(G, key, custom = {}) {
  if (key[0] === '@') return custom[key];
  const i = key.indexOf(':#');
  return i < 0 ? G.mats.get(key) : G.mats.get(key.slice(0, i), { color: parseInt(key.slice(i + 2), 16) });
}

export function instanceParts(G, parts, matrices, custom = {}, name = 'au') {
  const group = new THREE.Group(); group.name = 'au_' + name;
  if (!matrices.length) return group;
  for (const { mat, geo } of partsTemplate(parts)) {
    const m = resolveMat(G, mat, custom);
    if (!m) { console.warn('[furniture_au] no material for ' + mat); continue; }
    const im = new THREE.InstancedMesh(geo, m, matrices.length);
    matrices.forEach((x, i) => im.setMatrixAt(i, x));
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.computeBoundingBox?.();
    im.name = 'au_' + name + ':' + mat;
    const flat = m.userData && m.userData.noShadow;
    im.castShadow = !flat; im.receiveShadow = true;
    group.add(im);
  }
  return group;
}
