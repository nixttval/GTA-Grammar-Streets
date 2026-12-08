# Real-world 3D tiles (Google Photorealistic 3D Tiles via Cesium ion)

The Brisbane level can stream Google's photorealistic 3D city, through Cesium ion asset **2275207**, around our own
modelled map or in place of it. It is optional. With no token, or with the mode set to **Off**, nothing is downloaded
and the game is exactly as it is without this feature. Times Square never loads it.

Code:

- `src/world/brisbane/tiles3d.js`: settings, token, modes, the settings panel, the credit line, and the alignment fits.
- `src/world/brisbane/tiles3d_engine.js`: the `3d-tiles-renderer` setup. It is loaded with a dynamic `import()` only
  when tiles are switched on.
- `src/world/brisbane/tiles3d_frame.js`: the ECEF/ENU maths.
- The Draco mesh decoder is three's own. three r187's `DRACOLoader` references its wasm decoder with
  `new URL(..., import.meta.url)`, so Vite emits it next to the tiles chunk and no CDN is used.

## 1. Get a token

The web game needs a token that is safe to publish. Anyone can read it in the site's JavaScript, so it must be locked to
the game's address and to this one asset.

1. Sign in at **ion.cesium.com**. The free Community plan is enough to try this. See the terms below.
2. Open **Asset Depot**, search **Google Photorealistic 3D Tiles** and click **Add to my assets**. Its id is 2275207.
3. Open **Access Tokens** and click **Create token**.
   - **Name**: for example `Grammar Streets web`.
   - **Scopes**: **assets:read** only. Untick everything else.
   - **Resources**: **Selected assets**, then **Google Photorealistic 3D Tiles**.
   - **Allowed URLs**: exactly `https://gta-grammar-streets.cabox.workers.dev`. That is the protocol and the domain,
     with no path and **no trailing slash**. Add another line for each extra address you serve the game from. A local
     dev server needs its own token without restrictions, entered in-game (step 3 below). Do not put that token in
     the build.
4. Copy the token. It is a long JWT string (three dot-separated parts).

ion checks Allowed URLs against the page's `Referer`. The game sends it with the browser's default policy,
`strict-origin-when-cross-origin`, so the site's origin is what ion sees. A token restricted to a URL fails anywhere
else: on localhost, in Unreal, or in a script.

The Unreal project uses a **different** token, one with **no** Allowed URLs. See docs/unreal/SETUP.md, section 6.

## 2. Put it in the Cloudflare build (the public site)

On the Cloudflare dashboard, go to **Workers & Pages**, then **gta-grammar-streets**, **Settings**, **Builds**,
**Variables and secrets**. Click **Add** and enter:

- **Variable name**: `VITE_CESIUM_ION_TOKEN`
- **Value**: the URL-restricted token from step 1

Save, then re-deploy (push a commit or use **Retry build**). Vite bakes `VITE_*` variables into the JavaScript at
build time, so the token is public by design. The Allowed URL and the single-asset scope are what protect it. A Cloudflare
"secret" would not help, because the value ends up in the bundle either way.

Locally, `VITE_CESIUM_ION_TOKEN=... pnpm run build` does the same. Never commit a token. `.env*` files with a token
must stay untracked.

## 3. In the game

Use the pause menu (**Esc**) and choose **Real-world 3D tiles**. **Left** and **Right** change the mode, and **Enter**
opens the panel. **F8** also opens the panel at any time. The panel has:

- **Mode**: Off, Background or Full. It is saved in `localStorage['gs.tilesMode']`.
- **Cesium ion token**: a password field. **Save** stores the token in `localStorage['gs.cesiumIonToken']`, in this
  browser only. **Clear** removes it.

The token comes from the first of these that is set:

1. the token saved in the panel;
2. the build's `VITE_CESIUM_ION_TOKEN`;
3. none.

With a token, the user's mode is saved; a panel token defaults to Background, and the build token uses `BUILD_TOKEN_MODE` (currently `'off'`).

From the console or a test, the same controls are on `G.brisbane.tiles`:

