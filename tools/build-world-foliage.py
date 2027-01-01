"""Bake the shared foliage atlas from CC0 Poly Haven scans (headless Blender).

  blender --background --python tools/build-world-foliage.py -- <polyhaven_dir> <work_dir>

Leaf clusters are cropped out of million-triangle scanned trees and rendered
orthographically under a uniform sky, so every card carries real leaf detail
and self-occlusion. Palm fronds and banana leaves are modelled here leaflet by
leaflet. tools/pack-world-foliage.py then packs the cells into one atlas.
"""
import bpy, sys, os, math, random
import numpy as np
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
PH, WORK = args[0], args[1]
os.makedirs(WORK, exist_ok=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.samples = 24
    s.cycles.use_denoising = False
    s.cycles.transparent_max_bounces = 24
    s.cycles.diffuse_bounces = 2
    s.render.film_transparent = True
    s.view_settings.view_transform = 'Standard'
    s.render.image_settings.color_mode = 'RGBA'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 1.15
    cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.clip_end = 1000
    co = bpy.data.objects.new('cam', cam); s.collection.objects.link(co); s.camera = co
    return s, co


def load(name):
    d = os.path.join(PH, name)
    bpy.ops.import_scene.gltf(filepath=os.path.join(d, [f for f in os.listdir(d) if f.endswith('.gltf')][0]))
    tex = os.path.join(d, 'textures')
    alphas = {f.lower().split('_alpha')[0]: os.path.join(tex, f) for f in os.listdir(tex) if '_alpha' in f.lower()}
    for m in bpy.data.materials:
        bsdf = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if bsdf:
            # Poly Haven's glTF exports are JPEG only; opacity ships separately.
            path = alphas.get(m.name.split('.')[0].lower())
            if path:
                nt = m.node_tree
                img = nt.nodes.new('ShaderNodeTexImage')
                img.image = bpy.data.images.load(path)
                img.image.colorspace_settings.name = 'Non-Color'
                for l in list(bsdf.inputs['Alpha'].links): nt.links.remove(l)
                nt.links.new(img.outputs['Color'], bsdf.inputs['Alpha'])
            bsdf.inputs['Specular IOR Level'].default_value = 0
            bsdf.inputs['Roughness'].default_value = 1
    return [o for o in bpy.data.objects if o.type == 'MESH']


def crop(obj, centre, half):
    me = obj.data
    n = len(me.vertices)
    co = np.empty(n * 3, 'f'); me.vertices.foreach_get('co', co)
    mw = np.array(obj.matrix_world)
    co = co.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3]
    keep = (((co - np.array(centre)) / half) ** 2).sum(1) < 1
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    dead = [v for v, k in zip(bm.verts, keep) if not k]
    bmesh.ops.delete(bm, geom=dead, context='VERTS')
    bm.to_mesh(me); bm.free()


def shoot(s, co, centre, direction, scale, res, path, up='Y'):
    d = Vector(direction).normalized()
    co.location = Vector(centre) + d * 50
    co.rotation_euler = (-d).to_track_quat('-Z', up).to_euler()
    co.data.ortho_scale = scale
    s.render.resolution_x, s.render.resolution_y = res
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)


# --- clusters from scanned trees ---
def densest(obj, mat_word, half, prefer_outer=True):
    me = obj.data
    idx = [i for i, m in enumerate(me.materials) if mat_word in m.name]
    mi = np.empty(len(me.polygons), 'i'); me.polygons.foreach_get('material_index', mi)
    cen = np.empty(len(me.polygons) * 3, 'f'); me.polygons.foreach_get('center', cen)
    cen = cen.reshape(-1, 3)[np.isin(mi, idx)]
    mw = np.array(obj.matrix_world); cen = cen @ mw[:3, :3].T + mw[:3, 3]
    mid = cen.mean(0)
    rng = np.random.default_rng(4)
    best = []
    for c in cen[rng.choice(len(cen), 90)]:
        n = ((((cen - c) / half) ** 2).sum(1) < 1).sum()
        best.append((n * (1 + 0.35 * np.linalg.norm(c - mid) / (np.abs(cen - mid).max())), tuple(c)))
    best.sort(reverse=True)
    return best, mid


