#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Tucks the shirt under the neckband, where it came through in ragged patches, and paints out the shadows those patches left on the linen.

  uv run --script tools/build-world-stocks.py public/assets/world/people captain gentleman governor merchant soldier

Runs last, after build-world-cuffs.py, on those five: other neckcloths lie well as they are, and are not white linen. Moves points and adds none, so faces.bin is left alone. Marked by extras.stocks.
"""
import sys
from pathlib import Path
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

def borrow(name, cut):
    f = Path(__file__).with_name(name); ns = {'__name__': 'lib', '__file__': str(f)}; exec(compile(f.read_text().rsplit(cut, 1)[0], name, 'exec'), ns); return ns
L = borrow('build-world-hats.py', "if __name__ == '__main__'"); unit, weld = L['unit'], L['weld']
F = borrow('build-world-folds.py', "if __name__ == '__main__'"); Glb, texels = F['Glb'], F['texels']
REACH, UNDER = .009, .003  # how far round a point the band is felt, and how far beneath it the shirt lies


def pieces(P, T):
    """Welded pieces of cloth between chin and breast: the band goes right round the neck and no lower; the shirt comes up to it from below."""
    w = weld(P); n = w.max() + 1; t = w[T]; part = connected_components(coo_matrix((np.ones(len(t) * 2), (t[:, :2].ravel(), t[:, 1:].ravel())), (n, n)), directed=False)[1][t[:, 0]]
    band, shirt = None, []; size = np.bincount(part)
    for q in np.nonzero(size > 60)[0]:
        V = P[np.unique(T[part == q])]; lo, hi = V[:, 1].min(), V[:, 1].max()
        if lo > 1.44 and hi < 1.64 and hi - lo > .05:
            c = (V.min(0) + V.max(0)) / 2; a = np.arctan2(V[:, 0] - c[0], V[:, 2] - c[2]); r = np.hypot(V[:, 0] - c[0], V[:, 2] - c[2])
            if len(np.unique((a * 4).astype(int))) >= 22 and .05 < np.median(r) < .11 and (band is None or size[q] > size[band[0]]): band = (q, c)
    if band is None: return None
    q0, c = band; V = P[np.unique(T[part == q0])]; top, low = V[:, 1].max(), V[:, 1].min()
    for q in np.nonzero(size > 60)[0]:
        if q == q0: continue
        V = P[np.unique(T[part == q])]; near = V[(V[:, 1] > low) & (V[:, 1] < top)]
        if V[:, 1].min() < 1.36 and len(near) > 20 and np.median(np.hypot(near[:, 0] - c[0], near[:, 2] - c[2])) < .088: shirt.append(q)
    return w, part, q0, c, shirt


def launder(g, mat, P, U, T, faces, c):
    """One linen all round: its own cleaner tone, a little darker behind and towards the lower edge, with the threads kept. The false creases in the relief are eased too."""
    pbr = mat['pbrMetallicRoughness']; im, nm = g.image(pbr['baseColorTexture']), g.image(mat['normalTexture'])
    def cover(h, w):
        own, bary = texels(U, T[faces], h, w); far, (y, x) = distance_transform_edt(own < 0, return_indices=True); mine = texels(U, T[~faces], h, w)[0] < 0
        return own, bary, (own >= 0) | ((far < 4) & mine), y, x
    own, bary, on, y, x = cover(*im.shape[:2]); has = own >= 0; col = im[..., :3]; lum = col @ [.3, .59, .11]; tone = col[has & (lum > np.percentile(lum[has], 70))].mean(0)
    X = np.einsum('ij,ijk->ik', bary[has], P[T[faces]][own[has]]); lo, hi = np.percentile(X[:, 1], (2, 98)); fore = np.cos(np.arctan2(X[:, 0] - c[0], X[:, 2] - c[2]))
    shade = np.zeros(own.shape); shade[has] = (.86 + .14 * np.clip((X[:, 1] - lo) / (hi - lo), 0, 1)) * (.9 + .1 * fore); shade = shade[y, x]
    thread = np.exp(np.clip(np.log(lum + .02) - np.log(gaussian_filter(lum, 1.5) + .02), -.06, .06)); im[..., :3] = np.where(on[..., None], (tone * (shade * thread)[..., None]).clip(0, 1), col); g.paint(pbr['baseColorTexture'], im)
    on = cover(*nm.shape[:2])[2]; v = nm[..., :3] * 2 - 1; v[..., :2] *= .35; v[..., 2] = np.maximum(v[..., 2], .5); v /= np.linalg.norm(v, axis=2, keepdims=True); nm[..., :3] = np.where(on[..., None], v * .5 + .5, nm[..., :3]); g.paint(mat['normalTexture'], nm)


if __name__ == '__main__':
    root = Path(sys.argv[1]); only = set(sys.argv[2:])
    for path in sorted(root.glob('*.glb')):
        if only and path.stem not in only: continue
        g = Glb(path); mesh = next((m for m in g.j['meshes'] if m['name'].startswith('lod0')), None)
        if not mesh or mesh.get('extras', {}).get('stocks'): continue
        pr = mesh['primitives'][0]; at = pr['attributes']; P = g.get(at['POSITION']).astype(float); N = g.get(at['NORMAL']).astype(float); T = g.get(pr['indices']).reshape(-1, 3).astype(int); got = pieces(P, T)
        if not got or not got[4]: continue
        w, part, q0, c, shirt = got; b = np.random.default_rng(3).dirichlet((1, 1, 1), 16); f = T[part == q0]; on = np.einsum('kj,ijl->kil', b, P[f]).reshape(-1, 3)
        polar = lambda V: (np.arctan2(V[:, 0] - c[0], V[:, 2] - c[2]), np.hypot(V[:, 0] - c[0], V[:, 2] - c[2])); lay = lambda a, y: np.stack([a * .07, y], 1)
        ba, br = polar(on); wrap = np.concatenate([lay(ba + k, on[:, 1]) for k in (-2 * np.pi, 0, 2 * np.pi)]); br3 = np.tile(br, 3); tree = cKDTree(wrap)
        f = T[np.isin(part, shirt)]; v = np.unique(f); a, r = polar(P[v]); push = np.zeros(w.max() + 1); held = np.zeros(w.max() + 1, bool)
        for k, near in enumerate(tree.query_ball_point(lay(a, P[v][:, 1]), REACH)):
            if near and r[k] < .11:
                held[w[v[k]]] = True; push[w[v[k]]] = max(push[w[v[k]]], r[k] - (br3[near].min() - UNDER))
        e = np.unique(np.sort(np.concatenate([w[f][:, [0, 1]], w[f][:, [1, 2]], w[f][:, [2, 0]]]), 1), axis=0); most = push.copy()
        for _ in range(4): # let the push fade down the breast, and never give any of it back under the band
            s = np.zeros(len(push)); n = np.zeros(len(push)); np.add.at(s, e[:, 0], push[e[:, 1]]); np.add.at(s, e[:, 1], push[e[:, 0]]); np.add.at(n, e.ravel(), 1); push = np.maximum(most, .8 * s / np.maximum(n, 1))
        go = push[w[v]]; way = np.stack([P[v][:, 0] - c[0], np.zeros(len(v)), P[v][:, 2] - c[2]], 1) / np.maximum(r, 1e-6)[:, None]; P[v] -= way * np.minimum(go, r - .03)[:, None]
        face = np.zeros((w.max() + 1, 3)); area = np.cross(P[f[:, 1]] - P[f[:, 0]], P[f[:, 2]] - P[f[:, 0]])
        for k in range(3): np.add.at(face, w[f[:, k]], area)
        fresh = unit(face)[w[v]]; moved = (go > .0005) & ((fresh * N[v]).sum(1) > .2); N[v[moved]] = fresh[moved]
        launder(g, g.j['materials'][pr['material']], P, g.get(at['TEXCOORD_0']).astype(float), T, part == q0, c)
        g.put(at['POSITION'], P.astype('f4')); g.put(at['NORMAL'], N.astype('f4')); mesh['extras'] = {**mesh.get('extras', {}), 'stocks': 1}; g.save(path)
        print(path.stem, 'band', int((part == q0).sum()), 'shirt', len(shirt), 'points tucked', int((go > .0005).sum()), 'most', round(float(go.max()) * 1000, 1), 'mm', flush=True)
