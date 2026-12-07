# Grammar Streets -> Unreal Engine 5: settings for the editor Python scripts in this folder.
#
# This is the ONE file you are expected to edit. Every other script reads it (and re-reads it on each run, so an
# edit takes effect without restarting the editor).
#
# Frame (same as tools/unreal/coords.mjs, the single definition on the Node side):
#   game metres (x east, y up, z south)  ->  UE centimetres  X = 100 x (east), Y = 100 z (SOUTH), Z = 100 y (up).
#   This is also Cesium for Unreal's frame at a CesiumGeoreference origin, so nothing needs rotating.
#   Yaw in the placement files already follows UE (+X toward +Y, clockwise seen from above).
import os

# ---------------------------------------------------------------------------------------------------------------
# 1. Where the exported files are on THIS PC.
#    Copy (or export straight into) the folder tools/unreal/out of the repo. It must contain meshes/manifest.json,
#    terrain/landscape.json and placements/manifest.json (each part is optional; missing parts are skipped).
#    Set the environment variable GS_OUT_DIR to override without editing this file.
# ---------------------------------------------------------------------------------------------------------------
def _default_out_dir():
    env = os.environ.get("GS_OUT_DIR")
    if env:
        return env
    # The scripts live in <repo>/tools/unreal/ue/, so ../out is the exporters' own output folder when you run the
    # exporters on the PC itself. __file__ is missing when the editor runs a file through exec(); fall back to a
    # sensible Windows path then.
    try:
        here = os.path.dirname(os.path.abspath(__file__))
        return os.path.normpath(os.path.join(here, "..", "out"))
    except NameError:
        return r"C:\GrammarStreets\out"

OUT_DIR = _default_out_dir()

# ---------------------------------------------------------------------------------------------------------------
# 2. Where things go inside the UE project (Content Browser paths; /Game = the project's Content folder).
# ---------------------------------------------------------------------------------------------------------------
CONTENT_ROOT = "/Game/GrammarStreets"
MESH_FOLDER = CONTENT_ROOT + "/Meshes"          # + /<Layer>/SM_<Layer>_c<ix>_<iz>
MATERIAL_FOLDER = CONTENT_ROOT + "/Materials"   # M_GS_* masters and MI_<slot> instances
TEXTURE_FOLDER = CONTENT_ROOT + "/Textures"     # put downloaded texture sets in sub-folders here (see SETUP.md)
LANDSCAPE_FOLDER = CONTENT_ROOT + "/Landscape"  # layer infos + landscape material
# Landscape holes outside the modelled rectangle (out/terrain/weights/mask_outside_field.png on a Visibility layer).
# Off by default: the exporter already sinks that skirt 3 m under Google's ground, and a hole-capable landscape
# material is Masked, which costs a little on the whole landscape. True = M_GS_Landscape gets the visibility mask
# (then paint / import the holes as in SETUP.md section 11).
LANDSCAPE_HOLES = False
# Building walls (Bldg_*_Wall / _Ground) get M_GS_Facade, which draws windows per floor with a small HLSL (Custom)
# node. It has never been compiled in a real editor. If the walls come out grey / checkered or the material shows a
# compile error, set this False and run the materials step again: the walls then use plain M_GS_Master.
USE_FACADE_MATERIAL = True
PLACEHOLDER_FOLDER = CONTENT_ROOT + "/Placeholders"

# Outliner folder for everything the scripts spawn. Every spawned actor also gets the tag below, so a re-run can
# find and replace exactly what it made before and never touches anything you placed by hand.
OUTLINER_ROOT = "GrammarStreets"
ACTOR_TAG = "GS_Auto"

# ---------------------------------------------------------------------------------------------------------------
# 3. Mesh import
# ---------------------------------------------------------------------------------------------------------------
# Re-import files whose asset already exists? False makes a re-run after a crash resume where it stopped. Files
# that CHANGED since their import (a re-export: different size in the manifest) are re-imported either way; the
# record is <Project>/Saved/GrammarStreets/imported_files.json.
REIMPORT_EXISTING = False
# Import only some layers or cells while testing, e.g. ["Road", "Walk", "Kerb"] and ["c05_07", "c5_8"]; None = all.
ONLY_LAYERS = None
ONLY_CELLS = None
# Save every N imported assets, so a crash or a closed editor loses at most that many.
SAVE_EVERY = 40
# Layers that get NO collision whatever the manifest says (paint, water, rails are already 'none' there).
NO_COLLISION_LAYERS = {"Markings", "Water", "Rail"}
# Layers whose actors are flagged as landmarks (swap them for hero models later, see ROADMAP.md).
LANDMARK_LAYERS = {"Landmark"}

