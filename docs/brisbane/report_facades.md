# Building facades: how to reuse the Times Square kit for Brisbane (read-only investigation)

I edited nothing. Line numbers below were re-checked with `grep -n` file by file.

**Main finding.** `Frame` (`src/world/buildings/batch.js`) is already a general oriented frame in XZ: origin, unit vector along the wall, outward normal, length. Almost every facade builder goes through it, so arbitrary-angle edges mostly work as they are. What breaks Brisbane is in three places:
- **No y origin.** Every builder writes absolute y measured from 0.
- **Per-lot logic is tied to an axis-aligned box with N/S/E/W faces.** This is the code that classifies faces, sets up the roof, picks the main face and adds collision.
- **A few hard-coded grid and y=0 shortcuts.**

## 1. Call chain: from a lot to finished geometry (`src/world/buildings/index.js`)

**Setup**
- `create(G)` at :18 makes `uniforms {uTime, uLit}`.
- :21 hooks time of day: `uLit = (p.glow.windows, p.glow.windowsOn)`.
- :23 makes one `Batch` for the whole level (`bCore === bOuter`).
- :24 `makeAtlases(G)` (signs.js:36) builds the canvas atlases and the special `@` materials.
- :25 `state` holds lights, steamVents, ac, store, doors and lots.

**Per lot (loop at :43–113)**
- :44 skips `lot.custom`.
- :45 picks `lod`: 1 for outer lots, or west_side lots when `wslod` is set.
- :46 `r = G.rng.fork('bld_'+id+'_'+seed)`.
- :47 `S0 = STYLES[lot.style]`; when `level.variety` is set, `varyStyle` (styles.js:77) runs.
- :49 applies `lot.litK`.
- :50 `P = lotParams(lot,S,r)` (styles.js:84).
- :51–62 the variety pass compares touching lots by AABB.
- :64 `ctx = {G,B,r,lot,S,P,lod,atl,state,ac,uniforms}`.
- :65 `classify(lot,f)` (:28–33) for each of S/E/N/W. It probes 1.2 m outside the AABB face and calls `G.surfaceAt`, giving `street`, `alley`, `party` or `edge`.
- :67 main face = first of `lot.fronts` that is a street.
- :69 a diagonal lot gets `lotR`, a rectangle for roof furniture.
- :70 `makeGround(ctx)` (ground.js:38) and `makeExtras(ctx)` (extras.js:18).
- :71 `frames[f] = faceFrame(B, lot, f, kind==='street' ? level.curbH : 0)`.
- :74–96 for each face:
  - `opt = {lod, extL, extR, kind, isMain, face, mainFrame, main}`. Left and right neighbours come from the FACES ring order at :77.
  - **street:**
    - `buildUpper(ctx,F,lot,S,P,opt)` (facade.js:16): piers, then per bay and floor the spandrel, reveal (`F.hole`), window card (`F.card`), sill, lintel, `frameBars` (facade.js:7), AC entries pushed to `ctx.ac`. Then the courses (:63–65) and `cornice()` (facade.js:97), which draws bracket, heavy, classical, stepped, flat or none, plus the parapet inner face and coping. Curtain styles go to `buildCurtain` (facade.js:71) instead.
    - `ground.street(F,opt,up)` (ground.js:436): cuts the face into units of about 10 m (:447) and builds `shop` (:188), `lobby` (:320), `garage` (:355) or `wallUnit` (:375). Each unit then fills wall from `FAS` to `GROUND_H` (:458). The hero store (:412) only runs for `lot.hero`.
    - `extras.streetFace` (extras.js:79): fire escape (:21), downpipe (:71), grime (:53).
  - **alley:** `buildUpper` with `STYLES.service`, then `ground.service` (ground.js:462), then `extras.serviceFace`.
  - **party or edge:** `buildBlank` (facade.js:140), plus `extras.partyFace(F, nh)` (extras.js:89) when the lot stands more than 4 m above its neighbour. `nh` comes from `neighbourHeight` (index.js:34), an AABB probe. Advert candidates (:93) are E/W faces only.

**Roof (:97–99)**
- A `lot.tower` lot gets a plain `roof_tar` faceY over the AABB.
- Otherwise `extras.roof(frames, kinds)` (extras.js:135) runs: tar or gravel, seams, bulkhead and lamp, lift overrun, water tank, plant, vents and steam vents, dishes, puddles, skylights, and the street-parapet billboard.
- :100–103 a diagonal lot also gets a roof wedge.

