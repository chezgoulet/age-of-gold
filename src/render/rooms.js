// The rooms behind the doors: tavern, governor's study, merchant's store,
// shipwright's loft, church, gaol and the great house of a native town. Each is
// built when its door is opened, lit by its own fire and windows, lived in by
// its own people, and gone again when the captain steps back into the street.
// Local frame: the camera stands by the -z wall looking towards +z.
import { strangers } from '../sim/settlements.js';
import { NATION_UNIFORMS, reformed } from '../sim/towns.js';
import { Vector3, Matrix, Quaternion, TransformNode, PointLight, Color3, MeshBuilder, StandardMaterial, DynamicTexture, Texture } from '@babylonjs/core';
import { RNG } from '../core/rng.js';
import { Kit } from './architecture.js';
import { createCharacter } from './character.js';
import { Crowd, peopleReady, wardrobeDye, governorLook, parsonLook, daughterLook, personFor, hashSeed } from './people.js';
import { PropField, propsReady } from './dressing.js';
import { createFlag } from './flags.js';
import { gallery, canvasUrl } from './gallery.js';
import { Held } from './townlife.js';
import { Arms } from './fieldops.js';

const TAU = Math.PI * 2, AT = new Vector3(-4000, 170, 3600);
const OAK = [0.62, 0.45, 0.31], DARK = [0.36, 0.25, 0.17], PALE = [1.05, 0.86, 0.64], WHITEWASH = [0.78, 0.71, 0.58], STONE = [0.72, 0.68, 0.62], IVORY = [1.05, 0.98, 0.86], RED = [0.34, 0.05, 0.05], LINEN = [0.82, 0.76, 0.64];
const mul = (c, k) => c.map((v) => v * k);

// ---- Shell ----
// `gaps` are openings per wall: { q: 0 far | 1 right | 2 near | 3 left, u, y, w, h, kind }.
function shell(k, { W, D, H, floor = 'planks', floorTint = OAK, wall = 'plaster', wallTint = WHITEWASH, wainscot = null, beams = 5, ceiling = DARK, gaps = [], pitched = false }) {
  const hw = W / 2, hd = D / 2; k.place(0, 0, 0);
  if (floor === 'planks') for (let i = 0; i < Math.round(W / 0.26); i++) { const x = -hw + (i + 0.5) * 0.26, v = 0.82 + ((i * 7919) % 13) / 40; k.box('planks', x, -0.05, 0, 0.25, 0.1, D, mul(floorTint, v)); }
  else k.poly(floor, [[-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd]], [0, 1, 0], floorTint);
  k.poly('planks', [[-hw - 0.2, -0.09, -hd - 0.2], [hw + 0.2, -0.09, -hd - 0.2], [hw + 0.2, -0.09, hd + 0.2], [-hw - 0.2, -0.09, hd + 0.2]], [0, 1, 0], [0.05, 0.035, 0.025]); // the dark below the boards
  // Wall frames: u runs along the wall, z out into the room.
  for (const [q, x, z, L, turn] of [[0, 0, hd, W, 2], [1, hw, 0, D, 3], [2, 0, -hd, W, 0], [3, -hw, 0, D, 1]]) {
    k.place(x, 0, z, turn); const mine = gaps.filter((g) => g.q === q), n = [0, 0, 1], h = L / 2, xs = [-h, h, ...mine.flatMap((g) => [g.u - g.w / 2, g.u + g.w / 2])].sort((a, b) => a - b), ys = [0, 1, H, ...mine.flatMap((g) => [g.y, g.y + g.h])].sort((a, b) => a - b);
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
      const mx = (xs[i] + xs[i + 1]) / 2, my = (ys[j] + ys[j + 1]) / 2; if (xs[i + 1] - xs[i] < 1e-3 || ys[j + 1] - ys[j] < 1e-3 || mine.some((g) => Math.abs(mx - g.u) < g.w / 2 && my > g.y && my < g.y + g.h)) continue;
      const ao = (y) => 0.6 + 0.4 * Math.min(1, y / 0.8, Math.max(0.2, (H - y) / 0.7)); k.poly(wall, [[xs[i], ys[j], 0], [xs[i + 1], ys[j], 0], [xs[i + 1], ys[j + 1], 0], [xs[i], ys[j + 1], 0]], n, wallTint, { ao: [ao(ys[j]), ao(ys[j]), ao(ys[j + 1]), ao(ys[j + 1])] });
    }
    for (const g of mine) { // reveals, a heavy frame, and bars or panes
      const a = g.u - g.w / 2, b = g.u + g.w / 2, y0 = g.y, y1 = g.y + g.h, T = -0.32;
      k.poly(wall, [[a, y0, 0], [a, y1, 0], [a, y1, T], [a, y0, T]], [1, 0, 0], wallTint); k.poly(wall, [[b, y0, 0], [b, y1, 0], [b, y1, T], [b, y0, T]], [-1, 0, 0], wallTint); k.poly(wall, [[a, y1, 0], [b, y1, 0], [b, y1, T], [a, y1, T]], [0, -1, 0], wallTint); k.poly(wall, [[a, y0, 0], [b, y0, 0], [b, y0, T], [a, y0, T]], [0, 1, 0], mul(wallTint, 1.1));
      k.box('timber', g.u, y1 + 0.07, 0.03, g.w + 0.3, 0.16, 0.08, DARK); for (const e of [a - 0.06, b + 0.06]) k.box('timber', e, (y0 + y1) / 2, 0.03, 0.12, g.h, 0.07, DARK); if (y0 > 0.1) k.box('timber', g.u, y0 - 0.05, 0.08, g.w + 0.36, 0.09, 0.2, OAK);
      const c = g.kind === 'bars' ? 6 : 3, r = g.kind === 'bars' ? 2 : Math.max(3, Math.round(g.h / 0.45)), slot = g.kind === 'bars' ? 'iron' : 'timber', t = g.kind === 'bars' ? 0.04 : 0.05;
      if (g.kind !== 'door') { for (let i = 1; i < c; i++) k.box(slot, a + g.w * i / c, (y0 + y1) / 2, -0.2, t, g.h, t, DARK); for (let i = 1; i < r; i++) k.box(slot, g.u, y0 + g.h * i / r, -0.2, g.w, t, t, DARK); }
    }
    if (wainscot) { k.box('planks', 0, 0.55, 0.025, L, 1.1, 0.05, wainscot, 'b'); k.box('timber', 0, 1.13, 0.06, L, 0.08, 0.12, mul(wainscot, 1.2)); for (let i = 0; i <= Math.round(L / 0.9); i++) k.box('timber', -h + i * L / Math.round(L / 0.9), 0.56, 0.06, 0.08, 1.0, 0.03, mul(wainscot, 1.15)); }
    k.box('timber', 0, 0.09, 0.03, L, 0.18, 0.06, DARK);
  }
  k.place(0, 0, 0);
  if (pitched) { const ridge = H + W * 0.3; for (const s of [-1, 1]) k.poly('planks', [[s * hw, H, -hd], [0, ridge, -hd], [0, ridge, hd], [s * hw, H, hd]], [-s, -1, 0], ceiling); for (const z of [-hd, hd]) k.poly(wall, [[-hw, H, z], [hw, H, z], [0, ridge, z]], [0, 0, -Math.sign(z)], mul(wallTint, 0.7)); for (let i = 0; i <= beams; i++) { const z = -hd + 0.2 + i * (D - 0.4) / beams; k.beam('timber', [-hw, H, z], [hw, H, z], 0.24, DARK); for (const s of [-1, 1]) { k.beam('timber', [s * hw, H, z], [0, ridge, z], 0.2, DARK); k.beam('timber', [s * hw * 0.5, H, z], [0, ridge - 0.3, z], 0.13, DARK); } } } else {
    k.poly('planks', [[-hw, H, -hd], [hw, H, -hd], [hw, H, hd], [-hw, H, hd]], [0, -1, 0], ceiling);
    for (let i = 0; i < beams; i++) k.box('timber', -hw + (i + 0.5) * W / beams, H - 0.13, 0, 0.22, 0.26, D, DARK, 't'); k.box('timber', 0, H - 0.34, 0.4, W, 0.28, 0.28, DARK);
  }
}

