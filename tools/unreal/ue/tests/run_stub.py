# Dry-run the UE editor scripts against tools/unreal/out with a fake `unreal` module (tests/stub_unreal.py).
#
#   python3 tools/unreal/ue/tests/run_stub.py [--out DIR] [--placements DIR]
#
# Checks: every manifest file is imported once and placed at its corner; every slot has an instance and every mesh
# slot resolves; the axis check accepts the expected importer, corrects a 90-degree one and refuses a mirrored one;
# every placement instance lands in an instanced component of its cell; material graphs only use pins that exist
# on those expression classes; the landscape helper moves a landscape to the stored corner; Cesium gets the clip
# rectangle. It does NOT prove the real UE API behaves like the stub (see the report's "modelledCalls").
import json
import math
import os
import shutil
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
UE_DIR = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, UE_DIR)


def arg(k, d):
    return sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d


OUT = os.path.abspath(arg("--out", os.path.join(UE_DIR, "..", "out")))
PLACE = arg("--placements", os.path.join(OUT, "placements"))


def fresh(mode):
    import stub_unreal as S
    import importlib
    importlib.reload(S)
    tmp = tempfile.mkdtemp(prefix="gs_stub_")
    out = os.path.join(tmp, "out")
    os.makedirs(out)
    for part, src in (("meshes", os.path.join(OUT, "meshes")), ("terrain", os.path.join(OUT, "terrain")), ("placements", PLACE)):
        if os.path.isdir(src):
            os.symlink(src, os.path.join(out, part))
    os.environ["GS_OUT_DIR"] = out
    S.install(os.path.join(tmp, "Saved"), mode)
    for m in ("gs_common", "ue_config", "materials", "import_meshes", "place_instances", "landscape", "cesium_setup", "game_setup", "build_all"):
        sys.modules.pop(m, None)
    return S, tmp


def ok(c, msg):
    print(("ok   " if c else "FAIL ") + msg)
    if not c:
        global FAILS
        FAILS += 1


FAILS = 0


