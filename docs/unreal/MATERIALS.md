# Grammar Streets in Unreal: which free textures go where

Generated from `tools/unreal/ue/materials.py` (`SLOT_DEFAULTS`) and `tools/unreal/ue/landscape.py` (`LAYER_LOOK`).
Edit those two files, not this table.

Every mesh slot gets a material instance `MI_<slot>` in `/Game/GrammarStreets/Materials`. Until it has textures,
it shows the flat default colour and roughness below. To add textures:

1. Download a set at 2K, in PNG or JPG. Good free CC0 sources are **ambientCG.com** (download the "2K-PNG" or
   "2K-JPG" zip) and **polyhaven.com/textures** (choose the 2K "Diffuse", "nor_gl" and "arm" maps). If your account
   has them, **Fab** "Megascans" surfaces are also free to use in Unreal projects.
2. In the Content Browser, make a folder `Content/GrammarStreets/Textures/<SetName>` (for example `Asphalt_A`) and drag
   the image files into it.
3. In `tools/unreal/ue/ue_config.py`, add a line to `TEXTURE_SETS`, for example `"Road_Asphalt": "Asphalt_A",` or
   `"Walk_*": "Concrete_Footpath",` (a key ending in `*` matches every slot with that start).
4. Run `py "<repo>/tools/unreal/ue/materials.py"` again. Values you changed by hand in an `MI_<slot>` are kept on
   re-runs. Set `RESET_MATERIAL_INSTANCES = True` to go back to the defaults.

The script recognises the maps by the end of their file names:
- `_diff` / `_Color` / `_BaseColor` / `_albedo` is the colour map.
- `_nor_gl` / `_NormalGL` / `_Normal` is the normal map. For OpenGL normals it flips the green channel.
- `_arm` is the packed AO / roughness / metal map.
- `_Roughness` is a roughness-only map. With one of these, AO is switched off and metal comes from the slot's constant (the `MetalFromMap` switch is turned off), not from the map.

It also sets each texture's colour space and compression.

The **Tile m** column is how many metres one copy of the texture covers. The meshes' UVs are in metres, so this is
the real size. A brick set with about 10 courses per image should be about 0.75 m, for example. Change it per
instance with `TileSizeM`.

Building slots have a **Default colour** of 1 1 1 because each building's own wall colour comes from the export, as
vertex colour COLOR_0, through `VertexTintAmount`. Neutral or pale textures work best for these slots.

## Mesh slots

