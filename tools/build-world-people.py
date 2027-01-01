"""Tailor period townsfolk and bind them to the game's 65-bone skeleton.

  BLENDER_USER_RESOURCES=<profile with MPFB2 + CC0 asset packs> \
  blender --background --python tools/build-world-people.py -- <out_dir> [name ...]

Bodies come from MPFB2 (CC0 output); garments are cut from its clothing helper
surfaces; everything is baked to one atlas per person. Joints keep their real
proportions but take the rest orientations of the Universal Animation Library,
so every existing clip plays unchanged. Writes <name>.glb with meshes lod0/lod1.
"""
import bpy, bmesh, sys, os, json, math, struct, importlib, io
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
from mathutils import noise as mnoise

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from people_cast import CAST
args = sys.argv[sys.argv.index('--') + 1:]; OUT = args[0]; only = args[1:]
os.makedirs(OUT, exist_ok=True)
MOD = 'bl_ext.user_default.mpfb'
RIG_SRC = os.path.join(HERE, 'public/assets/quaternius/characters/outfits/Male_Peasant.glb')
ATLAS = 2048


def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c]


# ---------------------------------------------------------------- materials
FABRIC = {  # weave scale, bump, roughness, mottling
    'wool': (520, 0.35, 0.95, 0.20), 'linen': (640, 0.28, 0.92, 0.12), 'silk': (900, 0.08, 0.45, 0.10), 'leather': (90, 0.35, 0.55, 0.34),
    'felt': (300, 0.2, 0.97, 0.18), 'straw': (160, 0.7, 0.85, 0.22), 'metal': (30, 0.05, 0.32, 0.12), 'canvas': (420, 0.45, 0.95, 0.25),
}


