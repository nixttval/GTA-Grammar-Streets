// The Brisbane map's frame. Shared by the data scripts and the game (src/data/brisbane/frame.js re-exports it).
// Local metres around an origin near Roma Street / Spring Hill: +X east, -Z north, Y up (the game's convention,
// where -Z is "up" on the map). An equirectangular projection is exact to a few centimetres over 3 km.
export const ORIGIN = { lat: -27.4635, lon: 153.0210 };
export const BBOX = { south: -27.4780, west: 153.0120, north: -27.4480, east: 153.0330 };
const R = 6378137, D2R = Math.PI / 180;
export const M_PER_DEG_LAT = 111132.954 - 559.822 * Math.cos(2 * ORIGIN.lat * D2R) + 1.175 * Math.cos(4 * ORIGIN.lat * D2R);
export const M_PER_DEG_LON = (Math.PI / 180) * R * Math.cos(ORIGIN.lat * D2R) / Math.sqrt(1 - 0.00669438 * Math.sin(ORIGIN.lat * D2R) ** 2);
export const toLocal = (lat, lon) => [(lon - ORIGIN.lon) * M_PER_DEG_LON, -(lat - ORIGIN.lat) * M_PER_DEG_LAT];
export const toLatLon = (x, z) => [ORIGIN.lat - z / M_PER_DEG_LAT, ORIGIN.lon + x / M_PER_DEG_LON];
const [x0, z1] = toLocal(BBOX.south, BBOX.west), [x1, z0] = toLocal(BBOX.north, BBOX.east);
// world extents in local metres (minZ is the north edge)
export const EXTENT = { minX: x0, maxX: x1, minZ: z0, maxZ: z1 };