**Collision (:104–112):** `G.collision.addBox` with an AABB, `y0: 0, y1: lot.height`. A diagonal lot gets a staircase of boxes.

**After the loop**
- :114 `wallAdvert` (extras.js:247).
- :117 `makeCardMaterial` (windows.js:9).
- :120–128 `resolve(key)` maps keys to materials: `@card`, `@em:`, the atlas `@` materials, and `G.mats.get(name, {color})` for `'name|0xrrggbb'`.
- :129 `buildMeshes` (batch.js:119): one mesh per material key.
- :131 `G.lod?.splitGroup`.
- :135–147 the AC units become one InstancedMesh. Each matrix is built from the frame: `m4.set(F.rx,0,F.nx,p.x, 0,1,0,p.y, F.rz,0,F.nz,p.z)`, which works for any orientation.
- :149–163 landmarks and billboards (only if lots ask for them), and the api.
- :160 the store fallback reads `level.store.door`. Brisbane defines a dummy store, so this is safe.
- Outside consumer: `fx/weather.js:51` reads `G.buildings.steamVents`.

## 2. The face frame

`class Frame` (batch.js:32), `constructor(B, ox, oz, rx, rz, nx, nz, len, gy=0)` at :35:
- `(ox, oz)` is the wall's left end as seen from outside.
- `(rx, rz)` is the unit vector along the wall. `(nx, nz)` is the outward normal; `faceFrame` always uses n = (−rz, rx).
- `len` is the wall length. `gy` is the height of the pavement outside, relative to the frame's base.
- Local coordinates: u along the wall (left to right from outside), y up, d outward.

Methods:
- `wx`, `wz`, `world(u,y,d)` (:40), `quad` (:43), `quadN`, `faceD` (:57), `faceU`, `faceY`, `box` (:70), `hole`, `tint` (:86), `card` (:91), and `sub(u0,len)` (:96), which shifts the origin along the wall.

`faceFrame(B, lot, f, gy)` (:103) builds only S, N, E and W frames from an AABB, plus the one `diag` variant. `faceLine` is at :114 and `worldFrame(B)` (:116) is the identity frame.

**Arbitrary angles are fine.** `facade.js`, `ground.js` (unit builders), `extras.js` (street, service and party faces), `windows.js` and the AC instancing all work only in (u, y, d). The window-card shader builds its tangent as `cross(up, wN)` (windows.js:22).

**There is no y origin.** `quad` writes `p[1]` as the world y (batch.js:46), and `world()` returns y unchanged.

**Winding for Brisbane.** For an edge a→b with outward normal n, r = (nz, −nx). With `sgn > 0` (Brisbane's `buildings.js:60–68` convention), the frame origin is `b` (that code's `Bp`) and the frame runs toward `a`.

### Everything that breaks for an arbitrary-angle edge or a non-zero base y

**Absolute y everywhere (fix: add `oy` to `Frame`)**
- `facade.js`: `GROUND_H`/`FLOOR_H` (:17–18), the fins at `lot.height` (:39), the curtain cap (:89–92), the cornice top `= lot.height` (:98), and `buildBlank` (:141).
- `ground.js`: `TOP`, `FAS`, `GD` constants (:8). Piers, bulkheads and jambs start at y = 0 (for example :202, :240, :260, :357, :377, :397, :402, :474, :517).
- `extras.js`: `GROUND_H` at :26, :48, :61, :67, and the roof `yR = lot.height - 1.1` (:136).
- `index.js`: :98, :102, :108, :112.

**Bypass the Frame (raw world coordinates)**
- `extras.roof` uses `worldFrame` plus a lot AABB at extras.js:136, 154, 160, 165, 170–171 and 176–234.
- Every `B.addGeom` call with world matrices: extras.js:162, 166, 210–212, 221, 230, 234.
- The raw light position at extras.js:185 and the steam vent y at :235.
- The roof billboard finds its frame with `['S','N','E','W'].find(...)` at :140.

**Lot-AABB and face-letter logic**
- `index.js`: FACES (:16), `classify` and `neighbourHeight` (:28–39), `touch` (:53–54), the main face (:67), diag/`lotR` (:69), left and right by FACES order (:77), adverts on E/W only (:93), the AABB roof (:98), and AABB collision (:104–112).

**Grid and y=0 shortcuts in ground.js**
- :54 and :369 pick the footpath width with `|F.oz| - 14 < 0.01 && F.rz === 0 ? 5 : 4`.
- :58 puts the second spill decal at absolute y 0.022, flat and reaching 9 m out, so it floats or gets buried on a slope.
- :439 face depth `fd` comes from the AABB by face letter.
- :418 the hero store uses `lot.door.x - lot.minX`.

