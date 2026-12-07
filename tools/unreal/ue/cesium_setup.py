# Grammar Streets -> UE5: the far field from Cesium for Unreal (Google Photorealistic 3D Tiles via Cesium ion).
#
# Spawns (tag GS_Auto + GS_Cesium; a re-run replaces them):
#   CesiumGeoreference   origin lat -27.4635, lon 153.0210 = game (0, 0, 0), height = ORIGIN_HEIGHT_M (WGS84
#                        ellipsoid height of game y = 0, i.e. of ~AHD 0 m; see below). Cesium for Unreal puts UE
#                        (0, 0, 0) there with X east, Y south, Z up: exactly our frame (tools/unreal/coords.mjs).
#   Cesium3DTileset      "Google Photorealistic 3D Tiles" (ion asset 2275207)
#   Cesium3DTileset      "Cesium World Terrain" (ion asset 1), ONLY when SHOW_WORLD_TERRAIN (the Google tiles
#                        already contain the ground; both = z-fighting, and a hidden tileset still streams)
#   CesiumCartographicPolygon  the MODELLED RECTANGLE (out/terrain/landscape.json modelledRect: where our meshes,
#                        props and lanes are) drawn in UE space; CLIP_RECT_GAME in ue_config.py overrides it
#
# Every actor here is anchored to ONE georeference that carries the DEFAULT_GEOREFERENCE tag: Cesium's polygon and
# sun resolve their georeference through their GlobeAnchor component, which falls back to the tagged default (and
# CREATES one at Cesium's default origin, near Denver, if none is tagged). All of them are excluded from World
# Partition streaming (not_streamed) so they never unload while you drive.
#   CesiumPolygonRasterOverlay on both tilesets: the polygon's inside is cut out (Exclude Selected Tiles), so our
#                        own modelled streets show there and Google's photogrammetry everywhere else
#   CesiumSunSky         Brisbane sun (UTC+10, no daylight saving)
#
# TILES_MODE (ue_config.py): 'background' = all of the above (tiles beyond the modelled rectangle only); 'full' = no
# clip polygon (tiles everywhere) and our own meshes, props and landscape hidden VISUALLY with their collision kept
# (apply_tiles_mode below; a 'background' run shows them again).
#
# Height datum. Our heights are metres above sea level (the Australian Height Datum, AHD, via the national DEM).
# Cesium / Google heights are above the WGS84 ellipsoid: h = H_AHD + N, N = geoid-ellipsoid separation. At the origin
# EGM96 gives N = +41.14 m (computed for this repo with npm egm96-universal). AUSGeoid2020 (the Australian model that
# links AHD to the ellipsoid) differs from EGM96 by a few decimetres here; Google's tiles have about a metre of
# vertical error themselves. So ORIGIN_HEIGHT_M = 41.14 is the start, and measure_datum_offset() below measures the
# remaining step against the tiles (steps in its docstring and in SETUP.md). The curvature: our flat level and the curved Earth part
# by 36-46 cm at the clip-rectangle corners and 16-23 cm sideways (review measurement, ECEF->ENU): expect a step
# of that size at the seam far from the origin; measure_datum_offset() only fixes the average.
#
# Prerequisites (SETUP.md): Cesium for Unreal plugin enabled, and the Cesium panel connected to your free Cesium
# ion account with a default token that includes assets 1 and 2275207 (add "Google Photorealistic 3D Tiles" to
# your ion account's assets from the Asset Depot first).
import os

import unreal

try:
    import gs_common as G
except ImportError:
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import gs_common as G

TAG = "GS_Cesium"


def cesium_class(name):
    """Cesium for Unreal classes by Python name, then by /Script path (module CesiumRuntime)"""
    c = getattr(unreal, name, None)
    if c is not None:
        return c
    for path in ("/Script/CesiumRuntime." + name, "/Script/CesiumRuntime.A" + name):
        try:
            c = unreal.load_class(None, path)
            if c:
                return c
        except Exception:
            pass
    return None


def require(name):
    c = cesium_class(name)
    if c is None:
        raise G.StepFailed("Cesium class %s not found: enable the 'Cesium for Unreal' plugin (Edit > Plugins) and restart" % name)
    return c


