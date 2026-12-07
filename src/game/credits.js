// Brisbane level credits: an always-visible OpenStreetMap line (ODbL asks for visible attribution) in the bottom right
// corner, and a Credits screen opened from the pause menu. The 3D tiles credit line (Google / Cesium, tiles3d.js,
// #gs-tiles-credits, bottom left) is drawn by that module while tiles are on; this screen only names it, never copies it.
// Keep in step with CREDITS.md and tools/unreal/lib/modelled.mjs (attributionText).
const SECTIONS = [
  ['Map data', [
    ['© OpenStreetMap contributors', 'Roads, buildings, parks, water and trees, from BBBike\'s Brisbane extract. Open Database License (ODbL) 1.0. The processed map is a derived database and stays under the ODbL.', 'https://www.openstreetmap.org/copyright'],
    ['AWS Terrain Tiles (Mapzen / Tilezen)', 'Elevation, Terrarium encoding. Combines SRTM, GMTED, ETOPO1 and national DEMs, including Geoscience Australia (CC BY 4.0).', 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md'],
  ]],
  ['Landmark research', [
    ['Wikipedia', 'Building descriptions and facts used to model landmarks. CC BY-SA 4.0.', 'https://creativecommons.org/licenses/by-sa/4.0/'],
    ['Queensland Heritage Register', 'Heritage listings, read through Wikipedia\'s transcriptions. CC BY 4.0, State of Queensland.', 'https://creativecommons.org/licenses/by/4.0/'],
  ]],
  ['Real-world 3D tiles (optional, only while switched on)', [
    ['Google Photorealistic 3D Tiles', 'Streamed live through Cesium ion. Google\'s logo and data credits are shown on screen at the bottom left while the tiles are on.', 'https://developers.google.com/maps/documentation/tile/policies'],
    ['Cesium ion and 3d-tiles-renderer', 'Cesium ion service. 3d-tiles-renderer is Apache-2.0.', 'https://github.com/NASA-AMMOS/3DTilesRendererJS'],
  ]],
  ['Textures, skies and models', [
    ['Poly Haven', 'Ground, brick, concrete, metal and wood materials, sky maps and props. CC0 1.0.', 'https://polyhaven.com/license'],
    ['ambientCG', 'Metal009 material. CC0 1.0.', 'https://docs.ambientcg.com/license/'],
    ['MakeHuman (through MPFB 2.0.18)', 'Base mesh for the people and police. CC0 1.0.', 'http://www.makehumancommunity.org/'],
  ]],
  ['Animation', [
    ['CMU Graphics Lab Motion Capture Database', 'The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.', 'http://mocap.cs.cmu.edu/'],
  ]],
  ['Fonts and software', [
    ['Changa One', 'Eduardo Tunni. SIL Open Font License 1.1.', 'https://openfontlicense.org/'],
    ['three.js', 'MIT.', 'https://threejs.org/'],
    ['Vite', 'MIT.', 'https://vite.dev/'],
    ['earcut', 'Polygon triangulation (Mapbox). ISC.', 'https://github.com/mapbox/earcut'],
    ['Socket.IO and node-qrcode', 'Phone controller relay and pairing code. MIT.', 'https://socket.io/'],
    ['Reference photos', 'Landmark colours were checked against Wikimedia Commons photos (various CC licences) and Wikidata (CC0). No images are shipped.', 'https://commons.wikimedia.org/'],
  ]],
];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function makeCredits(G) {
  const hud = document.createElement('a');
  hud.id = 'gs-osm-credit'; hud.href = 'https://www.openstreetmap.org/copyright'; hud.target = '_blank'; hud.rel = 'noopener noreferrer';
  hud.textContent = '© OpenStreetMap contributors';
  hud.setAttribute('style', 'position:fixed;right:.6em;bottom:.35em;z-index:40;font:11px/1.35 system-ui,sans-serif;color:#eee;text-decoration:none;text-shadow:0 1px 2px #000;background:rgba(0,0,0,.28);padding:.15em .5em;border-radius:3px;pointer-events:auto');
  document.body.appendChild(hud);

  const root = document.createElement('div'); root.id = 'gs-credits';
  root.setAttribute('style', 'position:fixed;inset:0;z-index:1100;display:none;place-items:center;background:rgba(6,8,12,.86);font:14px/1.45 system-ui,sans-serif;color:#eee');
  root.innerHTML = `<div style="width:min(52em,92vw);max-height:86vh;overflow:auto;background:rgba(14,16,20,.95);border:1px solid #556;border-radius:6px;padding:1.2em 1.5em">
    <div style="display:flex;justify-content:space-between;align-items:baseline"><h2 style="margin:0 0 .6em;font-size:1.5em;letter-spacing:.06em">Credits</h2><button data-close>Close (Esc)</button></div>
    ${SECTIONS.map(([h, rows]) => `<h3 style="margin:1em 0 .3em;font-size:.8em;letter-spacing:.14em;text-transform:uppercase;color:#ffb056">${esc(h)}</h3>${rows.map(([n, d, u]) => `<div style="margin:.35em 0"><a href="${esc(u)}" target="_blank" rel="noopener noreferrer" style="color:#fff;font-weight:600">${esc(n)}</a><div style="opacity:.75;font-size:.92em">${esc(d)}</div></div>`).join('')}`).join('')}
    <p style="opacity:.6;font-size:.85em;margin-top:1.2em">Full list and licences: CREDITS.md</p></div>`;
  document.body.appendChild(root);
  const api = {
    open: false,
    show() { api.open = true; root.style.display = 'grid'; root.querySelector('[data-close]').focus(); },
    hide() { api.open = false; root.style.display = 'none'; },
  };
  root.querySelector('[data-close]').addEventListener('click', () => api.hide());
  root.addEventListener('click', (e) => { if (e.target === root) api.hide(); });
  return api;
}
