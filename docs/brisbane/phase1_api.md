### API changes made by these fixes
- `makeStreetField(f)` returns `{ js, tex (RGBA16F DataArrayTexture), layers: 1 | 2, xf, field }`. `tex2` and the `tRfStreet2` uniform are gone; `RF_STREET2` is now set when `layers > 1`.
- `lightState.grid`, `push(cat, {grid})`, `with(cat, fn, {grid})`, and `addLight` grid defaulting to `state.grid`.
- `bdTravelDir(vec3 vel, phase, range)`.
- `trafficAlong(..., { tol = 1, minRun = 20 })`; points now carry `vy`.
- Verandah gate: `F.walkW === 0` turns it off, and any `gy` works.
- `{floors:true}` materials carry `defaultAttributeValues`.
- `installRainRipples` is idempotent per `G.mats`.

### Consolidated Phase 1 API for Phase 2 adapter authors
Everything is off by default. File paths are under `src/`.

**`materials/index.js` and `noise.js`, `shader.js`**
- `setGroundField(G, field)` / `setStreetField(G, field)`.
- `G.mats.configure({ ground: field | true | null, groundFrag = false, street: field | true | null, anyAngle = false, trackE: m | null })`. It returns the config; live materials and clones recompile.
- `level.rfShading = {…}` applies the same options at create. The street field switches on automatically when `level.streetField` exists; the ground field never does.
- **Ground field:** `level.groundField = { x0, z0, nx, nz, cell, data: Float32Array, interp: 'tri2', lift: { road = .02, walk = .17 } }`.
- **Street field:** `level.streetField = { x0, z0, w, h, res, data (RGBA half or Float32: e, dLane, cos2θ, sin2θ), data2? (Uint8 RGBA: R track threshold ·4/255 m, 255 at junctions; G pondable; B code) }`.
- `G.mats.get(name, { floors: true })` — key `|f`. `aRfFloor` (vec3: datum, first floor height, pitch) is required on each mesh.
- `G.mats.addCompileHook({ match(m), patch(shader, m), key })`, `G.mats.streetAt(x, z)`, `G.mats.config`.
- `puddleAt` follows the kind-5 ground and pondable while a field is configured.
- `noise.js`: `makeStreetField`, `sidewalkRaw(x, z, su = x, sv = z)`, `puddleRaw(x, z, st)` with optional `st.tE`, `groundRaw`.
- **Sampler budget:** 16 is reached on kinds 1/2 with the street field on, and on kind 3 with `groundFrag` plus the street field.

**`render/wetground.js`**
- `installRainRipples(G, { names = RIPPLE_NAMES })` — idempotent, uses the hook registry. `RIPPLE_NAMES` now includes `asphalt_sun`.

**`render/atmosphere.js`, `index.js`, `post.js`, `lights.js`**
- **Fog datum:**
  - `fogRef { x, y }` shared uniform. GLSL is `runoffFog(ray, camY, baseCol, dens, datum)`.
  - The datum comes from `level.fogDatumAt(x, z)` or `level.fogDatum`. `G.render.setFogDatum(number | fn | null)` overrides it; `G.render.fogDatum` holds this frame's value. `?fogdatum=0` turns it off.
- **Cascades:** re-centred on the ground when `level.kind === 'terrain'` and `level.terrainY` exist. `G.render.shadowGround = fn | null` overrides; `?shadowground=0` turns it off.
- **Env horizon:** `p.sky.envOpen = [.03, .45]`, `p.sky.envGroundEdge = -.08`, `level.skyEnv` defaults.
- **Lights:**
  - `addLight({ …, cat, grid })`.
  - `G.render.lightState`: `.cat`, `.grid`, `.push(cat, {grid})`, `.pop()`, `.with(cat, fn, {grid})`, `.gridRadius = 400`, `.haloRadius = 900`.
  - `level.lightCats = { module: cat }`, `G.render.lightGains`.
  - Use cat `'street'`, `'buildings'` or `'signal'`.

**`fx/weather.js`, `rain.js`** (when `level.kind === 'terrain'` and `G.groundY` exist)
- Ground-relative placement.
- Phase 2 publishes, before fx is created:
  - `G.street.manholes [{ x, y?, z, floorY? }]`, `G.street.lamps`, `G.street.treePits`;
  - `G.props` / `G.buildings.steamVents` with world y;
  - optionally `level.weatherBounds`, `level.weatherCentre {x, z}` and `level.weatherCaps` (defaults: vents 48, manholes 32, lamps 170, cones 400, rings 1100).
