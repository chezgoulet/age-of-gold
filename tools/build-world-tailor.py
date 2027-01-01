#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Takes in the coats: cuffs that stood off the arm like rings, a sash as thick as a plank, and silk that shone like wet leather.

  uv run --script tools/build-world-tailor.py public/assets/world/people [name ...]

Runs after build-world-tidy.py. No point is added or taken away, so faces.bin and kin.bin stay as they are.
Marked by extras.tailor on the mesh; to redo, start again from the commit before.
"""
import json, sys
from pathlib import Path
import numpy as np

def borrow(name, cut=None):
    f = Path(__file__).with_name(name); src = f.read_text(); ns = {'__name__': 'lib', '__file__': str(f)}; exec(compile(src.rsplit(cut, 1)[0] if cut else src, name, 'exec'), ns); return ns
Glb, pieces = borrow('build-world-hair.py', 'main()')['Glb'], borrow('build-world-gowns.py')['pieces']
COATS = {'captain', 'buccaneer', 'merchant', 'gentleman', 'governor', 'soldier'}
UNSASHED = {'governor'}
RIBBON = {'daughter'}  # keeps hers, as a ribbon a third as deep
GOWNS = {'daughter', 'lady'}
CLOSE, KEEP = 0.050, 0.60  # a cuff begins this far from the bone, and keeps this much of what it stands beyond that
ease = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))


def tailor(name, g):
    skin = g.j['skins'][0]; names = [g.j['nodes'][i]['name'] for i in skin['joints']]; bind = g.get(skin['inverseBindMatrices'])
    place = lambda n: np.linalg.inv(bind[names.index(n)].reshape(4, 4))[3, :3]; took = []
    for mesh in g.j['meshes']:
        if mesh.get('extras', {}).get('tailor'): return None
        p = mesh['primitives'][0]; a = p['attributes']; P = g.get(a['POSITION']).astype(float).copy(); part = pieces(g.get(a['POSITION']), g.get(p['indices']).ravel().astype(int)); J = g.get(a['JOINTS_0']).astype(int); W = g.get(a['WEIGHTS_0']).astype(float); W /= W.sum(1, keepdims=True); moved = 0
        for s in 'lr' if name in COATS else '':
            elbow, wrist = place(f'lowerarm_{s}'), place(f'hand_{s}'); ax = wrist - elbow; L = np.linalg.norm(ax); ax = ax / L; v = P - elbow; along = v @ ax; out = v - along[:, None] * ax; r = np.linalg.norm(out, axis=1)
            on = (W * (J == names.index(f'lowerarm_{s}'))).sum(1) > .5; k = ease((along / L - .12) / .25) * on * (along < L * 1.02); ring = np.isin(part, [i for i in np.unique(part[on > 0]) if on[part == i].mean() > .97 and r[part == i].max() > .09]); want = np.where(r > CLOSE, CLOSE + (r - CLOSE) * np.where(ring, KEEP, KEEP * .72), r);  # what is under the cuff goes in further
            new = r + (want - r) * k
            P += out * (new / np.maximum(r, 1e-6) - 1)[:, None]; moved += int((new < r - 1e-4).sum())
        if name in UNSASHED | RIBBON:
            one = names.index('spine_01'); alone = (W * (J == one)).sum(1) > .99
            for q in (part == k for k in np.unique(part)):
                if q.sum() > 20 and alone[q].all() and np.ptp(P[q, 1]) < .16 and np.ptp(P[q, 0]) > .3: 
                    if name in RIBBON: mid = np.median(P[q, 1]); P[q, 1] = mid + (P[q, 1] - mid) * .36; c = P[q].mean(0); P[q, 0] = c[0] + (P[q, 0] - c[0]) * .93; P[q, 2] = c[2] + (P[q, 2] - c[2]) * 1.0
                    else: P[q] = P[q].mean(0)  # folded away to nothing, inside him
                    moved += int(q.sum())
        g.put(a['POSITION'], P); mesh['extras'] = {**mesh.get('extras', {}), 'tailor': 1}; took.append(moved)
    t = g.j['materials'][0]['pbrMetallicRoughness']['metallicRoughnessTexture']; mr = g.image(t); silk = (mr[..., 0] < .16) & (mr[..., 1] < .6)
    mr[..., 1] = np.where(silk, .64 + (mr[..., 1] - .4) * .5, mr[..., 1]); g.paint(t, mr); return took, round(float(silk.mean()), 3)


if __name__ == '__main__':
    root = Path(sys.argv[1])
    for name in sys.argv[2:] or sorted(COATS | GOWNS):
        g = Glb(root / f'{name}.glb'); done = tailor(name, g)
        if done: g.save(root / f'{name}.glb')
        print(name, 'points moved per body, share of silk:', done or 'already done')