| Slot | Master | Default colour (sRGB) | Rough | Tile m | Where to find a texture |
|---|---|---|---|---|---|
| Ballast | M_GS_Master | 0.40 0.38 0.36 | 0.95 | 2.0 | ambientCG 'Gravel' coarse grey (railway ballast); Fab 'railway ballast' |
| Barrier_Concrete | M_GS_Master | 0.68 0.67 0.64 | 0.80 | 2.0 | same set as Kerb_Concrete |
| Bldg_Brick_Ground | M_GS_Facade | 1.00 1.00 1.00 | 0.85 | 2.0 | same set as Bldg_Brick_Wall, or a shopfront tile set |
| Bldg_Brick_Wall | M_GS_Facade | 1.00 1.00 1.00 | 0.85 | 2.0 | ambientCG 'Bricks' (pale/neutral bricks work best under the per-building tint); Poly Haven 'brick wall' |
| Bldg_Concrete_Ground | M_GS_Facade | 1.00 1.00 1.00 | 0.85 | 3.0 | same set as Bldg_Concrete_Wall |
| Bldg_Concrete_Wall | M_GS_Facade | 1.00 1.00 1.00 | 0.85 | 3.0 | ambientCG 'Concrete' (precast panels); Poly Haven 'concrete wall' |
| Bldg_Coping | M_GS_Master | 0.70 0.69 0.66 | 0.70 | 1.0 | same set as Kerb_Concrete |
| Bldg_Curtain_Glass | M_GS_Glass | 0.16 0.20 0.23 | 0.05 | 3.0 | no texture needed; for night windows add an emissive window mask texture later |
| Bldg_Curtain_Ground | M_GS_Facade | 1.00 1.00 1.00 | 0.40 | 3.0 | a shopfront / mullion set; Fab 'storefront' |
| Bldg_Metal_Wall | M_GS_Facade | 1.00 1.00 1.00 | 0.50 | 2.0 | ambientCG 'CorrugatedSteel' / 'Metal' cladding |
| Bldg_Render_Ground | M_GS_Facade | 1.00 1.00 1.00 | 0.90 | 3.0 | same set as Bldg_Render_Wall |
| Bldg_Render_Wall | M_GS_Facade | 1.00 1.00 1.00 | 0.90 | 3.0 | ambientCG 'Plaster' / 'PaintedPlaster' (white stucco) |
| Bldg_Sandstone_Ground | M_GS_Facade | 1.00 1.00 1.00 | 0.85 | 2.0 | same set as Bldg_Sandstone_Wall |
| Bldg_Sandstone_Wall | M_GS_Facade | 1.00 1.00 1.00 | 0.85 | 2.0 | ambientCG 'Bricks' sandstone blocks / Poly Haven 'sandstone blocks' (Brisbane tuff and Helidon sandstone: BGS, City Hall) |
| Bldg_Soffit | M_GS_Master | 0.75 0.74 0.72 | 0.90 | 2.0 | ambientCG 'Plaster' white |
| Bldg_Timber_Wall | M_GS_Facade | 1.00 1.00 1.00 | 0.80 | 2.0 | ambientCG 'WoodSiding' / 'Planks' painted weatherboard (Queenslanders) |
| Bridge_Barrier | M_GS_Master | 0.65 0.64 0.61 | 0.80 | 2.0 | same set as Bridge_Concrete |
| Bridge_Concrete | M_GS_Master | 0.60 0.59 0.56 | 0.85 | 3.0 | ambientCG 'Concrete' weathered (bridge decks, Captain Cook / Go Between) |
| Bridge_Pier | M_GS_Master | 0.58 0.57 0.54 | 0.85 | 3.0 | same set as Bridge_Concrete |
| Bridge_Railing | M_GS_Master | 0.55 0.57 0.58 | 0.40 | 1.0 | ambientCG 'Metal' galvanised |
| Fence_Metal | M_GS_Master | 0.20 0.21 0.22 | 0.50 | 1.0 | black pool fence: no texture needed; or ambientCG 'Metal' painted |
| Fence_Timber | M_GS_Master | 0.45 0.35 0.25 | 0.85 | 2.0 | ambientCG 'Planks' / 'WoodSiding' (paling fence) |
| GuardRail_Post | M_GS_Master | 0.58 0.60 0.61 | 0.40 | 1.0 | same as GuardRail_Steel |
| GuardRail_Steel | M_GS_Master | 0.62 0.64 0.65 | 0.35 | 2.0 | ambientCG 'Metal' galvanised steel |
| Hedge | M_GS_Master | 0.18 0.28 0.12 | 0.90 | 1.0 | ambientCG 'Hedge' / Fab 'hedge' (better: replace the hedge boxes with foliage later) |
| Kerb_Channel | M_GS_Master | 0.58 0.57 0.54 | 0.75 | 1.0 | same set as Kerb_Concrete with a dirt/grime tint |
| Kerb_Concrete | M_GS_Master | 0.66 0.65 0.62 | 0.75 | 1.0 | ambientCG 'Concrete' smooth; kerbs are lighter and smoother than the road |
| Kerb_Edge | M_GS_Master | 0.62 0.61 0.58 | 0.80 | 1.0 | same set as Walk_Concrete |
| Paint_Red | M_GS_Master | 0.55 0.12 0.10 | 0.65 | 2.0 | no texture needed (bus-lane red) |
| Paint_White | M_GS_Master | 0.85 0.85 0.82 | 0.60 | 2.0 | no texture needed; optional ambientCG 'RoadLines' / Poly Haven 'road paint' as a grime mask |
| Path_Concrete | M_GS_Master | 0.60 0.59 0.56 | 0.85 | 2.0 | same set as Walk_Concrete, a little rougher |
| Rail_Sleeper | M_GS_Master | 0.50 0.49 0.47 | 0.90 | 1.0 | ambientCG 'Concrete' rough (concrete sleepers) |
| Rail_Steel | M_GS_Master | 0.35 0.30 0.27 | 0.45 | 1.0 | ambientCG 'Metal' rusty steel (rail sides) / polished top |
| Road_Asphalt | M_GS_Master | 0.20 0.20 0.21 | 0.85 | 4.0 | ambientCG 'Asphalt' (worn grey road asphalt, not black); Poly Haven 'asphalt'; Fab/Megascans 'Road Asphalt' |
| Road_Concrete | M_GS_Master | 0.55 0.54 0.51 | 0.80 | 4.0 | ambientCG 'Concrete' (broom-finished slab); Poly Haven 'concrete floor' |
| Road_Gravel | M_GS_Master | 0.45 0.42 0.37 | 0.95 | 3.0 | ambientCG 'Gravel'; Poly Haven 'gravel' |
| Road_Pavers | M_GS_Master | 0.50 0.44 0.38 | 0.80 | 2.0 | ambientCG 'PavingStones' (red/grey clay pavers, Queen St Mall style) |
| Roof_Flat | M_GS_Master | 0.50 0.50 0.49 | 0.90 | 4.0 | ambientCG 'Concrete' / 'Roofing' membrane, gravel roof |
| Roof_Metal | M_GS_Master | 0.60 0.62 0.62 | 0.45 | 2.0 | ambientCG 'CorrugatedSteel' (Colorbond roofing; per-building colour comes from COLOR_0) |
| Roof_Tile | M_GS_Master | 0.55 0.30 0.22 | 0.75 | 2.0 | ambientCG 'RoofingTiles' (terracotta / concrete tiles) |
| Walk_Concrete | M_GS_Master | 0.62 0.61 0.58 | 0.80 | 2.0 | ambientCG 'Concrete' light broom finish; Brisbane footpaths are pale grey concrete with saw cuts every ~1.5 m |
| Walk_Pavers | M_GS_Master | 0.55 0.47 0.40 | 0.80 | 1.5 | ambientCG 'PavingStones' / 'Bricks' laid flat; Poly Haven 'cobblestone' for older lanes |
| Wall_Brick | M_GS_Master | 0.55 0.32 0.25 | 0.85 | 2.0 | ambientCG 'Bricks' red |
| Wall_Concrete | M_GS_Master | 0.60 0.59 0.56 | 0.85 | 3.0 | ambientCG 'Concrete' |
| Wall_Masonry | M_GS_Master | 0.62 0.58 0.52 | 0.85 | 2.0 | ambientCG 'Bricks' / 'Plaster' |
| Wall_Retaining | M_GS_Master | 0.55 0.53 0.49 | 0.90 | 3.0 | ambientCG 'Concrete' / Poly Haven 'retaining wall' or rock-filled gabion |
| Wall_Stone | M_GS_Master | 0.60 0.55 0.47 | 0.90 | 2.0 | ambientCG 'Rock' / Poly Haven 'stone wall' (Brisbane tuff) |
| Water_Pond | M_GS_Water | 0.08 0.11 0.08 | 0.04 | 4.0 | same as Water_River |
| Water_River | M_GS_Water | 0.10 0.12 0.09 | 0.04 | 8.0 | a tiling water normal map (Poly Haven / ambientCG 'water'); the Brisbane River is a muddy olive brown-green |

