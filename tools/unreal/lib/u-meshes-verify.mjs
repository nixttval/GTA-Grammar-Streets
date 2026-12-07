// Verify export-meshes.mjs output: Khronos glTF-Validator on every GLB, then three.js renders in headless Chromium.
//   node tools/unreal/lib/u-meshes-verify.mjs [--no-validate] [--no-render] [--shots <dir>]
// Renders use FrontSide materials coloured per material slot, so a face wound the wrong way shows as a hole.
// Playwright is not a dependency of tools/unreal (it is big and only needed here): it is resolved from wherever node
// finds it (NODE_PATH or a global install).
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { OUT, ROOT } from '../load.mjs';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), DIR = path.join(OUT, 'meshes');
const req = createRequire(import.meta.url);
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const SHOTS = arg('--shots') || path.join(OUT, 'renders');
const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8'));

// ---- 1. glTF-Validator -----------------------------------------------------------------------------------------------
if (!process.argv.includes('--no-validate')) {
  const validator = req('gltf-validator');
  const tot = { files: 0, errors: 0, warnings: 0, infos: 0, codes: {} };
  for (const f of manifest.files) {
    const bytes = new Uint8Array(fs.readFileSync(path.join(DIR, f.file)));
    const r = await validator.validateBytes(bytes, { maxIssues: 50, uri: f.file });
    tot.files++; tot.errors += r.issues.numErrors; tot.warnings += r.issues.numWarnings; tot.infos += r.issues.numInfos;
    for (const m of r.issues.messages) if (m.severity <= 1) tot.codes[m.code] = (tot.codes[m.code] || 0) + 1;
    if (r.issues.numErrors) console.error(f.file, r.issues.messages.filter((m) => m.severity === 0).slice(0, 3));
  }
  console.log('[validate]', JSON.stringify(tot));
  fs.writeFileSync(path.join(DIR, 'validation.json'), JSON.stringify(tot, null, 1));
}