**Corners**
- `extL`/`extR` (facade.js:63–65, 101–105, 116–119) run courses and cornices 0.1–0.72 m past the corner. That assumes a 90° convex corner: acute or reflex corners poke through or leave gaps.

**Shared material shader (`src/materials/shader.js`) uses world y as height above ground**
- :238 bakes the floor grid in: `ledge = wp.y > 4.6 ? fract((wp.y-4.6)/3.5) : wp.y/4.6`.
- :180, :199, :237, :253 and :255 are near-ground effects (glass film, paint wear, splash, gutter, arris).
- On terrain these miss or vanish. Materials are world-space triplanar, so arbitrary orientation itself is fine.

**Edge cases in the builders**
- `buildUpper` returns at facade.js:21 when `nUp <= 0`, before `cornice`. A 1-floor lot (701 Brisbane buildings) would get no parapet between `GROUND_H` and `height`.
- facade.js:26 `ww = min(winW, bw - 0.75)` goes negative when L is under about 1.35 m. There are 7165 Brisbane edges under 3 m, and OSM rings have collinear vertices, so collinear runs need merging.
- `shop` needs about 3 m or more of span (1.5 m door plus piers).

## 3. What a lot must carry

From `grep -on "lot\.[a-z]*"`:
- **Needed by the kit:** `id`, `seed`, `style`, `floors`, `height`. The kit expects `height === 4.6 + (floors-1)*3.5 + 1.1` (times_square.js:99); a larger value gives a stretched blank parapet, a smaller one inverted geometry. Also `groundFloor`, `sign`, `fronts`, `outer`, `hero`.
- **AABB-only fields:** `minX`/`maxX`/`minZ`/`maxZ` and `block` (variety touch), `diag`.
- **Optional:** `tower {h, inset, kind}`, `custom`, `signs`, `district`, `litK`, `neonP`.
- `subSign` and `door` are hero only.
- Level-wide inputs: `level.variety`, `curbH`, `bounds`, `store`, and `G.surfaceAt`.

`groundFloor` drives `street()` (ground.js:450–457):
- `'retail'`: shop.
- `'lobby'`: lobby on the main unit, other units 60% retail, else lit `wallUnit`.
- `'garage'`: garage on the main unit, other units 35% retail, else wall.
- Anything else: `wallUnit` (lit if `'office'`).

**What Brisbane's `map.json` can supply** (fields: `id, name, type, style, landmark, colour, roof, base, y0, top, height, ring, holes`):
- `seed`: from `bd.id`.
- `height`: `bd.top - datum`.
- `floors`:
  - only by inverting `height = levels*3.4 + 1.2` (build-map.mjs:276). `building:levels` itself is dropped.
  - Heuristic defaults also skew the data: 2194 buildings come out at 2 floors because `yes` gets 9 m.
- `style` family: `bd.style` (brick, render, concrete, timber, glass, stone, metal).
- `groundFloor` from `type`:
  - retail or commercial: retail;
  - office, hotel or apartments: lobby;
  - parking: garage;
  - house, school or church: wall.
- `fronts`: edges whose outward probe hits `maskAt` road or walk within about 6 m. Footprints sit back from the footpath; `surfaceAt` returns `'lot'` for paving and `inLot` is a stub (data/brisbane/index.js:191), so `classify` cannot be reused.
- `sign`: only `bd.name`. Shop and amenity points are not exported.
- wall tint: `bd.colour`. Roof: `bd.roof`.
- `tower`: when `height` is above the modelled cap.
- `litK`/`neonP`: per district.

Recommended data change at build-map.mjs:275–296: emit `levels`, `minLevel`, `addr:street`, and the names of shop/amenity points inside each footprint.

## 4. Window cards

**What they are.** One quad per pane under key `@card` (batch.js:91). Per-vertex attributes (windows.js:3–6):
- `c1` = light rgb × intensity, plus kind (0 lamp, 1 office tubes, 2 TV);
- `c2` = pane size in metres, blind fraction, seed;
- `c3` = glazing divisions, curtain width, sill height, rail.

**Shader** (`MeshStandardMaterial` with `onBeforeCompile`, windows.js:9–115):
- The vertex stage computes the view vector in the pane's tangent frame (`vTV`).
- The fragment stage ray-casts a room box: depth 2.8–5.4 m, side extension and sill set by seed. It draws the back wall with door, picture and furniture silhouettes, a ceiling with tubes or a fitting, a floor, blinds and curtains that glow unevenly, sill clutter and glazing bars. The glass is glossy and metallic (envMap reflections).

