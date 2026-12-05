COMPLETENESS CRITIQUE: raising Brisbane ("Grammar Streets") to Times Square's visual detail

This was read-only; I edited nothing. Paths are under /home/user/gta-grammar-streets. I re-checked every file:line marked "verified" with plain grep or sed. Anything marked "unverified" is a claim from the four reports that I did not re-check.

# (a) Contradictions between the reports, each with a proposed resolution

## A1. Floor pitch and building datum: the most important conflict

Four different floor grids are in play:
- **Facade kit:** ground floor 4.6 m, 3.5 m per floor, 1.1 m parapet. `facade.js:17-18` uses GROUND_H/FLOOR_H; `times_square.js:99` uses `height = 4.6 + (floors-1)*3.5 + 1.1`.
- **Material shader:** bakes the same grid in `shader.js:238` (verified): `ledge = wp.y > 4.6 ? fract((wp.y-4.6)/3.5) : wp.y/4.6`.
- **Brisbane build and current builder:** `build-map.mjs:276` (verified) uses `levels*3.4 + 1.2`. `world/brisbane/buildings.js:14` (verified) uses `FLOOR = 3.4`.
- **Measured from OSM:** the data report finds a median of 4.42 m per level and recommends about 4.0.

The shader report wants `aRfFloor = (bd.y0, 3.4)`. That targets the flat builder the facades report plans to replace. If the kit's windows use 4.6/3.5 while the shader's ledge bands use 3.4 from a different datum, the streaks will not line up with the windows.

There are also three candidate datums:
- `bd.y0 = mean ground + minH` (build-map.mjs:296, verified);
- `bd.base = lowest ground - 0.6`;
- the facades report's "max ground-floor unit oy over street edges".

**Resolution.** Settle this in Phase 0 and write it down in one place:
- The kit's own grid is authoritative for kit-built facades.
- `aRfFloor = (datum, 4.6, 3.5)`, i.e. a vec3 that carries F0 as well, because F0 = 4.6 is hard-coded in the shader.
- The datum is the one the facade adapter uses.
- The flat builder keeps its own (datum, 3.4) for buildings it still draws (timber, metal, far cells).
- The pipeline's levels-to-height factor (3.4 → about 4.0) only changes heights. Floors are re-derived by the kit formula.

## A2. Height data comes before floor inference

The facades report derives `floors` by inverting height. But 73.6% of map heights are defaults (data report), so those "floors" mean nothing. The data report's fixes (building:part, height='0' treated as missing, `tower` getting 9 m, neighbour-median inference) must land first. Otherwise facade work gets tuned on wrong massing; for example, The One Residences is drawn 15 m tall instead of 264 m.

Smaller point: the facades report's "2194 two-floor buildings" and the data report's "9 m default ×1929" are different populations. 2194 likely adds the levels=2 buildings. Both are plausible and do not actually conflict.

## A3. Size of the LOD cells

- **Facades:** a 256 m grid aligned with `TILE = 256` (buildings.js:14). Over the field (2360×3616 m) that is about 10×15 = 150 cells.
- **Street:** 300 m squares, 60–90 cells, because `cellAt` is a linear scan (`lod.js:15-20`, verified) run per triangle.
- The two also measure the extent differently: field 2360×3616 against playable about 2076×3324. 814 buildings sit in the 140 m margin.

**Resolution.**
- Use a 256 m grid over the field bounds, so the margin buildings get cells too.
- Replace `cellAt` with an O(1) grid lookup in `lod.js`, falling back to the linear scan when cells are not a regular grid.
- `triCell` is an Int16Array (lod.js:26), which is fine.

## A4. How street-facing facades are found

- **Facades:** probe `maskAt` for road/walk within about 6 m.
- **Street:** the build-map kerb edges (`L.surfaces.kerb`, 32,922 road-to-walk edges, chainable) are the authoritative kerb, and the mask is only for validation.

**Resolution.** Build one pure-data `streetdata.js` (KerbRun, Corner, Junction). The facade adapter takes its fronts from "nearest KerbRun within N m along the edge normal" and copies `walkW` from the run. Do not keep a second mask-based probe.

## A5. Ground height used for the shader against the drawn surface