- `makeRain` returns `ground: { tex, refill(x, z) }` (a 128² R32F texture covering ±32 m).

**`world/buildings/*`**
- `batch.js`:
  - `new Frame(B, ox, oz, rx, rz, nx, nz, len, gy = 0, oy = 0)`.
  - `edgeFrame(B, ax, az, bx, bz, depth = 0, oy = 0, gy = 0)` — outward normal is (−rz, rx).
  - `ringSign(ring)` returns ±1; for +1 rings call `edgeFrame(b, a)`.
  - `F.matrix()`, `F.at(oy, gy)`, `F.isIdentity()`, `F.walkW`, `F.roadSpill = false`.
- `index.js`:
  - `makeKit(G, { atlas })` returns `{ G, atl, uniforms, state, resolve }`; Phase 2 ticks `uniforms.uTime`.
  - `buildLot(kit, B, lot, faces[{ F, kind: 'street'|'alley'|'party'|'edge', key, extL, extR, isMain, nh, depth, unitFrame, drop, verandah, advert, atStart }], { r, S, P, lod, roof: false | { frame, rect, deck, billboard }, roofLot, adverts })` returns `{ S, P, info, frames, kinds }`.
  - `finishBatch(kit, B, group, { label, split, lodRange })` returns `{ meshes, ac }`.
  - Re-exports `Frame`, `edgeFrame`, `ringSign`, `worldFrame`, `Batch`, `STYLES`, `BNE_STYLES`, `SHAFT_KIND`, `lotParams`, `varyStyle`.
- `ground.js` `street(F, opt)`:
  - `opt.depth`, `opt.unitFrame(u0, u1, F)`, `opt.drop`, `opt.verandah` (or `S.verandah`; off when `walkW` is 0).
  - Width guards: 3.2 / 3.6 / 4.2 m.
  - `service(F, { drop })`.
- `facade.js`: `buildBlank(F, lot, key, drop = 0)`; 1-floor lots get a parapet.
- `extras.js`: `roof(frames, kinds, { frame, rect, deck, billboard })`.
- `styles.js`: 9 `bne_*` archetypes, `BNE_STYLES` (render, stone, brick, concrete, glass), `S.sideWalls`.
- `signs.js`: `makeAtlases(G, { guard })` or `level.signAtlasGuard`.
- Kit lights pass no grid flag, so wrap builders in `lightState.with(cat, fn, { grid: true })`.

**`world/street/*`, `world/props/*`**
- `signals.js`:
  - `signalKit(ctx, { uv, lights, signs, back, border, hand, walk, plaque, cat })` gives `head`, `pedHead`, `pole`, `armY`, `mastArm`, `blade`, `pushButton`.
  - `makeSignalPlan(ctx, { signals, time0, lensAttr, tint, walkClear, timing })`.
  - `armPhases(bearings, tol = 35°)`.
  - Constants `CYCLE`, `SIG_HEX`, `LIT`, `HAND`, `WALK`, `visorGeo()`.
- `lamps.js`:
  - `luminaire(ctx, px, pz, y0, dx, dz, reach, rise, { color, cat, head, intensity, distance, kind, halo, haloSize })`.
  - `lampPole(ctx, x, y, z, dx, dz, { style: 'cobra'|'au', h, reach, ry, collide, light })`.
  - `LAMP_COLOR_LED`.
