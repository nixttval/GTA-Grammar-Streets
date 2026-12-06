// Bakes the street field the road, kerb and footpath shaders read (src/materials/noise.js makeStreetField,
// shader.js RF_STREETTEX) from the built map: public/data/brisbane/street.bin + street.json.
// Usage: node tools/brisbane/bake-street.mjs [--res 1] (after build-map.mjs; about a minute)
//
// Per texel (centre x0 + (i + .5) res, z0 + (j + .5) res):
//   e      signed distance (m) to the kerb line, negative on the carriageway, clamped +-30. The kerb line is the
//          road-facing edge of the footpath as surfaces.bin draws it (src/world/brisbane/streetdata.js KerbRuns,
//          cm-exact), plus the carriageway's own edge where it has no footpath (re-offset from map.json's centre lines,
//          to ~5 cm: there is no kerb there to be exact about).
//   dLane  across the nearest at-grade road from its left kerb (seen along its pts), scaled so its lanes are 3.3 apart
//          and the first starts at 0 (past any parking bay): the shader's mod(d, 3.3) lanes. The lane model is
//          streetdata.js laneModel, the same one the markings use.
//   cos 2θ, sin 2θ   θ = heading of that road's segment, atan2(dx, dz); 0, 0 where no road is within 40 m
//   data2  R wheel-track threshold (m in from the kerb, * 255 / 4): past the parking bay or the gutter on that side;
//          255 (no tracks) off the carriageway, inside junction boxes and where two carriageways overlap
//          G pondable 0..255: 1 - smoothstep(3%, 8%, grade); the grade along the road on the carriageway, the
//          steepest grade elsewhere (from terrainY 'tri2', the drawn surface)
//          B surface code: 0 none, 1 road, 2 walk, 3 path, 4 ballast (the level's 1 m mask; texels sit on its pixels)
//
// street.bin is gzip (a .bin, so no server adds or strips Content-Encoding); inside, planar channels in this order,
// each row-major w x h and delta-coded along rows (value minus the texel to its left, wrapping; the first of a row is
// itself): e Int16 mm, dLane Int16 cm, θ Uint16 (0 = none, else 1 + round(θ / π * 65533), θ in [0, π)), R, G, B Uint8.
// street.json says where each starts. The level (src/data/brisbane/index.js) decodes it to level.streetField with
// half-float data (lookup tables, no per-texel conversion).
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { createRequire } from 'node:module';
import { loadLevel } from './node-level.mjs';
import { makeStreetData } from '../../src/world/brisbane/streetdata.js';
const require = createRequire(import.meta.url);
const CL = require('clipper-lib');
const out = path.join(path.dirname(new URL(import.meta.url).pathname), '../../public/data/brisbane');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? +process.argv[i + 1] : d; };
const RES = arg('res', 1), ECLAMP = 30, REACH = 40;
const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6) + 's', ...a);

const L = await loadLevel(); log('level loaded');
const SD = makeStreetData(L); log('street data', JSON.stringify(SD.stats));
const Ty = L.terrainY;

// ---- extent: the surfaces' (EXTENT + 60 m, build-map CORE), on whole metres so texels sit on the mask's pixels ----
const E = L.map.extent;
const X0 = Math.floor(E.minX - 60), Z0 = Math.floor(E.minZ - 60), W = Math.ceil((E.maxX + 60 - X0) / RES), H = Math.ceil((E.maxZ + 60 - Z0) / RES);
if (W > 4096 || H > 4096) throw new Error('street field ' + W + 'x' + H + ' is over 4096 texels: use a coarser --res');
log('field', W + 'x' + H, 'at', RES, 'm from', X0, Z0);

