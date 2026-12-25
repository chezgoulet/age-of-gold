# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0"]
# ///
"""Hangs gowns, aprons and robes from bones of their own.

  uv run --script tools/build-world-gowns.py public/assets/world/people [name ...]

Runs after build-world-hair.py. Cloth below the knee was bound to the shins and kicked
out with them. Here it moves to two new joints, hem_l and hem_r, that sit where the shins do;
src/render/people.js turns them (hemTurn): a little of the knee's bend afoot, all of it
seated. Where the legs meet, each side also takes a share of the other so the cloth does
not split. An apron moves with the very patch of skirt beneath it and stands a little
further off, and shins that a long gown hides are slimmed so they stay inside. A person already done (a hem_l joint) is left alone.
"""
import json, struct, sys
from pathlib import Path
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

GOWNED = {'maid', 'market', 'goodwife', 'lady', 'daughter', 'islander', 'girl', 'friar'}  # breeches also run from waist to knee in one piece
KIND = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
WIDE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


class Glb:
    def __init__(self, path):
        b = Path(path).read_bytes(); n = struct.unpack('<I', b[12:16])[0]
        self.j = json.loads(b[20:20 + n]); body = b[28 + n:]
        self.views = [body[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in self.j['bufferViews']]

    def get(self, i):
        a = self.j['accessors'][i]; assert not a.get('byteOffset')
        return np.frombuffer(self.views[a['bufferView']], KIND[a['componentType']], a['count'] * WIDE[a['type']]).reshape(a['count'], -1)

    def put(self, i, x):
        a = self.j['accessors'][i]; self.views[a['bufferView']] = x.astype(KIND[a['componentType']]).tobytes(); a['count'] = len(x)

    def save(self, path):
        out = b''
        for v, d in zip(self.j['bufferViews'], self.views):
            v['byteOffset'], v['byteLength'] = len(out), len(d); out += d + b'\0' * (-len(d) % 4)
        self.j['buffers'][0]['byteLength'] = len(out)
        js = json.dumps(self.j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
        Path(path).write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(out)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(out), b'BIN\0') + out)


def pieces(P, I):
    """Which separate piece of clothing or body each vertex belongs to, seams closed."""
    inv = np.unique(np.round(P, 5), axis=0, return_inverse=True)[1].ravel(); T = inv[I].reshape(-1, 3); n = inv.max() + 1
    return connected_components(coo_matrix((np.ones(len(T) * 2), (np.r_[T[:, 0], T[:, 1]], np.r_[T[:, 1], T[:, 2]])), (n, n)), False)[1][inv]


