// The MODELLED RECTANGLE: the one area where Unreal shows OUR world (meshes, landscape, props, lanes) and the Google
// Photorealistic 3D Tiles are clipped away. Outside it Cesium shows Google's tiles and nothing of ours.
//
// Why this rectangle and not the 2 m DEM field or the landscape box: the road / footpath surfaces (surfaces.bin) and
// the street raster (street.json) only reach x -950..1247, z -1778..1667, while the DEM field (and with it the old
// clip rectangle) went 80-90 m further on every side. That band had buildings, lanes, spawns and props but no road
// meshes, and Google's tiles were cut out of it too (review finding, U-FIX). Measured on the 2026-12-06 data: inside
// this rectangle 123,810 of 123,810 at-grade lane vertices have a road mesh under them.
//
// Everything is decided here once and every exporter imports it:
//   export-meshes:     triangles whose centroid is outside are dropped; buildings wholly inside are kept, those crossing
//                      the edge are cut at it (Google's tiles show the rest), those wholly outside are dropped, so the
//                      landscape hole stays a plain rectangle
//   export-terrain:    the hole mask is 255 outside; the skirt outside is also sunk (SKIRT_DROP_M) so it hides under
//                      Google's ground even if the hole layer is never set up; landscape.json carries the rectangle
//   export-placements: lanes, spawns and instances are clipped to it
//   ue/cesium_setup.py reads it from out/terrain/landscape.json for the CesiumCartographicPolygon
import fs from 'node:fs'; import path from 'node:path';
import { DATA } from '../load.mjs';
import { toUE } from '../coords.mjs';

export const INSET_M = 2;          // inside the street raster's edge, so nothing ends exactly on a half-built edge row
export const SKIRT_DROP_M = 3;     // landscape outside the rectangle sinks this far (fades over SKIRT_FADE_M)
export const SKIRT_FADE_M = 6;

export function modelledRect() {
  const f = path.join(DATA, 'street.json');
  let src, x0, z0, x1, z1;
  if (fs.existsSync(f)) {
    const s = JSON.parse(fs.readFileSync(f, 'utf8'));
    x0 = s.x0; z0 = s.z0; x1 = s.x0 + (s.w - 1) * (s.res || 1); z1 = s.z0 + (s.h - 1) * (s.res || 1); src = 'street.json bounds';
  } else {
    // (older data without street.json: the map's own extent, which lies inside the surfaces)
    const m = JSON.parse(fs.readFileSync(path.join(DATA, 'map.json'), 'utf8')).extent;
    x0 = m.minX; z0 = m.minZ; x1 = m.maxX; z1 = m.maxZ; src = 'map.json extent';
  }
  const r = { minX: Math.ceil(x0 + INSET_M), minZ: Math.ceil(z0 + INSET_M), maxX: Math.floor(x1 - INSET_M), maxZ: Math.floor(z1 - INSET_M) };
  return { ...r, source: src, insetM: INSET_M };
}

export const inRect = (R, x, z, pad = 0) => x >= R.minX + pad && x <= R.maxX - pad && z >= R.minZ + pad && z <= R.maxZ - pad;
export const ringInRect = (R, ring) => !!ring && ring.every(([x, z]) => inRect(R, x, z));
// signed distance (m) from (x, z) to the rectangle's edge: > 0 inside
export const insideBy = (R, x, z) => Math.min(x - R.minX, R.maxX - x, z - R.minZ, R.maxZ - z);

// The same rectangle as the UE side needs it (cm, X east, Y south)
export function rectUE(R) {
  const [X0, Y0] = toUE(R.minX, 0, R.minZ), [X1, Y1] = toUE(R.maxX, 0, R.maxZ);
  return { minX: X0, minY: Y0, maxX: X1, maxY: Y1, cornersCW: [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]] };
}

// Attribution every output carries (ODbL needs it on produced works; map.json's own string plus the UE-side services)
export function attributionText(map) {
  return [
    'Grammar Streets (Brisbane) - Unreal export',
    '',
    'Map data: ' + (map?.attribution || 'Map data (c) OpenStreetMap contributors (ODbL 1.0)'),
    '  OpenStreetMap data is available under the Open Database Licence: https://www.openstreetmap.org/copyright',
    '  Any screenshot, video or build that shows this map must credit "(c) OpenStreetMap contributors".',
    'Elevation: AWS Terrain Tiles (Mapzen / Tilezen joerd: SRTM, GMTED, ETOPO1, national DEMs; see https://github.com/tilezen/joerd/blob/master/docs/attribution.md)',
    'Landmark research: Wikipedia (CC BY-SA 4.0) and the Queensland Heritage Register via Wikipedia (CC BY 4.0).',
    'Textures, skies, props, people: Poly Haven, ambientCG, MakeHuman (CC0 1.0). Animation: CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu, NSF EIA-0196217).',
    'Full list: CREDITS.md in the game repository.',
    'In Unreal: Google Photorealistic 3D Tiles and Cesium World Terrain via Cesium ion. Their on-screen credits (Google logo,',
    '  data providers) must stay visible: Cesium3DTileset > Show Credits On Screen.',
    '',
  ].join('\n');
}