CLUSTERS = [
    ('island_tree_01', 'leaves', 0.62, 'c0'), ('island_tree_02', 'leaves', 0.62, 'c1'),
    ('island_tree_03', 'leaves', 0.50, 'c2'), ('jacaranda_tree', 'leaves', 2.1, 'c3'),
    ('jacaranda_tree', 'leaves', 1.6, 'c4'), ('tree_small_02', 'leaves', 0.75, 'c5'),
]
todo = args[2].split(',') if len(args) > 2 else ['clusters', 'frond', 'banana', 'grass']
if 'clusters' in todo:
    for ci, (name, word, half, out) in enumerate(CLUSTERS):
        s, co = reset()
        obj = max(load(name), key=lambda o: len(o.data.polygons))
        best, mid = densest(obj, word, half)
        c = np.array(best[0][1])
        crop(obj, c, half)
        import bmesh
        bm = bmesh.new(); bm.from_mesh(obj.data)
        ok = [i for i, m in enumerate(obj.data.materials) if 'leaves' in m.name or 'branches' in m.name]
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index not in ok], context='FACES')
        bm.to_mesh(obj.data); bm.free()
        d = c - mid; d[2] = abs(d[2]) * 0.3 + 0.2 * np.linalg.norm(d)
        shoot(s, co, c, d, half * 2.02, (512, 512), os.path.join(WORK, out + '.png'))


def emat(name, base, var):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = 1; b.inputs['Specular IOR Level'].default_value = 0
    vc = m.node_tree.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
    m.node_tree.links.new(vc.outputs[0], b.inputs['Base Color'])
    return m


def mesh(name, verts, faces, cols, mat):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces)
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set('color', np.array([(*c, 1) for c in cols], 'f').ravel())
    me.materials.append(mat); o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o); return o


def leaflet(verts, faces, cols, root, direc, length, width, tint, tip_tint, droop=0.0, segs=7):
    base = len(verts); d = np.array(direc) / np.linalg.norm(direc); p = np.array([-d[1], d[0], 0])
    for i in range(segs + 1):
        t = i / segs
        w = width * (math.sin(math.pi * min(1, t * 0.9 + 0.12)) ** 0.7) * (1 - t ** 3)
        c = np.array(root) + d * length * t + np.array([0, -droop * t * t, 0])
        col = np.array(tint) * (1 - t) + np.array(tip_tint) * t
        for sgn, k in ((-1, 0.8), (0, 1.15), (1, 0.95)):
            verts.append(tuple(c + p * w * sgn * 0.5 + np.array([0, 0, 0.25 * w * (sgn == 0)])))
            cols.append(tuple(np.clip(col * k, 0, 1)))
        if i:
            a = base + (i - 1) * 3; b = base + i * 3
            faces += [(a, a + 1, b + 1, b), (a + 1, a + 2, b + 2, b + 1)]


