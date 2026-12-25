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
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

COMB = {'captain': 'tied', 'sailor': 'tied', 'merchant': 'tied', 'gentleman': 'tied', 'soldier': 'tied', 'maid': 'tied', 'goodwife': 'tied', 'lady': 'tied', 'daughter': 'tied',
        'pirate': 'long', 'buccaneer': 'long', 'kalinago': 'long', 'islander': 'long', 'topman': 'short', 'docker': 'short', 'smith': 'short', 'publican': 'short', 'carpenter': 'short',
        'fisher': 'short', 'beggar': 'short', 'boy': 'short', 'market': 'curl'}
CLUBBED = {'sailor'}
BLEMISH = {'kalinago': (-.048, -.008, -.144, -.119)}  # x and y under the crown, metres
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
    edge, crown = pick(rim, 640, .0018), pick(hair & ~under & ~buried & thick & ~face, 700, .0045)
    V, M, W, F, C, G = [], [], [], [], [], []; at = 0
    for group, isrim in ((edge, True), (crown, False)):
        if not len(group): continue
        r = len(group); q = p[group].copy(); jit = unit(m[group] + rng.normal(0, .35, (r, 3)))
        length = rng.uniform(.010, .021, r) if isrim and comb == 'short' else rng.uniform(.016, .034, r) if isrim else rng.uniform(.022, .05, r)
        wide = rng.uniform(.0014, .0027, r) if isrim else rng.uniform(.0019, .0038, r)  # the shader combs each into several strands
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


