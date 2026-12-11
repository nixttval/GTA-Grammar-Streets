// Grammar Streets: Brisbane from Brisbane Grammar School and Victoria Park down through Roma Street to the CBD
// and the river, built from real data (tools/brisbane: OpenStreetMap roads, buildings, parks and trees; AWS
// Terrain Tiles elevation). The data files are in public/data/brisbane and are loaded here, before the level exists.
//
// FRAME: local metres around Roma Street / Spring Hill (-27.4635, 153.0210): +X east, -Z north (so north is up on
// the map, as in the other levels), Y up and equal to height above sea level (AHD, roughly).
// Brisbane drives on the left.
//
// The ground is not flat: groundY(x, z) is the terrain (graded flat across every road), plus the raised footpaths
// (kerbs 15 cm high). surfaceAt(x, z) says what is underfoot: 'road', 'sidewalk', 'path', 'ballast', 'grass',
// 'water' or 'lot'.
import { ORIGIN, toLocal } from '../../../tools/brisbane/geo.mjs';
import { unpack, gunzip } from './pack.js';

const BASE = '/data/brisbane/';
const get = async (f, kind) => { const r = await fetch(BASE + f); if (!r.ok) throw new Error('missing map data ' + BASE + f + ' (run node tools/brisbane/build-map.mjs)'); return kind === 'json' ? r.json() : r.arrayBuffer(); };
// The three big binaries come packed (pack.js, tools/brisbane/pack-bins.mjs: 31.9 MB -> 8.9 MB on the wire, as the
// static host does not compress octet-stream); the raw .bin is the fallback for a checkout without the packed files.
const getPacked = async (packed, raw) => { try { const r = await fetch(BASE + packed); if (r.ok) return await unpack(await r.arrayBuffer()); } catch (e) { /* not packed: the raw file */ } const b = await get(raw);
  if (b.byteLength < 64 || new Uint8Array(b, 0, 1)[0] === 0x3c) throw new Error('map data ' + raw + ' and ' + packed + ' both unusable (got an HTML/short response; rebuild with node tools/brisbane/build-map.mjs)');
  return b; };
// The street field's two files start downloading (and the gzip inflating, off the main thread) now, with the rest, not
// after the ground repair's CPU work below; loadStreetField awaits them. null: the files are missing (optional).
const streetFiles = Promise.all([get('street.json', 'json'), get('street.bin').then(gunzip)]).catch(() => null);
const [meta, map, groundBuf, classBuf, surfBuf] = await Promise.all([get('ground.json', 'json'), get('map.json', 'json'), getPacked('ground.dp.gz', 'ground.bin'), getPacked('class.bin.gz', 'class.bin'), getPacked('surfaces.dp.gz', 'surfaces.bin')]);

// ---- the ground field (2 m) ---------------------------------------------------------------------------
const GQ = new Uint16Array(groundBuf), NX = meta.nx, NZ = meta.nz, C = meta.cell, X0 = meta.x0, Z0 = meta.z0;
const F = new Float32Array(GQ.length); for (let i = 0; i < GQ.length; i++) F[i] = GQ[i] * meta.scale + meta.base;

