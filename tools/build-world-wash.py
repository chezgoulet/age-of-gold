#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Washes coats and straps: shade baked into the cloth where a strap, lapel or cuff lay before the clothes were fitted.

  uv run --script tools/build-world-wash.py public/assets/world/people [name ...]

Those shadows have hard, ragged edges and looked like holes torn in the coat. Each painted point is compared with the same cloth
round it on the body, not in the picture, and one much darker is given the colour of its neighbours; its own fine weave is kept.
Runs last. Only the painting changes. Marked by extras.pressed; to redo, start from the commit before.
"""
import sys
from pathlib import Path
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

f = Path(__file__).with_name('build-world-hair.py'); L = {'__name__': 'lib', '__file__': str(f)}; exec(compile(f.read_text().rsplit('main()', 1)[0], f.name, 'exec'), L)
NEAR, FACING, DARK = .11, .035, .87 # metres of cloth compared, how much a turned face counts as further off, and how dark is a stain
WEARERS = ('boy', 'buccaneer', 'captain', 'carpenter', 'docker', 'fisher', 'gentleman', 'girl', 'goodwife', 'islander', 'kalinago', 'lady', 'maid', 'market', 'merchant', 'publican', 'soldier', 'topman') # not the sailor: those stripes are meant to be dark
STRAPPED = ('captain', 'soldier')
ease = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))


def texels(P, U, T, h, w):
    """For every painted point: its place on the body and the way the cloth faces there."""
    at, up = np.full((h, w, 3), np.nan), np.zeros((h, w, 3)); face = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); face /= np.maximum(np.linalg.norm(face, axis=1, keepdims=True), 1e-12)
    for t, n in zip(T, face):
        q = U[t] * (w, h)
        if np.ptp(q, 0).max() > w * .5: continue
        (a, c), (b, d) = np.floor(q.min(0)).astype(int).clip(0), np.ceil(q.max(0)).astype(int); x, y = np.meshgrid(np.arange(a, min(b + 1, w)) + .5, np.arange(c, min(d + 1, h)) + .5)
        den = (q[1, 1] - q[2, 1]) * (q[0, 0] - q[2, 0]) + (q[2, 0] - q[1, 0]) * (q[0, 1] - q[2, 1])
        if abs(den) < 1e-9 or not x.size: continue
        i = ((q[1, 1] - q[2, 1]) * (x - q[2, 0]) + (q[2, 0] - q[1, 0]) * (y - q[2, 1])) / den; j = ((q[2, 1] - q[0, 1]) * (x - q[2, 0]) + (q[0, 0] - q[2, 0]) * (y - q[2, 1])) / den; k = 1 - i - j
        on = (i > -.02) & (j > -.02) & (k > -.02); r, s = y[on].astype(int), x[on].astype(int); at[r, s] = np.stack([i[on], j[on], k[on]], 1) @ P[t]; up[r, s] = n
    return at, up


def buttons(P, T):
    """Triangles of small loose pieces: buttons and buckles are meant to be dark."""
    weld = np.unique((P * 1e5).round(), axis=0, return_inverse=True)[1].ravel(); n = weld.max() + 1; t = weld[T]; part = connected_components(coo_matrix((np.ones(len(t) * 2), (np.r_[t[:, 0], t[:, 1]], np.r_[t[:, 1], t[:, 2]])), (n, n)), directed=False)[1][weld]
    lo, hi = np.full((part.max() + 1, 3), np.inf), np.full((part.max() + 1, 3), -np.inf); np.minimum.at(lo, part, P); np.maximum.at(hi, part, P); return (np.linalg.norm(hi - lo, axis=1) < .05)[part[T[:, 0]]]


def wash(g, straps):
    mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0')); prim = mesh['primitives'][0]
    if mesh.get('extras', {}).get('pressed'): return None
    pbr = g.j['materials'][prim['material']]['pbrMetallicRoughness']; img, mr = g.image(pbr['baseColorTexture']), g.image(pbr['metallicRoughnessTexture']); h, w = img.shape[:2]; a = prim['attributes']
    P, U, T = g.get(a['POSITION']).astype(float), g.get(a['TEXCOORD_0']) % 1, g.get(prim['indices']).ravel().astype(int).reshape(-1, 3); T = T[~buttons(P, T)]; at, up = texels(P, U, T, h, w)
    if mr.shape[:2] != (h, w): mr = mr[np.arange(h) * mr.shape[0] // h][:, np.arange(w) * mr.shape[1] // w]
    worn = np.isfinite(at[..., 0]); dyed = worn & (img[..., 3] > .4) & (img[..., 3] < .75); hide = worn & (img[..., 3] > .9) & (np.abs(mr[..., 0] - .25) < .1) & (np.abs(mr[..., 2]) < .15) & (at[..., 1] < P[:, 1].max() - .32)
    rng = np.random.default_rng(1); told = {}; out = img[..., :3].copy(); new = np.zeros((h, w))
    for what, cloth in (('cloth', dyed), ('strap', hide))[:1 + straps]:
        y, x = np.nonzero(cloth)
        if len(y) < 4000: continue
        col = img[y, x, :3]; lum = col.mean(1); key = np.hstack([at[y, x], up[y, x] * FACING]); some = rng.choice(len(y), min(len(y), 16000), False); tree = cKDTree(key[some]); dist, near = tree.query(key, k=160, distance_upper_bound=NEAR, workers=-1)
        ok = np.isfinite(dist); L_ = np.where(ok, lum[some][np.minimum(near, len(some) - 1)], np.nan)
        few = ok.sum(1) <= 20; L_[few] = lum[few, None]; usual = np.nanpercentile(L_, 65, axis=1); clean = lum[some] > usual[some] * .93
        wt = ok * clean[np.minimum(near, len(some) - 1)] / (np.where(ok, dist, 1) + .006) ** 2; tone = np.einsum('ij,ijk->ik', wt, col[some][np.minimum(near, len(some) - 1)]) / np.maximum(wt.sum(1, keepdims=True), 1e-9)
        share = ease((DARK + .06 - lum / np.maximum(usual, .02)) / .09) * (wt.sum(1) > 0); told[what] = (len(y), round(float((share > .5).mean()), 3))
        flat = gaussian_filter(np.where(cloth, img[..., :3].mean(-1), 0), 2.) / np.maximum(gaussian_filter(cloth.astype(float), 2.), .05); weave = np.clip(lum / np.maximum(flat[y, x], .02), .92, 1.08)[:, None]
        out[y, x] = col * (1 - share[:, None]) + tone * weave * share[:, None]; new[y, x] = share
    gap, (r, s) = distance_transform_edt(~worn, return_indices=True); rim = (gap > 0) & (gap < 4) & (new[r, s] > .02); out[rim] = out[r, s][rim] # carry it past the edges of each piece
    img[..., :3] = out.clip(0, 1); g.paint(pbr['baseColorTexture'], img); mesh['extras'] = {**mesh.get('extras', {}), 'pressed': 1}; return told


if __name__ == '__main__':
    root = Path(sys.argv[1])
    for name in sys.argv[2:] or WEARERS:
        g = L['Glb'](root / f'{name}.glb'); done = wash(g, name in STRAPPED)
        if done is not None: g.save(root / f'{name}.glb')
        print(name, done, flush=True)