## Landscape layers (material `M_GS_Landscape`, parameters `<Layer>_BaseColor`, `_Normal`, `_Tint`, `_Roughness`, `_TileSizeM`)

You set these textures by hand: open `M_GS_Landscape` and create a Material Instance of it. Assign that instance to
the Landscape, then put the textures into the instance's `<Layer>_BaseColor` and `<Layer>_Normal` slots. After that,
set `<Layer>_Tint` to white.

| Layer | Default colour (sRGB) | Rough | Tile m | Where to find a texture |
|---|---|---|---|---|
| L_Grass | 0.24 0.33 0.13 | 0.90 | 3.0 | ambientCG 'Grass' (Brisbane couch / buffalo lawn, often dry and yellow-green) |
| L_Paving | 0.55 0.54 0.51 | 0.80 | 3.0 | ambientCG 'Concrete' (plazas, car parks; under roads it is hidden) |
| L_Dirt | 0.40 0.32 0.24 | 0.95 | 3.0 | ambientCG 'Ground' dry dirt / worn track |
| L_Gravel | 0.45 0.43 0.40 | 0.95 | 2.0 | ambientCG 'Gravel' (rail ballast) |
| L_Sand | 0.76 0.70 0.55 | 0.90 | 3.0 | ambientCG 'Ground' sand (Streets Beach, playgrounds) |
| L_Mud | 0.25 0.22 0.17 | 0.60 | 4.0 | ambientCG 'Ground' wet mud (river banks, creek beds) |
| L_ForestFloor | 0.30 0.25 0.17 | 0.95 | 3.0 | ambientCG 'Ground' leaf litter / Fab 'forest floor' |
| L_Rock | 0.45 0.42 0.38 | 0.85 | 6.0 | ambientCG 'Rock' (Kangaroo Point cliffs: porphyry tuff) |