// ---- the ground under the towers ----------------------------------------------------------------------------------
// The elevation source (AWS Terrain Tiles, about 4 m here) is a surface model in the CBD: the towers are baked in as
// broad bumps, so the streets graded on it climbed 15-40% (Edward St from 25 to 59 m in 120 m, Queen St to 79 m) and
// left grass banks metres high between the footpaths and the shopfronts. Where tall buildings stand the field is
// replaced here, at load (everything that reads heights reads terrainY, so it all follows) by its morphological
// opening (min then max over a 102 m square: bumps narrower than that go, steps, cuttings and valleys stay exactly),
// box-blurred over about 25 m. The weight is the tallest building of 300 m² or more within about 40 m (10 m: none,
// 25 m: all). Nodes well below the opening (the rail cutting, the river bed, ponds) keep their own height; nodes up to
// 1 m below it are raised to it, so the shallow grade cuts of the old streets go too. Buildings' baked base / y0 / top
// and the ponds' levels follow their ground below.
// Measured (node, against ?dtm=0): 0.85 M of 2.14 M nodes lowered, 2.8 m on average (up to 57 m), 0.16 M raised (up
// to 1 m); the steepest 8 m of each at-grade road: over 30% on 190 roads before, 56 after; Edward St 66% -> 14%,
// George St 52% -> 17%, Ann St 44% -> 23%. Cost: about 1.2 s at load. Known loss: a real hilltop next to tall blocks
// is cut as well (Wickham Park by the Old Windmill: 59.6 -> 49.3 m).
// URL: ?dtm=0 off; ?dtmr=<nodes> the opening's half-width (25); ?dtmh=<h0>,<h1> the weight's heights (10,25).
// (Phase 2 integration; the honest fix is a bare-earth DEM in tools/brisbane/fetch-dem.mjs.)
const T_DTM = Date.now();
const F_DSM = (() => {
  if (typeof location !== 'undefined' && /[?&]dtm=0/.test(location.search)) return null;
  const n = NX * NZ, R = +(typeof location !== "undefined" && (/[?&]dtmr=(\d+)/.exec(location.search) || [])[1] || 25), floorY = meta.waterY + 1.5;
  // running min / max over a window of 2r + 1 along rows, then columns (van Herk / Gil-Werman: O(1) a node)
  // (same min / max, node for node: the block prefix / suffix scans without the modulo, the column pass 16 columns at
  // a time through small buffers so it does not stride the whole 8.5 MB field per element)
  function scan(line, g, h, L2, w, isMin) {
    for (let s = 0; s < L2; s += w) {
      const e = Math.min(s + w, L2); let m = line[s]; g[s] = m;
      if (isMin) for (let k = s + 1; k < e; k++) { const v = line[k]; m = m < v ? m : v; g[k] = m; }
      else for (let k = s + 1; k < e; k++) { const v = line[k]; m = m > v ? m : v; g[k] = m; }
      m = line[e - 1]; h[e - 1] = m;
      if (isMin) for (let k = e - 2; k >= s; k--) { const v = line[k]; m = m < v ? m : v; h[k] = m; }
      else for (let k = e - 2; k >= s; k--) { const v = line[k]; m = m > v ? m : v; h[k] = m; }
    }
  }
  function run(src, dst, r, isMin, alongX) {
    const w = 2 * r + 1, pad = isMin ? Infinity : -Infinity;
    if (alongX) {
      const L2 = NX + 2 * r, line = new Float32Array(L2), g = new Float32Array(L2), h = new Float32Array(L2);
      for (let l = 0; l < NZ; l++) {
        const o = l * NX;
        for (let k = 0; k < r; k++) line[k] = pad; for (let k = 0; k < NX; k++) line[k + r] = src[o + k]; for (let k = NX + r; k < L2; k++) line[k] = pad;
        scan(line, g, h, L2, w, isMin);
        if (isMin) for (let q = 0; q < NX; q++) { const a = h[q], b = g[q + 2 * r]; dst[o + q] = a < b ? a : b; }
        else for (let q = 0; q < NX; q++) { const a = h[q], b = g[q + 2 * r]; dst[o + q] = a > b ? a : b; }
      }
      return;
    }
    const B = 16, L2 = NZ + 2 * r, line = new Float32Array(L2 * B), g = new Float32Array(L2 * B), h = new Float32Array(L2 * B);
    const lc = new Float32Array(L2), gc = new Float32Array(L2), hc = new Float32Array(L2);
    for (let c0 = 0; c0 < NX; c0 += B) {
      const nb = Math.min(B, NX - c0);
      for (let k = 0; k < L2; k++) { const q = k - r, o = k * B; if (q < 0 || q >= NZ) for (let c = 0; c < nb; c++) line[o + c] = pad; else { const so = q * NX + c0; for (let c = 0; c < nb; c++) line[o + c] = src[so + c]; } }
      for (let c = 0; c < nb; c++) {
        for (let k = 0; k < L2; k++) lc[k] = line[k * B + c];
        scan(lc, gc, hc, L2, w, isMin);
        for (let k = 0; k < L2; k++) { g[k * B + c] = gc[k]; h[k * B + c] = hc[k]; }
      }
      for (let q = 0; q < NZ; q++) { const so = q * NX + c0; for (let c = 0; c < nb; c++) { const a = h[q * B + c], b = g[(q + 2 * r) * B + c]; dst[so + c] = isMin ? (a < b ? a : b) : (a > b ? a : b); } }
    }
  }
  const filt = (src, r, isMin) => { const a = new Float32Array(n), b = new Float32Array(n); run(src, a, r, isMin, true); run(a, b, r, isMin, false); return b; };
  function blur(src, r, passes) {   // box blur, separable, edges clamped (the column pass runs all columns at once, row by row: the same sums in the same order)
    let a = src, b = new Float32Array(n); const w = 2 * r + 1, sum = new Float64Array(NX);
    for (let p = 0; p < passes; p++) for (const alongX of [true, false]) {
      if (alongX) {
        for (let l = 0; l < NZ; l++) {
          const o = l * NX; let s = 0;
          for (let q = -r; q <= r; q++) s += a[o + (q < 0 ? 0 : q >= NX ? NX - 1 : q)];
          for (let q = 0; q < NX; q++) { b[o + q] = s / w; const i1 = q + r + 1, i0 = q - r; s += a[o + (i1 >= NX ? NX - 1 : i1)] - a[o + (i0 < 0 ? 0 : i0)]; }
        }
      } else {
        for (let i = 0; i < NX; i++) sum[i] = 0;
        for (let q = -r; q <= r; q++) { const o = (q < 0 ? 0 : q >= NZ ? NZ - 1 : q) * NX; for (let i = 0; i < NX; i++) sum[i] += a[o + i]; }
        for (let q = 0; q < NZ; q++) {
          const ob = q * NX, i1 = q + r + 1, i0 = q - r, o1 = (i1 >= NZ ? NZ - 1 : i1) * NX, o0 = (i0 < 0 ? 0 : i0) * NX;
          for (let i = 0; i < NX; i++) { const s = sum[i]; b[ob + i] = s / w; sum[i] = s + (a[o1 + i] - a[o0 + i]); }
        }
      }
      const t = a === src ? new Float32Array(n) : a; a = b; b = t;
    }
    return a;
  }
  // the weight first: nothing to do where no building of 10 m stands within reach
  const Hb = new Float32Array(n); let tall = 0;
  for (const b of map.buildings) {
    const hgt = b.height || 0; if (hgt < 10 || !b.ring || b.ring.length < 3) continue;
    // (a slender building leaves no bump in a 4 m surface model: the Old Windmill's 10 m drum counted, and its
    // hill, the real top of Spring Hill, was cut 10 m; only footprints of 300 m² and more count)
    let area = 0; for (let k = 0; k < b.ring.length; k++) { const p = b.ring[k], q = b.ring[(k + 1) % b.ring.length]; area += p[0] * q[1] - q[0] * p[1]; }
    if (Math.abs(area) / 2 < 300) continue; tall++;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of b.ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let j = Math.max(0, Math.floor((z0 - Z0) / C)); j <= Math.min(NZ - 1, Math.ceil((z1 - Z0) / C)); j++) for (let i = Math.max(0, Math.floor((x0 - X0) / C)); i <= Math.min(NX - 1, Math.ceil((x1 - X0) / C)); i++) if (Hb[j * NX + i] < hgt) Hb[j * NX + i] = hgt;
  }
  if (!tall) return null;
  const Wr = blur(filt(Hb, 20, false), 8, 2), hq = typeof location !== "undefined" && /[?&]dtmh=(\d+),(\d+)/.exec(location.search), H0 = hq ? +hq[1] : 10, H1 = hq ? +hq[2] : 25;
  const Fin = new Float32Array(n); for (let i = 0; i < n; i++) Fin[i] = F[i] > floorY ? F[i] : floorY;   // (or the dug river bed spreads inland)
  const D = blur(filt(filt(Fin, R, true), R, false), 6, 3);
  const old = Float32Array.from(F);
  for (let i = 0; i < n; i++) {
    let w = (Wr[i] - H0) / (H1 - H0); if (w <= 0) continue; if (w > 1) w = 1; w = w * w * (3 - 2 * w);
    const below = D[i] - F[i];   // > 0: the node lies under the opening (a cutting, a bed, a graded cut)
    const t = below <= 1 ? 0 : below >= 3 ? 1 : (below - 1) / 2, target = D[i] + (F[i] - D[i]) * t;
    F[i] += w * (target - F[i]);
  }
  return old;
})();
// Inside a 2 m cell the height is the plane of one of its two triangles (ground.json interp 'tri2'): the cell is
// split on (i,j)-(i+1,j+1) when i+j is even, else on (i+1,j)-(i,j+1), the same diagonals the near terrain mesh
// draws (world/brisbane chunkGeo) and the surfaces are cut on, so road, footpath and ground agree to the millimetre.
// (A bilinear height disagrees with all three by the cell's twist: 5-20 cm, metres beside the dug pond beds.)
function fieldY(A, x, z) {
  let fx = (x - X0) / C, fz = (z - Z0) / C;
  fx = fx < 0 ? 0 : fx > NX - 1.0001 ? NX - 1.0001 : fx; fz = fz < 0 ? 0 : fz > NZ - 1.0001 ? NZ - 1.0001 : fz;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * NX + i;
  const a = A[k], b = A[k + 1], c = A[k + NX + 1], d = A[k + NX];   // (i,j) (i+1,j) (i+1,j+1) (i,j+1)
  if ((i + j) & 1) return u + v <= 1 ? a + (b - a) * u + (d - a) * v : c + (d - c) * (1 - u) + (b - c) * (1 - v);
  return u >= v ? a + (b - a) * u + (c - b) * v : a + (d - a) * v + (c - d) * u;
}
export const terrainY = (x, z) => fieldY(F, x, z);
// The buildings' baked heights (build-map: base = lowest ground under the ring - 0.6; y0 = datum + minH, the datum the
// mean ground under its building's outline; top = datum + height) follow the repaired ground: base by the change of
// its lowest ground, y0 and top by the change of the mean ground over all the pieces of its building, so parts still
// stack on one level and heights stay the building's own.
if (F_DSM) {
  const xs = [];
  const groups = new Map();
  for (const b of map.buildings) {
    if (!b.ring || b.ring.length < 3) continue;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of b.ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    let lo0 = Infinity, lo1 = Infinity, hi1 = -Infinity, s0 = 0, s1 = 0, n = 0;
    const take = (x, z) => { const a = fieldY(F_DSM, x, z), c = fieldY(F, x, z); if (a < lo0) lo0 = a; if (c < lo1) lo1 = c; if (c > hi1) hi1 = c; s0 += a; s1 += c; n++; };
    for (const [x, z] of b.ring) take(x, z);
    // (the points inside, row by row: the ring's crossings of the row's z, sorted, and a point is inside when an odd
    // number of them lie east of it: inRing's test, with its crossing x and its test of the edges, and the same order
    // of points, so the sums are the same bits)
    for (let z = Math.ceil(z0 / C) * C; z < z1; z += C) {
      xs.length = 0;
      for (let i = 0, j = b.ring.length - 1; i < b.ring.length; j = i++) { const [xi, zi] = b.ring[i], [xj, zj] = b.ring[j]; if ((zi > z) !== (zj > z)) xs.push((xj - xi) * (z - zi) / (zj - zi) + xi); }
      xs.sort((p, q) => p - q);
      for (let x = Math.ceil(x0 / C) * C, k = 0; x < x1; x += C) { while (k < xs.length && xs[k] <= x) k++; if ((xs.length - k) & 1) take(x, z); }
    }
    const key = b.outline || b.id, g = groups.get(key) || groups.set(key, { d: 0, n: 0, list: [] }).get(key);
    g.d += s1 - s0; g.n += n; g.list.push(b); b._hi = hi1; g.lo1 = Math.min(g.lo1 ?? Infinity, lo1);
    if (Number.isFinite(b.base)) b.base = +Math.min(b.base + lo1 - lo0, lo1 - 0.6).toFixed(2);   // (never above its lowest ground)
  }
  for (const g of groups.values()) {
    const d = g.d / g.n;
    // (build-map already de-bumps a tower's datum and bases, so the mean change of the raw field over-corrects there: Central
    // Plaza 1's podium ended 28 m under its own ground. The datum never goes below the building's lowest repaired ground.)
    let lift = 0; for (const b of g.list) lift = Math.max(lift, g.lo1 + 0.6 - (b.y0 + (Math.abs(d) >= 0.01 ? d : 0) - (b.minH > 0.5 ? b.minH : 0)));
    lift = Math.max(0, lift);
    for (const b of g.list) {
      if (lift > 0) { b.y0 = +(b.y0 + lift).toFixed(2); b.top = +(b.top + lift).toFixed(2); }
      if (Math.abs(d) >= 0.01) { b.y0 = +(b.y0 + d).toFixed(2); b.top = +(b.top + d).toFixed(2); }
      if (b.minH > 0.5) b.base = Math.min(b.base, +(b.y0 - b.minH).toFixed(2));   // (a raised part's grid starts at its building's datum)
      else { b.y0 = Math.max(b.y0, b.base + 0.6); b.top = +Math.max(b.top, b._hi + 0.5, b.y0 + 1).toFixed(2); }   // (clear the ground inside, as build-map did)
      delete b._hi;
    }
  }
}
// L64: the public toilet block on the Riverside Expressway's axis (OSM 1339440385, amenity=toilets, height defaulted to 9 m by build-map) is really a one-storey
// block of about 3.5 m: the expressway viaduct (rexpy.js) passes over it. Lowered here, after the ground repairs (y0 final); cls 'small' draws it as a flat box.
{
  const tb = map.buildings.find((b) => b.id === 1339440385);
  if (tb && tb.hSrc === 'default') { tb.height = 3.5; tb.top = +(tb.y0 + 3.5).toFixed(2); tb.levels = 1; tb.cls = 'small'; }
}
// Ponds (build-map: drawn at their own level, their bed dug 1.5 m under it) follow their banks: the median change of
// the ground 3 m outside the ring moves the level, and the bed is dug again under the new level (12 of 25 ponds moved,
// 0.3-3.7 m; unmoved, the water stood over its lowered banks).
if (F_DSM) {
  for (const w of map.water || []) {
    if (w.river !== false || !(w.outer?.length > 2)) continue;
    const R = w.outer; let a2 = 0; for (let k = 0; k < R.length; k++) { const p = R[k], q = R[(k + 1) % R.length]; a2 += p[0] * q[1] - q[0] * p[1]; }
    const sg = a2 > 0 ? 1 : -1, d = [];
    for (let k = 0; k < R.length; k++) {
      const p = R[k], q = R[(k + 1) % R.length], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1, x = (p[0] + q[0]) / 2 + sg * dz / l * 3, z = (p[1] + q[1]) / 2 - sg * dx / l * 3;
      d.push(fieldY(F, x, z) - fieldY(F_DSM, x, z));
    }
    d.sort((p, q) => p - q); const med = d[d.length >> 1]; if (!(Math.abs(med) > 0.05)) continue;
    w.level = +Math.max(meta.waterY, w.level + med).toFixed(2);
    const bed = w.level - 1.5, rings = [R, ...(w.inner || [])];
    let zmin = Infinity, zmax = -Infinity; for (const p of R) { zmin = Math.min(zmin, p[1]); zmax = Math.max(zmax, p[1]); }
    for (let j = Math.max(0, Math.ceil((zmin - Z0) / C - 0.5)); j <= Math.min(NZ - 2, Math.floor((zmax - Z0) / C - 0.5)); j++) {
      const z = Z0 + (j + 0.5) * C, xs = [];
      for (const r of rings) for (let k = 0; k < r.length; k++) { const a = r[k], b = r[(k + 1) % r.length]; if ((a[1] <= z) !== (b[1] <= z)) xs.push(a[0] + (z - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.ceil((xs[k] - X0) / C - 0.5)); i <= Math.min(NX - 2, Math.floor((xs[k + 1] - X0) / C - 0.5)); i++)
        for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const kk = (j + dj) * NX + i + di; if (F[kk] > bed) F[kk] = bed; }
    }
  }
}
const DTM_MS = Date.now() - T_DTM;
// ground cover per 2 m cell: 0 paving, 1 grass, 2 water, 3 ballast, 4 sand, 5 woodland
const CLS = new Uint8Array(classBuf), CW = meta.classCols, CH = meta.classRows;
// Unmapped ground is lawn (build-map: residential and school land, and anything not tagged as built-up), which put
// grass between the CBD's footpaths and its shopfronts and in its laneways. Here lawn cells within 10 m of a city
// building (below), and outside every mapped park, garden, pitch and flowerbed, are paved instead (gardens round the
// houses and the parks stay green). ?pave=0 turns it off.
const PAVED_MS = (() => {
  if (typeof location !== 'undefined' && /[?&]pave=0/.test(location.search)) return 0;
  const t0 = Date.now(), n = CW * CH, near = new Uint8Array(n), park = new Uint8Array(n);
  const fill = (rings, cb) => {   // 2 m cells whose centre is inside (even-odd), as build-map's fillRings
    let zmin = Infinity, zmax = -Infinity; for (const r of rings) for (const p of r) { zmin = Math.min(zmin, p[1]); zmax = Math.max(zmax, p[1]); }
    const j0 = Math.max(0, Math.ceil((zmin - Z0) / C - 0.5)), j1 = Math.min(CH - 1, Math.floor((zmax - Z0) / C - 0.5)), xs = [];
    for (let j = j0; j <= j1; j++) {
      const z = Z0 + (j + 0.5) * C; xs.length = 0;
      for (const r of rings) for (let k = 0, m = r.length; k < m; k++) { const a = r[k], b = r[(k + 1) % m]; if ((a[1] <= z) !== (b[1] <= z)) xs.push(a[0] + (z - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.ceil((xs[k] - X0) / C - 0.5)); i <= Math.min(CW - 1, Math.floor((xs[k + 1] - X0) / C - 0.5)); i++) cb(j * CW + i);
    }
  };
  for (const p of [...(map.parks || []), ...(map.pitches || [])]) if (p.outer?.length > 2) fill([p.outer, ...(p.inner || [])], (k) => { park[k] = 1; });
  // (which buildings pave round them: in the CBD and at Roma Street any but houses; elsewhere only those of 10 m and up,
  // not sheds, garages or car parks, so Spring Hill's and Petrie Terrace's gardens stay lawn)
  const [cx, cz] = toLocal(-27.4705, 153.0260), [rx, rz] = toLocal(-27.4652, 153.0191);
  const urban = (b) => { const [x, z] = b.ring[0]; return Math.hypot(x - cx, z - cz) < 650 || Math.hypot(x - rx, z - rz) < 260; };
  for (const b of map.buildings) {
    if (!(b.ring?.length > 2) || b.cls === 'house' || b.style === 'timber' || b.minH > 2) continue;
    if (!urban(b) && (b.height < 10 || /^(small|parking|industrial)$/.test(b.cls) || b.style === 'metal')) continue;
    fill([b.ring], (k) => { near[k] = 1; });
  }
  // dilate by 5 cells (10 m), rows then columns
  const R = 5, tmp = new Uint8Array(n);
  for (let j = 0; j < CH; j++) { let last = -1e9; for (let i = 0; i < CW; i++) { if (near[j * CW + i]) last = i; tmp[j * CW + i] = i - last <= R ? 1 : 0; } last = 1e9; for (let i = CW - 1; i >= 0; i--) { if (near[j * CW + i]) last = i; if (last - i <= R) tmp[j * CW + i] = 1; } }
  for (let i = 0; i < CW; i++) { let last = -1e9; for (let j = 0; j < CH; j++) { if (tmp[j * CW + i]) last = j; near[j * CW + i] = j - last <= R ? 1 : 0; } last = 1e9; for (let j = CH - 1; j >= 0; j--) { if (tmp[j * CW + i]) last = j; if (last - j <= R) near[j * CW + i] = 1; } }
  let paved = 0; for (let k = 0; k < n; k++) if (CLS[k] === 1 && near[k] && !park[k]) { CLS[k] = 0; paved++; }
  return { ms: Date.now() - t0, paved, park, fill, urban };
})();
export const coverAt = (x, z) => { const i = Math.floor((x - X0) / C), j = Math.floor((z - Z0) / C); return i < 0 || j < 0 || i >= CW || j >= CH ? 1 : CLS[j * CW + i]; };

// ---- the street field (tools/brisbane/bake-street.mjs: street.bin + street.json), for the road, kerb and footpath
// shaders (materials/noise.js makeStreetField): per 1 m texel the signed kerb distance e, the lane coordinate, the
// street's heading (cos 2θ, sin 2θ) and data2 (wheel-track threshold, pondable, surface code). Decoded here to the
// half-float bits the GPU takes, through lookup tables (no per-texel float -> half). Optional: without the files the
// level loads without a street field (as tools that bake it need), with a warning.
const F32 = new Float32Array(1), U32 = new Uint32Array(F32.buffer);
function toHalf(v) {   // float -> IEEE half bits, round to nearest
  F32[0] = v; const x = U32[0], sign = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112, m = x & 0x7fffff;
  if (e <= 0) { if (e < -10) return sign; const mm = (m | 0x800000) >> (1 - e); return sign | ((mm + 0x1000) >> 13); }
  if (e >= 31) return sign | 0x7c00;
  return (sign | (e << 10) | (m >> 13)) + ((m >> 12) & 1);
}
async function loadStreetField() {
  const got = await streetFiles; if (!got) { console.warn('[brisbane] no street field (street.json / street.bin missing: node tools/brisbane/bake-street.mjs)'); return undefined; }
  const [meta, raw] = got;
  const W = meta.w, H = meta.h, n = W * H, ch = Object.fromEntries(meta.channels.map((c) => [c.name, c]));
  const T = { int16: Int16Array, uint16: Uint16Array, uint8: Uint8Array };
  const chan = (c) => { const A = new T[ch[c].type](raw, ch[c].offset, n); for (let j = 0; j < H; j++) for (let i = 1, o = j * W + 1; i < W; i++, o++) A[o] += A[o - 1]; return A; };   // (undo the row deltas; typed arrays wrap as the encoder did)
  const e = chan('e'), d = chan('dLane'), th = chan('theta'), tr = chan('track'), pd = chan('pond'), cd = chan('code');
  const eL = new Uint16Array(65536), dL = new Uint16Array(65536), cL = new Uint16Array(65536), sL = new Uint16Array(65536);
  for (let k = 0; k < 65536; k++) {
    const v = k < 32768 ? k : k - 65536; eL[k] = toHalf(v * ch.e.scale); dL[k] = toHalf(v * ch.dLane.scale);
    const t = k === 0 ? null : ((k - 1) / 65533) * Math.PI; cL[k] = t === null ? 0 : toHalf(Math.cos(2 * t)); sL[k] = t === null ? 0 : toHalf(Math.sin(2 * t));
  }
  // (the half-float bits straight into the texture's array, layer 0; room for layer 1, which makeStreetField fills from
  // data2: no separate Uint16 copy of the field is made or kept)
  const half = new Uint16Array(n * 8), data2 = new Uint8Array(n * 4);
  for (let o = 0, q = 0; o < n; o++, q += 4) {
    half[q] = eL[e[o] & 0xffff]; half[q + 1] = dL[d[o] & 0xffff]; half[q + 2] = cL[th[o]]; half[q + 3] = sL[th[o]];
    data2[q] = tr[o]; data2[q + 1] = pd[o]; data2[q + 2] = cd[o];
  }
  return { x0: meta.x0, z0: meta.z0, w: W, h: H, res: meta.res, half, halfLayers: 2, data2 };
}
const streetField = await loadStreetField();

// ---- surfaces: road, footpath, path and ballast triangles and the kerb edges; a 1 m raster says which is where -----
// surfaces.bin v2 (tools/brisbane/surfaces-format.md): per (kind, 64 m tile) a row of millimetre vertices and Uint16
// indices. Heights are not stored: a vertex stands at terrainY + lift[kind], which is exact because no triangle
// crosses a ground triangle. Triangles come wound front face up; kerbs come as edge pairs P0 -> P1, (dz, -dx) toward
// the road.
// surfaces.tiles[kind] = [{ tx, tz, x0, z0, xz: Float32Array (x, z pairs), idx: Uint16Array }]; surfaces.kerb is also
// kept flat, x0 z0 x1 z1 per edge, as the v1 loader gave it (the street data wants the edges, not the tiles).
const S = meta.surf, LIFT = meta.lift;
if (!S || S.version !== 2) throw new Error('surfaces.bin is not version 2 (run node tools/brisbane/build-map.mjs)');
const ST = new Int32Array(surfBuf, S.table[0], S.table[1] * 7), SV = new Uint16Array(surfBuf, S.verts[0], S.verts[1] * 2), SI = new Uint16Array(surfBuf, S.index[0], S.index[1]);
const stiles = Object.fromEntries(S.kinds.map((k) => [k, []]));
for (let r = 0; r < S.table[1]; r++) {
  const o = r * 7, kind = ST[o], tx = ST[o + 1], tz = ST[o + 2], v0 = ST[o + 3], nv = ST[o + 4], i0 = ST[o + 5], ni = ST[o + 6], x0 = tx * S.tile, z0 = tz * S.tile;
  const xz = new Float32Array(nv * 2);
  for (let k = 0; k < nv; k++) { xz[k * 2] = x0 + SV[(v0 + k) * 2] * S.unit; xz[k * 2 + 1] = z0 + SV[(v0 + k) * 2 + 1] * S.unit; }
  stiles[S.kinds[kind]].push({ tx, tz, x0, z0, xz, idx: SI.subarray(i0, i0 + ni) });
}
const kerbFlat = new Float32Array(stiles.kerb.reduce((s, t) => s + t.idx.length * 2, 0));
{ let w = 0; for (const { xz, idx } of stiles.kerb) for (let n = 0; n < idx.length; n++) { kerbFlat[w++] = xz[idx[n] * 2]; kerbFlat[w++] = xz[idx[n] * 2 + 1]; } }
export const surfaces = { kinds: S.kinds, tile: S.tile, tiles: stiles, kerb: kerbFlat };
const M = { x0: Math.floor(X0), z0: Math.floor(Z0), w: Math.ceil((NX - 1) * C), h: Math.ceil((NZ - 1) * C) };
const MASK = new Uint8Array(M.w * M.h);
const CODE = { road: 1, walk: 2, path: 3, ballast: 4 };
for (const k of ['path', 'ballast', 'walk', 'road']) {   // (later wins where they touch)
  const code = CODE[k];
  for (const { xz: t, idx } of stiles[k]) for (let n = 0; n + 2 < idx.length; n += 3) {
    const A = idx[n] * 2, B = idx[n + 1] * 2, Cc = idx[n + 2] * 2;
    const ax = t[A] - M.x0, az = t[A + 1] - M.z0, bx = t[B] - M.x0, bz = t[B + 1] - M.z0, cx = t[Cc] - M.x0, cz = t[Cc + 1] - M.z0;
    const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(M.w - 1, Math.floor(Math.max(ax, bx, cx)));
    const j0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), j1 = Math.min(M.h - 1, Math.floor(Math.max(az, bz, cz)));
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = i + 0.5, pz = j + 0.5, l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / d, l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / d;
      if (l1 >= -0.02 && l2 >= -0.02 && l1 + l2 <= 1.02) MASK[j * M.w + i] = code;
    }
  }
}
// a pixel whose centre slips past a concave corner of 2 m pieces (the barycentric slack is relative to the triangle,
// so smaller triangles catch less) is left 0 inside the surface: fill a 0 with all four neighbours set from them,
// the later kind winning as above (284 such 1 m pinholes, where groundY dropped by the lift)
{
  const RANK = [0, 4, 3, 1, 2];
  for (let j = 1; j < M.h - 1; j++) for (let i = 1; i < M.w - 1; i++) {
    const k = j * M.w + i; if (MASK[k]) continue;
    const a = MASK[k - 1], b = MASK[k + 1], c = MASK[k - M.w], d = MASK[k + M.w]; if (!a || !b || !c || !d) continue;
    let best = a; for (const v of [b, c, d]) if (RANK[v] > RANK[best]) best = v;
    MASK[k] = best;
  }
}
// ---- and the frontages of the shops, offices and flats outside the CBD (Wickham, Gregory and Petrie Terraces): lawn
// within 8 m of such a building and 6 m of a footpath is paved too (BGS's grounds and every park stay green)
if (PAVED_MS.park) {
  const t0 = Date.now(), n = CW * CH, { park, fill, urban } = PAVED_MS, nearB = new Uint8Array(n), nearW = new Uint8Array(n), [bgsX, bgsZ] = toLocal(-27.4592, 153.0170);
  for (const b of map.buildings) {
    if (!(b.ring?.length > 2) || urban(b) || b.minH > 2 || b.cls === 'house' || b.style === 'timber' || b.style === 'metal' || b.landmark === 'bgs') continue;
    if (/^(small|parking|industrial)$/.test(b.cls) || b.height < 4 || Math.hypot(b.ring[0][0] - bgsX, b.ring[0][1] - bgsZ) < 200) continue;
    fill([b.ring], (k) => { nearB[k] = 1; });
  }
  for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) {   // (a 2 m cell with a footpath pixel in it)
    const x = Math.floor(X0 + i * C - M.x0), z = Math.floor(Z0 + j * C - M.z0);
    if (x >= 0 && z >= 0 && x + 1 < M.w && z + 1 < M.h && (MASK[z * M.w + x] === 2 || MASK[z * M.w + x + 1] === 2 || MASK[(z + 1) * M.w + x] === 2 || MASK[(z + 1) * M.w + x + 1] === 2)) nearW[j * CW + i] = 1;
  }
  const dilate = (A, R) => {
    const tmp = new Uint8Array(n);
    for (let j = 0; j < CH; j++) { let last = -1e9; for (let i = 0; i < CW; i++) { if (A[j * CW + i]) last = i; tmp[j * CW + i] = i - last <= R ? 1 : 0; } last = 1e9; for (let i = CW - 1; i >= 0; i--) { if (A[j * CW + i]) last = i; if (last - i <= R) tmp[j * CW + i] = 1; } }
    for (let i = 0; i < CW; i++) { let last = -1e9; for (let j = 0; j < CH; j++) { if (tmp[j * CW + i]) last = j; A[j * CW + i] = j - last <= R ? 1 : 0; } last = 1e9; for (let j = CH - 1; j >= 0; j--) { if (tmp[j * CW + i]) last = j; if (last - j <= R) A[j * CW + i] = 1; } }
  };
  dilate(nearB, 4); dilate(nearW, 3);
  let paved = 0; for (let k = 0; k < n; k++) if (CLS[k] === 1 && nearB[k] && nearW[k] && !park[k]) { CLS[k] = 0; paved++; }
  PAVED_MS.frontage = { ms: Date.now() - t0, paved };
  delete PAVED_MS.park; delete PAVED_MS.fill; delete PAVED_MS.urban;
}
const maskAt = (x, z) => { const i = Math.floor(x - M.x0), j = Math.floor(z - M.z0); return i < 0 || j < 0 || i >= M.w || j >= M.h ? 0 : MASK[j * M.w + i]; };