def material(name, color=None, img=None, normal=None, kind=None, rough=None, tint=0.0, gain=(1, 1, 1), dirt=0.35, stripe=None, alpha=False, sat=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    N, L = nt.nodes, nt.links
    def node(t, **kw):
        n = N.new(t)
        for k, v in kw.items(): setattr(n, k, v)
        return n
    out = node('ShaderNodeOutputMaterial'); bsdf = node('ShaderNodeBsdfPrincipled'); L.new(bsdf.outputs[0], out.inputs[0])
    uv = node('ShaderNodeUVMap', uv_map='src'); co = node('ShaderNodeTexCoord')
    if img:
        t = node('ShaderNodeTexImage', image=bpy.data.images.load(img, check_existing=True)); L.new(uv.outputs[0], t.inputs[0])
        hsv = node('ShaderNodeHueSaturation'); hsv.inputs['Saturation'].default_value = sat; L.new(t.outputs[0], hsv.inputs['Color'])
        mul = node('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); mul.inputs[0].default_value = 1; L.new(hsv.outputs[0], mul.inputs[6]); mul.inputs[7].default_value = (*gain, 1)
        col = mul.outputs[2]; al = t.outputs[1] if alpha else None
    else:
        base = node('ShaderNodeRGB'); base.outputs[0].default_value = (*lin(color), 1); col = base.outputs[0]; al = None
    if normal:
        nm = node('ShaderNodeNormalMap', uv_map='src'); t = node('ShaderNodeTexImage', image=bpy.data.images.load(normal, check_existing=True)); t.image.colorspace_settings.name = 'Non-Color'
        L.new(uv.outputs[0], t.inputs[0]); L.new(t.outputs[0], nm.inputs[1]); L.new(nm.outputs[0], bsdf.inputs['Normal'])
    r = rough if rough is not None else 0.6
    if kind:
        sc, bump, r0, mott = FABRIC[kind]; r = rough if rough is not None else r0
        if stripe:
            sx = node('ShaderNodeSeparateXYZ'); L.new(co.outputs['Object'], sx.inputs[0])
            ang = node('ShaderNodeMath', operation='ARCTAN2'); L.new(sx.outputs[0], ang.inputs[0]); L.new(sx.outputs[1], ang.inputs[1])
            src = ang.outputs[0]; k = 26
            if stripe[1] == 'h': src = sx.outputs[2]; k = 190
            mu = node('ShaderNodeMath', operation='MULTIPLY'); mu.inputs[1].default_value = k; L.new(src, mu.inputs[0])
            si = node('ShaderNodeMath', operation='SINE'); L.new(mu.outputs[0], si.inputs[0]); gt = node('ShaderNodeMath', operation='GREATER_THAN'); gt.inputs[1].default_value = 0.2; L.new(si.outputs[0], gt.inputs[0])
            mx = node('ShaderNodeMix', data_type='RGBA'); L.new(gt.outputs[0], mx.inputs[0]); L.new(col, mx.inputs[6]); mx.inputs[7].default_value = (*lin(stripe[0]), 1); col = mx.outputs[2]
        # Wear: broad mottling, faded high spots, grime towards the hem.
        big = node('ShaderNodeTexNoise'); big.inputs['Scale'].default_value = 4; big.inputs['Detail'].default_value = 5; big.inputs['Roughness'].default_value = 0.42; L.new(co.outputs['Object'], big.inputs[0])
        rng = node('ShaderNodeMapRange'); L.new(big.outputs[0], rng.inputs[0]); rng.inputs[1].default_value = 0.3; rng.inputs[2].default_value = 0.7; rng.inputs[3].default_value = 1 - mott * 0.6; rng.inputs[4].default_value = 1 + mott * 0.45
        mul = node('ShaderNodeVectorMath', operation='SCALE'); L.new(col, mul.inputs[0]); L.new(rng.outputs[0], mul.inputs[3]); col = mul.outputs[0]
        if dirt:
            sx = node('ShaderNodeSeparateXYZ'); L.new(co.outputs['Object'], sx.inputs[0]); g = node('ShaderNodeMapRange'); L.new(sx.outputs[2], g.inputs[0]); g.inputs[1].default_value = 0.0; g.inputs[2].default_value = 0.42; g.inputs[3].default_value = dirt; g.inputs[4].default_value = 0.0
            gm = node('ShaderNodeMath', operation='MULTIPLY'); L.new(g.outputs[0], gm.inputs[0]); L.new(big.outputs[0], gm.inputs[1])
            mx = node('ShaderNodeMix', data_type='RGBA'); L.new(gm.outputs[0], mx.inputs[0]); L.new(col, mx.inputs[6]); mx.inputs[7].default_value = (*lin('#6b5a42'), 1); col = mx.outputs[2]
        # Weave plus soft drape folds as bump.
        wv = node('ShaderNodeTexNoise'); wv.inputs['Scale'].default_value = sc; L.new(co.outputs['Object'], wv.inputs[0])
        st = node('ShaderNodeMapping'); st.inputs['Scale'].default_value = (5.2, 5.2, 1.3); L.new(co.outputs['Object'], st.inputs[0])
        fo = node('ShaderNodeTexNoise'); fo.inputs['Detail'].default_value = 1; fo.inputs['Distortion'].default_value = 0.5; L.new(st.outputs[0], fo.inputs[0])
        height, crease = fo.outputs[0], None
        if kind in ('wool', 'linen', 'silk', 'canvas'): # sharp creases between the soft folds, where cloth has been sat in and slept in
            s2 = node('ShaderNodeMapping'); s2.inputs['Scale'].default_value = (11, 11, 3.4); s2.inputs['Rotation'].default_value = (0.25, 0.2, 0); L.new(co.outputs['Object'], s2.inputs[0])
            n2 = node('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 1; n2.inputs['Detail'].default_value = 1; n2.inputs['Distortion'].default_value = 0.35; L.new(s2.outputs[0], n2.inputs[0])
            d2 = node('ShaderNodeMath', operation='SUBTRACT'); d2.inputs[1].default_value = 0.5; L.new(n2.outputs[0], d2.inputs[0]); a2 = node('ShaderNodeMath', operation='ABSOLUTE'); L.new(d2.outputs[0], a2.inputs[0])
            cr = node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP'); L.new(a2.outputs[0], cr.inputs[0]); cr.inputs[1].default_value = 0.0; cr.inputs[2].default_value = 0.10; cr.inputs[3].default_value = 0.0; cr.inputs[4].default_value = 1.0
            ad = node('ShaderNodeMath', operation='MULTIPLY_ADD'); L.new(cr.outputs[0], ad.inputs[0]); ad.inputs[1].default_value = 0.30; L.new(fo.outputs[0], ad.inputs[2]); height, crease = ad.outputs[0], cr.outputs[0]
        b1 = node('ShaderNodeBump'); b1.inputs['Strength'].default_value = 0.0 if kind in ('metal',) else (0.7 if crease else 0.3); b1.inputs['Distance'].default_value = 0.02; L.new(height, b1.inputs['Height'])
        b2 = node('ShaderNodeBump'); b2.inputs['Strength'].default_value = bump; b2.inputs['Distance'].default_value = 0.0015; L.new(wv.outputs[0], b2.inputs['Height']); L.new(b1.outputs[0], b2.inputs['Normal']); L.new(b2.outputs[0], bsdf.inputs['Normal'])
        # Fold shading survives at a distance where normals blur out.
        fr = node('ShaderNodeMapRange'); L.new(fo.outputs[0], fr.inputs[0]); fr.inputs[1].default_value = 0.28; fr.inputs[2].default_value = 0.70; fr.inputs[3].default_value = 0.82; fr.inputs[4].default_value = 1.07
        ml = node('ShaderNodeVectorMath', operation='SCALE'); L.new(col, ml.inputs[0]); L.new(fr.outputs[0], ml.inputs[3]); col = ml.outputs[0]
        if crease:
            c3 = node('ShaderNodeMapRange'); L.new(crease, c3.inputs[0]); c3.inputs[3].default_value = 0.87; c3.inputs[4].default_value = 1.03; m3 = node('ShaderNodeVectorMath', operation='SCALE'); L.new(col, m3.inputs[0]); L.new(c3.outputs[0], m3.inputs[3]); col = m3.outputs[0]
    m['rough'] = float(r); m['tint'] = float(tint)
    PASS[m.name] = (col, al)
    return m


PASS = {}


# ---------------------------------------------------------------- geometry
def obj_from(verts, faces, name, groups=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if groups:
        for g, d in groups.items():
            vg = o.vertex_groups.new(name=g)
            for i, w in d: vg.add([i], w, 'REPLACE')
    return o


class Body:
    def __init__(s, spec):
        H = importlib.import_module(MOD + '.services.humanservice').HumanService
        T = importlib.import_module(MOD + '.services.targetservice').TargetService
        s.cache = {}; s.H = H; b = spec['body']; race = b.get('race', 'caucasian')
        d = T.get_default_macro_info_dict()
        d.update({k: b.get(k, d[k]) for k in ('gender', 'age', 'muscle', 'weight', 'proportions', 'height', 'cupsize', 'firmness')})
        d['race'] = {r: (0.86 if r == race else 0.07) for r in ('asian', 'caucasian', 'african')}
        s.obj = H.create_human(macro_detail_dict=d, scale=0.1, feet_on_ground=True, mask_helpers=False)
        TS = T
        for tgt, w in (b.get('targets') or {}).items():
            try: TS.set_target_value(s.obj, tgt, w, delete_target_on_zero=True)
            except Exception as e: print('@@ target', tgt, e)
        s.rig = H.add_builtin_rig(s.obj, 'game_engine'); s.spec = spec
        dg = bpy.context.evaluated_depsgraph_get(); ev = s.obj.evaluated_get(dg).to_mesh()
        s.co = np.array([v.co[:] for v in ev.vertices]); s.nor = np.array([v.normal[:] for v in ev.vertices])
        me = s.obj.data; s.faces = [tuple(p.vertices) for p in me.polygons]
        s.gn = [g.name for g in s.obj.vertex_groups]; s.w = [{s.gn[g.group]: g.weight for g in v.groups if g.weight > 1e-4} for v in me.vertices]
        s.bones = {x.name: np.array(x.head_local[:]) for x in s.rig.data.bones}; s.tails = {x.name: np.array(x.tail_local[:]) for x in s.rig.data.bones}
        J = s.bones; s.waist = J['spine_01'][2] + 0.02; s.crotch = J['thigh_l'][2] - 0.07; s.knee = J['calf_l'][2]; s.chin = J['head'][2] if 'head' in J else J['neck_01'][2] + 0.09; s.neck = J['neck_01'][2]
        s.k = s.co[[i for i, w in enumerate(s.w) if 'body' in w]][:, 2].max() / 1.72  # build scale
        s.gums()
        # Limb parameters: 0..1 upper segment, 1..2 lower segment.
        s.arm = np.full(len(s.co), -1.0); s.leg = np.full(len(s.co), -1.0)
        for i, w in enumerate(s.w):
            for side in 'lr':
                a = sum(w.get(f'{b}_{side}', 0) for b in ('upperarm', 'lowerarm', 'hand')); l = sum(w.get(f'{b}_{side}', 0) for b in ('thigh', 'calf', 'foot'))
                if a > 0.4: s.arm[i] = s.seg(s.co[i], J[f'upperarm_{side}'], J[f'lowerarm_{side}'], J[f'hand_{side}'])
                if l > 0.4: s.leg[i] = s.seg(s.co[i], J[f'thigh_{side}'], J[f'calf_{side}'], J[f'foot_{side}'])
        me = s.obj.data; uvl = me.uv_layers[0].data; s.uv = [tuple(uvl[i].uv) for i in range(len(uvl))]; s.loopstart = [p.loop_start for p in me.polygons]

    def gums(s):
        """Draw the lining of the mouth in from the cheeks: a thinner face than the model's would let it show through."""
        fs = [f for f in s.faces if all('body' in s.w[i] for i in f) and max(s.co[i][2] for i in f) > s.neck]; N = np.zeros_like(s.co); near = {}
        for f in fs:
            p = s.co[list(f)]; n = np.cross(p[1] - p[0], p[2] - p[0])
            for i, v in enumerate(f): N[v] += n; near.setdefault(v, set()).update((f[i - 1], f[(i + 1) % len(f)]))
        N /= np.linalg.norm(N, axis=1)[:, None] + 1e-12; tree = BVHTree.FromPolygons([Vector(c) for c in s.co], fs)
        inside = {v for v in near if tree.ray_cast(Vector(s.co[v] + N[v] * 1e-4), Vector(N[v]), 0.12)[0] is not None}
        lips = [v for v in near if 'lips' in s.w[v]]; todo = [v for v in lips if v in inside]; seen = set(todo)
        while todo:
            for u in near[todo.pop()]:
                if u in inside and u not in seen: seen.add(u); todo.append(u)
        rim = s.co[lips]; mid = rim.mean(0) + np.array([0, 0.03, 0]); moved = 0
        for v in seen:
            w = np.clip((np.linalg.norm(rim - s.co[v], axis=1).min() - 0.002) / 0.008, 0, 1) * 0.28; moved += w > 0; s.co[v] = s.co[v] * (1 - w) + mid * w
        print('@@ gums', len(seen), 'moved', int(moved), 'reach', round(float(np.abs(s.co[list(seen)][:, 0]).max()), 3), 'top', round(float((s.co[list(seen)] - mid)[:, 2].max()), 3))

    @staticmethod
    def seg(p, a, b, c):
        def t(p, a, b): d = b - a; return float(np.dot(p - a, d) / np.dot(d, d))
        u = t(p, a, b); v = t(p, b, c)
        return 1 + max(0, v) if v > 0 and u > 0.8 else min(1, max(0, u))

    def topo(s, group):
        """Faces of one vertex group; clothing helpers are split once so cuts follow the pattern, not the quads."""
        if group in s.cache: return s.cache[group]
        F, UV = [], []
        for fi, f in enumerate(s.faces):
            if all(group in s.w[i] for i in f): F.append(f); UV.append([np.array(s.uv[s.loopstart[fi] + k]) for k in range(len(f))])
        if group == 'body': t = (s.co, s.nor, s.arm, s.leg, s.w, F, UV)
        else:
            co, no, ar, le, w = list(s.co), list(s.nor), list(s.arm), list(s.leg), list(s.w); mid = {}; F2, UV2 = [], []
            def mix(ids):
                k = tuple(sorted(ids))
                if k not in mid:
                    mid[k] = len(co); co.append(np.mean([s.co[i] for i in k], 0)); n = np.mean([s.nor[i] for i in k], 0); no.append(n / (np.linalg.norm(n) + 1e-9)); ar.append(max(s.arm[i] for i in k)); le.append(max(s.leg[i] for i in k)); d = {}
                    for i in k:
                        for g, v in s.w[i].items(): d[g] = d.get(g, 0) + v / len(k)
                    w.append(d)
                return mid[k]
            for f, u in zip(F, UV):
                n = len(f); c = mix(f); uc = np.mean(u, 0)
                for k in range(n): F2.append((f[k], mix((f[k], f[(k + 1) % n])), c, mix((f[k - 1], f[k])))); UV2.append([u[k], (u[k] + u[(k + 1) % n]) / 2, uc, (u[k - 1] + u[k]) / 2])
            t = (np.array(co), np.array(no), np.array(ar), np.array(le), w, F2, UV2)
        s.cache[group] = t; return t

    def cut(s, group, keep, offset, name, mat, wrinkle=0.004, smooth=0, rim=0.004, subdiv=0, z=(), arm=(), leg=(), snap=None, carve=None):
        """Lift faces of a helper group off the body into a garment. Edges near the given heights or limb stations are cut there exactly."""
        CO, NO, AR, LE, WT, FA, UV = s.topo(group); s.cw = WT; idx = {}; faces = []; uvs = []
        for f, u in zip(FA, UV):
            c = CO[list(f)].mean(0); a = max(AR[i] for i in f); l = max(LE[i] for i in f)
            if not keep(c, a, l, f): continue
            faces.append([idx.setdefault(i, len(idx)) for i in f]); uvs += u
        if not faces: print('@@ empty garment', name); return None
        co = np.zeros((len(idx), 3)); gr = {}; J = s.bones; edge = {}; near = lambda v, levels, e: next((q for q in levels if abs(v - q) < e), None)
        for f in faces:
            for a, b in zip(f, f[1:] + f[:1]): q = (min(a, b), max(a, b)); edge[q] = edge.get(q, 0) + 1
        rim_ = {i for q, c in edge.items() if c == 1 for i in q}
        def trim(p, i):
            sd = 'l' if p[0] * J['hand_l'][0] > 0 else 'r'; q = near(AR[i], arm, 0.3)
            if q is not None: a0, a1, a2 = J[f'upperarm_{sd}'], J[f'lowerarm_{sd}'], J[f'hand_{sd}']; return p + (q - AR[i]) * ((a2 - a1) if q > 1 else (a1 - a0))
            q = near(LE[i], leg, 0.3)
            if q is not None: a0, a1, a2 = J[f'thigh_{sd}'], J[f'calf_{sd}'], J[f'foot_{sd}']; return p + (q - LE[i]) * ((a2 - a1) if q > 1 else (a1 - a0))
            q = near(p[2], z, 0.085 * s.k)
            return np.array([p[0], p[1], q]) if q is not None and AR[i] < 0.3 else p
        for i, j in idx.items():
            p = CO[i]; n = NO[i]; w = mnoise.noise(Vector(p * 9)) * wrinkle + mnoise.noise(Vector(p * 23)) * wrinkle * 0.5
            co[j] = p + n * (offset(p, AR[i], LE[i]) * s.k + w)
            if j in rim_ and (z or arm or leg): co[j] = trim(co[j], i)
            if snap and j in rim_: co[j] = snap(co[j])
            for g, v in WT[i].items():
                if g in s.bones: gr.setdefault(g, []).append((j, v))
        if group != 'body' or name != 'skin': s.hem(co, faces)
        o = obj_from(co, faces, name, gr); o.data.materials.append(mat)
        uv = o.data.uv_layers.new(name='src')
        for i, q in enumerate(uvs): uv.data[i].uv = q
        if carve: s.slit(o, *carve)
        s.finish(o, smooth, rim, subdiv); return o

    @staticmethod
    def slit(o, vz, lean, half, top, fy):
        """Open the neck of a garment with straight cuts: a V down the breast to vz, and level with top behind."""
        bm = bmesh.new(); bm.from_mesh(o.data)
        chest = lambda f: (c := f.calc_center_median()).y < fy + 0.02 and c.z > vz - 0.06 and abs(c.x) < 0.16
        for sg in (1, -1): # the line x = sg * ((z - vz) * lean + half)
            g = [f for f in bm.faces if chest(f)]; g += list({e for f in g for e in f.edges}) + list({v for f in g for v in f.verts})
            bmesh.ops.bisect_plane(bm, geom=g, plane_co=Vector((sg * half, 0, vz)), plane_no=Vector((sg, 0, -lean)).normalized(), dist=1e-4)
        bmesh.ops.bisect_plane(bm, geom=list(bm.faces) + list(bm.edges) + list(bm.verts), plane_co=Vector((0, fy + 0.02, 0)), plane_no=Vector((0, 1, 0)), dist=1e-4) # square behind the neck
        if top: bmesh.ops.bisect_plane(bm, geom=list(bm.faces) + list(bm.edges) + list(bm.verts), plane_co=Vector((0, 0, top)), plane_no=Vector((0, 0, 1)), dist=1e-4)
        gone = [f for f in bm.faces if (chest(f) and abs((c := f.calc_center_median()).x) < (c.z - vz) * lean + half) or (top and f.calc_center_median().z > top)]
        bmesh.ops.delete(bm, geom=gone, context='FACES'); bm.to_mesh(o.data); bm.free()

    def panel(s, name, mat, top, bot, half, offset, wrinkle=0.005, rim=0.004, nu=18, nv=26):
        """A squared cloth hung over the front of the skirt helper: its own grid, so the edges are cut straight. half(z) is the half width in metres."""
        CO, NO, AR, LE, WT, FA, UV = s.topo('helper-skirt'); tree = BVHTree.FromPolygons([Vector(c) for c in CO], [list(f) for f in FA]); P = np.zeros((nv + 1, nu + 1, 3)); N = np.zeros_like(P); W8 = {}
        for r in range(nv + 1):
            for c in range(nu + 1):
                u = 2 * c / nu - 1; z = top + (bot + 0.045 * s.k * abs(u) ** 7 - top) * r / nv; x = u * half(z); hit, _, fi, _ = tree.ray_cast(Vector((x, -2, z)), Vector((0, 1, 0)))
                if hit is None: hit, _, fi, _ = tree.find_nearest(Vector((x, -0.3, z)))
                ids = list(FA[fi]); d = np.array([1 / (1e-3 + np.linalg.norm(CO[i] - np.array(hit))) for i in ids]); d /= d.sum(); P[r, c] = (x, hit[1], z); N[r, c] = sum(NO[i] * q for i, q in zip(ids, d))
                for i, q in zip(ids, d):
                    for g, v in WT[i].items():
                        if g in s.bones: W8.setdefault(g, {}); W8[g][r * (nu + 1) + c] = W8[g].get(r * (nu + 1) + c, 0) + v * q
        for _ in range(4): # the helper's facets must not show through
            for A in (P[..., 1:2], N): A[1:-1] += 0.5 * ((A[:-2] + A[2:]) / 2 - A[1:-1]); A[:, 1:-1] += 0.5 * ((A[:, :-2] + A[:, 2:]) / 2 - A[:, 1:-1])
        N[..., 0] *= 0.35; N /= np.linalg.norm(N, axis=2, keepdims=True) + 1e-9 # it hangs forward of the hips, not round them
        co = [P[r, c] + N[r, c] * (offset(P[r, c], -1, -1) * s.k + mnoise.noise(Vector(P[r, c] * 9)) * wrinkle + mnoise.noise(Vector(P[r, c] * 23)) * wrinkle * 0.5) for r in range(nv + 1) for c in range(nu + 1)]
        o = obj_from(co, [(r * (nu + 1) + c, (r + 1) * (nu + 1) + c, (r + 1) * (nu + 1) + c + 1, r * (nu + 1) + c + 1) for r in range(nv) for c in range(nu)], name, {g: list(d.items()) for g, d in W8.items()})
        o.data.materials.append(mat); o.data.uv_layers.new(name='src'); s.finish(o, 0, rim); return o

    @staticmethod
    def hem(co, faces, n=9):
        """Relax cut edges into clean seams without shrinking them."""
        cnt = {}
        for f in faces:
            for a, b in zip(f, list(f[1:]) + [f[0]]): k = (min(a, b), max(a, b)); cnt[k] = cnt.get(k, 0) + 1
        nb = {}
        for (a, b), c in cnt.items():
            if c == 1: nb.setdefault(a, []).append(b); nb.setdefault(b, []).append(a)
        v = [i for i in nb if len(nb[i]) == 2]
        if not v: return
        A = np.array([nb[i][0] for i in v]); C = np.array([nb[i][1] for i in v]); v = np.array(v)
        for _ in range(n):
            for lam in (0.6, -0.5): co[v] += lam * ((co[A] + co[C]) / 2 - co[v])

    def finish(s, o, smooth=0, rim=0.004, subdiv=0):
        bpy.context.view_layer.objects.active = o
        def mod(t, **kw):
            m = o.modifiers.new(t, t)
            for k, v in kw.items(): setattr(m, k, v)
            bpy.ops.object.modifier_apply(modifier=m.name)
        if smooth: mod('SMOOTH', factor=0.5, iterations=smooth)
        if subdiv: mod('SUBSURF', levels=subdiv)
        if rim: mod('SOLIDIFY', thickness=rim, offset=-1, use_rim=True, use_rim_only=True)
        for p in o.data.polygons: p.use_smooth = True

    def rigid(s, verts, faces, name, mat, bone):
        o = obj_from(verts, faces, name, {bone: [(i, 1.0) for i in range(len(verts))]}); o.data.materials.append(mat); o.data.uv_layers.new(name='src')
        for p in o.data.polygons: p.use_smooth = True
        return o

    def head(s):
        ids = [i for i, w in enumerate(s.w) if 'scalp' in w]; c = s.co[ids]
        top = c[:, 2].max(); lo = top - 0.083 * s.k; ring = np.array([s.co[i] for i, w in enumerate(s.w) if 'body' in w and abs(s.co[i][2] - lo) < 0.012 and w.get('head', w.get('Head', 0)) > 0.5])
        cx, cy = ring[:, 0].mean(), (ring[:, 1].max() + ring[:, 1].min()) / 2
        return np.array([cx, cy, lo]), (ring[:, 0].max() - ring[:, 0].min()) / 2 + 0.012, (ring[:, 1].max() - ring[:, 1].min()) / 2 + 0.014, top


def revolve(profile, n, shape):
    """profile: [(t, ...)] rows; shape(row, theta) -> xyz"""
    V = [shape(r, 2 * math.pi * i / n) for r in profile for i in range(n)]; F = []
    for j in range(len(profile) - 1):
        for i in range(n): F.append((j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i))
    return V, F


def hat(B, style, color, trim=None):
    c, rx, ry, top = B.head(); hb = 'head' if 'head' in B.bones else 'Head'; k = B.k; kind = 'straw' if style == 'straw' else 'felt'; n = 40; tilt = -0.05
    crown = {'tricorn': 0.092, 'felt': 0.088, 'straw': 0.086, 'bicorn': 0.095, 'round': 0.090}[style] * k; brim = {'tricorn': 0.115, 'felt': 0.085, 'straw': 0.13, 'bicorn': 0.12, 'round': 0.045}[style] * k
    def P(r, a):
        kindr, t = r; ca, sa = math.sin(a), -math.cos(a)  # a = 0 is the face
        if kindr == 'c': q = math.sqrt(max(0.02, 1 - (min(1, t * 0.88)) ** 5)); z = crown * min(1, t * 1.1) - (0.008 * math.sin(a * 2) if t > 0.8 else 0); return (c[0] + ca * rx * q, c[1] + sa * ry * q, c[2] + z)
        if kindr == 'top': return (c[0], c[1], c[2] + crown * 0.985)
        w = brim * t; lift = 0; out = w
        if style == 'tricorn': f = (0.5 - 0.5 * math.cos(3 * a)) ** 0.7; out = w * (1 - 0.72 * f) * (1.12 if f < 0.2 else 1); lift = w * (0.92 * f + 0.10)
        elif style == 'bicorn': f = abs(math.cos(a)) ** 0.6; out = w * (1 - 0.8 * f); lift = w * f
        else: lift = -w * 0.16 + 0.03 * k * t * abs(math.sin(a)) ** 3 * (0 if style == 'straw' else 1) + 0.006 * math.sin(a * 5) * t
        return (c[0] + ca * (rx + out), c[1] + sa * (ry + out), c[2] + lift)
    rows = [('b', 1.0), ('b', 0.97), ('b', 0.66), ('b', 0.33), ('b', 0.0), ('c', 0.0), ('c', 0.35), ('c', 0.7), ('c', 0.86), ('c', 1.0), ('c', 1.12)]
    V, F = revolve(rows, n, P); V.append(P(('top', 0), 0)); F += [(len(V) - 1, (len(rows) - 1) * n + (i + 1) % n, (len(rows) - 1) * n + i) for i in range(n)]
    V = [(x, y * math.cos(tilt) if False else y, z + (y - c[1]) * tilt) for x, y, z in V]
    out = [B.rigid(V, [tuple(reversed(f)) for f in F], 'hat', material('hat', color, kind=kind, tint=0.0, dirt=0), hb)]
    B.finish(out[0], 0, 0.004)
    if trim:
        def Q(r, a): p = P(r, a); return p
        V2, F2 = revolve([('b', 1.015), ('b', 0.9)], n, Q) if style in ('tricorn', 'bicorn') else revolve([('c', 0.0), ('c', 0.28)], n, lambda r, a: tuple(np.array(P(r, a)) + np.array([math.sin(a), -math.cos(a), 0]) * 0.003))
        V2 = [(x, y, z + (y - c[1]) * tilt + 0.002) for x, y, z in V2]; o = B.rigid(V2, F2, 'hattrim', material('hattrim', trim, kind='silk', dirt=0), hb); B.finish(o, 0, 0.006); out.append(o)
    return out


def tube(path, r, n=6):
    V, F = [], []; path = [np.array(p) for p in path]
    for i, p in enumerate(path):
        d = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]; d = d / np.linalg.norm(d); a = np.cross(d, [0, 0, 1]); a = a / (np.linalg.norm(a) + 1e-6); b = np.cross(d, a); rr = r if np.isscalar(r) else r[i]
        V += [tuple(p + (a * math.cos(t) + b * math.sin(t)) * rr) for t in np.linspace(0, 2 * math.pi, n, endpoint=False)]
    for j in range(len(path) - 1): F += [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for i in range(n)]
    return V, F


def btree(o): return BVHTree.FromPolygons([v.co for v in o.data.vertices], [p.vertices for p in o.data.polygons])


def flesh(B):
    """The bare body, to tell the outside of a garment from its inside."""
    if 'flesh' not in B.cache: B.cache['flesh'] = BVHTree.FromPolygons([Vector(c) for c in B.co], [f for f in B.faces if all('body' in B.w[i] for i in f)])
    return B.cache['flesh']


def clear(B, o, tree, gap, out=True, reach=0.06, slack=0.010):
    """Move a garment off another: outwards to lie over it, or inwards to lie under it. Points past the other's edge stay put."""
    vs = o.data.vertices; push = {}
    for v in vs:
        p, n, _, d = tree.find_nearest(v.co, reach * B.k)
        if p is None: continue
        q = flesh(B).find_nearest(v.co)[1]
        if n.dot(q) < 0: n = -n  # hems turn inwards
        s = (v.co - p).dot(n)
        if ((v.co - p) - n * s).length > slack * B.k: continue
        need = gap - s if out else s + gap
        if need > 0: push[v.index] = n * need if out else n * -need
    if not push: return 0
    if out:  # neighbours lean with it, so the cloth swells instead of denting
        nb = {}
        for e in o.data.edges: a, b = e.vertices; nb.setdefault(a, []).append(b); nb.setdefault(b, []).append(a)
        full = {i: push.get(i, Vector()) for i in range(len(vs))}
        for _ in range(6):
            nxt = {}
            for i, d in full.items():
                m = sum((full[j] for j in nb.get(i, [])), Vector()) / max(1, len(nb.get(i, [])))
                nxt[i] = m * 0.85 if m.length * 0.85 > d.length else d
            full = nxt
        push = full
    for i, d in push.items(): vs[i].co += d
    o.data.update(); return len(push)


ORDER = ['stockings', 'chemise', 'shirt', 'breeches', 'waistcoat', 'bodice', 'skirt', 'bibskirt', 'bibtop', 'apron', 'coatskirt', 'coat', 'cuffs']
OVER = {'waistcoat': ('shirt', 'breeches'), 'bibskirt': ('breeches', 'waistcoat', 'shirt'), 'bibtop': ('shirt', 'waistcoat'), 'apron': ('skirt', 'bodice'), 'bodice': ('chemise',), 'skirt': ('bodice',), 'cuffs': ('coat',)}


def layer(B, objs, gap=0.007):
    """Everything worn over something else is let out until it clears it."""
    by = {}
    for o in objs: by.setdefault(o.name.split('.')[0], o)
    for n in ORDER:
        for under in OVER.get(n, ()):
            if n in by and under in by: clear(B, by[n], btree(by[under]), gap * B.k * (3 if n == 'apron' else 1), slack=0.035 if n == 'apron' else 0.010)


def tuck(B, objs, gap=0.003):
    """After thinning, sink whatever has come through back under what covers it."""
    by = {}
    for o in objs: by.setdefault(o.name.split('.')[0], o)
    for n in reversed(ORDER):
        for under in OVER.get(n, ()):
            if n in by and under in by: clear(B, by[under], btree(by[n]), gap * B.k * (3 if n == 'apron' else 1), out=False, slack=0.02 if n == 'apron' else 0.004)
    if 'shirt' in by and 'breeches' in by: clear(B, by['shirt'], btree(by['breeches']), gap * B.k, out=False, slack=0.004)


def dress(B, spec):
    """All garments for one person. Returns (clothing objects, cover objects)."""
    g = spec['wear']; out = []; J = B.bones; W, C, KN, NK, k = B.waist, B.crotch, B.knee, B.neck, B.k
    bell = lambda t, a, b: math.sin(math.pi * min(1, max(0, (t - a) / (b - a))))
    torso = lambda a, l: a < 0.05 and l < 0.25
    add = lambda o: out.append(o) if o else None
    front = lambda c: c[1] < J['spine_02'][1] - 0.01
    if 'stockings' in g: add(B.cut('helper-tights', lambda c, a, l, f: 0.8 < l < 1.40 and c[2] > 0.25 * k if any('boot' in x[1] for x in spec.get('assets', [])) else l > 0.8, lambda p, a, l: 0.003, 'stockings', material('stockings', g['stockings'], kind='linen', dirt=0.7), wrinkle=0.001, rim=0))
    if 'breeches' in g:
        col, cut_at, wide = g['breeches']; wide *= 0.55
        add(B.cut('helper-tights', lambda c, a, l, f: a < 0 and 0.17 * k < c[2] < W + 0.03 and l < cut_at, lambda p, a, l: 0.010 + (wide * bell(l, -0.35, cut_at + 0.12) if l >= 0 else wide * 0.3), 'breeches', material('breeches', col, kind=g.get('legcloth', 'wool'), tint=0.0), wrinkle=0.009, smooth=2, leg=(cut_at,)))
    if 'shirt' in g:
        s = g['shirt']; vz = NK - (0.02 if g.get('cravat') else s.get('v', 0.10)) * k; ln = s.get('sleeve', 1.88)
        def keep(c, a, l, f):
            if l > 0.3 or c[2] < W - 0.07 * k: return False
            if a > ln: return False
            return True
        add(B.cut('helper-tights', keep, lambda p, a, l: 0.006 + 0.004 * max(0, a) if 'coat' in g and a < g['coat'].get('sleeve', 1.74) - 0.04 else 0.010 + (0.017 * s.get('puff', 1) * bell(a, 0.2, ln + 0.02) if a > 0 else 0.004), 'shirt', material('shirt', s['color'], kind=s.get('kind', 'linen'), tint=s.get('tint', 0), stripe=s.get('stripe')), wrinkle=0.002 if 'coat' in g else 0.008, smooth=1, arm=(ln,), carve=(vz, 0.62, 0.012, None, J['neck_01'][1])))
    if 'waistcoat' in g:
        vz = NK - 0.17 * k; hem = C + 0.02 * k
        add(B.cut('helper-tights', lambda c, a, l, f: a < 0.09 and c[2] > hem and c[2] < NK + 0.06, lambda p, a, l: 0.021 + 0.02 * max(0, W - p[2]) * 3, 'waistcoat', material('waistcoat', g['waistcoat'], kind=g.get('waistkind', 'wool'), tint=g.get('waisttint', 0), stripe=g.get('waiststripe')), wrinkle=0.003, smooth=2, z=(hem,), arm=(0.09,), carve=(vz, 0.55, 0.01 if 'coat' in g else 0.045, NK + 0.04 if 'coat' in g else NK - 0.005, J['neck_01'][1] + 0.045)))
    if 'coat' in g:
        s = g['coat']; cm = material('coat', s['color'], kind=s.get('kind', 'wool'), tint=s.get('tint', 1)); hem = s.get('hem', KN + 0.05); ln = s.get('sleeve', 1.74); open_ = s.get('open', 0.055) * k
        gap = lambda z: open_ * (0.75 + max(0, W + 0.1 - z) * 1.1 + max(0, z - (NK - 0.12 * k)) * 1.6)
        add(B.cut('helper-tights', lambda c, a, l, f: l < 0.2 and a < ln and c[2] > W - 0.03 and not (front(c) and abs(c[0]) < gap(c[2]) and a < 0.05), lambda p, a, l: 0.031 - 0.013 * min(1, max(0, (W + 0.09 * k - p[2]) / (0.07 * k))) * (a < 0.05) + (0.014 * bell(a, 0.1, 1.9) if a > 0 else 0), 'coat', cm, wrinkle=0.006, smooth=2, rim=0.007, z=(W - 0.03,), arm=(ln,)))
        add(B.cut('helper-skirt', lambda c, a, l, f: c[2] > hem and c[2] < W + 0.05 * k and not (front(c) and abs(c[0]) < gap(c[2])), lambda p, a, l: 0.034 + 0.10 * max(0, W - p[2]), 'coatskirt', cm, wrinkle=0.012, smooth=1, rim=0.007, z=(hem, W + 0.05 * k)))
        if s.get('cuff'):
            add(B.cut('helper-tights', lambda c, a, l, f: ln - 0.42 < a < ln, lambda p, a, l: 0.058 - 0.012 * (ln - a), 'cuffs', material('cuff', s['cuff'], kind='wool', tint=0.0 if s['cuff'] != s['color'] else 1), wrinkle=0.002, smooth=1, rim=0.01, arm=(ln, ln - 0.42)))
        if s.get('buttons'):
            V, F = [], []; bm = material('button', s['buttons'], kind='metal', dirt=0); tri = BVHTree.FromPolygons([v.co for v in out[-3 if s.get('cuff') else -2].data.vertices], [p.vertices for p in out[-3 if s.get('cuff') else -2].data.polygons])
            for sd in (-1, 1):
                for i in range(9):
                    z = NK - 0.12 * k - i * 0.042 * k; x = sd * (gap(z) + 0.022); h = tri.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))[0]
                    if not h: continue
                    o = len(V); V += [(x + math.sin(t) * 0.0085, h.y - 0.001, z + math.cos(t) * 0.0085) for t in np.linspace(0, 2 * math.pi, 7, endpoint=False)] + [(x, h.y - 0.007, z)]; F += [(o + j, o + (j + 1) % 7, o + 7) for j in range(7)]
            if V: out.append(B.rigid(V, F, 'buttons', bm, 'spine_03'))
    if 'bodice' in g:
        s = g['bodice']; nz = NK - s.get('neck', 0.085) * k; ln = s.get('sleeve', 0.95)
        add(B.cut('helper-tights', lambda c, a, l, f: l < 0.2 and a < ln and c[2] > W - 0.05 and not (c[2] > nz and abs(c[0]) < 0.105 * k and a < 0.05 and c[1] < J['neck_01'][1] + 0.03), lambda p, a, l: 0.017 + (0.03 * bell(a, 0.1, ln + 0.05) if a > 0 else 0), 'bodice', material('bodice', s['color'], kind=s.get('kind', 'wool'), tint=s.get('tint', 1), stripe=s.get('stripe')), wrinkle=0.003, smooth=1, z=(W - 0.05,), arm=(ln,)))
        if s.get('chemise'): add(B.cut('helper-tights', lambda c, a, l, f: l < 0 and a < ln + 0.38 and c[2] > W and (a > ln - 0.25 or c[2] > nz - 0.02) and not (c[2] > nz + 0.028 and abs(c[0]) < 0.085 * k and c[1] < J['neck_01'][1] + 0.02), lambda p, a, l: 0.009 + (0.030 * bell(a, ln - 0.1, ln + 0.4) if a > ln - 0.1 else 0), 'chemise', material('chemise', s['chemise'], kind='linen'), wrinkle=0.005, arm=(ln + 0.38,)))
    if 'skirt' in g:
        s = g['skirt']; hem = s.get('hem', 0.05)
        full = s.get('full', 0.13)
        add(B.cut('helper-skirt', lambda c, a, l, f: c[2] > hem and c[2] < W + 0.04, lambda p, a, l: 0.018 + full * max(0, W - p[2]) + 0.012 * math.sin(math.atan2(p[0], p[1]) * 15) * min(1, max(0, W - p[2]) * 3), 'skirt', material('skirt', s['color'], kind=s.get('kind', 'wool'), tint=s.get('tint', 1), stripe=s.get('stripe'), dirt=0.6), wrinkle=0.006, smooth=2, z=(hem,)))
        if s.get('apron'): add(B.panel('apron', material('apron', s['apron'], kind='linen', dirt=0.7), W + 0.02, hem + 0.15, lambda z: (0.112 + 0.11 * min(1, max(0, W - z) / 0.75)) * k, lambda p, a, l: 0.034 + full * max(0, W - p[2]) + 0.012 * math.sin(math.atan2(p[0], p[1]) * 15) * min(1, max(0, W - p[2]) * 3)))
    if g.get('bib'):
        col, kd = g['bib']; am = material('bib', col, kind=kd, dirt=0.5)
        add(B.panel('bibskirt', am, W + 0.02, KN - 0.02, lambda z: (0.15 + 0.05 * min(1, max(0, W - z) / 0.4)) * k, lambda p, a, l: 0.036, wrinkle=0.008))
        add(B.cut('helper-tights', lambda c, a, l, f: a < 0 and W - 0.01 < c[2] < NK - 0.13 * k and front(c) and abs(c[0]) < 0.115 * k, lambda p, a, l: 0.024, 'bibtop', am, wrinkle=0.002))
    layer(B, out)
    if g.get('shawl'): add(B.cut('helper-tights', lambda c, a, l, f: a < 0.42 and c[2] > NK - (0.20 if not front(c) else 0.17 - abs(c[0]) * 0.5) * k and not (front(c) and abs(c[0]) < 0.02 + max(0, c[2] - (NK - 0.12 * k)) * 0.8), lambda p, a, l: 0.034, 'shawl', material('shawl', g['shawl'], kind='wool', dirt=0), wrinkle=0.008, smooth=2, rim=0.006))
    if g.get('neck'): add(B.cut('body', lambda c, a, l, f: NK - 0.03 < c[2] < NK + 0.03 * k and a < 0.02 and abs(c[0]) < 0.1 and max(B.w[i].get('head', B.w[i].get('Head', 0)) for i in f) < 0.6, lambda p, a, l: 0.022, 'collar', material('collar', g['neck'], kind='linen', dirt=0), wrinkle=0.006, rim=0.005))
    if 'belt' in g:
        trees = [BVHTree.FromPolygons([v.co for v in o.data.vertices], [q.vertices for q in o.data.polygons]) for o in out]; N, H = 48, (0.05 if g.get('sash') else 0.034) * k; c0 = J['spine_01']; ring = []
        for i in range(N):
            a = 2 * math.pi * i / N; d = np.array([math.sin(a), -math.cos(a), 0]); hs = [h for t in trees for dz in (-0.7, 0, 0.7) if (h := t.ray_cast(Vector((c0[0], c0[1], W + dz * H)) + Vector(d) * 0.27 * k, -Vector(d), 0.26 * k)[0]) is not None]
            ring.append(max([np.dot(np.array(h) - c0, d) for h in hs] or [0.14 * k]))
        ring = np.array(ring)
        for _ in range(4): ring = np.maximum(ring * 0.999, (np.roll(ring, 1) + ring * 2 + np.roll(ring, -1)) / 4)
        V = [tuple(np.array([c0[0], c0[1], 0]) + np.array([math.sin(2 * math.pi * i / N), -math.cos(2 * math.pi * i / N), 0]) * (ring[i] + 0.007 + (0.006 * math.sin(i * 1.7 + r * 2) if g.get('sash') else 0)) + [0, 0, W + (r / 3 * 2 - 1) * H]) for r in range(4) for i in range(N)]
        F = [(r * N + i, r * N + (i + 1) % N, (r + 1) * N + (i + 1) % N, (r + 1) * N + i) for r in range(3) for i in range(N)]
        o = B.rigid(V, F, 'belt', material('belt', g['belt'], kind='leather' if not g.get('sash') else 'silk', dirt=0), 'spine_01'); B.finish(o, 0, 0.006); out.append(o)
    if g.get('cravat'):
        add(B.cut('body', lambda c, a, l, f: NK - 0.012 < c[2] < NK + 0.052 * k and a < 0.02 and abs(c[0]) < 0.09 and max(B.w[i].get('head', B.w[i].get('Head', 0)) for i in f) < 0.6, lambda p, a, l: 0.017, 'collar', material('collar', g['cravat'], kind='linen', dirt=0), wrinkle=0.003, rim=0.004))
        y = B.co[[i for i, w in enumerate(B.w) if 'body' in w and abs(B.co[i][2] - (NK + 0.02)) < 0.02 and abs(B.co[i][0]) < 0.02]][:, 1].min()
        # A knot at the throat and a fall of linen lying on whatever is worn beneath it.
        trees = [BVHTree.FromPolygons([v.co for v in o.data.vertices], [q.vertices for q in o.data.polygons]) for o in out]
        bd = [i for i, w in enumerate(B.w) if 'body' in w]; trees.append(BVHTree.FromPolygons([Vector(c) for c in B.co], [f for f in B.faces if all('body' in B.w[i] for i in f)]))
        def chest(x, z): hs = [h[1] for h in (t.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)), 1.2)[0] for t in trees) if h is not None]; return min(hs) if hs else y
        R, C, V = 13, 11, []
        for j in range(R):
            t = j / (R - 1); wide = (0.030 + 0.060 * min(1, t * 1.5) ** 0.8) * k; z = NK + 0.002 * k - t * 0.137 * k; row = [chest((i / (C - 1) - 0.5) * wide, z) for i in range(C)]; low = min(row)
            for i in range(C):
                u = i / (C - 1) - 0.5; puff = 0.012 * math.exp(-((t - 0.06) / 0.09) ** 2) * (1 - 3 * u * u); fold = math.cos(u * 22 + t * 2.2) * 0.0045 * min(1, t * 3)
                V.append([u * wide + 0.004 * math.sin(t * 5) * t, 0.65 * row[i] + 0.35 * low - 0.0085 - puff - fold, z - 0.008 * math.cos(u * 6) * t])
        Y = np.array([v[1] for v in V]).reshape(R, C)
        for _ in range(2): Y[1:-1] = np.minimum(Y[1:-1], (Y[:-2] + 2 * Y[1:-1] + Y[2:]) / 4)
        V = [(v[0], float(yy), v[2]) for v, yy in zip(V, Y.ravel())]
        F = [(j * C + i, (j + 1) * C + i, (j + 1) * C + i + 1, j * C + i + 1) for j in range(R - 1) for i in range(C - 1)]
        gr = {}; pts = B.co[bd]
        for n, v in enumerate(V):  # hangs with the flesh under it
            for b, w in B.w[bd[int(np.argmin(((pts - np.array(v)) ** 2).sum(1)))]].items():
                if b in B.bones: gr.setdefault(b, []).append((n, w))
        o = obj_from(V, F, 'cravat', gr); o.data.materials.append(material('cravat', g['cravat'], kind='linen', dirt=0)); o.data.uv_layers.new(name='src'); B.finish(o, 0, 0.003); out.append(o)
    if g.get('baldric'):
        # Up the chest from the right hip, over the left shoulder by the neck, and down the back.
        trees = [BVHTree.FromPolygons([v.co for v in o.data.vertices], [q.vertices for q in o.data.polygons]) for o in out] + [BVHTree.FromPolygons([Vector(c) for c in B.co], [f for f in B.topo('body')[5] if all(B.arm[i] < 0.1 for i in f)])]; cy = J['spine_03'][1]; sg = 1 if J['hand_l'][0] > 0 else -1
        def hit(o0, d):
            hs = [h for t in trees if (h := t.ray_cast(Vector(o0), Vector(d), 1.2))[0] is not None]
            if not hs: return None
            h = min(hs, key=lambda h: h[3]); m = np.array(h[1]); return np.array(h[0]), m if np.dot(m, d) < 0 else -m
        way = []
        for t in np.linspace(0, 1, 15): way.append(((sg * (-0.13 + 0.225 * t) * k, -1, W + (NK - 0.045 * k - W) * t), (0, 1, 0)))
        for y in np.linspace(-0.045, 0.055, 6): way.append(((sg * 0.098 * k, cy + y * k, NK + 0.25), (0, 0, -1)))
        for t in np.linspace(1, 0, 15): way.append(((sg * (-0.13 + 0.225 * t) * k, 1, W + (NK - 0.045 * k - W) * t), (0, -1, 0)))
        for y in np.linspace(0.05, -0.05, 4): way.append(((-sg * 0.27 * k, J['spine_01'][1] + y * k, W), (sg, 0, 0)))
        hs = [(h[0], -np.array(d, float), h[1]) for o0, d in way if (h := hit(o0, d)) is not None]; pts = [h[:2] for h in hs]; n = len(pts); lie = np.array([h[2] for h in hs])
        for _ in range(3): lie = np.roll(lie, 1, 0) + 2 * lie + np.roll(lie, -1, 0); lie /= np.linalg.norm(lie, axis=1)[:, None]
        P = np.array([h + d * 0.006 for h, d in pts])
        for _ in range(16): Q = (np.roll(P, 1, 0) + 2 * P + np.roll(P, -1, 0)) / 4; D = np.array([d for _, d in pts]); P = P + D * np.maximum(0, ((Q - P) * D).sum(1))[:, None] + (Q - P - D * ((Q - P) * D).sum(1)[:, None])
        T = np.roll(P, -1, 0) - np.roll(P, 1, 0); V = []
        for i in range(n):
            nn = lie[i]; w = np.cross(T[i], nn); w = w / (np.linalg.norm(w) + 1e-9) * 0.021 * k; V += [tuple(P[i] + w), tuple(P[i] - w)]
        F = [(2 * i, 2 * i + 1, 2 * ((i + 1) % n) + 1, 2 * ((i + 1) % n)) for i in range(n)]
        nrm = np.cross(np.array(V[1]) - np.array(V[0]), np.array(V[3]) - np.array(V[0]))
        if np.dot(nrm, pts[0][1]) < 0: F = [f[::-1] for f in F]
        bd = [i for i, w in enumerate(B.w) if 'body' in w]; at = B.co[bd]; gr = {}
        for m, v in enumerate(V):
            for b, w in B.w[bd[int(np.argmin(((at - np.array(v)) ** 2).sum(1)))]].items():
                if b in B.bones and not b.startswith(('upperarm', 'lowerarm', 'hand', 'thigh')): gr.setdefault(b, []).append((m, w))
        o = obj_from(V, F, 'baldric', gr); o.data.materials.append(material('baldric', g['baldric'], kind='leather', dirt=0)); o.data.uv_layers.new(name='src'); B.finish(o, 0, 0.005); out.append(o)
    if g.get('kerchief'):  # headscarf or cap hugging the skull
        col, puff = g['kerchief'][:2]; c, rx, ry, top = B.head(); lo = c[2] + 0.012
        add(B.cut('body', lambda q, a, l, f: q[2] > lo - max(0, q[1] - c[1]) * 0.75 and q[2] > NK + 0.04 and not all(('ears' in B.cw[i]) for i in f), lambda p, a, l: 0.010 + puff * math.sin(math.pi * min(1, max(0, (p[2] - lo) / (top - lo)) * 0.6 + 0.2)), 'scarf', material('scarf', col, kind='linen', stripe=g['kerchief'][2] if len(g['kerchief']) > 2 else None, dirt=0), wrinkle=0.004, smooth=2, rim=0.005, snap=lambda q: np.array([q[0], q[1], h]) if abs((h := lo - max(0, q[1] - c[1]) * 0.75) - q[2]) < 0.028 * k else q))
    if g.get('hat'): out += hat(B, *g['hat'])
    return out