// ---- line segments of the kerb (sign: n = (dz, -dx) points to the road) ----------------------------------------
const segs = [];   // ax, az, bx, bz, nx, nz (unit, toward the road)
for (const run of SD.runs) { const P = run.pts; for (let i = 0; i + 1 < P.length / 2; i++) { const ax = P[i * 2], az = P[i * 2 + 1], bx = P[i * 2 + 2], bz = P[i * 2 + 3], l = Math.hypot(bx - ax, bz - az); if (l > 1e-4) segs.push([ax, az, bx, bz, (bz - az) / l, -(bx - ax) / l]); } }
const nKerb = segs.length;
// the carriageway's own edge where no kerb runs along it: the union of the at-grade roads (as build-map), cut into
// 2 m pieces, each kept if no kerb segment is within 0.3 m of its midpoint
const S = 100, toCL = (pts) => pts.map(([x, z]) => ({ X: Math.round(x * S), Y: Math.round(z * S) }));
const carriage = (() => {
  const all = [];
  for (const r of L.roads) { const co = new CL.ClipperOffset(2, 0.25 * S); co.AddPath(toCL(r.pts), CL.JoinType.jtRound, CL.EndType.etOpenRound); const sol = new CL.Paths(); co.Execute(sol, (r.width / 2) * S); all.push(...sol); }
  const c = new CL.Clipper(); c.AddPaths(all, CL.PolyType.ptSubject, true); const sol = new CL.Paths(); c.Execute(CL.ClipType.ctUnion, sol, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
  return sol.map((p) => p.map((q) => [q.X / S, q.Y / S]));
})();
const sgrid = new Map(), SG = 8, gkey = (i, j) => i * 65536 + j;
const addSeg = (k) => { const [ax, az, bx, bz] = segs[k]; for (let i = Math.floor(Math.min(ax, bx) / SG); i <= Math.floor(Math.max(ax, bx) / SG); i++) for (let j = Math.floor(Math.min(az, bz) / SG); j <= Math.floor(Math.max(az, bz) / SG); j++) { const key = gkey(i, j); let l = sgrid.get(key); if (!l) sgrid.set(key, (l = [])); l.push(k); } };
for (let k = 0; k < segs.length; k++) addSeg(k);
const segD = (x, z, s) => { const dx = s[2] - s[0], dz = s[3] - s[1], l2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / l2)); return Math.hypot(x - s[0] - dx * t, z - s[1] - dz * t); };
const nearKerb = (x, z, r) => { for (let i = Math.floor((x - r) / SG); i <= Math.floor((x + r) / SG); i++) for (let j = Math.floor((z - r) / SG); j <= Math.floor((z + r) / SG); j++) for (const k of sgrid.get(gkey(i, j)) || []) if (k < nKerb && segD(x, z, segs[k]) < r) return true; return false; };
// inside the carriageway (even-odd over the union's rings), for the sign of the plain road edges
const inCarriage = (() => {
  const rows = new Map();   // integer z row (texel centre) -> sorted crossings
  for (let j = 0; j < H; j++) {
    const z = Z0 + (j + 0.5) * RES, xs = [];
    for (const r of carriage) for (let k = 0, n = r.length; k < n; k++) { const a = r[k], b = r[(k + 1) % n]; if ((a[1] <= z) !== (b[1] <= z)) xs.push(a[0] + ((z - a[1]) / (b[1] - a[1])) * (b[0] - a[0])); }
    rows.set(j, xs.sort((p, q) => p - q));
  }
  return (i, j) => { const x = X0 + (i + 0.5) * RES, xs = rows.get(j); let c = 0; for (const v of xs) { if (v > x) break; c++; } return (c & 1) === 1; };
})();
let nEdge = 0;
for (const r of carriage) for (let k = 0, n = r.length; k < n; k++) {
  const [ax, az] = r[k], [bx, bz] = r[(k + 1) % n], l = Math.hypot(bx - ax, bz - az); if (l < 1e-3) continue;
  const m = Math.ceil(l / 2);
  for (let q = 0; q < m; q++) {
    const x0 = ax + ((bx - ax) * q) / m, z0 = az + ((bz - az) * q) / m, x1 = ax + ((bx - ax) * (q + 1)) / m, z1 = az + ((bz - az) * (q + 1)) / m;
    if (nearKerb((x0 + x1) / 2, (z0 + z1) / 2, 0.3)) continue;
    // its normal toward the road: whichever side the carriageway raster says is inside
    let nx = (z1 - z0) / (l / m), nz = -(x1 - x0) / (l / m);
    const mi = Math.floor(((x0 + x1) / 2 + nx * 0.7 - X0) / RES), mj = Math.floor(((z0 + z1) / 2 + nz * 0.7 - Z0) / RES);
    if (!(mi >= 0 && mj >= 0 && mi < W && mj < H && inCarriage(mi, mj))) { nx = -nx; nz = -nz; }
    segs.push([x0, z0, x1, z1, nx, nz]); addSeg(segs.length - 1); nEdge++;
  }
}
log('segments: kerb', nKerb, 'plain road edge', nEdge);