// ---- 2. renders --------------------------------------------------------------------------------------------------------
if (!process.argv.includes('--no-render')) {
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const f of fs.readdirSync(SHOTS)) if (/^meshes_.*\.png$/.test(f)) fs.unlinkSync(path.join(SHOTS, f));   // (no stale views)
  let playwright; try { playwright = req('playwright'); } catch { playwright = req(path.join(process.env.NODE_PATH || '/opt/node-tools/node_modules', 'playwright')); }
  const THREE_DIR = path.join(HERE, 'node_modules/three');
  const srv = http.createServer((q, s) => {
    const u = decodeURIComponent(q.url.split('?')[0]);
    const f = u.startsWith('/three/') ? path.join(THREE_DIR, u.slice(7)) : u.startsWith('/m/') ? path.join(DIR, u.slice(3)) : u === '/' ? null : null;
    if (u === '/') { s.setHeader('content-type', 'text/html'); s.end(pageHtml()); return; }
    if (!f || !fs.existsSync(f)) { s.statusCode = 404; s.end(); return; }
    s.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream'); s.end(fs.readFileSync(f));
  });
  await new Promise((r) => srv.listen(0, r));
  const port = srv.address().port;
  const browser = await playwright.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('console', (m) => { if (m.type() === 'error') console.log('[page]', m.text()); });
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction(() => window.ready === true);
  const { level } = await import('../load.mjs').then((m) => m.load());
  const Ty = level.terrainY;
  // views: [name, cells, camera [x, y, z] game, target, fov]; cells by their game-space position
  const cg = level.cellGrid, cellOf = (x, z) => `c${String(Math.floor((x - cg.x0) / cg.size)).padStart(2, '0')}_${String(Math.floor((z - cg.z0) / cg.size)).padStart(2, '0')}`;
  const around = (x, z, r = 1) => { const out = []; for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) out.push(cellOf(x + dx * cg.size, z + dz * cg.size)); return [...new Set(out)]; };
  const P = level.shots, at = (x, z, h) => [x, Ty(x, z) + h, z];
  const views = [];
  const add = (name, cx, cz, cam, tgt, fov = 55, r = 1, layers = null) => views.push({ name, cells: around(cx, cz, r), cam, tgt, fov, layers });
  const { toLocal } = await import('../../brisbane/geo.mjs');
  // street level: the game's own street shots (camera 1.7 m up a footpath)
  for (const k of ['george', 'roma_st', 'gregory']) { const s = P[k]; if (s?.cam) add('street_' + k, s.cam[0], s.cam[2], s.cam, s.target, 60); }
  // obliques from ~120 m: [name, lat, lon, camera offset east, up, south (m), fov]
  const OB = [['oblique_bgs', -27.4592, 153.0170, -90, 110, 140, 50], ['oblique_roma', -27.4655, 153.0185, 160, 120, 120, 50],
    ['oblique_victoria_bridge', -27.4728, 153.0212, -170, 70, -60, 55], ['oblique_springhill_houses', -27.4612, 153.0262, 80, 70, 90, 50],
    ['oblique_cityhall', -27.4689, 153.0235, 110, 90, 120, 50]];
  for (const [name, lat, lon, ex, up, sz, fov] of OB) { const [x, z] = toLocal(lat, lon), y = Ty(x, z); add(name, x, z, [x + ex, y + up, z + sz], [x, y, z], fov, 1); }
  // plan views (straight down)
  const cbd = P.cbd.target, roma = P.roma.target;
  add('plan_cbd', cbd[0], cbd[2], [cbd[0], cbd[1] + 420, cbd[2] + 0.01], [cbd[0], cbd[1], cbd[2]], 45, 1);
  add('plan_roma', roma[0], roma[2], [roma[0], roma[1] + 420, roma[2] + 0.01], [roma[0], roma[1], roma[2]], 45, 1);
  // close-ups: a kerb and channel from 0.5 m up, 1.3 m out on the road, looking along it (the kerb edge nearest the
  // George St shot); hipped house roofs in Spring Hill from 25 m
  {
    const K = level.surfaces.kerb, s = P.george.cam; let best = null;
    for (let e = 0; e < K.length / 4; e++) {
      const ax = K[e * 4], az = K[e * 4 + 1], bx = K[e * 4 + 2], bz = K[e * 4 + 3], l = Math.hypot(bx - ax, bz - az); if (l < 0.5) continue;
      const nx = (bz - az) / l, nz = -(bx - ax) / l; if (level.maskAt(ax + nx * 0.7, az + nz * 0.7) !== 1) continue;
      const d = Math.hypot(ax - s[0], az - s[2]); if (!best || d < best.d) best = { d, ax, az, tx: (bx - ax) / l, tz: (bz - az) / l, nx, nz };
    }
    const { ax, az, tx, tz, nx, nz } = best, y = Ty(ax, az);
    add('kerb_closeup', ax, az, [ax + nx * 1.3 - tx * 1.5, y + 0.5, az + nz * 1.3 - tz * 1.5], [ax + tx * 5, y, az + tz * 5], 50, 0, ['Road', 'Walk', 'Kerb', 'Markings']);
  }
  {
    const rows = JSON.parse(fs.readFileSync(path.join(DIR, 'buildings.json'), 'utf8')), [hx, hz] = toLocal(-27.4600, 153.0275);
    const h = rows.filter((r) => (r.roof === 'queenslander' || r.roof === 'hip') && r.family === 'Timber').sort((a, b) => Math.hypot(a.centroid[0] - hx, a.centroid[1] - hz) - Math.hypot(b.centroid[0] - hx, b.centroid[1] - hz))[0];
    const [x, z] = h.centroid, y = h.top; add('houses_closeup', x, z, [x + 14, y + 7, z + 16], [x, y - 3, z], 55, 0, ['Bldg', 'Road', 'Walk', 'Kerb', 'Path', 'Wall']);
  }
  // a tunnel portal (export-meshes.mjs stats.portals) from 14 m out on the road, 2 m up
  {
    const po = manifest.stats?.portals?.list?.find((q) => q.kind === 'road' && /Countess/.test(q.name)) || manifest.stats?.portals?.list?.[0];
    if (po) add('tunnel_portal', po.x, po.z, [po.x + 10, Ty(po.x, po.z) + 3, po.z + 12], [po.x, Ty(po.x, po.z) + 2.5, po.z], 60, 1, ['Wall', 'Road', 'Walk', 'Kerb', 'Path', 'Bldg', 'Bridge']);
  }
  // the voco hotel (two stepped parts on a steep site) from the street below it: daylight between wall foot and the
  // footpath / road meshes would show as a floating building
  {
    const rows = JSON.parse(fs.readFileSync(path.join(DIR, 'buildings.json'), 'utf8')), v = rows.filter((r) => /voco/i.test(r.name));
    if (v.length) {
      const x = v.reduce((a, r) => a + r.centroid[0], 0) / v.length, z = v.reduce((a, r) => a + r.centroid[1], 0) / v.length;
      add('voco_street', x, z, [x - 46, Ty(x - 46, z + 8) + 2, z + 8], [x, Ty(x, z) + 12, z], 60, 1, ['Bldg', 'Glass', 'Road', 'Walk', 'Kerb', 'Path', 'Wall']);
    }
  }
  // bridges over roads, from the road beneath (export-meshes.mjs lists a few in manifest.overpassViews)
  for (const [i, o] of (manifest.overpassViews || []).slice(0, 3).entries()) {
    const px = Math.cos(o.heading), pz = -Math.sin(o.heading), x = o.x + px * 22, z = o.z + pz * 22;
    add('overpass_' + i, o.x, o.z, [x, Ty(x, z) + 1.7, z], [o.x, o.deckY - 1.5, o.z], 60, 1);
  }
  for (const v of views) {
    const files = [];
    for (const f of manifest.files) if (v.cells.includes(`c${String(f.cell[0]).padStart(2, '0')}_${String(f.cell[1]).padStart(2, '0')}`) && (!v.layers || v.layers.includes(f.layer))) files.push({ url: '/m/' + f.file, corner: f.corner.game });
    const t = Date.now();
    const info = await page.evaluate(async (v) => window.show(v), { ...v, files });
    await page.screenshot({ path: path.join(SHOTS, `meshes_${v.name}.png`) });
    console.log('[render]', v.name, files.length, 'files', info, (Date.now() - t) + ' ms');
  }
  await browser.close(); srv.close();
}

