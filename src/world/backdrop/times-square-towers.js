// Upper stories above three existing Times Square podiums. Dimensions are metres in the lot's
// local footprint; y=0 starts at the roof of the modelled retail floors.
import { Color } from 'three';

const linear = (hex) => new Color(hex).toArray();
const glass = linear(0x426778),
  indigo = linear(0x233b55),
  silver = linear(0xa6b4ba);
const bronze = linear(0x383b40),
  limestone = linear(0xb6ac98),
  brick = linear(0x967354),
  stoneDuct = linear(0x8f8878);

export function buildTimesSquareTower(id, box, x0, x1, z0, z1, height) {
  if (id === 'lot36') buildEdison(box); // lot37 has no `tower` entry of its own; lot36's call (same podium roof height) carries it
  if (!['bertelsmann', 'astor', 'paramount', 'one_bryant', 'four_ts', 'three_ts', 'lot118', 'lot88', 'bush', 'lot54', 'tsq_hotel', 'marquis', 'bank_tower', 'seven_ts', 'twenty_ts', 'palace', 'fifteen_hundred', 'w_hotel', 'two_ts', 'voco', 'five_ts', 'equity', 'lot86', 'lot48', 'lot59', 'lot36', 'lot39', 'lot60'].includes(id)) return false;
  if (id === 'four_ts') z0 -= 10; // the podium lot starts at the drum; the shaft keeps the full original footprint
  if (id === 'three_ts') z1 += 10;
  const w = x1 - x0,
    d = z1 - z0,
    x = (x0 + x1) / 2,
    z = (z0 + z1) / 2;
  const facade =
    id === 'bertelsmann'
      ? { col: glass, style: 2, seed: 24, fH: 3.96, bW: 2.25, lit: 0.26 }
      : id === 'one_bryant'
        ? { col: glass, style: 2, seed: 81, fH: 3.9, bW: 2.0, lit: 0.22 }
      : id === 'four_ts' || id === 'three_ts'
        ? { col: indigo, style: 2, seed: id === 'four_ts' ? 44 : 33, fH: 3.9, bW: 2.1, lit: 0.22 }
      : id === 'lot88'
        ? { col: limestone, style: 0, seed: 88, fH: 3.9, bW: 2.4, lit: 0.18 }
      : id === 'lot118'
        ? { col: silver, style: 2, seed: 62, fH: 4.0, bW: 1.9, lit: 0.2 }
      : id === 'bank_tower'
        ? { col: linear(0x3c5a70), style: 2, seed: 15, fH: 4.4, bW: 1.8, lit: 0.2 }
      : id === 'seven_ts'
        ? { col: linear(0x1c3a3c), style: 2, seed: 7, fH: 3.9, bW: 1.7, lit: 0.2 }
      : id === 'twenty_ts'
        ? { col: linear(0x2f4c63), style: 2, seed: 20, fH: 3.6, bW: 1.6, lit: 0.2 }
      : id === 'palace'
        ? { col: linear(0x20394d), style: 2, seed: 68, fH: 3.6, bW: 1.5, lit: 0.2 }
      : id === 'fifteen_hundred'
        ? { col: linear(0x2a2320), style: 2, seed: 15, fH: 3.6, bW: 1.5, lit: 0.2 }
      : id === 'w_hotel'
        ? { col: linear(0x6a5636), style: 2, seed: 57, fH: 3.5, bW: 1.9, lit: 0.22 }
      : id === 'two_ts'
        ? { col: linear(0x211c1a), style: 2, seed: 2, fH: 3.5, bW: 1.5, lit: 0.18 }
      : id === 'voco'
        ? { col: linear(0x34444c), style: 2, seed: 47, fH: 3.3, bW: 1.7, lit: 0.2 }
      : id === 'five_ts'
        ? { col: linear(0x1b2f3d), style: 2, seed: 5, fH: 3.5, bW: 1.5, lit: 0.2 }
      : id === 'equity'
        ? { col: linear(0x6e685c), style: 0, seed: 146, fH: 3.4, bW: 2.2, lit: 0.2 }
      : id === 'lot86'
        ? { col: linear(0x2c4658), style: 2, seed: 86, fH: 3.3, bW: 1.7, lit: 0.2 }
      : id === 'lot48'
        ? { col: linear(0x5c3f3a), style: 0, seed: 48, fH: 3.9, bW: 2.0, lit: 0.2 }
      : id === 'lot59'
        ? { col: linear(0x34393e), style: 0, seed: 59, fH: 3.45, bW: 2.0, lit: 0.18 }
      : id === 'lot39'
        ? { col: linear(0x0c0d0f), style: 1, seed: 39, fH: 4.2, bW: 1.52, lit: 0.2 }
      : id === 'lot60'
        ? { col: linear(0x081114), style: 1, seed: 60, fH: 3.05, bW: 1.5, lit: 0.2 }
      : id === 'lot36'
        ? { col: linear(0x7b7568), style: 0, seed: 36, fH: 3.3, bW: 2.2, lit: 0.2 }
      : id === 'marquis'
        ? { col: linear(0x8d9296), style: 2, seed: 35, fH: 3.5, bW: 1.9, lit: 0.2 }
      : id === 'astor'
        ? { col: bronze, style: 2, seed: 48, fH: 3.85, bW: 1.75, lit: 0.19 }
        : { col: brick, style: 0, seed: 73, fH: 3.45, bW: 2.35, lit: 0.19 };
  const part = (cx, y, cz, sx, sy, sz, extra) => box({ ...facade, x: cx, y, z: cz, sx, sy, sz, ...extra });
  const trim = (cx, y, cz, sx, sy, sz, color, extra) =>
    part(cx, y, cz, sx, sy, sz, { style: 3, col: color, ...extra });
  // Projecting piers and broad floor lips survive at street distance. Fine window frames
  // and the glazed plane behind them are drawn by the facade shader.
  function fins(cx, cz, width, depth, top, spacing, color) {
    for (let offset = -width / 2 + spacing; offset < width / 2 - 0.8; offset += spacing)
      for (const side of [-1, 1]) trim(cx + offset, 0, cz + (side * depth) / 2, 0.44, top, 0.75, color);
  }
  if (id === 'one_bryant') {
    // Bank of America Tower: the shaft stands on the east ~50 m of the lot (the rest is the podium and theatre);
    // 288 m at the south end stepping to 258 m at the north, faceted corner, 366 m spire.
    const tw = Math.min(50, w), tx = x1 - tw / 2, zm = (z0 + z1) / 2;
    part(tx, 0, (zm + z1) / 2, tw, height, z1 - zm);
    part(tx, 0, (z0 + zm) / 2, tw, height - 30, zm - z0);
    trim(tx, height - 30.6, (z0 + zm) / 2, tw + 0.5, 0.8, zm - z0 + 0.5, silver);
    trim(x1 - 6, height - 18, z1 - 7, 14, 18, 14, silver, { taper: 0.55 });
    trim(tx - 6, height - 10, z0 + 8, tw * 0.55, 10, d * 0.4, silver, { taper: 0.6 });
    trim(x1 - 7, height, z1 - 9, 1.6, 78, 1.6, silver, { taper: 0.12 });
    trim(x1 - 7, height + 70, z1 - 9, 0.6, 8, 0.6, silver);
  } else if (id === 'four_ts') {
    // Condé Nast tower: 214 m roof, glass faces W and N, setback, four roof signs and the mast to 341 m.
    const roof = Math.min(height - 33, height), lower = roof * 0.68;
    part(x, 0, z, w, lower, d);
    part(x + w * 0.04, lower, z + d * 0.04, w * 0.86, roof - lower, d * 0.86);
    trim(x + w * 0.04, lower - 0.4, z + d * 0.04, w * 0.88, 0.8, d * 0.88, silver);
    const sx0 = x + w * 0.04, sz0 = z + d * 0.04, sw = w * 0.86, sd = d * 0.86;
    for (const sg of [-1, 1]) {
      trim(sx0 + sg * (sw / 2 - 1), roof, sz0 - sd / 4, 1.4, 18, 16, silver);
      trim(sx0 - sw / 4, roof, sz0 + sg * (sd / 2 - 1), 16, 18, 1.4, silver);
    }
    trim(sx0, roof, sz0, sw * 0.5, height - roof, sd * 0.5, silver, { taper: 0.5 });
    trim(sx0, height - 4, sz0, 2.4, 98, 2.4, silver, { taper: 0.25 });
  } else if (id === 'three_ts') {
    // 3 Times Square: 148 m roof, then a blue wedge crown to 169 m.
    const roof = Math.max(10, height - 21);
    part(x, 0, z, w, roof, d);
    trim(x, roof - 0.5, z, w + 0.5, 1, d + 0.5, silver);
    trim(x + w * 0.1, roof, z + d * 0.1, w * 0.7, height - roof, d * 0.8, indigo, { taper: 0.25 });
  } else if (id === 'lot88') {
    // Candler Building: 24x27 m tower flush with the 42nd St line, setbacks at the corners above storey 20,
    // cross-hip roof of green tiles and a flagpole (107 m to the roof tip).
    const cx = -105, cz = z0 - 3 + 13.5, green = linear(0x5d8a78);
    part(cx, 0, cz, 24, height - 25, 27);
    part(cx, height - 25, cz, 19, 16, 27);
    part(cx, height - 25, cz, 24, 16, 22);
    trim(cx, height - 9, cz, 16, 9, 19, green, { taper: 0.08 });
    trim(cx, height, cz, 0.4, 11, 0.4, silver);
  } else if (id === 'bush') {
    // Knickerbocker Hotel (copper mansard on the modelled brick shaft, urns) beside the Bush Tower:
    // a 15x27 m buff-brick shaft with octagon-ish setbacks, copper pavilion and finial, 132 m.
    const buff = linear(0xb59f79), copper = linear(0x5d8a78);
    trim(97, 0, 250, 34, 15.2, 54, copper, { taper: 0.78 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) trim(97 + sx * 16, 0, 250 + sz * 26, 1.2, 2.5, 1.2, limestone);
    const bx = x1 - 7.4, bz = z0 + 13.5, fb = { col: buff, style: 0, seed: 130, fH: 3.6, bW: 2.3, lit: 0.30 };
    const bp = (cx, y, cz, sx, sy, sz) => box({ ...fb, x: cx, y, z: cz, sx, sy, sz });
    bp(bx, 0, bz, 14.8, height - 28, 27);
    bp(bx, height - 28, bz, 12.8, 9, 23);
    bp(bx, height - 19, bz, 10.8, 9, 19);
    bp(bx, height - 10, bz, 8.8, 6, 15);
    trim(bx, height - 4, bz, 7, 4, 9, copper, { taper: 0.7 });
    trim(bx, height, bz, 0.3, 6, 0.3, silver);
  } else if (id === 'lot118') {
    // 620 Eighth Avenue: cruciform curtain-wall tower on the avenue side of its lot, rod-screen crown, mast to 319 m.
    const nx = x0 + 24, nz = z;
    const roof = height, cw = 48;
    part(nx, 0, nz, cw, roof, d > 60 ? 60 : d);
    part(nx, roof * 0.55, nz, cw + 6, roof * 0.45, d > 60 ? 54 : d - 8);
    trim(nx, roof, nz, cw * 0.9, 28, (d > 60 ? 60 : d) * 0.9, silver, { taper: 0.9 });
    trim(nx, roof + 24, nz, 1.6, 66, 1.6, silver, { taper: 0.15 });
  } else if (id === 'bertelsmann') {
    // Overlapping glass blades rise toward the open metal spine at the Broadway corner.
    const roof = height - 35,
      spineX = x0 + w * 0.16,
      spineZ = z1 - d * 0.2;
    part(x + w * 0.07, 0, z, w * 0.86, roof - 11, d * 0.87);
    part(x - w * 0.17, 0, z + d * 0.15, w * 0.54, roof, d * 0.57, { col: indigo });
    part(x + w * 0.19, 0, z + d * 0.39, w * 0.47, roof - 24, d * 0.18);
    fins(x - w * 0.17, z + d * 0.15, w * 0.54, d * 0.57, roof, 6.75, silver);
    for (let y = 15.84; y < roof - 25; y += 15.84)
      trim(x + w * 0.19, y, z + d * 0.39, w * 0.47 + 0.48, 0.62, d * 0.18 + 0.68, silver);
    const span = 6.4,
      half = span / 2,
      side = 1.0;
    for (const dx of [-half, half])
      for (const dz of [-half, half])
        trim(spineX + dx, 0, spineZ + dz, side, height - (dx + half) * 1.25, side, silver);
    for (let y = 0; y < height - 9; y += 5.8) {
      for (const dz of [-half, half]) trim(spineX, y, spineZ + dz, span, 0.48, side, silver);
      for (const dx of [-half, half]) trim(spineX + dx, y, spineZ, side, 0.48, span, silver);
    }
    for (let y = roof - 5; y + 6 < height - 7; y += 5.8) {
      const direction = Math.round((y - roof + 5) / 5.8) % 2 === 0 ? 1 : -1;
      trim(spineX - direction * half, y, spineZ + half, 0.48, Math.hypot(span, 5.8), 0.48, silver, {
        leanX: (direction * span) / 5.8
      });
    }
  } else if (id === 'astor') {
    // One Astor Plaza has a broad dark glazed face, pale service shafts and a crown of projecting fins.
    const roof = height - 13;
    part(x, 0, z, w * 0.85, roof, d * 0.86);
    fins(x, z, w * 0.85, d * 0.86, roof, 7.0, bronze);
    for (const edge of [-1, 1]) {
      // one stone-clad mechanical duct per E/W face, a quarter of the way in (the dark glass grid shows either side of it)
      trim(x + edge * (w * 0.425 + 0.35), 0, z + edge * 0.215 * d, 1.5, height - 3, d * 0.075, stoneDuct, { taper: 0.9 });
      for (let o = -d * 0.4; o < d * 0.4; o += 5.0) if (Math.abs(z + o - (z + edge * 0.215 * d)) > 2.5) trim(x + edge * (w * 0.425 + 0.2), 0, z + o, 0.7, roof, 0.45, bronze);
      for (const face of [-1, 1]) {
        trim(x + edge * w * 0.409, 0, z + face * d * 0.415, w * 0.032, height, d * 0.085, limestone, {
          taper: 0.65
        });
        trim(x + edge * w * 0.32, 0, z + face * d * 0.434, 0.85, roof + 4, 0.55, silver);
      }
    }
    part(x, roof - 25, z, w * 0.856, 2.8, d * 0.868, { col: indigo, style: 3 });
    trim(x, roof, z, w * 0.72, 3.0, d * 0.72, limestone);
  } else if (id === 'marquis') {
    // 51-storey hotel (175 m): two 11 m-deep guest slabs along 45th and 46th, grey precast with vertical stripes and deeply recessed
    // windows, an open slot between them (the atrium void) bridged by a truss block at the Broadway end, and a squat lit drum
    // over the Broadway-face marquee. The lot's own podium below is the modelled 8-9 storeys.
    const slab = 11, zc = [z0 + slab / 2, z1 - slab / 2], dark = linear(0x1d2228), pier = linear(0x9ea3a6);
    for (const cz of zc) {
      part(x, 0, cz, w, height, slab);
      for (let px = x0 + 1.2; px < x1 - 0.6; px += 2.4) for (const sg of [-1, 1]) trim(px, 0, cz + sg * (slab / 2 + 0.12), 0.5, height - 2, 0.3, pier);
      for (const sg of [-1, 1]) trim(x, height - 2.2, cz + sg * (slab / 2 + 0.1), w + 0.4, 1.0, 0.5, pier);
    }
    const gz = (z0 + z1) / 2, gd = z1 - z0 - 2 * slab;
    part(x1 - 15, height - 40, gz, 30, 11, gd + 0.4, { col: linear(0x757a7e), style: 3 });   // 112 ft truss bridging the wings
    for (let px = x1 - 29; px < x1 - 0.5; px += 4.8) trim(px, height - 40, gz, 0.5, 11, gd + 0.6, pier);
    part(x, 0, gz, w - 30, 3, gd, { col: dark, style: 3 });                                  // atrium roof glow
    trim(x1 - 5, 0, gz, 9, 14, 9, linear(0xc7b99a), { round: true });                        // the drum over the marquee
    trim(x1 - 5, 14, gz, 9.6, 1.0, 9.6, pier, { round: true });
  } else if (id === 'bank_tower') {
    // 1585 Broadway: glass curtain-wall shaft aligned with the 47th/48th St grid (the podium follows diagonal Broadway), set back
    // from the Broadway face; silver spandrel piers at the corners, a dark glazed band and notch strips, then a stepped crown
    // under a cut-off pyramid roof with backlit panels. A grilled mechanical band curves out over the Broadway face of the podium.
    const dark = linear(0x10161c), grille = linear(0x3a3f45), pale = linear(0x7f98a6);
    const cx = x - 5, hs = height - 30, sw = 58, sd = 53;
    part(cx, 0, z, sw, hs, sd);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) trim(cx + (sx * sw) / 2, 0, z + (sz * sd) / 2, 1.4, hs, 1.4, silver);
    for (const sg of [-1, 1]) {
      trim(cx, height * 0.62, z + sg * (sd / 2 + 0.1), 24, 3.6, 0.3, dark);
      for (const ex of [-1, 1]) trim(cx + ex * (sw / 2 - 4), hs - 19, z + sg * (sd / 2 + 0.1), 2, 18, 0.3, dark);
    }
    part(cx, hs, z, 52, 18, 47);
    part(cx, hs + 18, z, 46, 7, 41);
    trim(cx, hs + 17.6, z, 53, 0.8, 48, silver);
    trim(cx, height - 5, z, 46.4, 5, 41.4, silver, { taper: 0.6 });
    for (const sg of [-1, 1]) {
      trim(cx, hs + 19.5, z + sg * 20.8, 18, 4.5, 0.3, pale, { lit: 0.9 });
      trim(cx + sg * 23.1, hs + 19.5, z, 0.3, 4.5, 16, pale, { lit: 0.9 });
    }
    // Broadway face: x runs -70 (north) to -60 (south) along the lot's diagonal
    const yaw = Math.atan2(10, d), mx = x1 + 5 - 0.6, nrm = [Math.cos(yaw), -Math.sin(yaw)];
    for (const [off, hgt, y, c, ext] of [[0.9, 6.6, -7.2, grille, 0], [1.1, 0.8, -0.6, pale, 0.4]])
      trim(mx + nrm[0] * off, y, z + nrm[1] * off, 1.8 + off, hgt, d - 0.8 + ext, c, { yaw });
  } else if (id === 'seven_ts') {
    // Times Square Tower (48 storeys, 212 m roof): a sheer full-block prism with no setbacks, teal-green glass with grey spandrel
    // bands, a bronze exterior super-brace of long X diagonals on the 42nd/41st St faces, a 4-storey screen on Broadway, a flat grey
    // crown whose lower edge dips in a V at the south-east corner, and a roof plant screen (tip only 9 m above the roof, no spire).
    // The footprint is the whole lot: a 25.7 m block on the 7th Ave side plus a slab yawed to follow diagonal Broadway.
    const bronzeB = linear(0x2b2328), grey = linear(0x5a5e62), crownG = linear(0x474b4f), roofG = linear(0x40444a), darkS = linear(0x0e1216), pale = linear(0x7f98a6);
    const R = height - 9, W0 = 15.3, XM = 41.0, ZN = 220.2, ZS = 280.8, XS = 55.5;
    const yaw = Math.atan(0.238), cs = Math.cos(yaw), sn = Math.sin(yaw), hw = 8;
    const eX = (zz) => 0.238 * zz - 10.781 - 0.3;   // Broadway face line (the real kerb line less 0.3 m)
    const wcx = eX(250.5) - hw * cs, wcz = 250.5 + hw * sn;
    part(28.15, 0, 250.5, XM - W0, R, ZS - ZN);
    part(wcx, 0, wcz, hw * 2, R - 0.05, 56, { yaw });
    part((XM + XS - 0.2) / 2, 0, (277 + ZS) / 2, XS - 0.2 - XM, R - 0.1, ZS - 277);
    // outside skin on the Broadway face: centre of a box sitting on the face, o m out, along the face from zc
    const eT = (zc, y, len, sy, th, o, col, extra) => trim(eX(zc) + o * cs, y, zc - o * sn, th, sy, len, col, { yaw, ...extra });
    // spandrel bands every four storeys on the W and Broadway faces
    for (let y = 15.6; y < R - 2; y += 15.6) {
      trim(W0, y, 250.5, 0.7, 0.4, ZS - ZN + 0.4, grey);
      eT(250.5, y, 56, 0.4, 0.7, 0, grey);
    }
    // the super-brace: bronze X modules on the 42nd (N) and 41st (S) faces, struts at each junction; phased differently
    const xbrace = (zf, xa, xb, ncol, nrow, col) => {
      const rise = R / nrow, span = (xb - xa) / ncol;
      for (let r = 0; r < nrow; r++) {
        const y = r * rise;
        for (let c = 0; c < ncol; c++) {
          const x0c = xa + c * span, len = Math.hypot(span, rise);
          trim(x0c, y, zf, 0.6, len, 0.5, col, { leanX: span / rise });
          trim(x0c + span, y, zf, 0.6, len, 0.5, col, { leanX: -span / rise });
        }
        trim((xa + xb) / 2, y, zf, xb - xa, 0.5, 0.55, col);
      }
      trim((xa + xb) / 2, R - 0.5, zf, xb - xa, 0.5, 0.55, col);
    };
    xbrace(ZN, W0 + 0.3, XM, 3, 6, bronzeB);
    xbrace(ZS, W0 + 0.3, XS, 4, 5, bronzeB);
    // Broadway face: vertical ribs at the brace spacing and a bronze strut each 31 m (the diagonals there are not modelled)
    for (let zc = 228; zc < 278; zc += 9) eT(zc, 0, 0.6, R, 0.6, 0.05, bronzeB);
    for (let y = 31; y < R - 2; y += 31) eT(250.5, y, 56, 0.6, 0.8, 0.1, bronzeB);
    // the four-storey screen, projecting from the Broadway face high on the shaft
    const sy0 = 0.62 * height;
    eT(252, sy0, 12, 15, 0.7, 0.35, darkS);
    eT(252, sy0 + 1.5, 10, 12, 0.3, 0.8, pale, { lit: 0.9 });
    // flat grey crown: a skin hanging 9 m from the roof on every face, dipping in a V at the SE corner (23 m deep there)
    trim(W0, R - 9, 250.5, 0.7, 9, ZS - ZN + 0.7, crownG);
    trim(28.15, R - 9, ZN, XM - W0 + 0.7, 9, 0.7, crownG);
    trim((W0 + XS) / 2, R - 9, ZS, XS - W0 + 0.7, 9, 0.7, crownG);
    eT(250.5, R - 9, 56, 9, 0.7, 0, crownG);
    [23, 18.5, 14, 10.5].forEach((dp, k) => {
      eT(274.7 - k * 6, R - dp, 6, dp - 8.9, 0.8, 0, crownG);
      trim(XS - 3 - k * 6, R - dp, ZS, 6, dp - 8.9, 0.8, crownG);
    });
    // roof: dark slab, plant enclosure and equipment, a thin lattice mast; no spire
    trim(28.15, R, 250.5, XM - W0 - 0.4, 1, ZS - ZN - 0.4, darkS);
    trim(wcx, R, wcz, hw * 2 - 0.4, 0.95, 55.6, darkS, { yaw });
    trim((XM + XS) / 2, R, (277 + ZS) / 2, XS - XM - 0.6, 0.9, ZS - 277 - 0.4, darkS);
    trim(29, R + 1, 250.5, 18, 4, 50, crownG);
    trim(25, R + 5, 236, 6, 3.5, 6, roofG);
    trim(32, R + 5, 262, 7, 3, 6, roofG);
    trim(21, R + 1, 226, 0.8, 8, 0.8, roofG);
  } else if (id === 'twenty_ts') {
    // 20 Times Square (hotel, 42 storeys, 157 m roof): a black cantilever over the wraparound screen, a blue gridded shaft set back
    // ~5 m (7th Ave) and ~4 m (47th St) from the street faces, a dark balcony column on the 47th St face, a cream parapet crown that
    // steps up over the west half, and a plain roof plant. (The screen's rounded SW corner is not modelled: it is a square wrap.)
    const dark = linear(0x0c0f14), grey = linear(0x4a5258), balc = linear(0x0b0f14), rail = linear(0x8aa0ad), cream = linear(0xa8a08a), roofD = linear(0x0e1216), plant = linear(0x5a5e62);
    const R = height - 12, sx0 = x0 + 5, sz1 = z1 - 4, scx = (sx0 + x1) / 2, scz = (z0 + sz1) / 2;
    trim(x, -0.2, z, w + 0.4, 1.4, d + 0.4, dark);
    part(scx, 1.2, scz, x1 - sx0, R, sz1 - z0);
    for (let y = 14.4; y < R - 2; y += 14.4) {
      trim(sx0, y, scz, 0.5, 0.35, sz1 - z0 + 0.3, grey);
      trim(scx, y, sz1, x1 - sx0 + 0.3, 0.35, 0.5, grey);
      trim(x1, y, scz, 0.5, 0.35, sz1 - z0 + 0.3, grey);
    }
    // dark recessed balcony column on the 47th St face beside the SW corner, light railing ledges above
    const bx = sx0 + 9;
    trim(bx, 40, sz1 + 0.3, 9, 50, 1.2, balc);
    for (let y = 91, k = 0; k < 8 && y < R - 3; y += 3.6, k++) trim(bx, y, sz1 + 0.35, 9, 1.0, 1.2, rail);
    // crown: three storeys of cream parapet, higher over the west half
    trim(scx, R + 1.2, scz, x1 - sx0 + 0.4, 10.8, sz1 - z0 + 0.4, cream);
    trim(sx0 + 12, R + 12, scz, 20, 3, sz1 - z0 + 0.4, cream);
    // roof slab, plant enclosure, one thin mast
    trim(scx, R + 12, scz, x1 - sx0 - 0.8, 0.8, sz1 - z0 - 0.8, roofD);
    trim(x1 - 10, R + 12.8, scz, 14, 3.5, 10, plant);
    trim(x1 - 20, R + 12.8, z0 + 6, 0.7, 7, 0.7, plant);
  } else if (id === 'palace') {
    // 1568 Broadway (46-storey hotel tower over the raised theatre, 177 m): a sheer, flush, untapered blue-black glass shaft over the
    // full lot with dark vertical fins on the street faces, a louvred mechanical floor, a flat parapet, east-side roof plant, a
    // plain south-wall screen and three crown signs (positions of the screen and crown signs are inferred).
    const H = height, fin = linear(0x0a0e14), belt = linear(0x0c0f14), louv = linear(0x2a3036), parap = linear(0x1a2128), plant = linear(0x4a4e52);
    part(x, 0, z, w, H - 1, d);
    trim(x, -0.2, z, w + 0.4, 1.4, d + 0.4, belt);
    fins(x, z, w, d, H - 3, 4.0, fin);
    for (let o = -d / 2 + 4; o < d / 2 - 1; o += 4) trim(x0 - 0.1, 0, z + o, 0.75, H - 3, 0.44, fin);
    trim(x, H - 8, z, w - 0.8, 7, d - 0.8, louv);
    trim(x, H - 1.4, z, w + 0.4, 1.4, d + 0.4, parap);
    trim(x1 - 14, H, z, 22, 4.5, d - 10, plant);
    trim(x1 - 10, H + 4.5, z0 + 8, 0.6, 8, 0.6, plant);
    const lit = { style: 6, bW: 100 };
    box({ ...lit, col: [0.07, 0.1, 0.2], x: x0 + 22, y: 22, z: z1 + 0.3, sx: 14, sy: 20, sz: 0.4 });
    box({ ...lit, col: [0.9, 0.6, 0.4], x: x0 - 0.2, y: H - 6.5, z, sx: 0.4, sy: 4, sz: 16 });
    box({ ...lit, col: [0.9, 0.6, 0.4], x, y: H - 6.5, z: z0 - 0.2, sx: 16, sy: 4, sz: 0.4 });
    box({ ...lit, col: [0.9, 0.6, 0.4], x: x1 - 18, y: H - 6.5, z: z1 + 0.2, sx: 16, sy: 4, sz: 0.4 });
  } else if (id === 'fifteen_hundred') {
    // 1500 Broadway (33 storeys, 119.5 m): a flush, untapered near-black bronze glass slab over the whole block front with fine dark
    // mullion fins, a top mechanical floor of evenly spaced dark louvre recesses with no parapet or crown, and a curving ticker band
    // wrapping the north-west corner (setback depth, fin spacing, louvre pitch and screen sizes are inferred).
    const H = height, ins = 1.5, fin = linear(0x120e0c), belt = linear(0x0c0a09), louv = linear(0x050404), roofC = linear(0x1b1917), plant = linear(0x3a3c3e);
    const zA = z0 + ins, zB = z1 - ins, xE = x1 - ins, k = 0.238, yaw = Math.atan(k), cs = Math.cos(yaw), sn = Math.sin(yaw), hw = 8;
    const faceX = (zz) => x0 - 0.3 - k * (z1 - zz);   // the Broadway face line along the lot's diagonal
    const xW = faceX(zB), zc = (zA + zB) / 2, len = ((zB - zA) / 2 - 2 * hw * sn) * 2 / cs;
    part((xW + xE) / 2, 0, zc, xE - xW, H - 1, zB - zA);
    part(faceX(zc) + hw * cs, 0, zc - hw * sn, hw * 2, H - 1.05, len, { yaw });
    part((faceX(zA + 4) + xW) / 2 + 3, 0, zA + 3, xW - faceX(zA + 4) + 6, H - 1.1, 6);
    const eT = (zq, y, l, sy, th, o, col, extra) => trim(faceX(zq) + o * cs, y, zq - o * sn, th, sy, l, col, { yaw, ...extra });
    trim((xW + xE) / 2, -0.2, zc, xE - xW + 0.4, 2.2, zB - zA + 0.4, belt);
    eT(zc, -0.2, len + 0.4, 2.2, 0.7, 0.2, belt);
    // mullion fins: main block (N, S, E faces) and along the Broadway slab
    for (let o = xW + 3; o < xE - 0.8; o += 3) for (const zz of [zA, zB]) trim(o, 0, zz, 0.44, H - 4, 0.75, fin);
    for (let o = zA + 3; o < zB - 0.8; o += 3) trim(xE, 0, o, 0.75, H - 4, 0.44, fin);
    for (let q = zc - len / 2 * cs + 1.5; q < zc + len / 2 * cs - 0.8; q += 3) eT(q, 0, 0.44, H - 4, 0.6, 0.15, fin);
    // top mechanical floor: dark louvre recesses every third bay on each face, flat roof slab, one low plant block, no mast
    const ly = H - 4.2;
    for (let o = xW + 2.5; o < xE - 1.5; o += 4.5) for (const [zz, sd] of [[zA, -1], [zB, 1]]) trim(o, ly, zz + sd * 0.15, 2.4, 3.0, 0.3, louv);
    for (let o = zA + 2.5; o < zB - 1.5; o += 4.5) trim(xE + 0.15, ly, o, 0.3, 3.0, 2.4, louv);
    for (let q = zc - len / 2 * cs + 2.5; q < zc + len / 2 * cs - 1.5; q += 4.5) eT(q, ly, 2.4, 3.0, 0.3, 0.15, louv);
    trim((xW + xE) / 2, H - 1, zc, xE - xW - 0.4, 1.0, zB - zA - 0.4, roofC);
    trim(faceX(zc) + hw * cs, H - 1.05, zc - hw * sn, hw * 2 - 0.4, 1.0, len - 0.4, roofC, { yaw });
    trim(xE - 12, H, zc, 14, 3.5, 8, plant);
    // curving news ticker around the north-west corner, just above the setback: two yawed runs, dark blue field with a warm strip
    const lit = { style: 6, bW: 100 };
    box({ ...lit, col: [0.05, 0.08, 0.15], x: faceX(zA + 14) + 0.5 * cs, y: 1.5, z: zA + 14 - 0.5 * sn, sx: 0.4, sy: 4, sz: 24, yaw });
    box({ ...lit, col: [0.9, 0.6, 0.4], x: faceX(zA + 14) + 0.5 * cs - 0.1, y: 5.6, z: zA + 14 - 0.5 * sn, sx: 0.4, sy: 0.6, sz: 24, yaw });
    box({ ...lit, col: [0.05, 0.08, 0.15], x: faceX(zA) + 14, y: 1.5, z: zA - 0.25, sx: 18, sy: 4, sz: 0.4 });
    box({ ...lit, col: [0.9, 0.6, 0.4], x: faceX(zA) + 14, y: 5.6, z: zA - 0.35, sx: 18, sy: 0.6, sz: 0.4 });
  } else if (id === 'w_hotel') {
    // Corner hotel tower on Broadway (53 storeys, warm tan banded glass shaft): a near-black glazing slot up the east edge, two
    // setbacks, a roof pedestal carrying twin angled blue-violet screens, a tall narrow screen column on the east face and a stacked
    // screen wall at the street corner (setback depths, slot width and screen sizes are inferred; screens carry no lettering).
    const H = height, R = H - 16.6, fin = linear(0x4a3c26), slot = linear(0x161d24);
    part(x, 0, z, w, 96, d);
    part(x - 1.5, 96, z, w - 3, 20, d - 2);
    part(x - 3, 116, z, w - 7, R - 116, d - 5);
    trim(x - 3, R - 0.8, z, w - 7 + 0.5, 0.9, d - 5 + 0.5, linear(0x4a4034));
    fins(x, z, w, d, 94, 3.5, fin);
    for (const by of [21, 42, 63, 84]) trim(x, by, z, w + 0.5, 0.7, d + 0.5, fin);
    trim(x1 + 0.2, 0, z, 0.5, 96, 4, slot, { style: 3 });
    trim(x1 - 3 + 0.2, 96, z, 0.5, 20, 4, slot, { style: 3 });
    trim(x1 - 6.5 + 0.2, 116, z, 0.5, R - 116, 4, slot, { style: 3 });
    // roof pedestal and twin angled screens
    trim(x - 3, R, z, 7, 5, 4, linear(0x1a1a1c));
    const lit = { style: 6, bW: 100 };
    for (const sg of [-1, 1]) {
      box({ ...lit, col: [0.1, 0.18, 0.35], x: x - 3 + sg * 3, y: R + 4.5, z, sx: 0.5, sy: H - R - 4.5, sz: 8, yaw: sg * 0.6 });
      box({ ...lit, col: [0.45, 0.6, 0.9], x: x - 3 + sg * 3, y: R + 6, z, sx: 0.55, sy: 0.7, sz: 7.4, yaw: sg * 0.6 });
    }
    // tall narrow screen column up the east face with pale strips, and the stacked corner wall
    box({ ...lit, col: [0.06, 0.1, 0.22], x: x1 + 0.3, y: 6, z: z1 - 6, sx: 0.4, sy: 60, sz: 6 });
    for (const sy of [18, 33, 48, 63]) box({ ...lit, col: [0.4, 0.6, 0.9], x: x1 + 0.4, y: sy, z: z1 - 6, sx: 0.45, sy: 0.8, sz: 6.2 });
    for (const sg of [-1, 1]) box({ ...lit, col: [0.05, 0.1, 0.25], x: x1 + 0.2, y: 6, z: z1 - 4 + sg * 3.5, sx: 0.4, sy: 16, sz: 7, yaw: sg * 0.5 });
    box({ ...lit, col: [0.9, 0.6, 0.4], x: x1 + 0.45, y: 22, z: z1 - 4, sx: 0.45, sy: 1.0, sz: 14 });
  } else if (id === 'two_ts') {
    // Island hotel tower between 47th and 48th (about 94.5 m roof, height clamped here): a flush near-black bronze glass shaft
    // with fine dark mullion fins, shallow ledges and tiny pale-stone corner notches on the east face, a louvre band under a flat
    // roof slab with one low plant block, and a dark portrait screen above the sign stack and a narrow south-east corner strip (setbacks and screen sizes inferred).
    const H = Math.min(height, 94.5 - 33.3), fin = linear(0x0e0b0a), belt = linear(0x0a0807), ledge = linear(0x2a2420);
    const lime = linear(0x6a6354), roofC = linear(0x1a1816), plant = linear(0x34363a);
    part(x, 0, z, w, H - 1, d);
    trim(x, -0.2, z, w + 0.4, 1.4, d + 0.4, belt);
    fins(x, z, w, d, H - 3, 3.0, fin);
    for (let o = -d / 2 + 3; o < d / 2 - 0.8; o += 3) {
      trim(x1 + 0.1, 0, z + o, 0.75, H - 3, 0.44, fin);
      trim(x0 - 0.1, 0, z + o, 0.75, H - 3, 0.44, fin);
    }
    for (const ly of [0, 14, 38]) trim(x, ly, z, w + (ly ? 0.5 : 1.0), ly ? 0.6 : 0.8, d + (ly ? 0.5 : 1.0), ledge);
    for (let k = 0; k < 4; k++) trim(x1 + 0.25, 20 + 14 * k, z0 + 12 + 10 * k, 0.5, 3, 1.4, lime);
    trim(x, H - 6, z, w - 0.8, 5, d - 0.8, linear(0x15110f));
    trim(x, H - 1, z, w + 0.3, 1.0, d + 0.3, roofC);
    trim(x1 - 4, H, z + 10, 6, 3, 14, plant);
    const lit = { style: 6, bW: 100 };
    box({ ...lit, col: [0.05, 0.12, 0.2], x, y: 35, z: z1 + 0.35, sx: 12, sy: 17, sz: 0.4 });
    box({ ...lit, col: [0.35, 0.5, 0.8], x, y: 34.4, z: z1 + 0.45, sx: 12, sy: 0.6, sz: 0.4 });
    box({ ...lit, col: [0.5, 0.15, 0.15], x: x1 + 0.3, y: 2, z: z1 - 2, sx: 0.4, sy: 30, sz: 3 });
    box({ ...lit, col: [0.85, 0.8, 0.78], x: x1 + 0.4, y: 2, z: z1 - 2, sx: 0.45, sy: 30, sz: 0.5 });
  } else if (id === 'voco') {
    // Seventh Ave / W 48th hotel tower (32 storeys, about 104.6 m roof, height clamped here): a plain blue-grey glass window-wall slab with
    // faint floor-group ledges, blank grey panel lot-line walls on the east and south faces (inferred), a dark plant belt under a flat roof slab
    // with two low plant blocks, and a cantilevered top-floor balcony with a glass rail and a plain unlettered lit bar on the avenue face.
    const H = Math.min(height, 104.6 - 26.3), spandrel = linear(0x1c2226), grey = linear(0x5a5e60), cap = linear(0x181c1f);
    const plant = linear(0x3a3e41), rail = linear(0x8a9aa2);
    part(x, 0, z, w, H - 1, d);
    trim(x, -0.2, z, w + 0.4, 1.4, d + 0.4, spandrel);
    trim(x1 + 0.1, 0, z, 0.5, H - 2, d, grey);
    trim(x, 0, z1 + 0.1, w, H - 2, 0.5, grey);
    for (let y = 3.3 * 4; y < H - 6; y += 3.3 * 4) trim(x, y, z, w + 0.3, 0.3, d + 0.3, spandrel);
    trim(x, H - 7, z, w - 0.6, 5, d - 0.6, linear(0x252a2e));
    trim(x, H - 1, z, w + 0.3, 1.0, d + 0.3, cap);
    trim(x1 - 6, H, z0 + 8, 8, 3, 8, plant);
    trim(x0 + 6, H, z1 - 6, 5, 2, 5, plant);
    trim(x0 - 1.2, H - 12, z0 + 8, 2.4, 0.5, 14, rail);
    trim(x0 - 1.2, H - 11.6, z0 + 8, 0.2, 1.1, 14, rail);
    box({ style: 6, bW: 100, col: [0.1, 0.14, 0.2], x: x0 - 0.3, y: H - 8, z: z + 4, sx: 0.4, sy: 3, sz: 10 });
  } else if (id === 'five_ts') {
    // Seventh Ave / W 41st-42nd office tower (38 storeys, 575 ft ~ 175 m): a reflective blue-grey glass slab on an L-shaped lot, the south
    // end narrower than the north, a sheer upper block stepped in on the north and east faces with its north-east corner cut on the
    // diagonal, silver louvre bands stepping down the east and north faces, a dark recessed stripe on the east face, a tall unlettered lit
    // sign column at the north-east corner, lit cornice lines on the north and south faces and a flat plant roof (details inferred from one photo).
    const H = Math.min(height, 175 - 33.3), Hb = H * 0.55;
    const xw = x1 - 46, xs = x1 - 38, zs = z1 - 14, ux = x1 - 4, uz = z0 + 3, ch = 6;
    const louvre = linear(0x70808a), recess = linear(0x0c1218), cap = linear(0x151b20), plant = linear(0x34383c), dark = linear(0x0a0a0c);
    const cxn = (xw + x1) / 2, cxs = (xs + x1) / 2;
    part(cxn, 0, (z0 + zs) / 2, x1 - xw, Hb, zs - z0 + 0.1);
    part(cxs, 0, (zs + z1) / 2, x1 - xs, Hb, z1 - zs);
    trim(cxn, -0.2, (z0 + zs) / 2, x1 - xw + 0.4, 1.4, zs - z0 + 0.4, recess);
    trim(cxs, -0.2, (zs + z1) / 2, x1 - xs + 0.4, 1.4, z1 - zs + 0.4, recess);
    // upper sheer block: stepped in 3 m on the north face and 4 m on the east face, north-east corner cut on the diagonal
    const upper = [
      [(xw + ux - ch) / 2, (uz + zs) / 2, ux - ch - xw, zs - uz + 0.1],
      [(ux - ch + ux) / 2, (uz + ch + zs) / 2, ch, zs - uz - ch + 0.1],
      [(xs + ux) / 2, (zs + z1) / 2, ux - xs, z1 - zs]
    ];
    for (const [cx, cz, sx, sz] of upper) part(cx, Hb, cz, sx, H - 1 - Hb, sz);
    part(ux - ch / 2, Hb, uz + ch / 2, 0.8, H - 1 - Hb, ch * Math.SQRT2, { yaw: -Math.PI / 4 });
    for (const [cx, cz, sx, sz] of upper) trim(cx, Hb - 0.5, cz, sx + 0.5, 0.6, sz + 0.5, louvre);
    // silver louvre slice: floor-group bands stepping down the east and north faces
    for (let k = 0; k < 6; k++) {
      const y = 3.3 + 13.2 * k;
      trim(x1 + 0.12, y, z0 + 10 + 6 * k, 0.3, 1.3, 16, louvre);
      trim(xw + 6 + 5 * k, y + 6.6, z0 - 0.12, 14, 1.3, 0.3, louvre);
    }
    trim(x1 + 0.14, 0, zs + 1, 0.3, Hb, 2, recess);
    // roof: parapet, plant blocks, mast
    for (const [cx, cz, sx, sz] of upper) trim(cx, H - 1, cz, sx + 0.3, 1.0, sz + 0.3, cap);
    trim(ux - ch / 2, H - 1, uz + ch / 2, 0.8, 1.0, ch * Math.SQRT2, cap, { yaw: -Math.PI / 4 });
    trim(ux - 8, H, uz + 12, 14, 6, 18, plant);
    trim(xw + 10, H, zs - 8, 8, 3, 8, plant);
    trim(xw + 24, H, zs - 4, 0.5, 14, 0.5, plant);
    const lit = { style: 6, bW: 100 };
    // cornice lines on the north and south faces
    box({ ...lit, col: [0.45, 0.4, 0.28], x: cxn, y: Hb - 0.2, z: z0 - 0.15, sx: x1 - xw, sy: 0.5, sz: 0.3 });
    box({ ...lit, col: [0.45, 0.4, 0.28], x: (xw + ux - ch) / 2, y: H - 3, z: uz - 0.15, sx: ux - ch - xw, sy: 0.5, sz: 0.3 });
    for (const ly of [Hb * 0.5, Hb - 0.2, H - 3]) box({ ...lit, col: [0.45, 0.4, 0.28], x: cxs, y: ly, z: z1 + 0.15, sx: x1 - xs, sy: 0.5, sz: 0.3 });
    // north-east corner sign column: dark frame, plain dim red-orange bar, pale rungs (no lettering)
    const sxc = x1 + 0.8, szc = z0 + 2;
    trim(sxc, -0.5, szc, 1.8, 70, 3.4, dark);
    box({ ...lit, col: [0.45, 0.12, 0.1], x: sxc + 0.95, y: 1, z: szc, sx: 0.2, sy: 66, sz: 2.2 });
    for (let k = 0; k < 4; k++) box({ ...lit, col: [0.85, 0.8, 0.78], x: sxc + 1.0, y: 6 + k * 16, z: szc, sx: 0.2, sy: 0.6, sz: 2.4 });
    box({ ...lit, col: [0.4, 0.1, 0.1], x: ux - 6, y: H + 0.5, z: uz + 8, sx: 6, sy: 1.6, sz: 0.4 });
  } else if (id === 'equity') {
    // Broadway / W 46th office block (about 17 storeys, roof ~57 m, height clamped here): warm buff-grey brick with regular punched windows,
    // limestone quoin piers at the corners, a limestone belt course and heavy cornice, the crown stepped back 3 m on the 46th St (south) face
    // and 1.5 m on the west face, and a flat roof with dark plant blocks and a tank (setbacks and storey count inferred from one up-angle photo).
    const H = Math.min(height, 57 - 43.8), Hb = H * 0.55, lime = linear(0x7a7466), dark = linear(0x2a2c2e);
    const cx2 = x + 0.75, cz2 = z - 1.5; // crown centre after the setbacks
    const w2 = w - 1.5, d2 = d - 3;
    part(x, 0, z, w, Hb, d);
    part(cx2, Hb, cz2, w2, H - 1 - Hb, d2);
    trim(x, -0.2, z, w + 0.4, 1.0, d + 0.4, dark);
    trim(x, 1.6, z, w + 0.5, 0.6, d + 0.5, lime);
    trim(x, Hb - 0.5, z, w + 0.5, 0.8, d + 0.5, lime);
    trim(cx2, H - 1.4, cz2, w2 + 0.6, 1.0, d2 + 0.6, lime);
    trim(cx2, H - 0.4, cz2, w2 + 0.3, 1.0, d2 + 0.3, linear(0x5c574d));
    for (const [px, pz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) trim(px, 0, pz, 0.9, Hb, 0.9, lime);
    for (const [px, pz] of [[cx2 - w2 / 2, cz2 - d2 / 2], [cx2 + w2 / 2, cz2 - d2 / 2], [cx2 - w2 / 2, cz2 + d2 / 2], [cx2 + w2 / 2, cz2 + d2 / 2]])
      trim(px, Hb, pz, 0.9, H - 1 - Hb, 0.9, lime);
    trim(x1 - 8, H, z0 + 6, 6, 2.5, 6, dark);
    trim(x0 + 8, H, z1 - 9, 4, 1.8, 4, dark);
    trim(x + 2, H, z - 2, 2.6, 3.2, 2.6, dark, { round: true });
  } else if (id === 'lot48') {
    // Sixth Ave / W 45th-46th St granite tower (50 storeys, roof ~211 m; the lot's own height is ignored and the shaft built to the real roof):
    // polished reddish-pink granite with punched windows, three setbacks on the Sixth Ave and street faces, a dark glass slot up the avenue face
    // and a stepped crown. Tier heights and setback depths are inferred from one photo; all surfaces are plain, no lettering.
    const H = 211 - 29.8, gran = linear(0x6a4a44), ledge = linear(0x7a5a52), slot = linear(0x1f2a33), dark = linear(0x2a2220);
    part(x, 0, z, w, 50, d);
    part(x - 1.5, 50, z, w - 3, 55, d - 6);
    part(x - 3, 105, z, w - 6, 45, d - 12);
    part(x - 3, 150, z, w - 10, 22, d - 18);
    trim(x - 3, 172, z, w - 14, H - 172, d - 22, gran, { taper: 0.35 });
    trim(x, 49.6, z, w + 0.5, 0.8, d + 0.5, ledge);
    trim(x - 1.5, 104.6, z, w - 2.5, 0.8, d - 5.5, ledge);
    trim(x - 3, 149.6, z, w - 5.5, 0.8, d - 11.5, ledge);
    trim(x - 3, 171.6, z, w - 9.5, 0.8, d - 17.5, ledge);
    trim(x, -0.2, z, w + 0.4, 1.2, d + 0.4, dark);
    for (const [ex, y0, h] of [[x1 - 3, 50, 55], [x1 - 6, 105, 45], [x1 - 8, 150, 22]]) trim(ex, y0, z, 0.5, h, 5, slot);
    for (const [px, pz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) trim(px, 0, pz, 0.9, 50, 0.9, gran);
    trim(x - 3, 172, z, 4, 8, 4, dark);
  } else if (id === 'lot59') {
    // Sixth Ave / W 44th-45th St dark slate slab (40 storeys, roof ~156 m; the lot's own height is ignored and the shaft built to the real roof):
    // flat dark-grey panel with small punched windows, glazed full-height corner bays (chamfers approximated by square glass corners),
    // sparse floor belts and a flat roof with two low plant blocks. Plan widened to the real ~61 m avenue frontage. Plain surfaces, no lettering.
    const H = 155.8 - 36.8, W = w + 8, D = d + 9.2, hw = W / 2, hd = D / 2;
    const belt = linear(0x2a2e32), cap = linear(0x1c2023), glassC = linear(0x1f2a35), plant = linear(0x3a3e42), over = linear(0x2c3034);
    part(x, 0, z, W, H - 1.5, D - 6);
    part(x, 0, z, W - 6, H - 1.5, D);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) trim(x + sx * (hw - 1.5), 0, z + sz * (hd - 1.5), 3.1, H - 1.5, 3.1, glassC);
    for (let y = 3.45 * 6; y < H - 6; y += 3.45 * 6) trim(x, y, z, W + 0.3, 0.3, D + 0.3, belt);
    trim(x, -0.2, z, W + 0.4, 1.2, D + 0.4, linear(0x1c1f22));
    trim(x, H - 1.5, z, W + 0.4, 1.5, D + 0.4, cap);
    trim(x0 + 2, H, z - 4, 9, 3.5, 12, plant);
    trim(x + 4, H, z + 4, 7, 2.5, 8, over);
  } else if (id === 'lot39') {
    // 1185 Avenue of the Americas, Sixth Ave / W 46th-47th St (42 storeys, roof ~177 m; the lot's own 52.6 m is ignored and the shaft built to the real
    // roof): a plain dark bronze-glass slab wrapped in pale full-height stone piers with wider corner piers, a dark two-floor plant band under a notched
    // parapet, and a recessed dark glass base. Plan widened to the real ~61 m avenue frontage. Piers, band and crown are inferred from two photos; no lettering.
    const H = 177 - 36.8, W = w + 9.7, D = d + 9.7, hw = W / 2, hd = D / 2, yg = -36.8;
    const pier = linear(0x66645e), band = linear(0x14181b), cap = linear(0x23282c), plant = linear(0x3a3e41);
    part(x, 0, z, W, H - 2, D);
    part(x, yg, z, W + 0.4, 36.8, D + 0.4); // skin over the lot's brick podium (world y 0..36.8)
    trim(x, H - 9, z, W + 0.3, 7, D + 0.3, band);
    trim(x, H - 2, z, W + 0.4, 2, D + 0.4, cap);
    trim(x, yg, z, W + 0.8, 3.8, D + 0.8, band); // lobby and shop base
    const top = H - 2 - yg;
    for (let o = -hw + 6.1; o < hw - 3.2; o += 6.1) for (const sg of [-1, 1]) trim(x + o, yg, z + sg * (hd + 0.25), 0.9, top, 0.5, pier);
    for (let o = -hd + 6.1; o < hd - 3.2; o += 6.1) for (const sg of [-1, 1]) trim(x + sg * (hw + 0.25), yg, z + o, 0.5, top, 0.9, pier);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) trim(x + sx * (hw - 0.8), yg, z + sz * (hd - 0.8), 1.8, top, 1.8, pier);
    for (const sg of [-1, 1]) for (let o = -hw + 3.1; o < hw - 2; o += 6.1) trim(x + o, H - 4, z + sg * (hd + 0.5), 0.9, 2, 0.7, pier); // notched pier stubs at the crown
    trim(x - 6, H, z - 4, 20, 4, 14, plant);
    trim(x + 8, H, z + 12, 5, 2.2, 6, plant);
  } else if (id === 'lot60') {
    // W 44th-45th St dark glass tower on a stone base, between Seventh and Sixth Ave (48 storeys, roof ~147 m; the lot's own 63.8 m is ignored and the
    // shaft built to the real roof): near-black blue-green glass slab with a fine mullion grid, a pale tan stone base of seven storeys with a glazed
    // step above it, a dark vertical recess up the street face and a flat roof with one crown step on the north half. Inferred from photos; no lettering.
    const H = 147 - 29.8, W = w + 4, D = d + 6, hd = D / 2, ys = -29.8, yg = -0.4;
    const stone = linear(0x68655f), stoneL = linear(0x7a7872), band = linear(0x05090a), jamb = linear(0x0b1214), cap = linear(0x1c2528), plant = linear(0x2d3436);
    const rx = x - W * 0.25, rw = 2.6, rd = 3, rTop = H - 20, zf = z + hd;
    const xl = x - W / 2, xr = x + W / 2, a0 = rx - rw / 2, a1 = rx + rw / 2;
    part((xl + a0) / 2, yg, z + D * 0.25, a0 - xl, H - 1.5 - yg, D * 0.5); // south half to full height, either side of the recess
    part((a1 + xr) / 2, yg, z + D * 0.25, xr - a1, H - 1.5 - yg, D * 0.5);
    part(rx, yg, z + D * 0.25, rw, 4 - yg, D * 0.5); // recess starts above the base
    part(rx, 4, z + (hd - rd) / 2, rw, rTop - 4, hd - rd);
    part(rx, rTop, z + D * 0.25, rw, H - 1.5 - rTop, D * 0.5);
    part(x, yg, z - D * 0.25, W, H - 12 - yg, D * 0.5); // north half stops a few floors lower
    // stone base wraps the lot's own pale podium (lot x 96..140.29, z -31..31, roof 30.2 m): storeys 2-8, over the shopfront storey
    const lx = (96 + 140.289) / 2, yb = ys + 4.8;
    part(lx, yb, 0, 45.1, 25.9, 62.8, { style: 0, col: stone, fH: 3.5, bW: 3.1, seed: 61 });
    trim(lx, yb - 0.3, 0, 45.7, 0.6, 63.4, stoneL);
    trim(lx, yb + 25.6, 0, 45.7, 0.8, 63.4, stoneL);
    trim(rx, 4, zf - rd + 0.06, rw, rTop - 4, 0.12, band); // recess back wall
    for (const sg of [-1, 1]) trim(rx + sg * (rw / 2 - 0.06), 4, zf - rd / 2, 0.12, rTop - 4, rd, jamb);
    trim(x, H - 1.5, z + D * 0.25, W + 0.4, 1.5, D * 0.5 + 0.4, cap);
    trim(x, H - 12 - 0.3, z - D * 0.25, W + 0.4, 1.2, D * 0.5 + 0.4, cap);
    trim(x - 4, H - 1.5, z + 4, 12, 4, 10, plant);
  } else if (id === 'lot36') {
    // Hotel on W 46th St (19 storeys, roof ~62 m; the lot's own 79 m height is ignored and the tower clamped to the real roof): grey-buff brick
    // and stone on an H-plan 46x30.6 m site with light courts in the west and east ends, setbacks at the 12th/14th/16th storeys on the north and
    // south faces, a verdigris mansard over the outer bays and a hip over the centre pavilion. Position inside the lot is approximate. Plain surfaces.
    const H = Math.min(height, 62 - 29.8);
    const lime = linear(0x6f695b), cop = linear(0x2f5448), dark = linear(0x2a2c2e);
    const PW = 46, PD = 30.6, px0 = x1 - PW, pz0 = z1 - PD, pcx = x1 - PW / 2;
    const ey = (v) => Math.min(H, v);
    // seg: x range (offsets from px0), insets from the north / south faces, optional light-court side at an end bay
    const seg = (xa, xb, nIn, sIn, y0, y1, court) => {
      const a = px0 + xa, b = px0 + xb, za = pz0 + nIn, zb = z1 - sIn, h = ey(y1) - y0;
      if (h <= 0) return;
      if (!court) return part((a + b) / 2, y0, (za + zb) / 2, b - a, h, zb - za);
      const sp = court === 'w' ? [a + 6, b] : [a, b - 6];
      part((a + b) / 2, y0, (za + za + 10.5) / 2, b - a, h, 10.5);
      part((a + b) / 2, y0, (zb + zb - 10.5) / 2, b - a, h, 10.5);
      part((sp[0] + sp[1]) / 2, y0, (za + zb) / 2, sp[1] - sp[0], h, zb - za);
    };
    const cornice = (xa, xb, nIn, sIn, y) => {
      if (y > H) return;
      trim(px0 + (xa + xb) / 2, y - 0.5, (pz0 + nIn + z1 - sIn) / 2, xb - xa + 0.5, 1.0, z1 - sIn - pz0 - nIn + 0.5, lime);
    };
    const E = 7.7, O = (PW - 15.3) / 2, M0 = O, M1 = PW - O;
    // tier A, storeys 10-11: full H-plan
    seg(0, E, 0, 0, 0, 8, 'w'); seg(E, PW - E, 0, 0, 0, 8); seg(PW - E, PW, 0, 0, 0, 8, 'e');
    // tier B, storeys 12-13: centre bays pulled back on the south face
    seg(0, E, 0, 0, 8, 14.5, 'w'); seg(E, PW - E, 0, 2, 8, 14.5); seg(PW - E, PW, 0, 0, 8, 14.5, 'e');
    cornice(0, E, 0, 0, 14.5); cornice(E, PW - E, 0, 2, 14.5); cornice(PW - E, PW, 0, 0, 14.5);
    // tier C, storeys 14-15: all bays set back, centre further
    seg(0, E, 2, 2, 14.5, 21); seg(E, PW - E, 3.2, 3.2, 14.5, 21); seg(PW - E, PW, 2, 2, 14.5, 21);
    cornice(0, E, 2, 2, 21); cornice(E, PW - E, 3.2, 3.2, 21);  cornice(PW - E, PW, 2, 2, 21);
    // tier D, storeys 16-17: centre pavilion carries on, outer bays strongly recessed with stepped links
    seg(M0, M1, 3.2, 3.2, 21, 27.5);
    for (const [a, b] of [[0, M0], [M1, PW]]) seg(a, b, 5, 5, 21, 27.5);
    for (const [a, b] of [[M0 - 3, M0], [M1, M1 + 3]]) seg(a, b, 4.1, 4.1, 21, 27.5);
    cornice(M0, M1, 3.2, 3.2, 27.5); cornice(0, M0 - 3, 5, 5, 27.5); cornice(M1 + 3, PW, 5, 5, 27.5);
    // roof: verdigris mansards over the outer bays, hip over the centre pavilion, dormers
    for (const [a, b] of [[0, M0 - 3], [M1 + 3, PW]]) trim(px0 + (a + b) / 2, 27.5, (pz0 + z1) / 2, b - a - 0.4, ey(31) - 27.5, PD - 10.4, cop, { taper: 0.15 });
    trim(pcx, 27.5, (pz0 + z1) / 2, M1 - M0 - 0.4, H - 27.5, PD - 6.8, cop, { taper: 0.35 });
    for (const off of [2.2, 6.9, 11.0, PW - 11.0, PW - 6.9, PW - 2.2])
      for (const sg of [-1, 1]) part(px0 + off, 27.6, sg < 0 ? pz0 + 5.1 : z1 - 5.1, 1.2, 1.7, 1.0);
    // plinth, setback balustrades, quoin piers on the full-height corners, rooftop plant on the spare podium roof
    trim(pcx, -0.2, (pz0 + z1) / 2, PW + 0.4, 0.8, PD + 0.4, dark);
    for (const [a, b, y, n] of [[E, PW - E, 14.5, 2], [E, PW - E, 21, 3.2]]) trim(px0 + (a + b) / 2, y + 0.5, z1 - n - 0.3, b - a, 0.6, 0.3, lime);
    for (const cx of [px0 + 0.35, x1 - 0.35]) for (const cz of [pz0 + 0.35, z1 - 0.35]) trim(cx, 0, cz, 0.7, ey(14.5), 0.7, lime);
    trim(x0 + 3, 0, z0 + 6, 3, 2, 3, dark);
    trim(x0 + 3, 0, z0 + 16, 3, 2, 3, dark);
  } else if (id === 'lot86') {
    // W 42nd St hotel tower over the east part of the 42nd St entertainment complex (about 44 storeys, roof ~135 m, height clamped here): a plain
    // blue-grey glass slab with floor-group spandrel ledges, one step-in near the top, a dark plant belt under a flat roof slab with two low plant
    // blocks and a small tank. Facade, step-in and crown are inferred (no tower photo); no signage on the shaft.
    const H = Math.min(height, 135 - 33.6), Hl = H * 0.8, spandrel = linear(0x1c2226), cap = linear(0x181c1f), plant = linear(0x3a3e41);
    part(x, 0, z, w, Hl, d);
    part(x, Hl, z, w - 2, H - 1 - Hl, d - 2);
    trim(x, -0.2, z, w + 0.4, 1.4, d + 0.4, spandrel);
    for (let y = 3.3 * 6; y < Hl - 4; y += 3.3 * 6) trim(x, y, z, w + 0.3, 0.3, d + 0.3, spandrel);
    trim(x, Hl - 0.4, z, w + 0.5, 0.8, d + 0.5, spandrel);
    trim(x, H - 7, z, w - 2.6, 5, d - 2.6, linear(0x252a2e));
    trim(x, H - 1, z, w - 1.7, 1.0, d - 1.7, cap);
    trim(x1 - 8, H, z0 + 6, 8, 3, 7, plant);
    trim(x0 + 6, H, z1 - 6, 5, 2, 5, plant);
    trim(x + 2, H, z + 1, 3, 3.2, 3, plant, { round: true });
  } else if (id === 'lot54') {
    // 8th Ave hotel (27 storeys, gold-coloured Roman brick, about 96 m on the avenue): a 30 m-deep shaft along the avenue, a terracotta
    // cornice under a plain parapet, and a small roof tank. (Lot's brick podium below is the modelled retail floors.)
    const gold = linear(0xa08a66), terra = linear(0xc9a27a), cx = x0 + 15, sh = height;
    const fg = { col: gold, style: 0, seed: 54, fH: 3.55, bW: 2.6, lit: 0.22 };
    box({ ...fg, x: cx, y: 0, z, sx: 30, sy: sh, sz: d });
    trim(cx, sh - 1.4, z, 30.8, 1.0, d + 0.8, terra);
    trim(cx, sh - 0.4, z, 30.3, 1.2, d + 0.3, gold);
    trim(cx + 8, sh, z - 6, 6, 4, 8, silver);
    trim(cx - 6, sh, z + 8, 7, 1.6, 12, terra);
  } else if (id === 'tsq_hotel') {
    // Hotel at 8th Ave / 43rd St (15 storeys, tan brick over a two-storey limestone base): terracotta belt course, a projecting
    // terracotta loggia across the centre bays of the avenue face on the top three storeys, terracotta cornice.
    const tan = linear(0xb59a74), terra = linear(0xc9a27a), sh = height;
    box({ col: tan, style: 0, seed: 55, fH: 3.5, bW: 2.4, lit: 0.2, x, y: 0, z, sx: w, sy: sh, sz: d });
    trim(x, 22, z, w + 0.5, 0.9, d + 0.5, terra);
    trim(x0 - 0.5, sh - 11, z, 1.0, 10, Math.min(13, d - 2), terra);
    trim(x0 - 0.9, sh - 11.4, z, 1.8, 0.8, Math.min(13.6, d - 1.6), terra);
    trim(x, sh - 1.4, z, w + 0.9, 1.1, d + 0.9, terra);
    trim(x, sh - 0.4, z, w + 0.4, 1.0, d + 0.4, tan);
  } else {
    // Paramount's Broadway elevation climbs in steps to a four-faced clock and glass globe.
    const clockBase = height - 14;
    let bottom = 0;
    const tiers = [
      [0.35, 0.96, 0.97],
      [0.51, 0.9, 0.86],
      [0.65, 0.8, 0.73],
      [0.77, 0.66, 0.6],
      [0.87, 0.53, 0.49],
      [0.95, 0.4, 0.39],
      [1, 0.27, 0.3]
    ];
    for (const [fraction, sx, sz] of tiers) {
      const top = clockBase * fraction;
      part(x + w * 0.1 * (1 - sx), bottom, z, w * sx, top - bottom, d * sz);
      trim(x + w * 0.1 * (1 - sx), top - 0.52, z, w * sx + 0.35, 0.55, d * sz + 0.35, limestone);
      bottom = top;
    }
    part(x + w * 0.08, clockBase, z, 8, 7.0, 8, { col: limestone, style: 9 });
    trim(x + w * 0.08, clockBase + 7, z, 8.4, 3.2, 8.4, limestone, { taper: 0.3 });
    trim(x + w * 0.08, clockBase + 10.1, z, 4.1, 3.9, 4.1, silver, { round: true });
  }
  return true;
}


