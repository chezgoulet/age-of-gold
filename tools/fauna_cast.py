"""Anatomy of the Caribbean's animals, in metres. x = left, y = up, z = forward.
Each species is a list of round cones blended into one skin; bones, weights and
coat follow from the same cones."""
import numpy as np


def hexc(h): h = h.lstrip('#'); c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]); return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


class Beast:
    def __init__(self, kind, coat, tris=5200, bump='fur', rough=0.85, tex=1024, blend=0.05, bump_scale=1.0):
        self.kind, self.coat, self.tris, self.bump, self.rough, self.tex, self.k, self.bs = kind, hexc(coat), tris, bump, rough, tex, blend, bump_scale
        self.bones, self.prims, self.blades, self.paint = [], [], [], None

    def bone(self, name, parent, at, mir=False):
        self.bones.append((name, parent, tuple(at)))
        if mir: self.bones.append((name.replace('.L', '.R'), parent and parent.replace('.L', '.R'), (-at[0], at[1], at[2])))
        return self

    def c(self, bone, a, b, ra, rb=None, col=None, sq=(1, 1, 1), k=None, hard=False, mir=None):
        """Round cone a->b. `sq` flattens it; `hard` parts (eyes, horn) keep a crisp edge."""
        rb = ra if rb is None else rb; col = None if col is None else hexc(col); mir = ('.L' in bone or a[0] != 0) if mir is None else mir
        p = dict(bone=bone, a=np.array(a, float), b=np.array(b, float), ra=ra, rb=rb, col=col, sq=np.array(sq, float), k=(0.004 if hard else self.k) if k is None else k, hard=hard); self.prims.append(p)
        if mir: m = np.array([-1, 1, 1.0]); self.prims.append({**p, 'bone': bone.replace('.L', '.R'), 'a': p['a'] * m, 'b': p['b'] * m})
        return self

    def blade(self, bone, root, tip, w, col, tipcol=None, up=(0, 1, 0), camber=0.06, mir=True, round_=0.35):
        """One feather: a thin cambered leaf from root to tip."""
        b = dict(bone=bone, root=np.array(root, float), tip=np.array(tip, float), w=w, col=hexc(col), tip_col=hexc(tipcol or col), up=np.array(up, float), camber=camber, round=round_); self.blades.append(b)
        if mir: m = np.array([-1, 1, 1.0]); self.blades.append({**b, 'bone': bone.replace('.L', '.R'), 'root': b['root'] * m, 'tip': b['tip'] * m, 'up': b['up'] * m})
        return self


def fbm(P, s, seed=0, oct=3):
    """Cheap smooth value noise on points, -1..1."""
    out, amp, tot = np.zeros(len(P)), 1.0, 0
    for o in range(oct):
        q = P * s * 2 ** o + seed * 17.13 + o * 5.7; i = np.floor(q).astype(np.int64); f = q - i; f = f * f * (3 - 2 * f); v = 0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    n = (i[:, 0] + dx) * 374761393 + (i[:, 1] + dy) * 668265263 + (i[:, 2] + dz) * 2147483647 + seed * 9973; n = (n ^ (n >> 13)) * 1274126177; h = ((n ^ (n >> 16)) & 0xffff) / 32767.5 - 1
                    v = v + h * np.where(dx, f[:, 0], 1 - f[:, 0]) * np.where(dy, f[:, 1], 1 - f[:, 1]) * np.where(dz, f[:, 2], 1 - f[:, 2])
        out += v * amp; tot += amp; amp *= .5
    return out / tot


