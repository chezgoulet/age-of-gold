# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Rounds the cast's faces.

  uv run --script tools/build-world-skin.py public/assets/world/people [name ...]

Runs after build-world-hair.py and build-world-gowns.py. A face came out of the tailor with
triangles up to an inch across, and light broke along their edges. Here every long edge of
facial skin is halved, twice, each new point standing on the curve its neighbours' normals
describe, and the normals are worked out afresh. New points take the mean of their
neighbours' weights, expressions and family shapes, and are added at the end, so nothing
that counts vertices is disturbed. Whoever is done is marked (extras.rounded: points before).
"""
import gzip, importlib.util, io, json, sys
from pathlib import Path
import numpy as np
from PIL import Image

spec = importlib.util.spec_from_file_location('gowns', Path(__file__).with_name('build-world-gowns.py')); gowns = importlib.util.module_from_spec(spec); spec.loader.exec_module(gowns)
LONG = 0.0075  # metres; shorter edges are fine enough
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def kinds(g, prim, uv):
    """What the paint says each triangle is: 1 is skin (red of the roughness map)."""
    t = g.j['textures'][g.j['materials'][prim['material']]['pbrMetallicRoughness']['metallicRoughnessTexture']['index']]; s = t.get('source', t.get('extensions', {}).get('EXT_texture_webp', {}).get('source'))
    im = np.asarray(Image.open(io.BytesIO(g.views[g.j['images'][s]['bufferView']])).convert('RGB')) / 255; h, w = im.shape[:2]
    return im[np.clip((uv[:, 1] * h).astype(int), 0, h - 1), np.clip((uv[:, 0] * w).astype(int), 0, w - 1), 0]


def halve(d, sh, kn, tri, face):
    """Split the long edges of the face's triangles once. Neighbours that share an edge split with it, so no crack opens."""
    P, N = d['POSITION'], d['NORMAL']; made = {}; ends = []; n = len(P)
    # An edge is known by where it is, so both sides of a seam in the paint agree.
    def mid(a, b):
        k = (a, b) if a < b else (b, a)
        if k not in made: made[k] = n + len(ends); ends.append(k)
        return made[k]
    long = lambda a, b: np.linalg.norm(P[a] - P[b]) > LONG
    spot = {}; at = [spot.setdefault(tuple(np.round(p, 5)), len(spot)) for p in P]
    cut = set()
    for t in tri[face]:
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            if long(a, b): cut.add(frozenset((at[a], at[b])))
    out, flag = [], []
    for t, f in zip(tri, face):
        t = [int(x) for x in t]; c = [frozenset((at[t[i]], at[t[(i + 1) % 3]])) in cut for i in range(3)]; k = sum(c)
        if not k: out.append(t); flag.append(f); continue
        while (k == 1 and not c[0]) or (k == 2 and c[2]): t = t[1:] + t[:1]; c = c[1:] + c[:1]
        a, b, e = t; m = [mid(t[i], t[(i + 1) % 3]) if c[i] else None for i in range(3)]
        if k == 1: new = [[a, m[0], e], [m[0], b, e]]
        elif k == 2: new = [[m[0], b, m[1]], [a, m[0], m[1]], [a, m[1], e]]
        else: new = [[a, m[0], m[2]], [m[0], b, m[1]], [m[2], m[1], e], [m[0], m[1], m[2]]]
        out += new; flag += [f] * len(new)
    if not ends: return d, sh, kn, tri, face
    i, j = np.array(ends).T; pm = (P[i] + P[j]) / 2; drop = lambda k: ((pm - P[k]) * N[k]).sum(1, keepdims=True) * N[k]
    crease = np.clip(((N[i] * N[j]).sum(1, keepdims=True) - 0.3) / 0.4, 0, 1); bulge = -(drop(i) + drop(j)) / 4 * crease
    size = np.linalg.norm(P[i] - P[j], axis=1, keepdims=True); bulge *= np.minimum(1, 0.12 * size / np.maximum(np.linalg.norm(bulge, axis=1, keepdims=True), 1e-9))
    same = np.unique(np.round(pm, 5), axis=0, return_inverse=True)[1].ravel(); bulge = (np.stack([np.bincount(same, bulge[:, k]) for k in range(3)], 1) / np.bincount(same)[:, None])[same]  # closed lips curve as one
    new = {'POSITION': pm + bulge, 'NORMAL': unit(N[i] + N[j]), 'TEXCOORD_0': (d['TEXCOORD_0'][i] + d['TEXCOORD_0'][j]) / 2}
    top = 1 if d['WEIGHTS_0'].dtype.kind == 'f' else np.iinfo(d['WEIGHTS_0'].dtype).max; bones = int(d['JOINTS_0'].max()) + 1; W = np.zeros((len(i), bones)); row = np.arange(len(i))[:, None]
    for k in (i, j): np.add.at(W, (row, d['JOINTS_0'][k].astype(int)), d['WEIGHTS_0'][k] / top / 2)
    J = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, J, 1); w /= w.sum(1, keepdims=True); new['JOINTS_0'] = np.where(w > 0, J, 0); new['WEIGHTS_0'] = w if top == 1 else np.round(w * top)
    d = {k: np.concatenate([v, new[k].astype(v.dtype)]) for k, v in d.items()}
    mean = lambda a: np.round((a[:, i].astype(float) + a[:, j]) / 2).astype('i1'); s, q = mean(sh), mean(kn); s[1:, :, 3] = 0; q[:, :, 3] = np.where(kn[:, i, 3] == kn[:, j, 3], kn[:, i, 3], 0)
    return d, np.concatenate([sh, s], 1), np.concatenate([kn, q], 1), np.array(out), np.array(flag)


