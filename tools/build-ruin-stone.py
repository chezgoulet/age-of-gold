#!/usr/bin/env python3
"""Stone and carving for the four lost cities. Everything is drawn here: no scans.

  python3 tools/build-ruin-stone.py [OUTDIR]        (needs numpy and pillow)

For each city: <city>_a/_n.webp, a plain dressed face of its own stone that tiles over
two metres and has no joints in it, and <city>_carve_a/_n.webp, an atlas of what its
masons cut: two friezes that tile sideways (top quarter, second quarter) and two square
panels (bottom left, bottom right). Shapes are painted as heights; normals, the dark of
the hollows and the last of the paint all follow from them.
"""
import math, os, sys
from contextlib import contextmanager
import numpy as np
from PIL import Image, ImageDraw

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'world', 'ruins')
TAU = math.tau


def blur(a, s):
    """Gaussian that wraps, so whatever tiles goes on tiling."""
    if s <= 0: return a
    fy, fx = np.fft.fftfreq(a.shape[0])[:, None], np.fft.rfftfreq(a.shape[1])[None]
    return np.fft.irfft2(np.fft.rfft2(a) * np.exp(-2 * (math.pi * s) ** 2 * (fx * fx + fy * fy)), a.shape).astype(np.float32)


def noise(rng, shape, lo, hi, slope=1.0, stretch=(1, 1)):
    """Tiling noise with features between `lo` and `hi` pixels across, 0 mean, unit spread."""
    f = np.fft.rfft2(rng.standard_normal(shape)); fy, fx = np.fft.fftfreq(shape[0])[:, None] * stretch[0], np.fft.rfftfreq(shape[1])[None] * stretch[1]
    k = np.hypot(fx, fy); k[0, 0] = 1; f *= k ** -slope * np.exp(-(k * lo) ** 2) * (1 - np.exp(-(k * hi) ** 2)); f[0, 0] = 0
    a = np.fft.irfft2(f, shape); return (a / a.std()).astype(np.float32)


def pits(rng, n, count, r0, r1, power=2.5, squash=1.0):
    """Round hollows of every size, small ones commonest. 0..1."""
    im = Image.new('L', (n, n)); d = ImageDraw.Draw(im)
    for _ in range(count):
        x, y, r = rng.uniform(0, n), rng.uniform(0, n), r0 + (r1 - r0) * rng.uniform() ** power
        for ox in (-n, 0, n):
            for oy in (-n, 0, n):
                if -r < x + ox < n + r and -r < y + oy < n + r: d.ellipse([x + ox - r, y + oy - r * squash, x + ox + r, y + oy + r * squash], fill=255)
    return np.asarray(im, np.float32) / 255


