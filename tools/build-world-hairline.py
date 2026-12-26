#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Lets a hairline thin into the brow instead of stopping where the hair's own sheet stops, and dyes beards to go with the head above.

  uv run --script tools/build-world-hairline.py public/assets/world/people [name ...]

Runs after build-world-beards.py. Skin within a finger's breadth of the hair gets a thickness in the blue of the roughness map, and
faces.json gets the colour of the hair (`hair`, linear): RIM in src/render/people.js draws the short growth from the two. Beards and
moustaches were painted apart from the hair and could be grey under a fair head. Marked by extras.hairline; to redo, start from the
commit before.
"""
import gzip, json, sys
from pathlib import Path
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

def borrow(name, cut):
    f = Path(__file__).with_name(name); ns = {'__name__': 'lib', '__file__': str(f)}; exec(compile(f.read_text().rsplit(cut, 1)[0], name, 'exec'), ns); return ns
L = borrow('build-world-folds.py', "if __name__ == '__main__'"); Glb, texels, ease = L['Glb'], L['texels'], L['ease']
TIED = {'captain', 'sailor', 'merchant', 'gentleman', 'soldier', 'maid', 'goodwife', 'lady', 'daughter', 'governor'}  # combed back off the brow; a fringe only hangs before it
REACH = .010; linear = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def line(g, tag, fc, name):
    mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0')); ex = mesh.get('extras', {})
    if ex.get('hairline'): return 'already done'
    p = mesh['primitives'][0]; a = p['attributes']; P = g.get(a['POSITION']).astype(float); U = g.get(a['TEXCOORD_0']).astype(float); T = g.get(p['indices']).ravel().astype(int).reshape(-1, 3); t = tag[T].max(1)
    pbr = g.j['materials'][0]['pbrMetallicRoughness']; mr, im = g.image(pbr['metallicRoughnessTexture']), g.image(pbr['baseColorTexture']); H, W = mr.shape[:2]; h, w = im.shape[:2]
    c = U[T].mean(1) % 1; kind = mr[(c[:, 1] * H).astype(int) % H, (c[:, 0] * W).astype(int) % W, 0]; col = im[(c[:, 1] * h).astype(int) % h, (c[:, 0] * w).astype(int) % w]; hairy = np.abs(kind - .5) < .06
    # The hair proper is one great sheet; brows, lashes and loose locks are scraps.
    weld = np.unique(np.round(P, 5), axis=0, return_inverse=True)[1].ravel(); n = weld.max() + 1; part = connected_components(coo_matrix((np.ones(len(T) * 2), (weld[T[:, :2].ravel()], weld[T[:, 1:].ravel()])), (n, n)), directed=False)[1][weld[T[:, 0]]]
    size = np.bincount(part[hairy], minlength=part.max() + 1); sheet = hairy & (t < 3) & (size[part] > 100) & (P[T, 1].mean(1) > P[:, 1].max() - .32)
    if sheet.sum() < 100: return None
    tone = np.median(col[hairy & (t < 3) & (col[:, 3] > .5) & (P[T, 1].mean(1) > P[:, 1].max() - .32), :3], 0)  # the locks that show, not only the sheet beneath
    # Beards first: the same colour as the head, a shade deeper.
    for k in (3, 4):
        q = hairy & (t == k) & (col[:, 3] > .5)
        if q.sum() < 6: continue
        own, _ = texels(U, T[q], h, w); on = own >= 0
        flat = (t == k) & (U[T].std(1).max(1) < 1e-4)  # loose hairs take their colour from one place
        for i, j in np.unique(np.floor(U[T[flat]].reshape(-1, 2) % 1 * [w, h]).astype(int), axis=0):
            on[max(j - 2, 0):j + 3, max(i - 2, 0):i + 3] = True
        if on.sum() < 9: continue
        goal = tone * .84; im[on, :3] = (goal * (im[on, :3].mean(1, keepdims=True) / max(float(np.median(im[on, :3].mean(1))), .01)).clip(.5, 1.6)).clip(0, 1)
    # Then the skin beside the sheet, as far as REACH.
    own, b = texels(U, T, H, W); y, x = np.nonzero(own >= 0); f = own[y, x]; ok = (mr[y, x, 0] > .56) & (t[f] < 3) & (P[T[f, 0], 1] > P[T[sheet], 1].min() - .01); y, x, f = y[ok], x[ok], f[ok]
    q = np.einsum('ij,ijk->ik', b[y, x], P[T[f]]); e = P[T[sheet]]; r = np.random.default_rng(4).dirichlet((1, 1, 1), 24); pts = np.concatenate([np.einsum('j,ijk->ik', v, e) for v in r] + [e.reshape(-1, 3)])
    d = cKDTree(pts).query(q)[0]
    # Texels caught between hair and skin when the atlas was baked are neither, and showed as pale notches: beside the sheet they are hair.
    lost = (mr[y, x, 0] < .93) & (d < .012); mr[y[lost], x[lost], 0] = .5; iy, ix = y[lost] * h // H, x[lost] * w // W; im[iy, ix, :3] = tone; lost_n = int(lost.sum()); on = mr[y, x, 0] > .8; y, x, d = y[on], x[on], d[on]
    thick = 1 - ease((d - .0015) / REACH); thick *= name in TIED; mr[y, x, 2] = np.where(thick > .02, np.maximum(thick, .04), 0)
    fc['hair'] = [round(float(v), 4) for v in linear(tone)]; g.paint(pbr['metallicRoughnessTexture'], mr); g.paint(pbr['baseColorTexture'], im); mesh['extras'] = {**ex, 'hairline': 1}; return int((thick > .02).sum()), lost_n, fc['hair']


if __name__ == '__main__':
    root = Path(sys.argv[1]); book = json.loads((root / 'faces.json').read_text()); faces = book['people']; kin = np.frombuffer(gzip.decompress((root / 'kin.bin').read_bytes()), 'i1')
    for name in sys.argv[2:] or sorted(faces):
        fc = faces[name]; n = fc['count']; tag = kin[fc['kin']:fc['kin'] + n * 24].reshape(6, n, 4)[0, :, 3]; g = Glb(root / f'{name}.glb'); done = line(g, tag, fc, name)
        if isinstance(done, tuple): g.save(root / f'{name}.glb')
        print(name, done, flush=True)
    (root / 'faces.json').write_text(json.dumps(book, indent=1))