// ---- Furniture ----
// Anything turned on a wheel or a lathe: [radius, height] from the foot up. `off(y)` leans each ring aside, `wob` creases it like cloth.
function turned(k, slot, x, y, z, prof, tint, { sides = 16, off = () => [0, 0], wob = 0, folds = 5 } = {}) {
  const R = (a) => 1 + wob * Math.sin(a * folds + x * 9 + z * 5), P = (i, a) => { const [rr, h] = prof[i], [ox, oz] = off(h); return [x + ox + Math.cos(a) * rr * R(a), y + h, z + oz + Math.sin(a) * rr * R(a)]; };
  const slope = prof.map((_, i) => { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)], dy = b[1] - a[1], dr = b[0] - a[0], l = Math.hypot(dy, dr) || 1; return [dy / l, -dr / l]; });
  const N = (i, a) => [Math.cos(a) * slope[i][0], slope[i][1], Math.sin(a) * slope[i][0]];
  for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < sides; j++) { const a = j / sides * TAU, b = (j + 1) / sides * TAU, m = N(i, (a + b) / 2), t = typeof tint === 'function' ? tint(prof[i][1]) : tint; k.poly(slot, [P(i, a), P(i, b), P(i + 1, b), P(i + 1, a)], m, t, { round: [N(i, a), N(i, b), N(i + 1, b), N(i + 1, a)] }); }
}
// A length of cloth wound flat on its board, the loose end hanging a finger's breadth over the front.
function bolt(k, x, y, z, tint, w = 0.4, h = 0.075, d = 0.28) {
  const n = 5, side = []; for (const s of [1, -1]) for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + i / n * Math.PI; side.push([s * (d / 2 - h / 2 + Math.cos(a) * h / 2), s * Math.sin(a) * h / 2, s * Math.cos(a), s * Math.sin(a)]); }
  side.forEach((p, i) => { const q = side[(i + 1) % side.length]; k.poly('cloth', [[x - w / 2, y + p[1], z + p[0]], [x + w / 2, y + p[1], z + p[0]], [x + w / 2, y + q[1], z + q[0]], [x - w / 2, y + q[1], z + q[0]]], [0, (p[3] + q[3]) / 2, (p[2] + q[2]) / 2], tint, { round: [[0, p[3], p[2]], [0, p[3], p[2]], [0, q[3], q[2]], [0, q[3], q[2]]] }); });
  for (const e of [-1, 1]) for (let ring = 0; ring < 3; ring++) { const g = 1 - ring * 0.3, X = x + e * (w / 2 + ring * 0.001); side.forEach((p, i) => { const q = side[(i + 1) % side.length]; k.poly('cloth', [[X, y, z], [X, y + p[1] * g, z + p[0] * (0.7 + g * 0.3)], [X, y + q[1] * g, z + q[0] * (0.7 + g * 0.3)]], [e, 0, 0], mul(tint, ring % 2 ? 0.5 : 0.85)); }); }
  k.box('cloth', x + w * 0.12, y - h * 0.2, z - d / 2 - 0.004, w * 0.5, h * 0.9, 0.006, mul(tint, 1.15));
}
const JAR = [[0.05, 0], [0.062, 0.02], [0.05, 0.045], [0.056, 0.12], [0.05, 0.19], [0.064, 0.215], [0.044, 0.235], [0.05, 0.25]], LOAF = [[0.085, 0], [0.088, 0.02], [0.07, 0.13], [0.046, 0.25], [0.026, 0.3], [0.004, 0.315]];
const table = (k, x, z, w, d, tint = OAK, y = 0.76) => { k.place(x, 0, z); for (let i = 0; i < 4; i++) k.box('planks', 0, y - 0.03, -d / 2 + (i + 0.5) * d / 4, w, 0.06, d / 4 - 0.01, mul(tint, 0.9 + (i % 3) * 0.1)); for (const e of [-1, 1]) for (const f of [-1, 1]) k.box('timber', e * (w / 2 - 0.12), (y - 0.06) / 2, f * (d / 2 - 0.1), 0.09, y - 0.06, 0.09, mul(tint, 0.7)); for (const e of [-1, 1]) k.box('timber', e * (w / 2 - 0.12), 0.16, 0, 0.05, 0.07, d - 0.2, mul(tint, 0.7)); k.place(0, 0, 0); };
const candle = (k, x, y, z, stick = true) => { if (stick) { k.cyl('gilt', x, y, z, 0.06, 0.05, 0.025, 8); k.cyl('gilt', x, y + 0.02, z, 0.018, 0.022, 0.1, 6); y += 0.11; } k.cyl('cloth', x, y, z, 0.017, 0.016, 0.15, 6, [0.95, 0.9, 0.74]); k.cyl('flame', x, y + 0.16, z, 0.016, 0.002, 0.07, 6); return [x, y + 0.2, z]; };
const mug = (k, x, y, z, t = [0.5, 0.36, 0.24]) => { k.cyl('timber', x, y, z, 0.045, 0.04, 0.12, 8, t); k.cyl('iron', x, y + 0.03, z, 0.047, 0.047, 0.012, 8); };
const sack = (k, x, y, z, s = 1, yaw = 0, tint = [0.62, 0.5, 0.33]) => { turned(k, 'cloth', x, y, z, [[0.25, 0], [0.31, 0.05], [0.335, 0.17], [0.325, 0.3], [0.28, 0.42], [0.18, 0.52], [0.075, 0.585], [0.055, 0.61], [0.085, 0.65], [0.12, 0.7], [0.02, 0.69]].map((q) => [q[0] * s, q[1] * s]), (h) => mul(tint, h > 0.57 * s && h < 0.62 * s ? 0.45 : 0.72 + 0.4 * h), { sides: 22, wob: 0.035, folds: 4 + (yaw & 1), off: (h) => [Math.sin(yaw * 2 + 1) * h * 0.07, Math.cos(yaw * 2 + 1) * h * 0.07] }); };
const books = (k, x, y, z, w, rng, q = 0) => { k.place(x, y, z, q); let u = -w / 2; while (u < w / 2 - 0.05) { const b = 0.03 + rng.next() * 0.035, h = 0.2 + rng.next() * 0.1; k.box('cloth', u + b / 2, h / 2, 0, b * 0.94, h, 0.17, rng.pick([[0.2, 0.07, 0.04], [0.09, 0.12, 0.07], [0.28, 0.19, 0.1], [0.07, 0.08, 0.13], [0.35, 0.27, 0.17]])); k.box('gilt', u + b / 2, h * 0.72, 0.087, b * 0.8, 0.012, 0.003); u += b; } k.place(0, 0, 0); };
const chair = (k, x, z, yaw, tint = OAK) => { const c = Math.cos(yaw), s = Math.sin(yaw), P = (a, y, b) => [x + a * c + b * s, y, z - a * s + b * c]; for (const [a, b] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) k.beam('timber', P(a, 0, b), P(a, b < 0 ? 1.08 : 0.44, b), 0.05, tint); k.poly('planks', [P(-0.23, 0.46, -0.22), P(0.23, 0.46, -0.22), P(0.23, 0.46, 0.23), P(-0.23, 0.46, 0.23)], [0, 1, 0], mul(tint, 1.2)); for (const y of [0.62, 0.8, 0.98]) k.beam('timber', P(-0.2, y, -0.2), P(0.2, y, -0.2), 0.06, tint); };
function globe(k, x, y, z, r) { for (const a of [0, 2.1, 4.2]) k.beam('timber', [x + Math.cos(a) * r, y, z + Math.sin(a) * r], [x + Math.cos(a) * r * 0.85, y + 0.62, z + Math.sin(a) * r * 0.85], 0.045, OAK); const c = y + 0.62 + r * 0.55, N = 14, M = 9, P = (i, j) => { const a = i / N * TAU, b = j / M * Math.PI; return [x + Math.sin(b) * Math.cos(a) * r, c + Math.cos(b) * r, z + Math.sin(b) * Math.sin(a) * r]; }; for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const p = P(i + 0.5, j + 0.5), land = Math.sin(i * 1.7 + j * 0.9) + Math.sin(j * 2.3 + i * 0.4) > 0.55; k.poly('plaster', [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], [(p[0] - x) / r, (p[1] - c) / r, (p[2] - z) / r], land ? [0.5, 0.36, 0.16] : [0.3, 0.36, 0.34]); } for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, b = (i + 1) / 24 * TAU; k.beam('gilt', [x + Math.cos(a) * r * 1.08, c, z + Math.sin(a) * r * 1.08], [x + Math.cos(b) * r * 1.08, c, z + Math.sin(b) * r * 1.08], 0.03); } }
function hearth(k, x, z, q) { // stone fireplace against a wall; returns the fire's local point
  k.place(x, 0, z, q); for (const e of [-1, 1]) k.box('rubble', e * 0.95, 0.75, 0.3, 0.5, 1.5, 0.6, STONE); k.box('rubble', 0, 1.72, 0.3, 2.4, 0.5, 0.6, STONE); k.box('timber', 0, 2.02, 0.36, 2.7, 0.14, 0.76, DARK); k.box('rubble', 0, 2.75, 0.2, 1.7, 1.4, 0.4, mul(STONE, 0.9)); k.box('rubble', 0, 0.06, 0.55, 2.4, 0.12, 1.1, mul(STONE, 0.8)); k.poly('rubble', [[-0.7, 0.1, 0.02], [0.7, 0.1, 0.02], [0.7, 1.5, 0.02], [-0.7, 1.5, 0.02]], [0, 0, 1], [0.06, 0.05, 0.045]);
  for (const [a, b] of [[[-0.42, 0.2, 0.2], [0.4, 0.26, 0.36]], [[-0.38, 0.22, 0.42], [0.42, 0.2, 0.2]], [[-0.25, 0.34, 0.3], [0.3, 0.33, 0.32]]]) k.beam('timber', a, b, 0.13, [0.2, 0.13, 0.09]); for (let i = 0; i < 6; i++) k.box('flame', -0.28 + i * 0.11, 0.17, 0.32 + (i % 2) * 0.05, 0.07, 0.04, 0.06);
  k.beam('iron', [-0.62, 1.25, 0.3], [0.62, 1.25, 0.3], 0.03); k.beam('iron', [0.18, 1.25, 0.3], [0.18, 0.95, 0.3], 0.015); k.cyl('iron', 0.18, 0.62, 0.3, 0.13, 0.19, 0.3, 12); candle(k, -0.9, 2.09, 0.5); candle(k, 1.05, 2.09, 0.5); k.cyl('gilt', 0.25, 2.09, 0.45, 0.07, 0.1, 0.03, 10); k.place(0, 0, 0);
}
const shelf = (k, x, y, z, w, q = 0, d = 0.3) => { k.place(x, y, z, q); k.box('planks', 0, 0, d / 2, w, 0.045, d, OAK); for (const e of [-1, 1]) k.box('timber', e * (w / 2 - 0.12), -0.1, d * 0.4, 0.05, 0.18, d * 0.7, DARK); k.place(0, 0, 0); };

