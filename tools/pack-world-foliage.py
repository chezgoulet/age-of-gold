#!/usr/bin/env python3
"""Pack baked foliage cells into public/assets/world/foliage.webp.

  python3 tools/pack-world-foliage.py <work_dir>

RGB is dilated under transparent texels so mip levels never pick up a dark
fringe. Cell rectangles are mirrored in src/render/foliage.js (ATLAS).
"""
import os, sys
import numpy as np
from PIL import Image, ImageFilter

WORK = sys.argv[1]
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'world', 'foliage.webp')
CELLS = {  # name: x, y, w, h in a 2048 atlas
    'c0': (0, 0, 512, 512), 'c1': (512, 0, 512, 512), 'c2': (1024, 0, 512, 512), 'c5': (1536, 0, 512, 512),
    'grass0': (0, 512, 1024, 512), 'grass1': (1024, 512, 1024, 512),
    'frond0': (0, 1024, 512, 1024), 'frond1': (512, 1024, 512, 1024), 'banana': (1024, 1024, 512, 1024),
    'c4': (1536, 1024, 512, 512),
}


# Mean leaf colour per cell (sRGB): scans vary wildly in exposure.
TONE = {'c0': (112, 128, 58), 'c1': (106, 124, 54), 'c2': (116, 130, 60), 'c5': (92, 122, 66), 'c4': (110, 126, 58),
        'grass0': (112, 128, 56), 'grass1': (122, 128, 68), 'frond0': (116, 136, 62), 'frond1': (150, 122, 80), 'banana': (118, 146, 60)}


def tone(im, target):
    a = np.asarray(im, 'f') / 255
    rgb, al = a[..., :3] ** 2.2, a[..., 3:]
    t = (np.array(target, 'f') / 255) ** 2.2
    rgb = rgb * (t / ((rgb * al).reshape(-1, 3).sum(0) / al.sum()))
    rgb = np.where(rgb > 0.5, 0.5 + 0.3 * np.tanh((rgb - 0.5) / 0.3), rgb)
    return Image.fromarray((np.concatenate([np.clip(rgb, 0, 1) ** (1 / 2.2), al], 2) * 255).astype('u1'), 'RGBA')


def bleed(im):
    solid = im.copy()
    acc = im.copy()
    for r in (2, 4, 8, 16, 32, 64):
        b = im.convert('RGBa').filter(ImageFilter.GaussianBlur(r)).convert('RGBA')
        b.putalpha(b.getchannel('A').point(lambda v: 255 if v > 2 else 0))
        base = b.copy(); base.alpha_composite(acc) if r == 2 else None
        under = Image.new('RGBA', im.size); under.alpha_composite(b); under.alpha_composite(acc)
        acc = under
    mean = im.convert('RGBa').resize((1, 1), Image.BOX).convert('RGBA').getpixel((0, 0))[:3]
    bg = Image.new('RGBA', im.size, (*mean, 255)); bg.alpha_composite(acc)
    out = bg.convert('RGB').convert('RGBA'); out.putalpha(solid.getchannel('A'))
    return out


atlas = Image.new('RGBA', (2048, 2048))
for name, (x, y, w, h) in CELLS.items():
    im = Image.open(os.path.join(WORK, name + '.png')).convert('RGBA').resize((w - 8, h - 8), Image.LANCZOS)
    cell = Image.new('RGBA', (w, h)); cell.paste(im, (4, 4))
    atlas.paste(bleed(tone(cell, TONE[name])), (x, y))
# Bark strips share the atlas so a whole tree is one draw call.
TEX = os.path.join(os.path.dirname(OUT), 'tex')
for i, n in enumerate(('palmbark', 'bark')):
    b = Image.open(os.path.join(TEX, n + '_a.webp')).convert('RGBA').crop((0, 0, 512, 1024)).resize((256, 512), Image.LANCZOS)
    atlas.paste(b, (1536 + 256 * i, 1536))
atlas.save(OUT, 'WEBP', quality=88, alpha_quality=95, method=6, exact=True)
print(os.path.getsize(OUT) // 1024, 'KiB')
