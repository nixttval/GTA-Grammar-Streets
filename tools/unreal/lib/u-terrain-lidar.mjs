// ELVIS LiDAR DEM GeoTIFF reader + resampler onto the Unreal landscape grid (game frame metres).
//
// Expected input (downloaded on the PC from https://elevation.fsdf.org.au, "Brisbane ... 1 m DEM"): single-band
// Float32 GeoTIFFs, 1 m pixels, usually 1 km x 1 km tiles, bare-earth heights in metres AHD, projected in
//   EPSG:7856  GDA2020 / MGA zone 56   (current ELVIS deliveries), or
//   EPSG:28356 GDA94 / MGA zone 56     (older surveys; still common for Brisbane City LiDAR 2009-2014).
// The CRS is READ FROM EACH FILE'S GeoKeys (ProjectedCSTypeGeoKey), never assumed from the name: the two differ by
// about 1.5 m on the ground (GDA2020 coordinates of a place are ~0.6 m east and ~1.4 m north of its GDA94 ones in
// Brisbane, measured with the transform below), which would put kerbs in the wrong place. A file with no projected
// CRS key is refused unless the caller passes assumeEpsg.
//
// Reprojection to our frame: landscape node (game x, z) -> lat/lon with tools/brisbane/geo.mjs toLatLon (the game's
// equirectangular frame around ORIGIN) -> MGA56 easting/northing with proj4 -> bilinear sample in the tile.
// Datums: our lat/lon came from OSM (WGS84). GDA2020 is treated as equal to WGS84 (they agree to a few cm at the
// 2020 epoch; plate motion since adds ~7 cm/yr, i.e. ~0.4 m by 2026, below the OSM mapping noise). GDA94 goes
// through the ICSM 7-parameter GDA94->GDA2020 transform (position-vector rotations in arcsec, as proj's +towgs84;
// sign checked: it moves Brisbane 0.60 m E, 1.39 m N, the published ~1.5 m north-east shift).
// Heights: AHD (Australian Height Datum) metres, the same datum the game's ground approximates; no vertical shift.
import fs from 'node:fs'; import path from 'node:path';
import { fromArrayBuffer } from 'geotiff'; import proj4 from 'proj4';
import { toLatLon } from '../../brisbane/geo.mjs';

export const CRS = {
  7856: { name: 'GDA2020 / MGA zone 56', def: '+proj=utm +zone=56 +south +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs' },
  28356: { name: 'GDA94 / MGA zone 56', def: '+proj=utm +zone=56 +south +ellps=GRS80 +towgs84=0.06155,-0.01087,-0.04019,0.0394924,0.0327221,0.0328979,-0.009994 +units=m +no_defs' },
};

export function findTiffs(dir) {
  if (!dir || !fs.existsSync(dir)) return [];
  const out = []; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.tiff?$/i.test(e.name)) out.push(p); } };
  walk(dir); return out.sort();
}

// Read one tile fully into memory (a 1 km 1 m tile is 4 MB of Float32).
export async function readTile(file, { assumeEpsg } = {}) {
  const b = fs.readFileSync(file), tiff = await fromArrayBuffer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), img = await tiff.getImage();
  const keys = img.getGeoKeys() || {};
  let epsg = keys.ProjectedCSTypeGeoKey;
  if (!epsg || epsg === 32767) {
    if (!assumeEpsg) throw new Error(`${file}: no ProjectedCSTypeGeoKey (keys ${JSON.stringify(keys)}); pass --lidar-epsg 7856 or 28356 if you know it`);
    epsg = assumeEpsg; console.warn(`!!! [lidar] ${path.basename(file)} has no projected CRS key; ASSUMING EPSG:${epsg}`);
  }
  if (!CRS[epsg]) throw new Error(`${file}: CRS EPSG:${epsg} not supported (expected 7856 GDA2020/MGA56 or 28356 GDA94/MGA56); reproject it with gdalwarp -t_srs EPSG:7856 first`);
  const [ox, oy] = img.getOrigin(), [rx, ry] = img.getResolution(), w = img.getWidth(), h = img.getHeight();
  // GTRasterTypeGeoKey 2 = PixelIsPoint: the tie point is the CENTRE of pixel (0,0), not its corner. GeoTIFF.js's
  // getOrigin returns the tie point as written, so shift by half a pixel to get the corner for point-type files.
  const isPoint = keys.GTRasterTypeGeoKey === 2, cx = isPoint ? ox - rx / 2 : ox, cy = isPoint ? oy - ry / 2 : oy;
  const nd = img.getGDALNoData(), [band] = await img.readRasters({ samples: [0] });
  const data = band instanceof Float32Array ? band : Float32Array.from(band);
  // pixel (i, j) centre in projected metres: E = cx + (i + 0.5) * rx, N = cy + (j + 0.5) * ry (ry < 0, north-up)
  return { file, epsg, w, h, cx, cy, rx, ry, nodata: nd, data, bbox: [Math.min(cx, cx + w * rx), Math.min(cy, cy + h * ry), Math.max(cx, cx + w * rx), Math.max(cy, cy + h * ry)] };
}