- **Shader:** proposes a `terrainY` texture read in the vertex shader (`hR = wp.y - (Ty + 0.02)`) to drive gutter and arris thresholds of 0.085–0.15 m.
- **Street:** measured the drawn road and walk triangles (8 m pieces, build-map.mjs:216-243) at p99 38–55 cm and up to 1.03 m away from `terrainY` at centroids, and wants a `surfY` from the triangle plane.

These do not disagree for draped vertices: the kerb and surfaces are built with `Ty` at their own vertices, `world/brisbane/index.js:93-109` (verified), so vertex-interpolated `Ty` matches them. They do disagree for anything placed at a point (decals, furniture, puddle CPU twins).

There is also a defect neither report raised. Terrain under the mask is sunk only 0.45 m (`world/brisbane/index.js:36`, verified). Where the 8 m linear surface sags more than 0.45 + lift below the 2 m terrain (convex crests), terrain should poke through the road or walk. Check this numerically (see section b).

**Resolution, decided in Phase 0:** re-drape the surfaces at 2 m (the field's cell) in build-map. Then `Ty + lift` is true to about a centimetre everywhere: the shader's vertex `Ty`, the CPU twins and furniture placement all agree, `surfY` reduces to `Ty + lift`, and poke-through goes away. The cost is more surface triangles; budget it with the LOD 'ground' split.

## A6. Light categories (only one report mentions them)

The street report correctly says lights registered inside the 'brisbane' module get cat 'brisbane'. `main.js:220` sets `lightState.cat = name` (verified) and `lights.js:187` has `gainOf = gains[h.cat] ?? 1` (verified). That category gets gain 1, so the lights burn at midday.

The facades report's shop spots, halos, door and lobby lights (ground.js:223, :313, :406, :488, :510) would have the same bug and the report never mentions it. In Times Square they get cat 'buildings' from the module name.

**Resolution:** every Brisbane builder sets `G.render.lightState.cat` to 'buildings', 'street', 'props' or 'signal', and restores it afterwards.

## A7. Light pool sizes

The street report's "points 24, spots 8" is only the default signature of `createLights` (lights.js:10). The pool `render/index.js` actually passes, by quality:

| Quality | Points | Spots |
|---|---|---|
| low | 12 | 10 |
| medium | 16 | 20 |
| high | 24 | 32 |

Up to 4 of the spots cast shadows (`render/index.js:151-157`, verified). `MAX_HALOS = 768` (lights.js:18, verified).

Scoring is a linear pass over every registered light each frame (lights.js:217-255, `FAR_CUT = 260`). Combined with the facades plan (1–2 lights per shop on 3802 buildings) and the street plan (2–3k lamps), that is potentially 10k+ handles scored every frame. The facades report says "register only for lod-0 cells"; the street report says "fine". Resolve by registering lights per cell and toggling `h.on` with the LOD cell, or by adding a spatial pre-cull in lights.js.

## A8. Where the Brisbane module publishes

- `fx/weather.js:51` (verified) reads `G.props/G.buildings.steamVents`.
- The street report wants `G.street` published.
- `main.js:221` (`G[name] = mod`) only publishes `G.brisbane`.

Both reports say "assign inside the brisbane module", but neither notes that `G.buildings`, `G.street` and `G.props` must be set before fx's create runs. The module order is `['brisbane', 'vehicles', 'characters', 'fx', ...]`, so assigning them during brisbane's create works.

## A9. Drive side

The street report says `level.driveSide` (data/brisbane/index.js:156) is read by nothing. Verified: grep finds only the definition. The facades report's shop and lobby builders don't care. `travelSign` (markings.js:45), `signals.js:99` and `traffic.js:46` all need it.

# (b) Claims to verify in code before building on them

1. **Kerb arris "fully scuffed".** `shader.js:255` (verified text): `smoothstep(0.085, 0.15, wp.y)*side` is 1 on every kerb side face above y = 0.15. Confirm the visual effect with a screenshot at shot `george` or `roma_st`, with `?tod=midday`.
2. **Reversed-edge smoothstep.** The shader report's table relies on `smoothstep(-2.3, -2.7, sE)` (shader.js:~328) returning 0 for sE = 1000. The GLSL spec leaves edge0 > edge1 undefined. Check what each driver does, or rewrite as `1.0 - smoothstep(-2.7, -2.3, sE)` before relying on "street terms off".
3. **Terrain poking through surfaces.** Script it in the scratchpad: for each road or walk triangle centroid compute `linear - (Ty - 0.45)` from `public/data/brisbane/surfaces.bin` and `ground.bin`, and count the negatives. Mechanism: `world/brisbane/index.js:36` against :94-100.
4. **The `props/index.js` clearance check needs patching before reuse.**
   - Verified: :34 reads `sp.robber.x`, but the Brisbane spawn (data/brisbane/index.js:166) is `{player, police, release, robberPath:[]}` with no `robber`, so `clear()` throws.
   - Also :33 reads `door` (the store door at 1e6, harmless) and :32 reads `L.alleys` (empty).
5. **Absolute-y collision filters.** `core/collision.js:121` and `:156` (verified) skip boxes and circles with `y1 <= y + 0.25`. Every reused street or prop collider passes `y0: 0`, so all must be offset by the base y. Brisbane trees already do this (`world/brisbane/index.js:218`, verified).
6. **`buildUpper` returns early.** `facade.js:21` (verified) returns before `cornice` when `nUp <= 0`. `ww = min(winW, bw - 0.75)` is at facade.js:26 (verified). The "701 one-floor buildings" count is unverified.
7. **Footpath-width shortcut.** `ground.js:54` and `:369` (verified) use the TS grid formula `|F.oz| - 14` with `F.rz === 0`.
8. **`Frame` has no y origin.** `batch.js:35-46` (verified): `quad` pushes `p[1]` unchanged.
9. **Tower shafts assume y = 0.** `backdrop/city.js:523` (verified): `y0 = l.height - 0.4`.
10. **Sign atlas wraps.** `signs.js:9-20` (verified): `shelfPacker` goes back to (0,0) when full, sets `full`, and overwrites cells.
11. **Times Square comparison figures.** "979 lots / 105 km of perimeter" (facades), "7 M triangles per frame" (`render/index.js:154` comment) and "planar pass 2.3 ms of 7.8 ms" (planar.js:32-33) are unverified. Re-measure with `?bench=1` before using them as budgets.
12. **Brisbane counts.** "357k panes uncapped", "7165 edges < 3 m" and "748 buildings with more than 3 m drop" (facades), and the furniture join counts (street, data), came from the investigators' scratch scripts. Re-run them on the post-Phase-0 map.json, because the part and height fixes change them.
13. **Cover-class priority.** `build-map.mjs:136-149` (wood painted as grass inside parks) is inferred from row order and was not sampled (data report says so itself).
14. **Rain ripples on clones.** `materials/index.js:121-128` (clone calls `build()` again) and `wetground.js:108-131` patch by name. Confirm that a cloned `asphalt_sun` gets no ripples by enabling rain on Brisbane.
15. **Vehicle probe.** `vehicles/probe.js:78` (verified) captures at car y + 0.95/1.55, so it has no y = 0 assumption. Its cube capture renders the whole scene with no LOD, though, and Brisbane today has no LOD, so every terrain chunk and building tile is drawn. Measure the probe's ms on Brisbane.
16. **Decals.** `fx/decals.js:145-149` (verified) builds its frame from the hit normal and world position, with no y = 0 or axis assumption, so it is safe to reuse.

# (c) Subsystems nobody covered that matter for street-level parity

## 1. Height fog / haze uses absolute camera y
- `render/atmosphere.js:33-39` (verified): `y0 = abs(camY)`, density factor `base + (1-base)*exp(-falloff*y0)`, with falloff 0.028 and base 0.32 (`render/index.js:135`).
- :46 darkens the fog colour by `(camY + ray.y)/120`.
- Effect: at Brisbane street level, y = 60–90 m, haze density falls to about 0.35–0.45 of the river value, and the fog colour darkens by up to 25%. Hilltop streets look clearer and darker than riverside ones.
- Fix: add a uniform reference height, either `level.fogDatum` or the ground under the camera, smoothed. Subtract it from `camY` in `fogGLSL`, and in the post passes that get `uCamY` (post.js:161).
- The Brisbane fog density override (tod.js:166, 0.00055) was tuned against this bug.

## 2. Sun shadows
- **`followSun` never called.** Brisbane never calls `followSun` (`world/sunshadow.js:6`). Times Square calls it for buildings, street and river (`buildings/index.js:156`). So at night the whole city still renders into the cascades. Call `followSun(G, group)` in Brisbane.
- **Tight cascades exclude big meshes.** `tagSmallCasters` (shadows.js:114-121, verified, 25 m radius) puts only small meshes on `DETAIL_LAYER`. The tight cascades (radii 11/60/230 for 3 cascades, shadows.js:124) draw only that layer. Brisbane's tree InstancedMeshes span the whole map and building tiles are 256 m, so neither appears in the tight cascade. Kerbside tree shadows come only from the 60 m and 230 m cascades and are soft or blurry.
  - Per-cell instancing via `lod.splitInstanced` still exceeds 25 m.
  - Options: per-cell tree meshes plus a cell-sized `maxRadius` exception for trees, or a near-camera tree subset mesh.
  - New furniture instanced per type has the same issue. Times Square furniture is also merged per cell, so parity is roughly kept, but check it.
- **Tall towers.** 172 buildings are 45 m or taller. Shafts in the backdrop path cast no shadow (facades report). The last cascade reaches `DEPTH_RANGE = 1400` (shadows.js:132), so a depth-only caster for tower shafts is needed or CBD streets lose tower shade.

## 3. Night lighting: currently none
- Brisbane registers zero local lights: no `addLight` in `src/world/brisbane`.
- Windows are flat `glass_window` quads, not `@card`, so `uLit` and `p.glow.windows` do nothing.
- `render/index.js:208-209`: night haze takes the average colour of registered lights, so it is unlit in Brisbane.
- The `airGlow` far-light floor (atmosphere.js:19) is written only by the Times Square screens (billboards/air.js).
- Brisbane night (tod.js:171) spreads Times Square's night, including skyline, neon and sign glows for systems that do not exist.

Needs:
- lamps (street report);
- `@card` windows with `lightPattern` (facades report);
- an `airGlow` writer for Brisbane;
- Brisbane-specific night, sunset and glow gains in `data/tod.js`;
- a far-light layer (item 5).

## 4. Environment / IBL
- `buildStreetEnv` (`render/index.js:35-64`) is designed for a street canyon: it darkens the horizon to "city". Brisbane has open hillsides, parks and the river, so glass and car paint mirror a dark city ring where there is open sky or parkland.
- Consider a per-level `p.sky.envFloor`, horizon or city factor in `TOD_LEVEL.brisbane`.
- Glass reflection strength `glassSky` is 0.8 at midday (tod.js:169).

## 5. Beyond the LOD range and beyond the map edge
- **LOD fallback.** `lod.js:3-5` says far cells fall back to backdrop proxies (`backdrop/city.js` proxies). Brisbane has none, so once cells exist the existing flat buildings must be `G.lod.track`ed as 'far', as the facades report says.
- **Ground beyond the edge.** Beyond the 140 m field margin there is no ground; terrain skirts drop 3 m (`world/brisbane/index.js:43-50`). Times Square has `backdrop/ground.js` (a ground ring at y = -0.02 with procedural streets and light points) and `backdrop/streetlife.js` (far lamps, cars, beacons, train windows). Both are grid-based (`GRID_X`/`GRID_Z`).
- **For Brisbane:**
  - a wider low-resolution DEM ring (fetch Terrarium tiles at a lower zoom for about 5 km);
  - distant skyline boxes for South Brisbane, Kangaroo Point and Fortitude Valley outside the bbox (OSM building heights, `backdrop/index.js` InstancedMesh boxes, shader facade);
  - a points layer of far streetlights along OSM roads outside the map.
- Camera far is 2500 (main.js:84), and the `overview`/`plan` shots look straight at the edge.

## 6. Elevated and underground structures are not drawn
- `atGrade=false` roads and rails are exported (build-map.mjs:47) but never drawn. That covers the Inner City Bypass bridges, the busway on bridges, the Merivale and rail bridges, footbridges (dropped at :68), the Victoria Park land bridge (layer 1) and the Green Bridge.
- From street level these are visible gaps: ramps that end, missing overpass decks, and tunnel portals with no structure.
- Needs: deck plus pier geometry, portals, and collision.

## 7. Retaining walls, fences, embankments
- OSM has 194 retaining walls, 220 walls, 182 fences, 31 guard rails and 17 embankments, none exported.
- On Brisbane's slopes, lot-to-footpath steps and retaining walls are a dominant street-level feature. Without them, terrain is a smooth DEM blend between the footpath and the building base, and the base is lowest ground - 0.6 (build-map.mjs:296).

## 8. Houses (Queenslanders) and landmarks
- The facades report keeps timber and metal on the flat builder. That leaves Spring Hill and Petrie Terrace (877 + 365 default-height buildings, mostly houses) at the lowest detail.
- A house kit is needed: stumps that follow the slope naturally, verandah, lattice, corrugated roof gable or hip, and stairs.
- Landmarks:
  - `src/world/landmarks` is Times Square only (port_authority.js).
  - build-map.mjs:290 cites `src/world/brisbane/landmarks.js`, which does not exist (verified with ls).
  - City Hall, the BGS Great Hall and Roma Street currently get only material swaps and a 14 m "spire" (buildings.js:51-57).

## 9. Material texture sets for Brisbane
- Loading is eager: all 15 scan sets, 45 images (materials/index.js:48-59).
- There is no corrugated iron, weatherboard, porphyry or Brisbane tuff, Queensland face brick, or terracotta tile.
- New sets need `materials/defs.js` entries and the asset manifest. With 45 images blocking for up to 20 s, also consider lazy loading per level.

## 10. Traffic, pedestrians and parked life
- `traffic.count 0` and `peds.count 0` (data/brisbane/index.js:168-169).
- Street-level parity needs moving traffic and pedestrians. `game/traffic.js` and `peds.js` are grid and axis based (`stateFor('x'|'z')`).
- The street report's signal contract (S with arms and phases) is the interface those systems will need. It is out of scope for the visuals, but plan for it so the signal data is not redone.

## 11. River
- The Brisbane river is a plain `MeshPhysicalMaterial` `ShapeGeometry` (`world/brisbane/index.js:188-191`, verified). It has no waves or shoreline, the `world/river` module is not reused, and there is no planar mirror on terrain.
- At least reuse `world/river`'s water shader, or the `wetground` approach, at constant `waterY`. That is a flat plane, so the planar mirror can work for the river alone if the mirror is limited to its plane.

## 12. Performance budget and measurement
- Nobody set a frame budget. Brisbane today has no LOD, no `followSun` and whole-map instancing.
- Establish a `?bench=1` baseline (main.js:222 logs per-module boot ms) and record:
  - triangles and draw calls per shot (`george`, `roma_st`, `cbd`, `gregory`);
  - vehicle probe ms;
  - shadow ms;
  - boot ms per module (the 8.5 M-texel street-field bake and LOD splitting are boot-time risks).
- Gate each phase on it.

## 13. Minor uncovered items
- Ambient audio and particle steam placed at Times Square coordinates when `G.street` is absent (`fx/weather.js:97-99`, verified fixed list) is happening in Brisbane now. Pass Brisbane manholes, or skip.
- The minimap does not need to change.

# (d) Ordered build plan with one owner per file per phase

**Rule.** Each high-contention file has exactly one owner per phase:
- `tools/brisbane/build-map.mjs` and `extract_osm.py`
- `src/data/brisbane/index.js`
- `src/world/brisbane/index.js`
- `src/materials/shader.js`
- `src/world/lod.js`
- `src/main.js`
- `src/data/tod.js`

Everyone else writes new files. Every refactor of a shared Times Square kit must leave the TS shots pixel-identical (`?level=times_square` with each named shot) before merging.

## Phase 0: foundations and decisions (three parallel tracks)

**0-DATA** (owner: `tools/brisbane/*`, `public/data/brisbane/*`)
1. In `extract_osm.py`:
   - add a relation pass for type=building relations (:38-48);
   - add the `NODE_KEYS` man_made, emergency, entrance and traffic_sign (:20);
   - keep the part-only `building:part` areas.
2. In `build-map.mjs`:
   - parts as their own extrusions, outline raised or suppressed;
   - height '0' treated as missing;
   - `tower` handled by the commercial or apartment rule;
   - neighbour-median height inference;
   - export `levels`, `minLevel`, `roof:height`/`roof:levels`, `addr:street`, shop and amenity names per footprint, and tree species/leaf_type;
   - `map.furniture` nodes with node ids (signals, crossings, give_way, stop, lamps, bus stops with tags, benches, bins, bike parking, post boxes, bollards, hydrants, street cabinets);
   - sidewalk tags; walls, retaining walls and fences; bridge decks and elevated paths with layer; `junction=roundabout`.
3. Re-drape road, walk, path and ballast at 2 m (A5).
4. Optional: offline `street.bin` (e, dLane, cos2θ, sin2θ as half floats) bounded to the field.
5. Write the decided constants (A1: kit grid and datum rule) as a header comment in build-map.mjs and the level file.

**0-LEVEL** (owner: `src/data/brisbane/index.js`)
- `cells`: a 256 m grid over the field, range about 150.
- `groundField` and `streetField` descriptors, from `ground.bin` and `street.bin`.
- Loader for `map.furniture`.
- `fogDatum`.
- Real `spawn` / `shots` placeholders.
- Fix `streets: []` consumers by adding `level.streetField`.

**0-LOD** (owner: `src/world/lod.js`)
- O(1) grid `cellAt`.
- Verify the 'far' mode with `track()` (lod.js:102).

## Phase 1: refactor the shared kits (parallel, disjoint files, TS-identical gate)

**1-SHADER** (owner: `src/materials/shader.js`, `noise.js`, `materials/index.js`, `render/wetground.js`)
- Ground-height texture read in `VERT_MAIN`, giving `rfHG`/`rfHR`. Applies to lines 180, 199, 237, 253 and 255; fixes the kerb arris.
- Street-field `rfStreet` texture path.
- `aRfFloor` as a vec3 under `RF_FLOORS`.
- `uvS` fix (l.146); kerb run (l.259); rotated slabs (l.405-442) and features (l.346-347, 389); orthogonal tangents (l.505).
- Pondable gate (l.468); trackZone parameter (l.328).
- Rain-ripple registry; kind-5 `puddleAt` branch.
- Test: TS identical, Brisbane kerb screenshot.

**1-FACADE** (owner: `src/world/buildings/{batch,facade,ground,extras,index,styles,signs}.js`)
- `Frame` `oy`, `edgeFrame`, `matrix()`.
- Export `buildLot` and `finishBatch`.
- `opt.depth`, `F.walkW`, `unitFrame`.
- `nUp <= 0` cornice; `bw` guard.
- Roof extras on a rotated frame.
- Brisbane archetypes in `styles.js` (render, sandstone, Queensland brick, 1970s concrete, curtain), with no `fireEscape` and no tanks.
- `signs.js` packer guard.

**1-STREETKIT** (owner: `src/world/street/*`, `src/world/props/*`)
- Exports: `signalKit`, `makeSignalPlan` (phases by arm), `lampPole`, `luminaire` (colour and cat arguments), sign `post(baseY)`, `manhole`/`drain`/`pit` with yaw and y function, wear `ribbon`/`blob`, `paintStrip` with y function.
- `travelSign` reads `level.driveSide`.
- `clear()` gets safe defaults (robber, door).
- New files for AU content:
  - `street/atlas_au.js`: name-blade atlas pages keyed by road name, AU speed, GIVE WAY, STOP and parking signs, ped figures;
  - `props/furniture_au.js`: council bin, wheelie bins, red post box, J-pole bus stop, hydrant marker.

**1-BACKDROP** (owner: `src/world/backdrop/*`)
- Export `makeTowerBuilder`, `makeBackdropUniforms`/`boxMesh`.
- Ground-y input for `facade.js:244`/`:246`/`:249` and `glsl.js:51`.
- A non-grid points-layer API for far lights, generalised from `streetlife.js`.

**1-RENDER** (owner: `src/render/atmosphere.js`, `post.js`, `render/index.js`, `render/lights.js`)
- Fog reference height.
- Per-level env horizon parameters.
- Optional spatial pre-cull or cell gating in light scoring.
- Expose `lightState` save and restore.

**1-FX** (owner: `src/fx/weather.js`, `fx/rain.js`)
- Use published y for manholes and vents (`floorY = h.y`).
- No fallback to Times Square coordinates when `level.kind === 'terrain'`.
- Accept surface kinds 'walk'/'path'.

## Phase 2: Brisbane adapters (new files only, plus one integrator)

**2-DATA** (owner: new `src/world/brisbane/streetdata.js` and `heights.js`, pure data)
- KerbRun, Corner and Junction derivation (street report §6.3).
- `surfY`/`baseY`/`normalAt`; after the Phase 0 re-drape these are just `Ty + lift`.
- Fronts lookup for facades (A4).
- Must land before 2-FAC and 2-FURN finish. Agree the interface first so they can start against a stub.

**2-FAC** (owner: new `brisbane/facades.js` and `brisbane/towers.js`; also owns the existing `brisbane/buildings.js`)
- Edge facades through `buildLot`.
- Per-cell batches through `finishBatch`.
- `aRfFloor` on the flat buildings.
- Towers above the floor cap through `makeTowerBuilder` (edge-box variant).
- The flat builder becomes the 'far' LOD and the fallback for timber and metal buildings.
- `lightState.cat = 'buildings'`.
- Publish steam vents, lights and doors.

**2-FURN** (owner: new `brisbane/furniture.js`, `brisbane/signals.js`, `brisbane/markings.js`)
- Lamps (cat 'street'), signals (cat 'signal'), signs, ironwork, tree pits under OSM street trees, bus stops, OSM benches, bins and bollards, utility poles and wires in Spring Hill and Petrie Terrace.
- AU markings: move them out of `brisbane/index.js:111-149`, and add stop and give-way lines and signal crossings.
- Instanced per type, split per cell; colliders base-relative.
- Publishes the `G.street` contract (signals with arms and phases, manholes with y).

**2-TOD** (owner: `src/data/tod.js`)
- Brisbane sunset and night: light gains, glow keys, `glassSky`, fog density re-tuned after the 1-RENDER fog fix.

**2-INT** (owner: `src/world/brisbane/index.js`, the only editor)
- Call the adapters in order.
- Wrap each with `lightState.cat`; call `followSun`.
- `G.lod.splitGroup` on trees, surfaces ('ground') and furniture; terrain chunks stay as they are.
- Assign `G.street`, `G.buildings` and `G.props`.
- Swap the kerb for the TS kerb profile along KerbRuns (rounded lip and ramps), or keep the flat kerb plus the shader fix.
- Run TS-identical and Brisbane benchmark shots.

## Phase 3: night and far field (after Phase 2)

**3-NIGHT** (owner: 2-FAC files and `tod.js`)
- `@card` windows with `lightPattern` for Brisbane.
- An `airGlow` writer.
- Light budget per cell.

**3-FAR** (owner: new `brisbane/far.js`, plus `tools/brisbane` for the wider DEM and skyline extract)
- Low-resolution DEM ring to about 5 km.
- Skyline boxes outside the bbox.
- Far-light points along outside roads.
- 'far'-tracked flat buildings inside.

**3-SHADOW** (owner: `render/shadows.js`, plus a near-tree subset in `brisbane/trees.js`, which takes trees out of index.js)
- Tree and furniture tight-cascade casters.
- Tower depth casters.

## Phase 4: special kits (parallel, new files)
- **4-HOUSE:** `brisbane/houses.js`, the Queenslander kit.
- **4-LM:** `brisbane/landmarks.js`, for City Hall with its clock tower, the BGS Great Hall and campus, Roma Street station, and the King George Square canopies.
- **4-STRUCT:** `brisbane/structures.js`, for road, rail and foot bridges, piers, tunnel portals, retaining walls, fences and guard rails from the Phase 0 exports.
- **4-RIVER:** `brisbane/river.js`, reusing the `world/river` water shader at `waterY`, with an optional planar mirror limited to the river's plane.
- **4-MAT:** `materials/defs.js` and `assets.json`, for the new scan sets (corrugated iron, weatherboard, Brisbane tuff, face brick, terracotta tile) and lazy loading per level.

## Phase 5: life
Traffic and pedestrians on the KerbRun/Junction graph with the signal phase contract. Owners: `game/traffic.js` and `game/peds.js`, generalised to arms.

## Phase 6: tuning and QA
- Side-by-side TS and Brisbane shots at midday, sunset and night.
- Per-district density tuning (`litK`, `neonP`, furniture rates).
- Performance against the Phase 0 benchmark.
- Remove the cited dead references: build-map.mjs:290 and the facades `inLot` stub.

## Critical path
0-DATA, then 0-LEVEL, then 2-DATA, then 2-FAC and 2-FURN, then 2-INT. 1-SHADER, 1-FACADE, 1-STREETKIT, 1-BACKDROP and 1-RENDER run in parallel with 0-DATA, because they only need the agreed field and attribute formats, not the final data.