#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Gives cloth a thread. The shading painted into clothes was broad and soft and read as marble.

  uv run --script tools/build-world-weave.py public/assets/world/people [name ...]

Runs after build-world-layers.py. In each piece of the atlas the painted light and dark is drawn half way back to the piece's own colour,
for the relief already shows the folds; buttons, stripes and trimmings, which differ sharply, are left. Then thick and thin threads
run both ways through colour and relief, as in homespun. Pictures only, so it costs nothing to draw. Marked by extras.weave; to redo,
start from the commit before.
"""
import sys
from pathlib import Path
import numpy as np
from scipy.ndimage import find_objects, gaussian_filter, label

def borrow(name, cut):
    f = Path(__file__).with_name(name); ns = {'__name__': 'lib', '__file__': str(f)}; exec(compile(f.read_text().rsplit(cut, 1)[0], name, 'exec'), ns); return ns
L = borrow('build-world-folds.py', "if __name__ == '__main__'"); Glb, texels, ease = L['Glb'], L['texels'], L['ease']
FINE = {'captain', 'governor', 'gentleman', 'merchant', 'lady', 'daughter', 'soldier'}  # broadcloth and silk; the rest wear homespun
CALM, TINT, RISE = .55, .075, .16  # share of the painted shading taken out; strength of the threads in colour and in relief


def threads(h, w, rng, long):
    """Threads across and along: long thin noise, some thicker than others."""
    a, b = (gaussian_filter(rng.normal(size=(h, w)), s, mode='wrap') for s in ((.4, long), (long, .4))); a, b = a / a.std(), b / b.std(); return a, b


def weave(name, g):
    mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0')); ex = mesh.get('extras', {})
    if ex.get('weave'): return None
    p = mesh['primitives'][0]; a = p['attributes']; U = g.get(a['TEXCOORD_0']).astype(float); T = g.get(p['indices']).ravel().astype(int).reshape(-1, 3); mat = g.j['materials'][0]; pbr = mat['pbrMetallicRoughness']
    im, mr, nm = g.image(pbr['baseColorTexture']), g.image(pbr['metallicRoughnessTexture']), g.image(mat['normalTexture']); h, w = im.shape[:2]; H, W = nm.shape[:2]
    c = U[T].mean(1) % 1; kind = mr[(c[:, 1] * mr.shape[0]).astype(int) % mr.shape[0], (c[:, 0] * mr.shape[1]).astype(int) % mr.shape[1], 0]; own, _ = texels(U, T, h, w); cloth = own >= 0; cloth[cloth] = kind[own[cloth]] < .16
    piece, n = label(cloth); lum = im[..., :3] @ [.3, .59, .11] + .004; gain = np.ones((h, w))
    for i, box in enumerate(find_objects(piece), 1):
        m = piece[box] == i
        if m.sum() < 30: continue
        s = min(22, max(3, m.sum() ** .5 / 3)); v = np.log(lum[box]); mean = gaussian_filter(np.where(m, v, 0), s, mode='constant') / np.maximum(gaussian_filter(m.astype(float), s, mode='constant'), 1e-4); off = v - mean
        if off[m].std() > .24: continue  # striped or otherwise patterned
        gain[box] = np.where(m, np.exp(-off * CALM * (1 - ease((np.abs(off) - .45) / .35))), gain[box])
    fine = name in FINE; long, tint, high = (3, TINT * .5, RISE * .7) if fine else (5, TINT, RISE); x, y = threads(h, w, np.random.default_rng(sum(map(ord, name))), long); on = cloth[..., None]
    im[..., :3] = np.where(on, (im[..., :3] * (gain * np.exp(tint * .7 * np.clip(x + y, -2.6, 2.6)))[..., None]).clip(0, 1), im[..., :3])
    if (H, W) != (h, w): j, i = np.arange(H) * h // H, np.arange(W) * w // W; cloth, x, y = cloth[j][:, i], *threads(H, W, np.random.default_rng(1), long); on = cloth[..., None]
    sx, sy = np.gradient(y, axis=1), np.gradient(x, axis=0); v = nm[..., :3] * 2 - 1; v[..., 0] -= cloth * high * sx; v[..., 1] -= cloth * high * sy; v /= np.linalg.norm(v, axis=2, keepdims=True); nm[..., :3] = np.where(on, v * .5 + .5, nm[..., :3])
    g.paint(pbr['baseColorTexture'], im); g.paint(mat['normalTexture'], nm); mesh['extras'] = {**ex, 'weave': 1}; return n, round(float(cloth.mean()), 2), round(float(np.abs(np.log(gain)).max()), 2)


if __name__ == '__main__':
    root = Path(sys.argv[1])
    for name in sys.argv[2:] or sorted(f.stem for f in root.glob('*.glb')):
        g = Glb(root / f'{name}.glb')
        if not any(m['name'].startswith('lod0') for m in g.j['meshes']): continue
        done = weave(name, g)
        if done: g.save(root / f'{name}.glb')
        print(name, done, flush=True)