// ---- The rooms ----
const hostFor = (port) => (port.owner === 'Pirate' ? { kind: 'pirate' } : { kind: 'governor' });
const ROOMS = {
  tavern(r) {
    const { k, f, rng, W, D, person, port, hang, spot } = r, hd = D / 2, hw = W / 2;
    shell(k, { W, D, H: r.H, wallTint: [0.74, 0.62, 0.45], floorTint: [0.52, 0.38, 0.27], gaps: r.gaps }); hearth(k, -hw, 0.6, 1); r.fires.push([-hw + 0.32, 0.3, 0.6]);
    // Bar, back shelves and the stillage.
    for (let i = 0; i < 9; i++) k.box('planks', -1.5 + i * 0.4, 0.52, 1.75, 0.39, 1.04, 0.08, mul(OAK, 0.75 + (i % 3) * 0.12)); k.box('timber', 0.1, 1.08, 1.95, 3.9, 0.08, 0.66, PALE); k.box('iron', 0.1, 0.2, 1.62, 3.7, 0.05, 0.05);
    for (const y of [1.35, 1.85, 2.3]) { shelf(k, 0.1, y, hd, 3.4, 2); for (let i = 0; i < 4; i++) f.add('bottles', -1.1 + i * 0.8 + rng.float(-0.05, 0.05), y + 0.02, hd - 0.16, rng.float(-0.1, 0.1) + (i % 2) * Math.PI); }
    for (let i = 0; i < 3; i++) { k.box('timber', 2.75 + i * 0.75, 0.3, hd - 0.75, 0.12, 0.6, 0.9, DARK); f.add('barrel', 2.75 + i * 0.75, 0.95, hd - 1.2, 0, 1, Math.PI / 2); } f.add('barrel', 3.7, 0, 1.5, 0.4); f.add('jug', 3.62, 0.98, 1.48, 1);
    mug(k, -0.9, 1.12, 1.9); mug(k, -0.72, 1.12, 2.02); mug(k, 0.9, 1.12, 1.88); f.add('jug', 1.3, 1.12, 1.98, 2); f.add('bowl', -1.3, 1.12, 2, 0); candle(k, 0.45, 1.12, 2.1);
    // Tables, their company and what they are having.
    for (const [x, z, n] of [[-2.9, -1.2, 3], [2.9, -0.7, 3], [0.2, -0.2, 2]]) {
      table(k, x, z, 1.45, 0.85); candle(k, x + 0.08, 0.76, z - 0.05); f.add('jug', x - 0.3, 0.76, z + 0.15, rng.float(0, 6)); f.add('bowl', x + 0.4, 0.76, z - 0.12, 0); f.add('lime', x + 0.36, 0.84, z - 0.1, 1);
      const seats = [[0, 0.78, Math.PI], [0.98, 0.05, -Math.PI / 2], [-0.98, 0.1, Math.PI / 2]].slice(0, n); if (n === 2) seats.splice(0, 2, [0.98, 0, -Math.PI / 2], [-0.98, 0.05, Math.PI / 2]);
      seats.forEach(([a, b, yaw], i) => { f.add('stool', x + a, 0, z + b, yaw); mug(k, x + a * 0.55, 0.76, z + b * 0.38 + 0.03); person(['sailor', 'pirate', 'drunk', 'dockworker', 'smuggler'][rng.int(0, 4)], x + a, z + b, yaw, i % 2 ? 'sit' : 'sitTalk', { drinks: true }); });
    }
    k.box('planks', 3.9, 0.12, 0.9 - 3.6, 1.5, 0.24, 1.5, OAK); const fiddler = person('musician', 3.9, -2.7, -0.7, 'talk', { y: 0.24 }); r.fiddler = fiddler;
    person('tavern', 0.35, 2.75, Math.PI, 'talk', { host: true }); r.walk(person('tavern', -1.4, 0.7, 0, 'walk', { female: true, name: 'maid' }), [[-1.5, 0.75], [1.9, 0.75], [1.7, -1.9], [-1.4, -2.3]]);
    for (const [x, z] of [[-2.6, 0.2], [1.6, -0.6]]) hang(x, z, 2.3); // lanterns
    k.box('timber', -2.8, 2.15, hd - 0.05, 1.3, 0.75, 0.06, DARK); k.box('plaster', -2.8, 2.15, hd - 0.09, 1.16, 0.62, 0.03, [0.62, 0.52, 0.34]); r.sign = [-2.8, 2.15, hd - 0.12, 1.1, 0.58, port.tavern || 'The Anchor'];
    for (let i = 0; i < 5; i++) k.beam('cloth', [-hw + 0.1 + i * 0.5, 2.62 - Math.sin(i / 4 * Math.PI) * 0.25, hd - 0.12], [-hw + 0.6 + i * 0.5, 2.62 - Math.sin((i + 1) / 4 * Math.PI) * 0.25, hd - 0.12], 0.03, [0.5, 0.4, 0.26]); f.add('barrel', -4.7, 0, hd - 0.6, 1); f.add('hamper', -4.7, 0.98, hd - 0.6, 0.3); f.add('onion', -4.62, 1.18, hd - 0.6, 0);
    spot(0.35, 2.0);
  },
  governor(r) {
    const { k, f, rng, W, D, person, port } = r, hd = D / 2, hw = W / 2, pirate = port.owner === 'Pirate', wood = pirate ? DARK : [0.4, 0.25, 0.16];
    shell(k, { W, D, H: r.H, wall: 'plaster', wallTint: { Spain: [0.72, 0.52, 0.34], France: [0.42, 0.5, 0.49], England: [0.35, 0.42, 0.33], Netherlands: [0.56, 0.4, 0.25] }[port.owner] || [0.5, 0.36, 0.28], floorTint: [0.5, 0.33, 0.21], wainscot: wood, beams: 4, ceiling: pirate ? DARK : mul(IVORY, 0.7), gaps: r.gaps });
    k.box('cloth', 0, 0.012, 0.2, 5.2, 0.02, 3.6, RED); k.box('cloth', 0, 0.02, 0.2, 4.9, 0.02, 3.3, [0.42, 0.26, 0.1]); k.box('cloth', 0, 0.028, 0.2, 4.6, 0.02, 3.0, [0.28, 0.045, 0.045]); for (let i = 0; i < 7; i++) for (const e of [-1, 1]) k.poly('cloth', [[-2 + i * 0.66 - 0.2, 0.041, 0.2 + e], [-2 + i * 0.66, 0.041, 0.2 + e - 0.24], [-2 + i * 0.66 + 0.2, 0.041, 0.2 + e], [-2 + i * 0.66, 0.041, 0.2 + e + 0.24]], [0, 1, 0], [0.45, 0.3, 0.13]);
    // The desk: pedestals, leather, papers, ink, a purse.
    for (const e of [-1, 1]) { k.box('planks', e * 0.75, 0.37, 0.7, 0.5, 0.74, 0.8, wood); for (const y of [0.2, 0.42, 0.62]) { k.box('timber', e * 0.75, y, 0.29, 0.42, 0.18, 0.02, mul(wood, 1.3)); k.cyl('gilt', e * 0.75, y - 0.015, 0.27, 0.018, 0.018, 0.03, 6); } } k.box('planks', 0, 0.77, 0.7, 2.25, 0.06, 1.0, mul(wood, 1.4)); k.box('cloth', 0, 0.803, 0.68, 1.7, 0.008, 0.66, [0.06, 0.11, 0.06]);
    for (const [x, z, a] of [[-0.3, 0.6, 0.1], [0.1, 0.75, -0.2], [0.55, 0.55, 0.3], [-0.62, 0.8, 0.5]]) { const c = Math.cos(a), s = Math.sin(a), P = (u, v) => [x + u * c - v * s, 0.812 + a * 0.004, z + u * s + v * c]; k.poly('plaster', [P(-0.11, -0.15), P(0.11, -0.15), P(0.11, 0.15), P(-0.11, 0.15)], [0, 1, 0], [1.05, 0.95, 0.72]); for (let i = 0; i < 6; i++) k.poly('plaster', [P(-0.085, 0.1 - i * 0.035), P(0.05 + (i % 3) * 0.015, 0.1 - i * 0.035), P(0.05 + (i % 3) * 0.015, 0.109 - i * 0.035), P(-0.085, 0.109 - i * 0.035)].map((p) => [p[0], p[1] + 0.002, p[2]]), [0, 1, 0], [0.12, 0.09, 0.07]); }
    k.cyl('gilt', 0.35, 0.8, 0.85, 0.05, 0.04, 0.06, 8); k.beam('cloth', [0.35, 0.85, 0.85], [0.46, 1.08, 0.88], 0.018, IVORY); candle(k, -0.9, 0.8, 0.9); candle(k, 0.92, 0.8, 0.95); books(k, 0.8, 0.8, 0.55, 0.22, rng);
    // Bookcases, portrait, colours of the crown, globe and chart table.
    for (const x of [-3.3, 3.3]) { k.box('planks', x, 1.35, hd - 0.03, 1.7, 2.7, 0.05, DARK); for (const e of [-0.85, 0.85]) k.box('timber', x + e, 1.35, hd - 0.18, 0.07, 2.7, 0.34, wood); k.box('timber', x, 2.74, hd - 0.2, 1.9, 0.12, 0.42, mul(wood, 1.3)); for (let i = 0; i < 6; i++) { k.box('planks', x, 0.08 + i * 0.45, hd - 0.18, 1.66, 0.04, 0.32, wood); if (i < 5) books(k, x, 0.1 + i * 0.45, hd - 0.16, i % 3 === 1 ? 1.1 : 1.58, rng, 2); } }
    k.box('gilt', 0, 2.55, hd - 0.05, 1.3, 1.65, 0.08); k.box('cloth', 0, 2.55, hd - 0.1, 1.1, 1.45, 0.03, [0.09, 0.06, 0.04]); r.portrait = [0, 2.55, hd - 0.125, 1.08, 1.43];
    globe(k, -2.25, 0, 1.9, 0.34); table(k, 3.2, -0.4, 1.1, 1.7, wood); k.poly('plaster', [[2.78, 0.768, -1.1], [3.64, 0.768, -1.1], [3.64, 0.768, 0.25], [2.78, 0.768, 0.25]], [0, 1, 0], [0.92, 0.76, 0.5]); r.chart = [3.21, 0.774, -0.42, 0.84, 1.3]; candle(k, 3.55, 0.77, 0.32); chair(k, 0, 1.75, Math.PI, wood); chair(k, -0.95, -1.0, 0.35, wood); chair(k, 1.05, -1.05, -0.3, wood); f.add('chest', -hw + 0.55, 0, -0.6, Math.PI / 2);
    r.flags.push([-1.45, 3.1, hd - 0.25], [1.45, 3.1, hd - 0.25]); for (const x of [-1.45, 1.45]) k.beam('timber', [x, 3.55, hd - 0.05], [x, 3.62, hd - 0.7], 0.04, OAK);
    const h = hostFor(port); if (r.kind === 'home') person('daughter', 0.35, -0.35, Math.PI, 'talk', { host: true, female: true, name: 'wife', look: r.wife ? daughterLook(r.wife) : null }); else person(h.kind, 0.1, 1.35, Math.PI, 'talk', { host: true, look: h.kind === 'governor' && port.governor ? governorLook(port.governor) : null }); if (r.kind === 'home') f.add('bottles', -0.5, 0.8, 0.5, 1); else if (pirate) { person('scoundrel', -2.6, -0.4, 1.3, 'armsFolded'); person('pirate', 2.4, 1.9, -2.6, 'armsFolded'); } else { person('guard', -2.3, 3.2 > hd - 0.7 ? hd - 0.8 : 3.2, Math.PI, 'idle'); person('guard', 2.35, hd - 0.8, Math.PI, 'idle'); person('patrician', 3.25, 0.85, Math.PI, 'armsFolded'); }
    k.beam('iron', [0, r.H, -0.6], [0, 3.05, -0.6], 0.03); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, x = Math.cos(a) * 0.62, z = -0.6 + Math.sin(a) * 0.62; k.beam('gilt', [0, 2.95, -0.6], [x, 2.9, z], 0.03); candle(k, x, 2.9, z, false); } r.lamps.push([0, 2.75, -0.6]);
  },
  market(r) {
    const { k, f, rng, W, D, person, hang } = r, hd = D / 2, hw = W / 2;
    shell(k, { W, D, H: r.H, wall: 'rubble', wallTint: [0.86, 0.78, 0.64], floor: 'setts', floorTint: [0.75, 0.68, 0.58], beams: 6, gaps: r.gaps });
    // Counter, scales and ledger.
    for (let i = 0; i < 8; i++) k.box('planks', -1.4 + i * 0.4, 0.46, 0.75, 0.39, 0.92, 0.07, mul(OAK, 0.8 + (i % 3) * 0.1)); k.box('timber', 0, 0.96, 0.98, 3.4, 0.08, 0.72, PALE); k.beam('gilt', [0.75, 1, 0.98], [0.75, 1.5, 0.98], 0.03); k.beam('gilt', [0.45, 1.49, 0.98], [1.05, 1.46, 0.98], 0.02); for (const [x, y] of [[0.45, 1.18], [1.05, 1.13]]) { for (const e of [-0.09, 0.09]) k.beam('gilt', [x, 1.47, 0.98], [x + e, y, 0.98], 0.006); k.cyl('gilt', x, y, 0.98, 0.06, 0.13, 0.03, 12); } k.box('cloth', -0.6, 1.02, 0.95, 0.5, 0.03, 0.34, [0.25, 0.13, 0.07]); for (const e of [-0.12, 0.12]) k.box('plaster', -0.6 + e, 1.045, 0.95, 0.22, 0.015, 0.3, [1, 0.9, 0.68]); candle(k, -1.15, 1, 1.05); for (let i = 0; i < 7; i++) k.cyl('gilt', 0.1 + (i % 3) * 0.06, 1, 0.85 + (i % 2) * 0.07, 0.022, 0.022, 0.01 + (i % 4) * 0.012, 8);
    // Goods on every side: sugar, tobacco, silk, spice and rum.
    for (const [x, z, n] of [[-4.6, 1.4, 5], [-3.7, 2.7, 4], [4.4, 2.6, 5], [3.4, 3.0, 3]]) for (let i = 0; i < n; i++) sack(k, x + (i % 3) * 0.6 - 0.4 * (i > 2 ? 1 : 0) + (i > 2 ? 0.7 : 0), i > 2 ? 0.58 : 0, z + rng.float(-0.12, 0.12), 0.95, i % 4, mul([0.17, 0.125, 0.07], rng.float(0.85, 1.2)));
    for (const [x, z] of [[-4.7, -0.6], [-4.0, -1.2], [-4.8, -1.8], [4.6, 0.6], [4.7, -0.5]]) f.add('barrel', x, 0, z, rng.float(0, 6)); f.add('barrel', -4.5, 0.98, -1.2, 1); f.add('chestcrate', 3.6, 0, 1.1, 0.4); f.add('chestcrate', 3.65, 0.46, 1.1, 0.2); f.add('crate', 4.1, 0, -1.6, 0.3); f.add('crate', 4.15, 0.32, -1.6, 0.5); f.add('hamper', 4.1, 0.64, -1.6, 0); f.add('chest', 1.9, 0, hd - 0.7, Math.PI);
    f.add('basket', 2.2, 0, 0.1, 0.4); for (let i = 0; i < 6; i++) f.add(['lime', 'pomegranate', 'apple'][i % 3], 2.1 + (i % 3) * 0.09, 0.06, 0.05 + Math.floor(i / 3) * 0.1, i); f.add('basket', -2.3, 0, 0, 1.2); for (let i = 0; i < 6; i++) f.add(i % 2 ? 'onion' : 'potato', -2.4 + (i % 3) * 0.09, 0.05, -0.05 + Math.floor(i / 3) * 0.1, i); f.add('bananas', -1.5, 1, 1.15, 0.5, 1.4);
    let last = 0; for (const y of [1.3, 1.85, 2.4]) { shelf(k, 0, y, hd, 4.6, 2, 0.42); for (let i = 0; i < 9; i++) { const x = -2 + i * 0.5; const n = (last = (last + rng.pick([1, 1, 2, 3])) % 4), sz = hd - 0.22; if (rng.next() < 0.1) continue;
      if (n === 0) for (let j = 0, top = rng.int(2, 4); j < top; j++) bolt(k, x + rng.float(-0.015, 0.015), y + 0.062 + j * 0.077, sz, mul(rng.pick([[0.085, 0.018, 0.015], [0.022, 0.030, 0.050], [0.13, 0.085, 0.032], [0.030, 0.040, 0.024], [0.26, 0.22, 0.155], [0.065, 0.040, 0.025], [0.17, 0.145, 0.10]]), rng.float(0.85, 1.2)));
      else if (n === 1) f.add('jug', x, y + 0.02, sz, i);
      else if (n === 2) for (const e of rng.pick([[-0.13, 0, 0.13], [-0.08, 0.09], [-0.12, 0.02]])) turned(k, 'plaster', x + e, y + 0.022, sz + rng.float(-0.03, 0.03), JAR, (h) => (h > 0.1 && h < 0.15 ? [0.045, 0.060, 0.105] : [0.46, 0.42, 0.33]), { sides: 14 }); // drug jars from Delft and Seville
      else for (const [e, d] of [[-0.11, 0], [0.1, 0.03], [0, -0.1]]) turned(k, 'cloth', x + e, y + 0.022, sz + d, LOAF, (h) => (h < 0.2 ? [0.034, 0.042, 0.060] : [0.60, 0.55, 0.45]), { sides: 14 }); } } // the last are sugarloaves in blue paper
    for (let i = 0; i < 7; i++) { const x = -4.4 + i * 0.33; for (let j = 0; j < 3; j++) k.box('cloth', x, r.H - 0.62 - j * 0.1, hd - 1.1 + (j % 2) * 0.06, 0.16, 0.42, 0.05, mul([0.3, 0.2, 0.08], 0.8 + (i % 3) * 0.2)); } k.beam('timber', [-4.7, r.H - 0.42, hd - 1.08], [-2.0, r.H - 0.42, hd - 1.08], 0.05, OAK); // tobacco hung to dry
    person('merchant', 0.1, 1.95, Math.PI, 'talk', { host: true }); person('vendor', -2.55, 1.3, 2.4, 'armsFolded', { female: true }); r.walk(person('dockworker', 3, -1.7, 0, 'workCarry', { name: 'porter' }), [[2.7, 2.0], [2.6, -2.6], [-2.9, -2.4], [-3.0, 0.6], [-2.9, -2.4], [2.6, -2.6]], 'workCarry'); person('fisher', 1.8, -0.9, -0.4, 'talk');
    for (const [x, z] of [[-1.9, 0.2], [2.4, 0.8]]) hang(x, z, 2.5);
  },
  shipyard(r) {
    const { k, f, rng, W, D, person, hang } = r, hd = D / 2, hw = W / 2;
    shell(k, { W, D, H: r.H, wall: 'siding', wallTint: [0.8, 0.66, 0.5], floorTint: [0.8, 0.66, 0.48], pitched: true, beams: 4, gaps: r.gaps });
    // A longboat in frame on the stocks: keel, ribs, a few strakes fastened.
    const L = 5.6, cx = 1.7, cz = 1.7, rib = (t, a) => { const e = Math.abs(t), w = 0.92 * (1 - e ** 2.6 * 0.86), y = 0.55 + e ** 3 * 0.4 + (1 - Math.cos(a)) * (0.85 + e ** 3 * 0.12); return [cx + t * L / 2, y, cz + Math.sin(a) * w]; };
    for (const x of [-1.9, 0, 1.9]) { k.box('timber', cx + x, 0.24, cz, 0.22, 0.48, 0.9, OAK); } k.box('timber', cx, 0.53, cz, L * 0.86, 0.14, 0.13, PALE); k.beam('timber', [cx + L * 0.43, 0.53, cz], [cx + L * 0.53, 1.62, cz], 0.12, PALE); k.beam('timber', [cx - L * 0.43, 0.53, cz], [cx - L * 0.5, 1.55, cz], 0.12, PALE);
    for (let i = 0; i <= 12; i++) { const t = -0.94 + i * 1.88 / 12; for (const s of [-1, 1]) for (let j = 0; j < 7; j++) k.beam('timber', rib(t, s * j / 7 * 1.5), rib(t, s * (j + 1) / 7 * 1.5), 0.065, mul(PALE, 0.9 + (i % 3) * 0.08)); }
    for (const s of [-1, 1]) for (let j = 0; j < 3; j++) for (let i = 0; i < 18; i++) { const a = (j + 0.1) / 7 * 1.5 * s * 1.3, b = (j + 0.95) / 7 * 1.5 * s * 1.3, t0 = -0.98 + i * 1.96 / 18, t1 = t0 + 1.96 / 18, O = (p) => [p[0], p[1] - 0.035, p[2] + s * 0.03]; k.poly('planks', [O(rib(t0, a)), O(rib(t1, a)), O(rib(t1, b)), O(rib(t0, b))], [0, -0.5, s], mul(PALE, 0.95)); k.poly('planks', [rib(t0, a), rib(t1, a), rib(t1, b), rib(t0, b)], [0, 0.5, -s], mul(PALE, 0.8)); }
    // Bench with plans and tools; stacked plank; shavings; a rack of adzes.
    table(k, -2.6, 0.2, 2.2, 0.85, OAK, 0.86); k.poly('plaster', [[-3.2, 0.868, -0.12], [-2.1, 0.868, -0.05], [-2.14, 0.868, 0.5], [-3.24, 0.868, 0.43]], [0, 1, 0], [0.95, 0.82, 0.56]); r.plan = [-2.67, 0.875, 0.19, 1.02, 0.5, 0.06]; f.add('axe', -1.75, 0.88, 0.3, 0.6, 1, Math.PI / 2); candle(k, -3.45, 0.86, 0.4); k.box('timber', -1.95, 0.92, -0.05, 0.3, 0.11, 0.09, PALE); k.box('iron', -1.95, 0.99, -0.05, 0.06, 0.06, 0.06);
    for (let i = 0; i < 14; i++) k.box('planks', -hw + 0.75 + (i % 3) * 0.32, 0.06 + Math.floor(i / 3) * 0.075, 1.6 + rng.float(-0.12, 0.12), 0.3, 0.07, 3.4, mul(PALE, rng.float(0.8, 1.15))); for (let i = 0; i < 60; i++) { const x = rng.float(-3.6, 4), z = rng.float(-1.9, 2.8), a = rng.float(0, 6), q = rng.float(0.03, 0.08); k.poly('planks', [[x, 0.012, z], [x + Math.cos(a) * q, 0.03, z + Math.sin(a) * q], [x + Math.cos(a + 1) * q, 0.014, z + Math.sin(a + 1) * q]], [0, 1, 0], mul(PALE, 1.25)); }
    k.box('timber', -1.2, 1.9, hd - 0.06, 2.6, 0.09, 0.09, DARK); for (let i = 0; i < 6; i++) f.add('axe', -2.2 + i * 0.4, 1.28, hd - 0.12, i % 2 ? 0 : Math.PI); f.add('ladder', 4.6, 0, hd - 0.4, 0.2); f.add('barrel', 4.7, 0, -1.4, 0); f.add('bucket', 4.0, 0, -1.2, 1); f.add('bucket', -1.0, 0, 0.9, 2); f.add('chestcrate', -4.6, 0, -1.6, 0.2);
    for (const s of [0, 1]) for (let i = 0; i < 18; i++) { const a = i / 18 * TAU, b = (i + 1) / 18 * TAU, R = 0.32 - s * 0.05; k.beam('cloth', [4.75, 1.8 + Math.cos(a) * R, 0.4 + Math.sin(a) * R], [4.75, 1.8 + Math.cos(b) * R, 0.4 + Math.sin(b) * R], 0.05, [0.5, 0.39, 0.22]); }
    person('shipwright', -2.5, 1.05, Math.PI, 'talk', { host: true }); person('carpenter', 0.55, 0.35, 0.25, 'workFix'); person('crew', 3.3, 0.2, 0.1, 'workChop'); hang(-2.4, -0.3, 2.45); hang(2.6, 0.2, 2.6);
  },
  church(r) {
    const { k, f, W, D, person } = r, hd = D / 2, hw = W / 2;
    shell(k, { W, D, H: r.H, wall: 'plaster', wallTint: [0.86, 0.82, 0.74], floor: 'marble', floorTint: [0.42, 0.36, 0.3], pitched: true, beams: 5, gaps: r.gaps });
    for (let i = 0; i < 8; i++) for (let j = 0; j < 12; j++) if ((i + j) % 2) k.poly('marble', [[-hw + i, 0.004, -hd + j], [-hw + i + 1, 0.004, -hd + j], [-hw + i + 1, 0.004, -hd + j + 1], [-hw + i, 0.004, -hd + j + 1]], [0, 1, 0], [0.16, 0.14, 0.12]);
    k.box('ashlar', 0, 0.14, hd - 1.4, W * 0.8, 0.28, 2.8, STONE); k.box('ashlar', 0, 0.36, hd - 1.1, W * 0.6, 0.16, 2.0, STONE); k.box('cloth', 0, 0.92, hd - 0.9, 2.4, 0.96, 0.85, [0.10, 0.012, 0.014]);
    // A silk frontal with gold orphreys, and the fair linen hanging a hand's breadth over it, cut in points.
    const front = hd - 1.33; for (const x of [-1.17, -0.6, 0.6, 1.17]) k.box('gilt', x, 0.9, front, 0.05, 0.9, 0.008); k.box('gilt', 0, 0.48, front, 2.38, 0.04, 0.01); k.box('gilt', 0, 0.88, front, 0.05, 0.46, 0.012); k.box('gilt', 0, 0.96, front, 0.28, 0.05, 0.012); for (const x of [-0.885, 0.885]) for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; k.beam('gilt', [x, 0.88, front], [x + Math.cos(a) * 0.13, 0.88 + Math.sin(a) * 0.13, front], 0.018); }
    k.box('cloth', 0, 1.41, hd - 0.9, 2.5, 0.025, 0.95, LINEN); k.box('cloth', 0, 1.35, hd - 1.38, 2.5, 0.12, 0.008, mul(LINEN, 0.85)); for (let i = 0; i < 25; i++) k.poly('cloth', [[-1.25 + i * 0.1, 1.29, hd - 1.384], [-1.15 + i * 0.1, 1.29, hd - 1.384], [-1.2 + i * 0.1, 1.23, hd - 1.384]], [0, 0, -1], mul(LINEN, 0.85));
    // The tabernacle, domed, with its little door.
    k.box('gilt', 0, 1.62, hd - 0.62, 0.42, 0.4, 0.34); k.box('timber', 0, 1.6, hd - 0.795, 0.24, 0.28, 0.01, DARK); k.box('gilt', 0, 1.6, hd - 0.805, 0.03, 0.16, 0.01); k.box('gilt', 0, 1.64, hd - 0.805, 0.1, 0.03, 0.01); turned(k, 'gilt', 0, 1.82, hd - 0.62, [[0.22, 0], [0.2, 0.05], [0.15, 0.13], [0.07, 0.19], [0.02, 0.22], [0.035, 0.26], [0.003, 0.3]], undefined);
    // Gilded reredos with twisted columns, and the crucifix.
    k.box('gilt', 0, 1.75, hd - 0.22, 3.2, 0.12, 0.4); for (const x of [-1.45, -0.85, 0.85, 1.45]) { turned(k, 'gilt', x, 1.81, hd - 0.25, [[0.12, 0], [0.12, 0.05], [0.085, 0.08], ...Array.from({ length: 41 }, (_, i) => [0.068, 0.1 + i * 0.04]), [0.085, 1.72], [0.12, 1.77], [0.12, 1.8]], undefined, { sides: 14, off: (h) => { const w = 0.032 * Math.min(1, Math.max(0, (h - 0.1) * 8), Math.max(0, (1.7 - h) * 8)), a = h * 7.2 * Math.sign(x); return [Math.cos(a) * w, Math.sin(a) * w]; } }); k.box('gilt', x, 3.66, hd - 0.25, 0.24, 0.12, 0.24); } k.box('gilt', 0, 3.78, hd - 0.22, 3.4, 0.14, 0.42); k.box('cloth', 0, 2.7, hd - 0.1, 3.0, 1.85, 0.05, [0.075, 0.018, 0.018]); for (let i = 0; i < 9; i++) { const a = (i / 8) * Math.PI; k.beam('gilt', [0, 3.85, hd - 0.22], [Math.cos(a) * 0.85, 3.85 + Math.sin(a) * 0.85, hd - 0.22], 0.05); } k.box('timber', 0, 2.75, hd - 0.18, 0.12, 1.7, 0.08, DARK); k.box('timber', 0, 3.1, hd - 0.18, 0.86, 0.12, 0.08, DARK);
    for (const x of [-1.05, -0.8, -0.55, 0.55, 0.8, 1.05]) candle(k, x, 1.42, hd - 0.72); for (const e of [-1, 1]) { k.cyl('gilt', e * 2, 0.28, hd - 2.0, 0.16, 0.05, 0.12, 10); k.cyl('gilt', e * 2, 0.4, hd - 2.0, 0.035, 0.035, 1.0, 8); k.cyl('gilt', e * 2, 1.4, hd - 2.0, 0.05, 0.12, 0.05, 10); candle(k, e * 2, 1.45, hd - 2.0, false); r.lamps.push([e * 1.2, 1.9, hd - 1.8]); }
    table(k, -3.1, 1.6, 1.0, 0.5, DARK, 0.7); for (let i = 0; i < 12; i++) if (i % 5 !== 3) candle(k, -3.45 + (i % 6) * 0.14, 0.7, 1.48 + Math.floor(i / 6) * 0.2, false);
    for (let i = 0; i < 4; i++) for (const e of [-1, 1]) f.add('bench', e * 1.9, 0, -3.4 + i * 1.3, Math.PI, 1.35);
    person('priest', 0.1, hd - 2.6, Math.PI, 'talk', { host: true, y: 0.28 }); person('vendor', -1.85, -0.75, 0, 'sit', { female: true, back: true }); person('refugee', 1.6, 0.6, 0, 'sit'); person('patrician', 2.2, -2.05, 0, 'sit'); person('child', -2.5, 1.0, -0.6, 'idle');
  },
  chapel(r, port) { // the reformed church of the English and the Dutch: a pulpit, a table, and the Law on the wall
    const { k, f, W, D, person } = r, hd = D / 2;
    shell(k, { W, D, H: r.H, wall: 'plaster', wallTint: [0.80, 0.77, 0.70], floor: 'ashlar', floorTint: [0.50, 0.46, 0.41], wainscot: mul(OAK, 0.6), pitched: true, beams: 5, gaps: r.gaps });
    k.box('ashlar', 0, 0.09, hd - 1.3, W, 0.18, 2.6, STONE);
    // The table: turned legs under a carpet and a white cloth, with the pewter set out.
    for (const x of [-0.82, 0.82]) for (const z of [-0.26, 0.26]) turned(k, 'timber', x, 0.18, hd - 1.15 + z, [[0.05, 0], [0.05, 0.1], [0.03, 0.14], [0.065, 0.32], [0.065, 0.42], [0.03, 0.56], [0.05, 0.62], [0.05, 0.72]], OAK, { sides: 12 });
    k.box('timber', 0, 0.28, hd - 1.15, 1.7, 0.06, 0.06, OAK); k.box('planks', 0, 0.92, hd - 1.15, 1.95, 0.06, 0.75, OAK); k.box('cloth', 0, 0.96, hd - 1.15, 1.4, 0.015, 0.78, LINEN); for (const z of [-0.394, 0.394]) k.box('cloth', 0, 0.86, hd - 1.15 + z, 1.4, 0.21, 0.008, mul(LINEN, 0.85));
    turned(k, 'iron', 0.42, 0.97, hd - 1.1, [[0.09, 0], [0.095, 0.03], [0.07, 0.12], [0.05, 0.2], [0.055, 0.25], [0.02, 0.29], [0.012, 0.32]], [1.7, 1.65, 1.55]); for (const x of [0.12, -0.2]) turned(k, 'iron', x, 0.97, hd - 1.15, [[0.05, 0], [0.014, 0.03], [0.014, 0.1], [0.045, 0.13], [0.05, 0.2]], [1.7, 1.65, 1.55]); turned(k, 'iron', -0.5, 0.97, hd - 1.1, [[0.07, 0], [0.13, 0.02], [0.14, 0.03], [0.001, 0.028]], [1.7, 1.65, 1.55]);
    // The Commandments on two boards either side of the east window, in black and gold.
    r.law = [-1, 1].map((e) => { const x = e * 1.32; k.box('timber', x, 2.36, hd - 0.03, 1.08, 1.66, 0.05, DARK); for (const s of [-1, 1]) k.box('gilt', x + s * 0.52, 2.36, hd - 0.065, 0.045, 1.66, 0.03); for (const y of [1.55, 3.17]) k.box('gilt', x, y, hd - 0.065, 1.08, 0.045, 0.03); return [x, 2.36, hd - 0.07, 0.98, 1.56]; });
    // A wineglass pulpit with its sounding board, a door of six panels and a cushion for the book.
    const px = 2.75, pz = hd - 2.35, ring = (rad, y, a) => [px + Math.cos(a) * rad, y, pz + Math.sin(a) * rad];
    turned(k, 'timber', px, 0, pz, [[0.24, 0], [0.24, 0.1], [0.12, 0.2], [0.1, 0.7], [0.2, 0.95], [0.5, 1.2]], mul(OAK, 0.8), { sides: 8 });
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU, b = (i + 1.5) / 8 * TAU, m = (a + b) / 2, n = [Math.cos(m), 0, Math.sin(m)], A = (q, rad, y) => { const u = ring(rad, y, a), v = ring(rad, y, b); return [u[0] + (v[0] - u[0]) * q, y, u[2] + (v[2] - u[2]) * q]; };
      k.poly('planks', [ring(0.56, 1.2, a), ring(0.56, 1.2, b), ring(0.6, 2.2, b), ring(0.6, 2.2, a)], n, mul(OAK, 0.75)); k.poly('planks', [A(0.18, 0.578, 1.36), A(0.82, 0.578, 1.36), A(0.82, 0.612, 2.02), A(0.18, 0.612, 2.02)], n, mul(OAK, 1.15));
      for (const [rad, y, t] of [[0.6, 1.22, 0.08], [0.63, 2.2, 0.09], [0.78, 3.42, 0.14], [0.74, 3.54, 0.07]]) k.beam('timber', ring(rad, y, a), ring(rad, y, b), t, DARK); k.poly('planks', [[px, 3.38, pz], ring(0.78, 3.38, a), ring(0.78, 3.38, b)], [0, -1, 0], OAK); k.poly('planks', [[px, 3.95, pz], ring(0.74, 3.55, a), ring(0.74, 3.55, b)], [n[0] * 0.5, 0.8, n[2] * 0.5], mul(OAK, 0.7)); }
    k.box('timber', px + 0.62, 2.3, pz + 0.1, 0.1, 2.3, 0.4, DARK); k.box('cloth', px - 0.6, 2.28, pz - 0.05, 0.3, 0.07, 0.46, [0.075, 0.012, 0.016]); k.box('cloth', px - 0.6, 2.34, pz - 0.05, 0.24, 0.05, 0.34, [0.07, 0.04, 0.03]); for (let i = 0; i < 6; i++) k.box('planks', px + 0.6, 0.1 + i * 0.2, pz + 1.9 - i * 0.24, 0.7, 0.05, 0.26, OAK); r.lamps.push([1.35, 2.3, hd - 2.7]);
    // A stone to somebody the fever took.
    k.box('marble', -W / 2 + 0.04, 2.3, 3.3, 0.06, 0.95, 0.7, [0.55, 0.52, 0.47]); for (const y of [1.8, 2.82]) k.box('marble', -W / 2 + 0.07, y, 3.3, 0.14, 0.08, 0.86, [0.32, 0.30, 0.28]);
    for (const x of [-0.8, 0.8]) candle(k, x, 0.95, hd - 1.0); for (let i = 0; i < 4; i++) for (const e of [-1, 1]) f.add('bench', e * 1.9, 0, -3.4 + i * 1.3, Math.PI, 1.35);
    person('priest', 0.1, hd - 2.9, Math.PI, 'talk', { host: true, look: parsonLook(port) }); person('vendor', -1.85, -0.75, 0, 'sit', { female: true, back: true }); person('refugee', 1.6, 0.6, 0, 'sit'); person('patrician', 2.2, -2.05, 0, 'sit'); person('child', -2.5, 1.0, -0.6, 'idle');
  },
  prison(r) {
    const { k, f, W, D, person, hang } = r, hd = D / 2, hw = W / 2;
    shell(k, { W, D, H: r.H, wall: 'rubble', wallTint: [0.5, 0.48, 0.44], floor: 'setts', floorTint: [0.42, 0.4, 0.37], beams: 4, gaps: r.gaps });
    for (let i = 0; i <= 36; i++) { const x = -hw + i * W / 36; if (x > 0.5 && x < 1.4) continue; k.cyl('iron', x, 0, 0.9, 0.018, 0.018, r.H, 6, undefined, false); } for (const y of [0.25, 1.4, 2.35]) k.box('iron', 0, y, 0.9, W, 0.05, 0.02); k.box('iron', -0.6, 1.4, 0.87, 0.05, 2.4, 0.06); for (let i = 0; i < 5; i++) k.cyl('iron', 0.5 + i * 0.01, 0, 0.75 - i * 0.2, 0.018, 0.018, 2.2, 6, undefined, false); for (const y of [0.25, 1.2, 2.15]) k.beam('iron', [0.5, y, 0.85], [0.54, y, -0.1], 0.04);
    for (let i = 0; i < 150; i++) { const x = r.rng.float(-hw + 0.3, hw - 0.3), z = r.rng.float(1.2, hd - 0.2), a = r.rng.float(0, 6); k.beam('thatch', [x, 0.015, z], [x + Math.cos(a) * 0.28, 0.03, z + Math.sin(a) * 0.28], 0.012, [0.8, 0.65, 0.36]); }
    k.box('planks', -2.6, 0.42, hd - 0.45, 2.0, 0.07, 0.7, DARK); for (const x of [-3.4, -1.8]) k.beam('iron', [x, 0.42, hd - 0.75], [x, 1.3, hd - 0.02], 0.02); for (const x of [1.8, 2.4]) { for (let i = 0; i < 6; i++) k.box('iron', x + (i % 2) * 0.02, 1.9 - i * 0.09, hd - 0.06, i % 2 ? 0.02 : 0.05, 0.09, i % 2 ? 0.05 : 0.02); k.cyl('iron', x, 1.28, hd - 0.08, 0.06, 0.06, 0.04, 10); }
    table(k, -2.1, -0.9, 1.2, 0.7, DARK); candle(k, -2.45, 0.76, -0.85); mug(k, -1.8, 0.76, -0.75); f.add('stool', -2.1, 0, -0.1, 0); f.add('bucket', 2.7, 0, hd - 0.5, 0); f.add('barrel', hw - 0.6, 0, -0.6, 0); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; k.beam('iron', [-1.55 + Math.cos(a) * 0.06, 0.775, -1.05 + Math.sin(a) * 0.06], [-1.55 + Math.cos(a) * 0.16, 0.775, -1.05 + Math.sin(a) * 0.16], 0.012); }
    person('guard', -0.75, -0.2, Math.PI - 0.25, 'talk', { host: true }); person('beggar', -2.6, hd - 0.42, Math.PI, 'sit'); person('drunk', 2.2, 1.5, Math.PI + 0.3, 'railLean'); person('refugee', 1.1, hd - 0.6, 2.7, 'armsFolded'); hang(-1.3, -0.5, 2.25);
  },
  cabin(r) { // the great cabin: stern windows, a chart table, and whoever has been brought aft
    const { k, f, rng, W, D, person, guest } = r, hd = D / 2;
    shell(k, { W, D, H: r.H, wall: 'planks', wallTint: [0.5, 0.33, 0.21], floorTint: [0.6, 0.45, 0.31], beams: 5, ceiling: [0.42, 0.3, 0.2], gaps: r.gaps });
    for (let i = 0; i <= 5; i++) { const x = -3 + i * 1.2; k.cyl('timber', x, 0.72, hd - 0.12, 0.07, 0.07, 1.42, 10, [0.5, 0.2, 0.12]); k.box('gilt', x, 2.16, hd - 0.12, 0.2, 0.08, 0.2); k.box('gilt', x, 0.7, hd - 0.12, 0.2, 0.06, 0.2); }
    k.box('planks', 0, 0.42, hd - 0.42, 6.6, 0.1, 0.8, OAK); k.box('cloth', 0, 0.51, hd - 0.42, 6.4, 0.09, 0.74, RED); k.box('planks', 0, 0.2, hd - 0.8, 6.6, 0.4, 0.04, DARK);
    k.box('cloth', 0, 0.012, -0.2, 3.8, 0.02, 2.6, [0.3, 0.07, 0.06]); k.box('cloth', 0, 0.02, -0.2, 3.5, 0.02, 2.3, [0.42, 0.28, 0.12]); k.box('cloth', 0, 0.026, -0.2, 3.3, 0.02, 2.1, [0.2, 0.06, 0.06]); for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) { const x = -1.3 + i * 0.65, z = -0.85 + j * 0.65, q = (i + j) % 2 ? 0.2 : 0.13; k.poly('cloth', [[x - q, 0.04, z], [x, 0.04, z - q], [x + q, 0.04, z], [x, 0.04, z + q]], [0, 1, 0], (i + j) % 2 ? [0.42, 0.28, 0.12] : [0.1, 0.12, 0.2]); }
    table(k, -2.35, 0.55, 1.5, 2.0, [0.45, 0.27, 0.17]); r.chart = [-2.35, 0.774, 0.5, 1.15, 1.55]; candle(k, -2.9, 0.76, -0.2); k.cyl('gilt', -1.85, 0.775, 0.1, 0.07, 0.07, 0.03, 14); k.beam('gilt', [-2.2, 0.79, 0.9], [-2.05, 0.79, 0.62], 0.015); k.beam('gilt', [-2.2, 0.79, 0.9], [-1.95, 0.79, 0.72], 0.015); f.add('bottles', -2.7, 0.76, 1.35, 0.6, 0.6); mug(k, -1.8, 0.76, 1.25, [0.6, 0.45, 0.2]); chair(k, -2.35, 1.95, Math.PI, OAK);
    globe(k, 2.9, 0, 1.4, 0.3); f.add('chest', 2.8, 0, -0.5, -Math.PI / 2); f.add('cannon', 3.5, 0, -2.0, Math.PI / 2, 0.8); f.add('barrel', -3.4, 0, -2.1, 0, 0.8);
    shelf(k, W / 2, 1.5, 0.5, 1.8, 3); books(k, W / 2 - 0.15, 1.52, 0.5, 1.5, rng, 3); for (let i = 0; i < 3; i++) { k.beam('iron', [-W / 2 + 0.08, 1.3 + i * 0.24, -1.7], [-W / 2 + 0.08, 1.5 + i * 0.24, -0.7], 0.03); k.cyl('gilt', -W / 2 + 0.1, 1.27 + i * 0.24, -1.7, 0.06, 0.06, 0.05, 8); }
    r.hang(-0.9, 0.1, 1.95);
    if (guest?.kin) {
      const c = person(guest.kind, 0.15, 0.55, Math.PI + 0.1, 'talk', { host: true, female: guest.female, name: `kin_${guest.kin}` }); r.guestChar = c; person('crew', -1.5, 1.5, Math.PI - 0.7, 'armsFolded');
    } else if (guest?.rising) {
      person(guest.kind, 0.1, 0.4, Math.PI, 'guardUp', { host: true, female: guest.female, name: `rising${guest.female ? 1 : 0}` }).drawWeapon?.('sword'); for (const [x, z, a, k, p] of [[-1.0, 1.0, -0.5, 'crew', 'workLantern'], [1.05, 0.95, 0.45, 'pirate', 'guardUp'], [-1.9, 1.7, -0.8, 'pirate', 'guardUp'], [0.45, 1.75, 0.15, 'crew', 'armsFolded'], [1.9, 1.8, 0.8, 'crew', 'workLantern']]) person(k, x, z, Math.PI + a, p);
    } else if (guest) {
      person(guest.kind, 0.1, 0.75, Math.PI, 'idle', { host: true }); person('crew', -0.75, 1.05, Math.PI - 0.6, 'armsFolded'); person('pirate', 1.0, 1.1, Math.PI + 0.5, 'armsFolded');
    } else person('crew', 0.2, 1.15, Math.PI, 'idle', { host: true });
  },
  bohio(r, port) { // the great house: posts, thatch, a fire, carved seats and hammocks
    const { k, f, rng, person } = r, R = 5.6; k.place(0, 0, 0); const N = 20;
    k.poly('plaster_worn', [[-R, 0, -R], [R, 0, -R], [R, 0, R], [-R, 0, R]], [0, 1, 0], [0.42, 0.29, 0.18]);
    for (let i = 0; i < N; i++) { const a = i / N * TAU, b = (i + 1) / N * TAU, A = [Math.cos(a) * R, Math.sin(a) * R], B = [Math.cos(b) * R, Math.sin(b) * R], m = (a + b) / 2, n = [-Math.cos(m), 0, -Math.sin(m)], door = i === 5; if (!door) for (let c = 0; c < 9; c++) { const t = (c + 0.5) / 9, x = A[0] + (B[0] - A[0]) * t, z = A[1] + (B[1] - A[1]) * t; k.cyl('timber', x, 0, z, 0.1, 0.09, 2.5, 6, mul([0.75, 0.56, 0.36], 0.75 + rng.next() * 0.5), false); } k.beam('timber', [A[0], 2.5, A[1]], [B[0], 2.5, B[1]], 0.16, DARK); k.poly('thatch', [[A[0], 2.45, A[1]], [B[0], 2.45, B[1]], [Math.cos(b) * 0.4, 6.4, Math.sin(b) * 0.4], [Math.cos(a) * 0.4, 6.4, Math.sin(a) * 0.4]], [n[0], -1, n[2]], [0.62, 0.46, 0.27]); k.beam('timber', [A[0], 2.5, A[1]], [Math.cos(a) * 0.4, 6.35, Math.sin(a) * 0.4], 0.09, OAK); }
    for (const h of [3.4, 4.4, 5.3]) { const q = R - (h - 2.45) / 3.95 * (R - 0.4) - 0.06; for (let i = 0; i < N; i++) { const a = i / N * TAU, b = (i + 1) / N * TAU; k.beam('timber', [Math.cos(a) * q, h, Math.sin(a) * q], [Math.cos(b) * q, h, Math.sin(b) * q], 0.05, PALE); } }
    for (const [x, z] of [[-2.9, 1.9], [2.9, 1.9], [-2.9, -1.9], [2.9, -1.9]]) { k.cyl('timber', x, 0, z, 0.15, 0.13, 4.4, 9, OAK, false); for (let i = 0; i < 4; i++) k.cyl('timber', x, 1.1 + i * 0.22, z, 0.158, 0.158, 0.09, 9, i % 2 ? [0.7, 0.16, 0.1] : [0.9, 0.82, 0.62], false); }
    for (let i = 0; i < 11; i++) { const a = i / 11 * TAU; k.cyl('mossrock', Math.cos(a) * 0.62, 0, -0.3 + Math.sin(a) * 0.62, 0.15, 0.09, 0.15, 7, STONE); } for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; k.beam('timber', [Math.cos(a) * 0.45, 0.06, -0.3 + Math.sin(a) * 0.45], [Math.cos(a) * 0.05, 0.26, -0.3 + Math.sin(a) * 0.05], 0.1, [0.22, 0.14, 0.09]); } r.fires.push([0, 0.2, -0.3]);
    // The duho, a carved seat of honour, with zemis behind it.
    k.box('timber', 0, 0.36, 2.2, 0.62, 0.09, 0.6, [0.3, 0.17, 0.1]); k.beam('timber', [0, 0.4, 2.45], [0, 1.25, 2.85], 0.36, [0.3, 0.17, 0.1]); for (const x of [-0.24, 0.24]) for (const z of [2.0, 2.4]) k.beam('timber', [x, 0, z], [x, 0.34, z], 0.1, [0.3, 0.17, 0.1]);
    for (const x of [-1.1, 1.15]) { k.cyl('mossrock', x, 0, 3.4, 0.28, 0.24, 0.7, 9, [1.1, 1.05, 0.95]); k.cyl('mossrock', x, 0.7, 3.4, 0.2, 0.25, 0.2, 9, [1.1, 1.05, 0.95]); k.cyl('mossrock', x, 0.9, 3.4, 0.25, 0.08, 0.34, 9, [1.15, 1.1, 1.0]); for (const e of [-0.09, 0.09]) k.cyl('gilt', x + e, 0.98, 3.17, 0.035, 0.035, 0.03, 8); }
    for (const s of [-1, 1]) { const A = [s * 2.9, 1.5, 1.9], B = [s * 2.9, 1.5, -1.9]; for (let i = 0; i < 12; i++) for (let j = 0; j < 4; j++) { const P = (i, j) => { const t = i / 12, w = Math.sin(t * Math.PI) ** 0.6 * 0.42, u = (j / 4 - 0.5) * 2; return [A[0] + u * w, 1.5 - Math.sin(t * Math.PI) * 0.85 + u * u * w * 0.5, A[2] + (B[2] - A[2]) * t]; }; k.poly('cloth', [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], [0, 1, 0], mul(i % 3 ? [0.75, 0.66, 0.48] : [0.55, 0.16, 0.09], 0.9)); } }
    f.add('pot', 0.95, 0, 0.35, 0); f.add('pot', 1.25, 0, 0.1, 1, 1.4); f.add('basket', -1.2, 0, 0.6, 0); f.add('bananas', -1.2, 0.05, 0.6, 1); f.add('bananas', -1.1, 0.05, 0.7, 3); f.add('bowl', 0.7, 0, -1.1, 0); f.add('basket', 1.6, 0, -0.8, 1); f.add('potato', 1.6, 0.05, -0.8, 1); f.add('potato', 1.68, 0.05, -0.75, 1);
    const who = { hunters: 'scoundrel', castaways: 'beggar', cimarrons: 'dockworker', smugglers: 'smuggler', soldiers: 'soldier' }[strangers(port)] || 'native', own = who === 'native', few = (port.population ?? 99) < 25;
    person(who, 0, 1.75, Math.PI, 'talk', { host: true }); person(who, 1.9, 0.9, -2.2, 'armsFolded'); if (!few) { person(who, -1.7, 0.5, 2.1, 'sitGround', { female: own }); person(who, -1.9, 2.6, 2.6, 'armsFolded'); person(who, 1.7, -0.6, -1.1, 'workFix', { female: own }); }
  },
};
ROOMS.home = ROOMS.governor; // the same house, after supper
const SPEC = {
  tavern: { W: 11, D: 8.4, H: 3.1, gaps: [{ q: 1, u: 1.2, y: 1.0, w: 1.1, h: 1.2 }, { q: 1, u: -1.6, y: 1.0, w: 1.1, h: 1.2 }], eye: [-1.1, 1.66, -3.7], look: [1.15, 1.2, 1.6], line: ['What will it be, Captain?', 'Sit anywhere the blood is dry.', 'Rum is honest. The company is not.', 'Your crew drank here last night. We are still mending the chairs.'] },
  governor: { W: 10, D: 8.6, H: 4.1, gaps: [{ q: 1, u: 0.4, y: 0.9, w: 1.4, h: 2.4 }, { q: 3, u: 0.6, y: 0.9, w: 1.4, h: 2.4 }, { q: 3, u: -2.4, y: 0.9, w: 1.4, h: 2.4 }], eye: [-0.95, 1.68, -3.3], look: [1.35, 1.35, 1.4], line: ['Speak, Captain. The mail boat sails with the tide.', 'I trust your guns are cold. My garrison\'s are not.', 'The Crown has need of captains who do not ask why.', 'Mind the carpet. It crossed the Atlantic twice.'] },
  home: { W: 10, D: 8.6, H: 4.1, gaps: [{ q: 1, u: 0.4, y: 0.9, w: 1.4, h: 2.4 }, { q: 3, u: 0.6, y: 0.9, w: 1.4, h: 2.4 }, { q: 3, u: -2.4, y: 0.9, w: 1.4, h: 2.4 }], eye: [-0.95, 1.68, -3.3], look: [1.35, 1.35, 1.4], line: ['You are late. Supper is not.', 'Boots, Captain. This is a carpet.', 'Sit. Tell me one thing that is true.'] },
  market: { W: 11, D: 8.6, H: 3.7, gaps: [{ q: 1, u: 1.6, y: 1.5, w: 1.0, h: 1.1 }, { q: 3, u: 0, y: 1.5, w: 1.1, h: 1.1 }], eye: [-1.0, 1.66, -3.4], look: [1.25, 1.2, 1.5], line: ['Weighed twice, Captain, and only once in my favour.', 'Buy it here, sell it there. That is the whole of the law.', 'Sugar, silk, tobacco. Ask me what is cheap today.', 'If it is wet, I will know. If it is stolen, I will not ask.'] },
  shipyard: { W: 11, D: 8, H: 3.1, gaps: [{ q: 3, u: 0.4, y: 0.9, w: 1.8, h: 1.6 }, { q: 1, u: 0, y: 0.05, w: 2.6, h: 2.7, kind: 'door' }], eye: [-3.0, 1.7, -3.5], look: [-0.3, 1.2, 1.2], line: ['Oak remembers how it was cut. So do I.', 'She is weeping at the seams, Captain. I can stop that.', 'Bring her in on the flood and mind my slip.', 'Copper, cordage or canvas? One of them is killing your speed.'] },
  church: { W: 8, D: 12, H: 4.6, gaps: [{ q: 1, u: 2.4, y: 1.7, w: 0.9, h: 2.3 }, { q: 1, u: -1.4, y: 1.7, w: 0.9, h: 2.3 }, { q: 3, u: -2.4, y: 1.7, w: 0.9, h: 2.3 }, { q: 3, u: 1.4, y: 1.7, w: 0.9, h: 2.3 }], eye: [-0.1, 1.7, -2.4], look: [1.5, 1.6, 4.0], line: ['God hears sailors best. They shout.', 'Leave the sword by the font, my child.', 'I have buried better men than you, and worse.', 'The poor box has a hole in it. I have prayed on the matter.'] },
  chapel: { W: 8, D: 12, H: 4.6, gaps: [{ q: 1, u: 2.4, y: 1.7, w: 0.9, h: 2.3 }, { q: 1, u: -1.4, y: 1.7, w: 0.9, h: 2.3 }, { q: 3, u: -2.4, y: 1.7, w: 0.9, h: 2.3 }, { q: 3, u: 1.4, y: 1.7, w: 0.9, h: 2.3 }, { q: 0, u: 0, y: 1.5, w: 1.3, h: 2.3 }], eye: [-0.1, 1.7, -2.4], look: [1.5, 1.6, 4.0], line: ['Hats off, Captain. The Almighty has excellent eyesight.', 'The sermon is two hours. I have made it shorter for the heat.', 'We keep no saints here. You must do your own asking.', 'The poor box has a hole in it. I have prayed on the matter.'] },
  prison: { W: 8, D: 7, H: 2.8, gaps: [{ q: 0, u: 0.4, y: 1.7, w: 0.8, h: 0.6, kind: 'bars' }], eye: [-1.4, 1.62, -3.0], look: [0.75, 1.15, 0.9], line: ['Visitors pay. Prisoners pay more.', 'Keep your hands off the bars.', 'That one sings. All night. You may have him.'] },
  cabin: { W: 8, D: 6.4, H: 2.35, gaps: [0, 1, 2, 3, 4].map((i) => ({ q: 0, u: -2.4 + i * 1.2, y: 0.75, w: 1.05, h: 1.35 })), eye: [-0.95, 1.55, -2.75], look: [1.05, 1.2, 1.2], line: ['The glass is steady, Captain, and the hands are fed.', 'Nothing on the horizon but more of it.', 'We are making our northing, sir. Slowly.', 'The cook asks about the hens. I said it was above me.'] },
  bohio: { W: 11, D: 11, H: 2.5, gaps: [], eye: [-0.95, 1.6, -3.4], look: [1.2, 1.15, 1.4], line: ['You come in a loud house of wood. Sit. Speak quietly.', 'We have traded with worse men. They are gone now.', 'The sea brought you. The sea may take you back.', 'Eat first. Then say what you want.'] },
};

