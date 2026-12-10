// Writes tools/brisbane/overrides/buildings.json from the landmark research dossiers (docs/brisbane/landmarks/
// {bgs,cbd}.json) plus the hand fixes below. build-map.mjs reads buildings.json AFTER the OSM tag processing, so the
// map is reproducible from the cache + this file. Re-run after editing a dossier:
//   node tools/brisbane/overrides/from-dossiers.mjs && node tools/brisbane/build-map.mjs
// Then review the diff of buildings.json; hand edits belong in MANUAL below (the JSON is regenerated whole).
//
// buildings.json: { byId: { "<osm id>": entry }, byName: [ { name, ...entry } ] }   (byName: exact OSM name, used only
// for a building whose id matched nothing, e.g. after an OSM edit re-created the way)
// entry fields (all optional except source):
//   style        map.json style family: stone | brick | render | concrete | glass | timber | metal
//   colour       wall hex '#rrggbb' (the renderer tints its wall material with it)
//   trim         dressing / trim hex;  glass  curtain-wall glass hex;  roofColour  roof hex
//   roof         OSM roof:shape vocabulary (flat, gabled, hipped, pyramidal, mansard, gambrel, dome)
//   roofMaterial slate | tile | metal | copper | membrane
//   material     building:material words (sandstone, brick, ...)
//   landmark     hero tag ('' removes one)
//   height       metres, ground to top (only where sourced, or for a hero building the renderer models to that height)
//   levels       storeys above ground
//   hNote        what the height is (sourced / estimate)
//   source       URL(s);  key  dossier key;  conf  match confidence
import fs from 'node:fs'; import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname), docs = path.join(here, '../../../docs/brisbane/landmarks');
const bgs = JSON.parse(fs.readFileSync(path.join(docs, 'bgs.json'))), cbd = JSON.parse(fs.readFileSync(path.join(docs, 'cbd.json')));
const map = JSON.parse(fs.readFileSync(path.join(here, '../../../public/data/brisbane/map.json')));
// (map.json as OSM alone made it: build-map keeps an overridden record's own values in b.osm, so a re-run sees the same input)
const byId = new Map(); for (const b0 of map.buildings) { const b = { ...b0, ...(b0.osm || {}) }; if (!byId.has(b.id)) byId.set(b.id, []); byId.get(b.id).push(b); }

const hex = (h) => (typeof h === 'string' && /^#[0-9a-f]{6}$/i.test(h) ? h.toLowerCase() : undefined);
function famOf(mats, glassHex) {
  const m = (mats || []).map((s) => s.toLowerCase());
  const first = m[0] || '';
  if (glassHex && /glass|curtain|glaz/.test(first)) return 'glass';
  if (/glass curtain|curtain wall|^glass|blue glass|reflective glass/.test(first)) return 'glass';
  if (/zinc|metal cladding/.test(first)) return 'glass';
  if (/sandstone|freestone|tuff|ashlar|granite|benedict|stone/.test(first) && !/render/.test(first)) return 'stone';
  if (/brick/.test(first) && !/render/.test(first)) return 'brick';
  if (/render|stucco|plaster/.test(first)) return 'render';
  if (/concrete|precast/.test(first)) return glassHex ? 'glass' : 'concrete';
  if (/timber|weatherboard/.test(first)) return 'timber';
  return undefined;
}
function roofOf(form) {
  const f = String(form || '').toLowerCase();
  if (!f) return undefined;
  if (/^flat|behind (a |the )?(balustraded )?parapet|hidden behind/.test(f)) return 'flat';
  if (/mansard/.test(f)) return 'mansard';
  if (/gambrel/.test(f)) return 'gambrel';
  if (/octagonal pyramid|pyramid/.test(f)) return 'pyramidal';
  if (/^hip|hipped/.test(f)) return 'hipped';
  if (/gable/.test(f)) return 'gabled';
  return undefined;
}
function roofMatOf(m) { const s = String(m || '').toLowerCase(); return /slate/.test(s) ? 'slate' : /terracotta|tile/.test(s) ? 'tile' : /copper/.test(s) ? 'copper' : /iron|metal|zinc|steel/.test(s) ? 'metal' : /membrane/.test(s) ? 'membrane' : undefined; }
const clean = (o) => { for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === null || o[k] === '') delete o[k]; return o; };
const out = { byId: {}, byName: [] }, report = { applied: [], skipped: [] };
const put = (id, e) => { out.byId[String(id)] = clean({ ...(out.byId[String(id)] || {}), ...e }); };