def step(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def rgb(*c): return np.array(c, np.float32) / 255


def cracks(rng, n, count):
    im = Image.new('L', (n, n)); d = ImageDraw.Draw(im)
    for _ in range(count):
        x, y, a = rng.uniform(0, n), rng.uniform(0, n), rng.uniform(0, TAU); pts = [(x, y)]
        for _ in range(int(rng.integers(8, 34))): a += rng.normal(0, 0.45); x += math.cos(a) * 11; y += math.sin(a) * 11; pts.append((x, y))
        for ox in (-n, 0, n):
            for oy in (-n, 0, n): d.line([(px + ox, py + oy) for px, py in pts], fill=255, width=2)
    return np.asarray(im, np.float32) / 255


# ---- The four stones: height (1 is about a centimetre) and colour ----
def limestone(rng, n):
    big, mid, fine = noise(rng, (n, n), 30, 260), noise(rng, (n, n), 6, 60), noise(rng, (n, n), 1.2, 8, 0.4)
    hole = blur(pits(rng, n, 700, 1.5, 11, 4) * step(-0.4, 1.2, mid), 1.2); crack = blur(cracks(rng, n, 10), 0.8)
    h = big * 0.10 + mid * 0.10 + fine * 0.035 - hole * 0.6 - crack * 0.4
    c = rgb(178, 171, 150) * (1 + 0.07 * big[..., None] + 0.05 * mid[..., None] + 0.03 * fine[..., None])
    c = c + (rgb(150, 150, 138) - c) * (step(0.2, 1.6, noise(rng, (n, n), 20, 160)) * 0.6)[..., None]
    return h, c * (1 - 0.3 * hole - 0.4 * crack)[..., None]


def basalt(rng, n):
    big, mid, fine = noise(rng, (n, n), 30, 260), noise(rng, (n, n), 6, 60), noise(rng, (n, n), 1.2, 7, 0.4)
    hole = blur(pits(rng, n, 4200, 1.0, 6, 3.4, 0.85), 0.9); h = big * 0.09 + mid * 0.07 + fine * 0.06 - hole * 0.5
    ruddy = step(0.5, 1.9, noise(rng, (n, n), 24, 200)); c = rgb(74, 71, 70) + (rgb(104, 66, 54) - rgb(74, 71, 70)) * ruddy[..., None] * 0.6
    c = c * (1 + 0.09 * big[..., None] + 0.09 * mid[..., None] + 0.08 * fine[..., None]); return h, c * (1 - 0.34 * hole)[..., None]


def honey(rng, n):
    big, mid, fine = noise(rng, (n, n), 30, 260), noise(rng, (n, n), 6, 60), noise(rng, (n, n), 1.2, 8, 0.4)
    y, x = np.mgrid[0:n, 0:n]; bed = noise(rng, (n, n), 5, 90, 1.0, (1, 4)) # laid down in beds
    tool = np.sin(TAU * (x * 22 + y * 34) / n + mid * 0.5) * step(-0.3, 1.0, noise(rng, (n, n), 20, 180)) # the marks of the adze
    hole = blur(pits(rng, n, 260, 1.2, 5.5, 4) * step(-0.6, 0.8, mid), 1.1); crack = blur(cracks(rng, n, 5), 0.8)
    h = big * 0.09 + mid * 0.06 + bed * 0.03 + fine * 0.03 + tool * 0.05 - hole * 0.5 - crack * 0.4
    c = rgb(196, 160, 108) * (1 + 0.06 * big[..., None] + 0.025 * bed[..., None] + 0.05 * mid[..., None] + 0.03 * fine[..., None]) * (1 + np.stack([0 * big, 0.01 * bed, 0.025 * bed], -1))
    return h, c * (1 - 0.24 * hole - 0.35 * crack)[..., None]


def granite(rng, n):
    big, mid = noise(rng, (n, n), 30, 260), noise(rng, (n, n), 8, 60); a, b = noise(rng, (n, n), 2.4, 9, 0.2), noise(rng, (n, n), 2.0, 8, 0.2)
    peck = blur(pits(rng, n, 1500, 3, 8, 1.4), 2.4); h = big * 0.07 + mid * 0.04 + a * 0.018 - peck * 0.13 # hammered smooth with stones
    c = np.full((n, n, 3), rgb(150, 151, 150), np.float32); c += (rgb(190, 188, 182) - c) * step(0.5, 0.9, a)[..., None] * 0.7; c += (rgb(62, 64, 70) - c) * step(1.0, 1.35, b)[..., None] * 0.8
    return h, c * (1 + 0.05 * big[..., None] + 0.04 * mid[..., None])


# ---- Cutting ----
class Panel:
    """A slab being carved. Every cut sets what it covers to a height, with worn shoulders."""
    def __init__(self, w, h, ground=0.0): self.w, self.h_, self.z, self.col = w, h, np.full((h, w), ground, np.float32), np.zeros((h, w, 4), np.float32)
    @contextmanager
    def cut(self, z, bevel=4.0, paint=None, mirror=False, dome=0.0):
        im = Image.new('L', (self.w, self.h_)); yield ImageDraw.Draw(im); m = np.asarray(im, np.float32) / 255
        if mirror: m = np.maximum(m, m[:, ::-1])
        k = step(0.18, 0.82, blur(m, bevel)); top = z + (dome * np.sqrt(np.clip(blur(m, 26) * 2 - 1, 0, 1)) if dome else 0); self.z += (top - self.z) * k
        if paint: self.col[..., :3] += (rgb(*paint) - self.col[..., :3]) * k[..., None]; self.col[..., 3] += (1 - self.col[..., 3]) * k


def ell(d, x, y, r, ry=None, **o): ry = r if ry is None else ry; d.ellipse([x - r, y - ry, x + r, y + ry], fill=o.get('fill', 255))
def rr(d, x0, y0, x1, y1, r=0, fill=255): d.rounded_rectangle([min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)], r, fill=fill)
def stroke(d, pts, w, fill=255):
    d.line(pts, fill=fill, width=int(w), joint='curve')
    for x, y in (pts[0], pts[-1]): d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=fill)
