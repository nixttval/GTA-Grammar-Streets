// The real-world 3D tiles engine (Google Photorealistic 3D Tiles through Cesium ion asset 2275207), loaded only by
// tiles3d.js with a dynamic import() when a token exists and the mode is not 'off': the 3d-tiles-renderer library and
// the Draco decoder never reach the Times Square path or a Brisbane session without tiles.
//
//   makeTilesEngine(G, { token, mode, dy, rect, onStatus }) -> engine
//     engine.group                the tiles' THREE.Group (in G.scene, outside the Brisbane group: the LOD split never
//                                 touches it), placed by tiles3d_frame.js: local +X east, +Y up, -Z north, origin ours
//     engine.setMode(m)           'background': only outside `rect` (discarded per fragment inside it, and tiles whose
//                                 bounds lie wholly inside it are not loaded); 'full': everywhere
//     engine.setDY(dy)            vertical offset (TILES_DY, metres)
//     engine.setShift(dx, dz)     horizontal correction (TILES_DX east, TILES_DZ south, metres)
//     engine.update()             once a frame, after the camera has moved (tiles3d.js registers it)
//     engine.attributions()       [{ type: 'html' | 'string', value }] for the HUD credit line (ion's attributions[], then the
//                                 visible tiles' copyright; [] while nothing is known yet: the HUD adds its fallbacks)
//     engine.raycastDown(x, z)    hit Y of the loaded tiles under (x, z), or null (the TILES_DY fit)
//     engine.raycast(o, d, far)   the nearest hit { point, distance } along a ray, or null
//     engine.stats()              tile counts, download / parse queues, cache bytes, triangles of the visible tiles
//     engine.dispose()
//
// Materials: Google's tiles are unlit photographs (KHR_materials_unlit -> MeshBasicMaterial). This renderer is HDR
// with a physically scaled sun (intensity ~34), so an unlit colour of 0.3 lands ~10x darker than our lit concrete of
// the same albedo. Each tile material gets a gain that follows the sun and the sky (gainFor below), the clip
// rectangle, and three's fog. Tiles never cast or receive our shadows.
import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer/three';
import { CesiumIonAuthPlugin } from '3d-tiles-renderer/core/plugins';
import { GLTFExtensionsPlugin, TileCompressionPlugin, UpdateOnChangePlugin } from '3d-tiles-renderer/three/plugins';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { ecefToLocalMatrix, TILES_ORIGIN } from './tiles3d_frame.js';

export const ION_ASSET_ID = 2275207;   // Google Photorealistic 3D Tiles on Cesium ion

// Performance settings per mode (screen-space error in pixels: higher = coarser, fewer tiles)
export const TILES_PERF = {
  // Background: errorTarget 32 (measured on real tiles at a seam view, 960x540: 205 Google requests at 16, 134 at 32, 98 at
  // 64, and at 64 the middle distance turns to visibly blobby buildings, so 32). maxDepth is left alone: 14 loads almost
  // nothing. `budget` is a soft cap on tiles loaded in one session: past it the error target doubles, so a long drive or
  // fly-over stops refining and stops fetching finer tiles. (The ion quota counts root-tile sessions, not requests: this
  // saves bandwidth and the 15 GB/month streaming quota, not the 1,000 sessions.)
  background: { errorTarget: 32, maxDepth: 40, budget: 700 },
  full: { errorTarget: 8, maxDepth: 60 },
  cacheBytes: [400e6, 560e6],      // LRU: unload down to the first once the second is passed (GPU-ish bytes)
  cacheTiles: [4000, 6000],        // and the same in tiles
  downloads: 8,                    // concurrent downloads per origin
  parses: 3,                       // concurrent glTF parses
};
// unlit tiles -> our HDR units: gain = K * (sun's illuminance on the ground / pi + sky), see gainFor
// (first guess, NOT calibrated against real Google tiles: with a mock tile of known albedo it came out ~1.5x
// brighter than our lit ground at k 1, sky 1.6 in the game at midday, hence these)
export const TILES_GAIN = { k: 0.17, sky: 1.0, min: 0.15 };   // (calibrated on real tiles: day k 0.17; dusk and night 2026-12-08: sky 1.0, floor 0.15, see docs/brisbane/real-world-tiles.md)

const _box = new THREE.Box3(), _m = new THREE.Matrix4(), _v = new THREE.Vector3();