def set_georef_origin(geo, cfg):
    f = getattr(geo, "set_origin_longitude_latitude_height", None)
    if f:
        f(G.vec(cfg.ORIGIN_LON, cfg.ORIGIN_LAT, cfg.ORIGIN_HEIGHT_M))
    else:
        G.set_props(geo, {"origin_latitude": cfg.ORIGIN_LAT, "origin_longitude": cfg.ORIGIN_LON,
                          "origin_height": cfg.ORIGIN_HEIGHT_M}, "CesiumGeoreference")
    # origin placement 'cartographic origin' (the default) = the origin above is UE (0, 0, 0)
    v = G.enum_value("OriginPlacement", "CARTOGRAPHIC_ORIGIN")
    if v is not None:
        G.set_props(geo, {"origin_placement": v})


DEFAULT_TAG = "DEFAULT_GEOREFERENCE"   # ACesiumGeoreference::DEFAULT_GEOREFERENCE_TAG (CesiumGeoreference.cpp)


def anchor_to(actor, geo, what):
    """tie a Cesium actor's GlobeAnchor component to geo (SetGeoreference is the component's BlueprintSetter)"""
    try:
        anc = actor.get_editor_property("globe_anchor")
    except Exception:
        anc = None
    if anc is None:
        G.warn(what + ": no GlobeAnchor component; it resolves the DEFAULT_GEOREFERENCE-tagged georeference")
        return False
    f = getattr(anc, "set_georeference", None)
    try:
        if f:
            f(geo)
        else:
            anc.set_editor_property("georeference", geo)
        return True
    except Exception as e:
        G.warn("%s: could not set the GlobeAnchor georeference (%s); it resolves the tagged default instead" % (what, e))
        return False


def make_tileset(cfg, cls, geo, label, asset_id, credits=True):
    t = G.spawn_actor(cls, G.vec(0, 0, 0))
    G.tag_actor(t, cfg, TAG, folder="Cesium", label=label)
    G.set_props(t, {"tileset_source": G.enum_value("TilesetSource", "FROM_CESIUM_ION"), "ion_asset_id": int(asset_id)}, label)
    G.set_props(t, {"georeference": geo}, label)
    # Google's and Cesium's terms require their attribution (logo + data credits) to be visible: on screen in Play
    if credits:
        G.set_props(t, {"show_credits_on_screen": True}, label)
    G.not_streamed(t)
    return t


def clip_rect_game(cfg):
    """(x0, z0, x1, z1) game metres: CLIP_RECT_GAME if set, else the modelled rectangle the exporters used"""
    if getattr(cfg, "CLIP_RECT_GAME", None):
        return tuple(cfg.CLIP_RECT_GAME)
    lj = G.read_json(G.out_path(cfg, "terrain", "landscape.json"), required=False) or {}
    r = (lj.get("modelledRect") or {}).get("game")
    if not r:
        raise G.StepFailed("terrain/landscape.json has no modelledRect (an old export): run `npm run export` again, "
                           "or set CLIP_RECT_GAME in ue_config.py")
    return (r["minX"], r["minZ"], r["maxX"], r["maxZ"])


def clip_points_ue(cfg):
    x0, z0, x1, z1 = clip_rect_game(cfg)
    # corners in UE cm, wound the same way round as Cesium's default polygon (closed loop, linear)
    return [G.to_ue(x0, 0, z0), G.to_ue(x1, 0, z0), G.to_ue(x1, 0, z1), G.to_ue(x0, 0, z1)]


def make_polygon(cfg, geo):
    cls = require("CesiumCartographicPolygon")
    poly = G.spawn_actor(cls, G.vec(0, 0, 0))
    G.tag_actor(poly, cfg, TAG, folder="Cesium", label="GS_ClipPolygon")
    # (the polygon has no georeference property: its lat/lon come from its GlobeAnchor component)
    anchor_to(poly, geo, "GS_ClipPolygon")
    G.not_streamed(poly)
    spline = None
    for prop in ("polygon", "Polygon"):
        try:
            spline = poly.get_editor_property(prop)
            if spline:
                break
        except Exception:
            pass
    if spline is None:
        comps = poly.get_components_by_class(unreal.SplineComponent)
        spline = comps[0] if comps else None
    if spline is None:
        G.warn("clip polygon: no spline component found; edit GS_ClipPolygon's points by hand (SETUP.md)")
        return poly, False
    pts = [G.vec(*p) for p in clip_points_ue(cfg)]
    spline.set_spline_points(pts, unreal.SplineCoordinateSpace.WORLD, True)
    for i in range(len(pts)):
        spline.set_spline_point_type(i, unreal.SplinePointType.LINEAR, True)
    spline.set_closed_loop(True, True)
    return poly, True


