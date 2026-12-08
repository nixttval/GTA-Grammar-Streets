// Real-world 3D tiles on the Brisbane level: Google Photorealistic 3D Tiles streamed through Cesium ion (asset
// 2275207), optional and off unless a token exists. docs/brisbane/real-world-tiles.md has the token, the modes and
// the terms.
//
//   makeTiles3d(G, { group, buildingsGroup }) -> G.brisbane.tiles
//     mode                 'off' | 'background' | 'full' (localStorage 'gs.tilesMode'; 'background' by default with a
//                          panel token, BUILD_TOKEN_MODE with the build's token, 'off' without one)
//     setMode(m)           'background': Google's tiles only OUTSIDE the modelled rectangle (our city, collision and
//                          gameplay stay); everything of ours is cut at the same rectangle (see 'our scene' below).
//                          'full': tiles everywhere; our buildings, terrain, roads, markings, decals, rails, river and
//                          trees are hidden from the cameras (layers), collision and street data stay; furniture, cars and
//                          people stay. 'off': nothing loaded, the game exactly as without this file.
//     setDY(m)             vertical offset of the tiles (TILES_DY below; localStorage 'gs.tilesDY' if set)
//     stats()              mode, token source, and the engine's numbers (tile counts, cache MB, triangles)
//     fitDY(opts)          the empirical TILES_DY: rays down at road points vs our surfaces (async, see below)
//     checkHorizontal()    the horizontal residual: rays at mid-height across big buildings' OSM walls (async)
//     openPanel() / closePanel()   the settings panel (also F8, and the pause menu's 'Real-world 3D tiles' item)
//
// Token, in priority: localStorage 'gs.cesiumIonToken' (the settings panel) > import.meta.env.VITE_CESIUM_ION_TOKEN
// (a URL-restricted public token set as a build variable) > none. Without one, or in 'off', the 3d-tiles-renderer
// library is never loaded (tiles3d_engine.js is a dynamic import).
import * as THREE from 'three';

// ---- configuration ------------------------------------------------------------------------------------------------
// TILES_DY: metres added to the tiles' Y. Google's heights are ellipsoidal, ours (the DEM) about AHD ~ the geoid, so it is
// minus the geoid undulation. MEASURED on the real tiles (2026-12-07): the Brisbane River's water surface in the tiles
// lies at Y -2.82 m (median of 7 spread over 2 km of river, spread -2.48..-2.98; one outlier at -7.35 is left
// out) with the EGM96 estimate -41.1, while our river surface (WATER_Y, mean tide) is at +0.3: the tiles belong +3.1 m
// higher, TILES_DY -38.0 (the undulation here is about 38 m in the datum of the tiles, not EGM96's 41.14). The tide at
// the capture is unknown, so +-1 m. Cross-check on land: with -38.0 the CBD road points read 5-8 m above the river and
// Spring Hill's 40-45 m, as the real ground does. fitDY against our ROAD heights is NOT usable as the fit: the DEM is a
// surface model with the CBD towers baked in (our CBD streets stand 13-18 m above the real ground, Spring Hill 1-7 m).
// To re-measure: G.brisbane.tiles.fitDY({ points: [[x, z], ...] }) at river points, compare its `tiles` with WATER_Y.
export const TILES_DY = -38.0;
// TILES_DX / TILES_DZ: metres added to the tiles' X (east) and Z (south). Measured 2026-12-08 on real tiles with 4 simple
// towers, rays across their long walls (see docs/brisbane/real-world-tiles.md section 5): the tiles' towers sat 1.6 m east
// of our OSM outlines (4 of 4 east), no consistent north-south sign.
export const TILES_DX = -1.6, TILES_DZ = 0;
export const TILES_FAR = { background: 9000, full: 6000 };   // camera far plane (m) while tiles are shown (ours is 2500)
export const LS = { token: 'gs.cesiumIonToken', mode: 'gs.tilesMode', dy: 'gs.tilesDY' };
const MODES = ['off', 'background', 'full'];
export const BUILD_TOKEN_MODE = 'off';   // verified on real tiles 2026-12-08: day and night gain, credits, vertical datum, horizontal (TILES_DX), request budget. Owner's open terms questions (COPPA, non-Google map, 1,000 sessions/month) are in docs/brisbane/real-world-tiles.md section 6; set 'background' to switch the tiles on for every visitor once they are accepted
const LABEL = { off: 'Off', background: 'Background', full: 'Full' };
// what 'full' hides (children of the Brisbane group, by name), besides the buildings adapter's group and the street
// decals (furniture.js DECAL keys, in 'bne_street_detail' beside furniture that stays: matched per mesh) and the
// kerb inlets' concrete lintels ('concrete_dirty' there: only street/ironwork.js drain() hoods), which would hang in
// the air over Google's kerbs once ours are hidden
const FULL_HIDE = /^(terrain_|surface_|river$|bne_rails$|bne_trees|bne_street_ground$)/;
const FULL_HIDE_KEYS = new Set(['@iron', '@tar', '@patch', '@void', '@leaves', '@tgsi', '@wear', 'concrete_dirty']);
const HIDE_LAYER = 30;   // a layer no camera renders