def curl(x, y, r0, r1, a0, a1, n=48): return [(x + math.cos(a0 + (a1 - a0) * i / n) * (r0 + (r1 - r0) * i / n), y + math.sin(a0 + (a1 - a0) * i / n) * (r0 + (r1 - r0) * i / n)) for i in range(n + 1)]
def bez(p0, p1, p2, p3, n=28): return [tuple((1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d for a, b, c, d in zip(p0, p1, p2, p3)) for t in (i / n for i in range(n + 1))]
def spokes(d, x, y, r0, r1, n, w0, w1, off=0.0):
    for i in range(n): a = off + i * TAU / n; d.polygon([(x + math.cos(a + e * w) * r, y + math.sin(a + e * w) * r) for r, w, e in ((r0, w0, -1), (r0, w0, 1), (r1, w1, 1), (r1, w1, -1))], fill=255)


RED, OCHRE, BLUE, BLACK, WHITE = (150, 44, 30), (196, 128, 34), (52, 120, 128), (30, 27, 26), (214, 206, 186)


def skull(p, x, y, s, paint=None):
    with p.cut(0.62, 5, paint, dome=0.5) as d: ell(d, x, y - 0.16 * s, 0.42 * s, 0.38 * s); rr(d, x - 0.27 * s, y, x + 0.27 * s, y + 0.46 * s, 0.08 * s)
    with p.cut(0.80, 4) as d:
        for e in (-1, 1): ell(d, x + e * 0.19 * s, y - 0.10 * s, 0.165 * s)
    with p.cut(0.02, 4, BLACK) as d:
        for e in (-1, 1): ell(d, x + e * 0.19 * s, y - 0.10 * s, 0.115 * s)
        d.polygon([(x, y + 0.04 * s), (x - 0.075 * s, y + 0.17 * s), (x + 0.075 * s, y + 0.17 * s)], fill=255)
        rr(d, x - 0.27 * s, y + 0.305 * s, x + 0.27 * s, y + 0.325 * s)
    with p.cut(0.25, 2.2) as d:
        for i in range(-3, 4): rr(d, x + (i * 0.075 - 0.008) * s, y + 0.22 * s, x + (i * 0.075 + 0.008) * s, y + 0.43 * s)


def border(p, y0, y1, h=0.7, bead=False):
    with p.cut(h, 4) as d: d.rectangle([-50, y0, p.w + 50, y1], fill=255)
    if bead:
        with p.cut(h + 0.35, 4) as d:
            n = round(p.w / (y1 - y0) / 1.15); [ell(d, (i + 0.5) * p.w / n, (y0 + y1) / 2, (y1 - y0) * 0.36) for i in range(n)]


def frame(p, m=26, w=44, h=0.8, paint=None):
    n = p.w
    with p.cut(h, 5, paint) as d: d.rectangle([m, m, n - m, n - m], fill=255); d.rectangle([m + w, m + w, n - m - w, n - m - w], fill=0)


# Xibalba: glyphs in their cartouches, the skulls of the lords below, an owl of death, the feathered serpent.
def glyphs(rng):
    p = Panel(2048, 512); border(p, 6, 40); border(p, 472, 506); n = 10; w = 2048 / n
    for i in range(n):
        for j in range(2):
            x, y, s, k = (i + 0.5) * w, 150 + j * 212, 92, int(rng.integers(0, 6)); affix = rng.uniform() < 0.45; cx, r = (x + 18, 70) if affix else (x, 88)
            with p.cut(0.75, 5, dome=0.2) as d: rr(d, cx - r, y - s, cx + r, y + s, 34)
            if affix:
                with p.cut(0.7, 3.5) as d: rr(d, x - 90, y - 88, x - 74, y + 88, 7); [ell(d, x - 62 + 0, y - 62 + q * 42, 9) for q in range(int(rng.integers(1, 5)))]
            with p.cut(0.32, 3) as d: rr(d, cx - r + 14, y - s + 14, cx + r - 14, y + s - 14, 24); rr(d, cx - r + 21, y - s + 21, cx + r - 21, y + s - 21, 19, 0)
            with p.cut(0.12, 3) as d:
                if k == 0: spokes(d, cx, y, 14, 56, 4, 0.5, 0.28, math.pi / 4); ell(d, cx, y, 17)
                if k == 1: stroke(d, curl(cx, y, 6, 50, 0, 9.4), 10)
                if k == 2: stroke(d, [(cx + 34, y - 58), (cx - 18, y - 48), (cx - 30, y - 14), (cx - 50, y + 14), (cx - 28, y + 20), (cx - 34, y + 34), (cx - 20, y + 40), (cx - 26, y + 58), (cx + 20, y + 60)], 9); ell(d, cx - 2, y - 16, 12, 8); stroke(d, curl(cx + 34, y + 4, 4, 22, 0, 7), 8)
                if k == 3: [stroke(d, [(cx - 44, y - 44 + q * 29), (cx + 44, y - 44 + q * 29)], 9) for q in range(4)]; ell(d, cx, y, 26)
                if k == 4: stroke(d, bez((cx - 40, y + 46), (cx - 52, y - 60), (cx + 54, y - 60), (cx + 36, y + 6)), 10); ell(d, cx - 4, y - 6, 15); stroke(d, [(cx - 6, y + 34), (cx + 38, y + 40)], 9)
                if k == 5: [stroke(d, [(cx - 44 + q * 29, y + 44), (cx - 58 + q * 29 + 20, y - 40)], 9) for q in range(4)]
            if k == 0:
                with p.cut(0.8, 3) as d: ell(d, cx, y, 9)
    return p


def skulls(rng, paint=None, n=7):
    p = Panel(2048, 512, 0.0); border(p, 6, 44, 0.75, True); border(p, 468, 506, 0.75, True); w = 2048 / n
    for i in range(n):
        x = (i + 0.5) * w
        for e in (-w, 0, w) if i in (0, n - 1) else (0,): pass
        with p.cut(0.4, 5) as d: # long bones crossed behind
            for q in (-2048, 0, 2048):
                for e in (-1, 1): a, b = (x + q - e * w * 0.5, 100), (x + q + e * w * 0.5, 412); stroke(d, [a, b], 34); [ell(d, u, v, 25) for u, v in (a, b)]
    for i in range(n): skull(p, (i + 0.5) * w, 262, 300, paint)
    return p


def owl(rng):
    p = Panel(1024, 1024); frame(p)
    with p.cut(0.35, 6, None, True) as d: # plumes behind the head
        for i in range(8): a = -math.pi / 2 - 0.12 - i * 0.24; stroke(d, [(512 + math.cos(a) * 180, 470 + math.sin(a) * 180), (512 + math.cos(a) * 400, 470 + math.sin(a) * 385)], 50 - i)
    with p.cut(0.15, 3, None, True) as d:
        for i in range(8): a = -math.pi / 2 - 0.12 - i * 0.24; stroke(d, [(512 + math.cos(a) * 200, 470 + math.sin(a) * 200), (512 + math.cos(a) * 390, 470 + math.sin(a) * 375)], 7)
    with p.cut(0.8, 7, None, True, 0.6) as d: ell(d, 512, 480, 270, 240); d.polygon([(290, 420), (262, 200), (420, 270)], fill=255); rr(d, 330, 600, 694, 850, 60)
    with p.cut(1.35, 6, RED, True) as d: ell(d, 392, 440, 122)
    with p.cut(0.55, 5, None, True) as d: ell(d, 392, 440, 92)
    with p.cut(1.25, 5, None, True, 0.4) as d: ell(d, 392, 440, 56)
    with p.cut(0.2, 4, BLACK, True) as d: ell(d, 392, 440, 26)
    with p.cut(1.5, 6) as d: d.polygon([(446, 470), (578, 470), (512, 640)], fill=255) # the beak
    with p.cut(0.1, 4, BLACK) as d: rr(d, 372, 676, 652, 804, 24)
    with p.cut(0.95, 4) as d: [rr(d, 382 + i * 38, 682 if i % 2 else 676, 412 + i * 38, 742) for i in range(7)]; [rr(d, 382 + i * 38, 750, 412 + i * 38, 802) for i in range(7)]
    with p.cut(0.9, 5, None, True, 0.2) as d: ell(d, 158, 610, 74)
    with p.cut(0.25, 4, None, True) as d: ell(d, 158, 610, 44)
    with p.cut(0.9, 4, None, True) as d: ell(d, 158, 610, 20)
    with p.cut(0.5, 5, None, True) as d: stroke(d, [(480, 880), (420, 930), (180, 930), (150, 880), (170, 740)], 26)
    return p


def serpent(rng):
    p = Panel(1024, 1024); frame(p); path = curl(512, 540, 60, 350, 1.2, 1.2 + TAU * 2.12, 200)
    with p.cut(0.4, 4) as d: # a ruff of feathers all along the back
        for i in range(8, 200, 3): (x, y), (u, v) = path[i], path[i - 1]; a = math.atan2(y - v, x - u); o = a - 1.05; stroke(d, [(x, y), (x + math.cos(o) * 88, y + math.sin(o) * 88)], 17)
    with p.cut(0.95, 7, RED, dome=0.35) as d: stroke(d, path, 78)
    with p.cut(0.6, 3) as d:
        for i in range(4, 192, 5): (x, y), (u, v) = path[i], path[i - 1]; a = math.atan2(y - v, x - u) + math.pi / 2; stroke(d, [(x - math.cos(a) * 26, y - math.sin(a) * 26), (x + math.cos(a - 0.5) * 26, y + math.sin(a - 0.5) * 26)], 6)
    x, y = path[-1]; x, y = 800, 250
    with p.cut(1.15, 6, RED, dome=0.4) as d: d.polygon([(900, 470), (690, 380), (520, 330), (470, 250), (560, 214), (700, 150), (860, 170), (930, 280)], fill=255); d.polygon([(860, 480), (690, 440), (560, 452), (520, 410), (700, 372)], fill=255)
    with p.cut(0.1, 4, BLACK) as d: d.polygon([(530, 345), (720, 372), (780, 400), (690, 418), (570, 432), (548, 400)], fill=255)
    with p.cut(1.2, 3, WHITE) as d: [d.polygon([(556 + i * 44, 334 + i * 8), (584 + i * 44, 340 + i * 8), (566 + i * 42, 384 + i * 5)], fill=255) for i in range(4)]
    with p.cut(0.35, 4) as d: ell(d, 760, 256, 44)
    with p.cut(1.4, 4) as d: ell(d, 760, 256, 25); stroke(d, curl(520, 250, 6, 30, 0, 7), 9); stroke(d, bez((680, 200), (740, 160), (840, 180), (860, 260)), 14)
    return p


# Templo del Sol: stepped fret, the skull rack, the stone of the sun, warriors.
def fret(rng):
    p = Panel(2048, 512); border(p, 6, 40); border(p, 472, 506); w = 512
    for i in range(-1, 5):
        x = i * w
        with p.cut(0.8, 5, RED) as d:
            d.polygon([(x + 0, 452), (x, 396), (x + 60, 396), (x + 60, 332), (x + 120, 332), (x + 120, 268), (x + 180, 268), (x + 180, 204), (x + 240, 204), (x + 240, 60), (x + 470, 60), (x + 470, 330), (x + 320, 330), (x + 320, 190), (x + 384, 190), (x + 384, 270), (x + 412, 270), (x + 412, 118), (x + 298, 118), (x + 298, 452)], fill=255)
        with p.cut(0.55, 4, OCHRE) as d: ell(d, x + 92, 140, 50); ell(d, x + 92, 140, 24, fill=0); ell(d, x + 440, 410, 26)
    return p


def sunstone(rng):
    p = Panel(1024, 1024); c = 512
    with p.cut(0.5, 6) as d: ell(d, c, c, 490)
    with p.cut(0.85, 5, RED) as d: ell(d, c, c, 486); ell(d, c, c, 440, fill=0)
    with p.cut(0.3, 3) as d: [ell(d, c + math.cos(i * TAU / 36) * 463, c + math.sin(i * TAU / 36) * 463, 11) for i in range(36)]
    with p.cut(0.95, 5, OCHRE) as d: spokes(d, c, c, 300, 436, 8, 0.17, 0.005, -math.pi / 2)
    with p.cut(0.4, 4, RED) as d: spokes(d, c, c, 306, 396, 8, 0.09, 0.005, -math.pi / 2)
    with p.cut(0.8, 5) as d: spokes(d, c, c, 318, 424, 8, 0.05, 0.05, math.pi / 8 - math.pi / 2)
    with p.cut(0.75, 5) as d: ell(d, c, c, 312); ell(d, c, c, 212, fill=0)
    with p.cut(0.28, 3) as d: # the twenty days
        for i in range(20): a = i * TAU / 20; b = a + TAU / 40; stroke(d, [(c + math.cos(b) * 216, c + math.sin(b) * 216), (c + math.cos(b) * 308, c + math.sin(b) * 308)], 7)
        for i in range(20):
            a = i * TAU / 20; x, y, k = c + math.cos(a) * 263, c + math.sin(a) * 263, i % 5
            if k == 0: ell(d, x, y, 24); ell(d, x, y, 11, fill=0)
            if k == 1: stroke(d, curl(x, y, 3, 25, a, a + 9), 7)
            if k == 2: ell(d, x - 12, y - 8, 8); ell(d, x + 12, y - 8, 8); stroke(d, [(x - 16, y + 15), (x + 16, y + 15)], 8)
            if k == 3: [stroke(d, [(x - 20, y + q), (x + 20, y + q)], 7) for q in (-16, 0, 16)]
            if k == 4: d.polygon([(x, y - 26), (x + 24, y + 20), (x - 24, y + 20)], fill=255); d.polygon([(x, y - 6), (x + 9, y + 12), (x - 9, y + 12)], fill=0)
    with p.cut(0.7, 5, OCHRE) as d: # the four suns that died
        for i in range(4): a = math.pi / 4 + i * math.pi / 2; x, y = c + math.cos(a) * 138, c + math.sin(a) * 138; rr(d, x - 48, y - 48, x + 48, y + 48, 12)
        ell(d, c - 176, c, 30); ell(d, c + 176, c, 30)
    with p.cut(0.25, 4) as d:
        for i in range(4): a = math.pi / 4 + i * math.pi / 2; x, y = c + math.cos(a) * 138, c + math.sin(a) * 138; stroke(d, curl(x, y, 4, 32, a, a + 8), 9)
    with p.cut(1.0, 6, RED, dome=0.5) as d: ell(d, c, c, 112)
    with p.cut(0.25, 4) as d: [ell(d, c + e * 40, c - 22, 22, 15) for e in (-1, 1)]; rr(d, c - 42, c + 34, c + 42, c + 58, 10)
    with p.cut(1.3, 4) as d: [ell(d, c + e * 40, c - 22, 10) for e in (-1, 1)]; d.polygon([(c - 14, c - 20), (c + 14, c - 20), (c + 22, c + 22), (c - 22, c + 22)], fill=255)
    with p.cut(1.25, 3, WHITE) as d: d.polygon([(c - 22, c + 48), (c + 22, c + 48), (c + 13, c + 108), (c, c + 118), (c - 13, c + 108)], fill=255) # its tongue is a knife
    return p


def warriors(rng):
    p = Panel(1024, 1024)
    for s in (0, 1):
        x = 256 + 512 * s
        with p.cut(0.55, 5) as d: d.rectangle([x - 238, 14, x + 238, 1010], fill=255); d.rectangle([x - 212, 40, x + 212, 984], fill=0)
        with p.cut(0.6, 5, OCHRE) as d: [stroke(d, [(x + i * 26, 210), (x + i * 41, 66 + abs(i) * 9)], 25) for i in range(-4, 5)] # feathers
        with p.cut(0.3, 2.5) as d: [stroke(d, [(x + i * 27, 196), (x + i * 41, 76 + abs(i) * 9)], 4) for i in range(-4, 5)]
        with p.cut(0.95, 6, None, dome=0.4) as d: rr(d, x - 96, 200, x + 96, 372, 44)
        with p.cut(1.15, 5, RED) as d: rr(d, x - 118, 190, x + 118, 234, 10); [rr(d, x + e * 132 - 26, 252, x + e * 132 + 26, 346, 12) for e in (-1, 1)]
        with p.cut(0.4, 3.5) as d: [ell(d, x + e * 38, 278, 20, 11) for e in (-1, 1)]; ell(d, x, 342, 32, 11)
        with p.cut(1.25, 4) as d: d.polygon([(x - 9, 262), (x + 9, 262), (x + 20, 318), (x - 20, 318)], fill=255); rr(d, x - 40, 306, x + 40, 316, 5)
        with p.cut(0.75, 6, None, dome=0.35) as d: rr(d, x - 134, 392, x + 134, 660, 34); [rr(d, x + e * 164 - 34, 410, x + e * 164 + 34, 700, 26) for e in (-1, 1)]
        with p.cut(1.1, 5, BLUE) as d: d.polygon([(x, 440), (x - 104, 404), (x - 112, 470), (x - 60, 490), (x - 70, 540), (x, 556), (x + 70, 540), (x + 60, 490), (x + 112, 470), (x + 104, 404)], fill=255) # a butterfly on the breast
        with p.cut(0.65, 3) as d: [stroke(d, [(x, 470), (x + e * 88, 440)], 7) for e in (-1, 1)]; ell(d, x, 498, 17)
        with p.cut(1.05, 5, RED) as d: rr(d, x - 140, 640, x + 140, 690, 8); d.polygon([(x - 64, 690), (x + 64, 690), (x + 48, 836), (x, 866), (x - 48, 836)], fill=255); ell(d, x, 664, 38)
        with p.cut(0.6, 3) as d: [stroke(d, [(x - 40, 716 + q * 32), (x + 40, 716 + q * 32)], 6) for q in range(4)]; ell(d, x, 664, 17)
        with p.cut(0.8, 6, None, dome=0.3) as d: [rr(d, x + e * 72 - 44, 700, x + e * 72 + 44, 950, 20) for e in (-1, 1)]
        with p.cut(1.05, 4) as d: [rr(d, x + e * 72 - 52, y, x + e * 72 + 52, y + 22, 6) for e in (-1, 1) for y in (780, 880)]; [rr(d, x + e * 80 - 56, 936, x + e * 80 + 56, 976, 12) for e in (-1, 1)]
        with p.cut(1.0, 4) as d: # a sheaf of darts in one hand, a thrower in the other
            [stroke(d, [(x - 176 + q * 13, 560), (x - 196 + q * 13, 900)], 8) for q in range(4)]; stroke(d, [(x + 168, 520), (x + 182, 880)], 20); ell(d, x + 184, 890, 26)
    return p


# Ciudad de Oro: lattice and stepped blocks, a vine of maize, the rain's long-nosed mask, the lord of the sun.
def lattice(rng):
    p = Panel(2048, 512); border(p, 6, 52, 0.85, True); border(p, 460, 506, 0.85, True); u = 128
    with p.cut(0.75, 4) as d:
        for i in range(-3, 20):
            for e in (-1, 1): stroke(d, [(i * u, 64 if e > 0 else 448), (i * u + 384, 448 if e > 0 else 64)], 30)
    with p.cut(0.95, 4, RED) as d:
        for i in range(-1, 17):
            for j in range(4): x, y = i * u + (j % 2) * 64, 64 + j * 128; rr(d, x - 27, y - 27, x + 27, y + 27, 5)
    for i in (0, 1): # a stepped cross every so often
        x = 512 + i * 1024
        with p.cut(0.05, 4) as d: rr(d, x - 196, 60, x + 196, 452, 6)
        with p.cut(0.95, 5, OCHRE) as d: [rr(d, x - a, 256 - b, x + a, 256 + b) for a, b in ((180, 62), (124, 120), (66, 180))]
        with p.cut(0.35, 4) as d: [rr(d, x - a, 256 - b, x + a, 256 + b) for a, b in ((92, 32), (32, 92))]
    return p


def maize(rng):
    p = Panel(2048, 512); border(p, 6, 40, 0.8); border(p, 472, 506, 0.8); w = 512; W = lambda x: 256 + math.sin(x / w * TAU) * 118
    with p.cut(0.7, 5, None, dome=0.1) as d: stroke(d, [(x, W(x)) for x in range(-60, 2120, 8)], 30)
    for i in range(-1, 5):
        for e in (0, 1):
            x, s = i * w + 128 + e * 256, 1 if e else -1; y = 256 - s * 20 # a cob stands in every bend
            with p.cut(0.6, 4, BLUE) as d: [d.polygon(bez((x, y - s * 100), (x + q * 96, y - s * 70), (x + q * 96, y + s * 40), (x + q * 34, y + s * 118)) + bez((x + q * 34, y + s * 118), (x + q * 44, y + s * 30), (x + q * 26, y - s * 40), (x, y - s * 100)), fill=255) for q in (-1, 1)]
            with p.cut(0.9, 5, OCHRE, dome=0.3) as d: ell(d, x, y + s * 14, 44, 98)
            with p.cut(0.55, 2.4) as d:
                for q in range(-4, 5): stroke(d, [(x - 40, y + s * 14 + q * 21 - 8), (x, y + s * 14 + q * 21 + 6), (x + 40, y + s * 14 + q * 21 - 8)], 5)
                [stroke(d, [(x + q * 16, y - 70), (x + q * 16, y + 90)], 4) for q in (-1, 1)]
        x = i * w
        with p.cut(0.75, 4) as d: [stroke(d, curl(x + q, 256 + (90 if q == 0 else -90) * -1, 4, 40, 0, 8), 13) for q in (0, 256)]
    return p


def chaac(rng):
    p = Panel(1024, 1024); frame(p, 14, 40, 0.8)
    with p.cut(0.75, 5, RED, True) as d: rr(d, 90, 90, 512, 210, 10)
    with p.cut(0.25, 4, None, True) as d: [rr(d, 118 + i * 100, 116, 178 + i * 100, 184, 6) for i in range(4)]
    with p.cut(1.0, 6, None, True, 0.2) as d: rr(d, 190, 270, 460, 540, 40)
    with p.cut(0.3, 5, None, True) as d: rr(d, 226, 306, 424, 504, 24)
    with p.cut(1.15, 5, BLUE, True, 0.4) as d: ell(d, 325, 405, 74)
    with p.cut(0.2, 4, BLACK, True) as d: stroke(d, curl(325, 405, 4, 40, 0, 8.6), 13)
    with p.cut(1.3, 6, RED, True) as d: stroke(d, bez((470, 300), (400, 226), (250, 226), (150, 300)), 40)
    with p.cut(1.2, 6, OCHRE, dome=0.6) as d: rr(d, 446, 250, 578, 640, 50) # the root of the long nose
    with p.cut(0.6, 4) as d: [stroke(d, [(452, 330 + q * 62), (572, 330 + q * 62)], 10) for q in range(5)]
    with p.cut(0.1, 5, BLACK) as d: rr(d, 220, 676, 804, 850, 26)
    with p.cut(1.0, 4, WHITE) as d: [d.polygon([(236 + i * 80, 680), (300 + i * 80, 680), (292 + i * 80, 770), (244 + i * 80, 770)], fill=255) for i in range(7)]
    with p.cut(1.05, 5, WHITE, True) as d: stroke(d, bez((236, 760), (170, 820), (190, 930), (290, 930)), 34)
    with p.cut(0.85, 5, None, True) as d: rr(d, 70, 330, 160, 640, 14)
    with p.cut(0.25, 4, None, True) as d: rr(d, 92, 360, 138, 440, 6); rr(d, 92, 530, 138, 610, 6); ell(d, 115, 485, 24)
    with p.cut(0.8, 5, OCHRE) as d: rr(d, 330, 900, 694, 960, 12)
    return p


def lord(rng):
    p = Panel(1024, 1024); c = 512
    with p.cut(0.85, 5, RED) as d: ell(d, c, c, 494); ell(d, c, c, 448, fill=0)
    with p.cut(1.05, 4, OCHRE) as d: [ell(d, c + math.cos(i * TAU / 40) * 471, c + math.sin(i * TAU / 40) * 471, 16) for i in range(40)]
    with p.cut(0.75, 5, OCHRE) as d: spokes(d, c, c, 250, 440, 16, 0.15, 0.02)
    with p.cut(0.4, 3) as d: spokes(d, c, c, 270, 410, 16, 0.02, 0.012)
    with p.cut(1.0, 7, None, dome=0.6) as d: rr(d, c - 214, c - 230, c + 214, c + 236, 150)
    with p.cut(1.25, 5, OCHRE) as d: rr(d, c - 230, c - 250, c + 230, c - 176, 18); [ell(d, c + e * 238, c + 30, 60) for e in (-1, 1)]
    with p.cut(0.55, 4) as d: [rr(d, c - 200 + i * 84, c - 236, c - 136 + i * 84, c - 190, 6) for i in range(5)]; [ell(d, c + e * 238, c + 30, 32) for e in (-1, 1)]
    with p.cut(0.4, 5) as d: [ell(d, c + e * 98, c - 40, 72, 48) for e in (-1, 1)]
    with p.cut(1.35, 5, WHITE, dome=0.3) as d: [ell(d, c + e * 98, c - 40, 54, 34) for e in (-1, 1)]
    with p.cut(0.6, 4, BLACK) as d: [stroke(d, curl(c + e * 98 - e * 10, c - 40, 3, 17, 0, 6), 9) for e in (-1, 1)]
    with p.cut(1.6, 7, None, dome=0.3) as d: d.polygon([(c - 24, c - 130), (c + 24, c - 130), (c + 56, c + 66), (c - 56, c + 66)], fill=255)
    with p.cut(0.35, 5, BLACK) as d: ell(d, c, c + 142, 108, 44)
    with p.cut(1.2, 4, WHITE) as d: [rr(d, c - 78 + i * 54, c + 104, c - 30 + i * 54, c + 146, 6) for i in range(3)]
    with p.cut(1.3, 5) as d: stroke(d, bez((c - 116, c + 140), (c - 60, c + 214), (c + 60, c + 214), (c + 116, c + 140)), 20)
    return p


# Templo de la Luna: squares like woven cloth, the sea they ran from, the moon and her phases, the stepped cross.
def tocapu(rng):
    p = Panel(2048, 512); border(p, 6, 44, 0.6); border(p, 468, 506, 0.6); w = 2048 / 8
    for i in range(8):
        for j in range(2):
            x, y, k, r = (i + 0.5) * w, 158 + j * 196, (i * 3 + j * 4) % 6, 84
            with p.cut(0.6, 4) as d: rr(d, x - r - 24, y - r, x + r + 24, y + r, 4)
            with p.cut(0.12, 3.5) as d: rr(d, x - r - 10, y - r + 14, x + r + 10, y + r - 14, 2)
            with p.cut(0.62, 3.5) as d:
                if k == 0: [rr(d, x - a, y - b, x + a, y + b) for a, b in ((62, 20), (40, 40), (20, 60))]
                if k == 1: rr(d, x - 76, y - 52, x + 76, y + 52); rr(d, x - 54, y - 32, x + 54, y + 32, 0, 0); rr(d, x - 32, y - 13, x + 32, y + 13)
                if k == 2: [rr(d, x - 86 + q * 38, y + 58 - q * 28, x - 48 + q * 38, y + 62) for q in range(1, 5)]; ell(d, x - 48, y - 28, 20)
                if k == 3: d.polygon([(x - 78, y - 56), (x + 78, y - 56), (x, y)], fill=255); d.polygon([(x - 78, y + 56), (x + 78, y + 56), (x, y)], fill=255)
                if k == 4: [rr(d, x - 80 + q * 42 + (m % 2) * 21, y - 58 + m * 30, x - 58 + q * 42 + (m % 2) * 21, y - 36 + m * 30) for q in range(4) for m in range(4)]
                if k == 5: stroke(d, [(x - 80, y + 40), (x - 40, y - 40), (x, y + 40), (x + 40, y - 40), (x + 80, y + 40)], 24)
    return p


def waves(rng):
    p = Panel(2048, 512); border(p, 6, 44, 0.6); border(p, 468, 506, 0.6); w = 256
    with p.cut(0.65, 5, None, dome=0.1) as d:
        for i in range(-1, 9): x = i * w; d.polygon(bez((x, 440), (x + 40, 200), (x + 90, 130), (x + 170, 120)) + bez((x + 170, 120), (x + 236, 130), (x + 236, 230), (x + 176, 236)) + bez((x + 176, 236), (x + 150, 200), (x + 120, 250), (x + 150, 320)) + [(x + 256, 440)], fill=255)
    with p.cut(0.1, 4) as d: [stroke(d, curl(i * w + 178, 182, 5, 32, 0.6, 7.4), 11) for i in range(-1, 9)]; [stroke(d, [(i * w + 40, 420), (i * w + 84, 270), (i * w + 116, 210)], 9) for i in range(-1, 9)]
    with p.cut(0.55, 4) as d: [ell(d, i * w + 34, 118, 22) for i in range(0, 9)]
    return p


def moon(rng):
    p = Panel(1024, 1024); c = 512
    with p.cut(0.7, 6) as d: ell(d, c, c, 494); ell(d, c, c, 330, fill=0)
    for i in range(12): # her phases round the rim
        a = -math.pi / 2 + i * TAU / 12; x, y, q = c + math.cos(a) * 412, c + math.sin(a) * 412, 1 - abs(i - 6) / 6
        with p.cut(0.2, 4) as d: ell(d, x, y, 58)
        with p.cut(0.85, 4, WHITE, dome=0.2) as d:
            ell(d, x, y, 46)
            if q < 0.99: s = -1 if i < 6 else 1; o = 92 * q; ell(d, x + s * o, y, 46, fill=0)
    with p.cut(0.95, 7, WHITE, dome=0.5) as d: ell(d, c, c, 300)
    with p.cut(0.12, 7) as d: ell(d, c + 126, c - 20, 236) # the dark that eats her
    with p.cut(0.75, 5, WHITE) as d: ell(d, c + 150, c - 90, 14); ell(d, c + 210, c + 20, 10); ell(d, c + 90, c + 50, 9); [d.polygon([(x + math.cos(k * TAU / 8) * (30 if k % 2 == 0 else 9), y + math.sin(k * TAU / 8) * (30 if k % 2 == 0 else 9)) for k in range(8)], fill=255) for x, y in ((c + 90, c - 110), (c + 190, c + 110))]
    with p.cut(0.45, 5) as d: stroke(d, bez((c - 236, c - 60), (c - 216, c - 84), (c - 180, c - 84), (c - 150, c - 62)), 13); ell(d, c - 192, c - 34, 24, 13); stroke(d, [(c - 208, c + 98), (c - 146, c + 104)], 12)
    with p.cut(1.45, 6) as d: d.polygon([(c - 142, c - 60), (c - 110, c + 50), (c - 158, c + 48)], fill=255)
    return p


def chakana(rng):
    p = Panel(1024, 1024); c = 512; frame(p, 20, 40, 0.65)
    def cross(s, z, b=5, paint=None):
        with p.cut(z, b, paint) as d: [rr(d, c - a * s, c - e * s, c + a * s, c + e * s) for a, e in ((420, 140), (280, 280), (140, 420))]
    cross(1, 0.85); cross(0.86, 0.3); cross(0.72, 0.85); cross(0.55, 0.45)
    with p.cut(1.0, 6, WHITE, dome=0.3) as d: ell(d, c, c, 132)
    with p.cut(0.1, 5, BLACK) as d: ell(d, c, c, 84)
    for sx in (-1, 1):
        for sy in (-1, 1):
            with p.cut(0.7, 5) as d: ell(d, c + sx * 356, c + sy * 356, 66)
            with p.cut(0.25, 4) as d: stroke(d, curl(c + sx * 356, c + sy * 356, 4, 46, 0, sx * 9), 11)
    return p


CITIES = {
    'xibalba': (limestone, 11, (glyphs, skulls, owl, serpent), 0.55), 'templo_sol': (basalt, 23, (fret, lambda r: skulls(r, WHITE), sunstone, warriors), 0.8),
    'ciudad_oro': (honey, 37, (lattice, maize, chaac, lord), 1.0), 'templo_luna': (granite, 53, (tocapu, waves, moon, chakana), 0.25),
}


def finish(h, c, scale, hollow, out, name, q=84):
    """Heights in centimetres and pixels to a centimetre become a normal map; hollows go dark."""
    k = 0.5 * scale; dx, dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    n = np.stack([-dx, dy, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True); ao = 1
    for s, w in ((3, 0.35), (12, 0.4), (40, 0.3)): ao = ao * np.clip(1 - w * hollow * np.clip(blur(h, s) - h, 0, 2), 0.25, 1)
    c = np.clip(c * ao[..., None], 0.01, 1); put = lambda a, s: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(out, f'{name}_{s}.webp'), 'WEBP', quality=q, method=5)
    put(c, 'a'); put(n * 0.5 + 0.5, 'n')


def ripples(rng, n=512): # still water, just stirred
    h = noise(rng, (n, n), 9, 70) * 0.5 + noise(rng, (n, n), 5, 24) * 0.12; finish(h, np.zeros((n, n, 3), np.float32), 2.2, 0, OUT, 'water'); os.remove(os.path.join(OUT, 'water_a.webp'))


def main():
    os.makedirs(OUT, exist_ok=True); ripples(np.random.default_rng(5)); only = os.environ.get('ONLY', '').split(',') if os.environ.get('ONLY') else CITIES
    for city in only:
        stone, seed, (fa, fb, pc, pd), keep = CITIES[city]; rng = np.random.default_rng(seed); n = 1024
        h, c = stone(rng, n); finish(h, c, 5.1, 1.0, OUT, city) # 512 pixels to the metre
        H, C = np.tile(h, (2, 2)), np.tile(c, (2, 2, 1)); C = C + (np.stack([blur(C[..., i], 9) for i in range(3)], -1) - C) * 0.55; z, paint = np.zeros((2048, 2048), np.float32), np.zeros((2048, 2048, 4), np.float32)
        for f, x, y in ((fa, 0, 0), (fb, 0, 512), (pc, 0, 1024), (pd, 1024, 1024)): p = f(rng); z[y:y + p.h_, x:x + p.w] = p.z; paint[y:y + p.h_, x:x + p.w] = p.col
        worn = noise(rng, z.shape, 8, 120); soft = step(0.2, 1.7, worn); z = z * (1 - soft * 0.4) + (blur(z, 7) - z) * soft * 0.75 # rain takes the edges, more in some places
        left = np.clip(step(1.0, -0.9, noise(rng, z.shape, 3, 90)) * (0.45 + 0.9 * np.clip(blur(z, 16) - z + 0.3, 0, 1)), 0, 1) * keep * 0.9 # paint lasts in the hollows
        C = C + (paint[..., :3] * (0.65 + 0.5 * C.mean(-1, keepdims=True) / C.mean()) - C) * (paint[..., 3] * left)[..., None]
        finish(z * 2.4 + H * 0.4, C * (0.80 + 0.32 * np.clip(z, 0, 1.3))[..., None], 5.2, 0.8, OUT, f'{city}_carve', 82); print(city, flush=True)


main()
