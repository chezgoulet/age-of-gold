"""Renders the doubloon rocking in the light, 48 frames, for public/brand/coin-turn.webp.\n\n    blender -b coin.blend -P tools/turn-coin.py -- <folder> 48\n"""
import bpy, math, sys
from mathutils import Matrix
out=sys.argv[sys.argv.index('--')+1]; n=int(sys.argv[sys.argv.index('--')+2])
sc=bpy.context.scene
ms=[o for o in sc.objects if o.type=='MESH']
print('MESHES',[(o.name,len(o.data.vertices),tuple(round(v,2) for v in o.dimensions)) for o in ms],'CAM',sc.camera.name,'TF',sc.view_settings.view_transform)
sc.render.resolution_x=sc.render.resolution_y=560; sc.render.film_transparent=True; sc.cycles.samples=32; sc.cycles.use_denoising=True
sc.render.image_settings.file_format='PNG'; sc.render.image_settings.color_mode='RGBA'
sc.render.threads_mode='FIXED'; sc.render.threads=8
sc.render.use_persistent_data=True
base={o.name:o.matrix_world.copy() for o in ms}
for i in range(n):
    a=math.radians(26)*math.sin(math.pi*(i/(n-1)-0.5)) # eased from one side to the other
    for o in ms: o.matrix_world=Matrix.Rotation(a,4,'Y')@Matrix.Rotation(math.radians(5)*math.cos(math.pi*(i/(n-1)-0.5)),4,'X')@base[o.name]
    sc.render.filepath=f'{out}/{i:02d}.png'; bpy.ops.render.render(write_still=True)
