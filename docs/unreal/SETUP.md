# Grammar Streets in Unreal Engine 5: setup guide

This guide takes you from a Windows gaming PC with nothing installed to driving a car down Gregory Terrace, past
Brisbane Grammar School, in Unreal Engine 5. You do not need any Unreal experience. Do the steps in order. Each one
says what you should see when it has worked.

## What you get, and what needs your hands

- **Our own Brisbane, modelled from data, near you.** About 1,050 meshes covering a 2.2 x 3.4 km rectangle (the
  *modelled rectangle*: Spring Hill, the CBD, Petrie Terrace, Victoria Park, South Bank's north edge):
  - roads, footpaths, paths and kerbs, plus road markings;
  - about 3,400 buildings with windows drawn by their material, and the landmarks (BGS, City Hall, Roma Street
    station, the Old Windmill) as separate meshes;
  - bridges, rail lines, walls and fences, and the river.
- **The ground** as an Unreal Landscape: 2.5 x 3.8 km at 1 m resolution, with 8 painted layers.
- **Street furniture** as instanced meshes: about 12,600 trees, benches, bins, lamps, traffic signals, street-name
  signs and bus stops. They start as grey stand-in shapes until you assign real models.
- **Everything beyond the modelled rectangle** comes from Google's photorealistic 3D city, streamed through Cesium.
  This includes the rest of Brisbane, the river and the mountains, and it is cut out where our own model is.
- **Press Play** and you drive the Vehicle template's car, starting on Gregory Terrace.

**The scripts do this for you:**
- import all the meshes, set them up, and put each one in the right place;
- create the materials;
- place the props, the start point and the Cesium actors;
- check the coordinates.

**You do these steps by hand:**
- the installs;
- creating the project;
- a free Cesium ion account;
- the landscape import (about 15 clicks, because Unreal has no script command for it);
- choosing textures and real 3D models;
- pressing Play.

The whole first build takes an afternoon. Most of that is waiting while Unreal compiles shaders and builds Nanite
meshes.

**PC you need:**
- Windows 10 or 11, 64-bit;
- an RTX-class GPU with at least 8 GB VRAM (12+ GB is better);
- 32 GB RAM (16 GB works, but slowly);
- about 150 GB free on an SSD. Unreal itself takes about 60 GB, and the project grows to 30–60 GB once the meshes
  are built.

---

## 1. Install the Epic Games Launcher and Unreal Engine

1. Go to **epicgames.com**, then **Download**. Install the Epic Games Launcher and sign in. A free Epic account is
   fine.
2. In the Launcher, open **Unreal Engine** (left side), then the **Library** tab. Click **+** next to *Engine
   Versions* and choose the newest **5.x**. The scripts are written for **5.4 or newer**.
3. Before you install, click **Options** and untick what you do not need:
   - the Android, iOS and Linux target platforms;
   - "Editor symbols for debugging".

   That saves about 30 GB. Click **Install** and wait. The download is large.
4. You do **not** need Visual Studio. This project uses Blueprints and Python only.

## 2. Install Cesium for Unreal (free plugin)

1. In the Launcher, open **Fab** (or the Marketplace tab on older launchers). Search **"Cesium for Unreal"**. It is
   free and made by Cesium.
2. Click **Add to My Library**, then **Install to Engine** and choose the engine version you installed.

## 3. Create the project

1. Start Unreal Engine 5 from the Launcher (the yellow **Launch** button).
2. In the *Unreal Project Browser*, choose **Games**, then **Vehicle**. On the right, set:
   - **Blueprint**, not C++;
   - **Target platform:** Desktop;
   - **Quality preset:** Maximum;
   - **Starter Content:** ticked;
   - **Raytracing:** ticked, if you see this option.
3. **Project location:** use a short path, for example `C:\UE\GrammarStreetsUE`. Long Windows paths break some imports.
4. **Project name:** `GrammarStreetsUE`. Click **Create**. The first start compiles shaders for a few minutes.

   You should see the Vehicle template's test track. Press **Play** once now and drive around with W A S D to check
   that it works, then press **Esc**.

## 4. Turn on the plugins

1. Go to **Edit > Plugins**. Search for each of these and tick **Enabled**:
   - **Python Editor Script Plugin**, which runs our scripts;
   - **Editor Scripting Utilities**, if it is listed (in newer versions it is built in);
   - **Interchange Editor** and **Interchange Framework**, which are usually already on;
   - **Cesium for Unreal**.

   Leave the separate, older **"glTF Importer"** plugin **off**. If it is on it can take over `.glb` files from
   Interchange, and then the import settings the script chooses are ignored.
2. Click **Restart Now**.

## 5. Project settings for the realistic look

Go to **Edit > Project Settings**, then **Engine > Rendering**, and set:

- **Dynamic Global Illumination Method:** Lumen.
- **Reflection Method:** Lumen.
- **Shadow Map Method:** Virtual Shadow Maps.
- **Support Hardware Ray Tracing:** on. Unreal will ask to restart, so say yes after the last setting.
- **Lumen > Use Hardware Ray Tracing when available:** on.
- **Generate Mesh Distance Fields:** on.
- **Nanite:** on (the default).

Restart, and wait for the shaders to compile. The progress is shown at the bottom right.

## 6. Free Cesium ion account (for the 3D city around our area)

1. Go to **ion.cesium.com** and sign up. The free "Community" plan is for personal, non-commercial use, which fits a
   school or hobby project.
2. In ion, open **Asset Depot** and search **"Google Photorealistic 3D Tiles"**. Click **Add to my assets**. Its id
   is **2275207**. **Cesium World Terrain** (id **1**) is already in *My Assets*.
3. In Unreal, open **Window > Cesium**. In the Cesium panel, click **Connect to Cesium ion**. A browser opens: log in
   and click **Allow**.
4. Still in the Cesium panel, click **Token** and choose **Create a new token**, or use your Default Token. It must
   be allowed to read the two assets above. The default token can read all your assets.

   **Do not give this token any Allowed URLs.** Allowed URLs restrict a token to web pages on those sites (ion checks
   the browser's Referer). Cesium for Unreal sends no such Referer, so a URL-restricted token is refused there. The web
   game's token (docs/brisbane/real-world-tiles.md) is the opposite: it *must* have its Allowed URL, because it is
   public in the site's JavaScript. Keep two separate tokens.

   **Background or full.** `TILES_MODE` in `tools/unreal/ue/ue_config.py` picks what the tiles replace.
   `'background'` (the default) shows them only beyond our modelled rectangle. `'full'` shows them everywhere, with no
   cut-out, and hides our own meshes, props and landscape *visually* while keeping their collision. Run
   `cesium_setup.py` again after changing it. A `'background'` run shows our meshes again.

   You do not need a Google account or Google billing for this. Cesium ion serves the Google tiles to you. Keep the
   on-screen attribution (the logos and credits) visible: the terms require it.

## 7. Get the Grammar Streets repository onto the PC

Do one of these:

- **GitHub Desktop (easiest):** install it from desktop.github.com and sign in. Go to **File > Clone repository**,
  pick the Grammar Streets repository, and set *Local path* to `C:\GrammarStreets`. Then use **Current branch** to
  switch to **`grammar-streets-brisbane`**.
- **ZIP:** on the repository's GitHub page, switch to the branch, then **Code > Download ZIP**. Unzip it into
  `C:\GrammarStreets`. The folder inside is called something like `gta-grammar-streets-grammar-streets-brisbane`:
  **rename it to `gta-grammar-streets`**, so the paths in this guide work.

In this guide, `<repo>` means that folder (for example `C:\GrammarStreets\gta-grammar-streets`).

The map data the exporters read, in `public/data/brisbane/`, is part of the repository. If the branch is still being
worked on, take a fresh copy just before you export, so the Unreal level matches the web game.

## 8. Export the Unreal files (Node.js)

You need the exported files: meshes, landscape, placements and reports. Together they are about 390 MB.

1. Install **Node.js 22 LTS** from nodejs.org (choose the defaults). Anything from Node 20.6 works.
2. Open **Command Prompt** (Start menu, type *cmd*). Use Command Prompt, not PowerShell: PowerShell blocks the
   `npm` and `pnpm` commands until you change its script policy. (If you prefer PowerShell, run
   `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once and answer *Y*.)
3. Run:

   ```bat
   npm install -g pnpm
   cd C:\GrammarStreets\gta-grammar-streets\tools\unreal
   pnpm install --ignore-workspace
   npm run export
   ```

   `npm run export` (the same as `node export-all.mjs`) runs the three exporters in the order they need: meshes,
   then terrain (it lowers the ground under the meshes and bridge decks the first one made), then placements (they
   stand on that ground). It takes about a minute and writes into `<repo>\tools\unreal\out\`:
   - `meshes\` holds about 1,050 `.glb` files, `manifest.json` and `decks.bin`;
   - `terrain\` holds `heightmap.png`, `weights\*.png` and `landscape.json`;
   - `placements\` holds `instances\*.json`, `spawns.json` and the other placement files;
   - `BUILD.json` (which data and git commit it came from) and `ATTRIBUTION.txt` (credits you must show).

   It checks that all three parts come from the same copy of the map data, and runs everything again if the data
   changed while it ran. You do not need a `pnpm install` at the repository root: the exporters find the two
   packages the game's code needs (`three`, `earcut`) in `tools\unreal\node_modules`.

   After any re-export, run `build_all.py` again. Mesh files that changed are re-imported; unchanged ones are reused.
   Never mix parts of two exports: the `check` step of the build refuses a heightmap from another export, because it
   would poke through the roads.

4. To give the export to someone else (or move it to another PC): `npm run pack` writes
   `<repo>\GrammarStreets_UE_export.zip` (about 200 MB).

5. Optional, later:
   - **Brisbane City Council street trees:** download the street-tree dataset from data.brisbane.qld.gov.au as
     GeoJSON or CSV. Put it in `tools\brisbane\cache\` with "tree" in its file name, for example
     `bcc-street-trees.geojson`, and run `npm run export` again. Trees then get their real species, height and
     crown size. (The column names are guessed: read what the placements exporter prints about the file.)
   - **1 m LiDAR ground (ELVIS), EXPERIMENTAL, not supported yet:** from elevation.fsdf.org.au you can order 1 m
     DEM GeoTIFFs for Spring Hill / CBD / South Brisbane into `tools\brisbane\cache\lidar\`. `npm run export`
     ignores them on purpose: the landscape would change while the roads, buildings and props stay on the old 2 m
     ground, so they would float or sink. `node export-all.mjs --lidar` uses them anyway, and then the build's
     `check` step stops you. Re-draping everything on the LiDAR ground is on the roadmap.

**Did someone give you a ready-made `out` folder or zip instead?** Unzip it anywhere, for example
`C:\GrammarStreets\out`. In step 10, set `OUT_DIR` to that folder.

## 9. Make a World Partition level

The Vehicle template's own map is a small test track and does not stream. Brisbane needs a **World Partition**
level, which loads the parts of the world near you.

1. Go to **File > New Level** and choose **Empty Open World**. This level has World Partition and nothing in it.
   (Do not pick "Open World": that one has its own landscape.)
2. Go to **File > Save Current Level As**, make a new folder `GrammarStreets/Maps`, and name the level `Brisbane`.
3. So the project opens on this level: go to **Edit > Project Settings > Maps & Modes** and set **Editor Startup
   Map** and **Game Default Map** to `Brisbane`.
4. **Streaming.** World Partition only loads what is near the player, by default within a few hundred metres. Our
   whole area is about 330 MB of Nanite meshes, which a 12 GB GPU holds easily, and the Google tiles are clipped out
   over it, so anything unloaded would show as a hole. Go to **Window > World Settings**, find **World Partition
   Setup**, and **untick Enable Streaming**. (On a weaker PC: keep streaming on, open the runtime grid settings
   there and set **Loading Range** to at least **400000** (4 km), and use **Build > Build HLODs**.)

## 10. Run the build script

1. **Only if your exports are somewhere other than `<repo>\tools\unreal\out`:** open
   `<repo>\tools\unreal\ue\ue_config.py` in Notepad and set
   `OUT_DIR = r"C:\GrammarStreets\out"` (keep the `r` and the quotes).
2. In Unreal, go to **Tools > Execute Python Script...** and pick `<repo>\tools\unreal\ue\build_all.py`.
3. A progress bar appears. The mesh step is slow: about 1,050 imports, and each builds Nanite. Expect 30–90 minutes.
   You can press **Cancel**: running the script again carries on where it stopped.
4. Watch **Window > Output Log**. Every line from our scripts starts with `[GrammarStreets]`. Look for:
   - `axis check: OK: importer axes = coords.mjs toUE`. This means the meshes came in the right way round. If it
     says `CORRECTED`, that is fine too: the script fixed it. If it says `MIRRORED` or `NO MATCH`, see
     Troubleshooting.
   - The summary at the end lists each step as `ok` or `FAILED`.

   The detailed reports are in `<project>\Saved\GrammarStreets\*.json`.

You can also run single steps from the Output Log. Set the box left of the command line to **Cmd** and type, for
example:

```
py "C:/GrammarStreets/gta-grammar-streets/tools/unreal/ue/build_all.py" materials meshes
```

The steps are `check`, `materials`, `landscape`, `meshes`, `props`, `game` and `cesium`.

**You should see:** the Outliner has a `GrammarStreets` folder with `Cells/c04_06` (and others), `Props`, `Cesium`
and `Game`. Press **F** with an actor selected to fly to it.

In a World Partition level the editor only shows what is loaded. Open **Window > World Partition > World Partition
Editor**, drag a box over the area, then right-click it and choose **Load Region from Selection**.

**Before you run any step a second time, load everything** (the same way, with a box over the whole map). The
scripts replace what they made before, but they can only find actors that are loaded. The script tries to load them
itself and warns if it cannot; actors it misses would end up in the level twice.

## 11. Terrain: import the landscape (by hand, about 15 clicks)

<!-- BEGIN u-terrain -->
Unreal has no script command for "new landscape from a heightmap", so you do this part yourself. The `landscape`
step of the build has already made the layer infos and the landscape material, and printed the numbers. To see the
numbers again, use the Output Log (Cmd):

```
py "C:/GrammarStreets/gta-grammar-streets/tools/unreal/ue/landscape.py"
```

The numbers for the current export are below. If they differ, trust the printout, which reads
`out\terrain\landscape.json` (section `ueImport`).

1. Switch to Landscape mode with the mode dropdown at the top left (it says *Selection Mode*), or press
   **Shift+2**.
2. Click **Manage**, then **New**, then **Import from File**.
3. Fill in these fields:
   - **Heightmap File:** click `...` and pick `<repo>\tools\unreal\out\terrain\heightmap.png`.
   - **Material:** `/Game/GrammarStreets/Landscape/M_GS_Landscape`. Pick it before the layers, so the layer list
     fills in.
   - **Layers:** you see 8 rows (`L_Grass`, `L_Paving`, `L_Dirt`, `L_Gravel`, `L_Sand`, `L_Mud`, `L_ForestFloor`,
     `L_Rock`). In each row:
     - set the **Layer Info** to the matching `LI_<name>` in `/Game/GrammarStreets/Landscape`. If that box is empty
       and there is no `LI_` asset (the script warns `layer infos NOT created`), click the **+** next to the box,
       choose **Weight-Blended Layer (normal)** and save it in `/Game/GrammarStreets/Landscape`;
     - pick the weightmap file `out\terrain\weights\<name>.png`.

     If a row has no file picker, finish the import first, then use **Manage > Import** for each layer.
   - **Location:** X **17400**, Y **-2300**, Z **0**. This is the **centre** of the landscape: the panel places the
     landscape around the point you type. (Its corner ends up at X -109600, Y -192800; that is the number the
     Landscape actor shows afterwards.) Unreal often pre-fills Z = 100, which would lift the whole ground by 1 m, so
     type 0.
   - **Rotation:** 0, 0, 0.
   - **Scale:** X **100**, Y **100**, Z **50**.
   - **Section Size:** **127x127 Quads**.
   - **Sections Per Component:** **2x2 Sections**.
   - **Number of Components:** **10** x **15**.
   - **Overall Resolution:** should then read **2541 x 3811**. If it does not, check the three fields above.
4. Click **Import**. This takes a minute.
5. **Check the position.** Go back to Selection mode (**Shift+1**) and run `py ".../build_all.py" landscape` again.
   It does four things:
   - measures where the landscape really is (over its World Partition streaming proxies) and moves it, and any
     proxy that did not follow, to the exact corner, whatever the panel did with *Location*. The log says which
     way the panel took it (`the panel took Location as the CENTRE`);
   - checks the scale and the bounds: X −109600..144400, Y −192800..188200 cm, Z about −1217..6692 cm. The log
     should say `landscape bounds ... XY error cm 0.0`;
   - assigns `M_GS_Landscape` (only if the landscape has no material yet, so your own is kept);
   - switches on Nanite.
6. Go to **Build > Build Nanite** (or **Build > Build All Levels**). Nanite matters here: without it the distant,
   coarser landscape LODs poke through the roads (measured on the export: 0.15% of road points at the 2 m LOD,
   1% at 4 m, 4.8% at 8 m). Whether Nanite removes that completely has not been tested.

**Outside the modelled rectangle (nothing to do).** The landscape is 2.54 x 3.81 km, bigger than the area we model
(2.19 x 3.44 km), so it has a 150–220 m band around it. Google's 3D tiles show there. The exporter already sank that
band 3 m (fading in over 6 m at the rectangle's edge), so it hides under Google's ground. If you see it poking through
somewhere, you can also cut holes in it:

- set `LANDSCAPE_HOLES = True` in `ue_config.py` and run the `landscape` step again (the landscape material then
  supports holes; it costs a little performance on the whole landscape);
- in Landscape mode, **Manage > Import**, choose the **Visibility** layer and import
  `out\terrain\weights\mask_outside_field.png` (255 = hole, outside the modelled rectangle). If your version does
  not offer *Visibility* there, paint the holes with **Paint > Visibility** along the edge instead.

### What is in the terrain export (for the curious)

Made by `tools/unreal/export-terrain.mjs` (run by `npm run export`; on its own:
`node export-terrain.mjs [--no-lidar] [--meshes DIR] [--road-depth 0.15] [--out DIR] [--lidar-epsg 7856|28356]`).

- **Heightmap:** 16-bit greyscale PNG, 2541 x 3811, 1 pixel = 1 m. Row 0 is the north edge, column 0 the west edge;
  game (0, 0) is pixel (1096, 1928). `heightmap.r16` is the same data as raw little-endian 16-bit.
- **Height datum:** code 32768 = UE Z 0 = game height 0 m ≈ sea level (AHD 0 m). With Z scale 50,
  Z (cm) = (code − 32768) × 0.390625: steps of 1/256 m, range ±128 m. The real ground spans about −12 m (the river
  bed) to +67 m (Spring Hill).
- **Carve:** the road, footpath, path and ballast meshes are separate meshes a few centimetres above the ground. A
  landscape drawn from 1 m points disagrees with them wherever Unreal splits a 1 m square on the other diagonal, so
  the ground under the meshes is lowered:
  - squares fully under a mesh: at least **15 cm** under it (whichever diagonal Unreal uses), so distant LODs do not
    flicker through;
  - squares a mesh only partly covers: exactly as much as needed to stay 1 cm under the mesh where it covers, so the
    ground beside an open road edge is untouched (half of it not lowered at all, 99% by 5 cm or less);
  - under bridge decks that come near the ground (from `out\meshes\decks.bin`): only the points that would poke
    through, only as far as needed.
  Verified from the files on disk: 0 places where the ground pokes through any road, footpath, path, ballast or
  bridge-deck mesh, for either diagonal.
- **Paint layers:** 8 weight-blended 8-bit PNGs that add up to exactly 255 at every pixel. Rules: grass, paving,
  ballast (`L_Gravel`), sand and wood (`L_ForestFloor`) from the game's ground cover map; under road and footpath
  meshes `L_Paving`, under paths `L_Dirt`, under ballast `L_Gravel`; worn edges beside paths `L_Dirt`; river and pond
  beds plus a 4 m band `L_Mud`; tree shade on grass `L_ForestFloor`; slopes of 22–35° `L_Dirt` and 35–50° `L_Rock`.
  Shares: paving 43%, grass 39%, mud 12%, dirt 2.5%, gravel 2.1%, forest floor 0.8%, rock 0.2%.
- **`field.bin`:** the uncarved heights (Float32, same grid), for re-draping meshes on LiDAR ground later.
- **`preview.png`:** a shaded picture of the heightmap with the layer colours, to check it before importing.
- **LiDAR:** not used by `npm run export` (see step 8). `export-terrain.mjs` alone uses GeoTIFFs in
  `tools\brisbane\cache\lidar\` (GDA2020 or GDA94 / MGA zone 56) and blends them in over 16 m; that was only tested
  with synthetic tiles.
- **Known limits:** the landscape is checked in Node, not inside Unreal; where paths were mapped down cliffs the
  carve under the path itself can reach several metres (99% of carved points are under 26 cm); and dug pond edges
  on steep quads can differ from the game's ground by up to a few metres on one diagonal.
<!-- END u-terrain -->

## 12. Materials and textures

Every mesh slot already has a material instance (`/Game/GrammarStreets/Materials/MI_<slot>`) with a sensible flat
colour, so the level is readable straight away.

For realism, download free textures. `docs/unreal/MATERIALS.md` lists, for every slot, what to search for on
ambientCG / Poly Haven / Fab, and how to hook them up:

1. Put the files in a folder.
2. Add one line to `TEXTURE_SETS` in `ue_config.py`.
3. Run the `materials` step again.

Start with these seven, which cover 90% of what you see from the road:
`Road_Asphalt`, `Walk_Concrete`, `Kerb_Concrete`, `Bldg_Brick_Wall`, `Bldg_Render_Wall`, `Bldg_Concrete_Wall` and
`Roof_Metal`.

**Windows.** Building walls use `M_GS_Facade`, which draws a window grid on every floor from the floor heights the
exporter stored in each building (UV channel 1), and a shopfront band on the ground floor. Tune it per wall type in
`MI_Bldg_<type>_Wall`, group *Windows*: `WindowModuleM` (bay width), `WindowWidthShare`, `WindowHeightShare`,
`GroundGlazing` (0 = no shopfronts), and for night `WindowEmissive` (try 5-20) with `LitFraction` (share of buildings
lit). This material has never been compiled in a real editor. If the `materials` step reports failed steps for
`M_GS_Facade`, the walls fall back to plain `M_GS_Master` (no windows) by themselves. If instead the walls come out
grey or checkered, or `M_GS_Facade` shows a compile error when you open it (its window maths is a small HLSL node),
set `USE_FACADE_MATERIAL = False` in `ue_config.py` and run the `materials` step again: the walls then use
`M_GS_Master`. Roads, kerbs and everything else never use `M_GS_Facade`.

## 13. The 3D city around us (Cesium)

The `cesium` step did the following:

- placed **GS_Georeference** at lat −27.4635, lon 153.0210 (game 0,0,0);
- tagged it `DEFAULT_GEOREFERENCE` (if the level already had a georeference, it reused that one): every Cesium
  actor ties itself to that one;
- added **GS_Google3DTiles**, with its on-screen credits switched on (Cesium World Terrain only if you set
  `SHOW_WORLD_TERRAIN = True`);
- added **GS_ClipPolygon**, which cuts the tiles out over the modelled rectangle (read from
  `out\terrain\landscape.json`);
- added **GS_SunSky**, the Brisbane sun (UTC+10, no daylight saving, 15 October, 3:30 pm);
- switched off the template level's own sun and sky, if it had them (saved with the level);
- marked all of these as *not spatially loaded*, so they never unload while you drive.

**Credits:** press Play once and check that the Google logo and the data credits show on screen. Google's terms
require them; do not hide them in screenshots or videos.

Zoom out in the viewport: Brisbane, the river and Mount Coot-tha should stream in around our modelled streets.

**Line up the heights (once).** Our heights are "metres above sea level", and Google's are "metres above the WGS84
ellipsoid". Near Brisbane those differ by about +41 m, and that is already set: `ORIGIN_HEIGHT_M = 41.14`, from the
EGM96 geoid model. Google's tiles can still be off by up to a metre or so. If our roads float above or sink into the
3D tiles at the edge of our area, measure the difference in the Output Log (Cmd):

```
py import sys; sys.path.insert(0, r"C:/GrammarStreets/gta-grammar-streets/tools/unreal/ue"); import cesium_setup as C; C.set_clipping(False)
```

1. Fly the viewport around the CBD for a minute until the tiles look sharp (they load for the camera).
2. Run `py import cesium_setup as C; C.measure_datum_offset()`. It prints the new value, for example
   `Set ORIGIN_HEIGHT_M = 41.62`.
3. Put that value in `ue_config.py` and run the `cesium` step again. This also switches the clipping back on.

Our level is flat, the Earth is not: at the corners of the modelled rectangle (1.5–2 km from the origin) the Google
tiles sit about 0.4 m lower than our ground and 0.2 m to one side. The calibration fixes the average, not that seam
step. It is hidden where trees, buildings or the sunk landscape edge meet the tiles; if a spot bothers you, cover it
with foliage.

## 14. Press Play

The `game` step placed **GS_PlayerStart** on Gregory Terrace, outside the Brisbane Grammar School gates, and set the
level's GameMode to the Vehicle template's.

Press **Play** (the green triangle at the top) and drive with **W A S D**. Press **Esc** to stop.

Queensland drives on the **left**. The placement files already contain the lane and pedestrian graphs for left-hand
traffic, for when AI traffic is added (see ROADMAP.md).

**Tunnels are not modelled yet** (Clem7, Legacy Way, the Inner City Bypass and busway tunnels, about 9 km). Their
portals end in the hillside. Their lanes are marked `drivable: false` in `nav_lanes.json`, so future AI traffic will
not route into them.

## 15. Swap the grey stand-ins for real models

Trees and street furniture start as grey shapes made from Unreal's basic shapes, sized like the real thing. To use
real models:

1. Get free models. Good sources:
   - Fab (search "bench", "street lamp", "jacaranda", "palm tree");
   - Epic's free **City Sample** project;
   - Megascans plants.
2. Import them into the project.
3. Add lines to `ASSET_MAP` in `ue_config.py`, for example
   `"Prop_Bench": "/Game/Fab/Bench/SM_Bench_01",` or `"Tree_Palm*": "/Game/Fab/Palms/SM_Palm_A",`.
4. Run the `props` step again.

Models must have their pivot at the base centre and face **+X** (the side that faces the road). If one faces another
way, add a yaw in `ASSET_YAW_OFFSET`. The asset names and their real sizes are listed in
`out/placements/manifest.json` under "assets".

## 16. Credits and licences (required)

Anything you show or share from this level (screenshots, videos, a packaged build) must credit:

- **Map data © OpenStreetMap contributors**, under the Open Database Licence (ODbL 1.0). The buildings, roads, trees
  and furniture come from OpenStreetMap (via BBBike extracts).
- **Elevation: AWS Terrain Tiles** (Mapzen / Tilezen: SRTM, GMTED and national elevation models).
- **Google Photorealistic 3D Tiles** and **Cesium**: keep their on-screen credits visible (step 13).

The exact text is in `out\ATTRIBUTION.txt` and in every manifest. A credits line in the game's HUD is on the roadmap;
until then put the text in your video description or a title card.

---

## Troubleshooting

**Buildings come in white or with the wrong tint**
- The exporter stores vertex colours as normalised 16-bit values (smaller files). If your Unreal version's glTF
  importer reads them wrongly, export with float colours instead: in PowerShell `$env:GS_COLOR_F32=1; npm run export`
  (then copy the `out` folder again).

**The `check` step says the exports "do not come from the same data"**
- The heightmap, meshes and placements were made from different copies of the map data (for example you re-ran
  only one exporter after pulling new data). Run `npm run export` and copy the whole `out` folder again.

**"No module named unreal", or nothing happens**
- Run the scripts inside Unreal (Tools > Execute Python Script), not with Windows Python.
- Check that the *Python Editor Script Plugin* is on (step 4).

**`missing file: ...manifest.json`**
- The exports are not where `OUT_DIR` points. Fix `OUT_DIR` in `ue_config.py`. The `check` step prints where it
  looked.

**`axis check: MIRRORED` or `NO MATCH`**
- The glTF importer converted axes differently from what we expect: X = east, Y = south, Z = up, centimetres.
- Look in `Saved/GrammarStreets/axis_check.json`: it shows expected against imported bounds.
- Open **Edit > Project Settings > Interchange** (or the glTF import options), look for options such as
  *Force Front X Axis* or *Convert Scene*, turn them off, delete `Content/GrammarStreets/Meshes`, and run the
  `meshes` step again.
- Do not fix a mirror by setting a negative scale on actors: it turns every face inside out.

**Meshes appear but are all grey or checkered**
- `materials` did not run before `meshes`, or a slot was renamed.
- Run `materials`, then `meshes` again. It re-assigns slots on existing meshes and re-imports nothing.
  `Saved/GrammarStreets/import_meshes.json` lists `unknownSlots`.

**Everything is about 1 m too high or too low compared with the landscape**
- The landscape Z was not 0. Run the `landscape` step: it moves the landscape back.

**`landscape bounds ... XY error` is large, or the ground is 1–2 km away from the buildings**
- The `landscape` step moves the landscape (and its streaming proxies) to the right place whichever way the New
  Landscape panel used *Location*, and says which one it found. If it still reports an error: delete the Landscape
  and its proxies, import again with Location = **17400, -2300, 0** (step 11), and run the `landscape` step again.

**Everything appears twice after restarting the editor**
- The re-run could not see actors that were unloaded. Load the whole map in the World Partition Editor (step 10) and
  run the step again: it removes all its own actors and places them once.

**The car falls through the road**
- The road meshes use complex-as-simple collision built from the Nanite fallback mesh. Check
  `Saved/GrammarStreets/import_meshes.json`.
- Open one road mesh (double-click `SM_Road_...`) and check **Collision Complexity** = *Use Complex Collision As
  Simple*.
- The landscape under the roads is about 15 cm lower on purpose, so it never pokes through.

**Grass or dirt pokes through a road far away, but not close up**
- Distant landscape LODs are coarser than the carve under the roads. Turn on Nanite for the landscape (step 11) and
  run **Build > Build Nanite**.

**Black or flickering road markings at a distance**
- The paint sits a few millimetres above the road. If it flickers with Nanite, open the `SM_Markings_*` meshes and
  turn **Nanite** off for that layer only.

**No 3D tiles**
- Check that the Cesium panel shows you as connected.
- Check that *Google Photorealistic 3D Tiles* is in your ion **My Assets**.
- Check that your token can read assets 1 and 2275207.
- Select **GS_Google3DTiles** and check, in Details, that *Source* is "From Cesium Ion" and *Ion Asset ID* is 2275207.

**The 3D tiles show through our streets**
- The polygon overlay is not attached. Select **GS_Google3DTiles**, then **Details > + Add > Cesium Polygon Raster
  Overlay**. Under *Polygons*, add **GS_ClipPolygon**, and tick **Exclude Selected Tiles**.
- The Output Log names any step the script could not do (`do by hand:`).

**Two suns, or the sky is far too bright**
- The level has its own Directional Light or Sky Light as well as GS_SunSky. The `cesium` step switches them off;
  if one is still on, delete it (or untick *Visible* and *Affects World* on its light component).

**The sun is in the wrong place**
- Select GS_SunSky and check *Use Daylight Saving Time* is **off** (Queensland has none) and *Time Zone* is 10.

**The editor is very slow**
- In the viewport's **Settings > Engine Scalability Settings**, choose *High* while you edit.
- In the World Partition Editor, unload regions you are not working on.
- Close other programs; Chrome uses a lot of memory.

**The props step stops with "instanced components cannot be added from Python"**
- Your engine build does not let Python add components to placed actors.
- Set `ALLOW_PER_INSTANCE_FALLBACK = True` in `ue_config.py` and run `props` again. This places one actor per prop
  part, about 25,000 actors: it works, but the editor is slower.
- Or add the components in a Blueprint. That is beyond this guide.

**It crashed during the mesh import**
- Start the editor again and run `build_all.py` again. Meshes that were already imported are reused.

**Windows Defender makes imports crawl**
- Add the project folder and `<repo>\tools\unreal\out` to Defender's exclusions. Only do this if you are
  comfortable with that; it is optional.

## How the pieces fit (for the curious)

**Coordinates.** The web game uses metres, with x east, y up and z south. Unreal uses centimetres, with X east,
Y south, Z up. So X = 100·x, Y = 100·z, Z = 100·y. This is exactly Cesium's frame at our origin, so the streamed city
and our model line up with no rotation. The rule is written once in `tools/unreal/coords.mjs` (Node) and repeated in
`gs_common.to_ue` (Python).

**Meshes.** They are glTF in glTF's own convention (right-handed, Y up, metres). Unreal's importer converts them, and
the axis check proves it did so correctly.

**The modelled rectangle** (game x −948..1244 m, z −1776..1664 m; UE X −94800..124400, Y −177600..166400 cm) is
where the road surfaces exist. Meshes, props, lanes and spawns are clipped to it, buildings are kept only when they
are wholly inside it, and the Cesium clip polygon is exactly this rectangle. It is defined once, in
`tools/unreal/lib/modelled.mjs`.

**Files** (all in `tools/unreal/ue/`):

| File | What it does |
|---|---|
| `ue_config.py` | settings you edit |
| `build_all.py` | runs everything |
| `materials.py` | masters, instances, textures |
| `import_meshes.py` | imports the GLBs and places the actors |
| `place_instances.py` | instanced props |
| `landscape.py` | layer infos, material, numbers, post-import check |
| `cesium_setup.py` | georeference, tiles, clip, sun, datum measurement |
| `game_setup.py` | PlayerStart and GameMode |
| `tests/run_stub.py` | dry-runs all of this without Unreal; for developers |
