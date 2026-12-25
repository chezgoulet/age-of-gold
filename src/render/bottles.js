// What a tavern of 1680 keeps its drink in: squat dark-green "onion" bottles,
// blown and never two alike, a taller shaft-and-globe, and salt-glazed stoneware
// from the Rhine. Turned on a lathe here, as one short row for a shelf.
import { PBRMaterial, Color3, VertexData } from '@babylonjs/core';

const ONION = [[0, 0.004], [0.05, 0], [0.068, 0.012], [0.074, 0.04], [0.066, 0.072], [0.04, 0.095], [0.02, 0.112], [0.0155, 0.15], [0.015, 0.182], [0.0195, 0.185], [0.0195, 0.193], [0.0145, 0.195], [0.0145, 0.204]];
const SHAFT = [[0, 0.004], [0.042, 0], [0.055, 0.014], [0.06, 0.05], [0.055, 0.085], [0.034, 0.112], [0.018, 0.135], [0.0145, 0.2], [0.014, 0.238], [0.0185, 0.241], [0.0185, 0.249], [0.0135, 0.251], [0.0135, 0.26]];
const JUG = [[0, 0.003], [0.042, 0], [0.046, 0.01], [0.062, 0.05], [0.07, 0.1], [0.062, 0.145], [0.036, 0.182], [0.026, 0.2], [0.025, 0.225], [0.031, 0.232], [0.031, 0.242], [0.022, 0.245]];
const GREEN = [[0.022, 0.05, 0.018], [0.035, 0.055, 0.016], [0.018, 0.034, 0.02], [0.05, 0.036, 0.012]], CLAY = [[0.3, 0.17, 0.085], [0.24, 0.21, 0.17]], CORK = [0.42, 0.27, 0.14];

const clay = (scene) => { const m = new PBRMaterial('salt_glaze', scene, true); m.albedoColor = Color3.White(); m.metallic = 0; m.roughness = 0.36; m.backFaceCulling = false; m.environmentIntensity = 0.6; return m; };

function lathe(g, profile, x, z, lean, size, colour, sides = 14) {
  const base = g.positions.length / 3, n = profile.length;
  for (let i = 0; i < n; i++) for (let k = 0; k <= sides; k++) {
    const a = (k / sides) * Math.PI * 2, [r, y] = profile[i], p = profile[Math.max(0, i - 1)], q = profile[Math.min(n - 1, i + 1)], dr = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dr, dy) || 1;
    g.positions.push(x + Math.cos(a) * r * size + y * lean * size, y * size, z + Math.sin(a) * r * size); g.normals.push(Math.cos(a) * dy / l, -dr / l, Math.sin(a) * dy / l); g.uvs.push(k / sides, i / n);
    const wear = 0.85 + 0.3 * Math.abs(Math.sin(i * 2.1 + x * 40)); g.colors.push(colour[0] * wear, colour[1] * wear, colour[2] * wear, 1);
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) { const o = base + i * (sides + 1) + k, u = o + sides + 1; g.indices.push(o, u, o + 1, o + 1, u, u + 1); }
}

/** A strap of clay from the shoulder to the lip: an oval ring carried along the curve. */
function handle(g, x, z, lean, size, colour) {
  const N = 10, K = 7, at = (t) => [0.114 + t * 0.115 + Math.sin(t * Math.PI) * 0.012, 0.06 - t * 0.036 + Math.sin(t * Math.PI) * 0.036], base = g.positions.length / 3;
  for (let n = 0; n <= N; n++) { const t = n / N, [y, o] = at(t), [y1, o1] = at(t + 0.01), l = Math.hypot(y1 - y, o1 - o), ny = -(o1 - o) / l, no = (y1 - y) / l;
    for (let k = 0; k < K; k++) { const a = (k / K) * Math.PI * 2, w = Math.cos(a) * 0.011, d = Math.sin(a) * 0.0058, Y = y + ny * d; g.positions.push(x + (w + Y * lean) * size, Y * size, z - (o + no * d) * size); g.normals.push(Math.cos(a), ny * Math.sin(a), -no * Math.sin(a)); g.uvs.push(k / K, t); g.colors.push(...colour, 1); } }
  for (let n = 0; n < N; n++) for (let k = 0; k < K; k++) { const p = base + n * K + k, q = base + n * K + (k + 1) % K; g.indices.push(p, q, p + K, q, q + K, p + K); }
}

/** One stoneware jug, for a counter or a hand. */
export function stoneJug(scene) { const g = { positions: [], normals: [], uvs: [], colors: [], indices: [] }; lathe(g, JUG, 0, 0, 0, 1.05, CLAY[1], 18); handle(g, 0, 0, 0, 1.05, CLAY[1]); return [{ data: Object.assign(new VertexData(), g), mat: clay(scene) }]; }

/** The row, as prop parts: blown glass, and everything that is not glass. */
export function periodBottles(scene) {
  const make = () => ({ positions: [], normals: [], uvs: [], colors: [], indices: [] }), glass = make(), dull = make();
  const row = [[ONION, -0.31, 0.012, 0.04, 1.04, 0], [ONION, -0.145, -0.016, -0.05, 0.94, 1], [JUG, 0.02, 0.006, 0.0, 1, 0], [SHAFT, 0.175, -0.01, 0.03, 0.98, 2], [ONION, 0.325, 0.014, -0.03, 1.08, 3]];
  for (const [shape, x, z, lean, size, tone] of row) {
    const jug = shape === JUG, [r, top] = shape.at(-1); lathe(jug ? dull : glass, shape, x, z, lean, size, jug ? CLAY[tone] : GREEN[tone]);
    lathe(dull, [[r * 0.98, 0], [r * 0.98, 0.012], [r * 0.8, 0.016], [0, 0.016]].map(([a, y]) => [a, y + top - 0.003]), x, z, lean, size, CORK, 8);
    if (jug) handle(dull, x, z, lean, size, CLAY[tone]);
  }
  const data = (g) => Object.assign(new VertexData(), g), mat = (name, roughness, f) => { const m = new PBRMaterial(name, scene, true); m.albedoColor = Color3.White(); m.metallic = 0; m.roughness = roughness; m.backFaceCulling = false; m.specularIntensity = f; m.environmentIntensity = 0.6; return m; };
  return [{ data: data(glass), mat: mat('blown_glass', 0.13, 1) }, { data: data(dull), mat: mat('stoneware', 0.42, 0.7) }];
}
