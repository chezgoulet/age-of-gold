#!/usr/bin/env python3
"""Trim, level, loop and encode the CC0 recordings into public/audio.

Usage: python -I tools/build-audio.py <source-dir> <out-dir>
<source-dir> holds one folder per OpenGameArt entry, archives unpacked under x/.
Needs numpy and ffmpeg (libvorbis). Bells and songbirds are rendered here.
"""
import glob, json, os, subprocess, sys
import numpy as np

SR = 44100
SRC, OUT = sys.argv[1], sys.argv[2]
rng = np.random.default_rng(1680)
used, index = set(), {}


def find(pat):
    hits = [f for f in sorted(glob.glob(os.path.join(SRC, pat), recursive=True)) if not os.path.basename(f).startswith('._')]
    if not hits: raise SystemExit(f'missing {pat}')
    used.add(pat.split('/')[0]); return hits


def load(f, ch=1):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, ch).astype(np.float64)


def band(x, lo=0, hi=None):
    s = np.fft.rfft(x, axis=0); f = np.fft.rfftfreq(len(x), 1 / SR); g = np.ones_like(f)
    if lo: g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1e-3)) ** 8)
    if hi: g *= 1 / np.sqrt(1 + (f / hi) ** 6)
    return np.fft.irfft(s * g[:, None], len(x), axis=0)


def pitch(x, k):
    t = np.arange(0, len(x) - 1, k); return np.stack([np.interp(t, np.arange(len(x)), x[:, c]) for c in range(x.shape[1])], 1)