# What the importer did to the axes, measured on the first imported meshes against the manifest bounds.
# Leave None: import_meshes.py measures it and stores it in <project>/Saved/GrammarStreets/axis_check.json.
# Only set it by hand if that check told you to: [[row0], [row1], [row2], scale] as the check prints it.
AXIS_CORRECTION_OVERRIDE = None

# ---------------------------------------------------------------------------------------------------------------
# 4. Materials. Slot name (from the GLB material name, e.g. Road_Asphalt) -> MI_<slot>. Defaults per slot live in
#    materials.py (SLOT_DEFAULTS); here you only say which downloaded texture folder feeds which slot.
#    Key = slot name or a prefix ending in '*'; value = folder under TEXTURE_FOLDER holding one texture set
#    (files ending _diff/_Color/_BaseColor/_albedo, _nor_gl/_NormalGL/_Normal, _arm or _Roughness [+ _AO]).
#    The exact slot name wins over a prefix. Example (after downloading two sets into Content/GrammarStreets/Textures):
#      TEXTURE_SETS = {"Road_Asphalt": "Asphalt_A", "Walk_*": "Concrete_Footpath"}
# ---------------------------------------------------------------------------------------------------------------
TEXTURE_SETS = {
}

# Re-apply the per-slot default colour / roughness / tile size to EXISTING material instances on every run?
# False keeps what you changed by hand in an MI_<slot> (new instances always get the defaults).
RESET_MATERIAL_INSTANCES = False

# ---------------------------------------------------------------------------------------------------------------
# 5. Placements: asset key (out/placements/instances/<key>.json) -> your real mesh.
#    Until you set one, a grey placeholder built from the Engine's basic shapes is used (sizes in place_instances.py).
#    Key = exact asset key or a prefix ending in '*'. Value = a StaticMesh asset path, e.g.
#      "Tree_Jacaranda": "/Game/Fab/Jacaranda/SM_Jacaranda_01",
#      "Prop_Bench": "/Game/CitySample/Props/SM_Bench_01",
#    Real assets must follow the convention in out/placements/manifest.json "assets": pivot at the base centre,
#    FRONT along +X, real size in cm. If yours faces another way, add a yaw offset in ASSET_YAW_OFFSET.
# ---------------------------------------------------------------------------------------------------------------
ASSET_MAP = {
}
ASSET_YAW_OFFSET = {   # degrees added to every instance of that key, e.g. {"Prop_Bench": 90}
}
# Collision on instanced props (trees and poles should stop the car; the placeholders are simple shapes).
INSTANCE_COLLISION = True
# Cull distance (cm) for small props; 0 = never cull. Trees and lamps are never culled by this.
SMALL_PROP_CULL_CM = 25000
# If this engine build cannot add instanced components from Python, the props step stops with an error. Set True
# to place one StaticMeshActor per prop part instead (about 25,000 actors: slow editor, but it works), capped below.
ALLOW_PER_INSTANCE_FALLBACK = False
MAX_FALLBACK_ACTORS = 30000

