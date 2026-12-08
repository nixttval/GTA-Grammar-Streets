# Grammar Streets -> UE5: master materials and one material instance per mesh slot.
#
#   M_GS_Master   opaque PBR for everything solid (roads, kerbs, walls, roofs, rails, fences ...). Texture maps are
#                 parameters you fill from free CC0 texture sets; until then each slot shows its flat default
#                 colour and roughness, so the level is readable from the first import.
#                 UVs: the exported meshes carry UV0 in METRES (1 UV unit = 1 m; see out/meshes/manifest.json "uv"),
#                 so the texture repeats every TileSizeM metres. Static switch WorldAligned = triplanar projection
#                 from world position instead (for slots whose UVs stretch, e.g. bridge piers or retaining walls).
#                 Building slots multiply by the per-building tint in vertex colour COLOR_0 (VertexTintAmount).
#   M_GS_Glass    curtain-wall glass. Kept OPAQUE on purpose: Nanite does not render translucent materials, and the
#                 Glass layer is Nanite (manifest). Low roughness + Lumen reflections reads as glass at street level.
#   M_GS_Water    river / pond planes: Single Layer Water shading model (UE's own water look; not Nanite, which the
#                 manifest already says for the Water layer). Falls back to opaque if that shading model is missing.
#   MI_<slot>     one instance per slot name in out/meshes/manifest.json "slots" (49 today), parented to one of the
#                 above with the per-slot defaults in SLOT_DEFAULTS (prefix fallback for slots added later).
#
# Run: py materials.py   (or via build_all.py). Safe to re-run: existing assets are reused, parameters re-applied.
# After downloading textures, set TEXTURE_SETS in ue_config.py and run again (or apply_texture_sets() alone).
import os
import re
import struct
import tempfile
import zlib

import unreal

try:
    import gs_common as G
except ImportError:  # run from the editor with exec(): put this folder on sys.path first
    import sys, os as _os
    sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
    import gs_common as G

MEL = unreal.MaterialEditingLibrary


def srgb(r, g, b):
    # colours below are written as sRGB (what a colour picker shows); material constants are linear
    f = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (f(r), f(g), f(b))