def shade(d, sh, tri, face):
    """Fresh normals for skin wholly inside the face, eased once over its neighbours. Lips that part are not the same point."""
    P = d['POSITION']; f = tri[face]; key = np.concatenate([np.round(P, 5), sh[0, :, :3]], 1); spot = np.unique(key, axis=0, return_inverse=True)[1].ravel(); n = spot.max() + 1
    e = lambda a, b: unit(P[f[:, b]] - P[f[:, a]]); flat = unit(np.cross(P[f[:, 1]] - P[f[:, 0]], P[f[:, 2]] - P[f[:, 0]])); flat *= np.sign((flat * d['NORMAL'][f].sum(1)).sum(1, keepdims=True)); new = np.zeros((n, 3))
    for a, b, c in ((0, 1, 2), (1, 2, 0), (2, 0, 1)): np.add.at(new, spot[f[:, a]], flat * np.arccos(np.clip((e(a, b) * e(a, c)).sum(1, keepdims=True), -1, 1)))
    new = unit(new); near = new * 2
    for a, b in ((0, 1), (1, 2), (2, 0)): np.add.at(near, spot[f[:, a]], new[spot[f[:, b]]] * .5); np.add.at(near, spot[f[:, b]], new[spot[f[:, a]]] * .5)
    new = unit(near); mine = np.zeros(n, bool); mine[spot[f]] = True; mine[spot[tri[~face]]] = False
    q = mine[spot]; N = d['NORMAL'].copy(); N[q] = unit(new[spot[q]] * .75 + N[q] * .25); d['NORMAL'] = N.astype('f4')


def main():
    out = Path(sys.argv[1]); only = set(sys.argv[2:]); faces = json.loads((out / 'faces.json').read_text()); shapes = np.frombuffer((out / 'faces.bin').read_bytes(), 'i1'); kin = np.frombuffer(gzip.decompress((out / 'kin.bin').read_bytes()), 'i1')
    A, B, oa, ob = [], [], 0, 0
    for name, fc in faces['people'].items():
        g = gowns.Glb(out / f'{name}.glb'); mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0')); pr = mesh['primitives'][0]; at = pr['attributes']; n = fc['count']
        sh = shapes[fc['offset']:fc['offset'] + n * 16].reshape(4, n, 4); kn = kin[fc['kin']:fc['kin'] + n * 24].reshape(6, n, 4); far = kin[fc['kin'] + n * 24:fc['kin'] + n * 24 + fc['far'] * 4]
        if (not only or name in only) and 'rounded' not in mesh.get('extras', {}):
            d = {k: g.get(i) for k, i in at.items()}; tri = g.get(pr['indices']).reshape(-1, 3).astype(int); P = d['POSITION']; was = len(tri); eye = fc['eyes']
            ball = (np.abs(sh[1:, :, 3].astype(int)).sum(0) > 0) & (np.arange(n) < fc['bare'])
            face = (kinds(g, pr, d['TEXCOORD_0'][tri].mean(1)) > .95) & (P[tri][..., 1].min(1) > eye[1] - .125) & (P[tri][..., 2].min(1) > eye[2] - .10) & (tri.min(1) < fc['bare']) & ~ball[tri].any(1)
            for _ in range(2): d, sh, kn, tri, face = halve(d, sh, kn, tri, face)
            shade(d, sh, tri, face); assert len(d['POSITION']) < 65536
            for k, i in at.items(): g.put(i, d[k])
            a = g.j['accessors'][at['POSITION']]; a['min'], a['max'] = d['POSITION'].min(0).tolist(), d['POSITION'].max(0).tolist()
            g.put(pr['indices'], tri.reshape(-1, 1)); mesh['extras'] = {**mesh.get('extras', {}), 'rounded': n}; g.save(out / f'{name}.glb'); print(name, n, '->', len(d['POSITION']), 'points', was, '->', len(tri), 'triangles', flush=True)
        fc.update(offset=oa, count=sh.shape[1], kin=ob); A.append(sh.tobytes()); B.append(kn.tobytes() + far.tobytes()); oa += len(A[-1]); ob += len(B[-1])
    (out / 'faces.bin').write_bytes(b''.join(A)); (out / 'kin.bin').write_bytes(gzip.compress(b''.join(B), 9, mtime=0)); (out / 'faces.json').write_text(json.dumps(faces, indent=1))


if __name__ == '__main__': main()
