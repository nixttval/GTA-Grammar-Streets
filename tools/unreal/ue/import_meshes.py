# Grammar Streets -> UE5: import the exported GLB chunks and place one actor per chunk.
#
# Input: <OUT_DIR>/meshes/manifest.json + SM_<Layer>_c<ix>_<iz>.glb (one per 256 m cell and layer) and
# SM_Landmark_<name>_<osmid>.glb. Each manifest entry gives the cell corner in UE cm (corner.ue), the material
# slots, the GLB-frame bounds relative to that corner (boundsLocal), and per-layer Nanite / collision advice.
#
# What this does, per file:
#   1. AssetImportTask (automated, replace existing) into /Game/GrammarStreets/Meshes/<Layer>/. With the Interchange
#      glTF importer (UE 5.2+ default) the task carries an Interchange pipeline: static mesh only, Nanite as the
#      manifest says, no materials or textures, normals kept. Older importers ignore it; step 3 fixes things up.
#   2. AXIS CHECK on the first meshes: their bounds in UE must equal toUE(boundsLocal) = X 100x, Y 100z, Z 100y.
#      Any other result is matched against all 48 axis swaps/flips and 3 unit scales; a pure rotation (or scale)
#      becomes one correction applied to every actor (stored in Saved/GrammarStreets/axis_check.json), a mirror
#      stops the import (it cannot be fixed with an actor transform without turning every face inside out).
#   3. Mesh settings: full-precision UVs (UV0 is in metres, up to 256: half floats would step by 0.125 m),
#      imported normals, MikkTSpace tangents, no lightmap UVs (Lumen); Nanite on except Water; for ground and
#      anything you stand on: complex-as-simple collision with a 100% Nanite fallback mesh (UE builds complex
#      collision from the fallback); paint, water, rails: no collision.
#   4. Materials: every slot -> MI_<slot> (materials.py must have run), then the importer's own leftover
#      materials and textures under the Meshes folder are deleted.
#   5. One StaticMeshActor per file at corner.ue, Outliner folder GrammarStreets/Cells/c<ix>_<iz>, tags GS_Auto +
#      GS_Mesh. A re-run replaces those actors (and only those).
# Re-runs skip meshes already imported unless REIMPORT_EXISTING = True, so a stopped run resumes.
import json
import math
import os

import unreal

try:
    import gs_common as G
except ImportError:
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import gs_common as G
import materials as MAT

TAG = "GS_Mesh"


# ---------------------------------------------------------------------------------------------------------------
def plan(cfg):
    man = G.read_json(G.out_path(cfg, "meshes", "manifest.json"))
    only_layers = set(cfg.ONLY_LAYERS) if cfg.ONLY_LAYERS else None
    only_cells = {G.parse_cell(c) for c in cfg.ONLY_CELLS} if cfg.ONLY_CELLS else None
    items = []
    for f in man["files"]:
        if only_layers and f["layer"] not in only_layers:
            continue
        cell = G.parse_cell(f["cell"])
        if only_cells and cell not in only_cells:
            continue
        folder = cfg.MESH_FOLDER + "/" + f["layer"]
        items.append(dict(f, cellIx=cell, folder=folder, asset=folder + "/" + f["name"],
                          path=G.out_path(cfg, "meshes", f["file"])))
    return man, items


def make_pipeline(nanite):
    """Interchange generic pipeline for AssetImportTask.options; None when Interchange is not in this build.
    Property names are the UE 5.3-5.5 ones; anything missing is reported and fixed after import instead."""
    cls = getattr(unreal, "InterchangeGenericAssetsPipeline", None)
    if cls is None:
        return None
    try:
        p = cls()
    except Exception:
        return None
    G.set_props(p, {"use_source_name_for_asset": True})
    try:
        G.set_props(p.get_editor_property("common_meshes_properties"), {
            "force_all_mesh_as_type": G.enum_value("InterchangeForceMeshType", "IFMT_STATIC_MESH", "STATIC_MESH"),
            "bake_meshes": True, "recompute_normals": False, "recompute_tangents": True, "use_mikk_t_space": True,
            "use_full_precision_u_vs": True, "remove_degenerates": False})
        G.set_props(p.get_editor_property("mesh_pipeline"), {
            "import_static_meshes": True, "import_skeletal_meshes": False, "combine_static_meshes": False,
            "build_nanite": bool(nanite), "import_collision": False, "generate_lightmap_u_vs": False})
        G.set_props(p.get_editor_property("material_pipeline"), {"import_materials": False})
        tp = p.get_editor_property("material_pipeline").get_editor_property("texture_pipeline")
        G.set_props(tp, {"import_textures": False})
    except Exception as e:
        G.warn("Interchange pipeline options partly unavailable (%s); post-import fixes apply" % e)
    return p