// Hotel Edison, 228 W 47th St (Krapp, 1931, 25-26 storeys, roof ~76 m): lot37, x -165.36..-99, z -190..-159, podium roof 29.8 above y=0.
// Called from the lot36 branch because lot37 has no tower entry. Cream brick piers on a stone base, stepped shoulders and a narrow flat crown.
// Setbacks and crown are inferred from photos; plain surfaces, no lettering or roof sign. Absolute x/z, y relative to the podium roof.
function buildEdison(box) {
  const fac = { col: linear(0xdcd0b2), style: 0, seed: 160, fH: 3.1, bW: 2.0, lit: 0.2 };
  const part = (cx, y, cz, sx, sy, sz) => box({ ...fac, x: cx, y, z: cz, sx, sy, sz });
  const trim = (cx, y, cz, sx, sy, sz, color) => box({ ...fac, style: 3, col: color, x: cx, y, z: cz, sx, sy, sz });
  const cap = linear(0xc4b99f), base = linear(0xc2ae8c), dark = linear(0x2a2c2e), pierC = linear(0xece3cd), HR = 76 - 29.8, yb = -25.2;
  const X0 = -165.36, X1 = -99, Z0 = -190, Z1 = -159;
  const tier = (xa, xb, za, zb, ya, yc) => {
    part((xa + xb) / 2, ya, (za + zb) / 2, xb - xa, yc - ya, zb - za);
    trim((xa + xb) / 2, yc - 0.8, (za + zb) / 2, xb - xa + 0.5, 0.8, zb - za + 0.5, cap);
    // stepped deco pier caps along the street frontage of each setback
    for (let px = xa + 2; px < xb - 1; px += 5.5) trim(px, yc, za + 0.9, 1.4, 2.4, 1.0, cap);
  };
  // full-width lower mass, then the tall slab at the west end stepping down eastward
  tier(X0 - 0.25, X1 + 0.25, Z0 - 0.25, Z1 + 0.25, yb, 14);
  tier(X0 + 1, -128, Z0 + 2, Z1 - 3, 14, 30);
  tier(X0 + 1, -139, Z0 + 3, Z1 - 5, 30, 40);
  tier(X0 + 1, -147, Z0 + 4, Z1 - 7, 40, HR);
  tier(-128, -116, Z0 + 2.5, Z1 - 4, 14, 24);
  tier(-116, -106, Z0 + 3, Z1 - 5, 14, 19);
  tier(-139, -128, Z0 + 3, Z1 - 4, 30, 35);
  // tan stone base, thin bronze cornice band above it, entrance canopy, plant block on the east shoulder
  trim((X0 + X1) / 2, yb, (Z0 + Z1) / 2, X1 - X0 + 0.7, 10.2, Z1 - Z0 + 0.7, base);
  trim((X0 + X1) / 2, -15.2, (Z0 + Z1) / 2 + 0.375, X1 - X0 + 1.5, 0.5, Z1 - Z0 + 0.75, dark);   // front face kept inside the base, clear of the modelled hotel front's windows
  trim(-132, -23, Z0 + 5, 14, 1, 3, dark);   // buried in the base: the modelled front has its own canopy (the box stays, so later draws do not shift)
  for (let px = X0 + 3; px < X1 - 2; px += 6) trim(px, -15, Z0 - 0.25, 1.0, 29, 0.5, pierC);
  trim(-111, 19, -176, 6, 3, 6, dark);
}
