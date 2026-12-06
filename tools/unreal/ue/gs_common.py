# Shared helpers for the Grammar Streets UE editor scripts (import_meshes, materials, place_instances, landscape,
# cesium_setup, build_all). Target: Unreal Engine 5.4+ with the Python Editor Script Plugin.
#
# Every UE call that changed name between engine versions goes through a getattr fallback here, so the step
# scripts stay readable and a missing API produces a clear message instead of a stack trace.
import json
import math
import os
import re
import sys
import importlib

import unreal


def script_dir():
    # __file__ is missing when the editor runs a file through exec(); then fall back to the folder in sys.argv or
    # to the folder of this module if it was imported normally.
    try:
        return os.path.dirname(os.path.abspath(__file__))
    except NameError:
        return os.getcwd()


def ensure_path():
    d = script_dir()
    if d not in sys.path:
        sys.path.insert(0, d)


def config():
    # The editor keeps imported modules alive between runs; reload so edits to ue_config.py take effect.
    ensure_path()
    import ue_config
    return importlib.reload(ue_config)


# ---- logging ----------------------------------------------------------------------------------------------------
def log(*a):
    unreal.log("[GrammarStreets] " + " ".join(str(x) for x in a))


def warn(*a):
    unreal.log_warning("[GrammarStreets] " + " ".join(str(x) for x in a))


def error(*a):
    unreal.log_error("[GrammarStreets] " + " ".join(str(x) for x in a))


class StepFailed(Exception):
    pass


# ---- files ------------------------------------------------------------------------------------------------------
def out_path(cfg, *parts):
    return os.path.join(cfg.OUT_DIR, *parts)


def read_json(path, required=True):
    if not os.path.isfile(path):
        if required:
            raise StepFailed("missing file: " + path + "  (copy tools/unreal/out to the PC and set OUT_DIR in ue_config.py)")
        return None
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def saved_dir():
    # <Project>/Saved/GrammarStreets: results of checks that later steps reuse (axis correction, reports)
    base = unreal.Paths.project_saved_dir() if hasattr(unreal, "Paths") else os.getcwd()
    d = os.path.join(base, "GrammarStreets")
    os.makedirs(d, exist_ok=True)
    return d


def write_report(name, data):
    p = os.path.join(saved_dir(), name)
    with open(p, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1)
    return p


# ---- cells ------------------------------------------------------------------------------------------------------
_CELL_RE = re.compile(r"^c(\d+)_(\d+)$")


def parse_cell(cell):
    """'c03_09' (mesh files) and 'c3_9' (placements) are the same cell: return (3, 9). Never string-compare ids."""
    if isinstance(cell, (list, tuple)) and len(cell) == 2:
        return int(cell[0]), int(cell[1])
    m = _CELL_RE.match(str(cell))
    if not m:
        raise ValueError("bad cell id: %r" % (cell,))
    return int(m.group(1)), int(m.group(2))


def cell_name(ix, iz):
    return "c%02d_%02d" % (ix, iz)


# ---- frame (same rule as tools/unreal/coords.mjs) ---------------------------------------------------------------
def to_ue(x, y, z):
    """game metres (x east, y up, z south) -> UE cm (X east, Y south, Z up)"""
    return (x * 100.0, z * 100.0, y * 100.0)


def vec(x, y, z):
    return unreal.Vector(float(x), float(y), float(z))


def rot(yaw=0.0, pitch=0.0, roll=0.0):
    # keyword arguments: the positional order of unreal.Rotator is (roll, pitch, yaw), an easy trap
    return unreal.Rotator(roll=float(roll), pitch=float(pitch), yaw=float(yaw))


# ---- subsystems -------------------------------------------------------------------------------------------------
def actor_subsystem():
    if hasattr(unreal, "EditorActorSubsystem"):
        return unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    return None


def editor_world():
    ues = getattr(unreal, "UnrealEditorSubsystem", None)
    if ues:
        w = unreal.get_editor_subsystem(ues).get_editor_world()
        if w:
            return w
    return unreal.EditorLevelLibrary.get_editor_world()


def all_level_actors():
    s = actor_subsystem()
    return list(s.get_all_level_actors()) if s else list(unreal.EditorLevelLibrary.get_all_level_actors())


def spawn_actor(cls, location, rotation=None):
    rotation = rotation or rot()
    s = actor_subsystem()
    if s:
        a = s.spawn_actor_from_class(cls, location, rotation)
    else:
        a = unreal.EditorLevelLibrary.spawn_actor_from_class(cls, location, rotation)
    if not a:
        raise StepFailed("could not spawn " + str(cls))
    return a


