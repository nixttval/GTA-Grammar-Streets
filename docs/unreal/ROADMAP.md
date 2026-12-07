# Grammar Streets in Unreal: the road to "GTA 6 level"

## Where we are now

`SETUP.md` gets you a drivable Brisbane block-out built from real data:
- the right streets, kerbs, footpaths and markings for left-hand traffic;
- about 3,560 building footprints (wholly inside the modelled rectangle, or cut at its edge: the 129 that crossed it are
  clipped, the rest of each is Google's real building) with the correct footprints and heights, their colours and wall
  types as data, and a facade material that draws windows per floor;
- 549 Queenslanders built with the game's own house builder (stumps, weatherboards, verandah with posts, rails and
  balusters, stairs, window hoods, hipped iron roof), not boxes;
- 91 tunnel portals (a concrete headwall frame and a short liner) where road and rail tunnels start;
- the river, the bridges and the rail lines;
- 1 m ground;
- about 12,600 trees and street-furniture items in their real positions, as grey stand-ins;
- photorealistic Google 3D Tiles for everything around the modelled area;
- Lumen lighting under the Brisbane sun.

That is a strong base. Most hobby city projects never get the layout right, and ours comes from survey data.

To be honest about the gap: GTA 6 is the work of more than a thousand people over years. What makes a game look like
that is not the engine, which you now have, but:

1. hand-made hero assets;
2. layered materials with wear and grime;
3. density: traffic, people and clutter;
4. animation;
5. lighting art direction.

The plan below gets one small, much-loved part of Brisbane (Spring Hill, the CBD and Roma Street) as close to that
as one determined person can. It puts the effort where the camera looks most. Each milestone is playable.

| Milestone | Result | Mostly your hands, or scripted? |
|---|---|---|
| M1 Block-out | `SETUP.md`: drive the real streets | scripted, plus about 15 manual clicks |
| M2 Surfaces | textured roads, footpaths, walls and roofs, landscape layers, real trees and street furniture | your choice of assets; scripts wire them in |
| M3 Landmarks | BGS Great Hall, City Hall, Roma Street station, Queenslanders | your modelling or photogrammetry |
| M4 Life | AI traffic on our lane graph, crowds on our footpath graph, traffic lights | engineering (C++ helps) |
| M5 Game | on foot, entering cars, police, wanted level, missions, HUD, radio | Blueprint work, porting the web game's rules |
| M6 Polish | lighting passes, night, rain, sound, performance | iteration |

---

## 1. Rendering settings (do these first; they cost nothing)

Most are set in `SETUP.md` step 5. Then add a **Post Process Volume**: drag it in from *Place Actors*, tick
**Infinite Extent (Unbound)**, and set:

- **Global Illumination:** Lumen. Final Gather Quality 2, Scene Lighting Quality 2.
- **Reflections:** Lumen. Quality 2, and tick *High Quality Translucency Reflections*. This matters for the glass towers.
- **Exposure:** Manual, or Auto with a narrow range: Min/Max EV100 about 10–14 for daylight. A narrow range stops the
  picture pumping when you drive under the Riverside Expressway.
- **Bloom:** low, and keep **Lens Flares** off. Realism lives in restraint here.
- **Anti-aliasing:** TSR. In Project Settings, choose Rendering > Default Settings > Anti-Aliasing Method = TSR.