def import_one(cfg, it, pipelines):
    t = unreal.AssetImportTask()
    G.set_props(t, dict(filename=it["path"], destination_path=it["folder"], destination_name=it["name"],
                        automated=True, replace_existing=True, replace_existing_settings=True, save=False))
    G.set_props(t, {"async_": False})   # (Interchange may import asynchronously otherwise; the next lines need the asset)
    p = pipelines.get(bool(it.get("nanite", True)))
    if p is not None:
        try:
            t.set_editor_property("options", p)
        except Exception:
            pass
    G.asset_tools().import_asset_tasks([t])
    return find_mesh(cfg, it, t)


def find_mesh(cfg, it, task=None):
    """the imported StaticMesh: expected path first, then what the task reports, then anything in the folder
    named after the file; renamed to the expected name if the importer chose another"""
    cands = []
    if G.asset_exists(it["asset"]):
        cands.append(it["asset"])
    if task is not None:
        for getter in ("imported_object_paths",):
            try:
                cands += [str(x) for x in task.get_editor_property(getter) or []]
            except Exception:
                pass
        try:
            cands += [o.get_path_name() for o in (task.get_objects() or [])]
        except Exception:
            pass
    if not cands:
        for a in unreal.EditorAssetLibrary.list_assets(it["folder"], recursive=True, include_folder=False):
            if os.path.basename(a).split(".")[0].startswith(it["name"]):
                cands.append(a)
    for c in cands:
        obj = G.load(c)   # load_asset takes "/Game/A/B" and "/Game/A/B.B"
        if isinstance(obj, unreal.StaticMesh):
            if obj.get_path_name().split(".")[0] != it["asset"]:
                if unreal.EditorAssetLibrary.rename_asset(obj.get_path_name().split(".")[0], it["asset"]):
                    obj = G.load(it["asset"])
            return obj
    return None


# ---------------------------------------------------------------------------------------------------------------
# axis check
# ---------------------------------------------------------------------------------------------------------------
def expected_box(it):
    b = it["boundsLocal"]
    lo, hi = G.to_ue(*b["min"]), G.to_ue(*b["max"])
    return [min(lo[i], hi[i]) for i in range(3)], [max(lo[i], hi[i]) for i in range(3)]


def mesh_box(mesh):
    try:
        bb = mesh.get_bounding_box()
        return [bb.min.x, bb.min.y, bb.min.z], [bb.max.x, bb.max.y, bb.max.z]
    except Exception:
        b = mesh.get_bounds()
        o, e = b.origin, b.box_extent
        return [o.x - e.x, o.y - e.y, o.z - e.z], [o.x + e.x, o.y + e.y, o.z + e.z]


def match_axes(samples):
    """samples: [(expected (min,max), actual (min,max))]. Returns (matrix, scale, max error cm) of the signed axis
    permutation P and unit scale s with actual = s * P * expected, the best over all samples."""
    best = None
    for P in G.signed_permutations():
        for s in (1.0, 0.01, 100.0):
            err = 0.0
            for (emin, emax), (amin, amax) in samples:
                tmin, tmax = G.box_transform(P, s, emin, emax)
                err = max(err, max(abs(tmin[i] - amin[i]) for i in range(3)), max(abs(tmax[i] - amax[i]) for i in range(3)))
            ident = (P == [[1, 0, 0], [0, 1, 0], [0, 0, 1]] and s == 1.0)
            key = (round(err, 1), 0 if ident else 1)
            if best is None or key < best[0]:
                best = (key, P, s, err)
    return best[1], best[2], best[3]