```js
const T = G.brisbane.tiles;
await T.setMode('full');            // 'off' | 'background' | 'full'
T.stats();                          // mode, token source, tiles visible / in cache, cache MB, triangles, gain
T.setDY(-38.0);                     // vertical offset (also saved in localStorage['gs.tilesDY'])
await T.fitDY({ points: [[x, z]] }); // rays down at given points (see 5; river points give the datum)
await T.checkHorizontal();          // horizontal residual at big buildings' OSM walls (see 5)
```

## 4. Modes

- **Off.** Nothing is loaded. This is the game as before.
- **Background.** Google's tiles show only **outside the modelled rectangle**, which is our terrain field: game x
  -1032..1328 and z -1864..1752. Inside it, the tiles are discarded per pixel. A tile whose bounds lie wholly inside it
  is never downloaded. Our city, collision and gameplay are unchanged. Everything of ours is cut at the same
  rectangle, so the seam is one line: meshes wholly outside it (rail runs, street detail, buildings and trees past
  the edge) leave the cameras' layers, and meshes that cross it get four clipping planes on their materials (a
  one-off shader recompile when the mode is entered, ~1.6 s under SwiftShader). The rectangle is the terrain field
  (x -1032..1328, z -1864..1752), not `map.extent` (the OSM bounding box, x -890..1186, z -1718..1607, about 142-146 m
  smaller on every side) nor x -948..1244, z -1776..1664: the roads, surfaces and buildings are built out to the
  field's edge (about 1,400 road points lie between that last rectangle and the field's edge, and 74 buildings
  straddle the field's edge), so the field is where our modelled city ends. The camera's far plane goes from 2500 m to 9000 m while tiles are shown. The tiles take the scene
  fog, so the haze still hides the distance.
- **Full.** Google's tiles show everywhere. Our **visuals** are hidden: buildings, terrain, roads, footpaths, kerbs,
  markings, the street decals (manholes, grates, kerb inlets and their lintels, tar and patches, tactile paving, wear,
  leaves), rails, river and
  trees. They are moved to a camera layer that nothing renders, including meshes built later (the buildings' cells):
  those are caught as they are added to the scene, before their first frame. Their **collision stays**,
  and so does the street data. Traffic, people, parked cars and street furniture (lamps, signals, signs) stay visible.
  The far plane is 6000 m.

In both modes the tiles cast no shadows into our shadow map and receive none, because their photographs already
carry shadows. Google's tiles are unlit photographs, so each tile material gets a gain that follows our sun and sky
(`TILES_GAIN` in `tiles3d_engine.js`), so they sit in the HDR scene and darken at dusk and night.

**Gain calibration (real tiles, 2026-12-07).** The first guess (k 0.8, gain 9.4 at midday, made on a mock tile)
rendered the real scan blown out to white: the mean luminance of the lower half of a George Street frame was 0.51
(sRGB, 0..1) against 0.23 for the tiles' own textures. In that frame gain 1 gives 0.20, 1.5 gives 0.22, 2 gives 0.25,
3 gives 0.31 and 4.5 gives 0.37. The composite pre-exposes by 0.32 x exposure and then tone maps with contrast, so the
match is near gain 2 at midday; `k` is 0.17 (midday gain about 2). `engine.setGainOverride(v)` pins a gain and
`engine.textureStats()` reports the mean colour of the visible tiles' textures, for re-checking.

**Dusk and night (real tiles, Background, 960x540, a seam view from x 1200, z 640 looking east, 2026-12-08).** The gain is
`max(min, k * (sun * sunY / pi + sky * envIntensity))`. With the first values (sky 0.6, min 0.05) the sunset gain was 0.26
and the night gain sat on the 0.05 floor: the tiles' mean luminance (pixels that change when the tile group is hidden) was
0.188 at sunset against 0.30 for our unchanged pixels, and 0.010 at night against 0.046 (the buildings were near black
silhouettes). With `sky` 1.0 and `min` 0.15: sunset gain 0.37 (tiles 0.207), night gain 0.15 (tiles 0.056 against ours
0.052). In the screenshots the tiles are dim like our grass and water at night, neither black nor glowing, and midday moves
from 2.00 to 2.17 (about 8 %, inside the calibration). Names: the clear night is `__tod('night')` and 'sunset' is the
dusk; `__tod('dusk')` is an alias for night in the rain. In the rain the same gain gave tiles 0.091 against 0.099 (our
pixels) before the change. The windows of our buildings are lit and Google's are not: the tiles never glow at night.

Performance settings are in `TILES_PERF` in `tiles3d_engine.js`:

| setting | value |
|---|---|
| error target, Background | 32 px (doubles to 64 after 700 tiles are loaded in one session) |
| error target, Full | 8 px |
| LRU cache | 400 to 560 MB, and 4000 to 6000 tiles |
| downloads per origin | 8 |
| glTF parses at a time | 3 |

Tiles are only updated when the camera or resolution changes (`UpdateOnChangePlugin`). Tile meshes are kept in
compressed attribute formats (`TileCompressionPlugin`). Leaving the page disposes everything.

If ion rejects the token (or the tileset will not start), the engine is let go at once: nothing is drawn or
updated, our scene is as in Off, and the mode reads e.g. "Background (token rejected)". That token is not tried again
until it is saved again in the panel (or `G.brisbane.tiles.setToken(...)`).

Known limits: ion's endpoint request carries the token as `?access_token=` in the URL (the library's way, so it
can appear in proxy logs); the frame does not compensate the Earth's curvature (tiles sit up to 0.36 m low at the
corners of the map, see below); the dist holds two Draco decoder variants because three's `DRACOLoader` references
both, but only one is fetched.

