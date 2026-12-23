#!/usr/bin/env python3
"""Bake sixteen lit smoke billows into public/assets/world/smoke.webp.

Usage: python tools/build-smoke.py <out.webp>   (numpy, pillow)
Each cell is a small volume of turbulent density, lit from above with
self-shadowing and seen from the side; colour is light, alpha is cover.
"""
import sys
import numpy as np
from PIL import Image

N, CELL, rng = 128, 256, np.random.default_rng(1680)
f = np.fft.fftfreq(N) * N; K = np.sqrt(f[:, None, None] ** 2 + f[None, :, None] ** 2 + (np.fft.rfftfreq(N) * N)[None, None, :] ** 2)


def turb(slope, lo):
    amp = np.where(K < lo, 0, np.maximum(K, 1) ** -slope); x = np.fft.irfftn(np.fft.rfftn(rng.normal(size=(N, N, N))) * amp, (N, N, N), axes=(0, 1, 2)); return x / x.std()


g = ((np.arange(N) + .5) / N * 2 - 1) * .74; Y, X, Z = np.meshgrid(-g, g, g, indexing='ij'); sheet = Image.new('RGBA', (CELL * 4, CELL * 4))
for c in range(16):
    big, fine = turb(2.5, 1.5), turb(2.0, 5); d = np.full((N, N, N), -9.)
    for _ in range(9):  # cauliflower: overlapping lobes, each roughened
        a, r = rng.uniform(0, 6.283), .34 * np.sqrt(rng.uniform()); cx, cy, cz = np.cos(a) * r, np.sin(a) * r * .85, rng.uniform(-.25, .25); R = rng.uniform(.26, .42)
        d = np.maximum(d, 1 - np.sqrt((X - cx) ** 2 + (Y - cy) ** 2 + (Z - cz) ** 2) / R)
    edge = 1 - np.clip((np.sqrt(X ** 2 + Y ** 2 + Z ** 2) - .56) / .17, 0, 1)
    rho = np.clip(d * 1.5 + big * .20 + fine * .15 - .06, 0, 1) ** 1.2 * edge * (.55 + .45 * np.clip(fine * .6 + .6, 0, 1.4)); s = 9. / N
    over = np.cumsum(rho, 0) - rho * .5; sun = np.exp(-over * s * 1.5); front = np.cumsum(rho, 2) - rho * .5; T = np.exp(-front * s * 2.2)
    a = 1 - np.exp(-rho.sum(2) * s * 1.0); w = T * rho; lit = (w * (.30 + .70 * sun)).sum(2) / np.maximum(w.sum(2), 1e-6)
    lit = np.clip((lit - .28) / .60, 0, 1) * .50 + .50; a = np.clip(a * 1.04 - .02, 0, 1); lum = np.where(a > .01, lit, .7)
    im = np.dstack([lum, lum, lum, a]); sheet.paste(Image.fromarray((np.clip(im, 0, 1) * 255).astype('u1'), 'RGBA').resize((CELL, CELL), Image.BICUBIC), ((c % 4) * CELL, (c // 4) * CELL))
sheet.save(sys.argv[1], quality=88, method=6, exact=True)