# ---------------------------------------------------------------- assets
def data_dir(): return importlib.import_module(MOD + '.services.locationservice').LocationService.get_user_data()
def find(kind, name):
    hits = []
    for r, _, fs in os.walk(os.path.join(data_dir(), kind)):
        for f in fs:
            if f.lower().startswith(name.lower()) and f.endswith('.mhclo'): hits.append(os.path.join(r, f))
    if not hits: raise RuntimeError(f'no asset {kind}/{name}')
    return min(hits, key=lambda p: len(os.path.basename(p)))  # closest name wins: robe, not robe_hood


def mhmat(path):
    d = {}; base = os.path.dirname(path)
    for l in open(path, errors='ignore'):
        p = l.split(None, 1)
        if len(p) == 2 and p[0].lower().endswith('texture'): d[p[0].lower()] = os.path.join(base, p[1].strip())
    return d


def unline(o):
    """Strip a boot's lining: once decimated, the inner leather would show through the outer in dark patches."""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update(); bm.faces.ensure_lookup_table(); tree = BVHTree.FromBMesh(bm); n = len(bm.faces); inner = set()
    for f in bm.faces:
        c = f.calc_center_median(); side = 1 if c.x > 0 else -1; hits = 0
        # Leather that can see daylight in any of several directions is the outside.
        t = f.normal.orthogonal().normalized(); b = f.normal.cross(t); dirs = [f.normal, *((f.normal + (t * math.cos(a) + b * math.sin(a)) * 0.9).normalized() for a in (0, 1.57, 3.14, 4.71))]
        for d in dirs:
            h = tree.ray_cast(c + f.normal * 0.0004, d, 0.3)[0]; hits += h is not None and h.x * side > 0
        if hits >= 4: inner.add(f)
    seen, lining = set(), set()
    for f in inner:  # a lining is one big sheet; a stray crease is part of the boot
        if f in seen: continue
        seen.add(f); part = [f]
        for x in part:
            for e in x.edges:
                for y in e.link_faces:
                    if y in inner and y not in seen: seen.add(y); part.append(y)
        if len(part) > 60: lining |= set(part)
    inner = lining
    bmesh.ops.delete(bm, geom=list(inner), context='FACES'); bm.to_mesh(o.data); bm.free(); print('@@ lining', len(inner), 'of', n)