def mix(a, b, t): t = np.clip(t, 0, 1)[:, None]; return a * (1 - t) + b * t
def step(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


# ------------------------------------------------------------- four legs
def quad(s, H, zf, zh, x, r, foot='hoof', hoof='#2b2420', lower=None, plant=1.0, thick=1.0):
    """Standard leg bones and flesh. H = withers height, r = base limb radius."""
    s.bone('fu.L', 'chest', (x * .85, H * .70, zf), True).bone('fl.L', 'fu.L', (x, H * .50, zf - .07 * H), True).bone('ff.L', 'fl.L', (x, H * .26, zf - .01 * H), True)
    s.bone('hu.L', 'hips', (x * .85, H * .74, zh), True).bone('hl.L', 'hu.L', (x, H * .50, zh + .11 * H), True).bone('hf.L', 'hl.L', (x, H * .29, zh - .11 * H), True)
    t = thick; lo = lower
    s.c('fu.L', (x * .72, H * .74, zf), (x, H * .50, zf - .07 * H), r * 2.1 * t, r * 1.25 * t, sq=(.75, 1, 1))
    s.c('fl.L', (x, H * .50, zf - .07 * H), (x, H * .26, zf - .01 * H), r * 1.15 * t, r * .72, col=lo)
    s.c('ff.L', (x, H * .26, zf - .01 * H), (x, H * .07, zf - .015 * H), r * .66, r * .55, col=lo)
    s.c('hu.L', (x * .72, H * .72, zh), (x, H * .50, zh + .10 * H), r * 2.7 * t, r * 1.5 * t, sq=(.75, 1, 1))
    s.c('hl.L', (x, H * .50, zh + .08 * H), (x, H * .29, zh - .11 * H), r * 1.45 * t, r * .7, col=lo)
    s.c('hf.L', (x, H * .29, zh - .11 * H), (x, H * .07, zh - .06 * H), r * .7, r * .56, col=lo)
    for b, z in (('ff.L', zf - .015 * H), ('hf.L', zh - .06 * H)):
        if foot == 'hoof': s.c(b, (x, H * .065, z), (x, r * .62, z + .025 * H), r * .62, r * .82, col=hoof, k=.012, hard=True)
        else:
            s.c(b, (x, H * .065, z), (x, r * .55, z + .05 * H), r * .62, r * .62, col=lo)
            for q in (-.45, 0, .45): s.c(b, (x + q * r, r * .42, z + .06 * H), (x + q * r * 1.15, r * .36, z + .09 * H), r * .36, r * .3, col=lo, k=r * .3)
    return s


def eyes(s, x, y, z, r, col='#0c0805', bone='head'): return s.c(bone, (x, y, z), (x, y, z), r, col=col, hard=True)


def goat(horns=True):
    s = Beast('quad', '#c9bba2', blend=.045); H = .72
    s.bone('hips', None, (0, .56, -.22)).bone('chest', 'hips', (0, .57, .02)).bone('neck', 'chest', (0, .64, .24)).bone('head', 'neck', (0, .86, .37)).bone('tail', 'hips', (0, .66, -.36))
    s.c('hips', (0, .56, -.24), (0, .53, -.05), .135, .165, sq=(.86, 1, 1)).c('chest', (0, .53, -.05), (0, .54, .2), .168, .145, sq=(.82, 1.05, 1)).c('hips', (0, .64, -.26), (0, .66, .1), .07, .06)
    quad(s, H, .19, -.25, .095, .026, lower='#6b5a48')
    s.c('neck', (0, .59, .22), (0, .84, .37), .1, .062, sq=(.75, 1, 1))
    s.c('head', (0, .875, .38), (0, .8, .54), .06, .034, sq=(.82, 1, 1)).c('head', (0, .785, .545), (0, .78, .56), .032, .026, col='#5a4638').c('head', (0, .83, .4), (0, .775, .5), .042, .026)
    if horns: s.c('head', (0, .755, .5), (0, .66, .5), .022, .005, col='#8d7c66', sq=(.8, 1, .8), k=.02)
    s.c('head', (.045, .9, .36), (.15, .875, .33), .02, .012, sq=(1, .5, 1), col='#8a745e', k=.015)
    for i in range(6 if horns else 0):
        a, b = i / 6, (i + 1) / 6; f = lambda t: (.026 + .05 * t, .925 + .13 * np.sin(t * 2.0), .365 - .17 * t * t - .02 * t); s.c('head', f(a), f(b), .0175 * (1 - a * .75), .0175 * (1 - b * .75), col='#6d5e48', hard=True, k=.006)
    eyes(s, .044, .872, .432, .0105, '#2a1c0c'); s.c('tail', (0, .67, -.36), (0, .73, -.42), .028, .014)
    def paint(P, c): d = step(np.abs(P[:, 0]) * 0 + P[:, 1], .70, .72) * step(P[:, 2], .26, .22) * (P[:, 2] > -.36); c = mix(c, hexc('#4a3a2c'), .75 * d * (np.abs(P[:, 0]) < .035)); n = fbm(P, 5, 3); return mix(c, hexc('#7a5e42'), step(n, .12, .3) * .85 * (P[:, 1] > .4))
    s.paint = paint; return s


def pig(tusks=True):
    s = Beast('quad', '#8a6a58', blend=.05); H = .62
    s.bone('hips', None, (0, .46, -.28)).bone('chest', 'hips', (0, .46, .02)).bone('neck', 'chest', (0, .47, .28)).bone('head', 'neck', (0, .47, .4)).bone('tail', 'hips', (0, .54, -.48))
    s.c('hips', (0, .45, -.3), (0, .41, 0), .175, .205, sq=(.88, 1, 1)).c('chest', (0, .41, 0), (0, .45, .24), .205, .175, sq=(.84, 1, 1))
    quad(s, H, .22, -.31, .105, .029, thick=1.12)
    s.c('neck', (0, .46, .26), (0, .465, .42), .165, .125, sq=(.88, 1, 1)); s.c('head', (0, .47, .42), (0, .395, .62), .118, .056, sq=(.85, 1, 1)).c('head', (0, .385, .63), (0, .372, .69), .054, .05, col='#a5776a').c('head', (0, .371, .69), (0, .37, .697), .05, .05, col='#b88878', k=.008)
    s.c('head', (.021, .378, .74), (.021, .376, .75), .011, .011, col='#3a2320', hard=True); s.c('head', (.045, .4, .45), (.03, .35, .58), .07, .04)
    s.c('head', (.075, .56, .42), (.115, .57, .53), .05, .02, sq=(.9, .35, 1), k=.02); eyes(s, .073, .478, .54, .0095)
    s.c('head', (.04, .355, .63), (.062, .4, .65), .01, .004, col='#d8cba4', hard=True) if tusks else None
    for i in range(7): f = lambda t: (.035 * np.sin(t * 7), .53 + .035 * np.cos(t * 7) - .02 * t, -.475 - .09 * t); s.c('tail', f(i / 7), f((i + 1) / 7), .012, .009, k=.008)
    def paint(P, c): n = fbm(P, 3.4, 8); c = mix(c, hexc('#2b211d'), step(n, .1, .22) * .92 * (P[:, 2] < .6)); return mix(c, hexc('#6b5136'), step(P[:, 1], .2, .05) * .75)
    s.paint = paint; return s


def dog():
    s = Beast('quad', '#a9793f', blend=.032); H = .56
    s.bone('hips', None, (0, .46, -.2)).bone('chest', 'hips', (0, .46, 0)).bone('neck', 'chest', (0, .52, .19)).bone('head', 'neck', (0, .67, .27)).bone('tail', 'hips', (0, .52, -.28)).bone('tail2', 'tail', (0, .6, -.42))
    s.c('hips', (0, .465, -.2), (0, .47, -.05), .085, .083, sq=(.85, 1, 1)).c('chest', (0, .455, -.02), (0, .43, .13), .1, .118, sq=(.76, 1.08, 1)).c('chest', (0, .53, -.1), (0, .54, .12), .045, .05)
    quad(s, H, .15, -.21, .062, .0185, foot='paw', lower='#b98f5a')
    s.c('neck', (0, .5, .16), (0, .655, .26), .076, .054, sq=(.85, 1, 1)); s.c('head', (0, .685, .28), (0, .675, .33), .062, .05, sq=(.92, .95, 1)).c('head', (0, .66, .35), (0, .645, .44), .035, .024, col='#5c3f24').c('head', (0, .635, .34), (0, .622, .42), .026, .017, col='#5c3f24')
    s.c('head', (0, .655, .462), (0, .653, .466), .0135, .0125, col='#0f0b0a', hard=True); s.c('head', (.04, .73, .27), (.062, .775, .275), .028, .01, sq=(.6, 1, 1), k=.012, col='#6b4826').c('head', (.062, .775, .28), (.068, .75, .32), .012, .006, k=.008, col='#6b4826')
    eyes(s, .031, .69, .353, .0085)
    s.c('tail', (0, .525, -.27), (0, .59, -.41), .024, .018).c('tail2', (0, .59, -.41), (0, .7, -.44), .018, .009)
    def paint(P, c): c = mix(c, hexc('#d9c09a'), step(P[:, 1], .4, .33) * (P[:, 1] > .22) * .8); c = mix(c, hexc('#5a3c20'), step(P[:, 1], .5, .56) * (P[:, 2] < .2) * .55); return mix(c, hexc('#efe5d2'), step(P[:, 1], .09, .05) * .9)
    s.paint = paint; return s


def cat():
    s = Beast('quad', '#8e7350', blend=.016, tex=512, tris=3800, bump_scale=1.6); H = .27
    s.bone('hips', None, (0, .215, -.11)).bone('chest', 'hips', (0, .215, 0)).bone('neck', 'chest', (0, .235, .1)).bone('head', 'neck', (0, .285, .14)).bone('tail', 'hips', (0, .235, -.16)).bone('tail2', 'tail', (0, .27, -.28))
    s.c('hips', (0, .21, -.11), (0, .2, 0), .046, .05, sq=(.86, 1, 1)).c('chest', (0, .2, 0), (0, .205, .08), .05, .046, sq=(.82, 1, 1)); quad(s, H, .078, -.115, .032, .0098, foot='paw')
    s.c('neck', (0, .22, .085), (0, .275, .13), .036, .031); s.c('head', (0, .295, .15), (0, .29, .165), .041, .036, sq=(1, .92, .95)).c('head', (0, .278, .186), (0, .276, .192), .019, .017, col='#d6c3a2').c('head', (0, .283, .209), (0, .283, .21), .0045, .0045, col='#7c4a44', hard=True)
    s.c('head', (.024, .322, .145), (.031, .352, .143), .015, .004, sq=(1, 1, .5), k=.006); eyes(s, .0175, .299, .1865, .0068, '#7d8a2c')
    s.c('head', (.0178, .299, .1925), (.0178, .299, .1925), .0026, col='#050505', hard=True)
    s.c('tail', (0, .235, -.155), (0, .255, -.27), .0135, .012).c('tail2', (0, .255, -.27), (0, .36, -.32), .012, .008)
    def paint(P, c): w = np.sin(P[:, 2] * 150 + fbm(P, 14, 2) * 4.5); t = np.sin(P[:, 1] * 170 + 1); leg = P[:, 1] < .13; c = mix(c, hexc('#2f2419'), step(np.where(leg, t, w), .25, .7) * .8 * (P[:, 2] < .17)); return mix(c, hexc('#dfcfb2'), step(P[:, 1], .175, .155) * ~leg * .85)
    s.paint = paint; return s


def donkey():
    s = Beast('quad', '#83796d', blend=.07); H = 1.16
    s.bone('hips', None, (0, .92, -.42)).bone('chest', 'hips', (0, .92, 0)).bone('neck', 'chest', (0, 1.0, .4)).bone('head', 'neck', (0, 1.36, .66)).bone('tail', 'hips', (0, 1.0, -.66)).bone('tail2', 'tail', (0, .74, -.72))
    s.c('hips', (0, .91, -.42), (0, .86, -.08), .215, .25, sq=(.86, 1, 1)).c('chest', (0, .86, -.08), (0, .87, .32), .252, .225, sq=(.8, 1.05, 1)).c('hips', (0, 1.03, -.44), (0, 1.02, .2), .1, .1); quad(s, H, .33, -.45, .14, .04, lower='#b3a99a')
    s.c('neck', (0, .95, .36), (0, 1.33, .64), .165, .098, sq=(.68, 1, 1)); s.c('head', (0, 1.36, .66), (0, 1.14, .9), .1, .064, sq=(.8, 1, 1)).c('head', (0, 1.115, .92), (0, 1.09, .95), .062, .053, col='#d4cabb').c('head', (0, 1.29, .68), (0, 1.12, .85), .075, .045)
    s.c('head', (.03, 1.105, .99), (.03, 1.1, .995), .011, .011, col='#2b2320', hard=True)
    s.c('head', (.055, 1.44, .62), (.1, 1.56, .6), .03, .042, sq=(.75, 1, .6), k=.02).c('head', (.1, 1.56, .6), (.13, 1.7, .6), .042, .012, sq=(.75, 1, .6), k=.02); eyes(s, .075, 1.33, .755, .018)
    for i in range(9): t = i / 8; s.c('neck' if t < .8 else 'head', (0, 1.1 + .35 * t, .36 + .2 * t), (0, 1.17 + .35 * t, .33 + .2 * t), .022, .018, col='#33291f', k=.018)
    s.c('tail', (0, 1.0, -.64), (0, .74, -.7), .034, .022).c('tail2', (0, .74, -.7), (0, .45, -.7), .03, .045, col='#33291f')
    def paint(P, c): c = mix(c, hexc('#cfc6b6'), step(P[:, 1], .74, .66) * (P[:, 1] > .5) * (P[:, 2] < .45) * .9); cr = np.maximum(step(np.abs(P[:, 0]), .03, .015) * (P[:, 1] > 1.05), step(np.abs(P[:, 2] - .22), .03, .015) * (P[:, 1] > .78)) * (P[:, 2] < .5); return mix(c, hexc('#2c241d'), cr * .85)
    s.paint = paint; return s


def cow(horns=True):
    s = Beast('quad', '#7a4024', blend=.08); H = 1.32
    s.bone('hips', None, (0, 1.0, -.55)).bone('chest', 'hips', (0, 1.0, 0)).bone('neck', 'chest', (0, 1.06, .5)).bone('head', 'neck', (0, 1.2, .82)).bone('tail', 'hips', (0, 1.2, -.86)).bone('tail2', 'tail', (0, .8, -.92))
    s.c('hips', (0, .98, -.56), (0, .9, -.05), .28, .335, sq=(.84, 1, 1)).c('chest', (0, .9, -.05), (0, .92, .42), .335, .29, sq=(.78, 1.08, 1)).c('hips', (0, 1.17, -.66), (0, 1.19, .3), .11, .13).c('hips', (.13, 1.14, -.62), (.13, 1.1, -.7), .09, .07)
    quad(s, H, .42, -.6, .19, .05); s.c('neck', (0, 1.02, .46), (0, 1.2, .8), .23, .145, sq=(.62, 1, 1)).c('neck', (0, .78, .5), (0, .98, .78), .08, .05, sq=(.35, 1, 1))
    s.c('head', (0, 1.24, .84), (0, 1.02, 1.12), .13, .082, sq=(.86, 1, 1)).c('head', (0, .995, 1.14), (0, .975, 1.165), .085, .075, col='#c79c82'); s.c('head', (.045, .995, 1.235), (.045, .99, 1.24), .014, .014, col='#241814', hard=True); eyes(s, .108, 1.19, .93, .021)
    s.c('head', (.1, 1.27, .8), (.27, 1.24, .77), .042, .03, sq=(1, .5, 1), k=.03)
    for i in range(7 if horns else 0): f = lambda t: (.075 + .30 * np.sin(t * 1.5), 1.325 + .22 * t * t, .8 + .1 * np.sin(t * 2.6)); s.c('head', f(i / 7), f((i + 1) / 7), .034 * (1 - .82 * i / 7), .034 * (1 - .82 * (i + 1) / 7), col='#cbb994' if i < 5 else '#2d241d', hard=True, k=.01)
    s.c('tail', (0, 1.2, -.84), (0, .8, -.9), .035, .02).c('tail2', (0, .8, -.9), (0, .55, -.9), .03, .05, col='#2a1b14')
    def paint(P, c): n = fbm(P, 1.9, 5); c = mix(c, hexc('#e6dccb'), step(n, .1, .17)); return mix(c, hexc('#e6dccb'), step(P[:, 1], .72, .62) * (P[:, 1] > .55) * .9)
    s.paint = paint; return s


def monkey():
    s = Beast('quad', '#3b2c22', blend=.022, tex=512, tris=4200); H = .3
    s.bone('hips', None, (0, .235, -.1)).bone('chest', 'hips', (0, .25, 0)).bone('neck', 'chest', (0, .285, .09)).bone('head', 'neck', (0, .33, .125)).bone('tail', 'hips', (0, .26, -.15)).bone('tail2', 'tail', (0, .33, -.29))
    s.c('hips', (0, .235, -.1), (0, .24, 0), .048, .05).c('chest', (0, .245, 0), (0, .26, .075), .052, .055); quad(s, H, .07, -.105, .044, .0125, foot='paw', lower='#1c1512')
    s.c('neck', (0, .275, .08), (0, .32, .115), .034, .03, col='#cdb795'); s.c('head', (0, .352, .118), (0, .35, .13), .04, .037, col='#cdb795', k=.01).c('head', (0, .376, .106), (0, .378, .104), .031, .031, col='#17110e', k=.006).c('head', (0, .336, .156), (0, .333, .168), .0175, .014, col='#c08e74', k=.006).c('head', (.012, .357, .152), (.011, .357, .153), .0135, .013, col='#c9a084', k=.005)
    s.c('head', (.044, .35, .125), (.05, .352, .125), .0125, .011, col='#b98a72', sq=(.6, 1, 1), k=.004); eyes(s, .0128, .3575, .1655, .0046)
    f = lambda t: (0, .26 + .26 * t - .06 * np.sin(t * 6), -.15 - .3 * t + .12 * t ** 3)
    for i in range(8): s.c('tail' if i < 4 else 'tail2', f(i / 8), f((i + 1) / 8), .0145, .012, col='#1c1512' if i > 5 else None)
    return s


# ------------------------------------------------------------- birds afoot
def bird(coat, L, stand, legs, legc, blend=None, **kw):
    """Shared bones; L = trunk length, stand = height of the hip."""
    s = Beast('bird', coat, bump='feather', blend=blend or L * .085, **{'tris': 3800, 'tex': 512, **kw}); y = stand
    s.bone('hips', None, (0, y, 0)).bone('tail', 'hips', (0, y + L * .05, -L * .42)); return s
def shanks(s, y, x, r, col, toe, zk=0, zt=0):
    s.bone('hu.L', 'hips', (x, y, 0), True).bone('hl.L', 'hu.L', (x, y * .62, zk), True).bone('hf.L', 'hl.L', (x, r, zt), True)
    s.c('hu.L', (x, y * .95, 0), (x, y * .62, zk), r * 3.2, r * 1.4).c('hl.L', (x, y * .62, zk), (x, r * 1.4, zt), r * 1.15, r, col=col, k=r)
    for a in (-.55, 0, .55, 3.14): l = toe * (.55 if a > 3 else 1); s.c('hf.L', (x, r * .9, zt), (x + np.sin(a) * l, r * .55, zt + np.cos(a) * l), r * .85, r * .5, col=col, k=r * .5)
def folded(s, y0, L, r, col, tip, x=None):
    """Wings at rest: a shoulder pad and long flights laid along the flank."""
    x = x or r * .86; s.c('hips', (x, y0 + r * .28, L * .22), (x * .92, y0 + r * .22, -L * .22), r * .5, r * .34, col=col, sq=(.36, 1, 1), k=r * .16)
    for i in range(6): t = i / 5; s.blade('hips', (x * 1.13 - r * .05 * t, y0 + r * (.52 - .5 * t), -L * .02), (x * .5, y0 + r * (.36 - .32 * t), -L * (.68 - .13 * t)), r * .34, col, tip, up=(1, .35, 0))


def hen(rooster=False):
    c = '#a4531f' if not rooster else '#8d2f14'; s = bird(c, .3, .17, .1, '#d1a03c'); y = .2
    s.bone('neck', 'hips', (0, y + .03, .09)).bone('head', 'neck', (0, y + .15, .145))
    s.c('hips', (0, y, -.05), (0, y - .005, .06), .078, .078, sq=(.86, 1, 1)).c('hips', (0, y + .05, -.12), (0, y, -.03), .036, .07); shanks(s, .15, .038, .0068, '#d1a03c', .042)
    s.c('neck', (0, y + .02, .075), (0, y + .14, .14), .052, .026, col='#c9772c' if not rooster else '#d99a34'); s.c('head', (0, y + .16, .147), (0, y + .158, .158), .0255, .0215, col='#b4421d'); s.c('head', (0, y + .154, .178), (0, y + .146, .204), .0095, .003, col='#d9b355', hard=True); eyes(s, .0185, y + .165, .163, .0046, '#1a0c05')
    k = 1.75 if rooster else 1
    for i in range(5): s.c('head', (0, y + .178, .172 - i * .011), (0, y + .178 + k * (.012 + .009 * np.sin(i / 4 * 3.1)), .172 - i * .0125), .0055, .0032, col='#c01a12', hard=True)
    s.c('head', (.006, y + .142, .172), (.007, y + .142 - .024 * k, .172), .0065, .008, col='#c01a12', hard=True, sq=(.6, 1, 1)); folded(s, y, .26, .08, '#7e3a14' if not rooster else '#5a1e10', '#2b1a10' if not rooster else '#0d2a22')
    for i in range(9):
        a = (i - 4) / 4
        if rooster: s.blade('tail', (a * .012, y + .055, -.12), (a * .05, y + .27 - abs(a) * .1, -.24 - .1 * (1 - abs(a))), .03, '#123a30', '#06110f', mir=False, up=(1, 0, .3), camber=.3)
        else: s.blade('tail', (a * .015, y + .055, -.12), (a * .045, y + .13 - abs(a) * .02, -.215), .032, '#6b3413', '#24140c', mir=False, up=(1, 0, .3))
    def paint(P, col): return mix(col, hexc('#2a150a'), step(np.sin(P[:, 2] * 260 + P[:, 1] * 120 + np.abs(P[:, 0]) * 160), .4, .9) * .45 * (P[:, 1] > .12) * (P[:, 1] < y + .1))
    s.paint = paint; return s


def pigeon():
    s = bird('#7d8794', .2, .1, .05, '#b0503f', tris=2600); y = .115
    s.bone('neck', 'hips', (0, y + .02, .06)).bone('head', 'neck', (0, y + .07, .09)); s.c('hips', (0, y, -.04), (0, y + .006, .045), .038, .044, sq=(.92, 1, 1)).c('hips', (0, y + .005, -.05), (0, y + .008, -.12), .03, .012, sq=(1, .5, 1)); shanks(s, .08, .02, .0036, '#b0503f', .022)
    s.c('neck', (0, y + .02, .05), (0, y + .075, .085), .032, .0195, col='#2f5a50'); s.c('head', (0, y + .088, .093), (0, y + .087, .1), .019, .0165, col='#5c6672'); s.c('head', (0, y + .083, .115), (0, y + .078, .131), .0052, .002, col='#2b2422', hard=True); eyes(s, .0145, y + .091, .101, .0035, '#b5481a'); folded(s, y, .19, .042, '#98a2ae', '#3a4048')
    for i in range(7): a = (i - 3) / 3; s.blade('tail', (a * .012, y + .01, -.09), (a * .032, y + .002, -.175), .02, '#6d7783', '#22262b', mir=False)
    s.paint = lambda P, c: mix(c, hexc('#23272c'), step(np.abs(np.abs(P[:, 2] + .055 + .4 * (P[:, 1] - y)) - .014), .0065, .004) * (np.abs(P[:, 0]) > .03)); return s


def gull():
    s = bird('#f1efe8', .36, .17, .1, '#c98f7c'); y = .195
    s.bone('neck', 'hips', (0, y + .02, .12)).bone('head', 'neck', (0, y + .085, .16)); s.c('hips', (0, y, -.07), (0, y + .012, .08), .056, .063, sq=(.9, 1, 1)).c('hips', (0, y + .01, -.09), (0, y + .02, -.21), .045, .014, sq=(1, .5, 1)); shanks(s, .13, .03, .0055, '#c98f7c', .035)
    s.c('neck', (0, y + .02, .09), (0, y + .085, .155), .046, .032); s.c('head', (0, y + .105, .165), (0, y + .102, .18), .0325, .027).c('head', (0, y + .096, .205), (0, y + .092, .243), .0105, .007, col='#e0a92f', hard=True).c('head', (0, y + .092, .243), (0, y + .08, .25), .0065, .003, col='#c43a1d', hard=True); eyes(s, .0235, y + .111, .186, .0045); folded(s, y + .008, .35, .06, '#9aa3ab', '#15171a')
    for i in range(7): a = (i - 3) / 3; s.blade('tail', (a * .018, y + .018, -.17), (a * .04, y + .006, -.27), .03, '#f4f2ec', mir=False)
    return s


def pelican():
    s = bird('#7b6a58', .62, .3, .14, '#4a4038', tris=4400, tex=1024); y = .36
    s.bone('neck', 'hips', (0, y + .06, .2)).bone('head', 'neck', (0, y + .36, .2)); s.c('hips', (0, y, -.12), (0, y + .025, .13), .115, .12, sq=(.88, 1, 1)).c('hips', (0, y + .02, -.16), (0, y + .02, -.33), .09, .03, sq=(1, .5, 1)); shanks(s, .24, .06, .012, '#4a4038', .075)
    f = lambda t: (0, y + .05 + .33 * t, .16 + .1 * np.sin(t * 3.1) - .02 * t)
    for i in range(6): s.c('neck', f(i / 6), f((i + 1) / 6), .062 - .024 * i / 6, .062 - .024 * (i + 1) / 6, col='#6b3a20' if i < 5 else '#efe6d0')
    s.c('head', (0, y + .39, .17), (0, y + .385, .2), .044, .037, col='#efe2bd'); s.c('head', (0, y + .375, .22), (0, y + .2, .48), .0165, .01, col='#a08a6c', hard=True, sq=(1.3, 1, 1)); s.c('head', (0, y + .35, .215), (0, y + .195, .46), .03, .007, col='#5a4c3a', sq=(.65, 1, 1), k=.012); eyes(s, .033, y + .395, .205, .006, '#cfd6d0'); folded(s, y + .01, .6, .12, '#8d7d69', '#2a231d')
    for i in range(7): a = (i - 3) / 3; s.blade('tail', (a * .03, y + .03, -.28), (a * .07, y + .01, -.4), .045, '#77685a', '#4a4038', mir=False)
    return s


def wader(coat, y, neck, neckc, bill, headc, legc, thick=1, hook=False):
    s = bird(coat, .42, y, .3, legc, tris=4200, tex=1024 if hook else 512); b = y + .03
    s.bone('neck', 'hips', (0, b + .03, .13)).bone('neck2', 'neck', (0, b + neck * .5, .17)).bone('head', 'neck2', (0, b + neck, .2)); s.c('hips', (0, b, -.09), (0, b + .02, .08), .07 * thick, .072 * thick, sq=(.82, 1, 1)).c('hips', (0, b, -.12), (0, b - .02, -.24), .05, .018, sq=(1, .6, 1))
    shanks(s, y, .035, .0068, legc, .055, zk=-.02, zt=.01); f = lambda t: (0, b + .02 + neck * t, .12 + .085 * np.sin(t * 5.6) * (1 - t * .4) + .07 * t)
    for i in range(10): s.c('neck' if i < 5 else 'neck2', f(i / 10), f((i + 1) / 10), .034 * thick * (1 - i / 10 * .55), .034 * thick * (1 - (i + 1) / 10 * .55), col=neckc)
    h = f(1); s.c('head', h, (0, h[1] - .002, h[2] + .03), .0235, .019, col=headc)
    if hook: s.c('head', (0, h[1] - .006, h[2] + .045), (0, h[1] - .035, h[2] + .088), .0145, .0135, col='#e9c0b0', hard=True).c('head', (0, h[1] - .035, h[2] + .088), (0, h[1] - .075, h[2] + .085), .0135, .005, col='#141010', hard=True)
    else: s.c('head', (0, h[1] - .002, h[2] + .042), (0, h[1] - .012, h[2] + .15), .0095, .0025, col=bill, hard=True)
    eyes(s, .0165, h[1] + .005, h[2] + .024, .0042, '#e0c23c' if not hook else '#e8dca8'); folded(s, b, .42, .073 * thick, coat, '#1a1414' if hook else '#d9d9d2')
    for i in range(5): a = (i - 2) / 2; s.blade('tail', (a * .015, b - .01, -.2), (a * .035, b - .05, -.3), .035, coat, mir=False)
    return s
egret = lambda: wader('#f6f4ee', .34, .3, '#f6f4ee', '#1b1a18', '#f6f4ee', '#1b1a18')
flamingo = lambda: wader('#ee8877', .62, .5, '#f09a88', None, '#ef8f7e', '#d87a72', 1.12, True)


def macaw():
    s = bird('#c41f14', .3, .1, .04, '#4a4644', tris=3400); y = .15
    s.bone('neck', 'hips', (0, y + .08, .02)).bone('head', 'neck', (0, y + .15, .035)); s.c('hips', (0, y - .02, -.035), (0, y + .06, .01), .05, .054, sq=(.92, 1, 1)); shanks(s, .1, .025, .0068, '#4a4644', .028)
    s.c('neck', (0, y + .07, .01), (0, y + .14, .03), .049, .041); s.c('head', (0, y + .165, .035), (0, y + .165, .048), .0425, .036).c('head', (.018, y + .158, .063), (.018, y + .156, .066), .022, .02, col='#efe6dc', k=.006)
    for i in range(5): f = lambda t: (0, y + .175 - .065 * t * t, .083 + .034 * np.sin(t * 2.4)); s.c('head', f(i / 5), f((i + 1) / 5), .019 * (1 - .8 * i / 5), .019 * (1 - .8 * (i + 1) / 5), col='#e8dcc0' if i < 3 else '#191512', hard=True, k=.005)
    s.c('head', (0, y + .135, .073), (0, y + .125, .088), .0135, .009, col='#15110f', hard=True); eyes(s, .0365, y + .172, .062, .0048, '#e8d27a')
    s.c('hips', (.05, y + .07, .0), (.043, y - .04, -.075), .032, .02, col='#c41f14', sq=(.4, 1, 1), k=.012)
    for i in range(6): t = i / 5; c = ('#e4b21c', '#e4b21c', '#2f7a3a', '#1f4fa8', '#1f4fa8', '#1f4fa8')[i]; s.blade('hips', (.057 - .004 * t, y + .02 - .012 * i, -.02 - .006 * i), (.03, y - .075 - .018 * i, -.1 - .015 * i), .03, c, up=(1, .2, -.3))
    for i in range(7): a = (i - 3) / 3; s.blade('tail', (a * .012, y - .04, -.07), (a * .03, y - .27 - .12 * (1 - abs(a)), -.22 - .06 * (1 - abs(a))), .022, '#c41f14', '#1f4fa8' if abs(a) > .6 else '#a81810', mir=False, up=(0, .7, -.7))
    return s


# ------------------------------------------------------------- birds aloft
def flyer(coat, body, r, span, chord, wingc, tipc, head, tailn, taill, tailc, under=None, fork=0, legs=None, **kw):
    """Wings spread flat: arm in three bones with fanned flight feathers."""
    s = Beast('flyer', coat, bump='feather', blend=r * .7, **{'tris': 4200, 'tex': 1024, **kw}); L = body
    s.bone('hips', None, (0, 0, 0)).bone('neck', 'hips', (0, .01, L * .3)).bone('head', 'neck', (0, .02, L * .5)).bone('tail', 'hips', (0, 0, -L * .4))
    A, B, C, D = (r * .6, r * .4, L * .2), (span * .16, r * .5, L * .3), (span * .34, r * .5, L * .27 + chord * .3), (span * .5, r * .4, L * .1)
    s.bone('w1.L', 'hips', A, True).bone('w2.L', 'w1.L', B, True).bone('w3.L', 'w2.L', C, True)
    s.c('hips', (0, 0, -L * .3), (0, 0, L * .2), r * .75, r, sq=(1, .9, 1)).c('hips', (0, 0, -L * .3), (0, r * .1, -L * .48), r * .7, r * .2, sq=(1, .5, 1)); head(s, L)
    q = chord * .14; s.c('w1.L', A, B, q * 1.25, q, col=wingc, sq=(1, .45, 1)).c('w2.L', B, C, q, q * .6, col=wingc, sq=(1, .42, 1)).c('w3.L', C, (D[0] * .86, D[1], D[2] + chord * .16), q * .6, q * .22, col=wingc, sq=(1, .5, 1))
    A, B, C, D = map(np.array, (A, B, C, D)); n = 9
    for lay, (k, up) in enumerate(((1.0, 0), (.52, .006 + q * .22))):
        for i in range(n):  # inner and outer secondaries
            t = i / (n - 1); a = A + (B - A) * t * 2 if t < .5 else B + (C - B) * (t * 2 - 1); d = chord * (1.04 - .1 * t) * k; s.blade('w1.L' if t < .5 else 'w2.L', a + [0, up, -q * .2], a + [span * .012 * t, up - .012 * k, -d], span * .5 / n * .95, wingc if lay else (under or wingc), None if lay else (tailc if not under else tipc), camber=.1)
        for i in range(n):  # primaries fan to the tip
            t = i / (n - 1); a = C + (np.array([D[0] * .84, D[1], D[2] + chord * .16]) - C) * t; ang = t * 1.18; d = chord * (1.0 + .42 * t - .5 * t ** 6) * k; s.blade('w3.L', a + [0, up, 0], a + [np.sin(ang) * d, up - .012 * k, -np.cos(ang) * d], chord * .17, wingc if lay else (under or wingc), wingc if lay else tipc, camber=.08)
    for i in range(tailn): a = (i / (tailn - 1) - .5) * 2; s.blade('tail', (a * r * .3, r * .1, -L * .4), (a * r * (1.1 + fork), 0, -L * .45 - taill * (1 - (1 - abs(a)) * fork * .75 if fork else 1 - abs(a) * .12)), r * .6, tailc, mir=False)
    return s
def _gullhead(s, L):
    s.c('neck', (0, 0, L * .22), (0, .012, L * .42), .042, .031).c('head', (0, .015, L * .45), (0, .013, L * .5), .031, .026).c('head', (0, .008, L * .56), (0, .0, L * .68), .0095, .004, col='#e0a92f', hard=True); eyes(s, .0225, .021, L * .505, .0042)
gull_fly = lambda: flyer('#f3f1ea', .36, .055, 1.28, .19, '#a4adb5', '#121416', _gullhead, 7, .1, '#f5f3ee', under='#e9ebea')
def _pelhead(s, L):
    f = lambda t: (0, .02 + .07 * np.sin(t * 3.14), L * .22 + L * .18 * np.sin(t * 1.57))
    for i in range(5): s.c('neck', f(i / 5), f((i + 1) / 5), .072 - .02 * i / 5, .07 - .024 * i / 5, col='#7a4526')
    s.c('head', (0, .055, L * .42), (0, .05, L * .47), .046, .036, col='#efe2bd').c('head', (0, .035, L * .51), (0, -.02, L * .95), .017, .008, col='#a08a6c', hard=True, sq=(1.4, 1, 1)).c('head', (0, .0, L * .5), (0, -.035, L * .9), .035, .006, col='#5a4c3a', sq=(.65, 1, 1), k=.012); eyes(s, .034, .06, L * .48, .006, '#cfd6d0')
pelican_fly = lambda: flyer('#7b6a58', .66, .115, 2.1, .34, '#8d7d69', '#1f1a16', _pelhead, 7, .11, '#5d5146', under='#6b5e50')
def _frihead(s, L):
    s.c('neck', (0, 0, L * .2), (0, .012, L * .4), .05, .034, col='#15120f').c('neck', (0, -.03, L * .33), (0, -.045, L * .38), .034, .032, col='#b81c14').c('head', (0, .015, L * .43), (0, .01, L * .5), .032, .026, col='#17130f').c('head', (0, .006, L * .54), (0, -.01, L * .72), .0095, .005, col='#8d8a86', hard=True).c('head', (0, -.01, L * .72), (0, -.028, L * .73), .005, .003, col='#8d8a86', hard=True); eyes(s, .024, .02, L * .49, .004)
frigate_fly = lambda: flyer('#17140f', .6, .062, 2.25, .24, '#1d1a16', '#0c0b0a', _frihead, 6, .34, '#12100e', fork=.95)
def _machead(s, L):
    s.c('neck', (0, 0, L * .2), (0, .01, L * .36), .048, .042).c('head', (0, .012, L * .4), (0, .01, L * .44), .042, .035); s.c('head', (.018, .006, L * .5), (.018, .005, L * .51), .021, .019, col='#efe6dc', k=.006)
    for i in range(4): f = lambda t: (0, .018 - .05 * t * t, L * .56 + .035 * np.sin(t * 2.3)); s.c('head', f(i / 4), f((i + 1) / 4), .018 * (1 - .8 * i / 4), .018 * (1 - .8 * (i + 1) / 4), col='#e8dcc0' if i < 2 else '#191512', hard=True, k=.005)
    eyes(s, .035, .02, L * .49, .0045, '#e8d27a')
macaw_fly = lambda: flyer('#c41f14', .32, .052, 1.05, .19, '#c41f14', '#1f4fa8', _machead, 7, .42, '#b81a12', under='#e0a81c', fork=0)


# ------------------------------------------------------------- crawlers
def iguana():
    s = Beast('crawl', '#6e7a48', bump='scale', blend=.022, tris=4600, rough=.7); y = .085
    s.bone('hips', None, (0, y, -.16)).bone('chest', 'hips', (0, y, .02)).bone('neck', 'chest', (0, y + .01, .17)).bone('head', 'neck', (0, y + .045, .25)); pts = [(-.24, .038), (-.4, .031), (-.58, .023), (-.78, .015), (-1.0, .004)]
    for i in range(4): s.bone(f'tail{i + 1}', 'hips' if i == 0 else f'tail{i}', (0, y - .018 * i, pts[i][0])).c(f'tail{i + 1}', (0, y - .018 * i, pts[i][0]), (0, max(.012, y - .018 * (i + 1)), pts[i + 1][0]), pts[i][1], pts[i + 1][1], sq=(.8, 1, 1))
    s.c('hips', (0, y, -.24), (0, y - .008, -.05), .044, .062, sq=(1.1, .9, 1)).c('chest', (0, y - .008, -.05), (0, y + .004, .14), .063, .05, sq=(1.08, .92, 1)); s.c('neck', (0, y + .005, .14), (0, y + .045, .235), .046, .035).c('neck', (0, y - .01, .2), (0, y + .01, .27), .034, .018, sq=(.35, 1.3, 1), col='#7d7a4c')
    s.c('head', (0, y + .052, .25), (0, y + .035, .325), .037, .021, sq=(.95, .9, 1)).c('head', (.02, y + .035, .255), (.022, y + .034, .262), .022, .02, col='#8f9a6a'); eyes(s, .0295, y + .062, .283, .0062, '#c08a2c'); s.c('head', (.0345, y + .062, .283), (.0345, y + .062, .283), .0022, col='#050505', hard=True); s.c('head', (.009, y + .043, .345), (.009, y + .043, .346), .003, col='#1a1a10', hard=True)
    for b, par, z, n in (('f', 'chest', .1, 1), ('h', 'hips', -.19, -1)):
        s.bone(f'{b}u.L', par, (.045, y, z), True).bone(f'{b}l.L', f'{b}u.L', (.125, y + .005, z - n * .02), True); s.c(f'{b}u.L', (.04, y - .005, z), (.125, y + .005, z - .025 * n), .026 if n < 0 else .021, .016).c(f'{b}l.L', (.125, y + .005, z - .025 * n), (.14, .014, z + .03), .0155, .009)
        for a in (-.7, -.25, .2, .65, 1.15): s.c(f'{b}l.L', (.14, .012, z + .03), (.14 + np.sin(a) * .055, .005, z + .03 + np.cos(a) * .058), .0062, .0028, k=.006, col='#5a6238')
    for i in range(30): t = i / 29; z = .22 - t * .62; h = .05 * np.sin(min(1, t * 2.2 + .25) * 2.2) * (1 - t * .6); yy = y + (.05 if z > .14 else .052 if z > -.2 else .045 - (-.2 - z) * .1); s.c('neck' if z > .15 else 'chest' if z > -.05 else 'hips' if z > -.24 else 'tail1', (0, yy, z), (0, yy + h, z - .018), .0055, .0018, col='#b07a44', k=.005)
    def paint(P, c): b = step(np.sin(P[:, 2] * 34 + fbm(P, 9, 1) * 1.2), .3, .8); c = mix(c, hexc('#2f3526'), b * .75 * (P[:, 2] < .14)); return mix(c, hexc('#a8a878'), step(P[:, 1], .06, .035) * .5)
    s.paint = paint; return s


def turtle():
    s = Beast('turtle', '#6d6a4a', bump='shell', blend=.03, rough=.55); y = .16
    s.bone('hips', None, (0, y, 0)).bone('neck', 'hips', (0, y - .02, .4)).bone('head', 'neck', (0, y, .5))
    s.c('hips', (0, y - .01, -.12), (0, y + .012, .1), .34, .37, col='#5a3f22', sq=(1, .42, 1.12)).c('hips', (0, y - .05, -.2), (0, y - .05, .16), .3, .32, col='#cdbd8a', sq=(1, .28, 1.1)).c('hips', (0, y - .02, -.4), (0, y - .035, -.56), .1, .02, col='#5a3f22', sq=(1.2, .4, 1))
    s.c('neck', (0, y - .03, .36), (0, y - .005, .5), .09, .075).c('head', (0, y, .5), (0, y - .008, .6), .078, .046, sq=(.86, 1, 1)).c('head', (0, y - .005, .635), (0, y - .028, .652), .022, .01, col='#3a3222', hard=True); eyes(s, .054, y + .02, .575, .0115)
    s.bone('fu.L', 'hips', (.26, y - .04, .28), True).bone('fl.L', 'fu.L', (.5, y - .07, .3), True).bone('hu.L', 'hips', (.2, y - .05, -.36), True)
    s.c('fu.L', (.24, y - .035, .27), (.5, y - .07, .31), .085, .075, sq=(1, .34, 1)).c('fl.L', (.5, y - .07, .31), (.72, y - .11, .04), .075, .022, sq=(1, .3, 1)).c('hu.L', (.18, y - .05, -.34), (.34, y - .1, -.54), .075, .055, sq=(1, .32, 1))
    def paint(P, c):
        shell = (P[:, 1] > y - .02) & ((P[:, 0] / .37) ** 2 + ((P[:, 2] + .01) / .53) ** 2 < 1.05); seed = [(0, z) for z in (-.38, -.19, 0, .19, .36)] + [(sx * .2, z) for z in (-.28, -.09, .1, .27) for sx in (-1, 1)] + [(sx * .37, z) for z in (-.3, -.1, .1, .3) for sx in (-1, 1)]
        d = np.sort(np.stack([np.hypot(P[:, 0] - a, P[:, 2] - b) for a, b in seed]), 0); edge = step(d[1] - d[0], .022, .006); ray = step(fbm(P, 16, 4), .05, .4); c = np.where(shell[:, None], mix(mix(np.tile(hexc('#6a4522'), (len(P), 1)), hexc('#c08a44'), ray * .7), hexc('#1d130b'), edge * .9), c)
        d2 = fbm(P, 26, 9); return np.where(shell[:, None], c, np.where((P[:, 1] > y - .09)[:, None], mix(c, hexc('#2c2a1c'), step(d2, -.1, .15) * .85), hexc('#cdbd8a')))
    s.paint = paint; return s


def crab():
    s = Beast('crab', '#a8401f', bump='shell', blend=.007, tris=3600, tex=512, rough=.5); y = .055
    s.bone('hips', None, (0, y, 0)); s.c('hips', (.022, y, 0), (.03, y + .002, .004), .034, .032, sq=(1.15, .55, .9), k=.02).c('hips', (0, y - .01, -.01), (0, y - .01, .01), .034, .034, sq=(1, .5, 1), col='#e2b488')
    s.c('hips', (.014, y + .014, .03), (.017, y + .036, .036), .0035, .0032, col='#7a2f18', k=.003).c('hips', (.017, y + .038, .036), (.017, y + .042, .036), .0058, col='#0a0806', hard=True)
    for i in range(4):
        a = (-.62, -.2, .22, .64)[i]; ca, sa = np.cos(a), np.sin(a); b = f'g{i + 1}'; p0, p1, p2 = (.045, y - .006, .022 * (i - 1.5) * -1), (.045 + .055 * ca, y + .03, -.055 * sa + .02 * (1.5 - i)), (.045 + .105 * ca, .004, -.11 * sa + .02 * (1.5 - i)); s.bone(b + 'u.L', 'hips', p0, True).bone(b + 'l.L', b + 'u.L', p1, True); s.c(b + 'u.L', p0, p1, .0068, .0062, col='#b5522a', k=.004).c(b + 'l.L', p1, p2, .0056, .0014, col='#d9a06a', k=.004)
    s.bone('fu.L', 'hips', (.045, y, .025), True).bone('fl.L', 'fu.L', (.078, y + .004, .052), True); s.c('fu.L', (.042, y, .022), (.078, y + .004, .052), .008, .009, k=.004).c('fl.L', (.078, y + .004, .052), (.062, y + .004, .092), .013, .0165, sq=(1, .75, 1), k=.004).c('fl.L', (.058, y + .004, .1), (.036, y + .004, .124), .0085, .002, col='#e8c9a0', k=.004).c('fl.L', (.07, y + .004, .1), (.05, y + .004, .13), .0085, .002, col='#e8c9a0', k=.004)
    s.paint = lambda P, c: mix(c, hexc('#4a1a0e'), step(fbm(P, 60, 3), .1, .35) * .6 * (P[:, 1] > y)); return s


# ------------------------------------------------------------- swimmers
def spine(s, pts, col=None, sq=(1, 1, 1)):
    """pts: (z, y, radius); bones spread along them nose-ward from the middle."""
    n = len(pts)
    for i in range(n - 1): s.c(s._bone(pts[i][0], pts[i + 1][0]), (0, pts[i][1], pts[i][0]), (0, pts[i + 1][1], pts[i + 1][0]), pts[i][2], pts[i + 1][2], col=col, sq=sq)
def swimmer(coat, zs, **kw):
    s = Beast('swim', coat, bump='skin', rough=.28, **kw); names = ['hips', 'tail1', 'tail2', 'tail3']
    s.bone('hips', None, (0, 0, zs[0])).bone('head', 'hips', (0, 0, zs[1]))
    for i, z in enumerate(zs[2:]): s.bone(names[i + 1], names[i], (0, 0, z))
    def pick(a, b): m = (a + b) / 2; return 'head' if m > zs[1] else 'hips' if m > zs[2] else 'tail1' if m > zs[3] else 'tail2' if m > zs[4] else 'tail3'
    s._bone = pick; return s


def dolphin():
    s = swimmer('#5d6975', (.1, .55, -.3, -.65, -.95), blend=.06, tris=4200); spine(s, [(-1.05, 0, .035), (-.8, 0, .07), (-.45, 0, .15), (-.05, .01, .205), (.35, .01, .2), (.62, 0, .15), (.78, .01, .115)])
    s.c('head', (0, -.02, .84), (0, -.045, 1.08), .058, .03, sq=(1, .75, 1), k=.03); s.c('hips', (0, .17, .02), (0, .4, -.17), .075, .012, sq=(.22, 1, 1), k=.04).c('hips', (0, .17, -.1), (0, .3, -.17), .06, .015, sq=(.22, 1, 1), k=.03)
    s.c('hips', (.14, -.1, .42), (.38, -.24, .22), .062, .014, sq=(1, .3, 1), k=.03); s.c('tail3', (0, 0, -1.03), (.27, 0, -1.2), .06, .012, sq=(1, .24, 1), k=.03, mir=True); eyes(s, .105, .0, .75, .011)
    def paint(P, c): b = P[:, 1] + .06 * np.sin(P[:, 2] * 2.2); c = mix(c, hexc('#a5adb2'), step(b, .03, -.03)); return mix(c, hexc('#e4e4de'), step(b, -.07, -.12))
    s.paint = paint; return s


def shark():
    s = swimmer('#5f6864', (.2, .8, -.4, -.85, -1.25), blend=.07, tris=4400); s.rough = .45; spine(s, [(-1.45, .02, .04), (-1.1, .0, .085), (-.6, 0, .17), (-.05, 0, .25), (.45, 0, .25), (.85, 0, .19), (1.2, -.01, .085)], sq=(.95, .95, 1)); fin = dict(k=.04)
    s.c('hips', (0, .2, .2), (0, .52, -.06), .13, .015, sq=(.16, 1, 1), **fin).c('tail1', (0, .1, -.72), (0, .2, -.83), .05, .01, sq=(.2, 1, 1), **fin).c('hips', (.17, -.08, .42), (.62, -.2, .06), .11, .018, sq=(1, .2, 1), **fin).c('tail1', (.08, -.1, -.5), (.2, -.17, -.66), .055, .012, sq=(1, .25, 1), **fin)
    s.c('tail3', (0, .03, -1.42), (0, .46, -1.8), .085, .014, sq=(.2, 1, 1), **fin).c('tail3', (0, 0, -1.42), (0, -.24, -1.62), .06, .012, sq=(.2, 1, 1), **fin); eyes(s, .135, .035, .96, .014)
    for i in range(5): s.c('head', (.215, .06, .62 - i * .045), (.215, -.06, .6 - i * .045), .0045, col='#2b302e', hard=True)
    s.c('head', (.09, -.1, .92), (0, -.085, 1.05), .012, col='#3a2524', hard=True)
    def paint(P, c): c = mix(c, hexc('#dad9cf'), step(P[:, 1] + .025 * fbm(P, 5, 2), -.05, -.085)); return mix(c, hexc('#434b47'), step(np.sin(P[:, 2] * 15 + fbm(P, 4, 1) * 2), .5, .9) * .5 * (P[:, 1] > .02))
    s.paint = paint; return s


def whale():
    s = swimmer('#2b3138', (1.0, 3.6, -1.6, -3.8, -5.4), blend=.35, tris=6500); s.rough = .35
    spine(s, [(-6.0, .1, .16), (-4.6, .1, .36), (-2.6, .05, .82), (-.4, 0, 1.28), (1.8, 0, 1.42), (3.6, .05, 1.2), (5.0, .1, .78), (6.0, .1, .34)], sq=(.98, .92, 1)); s.c('head', (0, -.75, 3.0), (0, -.35, 5.4), .85, .35, sq=(1.05, .7, 1)); fin = dict(k=.2)
    s.c('hips', (1.1, -.5, 2.6), (3.4, -1.2, .6), .42, .12, sq=(1, .28, 1), **fin).c('tail1', (0, .75, -2.1), (0, 1.15, -2.7), .3, .06, sq=(.3, 1, 1), **fin).c('tail3', (0, .1, -5.9), (1.7, .1, -7.0), .36, .06, sq=(1, .22, 1), mir=True, **fin).c('tail3', (.5, .1, -6.2), (1.0, .1, -6.9), .3, .12, sq=(1, .2, 1), **fin); eyes(s, 1.02, -.25, 3.9, .07)
    for i in range(24): a = i * 2.4; t = i / 24; s.c('head', (.55 * np.sin(a) * (1 - .4 * t), .75 - .3 * t + .12 * np.cos(a), 4.0 + 1.9 * t), (.55 * np.sin(a) * (1 - .4 * t), .78 - .3 * t + .12 * np.cos(a), 4.0 + 1.9 * t), .06, k=.05)
    def paint(P, c): g = (P[:, 1] < -.25) & (P[:, 2] > -.6); c = mix(c, hexc('#c9ccc8'), step(P[:, 1] + .3 * fbm(P, .9, 2), -.75, -1.05)); c = np.where((g & (np.sin(np.arctan2(P[:, 0], -P[:, 1]) * 26) > .55))[:, None], c * .35, c); arm = (np.abs(P[:, 0]) > 1.45) & (P[:, 2] > -1); c = np.where(arm[:, None], mix(c, hexc('#dadbd6'), step(fbm(P, 1.6, 7), -.2, .1)), c); return mix(c, hexc('#b8b5a8'), step(fbm(P, 3.5, 6), .42, .52) * .8)
    s.paint = paint; return s


def manta():
    s = Beast('manta', '#20262b', bump='skin', rough=.35, blend=.12, tris=4200); s.bone('hips', None, (0, 0, 0)).bone('head', 'hips', (0, 0, .5)).bone('w1.L', 'hips', (.35, 0, .1), True).bone('w2.L', 'w1.L', (.95, .02, 0), True).bone('tail1', 'hips', (0, 0, -.6)).bone('tail2', 'tail1', (0, 0, -1.1))
    s.c('hips', (0, 0, -.45), (0, .01, .4), .22, .34, sq=(1.2, .5, 1)).c('head', (0, 0, .5), (0, 0, .62), .26, .2, sq=(1.5, .42, 1)).c('w1.L', (.3, 0, .1), (.95, .015, .02), .5, .33, sq=(1, .13, 1)).c('w2.L', (.95, .015, .02), (1.75, .03, -.35), .33, .05, sq=(1, .13, 1)).c('head', (.24, -.01, .7), (.2, -.05, .98), .06, .035, sq=(.4, 1, 1), k=.05).c('tail1', (0, 0, -.55), (0, 0, -1.1), .05, .015).c('tail2', (0, 0, -1.1), (0, 0, -1.7), .014, .006); eyes(s, .36, .02, .66, .022)
    def paint(P, c): c = mix(c, hexc('#c9ccc8'), step(np.hypot((np.abs(P[:, 0]) - .36) * .75, P[:, 2] - .36 + .5 * (np.abs(P[:, 0]) - .36) ** 2) + .05 * fbm(P, 4, 1), .2, .1) * (P[:, 1] > .02) * .8); c = mix(c, hexc('#e2e3de'), (P[:, 1] < -.015) * 1.0); return mix(c, hexc('#2a2f34'), step(fbm(P, 9, 3), .32, .4) * (P[:, 1] < -.015) * .9)
    s.paint = paint; return s


# ------------------------------------------------------------- the wild shore and forest
def cells(P, s, seed=3):
    """Distance to the nearest scattered point, and how much nearer it is than the next."""
    q = P * s; i = np.floor(q).astype(np.int64); f = q - i; a, b = np.full(len(P), 9.0), np.full(len(P), 9.0)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                n = (i[:, 0] + dx) * 374761393 + (i[:, 1] + dy) * 668265263 + (i[:, 2] + dz) * 1440662683 + seed * 9973; o = []
                for k in range(3): n = (n ^ (n >> 13)) * 1274126177 + k * 7919; o.append(((n ^ (n >> 16)) & 0xffff) / 65535)
                d = np.sqrt((dx + .15 + .7 * o[0] - f[:, 0]) ** 2 + (dy + .15 + .7 * o[1] - f[:, 1]) ** 2 + (dz + .15 + .7 * o[2] - f[:, 2]) ** 2); b = np.where(d < a, a, np.minimum(b, d)); a = np.minimum(a, d)
    return a, b - a


def deer(antlers=True):
    s = Beast('quad', '#9a6a42', blend=.04, tris=5200); H = .84
    s.bone('hips', None, (0, .66, -.27)).bone('chest', 'hips', (0, .665, .02)).bone('neck', 'chest', (0, .76, .25)).bone('head', 'neck', (0, 1.08, .4)).bone('tail', 'hips', (0, .76, -.41))
    s.c('hips', (0, .665, -.27), (0, .63, -.05), .135, .145, sq=(.8, 1, 1)).c('chest', (0, .63, -.05), (0, .645, .2), .15, .135, sq=(.76, 1.1, 1)).c('hips', (0, .74, -.28), (0, .755, .12), .06, .055); quad(s, H, .19, -.29, .082, .0205, hoof='#1a1512')
    s.c('neck', (0, .7, .2), (0, 1.04, .38), .1, .054, sq=(.72, 1, 1)); s.c('head', (0, 1.1, .4), (0, 1.035, .55), .058, .034, sq=(.84, 1, 1)).c('head', (0, 1.03, .56), (0, 1.015, .605), .03, .024, col='#c9b79c').c('head', (0, 1.03, .618), (0, 1.022, .625), .0155, .013, col='#17120f', hard=True)
    s.c('head', (.04, 1.125, .372), (.088, 1.168, .345), .017, .034, sq=(1, 1, .42), col='#8a6242', k=.012).c('head', (.088, 1.168, .345), (.14, 1.222, .32), .034, .009, sq=(1, 1, .42), col='#7a553a', k=.012).c('head', (.085, 1.163, .357), (.118, 1.197, .341), .018, .009, sq=(1, 1, .4), col='#d9c4a8', k=.006); eyes(s, .044, 1.095, .455, .0125, '#120a06')
    for p, q, r0, r1 in (((.026, 1.145, .385), (.07, 1.24, .33), .0125, .01), ((.07, 1.24, .33), (.125, 1.32, .36), .01, .008), ((.125, 1.32, .36), (.12, 1.38, .44), .008, .003), ((.07, 1.24, .33), (.075, 1.33, .28), .008, .003), ((.112, 1.3, .35), (.15, 1.38, .33), .007, .003)): antlers and s.c('head', p, q, r0, r1, col='#8f7a5c', hard=True, k=.005)
    s.c('tail', (0, .77, -.41), (0, .66, -.48), .034, .016, sq=(1, 1, .6))
    def paint(P, c): c = mix(c, hexc('#e6dcc8'), step(P[:, 1], .57, .5) * step(P[:, 1], .4, .47) * step(np.abs(P[:, 0]), .085, .06)); c = mix(c, hexc('#e6dcc8'), step(np.abs(P[:, 0]), .055, .03) * (P[:, 2] < -.4)); c = mix(c, hexc('#5f3f28'), step(P[:, 1], .775, .81) * (P[:, 2] < .2) * .6); return mix(c, hexc('#e6dcc8'), step(P[:, 2] - P[:, 1] * .5, -.17, -.1) * step(P[:, 1], .74, .92) * step(P[:, 1], 1.04, .99) * .8)
    s.paint = paint; return s


def jaguar():
    s = Beast('quad', '#c58a3e', blend=.05, tris=6400, tex=1024, bump_scale=1.3); H = .66
    s.bone('hips', None, (0, .54, -.36)).bone('chest', 'hips', (0, .53, .02)).bone('neck', 'chest', (0, .58, .33)).bone('head', 'neck', (0, .635, .5)).bone('tail', 'hips', (0, .55, -.52)).bone('tail2', 'tail', (0, .38, -.78))
    s.c('hips', (0, .52, -.36), (0, .49, -.08), .138, .148, sq=(.84, 1, 1)).c('chest', (0, .485, -.08), (0, .5, .24), .16, .165, sq=(.84, 1, 1)); quad(s, H, .27, -.37, .1, .0385, foot='paw', thick=1.05)
    s.c('neck', (0, .53, .27), (0, .615, .46), .125, .098); s.c('head', (0, .64, .52), (0, .632, .575), .1, .088, sq=(1.02, .92, 1)).c('head', (0, .605, .62), (0, .595, .675), .062, .052, sq=(1.1, .85, 1), col='#dcc096', k=.03).c('head', (0, .57, .6), (0, .562, .665), .048, .034, col='#e2d3b8', k=.025)
    s.c('head', (0, .65, .6), (0, .625, .7), .032, .026, k=.02).c('head', (0, .622, .722), (0, .616, .726), .0185, .014, sq=(1.25, .8, .8), col='#5b332c', hard=True); s.c('head', (.066, .72, .5), (.079, .745, .497), .03, .021, sq=(1, 1, .5), col='#6d4f2c', k=.012)
    eyes(s, .044, .662, .6385, .0125, '#c99a2a'); s.c('head', (.0465, .664, .6485), (.0465, .664, .6485), .0052, col='#050403', hard=True)
    f = lambda t: (0, .55 - .33 * np.sin(t * 1.35), -.5 - .5 * t)
    for i in range(8): s.c('tail' if i < 4 else 'tail2', f(i / 8), f((i + 1) / 8), .036 - .0012 * i, .035 - .0012 * i, col='#1c130c' if i > 6 else None)
    def paint(P, c):
        body = step(P[:, 1], .36, .42) * step(P[:, 2], .36, .3) * (P[:, 2] > -.5); c = mix(c, hexc('#eee2c8'), step(P[:, 1] + .02 * fbm(P, 8, 2), .4, .34) * (np.abs(P[:, 0]) < .07) * (P[:, 2] > -.5) * .85)
        d, e = cells(P * np.array([1, 1, .85]), 13); ring = step(d, .22, .29) * step(d, .56, .48) * (e > .07) * (fbm(P, 42, 5, 2) > -.3); c = mix(c, hexc('#a4662a'), step(d, .42, .3) * body * .6); c = mix(c, hexc('#130c07'), ring * body * .95)
        d, e = cells(P, 27, 8); return mix(c, hexc('#150e08'), step(d, .4, .3) * (1 - body) * (P[:, 2] < .6) * .92)
    s.paint = paint; return s


def tapir():
    s = Beast('quad', '#4a3a30', blend=.07, tris=5200, bump_scale=1.4); H = .92
    s.bone('hips', None, (0, .7, -.4)).bone('chest', 'hips', (0, .7, 0)).bone('neck', 'chest', (0, .74, .36)).bone('head', 'neck', (0, .84, .58)).bone('tail', 'hips', (0, .78, -.62))
    s.c('hips', (0, .69, -.38), (0, .65, -.05), .24, .27, sq=(.84, 1, 1)).c('chest', (0, .65, -.05), (0, .66, .28), .27, .225, sq=(.82, 1, 1)); quad(s, H, .27, -.4, .135, .048, lower='#33271f', hoof='#17110d')
    s.c('neck', (0, .72, .28), (0, .85, .56), .19, .125, sq=(.74, 1, 1)).c('neck', (0, .88, .2), (0, .97, .54), .06, .045, sq=(.4, 1, 1), col='#2c211b')
    s.c('head', (0, .86, .57), (0, .76, .8), .115, .07, sq=(.78, 1, 1)).c('head', (0, .75, .8), (0, .69, .9), .058, .04, sq=(.9, 1, 1)).c('head', (0, .69, .9), (0, .625, .925), .036, .028); s.c('head', (.075, .955, .54), (.105, 1.03, .52), .034, .024, sq=(1, 1, .5), k=.015).c('head', (.107, 1.05, .518), (.108, 1.055, .518), .019, .015, sq=(1, 1, .5), col='#d9cdbb', k=.006)
    eyes(s, .0695, .865, .695, .0115); s.c('tail', (0, .79, -.6), (0, .72, -.66), .026, .014)
    def paint(P, c): return mix(c, hexc('#8c7a68'), step(P[:, 2] - (P[:, 1] - .8) * .5, .56, .74) * (P[:, 1] < .84) * .65)
    s.paint = paint; return s


def agouti():
    s = Beast('quad', '#74492a', blend=.022, tex=512, tris=3400, bump_scale=1.5); H = .27
    s.bone('hips', None, (0, .215, -.1)).bone('chest', 'hips', (0, .205, .02)).bone('neck', 'chest', (0, .215, .11)).bone('head', 'neck', (0, .25, .17)).bone('tail', 'hips', (0, .22, -.2))
    s.c('hips', (0, .205, -.105), (0, .195, 0), .082, .074, sq=(.8, 1, 1)).c('chest', (0, .195, 0), (0, .2, .08), .072, .058, sq=(.8, 1, 1)); quad(s, H, .075, -.115, .036, .0095, foot='paw', lower='#2f1d12')
    s.c('neck', (0, .205, .08), (0, .25, .16), .052, .038); s.c('head', (0, .262, .175), (0, .237, .245), .038, .022, sq=(.85, 1, 1)).c('head', (0, .234, .256), (0, .233, .258), .013, .012, col='#2a1a12').c('head', (.026, .292, .155), (.034, .308, .15), .014, .009, sq=(1, 1, .5), col='#a87a5a', k=.005); eyes(s, .0268, .268, .2, .0078)
    s.c('tail', (0, .22, -.195), (0, .215, -.21), .012, .008)
    def paint(P, c): c = mix(c, hexc('#a85c24'), step(P[:, 2], -.06, -.18) * .7 * (P[:, 1] > .14)); return mix(c, hexc('#2c1b10'), step(fbm(P * np.array([1, 1, .3]), 260, 4, 2), -.1, .6) * .5)
    s.paint = paint; return s


def coati():
    s = Beast('quad', '#6b4327', blend=.02, tex=512, tris=4000, bump_scale=1.5); H = .29
    s.bone('hips', None, (0, .235, -.13)).bone('chest', 'hips', (0, .225, .01)).bone('neck', 'chest', (0, .235, .12)).bone('head', 'neck', (0, .265, .18)).bone('tail', 'hips', (0, .255, -.2)).bone('tail2', 'tail', (0, .43, -.32))
    s.c('hips', (0, .225, -.12), (0, .215, 0), .064, .06, sq=(.84, 1, 1)).c('chest', (0, .215, 0), (0, .22, .1), .06, .052, sq=(.84, 1, 1)); quad(s, H, .09, -.13, .038, .0135, foot='paw', lower='#22150e')
    s.c('neck', (0, .225, .09), (0, .265, .17), .046, .035); s.c('head', (0, .272, .185), (0, .262, .22), .036, .025).c('head', (0, .262, .225), (0, .258, .3), .0185, .0125, col='#cdb79a', k=.012).c('head', (0, .261, .309), (0, .261, .311), .0095, .009, col='#120c0a', hard=True).c('head', (.027, .3, .168), (.032, .312, .165), .0125, .009, sq=(1, 1, .5), col='#d9c8ac', k=.004); eyes(s, .0205, .277, .219, .0052)
    f = lambda t: (0, .25 + .36 * t, -.19 - .17 * np.sin(t * 2.4))
    for i in range(12): s.c('tail' if i < 6 else 'tail2', f(i / 12), f((i + 1) / 12), .031 - .0013 * i, .0297 - .0013 * i, col='#a07448' if i % 2 else '#2c1a10', k=.004)
    def paint(P, c): c = mix(c, hexc('#d8c4a2'), step(P[:, 1], .2, .175) * (np.abs(P[:, 0]) < .035) * .7); return mix(c, hexc('#24160f'), (P[:, 2] > .19) * step(np.abs(P[:, 1] - .275), .012, .004) * .85)
    s.paint = paint; return s


def crocodile():
    s = Beast('crawl', '#59583f', bump='scale', blend=.05, tris=6400, rough=.62, bump_scale=.7); y = .2
    s.bone('hips', None, (0, y, -.45)).bone('chest', 'hips', (0, y, .1)).bone('neck', 'chest', (0, y + .01, .52)).bone('head', 'neck', (0, y + .03, .74)); pts = [(-.62, .125), (-.98, .1), (-1.35, .076), (-1.72, .05), (-2.1, .012)]
    for i in range(4): s.bone(f'tail{i + 1}', 'hips' if i == 0 else f'tail{i}', (0, y - .035 * i, pts[i][0])).c(f'tail{i + 1}', (0, y - .035 * i, pts[i][0]), (0, max(.04, y - .035 * (i + 1)), pts[i + 1][0]), pts[i][1], pts[i + 1][1], sq=(.72, 1.05, 1))
    s.c('hips', (0, y, -.62), (0, y - .01, -.2), .13, .165, sq=(1.15, .78, 1)).c('chest', (0, y - .01, -.2), (0, y, .4), .17, .14, sq=(1.18, .78, 1)); s.c('neck', (0, y, .38), (0, y + .02, .72), .135, .105, sq=(1.1, .8, 1))
    s.c('head', (0, y + .035, .74), (0, y + .02, .94), .105, .082, sq=(1.12, .62, 1)).c('head', (0, y + .012, .94), (0, y + .004, 1.26), .072, .045, sq=(1.08, .55, 1)).c('head', (0, y + .015, 1.26), (0, y + .012, 1.31), .05, .044, sq=(1.05, .62, 1)).c('head', (0, y - .028, .8), (0, y - .022, 1.27), .075, .036, sq=(1.1, .42, 1), col='#a59d72')
    s.c('head', (.052, y + .1, .86), (.05, y + .096, .9), .03, .024, k=.015); eyes(s, .066, y + .107, .888, .0125, '#b59a35'); s.c('head', (.0745, y + .1085, .8905), (.0745, y + .1085, .8905), .0055, col='#050505', hard=True)
    for i in range(9): t = i / 8; s.c('head', (.076 - .03 * t, y + .002, .93 + .35 * t), (.079 - .03 * t, y - .022, .93 + .35 * t), .0065, .002, col='#d9cfae', hard=True, k=.002)
    for b, par, z, n in (('f', 'chest', .3, 1), ('h', 'hips', -.52, -1)):
        s.bone(f'{b}u.L', par, (.13, y - .02, z), True).bone(f'{b}l.L', f'{b}u.L', (.29, y - .04, z - n * .05), True); s.c(f'{b}u.L', (.11, y - .03, z), (.29, y - .04, z - .06 * n), .07 if n < 0 else .056, .042).c(f'{b}l.L', (.29, y - .04, z - .06 * n), (.32, .035, z + .05), .04, .027)
        for a in (-.6, -.15, .3, .75): s.c(f'{b}l.L', (.32, .03, z + .05), (.32 + np.sin(a) * .11, .012, z + .05 + np.cos(a) * .12), .017, .007, k=.012, col='#4a4a34')
    for i in range(20):
        z = .42 - i * .055
        for x in (.028, .078): s.c('chest' if z > -.18 else 'hips', (x, y + .115 - x * .28, z), (x, y + .15 - x * .3, z - .022), .017, .005, col='#3b3b28', k=.01)
    for i in range(22): t = i / 21; z = -.68 - t * 1.36; g = np.interp(-z, [.62, .98, 1.35, 1.72, 2.1], [.12, .1, .078, .052, .016]); yy = np.interp(-z, [.62, 2.1], [y, .06]); s.c(f'tail{1 + min(3, int(t * 4))}', (.02 * (1 - t), yy + g * .9, z), (.022 * (1 - t), yy + g * .9 + .055 * np.sin(1 + t * 1.6), z - .03), .015, .004, col='#35362a', sq=(.5, 1, 1), k=.01)
    def paint(P, c): b = step(np.sin(P[:, 2] * 15 + fbm(P, 5, 1) * 2.2), .35, .85); c = mix(c, hexc('#2c2d1e'), b * .7); c = mix(c, hexc('#7d7a55'), step(fbm(P, 11, 6), .1, .5) * .4); return mix(c, hexc('#b3aa80'), step(P[:, 1], .115, .07) * .8 * (np.abs(P[:, 0]) < .2))
    s.paint = paint; return s


def seal():
    s = Beast('seal', '#6a5848', bump='skin', rough=.42, blend=.07, tris=4600)
    s.bone('hips', None, (0, .2, -.25)).bone('chest', 'hips', (0, .23, .2)).bone('neck', 'chest', (0, .27, .56)).bone('head', 'neck', (0, .33, .78)).bone('tail1', 'hips', (0, .15, -.65)).bone('tail2', 'tail1', (0, .1, -.98)).bone('fu.L', 'chest', (.2, .13, .42), True)
    s.c('hips', (0, .2, -.6), (0, .24, -.1), .15, .235, sq=(1.05, .88, 1)).c('chest', (0, .24, -.1), (0, .25, .4), .235, .2, sq=(1.05, .92, 1)).c('neck', (0, .25, .4), (0, .325, .76), .19, .115).c('tail1', (0, .19, -.6), (0, .11, -.98), .14, .07, sq=(1, .85, 1))
    s.c('head', (0, .35, .79), (0, .34, .86), .108, .092).c('head', (0, .315, .91), (0, .312, .935), .058, .052, sq=(1.15, .85, 1), col='#a08c74', k=.03).c('head', (0, .335, .985), (0, .333, .988), .0165, .015, sq=(1.3, .8, 1), col='#120e0c', hard=True); eyes(s, .068, .375, .888, .0175, '#070504')
    s.c('fu.L', (.18, .13, .44), (.4, .035, .26), .062, .022, sq=(1, .42, 1), k=.03).c('tail2', (.035, .1, -.98), (.16, .05, -1.26), .05, .026, sq=(1, .4, 1), k=.03, mir=True)
    for i in range(4): s.c('head', (.05, .315 - .008 * i, .945), (.105, .3 - .016 * i, .955 - .012 * i), .0022, .001, col='#d9cfbf', hard=True, k=.001)
    def paint(P, c): c = mix(c, hexc('#b09d80'), step(P[:, 1] + .03 * fbm(P, 5, 2), .17, .09) * (P[:, 2] > -1) * .85); return mix(c, hexc('#4a3c31'), step(fbm(P, 7, 4), .05, .4) * .45)
    s.paint = paint; return s


def manatee():
    s = swimmer('#6e6f68', (.3, 1.0, -.4, -.85, -1.2), blend=.1, tris=4400); s.rough = .6; spine(s, [(-1.25, 0, .1), (-.85, 0, .24), (-.35, 0, .42), (.2, 0, .46), (.7, 0, .36), (1.05, 0, .23)], sq=(1, .9, 1))
    s.c('head', (0, 0, 1.05), (0, -.05, 1.3), .21, .15, sq=(1, .95, 1)).c('head', (.06, -.1, 1.34), (.055, -.12, 1.38), .085, .075, k=.05).c('head', (.035, -.03, 1.435), (.035, -.03, 1.44), .013, col='#20201e', hard=True); eyes(s, .16, .03, 1.24, .012)
    s.c('hips', (.3, -.2, .68), (.52, -.38, .36), .1, .05, sq=(1, .42, 1), k=.05).c('tail3', (0, 0, -1.25), (0, 0, -1.62), .16, .24, sq=(1.25, .16, 1), k=.1)
    def paint(P, c): c = mix(c, hexc('#5c6b48'), step(fbm(P, 3, 5), .05, .4) * step(P[:, 1], .05, .25) * .55); return mix(c, hexc('#4b4c47'), step(np.sin(P[:, 2] * 26 + fbm(P, 3, 2) * 3), .75, 1) * .4)
    s.paint = paint; return s


def flyfish():
    s = Beast('flyfish', '#2f5f8f', bump='skin', rough=.22, blend=.01, tex=512, tris=1600); s.bone('hips', None, (0, 0, 0)).bone('head', 'hips', (0, 0, .06)).bone('tail1', 'hips', (0, 0, -.07)).bone('w1.L', 'hips', (.016, .006, .05), True)
    s.c('hips', (0, 0, -.06), (0, 0, .05), .017, .023, sq=(.85, 1.1, 1)).c('head', (0, 0, .05), (0, -.002, .105), .0225, .011, sq=(.9, 1, 1)).c('tail1', (0, 0, -.06), (0, 0, -.145), .017, .006, sq=(.8, 1, 1)); eyes(s, .0145, .006, .084, .0058, '#0b0b0d')
    for i in range(6): a = i / 5; s.blade('w1.L', (.016, .006, .055 - .012 * i), (.05 + .15 * np.cos(a * 1.15), .01, .05 - .15 * np.sin(a * 1.15) - .02), .036, '#7fa3bb', '#c4d4da', camber=.05)
    for y, l in ((1, .045), (-1, .075)): s.blade('tail1', (0, 0, -.14), (0, y * l, -.2), .022, '#5a7f98', up=(1, 0, 0), mir=False)
    for x in (0,): s.blade('hips', (.01, -.008, -.035), (.06, -.012, -.085), .024, '#9fb9c6')
    def paint(P, c): return mix(c, hexc('#dfe6e6'), step(P[:, 1], .003, -.004))
    s.paint = paint; return s


def _parhead(s, L):
    s.c('neck', (0, 0, L * .2), (0, .008, L * .36), .04, .036).c('head', (0, .01, L * .4), (0, .008, L * .45), .035, .03).c('head', (0, .022, L * .47), (0, .018, L * .5), .02, .016, col='#e2c13a', k=.008)
    for i in range(3): f = lambda t: (0, .012 - .03 * t * t, L * .53 + .02 * np.sin(t * 2.3)); s.c('head', f(i / 3), f((i + 1) / 3), .0125 * (1 - .25 * i), .0125 * (.75 - .25 * i), col='#cbb58c', hard=True, k=.004)
    eyes(s, .0265, .018, L * .47, .004, '#c9702a')
parrot_fly = lambda: flyer('#3f8a2c', .24, .044, .62, .14, '#4a9a34', '#1f3f7a', _parhead, 7, .1, '#5fa838', under='#3b7f30')
def _egrhead(s, L):
    f = lambda t: (0, .03 * np.sin(t * 3.1) - .012, L * .2 + L * .24 * np.sin(t * 2.2))
    for i in range(6): s.c('neck' if i < 4 else 'head', f(i / 6), f((i + 1) / 6), .036 - .003 * i, .033 - .003 * i)
    s.c('head', (0, .012, L * .42), (0, .012, L * .5), .024, .02).c('head', (0, .008, L * .54), (0, -.002, L * .76), .0095, .003, col='#d8a62c', hard=True); eyes(s, .0175, .017, L * .5, .0038, '#e8d27a')
    s.c('tail', (.018, -.01, -L * .4), (.02, -.02, -L * 1.25), .0068, .005, col='#1b1916', hard=True, k=.004)
egret_fly = lambda: flyer('#f4f3ee', .44, .06, 1.35, .26, '#f6f5f0', '#e9e7e0', _egrhead, 5, .08, '#f4f3ee')


# ------------------------------------------------------------- the young
def young(s, scale, H, legs=1.15, head=1.25, body=.88, short=.86, neck=.8, eye=1.2, tris=3400, paint=None):
    """The grown animal's recipe with a young one's build: long thin legs under a
    short slight body, a short neck and a head too big for it. H is the parent's withers."""
    J = {b[0]: np.array(b[2], float) for b in s.bones}; LEG = ('fu', 'fl', 'ff', 'hu', 'hl', 'hf'); up = np.array([0, (legs - 1) * scale * .72 * H, 0]); sq = np.array([body, 1, short]) * scale
    limb = lambda p: p * np.array([body, legs, short]) * scale
    trunk = lambda p: p * sq + up
    nape = lambda p: trunk(J['neck']) + (p - J['neck']) * scale * neck
    skull = lambda p: nape(J['head']) + (p - J['head']) * scale * head
    def of(bone): n = bone.split('.')[0]; return (limb, .86) if n in LEG else (nape, .9) if n == 'neck' else (skull, head) if n == 'head' else (trunk, .92)
    s.bones = [(n, q, tuple((skull if n == 'head' else nape if n == 'neck' else limb if n.split('.')[0] in LEG else trunk)(np.array(at, float)))) for n, q, at in s.bones]
    for p in s.prims:
        f, k = of(p['bone']); iris = p['hard'] and p['bone'] == 'head' and np.allclose(p['a'], p['b']); p['a'], p['b'] = f(p['a']), f(p['b']); g = scale * k * (eye if iris else .75 if p['hard'] and p['bone'] == 'head' else 1); p['ra'] *= g; p['rb'] *= g; p['k'] *= scale * k
    s.k *= scale; s.tris, s.tex = tris, 512; grown = s.paint
    if paint: s.paint = paint
    elif grown: s.paint = lambda P, c: grown((P - up) / sq, c)
    return s


def dapple(P, rows, gap, r, seed):
    """Rows of pale spots along the flanks."""
    v = P[:, 1] / rows; j = np.floor(v); u = P[:, 2] / gap + .5 * (j % 2); i = np.floor(u); wob = lambda a: np.modf(np.abs(np.sin(i * 12.9 + j * 78.2 + a + seed)) * 43758.5)[0] - .5
    return step(np.hypot((u - i - .5 - wob(0) * .35) * gap, (v - j - .5 - wob(3) * .3) * rows), r, r * .55)


def fawn():
    s = deer(False); s.coat = hexc('#a4683a')
    def paint(P, c):
        y = P[:, 1]; c = mix(c, hexc('#e9e0ce'), step(y, .318, .285) * step(y, .225, .265) * step(np.abs(P[:, 0]), .042, .028)); c = mix(c, hexc('#6a4327'), step(np.abs(P[:, 0]), .02, .006) * (y > .43) * (P[:, 2] < .1) * .7)
        return mix(c, hexc('#f1e8d6'), dapple(P, .031, .04, .0088, 1) * (y > .325) * (P[:, 2] < .115) * (P[:, 2] > -.21) * (np.abs(P[:, 0]) > .012) * .9)
    return young(s, .5, .84, legs=1.12, head=1.24, paint=paint)
def tapirling():
    def paint(P, c):
        y, z = P[:, 1], P[:, 2]; row = np.sin(y * 150 + 1.2 * np.sin(z * 14)); dash = fbm(P * np.array([1, 1, 1]), 26, 4, 2); return mix(mix(c, hexc('#5d4636'), np.full(len(P), .5)), hexc('#e8dcc0'), step(row, .35, .75) * step(dash, -.28, -.05) * (y > .16) * (z < .24) * .9)
    return young(tapir(), .42, .92, legs=1.05, head=1.12, paint=paint)
def piglet():
    def paint(P, c):
        y = P[:, 1]; c = mix(c, hexc('#a8743f'), np.full(len(P), .85)); return mix(c, hexc('#3b2516'), step(np.sin(y * 210 + 1.2 * np.sin(P[:, 2] * 30)), .1, .7) * (y > .085) * (P[:, 2] < .1) * (P[:, 2] > -.13) * .8)
    return young(pig(False), .31, .62, legs=1.02, head=1.12, body=.82, short=.82, neck=.9, paint=paint)
kid = lambda: young(goat(False), .5, .72, legs=1.18, head=1.2, short=.78)
calf = lambda: young(cow(False), .56, 1.32, legs=1.2, head=1.08, body=.76, short=.8)
foal = lambda: young(donkey(), .6, 1.16, legs=1.26, head=1.02, body=.8, short=.76, neck=.86)
puppy = lambda: young(dog(), .42, .55, legs=.86, head=1.34, short=.84, neck=.75, eye=1.1)


def chick():
    s = Beast('bird', '#e7c04a', blend=.014, tris=1500, tex=256, bump='fur', bump_scale=.7); y = .052
    s.bone('hips', None, (0, y, 0)).bone('tail', 'hips', (0, y + .004, -.03)).bone('neck', 'hips', (0, y + .012, .018)).bone('head', 'neck', (0, y + .03, .028)).bone('hu.L', 'hips', (.013, y - .01, 0), True).bone('hl.L', 'hu.L', (.014, y - .024, .004), True).bone('hf.L', 'hl.L', (.014, .006, -.001), True)
    s.c('hips', (0, y, -.012), (0, y + .002, .012), .027, .026).c('tail', (0, y + .005, -.03), (0, y + .009, -.041), .014, .006); s.c('neck', (0, y + .014, .018), (0, y + .028, .026), .02, .018); s.c('head', (0, y + .036, .031), (0, y + .036, .034), .0185, .0175)
    s.c('hips', (.022, y + .004, .002), (.024, y - .003, -.018), .011, .006, col='#c99a34'); s.c('head', (0, y + .034, .05), (0, y + .031, .059), .0045, .0014, col='#c98f3a', hard=True); eyes(s, .0135, y + .04, .044, .0029, '#120a06')
    s.c('hl.L', (.014, y - .018, .003), (.014, .006, -.001), .0036, .0028, col='#c98f3a')
    for a in (-.5, 0, .5): s.c('hf.L', (.014, .0045, 0), (.014 + .014 * np.sin(a), .003, .015 * np.cos(a)), .0025, .0016, col='#c98f3a', k=.002)
    s.paint = lambda P, c: mix(c, hexc('#8a5f22'), step(np.abs(P[:, 0]), .009, .004) * (P[:, 1] > y + .008) * .55); return s


CAST = dict(goat=goat, pig=pig, dog=dog, cat=cat, donkey=donkey, cow=cow, monkey=monkey, hen=hen, rooster=lambda: hen(True), pigeon=pigeon, gull=gull, pelican=pelican, egret=egret, flamingo=flamingo, macaw=macaw,
            gull_fly=gull_fly, pelican_fly=pelican_fly, frigate_fly=frigate_fly, macaw_fly=macaw_fly, iguana=iguana, turtle=turtle, crab=crab, dolphin=dolphin, shark=shark, whale=whale, manta=manta,
            deer=deer, jaguar=jaguar, tapir=tapir, agouti=agouti, coati=coati, crocodile=crocodile, seal=seal, manatee=manatee, flyfish=flyfish, parrot_fly=parrot_fly, egret_fly=egret_fly,
            doe=lambda: deer(False), fawn=fawn, tapirling=tapirling, piglet=piglet, kid=kid, calf=calf, foal=foal, puppy=puppy, chick=chick)
