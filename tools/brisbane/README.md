# tools/brisbane: the Grammar Streets map pipeline

Builds `public/data/brisbane/*` from cached open data. The inputs are in `cache/`. They are big and slow to fetch,
so re-download only to refresh them.

| Step | Command | Writes |
|---|---|---|
| elevation | `node tools/brisbane/fetch-dem.mjs` | `cache/dem.bin`, `cache/dem.json` (AWS Terrarium z15, resampled to 4 m) |
| OSM extract | `node tools/brisbane/fetch-osm.mjs` (downloads the BBBike pbf, then runs the next line) | `cache/Brisbane.osm.pbf` |
| OSM cut | `python3 tools/brisbane/extract_osm.py` (needs `pip install osmium`; about 30 s) | `cache/osm.json` |
| overrides | `node tools/brisbane/overrides/from-dossiers.mjs` (only after a dossier changes) | `overrides/buildings.json` from `docs/brisbane/landmarks/{bgs,cbd}.json` |
| map | `node tools/brisbane/build-map.mjs` (about 60 s; `BIAS=0` skips the river-bank bias subtraction (`BANK_H`, `BIAS_L` tune it); `BARE=0` skips the bare-earth fill of the DEM, `BARE_HALO` / `BARE_BLUR` tune it) | `public/data/brisbane/{ground.bin,ground.json,class.bin,surfaces.bin,map.json}` |
| street field | `node tools/brisbane/bake-street.mjs [--res 1]` (after map; about 25 s) | `public/data/brisbane/{street.bin,street.json}` |
| test | `node tools/brisbane/test-streetdata.mjs` | checks `src/world/brisbane/streetdata.js`, `heights.js` and the street field (exit 1 on failure) |

- `geo.mjs` holds the frame: the origin, bbox and equirectangular projection. In local metres, +X is east and +Z south.
- `extract_osm.py` keeps:
  - ways with highway, railway, barrier, wall, embankment and similar keys;
  - areas, including multipolygons and building:part;
  - tagged nodes (furniture keys: highway, amenity, barrier, emergency, man_made, entrance, traffic_sign, ...);
  - `type=building` relations, trimmed to those with a member in the extract.
- `build-map.mjs` has a header comment with the data contracts: ground interpolation, building datum and heights,
  and the facade-kit constants. `surfaces-format.md` specifies `surfaces.bin` (v2).

- `overrides/buildings.json`: per-building corrections from the landmark research (docs/brisbane/landmarks), keyed by
  OSM id (`byId`) with a name fallback within 150 m (`byName`): `style`, `colour`, `trim`, `glass`, `roofColour`,
  `roof`, `roofMaterial`, `material`, `landmark`, and `height` / `levels` / `roofHeight` where sourced (or, for the
  Grammar School's hero buildings, the dossier's estimates, marked so in `hNote`), each with its `source`.
  build-map applies them after the OSM tags: heights on the record's own extrusion (`hSrc: 'override'`), looks after
  the school pass. An overridden record keeps OSM's own values in `b.osm` and names its override in `b.ovr`.
  They change only `map.json` buildings: ground, class, surfaces and the street field are unaffected (no re-bake).
- `bake-street.mjs` bakes the street field the road, kerb and footpath shaders read (`level.streetField`,
  `src/materials/noise.js` makeStreetField): per 1 m texel the signed distance to the kerb line (negative on the
  carriageway), the lane coordinate (lanes 3.3 apart), the road's heading as (cos 2θ, sin 2θ), and data2 (wheel-track
  threshold, 255 in junction boxes and where carriageways overlap; pondable from the grade; surface code). The kerb
  line is `src/world/brisbane/streetdata.js`'s KerbRuns (the footpath's road-facing edges in surfaces.bin), so the
  field and the kerbs agree to about 1 cm on straight kerbs. The format is in the script's header; `street.bin` is gzip
  (about 6 MB at 1 m; 68 MB raw), decoded by `src/data/brisbane/index.js`. 1 m is the finest one texture allows
  (the field is 3445 m long; WebGL textures are at most 4096 texels).
- `node-level.mjs` loads the game's level module in node (fetch served from `public/`), for the tools and tests.

## map.json keys

**Roads, paths and rails**
- `roads`: centre lines, plus `sidewalk [left, right]`, `roundabout`, `bridgeName`, `tunnelName`, `layer`, `nodes`.
  In the CBD and at Roma Street named streets are fitted to their building lines: `walk` grows to reach them (up to
  6 m) and, where room allows, `kerbside` (m) is a kerbside lane each side (parking / loading; `width` includes it,
  streetdata `laneModel` reads it). The footpath polygon there also fills to the building lines (15 m past the kerb
  side footpath, not into parks, pitches, water, car parks or rail land).
  `nodes[k]` is the OSM node at `pts[k]`.
- `paths`: footways, paths, cycleways and steps on the ground (`raised: true`: a pedestrian street, paved as footpath).
  Buildings: `landmark` is `bgs`, `city_hall`, `roma_station`, `windmill` (the Old Windmill), `parliament` or
  `st_stephens` (the last two from the overrides). The hero models of src/world/brisbane/landmarks replace the
  buildings listed in its ids.js.
- `elevatedPaths`: footbridges, underpasses and covered walks, with `layer`. They are not draped.
- `rails`: rail lines, with `layer`.

**Structures**
- `bridges`: man_made=bridge deck outlines.
- `walls`: walls, retaining walls, fences, guard rails, hedges, embankments and cliffs, as polylines.

**Buildings**
- `buildings`: outlines and parts (a podium cut where its parts stand can be several entries with one id). See the header of `build-map.mjs` for `base`, `y0`, `top`, `hSrc`, `levels`, `minH`.
  `cls` is the height class: house, apartments, commercial, civic, industrial, small, parking, other. A house-type
  building (`building=residential`, house, terrace, ...) is `apartments` when it has 4+ levels, is 12 m or taller,
  or is untagged with a footprint of 600 m² or more; only the rest are houses (timber Queenslander styles).
- `canopies`: floating building:parts.

**Furniture and trees**
- `furniture`: `{id, kind, x, z, tags, on?}`. `on` is `[[roadId, k]]` for nodes on a road.
- `trees`: `[x, z, h, id, leaf_type, genus, species, denotation, crown]` for mapped trees, `[x, z, 0]` for filled-in ones.

**Areas**
- `water`: water areas, with `river` and `level`. Rivers and creeks are drawn at `waterY`; a pond at its `level`, its bed dug 1.5 m below.
- `parks`, `pitches`, `places`.
