#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Dresses the governor's hair in a queue: takes away the stiff flat locks he was modelled with and gives him the merchant's combed hair.

  uv run --script tools/build-world-queue.py public/assets/world/people

Runs last, after build-world-finish.py. The merchant is only read. His hair, sheet and ribbons alike, is fitted to
the governor's skull by comparing the two heads direction by direction from the middle, and keeps his own shape rows and bones.
Paint: one spot of the governor's own hair for the sheet (the shader combs it), and one for each ribbon.
The old locks had left their shadows baked into the cheeks and neck; the skin there takes its light and shade from the merchant's.
Marked by extras.queue; to redo, start from `git show 1b2080a:<file>` for governor.glb, faces.bin, kin.bin and faces.json.
"""
import gzip, json, sys
from pathlib import Path
import numpy as np
from scipy.ndimage import distance_transform_edt
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

hair = {'__name__': 'hair', '__file__': __file__}; exec(compile(Path(__file__).with_name('build-world-hair.py').read_text().rsplit('main()', 1)[0], 'hair', 'exec'), hair)
Glb, look, unit, scatter = (hair[k] for k in ('Glb', 'look', 'unit', 'scatter'))
WHO, FROM = 'governor', 'merchant'
MID = np.array([0, .035, -.085])  # the middle of the skull, seen from between the eyes


def person(root, name, faces, shapes, kin):
    fc = faces['people'][name]; n = fc['count']; g = Glb(root / f'{name}.glb'); out = {'fc': fc, 'g': g, 'sh': shapes[fc['offset']:fc['offset'] + n * 16].reshape(4, n, 4), 'kn': kin[fc['kin']:fc['kin'] + n * 24].reshape(6, n, 4), 'far': kin[fc['kin'] + n * 24:fc['kin'] + n * 24 + fc['far'] * 4].reshape(-1, 4), 'eye': np.array(fc['eyes'])}
    for k in (0, 1):
        mesh = next(m for m in g.j['meshes'] if m['name'].startswith(f'lod{k}')); pr = mesh['primitives'][0]; out[k] = {'mesh': mesh, 'pr': pr, 'data': {a: g.get(i) for a, i in pr['attributes'].items()}, 'tri': g.get(pr['indices']).reshape(-1, 3).astype(int)}
    pbr = g.j['materials'][out[0]['pr']['material']]['pbrMetallicRoughness']; out.update(pbr=pbr, img=g.image(pbr['baseColorTexture']), mr=g.image(pbr['metallicRoughnessTexture'])); return out


def kinds(p, k): U, T = p[k]['data']['TEXCOORD_0'], p[k]['tri']; return np.median([look(p['mr'], U[T].mean(1) * .5 + U[T][:, i] * .5)[:, 0] for i in range(3)] + [look(p['mr'], U[T].mean(1))[:, 0]] * 2, 0)


def pieces(P, T):
    """Which loose shell each triangle belongs to."""
    w = np.unique(np.round(P * 1e5).astype(int), axis=0, return_inverse=True)[1].reshape(-1); n = w.max() + 1; return connected_components(coo_matrix((np.ones(len(T) * 2), (w[T[:, :2].ravel()], w[T[:, 1:].ravel()])), (n, n)), directed=False)[1][w[T[:, 0]]]


def skull(p, gap=.0012):
    """Points on the bare head as directions from its middle and distances. No ears: they are not the skull."""
    P, T = p[0]['data']['POSITION'].astype(float) - p['eye'] - MID, p[0]['tri']; c = P[T].mean(1); ok = (kinds(p, 0) > .9) & (p['kn'][0, T, 3] == 0).all(1) & (c[:, 1] > -.13); f, b = scatter(P, T[ok], gap, np.random.default_rng(2)); s = np.einsum('ij,ijk->ik', b, P[T[ok][f]]); s = s[look(p['img'], np.einsum('ij,ijk->ik', b, p[0]['data']['TEXCOORD_0'].astype(float)[T[ok][f]]))[:, 3] > .42]
    s = s[~((np.abs(s[:, 0]) > .070) & (np.abs(s[:, 1] + .045) < .042) & (np.abs(s[:, 2]) < .038))]; return unit(s), np.linalg.norm(s, axis=1)


def girth(way, far, want, k, spread):
    """Distance to the skull in the wanted directions, smoothed over `spread` radians."""
    d, i = cKDTree(way).query(want, k=k); w = np.exp(-(d / spread) ** 2) + 1e-12; return (w * far[i]).sum(1) / w.sum(1), d[:, 0]


root = Path(sys.argv[1]); faces = json.loads((root / 'faces.json').read_text()); shapes = np.frombuffer((root / 'faces.bin').read_bytes(), 'i1'); kin = np.frombuffer(gzip.decompress((root / 'kin.bin').read_bytes()), 'i1')
him, donor = (person(root, n, faces, shapes, kin) for n in (WHO, FROM)); assert not him[0]['mesh'].get('extras', {}).get('queue'), 'already done: start from the files before it'
bones = [[p['g'].j['nodes'][i]['name'] for i in p['g'].j['skins'][0]['joints']] for p in (him, donor)]; assert bones[0] == bones[1], 'different bones'

# How much larger or smaller his skull is, all round; where the donor's is cut away beneath a hat, the nearest known ring speaks for it.
hw, hr = skull(him); dw, dr = skull(donor); i = np.random.default_rng(4).choice(len(dw), 6000, replace=False); a, near = girth(hw, hr, dw[i], 24, .06); known = near < .05; more = a[known] - dr[i][known]; more = np.clip(more, *np.percentile(more, (3, 97))); print('skull differs by mm', (np.percentile(more, (5, 50, 95)) * 1000).round(1))
grow = lambda way: girth(dw[i][known], more, way, 200, .22)[0]

new = {}
for k in (0, 1):
    D, T = donor[k]['data'], donor[k]['tri']; tag = donor['kn'][0, :, 3] if k == 0 else donor['far'][:, 3]; c = D['POSITION'][T].mean(1) - donor['eye']; kd = kinds(donor, k); brow = (np.abs(c[:, 0]) < .062) & (c[:, 1] < .045) & (c[:, 2] > -.03)
    take = ~((np.abs(c[:, 0]) > .055) & (c[:, 1] < -.075)) & (np.abs(kd - .5) < .13) & np.isin(tag[T], (0, 2)).all(1) & ~brow & (c[:, 1] > -.36) & (c[:, 1] < .2)
    if k == 0:  # ribbons of ten points come whole or not at all
        n0 = donor['fc']['bare']; loose = donor['sh'][1, :, 3] >= 94; loose[:n0] = False; lone = loose[T].all(1); own = (T[:, 0] - n0) // 10; whole = np.bincount(own[lone & take], minlength=own.max() + 1) == 8; take &= ~lone | whole[own.clip(0)]
    use, F = np.unique(T[take], return_inverse=True); F = F.reshape(-1, 3); q = D['POSITION'][use].astype(float) - donor['eye'] - MID; far = np.linalg.norm(q, axis=1); way = q / far[:, None]; q = way * (far + grow(way))[:, None]
    # Nothing under his skin.
    lie, off = girth(hw, hr, way, 12, .025); r = np.linalg.norm(q, axis=1); low = (r < lie + .0014) & (r > lie - .012) & (off < .03); q[low] = way[low] * (lie + .0014)[low, None]; print('lod', k, 'triangles', int(take.sum()), 'points', len(use), 'lifted clear', int(low.sum()))
    # Paint: a spot well inside a patch of his own hair, the same in both maps and at every size of the picture.
    im, mr = him['img'], him['mr']; h, w = im.shape[:2]; rub = mr[np.arange(h)[:, None] * mr.shape[0] // h, np.arange(w)[None] * mr.shape[1] // w, 0]; deep = distance_transform_edt((np.abs(rub - .5) < .06) & (im[..., 3] > .97)); spots = np.argwhere(deep > min(7, deep.max() * .7)); lum = im[spots[:, 0], spots[:, 1], :3].mean(1); at = lambda s: (s[..., ::-1] + .5) / (w, h); mid = spots[np.abs(lum - np.percentile(lum, 60)).argmin()]
    W = np.repeat(at(mid)[None], len(use), 0); some = spots[(lum > np.percentile(lum, 45)) & (lum < np.percentile(lum, 85))]
    if k == 0:
        ribbon = np.flatnonzero(donor['sh'][1, use, 3] >= 94); mark = np.stack([donor['sh'][1, use, 3][ribbon]], 1); start = np.r_[True, (np.diff(use[ribbon]) != 1) | (np.diff(mark[:, 0]) != 0)]; W[ribbon] = at(some[np.random.default_rng(6).integers(0, len(some), start.sum())])[np.cumsum(start) - 1]; print('ribbons', int(start.sum()), 'colour', im[tuple(mid)][:3].round(2), 'deep', deep.max())
    new[k] = dict(hue=im[tuple(mid)][:3], use=use, F=F, V=q + MID + him['eye'], W=W)

# The skin where the old locks threw their shade.
def skin(p, gap):
    P, U, T = p[0]['data']['POSITION'].astype(float) - p['eye'], p[0]['data']['TEXCOORD_0'].astype(float), p[0]['tri']; c = P[T].mean(1); T = T[(kinds(p, 0) > .9) & (p['kn'][0, T, 3] == 0).all(1) & (c[:, 1] > -.17)]; f, b = scatter(P, T, gap, np.random.default_rng(3)); s, uv = np.einsum('ij,ijk->ik', b, P[T[f]]), np.einsum('ij,ijk->ik', b, U[T[f]]); c = look(p['img'], uv); ok = c[:, 3] > .97; return s[ok], uv[ok], c[ok][:, :3] ** 2.2
def soft(s, c, want, spread, k=40): d, i = cKDTree(s).query(want, k=k, workers=-1); w = np.exp(-(d / spread) ** 2) + 1e-9; return np.einsum('ij,ijk->ik', w, c[i]) / w.sum(1, keepdims=True)
s, uv, col = skin(him, .00045); ds, _, dc = skin(donor, .0012); few = np.random.default_rng(5).permutation(len(s))[:len(s) // 4]
dq = ds - MID; dl = np.linalg.norm(dq, axis=1); ds = dq / dl[:, None] * (dl + grow(dq / dl[:, None]))[:, None] + MID  # his skin on this skull
cheek = lambda s, c: np.median(c[(np.abs(np.abs(s[:, 0]) - .035) < .012) & (np.abs(s[:, 1] + .035) < .010) & (s[:, 2] > -.02)], 0)
want = soft(ds, dc, s, .004) / cheek(ds, dc) * cheek(s, col); have = soft(s[few], col[few], s, .0022); ease = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))
side = ease((np.abs(s[:, 0]) - .042 + .012 * ease((-.045 - s[:, 1]) / .02)) / .012); under = ease((-.092 - s[:, 1]) / .012) ; back = ease((-.045 - s[:, 2]) / .02); share = np.maximum.reduce([side, under, back])
gain = 1 + (np.clip(want / np.maximum(have, 1e-3), .5, 8) - 1) * share[:, None]
left = col * gain; thin = soft(s, left, s, .0010, 14); dark = np.clip((.92 - (thin / np.maximum(want, 1e-3)).mean(1)) / .10, 0, 1) * share; gain *= 1 + (want / np.maximum(thin, 1e-3) - 1).clip(0, 4) * dark[:, None]  # narrow lines where a lock touched
# Under the new hair the scalp takes its colour, so that a gap between two locks shows hair.
N0 = new[0]; f, b = scatter(N0['V'], N0['F'], .0012, np.random.default_rng(7)); lid = np.einsum('ij,ijk->ik', b, N0['V'][N0['F'][f]]) - him['eye']; d = cKDTree(lid).query(s, distance_upper_bound=.012, workers=-1)[0]; root_ = np.clip(1 - (d - .0022) / .0028, 0, 1)[:, None] * .9
im = him['img']; h, w = im.shape[:2]; tint = (N0['hue'] ** 2.2) * .8; j = (uv[:, 1] % 1 * h).astype(int) * w + (uv[:, 0] % 1 * w).astype(int); n = np.maximum(np.bincount(j, minlength=h * w), 0); over = lambda v: (np.bincount(j, v, minlength=h * w) / np.maximum(n, 1)).reshape(h, w)
G = np.stack([over(gain[:, c]) for c in range(3)] + [over(root_[:, 0])], -1); gap, (y, x) = distance_transform_edt(n.reshape(h, w) == 0, return_indices=True); G = G[y, x]; hit = gap < 3; lin = im[..., :3] ** 2.2 * G[..., :3]; lin = lin * (1 - G[..., 3:]) + tint * G[..., 3:]; im[hit, :3] = lin[hit].clip(0, 1) ** (1 / 2.2); print('skin relit', int(hit.sum()), 'texels')

# The scalp is set back wherever hair lies all round it, or its flat facets come up through the hair at the temples.
D = him[0]['data']; P = D['POSITION'].astype(float) - him['eye']; T = him[0]['tri'][kinds(him, 0) > .9]; body = np.unique(T); body = body[(him['kn'][0, body, 3] == 0) & (body < him['fc']['count'])]; q = P[body]; i = cKDTree(lid).query_ball_point(q, .011, workers=-1); cover = np.array([len(x) > 60 and np.linalg.norm(lid[x].mean(0) - v) < .0045 for x, v in zip(i, q)])
D['POSITION'] = D['POSITION'].copy(); D['POSITION'][body[cover]] -= (unit(q[cover] - MID) * .0045).astype('f4'); print('scalp points set back', int(cover.sum()))
for k in (0, 1):
    D, T = him[k]['data'], him[k]['tri']; P = D['POSITION']; c = P[T].mean(1) - him['eye']; kd = kinds(him, k); hairy = (np.abs(kd - .5) < .13); high = c[:, 1] > -.36; shell = pieces(P, T); size = np.bincount(shell, minlength=shell.max() + 1); part = np.bincount(shell, hairy & high, minlength=len(size)) / np.maximum(size, 1)
    brow = (np.abs(c[:, 0]) < .062) & (np.abs(c[:, 1] - .015) < .035) & (c[:, 2] > -.03) if k == 0 else np.zeros(len(T), bool); drop = high & (hairy | ((part[shell] > .25) & (size[shell] < 500))) & ~(brow & (T >= him['fc']['bare']).all(1)); print('lod', k, 'old hair dropped', int(drop.sum()), 'of', len(T))
    N = new[k]; use = N['use']; src = donor[k]['data']; g = him['g']; base = him['fc']['bare'] if k == 0 else len(P); T = np.where(T >= base, T + len(use), T)  # with the loose hair, as on everybody else: lashes and lips must stay at the end
    for a, i in him[k]['pr']['attributes'].items(): g.put(i, np.concatenate([D[a][:base], {'POSITION': N['V'], 'TEXCOORD_0': N['W']}.get(a, src[a][use]).astype(D[a].dtype), D[a][base:]]))
    g.put(him[k]['pr']['indices'], np.concatenate([T[~drop], N['F'] + base]).reshape(-1, 1)); assert len(P) + len(use) < 65536
him['g'].paint(him['pbr']['baseColorTexture'], im); him[0]['mesh']['extras'] = {**him[0]['mesh'].get('extras', {}), 'queue': 1}; him['g'].save(root / f'{WHO}.glb')
add = donor['kn'][:, new[0]['use']].copy(); add[0, :, 3] = 0; at = him['fc']['bare']; him['sh'], him['kn'] = (np.concatenate([a[:, :at], b, a[:, at:]], 1) for a, b in ((him['sh'], donor['sh'][:, new[0]['use']]), (him['kn'], add))); far = donor['far'][new[1]['use']].copy(); far[:, 3] = 0; him['far'] = np.concatenate([him['far'], far])
A, B, oa, ob = [], [], 0, 0
for name, fc in faces['people'].items():
    n = fc['count']; sh, kn, far = (him['sh'], him['kn'], him['far']) if name == WHO else (shapes[fc['offset']:fc['offset'] + n * 16], kin[fc['kin']:fc['kin'] + n * 24], kin[fc['kin'] + n * 24:fc['kin'] + n * 24 + fc['far'] * 4])
    if name == WHO: fc.update(count=sh.shape[1], far=len(far))
    fc.update(offset=oa, kin=ob); A.append(sh.tobytes()); B.append(kn.tobytes() + far.tobytes()); oa += len(A[-1]); ob += len(B[-1])
(root / 'faces.bin').write_bytes(b''.join(A)); (root / 'kin.bin').write_bytes(gzip.compress(b''.join(B), 9, mtime=0)); (root / 'faces.json').write_text(json.dumps(faces, indent=1))