const DEG = new Map(); for (const r of L.roads) r.nodes.forEach((nd, k) => DEG.set(nd, (DEG.get(nd) || 0) + (k === 0 || k === r.nodes.length - 1 ? 1 : 2)));
// ---- road centre-line segments, for dLane, heading and overlaps ----------------------------------------------
const rsegs = []; L.roads.forEach((r, ri) => { for (let k = 0; k + 1 < r.pts.length; k++) rsegs.push([r.pts[k][0], r.pts[k][1], r.pts[k + 1][0], r.pts[k + 1][1], ri]); });
const rgrid = new Map(), RG = 16;
rsegs.forEach((s, k) => { const pad = SD.roads[s[4]].width / 2 + 2; for (let i = Math.floor((Math.min(s[0], s[2]) - pad) / RG); i <= Math.floor((Math.max(s[0], s[2]) + pad) / RG); i++) for (let j = Math.floor((Math.min(s[1], s[3]) - pad) / RG); j <= Math.floor((Math.max(s[1], s[3]) + pad) / RG); j++) { const key = gkey(i, j); let l = rgrid.get(key); if (!l) rgrid.set(key, (l = [])); l.push(k); } });

// ---- bake, 8 x 8 texel blocks: candidates gathered once per block -----------------------------------------------
const N = W * H, eA = new Int16Array(N), dA = new Int16Array(N), tA = new Uint16Array(N), rA = new Uint8Array(N), gA = new Uint8Array(N), bA = new Uint8Array(N);
const BS = 8, sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const near = (grid, size, x0, z0, x1, z1) => { const s = new Set(); for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++) for (let j = Math.floor(z0 / size); j <= Math.floor(z1 / size); j++) for (const k of grid.get(gkey(i, j)) || []) s.add(k); return s; };
const stat = { road: 0, junction: 0, overlap: 0, none: 0 };
for (let bj = 0; bj < H; bj += BS) {
  for (let bi = 0; bi < W; bi += BS) {
    const bx0 = X0 + bi * RES, bz0 = Z0 + bj * RES, bx1 = bx0 + BS * RES, bz1 = bz0 + BS * RES, cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2, half = Math.hypot(bx1 - bx0, bz1 - bz0) / 2;
    // kerb candidates within 30 m of the block, nearest first, so the texel loop can stop early
    const ks = [...near(sgrid, SG, bx0 - ECLAMP, bz0 - ECLAMP, bx1 + ECLAMP, bz1 + ECLAMP)].map((k) => [k, segD(cx, cz, segs[k])]).filter((q) => q[1] < ECLAMP + half).sort((a, b) => a[1] - b[1]);
    const rs = [...near(rgrid, RG, bx0 - REACH, bz0 - REACH, bx1 + REACH, bz1 + REACH)];
    for (let j = bj; j < Math.min(H, bj + BS); j++) for (let i = bi; i < Math.min(W, bi + BS); i++) {
      const x = X0 + (i + 0.5) * RES, z = Z0 + (j + 0.5) * RES, o = j * W + i;
      const code = L.maskAt(x, z); bA[o] = code;
      // e: nearest segment; sign from its side (its normal points to the road), at an end from the mean of the normals
      // of the segments sharing that end (all candidates within 1 mm of the best distance)
      let best = ECLAMP, sx = 0, sz = 0, px = 0, pz = 0;
      for (const [k, dc] of ks) {
        if (dc - half > best + 1e-3) break;
        const s = segs[k], dx = s[2] - s[0], dz = s[3] - s[1], l2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / l2));
        const qx = s[0] + dx * t, qz = s[1] + dz * t, d = Math.hypot(x - qx, z - qz);
        if (d < best - 1e-3) { best = d; sx = s[4]; sz = s[5]; px = qx; pz = qz; }
        else if (d < best + 1e-3) { sx += s[4]; sz += s[5]; }
      }
      let e = best;
      if (best < ECLAMP) e = (x - px) * sx + (z - pz) * sz > 0 ? -best : best;
      else e = code === 1 || inCarriage(i, j) ? -ECLAMP : ECLAMP;
      eA[o] = Math.round(e * 1000);
      // the nearest road centre line, and the nearest other road whose carriageway also covers this texel
      let r1 = -1, d1 = REACH, k1 = -1, t1 = 0, in2 = false;
      const cover = new Map();   // ri -> [min (d - width/2), that segment's heading]
      for (const k of rs) {
        const s = rsegs[k], dx = s[2] - s[0], dz = s[3] - s[1], l2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / l2));
        const d = Math.hypot(x - s[0] - dx * t, z - s[1] - dz * t);
        if (d < d1) { d1 = d; r1 = s[4]; k1 = k; t1 = t; }
        const c = d - SD.roads[s[4]].width / 2; if (c < 0.3) { const v = cover.get(s[4]); if (v === undefined || c < v[0]) cover.set(s[4], [c, Math.atan2(dx, dz)]); }
      }
      if (r1 < 0) { stat.none++; rA[o] = 255; gA[o] = 255; continue; }
      const s = rsegs[k1], dx = s[2] - s[0], dz = s[3] - s[1], h = Math.atan2(dx, dz), R = SD.roads[r1];
      let th = h % Math.PI; if (th < 0) th += Math.PI;
      tA[o] = 1 + Math.round((th / Math.PI) * 65533);
      const fx = s[0] + dx * t1, fz = s[1] + dz * t1, sv = (x - fx) * Math.cos(h) - (z - fz) * Math.sin(h), across = R.width / 2 - sv;
      dA[o] = Math.round(Math.max(-327, Math.min(327, ((across - R.x0) * 3.3) / R.laneW)) * 100);
      // overlap: another road covers this texel too, unless it is the same street running on: a way split mid-block
      // (the two ways share an end node no other way uses, often where the street changes its name) bending less than
      // 60 degrees there. dLane runs on across such a join (equal across the bend's bisector), so the tracks may too.
      for (const [ri, [, a]] of cover) {
        if (ri === r1) continue;
        const o2 = L.roads[ri], r0 = L.roads[r1];
        const dd = Math.abs(((((a - h) % Math.PI) + Math.PI * 1.5) % Math.PI) - Math.PI / 2);   // (0 parallel, pi/2 square)
        const joined = [o2.nodes[0], o2.nodes[o2.nodes.length - 1]].some((nd) => (nd === r0.nodes[0] || nd === r0.nodes[r0.nodes.length - 1]) && DEG.get(nd) === 2);
        if (joined && dd < 1.05) continue;
        in2 = true; break;
      }
      // pondable: the grade along the road on the carriageway, the steepest grade elsewhere
      const hx = Math.sin(h), hz = Math.cos(h);
      let g;
      if (code === 1) g = Math.abs(Ty(x + hx * 2, z + hz * 2) - Ty(x - hx * 2, z - hz * 2)) / 4;
      else g = Math.hypot(Ty(x + 1, z) - Ty(x - 1, z), Ty(x, z + 1) - Ty(x, z - 1)) / 2;
      gA[o] = Math.round((1 - sstep(0.03, 0.08, g)) * 255);
      if (code !== 1 || e > 0.5) { rA[o] = 255; continue; }
      stat.road++;
      if (SD.junctionAt(x, z, 0)) { rA[o] = 255; stat.junction++; continue; }
      if (in2) { rA[o] = 255; stat.overlap++; continue; }
      const tE = R.trackE[sv >= 0 ? 0 : 1];
      rA[o] = Math.min(254, Math.round((tE / 4) * 255));
    }
  }
  if (bj % 512 === 0) log('row', bj, '/', H);
}
log('baked; road texels', stat.road, 'junction', stat.junction, 'overlap', stat.overlap, 'no road within', REACH, 'm', stat.none);

