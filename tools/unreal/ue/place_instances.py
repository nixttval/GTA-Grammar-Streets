# Grammar Streets -> UE5: trees, street furniture, lamps, signals, signs and bus stops as instanced meshes.
#
# Input: <OUT_DIR>/placements/instances/<AssetKey>.json = {asset, fields, count, instances: [[X, Y, Z, yawDeg,
# scale, cell], ...]} in UE space already (cm, X east, Y south, Z up; yaw clockwise from above, 0 = facing +X east).
# Asset convention (placements/manifest.json "assets"): pivot at the base centre, FRONT facing +X, real size in cm.
#
# Per 256 m cell: one actor "GS_Props_c<ix>_<iz>" (Outliner GrammarStreets/Props) carrying one
# HierarchicalInstancedStaticMeshComponent per (asset key, mesh part). HISM = one draw call per mesh per cell, with
# per-instance culling and LOD, which is what World Partition streams best. Cell ids are parsed to integers: the
# placement files write 'c3_9', the mesh chunks 'c03_09'; both mean the same cell.
#
# Meshes: ue_config.ASSET_MAP (key or 'Prefix*' -> your StaticMesh). Until you map a key, a grey stand-in made of
# Engine basic shapes is used, sized like the real thing (PLACEHOLDERS below: a trunk and a crown for trees, a
# pole and a head for signals ...). Engine basic shapes are 100 cm with the pivot at their CENTRE, so each part
# carries its own size and offset; your real assets use their own pivot (base centre) and no offset.
#
# Re-running replaces the GS_Props actors (tag GS_Auto + GS_Props) and nothing else.
import math
import os

import unreal

try:
    import gs_common as G
except ImportError:
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import gs_common as G

TAG = "GS_Props"
SHAPES = {"cube": "/Engine/BasicShapes/Cube", "cyl": "/Engine/BasicShapes/Cylinder", "sphere": "/Engine/BasicShapes/Sphere",
          "cone": "/Engine/BasicShapes/Cone"}

# Placeholder parts: (shape, (size X, Y, Z) cm, (offset X, Y, Z) cm of the part's CENTRE from the asset pivot at
# its base, in the asset frame: +X = front). Exact key first, then the longest matching prefix ending in '*'.
P = lambda shape, size, off=None: (shape, size, off if off is not None else (0, 0, size[2] / 2.0))
PLACEHOLDERS = {
    "Lamp_Major": [P("cyl", (22, 22, 840)), P("cube", (260, 12, 12), (130, 0, 830))],
    "Lamp_Minor": [P("cyl", (16, 16, 600)), P("cube", (150, 10, 10), (75, 0, 595))],
    "Lamp_PowerPole": [P("cyl", (30, 30, 1100)), P("cube", (150, 10, 10), (75, 0, 900))],
    "Signal_Post": [P("cyl", (14, 14, 450)), P("cube", (30, 35, 100), (15, 0, 380))],
    "Signal_MastArmPost": [P("cyl", (28, 28, 650)), P("cube", (600, 16, 16), (300, 0, 620))],
    "Sign_StreetNamePost": [P("cyl", (7, 7, 305)), P("cube", (90, 2, 18), (0, 0, 290))],
    "Sign_*": [P("cyl", (7, 7, 240)), P("cube", (3, 60, 60), (4, 0, 210))],
    "BusStop_Pole": [P("cyl", (10, 10, 260)), P("cube", (4, 40, 60), (0, 0, 220))],
    "BusStop_Shelter": [P("cube", (150, 400, 10), (0, 0, 255)), P("cube", (10, 400, 250), (-70, 0, 125))],
    "Prop_Bench": [P("cube", (60, 180, 45))],
    "Prop_Bin": [P("cyl", (55, 55, 95))],
    "Prop_RecyclingBin": [P("cyl", (55, 55, 95))],
    "Prop_PostBox": [P("cube", (50, 50, 130))],
    "Prop_Bollard": [P("cyl", (15, 15, 100))],
    "Prop_HydrantMarker": [P("cube", (4, 10, 100))],
    "Prop_PayPhone": [P("cube", (60, 60, 210))],
    "Prop_Bubbler": [P("cyl", (40, 40, 90))],
    "Prop_BikeRack": [P("cube", (10, 180, 80))],
    "Prop_VendingMachine": [P("cube", (80, 100, 190))],
    "Prop_PicnicTable": [P("cube", (180, 180, 75))],
    "Prop_BBQ": [P("cube", (80, 120, 90))],
    "Prop_InfoBoard": [P("cube", (10, 150, 200))],
    "Prop_UtilityCabinet": [P("cube", (40, 90, 140))],
    "Prop_CCTVPole": [P("cyl", (20, 20, 600))],
    "Prop_Fountain": [P("cyl", (300, 300, 80))],
    "Prop_Shelter": [P("cube", (300, 400, 10), (0, 0, 275)), P("cyl", (15, 15, 270), (0, 0, 135))],
    "Prop_EmergencyPhone": [P("cube", (30, 30, 150))],
    "Prop_Defibrillator": [P("cube", (20, 40, 60), (0, 0, 130))],
    "Prop_EVCharger": [P("cube", (40, 60, 160))],
    "Prop_AdPillar": [P("cyl", (120, 120, 300))],
    "Prop_StreetClock": [P("cyl", (20, 20, 400)), P("cyl", (60, 60, 60), (0, 0, 400))],
    "Prop_Flagpole": [P("cyl", (10, 10, 800))],
    "Prop_PowerPole": [P("cyl", (30, 30, 1100))],
    "Prop_Gate": [P("cube", (5, 300, 150))],
    "Prop_ToiletBlock": [P("cube", (400, 600, 300))],
    "Decal_Manhole": [P("cyl", (60, 60, 2))],
    "*": [P("cube", (50, 50, 100))],
}
NO_COLLISION = ("Decal_",)
NEVER_CULL = ("Tree_", "Lamp_", "Signal_", "BusStop_Shelter", "Prop_ToiletBlock", "Prop_Shelter")


