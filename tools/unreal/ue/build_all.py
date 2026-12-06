# Grammar Streets -> UE5: build the whole level, in order. Run inside the Unreal Editor:
#
#   Tools > Execute Python Script...  and pick this file          (all steps)
#   or in the Output Log, with the dropdown set to "Cmd":
#   py "C:/GrammarStreets/gta-grammar-streets/tools/unreal/ue/build_all.py" materials meshes
#
# Steps (names for the command line):
#   check      environment: Python plugin, the exported files, the Cesium plugin
#   materials  M_GS_Master / M_GS_Glass / M_GS_Water + one MI_<slot> per mesh slot     (materials.py)
#   landscape  layer infos + M_GS_Landscape, and prints the numbers for the manual landscape import
#              (and if a Landscape already exists: moves/checks it and assigns the material)  (landscape.py)
#   meshes     imports ~1180 GLB chunks, sets Nanite/collision/materials, places them      (import_meshes.py)
#   props      trees, furniture, lamps, signals, signs, bus stops as instanced meshes      (place_instances.py)
#   game       PlayerStart at Gregory Terrace + the Vehicle GameMode                       (game_setup.py)
#   cesium     georeference, Google Photorealistic 3D Tiles, clip polygon, sun             (cesium_setup.py)
# With no names: all of them. Each step can also be run on its own (py "<folder>/import_meshes.py").
# A failed step is reported and the rest still run, except that a failed mesh import stops the steps after it
# (they would place things around a level whose axes are wrong).
# Results: Output Log lines starting [GrammarStreets], and JSON reports in <Project>/Saved/GrammarStreets/.
import os
import sys
import time
import traceback

try:
    _here = os.path.dirname(os.path.abspath(__file__))
except NameError:
    _here = os.getcwd()
if _here not in sys.path:
    sys.path.insert(0, _here)

import importlib
import unreal
import gs_common as G

ALL = ["check", "materials", "landscape", "meshes", "props", "game", "cesium"]


def _reload_all():
    # the editor keeps modules between runs: reload so edits to any script take effect
    import materials, import_meshes, place_instances, landscape, cesium_setup, game_setup
    for m in (G, materials, landscape, import_meshes, place_instances, game_setup, cesium_setup):
        importlib.reload(m)
    return materials, landscape, import_meshes, place_instances, game_setup, cesium_setup


def check(cfg):
    rep = {"outDir": cfg.OUT_DIR, "found": {}, "engine": unreal.SystemLibrary.get_engine_version()}
    for part, f in (("meshes", ("meshes", "manifest.json")), ("terrain", ("terrain", "landscape.json")),
                    ("placements", ("placements", "manifest.json"))):
        rep["found"][part] = os.path.isfile(G.out_path(cfg, *f))
    import cesium_setup
    rep["cesiumPlugin"] = cesium_setup.cesium_class("CesiumGeoreference") is not None
    rep["interchange"] = getattr(unreal, "InterchangeGenericAssetsPipeline", None) is not None
    if not any(rep["found"].values()):
        G.log("check:", rep)
        raise G.StepFailed("nothing found under OUT_DIR = %s. Copy tools/unreal/out there or edit ue_config.py" % cfg.OUT_DIR)
    rep["consistency"] = consistency(cfg)
    G.log("check:", rep)
    if rep["consistency"]["problems"]:
        for p in rep["consistency"]["problems"]:
            G.error("  " + p)
        raise G.StepFailed("the three exports do not come from the same data (see the lines above): run "
                           "`npm run export` in tools/unreal (export-all.mjs) and copy the WHOLE out folder again. "
                           "A mismatched heightmap pokes through the roads.")
    return rep


# The three exports must come from the same build of public/data/brisbane: the terrain is carved under the meshes of
# THAT build (and under its bridge decks), the props stand on that landscape. Each manifest records sha256 prefixes
# of its input files; they must agree, and the terrain must have carved the decks.bin the meshes wrote.
INPUT_KEYS = ("ground.json", "ground.bin", "class.bin", "surfaces.bin", "map.json", "street.json", "street.bin")