// ---- acceptance: at kerb midpoints |e| ~ 0, road side negative, footpath side positive (sampled like the GPU) ------
{
  const v = (x, z) => { const fx = (x - X0) / RES - 0.5, fz = (z - Z0) / RES - 0.5, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, w = fz - j, at = (a, b) => eA[Math.min(H - 1, Math.max(0, b)) * W + Math.min(W - 1, Math.max(0, a))] / 1000; return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w; };
  let n = 0, abs = [], bad = 0;
  for (const run of SD.runs) for (let sv = 1; sv < run.len - 1; sv += 7) {
    const p = run.at(sv, 0); if (SD.junctionAt(p.x, p.z, 2) || SD.cornersNear(p.x, p.z, 3).length) continue;
    n++; abs.push(Math.abs(v(p.x, p.z)));
    if (!(v(p.x + p.nx * 0.3, p.z + p.nz * 0.3) < 0 && v(p.x - p.nx * 0.3, p.z - p.nz * 0.3) > 0)) bad++;
  }
  abs.sort((a, b) => a - b);
  log('kerb check:', n, 'points; |e| p50', (abs[n >> 1] * 100).toFixed(2), 'cm, p99', (abs[Math.floor(n * 0.99)] * 100).toFixed(2), 'cm, max', (abs[n - 1] * 100).toFixed(1), 'cm; wrong sign at +-0.3 m:', bad, '(' + ((bad / n) * 100).toFixed(2) + '%)');
}

