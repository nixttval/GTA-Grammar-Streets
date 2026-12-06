// Trees for export-placements.mjs: the Brisbane species palette, OSM genus/species/leaf_type -> palette, default
// heights and crowns, filler species by setting, and the optional Brisbane City Council street-tree file.
//
// The palette is deliberately small (one UE tree asset each; SpeedTree / Megascans / PCG trees are expensive to
// author and stream): the eight the task names, plus ARAUCARIA (hoop and bunya pines). That ninth one is because 38
// of the ~150 identified OSM trees are Araucaria and they are the one shape in Brisbane none of the eight resembles
// (a tall narrow conifer with tiered branches); folding them into "broadleaf" would put round crowns on the skyline
// where Brisbane has spires. Heights / crowns are typical mature street and park sizes in Brisbane (m).
import fs from 'node:fs'; import path from 'node:path';
import { hashN } from './u-place-util.mjs';

export const PALETTE = {
  fig:        { asset: 'Tree_MoretonBayFig', label: 'Moreton Bay fig (Ficus macrophylla) and other figs', h: 18, crown: 24, leaf: 'broadleaved', nominalH: 18 },
  jacaranda:  { asset: 'Tree_Jacaranda', label: 'Jacaranda mimosifolia', h: 10, crown: 10, leaf: 'broadleaved', nominalH: 10 },
  poinciana:  { asset: 'Tree_Poinciana', label: 'Royal poinciana (Delonix regia)', h: 8, crown: 12, leaf: 'broadleaved', nominalH: 8 },
  gum:        { asset: 'Tree_Eucalyptus', label: 'Eucalyptus / Corymbia / Melaleuca (gums and paperbarks)', h: 20, crown: 12, leaf: 'broadleaved', nominalH: 20 },
  palm:       { asset: 'Tree_Palm', label: 'Palms (Roystonea, Archontophoenix, Syagrus, Livistona) and Pandanus', h: 12, crown: 5, leaf: 'palm', nominalH: 12 },
  brushbox:   { asset: 'Tree_BrushBox', label: 'Brush box (Lophostemon confertus)', h: 14, crown: 9, leaf: 'broadleaved', nominalH: 14 },
  tuckeroo:   { asset: 'Tree_Tuckeroo', label: 'Tuckeroo (Cupaniopsis anacardioides)', h: 8, crown: 7, leaf: 'broadleaved', nominalH: 8 },
  broadleaf:  { asset: 'Tree_Broadleaf', label: 'Generic broadleaf (silky oak, lilly pilly, camphor laurel, bauhinia ...)', h: 11, crown: 9, leaf: 'broadleaved', nominalH: 11 },
  araucaria:  { asset: 'Tree_Araucaria', label: 'Hoop pine / bunya pine / kauri (Araucaria, Agathis)', h: 25, crown: 8, leaf: 'needleleaved', nominalH: 25 },
};

// genus (lower case) -> palette key. Species names are matched on their genus (first word).
const GENUS = {
  ficus: 'fig', jacaranda: 'jacaranda', delonix: 'poinciana', eucalyptus: 'gum', corymbia: 'gum', angophora: 'gum', melaleuca: 'gum', callistemon: 'broadleaf',
  lophostemon: 'brushbox', tristaniopsis: 'brushbox', cupaniopsis: 'tuckeroo',
  roystonea: 'palm', archontophoenix: 'palm', syagrus: 'palm', livistona: 'palm', washingtonia: 'palm', phoenix: 'palm', wodyetia: 'palm', dypsis: 'palm', howea: 'palm', pandanus: 'palm', cocos: 'palm', caryota: 'palm',
  araucaria: 'araucaria', agathis: 'araucaria', callitris: 'araucaria', pinus: 'araucaria', cupressus: 'araucaria',
};

// OSM fields (map.json tree: [x, z, h, id, leaf_type, genus, species, denotation, crown]) -> palette key, or null
export function paletteOf(leafType, genus, species) {
  const g = String(genus || species || '').trim().split(/\s+/)[0].toLowerCase();
  if (g && GENUS[g]) return { key: GENUS[g], how: 'genus' };
  if (g) return { key: 'broadleaf', how: 'genus-other' };
  if (leafType === 'palm') return { key: 'palm', how: 'leaf_type' };
  if (leafType === 'needleleaved') return { key: 'araucaria', how: 'leaf_type' };
  return null;   // only 'broadleaved' or nothing: chosen by setting below
}

