"""Expression shapes for the townsfolk made by build-world-people.py.

  BLENDER_USER_RESOURCES=<profile with MPFB2> \
  blender --background --python tools/build-world-faces.py -- <people_dir> [name ...]

Rebuilds each body, reads MakeHuman's CC0 expression units (jaw, eyelids, smile,
brows) and carries their offsets onto the finished lod0 mesh, beards included.
Run build-world-hair.py afterwards.
Writes faces.bin: per person, one signed RGBA8 row set per shape, indexed by
vertex, plus faces.json with offsets. kin.bin (gzip) holds the family shapes the
same way: nose, jaw, chin, cheeks and mouth, mixed per person so no two are twins, with the
parts a person may go without (hat, beard) marked in alpha. The first shape's alpha says how freely a
vertex hangs: coat skirts and gowns, not breeches. Models and textures are left alone.
"""
import sys, os, json, gzip, struct
import numpy as np
argv = sys.argv; a = argv[argv.index('--') + 1:]; DIR, pick = a[0], a[1:]
HERE = os.path.dirname(os.path.abspath(__file__))
sys.argv = argv[:argv.index('--') + 1] + [DIR, '--none--']  # borrow the tailor without dressing anyone
src = open(os.path.join(HERE, 'build-world-people.py')).read(); g = {'__file__': os.path.join(HERE, 'build-world-people.py'), '__name__': 'people'}; exec(compile(src, 'people', 'exec'), g)
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
UNITS = {'open': [('mouth-open', 1.0)], 'blink': [('eye-left-closure', 1.0), ('eye-right-closure', 1.0)],
         'smile': [('mouth-corner-puller', 0.9), ('mouth-elevation', 0.15), ('eye-left-slit', 0.25), ('eye-right-slit', 0.25)], 'brow': [('eyebrows-left-up', 0.9), ('eyebrows-right-up', 0.9), ('eyebrows-left-inner-up', 0.3), ('eyebrows-right-inner-up', 0.3)]}
RANGE = 0.05  # metres at full scale
def both(*names): return [(f'{s}-{n}', w) for n, w in names for s in 'lr']
KIN = {'nosewide': [('nose/nose-scale-horiz-incr', 0.7), ('nose/nose-point-width-incr', 0.5), ('nose/nose-flaring-incr', 0.4)],
       'noselong': [('nose/nose-hump-incr', 0.55), ('nose/nose-scale-vert-incr', 0.45), ('nose/nose-scale-depth-incr', 0.4), ('nose/nose-point-down', 0.3)],
       'jaw': [('chin/chin-bones-incr', 0.7), ('chin/chin-width-incr', 0.6)], 'chin': [('chin/chin-height-incr', 0.5), ('chin/chin-prominent-incr', 0.6)],
       'cheeks': [(f'cheek/{n}', w) for n, w in both(('cheek-volume-incr', 0.75), ('cheek-bones-decr', 0.4), ('cheek-inner-incr', 0.5))],
       'mouth': [('mouth/mouth-scale-horiz-incr', 0.5), ('mouth/mouth-lowerlip-volume-incr', 0.6), ('mouth/mouth-upperlip-volume-incr', 0.6), ('mouth/mouth-angles-down', 0.4)]}
loc = g['importlib'].import_module(g['MOD'] + '.services.locationservice').LocationService
ROOT = os.path.join(loc.get_mpfb_data('targets'), 'expression', 'units')


def target(race, name, n):
    d = np.zeros((n, 3))
    for l in gzip.open(os.path.join(ROOT, race, name + '.target.gz') if race else os.path.join(loc.get_mpfb_data('targets'), name + '.target.gz'), 'rt'):
        p = l.split()
        if len(p) == 4 and not l.startswith('#') and int(p[0]) < n: x, y, z = map(float, p[1:]); d[int(p[0])] = (x * 0.1, -z * 0.1, y * 0.1)
    return d


def glb(path):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); return j, b[28 + n:]


def acc(j, d, i):
    c = j['accessors'][i]; v = j['bufferViews'][c['bufferView']]; t = {5126: np.float32, 5121: np.uint8, 5125: np.uint32}[c['componentType']]; k = {'VEC3': 3, 'VEC4': 4, 'VEC2': 2, 'SCALAR': 1, 'MAT4': 16}[c['type']]
    return np.frombuffer(d, t, c['count'] * k, v.get('byteOffset', 0)).reshape(-1, k)