const valid = (v, nd) => Number.isFinite(v) && v > -1000 && v < 10000 && (nd == null || v !== nd);
// One pixel's value at a projected point, from whichever tile (same CRS) holds it; NaN if none / nodata.
function pixelAt(tiles, E, N) {
  for (const t of tiles) {
    const i = Math.floor((E - t.cx) / t.rx), j = Math.floor((N - t.cy) / t.ry);
    if (i < 0 || j < 0 || i >= t.w || j >= t.h) continue;
    const v = t.data[j * t.w + i]; if (valid(v, t.nodata)) return v;
  }
  return NaN;
}
// Bilinear between pixel centres. The 4 neighbours are fetched from whichever tile holds each, so the half-pixel
// strip along a seam between adjacent tiles is sampled across it (taking all 4 from one tile would leave a 1 m gap at
// every seam, which the coverage blend would then widen to ~32 m of fallback ground).
function sampleAt(t, tiles, E, N) {
  const fx = (E - t.cx) / t.rx - 0.5, fy = (N - t.cy) / t.ry - 0.5, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
  const at = (ii, jj) => { if (ii >= 0 && jj >= 0 && ii < t.w && jj < t.h) { const x = t.data[jj * t.w + ii]; if (valid(x, t.nodata)) return x; } return pixelAt(tiles, t.cx + (ii + 0.5) * t.rx, t.cy + (jj + 0.5) * t.ry); };
  const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
  if (a !== a || b !== b || c !== c || d !== d) return NaN;
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

// Resample every node of grid { originX, originZ, nx, nz, step } (game metres). Returns { H: Float32Array (NaN where
// no tile has valid data), tiles: [...summaries], covered }.
export async function resampleLidar(files, grid, { assumeEpsg, log = console.log } = {}) {
  const tiles = [];
  for (const f of files) { const t = await readTile(f, { assumeEpsg }); tiles.push(t); log(`  [lidar] ${path.basename(f)} EPSG:${t.epsg} ${t.w}x${t.h} @ ${Math.abs(t.rx)} m, bbox ${t.bbox.map((v) => v.toFixed(0)).join(',')}`); }
  const byEpsg = {}; for (const t of tiles) (byEpsg[t.epsg] ||= []).push(t);
  const fwd = Object.fromEntries([...new Set(tiles.map((t) => t.epsg))].map((e) => [e, proj4('WGS84', CRS[e].def)]));
  const { originX, originZ, nx, nz, step = 1 } = grid, H = new Float32Array(nx * nz).fill(NaN);
  let covered = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const [lat, lon] = toLatLon(originX + i * step, originZ + j * step), pr = {};
    for (const t of tiles) {
      const en = pr[t.epsg] || (pr[t.epsg] = fwd[t.epsg].forward([lon, lat]));
      if (en[0] < t.bbox[0] || en[0] > t.bbox[2] || en[1] < t.bbox[1] || en[1] > t.bbox[3]) continue;
      const v = sampleAt(t, byEpsg[t.epsg], en[0], en[1]); if (v === v) { H[j * nx + i] = v; covered++; break; }
    }
  }
  return { H, covered, tiles: tiles.map((t) => ({ file: path.basename(t.file), epsg: t.epsg, crs: CRS[t.epsg].name, w: t.w, h: t.h, pixelM: Math.abs(t.rx), bbox: t.bbox })) };
}

// Test helper: write a synthetic MGA56 Float32 GeoTIFF from a height function of game (x, z), so the reprojection
// can be checked without real ELVIS data. (E0, N0) = north-west corner, size in 1 m pixels.
export async function writeSyntheticTile(file, { epsg = 7856, E0, N0, w = 1000, h = 1000, heightAt, nodataIf }) {
  const { writeArrayBuffer } = await import('geotiff');
  const inv = proj4(CRS[epsg].def, 'WGS84'), { toLocal } = await import('../../brisbane/geo.mjs'), data = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const [lon, lat] = inv.forward([E0 + i + 0.5, N0 - j - 0.5]), [x, z] = toLocal(lat, lon);
    data[j * w + i] = nodataIf?.(x, z) ? -9999 : heightAt(x, z);
  }
  const buf = writeArrayBuffer(data, { width: w, height: h, ModelPixelScale: [1, 1, 0], ModelTiepoint: [0, 0, 0, E0, N0, 0], GTModelTypeGeoKey: 1, GTRasterTypeGeoKey: 1, ProjectedCSTypeGeoKey: epsg, GDAL_NODATA: '-9999', BitsPerSample: [32], SampleFormat: [3] });
  fs.writeFileSync(file, Buffer.from(buf));
}