**Lighting by time of day**
- `lit = c1.rgb * uBldLit.x * step(hash(seed+31), uBldLit.y)` (windows.js:34). `uLit` is set from `p.glow.windows` and `windowsOn` (index.js:21). TVs flicker from `uTime` (:36).
- Glass reflection follows `p.glassSky` through `cardMat.envMapIntensity` (index.js:118).
- Shop interiors, signs, neon, reflections and spill are bound at signs.js:175, 377, 392, 455 (`bindEmissive`/`bindColor` to `signs`, `interiors`, `neon`, `shopGlass`, `spill`).
- Which panes are lit: `lightPattern(r, floors, bays, mode, litP)` (windows.js:167). `'single'` gives homes with paired rooms, `'runs'` gives office runs. It draws the legacy pattern first and discards it, so later random draws stay where they were.

**Cost and batching**
- No instancing: every pane is merged into one `@card` mesh (one draw call, plus the shadow pass because of `cast: true` at index.js:121). `buildMeshes` switches to Uint32 indices past 65535 vertices.
- About 80 floats per pane are held in plain JS arrays (batch.js:11) until meshes are built.
- One punched window in `buildUpper` at lod 0 is about 23 quads (about 46 triangles): spandrel, 4 reveal sides, card, sill box, lintel box, 8 `frameBars`. Lod 1 drops `frameBars`, giving about 30 triangles. A curtain pane is about 2–4 triangles.
- AC units are the one instanced part (index.js:135–147).

**Brisbane scale** (edges ≥ 3 m, timber and metal excluded, all faces):
- uncapped: about 357k panes;
- capped at 10 modelled floors: about 245k;
- capped at 6: about 197k.
- For comparison, Times Square is 979 lots and 105 km of lot perimeter; Brisbane has 3802 buildings and 333 km of edges.
- Over 10M triangles uncapped is too many. Brisbane needs `level.cells` (currently `[]`, so `lod.js:14` leaves LOD off), per-cell batches, `lod = 1` beyond the nearest cells, and floor caps with shafts above.

## 5. Materials per style (styles.js)

All are `G.mats` names, plus the atlas `@` materials and `@card`.

| Style | Walls | Trims | Base | Cornice | Frames |
|---|---|---|---|---|---|
| `brick_tenement` (:6) | brick_red, brick_brown, brick_tan | stone_limestone, brick_painted, terracotta | stone_granite, cast_iron, brick_painted | bracket in metal_painted_green, cast_iron, terracotta, metal_painted_black, brick_painted | wood_painted, plastic_white, metal_painted_green/black |
| `brick_commercial` | brick_tan, brown, painted, red | terracotta, stone_limestone | granite, cast_iron, limestone | heavy in terracotta, limestone, brick_painted | metal_painted_black, wood_painted, metal_painted_green |
| `stone_office` | stone_limestone, stucco | limestone | granite | classical, limestone | metal_dark, metal_painted_black, aluminium |
| `concrete_modern` | concrete_panel, concrete_dirty | same | concrete_dirty, granite, tile_black | flat in aluminium or metal_dark | aluminium, metal_dark |
| `glass_curtain` | glass_dark | aluminium, metal_dark | granite, tile_black, aluminium | cap | aluminium |
| `art_deco` | stucco, limestone, brick_tan | terracotta, limestone, metal_painted_green | granite, tile_black, tile_green | stepped, limestone or terracotta | metal_dark, green, black |
| `service` | brick_brown, concrete_dirty, brick_painted | concrete_dirty | concrete_dirty | none | metal_dark, metal_rusty |

- `art_deco` also takes spandrels from terracotta, metal_painted_green, metal_dark, tile_green.
- Variants at :59–70: `prewar_brick` and `limestone_block` (tinted `'name|0x…'`); `modern_slab`; `deco_tower`; `curtain_blue`, `curtain_bronze`, `curtain_green` (spandrel `glass_dark|tint`).
- Side walls (`lotParams` :84): brick_brown, brick_painted, concrete_dirty.
- Ground floors pick from tile_*, wood_*, metal_painted_*, chrome, aluminium and glass_storefront.
- Extras use the metals, roof_tar, gravel, wood_plank and plastic_white.
- `resolve` (index.js:126) turns off shadow casting for glass, emissive, chrome, tile, plastic, aluminium, wood_painted, wood_dark and alley materials.
- **Brisbane mismatches:**
  - `fireEscape` and water tanks (`roof: 'tank'`) are New York features.
  - There is no render, sandstone-tone, Queenslander timber or hip-roof archetype. Timber and metal buildings should stay on the current builder.