def axis_check(cfg, done):
    """done: [(item, mesh)] already imported. Uses up to 6 meshes with clearly unequal extents."""
    if cfg.AXIS_CORRECTION_OVERRIDE:
        P, s = cfg.AXIS_CORRECTION_OVERRIDE[:3], cfg.AXIS_CORRECTION_OVERRIDE[3]
        return {"matrix": P, "scale": s, "source": "ue_config.AXIS_CORRECTION_OVERRIDE"}
    samples = []
    for it, mesh in done:
        emin, emax = expected_box(it)
        ext = sorted(emax[i] - emin[i] for i in range(3))
        if ext[0] > 50 and ext[1] - ext[0] > 200 and ext[2] - ext[1] > 200:   # distinct extents: swaps show up
            samples.append(((emin, emax), mesh_box(mesh)))
        if len(samples) >= 6:
            break
    if not samples:   # fall back to any meshes (offsets from the corner still reveal sign flips)
        samples = [(expected_box(it), mesh_box(m)) for it, m in done[:6]]
    P, s, err = match_axes(samples)
    tol = 2.0 + 0.002 * max(max(e[1][i] - e[0][i] for i in range(3)) for e, _ in samples)
    res = {"matrix": P, "scale": s, "maxErrorCm": round(err, 2), "toleranceCm": round(tol, 2), "samples": len(samples),
           "detail": [{"expected": e, "actual": a} for e, a in samples]}
    if err > tol:
        res["verdict"] = "NO MATCH: the imported meshes do not match the manifest bounds under any axis swap/scale"
    elif G.det3(P) < 0:
        res["verdict"] = "MIRRORED: the importer mirrored the world; check the import axis options (see SETUP.md troubleshooting)"
    elif P == [[1, 0, 0], [0, 1, 0], [0, 0, 1]] and s == 1.0:
        res["verdict"] = "OK: importer axes = coords.mjs toUE (X east, Y south, Z up, cm)"
    else:
        res["verdict"] = "CORRECTED: importer used another axis convention; actors get the inverse rotation/scale"
    G.write_report("axis_check.json", res)
    (G.log if res["verdict"].startswith(("OK", "CORRECTED")) else G.error)("axis check:", res["verdict"],
                                                                          "matrix", P, "scale", s, "max error cm", res["maxErrorCm"])
    if not res["verdict"].startswith(("OK", "CORRECTED")):
        raise G.StepFailed("axis check failed: " + res["verdict"] + " (details in Saved/GrammarStreets/axis_check.json)")
    return res


def winding_check(done, max_tris=4000):
    """Do the imported triangles face the way their normals say? UE's front face of a triangle (A, B, C) has the
    normal -(B - A) x (C - A) in UE coordinates (its builder computes (B - C) x (A - C)); compare with the stored
    vertex normals on a ground mesh. Non-fatal: a reversed result is reported (faces would render inside out)."""
    lib = getattr(unreal, "ProceduralMeshLibrary", None)
    if lib is None:
        return {"skipped": "ProceduralMeshLibrary not available"}
    for it, mesh in done:
        if it["layer"] not in ("Road", "Walk", "Path"):
            continue
        try:
            res = lib.get_section_from_static_mesh(mesh, 0, 0)
            verts, tris, norms = res[0], res[1], res[2]
        except Exception as e:
            return {"skipped": "get_section_from_static_mesh failed: %s" % e}
        agree = total = 0
        for k in range(0, min(len(tris), 3 * max_tris), 3):
            a, b, c = verts[tris[k]], verts[tris[k + 1]], verts[tris[k + 2]]
            ux, uy, uz = b.x - a.x, b.y - a.y, b.z - a.z
            vx, vy, vz = c.x - a.x, c.y - a.y, c.z - a.z
            nx, ny, nz = -(uy * vz - uz * vy), -(uz * vx - ux * vz), -(ux * vy - uy * vx)
            m = norms[tris[k]]
            d = nx * m.x + ny * m.y + nz * m.z
            if d != 0:
                total += 1
                agree += d > 0
        res = {"mesh": it["name"], "triangles": total, "frontFacesAgreeWithNormals": round(agree / max(1, total), 4)}
        if total and agree / total < 0.5:
            G.error("winding check: %s faces point against their normals: faces would be inside out (importer reversed winding)" % it["name"])
        else:
            G.log("winding check:", res)
        return res
    return {"skipped": "no ground mesh among the first imports"}


def correction_transform(axis):
    """actor rotation/scale that undoes actual = s * P * expected: rotation P^-1 (= P^T), scale 1/s"""
    P, s = axis["matrix"], axis["scale"]
    if P == [[1, 0, 0], [0, 1, 0], [0, 0, 1]]:
        r = G.rot()
    else:
        r = G.rotator_from_matrix(P)   # rows of P = images of the actor's X/Y/Z under P^T, see gs_common
    return r, 1.0 / s