def sock(o):
    """Some shoes come with a sock inside. Everyone here has their own stockings, or none."""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table(); seen, parts = set(), []
    for f in bm.faces:
        if f in seen: continue
        seen.add(f); part = [f]
        for x in part:
            for e in x.edges:
                for y in e.link_faces:
                    if y not in seen: seen.add(y); part.append(y)
        parts.append((max(v.co.z for q in part for v in q.verts), len(part), part))
    low = min(t for t, n, _ in parts if n > 40) * 1.5
    bmesh.ops.delete(bm, geom=[f for t, n, part in parts if t > low for f in part], context='FACES'); bm.to_mesh(o.data); bm.free()


def shod(B, shoe, objs):
    """Feet and stockings stay inside the shoe: cut away below the collar, and sunk under the leather above it."""
    tree = btree(shoe); top = max(v.co.z for v in shoe.data.vertices); flat = 'flats' in shoe['src']
    for o in objs:
        bm = bmesh.new(); bm.from_mesh(o.data)
        if not flat: bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < top * 0.55], context='FACES')
        for v in bm.verts:
            if v.co.z > top * 1.02: continue
            p, n, _, d = tree.find_nearest(v.co, 0.05)
            if p is None: continue
            q = flesh(B).find_nearest(v.co)[1]
            if n.dot(q) < 0: n = -n
            s = (v.co - p).dot(n)
            if s > -0.005 and ((v.co - p) - n * s).length < 0.008: v.co += n * (-0.005 - s)
        bm.to_mesh(o.data); bm.free()


