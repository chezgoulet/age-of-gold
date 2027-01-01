#!/usr/bin/env python3
"""Turns captured walks and stands into loops for the game's own skeleton.

    python3 tools/build-motion.py <folder of .bvh files>      (needs numpy)

Source: the 100STYLE dataset, Ian Mason, CC BY 4.0, https://zenodo.org/records/8127870
The recordings are not kept here; fetch <Style>/<Style>_{FW,ID,FR}.bvh for the styles in LOOPS.
Writes public/assets/motion/motion.json: per clip, frames of bone turns (16-bit) and hip places, with the
speed the feet were planted at and the moments they came down.
"""
import base64, json, struct, sys
import numpy as np

UAL = 'public/assets/quaternius/characters/anims/ual1.glb'
OUT = 'public/assets/motion/motion.json'
# clip: (style, take, strides or seconds, frames kept a second)
LOOPS = {
    'walk': ('Neutral', 'FW', 2, 30), 'walkBehind': ('ArmsBehindBack', 'FW', 2, 30), 'walkSwagger': ('Strutting', 'FW', 2, 30),
    'walkBelt': ('Akimbo', 'FW', 2, 30), 'walkBrisk': ('Rushed', 'FW', 2, 30), 'walkStoop': ('Old', 'FW', 2, 30), 'walkClasp': ('Monk', 'FW', 2, 30),
    'walkHeavy': ('Heavyset', 'FW', 2, 30), 'walkProud': ('Proud', 'FW', 2, 30), 'walkStraight': ('ArmsBySide', 'FW', 2, 30), 'walkDrunk': ('Drunk', 'FW', 2, 30),
    'walkLimp': ('LimpLeft', 'FW', 2, 30), 'walkEasy': ('SwingShoulders', 'FW', 2, 30), 'walkSad': ('Depressed', 'FW', 2, 30),
    'idle': ('Neutral', 'ID', 10, 10), 'standBehind': ('ArmsBehindBack', 'ID', 10, 10), 'standAkimbo': ('Akimbo', 'ID', 10, 10), 'standProud': ('Proud', 'ID', 10, 10),
    'standOld': ('Old', 'ID', 10, 10), 'standClasp': ('Monk', 'ID', 10, 10), 'standDrunk': ('Drunk', 'ID', 10, 10),
    'standFolded': ('ArmsFolded', 'ID', 10, 10), 'standStraight': ('ArmsBySide', 'ID', 10, 10),
}
BONES = {
    'pelvis': 'Hips', 'spine_01': 'Chest', 'spine_02': 'Chest2', 'spine_03': 'Chest4', 'neck_01': 'Neck', 'Head': 'Head',
    **{f'{b}_{s}': S + j for s, S in (('l', 'Left'), ('r', 'Right')) for b, j in (('clavicle', 'Collar'), ('upperarm', 'Shoulder'), ('lowerarm', 'Elbow'), ('hand', 'Wrist'), ('thigh', 'Hip'), ('calf', 'Knee'), ('foot', 'Ankle'), ('ball', 'Toe'))},
}
BOWED = {'Monk': 0.45, 'Old': 0.7, 'Depressed': 0.6}  # how much of a hanging head to keep: they have to look people in the eye
LIFT = {'neck_01': -4, 'Head': -9}  # degrees: the actor watched the floor of his studio; these people look where they are going
BENT = {'Old': 0.55}  # and of a bent back
CHILD = {**{f'{a}_{s}': f'{b}_{s}' for s in 'lr' for a, b in (('upperarm', 'lowerarm'), ('lowerarm', 'hand'), ('thigh', 'calf'), ('calf', 'foot'))}}


def axis(a, deg):
    r = np.radians(deg); c, s = np.cos(r), np.sin(r); m = np.zeros((len(r), 3, 3)); i, j = [(1, 2), (2, 0), (0, 1)][a]
    m[:, a, a] = 1; m[:, i, i] = m[:, j, j] = c; m[:, i, j] = -s; m[:, j, i] = s; return m


