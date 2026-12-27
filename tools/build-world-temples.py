#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Lays the edge of the hair down on the brow and temples. It stood half a finger clear, and showed a black crack above the ear.

  uv run --script tools/build-world-temples.py public/assets/world/people [name ...]

Runs last, after build-world-sleeves.py. Points move but none is added. Marked by extras.temples; to redo, start from the commit before.
"""
import gzip
import json
import sys
from pathlib import Path
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

def borrow(name, cut):
    f = Path(__file__).with_name(name); ns = {'__name__': 'lib', '__file__': str(f)}; exec(compile(f.read_text().rsplit(cut, 1)[0], name, 'exec'), ns); return ns
L = borrow('build-world-folds.py', "if __name__ == '__main__'"); Glb, ease = L['Glb'], L['ease']
WIDE, LIFT, FAR = .020, .0009, .016  # how far back from its edge the hair is bent down, how close it then lies, and the widest gap that is an edge and not a fringe


def temples(g, tag):
    mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0')); ex = mesh.get('extras', {})
    if ex.get('temples'): return 'already done'
    p = mesh['primitives'][0]; a = p['attributes']; P = g.get(a['POSITION']).astype(float).copy(); U = g.get(a['TEXCOORD_0']).astype(float) % 1; T = g.get(p['indices']).ravel().astype(int).reshape(-1, 3); high = P[:, 1].max()
    mr = g.image(g.j['materials'][0]['pbrMetallicRoughness']['metallicRoughnessTexture'])[..., 0]; c = U[T].mean(1); kind = mr[(c[:, 1] * mr.shape[0]).astype(int) % mr.shape[0], (c[:, 0] * mr.shape[1]).astype(int) % mr.shape[1]]; t = tag[T].max(1); y = P[T, 1].mean(1)
    hairy = (np.abs(kind - .5) < .08) & (t < 3) & (y > high - .32); weld = np.unique(np.round(P, 5), axis=0, return_inverse=True)[1].ravel(); n = weld.max() + 1; Q = np.zeros((n, 3)); Q[weld] = P; V = weld[T]
    part = connected_components(coo_matrix((np.ones(hairy.sum() * 2), (V[hairy][:, :2].ravel(), V[hairy][:, 1:].ravel())), (n, n)), directed=False)[1]; count = np.bincount(part[V[hairy][:, 0]], minlength=part.max() + 1); sheet = hairy & (count[part[V[:, 0]]] > 100)
    skin = (kind > .87) & (t == 0) & (y > high - .34)
    if sheet.sum() < 100 or skin.sum() < 100: return None
    e = np.sort(np.concatenate([V[sheet][:, [0, 1]], V[sheet][:, [1, 2]], V[sheet][:, [2, 0]]]), 1); pair, times = np.unique(e, axis=0, return_counts=True); rim = np.unique(pair[times == 1])
    r = np.random.default_rng(2).dirichlet((1, 1, 1), 40); tri = P[T[skin]]; pts = np.concatenate([np.einsum('j,ijk->ik', v, tri) for v in r]); N = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
    mid = np.array([0, np.median(tri[..., 1]), np.median(pts[:, 2])]); N *= np.sign(np.einsum('ij,ij->i', N, tri.mean(1) - mid))[:, None]; N = np.tile(N, (len(r), 1)); own = np.unique(V[sheet]); tree = cKDTree(pts); d, i = tree.query(Q[own]); gap = np.einsum('ij,ij->i', Q[own] - pts[i], N[i])
    # The edge that shows is where the sheet goes under the skin, if it does; elsewhere where it ends.
    under = own[(gap < LIFT * .5) & (d < FAR)]; rim = np.union1d(rim, under)
    away = dijkstra(coo_matrix((np.linalg.norm(Q[pair[:, 0]] - Q[pair[:, 1]], axis=1) + 1e-9, pair.T), (n, n)).tocsr(), directed=False, indices=rim, min_only=True, limit=WIDE * 1.5)
    near = away[own] < WIDE; own, d, i, gap = own[near], d[near], i[near], gap[near]
    w = (1 - ease(away[own] / WIDE)) * (1 - ease((d - FAR * .75) / (FAR * .25))); go = np.where(gap > LIFT, gap - LIFT, 0) * w; lean = np.zeros(n); lean[own] = w; face = np.zeros((n, 3)); face[own] = N[i]; move = np.zeros((n, 3)); move[own] = -N[i] * go[:, None]
    # Loose locks lying on the sheet go down with it.
    loose = np.unique(V[hairy & ~sheet]); loose = loose[~np.isin(loose, own)]; all_ = np.unique(V[sheet]); dd, k = cKDTree(Q[all_]).query(Q[loose], k=4); f = 1 / (dd + .001); f *= (1 - ease((dd[:, :1] - .008) / .008)); move[loose] = (move[all_[k]] * (f / (1 / (dd + .001)).sum(1, keepdims=True))[..., None]).sum(1)
    M = g.get(a['NORMAL']).astype(float); on = np.zeros(len(P), bool); on[np.unique(T[sheet])] = True; k = (lean[weld] * on)[:, None]; M = M * (1 - k) + face[weld] * k; M /= np.linalg.norm(M, axis=1, keepdims=True) + 1e-9; g.put(a['NORMAL'], M)
    g.put(a['POSITION'], P + move[weld]); mesh['extras'] = {**ex, 'temples': 1}; big = np.linalg.norm(move, axis=1); return int((big > 1e-4).sum()), round(float(np.percentile(gap[away[own] < .002], 90) * 1000), 1), round(float(big.max() * 1000), 1)


if __name__ == '__main__':
    root = Path(sys.argv[1]); faces = json.loads((root / 'faces.json').read_text())['people']; kin = np.frombuffer(gzip.decompress((root / 'kin.bin').read_bytes()), 'i1')
    for name in sys.argv[2:] or sorted(faces):
        fc = faces[name]; tag = kin[fc['kin']:fc['kin'] + fc['count'] * 24].reshape(6, fc['count'], 4)[0, :, 3]; g = Glb(root / f'{name}.glb'); done = temples(g, tag)
        if isinstance(done, tuple): g.save(root / f'{name}.glb')
        print(name, 'points moved, gap at the edge before mm, furthest mm:', done, flush=True)