Console variables worth knowing. Type them in the console (the **`** key) or put them in
`Config/DefaultEngine.ini` under `[SystemSettings]`:

```
r.Lumen.HardwareRayTracing 1          ; hardware RT for Lumen (RTX cards)
r.Lumen.Reflections.HardwareRayTracing 1
r.Shadow.Virtual.Enable 1             ; Virtual Shadow Maps (sharp, consistent sun shadows)
r.Nanite 1
r.ScreenPercentage 67                 ; TSR upscales from 67% at 1440p/4K: the fps lever
r.DynamicGlobalIlluminationMethod 1   ; Lumen
```

- **Screenshots:** the **Path Tracer** (viewport *Lit* menu > Path Tracing) and **Movie Render Queue** give
  "trailer" quality images of the same scene.
- **Sky:** the sky is CesiumSunSky. Add **Volumetric Clouds** (Place Actors > Visual Effects) and an **Exponential
  Height Fog** with *Volumetric Fog* on, for Brisbane's humid haze.

## 2. Surfaces (M2)

- **Textures.** `MATERIALS.md` maps every slot to free CC0 textures. Its order of value: asphalt, footpath concrete,
  kerbs, then the three most common wall types and metal roofs.
- **Wear and grime** make the biggest difference after that. Steps:
  1. Add a **Runtime Virtual Texture** (RVT) that the landscape writes into.
  2. Have the road and footpath materials blend toward it at their edges.
  3. Add **decals**: oil stains, patch repairs, drain grates, tyre marks, leaf litter, chewing gum.

  `M_GS_Master` is a starting point. Duplicate it and grow it, or replace it with a Fab/Megascans master material.
- **Road paint.** The `Markings` layer is geometry 6 mm above the road. For worn paint, multiply its colour by a
  grime mask texture.
- **Buildings.** The export gives every wall:
  - UV1 = (ground-floor height, floor pitch) per building;
  - COLOR_0 = the building's colour plus a random value.

  `M_GS_Facade` (materials.py) already draws window rows from UV1, one row per floor sized by the pitch, a shopfront
  band on the ground floor, and lights whole buildings at night from the random value. It is a flat mask: next steps
  are a window-atlas texture (curtains, blinds, interiors), parallax "interior mapping" for depth, per-window random
  lighting, and frames / sills as a normal map. It has not been compiled in a real editor yet. This is how big open
  worlds get thousands of believable buildings without modelling each one.
- **Trees.** Brisbane has a strong look: jacarandas, Moreton Bay figs, poincianas, palms, brush box and gums. The
  placement files already sort every tree into these species groups (`out/placements/trees.json`). Get a model per
  group from Fab, Megascans plants, or SpeedTree (check its current licence terms for UE users), and map them in
  `ue_config.ASSET_MAP`. Use Nanite foliage if your engine version supports it (check the release notes), or keep LODs, for the about 6,000 trees.

## 3. Hero landmarks (M3)

The landmarks are exported separately as `SM_Landmark_bgs_*`, `SM_Landmark_city_hall_*` and
`SM_Landmark_roma_station_*`. They are tagged `GS_Landmark` and sit in the Outliner folder `GrammarStreets/Landmarks`.
The game's procedural hero models (src/world/brisbane/landmarks/heroes.js, from the research dossiers in
docs/brisbane/landmarks) are exported whole, one file per site: `SM_Landmark_bgs`, `SM_Landmark_city_hall` (clock
tower, hall dome and portico), `SM_Landmark_parliament`, `SM_Landmark_windmill`, `SM_Landmark_roma_station` and
`SM_Landmark_st_stephens`. The buildings they replace (landmarks/ids.js) get no per-building file; buildings.json lists
them with `family: 'Hero'` and the site's file. Their slots are the usual building ones (walls by material family,
slate / tile roofs on `Roof_Tile`, copper and iron on `Roof_Metal`, dressings facing up on `Bldg_Coping`, windows on
`Bldg_Curtain_Glass`) with the dossier colours in COLOR_0.
To replace one with a hero model:

1. Model it at real scale, for example in Blender (free), with the pivot anywhere you like.
2. Import it and place it over the exported block, using the block as your guide for position and height.
3. Hide or delete the `GS_Landmark` actors it replaces.

Priorities and references:

- **Brisbane Grammar School Great Hall and main building (1880s, Gothic Revival).**
  - Materials: Brisbane tuff and sandstone, slate roofs, timber trusses, stained glass.
  - Approach: photogrammetry of the details (the free **RealityScan** phone app; **RealityCapture**; check their current licence terms), plus a modular stone kit for the walls (buttress, lancet window, gable, parapet).
- **Brisbane City Hall (1930) and its 92 m clock tower.** A neoclassical sandstone facade with a big Corinthian
  portico. Model it as a set of repeated bays (the colonnade, then window bays), since the facade repeats.
- **Roma Street station.** The heritage 1875 station building plus the modern platforms and canopies.
- **Queenslander kit.** DONE as block-out geometry: `export-meshes.mjs` runs `src/world/brisbane/houses.js` (the game's own
  house builder, on its plain `Batch`) for every `house` entry and writes the result into the cell's Bldg / Glass
  files (`buildings.json`: `roof: 'queenslander'`, `kit: 'queenslander'`). Walls use `Bldg_Timber_Wall` (weatherboard
  and trim, tint in COLOR_0), `Bldg_Concrete_Wall` (stumps), `Roof_Metal` (iron roof and hoods), windows are
  `Bldg_Curtain_Glass`. About 1,400 triangles a house. Houses within 3 m of the modelled edge keep the plain box and hip
  roof. What is left is art, not data: replace the primitives with a hand-made modular kit:
  - stumps (timber or concrete) and the batten screen under the house;
  - verandah with VJ boards, cast-iron or timber balustrade, and stairs;
  - corrugated-iron roof pieces: hip, gable, and bullnose verandah;
  - window hoods and lattice.

  Then assemble one per footprint with a **PCG graph** or a Blueprint that reads the footprint and the height.
  That one kit, done well, makes Spring Hill and Paddington read as Brisbane immediately.

## 4. Traffic and crowds from Epic's City Sample (M4)

Epic's free **City Sample** (the Matrix Awakens city, on Fab) contains production systems:
- **MassTraffic**: thousands of cars on ZoneGraph lanes, with intersections and parked cars;
- **MassCrowd**: thousands of pedestrians on ZoneGraph sidewalks;
- vehicles and crowd characters;
- a lot of street furniture.

Be aware of three things:
- it is **sample code**, not a supported plugin;
- the download is over 100 GB;
- reusing MassTraffic means turning our project into a **C++ project**: install Visual Studio 2022 with the "Game
  development with C++" workload, then use **Tools > New C++ Class**, which converts the project. Then copy the City
  Sample's project plugins (`Plugins/MassTraffic`, and what they depend on) into our `Plugins` folder.

**Our side is ready.** The placement export already contains the graphs these systems need, in UE centimetres:

- `out/placements/nav_lanes.json` contains:
  - every **lane** as a centre polyline in the direction of travel, with its width, speed and road class (`busOnly`,
    `rank`);
  - the **connections** at nodes, with turn type, junction, control (signals / stop / give_way / roundabout) and
    the signal phase;
  - an `scc` flag that marks the lanes in the largest connected network, so spawn only there.

  This is **left-hand traffic**.
- `out/placements/signals.json`: signalised junctions, with arms, stop lines, phase groups and timings (22 s green,
  4 s amber, 2 s all-red, taken from the web game's own `signals.js`). It also has the pedestrian walk phases.
- `out/placements/nav_peds.json`: the pedestrian graph. About 109k vertices and 119k edges: walk, path, steps,
  crossing, with crossing edges tied to signal phases.
- `out/placements/spawns.json`: 3,519 traffic spawns, 1,275 police spawns, 2,567 parked-car slots, the player and
  respawn points.

**Migration steps:**

1. Turn each lane into a ZoneGraph lane, using one of these:
   - **(a)** a Python script that spawns **ZoneShape** actors along each lane polyline, with the City Sample's car
     lane profile. This is the same pattern as `place_instances.py`: one actor per 256 m cell, shapes added as
     components.
   - **(b)** a small C++ editor utility that writes the ZoneGraph data directly. This is faster with about 157k
     lane vertices.
2. Tag the lanes the way MassTraffic expects (Car, plus the intersection lanes from the connection list), and build
   the ZoneGraph (**Build > Build ZoneGraph**).
3. Drive the City Sample's intersection logic with `signals.json`, one period per phase group.
4. **Check the drive side.** Our lane geometry already encodes left-hand traffic, but parts of MassTraffic (yield
   rules, lane changes, parked-car side) may assume right-hand driving. Expect to patch those.
5. Do the same for crowds: turn `nav_peds.json` edges into ZoneShapes with the City Sample's crowd lane profile.
   Then use the crossing edges' phases to stop people at red lights.
6. Police: the web game's police (`src/game/police.js`) respond on the same lanes. In UE, they become MassTraffic
   vehicles that switch to an **AIController** chasing the player once the wanted level is above zero.

If C++ is a step too far, there are simpler options:
- **Spline-follow AI:** a Blueprint car that follows the lane polylines from `nav_lanes.json`, read through the CSV
  twins as a DataTable. Use 30–60 cars near the player.
- Simple pedestrians on the `nav_peds` graph, using **State Tree** with the Third Person template's mannequin.

## 5. People: MetaHumans

- Close-up people (mission characters, the player) should be **MetaHumans**. MetaHuman Creator is free with UE; check
  where it lives in your engine version (web tool or in-engine plugin).
- For the crowd, use the City Sample crowd characters (built for thousands of instances, with animation baked to
  textures at a distance). Mix in a few MetaHumans near the camera.
- Dress them for Brisbane: school uniforms near BGS, office workers in the CBD, and summer clothes.

## 6. PCG: scattering detail from our data

Use the **Procedural Content Generation framework** (Edit > Plugins > *Procedural Content Generation Framework*)
for:

- **Ground cover:** grass clumps, weeds and leaf litter sampled from the landscape layers. `L_Grass` gives lawn
  grass, `L_ForestFloor` leaves and shrubs, `L_Dirt` patches. The weightmaps are already in the landscape.
- **Clutter along kerbs:** litter, drain grates every 30–60 m along kerb lines, and parking meters on CBD streets.
- **Placements:** our CSV twins (`trees.csv`, `furniture.csv`, `lamps.csv`, `signs.csv`, `bus_stops.csv`) import as
  DataTables. A PCG graph can spawn from them with per-species random variation, instead of the plain instancing in
  `place_instances.py`.
- **Building detail:** air-conditioners, balconies, awnings and rooftop plant, scattered on the building meshes by
  face direction and height.

## 7. Assets: Fab and Megascans

- **Free each month on Fab:** check it regularly and add good street, prop and vehicle packs to your library.
- **Megascans** surfaces, 3D assets and plants. Many are free for Unreal Engine projects on Fab. Grab sandstone,
  brick, asphalt, concrete, Australian-looking plants, and rubbish and debris.
- **Vehicles:** the City Sample cars, Fab vehicle packs, and Australian-plated variants (make a Queensland number
  plate texture).
- **Street signs:** Queensland has its own sign set. The placement files give every street-name blade's road name
  and yaw (`signs.json`), so a Blueprint can print real names on the blades.

## 8. Porting the gameplay (M5)

The web game's systems live in `src/game/*`, `src/audio/*`, `src/phone/*` and `src/data/missions/*`. Each one maps
to an Unreal tool:

| Web game | What it does | Unreal equivalent |
|---|---|---|
| `player.js` | on-foot movement, cameras, shooting, entering vehicles | **Character** Blueprint from the Third Person template; Enhanced Input; Chaos Vehicle pawn possession |
| `bindings.js` | one table of all controls (keyboard and pad) | **Input Mapping Context** plus Input Actions (one asset table, shown in the pause menu) |
| `doors.js` | walk to the door, open it, get in, slide across | Animation Montages plus a door Physics Constraint or Timeline; **Motion Warping** to line up with the handle |
| `chasecam.js`, `camcol.js`, `vertical_cam.js` | chase camera, camera collision, portrait mode | **SpringArm** with *Do Collision Test* and lag settings; a camera-mode component |
| `hud.js`, `pause.js`, `pause-map.js` | HUD, radar, pause menu, map | **UMG** widgets. Radar: a render of `out/terrain/preview.png` or a top-down SceneCapture2D; map: the same image |
| `wanted.js` | stars, line of sight, evasion timer | an **ActorComponent** on the GameState; line-of-sight traces from police |
| `police.js` | cruisers respond, pursue and search; officers arrest or shoot | **AIController** plus **State Tree** (or Behavior Tree); vehicles from MassTraffic or spline AI |
| `traffic.js`, `nav.js` | civilian cars on lanes, lane graph | **MassTraffic** on ZoneGraph built from `nav_lanes.json` (section 4) |
| `peds.js` | pedestrians, waiting at crossings, fleeing | **MassCrowd** plus **Smart Objects** (bus stops, benches) |
| `weapons.js`, `wheel.js`, `rockets.js` | 8 weapons, weapon wheel, projectiles | **Lyra Starter Game**'s weapon system (free), or the Gameplay Ability System; the wheel as a UMG radial menu with time dilation |
| `downed.js` | DOWN / BOOKED screens, slow motion, colour drain | post-process material plus Global Time Dilation; UMG overlay |
| `mission.js`, `data/missions/*` | missions as data: steps, conditions, actions | **Primary Data Assets** per mission plus a mission subsystem (or State Tree); keep missions as data, as the web game does |
| `reward_camera.js` | idle composition of the handoff | **Sequencer** with a Cine Camera |
| `src/audio/*` | engine sound, loops, music, one-shots | **MetaSounds**: engine RPM to synth or granular layers; music and radio as submixes with station playlists |
| `src/phone/link.js` | phone as a controller (QR, relay) | not needed: Enhanced Input reads Xbox and PlayStation pads directly. For a phone, UE's **Remote Control** API is the nearest |
| `placeholders.js` | stand-in cars and people | the Vehicle template car and the UE mannequin |

The world data needs no porting: it comes over through the exporters.

## 9. Performance targets

These targets are for an RTX-class card. Measure with `stat unit`, `stat gpu`, `stat fps` and **Unreal Insights**.

- **Frame rate:**
  - 60 fps at 1440p, TSR at about 67% screen percentage, scalability *High*, Lumen hardware RT, on an
    RTX 3070 / 4060 Ti class card;
  - 30 fps at *Epic*, for screenshots and trailers.
- **VRAM:** under 8 GB at *High*. Watch `stat streaming`, and use 2K textures for most surfaces and 4K only for
  hero assets.
- **World Partition:**
  - set the runtime grid cell size to 128–256 m, with a loading range of about 768 m;
  - build **HLODs** (Build > Build HLODs) for distant cells.

  Everything beyond the modelled area is the Cesium tileset. Raise its *Maximum Screen Space Error* from 16 to
  24–32 if it is too heavy.
- **Nanite** carries the buildings and street meshes (about 1,050 actors). Keep instanced props as HISM, as
  `place_instances.py` does, and avoid thousands of separate actors.
- **Traffic and crowds:** budget about 150 active cars and about 500 visible pedestrians near the player, with
  Mass LOD handling the rest.

## 10. What needs your hands

These steps need a person, and no script can do them:

- installs, accounts (Epic, Cesium ion) and the landscape import clicks;
- choosing and downloading textures, models, plants and vehicles, and accepting their licences;
- modelling or scanning the landmarks and the Queenslander kit;
- C++ setup (Visual Studio) if you take on MassTraffic or MassCrowd;
- art direction: lighting, colour, and what Brisbane *feels* like at 7 am and 6 pm in October. Go and take
  reference photos.

What stays scripted:
- re-exporting when the map data improves, for example LiDAR or council trees: run the three exporters and
  `build_all.py`. Changed mesh files are re-imported automatically: they are recognised by file size in
  `Saved/GrammarStreets/imported_files.json`. `REIMPORT_EXISTING = True` forces a full re-import;
- wiring textures and assets in through `ue_config.py`.

## 11. Known gaps in the export (after the review fixes, 2026-12)

These are the things the exporters do not do yet, roughly in the order they would show while driving:

- **Tunnels** (Clem7, Legacy Way, Inner City Bypass, Inner Northern Busway, Queen St bus station, about 9 km inside
  the area): no tube or portal meshes; portals end in the hillside and their lanes are `drivable: false`. Next:
  cut-and-cover portal sections (trench walls, roof slab, about 150 m) and landscape holes at the portals.
- **Credits on screen in our own HUD:** the attribution text is in `out/ATTRIBUTION.txt`; a UMG credits line in the
  game HUD is not built.
- **LiDAR ground:** the terrain exporter reads ELVIS 1 m GeoTIFFs, but the meshes, buildings and props are still
  draped on the 2 m game ground, so `npm run export` keeps LiDAR off. Next: make `load.mjs` drape on
  `out/terrain/field.bin` and re-run the carve against it.
- **Earth curvature at the seam:** our level is flat; at the corners of the modelled rectangle the Google tiles sit
  about 0.4 m lower and 0.2 m sideways. A curvature correction (−(x²+z²)/(2R) on every export) or seam foliage.
- **Bridge decks:** heights are invented (the data has none) and decks carry no lane paint.
- **Not exported:** `map.bridges` outline polygons, 11 canopies, sports-pitch line markings, kerb / cliff /
  embankment walls, 2.7 km of rail that is neither at grade, bridged nor in a tunnel; the Brisbane City Council
  footpath dataset is not read.
- **Pedestrian graph** is not clipped to the modelled rectangle (lanes, spawns and props are).
- **Lanes** stop where the junction curves start, not at the stop line; mid-block signals and zebras do not stop them.

## Export gaps closed, and open ones

Closed in the mesh exporter (`tools/unreal/export-meshes.mjs`):

- **Buildings at the rectangle's edge:** cut at it instead of dropped (`manifest.modelledRect.buildingsClipped`,
  `clippedPieces`; `buildingsDropped` is now only the wholly outside ones). The cut face is an ordinary wall; roof planes
  come from the whole footprint.
- **Wall feet in the air:** the foot is now the lowest ground under the whole footprint (ring and inside), and 1.5 m lower
  on river / pond cells. Three buildings used to hang above the carved landscape (FV by Peppers 1.16 m inside its
  footprint, a building on the river at Kangaroo Point 0.5 m, one 5 cm); none do now (checked against
  `out/terrain/heightmap.r16`). The voco hotel's feet were already 0.9-1.1 m under the landscape: it stands on a steep
  slope with two stepped parts, which can read as floating from below, but nothing is in the air.
- **Tunnel portals:** see above. APPROXIMATE: the terrain is not cut, so on level ground a portal reads as a short covered
  stub; Wall layer, slots `Wall_Concrete` and `Bldg_Soffit`. No interior, no lighting, no ramp down.

Still open:

- The sixteen `raised` building parts (Brisbane Square, Skyneedle, ...) are intentionally above ground; what carries them
  is only the building below, if the data has one.
- Tunnel interiors, and the ground over tunnels (it stays the DEM's), are not modelled.
- The Queenslander meshes are unwelded (about 1.8M vertices more); fine for Nanite, but a hand-made modular kit would be
  lighter and instanceable.