cv = lambda v: np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)
index = json.load(open(os.path.join(DIR, 'index.json'))); out = bytearray(); kin = bytearray(); table = {}
for name, spec in g['CAST'].items():
    if pick and name not in pick: continue
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.preferences.addon_enable(module=g['MOD']); B = g['Body'](spec)
    fit = 1 / index[name]['scale']; j, d = glb(os.path.join(DIR, name + '.glb')); names = [n['name'] for n in j['nodes']]
    par = {c: i for i, n in enumerate(j['nodes']) for c in n.get('children', [])}
    head = next(i for i, n in enumerate(names) if n.lower() == 'head'); ibm = acc(j, d, j['skins'][0]['inverseBindMatrices']).reshape(-1, 4, 4)
    at = np.linalg.inv(ibm[j['skins'][0]['joints'].index(head)].T)[:3, 3]; h0 = B.bones['head'] if 'head' in B.bones else B.bones['Head']
    co = (cv(B.co - h0)) * fit + at
    race = spec['body'].get('race', 'caucasian'); shapes = []
    for parts in UNITS.values(): shapes.append(cv(sum(target(race, n, len(co)) * w for n, w in parts)) * fit)
    for parts in KIN.values(): shapes.append(cv(sum(target(None, n, len(co)) * w for n, w in parts)) * fit)
    faces = [f for f in B.topo('body')[5] if max(B.co[i][2] for i in f) > B.neck]
    tree = BVHTree.FromPolygons([Vector(c) for c in co], faces); pr = next(m for m in j['meshes'] if m['name'] == 'lod0')['primitives'][0]
    P = acc(j, d, pr['attributes']['POSITION']); J = acc(j, d, pr['attributes']['JOINTS_0']); W = acc(j, d, pr['attributes']['WEIGHTS_0']); I = acc(j, d, pr['indices']).ravel().reshape(-1, 3)
    # Loose shells: eyeballs must not follow the lids.
    key = {}; weld = np.array([key.setdefault(tuple(np.round(p, 5)), len(key)) for p in P]); up = list(range(len(key)))
    def find(x):
        while up[x] != x: up[x] = up[up[x]]; x = up[x]
        return x
    for t in weld[I]:
        r = [find(x) for x in t]; up[r[1]] = up[r[2]] = r[0]
    comp = np.array([find(x) for x in weld]); eye = np.zeros(len(P), bool); eyeC = [co[[i for i, w in enumerate(B.w) if f'helper-{s}-eye' in w]].mean(0) for s in 'lr'] if any('helper-l-eye' in w for w in B.w) else []
    for c in np.unique(comp):
        m = comp == c; size = np.ptp(P[m], 0).max(); mid = (P[m].min(0) + P[m].max(0)) / 2
        if 0.015 < size * index[name]['scale'] < 0.05 and np.ptp(P[m], 0).min() > 0.6 * size and any(np.linalg.norm(mid - e) < 0.02 for e in eyeC): eye |= m
    M = 4 + len(KIN); D = np.zeros((M, len(P), 3)); hw = np.where(J == head, W / 255.0, 0).sum(1)
    for i in np.nonzero((hw > 0.05) & ~eye)[0]:
        p, _, fi, dist = tree.find_nearest(Vector(P[i]), 0.045)
        if p is None: continue
        f = faces[fi]; w = np.array([1 / (np.linalg.norm(co[v] - np.array(p)) + 1e-5) ** 2 for v in f]); w /= w.sum(); k = np.clip(1.4 - dist / 0.03, 0, 1)
        for s in range(M): D[s, i] = (shapes[s][list(f)] * w[:, None]).sum(0) * k
    # Simplifying eats the lid edge, so its neighbours take over: whatever is left
    # within a few millimetres goes where the closed edge would have been.
    body = np.array(sorted({v for f in faces for v in f})); m1 = np.linalg.norm(shapes[1], axis=1); rim = body[m1[body] > 0.0075 * fit]
    for i in np.nonzero((hw > 0.05) & ~eye)[0]:
        dd = np.linalg.norm(co[rim] - P[i], axis=1) / fit; r = dd.argmin(); k = np.clip((0.0062 - dd[r]) / 0.0025, 0, 1)
        if k > 0: D[1, i] = D[1, i] * (1 - k) + (co[rim[r]] + shapes[1][rim[r]] - P[i]) * k
    q = np.zeros((M, len(P), 4), np.int8); q[..., :3] = np.clip(np.round(D / RANGE * 127), -127, 127)
    # Cloth: how far below the waist, and how far clear of the leg inside it.
    jn = [names[n].lower() for n in j['skins'][0]['joints']]; jp = {n: np.linalg.inv(ibm[k].T)[:3, 3] for k, n in enumerate(jn)}; low = np.array([n.startswith(('upperarm', 'lowerarm', 'hand', 'index', 'middle', 'ring', 'pinky', 'thumb', 'clavicle')) for n in jn])
    armed = np.where(low[J], W, 0).sum(1) > 20; R = np.full(len(P), 9.0)
    for s in 'lr':
        for u, v in ((f'thigh_{s}', f'calf_{s}'), (f'calf_{s}', f'foot_{s}')):
            ax = jp[v] - jp[u]; t = np.clip(((P - jp[u]) @ ax) / (ax @ ax), 0, 1); R = np.minimum(R, np.linalg.norm(P - (jp[u] + t[:, None] * ax), axis=1) / fit)
    top = jp['pelvis'][1]; depth = np.clip((top - P[:, 1]) / (top - jp['calf_l'][1]), 0, 1); free = np.clip((R - 0.095) / 0.055, 0, 1); hang = np.where(armed, 0, depth ** 1.4 * free * free * (3 - 2 * free))
    q[0, :, 3] = np.round(hang * 127); tag = np.frombuffer(open(os.path.join(DIR, name + '.tag'), 'rb').read(), np.uint8); far = np.zeros((len(tag) - len(P), 4), np.int8); far[:, 3] = tag[len(P):]; q[4, :, 3] = tag[:len(P)] # what may be left off, for the near body and the far one
    table[name] = {'offset': len(out), 'count': len(P), 'far': len(far), 'kin': len(kin)}; kin += q[4:].tobytes() + far.tobytes(); out += q[:4].tobytes()
    print('@@', name, len(P), 'cloth', int((hang > 0.3).sum()), 'eyes', int(eye.sum()), 'max mm', [round(float(np.linalg.norm(D[s], axis=1).max() * 1000 / fit), 1) for s in range(M)], flush=True)
open(os.path.join(DIR, 'faces.bin'), 'wb').write(out); open(os.path.join(DIR, 'kin.bin'), 'wb').write(gzip.compress(bytes(kin), 9)); json.dump({'range': RANGE, 'kin': list(KIN), 'people': table}, open(os.path.join(DIR, 'faces.json'), 'w'), indent=1)