## 5. Georeference and alignment

`tiles3d_frame.js` builds the matrix that takes ECEF to our game frame.

- The origin is lat -27.4635, lon 153.0210, at height 0 on the WGS84 ellipsoid. That is our (0, 0, 0).
- The axes are local +X east, +Y up and -Z north.
- `TILES_DY` is then added to Y.

Checked in node against `tools/brisbane/geo.mjs`, the ENU plane matches our equirectangular map to within 0.17 m
horizontally at the bounding-box corners. The Earth's curvature drops 0.3 m below the plane at the corners.

**Vertical.** Google's heights are ellipsoidal. Ours come from the DEM and are about AHD, roughly the geoid:
ellipsoidal = orthometric + N. EGM96 gives N = +41.14 m at the origin (npm `egm96-universal`), which would make
`TILES_DY = -41.1`. **Measured on the real tiles it is -38.0.** The Brisbane River's water surface in the tiles lies at
Y -2.82 m (median of 7 points over 2 km of river, spread -2.48..-2.98, one outlier at -7.35 dropped) with -41.1,
while our river surface (`WATER_Y`) is +0.3. So the tiles belong 3.1 m higher. The tide at the capture is unknown: +-1 m.
On land, with -38.0 the CBD road points read 5-8 m above the river and Spring Hill's 40-45 m, as the real ground does.

