// ONE command that regenerates every Unreal export into tools/unreal/out, in the order the files depend on each other:
//
//   1. export-meshes.mjs      out/meshes/      GLBs + manifest.json + decks.bin (bridge deck tops)
//   2. export-terrain.mjs     out/terrain/     heightmap, weightmaps, landscape.json (carves under the decks from 1.)
//   3. export-placements.mjs  out/placements/  props, signals, lanes, spawns (heights from the landscape of 2.,
//                                              nothing under the low decks of 1.)
//   then out/BUILD.json (git commit, input fingerprints, timings, sizes) and out/ATTRIBUTION.txt.
//
//   cd tools/unreal && npm run export            (or: node tools/unreal/export-all.mjs)
//   node export-all.mjs --zip ../../GrammarStreets_UE_export.zip      also pack out/ into one zip (npm run pack)
//   node export-all.mjs --zip-only FILE          just pack the existing out/
//   node export-all.mjs --lidar                  let export-terrain use LiDAR GeoTIFFs (EXPERIMENTAL, see below)
//
// The three manifests must come from the SAME input files (public/data/brisbane, which another workflow rebuilds):
// the input fingerprints are taken before and after, and if the data moved during the run the whole run is repeated
// (once); if the manifests still disagree the command fails. ue/build_all.py checks the same thing inside Unreal.
//
// LiDAR is OFF by default here (export-terrain alone would use tiles found in tools/brisbane/cache/lidar): with LiDAR
// the landscape changes while the road / footpath meshes, buildings and props stay on the game's 2 m ground, so they
// would float or sink. Re-draping them on out/terrain/field.bin is not built yet.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fingerprint, ROOT, OUT, DATA } from './load.mjs';
import { attributionText } from './lib/modelled.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), flag = (k) => args.includes(k), arg = (k) => { const i = args.indexOf(k); return i < 0 ? null : args[i + 1]; };
const mb = (b) => (b / 1e6).toFixed(1) + ' MB';
const dirSize = (d) => { let s = 0, n = 0; if (!fs.existsSync(d)) return { bytes: 0, files: 0 }; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { const r = dirSize(p); s += r.bytes; n += r.files; } else { s += fs.statSync(p).size; n++; } } return { bytes: s, files: n }; };

function run(script, extra = []) {
  const t = Date.now();
  console.log(`\n=== node ${script} ${extra.join(' ')}`);
  const r = spawnSync(process.execPath, [path.join(HERE, script), ...extra], { stdio: 'inherit', cwd: HERE });
  if (r.status !== 0) { console.error(`\n!!! ${script} failed (exit ${r.status}); out/ is now incomplete. Fix the error above and run again.`); process.exit(r.status || 1); }
  return +((Date.now() - t) / 1000).toFixed(1);
}

// the inputs each manifest recorded, compared with each other and with the data now
function consistency() {
  const read = (f) => { const p = path.join(OUT, f); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null; };
  const M = { meshes: read('meshes/manifest.json'), terrain: read('terrain/landscape.json'), placements: read('placements/manifest.json') };
  const now = fingerprint(), keys = ['ground.json', 'ground.bin', 'class.bin', 'surfaces.bin', 'map.json', 'street.json', 'street.bin'], bad = [];
  for (const [name, m] of Object.entries(M)) {
    if (!m) { bad.push(`${name}: manifest missing`); continue; }
    for (const k of keys) if ((m.inputs?.[k]?.sha256 || null) !== (now[k]?.sha256 || null)) bad.push(`${name}: ${k} ${m.inputs?.[k]?.sha256 || '-'} vs now ${now[k]?.sha256 || '-'}`);
  }
  if (M.terrain && M.meshes && M.terrain.decks?.sha256 !== M.meshes.decks?.sha256) bad.push(`terrain carved decks.bin ${M.terrain.decks?.sha256} but meshes wrote ${M.meshes.decks?.sha256}`);
  if (M.terrain?.lidar) bad.push('terrain uses LiDAR heights but meshes / placements use the 2 m ground (re-drape not built): run without --lidar');
  return { ok: !bad.length, problems: bad, now };
}

