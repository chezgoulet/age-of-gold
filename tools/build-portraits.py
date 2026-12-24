"""Paint the portraits that hang in governors' houses from the game's own cast.

  blender --background --python tools/build-portraits.py -- <people_dir> <out_dir>

Renders each sitter by window light, then lays the picture down again in brush
strokes (an anisotropy-free Kuwahara filter) under a brown varnish. Writes PNG.
"""
import bpy, sys, os, math
import numpy as np
from mathutils import Vector

SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:2]; os.makedirs(OUT, exist_ok=True)
W, H = 384, 512
SITTERS = [('governor', 0.42), ('gentleman', -0.5), ('lady', 0.5), ('merchant', -0.36)]


def kuwahara(a, r):
    def box(x): # mean over an (r+1)^2 window whose corner is each pixel
        p = np.pad(x, ((r, r), (r, r)) + ((0, 0),) * (x.ndim - 2), 'edge').cumsum(0).cumsum(1); p = np.pad(p, ((1, 0), (1, 0)) + ((0, 0),) * (x.ndim - 2)); n = r + 1
        return (p[n:, n:] - p[:-n, n:] - p[n:, :-n] + p[:-n, :-n]) / n ** 2
    lum = a @ np.array([0.3, 0.59, 0.11]); m, q = box(a), box(lum) ; v = box(lum ** 2) - q ** 2; h, w = lum.shape
    ms = np.stack([m[y:y + h, x:x + w] for y in (0, r) for x in (0, r)]); vs = np.stack([v[y:y + h, x:x + w] for y in (0, r) for x in (0, r)])
    return np.take_along_axis(ms, vs.argmin(0)[None, ..., None], 0)[0]


for name, turn in SITTERS:
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, f'{name}.glb'))
    for o in [o for o in sc.objects if o.type == 'MESH' and not o.name.startswith('lod0')]: o.hide_render = True
    arm = next(o for o in sc.objects if o.type == 'ARMATURE'); body = next(o for o in sc.objects if o.name.startswith('lod0'))
    for sd, k in (('l', 1), ('r', -1)): # the arms come down from the binding pose
        b = arm.pose.bones[f'upperarm_{sd}']; bpy.context.view_layer.update(); d = (b.tail - b.head).normalized() if b.length > 0.05 else Vector((k, 0, 0)); d = (arm.pose.bones[f'lowerarm_{sd}'].head - b.head).normalized()
        q = d.rotation_difference(Vector((0.25 * math.copysign(1, d.x), d.y * 0.2, -1)).normalized()); M = b.matrix.copy(); R = q.to_matrix().to_4x4(); R = R @ M.to_3x3().to_4x4(); R.translation = M.translation; b.matrix = R
    bpy.context.view_layer.update(); head = arm.matrix_world @ next(b for b in arm.pose.bones if b.name.lower() == 'head').head
    piv = bpy.data.objects.new('p', None); sc.collection.objects.link(piv); arm_top = arm
    while arm_top.parent: arm_top = arm_top.parent
    arm_top.parent = piv; piv.rotation_euler.z = turn
    c = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(c); sc.camera = c; c.data.lens = 85; aim = Vector((0, 0, head.z - 0.10)); c.location = (0, -2.15, head.z + 0.02); c.rotation_euler = (aim - c.location).to_track_quat('-Z', 'Y').to_euler()
    def area(loc, e, size, col):
        l = bpy.data.lights.new('a', 'AREA'); l.energy = e; l.size = size; l.color = col; o = bpy.data.objects.new('a', l); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = (aim - o.location).to_track_quat('-Z', 'Y').to_euler()
    area((-1.5, -1.5, head.z + 0.9), 62, 0.7, (1, 0.86, 0.66)); area((1.8, 0.9, head.z + 0.5), 14, 0.5, (0.8, 0.8, 1))
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.03, 0.022, 0.015, 1)
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 96; sc.cycles.use_denoising = False; sc.render.film_transparent = True; sc.render.resolution_x, sc.render.resolution_y = W * 2, H * 2; sc.view_settings.view_transform = 'Standard'
    sc.render.filepath = os.path.join(OUT, f'{name}.png'); sc.render.image_settings.color_mode = 'RGBA'; bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(sc.render.filepath); a = np.empty(W * H * 16, np.float32); im.pixels.foreach_get(a); a = a.reshape(H * 2, W * 2, 4)[::-1]
    y, x = np.mgrid[0:H * 2, 0:W * 2]; x = x / (W * 2); y = y / (H * 2); rng = np.random.default_rng(len(name)); blot = kuwahara(np.repeat(rng.random((H * 2, W * 2, 1)), 3, 2), 14)
    glow = np.clip(1 - np.hypot(x - 0.40, y - 0.34) * 1.25, 0, 1)[..., None]; back = np.array([0.10, 0.07, 0.045]) + glow * np.array([0.27, 0.20, 0.12]) + (blot - 0.5) * 0.35
    a = a[..., :3] + back * (1 - a[..., 3:]) # glTF render is premultiplied
    a = kuwahara(kuwahara(np.clip(a, 0, 1), 5), 3); a = a.reshape(H, 2, W, 2, 3).mean((1, 3)); a = kuwahara(a, 1)
    y, x = np.mgrid[0:H, 0:W]; vig = 1 - 0.55 * np.clip(np.hypot(x / W - 0.5, y / H - 0.45) * 1.25, 0, 1) ** 2; weave = 1 + 0.025 * np.sin(x * 2.1) * np.sin(y * 2.1)
    a = np.clip(a * vig[..., None] * weave[..., None] * [1.05, 0.95, 0.76] + [0.02, 0.013, 0.004], 0, 1)
    out = bpy.data.images.new('o', W, H); px = np.ones((H, W, 4), np.float32); px[..., :3] = a[::-1]; out.pixels.foreach_set(px.ravel()); out.filepath_raw = sc.render.filepath; out.file_format = 'PNG'; out.save(); print('@@', name)
