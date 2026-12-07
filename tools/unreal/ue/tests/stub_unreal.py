# A small fake of Unreal's `unreal` Python module, ONLY for checking the Grammar Streets editor scripts outside
# the editor (python3 tools/unreal/ue/tests/run_stub.py). It is deliberately strict where our scripts could be
# wrong in ways a real editor would reject quietly: material pin names are checked against the pins those
# expression classes have, enum members must exist, and names not modelled here are simply absent (so the scripts'
# getattr fallbacks are exercised, not hidden). It says nothing about whether the real UE API behaves the same:
# every call it models is listed in the report as "untested in a real editor".
import json
import math
import os
import struct
import sys
import types

M = types.ModuleType("unreal")
LOG = {"log": [], "warning": [], "error": []}
CALLS = {}
STATE = {"assets": {}, "actors": [], "importer_axes": "identity", "saved": None}


def _count(name):
    CALLS[name] = CALLS.get(name, 0) + 1


def log(s):
    LOG["log"].append(s)


def log_warning(s):
    LOG["warning"].append(s)


def log_error(s):
    LOG["error"].append(s)


M.log, M.log_warning, M.log_error = log, log_warning, log_error


# ---- value types --------------------------------------------------------------------------------------------------
class Vector:
    def __init__(self, x=0.0, y=0.0, z=0.0):
        self.x, self.y, self.z = float(x), float(y), float(z)

    def __repr__(self):
        return "V(%.1f,%.1f,%.1f)" % (self.x, self.y, self.z)


class Rotator:
    def __init__(self, roll=0.0, pitch=0.0, yaw=0.0):
        self.roll, self.pitch, self.yaw = float(roll), float(pitch), float(yaw)

    def rotator(self):
        return self


class LinearColor:
    def __init__(self, r=0, g=0, b=0, a=1):
        self.r, self.g, self.b, self.a = r, g, b, a


class Transform:
    def __init__(self, location=None, rotation=None, scale=None):
        self.translation, self.rotation, self.scale3d = location or Vector(), rotation or Rotator(), scale or Vector(1, 1, 1)


class Name(str):
    pass


class Text(str):
    pass


class Box:
    def __init__(self, mn, mx):
        self.min, self.max = Vector(*mn), Vector(*mx)


for _n, _c in (("Vector", Vector), ("Rotator", Rotator), ("LinearColor", LinearColor), ("Transform", Transform),
               ("Name", Name), ("Text", Text)):
    setattr(M, _n, _c)


class Enum:
    def __init__(self, name, members):
        self._name, self._m = name, set(members)

    def __getattr__(self, k):
        if k.startswith("_"):
            raise AttributeError(k)
        if k not in self._m:
            raise AttributeError("%s has no member %s" % (self._name, k))
        return "%s.%s" % (self._name, k)


ENUMS = {
    "MaterialProperty": ["MP_BASE_COLOR", "MP_ROUGHNESS", "MP_METALLIC", "MP_NORMAL", "MP_AMBIENT_OCCLUSION", "MP_SPECULAR",
                         "MP_EMISSIVE_COLOR", "MP_OPACITY_MASK", "MP_OPACITY"],
    "MaterialSamplerType": ["SAMPLERTYPE_COLOR", "SAMPLERTYPE_NORMAL", "SAMPLERTYPE_MASKS", "SAMPLERTYPE_LINEAR_COLOR", "SAMPLERTYPE_GRAYSCALE"],
    "TextureCompressionSettings": ["TC_DEFAULT", "TC_NORMALMAP", "TC_MASKS", "TC_GRAYSCALE"],
    "TextureGroup": ["TEXTUREGROUP_WORLD", "TEXTUREGROUP_WORLD_NORMAL_MAP"],
    "CollisionTraceFlag": ["CTF_USE_DEFAULT", "CTF_USE_SIMPLE_AND_COMPLEX", "CTF_USE_SIMPLE_AS_COMPLEX", "CTF_USE_COMPLEX_AS_SIMPLE"],
    "ComponentMobility": ["STATIC", "STATIONARY", "MOVABLE"],
    "SplineCoordinateSpace": ["LOCAL", "WORLD"],
    "SplinePointType": ["LINEAR", "CURVE", "CONSTANT", "CURVE_CLAMPED", "CURVE_CUSTOM_TANGENT"],
    "BlendMode": ["BLEND_OPAQUE", "BLEND_MASKED", "BLEND_TRANSLUCENT"],
    "LandscapeLayerBlendType": ["LB_WEIGHT_BLEND", "LB_ALPHA_BLEND", "LB_HEIGHT_BLEND"],
    "MaterialShadingModel": ["MSM_DEFAULT_LIT", "MSM_SINGLE_LAYER_WATER"],
    "TilesetSource": ["FROM_CESIUM_ION", "FROM_URL"],
    "OriginPlacement": ["CARTOGRAPHIC_ORIGIN", "TRUE_ORIGIN"],
    "TraceTypeQuery": ["TRACE_TYPE_QUERY1"],
    "DrawDebugTrace": ["NONE"],
    "NaniteFallbackTarget": ["AUTO", "PERCENT_TRIANGLES", "RELATIVE_ERROR"],
    "InterchangeForceMeshType": ["IFMT_NONE", "IFMT_STATIC_MESH", "IFMT_SKELETAL_MESH"],
    "SamplerSourceMode": ["SSM_FROM_TEXTURE_ASSET", "SSM_WRAP_WORLD_GROUP_SETTINGS", "SSM_CLAMP_WORLD_GROUP_SETTINGS"],
    "CustomMaterialOutputType": ["CMOT_FLOAT1", "CMOT_FLOAT2", "CMOT_FLOAT3", "CMOT_FLOAT4"],
}
for _n, _m in ENUMS.items():
    setattr(M, _n, Enum(_n, _m))


