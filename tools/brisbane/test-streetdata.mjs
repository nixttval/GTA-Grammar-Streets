// Checks src/world/brisbane/streetdata.js, heights.js and the baked street field against what is on the ground.
// Usage: node tools/brisbane/test-streetdata.mjs   (exit code 1 on a failed check)
import { loadLevel } from './node-level.mjs';
import { makeStreetData } from '../../src/world/brisbane/streetdata.js';
import { floorDatum } from '../../src/world/brisbane/heights.js';
import { makeStreetField } from '../../src/materials/noise.js';

const L = await loadLevel();
const SD = makeStreetData(L);
console.log('stats', JSON.stringify(SD.stats, null, 1));
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const deg = (a) => Math.round((a * 180) / Math.PI);
const describe = (J) => `J${J.id} (${J.x.toFixed(0)}, ${J.z.toFixed(0)}) ${J.control}, r ${J.r.toFixed(1)} m: ` +
  J.arms.map((A) => `${A.name || '?'} ${deg(A.bearing)}° in ${A.lanesIn} out ${A.lanesOut}${A.signal ? ' [sig]' : A.control ? ' [' + A.control + ']' : ''}${A.crossing ? ' x:' + A.crossing.kind : ''}`).join(' | ');
const junction = (...names) => SD.junctions.filter((J) => names.every((n) => J.names.includes(n)));

console.log('\nknown junctions');
for (const [a, b, why] of [
  ['Gregory Terrace', 'College Road', 'BGS corner: College Rd, Gregory Tce and Wickham Tce meet at one set of lights'],
  ['Roma Street', 'Ann Street', 'Roma St / Albert St: in OSM Roma St runs into Ann St at the top of Albert St (Albert St there is a shared zone off Ann St)'],
  ['Adelaide Street', 'Edward Street', ''], ['Ann Street', 'Edward Street', ''], ['Turbot Street', 'George Street', ''], ['Adelaide Street', 'Albert Street', ''],
]) {
  const js = junction(a, b);
  check(js.length >= 1, `${a} / ${b}${why ? ' (' + why + ')' : ''}`);
  for (const J of js) { console.log('         ' + describe(J)); check(J.control === 'signals' && J.arms.length >= 3 && J.arms.length <= 5, `  signalised, ${J.arms.length} arms`); }
}
// Queen St / George St: Queen St is the pedestrian mall from George St (map.paths), so no road junction: a mid-block
// signal crossing on George St at the mall's end
{
  const x = SD.crossings.filter((c) => c.kind === 'signal' && SD.roads[c.ri].name === 'George Street' && Math.hypot(c.x - 250, c.z - 823) < 20);
  check(x.length >= 1, `Queen St (mall) / George St: signal crossing on George St at the mall (${x.map((c) => c.id + ' ' + (c.midblock ? 'mid-block' : 'J' + c.junction)).join(', ')})`);
}

console.log('\nleft-hand traffic');
{
  const g = SD.roads.find((r) => r.name === 'George Street' && !r.oneway && r.n === 4);
  check(!!g && g.lanes[0].dir === 1 && g.lanes[0].off > 0 && g.lanes[3].dir === -1 && g.lanes[3].off < 0, `George St (two-way, 4 lanes): along-pts lanes on the left, offsets ${g && g.lanes.map((l) => l.off + '/' + l.dir).join(' ')}`);
  // stop lines lie on the inbound (left-of-travel) side: the stop line's midpoint is to the left of its traffic heading
  let ok = 0, n = 0;
  for (const J of SD.junctions) for (const A of J.arms) if (A.stop && A.lanesOut && A.lanesIn) {
    const P = A.parts.find((q) => q.lanesIn > 0), R = SD.roads[P.ri]; if (R.oneway) continue;
    const c = SD.nearestRoad(A.stop.x, A.stop.z, 30, (r) => r.ri === P.ri); if (!c) continue;
    const h = A.stop.heading, side = (A.stop.x - c.x) * Math.cos(h) - (A.stop.z - c.z) * Math.sin(h); n++; if (side > 0) ok++;
  }
  check(n > 50 && ok / n > 0.95, `two-way stop lines on the left of their traffic: ${ok} / ${n}`);
}