def quat(m):  # rotation matrices (n,3,3) to x y z w
    K = np.zeros((len(m), 4, 4)); a = m
    K[:, 0, 0] = a[:, 0, 0] - a[:, 1, 1] - a[:, 2, 2]; K[:, 1, 1] = a[:, 1, 1] - a[:, 0, 0] - a[:, 2, 2]; K[:, 2, 2] = a[:, 2, 2] - a[:, 0, 0] - a[:, 1, 1]; K[:, 3, 3] = a[:, 0, 0] + a[:, 1, 1] + a[:, 2, 2]
    for i, j, v in ((0, 1, a[:, 1, 0] + a[:, 0, 1]), (0, 2, a[:, 2, 0] + a[:, 0, 2]), (1, 2, a[:, 2, 1] + a[:, 1, 2]), (0, 3, a[:, 2, 1] - a[:, 1, 2]), (1, 3, a[:, 0, 2] - a[:, 2, 0]), (2, 3, a[:, 1, 0] - a[:, 0, 1])): K[:, i, j] = K[:, j, i] = v
    q = np.linalg.eigh(K)[1][:, :, -1]
    for i in range(1, len(q)):
        if q[i] @ q[i - 1] < 0: q[i] *= -1
    return q


def mat(q):
    x, y, z, w = np.moveaxis(np.asarray(q, float), -1, 0)
    return np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1).reshape(np.shape(x) + (3, 3))


def turn(v, rest):  # shortest turn carrying one direction to another
    a, b = rest / np.linalg.norm(rest), v / np.linalg.norm(v); c = np.cross(a, b); d = a @ b
    k = np.array([[0, -c[2], c[1]], [c[2], 0, -c[0]], [-c[1], c[0], 0]]); return np.eye(3) + k + k @ k / (1 + d)


def bvh(path):
    J, stack, chan = [], [], 0; lines = open(path).read().split('\n'); i = 0
    while not lines[i].startswith('MOTION'):
        w = lines[i].split(); i += 1
        if not w: continue
        if w[0] in ('ROOT', 'JOINT'): J.append({'name': w[1], 'parent': stack[-1] if stack else -1}); stack.append(len(J) - 1)
        elif w[0] == 'End': stack.append(-2)
        elif w[0] == 'OFFSET' and stack[-1] >= 0: J[stack[-1]]['off'] = np.array(w[1:4], float)
        elif w[0] == 'CHANNELS': J[stack[-1]]['ch'] = (chan, w[2:]); chan += int(w[1])
        elif w[0] == '}': stack.pop()
    n = int(lines[i + 1].split()[1]); dt = float(lines[i + 2].split()[2]); D = np.array([l.split() for l in lines[i + 3:i + 3 + n]], float)
    W, P = {}, {}
    for j in J:
        c, names = j['ch']; R = np.broadcast_to(np.eye(3), (n, 3, 3)); t = np.broadcast_to(j['off'], (n, 3)).copy()
        for k, nm in enumerate(names):
            if nm.endswith('position'): t[:, 'XYZ'.index(nm[0])] = D[:, c + k]
            else: R = R @ axis('XYZ'.index(nm[0]), D[:, c + k])
        p = J[j['parent']]['name'] if j['parent'] >= 0 else None
        W[j['name']] = W[p] @ R if p else R; P[j['name']] = P[p] + np.einsum('nij,nj->ni', W[p], t) if p else t
    return W, {k: v / 100 for k, v in P.items()}, round(1 / dt), {j['name']: j['off'] / 100 for j in J}


