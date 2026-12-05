# tools/brisbane: the Grammar Streets map pipeline

Builds `public/data/brisbane/*` from cached open data. The inputs are in `cache/`. They are big and slow to fetch,
so re-download only to refresh them.

| Step | Command | Writes |
|---|---|---|
| elevation | `node tools/brisbane/fetch-dem.mjs` | `cache/dem.bin`, `cache/dem.json` (AWS Terrarium z15, resampled to 4 m) |
| OSM extract | `node tools/brisbane/fetch-osm.mjs` (downloads the BBBike pbf, then runs the next line) | `cache/Brisbane.osm.pbf` |
| OSM cut | `python3 tools/brisbane/extract_osm.py` (needs `pip install osmium`; about 30 s) | `cache/osm.json` |
| map | `node tools/brisbane/build-map.mjs` (about 40 s) | `public/data/brisbane/{ground.bin,ground.json,class.bin,surfaces.bin,map.json}` |

- `geo.mjs` holds the frame: the origin, bbox and equirectangular projection. In local metres, +X is east and +Z south.
- `extract_osm.py` keeps:
  - ways with highway, railway, barrier, wall, embankment and similar keys;
  - areas, including multipolygons and building:part;
  - tagged nodes (furniture keys: highway, amenity, barrier, emergency, man_made, entrance, traffic_sign, ...);
  - `type=building` relations, trimmed to those with a member in the extract.
- `build-map.mjs` has a header comment with the data contracts: ground interpolation, building datum and heights,
  and the facade-kit constants. `surfaces-format.md` specifies `surfaces.bin` (v2).

## map.json keys

**Roads, paths and rails**
- `roads`: centre lines, plus `sidewalk [left, right]`, `roundabout`, `bridgeName`, `tunnelName`, `layer`, `nodes`.
  `nodes[k]` is the OSM node at `pts[k]`.
- `paths`: footways, paths, cycleways and steps on the ground.
- `elevatedPaths`: footbridges, underpasses and covered walks, with `layer`. They are not draped.
- `rails`: rail lines, with `layer`.

**Structures**
- `bridges`: man_made=bridge deck outlines.
- `walls`: walls, retaining walls, fences, guard rails, hedges, embankments and cliffs, as polylines.

**Buildings**
- `buildings`: outlines and parts (a podium cut where its parts stand can be several entries with one id). See the header of `build-map.mjs` for `base`, `y0`, `top`, `hSrc`, `levels`, `minH`.
- `canopies`: floating building:parts.

**Furniture and trees**
- `furniture`: `{id, kind, x, z, tags, on?}`. `on` is `[[roadId, k]]` for nodes on a road.
- `trees`: `[x, z, h, id, leaf_type, genus, species, denotation, crown]` for mapped trees, `[x, z, 0]` for filled-in ones.

**Areas**
- `water`: water areas, with `river` and `level`. Rivers and creeks are drawn at `waterY`; a pond at its `level`, its bed dug 1.5 m below.
- `parks`, `pitches`, `places`.
