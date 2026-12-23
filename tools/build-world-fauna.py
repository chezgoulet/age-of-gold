"""Sculpt the fauna: blender -b --factory-startup --python tools/build-world-fauna.py -- OUTDIR [names...]

tools/fauna_cast.py describes each animal as round cones. Here they are blended
into a signed distance field and meshed, weighted to bones by proximity, and
painted per texel from position (so markings stay sharp at any mesh density).
Writes OUTDIR/<name>.glb (lod0, lod1, albedo + normal atlas) and index.json."""
import bpy, sys, os, json, struct
import numpy as np
import openvdb
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fauna_cast import CAST, fbm
argv = sys.argv[sys.argv.index('--') + 1:]; OUT = argv[0]; only = argv[1:]; os.makedirs(OUT, exist_ok=True)
to_bl = lambda P: np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1)
to_gl = lambda P: np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1)


def cone(P, p):
    """Distance to a round cone, flattened by p['sq'] about its own axis."""
    q = p['sq']; a, b = p['a'] / q, p['b'] / q; r1, r2 = p['ra'], p['rb']; X = P / q; ba = b - a; l2 = ba @ ba; pa = X - a
    if l2 < (r1 - r2) ** 2 + 1e-12: return (np.linalg.norm(pa, axis=1) - max(r1, r2)) * q.min()
    rr = r1 - r2; a2 = l2 - rr * rr; il2 = 1 / l2; y = pa @ ba; z = y - l2; v = pa * l2 - y[:, None] * ba; x2 = (v * v).sum(1); y2 = y * y * l2; z2 = z * z * l2; k = np.sign(rr) * rr * rr * x2
    d = (np.sqrt(np.maximum(x2 * a2 * il2, 0)) + y * rr) * il2 - r1
    d = np.where(np.sign(z) * a2 * z2 > k, np.sqrt(x2 + z2) * il2 - r2, np.where(np.sign(y) * a2 * y2 < k, np.sqrt(x2 + y2) * il2 - r1, d))
    return d * q.min() if q.min() < .999 or q.max() > 1.001 else d


def field(s, P):
    d = np.full(len(P), 1e3, np.float32)
    for p in s.prims:
        k = p['k']; lo = np.minimum(p['a'] - p['ra'] * p['sq'], p['b'] - p['rb'] * p['sq']) - 5 * k - .02; hi = np.maximum(p['a'] + p['ra'] * p['sq'], p['b'] + p['rb'] * p['sq']) + 5 * k + .02
        m = np.nonzero(np.all((P > lo) & (P < hi), 1))[0]
        if not len(m): continue
        e = cone(P[m], p); o = d[m]; h = np.maximum(k - np.abs(o - e), 0) / k; d[m] = np.minimum(o, e) - h * h * k * .25
    return d


