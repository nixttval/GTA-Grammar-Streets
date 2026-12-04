// Builds public/data/brisbane/terrain.bin: a height grid for the Brisbane corridor, from the free AWS Terrain Tiles
// (Terrarium encoding, https://registry.opendata.aws/terrain-tiles/, zoom 15, about 4 m a pixel here).
// Usage: node tools/brisbane/fetch-dem.mjs   (tiles are cached in tools/brisbane/cache/terrarium)
import fs from 'node:fs'; import path from 'node:path'; import { PNG } from 'pngjs';
import { EXTENT, toLatLon } from './geo.mjs';
const Z = 15, SPACING = 4, MARGIN = 160;   // metres per sample; margin beyond the bbox so the edge of the map has hills
const here = path.dirname(new URL(import.meta.url).pathname), cache = path.join(here, 'cache/terrarium');
const out = path.join(here, 'cache');
const lon2px = (lon) => (lon + 180) / 360 * 256 * 2 ** Z;
const lat2px = (lat) => { const s = Math.sin(lat * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * 2 ** Z; };
const minX = Math.floor((EXTENT.minX - MARGIN) / SPACING) * SPACING, minZ = Math.floor((EXTENT.minZ - MARGIN) / SPACING) * SPACING;
const nx = Math.ceil((EXTENT.maxX + MARGIN - minX) / SPACING) + 1, nz = Math.ceil((EXTENT.maxZ + MARGIN - minZ) / SPACING) + 1;
const tiles = new Map();
async function tile(tx, ty) {
  const key = tx + '/' + ty; if (tiles.has(key)) return tiles.get(key);
  const f = path.join(cache, String(Z), String(tx), ty + '.png');
  if (!fs.existsSync(f)) {
    const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${tx}/${ty}.png`;
    for (let i = 0; ; i++) { try { const r = await fetch(url); if (!r.ok) throw new Error(r.status + ' ' + url); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); break; } catch (e) { if (i > 3) throw e; await new Promise((r) => setTimeout(r, 1000 * 2 ** i)); } }
  }
  const png = PNG.sync.read(fs.readFileSync(f)), h = new Float32Array(256 * 256);
  for (let i = 0; i < h.length; i++) h[i] = png.data[i * 4] * 256 + png.data[i * 4 + 1] + png.data[i * 4 + 2] / 256 - 32768;
  tiles.set(key, h); return h;
}
async function px(gx, gy) { const tx = Math.floor(gx / 256), ty = Math.floor(gy / 256); return (await tile(tx, ty))[(gy - ty * 256) * 256 + (gx - tx * 256)]; }
const H = new Float32Array(nx * nz); let lo = 1e9, hi = -1e9;
for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
  const [lat, lon] = toLatLon(minX + i * SPACING, minZ + j * SPACING), fx = lon2px(lon) - 0.5, fy = lat2px(lat) - 0.5;
  const x0 = Math.floor(fx), y0 = Math.floor(fy), u = fx - x0, v = fy - y0;
  const h = (await px(x0, y0)) * (1 - u) * (1 - v) + (await px(x0 + 1, y0)) * u * (1 - v) + (await px(x0, y0 + 1)) * (1 - u) * v + (await px(x0 + 1, y0 + 1)) * u * v;
  H[j * nx + i] = h; lo = Math.min(lo, h); hi = Math.max(hi, h);
}
// The source has holes (pits hundreds of metres deep). Replace any sample far from its neighbourhood median, then
// floor at the river bed: the Brisbane River here is a few metres deep and the game draws water over it anyway.
for (let pass = 0; pass < 3; pass++) {
  const src = H.slice(), win = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    win.length = 0;
    for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii < nx && jj < nz) win.push(src[jj * nx + ii]); }
    win.sort((p, q) => p - q); const med = win[win.length >> 1];
    if (Math.abs(src[j * nx + i] - med) > 6) H[j * nx + i] = med;
  }
}
lo = 1e9; hi = -1e9; for (let i = 0; i < H.length; i++) { H[i] = Math.max(-3, H[i]); lo = Math.min(lo, H[i]); hi = Math.max(hi, H[i]); }
// stored as uint16 centimetres above `base`
const base = Math.floor(lo) - 1, q = new Uint16Array(H.length);
for (let i = 0; i < H.length; i++) q[i] = Math.round((H[i] - base) * 100);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'dem.bin'), Buffer.from(q.buffer));
const meta = { source: 'AWS Terrain Tiles (Terrarium), zoom ' + Z, spacing: SPACING, minX, minZ, nx, nz, base, scale: 0.01, min: +lo.toFixed(2), max: +hi.toFixed(2) };
fs.writeFileSync(path.join(out, 'dem.json'), JSON.stringify(meta, null, 1));
console.log('terrain', nx + 'x' + nz, 'samples, heights', lo.toFixed(1), 'to', hi.toFixed(1), 'm,', tiles.size, 'tiles');
