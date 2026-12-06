# Grammar Streets -> UE5: what "press Play" needs in a fresh Open World level.
#
#   * a PlayerStart at the game's own spawn (spawns.json "playerCar": Gregory Terrace outside Brisbane Grammar
#     School, facing along the street), lifted PLAYER_START_LIFT_CM so the car drops onto the road
#   * the level's GameMode override = the Vehicle template's GameMode (so Play gives you the drivable car)
#   * TargetPoints for the game's respawn points (tag GS_Respawn) for later Blueprint use
# Re-running replaces what it made (tag GS_Auto + GS_Game).
import os

import unreal

try:
    import gs_common as G
except ImportError:
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import gs_common as G

TAG = "GS_Game"


def find_game_mode(cfg):
    for path in cfg.GAME_MODE_CANDIDATES:
        try:
            c = unreal.load_class(None, path)
            if c:
                return c, path
        except Exception:
            pass
    # search the template's folder for any GameMode Blueprint
    for root in ("/Game/VehicleTemplate", "/Game"):
        if not unreal.EditorAssetLibrary.does_directory_exist(root):
            continue
        for a in unreal.EditorAssetLibrary.list_assets(root, recursive=True, include_folder=False):
            name = os.path.basename(a).split(".")[0]
            if "GameMode" in name and "Vehicle" in a:
                c = unreal.EditorAssetLibrary.load_blueprint_class(a.split(".")[0])
                if c:
                    return c, a
    return None, None


def run(cfg=None):
    cfg = cfg or G.config()
    rep = {"removed": G.remove_tagged(cfg, TAG)}
    sp = G.read_json(G.out_path(cfg, "placements", "spawns.json"), required=False)
    if sp is None:
        G.warn("no placements/spawns.json: PlayerStart not placed")
    else:
        s = sp.get(cfg.PLAYER_START_FROM) or sp.get("player")
        loc = G.vec(s["X"], s["Y"], s["Z"] + cfg.PLAYER_START_LIFT_CM)
        # remove the template's own PlayerStarts (Play would pick any of them)
        others = [a for a in G.all_level_actors() if a.get_class().get_name() == "PlayerStart"]
        if others and cfg.REMOVE_OTHER_PLAYER_STARTS:
            for a in others:
                G.destroy_actor(a)
            rep["removedPlayerStarts"] = len(others)
        elif others:
            G.warn("%d other PlayerStart(s) in the level: Play may start there; delete them for Gregory Terrace" % len(others))
        ps = G.spawn_actor(unreal.PlayerStart, loc, G.rot(yaw=s.get("yaw", 0.0)))
        G.tag_actor(ps, cfg, TAG, folder="Game", label="GS_PlayerStart")
        G.not_streamed(ps)   # (World Partition: always loaded, wherever the player is)
        rep["playerStart"] = [s["X"], s["Y"], s["Z"], s.get("yaw", 0.0), s.get("note", "")]
        for i, r in enumerate(sp.get("respawn") or []):
            tp = G.spawn_actor(unreal.TargetPoint, G.vec(r["X"], r["Y"], r["Z"] + 50), G.rot(yaw=r.get("yaw", 0.0)))
            G.tag_actor(tp, cfg, TAG, "GS_Respawn", folder="Game", label="GS_Respawn_%d" % i)
            G.not_streamed(tp)
        rep["respawnPoints"] = len(sp.get("respawn") or [])
    cls, path = find_game_mode(cfg)
    if cls:
        ws = G.editor_world().get_world_settings()
        if not G.set_props(ws, {"default_game_mode": cls}):
            rep["gameMode"] = path
        else:
            G.warn("set World Settings > GameMode Override to the Vehicle template GameMode by hand")
    else:
        G.warn("Vehicle template GameMode not found (create the project from Games > Vehicle, or add the "
               "Vehicle feature pack): set World Settings > GameMode Override by hand")
    G.write_report("game_setup.json", rep)
    G.log("game setup:", rep)
    return rep


if __name__ == "__main__":
    run()