if 'frond' in todo:
    for variant in range(2):
        s, co = reset(); random.seed(5 + variant)
        V, F, C = [], [], []
        L = 4.0
        for i in range(74):
            t = 0.07 + 0.93 * i / 73
            y = t * L
            ln = 0.50 * (math.sin(math.pi * (0.16 + 0.80 * t)) ** 0.65)
            for sgn in (-1, 1):
                if random.random() < (0.02 if variant == 0 else 0.22): continue
                ang = math.radians(24 + 40 * t + random.uniform(-5, 5))
                d = (sgn * math.cos(ang), math.sin(ang), 0)
                g = random.uniform(0.8, 1.15)
                tint = (0.085 * g, 0.20 * g, 0.035 * g) if variant == 0 else (0.34 * g, 0.23 * g, 0.11 * g)
                tip = (0.20 * g, 0.30 * g, 0.06 * g) if variant == 0 else (0.42 * g, 0.30 * g, 0.16 * g)
                leaflet(V, F, C, (0, y, random.uniform(-0.03, 0.05)), d, ln * random.uniform(.86, 1.05), 0.047, tint, tip, droop=random.uniform(.02, .12))
        # rachis
        for i in range(40):
            t = i / 40; w = 0.035 * (1 - t) + 0.006; b = len(V)
            for yy, ww in ((t * L, w), ((t + 1 / 40) * L, w)):
                V.extend([(-ww, yy, .09), (ww, yy, .09)]); C.extend([(0.33, 0.33, 0.10), (0.24, 0.26, 0.07)])
            F.append((b, b + 1, b + 3, b + 2))
        mesh('frond', V, F, C, emat('f', 0, 0))
        shoot(s, co, (0, L / 2, 0), (0, 0, 1), L * 1.01, (512, 2048), os.path.join(WORK, f'frond{variant}.png'))

if 'banana' in todo:
    s, co = reset(); random.seed(9)
    V, F, C = [], [], []
    L = 4.0; seg = 120
    tears = sorted(random.uniform(.12, .95) for _ in range(17))
    for side in (-1, 1):
        for i in range(seg):
            t0, t1 = i / seg, (i + 1) / seg
            gap = any(t0 <= k + side * .012 < t1 for k in tears)
            b = len(V)
            for j, t in enumerate((t0, t1)):
                w = 0.47 * (math.sin(math.pi * min(1, 0.09 + t * 0.93)) ** 0.55)
                if gap and j: w *= 0.35
                vein = 0.86 + 0.2 * math.sin(i * 2.2)
                for k in range(5):
                    u = k / 4
                    V.append((side * w * u, t * L + 0.16 * u, 0.05 * math.sin(u * 3) + random.uniform(-.004, .004)))
                    base = np.array((0.16, 0.31, 0.045)) * (1.05 - .25 * u) * vein
                    if u > .9: base = np.array((0.27, 0.27, 0.08))
                    C.append(tuple(base))
            for k in range(4): F.append((b + k, b + k + 1, b + 5 + k + 1, b + 5 + k))
    for i in range(40):
        t = i / 40; w = 0.03 * (1 - t) + 0.008; b = len(V)
        for yy in (t * L, (t + 1 / 40) * L):
            V.extend([(-w, yy, .09), (w, yy, .09)]); C.extend([(0.42, 0.45, 0.16)] * 2)
        F.append((b, b + 1, b + 3, b + 2))
    mesh('banana', V, F, C, emat('b', 0, 0))
    shoot(s, co, (0, L / 2, 0), (0, 0, 1), L * 1.01, (512, 2048), os.path.join(WORK, 'banana.png'))

if 'grass' in todo:
    for k, (name, words, n, scale) in enumerate([('grass_medium_01', ('mid',), 60, .62), ('grass_medium_02', ('_d', '_e', '_c'), 34, .62)]):
        s, co = reset(); random.seed(3)
        src = load(name)
        pick = [o for o in src if any(w in o.name for w in words)] or src
        for o in src: o.hide_render = True
        for i in range(n):
            o = random.choice(pick); c = o.copy(); s.collection.objects.link(c); c.hide_render = False
            c.parent = None
            z = random.uniform(1.0, 1.7) * (.3 / max(.12, o.dimensions.z))
            c.location = (random.uniform(-.50, .50), random.uniform(-.09, .09), 0)
            c.rotation_mode = 'XYZ'; c.rotation_euler = (0, 0, random.uniform(0, 6.28)); c.scale = (1.0 * z, 1.0 * z, z)
        shoot(s, co, (0, 0, 0.27), (0, -1, 0.0), 1.12, (1024, 512), os.path.join(WORK, f'grass{k}.png'), up='Y')