def shot(x, dur=None, gate=0.06, tail=-48):
    """Cut the silence off both ends so a blow sounds when it lands."""
    a = np.abs(x).max(1); pk = a.max(); on = max(0, int(np.argmax(a > pk * gate)) - int(.003 * SR))
    w = 441; n = len(a) // w; e = 20 * np.log10(np.sqrt((x[:n * w, 0].reshape(n, w) ** 2).mean(1)) / pk + 1e-9)
    end = min(len(x), (np.where(e > tail)[0].max() + 2) * w); x = x[on:end].copy()
    if dur: x = x[:int(dur * SR)]
    f = min(len(x) // 3, int((0.25 if dur else 0.04) * SR)); x[-f:] *= np.linspace(1, 0, f)[:, None] ** 1.5; x[:60] *= np.linspace(0, 1, 60)[:, None]
    return x / np.abs(x).max() * .89


def loop(x, dur, fade=1.5, rms=.09):
    n, f = int(dur * SR), int(fade * SR)
    if len(x) < n + f: raise SystemExit('loop source too short')
    y = x[:n + f].copy(); t = np.linspace(0, np.pi / 2, f)[:, None]
    y[:f] = y[:f] * np.sin(t) + y[n:n + f] * np.cos(t); y = y[:n]
    y *= rms / np.sqrt((y ** 2).mean()); return y / max(1, np.abs(y).max() / .95)


def save(name, x, q=4):
    os.makedirs(OUT, exist_ok=True); p = os.path.join(OUT, name + '.ogg')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(x.shape[1]), '-i', '-', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libvorbis', '-q:a', str(q), p], input=x.astype(np.float32).tobytes(), check=True)


def group(name, takes):
    for i, x in enumerate(takes): save(f'{name}{i + 1}', x)
    index[name] = {'n': len(takes)}


def bed(name, x):
    save(name, x, 3); index[name] = {'loop': True, 'dur': round(len(x) / SR, 3)}


L = lambda p, ch=1: [load(f, ch) for f in find(p)]

# ---- guns and timber
fire = load(find('battle-at-sea/cannon_fire_1.ogg')[0]); b2 = load(find('25-cc0*/**/cannon_02.ogg')[0]); b1 = load(find('25-cc0*/**/cannon_01.ogg')[0])
def gun(a, b, g, wet=.3, tail=2.6):
    """A great gun: the thump, enough crack for small speakers to carry it, and the report rolling away over water."""
    n = int(3.6 * SR); y = np.zeros((n, 1)); a, b = band(a, 38), band(b, 90)
    y[:min(n, len(a))] += (a / np.abs(a).max())[:n]; y[:min(n, len(b))] += (b / np.abs(b).max() * g)[:n]; y = np.tanh(y * 2.2)
    t = np.arange(int(tail * SR)) / SR; ir = rng.normal(size=len(t)) * np.exp(-t * 6.9 / tail) * np.minimum(1, t / .05); m = n + len(ir)
    r = np.fft.irfft(np.fft.rfft(y[:, 0], m) * np.fft.rfft(ir, m), m)[:n, None]; r = band(r, 60, 700); return shot(y + r / np.abs(r).max() * wet, 3.5, .06)
group('cannon', [gun(fire, b2, .8), gun(pitch(fire, .92), pitch(b2, .85), .9), gun(pitch(fire, 1.07), pitch(b2, 1.1), .8), gun(pitch(fire, .86), b1, .7)])
group('musket', [shot(x) for x in L('25-cc0*/**/shot_0[123].ogg')] + [shot(pitch(x, 1.15), .7) for x in L('25-cc0*/**/cannon_0[345].ogg')])
group('strike', [shot(load(find('battle-at-sea/' + f)[0]), 2.6) for f in ('cannon_hit_ship_short.ogg', 'cannon_hit_1.ogg', 'cannon_hit_wall_no_splash.ogg')])
group('miss', [shot(load(find('battle-at-sea/cannon_miss_1.ogg')[0]), 1.6), shot(pitch(load(find('battle-at-sea/cannon_miss_1.ogg')[0]), .85), 1.8)])
group('founder', [shot(load(find('battle-at-sea/ship_destroyed_short.ogg')[0]), 9)])
group('ram', [shot(load(find('battle-at-sea/ship_ram_ship_shortened.ogg')[0]), 4)])
# ---- blades
group('clash', [shot(band(x, 250)) for x in L('20-sword*/**/sword_clash.*.ogg')][:9])
group('draw', [shot(x) for x in L('rpg-sound-pack/**/sword-unsheathe*.wav')])
group('swish', [shot(x) for x in L('swishes-sound-pack/**/swish-*.wav')][:8])
group('thud', [shot(band(x, 40, 2200)) for x in L('100-cc0-sfx/**/slam_0[1-4].ogg')])
# ---- hands and pockets
group('coin', [shot(x) for x in L('80-cc0*/**/item_coins_0*.ogg')])
group('chain', [shot(x) for x in L('80-cc0*/**/chain_0*.ogg')])
group('canvas', [shot(x) for x in L('rpg-sound-pack/**/cloth*.wav')])
group('door', [shot(x) for x in L('100-cc0-sfx/**/door_close_0[1-4].ogg')])
group('page', [shot(x) for x in L('100-cc0-sfx/**/paper_0[1-4].ogg')])
group('creak', [shot(band(x, 90), 2.4) for x in L('various-sound-effects/**/floor_creak?.wav')])
group('anvil', [shot(band(x, 300), 1.2) for x in L('80-cc0*/**/metal_0[123].ogg')])
# ---- water and weather
group('splash', [shot(x) for x in L('40-cc0*/**/splash_0[2-7].ogg')])
group('thunder', [shot(load(find('100-cc0-sfx-2/**/*thunder_01.ogg')[0]), 5.2), shot(band(load(find('rain-long-thunder/rain-thunder.ogg')[0])[int(21.6 * SR):], 30, 900), 12)])
waves = [band(x, 70) for x in L('beach-ocean-waves/*.flac') + L('water-waves/wave_0[234]*.flac')]
def surf(dur, every):
    y = np.zeros((int(dur * SR), 2)); t = 0.
    while t < dur - 5:
        for k in range(2):
            x = pitch(waves[rng.integers(len(waves))], rng.uniform(.5, .72)); n = len(x); x = x[:, 0] * np.sin(np.linspace(0, np.pi, n)) ** .7; x /= np.sqrt((x ** 2).mean()) * 12
            i = int((t + k * rng.uniform(.3, 1.6)) * SR); n = min(n, len(y) - i); p = rng.uniform(.25, .75); g = rng.uniform(.6, 1)
            y[i:i + n, 0] += x[:n] * g * np.sqrt(1 - p); y[i:i + n, 1] += x[:n] * g * np.sqrt(p)
        t += rng.uniform(*every)
    return y
bed('surf', loop(surf(46, (2.6, 4.4))[int(3 * SR):], 34, 3, .07))
wash = band(np.concatenate([load(find('100-cc0-sfx-2/**/*loop_water_02.ogg')[0], 2), load(find('40-cc0*/**/loop_water_02.ogg')[0], 2)]), 60, 5200)
def stretch(x, dur, seg=2.4, f=.8):
    """Endless water out of a few seconds of it: overlapped cuts at slightly different speeds."""
    y = np.zeros((int(dur * SR), 2)); w = int(seg * SR); h = int((seg - f) * SR); e = np.minimum(1, np.minimum(np.arange(w), np.arange(w)[::-1]) / (f * SR))[:, None]; e = np.sin(e * np.pi / 2)
    for i in range(0, len(y) - w, h): z = pitch(x, rng.uniform(.82, 1.08)); a = rng.integers(0, len(z) - w); y[i:i + w] += z[a:a + w] * e
    return y
bed('wash', loop(stretch(wash, 30)[int(SR):], 24, 1.5))
bed('wind', loop(band(load(find('wind1/wind1.wav')[0], 2), 120), 40, 4))
bed('rain', loop(load(find('rain-loopable/**/1.ogg')[0], 2), 24, 2))
# ---- company
bed('crowd', loop(band(load(find('crowd-shouting*/crowd_shouting_0.ogg')[0], 2), 140, 5000), 25, 2))
night = band(load(find('sound-effects-pack/**/night-crickets*.wav')[0], 2), 900, 11000); bed('night', loop(night, 40 if len(night) > 45 * SR else 22, 3, .05))
bed('hearth', loop(band(load(find('fireplace-sound-loop/fire.wav')[0], 2), 90, 12000), 24, 2))
group('gull', [shot(band(x, 1500), 4.8) for x in L('solo-seagull*/Seagull_Ambient_[34567].wav') + L('solo-seagull*/Seagull_Big_Ambient_2.wav')])
# ---- underfoot
F = 'fantozzis-footsteps-grasssand-stone/**/ogg/Fantozzi-'
group('stepsoft', [shot(band(x, 80, 7000)) for x in L(F + 'Sand*.ogg')])
group('stepstone', [shot(band(x, 60)) for x in L(F + 'Stone*.ogg')])
group('stepwood', [shot(band(x, 60, 6000)) for x in L('100-cc0-sfx-2/**/*footstep_wood_0*.ogg')])
group('stepwet', [shot(x) for x in L('100-cc0-sfx-2/**/*footstep_wet_0*.ogg')])

# ---- rendered here: a bronze bell from its partials, and small island birds
def bell(f, dur=6):
    t = np.arange(int(dur * SR)) / SR; y = np.zeros_like(t)
    for k, a, d in ((.5, .5, 1.), (1, .8, .72), (1.19, .55, .6), (1.5, .3, .5), (2, 1, .42), (2.52, .35, .28), (2.67, .3, .25), (3.01, .4, .2), (4.17, .25, .12), (5.43, .18, .08), (6.8, .1, .05)):
        for q in (-.35, .35): y += a / 2 * np.sin(2 * np.pi * (f * k + q) * t + rng.uniform(0, 6)) * np.exp(-t / (dur * d * .45))
    s = np.exp(-t / .012) * rng.normal(size=len(t)) * .5; return shot((y + s)[:, None], dur, .01)
group('bell', [bell(294), bell(277), bell(620, 3)])
def bird(notes):
    y = np.zeros(int(2.4 * SR)); at = .02
    for f0, f1, d, gap, wob in notes:
        n = int(d * SR); u = np.linspace(0, 1, n); f = f0 + (f1 - f0) * u + wob * np.sin(2 * np.pi * 38 * u * d); p = 2 * np.pi * np.cumsum(f) / SR; e = np.sin(np.pi * u) ** .6
        i = int(at * SR); y[i:i + n] += (np.sin(p) + .12 * np.sin(2 * p)) * e; at += d + gap
    y = y[:int((at + .1) * SR)]; r = np.zeros(len(y) + SR // 2); r[:len(y)] += y
    for dl, g in ((.031, .22), (.053, .16), (.087, .1), (.13, .06)): i = int(dl * SR); r[i:i + len(y)] += y * g
    return shot(r[:, None])
group('bird', [bird([(4200, 5600, .07, .05, 0)] * 6 + [(5800, 3900, .22, 0, 150)]), bird([(3100, 3500, .16, .09, 60), (3500, 2700, .28, .2, 0), (3100, 3500, .16, .09, 60), (3500, 2700, .28, 0, 0)]),
               bird([(6100, 7000, .035, .03, 0)] * 14), bird([(2300, 2900, .2, .07, 0), (2900, 2100, .34, .05, 90), (3600, 3700, .12, 0, 220)])])

json.dump(index, open(os.path.join(OUT, 'index.json'), 'w'), separators=(',', ':'))
print(len(index), 'sounds', sum(os.path.getsize(f) for f in glob.glob(OUT + '/*')) // 1024, 'KiB'); print('\n'.join(sorted(used)))
