#!/usr/bin/env python3
"""Fetch CC0 Poly Haven materials and pack them for the world renderer.

  python3 tools/build-world-textures.py [--cache DIR] [--only name,...]

Outputs public/assets/world/tex/<slot>_{a,n,m}.webp (albedo, GL normal, AO/rough/metal)
and terrain layers public/assets/world/terrain/<nn>_{a,n}.webp, where terrain
normals carry roughness in blue so one array texture supplies both.
"""
import argparse, io, json, os, sys, urllib.request, concurrent.futures as cf
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'world')
UA = {'User-Agent': 'asset-fetch/1.0'}
SURFACES = {
    'plaster': 'painted_plaster_wall', 'plaster_worn': 'worn_mossy_plasterwall', 'plaster_patch': 'worn_plaster_wall',
    'coral': 'coral_fort_wall_01', 'rubble': 'coral_stone_wall', 'ashlar': 'seaworn_sandstone_brick',
    'brick': 'medieval_red_brick', 'brick_white': 'whitewashed_brick',
    'tile': 'clay_roof_tiles_02', 'slate': 'grey_roof_tiles_02', 'shingle': 'roof_slates_02', 'thatch': 'reed_roof_04',
    'planks': 'weathered_planks', 'siding': 'weathered_plank_siding', 'timber': 'old_wood_floor', 'pier': 'wood_planks_grey',
    'painted': 'distressed_painted_planks', 'door': 'wooden_gate', 'cobble': 'cobblestone_floor_04', 'setts': 'cobblestone_floor_08',
    'bark': 'bark_brown_02', 'palmbark': 'palm_tree_bark', 'mossrock': 'mossy_rock',
}
# Mean sRGB each ground layer is graded to. The scans are temperate; these pull
# them towards coral sand, tropical grass and weathered limestone.
GRADE = [(226, 205, 166), (98, 116, 50), (84, 82, 46), (128, 119, 104), (166, 134, 96), (148, 139, 124), (150, 138, 112), (92, 82, 52)]
TERRAIN = ['coast_sand_01', 'leafy_grass', 'forest_leaves_02', 'rock_face_03', 'dirt_floor', 'cobblestone_floor_04', 'coast_sand_rocks_02', 'brown_mud_leaves_01']


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180).read()


def maps(asset, cache):
    d = os.path.join(cache, asset)
    os.makedirs(d, exist_ok=True)
    files = None
    out = {}
    for key in ('Diffuse', 'nor_gl', 'arm'):
        p = os.path.join(d, key + '.jpg')
        if not os.path.exists(p):
            files = files or json.loads(get(f'https://api.polyhaven.com/files/{asset}'))
            data = get(files[key]['1k']['jpg']['url'])
            with open(p, 'wb') as f:
                f.write(data)
        out[key] = Image.open(p).convert('RGB')
    return out


def save(img, path, q):
    img.save(path, 'WEBP', quality=q, method=5)


# Surfaces that take a vertex tint are lifted to a neutral light base.
NEUTRAL = {'plaster': (232, 228, 220), 'plaster_worn': (214, 208, 196), 'plaster_patch': (222, 212, 196), 'painted': (212, 208, 200), 'brick_white': (222, 214, 204)}


def silver(img):
    """Where paint has worn to raw orange pine, let the sun and salt have had it for years."""
    a = np.asarray(img.convert('RGB'), 'f') / 255; y = a @ np.array([0.3, 0.59, 0.11], 'f'); k = np.clip((a[..., 0] - a[..., 2] - 0.09) / 0.12, 0, 1)[..., None]
    return Image.fromarray(np.uint8(np.clip(a * (1 - k) + (y[..., None] * np.array([0.80, 0.74, 0.66], 'f')) * k, 0, 1) * 255 + 0.5))


def surface(slot, asset, cache):
    m = maps(asset, cache)
    if slot in NEUTRAL:
        m['Diffuse'] = grade(m['Diffuse'], NEUTRAL[slot])
    if slot == 'painted': m['Diffuse'] = silver(m['Diffuse'])
    base = os.path.join(ROOT, 'tex', slot)
    save(m['Diffuse'], base + '_a.webp', 84)
    save(m['nor_gl'], base + '_n.webp', 88)
    save(m['arm'], base + '_m.webp', 80)
    return slot


def grade(img, target):
    a = (np.asarray(img, 'f') / 255) ** 2.2
    t = (np.array(target, 'f') / 255) ** 2.2
    a = a * (t / a.reshape(-1, 3).mean(0))
    a = np.where(a > 0.75, 0.75 + 0.25 * np.tanh((a - 0.75) / 0.25), a)
    return Image.fromarray((np.clip(a, 0, 1) ** (1 / 2.2) * 255).astype('u1'))


def layer(i, asset, cache):
    m = maps(asset, cache)
    m['Diffuse'] = grade(m['Diffuse'], GRADE[i])
    base = os.path.join(ROOT, 'terrain', f'{i:02d}')
    r, g, _ = m['nor_gl'].split()
    rough = m['arm'].split()[1]
    save(m['Diffuse'], base + '_a.webp', 84)
    save(Image.merge('RGB', (r, g, rough)), base + '_n.webp', 90)
    return asset


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--cache', default=os.path.expanduser('~/.cache/golden-age/polyhaven-tex'))
    ap.add_argument('--only', default='')
    a = ap.parse_args()
    only = set(filter(None, a.only.split(',')))
    for d in ('tex', 'terrain'):
        os.makedirs(os.path.join(ROOT, d), exist_ok=True)
    with cf.ThreadPoolExecutor(6) as ex:
        jobs = [ex.submit(surface, s, n, a.cache) for s, n in SURFACES.items() if not only or s in only]
        jobs += [ex.submit(layer, i, n, a.cache) for i, n in enumerate(TERRAIN) if not only or n in only]
        for j in jobs:
            print('ok', j.result())