// unknown species by setting (weights). Street: Brisbane City Council's common street trees. Park: the old park and
// river plantings (figs, jacarandas, poincianas, gums). Water: river and creek banks (gums, paperbarks, figs).
const MIX = {
  street: { brushbox: 0.28, tuckeroo: 0.2, jacaranda: 0.14, poinciana: 0.1, broadleaf: 0.16, gum: 0.08, palm: 0.04 },
  park: { gum: 0.24, broadleaf: 0.22, fig: 0.12, jacaranda: 0.12, poinciana: 0.12, palm: 0.07, araucaria: 0.05, brushbox: 0.06 },
  water: { gum: 0.45, fig: 0.2, broadleaf: 0.25, palm: 0.1 },
};
export function pickBySetting(setting, u, leafType) {
  const W = { ...MIX[setting] };
  if (leafType === 'broadleaved') { delete W.palm; delete W.araucaria; }
  const tot = Object.values(W).reduce((a, b) => a + b, 0); let acc = 0;
  for (const [k, w] of Object.entries(W)) { acc += w / tot; if (u < acc) return k; }
  return Object.keys(W).pop();
}

// height and crown: tagged values win (OSM height, crown diameter), else the palette default x 0.75..1.25 (hashed by
// position so a row of street trees is not a row of clones)
export function sizeOf(key, x, z, tagH, tagCrown) {
  const P = PALETTE[key], j = 0.75 + 0.5 * hashN(x, z, 17), jc = 0.85 + 0.3 * hashN(x, z, 29);
  const h = tagH > 1 ? tagH : P.h * j, crown = tagCrown > 0.5 ? tagCrown : P.crown * (tagH > 1 ? tagH / P.h : j) * jc;
  return { h, crown };
}

// ---- Brisbane City Council street trees (optional) -----------------------------------------------------------
// If a BCC street-tree export is dropped into tools/brisbane/cache/ (any file whose name contains "tree" and ends in
// .geojson / .json / .csv), its trees replace OSM / filler trees within 3 m and are added elsewhere inside the map.
// UNVERIFIED column names (data.brisbane.qld.gov.au is not reachable from the export container): the open-data
// "Street and park trees" set has, as far as we know, LATITUDE / LONGITUDE (or a GeoJSON Point), SPECIES_NAME or
// "Botanical Name", COMMON_NAME, and sometimes HEIGHT / CANOPY. The reader below accepts any of several spellings,
// case-insensitive, and logs which columns it used; check that log the first time.
export function findBccTreeFiles(cacheDir) {
  const out = [];
  const walk = (d, depth) => { if (depth > 2 || !fs.existsSync(d)) return; for (const f of fs.readdirSync(d)) { const p = path.join(d, f); const st = fs.statSync(p); if (st.isDirectory()) walk(p, depth + 1); else if (/tree/i.test(f) && /\.(geojson|json|csv)$/i.test(f)) out.push(p); } };
  walk(cacheDir, 0); return out.sort();
}
function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const head = rows.shift() || []; return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i]])));
}
const pick = (o, names) => { const keys = Object.keys(o); for (const n of names) { const k = keys.find((k) => k.toLowerCase().replace(/[^a-z]/g, '') === n); if (k && o[k] !== '' && o[k] != null) return [k, o[k]]; } return [null, null]; };
export function readBccTrees(files, toLocal, log = console.log) {
  const trees = [];
  for (const f of files) {
    let recs = [];
    const text = fs.readFileSync(f, 'utf8');
    if (/\.csv$/i.test(f)) recs = parseCSV(text);
    else { const j = JSON.parse(text); recs = (j.features || j).map((ft) => ({ ...(ft.properties || ft), ...(ft.geometry?.type === 'Point' ? { __lon: ft.geometry.coordinates[0], __lat: ft.geometry.coordinates[1] } : {}) })); }
    const used = {};
    for (const o of recs) {
      const [kLat, lat] = o.__lat != null ? ['geometry', o.__lat] : pick(o, ['latitude', 'lat', 'y']);
      const [kLon, lon] = o.__lon != null ? ['geometry', o.__lon] : pick(o, ['longitude', 'lon', 'long', 'lng', 'x']);
      if (lat == null || lon == null || !Number.isFinite(+lat) || !Number.isFinite(+lon) || Math.abs(+lat) > 90) continue;
      const [kSp, sp] = pick(o, ['speciesname', 'botanicalname', 'species', 'scientificname', 'taxon']);
      const [kCo, common] = pick(o, ['commonname', 'common']);
      const [kH, hh] = pick(o, ['height', 'treeheight', 'heightm']);
      const [kC, cc] = pick(o, ['canopy', 'canopywidth', 'spread', 'crown', 'canopydiameter']);
      Object.assign(used, { lat: kLat, lon: kLon, species: kSp, common: kCo, height: kH, crown: kC });
      const [x, z] = toLocal(+lat, +lon);
      trees.push({ x, z, species: sp || '', common: common || '', h: +hh || 0, crown: +cc || 0, file: path.basename(f) });
    }
    log(`[trees] BCC file ${path.basename(f)}: ${recs.length} records, ${trees.length} total so far; columns used ${JSON.stringify(used)}`);
  }
  return trees;
}