# ---- objects --------------------------------------------------------------------------------------------------------
class _Class:
    def __init__(self, n):
        self._n = n

    def get_name(self):
        return self._n


class Object:
    PROPS = None   # None = any property allowed; a set = only these (strict)

    def __init__(self, *a, **kw):
        self._p = {}
        self._name = kw.pop("_name", type(self).__name__)
        self._path = None
        for k, v in kw.items():
            self.set_editor_property(k, v)

    def set_editor_property(self, k, v):
        if self.PROPS is not None and k not in self.PROPS:
            raise Exception("%s has no property %s" % (type(self).__name__, k))
        _count("%s.set_editor_property(%s)" % (type(self).__name__, k))
        self._p[k] = v

    def get_editor_property(self, k):
        if self.PROPS is not None and k not in self.PROPS:
            raise Exception("%s has no property %s" % (type(self).__name__, k))
        return self._p.get(k)

    def get_class(self):
        return _Class(type(self).__name__)

    def get_name(self):
        return self._name

    def get_path_name(self):
        return self._path or ("/Transient/" + self._name)


def _cls(name, base=Object, props=None, **methods):
    c = type(name, (base,), dict(methods))
    if props is not None:
        c.PROPS = set(props)
    setattr(M, name, c)
    return c


class Asset(Object):
    pass


M.Object = Object
_cls("MaterialInterface", Asset)
_cls("Material", M.MaterialInterface)
_cls("MaterialInstanceConstant", M.MaterialInterface)
_cls("Texture", Asset)
_cls("Texture2D", M.Texture)
_cls("MaterialFactoryNew")
_cls("MaterialInstanceConstantFactoryNew")
_cls("LandscapeLayerInfoObject", Asset, props=["layer_name", "no_weight_blend"])
_cls("LayerBlendInput")
_cls("CustomInput")
_cls("BodySetup", props=["collision_trace_flag"])
_cls("NaniteSettings", props=["enabled", "fallback_target", "fallback_percent_triangles", "keep_percent_triangles"])
_cls("MeshBuildSettings", props=["use_full_precision_u_vs", "recompute_normals", "recompute_tangents", "use_mikk_t_space",
                                 "generate_lightmap_u_vs", "remove_degenerates"])


class StaticMaterial(Object):
    PROPS = {"material_slot_name", "imported_material_slot_name", "material_interface"}


class StaticMesh(Asset):
    def __init__(self, **kw):
        super().__init__(**kw)
        self._p.setdefault("nanite_settings", M.NaniteSettings(enabled=False, fallback_percent_triangles=0.5))
        self._p.setdefault("body_setup", M.BodySetup(collision_trace_flag="CollisionTraceFlag.CTF_USE_DEFAULT"))
        self._box = ([0, 0, 0], [0, 0, 0])

    def set_material(self, i, mi):
        _count("StaticMesh.set_material")
        self._p["static_materials"][i].set_editor_property("material_interface", mi)

    def get_bounding_box(self):
        return Box(*self._box)


M.StaticMesh = StaticMesh


# ---- asset store ----------------------------------------------------------------------------------------------------
def _norm(p):
    p = str(p)
    base = p.rsplit("/", 1)
    if len(base) == 2 and "." in base[1]:
        p = base[0] + "/" + base[1].split(".")[0]
    return p