# ---------------------------------------------------------------------------------------------------------------
# Per-slot defaults. master: which parent. tint: sRGB base colour. rough / metal: 0..1. tile: metres per texture
# repeat. wa: start with world-aligned projection. vt: VertexTintAmount (buildings: the export's per-building colour).
# find: what to search for on the free CC0 sites (ambientCG.com, polyhaven.com/textures) or Fab (Megascans surfaces
# are free in Fab for Unreal Engine projects). Names are search words, not exact asset ids: pick what looks right.
# ---------------------------------------------------------------------------------------------------------------
SLOT_DEFAULTS = {
    # roads and paths
    "Road_Asphalt":        dict(tint=(0.20, 0.20, 0.21), rough=0.85, tile=4.0, find="ambientCG 'Asphalt' (worn grey road asphalt, not black); Poly Haven 'asphalt'; Fab/Megascans 'Road Asphalt'"),
    "Road_Concrete":       dict(tint=(0.55, 0.54, 0.51), rough=0.80, tile=4.0, find="ambientCG 'Concrete' (broom-finished slab); Poly Haven 'concrete floor'"),
    "Road_Gravel":         dict(tint=(0.45, 0.42, 0.37), rough=0.95, tile=3.0, find="ambientCG 'Gravel'; Poly Haven 'gravel'"),
    "Road_Pavers":         dict(tint=(0.50, 0.44, 0.38), rough=0.80, tile=2.0, find="ambientCG 'PavingStones' (red/grey clay pavers, Queen St Mall style)"),
    "Walk_Concrete":       dict(tint=(0.62, 0.61, 0.58), rough=0.80, tile=2.0, find="ambientCG 'Concrete' light broom finish; Brisbane footpaths are pale grey concrete with saw cuts every ~1.5 m"),
    "Walk_Pavers":         dict(tint=(0.55, 0.47, 0.40), rough=0.80, tile=1.5, find="ambientCG 'PavingStones' / 'Bricks' laid flat; Poly Haven 'cobblestone' for older lanes"),
    "Path_Concrete":       dict(tint=(0.60, 0.59, 0.56), rough=0.85, tile=2.0, find="same set as Walk_Concrete, a little rougher"),
    "Ballast":             dict(tint=(0.40, 0.38, 0.36), rough=0.95, tile=2.0, find="ambientCG 'Gravel' coarse grey (railway ballast); Fab 'railway ballast'"),
    "Kerb_Concrete":       dict(tint=(0.66, 0.65, 0.62), rough=0.75, tile=1.0, wa=True, find="ambientCG 'Concrete' smooth; kerbs are lighter and smoother than the road"),
    "Kerb_Channel":        dict(tint=(0.58, 0.57, 0.54), rough=0.75, tile=1.0, wa=True, find="same set as Kerb_Concrete with a dirt/grime tint"),
    "Kerb_Edge":           dict(tint=(0.62, 0.61, 0.58), rough=0.80, tile=1.0, wa=True, find="same set as Walk_Concrete"),
    "Paint_White":         dict(tint=(0.85, 0.85, 0.82), rough=0.60, tile=2.0, find="no texture needed; optional ambientCG 'RoadLines' / Poly Haven 'road paint' as a grime mask"),
    "Paint_Red":           dict(tint=(0.55, 0.12, 0.10), rough=0.65, tile=2.0, find="no texture needed (bus-lane red)"),
    # buildings (walls tinted per building by COLOR_0)
    "Bldg_Brick_Wall":     dict(tint=(1, 1, 1), rough=0.85, tile=2.0, vt=1.0, find="ambientCG 'Bricks' (pale/neutral bricks work best under the per-building tint); Poly Haven 'brick wall'"),
    "Bldg_Brick_Ground":   dict(tint=(1, 1, 1), rough=0.85, tile=2.0, vt=1.0, find="same set as Bldg_Brick_Wall, or a shopfront tile set"),
    "Bldg_Render_Wall":    dict(tint=(1, 1, 1), rough=0.90, tile=3.0, vt=1.0, find="ambientCG 'Plaster' / 'PaintedPlaster' (white stucco)"),
    "Bldg_Render_Ground":  dict(tint=(1, 1, 1), rough=0.90, tile=3.0, vt=1.0, find="same set as Bldg_Render_Wall"),
    "Bldg_Concrete_Wall":  dict(tint=(1, 1, 1), rough=0.85, tile=3.0, vt=1.0, find="ambientCG 'Concrete' (precast panels); Poly Haven 'concrete wall'"),
    "Bldg_Concrete_Ground": dict(tint=(1, 1, 1), rough=0.85, tile=3.0, vt=1.0, find="same set as Bldg_Concrete_Wall"),
    "Bldg_Sandstone_Wall": dict(tint=(1, 1, 1), rough=0.85, tile=2.0, vt=1.0, find="ambientCG 'Bricks' sandstone blocks / Poly Haven 'sandstone blocks' (Brisbane tuff and Helidon sandstone: BGS, City Hall)"),
    "Bldg_Sandstone_Ground": dict(tint=(1, 1, 1), rough=0.85, tile=2.0, vt=1.0, find="same set as Bldg_Sandstone_Wall"),
    "Bldg_Timber_Wall":    dict(tint=(1, 1, 1), rough=0.80, tile=2.0, vt=1.0, find="ambientCG 'WoodSiding' / 'Planks' painted weatherboard (Queenslanders)"),
    "Bldg_Metal_Wall":     dict(tint=(1, 1, 1), rough=0.50, metal=0.8, tile=2.0, vt=1.0, find="ambientCG 'CorrugatedSteel' / 'Metal' cladding"),
    "Bldg_Curtain_Ground": dict(tint=(1, 1, 1), rough=0.40, tile=3.0, vt=1.0, find="a shopfront / mullion set; Fab 'storefront'"),
    "Bldg_Coping":         dict(tint=(0.70, 0.69, 0.66), rough=0.70, tile=1.0, wa=True, find="same set as Kerb_Concrete"),
    "Veg_Bark":            dict(tint=(0.30, 0.24, 0.18), rough=0.90, tile=2.0, find="ambientCG 'Bark' (tree trunks on hero landmark sites; per-vertex COLOR_0 tint)"),
    "Veg_Foliage":         dict(tint=(1, 1, 1), rough=0.80, tile=2.0, find="ambientCG 'Leaf' / foliage card (palm fronds, pine tiers, bottle-tree crowns; COLOR_0 tint)"),
    "Bldg_Soffit":         dict(tint=(0.75, 0.74, 0.72), rough=0.90, tile=2.0, find="ambientCG 'Plaster' white"),
    "Roof_Flat":           dict(tint=(0.50, 0.50, 0.49), rough=0.90, tile=4.0, find="ambientCG 'Concrete' / 'Roofing' membrane, gravel roof"),
    "Roof_Metal":          dict(tint=(0.60, 0.62, 0.62), rough=0.45, metal=0.9, tile=2.0, vt=1.0, find="ambientCG 'CorrugatedSteel' (Colorbond roofing; per-building colour comes from COLOR_0)"),
    "Roof_Tile":           dict(tint=(0.55, 0.30, 0.22), rough=0.75, tile=2.0, vt=1.0, find="ambientCG 'RoofingTiles' (terracotta / concrete tiles)"),
    "Bldg_Curtain_Glass":  dict(master="Glass", tint=(0.16, 0.20, 0.23), rough=0.05, metal=0.6, tile=3.0, vt=0.3, find="no texture needed; for night windows add an emissive window mask texture later"),
    # civil
    "Bridge_Concrete":     dict(tint=(0.60, 0.59, 0.56), rough=0.85, tile=3.0, wa=True, find="ambientCG 'Concrete' weathered (bridge decks, Captain Cook / Go Between)"),
    "Bridge_Pier":         dict(tint=(0.58, 0.57, 0.54), rough=0.85, tile=3.0, wa=True, find="same set as Bridge_Concrete"),
    "Bridge_Barrier":      dict(tint=(0.65, 0.64, 0.61), rough=0.80, tile=2.0, wa=True, find="same set as Bridge_Concrete"),
    "Bridge_Railing":      dict(tint=(0.55, 0.57, 0.58), rough=0.40, metal=1.0, tile=1.0, wa=True, find="ambientCG 'Metal' galvanised"),
    "Barrier_Concrete":    dict(tint=(0.68, 0.67, 0.64), rough=0.80, tile=2.0, wa=True, find="same set as Kerb_Concrete"),
    "GuardRail_Steel":     dict(tint=(0.62, 0.64, 0.65), rough=0.35, metal=1.0, tile=2.0, find="ambientCG 'Metal' galvanised steel"),
    "GuardRail_Post":      dict(tint=(0.58, 0.60, 0.61), rough=0.40, metal=1.0, tile=1.0, wa=True, find="same as GuardRail_Steel"),
    "Rail_Steel":          dict(tint=(0.35, 0.30, 0.27), rough=0.45, metal=1.0, tile=1.0, find="ambientCG 'Metal' rusty steel (rail sides) / polished top"),
    "Rail_Sleeper":        dict(tint=(0.50, 0.49, 0.47), rough=0.90, tile=1.0, wa=True, find="ambientCG 'Concrete' rough (concrete sleepers)"),
    "Wall_Brick":          dict(tint=(0.55, 0.32, 0.25), rough=0.85, tile=2.0, wa=True, find="ambientCG 'Bricks' red"),
    "Wall_Stone":          dict(tint=(0.60, 0.55, 0.47), rough=0.90, tile=2.0, wa=True, find="ambientCG 'Rock' / Poly Haven 'stone wall' (Brisbane tuff)"),
    "Wall_Concrete":       dict(tint=(0.60, 0.59, 0.56), rough=0.85, tile=3.0, wa=True, find="ambientCG 'Concrete'"),
    "Wall_Masonry":        dict(tint=(0.62, 0.58, 0.52), rough=0.85, tile=2.0, wa=True, find="ambientCG 'Bricks' / 'Plaster'"),
    "Wall_Retaining":      dict(tint=(0.55, 0.53, 0.49), rough=0.90, tile=3.0, wa=True, find="ambientCG 'Concrete' / Poly Haven 'retaining wall' or rock-filled gabion"),
    "Fence_Metal":         dict(tint=(0.20, 0.21, 0.22), rough=0.50, metal=0.8, tile=1.0, wa=True, find="black pool fence: no texture needed; or ambientCG 'Metal' painted"),
    "Fence_Timber":        dict(tint=(0.45, 0.35, 0.25), rough=0.85, tile=2.0, find="ambientCG 'Planks' / 'WoodSiding' (paling fence)"),
    "Hedge":               dict(tint=(0.18, 0.28, 0.12), rough=0.90, tile=1.0, wa=True, find="ambientCG 'Hedge' / Fab 'hedge' (better: replace the hedge boxes with foliage later)"),
    "Water_River":         dict(master="Water", tint=(0.10, 0.12, 0.09), rough=0.04, tile=8.0, find="a tiling water normal map (Poly Haven / ambientCG 'water'); the Brisbane River is a muddy olive brown-green"),
    "Water_Pond":          dict(master="Water", tint=(0.08, 0.11, 0.08), rough=0.04, tile=4.0, find="same as Water_River"),
}
# Fallback by prefix for a slot the exporter adds later (first match wins).
PREFIX_DEFAULTS = [
    ("Water_", dict(master="Water", tint=(0.1, 0.12, 0.09), rough=0.04, tile=8.0)),
    ("Bldg_Curtain_Glass", dict(master="Glass", tint=(0.16, 0.2, 0.23), rough=0.05, metal=0.6, tile=3.0)),
    ("Bldg_", dict(tint=(1, 1, 1), rough=0.85, tile=2.0, vt=1.0)),
    ("Roof_", dict(tint=(0.5, 0.5, 0.49), rough=0.8, tile=2.0, vt=1.0)),
    ("Road_", dict(tint=(0.2, 0.2, 0.21), rough=0.85, tile=4.0)),
    ("Walk_", dict(tint=(0.62, 0.61, 0.58), rough=0.8, tile=2.0)),
    ("Path_", dict(tint=(0.6, 0.59, 0.56), rough=0.85, tile=2.0)),
    ("Kerb_", dict(tint=(0.66, 0.65, 0.62), rough=0.75, tile=1.0, wa=True)),
    ("Paint_", dict(tint=(0.85, 0.85, 0.82), rough=0.6, tile=2.0)),
    ("", dict(tint=(0.6, 0.6, 0.6), rough=0.8, tile=2.0, wa=True)),
]