def sculpt(s):
    lo = np.min([np.minimum(p['a'] - p['ra'], p['b'] - p['rb']) for p in s.prims], 0) - s.k; hi = np.max([np.maximum(p['a'] + p['ra'], p['b'] + p['rb']) for p in s.prims], 0) + s.k
    fine = min(min(p['ra'], p['rb']) * p['sq'].min() for p in s.prims); size = hi - lo; h = max((size.prod() / 9e6) ** (1 / 3), min(fine * .8, size.max() / 170)); n = np.ceil(size / h).astype(int) + 1
    g = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * h for i in range(3)], indexing='ij'), -1).reshape(-1, 3); D = np.concatenate([field(s, c) for c in np.array_split(g, max(1, len(g) // 400000))]).reshape(n)
    grid = openvdb.FloatGrid(background=float(h * 4)); grid.copyFromArray(np.clip(D, -h * 4, h * 4).astype(np.float32)); V, T, Q = grid.convertToPolygons(isovalue=0.0, adaptivity=0.0)
    return V * h + lo, [list(map(int, f)) for f in Q] + [list(map(int, f)) for f in T]


def weights(s, P):
    """Bone weights and coat colour from nearness to each cone."""
    names = [b[0] for b in s.bones]; W = np.full((len(names), len(P)), 1e3)
    for p in s.prims:
        i = names.index(p['bone']); d = cone(P, p); W[i] = np.minimum(W[i], d)
    m = W.min(0); k = np.maximum(s.k * .45, 1e-3); w = np.exp(-(W - m) / k); return names, (w / w.sum(0)).T


def colour(s, P):
    C, Wt, best = np.zeros((len(P), 3)), np.zeros(len(P)) + 1e-9, np.full(len(P), 1e3); D = [cone(P, p) for p in s.prims]
    for d in D: best = np.minimum(best, d)
    for p, d in zip(s.prims, D):
        if p['hard']: continue
        w = np.exp(-(d - best) / max(p['k'] * .28, 1e-4)); C += w[:, None] * (s.coat if p['col'] is None else p['col']); Wt += w
    C /= Wt[:, None]
    if s.paint: painted = s.paint(P, C); own = np.zeros(len(P))
    if s.paint:
        for p, d in zip(s.prims, D):
            if p['col'] is not None: own = np.maximum(own, np.exp(-np.maximum(d - best, 0) / max(p['k'] * .28, 1e-4)))
        C = painted * (1 - own[:, None] * .75) + C * own[:, None] * .75
    for p, d in zip(s.prims, D):
        if p['hard']: t = np.clip(1 - (d - best) / max(p['ra'] * .12, 4e-4), 0, 1)[:, None]; C = C * (1 - t) + p['col'] * t
    if s.bump in ('fur', 'feather'): C = C * (1 + (.26 if s.bump == 'fur' else .12) * fbm(P * (np.array([1, .5, .17]) if s.bump == 'fur' else np.array([1, 1, .6])), 190 * s.bs / s.size, 21, 2))[:, None]
    n = 1 + .16 * fbm(P, 6 / s.size, 11) + .08 * fbm(P, 30 / s.size, 12); return np.clip(C * n[:, None], 0, 1)


def feathers(s):
    V, F, col, wt, U = [], [], [], [], []
    for b in s.blades:
        ax = b['tip'] - b['root']; L = np.linalg.norm(ax); ax /= L; side = np.cross(b['up'], ax); side /= np.linalg.norm(side); up = np.cross(ax, side); base = len(V); S = 5
        for i in range(S + 1):
            t = i / S; w = b['w'] * .5 * (.55 + .45 * min(1, t * 3)) * (1 if t < .75 else np.sqrt(max(0, 1 - ((t - .75) / .25) ** 2)) * (1 - b['round']) + b['round'] * (1 - (t - .75) / .25) + .04); c = b['root'] + ax * L * t + up * b['camber'] * L * (t * (1 - t)) * 1.2
            cc = b['col'] * (1 - np.clip((t - .45) / .3, 0, 1)) + b['tip_col'] * np.clip((t - .45) / .3, 0, 1)
            for q in (-1, 0, 1): V.append(c + side * w * q + up * (.12 * w if q == 0 else 0)); col.append(cc * (.72 if q == 0 else 1.0)); wt.append(b['bone'])
        for i in range(S):
            for q in (0, 1): a = base + i * 3 + q; F.append([a, a + 1, a + 4, a + 3])
    return np.array(V).reshape(-1, 3), F, np.array(col).reshape(-1, 3), wt


def material(s, size):
    m = bpy.data.materials.new('coat'); m.use_nodes = True; nt = m.node_tree; N = nt.nodes; L = nt.links; bs = next(n for n in N if n.type == 'BSDF_PRINCIPLED'); tc = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping'); L.new(tc.outputs['Object'], mp.inputs[0]); bump = N.new('ShaderNodeBump'); f = s.bs / size
    def noise(sc, st, det=3): mp.inputs['Scale'].default_value = st; t = N.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = sc; t.inputs['Detail'].default_value = det; L.new(mp.outputs[0], t.inputs['Vector']); return t.outputs[0]
    def cells(sc, feat='F1'): t = N.new('ShaderNodeTexVoronoi'); t.feature = feat; t.inputs['Scale'].default_value = sc; L.new(mp.outputs[0], t.inputs['Vector']); return t.outputs[0]
    if s.bump == 'fur': h, st = noise(330 * f, (1, .16, .5)), .62
    elif s.bump == 'feather': mp.inputs['Scale'].default_value = (1, .55, 1); h, st = cells(38 * f), .55
    elif s.bump == 'scale': h, st = cells(110 * f), .8
    elif s.bump == 'shell': h, st = noise(46 * f, (1, 1, 1), 5), .5
    else: h, st = noise(14 * f, (1, .4, 1), 4), .16
    bump.inputs['Strength'].default_value = st; bump.inputs['Distance'].default_value = .012 * size; L.new(h, bump.inputs['Height']); L.new(bump.outputs[0], bs.inputs['Normal']); return m


def bake(o, m, size, kind, attr=None):
    nt = m.node_tree; N, L = nt.nodes, nt.links; out = next(n for n in N if n.type == 'OUTPUT_MATERIAL'); bs = next(n for n in N if n.type == 'BSDF_PRINCIPLED')
    img = bpy.data.images.new('b', size, size, alpha=False, float_buffer=True); img.colorspace_settings.name = 'Non-Color'; t = N.new('ShaderNodeTexImage'); t.image = img; N.active = t
    if attr: e = N.new('ShaderNodeEmission'); a = N.new('ShaderNodeAttribute'); a.attribute_name = attr; L.new(a.outputs['Vector'], e.inputs[0]); L.new(e.outputs[0], out.inputs[0])
    else: L.new(bs.outputs[0], out.inputs[0])
    sc = bpy.context.scene; sc.cycles.samples = 32 if kind == 'AO' else 1 if attr else 4; bpy.ops.object.bake(type=kind, margin=5); a = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(a); N.remove(t); bpy.data.images.remove(img); return a.reshape(size, size, 4)[::-1, :, :3].copy()


def webp(a, size, q, tmp):
    h = a.shape[0]; img = bpy.data.images.new('s', h, h, alpha=False); img.colorspace_settings.name = 'Non-Color'; b = np.ones((h, h, 4), np.float32); b[..., :3] = np.clip(a, 0, 1); img.pixels.foreach_set(b[::-1].ravel()); img.update()
    if size != h: img.scale(size, size)
    img.filepath_raw = tmp; img.file_format = 'WEBP'; img.save(quality=q); bpy.data.images.remove(img); d = open(tmp, 'rb').read(); os.remove(tmp); return d


def corners(o, W):
    me = o.data; me.calc_loop_triangles(); uv = me.uv_layers[0].data; cn = me.corner_normals; key, P, N, U, J, I = {}, [], [], [], [], []
    for t in me.loop_triangles:
        for li in t.loops:
            v = me.loops[li].vertex_index; q = uv[li].uv; n = cn[li].vector; k = (v, round(q.x, 5), round(q.y, 5)); j = key.get(k)
            if j is None: j = key[k] = len(P); P.append(me.vertices[v].co[:]); N.append(n[:]); U.append((q.x, 1 - q.y)); J.append(v)
            I.append(j)
    P = to_gl(np.array(P)); w = W(P, np.array(J)); top = np.argsort(-w, 1)[:, :4]; w4 = np.take_along_axis(w, top, 1)
    if w4.shape[1] < 4: pad = 4 - w4.shape[1]; w4 = np.pad(w4, ((0, 0), (0, pad))); top = np.pad(top, ((0, 0), (0, pad)))
    w4 /= w4.sum(1, keepdims=True); return P, to_gl(np.array(N)), np.array(U), top.astype(np.uint8), w4, np.array(I, np.uint32)


def write(path, s, lods, imgs):
    buf, views, acc = bytearray(), [], []
    def view(b, tg=None):
        while len(buf) % 4: buf.append(0)
        views.append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': len(b), **({'target': tg} if tg else {})}); buf.extend(b); return len(views) - 1
    def A(a, ct, ty, tg=None, mm=False, nz=False):
        d = {'bufferView': view(a.tobytes(), tg), 'componentType': ct, 'count': len(a), 'type': ty}
        if mm: d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
        if nz: d['normalized'] = True
        acc.append(d); return len(acc) - 1
    ix = {b[0]: i for i, b in enumerate(s.bones)}; at = {b[0]: np.array(b[2]) for b in s.bones}; nodes, ibm = [], []
    for n, p, h in s.bones: nodes.append({'name': n, 'translation': (at[n] - (at[p] if p else 0)).tolist()}); m = np.eye(4, dtype=np.float32); m[3, :3] = -at[n]; ibm.append(m)
    for n, p, _ in s.bones:
        if p: nodes[ix[p]].setdefault('children', []).append(ix[n])
    sk = {'joints': list(range(len(nodes))), 'skeleton': 0, 'inverseBindMatrices': A(np.array(ibm).reshape(-1, 16), 5126, 'MAT4')}; meshes = []
    for nm, (P, N, U, J, W, I) in lods.items():
        w = np.round(W * 255).astype(int); w[:, 0] += 255 - w.sum(1)
        meshes.append({'name': nm, 'primitives': [{'attributes': {'POSITION': A(P.astype(np.float32), 5126, 'VEC3', 34962, True), 'NORMAL': A(N.astype(np.float32), 5126, 'VEC3', 34962), 'TEXCOORD_0': A(U.astype(np.float32), 5126, 'VEC2', 34962), 'JOINTS_0': A(J, 5121, 'VEC4', 34962), 'WEIGHTS_0': A(w.astype(np.uint8), 5121, 'VEC4', 34962, nz=True)}, 'indices': A(I, 5125, 'SCALAR', 34963), 'material': 0}]}); nodes.append({'name': nm, 'mesh': len(meshes) - 1, 'skin': 0})
    js = {'asset': {'version': '2.0', 'generator': 'golden-age fauna'}, 'extensionsUsed': ['EXT_texture_webp'], 'extensionsRequired': ['EXT_texture_webp'], 'scene': 0, 'scenes': [{'nodes': [0, len(nodes) - 2, len(nodes) - 1]}], 'nodes': nodes, 'meshes': meshes, 'skins': [sk], 'images': [{'mimeType': 'image/webp', 'bufferView': view(d)} for d in imgs], 'textures': [{'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': i}}} for i in range(len(imgs))], 'samplers': [{'magFilter': 9729, 'minFilter': 9987}],
          'materials': [{'name': 'coat', 'doubleSided': True, 'normalTexture': {'index': 1}, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': s.rough}}], 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(buf)}]}
    jb = json.dumps(js, separators=(',', ':')).encode(); jb += b' ' * (-len(jb) % 4)
    while len(buf) % 4: buf.append(0)
    open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 20 + len(jb) + 8 + len(buf)) + struct.pack('<II', len(jb), 0x4E4F534A) + jb + struct.pack('<II', len(buf), 0x4E4942) + bytes(buf))


def build(name):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.world = bpy.data.worlds.new('w'); s = CAST[name](); V, F = sculpt(s); size = s.size = float(np.ptp(V[:, 2])); sc.world.light_settings.distance = size * .15
    def link(me): o = bpy.data.objects.new('o', me); sc.collection.objects.link(o); return o
    me = bpy.data.meshes.new('b'); me.from_pydata(to_bl(V).tolist(), [], F); me.validate(); full = link(me); m = full.modifiers.new('s', 'SMOOTH'); m.factor = .4; m.iterations = 2; bpy.context.view_layer.objects.active = full; bpy.ops.object.modifier_apply(modifier='s')
    full.hide_render = True; BV, BF, BC, BW = feathers(s); names = [b[0] for b in s.bones]; mat = material(s, size); lods, info, imgs = {}, {}, None
    for lod, cap in (('lod0', s.tris), ('lod1', max(700, s.tris // 5))):
        o = link(full.data.copy()); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; share = max(cap * .35, cap - len(BF) * 2); n = sum(len(p.vertices) - 2 for p in o.data.polygons); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, share / n); bpy.ops.object.modifier_apply(modifier='d')
        nb = len(o.data.vertices); keep = np.empty(nb * 3); o.data.vertices.foreach_get('co', keep); keep = keep.reshape(-1, 3); polys = [list(p.vertices) for p in o.data.polygons]
        if len(BV): keep = np.concatenate([keep, to_bl(BV)]); polys += [[i + nb for i in f] for f in BF]
        me = bpy.data.meshes.new(lod); me.from_pydata(keep.tolist(), [], polys); me.materials.append(mat); bpy.data.objects.remove(o); o = link(me); o.select_set(True); bpy.context.view_layer.objects.active = o
        for p in me.polygons: p.use_smooth = True
        G = to_gl(keep); is_b = np.zeros(len(keep)); is_b[nb:] = 1; col = np.zeros((len(keep), 3))
        if len(BV): col[nb:] = BC
        for nm, a in (('pos', G), ('fcol', col), ('fm', np.repeat(is_b[:, None], 3, 1))): at = me.attributes.new(nm, 'FLOAT_VECTOR', 'POINT'); at.data.foreach_set('vector', a.astype(np.float32).ravel())
        me.uv_layers.new(name='uv')
        def W(P, vid, nb=nb):
            _, w = weights(s, P)
            for i in np.nonzero(vid >= nb)[0]: w[i] = 0; w[i, names.index(BW[vid[i] - nb])] = 1
            return w
        if lod == 'lod0':
            bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=.004); bpy.ops.object.mode_set(mode='OBJECT'); T = s.tex
            pos = bake(o, mat, T, 'EMIT', 'pos'); fm = bake(o, mat, T, 'EMIT', 'fm')[..., 0]; fc = bake(o, mat, T, 'EMIT', 'fcol'); nrm = bake(o, mat, T, 'NORMAL'); ao = bake(o, mat, T, 'AO')[..., :1]
            C = np.concatenate([colour(s, c) for c in np.array_split(pos.reshape(-1, 3).astype(float), 8)]).reshape(T, T, 3); C = np.where(fm[..., None] > .5, fc * (1 + .12 * (np.random.default_rng(1).random((T, T, 1)) - .5)), C); C *= .5 + .5 * np.clip(ao * 1.15, 0, 1)
            srgb = np.where(C <= .0031308, C * 12.92, 1.055 * np.maximum(C, 1e-9) ** (1 / 2.4) - .055); tmp = os.path.join(OUT, f'.{name}.webp'); imgs = [webp(srgb, T, 86, tmp), webp(nrm, T, 80, tmp)]; ref = o
        else:  # the far mesh samples the same atlas: inherit UVs from the nearest near-mesh face
            dt = o.modifiers.new('t', 'DATA_TRANSFER'); dt.object = ref; dt.use_loop_data = True; dt.data_types_loops = {'UV'}; dt.loop_mapping = 'POLYINTERP_NEAREST'; dt.use_object_transform = False; bpy.ops.object.modifier_apply(modifier='t')
            u = o.data.uv_layers[0].data; q = ref.data.uv_layers[0].data  # triangles that straddle a seam collapse to one point
            for p in o.data.polygons:
                c = np.array([u[i].uv for i in p.loop_indices])
                if np.ptp(c, 0).max() > .09:
                    for i in p.loop_indices: u[i].uv = c[0]
        lods[lod] = corners(o, W); info[lod] = len(lods[lod][5]) // 3
    path = os.path.join(OUT, name + '.glb'); write(path, s, lods, imgs); P = lods['lod0'][0]
    json.dump({'kind': s.kind, 'bones': [[b[0], b[1], [round(float(v), 4) for v in b[2]]] for b in s.bones], 'height': round(float(P[:, 1].max()), 3), 'length': round(size, 3)}, open(os.path.join(OUT, name + '.json'), 'w')); print('@@', name, info, f'{os.path.getsize(path) / 1024:.0f} KiB h {P[:, 1].max():.2f} l {size:.2f}', flush=True)


for nm in only or CAST:
    try: build(nm)
    except Exception:
        import traceback; print('@@ FAILED', nm, traceback.format_exc().replace('\n', '\n@@ '), flush=True)
