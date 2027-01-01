#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Gives the cast lips that meet.

  uv run --script tools/build-world-lips.py public/assets/world/people [name ...]

Runs after build-world-lashes.py. The mouths were cut open along a dozen coarse triangles, which never quite closed.
This reads the skin round the mouth from in front, as heights and colours, and lays a fine
sheet in its place: two rounded lips that share one line, part when the jaw drops, and stay joined beyond the corners.
Whoever is done is marked (extras.lips) and left alone.
"""
import gzip, json, sys
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter, gaussian_filter1d, median_filter, map_coordinates, distance_transform_edt
from PIL import Image, ImageDraw
from scipy.spatial import cKDTree

hair = {'__name__': 'hair', '__file__': __file__}; exec(compile(Path(__file__).with_name('build-world-hair.py').read_text().rsplit('main()', 1)[0], 'hair', 'exec'), hair)
Glb, look, unit = hair['Glb'], hair['look'], hair['unit']
CELL, WIDE, UP, DOWN = .0003, .046, .024, .030
ease = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))


def raster(P, T, y0):
    """The frontmost triangle in every cell of a window on the mouth, and where in it."""
    w, h = int(2 * WIDE / CELL), int((UP + DOWN) / CELL); org = np.array([-WIDE, y0 - DOWN]); depth = np.full((h, w), -9.); tri = np.full((h, w), -1); bary = np.zeros((h, w, 3))
    for i, t in enumerate(P[T]):
        a = (t[:, :2] - org) / CELL; lo, hi = np.maximum(np.ceil(a.min(0)).astype(int), 0), np.minimum(np.floor(a.max(0)).astype(int), [w - 1, h - 1])
        if (hi < lo).any(): continue
        d = (a[1, 0] - a[0, 0]) * (a[2, 1] - a[0, 1]) - (a[2, 0] - a[0, 0]) * (a[1, 1] - a[0, 1])
        if abs(d) < 1e-9: continue
        X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); u = ((X - a[0, 0]) * (a[2, 1] - a[0, 1]) - (a[2, 0] - a[0, 0]) * (Y - a[0, 1])) / d; v = ((a[1, 0] - a[0, 0]) * (Y - a[0, 1]) - (X - a[0, 0]) * (a[1, 1] - a[0, 1])) / d
        z = t[0, 2] + u * (t[1, 2] - t[0, 2]) + v * (t[2, 2] - t[0, 2]); k = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6) & (z > depth[Y, X]); y, x = Y[k], X[k]; depth[y, x] = z[k]; tri[y, x] = i; bary[y, x] = np.stack([1 - u - v, u, v], -1)[k]
    return org, depth, tri, bary


def remake(P, N, U, T, img, mr, skin, shell, bone, jaw, moves, y0):
    """`moves` is every other shape laid side by side. Returns the sheet and which old triangles it replaces."""
    front = T[skin]; org, depth, tri, bary = raster(P, front, y0); hole = tri < 0
    if hole.any(): j = distance_transform_edt(hole, return_indices=True)[1]; depth, tri, bary = depth[tuple(j)], tri[tuple(j)], bary[tuple(j)]
    field = lambda A: np.einsum('hwk,hwkc->hwc', bary, A[front[tri]].astype(float)); at = lambda F, x, y: np.stack([map_coordinates(F[..., c], [(y - org[1]) / CELL, (x - org[0]) / CELL], order=1, mode='nearest') for c in range(F.shape[-1])], -1)
    fall = field(-jaw[:, 1:2]); h, w = depth.shape; xs = org[0] + np.arange(w) * CELL; ys = org[1] + np.arange(h) * CELL; J = np.percentile(fall, 97)
    # The line between the lips: where the skin that falls with the jaw begins.
    col = np.abs(xs) < .034; seam = np.full(w, np.nan); gap = np.zeros(w); band = np.abs(ys - y0) < .012
    for i in np.flatnonzero(col):
        f = fall[band, i, 0]; step = f[:-10] - f[10:]; k = int(step.argmax()); gap[i] = step[k]; seam[i] = ys[band][k + 5]
    ok = gap > .30 * J; run = np.flatnonzero(ok); half = (np.percentile(np.abs(xs[run][xs[run] < 0]), 97) + np.percentile(xs[run][xs[run] > 0], 97)) / 2; ok &= np.abs(xs) < half
    half = min(half, .0275)
    def even(k): b, a = np.polyfit((xs[k] / half) ** 2, seam[k], 1); return np.polynomial.Polynomial([a, 0, np.clip(b, -.0010, .0030) / half ** 2])  # a plain bow, the same on both sides, that never droops far
    fit = even(ok); err = np.abs(fit(xs) - seam); ok &= err < np.nanpercentile(err[ok], 80); fit = even(ok)
    slope = fit.deriv(); line = lambda x: np.where(np.abs(x) <= half, fit(np.clip(x, -half, half)), fit(np.sign(x) * half) + slope(np.sign(x) * half) * .012 * np.tanh((np.abs(x) - half) * np.sign(x) / .012))
    # The sheet: columns crowd at the corners, rows crowd at the line.
    a = np.linspace(-1, 1, 33); inner = half * np.sin(a * np.pi / 2) * .5 + half * a * .5; far = half + np.array([.0012, .003, .0055, .0085, .012]); X = np.concatenate([-far[::-1], inner, far]); n = len(X); R = np.array([0, .0003, .0007, .0013, .0021, .0031, .0043, .0058, .0076, .0097]); u = np.abs(X) / half
    part = np.sqrt(np.maximum(0, 1 - np.minimum(u, 1) ** 2.4)); y_ = line(X); smooth = lambda A, s=1.6: gaussian_filter1d(A, s, axis=0, mode='nearest')
    normal, jawf, mv = field(N), field(jaw), field(moves); soft = gaussian_filter(depth, 2.2); V, M, W, K, Q, F = [], [], [], [], [], []; count = 0
    keep = .0024 * part ** .5 + 1e-5  # nearer the line than this the old surface is torn, and is not believed
    bite = np.array([(lambda b: bone[b][:, 2].max() if b.any() else -1.)((np.abs(bone[:, 0] - x) < .0022) & (np.abs(bone[:, 1] - y) < .0095)) for x, y in zip(X, y_)]); bite = np.where(bite < 0, -1., gaussian_filter1d(np.where(bite < 0, 0, bite), .6)); clear = lambda z, by: np.maximum(z, bite + by)
    tall = lambda y, s: np.max([at(soft[..., None], X, y + s * d)[:, 0] - k for d, k in ((0, 0), (.0011, .0003), (.0024, .0010))], 0)  # a gape is not a dent
    def still(s):  # how the lip itself goes with the jaw: the upper hardly, the lower wholly
        q = np.stack([at(jawf, X, y_ + s * d * part) for d in (.003, .0045, .006, .0075, .009)]); k = (q[..., 1] * s).argmax(0); return q[k, np.arange(n)]
    edge = {s: (lambda y: dict(z=smooth(clear(tall(y, s), .0022)[:, None]), j=smooth(still(s), 2.2), m=smooth(at(mv, X, y), 2.2)))(y_ + s * keep) for s in (1, -1)}
    both = {k: (edge[1][k] + edge[-1][k]) / 2 for k in 'zjm'}; zline = np.maximum(both['z'] - .0014 * (part ** .5)[:, None], bite[:, None] + .0008); inside = ease(part * 1.8); flat = at(depth[..., None], X, y_)[:, 0]; zline = zline * inside[:, None] + (flat * (1 - inside))[:, None]
    for s in (1, -1):
        rows = []
        # Inside of the lip, only seen when it parts.
        for back, rise in ((.0058, .0030), (.0034, .0014), (.0013, .0003)):
            rows.append((np.stack([X, y_ + s * rise * part, zline[:, 0] - back * part], 1), 0., None))
        for r in R:
            t = ease(r / .0052); y = y_ + s * r; raw = at(depth[..., None], X, y)[:, 0]; raw = np.where(part > 0, np.maximum(raw, edge[s]['z'][:, 0] - .0016) * (1 - t) + raw * t, raw)
            plump = .0056 * part ** .5 + 1e-5; top = smooth(np.maximum(at(soft[..., None], X, y_ + s * plump)[:, 0], np.maximum(edge[s]['z'][:, 0] - .0004, bite + .0014))[:, None])[:, 0]; k = np.clip(r / plump, 0, 1); curve = zline[:, 0] + (top - zline[:, 0]) * np.sqrt(np.maximum(0, 1 - (1 - k) ** 2)); trust = ease((r - keep) / .0012)
            z = np.where(r < plump, np.maximum(curve, raw * trust + curve * (1 - trust)), np.maximum(raw, bite + .0010)); z = z * inside + at(depth[..., None], X, y)[:, 0] * (1 - inside); rows.append((np.stack([X, y, z], 1), t, y_ + s * np.maximum(r, keep)))
        grid = np.stack([q for q, _, _ in rows]); grid[3:-2, :, 2] = gaussian_filter(grid[3:, :, 2], (.6, .7), mode='nearest')[:-2]; rows = [(q, t, y) for q, (_, t, y) in zip(grid, rows)]  # rows x columns x 3
        tan = np.gradient(grid, axis=1); up = np.gradient(grid, axis=0) * s; nn = unit(np.cross(tan, up)); nn = unit(gaussian_filter1d(nn, 1.0, axis=1, mode='nearest')); nn[:4] = unit(nn[4][None] * [1, 0, .5] + [0, -.55, .3]); nn[4] = unit(nn[4] * [1, .6, 1] + [0, -.15, 0])  # the fold sees no sky
        jline = both['j'] + (edge[s]['j'] - both['j']) * part[:, None]
        for i, (q, t, y) in enumerate(rows):
            yy = y if y is not None else y_ + s * keep; own = ease((yy - y_) * s / .0097 * 1.6 - .5)[:, None] if y is not None else 0; outer = max(0, (i - len(rows) + 4) / 3) if y is not None else 0; brim = np.maximum(outer, ease((u - .96) / .10))[:, None]
            nrm = unit(nn[i] * (1 - brim) + at(normal, X, yy) * brim); V.append(q); M.append(nrm); W.append(np.stack([X, s * (R[i - 3] if i > 2 else 0) * np.ones(n)], 1)); jr = at(jawf, X, yy); jr = jline * (1 - ease((np.abs(yy - y_) - .0055) / .004))[:, None] + jr * ease((np.abs(yy - y_) - .0055) / .004)[:, None] if part.max() > 0 else jr; jr = jr * part[:, None] ** .3 + at(jawf, X, yy) * (1 - part[:, None] ** .3); K.append(jline * (1 - t) + jr * t); Q.append(both['m'] * (1 - t) + at(mv, X, yy) * t)
        m = len(rows); i = (np.arange(m - 1)[:, None] * n + np.arange(n - 1)[None]).ravel() + count; f = np.concatenate([np.stack([i, i + 1, i + n + 1], 1), np.stack([i, i + n + 1, i + n], 1)]); F.append(f); count += m * n
    V, M, W, K, Q, F = (np.concatenate(k) for k in (V, M, W, K, Q, F)); face = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); size = np.linalg.norm(face, axis=1); F, face = F[size > 1e-10], face[size > 1e-10]
    top, low = np.arange(n) + 3 * n, np.arange(n) + (len(rows) + 3) * n; V[top] = V[low] = (V[top] + V[low]) / 2; Q[top] = Q[low] = (Q[top] + Q[low]) / 2  # one line, not two
    out_ = np.flatnonzero(u >= 1)
    for r in range(3): V[r * n + out_] = V[top[out_]]; V[(len(rows) + r) * n + out_] = V[top[out_]]
    like = P[front]; wind = np.sign(np.median((np.cross(like[:, 1] - like[:, 0], like[:, 2] - like[:, 0]) * N[front].mean(1)).sum(1))); flip = (np.where(F.max(1) < len(rows) * n, 1, -1) * wind * np.sign(np.median(face[F.max(1) < len(rows) * n][:, 2]))) < 0; F[flip] = F[flip][:, ::-1]  # the whole upper sheet faces one way, the lower was laid the other
    p = P[T]; dy = p[..., 1] - line(p[..., 0]); gone = skin & (np.abs(p[..., 0]) < X[-1] - .0006).all(1) & (np.abs(dy) < R[-1] - .0006).all(1) & (p[..., 2] > zline.min() - .02).all(1)
    gone |= shell & (np.abs(p[..., 0]) < half + .002).any(1) & (np.abs(dy) < .0036).any(1) & (p[..., 2] > .05).all(1)
    # Scraps of the old skin left behind the new lips would show in an open mouth.
    c = p.mean(1); gone |= (skin | shell) & (np.abs(c[:, 0]) < half) & (np.abs(c[:, 1] - line(c[:, 0])) < .0080) & (c[:, 2] > .05) & (c[:, 2] < at(soft[..., None], c[:, 0], c[:, 1])[:, 0] - .0022)
    # What was painted there, cell by cell, with the torn middle and stray scraps filled from round about.
    gx, gy = np.meshgrid(np.linspace(-X[-1], X[-1], 256), np.linspace(-R[-1], R[-1], 80)); py, px = np.clip(np.round((gy + line(gx) - org[1]) / CELL).astype(int), 0, h - 1), np.clip(np.round((gx - org[0]) / CELL).astype(int), 0, w - 1)
    uv = np.einsum('hwk,hwkc->hwc', bary[py, px], U[front[tri[py, px]]]); old = look(img, uv.reshape(-1, 2)).reshape(*gx.shape, 4); rub = look(mr, uv.reshape(-1, 2)).reshape(*gx.shape, 4)
    torn = np.abs(gy) < np.interp(np.abs(gx), X[n // 2:], keep[n // 2:]) * .9; usual = np.stack([median_filter(old[..., c], (13, 21), mode='nearest') for c in range(3)], -1); good = (old[..., 3] > .97) & ~torn & (np.abs(old[..., :3] - usual).max(-1) < .09)
    def fill(A, s0): k = good.astype(float); return gaussian_filter(A * k[..., None], (*s0, 0), mode='nearest') / np.maximum(gaussian_filter(k, s0, mode='nearest'), 1e-6)[..., None], gaussian_filter(k, s0, mode='nearest')[..., None]
    def mend(A): wide, _ = fill(A, (9, 14)); fine, sure = fill(A, (1.6, 2.2)); sure = np.clip(sure * 2.5, 0, 1); return fine * sure + wide * (1 - sure)
    skinny, rub = mend(old[..., :3]), mend(rub[..., :3]); fold = np.exp(-(gy / .0006) ** 2) * np.interp(np.abs(gx), [0, half * .9, half * 1.08], [1, .9, 0]); skinny = skinny * (1 - fold[..., None] * [.50, .62, .62]); W = (W / [X[-1], R[-1]] + 1) / 2
    return V, M, W, F, K, Q, gone, skinny, rub, dict(half=half, line=float(line(np.array(0.))), J=J, lost=float(1 - good[~torn].mean()), miss=float(np.nanmedian(np.abs(fit(xs) - seam)[ok])))


GRID = 512


def room(meshes):
    """The largest free rectangle that suits a mouth, in 512ths of the atlas: x, y, width, height; and whether it stands on end."""
    im = Image.new('L', (GRID, GRID)); d = ImageDraw.Draw(im)
    for U, T, dots in meshes:
        for t in U[T] % 1 * GRID: d.polygon([tuple(p) for p in t], fill=1, outline=1)
        for q in np.unique((U[dots] % 1 * 64).astype(int), axis=0): d.rectangle([*(q * 8), *(q * 8 + 7)], fill=1)
    I = np.pad((np.array(im) == 0).astype(int).cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    for w in range(96, 39, -4):
        for a, b in ((w, w // 3), (w // 3, w)):
            y, x = np.nonzero(I[b:, a:] - I[:-b, a:] - I[b:, :-a] + I[:-b, :-a] == a * b)
            if len(y): return (int(x[0]), int(y[0]), a, b), a < b, w
    raise SystemExit('no room in the atlas for a mouth')


if __name__ == '__main__':
    out = Path(sys.argv[1]); only = set(sys.argv[2:]); faces = json.loads((out / 'faces.json').read_text()); shapes = np.frombuffer((out / 'faces.bin').read_bytes(), 'i1'); kin = np.frombuffer(gzip.decompress((out / 'kin.bin').read_bytes()), 'i1'); A, B, oa, ob = [], [], 0, 0
    for name, fc in faces['people'].items():
        g = Glb(out / f'{name}.glb'); mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0')); pr = mesh['primitives'][0]; at = pr['attributes']; n = fc['count']
        sh = shapes[fc['offset']:fc['offset'] + n * 16].reshape(4, n, 4); kn = kin[fc['kin']:fc['kin'] + n * 24].reshape(6, n, 4); far = kin[fc['kin'] + n * 24:fc['kin'] + n * 24 + fc['far'] * 4]
        if (not only or name in only) and not mesh.get('extras', {}).get('lips'):
            data = {k: g.get(i) for k, i in at.items()}; T = g.get(pr['indices']).reshape(-1, 3).astype(int); P, U = data['POSITION'].astype(float), data['TEXCOORD_0'].astype(float); pbr = g.j['materials'][pr['material']]['pbrMetallicRoughness']; mr, img = g.image(pbr['metallicRoughnessTexture']), g.image(pbr['baseColorTexture'])
            _, inv, cnt = np.unique(U.round(6), axis=0, return_inverse=True, return_counts=True); swatch = cnt[inv.ravel()] > 20; y0 = fc['chart'][3]
            c = P[T].mean(1); skin = ~swatch[T].any(1) & (look(mr, U[T].mean(1))[:, 0] > .9) & (np.abs(c[:, 0]) < WIDE + .01) & (c[:, 1] > y0 - DOWN - .01) & (c[:, 1] < y0 + UP + .01) & (c[:, 2] > .03); thin = (look(img, U[T].mean(1))[:, 3] < .5) | (kn[0, :, 3][T] != 0).any(1);  # hats and beards are marked in the first row of kin
            shell = skin & thin; skin &= ~thin
            bone = P[np.unique(T[swatch[T].all(1) & (np.abs(c[:, 1] - y0) < .02) & (np.abs(c[:, 0]) < .03) & (c[:, 2] > .05)])]
            moves = np.concatenate([sh[1:, :, :3].transpose(1, 0, 2).reshape(n, 9), kn[:, :, :3].transpose(1, 0, 2).reshape(n, 18)], 1).astype(float)
            V, M, W, F, K, Q, gone, skinny, rub, say = remake(P, data['NORMAL'].astype(float), U, T, img, mr, skin, shell, bone, sh[0, :, :3].astype(float), moves, y0)
            # A corner of the atlas for the mouth alone.
            spot, turned, size = room([(U, T[~gone], swatch)] + [(lambda u, t: (u, t, np.zeros(len(u), bool)))(g.get(q['attributes']['TEXCOORD_0']).astype(float), g.get(q['indices']).reshape(-1, 3).astype(int)) for m in g.j['meshes'] if m is not mesh for q in m['primitives']])
            flat = np.empty(skinny.shape); flat[:] = (.5, .5, 1); ref = g.j['materials'][pr['material']]
            for tex, pic, src in ((pbr['baseColorTexture'], img, skinny), (pbr['metallicRoughnessTexture'], mr, np.dstack([np.maximum(rub[..., 0], .94), rub[..., 1:]])), (ref['normalTexture'], g.image(ref['normalTexture']), flat)):
                src = src.transpose(1, 0, 2) if turned else src; k = pic.shape[0]; x, y, a, b = (int(round(v * k / GRID)) for v in spot); edge_ = max(2, round(k / GRID)); u, v = np.meshgrid(np.clip((np.arange(a) + .5 - edge_) / (a - 2 * edge_), 0, 1), np.clip((np.arange(b) + .5 - edge_) / (b - 2 * edge_), 0, 1))
                pic[y:y + b, x:x + a] = 1; pic[y:y + b, x:x + a, :3] = np.stack([map_coordinates(src[..., c], [v * (src.shape[0] - 1), u * (src.shape[1] - 1)], order=1) for c in range(3)], -1); g.paint(tex, pic, 95)
            e = max(2, round(img.shape[0] / GRID)) / img.shape[0]; W = W[:, ::-1] if turned else W; W = np.array(spot[:2]) / GRID + e + W * (np.array(spot[2:]) / GRID - 2 * e)
            old = np.unique(T[skin]); C = old[cKDTree(P[old]).query(V)[1]]; new = {'POSITION': V.astype('f4'), 'NORMAL': M.astype('f4'), 'TEXCOORD_0': W.astype('f4')}
            for key, i in at.items(): g.put(i, np.concatenate([data[key], new.get(key, data[key][C])]))
            g.put(pr['indices'], np.concatenate([F + n, T[~gone]]).reshape(-1, 1));
            mesh['extras'] = {**mesh.get('extras', {}), 'lips': len(V)}; g.save(out / f'{name}.glb')
            q = lambda x: np.clip(np.round(x), -127, 127).astype('i1'); more = sh[:, C].copy(); more[1:, :, 3] = 0; more[0, :, :3] = q(K); more[1:, :, :3] = q(Q[:, :9]).reshape(-1, 3, 3).transpose(1, 0, 2); add = kn[:, C].copy(); add[0, :, 3] = 0; add[:, :, :3] = q(Q[:, 9:]).reshape(-1, 6, 3).transpose(1, 0, 2)
            sh = np.concatenate([sh, more], 1); kn = np.concatenate([kn, add], 1); print(name, 'half %.1f mm' % (say['half'] * 1000), 'line %.4f teeth %.4f' % (say['line'], y0), 'off %.2f mm' % (say['miss'] * 1000), 'jaw', round(say['J']), 'mended %.0f%%' % (100 * say['lost']), 'patch', size, 'gone', int(gone.sum()), 'vertices', len(P) + len(V))
        fc.update(offset=oa, count=sh.shape[1], kin=ob); A.append(sh.tobytes()); B.append(kn.tobytes() + far.tobytes()); oa += len(A[-1]); ob += len(B[-1])
    (out / 'faces.bin').write_bytes(b''.join(A)); (out / 'kin.bin').write_bytes(gzip.compress(b''.join(B), 9, mtime=0)); (out / 'faces.json').write_text(json.dumps(faces, indent=1))