def slot_defaults(slot):
    if slot in SLOT_DEFAULTS:
        d = dict(SLOT_DEFAULTS[slot])
    else:
        d = next(dict(v) for p, v in PREFIX_DEFAULTS if slot.startswith(p))
        d["find"] = "(no specific suggestion: new slot)"
    d.setdefault("master", "Master")
    # building walls (not the curtain glass, coping, soffit) draw windows from their floor UVs
    if re.match(r"^Bldg_[A-Za-z]+_(Wall|Ground)$", slot) and d["master"] == "Master":
        d["master"] = "Facade"
    d.setdefault("metal", 0.0)
    d.setdefault("wa", False)
    d.setdefault("vt", 0.0)
    return d


def mi_name(slot):
    return "MI_" + slot


def mi_path(cfg, slot):
    return cfg.MATERIAL_FOLDER + "/" + mi_name(slot)


# ---------------------------------------------------------------------------------------------------------------
# default textures: tiny PNGs written here and imported, so every texture parameter has a default with the RIGHT
# colour space (a mask texture marked sRGB, or the reverse, is a material compile error)
# ---------------------------------------------------------------------------------------------------------------
def _png(path, rgba, size=4):
    raw = b"".join(b"\x00" + bytes(rgba) * size for _ in range(size))
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


DEFAULT_TEX = {
    # name: (rgba, srgb, compression, sampler)
    "T_GS_White": ((255, 255, 255, 255), True, "TC_DEFAULT", "SAMPLERTYPE_COLOR"),
    "T_GS_FlatNormal": ((128, 128, 255, 255), False, "TC_NORMALMAP", "SAMPLERTYPE_NORMAL"),
    "T_GS_ARM_Default": ((255, 255, 0, 255), False, "TC_MASKS", "SAMPLERTYPE_MASKS"),  # AO 1, rough 1, metal 0
}


