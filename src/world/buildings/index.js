// Buildings: every lot in G.level.lots, as a procedural facade system.
// See styles.js (what each style is), facade.js (upper floors), ground.js (shopfronts, lobbies,
// garages, service walls), extras.js (fire escapes, roofs, pipes), signs.js (canvas atlases).
//
// Exported kit for adapters that build their own footprints (Brisbane, Phase 2). create() below is the
// Times Square adapter and uses exactly these:
//   makeKit(G, o = {}) -> kit { G, atl, uniforms, state, resolve }   once per level (o.atlas: makeAtlases options,
//       e.g. { guard: true }, see signs.js): canvas atlases, window uniforms and
//       their time-of-day hooks, the shared card material and the material resolver. kit.state collects
//       lights, steamVents, doors, ac, store, adverts (publish them as G.buildings.*).
//   buildLot(kit, B, lot, faces, o) -> { S, P, info }      one building into Batch B.
//       lot: { id, seed, style, floors, height (kit grid: 4.6 + (floors-1)*3.5 + 1.1, relative to the faces' oy),
//              groundFloor, sign, fronts?, outer?, hero?, litK?, neonP? }
//       faces: [{ F, kind: 'street'|'alley'|'party'|'edge', key?, extL?, extR?, isMain?, nh?, depth?, unitFrame?,
//                 drop?, verandah?, advert?, atStart? }]  in ring order. F is a Frame (batch.js edgeFrame for a
//                 polygon edge, with oy = building datum). key names the face in the roof's frames/kinds (default
//                 its index); nh = neighbour roof height (party walls, relative to oy); drop = skirt below oy on blank
//                 faces and under ground-floor units; the rest go to ground.street (see ground.js).
//       o: { r (rng, default G.rng.fork('bld_'+id+'_'+seed)), S, P (default from lot.style / lotParams), lod (0|1),
//            roof: false | { frame, rect, deck } (extras.roof options; default worldFrame + lot AABB),
//            roofLot (lot seen by the extras: the TS diagonal-lot rectangle), adverts (array collecting party-wall
//            advert candidates for faces with advert: true) }
//       Collision is the caller's (TS: AABB boxes; Brisbane: per-edge walls).
//   finishBatch(kit, B, group, o) -> { meshes, ac }         Batch -> meshes (one per material) + one InstancedMesh of
//       the window AC units built into B. o: { label, split ((mesh) => lod mode | null, default () => 'detail';
//       false = no G.lod.splitGroup), lodRange }. Call it once per Batch (e.g. one Batch per LOD cell, filled in
//       any order, finished at the end).
//   The caller ticks kit.uniforms.uTime (window TV flicker) in its update, and owns lights: kit.state.lights grows
//   by each lot's shop / lobby / door / roof lights at any lod (slice it around buildLot to gate them per cell).
//   o.roof also takes billboard: false (no lit roof billboard; TS gives one to 45% of lots up to 9 floors).
import * as THREE from 'three';
import { Batch, faceFrame, worldFrame, buildMeshes } from './batch.js';
export { Frame, edgeFrame, ringSign, worldFrame, Batch } from './batch.js';
export { STYLES, BNE_STYLES, SHAFT_KIND, GROUND_H, FLOOR_H, PARAPET, lotParams, varyStyle } from './styles.js';
import { STYLES, lotParams, varyStyle, GROUND_H, FLOOR_H, PARAPET } from './styles.js';
import { makeCardMaterial } from './windows.js';
import { buildUpper, buildBlank } from './facade.js';
import { makeGround } from './ground.js';
import { makeExtras } from './extras.js';
import { makeAtlases } from './signs.js';
import { createBillboards } from '../billboards/index.js';
import { createLandmarks } from '../landmarks/index.js';
import { followSun } from '../sunshadow.js';

const FACES = ['S', 'E', 'N', 'W'];

