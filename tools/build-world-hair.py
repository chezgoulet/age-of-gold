#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Grow loose locks on the cast's hair, so a hairline is hair and not the rim of a cap.

Run last, after build-world-people.py and build-world-faces.py:
    uv run --script tools/build-world-hair.py public/assets/world/people [names...]
Each lock is a thin tapering ribbon laid along the way the hair is combed. Locks are
added to the close-up body only, and faces.bin / kin.bin gain matching rows. The mesh
marks who is finished (extras.finished) and leaves them alone, so running twice is safe.
To change the hair, start again from freshly built people.
"""
import gzip, io, json, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree

COMB = {'captain': 'tied', 'sailor': 'tied', 'merchant': 'tied', 'gentleman': 'tied', 'soldier': 'tied', 'maid': 'tied', 'goodwife': 'tied', 'lady': 'tied', 'daughter': 'tied',
        'pirate': 'long', 'buccaneer': 'long', 'kalinago': 'long', 'islander': 'long', 'topman': 'short', 'docker': 'short', 'smith': 'short', 'publican': 'short', 'carpenter': 'short',
        'fisher': 'short', 'beggar': 'short', 'boy': 'short', 'market': 'curl'}
CLUBBED = {'sailor'}
BLEMISH = {'kalinago': (-.046, -.010, -.140, -.121)}  # x and y under the crown, metres
SOFT = {'sailor', 'pirate', 'smith', 'maid', 'market', 'goodwife'}  # caps and kerchiefs without a brim
KIND = {5126: 'f4', 5123: 'u2', 5125: 'u4', 5121: 'u1'}
WIDE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


class Glb:
    def __init__(self, path):
        b = Path(path).read_bytes(); n = struct.unpack('<I', b[12:16])[0]
        self.j = json.loads(b[20:20 + n]); body = b[28 + n:]
        self.views = [body[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in self.j['bufferViews']]

    def get(self, i):
        a = self.j['accessors'][i]; t = np.dtype(KIND[a['componentType']]); k = WIDE[a['type']]; v = self.j['bufferViews'][a['bufferView']]
        assert v.get('byteStride', t.itemsize * k) == t.itemsize * k and not a.get('byteOffset')
        return np.frombuffer(self.views[a['bufferView']], t, a['count'] * k).reshape(-1, k)

    def put(self, i, x):
        a = self.j['accessors'][i]; self.views[a['bufferView']] = x.astype(KIND[a['componentType']]).tobytes(); a['count'] = len(x)
        if 'min' in a: a['min'], a['max'] = x.min(0).tolist(), x.max(0).tolist()

    def image(self, t):
        t = self.j['textures'][t['index']]; s = t.get('source', t.get('extensions', {}).get('EXT_texture_webp', {}).get('source'))
        return np.array(Image.open(io.BytesIO(self.views[self.j['images'][s]['bufferView']])).convert('RGBA')) / 255

    def paint(self, t, img, quality=92):
        t = self.j['textures'][t['index']]; s = t.get('source', t.get('extensions', {}).get('EXT_texture_webp', {}).get('source')); out = io.BytesIO()
        Image.fromarray((img * 255).round().clip(0, 255).astype('u1')).save(out, self.j['images'][s]['mimeType'].split('/')[1], quality=quality, exact=True); self.views[self.j['images'][s]['bufferView']] = out.getvalue()

    def save(self, path):
        out = b''
        for v, d in zip(self.j['bufferViews'], self.views):
            v['byteOffset'], v['byteLength'] = len(out), len(d); out += d + b'\0' * (-len(d) % 4)
        self.j['buffers'][0]['byteLength'] = len(out)
        js = json.dumps(self.j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
        Path(path).write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(out)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(out), b'BIN\0') + out)


def look(img, uv):
    h, w = img.shape[:2]; return img[(uv[:, 1] % 1 * h).astype(int) % h, (uv[:, 0] % 1 * w).astype(int) % w]


def grow(P, N, U, T, albedo, rough, tag, comb, rng):
    """Returns ribbons: positions, normals, uv, triangles, the vertex each point copies, and its tag."""
    top = P[:, 1].max()
    ids = look(rough, U[T].mean(1))[:, 0]
    skin_top = P[T[ids > .9]][..., 1].max(); high = P[T][..., 1].mean(1) > skin_top - .34
    T, ids = T[high], ids[high]
    area = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1) / 2
    n = int(area.sum() / 1.8e-6); f = rng.choice(len(T), n, p=area / area.sum())
    b = rng.dirichlet((1, 1, 1), n); mix = lambda A: (A[T[f]] * b[..., None]).sum(1)
    p, m, uv = mix(P), unit(mix(N)), mix(U); what = look(rough, uv)[:, 0]; there = look(albedo, uv)[:, 3] > .42
    near = T[f, b.argmax(1)]; t = tag[near]
    keep = there & (what > .4) & ((what < .6) | (what > .9)); hatp = p[there & (t == 1)]
    p, m, uv, what, near, t = (x[keep & (t < 3) & (t != 1)] for x in (p, m, uv, what, near, t))
    hair = what < .6
    if hair.sum() < 500: return None
    tree = cKDTree(p[hair]); ph = p[hair]
    # Skin under hair is not a hairline: look straight up from each point for a lock over it.
    over = np.zeros(len(p), bool)
    for lift in (.002, .004, .007, .011): d, _ = tree.query(p + m * lift, distance_upper_bound=.006, workers=-1); over |= (d < .0016) & ~hair
    buried = np.zeros(len(p), bool) # inner layers of long hair are painted dark, and are not what one sees
    for lift in (.005, .008, .012): d, _ = tree.query(p + m * lift, distance_upper_bound=.006, workers=-1); buried |= (d < .0016) & hair
    if len(hatp):
        ht = cKDTree(hatp); under = np.zeros(len(p), bool)
        for lift in (.001, .003, .006, .010, .016): d, _ = ht.query(p + m * lift, distance_upper_bound=.006, workers=-1); under |= d < .004
        under &= t != 2
    else: under = np.zeros(len(p), bool)
    # Nothing grows on an ear: it stands proud of the side of the head.
    ears = ~hair & (np.abs(p[:, 0]) > np.percentile(np.abs(p[~hair & (p[:, 1] > skin_top - .2)][:, 0]), 97.5) - .002) & (p[:, 1] < skin_top - .07) & (p[:, 1] > skin_top - .18)
    ear = cKDTree(p[ears]) if ears.any() else None
    seen = ~over & ~buried
    bare = seen & ~hair & ~under
    front = cKDTree(p[bare]); d, _ = front.query(p, distance_upper_bound=.05, workers=-1); rim = hair & ~under & ~buried & (d < .003) & (p[:, 1] > skin_top - .15)
    head = p[~hair & (p[:, 1] > skin_top - .2)]; mid = np.array([0, skin_top - .08, (head[:, 2].min() + head[:, 2].max()) / 2 - .01])
    back = head[:, 2].min(); tie = np.array([0, skin_top - .055, back - .02]); whorl = np.array([.012, skin_top + .02, back + .035])

    def way(q, k):
        if comb == 'tied':
            w = tie - q; tail = q[:, 2] < back - .012; w[tail] = (0, -1, -.12); return unit(w)
        if comb == 'long':
            w = np.stack([np.sign(q[:, 0]) * np.clip(.9 - (skin_top - q[:, 1]) * 12, 0, .9), -np.ones(len(q)), -.35 * np.ones(len(q))], 1); return unit(w)
        if comb == 'curl': return unit(k)
        w = q - whorl; w[:, 1] -= .05; return unit(w)

    s = cKDTree(p[seen]); sp, sm, sn = p[seen], m[seen], near[seen]
    def pick(mask, want, gap):
        i = rng.permutation(np.flatnonzero(mask))[:want * 12]; out = []; cell = set()
        for a in i:
            c = tuple((p[a] / gap).astype(int))
            if c in cell: continue
            cell.add(c); out.append(a)
            if len(out) == want: break
        return np.array(out, int)
    clear = np.ones(len(p), bool) if ear is None else ear.query(p, distance_upper_bound=.02, workers=-1)[0] > (.012 if comb == 'short' else .005)
    rim &= clear; shade = look(albedo, uv)[:, :3]; inner = np.minimum(d, .05); good = np.flatnonzero(hair & ~buried & (inner > .011)); lit = cKDTree(p[good])  # the paint is dark along the very edge
    # Nor out of brows, lashes or a stray painted fleck on the cheek.
    crowded = np.array(tree.query_ball_point(p, .008, workers=-1, return_length=True)); thick = crowded > np.median(crowded[hair]) * .3
    face = (np.abs(p[:, 0]) < .062) & (p[:, 1] < skin_top - .06) & (p[:, 2] > mid[2] + .03); clear &= thick & ~face; rim &= clear
    edge, crown = pick(rim, 420, .0022), pick(hair & ~under & ~buried & thick & ~face, 420, .006)
    V, M, W, F, C, G = [], [], [], [], [], []; at = 0
    for group, isrim in ((edge, True), (crown, False)):
        if not len(group): continue
        r = len(group); q = p[group].copy(); jit = unit(m[group] + rng.normal(0, .35, (r, 3)))
        length = rng.uniform(.010, .021, r) if isrim and comb == 'short' else rng.uniform(.016, .034, r) if isrim else rng.uniform(.022, .05, r)
        wide = rng.uniform(.0010, .0019, r) if isrim else rng.uniform(.0012, .0026, r)
        lift = rng.uniform(.0006, .0016, r) if isrim else rng.uniform(.0008, .0028, r)
        d0 = way(q, m[group]); d0 = unit(d0 + rng.normal(0, .16, (r, 3)))
        if isrim: q -= unit(d0 - m[group] * (d0 * m[group]).sum(1, keepdims=True)) * (rng.uniform(.003, .010, r)[:, None] if comb != 'short' else rng.uniform(-.004, .003, r)[:, None])
        rows = []; steps = 4
        for k in range(steps + 1):
            _, i = s.query(q, workers=-1); nn = sm[i]; on = q - nn * ((q - sp[i]) * nn).sum(1, keepdims=True); far = np.linalg.norm(q - sp[i], axis=1) > .012; on[far] = q[far]
            u = k / steps; rise = np.sin(np.pi * min(1, u * 1.15 + .05)) * lift + (.0004 + u * u * lift * .8)
            d = way(on, nn); d = unit(d + (d0 - way(p[group], m[group])) * .8)
            if comb != 'curl': d = unit(d - nn * (d * nn).sum(1, keepdims=True))
            side = unit(np.cross(d, nn if comb != 'curl' else jit)); w = wide * (.35 + 1.1 * u if u < .5 else 1.8 * (1 - u) + .02)
            c = on + nn * rise[:, None]; rows.append((c - side * w[:, None], c + side * w[:, None], unit(nn + side * -.35), unit(nn + side * .35), sn[i])); q = on + d * (length / steps)[:, None]
        L = 2 * (steps + 1); v = np.stack([x for a in rows for x in a[:2]], 1); nm = np.stack([x for a in rows for x in a[2:4]], 1); cp = np.stack([a[4] for a in rows for _ in (0, 1)], 1)
        own = good[lit.query(p[group] + rng.normal(0, .002, (r, 3)), k=24)[1]]; local = shade[own]; hu = uv[own[np.arange(r), np.abs(local - np.percentile(local, 68, 1, keepdims=True)).sum(2).argmin(1)]]  # the usual colour just there
        V.append(v.reshape(-1, 3)); M.append(nm.reshape(-1, 3)); W.append(np.repeat(hu, L, 0)); C.append(cp.reshape(-1)); G.append(np.repeat(t[group], L))
        quad = np.array([[2 * k, 2 * k + 1, 2 * k + 3, 2 * k, 2 * k + 3, 2 * k + 2] for k in range(steps)]).reshape(-1, 3)
        F.append((quad[None] + (at + np.arange(r) * L)[:, None, None]).reshape(-1, 3)); at += r * L
    return tuple(np.concatenate(x) for x in (V, M, W, F, C, G))


def scatter(P, T, gap, rng):
    """Even random points over some triangles: which triangle, and where in it."""
    c = P[T]; area = np.linalg.norm(np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]), axis=1) / 2; f = rng.choice(len(T), int(area.sum() / gap ** 2) + 1, p=area / area.sum()); return f, rng.dirichlet((1, 1, 1), len(f))


def chart(U, T, value, size):
    """Paint one value per triangle into its own piece of the atlas, and bleed it over the edges."""
    out = np.full((size, size), -1.)
    for t, x in zip(U[T] % 1 * size, value):
        x0, y0 = np.floor(t.min(0)).astype(int); x1, y1 = np.ceil(t.max(0)).astype(int)
        if x1 - x0 > size / 2 or y1 - y0 > size / 2: continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); e = [(t[(k + 1) % 3, 0] - t[k, 0]) * (Y + .5 - t[k, 1]) - (t[(k + 1) % 3, 1] - t[k, 1]) * (X + .5 - t[k, 0]) for k in range(3)]; ins = np.all([k >= 0 for k in e], 0) | np.all([k <= 0 for k in e], 0); out[Y[ins] % size, X[ins] % size] = x
    i = distance_transform_edt(out < 0, return_distances=False, return_indices=True); return out[tuple(i)]


def mirror(P, N, U, T, img, mr, box, rng):
    """Heal a blemish on one cheek, paint and shape both, with the same place on the other."""
    top = P[look(mr, U)[:, 0] > .9][:, 1].max(); c = P[T].mean(1); T = T[(look(mr, U[T].mean(1))[:, 0] > .9) & (c[:, 2] > .06) & (c[:, 1] > top - .2)]; f, b = scatter(P, T, .00022, rng); s, uv = np.einsum('ij,ijk->ik', b, P[T[f]]), np.einsum('ij,ijk->ik', b, U[T[f]])
    x0, x1, y0, y1 = box; bad = (s[:, 0] > x0) & (s[:, 0] < x1) & (s[:, 1] - top > y0) & (s[:, 1] - top < y1); d, i = cKDTree(s).query(s[bad] * [-1, 1, 1], k=9); fair = look(img, uv)[:, :3][i].mean(1); h, w = img.shape[:2]
    edge = np.clip(np.minimum.reduce([s[bad][:, 0] - x0, x1 - s[bad][:, 0], s[bad][:, 1] - top - y0, y1 - s[bad][:, 1] + top]) / .003, 0, 1)[:, None]; y, x = (uv[bad][:, 1] % 1 * h).astype(int), (uv[bad][:, 0] % 1 * w).astype(int); img[y, x, :3] = img[y, x, :3] * (1 - edge) + fair * edge
    n = unit(np.einsum('ij,ijk->ik', b, N[T[f]])); v = np.unique(T); v = v[(P[v, 0] > x0) & (P[v, 0] < x1) & (P[v, 1] - top > y0) & (P[v, 1] - top < y1)]; out = n[:, 2] > .2; d, i = cKDTree(s[out]).query(P[v] * [-1, 1, 1], k=9)
    e = np.clip(np.minimum.reduce([P[v, 0] - x0, x1 - P[v, 0], P[v, 1] - top - y0, y1 - P[v, 1] + top]) / .003, 0, 1)[:, None]; P, N = P.copy(), N.copy()
    P[v] = P[v] * (1 - e) + s[out][i].mean(1) * [-1, 1, 1] * e; N[v] = unit(N[v] * (1 - e) + n[out][i].mean(1) * [-1, 1, 1] * e); return P.astype('f4'), N.astype('f4')


def hem(P, N, T, tag, axis):
    """Turn up the ragged rim of a soft cap: lay it on a smooth line and roll a hem along it. Returns the hem's ribbons, or None."""
    cap = T[(tag[T] == 1).all(1)]; _, w = np.unique((P * 4e4).round().astype(int), axis=0, return_inverse=True); w = w.ravel()
    e = np.sort(w[np.concatenate([cap[:, [0, 1]], cap[:, [1, 2]], cap[:, [2, 0]]])], 1); u, c = np.unique(e, axis=0, return_counts=True); rim = np.unique(u[c == 1])
    v = np.flatnonzero(np.isin(w, rim) & (tag == 1)); q = P[v]; mid = P[cap].reshape(-1, 3)
    if len(v) < 8: return None
    low = q[:, 1] < (mid[:, 1].min() + mid[:, 1].max()) / 2 + .02; v, q = v[low], q[low]
    turn = lambda a: np.stack([f(k * a) for k in range(4) for f in ((np.cos, np.sin) if k else (np.cos,))], 1)
    a = np.arctan2(q[:, 0] - axis[0], q[:, 2] - axis[2]); r = np.hypot(q[:, 0] - axis[0], q[:, 2] - axis[2]); R = lambda y: np.linalg.solve(turn(a).T @ turn(a) + np.diag([0] + [1e-3 * len(a)] * 6) * .2, turn(a).T @ y)
    kr, ky = R(r), R(q[:, 1]); at = lambda t: np.stack([axis[0] + np.sin(t) * (turn(t) @ kr), turn(t) @ ky, axis[2] + np.cos(t) * (turn(t) @ kr)], 1)
    P[v] = at(a); n = 64; t = np.arange(n + 1) / n * 2 * np.pi; line = at(t); out = np.stack([np.sin(t), np.zeros(n + 1), np.cos(t)], 1); up = np.array([0, 1, 0]); V, M = [], []
    for o, h in ((-.004, -.002), (.0012, -.006), (.0046, -.0025), (.0050, .0035), (.0030, .0085), (-.003, .010)): V.append(line + out * o + up * h); M.append(unit(out * (o + .001) + up * (h - .0015) * .6))
    k = len(V); V, M = np.stack(V, 1).reshape(-1, 3), np.stack(M, 1).reshape(-1, 3); F = np.array([[i * k + j, i * k + j + 1, (i + 1) * k + j + 1, i * k + j, (i + 1) * k + j + 1, (i + 1) * k + j] for i in range(n) for j in range(k - 1)]).reshape(-1, 3)
    return V, M, F, v[np.linalg.norm(V[:, None] - P[v][None], axis=2).argmin(1)]


