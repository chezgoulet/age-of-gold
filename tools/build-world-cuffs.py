#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Trues the ends of sleeves and cuffs: they were torn out of a finer mesh, and their rims wandered up and down the arm by an inch.
Also takes away the bare shoulders under a dress, which came through at the armpit in mid-stride,
and the foot of the bodice inside the skirt, which came through below the waist in dark patches.

  uv run --script tools/build-world-cuffs.py public/assets/world/people [name ...]

Runs last, after build-world-stains.py. Points slide along the arm and none is added. Marked by extras.cuffs; to redo, start from the commit before.
"""
import sys
from pathlib import Path
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

f = Path(__file__).with_name('build-world-bibs.py'); L = {'__name__': 'lib', '__file__': str(f)}; exec(compile(f.read_text().rsplit("if __name__ == '__main__'", 1)[0], f.name, 'exec'), L)
WEARERS = ('lady', 'goodwife', 'market', 'maid')
CUFFS = ('lady',)  # the maid's shift comes through at the shoulder if hers is moved; the others' are straight already


def true(g, cuffs, shoulders):
    took = []
    for mesh in g.j['meshes']:
        if mesh.get('extras', {}).get('cuffs'): return None
        prim = mesh['primitives'][0]; a = prim['attributes']; P = g.get(a['POSITION']).astype(float).copy(); T = g.get(prim['indices']).ravel().astype(int).reshape(-1, 3); T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]; part = L['pieces'](P, T.ravel())
        _, first, inv = np.unique(np.round(P, 5), axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); Q = P[first]; E = np.sort(inv[T][:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2), 1); u, c = np.unique(E, axis=0, return_counts=True); rim = u[c == 1]; new = Q.copy(); own = part[first]
        lab = connected_components(coo_matrix((np.ones(len(rim)), (rim[:, 0], rim[:, 1])), (len(Q), len(Q))), False)[1]
        for i in np.unique(lab[rim]) if cuffs else ():
            at = np.unique(rim[lab[rim[:, 0]] == i]); q = Q[at]
            if len(at) < 5 or np.abs(q[:, 0]).min() < .19 or q[:, 1].min() < 1.25 or np.abs(q[:, 0]).max() > .6 or np.ptp(q[:, 1]) < .05: continue # only what goes round an arm
            if np.abs(Q[own == own[at[0]]][:, 0]).max() > .7: continue # the arm's own end, inside the sleeve
            if np.ptp(q[:, 0]) > .09: # a cuff slit along the arm: only its outer end
                end = np.abs(q[:, 0]) > np.abs(q[:, 0]).max() - .04; at, q = at[end], q[end]
                if len(at) < 4: continue
            A = np.c_[np.ones(len(q)), q[:, 1:] - q[:, 1:].mean(0)]; fit = np.linalg.solve(A.T @ A + np.diag([0, .004, .004]), A.T @ q[:, 0]); move = A @ fit - q[:, 0]
            near = np.flatnonzero(own == own[at[0]]); d, k = cKDTree(q).query(Q[near], min(3, len(q))); w = 1 / (d + .002) ** 2; new[near, 0] += (move[k] * w).sum(1) / w.sum(1) * np.exp(-(d[:, 0] / .022) ** 2); new[at, 0] = q[:, 0] + move
            took.append((mesh['name'], round(float(q[:, 0].mean()), 2), len(at), round(float(np.abs(move).max() * 1000), 1)))
        I = g.get(prim['indices']); F = I.ravel().astype(int).reshape(-1, 3).copy(); head = [i for i in np.unique(part) if .25 < P[part == i][:, 0].max() < .33 and P[part == i][:, 1].max() > 1.75 and P[part == i][:, 1].min() > 1.2]; assert len(head) == shoulders, (mesh['name'], head)
        bare = np.flatnonzero(np.isin(part[F[:, 0]], head) & (np.abs(P[F][:, :, 0]).min(1) > (.148 if cuffs else .13)) & (P[F][:, :, 1].max(1) < 1.6)); F[bare] = F[bare][:, :1]; g.put(prim['indices'], F.reshape(I.shape)); took.append((mesh['name'], 'skin', len(bare)))
        top = [i for i in np.unique(part) if .9 < P[part == i][:, 1].min() < 1.05 and P[part == i][:, 1].max() > 1.45]; assert len(top) == 1, (mesh['name'], top)
        F = F.copy(); foot = np.flatnonzero((part[F[:, 0]] == top[0]) & (P[F][:, :, 1].max(1) < 1.05)); F[foot] = F[foot][:, :1]; g.put(prim['indices'], F.reshape(I.shape)); took.append((mesh['name'], 'foot', len(foot)))
        tuck = np.clip((1.085 - new[:, 1]) / .05, 0, 1) * (own == top[0]) * .024; r_ = np.hypot(new[:, 0], new[:, 2] - .02); new[:, 0] -= new[:, 0] / r_ * tuck; new[:, 2] -= (new[:, 2] - .02) / r_ * tuck
        g.put(a['POSITION'], new[inv]); mesh['extras'] = {**mesh.get('extras', {}), 'cuffs': 1}
    return took


if __name__ == '__main__':
    root = Path(sys.argv[1])
    for name in sys.argv[2:] or WEARERS:
        g = L['Glb'](root / f'{name}.glb'); done = true(g, name in CUFFS, name != 'maid')
        if done is not None: g.save(root / f'{name}.glb')
        print(name, done, flush=True)