def _put(path, obj):
    obj._path = path + "." + path.rsplit("/", 1)[1]
    obj._name = path.rsplit("/", 1)[1]
    STATE["assets"][path] = obj
    return obj


class EditorAssetLibrary:
    @staticmethod
    def does_asset_exist(p):
        return _norm(p) in STATE["assets"]

    @staticmethod
    def does_directory_exist(p):
        return True

    @staticmethod
    def make_directory(p):
        return True

    @staticmethod
    def list_assets(p, recursive=True, include_folder=False):
        return [k for k in STATE["assets"] if k.startswith(p.rstrip("/") + "/")]

    @staticmethod
    def save_directory(*a, **k):
        _count("save_directory")

    @staticmethod
    def save_loaded_asset(*a, **k):
        _count("save_loaded_asset")
        return True

    @staticmethod
    def rename_asset(a, b):
        o = STATE["assets"].pop(_norm(a))
        _put(_norm(b), o)
        return True

    @staticmethod
    def delete_asset(p):
        return STATE["assets"].pop(_norm(p), None) is not None

    @staticmethod
    def load_blueprint_class(p):
        return None


M.EditorAssetLibrary = EditorAssetLibrary


def load_asset(p):
    if not p:
        return None
    if str(p).startswith("/Engine/BasicShapes/"):
        k = _norm(p)
        if k not in STATE["assets"]:
            _put(k, StaticMesh())
    return STATE["assets"].get(_norm(p))


M.load_asset = load_asset


def load_class(outer, path):
    return getattr(M, path.rsplit(".", 1)[-1], None) if path.startswith("/Script/") else None


M.load_class = load_class


def _read_glb(fn):
    with open(fn, "rb") as f:
        b = f.read()
    n = struct.unpack_from("<I", b, 12)[0]
    j = json.loads(b[20:20 + n])
    mats = [m.get("name", "") for m in j.get("materials", [])]
    slots, mn, mx = [], [1e18] * 3, [-1e18] * 3
    for mesh in j["meshes"]:
        for p in mesh["primitives"]:
            slots.append(mats[p["material"]] if "material" in p else "")
            a = j["accessors"][p["attributes"]["POSITION"]]
            mn = [min(mn[i], a["min"][i]) for i in range(3)]
            mx = [max(mx[i], a["max"][i]) for i in range(3)]
    return slots, mn, mx


def _importer(p):
    """what a glTF importer does to a glTF point (x, y, z metres): 'identity' = coords.mjs toUE"""
    x, y, z = p
    X, Y, Z = 100 * x, 100 * z, 100 * y
    mode = STATE["importer_axes"]
    if mode == "rot90":       # e.g. a 'force front X axis' style option: +90 deg yaw
        X, Y = -Y, X
    elif mode == "mirror":
        Y = -Y
    elif mode == "metres":
        X, Y, Z = X / 100, Y / 100, Z / 100
    return [X, Y, Z]


class AssetImportTask(Object):
    PROPS = {"filename", "destination_path", "destination_name", "automated", "replace_existing", "replace_existing_settings",
             "save", "options", "imported_object_paths"}

    def get_objects(self):
        return [load_asset(p) for p in (self._p.get("imported_object_paths") or [])]


M.AssetImportTask = AssetImportTask


class AssetTools:
    def create_asset(self, name, folder, cls, factory):
        _count("create_asset(%s)" % cls.__name__)
        return _put(folder + "/" + name, cls())

    def import_asset_tasks(self, tasks):
        for t in tasks:
            fn = t.get_editor_property("filename")
            dest = t.get_editor_property("destination_path") + "/" + t.get_editor_property("destination_name")
            if fn.endswith(".glb"):
                _count("import glb")
                slots, mn, mx = _read_glb(fn)
                sm = StaticMesh(static_materials=[StaticMaterial(material_slot_name=Name(s)) for s in slots])
                corners = [_importer([(mx if (k >> i) & 1 else mn)[i] for i in range(3)]) for k in range(8)]
                sm._box = ([min(c[i] for c in corners) for i in range(3)], [max(c[i] for c in corners) for i in range(3)])
                sm._glb = fn
                _put(dest, sm)
                # the importer's own materials, which import_meshes deletes again
                _put(t.get_editor_property("destination_path") + "/MI_glTF_" + (slots[0] if slots else "x"), M.MaterialInstanceConstant())
                t.set_editor_property("imported_object_paths", [sm._path])
            elif fn.endswith(".png"):
                _count("import png")
                _put(dest, M.Texture2D())
                t.set_editor_property("imported_object_paths", [dest])


