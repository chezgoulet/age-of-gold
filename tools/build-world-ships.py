"""Export the CC0 Poly Haven ships as game GLBs (bow towards glTF +Z).

  blender --background --python tools/build-world-ships.py -- <polyhaven_dir> <out_dir>

Per ship: <name>.glb holds hull*, rig_{bow,fore,main,mizzen,stays} and *_lod
twins. Fixed sails, yards and their running lines are dropped; the game makes its
own so they can brace, billow and furl. Deck heights and hull half-widths are
ray-cast into decks.json so crew and guns sit where the timber is.
"""
import bpy, sys, os, json, math
from mathutils import Matrix, Vector

PH, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
os.makedirs(OUT, exist_ok=True)
SHIPS = {'dutch_ship_medium': ('fluyt', 1), 'dutch_ship_large_01': ('galleon', 1), 'dutch_ship_large_02': ('merchant', 0), 'ship_pinnace': ('frigate', 0)}
# fore, main, mizzen positions (metres forward of midships); yard clearance height; gun row
MASTS = {'fluyt': (5.4, -1.5, -6.9, 7.2, 1.45), 'galleon': (7.8, -3.0, -10.8, 10.0, 2.0), 'merchant': (7.8, -3.0, -10.8, 10.0, 2.0), 'frigate': (9.5, -1.6, -11.4, 10.0, 3.3)}
decks = {}