**Do not fit against our road heights.** Our DEM is a surface model with the CBD towers baked in, so our CBD streets
stand 13-18 m above the real ground (and Spring Hill's 1-7 m). `fitDY` at road points measured exactly that: median
+13 m, range 1.3 to 18.2. Full mode therefore shows the scan lower than our street layer in the CBD, by a position
dependent amount that no single `TILES_DY` fixes (the fix is in the DEM, not here). Re-measure the datum at the river:

```js
await T.fitDY({ points: [[-232, 676], [98, 946]], wait: 420000 });   // compare each row's `tiles` with the river level 0.3
```

`fitDY({ n, wait, points })` flies the camera 60 m above each point and casts a ray straight down once the tiles there
have loaded (no downloads or parses, and the hit stopped changing); rows carry `settled`, and unsettled rows are left
out of the median.

`checkHorizontal({ count, near, wait })` does the same for walls. It takes rays at mid-height across the two longest walls
of the biggest OSM buildings (or those nearest `near` = [x, z]) and reports how far Google's wall is from ours. A
positive value means their wall is outside ours. Measured: George Street 0.22, -2.94, -1.45, 0.81 m; CBD -2.61, 0.61,
-1.37 and a 13.8 m outlier (a podium or awning in the ray); Brisbane Grammar School never settled. No consistent sign:
there is no horizontal shift to correct, only +-1-3 m of OSM and mesh scatter. (Superseded below: `checkHorizontal` takes
one ray per wall and a podium or neighbour spoils it.)

**Horizontal, with many rays (real tiles, Full mode, 2026-12-08).** Per tower: the four longest OSM walls, 15 rays each
(5 positions along the wall x 3 heights, 20 m outside to 25 m inside), the median per wall, and for each pair of opposite
walls half the difference is the shift of the tiles along that axis (the half-sum is the size difference: the tiles'
towers are 1-7 m narrower than the OSM outlines, which is outline scatter, not alignment). Walls were stable to 0.1-0.5 m
across the 15 rays. Shift of the tiles relative to our OSM towers, east / south in metres (settled, 25-250 s each):

| tower | before TILES_DX | after TILES_DX -1.6 |
|---|---|---|
| Hitachi (221, 747), 134 m | +0.13 / +1.02 | -1.50 / +0.99 |
| Santos Place (-51, 592), 150 m | +1.82 / +2.07 | +0.24 / +2.07 |
| 93414424 (751, 434), 122 m | +2.36 / +1.20 | +0.74 / +1.17 |
| Spring Hill, 1434282467 (70, -371), 34 m, Wickham Tce | +2.00 / -2.63 | +0.39 / -2.65 |
| median / mean | +1.91 / +1.72 east | +0.32 / -0.03 east |

East: 4 of 4 positive, mean 1.7 m: a consistent offset, so `TILES_DX = -1.6` in `tiles3d.js` (frame: `ecefToLocalMatrix(origin, dy,
dx, dz)`, `engine.setShift`, `G.brisbane.tiles.setShift(dx, dz)`). The re-measure shows the east residual centred (mean
-0.03 m, largest 1.5 m, Hitachi). South: three CBD towers read +1.0 to +2.1 and the Spring Hill one -2.6 m, so there is no
consistent north-south offset and `TILES_DZ` stays 0 (the median is +1.1 m, inside the +-2.6 m scatter). The Grand
Chancellor (17-point outline) is not measurable this way (rays hit the wings: -0.6 to -21 m).

**Re-check, 2026-12-08 (real tiles, 960x540).** Mean sRGB luminance of the rendered lower half of Full George was 0.246
against 0.289 for the visible tiles' own textures (gain 2, no blown-out pixels: 0.04 % above 0.95). `fitDY` at the two
river points read the tiles' water at Y +0.15 and +0.12 with `TILES_DY` -38.0, against `WATER_Y` +0.3: a 0.15 m
difference, so -38.0 stands. (Its `suggestedDY` compares with the river bed, -2.5, and reads -40.6 there: ignore it at
river points.) The wall check did not settle in that run. The credit line showed in every shot (Cesium ion logo, Google
Maps, "Google; Vexcel Imaging US, Inc."). `BUILD_TOKEN_MODE` is 'off' (see Decision B1).

Expect a metre or so either way. Google's tiles carry their own error, and OSM outlines are not survey-grade.

## 6. Terms (read before shipping)

This summarises `docs/brisbane/landmarks/tile-terms.md`, which has the quotes and sources. It is not legal advice.

- **Attribution is required on screen** while tiles show. The HUD's bottom-left credit line (`#gs-tiles-credits`)
  shows, from the moment the engine starts (it does not wait for the first tile):
  - ion's attributions for the asset (real ion output: the Cesium ion logo, "Upgrade for commercial use", and the
    Google logo `google-credit.png`);
  - the data credits of the visible tiles, from each tile's copyright (real: "Google; Vexcel Imaging US, Inc.");
  - the words **Google Maps** and **Cesium ion** whenever the HTML carries no such image, so the credit never goes
    missing. Do not cover or restyle the credit line. It is hidden only in Off and when the token is rejected.
