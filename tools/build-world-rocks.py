"""Decimate the CC0 Poly Haven rock scans into one GLB of six boulders.

  blender --background --python tools/build-world-rocks.py -- <polyhaven_dir> <out.glb>
"""
import bpy, sys, os
from mathutils import Vector
PH, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
d = os.path.join(PH, 'rock_moss_set_01')
bpy.ops.import_scene.gltf(filepath=os.path.join(d, [f for f in os.listdir(d) if f.endswith('.gltf')][0]))
rocks = sorted([o for o in bpy.data.objects if o.type == 'MESH'], key=lambda o: o.name)
for i, o in enumerate(rocks):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = 1300 / max(1300, sum(len(p.vertices) - 2 for p in o.data.polygons))
    bpy.ops.object.modifier_apply(modifier='d')
    vs = [v.co for v in o.data.vertices]
    c = Vector(((min(v.x for v in vs) + max(v.x for v in vs)) / 2, (min(v.y for v in vs) + max(v.y for v in vs)) / 2, min(v.z for v in vs)))
    for v in o.data.vertices: v.co -= c
    o.name = o.data.name = f'rock{i}'
bpy.ops.object.select_all(action='DESELECT')
for o in rocks: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_image_format='JPEG', export_jpeg_quality=85, export_apply=True)
print('rocks', [(o.name, len(o.data.polygons)) for o in rocks])
