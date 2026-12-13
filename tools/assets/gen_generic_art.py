#!/usr/bin/env python3
"""Generates the generic (invented) art that replaced photographed / look-alike assets:
title wordmark, Port Authority textures, favicon. Usage: python3 tools/assets/gen_generic_art.py  (needs Pillow)."""
import random, math, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter
R = os.path.join(os.path.dirname(__file__), '..', '..')
FONT = os.path.join(R, 'public/assets/ui/fonts/ChangaOne-Regular.ttf')
def F(sz): return ImageFont.truetype(FONT, sz)

def title():
    W, H = 1536, 1024
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    def centered(text, y, sz, fill, sh=True, spacing=0):
        f = F(sz); tw = d.textlength(text, font=f) + spacing * (len(text) - 1); x = (W - tw) / 2
        for ch in text:
            if sh: d.text((x + sz * .04, y + sz * .05), ch, font=f, fill=(0, 0, 0, 200))
            d.text((x, y), ch, font=f, fill=fill); x += d.textlength(ch, font=f) + spacing
    # a plain two-line wordmark: warm white "TIMES" over amber "SQUARE", with a rule and a skyline strip
    centered('TIMES', 250, 300, (245, 240, 228, 255), spacing=14)
    centered('SQUARE', 520, 230, (255, 178, 26, 255), spacing=10)
    d.rectangle((300, 884, 1236, 896), fill=(255, 178, 26, 255))
    rnd = random.Random(7); x = 300
    while x < 1236:
        w = rnd.randint(30, 70); h = rnd.randint(30, 110); d.rectangle((x, 880 - h, min(x + w, 1236), 880), fill=(245, 240, 228, 235)); x += w + 6
    im.save(os.path.join(R, 'public/assets/ui/times-square-title.webp'), quality=92, method=6)

def tower_bay():  # tiles on all edges (256 px then reduced): glass bays between pale mullions
    N = 128; im = Image.new('RGB', (N, N), (86, 98, 100)); d = ImageDraw.Draw(im)
    for gy in range(2):
        for gx in range(2):
            x0, y0 = gx * 64 + 6, gy * 64 + 8
            for yy in range(y0, y0 + 48):
                t = (yy - y0) / 48; c = (int(48 + 34 * t), int(66 + 30 * t), int(80 + 22 * t)); d.line((x0, yy, x0 + 51, yy), fill=c)
    d.line((0, 0, 0, N), fill=(120, 128, 126)); d.line((0, 0, N, 0), fill=(120, 128, 126)); d.line((64, 0, 64, N), fill=(120, 128, 126))
    d.line((0, 64, N, 64), fill=(120, 128, 126)); d.line((N - 1, 0, N - 1, N), fill=(120, 128, 126)); d.line((0, N - 1, N, N - 1), fill=(120, 128, 126))
    im.save(os.path.join(R, 'public/assets/world/port-authority/tower-bay.webp'), quality=90)

def concourse():  # 512x256: a long glazed terminal band, tiles horizontally
    W, H = 512, 256; im = Image.new('RGB', (W, H), (92, 66, 70)); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, W, 28), fill=(58, 44, 50)); d.rectangle((0, H - 30, W, H), fill=(58, 44, 50))
    for i in range(8):
        x0 = i * 64 + 4
        for yy in range(40, H - 40):
            t = (yy - 40) / (H - 80); d.line((x0, yy, x0 + 55, yy), fill=(int(70 + 40 * t), int(58 + 30 * t), int(66 + 24 * t)))
        d.rectangle((x0 + 4, 52, x0 + 51, 60), fill=(205, 170, 110))   # a lit sign strip per bay
        d.line((x0 - 2, 28, x0 - 2, H - 30), fill=(40, 32, 36), width=4)
    d.line((0, 28, W, 28), fill=(150, 120, 100)); d.line((0, H - 30, W, H - 30), fill=(150, 120, 100))
    im.save(os.path.join(R, 'public/assets/world/port-authority/concourse.webp'), quality=90)

def bakery():  # 192x88: a generic shop window with an invented "BAKE SHOP" fascia and a lit interior
    W, H = 192, 88; im = Image.new('RGB', (W, H), (150, 108, 56)); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, W, 22), fill=(122, 70, 40)); f = F(17); t = 'BAKE SHOP'; d.text(((W - d.textlength(t, font=f)) / 2, 1), t, font=f, fill=(250, 232, 190))
    for yy in range(26, H - 4):
        k = (yy - 26) / (H - 30); d.line((6, yy, W - 7, yy), fill=(int(214 - 40 * k), int(170 - 40 * k), int(100 - 30 * k)))
    for i in range(1, 4): d.line((6 + i * (W - 12) // 4, 26, 6 + i * (W - 12) // 4, H - 5), fill=(92, 60, 36), width=2)
    for i in range(3):
        for j in range(5): d.ellipse((14 + i * 46 + j * 6, 62 - j % 2 * 6, 24 + i * 46 + j * 6, 72 - j % 2 * 6), fill=(176, 108, 52))
    d.rectangle((0, H - 6, W, H), fill=(70, 46, 30))
    im.save(os.path.join(R, 'public/assets/world/port-authority/bakery-glass.webp'), quality=90)

def favicon():  # a plain amber square with a white spire-and-grid mark
    im = Image.new('RGBA', (64, 64), (16, 20, 28, 255)); d = ImageDraw.Draw(im)
    d.rectangle((6, 6, 57, 57), outline=(255, 178, 26, 255), width=4)
    d.rectangle((26, 14, 37, 50), fill=(245, 240, 228, 255)); d.polygon([(26, 14), (32, 6), (37, 14)], fill=(245, 240, 228, 255))
    d.rectangle((14, 34, 22, 50), fill=(245, 240, 228, 255)); d.rectangle((41, 28, 49, 50), fill=(245, 240, 228, 255))
    im.save(os.path.join(R, 'public/favicon.ico'), sizes=[(16, 16), (32, 32), (64, 64)])

if __name__ == '__main__':
    title(); tower_bay(); concourse(); bakery(); favicon()
