#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Sews a new bib on an apron: a cut panel with straight sides and a turned edge, in place of one torn out of the body's own faces.

  uv run --script tools/build-world-bibs.py public/assets/world/people [name ...]

Runs last, after build-world-temples.py. The old bib is a piece of its own, and the new one is built from its points and triangles,
so none is added and faces.bin and kin.bin stay as they are. Marked by extras.bib; to redo, start from the commit before.
"""
import sys
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

def borrow(name):
    f = Path(__file__).with_name(name); ns = {'__name__': 'lib', '__file__': str(f)}; exec(compile(f.read_text().rsplit("if __name__ == '__main__'", 1)[0], name, 'exec'), ns); return ns
Glb = borrow('build-world-weave.py')['Glb']; pieces = borrow('build-world-gowns.py')['pieces']
WEARERS = ('publican', 'smith')
GRID = {'lod0': (13, 12, True), 'lod1': (5, 5, False)}  # squares across, squares down, turned edge


def surface(P, T, x, y):
    """How far forward the clothes stand at each (x, y): straight in from the front, onto the triangles."""
    A, B, C = (P[T[:, i]] for i in range(3)); flat = np.abs((B[:, 0] - A[:, 0]) * (C[:, 1] - A[:, 1]) - (C[:, 0] - A[:, 0]) * (B[:, 1] - A[:, 1])) < 1e-10; A, B, C = A[~flat], B[~flat], C[~flat]; out = np.full(x.shape, -1.0); d = (B[:, 0] - A[:, 0]) * (C[:, 1] - A[:, 1]) - (C[:, 0] - A[:, 0]) * (B[:, 1] - A[:, 1])
    for i in np.ndindex(x.shape):
        u = ((x[i] - A[:, 0]) * (C[:, 1] - A[:, 1]) - (C[:, 0] - A[:, 0]) * (y[i] - A[:, 1])) / d; v = ((B[:, 0] - A[:, 0]) * (y[i] - A[:, 1]) - (x[i] - A[:, 0]) * (B[:, 1] - A[:, 1])) / d
        hit = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6)
        if hit.any(): out[i] = (A[:, 2] + u * (B[:, 2] - A[:, 2]) + v * (C[:, 2] - A[:, 2]))[hit].max()
    return out


def bib(g):
    img = g.image(g.j['materials'][0]['pbrMetallicRoughness']['baseColorTexture']); took = []; shape = None
    for mesh in sorted(g.j['meshes'], key=lambda m: not m['name'].startswith('lod0')):
        if mesh.get('extras', {}).get('bib'): return None
        prim = mesh['primitives'][0]; a = prim['attributes']; P = g.get(a['POSITION']).astype(float).copy(); N = g.get(a['NORMAL']).astype(float).copy(); U = g.get(a['TEXCOORD_0']).copy(); J = g.get(a['JOINTS_0']).copy(); W = g.get(a['WEIGHTS_0']).copy()
        I = g.get(prim['indices']); T = I.ravel().astype(int).reshape(-1, 3).copy(); part = pieces(P, T.ravel()); ids = [i for i in np.unique(part) if (part == i).sum() > 40]
        def is_bib(i): lo, hi = P[part == i].min(0), P[part == i].max(0); return .10 < hi[0] < .16 and 1.0 < lo[1] < 1.08 and 1.34 < hi[1] < 1.43 and lo[2] > .10
        def is_belt(i): lo, hi = P[part == i].min(0), P[part == i].max(0); return hi[0] > .15 and lo[1] > 1.0 and hi[1] < 1.13 and lo[2] < -.08
        mine = [i for i in ids if is_bib(i)]; belt = [i for i in ids if is_belt(i)]; assert len(mine) == 1 and len(belt) == 1, (mesh['name'], mine, belt)
        own = np.flatnonzero(part == mine[0]); faces = np.flatnonzero(part[T[:, 0]] == mine[0]); hold = P[part == belt[0]]
        if shape is None: # one cut for both bodies, or the near one would change as it is approached
            lo, hi = P[own].min(0), P[own].max(0); top, bottom = hi[1] - .008, hold[:, 1].min() + .012; wide = np.percentile(np.abs(P[own][P[own][:, 1] < 1.25][:, 0]), 99) + .012
            v, u = np.mgrid[0:1:41j, -1:1:41j]; half = wide * (.80 + .20 * v ** .8); X, Y = u * half, top + (bottom - top) * v - .010 * (1 - u ** 2) * (1 - v) ** 3 * 1.4 # the top hangs a little between the pins
            rest = T[~np.isin(part[T[:, 0]], [mine[0], belt[0]])]; near = rest[(P[rest][:, :, 2].mean(1) > .04) & (np.abs(P[rest][:, :, 0]).max(1) < .2)]; Z = surface(P, near, X, Y); Z = np.where(Z < 0, np.nan, Z)
            for r in Z: ok = ~np.isnan(r); r[~ok] = np.interp(np.flatnonzero(~ok), np.flatnonzero(ok), r[ok])
            under = Z.copy(); Z = np.maximum(gaussian_filter(Z, 3.2, mode='nearest'), gaussian_filter(under, .8, mode='nearest')); Z = gaussian_filter(Z, 1.2, mode='nearest') + .009
            Z += .0035 * np.sin(u * 7 + 1.7 * v) * np.sin(np.pi * np.clip(v, 0, 1)) * (1 - .3 * u ** 2) + .003 * v ** 2 * np.sin(u * 15 + 1) # slack, and gathers where the belt draws it in
            inside = np.array([hold[np.abs(hold[:, 0] - x) < .03][:, 2].max() for x in X[-1]]) - .004; tuck = np.clip((v - .80) / .12, 0, 1); Z = np.where(tuck > 0, np.minimum(Z, Z * (1 - tuck) + inside * tuck), Z); shape = X, Y, Z
        X, Y, Z = shape; nx, ny, edge = GRID[mesh['name'][:4]]; iy, ix = np.rint(np.linspace(0, 40, ny + 1)).astype(int), np.rint(np.linspace(0, 40, nx + 1)).astype(int)
        Q = np.stack([X, Y, Z], -1); du, dv = np.gradient(Q, axis=1), np.gradient(Q, axis=0); n = np.cross(dv, du); n /= np.linalg.norm(n, axis=-1, keepdims=True); n *= np.sign(n[..., 2:3]); pick = np.ix_(iy, ix); pts, nrm = Q[pick].reshape(-1, 3), n[pick].reshape(-1, 3); c = nx + 1
        tri = [t for r in range(ny) for k in range(nx) for t in ((r * c + k, (r + 1) * c + k, r * c + k + 1), (r * c + k + 1, (r + 1) * c + k, (r + 1) * c + k + 1))]
        if edge: # turned back on itself along the top and down both sides
            rim = [r * c for r in range(ny, 0, -1)] + list(range(c)) + [r * c + nx for r in range(1, ny + 1)]; b = len(pts); front = pts[rim]; out = np.zeros_like(front); k = len(rim)
            for i in range(k): d = front[min(i + 1, k - 1)] - front[max(i - 1, 0)]; q = np.cross(nrm[rim[i]], d); out[i] = -q / np.linalg.norm(q)
            if out[k // 2][1] < 0: out = -out
            back = front - nrm[rim] * .010 - out * .002; pts = np.concatenate([pts, front, back]); soft = nrm[rim] * .35 + out; soft /= np.linalg.norm(soft, axis=1, keepdims=True); nrm = np.concatenate([nrm, soft, soft])
            tri += [t for i in range(k - 1) for t in ((b + i, b + i + 1, b + k + i), (b + i + 1, b + k + i + 1, b + k + i))]
        tri = np.array(tri); f = np.cross(pts[tri[:, 1]] - pts[tri[:, 0]], pts[tri[:, 2]] - pts[tri[:, 0]])
        old = P[T[faces]]; turn = np.sign(((np.cross(old[:, 1] - old[:, 0], old[:, 2] - old[:, 0]) * N[T[faces]].mean(1)).sum(1)).sum()) # wind them as the rest of the body is wound
        flip = np.sign((f * nrm[tri].mean(1)).sum(1)) != turn; tri[flip] = tri[flip][:, ::-1]
        assert len(pts) <= len(own) and len(tri) <= len(faces), (mesh['name'], len(pts), len(own), len(tri), len(faces))
        tree = cKDTree(P[own]); dist, at = tree.query(pts, 6); w = 1 / (dist + .004) ** 2; w /= w.sum(1, keepdims=True); joints = np.zeros((len(pts), J.shape[1]), J.dtype); weights = np.zeros((len(pts), W.shape[1])); scale = W[own].astype(float).sum(1).mean()
        for i in range(len(pts)):
            sums = {}
            for k in range(6):
                for q in range(J.shape[1]): sums[int(J[own[at[i, k]], q])] = sums.get(int(J[own[at[i, k]], q]), 0) + w[i, k] * float(W[own[at[i, k]], q])
            best = sorted(sums.items(), key=lambda e: -e[1])[:J.shape[1]]; total = sum(e[1] for e in best)
            for q, (joint, value) in enumerate(best): joints[i, q], weights[i, q] = joint, value / total * scale
        if np.issubdtype(W.dtype, np.integer): weights = np.floor(weights); weights[:, 0] += round(scale) - weights.sum(1) # they must still come to a whole
        # Lay it on the painting of the old cloth: the biggest island of the old bib in the atlas, drawn in a little from its torn edge.
        seam = np.unique(np.round(np.c_[P[own], U[own]], 5), axis=0, return_inverse=True)[1].ravel(); index = np.full(len(P), -1); index[own] = seam; isle = np.arange(seam.max() + 1)
        for _ in range(60):
            e = index[T[faces]]; low = isle[e].min(1); was = isle.copy(); np.minimum.at(isle, e.ravel(), np.repeat(low, 3))
            if (was == isle).all(): break
        lab = isle[seam]; facing = N[own][:, 2] > .3; best = np.bincount(lab[facing]).argmax(); q = own[(lab == best) & facing]; M, *_ = np.linalg.lstsq(np.c_[P[q][:, :2], np.ones(len(q))], U[q], rcond=None); miss = np.abs(np.c_[P[q][:, :2], np.ones(len(q))] @ M - U[q]).max() * img.shape[0]
        mid = np.array([0, (P[q][:, 1].min() + P[q][:, 1].max()) / 2]); xy = pts[:, :2].copy(); reach = np.array([.80 * np.percentile(np.abs(P[q][:, 0]), 85) / np.abs(pts[:, 0]).max(), .80 * np.ptp(P[q][:, 1]) / np.ptp(pts[:, 1])]); uv = np.c_[mid + (xy - [0, pts[:, 1].mean()]) * np.minimum(reach, 1), np.ones(len(pts))] @ M
        used = own[:len(pts)]; P[used], N[used], U[used], J[used], W[used] = pts, nrm, uv, joints, weights.astype(W.dtype); P[own[len(pts):]] = pts[0]
        T[faces] = own[0]; T[faces[:len(tri)]] = used[tri]
        for key, value in (('POSITION', P), ('NORMAL', N), ('TEXCOORD_0', U), ('JOINTS_0', J), ('WEIGHTS_0', W)): g.put(a[key], value)
        g.put(prim['indices'], T.reshape(I.shape)); mesh['extras'] = {**mesh.get('extras', {}), 'bib': 1}; took.append((len(pts), len(own), len(tri), len(faces), len(q), round(float(miss), 1)))
    return took


if __name__ == '__main__':
    root = Path(sys.argv[1])
    for name in sys.argv[2:] or WEARERS:
        g = Glb(root / f'{name}.glb'); done = bib(g)
        if done: g.save(root / f'{name}.glb')
        print(name, done, flush=True)