def unfold(o):
    """Thinning can leave a triangle folded back on itself, which bakes as a dark tear. Press it flat."""
    bm = bmesh.new(); bm.from_mesh(o.data); n = 0
    for _ in range(6):
        bm.normal_update(); bad = set()
        for f in bm.faces:
            near = [g.normal for e in f.edges for g in e.link_faces if g is not f]
            if len(near) > 1 and f.normal.dot(sum(near, Vector())) < 0.15 * len(near): bad |= {v for v in f.verts if not v.is_boundary}
        if not bad: break
        n = max(n, len(bad)); to = {v: sum((e.other_vert(v).co for e in v.link_edges), Vector()) / len(v.link_edges) for v in bad}
        for v, c in to.items(): v.co = v.co.lerp(c, 0.7)
    bm.to_mesh(o.data); bm.free(); return n


def attach(B, kind, name, cap, gain=(1, 1, 1), sat=1.0, tint=0.0, rough=0.7, mat=None):
    path = find(kind, name); o = B.H.add_mhclo_asset(path, B.obj, asset_type={'hair': 'Hair', 'eyes': 'Eyes', 'eyebrows': 'Eyebrows'}.get(kind, 'Clothes'), subdiv_levels=0, material_type='MAKESKIN', set_up_rigging=True, interpolate_weights=True)
    mm = None
    for l in open(path, errors='ignore'):
        if l.startswith('material'): mm = os.path.join(os.path.dirname(path), l.split(None, 1)[1].strip())
    if mat: mm = os.path.join(os.path.dirname(path), mat) if not os.path.isabs(mat) else mat
    tx = mhmat(mm); o.modifiers.clear() if False else None
    dg = bpy.context.evaluated_depsgraph_get()
    for m in list(o.modifiers): o.modifiers.remove(m)
    o.parent = None
    o.data.materials.clear(); dif = tx.get('diffusetexture'); nrm = tx.get('normalmaptexture')
    o.data.materials.append(material(f'{kind}_{name}', '#444444', img=dif if dif and os.path.exists(dif) else None, normal=nrm if nrm and os.path.exists(nrm) else None, gain=gain, sat=sat, tint=tint, rough=rough, alpha=kind in ('hair', 'eyebrows') or 'beard' in name or 'moust' in name))
    o.data.uv_layers[0].name = 'src'
    if o.data.shape_keys: o.shape_key_clear()
    if any(w in name for w in ('boots', 'shoes', 'flats')): sock(o); unline(o)
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if n > cap: bpy.context.view_layer.objects.active = o; m = o.modifiers.new('d', 'DECIMATE'); m.ratio = cap / n; bpy.ops.object.modifier_apply(modifier='d')
    for p in o.data.polygons: p.use_smooth = True
    keep = [g.name for g in o.vertex_groups if g.name in B.bones]
    for g in list(o.vertex_groups):
        if g.name not in keep: o.vertex_groups.remove(g)
    o['kind'] = kind; o['src'] = name; return o


def skin(B, spec, clothes):
    s = spec['skin']; tx = {}
    for r, _, fs in os.walk(os.path.join(data_dir(), 'skins', s['name'])):
        for f in fs:
            if f.endswith('.mhmat') and 'diffusetexture' not in tx: tx = mhmat(os.path.join(r, f))
    mat = material('skin', img=tx['diffusetexture'], normal=tx.get('normalmaptexture') if os.path.exists(tx.get('normalmaptexture', '')) else None, gain=s.get('gain', (1, 1, 1)), sat=s.get('sat', 1), rough=0.52)
    trees = [BVHTree.FromPolygons([v.co for v in o.data.vertices], [p.vertices for p in o.data.polygons]) for o in clothes]
    keepz = B.neck + 0.05
    def keep(c, a, l, f):
        if c[2] > keepz or a > 1.93: return True
        n = Vector(B.nor[list(f)].mean(0)).normalized(); p = Vector(c)
        return not any((h := t.ray_cast(p - n * 0.004, n, 0.03 if c[2] > B.neck - 0.04 else 0.5)[0]) is not None for t in trees) # a strap standing off the neck hides nothing
    FA = B.topo('body')[5]; vis = {}
    for f in FA:
        c = B.co[list(f)].mean(0); vis[f] = keep(c, max(B.arm[i] for i in f), 0, f)
    top = B.neck - 0.17 * B.k if spec['body']['gender'] < 0.5 else B.bones['spine_03'][2]
    B.bare = sum(1 for f in FA if vis[f] and abs(B.co[list(f)].mean(0)[0]) < 0.24 * B.k and max(B.arm[i] for i in f) < 0 and B.crotch - 0.12 < B.co[list(f)].mean(0)[2] < top)
    for _ in range(3):
        seen = {i for f in FA if vis[f] for i in f}
        for f in FA:
            if not vis[f] and any(i in seen for i in f): vis[f] = True
    return B.cut('body', lambda c, a, l, f: vis[f], lambda p, a, l: 0.0, 'skin', mat, wrinkle=0, rim=0)


# ---------------------------------------------------------------- bake
def bake(o, name):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False
    sc.render.bake.margin = 6; sc.render.bake.use_clear = True; sc.world = sc.world or bpy.data.worlds.new('w')
    if hasattr(sc.world, 'light_settings'): sc.world.light_settings.distance = 0.22
    res = {}
    def run(kind, samples, tgt):
        img = bpy.data.images.new(f'bk_{kind}', ATLAS, ATLAS, alpha=False, float_buffer=False); img.colorspace_settings.name = 'Non-Color' if tgt != 'color' else 'sRGB'
        for m in o.data.materials:
            nt = m.node_tree; em = nt.nodes.get('em') or nt.nodes.new('ShaderNodeEmission'); em.name = 'em'
            for l in list(em.inputs[0].links): nt.links.remove(l)
            col, al = PASS[m.name]; out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'); bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
            if tgt == 'color': nt.links.new(col, em.inputs[0])
            elif tgt == 'alpha':
                if al: nt.links.new(al, em.inputs[0])
                else: em.inputs[0].default_value = (1, 1, 1, 1)
            elif tgt == 'orm': em.inputs[0].default_value = (m.get('rid', 0), m['rough'], m['tint'], 1)
            nt.links.new(em.outputs[0] if kind == 'EMIT' else bs.outputs[0], out.inputs[0])
            t = nt.nodes.get('bt') or nt.nodes.new('ShaderNodeTexImage'); t.name = 'bt'; t.image = img; nt.nodes.active = t
            for n in nt.nodes: n.select = n == t
        sc.cycles.samples = samples; bpy.ops.object.bake(type=kind, margin=6)
        a = np.empty(ATLAS * ATLAS * 4, np.float32); img.pixels.foreach_get(a); bpy.data.images.remove(img); return a.reshape(ATLAS, ATLAS, 4)[::-1, :, :3].copy()
    res['color'] = run('EMIT', 1, 'color'); res['alpha'] = run('EMIT', 1, 'alpha')[..., 0]; res['orm'] = run('EMIT', 1, 'orm'); res['normal'] = run('NORMAL', 2, 'n'); res['ao'] = run('AO', 24, 'ao')[..., 0]
    return res