def ensure_default_textures(cfg):
    folder = cfg.MATERIAL_FOLDER + "/DefaultTextures"
    G.ensure_dir(folder)
    tmp = tempfile.mkdtemp(prefix="gs_tex_")
    out = {}
    for name, (rgba, srgb_, comp, _) in DEFAULT_TEX.items():
        p = folder + "/" + name
        if not G.asset_exists(p):
            f = os.path.join(tmp, name + ".png")
            _png(f, rgba)
            t = unreal.AssetImportTask()
            G.set_props(t, dict(filename=f, destination_path=folder, destination_name=name, automated=True,
                                replace_existing=True, save=True))
            G.asset_tools().import_asset_tasks([t])
        tex = G.load(p)
        if tex is None:
            raise G.StepFailed("could not import the default texture " + p)
        G.set_props(tex, {"srgb": srgb_, "compression_settings": G.enum_value("TextureCompressionSettings", comp)}, name)
        if comp == "TC_NORMALMAP":
            G.set_props(tex, {"lod_group": G.enum_value("TextureGroup", "TEXTUREGROUP_WORLD_NORMAL_MAP")})
        unreal.EditorAssetLibrary.save_loaded_asset(tex)
        out[name] = tex
    return out


# ---------------------------------------------------------------------------------------------------------------
# graph helpers
# ---------------------------------------------------------------------------------------------------------------
class Graph:
    def __init__(self, mat):
        self.m, self.x, self.y, self.failed = mat, -2400, 0, []

    def node(self, cls_name, x=None, y=None, **props):
        cls = getattr(unreal, cls_name)
        if x is None:
            self.y += 140
            if self.y > 3000:
                self.y, self.x = 0, self.x + 300
        e = MEL.create_material_expression(self.m, cls, x if x is not None else self.x, y if y is not None else self.y)
        for k, v in props.items():
            try:
                e.set_editor_property(k, v)
            except Exception:
                self.failed.append(cls_name + "." + k)
        return e

    def link(self, a, a_out, b, b_in):
        ok = MEL.connect_material_expressions(a, a_out, b, b_in)
        if not ok:
            self.failed.append("link %s.%s -> %s.%s" % (a.get_class().get_name(), a_out, b.get_class().get_name(), b_in))
        return ok

    def out(self, e, out_name, prop):
        ok = MEL.connect_material_property(e, out_name, getattr(unreal.MaterialProperty, prop))
        if not ok:
            self.failed.append("output " + prop)

    # small building blocks ----------------------------------------------------------------------------------
    def scalar(self, name, v, group="GS"):
        return self.node("MaterialExpressionScalarParameter", parameter_name=name, default_value=float(v), group=group)

    def color(self, name, rgb, group="GS"):
        return self.node("MaterialExpressionVectorParameter", parameter_name=name,
                         default_value=unreal.LinearColor(rgb[0], rgb[1], rgb[2], 1.0), group=group)

    def const(self, v):
        return self.node("MaterialExpressionConstant", r=float(v))

    def const3(self, r, g, b):
        return self.node("MaterialExpressionConstant3Vector", constant=unreal.LinearColor(r, g, b, 1.0))

    def bin(self, cls, a, b, a_out="", b_out=""):
        e = self.node(cls)
        self.link(a, a_out, e, "A")
        self.link(b, b_out, e, "B")
        return e

    def mul(self, a, b, a_out="", b_out=""):
        return self.bin("MaterialExpressionMultiply", a, b, a_out, b_out)

    def add(self, a, b, a_out="", b_out=""):
        return self.bin("MaterialExpressionAdd", a, b, a_out, b_out)

    def div(self, a, b, a_out="", b_out=""):
        return self.bin("MaterialExpressionDivide", a, b, a_out, b_out)

    def lerp(self, a, b, alpha, a_out="", b_out="", al_out=""):
        e = self.node("MaterialExpressionLinearInterpolate")
        self.link(a, a_out, e, "A")
        self.link(b, b_out, e, "B")
        self.link(alpha, al_out, e, "Alpha")
        return e

    def mask(self, a, chans, a_out=""):
        e = self.node("MaterialExpressionComponentMask", r="r" in chans, g="g" in chans, b="b" in chans, a="a" in chans)
        self.link(a, a_out, e, "")
        return e

    def tex(self, name, default, sampler, uv):
        e = self.node("MaterialExpressionTextureSampleParameter2D", parameter_name=name, texture=default,
                      sampler_type=G.enum_value("MaterialSamplerType", sampler), group="GS Textures")
        self.link(uv, "", e, "UVs")
        return e

    def switch(self, name, when_true, when_false, default=False):
        e = self.node("MaterialExpressionStaticSwitchParameter", parameter_name=name, default_value=default, group="GS")
        self.link(when_true, "", e, "True")
        self.link(when_false, "", e, "False")
        return e


def _new_material(cfg, name):
    p = cfg.MATERIAL_FOLDER + "/" + name
    if G.asset_exists(p):
        # rebuild the graph from scratch so a changed script never leaves stale nodes behind
        m = G.load(p)
        MEL.delete_all_material_expressions(m)
        return m
    return G.create_asset(name, cfg.MATERIAL_FOLDER, unreal.Material, unreal.MaterialFactoryNew())