export const CURB_H = LIFT.walk - LIFT.road;
export const WATER_Y = meta.waterY;
const LIFTS = [0, LIFT.road, LIFT.walk, LIFT.path, LIFT.ballast];
const NAMES = ['', 'road', 'sidewalk', 'path', 'ballast'];
const COVER = ['lot', 'grass', 'water', 'ballast', 'sand', 'grass'];
export function surfaceAt(x, z) { const m = maskAt(x, z); return m ? NAMES[m] : COVER[coverAt(x, z)]; }
export function groundY(x, z) { return terrainY(x, z) + LIFTS[maskAt(x, z)]; }

// ---- roads: centre lines, for the map, the location label, spawn points and (later) traffic ----------------
const roads = map.roads.filter((r) => r.atGrade);
const RG = 32, rgrid = new Map();
roads.forEach((r, ri) => { for (let k = 0; k + 1 < r.pts.length; k++) { const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1]; for (let gx = Math.floor(Math.min(ax, bx) / RG); gx <= Math.floor(Math.max(ax, bx) / RG); gx++) for (let gz = Math.floor(Math.min(az, bz) / RG); gz <= Math.floor(Math.max(az, bz) / RG); gz++) { const key = gx * 65536 + gz; (rgrid.get(key) || rgrid.set(key, []).get(key)).push([ri, k]); } } });
// the nearest road centre line to (x, z) within `reach` metres: { road, d, x, z, heading, t }
export function nearestRoad(x, z, reach = 40, filter = null) {
  let best = null, bd = reach;
  for (let gx = Math.floor((x - reach) / RG); gx <= Math.floor((x + reach) / RG); gx++) for (let gz = Math.floor((z - reach) / RG); gz <= Math.floor((z + reach) / RG); gz++) {
    const list = rgrid.get(gx * 65536 + gz); if (!list) continue;
    for (const [ri, k] of list) {
      const r = roads[ri]; if (filter && !filter(r)) continue;
      const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
      if (d < bd) { bd = d; best = { road: r, d, x: px, z: pz, heading: Math.atan2(dx, dz), seg: k, t }; }
    }
  }
  return best;
}
// a point on a named road, `along` metres from the end nearest (nearX, nearZ); lane > 0 moves to the left side of
// the direction of travel (Brisbane drives on the left)
function onRoad(name, nearX, nearZ, lane = 0) {
  let best = null;
  for (const r of roads) if (r.name === name) for (let k = 0; k + 1 < r.pts.length; k++) {
    const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((nearX - ax) * dx + (nearZ - az) * dz) / l2)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(nearX - px, nearZ - pz);
    if (!best || d < best.d) best = { d, x: px, z: pz, heading: Math.atan2(dx, dz), w: r.width };
  }
  if (!best) return { x: nearX, z: nearZ, heading: 0 };
  // left of travel: heading h faces (sin h, cos h); its left in this frame (x east, z south) is (cos h, -sin h)
  const off = lane * Math.min(best.w / 2 - 1.2, 1.7);
  return { x: best.x + Math.cos(best.heading) * off, z: best.z - Math.sin(best.heading) * off, heading: best.heading };
}
const L = (lat, lon) => { const [x, z] = toLocal(lat, lon); return { x, z }; };

