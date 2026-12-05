// Australian (Brisbane) street graphics, canvas-drawn: one regulatory page and lazily made street-name pages.
// Nothing here runs on Times Square: the TS street atlas is street/atlas.js and is untouched.
// All wording is generic and invented, there are no real logos or agency marks (the bus stop flag carries a
// plain bus pictogram, the post box a plain "POST" band).
//
// API (Phase 2 adapters):
//   const au = makeAtlasAU({ names: [roadName, ...] })      names optional; blades are also made on demand
//   au.tex, au.canvas, au.uv[name]           regulatory page (2048 x 2048), uv rect [u0, v0, u1, v1] per region:
//       sign_au_speed_40|50|60, sign_au_give_way, sign_au_stop, sign_au_2p, sign_au_1p, sign_au_2p_ticket,
//       sign_au_no_stopping, sign_au_loading, sign_au_bus_zone, sign_au_clearway,
//       au_stand, au_walk (white figures: the signal plan tints them red / green, see AU_PED_TINT),
//       lens, white (same as the TS atlas, so one lens material serves heads and ped figures on this page),
//       au_button (audio-tactile push button face), au_busstop (yellow flag), au_timetable, au_bin_litter,
//       au_bin_recycle, au_post (post box band), au_hydrant (hydrant marker plate)
//   au.signSize(kind) -> [w, h] metres (real AU plate sizes), au.signShape(kind) -> 'rect' | 'oct' | 'tri'
//   au.plate(kind, w?, h?) -> BufferGeometry facing +Z, centred, shaped (octagon, inverted triangle or rect), UVs into
//       the page: use it on a material with map = au.tex instead of T.plane where the plate is not a rectangle
//   au.quad(name, w, h, crop?) -> PlaneGeometry facing +Z with the region's UVs (as props/atlas.js quad)
//   au.name(roadName) -> { page, uv }        street-name blade (white on green, suffix abbreviated), page index into
//   au.pages[i] = { tex, canvas }            the name pages (2048 x 2048, 84 blades each, made only when needed)
//   au.abbrev(roadName) -> [main, suffix]    'Gregory Terrace' -> ['GREGORY', 'TCE']
//   makeSignMaterial(tex), makeLensMaterial(tex)   the same material recipes the TS street module uses for '@signs'
//       and '@signal_lights', for a page texture
//   AU_PED_TINT = { hand, walk }             vertex tints for au_stand / au_walk (pass to makeSignalPlan as tint)
import * as THREE from 'three';

const W = 2048, H = 2048;
const rect = (x, y, w, h) => [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H];
const FONT = "'Helvetica Neue', 'Arial Narrow', Arial, sans-serif";

// lit red standing man, lit green walking man (HDR multipliers, as HAND / WALK in signals.js)
export const AU_PED_TINT = { hand: [7.5, 0.55, 0.3], walk: [0.5, 7.2, 2.4] };

const SUFFIX = {
  street: 'ST', terrace: 'TCE', road: 'RD', avenue: 'AVE', lane: 'LANE', place: 'PL', parade: 'PDE', esplanade: 'ESP',
  boulevard: 'BVD', drive: 'DR', court: 'CT', crescent: 'CRES', highway: 'HWY', way: 'WAY', close: 'CL', square: 'SQ',
  bypass: 'BYPASS', mall: 'MALL', walk: 'WALK', grove: 'GR', circuit: 'CCT', row: 'ROW', link: 'LINK',
};
export function abbrev(name) {
  const m = String(name || '').trim().match(/^(.*\S)\s+(\S+)$/);
  if (m && SUFFIX[m[2].toLowerCase()]) return [m[1].toUpperCase(), SUFFIX[m[2].toLowerCase()]];
  return [String(name || '').toUpperCase(), ''];
}

// plate sizes in metres (AU standard sizes, urban)
const SIZE = {
  speed: [0.45, 0.5625], give_way: [0.75, 0.75], stop: [0.6, 0.6], park: [0.3, 0.45],
};
const KIND_SIZE = (k) => k.startsWith('sign_au_speed') ? SIZE.speed : k === 'sign_au_give_way' ? SIZE.give_way : k === 'sign_au_stop' ? SIZE.stop : SIZE.park;
const KIND_SHAPE = (k) => k === 'sign_au_give_way' ? 'tri' : k === 'sign_au_stop' ? 'oct' : 'rect';

