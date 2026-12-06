// Loads the Brisbane map data in Node for the Unreal exporters.
//
// Two sources, and the difference matters:
//   'level' (default): the game's own loader, src/data/brisbane/index.js, through tools/brisbane/node-level.mjs. At
//     load it REPAIRS the raw files: the ground under the CBD towers (the 4 m DEM is a surface model), building
//     base / y0 / top to follow that ground, pond levels and beds, and lawn cells next to city buildings repaved.
//     That is what the game draws, so it is what Unreal should get.
//   'raw': the files decoded directly (decoders as tools/brisbane/surfaces-format.md). Used as a fallback when the
//     level module does not load (it is under concurrent editing), and to measure what the repairs change.
// Either way the result has the same shape: { source, meta, map, ground: { x0, z0, nx, nz, cell, F }, terrainY,
//   cls: { cols, rows, data }, surfaces: { kinds, tile, tiles }, lift, waterY, level? }.
// terrainY is ground.json interp 'tri2' (the plane of the 2 m cell's triangle), the rule the surfaces were cut on:
// surface vertices draped at terrainY + lift are exact only with it.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import module from 'node:module'; import { fileURLToPath, pathToFileURL } from 'node:url';

// (fileURLToPath, not URL.pathname: the exporters are meant to run on the user's Windows PC too, where
// URL.pathname gives '/C:/...')
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const DATA = path.join(ROOT, 'public/data/brisbane');
export const CACHE = path.join(ROOT, 'tools/brisbane/cache');
export const OUT = path.join(ROOT, 'tools/unreal/out');

