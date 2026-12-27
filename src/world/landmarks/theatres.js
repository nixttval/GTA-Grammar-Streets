// 42nd Street theatre fronts between 7th and 8th Aves (custom lots 'new_amsterdam', 'new_victory', 'eltinge').
// Generic, invented signage only ("THEATRE", "NOW PLAYING", "BOX OFFICE"). Built from the facts in the public
// record of those buildings (Wikipedia): a tall Art Nouveau limestone front with a segmental arch, marquee and
// dormered red roof (south side); a low brick-and-brownstone front with a double stoop (north side); a cream
// terracotta arch front under a glass multiplex block (south side). Positions along the street are estimates.
// Facade-local coordinates: u runs left to right as seen from the street, y up, d out of the wall.
import * as THREE from 'three';

const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif', HEAVY = '"Arial Black", Impact, sans-serif', SERIF = 'Didot, "Bodoni 72", Georgia, serif';

export function addTheatres(G, h) {
  const { level, put, box, fitText, light, custom, rng, group } = h;
  // their own small sign atlas (the shared one in index.js is full) and lit-sign mesh
  const AT = 2048, cv = document.createElement('canvas'); cv.width = cv.height = AT; const cx2 = cv.getContext('2d'); cx2.fillStyle = '#000'; cx2.fillRect(0, 0, AT, AT);
  let ax = 2, ay = 2, arow = 0; const sPos = [], sUv = [], sCol = [], sIdx = [];
  const region = (w, hh, draw) => { if (ax + w + 2 > AT) { ax = 2; ay += arow + 2; arow = 0; } const R = { x: ax, y: ay, w, h: hh }; ax += w + 2; arow = Math.max(arow, hh); cx2.save(); cx2.beginPath(); cx2.rect(R.x, R.y, w, hh); cx2.clip(); cx2.translate(R.x, R.y); draw(cx2, w, hh); cx2.restore(); return R; };
  const sign = (R, p0, p1, p2, p3, gain = 1) => {
    const k = sPos.length / 3, u0 = R.x / AT, u1 = (R.x + R.w) / AT, v0 = 1 - (R.y + R.h) / AT, v1 = 1 - R.y / AT;
    sPos.push(...p0, ...p1, ...p2, ...p3); sUv.push(u0, v0, u1, v0, u1, v1, u0, v1); for (let i = 0; i < 4; i++) sCol.push(gain, gain, gain); sIdx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  const lots = level.lots.filter((l) => l.custom === 'new_amsterdam' || l.custom === 'new_victory' || l.custom === 'eltinge' || l.custom === 'todd_haimes' || l.custom === 'tst_theatre' || l.custom === 'lyric_e' || l.custom === 'lyric_w' || l.custom === 'candler' || l.custom === 'shubert' || l.custom === 'st_james' || l.custom === 'hayes' || l.custom === 'music_box' || l.custom === 'golden_jacobs' || l.custom === 'booth' || l.custom === 'lambs' || l.custom === 'hudson' || l.custom === 'belasco' || l.custom === 'lyceum' || l.custom === 'schoenfeld' || l.custom === 'lunt' || l.custom === 'broadhurst' || l.custom === 'majestic' || l.custom === 'imperial' || l.custom === 'dining_front' || l.custom === 'krapp_spanish' || l.custom === 'gothic_church' || l.custom === 'gerard' || l.custom === 'concert_hall' || l.custom === 'deco_hotel' || l.custom === 'drama_1928' || l.custom === 'paramount' || l.custom === 'school_1894' || l.custom === 'loft_1928' || l.custom === 'walkups_w45');
  if (!lots.length) return;
  const std = (n, color, rough = 0.85, extra = {}) => custom.set('@th_' + n, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra }));
  const lit = (n, emissive, k, color) => custom.set('@th_' + n, new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: k, roughness: 0.4, metalness: 0 }));
  std('lime', 0xb4b2a8); std('rust', 0x9c9a90); std('groove', 0x6a685f); std('bronze', 0x6a5232, 0.45, { metalness: 0.6 });
  std('brick', 0x84574a); std('terra', 0xc9a27a); std('tile', 0x8a3a2e, 0.8); std('win', 0x1c242a, 0.25, { metalness: 0.3 });
  std('vbrick', 0x86493a); std('brown', 0x7a5a48); std('dark', 0x16120f, 0.9); std('iron', 0x232325, 0.6, { metalness: 0.5 });
  std('cream', 0xd9ceb0); std('terra2', 0xe3d6b8); std('mansard', 0x5a5a58, 0.7); std('mull', 0x3c444a, 0.5, { metalness: 0.5 }); std('slab', 0x8d9296);
  std('stucco', 0x8a7f68, 0.95); std('hbrick', 0x7a3d30, 0.95); std('dkbrick', 0x5a2e25, 0.95); std('shutter', 0x2f4638, 0.8); std('mblime', 0x857f70, 0.9);
  std('granite', 0x4c4f54, 0.6); std('leaf', 0x2a2420, 0.7, { metalness: 0.3 }); std('slate', 0x3b4046, 0.7); std('gold', 0x8a6a38, 0.9); std('goldline', 0x6c5226, 0.9); std('rtc', 0x7a5a48, 0.9);
  lit('archglass', 0xffb860, 0.55, 0x30220f); lit('winlit', 0xffd9a0, 0.9, 0x3a3020); lit('lobby', 0xffc880, 1.1, 0x40301a); lit('glassb', 0x7aa0b8, 0.3, 0x3c4e5a);
  const q = rng.fork('theatres');

  // one facade: u,y,d (see above) -> world, for a wall on z = zf facing dir (-1: toward -z, a south-side lot; +1: a north-side lot)
  const mk = (zf, dir, xl, xr) => {
    const ox = dir < 0 ? xr : xl, rx = dir < 0 ? -1 : 1;
    return {
      P: (u, y, d) => [ox + u * rx, y, zf + dir * d],
      b: (key, u0, u1, y0, y1, d0, d1) => box(key, ox + u0 * rx, ox + u1 * rx, y0, y1, zf + dir * d0, zf + dir * d1),
    };
  };
  // a flat quad with an outward-facing winding (for roofs); pts in world space, hint = a point inside the volume
  const quad = (key, pts, inside) => {
    const [a, b2, c, d] = pts, n = new THREE.Vector3().subVectors(new THREE.Vector3(...b2), new THREE.Vector3(...a)).cross(new THREE.Vector3().subVectors(new THREE.Vector3(...c), new THREE.Vector3(...a))).normalize();
    const cen = new THREE.Vector3(...a).add(new THREE.Vector3(...c)).multiplyScalar(0.5);
    const ok = n.dot(cen.sub(new THREE.Vector3(...inside))) > 0, P = ok ? [a, b2, c, d] : [d, c, b2, a];
    const nn = ok ? n : n.clone().negate(), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([...Array(4)].flatMap(() => [nn.x, nn.y, nn.z]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(8).fill(0), 2)); g.setIndex([0, 1, 2, 0, 2, 3]); put(key, g);
  };
  const tri = (key, a, b2, c, inside) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b2), C = new THREE.Vector3(...c);
    let n = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A)).normalize(), P = [a, b2, c];
    if (n.dot(A.clone().add(B).add(C).multiplyScalar(1 / 3).sub(new THREE.Vector3(...inside))) < 0) { n = n.negate(); P = [a, c, b2]; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(6).fill(0), 2)); g.setIndex([0, 1, 2]); put(key, g);
  };
  // text panel -> a lit sign on the facade at depth d
  const panel = (F, text, u0, u1, y0, y1, d, bg = '#fff6dc', fg = '#16100a', face = HEAVY, gain = 2.4) => {
    const R = region(Math.max(64, Math.round((u1 - u0) * 60)), Math.max(24, Math.round((y1 - y0) * 60)), (c, w, hh) => { c.fillStyle = bg; c.fillRect(0, 0, w, hh); c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; fitText(c, text, '900', face, w * 0.9, hh * 0.7); c.fillText(text, w / 2, hh * 0.54); });
    sign(R, F.P(u0, y0, d), F.P(u1, y0, d), F.P(u1, y1, d), F.P(u0, y1, d), gain);
  };
  // a window: glass slab (lit sometimes) with an arched top made of narrowing slices
  const win = (F, uc, w, y0, y1, d, arched, frameKey, lm, kn = '@th_win', kl = '@th_winlit') => {
    const key = q() < lm ? kl : kn;
    F.b(key, uc - w / 2, uc + w / 2, y0, y1, d, d + 0.06);
    if (arched) for (let k = 0; k < 3; k++) { const hw = w / 2 * Math.cos((k + 0.5) / 3 * Math.PI / 2 * 0.9); F.b(key, uc - hw, uc + hw, y1 + k * 0.28, y1 + (k + 1) * 0.28, d, d + 0.06); }
    if (frameKey) {
      F.b(frameKey, uc - w / 2 - 0.25, uc - w / 2, y0 - 0.1, y1 + (arched ? 0.9 : 0.15), d - 0.02, d + 0.22); F.b(frameKey, uc + w / 2, uc + w / 2 + 0.25, y0 - 0.1, y1 + (arched ? 0.9 : 0.15), d - 0.02, d + 0.22);
      F.b(frameKey, uc - w / 2 - 0.3, uc + w / 2 + 0.3, y0 - 0.22, y0, d - 0.02, d + 0.35);          // sill
      if (!arched) F.b(frameKey, uc - w / 2 - 0.3, uc + w / 2 + 0.3, y1, y1 + 0.2, d - 0.02, d + 0.3);
    }
  };
  const solid = (l, y1, tag = 'building') => G.collision.addBox({ minX: l.minX, maxX: l.maxX, minZ: l.minZ, maxZ: l.maxZ, y0: 0, y1, tag, ref: l });
  const rows = (F, ub, u1, y0, ys, nU, d, key) => { for (let r = 0; r < ys; r++) for (let k = 0; k < nU; k++) { const u = ub + (u1 - ub) * (k + 0.5) / nU; F.b(q() < 0.3 ? '@th_winlit' : key, u - 0.7, u + 0.7, y0 + r * 4.5, y0 + r * 4.5 + 2.2, d, d + 0.06); } };

  // =========== New Amsterdam-style Art Nouveau front (214 W 42nd, south side): limestone, triple-height arch, marquee, dormers ===========
  for (const l of lots.filter((o) => o.custom === 'new_amsterdam')) {
    const W = l.maxX - l.minX, depth = l.maxZ - l.minZ, F = mk(l.minZ, -1, l.minX, l.maxX), c = W / 2, H = 40;
    F.b('@th_lime', 0, W, 0, H, 0, -0.35);                                 // the front plate
    F.b('@th_brick', 0, W, 0, H, -0.35, -20); F.b('@th_brick', 0, W, 0, 31, -20, -depth);   // office block, then the auditorium behind
    F.b('@th_lime', -0.1, W + 0.1, 12.9, 13.1, 0, 0.5);                    // string course over the arch zone
    // rusticated piers: 7.5 m each side of an 8 m segmental arch
    for (const [a, z] of [[0, c - 4], [c + 4, W]]) {
      F.b('@th_rust', a, z, 0, 13, 0, 0.5);
      for (let y = 0.9; y < 13; y += 0.9) F.b('@th_groove', a, z, y, y + 0.07, 0.5, 0.53);
    }
    // arch: dark bronze-framed glazing, a stone surround and a lit lobby behind it
    F.b('@th_archglass', c - 4, c + 4, 0, 9, 0.35, 0.5); F.b('@th_lobby', c - 3.8, c + 3.8, 0.2, 4.0, 0.5, 0.55);
    const S = 7; for (let k = 0; k < S; k++) { const t0 = k / S, t1 = (k + 1) / S, hw = 4 * Math.sqrt(1 - ((t0 + t1) / 2) ** 2); F.b('@th_archglass', c - hw, c + hw, 9 + t0 * 4.5, 9 + t1 * 4.5, 0.35, 0.5);
      F.b('@th_rust', c - hw - 0.9, c - hw + 0.05, 9 + t0 * 4.5, 9 + t1 * 4.5, 0, 0.7); F.b('@th_rust', c + hw - 0.05, c + hw + 0.9, 9 + t0 * 4.5, 9 + t1 * 4.5, 0, 0.7); }
    F.b('@th_rust', c - 1.5, c + 1.5, 13.5, 14.6, 0, 0.7);                 // keystone
    for (let u = c - 3.5; u <= c + 3.6; u += 1.0) F.b('@th_bronze', u - 0.05, u + 0.05, 4.2, 13.2 - Math.abs(u - c) ** 2 * 0.07, 0.5, 0.62);
    for (let y = 6.5; y < 13; y += 1.6) F.b('@th_bronze', c - 4, c + 4, y, y + 0.1, 0.5, 0.62);
    // marquee over the entrance, with its generic lit text, and the clock-style sign above the arch
    F.b('metal_dark', c - 4, c + 4, 4.2, 5.4, 0, 2.8); F.b('@bulbs', c - 3.8, c + 3.8, 4.15, 4.2, 0.2, 2.6);
    panel(F, 'NOW PLAYING', c - 3.85, c + 3.85, 4.28, 5.32, 2.82);
    const side = region(220, 62, (cc, cw, ch) => { cc.fillStyle = '#fff6dc'; cc.fillRect(0, 0, cw, ch); cc.fillStyle = '#b01018'; cc.textAlign = 'center'; cc.textBaseline = 'middle'; fitText(cc, 'BOX OFFICE', '900', HEAVY, cw * 0.86, ch * 0.66); cc.fillText('BOX OFFICE', cw / 2, ch * 0.54); });
    sign(side, F.P(c - 4.02, 4.28, 2.7), F.P(c - 4.02, 4.28, 0.1), F.P(c - 4.02, 5.32, 0.1), F.P(c - 4.02, 5.32, 2.7), 2.4); sign(side, F.P(c + 4.02, 4.28, 0.1), F.P(c + 4.02, 4.28, 2.7), F.P(c + 4.02, 5.32, 2.7), F.P(c + 4.02, 5.32, 0.1), 2.4);
    F.b('metal_dark', c - 0.9, c + 0.9, 15.0, 17.6, 0, 0.35);
    panel(F, 'THEATRE', c - 0.8, c + 0.8, 15.1, 17.5, 0.37, '#0c0608', '#ffe0a0', SERIF, 2.0);
    // the vertical blade, generic name
    { const bw = 1.2, bu = W - 3.8, by0 = 6.2, bh = 9, bc = F.P(bu + 0.0, 0, 0.3 + bw / 2);
      F.b('metal_dark', bu - 0.12, bu + 0.12, by0, by0 + bh, 0.3, 0.3 + bw);
      const R = region(80, 480, (cc, cw, ch) => { cc.fillStyle = '#0c0608'; cc.fillRect(0, 0, cw, ch); cc.strokeStyle = '#ffd9a0'; cc.lineWidth = 4; cc.strokeRect(4, 4, cw - 8, ch - 8); cc.fillStyle = '#ffd9a0'; cc.textAlign = 'center'; cc.textBaseline = 'middle'; cc.font = `700 ${Math.min(cw * 0.7, (ch - 40) / 7 * 0.95)}px ${SERIF}`; [...'THEATRE'].forEach((chr, k) => cc.fillText(chr, cw / 2, 28 + (k + 0.5) * (ch - 50) / 7)); });
      sign(R, F.P(bu + 0.13, by0, 0.3 + bw), F.P(bu + 0.13, by0, 0.3), F.P(bu + 0.13, by0 + bh, 0.3), F.P(bu + 0.13, by0 + bh, 0.3 + bw), 2.6);
      sign(R, F.P(bu - 0.13, by0, 0.3), F.P(bu - 0.13, by0, 0.3 + bw), F.P(bu - 0.13, by0 + bh, 0.3 + bw), F.P(bu - 0.13, by0 + bh, 0.3), 2.6); void bc; }
    // office storeys: 3 bays; floors 4-6 plain, 7 taller with terracotta arched panels, 8 plain, 9 pilastered frieze
    const bays = [W / 6, W / 2, W * 5 / 6];
    const band = (y) => F.b('@th_rust', -0.1, W + 0.1, y, y + 0.35, 0, 0.45);
    band(13.1); band(26.2); band(36.1);
    for (const y0 of [13.6, 18.1, 22.6, 32.4]) for (const u of bays) { win(F, u - 0.9, 1.25, y0 + 0.6, y0 + 3.1, 0, false, '@th_rust', 0.3); win(F, u + 0.9, 1.25, y0 + 0.6, y0 + 3.1, 0, false, '@th_rust', 0.3); }
    for (const u of bays) { win(F, u, 2.4, 27.2, 30.6, 0, true, '@th_rust', 0.4); F.b('@th_terra', u - 1.4, u + 1.4, 31.8, 32.0, 0, 0.12); }
    for (const u of [0.5, W / 3, 2 * W / 3, W - 0.5]) F.b('@th_rust', u - 0.3, u + 0.3, 26.5, 36.1, 0, 0.4);
    F.b('@th_terra', 0.8, W - 0.8, 38.9, 39.9, 0, 0.3);                    // frieze
    for (let k = 0; k < 9; k++) F.b('@th_rust', 0.9 + k * (W - 1.8) / 8 - 0.28, 0.9 + k * (W - 1.8) / 8 + 0.28, 36.4, 38.9, 0, 0.45);
    for (let k = 0; k < 4; k++) { const u = 2.7 + k * (W - 5.4) / 3; F.b('@th_win', u - 0.6, u + 0.6, 36.9, 38.5, 0.3, 0.36); }
    F.b('@th_lime', -0.1, W + 0.1, 39.9, 40.2, 0, 0.35);
    // steep red-tile hip roof: ridge along the street at y 46, with the central dormer (pediment) and two small ones
    { const y0 = 40.2, y1 = 46, d0 = 0.4, d1 = -19.6, r0 = 3.2, r1 = W - 3.2, dm = -10, ins = F.P(c, 38, -8);
      const A = F.P(-0.4, y0, d0), B2 = F.P(W + 0.4, y0, d0), C2 = F.P(W + 0.4, y0, d1), D2 = F.P(-0.4, y0, d1), R0 = F.P(r0, y1, dm), R1 = F.P(r1, y1, dm);
      quad('@th_tile', [A, B2, R1, R0], ins); quad('@th_tile', [D2, C2, R1, R0], ins); tri('@th_tile', A, D2, R0, ins); tri('@th_tile', B2, C2, R1, ins);
      for (const [u, w, hgt] of [[c, 3.4, 4.0], [3.6, 1.6, 2.8], [W - 3.6, 1.6, 2.8]]) {
        F.b('@th_lime', u - w / 2, u + w / 2, y0 - 0.2, y0 + hgt, -0.4, -2.6); F.b('@th_win', u - w / 2 + 0.4, u + w / 2 - 0.4, y0 + 0.5, y0 + hgt - 0.6, -0.42, -0.36);
        for (let k = 0; k < 3; k++) F.b('@th_lime', u - (w / 2 + 0.2) * (1 - k * 0.3), u + (w / 2 + 0.2) * (1 - k * 0.3), y0 + hgt + k * 0.4, y0 + hgt + (k + 1) * 0.4, -0.4, -2.6);
      } }
    // plain brick back, on 41st
    const B = mk(l.maxZ, 1, l.minX, l.maxX); rows(B, 1.2, W - 1.2, 4.5, 6, 5, 0, '@th_win'); B.b('@th_lime', -0.1, W + 0.1, 31, 31.4, 0, 0.3);
    solid(l, H); light({ type: 'point', pos: F.P(c, 3.6, 2.2), color: 0xffdca8, intensity: 260, distance: 12 });
  }

  // =========== New Victory-style front (209 W 42nd, north side): brick + brownstone, double stoop, arcaded top ===========
  for (const l of lots.filter((o) => o.custom === 'new_victory')) {
    const W = l.maxX - l.minX, depth = l.maxZ - l.minZ, F = mk(l.maxZ, 1, l.minX, l.maxX), c = W / 2, H = 21;
    F.b('@th_vbrick', 0, W, 0, H, 0, -depth); F.b('@th_brown', -0.1, W + 0.1, 0, 4.2, 0, 0.3);
    for (let y = 0.7; y < 4.2; y += 0.7) F.b('@th_groove', -0.1, W + 0.1, y, y + 0.06, 0.3, 0.33);
    F.b('@th_brown', -0.1, W + 0.1, 4.2, 4.6, 0, 0.5);                     // belt course under the 2nd storey
    for (const u of [W * 0.16, W * 0.5, W * 0.84]) { win(F, u, 1.9, 5.3, 8.2, 0, true, '@th_brown', 0.35); win(F, u, 1.9, 10.4, 13.3, 0, true, '@th_brown', 0.35); }
    F.b('@th_brown', -0.1, W + 0.1, 8.9, 9.2, 0, 0.4); F.b('@th_brown', -0.1, W + 0.1, 15.1, 15.5, 0, 0.45);
    for (const u of [W * 0.16, W * 0.5, W * 0.84]) win(F, u, 1.5, 16.0, 17.2, 0, false, '@th_brown', 0.35);
    F.b('@th_brown', -0.2, W + 0.2, 17.6, 18.0, 0, 1.0); F.b('@th_brown', -0.1, W + 0.1, 17.3, 17.6, 0, 0.7);   // cornice
    // arcaded top (five small arches above the cornice) with the generic name on its frieze
    F.b('@th_dark', 0.3, W - 0.3, 18.2, 20.2, 0, 0.06);
    for (let k = 0; k <= 5; k++) F.b('@th_brown', 0.3 + k * (W - 0.9) / 5, 0.9 + k * (W - 0.9) / 5, 18.0, 20.2, 0, 0.6);
    for (let k = 0; k < 5; k++) { const u = 0.6 + (k + 0.5) * (W - 0.9) / 5 + 0.15; F.b('@th_brown', u - 1.5, u + 1.5, 19.8, 20.2, 0, 0.5); }
    F.b('@th_brown', -0.1, W + 0.1, 20.2, 21, 0, 0.7);
    panel(F, 'THEATRE', 5, W - 5, 20.3, 20.95, 0.72, '#1a110c', '#ffe0a0', SERIF, 1.9);
    // the double stoop: two flights rising toward a landing at the 2nd storey, brownstone, projecting 2.2 m
    const steps = 13, run = 0.42, rise = 3.9 / steps, lw = 1.7, lu0 = c - 4.0, lu1 = c + 4.0;
    F.b('@th_brown', lu0, lu1, 0, 3.9, 0, 2.2);
    F.b('@th_brown', lu0 - 0.15, lu1 + 0.15, 3.7, 3.95, 0, 2.35);
    for (let i = 0; i < steps; i++) {
      F.b('@th_brown', lu0 - (i + 1) * run, lu0 - i * run, 0, (steps - i) * rise, 0, lw); F.b('@th_brown', lu1 + i * run, lu1 + (i + 1) * run, 0, (steps - i) * rise, 0, lw);
      const ht = (steps - i) * rise;
      F.b('@th_groove', lu0 - (i + 1) * run, lu0 - i * run, ht - 0.07, ht, lw, lw + 0.03); F.b('@th_groove', lu1 + i * run, lu1 + (i + 1) * run, ht - 0.07, ht, lw, lw + 0.03);   // each tread's edge
      F.b('@th_iron', lu0 - (i + 0.5) * run - 0.02, lu0 - (i + 0.5) * run + 0.02, ht, ht + 0.95, lw - 0.1, lw - 0.06); F.b('@th_iron', lu1 + (i + 0.5) * run - 0.02, lu1 + (i + 0.5) * run + 0.02, ht, ht + 0.95, lw - 0.1, lw - 0.06);
      F.b('@th_iron', lu0 - (i + 1) * run, lu0 - i * run, ht + 0.93, ht + 0.97, lw - 0.1, lw - 0.06); F.b('@th_iron', lu1 + i * run, lu1 + (i + 1) * run, ht + 0.93, ht + 0.97, lw - 0.1, lw - 0.06);
    }
    for (const u of [c - 2.4, c, c + 2.4]) F.b('@th_dark', u - 0.7, u + 0.7, 0.2, 2.4, 2.2, 2.25);   // basement arches under the landing
    F.b('@th_iron', lu0 - 0.1, lu1 + 0.1, 3.95, 4.9, 2.28, 2.34);          // landing rail
    for (let u = lu0; u <= lu1 + 0.01; u += 0.7) F.b('@th_iron', u - 0.025, u + 0.025, 3.95, 4.9, 2.2, 2.3);
    // doors on the landing
    for (const u of [c - 2.4, c, c + 2.4]) { F.b('@th_dark', u - 0.85, u + 0.85, 3.95, 7.2, 0.0, 0.08); F.b('@th_winlit', u - 0.65, u + 0.65, 4.4, 6.9, 0.08, 0.12); }
    // lamp posts at the foot of the stoop
    for (const u of [lu0 - steps * run - 0.5, lu1 + steps * run + 0.5, lu0 - 1.2, lu1 + 1.2]) {
      const p = F.P(u, 0, 2.6); put('@th_iron', new THREE.CylinderGeometry(0.05, 0.07, 3.1, 8).translate(p[0], 1.55, p[2])); put('@globe_w', new THREE.SphereGeometry(0.22, 12, 9).translate(p[0], 3.25, p[2]));
      G.collision.addCircle({ x: p[0], z: p[2], r: 0.1, y0: 0, y1: 3.3, tag: 'pole' });
    }
    solid({ minX: l.minX, maxX: l.maxX, minZ: l.minZ, maxZ: l.maxZ }, H);
    { const x0 = F.P(lu0 - steps * run, 0, 0)[0], x1 = F.P(lu1 + steps * run, 0, 0)[0]; G.collision.addBox({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: l.maxZ, maxZ: l.maxZ + 2.2, y0: 0, y1: 3.9, tag: 'prop' }); }
    light({ type: 'point', pos: F.P(c, 4.6, 3), color: 0xffd8a0, intensity: 160, distance: 10 });
  }

  // =========== Todd Haimes-style glass curtain wall (227 W 42nd, north side): 10 storeys behind stainless bars, colour uplights, light pipe ===========
  for (const l of lots.filter((o) => o.custom === 'todd_haimes')) {
    const W = l.maxX - l.minX, F = mk(l.maxZ, 1, l.minX, l.maxX), c = W / 2, H = 53;
    std('tbrick', 0x7a5646);
    custom.set('@th_tglass', new THREE.MeshStandardMaterial({ color: 0x1d3550, metalness: 0.65, roughness: 0.12, emissive: 0x2a60ff, emissiveIntensity: 0.35 }));
    custom.set('@th_steel', new THREE.MeshStandardMaterial({ color: 0xc4c8cc, metalness: 0.85, roughness: 0.3, emissive: 0x203040, emissiveIntensity: 0.25 }));
    for (let j = 0; j < 4; j++) {   // light pipe: bright core + dimmer tinted shell, gradient by height
      const t = j / 3;
      custom.set('@th_pcore' + j, new THREE.MeshStandardMaterial({ color: 0xfff8ec, emissive: new THREE.Color(0xfff2d8).lerp(new THREE.Color(0xb8dcff), t), emissiveIntensity: 2.4 - 0.8 * t, roughness: 0.3 }));
      custom.set('@th_pshell' + j, new THREE.MeshStandardMaterial({ color: 0x6f8fa4, emissive: new THREE.Color(0x7fb8d8).lerp(new THREE.Color(0x4f86c8), t), emissiveIntensity: 0.9 - 0.3 * t, roughness: 0.25, metalness: 0.2 }));
    }
    custom.set('@th_pring', new THREE.MeshStandardMaterial({ color: 0x2b3036, metalness: 0.85, roughness: 0.35, emissive: 0x10161c, emissiveIntensity: 0.2 }));
    const HUES = [0x2a60ff, 0xff3a8a, 0x20d8c8, 0xffb02a, 0x8a3aff, 0x3aff70];
    [0x6a3aff, 0x20d8d0, 0xff4aa0, 0xffb040].forEach((hx, i) => custom.set('@th_dich' + i, new THREE.MeshStandardMaterial({ color: 0x506070, metalness: 0.1, roughness: 0.05, emissive: hx, emissiveIntensity: 0.55, transparent: true, opacity: 0.4, depthWrite: false })));
    F.b('@th_tbrick', 0, W, 0, H, 0, -20); F.b('@th_tbrick', 0, W, 0, 28, -20, -31);
    F.b('@th_tglass', 0, 6, 3.2, H, -0.05, 0.05); F.b('@th_tglass', 15.9, W, 3.2, H, -0.05, 0.05);   // curtain wall plane, open behind the dichroic panel
    F.b('@th_tglass', 6, 15.9, 3.2, 5.6, -0.05, 0.05); F.b('@th_tglass', 6, 15.9, 15.4, H, -0.05, 0.05);
    F.b('@th_dark', 6, 15.9, 5.6, 15.4, -0.6, -0.5);                         // studio seen through the dichroic glass
    F.b('@th_slab', 6, 15.9, 9.5, 9.75, -0.5, 0.0); F.b('@th_slab', 6, 15.9, 14.3, 14.55, -0.5, 0.0);
    F.b('@th_winlit', 6.4, 15.5, 6.3, 8.7, -0.5, -0.45); F.b('@th_winlit', 6.4, 15.5, 10.9, 13.3, -0.5, -0.45);
    // coloured uplight wash: 6 columns x 3 height bands, skipping the light pipe
    const cw = W / 6;
    for (let k = 0; k < 6; k++) {
      const u0 = k * cw, u1 = u0 + cw; if (u1 > 1.2 && u0 < 3.8) continue;
      [[3.2, 20, 1.0], [20, 37, 0.75], [37, H, 0.5]].forEach(([y0, y1, g], b) => {
        const m = new THREE.MeshStandardMaterial({ color: 0x15222e, metalness: 0.5, roughness: 0.15, emissive: HUES[k], emissiveIntensity: 0.75 * g });
        custom.set(`@th_wash${k}_${b}`, m); F.b(`@th_wash${k}_${b}`, u0 + 0.02, u1 - 0.02, y0, y1, 0, 0.05);
      });
    }
    // lit studio cells
    for (let f = 0; f < 10; f++) for (let k = 0; k < 5; k++) { if (q() >= 0.3) continue; const u = (k + 0.5) * W / 5; if (u > 1.2 && u < 3.8) continue; const y = 5.2 + f * 4.8; if (y > 5.4 && y < 15.4 && u > 6 && u < 15.8) continue; F.b('@th_winlit', u - 1.5, u + 1.5, y, y + 2.4, 0.05, 0.09); }
    // ground storey: lit lobby behind a stainless frame, box office panel
    F.b('@th_iron', 0, W, 0, 3.2, 0, 0.05); F.b('@th_lobby', 2, W - 6.5, 0.2, 3.0, 0.05, 0.1); F.b('@th_steel', 0, W, 3.1, 3.4, 0, 0.5);
    for (const u of [4.8, 9.8, 14.8]) { F.b('@th_bronze', u - 0.9, u - 0.78, 0.2, 3.0, 0.05, 0.25); F.b('@th_bronze', u + 0.78, u + 0.9, 0.2, 3.0, 0.05, 0.25); F.b('@th_bronze', u - 0.9, u + 0.9, 2.9, 3.0, 0.05, 0.25); }
    panel(F, 'BOX OFFICE', 1.5, 8, 3.7, 4.6, 0.12, '#fff6dc', '#b01018');
    // dichroic panel, storeys 2-4
    for (let k = 0; k < 4; k++) F.b('@th_dich' + k, 6 + k * 2.45, 6 + (k + 1) * 2.45, 5.6, 15.4, 0.06, 0.085);
    for (let k = 0; k <= 4; k++) F.b('@th_steel', 6 + k * 2.45 - 0.03, 6 + k * 2.45 + 0.03, 5.6, 15.4, 0.0, 0.14);
    for (const y of [5.6, 8.9, 12.2, 15.4]) F.b('@th_steel', 6, 15.8, y - 0.04, y + 0.04, 0.0, 0.14);
    // stainless bars: 54 rows spanning exactly the shaft, with support fins
    for (let k = 0; k < 54; k++) { const y = 3.4 + k * 0.92; if (y > 5.4 && y < 15.4) { F.b('@th_steel', 0, 5.9, y, y + 0.05, 0.5, 0.62); F.b('@th_steel', 15.9, W, y, y + 0.05, 0.5, 0.62); } else F.b('@th_steel', 0, W, y, y + 0.05, 0.5, 0.62); }
    for (const u of [0.03, 4.6, 9.2, 13.8, 18.4, W - 0.03]) F.b('@th_steel', u - 0.03, u + 0.03, 3.4, H, 0, 0.62);
    // light pipe, western part
    for (let j = 0; j < 4; j++) {
      const y0 = j * H / 4, y1 = y0 + H / 4, sh = '@th_pshell' + j, co = '@th_pcore' + j;
      F.b(sh, 1.5, 3.5, y0, y1, 0.7, 0.78); F.b(sh, 1.5, 1.62, y0, y1, 0.7, 1.6); F.b(sh, 3.38, 3.5, y0, y1, 0.7, 1.6);
      F.b(sh, 1.5, 3.5, y0, y1, 1.56, 1.6);
      F.b(co, 2.2, 2.8, y0, y1, 1.5, 1.64); F.b(co, 1.9, 3.1, y0, y1, 0.9, 1.3);
    }
    for (let y = 0; y < H; y += 3.5) F.b('@th_pring', 1.3, 3.7, y, y + 0.14, 0.62, 1.7);
    for (const u of [1.4, 3.6]) F.b('@th_pring', u - 0.05, u + 0.05, 0, H, 0.65, 1.68);
    F.b('@th_pring', 1.3, 3.7, H, H + 0.3, 0.6, 1.7);
    F.b('@th_slab', 0, W, H, H + 1.2, -0.2, -20); F.b('@th_dark', 6, 17, H + 1.2, H + 4, -6, -14);
    solid(l, H);
  }

  // =========== Shubert-style front (225 W 44th, south side of the block): white brick and terracotta, three central arches with rusticated
  // piers and a recessed sgraffito-style panel above, triple windows on the top storey, dentil cornice, grey mansard with three dormers,
  // curved corner toward Shubert Alley, cantilevered marquee. Generic signage only. ===========
  for (const l of lots.filter((o) => o.custom === 'shubert')) {
    const W = l.maxX - l.minX, F = mk(l.maxZ, 1, l.minX, l.maxX), c = W / 2, H = 28, R = 2.4;
    std('shpanel', 0x4c4850, 0.9); std('shbrick', 0xaaa498, 0.9); lit('sharch', 0xffb860, 0.22, 0x2a2622);
    F.b('@th_shbrick', 0, W - R, 0, 24, 0, -31);
    for (let k = 0; k < 4; k++) {   // curved SE corner in four stepped slices
      const du = (k + 0.5) * R / 4, dd = -R + Math.sqrt(R * R - du * du);
      F.b('@th_shbrick', W - R + k * R / 4, W - R + (k + 1) * R / 4, 0, 24, dd, -31);
    }
    F.b('@th_rust', 0, W - R, 0, 1.2, 0, 0.3);
    for (const u of [c - 7.2, c - 2.4, c + 2.4, c + 7.2]) { F.b('@th_rust', u - 0.8, u + 0.8, 0, 9.6, 0, 0.45); for (let y = 0.9; y < 9.6; y += 0.9) F.b('@th_groove', u - 0.8, u + 0.8, y, y + 0.07, 0.45, 0.48); }
    for (const u of [c - 4.8, c, c + 4.8]) {
      F.b('@th_dark', u - 1.6, u + 1.6, 0.2, 4.2, 0.0, 0.12); F.b('@th_lobby', u - 1.4, u + 1.4, 0.3, 4.0, 0.12, 0.16);
      F.b('@th_bronze', u - 0.05, u + 0.05, 0.3, 4.2, 0.1, 0.22);
      F.b('@th_terra', u - 1.7, u + 1.7, 5.6, 6.3, 0.0, 0.5);               // arch head with keystone
      F.b('@th_terra2', u - 0.3, u + 0.3, 6.3, 6.9, 0.0, 0.6);
      F.b('@th_sharch', u - 1.4, u + 1.4, 6.4, 10.0, 0.0, 0.1);             // lit arch window above the marquee
      F.b('@th_shpanel', u - 1.5, u + 1.5, 10.4, 14.4, 0.0, 0.08);             // recessed sgraffito-style panel
      F.b('@th_terra', u - 1.6, u + 1.6, 14.4, 14.7, 0.0, 0.3);
      for (const du of [-0.9, 0, 0.9]) F.b('@th_win', u + du - 0.35, u + du + 0.35, 19.2, 22.4, 0, 0.1);   // triple windows, storey 6
      F.b('@th_terra', u - 1.4, u + 1.4, 22.6, 22.9, 0, 0.4);
    }
    rows(F, 1.2, c - 8.6, 5.8, 4, 2, 0.02, '@th_win'); rows(F, c + 8.6, W - 3.2, 5.8, 4, 2, 0.02, '@th_win');
    F.b('@th_terra2', -0.15, W - R + 0.1, 23.2, 24.2, 0, 0.9); for (let u = 0.1; u < W - R; u += 0.5) F.b('@th_terra2', u, u + 0.25, 22.9, 23.2, 0.85, 0.95);
    F.b('@th_mansard', 0.3, W - R, 24, 26.2, 0.1, -30.5); F.b('@th_mansard', 1.1, W - R - 0.8, 26.2, 27.8, -0.7, -29.5);
    for (const u of [c - 8, c, c + 8]) { F.b('@th_mansard', u - 0.9, u + 0.9, 24.4, 26.8, -0.2, 0.7); F.b('@th_win', u - 0.5, u + 0.5, 24.8, 26.4, 0.7, 0.76); }
    // marquee over the arches and the curbside canopy at the curved corner
    F.b('metal_dark', c - 8.8, c + 8.8, 4.4, 5.4, 0, 2.2); F.b('@bulbs', c - 8.6, c + 8.6, 4.35, 4.4, 0.2, 2.0); panel(F, 'NOW PLAYING', c - 8.6, c + 8.6, 4.48, 5.32, 2.22);
    F.b('metal_dark', W - 4.8, W + 0.1, 4.4, 4.8, -0.1, 2.0);
    // alley side (x = maxX): plain windows toward the front, the stage house plainer
    for (let d = 3; d < 30; d += 4.5) for (let y = 5.6; y < 23; y += 4.5) { if (d > 16 && (y > 7 && y < 22)) continue; F.b(q() < 0.3 ? '@th_winlit' : '@th_win', W, W + 0.07, y, y + 2.2, -d - 0.7, -d + 0.7); }
    F.b('@th_dark', W, W + 0.07, 0.2, 3.2, -4.6, -3.2); F.b('@th_dark', W, W + 0.07, 0.2, 3.2, -22.2, -20.8);
    solid(l, H); light({ type: 'point', pos: F.P(c, 3.2, 2.4), color: 0xffd8a0, intensity: 140, distance: 9 });
  }

  // =========== Times Square Theater-style front (215-217 W 42nd, north side): limestone, 2nd-storey colonnade, rusticated piers ===========
  for (const l of lots.filter((o) => o.custom === 'tst_theatre')) {
    const W = l.maxX - l.minX, F = mk(l.maxZ, 1, l.minX, l.maxX), c = W / 2, H = 15;
    F.b('@th_lime', 0, W, 0, H, 0, -0.35); F.b('@th_lime', 0, W, 0, H, -0.35, -31);
    const piers = [[0, 1.8], [7.4, 8.7], [13.3, 14.6], [20.2, W]];
    for (const [a, z] of piers) { F.b('@th_rust', a, z, 0, 6.6, 0, 0.5); for (let y = 0.9; y < 6.6; y += 0.9) F.b('@th_groove', a, z, y, y + 0.07, 0.5, 0.53); }
    for (const [a, z] of [[1.8, 7.4], [8.7, 13.3], [14.6, 20.2]]) {
      F.b('@th_dark', a + 0.1, z - 0.1, 0.2, 4.6, 0.06, 0.1);                 // recess backing
      F.b('@th_bronze', a + 0.1, a + 0.3, 0.2, 4.6, 0.1, 0.26); F.b('@th_bronze', z - 0.3, z - 0.1, 0.2, 4.6, 0.1, 0.26);   // jambs
      F.b('@th_bronze', a + 0.1, z - 0.1, 4.4, 4.6, 0.1, 0.28);               // head
      F.b('@th_bronze', a + 0.3, z - 0.3, 3.3, 3.45, 0.1, 0.25);              // transom bar
      F.b('@th_bronze', a + 0.3, z - 0.3, 0.2, 0.95, 0.1, 0.22);              // kick plate
      F.b('@th_lobby', a + 0.3, z - 0.3, 3.45, 4.4, 0.12, 0.15);              // transom glazing
      const n = Math.round((z - a - 0.6) / 1.3), lw = (z - a - 0.6) / n;      // door leaves
      for (let i = 0; i <= n; i++) { const u = a + 0.3 + i * lw; F.b('@th_bronze', u - 0.06, u + 0.06, 0.95, 3.3, 0.1, 0.24); if (i < n) { F.b('@th_lobby', u + 0.06, u + lw - 0.06, 0.95, 3.3, 0.12, 0.15); F.b('@th_bronze', u + 0.15, u + lw - 0.15, 2.0, 2.06, 0.15, 0.28); } }
      for (let i = 1; i < n * 2; i++) { const u = a + 0.3 + i * lw / 2; F.b('@th_bronze', u - 0.015, u + 0.015, 3.45, 4.4, 0.1, 0.2); }
    }
    F.b('metal_dark', 0.3, 7.0, 4.8, 5.8, 0, 2.4); F.b('@bulbs', 0.5, 6.8, 4.75, 4.8, 0.2, 2.2);
    panel(F, 'NOW PLAYING', 0.45, 6.85, 4.88, 5.72, 2.42);
    F.b('@th_lime', -0.1, W + 0.1, 6.6, 7.0, 0, 0.55);                       // string course
    // 2nd storey: recessed hall behind a colonnade of six columns, screens between
    F.b('@th_dark', 3.6, W - 3.6, 7.0, 12.4, -0.3, -0.2); F.b('@th_winlit', 4.0, W - 4.0, 7.4, 12.0, -0.2, -0.15);
    const cols = [c - 6.5, c - 3.9, c - 1.3, c + 1.3, c + 3.9, c + 6.5];
    for (const u of cols) { F.b('@th_lime', u - 0.55, u + 0.55, 7.0, 7.3, 0.2, 1.3); F.b('@th_lime', u - 0.4, u + 0.4, 7.3, 12.0, 0.35, 1.15); F.b('@th_lime', u - 0.6, u + 0.6, 12.0, 12.4, 0.2, 1.3); }
    for (let i = 0; i < 5; i++) for (let u = cols[i] + 0.6; u < cols[i + 1] - 0.5; u += 0.2) F.b('@th_iron', u - 0.02, u + 0.02, 7.3, 9.4, 0.6, 0.66);
    F.b('@th_lime', 3.6, W - 3.6, 12.4, 13.2, 0, 1.4);                       // entablature
    for (const u of [1.8, W - 1.8]) { win(F, u, 1.6, 8.0, 11.2, 0, true, '@th_lime', 0.4); for (const s of [-1.5, 1.5]) F.b('@th_lime', u + s - 0.17, u + s + 0.17, 7.0, 12.4, 0, 0.3); }
    F.b('@th_lime', -0.15, W + 0.15, 13.2, 14.0, 0, 0.9); for (let u = 0.2; u < W; u += 0.5) F.b('@th_lime', u, u + 0.25, 12.95, 13.2, 0.9, 1.0);
    F.b('@th_lime', 0, W, 14.0, H, 0, 0.3);
    // the vertical blade, generic name
    { const bw = 1.1, bu = 1.2, by0 = 7.4, bh = 7.2;   // west end, above the marquee
      F.b('metal_dark', bu - 0.12, bu + 0.12, 5.8, 7.4, 1.5, 1.6);
      F.b('metal_dark', bu - 0.12, bu + 0.12, by0, by0 + bh, 1.5, 1.5 + bw);
      const R = region(70, 400, (cc, cw2, ch) => { cc.fillStyle = '#0c0608'; cc.fillRect(0, 0, cw2, ch); cc.strokeStyle = '#ffd9a0'; cc.lineWidth = 4; cc.strokeRect(4, 4, cw2 - 8, ch - 8); cc.fillStyle = '#ffd9a0'; cc.textAlign = 'center'; cc.textBaseline = 'middle'; cc.font = `700 ${Math.min(cw2 * 0.7, (ch - 40) / 7 * 0.95)}px ${SERIF}`; [...'THEATRE'].forEach((chr, k) => cc.fillText(chr, cw2 / 2, 28 + (k + 0.5) * (ch - 50) / 7)); });
      sign(R, F.P(bu + 0.13, by0, 1.5 + bw), F.P(bu + 0.13, by0, 1.5), F.P(bu + 0.13, by0 + bh, 1.5), F.P(bu + 0.13, by0 + bh, 1.5 + bw), 2.6);
      sign(R, F.P(bu - 0.13, by0, 1.5), F.P(bu - 0.13, by0, 1.5 + bw), F.P(bu - 0.13, by0 + bh, 1.5 + bw), F.P(bu - 0.13, by0 + bh, 1.5), 2.6); }
    solid(l, H);
  }

  // =========== Eltinge-style arch front (234 W 42nd, south side): cream terracotta with a triumphal arch, under a glass multiplex ===========
  for (const l of lots.filter((o) => o.custom === 'eltinge')) {
    const W = l.maxX - l.minX, depth = l.maxZ - l.minZ, F = mk(l.minZ, -1, l.minX, l.maxX), c = W / 2;
    F.b('@th_cream', 0, W, 0, 16.4, 0, -0.35); F.b('@th_brick', 0, W, 0, 16.8, -0.35, -depth);
    F.b('stone_granite', -0.1, W + 0.1, 0, 0.9, 0, 0.3);                    // water table
    F.b('@th_rust', -0.1, W + 0.1, 0.9, 4.1, 0, 0.18); for (let y = 1.8; y < 4.1; y += 0.9) F.b('@th_groove', -0.1, W + 0.1, y, y + 0.06, 0.18, 0.21);
    // four pairs of doors under the marquee
    for (const u of [W * 0.14, W * 0.38, W * 0.62, W * 0.86]) for (const s of [-0.58, 0.58]) { F.b('@th_bronze', u + s - 0.52, u + s + 0.52, 0.9, 3.4, 0.18, 0.26); F.b('@th_lobby', u + s - 0.4, u + s + 0.4, 1.2, 3.2, 0.26, 0.3); }
    F.b('metal_dark', 2.5, W - 2.5, 4.2, 5.2, 0, 2.2); F.b('@bulbs', 2.7, W - 2.7, 4.15, 4.2, 0.2, 2.0);
    panel(F, 'NOW PLAYING', 2.65, W - 2.65, 4.26, 5.14, 2.22);
    // the 3-storey arch (8 m wide, spring at 9 m) framed by carved stone
    F.b('@th_lime', c - 5.2, c - 4, 5.2, 9, 0, 0.5); F.b('@th_lime', c + 4, c + 5.2, 5.2, 9, 0, 0.5);
    F.b('@th_archglass', c - 4, c + 4, 5.2, 9, 0.1, 0.2); F.b('@th_lobby', c - 3.7, c + 3.7, 5.4, 8.8, 0.2, 0.24);
    const S = 7; for (let k = 0; k < S; k++) { const t0 = k / S, t1 = (k + 1) / S, hw = 4 * Math.sqrt(1 - ((t0 + t1) / 2) ** 2.4); F.b('@th_bronze', c - hw, c + hw, 9 + t0 * 4.5, 9 + t1 * 4.5, 0.1, 0.2);
      F.b('@th_lime', c - hw - 1.2, c - hw, 9 + t0 * 4.5, 9 + t1 * 4.5, 0, 0.55); F.b('@th_lime', c + hw, c + hw + 1.2, 9 + t0 * 4.5, 9 + t1 * 4.5, 0, 0.55); }
    F.b('@th_lime', c - 1.6, c + 1.6, 13.4, 14.8, 0, 0.6);
    for (let u = c - 3.5; u <= c + 3.6; u += 1.0) F.b('@th_bronze', u - 0.05, u + 0.05, 5.2, 13.4 - Math.abs(u - c) ** 2 * 0.07, 0.2, 0.3);
    for (const sx of [0, 1]) for (const u of sx ? [W - 2.4, W - 5.9] : [2.4, 5.9]) { win(F, u, 1.5, 5.8, 8.6, 0, false, '@th_lime', 0.3); win(F, u, 1.5, 10.0, 12.8, 0, false, '@th_lime', 0.3); }
    F.b('@th_lime', -0.1, W + 0.1, 13.4, 13.8, 0, 0.5);
    for (let k = 0; k < 6; k++) win(F, 2.2 + k * (W - 4.4) / 5, 1.3, 14.4, 16.0, 0, false, null, 0.3);   // six recessed 4th-storey windows
    F.b('@th_lime', -0.1, W + 0.1, 16.4, 16.8, 0, 0.7);
    // mansard
    { const ins = F.P(c, 15, -6); quad('@th_mansard', [F.P(-0.1, 16.8, 0.7), F.P(W + 0.1, 16.8, 0.7), F.P(W + 0.1, 18.6, -1.6), F.P(-0.1, 18.6, -1.6)], ins); F.b('@th_mansard', 0, W, 16.8, 18.6, -1.6, -depth); }
    // the glass multiplex block above, set back 2 m
    F.b('@th_glassb', 0.3, W - 0.3, 18.6, 34, -2, -20); F.b('@th_slab', 0.2, W - 0.2, 33.6, 34.3, -1.9, -20.1);
    for (let u = 0.3; u <= W - 0.25; u += 1.5) F.b('@th_mull', u - 0.05, u + 0.05, 18.6, 33.6, -1.95, -1.82);
    for (let y = 18.6; y < 33.7; y += 3.1) F.b('@th_mull', 0.25, W - 0.25, y, y + 0.28, -1.95, -1.8);
    solid(l, 34); light({ type: 'point', pos: F.P(c, 3.6, 1.6), color: 0xffdca8, intensity: 220, distance: 11 });
  }


  // =========== Candler-style podium (220 W 42nd, south side): 5 storeys, 3-bay double-height arcade, roundels, cornice, plain west wing ===========
  // The 24 m tower shaft (u 0..24, built by the backdrop) rises from it; the wing (u 24..W) is the lower old theatre entrance.
  for (const l of lots.filter((o) => o.custom === 'candler')) {
    const W = l.maxX - l.minX, depth = l.maxZ - l.minZ, F = mk(l.minZ, -1, l.minX, l.maxX), TW = 24, H = l.height, bw = TW / 5;
    F.b('@th_lime', 0, W, 0, H, 0, -0.35); F.b('@th_brick', 0, W, 0, H, -0.35, -depth);
    F.b('stone_granite', -0.1, W + 0.1, 0, 0.8, 0, 0.3);
    // pilastered outer bays (0 and 4): shopfront-height windows on the ground storey, stone surrounds above
    for (const k of [0, 4]) { const u = (k + 0.5) * bw; win(F, u, 2.4, 1.2, 5.6, 0, false, '@th_lime', 0.5); win(F, u, 2.0, 7.6, 10.2, 0, false, '@th_lime', 0.3); }
    for (let k = 0; k <= 5; k++) { const u = k * bw; F.b('@th_lime', u - 0.35, u + 0.35, 0.8, 11, 0, 0.5); F.b('@th_rust', u - 0.45, u + 0.45, 0.8, 1.3, 0, 0.55); }
    // arcade over the three central bays: round-headed openings, spring at 7 m, lit lobby behind
    for (const k of [1, 2, 3]) {
      const uc = (k + 0.5) * bw, hw = 2.1;
      F.b('@th_dark', uc - hw, uc + hw, 0.8, 7, 0.0, 0.08); F.b('@th_lobby', uc - hw + 0.15, uc + hw - 0.15, 1.0, 6.9, 0.08, 0.12);
      const S = 6; for (let j = 0; j < S; j++) { const t0 = j / S, t1 = (j + 1) / S, h2 = hw * Math.sqrt(1 - ((t0 + t1) / 2) ** 2);
        F.b('@th_lobby', uc - h2, uc + h2, 7 + t0 * hw, 7 + t1 * hw, 0.08, 0.12);
        F.b('@th_lime', uc - h2 - 0.3, uc - h2, 7 + t0 * hw, 7 + t1 * hw, 0, 0.45); F.b('@th_lime', uc + h2, uc + h2 + 0.3, 7 + t0 * hw, 7 + t1 * hw, 0, 0.45); }
      F.b('@th_bronze', uc - 0.04, uc + 0.04, 1.0, 7 + hw - 0.1, 0.12, 0.2); F.b('@th_bronze', uc - hw, uc + hw, 3.4, 3.55, 0.12, 0.2);
      for (const s of [-1, 1]) F.b('@th_bronze', uc + s * (hw - 0.1) - 0.05, uc + s * (hw - 0.1) + 0.05, 0.9, 7, 0.1, 0.25);
      // roundel in the spandrel
      for (const s of [-1, 1]) { const ur = uc + s * bw / 2; if (ur > 0.3 && ur < TW - 0.3 && s > 0) F.b('@th_rust', ur - 0.55, ur + 0.55, 9.0, 10.1, 0.0, 0.2), F.b('@th_terra2', ur - 0.38, ur + 0.38, 9.2, 9.9, 0.2, 0.26); }
    }
    F.b('@th_rust', 0, TW, 0.8, 7.0, 0, 0.12);
    F.b('metal_dark', 1.0 * bw + 0.3, 4 * bw - 0.3, 4.9, 5.4, 0, 1.0);
    // cornice carrying a generic sign band, then three storeys of windows with stone surrounds
    F.b('@th_lime', -0.15, TW + 0.15, 10.9, 11.5, 0, 0.8); panel(F, 'THEATRE', 1.5 * bw, 3.5 * bw, 11.55, 12.35, 0.3, '#1a110c', '#ffe0a0', SERIF, 1.5);
    for (const y0 of [12.9, 15.8]) for (let k = 0; k < 5; k++) win(F, (k + 0.5) * bw, 1.5, y0, y0 + 1.9, 0, k % 2 === 0 && y0 > 15, '@th_lime', 0.3);
    F.b('@th_lime', -0.1, TW + 0.1, 18.4, 19.0, 0, 0.55);
    // west wing: plain, same cornice height
    const u1 = TW, ww = W - TW;
    F.b('@th_lime', u1, W + 0.1, 10.9, 11.4, 0, 0.5); F.b('@th_lime', u1, W + 0.1, 18.9, H, 0, 0.45);
    win(F, u1 + ww * 0.5, 2.2, 1.2, 3.8, 0, false, '@th_bronze', 0.6); F.b('@th_lobby', u1 + ww * 0.5 - 1.0, u1 + ww * 0.5 + 1.0, 0.9, 3.4, 0.0, 0.05);
    for (const y0 of [5.2, 8.0, 12.9, 15.8]) for (const f of [0.28, 0.72]) win(F, u1 + ww * f, 1.4, y0, y0 + 1.9, 0, false, '@th_lime', 0.3);
    solid(l, H); light({ type: 'point', pos: F.P(TW / 2, 3.6, 1.6), color: 0xffdca8, intensity: 200, distance: 11 });
  }

  // =========== Lyric wings (42nd St, north side): the old Lyric's preserved arch front (east) and the Apollo lobby entrance (west), flanking the TST ===========
  for (const l of lots.filter((o) => o.custom === 'lyric_e')) {
    const W = l.maxX - l.minX, F = mk(l.maxZ, 1, l.minX, l.maxX), c = W / 2, H = 15.5;
    F.b('@th_cream', 0, W, 0, H, 0, -0.35); F.b('@th_cream', 0, W, 0, H, -0.35, -31);
    F.b('@th_lime', -0.05, W + 0.05, 0, 0.7, 0, 0.5);
    for (const u of [0.55, W - 0.55]) { F.b('@th_lime', u - 0.32, u + 0.32, 0.7, 4.4, 1.0, 1.64); F.b('@th_lime', u - 0.45, u + 0.45, 0.7, 1.0, 0.9, 1.74); F.b('@th_lime', u - 0.5, u + 0.5, 4.4, 4.8, 0.9, 1.74); }
    F.b('@th_lime', -0.1, W + 0.1, 4.8, 5.5, 0, 1.9);
    panel(F, 'THEATRE', 0.9, W - 0.9, 4.95, 5.35, 1.92, '#1a110c', '#ffe0a0', SERIF, 1.9);
    F.b('@th_dark', 1.3, W - 1.3, 0.2, 4.2, 0.06, 0.1);
    F.b('@th_bronze', 1.3, 1.42, 0.2, 4.2, 0.1, 0.26); F.b('@th_bronze', W - 1.42, W - 1.3, 0.2, 4.2, 0.1, 0.26); F.b('@th_bronze', 1.3, W - 1.3, 4.0, 4.2, 0.1, 0.28);
    F.b('@th_bronze', c - 0.06, c + 0.06, 0.2, 4.0, 0.1, 0.26);
    F.b('@th_lobby', 1.42, c - 0.06, 0.9, 3.6, 0.12, 0.15); F.b('@th_lobby', c + 0.06, W - 1.42, 0.9, 3.6, 0.12, 0.15);
    F.b('@th_lobby', 1.42, W - 1.42, 3.6, 4.0, 0.12, 0.15);
    // storey 2: terracotta-framed arch
    F.b('@th_terra2', 0.3, 1.1, 5.5, 9.5, 0, 0.45); F.b('@th_terra2', W - 1.1, W - 0.3, 5.5, 9.5, 0, 0.45);
    F.b('@th_archglass', 1.1, W - 1.1, 6.2, 9.5, 0.1, 0.18);
    for (let u = 1.1 + 0.6; u < W - 1.1; u += 0.6) F.b('@th_bronze', u - 0.03, u + 0.03, 6.2, 9.5, 0.18, 0.24);
    const S = 7; for (let k = 0; k < S; k++) { const t0 = k / S, t1 = (k + 1) / S, hw = 1.9 * Math.sqrt(1 - ((t0 + t1) / 2) ** 2.4), y0 = 9.5 + t0 * 2.6, y1 = 9.5 + t1 * 2.6;
      F.b('@th_archglass', c - hw, c + hw, y0, y1, 0.1, 0.18); F.b('@th_terra2', c - hw - 0.5, c - hw, y0, y1, 0, 0.5); F.b('@th_terra2', c + hw, c + hw + 0.5, y0, y1, 0, 0.5); }
    F.b('@th_terra2', 0.3, W - 0.3, 5.5, 5.7, 0, 0.5);
    F.b('@th_terra2', c - 0.35, c + 0.35, 12.0, 13.0, 0, 0.6);
    F.b('@th_iron', 1.1, W - 1.1, 6.4, 6.5, 0.5, 0.55); F.b('@th_iron', 1.1, W - 1.1, 5.5, 5.6, 0.5, 0.55);
    for (let u = 1.1; u <= W - 1.05; u += 0.25) F.b('@th_iron', u - 0.015, u + 0.015, 5.5, 6.5, 0.5, 0.55);
    for (const u of [0.7, W - 0.7]) F.b('@th_terra2', u - 0.3, u + 0.3, 11.2, 11.8, 0, 0.2);
    for (const u of [1.2, W - 1.2]) win(F, u, 1.0, 12.9, 14.0, 0, false, '@th_lime', 0.4);
    F.b('@th_lime', -0.15, W + 0.15, 14.4, 15.2, 0, 1.0); for (let u = 0.1; u < W; u += 0.5) F.b('@th_lime', u, u + 0.25, 14.15, 14.4, 0.9, 1.0);
    F.b('@th_lime', 0, W, 15.2, H, 0, 0.3);
    solid(l, H); light({ type: 'point', pos: F.P(c, 3.2, 2.4), color: 0xffd8a0, intensity: 140, distance: 9 });
  }
  for (const l of lots.filter((o) => o.custom === 'lyric_w')) {
    const W = l.maxX - l.minX, F = mk(l.maxZ, 1, l.minX, l.maxX), c = W / 2, H = 15.5;
    F.b('@th_lime', 0, W, 0, H, 0, -0.35); F.b('@th_lime', 0, W, 0, H, -0.35, -31);
    for (const [a, z] of [[0, 0.45], [W - 0.45, W]]) { F.b('@th_rust', a, z, 0, 6.6, 0, 0.5); for (let y = 0.9; y < 6.6; y += 0.9) F.b('@th_groove', a, z, y, y + 0.07, 0.5, 0.53); }
    F.b('@th_dark', 0.55, W - 0.55, 0.2, 4.6, 0.06, 0.1);
    F.b('@th_bronze', 0.55, 0.7, 0.2, 4.6, 0.1, 0.26); F.b('@th_bronze', W - 0.7, W - 0.55, 0.2, 4.6, 0.1, 0.26); F.b('@th_bronze', 0.55, W - 0.55, 4.4, 4.6, 0.1, 0.28);
    F.b('@th_bronze', 0.7, W - 0.7, 3.3, 3.45, 0.1, 0.25); F.b('@th_bronze', 0.7, W - 0.7, 0.2, 0.95, 0.1, 0.22);
    F.b('@th_lobby', 0.7, W - 0.7, 3.45, 4.4, 0.12, 0.15);
    F.b('@th_lobby', 0.7, c - 0.05, 0.95, 3.3, 0.12, 0.15); F.b('@th_lobby', c + 0.05, W - 0.7, 0.95, 3.3, 0.12, 0.15); F.b('@th_bronze', c - 0.05, c + 0.05, 0.95, 3.45, 0.1, 0.24);
    F.b('metal_dark', 0, W, 4.8, 5.8, 0, 2.0); F.b('@bulbs', 0.2, W - 0.2, 4.75, 4.8, 0.2, 1.8);
    panel(F, 'BOX OFFICE', 0.15, W - 0.15, 4.88, 5.72, 2.02);
    F.b('@th_lime', -0.1, W + 0.1, 6.6, 7.0, 0, 0.55);
    win(F, c, 1.6, 8.0, 11.2, 0, true, '@th_lime', 0.5);
    for (const u of [0.1, W - 0.45]) F.b('@th_lime', u, u + 0.34, 7.0, 12.4, 0, 0.3);
    F.b('@th_lime', 0, W, 12.4, 13.2, 0, 0.9);
    F.b('@th_lime', -0.15, W + 0.15, 13.2, 14.0, 0, 0.9); for (let u = 0.1; u < W; u += 0.5) F.b('@th_lime', u, u + 0.25, 12.95, 13.2, 0.9, 1.0);
    F.b('@th_lime', 0, W, 14.0, H, 0, 0.3);
    solid(l, H); light({ type: 'point', pos: F.P(c, 3.4, 1.5), color: 0xffd8a0, intensity: 100, distance: 7 });
  }

  // ---- shared helpers for the Round 14 fronts ----
  const hl = (F, key, u0, u1, y0, y1, step, t, d0, d1) => { for (let y = y0; y < y1 - t; y += step) F.b(key, u0, u1, y, y + t, d0, d1); };   // horizontal course lines
  const disc = (F, uc, yc, r, d, key) => { const n = 8; for (let k = 0; k < n; k++) { const dy0 = -r + 2 * r * k / n, dy1 = -r + 2 * r * (k + 1) / n, m = Math.max(Math.abs(dy0), Math.abs(dy1)), hw = Math.sqrt(Math.max(0.01, r * r - m * m * 0.9)); F.b(key, uc - hw, uc + hw, yc + dy0, yc + dy1, d, d + 0.06); } };
  const marq = (F, u0, u1, text, d = 2.3) => { F.b('metal_dark', u0, u1, 4.3, 5.3, 0, d); F.b('@bulbs', u0 + 0.2, u1 - 0.2, 4.25, 4.3, 0.2, d - 0.2); panel(F, text, u0 + 0.2, u1 - 0.2, 4.4, 5.2, d + 0.02); };
  const ionic = (F, u, y0, y1, w, key, d0, d1) => { F.b(key, u - w / 2, u + w / 2, y0, y1, d0, d1); F.b(key, u - w * 0.75, u + w * 0.75, y1, y1 + 0.35, d0 - 0.15, d1 + 0.15); };


  // ---- ground-floor helpers (round 15): rusticated courses with door gaps, glazed leaf doors, an arched entrance ----
  // cutBox: a box [a,z] x [y0,y1] that skips every gap [ga,gz,top] whose opening reaches above y0
  const cutBox = (F, key, a, z, y0, y1, d0, d1, gaps) => {
    let segs = [[a, z]];
    for (const [ga, gz, gt] of gaps) { if (y0 >= gt) continue; segs = segs.flatMap(([s0, e0]) => (gz <= s0 || ga >= e0) ? [[s0, e0]] : [[s0, Math.min(e0, ga)], [Math.max(s0, gz), e0]]).filter(([s0, e0]) => e0 - s0 > 0.02); }
    for (const [s0, e0] of segs) F.b(key, s0, e0, y0, y1, d0, d1);
  };
  // four courses of rusticated blocks (0.8 m high) over dark recessed joints with staggered vertical joints, on a plinth/water table
  const rustBase = (F, W, key, gaps, plinth) => {
    cutBox(F, '@th_groove', 0, W, 0.9, 4.6, 0, 0.08, gaps);
    for (let k = 0; k < 4; k++) {
      const y0 = 1.0 + 0.9 * k; cutBox(F, key, 0, W, y0, y0 + 0.8, 0.08, 0.2, gaps);
      for (let u = (k % 2 ? 1.6 : 0.5); u < W - 0.1; u += 2.2) if (!gaps.some(([ga, gz, gt]) => y0 < gt && u + 0.07 > ga && u < gz)) F.b('@th_groove', u, u + 0.07, y0, y0 + 0.8, 0.2, 0.22);
    }
    cutBox(F, plinth, 0, W, 0, 0.9, 0, 0.3, gaps); cutBox(F, plinth, -0.05, W + 0.05, 0.9, 1.0, 0, 0.36, gaps);
  };
  // a row of n door leaves in one stone casing; glow = lit lobby glass, otherwise plain dark steel doors with a dim lit transom; post = boundaries that get a stone post (pairs)
  const leaves = (F, a, z, n, y1, glow, dd = 0.1, post = []) => {
    const pit = (z - a) / n;
    F.b('@th_dark', a, z, 0.1, y1, 0, dd);
    for (let i = 0; i < n; i++) {
      const x0 = a + i * pit + 0.07, x1 = a + (i + 1) * pit - 0.07;
      if (glow) F.b('@th_lobby', x0, x1, 0.3, y1 - 1.0, dd, dd + 0.04); else F.b('@th_leaf', x0, x1, 0.2, y1 - 0.6, dd, dd + 0.06);
      F.b(glow ? '@th_lobby' : '@th_winlit', x0, x1, y1 - 0.8 + (glow ? 0 : 0.25), y1 - 0.12, dd, dd + 0.04);
      if (i > 0) { const x = a + i * pit; if (post.includes(i)) F.b('@th_terra2', x - 0.12, x + 0.12, 0.1, y1, dd, dd + 0.14); else F.b('@th_iron', x - 0.04, x + 0.04, 0.2, y1 - 0.1, dd, dd + 0.08); }
    }
    F.b('@th_iron', a, z, y1 - 1.0, y1 - 0.9, dd, dd + 0.08);
    F.b('@th_terra2', a - 0.18, a, 0.1, y1 + 0.25, 0, 0.3); F.b('@th_terra2', z, z + 0.18, 0.1, y1 + 0.25, 0, 0.3); F.b('@th_terra2', a - 0.18, z + 0.18, y1, y1 + 0.25, 0, 0.3);
  };
  // an arched entrance: lit glazing in a dark frame under a stone voussoir ring
  const archDoor = (F, uc, w, y1, rise, dd = 0.14) => {
    const h0 = w / 2, n = 5;
    F.b('@th_dark', uc - h0, uc + h0, 0.1, y1, 0, dd); F.b('@th_lobby', uc - h0 + 0.15, uc + h0 - 0.15, 0.3, y1, dd, dd + 0.04);
    F.b('@th_terra', uc - h0 - 0.5, uc - h0, 0.1, y1, 0, 0.32); F.b('@th_terra', uc + h0, uc + h0 + 0.5, 0.1, y1, 0, 0.32);
    for (let k = 0; k < n; k++) {
      const hw = h0 * Math.sqrt(1 - ((k + 0.5) / n) ** 2), ya = y1 + rise * k / n, yb = y1 + rise * (k + 1) / n;
      F.b('@th_dark', uc - hw, uc + hw, ya, yb, 0, dd); F.b('@th_lobby', uc - hw + 0.1, uc + hw - 0.1, ya, yb, dd, dd + 0.04);
      F.b('@th_terra', uc - hw - 0.5, uc - hw, ya, yb, 0, 0.32); F.b('@th_terra', uc + hw, uc + hw + 0.5, ya, yb, 0, 0.32);
    }
    F.b('@th_terra', uc - 0.6, uc + 0.6, y1 + rise, y1 + rise + 0.5, 0, 0.4);
    for (const x of [-h0 / 2, 0, h0 / 2]) F.b('@th_iron', uc + x - 0.04, uc + x + 0.04, 0.3, y1 + rise * (x === 0 ? 0.9 : 0.6), dd + 0.04, dd + 0.1);
    F.b('@th_iron', uc - h0, uc + h0, y1 - 0.08, y1 + 0.04, dd + 0.04, dd + 0.1);
  };

  // =========== St James-style front (246 W 44th, north side of the block): stucco, double-height 3-arch Ionic loggia, attic with 5 windows between 2 round ones ===========
  for (const l of lots.filter((o) => o.custom === 'st_james')) {
    const W = l.maxX - l.minX, F = mk(l.minZ, -1, l.minX, l.maxX), c = W / 2, H = 19.4;
    F.b('@th_stucco', 0, W, 0, H, 0, -61);
    hl(F, '@th_groove', 0, W, 5.0, 12.4, 1.1, 0.04, 0, 0.03);   // faint stucco joints
    F.b('@th_rust', 0, W, 0, 4.6, 0, 0.25); hl(F, '@th_groove', 0, W, 0.9, 4.6, 0.9, 0.07, 0.25, 0.28); F.b('@th_groove', 0, W, 0, 0.8, 0.25, 0.3);
    F.b('@th_terra', -0.1, W + 0.1, 4.6, 4.9, 0, 0.35);
    // recessed loggia: three lit arched bays between four Ionic columns
    F.b('@th_dark', c - 9.6, c + 9.6, 4.9, 11.9, 0, -0.5);
    for (const u of [c - 5.5, 0, c + 5.5]) { const uu = u === 0 ? c : u; F.b('@th_archglass', uu - 2.0, uu + 2.0, 5.2, 9.8, -0.5, -0.4); for (let k = 0; k < 4; k++) { const hw = 2.0 * Math.cos((k + 0.5) / 4 * Math.PI / 2 * 0.95); F.b('@th_archglass', uu - hw, uu + hw, 9.8 + k * 0.3, 9.8 + (k + 1) * 0.3, -0.5, -0.4); }
      for (let g = -1.8; g <= 1.85; g += 0.45) F.b('@th_iron', uu + g - 0.03, uu + g + 0.03, 5.2, 11.0 - Math.abs(g) ** 2 * 0.25, 0, 0.06); }
    for (const u of [c - 8.25, c - 2.75, c + 2.75, c + 8.25]) ionic(F, u, 4.9, 11.1, 0.8, '@th_terra2', 0.1, 1.9);
    F.b('@th_terra2', c - 9.6, c + 9.6, 11.5, 12.3, 0, 2.3);
    for (let u = c - 9.4; u < c + 9.5; u += 0.6) F.b('@th_terra', u, u + 0.3, 11.3, 11.5, 2.3, 2.4);
    // wings
    for (const [a, z] of [[0, c - 10.2], [c + 10.2, W]]) { const n = 3; for (let k = 0; k < n; k++) { const u = a + (z - a) * (k + 0.5) / n; win(F, u, 1.2, 5.6, 7.8, 0, false, '@th_terra', 0.25); win(F, u, 1.2, 9.1, 11.3, 0, false, '@th_terra', 0.25); } }
    for (const u of [0.35, W - 0.35]) F.b('@th_terra2', u - 0.35, u + 0.35, 4.9, 12.3, 0, 0.3);
    for (let k = 0; k < 8; k++) win(F, (k + 0.5) * W / 8, 1.1, 12.8, 14.8, 0, false, '@th_terra', 0.2);
    F.b('@th_terra2', -0.15, W + 0.15, 15.1, 15.7, 0, 0.9); for (let u = 0.1; u < W; u += 0.5) F.b('@th_terra2', u, u + 0.25, 14.85, 15.1, 0.8, 0.9);
    for (const du of [-4.4, -2.2, 0, 2.2, 4.4]) win(F, c + du, 1.0, 16.4, 18.6, 0, false, '@th_terra', 0.35);
    for (const u of [c - 8.6, c + 8.6]) { disc(F, u, 17.5, 1.1, 0, '@th_win'); F.b('@th_terra', u - 1.4, u - 1.1, 16.1, 18.9, -0.02, 0.2); F.b('@th_terra', u + 1.1, u + 1.4, 16.1, 18.9, -0.02, 0.2); F.b('@th_terra', u - 1.4, u + 1.4, 18.6, 18.9, -0.02, 0.2); F.b('@th_terra', u - 1.4, u + 1.4, 16.1, 16.4, -0.02, 0.2); }
    F.b('@th_terra2', -0.1, W + 0.1, H, 20.6, 0, 0.4);
    // marquees: central over the loggia, a smaller one on the west part; doors
    marq(F, c - 6, c + 6, 'NOW PLAYING'); marq(F, c + 10.5, c + 17.5, 'BOX OFFICE', 2.0);
    F.b('@th_dark', c - 4, c + 4, 0.2, 4.2, -0.4, -0.5); F.b('@th_lobby', c - 3.8, c + 3.8, 0.3, 4.0, -0.5, -0.45);
    for (const u of [2.5, W - 2.5]) { F.b('@th_dark', u - 1, u + 1, 0.2, 3.4, 0, 0.1); F.b('@th_lobby', u - 0.8, u + 0.8, 0.3, 3.2, 0.1, 0.14); }
    solid(l, 20.6); light({ type: 'point', pos: F.P(c, 3.2, 2.4), color: 0xffd8a0, intensity: 140, distance: 9 });
  }

  // =========== Hayes-style front (240 W 44th): 3-storey red Flemish brick, limestone trim, six shuttered sash windows per upper storey ===========
  for (const l of lots.filter((o) => o.custom === 'hayes')) {
    const W = l.maxX - l.minX, F = mk(l.minZ, -1, l.minX, l.maxX), c = W / 2, H = 13.0;
    F.b('@th_hbrick', 0, W, 0, H, 0, -61);
    hl(F, '@th_dkbrick', 0, W, 0.3, 11.9, 0.5, 0.07, 0, 0.03);
    for (const y of [4.6, 8.1, 11.6]) F.b('@th_terra', -0.05, W + 0.05, y, y + 0.3, 0, 0.25);
    F.b('@th_terra', -0.05, W + 0.05, 0, 0.7, 0, 0.12);
    // main entrance: an arch at the EAST end (u=0 is east on this south-side front); four plain exit doors to the west under the marquee
    archDoor(F, 4.3, 3.2, 2.9, 1.5, 0.16);
    for (const u of [11.3, 13.8, 16.3, 18.8]) leaves(F, u - 0.8, u + 0.8, 1, 3.3, false, 0.16);
    for (const [y0, y1] of [[5.7, 8.0], [9.0, 11.3]]) for (let k = 0; k < 6; k++) {
      const u = (k + 0.5) * W / 6; win(F, u, 1.3, y0, y1, 0, false, '@th_terra', 0.25);
      F.b('@th_mull', u - 0.65, u + 0.65, (y0 + y1) / 2, (y0 + y1) / 2 + 0.06, 0.06, 0.1);
      F.b('@th_shutter', u - 1.25, u - 0.7, y0, y1, 0, 0.1); F.b('@th_shutter', u + 0.7, u + 1.25, y0, y1, 0, 0.1);
    }
    F.b('@th_terra', -0.1, W + 0.1, 11.9, 13.0, 0, 0.35);
    marq(F, 9.6, 20.5, 'THEATRE', 1.8);
    solid(l, 13); light({ type: 'point', pos: F.P(8.5, 3.2, 1.8), color: 0xffd8a0, intensity: 90, distance: 7 });
  }

  // =========== Music Box-style front (239 W 45th, north side; faces south): limestone, double-height colonnade of four fluted Corinthian columns,
  // Palladian outer bays, slate roof with balustrade and dormers, marquee at the east end ===========
  for (const l of lots.filter((o) => o.custom === 'music_box')) {
    const W = l.maxX - l.minX, F = mk(l.maxZ, 1, l.minX, l.maxX), c = W / 2, H = 12.9, ins = F.P(c, 8, -6);
    F.b('@th_mblime', 0, W, 0, H, 0, -62);
    // ground storey (u=0 is the WEST end): ticket lobby doors at the east end under the marquee, plain stage doors to the west, slit windows between
    const mbGaps = [[21.6, 28.8, 3.7], [0.9, 2.5, 2.8], [3.5, 5.1, 2.8]];
    rustBase(F, W, '@th_rust', mbGaps, '@th_mblime');
    F.b('@th_terra2', -0.1, W + 0.1, 4.6, 4.9, 0, 0.35);
    leaves(F, 21.6, 28.8, 6, 3.6, true, 0.1); leaves(F, 0.9, 2.5, 1, 2.7, false, 0.1); leaves(F, 3.5, 5.1, 1, 2.7, false, 0.1);
    for (const u of [8.4, 11.6, 14.8, 18.0]) win(F, u, 0.9, 1.7, 3.0, 0.2, false, '@th_terra2', 0.5);
    // recessed wall + colonnade
    F.b('@th_rust', c - 7.2, c + 7.2, 4.9, 12.0, 0, 0.04);
    for (const du of [-3.6, 0, 3.6]) { const u = c + du; for (const [y0, y1] of [[5.8, 8.0], [9.0, 11.1]]) win(F, u, 1.3, y0, y1, 0.04, false, '@th_terra2', 0.4); }
    for (const u of [c - 5.4, c - 1.8, c + 1.8, c + 5.4]) {
      F.b('@th_mblime', u - 0.55, u + 0.55, 4.9, 11.4, 0, 1.2);
      for (let k = -2; k <= 2; k++) F.b('@th_groove', u + k * 0.2 - 0.025, u + k * 0.2 + 0.025, 4.9, 11.4, 1.2, 1.23);
      F.b('@th_terra2', u - 0.75, u + 0.75, 11.4, 12.0, -0.1, 1.35); F.b('@th_terra2', u - 0.65, u + 0.65, 4.9, 5.1, -0.05, 1.3);
    }
    F.b('@th_mblime', c - 7.2, c + 7.2, 12.0, 12.9, 0, 1.8); F.b('@th_terra2', c - 7.4, c + 7.4, 12.6, 12.9, 0, 2.0);
    for (const [a, z] of [[0, c - 7.9], [c + 7.9, W]]) {
      const u = (a + z) / 2, ww = z - a;
      win(F, u, 1.4, 5.8, 8.2, 0, true, '@th_terra2', 0.3); for (const s of [-1, 1]) F.b('@th_win', u + s * 1.35 - 0.3, u + s * 1.35 + 0.3, 5.8, 8.0, 0, 0.06);
      win(F, u, 1.2, 9.4, 11.2, 0, false, '@th_terra2', 0.25);
      void ww;
    }
    for (const u of [0.35, c - 7.55, c + 7.55, W - 0.35]) { F.b('@th_terra2', u - 0.35, u + 0.35, 4.9, 11.4, 0, 0.3); F.b('@th_terra2', u - 0.45, u + 0.45, 11.4, 11.9, 0, 0.35); }
    F.b('@th_terra2', -0.15, W + 0.15, 12.0, 12.9, 0, 0.8);
    // balustrade, slate roof with end caps, dormers
    F.b('@th_mblime', -0.05, W + 0.05, 13.7, 13.9, 0, 0.5); for (let u = 0.2; u < W; u += 0.6) F.b('@th_iron', u - 0.09, u + 0.09, 12.9, 13.7, 0.1, 0.4);
    quad('@th_slate', [F.P(0, 12.9, 0.5), F.P(W, 12.9, 0.5), F.P(W, 17.5, -9), F.P(0, 17.5, -9)], F.P(c, 12, -6));
    tri('@th_slate', F.P(0, 12.9, 0.5), F.P(0, 12.9, -9), F.P(0, 17.5, -9), F.P(c, 12, -6)); tri('@th_slate', F.P(W, 12.9, 0.5), F.P(W, 12.9, -9), F.P(W, 17.5, -9), F.P(c, 12, -6));
    F.b('@th_mansard', 0, W, 12.9, 17.5, -9, -62); void ins;
    for (const u of [c - 6, c, c + 6]) { F.b('@th_mblime', u - 0.8, u + 0.8, 13.4, 15.4, -0.4, -2.4); F.b('@th_win', u - 0.5, u + 0.5, 13.7, 15.0, -0.38, -0.32); F.b('@th_slate', u - 1.0, u + 1.0, 15.4, 15.7, -0.2, -2.6); }
    // east marquee + lobby doors; west stage door
    marq(F, 20.5, W - 0.6, 'BOX OFFICE', 2.2);
    solid(l, 17.5); light({ type: 'point', pos: F.P(24, 3.2, 2.2), color: 0xffd8a0, intensity: 140, distance: 9 });
  }

  // =========== Golden/Jacobs-style pair (252 / 242 W 45th, south side; faces north): gold Roman brick over rusticated terracotta,
  // arcades on storeys 2-3, a tall narrower stage-house section, a Spanish-tile loggia over the western house ===========
  for (const l of lots.filter((o) => o.custom === 'golden_jacobs')) {
    const W = l.maxX - l.minX, F = mk(l.minZ, -1, l.minX, l.maxX), H = 24.0, J = 23.5;   // u=0 is the east end
    F.b('@th_gold', 0, W, 0, 13.2, 0, -31); F.b('@th_gold', 0, 7.0, 13.2, H, 0, -31);
    hl(F, '@th_goldline', 0, W, 4.9, 12.6, 0.45, 0.06, 0, 0.03); hl(F, '@th_goldline', 0, 7.0, 13.2, H, 0.45, 0.06, 0, 0.03);
    // rusticated terracotta ground storey over a granite water table; five pairs of doors under the Jacobs marquee (u=0 is the east end), the Golden lobby at the west end
    const gjGaps = [[10.4, 20.6, 3.7], [W - 12.4, W - 5.6, 3.7], [2.2, 3.9, 2.8]];
    rustBase(F, W, '@th_rtc', gjGaps, '@th_granite');
    F.b('@th_terra', -0.05, W + 0.05, 4.6, 4.9, 0, 0.35);
    leaves(F, 10.4, 20.6, 10, 3.6, true, 0.1, [2, 4, 6, 8]); leaves(F, W - 12.4, W - 5.6, 4, 3.6, true, 0.1); leaves(F, 2.2, 3.9, 1, 2.7, false, 0.1);
    // stage house (east): 5 sash windows on storeys 2-5
    for (let r = 0; r < 4; r++) for (let k = 0; k < 5; k++) win(F, 0.7 + k * 1.4, 1.0, 5.6 + r * 3.5, 7.5 + r * 3.5, 0, false, '@th_terra', 0.3);
    F.b('@th_terra', -0.1, 7.1, H - 0.1, H + 0.5, 0, 0.5);
    // arcades
    const arcade = (uc0, n, pitch, aw) => { for (let k = 0; k < n; k++) { const u = uc0 + k * pitch; win(F, u, aw, 5.6, 10.0, 0.02, true, '@th_terra', 0.45); if (k === 0) F.b('@th_terra2', u - pitch / 2 - 0.4, u - pitch / 2 + 0.4, 4.9, 11.3, 0, 0.35); F.b('@th_terra2', u + pitch / 2 - 0.4, u + pitch / 2 + 0.4, 4.9, 11.3, 0, 0.35); F.b('@th_terra2', u + pitch / 2 - 0.55, u + pitch / 2 + 0.55, 11.3, 11.8, 0, 0.4); }
      F.b('@th_terra', uc0 - pitch / 2, uc0 + (n - 0.5) * pitch, 7.9, 8.2, 0, 0.2); };
    arcade(7.0 + 1.6 + 0.45, 5, 3.0, 2.2);                                    // Jacobs: 5 arches
    const g0 = J + (W - J) / 2 - 3.6; arcade(g0, 3, 3.6, 2.6);                // Golden: 3 arches
    F.b('@th_terra', 7.0, J, 11.8, 12.1, 0, 0.3);
    // Golden loggia + tile hip roof
    { const u0 = J + 2.2, u1 = W - 2.2; F.b('@th_terra', u0 - 0.2, u1 + 0.2, 12.4, 13.0, 0, 0.7);
      for (let u = u0; u <= u1 + 0.01; u += (u1 - u0) / 5) F.b('@th_terra2', u - 0.15, u + 0.15, 13.0, 16.0, 0.05, 0.4);
      F.b('@th_gold', u0, u1, 13.2, 16.0, -0.4, -4); F.b('@th_win', u0 + 0.3, u1 - 0.3, 13.6, 15.6, -0.3, -0.4); F.b('@th_terra', u0 - 0.3, u1 + 0.3, 16.0, 16.6, -0.1, 0.9);
      quad('@th_tile', [F.P(u0 - 0.3, 16.6, 0.9), F.P(u1 + 0.3, 16.6, 0.9), F.P(u1 - 0.8, 18.8, -4), F.P(u0 + 0.8, 18.8, -4)], F.P((u0 + u1) / 2, 15, -2));
      F.b('@th_tile', u0 + 0.8, u1 - 0.8, 16.6, 18.8, -4, -4.2); }
    F.b('@th_terra', -0.1, W + 0.1, 12.6, 13.2, 0, 0.8);
    // marquees + doors
    marq(F, 10, 21, 'NOW PLAYING', 2.2); marq(F, W - 13, W - 5, 'THEATRE', 2.2);
    solid(l, 24); light({ type: 'point', pos: F.P(15, 3.2, 2.4), color: 0xffd8a0, intensity: 140, distance: 9 });
  }
  // compact lit sign (small atlas region, stretched over a quad): keeps the shared sign atlas from overflowing
  const mini = (text, w, hh, bg, fg, face = HEAVY) => region(w, hh, (c, cw, ch) => { c.fillStyle = bg; c.fillRect(0, 0, cw, ch); c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; fitText(c, text, '900', face, cw * 0.9, ch * 0.7); c.fillText(text, cw / 2, ch * 0.54); });
  // =========== Booth-style front (222 W 45th, south side) + Shubert Alley (x -121..-112 between 44th and 45th) ===========
  // Facts used (public record): white brick with terracotta, three arches under a marquee, sgraffito-style stucco bands, quoins with
  // capitals at both ends, a terracotta aedicule and octagonal panels, a curved corner at the alley. The alley is a ~9 m pedestrian
  // passage with a poster wall on the Shubert side and a glass-and-tile kiosk flanking each mouth. Generic signage only.
  for (const l of lots.filter((o) => o.custom === 'booth')) {
    const W = l.maxX - l.minX, F = mk(l.minZ, -1, l.minX, l.maxX), H = 23.2, R = 2.4, ca = (R + W) / 2;
    std('bthbrick', 0xb99d76, 0.92); std('bthbrick2', 0xb39772, 0.92); std('bthmortar', 0xa28f70, 0.95); std('bthstucco', 0xa09074, 0.95); std('bthlav', 0x877f96, 0.95); std('bthsgraf', 0x6c6280, 0.9); std('bthmotif', 0xb4b2bc, 0.9);
    std('bthterra', 0x94705a, 0.88); std('bthterra_d', 0x6e5446, 0.9); std('bthwater', 0x8a8578, 0.9); std('bthdoor', 0x1a1410, 0.6); std('kawn1', 0x2a5a5a, 0.8); std('kawn2', 0xc9bfa6, 0.85);
    std('alleygrey', 0x77736a, 0.9); std('alleyjoint', 0x55524b, 0.95);
    std('alleyedge', 0x65615a, 0.9); std('alleyrun', 0x8a7a62, 0.9); std('alleytile', 0x3a6a5a, 0.6); std('alleythr', 0x5a5750, 0.9);
    // body and the curved corner at the alley end; the ground storey is cut open at the three arches so they are real 0.7 m recesses
    const arches = [ca - 4.8, ca, ca + 4.8], gaps = arches.map((u) => [u - 1.6, u + 1.6]);
    F.b('@th_bthbrick', R, W, 4.6, H, 0, -31); F.b('@th_bthbrick', 0, R, 0, 4.4, 0, -31);
    { let a = R; for (const [g0, g1] of gaps) { F.b('@th_bthbrick', a, g0, 0, 4.6, 0, -31); F.b('@th_bthbrick', g0, g1, 0, 4.6, -0.7, -31); a = g1; } F.b('@th_bthbrick', a, W, 0, 4.6, 0, -31); }
    for (let k = 0; k < 4; k++) { const du = R - (k + 0.5) * R / 4, dd = -R + Math.sqrt(R * R - du * du); F.b('@th_bthbrick', k * R / 4, (k + 1) * R / 4, 4.4, H, dd, -31); }
    // brick coursing: mortar joints plus every second course a shade darker (English cross bond banding)
    for (let i = 0, y = 4.8; y < 17.0; y += 0.42, i++) { F.b('@th_bthmortar', R + 0.9, W - 0.9, y, y + 0.035, 0, 0.03); }
    // painted-stone water table and rusticated terracotta band, broken by the three arches
    const segs = [[R, arches[0] - 1.7], [arches[0] + 1.7, arches[1] - 1.7], [arches[1] + 1.7, arches[2] - 1.7], [arches[2] + 1.7, W]];
    for (const [a, z] of segs) {
      F.b('@th_bthwater', a, z, 0, 1.2, 0, 0.3); F.b('@th_bthwater', a, z, 1.2, 1.32, 0, 0.4); F.b('@th_bthterra', a, z, 1.32, 4.6, 0, 0.3);
      for (let y = 2.1, r = 0; y < 4.6; y += 0.9, r++) F.b('@th_bthmortar', a, z, y, y + 0.1, 0.3, 0.33);
      for (let y = 1.32, r = 0; y < 4.5; y += 0.9, r++) for (let u = a + 0.7 + (r % 2) * 0.7; u < z - 0.3; u += 1.4) F.b('@th_bthmortar', u, u + 0.08, y + 0.1, Math.min(y + 0.9, 4.6), 0.3, 0.33);
    }
    // the three arches: dark recessed exit doors, rusticated stepped voussoir rings, keystones, sgraffito lunettes
    for (const u of arches) {
      F.b('@th_bthwater', u - 1.7, u + 1.7, 0, 0.2, -0.7, 0.35);                                      // threshold step
      F.b('@th_bthterra', u - 1.7, u - 1.6, 0.2, 4.2, -0.7, 0.3); F.b('@th_bthterra', u + 1.6, u + 1.7, 0.2, 4.2, -0.7, 0.3);   // jambs
      F.b('@th_dark', u - 1.6, u + 1.6, 0.2, 4.2, -0.7, -0.69);
      F.b('@th_bthdoor', u - 1.5, u - 0.05, 0.2, 3.5, -0.7, -0.55); F.b('@th_bthdoor', u + 0.05, u + 1.5, 0.2, 3.5, -0.7, -0.55);   // paired leaves, closed
      F.b('@th_bronze', u - 0.05, u + 0.05, 0.2, 4.2, -0.7, -0.5);
      for (const y of [1.0, 2.0, 3.0]) F.b('@th_bronze', u - 1.5, u + 1.5, y, y + 0.08, -0.55, -0.5);
      for (const s of [-1, 1]) F.b('@th_bthmotif', s > 0 ? u + 0.4 : u - 1.1, s > 0 ? u + 1.1 : u - 0.4, 1.3, 2.4, -0.55, -0.5);   // a poster on each leaf
      F.b('@th_archglass', u - 1.5, u + 1.5, 3.5, 3.95, -0.7, -0.6);                                  // dim transom
      for (const s of [-1, 1]) for (const [a, b, y0] of [[1.15, 1.6, 3.5], [0.75, 1.15, 3.85], [0.35, 0.75, 4.05]]) F.b('@th_bthterra_d', s > 0 ? u + a : u - b, s > 0 ? u + b : u - a, y0, 4.2, -0.4, 0.3);   // stepped segmental head
      for (let k = 0; k < 10; k++) F.b(k % 2 ? '@th_bthterra_d' : '@th_bthterra', u - 1.7 + k * 0.34, u - 1.7 + (k + 1) * 0.34, 4.2, 4.8, 0, k % 2 ? 0.3 : 0.4);   // rusticated voussoirs
      F.b('@th_bthterra', u - 0.3, u + 0.3, 4.2, 5.4, 0, 0.55);                                         // keystone
      F.b('@th_bthsgraf', u - 1.5, u + 1.5, 5.4, 7.9, 0, 0.1); F.b('@th_bthsgraf', u - 1.2, u + 1.2, 7.9, 8.25, 0, 0.1); F.b('@th_bthsgraf', u - 0.8, u + 0.8, 8.25, 8.55, 0, 0.1);   // lunette
      F.b('@th_bthmotif', u - 0.5, u + 0.5, 6.2, 8.2, 0.1, 0.2); F.b('@th_bthmotif', u - 1.2, u - 0.9, 6.9, 7.8, 0.1, 0.17); F.b('@th_bthmotif', u + 0.9, u + 1.2, 6.9, 7.8, 0.1, 0.17);
    }
    // flanking poster boards with broken segmental pediments
    for (const u of [ca - 9.6, ca + 9.6]) {
      F.b('@th_bthwater', u - 1.4, u + 1.4, 1.32, 4.6, 0.3, 0.35); F.b('@th_win', u - 1.1, u + 1.1, 1.8, 4.3, 0.35, 0.39); F.b('@th_bthmotif', u - 0.75, u + 0.75, 2.2, 3.9, 0.39, 0.41);
      for (const s of [-1, 1]) { F.b('@th_bthterra', s > 0 ? u + 0.1 : u - 0.7, s > 0 ? u + 0.7 : u - 0.1, 4.6, 5.2, 0, 0.55); F.b('@th_bthterra', s > 0 ? u + 0.7 : u - 1.4, s > 0 ? u + 1.4 : u - 0.7, 4.6, 4.9, 0, 0.55); }
      F.b('@th_terra2', u - 0.15, u + 0.15, 4.6, 5.3, 0, 0.4);
    }
    // modern cantilevered marquee: spans the three arches only, partly hiding the arch heads, hung from tie rods
    F.b('metal_dark', ca - 6.4, ca + 6.4, 5.5, 6.3, 0, 1.5); F.b('metal_dark', ca - 6.4, ca + 6.4, 6.3, 6.5, 1.4, 1.5); F.b('metal_dark', ca - 6.4, ca - 6.3, 6.3, 6.5, 0, 1.5); F.b('metal_dark', ca + 6.3, ca + 6.4, 6.3, 6.5, 0, 1.5);
    F.b('@bulbs', ca - 6.2, ca + 6.2, 5.45, 5.5, 0.2, 1.4);
    { const R5 = mini('NOW PLAYING', 600, 30, '#fff6dc', '#16100a'); sign(R5, F.P(ca - 6.2, 5.6, 1.52), F.P(ca + 6.2, 5.6, 1.52), F.P(ca + 6.2, 6.2, 1.52), F.P(ca - 6.2, 6.2, 1.52), 2.4); }
    for (const s of [-5.5, 5.5]) for (let k = 0; k < 6; k++) F.b('@th_bronze', ca + s - 0.02, ca + s + 0.02, 6.5 + k * 0.4, 6.95 + k * 0.4, 1.4 - k * 0.23, 1.65 - k * 0.23);
    // stucco/sgraffito frame around the brick field (beige band, bead, side jambs), with generic metal lettering on the brick
    F.b('@th_bthlav', R + 0.9, W - 0.9, 8.6, 9.5, 0, 0.2); F.b('@th_bthlav', R + 0.9, W - 0.9, 17.2, 18.1, 0, 0.2);
    F.b('@th_bthlav', R + 0.9, R + 1.5, 9.5, 17.2, 0, 0.2); F.b('@th_bthlav', W - 1.5, W - 0.9, 9.5, 17.2, 0, 0.2);
    F.b('@th_bthterra', R + 1.5, W - 1.5, 9.44, 9.5, 0.2, 0.28); F.b('@th_bthterra', R + 1.5, W - 1.5, 17.2, 17.26, 0.2, 0.28);
    for (let u = R + 1.2; u < W - 1.5; u += 1.6) { F.b('@th_bthmotif', u, u + 0.5, 8.85, 9.25, 0.2, 0.24); F.b('@th_bthmotif', u + 0.3, u + 0.8, 17.45, 17.85, 0.2, 0.24); }   // foliate relief
    { const R6 = mini('THEATRE', 200, 36, '#b2a68e', '#2a2a2c', SANS); sign(R6, F.P(ca - 3.5, 10.4, 0.06), F.P(ca + 3.5, 10.4, 0.06), F.P(ca + 3.5, 11.7, 0.06), F.P(ca - 3.5, 11.7, 0.06), 1.1); }
    // terracotta quoins with Corinthian-style capitals and shields at both ends
    for (const [a, b] of [[R, R + 0.9], [W - 0.9, W]]) {
      let i = 0; for (let y = 5.0; y < 17.2; y += 1.1, i++) F.b('@th_bthterra', i % 2 ? a : a + (a === R ? 0 : 0.3), i % 2 ? b - (a === R ? 0.3 : 0) : b, y, y + 1.0, 0, i % 2 ? 0.4 : 0.32);
      F.b('@th_bthterra', a, b, 17.2, 17.6, 0, 0.45); F.b('@th_bthterra', a - 0.25, b + 0.25, 17.6, 17.95, 0, 0.55); F.b('@th_bthmotif', (a + b) / 2 - 0.18, (a + b) / 2 + 0.18, 17.25, 17.6, 0.45, 0.5);
    }
    // upper stucco wall: purple-grey sgraffito ground, light grotesques with swags, octagonal terracotta panels, central aedicule
    F.b('@th_bthsgraf', R + 0.9, W - 0.9, 18.1, 21.6, 0, 0.1);
    for (const o of [-11.2, -7.6, -3.6, 3.6, 7.6, 11.2]) { F.b('@th_bthterra', ca + o - 0.65, ca + o + 0.65, 18.9, 19.7, 0.1, 0.4); F.b('@th_bthterra', ca + o - 0.4, ca + o + 0.4, 18.5, 20.1, 0.1, 0.4); F.b('@th_bthterra_d', ca + o - 0.25, ca + o + 0.25, 18.8, 19.8, 0.4, 0.44); }
    for (const o of [-9.4, -5.6, 5.6, 9.4]) { F.b('@th_bthmotif', ca + o - 0.45, ca + o + 0.45, 18.5, 21.2, 0.1, 0.2); F.b('@th_bthmotif', ca + o - 0.9, ca + o + 0.9, 20.5, 20.75, 0.2, 0.26); F.b('@th_bthmotif', ca + o - 0.35, ca + o + 0.35, 18.5, 18.9, 0.2, 0.26); }
    for (const s of [-1, 1]) F.b('@th_bthterra', s > 0 ? ca + 1.05 : ca - 1.45, s > 0 ? ca + 1.45 : ca - 1.05, 18.1, 21.6, 0, 0.75);
    F.b('@th_bthterra', ca - 1.05, ca + 1.05, 18.1, 21.0, 0, 0.45); F.b('@th_bthterra', ca - 1.7, ca + 1.7, 21.0, 21.6, 0, 0.95); F.b('@th_terra2', ca - 0.5, ca + 0.5, 19.1, 20.5, 0.45, 0.7); F.b('@th_bthterra_d', ca - 0.25, ca + 0.25, 19.5, 20.1, 0.7, 0.74);
    for (const [a, b, y1] of [[0.1, 0.5, 23.3], [0.5, 0.9, 23.1], [0.9, 1.3, 22.95]]) for (const s of [-1, 1]) F.b('@th_bthterra', s > 0 ? ca + a : ca - b, s > 0 ? ca + b : ca - a, 22.7, y1, 0, 0.8);
    F.b('@th_terra2', ca - 0.15, ca + 0.15, 22.7, 23.4, 0.1, 0.5);
    // cornice with sheet-metal mask brackets and dentils (the old balustrade is gone)
    F.b('@th_bthlav', 0, W, 21.6, 21.9, 0, 0.1); F.b('@th_terra2', -0.1, W + 0.1, 21.9, 22.7, 0, 1.15);
    for (let u = 0.3; u < W - 0.3; u += 0.9) if (Math.abs(u + 0.15 - ca) > 1.9) F.b('@th_bthterra', u, u + 0.35, 20.9, 21.9, 0.1, 0.7);
    for (let u = 0.2; u < W - 0.2; u += 0.4) F.b('@th_terra2', u, u + 0.18, 21.65, 21.9, 0.1, 0.25);
    // curved-corner doorway under a canopy, window above with scroll consoles and a broken pediment
    F.b('@th_dark', 0.2, 2.2, 0.2, 3.9, 0, 0.1); F.b('@th_bthdoor', 0.3, 2.1, 0.3, 3.0, 0.1, 0.14); F.b('@th_dark', 0.3, 2.1, 3.0, 3.8, 0.1, 0.14); F.b('@th_bronze', 1.17, 1.23, 0.3, 3.0, 0.14, 0.18);
    F.b('metal_dark', 0, 2.6, 4.2, 4.6, -0.1, 1.8); F.b('@th_bthterra', 0, 2.4, 4.6, 5.2, 0, 0.4);
    win(F, 1.2, 1.0, 14.5, 17.0, -0.45, false, '@th_bthterra', 0.3); F.b('@th_bthterra', 0.4, 1.1, 17.4, 17.9, -0.5, 0.0); F.b('@th_bthterra', 1.3, 2.0, 17.4, 17.9, -0.5, 0.0);
    F.b('@th_bthterra', 0.35, 0.6, 13.9, 14.4, -0.45, 0.05); F.b('@th_bthterra', 1.8, 2.05, 13.9, 14.4, -0.45, 0.05);
    solid(l, H); light({ type: 'point', pos: F.P(ca, 3.2, 2.4), color: 0xffd8a0, intensity: 140, distance: 8 });

    // ---- alley face of the Booth (x = -121, facing east): auditorium z -31..-4 (brick, door, stucco band), stage house z -4..0 ----
    const X0 = l.maxX, X1 = X0 + 0.1, A = (key, y0, y1, za, zb, dx = 0.1) => box(key, X0, X0 + dx, y0, y1, za, zb);
    A('@th_bthlav', 18, 19, -31, -4); A('@th_bthsgraf', 19, 22, -31, -4);
    for (const z of [-26, -18, -10]) { A('@th_bthterra', 19.3, 20.7, z - 0.4, z + 0.4, 0.28); A('@th_bthterra_d', 19.55, 20.45, z - 0.25, z + 0.25, 0.32); }
    for (let i = 0, y = 4.0; y < 17.9; y += 0.42, i++) { A('@th_bthmortar', y, y + 0.035, -31, 0, 0.03); }   // brick coursing
    { let i = 0; for (let y = 5.0; y < 18; y += 1.1, i++) A('@th_bthterra', y, y + 1.0, -31, i % 2 ? -30.1 : -30.4, 0.2); }
    A('@th_dark', 0.2, 3.6, -29, -27.2, 0.12); A('@th_bthdoor', 0.3, 2.8, -28.8, -27.4, 0.16); A('@th_archglass', 2.8, 3.5, -28.8, -27.4, 0.16); A('@th_bronze', 0.3, 2.8, -28.15, -28.05, 0.19);
    A('@th_dark', 0.2, 3.2, -3.4, -1.6, 0.12); A('@th_winlit', 5.2, 7.0, -3.4, -1.6, 0.14);   // stage door and sign board
    for (let r = 0; r < 3; r++) for (const zc of [-3.0, -2.0, -1.0]) A(q() < 0.3 ? '@th_winlit' : '@th_win', 8.0 + 3.5 * r, 10.1 + 3.5 * r, zc - 0.32, zc + 0.32, 0.07);
    A('@th_bthterra', 19.2, 21.0, -2.5, -1.5, 0.14); A('@th_bthstucco', 22.0, 23.0, -4, 0, 0.1);
    void X1;

    // ---- Shubert Alley: paving, thresholds, kiosks, bollards, lamps, poster wall (world coordinates) ----
    const AX0 = -121, AX1 = -112, AC = (AX0 + AX1) / 2, ZN = -31, ZS = 31;
    box('@th_alleygrey', AX0, AX1, 0.15, 0.17, ZN, ZS);
    box('@th_alleyedge', AX0, AX0 + 0.5, 0.17, 0.18, ZN, ZS); box('@th_alleyedge', AX1 - 0.5, AX1, 0.17, 0.18, ZN, ZS);
    box('@th_alleyrun', AC - 0.6, AC + 0.6, 0.17, 0.18, ZN, ZS);
    for (let z = ZN + 4.4; z < ZS - 1; z += 4.4) box('@th_alleyjoint', AX0, AX1, 0.17, 0.175, z - 0.05, z + 0.05);
    box('@th_alleythr', AX0, AX1, 0.17, 0.23, ZN, ZN + 0.4); box('@th_alleythr', AX0, AX1, 0.17, 0.23, ZS - 0.4, ZS);
    // glass-and-tile kiosks flanking each mouth (two storeys): leave a 5.4 m opening that bollards then close to cars
    // shop front: lit interior with shelves and goods behind a framed glazing, striped awning, plain teal fascia (no lettering)
    const glaze = (b, wd) => {
      b('@th_winlit', 0.2, wd - 0.2, 1.2, 3.9, 0, 0.02); b('@th_glassb', 0.2, wd - 0.2, 3.5, 3.9, 0.02, 0.04);
      const prod = ['@th_bthterra', '@th_bthmotif', '@th_alleytile'];
      for (const [r, y] of [1.75, 2.5, 3.2].entries()) { b('@th_dark', 0.25, wd - 0.25, y, y + 0.06, 0.02, 0.1); for (let k = 0, n = Math.floor((wd - 0.6) / 0.42); k < n; k++) b(prod[(k + r) % 3], 0.3 + k * 0.42, 0.3 + k * 0.42 + 0.2, y + 0.06, y + 0.06 + 0.22 + ((k * 7 + r * 3) % 3) * 0.06, 0.03, 0.09); }
      b('@th_bthwater', 0.1, 0.2, 1.1, 4.0, 0, 0.08); b('@th_bthwater', wd - 0.2, wd - 0.1, 1.1, 4.0, 0, 0.08); b('@th_bthwater', 0.1, wd - 0.1, 3.9, 4.0, 0, 0.08);
      b('@th_bronze', wd / 2 - 0.03, wd / 2 + 0.03, 1.2, 3.9, 0.02, 0.1); b('@th_bthwater', 0.05, wd - 0.05, 1.0, 1.15, 0, 0.15);
      for (let k = 0; k * 0.3 < wd - 0.1; k++) { b(k % 2 ? '@th_kawn2' : '@th_kawn1', 0.05 + k * 0.3, Math.min(wd - 0.05, 0.35 + k * 0.3), 3.95, 4.2, 0, 0.9); b(k % 2 ? '@th_kawn2' : '@th_kawn1', 0.05 + k * 0.3, Math.min(wd - 0.05, 0.35 + k * 0.3), 3.75, 3.95, 0.82, 0.9); }
      b('@th_alleytile', 0, wd, 4.3, 4.9, 0, 0.06);
    };
    for (const [zf, dir] of [[ZN, -1], [ZS, 1]]) for (const [xl, xr, sx] of [[AX0, AX0 + 1.8, 1], [AX1 - 1.8, AX1, -1]]) {
      const K = mk(zf, dir, xl, xr), kw = 1.8, xin = sx > 0 ? xr : xl;
      K.b('@th_alleytile', 0, kw, 0, 1.0, 0, -2.4); K.b('@th_bthstucco', 0, kw, 1.0, 5.6, 0, -2.4); K.b('@th_bthwater', -0.05, kw + 0.05, 5.6, 6.4, 0.05, -2.45);
      glaze((key, u0, u1, y0, y1, d0, d1) => K.b(key, u0, u1, y0, y1, d0, d1), kw);
      glaze((key, u0, u1, y0, y1, d0, d1) => box(key, xin + sx * d0, xin + sx * d1, y0, y1, zf - dir * (0.1 + u0), zf - dir * (0.1 + u1)), 2.2);   // alley-facing side
      G.collision.addBox({ minX: xl, maxX: xr, minZ: Math.min(zf, zf - dir * 2.4), maxZ: Math.max(zf, zf - dir * 2.4), y0: 0, y1: 6.4, tag: 'building', ref: l });
    }
    for (const zb of [ZN + 0.8, ZS - 0.8]) for (const bx of [-118.9, -117.7, -116.5, -115.3, -114.1]) {
      box('metal_dark', bx - 0.09, bx + 0.09, 0, 0.9, zb - 0.09, zb + 0.09); box('@th_winlit', bx - 0.09, bx + 0.09, 0.9, 0.96, zb - 0.09, zb + 0.09);
      G.collision.addBox({ minX: bx - 0.1, maxX: bx + 0.1, minZ: zb - 0.1, maxZ: zb + 0.1, y0: 0, y1: 0.9, tag: 'prop', ref: l });
    }
    // lamps: globes on brackets along the Shubert-side wall, two real point lights for the whole passage
    for (const z of [-18, -6, 6, 18]) { box('metal_dark', AX0, AX0 + 0.35, 6.1, 6.2, z - 0.04, z + 0.04); box('@th_winlit', AX0 + 0.3, AX0 + 0.7, 6.05, 6.45, z - 0.2, z + 0.2); }
    for (const z of [-14, 14]) light({ type: 'point', pos: [AC, 4.5, z], color: 0xffd8a0, intensity: 90, distance: 14 });
    // poster wall: generic boards on the west wall (z -24..28), four board designs reused
    box('@th_dark', AX0, AX0 + 0.06, 1.2, 5.6, -24.5, -4.6); box('@th_dark', AX0, AX0 + 0.06, 1.2, 5.6, 0.6, 28.6);
    const posts = [['NOW PLAYING', '#d8c9a0', '#3a2a1e'], ['TICKETS', '#8a4a3a', '#f0e4c8'], ['THEATRE', '#3a6a70', '#f0e4c8'], ['BOX OFFICE', '#a08a48', '#241a10']].map(([t, bg, fg]) =>
      region(42, 60, (c, w, hh) => { c.fillStyle = bg; c.fillRect(0, 0, w, hh); c.strokeStyle = fg; c.lineWidth = 2; c.strokeRect(3, 3, w - 6, hh - 6); c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; const ws = t.split(' '); ws.forEach((s, i) => { fitText(c, s, '900', SANS, w * 0.82, hh * 0.2); c.fillText(s, w / 2, hh * (ws.length > 1 ? 0.38 + i * 0.24 : 0.5)); }); }));
    let pi = 0;
    for (let z = -23; z < 28; z += 2.8) { if (z > -4.6 && z < 0.6) continue; for (const [y0, y1] of [[1.3, 3.3], [3.5, 5.5]]) { const R4 = posts[(pi++ * 3 + Math.round(z)) & 3 & 3], zz0 = z - 0.65, zz1 = z + 0.65, xx = AX0 + 0.09; sign(R4, [xx, y0, zz1], [xx, y0, zz0], [xx, y1, zz0], [xx, y1, zz1], 1.3); } }
    // alley west wall above the poster band (Shubert side, z 0..28.6): coursing, string courses, pilasters, sash windows, a shield, a fire escape
    { const WA = (key, y0, y1, za, zb, dx) => box(key, AX0, AX0 + dx, y0, y1, za, zb);
      for (let i = 0, y = 5.8; y < 23; y += 0.42, i++) { WA('@th_bthmortar', y, y + 0.035, 0.2, 28.6, 0.03); }
      for (const [y0, y1] of [[7.9, 8.15], [12.4, 12.6], [16.9, 17.1], [21.5, 21.7]]) WA('@th_bthstucco', y0, y1, 0.2, 28.6, 0.14);
      WA('@th_bthstucco', 23.0, 23.5, 0.2, 28.6, 0.3); WA('@th_bthstucco', 23.5, 23.7, 0.2, 28.6, 0.22);
      for (const zc of [12.25, 7.75, 3.25]) { WA('@th_bthterra', 8.15, 21.5, zc - 0.25, zc + 0.25, 0.18); WA('@th_bthterra_d', 8.15, 8.45, zc - 0.32, zc + 0.32, 0.22); }
      for (const zc of [14.5, 10, 5.5]) for (const [r, y] of [10.1, 14.6, 19.1].entries()) { const lit = ((zc * 3 + r * 5) | 0) % 4 === 0; WA(lit ? '@th_winlit' : '@th_win', y, y + 2.2, zc - 0.7, zc + 0.7, 0.07); WA('@th_bthterra', y + 2.2, y + 2.35, zc - 0.85, zc + 0.85, 0.2); WA('@th_bthterra', y - 0.12, y, zc - 0.85, zc + 0.85, 0.2); WA('@th_bthmortar', y, y + 2.2, zc - 0.02, zc + 0.02, 0.1); }
      WA('@th_bthterra', 19.0, 20.2, 16.0, 17.0, 0.2); WA('@th_bthterra_d', 19.25, 19.95, 16.2, 16.8, 0.24); WA('@th_bthmotif', 19.4, 19.8, 16.35, 16.65, 0.27);   // terracotta shield, floor 5
      for (const y of [9.9, 14.4, 18.9]) { WA('metal_dark', y, y + 0.06, 8.4, 11.6, 0.9); WA('metal_dark', y + 0.9, y + 0.96, 8.4, 11.6, 0.9); for (const z of [8.4, 10, 11.6]) WA('metal_dark', y, y + 0.96, z - 0.03, z + 0.03, 0.9); }
      for (let f = 0; f < 2; f++) for (let k = 0; k < 7; k++) { const z = f % 2 ? 11.0 - k * 0.4 : 9.0 + k * 0.4; WA('metal_dark', 9.9 + f * 4.5 + k * 0.64, 9.9 + f * 4.5 + k * 0.64 + 0.06, z - 0.2, z + 0.2, 0.55); }
    }
  }
  // =========== Lambs Club Building-style front (128-132 W 44th, south side; faces north): six-storey Georgian palazzo, white marble ground storey with
  // two Doric entrances, recessed columned loggia, red Flemish-bond brick storeys with round-arched windows, modillion cornice, attic and
  // balustrade, quoins at both ends; the upper hotel floors sit back behind the balustrade. All plaques and panels are left blank. ===========
  for (const l of lots.filter((o) => o.custom === 'lambs')) {
    const W = l.maxX - l.minX, depth = l.maxZ - l.minZ, F = mk(l.minZ, -1, l.minX, l.maxX), P = W / 6, bay = (k) => (k + 0.5) * P, HB = 28.6, HT = 40.5;
    std('lbrick', 0x5a3a2c, 0.92); std('lmarble', 0x8a8478, 0.7); std('lterra', 0x908a78, 0.85); std('lbal', 0x8e8a7c, 0.85); std('lroof', 0x77706a, 0.9);
    F.b('@th_lbrick', 0, W, 0, 5.2, 0, -depth); F.b('@th_lbrick', 0, W, 5.2, 10.4, -0.8, -depth); F.b('@th_lbrick', 0, W, 10.4, HB, 0, -depth);
    // ground storey: marble plate on a water table, meander band, two Doric entrances (bays 1 and 4), small barred windows in the others
    F.b('@th_lmarble', 0, W, 1.0, 4.6, 0, 0.3); F.b('@th_lterra', -0.05, W + 0.05, 0, 1.0, 0, 0.4); F.b('@th_lterra', -0.05, W + 0.05, 1.0, 1.1, 0, 0.45);
    F.b('@th_lterra', -0.05, W + 0.05, 4.6, 5.0, 0, 0.45);
    for (let u = 0.4; u < W - 0.3; u += 0.8) F.b('@th_lroof', u, u + 0.4, 4.7, 4.9, 0.45, 0.5);   // meander (key-pattern) band
    for (const k of [1, 4]) {
      const u = bay(k);
      F.b('@th_dark', u - 0.95, u + 0.95, 0.4, 3.7, 0.3, 0.34); F.b('@th_winlit', u - 0.75, u + 0.75, 0.5, 3.5, 0.34, 0.37);
      F.b('@th_iron', u - 0.04, u + 0.04, 0.5, 3.5, 0.37, 0.42); F.b('@th_iron', u - 0.75, u + 0.75, 2.4, 2.46, 0.37, 0.42);
      for (const s of [-1, 1]) { F.b('@th_lterra', s > 0 ? u + 1.0 : u - 1.3, s > 0 ? u + 1.3 : u - 1.0, 0.4, 3.9, 0.3, 0.7); F.b('@th_lterra', s > 0 ? u + 0.95 : u - 1.35, s > 0 ? u + 1.35 : u - 0.95, 0.4, 0.6, 0.3, 0.75); }
      F.b('@th_lterra', u - 1.55, u + 1.55, 3.9, 4.5, 0.3, 0.75); F.b('@th_lterra', u - 1.65, u + 1.65, 4.5, 4.6, 0.3, 0.85);
    }
    for (const k of [0, 2, 3, 5]) { const u = bay(k); win(F, u, 1.5, 1.7, 3.7, 0.3, false, '@th_lterra', 0.25); for (let g = -0.6; g <= 0.61; g += 0.3) F.b('@th_iron', u + g - 0.02, u + g + 0.02, 1.7, 3.7, 0.37, 0.41); }
    // 2nd storey: recessed loggia with free columns, pilasters, French windows and wrought-iron balconies
    F.b('@th_lterra', -0.05, W + 0.05, 5.0, 5.2, 0, 0.5);
    for (let k = 0; k < 6; k++) {
      const u = bay(k); F.b('@th_dark', u - 1.2, u + 1.2, 5.2, 10.2, -0.82, -0.8); win(F, u, 1.5, 5.5, 9.5, -0.8, false, null, 0.35);
      F.b('@th_iron', u - 1.5, u + 1.5, 5.45, 5.5, 0.3, 0.34); F.b('@th_iron', u - 1.5, u + 1.5, 6.4, 6.46, 0.3, 0.34);
      for (let g = -1.4; g <= 1.41; g += 0.35) F.b('@th_iron', u + g - 0.02, u + g + 0.02, 5.5, 6.4, 0.3, 0.34);
    }
    for (let k = 0; k <= 6; k++) { const u = k * P; F.b('@th_lterra', Math.max(0, u - 0.25), Math.min(W, u + 0.25), 5.2, 10.4, 0, 0.45); }
    F.b('@th_lterra', -0.05, W + 0.05, 10.2, 11.4, 0, 0.35);
    for (let u = 0.5; u < W - 0.3; u += 1.0) F.b('@th_lbal', u, u + 0.4, 10.5, 11.2, 0.35, 0.4);   // foliate frieze
    // 3rd storey: red brick with round-arched windows, terracotta keystones and imposts
    for (let k = 0; k < 6; k++) {
      const u = bay(k); win(F, u, 1.6, 11.9, 14.2, 0, true, '@th_lterra', 0.3);
      F.b('@th_lterra', u - 0.2, u + 0.2, 15.0, 15.4, 0, 0.35);
      for (const s of [-1, 1]) F.b('@th_lterra', u + s * 0.8 - 0.2, u + s * 0.8 + 0.2, 14.2, 14.4, 0, 0.3);
    }
    F.b('@th_lterra', -0.05, W + 0.05, 15.4, 15.8, 0, 0.3);
    F.b('@th_lterra', P * 2 - 0.9, P * 2 + 0.9, 16.2, 17.8, 0, 0.18); F.b('@th_dark', P * 2 - 0.65, P * 2 + 0.65, 16.4, 17.6, 0.18, 0.2);   // blank plaque and cartouche
    // 4th storey: flat terracotta lintels with keystones; 5th: six plain windows
    for (let k = 0; k < 6; k++) {
      const u = bay(k); win(F, u, 1.5, 16.5, 18.6, 0, false, '@th_lterra', 0.3);
      F.b('@th_lterra', u - 0.95, u + 0.95, 18.6, 18.95, 0, 0.3); F.b('@th_lterra', u - 0.2, u + 0.2, 18.6, 19.15, 0, 0.36);
      win(F, u, 1.5, 20.2, 22.2, 0, false, '@th_lterra', 0.3);
    }
    F.b('@th_lterra', -0.05, W + 0.05, 19.2, 19.6, 0, 0.3);
    // projecting modillion cornice, attic with small windows, stone balustrade
    F.b('@th_lbal', -0.1, W + 0.1, 23.5, 24.4, 0, 1.2); for (let u = 0.2; u < W - 0.1; u += 0.55) F.b('@th_lbal', u, u + 0.28, 22.8, 23.5, 0, 0.75);
    for (let k = 0; k < 6; k++) win(F, bay(k), 1.0, 25.4, 26.9, 0, false, '@th_lterra', 0.25);
    F.b('@th_lbal', -0.05, W + 0.05, 27.6, 27.9, 0, 0.45); F.b('@th_lbal', -0.05, W + 0.05, 28.4, 28.6, 0, 0.45);
    for (let u = 0.3; u < W - 0.1; u += 0.5) F.b('@th_lbal', u, u + 0.2, 27.9, 28.4, 0.05, 0.3);
    for (const s of [0, 1]) for (let y = 5.0, i = 0; y < 22.8; y += 0.75, i++) { const w = i % 2 ? 0.6 : 1.0; F.b('@th_lterra', s ? W - w : 0, s ? W : w, y, y + 0.7, 0, 0.15); }   // quoins
    // the upper hotel floors, set back 9 m behind the balustrade
    F.b('@th_lroof', 0, W, HB, HT, -9, -depth); F.b('@th_lbal', 0, W, HT, HT + 0.4, -8.8, -depth + 0.2);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) { const u = bay(k); F.b(q() < 0.3 ? '@th_winlit' : '@th_win', u - 0.8, u + 0.8, 29.6 + r * 2.95, 31.8 + r * 2.95, -8.94, -9 + 0.0 + 0.0); }
    solid(l, HT); light({ type: 'point', pos: F.P(W / 2, 3.4, 2.0), color: 0xffdca8, intensity: 140, distance: 8 });
  }

  // =========== Hudson-style front (139-141 W 44th, north side; faces south): 1903 Beaux-Arts, four storeys by five bays, tan brick and limestone: rusticated
  // ground storey with deep door recesses and bull's-eyes, a three-bay pavilion with a marquee, double-height pilasters, French windows with iron balconies and
  // pediments, name tablet (blank), modillion cornice, quoined top storey, denticulated cornice, balustrade with piers and a blank cartouche. No names anywhere. ===========
  for (const l of lots.filter((o) => o.custom === 'hudson')) {
    const W = l.maxX - l.minX, depth = l.maxZ - l.minZ, F = mk(l.maxZ, +1, l.minX, l.maxX), HB = 16.0, HT = 16.9;
    std('hdbuff', 0xa68e62, 0.92); std('hdlime', 0xa09578, 0.85); std('hdtrim', 0xada284, 0.85); std('hdgran', 0x3a3c3f, 0.6); std('hdrod', 0x1c1e1c, 0.5); std('hdgreen', 0x143a24, 0.45, { metalness: 0.35 }); std('hdcream', 0xe8dcb8, 0.8); lit('hdbulb', 0xffc060, 1.6, 0xfff0c8); lit('hdglass', 0xffb060, 0.5, 0x2a1c10);
    const T = '@th_hdtrim', B = '@th_hdbuff', IR = '@th_iron', SK = W / 13;   // SK: scale of the survey measures (13.0 m frontage)
    const u = (x) => x * SK;
    F.b(B, 0, W, 0, HB, 0, -depth);
    // ground storey
    rustBase(F, W, '@th_hdlime', [[u(0.3), u(2.1), 3.0], [u(2.55), u(10.45), 4.6], [u(10.9), u(12.7), 3.0]], '@th_hdgran');
    for (const [a, z, uc] of [[0.4, 2.0, 1.2], [11.0, 12.6, 11.8]]) {
      leaves(F, u(a), u(z), 2, 2.9, false, 0.15);
      F.b(T, u(a) - 0.3, u(z) + 0.3, 2.9, 3.2, 0, 0.5); for (const e of [a - 0.15, z - 0.05]) F.b(T, u(e), u(e) + 0.2, 2.5, 2.9, 0.1, 0.4);   // bracketed cornice
      F.b(T, u(uc) - 0.6, u(uc) + 0.6, 3.5, 4.5, 0, 0.1); disc(F, u(uc), 4.0, 0.45, 0.1, '@th_win');                                           // bull's-eye
    }
    F.b('@th_dark', u(2.5), u(10.6), 0.1, 3.7, 0, 0.15); leaves(F, u(2.7), u(10.3), 6, 3.6, false, 0.15, [2, 4]);
    for (let i = 0; i < 6; i++) F.b('@th_hdglass', u(2.7) + (i + 0.2) * (u(7.6) / 6), u(2.7) + (i + 0.8) * (u(7.6) / 6), 1.0, 2.6, 0.2, 0.22);
    F.b(T, u(2.45), u(10.55), 3.6, 4.6, 0, 0.2); F.b('@th_win', u(5.4), u(7.6), 3.75, 4.45, 0.2, 0.26); disc(F, u(6.5), 4.1, 0.3, 0.2, '@th_winlit');
    // belt course with dentils
    F.b(T, -0.05, W + 0.05, 4.6, 4.95, 0, 0.45); for (let x = 0.2; x < W - 0.1; x += 0.5) F.b(T, x, x + 0.25, 4.45, 4.6, 0.3, 0.45);
    // pavilion: the centre three bays project a little; four double-height pilasters with capitals
    F.b(B, u(2.45), u(10.55), 4.95, 12.4, 0, 0.3);
    for (const x of [2.4, 5.2, 7.7, 10.4]) { F.b(T, u(x) - 0.2, u(x) + 0.2, 5.0, 12.2, 0, 0.45); F.b(T, u(x) - 0.3, u(x) + 0.3, 11.6, 12.4, 0, 0.5); F.b(T, u(x) - 0.28, u(x) + 0.28, 4.95, 5.2, 0, 0.5); }
    // 2nd storey: French doors, iron balconies, pediments
    for (const x of [4.0, 6.5, 9.0]) {
      win(F, u(x), 1.5 * SK, 5.4, 8.0, 0.3, false, T, 0.08);
      F.b(IR, u(x) - 0.85, u(x) + 0.85, 5.4, 5.48, 0.3, 0.62); F.b(IR, u(x) - 0.85, u(x) + 0.85, 6.1, 6.16, 0.55, 0.62);
      for (let g = -0.8; g <= 0.81; g += 0.27) F.b(IR, u(x) + g - 0.02, u(x) + g + 0.02, 5.48, 6.1, 0.55, 0.6);
      const big = x === 6.5, ps = big ? 4 : 3, pw = (big ? 1.2 : 1.05);
      for (let k = 0; k < ps; k++) { const hw = pw * Math.cos((k + 0.5) / ps * Math.PI / 2 * 0.95); F.b(T, u(x) - hw, u(x) + hw, 8.15 + k * 0.28, 8.15 + (k + 1) * 0.28, 0.2, 0.55); }
      if (big) F.b(T, u(x) - 0.25, u(x) + 0.25, 9.3, 9.9, 0.2, 0.5);
    }
    for (const x of [1.2, 11.7]) win(F, u(x), 1.1, 5.3, 7.6, 0.15, false, T, 0.1);
    // 3rd storey: smaller windows on corbelled sills, string course with keys, blank name tablet, modillion cornice
    for (const x of [1.2, 4.0, 6.5, 9.0, 11.7]) { win(F, u(x), 1.1, 9.4, 11.2, x === 1.2 || x === 11.7 ? 0.1 : 0.3, false, T, 0.1); F.b(T, u(x) - 0.45, u(x) + 0.45, 9.0, 9.2, 0.1, 0.45); F.b(T, u(x) - 0.12, u(x) + 0.12, 11.3, 11.6, 0.1, 0.4); }
    F.b(T, -0.05, W + 0.05, 11.55, 11.8, 0, 0.45);
    F.b(T, u(4.9), u(8.1), 11.8, 12.4, 0, 0.3); F.b('@th_dark', u(5.1), u(7.9), 11.9, 12.3, 0.3, 0.33);
    F.b(T, -0.1, W + 0.1, 12.4, 12.9, 0, 0.75); for (let x = 0.2; x < W - 0.15; x += 0.45) F.b(T, x, x + 0.22, 12.0, 12.4, 0, 0.55);
    // 4th storey: sash windows, quoins flanking the middle three, then the denticulated cornice
    for (const x of [1.2, 4.0, 6.5, 9.0, 11.7]) win(F, u(x), 1.0, 13.1, 14.6, 0.1, false, T, 0.1);
    for (const x of [2.65, 5.25, 7.75, 10.35]) for (let y = 13.0, i = 0; y < 14.6; y += 0.4, i++) F.b(T, u(x) - (i % 2 ? 0.14 : 0.24), u(x) + (i % 2 ? 0.14 : 0.24), y, y + 0.36, 0, 0.14);
    F.b(T, -0.1, W + 0.1, 15.2, 15.7, 0, 0.8); for (let x = 0.15; x < W - 0.1; x += 0.4) F.b(T, x, x + 0.2, 14.9, 15.2, 0, 0.5);
    F.b(T, -0.15, W + 0.15, 15.7, 16.0, 0, 0.85);
    // parapet: balustrade, piers over the outer bays, blank centre cartouche
    for (let x = 0.5; x < W - 0.3; x += 0.34) F.b(T, x, x + 0.14, 16.0, 16.7, 0.25, 0.4);
    F.b(T, 0, W, 16.7, 16.9, 0.2, 0.5);
    for (const x of [1.2, 11.7]) F.b(T, u(x) - 0.4, u(x) + 0.4, 16.0, 17.1, 0.15, 0.55);
    F.b(T, u(5.15), u(7.85), 16.7, 17.7, 0.2, 0.32); F.b('@th_dark', u(5.5), u(7.5), 16.9, 17.5, 0.32, 0.35);
    // marquee on tie rods: blank fascia, bulbs under it, no text
    F.b('@th_hdgreen', u(1.1), u(12.7), 3.7, 4.8, 0, 2.7); F.b('@bulbs', u(1.3), u(12.5), 3.65, 3.7, 0.2, 2.5);
    F.b('@th_hdgreen', u(1.0), u(12.8), 4.8, 4.95, -0.05, 2.78);
    for (let x = u(1.2); x < u(12.6); x += 0.5) F.b('@th_hdgreen', x, x + 0.25, 4.95, 5.15, 2.5, 2.7);
    for (let x = u(1.3); x < u(12.5); x += 0.45) for (const y of [4.02, 4.42]) F.b('@th_hdbulb', x, x + 0.16, y, y + 0.16, 2.7, 2.76);
    F.b('@th_hdcream', u(5.1), u(7.9), 3.9, 4.6, 2.7, 2.77);
    for (const x of [2.4, 5.2, 7.7, 10.4]) for (let k = 0; k < 4; k++) F.b(IR, u(x) - 0.03, u(x) + 0.03, 4.8 + k * 1.2, 5.4 + k * 1.2, 2.45 - k * 0.7, 2.5 - k * 0.7 + 0.06);
    solid(l, HT); light({ type: 'point', pos: F.P(W / 2, 3.4, 2.2), color: 0xffd8a0, intensity: 120, distance: 8 });
  }

  // =========== Belasco-style front (111 W 44th, north side; faces south): 1907 neo-Georgian, red Flemish-bond brick with white terracotta: granite water
  // table and burnt-brick ground storey, a steel canopy over the entrances, a meander frieze, three centre bays between Ionic pilasters (tripartite windows,
  // round-arched windows, modillion cornice, brick pediment with an oval window), plain burnt-brick pavilions, an office wing at the west and an apartment storey
  // over the east pavilion (Palladian windows, quoins), a tall plain stage house behind. Panels blank, no names. Sizes are estimates from photographs. ===========
  for (const l of lots.filter((o) => o.custom === 'belasco')) {
    const W = l.maxX - l.minX, depth = l.maxZ - l.minZ, F = mk(l.maxZ, +1, l.minX, l.maxX), BW = 32.0, a0 = (W - BW) / 2, HB = 17.4, HU = 21.8, HT = 25.5, FD = 12;
    std('bbrick', 0x683c30, 0.92); std('bdbrick', 0x4e2e25, 0.95); std('btrim', 0xa09b88, 0.85); std('bgran', 0x3a3c3f, 0.6); std('bcan', 0x2a2c2a, 0.5, { metalness: 0.3 });
    std('bwood', 0x3a2a1e, 0.8); lit('bbulb', 0xffe2a8, 1.6, 0xfff0c8);
    const T = '@th_btrim', B = '@th_bbrick', D = '@th_bdbrick', IR = '@th_iron', x = (v) => a0 + v;
    const dent = (u0, u1, y, h = 0.25, d1 = 0.2) => { for (let u = u0; u < u1 - 0.2; u += 0.4) F.b(T, u, u + 0.2, y, y + h, 0, d1); };
    const egg = (u0, u1, y) => { F.b(T, u0, u1, y, y + 0.25, 0, 0.2); for (let u = u0 + 0.1; u < u1 - 0.3; u += 0.3) F.b('@th_dark', u, u + 0.12, y + 0.06, y + 0.19, 0.2, 0.23); };
    const cap = (u0, u1, y, d0, d1) => F.b('@th_dark', u0, u1, y, y + 0.12, d0, d1);
    const tri3 = (c, y0, y1, w = 0.7, gap = 0.95) => { for (const k of [-1, 0, 1]) F.b(q() < 0.25 ? '@th_winlit' : '@th_win', c + k * gap - w / 2, c + k * gap + w / 2, y0, y1, 0.04, 0.1); F.b(T, c - 1.6, c + 1.6, y0 - 0.2, y0, 0, 0.3); F.b(T, c - 1.5, c - 0.5 * gap - w * 0.5 - 0.02, y0 - 0.05, y1 + 0.05, 0, 0.12); F.b(T, c + 1.5 - (1.5 - 0.5 * gap - w * 0.5 - 0.02), c + 1.5, y0 - 0.05, y1 + 0.05, 0, 0.12); for (const m of [-0.5, 0.5]) F.b(T, c + m * gap - 0.05, c + m * gap + 0.05, y0, y1, 0, 0.12); F.b(T, c - 1.6, c + 1.6, y1, y1 + 0.4, 0, 0.22); for (const k of [-1, 0, 1]) F.b(T, c + k * gap - 0.4, c + k * gap + 0.4, y1 + 0.05, y1 + 0.35, 0.22, 0.26); dent(c - 1.6, c + 1.6, y1 + 0.4, 0.22, 0.24); };
    const ionic = (c, y0, y1, w = 0.9) => { F.b(T, c - w / 2 - 0.08, c + w / 2 + 0.08, y0, y0 + 0.3, 0, 0.34); F.b(T, c - w / 2, c + w / 2, y0 + 0.3, y1 - 0.55, 0, 0.3); F.b(T, c - w / 2 - 0.12, c + w / 2 + 0.12, y1 - 0.55, y1 - 0.3, 0, 0.4); F.b(T, c - w / 2 - 0.2, c + w / 2 + 0.2, y1 - 0.3, y1, 0, 0.44); };
    const quoins = (e, side, y0, y1) => { for (let y = y0, i = 0; y < y1 - 0.4; y += 0.75, i++) { const w = i % 2 ? 0.6 : 1.0; F.b(T, side ? e - w : e, side ? e : e + w, y, y + 0.7, 0, 0.12); } };
    const pall = (c, y0, y1, w = 1.2) => { win(F, c, w, y0, y1, 0.05, true, T, 0.25); for (const s of [-1, 1]) { const cs = c + s * (w / 2 + 0.75); F.b(q() < 0.25 ? '@th_winlit' : '@th_win', cs - 0.3, cs + 0.3, y0, y1 - 0.1, 0.05, 0.11); F.b(T, cs - 0.4, cs + 0.4, y1 - 0.1, y1 + 0.1, 0, 0.2); F.b(T, cs + s * 0.4, cs + s * 0.4 + s * 0.22, y0, y1 + 0.1, 0, 0.2); } F.b(T, c - 0.2, c + 0.2, y1 + 0.84, y1 + 1.2, 0, 0.28); };
    // massing: front shell, office wing, east pavilion + apartment, stage house
    F.b(B, x(0), x(32), 0, HB, 0, -FD); F.b(B, x(0), x(7), HB, HU, 0, -FD); F.b(B, x(26), x(32), HB, HU, 0, -FD); F.b(B, x(0), x(32), 0, HT, -FD, -depth);
    cap(x(7), x(10.6), HB, 0, -FD); cap(x(0), x(7), HU, 0, -FD); cap(x(26), x(32), HU, 0, -FD); cap(x(0), x(32), HT, -FD, -depth);
    // ground storey: granite water table, burnt brick, plain burnt-brick pavilions above
    F.b('@th_bgran', x(0), x(32), 0, 0.9, 0, 0.18); F.b(D, x(0), x(32), 0.9, 5.4, 0, 0.1);
    F.b(D, x(7), x(10.6), 6.2, HB, 0, 0.06); F.b(D, x(25), x(32), 6.2, HB, 0, 0.06);
    // meander (Greek key) frieze and egg-and-dart band across the whole front
    F.b(T, x(0), x(32), 5.4, 5.6, 0, 0.3); F.b('@th_dark', x(0), x(32), 5.6, 6.05, 0, 0.12);
    for (let u = x(0) + 0.1, i = 0; u < x(32) - 0.3; u += 0.4, i++) { F.b(T, u, u + 0.18, 5.65, 6.0, 0.1, 0.16); if (i % 2) F.b(T, u + 0.18, u + 0.36, 5.65, 5.8, 0.1, 0.16); else F.b(T, u + 0.18, u + 0.36, 5.85, 6.0, 0.1, 0.16); }
    F.b(T, x(0), x(32), 6.05, 6.25, 0, 0.35); for (let u = x(0) + 0.2; u < x(32) - 0.2; u += 0.6) F.b(T, u, u + 0.25, 5.88, 6.05, 0.1, 0.3);
    // west entrance: two-step stoop, two pairs of doors, Doric pilasters and entablature, iron railing
    F.b('@th_bgran', x(0.7), x(5.9), 0, 0.3, 0, 1.6); F.b('@th_bgran', x(1.0), x(5.6), 0.3, 0.6, 0, 0.9);
    leaves(F, x(1.4), x(5.2), 4, 3.5, false, 0.15, [2]); F.b(T, x(1.0), x(5.6), 3.75, 4.3, 0, 0.4); F.b(T, x(1.0), x(1.3), 0.6, 3.75, 0, 0.3); F.b(T, x(5.3), x(5.6), 0.6, 3.75, 0, 0.3);
    for (const u of [0.7, 5.9]) F.b(IR, x(u) - 0.03, x(u) + 0.03, 0.3, 1.3, 0.1, 1.5);
    for (let z = 0.1; z < 1.5; z += 0.4) { F.b(IR, x(0.7) - 0.03, x(0.7) + 0.03, 0.3, 1.2, z, z + 0.05); F.b(IR, x(5.9) - 0.03, x(5.9) + 0.03, 0.3, 1.2, z, z + 0.05); }
    for (let u = 0.1; u < a0; u += 0.25) F.b(IR, u, u + 0.04, 0.2, 2.6, 0.0, 0.05);   // gate at the west alley mouth
    // centre entrances: four pairs of doors between Tuscan pilasters under an entablature, display boards either side
    leaves(F, x(11.5), x(24.0), 8, 3.5, false, 0.15, [2, 4, 6]); F.b(T, x(11.2), x(24.3), 3.75, 4.3, 0, 0.4);
    for (const [u0, u1] of [[x(8.9), x(11.0)], [x(24.6), x(26.7)]]) { F.b('@th_bwood', u0, u1, 1.0, 3.2, 0.08, 0.18); F.b(T, u0 - 0.1, u1 + 0.1, 0.9, 1.0, 0, 0.22); F.b(T, u0 - 0.1, u1 + 0.1, 3.2, 3.3, 0, 0.22); }
    // east entrance: three-step stoop, one pair of doors
    F.b('@th_bgran', x(27.0), x(30.0), 0, 0.25, 0, 1.5); F.b('@th_bgran', x(27.2), x(29.8), 0.25, 0.5, 0, 1.0); F.b('@th_bgran', x(27.4), x(29.6), 0.5, 0.75, 0, 0.5);
    leaves(F, x(27.7), x(29.3), 2, 3.3, false, 0.15); F.b(T, x(27.3), x(29.7), 3.55, 4.0, 0, 0.35);
    // steel canopy with blank fascia, three small gabled projections and bulbs underneath
    F.b('@th_bcan', x(9.0), x(31.0), 4.4, 5.2, 0, 2.4); F.b('@bulbs', x(9.2), x(30.8), 4.35, 4.4, 0.2, 2.2);
    for (const c of [13.8, 17.7, 21.6]) for (let k = 0; k < 3; k++) F.b('@th_bcan', x(c) - 1.5 + k * 0.5, x(c) + 1.5 - k * 0.5, 5.2 + k * 0.22, 5.42 + k * 0.22, 0.1, 2.3);
    for (const u of [9.2, 20.0, 30.8]) F.b(IR, x(u) - 0.03, x(u) + 0.03, 4.4, 5.2, 2.35, 2.4);
    // centre bays: six Ionic pilasters, tripartite windows below round-arched windows, blank eared panels
    for (const c of [11.1, 15.5, 19.9, 24.3]) ionic(x(c), 6.2, 15.2);
    for (const c of [12.2, 23.2]) ionic(x(c), 6.2, 15.2, 0.6);
    for (const c of [13.8, 17.7, 21.6]) {
      tri3(x(c), 7.0, 9.4);
      win(F, x(c), 1.6, 10.9, 12.9, 0.05, true, T, 0.25); F.b(T, x(c) - 0.28, x(c) + 0.28, 13.85, 14.3, 0, 0.3);
      F.b(T, x(c) - 0.7, x(c) + 0.7, 14.4, 15.0, 0, 0.22); F.b('@th_dark', x(c) - 0.5, x(c) + 0.5, 14.5, 14.9, 0.22, 0.25);
      F.b('@th_dark', x(c) - 0.5, x(c) + 0.5, 13.2, 13.5, 0.04, 0.07);   // fanlight spring
    }
    // entablature: architrave, frieze, dentils, modillion cornice; returns on both side walls
    F.b(T, x(10.4), x(25.2), 15.2, 15.5, 0, 0.35); F.b(T, x(10.4), x(25.2), 15.5, 16.3, 0, 0.25); dent(x(10.4), x(25.2), 16.3, 0.3, 0.45);
    F.b(T, x(10.3), x(25.3), 16.6, 17.4, 0, 0.95); for (let u = x(10.4); u < x(25.2); u += 0.5) F.b(T, u, u + 0.25, 16.6, 17.0, 0.4, 0.95);
    F.b(T, x(0) - 0.12, x(0), 16.4, 17.4, 0.1, -FD); F.b(T, x(32), x(32) + 0.12, 16.4, 17.4, 0.1, -FD);
    F.b(T, x(0), x(10.4), 17.0, 17.4, 0, 0.3); F.b(T, x(25.2), x(32), 17.0, 17.4, 0, 0.3);
    // brick pediment with raking trim and an oval window
    for (let k = 0; k < 6; k++) { const hw = 7.2 * (1 - k / 6.3); F.b(B, x(17.8) - hw, x(17.8) + hw, 17.4 + k * 0.5, 17.9 + k * 0.5, 0, 0.3); F.b(T, x(17.8) - hw - 0.1, x(17.8) - hw + 0.55, 17.4 + k * 0.5, 17.9 + k * 0.5, 0, 0.5); F.b(T, x(17.8) + hw - 0.55, x(17.8) + hw + 0.1, 17.4 + k * 0.5, 17.9 + k * 0.5, 0, 0.5); }
    F.b(T, x(17.8) - 0.9, x(17.8) + 0.9, 17.9, 19.3, 0.3, 0.34); disc(F, x(17.8), 18.6, 0.55, 0.34, '@th_win'); F.b(T, x(17.8) - 0.15, x(17.8) + 0.15, 19.3, 19.7, 0.3, 0.4); F.b(T, x(17.8) - 0.15, x(17.8) + 0.15, 17.55, 17.9, 0.3, 0.4);
    // office wing (west): quoins, tripartite window, Palladian window with Ionic pilasters, three arched windows between Ionic pilasters, frieze and egg-and-dart
    quoins(x(0), 0, 5.0, 21.5); quoins(x(7), 1, 5.0, 21.5);
    tri3(x(3.5), 7.0, 9.4); pall(x(3.5), 11.0, 13.0); for (const s of [-1, 1]) ionic(x(3.5) + s * 2.75, 10.6, 14.8, 0.45); F.b(T, x(0.8), x(6.2), 15.0, 15.3, 0, 0.3); F.b(T, x(0.8), x(6.2), 15.3, 16.6, 0, 0.1);
    for (const c of [1.9, 3.5, 5.1]) { win(F, x(c), 0.8, 18.2, 19.7, 0.05, true, T, 0.25); }
    for (const c of [2.7, 4.3]) ionic(x(c), 17.6, 20.8, 0.3);
    F.b(T, x(0.4), x(6.6), 20.8, 21.2, 0, 0.2); egg(x(0.4), x(6.6), 21.2); F.b(T, x(0), x(7), 21.5, 21.8, 0, 0.3);
    // apartment storey over the east pavilion: quoins, Palladian window, egg-and-dart, parapet
    quoins(x(26), 0, HB, 21.5); quoins(x(32), 1, 5.0, 21.5); pall(x(29), 18.2, 20.0, 1.0); egg(x(26.6), x(31.4), 21.2); F.b(T, x(26), x(32), 21.5, 21.8, 0, 0.3);
    light({ type: 'point', pos: F.P(W / 2, 3.4, 2.4), color: 0xffd8a0, intensity: 120, distance: 8 }); solid(l, HT);
  }

  // =========== Lyceum-style front (149-157 W 45th, north side; faces south): 1903 Beaux-Arts, grey limestone: a rusticated ground storey with three arched
  // doorways under a wavy iron-and-glass marquee, a colonnade of three bays (pair, single, single, pair of banded fluted columns with foliate capitals) with
  // arched French windows, a frieze with six blank stone faces, modillion cornice, balustrade, two plain outer pavilions, a slate mansard with three
  // pedimented dormers and six ovals, and a plain tan-brick stage house behind. No names anywhere. Sizes are estimates from photographs. ===========
  for (const l of lots.filter((o) => o.custom === 'lyceum')) {
    const W = l.maxX - l.minX, depth = l.maxZ - l.minZ, F = mk(l.maxZ, +1, l.minX, l.maxX), HB = 17.9, HT = 26.5, FD = 11;
    std('lyw', 0x8a8b84, 0.88); std('lyt', 0x999890, 0.85); std('lycol', 0x9f9d92, 0.85); std('lyr', 0x7c7c74, 0.9); std('lygr', 0x4a4944, 0.9);
    std('lyslate', 0x2e2c3a, 0.7); std('lyfas', 0x2c3a30, 0.45, { metalness: 0.35 }); std('lybrick', 0xa68e62, 0.92);
    const WL = '@th_lyw', T = '@th_lyt', R = '@th_lyr', GR = '@th_lygr', SL = '@th_lyslate', IR = '@th_iron', CX = [8.0, 13.4, 18.8];
    // massing: front shell, plain stage house behind with a cornice cap and two water tanks, roof body under the mansard
    F.b(WL, 0, W, 0, HB, 0, -FD); F.b('@th_lybrick', 0, W, 0, HT - 0.3, -FD, -depth); F.b(T, -0.05, W + 0.05, HT - 0.3, HT, -FD, -depth);
    for (const u of [5.0, 18.0]) { F.b('@th_brown', u, u + 3, HT, HT + 4, -depth + 6, -depth + 9); F.b('@th_dark', u - 0.1, u + 3.1, HT + 4, HT + 4.3, -depth + 5.9, -depth + 9.1); }
    rows(F, 1.5, W - 1.5, 23.9, 1, 6, -FD, '@th_win');
    // ground storey: granite water table, rusticated base with three arched doorways, a plain course and a belt course
    const gaps = CX.map((c) => [c - 1.2, c + 1.2, 4.0]);
    rustBase(F, W, R, gaps, '@th_granite');
    cutBox(F, R, 0, W, 4.6, 5.2, 0, 0.2, gaps); for (let u = 1.0; u < W - 0.1; u += 2.2) if (!gaps.some(([a, z]) => u + 0.07 > a && u < z)) F.b(GR, u, u + 0.07, 4.6, 5.2, 0.2, 0.22);
    F.b(T, -0.05, W + 0.05, 5.2, 5.45, 0, 0.45);
    for (const c of CX) {
      F.b(R, c - 1.2, c + 1.2, 3.7, 4.6, 0.08, 0.2);                       // spandrel corners
      F.b('@th_dark', c - 1.2, c + 1.2, 0.1, 3.7, 0, 0.14); F.b('@th_lobby', c - 1.05, c + 1.05, 0.3, 3.7, 0.14, 0.18);
      for (const s of [-1, 1]) F.b(IR, c + s * 0.35 - 0.03, c + s * 0.35 + 0.03, 0.3, 3.6, 0.18, 0.24); F.b(IR, c - 1.05, c + 1.05, 2.3, 2.36, 0.18, 0.24);
      for (let k = 0; k < 5; k++) {
        const hw = 1.2 * Math.sqrt(1 - ((k + 0.5) / 5) ** 2), ya = 3.7 + 0.8 * k / 5, yb = 3.7 + 0.8 * (k + 1) / 5;
        F.b('@th_dark', c - hw, c + hw, ya, yb, 0.08, 0.2); F.b('@th_lobby', c - hw + 0.12, c + hw - 0.12, ya, yb, 0.2, 0.23);
        F.b(T, c - hw - 0.3, c - hw, ya, yb, 0.08, 0.34); F.b(T, c + hw, c + hw + 0.3, ya, yb, 0.08, 0.34);
      }
      F.b(T, c - 0.4, c + 0.4, 4.5, 5.15, 0.08, 0.4);                      // keystone
      for (const s of [-1, 1]) F.b(T, c + s * 1.2 + (s < 0 ? -0.3 : 0), c + s * 1.2 + (s < 0 ? 0 : 0.3), 0.1, 3.7, 0.08, 0.34);
    }
    for (const [u0, u1] of [[9.9, 11.3], [15.5, 16.9]]) { F.b('@th_dark', u0, u1, 1.2, 3.1, 0.2, 0.26); F.b(T, u0 - 0.08, u1 + 0.08, 1.1, 1.2, 0.2, 0.3); F.b(T, u0 - 0.08, u1 + 0.08, 3.1, 3.2, 0.2, 0.3); }   // blank display boards
    // plain pavilions: ashlar joint lines only, and a cornice return
    for (const [a, z] of [[0, 3.4], [W - 3.4, W]]) { for (let y = 6.1; y < 14.5; y += 0.9) F.b(GR, a, z, y, y + 0.05, 0, 0.03); for (let u = a + 1.1; u < z - 0.2; u += 1.1) F.b(GR, u, u + 0.04, 5.45, 14.5, 0, 0.03); }
    // the colonnade: banded fluted columns (pair, single, single, pair) with foliate capitals
    for (const uc of [3.95, 5.3, 10.7, 16.1, 21.5, 22.85]) {
      const hw = 0.575;
      F.b(T, uc - 0.75, uc + 0.75, 5.45, 5.8, 0, 0.95);                   // base
      for (let y = 5.8, i = 0; y < 13.3 - 0.05; i++) {
        const band = i % 2 === 0, h = Math.min(band ? 0.55 : 0.5, 13.3 - y);
        F.b(band ? T : '@th_lycol', uc - hw - (band ? 0.04 : 0), uc + hw + (band ? 0.04 : 0), y, y + h, 0, band ? 0.84 : 0.8);
        if (!band) for (const g of [-0.3, 0, 0.3]) F.b(GR, uc + g - 0.025, uc + g + 0.025, y, y + h, 0.8, 0.83);
        y += h;
      }
      F.b(T, uc - 0.7, uc + 0.7, 13.3, 13.9, 0, 0.9); for (const s of [-1, 0, 1]) F.b(T, uc + s * 0.4 - 0.12, uc + s * 0.4 + 0.12, 13.4, 14.1, 0.85, 1.0);   // foliate capital
      F.b(T, uc - 0.85, uc + 0.85, 14.0, 14.5, 0, 1.05);
    }
    // arched French windows with a fan surround, a disc medallion, a blank spandrel panel and an iron balconet
    for (const c of CX) {
      win(F, c, 2.4, 6.6, 10.0, 0.05, true, T, 0.25);
      for (let k = 0; k < 4; k++) { const hw = 1.55 - 0.18 * k; F.b(T, c - hw, c + hw, 10.9 + k * 0.27, 11.17 + k * 0.27, 0, 0.3); }
      disc(F, c, 11.4, 0.3, 0.3, '@th_lyr');
      F.b(R, c - 1.4, c + 1.4, 12.3, 13.9, 0, 0.07); F.b(T, c - 1.5, c + 1.5, 12.2, 12.3, 0, 0.14); F.b(T, c - 1.5, c + 1.5, 13.9, 14.0, 0, 0.14);
      F.b(T, c - 1.4, c + 1.4, 6.0, 6.18, 0, 0.45); F.b(IR, c - 1.4, c + 1.4, 6.94, 7.0, 0.4, 0.45);
      for (let g = -1.35; g <= 1.36; g += 0.22) F.b(IR, c + g - 0.02, c + g + 0.02, 6.18, 6.94, 0.4, 0.44);
    }
    // entablature: architrave, frieze with six blank stone faces, modillion cornice, balustrade with piers
    F.b(T, -0.05, W + 0.05, 14.5, 15.2, 0, 0.3); F.b(WL, 0, W, 15.2, 16.6, 0, 0.18);
    for (const c of CX) for (const s of [-0.9, 0.9]) { F.b(T, c + s - 0.28, c + s + 0.28, 15.45, 16.35, 0.18, 0.32); F.b('@th_dark', c + s - 0.14, c + s - 0.04, 15.95, 16.05, 0.32, 0.34); F.b('@th_dark', c + s + 0.04, c + s + 0.14, 15.95, 16.05, 0.32, 0.34); }
    F.b(T, -0.1, W + 0.1, 16.6, 16.8, 0, 0.6); for (let u = 0.15; u < W - 0.2; u += 0.5) F.b(T, u, u + 0.24, 16.8, 17.3, 0.2, 1.2);
    F.b(T, -0.15, W + 0.15, 17.3, 17.9, 0, 1.3);
    F.b(T, 0, W, 17.9, 18.1, 0.7, 1.05); for (let u = 0.9; u < W - 0.8; u += 0.36) F.b(T, u, u + 0.16, 18.1, 18.75, 0.78, 0.97); F.b(T, 0, W, 18.75, 18.95, 0.7, 1.05);
    for (const [a, z] of [[0, 0.8], [3.4, 5.9], [W - 5.9, W - 3.4], [W - 0.8, W]]) F.b(T, a, z, 17.9, 19.3, 0.65, 1.1);
    // slate mansard: lower slope, upper slope, a body behind, a penthouse with six ovals, and three dormers with triangular pediments
    F.b(SL, 0, W, HB, 18.9, 0.6, -4.6); F.b(SL, 0, W, HB, 23.4, -4.6, -FD);
    quad(SL, [F.P(0, 18.9, 0.6), F.P(W, 18.9, 0.6), F.P(W, 22.2, -1.0), F.P(0, 22.2, -1.0)], F.P(W / 2, 19.5, -3));
    quad(SL, [F.P(0, 22.2, -1.0), F.P(W, 22.2, -1.0), F.P(W, 23.4, -4.6), F.P(0, 23.4, -4.6)], F.P(W / 2, 22, -5));
    F.b('@th_lyslate', 3.4, 23.4, 23.0, 25.8, -3.2, -7.5);
    for (let k = 0; k < 6; k++) { const uc = 3.4 + 2 * (k + 0.5) * 20 / 12; disc(F, uc, 24.4, 0.5, -3.14, '@th_win'); F.b(T, uc - 0.62, uc + 0.62, 24.4 - 0.62, 24.4 - 0.5, -3.2, -3.1); F.b(T, uc - 0.62, uc + 0.62, 24.4 + 0.5, 24.4 + 0.62, -3.2, -3.1); }
    for (const c of CX) {
      F.b(T, c - 1.0, c + 1.0, 19.6, 21.7, -1.25, 0);
      win(F, c, 1.0, 19.9, 21.3, 0.02, false, null, 0.2); F.b(T, c - 0.65, c - 0.5, 19.9, 21.4, 0.02, 0.12); F.b(T, c + 0.5, c + 0.65, 19.9, 21.4, 0.02, 0.12);
      tri(T, F.P(c - 1.1, 21.7, 0.1), F.P(c + 1.1, 21.7, 0.1), F.P(c, 22.9, 0.1), F.P(c, 21.5, -1.0));
      quad(SL, [F.P(c - 1.1, 21.7, 0.1), F.P(c, 22.9, 0.1), F.P(c, 22.3, -1.25), F.P(c - 1.1, 21.7, -1.25)], F.P(c, 21, -0.5));
      quad(SL, [F.P(c + 1.1, 21.7, 0.1), F.P(c, 22.9, 0.1), F.P(c, 22.3, -1.25), F.P(c + 1.1, 21.7, -1.25)], F.P(c, 21, -0.5));
    }
    // marquee: a wavy canopy of 0.5 m slices (three humps over the three doors), dark verdigris-bronze fascia with a gold edge, bulbs underneath, blank
    for (let u = 1.5; u < 25.3 - 0.01; u += 0.5) {
      const yt = 5.3 + 0.3 * Math.cos(2 * Math.PI * (u + 0.25 - CX[0]) / 5.4);
      F.b('@th_lyfas', u, u + 0.5, yt - 0.6, yt, 0, 2.8); F.b('@th_gold', u, u + 0.5, yt, yt + 0.1, 2.5, 2.8); F.b('@th_gold', u, u + 0.5, yt - 0.6, yt - 0.5, 2.7, 2.8);
    }
    F.b('@bulbs', 1.9, 24.9, 4.55, 4.65, 0.2, 2.6);
    light({ type: 'point', pos: F.P(W / 2, 3.4, 2.4), color: 0xffd8a0, intensity: 120, distance: 8 }); solid(l, HT);
  }

  // ---- Round 19 (L178): Krapp-style 1917 neoclassical theatre front on W 45th St (south side, lot 'schoenfeld'): a low brown-brick auditorium
  // front with cream terracotta frames, three lobby doors under a blank marquee, a curved east corner, an iron fire escape under a sheet-metal
  // canopy and a stepped parapet; a taller buff-brick stage house to the west with five arched sashes a floor. No names, blank signboards.
  for (const l of lots.filter((o) => o.custom === 'schoenfeld')) {
    const W = l.maxX - l.minX, depth = l.maxZ - l.minZ, F = mk(l.minZ, -1, l.minX, l.maxX), HA = 16.3, HS = 23.2, UA = 17.5, RC = 3.4;
    std('schbrick', 0x6f5f4b, 0.92); std('schbuff', 0x9a8460, 0.92); std('schterra', 0x9c9278, 0.88); std('schterra2', 0xa39a82, 0.9); std('schbase', 0x5d4a3c, 0.9);
    const BR = '@th_schbrick', BF = '@th_schbuff', T = '@th_schterra', T2 = '@th_schterra2', BS = '@th_schbase', GR = '@th_groove', IR = '@th_iron', DK = '@th_dark', SL = '@th_slate';
    // massing: curved corner in five slices, the auditorium block, the stage house
    const cd = (u) => -RC + Math.sqrt(RC * RC - (RC - u) * (RC - u));
    const NS = 5;
    for (let k = 0; k < NS; k++) {
      const ua = RC * k / NS, ub = RC * (k + 1) / NS, dk = cd((ua + ub) / 2);
      F.b(BR, ua, ub, 0, HA + 0.5, dk, -depth);
      F.b('@th_granite', ua, ub, 0, 0.9, dk, dk + 0.12);
      if (k === 0 || k === NS - 1) F.b(T, ua, ub, 0.9, HA + 0.5, dk, dk + 0.1);
      F.b(T, ua - 0.02, ub + 0.02, 5.3, 5.5, dk, dk + 0.2); F.b(T, ua - 0.02, ub + 0.02, 13.0, 14.0, dk, dk + 0.25); F.b(T, ua - 0.02, ub + 0.02, HA + 0.5, HA + 0.65, dk, dk + 0.2);
    }
    F.b(BR, RC, UA, 0, HA, 0, -depth); F.b(BF, UA, W, 0, HS, 0, -depth);
    // ground storey, auditorium: granite water table, brown band, cream ashlar with joint lines, three double lobby doors, blank display boxes, a stage door
    const DD = [[3.9, 5.4], [6.0, 7.5], [8.1, 9.6]], gaps = [...DD.map(([a, z]) => [a - 0.2, z + 0.2, 3.9]), [13.6 - 0.2, 15.2 + 0.2, 3.1]];
    F.b('@th_granite', RC, UA, 0, 0.9, 0, 0.15); F.b(BS, RC, UA, 0.9, 1.3, 0, 0.12);
    cutBox(F, T2, RC, UA, 1.3, 3.9, 0, 0.1, gaps); F.b(T2, RC, UA, 3.9, 5.3, 0, 0.1);
    for (let y = 1.3; y < 5.2; y += 0.8) cutBox(F, GR, RC, UA, y, y + 0.05, 0.1, 0.12, gaps);
    F.b(T, RC, UA, 5.3, 5.5, 0, 0.3);
    for (const [a, z] of DD) leaves(F, a, z, 2, 3.6, true, 0.1);
    leaves(F, 13.6, 15.2, 1, 2.8, false, 0.1);
    for (const [a, z] of [[10.4, 11.5], [12.0, 13.1], [16.0, 17.0]]) { F.b(T, a - 0.1, z + 0.1, 1.1, 3.3, 0.1, 0.16); F.b(DK, a, z, 1.2, 3.2, 0.16, 0.2); }
    // marquee: a blank dark fascia with a gold edge and bulbs under it
    F.b('metal_dark', 3.0, 16.6, 4.4, 5.5, 0, 2.2); F.b('@th_gold', 3.0, 16.6, 5.5, 5.6, 1.9, 2.2); F.b('@th_gold', 3.0, 16.6, 4.4, 4.5, 2.1, 2.2); F.b('@bulbs', 3.2, 16.4, 4.35, 4.4, 0.2, 2.0);
    // curved corner: a small entrance with a glass transom, a broken pediment on console blocks, a third-floor window, an escutcheon
    { const dk = cd(1.7);
      F.b(T, 1.3, 2.1, 0.9, 3.2, dk, dk + 0.08); F.b(DK, 1.4, 2.0, 0.1, 2.7, dk + 0.06, dk + 0.1); F.b('@th_lobby', 1.45, 1.95, 0.3, 2.65, dk + 0.1, dk + 0.13); F.b('@th_lobby', 1.4, 2.0, 2.7, 3.15, dk + 0.1, dk + 0.13);
      for (const u of [1.25, 1.95]) F.b(T, u, u + 0.15, 3.2, 3.6, dk + 0.05, dk + 0.3);
      F.b(T, 1.2, 1.78, 3.6, 3.7, dk + 0.05, dk + 0.3); F.b(T, 1.62, 2.2, 3.6, 3.7, dk + 0.05, dk + 0.3); F.b(T, 1.25, 1.55, 3.7, 3.85, dk + 0.05, dk + 0.25); F.b(T, 1.85, 2.15, 3.7, 3.85, dk + 0.05, dk + 0.25);
      win(F, 1.7, 0.8, 9.4, 11.0, dk + 0.02, false, T, 0.5); disc(F, 1.7, 13.4, 0.5, dk + 0.1, T2); }
    // upper auditorium: cream pilasters with stylised capitals, two bays of three windows, an iron fire escape under a sheet-metal canopy
    for (const [a, z] of [[RC, RC + 0.5], [10.25, 10.75], [UA - 0.5, UA]]) { F.b(T, a, z, 5.5, 12.2, 0, 0.18); F.b(T, a - 0.1, z + 0.1, 12.2, 12.8, 0, 0.26); F.b(T2, a - 0.02, z + 0.02, 12.45, 12.6, 0.26, 0.3); }
    for (const u of [5.2, 7.1, 9.0, 11.9, 13.9, 15.9]) { win(F, u, 1.1, 6.2, 8.2, 0.02, false, T, 0.3); win(F, u, 1.1, 9.5, 11.5, 0.02, false, T, 0.3); }
    F.b(IR, 4.0, 17.0, 8.75, 8.9, 0, 1.5);
    for (let u = 4.0; u <= 17.0; u += 0.2) F.b(IR, u, u + 0.03, 8.9, 9.8, 1.45, 1.48);
    F.b(IR, 4.0, 17.0, 9.8, 9.86, 1.43, 1.5); F.b(IR, 4.0, 4.06, 8.9, 9.8, 0, 1.5); F.b(IR, 16.94, 17.0, 8.9, 9.8, 0, 1.5);
    for (const u of [4.0 + 13 / 3, 4.0 + 26 / 3]) F.b(T2, u - 0.2, u + 0.2, 9.0, 9.5, 1.44, 1.5);
    F.b(SL, 4.0, 17.0, 12.0, 12.15, 0, 1.6); for (const u of [4.3, 10.5, 16.7]) F.b(IR, u - 0.03, u + 0.03, 8.9, 12.0, 1.5, 1.56);
    F.b(T, RC, UA, 12.8, 13.0, 0, 0.45); F.b(T2, RC, UA, 13.0, 13.5, 0, 0.18); for (let u = RC + 0.2; u < UA - 0.3; u += 0.35) F.b(T, u, u + 0.2, 13.1, 13.4, 0.18, 0.24);
    F.b(T, RC - 0.05, UA, 13.5, 14.0, 0, 0.8); F.b(T, RC - 0.05, UA, 13.5, 13.6, 0.8, 0.85);
    disc(F, 10.5, 13.25, 0.4, 0.24, T2); for (const s of [-1, 1]) F.b(T2, 10.5 + s * 0.6 - 0.15, 10.5 + s * 0.6 + 0.15, 13.05, 13.45, 0.24, 0.3);
    for (let u = RC; u < UA - 0.3; u += 0.5) F.b(BR, u, u + 0.3, 14.0, 14.3, 0, 0.12);             // brick corbels under the parapet
    F.b(T, RC, UA, HA, HA + 0.15, -0.05, 0.25); F.b(BR, 8.5, 12.5, HA, HA + 0.35, -0.0, -depth * 0.4); F.b(T, 8.4, 12.6, HA + 0.35, HA + 0.5, -0.05, 0.25);
    // stage house: granite water table, a double-height door and a lower door with a blank signboard, five arched sashes a floor, lozenges, a corbelled parapet
    F.b('@th_granite', UA, W, 0, 0.9, 0, 0.15); F.b(BS, UA, W, 0.9, 1.3, 0, 0.1);
    F.b(DK, 25.6, 28.4, 0.1, 4.8, 0, 0.1); F.b('@th_leaf', 25.75, 28.25, 0.1, 4.6, 0.1, 0.16); F.b(IR, 26.98, 27.06, 0.1, 4.6, 0.16, 0.2); F.b(T, 25.5, 28.5, 4.8, 5.0, 0, 0.25);
    F.b(DK, 19.6, 22.0, 0.1, 2.6, 0, 0.1); F.b('@th_leaf', 19.7, 21.9, 0.1, 2.5, 0.1, 0.16); F.b(T, 19.5, 22.1, 2.6, 2.75, 0, 0.25);
    F.b(T, 22.5, 24.3, 1.5, 3.5, 0, 0.08); F.b(DK, 22.65, 24.15, 1.65, 3.35, 0.08, 0.12);
    for (let f = 0; f < 4; f++) {
      const y0 = 9.1 + 3.4 * f;
      for (let k = 0; k < 5; k++) win(F, 19.2 + 2.2 * k, 1.0, y0, y0 + 1.9, 0.02, true, T, 0.25);
      for (let k = 0; k < 4; k++) { const u = 20.3 + 2.2 * k, yc = y0 + 0.95; F.b(T2, u - 0.08, u + 0.08, yc - 0.45, yc + 0.45, 0, 0.05); F.b(T2, u - 0.22, u + 0.22, yc - 0.15, yc + 0.15, 0, 0.05); }
    }
    F.b(IR, UA, 23.2, 8.75, 8.9, 0, 1.2); for (let u = UA; u <= 23.2; u += 0.2) F.b(IR, u, u + 0.03, 8.9, 9.8, 1.15, 1.18); F.b(IR, UA, 23.2, 9.8, 9.86, 1.13, 1.2);
    F.b(IR, UA + 0.4, 23.2, 12.2, 12.35, 0, 1.0); for (let u = UA + 0.4; u <= 23.2; u += 0.2) F.b(IR, u, u + 0.03, 12.35, 13.2, 0.95, 0.98); F.b(IR, UA + 0.4, 23.2, 13.2, 13.26, 0.93, 1.0);
    for (let i = 0; i < 10; i++) { const u = 23.2 + i * 0.38, ht = 8.75 - (i + 1) * 0.42; F.b(IR, u, u + 0.4, ht, ht + 0.1, 0.55, 1.15); F.b(IR, u, u + 0.03, ht + 0.1, ht + 0.95, 1.1, 1.13); }
    for (let u = 19.2; u < W - 0.5; u += 0.6) F.b(BF, u, u + 0.35, 22.3, 22.6, 0, 0.18);
    F.b(T, UA, W, 23.0, 23.2, -0.05, 0.28); F.b(T, UA, W, 22.6, 22.7, 0, 0.1);
    F.b('@th_brown', 20.5, 24.0, HS, HS + 1.8, -depth + 6, -depth + 9); F.b(DK, 20.4, 24.1, HS + 1.8, HS + 2.0, -depth + 5.9, -depth + 9.1);
    light({ type: 'point', pos: F.P(9, 3.2, 2.2), color: 0xffd8a0, intensity: 140, distance: 9 }); solid(l, HS);
  }

  // ---- Duffy Square monument: a low granite plinth with a rough bronze base, a slim bronze priest in a belted knee-length coat with
  // puttees, clasped hands and a small book, the helmet and wreath at his feet, before a broad granite Celtic cross (square arms, disc
  // behind the crossing, four dished roundels). Replaces the plain block in landmarks/index.js (guarded by level.duffyMonument). Sizes are estimates.
  if (level.duffyMonument && level.redSteps) {
    const RS = level.redSteps, H = level.curbH, sx = (RS.minX + RS.maxX) / 2, sz = RS.maxZ + 13, fz = sz + 0.08;
    const PT = H + 0.3, F = PT + 0.13;
    std('dgran', 0x34373b, 0.5); std('dbron', 0x1e1a12, 0.5, { metalness: 0.2 }); std('dgroove', 0x25282b, 0.7);
    const G_ = '@th_dgran', B_ = '@th_dbron';
    box(G_, sx - 1.0, sx + 1.0, H, PT - 0.04, sz - 0.95, sz + 0.85); box(G_, sx - 0.92, sx + 0.92, PT - 0.04, PT, sz - 0.87, sz + 0.77);
    box(B_, sx - 0.68, sx + 0.68, PT, F, sz - 0.3, sz + 0.55);
    for (const [dx, dz, w, d, hh, r] of [[-0.45, -0.1, 0.3, 0.25, 0.05, 0.3], [0.5, 0.15, 0.25, 0.3, 0.06, -0.4], [0.05, 0.42, 0.35, 0.18, 0.04, 0.2]]) put(B_, new THREE.BoxGeometry(w, hh, d).rotateY(r).translate(sx + dx, F + hh / 2, sz + dz));
    // the helmet at his right foot and the wreath at the left
    put(B_, new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.8, 1.15).translate(sx + 0.45, F, sz + 0.35));
    put(B_, new THREE.TorusGeometry(0.2, 0.03, 6, 16).rotateX(-Math.PI / 2).translate(sx - 0.45, F + 0.03, sz + 0.35));
    // the figure
    for (const dx of [-0.15, 0.15]) {
      box(B_, sx + dx - 0.07, sx + dx + 0.07, F, F + 0.2, fz - 0.14, fz + 0.16);
      put(B_, new THREE.CylinderGeometry(0.095, 0.095, 0.46, 8).translate(sx + dx, F + 0.43, fz));
    }
    put(B_, new THREE.CylinderGeometry(0.3, 0.4, 1.0, 14).scale(1, 1, 0.75).translate(sx, F + 1.15, fz));
    put(B_, new THREE.CylinderGeometry(0.33, 0.3, 0.4, 14).scale(1, 1, 0.7).translate(sx, F + 1.8, fz));
    box(B_, sx - 0.37, sx + 0.37, F + 1.95, F + 2.07, fz - 0.17, fz + 0.17);
    put(B_, new THREE.CylinderGeometry(0.06, 0.07, 0.12, 8).translate(sx, F + 2.1, fz));
    put(B_, new THREE.SphereGeometry(0.14, 12, 8).scale(1, 1.25, 1.1).translate(sx, F + 2.27, fz));
    put(B_, new THREE.CylinderGeometry(0.34, 0.34, 0.08, 14).scale(1, 1, 0.74).translate(sx, F + 1.6, fz)); box(B_, sx - 0.05, sx + 0.05, F + 1.56, F + 1.64, fz + 0.24, fz + 0.28);
    for (const dx of [-1, 1]) put(B_, new THREE.CylinderGeometry(0.075, 0.07, 0.8, 8).rotateX(-0.34).rotateZ(-dx * 0.3).translate(sx + dx * 0.34, F + 1.55, fz + 0.1));
    box(B_, sx - 0.12, sx + 0.12, F + 1.38, F + 1.5, fz + 0.2, fz + 0.34); box('metal_dark', sx - 0.08, sx + 0.08, F + 1.42, F + 1.5, fz + 0.3, fz + 0.37);
    // the granite cross behind him: broad shaft, square arms, a disc behind the crossing, four dished roundels, a rounded head
    const cz0 = sz - 0.8, cz1 = sz - 0.35, cm = (cz0 + cz1) / 2, cw = cz1 - cz0, cy = F + 2.05;
    box(G_, sx - 0.58, sx + 0.58, PT, F + 3.35, cz0, cz1); box(G_, sx - 1.0, sx + 1.0, F + 1.65, F + 2.45, cz0, cz1);
    put(G_, new THREE.CylinderGeometry(0.88, 0.88, cw, 28).rotateX(Math.PI / 2).translate(sx, cy, cm));
    put(G_, new THREE.CylinderGeometry(0.58, 0.58, cw, 18).rotateX(Math.PI / 2).translate(sx, F + 3.35, cm));
    for (const dx of [-1, 1]) for (const dy of [-1, 1]) put('@th_dgroove', new THREE.CylinderGeometry(0.14, 0.14, 0.03, 12).rotateX(Math.PI / 2).translate(sx + dx * 0.39, cy + dy * 0.39, cz1 + 0.015));
    G.collision.addBox({ minX: sx - 1.0, maxX: sx + 1.0, minZ: sz - 0.95, maxZ: sz + 0.85, y0: 0, y1: 3.2, tag: 'prop' });
    light({ type: 'point', pos: [sx, H + 3.0, sz + 2.8], color: 0xffd0b0, intensity: 220, distance: 9 });
  }
  // ---- the ticket booth under the red steps: a frameless glass hall with a pale ticket wall (12 windows with numbered panels), a lit ribbed
  // ceiling, a red glowing canopy edge and a row of bollards in front. Replaces the slab booth in landmarks/index.js (guarded by level.tktsBooth).
  if (level.tktsBooth && level.redSteps) {
    const RS = level.redSteps, H = level.curbH, bz0 = RS.minZ, yTop = H + RS.rise - 0.5, cx = (RS.minX + RS.maxX) / 2;
    const zN = bz0 - 1.6, zS = bz0 + 6.5, yC = H + 4.1;
    std('tkfloor', 0x8a8c8e, 0.5); std('tkwall', 0xa9a69f, 0.55); std('tkwin', 0x14181b, 0.3, { metalness: 0.3 });
    lit('tkceil', 0xfff0d8, 1.1, 0xd8ccb0);
    const FL = '@th_tkfloor', WL = '@th_tkwall';
    box(FL, RS.minX + 0.3, RS.maxX - 0.3, H, H + 0.04, zN, zS);
    // glass: north wall, both sides, a back wall under the stair; thin dark joints
    box('glass_storefront', RS.minX, RS.maxX, H, H + 4.1, zN - 0.03, zN + 0.03);
    for (const x of [RS.minX + 0.05, RS.maxX - 0.05]) box('glass_storefront', x - 0.03, x + 0.03, H, H + 4.1, zN, zS);
    box('glass_storefront', RS.minX, RS.maxX, H, H + 2.55, zS - 0.03, zS);
    for (let i = 0; i <= 7; i++) { const x = RS.minX + 0.1 + (RS.maxX - RS.minX - 0.2) * i / 7; box('metal_painted_black', x - 0.025, x + 0.025, H, H + 4.1, zN - 0.05, zN + 0.05); }
    for (const x of [RS.minX + 0.05, RS.maxX - 0.05]) for (let k = 1; k < 4; k++) { const z = zN + (zS - zN) * k / 4; box('metal_painted_black', x - 0.05, x + 0.05, H, H + 4.1, z - 0.025, z + 0.025); }
    // the ticket wall with rounded ends
    const wf = bz0 + 0.7, wd = 1.4, wh = 2.7;
    box(WL, cx - 5.0, cx + 5.0, H, H + wh, wf, wf + wd); box(WL, cx - 5.6, cx + 5.6, H, H + wh, wf + 0.6, wf + wd);
    for (const dx of [-5.0, 5.0]) put(WL, new THREE.CylinderGeometry(0.6, 0.6, wh, 16).translate(cx + dx, H + wh / 2, wf + 0.6));
    // twelve windows: dark recess, steel ledge, numbered panel above
    const wfz = wf - 0.02;
    for (let i = 0; i < 12; i++) {
      const x = cx + (i - 5.5) * 0.95;
      box('@th_tkwin', x - 0.31, x + 0.31, H + 1.0, H + 1.55, wfz - 0.04, wfz + 0.02); box('chrome', x - 0.34, x + 0.34, H + 0.94, H + 1.0, wfz - 0.14, wfz);
    }
    const nums = region(1800, 50, (c, w, h) => { c.fillStyle = '#e4e0d8'; c.fillRect(0, 0, w, h); c.fillStyle = '#c8101a'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = 'bold 40px ' + SANS; for (let i = 0; i < 12; i++) c.fillText(String(i + 1), w * (i + 0.5) / 12, h / 2 + 2); });
    const nx0 = cx + 5.5 * 0.95 + 0.475, nx1 = cx - 5.5 * 0.95 - 0.475, nz = wfz - 0.03;
    sign(nums, [nx0, H + 1.65, nz], [nx1, H + 1.65, nz], [nx1, H + 1.95, nz], [nx0, H + 1.95, nz], 1.0);
    const mark = region(1000, 100, (c, w, h) => { c.fillStyle = '#c4c1ba'; c.fillRect(0, 0, w, h); c.fillStyle = '#6a6e72'; c.textAlign = 'center'; c.textBaseline = 'middle'; fitText(c, 'SAME-DAY SEATS', '900', HEAVY, w * 0.8, h * 0.6); c.fillText('SAME-DAY SEATS', w / 2, h / 2); });
    sign(mark, [cx + 5, H + 2.85, nz], [cx - 5, H + 2.85, nz], [cx - 5, H + 3.35, nz], [cx + 5, H + 3.35, nz], 1.0);
    // lit ceiling with slanted steel ribs
    box('@th_tkceil', RS.minX + 0.2, RS.maxX - 0.2, yC - 0.04, yC, zN, zS);
    for (let i = 0; i < 9; i++) put('chrome', new THREE.BoxGeometry(0.08, 0.25, 6.0).rotateY(0.26).translate(cx + (i - 4) * 1.4, yC - 0.165, (zN + zS) / 2));
    // red glowing canopy edge and bollards
    box('@redglass', RS.minX, RS.maxX, yTop - 0.37, yTop - 0.25, bz0 - 2.2, bz0 - 2.14);
    for (const x of [RS.minX, RS.maxX]) box('@redglass', x === RS.minX ? x : x - 0.06, x === RS.minX ? x + 0.06 : x, yTop - 0.37, yTop - 0.25, bz0 - 2.2, bz0 + 6.5);
    for (let i = 0; i < 10; i++) put('chrome', new THREE.CylinderGeometry(0.06, 0.06, 0.9, 8).translate(RS.minX + 1 + i * 1.45, H + 0.45, bz0 - 3.0));
    for (const x of [RS.minX - 1, RS.maxX + 1]) for (let k = 0; k < 4; k++) put('chrome', new THREE.CylinderGeometry(0.06, 0.06, 0.9, 8).translate(x, H + 0.45, bz0 - 2.0 + k * 1.5));
    light({ type: 'point', pos: [cx, H + 3.4, bz0 + 2.5], color: 0xffe8d0, intensity: 380, distance: 14 });
  }
  // ---- Round 20 (L180): 1910 Beaux-Arts theatre front on W 46th St (north side, lot 'lunt'): a five-bay central pavilion (rusticated raised ground storey
  // with five arched doors under a blank wavy marquee, a terrace with an iron balustrade, tall arched windows between pilasters, a square-windowed fourth
  // storey between plain caryatid slabs, a deep cornice and parapet), two stucco outer pavilions with tall windows and round lights, a recessed brick
  // stage house to the west and a red tile roof. No names, blank signboards. Sizes are estimates from photographs. ===========
  for (const l of lots.filter((o) => o.custom === 'lunt')) {
    const W = l.maxX - l.minX, depth = l.maxZ - l.minZ, ZF = l.maxZ, U0 = 10.58, U1 = 15.98, U2 = 36.98, HT = 22;
    std('luw', 0xa39a82, 0.9); std('lut', 0xada284, 0.85); std('lur', 0x7b7868, 0.9); std('lubrick', 0xa68e62, 0.92);
    std('lumq', 0x7c5a22, 0.5, { metalness: 0.3 }); std('lutile', 0x5a2a20, 0.8); std('luo', 0x8f8b7c, 0.92); std('lub2', 0x7a6c5a, 0.93);
    const WL = '@th_luw', T = '@th_lut', R = '@th_lur', GR = '@th_groove', IR = '@th_iron', BR = '@th_lubrick', BS = '@th_lub2', WO = '@th_luo';
    const F = mk(ZF, +1, l.minX, l.maxX);                                   // whole lot
    const Fc = mk(ZF, +1, l.minX + U1, l.minX + U2);                        // central pavilion, 21 m, face at the building line
    const Fw = mk(ZF - 0.6, +1, l.minX + U0, l.minX + U1);                  // west outer pavilion, recessed 0.6 m
    const Fe = mk(ZF - 0.6, +1, l.minX + U2, l.maxX);                       // east outer pavilion
    const Fs = mk(ZF - 2.5, +1, l.minX, l.minX + U0);                       // stage house, recessed 2.5 m
    const CW = U2 - U1, CX = [2.1, 6.3, 10.5, 14.7, 18.9], BD = [0, 4.2, 8.4, 12.6, 16.8, 21], PW = U1 - U0;
    // massing: central front shell, outer pavilions, auditorium body, tall brick stage house
    Fc.b(WL, 0, CW, 0, 20.4, 0, -7.2);
    Fw.b(WO, 0, PW, 0, 19.2, 0, -6.6); Fe.b(WO, 0, l.maxX - l.minX - U2, 0, 19.2, 0, -6.6);
    F.b(BR, U0, W, 0, 17.6, -7.2, -depth); F.b('@th_slate', U0 - 0.05, W + 0.05, 17.6, 17.8, -7.2, -depth);
    Fs.b(BS, 0, U0, 0, 21.8, 0, -(depth - 2.5));
    for (let y = 1.4; y < 21.4; y += 1.2) Fs.b(GR, 0, U0, y, y + 0.05, 0, 0.04);   // brick bed joints
    Fs.b(T, -0.05, U0 + 0.05, 21.8, 22.0, 0.15, -(depth - 2.5));
    Fs.b(BR, U0, U0 + 0.01, 0, 1, 0, -0.01);
    rows(Fs, 1.3, U0 - 1.3, 7.5, 3, 3, 0, '@th_win');
    // stage house: granite plinth, a plain dark stage door with iron leaves
    Fs.b('@th_granite', 0, U0, 0, 0.9, 0, 0.12); Fs.b('@th_dark', 2.9, 4.5, 0.1, 2.7, 0, 0.1);
    for (const s of [0.7, 1.4]) Fs.b(IR, 2.9 + s - 0.03, 2.9 + s + 0.03, 0.2, 2.6, 0.1, 0.14); Fs.b(T, 2.75, 4.65, 2.7, 2.9, 0, 0.25);
    // outer pavilions: rusticated base, double-height window with projecting lintel, round light, dentils and a cornice
    for (const [Fo, cs] of [[Fw, 'w'], [Fe, 'e']]) {
      const Wo = cs === 'w' ? PW : W - U2, c = Wo / 2;
      rustBase(Fo, Wo, R, [], '@th_granite'); Fo.b(R, 0, Wo, 4.6, 5.2, 0.08, 0.2); Fo.b(T, -0.05, Wo + 0.05, 5.2, 5.45, 0, 0.45);
      Fo.b('@th_dark', c - 0.7, c + 0.7, 1.3, 3.2, 0.2, 0.26);
      win(Fo, c, 2.0, 6.8, 12.2, 0.04, false, T, 0.25); Fo.b(T, c - 1.35, c + 1.35, 12.2, 12.55, 0, 0.4); Fo.b(T, c - 1.5, c + 1.5, 12.55, 12.8, 0, 0.5);
      Fo.b(R, c - 1.0, c + 1.0, 13.0, 14.2, 0, 0.12);
      disc(Fo, c, 16.2, 0.9, 0.0, '@th_win'); for (const s of [-1, 1]) Fo.b(T, c + s * 1.05 - 0.1, c + s * 1.05 + 0.1, 15.5, 16.9, 0, 0.12); Fo.b(T, c - 1.0, c + 1.0, 17.0, 17.15, 0, 0.12); Fo.b(T, c - 1.0, c + 1.0, 15.25, 15.4, 0, 0.12);
      Fo.b(R, 0.4, Wo - 0.4, 17.9, 18.7, 0, 0.12);
      for (let u = 0.2; u < Wo - 0.3; u += 0.4) Fo.b(T, u, u + 0.2, 17.5, 17.85, 0, 0.25);
      Fo.b(T, -0.05, Wo + 0.05, 18.7, 19.0, 0, 1.0); Fo.b(T, -0.05, Wo + 0.05, 19.0, 19.3, 0, 1.9); Fo.b(WO, 0, Wo, 19.3, 20.0, 0, 0.6); Fo.b(T, -0.05, Wo + 0.05, 20.0, 20.15, 0, 0.75);
    }
    // central ground storey: rusticated base with five arched doorways, a plain course, a belt course
    const gaps = CX.map((c) => [c - 1.2, c + 1.2, 4.0]);
    rustBase(Fc, CW, R, gaps, '@th_granite');
    cutBox(Fc, R, 0, CW, 4.6, 5.2, 0, 0.2, gaps); Fc.b(T, -0.05, CW + 0.05, 5.2, 5.45, 0, 0.45);
    for (const c of CX) {
      Fc.b(R, c - 1.2, c + 1.2, 3.7, 4.6, 0.08, 0.2);
      Fc.b('@th_dark', c - 1.2, c + 1.2, 0.1, 3.7, 0, 0.14); Fc.b('@th_lobby', c - 1.05, c + 1.05, 0.3, 3.7, 0.14, 0.18);
      for (const s of [-1, 1]) Fc.b(IR, c + s * 0.35 - 0.03, c + s * 0.35 + 0.03, 0.3, 3.6, 0.18, 0.24); Fc.b(IR, c - 1.05, c + 1.05, 2.3, 2.36, 0.18, 0.24);
      for (let k = 0; k < 5; k++) {
        const hw = 1.2 * Math.sqrt(1 - ((k + 0.5) / 5) ** 2), ya = 3.7 + 0.8 * k / 5, yb = 3.7 + 0.8 * (k + 1) / 5;
        Fc.b('@th_dark', c - hw, c + hw, ya, yb, 0.08, 0.2); Fc.b('@th_lobby', c - hw + 0.12, c + hw - 0.12, ya, yb, 0.2, 0.23);
        Fc.b(T, c - hw - 0.3, c - hw, ya, yb, 0.08, 0.34); Fc.b(T, c + hw, c + hw + 0.3, ya, yb, 0.08, 0.34);
      }
      Fc.b(T, c - 0.4, c + 0.4, 4.5, 5.15, 0.08, 0.4);
      for (const s of [-1, 1]) Fc.b(T, c + s * 1.2 + (s < 0 ? -0.3 : 0), c + s * 1.2 + (s < 0 ? 0 : 0.3), 0.1, 3.7, 0.08, 0.34);
    }
    for (const b of BD.slice(1, 5)) { Fc.b('@th_dark', b - 0.5, b + 0.5, 1.2, 3.1, 0.2, 0.26); Fc.b(T, b - 0.58, b + 0.58, 1.1, 1.2, 0.2, 0.3); Fc.b(T, b - 0.58, b + 0.58, 3.1, 3.2, 0.2, 0.3); }   // blank display boxes
    // terrace slab on blank modillions, iron balustrade
    Fc.b(T, -0.1, CW + 0.1, 5.45, 5.8, 0, 1.0); for (let u = 0.2; u < CW - 0.2; u += 0.7) Fc.b(T, u, u + 0.26, 5.1, 5.45, 0.2, 0.9);
    Fc.b(T, -0.1, CW + 0.1, 6.6, 6.72, 0.5, 0.9); for (const b of BD) Fc.b(T, Math.min(Math.max(b, 0.15), CW - 0.15) - 0.15, Math.min(Math.max(b, 0.15), CW - 0.15) + 0.15, 5.8, 6.72, 0.5, 0.9);
    for (let g = 0.5; g < CW - 0.3; g += 0.25) if (!BD.some((b) => Math.abs(g - b) < 0.2)) Fc.b(IR, g - 0.02, g + 0.02, 5.8, 6.6, 0.68, 0.72);
    // arched double-height windows between Ionic pilasters, cartouches over the arches, blank spandrels; fourth storey with caryatid slabs
    for (const b of BD) {
      const pc = Math.min(Math.max(b, 0.5), CW - 0.5);
      Fc.b(T, pc - 0.5, pc + 0.5, 5.8, 14.2, 0, 0.35); Fc.b(T, pc - 0.65, pc + 0.65, 5.8, 6.1, 0, 0.45);
      Fc.b(T, pc - 0.65, pc + 0.65, 14.2, 14.6, 0, 0.45); for (const s of [-0.5, 0.5]) Fc.b(T, pc + s - 0.14, pc + s + 0.14, 13.9, 14.2, 0, 0.5);   // capital with volutes
      Fc.b(T, pc - 0.25, pc + 0.25, 15.0, 17.5, 0, 0.3); Fc.b(R, pc - 0.2, pc + 0.2, 17.2, 17.5, 0.3, 0.34);   // plain caryatid slab with a head block
    }
    for (const c of CX) {
      {   // round-headed window: glass to the springing line, an 8-slice half-disc head, posts and an archivolt; one rng draw
        const wk = q() < 0.25 ? '@th_winlit' : '@th_win';
        Fc.b(wk, c - 1.2, c + 1.2, 6.8, 11.0, 0.05, 0.11);
        for (let k = 0; k < 8; k++) {
          const a0 = k / 8 * Math.PI / 2, a1 = (k + 1) / 8 * Math.PI / 2, am = (a0 + a1) / 2, hw = 1.2 * Math.cos(a0);
          Fc.b(wk, c - hw, c + hw, 11.0 + 1.2 * Math.sin(a0), 11.0 + 1.2 * Math.sin(a1), 0.05, 0.11);
          const ya = 11.0 + 1.2 * Math.sin(a0), yb = 11.0 + 1.2 * Math.sin(a1) + 0.02, hi = 1.2 * Math.cos(am), ho = 1.45 * Math.cos(am);
          Fc.b(T, c - ho, c - hi, ya, yb, -0.02, 0.22); Fc.b(T, c + hi, c + ho, ya, yb, -0.02, 0.22);
        }
        Fc.b(T, c - 0.3, c + 0.3, 12.2, 12.45, -0.02, 0.22);
        for (const s of [-1, 1]) Fc.b(T, c + (s < 0 ? -1.45 : 1.2), c + (s < 0 ? -1.2 : 1.45), 5.7, 11.0, -0.02, 0.22);
        Fc.b(T, c - 1.5, c + 1.5, 6.58, 6.8, -0.02, 0.35);   // sill
      }
      for (let k = 0; k < 3; k++) { const hw = 1.45 - 0.2 * k; Fc.b(T, c - hw, c + hw, 12.5 + k * 0.3 + 0.55, 12.8 + k * 0.3 + 0.55, 0, 0.3); }
      Fc.b(T, c - 0.45, c + 0.45, 13.5, 14.0, 0, 0.22); Fc.b(R, c - 0.3, c + 0.3, 13.55, 13.85, 0.22, 0.26);      // cartouche
      for (const s of [-1.45, 1.45]) { Fc.b(R, c + s - 0.25, c + s + 0.25, 8.3, 9.6, 0, 0.12); Fc.b(R, c + s - 0.25, c + s + 0.25, 10.3, 11.6, 0, 0.12); }   // blank spandrel reliefs
      Fc.b(T, c - 1.3, c + 1.3, 6.8, 6.95, 0.05, 0.3);
      win(Fc, c, 1.1, 15.2, 17.1, 0.06, false, T, 0.25); for (const s of [-0.75, 0.75]) Fc.b(T, c + s - 0.08, c + s + 0.08, 15.2, 17.1, 0.03, 0.22);   // eared frame
      Fc.b(T, c - 0.55, c + 0.55, 17.25, 17.4, 0.0, 0.3);
    }
    Fc.b(T, -0.05, CW + 0.05, 14.6, 15.0, 0, 0.25);                                   // wave moulding
    Fc.b(T, 0, CW, 17.4, 17.6, 0, 0.12);                                              // frieze band under the cornice
    // entablature: cornice on blank modillions, parapet with blank heads and panels
    Fc.b(T, -0.1, CW + 0.1, 17.6, 17.9, 0, 0.5); for (let u = 0.15; u < CW - 0.2; u += 0.5) Fc.b(T, u, u + 0.24, 17.9, 18.8, 0.2, 1.2);
    Fc.b(T, -0.15, CW + 0.15, 18.8, 19.4, 0, 1.9); Fc.b(WL, 0, CW, 19.4, 20.4, 0, 0.9);
    for (const c of CX) { Fc.b(R, c - 1.1, c + 1.1, 19.6, 20.2, 0.9, 0.94); Fc.b(T, c - 0.25, c + 0.25, 19.6, 20.2, 0.9, 1.0); }
    Fc.b(T, -0.15, CW + 0.15, 20.4, 20.6, 0, 1.0);
    // marquee (blank): wavy canopy with a bronze fascia and gold edge, bulbs underneath
    for (let u = 0.3; u < CW - 0.3 - 0.01; u += 0.25) {
      const yt = 5.0 + 0.25 * Math.cos(2 * Math.PI * (u + 0.125 - CX[0]) / 4.2);
      Fc.b('@th_lumq', u, u + 0.25, yt - 0.6, yt, 0, 2.8); Fc.b('@th_gold', u, u + 0.25, yt, yt + 0.1, 2.5, 2.8); Fc.b('@th_gold', u, u + 0.25, yt - 0.6, yt - 0.5, 2.7, 2.8);
    }
    Fc.b('@bulbs', 0.6, CW - 0.6, 4.2, 4.3, 0.2, 2.6);
    // red tile roof: a hip with gable ends over the central pavilion, flat dark roofs elsewhere
    const rp = (u, y, d) => Fc.P(u, y, d), IN = Fc.P(CW / 2, 21, -3.5);
    quad('@th_lutile', [rp(0, 20.4, -0.9), rp(CW, 20.4, -0.9), rp(CW, 24, -4.0), rp(0, 24, -4.0)], IN);
    quad('@th_lutile', [rp(0, 24, -4.0), rp(CW, 24, -4.0), rp(CW, 20.4, -7.1), rp(0, 20.4, -7.1)], IN);
    tri('@th_lutile', rp(0, 20.4, -0.9), rp(0, 20.4, -7.1), rp(0, 24, -4.0), IN); tri('@th_lutile', rp(CW, 20.4, -0.9), rp(CW, 20.4, -7.1), rp(CW, 24, -4.0), IN);
    Fc.b(WL, 0.05, CW - 0.05, 20.4, 20.45, -0.9, -7.1);
    for (const Fo of [Fw, Fe]) Fo.b('@th_dark', 0, PW, 19.2, 19.35, -0.6, -6.6);
    light({ type: 'point', pos: Fc.P(CW / 2, 3.4, 2.4), color: 0xffd8a0, intensity: 120, distance: 8 }); solid(l, HT);
  }

  // ---- Round 21 (L184): the twin of the Krapp front above, on W 44th St (north side, lot 'broadhurst'), mirrored so the curved corner is at the east end:
  // brown-brick auditorium front with cream terracotta frames, a blank marquee, barred centre windows, a fire escape under a canopy, a deep cornice
  // and stepped parapet, and a taller buff-brick stage house to the west. No names, blank signboards.
  for (const l of lots.filter((o) => o.custom === 'broadhurst')) {
    const W = l.maxX - l.minX, depth = l.maxZ - l.minZ, ZF = l.maxZ, F = { P: (u, y, d) => [l.maxX - u, y, ZF + d], b: (key, u0, u1, y0, y1, d0, d1) => box(key, l.maxX - u0, l.maxX - u1, y0, y1, ZF + d0, ZF + d1) }, HA = 16.3, HS = 23.2, UA = 17.5, RC = 3.4;
    std('bhbrick', 0x3b3631, 0.92); std('bhbuff', 0x36342f, 0.92); std('bhterra', 0x858179, 0.88); std('bhterra2', 0x8d8980, 0.9); std('bhbase', 0x544d47, 0.9); std('bhescut', 0xd8cfb8, 0.85); std('bhring', 0x3a342e, 0.9); std('bhmarq', 0x241a16, 0.65); std('bhbrass', 0x6b542a, 0.5, { metalness: 0.05 }); lit('bhfascia', 0xffc070, 0.04, 0x15120f); std('bhsoff', 0x2a221c, 0.8); std('bhedge', 0x3a2f24, 0.5, { metalness: 0.2 }); std('bhbronze', 0x2c2927, 0.5, { metalness: 0.2 }); std('bhframe', 0x362919, 0.55); std('bhpier', 0x403a34, 0.9); std('bhiron', 0x2a2521, 0.7); std('bhrail', 0x453f38, 0.7);   // L209: dull bronze poster frames, brick-coloured piers, brown iron   // L208: photo-matched dark marquee, bronze door frames   // L186: neutral dark grey-brown brick (the stage house the same brick), grey-cream terracotta
    // L209: coursed brick with pale mortar (0.075 m courses, 0.24 m bricks, 1.2 m tile); UVs are per box face, so the repeat is set per material from the box size
    const bhBrk = (w, h, k = 'br') => { const key = `bh${k}_${w.toFixed(2)}_${h.toFixed(2)}`; if (custom.has('@th_' + key)) return '@th_' + key;
      const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
      g.fillStyle = k === 'st' ? 'rgb(94,92,91)' : 'rgb(98,95,93)'; g.fillRect(0, 0, 128, 128);   // L219: neutral grey-brown brick, 1 px joints
      for (let r = 0; r < 16; r++) for (let n = 0; n < 5; n++) { const x = n * 25.6 + (r % 2 ? 12.8 : 0), sh = (((r * 7 + n * 13) % 5) - 2) * 3; const b = k === 'st' ? [40 + sh, 40 + sh, 42 + sh] : [42 + sh, 41 + sh, 43 + sh];
        g.fillStyle = `rgb(${b[0]},${b[1]},${b[2]})`; g.fillRect(x + 0.5, r * 8 + 0.5, 24.6, 7.0); if (x + 25.6 > 128) g.fillRect(x - 128 + 0.5, r * 8 + 0.5, 24.6, 7.0); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(w / 1.2, h / 1.2);
      custom.set('@th_' + key, new THREE.MeshStandardMaterial({ map: t, color: 0xffffff, roughness: 0.92, metalness: 0 })); return '@th_' + key; };
    { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgb(40,62,66)'); gr.addColorStop(1, 'rgb(30,34,38)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 128);
      g.fillStyle = 'rgb(58,46,40)'; for (const y of [22, 60, 98]) g.fillRect(6, y, 52, 4);   // abstract poster: a muted gradient with a few bars, no lettering
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      custom.set('@th_bhpost', new THREE.MeshStandardMaterial({ map: t, color: 0xffffff, roughness: 0.7, metalness: 0, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.22 })); }
    const BR = '@th_bhbrick', BF = '@th_bhbuff', T = '@th_bhterra', T2 = '@th_bhterra2', BS = '@th_bhbase', GR = '@th_groove', IR = '@th_bhiron', DK = '@th_dark', SL = '@th_slate';
    // massing: curved corner in five slices, the auditorium block, the stage house
    const cd = (u) => -RC + Math.sqrt(RC * RC - (RC - u) * (RC - u));
    const NS = 5;
    for (let k = 0; k < NS; k++) {
      const ua = RC * k / NS, ub = RC * (k + 1) / NS, dk = cd((ua + ub) / 2);
      F.b(bhBrk(ub - ua, HA + 0.5), ua, ub, 0, HA + 0.5, dk, -depth);
      F.b('@th_granite', ua, ub, 0, 0.9, dk, dk + 0.12);
      if (k === 0 || k === NS - 1) F.b(T, ua, ub, 0.9, HA + 0.5, dk, dk + 0.1);
      F.b(T, ua - 0.02, ub + 0.02, 5.3, 5.5, dk, dk + 0.2); F.b(T, ua - 0.02, ub + 0.02, 13.0, 14.0, dk, dk + 0.25); F.b(T, ua - 0.02, ub + 0.02, HA + 0.5, HA + 0.7, dk, dk + 0.6);
      F.b(T, ua - 0.02, ub + 0.02, 14.0, 14.2, dk, dk + 0.75); F.b(T2, ua - 0.02, ub + 0.02, 14.2, 14.3, dk, dk + 0.7);   // the deep cornice sweeps round the curved corner
      // the oval escutcheon (about 1.3 m by 1.8 m, L194: larger, paler, in a darker ring), clipped to each slice so it follows the curve
      if (k >= 1 && k <= 3) for (const [sc, key, r0, r1] of [[1.08, '@th_bhring', 0.2, 0.3], [1, '@th_bhescut', 0.25, 0.38]]) for (let r = 0; r < 12; r++) {   // L199: lower (centre y 12.05, between the window lintel and the cornice band), 12 slices, a dark ring round a pale plate
        const R = 0.76 * sc, dy0 = -R + 2 * R * r / 12, dy1 = dy0 + 2 * R / 12, m = Math.max(Math.abs(dy0), Math.abs(dy1)), hw = 0.55 * sc * Math.sqrt(Math.max(0.02, 1 - (m / R) * (m / R)));
        const a0 = Math.max(1.7 - hw, ua), a1 = Math.min(1.7 + hw, ub);
        if (a1 - a0 > 0.03) F.b(key, a0, a1, 12.05 + dy0, 12.05 + dy1, dk + r0, dk + r1);
      }
      if (k === 1 || k === 3) F.b(T2, ua + 0.1, ub - 0.1, 12.95, 13.3, dk + 0.25, dk + 0.35);   // garland swags either side
    }
    F.b(bhBrk(UA - RC, HA), RC, UA, 0, HA, 0, -depth); F.b(bhBrk(W - UA, HS, 'st'), UA, W, 0, HS, 0, -depth);
    // ground storey, auditorium: granite water table, brown band, cream ashlar with joint lines, three double lobby doors, blank display boxes, a stage door
    const DD = [[3.9, 5.4], [6.0, 7.5], [8.1, 9.6]], gaps = [...DD.map(([a, z]) => [a - 0.2, z + 0.2, 3.9]), [13.6 - 0.2, 15.2 + 0.2, 3.1]];
    F.b('@th_granite', RC, UA, 0, 0.9, 0, 0.15); F.b(BS, RC, UA, 0.9, 1.3, 0, 0.12);
    { let segs = [[RC, UA]]; for (const [ga, gz, gt] of gaps) { if (1.3 >= gt) continue; segs = segs.flatMap(([s0, e0]) => (gz <= s0 || ga >= e0) ? [[s0, e0]] : [[s0, Math.min(e0, ga)], [Math.max(s0, gz), e0]]).filter(([s0, e0]) => e0 - s0 > 0.02); }
      for (const [s0, e0] of segs) F.b(bhBrk(e0 - s0, 2.6), s0, e0, 1.3, 3.9, 0, 0.1); }   // L209: the same cut as cutBox, each pier its own brick repeat
    F.b(bhBrk(UA - RC, 1.4), RC, UA, 3.9, 5.3, 0, 0.1);   // L186: dark brick piers and walls (no cream ashlar)
    F.b(T, RC, UA, 5.3, 5.5, 0, 0.3);
    // recessed glass double doors with thin brass frames (no stone surrounds)
    for (const [a, z] of DD) {
      const mid = (a + z) / 2;
      F.b(DK, a, z, 0.1, 3.6, 0, 0.1); F.b('@th_lobby', a + 0.07, z - 0.07, 0.3, 2.6, 0.1, 0.14); F.b('@th_lobby', a + 0.07, z - 0.07, 2.7, 3.45, 0.1, 0.14);
      F.b('@th_bhbronze', mid - 0.04, mid + 0.04, 0.2, 3.5, 0.1, 0.24); F.b('@th_bhbronze', a - 0.05, z + 0.05, 3.6, 3.7, 0, 0.15);
    }
    F.b(DK, 13.6, 15.2, 0.1, 3.1, 0, 0.1); F.b('@th_leaf', 13.7, 15.1, 0.2, 2.8, 0.1, 0.16);
    for (const [a, z] of [[10.4, 11.5], [12.0, 13.1], [16.0, 17.0]]) { F.b('@th_bhframe', a - 0.1, z + 0.1, 1.1, 3.3, 0.1, 0.2); F.b('@th_bhpost', a + 0.05, z - 0.05, 1.3, 3.1, 0.2, 0.26); }
    // marquee: a blank dark fascia with a gold edge and bulbs under it
    F.b('@th_bhmarq', 3.0, 16.6, 4.4, 5.5, 0, 2.2); F.b('@th_bhbrass', 3.0, 16.6, 5.5, 5.6, 1.9, 2.2); F.b('@th_bhbrass', 3.0, 16.6, 4.4, 4.5, 2.1, 2.2); F.b('@th_bhsoff', 3.0, 16.6, 4.36, 4.4, 0.05, 2.2);   // L208: dark charcoal soffit with small warm downlights (photo), not a lit slab
    for (let i = 0; i < 9; i++) for (const d of [0.7, 1.5]) { const u = 3.8 + 1.4 * i; F.b('@bulbs', u - 0.09, u + 0.09, 4.3, 4.4, d - 0.09, d + 0.09); }
    F.b('@th_bhfascia', 3.4, 16.2, 4.6, 5.3, 2.2, 2.26);   // L194: a lit blank fascia panel in a gold border with a bulb row, no lettering
    for (const [y0, y1] of [[4.53, 4.63], [5.27, 5.37]]) F.b('@th_bhbrass', 3.3, 16.3, y0, y1, 2.2, 2.3); for (const u of [3.3, 16.2]) F.b('@th_bhbrass', u, u + 0.1, 4.53, 5.37, 2.2, 2.3);
    F.b('@th_bhedge', 3.2, 16.4, 5.42, 5.5, 2.2, 2.26); F.b('@th_bhedge', 3.2, 16.4, 4.4, 4.48, 2.2, 2.26);
    // curved corner: a small entrance with a glass transom, a broken pediment on console blocks, a third-floor window, an escutcheon
    { const dk = cd(1.7);
      F.b(T, 1.3, 2.1, 0.9, 3.2, dk, dk + 0.12); F.b(DK, 1.4, 2.0, 0.1, 2.7, dk + 0.12, dk + 0.15); F.b('@th_lobby', 1.45, 1.95, 0.3, 2.65, dk + 0.15, dk + 0.18); F.b('@th_lobby', 1.4, 2.0, 2.7, 3.15, dk + 0.15, dk + 0.18);
      for (const u of [1.25, 1.95]) F.b(T, u, u + 0.15, 3.2, 3.6, dk + 0.05, dk + 0.3);
      F.b(T, 1.2, 1.78, 3.6, 3.7, dk + 0.05, dk + 0.3); F.b(T, 1.62, 2.2, 3.6, 3.7, dk + 0.05, dk + 0.3); F.b(T, 1.25, 1.55, 3.7, 3.85, dk + 0.05, dk + 0.25); F.b(T, 1.85, 2.15, 3.7, 3.85, dk + 0.05, dk + 0.25);
      win(F, 1.7, 0.8, 9.4, 11.0, dk + 0.1, false, T, 0.5); light({ type: 'point', pos: F.P(1.7, 12.4, 1.4), color: 0xffe0b0, intensity: 40, distance: 6 }); }
    // upper auditorium: cream pilasters with stylised capitals, two bays of three windows, an iron fire escape under a sheet-metal canopy
    for (const [a, z] of [[RC, RC + 0.5], [10.25, 10.75], [UA - 0.5, UA]]) { F.b(T, a, z, 5.5, 12.2, 0, 0.18); F.b(T, a - 0.1, z + 0.1, 12.2, 12.8, 0, 0.26); F.b(T2, a - 0.02, z + 0.02, 12.45, 12.6, 0.26, 0.3); }
    for (const u of [5.2, 7.1, 9.0, 11.9, 13.9, 15.9]) { win(F, u, 1.1, 6.2, 8.2, 0.1, false, T, 0.3); win(F, u, 1.1, 9.5, 11.5, 0.1, false, T, 0.3); }
    F.b(IR, 4.0, 17.0, 8.75, 8.8, 0, 1.5); for (let u = 4.0; u <= 16.9; u += 0.9) F.b(IR, u, u + 0.04, 8.62, 8.75, 0, 1.5);   // L194: an open deck on joists, not a solid slab
    for (let u = 4.0; u <= 17.0; u += 0.2) F.b('@th_bhrail', u, u + 0.03, 8.9, 9.8, 1.45, 1.48);
    F.b(IR, 4.0, 17.0, 9.8, 9.86, 1.43, 1.5); F.b(IR, 4.0, 4.06, 8.9, 9.8, 0, 1.5); F.b(IR, 16.94, 17.0, 8.9, 9.8, 0, 1.5);
    for (const u of [4.0 + 13 / 3, 4.0 + 26 / 3]) F.b(T2, u - 0.2, u + 0.2, 9.0, 9.5, 1.44, 1.5);
    F.b(IR, 4.0, 17.0, 12.0, 12.05, 0, 0.7); for (const u of [4.3, 10.5, 16.7]) F.b(IR, u - 0.03, u + 0.03, 8.9, 12.0, 0.64, 0.7);   // L186: a thin rail canopy, not a slab
    F.b(T, RC, UA, 12.8, 13.0, 0, 0.45); F.b(T2, RC, UA, 13.0, 13.5, 0, 0.18); for (let u = RC + 0.2; u < UA - 0.3; u += 0.35) F.b(T, u, u + 0.2, 13.1, 13.4, 0.18, 0.24);
    F.b(T, RC - 0.05, UA, 13.5, 14.0, 0, 0.8); F.b(T, RC - 0.05, UA, 13.5, 13.6, 0.8, 0.85);
    disc(F, 10.5, 13.25, 0.4, 0.24, T2); for (const s of [-1, 1]) F.b(T2, 10.5 + s * 0.6 - 0.15, 10.5 + s * 0.6 + 0.15, 13.05, 13.45, 0.24, 0.3);
    for (let u = RC; u < UA - 0.3; u += 0.5) F.b(BR, u, u + 0.3, 14.0, 14.3, 0, 0.12);             // brick corbels under the parapet
    F.b(T, RC, UA, HA, HA + 0.15, -0.05, 0.25); F.b(BR, 8.5, 12.5, HA, HA + 0.35, -0.0, -depth * 0.4); F.b(T, 8.4, 12.6, HA + 0.35, HA + 0.5, -0.05, 0.25);
    // stage house: granite water table, a double-height door and a lower door with a blank signboard, five arched sashes a floor, lozenges, a corbelled parapet
    F.b('@th_granite', UA, W, 0, 0.9, 0, 0.15); F.b(BS, UA, W, 0.9, 1.3, 0, 0.1);
    F.b(DK, 27.4, 30.0, 0.1, 4.8, 0, 0.1); F.b('@th_leaf', 27.55, 29.85, 0.1, 4.6, 0.1, 0.16); F.b(IR, 28.66, 28.74, 0.1, 4.6, 0.16, 0.2); F.b(T, 27.3, 30.1, 4.8, 5.0, 0, 0.25);
    F.b(DK, 19.6, 22.0, 0.1, 2.6, 0, 0.1); F.b('@th_leaf', 19.7, 21.9, 0.1, 2.5, 0.1, 0.16); F.b(T, 19.5, 22.1, 2.6, 2.75, 0, 0.25);
    for (const u of [23.4, 25.1]) { F.b(T, u - 0.8, u + 0.8, 1.5, 3.5, 0, 0.12); F.b(DK, u - 0.65, u + 0.65, 1.65, 3.35, 0.12, 0.2); }
    for (let f = 0; f < 4; f++) {
      const y0 = 9.1 + 3.4 * f;
      for (let k = 0; k < 5; k++) win(F, 19.4 + 2.4 * k, 1.0, y0, y0 + 1.9, 0.1, true, T, 0.25);
      for (let k = 0; k < 4; k++) { const u = 20.6 + 2.4 * k, yc = y0 + 0.95; F.b('@th_bhpier', u - 0.08, u + 0.08, yc - 0.45, yc + 0.45, 0, 0.1); F.b('@th_bhpier', u - 0.22, u + 0.22, yc - 0.15, yc + 0.15, 0, 0.1); }
    }
    F.b(IR, UA, 23.2, 8.75, 8.9, 0, 1.2); for (let u = UA; u <= 23.2; u += 0.2) F.b(IR, u, u + 0.03, 8.9, 9.8, 1.15, 1.18); F.b(IR, UA, 23.2, 9.8, 9.86, 1.13, 1.2);
    F.b(IR, UA + 0.4, 23.2, 12.2, 12.35, 0, 1.0); for (let u = UA + 0.4; u <= 23.2; u += 0.2) F.b(IR, u, u + 0.03, 12.35, 13.2, 0.95, 0.98); F.b(IR, UA + 0.4, 23.2, 13.2, 13.26, 0.93, 1.0);
    for (const y of [15.6, 19.0]) {   // the two upper landings, with ladders
      F.b(IR, UA + 0.4, 23.2, y, y + 0.15, 0, 1.0); for (let u = UA + 0.4; u <= 23.2; u += 0.2) F.b(IR, u, u + 0.03, y + 0.15, y + 1.0, 0.95, 0.98); F.b(IR, UA + 0.4, 23.2, y + 1.0, y + 1.06, 0.93, 1.0);
      for (const lu of [22.9, 23.1]) F.b(IR, lu, lu + 0.05, y - 3.4, y, 0.9, 0.95);
    }
    for (let i = 0; i < 10; i++) { const u = 23.2 + i * 0.38, ht = 8.75 - (i + 1) * 0.42; F.b(IR, u, u + 0.4, ht, ht + 0.1, 0.55, 1.15); F.b(IR, u, u + 0.03, ht + 0.1, ht + 0.95, 1.1, 1.13); }
    for (let u = 19.2; u < W - 0.5; u += 0.6) F.b(BF, u, u + 0.35, 22.3, 22.6, 0, 0.18);
    F.b(T, UA, W, 23.0, 23.2, -0.05, 0.28); F.b(T, UA, W, 22.6, 22.7, 0, 0.1);
    F.b('@th_brown', 20.5, 24.0, HS, HS + 1.8, -depth + 6, -depth + 9); F.b(DK, 20.4, 24.1, HS + 1.8, HS + 2.0, -depth + 5.9, -depth + 9.1);
    // Broadhurst differences: barred centre windows, vertical terracotta strips in the brick, a deeper cornice
    for (const u of [9.0, 11.9]) for (let b = -0.4; b <= 0.41; b += 0.2) F.b(IR, u + b - 0.02, u + b + 0.02, 6.2, 8.2, 0.16, 0.2);
    for (const u of [6.15, 8.05, 12.9, 14.9]) F.b('@th_bhpier', u - 0.12, u + 0.12, 5.5, 12.4, 0, 0.1);
    F.b(T, RC - 0.05, UA, 14.0, 14.2, 0, 1.05); F.b(T2, RC - 0.05, UA, 14.2, 14.3, 0.4, 1.0);
    light({ type: 'point', pos: F.P(9, 3.2, 2.2), color: 0xffd8a0, intensity: 260, distance: 13 }); light({ type: 'point', pos: F.P(14.5, 3.2, 2.2), color: 0xffd8a0, intensity: 120, distance: 9 }); solid(l, HS);
  }

  // ---- Round 22 (L187): Spanish-style 1927 theatre front on W 44th St (north side, lot 'majestic'): gold brick, buff terracotta rusticated base, a blank cast-iron marquee,
  // two fire-escape galleries under green tile canopies, blank brick with terracotta panels and a Palladian blind window at the west end, and a taller, narrower stage house to the east
  // with five sashes a floor and arched, pilastered top windows. No names, blank signboards.
  for (const l of lots.filter((o) => o.custom === 'majestic')) {
    const W = l.maxX - l.minX, depth = l.maxZ - l.minZ, F = mk(l.maxZ, 1, l.minX, l.maxX), HA = 21.5, HS = 26, UA = 28;
    std('mjbrick', 0x6a5e4c, 0.92); std('mjterra', 0x867b64, 0.88); std('mjterra2', 0x8e8468, 0.9); std('mjbase', 0x82765d, 0.9); std('mjtile', 0x3c5444, 0.8);
    std('mjcast', 0x5e625a, 0.7); std('mjrib', 0x645f52, 0.8); std('mjroof', 0x4a4a46, 0.9); std('mjdkbrick', 0x4a3c2c, 0.95);
    const BR = '@th_mjbrick', T = '@th_mjterra', T2 = '@th_mjterra2', BS = '@th_mjbase', TL = '@th_mjtile', GR = '@th_groove', IR = '@th_iron', DK = '@th_dark', GL = '@th_gold';
    F.b(BR, 0, UA, 0, HA, 0, -depth); F.b(BR, UA, W, 0, HS, 0, -depth);
    // ground storey: granite water table, buff rusticated terracotta with joint lines, wide ovolo band
    const DD = [[3.0, 4.5], [5.0, 6.5], [7.0, 8.5], [9.0, 10.5]], ED = [[12.0, 13.2], [13.9, 15.1], [15.8, 17.0]], SD = [[31.0, 33.4], [38.0, 40.4]];
    const gaps = [...DD.map(([a, z]) => [a - 0.2, z + 0.2, 3.9]), ...ED.map(([a, z]) => [a - 0.1, z + 0.1, 3.0]), ...SD.map(([a, z]) => [a - 0.1, z + 0.1, 2.9])];
    F.b('@th_granite', 0, W, 0, 0.9, 0, 0.15); cutBox(F, BS, 0, W, 0.9, 5.3, 0, 0.1, gaps);
    for (const y of [1.8, 2.7, 3.6, 4.5]) cutBox(F, GR, 0, W, y, y + 0.05, 0.1, 0.13, gaps);
    F.b(T, 0, W, 5.3, 5.8, 0, 0.3); F.b(T2, 0, W, 5.45, 5.65, 0.3, 0.38);
    for (const [a, z] of DD) {   // four pairs of glass doors in brass frames
      const mid = (a + z) / 2;
      F.b(DK, a, z, 0.1, 3.7, 0, 0.1); F.b('@th_lobby', a + 0.07, z - 0.07, 0.3, 2.7, 0.1, 0.14); F.b('@th_lobby', a + 0.07, z - 0.07, 2.8, 3.55, 0.1, 0.14);
      F.b(GL, mid - 0.04, mid + 0.04, 0.2, 3.6, 0.1, 0.24); F.b(GL, a - 0.05, z + 0.05, 3.7, 3.8, 0, 0.15);
    }
    for (const [a, z] of ED) { F.b(DK, a, z, 0.1, 2.9, 0, 0.1); F.b('@th_leaf', a + 0.08, z - 0.08, 0.1, 2.8, 0.1, 0.16); F.b(T, a - 0.1, z + 0.1, 2.9, 3.05, 0, 0.2); }   // metal exit doors
    for (const [a, z] of SD) { F.b(DK, a, z, 0.1, 2.8, 0, 0.1); F.b('@th_leaf', a + 0.1, z - 0.1, 0.1, 2.7, 0.1, 0.16); F.b(T, a - 0.1, z + 0.1, 2.8, 2.95, 0, 0.2); }
    for (const [a, z] of [[18.6, 20.6], [21.2, 23.2], [34.4, 37.0], [41.2, 43.2]]) {
      F.b(GL, a - 0.1, z + 0.1, 1.1, 3.4, 0.1, 0.2); F.b(DK, a, z, 1.2, 3.3, 0.2, 0.3);   // blank display boxes
      F.b(T2, a - 0.22, a - 0.1, 0.98, 3.52, 0.1, 0.24); F.b(T2, z + 0.1, z + 0.22, 0.98, 3.52, 0.1, 0.24);   // moulded surround
      F.b(T2, a - 0.1, z + 0.1, 0.98, 1.1, 0.1, 0.24); F.b(T2, a - 0.1, z + 0.1, 3.4, 3.52, 0.1, 0.24);
    }
    // marquee: a blank dark cast-iron fascia, gold edge and bulbs, a row of scroll blocks
    F.b('@th_mjcast', 2.4, 17.8, 4.3, 5.4, 0, 2.6); F.b(GL, 2.4, 17.8, 5.4, 5.5, 2.3, 2.6); F.b(GL, 2.4, 17.8, 4.3, 4.4, 2.5, 2.6); F.b('@bulbs', 2.6, 17.6, 4.25, 4.3, 0.2, 2.4);
    for (let u = 2.7; u < 17.6; u += 0.35) F.b('@th_mjrib', u, u + 0.08, 4.5, 5.2, 2.6, 2.7);   // scroll ribs
    F.b(GL, 2.4, 17.8, 4.82, 4.9, 2.6, 2.7);
    // upper auditorium: two iron galleries with sloping green tile canopies, a terracotta band, blank brick with square panels, balconettes, parapet
    for (const [yd, yc] of [[7.0, 9.3], [10.6, 12.9]]) {
      F.b('@th_mjdkbrick', 3.0, UA, yd + 0.15, yc, 0, 0.1);   // darker brick behind the gallery
      F.b(IR, 3.0, UA, yd, yd + 0.15, 0, 2.12); F.b(IR, 3.0, UA, yd - 0.1, yd + 0.15, 2.12, 2.2);
      for (let u = 3.1; u <= UA - 0.1; u += 0.22) F.b(IR, u, u + 0.05, yd + 0.15, yd + 1.05, 2.12, 2.17);
      F.b(IR, 3.0, UA, yd + 1.05, yd + 1.11, 2.13, 2.2); F.b(IR, 3.0, 3.06, yd + 0.15, yd + 1.1, 0, 2.2); F.b(IR, UA - 0.06, UA, yd + 0.15, yd + 1.1, 0, 2.2);
      F.b(IR, 3.0, UA, yd + 0.58, yd + 0.64, 2.14, 2.18);
      for (let i = 0; i < 6; i++) {   // overlapping sloping tile courses, butted to the wall
        const z1 = 2.45 - i * 0.4, z0 = Math.max(0, z1 - 0.5), y0 = yc + i * 0.16;
        F.b(TL, 3.0, UA, y0, y0 + 0.2, z0, z1); F.b(IR, 2.94, 3.06, y0 - 0.02, y0 + 0.22, z0, z1); F.b(IR, UA - 0.06, UA + 0.06, y0 - 0.02, y0 + 0.22, z0, z1);
      }
      F.b(IR, 3.0, UA, yc - 0.03, yc + 0.06, 2.45, 2.53); F.b(IR, 3.0, UA, yc - 0.08, yc, 2.08, 2.22);
      for (let u = 4.0; u < UA - 0.5; u += 2.6) {   // braced posts and stepped under-floor brackets
        F.b(IR, u - 0.04, u + 0.04, yd + 0.15, yc - 0.08, 2.11, 2.21);
        for (const [k, z0, z1] of [[0, 1.6, 2.1], [1, 1.0, 1.6], [2, 0.1, 1.0]]) F.b(IR, u - 0.04, u + 0.04, yd - 0.1 * (k + 1), yd - 0.1 * k, z0, z1);
      }
      light({ type: 'point', pos: F.P(15.5, yd + 1.6, 1.2), color: 0xffc888, intensity: 30, distance: 6 });
    }
    F.b(T, 0, UA, 14.4, 14.9, 0, 0.45); F.b(T2, 0, UA, 14.9, 15.1, 0, 0.2); for (let u = 0.2; u < UA - 0.3; u += 0.4) F.b(T, u, u + 0.2, 14.6, 14.85, 0.45, 0.5);
    for (const y of [16.0, 17.6]) for (let u = 7.0; u < UA - 0.5; u += 1.8) F.b(T, u, u + 0.6, y, y + 0.6, 0, 0.08);   // square terracotta panels
    for (const u of [9.5, 16.5, 23.5]) {   // false balconettes: corbels and a railing
      F.b(T, u - 1.0, u + 1.0, 19.0, 19.3, 0, 0.55); for (let k = -4; k <= 4; k++) F.b(T2, u + k * 0.22 - 0.04, u + k * 0.22 + 0.04, 18.7, 19.0, 0.1, 0.45);
      for (let k = -4; k <= 4; k++) F.b(IR, u + k * 0.22 - 0.02, u + k * 0.22 + 0.02, 19.3, 20.0, 0.5, 0.53); F.b(T, u - 1.0, u + 1.0, 20.0, 20.1, 0.45, 0.58);
    }
    F.b(T, 0, UA, HA - 0.7, HA, 0, 0.7); for (let u = 0.2; u < UA - 0.3; u += 0.6) F.b(T2, u, u + 0.3, HA - 1.2, HA - 0.7, 0, 0.4);
    F.b(BR, 0, UA, HA, HA + 0.7, -0.4, 0); F.b(T, 0, UA, HA + 0.7, HA + 0.9, -0.45, 0.1); F.b(BR, 0, 14, HA + 0.9, HA + 1.3, -0.4, 0);
    F.b(BR, 0, 8, HA + 1.3, HA + 1.7, -0.4, 0);
    for (let u = 8.3; u < 13.9; u += 0.6) F.b(T2, u, u + 0.1, HA + 1.3, HA + 1.8, -0.15, -0.05);
    F.b(T2, 8, 14, HA + 1.8, HA + 1.88, -0.2, 0);
    // roofs: dark roofing slabs so the tops do not read as brick
    F.b('@th_mjroof', 0.3, UA, HA, HA + 0.12, -0.4, -(depth - 0.3)); F.b('@th_mjroof', UA, W - 0.3, HS, HS + 0.12, -0.4, -(depth - 0.3));
    for (const u of [1.0, 14.0, 27.0]) { F.b(T, u - 0.3, u + 0.3, HA + 0.9, HA + 1.4, -0.35, 0.05); F.b(T2, u - 0.18, u + 0.18, HA + 1.4, HA + 1.9, -0.28, -0.02); }
    // the Palladian blind window at the west end: terracotta frame, twisted columns, arched tympanum, finial
    F.b(T, 0.9, 1.3, 14.0, 20.6, 0, 0.25); F.b(T, 4.1, 4.5, 14.0, 20.6, 0, 0.25); F.b(T, 1.3, 4.1, 14.0, 15.2, 0, 0.25); F.b(T, 1.3, 4.1, 19.0, 20.2, 0, 0.25); F.b(T, 1.3, 4.1, 20.2, 20.6, 0, 0.12);   // deep surround
    F.b(DK, 1.3, 4.1, 15.2, 19.0, 0.06, 0.1); win(F, 2.7, 2.0, 15.2, 19.0, 0.1, true, null, 0);
    for (const u of [1.45, 3.75]) for (let y = 15.0; y < 19.4; y += 0.4) F.b(T2, u + (Math.round(y / 0.4) % 2 ? 0.04 : -0.04), u + 0.2 + (Math.round(y / 0.4) % 2 ? 0.04 : -0.04), y, y + 0.4, 0.12, 0.3);
    for (let k = 0; k < 3; k++) { const hw = 1.5 - k * 0.4; F.b(T, 2.7 - hw, 2.7 + hw, 20.2 + k * 0.1, 20.3 + k * 0.1, 0.12, 0.3); }
    F.b(T, 0.9, 4.5, 14.0, 14.5, 0.12, 0.35); F.b(T2, 2.4, 3.0, 20.6, 21.3, 0.02, 0.2);
    // stage house: band course, five sashes a floor on floors 3-6, terracotta sills, pilastered arched top windows, cornice and finials, two blank signboards
    F.b('@th_granite', UA, W, 0, 0.9, 0, 0.15); F.b(T, UA, W, 7.6, 7.9, 0, 0.2);
    F.b(DK, 31.0, 41.0, 5.9, 7.5, 0.2, 0.32); F.b(GL, 30.9, 41.1, 7.5, 7.6, 0.2, 0.34); F.b(GL, 30.9, 41.1, 5.85, 5.95, 0.2, 0.34);
    for (let f = 0; f < 4; f++) {
      const y0 = 8.2 + 3.5 * f;
      for (let k = 0; k < 5; k++) win(F, 30 + 2.8 * k, 1.2, y0, y0 + 2.0, 0.1, f === 3, T, 0.25);
      if (f === 3) for (let k = 0; k < 5; k++) { const u = 30 + 2.8 * k; F.b(T, u - 0.2, u + 0.2, y0 + 2.85, y0 + 3.2, 0.05, 0.2); F.b(T2, u - 0.7, u + 0.7, y0 + 3.2, y0 + 3.4, 0.05, 0.18); }
    }
    for (let k = -1; k < 5; k++) ionic(F, 31.4 + 2.8 * k, 18.7, 22.4, 0.4, T2, 0.02, 0.2);
    F.b(T, UA, W, HS - 1.2, HS, 0, 0.75); for (let u = UA + 0.2; u < W - 0.2; u += 0.6) F.b(T2, u, u + 0.3, HS - 1.7, HS - 1.2, 0, 0.4);
    F.b(BR, UA, W, HS, HS + 0.6, -0.4, 0); F.b(T, UA, W, HS + 0.6, HS + 0.8, -0.45, 0.1);
    for (let u = UA + 1.0; u < W - 0.3; u += 2.8) { F.b(T, u - 0.2, u + 0.2, HS + 0.8, HS + 1.2, -0.32, 0.02); F.b(T2, u - 0.12, u + 0.12, HS + 1.2, HS + 1.6, -0.26, -0.04); }
    light({ type: 'point', pos: F.P(9, 3.2, 2.2), color: 0xffd8a0, intensity: 140, distance: 9 }); solid(l, HS);
  }

  // ---- Round 23 (L191): 1923 Krapp-style auditorium on W 46th St with a narrow white terracotta entrance wing on W 45th St (generic lot 'lot47'): plain buff brick with diaper
  // patterning, a carriage portal and stage door at the base, pilaster strips, a modillion cornice; a 6 m, three-storey white terracotta wing at the east end of the 45th St face. No names.
  for (const l of lots.filter((o) => o.custom === 'imperial')) {
    const W = l.maxX - l.minX, depth = l.maxZ - l.minZ, HM = 22, HR = 15, DA = 30, WWd = 6.1;
    std('imbuff', 0xd2b693, 0.92); std('imbuffd', 0xcea872, 0.95); std('imbuffl', 0xe6bc88, 0.9); std('imrear', 0x6c6256, 0.93); std('imwhite', 0xa6a398, 0.85); std('imcorn', 0x6a6158, 0.85); std('imband', 0x5a4a3c, 0.9);
    const BR = '@th_imbuff', DP = '@th_imbuffd', PL = '@th_imbuffl', RB = '@th_imrear', T = '@th_imwhite', IR = '@th_iron', DK = '@th_dark';
    const F = mk(l.minZ, -1, l.minX, l.maxX), F2 = mk(l.maxZ, 1, l.minX, l.maxX), Fw = mk(l.maxZ + 0.4, 1, l.maxX - WWd, l.maxX);
    // massing: the 30 m deep auditorium on 46th, a lower rear block toward 45th
    F.b(BR, 0, W, 0, HM, 0, -DA); F.b(RB, 0, W, 0, HR, -DA, -depth);
    // ---- 46th St: base with a wide carriage portal, a stage door and exit doors
    const gaps = [[0.8, 2.4, 2.8], [5.0, 9.0, 3.4], [12.4, 14.0, 2.8], [23.6, 25.2, 2.8], [28.6, 30.2, 2.8]];
    // L194: a plain plinth, buff brick, a dark red-brown band and one more brick course (no rusticated blocks, so no pale block-end jambs)
    cutBox(F, '@th_granite', 0, W, 0, 0.9, 0, 0.3, gaps); cutBox(F, '@th_granite', -0.05, W + 0.05, 0.9, 1.0, 0, 0.36, gaps);
    cutBox(F, DP, 0, W, 1.0, 3.2, 0, 0.08, gaps); cutBox(F, '@th_imband', 0, W, 3.2, 4.2, 0, 0.08, gaps); cutBox(F, DP, 0, W, 4.2, 4.6, 0, 0.08, gaps);
    F.b(T, -0.1, W + 0.1, 4.6, 4.9, 0, 0.3);
    leaves(F, 0.8, 2.4, 1, 2.8, false, 0.1); leaves(F, 5.0, 9.0, 2, 3.4, false, 0.1); leaves(F, 12.4, 14.0, 1, 2.8, false, 0.1); leaves(F, 23.6, 25.2, 1, 2.8, false, 0.1); leaves(F, 28.6, 30.2, 1, 2.8, false, 0.1);
    F.b('metal_dark', 4.6, 9.4, 3.9, 4.2, 0, 1.2); F.b('@th_gold', 4.6, 9.4, 4.2, 4.28, 0.9, 1.2);   // a plain blank canopy over the portal
    for (const u of [17.0, 19.6]) { F.b('@th_imcorn', u - 0.6, u + 0.6, 1.4, 3.3, 0, 0.1); F.b(DK, u - 0.5, u + 0.5, 1.5, 3.2, 0.1, 0.16); }
    // upper storeys: pilaster strips, sashes, diaper lozenge bands in the spandrels
    const NB = 6, BW = W / NB, FY = [5.9, 9.6, 13.3, 17.0];
    for (const [a, z] of [[0, 0.6], [W - 0.6, W]]) F.b(PL, a, z, 4.9, 20.3, 0, 0.14);   // end piers only; the real wall is blank brick
    for (const y0 of [9.6, 13.3]) win(F, 1.4, 0.8, y0, y0 + 1.5, 0.04, false, null, 0.1);   // two narrow slit windows
    for (const u of [8.2, 14.6]) F.b('@th_dark', u - 0.7, u + 0.7, 7.5, 9.1, 0, 0.1);   // dark fire-escape exit doorways
    const lat = (y0, y1) => { const rowsN = Math.max(1, Math.round((y1 - y0) / 0.55)); for (let r = 0; r < rowsN; r++) { const yc = y0 + (r + 0.5) * (y1 - y0) / rowsN; for (let u = (r % 2 ? 0.7 : 0.3); u < W - 0.3; u += 0.8) if (!(Math.abs(((u / BW) % 1) ) < 0.05 || Math.abs(((u / BW) % 1) - 1) < 0.05)) F.b(DP, u - 0.14, u + 0.14, yc - 0.14, yc + 0.14, 0, 0.05); } };
    lat(18.2, 20.1);
    // cornice: a string course, modillions, the projecting slab, parapet cap
    F.b('@th_imcorn', -0.05, W + 0.05, 20.3, 20.5, 0, 0.2);
    for (let u = 0.2; u < W - 0.2; u += 1.1) F.b('@th_imcorn', u, u + 0.5, 20.5, 20.95, 0, 0.5);
    F.b('@th_imcorn', -0.1, W + 0.1, 20.95, 21.35, -0.05, 0.75); F.b('@th_imcorn', -0.05, W + 0.05, 21.8, 22.0, -0.05, 0.22);
    // one long fire-escape gallery on the east half
    for (const y of [9.4]) {
      F.b(IR, 5.0, 19.6, y - 0.15, y, 0, 1.2); for (let u = 5.0; u <= 19.6; u += 0.22) F.b(IR, u, u + 0.03, y, y + 0.95, 1.15, 1.18); F.b(IR, 5.0, 19.6, y + 0.95, y + 1.01, 1.13, 1.2);
    }
    // roofs: dark roofing slabs and a low brick stair/bulkhead
    F.b('@th_mansard', 0.3, W - 0.3, HM, HM + 0.1, -0.4, -(DA - 0.3)); F.b('@th_mansard', 0.3, W - 0.3, HR, HR + 0.1, -DA - 0.3, -(depth - 0.4));
    F.b(RB, 20, 29, HM, HM + 3.2, -8, -24); F.b(T, 19.9, 29.1, HM + 3.2, HM + 3.4, -7.9, -24.1);
    // ---- 45th St: plain rear wall with a few sashes, and the narrow white terracotta wing at the east end
    for (const u of [9.0, 20.0]) win(F2, u, 1.0, 8.0, 9.6, 0.1, false, '@th_imcorn', 0.1);
    F2.b(T, -0.05, W - WWd - 0.1, HR - 0.4, HR, 0, 0.3); F2.b(T, -0.05, W - WWd - 0.1, HR, HR + 0.2, -0.05, 0.4);
    Fw.b(T, 0, WWd, 0, 12.5, 0, -0.4);
    Fw.b('@th_granite', -0.02, WWd + 0.02, 0, 0.9, 0, 0.1); Fw.b(DK, 0.9, 5.2, 0.9, 4.2, 0, 0.1);
    leaves(Fw, 1.2, 4.9, 2, 3.2, true, 0.1);
    marq(Fw, 0.5, 5.6, 'BOX OFFICE', 1.8);
    Fw.b('@th_terra2', -0.05, WWd + 0.05, 4.6, 4.9, 0, 0.12); for (const u of [0.25, WWd - 0.25]) Fw.b(PL, u - 0.25, u + 0.25, 5.0, 12.0, 0, 0.1);
    for (const [y0, y1] of [[5.9, 7.9], [8.7, 11.0]]) for (const u of [1.3, 4.6]) win(Fw, u, 1.4, y0, y1, 0, false, null, 0.35);   // dark steel windows, no white surround
    Fw.b(T, -0.05, WWd + 0.05, 11.7, 12.0, 0, 0.5); Fw.b(T, -0.1, WWd + 0.1, 12.0, 12.5, -0.05, 0.7); Fw.b(T, -0.05, WWd + 0.05, 12.5, 12.7, -0.05, 0.2);
    light({ type: 'point', pos: F.P(7, 3.2, 2.2), color: 0xffe4c0, intensity: 55, distance: 8 }); solid(l, HM);
  }

  // ---- Round 24 (L197): 1926 four-storey neo-Renaissance restaurant/office building on W 44th St (generic lot 'lot67'): brick with cream stone pilasters and belt courses,
  // a mullioned shopfront under a blank maroon awning, tall dining-room windows on the second floor, paired sashes above, a modillion cornice. No names or signs.
  for (const l of lots.filter((o) => o.custom === 'dining_front')) {
    const W = l.maxX - l.minX, H = 16.8, BAY = W / 6, dep = l.maxZ - l.minZ;
    // L199: warm buff brick above a cream stone dining-room base, burgundy sloped awnings, brass-framed canopy, a really recessed mahogany door
    std('dfbrick', 0xb99b70, 0.95); std('dfstone', 0xd8ceb2, 0.9); std('dfawn', 0x7a2030, 0.95); std('dfbulk', 0x4a2224, 0.7); std('dfwood', 0x5c2c1c, 0.5); std('dfbrass', 0xd0aa48, 0.35, { metalness: 0.25 }); lit('dfglow', 0xffc880, 0.3, 0x1c1410);
    const BR = '@th_dfbrick', ST = '@th_dfstone', AW = '@th_dfawn', BRS = '@th_dfbrass', WD = '@th_dfwood';
    const F = mk(l.minZ, -1, l.minX, l.maxX), F2 = mk(l.maxZ, 1, l.minX, l.maxX);
    const RD = 0.6;   // door recess depth
    F.b(BR, 0, 11.4, 0, H, 0, -dep); F.b(BR, 14.6, W, 0, H, 0, -dep); F.b(BR, 11.4, 14.6, 4.6, H, 0, -dep); F.b('@th_dark', 11.4, 14.6, 0, 4.6, -RD, -dep);
    // ground storey: granite plinth, maroon bulkhead, mullioned shopfront glass either side of a recessed double door
    const gaps = [[11.4, 14.6, 4.6]];
    cutBox(F, '@th_granite', 0, W, 0, 0.9, 0, 0.2, gaps); cutBox(F, '@th_dfbulk', 0.5, W - 0.5, 0.9, 1.6, 0, 0.12, gaps);
    for (const [a, z] of [[0.6, 11.0], [15.0, W - 0.6]]) {
      F.b('@th_win', a, z, 1.6, 3.6, 0, 0.1);
      const n = Math.max(1, Math.round((z - a) / 1.7));
      for (let k = 0; k <= n; k++) { const u = a + (z - a) * k / n; F.b('@th_mull', u - 0.05, u + 0.05, 1.6, 3.6, 0.1, 0.16); }
      F.b('@th_mull', a, z, 2.9, 2.96, 0.1, 0.16); F.b('@th_mull', a, z, 3.6, 3.7, 0, 0.18);
    }
    for (const [a, z] of [[0, 0.6], [11.0, 11.4], [14.6, 15.0], [W - 0.6, W]]) F.b(ST, a, z, 0.9, 4.6, 0, 0.18);
    // the recess: stone jambs and soffit, mahogany double doors with glass and brass push-bars, a faintly glowing transom, a lantern each side
    F.b(ST, 11.4, 11.52, 0, 4.6, -RD, 0); F.b(ST, 14.48, 14.6, 0, 4.6, -RD, 0); F.b(ST, 11.4, 14.6, 4.5, 4.6, -RD, 0);
    F.b('@th_granite', 11.4, 14.6, 0, 0.1, -RD, 0);
    for (const [a, z] of [[11.52, 12.99], [13.01, 14.48]]) {
      F.b(WD, a, z, 0.05, 3.2, -0.55, -0.42);
      F.b('@th_win', a + 0.14, z - 0.14, 1.0, 3.0, -0.42, -0.39); F.b(WD, a + 0.14, z - 0.14, 2.0, 2.05, -0.42, -0.36);
      F.b(WD, a + 0.14, z - 0.14, 0.4, 0.9, -0.42, -0.38);
    }
    F.b(BRS, 12.7, 12.76, 1.0, 1.04 + 0.5, -0.42, -0.34); F.b(BRS, 13.24, 13.3, 1.0, 1.54, -0.42, -0.34);
    F.b('@th_dfglow', 11.52, 14.48, 3.2, 4.5, -0.55, -0.45); for (const u of [12.07, 13.0, 13.93]) F.b(WD, u - 0.03, u + 0.03, 3.2, 4.5, -0.45, -0.4); F.b(WD, 11.52, 14.48, 3.2, 3.3, -0.45, -0.38);
    for (const u of [11.1, 14.9]) { F.b(BRS, u - 0.07, u + 0.07, 2.6, 2.9, 0.18, 0.34); F.b(BRS, u - 0.03, u + 0.03, 2.9, 3.0, 0.2, 0.3); }
    // blank burgundy fabric awning: a sloped face in eight steps, a vertical valance and cheeks; a brass-framed glass canopy over the door
    for (let i = 0; i < 8; i++) {
      const yt = 4.55 - 0.1 * (i + 1);
      F.b(AW, 0.4, W - 0.4, yt - 0.07, yt, i * 0.3, (i + 1) * 0.3);
      for (const [c0, c1] of [[0.34, 0.4], [W - 0.4, W - 0.34]]) F.b(AW, c0, c1, 3.35, yt, i * 0.3, (i + 1) * 0.3);
    }
    F.b(AW, 0.4, W - 0.4, 3.35, 3.77, 2.38, 2.45);
    F.b('@th_glassb', 11.2, 14.8, 3.55, 3.7, 0.2, 1.5);
    for (const [u0, u1, y0, y1, d0, d1] of [[11.2, 14.8, 3.55, 3.7, 0.2, 0.26], [11.2, 14.8, 3.55, 3.7, 1.44, 1.5], [11.2, 11.26, 3.55, 3.7, 0.2, 1.5], [14.74, 14.8, 3.55, 3.7, 0.2, 1.5]]) F.b(BRS, u0, u1, y0 - 0.02, y1 + 0.02, d0 - 0.02, d1 + 0.02);
    for (const u of [11.25, 14.75]) { F.b(BRS, u - 0.05, u + 0.05, 0, 3.53, 1.42, 1.52); for (let j = 0; j < 3; j++) F.b(BRS, u - 0.025, u + 0.025, 3.0 + 0.17 * j, 3.05 + 0.17 * j + 0.05, 1.1 - 0.35 * j, 1.42 - 0.35 * j); }
    F.b(ST, -0.05, W + 0.05, 4.6, 4.9, 0, 0.3);
    // stone pilasters on the dining storey, brick piers above
    for (let k = 0; k <= 6; k++) { const u = k * BAY, hw = (k === 0 || k === 6) ? 0.3 : 0.5, ua = Math.max(0, u - hw), uz = Math.min(W, u + hw); F.b(ST, ua, uz, 4.9, 8.4, 0, 0.15); F.b(BR, ua, uz, 8.7, 15.4, 0, 0.1); }
    for (let k = 0; k < 6; k++) {
      const u = (k + 0.5) * BAY;
      win(F, u, 2.6, 5.6, 8.0, 0.04, false, ST, 0.3); F.b('@th_mull', u - 1.3, u + 1.3, 6.75, 6.81, 0.1, 0.16);
      for (const s of [-0.9, 0, 0.9]) F.b('@th_mull', u + s - 0.03, u + s + 0.03, 5.6, 8.0, 0.1, 0.16);
      F.b('@th_dfbulk', u - 1.35, u + 1.35, 4.95, 5.5, 0, 0.12);
      // a small burgundy awning at the head of each dining-room window
      for (let i = 0; i < 4; i++) { const yt = 7.95 - 0.1 * (i + 1); F.b(AW, u - 1.5, u + 1.5, yt - 0.06, yt, i * 0.225, (i + 1) * 0.225); for (const c of [-1.5, 1.46]) F.b(AW, u + c, u + c + 0.04, 7.55, yt, i * 0.225, (i + 1) * 0.225); }
      F.b(AW, u - 1.5, u + 1.5, 7.3, 7.6, 0.88, 0.93);
      // two upper floors: three tall sashes a bay in the brick, stone sills and lintels, a carved spandrel panel between the floors
      const lv = [q(), q(), q(), q()];
      let wi = 0;
      for (const [y0, y1] of [[9.5, 11.6], [13.0, 15.1]]) for (const s of [-1.2, 0, 1.2]) {
        const c = u + s, key = lv[wi++ % 4] < 0.25 ? '@th_winlit' : '@th_win';
        F.b(key, c - 0.4, c + 0.4, y0, y1, 0.05, 0.11); F.b('@th_mull', c - 0.4, c + 0.4, (y0 + y1) / 2, (y0 + y1) / 2 + 0.05, 0.11, 0.15);
        F.b(ST, c - 0.55, c + 0.55, y0 - 0.2, y0, 0, 0.3); F.b(ST, c - 0.5, c + 0.5, y1, y1 + 0.2, 0, 0.15);
      }
      F.b(ST, u - 1.9, u + 1.9, 12.0, 12.6, 0, 0.1); F.b('@th_dfbulk', u - 1.7, u + 1.7, 12.1, 12.5, 0.1, 0.12);
    }
    F.b(ST, -0.05, W + 0.05, 8.3, 8.75, 0, 0.4);
    // cornice: string course, modillions, projecting slab, parapet cap
    F.b(ST, -0.05, W + 0.05, 15.4, 15.6, 0, 0.3);
    for (let u = 0.4; u < W - 0.2; u += 1.1) F.b(ST, u, u + 0.4, 15.6, 15.95, 0, 0.45);
    F.b(ST, -0.1, W + 0.1, 15.95, 16.35, 0, 0.7); F.b(ST, -0.05, W + 0.05, 16.5, 16.8, 0.1, 0.4); F.b(BR, 0, W, 16.35, 16.5, 0, 0.1);
    F.b(ST, -0.05, 0.3, 16.35, 16.8, 0, -dep); F.b(ST, W - 0.3, W + 0.05, 16.35, 16.8, 0, -dep);
    F2.b(ST, -0.05, W + 0.05, 16.35, 16.8, 0, 0.3); F.b('@th_mansard', 0.3, W - 0.3, H, H + 0.1, -0.1, -dep + 0.3);
    F.b('@th_mansard', 9, 15, H, H + 1.8, -30, -36); F.b(ST, 8.9, 15.1, H + 1.8, H + 1.95, -29.9, -36.1);
    // plain rear (43rd St) wall with rows of sashes
    for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) win(F2, (k + 0.5) * W / 4, 1.2, 5.6 + r * 3.8, 7.6 + r * 3.8, 0.1, false, null, 0.2);
    solid(l, H); light({ type: 'point', pos: F.P(8, 3.0, 2.0), color: 0xffd8a0, intensity: 100, distance: 8 });
  }

  // ---- Round 25 (L200): 1926 "modern Spanish" theatre on W 47th St (lot 'krapp_spanish', 30.5 m frontage): a wide three-storey auditorium front in yellow-beige brick and cream
  // terracotta (rusticated ground storey, long gold-edged blank marquee, Palladian window group with an open loggia, sloping tile roof) beside a plainer four-storey buff-brick stage house. No names or signs.
  for (const l of lots.filter((o) => o.custom === 'krapp_spanish')) {
    const W = l.maxX - l.minX, dep = l.maxZ - l.minZ, AU = 22, HC = 13.9, HS = 17.4;
    std('ksbrick', 0xa59571, 0.92); std('kssbrick', 0x8c866f, 0.93); std('ksbrick2', 0x7a7260, 0.95); std('kstrim', 0xada284, 0.85); std('ksterra', 0xb8ad8c, 0.85); std('kstile', 0xa04a34, 0.8);
    const BR = '@th_ksbrick', SB = '@th_kssbrick', TR = '@th_kstrim', RU = '@th_ksterra';
    const F = mk(l.minZ, -1, l.minX, l.maxX);
    F.b(BR, 0, AU, 0, HC, 0, -dep); F.b(SB, AU, W, 0, HS, 0, -dep);
    // auditorium ground storey: terrazzo water table and rusticated ashlar, gaps for the east doors, the five centre doors and the stage door
    const gaps = [[0.8, 3.0, 3.7], [5.6, 16.4, 3.7], [19.2, 21.2, 3.7]];
    rustBase(F, AU, RU, gaps, '@th_granite');
    const door = (a, z, n, y1) => {
      const pit = (z - a) / n; F.b('@th_dark', a, z, 0.1, y1, -0.1, 0.1);
      for (let i = 0; i < n; i++) { const x0 = a + i * pit + 0.07, x1 = a + (i + 1) * pit - 0.07; F.b('@th_leaf', x0, x1, 0.2, y1 - 0.7, 0.1, 0.16); F.b('@th_winlit', x0, x1, y1 - 0.6, y1 - 0.1, 0.1, 0.14); if (i) F.b('@th_iron', a + i * pit - 0.04, a + i * pit + 0.04, 0.2, y1 - 0.1, 0.1, 0.18); }
      F.b(TR, a - 0.15, a, 0.1, y1 + 0.1, 0, 0.28); F.b(TR, z, z + 0.15, 0.1, y1 + 0.1, 0, 0.28); F.b(TR, a - 0.15, z + 0.15, y1, y1 + 0.1, 0, 0.28);
    };
    door(0.8, 3.0, 1, 3.6); door(5.6, 16.4, 5, 3.6); door(19.2, 21.2, 1, 3.4);
    // blank dark sign boards in cream frames either side of the doors
    for (const [a, z] of [[3.45, 5.25], [16.75, 18.55]]) { F.b(TR, a - 0.12, z + 0.12, 1.3, 3.8, 0, 0.12); F.b('@th_dark', a, z, 1.42, 3.68, 0.12, 0.2); }
    // marquee: a long flat canopy, gold borders, dark centre panel and cream end panels, all blank
    { const m0 = 1.0, m1 = 20.8, y0 = 4.1, y1 = 5.5, dm = 2.4, G = '@th_gold';
      F.b('@th_dark', m0, m1, y0, y1, 0, dm); F.b(G, m0 - 0.05, m1 + 0.05, y1, y1 + 0.1, 0, dm + 0.05);
      F.b(G, m0 - 0.05, m1 + 0.05, y0 - 0.1, y0, 0, dm + 0.05); F.b(G, m0 - 0.05, m1 + 0.05, y0, y1, dm, dm + 0.06);   // gold face plate under the panels
      F.b('@bulbs', m0, m1, y0 - 0.14, y0 - 0.1, 0.1, dm);
      F.b('@th_dark', 7.4, 14.4, y0 + 0.2, y1 - 0.2, dm + 0.06, dm + 0.1);
      for (const [a, z] of [[m0 + 0.2, 4.2], [4.4, 7.2], [14.6, 17.6], [17.8, m1 - 0.2]]) { F.b('@th_terra', a, z, y0 + 0.2, y1 - 0.2, dm + 0.06, dm + 0.1); }
      for (const u of [m0, m1]) F.b(G, u - 0.05, u + 0.05, y0, y1, 0, dm + 0.05);
      for (const u of [2.6, 5.8, 16.2, 19.4]) F.b(G, u - 0.4, u + 0.4, 4.78, 4.86, dm + 0.1, dm + 0.13);   // plain swag line on each cream panel
    }
    // sashes: 6/6 (rows 3) or 2/2
    const sash = (uc, w, y0, y1, arched, lm, rows = 3) => {
      win(F, uc, w, y0, y1, 0.02, arched, TR, lm); F.b('@th_mull', uc - 0.03, uc + 0.03, y0, y1, 0.08, 0.13);
      for (let r = 1; r < rows; r++) { const y = y0 + (y1 - y0) * r / rows; F.b('@th_mull', uc - w / 2, uc + w / 2, y - 0.03, y + 0.03, 0.08, 0.13); }
    };
    // outer bays: a sash on each of storeys 2 and 3 under a lunette, a stepped terracotta hood over the lower one, a rosette frieze under the cornice
    for (const uc of [2.6, 19.4]) {
      sash(uc, 1.5, 5.9, 8.5, true, 0.3); sash(uc, 1.5, 10.0, 12.2, true, 0.3);
      F.b(TR, uc - 1.15, uc + 1.15, 9.5, 9.65, 0, 0.12); F.b(TR, uc - 0.9, uc + 0.9, 9.65, 9.8, 0, 0.12);
      for (const y of [8.75, 12.95]) F.b(TR, uc - 0.2, uc + 0.2, y - 0.2, y + 0.2, 0, 0.1);
    }
    // centre group: three Palladian windows on the second storey, twisting colonettes between, the middle one an open loggia over a stair
    F.b(TR, 5.6, 5.9, 5.3, 12.6, 0, 0.14); F.b(TR, 16.1, 16.4, 5.3, 12.6, 0, 0.14);
    for (const uc of [7.4, 14.6]) { sash(uc, 1.9, 5.9, 8.1, true, 0.3); F.b(TR, uc - 0.2, uc + 0.2, 9.15, 9.55, 0, 0.18); }
    { const uc = 11.0, hw0 = 1.1, n = 5;
      F.b('@th_dark', uc - hw0, uc + hw0, 5.9, 8.0, -0.15, 0.04);
      for (let k = 0; k < n; k++) { const hw = hw0 * Math.sqrt(1 - ((k + 0.5) / n) ** 2); F.b('@th_dark', uc - hw, uc + hw, 8.0 + 1.1 * k / n, 8.0 + 1.1 * (k + 1) / n, -0.15, 0.04); F.b(TR, uc - hw - 0.18, uc - hw, 8.0 + 1.1 * k / n, 8.0 + 1.1 * (k + 1) / n, 0, 0.16); F.b(TR, uc + hw, uc + hw + 0.18, 8.0 + 1.1 * k / n, 8.0 + 1.1 * (k + 1) / n, 0, 0.16); }
      for (let i = 0; i < 9; i++) F.b('@th_iron', uc - 0.8 + i * 0.18, uc - 0.7 + i * 0.18, 6.0 + i * 0.22, 6.08 + i * 0.22, -0.1, 0.0);   // stair stringer silhouette
      for (let i = 0; i < 9; i++) F.b('@th_iron', uc - 0.8 + i * 0.18, uc - 0.77 + i * 0.18, 6.0 + i * 0.22, 6.9 + i * 0.22, -0.1, -0.06);
      F.b(TR, uc - 0.45, uc + 0.45, 9.15, 9.6, 0, 0.2);
    }
    for (const u of [9.0, 13.0]) { F.b(TR, u - 0.14, u + 0.14, 5.9, 8.1, 0, 0.2); for (let y = 6.0; y < 8.0; y += 0.35) F.b('@th_goldline', u - 0.16, u + 0.16, y, y + 0.07, 0.02, 0.22); F.b(TR, u - 0.24, u + 0.24, 8.1, 8.4, 0, 0.26); F.b(TR, u - 0.22, u + 0.22, 5.8, 5.9, 0, 0.24); }
    F.b(TR, 5.6, 16.4, 8.75, 9.0, 0, 0.1);
    // third storey of the centre: sash, vent grate, sash, with lyre medallions between
    for (const uc of [7.4, 14.6]) sash(uc, 1.5, 10.0, 12.2, true, 0.3);
    F.b(TR, 10.1, 11.9, 9.95, 12.35, 0, 0.1); F.b('@th_dark', 10.3, 11.7, 10.1, 12.2, 0.1, 0.14);
    for (let y = 10.2; y < 12.1; y += 0.22) F.b('@th_mull', 10.3, 11.7, y, y + 0.06, 0.14, 0.18);
    for (const u of [9.0, 13.0]) { F.b(TR, u - 0.28, u + 0.28, 10.9, 11.5, 0, 0.1); F.b('@th_goldline', u - 0.05, u + 0.05, 10.95, 11.45, 0.1, 0.13); }
    // frieze of rosettes, bracket row, cornice and the red-tile roof sloping back from it
    F.b(TR, -0.05, AU + 0.05, 13.0, 13.45, 0, 0.14); for (let u = 0.6; u < AU - 0.3; u += 0.9) F.b('@th_ksbrick', u - 0.17, u + 0.17, 13.12, 13.34, 0.14, 0.17);
    for (let u = 0.5; u < AU - 0.2; u += 1.1) F.b(TR, u, u + 0.4, 13.45, 13.9, 0, 0.45);
    F.b(TR, -0.1, AU, 13.85, 14.25, 0, 0.75);
    { const y0 = 14.25, ya = 16.7, d0 = 0.7, dr = -7, db = -14, ins = F.P(11, 10, -8);
      quad('@th_kstile', [F.P(0, y0, d0), F.P(AU, y0, d0), F.P(AU, 15.45, 0.3), F.P(0, 15.45, 0.3)], ins);
      quad('@th_kstile', [F.P(0, 15.45, 0.3), F.P(AU, 15.45, 0.3), F.P(AU, ya, dr), F.P(0, ya, dr)], ins);
      quad('@th_kstile', [F.P(0, ya, dr), F.P(AU, ya, dr), F.P(AU, y0, db), F.P(0, y0, db)], ins);
      F.b('@th_mansard', 0, AU, y0 - 0.4, y0, db, -dep + 0.2); F.b('@th_mansard', 0, AU, y0 - 0.4, y0, d0, db);
      tri('@th_kstile', F.P(AU - 0.05, y0, d0), F.P(AU - 0.05, y0, db), F.P(AU - 0.05, ya, dr), F.P(AU - 4, 12, -8));
      tri('@th_kstile', F.P(0.05, y0, d0), F.P(0.05, y0, db), F.P(0.05, ya, dr), F.P(4, 12, -8));
      tri('@th_kstile', F.P(0.05, y0, d0), F.P(0.05, 15.45, 0.3), F.P(0.05, ya, dr), F.P(4, 12, -8)); tri('@th_kstile', F.P(AU - 0.05, y0, d0), F.P(AU - 0.05, 15.45, 0.3), F.P(AU - 0.05, ya, dr), F.P(AU - 4, 12, -8)); }
    // stage house: terrazzo base, a doorway and a garage opening with two bricked-up windows between, string course, three 2/2 sashes on each of the three upper storeys, cornice and parapet
    { const SW = W - AU, u0 = AU;
      F.b('@th_granite', u0, W, 0, 0.9, 0, 0.1);
      F.b('@th_dark', u0 + 0.9, u0 + 2.2, 0.1, 3.0, -0.1, 0.08); F.b(TR, u0 + 0.75, u0 + 0.9, 0.1, 3.15, 0, 0.14); F.b(TR, u0 + 2.2, u0 + 2.35, 0.1, 3.15, 0, 0.14); F.b(TR, u0 + 0.75, u0 + 2.35, 3.0, 3.15, 0, 0.14);
      F.b('@th_dark', W - 3.4, W - 0.5, 0.1, 3.4, -0.1, 0.08); F.b('@th_iron', W - 3.3, W - 0.6, 0.15, 3.3, 0.08, 0.12); for (let y = 0.5; y < 3.3; y += 0.4) F.b('@th_mull', W - 3.3, W - 0.6, y, y + 0.05, 0.12, 0.15);
      F.b(TR, W - 3.55, W - 0.35, 3.4, 3.55, 0, 0.14);
      for (const u of [u0 + 3.4, u0 + 4.6]) { F.b('@th_ksbrick2', u - 0.5, u + 0.5, 1.3, 3.1, 0, 0.04); F.b(TR, u - 0.6, u + 0.6, 1.2, 1.3, 0, 0.12); F.b(TR, u - 0.6, u + 0.6, 3.1, 3.2, 0, 0.1); }
      F.b(TR, u0, W + 0.05, 4.6, 4.8, 0, 0.18);
      for (const [y0, y1] of [[5.6, 7.6], [9.2, 11.2], [12.8, 14.8]]) for (const u of [u0 + 1.5, u0 + 4.2, u0 + 6.9]) { sash(u, 1.1, y0, y1, false, 0.3, 2); F.b(TR, u - 0.7, u + 0.7, y1 + 0.02, y1 + 0.28, 0, 0.12); F.b(TR, u - 0.7, u + 0.7, y0 - 0.2, y0 - 0.02, 0, 0.16); }
      F.b(TR, u0, W + 0.05, 16.6, 17.0, 0, 0.5); F.b(SB, u0, W, 17.0, HS, 0, 0.1); F.b(TR, u0, W + 0.05, HS - 0.1, HS + 0.05, -0.05, 0.2);
      F.b('@th_mansard', u0, W, HS, HS + 0.1, 0, -dep);
      // a plain brick fly loft behind the stage house
      F.b(SB, u0 + 0.3, W - 0.3, HS, 24, -6, -20); F.b(TR, u0 + 0.2, W - 0.2, 24, 24.2, -5.9, -20.1);
      for (const u of [u0 + 2.3, u0 + 4.2, u0 + 6.1]) F.b('@th_win', u - 0.4, u + 0.4, 19, 21.5, -5.94, -5.88);
    }
    // plain flat roof over the rest of the block, party walls are brick (full-depth boxes above)
    F.b('@th_mansard', 0, AU, HC, HC + 0.05, -14, -dep);
    solid(l, 18); light({ type: 'point', pos: F.P(11, 3.4, 2.4), color: 0xffd8a0, intensity: 90, distance: 9 });
  }

  // ---- Round 26 (L203): 1895 French-Gothic church front on W 46th St (lot 'gothic_church', one 40 m lot): a narrow grey ashlar gable front between two octagonal pinnacle turrets and
  // two buttress piers (pointed portal with colonettes and steps, heavy string course, statue group, great rose window in a pointed moulding, crenellated gable with oculus and cross),
  // flanked by two four-storey buff-brick houses with stone belt courses, bracket cornices and pierced balustrades. No names, signs or text.
  for (const l of lots.filter((o) => o.custom === 'gothic_church')) {
    const W = l.maxX - l.minX, dep = l.maxZ - l.minZ, F = mk(l.maxZ, +1, l.minX, l.maxX);
    const CL = 14.1, CR = 32.4, cc = (CL + CR) / 2, NH = 22, RH = 30.5, WH = 18.5;
    std('gcst', 0x4b4b48, 0.9); std('gcdr', 0x383735, 0.85); std('gctr', 0x948a6c, 0.85); std('gcdk', 0x7c6c4e, 0.95); std('gcglass', 0x232c36, 0.25, { metalness: 0.3 });
    const brickMat = (n, repU, repV) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#a58a5a'; g.fillRect(0, 0, 128, 128);
      for (let r = 0; r < 16; r++) for (let k = 0; k < 5; k++) { const x = k * 25.6 + (r % 2 ? 12.8 : 0), sh = (((r * 7 + k * 13) % 5) - 2) * 5; g.fillStyle = `rgb(${162 + sh},${108 + sh},${52 + sh})`; g.fillRect(x + 1.2, r * 8 + 1.2, 23.2, 5.6); if (x + 25.6 > 128) g.fillRect(x - 128 + 1.2, r * 8 + 1.2, 23.2, 5.6); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(repU, repV);
      custom.set('@th_' + n, new THREE.MeshStandardMaterial({ map: t, color: 0xffffff, roughness: 0.92, metalness: 0 })); };
    brickMat('gcbrW', CL / 1.2, WH / 1.2); brickMat('gcbrE', (W - CR) / 1.2, WH / 1.2);
    const ST = '@th_gcst', DR = '@th_gcdr', TR = '@th_gctr', DK = '@th_dark', GR = '@th_granite';
    const lerp = (a, b, t) => a + (b - a) * t;
    const disc2 = (uc, yc, r, d, key, n = 14) => { for (let k = 0; k < n; k++) { const dy0 = -r + 2 * r * k / n, dy1 = -r + 2 * r * (k + 1) / n, m = Math.min(Math.abs(dy0), Math.abs(dy1)), hw = Math.sqrt(Math.max(0.01, r * r - m * m)); F.b(key, uc - hw, uc + hw, yc + dy0, yc + dy1, d, d + 0.06); } };
    // a pointed arch band: opening half-width hw at spring y0, rising to y1; band from hw+o0 to hw+o1 each side (d0..d1)
    const pointed = (uc, hw, y0, y1, n, o0, o1, d0, d1, key) => { for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, h = hw * (1 - Math.pow(t, 1.9)), ya = lerp(y0, y1, k / n), yb = lerp(y0, y1, (k + 1) / n); F.b(key, uc - h - o1, uc - h - o0, ya, yb, d0, d1); F.b(key, uc + h + o0, uc + h + o1, ya, yb, d0, d1); } };
    // massing: stone church shell, two brick houses, nave roof (slate) with a stepped gable plate on the front
    F.b(ST, CL, CR, 0, NH, 0, -dep); F.b('@th_gcbrW', 0, CL, 0, WH, 0, -dep); F.b('@th_gcbrE', CR, W, 0, WH, 0, -dep);
    F.b('@th_mansard', 0.1, CL - 0.1, WH, WH + 0.1, -0.3, -dep + 0.2); F.b('@th_mansard', CR + 0.1, W - 0.1, WH, WH + 0.1, -0.3, -dep + 0.2);
    { const ins = F.P(cc, 15, -10), A = F.P(CL, NH, -0.2), B2 = F.P(CR, NH, -0.2), C2 = F.P(CR, NH, -dep), D2 = F.P(CL, NH, -dep), R0 = F.P(cc, RH, -0.2), R1 = F.P(cc, RH, -dep);
      quad('@th_slate', [A, D2, R1, R0], ins); quad('@th_slate', [B2, C2, R1, R0], ins); tri('@th_slate', D2, C2, R1, ins); void A; void B2;
      F.b(DR, cc - 0.15, cc + 0.15, RH, RH + 0.2, -0.2, -dep); }
    // ---- gable: stepped plate under a tri face, crenellated raking coping, oculus, cross finial
    { const hw = 6.9, y0 = 23.5, y1 = 31, ns = 10;
      tri(ST, F.P(cc - hw, y0, 0.04), F.P(cc + hw, y0, 0.04), F.P(cc, y1, 0.04), F.P(cc, 25, -3));
      for (const s of [-1, 1]) quad(DR, [F.P(cc + s * (hw + 0.3), y0 - 0.2, 0.12), F.P(cc, y1 - 0.2, 0.12), F.P(cc, y1 + 0.3, 0.12), F.P(cc + s * (hw + 0.3), y0 + 0.3, 0.12)], F.P(cc, 15, -10));
      F.b(ST, cc - hw - 0.3, cc + hw + 0.3, y0 - 0.2, y0 + 0.05, 0, -0.7);
      for (const s of [-1, 1]) for (let u = 0.9; u < hw - 0.5; u += 1.4) { const y = lerp(y1, y0, u / hw) + 0.3; tri(DR, F.P(cc + s * u - 0.12, y, 0.14), F.P(cc + s * u + 0.12, y, 0.14), F.P(cc + s * u, y + 0.32, 0.14), F.P(cc, 15, -10)); }   // L208: small crockets on a smooth raking coping (was a battlement of boxes)
      disc2(cc, 26.8, 1.2, 0.05, '@th_gcdr', 10); disc2(cc, 26.8, 0.9, 0.1, DK, 10); F.b(DR, cc - 0.06, cc + 0.06, 25.9, 27.7, 0.14, 0.2); F.b(DR, cc - 0.9, cc + 0.9, 26.74, 26.86, 0.14, 0.2);
      F.b(DR, cc - 0.13, cc + 0.13, y1, y1 + 2.4, -0.2, 0.15); F.b(DR, cc - 0.6, cc + 0.6, y1 + 1.5, y1 + 1.75, -0.2, 0.15); }
    // ---- buttress piers with set-offs, corbel course, octagonal pinnacle turrets and crocketed spires
    for (const pc of [CL + 1.6, CR - 1.6]) {
      F.b(ST, pc - 1.6, pc + 1.6, 0, 23.5, 0, 0.35);
      for (const y of [5.6, 11.8, 17.5]) F.b(DR, pc - 1.7, pc + 1.7, y, y + 0.2, 0, 0.6);
      F.b(DR, pc - 1.75, pc + 1.75, 23.3, 23.8, -0.1, 0.55);
      F.b(ST, pc - 1.1, pc + 1.1, 23.8, 27.6, -1.9, 0.3); for (const s of [-1, 1]) F.b(ST, pc + s * 1.25 - 0.15, pc + s * 1.25 + 0.15, 23.8, 27.4, -1.7, 0.1);
      for (const s of [-0.55, 0.55]) { F.b(DK, pc + s - 0.2, pc + s + 0.2, 24.9, 26.7, 0.3, 0.36); F.b(DR, pc + s - 0.3, pc + s + 0.3, 26.7, 26.85, 0.3, 0.4); }
      F.b(DR, pc - 1.35, pc + 1.35, 27.4, 27.9, -2.0, 0.45);
      { const r0 = 1.1, yb = 27.9, yt = 35.2, ap = F.P(pc, yt, -0.8), ins = F.P(pc, 30, -0.8), ring = [...Array(8)].map((_, k) => { const a = (k + 0.5) * Math.PI / 4; return F.P(pc + r0 * Math.sin(a), yb, -0.8 - r0 * Math.cos(a)); });
        for (let k = 0; k < 8; k++) tri(k % 2 ? DR : ST, ring[k], ring[(k + 1) % 8], ap, ins);
        for (let j = 0; j < 6; j++) { const y = 28.5 + j * 1.05, r = r0 * (1 - (y - yb) / (yt - yb)); const dd = -0.8 + 0.92 * r; F.b(DR, pc - 0.09, pc + 0.09, y, y + 0.24, dd - 0.05, dd + 0.12); } }
      F.b(DR, pc - 0.07, pc + 0.07, 35.0, 36.0, -0.87, -0.73); F.b(DR, pc - 0.35, pc + 0.35, 35.6, 35.8, -0.87, -0.73);
    }
    // heavy enriched string course the full width of the front, then a corbel row
    F.b(DR, CL - 0.1, CR + 0.1, 11.5, 11.85, 0, 0.6); F.b(DR, CL - 0.1, CR + 0.1, 11.85, 12.2, 0, 0.4);
    for (let u = CL + 3.4; u < CR - 3.3; u += 0.55) F.b(ST, u, u + 0.28, 11.55, 11.8, 0.6, 0.7);
    // ---- portal: dark recess, lit transom, leaf doors and trumeau, tympanum, three mouldings, colonettes, hood and finial, steps
    { const hw = 2.75, ys = 5.6, ya = 10.3;
      F.b(DK, cc - hw, cc + hw, 0.1, ys, -0.5, 0.05);
      for (let k = 0; k < 14; k++) { const t = (k + 0.5) / 14, h = hw * (1 - Math.pow(t, 1.9)); F.b(DK, cc - h, cc + h, lerp(ys, ya, k / 14), lerp(ys, ya, (k + 1) / 14), -0.5, 0.05); }
      for (const s of [-1, 1]) { F.b('@th_leaf', cc + s * 1.35 - 1.2, cc + s * 1.35 + 1.2, 0.2, 3.6, 0.05, 0.12); }
      for (let u = cc - 2.5; u < cc + 2.5; u += 0.5) if (Math.abs(u - cc) > 0.2) F.b('@th_iron', u, u + 0.05, 0.3, 3.5, 0.12, 0.17);
      F.b('@th_winlit', cc - hw + 0.2, cc + hw - 0.2, 3.7, 5.4, -0.1, -0.05);
      for (let k = 0; k < 6; k++) { const t = (k + 0.5) / 6, h = (hw - 0.45) * (1 - Math.pow(t, 1.5)); F.b('@th_win', cc - h, cc + h, lerp(5.4, 8.6, k / 6), lerp(5.4, 8.6, (k + 1) / 6), -0.1, -0.05); }
      F.b(DR, cc - 0.18, cc + 0.18, 0.1, 5.5, 0.0, 0.25); F.b(DR, cc - 0.28, cc + 0.28, 5.5, 5.7, 0.0, 0.3); F.b(ST, cc - 0.2, cc + 0.2, 2.4, 3.6, 0.25, 0.5);
      F.b(DR, cc - hw, cc + hw, ys - 0.12, ys + 0.12, -0.1, 0.3);
      pointed(cc, hw, ys, ya, 14, 0, 0.35, -0.1, 0.3, DR); pointed(cc, hw, ys, ya, 14, 0.35, 0.75, 0, 0.3, ST); pointed(cc, hw, ys, ya, 14, 0.75, 1.15, 0, 0.45, DR);
      for (const s of [-1, 1]) {
        F.b(DR, cc + s * (hw + 0.35) - 0.2, cc + s * (hw + 0.35) + 0.2, 0.1, ys, 0.0, 0.45); F.b(ST, cc + s * (hw + 0.95) - 0.2, cc + s * (hw + 0.95) + 0.2, 0.1, ys, 0.0, 0.6);
        for (let i = 0; i < 6; i++) { const x = cc + s * (hw + 0.05 + i * 0.2); F.b(i % 2 ? DR : ST, x - 0.06, x + 0.06, 0.1, ys, 0.3, 0.45); }
      }
      F.b(DR, cc - 0.3, cc + 0.3, ya + 0.3, ya + 0.9, 0.0, 0.5); F.b(DR, cc - 0.12, cc + 0.12, ya + 0.9, ya + 1.5, 0.05, 0.4);
      for (let j = 0; j < 3; j++) F.b(GR, cc - 3.4, cc + 3.4, 0, 0.45 - 0.15 * j, 0, 0.5 * (j + 1));
      // flanking niche pinnacles against the piers
      for (const s of [-1, 1]) { const u = cc + s * 4.55; F.b(ST, u - 0.45, u + 0.45, 6.5, 9.5, 0.0, 0.4); F.b(DK, u - 0.25, u + 0.25, 7.0, 9.0, 0.4, 0.45);
        for (let k = 0; k < 4; k++) { const h = 0.5 * (1 - k / 4.5); F.b(DR, u - h, u + h, 9.5 + k * 0.5, 10.0 + k * 0.5, 0.0, 0.4); } }
    }
    // ---- statues on corbels over the portal, a crucifix between
    F.b(DR, cc - 0.15, cc + 0.15, 12.9, 15.6, 0.1, 0.4); F.b(DR, cc - 0.75, cc + 0.75, 14.7, 15.0, 0.1, 0.4); F.b(DR, cc - 0.35, cc + 0.35, 12.4, 12.9, 0.1, 0.5);
    for (const s of [-1, 1]) { const u = cc + s * 2.3; F.b(DR, u - 0.3, u + 0.3, 12.2, 12.9, 0.1, 0.55); F.b(ST, u - 0.28, u + 0.28, 12.9, 14.9, 0.2, 0.55); F.b(DR, u - 0.18, u + 0.18, 14.9, 15.4, 0.25, 0.5); F.b(DR, u - 0.4, u + 0.4, 15.4, 15.6, 0.1, 0.6); }
    // ---- great rose in a pointed moulding
    { const hw = 4.95, yc = 19.2;
      F.b(DR, cc - hw - 0.55, cc - hw, 12.2, 17.5, 0, 0.35); F.b(DR, cc + hw, cc + hw + 0.55, 12.2, 17.5, 0, 0.35);
      pointed(cc, hw, 17.5, 24, 12, 0, 0.5, 0, 0.3, DR); pointed(cc, hw, 17.5, 24, 12, 0.5, 0.85, 0, 0.45, ST);
      F.b(DR, cc - 0.4, cc + 0.4, 24.0 + 0.1, 24.5, 0, 0.5);
      F.b(ST, cc - hw - 0.35, cc - hw + 0.1, 12.2, 17.5, 0.3, 0.42); F.b(ST, cc + hw - 0.1, cc + hw + 0.35, 12.2, 17.5, 0.3, 0.42);
      for (let k = 0; k < 48; k++) { const a0 = k * 2 * Math.PI / 48, a1 = (k + 1) * 2 * Math.PI / 48; quad(DR, [F.P(cc + 3.55 * Math.cos(a0), yc + 3.55 * Math.sin(a0), 0.05), F.P(cc + 4.0 * Math.cos(a0), yc + 4.0 * Math.sin(a0), 0.05), F.P(cc + 4.0 * Math.cos(a1), yc + 4.0 * Math.sin(a1), 0.05), F.P(cc + 3.55 * Math.cos(a1), yc + 3.55 * Math.sin(a1), 0.05)], F.P(cc, yc, -8)); }   // L208: round moulding ring
      disc2(cc, yc, 3.55, 0.12, '@th_gcglass', 32);
      for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6, u = cc + 2.55 * Math.cos(a), y = yc + 2.55 * Math.sin(a); F.b(DR, u - 0.22, u + 0.22, y - 0.22, y + 0.22, 0.17, 0.24); F.b(DK, u - 0.1, u + 0.1, y - 0.1, y + 0.1, 0.24, 0.27); }
      for (let k = 0; k < 12; k++) { const a = (k + 0.5) * Math.PI / 6, u = cc + 1.55 * Math.cos(a), y = yc + 1.55 * Math.sin(a); F.b(DR, u - 0.1, u + 0.1, y - 0.1, y + 0.1, 0.17, 0.23); }
      F.b(DR, cc - 3.5, cc + 3.5, yc - 0.05, yc + 0.05, 0.17, 0.22); F.b(DR, cc - 0.05, cc + 0.05, yc - 3.5, yc + 3.5, 0.17, 0.22);
      disc2(cc, yc, 1.1, 0.17, DR, 10); disc2(cc, yc, 0.6, 0.23, '@th_gcglass', 8); }
    // ---- the two brick houses: stone base, belt courses, windows on three upper storeys and a barred ground storey, bracket cornice and pierced balustrade
    const house = (u0, u1, pitch, side) => {
      F.b(GR, u0, u1, 0, 1.0, 0, 0.1);
      for (const y of [4.8, 9.4, 13.9]) F.b(TR, u0, u1, y - 0.12, y + 0.12, 0, 0.14);
      const n = Math.round((u1 - u0) / pitch), p = (u1 - u0) / n;
      for (let i = 0; i < n; i++) {
        const uc = u0 + p * (i + 0.5);
        for (const fy of [4.8, 9.4, 13.9]) win(F, uc, 1.2, fy + 1.0, fy + 3.2, 0, false, TR, 0.3);
        if (side === 'w' && i === 0) { F.b(DK, uc - 0.6, uc + 0.6, 0.1, 2.9, 0, 0.12); F.b('@th_leaf', uc - 0.5, uc + 0.5, 0.2, 2.2, 0.12, 0.18); F.b('@th_winlit', uc - 0.5, uc + 0.5, 2.25, 2.8, 0.12, 0.16); F.b(TR, uc - 0.78, uc - 0.6, 0.1, 3.1, 0, 0.3); F.b(TR, uc + 0.6, uc + 0.78, 0.1, 3.1, 0, 0.3); F.b(TR, uc - 0.78, uc + 0.78, 2.9, 3.1, 0, 0.3); continue; }
        if (side === 'e' && i === 0) {
          F.b(DK, uc - 0.7, uc + 0.7, 0.1, 2.5, -0.05, 0.12); F.b('@th_leaf', uc - 0.6, uc + 0.6, 0.2, 2.4, 0.12, 0.18);
          for (let k = 0; k < 4; k++) { const h = 0.7 * (1 - Math.pow((k + 0.5) / 4, 1.3)); F.b(DK, uc - h, uc + h, 2.5 + k * 0.28, 2.78 + k * 0.28, -0.05, 0.12); F.b(DR, uc - h - 0.28, uc - h, 2.5 + k * 0.28, 2.78 + k * 0.28, 0, 0.3); F.b(DR, uc + h, uc + h + 0.28, 2.5 + k * 0.28, 2.78 + k * 0.28, 0, 0.3); }
          F.b(DR, uc - 0.98, uc - 0.7, 0.1, 2.5, 0, 0.3); F.b(DR, uc + 0.7, uc + 0.98, 0.1, 2.5, 0, 0.3); F.b(DR, uc - 0.2, uc + 0.2, 3.7, 4.2, 0, 0.35); F.b(DR, uc - 0.1, uc + 0.1, 3.45, 3.7, 0.05, 0.3);
          continue;
        }
        win(F, uc, 1.2, 1.3, 3.5, 0, false, TR, 0.25); for (const s of [-0.4, -0.13, 0.13, 0.4]) F.b('@th_iron', uc + s - 0.02, uc + s + 0.02, 1.3, 3.5, 0.08, 0.14);
      }
      F.b(TR, u0, u1, 17.1, 17.4, 0, 0.18); F.b(TR, u0 - 0.05, u1 + 0.05, 17.9, 18.5, 0, 0.55);
      for (let u = u0 + 0.35; u < u1 - 0.2; u += 0.7) F.b(TR, u, u + 0.3, 17.4, 17.9, 0, 0.35);
      F.b(DR, u0, u1, 18.5, 18.7, 0, 0.3); F.b(DR, u0, u1, 19.45, 19.7, 0, 0.3);
      for (let u = u0 + 0.1; u < u1 - 0.1; u += 0.45) F.b(DR, u, u + 0.14, 18.7, 19.45, 0.08, 0.22);
    };
    house(0, CL, 2.8, 'w'); house(CR, W, 2.4, 'e');
    // blank dark notice board in a frame beside the west house door
    F.b(TR, 8.0, 8.9, 1.55, 2.75, 0, 0.1); F.b(DK, 8.1, 8.8, 1.65, 2.65, 0.1, 0.16);
    solid(l, NH); light({ type: 'point', pos: F.P(cc, 3.6, 2.5), color: 0xffd8a0, intensity: 100, distance: 9 });
  }

  // ---- Round 27 (L212): 1893 German-Renaissance apartment-hotel front on W 44th St (lot 'gerard', 30 m frontage, 13 storeys): a two-storey banded limestone base with shop glass,
  // a recessed entrance and a balustraded balcony; salmon-tan brick above with six bowed bay stacks (floors 3-6), a stone-framed centre with a pair of tall arches, a cornice with dentils,
  // two stepped end gables and three dormers on a slate roof. Blank signboard, no names or text. Sizes are estimates from photographs.
  for (const l of lots.filter((o) => o.custom === 'gerard')) {
    const W = l.maxX - l.minX, dep = l.maxZ - l.minZ, F = mk(l.maxZ, +1, l.minX, l.maxX), HC = 44, HT = 53.2, bw = W / 9;
    std('gelime', 0x9a9484, 0.9); std('getrim', 0x8a7c5e, 0.85); std('gewin', 0x353a42, 0.35, { metalness: 0.1 }); std('gewinb', 0x8c847a, 0.5); std('gebrp', 0x8c6048, 0.95); std('gedk', 0x6e6a60, 0.9);
    const pat = (n, draw, repU, repV) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); draw(g);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(repU, repV);
      custom.set('@th_' + n, new THREE.MeshStandardMaterial({ map: t, color: 0xffffff, roughness: 0.92, metalness: 0 })); return '@th_' + n; };
    // salmon coursed brick (0.06 m courses, 1.2 m tile); UVs are per box face so the repeat follows the box size
    const brk = (w, h) => { const rw = Math.max(1, Math.round(w)), rh = Math.max(1, Math.round(h)), key = `gebr_${rw}_${rh}`; if (custom.has('@th_' + key)) return '@th_' + key;
      return pat(key, (g) => { g.fillStyle = '#80725a'; g.fillRect(0, 0, 128, 128);
        for (let r = 0; r < 20; r++) for (let k = 0; k < 5; k++) { const x = k * 25.6 + (r % 2 ? 12.8 : 0), sh = (((r * 7 + k * 13) % 5) - 2) * 4; g.fillStyle = `rgb(${148 + sh},${118 + sh},${84 + sh})`; g.fillRect(x + 0.7, r * 6.4 + 0.8, 24.2, 5.0); if (x + 25.6 > 128) g.fillRect(x - 128 + 0.7, r * 6.4 + 0.8, 24.2, 5.0); } }, rw / 1.2, rh / 1.2); };
    // banded limestone: 0.9 m courses with staggered joints
    const lime = pat('gelimeb', (g) => { g.fillStyle = '#6c675d'; g.fillRect(0, 0, 128, 128);
      for (let r = 0; r < 4; r++) for (let k = 0; k < 2; k++) { const x = k * 64 + (r % 2 ? 32 : 0), sh = (((r * 5 + k * 3) % 4) - 1.5) * 4; g.fillStyle = `rgb(${128 + sh},${124 + sh},${114 + sh})`; g.fillRect(x + 1.5, r * 32 + 2, 61, 28); if (x + 64 > 128) g.fillRect(x - 128 + 1.5, r * 32 + 2, 61, 28); } }, W / 3.6, 9 / 3.6);
    let wc = 0; const gw = (F, uc, w, y0, y1, d, arched, fk, lm) => win(F, uc, w, y0, y1, d, arched, fk, lm, (++wc * 7) % 4 === 0 ? '@th_gewinb' : '@th_gewin');
    const T = '@th_getrim', IR = '@th_iron', DK = '@th_dark', BP = '@th_gebrp', SL = '@th_slate', lerp = (a, b, t) => a + (b - a) * t;
    // ---- massing: brick shell (the side walls above the neighbours read as plain brick), limestone base plate on the front
    F.b(brk(W, HC), 0, W, 0, HC, 0, -dep);
    F.b(lime, 0.02, W - 0.02, 0, 9.0, 0, 0.25);
    // ---- ground storey: shop glass between stone piers, recessed entrance, transom band
    for (let k = 0; k < 9; k++) {
      const a = k * bw, z = (k + 1) * bw;
      if (k === 4) {
        F.b(DK, a + 0.4, z - 0.4, 0.1, 3.9, 0.25, 0.9); F.b('@th_lobby', a + 0.8, z - 0.8, 0.4, 3.5, 0.9, 0.94); F.b(IR, W / 2 - 0.04, W / 2 + 0.04, 0.4, 3.5, 0.94, 1.0);
        F.b(T, a + 0.3, z - 0.3, 3.95, 4.5, 0.25, 0.6); F.b(T, a + 0.3, a + 0.5, 0.1, 3.95, 0.25, 0.5); F.b(T, z - 0.5, z - 0.3, 0.1, 3.95, 0.25, 0.5);
        for (let s = 0; s < 3; s++) F.b(T, a + 0.9 - s * 0.0, z - 0.9, 0.1, 0.1 + 0.2 * (s + 1), 0.9 + 0.35 * (s + 1), 1.2 + 0.35 * s);   // steps
        continue;
      }
      F.b(((k * 5) % 7 < 3) ? '@th_winlit' : '@th_win', a + 0.35, z - 0.35, 0.55, 3.9, 0.25, 0.36); F.b(IR, a + 0.35, z - 0.35, 3.9, 4.0, 0.25, 0.34); F.b(T, a + 0.3, z - 0.3, 0.1, 0.55, 0.25, 0.35);
      F.b(T, a + 0.3, z - 0.3, 4.0, 4.5, 0.25, 0.42);
    }
    for (let k = 0; k <= 9; k++) F.b(T, k * bw - (k === 0 ? 0 : 0.25), k * bw + (k === 9 ? 0 : 0.25) + (k === 0 ? 0.25 : 0) - (k === 9 ? 0.25 : 0), 0, 4.5, 0.25, 0.5);
    F.b(T, 0, W, 4.5, 4.75, 0.2, 0.6);
    // ---- second storey: tall windows in stone frames, belt cornice with dentils
    for (let k = 0; k < 9; k++) gw(F, bw * (k + 0.5), 1.6, 5.3, 8.2, 0.25, false, T, 0.2);
    F.b(T, -0.05, W + 0.05, 8.65, 9.2, 0, 0.75); for (let x = 0.2; x < W - 0.15; x += 0.5) F.b(T, x, x + 0.25, 8.35, 8.65, 0.1, 0.5);
    // ---- balcony on corbels over the east-centre, blank dark blade board on an iron bracket
    { const a = 14.0, z = 23.0; F.b(T, a, z, 9.0, 9.3, 0.25, 1.6); for (let x = a + 0.4; x < z; x += 1.5) F.b(T, x - 0.15, x + 0.15, 8.4, 9.0, 0.25, 1.1);
      for (let x = a + 0.1; x < z - 0.05; x += 0.32) F.b(T, x, x + 0.14, 9.3, 10.2, 1.3, 1.45);
      F.b(T, a, z, 10.2, 10.4, 1.2, 1.55); F.b(T, a, a + 0.25, 9.3, 10.4, 1.2, 1.55); F.b(T, z - 0.25, z, 9.3, 10.4, 1.2, 1.55);
      // blank blade board: 0.4 m deep dark body in a thin iron rim (0.05 proud), hung on two iron arms with wall plates and stepped diagonal braces (all y +0.7 so it clears the balcony rail)
      F.b(DK, 20.43, 20.83, 10.6, 16.3, 1.9, 3.4);
      F.b(IR, 20.38, 20.88, 10.5, 10.62, 1.85, 3.45); F.b(IR, 20.38, 20.88, 16.28, 16.4, 1.85, 3.45); F.b(IR, 20.38, 20.88, 10.62, 16.28, 1.85, 1.97); F.b(IR, 20.38, 20.88, 10.62, 16.28, 3.33, 3.45);
      for (const y of [10.85, 15.85]) { F.b(IR, 20.57, 20.69, y, y + 0.12, 0.25, 1.9); F.b(IR, 20.52, 20.74, y - 0.28, y + 0.4, 0.25, 0.4);
        for (let s = 0; s < 12; s++) F.b(IR, 20.58, 20.68, y - 0.3 + s * 0.025, y - 0.2 + s * 0.025, 0.4 + s * 0.121, 0.4 + s * 0.121 + 0.17); } }
    // ---- bowed bay stacks (floors 3-6): a stepped bow with three narrow windows per floor, stone spandrel bands, corbelled bases and a stone cap
    const BAYS = [3.0, 7.2, 12.4, 17.7, 22.9, 27.1], BY = 9.6, BT = 34.8;
    for (const c of BAYS) {
      F.b(brk(3.6, 12.6), c - 1.8, c + 1.8, BY, BT, 0.25, 0.7); F.b(brk(2.6, 12.6), c - 1.3, c + 1.3, BY, BT, 0.7, 1.15);
      F.b(T, c - 1.5, c + 1.5, BY - 0.4, BY, 0.25, 0.9); F.b(T, c - 1.0, c + 1.0, BY - 0.8, BY - 0.4, 0.25, 0.75);
      for (let f = 0; f < 8; f++) {
        const Y = BY + 0.2 + f * 3.15;
        gw(F, c - 1.55, 0.55, Y + 0.7, Y + 2.3, 0.8, false, T, 0.28); gw(F, c, 1.0, Y + 0.7, Y + 2.3, 1.25, false, T, 0.28); gw(F, c + 1.55, 0.55, Y + 0.7, Y + 2.3, 0.8, false, T, 0.28);
        F.b(T, c - 1.9, c + 1.9, Y + 2.7, Y + 2.95, 0.25, 0.8); F.b(T, c - 1.4, c + 1.4, Y + 2.7, Y + 2.95, 0.8, 1.25);
      }
      F.b(T, c - 2.0, c + 2.0, BT, BT + 0.4, 0.2, 1.3); for (let x = c - 1.7; x < c + 1.7; x += 0.4) F.b(T, x, x + 0.18, BT + 0.4, BT + 0.95, 1.05, 1.2);
    }
    // plain windows beside the bows
    for (const uc of [0.55, 9.8, 15.05, 20.3, 29.55]) for (let f = 0; f < 8; f++) { const Y = BY + 0.2 + f * 3.15; gw(F, uc, uc < 1 || uc > 29 ? 0.6 : 0.8, Y + 0.7, Y + 2.3, 0.25, false, T, 0.28); }
    // ---- floors 7-13: window columns on a 2.1 m rhythm, with a stone belt course; the centre carries two tall stone-framed arches at floors 7-8
    F.b(T, 0, W, BT, BT + 0.4, 0, 0.4); F.b(T, 0, W, 34.2, 34.45, 0, 0.3);
    for (let r = 0; r < 7; r++) {
      const Y = 22.6 + 3.0 * r;
      for (let k = 0; k < 14; k++) { const uc = 1.5 + 2.1 * k; if (r < 2 && uc > 10.0 && uc < 20.2) continue; if (r < 4 && (uc < 10.4 || uc > 19.8)) continue; gw(F, uc, 1.0, Y + 0.6, Y + 2.1, 0.12, false, T, 0.28); }
    }
    for (const c of [12.4, 17.7]) {
      gw(F, c, 2.4, 23.2, 26.4, 0.2, true, T, 0.15);
      F.b(T, c - 1.6, c + 1.6, 27.55, 28.35, 0.1, 0.35); F.b('@th_gedk', c - 1.35, c + 1.35, 27.7, 28.2, 0.35, 0.4);
    }
    F.b(T, 14.7, 15.4, 22.6, 28.4, 0.1, 0.45); F.b(T, 10.0, 20.4, 28.4, 28.75, 0.1, 0.6); F.b(T, 9.9, 10.15, 22.6, 28.4, 0.1, 0.4); F.b(T, 20.25, 20.5, 22.6, 28.4, 0.1, 0.4);
    // ---- cornice with dentils
    F.b(T, -0.1, W + 0.1, 43.0, 44.4, 0, 0.85); for (let x = 0.2; x < W - 0.15; x += 0.5) F.b(T, x, x + 0.25, 42.7, 43.0, 0, 0.5);
    // ---- step gables over the two wings (west apex 53 m, east 50 m): brick, stone coping on every step, attic windows, finials
    const gable = (uc, hw, ys, ph, nWin) => {
      const steps = ys.length - 1, mw = (i) => lerp(hw, 1.1, i / (steps - 0.4));
      for (let i = 0; i < steps; i++) { const h = mw(i); F.b(brk(2 * h, ys[i + 1] - ys[i]), uc - h, uc + h, ys[i], ys[i + 1], 0, -1.2); F.b(T, uc - h - 0.15, uc + h + 0.15, ys[i + 1], ys[i + 1] + 0.18, 0.18, -1.35); if (i < steps - 1) for (const sx of [-1, 1]) F.b(T, uc + sx * (h + 0.05) - 0.12, uc + sx * (h + 0.05) + 0.12, ys[i + 1] + 0.18, ys[i + 1] + 0.5, 0.0, 0.24); }
      for (let i = 0; i < nWin; i++) { const uw = i === 0 ? [uc - 3.0, uc + 3.0] : i === 1 || i === 2 ? [uc] : []; for (const u of uw) gw(F, u, 0.9, ys[i] + 0.55, ys[i + 1] - 0.45, 0.12, false, T, 0.25); }
      const top = ys[steps]; F.b(T, uc - 0.2, uc + 0.2, top + 0.18, top + 1.6, -0.2, 0.2); F.b(T, uc - 0.1, uc + 0.1, top + 1.6, top + 2.3, -0.1, 0.1);
      void ph;
    };
    gable(4.9, 4.5, [44.4, 46.5, 48.6, 50.5, 52.2], 53, 3); gable(25.1, 4.5, [44.4, 46.5, 48.5, 50.0], 50, 3);
    // roofs behind: slate pitches over the wings and a hipped centre between the dormers
    { const ins = (u) => F.P(u, 44.5, -8);
      quad(SL, [F.P(0.4, 44.4, -1.2), F.P(4.9, 50.0, -1.2), F.P(4.9, 50.0, -22), F.P(0.4, 44.4, -22)], ins(2)); quad(SL, [F.P(9.4, 44.4, -1.2), F.P(4.9, 50.0, -1.2), F.P(4.9, 50.0, -22), F.P(9.4, 44.4, -22)], ins(7));
      quad(SL, [F.P(20.7, 44.4, -1.2), F.P(25.1, 47.2, -1.2), F.P(25.1, 47.2, -22), F.P(20.7, 44.4, -22)], ins(22)); quad(SL, [F.P(29.5, 44.4, -1.2), F.P(25.1, 47.2, -1.2), F.P(25.1, 47.2, -22), F.P(29.5, 44.4, -22)], ins(27));
      quad(SL, [F.P(9.6, 44.4, -1.2), F.P(20.5, 44.4, -1.2), F.P(20.5, 48.6, -10), F.P(9.6, 48.6, -10)], ins(15));
      tri(BP, F.P(9.6, 44.4, -1.2), F.P(9.6, 44.4, -10), F.P(9.6, 48.6, -10), F.P(15, 45, -6)); tri(BP, F.P(20.5, 44.4, -1.2), F.P(20.5, 44.4, -10), F.P(20.5, 48.6, -10), F.P(15, 45, -6));
      F.b(SL, 9.6, 20.5, 48.6, 48.8, -10, -22); }
    // ---- three dormers with pediments and finials (the centre one taller)
    for (const [uc, h] of [[11.8, 3.4], [15.05, 5.0], [18.3, 3.4]]) {
      const y1 = 44.4 + h, hw = 1.1;
      F.b(brk(2 * hw, h), uc - hw, uc + hw, 44.4, y1, 0, -1.4); F.b(T, uc - hw - 0.15, uc - hw, 44.4, y1, 0, 0.2); F.b(T, uc + hw, uc + hw + 0.15, 44.4, y1, 0, 0.2);
      if (h > 4.5) { gw(F, uc, 0.9, 45.2, 47.2, 0.12, false, T, 0.25); gw(F, uc, 0.9, 47.8, y1 - 0.7, 0.12, false, T, 0.25); } else gw(F, uc, 0.9, 45.2, y1 - 0.7, 0.12, false, T, 0.25);
      for (const sx of [-1, 1]) F.b(T, uc + sx * (hw + 0.3) - 0.09, uc + sx * (hw + 0.3) + 0.09, 44.4, y1, 0.0, 0.3);
      F.b(T, uc - hw - 0.2, uc + hw + 0.2, y1, y1 + 0.22, 0.25, -1.45);
      tri(T, F.P(uc - hw - 0.2, y1 + 0.22, 0.12), F.P(uc + hw + 0.2, y1 + 0.22, 0.12), F.P(uc, y1 + 1.5, 0.12), F.P(uc, y1 - 1, -1));
      tri(BP, F.P(uc - hw, y1 + 0.22, 0.14), F.P(uc + hw, y1 + 0.22, 0.14), F.P(uc, y1 + 1.2, 0.14), F.P(uc, y1 - 1, -1));
      F.b(T, uc - 0.07, uc + 0.07, y1 + 1.4, y1 + 2.2, 0.0, 0.14);
    }
    // ---- side walls above the neighbours: blank dark window grids (brick shell shows through between)
    for (const [x0, dx] of [[l.maxX, 0.11]]) for (let r = 0; r < 6; r++) for (let k = 0; k < 6; k++) {
      if (27 + r * 2.9 < 26 || (r + k) % 2) continue;
      const zc = l.maxZ - 3.5 - k * 4.4; box(((r * 7 + k * 3) % 5 === 0) ? '@th_winlit' : '@th_gewin', x0, x0 + dx, 27 + r * 3.0, 27 + r * 3.0 + 1.8, zc - 0.5, zc + 0.5);
    }
    solid(l, HT); light({ type: 'point', pos: F.P(W / 2, 3.4, 2.2), color: 0xffd8a0, intensity: 100, distance: 8 }); light({ type: 'point', pos: F.P(W * 0.5, 12, 3.5), color: 0xffc890, intensity: 60, distance: 14 });
  }

  // ---- Round 28 (L215): 1921 Georgian Revival concert-hall front on W 43rd St (lot 'concert_hall', 38 m frontage, designed to read as four storeys): brown Flemish-bond brick with limestone trim;
  // a blind arcade of seven arched double doors between fluted pilasters with a lunette and keystone over each, brick end bays with plain doors, three steel-and-glass canopies on rods,
  // a stepped Greek-key band, a blank limestone plaque with four arched niches, a second key band, a seven-window attic with grilles, lozenges and ocular end panels, an
  // Adamesque frieze, dentils and a balustrade. Every panel is blank (no names or text). Sizes are estimates from photographs.
  for (const l of lots.filter((o) => o.custom === 'concert_hall')) {
    const W = l.maxX - l.minX, dep = l.maxZ - l.minZ, F = mk(l.maxZ, +1, l.minX, l.maxX), HT = 24, EB = 2.6, BW = 4.7;
    std('thlime', 0xada284, 0.9); std('thlimed', 0x8c8268, 0.9); std('thcan', 0x2a4443, 0.4, { metalness: 0.4 }); std('thbrp', 0x7a4e3e, 0.95); std('thplq', 0xc9bea0, 0.85);
    const pat = (n, draw, repU, repV) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); draw(g);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(repU, repV);
      custom.set('@th_' + n, new THREE.MeshStandardMaterial({ map: t, color: 0xffffff, roughness: 0.92, metalness: 0 })); return '@th_' + n; };
    // brown brick in Flemish bond (headers and stretchers alternate in a course); 1.2 m tile, UVs per box face so the repeat follows the box size
    const brk = (w, h) => { const rw = Math.max(1, Math.round(w)), rh = Math.max(1, Math.round(h)), key = `thbr_${rw}_${rh}`; if (custom.has('@th_' + key)) return '@th_' + key;
      return pat(key, (g) => { g.fillStyle = 'rgb(126,118,108)'; g.fillRect(0, 0, 128, 128);   // L219: true Flemish bond, greyer red-brown brick, 1 px joints
        for (let r = 0; r < 20; r++) { let x = r % 2 ? -16 : 0, st = true; while (x < 128) { const w = st ? 21.3 : 10.7, sh = (((r * 7 + Math.round(x + 16) * 13) % 5) - 2) * 4; g.fillStyle = `rgb(${54 + sh},${37 + sh},${35 + sh})`; g.fillRect(x + 0.5, r * 6.4 + 0.5, w - 1.0, 5.4); if (x + w > 128) g.fillRect(x - 128 + 0.5, r * 6.4 + 0.5, w - 1.0, 5.4); x += w; st = !st; } } }, rw / 1.2, rh / 1.2); };
    const T = '@th_thlime', TD = '@th_thlimed', IR = '@th_iron', DK = '@th_dark', CN = '@th_thcan', BP = '@th_thbrp';
    // semicircular head from y0 up: n slices of half-width hw; glass key, ring of limestone ringW wide at depth dr
    const arch = (uc, hw, y0, n, ringW, dr, glass, d = 0.0) => { const R = hw + ringW;
      for (let k = 0; k < n; k++) { const ya = y0 + hw * k / n, yb = y0 + hw * (k + 1) / n, ym = (ya + yb) / 2 - y0, h = hw * Math.sqrt(1 - (ym / hw) ** 2);
        F.b(glass, uc - h, uc + h, ya, yb, d, d + 0.06);
        if (ringW > 0) { const Ho = Math.sqrt(Math.max(R * R - ym * ym, 0.01)); F.b(T, uc - Ho, uc - h + 0.02, ya, yb, 0, dr); F.b(T, uc + h - 0.02, uc + Ho, ya, yb, 0, dr); } }
      if (ringW > 0) for (let j = 0; j < 3; j++) { const ya = y0 + hw + ringW * j / 3, yb = y0 + hw + ringW * (j + 1) / 3, ym = (ya + yb) / 2 - y0, Ho = Math.sqrt(Math.max(R * R - ym * ym, 0.01)); F.b(T, uc - Ho, uc + Ho, ya, yb, 0, dr); } };
    // ---- brick shell over the whole footprint
    F.b(brk(W, HT), 0, W, 0, HT, 0, -dep);
    // ---- ground storey: seven arched double doors between fluted limestone pilasters, brick end bays
    for (let k = 0; k <= 7; k++) { const u = EB + BW * k;
      F.b(T, u - 0.28, u + 0.28, 0, 4.62, 0, 0.14); F.b(T, u - 0.4, u + 0.4, 4.62, 5.07, 0, 0.32); F.b(T, u - 0.36, u + 0.36, 0, 0.3, 0, 0.3); }
    F.b(T, EB - 0.45, W - EB + 0.45, 4.62, 5.07, 0, 0.2);                                                           // continuous impost band at the arch springing
    for (let k = 0; k < 7; k++) { const uc = EB + BW * (k + 0.5);
      F.b(T, uc - 1.9, uc + 1.9, 0, 0.15, 0.45, 0.9); F.b(T, uc - 1.9, uc + 1.9, 0.15, 0.3, 0.0, 0.45);          // two steps
      F.b((q(), '@th_win'), uc - 1.7, uc + 1.7, 0.3, 3.15, 0.0, 0.06); F.b(IR, uc - 0.04, uc + 0.04, 0.3, 3.15, 0.06, 0.1); F.b(IR, uc - 1.7, uc + 1.7, 1.6, 1.68, 0.06, 0.1);   // door leaves
      F.b('@th_winlit', uc - 1.7, uc + 1.7, 3.2, 3.7, 0.0, 0.06);                                                    // multi-pane transom
      for (const f of [-1.1, -0.55, 0, 0.55, 1.1]) F.b(IR, uc + f - 0.02, uc + f + 0.02, 3.2, 3.7, 0.06, 0.09);
      F.b(T, uc - 1.8, uc + 1.8, 3.7, 4.05, 0, 0.2); F.b(T, uc - 1.0, uc + 1.0, 4.35, 4.55, 0, 0.1);               // lintel band, blank spandrel panel
      arch(uc, 1.6, 5.07, 16, 0.33, 0.2, q() < 0.35 ? '@th_winlit' : '@th_win');                                     // lunette under the archivolt
      F.b(T, uc - 0.22, uc + 0.22, 6.75, 7.35, 0, 0.3);                                                              // keystone
    }
    for (const [uc, s] of [[EB / 2, 1], [W - EB / 2, 1]]) { void s;
      F.b('@th_dark', uc - 0.75, uc + 0.75, 0.2, 3.0, 0, 0.08); F.b(IR, uc - 0.03, uc + 0.03, 0.2, 3.0, 0.08, 0.11); F.b(BP, uc - 1.0, uc + 1.0, 3.0, 3.45, 0, 0.1); F.b(T, uc - 0.85, uc + 0.85, 0, 0.2, 0, 0.3);
      F.b(BP, uc - 1.05, uc + 1.05, 3.45, 3.55, 0, 0.14); win(F, uc, 1.2, 5.4, 7.0, 0.0, false, T, 0.2); }
    // ---- three steel-and-glass canopies on rods, with small lamps under them (fascias stay blank)
    for (const [a, z] of [[EB, EB + BW], [W - EB - BW, W - EB], [EB + 2 * BW, EB + 5 * BW]]) {
      F.b(CN, a, z, 3.95, 4.3, 0.2, 1.7); F.b('@th_glassb', a + 0.1, z - 0.1, 4.3, 4.36, 0.2, 1.65); F.b(IR, a, z, 4.3, 4.38, 0.0, 0.2);
      for (const u of [a + 0.35, z - 0.35]) { F.b(IR, u - 0.025, u + 0.025, 4.38, 4.62, 0, 0.05); F.b(IR, u - 0.025, u + 0.025, 4.3, 4.62, 1.6, 1.65); F.b(IR, u - 0.02, u + 0.02, 4.6, 4.66, 0.05, 1.65); }
      const nl = Math.round((z - a) / 2.3) + 1; for (let i = 0; i < nl; i++) { const u = a + 0.5 + (z - a - 1.0) * i / Math.max(1, nl - 1); F.b('@th_winlit', u - 0.12, u + 0.12, 3.72, 3.95, 0.85, 1.09); } }
    // ---- stepped Greek-key bands over the mezzanine and over the middle storeys, brick string courses
    const key = (y0) => { F.b(T, -0.05, W + 0.05, y0, y0 + 0.6, 0, 0.15); for (let x = 0.15; x < W - 0.3; x += 0.3) { F.b(TD, x, x + 0.14, y0 + 0.12, y0 + 0.48, 0.15, 0.21); F.b(TD, x + 0.14, x + 0.24, y0 + 0.12, y0 + 0.2, 0.15, 0.21); } F.b(T, -0.08, W + 0.08, y0 + 0.6, y0 + 0.75, 0, 0.3); };
    key(7.9); key(16.0);
    // ---- middle storeys: a blank limestone plaque (no text), four arched niches, a row of small sash windows
    F.b(T, 12.0, 26.1, 9.6, 9.85, 0, 0.2); F.b(T, 12.0, 26.1, 12.75, 13.0, 0, 0.2); F.b(T, 12.0, 12.25, 9.85, 12.75, 0, 0.2); F.b(T, 25.85, 26.1, 9.85, 12.75, 0, 0.2); F.b('@th_thplq', 12.25, 25.85, 9.85, 12.75, 0, 0.12);
    F.b(T, 12.55, 25.55, 10.15, 10.21, 0.12, 0.16); F.b(T, 12.55, 25.55, 12.39, 12.45, 0.12, 0.16); F.b(T, 12.55, 12.61, 10.21, 12.39, 0.12, 0.16); F.b(T, 25.49, 25.55, 10.21, 12.39, 0.12, 0.16);   // thin inner rail, face stays blank
    for (const uc of [EB + BW * 0.5, EB + BW * 1.5, EB + BW * 5.5, EB + BW * 6.5]) {
      F.b(T, uc - 0.95, uc - 0.7, 9.05, 12.6, 0, 0.2); F.b(T, uc + 0.7, uc + 0.95, 9.05, 12.6, 0, 0.2); F.b(T, uc - 1.05, uc + 1.05, 8.85, 9.05, 0, 0.3);
      F.b(DK, uc - 0.7, uc + 0.7, 12.0, 12.6, 0, 0.05); arch(uc, 0.7, 12.6, 8, 0.25, 0.2, DK); F.b(T, uc - 0.16, uc + 0.16, 13.35, 13.8, 0, 0.26); F.b(T, uc - 0.3, uc + 0.3, 10.5, 10.62, 0.05, 0.12); }
    for (let k = -1; k <= 7; k++) { const uc = k < 0 ? EB / 2 : k === 7 ? W - EB / 2 : EB + BW * (k + 0.5); if (k === 7 || k < 0 || true) { win(F, uc, 1.1, 14.0, 15.6, 0.0, false, null, 0.2); F.b(T, uc - 0.7, uc + 0.7, 13.85, 14.0, 0, 0.22); F.b(T, uc - 0.67, uc + 0.67, 15.6, 15.74, 0, 0.16); } }
    // ---- attic: seven tall windows with grilles and keystone lintels, lozenges between, ocular end panels
    for (let k = 0; k < 7; k++) { const uc = EB + BW * (k + 0.5);
      win(F, uc, 1.5, 18.0, 20.7, 0.0, false, null, 0.25); F.b(T, uc - 0.9, uc + 0.9, 17.85, 18.0, 0, 0.22); F.b(T, uc - 0.87, uc + 0.87, 20.7, 20.84, 0, 0.16); F.b(IR, uc - 0.75, uc + 0.75, 17.1, 17.78, 0.0, 0.12); for (let x = uc - 0.7; x < uc + 0.72; x += 0.14) F.b(IR, x, x + 0.04, 17.1, 17.78, 0.12, 0.15);
      F.b(T, uc - 1.0, uc + 1.0, 20.9, 21.25, 0, 0.3); F.b(T, uc - 0.18, uc + 0.18, 20.8, 21.45, 0, 0.36); }
    for (let k = 1; k < 7; k++) { const u = EB + BW * k; F.b(T, u - 0.25, u + 0.25, 19.24, 19.36, 0, 0.1); for (const [w, dy] of [[0.34, 0.12], [0.34, -0.12], [0.16, 0.24], [0.16, -0.24]]) F.b(T, u - w / 2, u + w / 2, 19.3 + dy - 0.06, 19.3 + dy + 0.06, 0, 0.1); }
    for (const uc of [EB / 2, W - EB / 2]) { F.b(T, uc - 1.0, uc + 1.0, 17.6, 17.75, 0, 0.12); F.b(T, uc - 1.0, uc + 1.0, 20.85, 21.0, 0, 0.12); F.b(T, uc - 1.0, uc - 0.85, 17.75, 20.85, 0, 0.12); F.b(T, uc + 0.85, uc + 1.0, 17.75, 20.85, 0, 0.12);
      F.b(T, uc - 0.65, uc + 0.65, 18.65, 19.95, 0.0, 0.1); F.b('@th_winlit', uc - 0.45, uc + 0.45, 18.85, 19.75, 0.1, 0.14); }
    // ---- crown: Adamesque frieze, dentils, cornice, balustrade on piers
    F.b(T, -0.05, W + 0.05, 21.8, 22.5, 0, 0.35); for (let x = 0.6; x < W - 0.5; x += 1.2) { F.b(TD, x, x + 0.5, 22.0, 22.3, 0.35, 0.4); F.b(T, x + 0.2, x + 0.3, 21.9, 22.4, 0.4, 0.43); }
    for (let x = 0.1; x < W - 0.2; x += 0.4) F.b(T, x, x + 0.2, 22.5, 22.8, 0.35, 0.5); F.b(T, -0.1, W + 0.1, 22.8, 23.2, 0, 0.8);
    F.b(T, 0.1, W - 0.1, 23.2, 23.3, 0.15, 0.65); for (let x = 0.35; x < W - 0.3; x += 0.35) F.b(T, x, x + 0.14, 23.3, 23.85, 0.3, 0.5); F.b(T, 0.1, W - 0.1, 23.85, 24.0, 0.2, 0.6);
    for (const u of [0.25, ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => EB + BW * k), W - 0.25]) F.b(T, u - 0.25, u + 0.25, 23.2, 24.0, 0.2, 0.7);
    solid(l, HT); light({ type: 'point', pos: F.P(W / 2, 3.4, 2.2), color: 0xffd8a0, intensity: 100, distance: 8 }); light({ type: 'point', pos: F.P(W / 2, 10, 3.5), color: 0xffc890, intensity: 60, distance: 14 });
  }

  // ---- Round 29 (L221): 1931 Art Deco hotel front on W 47th St (lot 'deco_hotel', 66 m frontage, u = 0 at the east end). Only the street storeys: a tan granite base with shop glass and
  // gilt grilles, a recessed entrance under a black canopy with gold fans, a zigzag frieze with a green ribbon, then five brick storeys with chevron spandrels and louvres that meet
  // the tower (backdrop/times-square-towers.js buildEdison) above. From y 4.55 up the skin stands 0.55 m out to cover that tower's base box (it starts at y 4.6); below, everything
  // stays within 0.15 m of the lot line so characters do not sink into it. The piers sit on the tower's pier lines (u = 3.36 + 6k) and the storey pitch is its 3.1 m. Canopy, plaques and blade board are blank (no names). Sizes are estimates from photographs.
  for (const l of lots.filter((o) => o.custom === 'deco_hotel')) {
    const W = l.maxX - l.minX, dep = l.maxZ - l.minZ, F = mk(l.minZ, -1, l.minX, l.maxX), EC = 33, BASE = 10.1, FZ = 11.0, TOP = 26.35;
    std('dh_granite', 0x8c7356, 0.7); std('dh_granited', 0x4a3d32, 0.6); std('dh_louvre', 0x3a332b, 0.8); std('dh_ribbon', 0x3f5a46, 0.6); std('dh_black', 0x161616, 0.35, { metalness: 0.2 });
    std('dh_stone', 0x9a8c74, 0.9); std('dh_hedge', 0x24382a, 0.95); std('dh_brass', 0x8a7344, 0.45, { metalness: 0.5 }); lit('dh_shop', 0xffc27a, 0.22, 0x17130f); lit('dh_soffit', 0xffb860, 0.16, 0x2e2418);
    const pat = (n, draw, repU, repV) => { const key = `dh_${n}_${repU.toFixed(1)}_${repV.toFixed(1)}`; if (custom.has('@th_' + key)) return '@th_' + key;
      const c = document.createElement('canvas'); c.width = c.height = 128; draw(c.getContext('2d'));
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(repU, repV);
      custom.set('@th_' + key, new THREE.MeshStandardMaterial({ map: t, color: 0xffffff, roughness: 0.92, metalness: 0 })); return '@th_' + key; };
    // pale cream-grey brick, 1.2 m tile
    const brk = (w, h, pier) => pat(pier ? 'brp' : 'br', (g) => { const t = (r, gg, b) => pier ? `rgb(${Math.min(255, Math.round(r * 1.23))},${Math.min(255, Math.round(gg * 1.27))},${Math.min(255, Math.round(b * 1.34))})` : `rgb(${r},${gg},${b})`; g.fillStyle = t(168, 158, 138); g.fillRect(0, 0, 128, 128);
      for (let r = 0; r < 20; r++) for (let x = r % 2 ? -10 : 0; x < 128; x += 21.3) { const sh = (((r * 7 + Math.round(x + 10) * 3) % 5) - 2) * 3; g.fillStyle = t(156 + sh, 144 + sh, 121 + sh); g.fillRect(x + 0.5, r * 6.4 + 0.5, 20.3, 5.4); if (x + 21.3 > 128) g.fillRect(x - 128 + 0.5, r * 6.4 + 0.5, 20.3, 5.4); } },
      Math.max(0.5, Math.round(w / 1.2)), Math.max(0.5, Math.round(h / 1.2)));
    const chevron = pat('chev', (g) => { g.fillStyle = '#8a7558'; g.fillRect(0, 0, 128, 128); g.lineWidth = 10;
      for (let k = -1; k < 5; k++) { g.strokeStyle = k % 2 ? '#b09a74' : '#5c4e3a'; g.beginPath(); for (let i = 0; i <= 4; i++) g.lineTo(i * 32, k * 30 + (i % 2 ? 6 : 34)); g.stroke(); } }, 1, 1);
    const zig = (w) => pat('zig', (g) => { g.fillStyle = '#3f5a46'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#a08a62'; g.beginPath(); g.moveTo(0, 128);
      for (let i = 0; i < 2; i++) { const x = i * 64; g.lineTo(x, 92); g.lineTo(x + 16, 92); g.lineTo(x + 16, 58); g.lineTo(x + 32, 24); g.lineTo(x + 48, 58); g.lineTo(x + 48, 92); g.lineTo(x + 64, 92); } g.lineTo(128, 128); g.fill(); }, Math.round(w / 1.1), 1);
    const grille = (w, h) => pat('gr', (g) => { g.fillStyle = '#2a241a'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#a58c52'; g.lineWidth = 11;
      for (const x of [0, 32, 64, 96, 128]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 128); g.stroke(); } g.lineWidth = 8; for (const y of [0, 64, 128]) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); }
      g.beginPath(); g.moveTo(0, 64); g.lineTo(64, 0); g.lineTo(128, 64); g.lineTo(64, 128); g.closePath(); g.stroke(); }, Math.max(1, Math.round(w / 1.1)), Math.max(1, Math.round(h / 1.1)));
    const G0 = '@th_dh_granite', GD = '@th_dh_granited', ST = '@th_dh_stone', BK = '@th_dh_black', AU = '@th_gold', BR = '@th_dh_brass', IR = '@th_iron';
    // ---- body: only the ground storey (the tower mass fills the lot above 4.6 m)
    F.b(GD, 0, W, 0, 4.6, 0, -dep);
    // ---- base skin, split around the entrance recess; plinth and cap
    const EA = EC - 3.6, EZ = EC + 3.6;
    const UP = 4.55;                                                                                    // where the skin steps out over head height
    F.b(G0, -0.4, EA, 0, UP, 0, 0.04); F.b(G0, EZ, W + 0.4, 0, UP, 0, 0.04); F.b(G0, EA, EZ, 4.5, UP, 0, 0.04); F.b(G0, -0.4, W + 0.4, UP, BASE, 0, 0.55);
    F.b(ST, -0.46, W + 0.46, UP - 0.03, UP + 0.2, 0, 0.75);                                               // string course over the step
    F.b(GD, -0.42, EA, 0, 0.45, 0.04, 0.12); F.b(GD, EZ, W + 0.42, 0, 0.45, 0.04, 0.12); F.b(GD, -0.42, W + 0.42, 9.0, 9.14, 0.55, 0.62);
    // shop bays both sides of the entrance: glass, a transom, then a gilt grille panel above
    for (const [a, z] of [[0.3, 25.9], [40.1, W - 0.3]]) { const n = 5, bw = (z - a) / n;
      for (let k = 0; k <= n; k++) { const u = a + bw * k; F.b(G0, u - 0.35, u + 0.35, 0.45, UP, 0.04, 0.14); F.b(G0, u - 0.35, u + 0.35, UP, 8.8, 0.55, 0.72); }
      for (let k = 0; k < n; k++) { const u0 = a + bw * k + 0.55, u1 = a + bw * (k + 1) - 0.55, um = (u0 + u1) / 2;
        F.b(q() < 0.55 ? '@th_dh_shop' : '@th_win', u0, u1, 0.6, 4.4, 0.04, 0.06); F.b(IR, um - 0.04, um + 0.04, 0.6, 4.4, 0.06, 0.08); F.b(IR, u0, u1, 3.45, 3.55, 0.06, 0.08);
        for (const u of [u0 - 0.08, u1]) F.b(BR, u, u + 0.08, 0.5, 4.5, 0.04, 0.11); F.b(BR, u0, u1, 4.4, 4.52, 0.04, 0.11); F.b(GD, u0, u1, 0.45, 0.6, 0.04, 0.11);
        F.b(grille(u1 - u0, 3.2), u0, u1, 5.1, 8.3, 0.55, 0.61); F.b(ST, u0 - 0.15, u1 + 0.15, 8.3, 8.48, 0.55, 0.7); F.b(ST, u0 - 0.15, u1 + 0.15, 4.92, 5.1, 0.55, 0.7); } }
    // ---- entrance: recessed dark doors, two blank plaques, two planter boxes
    F.b(BK, EA, EZ, 0, 4.5, 0.0, 0.03);
    for (const u of [EC - 1.6, EC + 1.6]) { F.b('@th_dh_shop', u - 1.0, u + 1.0, 0.1, 3.3, 0.03, 0.06); F.b(BR, u - 0.04, u + 0.04, 0.1, 3.3, 0.06, 0.1); for (const e of [-1.06, 1.0]) F.b(BR, u + e, u + e + 0.06, 0.1, 3.36, 0.03, 0.1); F.b(BR, u - 1.06, u + 1.06, 3.3, 3.42, 0.03, 0.1); }
    for (const s of [-1, 1]) { const u = EC + s * 4.9;
      F.b(BR, u - 0.6, u + 0.6, 2.4, 3.1, 0.04, 0.08);                                                  // blank plaque
      F.b(BK, u - 0.95, u + 0.95, 0, 0.75, 0.04, 0.15); F.b('@th_dh_hedge', u - 0.85, u + 0.85, 0.75, 1.75, 0.05, 0.13); }   // shallow planters, clipped hedge
    // ---- canopy: blank black fascia, gold edges, three stepped fans, a lit soffit with lamps (soffit 3.5 m, clear of the door frames)
    const CA = 25.9, CZ = 40.1;
    F.b(BK, CA, CZ, 3.5, 4.5, 0.04, 3.2);
    for (const y of [3.5, 4.42]) { F.b(AU, CA - 0.04, CZ + 0.04, y, y + 0.1, 3.18, 3.24); for (const u of [CA - 0.04, CZ - 0.02]) F.b(AU, u, u + 0.06, y, y + 0.1, 0.04, 3.18); }
    for (const u of [CA + 0.45, EC, CZ - 0.45]) for (let k = 0; k < 5; k++) { const hw = 0.18 + k * 0.14; F.b(k % 2 ? BR : AU, u - hw, u + hw, 3.52 + k * 0.26, 3.78 + k * 0.26, 3.2, 3.36 - k * 0.01); }
    F.b('@th_dh_soffit', CA + 0.15, CZ - 0.15, 3.48, 3.5, 0.1, 3.05);
    for (let u = CA + 1.2; u < CZ - 0.8; u += 1.7) for (const d of [1.3, 2.5]) F.b('@th_winlit', u - 0.14, u + 0.14, 3.46, 3.5, d - 0.14, d + 0.14);
    // ---- zigzag frieze with its green ribbon and a cap ledge
    F.b(ST, -0.45, W + 0.45, BASE, BASE + 0.12, 0, 0.75); F.b(zig(W + 0.9), -0.45, W + 0.45, BASE + 0.12, FZ - 0.25, 0, 0.66);
    F.b('@th_dh_ribbon', -0.47, W + 0.47, FZ - 0.25, FZ - 0.14, 0, 0.72); F.b(ST, -0.5, W + 0.5, FZ - 0.14, FZ, 0, 0.82);
    // ---- shaft: brick skin, piers on the tower's pier lines, three window columns a bay with chevron spandrels and louvres
    F.b(brk(W + 0.8, TOP - FZ), -0.4, W + 0.4, FZ, TOP, 0, 0.55);
    for (let k = 0; k <= 10; k++) { const u = 3.36 + 6 * k; F.b(brk(1, TOP - FZ, true), u - 0.5, u + 0.5, FZ, TOP, 0.55, 0.84); }
    // the windows follow the tower shader above (buildEdison, 2 m columns from the east end, 1.0 x 1.86 m panes, 3.1 m storeys) so no seam shows at the belt; panes are cut back where a pier covers them
    const cols = [0.18, 2.18]; for (let k = 0; k < 10; k++) for (const o of [0.82, 2.82, 4.82]) cols.push(3.36 + 6 * k + o); cols.push(64.18, 66.18);
    const litQ = Array.from({ length: 160 }, () => q() < 0.22);                                          // the same 160 draws as before, so later lots do not shift
    cols.forEach((u, i) => { let a = Math.max(-0.4, u - 0.5); const z = Math.min(W + 0.4, u + 0.5);
      for (let k = 0; k <= 10; k++) { const p = 3.36 + 6 * k; if (a > p - 0.5 && a < p + 0.5) a = p + 0.5; }
      for (let f = 0; f < 5; f++) { const s = 11.42 + 3.1 * f;
        F.b(litQ[(i * 5 + f) % 160] ? '@th_winlit' : '@th_win', a, z, s, s + 1.86, 0.55, 0.59);
        F.b(IR, a, z, s + 0.9, s + 0.96, 0.59, 0.61);
        F.b(ST, a - 0.06, z + 0.06, s + 1.86, s + 1.98, 0.55, 0.66);
        F.b(chevron, a, z, s - (f > 0 ? 0.6 : 0.38), s - 0.04, 0.55, 0.64);
        if (f > 0) F.b('@th_dh_louvre', a, z, s - 1.08, s - 0.66, 0.55, 0.6); } });
    F.b(ST, -0.5, W + 0.5, TOP, TOP + 0.25, 0, 0.85); F.b(ST, -0.45, W + 0.45, TOP + 0.25, TOP + 0.4, 0, 0.68);     // belt ledge where the tower takes over
    // ---- a blank blade board on two arms near the east end
    F.b(BK, 7.85, 8.15, 12.4, 19.4, 1.1, 2.0); for (const y of [12.9, 18.8]) F.b(IR, 7.95, 8.05, y, y + 0.1, 0.55, 1.1);
    for (const y of [12.4, 19.32]) F.b(AU, 7.83, 8.17, y, y + 0.08, 1.08, 2.02);
    solid(l, l.height); light({ type: 'point', pos: F.P(EC, 2.8, 2.4), color: 0xffd8a0, intensity: 70, distance: 8 }); light({ type: 'point', pos: F.P(12, 4, 2.2), color: 0xffc890, intensity: 60, distance: 10 }); light({ type: 'point', pos: F.P(52, 4, 2.2), color: 0xffc890, intensity: 60, distance: 10 });
  }

  // ---- Round 30 (L223): 1928 theatre front on W 47th St (lot 'drama_1928', 30.5 m, u = 0 at the west end): a rusticated limestone-painted terracotta ground storey with two arched door
  // groups and a small door between, a blank marquee on scrolled bronze brackets, grey-cream brick above with a terracotta grid screen under a curved cord moulding, a fire escape,
  // a blank blade board and a framed blank panel, and a parapet with short flat ends and a broad arched crown. No names or text anywhere. Below 4.5 m everything stays within 0.15 m of the lot line.
  // Sizes are estimates from photographs.
  for (const l of lots.filter((o) => o.custom === 'drama_1928')) {
    const W = l.maxX - l.minX, F = mk(l.maxZ, +1, l.minX, l.maxX), c = W / 2;
    std('eb_stone', 0x9f9783, 0.9); std('eb_trim', 0xada284, 0.9); std('eb_joint', 0x6a685f, 0.95); std('eb_black', 0x060505, 0.5); std('eb_bronze', 0x4e3f28, 0.5, { metalness: 0.5 }); std('eb_gilt', 0x8a6628, 0.55);
    const tile = (n, draw) => { const cv2 = document.createElement('canvas'); cv2.width = cv2.height = 128; draw(cv2.getContext('2d'));
      const t = new THREE.CanvasTexture(cv2); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
      custom.set('@th_' + n, new THREE.MeshStandardMaterial({ map: t, color: 0xffffff, roughness: 0.92, metalness: 0 })); return '@th_' + n; };
    // grey-cream brick, 1.2 m tile
    const brick = tile('eb_brick', (g) => { g.fillStyle = 'rgb(150,145,134)'; g.fillRect(0, 0, 128, 128);
      for (let r = 0; r < 20; r++) for (let k = 0; k < 6; k++) { const x = k * 64 / 3 - (r % 2 ? 32 / 3 : 0), sh = (((r * 7 + k * 3) % 5) - 2) * 3; g.fillStyle = `rgb(${138 + sh},${133 + sh},${122 + sh})`; g.fillRect(x + 0.5, r * 6.4 + 0.5, 20.3, 5.4); if (x < 0) g.fillRect(x + 128.5, r * 6.4 + 0.5, 20.3, 5.4); } });
    // one screen cell: a framed square, + and x bars and a round medallion
    const grid = tile('eb_grid', (g) => { g.fillStyle = '#211e19'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#989079'; g.lineWidth = 20; g.strokeRect(0, 0, 128, 128); g.lineWidth = 8;
      g.beginPath(); g.moveTo(64, 0); g.lineTo(64, 128); g.moveTo(0, 64); g.lineTo(128, 64); g.moveTo(0, 0); g.lineTo(128, 128); g.moveTo(128, 0); g.lineTo(0, 128); g.stroke();
      g.fillStyle = '#989079'; g.beginPath(); g.arc(64, 64, 23, 0, 7); g.fill(); g.fillStyle = '#6d675a'; g.beginPath(); g.arc(64, 64, 9, 0, 7); g.fill(); });
    // Greek-key strip: a 0.6 m repeat
    const key = tile('eb_key', (g) => { g.fillStyle = '#ada284'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#5f5a4c'; g.lineWidth = 13; g.beginPath(); g.moveTo(0, 108); g.lineTo(108, 108); g.lineTo(108, 22); g.lineTo(22, 22); g.lineTo(22, 70); g.lineTo(66, 70); g.stroke(); });
    const T = '@th_eb_trim', ST = '@th_eb_stone', J = '@th_eb_joint', BK = '@th_eb_black', BZ = '@th_eb_bronze', IR = '@th_iron', DK = '@th_dark', GL = '@th_goldline';
    // a prism on a simple polygon of [u, y] points (counter-clockwise), from depth d0 to d1; the front face is mapped in metres / (tu, ty) from (ou, oy)
    const poly = (k, pts, d0, d1, tu = 1.2, ty = 1.2, ou = 0, oy = 0, back = false) => {   // back: also close the face at d0
      if (pts.reduce((t, [u, y], i) => { const [u2, y2] = pts[(i + 1) % pts.length]; return t + u * y2 - u2 * y; }, 0) < 0) pts = [...pts].reverse();   // the side walls need counter-clockwise
      const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([u, y]) => new THREE.Vector2(u, y)))), p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) { const u = p.getX(i), y = p.getY(i); uv.setXY(i, (u - ou) / tu, (y - oy) / ty); p.setXYZ(i, ...F.P(u, y, d1)); }
      put(k, g);
      if (back) { const h = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([u, y]) => new THREE.Vector2(u, y)))), hp = h.attributes.position, huv = h.attributes.uv, ix = Array.from(h.index.array);
        for (let i = 0; i < hp.count; i++) { const u = hp.getX(i), y = hp.getY(i); huv.setXY(i, (u - ou) / tu, (y - oy) / ty); hp.setXYZ(i, ...F.P(u, y, d0)); h.attributes.normal.setXYZ(i, 0, 0, -1); }
        for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]]; h.setIndex(ix); put(k, h); }
      pts.forEach(([u, y], i) => { const [u2, y2] = pts[(i + 1) % pts.length], s = new THREE.BufferGeometry(), n = Math.hypot(y2 - y, u2 - u) || 1, nx = (y2 - y) / n, ny = -(u2 - u) / n;
        s.setAttribute('position', new THREE.Float32BufferAttribute([...F.P(u, y, d1), ...F.P(u, y, d0), ...F.P(u2, y2, d0), ...F.P(u2, y2, d1)], 3));
        s.setAttribute('normal', new THREE.Float32BufferAttribute([nx, ny, 0, nx, ny, 0, nx, ny, 0, nx, ny, 0], 3));
        s.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0], 2)); s.setIndex([0, 1, 2, 0, 2, 3]); put(k, s); });
    };
    const rect = (k, u0, u1, y0, y1, d0, d1, tu, ty, ou, oy) => poly(k, [[u0, y0], [u1, y0], [u1, y1], [u0, y1]], d0, d1, tu, ty, ou, oy);
    // half-ellipse outline from the left springing over the crown to the right one
    const curve = (uc, hw, y0, rise, n = 20) => Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI * (1 - i / n); return [uc + hw * Math.cos(a), y0 + rise * Math.sin(a)]; });
    // ---- body and brick skin (flat ground storey behind it)
    const P0 = 4.6, P1 = 25.85, TW = 14.6, TE = 15.9;   // ends of the raised parapet; cornice tops of the lower west and east wings
    F.b(ST, 0, W, 0, 4.75, 0, -30); F.b(ST, P0, P1, 4.75, 17.3, -0.02, -30); F.b(ST, 0, P0, 4.75, TW - 0.05, -0.02, -30); F.b(ST, P1, W, 4.75, TE - 0.05, -0.02, -30);
    F.b('@th_slate', P0, P1, 17.3, 17.45, -0.3, -29.7); F.b('@th_slate', 0.3, P0, TW - 0.05, TW + 0.1, -0.3, -29.7); F.b('@th_slate', P1, W - 0.3, TE - 0.05, TE + 0.1, -0.3, -29.7);
    rect(brick, P0, P1, 5.2, 16.6, 0, 0.02); rect(brick, 0, P0, 5.2, TW - 0.75, 0, 0.02); rect(brick, P1, W, 5.2, TE - 0.75, 0, 0.02);
    // ---- ground storey: water table, rusticated courses with staggered joints, openings cut out
    const AR = [10.65, 19.85], HW = 2.05, SP = 3.2, RI = 1.55, RW = 0.6;
    const half = (y) => (y <= SP ? HW + RW : (HW + RW) * Math.sqrt(Math.max(0, 1 - ((y - SP) / (RI + RW)) ** 2)));
    const openings = [[0.4, 2.6, 3.6], [3.05, 4.35, 3.5], [14.3, 16.2, 3.0], [26.15, 27.45, 3.5], [27.9, 30.0, 3.6]];
    F.b(J, 0, W, 0.7, 4.75, 0, 0.04);
    for (let k = 0; k < 7; k++) { const y0 = 0.7 + 0.55 * k + 0.05, y1 = Math.min(0.7 + 0.55 * (k + 1), 4.6);
      const gaps = [...openings, ...AR.map((uc) => [uc - half(y1) + 0.05, uc + half(y1) - 0.05, half(y1) > 0.05 ? 9 : 0])];
      let segs = [[0, W]]; for (const [a, z, top] of gaps) { if (y0 >= top) continue; segs = segs.flatMap(([s, e]) => (z <= s || a >= e) ? [[s, e]] : [[s, Math.min(e, a)], [Math.max(s, z), e]]).filter(([s, e]) => e - s > 0.04); }
      for (const [s, e] of segs) { let u = s; for (let j = (k % 2 ? 0.8 : 1.6); j < W; j += 1.6) if (j > u + 0.2 && j < e - 0.2) { F.b(ST, u, j - 0.025, y0, y1, 0.04, 0.11); u = j + 0.025; } F.b(ST, u, e, y0, y1, 0.04, 0.11); } }
    for (const [s, e] of [[0, 0.4], [2.6, AR[0] - HW], [AR[0] + HW, 14.3], [16.2, AR[1] - HW], [AR[1] + HW, 27.9], [30.0, W]]) F.b('@th_granite', s, e, 0, 0.7, 0.04, 0.14);
    // ---- the two arched door groups: four glazed leaves in gilt frames, black tiled tympanum, a ring of voussoirs and a bracket keystone
    for (const uc of AR) {
      poly(BK, [[uc - HW, 0], [uc + HW, 0], ...curve(uc, HW, SP, RI).reverse()], 0.0, 0.05);
      for (let k = 0; k < 4; k++) { const a = uc - HW + k * HW / 2 + 0.07, z = a + HW / 2 - 0.14;
        F.b(q() < 0.6 ? '@th_winlit' : '@th_win', a + 0.09, z - 0.09, 0.35, 2.75, 0.05, 0.07);
        for (const u of [a, z - 0.09]) F.b(GL, u, u + 0.09, 0.1, 2.85, 0.05, 0.1); for (const y of [0.1, 1.15, 2.76]) F.b(GL, a, z, y, y + 0.09, 0.05, 0.1);
        F.b(GL, (a + z) / 2 - 0.02, (a + z) / 2 + 0.02, 1.2, 2.76, 0.07, 0.09); }
      F.b(BZ, uc - HW, uc + HW, 2.95, 3.2, 0.05, 0.13);
      const inner = curve(uc, HW, SP, RI, 44), outer = curve(uc, HW + RW, SP, RI + RW, 44);
      for (let i = 0; i < 44; i += 4) poly(ST, [...inner.slice(i, i + 5), ...outer.slice(i, i + 5).reverse()].map(([u, y], j) => [j === 4 || j === 5 ? u - 0.04 : u, y]).reverse(), 0.04, 0.14);
      for (const s of [-1, 1]) for (let y = 0.7; y < 3.2; y += 0.625) F.b(ST, uc + s * HW, uc + s * (HW + RW), y, y + 0.57, 0.04, 0.14);
      poly(T, [[uc - 0.2, 4.45], [uc + 0.2, 4.45], [uc + 0.38, 5.2], [uc - 0.38, 5.2]], 0.04, 0.15);
    }
    // ---- the middle door, its surround and keystone
    F.b(DK, 14.3, 16.2, 0, 3.0, 0.0, 0.05); for (const u of [14.42, 15.3]) { F.b('@th_winlit', u + 0.07, u + 0.71, 0.4, 2.4, 0.05, 0.07); for (const e of [0, 0.72]) F.b(GL, u + e, u + e + 0.06, 0.1, 2.5, 0.05, 0.1); for (const y of [0.1, 2.44]) F.b(GL, u, u + 0.78, y, y + 0.06, 0.05, 0.1); }
    F.b(T, 14.1, 16.4, 3.0, 3.25, 0.04, 0.14); for (const u of [14.1, 16.2]) F.b(T, u, u + 0.2, 0.7, 3.0, 0.04, 0.14);
    poly(T, [[c - 0.25, 3.25], [c + 0.25, 3.25], [c + 0.55, 4.2], [c - 0.55, 4.2]], 0.04, 0.15);
    // ---- sign niches: blank boards, a wreath and a curved pediment over the outer pair; small blank boards beside the arches
    for (const [a, z] of [[3.1, 4.3], [26.2, 27.4]]) { const um = (a + z) / 2;
      F.b(BZ, a - 0.05, z + 0.05, 1.45, 3.45, 0.0, 0.08); F.b(BK, a + 0.08, z - 0.08, 1.58, 3.32, 0.08, 0.1);
      disc(F, um, 4.0, 0.52, 0.07, BZ); disc(F, um, 4.0, 0.34, 0.085, ST);
      const o = curve(um, 0.95, 4.45, 0.4, 10), i = curve(um, 0.75, 4.45, 0.22, 10); poly(T, [...o, ...i.reverse()].reverse(), 0.04, 0.14); }
    for (const [a, z] of [[6.4, 7.8], [22.7, 24.1]]) { F.b(BZ, a, z, 1.5, 2.7, 0.11, 0.13); F.b(BK, a + 0.1, z - 0.1, 1.6, 2.6, 0.13, 0.145); }
    // ---- side opening (west) and stage door (east), recessed and dark
    for (const [a, z] of [[0.4, 2.6], [27.9, 30.0]]) { F.b(BK, a, z, 0, 3.6, 0.0, 0.05); F.b(IR, (a + z) / 2 - 0.03, (a + z) / 2 + 0.03, 0, 3.0, 0.05, 0.08); F.b(IR, a, z, 3.0, 3.08, 0.05, 0.08); F.b(T, a - 0.12, z + 0.12, 3.6, 3.82, 0.04, 0.14); }
    // ---- leaf-and-wave frieze over the ground storey, broken at the arch keystones
    for (const [s, e] of [[0, AR[0] - 1.5], [AR[0] + 1.5, AR[1] - 1.5], [AR[1] + 1.5, W]]) { F.b(T, s, e, 4.75, 5.2, 0, 0.1); F.b(T, s, e, 5.12, 5.24, 0, 0.2); for (let u = s + 0.2; u < e - 0.25; u += 0.5) F.b(J, u, u + 0.2, 4.83, 5.05, 0.1, 0.12); }
    for (const uc of AR) F.b(T, uc - 1.5, uc + 1.5, 5.12, 5.24, 0, 0.14);
    // ---- marquee: blank dark fascia, thin gold edges, lamp soffit, on gilt scroll brackets over dark bronze backs (paired at each end)
    const M0 = 3.9, M1 = 26.6;
    F.b(DK, M0, M1, 5.5, 8.1, 0.02, 2.7);
    for (const y of [5.5, 5.92, 7.7, 8.02]) { F.b(GL, M0, M1, y, y + 0.08, 2.7, 2.73); for (const u of [M0 - 0.03, M1]) F.b(GL, u, u + 0.03, y, y + 0.08, 0.05, 2.73); }
    F.b('@bulbs', M0 + 0.2, M1 - 0.2, 5.46, 5.5, 0.2, 2.5);
    // scroll cheek: an S-curved profile in (depth, height) extruded across u0..u1
    const cheek = (u0, u1) => { const s = new THREE.Shape(); s.moveTo(0.1, 4.5); s.lineTo(0.15, 4.5); s.bezierCurveTo(0.3, 5.15, 1.0, 4.75, 1.9, 5.3); s.lineTo(2.05, 5.46); s.lineTo(0.1, 5.46);
      const g = new THREE.ExtrudeGeometry(s, { depth: u1 - u0, bevelEnabled: false, curveSegments: 10 });
      g.rotateY(-Math.PI / 2).translate(l.minX + u1, 0, l.maxZ); g.setIndex([...Array(g.attributes.position.count).keys()]); g.clearGroups(); put('@th_eb_gilt', g); };   // matte gilt: the metallic bronze read black from below
    const volute = (u, w, d, y, r) => put('@th_eb_gilt', new THREE.CylinderGeometry(r, r, w, 16).rotateZ(Math.PI / 2).translate(l.minX + u, y, l.maxZ + d));
    // below 4.5 m each bracket stays within 0.15 m: a flat dark bronze back with an S-curved outline, and on it gilt openwork (rim, spine, two scroll rings with their eyes, a drop)
    const side = (t) => { const a = 1 - t; return [a * a * a * 0.46 + 3 * a * a * t * 0.5 + 3 * a * t * t * 0.1 + t * t * t * 0.14, a * a * a * 4.5 + 3 * a * a * t * 3.4 + 3 * a * t * t * 3.6 + t * t * t * 2.45]; };
    const ring = (u, y, R, r) => { const s = new THREE.Shape(); s.absarc(0, 0, R, 0, Math.PI * 2); s.holes.push(new THREE.Path().absarc(0, 0, r, 0, Math.PI * 2, true));   // one piece: no seams
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false, curveSegments: 20 }); g.translate(l.minX + u, y, l.maxZ + 0.1); g.setIndex([...Array(g.attributes.position.count).keys()]); g.clearGroups(); put('@th_eb_gilt', g); };
    for (const [u, w] of [[5.02, 0.6], [5.98, 0.6], [13.4, 0.6], [17.1, 0.6], [24.52, 0.6], [25.48, 0.6]]) {
      const rim = Array.from({ length: 15 }, (_, i) => side(i / 14));
      poly(BZ, [...rim.map(([x, y]) => [u - x, y]), ...rim.map(([x, y]) => [u + x, y]).reverse()], 0.1, 0.12);
      for (const m of [-1, 1]) poly('@th_eb_gilt', [...rim.map(([x, y]) => [u + m * x, y]), ...rim.map(([x, y]) => [u + m * (x - 0.07), y]).reverse()], 0.12, 0.146);
      F.b('@th_eb_gilt', u - 0.06, u + 0.06, 2.45, 4.5, 0.1, 0.148); F.b('@th_eb_gilt', u - 0.42, u + 0.42, 4.36, 4.5, 0.1, 0.148);
      ring(u, 4.0, 0.42, 0.28); ring(u, 3.15, 0.3, 0.19);
      for (const [y, r] of [[4.0, 0.11], [3.15, 0.08], [2.4, 0.14]]) disc(F, u, y, r, 0.085, '@th_eb_gilt');
      cheek(u - w / 2, u + w / 2); volute(u, w + 0.06, 1.82, 5.24, 0.2); volute(u, w + 0.06, 0.35, 4.8, 0.28); }
    // ---- the terracotta screen: 11 by 6 cells under a segmental head, ringed by a cord moulding
    const S0 = 7.3, S1 = 23.15, SY = 7.8, SS = 13.8, SA = 15.0, sc = (S0 + S1) / 2;
    const seg = (hw, spring, apex, n = 28) => Array.from({ length: n + 1 }, (_, i) => { const t = -1 + 2 * i / n; return [sc + hw * t, spring + (apex - spring) * (1 - t * t)]; });
    poly(grid, [[S0, SY], [S1, SY], ...seg((S1 - S0) / 2, SS, SA).reverse()], 0.02, 0.05, (S1 - S0) / 11, 1.2, S0, 8.1);
    { const hi = (S1 - S0) / 2, i = seg(hi, SS, SA), o = seg(hi + 0.7, SS + 0.35, SA + 0.9);
      for (let k = 0; k < 28; k++) { poly(T, [i[k], i[k + 1], o[k + 1], o[k]], 0.02, 0.2); }
      const m0 = seg(hi + 0.27, SS + 0.14, SA + 0.34), m1 = seg(hi + 0.43, SS + 0.22, SA + 0.56); for (let k = 0; k < 28; k++) poly(J, [m0[k], m0[k + 1], m1[k + 1], m1[k]], 0.2, 0.215);
      for (const [a, z] of [[S0 - 0.7, S0], [S1, S1 + 0.7]]) { F.b(T, a, z, SY, SS + 0.35, 0.02, 0.2); F.b(J, a + 0.27, z - 0.27, SY, SS + 0.2, 0.2, 0.215); for (let y = SY + 0.3; y < SS; y += 0.45) F.b(T, a + 0.2, z - 0.2, y, y + 0.14, 0.2, 0.235); } }
    // ---- wings: a small sash, a key-band cornice, brick piers stopping under it
    for (const u of [1.1, 29.3]) { F.b(T, u - 0.55, u + 0.55, 6.05, 7.45, 0.02, 0.1); F.b('@th_win', u - 0.4, u + 0.4, 6.2, 7.3, 0.1, 0.12); F.b(T, u - 0.4, u + 0.4, 6.72, 6.8, 0.12, 0.14); F.b(T, u - 0.65, u + 0.65, 5.9, 6.05, 0.02, 0.22); }
    for (const [a, z] of [[P0, S0 - 0.7], [S1 + 0.7, P1]]) { rect(key, a, z, 16.6, 17.1, 0, 0.16, 0.6, 0.5, a, 16.6); F.b(T, a, z, 16.45, 16.6, 0, 0.24); }
    for (const [a, z, top] of [[0, P0, TW], [P1, W, TE]]) { rect(key, a, z, top - 0.75, top - 0.25, 0, 0.16, 0.6, 0.5, a, top - 0.75); F.b(T, a, z, top - 0.9, top - 0.75, 0, 0.24); F.b(T, a, z, top - 0.25, top, -0.4, 0.4); }
    for (const [a, z] of [[5.0, 6.0], [24.5, 25.5]]) { rect(brick, a, z, 5.2, 16.45, 0, 0.18); F.b(T, a, z, 16.45, 16.65, 0.18, 0.3); }
    // ---- parapet: flat ends at 17.6 m easing into a broad arch (crown about 18.9 m), with a moulded cornice, fillet and dentils following it; closed at the back
    { const raw = (u) => 17.6 + 1.3 * Math.max(0, 1 - ((u - sc) / 8.4) ** 2);
      const top = (u) => Array.from({ length: 19 }, (_, i) => raw(u + (i - 9) / 10)).reduce((s, y) => s + y, 0) / 19;   // eases the foot of the arch
      const us = Array.from({ length: 49 }, (_, i) => P0 + (P1 - P0) * i / 48);
      poly(brick, [[P0, 16.6], [P1, 16.6], ...us.map((u) => [u, top(u) - 0.2]).reverse()], -0.45, 0.02, 1.2, 1.2, 0, 0, true);
      for (let k = 0; k < 48; k++) { const a = us[k], z = us[k + 1], band = (k2, lo, hi, d0, d1, back) => poly(k2, [[a, top(a) + lo], [z, top(z) + lo], [z, top(z) + hi], [a, top(a) + hi]], d0, d1, 1.2, 1.2, 0, 0, back);
        band(T, -0.2, 0, -0.55, 0.36, true); band(T, -0.55, -0.45, 0.02, 0.17); }
      for (let u = P0 + 0.2; u < P1 - 0.2; u += 0.4) F.b(T, u - 0.09, u + 0.09, top(u) - 0.34, top(u) - 0.2, 0.02, 0.22); }
    // ---- fire escape on the west side
    for (const y of [10.0, 11.9, 13.8]) { F.b(IR, 2.6, 5.0, y, y + 0.08, 0.02, 1.0); F.b(IR, 2.6, 5.0, y + 0.95, y + 1.0, 0.95, 1.0); for (const u of [2.6, 4.95]) F.b(IR, u, u + 0.05, y + 0.95, y + 1.0, 0.02, 1.0); for (let u = 2.6; u <= 4.96; u += 0.29) F.b(IR, u, u + 0.035, y, y + 0.95, 0.96, 0.995); }
    for (const [y0, y1, dir] of [[8.3, 10.0, 1], [10.0, 11.9, -1], [11.9, 13.8, 1]]) for (let k = 0; k < 10; k++) { const t = (k + 0.5) / 10, u = dir > 0 ? 2.8 + 1.8 * t : 4.6 - 1.8 * t, y = y0 + (y1 - y0) * t; F.b(IR, u - 0.14, u + 0.14, y, y + 0.06, 0.35, 0.85); for (const d of [0.35, 0.82]) F.b(IR, u - 0.11, u + 0.11, y - 0.14, y + 0.14, d, d + 0.03); }
    // ---- blank blade board on two arms, and a framed blank panel on the east side
    F.b(BK, 1.62, 1.98, 10.2, 19.9, 0.45, 1.8); for (const d of [0.42, 1.8]) F.b(GL, 1.6, 2.0, 10.2, 19.9, d, d + 0.05); for (const y of [10.14, 19.84]) F.b(GL, 1.6, 2.0, y, y + 0.1, 0.42, 1.85);
    for (const y of [11.6, 13.6]) F.b(IR, 1.75, 1.85, y, y + 0.12, 0.02, 0.45);
    // the part of the board above the lower west wing: a mast standing on the wing cornice, stand-off arms to the board and a braced tie across to the raised centre block
    F.b(IR, 1.73, 1.87, TW, 19.5, 0.02, 0.16);
    for (const y of [15.6, 17.1, 19.3]) F.b(IR, 1.75, 1.85, y, y + 0.12, 0.16, 0.45);
    F.b(IR, 1.87, P0, 17.1, 17.22, 0.02, 0.1);
    poly(IR, [[1.87, TW + 0.1], [2.01, TW + 0.1], [P0, 17.1], [P0 - 0.14, 17.1]], 0.02, 0.09, 1.2, 1.2, 0, 0, true);
    poly(IR, [[1.87, 19.14], [1.87, 19.3], [P0, 17.38], [P0, 17.22]], 0.02, 0.09, 1.2, 1.2, 0, 0, true);
    F.b(IR, 25.0, 27.4, 9.0, 14.8, 0.5, 0.56); F.b(BK, 25.14, 27.26, 9.14, 14.66, 0.56, 0.66); for (const u of [25.3, 27.0]) for (const y of [9.5, 14.2]) F.b(IR, u, u + 0.1, y, y + 0.1, 0.02, 0.5);
    // modest warm wash on the upper front after dark (off by day; the landmarks handler scales the intensity)
    { const wash = [['eb_brick', 0.25], ['eb_grid', 0.65], ['eb_trim', 0.25]].map(([n, i]) => { const m = custom.get('@th_' + n); m.emissiveMap = m.map; m.emissiveIntensity = i; m.emissive.setHex(0xffb470); return m; });
      const gilt = custom.get('@th_eb_gilt'); gilt.emissive.setHex(0x2a1c08);
      G.tod?.on((p) => { const night = 1 - Math.min(1, (p.sky?.gain ?? 0.3) / 1.9); for (const m of wash) m.emissive.setHex(0xffb470).multiplyScalar(night); gilt.emissive.setHex(0x2a1c08).multiplyScalar(night); }, 'drama wash'); }
    solid(l, l.height); light({ type: 'point', pos: F.P(c, 4.6, 2.2), color: 0xffd8a0, intensity: 100, distance: 10 });
  }

  // ---- Round 31 (L225): 1926-27 limestone-and-brick office block with a theatre wing (lot 'paramount', 63 m on W 44th St, under the backdrop tower): a ground storey of shop glazing between
  // limestone piers, three-storey iron-mullioned openings between rusticated piers, a sash floor with oval cartouches, three brick storeys, a ninth storey with alternating windows and oval
  // openings, acroteria, and the taller westernmost bay. No clock, globe, names or text. Below 4.5 m relief stays within 0.15 m; behind the screens within 0.3 m. Heights are estimates.
  for (const l of lots.filter((o) => o.custom === 'paramount')) {
    const W = l.maxX - l.minX, D = l.maxZ - l.minZ, H = l.height;
    std('pm_stone', 0x9f9783, 0.9); std('pm_trim', 0xada284, 0.9); std('pm_joint', 0x6a685f, 0.95); std('pm_iron', 0x3a3733, 0.6, { metalness: 0.4 }); std('pm_relief', 0x55504a, 0.65, { metalness: 0.35 }); std('pm_fascia', 0x1b1a19, 0.7); // dark bronze shop glazing: a warm vertical fall-off with two soft slanted reflections, one image per pane (a blue-grey tint read violet under the screens at night)
    { const cv2 = document.createElement('canvas'); cv2.width = cv2.height = 128; const g = cv2.getContext('2d'), fall = g.createLinearGradient(0, 0, 0, 128);
      fall.addColorStop(0, 'rgb(100,74,44)'); fall.addColorStop(0.45, 'rgb(68,48,26)'); fall.addColorStop(1, 'rgb(40,29,17)'); g.fillStyle = fall; g.fillRect(0, 0, 128, 128);
      for (const [x, w, k] of [[18, 22, 0.2], [52, 9, 0.13]]) { g.fillStyle = `rgba(196,166,116,${k})`; g.beginPath(); g.moveTo(x + 48, 0); g.lineTo(x + 48 + w, 0); g.lineTo(x + w, 128); g.lineTo(x, 128); g.fill(); }
      const t = new THREE.CanvasTexture(cv2); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      custom.set('@th_pm_glass', new THREE.MeshStandardMaterial({ map: t, color: 0xffffff, roughness: 0.85, metalness: 0 })); }
    { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = 'rgb(134,113,86)'; g.fillRect(0, 0, 128, 128);
      for (let r = 0; r < 16; r++) for (let k = -1; k < 5; k++) { const x = k * 25.6 + (r % 2 ? 12.8 : 0), sh = (((r * 7 + (k + 5) % 5 * 13) % 5) - 2) * 4; g.fillStyle = `rgb(${127 + sh},${92 + sh},${61 + sh})`; g.fillRect(x + 0.7, r * 8 + 0.7, 24.2, 6.6); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
      custom.set('@th_pm_brick', new THREE.MeshStandardMaterial({ map: t, color: 0xffffff, roughness: 0.92, metalness: 0 })); }
    // fascia: dark by day; after dark the pier stone, because near black took the colour of the screens' glow veil
    { const fm = custom.get('@th_pm_fascia'); G.tod?.on((p) => fm.color.setHex((p.sky?.gain ?? 0.3) < 0.5 ? 0x9f9783 : 0x1b1a19), 'paramount fascia'); }
    const ST = '@th_pm_stone', TR = '@th_pm_trim', J = '@th_pm_joint', IR = '@th_pm_iron', RL = '@th_pm_relief', FA = '@th_pm_fascia', BR = '@th_pm_brick', GL = '@th_win', BZ = '@th_bronze';
    // a brick box with its texture mapped in world metres (1.2 m tile), so every face and every size shows the same courses
    const brick = (x0, x1, y0, y1, z0, z1) => {
      const g = new THREE.BoxGeometry(Math.abs(x1 - x0), y1 - y0, Math.abs(z1 - z0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, (Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) / 1.2, (Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i)) / 1.2);
      put(BR, g);
    };
    const bb = (F, u0, u1, y0, y1, d0, d1) => { const a = F.P(u0, y0, d0), z = F.P(u1, y1, d1); brick(Math.min(a[0], z[0]), Math.max(a[0], z[0]), y0, y1, Math.min(a[2], z[2]), Math.max(a[2], z[2])); };
    // a flat polygon of [u, y] points (counter-clockwise as seen from the street) at depth d
    const flat = (key, F, pts, d) => { const o = F.P(0, 0, 0), e = F.P(0, 0, 1), g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap(([u, y]) => F.P(u, y, d)), 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(pts.flatMap(() => [e[0] - o[0], 0, e[2] - o[2]]), 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pts.length * 2).fill(0), 2));
      g.setIndex(pts.slice(2).flatMap((_, i) => [0, i + 1, i + 2])); put(key, g); };
    // lot-only triangle saving on a wall frame: relief standing on the wall drops its face against the wall, and thin upper-storey relief becomes its front face alone
    const lean = (F) => { const G0 = { P: F.P, b: (k, u0, u1, y0, y1, d0, d1) => {
      if (d0 < 0 || k[0] !== '@') return F.b(k, u0, u1, y0, y1, d0, d1);
      if (y0 >= 5.6 && d1 - d0 <= 0.0601) return flat(k, G0, [[u0, y0], [u1, y0], [u1, y1], [u0, y1]], d1);
      const a = F.P(u0, y0, d0), z = F.P(u1, y1, d1), o = F.P(0, 0, 0), e = F.P(0, 0, 1), nx = e[0] - o[0], nz = e[2] - o[2];
      const g = new THREE.BoxGeometry(Math.abs(z[0] - a[0]), y1 - y0, Math.abs(z[2] - a[2])).translate((a[0] + z[0]) / 2, (y0 + y1) / 2, (a[2] + z[2]) / 2);
      const back = nx > 0.5 ? 1 : nx < -0.5 ? 0 : nz > 0 ? 5 : 4;   // BoxGeometry face order +x, -x, +y, -y, +z, -z
      g.setIndex(Array.from(g.index.array).filter((_, i) => Math.floor(i / 6) !== back)); g.clearGroups(); put(k, g); } }; return G0; };
    // frames: N is 44th St (u = 0 at the east corner), S is 43rd (u = 0 at the west corner), E is Broadway (u = 0 at the south corner), Wf is the party wall
    const N = lean(mk(l.minZ, -1, l.minX, l.maxX)), So = lean(mk(l.maxZ, +1, l.minX, l.maxX));
    const E = lean({ P: (u, y, d) => [l.maxX + d, y, l.maxZ - u], b: (k, u0, u1, y0, y1, d0, d1) => box(k, l.maxX + d0, l.maxX + d1, y0, y1, l.maxZ - u0, l.maxZ - u1) });
    const Wf = lean({ P: (u, y, d) => [l.minX - d, y, l.minZ + u], b: (k, u0, u1, y0, y1, d0, d1) => box(k, l.minX - d0, l.minX - d1, y0, y1, l.minZ + u0, l.minZ + u1) });
    // ---- body: limestone to the sixth floor, brick above, a flat roof under the tower
    box(ST, l.minX, l.maxX, 0, 22.6, l.minZ, l.maxZ); brick(l.minX, l.maxX, 22.6, 36.9, l.minZ, l.maxZ); box('@th_mansard', l.minX, l.maxX, 36.9, H, l.minZ, l.maxZ);
    // the '@' materials cast no sun shadow: a box hidden inside the walls keeps the shadow the kit building threw on 44th St
    box('metal_dark', l.minX + 0.5, l.maxX - 0.5, 0.1, 36.8, l.minZ + 0.5, l.maxZ - 0.5); N.b('metal_dark', 55.5, W - 0.5, 36.8, 51.5, -9.5, -0.5);
    const oval = (F, u, y, r, d, key) => flat(key, F, Array.from({ length: 12 }, (_, i) => { const a = i / 12 * 2 * Math.PI; return [u + 0.97 * r * Math.cos(a), y + 1.45 * r * Math.sin(a)]; }), d + 0.06);
    // one street face: L long in n bays; (s0, s1) is the u range that carries screens; fine = carved detail
    const face = (F, L, n, s0, s1, fine, doors) => {
      const bw = L / n, PW = 0.8;   // half a pier
      const ext = (d) => (F === E && d > 0 ? d : 0);   // the Broadway face runs its bands past both ends, closing the two street corners
      // a moulded band, kept shallow where a screen hangs in front of it
      const band = (key, y0, y1, d) => { for (const [a, z, dd] of [[0, s0, d], [s0, s1, Math.min(d, 0.28)], [s1, L, d]]) if (z - a > 0.01) F.b(key, a === 0 ? -ext(dd) : a, z === L ? L + ext(dd) : z, y0, y1, 0, dd); };
      { let from = 0; for (const k of [...doors].sort((a, b) => a - b)) { const um = (k + 0.5) * bw; F.b('stone_granite', from, um - 1.15, 0, 0.7, 0, 0.14); from = um + 1.15; } F.b('stone_granite', from, L, 0, 0.7, 0, 0.14); }   // the plinth stops at the doors
      for (let k = 0; k < n; k++) {
        const u0 = k * bw + PW, u1 = (k + 1) * bw - PW, um = (u0 + u1) / 2, door = doors.includes(k);
        // ground storey: bronze-framed glazing or a door, a blank dark fascia over it
        F.b(q() < 0.3 ? '@th_winlit' : '@th_pm_glass', u0, u1, 0.7, 3.9, 0.0, 0.03);
        for (const u of [u0, u0 + (u1 - u0) / 3 - 0.04, u1 - (u1 - u0) / 3 - 0.04, u1 - 0.08]) F.b(BZ, u, u + 0.08, 0.7, 3.9, 0.03, 0.09);
        for (const y of [0.7, 3.05, 3.82]) F.b(BZ, u0, u1, y, y + 0.08, 0.03, 0.09);
        if (door) { F.b('@th_dark', um - 1.15, um + 1.15, 0, 3.05, 0.03, 0.1); for (const u of [um - 1.0, um + 0.08]) { F.b('@th_lobby', u + 0.1, u + 0.82, 0.5, 2.7, 0.1, 0.11); for (const e of [0, 0.86]) F.b(BZ, u + e, u + e + 0.06, 0.05, 2.85, 0.1, 0.14); for (const y of [0.05, 2.8]) F.b(BZ, u, u + 0.92, y, y + 0.07, 0.1, 0.14); } }
        F.b(FA, u0 + 0.1, u1 - 0.1, 4.05, 4.45, 0.0, 0.1);
        // floors 2-4: one tall opening, narrow-wide-narrow lights in three tiers, iron mullions and two carved spandrel bands
        const nw = (u1 - u0) * 0.2, lights = [[u0, u0 + nw], [u0 + nw, u1 - nw], [u1 - nw, u1]];
        for (const [a, z] of lights) for (const [y0, y1] of [[5.9, 8.8], [10.1, 12.9], [14.2, 16.9]]) { F.b(q() < 0.12 ? '@th_winlit' : GL, a, z, y0, y1, 0.0, 0.04); F.b(IR, a, z, y1 - 0.85, y1 - 0.79, 0.04, 0.08); }
        for (const u of [u0, u0 + nw - 0.09, u1 - nw - 0.09, u1 - 0.18]) F.b(IR, u, u + 0.18, 5.6, 17.2, 0.04, 0.16);
        for (const y of [5.6, 16.9]) F.b(IR, u0, u1, y, y + 0.3, 0.04, 0.14);
        for (const y of [8.8, 12.9]) {
          F.b(IR, u0, u1, y, y + 1.3, 0.02, 0.1);
          for (const [a, z] of lights) { F.b(RL, a + 0.2, z - 0.2, y + 0.2, y + 1.1, 0.1, 0.12); if (!fine) continue;
            const c = (a + z) / 2, hw = (z - a) / 2 - 0.28;
            F.b(IR, c - 0.16, c + 0.16, y + 0.62, y + 1.0, 0.12, 0.18);                              // mask
            for (let i = -3; i <= 3; i++) if (i) { const x = c + hw * i / 3.4, yy = y + 0.34 + 0.4 * (i / 3) ** 2; F.b(IR, x - hw / 8, x + hw / 8, yy, yy + 0.16, 0.12, 0.17); } }   // swag
        }
        // floor 5: two one-over-one sashes with a narrow plain pilaster between
        for (const c of [um - 1.3, um + 1.3]) { F.b(TR, c - 0.93, c + 0.93, 18.35, 21.3, 0, 0.06); F.b(q() < 0.18 ? '@th_winlit' : GL, c - 0.75, c + 0.75, 18.5, 21.1, 0.06, 0.08); F.b(TR, c - 0.75, c + 0.75, 19.75, 19.85, 0.08, 0.12); F.b(TR, c - 0.95, c + 0.95, 18.2, 18.45, 0, 0.2); }
        F.b(TR, um - 0.28, um + 0.28, 18.2, 21.4, 0, 0.18);
        // floors 6-8: paired double-hung windows in brick
        for (const y0 of [23.4, 26.85, 30.3]) for (const c of [um - 1.15, um + 1.15]) {
          F.b(q() < 0.28 ? '@th_winlit' : GL, c - 0.68, c + 0.68, y0, y0 + 2.25, 0, 0.04); F.b(TR, c - 0.68, c + 0.68, y0 + 1.08, y0 + 1.16, 0.04, 0.08);
          F.b(TR, c - 0.82, c + 0.82, y0 - 0.18, y0, 0, 0.18); F.b(TR, c - 0.76, c + 0.76, y0 + 2.25, y0 + 2.45, 0, 0.1); }
        // floor 9: bays of windows alternate with bays of oval openings under festoons
        for (const c of [um - 1.15, um + 1.15]) {
          if (k % 2 === 0) { F.b(q() < 0.28 ? '@th_winlit' : GL, c - 0.68, c + 0.68, 33.6, 35.7, 0, 0.04); F.b(TR, c - 0.68, c + 0.68, 34.62, 34.7, 0.04, 0.08); F.b(TR, c - 0.82, c + 0.82, 33.4, 33.6, 0, 0.18); F.b(TR, c - 0.76, c + 0.76, 35.7, 35.9, 0, 0.14); continue; }
          oval(F, c, 34.45, 0.72, 0.02, TR); oval(F, c, 34.45, 0.52, 0.085, GL);
          for (let i = -3; i <= 3; i++) { const x = c + i * 0.26, yy = 35.35 + 0.3 * (i / 3) ** 2; F.b(TR, x - 0.15, x + 0.15, yy, yy + 0.2, 0, 0.2); }
          for (const s of [-1, 1]) F.b(TR, c + s * 0.78 - 0.09, c + s * 0.78 + 0.09, 34.9, 35.75, 0, 0.16);
        }
      }
      // piers: limestone below (rusticated on floors 2-4), brick above, with cartouches on floor 5
      for (let k = 0; k <= n; k++) {
        const uc = k * bw, a = Math.max(0, uc - PW), z = Math.min(L, uc + PW);
        F.b(ST, a, z, 0.7, 5.6, 0, 0.14); F.b(ST, a, z, 5.6, 17.2, 0, 0.26);
        for (let y = 1.25; y < 4.5; y += 0.55) F.b(J, a, z, y, y + 0.05, 0.14, 0.148);
        for (let y = 6.15; y < 17.0; y += 0.58) F.b(J, a, z, y, y + 0.07, 0.26, 0.275);
        F.b(TR, a, z, 18.2, 21.4, 0, 0.1);
        if (k > 0 && k < n) {
          F.b(J, uc - 0.66, uc + 0.66, 18.55, 21.05, 0.1, 0.115); F.b(TR, uc - 0.56, uc + 0.56, 18.65, 20.95, 0.115, 0.14);
          oval(F, uc, 19.8, 0.46, 0.14, J); oval(F, uc, 19.8, 0.33, 0.2, ST);
          if (fine) { for (const [du, y] of [[0, 20.62], [-0.3, 20.52], [0.3, 20.52], [-0.45, 20.25], [0.45, 20.25], [-0.45, 19.2], [0.45, 19.2]]) F.b(ST, uc + du - 0.11, uc + du + 0.11, y, y + 0.2, 0.14, 0.22); F.b(ST, uc - 0.5, uc + 0.5, 18.75, 18.92, 0.14, 0.24); }
        }
        const b0 = Math.max(0, uc - 0.6), b1 = Math.min(L, uc + 0.6); bb(F, b0, b1, 22.6, 36.3, 0, 0.24);
      }
      // bands: over the ground storey, over floor 4, the heavier moulded one over floor 5, the stone coping and the acroteria
      band(TR, 4.6, 5.3, 0.15); band(TR, 5.3, 5.6, 0.4);
      band(ST, 17.2, 17.85, 0.34); band(TR, 17.85, 18.2, 0.5);
      band(ST, 21.4, 21.9, 0.3); band(J, 21.9, 22.05, 0.4); band(TR, 22.05, 22.35, 0.65); band(TR, 22.35, 22.6, 0.75);
      band(TR, 32.95, 33.15, 0.3);
      F.b(ST, -ext(0.32), L + ext(0.32), 36.3, 36.95, 0, 0.32); F.b(TR, F === So ? -0.03 : -ext(0.5), L + (F === N ? 0.03 : ext(0.5)), 36.95, H + 0.05, -0.4, 0.5);
      F.b(ST, 0, F === N ? 55 : L, H, H + 0.3, -0.35, 0);
      for (let k = 0; k <= n; k++) { const c = Math.min(L - 0.5, Math.max(0.5, k * bw)); if ((F === N && c > 54.5) || (F === E && (k === 0 || k === n))) continue; F.b(TR, c - 0.45, c + 0.45, H + 0.05, H + 0.4, -0.3, 0.2); F.b(TR, c - 0.28, c + 0.28, H + 0.4, H + 0.75, -0.2, 0.12); F.b(TR, c - 0.13, c + 0.13, H + 0.75, H + 1.05, -0.12, 0.05); }
    };
    face(N, W, 10, 0, 18, true, [1, 4, 7]);
    face(E, D, 10, 0, D, false, [4, 5]);
    face(So, W, 10, 45, W, false, [2, 7]);
    // the two Broadway corners: fill the square that neither face's piers reach
    for (const [zc, s] of [[l.minZ, -1], [l.maxZ, 1]]) {
      const zs = (d) => [Math.min(zc, zc + s * d), Math.max(zc, zc + s * d)];
      const fill = (key, y0, y1, d) => box(key, l.maxX, l.maxX + d, y0, y1, ...zs(d));
      fill('stone_granite', 0, 0.7, 0.14); fill(ST, 0.7, 5.6, 0.14); fill(ST, 5.6, 17.2, 0.26); fill(TR, 18.2, 21.4, 0.1);
      for (let y = 1.25; y < 4.5; y += 0.55) fill(J, y, y + 0.05, 0.148);
      for (let y = 6.15; y < 17.0; y += 0.58) fill(J, y, y + 0.07, 0.275);
      brick(l.maxX, l.maxX + 0.24, 22.6, 36.3, ...zs(0.24));
    }
    // ---- the westernmost bay of the 44th St wing runs on above the parapet (outside the tower's footprint)
    { const a = 55, z = W, top = 52;
      bb(N, a, z, H, top, -10, 0);
      for (const [y, d] of [[47, 0.35], [top - 0.3, 0.4]]) N.b(TR, a - 0.2, z + 0.03, y, y + 0.35, -10.2, d);   // 3 cm past the west wall so the end is not coplanar with the brick
      for (const y0 of [38.4, 41.3, 44.2, 48.2]) {
        for (const u of [a + 2.6, a + 5.4]) { N.b(q() < 0.28 ? '@th_winlit' : GL, u - 0.6, u + 0.6, y0, y0 + 1.9, 0, 0.04); N.b(TR, u - 0.75, u + 0.75, y0 - 0.18, y0, 0, 0.16); }
        for (const zc of [l.minZ + 3, l.minZ + 7]) Wf.b(q() < 0.28 ? '@th_winlit' : GL, zc - l.minZ - 0.6, zc - l.minZ + 0.6, y0, y0 + 1.9, 0, 0.04);
      }
      N.b(TR, a + 1.2, z - 1.2, top + 0.05, top + 0.6, -0.6, 0.1); }
    // ---- west party wall above the neighbour: a few small sashes
    for (const y0 of [24.2, 27.6, 31.0, 34.2]) for (const u of [6, 12.5, 19, 25.5]) { Wf.b(q() < 0.2 ? '@th_winlit' : GL, u - 0.5, u + 0.5, y0, y0 + 1.6, 0, 0.04); Wf.b(TR, u - 0.62, u + 0.62, y0 - 0.14, y0, 0, 0.14); }
    solid(l, l.height);
    for (const [F, u] of [[N, 12], [N, 31.5], [N, 50], [E, D / 2], [So, W / 2]]) light({ type: 'point', pos: F.P(u, 3.6, 1.6), color: 0xffdca8, intensity: 120, distance: 11 });
  }

  // ---- Round 32 (L228): 1894 Romanesque Revival school on W 46th St (lot 'lot52', south side, u = 0 at the east end): a rock-faced brownstone ground storey with red doors and a round
  // arched centre entrance, buff brick above with round-arched bays, two set-back three-light links, a taller centre with brownstone turret shafts, a dentil cornice, gabled dormers and a
  // blank-dialled clock gable. No flag, names or text. Below 4.5 m relief stays within 0.15 m. All sizes are estimates from photographs.
  for (const l of lots.filter((o) => o.custom === 'school_1894')) {
    const W = l.maxX - l.minX, dep = l.maxZ - l.minZ, F = mk(l.minZ, -1, l.minX, l.maxX), k = W / 32.2;
    std('sc_trim', 0x6a554a, 0.9); std('sc_stone', 0x5e4a44, 0.92); std('sc_red', 0x5a2228, 0.7); std('sc_cor', 0x2e3436, 0.8); std('sc_roof', 0x454e50, 0.75); std('sc_carve', 0x4e3d36, 0.95); std('sc_vous', 0x7d5e52, 0.93); std('sc_door', 0x7e2428, 0.6); std('sc_dial', 0xb9b09a, 0.8); lit('sc_lit', 0xffd29a, 0.42, 0x1c1a18);
    const canvasMat = (n, size, draw) => { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); draw(g);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
      custom.set('@th_' + n, new THREE.MeshStandardMaterial({ map: t, color: 0xffffff, roughness: 0.92, metalness: 0 })); };
    // pink-buff brick, 1.2 m tile
    canvasMat('sc_brick', 128, (g) => { g.fillStyle = '#a68a7a'; g.fillRect(0, 0, 128, 128);
      for (let r = 0; r < 16; r++) for (let i = 0; i < 6; i++) { const x = i * 25.6 + (r % 2 ? 12.8 : 0) - 12.8, sh = (((r * 7 + (i + 4) % 5 * 13) % 5) - 2) * 6;
        g.fillStyle = `rgb(${174 + sh},${130 + sh},${96 + sh})`; g.fillRect(x + 0.6, r * 8 + 0.6, 24.4, 6.8); } });
    // painted red-brown side brick, 1.2 m tile
    canvasMat('sc_sidebrick', 128, (g) => { g.fillStyle = '#32201c'; g.fillRect(0, 0, 128, 128);
      for (let r = 0; r < 16; r++) for (let i = 0; i < 6; i++) { const x = i * 25.6 + (r % 2 ? 12.8 : 0) - 12.8, sh = (((r * 7 + (i + 4) % 5 * 13) % 5) - 2) * 4;
        g.fillStyle = `rgb(${62 + sh},${24 + sh},${19 + sh})`; g.fillRect(x + 0.6, r * 8 + 0.6, 24.4, 6.8); } });
    // rock-faced brownstone, 1.4 m tile: four 0.35 m courses of uneven blocks, broken faces with a lit top and shaded foot
    canvasMat('sc_rock', 256, (g) => { g.fillStyle = '#4a3830'; g.fillRect(0, 0, 256, 256);
      [[0, 150], [44, 108, 196], [20, 126], [70, 172, 232]].forEach((cuts, r) => { const y = r * 64;
        cuts.forEach((c, i) => { const next = i + 1 < cuts.length ? cuts[i + 1] : cuts[0] + 256, w = next - c - 5, sh = (((r * 5 + i * 3) % 5) - 2) * 7;
          for (const X of [c, c - 256]) { g.save(); g.beginPath(); g.rect(X + 3, y + 3, w, 59); g.clip(); g.fillStyle = `rgb(${108 + sh},${81 + sh},${67 + sh})`; g.fillRect(X + 3, y + 3, w, 59);
            for (let n = 0; n < w / 4; n++) { const a = X + 3 + (n * 47 + r * 31 + i * 17) % w, b = y + 3 + (n * 29 + i * 23 + r * 11) % 56, sz = 10 + (n * 7) % 18; g.fillStyle = (n * 29 + i * 23 + r * 11) % 56 < 24 ? 'rgba(186,154,130,0.28)' : 'rgba(34,22,18,0.28)';
              g.beginPath(); g.moveTo(a - sz, b); g.lineTo(a, b - sz * 0.45); g.lineTo(a + sz * 0.8, b + sz * 0.1); g.lineTo(a - sz * 0.1, b + sz * 0.5); g.fill(); }
            g.fillStyle = 'rgba(206,176,152,0.3)'; g.fillRect(X + 3, y + 3, w, 4); g.fillStyle = 'rgba(24,14,10,0.4)'; g.fillRect(X + 3, y + 54, w, 8); g.restore(); } }); }); });
    const BR = '@th_sc_brick', RK = '@th_sc_rock', TR = '@th_sc_trim', ST = '@th_sc_stone', RD = '@th_sc_red', SIDE = '@th_sc_sidebrick', CO = '@th_sc_cor', RF = '@th_sc_roof', CV = '@th_sc_carve', VO = '@th_sc_vous', GL = '@th_win', LT = '@th_sc_lit', DR = '@th_sc_door', IR = '@th_iron', DK = '@th_dark';
    // a box with its texture mapped in facade metres
    const tbox = (key, T, u0, u1, y0, y1, d0, d1) => { const a = F.P(u0 * k, y0, d0), z = F.P(u1 * k, y1, d1);
      const g = new THREE.BoxGeometry(Math.abs(z[0] - a[0]), y1 - y0, Math.abs(z[2] - a[2])).translate((a[0] + z[0]) / 2, (y0 + y1) / 2, (a[2] + z[2]) / 2), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, (Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) / T, (Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i)) / T);
      put(key, g); };
    const bx = (key, u0, u1, y0, y1, d0, d1) => F.b(key, u0 * k, u1 * k, y0, y1, d0, d1);
    // a convex (or fan-able) polygon of [u, y] points, counter-clockwise as seen from the street, at depth d
    const flat = (key, pts, d, T = 1.2) => { const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap(([u, y]) => F.P(u * k, y, d)), 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(pts.flatMap(() => [0, 0, -1]), 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(pts.flatMap(([u, y]) => [u * k / T, y / T]), 2));
      g.setIndex(pts.slice(2).flatMap((_, i) => [0, i + 1, i + 2])); put(key, g); };
    const rect = (key, u0, u1, y0, y1, d) => flat(key, [[u0, y0], [u1, y0], [u1, y1], [u0, y1]], d);
    const at = (uc, yc, r, a) => [uc + r * Math.cos(a), yc + r * Math.sin(a)];
    const head = (key, uc, w, y0, ys, d, n = 6) => flat(key, [[uc - w / 2, y0], [uc + w / 2, y0], ...Array.from({ length: n + 1 }, (_, i) => at(uc, ys, w / 2, Math.PI * i / n))], d);
    // a half ring r0..r1 about (uc, yc) at depth d; its outer edge returns to depth db
    const ring = (key, uc, yc, r0, r1, d, db, n = 10) => { const C = F.P(uc * k, yc, (d + db) / 2);
      for (let i = 0; i < n; i++) { const a = Math.PI * i / n, b = Math.PI * (i + 1) / n;
        flat(key, [at(uc, yc, r1, a), at(uc, yc, r1, b), at(uc, yc, r0, b), at(uc, yc, r0, a)], d);
        const p = at(uc, yc, r1, a), r = at(uc, yc, r1, b); quad(key, [F.P(p[0] * k, p[1], d), F.P(p[0] * k, p[1], db), F.P(r[0] * k, r[1], db), F.P(r[0] * k, r[1], d)], C); } };
    // an engaged half-shaft standing on depth d
    const shaft = (key, u, r, y0, y1, d, seg = 6) => { const p = F.P(u * k, (y0 + y1) / 2, d); put(key, new THREE.CylinderGeometry(r, r, y1 - y0, seg, 1, true, Math.PI / 2, Math.PI).translate(...p)); };
    const col = (u, y0, y1, d, r = 0.09) => { const out = (e, y) => y < 4.5 ? Math.min(d + r + e, 0.15) : d + r + e;   // below 4.5 m keep within 0.15 m
      shaft(ST, u, r, y0 + 0.14, y1 - 0.2, d); bx(ST, u - r - 0.04, u + r + 0.04, y0, y0 + 0.14, d, out(0.03, y0)); bx(TR, u - r - 0.06, u + r + 0.06, y1 - 0.2, y1, d, out(0.06, y1 - 0.2)); };
    // a double-hung sash in a red frame on the wall face at depth d; arched = round head above y1 - w/2
    const sash = (uc, w, y0, y1, d, arched = false) => { const g = q() < 0.16 ? LT : GL, t = 0.07;
      if (arched) { const ys = y1 - w / 2; head(RD, uc, w, y0, ys, d + 0.02); head(g, uc, w - 2 * t, y0 + t, ys, d + 0.04); rect(RD, uc - w / 2, uc + w / 2, ys - 0.04, ys + 0.04, d + 0.06); }
      else { rect(RD, uc - w / 2, uc + w / 2, y0, y1, d + 0.02); rect(g, uc - w / 2 + t, uc + w / 2 - t, y0 + t, y1 - t, d + 0.04); }
      rect(RD, uc - w / 2, uc + w / 2, (y0 + y1) / 2 - 0.04, (y0 + y1) / 2 + 0.04, d + 0.06); rect(RD, uc - 0.02, uc + 0.02, y0, y1 - 0.02, d + 0.055); };
    const dentils = (u0, u1, y0, d) => { for (let u = u0 + 0.1; u < u1 - 0.2; u += 0.42) bx(CO, u, u + 0.2, y0, y0 + 0.28, d, d + 0.2); };
    const cornice = (u0, u1, y0, d) => { bx(TR, u0, u1, y0, y0 + 0.22, d, d + 0.14); bx(CV, u0, u1, y0 + 0.22, y0 + 0.5, d, d + 0.06); dentils(u0, u1, y0 + 0.46, d); bx(CO, u0, u1, y0 + 0.74, y0 + 0.94, d, d + 0.45); bx(CO, u0, u1, y0 + 0.94, y0 + 1.1, d, d + 0.6); };
    // a carved boss or impost block
    const boss = (u, y, w, h, d) => { bx(CV, u - w / 2, u + w / 2, y - h / 2, y + h / 2, d, d + 0.14); bx(TR, u - w / 2 - 0.04, u + w / 2 + 0.04, y + h / 2, y + h / 2 + 0.08, d, d + 0.2); for (const [du, dy] of [[-0.25, 0.15], [0.25, -0.1], [0, -0.2], [0.05, 0.2]]) bx(TR, u + du * w - 0.06, u + du * w + 0.06, y + dy * h - 0.05, y + dy * h + 0.05, d + 0.14, d + 0.18); };

    // ---- massing: painted red brick core behind the skins; buff front slabs (links set back 0.25)
    tbox(SIDE, 1.2, 0, 32.2, 0, 18.6, -0.5, -dep); tbox(SIDE, 1.2, 11.82, 20.38, 18.6, 21.7, -0.5, -8);
    std('sc_flat', 0x3c3d3c, 0.95); bx('@th_sc_flat', 0.02, 32.18, 18.6, 18.66, -9, -dep + 0.02);
    box('metal_dark', l.minX + 0.6, l.maxX - 0.6, 0.1, 18.4, l.minZ + 0.6, l.maxZ - 0.6);   // the '@' materials cast no sun shadow: this hidden box keeps the kit building's shadow
    for (const [a, z] of [[0, 7.44], [24.76, 32.2]]) tbox(BR, 1.2, a, z, 5.2, 18.6, -0.5, 0);
    for (const [a, z] of [[7.44, 11.82], [20.38, 24.76]]) tbox(BR, 1.2, a, z, 5.2, 18.6, -0.5, -0.25);
    tbox(BR, 1.2, 11.82, 20.38, 5.2, 21.7, -0.5, 0);
    for (const [a, z] of [[0, 7.44], [24.76, 32.2], [11.82, 20.38]]) bx(CO, a, z, 18.6, 18.62, -0.45, -0.02);

    // ---- ground storey: framed window / red door / window groups in the pavilions and links, a round-arched centre door
    const group = (uc, fw, sw, dw, d) => {
      const u0 = uc - fw / 2, u1 = uc + fw / 2, ua = uc - dw / 2, ub = uc + dw / 2;
      const rc = d < -0.1 ? 0.24 : 0.4;   // the links sit 0.25 back, so their doors are shallower (the core starts at -0.5)
      rect(DK, ua, ub, 0, 4.1, d - rc);
      for (const [a, z] of [[ua, ua + 0.01], [ub - 0.01, ub]]) bx(ST, a, z, 0, 4.1, d - rc - 0.02, d);
      bx(ST, ua, ub, 4.08, 4.14, d - rc - 0.02, d);
      for (const [a, z] of [[ua + 0.08, uc - 0.02], [uc + 0.02, ub - 0.08]]) { rect(DR, a, z, 0.05, 3.1, d - rc + 0.02); for (const [y0, y1] of [[0.35, 1.3], [1.55, 2.8]]) { bx(DR, a + 0.08, z - 0.08, y0, y1, d - rc + 0.02, d - rc + 0.05); } }
      rect(DR, ua + 0.08, ub - 0.08, 3.15, 4.02, d - rc + 0.02); rect(q() < 0.5 ? LT : GL, ua + 0.16, ub - 0.16, 3.25, 3.92, d - rc + 0.03);
      for (const [a, z] of [[u0 + 0.18, u0 + 0.18 + sw], [u1 - 0.18 - sw, u1 - 0.18]]) {
        const c = (a + z) / 2; sash(c, sw, 1.5, 3.9, d); for (let x = a + 0.14; x < z - 0.1; x += 0.16) rect(IR, x, x + 0.025, 1.55, 2.6, d + 0.07); rect(IR, a + 0.07, z - 0.07, 2.56, 2.62, d + 0.072);
        bx(TR, a - 0.08, z + 0.08, 1.28, 1.5, d, d + 0.13); }
      for (const u of [ua - 0.14, ub + 0.14]) { col(u, 1.5, 3.95, d, 0.08); bx(ST, u - 0.13, u + 0.13, 0, 1.5, d, d + 0.12); }
      bx(TR, u0, u1, 4.1, 4.42, d, d + 0.13); bx(TR, u0, u0 + 0.14, 0.9, 4.1, d, d + 0.11); bx(TR, u1 - 0.14, u1, 0.9, 4.1, d, d + 0.11);
    };
    for (const [a, z, uc, fw, sw, dw, d] of [[0, 7.44, 3.72, 4.0, 0.95, 1.3, 0.02], [24.76, 32.2, 28.48, 4.0, 0.95, 1.3, 0.02], [7.44, 11.82, 9.63, 3.1, 0.7, 1.0, -0.23], [20.38, 24.76, 22.57, 3.1, 0.7, 1.0, -0.23]]) {
      const ua = uc - dw / 2, ub = uc + dw / 2;
      tbox(RK, 1.4, a, ua, 0, 4.14, d - 0.5, d); tbox(RK, 1.4, ub, z, 0, 4.14, d - 0.5, d); tbox(RK, 1.4, a, z, 4.14, 5.2, d - 0.5, d);
      group(uc, fw, sw, dw, d);
    }
    { const uc = 16.1, r = 1.1, ys = 2.9, d = 0.02, n = 12;
      tbox(RK, 1.4, 11.82, uc - r, 0, ys + r, -0.48, d); tbox(RK, 1.4, uc + r, 20.38, 0, ys + r, -0.48, d); tbox(RK, 1.4, 11.82, 20.38, ys + r, 5.2, -0.48, d);
      flat(RK, [[uc - r, ys + r], ...Array.from({ length: n / 2 + 1 }, (_, i) => at(uc, ys, r, Math.PI - Math.PI * i / n))], d, 1.4);
      flat(RK, [[uc + r, ys + r], ...Array.from({ length: n / 2 + 1 }, (_, i) => at(uc, ys, r, Math.PI / 2 - Math.PI * i / n))], d, 1.4);
      for (let i = 0; i < n; i++) { const a = at(uc, ys, r, Math.PI * i / n), b = at(uc, ys, r, Math.PI * (i + 1) / n);
        quad(ST, [F.P(a[0] * k, a[1], d), F.P(a[0] * k, a[1], -0.42), F.P(b[0] * k, b[1], -0.42), F.P(b[0] * k, b[1], d)], F.P(uc * k + 2 * (a[0] - uc), ys + 2 * (a[1] - ys), -0.2)); }
      for (const s of [-1, 1]) bx(ST, uc + s * r - 0.01, uc + s * r + 0.01, 0, ys, -0.42, d);
      head(DK, uc, 2 * r, 0, ys, -0.41, n);
      for (const [a, z] of [[uc - 0.95, uc - 0.03], [uc + 0.03, uc + 0.95]]) { rect(DR, a, z, 0.05, 2.8, -0.39); for (const [y0, y1] of [[0.35, 1.2], [1.45, 2.55]]) bx(DR, a + 0.14, z - 0.14, y0, y1, -0.39, -0.36); }
      head(DR, uc, 1.9, 2.86, 2.9, -0.385, n); head(LT, uc, 1.55, 2.98, 3.0, -0.375, n);
      for (const a of [Math.PI / 4, Math.PI / 2, 3 * Math.PI / 4]) { const p = at(uc, 3.0, 0.78, a); flat(RD, [[uc - 0.03, 3.0], [uc + 0.03, 3.0], [p[0] + 0.03, p[1]], [p[0] - 0.03, p[1]]], -0.365); }
      // voussoirs: two orders of carved ring with dark joints, half-shafts at the jambs
      ring(TR, uc, ys, r, r + 0.3, 0.09, 0, 12); ring(ST, uc, ys, r + 0.3, r + 0.75, 0.06, 0, 12); ring(CV, uc, ys, r + 0.75, 2.0, 0.13, 0, 12);
      for (let i = 1; i < 12; i++) { const a = Math.PI * i / 12; flat(CV, [at(uc, ys, r + 0.3, a - 0.008), at(uc, ys, r + 0.75, a - 0.008), at(uc, ys, r + 0.75, a + 0.008), at(uc, ys, r + 0.3, a + 0.008)], 0.07); }
      for (const s of [-1, 1]) { col(uc + s * (r + 0.18), 0.5, ys + 0.1, d, 0.11); bx(ST, uc + s * (r + 0.45) - 0.45, uc + s * (r + 0.45) + 0.45, 0, 0.5, 0, 0.13); bx(CV, uc + s * (r + 0.45) - 0.45, uc + s * (r + 0.45) + 0.45, ys - 0.2, ys + 0.1, 0, 0.13); }
      // engaged shafts, balustrade panel and roundels over the arch
      for (const s of [-1, 1]) { const u = uc + s * 2.3; shaft(ST, u, 0.14, 0.3, 6.5, 0.0, 8); bx(ST, u - 0.2, u + 0.2, 0, 0.3, 0, 0.15); bx(CV, u - 0.22, u + 0.22, 4.95, 5.35, 0, 0.3); bx(CV, u - 0.22, u + 0.22, 6.5, 6.75, 0, 0.3); bx(TR, u - 0.26, u + 0.26, 6.75, 6.9, 0, 0.34); shaft(TR, u, 0.13, 6.9, 7.15, 0.08, 8);
        const cu = uc + s * 1.7; head(TR, cu, 0.62, 4.62, 4.62, 0.135, 8); flat(TR, Array.from({ length: 12 }, (_, i) => at(cu, 4.62, 0.31, Math.PI * 2 * i / 12)), 0.14); flat(CV, Array.from({ length: 12 }, (_, i) => at(cu, 4.62, 0.19, Math.PI * 2 * i / 12)), 0.145); }
      bx(TR, uc - 2.15, uc + 2.15, 5.3, 5.48, 0, 0.3); bx(CV, uc - 2.15, uc + 2.15, 5.48, 6.2, 0, 0.03); for (let u = uc - 1.95; u <= uc + 1.96; u += 0.3) bx(TR, u - 0.07, u + 0.07, 5.48, 6.2, 0.03, 0.14); bx(TR, uc - 2.15, uc + 2.15, 6.2, 6.4, 0, 0.26);
    }
    // water table and the belt over the brownstone
    for (const [a, z, d] of [[0, 7.44, 0.02], [24.76, 32.2, 0.02], [7.44, 11.82, -0.23], [20.38, 24.76, -0.23], [11.82, 20.38, 0.02]]) {
      bx(TR, a, z, 4.95, 5.1, d, d + 0.14); bx(TR, a, z, 5.1, 5.3, d, d + 0.22); }
    for (const [a, z, d] of [[0, 2.4, 0.02], [5.05, 7.44, 0.02], [24.76, 27.15, 0.02], [29.8, 32.2, 0.02], [7.44, 8.9, -0.23], [10.36, 11.82, -0.23], [20.38, 21.84, -0.23], [23.3, 24.76, -0.23]]) bx(ST, a, z, 0, 0.35, d, d + 0.12);

    // ---- pavilions: two bays of paired sashes, great brick arches over round-headed pairs, a four-light arcade
    for (const uc of [3.72, 28.48]) {
      for (const c of [uc - 1.53, uc + 1.53]) {
        for (const s of [-0.54, 0.54]) { sash(c + s, 0.92, 5.35, 7.9, 0); sash(c + s, 0.92, 9.6, 12.27, 0, true); }
        bx(ST, c - 0.08, c + 0.08, 5.3, 7.9, 0, 0.12); bx(TR, c - 1.12, c + 1.12, 7.9, 8.22, 0, 0.14); bx(TR, c - 1.1, c + 1.1, 9.4, 9.6, 0, 0.18); tbox(BR, 1.2, c - 0.95, c + 0.95, 8.5, 9.15, 0, 0.03);
        // tympanum between the two small heads and the great arch
        flat(VO, Array.from({ length: 11 }, (_, i) => at(c, 12.3, 1.1, Math.PI * i / 10)), 0.012);
        for (const [du, y, r] of [[0, 12.75, 0.26], [-0.34, 12.55, 0.15], [0.34, 12.55, 0.15], [0, 13.14, 0.11]]) flat(CV, Array.from({ length: 8 }, (_, i) => at(c + du, y, r, Math.PI * 2 * i / 8)), 0.07);
        for (const s of [-0.54, 0.54]) ring(TR, c + s, 11.81, 0.46, 0.55, 0.075, 0, 8);
        shaft(ST, c, 0.09, 9.6, 11.65, 0, 6); bx(TR, c - 0.16, c + 0.16, 11.65, 11.85, 0, 0.16);
        for (const s of [-1, 1]) bx(VO, c + s * 1.28 - 0.17, c + s * 1.28 + 0.17, 9.6, 12.3, 0, 0.05);
        ring(VO, c, 12.3, 1.11, 1.43, 0.09, 0); ring(CV, c, 12.3, 1.43, 1.53, 0.16, 0);
      }
      for (const u of [uc - 3.02, uc, uc + 3.02]) boss(u, 12.15, u === uc ? 0.34 : 0.62, 0.42, 0);
      bx(TR, uc - 3.72, uc + 3.72, 13.95, 14.14, 0, 0.14); bx(TR, uc - 3.72, uc + 3.72, 14.14, 14.26, 0, 0.22);
      for (const du of [-1.95, -0.65, 0.65, 1.95]) { sash(uc + du, 0.84, 14.3, 16.5, 0, true); ring(VO, uc + du, 16.08, 0.43, 0.6, 0.07, 0, 8); ring(CV, uc + du, 16.08, 0.6, 0.68, 0.12, 0, 8); bx(TR, uc + du - 0.5, uc + du + 0.5, 14.2, 14.3, 0, 0.18); }
      for (const du of [-2.65, 2.65]) boss(uc + du, 16.0, 0.42, 0.34, 0);
    }
    // ---- links: two stone-framed three-light storeys with a carved panel between, a third under the cornice
    for (const uc of [9.63, 22.57]) {
      const d = -0.25;
      for (const [y0, y1] of [[5.45, 8.2], [9.7, 12.6], [14.4, 16.8]]) {
        for (const du of [-1.12, 0, 1.12]) sash(uc + du, 0.9, y0, y1, d);
        for (const du of [-0.56, 0.56]) col(uc + du, y0, y1, d, 0.1);
        for (const du of [-1.72, 1.72]) bx(TR, uc + du - 0.13, uc + du + 0.13, y0, y1, d, d + 0.14);
        bx(TR, uc - 1.9, uc + 1.9, y1, y1 + 0.26, d, d + 0.18); bx(TR, uc - 1.9, uc + 1.9, y0 - 0.18, y0, d, d + 0.2);
      }
      bx(ST, uc - 1.75, uc + 1.75, 8.62, 9.42, d, d + 0.05);
      for (let i = -5; i <= 5; i++) { const u = uc + i * 0.29; flat(CV, Array.from({ length: 8 }, (_, j) => at(u, 9.02 + (i % 2 ? 0.08 : -0.08), i ? 0.16 : 0.3, Math.PI * 2 * j / 8)), d + 0.07); }
      bx(TR, uc - 2.19, uc + 2.19, 13.55, 13.75, d, d + 0.16);
    }
    // ---- centre: six narrow lights, six tall arched lights under three great arches, six small arches, a colonnade
    { const uc = 16.1;
      for (const c of [uc - 2.6, uc, uc + 2.6]) {
        for (const s of [-0.52, 0.52]) {
          sash(c + s, 0.66, 6.4, 8.6, 0); bx(TR, c + s - 0.42, c + s + 0.42, 8.6, 8.86, 0, 0.13); bx(TR, c + s - 0.4, c + s + 0.4, 6.26, 6.4, 0, 0.16);
          sash(c + s, 0.68, 9.8, 13.15, 0, true); ring(VO, c + s, 12.81, 0.35, 0.5, 0.06, 0, 8); bx(TR, c + s - 0.42, c + s + 0.42, 9.66, 9.8, 0, 0.16);
          sash(c + s, 0.64, 15.2, 17.3, 0, true); ring(VO, c + s, 16.98, 0.33, 0.47, 0.06, 0, 8); bx(TR, c + s - 0.4, c + s + 0.4, 15.06, 15.2, 0, 0.16);
        }
        ring(VO, c, 13.0, 0.98, 1.24, 0.1, 0); ring(CV, c, 13.0, 1.24, 1.33, 0.17, 0);
      }
      for (const du of [-3.9, -1.3, 1.3, 3.9]) { tbox(BR, 1.2, uc + du - 0.28, uc + du + 0.28, 6.9, 13.0, 0, 0.14); boss(uc + du, 13.0, 0.5, 0.36, 0.06); }
      bx(TR, 11.82, 20.38, 14.8, 14.96, 0, 0.14); bx(TR, 11.82, 20.38, 14.96, 15.06, 0, 0.22);
      bx(TR, 11.82, 20.38, 17.65, 17.82, 0, 0.16); bx(TR, 11.82, 20.38, 17.82, 17.96, 0, 0.28);
      for (let i = 0; i < 6; i++) sash(uc + (i - 2.5) * 1.18, 0.82, 18.12, 20.2, 0);
      for (let i = 0; i <= 6; i++) col(uc + (i - 3) * 1.18, 18.0, 20.3, 0, 0.13);
      bx(TR, 11.82, 20.38, 20.3, 20.5, 0, 0.2); cornice(11.82, 20.38, 20.5, 0); bx(CO, 11.82, 20.38, 21.6, 21.72, -0.6, 0.6);
      // turret shafts on carved corbels
      for (const u of [12.12, 20.08]) {
        boss(u, 14.3, 0.4, 0.55, 0); bx(CV, u - 0.26, u + 0.26, 14.6, 14.85, 0, 0.3); bx(TR, u - 0.34, u + 0.34, 14.85, 15.1, 0, 0.38);
        shaft(ST, u, 0.3, 15.1, 22.7, 0.08, 8); for (const y of [17.75, 20.4, 22.55]) shaft(TR, u, 0.38, y, y + 0.2, 0.08, 8);
        const p = F.P(u * k, 22.95, 0.08); put(TR, new THREE.CylinderGeometry(0.4, 0.3, 0.4, 8).translate(...p)); put(CV, new THREE.ConeGeometry(0.3, 0.5, 8).translate(p[0], 23.4, p[2]));
      }
      // bare flagpole raking out over the entrance
      { const a = new THREE.Vector3(...F.P(uc * k, 9.5, 0.12)), b = new THREE.Vector3(...F.P(uc * k, 12.3, 2.5)), v = b.clone().sub(a), g = new THREE.CylinderGeometry(0.035, 0.05, v.length(), 6);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize())); g.translate(...a.clone().add(b).multiplyScalar(0.5).toArray()); put(IR, g); bx(IR, uc - 0.12, uc + 0.12, 9.35, 9.65, 0, 0.14); }
    }
    // pavilion and link cornices, downpipes at the outer joints
    for (const [a, z, d] of [[0, 7.44, 0], [24.76, 32.2, 0], [7.44, 11.82, -0.25], [20.38, 24.76, -0.25]]) cornice(a, z, 17.5, d);
    for (const u of [7.56, 24.64]) { bx(DK, u - 0.08, u + 0.08, 5.3, 17.5, -0.25, -0.09); bx(DK, u - 0.16, u + 0.16, 17.1, 17.5, -0.25, 0.04); for (let y = 7; y < 17; y += 2.4) bx(IR, u - 0.11, u + 0.11, y, y + 0.08, -0.25, -0.07); }

    // ---- roofs: truncated hips behind the cornices, a steeper one over the centre
    const hip = (u0, u1, y0, y1, d0, d1, in0, in1) => {
      const P = (u, y, d) => F.P(u * k, y, d), ins = P((u0 + u1) / 2, y0 - 3, (d0 + d1) / 2);
      const A = P(u0, y0, d0), B = P(u1, y0, d0), C = P(u1, y0, d1), D = P(u0, y0, d1), a = P(u0 + in0, y1, d0 - in1), b = P(u1 - in0, y1, d0 - in1), c = P(u1 - in0, y1, d1 + in1), e = P(u0 + in0, y1, d1 + in1);
      quad(RF, [A, B, b, a], ins); quad(RF, [B, C, c, b], ins); quad(RF, [C, D, e, c], ins); quad(RF, [D, A, a, e], ins); quad(CO, [a, b, c, e], ins);
    };
    hip(0.1, 11.82, 18.6, 20.7, -0.35, -9, 1.2, 1.7); hip(20.38, 32.1, 18.6, 20.7, -0.35, -9, 1.2, 1.7); hip(11.9, 20.3, 21.7, 24.1, -0.45, -8, 1.8, 2.2);

    // ---- gabled dormers with finials, and the blank-dialled clock gable
    const finial = (u, y, d) => { bx(CO, u - 0.07, u + 0.07, y, y + 0.45, d - 0.14, d); bx(CO, u - 0.15, u + 0.15, y + 0.18, y + 0.3, d - 0.2, d + 0.05); put(CO, new THREE.ConeGeometry(0.07, 0.35, 6).translate(...F.P(u * k, y + 0.62, d - 0.07))); };
    const gable = (uc, w, y0, ye, ya, d) => {
      const hw = w / 2, ins = F.P(uc * k, y0, d - 1.5);
      bx(CO, uc - hw, uc + hw, y0, ye, d, d - 2.4);
      flat(CO, [[uc - hw, ye], [uc + hw, ye], [uc, ya]], d);
      for (const s of [-1, 1]) {
        quad(RF, [F.P((uc + s * (hw + 0.12)) * k, ye - 0.05, d + 0.12), F.P(uc * k, ya + 0.1, d + 0.12), F.P(uc * k, ya + 0.1, d - 2.4), F.P((uc + s * (hw + 0.12)) * k, ye - 0.05, d - 2.4)], ins);
        const e = uc + s * (hw + 0.12), rake = [[e, ye - 0.1], [uc, ya + 0.05], [uc, ya + 0.3], [e, ye + 0.15]]; flat(ST, s < 0 ? [rake[0], rake[1], rake[2], rake[3]] : [rake[1], rake[0], rake[3], rake[2]], d + 0.14);
        finial(uc + s * (hw - 0.05), ye, d + 0.1); bx(ST, uc + s * hw - 0.14, uc + s * hw + 0.14, y0, ye, d, d + 0.12);
      }
      bx(ST, uc - hw - 0.1, uc + hw + 0.1, ye - 0.14, ye + 0.06, d, d + 0.18); bx(ST, uc - hw - 0.1, uc + hw + 0.1, y0, y0 + 0.2, d, d + 0.18);
      finial(uc, ya + 0.2, d + 0.1);
    };
    for (const uc of [3.72, 28.48]) { gable(uc, 2.4, 18.6, 21.1, 22.4, -0.2); for (const s of [-0.48, 0.48]) sash(uc + s, 0.72, 19.0, 20.8, -0.2); flat(CV, Array.from({ length: 10 }, (_, i) => at(uc, 21.5, 0.3, Math.PI * 2 * i / 10)), -0.17); }
    for (const uc of [9.63, 22.57]) { gable(uc, 1.6, 18.6, 20.5, 21.4, -0.3); sash(uc, 0.76, 18.95, 20.25, -0.3, true); }
    { const uc = 16.1, d = -0.15; gable(uc, 2.6, 21.72, 24.1, 25.8, d);
      for (const [r, key, dd] of [[0.88, ST, 0.02], [0.72, '@th_sc_dial', 0.04]]) { flat(key, Array.from({ length: 16 }, (_, i) => at(uc, 23.35, r, Math.PI * 2 * i / 16)), d + 0.14 + dd); }
      rect(DK, uc - 0.035, uc + 0.035, 23.35, 23.9, d + 0.2); flat(DK, [[uc, 23.31], [uc + 0.38, 23.07], [uc + 0.42, 23.14], [uc, 23.39]], d + 0.2);
      for (let i = 0; i < 12; i++) { const p = at(uc, 23.35, 0.6, Math.PI * i / 6); rect(DK, p[0] - 0.03, p[0] + 0.03, p[1] - 0.03, p[1] + 0.03, d + 0.2); }
    }
    solid(l, l.height);
    for (const u of [14.6, 17.6]) light({ type: 'point', pos: F.P(u * k, 3.7, 0.9), color: 0xffd8a0, intensity: 45, distance: 7 });
  }

  // ---- Round 33 (L230): 1928 fourteen-storey loft and office building at 151 W 46th St (lot 'loft_1928', north side, u = 0 at the west end): tan brick piers running up into capped finials, a stucco
  // ground storey with a dark arched portal, round-headed windows at the third, fourth and top floors, a blank blade sign, and plain red-brown brick party walls. No names or text. Below 4.5 m relief stays
  // within 0.15 m. Sizes are estimates from photographs.
  for (const l of lots.filter((o) => o.custom === 'loft_1928')) {
    const W = l.maxX - l.minX, dep = l.maxZ - l.minZ, F = mk(l.maxZ, +1, l.minX, l.maxX);
    std('lf_stone', 0x8f8570, 0.9); std('lf_hood', 0x3e2e22, 0.92); std('lf_frame', 0x34332f, 0.7); std('lf_stucco', 0x80442e, 0.95); std('lf_roof', 0x3c3d3c, 0.95); std('lf_blade', 0x4a2a22, 0.8); std('lf_face', 0x8c7a62, 0.85); std('lf_wood', 0x55402e, 0.9); std('lf_arch', 0x221a14, 0.92); std('lf_rim', 0x8a705c, 0.9);
    { const rm = custom.get('@th_lf_rim'); G.tod?.on((p) => rm.color.setHex((p.sky?.gain ?? 0.3) < 0.5 ? 0x8a705c : 0x473a2f), 'loft archivolt'); }   // pale enough to read at night, muted by day
    const canvasMat = (n, size, draw) => { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); draw(g);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
      custom.set('@th_' + n, new THREE.MeshStandardMaterial({ map: t, color: 0xffffff, roughness: 0.92, metalness: 0 })); };
    const bricks = (n, mortar, rgb) => canvasMat(n, 128, (g) => { g.fillStyle = mortar; g.fillRect(0, 0, 128, 128);
      for (let r = 0; r < 16; r++) for (let i = 0; i < 6; i++) { const x = i * 25.6 + (r % 2 ? 12.8 : 0) - 12.8, sh = (((r * 7 + (i + 4) % 5 * 13) % 5) - 2) * 5;
        g.fillStyle = `rgb(${rgb[0] + sh},${rgb[1] + sh},${rgb[2] + sh})`; g.fillRect(x + 0.6, r * 8 + 0.6, 24.4, 6.8); } });
    bricks('lf_span', '#544434', [86, 70, 54]);
    // mottled brick: a 256 px tile with a fixed per-brick shade and a few soft blotches, both wrapping at the edges (no rng draws)
    const hash = (a, b) => { let h = Math.imul(a + 1, 0x27d4eb2d) ^ Math.imul(b + 7, 0x165667b1); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
    const mottle = (n, mortar, rgb, cols, rows, amp, blots) => canvasMat(n, 256, (g) => { g.fillStyle = mortar; g.fillRect(0, 0, 256, 256);
      const bw = 256 / cols, bh = 256 / rows;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const x = c * bw + (r % 2 ? bw / 2 : 0), sh = Math.round((hash(r, c) * 2 - 1) * amp);
        g.fillStyle = `rgb(${rgb[0] + sh},${rgb[1] + sh},${rgb[2] + sh})`; for (const X of [x, x - 256]) g.fillRect(X + 0.5, r * bh + 0.5, bw - 1, bh - 1); }
      for (let i = 0; i < blots; i++) { const cx = hash(i, 101) * 256, cy = hash(i, 202) * 256, rx = 14 + hash(i, 303) * 34, ry = 8 + hash(i, 404) * 22;
        g.fillStyle = i % 2 ? 'rgba(30,16,8,0.11)' : 'rgba(240,220,195,0.07)';
        for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) { g.beginPath(); g.ellipse(cx + dx, cy + dy, rx, ry, 0, 0, Math.PI * 2); g.fill(); } } });
    mottle('lf_brick', '#5a5044', [104, 85, 66], 10, 32, 13, 14);
    // the same brick without blotches for the narrow east corner, where a repeating blotch stacks into polka dots
    mottle('lf_ret', '#5e5242', [110, 87, 64], 20, 64, 13, 0);   // a touch warmer: it has no light blotches and mostly sits in shade
    // plain party brick; the patched tones on the big walls are vertex colours (see party() below), so there are no panel joints
    mottle('lf_plain', '#46332a', [78, 49, 36], 20, 64, 11, 0);
    const BR = '@th_lf_brick', PL = '@th_lf_plain', ST = '@th_lf_stone', HD = '@th_lf_hood', FR = '@th_lf_frame', SC = '@th_lf_stucco', RF = '@th_lf_roof', GL = '@th_win', LT = '@th_winlit', DK = '@th_dark', IR = '@th_iron';
    // a box with its brick texture mapped in metres (tile: front brick 2.4 m, plain and corner brick 4.8 m, else 1.2 m)
    const tbox = (key, u0, u1, y0, y1, d0, d1) => { const T = key === BR ? 2.4 : key.startsWith(PL) || key === '@th_lf_ret' ? 4.8 : 1.2; const a = F.P(u0, y0, d0), z = F.P(u1, y1, d1);
      const g = new THREE.BoxGeometry(Math.abs(z[0] - a[0]), y1 - y0, Math.abs(z[2] - a[2])).translate((a[0] + z[0]) / 2, (y0 + y1) / 2, (a[2] + z[2]) / 2), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, (Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) / T, (Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i)) / T);
      put(key, g); };
    // a convex polygon of [u, y] points, counter-clockwise as seen from the street, at depth d
    const flat = (key, pts, d) => { const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap(([u, y]) => F.P(u, y, d)), 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(pts.flatMap(() => [0, 0, 1]), 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(pts.flatMap(([u, y]) => [u / 1.2, y / 1.2]), 2));
      g.setIndex(pts.slice(2).flatMap((_, i) => [0, i + 1, i + 2])); put(key, g); };
    const rect = (key, u0, u1, y0, y1, d) => flat(key, [[u0, y0], [u1, y0], [u1, y1], [u0, y1]], d);
    const at = (uc, yc, r, a) => [uc + r * Math.cos(a), yc + r * Math.sin(a)];
    const head = (key, uc, w, y0, ys, d, n = 6) => flat(key, [[uc - w / 2, y0], [uc + w / 2, y0], ...Array.from({ length: n + 1 }, (_, i) => at(uc, ys, w / 2, Math.PI * i / n))], d);
    // a half ring r0..r1 about (uc, yc) at depth d; its outer edge returns to depth 0
    const ring = (key, uc, yc, r0, r1, d, n = 6) => { const C = F.P(uc, yc, d / 2);
      for (let i = 0; i < n; i++) { const a = Math.PI * i / n, b = Math.PI * (i + 1) / n;
        flat(key, [at(uc, yc, r1, a), at(uc, yc, r1, b), at(uc, yc, r0, b), at(uc, yc, r0, a)], d);
        const p = at(uc, yc, r1, a), r = at(uc, yc, r1, b); quad(key, [F.P(p[0], p[1], d), F.P(p[0], p[1], 0), F.P(r[0], r[1], 0), F.P(r[0], r[1], d)], C); } };
    // the deep dark hood over a round head: face, outer return and soffit, clipped to u = uc +/- 0.69 between the piers
    const hood = (uc, ys, n = 10) => { const r0 = 0.625, r1 = 0.98, d = 0.16, C = F.P(uc, ys, d / 2);
      const out = (a) => { const p = at(uc, ys, r1, a); return [Math.min(uc + 0.69, Math.max(uc - 0.69, p[0])), p[1]]; };
      for (let i = 0; i < n; i++) { const a = Math.PI * i / n, b = Math.PI * (i + 1) / n, p = out(a), r = out(b), s = at(uc, ys, r0, a), t = at(uc, ys, r0, b);
        flat('@th_lf_arch', [p, r, t, s], d);
        flat('@th_lf_rim', [at(uc, ys, r0 + 0.12, a), at(uc, ys, r0 + 0.12, b), t, s], d + 0.004);   // archivolt line, so the arch reads at night
        quad('@th_lf_arch', [F.P(p[0], p[1], d), F.P(p[0], p[1], 0), F.P(r[0], r[1], 0), F.P(r[0], r[1], d)], C);
        const o = at(uc, ys, r1 + 0.5, (a + b) / 2);
        quad('@th_lf_arch', [F.P(s[0], s[1], d), F.P(s[0], s[1], 0), F.P(t[0], t[1], 0), F.P(t[0], t[1], d)], F.P(o[0], o[1], d / 2)); }
      for (const k of [-1, 1]) F.b('@th_lf_arch', uc + k * 0.66 - 0.06, uc + k * 0.66 + 0.06, ys - 0.1, ys + 0.05, 0, d); };   // impost blocks
    // a double-hung sash in a dark frame on the wall face; arched = semicircular head above ys = y1
    const sash = (uc, w, y0, y1, arched = false) => { const g = q() < 0.15 ? LT : GL, t = 0.08;
      if (arched) { head(FR, uc, w, y0, y1, 0.02); head(g, uc, w - 2 * t, y0 + t, y1, 0.04); rect(FR, uc - w / 2, uc + w / 2, y1 - 0.05, y1 + 0.03, 0.055); }
      else { rect(FR, uc - w / 2, uc + w / 2, y0, y1, 0.02); rect(g, uc - w / 2 + t, uc + w / 2 - t, y0 + t, y1 - t, 0.04); }
      rect(FR, uc - w / 2, uc + w / 2, (y0 + y1) / 2 - 0.04, (y0 + y1) / 2 + 0.04, 0.057); };

    // ---- massing: plain brick core (party and back walls), tan brick street skin, stucco ground storey
    // the core, the side and back parapets and the two east strips share one vertex-coloured material: repairs and old roof lines on the party
    // and back walls are tone patches [y0, y1, dBack, dFront, rgb multiplier] that blend over 2 m, with no abutting boxes to leave joint lines
    custom.set('@th_lf_party', new THREE.MeshStandardMaterial({ map: custom.get('@th_lf_plain').map, vertexColors: true, roughness: 0.92, metalness: 0 }));
    const dk = [0.77, 0.72, 0.74], pale = [1.22, 1.3, 1.35], E = Infinity;
    const patches = [[-E, 21.5, -E, E, dk], [21.5, 27.4, -E, -13, pale], [33.2, 46.6, -7.5, E, pale], [41.8, 46.6, -21, -7.5, dk], [46.6, E, -E, E, dk]];
    const inside = (v, lo, hi) => (lo === -E ? 1 : THREE.MathUtils.smoothstep(v, lo - 1, lo + 1)) * (hi === E ? 1 : 1 - THREE.MathUtils.smoothstep(v, hi - 1, hi + 1));
    const party = (u0, u1, y0, y1, d0, d1) => { const a = F.P(u0, y0, d0), z = F.P(u1, y1, d1);
      const g = new THREE.BoxGeometry(Math.abs(z[0] - a[0]), y1 - y0, Math.abs(z[2] - a[2]), 1, Math.ceil(y1 - y0), Math.ceil(Math.abs(d1 - d0))).translate((a[0] + z[0]) / 2, (y0 + y1) / 2, (a[2] + z[2]) / 2), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, col = [];
      for (let i = 0; i < p.count; i++) { uv.setXY(i, (Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) / 4.8, (Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i)) / 4.8);
        const c = [1, 1, 1];
        for (const [pa, pb, da, db, t] of patches) { const k = inside(p.getY(i), pa, pb) * inside(p.getZ(i) - l.maxZ, da, db); for (let j = 0; j < 3; j++) c[j] += k * (t[j] - 1); }
        col.push(...c); }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); put('@th_lf_party', g); };
    party(0.02, W - 0.09, 0, 49.8, -0.5, -dep);
    for (const d of [-9, -20]) party(W - 0.09, W - 0.06, 0, 49.8, d, d - 1.4);   // two shallow strips up the east wall, inside the lot line
    F.b(SC, 0.02, W - 0.02, 0, 5.0, -0.5, 0);
    tbox(BR, 0.02, W - 0.09, 5.0, 49.8, -0.5, 0);
    tbox('@th_lf_ret', W - 0.09, W - 0.027, 5.0, 50.26, 0.12, -1.9);   // the tan front brick returns round the exposed east corner, lapping 2 mm inside the corner pier flank so no joint line shows
    box('metal_dark', l.minX + 0.6, l.maxX - 0.6, 0.1, 49.6, l.minZ + 0.6, l.maxZ - 0.6);   // the '@' materials cast no sun shadow

    // ---- ground storey: the arched portal in the west bay, three shopfronts under a blank fascia
    { const uc = 2.2, ys = 3.2, r = 1.4;
      head(DK, uc, 2 * r - 0.3, 0, ys, 0.012, 8); ring(ST, uc, ys, r - 0.15, r + 0.12, 0.12, 8);
      for (const s of [-1, 1]) F.b(ST, uc + s * (r - 0.015) - 0.135, uc + s * (r - 0.015) + 0.135, 0, ys, 0, 0.12);
      for (const s of [-1, 1]) { rect(FR, uc + s * 0.52 - 0.48, uc + s * 0.52 + 0.48, 0.05, 2.8, 0.025); rect(GL, uc + s * 0.52 - 0.32, uc + s * 0.52 + 0.32, 0.9, 2.55, 0.035); }
      head(q() < 0.5 ? LT : GL, uc, 1.9, 3.0, 3.2, 0.03, 8); F.b(ST, uc - 1.1, uc + 1.1, 2.86, 3.0, 0, 0.1); }
    for (let i = 0; i < 3; i++) {
      const a = 4.2 + i * 3.8 + 0.2, z = 4.2 + (i + 1) * 3.8 - 0.2, door = i === 1 ? (a + z) / 2 : z - 0.65;
      rect(DK, a, z, 0, 3.6, 0.012);
      rect(q() < 0.7 ? LT : GL, a + 0.1, z - 0.1, 0.55, 2.75, 0.022); rect(GL, a + 0.1, z - 0.1, 2.9, 3.5, 0.024);
      for (let k = 0; k <= 4; k++) F.b(FR, a + (z - a - 0.07) * k / 4, a + (z - a - 0.07) * k / 4 + 0.07, 0, 3.6, 0.02, 0.07);
      F.b(FR, a, z, 2.75, 2.9, 0.02, 0.09); F.b(FR, a, z, 0.45, 0.55, 0.02, 0.09);
      rect(DK, door - 0.5, door + 0.5, 0, 2.75, 0.075); rect(GL, door - 0.36, door + 0.36, 0.3, 2.55, 0.08); F.b(IR, door + 0.22, door + 0.28, 1.0, 1.4, 0.08, 0.12);
      F.b(HD, a - 0.1, z + 0.1, 3.9, 4.5, 0, 0.1); F.b(ST, a - 0.15, z + 0.15, 3.6, 3.72, 0, 0.14);
    }
    // ---- belt cornice, the wide second-storey windows and the cornice over them
    F.b(ST, 0.02, W - 0.02, 5.0, 5.22, 0, 0.14); F.b(ST, 0.02, W - 0.02, 5.22, 5.4, 0, 0.26);
    for (let i = 0; i < 4; i++) { const uc = 0.3 + 1.925 * (2 * i + 1);
      for (const du of [-1.08, 0, 1.08]) sash(uc + du, du ? 0.86 : 1.14, 6.0, 8.3);
      F.b(ST, uc - 1.62, uc + 1.62, 5.82, 6.0, 0, 0.18); F.b(HD, uc - 1.6, uc + 1.6, 8.3, 8.55, 0, 0.08); }
    F.b(ST, 0.02, W - 0.02, 8.7, 8.86, 0, 0.2); F.b(ST, 0.02, W - 0.02, 8.86, 9.0, 0, 0.34);
    // ---- floors 3 to 14: eight bays; hooded round heads on 3, 4 and 14, flat sashes between
    for (let f = 3; f <= 14; f++) {
      const y0 = 9 + (f - 3) * 3.4, round = f <= 4 || f === 14;
      for (let i = 0; i < 8; i++) { const uc = 0.3 + 1.925 * (i + 0.5);
        if (round) { const ys = y0 + 2.2; sash(uc, 1.25, y0 + 0.6, ys, true); hood(uc, ys); F.b(ST, uc - 0.09, uc + 0.09, ys + 0.72, ys + 1.06, 0, 0.18); }
        else { sash(uc, 1.25, y0 + 0.7, y0 + 2.85); F.b(HD, uc - 0.7, uc + 0.7, y0 + 2.85, y0 + 3.05, 0, 0.05); }
        if (f > 3) rect('@th_lf_span', uc - 0.72, uc + 0.72, y0 + 0.02, y0 + (round ? 0.46 : 0.56), 0.012);   // darker spandrel, so the piers read
        F.b(ST, uc - 0.72, uc + 0.72, y0 + (round ? 0.46 : 0.56), y0 + (round ? 0.6 : 0.7), 0, 0.14);
      }
    }
    F.b(ST, 0.02, W - 0.02, 42.55, 42.85, 0, 0.12);   // sill band under the 13th floor
    // ---- piers: the even ones broad and carried above the parapet to capped finials, the odd ones slighter; stone blocks at three sill levels
    for (let i = 0; i <= 8; i++) {
      const u = 0.3 + 1.925 * i, major = i % 2 === 0, hw = major ? 0.275 : 0.2, d = major ? 0.3 : 0.18, mid = i >= 2 && i <= 6;
      const top = major ? (mid ? 52.6 : 51.8) : mid ? 51.2 : 50.4;
      const key = i === 8 ? '@th_lf_ret' : BR;   // the east corner pier shows its flank, so it takes the unblotched brick
      tbox(key, u - hw, u + hw, 9.0, top, -0.02, d);
      for (const y of [9.6, 16.5, 43.7]) F.b(ST, u - hw - 0.015, u + hw + 0.015, y - 0.45, y, 0, d + 0.05);
      if (!major) continue;
      F.b(ST, u - hw - 0.015, u + hw + 0.015, 5.4, 6.0, 0, 0.16);
      tbox(key, u - hw, u + hw, 6.0, 8.7, -0.02, 0.14);
      F.b(ST, u - hw - 0.02, u + hw + 0.02, top, top + 0.22, -0.3, d + 0.07); F.b(ST, u - 0.17, u + 0.17, top + 0.22, top + 0.45, -0.1, d);
      put(ST, new THREE.ConeGeometry(0.2, 0.6, 4).translate(...F.P(u, top + 0.75, (d - 0.1) / 2)));
    }
    // ---- parapet, raised over the middle four bays, with stone coping
    for (const [a, z, y1] of [[0.02, 4.15, 50.4], [4.15, 11.85, 51.2], [11.85, W - 0.09, 50.4]]) { tbox(BR, a, z, 49.8, y1 - 0.14, -0.4, 0); F.b(ST, a, z === W - 0.09 ? W - 0.02 : z, y1 - 0.14, y1, -0.45, 0.14); }
    for (let i = 0; i < 8; i++) { const uc = 0.3 + 1.925 * (i + 0.5); F.b(HD, uc - 0.45, uc + 0.45, 49.95, 50.2, 0, 0.04); }
    // ---- blank blade sign at the west edge
    F.b('@th_lf_blade', 0.22, 0.48, 5.5, 13.0, 0.42, 1.1);
    for (const [a, z] of [[0.19, 0.22], [0.48, 0.51]]) F.b('@th_lf_face', a, z, 5.8, 12.7, 0.5, 1.02);
    for (const y of [6.2, 12.2]) F.b(IR, 0.31, 0.39, y, y + 0.08, 0, 0.42);
    // ---- roof: low side and back parapets, a set-back bulkhead, a water tank and two thin masts
    F.b(RF, 0.3, W - 0.36, 49.8, 49.86, -0.4, -dep + 0.3);
    party(0.02, 0.3, 49.8, 50.4, -0.4, -dep); party(W - 0.36, W - 0.09, 49.8, 50.4, -0.4, -dep); party(0.3, W - 0.36, 49.8, 50.4, -dep + 0.3, -dep);
    tbox(PL, 7.0, 13.5, 49.86, 53.0, -12, -19); F.b(RF, 6.9, 13.6, 53.0, 53.15, -11.9, -19.1); F.b(DK, 8.0, 9.1, 49.86, 52.0, -11.97, -12);
    { const p = F.P(3.8, 0, -22);
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(IR, new THREE.BoxGeometry(0.14, 2.2, 0.14).translate(p[0] + dx, 50.96, p[2] + dz));
      put('@th_lf_wood', new THREE.CylinderGeometry(1.6, 1.6, 2.8, 12).translate(p[0], 53.46, p[2])); put(RF, new THREE.ConeGeometry(1.75, 0.9, 12).translate(p[0], 55.31, p[2])); }
    for (const [u, d, h2] of [[W - 1.2, -1.6, 4.2], [W - 2.4, -3.2, 3.2]]) { const p = F.P(u, 49.86 + h2 / 2, d); put(IR, new THREE.CylinderGeometry(0.03, 0.05, h2, 5).translate(...p)); }
    solid(l, l.height);
    light({ type: 'point', pos: F.P(2.2, 3.7, 0.9), color: 0xffd8a0, intensity: 45, distance: 7 });
    light({ type: 'point', pos: F.P(9.9, 3.7, 1.0), color: 0xffdca8, intensity: 60, distance: 9 });
  }

  // ---- Round 34 (L238): three narrow walk-up fronts around 121 W 45th St (lot 'walkups_w45', 19.8 m of frontage, u = 0 at the west end): a cream rendered
  // five-storey pub front, a three-storey dark timber restaurant front with a glazed roof room set back above it, and a red-brick and limestone five-storey
  // house under a deep bracketed cornice. Sizes are estimates from one oblique photograph; boards are blank, no names or emblems.
  for (const l of lots.filter((o) => o.custom === 'walkups_w45')) {
    const W = l.maxX - l.minX, dep = l.maxZ - l.minZ, F = mk(l.maxZ, +1, l.minX, l.maxX), UW = 5.6, UE = 13.6, HW = 18.2, HC = 11.8, HE = 20.5;
    std('wk_cream', 0x9e9178, 0.93); std('wk_trim', 0x17140f, 0.75); std('wk_mahog', 0x341b17, 0.6); std('wk_mahog2', 0x26110e, 0.65); std('wk_lime', 0x99907a, 0.9);
    std('wk_green', 0x163a2a, 0.7); std('wk_straw', 0x75592f, 0.95); std('wk_slate', 0x34383c, 0.75); std('wk_white', 0xa6a296, 0.9); std('wk_pane', 0x8d989b, 0.35, { metalness: 0.2 });
    std('wk_flg', 0x1f6b3e, 0.85); std('wk_flo', 0xc0641e, 0.85); lit('wk_glow', 0xffb060, 0.34, 0x171210); lit('wk_roomlit', 0xffd9a0, 0.3, 0x39424a);
    const canvasMat = (n, draw) => { const c = document.createElement('canvas'); c.width = c.height = 128; draw(c.getContext('2d'));
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
      custom.set('@th_' + n, new THREE.MeshStandardMaterial({ map: t, color: 0xffffff, roughness: 0.92, metalness: 0 })); return '@th_' + n; };
    const courses = (base, joint) => (g) => { g.fillStyle = joint; g.fillRect(0, 0, 128, 128);
      for (let r = 0; r < 16; r++) for (let i = 0; i < 6; i++) { const x = i * 25.6 + (r % 2 ? 12.8 : 0) - 12.8, sh = (((r * 7 + (i + 4) % 5 * 13) % 5) - 2) * 5;
        g.fillStyle = `rgb(${base[0] + sh},${base[1] + sh},${base[2] + sh})`; g.fillRect(x + 0.6, r * 8 + 0.6, 24.4, 6.8); } };
    const RED = canvasMat('wk_red', courses([138, 70, 52], '#6e564a')), YEL = canvasMat('wk_yel', courses([148, 120, 78], '#6c5c44')),
      MAR = canvasMat('wk_maroon', courses([87, 38, 31], '#3c241e')), WB = canvasMat('wk_wbrick', courses([166, 162, 150], '#8b877c'));
    const CR = '@th_wk_cream', TR = '@th_wk_trim', MH = '@th_wk_mahog', MH2 = '@th_wk_mahog2', LM = '@th_wk_lime', GN = '@th_wk_green', WH = '@th_wk_white', IR = '@th_iron', GL = '@th_win', LT = '@th_winlit', PUB = '@th_wk_glow', RF = '@th_mansard', DK = '@th_dark';
    // a box with a brick texture mapped in metres (1.2 m tile)
    const tbox = (key, u0, u1, y0, y1, d0, d1) => { const a = F.P(u0, y0, d0), z = F.P(u1, y1, d1);
      const g = new THREE.BoxGeometry(Math.abs(z[0] - a[0]), y1 - y0, Math.abs(z[2] - a[2])).translate((a[0] + z[0]) / 2, (y0 + y1) / 2, (a[2] + z[2]) / 2), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, (Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) / 1.2, (Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i)) / 1.2);
      put(key, g); };
    const glass = (lm) => (q() < lm ? LT : GL);
    const rod = (key, a, b2, r = 0.03, seg = 5) => { const A = new THREE.Vector3(...F.P(...a)), B = new THREE.Vector3(...F.P(...b2)), v = B.clone().sub(A);
      const g = new THREE.CylinderGeometry(r, r, v.length(), seg, 1, true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize())); g.translate(...A.add(B).multiplyScalar(0.5).toArray()); put(key, g); };
    // the three cores, the full depth of the lot
    F.b(CR, 0.02, UW, 0, HW - 0.1, 0, -dep); F.b(DK, UW, UE, 0, HC, 0, -dep); tbox(RED, UE, W - 0.02, 0, HE - 0.3, -dep, 0);
    F.b(RF, 0.02, UW, HW - 0.1, HW - 0.04, -0.3, -dep); F.b(RF, UW, UE, HC, HC + 0.06, -0.2, -dep); F.b(RF, UE, W - 0.02, HE - 0.3, HE - 0.24, -0.3, -dep);

    // ---- west: black timber pub front under a straw-coloured hood
    F.b(TR, 0.02, 6.5, 0, 4.2, 0, 0.08);
    for (const [a, z] of [[0.35, 2.0], [3.6, 5.3]]) { F.b(PUB, a, z, 0.9, 3.0, 0.08, 0.1); for (let k = 0; k <= 3; k++) { const u = a + (z - a) * k / 3; F.b(TR, u - 0.04, u + 0.04, 0.9, 3.0, 0.1, 0.14); } F.b(TR, a, z, 2.35, 2.42, 0.1, 0.14); F.b(MH, a, z, 0.2, 0.75, 0.08, 0.12);
      F.b(DK, a, z, 0.9, 1.25, 0.1, 0.11); for (let k = 0; k < 3; k++) { const u = a + (z - a) * (k + 0.5) / 3; F.b(DK, u - 0.12, u + 0.1, 1.25, 1.55 + (k % 2) * 0.2, 0.1, 0.11); F.b(TR, u - 0.015, u + 0.015, 2.42, 3.0, 0.1, 0.13); } }
    F.b(MH2, 2.25, 3.35, 0.05, 3.0, 0.08, 0.1); for (const u of [2.4, 2.9]) { F.b(PUB, u, u + 0.3, 1.4, 2.6, 0.1, 0.12); } F.b(TR, 2.78, 2.82, 0.05, 3.0, 0.1, 0.14);
    for (const u of [0.02, 2.05, 3.4, 5.4]) F.b(TR, u, u + 0.2, 0, 3.3, 0.08, 0.15);
    F.b('@th_wk_straw', 0.05, 6.45, 3.3, 3.8, 0.08, 0.14); for (let u = 0.15; u < 6.4; u += 0.22) F.b(TR, u, u + 0.035, 3.3, 3.45 + (Math.round(u * 9) % 3) * 0.06, 0.14, 0.15);
    F.b(TR, 0.02, 6.5, 3.8, 4.2, 0, 0.15);
    // floor 2: a wide dark glazed bay and a blank fascia
    F.b(TR, 0.02, UW, 4.2, 7.8, 0, 0.06); F.b(glass(0), 0.4, 5.2, 4.5, 6.7, 0.06, 0.1); F.b(PUB, 0.55, 5.05, 4.6, 5.0, 0.1, 0.105);
    for (let k = 0; k <= 5; k++) { const u = 0.4 + 4.8 * k / 5; F.b(TR, u - 0.05, u + 0.05, 4.5, 6.7, 0.1, 0.18); } F.b(TR, 0.4, 5.2, 6.0, 6.08, 0.1, 0.17);
    F.b(MH2, 0.25, 5.35, 6.9, 7.6, 0.06, 0.16); F.b(TR, 0.02, UW, 6.75, 6.87, 0, 0.24);
    // slate canopy with two small end gablets, then a thin wrought-iron balconette
    F.b('@th_wk_slate', 0.02, 6.5, 7.8, 8.05, 0, 0.75); F.b('@th_wk_slate', 0.02, 6.5, 8.05, 8.25, 0, 0.5); F.b('@th_wk_slate', 0.02, 6.5, 8.25, 8.4, 0, 0.28); F.b(TR, 0.02, 6.5, 7.72, 7.82, 0.7, 0.8);
    for (const u of [0.55, 5.95]) for (let k = 0; k < 4; k++) { const hw = 0.5 * (1 - k / 4); F.b('@th_wk_slate', u - hw, u + hw, 7.85 + k * 0.2, 8.05 + k * 0.2, 0.55, 0.8); F.b(TR, u - hw, u + hw, 8.02 + k * 0.2, 8.06 + k * 0.2, 0.8, 0.82); }
    F.b(IR, 0.1, 6.4, 9.34, 9.4, 0.42, 0.48); F.b(IR, 0.1, 6.4, 8.55, 8.59, 0.42, 0.47);
    for (let u = 0.12; u < 6.4; u += 0.26) F.b(IR, u, u + 0.035, 8.4, 9.36, 0.43, 0.465);
    for (let u = 0.5; u < 6.2; u += 1.04) F.b(IR, u - 0.14, u + 0.14, 8.82, 9.08, 0.44, 0.46);
    // floor 3: two dark openings under a flat black awning strip
    for (const u of [1.55, 4.05]) { F.b(TR, u - 1.0, u + 1.0, 8.4, 11.0, 0, 0.07); F.b(glass(0.3), u - 0.85, u + 0.85, 8.6, 10.6, 0.07, 0.1); F.b(TR, u - 0.03, u + 0.03, 8.6, 10.6, 0.1, 0.13); }
    F.b(TR, 0.15, 5.45, 10.6, 11.2, 0.07, 0.3); F.b(TR, 0.15, 5.45, 10.6, 10.7, 0.3, 0.55);
    // floors 4 and 5: two sashes each in black moulded surrounds with small eared heads
    for (const y0 of [11.95, 14.75]) for (const u of [1.55, 4.05]) {
      F.b(glass(0.3), u - 0.55, u + 0.55, y0, y0 + 1.95, 0, 0.05); F.b(TR, u - 0.55, u + 0.55, y0 + 0.95, y0 + 1.03, 0.05, 0.09);
      for (const s of [-1, 1]) F.b(TR, u + s * 0.55 - 0.1, u + s * 0.55 + 0.1, y0 - 0.02, y0 + 2.02, 0, 0.14);
      F.b(TR, u - 0.82, u + 0.82, y0 + 1.95, y0 + 2.2, 0, 0.17); for (const s of [-1, 1]) F.b(TR, u + s * 0.73 - 0.09, u + s * 0.73 + 0.09, y0 + 1.75, y0 + 1.95, 0, 0.14);
      F.b(TR, u - 0.8, u + 0.8, y0 - 0.18, y0 - 0.02, 0, 0.24);
    }
    // black cornice on deep consoles
    F.b(TR, 0.02, UW, 17.4, 17.55, 0, 0.18); F.b(TR, 0.02, UW, 17.85, 18.2, -0.3, 0.62);
    for (let i = 0; i < 5; i++) { const u = 0.3 + i * 1.25; F.b(TR, u - 0.11, u + 0.11, 17.55, 17.85, 0, 0.52); F.b(TR, u - 0.09, u + 0.09, 17.15, 17.55, 0, 0.24); }
    tbox(YEL, UW - 0.001, UW + 0.04, HC, HW - 0.1, -dep, -1.6);

    // ---- white-painted brick strip, yellow chimney pier and downpipe between the two pubs
    tbox(WB, UW, 6.8, 8.4, HC, 0, 0.06); tbox(WB, UW, 6.8, HC, 12.8, -0.5, 0.06); tbox(WB, UW, 6.8, 4.2, 7.8, 0, 0.05);
    tbox(YEL, UW + 0.05, 6.75, 12.8, 18.4, -1.3, -0.15); F.b(LM, UW, 6.82, 18.4, 18.6, -1.36, -0.09);
    F.b(WH, 6.52, 6.66, 8.4, 12.8, 0.06, 0.18); F.b(WH, 6.52, 6.66, 12.8, 18.4, -0.15, -0.03); F.b(WH, 6.46, 6.72, 18.0, 18.4, -0.15, 0.04);

    // ---- centre: three-bay mahogany front
    { const a = 6.8, z = UE, bw = (z - a) / 3;
      F.b(MH, a, z, 0, 10.6, 0, 0.07);
      // ground: restaurant entrance with lit side windows and a flat dark-green fascia
      for (const k of [0, 2]) { const u = a + bw * (k + 0.5); F.b(PUB, u - 0.85, u + 0.85, 0.9, 3.0, 0.07, 0.09); for (const s of [-0.85, -0.28, 0.28, 0.85]) F.b(MH2, u + s - 0.04, u + s + 0.04, 0.9, 3.0, 0.09, 0.13); F.b(MH2, u - 0.85, u + 0.85, 0.2, 0.75, 0.07, 0.11); F.b(MH2, u - 0.85, u + 0.85, 2.3, 2.38, 0.09, 0.13); F.b(DK, u - 0.85, u + 0.85, 0.9, 1.35, 0.09, 0.1); }
      { const u = a + bw * 1.5; F.b(DK, u - 0.8, u + 0.8, 0.05, 3.0, 0.07, 0.08); for (const s of [-0.4, 0.4]) { F.b(MH, u + s - 0.35, u + s + 0.35, 0.1, 2.9, 0.08, 0.11); F.b(PUB, u + s - 0.22, u + s + 0.22, 1.2, 2.6, 0.11, 0.12); } }
      for (let k = 0; k <= 3; k++) { const u = a + bw * k; F.b(MH2, Math.max(a, u - 0.18), Math.min(z, u + 0.18), 0, 3.2, 0.07, 0.15); }
      F.b(GN, a, z, 3.2, 3.95, 0.07, 0.15); F.b(MH2, a, z, 3.95, 4.2, 0, 0.15);
      // floors 2 and 3: paired casements, recessed panels and pilasters
      for (const [y0, y1] of [[4.95, 6.85], [8.15, 10.15]]) for (let k = 0; k < 3; k++) { const u = a + bw * (k + 0.5);
        F.b(glass(0.45), u - 0.7, u + 0.7, y0, y1, 0.07, 0.09); F.b(MH2, u - 0.05, u + 0.05, y0, y1, 0.09, 0.14); F.b(MH2, u - 0.7, u + 0.7, y1 - 0.55, y1 - 0.48, 0.09, 0.13);
        for (const s of [-1, 1]) F.b(MH2, u + s * 0.75 - 0.07, u + s * 0.75 + 0.07, y0 - 0.05, y1 + 0.1, 0.07, 0.18);
        F.b(MH2, u - 0.85, u + 0.85, y1 + 0.05, y1 + 0.22, 0.07, 0.24); F.b(MH2, u - 0.85, u + 0.85, y0 - 0.17, y0 - 0.03, 0.07, 0.22); }
      for (const [y0, y1] of [[4.35, 4.65], [7.25, 7.8]]) for (let k = 0; k < 3; k++) { const u = a + bw * (k + 0.5); F.b(MH2, u - 0.8, u + 0.8, y0, y1, 0.07, 0.11); F.b(MH, u - 0.65, u + 0.65, y0 + 0.08, y1 - 0.08, 0.11, 0.13); }
      for (let k = 0; k <= 3; k++) { const u = a + bw * k, u0 = Math.max(a, u - 0.17), u1 = Math.min(z, u + 0.17); F.b(MH, u0, u1, 4.2, 10.45, 0.07, 0.22); F.b(MH2, u0, u1, 7.0, 7.2, 0.22, 0.27); F.b(MH2, u0, u1, 10.2, 10.45, 0.22, 0.28); }
      // blank frieze board, maroon brick parapet, eight gooseneck lamps
      F.b(MH2, a, z, 10.45, 10.65, 0, 0.3); F.b(TR, a, z, 10.65, HC - 0.05, 0, 0.14); F.b(MH, a + 0.12, z - 0.12, 10.72, HC - 0.12, 0.14, 0.15); F.b(TR, a + 0.2, z - 0.2, 10.8, HC - 0.2, 0.15, 0.16); F.b(MH2, a, z, HC - 0.05, HC + 0.1, 0, 0.3);
      tbox(MAR, a, z, HC + 0.1, 12.68, -0.35, 0.05); F.b(MH2, a, z, 12.68, 12.8, -0.4, 0.12);
      for (let i = 0; i < 8; i++) { const u = a + (z - a) * (i + 0.5) / 8; rod(IR, [u, 12.3, 0.05], [u, 12.62, 0.3], 0.022); rod(IR, [u, 12.62, 0.3], [u, 12.3, 0.55], 0.022);
        F.b(IR, u - 0.11, u + 0.11, 12.18, 12.3, 0.45, 0.67); F.b('@bulbs', u - 0.06, u + 0.06, 12.15, 12.18, 0.5, 0.62); } }
    // roof: iron railing at the front, then the glazed room set back, with a pale pitched roof
    F.b(IR, 6.85, UE, 13.72, 13.79, -0.35, -0.29); for (let u = 6.9; u < UE; u += 0.3) F.b(IR, u, u + 0.035, 12.8, 13.72, -0.34, -0.3);
    { const a = 6.9, z = UE - 0.02, df = -1.6, db = -12, ye = 15.6, yr = 17.6, dr = -5.2;
      F.b('@th_wk_roomlit', a, z, HC, ye, df, db);
      for (let i = 0; i <= 8; i++) { const u = a + (z - a) * i / 8; F.b(TR, u - 0.05, u + 0.05, HC, ye, df, df + 0.08); }
      for (const y of [13.0, 14.6, ye - 0.14]) F.b(TR, a, z, y, y + 0.14, df, df + 0.1);
      const ins = F.P(10.2, 15, dr), A = F.P(a, ye, df + 0.12), B = F.P(z, ye, df + 0.12), C = F.P(z, ye, db), D = F.P(a, ye, db), R0 = F.P(a, yr, dr), R1 = F.P(z, yr, dr);
      quad('@th_wk_pane', [A, B, R1, R0], ins); quad('@th_wk_pane', [D, C, R1, R0], ins); tri('@th_wk_pane', A, D, R0, ins); tri('@th_wk_pane', B, C, R1, ins);
      for (let i = 0; i <= 8; i++) { const u = a + (z - a) * i / 8; rod(TR, [u, ye + 0.04, df + 0.14], [u, yr + 0.04, dr], 0.035, 4); }
      rod(TR, [a, yr + 0.04, dr], [z, yr + 0.04, dr], 0.06, 4); }

    // ---- east: red brick with limestone trim
    { const a = UE, z = W - 0.02, c = (a + z) / 2, pit = (z - a - 0.5) / 3;
      // ground: a plain stone-framed shopfront and door
      F.b(LM, a, z, 0, 4.4, 0, 0.08); F.b(DK, a + 0.45, c + 1.0, 0.6, 3.4, 0.08, 0.09); F.b(PUB, a + 0.55, c + 0.9, 0.75, 3.25, 0.09, 0.1); F.b(DK, a + 0.55, c + 0.9, 0.75, 1.3, 0.1, 0.11);
      for (const u of [a + 0.55, a + 1.2, a + 1.9, a + 2.65, a + 3.35, c + 0.9]) F.b(TR, u - 0.05, u + 0.05, 0.6, 3.4, 0.1, 0.14); F.b(TR, a + 0.45, c + 1.0, 2.6, 2.68, 0.1, 0.13);
      F.b(TR, c + 1.4, z - 0.4, 0.05, 3.4, 0.08, 0.1); F.b(PUB, c + 1.55, z - 0.55, 1.3, 3.1, 0.1, 0.11);
      for (const u of [a, c + 1.05, z - 0.35]) F.b(LM, u, u + 0.33, 0, 3.6, 0.08, 0.15);
      F.b(LM, a, z, 3.6, 3.95, 0.08, 0.15); F.b(LM, a, z, 4.25, 4.5, 0, 0.15);
      for (let r = 0; r < 4; r++) {
        const y = 4.4 + 3.5 * r;
        for (let k = 0; k < 3; k++) {
          const u = a + 0.25 + pit * (k + 0.5);
          F.b(glass(0.28), u - 0.55, u + 0.55, y + 0.7, y + 2.9, 0, 0.05); F.b(TR, u - 0.55, u + 0.55, y + 1.8, y + 1.88, 0.05, 0.09); F.b(TR, u - 0.025, u + 0.025, y + 0.7, y + 1.8, 0.05, 0.08);
          for (const s of [-1, 1]) F.b(LM, u + s * 0.62 - 0.08, u + s * 0.62 + 0.08, y + 0.7, y + 2.9, 0, 0.12);
          F.b(LM, u - 0.76, u + 0.76, y + 2.9, y + 3.18, 0, 0.15); F.b(LM, u - 0.14, u + 0.14, y + 2.9, y + 3.3, 0.15, 0.2); F.b(LM, u - 0.76, u + 0.76, y + 0.52, y + 0.7, 0, 0.2);
          if (r === 1 || r === 3) for (const s of [-1, 1]) F.b(LM, u + s * 0.55 - 0.07, u + s * 0.55 + 0.07, y + 0.22, y + 0.52, 0, 0.16);
        }
        if (r) F.b(LM, a, z, y - 0.1, y + 0.14, 0, 0.17);
        for (let j = 0; j < 7; j++) { const yy = y + 0.14 + j * 0.47, w = j % 2 ? 0.24 : 0.4; F.b(LM, a, a + w, yy, yy + 0.38, 0, 0.07); F.b(LM, z - w, z, yy, yy + 0.38, 0, 0.07); }
      }
      // big black bracketed cornice
      F.b(LM, a, z, 18.4, 18.65, 0, 0.18); F.b(TR, a, z, 19.2, 19.45, 0, 0.14);
      F.b(TR, a, z, 19.9, 20.25, -0.3, 0.85); F.b(TR, a, z, 20.25, HE, -0.35, 0.7); F.b(TR, a, z, 19.45, 19.9, 0, 0.14);
      for (let i = 0; i < 6; i++) { const u = a + 0.22 + i * (z - a - 0.44) / 5; F.b(TR, u - 0.14, u + 0.14, 19.45, 19.9, 0.14, 0.7); F.b(TR, u - 0.12, u + 0.12, 18.9, 19.45, 0, 0.35); }
      // white-painted brick on the west flank above the centre roof
      tbox(WB, a - 0.04, a + 0.001, HC, HE - 0.3, -dep, 0); }

    // ---- blank green boards (a roof board on posts and one vertical blade) and three small tricolour flags
    F.b(GN, 10.4, 13.4, 13.0, 15.5, 0.1, 0.3); F.b(WH, 10.5, 13.3, 13.1, 13.16, 0.3, 0.31); F.b(WH, 10.5, 13.3, 15.34, 15.4, 0.3, 0.31); for (const u of [10.5, 13.24]) F.b(WH, u, u + 0.06, 13.16, 15.34, 0.3, 0.31);
    for (const u of [10.8, 13.0]) { F.b(IR, u - 0.05, u + 0.05, HC, 15.2, 0, 0.1); rod(IR, [u, 14.8, 0.05], [u, 14.8, -1.6], 0.04); }
    F.b(GN, 13.26, 13.52, 6.0, 12.0, 0.3, 0.9); for (const y of [6.3, 11.6]) F.b(IR, 13.35, 13.43, y, y + 0.08, 0, 0.3);
    for (const [u, y] of [[3.6, 8.9], [8.3, 7.4], [11.6, 4.9]]) { rod(IR, [u, y - 0.3, 0.1], [u + 0.15, y + 0.55, 1.0], 0.025);
      ['@th_wk_flg', WH, '@th_wk_flo'].forEach((key, k) => F.b(key, u + 0.18 + 0.3 * k, u + 0.48 + 0.3 * k, y - 0.15 - 0.06 * k, y + 0.45 - 0.06 * k, 0.96, 0.99)); }
    solid(l, l.height);
    light({ type: 'point', pos: F.P(2.8, 3.0, 1.2), color: 0xffd8a0, intensity: 50, distance: 8 });
    light({ type: 'point', pos: F.P(10.2, 3.0, 1.2), color: 0xffd8a0, intensity: 50, distance: 8 });
  }

  if (sIdx.length) {
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.name = 'theatre_signs';
    const sm = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, side: THREE.DoubleSide }); sm.name = 'theatre_signs';
    G.tod?.on((p) => { sm.color.setScalar(Math.max(p.glow?.signs ?? 1, 0.35 + 0.65 * Math.min(1, (p.sky?.gain ?? 0.3) / 1.9))); }, 'theatre signs');
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(sCol, 3)); g.setIndex(sIdx); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, sm); mesh.name = 'theatre_signs'; mesh.matrixAutoUpdate = false; group.add(mesh);
  }
}
