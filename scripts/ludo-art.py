#!/usr/bin/env python3
"""Regenerates Street Ludo icons and the social preview image (needs Pillow and macOS fonts).
   python3 scripts/ludo-art.py"""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import os

OUT = 'public'
FONT = '/System/Library/Fonts/Supplemental/Arial Black.ttf'
RED, GREEN, YELLOW, BLUE = (225, 29, 72), (22, 163, 74), (234, 179, 8), (37, 99, 235)
DARK = {RED: (159, 18, 57), GREEN: (22, 101, 52), YELLOW: (161, 98, 7), BLUE: (30, 64, 175)}

def gradient(w, h, c1, c2):
    img = Image.new('RGB', (w, h))
    px = img.load()
    for y in range(h):
        for x in range(w):
            t = (x / w * 0.5 + y / h * 0.5)
            px[x, y] = tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3))
    return img

def board(size):
    """A simplified 15x15 Ludo board, drawn at 3x and scaled down."""
    s = size * 3
    b = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    g = ImageDraw.Draw(b)
    c = s / 15
    g.rounded_rectangle((0, 0, s - 1, s - 1), int(c * 0.6), fill=(248, 250, 252, 255))
    for (r, col), colour in (((0, 0), RED), ((0, 9), GREEN), ((9, 9), YELLOW), ((9, 0), BLUE)):
        x, y = col * c, r * c
        g.rounded_rectangle((x + c * 0.15, y + c * 0.15, x + 6 * c - c * 0.15, y + 6 * c - c * 0.15), int(c * 0.5), fill=colour + (255,))
        g.rounded_rectangle((x + c, y + c, x + 5 * c, y + 5 * c), int(c * 0.5), fill=(255, 255, 255, 255))
        for dx, dy in ((1.6, 1.6), (3.4, 1.6), (1.6, 3.4), (3.4, 3.4)):
            cx, cy, rr = x + dx * c + c * 0.5, y + dy * c + c * 0.5 - c * 0.5, c * 0.62
            cy = y + dy * c + c * 0.5 - c * 0.5 + c * 0.5
            g.ellipse((cx - rr, cy - rr + c * 0.12, cx + rr, cy + rr + c * 0.12), fill=DARK[colour] + (255,))
            g.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), fill=colour + (255,), outline=(255, 255, 255, 255), width=int(c * 0.12))
    # home columns
    for i in range(1, 6):
        g.rectangle((i * c, 7 * c, (i + 1) * c, 8 * c), fill=RED + (255,))
        g.rectangle((7 * c, i * c, 8 * c, (i + 1) * c), fill=GREEN + (255,))
        g.rectangle(((14 - i) * c, 7 * c, (15 - i) * c, 8 * c), fill=YELLOW + (255,))
        g.rectangle((7 * c, (14 - i) * c, 8 * c, (15 - i) * c), fill=BLUE + (255,))
    # centre
    m = 7.5 * c
    g.polygon([(6 * c, 6 * c), (m, m), (6 * c, 9 * c)], fill=RED + (255,))
    g.polygon([(6 * c, 6 * c), (9 * c, 6 * c), (m, m)], fill=GREEN + (255,))
    g.polygon([(9 * c, 6 * c), (9 * c, 9 * c), (m, m)], fill=YELLOW + (255,))
    g.polygon([(6 * c, 9 * c), (9 * c, 9 * c), (m, m)], fill=BLUE + (255,))
    return b.resize((size, size), Image.LANCZOS)

def shadowed(base, im, xy, blur=16, alpha=140, dy=14):
    pad = blur * 3
    sh = Image.new('RGBA', (im.width + pad * 2, im.height + pad * 2), (0, 0, 0, 0))
    mask = Image.new('L', sh.size, 0)
    mask.paste(im.getchannel('A').point(lambda a: alpha if a > 0 else 0), (pad, pad))
    sh.putalpha(mask.filter(ImageFilter.GaussianBlur(blur)))
    base.paste(sh, (xy[0] - pad, xy[1] - pad + dy), sh)
    base.paste(im, xy, im)

def icon(size):
    img = gradient(size, size, (76, 29, 149), (15, 10, 40)).convert('RGBA')
    b = board(int(size * 0.8)).rotate(-6, resample=Image.BICUBIC, expand=True)
    shadowed(img, b, ((size - b.width) // 2, (size - b.height) // 2 - size // 60), blur=max(3, size // 40), dy=size // 40)
    return img.convert('RGB')

os.makedirs(f'{OUT}/ludo', exist_ok=True)
for name, size in (('icon-192', 192), ('icon-512', 512), ('apple-touch-icon', 180), ('favicon-32', 32)):
    icon(max(size, 256)).resize((size, size), Image.LANCZOS).save(f'{OUT}/ludo/{name}.png')

W, H = 1200, 630
img = gradient(W, H, (76, 29, 149), (12, 8, 32)).convert('RGBA')
glow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
ImageDraw.Draw(glow).ellipse((640, 40, 1180, 600), fill=(251, 191, 36, 60))
img = Image.alpha_composite(img, glow.filter(ImageFilter.GaussianBlur(70)))
g = ImageDraw.Draw(img)
f_big, f_mid, f_small = ImageFont.truetype(FONT, 124), ImageFont.truetype(FONT, 34), ImageFont.truetype(FONT, 25)
g.text((70, 150), 'STREET', font=f_big, fill=(253, 224, 71, 255))
g.text((70, 270), 'LUDO', font=f_big, fill=(255, 255, 255, 255))
g.text((74, 430), 'Roll a 6. Race all four home.', font=f_mid, fill=(221, 214, 254, 255))
g.text((74, 490), 'Free · 2–4 players · bots or pass & play', font=f_small, fill=(196, 181, 253, 255))
g.text((74, 560), 'jackattackstreets.com/ludo', font=f_small, fill=(251, 191, 36, 255))
b = board(440).rotate(-8, resample=Image.BICUBIC, expand=True)
shadowed(img, b, (700, (H - b.height) // 2))
img.convert('RGB').save(f'{OUT}/og-ludo.png', optimize=True)
print('done')