const style0 = (x) => x.key === 'boarding_wing_1972' ? 'concrete' : x.key === 'lilley_centre' ? 'glass' : /unknown/.test(x.materials?.[0] || '') ? undefined : famOf(x.materials) || 'brick';
// ---- the Grammar School (bgs.json): every matched building; heights are estimates the hero models are built to
for (const x of bgs.buildings) {
  // (heights only for the buildings whose materials and storeys the dossier knows: the unknown 1960s-2000s blocks keep OSM's)
  const H = style0(x) ? x.heightM || {} : {}, nums = Object.entries(H).filter(([k, v]) => typeof v === 'number' && !/porch/.test(k)).map(([, v]) => v);
  const top = nums.length ? Math.max(...nums) : undefined, eave = H.eaves ?? H.wingEaves ?? H.parapet;
  const style = style0(x);
  for (const id of x.osmIds) {
    if (!byId.has(id)) { report.skipped.push([id, x.key, 'not in map.json']); continue; }
    put(id, { key: 'bgs.' + x.key, conf: x.match?.confidence, style, colour: hex(x.wallHex), trim: hex(x.trimHex), roofColour: hex(x.roof?.hex), roof: roofOf(x.roof?.form),
      roofMaterial: roofMatOf(x.roof?.material), material: (x.materials || [])[0]?.split(/[(,]/)[0].trim(), landmark: 'bgs', levels: typeof x.storeys === 'number' ? x.storeys : undefined,
      height: top, roofHeight: top && eave ? +(top - eave).toFixed(1) : undefined, hNote: top ? 'estimate (bgs dossier: ' + (H.confidence || 'inferred') + ')' : undefined,
      source: (x.sources || []).slice(0, 3).join(' ') });
    report.applied.push([id, 'bgs.' + x.key]);
  }
}
// the four 'bgs' footprints in the playing fields north of the railway are not the hill campus
for (const id of bgs.offCampus?.osmIds || []) put(id, { key: 'bgs.offCampus', landmark: '', source: 'docs/brisbane/landmarks/bgs.json offCampus' });

// ---- the CBD (cbd.json): curated entries in full, auto entries only where the footprint agrees with the building
const checkKeys = new Set(cbd.buildings.filter((b) => b.checks?.length).map((b) => b.key));
for (const x of cbd.buildings) {
  const ids = (x.osmIds || []).filter((id) => byId.has(id));
  if (!ids.length) { report.skipped.push([x.osmIds, x.key, 'no map.json id']); continue; }
  if (checkKeys.has(x.key) && !(x.tier === 'curated' && x.heightM?.confidence === 'sourced')) { report.skipped.push([ids, x.key, 'dossier CHECK: footprint height disagrees with published storeys']); continue; }
  const curated = x.tier === 'curated', glass = hex(x.glassHex);
  const style = famOf(x.materials, glass);
  const recs = ids.flatMap((id) => byId.get(id));
  const maxH = Math.max(...recs.map((b) => b.height));
  if (!curated) {
    // auto: only low heritage footprints whose height fits the published storeys (a tower on the lot would be restyled)
    if (!x.wallHex || !style) { report.skipped.push([ids, x.key, 'auto: no material']); continue; }
    if (x.storeys ? maxH > x.storeys * 4.6 + 8 : maxH > 30) { report.skipped.push([ids, x.key, 'auto: footprint ' + maxH + ' m vs ' + (x.storeys || '?') + ' storeys']); continue; }
  }
  const forms = String(x.roof?.form || '').split(/,\s*/);
  const roof = curated ? roofOf(x.roof?.form) : (maxH <= 16 && /^(hipped|gabled)$/.test(forms[0]) ? forms[0] : undefined);
  const H = x.heightM || {};
  for (const id of ids) {
    const rec = byId.get(id)[0];
    const e = { key: 'cbd.' + x.key, conf: x.match?.confidence + (curated ? '' : ' (auto tier)'), style, colour: hex(x.wallHex), trim: hex(x.trimHex), glass, roofColour: hex(x.roof?.colourHex),
      roof: rec.part && recs.length > 1 && roof !== 'flat' && rec.height < maxH ? undefined : roof, roofMaterial: roofMatOf(x.roof?.material),
      material: (x.materials || [])[0]?.replace(/\s*\[.*$/, '').split(/[(;]/)[0].trim().slice(0, 60), source: (x.sources || []).filter((s) => !/register id/.test(s)).slice(0, 2).join(' ') };
    // sourced heights, on the record that carries the building's height (its tallest piece), where map.json is >10% off
    if (curated && H.confidence === 'sourced' && typeof H.value === 'number' && /height|clockTower|^$/.test(H.valueOf || '')) {
      const target = x.key === 'city_hall' ? 243893440 : recs.reduce((a, b) => (b.height > a.height ? b : a)).id;
      if (id === target && Math.abs(rec.height - H.value) / H.value > 0.1) { e.height = H.value; e.hNote = 'sourced: ' + (H.note || 'Wikipedia'); if (x.storeys) e.levels = x.storeys; }
    }
    put(id, e); report.applied.push([id, 'cbd.' + x.key]);
  }
}

// ---- hand fixes (dossier findings that are not plain attribute copies)
const MANUAL = {
  // City Hall: Helidon sandstone everywhere; the clock tower is 87.47 m above the ground (Wikipedia; map.json had 85, glass)
  10836280: { landmark: 'city_hall', style: 'stone', roof: 'flat', roofMaterial: 'copper' },
  243893440: { landmark: 'city_hall', style: 'stone', roof: 'flat', height: 87.47, levels: 3, hNote: 'sourced: Wikipedia "a 64 m clock tower (rising 87.47 m above ground level)"' },
  // Parliament House: Woogaroo sandstone, French Second Empire, copper mansards (roof colour photo-sampled 2008, unverified)
  8040447: { landmark: 'parliament', style: 'stone', roof: 'mansard', roofMaterial: 'copper', levels: 3, height: 28, roofHeight: 10, hNote: 'estimate: eaves ~18 m, dome top ~28 m (cbd dossier, inferred)' },
  // the Old Windmill: about 16 m (excl. time-ball mast), 8.4 m tapering to 4.5 m, mock-ashlar render, no cap or sails
  1384456307: { landmark: 'windmill', style: 'render', roof: 'flat', levels: 4, height: 16, hNote: 'sourced: "about 16 m in height" excl. time ball and mast' },
  // Roma Street: the 1873 station building is the heritage one; the busway platform is not
  482272245: { landmark: 'roma_station', style: 'brick', roof: 'hipped' },
  234987262: { landmark: '', key: 'roma_busway_platform', source: 'docs/brisbane/landmarks/cbd.md (roma_station tag on a busway platform)' },
  // St Stephen's Cathedral: twin spire-topped towers flanking the west front (hero model); tuff walls, sandstone dressings
  148276861: { landmark: 'st_stephens', style: 'stone', roof: 'gabled' },
  // Small sourced height corrections the >10% rule above does not catch (Wikipedia infobox 'roof'/'height' values; map.json from OSM was 1.5-6% off)
  153552187: { height: 262, hNote: 'sourced: Wikipedia Infinity Tower (Brisbane) roof 262 m (OSM 249)' },
  683336940: { height: 274.3, hNote: 'sourced: Wikipedia Brisbane Skytower roof 274.3 m (OSM 269.7)' },
  140808831: { height: 200, hNote: 'sourced: Wikipedia Riparian Plaza roof 200 m (OSM 188 = top floor; 250 m incl. spire)' },
  153545818: { height: 150, hNote: 'sourced: Wikipedia Santos Place roof 150 m (OSM 146)' },
  483361173: { height: 224, hNote: 'sourced: roof ~224 m above ground (Brisbane Development "without the spire 224 m"; photos 225-235 m). CTBUH/IFM 259.8 m is the architectural tip incl. spire and Wikipedia 267 m the antenna tip, both above the roof: the mast (to y0+259.8 = abs 270.3) is added by the oneWilliam() hero add-on, not the shaft (OSM 179.1 = top floor)' },
  // Waterfront Place (1 Eagle St): 162 m, 40 floors (Wikipedia). The outline's hole is tiled exactly by the 11 building:parts (162 spine / 154 / 146 tiers, from the ground), so the outline carries the whole-building height and does not draw (HERO_IDS; heroes.js waterfront()): at the OSM default 28.5 the parts were hosted on its roof and floated on a stucco podium that is not there
  140804995: { height: 162, levels: 40, hNote: 'sourced: Wikipedia Waterfront Place, Brisbane: 162 m, 40 floors; the 11 building:parts tiling the outline hole carry the 162/154/146 m tiers' },
  1568527388: { height: 183.7, hNote: 'sourced: Wikipedia 443 Queen Street height 183.7 m (OSM levels-derived 189.2)' },
};
for (const [id, e] of Object.entries(MANUAL)) { if (!byId.has(+id)) { report.skipped.push([id, 'manual', 'not in map.json']); continue; } put(id, e); }
// name fallbacks for the hero buildings (if OSM re-creates the way under a new id)
for (const [id, e] of Object.entries(out.byId)) if (e.landmark) {
  const r = byId.get(+id)?.[0], nm = r?.name; if (!nm || out.byName.some((q) => q.name === nm)) continue;
  const at = [r.ring.reduce((a, p) => a + p[0], 0) / r.ring.length, r.ring.reduce((a, p) => a + p[1], 0) / r.ring.length].map((v) => +v.toFixed(1));
  out.byName.push({ name: nm, at, ...e });
}

const file = path.join(here, 'buildings.json');
const doc = { _about: 'Per-building overrides applied by tools/brisbane/build-map.mjs after OSM tag processing. Generated by from-dossiers.mjs from docs/brisbane/landmarks/{bgs,cbd}.json + its MANUAL table. All hex colours are estimates (see the dossiers).', ...out };
fs.writeFileSync(file, JSON.stringify(doc, null, 1) + '\n');
console.log('overrides', Object.keys(out.byId).length, 'ids,', out.byName.length, 'name fallbacks ->', path.relative(process.cwd(), file));
console.log('skipped', report.skipped.length); for (const s of report.skipped) console.log('  ', JSON.stringify(s));
