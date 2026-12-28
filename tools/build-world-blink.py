#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Brings the upper lid down to meet the lower, and lays the lashes along the join.

  uv run --script tools/build-world-blink.py public/assets/world/people

build-world-lashes.py gave each lash the movement of the nearest point of skin, so the corners of a shut lid
dived as far as its middle and the line broke up. The lid itself overshot the lower one in a coarse zigzag
and left the eye showing at the corners. Here the closed place of each point is worked out: the lid's edge on
the lower edge, clear of the ball, and each lash just before it, drooping as it comes. Only faces.bin changes.
"""
import json, sys
from pathlib import Path
import numpy as np

src = Path(__file__).with_name('build-world-lashes.py'); L = {'__name__': 'lashes', '__file__': str(src)}; exec(compile(src.read_text(), 'lashes', 'exec'), L)


def front(q, x, y):
    """How far forward the surface of triangles `q` stands at x, y; or None."""
    a, b, c = q[:, 0], q[:, 1], q[:, 2]; d = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1]); d = np.where(np.abs(d) < 1e-12, 1e9, d)
    u = ((x - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (y - a[:, 1])) / d; v = ((b[:, 0] - a[:, 0]) * (y - a[:, 1]) - (x - a[:, 0]) * (b[:, 1] - a[:, 1])) / d; ok = (u >= 0) & (v >= 0) & (u + v <= 1)
    return float((a[:, 2] + u * (b[:, 2] - a[:, 2]) + v * (c[:, 2] - a[:, 2]))[ok].max()) if ok.any() else None


def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


out = Path(sys.argv[1]); faces = json.loads((out / 'faces.json').read_text()); shapes = np.frombuffer((out / 'faces.bin').read_bytes(), 'i1').copy(); unit = faces['range'] / 127
for name, fc in faces['people'].items():
    g = L['Glb'](out / f'{name}.glb'); mesh = next(m for m in g.j['meshes'] if m['name'].startswith('lod0')); pr = mesh['primitives'][0]; n = fc['count']; bare = fc['bare']
    P = g.get(pr['attributes']['POSITION']).astype(float); T = g.get(pr['indices']).reshape(-1, 3).astype(int); sh = shapes[fc['offset']:fc['offset'] + n * 16].reshape(4, n, 4)
    each = 34 + 8 * (52 if name in L['LONG'] else 44); first = n - mesh['extras']['lips'] - 2 * each
    arm = sh[1:, :, 3].T.astype(float) * (.03 / 127); arm[bare:] = 0; ball = np.abs(arm).sum(1) > .002; R = np.linalg.norm(arm[ball], axis=1).max(); worst = 0
    skin = T[(T.max(1) < bare)]
    for e, s in enumerate((-1, 1)):
        mid = np.median((P - arm)[ball & (P[:, 0] * s > 0)], 0); m = L['margin'](P, T, ball, mid, R); x = m[:, 0]; a, b = np.percentile(x, 1), np.percentile(x, 99); mx, half = (a + b) / 2, (b - a) / 2; t = (x - mx) / half
        up, low = np.polyfit(t, m[:, 1], 5), np.polyfit(t, m[:, 3], 5)
        i = np.flatnonzero((np.arange(n) < bare) & ~ball & (sh[1, :, 1] * unit < -.0008) & (np.linalg.norm(P - mid, axis=1) < R * 1.7)); u = (P[i, 0] - mx) / half; c = np.clip(u, -1, 1); lo = np.minimum(np.polyval(low, c), np.polyval(up, c)); h = np.maximum(0, P[i, 1] - np.polyval(up, c))
        was = P[i] + sh[1, i, :3] * unit; edge = 1 - smooth(.0008, .0030, h); y = np.maximum(was[:, 1], lo + .3 * h) * (1 - edge) + (lo + .2 * h) * edge; new = was.copy(); new[:, 1] = np.minimum(y, P[i, 1])
        d2 = R * R - (new[:, 0] - mid[0]) ** 2 - (new[:, 1] - mid[1]) ** 2; on = np.where(d2 > 0, mid[2] + np.sqrt(np.maximum(d2, 0)) + .0009, was[:, 2]); new[:, 2] = np.maximum(was[:, 2], on) * (1 - edge) + on * edge  # over the ball, not through it, and its edge lying on it
        k = (1 - smooth(1.02, 1.25, np.abs(u)))[:, None]; sh[1, i, :3] = np.clip(np.round((was + (new - was) * k - P[i]) / unit), -127, 127)
        shut = P + sh[1, :, :3] * unit; q = shut[skin]; q = q[(np.linalg.norm(q.mean(1) - mid, axis=1) < R * 2) & (q[..., 2].max(1) > mid[2])]
        U = np.linspace(-1, 1, 41); X = mx + U * half; Y = np.minimum(np.polyval(low, U), np.polyval(up, U)); Z = np.array([front(q, *p) or np.nan for p in zip(X, Y)]); ok = ~np.isnan(Z); Z = np.interp(U, U[ok], Z[ok]); Z = np.maximum(Z, np.convolve(np.pad(Z, 2, 'edge'), np.ones(5) / 5, 'valid'))
        at = first + e * each; groups = [np.arange(at + k, at + k + 2) for k in range(0, 34, 2)] + [np.arange(at + k, at + k + 8) for k in range(34, each, 8)]
        for i in groups:
            root = P[i[:2]].mean(0); u = np.clip((root[0] - mx) / half, -1, 1); y = np.interp(u, U, Y); z = np.interp(u, U, Z) + .0007; move = np.tile([0., min(0, y - root[1]), z - root[2]], (len(i), 1))
            if len(i) == 8: k = np.repeat([0, .4, .75, 1], 2); tip = P[i[6:]].mean(0) - root; move[:, 1] -= k * k * (max(0, tip[1]) + .22 * np.linalg.norm(tip))
            sh[1, i, :3] = np.clip(np.round(move / unit), -127, 127); worst = max(worst, float(np.abs(move[:, 1]).max()))
    print(name, 'furthest mm', round(worst * 1000, 1))
(out / 'faces.bin').write_bytes(shapes.tobytes())