const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
const fit = (g, text, maxW, size, weight = 700) => { let fs = size; g.font = `${weight} ${fs}px ${FONT}`; while (g.measureText(text).width > maxW && fs > 10) { fs -= 2; g.font = `${weight} ${fs}px ${FONT}`; } return fs; };
// light road grime over a region, so nothing reads as freshly printed
const grime = (g, x, y, w, h, k = 1) => {
  const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, `rgba(60,50,30,${0.1 * k})`); gr.addColorStop(0.35, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(40,34,24,${0.2 * k})`);
  g.fillStyle = gr; g.fillRect(x, y, w, h);
};
// unit polygons (u, v in 0..1 of the region, v up) for shaped plates
const OCT = Array.from({ length: 8 }, (_, i) => { const a = Math.PI / 8 + i * Math.PI / 4; return [0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a)]; });
const TRI = [[0.5, 0.5 - 0.433], [1, 0.5 + 0.433], [0, 0.5 + 0.433]];   // point down, equilateral in a square region

// a simple side-on bus pictogram centred at (cx, cy), width w
function busIcon(g, cx, cy, w, col) {
  const h = w * 0.62, x = cx - w / 2, y = cy - h / 2;
  g.fillStyle = col; rr(g, x, y, w, h * 0.82, w * 0.08); g.fill();
  g.fillStyle = 'rgba(255,255,255,0)';
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 4; i++) { rr(g, x + w * (0.07 + i * 0.205), y + h * 0.12, w * 0.17, h * 0.3, w * 0.02); g.fill(); }
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = col; for (const u of [0.22, 0.78]) { g.beginPath(); g.arc(x + w * u, y + h * 0.84, h * 0.13, 0, Math.PI * 2); g.fill(); }
}

export function makeSignMaterial(tex) {
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.1 });
}
export function makeLensMaterial(tex) {
  const m = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
  m.userData = { noShadow: true, noCast: true, renderOrder: 5 };
  return m;
}

export function makeAtlasAU(opts = {}) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const uv = {}, px = {};
  const put = (name, x, y, w, h) => { uv[name] = rect(x, y, w, h); px[name] = [x, y, w, h]; };

  // ---- speed limits: white plate, red ring, black numerals (row 0) --------------------------------------
  [40, 50, 60].forEach((v, i) => {
    const x = i * 256, y = 0, w = 256, h = 320;
    g.fillStyle = '#efeee8'; rr(g, x + 3, y + 3, w - 6, h - 6, 14); g.fill();
    g.strokeStyle = '#161616'; g.lineWidth = 5; rr(g, x + 10, y + 10, w - 20, h - 20, 10); g.stroke();
    g.strokeStyle = '#c8201a'; g.lineWidth = 26; g.beginPath(); g.arc(x + w / 2, y + h / 2, 100, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#121212'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 112px ${FONT}`; g.fillText(String(v), x + w / 2, y + h / 2 + 6);
    g.textBaseline = 'alphabetic'; grime(g, x, y, w, h);
    put('sign_au_speed_' + v, x, y, w, h);
  });
  // ---- GIVE WAY: inverted triangle, red border, white field --------------------------------------------
  {
    const x = 768, y = 0, s = 320, P = (u, v) => [x + u * s, y + (1 - v) * s];
    const tri = (inset) => { const cx = 0.5, cy = 0.5 + 0.433 / 3 - 0.0; g.beginPath(); TRI.forEach(([u, v], k) => { const q = P(cx + (u - cx) * inset, cy + (v - cy) * inset); k ? g.lineTo(...q) : g.moveTo(...q); }); g.closePath(); };
    g.fillStyle = '#f2f1ec'; tri(1); g.fill(); g.fillStyle = '#c8201a'; tri(0.985); g.fill(); g.fillStyle = '#f2f1ec'; tri(0.62); g.fill();
    g.fillStyle = '#121212'; g.textAlign = 'center'; g.font = `800 34px ${FONT}`; g.fillText('GIVE', x + s / 2, y + 112); g.fillText('WAY', x + s / 2, y + 150);
    grime(g, x, y, s, s * 0.9, 0.7);
    put('sign_au_give_way', x, y, s, s);
  }
  // ---- STOP: red octagon, white border and letters -----------------------------------------------------
  {
    const x = 1088, y = 0, s = 320, oct = (k) => { g.beginPath(); OCT.forEach(([u, v], i) => { const q = [x + (0.5 + (u - 0.5) * k) * s, y + (1 - (0.5 + (v - 0.5) * k)) * s]; i ? g.lineTo(...q) : g.moveTo(...q); }); g.closePath(); };
    g.fillStyle = '#f2f1ec'; oct(1); g.fill(); g.fillStyle = '#c21c18'; oct(0.92); g.fill();
    g.fillStyle = '#f4f3ee'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 104px ${FONT}`; g.fillText('STOP', x + s / 2, y + s / 2 + 4); g.textBaseline = 'alphabetic';
    grime(g, x, y, s, s, 0.6);
    put('sign_au_stop', x, y, s, s);
  }
  // ---- parking and zone plates, 192 x 288 (row 1) -------------------------------------------------------
  const plates = [
    { id: '2p', col: '#16683c', big: '2P', lines: ['8am – 6pm', 'MON – FRI', '8am – 12pm SAT'] },
    { id: '1p', col: '#16683c', big: '1P', lines: ['7am – 7pm', 'MON – SAT'] },
    { id: '2p_ticket', col: '#16683c', big: '2P', lines: ['TICKET', '7am – 6pm', 'MON – FRI'] },
    { id: 'no_stopping', col: '#c21c18', ring: true, lines: ['NO', 'STOPPING'] },
    { id: 'loading', col: '#c21c18', lines: ['LOADING', 'ZONE', '30 MIN', '7am – 6pm'] },
    { id: 'bus_zone', col: '#c21c18', lines: ['BUS', 'ZONE', 'ALL TIMES'] },
    { id: 'clearway', col: '#c21c18', lines: ['CLEARWAY', '7 – 9am', '4 – 7pm', 'MON – FRI'] },
  ];
  plates.forEach((p, i) => {
    const x = i * 196, y = 336, w = 192, h = 288;
    g.fillStyle = '#efeee8'; rr(g, x + 2, y + 2, w - 4, h - 4, 10); g.fill();
    g.strokeStyle = p.col; g.lineWidth = 5; rr(g, x + 9, y + 9, w - 18, h - 18, 7); g.stroke();
    g.fillStyle = p.col; g.textAlign = 'center';
    let ty = y + 40;
    if (p.big) { g.font = `800 92px ${FONT}`; g.fillText(p.big, x + w / 2, y + 112); ty = y + 150; }
    if (p.ring) {
      g.strokeStyle = p.col; g.lineWidth = 12; g.beginPath(); g.arc(x + w / 2, y + 84, 50, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(x + w / 2 - 35, y + 84 - 35); g.lineTo(x + w / 2 + 35, y + 84 + 35); g.stroke();
      ty = y + 172;
    }
    p.lines.forEach((ln, k) => { const big = !p.big && !p.ring && k < 2; fit(g, ln, w - 34, big ? 40 : 26); g.fillText(ln, x + w / 2, ty + (big ? 6 : 0)); ty += big ? 46 : 32; });
    // double-headed arrow along the bottom: the zone runs both ways from the post
    const ay = y + h - 34; g.lineWidth = 6; g.strokeStyle = p.col;
    g.beginPath(); g.moveTo(x + 44, ay); g.lineTo(x + w - 44, ay); g.stroke();
    for (const d of [-1, 1]) { const ax = x + w / 2 + d * (w / 2 - 30); g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax - d * 18, ay - 12); g.lineTo(ax - d * 18, ay + 12); g.closePath(); g.fill(); }
    grime(g, x, y, w, h);
    put('sign_au_' + p.id, x, y, w, h);
  });

  // ---- pedestrian figures, drawn white (tinted red / green by the signal plan), row 2 -------------------
  { // standing man
    const x = 0, y = 640, s = 256; g.save(); g.translate(x + s / 2, y + s / 2);
    g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.arc(0, -88, 20, 0, Math.PI * 2); g.fill();
    rr(g, -30, -62, 60, 82, 14); g.fill();                                             // torso
    g.lineWidth = 17; for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(sx * 30, -52); g.lineTo(sx * 38, 8); g.stroke(); }   // arms at the sides
    g.lineWidth = 22; for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(sx * 14, 14); g.lineTo(sx * 16, 104); g.stroke(); }  // legs together
    g.restore(); put('au_stand', x, y, s, s);
  }
  { // walking man
    const x = 256, y = 640, s = 256; g.save(); g.translate(x + s / 2, y + s / 2);
    g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.arc(10, -88, 20, 0, Math.PI * 2); g.fill();
    g.lineWidth = 28; g.beginPath(); g.moveTo(6, -56); g.lineTo(-4, 10); g.stroke();
    g.lineWidth = 16;
    g.beginPath(); g.moveTo(4, -48); g.lineTo(-30, -18); g.lineTo(-40, 14); g.stroke();
    g.beginPath(); g.moveTo(8, -46); g.lineTo(38, -16); g.lineTo(52, 8); g.stroke();
    g.lineWidth = 20;
    g.beginPath(); g.moveTo(-4, 10); g.lineTo(32, 54); g.lineTo(40, 104); g.stroke();
    g.beginPath(); g.moveTo(-4, 10); g.lineTo(-26, 58); g.lineTo(-58, 96); g.stroke();
    g.restore(); put('au_walk', x, y, s, s);
  }
  { // LED lens, as the TS atlas
    const x = 512, y = 640, s = 256, cx = x + s / 2, cy = y + s / 2;
    const rg = g.createRadialGradient(cx, cy, 0, cx, cy, s / 2); rg.addColorStop(0, '#9a9a9a'); rg.addColorStop(0.8, '#6a6a6a'); rg.addColorStop(1, '#1a1a1a');
    g.fillStyle = rg; g.beginPath(); g.arc(cx, cy, s / 2 - 2, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff';
    for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) {
      const qx = cx + (i + (j & 1) * 0.5) * 13, qy = cy + j * 11.3; if (Math.hypot(qx - cx, qy - cy) > s / 2 - 10) continue;
      g.beginPath(); g.arc(qx, qy, 4.2, 0, Math.PI * 2); g.fill();
    }
    put('lens', x, y, s, s);
  }
  { const x = 768, y = 640, s = 128; g.fillStyle = '#fff'; g.fillRect(x, y, s, s); put('white', x + 8, y + 8, s - 16, s - 16); }
  { // audio-tactile push button face: dark housing, round button, raised arrow
    const x = 896, y = 640, w = 160, h = 256;
    g.fillStyle = '#3a3c3e'; rr(g, x + 2, y + 2, w - 4, h - 4, 18); g.fill();
    g.fillStyle = '#e8c31e'; g.beginPath(); g.arc(x + w / 2, y + 150, 46, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f2f2ee'; g.beginPath(); g.moveTo(x + w / 2 - 26, y + 150 - 9); g.lineTo(x + w / 2 + 10, y + 150 - 9); g.lineTo(x + w / 2 + 10, y + 150 - 22); g.lineTo(x + w / 2 + 32, y + 150); g.lineTo(x + w / 2 + 10, y + 150 + 22); g.lineTo(x + w / 2 + 10, y + 150 + 9); g.lineTo(x + w / 2 - 26, y + 150 + 9); g.closePath(); g.fill();
    g.fillStyle = '#d8d8d2'; g.textAlign = 'center'; g.font = `700 24px ${FONT}`; g.fillText('PRESS', x + w / 2, y + 48); g.fillText('BUTTON', x + w / 2, y + 76);
    g.beginPath(); g.arc(x + w / 2, y + 226, 8, 0, Math.PI * 2); g.fill();              // speaker grille
    put('au_button', x, y, w, h);
  }

  // ---- furniture graphics (row 3) --------------------------------------------------------------------------
  { // bus stop flag: yellow, bus pictogram, generic wording
    const x = 0, y = 912, w = 256, h = 384;
    g.fillStyle = '#f2c417'; rr(g, x + 2, y + 2, w - 4, h - 4, 12); g.fill();
    g.fillStyle = '#141414'; rr(g, x + 14, y + 14, w - 28, 160, 10); g.fill();
    busIcon(g, x + w / 2, y + 94, 170, '#f2c417');
    g.fillStyle = '#141414'; g.textAlign = 'center'; g.font = `800 56px ${FONT}`; g.fillText('BUS', x + w / 2, y + 236); g.fillText('STOP', x + w / 2, y + 292);
    g.font = `700 26px ${FONT}`; g.fillText('STOP 0', x + w / 2, y + 344);
    grime(g, x, y, w, h, 0.8); put('au_busstop', x, y, w, h);
  }
  { // timetable case insert
    const x = 260, y = 912, w = 192, h = 384;
    g.fillStyle = '#eceae2'; g.fillRect(x, y, w, h); g.fillStyle = '#f2c417'; g.fillRect(x, y, w, 40);
    g.fillStyle = '#141414'; g.textAlign = 'left'; g.font = `700 20px ${FONT}`; g.fillText('TIMETABLE', x + 12, y + 28);
    for (let k = 0; k < 15; k++) { g.fillStyle = k % 3 ? '#555' : '#222'; g.fillRect(x + 14, y + 60 + k * 20, 40 + ((k * 37) % 60), 6); g.fillRect(x + 110, y + 60 + k * 20, 60, 6); }
    put('au_timetable', x, y, w, h);
  }
  for (const [id, col, word, i] of [['au_bin_litter', '#2f6b3a', 'LITTER', 0], ['au_bin_recycle', '#d2a21a', 'RECYCLE', 1]]) {
    const x = 456 + i * 196, y = 912, w = 192, h = 256;
    g.fillStyle = '#2c2f30'; g.fillRect(x, y, w, h);
    g.fillStyle = col; rr(g, x + 14, y + 14, w - 28, 150, 10); g.fill();
    g.fillStyle = '#f2f2ee'; g.textAlign = 'center'; fit(g, word, w - 44, 40, 800); g.fillText(word, x + w / 2, y + 74);
    if (i === 0) { g.beginPath(); g.arc(x + w / 2, y + 120, 18, 0, Math.PI * 2); g.fill(); g.fillRect(x + w / 2 - 4, y + 120, 8, 34); }   // a figure dropping litter, very plain
    else { g.lineWidth = 8; g.strokeStyle = '#f2f2ee'; for (let k = 0; k < 3; k++) { const a = k * 2.094; g.beginPath(); g.arc(x + w / 2, y + 126, 26, a, a + 1.6); g.stroke(); } }
    g.font = `600 18px ${FONT}`; g.fillStyle = '#c9cbc6'; g.fillText('CITY COUNCIL', x + w / 2, y + 206);
    grime(g, x, y, w, h); put(id, x, y, w, h);
  }
  { // post box band: red, white band, generic POST lettering
    const x = 852, y = 912, w = 256, h = 128;
    g.fillStyle = '#c4161c'; g.fillRect(x, y, w, h); g.fillStyle = '#f2f1ec'; g.fillRect(x, y + 34, w, 60);
    g.fillStyle = '#c4161c'; g.textAlign = 'center'; g.font = `800 46px ${FONT}`; g.fillText('POST', x + w / 2, y + 81);
    put('au_post', x, y, w, h);
  }
  { // hydrant marker plate: white, blue H
    const x = 1112, y = 912, w = 128, h = 192;
    g.fillStyle = '#f0efea'; rr(g, x + 2, y + 2, w - 4, h - 4, 8); g.fill(); g.strokeStyle = '#1a3f9a'; g.lineWidth = 6; rr(g, x + 9, y + 9, w - 18, h - 18, 6); g.stroke();
    g.fillStyle = '#1a3f9a'; g.textAlign = 'center'; g.font = `800 92px ${FONT}`; g.fillText('H', x + w / 2, y + 108);
    g.font = `700 30px ${FONT}`; g.fillText('4.2', x + w / 2, y + 160);
    put('au_hydrant', x, y, w, h);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16; tex.generateMipmaps = true;

  // ---- street-name pages, made on demand -----------------------------------------------------------------
  const BW = 512, BH = 96, COLS = 4, ROWS = Math.floor(H / BH), PER = COLS * ROWS;   // 84 blades a page
  const pages = [], byName = new Map();
  function blade(name) {
    const key = String(name || '').trim(); let r = byName.get(key); if (r) return r;
    const n = byName.size, pi = Math.floor(n / PER), k = n % PER;
    if (!pages[pi]) {
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cg = cv.getContext('2d'); cg.fillStyle = '#000'; cg.fillRect(0, 0, W, H);
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
      pages[pi] = { tex: t, canvas: cv, g: cg };
    }
    const P = pages[pi], b = P.g, x = (k % COLS) * BW, y = Math.floor(k / COLS) * BH, w = BW, h = BH - 4;
    b.fillStyle = '#0b5a3a'; rr(b, x + 2, y + 2, w - 4, h - 4, 10); b.fill();
    b.strokeStyle = '#eef2ee'; b.lineWidth = 4; rr(b, x + 8, y + 8, w - 16, h - 16, 7); b.stroke();
    const [main, suf] = abbrev(key);
    b.fillStyle = '#f3f6f2'; b.textAlign = 'left'; b.textBaseline = 'alphabetic';
    b.font = `600 30px ${FONT}`; const sw = suf ? b.measureText(suf).width : 0;
    const fs = fit(b, main, w - 48 - (suf ? sw + 12 : 0), 58, 600); const mw = b.measureText(main).width;
    const x0 = x + (w - (mw + (suf ? 12 + sw : 0))) / 2;
    b.fillText(main, x0, y + h / 2 + fs * 0.36);
    if (suf) { b.font = `600 30px ${FONT}`; b.fillText(suf, x0 + mw + 12, y + h / 2 + fs * 0.36); }
    grime(b, x, y, w, h, 0.8);
    P.tex.needsUpdate = true;
    r = { page: pi, uv: rect(x, y, w, h) }; byName.set(key, r);
    return r;
  }
  for (const n of opts.names || []) blade(n);

  // shaped plate geometry, cached per (kind, size)
  const plateCache = new Map();
  function plate(kind, w, h) {
    const [dw, dh] = KIND_SIZE(kind); w ??= dw; h ??= dh;
    const key = kind + ':' + w + ':' + h; let geo = plateCache.get(key); if (geo) return geo;
    const u = uv[kind], shape = KIND_SHAPE(kind);
    if (shape === 'rect') {
      geo = new THREE.PlaneGeometry(w, h); const a = geo.attributes.uv;
      for (let i = 0; i < a.count; i++) a.setXY(i, u[0] + a.getX(i) * (u[2] - u[0]), u[1] + a.getY(i) * (u[3] - u[1]));
    } else {
      const poly = shape === 'oct' ? OCT : TRI, pos = [], nor = [], tuv = [], idx = [];
      for (const [pu, pv] of poly) { pos.push((pu - 0.5) * w, (pv - 0.5) * h, 0); nor.push(0, 0, 1); tuv.push(u[0] + pu * (u[2] - u[0]), u[1] + pv * (u[3] - u[1])); }
      for (let i = 1; i < poly.length - 1; i++) idx.push(0, i, i + 1);
      geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(tuv, 2)); geo.setIndex(idx);
      // (triangle: the region's centroid is not the plate's centre; centre the shape on its bounding box)
      geo.computeBoundingBox(); const bb = geo.boundingBox; geo.translate(-(bb.min.x + bb.max.x) / 2, -(bb.min.y + bb.max.y) / 2, 0);
    }
    plateCache.set(key, geo); return geo;
  }
  function quad(name, w, h, crop) {
    const r = uv[name]; let [u0, v0, u1, v1] = r;
    if (crop) { const du = u1 - u0, dv = v1 - v0; u1 = u0 + du * crop[2]; u0 = u0 + du * crop[0]; v1 = v0 + dv * crop[3]; v0 = v0 + dv * crop[1]; }
    const geo = new THREE.PlaneGeometry(w, h), a = geo.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setXY(i, u0 + a.getX(i) * (u1 - u0), v0 + a.getY(i) * (v1 - v0));
    return geo;
  }

  return {
    tex, canvas: c, uv, px, pages, abbrev, quad, plate, name: blade,
    signSize: KIND_SIZE, signShape: KIND_SHAPE,
  };
}