// ---- places --------------------------------------------------------------------------------------------
const P = {
  bgs: L(-27.4592, 153.0170), vicPark: L(-27.4546, 153.0248), romaSt: L(-27.4652, 153.0191), cbd: L(-27.4705, 153.0260),
  cityHall: L(-27.4689, 153.0235), kgs: L(-27.4685, 153.0237), gregoryBGS: L(-27.4598, 153.0178),
};
export const DISTRICTS = [
  { id: 'bgs', name: 'Brisbane Grammar School', at: P.bgs, r: 170 },
  { id: 'vicpark', name: 'Victoria Park / Barrambin', at: P.vicPark, r: 520 },
  { id: 'roma', name: 'Roma Street', at: P.romaSt, r: 260 },
  { id: 'cbd', name: 'Brisbane CBD', at: P.cbd, r: 650 },
  { id: 'springhill', name: 'Spring Hill', at: L(-27.4610, 153.0240), r: 520 },
];
export const districtAt = (x, z) => {
  let best = DISTRICTS[4], bd = Infinity;
  for (const d of DISTRICTS) { const dd = Math.hypot(x - d.at.x, z - d.at.z) / d.r; if (dd < bd) { bd = dd; best = d; } }
  return best;
};

// ---- spawn: on Gregory Terrace, outside the Grammar gates; the player's car at the kerb -----------------------
const curb = onRoad('Gregory Terrace', P.gregoryBGS.x, P.gregoryBGS.z, 0);
const kerbOff = 6.5, hx = Math.cos(curb.heading), hz = -Math.sin(curb.heading);
const player = { x: curb.x + hx * kerbOff, z: curb.z + hz * kerbOff, heading: curb.heading + Math.PI / 2, pitch: 0.05 };
const carAt = onRoad('Gregory Terrace', P.gregoryBGS.x + Math.sin(curb.heading) * 9, P.gregoryBGS.z + Math.cos(curb.heading) * 9, 1);
const player_car = { x: carAt.x, y: 0, z: carAt.z, heading: carAt.heading, type: 'supercar' };
const parked = [{ x: player_car.x, z: player_car.z, heading: player_car.heading, type: 'supercar', color: 1, hero: true }];

