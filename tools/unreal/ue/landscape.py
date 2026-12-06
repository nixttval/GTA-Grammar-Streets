# Grammar Streets -> UE5: the Landscape (ground) helpers.
#
# Creating a Landscape from a heightmap is NOT scriptable through UE's stable Python API (there is no Python
# equivalent of Landscape Mode > New > Import from File), so that part is done by hand, ~15 clicks, with the
# numbers this script prints (docs/unreal/SETUP.md, "Import the landscape"). The script does everything around it:
#
#   py landscape.py            = prepare(): print the import numbers, create the 8 LandscapeLayerInfo assets and
#                                M_GS_Landscape (a weight-blended layer material with a hole mask), so that the New
#                                Landscape panel lists the layers and you only pick files.
#   landscape.after_import()   = run after the manual import (build_all.py runs it when a Landscape exists):
#                                moves the landscape to the exact location, checks scale and bounds against
#                                terrain/landscape.json, assigns M_GS_Landscape, turns Nanite on.
#
# Weightmaps: the New Landscape panel (Import from File) shows one row per layer of the material with a file
# picker; choose the PNGs from out/terrain/weights/ there. (UE has a Python hook to import a weightmap from a
# render target, but getting 8-bit data into it exactly needs a render pass the editor API does not guarantee;
# the manual pick is reliable and takes a minute.)
import os

import unreal

try:
    import gs_common as G
except ImportError:
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import gs_common as G
import materials as MAT

MEL = unreal.MaterialEditingLibrary

# sRGB tint, roughness, tile metres per layer (until you give each layer a texture: <Layer>_BaseColor etc.)
LAYER_LOOK = {
    "L_Grass": ((0.24, 0.33, 0.13), 0.90, 3.0, "ambientCG 'Grass' (Brisbane couch / buffalo lawn, often dry and yellow-green)"),
    "L_Paving": ((0.55, 0.54, 0.51), 0.80, 3.0, "ambientCG 'Concrete' (plazas, car parks; under roads it is hidden)"),
    "L_Dirt": ((0.40, 0.32, 0.24), 0.95, 3.0, "ambientCG 'Ground' dry dirt / worn track"),
    "L_Gravel": ((0.45, 0.43, 0.40), 0.95, 2.0, "ambientCG 'Gravel' (rail ballast)"),
    "L_Sand": ((0.76, 0.70, 0.55), 0.90, 3.0, "ambientCG 'Ground' sand (Streets Beach, playgrounds)"),
    "L_Mud": ((0.25, 0.22, 0.17), 0.60, 4.0, "ambientCG 'Ground' wet mud (river banks, creek beds)"),
    "L_ForestFloor": ((0.30, 0.25, 0.17), 0.95, 3.0, "ambientCG 'Ground' leaf litter / Fab 'forest floor'"),
    "L_Rock": ((0.45, 0.42, 0.38), 0.85, 6.0, "ambientCG 'Rock' (Kangaroo Point cliffs: porphyry tuff)"),
}


def info(cfg):
    return G.read_json(G.out_path(cfg, "terrain", "landscape.json"))


def layer_names(L):
    return list((L.get("layers") or {}).keys())


def print_numbers(cfg=None):
    cfg = cfg or G.config()
    L = info(cfg)
    u, h = L["ueImport"], L["heightmap"]
    lines = [
        "==== Landscape > Manage > New > Import from File ====",
        "Heightmap File    : %s" % G.out_path(cfg, "terrain", u["heightmapFile"]),
        "  (16-bit PNG %d x %d, row 0 = north; .r16 alternative: %s)" % (h["width"], h["height"], h.get("r16", {}).get("file", "")),
        "Material          : %s/M_GS_Landscape" % cfg.LANDSCAPE_FOLDER,
        # the New Landscape panel's Location is the CENTRE of the new landscape (engine source, recalled: it offsets the
        # actor by -components*quads/2); after_import() puts the corner right whichever way it was taken
        "Location          : X %s  Y %s  Z %s  (cm; the CENTRE. The actor ends up at its corner %s)" % (
            tuple(u.get("panelLocation") or u["centreUE_cm"]) + (tuple(u["location"]),)),
        "Rotation          : 0 0 0",
        "Scale             : X %s  Y %s  Z %s" % tuple(u["scale"]),
        "Section Size      : %d x %d quads" % (u["sectionSizeQuads"], u["sectionSizeQuads"]),
        "Sections/Component: %s" % u["sectionsPerComponent"],
        "Number of Comps   : %d x %d  (= %d)" % (u["componentCount"][0], u["componentCount"][1], u["totalComponents"]),
        "Overall Resolution: %d x %d" % tuple(u["overallResolution"]),
        "Layers (Weight-Blended, pick each file):",
    ]
    for name, lay in (L.get("layers") or {}).items():
        lines.append("  %-14s -> %s   (LayerInfo %s/LI_%s)" % (name, G.out_path(cfg, "terrain", lay["file"]), cfg.LANDSCAPE_FOLDER, name))
    hm = L.get("holeMask")
    if hm:
        lines.append("Holes (optional, after import): %s on the Visibility layer" % G.out_path(cfg, "terrain", hm["file"]))
    eb = u["expectedBoundsUE_cm"]
    lines.append("Expected bounds   : min %s  max %s (cm)" % (eb["min"], eb["max"]))
    for l in lines:
        G.log(l)
    return lines