def add_clipping(cfg, tileset, poly):
    cls = require("CesiumPolygonRasterOverlay")
    comp = G.add_component(tileset, cls, "GS_Clip")
    if comp is None:
        return False
    G.set_props(comp, {"polygons": [poly], "exclude_selected_tiles": True, "invert_selection": False}, "CesiumPolygonRasterOverlay")
    try:
        comp.refresh()
    except Exception:
        pass
    return True


def disable_other_sky(cfg):
    """the Vehicle template / Open World level brings its own sun, sky and fog; CesiumSunSky has its own.
    What is changed here is SAVED with the level (temporary editor hiding is not): hidden in game, every scene
    component invisible, and lights set not to affect the world. To undo: delete GS_SunSky and tick them back on."""
    hidden = []
    kinds = ("DirectionalLight", "SkyLight", "SkyAtmosphere", "VolumetricCloud", "BP_Sky_Sphere_C", "SkySphere")
    for a in G.all_level_actors():
        cls = a.get_class().get_name()
        if cls in kinds and cfg.ACTOR_TAG not in [str(t) for t in a.get_editor_property("tags")]:
            a.set_actor_hidden_in_game(True)
            for c in a.get_components_by_class(unreal.SceneComponent):
                try:
                    c.set_visibility(False, True)
                except Exception:
                    pass
                if isinstance(c, unreal.LightComponentBase):
                    G.set_props(c, {"affects_world": False})
            hidden.append(a.get_actor_label())
    return hidden


def make_sun(cfg, geo):
    cls = cesium_class("CesiumSunSky")
    if cls is None:
        # older plugin versions ship it as a Blueprint
        try:
            cls = unreal.load_class(None, "/CesiumForUnreal/CesiumSunSky.CesiumSunSky_C")
        except Exception:
            cls = None
    if cls is None:
        G.warn("CesiumSunSky not found: drag it in from the Cesium panel (Quick Add > Cesium SunSky)")
        return None
    s = G.spawn_actor(cls, G.vec(0, 0, 0))
    G.tag_actor(s, cfg, TAG, folder="Cesium", label="GS_SunSky")
    G.not_streamed(s)
    anchor_to(s, geo, "GS_SunSky")   # (its own Georeference property is deprecated: the GlobeAnchor decides)
    y, m, d = cfg.SUN_DATE
    # UseDaylightSavingTime defaults to TRUE (US rule, Mar-Nov): Queensland has no daylight saving
    G.set_props(s, {"time_zone": float(cfg.SUN_TIME_ZONE), "use_daylight_saving_time": False,
                    "solar_time": float(cfg.SUN_SOLAR_TIME), "day": int(d), "month": int(m), "year": int(y)}, "CesiumSunSky")
    try:
        s.update_sun()
    except Exception:
        pass
    return s