// The page: ground plane from the level is not drawn (the landscape is UE's); a sky colour, a sun, slot colours.
function pageHtml() { return `<!doctype html><html><body style="margin:0;background:#9fb8cf">
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const R = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true }); R.setSize(innerWidth, innerHeight); document.body.appendChild(R.domElement);
R.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9fb8cf);
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x8a8070, 2.2)); scene.add(new THREE.AmbientLight(0xffffff, 0.5));
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6); sun.position.set(-450, 700, 250); scene.add(sun);
const cam = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.05, 6000);
const SLOT = (n) => {
  const T = { Road_Asphalt: 0x3d3f42, Road_Concrete: 0x9a9890, Road_Pavers: 0x8a6e5a, Road_Gravel: 0x8a8070, Walk_Concrete: 0xb9b4a8, Walk_Pavers: 0xa89a88, Path_Concrete: 0xc2bca8,
    Ballast: 0x6e665c, Kerb_Concrete: 0xd8d4c8, Kerb_Channel: 0xa8a49a, Kerb_Edge: 0xc8c2b0, Paint_White: 0xf4f4f0, Paint_Red: 0xb03a30, Paint_Yellow: 0xe0c040,
    Roof_Flat: 0x77746e, Roof_Metal: 0x9ea4a6, Roof_Tile: 0xa0543c, Bldg_Coping: 0xcfc8b8, Bldg_Soffit: 0x6a6a6a, Bldg_Curtain_Glass: 0x5f7f96,
    Rail_Steel: 0x6a5a50, Rail_Sleeper: 0xa09a90, Bridge_Concrete: 0xb0aca2, Bridge_Barrier: 0xc8c4ba, Bridge_Railing: 0x505860, Bridge_Pier: 0xa8a49a,
    Water_River: 0x3b5a66, Water_Pond: 0x46705a, Hedge: 0x3c5a2a, Fence_Metal: 0x505456, Fence_Timber: 0x8a6a48, Wall_Retaining: 0xa09a8a, Wall_Masonry: 0xb0a490,
    Wall_Brick: 0x9a5a44, Wall_Stone: 0xb9a283, Wall_Concrete: 0xaaa69e, GuardRail_Steel: 0xb8bcc0, GuardRail_Post: 0x8a8e90, Barrier_Concrete: 0xc8c4b8 };
  if (T[n] !== undefined) return T[n];
  if (/_Ground$/.test(n)) return 0x6c5f55;   // ground storeys darker (shopfronts)
  return null;   // walls: vertex colour
};
const mats = new Map();
const matFor = (name, hasColor) => {
  const k = name + hasColor; if (mats.has(k)) return mats.get(k);
  const c = SLOT(name), m = new THREE.MeshStandardMaterial({ color: c ?? 0xffffff, vertexColors: c === null && hasColor, roughness: 0.85, side: THREE.FrontSide, flatShading: false });
  if (/Paint/.test(name)) { m.polygonOffset = true; m.polygonOffsetFactor = -2; }
  mats.set(k, m); return m;
};
const loader = new GLTFLoader(), cache = new Map(); let root = new THREE.Group(); scene.add(root);
window.show = async (v) => {
  scene.remove(root); root = new THREE.Group(); scene.add(root);
  let tris = 0;
  await Promise.all(v.files.map(async (f) => {
    let g = cache.get(f.url); if (!g) { g = await loader.loadAsync(f.url); cache.set(f.url, g); }
    const o = g.scene.clone(true); o.position.set(f.corner[0], 0, f.corner[2]);
    o.traverse((m) => { if (m.isMesh) { m.material = matFor(m.material.name, !!m.geometry.attributes.color); tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; } });
    root.add(o);
  }));
  cam.fov = v.fov; cam.aspect = innerWidth / innerHeight; cam.position.set(...v.cam); cam.lookAt(...v.tgt); cam.updateProjectionMatrix();
  R.render(scene, cam);
  return { tris };
};
window.ready = true;
</script></body></html>`; }