# ---------------------------------------------------------------------------------------------------------------
# mesh settings
# ---------------------------------------------------------------------------------------------------------------
def configure_mesh(cfg, mesh, it):
    nanite = bool(it.get("nanite", True))
    coll = "none" if it["layer"] in cfg.NO_COLLISION_LAYERS else it.get("collision", "complex_as_simple")
    sms = unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem) if hasattr(unreal, "StaticMeshEditorSubsystem") else None
    # build settings (LOD 0): only write when something differs, every write rebuilds the mesh
    if sms is not None:
        try:
            bs = sms.get_lod_build_settings(mesh, 0)
            want = {"use_full_precision_u_vs": True, "recompute_normals": False, "recompute_tangents": True,
                    "use_mikk_t_space": True, "generate_lightmap_u_vs": False}
            if any(bs.get_editor_property(k) != v for k, v in want.items()):
                G.set_props(bs, want)
                sms.set_lod_build_settings(mesh, 0, bs)
        except Exception as e:
            G.warn(it["name"], "build settings:", e)
    # Nanite
    try:
        ns = mesh.get_editor_property("nanite_settings")
        changed = ns.get_editor_property("enabled") != nanite
        if nanite and coll != "none":
            # complex collision is built from the Nanite fallback mesh: keep it at full detail
            for k, v in (("fallback_target", G.enum_value("NaniteFallbackTarget", "PERCENT_TRIANGLES")),
                         ("fallback_percent_triangles", 1.0), ("keep_percent_triangles", 1.0), ("percent_triangles", 1.0)):
                try:
                    if v is not None and ns.get_editor_property(k) != v:
                        ns.set_editor_property(k, v)
                        changed = True
                except Exception:
                    pass
        if changed:
            ns.set_editor_property("enabled", nanite)
            f = getattr(sms, "set_nanite_settings", None) if sms else None
            if f:
                f(mesh, ns, True)
            else:
                mesh.set_editor_property("nanite_settings", ns)
    except Exception as e:
        G.warn(it["name"], "Nanite settings:", e)
    # collision
    try:
        body = mesh.get_editor_property("body_setup")
        if body is not None:
            flag = "CTF_USE_COMPLEX_AS_SIMPLE" if coll == "complex_as_simple" else "CTF_USE_SIMPLE_AS_COMPLEX"
            body.set_editor_property("collision_trace_flag", G.enum_value("CollisionTraceFlag", flag))
    except Exception as e:
        G.warn(it["name"], "collision:", e)
    return coll


def delete_import_leftovers(cfg):
    """materials / textures the glTF importer created next to the meshes (we use MI_<slot> instead)"""
    n = 0
    for a in unreal.EditorAssetLibrary.list_assets(cfg.MESH_FOLDER, recursive=True, include_folder=False):
        obj = G.load(a)
        if isinstance(obj, (unreal.MaterialInterface, unreal.Texture)):
            if unreal.EditorAssetLibrary.delete_asset(a):
                n += 1
    return n


# ---------------------------------------------------------------------------------------------------------------
# actors
# ---------------------------------------------------------------------------------------------------------------
def place_actor(cfg, it, mesh, rotation, scale, coll):
    c = it["corner"]["ue"]
    a = G.spawn_actor(unreal.StaticMeshActor, G.vec(*c), rotation)
    comp = a.get_editor_property("static_mesh_component")
    comp.set_static_mesh(mesh)
    if scale != 1.0:
        a.set_actor_scale3d(G.vec(scale, scale, scale))
    try:
        comp.set_editor_property("mobility", unreal.ComponentMobility.STATIC)
    except Exception:
        pass
    if coll == "none":
        comp.set_collision_profile_name("NoCollision")
    if it["layer"] == "Water":
        comp.set_editor_property("cast_shadow", False)
    folder = "Landmarks" if it["layer"] in cfg.LANDMARK_LAYERS else "Cells/" + G.cell_name(*it["cellIx"])
    extra = ("GS_Landmark",) if it["layer"] in cfg.LANDMARK_LAYERS else ()
    G.tag_actor(a, cfg, TAG, "GS_Layer_" + it["layer"], *extra, folder=folder, label=it["name"])
    return a