def tree_parts(h_m, crown_m):
    # trunk to 40% of the height, crown an ellipsoid over the top 55%
    h, c = h_m * 100.0, crown_m * 100.0
    return [P("cyl", (max(25.0, h * 0.03), max(25.0, h * 0.03), h * 0.45)), P("sphere", (c, c, h * 0.55), (0, 0, h * 0.70))]


def lookup(table, key):
    if key in table:
        return table[key]
    best = None
    for k in table:
        if k.endswith("*") and key.startswith(k[:-1]) and (best is None or len(k) > len(best)):
            best = k
    return table.get(best) if best else None


def parts_for(cfg, key, man):
    """[(mesh, size scale vector or None, offset cm)] for an asset key: the mapped real mesh, else placeholders"""
    real = lookup(cfg.ASSET_MAP, key)
    if real:
        m = G.load(real)
        if isinstance(m, unreal.StaticMesh):
            return [(m, None, (0, 0, 0))], "mapped"
        G.warn("ASSET_MAP[%s] = %s is not a StaticMesh; using the placeholder" % (key, real))
    if key.startswith("Tree_"):
        info = (man.get("assets", {}).get("trees", {}) or {}).get(key, {})
        spec = tree_parts(info.get("nominalHeightM", 12), info.get("typicalCrownM", 9))
    else:
        spec = lookup(PLACEHOLDERS, key) or PLACEHOLDERS["*"]
    out = []
    for shape, size, off in spec:
        out.append((G.load(SHAPES[shape]), (size[0] / 100.0, size[1] / 100.0, size[2] / 100.0), off))
    return out, "placeholder"


def transforms(rows, size, off, yaw_offset):
    """instance rows -> world transforms for one mesh part (yaw only; uniform instance scale)"""
    out = []
    for X, Y, Z, yaw, s, _cell in rows:
        yaw = float(yaw) + yaw_offset
        a = math.radians(yaw)
        ca, sa = math.cos(a), math.sin(a)
        ox, oy, oz = off[0] * s, off[1] * s, off[2] * s
        # UE yaw turns +X toward +Y: the part's offset rotates with the asset
        loc = G.vec(X + ox * ca - oy * sa, Y + ox * sa + oy * ca, Z + oz)
        sc = G.vec(s * size[0], s * size[1], s * size[2]) if size else G.vec(s, s, s)
        out.append(unreal.Transform(location=loc, rotation=G.rot(yaw=yaw), scale=sc))
    return out


def load_instances(cfg):
    d = G.out_path(cfg, "placements", "instances")
    if not os.path.isdir(d):
        raise G.StepFailed("missing folder " + d + " (run tools/unreal/export-placements.mjs and copy out/placements)")
    files = {}
    for fn in sorted(os.listdir(d)):
        if fn.endswith(".json"):
            j = G.read_json(os.path.join(d, fn))
            files[j["asset"]] = j["instances"]
    return files


