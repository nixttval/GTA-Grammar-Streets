// The Brisbane map's frame on the WGS84 ellipsoid, for the real-world 3D tiles (tiles3d.js): plain maths, no three.js,
// so tools can check it in node.
//
// Our world: metres about ORIGIN (tools/brisbane/geo.mjs, lat -27.4635 lon 153.0210), +X east, +Y up, -Z north, and Y
// is the DEM height (about AHD, i.e. about the geoid). 3D Tiles are in ECEF (earth-centred, earth-fixed) metres with
// ellipsoidal heights. The tangent plane (ENU) at ORIGIN on the ellipsoid (h = 0) is our frame to within the earth's
// curvature (0.3 m down at 2 km from the origin) and the map's equirectangular projection (centimetres over 3 km):
//   local = R * (P_ecef - O_ecef) + (0, TILES_DY, 0),  R's rows: east, up, -north
// TILES_DY moves the ellipsoidal heights onto ours: it is minus the geoid undulation N (ellipsoidal = orthometric + N).
// EGM96 at ORIGIN is N = +41.14 m (egm96-universal), but the river's surface in the real tiles puts the effective
// offset at -38.0 (tiles3d.js TILES_DY: how it was measured, with G.brisbane.tiles.fitDY()).

export const WGS84 = { a: 6378137, f: 1 / 298.257223563 };
WGS84.e2 = WGS84.f * (2 - WGS84.f);
export const TILES_ORIGIN = { lat: -27.4635, lon: 153.0210, h: 0 };

export function geodeticToEcef(latDeg, lonDeg, h = 0) {
  const D = Math.PI / 180, lat = latDeg * D, lon = lonDeg * D, s = Math.sin(lat), c = Math.cos(lat);
  const N = WGS84.a / Math.sqrt(1 - WGS84.e2 * s * s);
  return [(N + h) * c * Math.cos(lon), (N + h) * c * Math.sin(lon), (N * (1 - WGS84.e2) + h) * s];
}

// east, north, up unit vectors (ECEF) at a geodetic latitude / longitude
export function enuAxes(latDeg, lonDeg) {
  const D = Math.PI / 180, lat = latDeg * D, lon = lonDeg * D, sl = Math.sin(lat), cl = Math.cos(lat), so = Math.sin(lon), co = Math.cos(lon);
  return { east: [-so, co, 0], north: [-sl * co, -sl * so, cl], up: [cl * co, cl * so, sl] };
}

// ECEF -> game world, as a column-major 4x4 (three.js Matrix4.fromArray order), with dy added to Y
// (dx, dz: a horizontal correction in game metres, east and south, added after the rotation: tiles3d.js TILES_DX / TILES_DZ)
export function ecefToLocalMatrix(origin = TILES_ORIGIN, dy = 0, dx = 0, dz = 0) {
  const O = geodeticToEcef(origin.lat, origin.lon, origin.h || 0), { east: E, north: N, up: U } = enuAxes(origin.lat, origin.lon);
  const rows = [E, U, N.map((v) => -v)];
  const t = rows.map((r) => -(r[0] * O[0] + r[1] * O[1] + r[2] * O[2]));
  t[0] += dx; t[1] += dy; t[2] += dz;
  return [
    rows[0][0], rows[1][0], rows[2][0], 0,
    rows[0][1], rows[1][1], rows[2][1], 0,
    rows[0][2], rows[1][2], rows[2][2], 0,
    t[0], t[1], t[2], 1,
  ];
}

export function applyMatrix(m, p) {
  return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
}
