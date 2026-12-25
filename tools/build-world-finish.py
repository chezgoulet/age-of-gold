#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""The last touches to a face: eyebrows combed along the arch, lips without a rim, no scraps on the cheek, caps with a cuff.

  uv run --script tools/build-world-finish.py public/assets/world/people [name ...]

Runs last, after build-world-lips.py. build-world-hair.py gave each brow some two hundred single
hairs, five times too thick and on end. The same ribbons are laid again, close to the skin and swept
towards the temple, and marked as locks, which the shader combs into four strands each; no point is
added. The face's chart (<name>.skin.webp) is darkened a little beneath them. Four of the cast
have no such ribbons, and keep their painted brows. The sheet the lips are made of (build-world-lips.py) lies over the old skin, and
its outer edge drew a broken line above the mouth: that edge is tucked under. The dark lining
of the Kalinago's eye sockets lay a hair above the cheek, and is set back.
Whoever is done is marked (extras.finish).
"""
import gzip, io, json, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

hair = {'__name__': 'hair', '__file__': __file__}; exec(compile(Path(__file__).with_name('build-world-hair.py').read_text().rsplit('main()', 1)[0], 'hair', 'exec'), hair)  # borrow its tools without a haircut
Glb, look, unit, scatter = (hair[k] for k in ('Glb', 'look', 'unit', 'scatter'))
TUCK = .00055  # metres
ALONG = np.array([0, .34, .68, 1.]); TURN = 1.75
FAINT = {'maid', 'market', 'goodwife', 'lady', 'daughter', 'islander', 'girl', 'boy'}


def ribbons(P, U, tri, bare, locks):
    """The brow hairs: eight points in a row that share one spot of paint, after the points of the body and the locks."""
    first = {tuple(t) for t in tri[tri.min(1) >= bare]}; at = locks; out = []
    while at + 8 <= len(P) and (at, at + 1, at + 3) in first and (at + 4, at + 5, at + 7) in first and (at + 6, at + 7, at + 9) not in first and np.ptp(U[at:at + 8], 0).max() < 1e-6: out.append(at); at += 8
    return np.array(out, int)


def cuff(P, N, tri, tag, bare):
    """Soft caps: the cloth bulged out over its own hem. Makes the hem a folded cuff that stands just clear of the cloth all round."""
    own = np.flatnonzero((tag[bare:] == 1)) + bare; run = np.split(own, np.flatnonzero(np.diff(own) > 1) + 1); run = [r for r in run if len(r) == 390]
    if not run: return False
    i = run[0].reshape(65, 6); q = P[i].astype(float); cz = (q[..., 2].min() + q[..., 2].max()) / 2; base = q[:, 1, 1] + .006
    T = tri[(tag[tri] == 1).all(1) & ~np.isin(tri, run[0]).any(1)]; f, b = scatter(P, T, .0012, np.random.default_rng(5)); s = np.einsum('ij,ijk->ik', b, P[T[f]]); at = np.arctan2(s[:, 0], s[:, 2] - cz); far = np.hypot(s[:, 0], s[:, 2] - cz); turn = np.arctan2(q[:, 2, 0], q[:, 2, 2] - cz); R0 = np.hypot(q[:, 2, 0], q[:, 2, 2] - cz)
    wrap = lambda a: (a + np.pi) % (2 * np.pi) - np.pi
    def cloth(h):  # how far out the cloth comes at this height above the rim, smooth round the head
        out = np.array([max([R0[k] - .003, *far[(np.abs(wrap(at - turn[k])) < .07) & (np.abs(s[:, 1] - base[k] - h) < .0035)]]) for k in range(64)]); wide = np.max([np.roll(out, d) for d in (-1, 0, 1)], 0)
        return np.append(*(lambda v: (v, v[:1]))(sum(np.roll(wide, d) * w for d, w in ((-2, .1), (-1, .22), (0, .36), (1, .22), (2, .1)))))
    for j, h, clear in ((1, -.006, 0.), (2, -.0025, .0030), (3, .0060, .0042), (4, .0145, .0034), (5, .0175, -.0025)):
        r = cloth(max(h, .001)) + clear if j > 1 else np.hypot(q[:, 1, 0], q[:, 1, 2] - cz); q[:, j] = np.stack([np.sin(turn) * r, base + h, cz + np.cos(turn) * r], 1)
    out = np.stack([np.sin(turn), 0 * turn, np.cos(turn)], 1)
    P[i] = q; N[i] = np.stack([unit(out * a + np.array([0, u, 0])) for a, u in ((-1, 0), (.2, -1), (.9, -.45), (1, .05), (.8, .6), (.3, 1))], 1); return True


if __name__ == '__main__':
    out = Path(sys.argv[1]); only = set(sys.argv[2:]); faces = json.loads((out / 'faces.json').read_text()); shapes = np.frombuffer((out / 'faces.bin').read_bytes(), 'i1').copy(); kin = np.frombuffer(gzip.decompress((out / 'kin.bin').read_bytes()), 'i1').copy()
    for name, fc in faces['people'].items():
        g = Glb(out / f'{name}.glb'); mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0')); pr = mesh['primitives'][0]; at = pr['attributes']; n = fc['count']; sh = shapes[fc['offset']:fc['offset'] + n * 16].reshape(4, n, 4); kn = kin[fc['kin']:fc['kin'] + n * 24].reshape(6, n, 4)
        if (only and name not in only) or mesh.get('extras', {}).get('finish'): continue
        P, N, U = (g.get(at[k]).copy() for k in ('POSITION', 'NORMAL', 'TEXCOORD_0')); tri = g.get(pr['indices']).reshape(-1, 3).astype(int); bare = fc['bare']; lock = np.flatnonzero(sh[1, bare:, 3] >= 94)
        eye = fc['eyes']; count = mesh['extras'].get('lips', 0)
        if count:  # rows from the inside of the lip outwards, thirteen for the upper lip and thirteen for the lower
            wide = count // 26; i = np.arange(count).reshape(26, wide) + n - count; edge = np.zeros((26, wide), bool); edge[[12, 25]] = True; edge[4:13, [0, -1]] = edge[17:, [0, -1]] = True; e = i[edge]; P[e] -= N[e] * TUCK
        if name == 'kalinago':
            ref = g.j['materials'][pr['material']]['pbrMetallicRoughness']; c = P[tri].mean(1) - eye; low = (np.abs(np.abs(c[:, 0]) - .031) < .016) & (c[:, 1] < -.0065) & (c[:, 1] > -.022) & (c[:, 2] > .004) & (look(g.image(ref['metallicRoughnessTexture']), U[tri].mean(1))[:, 0] > .9); dark = look(g.image(ref['baseColorTexture']), U[tri].mean(1))[:, 0] < .47
            back = np.setdiff1d(tri[low & dark], tri[~(low & dark)]); P[back, 2] -= .004; print(name, 'socket points set back', len(back))
        cuffed = cuff(P, N, tri, kn[0, :, 3], bare)
        own = ribbons(P, U, tri, bare, bare + (lock.max() + 1 if len(lock) else 0))
        if len(own) < 60: g.put(at['POSITION'], P); mesh['extras'] = {**mesh.get('extras', {}), 'finish': 1}; g.put(at['NORMAL'], N); g.save(out / f'{name}.glb'); print(name, 'has no brow hairs', len(own)); continue
        mr = g.image(g.j['materials'][pr['material']]['pbrMetallicRoughness']['metallicRoughnessTexture']); T = tri[(kn[0, tri, 3] == 0).all(1)]; c = P[T].mean(1); T = T[(np.abs(c[:, 0]) < .075) & (np.abs(c[:, 1] - eye[1] - .02) < .035) & (N[T][..., 2].mean(1) > 0) & (look(mr, U[T].mean(1))[:, 0] > .9)]
        rng = np.random.default_rng(n); f, b = scatter(P, T, .0004, rng); s, m = np.einsum('ij,ijk->ik', b, P[T[f]]), unit(np.einsum('ij,ijk->ik', b, N[T[f]])); skin = cKDTree(s)
        def lie(q): _, i = skin.query(q, k=6); a, k = s[i].mean(1), unit(m[i].mean(1)); return q - k * ((q - a) * k).sum(1, keepdims=True), k
        root, _ = lie((P[own] + P[own + 1]) / 2); r = len(own); side = np.sign(root[:, 0]); x = np.abs(root[:, 0]); arch = np.polyfit(x, root[:, 1], 2); off = root[:, 1] - np.polyval(arch, x); a, z = np.percentile(x, (1, 99)); u = np.clip((x - a) / (z - a), 0, 1); deep = np.percentile(np.abs(off), 92)
        slim = .66 if name in FAINT else .86; root[:, 1] += .0030 * np.clip(1 - u / .38, 0, 1) - off * (1 - slim * (.62 + .38 * np.clip(u / .22, 0, 1))); root, _ = lie(root)  # the inner end sat low, which is a scowl
        # Up and out at the nose, along the arch in the middle, down at the tail; those above lean down on those below.
        slope = 2 * arch[0] * x + arch[1]; rise = slope + 1.0 * (1 - u) ** 2.6 + .12 - .42 * np.clip(off / deep, -1, 1) + rng.normal(0, .11, r); q = root - np.stack([side * .0014, .0014 * rise, 0 * x], 1); L = rng.uniform(.0062, .0098, r) * (1 - .34 * u ** 2) * (.72 + .28 * np.clip(u / .15, 0, 1)); wide = rng.uniform(.00030, .00046, r) * (1 - .35 * u) * (.80 if name in FAINT else 1)
        for k, t in enumerate(ALONG):
            on, nn = lie(q); up = .00034 + .00060 * np.sin(np.pi * min(1, t * .85 + .08)); way = np.stack([side, rise * (1 - .35 * t), 0 * x], 1); way = unit(way - nn * (way * nn).sum(1, keepdims=True)); across = unit(np.cross(way, nn)); w = (wide * (.75, 1, .85, .35)[k])[:, None]
            P[own + 2 * k], P[own + 2 * k + 1] = on + nn * up - across * w, on + nn * up + across * w; N[own + 2 * k] = N[own + 2 * k + 1] = nn; q = on + way * (L * .34)[:, None]
            for e in (0, 1): i = own + 2 * k + e; sh[1, i, 3], sh[2, i, 3], sh[3, i, 3] = 94 + np.arange(r) * 13 % 34, (e * 2 - 1) * 127, round(t * 127)
        # Faces differ and move point by point; a ribbon goes with the spot of skin under its middle, all of one piece.
        _, i = skin.query((P[own + 2] + P[own + 5]) / 2); foot, share = T[f[i]], b[i]
        for A in (sh, kn):
            v = np.einsum('ij,kijc->kic', share, A[:, foot, :3].astype(float)).round()
            for k in range(8): A[:, own + k, :3] = v
        paint = look(g.image(g.j['materials'][pr['material']]['pbrMetallicRoughness']['baseColorTexture']), U[own])[:, :3]; usual = np.argsort(np.abs(paint - np.median(paint, 0)).sum(1))[:r // 3]  # stray paint makes a stray hair
        for k in range(8): U[own + k] = U[own[usual[np.arange(r) % len(usual)]]]
        # The skin beneath: a shadow where the hairs stand thick, gone before their tips.
        path = out / f'{name}.skin.webp'; im = np.asarray(Image.open(path).convert('RGB')).astype(float); h, w = im.shape[:2]; axis, low, tall = fc['chart'][:3]; yy, xx = np.mgrid[:h, :w]; turn = (xx / w * 2 - 1) * TURN; Y = low + (1 - yy / h) * tall
        thr = np.arctan2(root[:, 0], root[:, 2] - axis); d, i = cKDTree(np.stack([thr * .1, root[:, 1]], 1)).query(np.stack([turn * .1, Y], -1).reshape(-1, 2), k=5); near = np.exp(-(d / .0021) ** 2).mean(1).reshape(h, w); im[..., 0] *= 1 - (.20 if name in FAINT else .30) * near
        Image.fromarray(im.round().clip(0, 255).astype('u1')).save(path, quality=90, method=6, use_sharp_yuv=True)
        g.put(at['POSITION'], P); g.put(at['NORMAL'], N); g.put(at['TEXCOORD_0'], U); mesh['extras'] = {**mesh.get('extras', {}), 'finish': 1}; g.save(out / f'{name}.glb'); print(name, r, 'ribbons', 'arch mm', round((np.polyval(arch, (a + z) / 2) - eye[1]) * 1000, 1), 'deep', round(deep * 1000, 1), 'cuffed' * cuffed)
    (out / 'faces.bin').write_bytes(shapes.tobytes()); (out / 'kin.bin').write_bytes(gzip.compress(kin.tobytes(), 9, mtime=0))
