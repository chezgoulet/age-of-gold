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