def run(cfg=None):
    cfg = cfg or G.config()
    rep = {"removed": G.remove_tagged(cfg, TAG), "manual": []}
    geo_cls, ts_cls = require("CesiumGeoreference"), require("Cesium3DTileset")
    # ONE georeference: reuse the level's default one (tagged DEFAULT_GEOREFERENCE, or named CesiumGeoreferenceDefault,
    # which is what the Cesium panel creates), else any other, else spawn ours. It must carry the DEFAULT_GEOREFERENCE
    # tag, or Cesium's GlobeAnchors (polygon, sun) would create a second one at its default origin near Denver.
    geos = [a for a in G.all_level_actors() if a.get_class().get_name() == "CesiumGeoreference"]
    def _tags(a):
        return [str(t) for t in a.get_editor_property("tags")]
    geo = next((a for a in geos if DEFAULT_TAG in _tags(a)), None) or next((a for a in geos if a.get_name().startswith("CesiumGeoreferenceDefault")), None) \
        or (geos[0] if geos else None)
    if geo is None:
        geo = G.spawn_actor(geo_cls, G.vec(0, 0, 0))
        G.tag_actor(geo, cfg, TAG, folder="Cesium", label="GS_Georeference")
    if DEFAULT_TAG not in _tags(geo):
        geo.set_editor_property("tags", list(geo.get_editor_property("tags")) + [unreal.Name(DEFAULT_TAG)])
    others = [a.get_actor_label() for a in geos if a != geo]
    if others:
        G.warn("more than one CesiumGeoreference in the level; using %s. Delete these unless you placed them on purpose: %s"
               % (geo.get_actor_label(), others))
        rep["otherGeoreferences"] = others
    G.not_streamed(geo)
    set_georef_origin(geo, cfg)
    rep["georeference"] = {"lat": cfg.ORIGIN_LAT, "lon": cfg.ORIGIN_LON, "heightM": cfg.ORIGIN_HEIGHT_M}

    google = make_tileset(cfg, ts_cls, geo, "GS_Google3DTiles", cfg.ION_ASSET_GOOGLE_3D_TILES)
    tilesets = [google]
    # (World Terrain only on request: under the Google tiles it z-fights, and hidden it would still stream and collide)
    if cfg.SHOW_WORLD_TERRAIN:
        tilesets.append(make_tileset(cfg, ts_cls, geo, "GS_CesiumWorldTerrain", cfg.ION_ASSET_WORLD_TERRAIN))
    mode = tiles_mode(cfg)
    rep["tilesMode"] = mode
    rep["clipRectGame"] = list(clip_rect_game(cfg))
    rep["clipPointsUE"] = clip_points_ue(cfg)
    if mode == "background":
        poly, ok = make_polygon(cfg, geo)
        if not ok:
            rep["manual"].append("set GS_ClipPolygon's 4 spline points to clipPointsUE (world space)")
        for t in tilesets:
            if not add_clipping(cfg, t, poly):
                rep["manual"].append("%s: Details > + Add > Cesium Polygon Raster Overlay; Polygons: add GS_ClipPolygon; "
                                     "tick Exclude Selected Tiles" % t.get_actor_label())
    else:
        # tiles everywhere: no cut-out; their physics meshes only on request (our hidden collision is the ground)
        for t in tilesets:
            G.set_props(t, {"create_physics_meshes": bool(getattr(cfg, "TILES_FULL_TILE_COLLISION", False))}, t.get_actor_label())
    rep["ours"] = apply_tiles_mode(cfg, mode)
    if cfg.DISABLE_OTHER_SKY:
        rep["hiddenSkyActors"] = disable_other_sky(cfg)
    rep["sun"] = bool(make_sun(cfg, geo))
    G.write_report("cesium_setup.json", rep)
    for m in rep["manual"]:
        G.warn("do by hand:", m)
    rep["manual"].append("Play once and check the Google logo / data credits show on screen (required by Google's terms)")
    G.log("cesium: georeference %s at %.4f, %.4f, h %.2f m; Google tiles%s; clip %s" % (
        geo.get_actor_label(), cfg.ORIGIN_LAT, cfg.ORIGIN_LON, cfg.ORIGIN_HEIGHT_M, " + World Terrain" if cfg.SHOW_WORLD_TERRAIN else "",
        rep["clipRectGame"]))
    return rep


# ---------------------------------------------------------------------------------------------------------------
TILES_MODES = ("background", "full")
OUR_TAGS = ("GS_Mesh", "GS_Props")   # import_meshes.TAG, place_instances.TAG: our level's visible geometry


def tiles_mode(cfg):
    m = str(getattr(cfg, "TILES_MODE", "background") or "background").lower()
    if m not in TILES_MODES:
        raise G.StepFailed("TILES_MODE must be one of %s, not %r (ue_config.py)" % (TILES_MODES, m))
    return m


def _set_shown(actor, shown):
    """hidden in game + every scene component invisible (viewport), or back; collision is not touched"""
    actor.set_actor_hidden_in_game(not shown)
    for c in actor.get_components_by_class(unreal.SceneComponent):
        f = getattr(c, "set_visibility", None)
        if f:
            try:
                f(bool(shown), True)
            except Exception:
                pass


def apply_tiles_mode(cfg, mode=None):
    """'full': hide our meshes, props (and the landscape, TILES_FULL_HIDE_LANDSCAPE) visually, keeping collision;
    'background': show them. Returns {mode, hidden|shown: count, landscape: count}."""
    mode = mode or tiles_mode(cfg)
    shown = mode != "full"
    ours = []
    for tag in OUR_TAGS:
        ours += G.tagged_actors(cfg, tag)
    land = []
    if getattr(cfg, "TILES_FULL_HIDE_LANDSCAPE", True) or shown:
        land = [a for a in G.all_level_actors() if a.get_class().get_name() in ("Landscape", "LandscapeStreamingProxy")]
    for a in ours + land:
        _set_shown(a, shown)
    G.log("tiles mode %s: our %d actors %s, %d landscape actors" % (mode, len(ours), "shown" if shown else "hidden (collision kept)", len(land)))
    return {"mode": mode, ("shown" if shown else "hidden"): len(ours), "landscape": len(land)}