def skeleton():
    b = open(UAL, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; g = json.loads(b[20:20 + n]); bin_ = b[28 + n:]
    acc = lambda i: (lambda a, v: np.frombuffer(bin_, 'f4', a['count'] * {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']], v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(a['count'], -1))(g['accessors'][i], g['bufferViews'][g['accessors'][i]['bufferView']])
    parent = {c: i for i, x in enumerate(g['nodes']) for c in x.get('children', [])}; T = next(a for a in g['animations'] if a['name'].endswith('A_TPose')); pose = {}
    for c in T['channels']:
        if c['target']['path'] != 'scale': pose[c['target']['node'], c['target']['path']] = acc(T['samplers'][c['sampler']]['output'])[0].astype(float)
    out = {}
    def world(i):
        x = g['nodes'][i]; nm = x.get('name')
        if nm in out: return out[nm]['W'], out[nm]['P']
        R = mat(pose.get((i, 'rotation'), np.array(x.get('rotation', [0, 0, 0, 1.0])))); t = np.array(pose.get((i, 'translation'), x.get('translation', [0, 0, 0])), float)
        pW, pP = world(parent[i]) if i in parent else (np.eye(3), np.zeros(3)); out[nm] = {'W': pW @ R, 'P': pP + pW @ t, 't': t, 'R': R, 'parent': g['nodes'][parent[i]].get('name') if i in parent else None}; return out[nm]['W'], out[nm]['P']
    for i in range(len(g['nodes'])): world(i)
    return out


def slerp(q, k):  # part of a turn
    q = q if q[3] >= 0 else -q; a = np.arccos(min(1, q[3])); return np.append(q[:3] / (np.linalg.norm(q[:3]) + 1e-12) * np.sin(a * k), np.cos(a * k))


def smooth(x, k):
    k = min(k, len(x) // 2 * 2 - 1) | 1; pad = np.pad(x, ((k // 2, k // 2),) + ((0, 0),) * (x.ndim - 1), 'edge'); c = np.cumsum(np.concatenate([np.zeros((1,) + x.shape[1:]), pad]), 0); return (c[k:] - c[:-k]) / k


def build(name, folder, sk):
    style, take, length, keep = LOOPS[name]; W, P, fps, off = bvh(f'{folder}/{style}_{take}.bvh'); n = len(P['Hips']); going = take != 'ID'
    leg = lambda a, b, c, pos: np.linalg.norm(pos[b] - pos[a]) + np.linalg.norm(pos[c] - pos[b])
    size = leg('thigh_l', 'calf_l', 'foot_l', {k: v['P'] for k, v in sk.items()}) / (np.linalg.norm(off['LeftKnee']) + np.linalg.norm(off['LeftAnkle']))
    # Which way he goes: walking, the path; standing, the hips.
    hip = P['Hips'].copy(); path = smooth(hip, fps if going else fps * 4)
    way = np.gradient(path[:, [0, 2]], axis=0) * fps; speed = np.linalg.norm(way, axis=1)
    if going: head = np.unwrap(np.arctan2(way[:, 0], way[:, 1]))
    else: f = smooth(W['Hips'][:, :, 2], fps * 4); head = np.unwrap(np.arctan2(f[:, 0], f[:, 2]))
    # A signature of each moment, seen from his own side: where every joint is, and where it is bound.
    un = axis(1, -np.degrees(head)); local = np.concatenate([np.einsum('nij,nj->ni', un, P[j] - path * [1, 0, 1]) for j in P if 'Collar' not in j], 1); sig = np.concatenate([local, np.gradient(local, axis=0) * fps * 0.12], 1)
    if going:
        lf = np.einsum('nij,nj->ni', un, P['LeftAnkle'] - P['RightAnkle'])[:, 2]; lf = smooth(lf[:, None], 5)[:, 0]
        strikes = [i for i in range(2, n - 2) if lf[i] >= lf[i - 1] and lf[i] > lf[i + 1] and lf[i] > np.percentile(lf, 80) * 0.7]; strikes = [s for k, s in enumerate(strikes) if not k or s - strikes[k - 1] > fps * 0.3]
        cand = [(strikes[i], e) for i in range(len(strikes) - length) for e in range(strikes[i + length] - 3, strikes[i + length] + 4)]
        usual = np.median([b - a for a, b in zip(strikes, strikes[1:])]) * length; pace = np.percentile(speed[speed > 0.3], 88)
    # The actor spread his arms to set the instruments; none of that.
    spread = smooth((np.linalg.norm((P['LeftWrist'] - P['RightWrist'])[:, [0, 2]], axis=1) > 1.05).astype(float)[:, None], fps * 3)[:, 0] > 0
    if not going: # as long as the take allows between one spreading of the arms and the next
        clear = lambda a, e: a >= 5 and e + 5 < n and not spread[a:e].any()
        while not any(clear(a, a + int((length - 1) * fps)) for a in range(5, n, 6)): length -= 1
        cand = [(a, a + int(length * fps) + d) for a in range(5, n, 6) for d in range(-fps, fps + 1, 6)]
    best = None
    for a, e in cand:
        if a < 5 or e + 5 >= n or spread[a:e].any(): continue
        cost = np.sqrt(np.mean((sig[a] - sig[e]) ** 2)) * 10
        if going: cost += abs(head[e] - head[a]) * 1.2 + np.ptp(head[a:e]) * 0.6 + abs(e - a - usual) / usual * 2 + abs(speed[a:e].mean() - pace) / pace * 2.5 + np.ptp(speed[a:e]) / pace * 0.5
        else: cost += np.ptp(head[a:e]) * 0.4 + np.ptp(path[a:e], 0).max() * 1.5 - min(0.03, local[a:e].std(0).mean()) * 40 # somebody quite still is a statue
        if best is None or cost < best[0]: best = (cost, a, e)
    cost, a, e = best; N = e - a; u = np.arange(N + 1) / N
    drift = head[a] + (head[e] - head[a]) * u if going else np.full(N + 1, head[a:e].mean()); C = axis(1, -np.degrees(drift)); sl = slice(a, e + 1)
    # Bone turns in the game's skeleton, from its own T-pose; ends eased into one another.
    world, bow = {}, BOWED.get(style, 1)
    for b, j in BONES.items():
        A = np.eye(3)
        if b in CHILD: A = turn(off[BONES[CHILD[b]]], sk[CHILD[b]]['P'] - sk[b]['P'])
        T = W[j][sl]
        if bow < 1 and b in ('neck_01', 'Head'): B = W['Chest4'][sl]; T = B @ mat([slerp(q, bow) for q in quat(np.swapaxes(B, 1, 2) @ T)])
        if style in BENT and b in ('spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head'): T = np.swapaxes(C, 1, 2) @ mat([slerp(q, BENT[style]) for q in quat(C @ T)]) # a stoop, not a hoop
        if b in LIFT: T = np.swapaxes(C, 1, 2) @ axis(0, np.full(1, LIFT[b]))[0] @ C @ T
        world[b] = C @ T @ A @ sk[b]['W']
    shift = np.zeros(N + 1)
    if not going and style not in BENT and style != 'Drunk':
        # Told to stand still, he stood to attention. People stand with one foot out, and their weight goes from leg to leg while the feet stay down.
        tau = 2 * np.pi * u; shift = 0.024 * np.sin(tau) + 0.009 * np.sin(2 * tau + 1); L = 0.83; breath = np.sin(tau * max(1, round(N / fps / 4)))
        roll, pitch, yaw = (lambda d: axis(2, np.broadcast_to(d, N + 1))), (lambda d: axis(0, np.broadcast_to(d, N + 1))), (lambda d: axis(1, np.broadcast_to(d, N + 1)))
        over = -np.degrees(shift / L)
        for s, side, ahead in (('l', 1, 5.5), ('r', -1, -1.5)):
            for b, k in ((f'thigh_{s}', 1.0), (f'calf_{s}', 0.55)): world[b] = roll(over + side * 4.2) @ pitch(-ahead * k) @ world[b]
            for b in (f'foot_{s}', f'ball_{s}'): world[b] = yaw(side * 13) @ world[b]
        world['pelvis'] = roll(shift / 0.024 * 1.6) @ world['pelvis']
        for b, k in (('spine_01', 0.5), ('spine_02', -0.3), ('spine_03', -0.9), ('neck_01', -0.4)): world[b] = roll(shift / 0.024 * k) @ pitch(-1.1 * breath * (b in ('spine_02', 'spine_03'))) @ world[b]
    root = sk['root']['W']; Q = {}
    for b in BONES:
        p = sk[b]['parent']; L = np.swapaxes(world[p], 1, 2) @ world[b] if p in world else root.T @ world[b]; q = quat(L); gap = quat((np.swapaxes(L[-1:], 1, 2) @ L[:1]))[0]; gap = gap if gap[3] > 0 else -gap
        ang = 2 * np.arccos(min(1, gap[3])); ax = gap[:3] / (np.linalg.norm(gap[:3]) + 1e-12); h = ang * (u - 0.5) / 2; dq = np.concatenate([ax[None] * np.sin(h)[:, None], np.cos(h)[:, None]], 1); Q[b] = quat(L @ mat(dq))
    # Hips: the straight way he went is taken out, the sway kept.
    line = (path[e] - path[a]) * [1, 0, 1]; h = hip[sl] - (path[a] * [1, 0, 1] + line * u[:, None] if going else path[a:e].mean(0) * [1, 0, 1]); h = np.einsum('nij,nj->ni', C, h); h -= np.outer(u - 0.5, h[-1] - h[0]); h[:, [0, 2]] -= h[:, [0, 2]].mean(0); h *= size; h[:, 0] += shift
    v = np.linalg.norm(line) / N * fps * size if going else 0.0
    # Where that puts the feet, and the ground under them.
    Lm = {b: mat(Q[b]) for b in BONES}
    def solve(h):
        pos, w = {'pelvis': h}, {'pelvis': root @ Lm['pelvis']}
        for b in BONES:
            if b != 'pelvis': p = sk[b]['parent']; w[b] = w[p] @ Lm[b]; pos[b] = pos[p] + np.einsum('nij,j->ni', w[p], sk[b]['t'])
        return pos
    pos = solve(h); balls = np.stack([pos['ball_l'], pos['ball_r']]); h[:, 1] += sk['ball_l']['P'][1] - np.percentile(balls[:, :, 1].min(0), 20); pos = solve(h)
    slide, down = 0.0, []
    if not going: slide = max(np.linalg.norm(np.gradient(pos[f'ball_{s}'][:, [0, 2]], axis=0), axis=1).max() * fps for s in 'lr')
    if going:
        t = np.arange(N + 1) / fps
        for s in 'lr':
            b = pos[f'ball_{s}']; g = b[:, 2] + v * t; dv = np.abs(np.gradient(g) * fps); planted = b[:, 1] < sk['ball_l']['P'][1] + 0.025; slide = max(slide, float(np.median(dv[planted]))) if planted.any() else 9
            f = pos[f'foot_{s}'][:, 2]; down += [round(i / N, 3) for i in range(N) if f[i] >= f[i - 1 if i else N - 1] and f[i] > f[i + 1] and f[i] > np.percentile(f, 80) * 0.7]
    M = max(2, round(N / fps * keep)); at = np.linspace(0, N, M + 1); lo = np.minimum(at.astype(int), N - 1); k = (at - lo)[:, None]
    lerp = lambda x: x[lo] * (1 - k) + x[lo + 1] * k; packed = []
    for b in BONES:
        q = lerp(Q[b]); q /= np.linalg.norm(q, axis=1, keepdims=True); packed.append(q)
    p = np.einsum('ij,nj->ni', root.T, lerp(h) - sk['root']['P']); data = np.round(np.stack(packed, 1) * 32767).astype('<i2').tobytes() + np.round(p * 10000).astype('<i2').tobytes()
    print(f'{name:12s} {style:18s} cost {cost:5.2f}  {N / fps:5.2f} s  {M:4d} frames  {v:4.2f} m/s  slide {slide:4.2f} m/s  steps {sorted(down)}')
    return {'n': M, 'fps': round(M / (N / fps), 3), **({'speed': round(v, 3), 'down': sorted(down)} if going else {}), 'data': base64.b64encode(data).decode()}


if __name__ == '__main__':
    sk = skeleton(); clips = {k: build(k, sys.argv[1], sk) for k in LOOPS if len(sys.argv) < 3 or k in sys.argv[2:]}
    if len(sys.argv) < 3: json.dump({'source': 'The 100STYLE Dataset - Ian Mason, CC BY 4.0', 'bones': list(BONES), 'clips': clips}, open(OUT, 'w'), separators=(',', ':'))
