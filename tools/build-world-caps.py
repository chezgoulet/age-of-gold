#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Lays the short cap sleeves of a bodice down on the sleeves beneath, where they stood out from the shoulders like wings.

  uv run --script tools/build-world-caps.py public/assets/world/people maid

Runs last, after build-world-straps.py. Points move toward the bone of the arm and none is added, so faces.bin stays as it is. Marked by extras.caps.
"""
import sys
from pathlib import Path
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

def borrow(name, cut):
    f = Path(__file__).with_name(name); ns = {'__name__': 'lib', '__file__': str(f)}; exec(compile(f.read_text().rsplit(cut, 1)[0], name, 'exec'), ns); return ns
L = borrow('build-world-stocks.py', "if __name__ == '__main__'"); Glb, unit, weld = L['Glb'], L['unit'], L['weld']
CLEAR, SECTORS = .007, 16  # how far a cap lies off the sleeve beneath; steps round the arm


def lay(g, mesh):
    """A cap is the end of the piece that also covers the breast; the sleeve is the largest other cloth about the same bone."""
    pr = mesh['primitives'][0]; at = pr['attributes']; P, N = g.get(at['POSITION']).astype(float), g.get(at['NORMAL']).astype(float); T = g.get(pr['indices']).reshape(-1, 3).astype(int); w = weld(P); n = w.max() + 1; t = w[T]
    skin = g.j['skins'][0]; names = [g.j['nodes'][i]['name'] for i in skin['joints']]; bind = g.get(skin['inverseBindMatrices']); place = lambda b: np.linalg.inv(bind[names.index(b)].reshape(4, 4))[3, :3]
    part = connected_components(coo_matrix((np.ones(len(t) * 2), (t[:, :2].ravel(), t[:, 1:].ravel())), (n, n)), directed=False)[1]; mine = part[w]; done = []
    U = g.get(at['TEXCOORD_0']).astype(float) % 1; r = g.image(g.j['materials'][0]['pbrMetallicRoughness']['metallicRoughnessTexture'])[..., 0]; cloth = r[(U[:, 1] * r.shape[0]).astype(int) % r.shape[0], (U[:, 0] * r.shape[1]).astype(int) % r.shape[1]] < .16
    chest = place('spine_03'); near = cloth & (np.abs(P[:, 0]) < .1) & (np.abs(P[:, 1] - chest[1]) < .12) & (P[:, 2] > chest[2]); bodice = max(np.unique(mine[near]), key=lambda q: P[(mine == q) & near][:, 2].max())
    for s in 'lr':
        A, E = place(f'upperarm_{s}'), place(f'lowerarm_{s}'); d = E - A; size = np.linalg.norm(d); d /= size; along = (P - A) @ d; off = P - A - along[:, None] * d; R = np.linalg.norm(off, axis=1); up = unit(np.cross(d, [0, 0, 1.])[None])[0]; side = np.cross(d, up)
        turn = ((np.arctan2(off @ side, off @ up) / (2 * np.pi)) % 1) * SECTORS; reach = (along > .0) & (along < size * .8) & (R < .2); cap = reach & (mine == bodice); under = reach & cloth & (mine != bodice)
        if cap.sum() < 20 or under.sum() < 20: continue
        limit = np.full(SECTORS, np.nan)
        for k in range(SECTORS):
            gap = np.abs((turn - k - .5 + SECTORS / 2) % SECTORS - SECTORS / 2); q = under & (gap < 1.2)
            if q.sum() > 2: limit[k] = np.percentile(R[q], 85) + CLEAR
        ok = ~np.isnan(limit); limit = np.interp(np.arange(SECTORS), np.flatnonzero(ok), limit[ok], period=SECTORS); limit = (np.roll(limit, 1) + 2 * limit + np.roll(limit, -1)) / 4
        most = np.interp(turn, np.arange(SECTORS) + .5, limit, period=SECTORS); k = np.clip(along / .045, 0, 1); k = k * k * (3 - 2 * k); over = cap & (R > most); pull = np.where(over, (R - most) * k, 0); P -= off / np.maximum(R, 1e-6)[:, None] * pull[:, None]; done.append((int((pull > .001).sum()), round(float(pull.max()) * 1000, 1)))
    f = T[(mine[T] == bodice).all(1)]; face = np.zeros((n, 3)); area = np.cross(P[f[:, 1]] - P[f[:, 0]], P[f[:, 2]] - P[f[:, 0]])
    for k in range(3): np.add.at(face, w[f[:, k]], area)
    fresh = unit(face)[w]; hit = (mine == bodice) & ((fresh * N).sum(1) > .2) & (np.abs(P[:, 0]) > .1); N[hit] = fresh[hit]; g.put(at['POSITION'], P); g.put(at['NORMAL'], N); return done


if __name__ == '__main__':
    root = Path(sys.argv[1])
    for name in sys.argv[2:]:
        g = Glb(root / f'{name}.glb'); mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0'))
        if mesh.get('extras', {}).get('caps'): continue
        print(name, 'points and most mm, left and right', lay(g, mesh)); mesh['extras'] = {**mesh.get('extras', {}), 'caps': 1}; g.save(root / f'{name}.glb')