// police spawn points: along the main roads, in the direction of travel
const police = [];
{
  const main = roads.filter((r) => /^(primary|secondary|tertiary|trunk)$/.test(r.cls));
  for (const r of main) for (let k = 0; k + 1 < r.pts.length; k += 3) {
    const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1], h = Math.atan2(bx - ax, bz - az), off = r.oneway ? 0 : Math.min(r.width / 4, 1.7);
    police.push({ x: (ax + bx) / 2 + Math.cos(h) * off, z: (az + bz) / 2 - Math.sin(h) * off, heading: h });
  }
}
// respawn points (after being downed): kerbs at the four core places
const release = [P.gregoryBGS, P.romaSt, P.kgs, L(-27.4560, 153.0215)].map((p) => {
  const n = nearestRoad(p.x, p.z, 120); if (!n) return { x: p.x, z: p.z, heading: 0 };
  const side = n.road.width / 2 + Math.max(1.2, n.road.walk / 2), sx = Math.cos(n.heading), sz = -Math.sin(n.heading);
  return { x: n.x + sx * side, z: n.z + sz * side, heading: n.heading };
});

// ---- bounds ----------------------------------------------------------------------------------------------------
const E = map.extent;
const bounds = { minX: E.minX, maxX: E.maxX, minZ: E.minZ, maxZ: E.maxZ };
const playable = { minX: E.minX + 12, maxX: E.maxX - 12, minZ: E.minZ + 12, maxZ: E.maxZ - 12 };
const eye = (p, dx, dz, up = 1.7) => [p.x + dx, terrainY(p.x + dx, p.z + dz) + up, p.z + dz];

