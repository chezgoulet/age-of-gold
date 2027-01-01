#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Marks as skin what is skin, on faces and necks.

  uv run --script tools/build-world-marks.py public/assets/world/people [name ...]

The roughness map's red channel says what a texel is, and the people shader gives pores and blood only to what
is wholly skin. Under the jaw, on the neck and along seams in the cheek some was left at the wet of an eye, and
showed as smooth dark patches with straight edges. Runs last. Hair, beards, eyes and the hairline are left be.
Curls that grew through the bowl of the market woman's ears are folded away.
Whoever is done is marked (extras.marked).
"""
import json, sys
from pathlib import Path
import numpy as np
from scipy.ndimage import binary_dilation
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

src = Path(__file__).with_name('build-world-lashes.py'); L = {'__name__': 'lashes', '__file__': str(src)}; exec(compile(src.read_text(), 'lashes', 'exec'), L)


def cover(P, U, T, H, W, rng, per=6):
    """Texels under triangles T, each with a place on the body."""
    q = U[T]; area = np.abs((q[:, 1, 0] - q[:, 0, 0]) * (q[:, 2, 1] - q[:, 0, 1]) - (q[:, 2, 0] - q[:, 0, 0]) * (q[:, 1, 1] - q[:, 0, 1])) / 2 * H * W; f = np.repeat(np.arange(len(T)), np.ceil(area * per).astype(int) + 8); b = rng.dirichlet((1, 1, 1), len(f))
    uv = np.einsum('ij,ijk->ik', b, q[f]) % 1; return (uv[:, 1] * H).astype(int).clip(0, H - 1), (uv[:, 0] * W).astype(int).clip(0, W - 1), np.einsum('ij,ijk->ik', b, P[T[f]])


if __name__ == '__main__':
    out = Path(sys.argv[1]); only = set(sys.argv[2:]); faces = json.loads((out / 'faces.json').read_text()); shapes = np.frombuffer((out / 'faces.bin').read_bytes(), 'i1')
    for name, fc in faces['people'].items():
        g = L['Glb'](out / f'{name}.glb'); mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0'))
        if (only and name not in only) or mesh.get('extras', {}).get('marked'): continue
        pr = mesh['primitives'][0]; at = pr['attributes']; P = g.get(at['POSITION']).astype(float); U = g.get(at['TEXCOORD_0']).astype(float); T = g.get(pr['indices']).reshape(-1, 3).astype(int); n = len(P); slot = g.j['materials'][pr['material']]['pbrMetallicRoughness']['metallicRoughnessTexture']; mr = g.image(slot).copy(); H, W = mr.shape[:2]; rng = np.random.default_rng(7)
        w = np.unique(np.round(P, 5), axis=0, return_inverse=True)[1].ravel(); E = np.concatenate([w[T[:, [0, 1]]], w[T[:, [1, 2]]]]); k, lab = connected_components(coo_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), shape=(w.max() + 1,) * 2)); lab = lab[w]
        kind = mr[(U[:, 1] % 1 * H).astype(int).clip(0, H - 1), (U[:, 0] % 1 * W).astype(int).clip(0, W - 1), 0]; arm = shapes[fc['offset']:fc['offset'] + n * 16].reshape(4, n, 4)[1:, :, 3].astype(float) * (.03 / 127); ball = (np.square(arm).sum(0) > 3e-5) & (np.arange(n) < fc['bare'])
        most = np.array([np.median(kind[lab == c]) for c in range(k)]); skin = (most[lab] > .9) & ~ball; e = fc['eyes'][1]
        ours = skin[T].all(1); head = P[T][..., 1].max(1) > e - .26; y, x, p = cover(P, U, T[ours & head], H, W, rng); oy, ox, _ = cover(P, U, T[~ours], H, W, rng); other = np.zeros((H, W), bool); other[oy, ox] = True
        turn = np.abs(np.arctan2(p[:, 0], p[:, 2] - .02)); up = p[:, 1] - e; where = ((turn < 1.0) & (up < .055)) | ((up < -.045) & (turn < 2.2)); r = mr[y, x, 0]; wrong = where & (r > .56) & (r < .985)
        on = np.zeros((H, W), bool); on[y[wrong], x[wrong]] = True; near = np.zeros((H, W), bool); near[y[where], x[where]] = True; held = np.zeros((H, W), bool); held[y[~where], x[~where]] = True
        gutter = binary_dilation(near, iterations=4) & ~near & ~other & ~held; on = (on & ~other) | gutter
        if name == 'market':
            size = np.bincount(lab[T[:, 0]], minlength=k); q = P - [0, e, 0]; bowl = (np.abs(q[:, 0]) > .072) & (q[:, 1] > -.034) & (q[:, 1] < .014) & (q[:, 2] > -.028) & (q[:, 2] < .026)
            curl = (size > 0) & (size <= 8) & (most < .62) & (np.bincount(lab, bowl, k) > 0); t = curl[lab[T[:, 0]]]; T[t] = T[t][:, :1]; g.put(pr['indices'], T.reshape(-1, 1)); print('curls out of the ears', int(curl.sum()))
        mr[on, 0] = 1. if mr.max() <= 1.5 else 255; g.paint(slot, mr, 95); mesh['extras'] = {**mesh.get('extras', {}), 'marked': 1}; g.save(out / f'{name}.glb'); print(name, 'texels', int(on.sum()), 'of which seam', int(gutter.sum()), 'shared', int((other & near).sum()))