def spread(o, tag, keep):
    """Texels lying under the faces whose material keep() picks."""
    me = o.data; me.calc_loop_triangles(); uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers['atlas'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2) * ATLAS; uv[:, 1] = ATLAS - uv[:, 1]
    mask = np.zeros((ATLAS, ATLAS), bool)
    for t in me.loop_triangles:
        if not keep(tag[me.materials[t.material_index].name]): continue
        a, b, c = uv[list(t.loops)]; lo = np.floor(np.min([a, b, c], 0)).astype(int); hi = np.ceil(np.max([a, b, c], 0)).astype(int); d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9: continue
        x, y = np.meshgrid(np.arange(max(0, lo[0]), min(ATLAS, hi[0])), np.arange(max(0, lo[1]), min(ATLAS, hi[1]))); px, py = x + 0.5 - a[0], y + 0.5 - a[1]
        u = (px * (c[1] - a[1]) - (c[0] - a[0]) * py) / d; v = ((b[0] - a[0]) * py - px * (b[1] - a[1])) / d; k = (u >= 0) & (v >= 0) & (u + v <= 1); mask[y[k], x[k]] = True
    return mask


def texels(o, pick, grow=2.0):
    """Every texel of the faces pick() chooses, with the point of the body it lies on."""
    me = o.data; me.calc_loop_triangles(); uv = me.uv_layers['atlas'].data; X, Y, Q = [], [], []
    for t in me.loop_triangles:
        if not pick(t): continue
        a, b, c = [np.array((uv[l].uv.x * ATLAS, ATLAS - uv[l].uv.y * ATLAS)) for l in t.loops]; A, B_, C = [np.array(me.vertices[v].co) for v in t.vertices]
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9: continue
        lo = np.floor(np.min([a, b, c], 0) - grow).astype(int); hi = np.ceil(np.max([a, b, c], 0) + grow).astype(int)
        x, y = np.meshgrid(np.arange(max(0, lo[0]), min(ATLAS, hi[0])), np.arange(max(0, lo[1]), min(ATLAS, hi[1]))); px, py = x + 0.5 - a[0], y + 0.5 - a[1]
        u = (px * (c[1] - a[1]) - (c[0] - a[0]) * py) / d; v = ((b[0] - a[0]) * py - px * (b[1] - a[1])) / d
        L = [np.linalg.norm(q) for q in (c - a, b - a, c - b)]; k = (u * abs(d) / L[0] >= -grow) & (v * abs(d) / L[1] >= -grow) & ((1 - u - v) * abs(d) / L[2] >= -grow)
        X.append(x[k]); Y.append(y[k]); Q.append(A + u[k][:, None] * (B_ - A) + v[k][:, None] * (C - A))
    return (np.concatenate(X), np.concatenate(Y), np.concatenate(Q)) if X else (np.zeros(0, int), np.zeros(0, int), np.zeros((0, 3)))


def strands(q, along, fine=900.0):
    """Hairs lying along a direction: 0 between them, 1 on them."""
    a = np.array(along) / np.linalg.norm(along); f = q - (q @ a)[:, None] * a * 0.93; r = np.random.default_rng(7); v = np.zeros(len(q))
    for _ in range(7): w = r.normal(size=3); w /= np.linalg.norm(w); v += np.sin(f @ w * fine * r.uniform(0.6, 1.5) + r.uniform(0, 6.3))
    return np.clip(0.5 + v / 5.0, 0, 1)


ramp = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def paint_brows(o, im, tag, brow):
    """Eyebrows are hairs in skin, not a strip laid over it: take the strip's own drawing and paint it on the face."""
    me = o.data; src, tree, polys, uvs, gain = brow; w, h = src.shape[1], src.shape[0]
    near = lambda t: tag[me.materials[t.material_index].name] == 'skin' and tree.find_nearest(sum((me.vertices[v].co for v in t.vertices), Vector()) / 3, 0.03)[0] is not None
    x, y, q = texels(o, near); a = np.zeros(len(q)); c = np.zeros((len(q), 3))
    for i, p in enumerate(q):
        hit, n, f, d = tree.find_nearest(Vector(p), 0.012)
        if hit is None: continue
        P = polys[f]; e0, e1, e2 = P[1] - P[0], P[2] - P[0], hit - P[0]; d00, d01, d11, d20, d21 = e0 @ e0, e0 @ e1, e1 @ e1, e2 @ e0, e2 @ e1; den = d00 * d11 - d01 * d01
        if abs(den) < 1e-16: continue
        v = (d11 * d20 - d01 * d21) / den; k = (d00 * d21 - d01 * d20) / den; U = uvs[f]; t = U[0] * (1 - v - k) + U[1] * v + U[2] * k; g = Vector(p) - hit; side = (g - n * (g @ n)).length
        s = src[int(np.clip(t[1] % 1 * h, 0, h - 1)), int(np.clip(t[0] % 1 * w, 0, w - 1))]; a[i] = s[3] * (1 - ramp(0.0005, 0.0025, side)); c[i] = s[:3]
    if not (a > 0.3).any(): return 0
    tone = np.median(c[a > 0.5], 0) if (a > 0.5).any() else c[a > 0.3].mean(0); tone = tone * gain; k = (np.clip(a * 1.5, 0, 1) * (0.66 + 0.34 * strands(q, (1, 0, 0.35), 1500)))[:, None] * 0.92
    im['color'][y, x] = im['color'][y, x] * (1 - k) + np.minimum(tone, im['color'][y, x] * 0.5) * k; im['orm'][y, x, 1] = np.maximum(im['orm'][y, x, 1], 0.7 * k[:, 0]); return int((a > 0.3).sum())


def shadow(body, hair, code):
    """The stubble a beard grows out of: a copy of the skin around it, worn and left off with it."""
    tree = BVHTree.FromPolygons([v.co for v in hair.data.vertices], [p.vertices for p in hair.data.polygons]); o = body.copy(); o.data = body.data.copy(); bpy.context.scene.collection.objects.link(o); o.name = 'stubble'
    o.data.materials[0] = body.data.materials[0].copy(); m = o.data.materials[0]; m.name = f'skin_stubble{code}'; c0 = PASS['skin'][0]; PASS[m.name] = (m.node_tree.nodes[c0.node.name].outputs[list(c0.node.outputs).index(c0)], None)
    bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update(); touch = {v for v in bm.verts if tree.find_nearest(v.co, 0.012)[0] is not None}
    touch = {f for f in bm.faces if any(v in touch for v in f.verts) or tree.find_nearest(f.calc_center_median(), 0.012)[0] is not None}
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f not in touch], context='FACES'); nor = {v: v.normal.copy() for v in bm.verts}
    for v, n in nor.items(): v.co += n * (0.0008 - 0.0006 * float(ramp(0.004, 0.010, tree.find_nearest(v.co)[3])))
    bm.to_mesh(o.data); bm.free(); part(o, code); return o, tree


def paint_hairline(o, im, tag, tree, tone, level):
    """Hair thins out into the skin at brow and temple; without this it sits on the head like a cap."""
    me = o.data; x, y, q = texels(o, lambda t: tag[me.materials[t.material_index].name] == 'skin' and max(me.vertices[v].co.z for v in t.vertices) > level - 0.03)
    if not len(q): return 0
    d = np.array([(tree.find_nearest(Vector(p), 0.03)[3] or 0.03) for p in q]); hair = strands(q, (0, 0.25, 1), 1300); full = 1 - ramp(0.0005, 0.0075, d)
    k = (np.clip(full * (0.55 + 0.45 * full) + (hair - 0.5) * 1.2 * full * (1 - full) * 2, 0, 1) * ramp(level - 0.03, level + 0.005, q[:, 2]) * 0.85)[:, None]
    im['color'][y, x] = im['color'][y, x] * (1 - k) + tone * k; im['ao'][y, x] = np.maximum(im['ao'][y, x], 0.96 * ramp(level - 0.03, level, q[:, 2])); return int((k > 0.2).sum())


def paint_stubble(o, im, name, tree, tone):
    me = o.data; x, y, q = texels(o, lambda t: me.materials[t.material_index].name == name); d = np.array([(tree.find_nearest(Vector(p), 0.03)[3] or 0.03) for p in q])
    skin_ = im['color'][y, x]; lip = ramp(0.10, 0.2, (skin_[:, 0] - skin_[:, 1]) / (skin_.sum(1) + 1e-6) - np.median((skin_[:, 0] - skin_[:, 1]) / (skin_.sum(1) + 1e-6)))
    lipped = 'stubble4' in name; full = 1 - (ramp(0.001, 0.006, d) if lipped else ramp(0.002, 0.011, d)); hair = strands(q, (0, 0.2, 1), 1100); k = np.clip(full * (0.35 + 0.65 * full + (hair - 0.5) * 1.3 * (1 - full * 0.6)), 0, 1) * (1 - 0.9 * lip) * 0.86
    if lipped: lo, hi = np.percentile(q[d < 0.002, 2], (2, 98)); k = k * ramp(lo + 0.30 * (hi - lo), lo + 0.50 * (hi - lo), q[:, 2]) # none on the lips
    im['color'][y, x] = skin_ * (1 - k[:, None]) + (tone * 0.8 if tone.mean() > 0.25 else np.minimum(tone, skin_ * 0.7)) * k[:, None]; im['orm'][y, x, 1] = im['orm'][y, x, 1] * (1 - k) + 0.75 * k
    im['alpha'][y, x] = np.where(k > 0.05, 1, 0); im['ao'][y, x] = 1 # ends hair by hair, not at an edge
    x, y, q = texels(o, lambda t: me.materials[t.material_index].name == 'skin' and tree.find_nearest(sum((me.vertices[v].co for v in t.vertices), Vector()) / 3, 0.05)[0] is not None)
    d = np.array([(tree.find_nearest(Vector(p), 0.03)[3] or 0.03) for p in q]); im['ao'][y, x] = np.maximum(im['ao'][y, x], 1 - 0.5 * ramp(0.02, 0.03, d)) # nor may the copy shade its own skin


def mend(o, im, tag, sound, others):
    """Simplifying after the bake leaves a face here and there lying over a notch in its patch, unpainted, which cuts a hole in a cheek. Paint under it."""
    bad = spread(o, tag, lambda t: t == 'skin') & ~sound & ~others; n = int(bad.sum()); good = sound.copy()
    while bad.any():  # grow the sound skin inwards
        ys, xs = np.nonzero(bad); done = []
        for y, x in zip(ys, xs):
            w = (slice(max(0, y - 1), y + 2), slice(max(0, x - 1), x + 2)); g = good[w]
            if g.any(): done.append((y, x, {k: im[k][w][g].mean(0) for k in ('color', 'orm', 'normal', 'ao')}))
        if not done: break
        for y, x, f in done:
            for k, q in f.items(): im[k][y, x] = q
            im['alpha'][y, x] = 1; bad[y, x] = False; good[y, x] = True
    return n