def _textured_inputs(g, tx):
    """UV0-in-metres path and a triplanar world-aligned path; returns (baseRGB, normalRGB, armRGB) expressions"""
    tile = g.scalar("TileSizeM", 2.0)
    # UV path: UV0 is metres, so UV / TileSizeM repeats once per tile
    uv0 = g.node("MaterialExpressionTextureCoordinate", coordinate_index=0)
    uv = g.div(uv0, tile)
    # world path: world position (cm) / (TileSizeM * 100), projected on the three axis planes
    wp = g.node("MaterialExpressionWorldPosition")
    wdiv = g.div(wp, g.mul(tile, g.const(100.0)))
    p_xy, p_xz, p_yz = g.mask(wdiv, "rg"), g.mask(wdiv, "rb"), g.mask(wdiv, "gb")
    # blend weights: |N|^sharpness, normalised (N = vertex normal in world space)
    n_abs = g.node("MaterialExpressionAbs")
    g.link(g.node("MaterialExpressionVertexNormalWS"), "", n_abs, "")
    pw = g.node("MaterialExpressionPower")
    g.link(n_abs, "", pw, "Base")
    g.link(g.scalar("ProjectionSharpness", 4.0), "", pw, "Exp")
    dot = g.node("MaterialExpressionDotProduct")
    g.link(pw, "", dot, "A")
    g.link(g.const3(1, 1, 1), "", dot, "B")
    w = g.div(pw, dot)
    wx, wy, wz = g.mask(w, "r"), g.mask(w, "g"), g.mask(w, "b")

    outs = []
    for pname, deft, sampler in (("BaseColorMap", tx["T_GS_White"], "SAMPLERTYPE_COLOR"),
                                 ("NormalMap", tx["T_GS_FlatNormal"], "SAMPLERTYPE_NORMAL"),
                                 ("ARMMap", tx["T_GS_ARM_Default"], "SAMPLERTYPE_MASKS")):
        # the same parameter name on several sample nodes = one parameter in the instances (one value feeds all)
        s_uv = g.tex(pname, deft, sampler, uv)
        s_x, s_y, s_z = g.tex(pname, deft, sampler, p_yz), g.tex(pname, deft, sampler, p_xz), g.tex(pname, deft, sampler, p_xy)
        tri = g.add(g.add(g.mul(g.mask(s_x, "rgb"), wx), g.mul(g.mask(s_y, "rgb"), wy)), g.mul(g.mask(s_z, "rgb"), wz))
        outs.append(g.switch("WorldAligned", tri, g.mask(s_uv, "rgb")))
    return outs


def build_master(cfg, tx):
    return _build_opaque(cfg, tx, "M_GS_Master", facade=False)


def build_facade(cfg, tx):
    """M_GS_Facade: M_GS_Master plus WINDOWS drawn from the building UVs the exporter writes (Bldg_*_Wall / _Ground):
    UV0 = metres (U along the wall, V up from the floor datum), UV1 = (ground-floor height f0, floor pitch). Floor k
    starts at V = f0 + (k-1) * pitch, so a window band per floor lands on the real floors; the ground floor gets a
    shopfront band. Its own master on purpose: if a pin name is wrong in this engine version only the building walls
    fall back to M_GS_Master (run() does that), roads and kerbs are never affected."""
    return _build_opaque(cfg, tx, "M_GS_Facade", facade=True)


# HLSL of the window mask (a Custom node: one node instead of ~40 maths nodes whose pin names vary between versions).
# Returns 1 on glass, 0 on wall. Inputs: UV0, UV1 (float2), ModuleW (bay width m), WinW (glass share of a bay),
# WinH (glass share of a floor), GroundGlass (0..1: shopfront glazing).
FACADE_HLSL = r"""
float u = UV0.x, v = UV0.y;
float f0 = max(UV1.x, 0.1), pitch = max(UV1.y, 2.4);
if (v < 0.0) return 0.0;
if (v < f0) {
    float gv = v / f0, gu = frac(u / max(ModuleW * 2.0, 0.5));
    return (gv > 0.06 && gv < 0.82 && gu > 0.04 && gu < 0.96) ? GroundGlass : 0.0;
}
float fv = frac((v - f0) / pitch), fu = frac(u / max(ModuleW, 0.5));
float hu = (1.0 - WinW) * 0.5, lo = (1.0 - WinH) * 0.55;
return step(hu, fu) * step(fu, 1.0 - hu) * step(lo, fv) * step(fv, lo + WinH);
"""


def _custom(g, code, desc, inputs):
    """a Custom (HLSL) expression returning one float, with named inputs"""
    c = g.node("MaterialExpressionCustom", code=code, description=desc,
               output_type=G.enum_value("CustomMaterialOutputType", "CMOT_FLOAT1"))
    try:
        c.set_editor_property("inputs", [unreal.CustomInput(input_name=n) for n in inputs])
    except Exception:
        g.failed.append("Custom.inputs")
    return c


def _window_mask(g):
    c = _custom(g, FACADE_HLSL, "GS window mask", ("UV0", "UV1", "ModuleW", "WinW", "WinH", "GroundGlass"))
    g.link(g.mask(g.node("MaterialExpressionTextureCoordinate", coordinate_index=0), "rg"), "", c, "UV0")
    g.link(g.mask(g.node("MaterialExpressionTextureCoordinate", coordinate_index=1), "rg"), "", c, "UV1")
    g.link(g.scalar("WindowModuleM", 1.8, group="Windows"), "", c, "ModuleW")
    g.link(g.scalar("WindowWidthShare", 0.62, group="Windows"), "", c, "WinW")
    g.link(g.scalar("WindowHeightShare", 0.5, group="Windows"), "", c, "WinH")
    g.link(g.scalar("GroundGlazing", 1.0, group="Windows"), "", c, "GroundGlass")
    return c


