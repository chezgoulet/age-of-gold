#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Stops what is worn beneath from coming through what is worn on top when an arm moves.

  uv run --script tools/build-world-layers.py public/assets/world/people [name ...]

Runs after build-world-collars.py. Scraps of shirt wholly covered by a coat are taken out of the close-up body, and
what runs close beneath the outer cloth is tucked in deeper. A shawl, kerchief or
strap that lies on other clothes takes its bones from the cloth right under it, and is lifted a few millimetres clear, so the two move
as one. No point is added or taken away, so faces.bin and kin.bin stay as they are. Marked by extras.layers; to redo, start from the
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
L = borrow('build-world-hats.py', "if __name__ == '__main__'"); Glb, unit, weld = L['Glb'], L['unit'], L['weld']
SCRAP, CLEAR = 260, .008  # triangles; metres


def layers(P, T, tag, kind, eye):
    """For each separate piece of clothing below the chin: its triangles, its points, and how each point lies to the other pieces."""
    w = weld(P); n = w.max() + 1; cloth = (kind < .3) & (tag[T] == 0).all(1) & (P[T, 1].mean(1) < eye - .07); f = T[cloth]; t = w[f]
    part = connected_components(coo_matrix((np.ones(len(t) * 2), (t[:, :2].ravel(), t[:, 1:].ravel())), (n, n)), directed=False)[1]; own = part[t[:, 0]]; area = np.cross(P[f[:, 1]] - P[f[:, 0]], P[f[:, 2]] - P[f[:, 0]]); face = np.zeros((n, 3))
    for k in range(3): np.add.at(face, t[:, k], area)
    face = unit(face); b = np.random.default_rng(7).dirichlet((1, 1, 1), 12); pts = np.einsum('kj,ijl->kil', b, P[f]).reshape(-1, 3); up, who, tri = np.tile(unit(area), (12, 1)), np.tile(own, 12), np.tile(np.nonzero(cloth)[0], 12)
    for q in np.unique(own):
        mine = np.nonzero(cloth)[0][own == q]; v = np.unique(T[mine]); o = np.nonzero(who != q)[0]; d, i = cKDTree(pts[o]).query(P[v], 6); i = o[i]; near = (d < .035) & ((up[i] * face[w[v]][:, None]).sum(-1) > .3); s = ((P[v][:, None] - pts[i]) * up[i]).sum(-1)
        yield mine, v, (near & (s > 0)), (near & (s < 0)).any(1), s, tri[i], pts[i], up[i], face[w[v]], w


if __name__ == '__main__':
    root = Path(sys.argv[1]); faces = json.loads((root / 'faces.json').read_text())['people']; kin = np.frombuffer(gzip.decompress((root / 'kin.bin').read_bytes()), 'i1'); dry = '--dry' in sys.argv
    for name in [a for a in sys.argv[2:] if a[0] != '-'] or sorted(faces):
        fc = faces[name]; n = fc['count']; tag = kin[fc['kin']:fc['kin'] + n * 24].reshape(6, n, 4)[0, :, 3]; g = Glb(root / f'{name}.glb'); mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0')); pr = mesh['primitives'][0]; at = pr['attributes']
        if mesh.get('extras', {}).get('layers'): continue
        P = g.get(at['POSITION']).astype(float); T = g.get(pr['indices']).reshape(-1, 3).astype(int); U = g.get(at['TEXCOORD_0']); J, W = g.get(at['JOINTS_0']).copy(), g.get(at['WEIGHTS_0']).copy(); mr = g.image(g.j['materials'][pr['material']]['pbrMetallicRoughness']['metallicRoughnessTexture']); h, wd = mr.shape[:2]
        c = U[T].mean(1) % 1; kind = mr[(c[:, 1] * h).astype(int) % h, (c[:, 0] * wd).astype(int) % wd, 0]; keep = np.ones(len(T), bool); out = P.copy(); J0, W0 = J.copy(), W.copy(); said = []; b = np.random.default_rng(8).dirichlet((1, 1, 1), 12); skin = cKDTree(np.einsum('kj,ijl->kil', b, P[T[(kind > .8) & (P[T, 1].mean(1) < fc['eyes'][1] - .05)]]).reshape(-1, 3))
        for mine, v, over, below, s, tri, pts, up, face, w in layers(P, T, tag, kind, fc['eyes'][1]):
            on = over.any(1); box = P[v].max(0) - P[v].min(0); mid = P[v].mean(0)
            if len(mine) < SCRAP and below.mean() > (.85 if len(mine) < 160 else .93) and mid[1] < fc['eyes'][1] - .15:  # above that are the teeth
                keep[mine] = False; said.append(('out', len(mine), mid.round(2).tolist())); continue
            if len(mine) > 40 and on.mean() > .6 and below.mean() < .25 and mid[1] > fc['eyes'][1] - .38 and .2 < box[1] < .52 and .28 < box[0] < .7 and box[2] > .2:
                # The bones of the eight nearest points underneath, then evened out over the piece so that nothing jumps.
                first = np.argmax(over, 1); r = np.arange(len(v)); q = v[on]; under = np.unique(T[tri[r, first][on]]); d, i = cKDTree(P[under]).query(P[v], 8); k = 1 / (d + .004) ** 2; k /= k.sum(1, keepdims=True); full = np.zeros((n, J0.max() + 1)); np.add.at(full, (np.arange(n)[:, None], J0), W0.astype(float)); full /= full.sum(1, keepdims=True)
                m = w.max() + 1; Q = np.zeros((m, full.shape[1])); Q[w[v]] = (full[under[i]] * k[..., None]).sum(1); t = w[T[mine]]; e = np.concatenate([t[:, :2], t[:, 1:], t[:, ::2]]); net = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (m, m)).tocsr(); deg = np.maximum(np.asarray(net.sum(1)), 1)
                for _ in range(40): Q = .5 * Q + .5 * (net @ Q) / deg
                Z = Q[w[v]]; top = np.argsort(-Z, 1)[:, :4]; Z = np.take_along_axis(Z, top, 1); Z /= Z.sum(1, keepdims=True); J[v] = np.where(Z > 0, top, 0)
                if W.dtype.kind == 'u': one = np.iinfo(W.dtype).max; Z = np.rint(Z * one).astype(int); Z[:, 0] += one - Z.sum(1)
                W[v] = Z
                gap = np.where(on, np.clip(CLEAR - s[r, first], 0, CLEAR), 0); out[v] += face * gap[:, None]; said.append(('follows', len(mine), mid.round(2).tolist(), box.round(2).tolist()))
            elif 20 < len(mine) < 1000 and fc['eyes'][1] - .45 < mid[1] < fc['eyes'][1] - .15 and below.any():  # tucked in deeper where it runs close beneath the outer cloth
                deep = np.where(s < 0, -s, 9.).min(1); out[v] -= face * np.where(below & ~on, np.minimum(np.clip(.012 - deep, 0, .010), np.maximum(skin.query(P[v])[0] - .012, 0)), 0)[:, None]; said.append(('tucked', len(mine), int((below & ~on).sum())))
        print(name, said, flush=True)
        if dry: continue
        g.put(at['POSITION'], out.astype('f4')); g.put(at['JOINTS_0'], J); g.put(at['WEIGHTS_0'], W); g.put(pr['indices'], T[keep].reshape(-1, 1)); mesh['extras'] = {**mesh.get('extras', {}), 'layers': 1}; g.save(root / f'{name}.glb')