// FRESH CLONE / ZIP: the exporters import the game's own modules (src/world/brisbane/*.js), and those import 'three'
// and 'earcut' by bare name. Node resolves a bare name from the IMPORTING file's folder upwards, i.e. from src/ to the
// repo root's node_modules, which only exists after a `pnpm install` at the repo root. So that `pnpm install` in
// tools/unreal alone is enough, a resolve hook retries those two packages from tools/unreal/node_modules when the
// normal lookup fails (same major versions as the root package.json: three ^0.187, earcut ^3). Nothing changes when
// the root install exists: the hook only acts on ERR_MODULE_NOT_FOUND.
{
  const major = +process.versions.node.split('.')[0];
  if (major < 20) throw new Error(`tools/unreal needs Node 20.6 or newer (Node 22 LTS recommended); this is ${process.version}`);
  const UNREAL_PKG = pathToFileURL(path.join(ROOT, 'tools/unreal/package.json')).href, BARE = /^(three|earcut)(\/|$)/;
  if (typeof module.registerHooks === 'function') {
    module.registerHooks({ resolve(spec, ctx, next) {
      try { return next(spec, ctx); } catch (e) { if (e?.code === 'ERR_MODULE_NOT_FOUND' && BARE.test(spec)) return next(spec, { ...ctx, parentURL: UNREAL_PKG }); throw e; }
    } });
  } else if (typeof module.register === 'function') {
    module.register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { try { return await n(s, c); } catch (e) { if (e && e.code === 'ERR_MODULE_NOT_FOUND' && /^(three|earcut)(\\/|$)/.test(s)) return n(s, { ...c, parentURL: ${JSON.stringify(UNREAL_PKG)} }); throw e; } }`));
  }
}

const readBuf = (f) => { const b = fs.readFileSync(path.join(DATA, f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

// size, mtime and sha256 of each input, so an export can say exactly which build of the data it came from (the
// data is rebuilt by another workflow while we work)
export function fingerprint(files = ['ground.json', 'ground.bin', 'class.bin', 'surfaces.bin', 'map.json', 'street.json', 'street.bin']) {
  const out = {};
  for (const f of files) {
    const p = path.join(DATA, f); if (!fs.existsSync(p)) { out[f] = null; continue; }
    const st = fs.statSync(p); out[f] = { bytes: st.size, mtime: st.mtime.toISOString(), sha256: crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0, 16) };
  }
  return out;
}

// tri2 interpolation over a node array A (nx * nz, row-major from (x0, z0), cell metres)
export function makeTerrainY(A, x0, z0, nx, nz, C) {
  return (x, z) => {
    let fx = (x - x0) / C, fz = (z - z0) / C;
    fx = fx < 0 ? 0 : fx > nx - 1.0001 ? nx - 1.0001 : fx; fz = fz < 0 ? 0 : fz > nz - 1.0001 ? nz - 1.0001 : fz;
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * nx + i;
    const a = A[k], b = A[k + 1], c = A[k + nx + 1], d = A[k + nx];   // (i,j) (i+1,j) (i+1,j+1) (i,j+1)
    if ((i + j) & 1) return u + v <= 1 ? a + (b - a) * u + (d - a) * v : c + (d - c) * (1 - u) + (b - c) * (1 - v);
    return u >= v ? a + (b - a) * u + (c - b) * v : a + (d - a) * v + (c - d) * u;
  };
}

export function decodeSurfaces(meta, buf) {
  const S = meta.surf; if (!S || S.version !== 2) throw new Error('surfaces.bin is not version 2');
  const T = new Int32Array(buf, S.table[0], S.table[1] * 7), V = new Uint16Array(buf, S.verts[0], S.verts[1] * 2), I = new Uint16Array(buf, S.index[0], S.index[1]);
  const tiles = Object.fromEntries(S.kinds.map((k) => [k, []]));
  for (let r = 0; r < S.table[1]; r++) {
    const o = r * 7, kind = T[o], tx = T[o + 1], tz = T[o + 2], v0 = T[o + 3], nv = T[o + 4], i0 = T[o + 5], ni = T[o + 6], x0 = tx * S.tile, z0 = tz * S.tile;
    const xz = new Float32Array(nv * 2);
    for (let k = 0; k < nv; k++) { xz[k * 2] = x0 + V[(v0 + k) * 2] * S.unit; xz[k * 2 + 1] = z0 + V[(v0 + k) * 2 + 1] * S.unit; }
    tiles[S.kinds[kind]].push({ tx, tz, x0, z0, xz, idx: I.subarray(i0, i0 + ni) });
  }
  return { kinds: S.kinds, tile: S.tile, tiles };
}

export function loadRaw() {
  const meta = JSON.parse(Buffer.from(readBuf('ground.json')).toString()), map = JSON.parse(Buffer.from(readBuf('map.json')).toString());
  const GQ = new Uint16Array(readBuf('ground.bin')), F = new Float32Array(GQ.length);
  for (let i = 0; i < GQ.length; i++) F[i] = GQ[i] * meta.scale + meta.base;
  if (F.length !== meta.nx * meta.nz) throw new Error(`ground.bin has ${F.length} nodes, ground.json says ${meta.nx}x${meta.nz}`);
  const cls = new Uint8Array(readBuf('class.bin'));
  if (cls.length !== meta.classCols * meta.classRows) throw new Error('class.bin size mismatch');
  const ground = { x0: meta.x0, z0: meta.z0, nx: meta.nx, nz: meta.nz, cell: meta.cell, F };
  return {
    source: 'raw', meta, map, ground, terrainY: makeTerrainY(F, meta.x0, meta.z0, meta.nx, meta.nz, meta.cell),
    cls: { cols: meta.classCols, rows: meta.classRows, cell: meta.cell, data: cls },
    surfaces: decodeSurfaces(meta, readBuf('surfaces.bin')), lift: meta.lift, waterY: meta.waterY,
  };
}

// The game's level (repaired). The level module fetches '/data/brisbane/<file>' at import time; this shim serves
// those from public/ (as tools/brisbane/node-level.mjs does, but with Windows-safe paths and without depending on
// that file) and puts the real fetch back afterwards.
export async function loadLevelData() {
  const realFetch = globalThis.fetch, pub = path.join(ROOT, 'public');
  globalThis.fetch = async (u) => {
    const s = String(u); if (!/^\/|^https?:\/\/(localhost|127\.0\.0\.1)/.test(s)) return realFetch(u);
    const f = path.join(pub, decodeURIComponent(s.replace(/^https?:\/\/[^/]+/, '').split('?')[0]));
    if (!fs.existsSync(f)) return { ok: false, status: 404, json: async () => { throw new Error('404 ' + s); }, arrayBuffer: async () => { throw new Error('404 ' + s); } };
    const b = fs.readFileSync(f);
    return { ok: true, status: 200, json: async () => JSON.parse(b.toString()), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), body: new Blob([b]).stream() };
  };
  try {
    const level = (await import(pathToFileURL(path.join(ROOT, 'src/data/brisbane/index.js')).href)).level;
    const meta = JSON.parse(Buffer.from(readBuf('ground.json')).toString());
    const g = level.groundField;
    // the level's class array is module-private; coverAt reads it (repaved cells included), so rebuild it from that
    const cols = meta.classCols, rows = meta.classRows, data = new Uint8Array(cols * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) data[j * cols + i] = level.coverAt(g.x0 + (i + 0.5) * g.cell, g.z0 + (j + 0.5) * g.cell);
    return {
      source: 'level', meta, map: level.map, level, ground: { x0: g.x0, z0: g.z0, nx: g.nx, nz: g.nz, cell: g.cell, F: g.data }, terrainY: level.terrainY,
      cls: { cols, rows, cell: g.cell, data }, surfaces: { kinds: level.surfaces.kinds, tile: level.surfaces.tile, tiles: level.surfaces.tiles },
      lift: g.lift, waterY: level.waterY,
    };
  } finally { globalThis.fetch = realFetch; }
}

// load({ source: 'level' | 'raw' }): 'level' falls back to 'raw' LOUDLY if the game's module throws.
export async function load({ source = 'level' } = {}) {
  if (source === 'raw') return loadRaw();
  try { return await loadLevelData(); }
  catch (e) {
    console.warn('\n!!! [unreal/load] the game level module failed to load; FALLING BACK TO RAW DATA (no DTM / building / pond / paving repairs).\n!!! ' + (e.stack || e).toString().split('\n').slice(0, 3).join('\n!!! ') + '\n');
    const d = loadRaw(); d.fallback = String(e.message || e); return d;
  }
}

// The kerb faces as the game builds them (surfaces-format.md "Kerb kind"): quads P0 / P1 from y - 0.45 to y + lift.walk
export const KERB_DEPTH = 0.45;
