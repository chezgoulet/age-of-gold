#!/usr/bin/env python3
"""Render the wild animals' voices and add them to public/audio (own work, no recordings).

Usage: python -I tools/build-calls.py public/audio      Needs numpy and ffmpeg (libvorbis)."""
import json, os, subprocess, sys
import numpy as np

SR, OUT, rng = 44100, sys.argv[1], np.random.default_rng(1718)


def formants(x, peaks):
    s = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); return np.fft.irfft(s * sum(a / (1 + ((f - c) / w) ** 2) for c, w, a in peaks), len(x))


def throat(f, rough, breath):
    """Glottal pulses along a pitch curve, with jitter and air."""
    p = np.cumsum(f * (1 + rough * np.interp(np.arange(len(f)), np.arange(0, len(f), 180), rng.normal(size=len(range(0, len(f), 180)))))) / SR; u = p % 1; return np.where(u < .55, np.sin(np.pi * u / .55) ** 2, 0) - .27 + breath * rng.normal(size=len(f))


def room(y, wet=.25):
    r = np.zeros(len(y) + SR // 2); r[:len(y)] += y
    for _ in range(26): i = int(rng.uniform(.02, .42) * SR); r[i:i + len(y)] += y[:len(r) - i] * wet * np.exp(-i / SR * 7) * rng.choice((-1, 1)) * .6
    return r / np.abs(r).max() * .88


def saw():
    """A jaguar's call: a run of hoarse coughs, in and out like a saw through wood."""
    y = np.zeros(int(8 * SR)); at = .02; n = int(rng.integers(6, 9))
    for i in range(n):
        for k, (d, f0, g) in enumerate(((.27, 82, 1), (.17, 66, .45))):
            m = int(d * SR); u = np.linspace(0, 1, m); s = formants(throat(f0 * (1.18 - .4 * u), .16, .5 if not k else .9), ((270, 90, 1), (560, 150, .6), (1150, 260, .22), (2300, 600, .06))); q = int(at * SR); y[q:q + m] += s / np.abs(s).max() * np.sin(np.pi * u ** .7) ** .8 * g * (.45 + .55 * np.sin(np.pi * (i + 1) / (n + 1))); at += d + .035
        at += .05 + .012 * i
    return room(y[:int((at + .05) * SR)])


def snarl():
    m = int(1.0 * SR); u = np.linspace(0, 1, m); s = formants(throat(95 + 130 * np.sin(np.pi * u) ** 1.5, .22, .7), ((420, 130, 1), (950, 220, .8), (1900, 400, .35), (3400, 900, .12))); return room(s * np.minimum(1, u * 14) * (1 - u) ** .7, .2)


def parrots():
    y = np.zeros(int(3.6 * SR))
    for _ in range(int(rng.integers(20, 28))):
        d = rng.uniform(.09, .2); m = int(d * SR); u = np.linspace(0, 1, m); f = rng.uniform(1150, 1900) * (1 + .22 * np.sin(np.pi * u) - .12 * u + .05 * np.sin(2 * np.pi * rng.uniform(45, 80) * u * d)); p = 2 * np.pi * np.cumsum(f) / SR
        s = np.sign(np.sin(p)) * .4 + np.sin(p) + .6 * np.sin(2 * p) + .35 * np.sin(3 * p) + .25 * rng.normal(size=m); s = formants(s, ((1700, 500, 1), (3300, 900, .8), (5200, 1400, .3))); q = int(min(2.9, rng.gamma(2, .42)) * SR); y[q:q + m] += s / np.abs(s).max() * np.sin(np.pi * u) ** .5 * rng.uniform(.25, 1)
    return room(y[:3 * SR], .3)


def bark():
    m = int(.42 * SR); u = np.linspace(0, 1, m); s = formants(throat(230 * (1.15 - .45 * u), .1, .25), ((480, 120, 1), (1000, 200, .7), (2500, 500, .2))); return room(s * np.minimum(1, u * 18) * (1 - u) ** 1.2, .15)


def snort():
    m = int(.34 * SR); u = np.linspace(0, 1, m); s = formants(rng.normal(size=m) * (1 + .7 * np.sin(2 * np.pi * 34 * u * .34)), ((700, 350, 1), (1900, 700, .7), (4200, 1500, .35))); return room(s * np.minimum(1, u * 30) * (1 - u) ** 1.7, .12)


path = os.path.join(OUT, 'index.json'); index = json.load(open(path))
for name, make, n in (('saw', saw, 3), ('snarl', snarl, 2), ('parrots', parrots, 3), ('bark', bark, 3), ('snort', snort, 3)):
    index[name] = {'n': n}
    for i in range(n):
        x = make().astype(np.float32); f = f'{name}{i + 1}'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libvorbis', '-q:a', '4', os.path.join(OUT, f + '.ogg')], input=x.tobytes(), check=True)
json.dump(index, open(path, 'w'), separators=(',', ':'))