const softMat = (scene, name, color, alpha = 1, add = false) => { const m = new StandardMaterial(name, scene); m.disableLighting = true; m.emissiveColor = color; m.diffuseColor = m.specularColor = Color3.Black(); m.alpha = alpha; m.backFaceCulling = false; if (add) { m.alphaMode = 1; m.disableDepthWrite = true; } m.fogEnabled = false; return m; };
function drawn(scene, name, w, h, paint) { const t = new DynamicTexture(name, { width: w, height: h }, scene, true), c = t.getContext(); paint(c, w, h); t.update(); return t; }

// Painted on the boards as it was read out: the Authorised Version, and the Statenvertaling.
const PAINTED_HEAD = 'EXODUS XX', PAINTED_LAW = [['Thou shalt have no other gods before me', 'Thou shalt not make unto thee any graven image', 'Thou shalt not take the Name of the LORD thy God in vain', 'Remember the Sabbath day, to keep it holy', 'Honour thy father and thy mother', 'Thou shalt not kill', 'Thou shalt not commit adultery', 'Thou shalt not steal', 'Thou shalt not bear false witness against thy neighbour', 'Thou shalt not covet'],
  ['Gij zult geen andere goden voor Mijn aangezicht hebben', 'Gij zult u geen gesneden beeld maken', 'Gij zult den Naam des HEEREN uws Gods niet ijdellijk gebruiken', 'Gedenkt den sabbatdag, dat gij dien heiligt', 'Eert uw vader en uw moeder', 'Gij zult niet doodslaan', 'Gij zult niet echtbreken', 'Gij zult niet stelen', 'Gij zult geen valse getuigenis spreken tegen uw naaste', 'Gij zult niet begeren']];