// ---- level-of-detail cells (src/world/lod.js): a 256 m grid over the whole field, margin included (814 buildings
// stand outside `playable`), snapped to multiples of 256 so its edges fall on the buildings' and surfaces' own mesh
// tiles (buildings.js TILE = 256; the surfaces' 64 m tiles) and nothing has to be cut. 11 x 15 = 165 cells.
const CELL = 256, CELL_RANGE = 150;
const cellGrid = { x0: Math.floor(X0 / CELL) * CELL, z0: Math.floor(Z0 / CELL) * CELL, size: CELL };
cellGrid.nx = Math.ceil((X0 + (NX - 1) * C - cellGrid.x0) / CELL); cellGrid.nz = Math.ceil((Z0 + (NZ - 1) * C - cellGrid.z0) / CELL);
const cells = [];
// (bounds from integers, row-major from (x0, z0), so neighbours share edges exactly: lod.js checks them with !==)
for (let iz = 0; iz < cellGrid.nz; iz++) for (let ix = 0; ix < cellGrid.nx; ix++) {
  const minX = cellGrid.x0 + ix * CELL, minZ = cellGrid.z0 + iz * CELL;
  cells.push({ id: 'c' + ix + '_' + iz, minX, maxX: minX + CELL, minZ, maxZ: minZ + CELL, range: CELL_RANGE });
}