export function makeTilesEngine(G, opts) {
  const { token, rect, onStatus = () => {} } = opts;
  let mode = opts.mode, dy = opts.dy, dx = opts.dx || 0, dz = opts.dz || 0, disposed = false;
  const status = { state: 'loading', error: null, ionAttributions: [] };
  const say = (state, error = null) => { status.state = state; status.error = error; onStatus(state, error); };

  const tiles = new TilesRenderer();
  tiles.fetchOptions = { ...tiles.fetchOptions, referrerPolicy: 'strict-origin-when-cross-origin' };   // (ion's Allowed URLs read the Referer)
  const ion = new CesiumIonAuthPlugin({ apiToken: token, assetId: ION_ASSET_ID, autoRefreshToken: true, useRecommendedSettings: true });
  // the ion endpoint's attributions[] (the plugin keeps them only for ion-hosted tilesets, not for Google's external one)
  const initAsset = ion._initializeFromAsset.bind(ion);
  ion._initializeFromAsset = (json) => {
    status.ionAttributions = (json.attributions || []).map((a) => ({ type: 'html', value: a.html, collapsible: !!a.collapsible }));
    initAsset(json);
    say('streaming');
  };
  tiles.registerPlugin(ion);
  // (three r187's DRACOLoader carries its decoder: the bundler emits the wasm and wrapper next to this chunk, no CDN)
  const draco = new DRACOLoader();
  tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco }));
  tiles.registerPlugin(new TileCompressionPlugin());
  tiles.registerPlugin(new UpdateOnChangePlugin());

  // background mode: tiles whose bounds lie wholly inside the modelled rectangle are not loaded or refined
  const clipPlugin = {
    name: 'GS_RECT_CLIP',
    calculateTileViewError(tile, target) {
      if (mode !== 'background') return false;
      const bv = tile.engineData && tile.engineData.boundingVolume; if (!bv) return false;
      bv.getOBB(_box, _m); _m.premultiply(tiles.group.matrixWorld);
      for (let i = 0; i < 8; i++) {
        _v.set(i & 1 ? _box.max.x : _box.min.x, i & 2 ? _box.max.y : _box.min.y, i & 4 ? _box.max.z : _box.min.z).applyMatrix4(_m);
        if (_v.x < rect.minX || _v.x > rect.maxX || _v.z < rect.minZ || _v.z > rect.maxZ) return false;   // pokes out: no opinion
      }
      target.inView = false; target.error = 0; target.distance = Infinity;
      return true;
    },
  };
  tiles.registerPlugin(clipPlugin);

  // cache and queues (the library's defaults are module singletons: ours is the only renderer using them)
  const P = TILES_PERF;
  tiles.lruCache.minBytesSize = P.cacheBytes[0]; tiles.lruCache.maxBytesSize = P.cacheBytes[1];
  tiles.lruCache.minSize = P.cacheTiles[0]; tiles.lruCache.maxSize = P.cacheTiles[1];
  tiles.downloadQueue.maxJobsPerOrigin = P.downloads;
  tiles.parseQueue.maxJobs = P.parses;

  // ---- placement ----------------------------------------------------------------------------------------------
  const group = tiles.group; group.name = 'bne_tiles3d';
  function place() {
    group.matrixAutoUpdate = false;
    group.matrix.fromArray(ecefToLocalMatrix(TILES_ORIGIN, dy, dx, dz));
    group.matrix.decompose(group.position, group.quaternion, group.scale);
    group.updateMatrixWorld(true);
  }
  place();
  G.scene.add(group);

  // ---- materials: gain, clip, fog, no shadows -------------------------------------------------------------------
  const U = {
    uTilesGain: { value: 1 }, uTilesClip: { value: mode === 'background' ? 1 : 0 },
    uTilesRect: { value: new THREE.Vector4(rect.minX, rect.minZ, rect.maxX, rect.maxZ) },
  };
  const patched = new WeakSet();
  function patch(mat) {
    if (patched.has(mat)) return; patched.add(mat);
    mat.fog = true;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTilesXZ;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 tw = vec4( transformed, 1.0 );\n#ifdef USE_INSTANCING\n tw = instanceMatrix * tw;\n#endif\n tw = modelMatrix * tw; vTilesXZ = tw.xz; }');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vTilesXZ; uniform float uTilesGain; uniform float uTilesClip; uniform vec4 uTilesRect;')
        .replace('void main() {', 'void main() {\n if ( uTilesClip > 0.5 && vTilesXZ.x > uTilesRect.x && vTilesXZ.x < uTilesRect.z && vTilesXZ.y > uTilesRect.y && vTilesXZ.y < uTilesRect.w ) discard;')
        .replace('#include <opaque_fragment>', 'outgoingLight *= uTilesGain;\n#include <opaque_fragment>');
    };
    mat.customProgramCacheKey = () => 'gs_tiles3d_' + (mat.isMeshBasicMaterial ? 'b' : 's');
    mat.needsUpdate = true;
  }
  let tris = 0;
  const onLoadModel = ({ scene }) => {
    scene.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false; o.receiveShadow = false;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m) patch(m);
    });
  };
  tiles.addEventListener('load-model', onLoadModel);
  tiles.addEventListener('load-error', (e) => {
    if (!e.tile) say('error', 'The tiles could not start: ' + (e.error && e.error.message || 'error') + ' (is the token valid for this site?)');
  });

  // The renderer's own failure messages (a tile that did not download) come as console.error pairs; the game counts
  // console.error as a fault (main.js window.__errors), so they are passed on as warnings while this engine lives.
  const prevError = console.error;
  let pairNext = false;
  const wrapper = (...a) => {
    const s = typeof a[0] === 'string' ? a[0] : '';
    if (/^TilesRenderer\b|^CesiumIonAuthPlugin|^GoogleCloudAuthPlugin/.test(s)) { pairNext = /Failed to load tile/.test(s); return console.warn('[tiles3d]', ...a); }
    if (pairNext) { pairNext = false; return console.warn('[tiles3d]', ...a); }
    return prevError(...a);
  };
  console.error = wrapper;

  // ---- per frame ------------------------------------------------------------------------------------------------
  const sunDir = new THREE.Vector3(0, 1, 0);
  function gainFor() {
    // a horizontal grey surface lit by the sun and the sky: E_sun * cos / pi + sky; Google's photographs already hold
    // their own (daylight) shading, so this only rescales them to the lit scene and follows dusk and night down
    const sun = G.render && G.render.sun, dir = G.render && G.render.sunDir;
    if (dir) sunDir.copy(dir).normalize();
    const I = sun && sun.isLight ? sun.intensity : 0, envI = G.scene.environment ? (G.scene.environmentIntensity ?? 1) : 0;
    return Math.max(TILES_GAIN.min, TILES_GAIN.k * (I * Math.max(0, sunDir.y) / Math.PI + TILES_GAIN.sky * envI));
  }
  let gainOverride = null;   // calibration / debugging: a fixed gain (null: follow the sun)
  let modelsLoaded = 0, budgetHit = false;
  tiles.addEventListener('load-model', () => { modelsLoaded++; });
  function update() {
    if (disposed) return;
    const over = mode === 'background' && modelsLoaded > (TILES_PERF.background.budget || Infinity);
    if (over !== budgetHit) { budgetHit = over; setMode(mode); }
    const cam = G.camera;
    if (!tiles.hasCamera(cam)) tiles.setCamera(cam);
    tiles.setResolutionFromRenderer(cam, G.renderer);
    U.uTilesGain.value = gainOverride ?? gainFor();
    cam.updateMatrixWorld();
    tiles.update();
  }

  function setMode(m) {
    mode = m;
    U.uTilesClip.value = m === 'background' ? 1 : 0;
    const p = TILES_PERF[m] || TILES_PERF.background;
    tiles.errorTarget = p.errorTarget * (m === 'background' && budgetHit ? 2 : 1); tiles.maxDepth = p.maxDepth;
    const upd = tiles.getPluginByName('UPDATE_ON_CHANGE_PLUGIN'); if (upd) upd.needsUpdate = true;
  }
  setMode(mode);
  // (the ion plugin's recommended settings set errorTarget 20 when the Google tileset arrives: ours win)
  tiles.addEventListener('load-root-tileset', () => setMode(mode));

  // ---- queries --------------------------------------------------------------------------------------------------
  const ray = new THREE.Raycaster();
  function raycast(origin, dir, far = 5000) {
    ray.set(origin, dir); ray.far = far; ray.firstHitOnly = true;
    const hits = []; tiles.raycast(ray, hits);
    let best = null; for (const h of hits) if (!best || h.distance < best.distance) best = h;
    return best ? { point: best.point.clone(), distance: best.distance } : null;
  }
  const down = new THREE.Vector3(0, -1, 0);
  function raycastDown(x, z, fromY = 800) { const h = raycast(new THREE.Vector3(x, fromY, z), down, 2000); return h ? h.point.y : null; }

  function attributions() {
    const out = [...status.ionAttributions];
    const list = []; tiles.getAttributions(list);
    for (const a of list) if (a && a.value && !out.some((b) => b.value === a.value)) out.push(a);
    return out;   // (shown as soon as the engine runs, not only once tiles are visible: the terms want the credit whenever tiles may show; tiles3d.js adds the 'Google Maps' and 'Cesium ion' fallbacks)
  }

  function stats() {
    const s = tiles.stats || {};
    let visTris = 0, meshes = 0;
    tiles.forEachLoadedModel?.((scene) => scene.traverse((o) => { if (o.isMesh && o.visible) { meshes++; const g = o.geometry; visTris += g.index ? g.index.count / 3 : g.attributes.position.count / 3; } }));
    tris = Math.round(visTris);
    return {
      mode, dy, state: status.state, error: status.error,
      visible: tiles.visibleTiles.size, active: tiles.activeTiles.size, inCache: s.inCache, queued: s.queued, downloading: s.downloading, parsing: s.parsing, loaded: s.loaded, failed: s.failed,
      cacheMB: +(tiles.lruCache.cachedBytes / 1e6).toFixed(1), cacheMaxMB: P.cacheBytes[1] / 1e6, errorTarget: tiles.errorTarget, maxDepth: tiles.maxDepth,
      loadedMeshes: meshes, loadedTris: tris, modelsLoaded, budgetHit, gain: +U.uTilesGain.value.toFixed(2), loading: !!tiles.isLoading,
    };
  }

  // Mean colour of the textures of the tiles on screen: { n, srgb: [r,g,b] 0..1 (mean of the bytes), lum, linLum } (the
  // gain calibration compares it with the rendered pixels)
  let _cv = null;
  function textureStats(max = 400) {
    _cv = _cv || document.createElement('canvas'); _cv.width = _cv.height = 32;
    const c = _cv.getContext('2d', { willReadFrequently: true });
    let n = 0, tex = 0, r = 0, g = 0, b = 0, ll = 0;
    const lin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    for (const t of tiles.visibleTiles) {
      const sc = t.engineData && t.engineData.scene; if (!sc) continue;
      sc.traverse((o) => {
        const m = o.isMesh && o.material, img = m && m.map && m.map.image; if (!img || tex >= max) return;
        tex++;
        try { c.drawImage(img, 0, 0, 32, 32); const d = c.getImageData(0, 0, 32, 32).data; for (let i = 0; i < d.length; i += 16) { const R = d[i] / 255, G_ = d[i + 1] / 255, B = d[i + 2] / 255; r += R; g += G_; b += B; ll += 0.2126 * lin(R) + 0.7152 * lin(G_) + 0.0722 * lin(B); n++; } } catch { /* a texture that cannot be read */ }
      });
    }
    return n ? { textures: tex, srgb: [r / n, g / n, b / n].map((v) => +v.toFixed(3)), lum: +(0.2126 * r / n + 0.7152 * g / n + 0.0722 * b / n).toFixed(3), linLum: +(ll / n).toFixed(3) } : null;
  }

  function dispose() {
    if (disposed) return; disposed = true;
    tiles.removeEventListener('load-model', onLoadModel);
    if (console.error === wrapper) console.error = prevError;   // (someone who wrapped it after us keeps theirs)
    G.scene.remove(group);
    tiles.dispose();
  }

  return {
    group, tiles, status, update, setMode, setShift(x, z) { dx = +x || 0; dz = +z || 0; place(); const upd = tiles.getPluginByName('UPDATE_ON_CHANGE_PLUGIN'); if (upd) upd.needsUpdate = true; }, setDY(v) { dy = v; place(); const upd = tiles.getPluginByName('UPDATE_ON_CHANGE_PLUGIN'); if (upd) upd.needsUpdate = true; },
    raycast, raycastDown, attributions, stats, textureStats, dispose, setGainOverride(v) { gainOverride = v; }, setBudget(n) { TILES_PERF.background.budget = n; }, get mode() { return mode; }, get dy() { return dy; },
  };
}