def set_clipping(enabled, cfg=None):
    """Switch the cut-out off (False) or on (True) on our tilesets, e.g. to compare heights inside the modelled
    area. Tiles reload over the next seconds in the viewport, not during this call."""
    cfg = cfg or G.config()
    cls = cesium_class("CesiumPolygonRasterOverlay")
    n = 0
    for t in G.tagged_actors(cfg, TAG):
        for c in (t.get_components_by_class(cls) if cls else []):
            f = getattr(c, "add_to_tileset" if enabled else "remove_from_tileset", None)
            if f:
                f()
                n += 1
    G.log("clipping", "on" if enabled else "OFF", "on", n, "overlays")
    return n


def measure_datum_offset(cfg=None, count=60):
    """How far the Google tiles sit above (+) or below (-) our own roads, to calibrate ORIGIN_HEIGHT_M.

    1. py -c "import cesium_setup as C; C.set_clipping(False)"   (tiles now also draw over our area)
    2. fly the viewport over the CBD / Spring Hill until the photoreal tiles are sharp (they load for the camera;
       Cesium builds collision for loaded tiles by default)
    3. py -c "import cesium_setup as C; C.measure_datum_offset()"
    4. set ORIGIN_HEIGHT_M in ue_config.py to the printed value, run cesium_setup.py again (it re-enables clipping)

    Samples: traffic spawn points from placements/spawns.json (lane centres; Z = our road surface). Each is traced
    vertically with EVERY other actor ignored (our roads, landscape and props would otherwise block the trace above
    tiles that sit lower), so only GS_Google3DTiles can be hit; the median ignores cars and trees baked into the
    photogrammetry."""
    cfg = cfg or G.config()
    sp = G.read_json(G.out_path(cfg, "placements", "spawns.json"))
    pts = sp.get("traffic") or []
    step = max(1, len(pts) // count)
    pts = pts[::step][:count]
    world = G.editor_world()
    tq = G.enum_value("TraceTypeQuery", "TRACE_TYPE_QUERY1")
    ignore = [a for a in G.all_level_actors() if a.get_actor_label() != "GS_Google3DTiles"]
    diffs = []
    for p in pts:
        X, Y, Z = p["X"], p["Y"], p["Z"]
        hits = unreal.SystemLibrary.line_trace_multi(world, G.vec(X, Y, Z + 3000), G.vec(X, Y, Z - 3000), tq, True, ignore,
                                                     unreal.DrawDebugTrace.NONE, True)
        if isinstance(hits, tuple) and len(hits) == 2 and isinstance(hits[1], (list, tuple)):
            hits = hits[1]
        for h in hits or []:
            try:
                t = h.to_tuple()
                loc, actor = t[4], t[9]   # HitResult fields: ..., location (4), ..., hit actor (9)
            except Exception:
                continue
            if actor and actor.get_actor_label() == "GS_Google3DTiles":
                diffs.append((loc.z - Z) / 100.0)
                break
    if len(diffs) < 5:
        G.warn("only %d tile hits: switch clipping off, look at the area until tiles load, and run again" % len(diffs))
        return None
    diffs.sort()
    med = diffs[len(diffs) // 2]
    # a tile point of ellipsoid height h shows at UE Z = h - ORIGIN_HEIGHT; it should show at our road height,
    # so the origin height must grow by the median step
    G.log("datum: %d samples; tiles minus our roads: median %+.2f m (p10 %+.2f, p90 %+.2f). Set ORIGIN_HEIGHT_M = %.2f, "
          "then run cesium_setup.py again." % (len(diffs), med, diffs[len(diffs) // 10], diffs[(9 * len(diffs)) // 10], cfg.ORIGIN_HEIGHT_M + med))
    return {"samples": len(diffs), "medianM": med, "suggestedOriginHeightM": round(cfg.ORIGIN_HEIGHT_M + med, 2)}


if __name__ == "__main__":
    run()
