// The hero landmarks in the game: heroes.js's geometry (plain arrays per material key) as one mesh per material per
// site, in the repo's materials (G.mats, tinted per key: 'brick_red|0x73544b'). Always drawn (each site is one group,
// frustum-culled as a whole by its meshes' bounds); sun shadows follow the time of day like the other buildings.
//
//   const lm = makeLandmarks(G, L)     -> { group, ids (Set of osm ids drawn here), sites: [{ key, tris, meshes }], stats }
// buildings.js calls it and skips the ids in its own builders (keeping their collision walls).
import * as THREE from 'three';
import { buildHeroes } from './heroes.js';
export { HERO_IDS } from './ids.js';

export function makeLandmarks(G, L = G.level) {
  const t0 = performance.now();
  const { sites, ids } = buildHeroes(L);
  const group = new THREE.Group(); group.name = 'bne_landmarks';
  const mats = new Map();
  const mat = (key) => {
    let m = mats.get(key); if (m) return m;
    const [name, col] = key.split('|');
    m = G.mats.get(name, col !== undefined ? { color: Number(col) } : undefined); mats.set(key, m); return m;
  };
  const stats = { sites: [], tris: 0, meshes: 0, ms: 0 };
  for (const s of sites) {
    const g = new THREE.Group(); g.name = 'landmark@' + s.key;
    let tris = 0;
    for (const [key, b] of s.M.out) {
      if (!b.pos.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      geo.computeBoundingSphere(); geo.computeBoundingBox();
      const m = new THREE.Mesh(geo, mat(key)); m.name = 'landmark_' + s.key + ':' + key;
      m.castShadow = !/^glass/.test(key); m.receiveShadow = true; m.matrixAutoUpdate = false;
      g.add(m); tris += b.pos.length / 9;
    }
    group.add(g);
    stats.sites.push({ key: s.key, tris: Math.round(tris), meshes: g.children.length });
    stats.tris += tris; stats.meshes += g.children.length;
  }
  // one shared unlit glow mesh for every lit heritage window; hidden (not drawn) by day via tod glow.fixtures
  const gp = [], gc = [];
  for (const s of sites) if (s.glow) { for (const v of s.glow.pos) gp.push(v); for (const v of s.glow.col) gc.push(v); }
  if (gp.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(gc, 3));
    const gm = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true, side: THREE.DoubleSide });
    const gmesh = new THREE.Mesh(geo, gm); gmesh.name = 'landmark_glow'; gmesh.frustumCulled = false; gmesh.castShadow = false; gmesh.receiveShadow = false; gmesh.matrixAutoUpdate = false;
    if (G.tod && G.tod.bindColor) G.tod.bindColor(gm, 'fixtures'); else gm.visible = false;
    group.add(gmesh); stats.glowTris = gp.length / 9;
  }
  stats.tris = Math.round(stats.tris); stats.ms = Math.round(performance.now() - t0);
  return { group, ids, sites, stats };
}