def add_hism(cfg, actor, key, part_idx, mesh, xf):
    cls = getattr(unreal, "HierarchicalInstancedStaticMeshComponent", None) or unreal.InstancedStaticMeshComponent
    comp = G.add_component(actor, cls, "%s_%d" % (key, part_idx))
    if comp is None:
        return None
    comp.set_editor_property("static_mesh", mesh)
    try:
        comp.set_editor_property("mobility", unreal.ComponentMobility.STATIC)
    except Exception:
        pass
    try:
        comp.add_instances(xf, False, True)       # (transforms, return indices, world space)
    except Exception:
        for t in xf:
            comp.add_instance(t, True)
    if comp.get_instance_count() != len(xf):
        G.warn("%s: %d instances requested, %d present" % (key, len(xf), comp.get_instance_count()))
    no_coll = key.startswith(NO_COLLISION) or not cfg.INSTANCE_COLLISION
    comp.set_collision_profile_name("NoCollision" if no_coll else "BlockAll")
    if cfg.SMALL_PROP_CULL_CM and not key.startswith(NEVER_CULL):
        try:
            comp.set_cull_distances(int(cfg.SMALL_PROP_CULL_CM * 0.8), int(cfg.SMALL_PROP_CULL_CM))
        except Exception:
            pass
    return comp


def run(cfg=None):
    cfg = cfg or G.config()
    man = G.read_json(G.out_path(cfg, "placements", "manifest.json"), required=False) or {}
    cells_info = man.get("cells") or {"size_m": 256, "x0": -1280, "z0": -2048}
    data = load_instances(cfg)
    # group: cell -> key -> rows
    by_cell, total = {}, 0
    for key, rows in data.items():
        for r in rows:
            by_cell.setdefault(G.parse_cell(r[5]), {}).setdefault(key, []).append(r)
            total += 1
    G.log("placements: %d instances of %d asset keys in %d cells" % (total, len(data), len(by_cell)))
    removed = G.remove_tagged(cfg, TAG)
    parts_cache, report = {}, {"instances": total, "keys": {}, "cells": len(by_cell), "components": 0,
                               "fallbackActors": 0, "removedOldActors": removed}
    fallback = False
    with G.Progress(len(by_cell), "Grammar Streets: placing %d props" % total) as p:
        for (ix, iz), keys in sorted(by_cell.items()):
            p.step("cell c%d_%d" % (ix, iz))
            if p.cancelled():
                break
            corner = G.to_ue(cells_info["x0"] + ix * cells_info["size_m"], 0, cells_info["z0"] + iz * cells_info["size_m"])
            holder = G.spawn_actor(unreal.StaticMeshActor, G.vec(*corner))
            G.tag_actor(holder, cfg, TAG, folder="Props", label="GS_Props_" + G.cell_name(ix, iz))
            for key, rows in sorted(keys.items()):
                if key not in parts_cache:
                    parts_cache[key] = parts_for(cfg, key, man)
                    report["keys"][key] = {"source": parts_cache[key][1], "count": len(data[key])}
                parts, _ = parts_cache[key]
                yaw_off = float(cfg.ASSET_YAW_OFFSET.get(key, 0.0))
                for k, (mesh, size, off) in enumerate(parts):
                    xf = transforms(rows, size, off, yaw_off)
                    comp = None if fallback else add_hism(cfg, holder, key, k, mesh, xf)
                    if comp is None:
                        if not cfg.ALLOW_PER_INSTANCE_FALLBACK:
                            G.write_report("place_instances.json", report)
                            raise G.StepFailed("instanced components cannot be added from Python in this engine build. "
                                               "Set ALLOW_PER_INSTANCE_FALLBACK = True in ue_config.py to place one actor "
                                               "per prop instead (slower editor), see SETUP.md troubleshooting")
                        if not fallback:
                            G.warn("instanced components cannot be added from Python: one StaticMeshActor per instance")
                            fallback = True
                        if report["fallbackActors"] + len(xf) > cfg.MAX_FALLBACK_ACTORS:
                            raise G.StepFailed("MAX_FALLBACK_ACTORS (%d) reached; map fewer assets or raise the cap" % cfg.MAX_FALLBACK_ACTORS)
                        report["fallbackActors"] += spawn_actors(cfg, key, mesh, xf, ix, iz)
                    else:
                        report["components"] += 1
    G.write_report("place_instances.json", report)
    G.log("placements: %(components)d instanced components, %(fallbackActors)d fallback actors" % report)
    return report


def spawn_actors(cfg, key, mesh, xf, ix, iz):
    n = 0
    for t in xf:
        a = G.spawn_actor(unreal.StaticMeshActor, t.translation, t.rotation.rotator())
        a.set_actor_scale3d(t.scale3d)
        a.get_editor_property("static_mesh_component").set_static_mesh(mesh)
        G.tag_actor(a, cfg, TAG, folder="Props/" + G.cell_name(ix, iz))
        n += 1
    return n


if __name__ == "__main__":
    run()
