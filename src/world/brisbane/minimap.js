// The HUD's map of Brisbane (src/game/hud.js radar and the pause map), drawn once from the real map data: parks and
// school fields green, the river blue, the roads by class, the rail lines, and the buildings dark.
const PPM = 1.25;   // pixels a metre
const W = { motorway: 1.0, trunk: 1.0, primary: 1.0, secondary: 0.95, tertiary: 0.9 };

export function makeMinimap(L) {
  const E = L.bounds, pad = 140, x0 = E.minX - pad, z0 = E.minZ - pad, x1 = E.maxX + pad, z1 = E.maxZ + pad;
  const c = document.createElement('canvas'); c.width = Math.ceil((x1 - x0) * PPM); c.height = Math.ceil((z1 - z0) * PPM);
  const g = c.getContext('2d');
  g.setTransform(PPM, 0, 0, PPM, -x0 * PPM, -z0 * PPM);
  g.fillStyle = '#2b2f33'; g.fillRect(x0, z0, x1 - x0, z1 - z0);
  const poly = (o) => { g.beginPath(); for (const ring of [o.outer, ...(o.inner || [])]) { if (!ring.length) continue; g.moveTo(ring[0][0], ring[0][1]); for (const p of ring) g.lineTo(p[0], p[1]); g.closePath(); } };
  g.fillStyle = '#34503a'; for (const p of L.map.parks) { poly(p); g.fill('evenodd'); }
  g.fillStyle = '#3e6143'; for (const p of L.map.pitches) { poly(p); g.fill('evenodd'); }
  g.fillStyle = '#2f4f66'; for (const w of L.map.water) { poly(w); g.fill('evenodd'); }
  g.lineCap = 'round'; g.lineJoin = 'round';
  // rail: a dashed grey line
  g.strokeStyle = 'rgba(190,190,180,.55)'; g.lineWidth = 2.2; g.setLineDash([6, 5]);
  for (const r of L.map.rails) { if (r.tunnel) continue; g.beginPath(); r.pts.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); }
  g.setLineDash([]);
  // roads: tunnels faint, the rest light, main roads a little warmer
  const draw = (r, col, extra = 0) => { g.strokeStyle = col; g.lineWidth = r.width + extra; g.beginPath(); r.pts.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); };
  for (const r of L.map.roads) if (r.tunnel) draw(r, 'rgba(160,160,150,.25)');
  for (const r of L.map.roads) if (!r.tunnel) draw(r, 'rgba(120,124,126,.9)', r.walk * 1.4);
  for (const r of L.map.roads) if (!r.tunnel) draw(r, W[r.cls] ? '#d9d2bf' : '#b9b8b0');
  g.strokeStyle = 'rgba(200,200,190,.35)'; g.lineWidth = 1.5;
  for (const p of L.map.paths) { g.beginPath(); p.pts.forEach((q, k) => (k ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.stroke(); }
  // buildings
  g.fillStyle = '#17191c'; g.strokeStyle = 'rgba(244,241,234,.12)'; g.lineWidth = 0.6;
  for (const b of L.map.buildings) { g.beginPath(); g.moveTo(b.ring[0][0], b.ring[0][1]); for (const p of b.ring) g.lineTo(p[0], p[1]); g.closePath(); g.fill(); g.stroke(); }
  g.fillStyle = '#5a3f2c'; for (const b of L.map.buildings) if (b.landmark) { g.beginPath(); g.moveTo(b.ring[0][0], b.ring[0][1]); for (const p of b.ring) g.lineTo(p[0], p[1]); g.closePath(); g.fill(); }
  return { canvas: c, x0, z0, w: x1 - x0, h: z1 - z0 };
}