def save_img(a, size, quality, tmp):
    if (n := a.shape[0] // size) > 1: a = a.reshape(size, n, size, n, -1).mean((1, 3)) # Blender's own scaling lets alpha into the colour
    h, w = a.shape[:2]; c = a.shape[2]; img = bpy.data.images.new('sv', w, h, alpha=c == 4); img.colorspace_settings.name = 'Non-Color'; img.alpha_mode = 'CHANNEL_PACKED'
    b = np.ones((h, w, 4), np.float32); b[..., :c] = np.clip(a, 0, 1); img.pixels.foreach_set(b[::-1].ravel()); img.update()
    sc = bpy.context.scene; img.filepath_raw = tmp; img.file_format = 'WEBP'; img.save(quality=quality); bpy.data.images.remove(img); d = open(tmp, 'rb').read(); os.remove(tmp); return d


# ---------------------------------------------------------------- skeleton
def load_rig():
    d = open(RIG_SRC, 'rb').read(); n = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + n]); nodes = j['nodes']; par = {}
    for i, x in enumerate(nodes):
        for c in x.get('children', []): par[c] = i
    def L(x):
        m = np.eye(4); q = x.get('rotation', [0, 0, 0, 1]); X, Y, Z, W = q
        m[:3, :3] = np.array([[1 - 2 * (Y * Y + Z * Z), 2 * (X * Y - Z * W), 2 * (X * Z + Y * W)], [2 * (X * Y + Z * W), 1 - 2 * (X * X + Z * Z), 2 * (Y * Z - X * W)], [2 * (X * Z - Y * W), 2 * (Y * Z + X * W), 1 - 2 * (X * X + Y * Y)]]) * np.array(x.get('scale', [1, 1, 1])); m[:3, 3] = x.get('translation', [0, 0, 0]); return m
    G = {}
    def g(i):
        if i not in G: G[i] = (g(par[i]) if i in par else np.eye(4)) @ L(nodes[i])
        return G[i]
    J = j['skins'][0]['joints']; names = [nodes[i]['name'] for i in J]
    return names, {nodes[i]['name']: (nodes[par[i]]['name'] if par.get(i) in J else None) for i in J}, {nodes[i]['name']: g(i) for i in J}


def quat(m):
    q = Matrix(m.tolist()).to_quaternion(); return [q.x, q.y, q.z, q.w]


def rebind(B, P, N, weights, names, parent, G):
    """Swing limbs from the MPFB A-pose into the animation library's rest pose."""
    cv = lambda v: np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)
    src = {}
    low = {k.lower(): v for k, v in B.bones.items()}; tl = {k.lower(): v for k, v in B.tails.items()}
    for b in names:
        if b.lower() in low: src[b] = cv(np.array(low[b.lower()]))
    for b in names:  # leaves sit at the tail of the last real joint
        if b not in src:
            p = parent[b]; src[b] = cv(np.array(tl[p.lower()])) if p and p.lower() in tl else src.get(p, np.zeros(3))
    nxt = {}
    for b in names:
        p = parent[b]
        if p and p not in nxt: nxt[p] = b
    for s in 'lr': nxt[f'hand_{s}'] = f'middle_01_{s}'
    unit = lambda v: v / (np.linalg.norm(v) + 1e-9)
    def between(a, b):
        v = np.cross(a, b); c = float(np.dot(a, b)); K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c + 1e-9)
    R, D = {}, {}
    for b in names:
        p = parent[b]; Rp = R[p] if p else np.eye(3); D[b] = (D[p] + Rp @ (src[b] - src[p])) if p else src[b].copy()
        core = b.lower() in ('root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head') or b.startswith(('foot', 'ball'))
        if core or b not in nxt: R[b] = np.eye(3) if core else Rp; continue
        c = nxt[b]; dst = unit(G[c][:3, 3] - G[b][:3, 3]); s0 = unit(src[c] - src[b])
        if b.startswith('hand'):
            s = b[-1]; f = lambda M: (lambda x, y: np.stack([x, unit(y - x * np.dot(x, y)), np.cross(x, unit(y - x * np.dot(x, y)))], 1))
            fr = lambda a, y: np.stack([a, unit(y - a * np.dot(a, y)), np.cross(a, unit(y - a * np.dot(a, y)))], 1)
            R[b] = fr(dst, G[f'pinky_01_{s}'][:3, 3] - G[f'index_01_{s}'][:3, 3]) @ fr(s0, src[f'pinky_01_{s}'] - src[f'index_01_{s}']).T
        else: R[b] = between(unit(Rp @ s0), dst) @ Rp
        if b.startswith('clavicle'): R[b] = np.eye(3) if np.dot(s0, dst) > 0.97 else R[b]
    P, N = cv(P), cv(N); ji = {b.lower(): i for i, b in enumerate(names)}
    nb = len(names); A = np.zeros((len(P), nb), np.float32)
    for i, w in enumerate(weights):
        for g, v in w.items():
            if g.lower() in ji: A[i, ji[g.lower()]] += v
    bad = A.sum(1) < 1e-4; A[bad, ji['spine_02']] = 1
    order = np.argsort(-A, 1)[:, :4]; W4 = np.take_along_axis(A, order, 1); W4 /= W4.sum(1, keepdims=True)
    outP = np.zeros_like(P); outN = np.zeros_like(N)
    for j in range(4):
        for bi in np.unique(order[:, j]):
            m = order[:, j] == bi; b = names[bi]; outP[m] += W4[m, j:j + 1] * ((P[m] - src[b]) @ R[b].T + D[b]); outN[m] += W4[m, j:j + 1] * (N[m] @ R[b].T)
    outN /= np.linalg.norm(outN, axis=1, keepdims=True) + 1e-9
    floor = outP[:, 1].min(); outP[:, 1] -= floor
    for b in names:
        if b != names[0]: D[b][1] -= floor
    D[names[0]] = np.zeros(3); fit = float(G['pelvis'][1, 3] / D['pelvis'][1])
    for b in names: D[b] = D[b] * fit
    return outP * fit, outN, order.astype(np.uint8), W4, D, 1 / fit


# Some things are worn by some people and not by others who share the body: the shader
# leaves out what a person goes without. 0 always, 1 hat, 2 what a hat would cover, 3 beard, 4 moustache.
def part(o, code):
    l = o.data.uv_layers.get('part') or o.data.uv_layers.new(name='part')
    for d in l.data: d.uv = (code / 8, 0.5)


def split(o, thr, lap=0.0):
    """Take what lies above thr(point) off into an object of its own."""
    top = o.copy(); top.data = o.data.copy(); bpy.context.scene.collection.objects.link(top)
    for q, bad in ((o, lambda c: c.z > thr(c)), (top, lambda c: c.z <= thr(c) - lap)):
        bm = bmesh.new(); bm.from_mesh(q.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if bad(f.calc_center_median())], context='FACES'); bm.to_mesh(q.data); bm.free()
    part(top, 2); return top


def arrays(o):
    """Split to unique (vertex, uv) corners. Also says which part each belongs to."""
    me = o.data; pt = me.uv_layers.get('part'); T = []; me.calc_loop_triangles(); uv = me.uv_layers['atlas'].data; gn = [g.name for g in o.vertex_groups]; key = {}; P, N, U, W, I, M = [], [], [], [], [], []
    cn = me.corner_normals
    for t in me.loop_triangles:
        for li in t.loops:
            vi = me.loops[li].vertex_index; q = uv[li].uv; nn = cn[li].vector; k = (vi, round(q.x, 5), round(q.y, 5), round(nn.x, 2), round(nn.y, 2), round(nn.z, 2)); j = key.get(k)
            if j is None: j = key[k] = len(P); v = me.vertices[vi]; P.append(v.co[:]); N.append(nn[:]); U.append((q.x, 1 - q.y)); W.append({gn[g.group]: g.weight for g in v.groups if g.weight > 1e-4}); T.append(round(pt.data[li].uv.x * 8) if pt else 0); M.append(me.materials[t.material_index].name.split('_')[0].split('.')[0])
            I.append(j)
    N = np.array(N); kind = np.array(M)
    for q in ('hair', 'skin'):
        ix = np.nonzero(kind == q)[0]
        if not len(ix): continue
        tree = KDTree(len(ix))
        for n, i in enumerate(ix): tree.insert(P[i], n)
        tree.balance(); old = N.copy()
        for i in ix:
            near = [ix[n] for _, n, _ in tree.find_range(P[i], 0.0015)]; near = [n for n in near if old[n] @ old[i] > 0.3]; v = old[near].sum(0); N[i] = v / (np.linalg.norm(v) + 1e-9)
    o['tags'] = T; return np.array(P), N, np.array(U, np.float32), W, np.array(I, np.uint32)


