#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Says how thick the stubble grows round each beard and moustache, so that the shader can draw it hair by hair.

  uv run --script tools/build-world-beards.py public/assets/world/people [name ...]

Runs after build-world-folds.py. Stubble is a second skin whose outline is cut in the atlas, a millimetre or more to the texel. The
blue of the roughness map (metal, which no skin has) now holds its thickness: nothing at the cut, full a finger's breadth inside.
RIM in src/render/people.js draws from it. Marked by extras.beards; to redo, start from the commit before.
"""
import gzip, json, sys
from pathlib import Path
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.spatial import cKDTree

def borrow(name, cut):
    f = Path(__file__).with_name(name); ns = {'__name__': 'lib', '__file__': str(f)}; exec(compile(f.read_text().rsplit(cut, 1)[0], name, 'exec'), ns); return ns
L = borrow('build-world-folds.py', "if __name__ == '__main__'"); Glb, texels, ease = L['Glb'], L['texels'], L['ease']
WIDE = .013  # metres from bare cheek to full growth


def grow(g, tag):
    mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0')); ex = mesh.get('extras', {})
    if ex.get('beards'): return 'already done'
    p = mesh['primitives'][0]; a = p['attributes']; P = g.get(a['POSITION']).astype(float); U = g.get(a['TEXCOORD_0']).astype(float); T = g.get(p['indices']).ravel().astype(int).reshape(-1, 3); T = T[(tag[T] > 2).all(1)]
    if not len(T): return None
    pbr = g.j['materials'][0]['pbrMetallicRoughness']; mr, im = g.image(pbr['metallicRoughnessTexture']), g.image(pbr['baseColorTexture']); H, W = mr.shape[:2]; done = []
    own, b = texels(U, T, H, W); y, x = np.nonzero(own >= 0); pos = np.einsum('ij,ijk->ik', b[y, x], P[T[own[y, x]]]); kind = tag[T[own[y, x], 0]]
    skin = mr[y, x, 0] > .8; worn = im[y * im.shape[0] // H, x * im.shape[1] // W, 3] >= .97; mr[y[skin], x[skin], 2] = 0
    for t in (3, 4):
        here = skin & (kind == t); on, off = here & worn, here & ~worn
        if on.sum() < 20 or off.sum() < 5: continue
        q = pos[on]; d = cKDTree(pos[off]).query(q)[0]; wide = WIDE if t == 3 else WIDE * .45; hair = pos[~skin & (kind == t)]; near = cKDTree(hair).query(q)[0] if len(hair) else np.full(len(q), 1.)
        mr[y[on], x[on], 2] = np.maximum(.06 + .94 * ease(d / wide), 1 - ease((near - .001) / .008)); done.append((t, int(on.sum()), round(float(mr[y[on], x[on], 2].mean()), 2)))
    fill = np.zeros((H, W), bool); fill[y[skin], x[skin]] = True; gap, (gy, gx) = distance_transform_edt(~fill, return_indices=True); rim = (gap > 0) & (gap < 4) & (mr[..., 0] > .8); mr[rim, 2] = mr[gy[rim], gx[rim], 2]
    g.paint(pbr['metallicRoughnessTexture'], mr); mesh['extras'] = {**ex, 'beards': 1}; return done


if __name__ == '__main__':
    root = Path(sys.argv[1]); faces = json.loads((root / 'faces.json').read_text())['people']; kin = np.frombuffer(gzip.decompress((root / 'kin.bin').read_bytes()), 'i1')
    for name in sys.argv[2:] or sorted(faces):
        fc = faces[name]; n = fc['count']; tag = kin[fc['kin']:fc['kin'] + n * 24].reshape(6, n, 4)[0, :, 3]; g = Glb(root / f'{name}.glb'); done = grow(g, tag)
        if isinstance(done, list): g.save(root / f'{name}.glb')
        print(name, sorted(set(tag.tolist())), done, flush=True)