def _build_opaque(cfg, tx, name, facade):
    m = _new_material(cfg, name)
    g = Graph(m)
    base, nrm, arm = _textured_inputs(g, tx)
    # colour: texture x lerp(BaseTint, vertex colour, VertexTintAmount)
    vcol = g.node("MaterialExpressionVertexColor")
    vc = g.mask(vcol, "rgb")
    tint = g.lerp(g.color("BaseTint", (1, 1, 1)), vc, g.scalar("VertexTintAmount", 0.0), "", "", "")
    col = g.mul(g.mul(base, tint), g.scalar("Brightness", 1.0))
    rough = g.mul(g.mask(arm, "g"), g.scalar("RoughnessScale", 0.8))
    # metal from the map's B channel, or (MetalFromMap off: a roughness-only texture set) the constant MetallicScale
    metal_s = g.scalar("MetallicScale", 0.0)
    metal = g.switch("MetalFromMap", g.mul(g.mask(arm, "b"), metal_s), metal_s, default=True)
    if facade:
        win = _window_mask(g)
        col = g.lerp(col, g.color("WindowGlassColor", srgb(0.05, 0.06, 0.07), group="Windows"), win)
        rough = g.lerp(rough, g.scalar("WindowRoughness", 0.05, group="Windows"), win)
        metal = g.lerp(metal, g.const(0.0), win)
        # night windows: a building is lit when its per-building random (COLOR_0.a) is under LitFraction
        # (a second Custom node instead of an If node, whose pin names differ between versions)
        lit = _custom(g, "return Rand < LitFraction ? 1.0 : 0.0;", "GS lit building", ("Rand", "LitFraction"))
        g.link(g.mask(vcol, "a"), "", lit, "Rand")
        g.link(g.scalar("LitFraction", 0.45, group="Windows"), "", lit, "LitFraction")
        em = g.mul(g.mul(win, lit), g.mul(g.color("WindowLightColor", (1.0, 0.78, 0.5), group="Windows"), g.scalar("WindowEmissive", 0.0, group="Windows")))
        g.out(em, "", "MP_EMISSIVE_COLOR")
    g.out(col, "", "MP_BASE_COLOR")
    g.out(rough, "", "MP_ROUGHNESS")
    g.out(metal, "", "MP_METALLIC")
    g.out(g.lerp(g.const(1.0), g.mask(arm, "r"), g.scalar("AOStrength", 1.0)), "", "MP_AMBIENT_OCCLUSION")
    g.out(g.lerp(g.const3(0, 0, 1), nrm, g.scalar("NormalStrength", 1.0)), "", "MP_NORMAL")
    G.set_props(m, {"used_with_nanite": True, "used_with_instanced_static_meshes": True}, name)
    return _finish(m, g)


def build_glass(cfg, tx):
    m = _new_material(cfg, "M_GS_Glass")
    g = Graph(m)
    base, nrm, arm = _textured_inputs(g, tx)
    vc = g.mask(g.node("MaterialExpressionVertexColor"), "rgb")
    tint = g.lerp(g.color("BaseTint", (0.03, 0.04, 0.05)), vc, g.scalar("VertexTintAmount", 0.3))
    g.out(g.mul(base, tint), "", "MP_BASE_COLOR")
    g.out(g.mul(g.mask(arm, "g"), g.scalar("RoughnessScale", 0.05)), "", "MP_ROUGHNESS")
    g.out(g.scalar("MetallicScale", 0.6), "", "MP_METALLIC")
    g.out(g.scalar("Specular", 1.0), "", "MP_SPECULAR")
    g.out(g.mul(g.color("EmissiveColor", (1.0, 0.85, 0.6)), g.scalar("EmissiveStrength", 0.0)), "", "MP_EMISSIVE_COLOR")
    g.out(g.lerp(g.const3(0, 0, 1), nrm, g.scalar("NormalStrength", 1.0)), "", "MP_NORMAL")
    G.set_props(m, {"used_with_nanite": True}, "M_GS_Glass")
    return _finish(m, g)


def build_water(cfg, tx):
    m = _new_material(cfg, "M_GS_Water")
    g = Graph(m)
    sm = G.enum_value("MaterialShadingModel", "MSM_SINGLE_LAYER_WATER")
    if sm is None or G.set_props(m, {"shading_model": sm}):
        G.warn("Single Layer Water shading model not available: M_GS_Water is a plain glossy opaque surface")
    # two copies of the normal map panning in different directions = moving ripples
    tile = g.scalar("TileSizeM", 8.0)
    wp = g.node("MaterialExpressionWorldPosition")
    uvw = g.div(g.mask(wp, "rg"), g.mul(tile, g.const(100.0)))
    t = g.node("MaterialExpressionTime")
    speed = g.scalar("RippleSpeed", 0.02)
    off1 = g.mul(g.mul(t, speed), g.const3(1.0, 0.3, 0.0))
    off2 = g.mul(g.mul(t, speed), g.const3(-0.4, 0.9, 0.0))
    n1 = g.tex("NormalMap", tx["T_GS_FlatNormal"], "SAMPLERTYPE_NORMAL", g.add(uvw, g.mask(off1, "rg")))
    n2 = g.tex("NormalMap", tx["T_GS_FlatNormal"], "SAMPLERTYPE_NORMAL", g.add(g.mul(uvw, g.const(0.63)), g.mask(off2, "rg")))
    n = g.add(g.mask(n1, "rgb"), g.mask(n2, "rgb"))
    g.out(g.lerp(g.const3(0, 0, 1), n, g.scalar("NormalStrength", 0.5)), "", "MP_NORMAL")
    g.out(g.color("BaseTint", srgb(0.1, 0.12, 0.09)), "", "MP_BASE_COLOR")
    g.out(g.scalar("RoughnessScale", 0.04), "", "MP_ROUGHNESS")
    return _finish(m, g)


def _finish(m, g):
    try:
        MEL.layout_material_expressions(m)
    except Exception:
        pass
    MEL.recompile_material(m)
    unreal.EditorAssetLibrary.save_loaded_asset(m)
    if g.failed:
        G.warn(m.get_name() + ": these graph steps failed (open the material to check it compiles): " + "; ".join(g.failed[:20]))
    return m, g.failed


# ---------------------------------------------------------------------------------------------------------------
# instances
# ---------------------------------------------------------------------------------------------------------------
def _mi_scalar(mi, k, v):
    MEL.set_material_instance_scalar_parameter_value(mi, k, float(v))


def _mi_color(mi, k, rgb):
    MEL.set_material_instance_vector_parameter_value(mi, k, unreal.LinearColor(rgb[0], rgb[1], rgb[2], 1.0))


