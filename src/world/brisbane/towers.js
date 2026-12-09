// Brisbane's towers above the facade kit's floor cap (facades.js KIT_CAP), and the raised or stacked parts of
// buildings (OSM building:part with min_height, or a tower part standing inside its podium's outline): drawn with
// the backdrop's tower shader (src/world/backdrop: lit office floors, plant bands, glass with the sky in it, haze),
// one thin box per outline edge (footprint.js edgeWalls: real footprints, no rectangle overhang), roofed with the
// outline itself. Real heights: The One 264 m, Skytower 270 m, 1 William St 260 m (map.json has its podium-less
// part at 179 m: overridden here).
//
//   const T = makeTowers(G)
//   T.add({ id, ring, holes, y0, y1, ground, kind ('glass'|'modern'|'masonry'|'deco'), col? [r,g,b] linear, underside })
//   T.finish(group) -> { mesh, roof, stats }       one InstancedMesh (renderOrder -12, like the backdrop) + one roof mesh
//   T.update()                                     every frame: fog, sun, environment, time (screens, steam)
// The boxes cast no shadow (backdrop shader; a depth caster is 3-SHADOW's) and have no collider (buildings.js adds
// one wall per edge for the whole building).
import * as THREE from 'three';
import { makeRng } from '../../core/util.js';
import { makeBackdropUniforms, backdropSceneFog, makeBackdropSync, backdropTodGains, boxMesh } from '../backdrop/index.js';
import { makeFacadeMaterial } from '../backdrop/facade.js';
import { makeSink, edgeWalls } from '../backdrop/footprint.js';
import { towerLook } from '../backdrop/city.js';
import { capPoly } from './facades.js';
import { Batch } from '../buildings/index.js';

// heights map.json gets wrong (its tallest part of One William Street stopped at 179 m; the tower is 260 m). Since the
// research overrides (tools/brisbane/overrides/buildings.json) map.json has 267 m there, so this no longer fires; kept
// for a map built without them.
// L38: emptied. map.json now carries the sourced ROOF (224 m; the 260 m figure is the mast tip, which landmarks/heroes.js
// oneWilliam() draws), and the old entry would have stretched the roof shaft back up to 260 m.
export const HEIGHT_FIX = [];
export function fixedTop(b) {
  for (const [re, h] of HEIGHT_FIX) if (re.test(b.name || '') && b.top - b.base < h - 15) return b.base + 0.6 + h;
  return b.top;
}

export function makeTowers(G) {
  const sink = makeSink(makeRng('bne_towers'));
  const roofs = new Batch(), list = [];
  const stats = { towers: 0, boxes: 0, parts: 0 };
  return {
    add(t) {
      const H = t.y1 - t.y0; if (!(H > 2) || t.ring.length < 3) return;
      const r = makeRng('bne_tw_' + t.id), look = towerLook(r, H, t.kind);
      if (t.col) look.col = t.col;
      // shaft: no shop band at its foot; shadowH 0 = sunlit to the ground (towerLook's 22-58 m is a Manhattan dusk)
      edgeWalls({ sink, r, poly: t.ring, y: t.y0, ground: t.ground ?? t.y0, H, kind: t.kind, look, shaft: true, shadowH: 0 });
      capPoly(roofs, t.roofKey || 'concrete_dirty', t.ring, t.holes, t.y1 - 0.02, true);
      if (t.underside) capPoly(roofs, t.underKey || 'concrete_panel', t.ring, t.holes, t.y0 + 0.02, false);
      list.push(t); stats[t.part ? 'parts' : 'towers']++;
    },
    finish(group) {
      stats.boxes = sink.boxes.length;
      if (!sink.boxes.length) return { stats };
      const U = makeBackdropUniforms(G), sceneFog = backdropSceneFog(G);
      // (near-to-far is meaningless for a camera inside the city: keep the plan order, which groups each tower's walls)
      const mesh = boxMesh(sink.boxes, { material: makeFacadeMaterial(U, sceneFog, false, { ground: true }) });
      mesh.name = 'bne_tower_shafts'; mesh.renderOrder = -12; mesh.computeBoundingSphere(); mesh.frustumCulled = false;
      group.add(mesh);
      // roof caps and undersides: plain lit materials (shadowed like the rest of the city)
      const roof = [];
      for (const [key, b] of roofs.map) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
        g.setIndex(b.n > 65535 ? new THREE.Uint32BufferAttribute(b.idx, 1) : new THREE.Uint16BufferAttribute(b.idx, 1)); g.computeBoundingSphere();
        const m = new THREE.Mesh(g, G.mats.get(key)); m.name = 'bne_tower_roof_' + key; m.castShadow = true; m.receiveShadow = true; group.add(m); roof.push(m);
      }
      const sync = makeBackdropSync(G, U), gains = backdropTodGains(U);
      G.tod?.on((p) => gains(p), 'brisbane towers');
      sync();
      this.update = () => { U.uTime.value = G.time ? G.time.t : U.uTime.value + 1 / 60; sync(); };
      return { mesh, roof, stats, uniforms: U, tris: sink.boxes.length * 10 + roofs.tris() };
    },
    update() {},
    stats,
  };
}