def destroy_actor(a):
    s = actor_subsystem()
    if s:
        s.destroy_actor(a)
    else:
        unreal.EditorLevelLibrary.destroy_actor(a)


def tag_actor(a, cfg, *extra, folder=None, label=None):
    tags = list(a.get_editor_property("tags") or [])
    for t in (cfg.ACTOR_TAG,) + extra:
        if t and unreal.Name(t) not in tags:
            tags.append(unreal.Name(t))
    a.set_editor_property("tags", tags)
    if label:
        a.set_actor_label(label)
    if folder:
        a.set_folder_path(cfg.OUTLINER_ROOT + "/" + folder)


def tagged_actors(cfg, tag):
    """actors that carry BOTH the GS_Auto tag and `tag` (so hand-placed actors are never touched)"""
    want = {str(cfg.ACTOR_TAG), str(tag)}
    out = []
    for a in all_level_actors():
        try:
            tags = {str(t) for t in a.get_editor_property("tags")}
        except Exception:
            continue
        if want <= tags:
            out.append(a)
    return out


def not_streamed(a):
    """Keep an actor loaded whatever the World Partition streaming does (georeference, tilesets, clip polygon, sun,
    PlayerStart): by default every actor in an Open World level is 'spatially loaded' and unloads when the player
    drives away from where it stands, which would switch off the sun or the Google tiles mid-drive."""
    for prop in ("is_spatially_loaded", "b_is_spatially_loaded"):
        try:
            a.set_editor_property(prop, False)
            return True
        except Exception:
            pass
    warn("could not clear 'Is Spatially Loaded' on %s: untick it by hand (Details > World Partition)" % a.get_actor_label())
    return False


_loaded_once = False


def load_unloaded_gs_actors(force=False):
    """World Partition: get_all_level_actors() only returns LOADED actors. Actors these scripts made earlier that are
    unloaded right now (e.g. after an editor restart, before the regions are loaded) would not be found, not removed,
    and spawned a second time. So load every actor descriptor whose label starts with SM_ / GS_ / LandscapeStreamingProxy
    first, when this engine exposes the World Partition library; else warn (SETUP.md: load all regions before a re-run)."""
    global _loaded_once
    if _loaded_once and not force:
        return None
    _loaded_once = True
    lib = getattr(unreal, "WorldPartitionBlueprintLibrary", None)
    if lib is None or not hasattr(lib, "get_actor_descs"):
        return None
    try:
        descs = list(lib.get_actor_descs())
    except Exception as e:
        warn("World Partition: could not list actor descriptors (%s). Before re-running, open Window > World "
             "Partition > World Partition Editor, select all cells and Load them." % e)
        return None
    loaded = {a.get_actor_label() for a in all_level_actors()}
    want = []
    for d in descs:
        label = str(getattr(d, "label", "") or "")
        if (label.startswith("SM_") or label.startswith("GS_") or "LandscapeStreamingProxy" in str(getattr(d, "native_class", "")) ) and label not in loaded:
            want.append(d)
    if not want:
        return 0
    try:
        lib.load_actors([d.guid for d in want])
        log("World Partition: loaded %d unloaded Grammar Streets actors before changing them" % len(want))
    except Exception as e:
        warn("World Partition: %d Grammar Streets actors are UNLOADED and could not be loaded from Python (%s). "
             "Load all regions in the World Partition Editor, then run again, or they will be duplicated." % (len(want), e))
    return len(want)


def remove_tagged(cfg, tag):
    load_unloaded_gs_actors()
    old = tagged_actors(cfg, tag)
    for a in old:
        destroy_actor(a)
    return len(old)


# ---- assets -----------------------------------------------------------------------------------------------------
def asset_exists(path):
    return unreal.EditorAssetLibrary.does_asset_exist(path)


def load(path):
    return unreal.load_asset(path) if path else None


def ensure_dir(path):
    if not unreal.EditorAssetLibrary.does_directory_exist(path):
        unreal.EditorAssetLibrary.make_directory(path)


def asset_tools():
    return unreal.AssetToolsHelpers.get_asset_tools()


def create_asset(name, folder, cls, factory=None):
    ensure_dir(folder)
    p = folder + "/" + name
    if asset_exists(p):
        return load(p)
    return asset_tools().create_asset(name, folder, cls, factory)


def save_dir(path):
    unreal.EditorAssetLibrary.save_directory(path, only_if_is_dirty=True, recursive=True)