def create_layer_infos(cfg, L):
    G.ensure_dir(cfg.LANDSCAPE_FOLDER)
    made = []
    cls = getattr(unreal, "LandscapeLayerInfoObject", None)
    if cls is None:
        G.warn("LandscapeLayerInfoObject not exposed: create layer infos by hand (SETUP.md)")
        return made
    bad = []
    for name in layer_names(L):
        a = G.create_asset("LI_" + name, cfg.LANDSCAPE_FOLDER, cls, None)
        if a is None:
            G.warn("could not create LI_" + name)
            bad.append(name)
            continue
        G.set_props(a, {"layer_name": unreal.Name(name)}, "LI_" + name)
        # weight-blended (not 'no weight blend'): the 8 exported PNGs sum to 255 at every pixel
        G.set_props(a, {"no_weight_blend": False})
        # LayerName may be read-only from Python (VisibleAnywhere): a nameless layer info matches no layer of the
        # material, so check it and remove a nameless one instead of leaving a trap in the import panel
        try:
            got = str(a.get_editor_property("layer_name"))
        except Exception:
            got = "?"
        if got != name:
            unreal.EditorAssetLibrary.delete_asset(a.get_path_name())
            bad.append(name)
            continue
        unreal.EditorAssetLibrary.save_loaded_asset(a)
        made.append(a.get_path_name())
    if bad:
        G.warn("layer infos NOT created from Python for %s. In the New Landscape panel, for each of these layers click the "
               "'+' next to its empty Layer Info box, choose 'Weight-Blended Layer (normal)' and save it in %s "
               "(SETUP.md section 11)." % (bad, cfg.LANDSCAPE_FOLDER))
    return made


def build_landscape_material(cfg, L):
    tx = MAT.ensure_default_textures(cfg)
    p = cfg.LANDSCAPE_FOLDER + "/M_GS_Landscape"
    if G.asset_exists(p):
        m = G.load(p)
        MEL.delete_all_material_expressions(m)
    else:
        m = G.create_asset("M_GS_Landscape", cfg.LANDSCAPE_FOLDER, unreal.Material, unreal.MaterialFactoryNew())
    g = MAT.Graph(m)
    names = layer_names(L)
    blend_cls = getattr(unreal, "MaterialExpressionLandscapeLayerBlend", None)
    if blend_cls is None:
        raise G.StepFailed("MaterialExpressionLandscapeLayerBlend not available in Python")
    wb = G.enum_value("LandscapeLayerBlendType", "LB_WEIGHT_BLEND")
    blends = {}
    for ch in ("Color", "Normal", "Rough"):
        b = g.node("MaterialExpressionLandscapeLayerBlend")
        b.set_editor_property("layers", [unreal.LayerBlendInput(layer_name=unreal.Name(n), blend_type=wb, preview_weight=1.0 if i == 0 else 0.0)
                                         for i, n in enumerate(names)])
        blends[ch] = b
    # landscape UVs: 1 unit = 1 quad = 1 m at scale 100
    coords = g.node("MaterialExpressionLandscapeLayerCoords", mapping_scale=1.0)
    for n in names:
        tint, rough, tile, _ = LAYER_LOOK.get(n, ((0.5, 0.5, 0.5), 0.9, 3.0, ""))
        uv = g.div(coords, g.scalar(n + "_TileSizeM", tile, group=n))
        # (sampler source "Shared: Wrap": 16 texture samplers here + the landscape's own weightmap samplers would pass
        # the 16-sampler limit and the material would not compile)
        shared = G.enum_value("SamplerSourceMode", "SSM_WRAP_WORLD_GROUP_SETTINGS")
        base = g.node("MaterialExpressionTextureSampleParameter2D", parameter_name=n + "_BaseColor", texture=tx["T_GS_White"],
                      sampler_type=G.enum_value("MaterialSamplerType", "SAMPLERTYPE_COLOR"), group=n, sampler_source=shared)
        g.link(uv, "", base, "UVs")
        nrm = g.node("MaterialExpressionTextureSampleParameter2D", parameter_name=n + "_Normal", texture=tx["T_GS_FlatNormal"],
                     sampler_type=G.enum_value("MaterialSamplerType", "SAMPLERTYPE_NORMAL"), group=n, sampler_source=shared)
        g.link(uv, "", nrm, "UVs")
        col = g.mul(g.mask(base, "rgb"), g.color(n + "_Tint", MAT.srgb(*tint), group=n))
        for ch, e in (("Color", col), ("Normal", g.mask(nrm, "rgb")), ("Rough", g.scalar(n + "_Roughness", rough, group=n))):
            if not MEL.connect_material_expressions(e, "", blends[ch], "Layer " + n):
                g.link(e, "", blends[ch], n)
    g.out(blends["Color"], "", "MP_BASE_COLOR")
    g.out(blends["Normal"], "", "MP_NORMAL")
    g.out(blends["Rough"], "", "MP_ROUGHNESS")
    # holes: Landscape Visibility Mask -> Opacity Mask. Needs blend mode Masked, which costs on the WHOLE landscape, so
    # only with LANDSCAPE_HOLES (the skirt outside the modelled rectangle is sunk 3 m anyway: holes are optional)
    vis = getattr(unreal, "MaterialExpressionLandscapeVisibilityMask", None)
    if vis is not None and getattr(cfg, "LANDSCAPE_HOLES", False):
        G.set_props(m, {"blend_mode": unreal.BlendMode.BLEND_MASKED})
        g.out(g.node("MaterialExpressionLandscapeVisibilityMask"), "", "MP_OPACITY_MASK")
    return MAT._finish(m, g)