## 6. Collision

- Times Square: index.js:112 adds one AABB box per lot (`y0: 0`), or a staircase for diagonal lots (:104–111).
- Facade geometry (awnings, fire escapes) has no collider.
- For Brisbane, keep the existing per-edge `G.collision.addWall({ax, az, bx, bz, nx, nz, y0: base-2, y1: top})` at world/brisbane/buildings.js:98 (API at core/collision.js:95), and drop the AABB path.

## 7. Adapter design

**Signature.** New file `src/world/brisbane/facades.js`:
```js
buildEdgeFacade(ctx, {
  a, b, n,          // edge endpoints [x,z] in ring order, unit outward normal [nx,nz]
  datum,            // absolute y that kit y=0 maps to: the building's upper-floor datum
  units,            // (u0,u1) => { oy, gy, walkW }: per ground-floor unit road-level y, footpath lift and width
  lot,              // pseudo-lot { id, seed, style, floors, height (relative to datum), groundFloor, sign, neonP, litK, outer:false, hero:false }
  kind,             // 'street' | 'service' | 'party' | 'blank'
  extL, extR,       // only when that corner is convex and 70–110°
  isMain, nh,       // nh = neighbour top - datum (party walls)
  depth,            // building depth along -n (replaces ground.js:439 fd)
})
```
- It builds `F = new Frame(B, b.x, b.z, n.z, -n.x, n.x, n.z, len, gy, datum)`. The origin is `b` when the ring has positive signed area.
- Then it calls `buildUpper` / `ground.street` or `service` / `extras.streetFace` or `serviceFace` / `buildBlank` and `partyFace`, exactly as index.js:79–95 does.
- Per building: merge collinear edges, skip windows on edges under about 2.5 m (`buildBlank`), and set `datum = max(unit oy) over street edges`.
- `floors = clamp(round((min(top, datum+cap) - datum - 5.7)/3.5) + 1)`, and `lot.height` is set to the exact kit value.
- Roof: earcut cap (reuse Brisbane buildings.js:103–112) at `datum + height - 1.1`. Roof furniture runs on the largest inscribed rectangle in the polygon's oriented bounding box, through a rotated frame.
- Above the cap, add a shaft.
- Collision stays on per-edge walls.

**Required code changes**
1. **batch.js:35–46, :96, :103.** Add `oy` as a 10th constructor argument (default 0). Add it to y in `quad` (:46) and in `world()` (:40), pass it through `sub()`, and add `edgeFrame(B, a, b, n, gy, oy)` plus `Frame.matrix()` for `addGeom`. Times Square keeps `oy = 0`, so nothing changes there.
2. **index.js:43–113.** Extract `buildLot(ctx, faces[{F, kind, extL, extR, isMain, nh}], roof)` out of the letter-based loop. Extract :116–147 (resolve, buildMeshes, AC instancing, time-of-day hooks) into `finishBatch(G, B, atl, uniforms, group)` so Brisbane can reuse it per cell.
3. **ground.js.**
   - :54 and :369: use `F.walkW ??` the current formula.
   - :58: skip the road-spill quad when `F.slope`, or drape it.
   - :439: use `opt.depth ??` the current value.
   - :436–459: add `opt.unitFrame(u0, u1)` so each unit gets its own `oy`/`gy` sub-frame, with a fill to the building `GROUND_H` and a plinth down to `bd.base` on the downhill side. 748 buildings drop more than 3 m across their footprint.
   - Export `shop`, `lobby`, `garage` and `wallUnit` from `makeGround`.