/** Which room a panel belongs to at this port; null where there is none. */
export function roomFor(panel, port) {
  if (!port || !SPEC[panel]) return null;
  if (port.type === 'village' || port.owner === 'Native') return panel === 'church' || panel === 'prison' ? null : 'bohio';
  if (port.type === 'mission' && panel === 'governor') return 'church';
  if (panel === 'church' && reformed(port)) return 'chapel';
  return panel;
}

/** One company for every room there is: making ten people afresh at each visit stopped the picture for a sixth of a second. */
const COMPANY = new WeakMap();
const company = (scene) => { let c = COMPANY.get(scene); if (!c) COMPANY.set(scene, c = new Crowd(scene, { indoors: true })); return c; };
/** Who will be found in a room, without building it. */
function companyOf(kind, port) {
  const who = new Set(), rng = new RNG(port.id, `room-${kind}`), S = SPEC[kind], nobody = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : nobody), apply: () => nobody, set: () => true }); let n = 0;
  const person = (role, x, z, yaw, state, { female = false, name = '', look = null } = {}) => { const o = { kind: role, name: `${kind}_${port.id}_${name || n}`, female, ...look }; n++; who.add(o.person || personFor(o.kind, o.female, hashSeed(o.name))); return nobody; };
  try { ROOMS[kind]({ k: new Kit(), f: new PropField(), rng, ...S, kind, port, person, guest: null, fires: [], lamps: [], flags: [], spot() {}, walk() {}, hang() {} }, port); } catch (err) { console.warn('no roster for', kind, err); }
  return who;
}
/** Call now and then while the captain is about the town: the people of its rooms are got ready a piece at a time. */
export function readyRooms(scene, port) {
  if (!peopleReady()) return; const c = company(scene);
  if (c.town !== port.id) { c.town = port.id; const all = new Set(); for (const panel of ['tavern', 'governor', 'market', 'shipyard', 'church', 'prison']) { const kind = roomFor(panel, port); if (kind) for (const w of companyOf(kind, port)) all.add(w); } c.retain(all); c.due = [...all]; }
  while (c.due.length && c.groups.has(c.due[0])) c.due.shift(); if (c.due.length && c.warm(c.due[0])) c.due.shift();
}

