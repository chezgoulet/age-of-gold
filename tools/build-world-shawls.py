#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Lays a new kerchief round the shoulders: close at the neck, hanging in folds, pinned at the breast, with a turned hem all round.

  uv run --script tools/build-world-shawls.py public/assets/world/people [name ...]

Runs last, after build-world-bibs.py, and in the same way: the old shawl's points and triangles are used again, so none is added and
faces.bin and kin.bin stay as they are. Marked by extras.shawl; to redo, start from the commit before.
"""
import sys
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter

f = Path(__file__).with_name('build-world-bibs.py'); L = {'__name__': 'lib', '__file__': str(f)}; exec(compile(f.read_text().rsplit("if __name__ == '__main__'", 1)[0], f.name, 'exec'), L)
Glb, pieces, sew = L['Glb'], L['pieces'], L['sew']
WEARERS = ('market', 'goodwife', 'beggar')
# Seen from the middle of the chest: how high above level the shawl's neck and its hem lie, by the way one looks (0 the breast, 180 the back).
WAY, NECK, HEM = np.radians([0, 12, 35, 60, 90, 118, 145, 180]), np.radians([4, 14, 40, 57, 66, 69, 71, 72]), np.radians([-14, -13, -3, 17, 36, 12, -36, -46])


def cast(P, T, C, D):
    """How far the clothes reach from C along each direction: the outermost triangle met."""
    out = np.full(len(D), np.nan); A, B, E = P[T[:, 0]] - C, P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]
    for i, d in enumerate(D):
        h = np.cross(d, E); det = (B * h).sum(1); ok = np.abs(det) > 1e-12; inv = 1 / np.where(ok, det, 1); u = -(A * h).sum(1) * inv; q = np.cross(-A, B); v = (q @ d) * inv; t = (E * q).sum(1) * inv; hit = ok & (u >= -1e-4) & (v >= -1e-4) & (u + v <= 1.0001) & (t > .02)
        if hit.any(): out[i] = t[hit].max()
    return out


def shawl(g):
    img = g.image(g.j['materials'][0]['pbrMetallicRoughness']['baseColorTexture']); took = []; shape = None
    for mesh in sorted(g.j['meshes'], key=lambda m: not m['name'].startswith('lod0')):
        if mesh.get('extras', {}).get('shawl'): return None
        prim = mesh['primitives'][0]; a = prim['attributes']; P = g.get(a['POSITION']).astype(float).copy(); N = g.get(a['NORMAL']).astype(float).copy(); U = g.get(a['TEXCOORD_0']).copy(); J = g.get(a['JOINTS_0']).copy(); W = g.get(a['WEIGHTS_0']).copy()
        I = g.get(prim['indices']); T = I.ravel().astype(int).reshape(-1, 3).copy(); part = pieces(P, T.ravel()); box = {i: (P[part == i].min(0), P[part == i].max(0)) for i in np.unique(part) if (part == i).sum() > 40}
        mine = [i for i, (lo, hi) in box.items() if .22 < hi[0] < .30 and lo[0] < -.22 and 1.28 < lo[1] < 1.36 and 1.55 < hi[1] < 1.66]; dress = [i for i, (lo, hi) in box.items() if lo[1] < 1.05 and hi[1] > 1.5 and hi[0] > .35]; assert len(mine) == len(dress) == 1, (mesh['name'], mine, dress)
        own = np.flatnonzero(part == mine[0]); faces = np.flatnonzero(part[T[:, 0]] == mine[0]); cloth = np.flatnonzero(part[T[:, 0]] == dress[0])
        if shape is None:
            C = np.array([0, P[own][:, 1].max() - .27, .01]); v, u = np.mgrid[0:1:25j, -1:1:129j]; phi = u * np.pi; way = np.abs(phi); high = np.interp(way, WAY, NECK); low = np.interp(way, WAY, HEM); high, low = (gaussian_filter(e, (0, 3), mode='wrap') for e in (high, low)); tilt = high + (low - high) * v
            D = np.stack([np.sin(phi) * np.cos(tilt), np.sin(tilt), np.cos(phi) * np.cos(tilt)], -1); near = T[cloth][(np.abs(P[T[cloth]][:, :, 0]).max(1) < .42)]; R = cast(P, near, C, D.reshape(-1, 3)).reshape(phi.shape)
            for c in R.T: ok = ~np.isnan(c); c[~ok] = np.interp(np.flatnonzero(~ok), np.flatnonzero(ok), c[ok]) if ok.any() else .2
            ring = lambda x, s: np.c_[gaussian_filter(np.c_[x[:, :-1], x[:, :-1], x[:, :-1]], s, mode='nearest')[:, 128:256], np.zeros(len(x))]
            def even(x, s): y = ring(x, s); y[:, -1] = y[:, 0]; return y
            R = even(np.maximum(even(R, (1.5, 4)), even(R, (.6, 1.2))), (1, 1.6)) + .011
            fold = np.sin(way * 9 + 2.2 * v) * .5 + np.sin(way * 15 - 1.5 * v + 1) * .3; R += .007 * fold * np.clip(v * 1.6, 0, 1) * np.clip(way / .5, 0, 1) + .006 * np.exp(-(way / .16) ** 2) * (1 - (2 * v - 1) ** 2) # hanging folds, and a little bunch where it is pinned
            shape = C + D * R[..., None]; cut = (C, tilt)
        fine = mesh['name'].startswith('lod0'); nx, ny = (64, 12) if fine else (17, 4); assert 2 * nx * ny <= len(faces), (mesh['name'], len(faces)); iy, ix = np.rint(np.linspace(0, 24, ny + 1)).astype(int), np.rint(np.linspace(0, 128, nx + 1)).astype(int); wrap = np.concatenate([shape[:, -2:-1], shape, shape[:, 1:2]], 1)
        n = np.cross(np.gradient(shape, axis=0), np.gradient(wrap, axis=1)[:, 1:-1]); n /= np.linalg.norm(n, axis=-1, keepdims=True); n *= np.sign((n * (shape - C)).sum(-1, keepdims=True)); pick = np.ix_(iy, ix); pts, nrm = shape[pick].reshape(-1, 3), n[pick].reshape(-1, 3); c = nx + 1; at = np.stack([np.abs(u[pick]) * .30, -v[pick] * .20], -1).reshape(-1, 2)
        tri = [t for r in range(ny) for k in range(nx) for t in ((r * c + k, (r + 1) * c + k, r * c + k + 1), (r * c + k + 1, (r + 1) * c + k, (r + 1) * c + k + 1))]
        if fine: # both edges are turned under
            for row, other in ((0, 1), (ny, ny - 1)):
                rim = np.arange(c) + row * c; out = pts[rim] - pts[np.arange(c) + other * c]; out /= np.linalg.norm(out, axis=1, keepdims=True); b = len(pts); soft = nrm[rim] * .4 + out; soft /= np.linalg.norm(soft, axis=1, keepdims=True)
                pts = np.concatenate([pts, pts[rim], pts[rim] - nrm[rim] * .011 - out * .003]); nrm = np.concatenate([nrm, soft, soft]); at = np.concatenate([at, at[rim], at[rim]]); tri += [t for i in range(nx) for t in ((b + i, b + i + 1, b + c + i), (b + i + 1, b + c + i + 1, b + c + i))]
        # The dress well under it goes, or a lifted shoulder comes through.
        C, tilt = cut; Q = P[T[cloth]] - C; w = np.abs(np.arctan2(Q[..., 0], Q[..., 2])); e = np.arctan2(Q[..., 1], np.hypot(Q[..., 0], Q[..., 2])); hi, lo = np.interp(w, WAY, NECK), np.interp(w, WAY, HEM); place = (hi - e) / (hi - lo); gone = cloth[((place > .14) & (place < .82) & (np.linalg.norm(Q, axis=-1) < .34)).all(1)]; T[gone] = T[gone][:, :1]
        took.append((len(gone), sew(img, P, N, U, J, W, T, own, faces, pts, nrm, tri, mesh['name'], at, -1)))
        for key, value in (('POSITION', P), ('NORMAL', N), ('TEXCOORD_0', U), ('JOINTS_0', J), ('WEIGHTS_0', W)): g.put(a[key], value)
        g.put(prim['indices'], T.reshape(I.shape)); mesh['extras'] = {**mesh.get('extras', {}), 'shawl': 1}
    return took


if __name__ == '__main__':
    root = Path(sys.argv[1])
    for name in sys.argv[2:] or WEARERS:
        g = Glb(root / f'{name}.glb'); done = shawl(g)
        if done: g.save(root / f'{name}.glb')
        print(name, done, flush=True)
