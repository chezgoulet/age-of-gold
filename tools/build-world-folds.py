#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Puts folds in the cast's clothes: gathered at elbow, armpit, waist and knee, and hanging in long pleats from skirts and coat tails.

  uv run --script tools/build-world-folds.py public/assets/world/people [name ...]

Runs last, after build-world-tailor.py. Only the relief and colour pictures in each glb change, so faces.bin and kin.bin stay as they are.
The fold is a height worked out from where each texel lies on the standing figure, arms out; its slope is added to the relief, and its
hollows are darkened a little. Marked by extras.folds; to redo, start again from the commit before.
"""
import sys
from pathlib import Path
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter

def borrow(name, cut=None):
    f = Path(__file__).with_name(name); src = f.read_text(); ns = {'__name__': 'lib', '__file__': str(f)}; exec(compile(src.rsplit(cut, 1)[0] if cut else src, name, 'exec'), ns); return ns
Glb = borrow('build-world-hair.py', 'main()')['Glb']
TAU = 2 * np.pi
near = lambda d, w: np.exp(-(d / w) ** 2)
ease = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))


def crease(phase):
    """Cloth folds are narrow ridges with broad hollows between them, not waves."""
    s = .5 + .5 * np.sin(phase); return s ** 1.8


def height(P, J, k, seed):
    """Metres the cloth stands up at P, on a figure k times the common size."""
    x, y, z = P[:, 0], P[:, 1], P[:, 2]; r = np.random.default_rng(seed); o = r.uniform(0, TAU, 12); side = np.sign(x); ax = np.abs(x)
    wob = lambda f, i: np.sin(x * f + o[i] + 1.7 * np.sin(z * f * .7 + o[i + 1])) + np.sin(y * f * .9 + o[i + 2] + 1.3 * np.sin(x * f * .6 + o[i + 3]))
    shoulder, elbow, wrist, waist, knee = (J[n] for n in ('upperarm_l', 'lowerarm_l', 'hand_l', 'spine_01', 'calf_l')); hip = J['thigh_l']
    arm = ease((ax - abs(shoulder[0]) * .92) / (.05 * k)) * (y > waist[1] + .12 * k); round_ = np.arctan2(z - elbow[2], y - elbow[1])
    along = ax / k; gather = .30 + 1.0 * near(ax - abs(elbow[0]), .07 * k) + .75 * near(ax - abs(shoulder[0]) - .03 * k, .06 * k) + .45 * near(ax - abs(wrist[0]) + .06 * k, .05 * k)
    sleeve = .0036 * gather * (crease(along * TAU / .046 + 1.5 * np.sin(round_ + o[0] + side) + 1.1 * wob(9, 0)) + .5 * crease(along * TAU / .027 - 2.1 * np.sin(round_ + o[1] - side) + wob(13, 4)))
    up = (y - waist[1]) / k; body = .0030 * ((.25 + 1.0 * near(up - .02, .07)) * crease(up * TAU / .050 + 1.8 * np.sin(x / k * 9 + o[2]) + 1.0 * wob(8, 2)) + .55 * near(up - .27, .12) * crease((ax * 1.1 + up * .9) * TAU / .062 + wob(7, 5)))
    turn = np.arctan2(x, -z); fall = ease((waist[1] + .02 * k - y) / (.32 * k)); pleat = (.0024 + .0052 * fall) * (crease(turn * 11 + 1.2 * wob(5, 3) * .6) + .45 * crease(turn * 19 + o[6] + wob(6, 6) * .7))
    down = (hip[1] - y) / k; bend = (hip[1] - knee[1]) / k; one = np.arctan2(ax - abs(hip[0]), z); leg = .0034 * (.25 + .9 * near(down - bend + .03, .08) + .7 * near(down - .02, .07)) * crease(down * TAU / .050 + 1.6 * np.sin(one + o[7] + side) + 1.0 * wob(8, 7))
    return arm, sleeve, body, pleat, leg, ease((waist[1] - .01 * k - y) / (.05 * k))


def texels(U, T, h, w):
    """Which triangle covers each texel, and where in it."""
    owner = np.full((h, w), -1); bary = np.zeros((h, w, 3), 'f4'); q = U[T] % 1.0000001 * [w, h] - .5
    for i, t in enumerate(q):
        (x0, y0), (x1, y1) = np.floor(t.min(0)).astype(int), np.ceil(t.max(0)).astype(int) + 1; x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w), min(y1, h)
        d = (t[1, 0] - t[0, 0]) * (t[2, 1] - t[0, 1]) - (t[2, 0] - t[0, 0]) * (t[1, 1] - t[0, 1])
        if abs(d) < 1e-9 or x1 <= x0 or y1 <= y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); b = ((X - t[0, 0]) * (t[2, 1] - t[0, 1]) - (t[2, 0] - t[0, 0]) * (Y - t[0, 1])) / d; c = ((t[1, 0] - t[0, 0]) * (Y - t[0, 1]) - (X - t[0, 0]) * (t[1, 1] - t[0, 1])) / d
        hit = (b > -.02) & (c > -.02) & (b + c < 1.02); owner[Y[hit], X[hit]] = i; bary[Y[hit], X[hit]] = np.stack([1 - b - c, b, c], -1)[hit]
    return owner, bary


def fold(name, g):
    mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0')); ex = mesh.get('extras', {})
    if ex.get('folds'): return None
    p = mesh['primitives'][0]; a = p['attributes']; P = g.get(a['POSITION']).astype(float); U = g.get(a['TEXCOORD_0']).astype(float); T = g.get(p['indices']).ravel().astype(int).reshape(-1, 3)
    skin = g.j['skins'][0]; names = [g.j['nodes'][i]['name'] for i in skin['joints']]; bind = g.get(skin['inverseBindMatrices']); J = {n: np.linalg.inv(bind[i].reshape(4, 4))[3, :3] for i, n in enumerate(names)}; k = J['neck_01'][1] / 1.47
    Wt, Jt = g.get(a['WEIGHTS_0']).astype(float), g.get(a['JOINTS_0']).astype(int); head = (Wt * np.isin(Jt, [names.index(n) for n in ('Head', 'neck_01')])).sum(1) / Wt.sum(1); foot = (Wt * np.isin(Jt, [i for i, n in enumerate(names) if n.startswith(('foot', 'ball'))])).sum(1) / Wt.sum(1)
    mat = g.j['materials'][0]; pbr = mat['pbrMetallicRoughness']; im, mr, nm = g.image(pbr['baseColorTexture']), g.image(pbr['metallicRoughnessTexture']), g.image(mat['normalTexture']); H, W = nm.shape[:2]
    own, b = texels(U, T, H, W); y, x = np.nonzero(own >= 0); t = own[y, x]; bb = b[y, x]; pos = np.einsum('ij,ijk->ik', bb, P[T[t]]); sure = 1 - np.einsum('ij,ij->i', bb, np.maximum(head, foot)[T[t]])
    # Cloth only: not skin, hair, leather or metal.
    fit = lambda im, blur: gaussian_filter(im, blur) if blur else im
    what = fit(mr[..., 0], 1.2)[(y * mr.shape[0] // H), (x * mr.shape[1] // W)]; cloth = ease((.36 - what) / .10) * ease((sure - .55) / .3)
    # A gown or a coat hangs from the waist; breeches do not.
    E = P[T]; e1, e2 = E[:, 1] - E[:, 0], E[:, 2] - E[:, 0]; q = U[T]; d1, d2 = q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]; det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]; det = np.where(np.abs(det) < 1e-12, 1e-12, det)
    du, dv = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) / det[:, None], (e2 * d1[:, :1] - e1 * d2[:, :1]) / det[:, None]
    away = np.hypot(np.abs(pos[:, 0]) - abs(J['thigh_l'][0]), pos[:, 2] - J['thigh_l'][2]); hang = ease((away - .105 * k) / (.03 * k)) * (pos[:, 1] < J['spine_01'][1] + .03 * k); seed = sum(map(ord, name))
    def rise(at):
        arm, sleeve, body, pleat, leg, low = height(at, J, k, seed); return arm * sleeve + (1 - arm) * ((1 - low) * body + low * (hang * pleat + (1 - hang) * leg))
    step = .0022 * k; slope = []
    for D in (du, dv):
        n = np.linalg.norm(D[t], axis=1, keepdims=True); way = D[t] / np.maximum(n, 1e-9); slope.append((rise(pos + way * step) - rise(pos - way * step)) / (2 * step) * cloth)
    N = nm[y, x, :3] * 2 - 1; N[:, 0] -= slope[0] * N[:, 2]; N[:, 1] += slope[1] * N[:, 2]; N /= np.linalg.norm(N, axis=1, keepdims=True); nm[y, x, :3] = N * .5 + .5
    lift = rise(pos); shade = np.zeros((H, W)); shade[y, x] = np.clip(lift / .0055, 0, 1) * cloth; mask = np.zeros((H, W)); mask[y, x] = cloth
    gap, (gy, gx) = distance_transform_edt(own < 0, return_indices=True); rim = (gap > 0) & (gap < 4); nm[rim] = nm[gy[rim], gx[rim]]; shade[rim] = shade[gy[rim], gx[rim]]; mask[rim] = mask[gy[rim], gx[rim]]
    h, w = im.shape[:2]; yy, xx = np.meshgrid(np.arange(h) * H // h, np.arange(w) * W // w, indexing='ij'); m = mask[yy, xx]; im[..., :3] *= (1 + m * (.30 * shade[yy, xx] - .17))[..., None]; im = im.clip(0, 1)
    g.paint(mat['normalTexture'], nm); g.paint(pbr['baseColorTexture'], im); mesh['extras'] = {**ex, 'folds': 1}; return round(float((cloth > .5).mean()), 2), round(float(np.abs(slope[0]).mean()), 3), nm.shape, im.shape


if __name__ == '__main__':
    root = Path(sys.argv[1])
    for name in sys.argv[2:] or sorted(f.stem for f in root.glob('*.glb')):
        g = Glb(root / f'{name}.glb'); done = fold(name, g)
        if done: g.save(root / f'{name}.glb')
        print(name, 'cloth, mean slope, sizes:', done or 'already done', flush=True)