// ---- write ------------------------------------------------------------------------------------------------
const delta = (A) => { const D = new A.constructor(A.length); for (let j = 0; j < H; j++) { let prev = 0; for (let i = 0; i < W; i++) { const o = j * W + i; D[o] = A[o] - prev; prev = A[o]; } } return D; };
const chans = [['e', eA, 'int16', 0.001], ['dLane', dA, 'int16', 0.01], ['theta', tA, 'uint16', null], ['track', rA, 'uint8', null], ['pond', gA, 'uint8', null], ['code', bA, 'uint8', null]];
const parts = [], layout = []; let off = 0;
for (const [name, A, type, scale] of chans) { const D = delta(A), buf = Buffer.from(D.buffer, D.byteOffset, D.byteLength); parts.push(buf); layout.push({ name, type, offset: off, scale }); off += buf.length; }
const gz = zlib.gzipSync(Buffer.concat(parts), { level: 9 });
fs.writeFileSync(path.join(out, 'street.bin'), gz);
const meta = { version: 1, file: 'street.bin', encoding: 'gzip, planar, row delta', x0: X0, z0: Z0, w: W, h: H, res: RES, eClamp: ECLAMP, channels: layout, rawBytes: off,
  note: 'e (m, negative on the carriageway), dLane (lanes 3.3 apart), theta code (0 none, else 1 + round(θ/π*65533)), track (R: m*255/4, 255 none), pond (G), code (B: 0 none 1 road 2 walk 3 path 4 ballast). tools/brisbane/bake-street.mjs',
  built: new Date().toISOString().slice(0, 10) };
fs.writeFileSync(path.join(out, 'street.json'), JSON.stringify(meta, null, 1));
log('street.bin', (gz.length / 1e6).toFixed(2), 'MB (raw', (off / 1e6).toFixed(1), 'MB)');
