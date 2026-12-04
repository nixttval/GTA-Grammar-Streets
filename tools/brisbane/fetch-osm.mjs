// Downloads OpenStreetMap data for the Brisbane corridor and cuts it to tools/brisbane/cache/osm.json.
// Source: BBBike's weekly Brisbane extract (the public Overpass servers refuse many cloud machines).
// Usage: node tools/brisbane/fetch-osm.mjs [--force]      (needs python3 with pyosmium: pip install osmium)
// Behind an HTTPS proxy on Node 22, run with NODE_USE_ENV_PROXY=1.
// Map data © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { execFileSync } from 'node:child_process';
const here = path.dirname(new URL(import.meta.url).pathname), cache = path.join(here, 'cache');
const base = 'https://download.bbbike.org/osm/bbbike/Brisbane/', pbf = path.join(cache, 'Brisbane.osm.pbf');
const force = process.argv.includes('--force');
fs.mkdirSync(cache, { recursive: true });
if (force || !fs.existsSync(pbf)) {
  console.log('downloading', base + 'Brisbane.osm.pbf');
  const buf = Buffer.from(await (await fetch(base + 'Brisbane.osm.pbf')).arrayBuffer());
  const sums = await (await fetch(base + 'CHECKSUM.txt')).text();
  const want = (sums.split('\n').find((l) => l.trim().endsWith(' Brisbane.osm.pbf')) || '').split(/\s+/)[0];
  const got = crypto.createHash('md5').update(buf).digest('hex');
  if (want && want !== got) throw new Error('checksum mismatch: ' + got + ' != ' + want);
  fs.writeFileSync(pbf, buf); console.log('saved', (buf.length / 1e6).toFixed(1), 'MB, md5', got);
}
execFileSync('python3', [path.join(here, 'extract_osm.py'), pbf], { stdio: 'inherit' });