def save_level():
    # World Partition keeps every actor in its own package (One File Per Actor): saving "the level" alone may leave
    # them unsaved, so save all dirty map + content packages (no dialog)
    f = getattr(getattr(unreal, "EditorLoadingAndSavingUtils", None), "save_dirty_packages", None)
    if f:
        f(True, True)
        return
    les = getattr(unreal, "LevelEditorSubsystem", None)
    if les:
        unreal.get_editor_subsystem(les).save_current_level()
    else:
        unreal.EditorLevelLibrary.save_current_level()


# ---------------------------------------------------------------------------------------------------------------
def run(cfg=None):
    cfg = cfg or G.config()
    man, items = plan(cfg)
    G.log("meshes: %d files planned (%s)" % (len(items), ", ".join(sorted({i["layer"] for i in items}))))
    known = set(man.get("slots") or []) | {s for i in items for s in i.get("slots", [])}
    missing_mi = [s for s in sorted(known) if not G.asset_exists(MAT.mi_path(cfg, s))]
    if missing_mi:
        G.warn("%d material instances missing (run materials.py first): %s" % (len(missing_mi), ", ".join(missing_mi[:8])))
    pipelines = {True: make_pipeline(True), False: make_pipeline(False)}
    report = {"planned": len(items), "imported": 0, "skipped": 0, "failed": [], "unknownSlots": {}, "actors": 0}
    done, mi_cache, axis = [], {}, None
    rec_path = os.path.join(G.saved_dir(), "imported_files.json")
    record = json.load(open(rec_path)) if os.path.isfile(rec_path) else {}
    report["reimportedChanged"] = 0
    with G.Progress(len(items) + 2, "Grammar Streets: importing %d meshes" % len(items)) as p:
        for k, it in enumerate(items):
            p.step(it["name"])
            if p.cancelled():
                G.warn("cancelled by the user after", k, "files; run again to resume")
                break
            mesh = None
            # reuse an existing asset unless forced, or the file changed since it was imported (a re-export)
            changed = it["name"] in record and record[it["name"]] != it.get("bytes")
            if G.asset_exists(it["asset"]) and not cfg.REIMPORT_EXISTING and not changed:
                mesh = G.load(it["asset"])
                report["skipped"] += 1
            if mesh is None:
                if not os.path.isfile(it["path"]):
                    report["failed"].append([it["name"], "file missing: " + it["path"]])
                    continue
                mesh = import_one(cfg, it, pipelines)
                if mesh is None:
                    report["failed"].append([it["name"], "import produced no StaticMesh"])
                    continue
                report["imported"] += 1
                report["reimportedChanged"] += 1 if changed else 0
            record[it["name"]] = it.get("bytes")
            it["coll"] = configure_mesh(cfg, mesh, it)
            n_ok, unknown = MAT.assign_slots(mesh, cfg, mi_cache, known)
            for u in unknown:
                report["unknownSlots"][u] = report["unknownSlots"].get(u, 0) + 1
            done.append((it, mesh))
            # check the importer's axes as soon as a few meshes are in, before spending an hour on the rest
            if axis is None and (len(done) >= 6 or k == len(items) - 1):
                axis = axis_check(cfg, done)
                report["winding"] = winding_check(done)
            if len(done) % cfg.SAVE_EVERY == 0:
                G.save_dir(cfg.MESH_FOLDER)
                G.write_report("imported_files.json", record)
        p.step("axis check")
        if not done:
            raise G.StepFailed("no meshes imported: " + json.dumps(report["failed"][:5]))
        if axis is None:
            axis = axis_check(cfg, done)
        if "skipped" in report.get("winding", {"skipped": 1}):
            report["winding"] = winding_check(done)
        report["axis"] = {k: axis[k] for k in axis if k != "detail"}
        r, s = correction_transform(axis)
        p.step("placing actors")
        names = {it["name"] for it, _ in done}
        for a in G.tagged_actors(cfg, TAG):
            if a.get_actor_label() in names:
                G.destroy_actor(a)
        for it, mesh in done:
            place_actor(cfg, it, mesh, r, s, it["coll"])
            report["actors"] += 1
    G.write_report("imported_files.json", record)
    report["leftoversDeleted"] = delete_import_leftovers(cfg)
    G.save_dir(cfg.MESH_FOLDER)
    save_level()
    G.write_report("import_meshes.json", report)
    G.log("meshes: imported %(imported)d, reused %(skipped)d, actors %(actors)d, failed %(failed)s" % dict(report, failed=len(report["failed"])))
    if report["unknownSlots"]:
        G.warn("slots without an instance:", report["unknownSlots"])
    return report


if __name__ == "__main__":
    run()