// ---- the height fog's reference ground: terrainY averaged over about 100 m (a box of +-50 m), so the haze follows
// the hills but not every kerb and cutting. Water beds are dug to -2.5 m, so samples count no lower than the water.
// Precomputed on 32 m nodes (11 x 11 samples each) and read bilinearly: cheap enough to call every frame.
const FOG_STEP = 32, FOG_R = 50;
const fogNx = Math.ceil(((NX - 1) * C) / FOG_STEP) + 1, fogNz = Math.ceil(((NZ - 1) * C) / FOG_STEP) + 1, FOG = new Float32Array(fogNx * fogNz);
for (let j = 0; j < fogNz; j++) for (let i = 0; i < fogNx; i++) {
  const cx = X0 + i * FOG_STEP, cz = Z0 + j * FOG_STEP; let s = 0, n = 0;
  for (let dz = -FOG_R; dz <= FOG_R; dz += 10) for (let dx = -FOG_R; dx <= FOG_R; dx += 10) { s += Math.max(meta.waterY, terrainY(cx + dx, cz + dz)); n++; }
  FOG[j * fogNx + i] = s / n;
}
export function fogDatumAt(x, z) {
  let fx = (x - X0) / FOG_STEP, fz = (z - Z0) / FOG_STEP;
  fx = fx < 0 ? 0 : fx > fogNx - 1.0001 ? fogNx - 1.0001 : fx; fz = fz < 0 ? 0 : fz > fogNz - 1.0001 ? fogNz - 1.0001 : fz;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * fogNx + i;
  return FOG[k] * (1 - u) * (1 - v) + FOG[k + 1] * u * (1 - v) + FOG[k + fogNx] * (1 - u) * v + FOG[k + fogNx + 1] * u * v;
}