class AssetToolsHelpers:
    @staticmethod
    def get_asset_tools():
        return AssetTools()


M.AssetToolsHelpers = AssetToolsHelpers


# ---- materials ------------------------------------------------------------------------------------------------------
PINS = {
    "MaterialExpressionMultiply": {"A", "B"}, "MaterialExpressionAdd": {"A", "B"}, "MaterialExpressionDivide": {"A", "B"},
    "MaterialExpressionDotProduct": {"A", "B"}, "MaterialExpressionLinearInterpolate": {"A", "B", "Alpha"},
    "MaterialExpressionComponentMask": {""}, "MaterialExpressionAbs": {""}, "MaterialExpressionPower": {"Base", "Exp"},
    "MaterialExpressionTextureSampleParameter2D": {"UVs"}, "MaterialExpressionStaticSwitchParameter": {"True", "False"},
    # Custom: its pins are the names of its CustomInputs (checked against them below)
}
EXPR_PROPS = {
    "MaterialExpressionScalarParameter": {"parameter_name", "default_value", "group"},
    "MaterialExpressionVectorParameter": {"parameter_name", "default_value", "group"},
    "MaterialExpressionStaticSwitchParameter": {"parameter_name", "default_value", "group"},
    "MaterialExpressionTextureSampleParameter2D": {"parameter_name", "texture", "sampler_type", "group", "sampler_source"},
    "MaterialExpressionCustom": {"code", "description", "output_type", "inputs"},
    "MaterialExpressionComponentMask": {"r", "g", "b", "a"},
    "MaterialExpressionConstant": {"r"}, "MaterialExpressionConstant3Vector": {"constant"},
    "MaterialExpressionTextureCoordinate": {"coordinate_index"},
    "MaterialExpressionLandscapeLayerCoords": {"mapping_scale"},
    "MaterialExpressionLandscapeLayerBlend": {"layers"},
}
for _n in ["Multiply", "Add", "Divide", "DotProduct", "LinearInterpolate", "ComponentMask", "Abs", "Power",
           "TextureSampleParameter2D", "StaticSwitchParameter", "ScalarParameter", "VectorParameter", "Constant",
           "Constant3Vector", "TextureCoordinate", "WorldPosition", "VertexNormalWS", "VertexColor", "Time",
           "LandscapeLayerBlend", "LandscapeLayerCoords", "LandscapeVisibilityMask", "Custom"]:
    _cls("MaterialExpression" + _n, props=EXPR_PROPS.get("MaterialExpression" + _n, set()))


class MaterialEditingLibrary:
    @staticmethod
    def create_material_expression(m, cls, x, y):
        _count("create_material_expression")
        return cls()

    @staticmethod
    def connect_material_expressions(a, a_out, b, b_in):
        _count("connect_material_expressions")
        cn = type(b).__name__
        if cn == "MaterialExpressionCustom":
            ok = b_in in {str(i.get_editor_property("input_name")) for i in (b.get_editor_property("inputs") or [])}
        elif cn == "MaterialExpressionLandscapeLayerBlend":
            ok = b_in in {"Layer " + str(l.get_editor_property("layer_name")) for l in b.get_editor_property("layers")}
        else:
            ok = b_in in PINS.get(cn, set())
        if not ok:
            LOG["error"].append("BAD PIN %s.%s" % (cn, b_in))
        return ok

    @staticmethod
    def connect_material_property(e, out, prop):
        _count("connect_material_property")
        return True

    @staticmethod
    def delete_all_material_expressions(m):
        pass

    @staticmethod
    def layout_material_expressions(m):
        pass

    @staticmethod
    def recompile_material(m):
        _count("recompile_material")

    @staticmethod
    def set_material_instance_parent(mi, p):
        mi.set_editor_property("parent", p)

    @staticmethod
    def set_material_instance_scalar_parameter_value(mi, k, v):
        mi._p["s:" + k] = v

    @staticmethod
    def set_material_instance_vector_parameter_value(mi, k, v):
        mi._p["v:" + k] = v

    @staticmethod
    def set_material_instance_texture_parameter_value(mi, k, v):
        mi._p["t:" + k] = v

    @staticmethod
    def set_material_instance_static_switch_parameter_value(mi, k, v):
        mi._p["b:" + k] = v

    @staticmethod
    def update_material_instance(mi):
        pass


