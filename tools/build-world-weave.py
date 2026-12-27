#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Gives cloth a thread. The shading painted into clothes was broad and soft and read as marble.

  uv run --script tools/build-world-weave.py public/assets/world/people [name ...]

Runs after build-world-layers.py. The painted light and dark is drawn most of the way back to the colour of the cloth round about on the body,
for the relief already shows the folds; buttons, stripes and trimmings, which differ sharply, are left. A texel is some 3 mm of cloth, far
too coarse for thread, so only a trace of thick and thin is painted here: the threads themselves are drawn by FLESH in people.js.
Hair tied behind is brought to the colour of the hair it grows from. Pictures only, so it costs nothing to draw. Marked by extras.weave; to redo,
start from the commit before.
"""
import json
import sys
from pathlib import Path
import numpy as np
from scipy.ndimage import distance_transform_edt, find_objects, gaussian_filter, label
from scipy.spatial import cKDTree

def borrow(name, cut):
    f = Path(__file__).with_name(name); ns = {'__name__': 'lib', '__file__': str(f)}; exec(compile(f.read_text().rsplit(cut, 1)[0], name, 'exec'), ns); return ns
L = borrow('build-world-folds.py', "if __name__ == '__main__'"); Glb, texels, ease = L['Glb'], L['texels'], L['ease']
FINE = {'captain', 'governor', 'gentleman', 'merchant', 'lady', 'daughter', 'soldier'}  # broadcloth and silk; the rest wear homespun
TIED = {'captain', 'gentleman', 'merchant', 'sailor', 'soldier'}  # hair in a tail behind
REACH = .05  # how far round about, in metres, cloth is evened
CALM, TINT, RISE = .72, .012, .03  # share of the painted shading taken out; strength of the threads in colour and in relief


def threads(h, w, rng, long):
    """Threads across and along: long thin noise, some thicker than others."""
    a, b = (gaussian_filter(rng.normal(size=(h, w)), s, mode='wrap') for s in ((.4, long), (long, .4))); a, b = a / a.std(), b / b.std(); return a, b


def match(im, mr, P, U, T, eye):
    """One head of hair, one colour: a tail lighter than the hair at the temples is brought to it, a shade under, for loose locks catch more light."""
    h, w = im.shape[:2]; c = U[T].mean(1) % 1; pick = lambda x: x[(c[:, 1] * x.shape[0]).astype(int) % x.shape[0], (c[:, 0] * x.shape[1]).astype(int) % x.shape[1]]
    k, X = pick(mr)[:, 0], P[T].mean(1); hair = (k > .42) & (k < .58); tail = hair & (X[:, 1] < eye + .04) & (X[:, 2] < -.04); crown = hair & (X[:, 1] > eye - .02) & (X[:, 1] < eye + .11) & (X[:, 2] >= -.04)
    if tail.sum() < 800 or crown.sum() < 100: return None
    size = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1) + 1e-9; mean = lambda s: np.average(pick(im)[s][:, :3], axis=0, weights=size[s])
    own = texels(U, T[tail], h, w)[0] >= 0; keep = texels(U, T[crown], h, w)[0] >= 0; shared = (own & keep).sum() / own.sum(); own &= ~keep; ratio = mean(crown) * .8 / mean(tail)
    if ratio.mean() > .97: return None
    im[..., :3] = np.where(own[..., None], (im[..., :3] * ratio).clip(0, 1), im[..., :3]); return [round(float(v), 2) for v in (*ratio, shared)]


def tone(im, P, U, T, cloth):
    """What the cloth round about is like, for each corner of each face: neighbours on the body, not in the atlas, of the same stuff and facing the same way."""
    c = U[T].mean(1) % 1; h, w = im.shape[:2]; col = gaussian_filter(im[..., :3], (1, 1, 0))[(c[:, 1] * h).astype(int) % h, (c[:, 0] * w).astype(int) % w] + .02
    X = P[T].mean(1); N = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); size = np.linalg.norm(N, axis=1) + 1e-12; N /= size[:, None]; lum = np.log(col @ [.3, .59, .11]); hue = np.log(col) - lum[:, None]
    f = np.flatnonzero(cloth); tree = cKDTree(X[f]); d, n = tree.query(X[f], k=64); n = f[n]; near = lum[n]
    same = np.exp(-(d / REACH) ** 2) * size[n] * np.exp(-(np.linalg.norm(hue[n] - hue[f][:, None], axis=2) / .22) ** 2) * (np.einsum('ijk,ik->ij', N[n], N[f]) > .1) + 1e-15
    mid = near[np.arange(len(f)), 0]
    for _ in range(3): k = same * np.exp(-((near - mid[:, None]) / .38) ** 2) + 1e-15; mid = (near * k).sum(1) / k.sum(1)
    wide = np.zeros(len(T)); wide[f] = mid; q = P[T[f]].reshape(-1, 3); d, n = tree.query(q, k=8); face = np.repeat(np.arange(len(f)), 3)
    k = np.exp(-(d / .012) ** 2) * (np.linalg.norm(hue[f][n] - hue[f][face][:, None], axis=2) < .3) * (np.abs(mid[n] - mid[face][:, None]) < .3) * (np.einsum('ijk,ik->ij', N[f][n], N[f][face]) > .1) + 1e-12
    out = np.zeros((len(T), 3)); out[f] = np.where(k.sum(1) > 1e-9, (mid[n] * k).sum(1) / k.sum(1), mid[face]).reshape(-1, 3); return out


def weave(name, g):
    mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0')); ex = mesh.get('extras', {})
    if ex.get('weave'): return None
    p = mesh['primitives'][0]; a = p['attributes']; U = g.get(a['TEXCOORD_0']).astype(float); T = g.get(p['indices']).ravel().astype(int).reshape(-1, 3); mat = g.j['materials'][0]; pbr = mat['pbrMetallicRoughness']
    im, mr, nm = g.image(pbr['baseColorTexture']), g.image(pbr['metallicRoughnessTexture']), g.image(mat['normalTexture']); h, w = im.shape[:2]; H, W = nm.shape[:2]
    c = U[T].mean(1) % 1; kind = mr[(c[:, 1] * mr.shape[0]).astype(int) % mr.shape[0], (c[:, 0] * mr.shape[1]).astype(int) % mr.shape[1], 0]; own, bary = texels(U, T, h, w); cloth = own >= 0; cloth[cloth] = kind[own[cloth]] < .16
    P = g.get(a['POSITION']).astype(float); fc = json.loads((ROOT / 'faces.json').read_text()); tied = match(im, mr, P, U, T, fc.get('people', fc)[name]['eyes'][1]) if name in TIED else None; around = tone(im, P, U, T, kind < .16); wide = np.zeros((h, w)); wide[cloth] = (around[own[cloth]] * bary[cloth]).sum(1); piece, n = label(cloth); lum = im[..., :3] @ [.3, .59, .11] + .004; gain = np.ones((h, w))
    for i, box in enumerate(find_objects(piece), 1):
        m = piece[box] == i
        if m.sum() < 30: continue
        off = np.log(lum[box] + .016) - wide[box]
        if (np.abs(off[m]) > .5).mean() > .12: continue  # striped or otherwise patterned
        gain[box] = np.where(m, np.exp(-off * CALM * (1 - ease((np.abs(off) - .45) / .35))), gain[box])
    far, (fy, fx) = distance_transform_edt(~cloth, return_indices=True); rim = (own < 0) & (far < 5); gain[rim] = gain[fy[rim], fx[rim]]; cloth = cloth | rim  # and a little past the edge, where neighbouring texels are blended in
    fine = name in FINE; long, tint, high = (3, TINT * .5, RISE * .7) if fine else (5, TINT, RISE); x, y = threads(h, w, np.random.default_rng(sum(map(ord, name))), long); on = cloth[..., None]
    im[..., :3] = np.where(on, (im[..., :3] * (gain * np.exp(tint * .7 * np.clip(x + y, -2.6, 2.6)))[..., None]).clip(0, 1), im[..., :3])
    if (H, W) != (h, w): j, i = np.arange(H) * h // H, np.arange(W) * w // W; cloth, x, y = cloth[j][:, i], *threads(H, W, np.random.default_rng(1), long); on = cloth[..., None]
    sx, sy = np.gradient(y, axis=1), np.gradient(x, axis=0); v = nm[..., :3] * 2 - 1; v[..., 0] -= cloth * high * sx; v[..., 1] -= cloth * high * sy; v /= np.linalg.norm(v, axis=2, keepdims=True); nm[..., :3] = np.where(on, v * .5 + .5, nm[..., :3])
    g.paint(pbr['baseColorTexture'], im); g.paint(mat['normalTexture'], nm); mesh['extras'] = {**ex, 'weave': 1}; return n, round(float(cloth.mean()), 2), round(float(np.abs(np.log(gain)).max()), 2), tied


if __name__ == '__main__':
    root = ROOT = Path(sys.argv[1])
    for name in sys.argv[2:] or sorted(f.stem for f in root.glob('*.glb')):
        g = Glb(root / f'{name}.glb')
        if not any(m['name'].startswith('lod0') for m in g.j['meshes']): continue
        done = weave(name, g)
        if done: g.save(root / f'{name}.glb')
        print(name, done, flush=True)