def hang(g):
    """Re-hang every gown in the file; returns how many points moved, per mesh."""
    nodes = g.j['nodes']; skin = g.j['skins'][0]; names = [nodes[i]['name'] for i in skin['joints']]; at = {n: i for i, n in enumerate(names)}; nb = len(names)
    bind = g.get(skin['inverseBindMatrices']).copy(); place = {n: np.linalg.inv(bind[at[n]].reshape(4, 4))[3, :3] for n in ('thigh_l', 'thigh_r', 'calf_l', 'calf_r')}
    left = np.sign(place['thigh_l'][0] - place['thigh_r'][0]); done = []
    for mesh in g.j['meshes']:
        p = mesh['primitives'][0]; a = p['attributes']; P = g.get(a['POSITION']); J = g.get(a['JOINTS_0']).copy(); raw = g.get(a['WEIGHTS_0']); W = raw.astype(float); W /= W.sum(1, keepdims=True)
        I = g.get(p['indices']).ravel().astype(int); part = pieces(P, I); gown = np.zeros(len(P), bool); found = []
        for k in np.unique(part):
            q = part == k; y = P[q, 1]
            if y.min() < 0.55 and y.max() > 0.9 and np.ptp(P[q, 0]) > 0.25: gown |= q; found.append(k)  # one piece from waist to shin, both legs inside it
        full = np.zeros((int(gown.sum()), nb + 2)); np.add.at(full, (np.arange(len(full))[:, None], J[gown].astype(int)), W[gown])
        low = {s: [at[f'{b}_{s}'] for b in ('calf', 'foot', 'ball') if f'{b}_{s}' in at] for s in 'lr'}
        shin = sum(full[:, low[s]].sum(1) for s in 'lr'); thigh = full[:, at['thigh_l']] + full[:, at['thigh_r']]
        t = np.clip((P[gown, 0] * left + 0.15) / 0.30, 0, 1); side = {'l': t * t * (3 - 2 * t)}; side['r'] = 1 - side['l']
        for i, s in enumerate('lr'): full[:, low[s]] = 0; full[:, at[f'thigh_{s}']] = thigh * side[s]; full[:, nb + i] = shin * side[s]
        # The skirt is the piece that goes round behind; anything else hung with it is an apron.
        found.sort(key=lambda k: P[part == k, 2].min()); skirt = found[0]; P = P.copy(); N = g.get(a['NORMAL']); rows = np.full(len(P), -1); rows[gown] = np.arange(len(full))
        T = I.reshape(-1, 3); T = T[part[T[:, 0]] == skirt]; b = np.random.default_rng(7).dirichlet((1, 1, 1), (len(T), 40)); cloth = np.einsum('tsk,tkc->tsc', b, P[T]).reshape(-1, 3); tree = cKDTree(cloth)
        for k in found[1:]:
            q = np.flatnonzero(part == k); d, i = tree.query(P[q]); t, m = np.divmod(i, 40); full[rows[q]] = np.einsum('nk,nkw->nw', b[t, m], full[rows[T[t]]]); P[q] += N[q] * 0.012 * np.clip((1.05 - P[q, 1:2]) / 0.2, 0, 1)
        hem = P[part == skirt, 1].min()
        if hem < 0.16:
            for s in 'lr':
                shin_piece = ~gown & np.isin(part, [k for k in np.unique(part) if 0.3 < P[part == k, 1].max() < 0.75 and P[part == k, 1].min() < 0.3 and np.sign(P[part == k, 0].mean()) == np.sign(place[f'calf_{s}'][0])])
                q = np.flatnonzero(shin_piece); u = np.clip((P[q, 1] - hem - 0.06) / 0.12, 0, 1)[:, None]; foot = np.linalg.inv(bind[at[f'foot_{s}']].reshape(4, 4))[3, :3]; knee = place[f'calf_{s}']; f = np.clip((P[q, 1] - foot[1]) / (knee[1] - foot[1]), 0, 1.3)[:, None]; axis = foot + (knee - foot) * f
                for c in (0, 2): P[q, c] += ((axis - P[q])[:, c:c + 1] * 0.4 * u)[:, 0]
        g.put(a['POSITION'], P); acc = g.j['accessors'][a['POSITION']]; acc['min'], acc['max'] = P.min(0).tolist(), P.max(0).tolist()
        best = np.argsort(-full, 1)[:, :4]; w = np.take_along_axis(full, best, 1); w /= w.sum(1, keepdims=True)
        J[gown] = np.where(w > 0, best, 0); top = {'u1': 255, '<u2': 65535}.get(raw.dtype.str.replace('|', ''), None); W[gown] = w
        out = raw.copy(); out[gown] = w if top is None else np.round(w * top); g.put(a['JOINTS_0'], J); g.put(a['WEIGHTS_0'], out); done.append(int(gown.sum()))
    if not any(done): return done
    for s in 'lr':
        calf = nodes[skin['joints'][at[f'calf_{s}']]]; nodes.append({'name': f'hem_{s}', **{k: calf[k] for k in ('translation', 'rotation', 'scale') if k in calf}})
        nodes[skin['joints'][at[f'thigh_{s}']]].setdefault('children', []).append(len(nodes) - 1); skin['joints'].append(len(nodes) - 1)
    g.put(skin['inverseBindMatrices'], np.vstack([bind, bind[at['calf_l']], bind[at['calf_r']]]))
    return done


if __name__ == '__main__':
    root = Path(sys.argv[1]); only = set(sys.argv[2:])
    for path in sorted(root.glob('*.glb')):
        if path.stem not in GOWNED or (only and path.stem not in only): continue
        g = Glb(path)
        if any(n.get('name') == 'hem_l' for n in g.j['nodes']): print(path.stem, 'already hung'); continue
        done = hang(g)
        if any(done): g.save(path); print(path.stem, 'gown points', done)