def main():
    S, tmp = fresh("identity")
    import build_all
    res = build_all.main([])
    print(json.dumps(res, indent=1))
    saved = os.path.join(tmp, "Saved", "GrammarStreets")
    man = json.load(open(os.path.join(OUT, "meshes", "manifest.json")))
    rep = json.load(open(os.path.join(saved, "import_meshes.json")))
    n = len(man["files"])
    ok(rep["imported"] == n and S.CALLS.get("import glb") == n, "imported %d of %d GLBs (stub import calls %s)" % (rep["imported"], n, S.CALLS.get("import glb")))
    ok(not rep["failed"], "no failed imports")
    ok(not rep["unknownSlots"], "every mesh slot resolved to an MI_<slot>: unknown %s" % rep["unknownSlots"])
    ok(rep["axis"]["verdict"].startswith("OK"), "axis check: " + rep["axis"]["verdict"] + " err %.2f cm" % rep["axis"]["maxErrorCm"])
    w = rep.get("winding", {})
    ok(w.get("frontFacesAgreeWithNormals", 0) > 0.99, "winding check on %s: %s of %s triangles agree" % (w.get("mesh"), w.get("frontFacesAgreeWithNormals"), w.get("triangles")))
    mesh_actors = [a for a in S.STATE["actors"] if "GS_Mesh" in a._p["tags"]]
    ok(len(mesh_actors) == n, "%d mesh actors" % len(mesh_actors))
    byname = {f["name"]: f for f in man["files"]}
    bad = [a._label for a in mesh_actors if [a._loc.x, a._loc.y, a._loc.z] != byname[a._label]["corner"]["ue"]]
    ok(not bad, "every mesh actor at its manifest corner.ue (bad: %s)" % bad[:3])
    unassigned = sum(1 for a in mesh_actors for sm in a._p["static_mesh_component"]._p["static_mesh"]._p["static_materials"]
                     if sm._p.get("material_interface") is None)
    ok(unassigned == 0, "every material slot of every placed mesh has an instance (%d unassigned)" % unassigned)
    left = [k for k in S.STATE["assets"] if k.startswith("/Game/GrammarStreets/Meshes/") and not isinstance(S.STATE["assets"][k], S.StaticMesh)]
    ok(not left, "importer leftovers deleted (%d left)" % len(left))
    slots = set(man["slots"])
    mis = {k.rsplit("/MI_", 1)[1] for k in S.STATE["assets"] if "/Materials/MI_" in k}
    ok(slots <= mis, "%d slots, %d instances, missing %s" % (len(slots), len(mis), sorted(slots - mis)))
    nanite_off = [a._label for a in mesh_actors if a._p["static_mesh_component"]._p["static_mesh"]._p["nanite_settings"]._p["enabled"] != byname[a._label].get("nanite", True)]
    ok(not nanite_off, "Nanite as the manifest says on every mesh (%d differ)" % len(nanite_off))
    cas = sum(1 for a in mesh_actors if a._p["static_mesh_component"]._p["static_mesh"]._p["body_setup"]._p["collision_trace_flag"].endswith("COMPLEX_AS_SIMPLE"))
    want_cas = sum(1 for f in man["files"] if f.get("collision") == "complex_as_simple" and f["layer"] not in ("Markings", "Water", "Rail"))
    ok(cas == want_cas, "complex-as-simple collision on %d meshes (expected %d)" % (cas, want_cas))
    fp = sum(1 for a in mesh_actors if a._p["static_mesh_component"]._p["static_mesh"]._p["_bs"]._p["use_full_precision_u_vs"])
    ok(fp == n, "full-precision UVs on %d meshes" % fp)
    bad_pins = [e for e in S.LOG["error"] if "BAD PIN" in e]
    ok(not bad_pins, "material graphs only use known pins (%s)" % bad_pins[:5])

    # placements
    if os.path.isdir(PLACE):
        prep = json.load(open(os.path.join(saved, "place_instances.json")))
        total = 0
        for fn in os.listdir(os.path.join(PLACE, "instances")):
            total += json.load(open(os.path.join(PLACE, "instances", fn)))["count"]
        holders = [a for a in S.STATE["actors"] if "GS_Props" in a._p["tags"]]
        inst = 0
        parts_by_key = {}
        for a in holders:
            for c in a._comps:
                if isinstance(c, S.InstancedStaticMeshComponent):
                    inst += c.get_instance_count()
        import place_instances as PI
        expect = 0
        for fn in os.listdir(os.path.join(PLACE, "instances")):
            j = json.load(open(os.path.join(PLACE, "instances", fn)))
            parts_by_key[j["asset"]] = len(PI.parts_for(sys.modules["ue_config"], j["asset"], {})[0])
            expect += j["count"] * parts_by_key[j["asset"]]
        ok(prep["instances"] == total, "placements read: %d instances (files say %d)" % (prep["instances"], total))
        ok(inst == expect, "instanced: %d part-instances in %d components on %d cell actors (expected %d)" % (inst, prep["components"], len(holders), expect))
        ok(prep["fallbackActors"] == 0, "no fallback actors")
        # instance positions: a pivot-at-base part keeps X/Y; check one tree crown sits above its instance
        tree = json.load(open(os.path.join(PLACE, "instances", "Tree_Jacaranda.json")))["instances"][0]
        found = False
        for a in holders:
            for c in a._comps:
                for t in c._p.get("inst", []):
                    if abs(t.translation.x - tree[0]) < 0.01 and abs(t.translation.y - tree[1]) < 0.01 and t.translation.z > tree[2] + 500:
                        found = True
        ok(found, "a jacaranda's crown part sits above its trunk base at the instance X/Y")
        gs = json.load(open(os.path.join(saved, "game_setup.json")))
        ok("playerStart" in gs, "PlayerStart placed at %s" % gs.get("playerStart"))

    # cesium
    cs = json.load(open(os.path.join(saved, "cesium_setup.json")))
    manual = [m for m in cs["manual"] if not m.startswith("Play once")]   # (the credits check is always a manual step)
    ok(not manual, "cesium: no manual steps left besides the on-screen credits check (%s)" % manual)
    poly = next(a for a in S.STATE["actors"] if a._label == "GS_ClipPolygon")
    pts = [(p.x, p.y) for p in poly._p["polygon"]._p["pts"]]
    mr = json.load(open(os.path.join(OUT, "terrain", "landscape.json")))["modelledRect"]["ue"]
    ok(pts[0] == (mr["minX"], mr["minY"]) and pts[2] == (mr["maxX"], mr["maxY"]), "clip polygon corners = landscape.json modelledRect %s" % pts)
    geos = [a for a in S.STATE["actors"] if type(a).__name__ == "CesiumGeoreference"]
    ok(len(geos) == 1 and "DEFAULT_GEOREFERENCE" in [str(t) for t in geos[0]._p.get("tags", [])], "one georeference, tagged DEFAULT_GEOREFERENCE")
    geo = next(a for a in S.STATE["actors"] if type(a).__name__ == "CesiumGeoreference")
    ok(geo._p["origin"] == (153.021, -27.4635, 41.14), "georeference origin lon/lat/h %s" % (geo._p["origin"],))

    # TILES_MODE 'full': tiles everywhere (no clip polygon), our meshes and props hidden visually, collision kept;
    # a 'background' run afterwards shows them again and puts the clip polygon back
    import cesium_setup as CS, gs_common as G0
    ours = [a for a in S.STATE["actors"] if "GS_Mesh" in a._p["tags"] or "GS_Props" in a._p["tags"]]
    coll0 = [c._p.get("collision") for a in ours for c in a._comps if hasattr(c, "_p")]
    cfgf = G0.config(); cfgf.TILES_MODE = "full"
    rf = CS.run(cfgf)
    vis = [c._p.get("visible") for a in ours for c in a._comps if isinstance(c, S.M.SceneComponent)]
    ok(rf["tilesMode"] == "full" and rf["ours"].get("hidden") == len(ours) and len(ours) > 0, "full: %s of our actors hidden (%s)" % (len(ours), rf["ours"]))
    ok(all(a._p.get("hidden") is True for a in ours) and vis and all(v is False for v in vis), "full: every one hidden in game and every component invisible (%d components)" % len(vis))
    ok([c._p.get("collision") for a in ours for c in a._comps if hasattr(c, "_p")] == coll0, "full: collision settings untouched")
    ok(not any(a._label == "GS_ClipPolygon" for a in S.STATE["actors"]), "full: no clip polygon (tiles everywhere)")
    gt = next(a for a in S.STATE["actors"] if a._label == "GS_Google3DTiles")
    ok(gt._p.get("create_physics_meshes") is False and not any(type(c).__name__ == "CesiumPolygonRasterOverlay" for c in gt._comps), "full: Google tiles without clip overlay or physics meshes")
    rb = CS.run(G0.config())
    ok(rb["tilesMode"] == "background" and all(a._p.get("hidden") is False for a in ours) and any(a._label == "GS_ClipPolygon" for a in S.STATE["actors"]),
       "background again: our actors shown, clip polygon back (%s)" % rb["ours"])

    # re-runs: nothing re-imported; a changed file is; a hand-tuned instance keeps its value
    import import_meshes as IM, materials as MT, gs_common as G
    cfg = sys.modules["ue_config"]
    cfg.ONLY_LAYERS = ["Road"]
    rec = os.path.join(saved, "imported_files.json")
    r2 = IM.run(cfg)
    ok(r2["imported"] == 0 and r2["skipped"] > 100, "re-run reuses %d Road meshes, imports %d" % (r2["skipped"], r2["imported"]))
    j = json.load(open(rec)); first = sorted(k for k in j if k.startswith("SM_Road_"))[0]; j[first] = -1; json.dump(j, open(rec, "w"))
    r3 = IM.run(cfg)
    ok(r3["imported"] == 1 and r3["reimportedChanged"] == 1, "a changed file is re-imported (%d)" % r3["imported"])
    cfg.ONLY_LAYERS = None
    mi = S.STATE["assets"]["/Game/GrammarStreets/Materials/MI_Road_Asphalt"]
    mi._p["s:TileSizeM"] = 7.5
    MT.run(cfg)
    ok(S.STATE["assets"]["/Game/GrammarStreets/Materials/MI_Road_Asphalt"]._p["s:TileSizeM"] == 7.5, "materials re-run keeps a hand-set TileSizeM")
    # no component API: props step stops with a clear error instead of spawning 25k actors
    saved_sds = S.M.SubobjectDataSubsystem
    del S.M.SubobjectDataSubsystem
    import place_instances as PI
    try:
        PI.run(cfg)
        ok(False, "props without component API should stop")
    except G.StepFailed as e:
        ok("ALLOW_PER_INSTANCE_FALLBACK" in str(e), "props without component API stop with: " + str(e)[:70])
    S.M.SubobjectDataSubsystem = saved_sds

    # landscape: a landscape imported with its location taken as the centre gets moved to the stored corner
    import landscape as LS
    L = json.load(open(os.path.join(OUT, "terrain", "landscape.json")))
    u = L["ueImport"]
    land = S.get_editor_subsystem(S.EditorActorSubsystem).spawn_actor_from_class(S.M.Landscape, S.Vector(*u["centreUE_cm"]), S.Rotator())
    land._scale = S.Vector(*u["scale"])

    def bounds(only_xy=False):
        lo, sz = land._loc, u["sizeUE_cm"]
        e = (sz[0] / 2, sz[1] / 2, 4200)
        return S.Vector(lo.x + e[0], lo.y + e[1], 2900), S.Vector(*e)
    land.get_actor_bounds = bounds
    r = LS.after_import(sys.modules["ue_config"])
    ok(r.get("moved") and r["boundsOk"], "landscape moved to %s, bounds ok %s (XY err %.1f cm)" % (u["location"], r["boundsOk"], r["boundsXYErrorCm"]))
    lines = LS.print_numbers(sys.modules["ue_config"])
    ok(any("2541 x 3811" in l for l in lines) and any("17400" in l and "-109600" in l for l in lines), "landscape numbers printed (Location = the centre 17400, -2300)")
    # World Partition variant: the components live in 2 streaming proxies that do NOT follow a Python move of the
    # Landscape actor (reviewer 2's worry); after_import must move them itself
    G.destroy_actor(land)
    sub = S.get_editor_subsystem(S.EditorActorSubsystem)
    land = sub.spawn_actor_from_class(S.M.Landscape, S.Vector(*u["centreUE_cm"]), S.Rotator())
    land._scale = S.Vector(*u["scale"])
    land.get_actor_bounds = lambda only=False: (S.Vector(0, 0, 0), S.Vector(0, 0, 0))
    sz = u["sizeUE_cm"]
    proxies = []
    for k in range(2):   # west and east halves, placed as if the panel took the corner at the centre
        p = sub.spawn_actor_from_class(S.M.LandscapeStreamingProxy, S.Vector(u["centreUE_cm"][0] + k * sz[0] / 2, u["centreUE_cm"][1], 0), S.Rotator())
        p.get_actor_bounds = (lambda pp: (lambda only=False: (S.Vector(pp._loc.x + sz[0] / 4, pp._loc.y + sz[1] / 2, 2900), S.Vector(sz[0] / 4, sz[1] / 2, 4200))))(p)
        proxies.append(p)
    r = LS.after_import(sys.modules["ue_config"])
    ok(r["boundsOk"] and r.get("proxiesMovedByHand") == 2 and r["panelLocationWas"].startswith("the CENTRE"),
       "World Partition: proxies that did not follow were moved, bounds ok (XY err %.1f cm), panel took %s" % (r["boundsXYErrorCm"], r["panelLocationWas"]))
    # ... and with half of it unloaded nothing may move (the measured corner would be wrong)
    before = [(p._loc.x, p._loc.y) for p in proxies]
    G.destroy_actor(proxies[0])
    try:
        LS.after_import(sys.modules["ue_config"])
        refused = False
    except G.StepFailed:
        refused = True
    ok(refused and (proxies[1]._loc.x, proxies[1]._loc.y) == before[1], "partly loaded landscape: refused, nothing moved")

    # axis variants
    for mode, want in (("rot90", "CORRECTED"), ("metres", "CORRECTED"), ("mirror", "MIRRORED")):
        S2, tmp2 = fresh(mode)
        cfg = __import__("ue_config")
        cfg.ONLY_LAYERS = ["Road", "Bldg"]
        import import_meshes as IM
        import gs_common as G
        try:
            rr = IM.run(cfg)
            verdict = rr["axis"]["verdict"]
        except G.StepFailed as e:
            verdict = str(e)
        ok(want in verdict, "importer '%s' -> %s" % (mode, verdict[:90]))
        if mode in ("rot90", "metres"):
            # the actor transform must map the imported box back onto the expected box
            a = next(a for a in S2.STATE["actors"] if "GS_Mesh" in a._p["tags"])
            mesh = a._p["static_mesh_component"]._p["static_mesh"]
            f = next(f for f in json.load(open(os.path.join(OUT, "meshes", "manifest.json")))["files"] if f["name"] == a._label)
            emin, emax = IM.expected_box(f)
            yaw, s = math.radians(a._rot.yaw), a._scale.x
            amin, amax = mesh._box
            cs_ = [[(amax if (k >> i) & 1 else amin)[i] for i in range(3)] for k in range(8)]
            # UE applies scale, then rotation (yaw turns +X toward +Y), then translation
            w = [[s * (c[0] * math.cos(yaw) - c[1] * math.sin(yaw)), s * (c[0] * math.sin(yaw) + c[1] * math.cos(yaw)), s * c[2]] for c in cs_]
            wmin, wmax = [min(p[i] for p in w) for i in range(3)], [max(p[i] for p in w) for i in range(3)]
            err = max(max(abs(wmin[i] - emin[i]), abs(wmax[i] - emax[i])) for i in range(3))
            ok(err < 0.5 and abs(a._rot.pitch) < 1e-6 and abs(a._rot.roll) < 1e-6, "  correction yaw %.1f scale %g puts the mesh back (err %.3f cm)" % (a._rot.yaw, s, err))

    print("modelledCalls (untested in a real editor):", len(S.CALLS))
    print("warnings:", len(S.LOG["warning"]), S.LOG["warning"][:12])
    print("errors:", [e for e in S.LOG["error"]][:12])
    print("RESULT", "PASS" if FAILS == 0 else "FAIL (%d)" % FAILS)
    return FAILS


if __name__ == "__main__":
    sys.exit(1 if main() else 0)
