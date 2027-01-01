"""Pack Poly Haven CC0 street props into one GLB for thin-instancing.

  blender --background --python tools/build-world-props.py -- <polyhaven_dir> <out.glb>

Each prop becomes one mesh named p_<name>, base at the origin, triangles capped,
512 px WebP textures.
"""
import bpy, sys, os
from mathutils import Matrix, Vector
PH, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
# name: (source, tris, target height in metres or None)
PROPS = {
    'barrel': ('wine_barrel_01', 1600, 0.98), 'cask': ('barrel_03', 1400, 0.9), 'crate': ('wooden_crate_01', 700, None), 'chestcrate': ('wooden_crate_02', 900, None),
    'bucket': ('wooden_bucket_01', 900, None), 'basket': ('wicker_basket_01', 1500, None), 'hamper': ('wicker_basket_02', 1500, None),
    'cannon': ('cannon_01', 3200, None), 'chest': ('treasure_chest', 2200, None), 'lantern': ('Lantern_01', 1400, None), 'jug': ('jug_01', 600, None),
    'table': ('wooden_picnic_table', 900, None), 'stool': ('wooden_stool_01', 500, None), 'bench': ('painted_wooden_bench', 700, None), 'pot': ('planter_pot_clay', 500, None),
    'axe': ('wooden_axe', 500, None), 'ladder': ('wooden_ladder', 700, None), 'bottles': ('wine_bottles_01', 1000, None), 'bowl': ('wooden_bowl_01', 400, None), 'spinwheel': ('spinning_wheel_01', 2200, None),
    'bananas': ('bananas', 700, None), 'apple': ('food_apple_01', 120, 0.085), 'lime': ('food_lime_01', 100, 0.06), 'pomegranate': ('food_pomegranate_01', 140, 0.1), 'potato': ('sweet_potato', 100, 0.08), 'onion': ('yellow_onion', 120, 0.09),
}
bpy.ops.wm.read_factory_settings(use_empty=True)
done = []
for name, (src, tris, height) in PROPS.items():
    d = os.path.join(PH, src)
    if not os.path.isdir(d): print('@@ missing', src); continue
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(d, [f for f in os.listdir(d) if f.endswith('.gltf')][0]))
    objs = [o for o in bpy.data.objects if o not in before and o.type == 'MESH']
    # Sets of variants: keep the first so one instance is one object.
    if name in ('bananas', 'apple', 'lime', 'pomegranate', 'potato', 'onion', 'crate', 'barrel') and len(objs) > 1: objs = [max(objs, key=lambda o: len(o.data.polygons))]
    for o in objs:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = Matrix.Identity(4); o.data = o.data.copy(); o.data.transform(mw)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if n > tris:
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / n; bpy.ops.object.modifier_apply(modifier='d')
    vs = [v.co for v in o.data.vertices]
    lo = Vector([min(v[i] for v in vs) for i in range(3)]); hi = Vector([max(v[i] for v in vs) for i in range(3)])
    k = height / (hi.z - lo.z) if height else 1
    o.data.transform(Matrix.Scale(k, 4) @ Matrix.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z)))
    o.name = o.data.name = 'p_' + name; done.append(o)
    print('@@', name, n, '->', len(o.data.polygons), [round((hi[i] - lo[i]) * k, 2) for i in range(3)], len(o.data.materials))
for m in bpy.data.materials:
    for n in m.node_tree.nodes:  # transmission makes the engine redraw the whole scene for refraction
        if n.type == 'BSDF_PRINCIPLED':
            t = n.inputs['Transmission Weight']
            for l in list(t.links): m.node_tree.links.remove(l)
            t.default_value = 0
    for n in list(m.node_tree.nodes):
        if n.type == 'TEX_IMAGE' and (n.image is None or not n.image.size[0] or not n.image.has_data and not n.image.pixels): m.node_tree.nodes.remove(n)
for im in bpy.data.images:
    s = 256 if any(f in im.name for f in ('food', 'potato', 'onion', 'bowl', 'banana', 'bottle')) else 512
    if im.size[0] > s: im.scale(s, s)
bpy.ops.object.select_all(action='DESELECT')
for o in done: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_image_format='WEBP', export_image_quality=78)
