# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Gives faces back the fine skin their atlas is too small to hold: pores, creases, stubble, the lines of the lips.

  BLENDER_USER_RESOURCES=<profile with MPFB2> \\
  blender --background --python tools/build-world-complexion.py -- <people_dir> <scratch_dir> [name ...]
  uv run --script tools/build-world-complexion.py <people_dir> <scratch_dir> [name ...]

Run last. The first half rebuilds each body and notes where its head lies on the CC0 skin it
was painted from. The second unrolls the face round an upright axis, ear to ear, and writes
<name>.skin.webp. Red, half meaning 'as the atlas has it', is lighter and darker as the skin is
lighter or darker than its surroundings; green is relief, a tenth of a millimetre either way: the
creases in the photograph, with pores and the fine folds of the lips strewn by rule, for the
younger skins were painted without any. Blue is how far a spot belongs to the lips. faces.json learns where the chart lies (`chart`:
axis z, lowest y, height, line of the lips) and the colour of the lips (`lips`). The models are not touched.
"""
import io, json, os, sys
import numpy as np

WIDE, HIGH, TURN, TALL = 768, 480, 1.75, 0.235  # texels; radians each way from the nose; metres


def bodies(root, scratch, only):
    import bpy
    here = os.path.dirname(os.path.abspath(__file__)); sys.argv = sys.argv[:sys.argv.index('--') + 1] + [root, '--none--']
    g = {'__file__': os.path.join(here, 'build-world-people.py'), '__name__': 'people'}; exec(compile(open(g['__file__']).read(), 'people', 'exec'), g)
    index = json.load(open(os.path.join(root, 'index.json'))); struct = g['struct']; os.makedirs(scratch, exist_ok=True)
    for name, spec in g['CAST'].items():
        if only and name not in only: continue
        bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.preferences.addon_enable(module=g['MOD']); B = g['Body'](spec)
        b = open(os.path.join(root, name + '.glb'), 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); a = j['accessors'][j['skins'][0]['inverseBindMatrices']]; v = j['bufferViews'][a['bufferView']]
        ibm = np.frombuffer(b, np.float32, a['count'] * 16, 28 + n + v.get('byteOffset', 0)).reshape(-1, 4, 4); head = next(i for i, k in enumerate(j['skins'][0]['joints']) if j['nodes'][k]['name'].lower() == 'head')
        at = np.linalg.inv(ibm[head].T)[:3, 3]; h0 = B.bones['head'] if 'head' in B.bones else B.bones['Head']; q = (B.co - h0) / index[name]['scale']; co = np.stack([q[:, 0], q[:, 2], -q[:, 1]], 1) + at
        t = B.topo('body'); tri, uv = [], []
        for f, u in zip(t[5], t[6]):
            if min(B.co[i][2] for i in f) < B.neck - 0.03: continue
            for k in range(1, len(f) - 1): tri.append([f[0], f[k], f[k + 1]]); uv.append([u[0], u[k], u[k + 1]])
        img = next(line.split()[1] for r, _, fs in os.walk(os.path.join(g['data_dir'](), 'skins', spec['skin']['name'])) for x in fs if x.endswith('.mhmat') for line in open(os.path.join(r, x)) if line.startswith('diffuseTexture'))
        path = next(os.path.join(r, os.path.basename(img)) for r, _, fs in os.walk(os.path.join(g['data_dir'](), 'skins', spec['skin']['name'])) if os.path.basename(img) in fs)
        np.savez(os.path.join(scratch, name + '.npz'), co=co, tri=np.array(tri), uv=np.array(uv, float), skin=path, lips=np.array(['lips' in w for w in B.w])); print('@@', name, len(tri), os.path.basename(path), flush=True)


def charts(root, scratch, only):
    import importlib.util
    from pathlib import Path
    from PIL import Image
    from scipy.spatial import cKDTree
    from scipy.ndimage import gaussian_filter, map_coordinates, distance_transform_edt
    load = lambda n: (lambda sp: (lambda m: (sp.loader.exec_module(m), m)[1])(importlib.util.module_from_spec(sp)))(importlib.util.spec_from_file_location(n, Path(__file__).with_name(f'build-world-{n}.py')))
    brows = load('brows'); root = Path(root); faces = json.loads((root / 'faces.json').read_text()); shapes = np.frombuffer((root / 'faces.bin').read_bytes(), 'i1')
    for name, f in faces['people'].items():
        if only and name not in only: continue
        z = np.load(Path(scratch) / f'{name}.npz'); co, tri, uv = z['co'], z['tri'], z['uv']; eye = f['eyes']; g = brows.gowns.Glb(root / f'{name}.glb'); P = g.get(next(m for m in g.j['meshes'] if m['name'].startswith('lod0'))['primitives'][0]['attributes']['POSITION'])
        # The brows and mouth were lifted after painting; lift the pattern with them.
        smile = np.linalg.norm(shapes[f['offset']:f['offset'] + f['count'] * 16].reshape(4, -1, 4)[2, :, :3].astype(float), axis=1); left = np.flatnonzero(P[:, 0] > 0.01); mouth = P[left[np.argsort(-smile[left])[:40]]].mean(0)
        co = co.copy(); co[:, 1] += brows.lift(co, eye, mouth, 0.4 if name in brows.HARD else 1.0 if name in brows.SOFT else 0.65)
        axis = eye[2] - 0.10; low = eye[1] - 0.132; a = np.arctan2(co[:, 0], co[:, 2] - axis); r = np.hypot(co[:, 0], co[:, 2] - axis); X = (a / TURN + 1) / 2 * WIDE; Y = (1 - (co[:, 1] - low) / TALL) * HIGH
        far = np.full((HIGH, WIDE), -1.0); U = np.zeros((HIGH, WIDE, 2)); LIP = np.zeros((HIGH, WIDE)); lip = z['lips'].astype(float)
        for t, u in zip(tri, uv):
            x, y = X[t], Y[t]
            if np.ptp(a[t]) > 2 or x.max() < 0 or x.min() > WIDE or y.max() < 0 or y.min() > HIGH: continue
            d = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2])
            if abs(d) < 1e-9: continue
            yy, xx = np.mgrid[max(0, int(y.min())):min(HIGH - 1, int(y.max()) + 1) + 1, max(0, int(x.min())):min(WIDE - 1, int(x.max()) + 1) + 1]
            p = ((y[1] - y[2]) * (xx - x[2]) + (x[2] - x[1]) * (yy - y[2])) / d; q = ((y[2] - y[0]) * (xx - x[2]) + (x[0] - x[2]) * (yy - y[2])) / d; s = 1 - p - q
            R = p * r[t[0]] + q * r[t[1]] + s * r[t[2]]; k = (p >= -1e-6) & (q >= -1e-6) & (s >= -1e-6) & (R > far[yy, xx]); far[yy[k], xx[k]] = R[k]; U[yy[k], xx[k]] = p[k][:, None] * u[0] + q[k][:, None] * u[1] + s[k][:, None] * u[2]; LIP[yy[k], xx[k]] = p[k] * lip[t[0]] + q[k] * lip[t[1]] + s[k] * lip[t[2]]
        im = np.asarray(Image.open(str(z['skin'])).convert('RGB')).astype(float) / 255; h, w = im.shape[:2]; grey = im @ [0.35, 0.5, 0.15]
        g_ = map_coordinates(grey, [(1 - U[..., 1]) * h - .5, U[..., 0] * w - .5], order=3, mode='nearest'); hole = far < 0; near = distance_transform_edt(hole, return_indices=True)[1]; g_ = g_[near[0], near[1]]
        px = WIDE / (2 * TURN * 0.10); soft = gaussian_filter(g_, 0.0024 * px); rel = g_ / np.maximum(soft, 0.02); rel = 1 + np.tanh((rel - 1) * 1.1 / 0.45) * 0.45; rel = np.where(distance_transform_edt(~hole) < 4, 1, rel)
        # Relief. Pores crowd the nose and cheeks and thin out over the brow; lips fold up and down.
        dice = np.random.default_rng(sum(map(ord, name))); yy, xx = np.mgrid[:HIGH, :WIDE]; mx = ((xx / WIDE * 2 - 1) * TURN) * 0.095; my = low + (1 - yy / HIGH) * TALL; mm = np.stack([mx, my], -1).reshape(-1, 2)
        age = np.clip((rel.std() - 0.025) / 0.05, 0, 1); gx, gy = np.meshgrid(np.arange(mx.min(), mx.max(), 0.0014), np.arange(my.min(), my.max(), 0.0013)); gx[1::2] += 0.0007; seeds = np.stack([gx, gy], -1).reshape(-1, 2); n = len(seeds); seeds += dice.uniform(-0.00045, 0.00045, (n, 2)); d, i = cKDTree(seeds).query(mm, k=2); deep = (dice.uniform(0.15, 1, n) ** 1.5)[i[:, 0]]
        pore = (-np.exp(-(d[:, 0] / 0.00050) ** 2) * deep + 0.30 * np.clip((d[:, 1] - d[:, 0]) / 0.0009, 0, 1)).reshape(HIGH, WIDE)
        spot = lambda x, y, sx, sy: np.exp(-((np.abs(mx) - x) / sx) ** 2 - ((my - eye[1] - y) / sy) ** 2)
        lips = np.exp(-(mx / (mouth[0] * 1.02)) ** 6 - ((my - mouth[1] + 0.001) / 0.0085) ** 4); where = (0.55 + 0.45 * spot(0, -0.035, 0.016, 0.02) + 0.35 * spot(0.035, -0.035, 0.022, 0.02)) * (1 - lips) * (1 - 0.8 * spot(0.031, 0, 0.018, 0.009))
        fold = gaussian_filter(dice.normal(size=(HIGH, WIDE)), (9, 0.9)); fold /= fold.std(); height = pore * where * (0.75 + 0.35 * age) + lips * fold * 0.34 + np.clip((rel - 1) * 4.5, -1.2, 1.2) * (1 - 0.5 * lips)
        edge_ = np.clip((TURN - np.abs(xx / WIDE * 2 - 1) * TURN) / 0.25, 0, 1); height *= edge_; rel = 1 + (rel - 1) * edge_ + pore * where * 0.05
        # Which spots are lip, softened at the border, and what colour this person's lips are where the paint is sound.
        mask = np.clip(gaussian_filter(LIP, 0.0009 * px) * 1.25 - 0.12, 0, 1); prim = next(m for m in g.j['meshes'] if m['name'].startswith('lod0'))['primitives'][0]; UV = g.get(prim['attributes']['TEXCOORD_0']); T0 = g.get(prim['indices']).reshape(-1, 3).astype(int)
        pbr = g.j['materials'][prim['material']]['pbrMetallicRoughness']
        def paint(slot, at): t = g.j['textures'][pbr[slot]['index']]; im = np.asarray(Image.open(io.BytesIO(g.views[g.j['images'][t.get('source', t.get('extensions', {}).get('EXT_texture_webp', {}).get('source'))]['bufferView']])).convert('RGB')) / 255; return im[(at[:, 1] % 1 * len(im)).astype(int), (at[:, 0] % 1 * im.shape[1]).astype(int)]
        c, cu = P[T0].mean(1), UV[T0].mean(1); ci = (np.arctan2(c[:, 0], c[:, 2] - axis) / TURN + 1) / 2 * WIDE; cj = (1 - (c[:, 1] - low) / TALL) * HIGH; ok = (ci > 1) & (ci < WIDE - 1) & (cj > 1) & (cj < HIGH - 1) & (c[:, 2] > axis + 0.05); hit = np.flatnonzero(ok)[mask[cj[ok].astype(int), ci[ok].astype(int)] > 0.85]
        hit = hit[paint('metallicRoughnessTexture', cu[hit])[:, 0] > 0.9]; tint = paint('baseColorTexture', cu[hit]); sane = (tint[:, 0] < tint[:, 1] * 2.2) & (tint[:, 0] > tint[:, 1] * 1.12); tint = tint[sane] if sane.sum() > 20 else tint; tint = np.median(tint[tint.sum(1) >= np.median(tint.sum(1))], 0); # the darker half may be stubble
        f['lips'] = [round(float(x), 4) for x in 0.85 * ((tint + 0.055) / 1.055) ** 2.4]
        same, count = np.unique(UV.round(6), axis=0, return_counts=True); teeth = [P[(UV.round(6) == same[k]).all(1)] for k in np.flatnonzero(count == 138)]; bite = np.median([w[np.abs(w[:, 0]) < 0.0015][:, 1].max() - 0.0065 for w in teeth]) if teeth else mouth[1]
        both = np.stack([rel * 127.5, 127.5 + np.clip(height, -1.6, 1.6) / 1.6 * 127.5, mask * 255], -1)
        Image.fromarray(both.round().clip(0, 255).astype('u1')).save(root / f'{name}.skin.webp', quality=88, method=6, use_sharp_yuv=True)
        f['chart'] = [round(float(axis), 5), round(float(low), 5), TALL, round(float(bite), 5)]; print(name, 'teeth', len(teeth), 'lips', f['lips'], len(hit), 'mouth %.4f corner %.4f' % (bite, mouth[1]), 'holes %.0f%%' % (hole.mean() * 100), 'contrast %.3f' % rel.std(), (root / f'{name}.skin.webp').stat().st_size // 1024, 'KiB', flush=True)
    (root / 'faces.json').write_text(json.dumps(faces, indent=1))


if '--' in sys.argv: v = sys.argv[sys.argv.index('--') + 1:]; bodies(v[0], v[1], v[2:])
elif __name__ == '__main__': charts(sys.argv[1], sys.argv[2], sys.argv[3:])