def _mi_switch(mi, k, v):
    f = getattr(MEL, "set_material_instance_static_switch_parameter_value", None)
    if f is None:
        return False
    try:
        f(mi, k, bool(v))
        return True
    except Exception:
        return False


def make_instance(cfg, slot, parents):
    d = slot_defaults(slot)
    parent = parents[d["master"]]
    existed = G.asset_exists(mi_path(cfg, slot))
    mi = G.create_asset(mi_name(slot), cfg.MATERIAL_FOLDER, unreal.MaterialInstanceConstant,
                        unreal.MaterialInstanceConstantFactoryNew())
    MEL.set_material_instance_parent(mi, parent)
    if existed and not getattr(cfg, "RESET_MATERIAL_INSTANCES", False):
        # keep what the user tuned by hand (TileSizeM, tint ...); RESET_MATERIAL_INSTANCES = True re-applies defaults
        MEL.update_material_instance(mi)
        return mi
    _mi_color(mi, "BaseTint", srgb(*d["tint"]))
    _mi_scalar(mi, "RoughnessScale", d["rough"])
    _mi_scalar(mi, "MetallicScale", d["metal"])
    _mi_scalar(mi, "TileSizeM", d["tile"])
    if d["master"] != "Water":
        _mi_scalar(mi, "VertexTintAmount", d["vt"])
    if d["master"] == "Master" and d["wa"]:
        if not _mi_switch(mi, "WorldAligned", True):
            G.warn(slot + ": could not set the WorldAligned switch from Python; tick it by hand in " + mi_name(slot))
    MEL.update_material_instance(mi)
    unreal.EditorAssetLibrary.save_loaded_asset(mi)
    return mi


def slots_from_manifest(cfg):
    man = G.read_json(G.out_path(cfg, "meshes", "manifest.json"), required=False)
    if not man:
        G.warn("no out/meshes/manifest.json: creating instances for the built-in slot list only")
        return sorted(SLOT_DEFAULTS)
    slots = set(man.get("slots") or [])
    for f in man.get("files", []):
        slots.update(f.get("slots") or [])
    return sorted(slots)


# ---------------------------------------------------------------------------------------------------------------
# downloaded texture sets -> instances
# ---------------------------------------------------------------------------------------------------------------
_KIND = [
    ("normal", re.compile(r"(nor(mal)?(_?gl|_?dx)?|_n)$", re.I)),
    ("arm", re.compile(r"(_arm|_orm)$", re.I)),
    ("rough", re.compile(r"(rough(ness)?)$", re.I)),
    ("ao", re.compile(r"(_ao|ambientocclusion|occlusion)$", re.I)),
    ("base", re.compile(r"(diff(use)?|col(or|our)?|basecolor|albedo|_d)$", re.I)),
]


def _classify(name):
    stem = re.sub(r"_\d+k$", "", name, flags=re.I)        # Poly Haven names end in _2k / _4k
    for kind, rx in _KIND:
        if rx.search(stem):
            return kind
    return None


def find_texture_set(cfg, folder):
    path = cfg.TEXTURE_FOLDER + "/" + folder
    found = {}
    for a in unreal.EditorAssetLibrary.list_assets(path, recursive=True, include_folder=False):
        obj = G.load(a)
        if not isinstance(obj, unreal.Texture2D):
            continue
        k = _classify(obj.get_name())
        if k and k not in found:
            found[k] = obj
    return found


def prepare_texture(tex, kind):
    """colour space and compression by role; OpenGL normal maps (Poly Haven _nor_gl, ambientCG NormalGL) need
    their green channel flipped for UE's DirectX convention"""
    n = tex.get_name().lower()
    if kind == "normal":
        G.set_props(tex, {"srgb": False, "compression_settings": G.enum_value("TextureCompressionSettings", "TC_NORMALMAP"),
                          "flip_green_channel": ("gl" in n and "dx" not in n)})
    elif kind in ("arm", "rough", "ao"):
        G.set_props(tex, {"srgb": False, "compression_settings": G.enum_value("TextureCompressionSettings", "TC_MASKS")})
    else:
        G.set_props(tex, {"srgb": True})
    unreal.EditorAssetLibrary.save_loaded_asset(tex)


def apply_texture_sets(cfg=None):
    cfg = cfg or G.config()
    if not cfg.TEXTURE_SETS:
        G.log("TEXTURE_SETS is empty in ue_config.py: slots keep their flat default colours")
        return {}
    done = {}
    for slot in slots_from_manifest(cfg):
        folder = cfg.TEXTURE_SETS.get(slot)
        if folder is None:
            for k, v in cfg.TEXTURE_SETS.items():
                if k.endswith("*") and slot.startswith(k[:-1]):
                    folder = v
                    break
        if folder is None:
            continue
        mi = G.load(mi_path(cfg, slot))
        ts = find_texture_set(cfg, folder)
        if not mi or "base" not in ts:
            G.warn("%s: no instance or no base colour texture found in %s/%s" % (slot, cfg.TEXTURE_FOLDER, folder))
            continue
        for k, t in ts.items():
            prepare_texture(t, k)
        MEL.set_material_instance_texture_parameter_value(mi, "BaseColorMap", ts["base"])
        if "normal" in ts:
            MEL.set_material_instance_texture_parameter_value(mi, "NormalMap", ts["normal"])
        d = slot_defaults(slot)
        if "arm" in ts:
            MEL.set_material_instance_texture_parameter_value(mi, "ARMMap", ts["arm"])
            _mi_scalar(mi, "RoughnessScale", 1.0)
            _mi_scalar(mi, "MetallicScale", 1.0 if d["metal"] > 0.5 else 0.0)
        elif "rough" in ts:
            # a greyscale roughness map has the same value in R, G, B: use G as roughness, AO off, and metal from the
            # slot's constant instead of the map (MetalFromMap off), or metal slots would get metallic = roughness
            MEL.set_material_instance_texture_parameter_value(mi, "ARMMap", ts["rough"])
            _mi_scalar(mi, "RoughnessScale", 1.0)
            _mi_scalar(mi, "AOStrength", 0.0)
            _mi_scalar(mi, "MetallicScale", d["metal"])
            if not _mi_switch(mi, "MetalFromMap", False):
                G.warn(slot + ": untick the MetalFromMap switch by hand in " + mi_name(slot) + " (roughness-only texture set)")
        # textured: let the texture's own colour show (buildings keep their per-building vertex tint)
        if d["vt"] < 0.5:
            _mi_color(mi, "BaseTint", (1, 1, 1))
        MEL.update_material_instance(mi)
        unreal.EditorAssetLibrary.save_loaded_asset(mi)
        done[slot] = folder
    G.log("texture sets applied to", len(done), "slots")
    return done