def split_rig(o, name):
    fore, main, miz, clear, _ = MASTS[name]
    me = o.data; V = [v.co.copy() for v in me.vertices]
    par = list(range(len(V))); seen = {}
    def f(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for i, v in enumerate(V):
        k = (round(v.x, 3), round(v.y, 3), round(v.z, 3))
        if k in seen: par[f(i)] = f(seen[k])
        else: seen[k] = i
    for p in me.polygons:
        for a in p.vertices[1:]: par[f(a)] = f(p.vertices[0])
    comp = {}
    for i in range(len(V)): comp.setdefault(f(i), []).append(i)
    group = {}; dropped = 0
    for root, ids in comp.items():
        c = [V[i] for i in ids]; us = [-v.y for v in c]; zs = [v.z for v in c]; xs = [v.x for v in c]
        u0, u1, z1 = min(us), max(us), max(zs); um = (u0 + u1) / 2
        yardish = any(abs(v.x) > 1.7 and v.z > clear for v in c) or (max(xs) - min(xs) > 2.4 and max(zs) - min(zs) < 1.3 and min(zs) > clear * 0.7 and u1 < fore + 3)
        lateen = u1 - u0 > 4 and z1 - min(zs) > 7 and u0 < miz - 1.5 and u1 < main + 1
        astern = any(-v.y < miz - 1.2 and v.z > clear * 1.25 for v in c)
        # Loose tackle that used to hang from the removed yards.
        du = min(abs(um - m) for m in (fore, main, miz)); cx = (min(xs) + max(xs)) / 2
        stray = max(max(xs) - min(xs), u1 - u0, z1 - min(zs)) < 0.8 and min(zs) > clear * 0.62 and math.hypot(cx, du) > 0.75 and um < fore + 2.6
        if stray or yardish or lateen or (astern and u0 > miz - 9 and u1 - u0 > 1): group[root] = None; dropped += 1; continue
        if u1 - u0 > 4.5 and um < fore + 2: g = 'stays'
        elif um > fore + 2.6: g = 'bow'
        else: g = 'fore' if um > (fore + main) / 2 else 'main' if um > (main + miz) / 2 - 0.6 else 'mizzen'
        group[root] = g
    out = []
    for g in ('bow', 'fore', 'main', 'mizzen', 'stays'):
        faces = [p.index for p in me.polygons if group[f(p.vertices[0])] == g]
        if not faces: continue
        c = o.copy(); c.data = me.copy(); c.name = 'rig_' + g; bpy.context.scene.collection.objects.link(c)
        import bmesh
        bm = bmesh.new(); bm.from_mesh(c.data); bm.faces.ensure_lookup_table(); fs = set(faces)
        bmesh.ops.delete(bm, geom=[x for x in bm.faces if x.index not in fs], context='FACES'); bm.to_mesh(c.data); bm.free(); out.append(c)
    tops = {g: round(max(v.co.z for v in c.data.vertices), 2) for g, c in zip([x.name[4:] for x in out], out)}
    bpy.data.objects.remove(o); print('@@', name, 'dropped', dropped, 'of', len(comp), tops)
    return out, tops


def decimate(o, tris):
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if n <= tris: return
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / n
    bpy.ops.object.modifier_apply(modifier='d')


for src, (name, bow_x) in SHIPS.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    d = os.path.join(PH, src)
    bpy.ops.import_scene.gltf(filepath=os.path.join(d, [f for f in os.listdir(d) if f.endswith('.gltf')][0]))
    objs = [o for o in bpy.data.objects if o.type == 'MESH']
    rot = Matrix.Rotation(-math.pi / 2 if bow_x else 0, 4, 'Z')
    keep = []
    for o in objs:
        mw = rot @ o.matrix_world
        o.parent = None; o.matrix_world = Matrix.Identity(4); o.data.transform(mw)
        part = o.name.replace(src + '_', '').split('.')[0]
        if part == 'sails': bpy.data.objects.remove(o); continue
        o.name = 'rig' if part == 'rigging' else ('hull' if part == 'hull' else 'hull_' + part)
        keep.append(o)
    hull = next(o for o in keep if o.name == 'hull')
    ys = [v.co.y for v in hull.data.vertices]; mid = (min(ys) + max(ys)) / 2
    for o in keep: o.data.transform(Matrix.Translation((0, -mid, 0)))
    xs = [v.co.x for v in hull.data.vertices]
    L, B = max(ys) - min(ys), max(xs) - min(xs)
    dg = bpy.context.evaluated_depsgraph_get()
    from mathutils.bvhtree import BVHTree
    trees = [BVHTree.FromPolygons([v.co for v in o.data.vertices], [p.vertices for p in o.data.polygons]) for o in keep if o.name != 'rig' and o.name != 'hull_details']
    side = []; gz = MASTS[name][4]
    hull_tree = BVHTree.FromPolygons([v.co for v in hull.data.vertices], [p.vertices for p in hull.data.polygons])
    for i in range(25):
        u = (i / 24 - 0.5) * L * 0.8; h = hull_tree.ray_cast(Vector((40, -u, gz)), Vector((-1, 0, 0)))[0]; side.append([round(u, 2), round(h.x, 2) if h else None])
    prof = []
    for i in range(41):
        u = (i / 40 - 0.5) * L * 0.92  # u forward = -y
        hs = []
        for x in (-0.16, -0.1, 0.1, 0.16):
            h = [t.ray_cast(Vector((x * B, -u, 40)), Vector((0, 0, -1)))[0] for t in trees]
            h = [p.z for p in h if p]
            if h: hs.append(max(h))
        hs.sort(); prof.append([round(u, 2), round(hs[len(hs) // 2], 2) if hs else None])
    decks[name] = {'length': round(L, 2), 'beam': round(B, 2), 'offset': round(mid, 2), 'deck': prof}
    for im in bpy.data.images:
        big = src + '_hull' in im.name or '_deck' in im.name or '_aft' in im.name
        if im.size[0] > (2048 if big and 'arm' not in im.name else 1024): im.scale(*(2 * [2048 if big and 'arm' not in im.name else 1024]))
    rig = next(o for o in keep if o.name == 'rig'); keep.remove(rig); parts, tops = split_rig(rig, name); keep += parts
    decks[name].update(side=side, gunZ=gz, masts=MASTS[name][:3], tops=tops)
    lods = []
    for o in list(keep):
        if o.name.startswith('rig'): decimate(o, 14000)
        if o.name in ('hull_interior', 'rig_stays'): continue
        c = o.copy(); c.data = o.data.copy(); c.name = o.name + '_lod'; bpy.context.scene.collection.objects.link(c)
        decimate(c, 900 if o.name.startswith('rig') else 4500 if o.name == 'hull' else 1500); lods.append(c)
    bpy.ops.object.select_all(action='DESELECT')
    for o in keep + lods: o.data.name = o.name; o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + '.glb'), export_format='GLB', use_selection=True, export_image_format='WEBP', export_image_quality=80, export_apply=True)
    print('@@', name, [(o.name, len(o.data.polygons)) for o in keep + lods], round(mid, 2))
json.dump(decks, open(os.path.join(OUT, 'decks.json'), 'w'))