// Everything shared by all the buildings of a level (see the header).
export function makeKit(G, o = {}) {
  const uniforms = { uTime: { value: 0 }, uLit: { value: new THREE.Vector2(1, 1) } };
  G.tod?.on((p) => uniforms.uLit.value.set(p.glow.windows, p.glow.windowsOn), 'building windows');
  const atl = makeAtlases(G, o.atlas);
  const state = { lights: [], steamVents: [], ac: [], store: null, doors: [], stats: {}, lots: [] };
  // (the card material is made on first use, after the lots: the same moment Times Square always made it)
  let cardMat = null;
  const special = atl.materials;
  function resolve(key) {
    if (key === '@card') {
      if (!cardMat) { cardMat = makeCardMaterial(uniforms); G.tod?.on((p) => { cardMat.envMapIntensity = p.glassSky ?? 1; }, 'window glass'); }
      return { material: cardMat, attrs: ['c1', 'c2', 'c3'], cast: true };
    }
    if (key.startsWith('@em:')) { const q = key.split(':'); return G.mats.emissive ? { material: G.mats.emissive(Number(q[1]), Number(q[2])), cast: false } : null; }
    if (key[0] === '@') { const s = special[key]; return s ? { material: s.material, cast: !!s.cast, colors: !!s.colors, order: s.order || 0 } : null; }
    const [name, color] = key.split('|');
    const m = color ? G.mats.get(name, { color: Number(color) }) : G.mats.get(name);
    const noCast = /^(glass|emissive|chrome|tile_|plastic_|aluminium|wood_painted|wood_dark|alley_)/.test(name);
    return { material: m, cast: !noCast, order: name.startsWith('glass') ? 2 : 0 };
  }
  return { G, atl, uniforms, state, resolve };
}

// One building from its faces (see the header). The order of rng draws is the TS one: lotParams, faces in the
// order given, roof.
export function buildLot(kit, B, lot, faces, o = {}) {
  const { G, atl, state, uniforms } = kit;
  const lod = o.lod || 0;
  const r = o.r || G.rng.fork('bld_' + lot.id + '_' + lot.seed);
  const S = o.S || STYLES[lot.style] || STYLES.brick_commercial;
  const P = o.P || lotParams(lot, S, r);
  const ctx = { G, B, r, lot, S, P, lod, atl, state, ac: state.ac, uniforms };
  const ground = makeGround(ctx), extras = makeExtras(o.roofLot ? { ...ctx, lot: o.roofLot } : ctx);
  const frames = {}, kinds = {};
  faces.forEach((f, i) => { const k = f.key ?? String(i); frames[k] = f.F; kinds[k] = f.kind; });
  const mainFace = faces.find((f) => f.isMain), info = {};
  faces.forEach((f, i) => {
    const F = f.F, kind = f.kind, k = f.key ?? String(i);
    const opt = { lod, extL: !!f.extL, extR: !!f.extR, kind, isMain: !!f.isMain, face: k, mainFrame: mainFace?.F, main: mainFace ? mainFace.key ?? String(faces.indexOf(mainFace)) : undefined };
    if (f.depth !== undefined) opt.depth = f.depth;
    if (f.unitFrame) opt.unitFrame = f.unitFrame;
    if (f.drop) opt.drop = f.drop;
    if (f.verandah !== undefined) opt.verandah = f.verandah;
    if (kind === 'street') {
      const up = buildUpper(ctx, F, lot, S, P, opt);
      info[k] = up;
      ground.street(F, opt, up);
      extras.streetFace(F, opt, up);
    } else if (kind === 'alley') {
      const up = buildUpper(ctx, F, lot, STYLES.service, P, { ...opt, service: true });
      ground.service(F, opt, up);
      extras.serviceFace(F, opt, up);
    } else {
      buildBlank(F, lot, P.sideWall, f.drop || 0);
      if (kind === 'party') {
        const nh = f.nh || 0;
        if (lot.height - nh > 4 && nh > 0) extras.partyFace(F, nh);
        if (f.advert && o.adverts && lot.height - nh > 9.5 && nh > 0) o.adverts.push({ lot, F, nh, f: k, atStart: !!f.atStart });
      }
    }
  });
  if (o.roof !== false) extras.roof(frames, kinds, o.roof || {});
  return { S, P, info, frames, kinds };
}