def write_glb(path, lods, imgs, names, parent, G, D):
    buf = bytearray(); views, acc = [], []
    def view(b, target=None):
        while len(buf) % 4: buf.append(0)
        views.append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': len(b), **({'target': target} if target else {})}); buf.extend(b); return len(views) - 1
    def accessor(a, comp, typ, target=None, mm=False, norm=False):
        d = {'bufferView': view(a.tobytes(), target), 'componentType': comp, 'count': len(a), 'type': typ}
        if mm: d['min'] = a.min(0).tolist(); d['max'] = a.max(0).tolist()
        if norm: d['normalized'] = True
        acc.append(d); return len(acc) - 1
    nodes = [{'name': b, 'children': []} for b in names]; ix = {b: i for i, b in enumerate(names)}; ibm = []
    for b in names:
        p = parent[b]; Rg = G[b][:3, :3] / np.linalg.norm(G[b][:3, :3], axis=0); M = np.eye(4); M[:3, :3] = Rg; M[:3, 3] = D[b]; ibm.append(np.linalg.inv(M).T.astype(np.float32))
        if p: Rp = G[p][:3, :3] / np.linalg.norm(G[p][:3, :3], axis=0); lr = Rp.T @ Rg; lt = Rp.T @ (D[b] - D[p]); nodes[ix[p]]['children'].append(ix[b])
        else: lr, lt = Rg, D[b]
        nodes[ix[b]].update(rotation=[round(float(x), 7) for x in quat(lr)], translation=[round(float(x), 6) for x in lt])
    for n in nodes:
        if not n['children']: del n['children']
    skin_ = {'joints': list(range(len(names))), 'skeleton': 0, 'inverseBindMatrices': accessor(np.array(ibm).reshape(-1, 16), 5126, 'MAT4')}
    meshes = []
    for nm, (P, N, U, J, W, I) in lods.items():
        w8 = np.round(W * 255).astype(np.int32); w8[:, 0] += 255 - w8.sum(1)
        meshes.append({'name': nm, 'primitives': [{'attributes': {'POSITION': accessor(P.astype(np.float32), 5126, 'VEC3', 34962, True), 'NORMAL': accessor(N.astype(np.float32), 5126, 'VEC3', 34962), 'TEXCOORD_0': accessor(U.astype(np.float32), 5126, 'VEC2', 34962), 'JOINTS_0': accessor(J, 5121, 'VEC4', 34962), 'WEIGHTS_0': accessor(w8.astype(np.uint8), 5121, 'VEC4', 34962, norm=True)}, 'indices': accessor(I.astype(np.uint32), 5125, 'SCALAR', 34963), 'material': 0}]})
        nodes.append({'name': nm, 'mesh': len(meshes) - 1, 'skin': 0})
    images = [{'mimeType': 'image/webp', 'bufferView': view(d)} for d in imgs]; tex = [{'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': i}}} for i in range(len(imgs))]
    roots = [0] + list(range(len(names), len(nodes)))
    js = {'asset': {'version': '2.0', 'generator': 'golden-age people'}, 'extensionsUsed': ['EXT_texture_webp'], 'extensionsRequired': ['EXT_texture_webp'], 'scene': 0, 'scenes': [{'nodes': roots}], 'nodes': nodes, 'meshes': meshes, 'skins': [skin_], 'images': images, 'textures': tex, 'samplers': [{'magFilter': 9729, 'minFilter': 9987}],
          'materials': [{'name': 'person', 'doubleSided': True, 'alphaMode': 'MASK', 'alphaCutoff': 0.42, 'normalTexture': {'index': 1}, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicRoughnessTexture': {'index': 2}, 'metallicFactor': 0, 'roughnessFactor': 1}}],
          'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(buf)}]}
    jb = json.dumps(js, separators=(',', ':')).encode(); jb += b' ' * (-len(jb) % 4)
    while len(buf) % 4: buf.append(0)
    with open(path, 'wb') as f: f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(jb) + 8 + len(buf)) + struct.pack('<II', len(jb), 0x4E4F534A) + jb + struct.pack('<II', len(buf), 0x004E4942) + bytes(buf))


SCALE = {'skin': 1.0, 'eyes': 1.4, 'eyebrows': 1.2, 'hair': 0.62, 'buttons': 1.0}


UNDER = {'stockings': 0, 'breeches': 1, 'shirt': 0.5, 'chemise': 0.5, 'waistcoat': 2, 'bodice': 3, 'skirt': 3, 'coat': 3, 'coatskirt': 3, 'cuffs': 4, 'apron': 4}


def bury(clothes, k, rings=3):
    """Drop cloth that lies wholly beneath other cloth, so nothing can poke through when it bends or thins."""
    rank = lambda o: 3 if o.get('kind') == 'clothes' else UNDER.get(o.name.split('.')[0], 9); trees = {o.name: (rank(o), BVHTree.FromPolygons([v.co for v in o.data.vertices], [p.vertices for p in o.data.polygons])) for o in clothes if rank(o) < 9}
    for o in clothes:
        mine = rank(o)
        if mine > 2: continue
        over = [t for r_, t in trees.values() if r_ > mine]; bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update()
        lost = lambda p, n: any(t.ray_cast(p + n * 0.0005, n, 0.075 * k)[0] is not None for t in over)
        # Corners count too: once thinned, one triangle can run from under a coat out into plain sight.
        hid = {f for f in bm.faces if lost(c := f.calc_center_median(), f.normal) and (rings > 1 or all(lost(c.lerp(v.co, 0.98), f.normal) and lost(v.co + (v.co - c).normalized() * 0.012 * k, f.normal) for v in f.verts))}
        for _ in range(rings): hid = {f for f in hid if all(q in hid for e in f.edges for q in e.link_faces)}
        bmesh.ops.delete(bm, geom=list(hid), context='FACES'); bm.to_mesh(o.data); bm.free()


def make(name, spec, rig):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.preferences.addon_enable(module=MOD); PASS.clear()
    B = Body(spec); clothes = dress(B, spec); extra = []
    for kind, asset, opt in spec.get('assets', []):
        o = attach(B, kind, asset, opt.get('cap', 2200), gain=opt.get('gain', (1, 1, 1)), sat=opt.get('sat', 1), tint=opt.get('tint', 0), rough=opt.get('rough', 0.7), mat=opt.get('mat')); extra.append(o)
        if kind == 'clothes' and not opt.get('open'): clothes.append(o)
    body = skin(B, spec, clothes); g = spec['wear']
    for o in extra:
        if any(w in o.get('src', '') for w in ('shoes', 'flats')): shod(B, o, [body] + [c for c in clothes if c.name.split('.')[0] == 'stockings'])
    thr = None
    if g.get('hat') or g.get('kerchief'):
        lo = B.head()[0][2] + (0.012 if g.get('hat') else 0.004); cy = B.head()[0][1]
        thr = lambda c: lo - (0 if g.get('hat') else max(0, c.y - cy) * 0.75 - 0.012); free = spec.get('bare')
        for o in [body] + [e for e in extra if e.get('kind') == 'hair']:
            if not free: bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z > thr(f.calc_center_median())], context='FACES'); bm.to_mesh(o.data); bm.free()
    bury(clothes, B.k); clothes = [o for o in clothes if len(o.data.polygons)]
    count = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
    def thin(objs, cap):
        n = sum(map(count, objs))
        if n <= cap: return
        for o in objs: bpy.context.view_layer.objects.active = o; m = o.modifiers.new('d', 'DECIMATE'); m.ratio = cap / n; bpy.ops.object.modifier_apply(modifier='d')
    cap = spec.get('tris', 11000); thin([body], int(cap * (0.46 if spec.get('bare') else 0.42))); rest = [body] + [e for e in extra if e not in clothes]; fine = [o for o in clothes if o.name.split('.')[0] in ('hat', 'hattrim', 'buttons', 'cravat', 'baldric', 'belt') or o.get('kind') == 'clothes']
    thin([o for o in clothes if o not in fine], max(3000, cap - sum(map(count, rest + fine))))
    folds = sum(unfold(o) for o in clothes if o not in fine); tuck(B, clothes); bury(clothes, B.k, 1); clothes = [o for o in clothes if len(o.data.polygons)]; print('@@ folds', name, folds)
    B.obj.hide_render = True; B.rig.hide_render = True; loose = spec.get('bare') or any('beard' in e.get('src', '') or 'moust' in e.get('src', '') for e in extra)
    if spec.get('bare'):
        crown = [split(o, thr, 0.012 if o is body else 0) for o in [body] + [e for e in extra if e.get('kind') == 'hair']]; crown[0]['kind'] = 'skin'
        for o in crown[1:]: o['kind'] = 'hair'
        extra += [o for o in crown if len(o.data.polygons)]
        for o in clothes:
            if o.name.split('.')[0] in ('hat', 'hattrim', 'scarf'): part(o, 1)
    brow = None; grown = []; wigs = [e for e in extra if e.get('kind') == 'hair' and len(e.data.polygons)]; locks = []
    if wigs: # crown and sides may be separate pieces
        P_, F_ = [], []
        for e in wigs: n = len(P_); P_ += [v.co.copy() for v in e.data.vertices]; F_ += [[n + v for v in p.vertices] for p in e.data.polygons]
        locks = [(BVHTree.FromPolygons(P_, F_), wigs[0].data.materials[0].name)]
    if os.environ.get('NOHAT'): clothes = [o for o in clothes if o.name.split('.')[0] not in ('hat', 'hattrim', 'scarf') or (setattr(o, 'hide_render', True) or False)] # a look under the hats, for trying things out
    for e in list(extra):
        if e.get('kind') == 'eyebrows':
            nt = e.data.materials[0].node_tree; img = next(n.image for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image.colorspace_settings.name != 'Non-Color'); W_, H_ = img.size; px = np.empty(W_ * H_ * 4, np.float32); img.pixels.foreach_get(px)
            e.data.calc_loop_triangles(); L = e.data.uv_layers['src'].data; tr = list(e.data.loop_triangles); brow = (px.reshape(H_, W_, 4), BVHTree.FromPolygons([v.co for v in e.data.vertices], [t.vertices for t in tr]), [[e.data.vertices[v].co.copy() for v in t.vertices] for t in tr], [[np.array(L[l].uv) for l in t.loops] for t in tr], np.array(next(n for n in nt.nodes if n.type == 'MIX').inputs[7].default_value[:3]))
            extra.remove(e); e.hide_render = True; continue
        code = 4 if 'moust' in e.get('src', '') else 3 if 'beard' in e.get('src', '') else 0
        if code: part(e, code); st, tree = shadow(body, e, code); grown.append((st, tree, e.data.materials[0].name, st.data.materials[0].name))
    extra += [g_[0] for g_ in grown]
    # Everyone is dressed: refuse to export a figure whose torso or hips are bare.
    bare = B.bare
    if bare > 30: raise RuntimeError(f'{name}: {bare} uncovered torso faces')
    parts = [body] + clothes + [o for o in extra if o not in clothes]
    bpy.ops.object.select_all(action='DESELECT')
    tag = {}
    for o in parts:
        for m in o.data.materials:
            t = tag[m.name] = 'skin' if m.name.startswith('skin') else 'hair' if o.get('kind') == 'hair' else o.get('kind') or o.name.split('.')[0]
            # What the shader takes it for: skin, eye, hair, hard goods or cloth.
            m['rid'] = {'skin': 1.0, 'eyes': 0.75, 'hair': 0.5, 'eyebrows': 0.5, 'clothes': 0.25, 'belt': 0.25, 'baldric': 0.25, 'buttons': 0.25}.get(t, 0.0)
            if 'beard' in m.name or 'moust' in m.name: m['rid'] = 0.5
        o.select_set(True)
    bpy.context.view_layer.objects.active = body; bpy.ops.object.join(); o = body; me = o.data
    # Atlas: even texel density, then favour the face and economise on hair.
    uv = me.uv_layers.new(name='atlas')
    flat = []
    for p in me.polygons:
        t = tag[me.materials[p.material_index].name]; flat.append(t not in ('skin', 'hair', 'eyes', 'eyebrows', 'clothes'))
    src = me.uv_layers['src'].data
    for i in range(len(src)): uv.data[i].uv = src[i].uv
    for p, sm in zip(me.polygons, flat):  # keep asset maps clear of the sewn cloth while overlaps are looked for
        if not sm:
            for li in p.loop_indices: uv.data[li].uv.x += 10
    me.uv_layers.active = uv; uv.active_render = True
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_mode(type='FACE'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT')
    for p, s in zip(me.polygons, flat): p.select = s
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.0); bpy.ops.uv.pack_islands(rotate=False, margin=0.002)
    # A fold can land on top of its neighbour in the atlas and bake dark: give those faces islands of their own.
    bpy.context.scene.tool_settings.use_uv_select_sync = True; bpy.ops.uv.select_overlap(extend=False); bm = bmesh.from_edit_mesh(o.data); lap = [f for f in bm.faces if f.select and f.index < len(flat) and flat[f.index]]
    for f in bm.faces: f.select = False
    for f in lap: f.select = True
    bmesh.update_edit_mesh(o.data); print('@@ overlap', name, len(lap))
    if lap: bpy.ops.uv.smart_project(angle_limit=0.25, island_margin=0.0)
    bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    me = o.data; uv = me.uv_layers['atlas']  # layer handles go stale across mode switches
    faceZ = B.neck + 0.06
    for p in me.polygons:
        t = tag[me.materials[p.material_index].name]; k = SCALE.get(t, 0.8)
        if t == 'skin' and p.center.z > faceZ: k = 2.3
        for li in p.loop_indices: uv.data[li].uv *= k
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, margin=0.003, margin_method='FRACTION'); bpy.ops.object.mode_set(mode='OBJECT')
    im = bake(o, name)
    if brow: print('@@ brows', name, paint_brows(o, im, tag, brow))
    for tree, mat in locks:
        mine = spread(o, {m.name: m.name for m in o.data.materials}, lambda t: t == mat) & (im['alpha'] > 0.5)
        if brow and mine.any(): print('@@ hairline', name, paint_hairline(o, im, tag, tree, np.median(im['color'][mine], 0) * 0.85, float(np.mean([v.z for P in brow[2] for v in P]))))
    for _, tree, mat, own in grown:
        mine = spread(o, {m.name: m.name for m in o.data.materials}, lambda t: t == mat) & (im['alpha'] > 0.5)
        if mine.any(): paint_stubble(o, im, own, tree, np.median(im['color'][mine], 0))
    sound = spread(o, tag, lambda t: t == 'skin'); others = spread(o, tag, lambda t: t != 'skin') & ~sound; mended = 0
    names, parent, G = rig; lods = {}; tris = {}; tags = b''
    for lod, cap in (('lod0', spec.get('tris', 11000) + (2600 if loose else 0)), ('lod1', 2900 if loose else 2400)):
        c = o.copy(); c.data = o.data.copy(); bpy.context.scene.collection.objects.link(c); n = sum(len(p.vertices) - 2 for p in c.data.polygons)
        if n > cap: bpy.context.view_layer.objects.active = c; m = c.modifiers.new('d', 'DECIMATE'); m.ratio = cap / n; bpy.ops.object.modifier_apply(modifier='d')
        mended += mend(c, im, tag, sound, others); P, N, U, W, I = arrays(c); tags += bytes(list(c['tags'])); P2, N2, J, W4, D, true = rebind(B, P, N, W, names, parent, G); lods[lod] = (P2, N2, U, J, W4, I); tris[lod] = len(I) // 3; bpy.data.objects.remove(c)
    orm = im['orm']; ao = np.clip(im['ao'], 0, 1)[..., None]; ao = np.where(np.abs(orm[..., :1] - 0.75) < 0.1, np.maximum(ao, 0.9), ao); ao = np.where(orm[..., :1] > 0.4, np.maximum(ao, 0.78), ao) if loose else ao; # no shadow from a hat that may not be there
    col = im['color'] * (0.42 + 0.58 * ao); alpha = np.where(im['alpha'] > 0.42, 1.0 - 0.45 * np.clip(im['orm'][..., 2], 0, 1), np.maximum(im['alpha'] * 0.9, 0.03))[..., None] # never quite 0: WebP blackens what it takes to be invisible, and that bleeds into every edge
    tmp = os.path.join(OUT, f'.{name}.webp'); imgs = [save_img(np.concatenate([col, alpha], 2), 2048 if spec.get('hero') else 1024, 84, tmp), save_img(im['normal'], 1024, 80, tmp), save_img(orm, 512, 80, tmp)]
    path = os.path.join(OUT, name + '.glb'); print('@@ mended', name, mended); write_glb(path, lods, imgs, names, parent, G, D)
    open(os.path.join(OUT, name + '.tag'), 'wb').write(tags)
    ix = os.path.join(OUT, 'index.json'); idx = json.load(open(ix)) if os.path.exists(ix) else {}
    idx[name] = {'scale': round(true, 4), 'height': round(float(lods['lod0'][0][:, 1].max() * true), 3), 'female': spec['body']['gender'] < 0.5}; json.dump(dict(sorted(idx.items())), open(ix, 'w'), indent=1)
    print('@@', name, tris, f'{os.path.getsize(path) / 1024:.0f} KiB', f'height {lods["lod0"][0][:, 1].max():.2f}', flush=True)


rig = load_rig()
for nm, sp in CAST.items():
    if only and nm not in only: continue
    try: make(nm, sp, rig)
    except Exception as e:
        import traceback; print('@@ FAILED', nm, traceback.format_exc().replace('\n', '\n@@ '), flush=True)