- `signs.js`: `signPost(ctx, x, y, z, fx, fz, kinds, { uv, signs, back, lean, jitter, h, size, plate, collide, take })`, `SIGN_SIZE`.
- `ironwork.js` (`y` may be a function of x, z): `tarRing`, `manhole(ctx, x, z, kind, yaw, y)`, `drain(ctx, p, y, { len, grate, hood, slot, hoodH })`, `treePit(ctx, x, z, { yaw, y, size, hole })`.
- `wear.js`: `ribbon`, `blob`.
- `markings.js`: `paintStrip(..., y)` (`y` may be a function); `travelSign(s, o, level)` follows `level.driveSide = 'left'`.
- `atlas_au.js`: `makeAtlasAU({ names })` gives `tex`, `uv`, `quad`, `plate`, `signSize`, `signShape`, `abbrev`, `name(road)`, `pages`. Also `makeSignMaterial`, `makeLensMaterial`, `AU_PED_TINT`.
- `props/furniture_au.js`: `makeFurnitureAU({ atlas, key })` gives `councilBin`, `wheelieBin`, `postBox`, `busStop`, `hydrantMarker`, `hydrantCover`, `catsEye`, `sizes`. Also `partsTemplate`, `resolveMat`, `instanceParts`.
- `props/index.js`: `clear()` tolerates missing points.
- Phase 2 still has to create the `'@atlas_au'`, `'@sign_back'` and `'@lamp_lens'` materials.

**`world/backdrop/*`**
- `index.js`: `makeBackdropUniforms(G)`, `backdropSceneFog(G)`, `makeBackdropSync(G, U)`, `backdropTodGains(U)`, `boxMesh(list, { geo, material })` (writes `iGnd` from `b.ground`).
- `city.js`: `towerLook(r, H, force)`, `makeTowerBuilder({ rng, box, point, towardLevel, stats, state })`.
- `footprint.js`: `makeSink(rng)`, `boxDefaults`, `pointDefaults`, `footprintOBB(poly)`, `frameSink`, `towerOnFootprint({ sink, r, poly, y, ground, H, kind, tier, face, shaft, shadowH })`, `edgeWalls({ …, t = .4 })`. Phase 2 will probably want `shadowH: 0`.
- `facade.js`: `makeFacadeMaterial(U, sceneFog, tower, { ground })`.
- `glsl.js`: `groundDefines(on)`, `bdTravelDir(vec3, phase, range)`.
- `ground.js`: `makePointsLayer(src, U, sceneFog, { ground, name, renderOrder })`.
- `streetlife.js`:
  - `lampsAlong(point, lines, { spacing, offset, height, col, size, groundAt, keep })`
  - `signalsAt(point, r, nodes, { height, size, groundAt, streak })`
  - `trafficAlong(point, r, lines, { lanes, speed, density, height, groundAt, keep, driveLeft, tol = 1, minRun = 20 })`
  - Constants `SODIUM`, `WARM_WHITE`, `LED`.

### Left undone
- The verandah at `gy = 0` has not been executed.
- The `edgeWalls` roof cap and the slope-aware planar mirror are Phase 2 work. (The render track noted the mirror probably renders uselessly on Brisbane, about y = 0.)
- 3-SHADOW should make the one-line `shadows.js` fix so `groundCascades` can be removed.
- `game/traffic.js` and `peds.js` still assume right-hand traffic.
- No real `street.bin` or `level.streetField` exists yet.

### Landmarks and research overrides (B2)
- `tools/brisbane/overrides/buildings.json` (generated by `overrides/from-dossiers.mjs` from docs/brisbane/landmarks):
  per-building `style`, `colour`, `trim`, `glass`, `roofColour`, `roof`, `roofMaterial`, `landmark`, sourced heights.
  build-map applies them; map.json records gain `trim`, `glass`, `roofMaterial`, `ovr` (the override key) and `osm`
  (OSM's own values where an override changed them); `hSrc` may be `override`. New landmark tags: `parliament`,
  `st_stephens`; the Roma Street busway platform lost `roma_station`; the four playing-field footprints lost `bgs`.
- Colours in the renderer (buildings.js): `b.colour` tints any masonry, render or concrete wall (kit and flat builder),
  `b.trim` the kit's dressings and cornice, `b.glass` a curtain wall's spandrel glass and its tower shaft, and
  `b.roofColour` (with `b.roofMaterial`: slate, tile, copper, metal) pitched roofs; all snapped to steps of 8 per channel.
- `src/world/brisbane/landmarks/`: `heroes.js` buildHeroes(L) -> { sites, ids } (plain arrays per material key, no
  three.js: the Unreal exporter uses it too), `geom.js` the mesh kit, `ids.js` HERO_IDS, `index.js` makeLandmarks(G, L)
  (the three.js meshes). buildings.js plans HERO_IDS as mode 'hero' (collision only) and adds the landmarks group to its
  root (res.groups.landmarks, res.stats.landmarks).