// Batch -> meshes, plus the AC units pushed since the last call as one InstancedMesh (see the header).
export function finishBatch(kit, B, group, o = {}) {
  const { G, atl, state } = kit;
  const split = o.split === undefined ? () => 'detail' : o.split;
  const meshes = buildMeshes(B, kit.resolve, group, o.label || 'all');
  // a city cut into cells (src/world/lod.js): the modelled buildings of a far cell give way to the backdrop's boxes
  if (split) G.lod?.splitGroup(group, split, o.lodRange);
  // (the AC units of this batch: an entry's frame knows its batch, so cells may be filled in any interleaving)
  const ac = state.ac.filter((a) => a.F.B === B);
  let im = null;
  if (ac.length) {
    const geo = atl.acGeometry();
    im = new THREE.InstancedMesh(geo, atl.acMaterial, ac.length);
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    ac.forEach((a, i) => {
      const F = a.F; const p = F.world(a.u, a.y, a.d);
      m4.set(F.rx, 0, F.nx, p[0], 0, 1, 0, p[1], F.rz, 0, F.nz, p[2], 0, 0, 0, 1);
      im.setMatrixAt(i, m4); const v = 0.55 + a.s * 0.4; col.setRGB(v, v * 0.98, v * 0.93); im.setColorAt(i, col);
    });
    im.instanceMatrix.needsUpdate = true; im.castShadow = true; im.receiveShadow = true; im.name = 'bld_ac_units' + (o.label && o.label !== 'all' ? '_' + o.label : '');
    im.computeBoundingSphere(); group.add(im);
    if (split) G.lod?.splitGroup(group, (m) => (m === im ? 'detail' : null), o.lodRange);
  }
  return { meshes, ac: im };
}

