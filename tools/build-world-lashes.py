#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Gives the cast eyelashes, and a lid that has an edge.

  uv run --script tools/build-world-lashes.py public/assets/world/people [name ...]

Runs last of all, after build-world-brows.py and build-world-skin.py. The edge of each lid is found by looking
at the head from in front: where skin gives way to eyeball. Lashes stand along it, copying the
lid beside them in every shape, so they come down with a blink. faces.bin and kin.bin gain
matching rows. Whoever is done is marked (extras.lashed) and left alone.
"""
import gzip, json, sys
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree

hair = {'__name__': 'hair', '__file__': __file__}; exec(compile(Path(__file__).with_name('build-world-hair.py').read_text().rsplit('main()', 1)[0], 'hair', 'exec'), hair)  # borrow its tools without a haircut
Glb, look, unit, spare, swatch = (hair[k] for k in ('Glb', 'look', 'unit', 'spare', 'swatch'))
DARK = (.030, .020, .014)
LONG = {'maid', 'market', 'goodwife', 'lady', 'daughter', 'islander', 'girl', 'boy', 'kalinago'}
FINE = .00012  # metres to a cell when looking for the edge


def margin(P, T, ball, mid, R):
    """From in front: for each column across the eye, where the ball shows from and to, and how far forward the lid is there."""
    n = int(R * 2.2 / FINE); x0, y0 = mid[0] - R * 1.1, mid[1] - R * 1.1; depth = np.full((n, n), -9.); eye = np.zeros((n, n), bool)
    q = P[T]; near = (np.abs(q[..., 0].mean(1) - mid[0]) < R * 1.5) & (np.abs(q[..., 1].mean(1) - mid[1]) < R * 1.5) & (q[..., 2].max(1) > mid[2])
    for t, e in zip(q[near], ball[T][near].all(1)):
        a = (t[:, :2] - [x0, y0]) / FINE; lo, hi = np.maximum(np.floor(a.min(0)).astype(int), 0), np.minimum(np.ceil(a.max(0)).astype(int), n - 1)
        if (hi < lo).any(): continue
        X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); d = (a[1, 0] - a[0, 0]) * (a[2, 1] - a[0, 1]) - (a[2, 0] - a[0, 0]) * (a[1, 1] - a[0, 1])
        if abs(d) < 1e-9: continue
        u = ((X - a[0, 0]) * (a[2, 1] - a[0, 1]) - (a[2, 0] - a[0, 0]) * (Y - a[0, 1])) / d; v = ((a[1, 0] - a[0, 0]) * (Y - a[0, 1]) - (X - a[0, 0]) * (a[1, 1] - a[0, 1])) / d
        z = t[0, 2] + u * (t[1, 2] - t[0, 2]) + v * (t[2, 2] - t[0, 2]); win = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6) & (z > depth[Y, X]); depth[Y[win], X[win]] = z[win]; eye[Y[win], X[win]] = e
    row = int((mid[1] - y0) / FINE); rows = eye[row - 25:row + 10].sum(1); row += int(rows.argmax()) - 25; out = []
    for i in range(n):
        if not eye[row, i]: continue
        up = row + int(np.argmin(eye[row:, i])); low = row - int(np.argmin(eye[row::-1, i]))
        out.append((x0 + i * FINE, y0 + up * FINE, depth[min(up + 3, n - 1), i], y0 + low * FINE, depth[max(low - 3, 0), i]))
    return np.array(out)


def lashes(P, T, ball, mids, R, long, rng):
    """Ribbons along the lids: points, normals, triangles, and which point of the upper or lower edge each stands on."""
    V, M, F, root = [], [], [], []; at = 0
    def ribbon(rows, nrm, own):
        nonlocal at
        k = len(rows) // 2; V.extend(rows); M.extend([nrm] * len(rows)); root.extend([own] * len(rows)); F.extend([(at + a, at + b, at + c) for i in range(k - 1) for a, b, c in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))]); at += len(rows)
    lines = []
    for mid in mids:
        e = margin(P, T, ball, mid, R); x = e[:, 0]; a, b = np.percentile(x, 1), np.percentile(x, 99); half = (b - a) / 2; cx = (a + b) / 2; s = np.sign(mid[0]); t = (x - cx) / half * s  # -1 at the nose, 1 at the temple
        fit = [np.polyfit(t, e[:, c], d) for c, d in ((1, 5), (2, 4), (3, 5), (4, 4))]; at_ = lambda c, u: np.polyval(fit[c], u); place = lambda u, up: np.array([cx + u * half * s, at_(0 if up else 2, u), at_(1 if up else 3, u) + .0002]); lines.append((place, half, s))
        # The dark edge of the lid itself, thickest past the middle.
        rows = []; own = None
        for u in np.linspace(-.93, 1.0, 17): q = place(u, True); w = (.00050 if long else .00036) * (.35 + .65 * np.sin(np.clip((u + 1) / 2, 0, 1) * np.pi * .8 + .15)); rows += [q + [0, -w * .9, .0001], q + [0, w * .7, .0003]]
        ribbon(rows, np.array([0, .2, .98]), 'up')
        for up, n, reach in ((True, 52 if long else 44, .0088 if long else .0066),):  # lower lashes this fine read as specks
            for u in np.linspace(-.86, .97, n) + rng.normal(0, .012, n):
                q = place(u, up); L = reach * (.62 + .38 * np.sin(np.clip((u + 1.1) / 2, 0, 1) * np.pi * .85)) * rng.uniform(.82, 1.1); fan = s * (.12 + .62 * u + rng.normal(0, .10)); way = unit(np.array([fan, -.10 if up else -1.3, 1.0])); lift = np.array([fan * .5, .62 if up else -.2, -.1])
                across = unit(np.cross(way, [0, 1, 0])); w = .00012 if up else .00009; rows = []
                for k, thick in ((0, 1.), (.4, .85), (.75, .5), (1, .08)): c = q + way * L * k * (1 - .22 * k) + lift * L * .62 * k * k; rows += [c - across * w * thick, c + across * w * thick]
                ribbon(rows, unit(np.array([fan * .3, .75, .6])), 'up' if up else 'low')
    return np.array(V), np.array(M), np.array(F), np.array(root), lines


if __name__ == '__main__':
    out = Path(sys.argv[1]); only = set(sys.argv[2:]); faces = json.loads((out / 'faces.json').read_text()); shapes = np.frombuffer((out / 'faces.bin').read_bytes(), 'i1'); kin = np.frombuffer(gzip.decompress((out / 'kin.bin').read_bytes()), 'i1'); A, B, oa, ob = [], [], 0, 0
    for name, fc in faces['people'].items():
        g = Glb(out / f'{name}.glb'); mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0')); pr = mesh['primitives'][0]; at = pr['attributes']; n = fc['count']
        sh = shapes[fc['offset']:fc['offset'] + n * 16].reshape(4, n, 4); kn = kin[fc['kin']:fc['kin'] + n * 24].reshape(6, n, 4); far = kin[fc['kin'] + n * 24:fc['kin'] + n * 24 + fc['far'] * 4]
        if (not only or name in only) and not mesh.get('extras', {}).get('lashed'):
            data = {k: g.get(i) for k, i in at.items()}; tri = g.get(pr['indices']).reshape(-1, 3).astype(int); P = data['POSITION'].astype(float); assert len(P) == n, name; bare = fc['bare']
            arm = sh[1:, :, 3].T.astype(float) * (.03 / 127); arm[bare:] = 0; ball = np.abs(arm).sum(1) > .002; R = np.linalg.norm(arm[ball], axis=1).max(); mids = [np.median((P - arm)[ball & (P[:, 0] * s > 0)], 0) for s in (-1, 1)]
            pbr = g.j['materials'][pr['material']]['pbrMetallicRoughness']; mr = g.image(pbr['metallicRoughnessTexture']); img = g.image(pbr['baseColorTexture']); U = data['TEXCOORD_0']; kind = look(mr, U)[:, 0]
            V, M, F, root, lines = lashes(P, tri, ball, mids, R, name in LONG, np.random.default_rng(len(name) * 31 + n))
            # Every lash does what the lid beside it does; upper lids are what comes down in a blink.
            blink = sh[1, :, 1].astype(float); face = np.unique(tri[tri.max(1) < bare]); face = face[~ball[face] & (kind[face] > .9)]; C = np.zeros(len(V), int)
            ey = np.mean([m[1] for m in mids]); reach = np.min([np.linalg.norm(P[face] - m, axis=1) for m in mids], 0) < R * 1.45; lid = face[reach]
            for w, ok in (('up', (blink[lid] < .45 * blink[lid].min()) & (P[lid, 1] > ey - .001)), ('low', P[lid, 1] < ey)):
                i = root == w; C[i] = lid[ok][cKDTree(P[lid[ok]]).query(V[i])[1]]
            # One lash, one lid point: it must not be pulled apart. Ribbons after the first of each eye are eight points long.
            j = 0
            while j < len(V):
                k = 34 if (j == 0 or j == len(V) // 2) else 8
                if k == 8: C[j:j + 8] = C[j]
                j += k
            # Lashes are dark on everybody. They get a scrap of the atlas to themselves.
            l1 = next(m for m in g.j['meshes'] if m['name'].startswith('lod1'))['primitives'][0]; U1, T1 = g.get(l1['attributes']['TEXCOORD_0']), g.get(l1['indices']).reshape(-1, 3).astype(int)
            dark = spare(np.concatenate([U, U1]), np.concatenate([tri, T1 + n]))[0]; swatch(img, mr, dark, DARK, .95); half = mr.shape[0] // 64; x, y = (dark * 64).astype(int) * half; mr[y:y + half, x:x + half, 0] = .5; g.paint(pbr['metallicRoughnessTexture'], mr, 95)
            # The rim of the lid is painted as pale as the cheek and shines like a thread. Redden and darken it.
            h, w = img.shape[:2]; ft = tri[(tri.max(1) < bare)]; mid3 = P[ft].mean(1); ft = ft[~ball[ft].any(1) & np.any([np.linalg.norm(mid3 - m, axis=1) < R * 1.5 for m in mids], 0)]
            rng = np.random.default_rng(3); a = P[ft]; area = np.linalg.norm(np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]), axis=1); f = rng.choice(len(ft), 260000, p=area / area.sum()); b = rng.dirichlet((1, 1, 1), len(f)); s = np.einsum('ij,ijk->ik', b, a[f]); uv = np.einsum('ij,ijk->ik', b, U[ft[f]])
            edge = [np.array([place(u, up) for place, _, _ in lines for u in np.linspace(-1, 1, 90)]) for up in (True, False)]; du, dl = (cKDTree(e).query(s)[0] for e in edge); k = np.maximum(.55 * np.clip(1 - du / .0022, 0, 1), .62 * np.clip(1 - dl / .0017, 0, 1))
            i = (uv[:, 1] % 1 * h).astype(int) * w + (uv[:, 0] % 1 * w).astype(int); most = np.zeros(h * w); np.maximum.at(most, i, k); hit = most > .02; flat = img.reshape(-1, 4); flat[hit, :3] *= 1 - most[hit, None] * np.array([.62, .80, .82]); g.paint(pbr['baseColorTexture'], img)
            new = {'POSITION': V.astype('f4'), 'NORMAL': M.astype('f4'), 'TEXCOORD_0': np.repeat(dark[None], len(V), 0).astype('f4')}
            for key, i in at.items(): g.put(i, np.concatenate([data[key], new.get(key, data[key][C])]))
            g.put(pr['indices'], np.concatenate([tri, F + n]).reshape(-1, 1)); mesh['extras'] = {**mesh.get('extras', {}), 'lashed': 1}; g.save(out / f'{name}.glb')
            more = sh[:, C].copy(); more[1:, :, 3] = 0; sh = np.concatenate([sh, more], 1); add = kn[:, C].copy(); add[0, :, 3] = 0; kn = np.concatenate([kn, add], 1)
            print(name, 'lashes', len(V) // 8, 'opening mm', [round(float(x[1]) * 2000, 1) for x in lines], 'blink mm', round(float(sh[1, n:, 1].min()) * 50 / 127, 1), 'vertices', len(P) + len(V))
        fc.update(offset=oa, count=sh.shape[1], kin=ob); A.append(sh.tobytes()); B.append(kn.tobytes() + far.tobytes()); oa += len(A[-1]); ob += len(B[-1])
    (out / 'faces.bin').write_bytes(b''.join(A)); (out / 'kin.bin').write_bytes(gzip.compress(b''.join(B), 9, mtime=0)); (out / 'faces.json').write_text(json.dumps(faces, indent=1))