def set_props(obj, props, what=""):
    """set editor properties that may not exist in every engine version; return the names that failed"""
    failed = []
    for k, v in props.items():
        try:
            obj.set_editor_property(k, v)
        except Exception:
            failed.append(k)
    if failed and what:
        warn(what + ": properties not available in this engine version: " + ", ".join(failed))
    return failed


def enum_value(enum_name, *names):
    e = getattr(unreal, enum_name, None)
    if e is None:
        return None
    for n in names:
        v = getattr(e, n, None)
        if v is not None:
            return v
    return None


# ---- components on a placed actor -------------------------------------------------------------------------------
def add_component(actor, comp_class, name=None):
    """Add a component to an actor that is already in the level (not a Blueprint).

    UE 5 does this through SubobjectDataSubsystem (the same thing the Details panel's '+ Add' button uses).
    Returns the component, or None when this engine build does not expose it; callers then fall back.
    """
    sds_cls = getattr(unreal, "SubobjectDataSubsystem", None)
    lib = getattr(unreal, "SubobjectDataBlueprintFunctionLibrary", None)
    if sds_cls is None or lib is None:
        return None
    try:
        sds = unreal.get_engine_subsystem(sds_cls)
        handles = sds.k2_gather_subobject_data_for_instance(actor)
        if not handles:
            return None
        # attach under the root component if there is one (handles[0] = the actor, handles[1] = its root);
        # try the actor itself as the parent when that is refused
        comp, handle = None, None
        for parent in (handles[1:2] + handles[0:1]) if len(handles) > 1 else handles[0:1]:
            params = unreal.AddNewSubobjectParams(parent_handle=parent, new_class=comp_class, blueprint_context=None)
            res = sds.add_new_subobject(params)
            handle = res[0] if isinstance(res, (tuple, list)) else res
            try:
                comp = lib.get_object(lib.get_data(handle))
            except Exception:
                comp = None
            if comp is not None:
                break
        if comp and name:
            try:
                sds.rename_subobject(handle, unreal.Text(name))
            except Exception:
                pass
        return comp
    except Exception as e:
        warn("adding a %s to %s failed: %s" % (comp_class, actor.get_actor_label(), e))
        return None


# ---- progress ---------------------------------------------------------------------------------------------------
class Progress:
    """unreal.ScopedSlowTask with a cancel button; also works outside the editor (tests) as a no-op."""

    def __init__(self, total, title):
        self.total = max(1, total)
        self.task = unreal.ScopedSlowTask(self.total, title)

    def __enter__(self):
        self.task.__enter__()
        self.task.make_dialog(True)
        return self

    def step(self, text=""):
        self.task.enter_progress_frame(1, text)

    def cancelled(self):
        return self.task.should_cancel()

    def __exit__(self, *a):
        return self.task.__exit__(*a)


# ---- 3x3 maths for the axis check -------------------------------------------------------------------------------
def mat_vec(m, v):
    return [sum(m[r][c] * v[c] for c in range(3)) for r in range(3)]


def det3(m):
    return (m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
            + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]))


def transpose(m):
    return [[m[c][r] for c in range(3)] for r in range(3)]


def signed_permutations():
    import itertools
    for perm in itertools.permutations(range(3)):
        for signs in itertools.product((1, -1), repeat=3):
            m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
            for r in range(3):
                m[r][perm[r]] = signs[r]
            yield m


def box_transform(m, s, bmin, bmax):
    corners = [[(bmax if (k >> i) & 1 else bmin)[i] for i in range(3)] for k in range(8)]
    pts = [[s * c for c in mat_vec(m, p)] for p in corners]
    return [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]


def rotator_from_matrix(m):
    """rotation whose X/Z axes are rows 0/2 of m (UE row-vector convention)"""
    # yaw/pitch/roll from the matrix (FRotationMatrix -> FRotator); plain maths, checked by tests/run_stub.py
    pitch = math.degrees(math.atan2(m[0][2], math.hypot(m[0][0], m[0][1])))
    yaw = math.degrees(math.atan2(m[0][1], m[0][0]))
    sy, cy = math.sin(math.radians(yaw)), math.cos(math.radians(yaw))
    sp, cp = math.sin(math.radians(pitch)), math.cos(math.radians(pitch))
    # FRotationMatrix: Z row = cos(roll) * Zbase + sin(roll) * Ybase, with the roll-free axes below
    zbase, ybase = [-sp * cy, -sp * sy, cp], [-sy, cy, 0.0]
    roll = math.degrees(math.atan2(sum(m[2][i] * ybase[i] for i in range(3)), sum(m[2][i] * zbase[i] for i in range(3))))
    return rot(yaw=yaw, pitch=pitch, roll=roll)
