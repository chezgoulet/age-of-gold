# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0"]
# ///
"""Takes the scowl off the cast's faces at rest.

  uv run --script tools/build-world-brows.py public/assets/world/people [name ...]

Runs last, after build-world-gowns.py. The models' brows run down to the nose and their mouths down
at the corners, which reads as anger from across a square. Here the inner brow and the
corners of the mouth go up a few millimetres, skin and hair together, in both levels of
detail. Whoever is done is marked (extras.eased) and left alone.
"""
import importlib.util, json, sys
from pathlib import Path
import numpy as np

spec = importlib.util.spec_from_file_location('gowns', Path(__file__).with_name('build-world-gowns.py')); gowns = importlib.util.module_from_spec(spec); spec.loader.exec_module(gowns)
HARD = {'pirate', 'buccaneer', 'smith', 'soldier', 'captain'}
SOFT = {'maid', 'market', 'goodwife', 'lady', 'daughter', 'islander', 'girl', 'boy'}
bell = lambda v, at, low, high=None: np.exp(-((v - at) / np.where(v < at, low, high or low)) ** 2)


def lift(P, eye, mouth, k):
    """How far up each point goes, metres. eye: between the eyes; mouth: its left corner."""
    x = np.abs(P[:, 0]); front = np.clip((P[:, 2] - eye[2] + 0.045) / 0.025, 0, 1)
    brow = 0.0062 * bell(x, 0.013, 0.02, 0.013) - 0.0022 * bell(x, 0.046, 0.014)
    return k * front * (brow * bell(P[:, 1], eye[1] + 0.022, 0.009, 0.016) + 0.0034 * bell(x, mouth[0] + 0.002, 0.009) * bell(P[:, 1], mouth[1], 0.008))


if __name__ == '__main__':
    root = Path(sys.argv[1]); only = set(sys.argv[2:]); faces = json.loads((root / 'faces.json').read_text()); shapes = np.frombuffer((root / 'faces.bin').read_bytes(), 'i1')
    for name, f in faces['people'].items():
        if only and name not in only: continue
        g = gowns.Glb(root / f'{name}.glb'); first = next(m for m in g.j['meshes'] if m['name'].startswith('lod0'))
        if first.get('extras', {}).get('eased'): print(name, 'already eased'); continue
        P = g.get(first['primitives'][0]['attributes']['POSITION']); smile = np.linalg.norm(shapes[f['offset']:f['offset'] + f['count'] * 16].reshape(4, -1, 4)[2, :, :3].astype(float), axis=1)
        left = np.flatnonzero(P[:, 0] > 0.01); mouth = P[left[np.argsort(-smile[left])[:40]]].mean(0); k = 0.4 if name in HARD else 1.0 if name in SOFT else 0.65
        for m in g.j['meshes']:
            i = m['primitives'][0]['attributes']['POSITION']; p = g.get(i).copy(); up = lift(p, f['eyes'], mouth, k); p[:, 1] += up; g.put(i, p); a = g.j['accessors'][i]; a['min'], a['max'] = p.min(0).tolist(), p.max(0).tolist()
        first['extras'] = {**first.get('extras', {}), 'eased': 1}; g.save(root / f'{name}.glb'); print(name, 'mm %.1f' % (up.max() * 1000))