export async function create(G) {
  const group = new THREE.Group(); group.name = 'buildings';
  const level = G.level;
  const kit = makeKit(G), { atl, state, uniforms } = kit;
  // One batch for the whole level: the lots ring the camera, so splitting them buys no culling and doubles the draw calls.
  const bCore = new Batch(), bOuter = bCore;

  // What is outside a face: 'street', 'alley', 'party' (another lot) or 'edge' (end of the map).
  function classify(lot, f) {
    let x = (lot.minX + lot.maxX) / 2, z = (lot.minZ + lot.maxZ) / 2;
    if (f === 'N') z = lot.minZ - 1.2; else if (f === 'S') z = lot.maxZ + 1.2; else if (f === 'W') x = lot.minX - 1.2; else x = lot.maxX + 1.2;
    const b = level.bounds; if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return 'edge';
    const s = G.surfaceAt(x, z); return s === 'lot' ? 'party' : s === 'alley' ? 'alley' : 'street';
  }
  function neighbourHeight(lot, f) {
    let x = (lot.minX + lot.maxX) / 2, z = (lot.minZ + lot.maxZ) / 2;
    if (f === 'N') z = lot.minZ - 1.2; else if (f === 'S') z = lot.maxZ + 1.2; else if (f === 'W') x = lot.minX - 1.2; else x = lot.maxX + 1.2;
    let h = 0; for (const l of level.lots) if (l !== lot && x >= l.minX && x <= l.maxX && z >= l.minZ && z <= l.maxZ) h = Math.max(h, l.height);
    return h;
  }

  const advertCandidates = [];
  const W0 = worldFrame(bCore);
  for (const lot of level.lots) {
    if (lot.custom) continue;                     // built by src/world/landmarks (a one-off, not a facade from the kit)
    const B = lot.outer ? bOuter : bCore, lod = lot.outer || (G.params.wslod && lot.district === 'west_side') ? 1 : 0;
    const r = G.rng.fork('bld_' + lot.id + '_' + lot.seed);
    const S0 = STYLES[lot.style] || STYLES.brick_commercial, S1 = level.variety ? varyStyle(S0, G.rng.fork('vary_' + lot.id + '_' + lot.seed)) : S0;
    // (lot.litK: a lot may have fewer windows lit than its style, as the west side does toward the river)
    const S = lot.litK && lot.litK !== 1 ? { ...S1, litP: S1.litP * lot.litK } : S1;
    const P = lotParams(lot, S, r);
    if (level.variety) {
      // never the wall its neighbour already has: pick again from the archetype's own, then fall back to a tint of it
      const touch = (o) => o.block === lot.block && (((Math.abs(o.maxX - lot.minX) < 0.1 || Math.abs(lot.maxX - o.minX) < 0.1) && Math.min(o.maxZ, lot.maxZ) - Math.max(o.minZ, lot.minZ) > 1)
        || ((Math.abs(o.maxZ - lot.minZ) < 0.1 || Math.abs(lot.maxZ - o.minZ) < 0.1) && Math.min(o.maxX, lot.maxX) - Math.max(o.minX, lot.minX) > 1));
      const taken = new Set(state.lots.filter(touch).map((o) => o.wall)), rv = G.rng.fork('wall_' + lot.id);
      const cur = () => (S.curtain ? S.spandrel || 'glass_dark' : P.wall);
      for (let i = 0; i < 8 && taken.has(cur()) && !S.curtain; i++) P.wall = rv.pick(S.walls);
      if (taken.has(cur())) { const tint = cur().split('|')[0] + '|' + rv.pick(['0x8f8676', '0x6f6a62', '0xa5957d', '0x7d6a5a', '0x5c6470', '0x9a8f86']); if (S.curtain) S.spandrel = tint.replace(/\|.*/, '|' + rv.pick(['0x243a4e', '0x3a3326', '0x2a4038', '0x33303c'])); else P.wall = tint; }
      // nor its window grid
      for (const o of state.lots.filter(touch)) if (Math.abs(o.bayW - P.bayW) < 0.16 && Math.abs(o.winH - (S.winH || 0)) < 0.08) P.bayW += 0.42;
    }
    state.lots.push({ id: lot.id, block: lot.block, style: lot.style, wall: S.curtain ? S.spandrel || 'glass_dark' : P.wall, trim: P.trim, bayW: +P.bayW.toFixed(2), winH: +(S.winH || 0).toFixed(2), divX: S.divX, minX: lot.minX, maxX: lot.maxX, minZ: lot.minZ, maxZ: lot.maxZ, signs: !!lot.signs });
    const kinds = {}; for (const f of FACES) kinds[f] = classify(lot, f);
    // main face: the first listed front that really is on a street, else any street face
    const main = [...lot.fronts, ...FACES].find((f) => kinds[f] === 'street') || lot.fronts[0];
    // a lot with a diagonal face: roof furniture keeps to the rectangle that lies wholly inside the footprint
    const dg = lot.diag, lotR = !dg ? lot : dg.f === 'W' ? { ...lot, minX: Math.max(dg.xN, dg.xS) } : { ...lot, maxX: Math.min(dg.xN, dg.xS) };
    const exposed = (f) => kinds[f] === 'street' || kinds[f] === 'alley';
    // Seen from outside, the face to the left of this one is the next in S,E,N,W order reversed.
    const faces = FACES.map((f, i) => ({ key: f, F: faceFrame(B, lot, f, kinds[f] === 'street' ? level.curbH : 0), kind: kinds[f], extL: exposed(FACES[(i + 3) % 4]), extR: exposed(FACES[(i + 1) % 4]), isMain: f === main,
      nh: kinds[f] === 'party' ? neighbourHeight(lot, f) : 0, advert: !lot.outer && (f === 'E' || f === 'W'), atStart: (f === 'W') === (main === 'N') }));
    buildLot(kit, B, lot, faces, { r, S, P, lod, roofLot: dg ? lotR : null, roof: lot.tower ? false : {}, adverts: advertCandidates });
    const yRoof = lot.height - PARAPET;
    if (lot.tower) W0.faceY('roof_tar', yRoof, lotR.minX, lotR.maxX, lot.minZ, lot.maxZ, 1);   // the shaft stands on it: no roof furniture
    if (dg) {
      // the wedge of roof between that rectangle and the diagonal face
      const xa = dg.f === 'W' ? lotR.minX : lotR.maxX, pN = [dg.xN, yRoof, lot.minZ], pS = [dg.xS, yRoof, lot.maxZ], qN = [xa, yRoof, lot.minZ], qS = [xa, yRoof, lot.maxZ];
      if (dg.f === 'W') W0.quad('roof_tar', pN, pS, qS, qN, [0, 1, 0]); else W0.quad('roof_tar', qN, qS, pS, pN, [0, 1, 0]);
      // collision: a staircase of boxes that never stands proud of the facade
      const n = Math.max(2, Math.ceil((lot.maxZ - lot.minZ) / 5)), xd = (z) => dg.xN + (dg.xS - dg.xN) * (z - lot.minZ) / (lot.maxZ - lot.minZ);
      for (let i = 0; i < n; i++) {
        const z0 = lot.minZ + (lot.maxZ - lot.minZ) * i / n, z1 = lot.minZ + (lot.maxZ - lot.minZ) * (i + 1) / n;
        const box = { minX: lot.minX, maxX: lot.maxX, minZ: z0, maxZ: z1, y0: 0, y1: lot.height, tag: 'building', ref: lot };
        if (dg.f === 'W') box.minX = Math.max(xd(z0), xd(z1)); else box.maxX = Math.min(xd(z0), xd(z1));
        G.collision.addBox(box);
      }
    } else G.collision.addBox({ minX: lot.minX, maxX: lot.maxX, minZ: lot.minZ, maxZ: lot.maxZ, y0: 0, y1: lot.height, tag: 'building', ref: lot });
  }
  makeExtras({ G, B: bCore, r: G.rng.fork('bld_advert'), atl, state }).wallAdvert(advertCandidates);

  // ---- meshes, AC units ----------------------------------------------------------------------
  const { ac: acMesh } = finishBatch(kit, bCore, group, { label: 'all' });
  const meshes = group.children.filter((o) => o.isMesh && !o.isInstancedMesh);
  void acMesh;

  G.scene.add(group);
  // One-off buildings (lots marked `custom`) and the screens on the walls (lots with `signs`): a level
  // that has neither gets neither. G.world is where the game finds them.
  G.world = G.world || {};
  const part = async (label, fn) => { try { return await fn(); } catch (e) { console.error('[buildings] ' + label + ' failed: ' + (e && e.stack || e)); return null; } };
  if (level.lots.some((l) => l.custom) || level.redSteps) G.world.landmarks = await part('landmarks', () => createLandmarks(G));
  if (level.lots.some((l) => l.signs)) G.world.billboards = await part('billboards', () => createBillboards(G));
  for (const g of [group, G.world.landmarks?.group, G.world.billboards?.group]) followSun(G, g);
  const tris = bCore.tris() + state.ac.length * 12;
  const api = {
    group, meshes, kit, atlas: atl, lots: state.lots, lights: state.lights, steamVents: state.steamVents, doors: state.doors, adverts: state.advert || [],
    store: state.store || { door: new THREE.Vector3(level.store.door.x, level.curbH, level.store.door.z), inside: new THREE.Vector3(level.store.door.x, level.curbH, level.store.door.z - 4) },
    stats: { triangles: tris, meshes: meshes.length + (state.ac.length ? 1 : 0), lots: level.lots.length, acUnits: state.ac.length, lights: state.lights.length },
    update(dt) { uniforms.uTime.value += dt; G.world.billboards?.update(dt); G.world.landmarks?.update?.(dt); },
  };
  return api;
}
