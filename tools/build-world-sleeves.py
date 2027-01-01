#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Takes in the sleeves, which stood twice as wide as the arm and ballooned when it was bent, and creases the roll on caps, which was smooth as a hoop.

  uv run --script tools/build-world-sleeves.py public/assets/world/people [name ...]

Runs last, after build-world-weave.py. Points move but none is added, so faces.bin and kin.bin stay as they are. A coat keeps its cuffs.
Marked by extras.sleeves; to redo, start from the commit before.
"""
import sys
from pathlib import Path
import numpy as np

def borrow(name, cut):
    f = Path(__file__).with_name(name); ns = {'__name__': 'lib', '__file__': str(f)}; exec(compile(f.read_text().rsplit(cut, 1)[0], name, 'exec'), ns); return ns
L = borrow('build-world-weave.py', "if __name__ == '__main__'"); Glb, ease = L['Glb'], L['ease']; pieces = borrow('build-world-gowns.py', "if __name__ == '__main__'")['pieces']
COATS = {'captain', 'buccaneer', 'merchant', 'gentleman', 'governor', 'soldier'}
COAT, SHIRT = ((0, .085), (.3, .079), (.6, .073), (1, .067), (1.3, .064)), ((0, .080), (.3, .073), (.6, .068), (1, .063), (1.3, .060))  # half the width of the sleeve, by place: 0 shoulder, 1 elbow, 2 wrist
BINS = np.linspace(0, 2, 21)


def sleeves(name, g):
    skin = g.j['skins'][0]; names = [g.j['nodes'][i]['name'] for i in skin['joints']]; bind = g.get(skin['inverseBindMatrices']); place = lambda n: np.linalg.inv(bind[names.index(n)].reshape(4, 4))[3, :3]
    rough = g.image(g.j['materials'][0]['pbrMetallicRoughness']['metallicRoughnessTexture'])[..., 0]; took = []; scale = {}
    for mesh in sorted(g.j['meshes'], key=lambda m: not m['name'].startswith('lod0')):
        if mesh.get('extras', {}).get('sleeves'): return None
        a = mesh['primitives'][0]['attributes']; P = g.get(a['POSITION']).astype(float).copy(); U = g.get(a['TEXCOORD_0']).astype(float) % 1; J = g.get(a['JOINTS_0']).astype(int); W = g.get(a['WEIGHTS_0']).astype(float); W /= W.sum(1, keepdims=True); old = P.copy()
        kind = rough[(U[:, 1] * rough.shape[0]).astype(int) % rough.shape[0], (U[:, 0] * rough.shape[1]).astype(int) % rough.shape[1]]; cloth = kind < .16
        # Points that share a place lie on two sides of a seam in the atlas: whatever one does the other must, or the seam gapes.
        spot = np.unique(np.round(P, 5), axis=0, return_inverse=True)[1].ravel(); T = g.get(mesh['primitives'][0]['indices']).ravel().astype(int).reshape(-1, 3); c = U[T].mean(1)
        stuff = rough[(c[:, 1] * rough.shape[0]).astype(int) % rough.shape[0], (c[:, 0] * rough.shape[1]).astype(int) % rough.shape[1]] < .16; most = np.zeros((spot.max() + 1, 2)); np.add.at(most, (spot[T].ravel(), np.repeat(stuff.astype(int), 3)), 1); cloth = (most[:, 1] >= most[:, 0])[spot]
        for s in 'lr':
            A, E, H = (place(f'{n}_{s}') for n in ('upperarm', 'lowerarm', 'hand')); size = min(1, np.linalg.norm(E - A) / .25); near = []
            for p0, p1 in ((A, E), (E, H)): d = p1 - p0; t = np.clip((P - p0) @ d / (d @ d), 0, 1); q = p0 + t[:, None] * d; near.append((t, q, np.linalg.norm(P - q, axis=1)))
            low = near[1][2] < near[0][2]; at = np.where(low, 1 + near[1][0], near[0][0]); axis = np.where(low[:, None], near[1][1], near[0][1]); r = np.linalg.norm(P - axis, axis=1)
            arm = sum((W * (J == names.index(f'{n}_{s}'))).sum(1) for n in ('upperarm', 'lowerarm')); on = arm > .6; b = np.digitize(at, BINS) - 1
            if s not in scale: # one measure for all the bodies of a person, or the far one would not match the near
                want = np.interp((BINS[:-1] + .05), *zip(*(COAT if name in COATS else SHIRT))) * size; k = np.ones(20); floor = np.zeros(20)
                for i in range(14):
                    c, f = on & cloth & (b == i), on & (kind > .9) & (b == i)
                    if f.any(): floor[i] = r[f].max() + .012
                    if c.sum() > 8: k[i] = min(1, want[i] / np.percentile(r[c], 60))
                k[14:] = 1; floor = np.maximum.reduce([floor, np.append(floor[1:], 0), np.append(0, floor[:-1])]); k = np.convolve(np.pad(k, 2, mode='edge'), [.1, .22, .36, .22, .1], 'valid'); scale[s] = k, floor
            k, floor = scale[s]; mid = BINS[:-1] + .05; f = np.interp(at, mid, k); w = ease((at - .08) / .35) * ease((arm - .5) / .4) * cloth; top = np.zeros(spot.max() + 1); np.maximum.at(top, spot, w); w = top[spot]
            new = np.maximum(r * f, np.minimum(r, np.interp(at, mid, floor))); P += (P - axis) * ((new / np.maximum(r, 1e-6) - 1) * w)[:, None]
        # The roll on a cap is one colour throughout: every point of it looks up the same spot.
        part = pieces(g.get(a['POSITION']), g.get(mesh['primitives'][0]['indices']).ravel().astype(int)); top = P[:, 1].max(); rolls = 0
        for i in np.unique(part[(P[:, 1] > top - .16) & cloth]):
            q = np.flatnonzero(part == i)
            if len(q) < 200 or np.ptp(U[q], axis=0).max() > .004 or np.ptp(P[q, 0]) < .12 or np.ptp(P[q, 2]) < .12: continue
            c = P[q][:, [0, 2]].mean(0); v = P[q][:, [0, 2]] - c; rr = np.linalg.norm(v, axis=1); turn = np.arctan2(v[:, 1], v[:, 0]); b = ((turn + np.pi) / (2 * np.pi) * 48).astype(int) % 48; inner = np.array([rr[b == n].min() if (b == n).any() else np.nan for n in range(48)])
            if np.isnan(inner).any(): continue
            inner = (np.roll(inner, 1) + inner * 2 + np.roll(inner, -1)) / 4; r0 = np.interp(turn, (np.arange(-1, 49) + .5) / 48 * 2 * np.pi - np.pi, np.concatenate([inner[-1:], inner, inner[:1]]))
            crease = 1.14 + .09 * np.sin(turn * 7 + 1.3 * np.sin(turn * 3)) + .05 * np.sin(turn * 17 + 2); new = r0 + np.maximum(rr - r0, 0) * crease; P[q[:, None], [0, 2]] = c + v * (new / rr)[:, None]; rolls += 1
        g.put(a['POSITION'], P); mesh['extras'] = {**mesh.get('extras', {}), 'sleeves': 1}; took.append((int((np.linalg.norm(P - old, axis=1) > 1e-4).sum()), rolls))
    return took, round(float(scale['l'][0].min()), 2)


if __name__ == '__main__':
    root = Path(sys.argv[1])
    for name in sys.argv[2:] or sorted(f.stem for f in root.glob('*.glb')):
        g = Glb(root / f'{name}.glb')
        if not any(m['name'].startswith('lod0') for m in g.j['meshes']): continue
        done = sleeves(name, g)
        if done: g.save(root / f'{name}.glb')
        print(name, done, flush=True)