export function buildRoom(scene, kind, port, { daylight = 1, guest = null, hull = 1, wife = null } = {}) {
  const S = SPEC[kind], rng = new RNG(port.id, `room-${kind}`), root = new TransformNode(`room_${kind}_${port.id}`, scene); root.position.copyFrom(AT);
  const k = new Kit(), f = new PropField(), throng = peopleReady() ? company(scene) : null, folk = [], walkers = [], own = [], lamps = [], fires = [];
  const person = (role, x, z, yaw, state, { host = false, female = false, y = 0, drinks = false, name = '', look = null } = {}) => {
    const o = { kind: role, name: `${kind}_${port.id}_${name || folk.length}`, female }; let c; o.color = role === 'guard' || role === 'soldier' ? NATION_UNIFORMS[port.owner]?.coat : wardrobeDye(role, o.name); if (look) Object.assign(o, look);
    if (!throng || (host && ['cabin', 'home'].includes(kind))) { c = createCharacter(scene, { ...o, minimalGear: true }); own.push(c); } else c = throng.actor(o);
    c.root.parent = root; c.setPosition(x, y, z); c.setRotation(yaw); c.setBaseState?.(state === 'sitGround' ? 'workPlant' : state); folk.push({ c, role, host, drinks, state, next: 3 + rng.next() * 12, x, z, yaw }); return c;
  };
  const r = { k, f, rng, ...S, kind, port, person, guest, wife, fires, lamps, flags: [], spot() {}, walk: (c, path, state = 'walk') => walkers.push({ c, path, i: 0, x: path[0][0], z: path[0][1], yaw: 0, state, rest: 0 }),
    hang: (x, z, y) => { k.beam('iron', [x, S.H - 0.2, z], [x, y + 0.3, z], 0.015); f.add('lantern', x, y, z, 0.4); k.cyl('flame', x, y + 0.08, z, 0.018, 0.004, 0.09, 6); lamps.push([x, y + 0.05, z]); } };
  ROOMS[kind](r, port); k.build(scene, root, `room_${kind}`); if (propsReady()) f.build(scene, root, `room_${kind}`);

  // Daylight behind the windows, and the shafts it throws across the room.
  const mats = [], sky = softMat(scene, 'roomSky', new Color3(0.95 * daylight + 0.01, 1.02 * daylight + 0.015, 1.05 * daylight + 0.03)); mats.push(sky);
  const shaftTex = drawn(scene, 'roomShaft', 64, 128, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#fff'); g.addColorStop(1, '#000'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'multiply'; const e = c.createLinearGradient(0, 0, w, 0); e.addColorStop(0, '#000'); e.addColorStop(0.3, '#fff'); e.addColorStop(0.7, '#fff'); e.addColorStop(1, '#000'); c.fillStyle = e; c.fillRect(0, 0, w, h); });
  const shaft = softMat(scene, 'roomShaftMat', Color3.Black(), 0.99, true); shaft.emissiveTexture = shaftTex; shaft.emissiveColor = Color3.Black(); shaftTex.level = 0.11 * daylight; mats.push(shaft);
  const wallAt = { 0: (u, y, o) => [-u, y, S.D / 2 - o], 1: (u, y, o) => [S.W / 2 - o, y, u], 2: (u, y, o) => [u, y, -S.D / 2 + o], 3: (u, y, o) => [-S.W / 2 + o, y, -u] };
  const quad = (name, pts, mat) => { const m = MeshBuilder.CreateRibbon(name, { pathArray: [[new Vector3(...pts[0]), new Vector3(...pts[1])], [new Vector3(...pts[3]), new Vector3(...pts[2])]], sideOrientation: 2 }, scene); m.material = mat; m.parent = root; m.isPickable = false; m.metadata = { noMerge: true }; return m; };
  for (const g of S.gaps) {
    const P = wallAt[g.q], a = g.u - g.w / 2, b = g.u + g.w / 2; quad('roomDay', [P(a, g.y, -0.31), P(b, g.y, -0.31), P(b, g.y + g.h, -0.31), P(a, g.y + g.h, -0.31)], sky);
    if (daylight > 0.25) for (let i = 0; i < 3; i++) { const u = a + g.w * (i + 0.5) / 3, w = g.w * 0.3, y1 = g.y + g.h, fall = Math.min(3.4, y1 * 1.25), m = quad('roomShaft', [P(u - w, y1, 0), P(u + w, y1, 0), P(u + w, 0.02, fall), P(u - w, 0.02, fall)], shaft); m.setVerticesData('uv', [0, 1, 1, 1, 0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0]); }
  }
  // Fire: licking tongues that never repeat.
  const flameTex = drawn(scene, 'roomFlame', 64, 128, (c, w, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); for (let i = 0; i < 26; i++) { const y = h - i * 4.4, q = Math.sin((i + 3) / 29 * Math.PI) * 21, g = c.createRadialGradient(w / 2, y, 1, w / 2, y, q + 1); g.addColorStop(0, i < 13 ? 'rgba(255,190,86,.5)' : 'rgba(255,120,30,.32)'); g.addColorStop(1, 'rgba(120,20,0,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); } });
  const flameMat = softMat(scene, 'roomFlameMat', Color3.Black(), 0.99, true); flameMat.emissiveTexture = flameTex; mats.push(flameMat); const tongues = [];
  for (const [x, y, z] of fires) for (let i = 0; i < 6; i++) { const m = MeshBuilder.CreatePlane('roomTongue', { width: 0.34, height: 0.7, sideOrientation: 2 }, scene); m.parent = root; m.position.set(x + (kind === 'bohio' ? (i - 2.5) * 0.08 : (i % 2) * 0.12), y + 0.3, z + (i - 2.5) * 0.13 * (kind === 'bohio' ? 0.4 : 1)); m.billboardMode = 2; m.material = flameMat; m.isPickable = false; m.metadata = { noMerge: true }; tongues.push({ m, y: y + 0.02, p: i * 1.7 }); }
  // Pictures: the inn's board, the sitter over the desk, the chart and the draught.
  const hung = ([x, y, z, w, h], tex, flat = false, yaw = 0) => { const m = MeshBuilder.CreatePlane('roomPicture', { width: w, height: h }, scene), mt = new StandardMaterial('roomPictureMat', scene); mt.diffuseTexture = tex; mt.specularColor = Color3.Black(); mats.push(mt); m.material = mt; m.parent = root; m.position.set(x, y, z); if (flat) { m.rotation.x = Math.PI / 2; m.rotation.y = yaw; } m.isPickable = false; m.metadata = { noMerge: true }; };
  const coast = (c, w, h) => { c.fillStyle = '#d9c79a'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(70,45,20,.35)'; for (let i = 0; i < 12; i++) { c.beginPath(); c.moveTo(w * 0.7, h * 0.3); c.lineTo(w * 0.7 + Math.cos(i * 0.52) * w * 1.4, h * 0.3 + Math.sin(i * 0.52) * h * 1.4); c.stroke(); } const q = new RNG(port.id, 'chart'); for (let n = 0; n < 9; n++) { const x = q.next() * w, y = q.next() * h, s = 14 + q.next() * 60; c.beginPath(); for (let i = 0; i <= 26; i++) { const a = i / 26 * TAU, d = s * (0.65 + 0.35 * Math.sin(a * 3 + n) + q.next() * 0.16); c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * d * 1.5, y + Math.sin(a) * d * 0.7); } c.fillStyle = 'rgba(150,110,55,.5)'; c.fill(); c.strokeStyle = '#4a2f16'; c.lineWidth = 2; c.stroke(); } c.strokeStyle = '#4a2f16'; c.lineWidth = 5; c.strokeRect(8, 8, w - 16, h - 16); };
  if (r.sign) hung(r.sign, drawn(scene, 'innSign', 512, 270, (c, w, h) => { c.fillStyle = '#7d6038'; c.fillRect(0, 0, w, h); c.strokeStyle = '#2a1a0c'; c.lineWidth = 10; c.strokeRect(12, 12, w - 24, h - 24); c.fillStyle = '#1e1208'; c.textAlign = 'center'; const words = r.sign[5]; let s = 72; do { c.font = `700 ${s}px Georgia, serif`; s -= 4; } while (c.measureText(words).width > w - 70 && s > 20); c.fillText(words, w / 2, h / 2 + s / 3); }));
  if (r.chart) hung(r.chart, drawn(scene, 'deskChart', 384, 560, coast), true);
  if (r.plan) hung(r.plan, drawn(scene, 'draught', 512, 256, (c, w, h) => { c.fillStyle = '#dccb9c'; c.fillRect(0, 0, w, h); c.strokeStyle = '#3b2715'; c.lineWidth = 2; for (let j = 0; j < 7; j++) { c.beginPath(); c.moveTo(40, 60 + j * 5); c.quadraticCurveTo(w / 2, 100 + j * 17, w - 40, 50 + j * 4); c.stroke(); } for (let i = 0; i < 22; i++) { c.beginPath(); c.moveTo(50 + i * 19, 62); c.lineTo(50 + i * 19, 130 + Math.sin(i / 21 * Math.PI) * 36); c.stroke(); } for (const x of [150, 270, 390]) { c.beginPath(); c.moveTo(x, 70); c.lineTo(x, 10); c.stroke(); } }), true, r.plan[5]);
  if (r.law) r.law.forEach((at, i) => hung(at, drawn(scene, `law${i}`, 490, 780, (c, w, h) => {
    c.fillStyle = '#0d0b0a'; c.fillRect(0, 0, w, h); c.fillStyle = c.strokeStyle = '#f0c868'; c.textAlign = 'center'; c.font = '600 44px Georgia, serif'; c.fillText(PAINTED_HEAD, w / 2, 62); c.beginPath(); c.moveTo(110, 82); c.lineTo(w - 110, 82); c.stroke();
    let y = 128; PAINTED_LAW[port.owner === 'Netherlands' ? 1 : 0].slice(i * 5, i * 5 + 5).forEach((t, n) => { c.font = '600 27px Georgia, serif'; c.fillText(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][i * 5 + n], w / 2, y); y += 32; c.font = '25px Georgia, serif'; let line = ''; for (const q of t.split(' ')) { if (c.measureText(`${line} ${q}`).width > w - 60) { c.fillText(line, w / 2, y); y += 29; line = q; } else line = line ? `${line} ${q}` : q; } c.fillText(line, w / 2, y); y += 44; });
  })));
  if (r.portrait) hung(r.portrait, new Texture(canvasUrl(gallery(port.id, 1)[0]), scene)); // painted by tools/build-portraits.py
  for (const [x, y, z] of r.flags) { const fl = createFlag(scene, port.owner, { width: 1.05, height: 0.66 }); fl.parent = root; fl.position.set(x, y + 0.45, z); fl.rotation.z = -Math.PI / 2; }

  // Four lights: the window, the fire, lamps as there is room for them, and what falls from behind the captain.
  const lights = [], light = (p, col, power, range, flick) => { const l = new PointLight(`roomLight${lights.length}`, new Vector3(...p), scene); l.parent = root; l.diffuse = col; l.specular = col.scale(0.6); l.range = range; l.metadata = { power, flick }; lights.push(l); return l; };
  const win = S.gaps[0]; if (win && daylight > 0.08) { const p = wallAt[win.q](win.u, win.y + win.h * 0.6, 1.0); light(p, new Color3(0.82, 0.92, 1), 26 * daylight, 14, 0); }
  for (const p of fires) light([p[0] + (kind === 'bohio' ? 0 : 0.65), p[1] + 0.65, p[2]], new Color3(1, 0.5, 0.18), kind === 'bohio' ? 26 : 17, 13, 1);
  for (const p of lamps.slice(0, 3 - Math.min(3, lights.length))) light([p[0], p[1] - 0.15, p[2]], new Color3(1, 0.7, 0.38), kind === 'church' || kind === 'chapel' ? 8 : 15, 12, 0.3);
  light([S.eye[0] - 0.6, 2.2, S.eye[2] + 0.9], new Color3(1, 0.86, 0.7), kind === 'shipyard' ? 9 : 5.5, 11, 0); // tarred planks drink the light
  while (lights.length < 4) light([0, S.H, 0], Color3.Black(), 0, 1, 0); // always four, dark or not: with the same number every room shares the same shaders
  // Nobody stands so near a lamp that his shirt burns out: the lamps are turned down until he can be looked at.
  const keeper = folk.find((p) => p.host) || folk[0], hx = keeper?.x ?? S.look[0], hz = keeper?.z ?? S.look[2];
  for (const l of lights) { const d2 = (l.position.x - hx) ** 2 + (l.position.y - 1.5) ** 2 + (l.position.z - hz) ** 2; l.metadata.power = Math.min(l.metadata.power, Math.max(l.metadata.power * 0.4, 3.2 * Math.max(d2, 0.5))); }
  // One light throws the shadows: the window by day, a lamp after dark. Of those there are, the one that falls across him from the side and a little before.
  const eyeward = Math.atan2(S.eye[0] - hx, S.eye[2] - hz), aside = (p) => Math.abs(Math.abs(Math.atan2(Math.sin(Math.atan2(p[0] - hx, p[2] - hz) - eyeward), Math.cos(Math.atan2(p[0] - hx, p[2] - hz) - eyeward))) - 0.95);
  const from = (daylight > 0.25 ? S.gaps.map((g) => wallAt[g.q](g.u, g.y + g.h * 0.85, 0)) : lamps).filter((p) => aside(p) < 0.6).sort((a, b) => aside(a) - aside(b))[0] || [hx + Math.sin(eyeward - 0.95) * 3, 3.2, hz + Math.cos(eyeward - 0.95) * 3];
  const beam = new Vector3(hx - from[0], 0, hz - from[2]); beam.normalize(); beam.y = -0.62; beam.normalize(); const beamColor = daylight > 0.25 ? new Color3(1, 0.95, 0.86) : new Color3(1, 0.72, 0.42), beamPower = daylight > 0.25 ? 0.5 + 1.3 * daylight : 0.95;
  // The sun stays on at no strength: with it gone every light moves up a slot, and materials built for one kind of light are handed another.
  const sun = scene.lights.find((l) => l.getClassName() === 'DirectionalLight' && l.isEnabled()), away = scene.lights.filter((l) => !lights.includes(l) && l !== sun && l.getClassName() !== 'HemisphericLight' && l.isEnabled()); for (const l of away) l.setEnabled(false);
  const hemi = scene.lights.find((l) => l.getClassName() === 'HemisphericLight'), envWas = scene.environmentIntensity;
  // What is in the hands of the people who came with something in them.
  const lit = guest?.rising && throng ? new Held(scene, root) : null, blades = lit ? new Arms(scene, 'cutlass', 6) : null, mh = new Matrix(), at = new Vector3(), up = new Quaternion();
  let t = 0; const eye = new Vector3(...S.eye).addInPlace(AT), look = new Vector3(...S.look).addInPlace(AT);
  return {
    root, kind, eye, look, folk, casters: () => [...(throng ? [...new Set(folk.map((p) => p.c.group).filter(Boolean))].flatMap((g) => [0, 1, 3].map((i) => g.lods[i].mesh)) : []), ...own.flatMap((c) => c.root.getChildMeshes()), ...root.getChildMeshes().filter((m) => /prop/i.test(m.name))], line: guest?.line || rng.pick(kind === 'bohio' && strangers(port) ? ['Mind the hammock. It has a man in it.', 'You are the first sail since the rains.', 'Eat. Then tell us who is king.'] : kind === 'governor' && port.owner === 'Pirate' ? ['One vote a man, Captain. Two if he brought the rum.', 'Articles first. Business after.', 'Kings hang us for what they pay admirals to do.', 'Speak up. The council is drunk, not deaf.'] : S.line.filter((l) => hull < 0.75 || !/at the seams/.test(l))),
    update(dt) {
      t += dt; scene.environmentIntensity = 0.2 + 0.16 * daylight; if (hemi) hemi.intensity = 0.14 + 0.24 * daylight; if (sun) { sun.direction = beam; sun.position.copyFrom(eye).subtractInPlace(beam.scale(60)); sun.diffuse.copyFrom(beamColor); sun.intensity = beamPower; }
      for (const l of lights) { const { power, flick } = l.metadata; l.intensity = power * (1 + flick * (Math.sin(t * 9.1) * 0.06 + Math.sin(t * 23.7) * 0.05 + Math.sin(t * 41.3) * 0.03)); }
      for (const q of tongues) { const h = 0.75 + 0.35 * Math.sin(t * 7.3 + q.p * 2.1) + 0.2 * Math.sin(t * 15.7 + q.p); q.m.scaling.set(0.85 + 0.2 * Math.sin(t * 9 + q.p), h, 1); q.m.position.y = q.y + 0.33 * h; }
      for (const w of walkers) { // round the tables, pausing at each
        const [X, Z] = w.path[w.i], dx = X - w.x, dz = Z - w.z, d = Math.hypot(dx, dz); if (w.rest > 0) { w.rest -= dt; if (w.rest <= 0) w.c.setState(w.state); continue; }
        if (d < 0.08) { w.i = (w.i + 1) % w.path.length; w.rest = 0.6 + rng.next() * 2.4; w.c.setState('idle'); continue; }
        const v = Math.min(d, dt * 1.05); w.x += dx / d * v; w.z += dz / d * v; let turn = Math.atan2(dx, dz) - w.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); w.yaw += turn * Math.min(1, dt * 6); w.c.setPosition(w.x, 0, w.z); w.c.setRotation(w.yaw);
      }
      for (const p of folk) { p.next -= dt; if (p.drinks && p.next <= 0 && !p.c.crowdOnly) { p.next = 9 + rng.next() * 16; } p.c.update(dt, 0, 0); }
      throng?.render(scene.activeCamera, 60);
      if (lit) { lit.begin(); blades.begin(); for (const p of folk) { if (p.host) continue; if (p.state === 'guardUp') blades.put(p.c.gripMatrix('sword', mh)); else if (p.state === 'workLantern') { p.c.handMatrix('r', mh).getTranslationToRef(at); at.y -= 0.32; Quaternion.RotationYawPitchRollToRef(p.yaw, 0, 0, up); Matrix.ComposeToRef(new Vector3(0.9, 0.9, 0.9), up, at, mh); lit.put('lantern', mh); } } lit.end(); blades.end(); }
    },
    dispose() {
      scene.environmentIntensity = envWas; for (const p of folk) p.c.dispose?.(); throng?.hide(); lit?.dispose(); blades?.dispose(); for (const l of lights) l.dispose(); for (const l of away) if (!l.isDisposed?.()) l.setEnabled(true);
      root.dispose(false, false); for (const m of mats) m.dispose(false, true);
    },
  };
}
