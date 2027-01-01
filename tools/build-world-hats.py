#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Rounds hats and caps, whose brims were cut from a few straight pieces and showed their corners beside a face.

  uv run --script tools/build-world-hats.py public/assets/world/people [name ...]

Runs after build-world-hairline.py. Long edges are halved, twice over, and each new point is lifted on to the curve its neighbours'
normals describe (point-normal triangles); a few passes of smoothing that keeps the size then take out the ripple. An edge is halved for both its sides or not at all,
which leaves no cracks. Lace is a strip of its own and goes where the felt beneath it goes. The new points are slipped in before the
added ones (hair, lashes, lips), which others look for at the end. Close-up body only; faces.bin and kin.bin gain the matching rows. Marked by extras.hats; to redo, start from
the commit before.
"""
import gzip, json, sys
from pathlib import Path
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

def borrow(name, cut):
    f = Path(__file__).with_name(name); ns = {'__name__': 'lib', '__file__': str(f)}; exec(compile(f.read_text().rsplit(cut, 1)[0], name, 'exec'), ns); return ns
L = borrow('build-world-folds.py', "if __name__ == '__main__'"); Glb = L['Glb']
CLEAR = .0008  # metres between lace and felt
LONG = (.014, .013)  # metres: an edge longer than this is halved, first round and second
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
weld = lambda P: np.unique(np.round(P, 5), axis=0, return_inverse=True)[1].ravel()


def hats(P, T, tag, kind, eye):
    """Which triangles are headgear: tagged so, or a cloth piece that lies wholly about the head."""
    w = weld(P); n = w.max() + 1; part = connected_components(coo_matrix((np.ones(len(T) * 2), (w[T[:, :2].ravel()], w[T[:, 1:].ravel()])), (n, n)), directed=False)[1][w]
    low = np.full(part.max() + 1, 9.); np.minimum.at(low, part, P[:, 1]); high = np.full(part.max() + 1, -9.); np.maximum.at(high, part, P[:, 1])
    return (tag[T] == 1).all(1) | ((tag[T] == 0).all(1) & (kind < .3) & (low[part[T[:, 0]]] > eye - .05) & (high[part[T[:, 0]]] > eye + .06))


def halve(P, N, T, on, long):
    """One round. Returns the new triangles, which are headgear, and the pair of old points behind each new one."""
    w = weld(P); n = w.max() + 1; whole = np.zeros((n, 3)); area = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    for k in range(3): np.add.at(whole, w[T[on][:, k]], area[on])
    whole = unit(whole); ends = np.stack([T, np.roll(T, -1, 1)], -1); key = np.sort(w[ends], -1); key = key[..., 0] * n + key[..., 1]
    size = np.linalg.norm(P[ends[..., 0]] - P[ends[..., 1]], axis=-1); cut = on[:, None] & (size > long) & ~np.isin(key, key[~on]); made, pairs, out, worn = {}, [], [], []
    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in made: made[k] = len(P) + len(pairs); pairs.append(k)
        return made[k]
    for t, c, o in zip(T.tolist(), cut.tolist(), on.tolist()):
        s = sum(c)
        if not s: out.append(t); worn.append(o); continue
        m = [mid(t[i], t[(i + 1) % 3]) if c[i] else None for i in range(3)]
        if s == 3: new = [[t[0], m[0], m[2]], [m[0], t[1], m[1]], [m[2], m[1], t[2]], m]
        elif s == 1: i = c.index(True); a, b, d = t[i], t[(i + 1) % 3], t[(i + 2) % 3]; new = [[a, m[i], d], [m[i], b, d]]
        else: i = c.index(False); a, b, d = t[i], t[(i + 1) % 3], t[(i + 2) % 3]; p, q = m[(i + 1) % 3], m[(i + 2) % 3]; new = [[p, d, q], [a, b, p], [a, p, q]]
        out += new; worn += [True] * len(new)
    pairs = np.array(pairs).reshape(-1, 2); a, b = pairs.T; d = P[b] - P[a]; na, nb = whole[w[a]], whole[w[b]]; lift = ((d * nb).sum(1)[:, None] * nb - (d * na).sum(1)[:, None] * na) / 8
    far = np.linalg.norm(lift, axis=1, keepdims=True); lift *= np.minimum(1, .16 * np.linalg.norm(d, axis=1, keepdims=True) / np.maximum(far, 1e-9)); return np.array(out), np.array(worn), pairs, (P[a] + P[b]) / 2 + lift


def iron(P, T, on, rounds=6):
    """Smooths the headgear a little: in, then out again by slightly more, so that it does not shrink (Taubin)."""
    w = weld(P); n = w.max() + 1; t = w[T[on]]; e = np.unique(np.sort(np.concatenate([t[:, :2], t[:, 1:], t[:, ::2]]), 1), axis=0); e = e[e[:, 0] != e[:, 1]]; Q = np.zeros((n, 3)); Q[w] = P
    fixed = np.zeros(n, bool); fixed[w[T[~on]]] = True; m = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr(); k = np.maximum(np.asarray(m.sum(1)), 1); go = (~fixed & (np.asarray(m.sum(1)).ravel() > 0))[:, None]
    for _ in range(rounds):
        for step in (.5, -.53): Q = Q + go * step * (m @ Q / k - Q)
    worn = np.unique(T[on]); out = P.copy(); out[worn] = Q[w[worn]]; return out


def follow(P, N, flat, T, on):
    """Moves whatever is sewn to the hat (never more than a finger's breadth off it) as the felt under it moved from its flat facets,
    then lifts it clear of the felt it faces."""
    w = weld(flat); n = w.max() + 1; t = w[T[on]]; part = connected_components(coo_matrix((np.ones(len(t) * 2), (t[:, :2].ravel(), t[:, 1:].ravel())), (n, n)), directed=False)[1]
    size = np.bincount(part[t[:, 0]]); felt = np.unique(T[on][part[t[:, 0]] == size.argmax()]); tree = cKDTree(flat[felt]); out = P.copy()
    for q in np.nonzero(size)[0]:
        own = np.unique(T[on][part[t[:, 0]] == q])
        if q == size.argmax() or tree.query(flat[own])[0].max() > .02: continue
        d, i = tree.query(flat[own], 8); k = 1 / (d + .002) ** 2; out[own] = flat[own] + ((P - flat)[felt][i] * k[..., None]).sum(1) / k.sum(1)[:, None]
        f = T[on][part[t[:, 0]] == size.argmax()]; e = out[f]; b = np.random.default_rng(5).dirichlet((1, 1, 1), 40); pts = np.einsum('kj,ijl->kil', b, e).reshape(-1, 3); up = np.tile(unit(np.cross(e[:, 1] - e[:, 0], e[:, 2] - e[:, 0])), (40, 1))
        v = w[own]; face = np.zeros((n, 3)); np.add.at(face, v, N[own]); face = unit(face)[v]
        d, i = cKDTree(np.c_[pts, up * .02]).query(np.c_[out[own], face * .02]); rise = ((out[own] - pts[i]) * up[i]).sum(1)
        lift = np.zeros(n); lift[v] = np.clip(CLEAR - rise, 0, .0025); g = t[part[t[:, 0]] == q]; e = np.concatenate([g[:, :2], g[:, 1:], g[:, ::2]]); m = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr(); k = np.maximum(np.asarray(m.sum(1)).ravel(), 1)
        for _ in range(4): lift = np.maximum(lift * .9, m @ lift / k)  # evenly along the strip
        out[own] += face * lift[v][:, None]
    return out


if __name__ == '__main__':
    root = Path(sys.argv[1]); only = set(sys.argv[2:]); faces = json.loads((root / 'faces.json').read_text()); shapes = np.frombuffer((root / 'faces.bin').read_bytes(), 'i1'); kin = np.frombuffer(gzip.decompress((root / 'kin.bin').read_bytes()), 'i1'); A, B, oa, ob = [], [], 0, 0
    for name, fc in faces['people'].items():
        g = Glb(root / f'{name}.glb'); mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0')); pr = mesh['primitives'][0]; at = pr['attributes']; n = fc['count']
        sh = shapes[fc['offset']:fc['offset'] + n * 16].reshape(4, n, 4); kn = kin[fc['kin']:fc['kin'] + n * 24].reshape(6, n, 4); far = kin[fc['kin'] + n * 24:fc['kin'] + n * 24 + fc['far'] * 4]
        if (not only or name in only) and not mesh.get('extras', {}).get('hats'):
            data = {k: g.get(i) for k, i in at.items()}; T = g.get(pr['indices']).reshape(-1, 3).astype(int); mr = g.image(g.j['materials'][pr['material']]['pbrMetallicRoughness']['metallicRoughnessTexture']); h, w = mr.shape[:2]
            c = data['TEXCOORD_0'][T].mean(1) % 1; kind = mr[(c[:, 1] * h).astype(int) % h, (c[:, 0] * w).astype(int) % w, 0]; on = hats(data['POSITION'], T, kn[0, :, 3], kind, fc['eyes'][1]); was = int(on.sum()); flat = data['POSITION'].astype(float)
            for long in LONG if was else ():
                T, on, two, V = halve(data['POSITION'].astype(float), data['NORMAL'], T, on, long); a, b = two.T; flat = np.concatenate([flat, (flat[a] + flat[b]) / 2])
                for k, x in data.items(): data[k] = np.concatenate([x, V.astype('f4') if k == 'POSITION' else unit(x[a] + x[b]).astype('f4') if k == 'NORMAL' else ((x[a] + x[b]) / 2).astype(x.dtype) if k == 'TEXCOORD_0' else x[a]])
                half = lambda q, keep: np.concatenate([q, np.where(keep, q[:, a], np.rint((q[:, a].astype(float) + q[:, b]) / 2)).astype('i1')], 1)
                last = np.array([0, 0, 0, 1], bool); sh = half(sh, last); kn = half(kn, last)
            if was:
                data['POSITION'] = follow(iron(data['POSITION'].astype(float), T, on), data['NORMAL'], flat, T, on).astype('f4'); m = len(flat); order = np.r_[:fc['bare'], n:m, fc['bare']:n]; place = np.empty(m, int); place[order] = np.arange(m)
                T = place[T]; data = {k: x[order] for k, x in data.items()}; sh, kn = sh[:, order], kn[:, order]
                for k, i in at.items(): g.put(i, data[k])
                g.put(pr['indices'], T.reshape(-1, 1)); mesh['extras'] = {**mesh.get('extras', {}), 'hats': 1}; g.save(root / f'{name}.glb'); print(name, 'hat triangles', was, '->', int(on.sum()), 'points', n, '->', sh.shape[1], flush=True)
        fc.update(offset=oa, count=sh.shape[1], kin=ob); A.append(sh.tobytes()); B.append(kn.tobytes() + far.tobytes()); oa += len(A[-1]); ob += len(B[-1])
    (root / 'faces.bin').write_bytes(b''.join(A)); (root / 'kin.bin').write_bytes(gzip.compress(b''.join(B), 9, mtime=0)); (root / 'faces.json').write_text(json.dumps(faces, indent=1))