M.MaterialEditingLibrary = MaterialEditingLibrary


# ---- actors / components --------------------------------------------------------------------------------------------
class ActorComponent(Object):
    pass


class SceneComponent(ActorComponent):
    def set_visibility(self, v, propagate=False):
        self._p["visible"] = bool(v)


class StaticMeshComponent(SceneComponent):
    def set_static_mesh(self, m):
        self._p["static_mesh"] = m

    def set_collision_profile_name(self, n):
        self._p["collision"] = n


class InstancedStaticMeshComponent(StaticMeshComponent):
    def add_instances(self, xf, ret, world):
        assert world is True
        self._p.setdefault("inst", []).extend(xf)

    def get_instance_count(self):
        return len(self._p.get("inst", []))

    def set_cull_distances(self, a, b):
        pass


class HierarchicalInstancedStaticMeshComponent(InstancedStaticMeshComponent):
    pass


class SplineComponent(SceneComponent):
    def set_spline_points(self, pts, space, update):
        self._p["pts"] = pts

    def set_spline_point_type(self, i, t, update):
        pass

    def set_closed_loop(self, c, update):
        self._p["closed"] = c


class CesiumPolygonRasterOverlay(ActorComponent):
    PROPS = {"polygons", "exclude_selected_tiles", "invert_selection"}


for _c in (ActorComponent, SceneComponent, StaticMeshComponent, InstancedStaticMeshComponent,
           HierarchicalInstancedStaticMeshComponent, SplineComponent, CesiumPolygonRasterOverlay):
    setattr(M, _c.__name__, _c)


class Actor(Object):
    def __init__(self, **kw):
        super().__init__(**kw)
        self._p["tags"] = []
        self._loc, self._rot, self._scale, self._label, self._folder, self._comps = Vector(), Rotator(), Vector(1, 1, 1), "", "", []

    def set_actor_label(self, s):
        self._label = s

    def get_actor_label(self):
        return self._label

    def set_folder_path(self, p):
        self._folder = p

    def get_actor_location(self):
        return self._loc

    def set_actor_location(self, v, sweep, teleport):
        self._loc = v

    def add_actor_world_offset(self, d, sweep, teleport):
        self._loc = Vector(self._loc.x + d.x, self._loc.y + d.y, self._loc.z + d.z)

    def set_actor_scale3d(self, v):
        self._scale = v

    def get_actor_scale3d(self):
        return self._scale

    def set_actor_hidden_in_game(self, h):
        self._p["hidden"] = h

    def get_components_by_class(self, cls):
        return [c for c in self._comps if isinstance(c, cls)]


class StaticMeshActor(Actor):
    def __init__(self, **kw):
        super().__init__(**kw)
        self._p["static_mesh_component"] = StaticMeshComponent()
        self._comps.append(self._p["static_mesh_component"])


class CesiumCartographicPolygon(Actor):
    PROPS = None

    def __init__(self, **kw):
        super().__init__(**kw)
        self._p["polygon"] = SplineComponent()
        self._comps.append(self._p["polygon"])


class CesiumGeoreference(Actor):
    def set_origin_longitude_latitude_height(self, v):
        self._p["origin"] = (v.x, v.y, v.z)


class Cesium3DTileset(Actor):
    pass


class CesiumSunSky(Actor):
    pass


for _c in (Actor, StaticMeshActor, CesiumCartographicPolygon, CesiumGeoreference, Cesium3DTileset, CesiumSunSky):
    setattr(M, _c.__name__, _c)
_cls("PlayerStart", Actor)
_cls("TargetPoint", Actor)
_cls("Landscape", Actor)
_cls("LandscapeStreamingProxy", Actor)


class WorldSettings(Object):
    PROPS = {"default_game_mode"}


class World(Object):
    def get_world_settings(self):
        return STATE.setdefault("ws", WorldSettings())


class EditorActorSubsystem:
    def spawn_actor_from_class(self, cls, loc, rot):
        _count("spawn_actor(%s)" % cls.__name__)
        a = cls()
        a._loc, a._rot = loc, rot
        STATE["actors"].append(a)
        return a

    def get_all_level_actors(self):
        return list(STATE["actors"])

    def destroy_actor(self, a):
        STATE["actors"].remove(a)


class UnrealEditorSubsystem:
    def get_editor_world(self):
        return World()