// a camera at eye height on the left side of a named road, looking along it `ahead` metres
// (along: start that many metres further on, e.g. past the player's parked car)
function streetShot(name, near, ahead, along = 0) {
  let p = onRoad(name, near.x, near.z, 0.9);
  if (along) p = onRoad(name, p.x + Math.sin(p.heading) * along, p.z + Math.cos(p.heading) * along, 0.9);
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading), tx = p.x + fx * ahead, tz = p.z + fz * ahead;
  return { cam: [p.x, terrainY(p.x, p.z) + 1.8, p.z], target: [tx, terrainY(tx, tz) + 3, tz], fov: 60 };
}
// across a named road from a building (by name), at eye height on the far footpath, looking back at it
function acrossShot(re, road, fov = 58) {
  const b = map.buildings.find((q) => re.test(q.name || '')); if (!b) return null;
  let cx = 0, cz = 0; for (const [x, z] of b.ring) { cx += x / b.ring.length; cz += z / b.ring.length; }
  const n = nearestRoad(cx, cz, 200, (r) => r.name === road); if (!n) return null;
  let dx = n.x - cx, dz = n.z - cz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  // (on the far footpath; a building set well back, as the Great Hall is behind its lawn, is seen from 60 m)
  const out = n.road.width / 2 + Math.max(2, (n.road.walk || 3) / 2), r = Math.min(l + out, 60), x = cx + dx * r, z = cz + dz * r;
  return { cam: [x, groundY(x, z) + 1.7, z], target: [cx, terrainY(cx, cz) + 7, cz], fov };
}
export const level = {
  id: 'brisbane', name: 'Grammar Streets', seed: 4072, kind: 'terrain',
  title: { name: 'Grammar Streets', tagline: 'Brisbane · Spring Hill to the river', start: 'Hit the streets' },
  // the world modules this level is built from (src/main.js): the Brisbane builder replaces the grid city's street,
  // buildings, props, backdrop and river
  modules: ['brisbane', 'vehicles', 'characters', 'fx', 'audio', 'game'],
  origin: ORIGIN, map, roads, field: { x0: X0, z0: Z0, nx: NX, nz: NZ, cell: C }, maskAt, nearestRoad, terrainY, coverAt, surfaces, places: P,
  // the 2 m height field itself, for a height texture (a shader must interpolate it 'tri2' as terrainY does, or read
  // terrainY at vertices); lift: each surface kind's height above it
  groundField: { x0: X0, z0: Z0, nx: NX, nz: NZ, cell: C, data: F, interp: 'tri2', lift: LIFT },
  // the baked street field (above; undefined if street.bin is missing). Its presence turns the street shading on
  // (materials/index.js); src/world/brisbane/streetdata.js holds the kerbs, lanes and junctions it was baked from
  streetField, groundY, surfaceAt,
  // the material library's terrain options (materials/index.js), applied at its create, before any material is built:
  // walls, kerbs and glass measure splash, gutter and arris from the ground field (per vertex: groundFrag would take
  // the kerb past 16 samplers with the street field), and walls and kerbs shade at any heading and slope
  rfShading: { ground: true, anyAngle: true },
  // what the loader repaired (above): the ground under the towers (?dtm=0 off) and the lawn by the buildings (?pave=0)
  repairs: { dtm: { on: !!F_DSM, ms: DTM_MS }, paved: PAVED_MS },
  // the street-level data build-map exports (see its header): furniture nodes, walls and fences, bridge decks,
  // elevated paths, floating roof canopies
  furniture: map.furniture || [], walls: map.walls || [], bridges: map.bridges || [], elevatedPaths: map.elevatedPaths || [], canopies: map.canopies || [],
  fogDatumAt, fogDatum: fogDatumAt,
  curbH: CURB_H, waterY: WATER_Y, driveSide: 'left',
  trueNorth: [0, -1],
  districtAt, districts: DISTRICTS.map((d) => d.id),
  tod: { default: 'midday', order: ['midday', 'sunset', 'night'] }, todLevel: 'brisbane',
  // the sun's light for the modules that read it directly (the time of day sets the rest): early afternoon, north-west
  sun: { dir: [-0.35, 0.82, -0.45], color: 0xfff1dc, intensity: 34 },
  bounds, playable,
  streets: [], blocks: [], alleys: [], lots: [], intersections: [], cells, cellGrid, plazas: [], screens: [],
  parked,
  // (no robber on this level: far off the map, as the store door is, so kits that keep clear of him never throw)
  spawn: { player, police, release, robber: { x: 1e6, z: 1e6, heading: 0 }, robberPath: [] },
  anchors: { player_car, player_start: player },
  store: { door: { x: 1e6, z: 1e6 }, hidden: true },
  peds: { lines: [], walkers: [], groups: [], standers: [], pool: [], count: 0 },
  traffic: { count: 0, roam: false, opening: [] },
  attract: [
    { from: eye(P.vicPark, -60, 40, 28), to: eye(P.vicPark, -10, 10, 22), lookFrom: [P.bgs.x, 40, P.bgs.z], lookTo: [P.bgs.x, 44, P.bgs.z], fov: 50, dur: 12 },
    { from: eye(P.cityHall, 40, 80, 9), to: eye(P.cityHall, 20, 60, 11), lookFrom: [P.cityHall.x, 40, P.cityHall.z], lookTo: [P.cityHall.x, 55, P.cityHall.z], fov: 52, dur: 11 },
    { from: eye(player, -14, 10, 2.2), to: eye(player, -8, 4, 2.5), lookFrom: [player_car.x, terrainY(player_car.x, player_car.z) + 1, player_car.z], lookTo: [player_car.x, terrainY(player_car.x, player_car.z) + 1.4, player_car.z], fov: 44, dur: 10 },
  ],
  shots: {
    street_wide: { cam: eye(player, -12, 12, 3), target: [P.bgs.x, terrainY(P.bgs.x, P.bgs.z) + 10, P.bgs.z], fov: 55 },
    bgs: acrossShot(/Great Hall/i, 'Gregory Terrace') || { cam: eye(P.gregoryBGS, 30, 45, 6), target: [P.bgs.x, terrainY(P.bgs.x, P.bgs.z) + 12, P.bgs.z], fov: 55 },
    roma: { cam: eye(P.romaSt, 90, -60, 40), target: [P.romaSt.x, terrainY(P.romaSt.x, P.romaSt.z), P.romaSt.z], fov: 55 },
    cbd: { cam: eye(P.cityHall, -120, -160, 70), target: [P.cbd.x, terrainY(P.cbd.x, P.cbd.z) + 20, P.cbd.z], fov: 55 },
    vicpark: { cam: eye(P.vicPark, 160, 150, 60), target: [P.vicPark.x, terrainY(P.vicPark.x, P.vicPark.z), P.vicPark.z], fov: 55 },
    overview: { cam: [-200, 900, 1500], target: [100, 20, -100], fov: 50 },
    // street level: down Gregory Terrace past the school, up George Street in the CBD, Roma Street, Wickham Terrace
    gregory: streetShot('Gregory Terrace', P.gregoryBGS, 60, 16),
    george: streetShot('George Street', L(-27.4700, 153.0230), 70),
    roma_st: streetShot('Roma Street', L(-27.4660, 153.0185), 70),
    wickham: streetShot('Wickham Terrace', L(-27.4655, 153.0225), 60),
    herston: streetShot('Herston Road', L(-27.4525, 153.0235), 60),
    plan: { cam: [80, 2600, -100], target: [80, 0, -101], fov: 60 },
  },
};
export { inLotStub as inLot };
function inLotStub() { return false; }