def prepare(cfg=None):
    cfg = cfg or G.config()
    L = info(cfg)
    lis = create_layer_infos(cfg, L)
    m, failed = build_landscape_material(cfg, L)
    print_numbers(cfg)
    rep = {"layerInfos": lis, "material": m.get_path_name(), "materialFailedSteps": failed}
    G.write_report("landscape_prepare.json", rep)
    return rep


def find_landscapes():
    out = []
    for a in G.all_level_actors():
        cls = a.get_class().get_name()
        if cls in ("Landscape", "LandscapeStreamingProxy", "LandscapeProxy"):
            out.append(a)
    return out


def after_import(cfg=None):
    """Move / check / dress the manually imported landscape. Returns a report; raises if none exists."""
    cfg = cfg or G.config()
    L = info(cfg)
    u = L["ueImport"]
    lands = [a for a in find_landscapes() if a.get_class().get_name() == "Landscape"]
    if not lands:
        raise G.StepFailed("no Landscape in the level yet: import it by hand first (SETUP.md 'Import the landscape')")
    land = lands[0]
    G.load_unloaded_gs_actors(force=True)   # (World Partition: the streaming proxies must be loaded to be measured / moved)
    rep = {"before": [land.get_actor_location().x, land.get_actor_location().y, land.get_actor_location().z]}
    eb = u["expectedBoundsUE_cm"]
    sc = land.get_actor_scale3d()
    rep["scale"] = [sc.x, sc.y, sc.z]
    if [round(sc.x), round(sc.y), round(sc.z)] != [round(v) for v in u["scale"]]:
        G.error("landscape scale is %s, expected %s: delete it and import again with the printed numbers" % (rep["scale"], u["scale"]))
        rep["scaleOk"] = False
    else:
        rep["scaleOk"] = True

    def measure():
        """XY/Z bounds over what actually holds the landscape components: the streaming proxies in a World Partition
        level (the ALandscape itself then has none), else the Landscape actor"""
        parts = [a for a in find_landscapes() if a.get_class().get_name() != "Landscape"] or [land]
        mins, maxs = [1e18] * 3, [-1e18] * 3
        for a in parts:
            o, e = a.get_actor_bounds(False)
            if e.x <= 0 and e.y <= 0:
                continue
            for i, (c, x) in enumerate(((o.x, e.x), (o.y, e.y), (o.z, e.z))):
                mins[i], maxs[i] = min(mins[i], c - x), max(maxs[i], c + x)
        return parts, mins, maxs

    parts, mins, maxs = measure()
    if mins[0] > 1e17:
        raise G.StepFailed("the landscape has no loaded components to measure: load all regions (World Partition Editor) and run again")
    # only measure (and move) a WHOLE landscape: with some streaming proxies unloaded the minimum corner is wrong
    # and a correctly placed landscape would be shifted
    span = (maxs[0] - mins[0], maxs[1] - mins[1])
    rep["measuredSpanCm"] = [round(span[0]), round(span[1])]
    if abs(span[0] - u["sizeUE_cm"][0]) > 300 or abs(span[1] - u["sizeUE_cm"][1]) > 300:
        G.write_report("landscape_after_import.json", rep)
        raise G.StepFailed("the loaded part of the landscape spans %.0f x %.0f m, the whole one is %.0f x %.0f m: some of it "
                           "is not loaded. Load all regions (Window > World Partition > World Partition Editor, select all, "
                           "Load) and run the landscape step again. Nothing was moved." % (span[0] / 100, span[1] / 100,
                                                                                          u["sizeUE_cm"][0] / 100, u["sizeUE_cm"][1] / 100))
    d = (eb["min"][0] - mins[0], eb["min"][1] - mins[1])
    rep["foundOffsetCm"] = [round(d[0], 1), round(d[1], 1)]
    half = (u["sizeUE_cm"][0] / 2.0, u["sizeUE_cm"][1] / 2.0)
    if abs(d[0]) <= 100 and abs(d[1]) <= 100:
        rep["panelLocationWas"] = "already right"
    else:
        rep["panelLocationWas"] = ("the CENTRE (as SETUP.md says)" if abs(abs(d[0]) - half[0]) < 200 and abs(abs(d[1]) - half[1]) < 200
                                   else "the CORNER" if abs(d[0]) < 200 and abs(d[1]) < 200 else "something else")
        # move the Landscape actor; in World Partition the proxies normally follow their parent, but a Python
        # set_actor_location may not trigger that, so re-measure and move any proxy that stayed behind
        land.add_actor_world_offset(G.vec(d[0], d[1], 0), False, False)
        rep["moved"] = True
        parts2, mins2, maxs2 = measure()
        d2 = (eb["min"][0] - mins2[0], eb["min"][1] - mins2[1])
        if (abs(d2[0]) > 100 or abs(d2[1]) > 100) and any(p is not land for p in parts2):
            for p in parts2:
                if p is not land:
                    p.add_actor_world_offset(G.vec(d2[0], d2[1], 0), False, False)
            rep["proxiesMovedByHand"] = len(parts2)
        parts, mins, maxs = measure()
    if abs(land.get_actor_location().z - u["location"][2]) > 1:   # (the panel may pre-fill Z 100)
        land.add_actor_world_offset(G.vec(0, 0, u["location"][2] - land.get_actor_location().z), False, False)
        rep["zFixed"] = True
        parts, mins, maxs = measure()
    rep["bounds"] = {"min": mins, "max": maxs, "expected": eb}
    dxy = max(abs(mins[0] - eb["min"][0]), abs(mins[1] - eb["min"][1]), abs(maxs[0] - eb["max"][0]), abs(maxs[1] - eb["max"][1]))
    rep["boundsXYErrorCm"] = dxy
    # Z bounds are padded by UE; only a gross mismatch (wrong Z scale / wrong file) is an error
    rep["boundsOk"] = dxy < 150 and mins[2] < eb["min"][2] + 500 and maxs[2] > eb["max"][2] - 500
    (G.log if rep["boundsOk"] else G.error)("landscape bounds", mins, maxs, "expected", eb["min"], eb["max"], "XY error cm", round(dxy, 1),
                                            "| the panel took Location as", rep.get("panelLocationWas"))
    if not rep["boundsOk"]:
        G.error("the landscape is not where the meshes expect it. Delete it (and its streaming proxies) and import again "
                "with Location = the CENTRE %s (SETUP.md section 11), then run the landscape step again." % (u.get("panelLocation") or u["centreUE_cm"],))
    mat = G.load(cfg.LANDSCAPE_FOLDER + "/M_GS_Landscape")
    try:
        current = land.get_editor_property("landscape_material")
    except Exception:
        current = None
    if mat and current is None:
        # only when nothing is set: a Material Instance you assigned yourself (MATERIALS.md) is kept
        G.set_props(land, {"landscape_material": mat}, "Landscape")
    rep["material"] = (current or mat).get_path_name() if (current or mat) else None
    if G.set_props(land, {"enable_nanite": True}):
        G.warn("turn on Nanite by hand: select the Landscape > Details > Nanite > Enable Nanite, then Build > Build Nanite")
    else:
        rep["nanite"] = "enabled: now run Build > Build Nanite (or Build All)"
    try:
        if hasattr(land, "post_edit_change"):
            land.post_edit_change()
    except Exception:
        pass
    G.write_report("landscape_after_import.json", rep)
    return rep


if __name__ == "__main__":
    prepare()