4. **facade.js:21.** Still call `cornice` when `nUp <= 0`. **facade.js:26:** guard against `bw < 0.75`.
5. **extras.js:136–235.** Take a roof frame and rectangle in place of the lot AABB and `worldFrame`, multiply `addGeom` matrices by `frame.matrix()`, and offset the light at :185 and the steam vent at :235. **:140:** use `Object.keys(kinds)` instead of the S/N/E/W list.
6. **styles.js.** Add Brisbane archetypes: render/stucco with `RENDER` tints, sandstone, Queensland brick, 1970s concrete, curtain. Use `roof: 'plant'`, no `fireEscape`, and add matching `SHAFT_KIND` entries.
7. **signs.js:9–20.** `shelfPacker` wraps around and overwrites cells once full. There are 65 big cells (:47) and 96 small ones. Set `lot.neonP` so signs go through the shared brand `cacheKey` path (ground.js:212–216), and use lod 1 for distant lots.
8. **Lights.** Each shop registers 1–2 spots plus a halo (ground.js:223, :313), and doors and lamps add more (:406, :488, :510). `MAX_HALOS = 768` (render/lights.js:18). Register lights only for lod-0 cells.
9. **LOD.** Add cells on a 256 m grid to `data/brisbane/index.js:163`, aligned with `TILE = 256` in world/brisbane/buildings.js:14/22. Track the existing flat per-tile meshes as `'far'` with `G.lod.track`, and split the detail with `G.lod.splitGroup`.
10. **materials/shader.js:180–255.** Supply a ground or datum y (per-vertex attribute or uniform) for the floor-ledge and near-ground terms.
11. **Brisbane api.** Expose `G.buildings = {steamVents, lights, doors}` for `fx/weather.js:51`.

## Tower shafts above the modelled floors

**How they work now** (backdrop/city.js:517–532)
- For each `lot.tower {h, inset, kind}`:
  - :523 `y0 = l.height - 0.4` and `H = t.h - y0`. This assumes the lot stands on y = 0.
  - :522 skips the tower if the inset footprint is under 8 m or `H < 10`.
  - :526 sets `yBase = y0, shaft = true`. `box()` (:42–46) then adds `yBase` to every part and zeroes `gH` and `shadowH`.
  - It calls `building(r, inset AABB…, H, tier 0, kind)` (:89). Unless the id is one of three hand-built Times Square towers (`buildTimesSquareTower` returns false otherwise, times-square-towers.js:14).
- `building()` gives:
  - podium, setbacks, cruciform or 45° plans, wings;
  - deco crown and needle, glass crown and mast, lit bands;
  - name boards facing `towardLevel()` (:57), which always picks +z for a building inside the bounds;
  - roof plant.
  - Screens and roof billboards are skipped when `shaft` is set.
- The yaw computed at :519–520 for diagonal lots is never used.
- Below the shaft the lot's roof is plain tar (buildings/index.js:98).

**How they are drawn.** One InstancedMesh of unit boxes (backdrop/index.js:72–94) with `makeFacadeMaterial` (backdrop/facade.js:360).
- Ten triangles per box, whatever the window count. Floors, bays, lit offices with plant floors, the ground-floor shop band and the roof are all drawn by the shader.
- No shadows cast or received, transparent queue at renderOrder −12.
- Instance yaw is supported. The shader works in box-local coordinates (`vL`, `sideX`, `along`, `h = vL.y`, facade.js:72–75), so rotated boxes and non-zero base y are fine for the window grid.

**Can they be used for Brisbane's CBD towers?** Yes, with refactoring. 172 buildings are 45 m or taller (maximum 269.7 m).
- `building()`, `box()`, `point()`, `boxMesh` and the uniforms (backdrop/index.js:36–55) plus `sync`/time-of-day (:157–189) are all closures inside `buildCity` and `create`. The backdrop module never runs for Brisbane, and running it would lay a Manhattan grid around the map.
  - Export a `makeTowerBuilder({rng, box, point})` and a `makeBackdropUniforms(G)`/`boxMesh`.
- Footprints are rectangles only.
  - Option one: build in a local frame of the polygon's oriented bounding box and rotate every box's centre and yaw. This overhangs irregular footprints.
  - Option two (better for irregular towers): one thin box per polygon edge, with `sx = len`, `sz = 0.4`, `yaw = atan2(nx, nz)`, `y = datum + modelled height`, `sy = top - y`, plus an earcut roof cap.
- Shader terms in absolute world y need a ground-y input: `sunVis` against `shadowH` (facade.js:244), occlusion `smoothstep(0, 80, yW)` (:246), the lamp wash `exp(-yW/6.5)` (:249), and haze mist `exp(-y/38)` (glsl.js:51). Leave `towerProfile` at 0: the reflection height map in tower-reflections.js is fixed to 768 m around the origin and to lot AABBs.
- Shafts cast no shadow. A 200 m tower would want a depth-only shadow caster.
- Curtain styles could instead be modelled at full height with `buildCurtain`, at roughly 2–4 triangles a pane, within detail range.
- Far proxies: the Times Square version (city.js:535–552) is one axis-aligned box per lot at y = 0. For Brisbane, use the existing flat buildings, or the same edge-box approach.