# ---------------------------------------------------------------------------------------------------------------
# 6. Cesium for Unreal (far field: Google Photorealistic 3D Tiles from your free Cesium ion account)
# ---------------------------------------------------------------------------------------------------------------
ORIGIN_LAT = -27.4635      # tools/brisbane/geo.mjs ORIGIN; game (0, 0, 0)
ORIGIN_LON = 153.0210
# Ellipsoidal (WGS84) height of game y = 0. Game heights are metres above sea level (~AHD, from the AU DEM), but
# Cesium and Google tiles use heights above the WGS84 ellipsoid. h_ellipsoid = H_AHD + N, N = geoid separation.
# N at the origin from EGM96 = +41.14 m (computed with the npm package egm96-universal: 41.1436 at -27.4635,
# 153.0210). AUSGeoid2020 (the official AHD <-> ellipsoid model) differs from EGM96 by a few decimetres here, and
# Google's tiles carry roughly a metre of vertical error of their own, so treat this as the starting value and
# calibrate it with cesium_setup.measure_datum_offset() (see SETUP.md "Line up the 3D tiles").
ORIGIN_HEIGHT_M = 41.14
ION_ASSET_GOOGLE_3D_TILES = 2275207   # "Google Photorealistic 3D Tiles" in the Cesium ion Asset Depot
ION_ASSET_WORLD_TERRAIN = 1           # "Cesium World Terrain"
# World Terrain under the Google tiles would z-fight (the Google tiles already contain the ground), and a hidden
# tileset still streams and collides, so it is only spawned when this is True (e.g. instead of the Google tiles on a
# weaker PC: then also delete GS_Google3DTiles).
SHOW_WORLD_TERRAIN = False
# The area where the streamed tiles are cut out and our own modelled level shows instead, in GAME metres
# (x0, z0, x1, z1). None (default) = the MODELLED RECTANGLE the exporters used (out/terrain/landscape.json
# "modelledRect", game x -948..1244, z -1776..1664 on the 2026-12 data): exactly where our roads, buildings, props
# and lanes are. Outside it the landscape is sunk 3 m (and can also get holes: SETUP.md section 11).
# Only set this to experiment; a different rectangle leaves gaps or doubles buildings at the edge.
CLIP_RECT_GAME = None
# What the streamed tiles replace (the web game's equivalent is localStorage 'gs.tilesMode', docs/brisbane/real-world-tiles.md):
#   'background'  Google's tiles only OUTSIDE the modelled rectangle (cut out inside it by GS_ClipPolygon): our own
#                 streets, buildings and props everywhere we modelled them. The default.
#   'full'        Google's tiles everywhere (no cut-out); OUR meshes, props and landscape are hidden VISUALLY (hidden
#                 in game and invisible in the viewport) but keep their collision, so cars and people still drive and
#                 walk on our roads. Run cesium_setup.py again with 'background' to show them again.
TILES_MODE = "background"
# 'full' only: the landscape (made by hand from our heightmap, so not tagged GS_Auto) is hidden too
TILES_FULL_HIDE_LANDSCAPE = True
# 'full' only: whether the Google tiles get physics meshes. Off by default: our own (hidden) collision is the ground,
# and the photogrammetry's baked-in parked cars and trees would otherwise be solid. measure_datum_offset() traces
# against the tiles, so it needs this True (or run it in 'background' mode with clipping off, as its docstring says).
TILES_FULL_TILE_COLLISION = False
# Sun: Brisbane is UTC+10 all year (Queensland has no daylight saving).
SUN_TIME_ZONE = 10.0
SUN_DATE = (2026, 10, 15)   # (year, month, day): a spring afternoon with jacarandas in bloom
SUN_SOLAR_TIME = 15.5       # hours
# Hide the template level's own sun / sky / sky light when CesiumSunSky is added (two suns = double lighting).
DISABLE_OTHER_SKY = True

# ---------------------------------------------------------------------------------------------------------------
# 7. Game setup
# ---------------------------------------------------------------------------------------------------------------
# GameMode for Play: the Vehicle template's. Searched in this order; the first that exists is used.
GAME_MODE_CANDIDATES = [
    "/Game/VehicleTemplate/Blueprints/BP_VehicleAdvGameMode.BP_VehicleAdvGameMode_C",
    "/Game/VehicleTemplate/Blueprints/BP_VehicleGameMode.BP_VehicleGameMode_C",
    "/Game/VehicleTemplate/Blueprints/VehicleGameMode.VehicleGameMode_C",
]
PLAYER_START_FROM = "playerCar"   # spawns.json entry: "playerCar" (Gregory Tce near BGS) or "player"
PLAYER_START_LIFT_CM = 150        # spawn a little above the road so the car drops onto it
# Play uses any PlayerStart in the level; True removes the OTHER PlayerStarts (an Empty Open World level has none;
# this is the one place the scripts touch actors they did not make). False keeps them: then delete them yourself.
REMOVE_OTHER_PLAYER_STARTS = True