- **No caching, offline use or extraction.** Tiles are streamed live only. Nothing may be pre-fetched, stored, baked
  into a build or CDN, or used to model or trace our own buildings. HTTP caching that honours the response headers is
  fine.
- **Cesium Community plan.** It is for personal, non-commercial use. It allows about **1,000 Google root-tile
  sessions a month**, so a public site can exhaust it quickly. After that, tiles stop loading until the next month and
  the game falls back to our own map. Watch the usage on ion's dashboard. A commercial or popular deployment needs a
  paid ion plan or a direct Google Map Tiles API key, which this code does not use.
- **Open questions for the owner.** These are in `tile-terms.md`:
  - Google's terms ban apps "directed to children" under COPPA.
  - Google's terms restrict use "with or near a non-Google Map", and our OSM-derived streets and minimap could fall
    under that.

  Decide both before enabling the build token on the public site.

**Earlier decision, 2026-12-08 (superseded below):** `BUILD_TOKEN_MODE` was back to `'off'`. Day gain, the credit line and the vertical datum are verified on real tiles, but the night/dusk gain (floor `TILES_GAIN.min` 0.05) and a settled horizontal residual are not. Before enabling `'background'`: run `__tod('night')` with real tiles in Background mode and confirm the tiles are neither black nor brighter than our scene, re-run `checkHorizontal` with longer waits on 2-3 towers, and consider an errorTarget or tile budget for Background (about 2500 Google tile requests for 4 viewpoints; every visitor uses the owner's quota).

### Tile budget for Background (real tiles, 2026-12-08)

The ion quota is **root-tile sessions** (about 1,000 a month on the free plan), one per visitor who starts the tileset.
Fewer tile requests per session do **not** change that count; they cut bandwidth (the 15 GB/month streaming quota), load
time and memory. Measured at the seam view (960x540, settled, Google requests including the root tileset, one session):

| Background errorTarget / maxDepth | requests | visible tiles | triangles | look |
|---|---|---|---|---|
| 16 / 40 (before) | 205 | 71 | 265 k | reference |
| **32 / 40 (now)** | **134 (-35 %)** | 35 | 148 k | indistinguishable at 960x540 |
| 64 / 40 | 98 (-52 %) | 19 | 95 k | mid-distance towers turn to blobs |
| 64 / 14 | 52 | 2 | 10 k | nearly empty: rejected |

So `errorTarget` is 32 and `maxDepth` stays 40. `TILES_PERF.background.budget` (700) is a soft cap: once 700 tiles have
loaded in a session the error target doubles, so a long fly-over stops fetching finer tiles. Tiles wholly inside our
rectangle were already never loaded. The earlier four-viewpoint figure (about 2,500 requests) was Full mode and the
first-guess 16 px. A Full-mode five-tower session cost 1,850 requests: Full is the heavy mode and stays opt-in. (The
engine's `errorTarget` is re-applied when the tileset root loads: set a value only after `load-root-tileset`.)

### Decision, 2026-12-08 (B1)

Checklist for `BUILD_TOKEN_MODE = 'background'`:

- [x] Day gain, credit line, vertical datum (verified earlier on real tiles).
- [x] Dusk and night gain: tiles dim like the surroundings (sky 1.0, floor 0.15).
- [x] Horizontal alignment: re-measured on 4 towers incl. Wickham Tce / Spring Hill; `TILES_DX` -1.6, residual centred.
- [x] Tile budget: errorTarget 32 (-35 % requests), soft cap of 700 tiles per session.
- [x] Gates: `window.__errors` is `[]` with the mode off and in Background; the build without a token stays Off with zero
  Cesium / Google requests.
- [ ] **Owner decisions, not testable here:** the COPPA wording, "near a non-Google map" (section 6), and whether the
  free plan's 1,000 sessions a month are enough for the public site (past it, tiles stop and the game falls back to our
  map). Technical checks 1-3 pass, but `BUILD_TOKEN_MODE` stays `'off'` because tile-terms.md says to keep Google tiles out of the shipped game until COPPA is answered; set it to `'background'` once the owner accepts
  these.