function gitInfo() {
  const g = (...a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
  const sha = g('rev-parse', 'HEAD'), branch = g('rev-parse', '--abbrev-ref', 'HEAD');
  const dirty = g('status', '--porcelain', '--', 'public/data/brisbane', 'src', 'tools/unreal', 'tools/brisbane');
  return { commit: sha, branch, dirty: dirty === null ? null : dirty.length > 0, dirtyFiles: dirty ? dirty.split('\n').length : 0,
    note: dirty ? 'the export was made from UNCOMMITTED files: commit them so the same out/ can be rebuilt from git' : 'clean' };
}

// ---- a small streaming zip writer (deflate; no dependencies, works on Windows too) ------------------------------------
const crcTable = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
const crc32 = zlib.crc32 || ((buf) => { let c = -1; for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; });
function zipDir(dir, file, prefix) {
  const list = []; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else list.push(p); } }; walk(dir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const fd = fs.openSync(file, 'w'), central = []; let off = 0;
  const dosTime = (d) => [((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff, (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff];
  for (const p of list) {
    const name = Buffer.from(prefix + path.relative(dir, p).split(path.sep).join('/'), 'utf8'), data = fs.readFileSync(p), crc = crc32(data) >>> 0;
    const comp = zlib.deflateRawSync(data, { level: 6 }), store = comp.length >= data.length, body = store ? data : comp, [tm, dt] = dosTime(fs.statSync(p).mtime);
    if (off + body.length > 0xfffffff0) throw new Error('zip over 4 GB: not supported by this writer');
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(store ? 0 : 8, 8); h.writeUInt16LE(tm, 10); h.writeUInt16LE(dt, 12);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
    fs.writeSync(fd, h); fs.writeSync(fd, name); fs.writeSync(fd, body);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(store ? 0 : 8, 10); c.writeUInt16LE(tm, 12); c.writeUInt16LE(dt, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
    central.push(Buffer.concat([c, name])); off += 30 + name.length + body.length;
  }
  const cd = Buffer.concat(central); fs.writeSync(fd, cd);
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(list.length, 8); e.writeUInt16LE(list.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  fs.writeSync(fd, e); fs.closeSync(fd);
  return { file, files: list.length, bytes: fs.statSync(file).size };
}

// ---------------------------------------------------------------------------------------------------------------------
if (flag('--zip-only')) { const r = zipDir(OUT, path.resolve(arg('--zip-only')), 'out/'); console.log('zipped', r.files, 'files ->', r.file, mb(r.bytes)); process.exit(0); }

const T0 = Date.now(), timings = [];
let attempt = 0, check;
do {
  attempt++;
  const before = fingerprint();
  // (a filtered mesh run leaves manifest.partial.json; a full run supersedes it)
  fs.rmSync(path.join(OUT, 'meshes', 'manifest.partial.json'), { force: true });
  const t = { attempt };
  t.meshesS = run('export-meshes.mjs');
  t.terrainS = run('export-terrain.mjs', flag('--lidar') ? [] : ['--no-lidar']);
  t.placementsS = run('export-placements.mjs', flag('--no-render') ? ['--no-render'] : []);
  timings.push(t);
  check = consistency();
  const moved = Object.keys(before).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(check.now[k]));
  if (check.ok && !moved.length) break;
  console.warn(`\n!!! the input data changed during the run (${moved.join(', ') || 'manifests disagree'}): ${check.problems.slice(0, 6).join('; ')}`);
  if (attempt >= 2) { console.error('!!! still inconsistent after a second run: wait until the data stops changing (another workflow is rebuilding public/data/brisbane) and run again.'); process.exit(2); }
  console.warn('!!! running everything once more');
} while (true);

const map = JSON.parse(fs.readFileSync(path.join(DATA, 'map.json'), 'utf8'));
fs.writeFileSync(path.join(OUT, 'ATTRIBUTION.txt'), attributionText(map));
const sizes = Object.fromEntries(['meshes', 'terrain', 'placements'].map((d) => [d, dirSize(path.join(OUT, d))]));
const build = {
  generator: 'tools/unreal/export-all.mjs', when: new Date().toISOString(), node: process.version, platform: process.platform,
  git: gitInfo(), inputs: check.now, consistent: check.ok, attempts: attempt, timingsS: timings, totalS: +((Date.now() - T0) / 1000).toFixed(1), sizes,
  order: ['export-meshes.mjs', 'export-terrain.mjs --no-lidar', 'export-placements.mjs'], lidar: flag('--lidar'),
};
fs.writeFileSync(path.join(OUT, 'BUILD.json'), JSON.stringify(build, null, 1));
console.log('\n=== export-all done in', build.totalS, 's:', Object.entries(sizes).map(([k, v]) => `${k} ${v.files} files ${mb(v.bytes)}`).join(', '), '| git', build.git.commit ? build.git.commit.slice(0, 10) : '(not a git checkout)', build.git.dirty ? '(UNCOMMITTED changes)' : '');
if (arg('--zip')) { const r = zipDir(OUT, path.resolve(arg('--zip')), 'out/'); console.log('zipped', r.files, 'files ->', r.file, mb(r.bytes)); }
