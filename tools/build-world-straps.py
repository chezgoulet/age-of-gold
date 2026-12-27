#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Lays the fall of a neckcloth beneath the strap worn over it, where it came through in shreds.

  uv run --script tools/build-world-straps.py public/assets/world/people captain soldier

Runs last, after build-world-stocks.py. Points move and none is added, so faces.bin stays as it is. Marked by extras.straps.
"""
import sys
from pathlib import Path
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

def borrow(name, cut):
    f = Path(__file__).with_name(name); ns = {'__name__': 'lib', '__file__': str(f)}; exec(compile(f.read_text().rsplit(cut, 1)[0], name, 'exec'), ns); return ns
L = borrow('build-world-stocks.py', "if __name__ == '__main__'"); Glb, unit, weld = L['Glb'], L['unit'], L['weld']


def strap(g, mesh):
    """Fall and strap are welded pieces: the one hangs from the throat at the middle, the other runs from high on a shoulder down across the breast."""
    pr = mesh['primitives'][0]; at = pr['attributes']; P = g.get(at['POSITION']).astype(float); T = g.get(pr['indices']).reshape(-1, 3).astype(int); w = weld(P); n = w.max() + 1; t = w[T]
    part = connected_components(coo_matrix((np.ones(len(t) * 2), (t[:, :2].ravel(), t[:, 1:].ravel())), (n, n)), directed=False)[1][t[:, 0]]; fall = belt = None
    for q in np.nonzero(np.bincount(part) > 100)[0]:
        V = P[np.unique(T[part == q])]; lo, hi = V.min(0), V.max(0)
        if lo[1] > 1.3 and hi[1] < 1.56 and hi[1] - lo[1] > .1 and abs(lo[0] + hi[0]) < .03 and hi[0] - lo[0] < .16 and lo[2] > .02: fall = q
        if hi[1] > 1.5 and lo[1] < 1.2 and hi[0] - lo[0] > .2 and np.ptp(V[V[:, 1] > hi[1] - .04][:, 0]) < .12: belt = q
    if fall is None or belt is None: return None
    b = np.random.default_rng(5).dirichlet((1, 1, 1), 24); on = np.einsum('kj,ijl->kil', b, P[T[part == belt]]).reshape(-1, 3); on = on[on[:, 2] > 0]; v = np.unique(T[part == fall]); push = np.zeros(len(v))
    for k, near in enumerate(cKDTree(on[:, :2]).query_ball_point(P[v][:, :2], .012)):
        if near: push[k] = max(0, P[v[k], 2] - (on[near][:, 2].min() - .004))
    P[v, 2] -= np.minimum(push, .03); g.put(at['POSITION'], P); return int((push > .0005).sum()), round(float(push.max()) * 1000, 1)


if __name__ == '__main__':
    root = Path(sys.argv[1]); only = set(sys.argv[2:])
    for path in sorted(root.glob('*.glb')):
        if only and path.stem not in only: continue
        g = Glb(path); near = next((m for m in g.j['meshes'] if m['name'].startswith('lod0')), None)
        if not near or near.get('extras', {}).get('straps'): continue
        laid = strap(g, near)
        if laid: near['extras'] = {**near.get('extras', {}), 'straps': 1}; g.save(path); print(path.stem, 'points laid under', *laid, 'mm', flush=True)
