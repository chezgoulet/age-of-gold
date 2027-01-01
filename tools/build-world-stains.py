#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Washes white caps: where the bun touched the linen when its shading was baked, a dark blot was left on the back of the cap.
Also fills the small undyed dots left in the dye mask, which showed as pale spots all over a dyed gown.

  uv run --script tools/build-world-stains.py public/assets/world/people [name ...]

Runs last, after build-world-shawls.py. Only the painting changes. Marked by extras.washed; to redo, start from the commit before.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_dilation, find_objects, gaussian_filter, label

f = Path(__file__).with_name('build-world-bibs.py'); L = {'__name__': 'lib', '__file__': str(f)}; exec(compile(f.read_text().rsplit("if __name__ == '__main__'", 1)[0], f.name, 'exec'), L)
WEARERS = ('goodwife', 'maid', 'lady', 'carpenter', 'gentleman')


def wash(g):
    slot = g.j['materials'][0]['pbrMetallicRoughness']['baseColorTexture']; img = g.image(slot); h, w = img.shape[:2]; mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0'))
    if mesh['extras'].get('washed'): return None
    prim = mesh['primitives'][0]; a = prim['attributes']; P = g.get(a['POSITION']).astype(float); U = g.get(a['TEXCOORD_0']) % 1; T = g.get(prim['indices']).ravel().astype(int).reshape(-1, 3); part = L['pieces'](P, T.ravel()); lum = img[..., :3].mean(-1); done = []; dots = 0; dye = img[..., 3]; lab = label(dye > .75)[0]
    for i, box in enumerate(find_objects(lab), 1):
        box = tuple(slice(max(0, q.start - 3), q.stop + 3) for q in box); dot = lab[box] == i
        if dot.sum() > 400: continue
        ring = dye[box][binary_dilation(dot, iterations=3) & ~dot]
        if ((ring > .4) & (ring < .7)).mean() > .85: dye[box][binary_dilation(dot, iterations=2)] = np.median(ring); dots += 1
    for i in np.unique(part):
        on = P[part == i]
        if len(on) < 300 or on[:, 1].min() < P[:, 1].max() - .25 or np.ptp(on[:, 0]) < .15 or np.ptp(on[:, 2]) < .15: continue
        leaf = Image.new('L', (w, h)); draw = ImageDraw.Draw(leaf)
        for t in T[part[T[:, 0]] == i]:
            if np.ptp(U[t], 0).max() < .2: draw.polygon([(x * w, y * h) for x, y in U[t]], fill=255)
        cap = np.asarray(leaf) > 0
        if cap.sum() < 1000: continue
        soft = lambda s: gaussian_filter(lum * cap, s) / np.maximum(gaussian_filter(cap.astype(float), s), 1e-3)
        low = soft(2.2); clean = np.percentile(low[cap], 60)
        if clean < .6: continue # not white linen
        worn = cap & (low < clean * .84); worn = binary_dilation(worn, iterations=5) & binary_dilation(cap, iterations=3); good = cap & ~worn
        spread = lambda x, s: gaussian_filter(x * good, s) / np.maximum(gaussian_filter(good.astype(float), s), 1e-4)
        tone = np.stack([np.where(gaussian_filter(good.astype(float), 14) > .02, spread(img[..., c], 14), np.median(img[good][:, c])) for c in range(3)], -1); tone *= np.maximum(clean / tone.mean(-1, keepdims=True), 1)
        thread = np.where(good, lum / np.maximum(spread(lum, 2.2), .05), 1); ys, xs = np.nonzero(worn); best = max(((dy, dx) for dy in range(-90, 91, 6) for dx in range(-90, 91, 6)), key=lambda o: good[np.clip(ys + o[0], 0, h - 1), np.clip(xs + o[1], 0, w - 1)].mean()) # the weave comes from the nearest whole cloth
        weave = np.clip(thread[np.clip(ys + best[0], 0, h - 1), np.clip(xs + best[1], 0, w - 1)], .8, 1.2); soft_ = gaussian_filter(worn.astype(float), 1.5)[ys, xs][:, None]; img[ys, xs, :3] = np.clip(img[ys, xs, :3] * (1 - soft_) + tone[ys, xs] * weave[:, None] * soft_, 0, 1); done.append((int(cap.sum()), round(float(clean), 2), len(ys)))
    if done or dots: g.paint(slot, img); mesh['extras'] = {**mesh['extras'], 'washed': 1}
    return done, dots


if __name__ == '__main__':
    root = Path(sys.argv[1])
    for name in sys.argv[2:] or WEARERS:
        g = L['Glb'](root / f'{name}.glb'); done = wash(g)
        if done: g.save(root / f'{name}.glb')
        print(name, done, flush=True)
