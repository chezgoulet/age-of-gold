#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Softens collars, neckcloths and lapels, whose folds were a few flat facets and looked like creased paper beside a face.

  uv run --script tools/build-world-collars.py public/assets/world/people [name ...]

Runs after build-world-hats.py and works as it does, on the cloth from the chin to the breastbone. This cloth bends with the neck, so
each new point shares the bones of the two it lies between. Marked by extras.collars; to redo, start from the commit before.
"""
import gzip, json, sys
from pathlib import Path
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

def borrow(name, cut):
    f = Path(__file__).with_name(name); ns = {'__name__': 'lib', '__file__': str(f)}; exec(compile(f.read_text().rsplit(cut, 1)[0], name, 'exec'), ns); return ns
L = borrow('build-world-hats.py', "if __name__ == '__main__'"); Glb, halve, iron, unit, weld = L['Glb'], L['halve'], L['iron'], L['unit'], L['weld']
LONG = (.016, .014); TOP, LOW, WIDE = .07, .30, .19  # metres under the eyes, and out from the neck


def share(J, W, a, b):
    """The four strongest bones of two points together, half from each."""
    top = np.iinfo(W.dtype).max if W.dtype.kind == 'u' else 1; j = np.concatenate([J[a], J[b]], 1).astype(int); v = np.concatenate([W[a], W[b]], 1).astype(float) / top / 2
    for q in range(4):
        for r in range(4, 8): same = (j[:, q] == j[:, r]); v[:, q] += v[:, r] * same; v[:, r] *= ~same
    o = np.argsort(-v, 1, kind='stable')[:, :4]; j, v = np.take_along_axis(j, o, 1), np.take_along_axis(v, o, 1); v /= v.sum(1, keepdims=True); j[v == 0] = 0
    if top == 1: return j.astype(J.dtype), v.astype(W.dtype)
    u = np.rint(v * top).astype(int); u[:, 0] += top - u.sum(1); return j.astype(J.dtype), u.astype(W.dtype)


def layered(P, flat, T, on, cloth):
    """Rounding moves each layer by itself. A point that lies over other cloth may only have moved outward, one that lies under only
    inward, so no layer comes through another."""
    w = weld(flat); n = w.max() + 1; f = T[cloth]; t = w[f]; part = connected_components(coo_matrix((np.ones(len(t) * 2), (t[:, :2].ravel(), t[:, 1:].ravel())), (n, n)), directed=False)[1]; own = part[t[:, 0]]; mine = on[cloth]; go = P - flat; count = 0
    area = np.cross(flat[f[:, 1]] - flat[f[:, 0]], flat[f[:, 2]] - flat[f[:, 0]]); face = np.zeros((n, 3))
    for k in range(3): np.add.at(face, t[:, k], area)
    face = unit(face); b = np.random.default_rng(6).dirichlet((1, 1, 1), 24); pts = np.einsum('kj,ijl->kil', b, flat[f]).reshape(-1, 3); up, who = np.tile(unit(area), (24, 1)), np.tile(own, 24)
    for q in np.unique(own[mine]):
        v = np.unique(f[mine & (own == q)]); o = np.nonzero(who != q)[0]
        if not len(o): continue
        d, i = cKDTree(pts[o]).query(flat[v], 4); i = o[i]; near = (d < .015) & ((up[i] * face[w[v]][:, None]).sum(-1) > .2); s = ((flat[v][:, None] - pts[i]) * up[i]).sum(-1)
        over, below = (near & (s > 0)).any(1), (near & (s < 0)).any(1); along = (go[v] * face[w[v]]).sum(1); keep = np.where(over & below, 0, np.where(over, np.maximum(along, 0), np.where(below, np.minimum(along, 0), along)))
        go[v] += face[w[v]] * (keep - along)[:, None]; count += int((np.abs(keep - along) > 1e-5).sum())
    return flat + go, count


if __name__ == '__main__':
    root = Path(sys.argv[1]); only = set(sys.argv[2:]); faces = json.loads((root / 'faces.json').read_text()); shapes = np.frombuffer((root / 'faces.bin').read_bytes(), 'i1'); kin = np.frombuffer(gzip.decompress((root / 'kin.bin').read_bytes()), 'i1'); A, B, oa, ob = [], [], 0, 0
    for name, fc in faces['people'].items():
        g = Glb(root / f'{name}.glb'); mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0')); pr = mesh['primitives'][0]; at = pr['attributes']; n = fc['count']
        sh = shapes[fc['offset']:fc['offset'] + n * 16].reshape(4, n, 4); kn = kin[fc['kin']:fc['kin'] + n * 24].reshape(6, n, 4); far = kin[fc['kin'] + n * 24:fc['kin'] + n * 24 + fc['far'] * 4]
        if (not only or name in only) and not mesh.get('extras', {}).get('collars'):
            data = {k: g.get(i) for k, i in at.items()}; T = g.get(pr['indices']).reshape(-1, 3).astype(int); mr = g.image(g.j['materials'][pr['material']]['pbrMetallicRoughness']['metallicRoughnessTexture']); h, w = mr.shape[:2]; P = data['POSITION'].astype(float)
            c = data['TEXCOORD_0'][T].mean(1) % 1; kind = mr[(c[:, 1] * h).astype(int) % h, (c[:, 0] * w).astype(int) % w, 0]; m = P[T].mean(1); eye = fc['eyes']
            on = (kind < .3) & (kn[0, :, 3][T] == 0).all(1) & (m[:, 1] < eye[1] - TOP) & (m[:, 1] > eye[1] - LOW) & (np.hypot(m[:, 0], m[:, 2] - eye[2] + .10) < WIDE); was = int(on.sum()); flat = P; cloth = (kind < .3) & (kn[0, :, 3][T] == 0).all(1) & (m[:, 1] < eye[1] - TOP + .03) & (m[:, 1] > eye[1] - LOW - .06); fixed = T[cloth & ~on]
            for long in LONG if was else ():
                T, on, two, V = halve(data['POSITION'].astype(float), data['NORMAL'], T, on, long)
                if not len(two): break
                a, b = two.T; flat = np.concatenate([flat, (flat[a] + flat[b]) / 2]); J, W = share(data['JOINTS_0'], data['WEIGHTS_0'], a, b)
                new = {'POSITION': V.astype('f4'), 'NORMAL': unit(data['NORMAL'][a] + data['NORMAL'][b]).astype('f4'), 'TEXCOORD_0': ((data['TEXCOORD_0'][a] + data['TEXCOORD_0'][b]) / 2).astype(data['TEXCOORD_0'].dtype), 'JOINTS_0': J, 'WEIGHTS_0': W}
                data = {k: np.concatenate([x, new[k]]) for k, x in data.items()}
                mean = lambda q: np.rint((q[:, a].astype(float) + q[:, b]) / 2).astype('i1'); s1, k1 = mean(sh), mean(kn); s1[1:, :, 3] = sh[1:, a, 3]; k1[0, :, 3] = 0; sh, kn = np.concatenate([sh, s1], 1), np.concatenate([kn, k1], 1)
            if was:
                P, sunk = layered(iron(data['POSITION'].astype(float), T, on, 3), flat, T, on, on | np.isin(T, fixed).all(1)); N = data['NORMAL'].astype(float); q = weld(data['POSITION']); f = T[on]; area = np.cross(P[f[:, 1]] - P[f[:, 0]], P[f[:, 2]] - P[f[:, 0]]); s = np.zeros((q.max() + 1, 3))
                for k in range(3): np.add.at(s, q[f[:, k]], area)
                worn = np.setdiff1d(np.unique(f), np.unique(T[~on])); fresh = unit(s)[q[worn]]; ok = (fresh * N[worn]).sum(1) > .2; N[worn[ok]] = fresh[ok]; data['POSITION'], data['NORMAL'] = P.astype('f4'), N.astype('f4')
                m = len(P); order = np.r_[:fc['bare'], n:m, fc['bare']:n]; place = np.empty(m, int); place[order] = np.arange(m); T = place[T]; sh, kn = sh[:, order], kn[:, order]
                for k, i in at.items(): g.put(i, data[k][order])
                g.put(pr['indices'], T.reshape(-1, 1)); mesh['extras'] = {**mesh.get('extras', {}), 'collars': 1}; g.save(root / f'{name}.glb'); print(name, 'collar triangles', was, '->', int(on.sum()), 'points', n, '->', m, 'held in their layer', sunk, flush=True)
        fc.update(offset=oa, count=sh.shape[1], kin=ob); A.append(sh.tobytes()); B.append(kn.tobytes() + far.tobytes()); oa += len(A[-1]); ob += len(B[-1])
    (root / 'faces.bin').write_bytes(b''.join(A)); (root / 'kin.bin').write_bytes(gzip.compress(b''.join(B), 9, mtime=0)); (root / 'faces.json').write_text(json.dumps(faces, indent=1))