def bleed(P, U, T, img, mr):
    """Where hair and beard are cut to shape, the paint beside the cut is as black as the nothing beyond it, and draws an outline. Carry the colour in from three texels further on."""
    top = P[look(mr, U)[:, 0] > .9][:, 1].max(); T = T[P[T][..., 1].mean(1) > top - .4]; f, b = scatter(P, T, .0006, np.random.default_rng(5)); uv = np.einsum('ij,ijk->ik', b, U[T[f]]); h, w = img.shape[:2]
    head = np.zeros((h, w), bool); head[(uv[:, 1] % 1 * h).astype(int), (uv[:, 0] % 1 * w).astype(int)] = True
    far = distance_transform_edt(img[..., 3] > .42); mr = mr[np.arange(h)[:, None] * mr.shape[0] // h, np.arange(w)[None] * mr.shape[1] // w]
    for own in (np.abs(mr[..., 0] - .5) < .1, mr[..., 0] > .9): # hair from hair, skin from skin, and never paler than most of it
        src = head & own & (far >= 3)
        if src.sum() < 50: continue
        lum = img[..., :3].mean(2); src &= lum < np.percentile(lum[src], 85); gap, (i, j) = distance_transform_edt(~src, return_indices=True); new = img[i, j, :3]; hit = head & own & (far < 3) & (gap < 7) & (lum < new.mean(2)); img[hit, :3] = new[hit]


def edge(P, N, U, T, img, mr):
    """The paint goes nearly black where hair meets skin. Give it the colour of the hair just behind,
    and the blended and cut-away texels along the join too: filtering drags their black into what is seen."""
    top = P[look(mr, U)[:, 0] > .9][:, 1].max(); T = T[P[T][..., 1].mean(1) > top - .34]; f, b = scatter(P, T, .0006, np.random.default_rng(3)); s, uv = np.einsum('ij,ijk->ik', b, P[T[f]]), np.einsum('ij,ijk->ik', b, U[T[f]]); k, c = look(mr, uv)[:, 0], look(img, uv); hair = (np.abs(k - .5) < .1) & (c[:, 3] > .42); skin = (k > .9) & (c[:, 3] > .42)
    if hair.sum() < 500: return
    # Scalp with hair over it is no hairline.
    lid, out = cKDTree(s[hair]), unit(np.einsum('ij,ijk->ik', b, N[T[f]])[skin]); bare = np.ones(skin.sum(), bool)
    for lift in (.002, .004, .007, .011): bare &= lid.query(s[skin] + out * lift, distance_upper_bound=.006, workers=-1)[0] > .0025
    skin[np.flatnonzero(skin)[~bare]] = False
    if skin.sum() < 50: return
    d = cKDTree(s[skin]).query(s, distance_upper_bound=.03, workers=-1)[0]; join = ~hair & ~skin & (cKDTree(s[hair]).query(s, distance_upper_bound=.006, workers=-1)[0] < .006); deep = hair & (d > .008); fringe = (hair | join) & (d < .009); h, w = img.shape[:2]
    if deep.sum() < 300: return
    near = c[deep][cKDTree(s[deep]).query(s[fringe], k=32, workers=-1)[1]][..., :3]; lum = near.mean(2); fair = np.take_along_axis(near, np.argsort(lum, 1)[:, 20][:, None, None], 1)[:, 0]; k = np.clip((.009 - d[fringe]) / .004, 0, 1)[:, None] * .85; dark = c[fringe][:, :3].mean(1) < fair.mean(1)
    acc, n = np.zeros((h * w, 3)), np.zeros(h * w); i = (uv[fringe][:, 1] % 1 * h).astype(int) * w + (uv[fringe][:, 0] % 1 * w).astype(int); new = c[fringe][:, :3] * (1 - k) + fair * k; i, new = i[dark], new[dark]; np.add.at(acc, i, new); np.add.at(n, i, 1); hit = n > 0; img.reshape(-1, 4)[hit, :3] = acc[hit] / n[hit, None]


def even(P, U, T, img, mr):
    """The paint on the hair is patchy, with seams and dark slits. Bring each spot most of the way to the usual colour of the hair about it; the locks laid on top bring back the variety."""
    top = P[look(mr, U)[:, 0] > .9][:, 1].max(); T = T[P[T][..., 1].mean(1) > top - .4]; f, b = scatter(P, T, .0006, np.random.default_rng(8)); s, uv = np.einsum('ij,ijk->ik', b, P[T[f]]), np.einsum('ij,ijk->ik', b, U[T[f]]); c = look(img, uv)
    hair = (np.abs(look(mr, uv)[:, 0] - .5) < .1) & (c[:, 3] > .42); s, uv, c = s[hair], uv[hair], c[hair][:, :3]
    if len(s) < 5000: return
    few = np.random.default_rng(9).choice(len(s), min(len(s), 3000), replace=False); near = c[few][cKDTree(s[few]).query(s, k=150, workers=-1)[1]]; lum = near.mean(2); usual = np.take_along_axis(near, np.argsort(lum, 1)[:, 75:100, None], 1).mean(1)
    h, w = img.shape[:2]; i = (uv[:, 1] % 1 * h).astype(int) * w + (uv[:, 0] % 1 * w).astype(int); acc, n = np.zeros((h * w, 3)), np.zeros(h * w); np.add.at(acc, i, c * .3 + usual * .7); np.add.at(n, i, 1); hit = n > 0; img.reshape(-1, 4)[hit, :3] = acc[hit] / n[hit, None]


def settle(P, N, U, T, img, mr, tag):
    """The hair is a shell that stops a few millimetres clear of the brow, and one sees its dark inside along the edge. Lay the edge down on the skin."""
    top = P[look(mr, U)[:, 0] > .9][:, 1].max(); T = T[(P[T][..., 1].mean(1) > top - .2) & (tag[T] != 1).all(1)]; k = look(mr, U[T].mean(1))[:, 0]; a = look(img, U[T].mean(1))[:, 3]; hair, skin = np.unique(T[np.abs(k - .5) < .1]), T[(k > .9) & (a > .42)]
    if len(hair) < 50: return P
    f, b = scatter(P, skin, .0009, np.random.default_rng(11)); s, n = np.einsum('ij,ijk->ik', b, P[skin[f]]), unit(np.einsum('ij,ijk->ik', b, N[skin[f]])); body = P[hair]
    # Only the outside of the head counts: skin that no hair covers.
    over = cKDTree(np.einsum('ij,ijk->ik', np.random.default_rng(2).dirichlet((1, 1, 1), 60000), P[(H := T[np.abs(k - .5) < .1])[np.random.default_rng(3).integers(0, len(H), 60000)]])); bare = np.ones(len(s), bool)
    for lift in (.002, .004, .007, .011): bare &= over.query(s + n * lift, distance_upper_bound=.006, workers=-1)[0] > .0025
    s, n = s[bare], n[bare]; d, i = cKDTree(s).query(body); w = np.clip((.0085 - d) / .004, 0, 1)[:, None] * (body[:, 1:2] > top - .11); P = P.copy(); P[hair] = body * (1 - w) + (s[i] + n[i] * .0003) * w; print('hairline laid down', int((w > .5).sum())); return P


def brows(P, N, U, T, img, mr, tag, rng):
    """Eyebrows as hairs: find the painted ones, thin their paint, and grow short hairs along them."""
    every = T; top = P[look(mr, U)[:, 0] > .9][:, 1].max(); c = P[T].mean(1); T = T[(tag[T] == 0).all(1) & (look(mr, U[T].mean(1))[:, 0] > .9) & (N[T][..., 2].mean(1) > .25) & (c[:, 1] > top - .13) & (c[:, 1] < top - .06) & (np.abs(c[:, 0]) < .062)]
    f, b = scatter(P, T, .00035, rng); s, m, uv = np.einsum('ij,ijk->ik', b, P[T[f]]), unit(np.einsum('ij,ijk->ik', b, N[T[f]])), np.einsum('ij,ijk->ik', b, U[T[f]]); e = eyes(P, U, every, mr)
    if len(e) < 20: print('no eyes found'); return None
    ey, ex = np.median(e[:, 1]), np.median(np.abs(e[:, 0])); col = look(img, uv)[:, :3]; lum = col.mean(1); some = rng.permutation(len(s))[:len(s) // 25]; far = some[cKDTree(s[some]).query(s, k=48, workers=-1)[1]]; plain = np.percentile(lum[far], 75, 1)
    # One arc for both sides, fitted to the paint: height over the eye against distance from the nose.
    x, y = np.abs(s[:, 0]), s[:, 1] - ey; ink = (y > .009) & (y < .027) & (x > ex - .020) & (x < ex + .020) & (lum < plain * .84); fit = lambda t: np.stack([np.ones_like(t), t, t * t], 1); bow = np.array([.0165, .02, -14.])
    if ink.sum() > 60:
        X, Y = fit(x[ink] - ex), y[ink]; w = 1 / (1 + ((Y - X @ bow) / .003) ** 2)  # start near the usual place: a painted fringe is not a brow
        for _ in range(8): bow = np.linalg.solve(X.T @ (X * w[:, None]) + np.diag([2, 2e-3, 2e-6]), X.T @ (Y * w) + np.array([2, 2e-3, 2e-6]) * [.0165, .02, -14.]); w = 1 / (1 + ((Y - X @ bow) / .003) ** 2)
    off = y - fit(x - ex) @ bow; u = (x - ex + .020) / .042; within = (u > 0) & (u < 1); thick = .0032 * np.clip(u / .10, .35, 1) * np.clip((1 - u) / .55, .25, 1); keep, cell = [], set()
    for a in rng.permutation(np.flatnonzero(within & (np.abs(off) < thick))):
        q = tuple((s[a] / .0010).astype(int))
        if q not in cell: cell.add(q); keep.append(a)
    keep = np.array(keep[:420], int)
    # Every blotch of paint goes most of the way to the skin beside it.
    near = col[far]; o = np.argsort(near.mean(2), 1)[:, int(near.shape[1] * .7)]; fair = near[np.arange(len(s)), o]; k = (np.clip((plain * .97 - lum) / (plain * .10), 0, 1) * np.clip((.0085 + .006 * (u < .35) - np.abs(off)) / .002, 0, 1) * np.clip(np.minimum(u + .5, 1.2 - u) / .05, 0, 1) * np.clip((y - .0075) / .002, 0, 1) * .85)[:, None]; h, w = img.shape[:2]; j = (uv[:, 1] % 1 * h).astype(int) * w + (uv[:, 0] % 1 * w).astype(int); hit = k[:, 0] > .02; acc, n = np.zeros((h * w, 3)), np.zeros(h * w)
    np.add.at(acc, j[hit], (col * (1 - k) + fair * k)[hit]); np.add.at(n, j[hit], 1); on = n > 0; img.reshape(-1, 4)[on, :3] = acc[on] / n[on, None]
    # The hairs take their colour from the darker part of the head's own hair.
    Q = every[np.abs(look(mr, U[every].mean(1))[:, 0] - .5) < .08]
    if len(Q) < 200: print('no hair to match'); return None
    hf, hb = scatter(P, Q, .0015, rng); hu = np.einsum('ij,ijk->ik', hb, U[Q[hf]]); hc = look(img, hu); good = hc[:, 3] > .9; hu, hl = hu[good], hc[good][:, :3].mean(1); pickd = np.flatnonzero((hl > np.percentile(hl, 12)) & (hl < np.percentile(hl, 40)))
    r = len(keep); q = s[keep]; g = m[keep]; side = np.sign(q[:, 0])[:, None]; u = np.clip(u[keep], 0, 1)[:, None]; way = np.concatenate([side * (.35 + u), .95 - 1.25 * u, np.zeros((r, 1))], 1) + rng.normal(0, .16, (r, 3)); way = unit(way - g * (way * g).sum(1, keepdims=True)); across = unit(np.cross(way, g)); L = (rng.uniform(.0045, .0075, r)[:, None] * (1 - .35 * u)); wide = rng.uniform(.00016, .00028, r)[:, None]; rows = []
    for t, k in ((0, .8), (.35, 1), (.7, .75), (1, .08)): c = q + way * L * t + g * (.0002 + .0010 * np.sin(np.pi * min(1, t * .9 + .05))) - g * .0004 * (t > .9); rows += [c - across * wide * k, c + across * wide * k]
    V = np.stack(rows, 1).reshape(-1, 3); quad = np.array([[2 * k, 2 * k + 1, 2 * k + 3, 2 * k, 2 * k + 3, 2 * k + 2] for k in range(3)]).reshape(-1, 3); F = (quad[None] + (np.arange(r) * 8)[:, None, None]).reshape(-1, 3); body = np.unique(T)
    return V.astype('f4'), np.repeat(g, 8, 0), np.repeat(hu[rng.choice(pickd, r)], 8, 0), F, np.repeat(body[cKDTree(P[body]).query(q)[1]], 8), np.zeros(r * 8, 'i1')


def eyes(P, U, T, mr):
    """Corners of the eyeballs' triangles, wherever they sit in the head."""
    top = P[look(mr, U)[:, 0] > .9][:, 1].max(); c = P[T].mean(1); k = look(mr, U[T].mean(1))[:, 0]; front = np.percentile(c[(k > .9) & (np.abs(c[:, 0]) < .03) & (c[:, 1] > top - .2)][:, 2], 99)
    return P[T[(np.abs(k - .75) < .08) & (np.abs(c[:, 0]) < .052) & (np.abs(c[:, 0]) > .014) & (c[:, 2] > front - .055) & (c[:, 1] > top - .16) & (c[:, 1] < top - .025)]].reshape(-1, 3)


def balls(P, U, T, mr):
    """The two eyeballs are loose spheres in the head. Every point of each as its place from the ball's centre, and the centres, so that the eyes can turn."""
    w = np.unique(np.round(P, 5), axis=0, return_inverse=True)[1].ravel(); n = w.max() + 1; c = connected_components(coo_matrix((np.ones(len(T) * 2), (w[T[:, :2].ravel()], w[T[:, 1:].ravel()])), (n, n)), directed=False)[1][w]
    wet = np.abs(look(mr, U[T].mean(1))[:, 0] - .75) < .08; arm, mid = np.zeros_like(P), []
    for i, k in zip(*np.unique(c[T[wet][:, 0]], return_counts=True)):
        v = np.flatnonzero(c == i); size = np.ptp(P[v], 0)
        if k < 50 or size.min() < .018 or size.max() > .045: continue
        x = np.linalg.lstsq(np.c_[2 * P[v], np.ones(len(v))], (P[v] ** 2).sum(1), rcond=None)[0][:3]; arm[v] = P[v] - x; mid.append(x)
    assert len(mid) == 2 and np.linalg.norm(arm, axis=1).max() < .024, mid
    return arm, np.mean(mid, 0)


def mouth(P, N, U, T, img, mr, tag, open_, free):
    """The bake left the lips sewn together: when the jaw drops, a sheet of skin stretches over the gap. Unpick it, so that
    its upper edge goes down with the lower lip, and put a mouth behind: a dark hollow, two rows of teeth and a tongue. Returns the triangles, the new points and how each moves with the jaw."""
    e = eyes(P, U, T, mr)
    if len(e) < 9: print('no eyes, no mouth'); return None
    ey = np.median(e[:, 1]); c = P[T].mean(1); fall = -open_[:, 1]; near = (np.abs(c[:, 0]) < .036) & (c[:, 1] < ey - .045) & (c[:, 1] > ey - .10) & (tag[T] == 0).all(1) & (c[:, 2] > .06) & (look(mr, U[T].mean(1))[:, 0] > .9)
    J = np.percentile(fall[np.unique(T[near])], 96); spread = fall[T].max(1) - fall[T].min(1); sewn = near & (spread > .42 * J) & (np.ptp(P[T][..., 1], 1) < .011)  # the cheeks stretch too, but their triangles are tall
    if sewn.any(): y0 = np.median(c[sewn][:, 1]); sewn &= np.abs(c[:, 1] - y0) < .008
    if J < .003 or sewn.sum() < 4: print('mouth does not open', J, sewn.sum()); return None
    q = P[T[sewn]].reshape(-1, 3); f = open_[T[sewn]].reshape(-1, 3); half = np.percentile(np.abs(q[:, 0]), 92); cut = sewn & (np.abs(c[:, 0]) < half * .97); up, low = q[-f[:, 1] < .3 * J], q[-f[:, 1] > .7 * J]
    fit = lambda x: np.stack([np.ones_like(x), x * x], 1); solve = lambda x, y: np.linalg.lstsq(fit(x), y, rcond=None)[0]; mid = np.concatenate([up, low]); ky, kz = solve(mid[:, 0], mid[:, 1]), solve(mid[:, 0], mid[:, 2]); line = lambda x: fit(x) @ ky
    # The front of the lips along the line, seen from outside.
    b = np.abs(P[:, 1] - line(P[:, 0])) < .004; lip = P[b & (np.abs(P[:, 0]) < half) & (P[:, 2] > .06) & (tag == 0)]; bins = np.round(lip[:, 0] / .004).astype(int); fx, fz = np.array([(lip[bins == k][:, 0].mean(), lip[bins == k][:, 2].max()) for k in np.unique(bins)]).T; kz = solve(fx, fz); front = lambda x: fit(x) @ kz
    drop = np.median(open_[np.unique(T[near])][fall[np.unique(T[near])] > .85 * J], 0); V, M, W, F, K = [], [], [], [], []; at = 0
    dark, white, pink = (swatch(img, mr, spot, *how) for spot, how in zip(free, (((.045, .011, .009), .7), ((.70, .63, .50), .3), ((.42, .13, .12), .35))))
    def sheet(g, n, uv, k, a, b):
        nonlocal at
        V.append(g); M.append(np.broadcast_to(unit(np.array(n, float)), g.shape)); W.append(np.repeat(uv[None], a * b, 0)); K.append(k); i = np.arange(a - 1)[:, None] * b + np.arange(b - 1)[None]; i = i.ravel(); f = np.concatenate([np.stack([i, i + 1, i + b + 1], 1), np.stack([i, i + b + 1, i + b], 1)]); turned = (np.cross(g[f[:, 1]] - g[f[:, 0]], g[f[:, 2]] - g[f[:, 0]]) @ np.array(n, float)).sum() < 0; F.append((f[:, ::-1] if turned else f) + at); at += a * b
    u, v = np.meshgrid(np.linspace(-1, 1, 15), np.linspace(-1, 1, 9), indexing='ij'); u, v = u.ravel(), v.ravel(); x = u * half * .97; y = line(x) + v * .010 * np.sqrt(np.maximum(.12, 1 - u * u)); hollow = np.cos(u * np.pi / 2) ** .7 * np.cos(v * np.pi / 2) ** .7
    sheet(np.stack([x, y, front(x) - .0085 - .007 * np.abs(v) * (v < 0) - .004 * u ** 4 - .016 * hollow], 1), (0, 0, 1), dark, np.clip(.5 - v * 1.6, 0, 1) * np.sqrt(np.maximum(0, 1 - u * u)), 15, 9)
    for top_, y0, y1, back, k in ((True, .0065, -.0032, .0058, 0), (False, -.0085, -.0022, .0078, 1)):
        u, v = np.meshgrid(np.linspace(-1, 1, 23), [0, .35, 1], indexing='ij'); u, v = u.ravel(), v.ravel(); x = u * half * .80; y = line(x) + y0 + (y1 - y0) * v * (1 - .22 * np.abs(u)); y += np.where((np.arange(len(u)) // 3) % 2 == 1, 0, .0003 * (1 if top_ else -1)) * (v == 1); sheet(np.stack([x, y, front(x) - back - .009 * u * u + .0008 * np.sin(v * np.pi)], 1), (0, .25 if top_ else .5, 1), white, np.full(len(u), k * 1.), 23, 3)
    u, v = np.meshgrid(np.linspace(-1, 1, 9), np.linspace(0, 1, 5), indexing='ij'); u, v = u.ravel(), v.ravel(); x = u * half * .55 * (.55 + .45 * np.sin(v * np.pi / 2 + .5)); y = line(x) - .0035 + .0022 * np.cos(u * np.pi / 2) - .002 * (1 - v) ** 3 - .001 * np.exp(-(u / .15) ** 2); sheet(np.stack([x, y, front(x) - .0095 - .010 * v], 1), (0, 1, .5), pink, np.full(len(u), .74), 9, 5)
    V, M, W, F, K = (np.concatenate(a) for a in (V, M, W, F, K)); body = np.unique(T[near]); L = P[body]; upper = body[fall[body] < .3 * J]; lower = body[fall[body] > .7 * J]; C = np.where(K > .5, lower[cKDTree(P[lower][:, :2]).query(V[:, :2])[1]], upper[cKDTree(P[upper][:, :2]).query(V[:, :2])[1]])
    # The stitches: every corner of the sheet that stayed up gets a twin that follows the lower lip beside it.
    T = T.copy(); part = T[cut]; stay = np.unique(part[fall[part] < .7 * J]); twin = np.full(len(P), -1); twin[stay] = np.arange(len(stay)) + len(P) + len(V); T[cut] = np.where(twin[part] >= 0, twin[part], part); beside = lower[cKDTree(P[lower][:, :1]).query(P[stay][:, :1], k=3)[1]]
    V, M, W, C = np.concatenate([V, P[stay]]), np.concatenate([M, N[stay]]), np.concatenate([W, U[stay]]), np.concatenate([C, stay]); move = np.concatenate([K[:, None] * drop, open_[stay] + (open_[beside].mean(1) - open_[stay]) * np.clip((1 - np.abs(P[stay][:, :1]) / half) / .22, 0, 1)])  # and part company gradually from the corner
    return T, (V.astype('f4'), M.astype('f4'), W.astype('f4'), F, C, np.zeros(len(V), 'i1')), move, np.arange(135, len(K)), upper  # the hollow gives with the lips; bone and tongue do not


def spare(U, T, n=64):
    """Squares of the atlas that nothing is painted in."""
    used = np.zeros((n, n), bool); uv = U[T] % 1
    for a, b in ((0, 0), (1, 0), (0, 1), (.5, .5), (.5, 0), (0, .5), (.33, .33), (.25, .25), (.75, .25), (.25, .75)): q = uv[:, 0] * (1 - a - b) + uv[:, 1] * a + uv[:, 2] * b; used[(q[:, 1] * n).astype(int) % n, (q[:, 0] * n).astype(int) % n] = True
    for t in uv * n:
        if (np.ptp(t, 0) > 1.5).any() and (np.ptp(t, 0) < n / 2).all():
            x0, y0 = np.floor(t.min(0)).astype(int); x1, y1 = np.ceil(t.max(0)).astype(int); g = np.stack(np.meshgrid(np.arange(x0, x1, .5), np.arange(y0, y1, .5)), -1).reshape(-1, 2) + .25; e = [(t[(k + 1) % 3, 0] - t[k, 0]) * (g[:, 1] - t[k, 1]) - (t[(k + 1) % 3, 1] - t[k, 1]) * (g[:, 0] - t[k, 0]) for k in range(3)]; g = g[np.all([k >= 0 for k in e], 0) | np.all([k <= 0 for k in e], 0)].astype(int); used[g[:, 1] % n, g[:, 0] % n] = True
    far = distance_transform_edt(~np.pad(used, 1, constant_values=True))[1:-1, 1:-1]; out = []
    while len(out) < 3: y, x = np.unravel_index(far.argmax(), far.shape); assert far[y, x] >= 1, 'no room in the atlas'; out.append(np.array([(x + .5) / n, (y + .5) / n])); far[y, x] = 0
    return out


def swatch(img, mr, uv, colour, rough, n=64):
    for im, c in ((img, (*colour, 1)), (mr, (.25, rough, 0, 1))): k = im.shape[0] // n; x, y = (uv * n).astype(int) * k; im[y:y + k, x:x + k] = c
    return uv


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
    top = P[look(mr, U)[:, 0] > .9][:, 1].max(); c = P[T].mean(1); T = T[(np.abs(look(mr, U[T].mean(1))[:, 0] - .75) > .1) & (c[:, 2] > .09) & (c[:, 1] > top - .2)]; f, b = scatter(P, T, .00022, rng); s, uv = np.einsum('ij,ijk->ik', b, P[T[f]]), np.einsum('ij,ijk->ik', b, U[T[f]])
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
            # Halfway from skin to hair reads as eye. Only the eyeballs are eyes; the rest of it is hair.
            ball = balls(data['POSITION'], data['TEXCOORD_0'], tri, mr)[0]; ball = data['TEXCOORD_0'][tri[(np.abs(ball[tri]).sum(2) > 0).all(1)]].mean(1); kind[(kind == .75) & (cKDTree(ball).query(U2[T2].mean(1))[0] > .008)] = .5
            mr[..., 0] = chart(U2, T2, kind, mr.shape[0]); g.paint(pbr['metallicRoughnessTexture'], mr, 95); mesh['extras'] = {**mesh.get('extras', {}), 'finished': 1}
            if name in CLUBBED: # the queue goes up under the cap with the rest
                P0, U0 = data['POSITION'], data['TEXCOORD_0']; mr = g.image(pbr['metallicRoughnessTexture']); skin = P0[look(mr, U0)[:, 0] > .9]; top = skin[:, 1].max(); behind = skin[skin[:, 1] > top - .16][:, 2].min() - .006
                l1 = next(m for m in g.j['meshes'] if m['name'].startswith('lod1'))['primitives'][0]['attributes']; P1, U1 = g.get(l1['POSITION']), g.get(l1['TEXCOORD_0'])
                kn, far = kn.copy(), far.copy(); tag = kn[0, :, 3]
                far4 = far.reshape(-1, 4); T1 = g.get(next(m for m in g.j['meshes'] if m['name'].startswith('lod1'))['primitives'][0]['indices']).reshape(-1, 3).astype(int)
                for P_, U_, T_, t_ in ((P0, U0, tri, tag), (P1, U1, T1, far4[:, 3])):
                    q = T_[(np.abs(look(mr, U_[T_].mean(1))[:, 0] - .5) < .1) & (P_[T_][..., 2].min(1) < behind)].ravel(); t_[q[t_[q] == 0]] = 2
            skin = g.image(pbr['baseColorTexture']); data['POSITION'] = settle(data['POSITION'], data['NORMAL'], data['TEXCOORD_0'], tri, skin, g.image(pbr['metallicRoughnessTexture']), tag).astype('f4'); bleed(data['POSITION'], data['TEXCOORD_0'], tri, skin, g.image(pbr['metallicRoughnessTexture'])); edge(data['POSITION'], data['NORMAL'], data['TEXCOORD_0'], tri, skin, g.image(pbr['metallicRoughnessTexture'])); even(data['POSITION'], data['TEXCOORD_0'], tri, skin, g.image(pbr['metallicRoughnessTexture'])); g.paint(pbr['baseColorTexture'], skin)
            got = grow(data['POSITION'], data['NORMAL'], data['TEXCOORD_0'], tri, g.image(pbr['baseColorTexture']), g.image(pbr['metallicRoughnessTexture']), tag, COMB[name], np.random.default_rng(len(name) * 977 + n0)) if name in COMB else None
            combed = len(got[0]) if got else 0; skin = g.image(pbr['baseColorTexture']); mr = g.image(pbr['metallicRoughnessTexture']); hairs = None if name == 'captain' else brows(data['POSITION'], data['NORMAL'], data['TEXCOORD_0'], tri, skin, mr, tag, dice)
            if hairs: got = tuple(np.concatenate([a, b + (len(got[0]) if i == 3 else 0)]) for i, (a, b) in enumerate(zip(got, hairs))) if got else hairs; print(name, 'brow hairs', len(hairs[0]) // 8)
            arm, mid = balls(data['POSITION'], data['TEXCOORD_0'], tri, mr); data['POSITION'] = (data['POSITION'] - arm * .03).astype('f4'); arm *= .97; sh = sh.copy(); sh[1:, :, 3] = (arm * (127 / .03)).round().T; fc['eyes'] = [round(float(x), 5) for x in mid]; face = tri[look(mr, data['TEXCOORD_0'][tri].mean(1))[:, 0] > .95]; fc['bare'] = n0; fc['tone'] = round(float(look(skin, data['TEXCOORD_0'][face].mean(1))[:, :3].mean()), 3)
            jaw = None; worn = tri; free = spare(U2, T2); made = mouth(data['POSITION'], data['NORMAL'], data['TEXCOORD_0'], tri, skin, mr, tag, sh[0, :, :3] * (.05 / 127), free)
            g.paint(pbr['baseColorTexture'], skin); g.paint(pbr['metallicRoughnessTexture'], mr, 95)
            if made: print(name, 'lips unpicked', len(made[2])); tri, parts, jaw, bone, gum = made; first = len(got[0]) if got else 0; tri = np.where(tri >= n0, tri + first, tri); jaw = (first, jaw, bone + first, gum); got = tuple(np.concatenate([a, b + (len(got[0]) if i == 3 else 0)]) for i, (a, b) in enumerate(zip(got, parts))) if got else parts
            if name in SOFT:
                P0 = data['POSITION'] = data['POSITION'].copy(); mr = g.image(pbr['metallicRoughnessTexture']); skin = P0[look(mr, data['TEXCOORD_0'])[:, 0] > .9]; head = skin[skin[:, 1] > skin[:, 1].max() - .16]
                V, M, F, C = hem(P0, data['NORMAL'], worn, tag, np.array([0, 0, (head[:, 2].min() + head[:, 2].max()) / 2 - .015])); base = n0 + (len(got[0]) if got else 0)
                cap = data['TEXCOORD_0'][worn[(tag[worn] == 1).all(1)]].mean(1); ink = look(g.image(pbr['baseColorTexture']), cap)[:, :3]; plain = cap[[np.abs(ink - np.median(ink, 0)).sum(1).argmin()]]
                rows = V, M, np.repeat(plain, len(V), 0), F + (base - n0), C, np.ones(len(V), 'i1'); got = tuple(np.concatenate(x) for x in zip(got, rows)) if got else rows
            if got:
                V, M, W, F, C, G = got; new = {'POSITION': V, 'NORMAL': M, 'TEXCOORD_0': W}
                data = {k: np.concatenate([v, new.get(k, v[C])]) for k, v in data.items()}; tri = np.concatenate([tri, F + n0])
                add = kn[:, C].copy(); add[0, :, 3] = G
                if jaw: add[:, jaw[2], :3] = kn[:, jaw[3], :3].mean(1, keepdims=True).round()
                kn = np.concatenate([kn, add], 1); more = sh[:, C].copy(); more[1:, :, 3] = 0; i = np.arange(combed)  # which ribbon, how far across it and how far along
                more[1, :combed, 3], more[2, :combed, 3], more[3, :combed, 3] = 94 + i // 10 * 13 % 34, (i % 2 * 2 - 1) * 127, i % 10 // 2 / 4 * 127
                if jaw: more[0, jaw[0]:jaw[0] + len(jaw[1]), :3] = (jaw[1] * (127 / .05)).round().clip(-127, 127)
                if jaw: more[1:, jaw[2], :3] = 0
                sh = np.concatenate([sh, more], 1)
            mesh['extras'] = {**mesh.get('extras', {}), 'bare': bare}
            assert len(data['POSITION']) < 65536
            for k, i in at.items(): g.put(i, data[k])
            g.put(pr['indices'], tri.reshape(-1, 1)); g.save(out / f'{name}.glb'); print(name, n0, '->', len(data['POSITION']), 'vertices', bare[1], '->', len(tri), 'triangles')
        fc.update(offset=oa, count=sh.shape[1], kin=ob); A.append(sh.tobytes()); B.append(kn.tobytes() + far.tobytes()); oa += len(A[-1]); ob += len(B[-1])
    (out / 'faces.bin').write_bytes(b''.join(A)); (out / 'kin.bin').write_bytes(gzip.compress(b''.join(B), 9, mtime=0)); (out / 'faces.json').write_text(json.dumps(faces, indent=1))


main()