def main():
    out = Path(sys.argv[1]); only = set(sys.argv[2:])
    faces = json.loads((out / 'faces.json').read_text()); shapes = np.frombuffer((out / 'faces.bin').read_bytes(), 'i1'); kin = np.frombuffer(gzip.decompress((out / 'kin.bin').read_bytes()), 'i1')
    A, B, oa, ob = [], [], 0, 0
    for name, fc in faces['people'].items():
        g = Glb(out / f'{name}.glb'); mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0')); pr = mesh['primitives'][0]; at = pr['attributes']; n = fc['count']
        sh = shapes[fc['offset']:fc['offset'] + n * 16].reshape(4, n, 4); kn = kin[fc['kin']:fc['kin'] + n * 24].reshape(6, n, 4); far = kin[fc['kin'] + n * 24:fc['kin'] + n * 24 + fc['far'] * 4]
        data = {k: g.get(i) for k, i in at.items()}; tri = g.get(pr['indices']).reshape(-1, 3).astype(int); assert len(data['POSITION']) == n, name
        if (not only or name in only) and 'finished' not in mesh.get('extras', {}):
            bare = mesh.get('extras', {}).get('bare', [n, len(tri)]); n0 = bare[0]; data = {k: v[:n0] for k, v in data.items()}; tri = tri[:bare[1]]; sh, kn = sh[:, :n0], kn[:, :n0]
            pbr = g.j['materials'][pr['material']]['pbrMetallicRoughness']; tag = kn[0, :, 3]
            dice = np.random.default_rng(7); mr = g.image(pbr['metallicRoughnessTexture'])
            if name in BLEMISH: skin = g.image(pbr['baseColorTexture']); data['POSITION'], data['NORMAL'] = mirror(data['POSITION'], data['NORMAL'], data['TEXCOORD_0'], tri, skin, mr, BLEMISH[name], dice); g.paint(pbr['baseColorTexture'], skin)
            l1 = next(m for m in g.j['meshes'] if m['name'].startswith('lod1'))['primitives'][0]; U1, T1 = g.get(l1['attributes']['TEXCOORD_0']), g.get(l1['indices']).reshape(-1, 3).astype(int); U2, T2 = np.concatenate([U1, data['TEXCOORD_0']]), np.concatenate([T1, tri + len(U1)])
            kinds = np.array([0, .25, .5, .75, 1.]); three = np.stack([look(mr, U2[T2].mean(1) * .5 + U2[T2][:, k] * .5)[:, 0] for k in range(3)] + [look(mr, U2[T2].mean(1))[:, 0]] * 2, 1); kind = kinds[np.abs(np.median(three, 1)[:, None] - kinds).argmin(1)]
            mr[..., 0] = chart(U2, T2, kind, mr.shape[0]); g.paint(pbr['metallicRoughnessTexture'], mr, 95); mesh['extras'] = {**mesh.get('extras', {}), 'finished': 1}
            if name in CLUBBED: # the queue goes up under the cap with the rest
                P0, U0 = data['POSITION'], data['TEXCOORD_0']; mr = g.image(pbr['metallicRoughnessTexture']); skin = P0[look(mr, U0)[:, 0] > .9]; top = skin[:, 1].max(); behind = skin[skin[:, 1] > top - .16][:, 2].min() - .006
                l1 = next(m for m in g.j['meshes'] if m['name'].startswith('lod1'))['primitives'][0]['attributes']; P1, U1 = g.get(l1['POSITION']), g.get(l1['TEXCOORD_0'])
                kn, far = kn.copy(), far.copy(); tag = kn[0, :, 3]
                far4 = far.reshape(-1, 4); T1 = g.get(next(m for m in g.j['meshes'] if m['name'].startswith('lod1'))['primitives'][0]['indices']).reshape(-1, 3).astype(int)
                for P_, U_, T_, t_ in ((P0, U0, tri, tag), (P1, U1, T1, far4[:, 3])):
                    q = T_[(np.abs(look(mr, U_[T_].mean(1))[:, 0] - .5) < .1) & (P_[T_][..., 2].min(1) < behind)].ravel(); t_[q[t_[q] == 0]] = 2
            got = grow(data['POSITION'], data['NORMAL'], data['TEXCOORD_0'], tri, g.image(pbr['baseColorTexture']), g.image(pbr['metallicRoughnessTexture']), tag, COMB[name], np.random.default_rng(len(name) * 977 + n0)) if name in COMB else None
            if name in SOFT:
                P0 = data['POSITION'] = data['POSITION'].copy(); mr = g.image(pbr['metallicRoughnessTexture']); skin = P0[look(mr, data['TEXCOORD_0'])[:, 0] > .9]; head = skin[skin[:, 1] > skin[:, 1].max() - .16]
                V, M, F, C = hem(P0, data['NORMAL'], tri, tag, np.array([0, 0, (head[:, 2].min() + head[:, 2].max()) / 2 - .015])); base = n0 + (len(got[0]) if got else 0)
                cap = data['TEXCOORD_0'][tri[(tag[tri] == 1).all(1)]].mean(1); ink = look(g.image(pbr['baseColorTexture']), cap)[:, :3]; plain = cap[[np.abs(ink - np.median(ink, 0)).sum(1).argmin()]]
                rows = V, M, np.repeat(plain, len(V), 0), F + (base - n0), C, np.ones(len(V), 'i1'); got = tuple(np.concatenate(x) for x in zip(got, rows)) if got else rows
            if got:
                V, M, W, F, C, G = got; new = {'POSITION': V, 'NORMAL': M, 'TEXCOORD_0': W}
                data = {k: np.concatenate([v, new.get(k, v[C])]) for k, v in data.items()}; tri = np.concatenate([tri, F + n0])
                add = kn[:, C].copy(); add[0, :, 3] = G; kn = np.concatenate([kn, add], 1); sh = np.concatenate([sh, sh[:, C]], 1)
            mesh['extras'] = {**mesh.get('extras', {}), 'bare': bare}
            assert len(data['POSITION']) < 65536
            for k, i in at.items(): g.put(i, data[k])
            g.put(pr['indices'], tri.reshape(-1, 1)); g.save(out / f'{name}.glb'); print(name, n0, '->', len(data['POSITION']), 'vertices', bare[1], '->', len(tri), 'triangles')
        fc.update(offset=oa, count=sh.shape[1], kin=ob); A.append(sh.tobytes()); B.append(kn.tobytes() + far.tobytes()); oa += len(A[-1]); ob += len(B[-1])
    (out / 'faces.bin').write_bytes(b''.join(A)); (out / 'kin.bin').write_bytes(gzip.compress(b''.join(B), 9, mtime=0)); (out / 'faces.json').write_text(json.dumps(faces, indent=1))


main()
