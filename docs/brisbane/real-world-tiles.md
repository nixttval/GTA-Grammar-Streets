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

With a token, the default mode is **Background**.

From the console or a test, the same controls are on `G.brisbane.tiles`:

```js
const T = G.brisbane.tiles;
await T.setMode('full');            // 'off' | 'background' | 'full'
T.stats();                          // mode, token source, tiles visible / in cache, cache MB, triangles, gain
T.setDY(-41.1);                     // vertical offset (also saved in localStorage['gs.tilesDY'])
await T.fitDY({ n: 30 });           // fit TILES_DY: rays down at road points (see 5)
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
carry shadows. Google's tiles are unlit, so each tile material gets a gain that follows our sun and sky (`TILES_GAIN` in
`tiles3d_engine.js`), so they sit in the HDR scene and darken at dusk and night. Its values are a first guess from
a mock tile and have **not** been calibrated against real Google tiles. Compare a real background view with our
own ground at midday and adjust `k`.

Performance settings are in `TILES_PERF` in `tiles3d_engine.js`:

| setting | value |
|---|---|
| error target, Background | 16 px |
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

**Vertical.** Google's heights are ellipsoidal. Ours come from the DEM and are about AHD, which is roughly the geoid.
ellipsoidal = orthometric + N. EGM96 gives **N = +41.14 m** at the origin (computed with npm `egm96-universal`).
That makes `TILES_DY = -41.1`.

**This is an unfitted estimate.** The fit against real tiles has not been run yet. `G.brisbane.tiles.fitDY()` does it:

1. It takes 30 at-grade road centre-line points spread over the map, at most one per 150 m cell.
2. It flies the camera 60 m above each point and waits until the tiles there have loaded.
3. It casts a ray straight down and compares the hit with our `groundY`.
4. It returns the median correction, its MAD and `suggestedDY`.

Put `suggestedDY` into `TILES_DY` in `tiles3d.js`.

`checkHorizontal()` does the same for walls. It takes rays at mid-height across the two longest walls of the 6
biggest OSM buildings and reports how far Google's wall is from ours. A positive value means their wall is outside
ours.

Expect a metre or so either way. Google's tiles carry their own error, and OSM outlines are not survey-grade.

## 6. Terms (read before shipping)

This summarises `docs/brisbane/landmarks/tile-terms.md`, which has the quotes and sources. It is not legal advice.

- **Attribution is required on screen** while tiles show. The HUD's bottom-left credit line shows:
  - ion's attributions for the asset;
  - the data credits of the visible tiles, gathered from each tile's copyright;
  - the **Google Maps** logo and the **Cesium ion** logo, if ion's attribution HTML carries them.

  If that HTML does not carry the logos, the words "Google Maps" and "Cesium ion" stand in. That was not checked
  against real ion output; see the report. Do not cover or restyle the credit line.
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