# ---------------------------------------------------------------------------------------------------------------
# assignment: mesh slot name -> MI_<slot>
# ---------------------------------------------------------------------------------------------------------------
_SUFFIX = re.compile(r"(_\d+|\.\d+|_mat|_material)$", re.I)


def slot_of(static_material):
    for prop in ("material_slot_name", "imported_material_slot_name"):
        try:
            n = str(static_material.get_editor_property(prop))
            if n and n != "None":
                return n
        except Exception:
            pass
    return ""


def resolve_slot(name, known):
    """exact slot name, else the name with a numeric / _Mat suffix stripped (importers add those), else None"""
    if name in known:
        return name
    n = name
    for _ in range(3):
        n2 = _SUFFIX.sub("", n)
        if n2 in known:
            return n2
        if n2 == n:
            break
        n = n2
    for k in known:   # last resort: an importer prefix such as MI_ or M_
        if name.endswith(k):
            return k
    return None


def assign_slots(mesh, cfg, cache, known):
    """set each material slot of a static mesh to MI_<slot>; returns (assigned, unknown slot names).
    All slots are written back in ONE set_editor_property("static_materials"): UStaticMesh::SetMaterial per slot runs
    the editor's change notification each time, which can rebuild the mesh (Nanite too) once per slot."""
    mats = list(mesh.get_editor_property("static_materials"))
    n_ok, unknown, per_slot = 0, [], []
    for i, sm in enumerate(mats):
        slot = resolve_slot(slot_of(sm), known)
        if slot is None:
            unknown.append(slot_of(sm))
            continue
        mi = cache.get(slot)
        if mi is None:
            mi = cache[slot] = G.load(mi_path(cfg, slot))
        if mi is None:
            unknown.append(slot)
            continue
        try:
            sm.set_editor_property("material_interface", mi)
            mats[i] = sm
        except Exception:
            per_slot.append((i, mi))
        n_ok += 1
    try:
        mesh.set_editor_property("static_materials", mats)
    except Exception:
        per_slot = [(i, cache.get(resolve_slot(slot_of(sm), known))) for i, sm in enumerate(mats) if resolve_slot(slot_of(sm), known)]
    for i, mi in per_slot:
        if mi is not None:
            mesh.set_material(i, mi)
    return n_ok, unknown


# ---------------------------------------------------------------------------------------------------------------
def run(cfg=None):
    cfg = cfg or G.config()
    G.ensure_dir(cfg.MATERIAL_FOLDER)
    tx = ensure_default_textures(cfg)
    report = {"masters": {}, "instances": [], "slotsWithoutSuggestion": []}
    parents = {}
    for key, fn in (("Master", build_master), ("Facade", build_facade), ("Glass", build_glass), ("Water", build_water)):
        m, failed = fn(cfg, tx)
        parents[key] = m
        report["masters"][m.get_name()] = {"failedSteps": failed}
    if not getattr(cfg, "USE_FACADE_MATERIAL", True):
        parents["Facade"] = parents["Master"]
        report["facadeFallback"] = "USE_FACADE_MATERIAL = False"
    elif report["masters"]["M_GS_Facade"]["failedSteps"]:
        # (an untested graph: never let it take the building walls down; they keep plain M_GS_Master looks)
        G.warn("M_GS_Facade had failed steps; building walls use M_GS_Master (no windows). Open M_GS_Facade to fix it.")
        parents["Facade"] = parents["Master"]
        report["facadeFallback"] = True
    slots = slots_from_manifest(cfg)
    with G.Progress(len(slots), "Grammar Streets: material instances") as p:
        for s in slots:
            p.step(s)
            make_instance(cfg, s, parents)
            report["instances"].append(mi_name(s))
            if s not in SLOT_DEFAULTS:
                report["slotsWithoutSuggestion"].append(s)
    report["textureSets"] = apply_texture_sets(cfg)
    G.write_report("materials.json", report)
    G.log("materials: %d instances, masters %s" % (len(slots), ", ".join(report["masters"])))
    return report


def write_texture_guide(path):
    """Markdown table of the slots and what to download for each (used to generate docs/unreal/MATERIALS.md)."""
    rows = ["| Slot | Master | Default colour (sRGB) | Rough | Tile m | Where to find a texture |", "|---|---|---|---|---|---|"]
    for s in sorted(SLOT_DEFAULTS):
        d = slot_defaults(s)
        rows.append("| %s | M_GS_%s | %s | %.2f | %.1f | %s |" % (s, d["master"], "%.2f %.2f %.2f" % tuple(d["tint"]), d["rough"], d["tile"], d.get("find", "")))
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(rows) + "\n")


if __name__ == "__main__":
    run()