class StaticMeshEditorSubsystem:
    def get_lod_build_settings(self, mesh, lod):
        return mesh._p.setdefault("_bs", M.MeshBuildSettings(use_full_precision_u_vs=False, recompute_normals=True,
                                                            recompute_tangents=True, use_mikk_t_space=True, generate_lightmap_u_vs=True))

    def set_lod_build_settings(self, mesh, lod, bs):
        _count("set_lod_build_settings")
        mesh._p["_bs"] = bs


class LevelEditorSubsystem:
    def save_current_level(self):
        _count("save_current_level")


class _Handle:
    def __init__(self, obj):
        self.obj = obj


class SubobjectDataSubsystem:
    def k2_gather_subobject_data_for_instance(self, actor):
        return [_Handle(actor)] + [_Handle(c) for c in actor._comps[:1]]

    def add_new_subobject(self, params):
        actor = params._p["parent_handle"].obj
        actor = actor if isinstance(actor, Actor) else next(a for a in STATE["actors"] if params._p["parent_handle"].obj in a._comps)
        c = params._p["new_class"]()
        actor._comps.append(c)
        _count("add_new_subobject(%s)" % type(c).__name__)
        return (_Handle(c), Text(""))

    def rename_subobject(self, h, t):
        pass


class SubobjectDataBlueprintFunctionLibrary:
    @staticmethod
    def get_data(h):
        return h

    @staticmethod
    def get_object(d):
        return d.obj


_cls("AddNewSubobjectParams")
_SUBS = {}
for _c in (EditorActorSubsystem, UnrealEditorSubsystem, StaticMeshEditorSubsystem, LevelEditorSubsystem, SubobjectDataSubsystem):
    setattr(M, _c.__name__, _c)
M.SubobjectDataBlueprintFunctionLibrary = SubobjectDataBlueprintFunctionLibrary


def get_editor_subsystem(cls):
    return _SUBS.setdefault(cls, cls())


M.get_editor_subsystem = get_editor_subsystem
M.get_engine_subsystem = get_editor_subsystem


class ScopedSlowTask:
    def __init__(self, n, title=""):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def make_dialog(self, b=False):
        pass

    def enter_progress_frame(self, n=1, text=""):
        pass

    def should_cancel(self):
        return False


M.ScopedSlowTask = ScopedSlowTask


class Paths:
    @staticmethod
    def project_saved_dir():
        return STATE["saved"]


M.Paths = Paths


class SystemLibrary:
    @staticmethod
    def get_engine_version():
        return "5.5.0-stub"


M.SystemLibrary = SystemLibrary


class InterchangeGenericAssetsPipeline(Object):
    def __init__(self):
        super().__init__()
        tp = Object()
        mp = Object()
        mp._p["texture_pipeline"] = tp
        self._p.update(common_meshes_properties=Object(), mesh_pipeline=Object(), material_pipeline=mp)


M.InterchangeGenericAssetsPipeline = InterchangeGenericAssetsPipeline


class ProceduralMeshLibrary:
    @staticmethod
    def get_section_from_static_mesh(mesh, lod, section):
        """section 0 of the mesh as a correct importer would hand it over: positions through toUE (cm), normals
        through the same axis swap, triangle index order UNCHANGED (see coords.mjs WINDING)"""
        _count("get_section_from_static_mesh")
        with open(mesh._glb, "rb") as f:
            b = f.read()
        n = struct.unpack_from("<I", b, 12)[0]
        j = json.loads(b[20:20 + n])
        binoff = 20 + n + 8
        prim = j["meshes"][0]["primitives"][0]

        def acc(i):
            a = j["accessors"][i]
            bv = j["bufferViews"][a["bufferView"]]
            off = binoff + bv.get("byteOffset", 0) + a.get("byteOffset", 0)
            comps = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[a["type"]]
            fmt = {5123: "H", 5125: "I", 5126: "f"}[a["componentType"]]
            size = struct.calcsize(fmt) * comps
            stride = bv.get("byteStride", size)
            return [struct.unpack_from("<%d%s" % (comps, fmt), b, off + k * stride) for k in range(a["count"])]
        pos = [Vector(*_importer(p)) for p in acc(prim["attributes"]["POSITION"])]
        nrm = [Vector(*_importer(q)) for q in acc(prim["attributes"]["NORMAL"])]
        idx = [t[0] for t in acc(prim["indices"])]
        return pos, idx, nrm, [], []


M.ProceduralMeshLibrary = ProceduralMeshLibrary


def install(saved_dir, importer_axes="identity"):
    STATE["saved"], STATE["importer_axes"] = saved_dir, importer_axes
    sys.modules["unreal"] = M
    return M
