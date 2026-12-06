// Top-down debug maps of the placements and navigation graphs (export-placements.mjs), drawn on a canvas in headless
// Chromium (Playwright). North up (game -z), east right. Writes <file> (the whole map) and <file>_zoom_<name>.png
// crops where lane directions, turns and signal heads are readable. Optional: skipped with a warning if Playwright is
// not installed (it is a debugging aid, not an export).
//
// Colours: lanes by travel heading (hue wheel: east red, south yellow-green, west cyan, north violet; see legend),
// connections by turn (straight grey, left green, right orange, uturn magenta), signal posts red (ticks = lantern
// facing), lamps yellow, trees green (crown size), name signs cyan, bus stops blue, pedestrian graph grey / crossings
// white.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { execSync } from 'node:child_process';

async function getPlaywright() {
  try { return await import('playwright'); } catch {}
  try { const root = execSync('npm root -g', { encoding: 'utf8' }).trim(); return createRequire(path.join(root, 'noop.js'))('playwright'); } catch {}
  return null;
}

export async function renderPlacementsMap({ file, lanes, conns, signalPosts, lamps, trees, signs, busStops, furniture, ped, extent, spawn, log = console.log }) {
  const pw = await getPlaywright(); if (!pw) { console.warn('[placements] Playwright not found: no debug map'); return; }
  const r = (v) => Math.round(v * 10) / 10;
  const data = {
    lanes: lanes.map((l) => ({ p: l.pts.flatMap((p) => [r(p[0]), r(p[1])]), g: l.grade[0], s: l.scc ? 1 : 0 })),
    conns: conns.map((c) => ({ p: c.pts.flatMap((p) => [r(p[0]), r(p[1])]), t: c.turn[0] })),
    posts: signalPosts.map((P) => ({ x: r(P.x), z: r(P.z), h: P.heads.map((h) => [h.type[0], h.yaw]), m: P.mastArm ? P.mastArm.yaw : null })),
    lamps: lamps.map((l) => [r(l.x), r(l.z), l.yaw, l.source[0]]), trees: trees.map((t) => [r(t.x), r(t.z), r(t.crown), t.key]), signs: signs.map((s) => [r(s.x), r(s.z)]),
    bus: busStops.map((b) => [r(b.pole.x), r(b.pole.z)]), furn: furniture.filter((f) => f.asset).map((f) => [r(f.x), r(f.z)]),
    spawn: { x: spawn.x, z: spawn.z }, pv: ped.V.map((v) => [r(v[0]), r(v[1])]), pe: ped.E.map((e) => [e[0], e[1], e[2] === 'crossing' ? 1 : 0]),
  };
  // crops: the player spawn on Gregory Terrace, the busiest signalised CBD junction near City Hall, the longest bridge
  const crops = [{ name: 'gregory_tce_bgs', cx: spawn.x, cz: spawn.z, m: 260 }];
  { let best = null, bd = Infinity; const ch = { x: 260, z: 600 }; for (const P of signalPosts) { if (P.junction < 0) continue; const d = Math.hypot(P.x - ch.x, P.z - ch.z); if (d < bd) { bd = d; best = P; } } if (best) crops.push({ name: 'cbd_signals', cx: best.x, cz: best.z, m: 160 }); }
  { const b = lanes.filter((l) => l.grade === 'bridge').sort((a, b) => b.len - a.len)[0]; if (b) { const p = b.pts[b.pts.length >> 1]; crops.push({ name: 'bridge', cx: p[0], cz: p[1], m: 420 }); } }
  const browser = await pw.chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent('<html><body style="margin:0;background:#111"><canvas id="c"></canvas></body></html>');
    const shots = [{ name: '', x0: extent.minX - 20, z0: extent.minZ - 20, x1: extent.maxX + 20, z1: extent.maxZ + 20, ppm: 0.55 }, ...crops.map((c) => ({ name: c.name, x0: c.cx - c.m / 2, z0: c.cz - c.m / 2, x1: c.cx + c.m / 2, z1: c.cz + c.m / 2, ppm: 1100 / c.m }))];
    await page.evaluate((d) => { window.D = d; }, data);
    for (const s of shots) {
      const out = s.name ? file.replace(/\.png$/, `_zoom_${s.name}.png`) : file;
      const W = Math.round((s.x1 - s.x0) * s.ppm), H = Math.round((s.z1 - s.z0) * s.ppm);
      await page.setViewportSize({ width: W, height: H });
      await page.evaluate(({ s, W, H }) => {
        const D = window.D, c = document.getElementById('c'); c.width = W; c.height = H; const g = c.getContext('2d');
        const X = (x) => (x - s.x0) * s.ppm, Y = (z) => (z - s.z0) * s.ppm, zoom = s.ppm > 2, inV = (x, z, m = 30) => x > s.x0 - m && x < s.x1 + m && z > s.z0 - m && z < s.z1 + m;
        g.fillStyle = '#16181c'; g.fillRect(0, 0, W, H);
        const hue = (dx, dz) => { const h = Math.atan2(dz, dx) * 180 / Math.PI; return `hsl(${(h + 360) % 360},85%,58%)`; };   // angle in screen terms: east 0 (red), south 90, west 180, north 270
        // trees
        for (const [x, z, cr, k] of D.trees) { if (!inV(x, z)) continue; g.fillStyle = k === 'palm' ? 'rgba(160,220,90,0.55)' : k === 'fig' ? 'rgba(20,120,40,0.55)' : k === 'jacaranda' ? 'rgba(150,110,230,0.55)' : k === 'poinciana' ? 'rgba(230,80,50,0.55)' : 'rgba(40,160,60,0.45)'; g.beginPath(); g.arc(X(x), Y(z), Math.max(zoom ? 2 : 0.8, cr / 2 * s.ppm), 0, 7); g.fill(); }
        // pedestrian graph
        if (zoom) { g.lineWidth = 1; for (const [a, b, cx] of D.pe) { const p = D.pv[a], q = D.pv[b]; if (!inV(p[0], p[1])) continue; g.strokeStyle = cx ? '#ffffff' : 'rgba(150,150,150,0.6)'; g.lineWidth = cx ? 2.5 : 1; g.beginPath(); g.moveTo(X(p[0]), Y(p[1])); g.lineTo(X(q[0]), Y(q[1])); g.stroke(); } }
        // lanes
        g.lineWidth = zoom ? 2.2 : 0.9;
        for (const l of D.lanes) {
          const p = l.p; if (!inV(p[0], p[1], 400)) continue;
          for (let i = 2; i < p.length; i += 2) { g.strokeStyle = l.s ? hue(p[i] - p[i - 2], p[i + 1] - p[i - 1]) : '#ffffff'; if (l.g === 'b') g.setLineDash([6, 3]); else if (l.g === 't') g.setLineDash([2, 3]); else g.setLineDash([]); g.beginPath(); g.moveTo(X(p[i - 2]), Y(p[i - 1])); g.lineTo(X(p[i]), Y(p[i + 1])); g.stroke(); }
          if (zoom) { // arrowheads every ~12 m
            let acc = 0; for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], d = Math.hypot(dx, dz); acc += d; if (acc < 12 || d < 0.1) continue; acc = 0; const ux = dx / d, uz = dz / d, x = X(p[i]), y = Y(p[i + 1]), a = 7; g.setLineDash([]); g.fillStyle = hue(dx, dz); g.beginPath(); g.moveTo(x + ux * a, y + uz * a); g.lineTo(x - uz * a * 0.6, y + ux * a * 0.6); g.lineTo(x + uz * a * 0.6, y - ux * a * 0.6); g.fill(); }
          }
        }
        g.setLineDash([]);
        if (zoom) { g.lineWidth = 1.3; const TC = { s: 'rgba(200,200,200,0.7)', l: 'rgba(60,230,90,0.85)', r: 'rgba(255,150,40,0.85)', u: 'rgba(255,0,255,0.9)' }; for (const c of D.conns) { const p = c.p; if (!inV(p[0], p[1])) continue; g.strokeStyle = TC[c.t]; g.beginPath(); g.moveTo(X(p[0]), Y(p[1])); for (let i = 2; i < p.length; i += 2) g.lineTo(X(p[i]), Y(p[i + 1])); g.stroke(); } }
        // furniture, lamps, signs, bus stops, signal posts
        if (zoom) for (const [x, z] of D.furn) { if (!inV(x, z)) continue; g.fillStyle = '#c0a080'; g.fillRect(X(x) - 2, Y(z) - 2, 4, 4); }
        for (const [x, z, yaw, src] of D.lamps) { if (!inV(x, z)) continue; g.fillStyle = src === 'o' ? '#ffffff' : '#ffd400'; g.beginPath(); g.arc(X(x), Y(z), zoom ? 4 : 1.3, 0, 7); g.fill(); if (zoom) { const a = yaw * Math.PI / 180; g.strokeStyle = '#ffd400'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(x), Y(z)); g.lineTo(X(x) + Math.cos(a) * 2.6 * s.ppm, Y(z) + Math.sin(a) * 2.6 * s.ppm); g.stroke(); } }
        for (const [x, z] of D.signs) { if (!inV(x, z)) continue; g.fillStyle = '#00e5ff'; g.fillRect(X(x) - (zoom ? 4 : 1.5), Y(z) - (zoom ? 4 : 1.5), zoom ? 8 : 3, zoom ? 8 : 3); }
        for (const [x, z] of D.bus) { if (!inV(x, z)) continue; g.fillStyle = '#3b6bff'; g.beginPath(); g.arc(X(x), Y(z), zoom ? 6 : 2, 0, 7); g.fill(); }
        for (const P of D.posts) {
          if (!inV(P.x, P.z)) continue; g.fillStyle = '#ff2020'; g.fillRect(X(P.x) - (zoom ? 4 : 1.5), Y(P.z) - (zoom ? 4 : 1.5), zoom ? 8 : 3, zoom ? 8 : 3);
          if (zoom) { for (const [t, yaw] of P.h) { const a = yaw * Math.PI / 180, L = t === 'v' ? 14 : 8; g.strokeStyle = t === 'v' ? '#ff5050' : '#ffffff'; g.lineWidth = 2; g.beginPath(); g.moveTo(X(P.x), Y(P.z)); g.lineTo(X(P.x) + Math.cos(a) * L, Y(P.z) + Math.sin(a) * L); g.stroke(); }
            if (P.m != null) { const a = P.m * Math.PI / 180; g.strokeStyle = '#ffa0a0'; g.lineWidth = 3; g.beginPath(); g.moveTo(X(P.x), Y(P.z)); g.lineTo(X(P.x) + Math.cos(a) * 8 * s.ppm, Y(P.z) + Math.sin(a) * 8 * s.ppm); g.stroke(); } }
        }
        // player spawn
        if (inV(D.spawn.x, D.spawn.z)) { g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.beginPath(); g.arc(X(D.spawn.x), Y(D.spawn.z), zoom ? 12 : 8, 0, 7); g.stroke(); g.fillStyle = '#fff'; g.fillText('player spawn', X(D.spawn.x) + 14, Y(D.spawn.z) + 4); }
        // legend
        g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(8, 8, 300, zoom ? 150 : 120); g.font = '13px sans-serif'; g.fillStyle = '#fff';
        g.fillText((s.name || 'whole map') + `  ${Math.round(s.x1 - s.x0)} x ${Math.round(s.z1 - s.z0)} m, north up`, 16, 26);
        [['east', 1, 0], ['south', 0, 1], ['west', -1, 0], ['north', 0, -1]].forEach(([n, dx, dz], i) => { g.fillStyle = hue(dx, dz); g.fillRect(16 + i * 70, 36, 14, 10); g.fillStyle = '#fff'; g.fillText(n, 34 + i * 70, 46); });
        g.fillText('lane colour = travel direction; WHITE = lane not in largest SCC', 16, 66);
        g.fillText('red signal posts, yellow lamps (white = OSM), cyan name signs', 16, 84); g.fillText('blue bus stops, green trees; dashed = bridge', 16, 102);
        if (zoom) { g.fillText('turns: green left, orange right, grey straight', 16, 120); g.fillText('white = crossings, grey = footpath graph', 16, 138); }
        // scale bar
        const sb = zoom ? 20 : 200; g.fillStyle = '#fff'; g.fillRect(16, H - 20, sb * s.ppm, 4); g.fillText(sb + ' m', 20 + sb * s.ppm, H - 14);
      }, { s, W, H });
      await page.locator('#c').screenshot({ path: out });
      log('map', out, W + 'x' + H);
    }
  } finally { await browser.close(); }
}
