#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Cleans foreheads: takes off a painted fringe that no longer lies under the hair, and flecks left where the scalp was joined.

  uv run --script tools/build-world-tidy.py public/assets/world/people [name ...]

Runs after build-world-finish.py; only the colour picture inside each glb changes, so faces.bin and the rest stay as they are.
paint_hairline in build-world-people.py drew a hairline for the hair as it was first modelled. Where the hair has since moved up
(FRINGE) the paint stayed behind as a brown band over the brows, which looked like dirt or a bad shadow under a hat.
The flecks are texels with an alpha below one: elsewhere that means dyed cloth, so the shader made them dark.
Marked by extras.tidy; to redo, start from `git show 1b2080a:<file>`.
"""
import json, sys
from pathlib import Path
import numpy as np
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree

hair = {'__name__': 'hair', '__file__': __file__}; exec(compile(Path(__file__).with_name('build-world-hair.py').read_text().rsplit('main()', 1)[0], 'hair', 'exec'), hair)
Glb, look, scatter = (hair[k] for k in ('Glb', 'look', 'scatter'))
FRINGE = {'boy', 'publican', 'carpenter'}
FLECKS = {'lady', 'maid', 'goodwife', 'gentleman', 'market'}
ease = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))


def tidy(name, g, fc):
    mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0')); pr = mesh['primitives'][0]
    if mesh.get('extras', {}).get('tidy'): return False
    pbr = g.j['materials'][pr['material']]['pbrMetallicRoughness']; im, mr = g.image(pbr['baseColorTexture']), g.image(pbr['metallicRoughnessTexture']); P = (g.get(pr['attributes']['POSITION']) - np.array(fc['eyes'])).astype(float); U = g.get(pr['attributes']['TEXCOORD_0']).astype(float); T = g.get(pr['indices']).reshape(-1, 3).astype(int)
    c, k = P[T].mean(1), np.median([look(mr, U[T].mean(1) * .5 + U[T][:, i] * .5)[:, 0] for i in range(3)], 0); area = (np.abs(c[:, 0]) < .075) & (c[:, 1] > .012) & (c[:, 1] < .10) & (c[:, 2] > -.075); skin = T[area & (k > .9)]; brow = (np.abs(c[:, 0]) < .062) & (c[:, 1] < .030) & (c[:, 2] > -.045) & (T >= fc['bare']).all(1); locks = T[area & (np.abs(k - .5) < .13) & ~brow]
    f, b = scatter(P, skin, .0004, np.random.default_rng(1)); s, uv = np.einsum('ij,ijk->ik', b, P[skin[f]]), np.einsum('ij,ijk->ik', b, U[skin[f]]); was = look(im, uv); ok = was[:, 3] > .42; s, uv, was = s[ok], uv[ok], was[ok]; col = was[:, :3] ** 2.2; lum = col.mean(1); rng = np.random.default_rng(2); some = rng.permutation(len(s))[:12000]
    # A fleck is a small spot unlike what lies round it.
    near = col[some][cKDTree(s[some]).query(s, k=60, workers=-1)[1]]; usual = np.median(near, 1); odd = ease((np.abs(col / np.maximum(usual, 1e-3) - 1).max(1) - .10) / .10) * (s[:, 1] > .028); new = col + (usual - col) * odd[:, None]; print(name, 'flecks', int((odd > .5).sum()), 'of', len(s), 'dyed by mistake', int((was[:, 3] < .97).sum()), end=' ')
    if name in FRINGE:
        mid = (np.abs(s[:, 0]) < .012) & (s[:, 1] < .026); ref = np.percentile(lum[mid], 60); clean = np.flatnonzero((lum > ref * .80) & (s[:, 1] > .014)); base = np.median(col[mid & (lum > ref * .8)], 0); far = cKDTree(np.einsum('ij,ijk->ik', (h := scatter(P, locks, .0012, rng))[1], P[locks[h[0]]])).query(s, workers=-1)[0]
        d, i = cKDTree(s[clean]).query(s, k=150, workers=-1); w = 1 / (d + .003) ** 2; fair = np.einsum('ij,ijk->ik', w, col[clean][i]) / w.sum(1, keepdims=True); fair = fair * .5 + base * .5; dirty = ease((.88 - lum / ref) / .16); shade = .72 + .28 * ease(far / .009); side = 1 - ease((np.abs(s[:, 0]) - .050) / .012)
        share = (dirty * np.maximum(side, ease((far - .003) / .004)) * (s[:, 1] > .016 + .25 * np.maximum(0, np.abs(s[:, 0]) - .04)))[:, None]; new = new * (1 - share) + fair * shade[:, None] * share; print('band of paint', int((share > .5).sum()), end='')
    print(); h, w = im.shape[:2]; j = (uv[:, 1] % 1 * h).astype(int) * w + (uv[:, 0] % 1 * w).astype(int); n = np.bincount(j, minlength=h * w); over = lambda v: (np.bincount(j, v, minlength=h * w) / np.maximum(n, 1)).reshape(h, w); G = np.stack([over(new[:, k]) for k in range(3)], -1); changed = over((np.abs(new - col).max(1) > .004) | (was[:, 3] < .97)) > 0
    gap, (y, x) = distance_transform_edt(n.reshape(h, w) == 0, return_indices=True); hit = (gap < 2.5) & changed[y, x]; im[hit, :3] = G[y, x][hit].clip(0, 1) ** (1 / 2.2); im[hit, 3] = 1; g.paint(pbr['baseColorTexture'], im); mesh['extras'] = {**mesh.get('extras', {}), 'tidy': 1}; return True


if __name__ == '__main__':
    root = Path(sys.argv[1]); faces = json.loads((root / 'faces.json').read_text())['people']
    for name in sys.argv[2:] or sorted(FRINGE | FLECKS):
        g = Glb(root / f'{name}.glb')
        if tidy(name, g, faces[name]): g.save(root / f'{name}.glb')