console.log('\nkerbs, crossings, stops, parking, fronts');
check(SD.runs.length > 2000 && SD.stats.kerbKm > 120, `${SD.runs.length} kerb runs, ${SD.stats.kerbKm} km; ${SD.corners.length} corners; ${SD.backs.length} footpath back edges`);
check(SD.runs.filter((r) => r.ri >= 0).length / SD.runs.length > 0.97, `kerb runs with a road: ${SD.runs.filter((r) => r.ri >= 0).length} / ${SD.runs.length}`);
check(SD.crossings.length > 900, `${SD.crossings.length} crossings ${JSON.stringify(SD.stats.crossings)}`);
check(SD.busStops.length > 150, `${SD.busStops.length} bus stops on kerbs`);
check(SD.stats.parkingKm > 5, `${SD.stats.parkingKm} km of kerbside parking`);
{
  // a run's at(): n points to the road, inset moves onto the footpath
  let ok = 0, n = 0;
  for (const r of SD.runs) if (r.len > 6) { n++; const p = r.at(r.len / 2, 0), q = r.at(r.len / 2, 1.0); if (L.maskAt(p.x + p.nx * 0.7, p.z + p.nz * 0.7) === 1 && L.maskAt(q.x, q.z) === 2 && Math.abs(q.y - p.y - SD.kerbH) < 0.3) ok++; }
  check(ok / n > 0.95, `run.at(): road ahead of n, footpath at inset 1 m, kerb height step: ${ok} / ${n}`);
}
{
  let agree = 0, n = 0;
  for (let bi = 0; bi < L.map.buildings.length; bi++) { const b = L.map.buildings[bi], m = SD.fronts.main(bi); if (!b.addrStreet || !m) continue; n++; if (m.street === b.addrStreet || SD.fronts.of(bi).some((f) => (f.kind === 'street' || f.kind === 'setback') && f.street === b.addrStreet)) agree++; }
  check(n > 300 && agree / n > 0.8, `fronts: a street front named as the building's addr:street for ${agree} / ${n}`);
}

{
  // stop lines: complete shapes only
  let n = 0, bad = 0;
  for (const J of SD.junctions) for (const A of J.arms) if (A.stop) { n++; if (![A.stop.heading, A.stop.ax, A.stop.az, A.stop.bx, A.stop.bz, A.stop.x, A.stop.z].every(Number.isFinite)) bad++; }
  check(n > 300 && !bad, `stop lines: ${n}, incomplete ${bad}`);
}
{
  // fronts: the outward normal points out of the footprint
  const inRing = (x, z, r) => { let c = false; for (let k = 0, m = r.length - 1; k < r.length; m = k++) { const a = r[k], b = r[m]; if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  let n = 0, out = 0;
  for (let bi = 0; bi < L.map.buildings.length; bi++) for (const f of SD.fronts.of(bi)) if (f.len > 2) { n++; if (!inRing((f.ax + f.bx) / 2 + f.nx * 0.3, (f.az + f.bz) / 2 + f.nz * 0.3, L.map.buildings[bi].ring)) out++; }
  check(out / n > 0.98, `fronts: outward normals leave the footprint for ${out} / ${n} edges`);
}

console.log('\nheights (facade datum)');
{
  const kinds = {}; let bad = 0;
  for (const b of L.map.buildings) { const d = floorDatum(b, SD); kinds[d.kind] = (kinds[d.kind] || 0) + 1; if (!(d.datum >= b.base - 0.01 && d.datum <= b.top) || d.floors < 1) bad++; }
  check(!bad, `floorDatum for every building, datum within base..top: ${JSON.stringify(kinds)}, bad ${bad}`);
}

console.log('\nstreet field');
if (!L.streetField) check(false, 'level.streetField (run node tools/brisbane/bake-street.mjs)');
else {
  const f = makeStreetField(L.streetField), abs = []; let wrong = 0, n = 0;
  for (const r of SD.runs) for (let s = 1; s < r.len - 1; s += 9) {
    const p = r.at(s, 0); if (SD.junctionAt(p.x, p.z, 2) || SD.cornersNear(p.x, p.z, 3).length) continue;
    n++; abs.push(Math.abs(f.js(p.x, p.z).e)); if (!(f.js(p.x + p.nx * 0.3, p.z + p.nz * 0.3).e < 0 && f.js(p.x - p.nx * 0.3, p.z - p.nz * 0.3).e > 0)) wrong++;
  }
  abs.sort((a, b) => a - b);
  check(abs[Math.floor(n * 0.99)] < 0.08 && wrong / n < 0.01, `CPU twin at ${n} kerb points: |e| p50 ${(abs[n >> 1] * 100).toFixed(2)} cm, p99 ${(abs[Math.floor(n * 0.99)] * 100).toFixed(2)} cm; sign wrong at +-0.3 m ${wrong}`);
  // wheel tracks run on through mid-block way splits (degree-2 joins of one street outside junction boxes)
  const deg = new Map(); for (const r of L.roads) r.nodes.forEach((nd, k) => deg.set(nd, (deg.get(nd) || 0) + (k === 0 || k === r.nodes.length - 1 ? 1 : 2)));
  let nj = 0, cut = 0;
  for (const r of L.roads) for (const k of [0, r.nodes.length - 1]) {
    if (deg.get(r.nodes[k]) !== 2 || r.roundabout) continue; const [x, z] = r.pts[k];
    if (SD.junctionAt(x, z, 8) || SD.crossingsNear(x, z, 6).length) continue;
    const t = f.js(x, z); if (t.e > -1.5) continue;   // (on the carriageway, away from the kerb)
    nj++; if (!(t.tE < 3.9)) cut++;
  }
  check(nj > 100 && cut / nj < 0.05, `tracks continue through ${nj - cut} / ${nj} mid-block way joins`);
  const sf = L.streetField; check(sf.w <= 4096 && sf.h <= 4096, `${sf.w} x ${sf.h} texels at ${sf.res} m`);
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