def consistency(cfg):
    import json
    mans = {}
    for part, f in (("meshes", ("meshes", "manifest.json")), ("terrain", ("terrain", "landscape.json")),
                    ("placements", ("placements", "manifest.json"))):
        p = G.out_path(cfg, *f)
        if os.path.isfile(p):
            with open(p, "r", encoding="utf-8") as fh:
                mans[part] = json.load(fh)
    problems = []
    if len(mans) < 3:
        problems.append("missing manifest(s): %s" % ", ".join(sorted(set(["meshes", "terrain", "placements"]) - set(mans))))
    ref_name = "meshes" if "meshes" in mans else (list(mans)[0] if mans else None)
    for k in INPUT_KEYS:
        vals = {n: ((m.get("inputs") or {}).get(k) or {}).get("sha256") for n, m in mans.items()}
        if len(set(vals.values())) > 1:
            problems.append("%s differs between exports: %s" % (k, vals))
    t, m = mans.get("terrain"), mans.get("meshes")
    if t and m and ((t.get("decks") or {}).get("sha256") != (m.get("decks") or {}).get("sha256")):
        problems.append("terrain carved decks.bin %s but the meshes wrote %s (run export-meshes BEFORE export-terrain)"
                        % ((t.get("decks") or {}).get("sha256"), (m.get("decks") or {}).get("sha256")))
    if t and t.get("lidar"):
        problems.append("terrain/landscape.json uses LiDAR heights, but the meshes and props sit on the 2 m game ground "
                        "(re-draping is not built): export again without --lidar")
    build = None
    bp = G.out_path(cfg, "BUILD.json")
    if os.path.isfile(bp):
        with open(bp, "r", encoding="utf-8") as fh:
            build = json.load(fh)
    return {"problems": problems, "reference": ref_name,
            "build": {"git": (build or {}).get("git"), "when": (build or {}).get("when")} if build else "no BUILD.json (not made by export-all.mjs)"}


def main(argv):
    # always in the fixed order (materials before meshes ...), whatever order the names were typed in
    steps = [s for s in ALL if s in argv] or ALL
    if "check" not in steps:
        steps = ["check"] + steps
    cfg = G.config()
    materials, landscape, import_meshes, place_instances, game_setup, cesium_setup = _reload_all()
    results, t0, stop = {}, time.time(), False
    found = {}
    with unreal.ScopedSlowTask(len(steps), "Grammar Streets: building the level") as task:
        task.make_dialog(True)
        for s in steps:
            task.enter_progress_frame(1, "step: " + s)
            if task.should_cancel():
                results[s] = "cancelled"
                break
            if stop:
                results[s] = "skipped (an earlier step failed)"
                continue
            t = time.time()
            try:
                if s == "check":
                    found = check(cfg)["found"]
                    results[s] = "ok"
                    continue
                if s == "materials":
                    materials.run(cfg)
                elif s == "landscape":
                    if found and not found.get("terrain"):
                        results[s] = "skipped (no terrain/landscape.json)"
                        continue
                    landscape.prepare(cfg)
                    if any(a.get_class().get_name() == "Landscape" for a in G.all_level_actors()):
                        landscape.after_import(cfg)
                    else:
                        G.log("no Landscape yet: import it by hand with the numbers above (SETUP.md), then run: "
                              "py \"%s\" landscape" % os.path.join(_here, "build_all.py"))
                elif s == "meshes":
                    if found and not found.get("meshes"):
                        results[s] = "skipped (no meshes/manifest.json)"
                        continue
                    import_meshes.run(cfg)
                elif s == "props":
                    if found and not found.get("placements"):
                        results[s] = "skipped (no placements)"
                        continue
                    place_instances.run(cfg)
                elif s == "game":
                    game_setup.run(cfg)
                elif s == "cesium":
                    cesium_setup.run(cfg)
                results[s] = "ok (%.0f s)" % (time.time() - t)
            except Exception as e:
                results[s] = "FAILED: %s" % e
                G.error("step %s failed:\n%s" % (s, traceback.format_exc()))
                if s in ("check", "meshes"):
                    stop = True
    try:
        import_meshes.save_level()
    except Exception:
        pass
    G.log("==== build_all finished in %.0f s ====" % (time.time() - t0))
    for s in steps:
        (G.error if str(results.get(s, "")).startswith("FAILED") else G.log)("  %-10s %s" % (s, results.get(s, "not run")))
    G.write_report("build_all.json", results)
    return results


if __name__ == "__main__":
    main(sys.argv[1:])
