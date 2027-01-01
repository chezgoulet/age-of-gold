#!/usr/bin/env python3
"""Cuts the icons of the packages from the doubloon.  python3 tools/make-icons.py <coin-transparent.png>   (needs Pillow)"""
import sys
from PIL import Image, ImageDraw

out = 'packaging/icons'
coin = Image.open(sys.argv[1]).convert('RGBA')
coin = coin.crop(coin.getbbox())
W = coin.width
# Small, the lettering is only noise: keep the skull and bones and leave the rim out.
r, c = W * 0.365, W / 2
heart = coin.crop((round(c - r), round(c - r), round(c + r), round(c + r)))
mask = Image.new('L', (heart.width * 2,) * 2, 0)
ImageDraw.Draw(mask).ellipse((0, 0, heart.width * 2 - 1, heart.width * 2 - 1), fill=255)
heart.putalpha(mask.resize(heart.size, Image.LANCZOS))
cut = {}
for n in (16, 24, 32, 48, 64, 128, 256, 512):
    cut[n] = (heart if n < 48 else coin).resize((n, n), Image.LANCZOS)
    cut[n].save(f'{out}/{n}x{n}.png', optimize=True)
cut[256].save(f'{out}/icon.ico', sizes=[(n, n) for n in cut if n <= 256], append_images=[cut[n] for n in cut if n < 256])
