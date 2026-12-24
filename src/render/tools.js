// What working hands hold: hatchet, hammer, rake, and a net across the knees.
// Drawn upright with the edge toward +z; HILT turns a hand tool to lie in the grip as weapons do.
import { VertexData } from '@babylonjs/core';
import { Kit, surfaceMaterial } from './architecture.js';

const ASH = [1.5, 1.28, 1.0], STEEL = [2.2, 2.2, 2.3], TWINE = [0.62, 0.52, 0.38], CORK = [1.7, 1.2, 0.75];
const MAKE = {
  hatchet(k) {
    k.cyl('timber', 0, -0.1, 0, 0.017, 0.015, 0.56, 7, ASH);
    for (const s of [-1, 1]) k.poly('iron', [[s * 0.016, 0.34, 0.02], [s * 0.016, 0.44, 0.02], [s * 0.002, 0.475, 0.135], [s * 0.002, 0.3, 0.135]], [s, 0, 0.1], STEEL);
    k.box('iron', 0, 0.39, 0, 0.034, 0.1, 0.06, STEEL);
  },
  hammer(k) { k.cyl('timber', 0, -0.08, 0, 0.015, 0.014, 0.4, 7, ASH); k.box('iron', 0, 0.3, 0.01, 0.034, 0.036, 0.12, STEEL); k.box('iron', 0, 0.3, 0.075, 0.042, 0.044, 0.022, STEEL); },
  rake(k) { // a salter's rake is a board on a pole; the foot of it is the origin
    k.cyl('timber', 0, 0.02, 0, 0.02, 0.017, 2.25, 7, ASH); k.box('planks', 0, 0.07, 0.01, 0.74, 0.15, 0.028, [1.35, 1.25, 1.1]);
    for (const s of [-1, 1]) k.beam('timber', [s * 0.24, 0.12, 0.02], [0, 0.5, 0.0], 0.022, ASH);
  },
  trestle(k) { // a baulk on two sawhorses, half squared, for a hatchet to bite on
    for (const x of [-0.62, 0.62]) { k.beam('timber', [x, 0.55, 0.5], [x, 0.55, 1.1], 0.08, ASH); for (const z of [0.56, 1.04]) for (const s of [-1, 1]) k.beam('timber', [x, 0.56, z], [x + s * 0.17, 0, z + (z > 0.8 ? 0.08 : -0.08)], 0.05, ASH); }
    k.box('timber', 0, 0.69, 0.8, 2.1, 0.2, 0.22, [2.1, 1.75, 1.3]); for (let i = 0; i < 14; i++) k.box('planks', Math.sin(i * 2.4) * 0.8, 0.012, 0.75 + Math.cos(i * 1.7) * 0.42, 0.09, 0.012, 0.035, [2.3, 1.95, 1.4]);
  },
  plank(k) { for (const x of [-0.5, 0.5]) k.box('timber', x, 0.05, 0.5, 0.09, 0.1, 0.42, ASH); for (const z of [0.4, 0.58]) k.box('planks', 0, 0.12, z, 1.5, 0.04, 0.165, [2.0, 1.7, 1.25]); },
  handbell(k) { k.cyl('timber', 0, -0.06, 0, 0.016, 0.014, 0.17, 7, [0.6, 0.42, 0.3]); k.cyl('iron', 0, 0.11, 0, 0.028, 0.05, 0.05, 12, [3.2, 2.3, 0.9], false); k.cyl('iron', 0, 0.16, 0, 0.05, 0.085, 0.09, 12, [3.2, 2.3, 0.9], false); k.cyl('iron', 0, 0.25, 0, 0.085, 0.092, 0.012, 12, [3.4, 2.5, 1.0], false); },
  platform(k) { // two shipping crates pushed together, for standing on
    for (const x of [-0.36, 0.36]) { k.box('planks', x, 0.2, 0, 0.7, 0.4, 0.86, [1.35, 1.1, 0.85]); for (const z of [-0.44, 0.44]) for (const e of [-0.29, 0.29]) k.box('timber', x + e, 0.2, z, 0.08, 0.42, 0.03, ASH); k.box('timber', x, 0.42, 0, 0.72, 0.03, 0.9, ASH); }
  },
  stool(k) { k.cyl('timber', 0, 0.38, 0, 0.2, 0.2, 0.05, 12, ASH); for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; k.beam('timber', [Math.cos(a) * 0.12, 0.39, Math.sin(a) * 0.12], [Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2], 0.035, ASH); } },
  drum(k) { // hide laced over a hollowed trunk
    k.cyl('timber', 0, 0, 0, 0.19, 0.24, 0.46, 14, [0.95, 0.6, 0.4], false); k.cyl('cloth', 0, 0.455, 0, 0.245, 0.24, 0.025, 14, [1.7, 1.5, 1.15]); k.cyl('thatch', 0, 0.38, 0, 0.246, 0.246, 0.02, 14, TWINE, false);
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, b = a + 0.32; k.beam('thatch', [Math.cos(a) * 0.243, 0.45, Math.sin(a) * 0.243], [Math.cos(b) * 0.2, 0.08, Math.sin(b) * 0.2], 0.008, TWINE); }
  },
  cittern(k) { // held across the body, neck up and to the player's left; the sound-hole is the origin
    const C = Math.cos(0.42), D = Math.sin(0.42), P = (u, v, w) => [u * C - v * D, u * D + v * C, w], N = 18, W = (i) => { const a = i / N * Math.PI * 2; return [Math.cos(a) * 0.17 - 0.02, Math.sin(a) * 0.125 * (1 - Math.cos(a) * 0.22)]; };
    for (let i = 0; i < N; i++) { const [a, b] = W(i), [c, d] = W(i + 1); k.poly('timber', [P(0, 0, 0.045), P(a, b, 0.045), P(c, d, 0.045)], [0, 0, 1], [2.4, 1.7, 0.95]); k.poly('timber', [P(a, b, 0.045), P(a, b, -0.03), P(c, d, -0.03), P(c, d, 0.045)], [Math.cos(i / N * 6.28), Math.sin(i / N * 6.28), 0], [0.9, 0.5, 0.3]); k.poly('timber', [P(0, 0, -0.03), P(c, d, -0.03), P(a, b, -0.03)], [0, 0, -1], [0.8, 0.45, 0.28]); }
    k.beam('timber', P(0.12, 0, 0.035), P(0.56, 0, 0.035), 0.04, [0.6, 0.38, 0.24]); k.beam('timber', P(0.54, 0, 0.03), P(0.68, 0, 0.0), 0.055, [0.5, 0.3, 0.2]);
    for (let i = -1; i <= 1; i++) k.beam('iron', P(-0.12, i * 0.011, 0.055), P(0.56, i * 0.011, 0.06), 0.003, STEEL);
  },
  track(k) { // four lanes of plank on the ground, rails between, a chalk line at each end
    k.box('planks', 0, 0.02, 0, 4.1, 0.04, 1.56, [1.5, 1.25, 0.95]); for (let i = 0; i <= 4; i++) k.box('timber', 0, 0.075, (i - 2) * 0.36, 4.1, 0.09, 0.03, ASH); for (const x of [-1.7, 1.7]) k.box('plaster', x, 0.043, 0, 0.05, 0.008, 1.44, [0.9, 0.9, 0.85]);
    for (const x of [-2.05, 2.05]) k.box('timber', x, 0.075, 0, 0.04, 0.12, 1.5, ASH);
  },
  net(k) { // heaped at the near edge, spread at the far one, corks along one side; lies on the ground
    const N = 18, M = 11, P = (i, j) => { const u = i / N - 0.5, v = j / M; return [u * (1.15 + 0.5 * v), 0.03 + 0.2 * (1 - v) ** 2 * (0.75 + 0.25 * Math.sin(i * 2.1)) + 0.025 * Math.sin(i * 1.7 + j * 2.3) ** 2, 0.18 + v * 0.95 + 0.05 * Math.sin(i * 1.3)]; };
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { if (j < M) k.beam('thatch', P(i, j), P(i, j + 1), 0.007, TWINE); if (i < N) k.beam('thatch', P(i, j), P(i + 1, j), 0.007, TWINE); }
    for (let i = 0; i <= N; i += 2) { const p = P(i, M); k.cyl('timber', p[0], p[1] - 0.02, p[2] + 0.03, 0.03, 0.03, 0.06, 7, CORK); }
  },
};
export const TOOLS = Object.keys(MAKE), HILT = new Set(['hatchet', 'hammer']);
/** The parts of a tool as { data, mat }, like any other prop. */
export function toolParts(id, scene) {
  const k = new Kit().place(0, 0, 0); MAKE[id](k);
  return [...k.parts].filter(([, g]) => g.i.length).map(([slot, g]) => {
    const lay = (a) => { if (HILT.has(id)) for (let i = 0; i < a.length; i += 3) { const [x, y, z] = [a[i], a[i + 1], a[i + 2]]; a[i] = z; a[i + 1] = x; a[i + 2] = y; } return a; }; // edge along x, haft along z
    const d = new VertexData(); d.positions = lay(g.p); d.normals = lay(g.n); d.uvs = g.uv; d.colors = g.c; d.indices = g.i; return { data: d, mat: surfaceMaterial(scene, slot) };
  });
}

/** Which tool somebody has in hand: by trade, by where he stands and by what he is doing there. */
export function toolFor(role, spot, state, walking = false) {
  if (role === 'salter') return spot?.type === 'home' ? null : 'rake';
  if (walking) return null;
  if (state === 'workChop') return role === 'blacksmith' ? 'hammer' : 'hatchet';
  return state === 'workFix' && spot?.type === 'yard' ? 'hammer' : null;
}
/** What lies in front of a working place whether or not anyone is at it. */
export function pieceFor(spot, role) {
  if (spot.type === 'yard') return spot.state === 'workChop' ? 'trestle' : 'plank';
  return spot.state === 'workFix' && (role === 'fisher' || role === 'keeper') ? 'net' : null;
}
