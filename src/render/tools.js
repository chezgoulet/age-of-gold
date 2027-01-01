// What working hands hold: hatchet, hammer, rake, and a net across the knees.
// Drawn upright with the edge toward +z; HILT turns a hand tool to lie in the grip as weapons do.
import { VertexData } from '@babylonjs/core';
import { Kit, surfaceMaterial } from './architecture.js';
import { sack } from './waterfront.js';
import { HANDLE } from './poses.js';

const ASH = [1.5, 1.28, 1.0], STEEL = [2.2, 2.2, 2.3], TWINE = [0.62, 0.52, 0.38], CORK = [1.7, 1.2, 0.75];
const FISH = [[0.17, 0.19, 0.21], [0.3, 0.085, 0.06], [0.13, 0.15, 0.1]], WICKER = [0.72, 0.58, 0.38], TAR = [0.62, 0.5, 0.4];
/** A fish on its side, nose along `a`: round in the body, dark along the back and pale beneath. */
function fish(k, x, y, z, a, L, tint) {
  const c = Math.cos(a), s = Math.sin(a), at = (u, v, h) => [x + (u * s + v * c) * L, y + h * L, z + (u * c - v * s) * L], g = k.part('cloth'), base = g.p.length / 3, R = 10;
  const W = [[-0.5, 0.022], [-0.42, 0.03], [-0.28, 0.07], [-0.1, 0.12], [0.08, 0.14], [0.24, 0.125], [0.36, 0.09], [0.45, 0.045], [0.49, 0.008]], T = (w) => 0.012 + w * 0.42;
  W.forEach(([u, w], q) => {
    const slope = (W[Math.min(8, q + 1)][1] - W[Math.max(0, q - 1)][1]) / (W[Math.min(8, q + 1)][0] - W[Math.max(0, q - 1)][0]);
    for (let r = 0; r <= R; r++) {
      const t = r / R * 6.2832, v = Math.cos(t), h = Math.sin(t), nv = v * T(w), nh = h * w, nl = Math.hypot(nv, nh, slope * w) || 1, back = 0.55 + 1.5 * Math.max(0, 0.5 - v * 0.55) ** 1.3, gill = q === 6 && h > 0 ? 0.6 : 1;
      g.p.push(...at(u, v * w, T(0.14) * 0.9 + h * T(w))); g.n.push((nv * c - slope * w * s) / nl, nh / nl, (-nv * s - slope * w * c) / nl); g.uv.push(u * 0.6, r / R * 0.3); g.c.push(tint[0] * back * gill, tint[1] * back * gill, tint[2] * back * gill, 1);
      if (q && r < R) { const n = base + q * (R + 1) + r, m = R + 1; g.i.push(n, n - m, n + 1, n + 1, n - m, n - m + 1); }
    }
  });
  const fin = tint.map((t) => t * 0.6), up = [0, 1, 0]; for (const e of [-1, 1]) k.poly('cloth', [at(-0.48, 0, 0.06), at(-0.68, e * 0.13, 0.04), at(-0.7, e * 0.09, 0.04), at(-0.6, 0, 0.055)], up, fin);
  k.poly('cloth', [at(0.16, 0.12, 0.06), at(0.0, 0.19, 0.055), at(-0.16, 0.16, 0.05), at(-0.14, 0.09, 0.06)], up, fin); k.box('iron', ...(() => { const e = at(0.39, 0.02, T(0.14) * 0.9 + T(0.075)); return e; })(), 0.022 * L, 0.012 * L, 0.022 * L, [0.05, 0.05, 0.05]);
}
/** A cloth thrown over things: `at(u, v)` gives the point, u across and v along, both 0 to 1. Seen from either side. */
function throwOver(k, N, M, at, tint, thick = 0.012) {
  const g = k.part('cloth'), P = (i, j) => at(i / N, j / M), sub = (a, b) => a.map((v, q) => v - b[q]);
  for (const side of [1, -1]) {
    const base = g.p.length / 3;
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
      const p = P(i, j), a = sub(P(Math.min(N, i + 1), j), P(Math.max(0, i - 1), j)), b = sub(P(i, Math.min(M, j + 1)), P(i, Math.max(0, j - 1))), n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...n) || 1, m = n.map((v) => v / l * side), s = side < 0 ? 0.45 : 0.9 + 0.14 * Math.sin(i * 2.3 + j * 1.7);
      g.p.push(...p.map((v, q) => v + m[q] * thick / 2)); g.n.push(...m); g.uv.push(i / N * 0.8, j / M * 0.8); g.c.push(...tint.map((v) => v * s), 1);
      if (i < N && j < M) { const o = base + j * (N + 1) + i, q = o + N + 1; g.i.push(...(side < 0 ? [o, q, o + 1, o + 1, q, q + 1] : [o, o + 1, q, o + 1, q + 1, q])); }
    }
  }
}
const SACKING = [0.17, 0.125, 0.075];
const MAKE = {
  oversack(k) { // an old sack held up by its corners, hanging down behind; the hands are at the origin, a forearm apart
    const way = [[0.12, 0.015], [0.03, 0.06], [-0.09, 0.07], [-0.2, 0.03], [-0.28, -0.08], [-0.32, -0.22], [-0.335, -0.37]];
    throwOver(k, 10, 6, (u, v) => { const [z, y] = way[Math.round(v * 6)], x = (u - 0.5) * 2, e = Math.abs(x); return [x * (0.3 - 0.06 * v), y - 0.1 * e ** 3 - 0.035 * (1 - x * x) * (1 - v) + 0.014 * Math.sin(u * 14 + v * 6), z + 0.03 * Math.sin(u * 11) * v]; }, SACKING);
  },
  cowl(k) { // a sack with one corner pushed into the other, worn as a hood; the origin is the head bone
    throwOver(k, 14, 8, (u, v) => { // u round from cheek to cheek by the back, v from the crown down to the shoulders
      const a = (u - 0.5) * 2 * 2.05, low = Math.max(0, v - 0.5) * 2, r = v < 0.5 ? Math.sin(v * Math.PI) * 0.118 : 0.118 + low ** 1.7 * 0.075, y = v < 0.5 ? 0.1 + 0.125 * Math.cos(v * Math.PI) : 0.1 - low * 0.3, s = Math.sin(a), c = Math.cos(a), f = 1 + low * 0.08 * Math.sin(u * 22);
      return [s * r * f * (1 + low * 0.12), y, -c * r * 1.18 * f + 0.015 + low * 0.03 * Math.abs(u - 0.5) * 2];
    }, SACKING.map((q) => q * 0.85));
  },
  rod(k) { let a = [0, 0, -0.45]; for (let i = 1; i <= 9; i++) { const u = i / 9, b = [0, -0.16 * u ** 3, -0.45 + 3.6 * u]; k.beam('timber', a, b, 0.032 - 0.024 * u, [1.35, 1.1, 0.72]); a = b; } },
  line(k) { k.beam('thatch', [0, 0, 0], [0, -1, 0], 0.006, [0.8, 0.8, 0.75]); }, // one metre; stretched to reach the water
  creel(k) { // a catch in a wicker basket
    k.cyl('thatch', 0, 0, 0, 0.2, 0.29, 0.26, 14, WICKER, false); for (const y of [0.02, 0.13, 0.25]) k.cyl('thatch', 0, y, 0, 0.215 + y * 0.32, 0.225 + y * 0.32, 0.035, 14, [0.55, 0.42, 0.27], false);
    k.cyl('thatch', 0, 0.12, 0, 0.235, 0.235, 0.05, 14, [0.3, 0.24, 0.16]); for (let i = 0; i < 7; i++) fish(k, Math.sin(i * 2.4) * 0.09, 0.17 + i * 0.012, Math.cos(i * 2.4) * 0.09, i * 1.9, 0.34, FISH[i % 3]);
  },
  fishtable(k) { // boards on trestles, the catch in rows
    for (const x of [-0.62, 0.62]) for (const e of [-1, 1]) k.beam('timber', [x, 0, e * 0.34], [x, 0.8, e * 0.12], 0.06, ASH);
    for (let i = 0; i < 4; i++) k.box('planks', 0, 0.82, -0.31 + i * 0.205, 1.7, 0.035, 0.195, [1.2, 1.05, 0.85]);
    for (let i = 0; i < 8; i++) for (const q of [0, 1]) fish(k, -0.68 + i * 0.19, 0.84, -0.17 + q * 0.36, 0.12 * Math.sin(i * 3 + q), 0.36 + 0.05 * Math.sin(i * 5), FISH[q ? (i > 3 ? 1 : 0) : (i > 5 ? 2 : 0)]);
    k.box('iron', 0.78, 0.86, 0.02, 0.05, 0.004, 0.2, STEEL);
  },
  pots(k) { // cane fish traps, stacked, with a coil of rope
    const pot = (x, y, z) => { for (let i = 0; i <= 5; i++) { const u = -0.4 + i * 0.16, A = []; for (let j = 0; j <= 6; j++) { const t = j / 6 * Math.PI; A.push([x + Math.cos(t) * 0.27, y + Math.sin(t) * 0.36, z + u]); } for (let j = 0; j < 6; j++) k.beam('thatch', A[j], A[j + 1], 0.02, WICKER); if (i < 5) for (let j = 0; j <= 6; j++) k.beam('thatch', A[j], [A[j][0], A[j][1], z + u + 0.16], 0.012, WICKER); } k.box('planks', x, y + 0.01, z, 0.58, 0.03, 0.86, TAR); };
    pot(-0.32, 0, 0); pot(0.32, 0, 0.05); pot(0, 0.37, 0.02); for (let r = 0; r < 4; r++) k.cyl('thatch', 0.1, r * 0.05, 0.75, 0.24, 0.24, 0.05, 14, [0.75, 0.62, 0.42]);
  },
  stack(k) { // cargo off a ship: cases, one on another, corded
    const box = (x, y, z, w, h, d, t) => { k.box('planks', x, y + h / 2, z, w, h, d, t); for (const e of [-1, 1]) { k.box('timber', x + e * w * 0.42, y + h / 2, z, 0.07, h + 0.03, d + 0.03, TAR); k.box('timber', x, y + (e > 0 ? h - 0.04 : 0.04), z, w + 0.03, 0.08, d + 0.03, TAR); } };
    box(-0.28, 0, 0, 0.72, 0.5, 0.6, [1.3, 1.1, 0.85]); box(0.46, 0, 0.06, 0.6, 0.44, 0.56, [1.05, 0.9, 0.7]); box(-0.2, 0.52, 0.02, 0.6, 0.42, 0.52, [1.45, 1.25, 0.95]);
  },
  ledger(k) { k.box('painted', 0, 0, 0, 0.045, 0.32, 0.23, [0.3, 0.12, 0.08]); k.box('cloth', 0, 0, 0.004, 0.034, 0.305, 0.226, [0.3, 0.27, 0.2]); },
  oar(k) { k.beam('timber', [0, 0, -0.12], [0, 0, 2.25], 0.05, [1.5, 1.3, 1.0]); k.box('planks', 0, 0, 2.55, 0.15, 0.025, 0.75, [1.35, 1.2, 0.95]); }, // handle at the origin
  paddle(k) { k.beam('timber', [0, 0, 0], [0, 0, 1.0], 0.036, [1.2, 0.9, 0.62]); k.beam('timber', [-0.07, 0, 0], [0.07, 0, 0], 0.035, [1.2, 0.9, 0.62]); for (const [z, w, d] of [[1.08, 0.12, 0.18], [1.28, 0.2, 0.26], [1.5, 0.13, 0.2]]) k.box('planks', 0, 0, z, w, 0.022, d, [1.1, 0.85, 0.6]); },
  handcart(k) { // origin at the feet of whoever pushes
    for (const e of [-1, 1]) { k.beam('timber', [e * HANDLE[0], HANDLE[1], HANDLE[2] - 0.08], [e * 0.33, 0.6, 1.2], 0.055, ASH); k.beam('timber', [e * 0.33, 0.6, 1.15], [e * 0.33, 0.58, 2.3], 0.07, ASH); k.beam('timber', [e * 0.33, 0.58, 1.1], [e * 0.33, 0.05, 1.02], 0.055, ASH); k.beam('timber', [e * 0.42, 0.58, 1.12], [e * 0.42, 0.92, 1.1], 0.045, ASH); k.beam('timber', [e * 0.42, 0.58, 2.28], [e * 0.42, 0.92, 2.32], 0.045, ASH); k.box('planks', e * 0.44, 0.78, 1.7, 0.03, 0.22, 1.26, [1.2, 1.0, 0.8]); }
    for (let i = 0; i < 6; i++) k.box('planks', 0, 0.63, 1.17 + i * 0.21, 0.88, 0.035, 0.2, [1.25, 1.05, 0.82]); k.box('planks', 0, 0.78, 2.33, 0.86, 0.24, 0.03, [1.2, 1.0, 0.8]); k.beam('iron', [-0.6, 0.43, 1.62], [0.6, 0.43, 1.62], 0.04, [1, 1, 1]);
  },
  cartwheel(k) { // turns about x
    const R = 0.42; for (let i = 0; i < 18; i++) { const a = i / 18 * 6.2832, b = (i + 1) / 18 * 6.2832; k.beam('timber', [0, Math.sin(a) * R, Math.cos(a) * R], [0, Math.sin(b) * R, Math.cos(b) * R], 0.06, ASH); } for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832; k.beam('timber', [0, 0, 0], [0, Math.sin(a) * R, Math.cos(a) * R], 0.04, ASH); } k.box('timber', 0, 0, 0, 0.13, 0.13, 0.13, TAR);
  },
  cartload(k) { for (const [x, y, z, a, t] of [[-0.24, 0, 1.45, 0.08, 1], [0.24, 0, 1.4, -0.06, 1.12], [-0.22, 0, 1.98, 0.1, 0.9], [0.24, 0, 1.95, -0.1, 1.05], [0.0, 0.26, 1.5, 0.05, 1.08], [0.02, 0.26, 1.95, -0.12, 0.95]]) sack(k, x, 0.63 + y, z - 0.3, 0.8, [0.22 * t, 0.155 * t, 0.085 * t], a + Math.PI / 2); },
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
  if (spot.piece) return null; // set down once by whoever planned it
  if (spot.type === 'yard') return spot.state === 'workChop' ? 'trestle' : 'plank';
  return spot.state === 'workFix' && (role === 'fisher' || role === 'keeper') ? 'net' : null;
}