const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { if (v === null || v === undefined || v === '') localStorage.removeItem(k); else localStorage.setItem(k, v); } catch {} },
};

export function makeTiles3d(G, { group, buildingsGroup }) {
  const L = G.level, F = L.field;
  // the modelled rectangle: the extent of our terrain field (buildings, roads and the ground lie inside it)
  const rect = { minX: F.x0, minZ: F.z0, maxX: F.x0 + (F.nx - 1) * F.cell, maxZ: F.z0 + (F.nz - 1) * F.cell };
  const envToken = (import.meta.env && import.meta.env.VITE_CESIUM_ION_TOKEN) || '';
  const tokenInfo = () => { const t = ls.get(LS.token); return t ? { token: t, source: 'settings' } : envToken ? { token: envToken, source: 'build' } : { token: '', source: 'none' }; };
  const storedMode = () => { const m = ls.get(LS.mode); return MODES.includes(m) ? m : null; };
  // the website's built-in (URL-restricted) token starts the tiles in BUILD_TOKEN_MODE (calibrated against real tiles:
  // brightness, credit line and datum checked); set it to 'off' to hide them. A token entered in the panel starts
  // in Background.
  const wantedMode = () => { const i = tokenInfo(); return i.token ? storedMode() || (i.source === 'build' ? BUILD_TOKEN_MODE : 'background') : 'off'; };
  const dyStored = Number(ls.get(LS.dy));
  let dy = ls.get(LS.dy) !== null && Number.isFinite(dyStored) ? dyStored : TILES_DY;
  let mode = 'off', engine = null, engineToken = '', statusText = '', far0 = G.camera.far;

  // ---- our scene in each mode ------------------------------------------------------------------------------------
  // The clip rectangle is the terrain field's extent, not map.extent (the OSM bbox, ~145 m smaller a side): the
  // surfaces, roads and buildings are built out to the field's edge, so that is where our modelled city ends.
  // background: everything of ours (the Brisbane group: terrain, surfaces, rails, river, street, buildings, trees,
  //   props) is cut at the rectangle: meshes wholly outside it leave the cameras' layers, meshes crossing it get the
  //   four clipping planes on their materials (Google's tiles are discarded inside it: the seam is the rectangle).
  // full: our visuals named in FULL_HIDE, the buildings and the street decals leave the cameras' layers (the LOD and
  //   terrain code toggle .visible, so layers are left to us); collision and the street data stay.
  // Meshes built later (the buildings' cells, LOD splits) are caught as they are added ('childadded' listeners on
  // every group under ours), with a sweep every 2 s as a net.
  const clipPlanes = [new THREE.Plane(new THREE.Vector3(1, 0, 0), -rect.minX), new THREE.Plane(new THREE.Vector3(-1, 0, 0), rect.maxX), new THREE.Plane(new THREE.Vector3(0, 0, 1), -rect.minZ), new THREE.Plane(new THREE.Vector3(0, 0, -1), rect.maxZ)];
  let policy = 'none', policyGen = 0;                 // 'none' | 'background' | 'full' (what is applied to our scene)
  const clippedMats = new Map();                      // material -> its own clippingPlanes
  const _b = new THREE.Box3();
  const isDrawn = (o) => o.isMesh || o.isLine || o.isPoints || o.isSprite;
  function rootOf(o) { while (o.parent && o.parent !== group) o = o.parent; return o; }
  function fullHides(o) {
    const r = rootOf(o);
    return FULL_HIDE.test(r.name) || (buildingsGroup && r === buildingsGroup) || FULL_HIDE_KEYS.has(o.userData.streetKey);
  }
  function side(o) {   // 'in' | 'out' | 'cross' against the rectangle (instanced and skinned meshes move: 'cross')
    if (o.isInstancedMesh || o.isSkinnedMesh || !o.geometry) return 'cross';
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    o.updateWorldMatrix(true, false);
    _b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    if (_b.isEmpty()) return 'in';
    if (_b.max.x < rect.minX || _b.min.x > rect.maxX || _b.max.z < rect.minZ || _b.min.z > rect.maxZ) return 'out';
    if (_b.min.x >= rect.minX && _b.max.x <= rect.maxX && _b.min.z >= rect.minZ && _b.max.z <= rect.maxZ) return 'in';
    return 'cross';
  }
  function hide(o) { if (o.userData.tilesMask === undefined) { o.userData.tilesMask = o.layers.mask; o.layers.set(HIDE_LAYER); } }
  function clip(o) {
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m || clippedMats.has(m)) continue;
      clippedMats.set(m, m.clippingPlanes); m.clippingPlanes = clipPlanes; m.needsUpdate = true;
    }
  }
  function applyTo(o) {
    if (!isDrawn(o) || o.userData.tilesGen === policyGen) return;
    // (a mesh taken out and added back later may carry an older mode's state)
    if (o.userData.tilesMask !== undefined) { o.layers.mask = o.userData.tilesMask; delete o.userData.tilesMask; }
    o.userData.tilesGen = policyGen;
    if (policy === 'full') { if (fullHides(o)) hide(o); }
    else if (policy === 'background') { const s = side(o); if (s === 'out') hide(o); else if (s === 'cross') clip(o); }
  }
  const watched = new WeakSet();
  const onChildAdded = (e) => { watch(e.child); e.child.traverse(applyTo); };
  function watch(root) { root.traverse((o) => { if (!isDrawn(o) && !watched.has(o)) { watched.add(o); o.addEventListener('childadded', onChildAdded); } }); }
  function unwatch(root) { root.traverse((o) => { if (watched.has(o)) { watched.delete(o); o.removeEventListener('childadded', onChildAdded); } }); }
  function setPolicy(p) {
    if (p === policy) return;
    // restore everything, then apply the new one
    group.traverse((o) => { if (o.userData.tilesMask !== undefined) { o.layers.mask = o.userData.tilesMask; delete o.userData.tilesMask; } delete o.userData.tilesGen; });
    for (const [m, prev] of clippedMats) { m.clippingPlanes = prev; m.needsUpdate = true; }
    clippedMats.clear();
    policy = p; policyGen++;
    if (p === 'none') return;
    if (p === 'background') G.renderer.localClippingEnabled = true;
    watch(group); group.traverse(applyTo);
  }
  function applyScene() {
    const shown = !!engine && mode !== 'off' && engine.status.state !== 'error';   // (a rejected token: as off)
    setPolicy(shown ? mode : 'none');
    G.camera.far = shown ? Math.max(far0, TILES_FAR[mode]) : far0; G.camera.updateProjectionMatrix();
    if (G.render?.shadows?.invalidate) G.render.shadows.invalidate();
    showCredits(shown ? engine.attributions() : null);
  }

  // ---- the engine ------------------------------------------------------------------------------------------------
  // One engine at a time. `gen` rises with every request (a mode or token change), and an import that resolves for an
  // older request builds nothing (the engine wraps console.error and adds its group as it is made). A token ion
  // rejects (or a tileset that will not start) is remembered: the engine is let go on the next frame and nothing is
  // fetched again with that token until it is saved anew (setToken); the mode stays the player's choice and the
  // label says why nothing shows.
  let gen = 0, failed = null, libPromise = null;   // failed: { token, note }
  const disposeEngine = () => { if (engine) { engine.dispose(); engine = null; engineToken = ''; } };
  async function ensureEngine() {
    const { token } = tokenInfo(), my = ++gen;
    if (engine && engineToken === token) return engine;
    disposeEngine();
    if (!token || (failed && failed.token === token)) return null;
    setStatus('Loading the tiles library…');
    if (!libPromise) libPromise = import('./tiles3d_engine.js').catch((err) => { libPromise = null; throw err; });
    let lib;
    try { lib = await libPromise; } catch (err) { console.warn('[tiles3d] could not start: ' + (err && err.message || err)); setStatus('Could not load the tiles library'); return null; }
    if (my !== gen || mode === 'off' || tokenInfo().token !== token) return null;   // (superseded while loading)
    const e = lib.makeTilesEngine(G, {
      token, mode, dy, dx: TILES_DX, dz: TILES_DZ, rect,
      onStatus: (state, err) => {
        setStatus(state === 'error' ? err : state === 'streaming' ? 'Streaming' : state);
        if (state !== 'error') return;
        failed = { token, note: /\b(401|403)\b|invalid|unauthori[sz]ed|forbidden/i.test(err || '') ? 'token rejected' : 'could not start' };
        setTimeout(() => { if (engine === e) { disposeEngine(); applyScene(); refreshUi(); } }, 0);   // (not inside the library's own dispatch)
      },
    });
    engine = e; engineToken = token; return e;
  }

  async function setMode(m) {
    if (!MODES.includes(m)) return api;
    ls.set(LS.mode, m);
    if (m !== 'off' && !tokenInfo().token) { mode = 'off'; gen++; disposeEngine(); setStatus('No token: enter one below'); applyScene(); refreshUi(); return api; }
    mode = m;
    if (m === 'off') { gen++; disposeEngine(); setStatus('Off'); }
    else { const e = await ensureEngine(); if (e && mode === m) e.setMode(m); }
    applyScene(); refreshUi();
    return api;
  }

  // per frame, after the camera has moved (orbit 1000; the render follows the updaters)
  let frame = 0;
  G.onUpdate?.(() => {
    frame++;
    if (!engine || mode === 'off' || engine.status.state === 'error') { if (hud.on) showCredits(null); return; }
    engine.update();
    if (frame % 120 === 0) group.traverse(applyTo);   // (the net under the 'childadded' listeners)
    if (frame % 15 === 0) showCredits(engine.attributions());
  }, 1005, 'tiles3d');

  // ---- the credit line (required by Google's and Cesium's terms while tiles are on screen) -------------------------
  const hud = { el: null, on: false, last: '' };
  function showCredits(list) {
    // (list null: no tiles on screen; an empty list still needs the Google and Cesium credits below)
    let html = list ? list.filter((a) => a && a.value).map((a) => (a.type === 'html' ? sanitize(a.value) : escapeHtml(a.value))).join('<span class="sep"> · </span>') : null;
    // the terms want the Google Maps logo (or, where space is short, the words "Google Maps") and the Cesium ion logo
    // on screen; ion's attribution HTML is expected to carry them, and if it does not, the words stand in
    if (html !== null) {
      const low = html.toLowerCase(), sep = '<span class="sep"> · </span>';
      if (!/<img[^>]*(google)/.test(low)) html = '<b>Google Maps</b>' + (html ? sep + html : '');
      if (!/<img[^>]*(cesium)/.test(low) && !/cesium ion/.test(low)) html += sep + '<b>Cesium ion</b>';
    } else html = '';
    if (html === hud.last) return; hud.last = html;
    if (!hud.el) {
      hud.el = document.createElement('div'); hud.el.id = 'gs-tiles-credits';
      hud.el.setAttribute('style', 'position:fixed;left:.6em;bottom:.35em;z-index:40;max-width:60vw;font:11px/1.35 system-ui,sans-serif;color:#eee;text-shadow:0 1px 2px #000;pointer-events:auto;display:flex;flex-wrap:wrap;align-items:center;gap:.2em .4em;background:rgba(0,0,0,.28);padding:.15em .5em;border-radius:3px');
      document.body.appendChild(hud.el);
    }
    hud.el.innerHTML = html; hud.on = !!html; hud.el.style.display = html ? 'flex' : 'none';
    for (const img of hud.el.querySelectorAll('img')) { img.style.height = '16px'; img.style.verticalAlign = 'middle'; }
  }

  // ---- the settings panel (F8, or the pause menu) ------------------------------------------------------------------
  let panel = null;
  function setStatus(s) { statusText = s; if (panel) panel.querySelector('[data-status]').textContent = s; }
  function buildPanel() {
    panel = document.createElement('div'); panel.id = 'gs-tiles-panel';
    panel.setAttribute('style', 'position:fixed;right:1.2em;top:1.2em;z-index:1000;width:23em;font:13px/1.4 system-ui,sans-serif;color:#eee;background:rgba(12,14,18,.92);border:1px solid #556;border-radius:6px;padding:.9em 1em;display:none');
    panel.innerHTML = `<div style="font-weight:600;margin-bottom:.5em">Real-world 3D tiles <span style="opacity:.6;font-weight:400">(F8)</span></div>
      <label style="display:block;margin-bottom:.5em">Mode <select data-mode style="margin-left:.5em">${MODES.map((m) => `<option value="${m}">${LABEL[m]}</option>`).join('')}</select></label>
      <label style="display:block">Cesium ion token</label>
      <div style="display:flex;gap:.4em;margin:.25em 0 .5em"><input data-token type="password" autocomplete="off" spellcheck="false" placeholder="paste a token" style="flex:1;min-width:0"><button data-save>Save</button><button data-clear>Clear</button></div>
      <div data-src style="opacity:.75"></div><div data-status style="opacity:.9;margin-top:.3em"></div>
      <div style="opacity:.6;margin-top:.5em">Google Photorealistic 3D Tiles via Cesium ion. Background: only beyond our map. Full: everywhere, our buildings hidden.</div>
      <div style="text-align:right;margin-top:.5em"><button data-close>Close</button></div>`;
    // (keys typed here must not drive the game: input.js listens on window)
    for (const ev of ['keydown', 'keyup', 'keypress']) panel.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'keydown' && (e.code === 'Escape' || e.code === 'F8')) { e.preventDefault(); closePanel(); } });
    panel.querySelector('[data-mode]').addEventListener('change', (e) => setMode(e.target.value));
    panel.querySelector('[data-save]').addEventListener('click', () => { const v = panel.querySelector('[data-token]').value.trim(); if (!v) return; panel.querySelector('[data-token]').value = ''; api.setToken(v); });
    panel.querySelector('[data-clear]').addEventListener('click', () => { ls.set(LS.token, null); panel.querySelector('[data-token]').value = ''; setMode(tokenInfo().token ? mode : 'off'); });
    panel.querySelector('[data-close]').addEventListener('click', () => closePanel());
    document.body.appendChild(panel);
  }
  function refreshUi() {
    if (!panel) return;
    panel.querySelector('[data-mode]').value = mode;
    const src = tokenInfo().source;
    panel.querySelector('[data-src]').textContent = src === 'settings' ? 'Token: saved in this browser' : src === 'build' ? 'Token: the site\'s own (build setting)' : 'Token: none';
    panel.querySelector('[data-status]').textContent = statusText;
  }
  function openPanel() { if (!panel) buildPanel(); refreshUi(); panel.style.display = 'block'; if (document.pointerLockElement) document.exitPointerLock?.(); }
  function closePanel() { if (panel) panel.style.display = 'none'; }
  const onKey = (e) => { if (e.code === 'F8') { e.preventDefault(); if (panel && panel.style.display !== 'none') closePanel(); else openPanel(); } };
  window.addEventListener('keydown', onKey);

  // ---- the alignment fits ------------------------------------------------------------------------------------------
  // Wait until the tiles under a camera have settled: no downloads, parses or queue for a few polls AND, when a probe is
  // given, the probe (a function returning a number or null, e.g. a ray hit) is non-null and has stopped changing (the
  // tiles refine as they load, so the first hit is the coarse tile's), up to `ms`.
  async function settle(ms = 60000, probe = null) {
    const t0 = performance.now(); let calm = 0, last = null;
    while (performance.now() - t0 < ms) {
      if (window.__advance) window.__advance(2); else await new Promise(requestAnimationFrame);
      await new Promise((r) => setTimeout(r, 250));
      const s = engine.stats(), idle = (s.downloading || 0) + (s.parsing || 0) + (s.queued || 0) === 0 && s.visible > 0;
      let ok = idle;
      if (idle && probe) { const v = probe(); ok = v !== null && (last !== null && Math.abs(v - last) < 0.05); last = v; } else last = null;
      calm = ok ? calm + 1 : 0;
      if (calm >= 3) return true;
    }
    return false;
  }
  // TILES_DY: rays straight down at road points (the street data's kerb runs, n of them over the map), each after
  // the high-detail tiles round it have loaded (a camera 60 m above it, looking down), the hit's Y less our surface's
  // (groundY: the road surface); the median of (ours - theirs) moves the tiles onto our ground.
  async function fitDY({ n = 30, wait = 45000, points = null } = {}) {
    if (!engine) throw Error('tiles are off');
    // (centre lines of the at-grade roads, wider ones first, spread over the map by a 150 m grid: one point a cell)
    const roads = (G.level.roads || []).filter((r) => r.pts && r.pts.length > 1 && !r.bridge && !r.tunnel).sort((a, b) => (b.width || 0) - (a.width || 0));
    const pts = [], used = new Set();
    for (const r of roads) for (let k = 0; k < r.pts.length; k += 2) {
      const [x, z] = r.pts[k], key = Math.floor(x / 150) + ',' + Math.floor(z / 150);
      if (used.has(key) || x < rect.minX + 60 || x > rect.maxX - 60 || z < rect.minZ + 60 || z > rect.maxZ - 60) continue;
      used.add(key); pts.push([x, z]);
    }
    for (let i = pts.length - 1; i > 0; i--) { const j = (i * 7919) % (i + 1); [pts[i], pts[j]] = [pts[j], pts[i]]; }   // (fixed shuffle)
    pts.length = Math.min(pts.length, n);
    if (points) pts.splice(0, pts.length, ...points);   // [[x, z], ...]: sample exactly these instead
    const prevMode = mode; if (mode !== 'full') engine.setMode('full');   // (raycast all tiles, not only beyond the map)
    const cam = G.camera, saved = { p: cam.position.clone(), q: cam.quaternion.clone() }, rows = [];
    for (const [x, z] of pts) {
      const ours = G.level.groundY ? G.level.groundY(x, z) : G.level.terrainY(x, z);
      cam.position.set(x + 1, ours + 60, z + 1); cam.lookAt(x, ours, z); cam.updateMatrixWorld();
      const probe = () => engine.raycastDown(x, z, ours + 300);
      const settled = await settle(wait, probe);
      const y = probe();
      rows.push({ x: +x.toFixed(1), z: +z.toFixed(1), ours: +ours.toFixed(2), tiles: y === null ? null : +y.toFixed(2), d: y === null ? null : +(ours - y).toFixed(2), settled });
    }
    if (prevMode !== 'full') engine.setMode(prevMode);
    cam.position.copy(saved.p); cam.quaternion.copy(saved.q); cam.updateMatrixWorld();
    const ds = rows.filter((r) => r.d !== null && r.settled).map((r) => r.d).sort((a, b) => a - b);
    const med = ds.length ? ds[ds.length >> 1] : null, mad = ds.length ? [...ds.map((d) => Math.abs(d - med))].sort((a, b) => a - b)[ds.length >> 1] : null;
    return { currentDY: dy, medianCorrection: med, mad, suggestedDY: med === null ? null : +(dy + med).toFixed(2), hits: ds.length, of: rows.length, rows };
  }
  // Horizontal residual: for big buildings (OSM footprints in level.map.buildings), rays across each long wall at
  // half its height, from 15 m outside toward the inside, along the wall's normal; the tiles' hit is compared with
  // the OSM wall line (positive: their wall is outside ours).
  async function checkHorizontal({ count = 6, wait = 45000, near = null } = {}) {
    if (!engine) throw Error('tiles are off');
    const B = (G.level.map && G.level.map.buildings || []).filter((b) => !b.part && b.ring && b.ring.length > 3 && (b.height || 0) > 25 && Number.isFinite(b.y0) && Number.isFinite(b.top));
    const area = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
    const big = B.map((b) => ({ b, a: area(b.ring) })).filter((o) => o.a > 1200).sort((p, q) => q.a - p.a);
    if (near) { const c = (o) => { let x = 0, z = 0; for (const p of o.b.ring) { x += p[0] / o.b.ring.length; z += p[1] / o.b.ring.length; } return Math.hypot(x - near[0], z - near[1]); }; big.sort((p, q) => c(p) - c(q)); }
    big.length = Math.min(big.length, count);
    const prevMode = mode; if (mode !== 'full') engine.setMode('full');
    const cam = G.camera, saved = { p: cam.position.clone(), q: cam.quaternion.clone() }, rows = [];
    for (const { b } of big) {
      const r = b.ring, sgn = r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) > 0 ? 1 : -1;
      let cx = 0, cz = 0; for (const [x, z] of r) { cx += x / r.length; cz += z / r.length; }
      const h = b.top - b.y0, gy = b.y0;
      cam.position.set(cx + 80, gy + h + 60, cz + 80); cam.lookAt(cx, gy + h / 2, cz); cam.updateMatrixWorld();
      // the two longest edges
      const edges = r.map((p, i) => { const q = r[(i + 1) % r.length]; return { a: p, b: q, l: Math.hypot(q[0] - p[0], q[1] - p[1]) }; }).sort((p, q) => q.l - p.l).slice(0, 2);
      const rays = edges.map((e) => {
        const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2, dx = (e.b[0] - e.a[0]) / e.l, dz = (e.b[1] - e.a[1]) / e.l;
        const nx = sgn * dz, nz = -sgn * dx;   // outward normal
        const y = b.y0 + Math.min(h / 2, 20);
        return { e, o: new THREE.Vector3(mx + nx * 15, y, mz + nz * 15), d: new THREE.Vector3(-nx, 0, -nz) };
      });
      // (a ray that finds nothing yet reads 0: the probe wants the first ray's hit stable, a miss is tried again)
      const settled = await settle(wait, () => { const hit = engine.raycast(rays[0].o, rays[0].d, 40); return hit ? hit.distance : null; });
      for (const { e, o, d } of rays) {
        const hit = engine.raycast(o, d, 40);
        rows.push({ name: b.name || b.id || '', l: +e.l.toFixed(1), residual: hit ? +(15 - hit.distance).toFixed(2) : null, settled });
      }
    }
    if (prevMode !== 'full') engine.setMode(prevMode);
    cam.position.copy(saved.p); cam.quaternion.copy(saved.q); cam.updateMatrixWorld();
    const rs = rows.filter((r) => r.residual !== null && r.settled).map((r) => Math.abs(r.residual)).sort((a, b) => a - b);
    return { medianAbs: rs.length ? rs[rs.length >> 1] : null, rows };
  }

  const api = {
    get mode() { return mode; }, get dy() { return dy; }, rect, TILES_DY,
    setMode,
    setShift(x, z) { if (engine) engine.setShift(x, z); return api; },
    setDY(v) { dy = +v; ls.set(LS.dy, String(dy)); if (engine) engine.setDY(dy); return api; },
    setToken(t) { failed = null; ls.set(LS.token, t || null); return setMode(t ? (storedMode() && storedMode() !== 'off' ? storedMode() : 'background') : tokenInfo().token ? mode : 'off'); },
    clearToken() { return api.setToken(null); },
    stats() { return { mode, dy, tokenSource: tokenInfo().source, status: statusText, tokenFailed: failed ? failed.note : null, policy, rect, far: G.camera.far, ...(engine ? engine.stats() : {}) }; },
    label() { const t = tokenInfo().token; return !t ? 'Off (no token)' : mode !== 'off' && failed && failed.token === t ? LABEL[mode] + ' (' + failed.note + ')' : LABEL[mode]; },
    cycle(d = 1) { if (!tokenInfo().token) { openPanel(); return; } return setMode(MODES[(MODES.indexOf(mode) + (d < 0 ? MODES.length - 1 : 1)) % MODES.length]); },
    openPanel, closePanel, fitDY, checkHorizontal, settle: (ms) => (engine ? settle(ms) : Promise.resolve(false)),
    get engine() { return engine; },
    dispose() { window.removeEventListener('keydown', onKey); window.removeEventListener('pagehide', onPageHide); gen++; disposeEngine(); mode = 'off'; applyScene(); unwatch(group); hud.el?.remove(); hud.el = null; panel?.remove(); panel = null; },
  };
  // (a page going into the back/forward cache keeps its engine: it comes back as it was)
  const onPageHide = (e) => { if (!e.persisted) api.dispose(); };
  window.addEventListener('pagehide', onPageHide);
  // start in the stored mode (nothing at all happens without a token)
  const m0 = wantedMode();
  if (m0 !== 'off') setMode(m0); else setStatus(tokenInfo().token ? 'Off' : 'No token');
  return api;
}

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
// ion's attribution HTML is third-party markup: only text, links (https) and images (https or data:image) survive
const KEEP = new Set(['A', 'IMG', 'SPAN', 'BR', 'DIV', 'P', 'B', 'STRONG', 'EM', 'I', 'SMALL', 'UL', 'LI']);
function sanitize(html) {
  const doc = new DOMParser().parseFromString('<div>' + String(html) + '</div>', 'text/html'), root = doc.body.firstChild;
  const walk = (el) => {
    for (const c of [...el.childNodes]) {
      if (c.nodeType === 3) continue;
      if (c.nodeType !== 1 || !KEEP.has(c.tagName)) { if (c.nodeType === 1 && !/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED)$/.test(c.tagName)) { walk(c); c.replaceWith(...c.childNodes); } else c.remove(); continue; }
      for (const at of [...c.attributes]) {
        const n = at.name.toLowerCase(), v = at.value.trim();
        const ok = (n === 'href' && c.tagName === 'A' && /^https:\/\//i.test(v)) || (n === 'src' && c.tagName === 'IMG' && (/^https:\/\//i.test(v) || /^data:image\/(png|gif|jpeg|webp|svg\+xml);/i.test(v))) || n === 'alt' || n === 'title';
        if (!ok) c.removeAttribute(at.name);
      }
      if (c.tagName === 'A') { c.setAttribute('target', '_blank'); c.setAttribute('rel', 'noopener noreferrer'); c.style.color = 'inherit'; }
      walk(c);
    }
  };
  walk(root);
  return root.innerHTML;
}
