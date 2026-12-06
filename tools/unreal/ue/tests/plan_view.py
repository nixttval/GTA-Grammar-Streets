# Plan view of what the UE scripts would build (stub run), drawn in UE space: X east to the right, Y south down.
# Background: the exported heightmap at its landscape location. Overlaid: the world bounds of every placed mesh
# actor (from the GLB bounds the importer reports), placed props, the Cesium clip rectangle and the PlayerStart.
# If the frame handling were wrong anywhere, these would not line up with each other or with the terrain.
#   python3 tools/unreal/ue/tests/plan_view.py --placements DIR --png OUT.png
import json
import os
import sys

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import run_stub as R


def main():
    png = R.arg("--png", os.path.join(HERE, "plan_view.png"))
    S, tmp = R.fresh("identity")
    import build_all
    build_all.main(["materials", "meshes", "props", "game", "cesium"])
    L = json.load(open(os.path.join(R.OUT, "terrain", "landscape.json")))
    u = L["ueImport"]
    k = 0.25          # output pixels per metre
    x0, y0 = u["location"][0], u["location"][1]
    W, H = int(u["sizeM"][0] * k), int(u["sizeM"][1] * k)
    P = lambda X, Y: ((X - x0) / 100.0 * k, (Y - y0) / 100.0 * k)
    hm = Image.open(os.path.join(R.OUT, "terrain", "heightmap.png"))
    # 16-bit -> 8-bit shading of the height codes, resized so pixel (0, 0) = the landscape location
    hm = hm.point(lambda v: v * (1 / 256.0)).convert("L") if hm.mode.startswith("I") else hm.convert("L")
    lo, hi = L["heightmap"]["codeRange"]
    img = Image.eval(hm, lambda v: max(0, min(255, int((v * 256 - lo) / (hi - lo) * 200 + 30)))).resize((W, H)).convert("RGB")
    d = ImageDraw.Draw(img, "RGBA")
    col = {"Road": (30, 30, 30, 200), "Bldg": (200, 120, 60, 160), "Water": (40, 90, 220, 160), "Landmark": (255, 0, 255, 255)}
    for a in S.STATE["actors"]:
        tags = a._p["tags"]
        if "GS_Mesh" in tags:
            layer = next((t[9:] for t in tags if t.startswith("GS_Layer_")), "")
            if layer not in col:
                continue
            mesh = a._p["static_mesh_component"]._p["static_mesh"]
            (mn, mx) = mesh._box
            p0, p1 = P(a._loc.x + mn[0], a._loc.y + mn[1]), P(a._loc.x + mx[0], a._loc.y + mx[1])
            d.rectangle([p0, p1], outline=col[layer], width=2 if layer == "Landmark" else 1)
        if "GS_Props" in tags:
            for c in a._comps:
                for t in c._p.get("inst", [])[::1]:
                    x, y = P(t.translation.x, t.translation.y)
                    big = t.scale3d.z > 3
                    d.point((x, y), fill=(40, 200, 40, 255) if big else (255, 230, 0, 255))
    poly = next(a for a in S.STATE["actors"] if a._label == "GS_ClipPolygon")
    pts = [P(p.x, p.y) for p in poly._p["polygon"]._p["pts"]]
    d.line(pts + pts[:1], fill=(255, 0, 0, 255), width=2)
    ps = next(a for a in S.STATE["actors"] if a._label == "GS_PlayerStart")
    x, y = P(ps._loc.x, ps._loc.y)
    d.ellipse([x - 6, y - 6, x + 6, y + 6], outline=(0, 120, 255, 255), width=3)
    img.save(png)
    # a zoomed crop around the player start (BGS / Gregory Terrace), 600 m square
    c = img.crop((int(x - 75), int(y - 75), int(x + 75), int(y + 75))).resize((600, 600), Image.NEAREST)
    c.save(png.replace(".png", "_bgs.png"))
    print("wrote", png, img.size)


if __name__ == "__main__":
    main()
