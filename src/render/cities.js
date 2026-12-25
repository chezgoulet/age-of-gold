// The four lost cities, each as its own people built it.
//   Xibalba: pale Maya limestone, steep and narrow under a tall pierced comb, gone to moss and fig roots;
//     a ball court on one side, on the other a stair going down into black water.
//   Templo del Sol: black Aztec basalt in a few huge tiers behind a wide stair, red and bone-white paint,
//     braziers that still smoke, a skull rack and a hall of stone warriors.
//   Ciudad de Oro: honey limestone, red paint and gold leaf, hardly broken; a causeway over the river that
//     hid it, a palace with its tower, a round house for watching the sky.
//   Templo de la Luna: grey Inca granite fitted without mortar, low wide terraces, leaning doorways and
//     niches, a round tower under a great stone moon, a moon-shaped pool and roofless gabled houses.
// Coordinates are the site's own: the avenue comes down +z, the pyramid stands at z = PZ.
import { VertexBuffer, VertexData, DynamicTexture } from '@babylonjs/core';
import { Mason } from './masonry.js';
import { onFace } from '../sim/ascent.js';

const TAU = Math.PI * 2, mul = (c, k) => c.map((v) => v * k), GOLD = [1, 0.98, 0.9], DARK = [0.05, 0.05, 0.045], EARTH = [0.34, 0.29, 0.22];
// tone: how light the stones run; course and len: metres; jitter: how far courses wander (Inca work only);
// puff: how much a face swells; damp: what wants to grow; keep: how much paint is left.
export const LOOKS = {
  xibalba: { tone: [0.80, 1.1], course: [0.42, 0.56], len: [0.6, 1.25], jitter: 0, edge: 0.05, puff: 0.16, damp: 0.6, drop: 0.035, moss: [0.085, 0.13, 0.035], streak: 0.62, paint: [0.36, 0.09, 0.055], keep: -0.12, lum: 0.36, lichen: 0.7, rough: 0.93, water: [0.004, 0.018, 0.016], green: 1.5 },
  templo_sol: { tone: [1.15, 1.65], course: [0.36, 0.5], len: [0.5, 1.05], jitter: 0, edge: 0.04, puff: 0.12, damp: 0.2, drop: 0.012, moss: [0.075, 0.085, 0.03], streak: 0.3, paint: [0.19, 0.028, 0.018], keep: -0.02, lum: 0.075, lichen: 0.1, rough: 0.82, water: [0.01, 0.01, 0.01], green: 0.3 },
  ciudad_oro: { tone: [0.86, 1.1], course: [0.4, 0.52], len: [0.7, 1.4], jitter: 0, edge: 0.03, puff: 0.08, damp: 0.3, drop: 0.006, moss: [0.085, 0.12, 0.03], streak: 0.25, paint: [0.27, 0.05, 0.026], keep: 0.055, lum: 0.34, lichen: 0.2, rough: 0.9, water: [0.012, 0.04, 0.032], green: 0.7 },
  templo_luna: { tone: [0.84, 1.12], course: [0.5, 0.86], len: [0.75, 1.6], jitter: 0.13, edge: 0.075, puff: 0.36, damp: 0.34, drop: 0, moss: [0.10, 0.125, 0.045], streak: 0.3, paint: [0.6, 0.6, 0.58], keep: 0, lum: 0.32, lichen: 1, rough: 0.8, water: [0.008, 0.02, 0.035], green: 0.8 },
};
for (const id of Object.keys(LOOKS)) LOOKS[id].id = id;
export const lookOf = (city) => LOOKS[city.id] || LOOKS.xibalba;

const POOL = { xibalba: { x: -27, z: -3.4, r: 5.4, level: 0.75 }, templo_luna: { x: -26.5, z: -3.4, r: 5, level: 1.95 } };
const CANAL = { z: 42, half: 2.5, road: 4.4, end: 25, level: 1.35 };
/** What stands on the open ground of a city besides its pyramid: solid boxes, for feet, trees and the lens. `h` is height. */
export function groundsOf(city) {
  const out = [-1, 1].map((e) => ({ x: e * 29, z: 4.6, w: 19, d: 2.2, h: 3 })), S = (x, z, w, d, h) => out.push({ x, z, w, d, h });
  if (city.id === 'xibalba') { S(27, -8.4, 17, 2.6, 3.4); S(27, 2.3, 17, 2.4, 3.4); const p = POOL.xibalba; for (const [x, z, w, d] of [[-1.2, 0, 8.2, 10.4], [2.6, -3.4, 3.4, 3.6], [2.6, 3.4, 3.4, 3.6]]) S(p.x + x, p.z + z, w, d, -3); }
  if (city.id === 'templo_sol') { S(-26, -4, 12, 5, 4); S(27, -7.8, 20, 1.6, 4.5); for (let i = 0; i < 6; i++) for (const z of [-4.6, -0.6]) S(19 + i * 3.2, z, 1.1, 1.1, i % 4 === 2 ? 1.6 : 4.2); }
  if (city.id === 'ciudad_oro') { S(28.5, -5.6, 18, 6.4, 6.5); S(-27, -3.6, 9.2, 9.2, 6.5); for (const e of [-1, 1]) S(e * (CANAL.road + 17), CANAL.z, 34, CANAL.half * 2 + 0.6, -3); }
  if (city.id === 'templo_luna') { const p = POOL.templo_luna; S(p.x, p.z, 9.6, 9.6, 0.6); for (const x of [19.5, 27, 34.5]) { S(x, -8.6, 6, 0.7, 4); for (const e of [-1, 1]) S(x + e * 2.7, -6, 0.7, 5.4, 3); } }
  return out;
}
const rimOf = (cell) => POOL.xibalba.r + cell * 1.85, STEPS = 12, stepDown = (i, Y) => Y + 0.025 - i * 0.24;
/** The steps down to the water of Xibalba, for feet: a height, or null where the ground itself will do. */
export function stepsAt(city, cell, Y, x, z) {
  const p = POOL.xibalba; if (city.id !== 'xibalba' || Math.abs(z - p.z) > 1.7) return null; const i = Math.floor((p.x + rimOf(cell) + 0.03 - x) / 0.42); return i >= 0 && x > p.x ? stepDown(Math.min(i, STEPS - 1), Y) : null;
}
export const clearOf = (city) => (POOL[city.id] ? [{ x: POOL[city.id].x, z: POOL[city.id].z, r: 9.5 }] : []);
/** Ground cut away for water. Returns the new height at a place, or null to leave it. */
function cutOf(city, cell) {
  const p = POOL[city.id]; if (city.id === 'xibalba') return (x, z) => (Math.hypot(x - p.x, z - p.z) < p.r + cell * 0.32 || (x > p.x && x < p.x + rimOf(cell) - cell && Math.abs(z - p.z) < 1.9) ? -5 : null);
  if (city.id === 'ciudad_oro') return (x, z) => (Math.abs(z - CANAL.z) < CANAL.half + cell * 0.3 && Math.abs(x) > CANAL.road + cell * 0.2 && Math.abs(x) < CANAL.end + 10 ? -3 : null); return null;
}
export function sink(city, grid, mesh) {
  const cut = cutOf(city, grid.cell); if (!cut) return; const w = grid.n + 1, pos = mesh.getVerticesData(VertexBuffer.PositionKind), nrm = mesh.getVerticesData(VertexBuffer.NormalKind), H = grid.h; let any = false;
  for (let k = 0; k < H.length; k++) { const y = H[k] > 0.5 ? cut(pos[k * 3], pos[k * 3 + 2]) : null; if (y != null) { H[k] = pos[k * 3 + 1] = y; any = true; } }
  if (!any) return; VertexData.ComputeNormals(pos, mesh.getIndices(), nrm); mesh.setVerticesData(VertexBuffer.PositionKind, pos); mesh.setVerticesData(VertexBuffer.NormalKind, nrm);
}

// ---- Parts every mason knows ----
const upright = (z, off = () => 0) => (u, v, o) => [u, v, z + off(v) + o];
/** Courses of squared blocks along x, `H(u)` high, `t` thick: a wall seen from both sides, broken where it is low. */
function courses(k, x0, x1, z, t, H, { h = 0.5, len = [0.8, 1.6], paint = null, damp = null, y0 = 0 } = {}) {
  const r = k.r, D = k.look.damp;
  for (let y = y0, n = 0; y < y0 + 14; y += h, n++) { let any = false;
    for (let x = x0 + (n % 2 ? -r.float(0.2, len[0] * 0.6) : 0); x < x1 - 0.05;) { let e = x + r.float(len[0], len[1]); if (x1 - e < len[0] * 0.5) e = x1; const a = Math.max(x, x0), b = Math.min(e, x1), m = (a + b) / 2; x = e; if (y + h * 0.6 > H(m)) continue; any = true;
      const open = y + h * 1.6 > Math.min(H(a + 0.05), H(b - 0.05), H(m)), ends = `${a > x0 + 0.05 && y + h * 0.6 <= H(a - 0.5) ? 'l' : ''}${b < x1 - 0.05 && y + h * 0.6 <= H(b + 0.5) ? 'r' : ''}`, g = damp ?? D;
      k.block(m, y + h / 2, z + r.float(-0.02, 0.02), b - a, h, t + r.float(-0.03, 0.03), { skip: `u${open ? '' : 't'}${ends}`, c: k.look.edge * 0.8, paint: paint?.(m, y + h / 2), ao: 0.5, damp: (q) => g * (0.35 + 0.75 * Math.exp(-(q[1] - y0) * 1.6) + (open ? 0.5 : 0) * (q[1] > y + h * 0.7 ? 1 : 0)) });
      const c0 = Math.max(x0 + 0.03, a - 0.06), c1 = Math.min(x1 - 0.03, b + 0.06), y1 = y + h - (open ? 0.06 : -0.06), was = k.damp; k.damp = 0; for (const e of [-1, 1]) k.poly('stone', [[c0, y - 0.05, z + e * (t / 2 - 0.09)], [c1, y - 0.05, z + e * (t / 2 - 0.09)], [c1, y1, z + e * (t / 2 - 0.09)], [c0, y1, z + e * (t / 2 - 0.09)]], [0, 0, e], [0.13, 0.115, 0.095]); k.damp = was; }
    if (!any) break; }
}
/** Flags laid over a rectangle of ground, unevenly, with earth and grass between. */
function paving(k, x0, x1, z0, z1, y, { drop = 0, skip = null, ...o } = {}) {
  const cx = (x0 + x1) / 2, w = (x1 - x0) / 2, was = k.damp; y += 0.015; k.damp = Math.min(0.75, k.look.damp * 1.1 + 0.12); if (!skip) k.poly('stone', [[x0, y - 0.022, z0], [x1, y - 0.022, z0], [x1, y - 0.022, z1], [x0, y - 0.022, z1]], [0, 1, 0], EARTH); k.damp = was;
  k.wall(w, z1 - z0, (u, v, q) => [cx + u, y + q, z0 + v], { course: [0.7, 1.15], len: [0.7, 1.5], proud: 0.012, edge: 0.03, drop, back: false, damp: (u, v) => k.look.damp * (0.5 + 0.35 * Math.sin(u * 0.9 + v * 0.7) * Math.sin(v * 0.43 - u * 0.31) + Math.min(0.3, Math.max(0, Math.abs(cx + u) - 2.5) * 0.05)), skip: skip ? (a, b, c, d) => skip(cx + (a + b) / 2, z0 + (c + d) / 2) : null, ...o });
}
const heap = (k, x, y, z, R, n, H = R * 0.4) => { const r = k.r; for (let i = 0; i < n; i++) { const a = r.float(0, TAU), q = Math.sqrt(r.next()), s = r.float(0.25, 0.85) * (1 - q * 0.35); k.block(x + Math.cos(a) * q * R, y + H * (1 - q) * r.float(0.5, 1) + s * 0.18, z + Math.sin(a) * q * R, s * r.float(1, 1.7), s * 0.7, s, { rot: [r.float(0, TAU), r.float(-0.5, 0.5), r.float(-0.5, 0.5)], damp: k.look.damp * r.float(0.5, 1.2) }); } };
/** Skull of stone on a pole or a wall: brow, cheek, jaw and the dark of the eyes. Looks along `e` z. */
function skullHead(k, x, y, z, s, e = 1) {
  const t = mul([4.6, 4.4, 3.9], k.r.float(0.75, 1.05)), N = 8, C = [];
  for (let i = 0; i <= 4; i++) { const a = i / 4 * Math.PI, R = Math.sin(a) * s * 0.5, Y = y + s * 0.08 - Math.cos(a) * s * 0.42; C.push(Array.from({ length: N }, (_, j) => { const b = j / N * TAU; return [x + Math.cos(b) * R * 0.88, Y, z + Math.sin(b) * R]; })); }
  for (let i = 0; i < 4; i++) for (let j = 0; j < N; j++) { const q = [C[i][j], C[i][(j + 1) % N], C[i + 1][(j + 1) % N], C[i + 1][j]], c = [x, y + s * 0.08, z], o = (p) => { const v = p.map((a, n) => a - c[n]), l = Math.hypot(...v) || 1; return v.map((a) => a / l); }, use = i === 0 ? [q[0], q[2], q[3]] : i === 3 ? [q[0], q[1], q[2]] : q; k.poly('stone', use, o(q[0].map((v, n) => (v + q[2][n]) / 2)), t, { round: use.map(o) }); }
  { const J = (w, Y, a, b) => [[x - w, Y, z + e * a], [x + w, Y, z + e * a], [x + w, Y, z + e * b], [x - w, Y, z + e * b]]; k.hexa(J(s * 0.17, y - s * 0.52, 0.16 * s, 0.4 * s), J(s * 0.25, y - s * 0.22, 0.04 * s, 0.42 * s), { tint: mul(t, 0.9) }); } for (const q of [-1, 1]) k.box('timber', x + q * s * 0.17, y + s * 0.04, z + e * s * 0.455, s * 0.19, s * 0.19, s * 0.05, [0.02, 0.018, 0.015]); k.box('timber', x, y - s * 0.38, z + e * s * 0.415, s * 0.4, s * 0.02, s * 0.01, [0.02, 0.018, 0.015]);
}
/** A serpent's head thrust out along +z from the foot of a balustrade, jaws open. */
function serpentHead(k, x, y, z, s, tint) {
  const T = (f) => mul(tint, f), Q = (x0, x1, Y, z0, z1) => [[x - x0, Y, z + z0], [x + x0, Y, z + z0], [x + x1, Y, z + z1], [x - x1, Y, z + z1]].map(([a, b, c]) => [x + (a - x) * s, y + b * s, z + (c - z) * s]);
  k.hexa(Q(0.5, 0.42, 0.62, -0.6, 1.25), Q(0.44, 0.24, 1.22, -0.6, 0.95), { tint: T(1) }); k.hexa(Q(0.46, 0.34, 0, -0.6, 1.1), Q(0.44, 0.3, 0.26, -0.6, 1.0), { tint: T(0.92) }); k.hexa(Q(0.36, 0.26, 0.2, -0.6, 0.55), Q(0.36, 0.26, 0.7, -0.6, 0.55), { tint: [0.45, 0.1, 0.07] });
  k.hexa(Q(0.13, 0.1, 0.27, 0.2, 1.6), Q(0.12, 0.08, 0.33, 0.2, 1.55), { tint: [0.9, 0.16, 0.1] }); for (const e of [-1, 1]) {
    for (let i = 0; i < 4; i++) { const zz = 1.12 - i * 0.24, w = 0.40 + i * 0.02; k.cyl('stone', x + e * (w - 0.07) * s, y + 0.36 * s, z + zz * s, 0.012 * s, 0.055 * s, 0.28 * s, 7, [2.2, 2.1, 1.9], false); }
    k.cyl('stone', x + e * 0.38 * s, y + 0.9 * s, z + 0.28 * s, 0.17 * s, 0.13 * s, 0.24 * s, 12, T(1.15)); k.cyl('stone', x + e * 0.44 * s, y + 0.95 * s, z + 0.32 * s, 0.09 * s, 0.05 * s, 0.24 * s, 10, [0.14, 0.12, 0.1]);
    for (let i = 0; i < 6; i++) { const a = i * 0.36 - 0.35, c = Math.cos(a), d = Math.sin(a); k.hexa([[0.4, 0.1, -0.62], [0.4, 0.1, -0.42], [0.4, -0.1, -0.42], [0.4, -0.1, -0.62]].map(([u, v, w]) => [x + e * (u * c - v * d) * s, y + (0.62 + u * d + v * c) * s, z + w * s]), [[0.92, 0.06, -0.72], [0.92, 0.06, -0.6], [0.92, -0.06, -0.6], [0.92, -0.06, -0.72]].map(([u, v, w]) => [x + e * (u * c - v * d) * s, y + (0.62 + u * d + v * c) * s, z + w * s]), { tint: T(i % 2 ? 0.85 : 1.1) }); }
  }
}
/** A doorway or niche that narrows upward, as the Inca cut them: jambs, sill, lintel and the dark within. Looks along +z at `z`. */
function niche(k, x, y, z, w, h, deep, back = DARK) {
  const t = w * 0.8, P = (a, b, q) => [x + a, y + b, z - q]; for (const e of [-1, 1]) k.poly('stone', [P(e * w / 2, 0, 0), P(e * w / 2, 0, deep), P(e * t / 2, h, deep), P(e * t / 2, h, 0)], [-e, 0, 0], k.tone(0.7));
  k.poly('stone', [P(-w / 2, 0, 0), P(w / 2, 0, 0), P(w / 2, 0, deep), P(-w / 2, 0, deep)], [0, 1, 0], k.tone(0.85)); k.poly('stone', [P(-t / 2, h, 0), P(t / 2, h, 0), P(t / 2, h, deep), P(-t / 2, h, deep)], [0, -1, 0], k.tone(0.35)); k.poly('stone', [P(-w / 2, 0, deep), P(w / 2, 0, deep), P(t / 2, h, deep), P(-t / 2, h, deep)], [0, 0, 1], back);
}
/** Fitted stones with a row of niches let into them at `list`, between v0 and v1. */
function nicheWall(k, half, H, v0, v1, list, w, at, deep) {
  const h = v1 - v0, lean = w * 0.1; k.wall(half, v0, at); k.wall(half, H - v1, (u, v, o) => at(u, v1 + v, o)); let x = -half;
  for (const n of [...list, null]) { const a = x, b = n == null ? half : n - w / 2, c = (a + b) / 2, m = (b - a) / 2, la = a > -half ? lean : 0, lb = n == null ? 0 : lean; k.wall(m, h, (u, v, o) => at(c + u + (u > 0 ? lb : -la) * Math.abs(u) / m * v / h, v0 + v, o), { rows: Math.round(h / 0.55), voids: null }); if (n != null) { const p = at(n, v0, -0.03); niche(k, p[0], p[1], p[2], w, h, deep); x = n + w / 2; } }
}
const water = (k, pts, y) => { for (const q of pts) k.poly('water', q.map(([x, z]) => [x, y, z]), [0, 1, 0], [1, 1, 1], { exact: true, uv: q.map(([x, z]) => [x / 3.1, z / 3.1]) }); };
const ringOf = (n, f) => { for (let i = 0; i < n; i++) f(i / n * TAU, (i + 1) / n * TAU, i); };
/** A drum of masonry: wall stones laid round a circle. */
function drum(k, cx, cz, R, y0, H, { out = 1, open = null, paint = null, rows = null, batter = 0, seg = 10, damp, len } = {}) {
  ringOf(seg, (a, b) => { const m = (a + b) / 2, half = Math.PI * R / seg, S = Math.sin(m), C = Math.cos(m); k.wall(half, H, (u, v, o) => { const t = m + u / R, q = R - batter * v / H + o * out; return [cx + Math.sin(t) * q, y0 + v, cz + Math.cos(t) * q]; }, { paint, rows, damp, len, back: false, skip: open ? (u0, u1, v0, v1) => open(m + (u0 + u1) / 2 / R, (v0 + v1) / 2) : null }); });
}

// ---- The pyramid ----
// Bands of each tier from its foot: share of the height, how far it stands out below and above, and what it is.
const BANDS = {
  xibalba: () => [[0.62, 0.36, 0.12, 'stone'], [0.38, 0.24, 0.04, 'stone']], // an apron hangs over a sunk course
  templo_sol: (i) => [[0.76, 0.58, 0.1, 'stone'], [0.24, 0.16, 0.12, i % 2 ? 'a' : 'b']],
  ciudad_oro: (i) => [[0.2, 0.42, 0.36, 'stone'], [0.5, 0.24, 0.16, i % 3 === 1 ? 'b' : 'paint'], [0.3, 0.3, 0.06, 'stone']],
  templo_luna: () => [[1, 0.34, 0, 'stone']],
};
export const batterOf = (id) => BANDS[id](0)[0][1];
function pyramid(k, A, Y, PZ) {
  const { look, r } = k, id = look.id, { tiers, rise, step, stair, rail, foot, plan } = A, edge = (i) => A.edge(i), D = look.damp, W = stair + rail;
  for (let i = 0; i < tiers; i++) for (let q = 0; q < 4; q++) {
    k.place(0, Y, PZ, q); let y = i * rise; const behind = q === 0 && !plan.broken.includes(i), hide = behind ? (a, b) => a > -W + 0.25 && b < W - 0.25 : null, wrecked = id === 'xibalba' && i > 5 ? 0.09 : look.drop;
    for (const [share, o0, o1, kind] of BANDS[id](i)) {
      const h = rise * share, y0 = y, e0 = edge(i) + o0, at = (u, v, o) => { const e = e0 + (o1 - o0) * v / h; return [u * e / e0, y0 + v, e + o]; }, low = y0 - i * rise, damp = (u, v) => { const V = (low + v) / rise; return D * (0.28 + 0.95 * Math.exp(-V * 5) + 0.7 * Math.max(0, V - 0.8) * 4 + 0.3 * Math.sin(u * 0.7 + i * 2 + q) * Math.sin(u * 0.23 + 1)); };
      if (kind.length < 2) { backing(k, e0, h, at); k.frieze(kind, e0, h, at, { damp: (u, v) => D * 0.5, skip: hide, drop: id === 'xibalba' ? 0.08 : 0.02 }); }
      else k.wall(e0, h, at, { rows: Math.max(1, Math.round(h / ((look.course[0] + look.course[1]) / 2))), skip: hide, damp, drop: wrecked, paint: kind === 'paint' ? true : id === 'templo_sol' ? (u, v) => i % 2 === 0 && v > h * 0.72 : null });
      if (o0 > 0 && y > i * rise) k.poly('stone', [[-e0, y, e0], [e0, y, e0], [e0 - 0.3, y, e0 - 0.3], [-e0 + 0.3, y, e0 - 0.3]], [0, -1, 0], [0.3, 0.3, 0.28]); y += h;
    }
    if (i < tiers - 1) { // the ledge, flagged, its outer stones overhanging a little
      const e = edge(i) + (BANDS[id](i).at(-1)[2] || 0) + 0.03, deep = e - edge(i + 1) - 0.05, y1 = (i + 1) * rise; k.wall(e, deep, (u, v, o) => [u * (e - v) / e, y1 + o, e - v], { rows: deep > 1.5 ? 2 : 1, len: [0.7, 1.5], proud: 0.01, edge: 0.03, skip: q === 0 && !plan.broken.includes(i + 1) ? (a, b, v) => a > -W + 0.3 && b < W - 0.3 && v > 0.9 : null, damp: (u, v) => D * (0.45 + v / deep * 0.75 + 0.35 * Math.sin(u * 0.8 + q + i)) });
    }
  }
  k.place(0, Y, PZ); k.wall(edge(tiers - 1) + 0.02, edge(tiers - 1) * 2 + 0.04, (u, v, o) => [u, A.top + o, -edge(tiers - 1) - 0.02 + v], { course: [0.85, 1.15], len: [0.9, 1.5], proud: 0.008, edge: 0.03, damp: (u, v) => D * (0.4 + 0.4 * Math.sin(u) * Math.sin(v)) });
  for (let q = 0; q < 4; q++) { k.place(0, Y + 0.33, PZ, q); const e = edge(0) + 0.3; k.wall(e + 1.7, 1.75, (u, v, o) => [u * (e + 1.7 - v) / (e + 1.7), o, e + 1.7 - v], { rows: 2, len: [0.7, 1.4], proud: 0.012, edge: 0.03, drop: id === 'xibalba' ? 0.2 : 0.05, damp: (u, v) => D * (0.6 + v * 0.25) }); }
  k.place(0, Y, PZ); stairway(k, A);
}
const backing = (k, e0, h, at) => k.poly('stone', [[-e0, 0], [e0, 0], [e0, h], [-e0, h]].map(([u, v]) => at(u, v, -0.05)), [0, 0, 1], [0.12, 0.11, 0.09]);

/** The great stair with its balustrades, and rubble where a flight has gone. */
function stairway(k, A) {
  const { look, r } = k, id = look.id, { tiers, rise, step, stair, rail, foot, plan } = A, N = Math.round(rise / 0.31), d = step / N, D = look.damp, n = Math.max(3, Math.round(stair * 2 / 1.25));
  for (let f = 0; f < tiers; f++) {
    const z0 = foot - f * step, y0 = f * rise;
    if (plan.broken.includes(f)) {
      for (let i = 0; i < 46; i++) { const s = r.float(0.18, 0.55), back = r.next() ** 1.7; k.block(r.float(-stair + 0.2, stair - 0.2), y0 + s * 0.25 + (1 - back) ** 3 * 0.75 * r.next(), z0 - step + 0.2 + back * 1.05, s * r.float(1, 1.6), s * 0.65, s, { rot: [r.float(0, TAU), r.float(-0.45, 0.45), r.float(-0.45, 0.45)], damp: D * r.float(0.4, 1.1) }); }
      for (const e of [-1, 1]) for (let i = 0; i < 3; i++) { const h = r.float(0.3, 1.5 - i * 0.4); k.block(e * (stair - 0.25), y0 + h / 2, z0 - step + 0.3 + i * 0.42, 0.5, h, 0.42, { skip: 'u' }); } continue;
    }
    for (let i = 0; i < N; i++) { const h = (i + 1) * rise / N, H = rise / N, z = z0 - (i + 0.5) * d; for (let c = 0; c < n; c++) { const w = stair * 2 / n, chip = r.next() < (id === 'xibalba' ? 0.2 : id === 'ciudad_oro' ? 0.03 : 0.08) ? r.float(0.03, 0.09) : 0; k.block(-stair + (c + 0.5) * w, y0 + h - H / 2 - chip / 2, z - 0.1, w, H - chip, d + 0.2, { skip: 'ub' + (c ? 'l' : '') + (c < n - 1 ? 'r' : ''), c: 0.03, ao: 0.6, paint: id === 'templo_sol' && (i % 4 === 0) || id === 'ciudad_oro' && (c === 0 || c === n - 1), damp: (q) => D * (0.35 + Math.abs(q[0]) / stair * 0.5 + (q[2] < z - d * 0.2 ? 0.35 : 0)) }); } }
    for (const e of [-1, 1]) { // a sloping rail, open at the ledge below
      const za = f ? A.edge(f - 1) - 1.05 : foot, zb = A.edge(f), Hy = (z) => (foot - z) / step * rise + 0.34, x0 = e * stair, x1 = e * (stair + rail), base = f ? y0 : 0, last = f === tiers - 1 && id === 'templo_sol';
      k.hexa([[x0, base, za], [x1, base, za], [x1, base, zb], [x0, base, zb]], [[x0, Hy(za), za], [x1, Hy(za), za], [x1, last ? A.top + 0.7 : Hy(zb), zb], [x0, last ? A.top + 0.7 : Hy(zb), zb]], { skip: [5], tint: k.tone(1.02) });
      const L = Math.hypot(zb - za, Hy(zb) - Hy(za)), m = Math.max(1, Math.round(L / 1.1)); for (let i = 0; i < m; i++) { const a = za + (zb - za) * i / m, b = za + (zb - za) * (i + 1) / m; if (id === 'xibalba' && r.next() < 0.18) continue; k.block((x0 + x1) / 2, (Hy(a) + Hy(b)) / 2 + 0.05, (a + b) / 2, rail + 0.12, 0.2, L / m, { rot: [0, Math.atan2(Hy(b) - Hy(a), a - b), 0], paint: id === 'templo_sol' || id === 'ciudad_oro', damp: D * 0.8 }); }
      if (last) k.block((x0 + x1) / 2, A.top + 0.35, zb + 0.05, rail + 0.2, 1.1, 0.9, { cut: { f: 'c' } });
    }
  }
  for (const e of [-1, 1]) {
    const x = e * (stair + rail / 2); if (id === 'xibalba' || id === 'templo_sol') serpentHead(k, x, -0.02, foot + 0.6, id === 'xibalba' ? 1.05 : 1.35, id === 'xibalba' ? [1, 1, 0.98] : [1.25, 1.2, 1.15]);
    if (id === 'ciudad_oro') { k.block(e * (stair + rail / 2 + 0.15), 1.15, foot + 0.15, 1.7, 2.3, 0.9, { cut: { f: 'c' }, tint: k.tone(1.05) }); k.beam('stone', [x, 1.35, foot + 0.55], [x, 1.15, foot + 1.15], 0.24, k.tone(1.1)); k.beam('stone', [x, 1.15, foot + 1.1], [x, 1.5, foot + 1.35], 0.2, k.tone(1.1)); }
    if (id === 'templo_luna') k.block(x, 0.55, foot + 0.1, 1.0, 1.1, 1.0, { c: 0.09 });
  }
}

// ---- What stands on top ----
// Inside |x| < 5.2, -3.9 < z < 2.55, with a doorway 1.7 wide in the middle of the front (z 2.1) and room behind it.
const TEMPLE = {
  xibalba(k, T) {
    const r = k.r, zf = 2.1, wallz = (x, w, z, d) => courses(k, x - w / 2, x + w / 2, z, d, () => T + 3.1, { y0: T, h: 0.52, len: [0.6, 1.2] });
    for (const [x, w] of [[-4.1, 1.5], [-1.65, 1.6], [1.65, 1.6], [4.1, 1.5]]) wallz(x, w, zf, 0.9); wallz(0, 9.7, -3.2, 0.9); for (const e of [-1, 1]) { const g = e * 4.4; k.block(g, T + 1.55, -0.55, 0.9, 3.1, 4.4, { skip: 'u' }); }
    k.block(0, T + 0.02, -0.5, 8, 0.05, 4.4, { tint: DARK, damp: 0 }); k.block(0, T + 3.28, -0.55, 10.3, 0.36, 6.4); for (const [z, e] of [[2.72, 1], [-3.82, -1]]) { k.place(0, k.y, k.z, e > 0 ? 0 : 2); k.frieze('b', 5.0, 1.15, (u, v, o) => [u, T + 3.46 + v, Math.abs(z) - 0.35 - v * 0.2 + o], { damp: 0.4 }); k.place(0, k.y, k.z); }
    k.hexa([[-5.0, T + 3.46, -3.35], [5, T + 3.46, -3.35], [5, T + 3.46, 2.25], [-5, T + 3.46, 2.25]], [[-4.6, T + 4.6, -3.1], [4.6, T + 4.6, -3.1], [4.6, T + 4.6, 2.0], [-4.6, T + 4.6, 2.0]], { tint: k.tone(0.95) }); k.block(0, T + 4.72, -0.55, 9.7, 0.26, 5.7, { damp: 0.85 });
    // The comb: two leaning walls pierced with windows, higher than the temple under it and broken along the top.
    const rows = 9, y0 = T + 4.85, gone = []; for (let i = 0; i < rows; i++) { const w = 4.1 - i * 0.24, n = Math.round(w * 2 / 0.95), y = y0 + i * 0.82, z = -1.2 - i * 0.02; for (let c = 0; c < n; c++) { const x = -w + (c + 0.5) * w * 2 / n, hole = i % 3 === 1 && c % 2 === 1; if (hole || gone.some((g) => Math.abs(g - x) < 0.6) || (i > 5 && r.next() < (i - 5) * 0.2 + (x > 1 ? 0.25 : 0) && gone.push(x))) continue; k.block(x, y + 0.41, z, w * 2 / n - 0.01, 0.82, 1.15 - i * 0.05 + (i % 3 === 2 ? 0.18 : 0), { damp: 0.35 + r.float(0, 0.35), paint: i % 3 === 0 && r.next() < 0.6 }); } }
    k.block(0, y0 + 2.5, -0.5, 2.5, 2.7, 0.35, { cut: { f: 'c' }, tint: k.tone(1.1), damp: 0.3 }); for (const e of [-1, 1]) k.block(e * 2.75, y0 + 1.6, -0.55, 1.5, 1.5, 0.3, { cut: { f: 'd' }, damp: 0.3 });
  },
  templo_sol(k, T) {
    for (const e of [-1, 1]) { courses(k, e > 0 ? 0.95 : -4.7, e > 0 ? 4.7 : -0.95, 2.1, 0.9, () => T + 3.4, { y0: T, h: 0.42, len: [0.6, 1.1], paint: (x, y) => y > T + 1.1 }); k.block(e * 4.3, T + 1.7, -0.55, 0.9, 3.4, 4.6, { skip: 'u', paint: true }); k.block(e * 1.28, T + 1.6, 2.62, 0.62, 3.2, 0.2, { cut: { f: e > 0 ? 'd0' : 'd1' } }); }
    k.block(0, T + 1.7, -3.2, 9.4, 3.4, 0.9, { skip: 'u', paint: true }); k.block(0, T + 0.02, -0.5, 8, 0.05, 4.4, { tint: DARK, damp: 0 }); k.block(0, T + 3.6, -0.5, 10.1, 0.42, 6.3);
    // The roof goes up like a chimney: high, steep, black, set with rows of white stones, and battlements like cut shells.
    const y0 = T + 3.8, H = 4.6, W0 = 4.75, W1 = 3.85, D0 = 2.85, D1 = 2.0, cz = -0.5; for (let q = 0; q < 4; q++) { const side = q % 2, w0 = side ? D0 : W0, w1 = side ? D1 : W1, d0 = side ? W0 : D0, d1 = side ? W1 : D1; k.place(0, k.y, k._pz + cz, q); k.wall(w0, H, (u, v, o) => [u * (w0 + (w1 - w0) * v / H) / w0, y0 + v, d0 + (d1 - d0) * v / H + o], { course: [0.4, 0.5], damp: 0.05 }); for (let j = 0; j < 4; j++) for (let i = 0; i < (side ? 5 : 9); i++) { const v = 0.7 + j * 0.95, w = w0 + (w1 - w0) * v / H - 0.45, u = side ? -w + i * w / 2 : -w + i * w / 4; k.cyl('stone', u, y0 + v, d0 + (d1 - d0) * v / H + 0.02, 0.17, 0.12, 0.13, 8, [5, 4.8, 4.2]); } }
    k.place(0, k.y, k._pz); k.block(0, y0 + H + 0.18, cz, W1 * 2 + 0.6, 0.4, D1 * 2 + 0.6, { paint: true }); for (let i = 0; i < 9; i++) for (const e of [-1, 1]) { const x = -3.7 + i * 0.925; k.hexa([[x - 0.34, y0 + H + 0.38, cz + e * 2 - 0.14], [x + 0.34, y0 + H + 0.38, cz + e * 2 - 0.14], [x + 0.34, y0 + H + 0.38, cz + e * 2 + 0.14], [x - 0.34, y0 + H + 0.38, cz + e * 2 + 0.14]], [[x - 0.12, y0 + H + 1.25, cz + e * 2 - 0.1], [x + 0.12, y0 + H + 1.25, cz + e * 2 - 0.1], [x + 0.12, y0 + H + 1.25, cz + e * 2 + 0.1], [x - 0.12, y0 + H + 1.25, cz + e * 2 + 0.1]], { tint: i % 2 ? k.tone(1.2) : [4.4, 4.2, 3.7] }); }
    for (const e of [-1, 1]) { const x = e * 4.75; k.block(x, T + 0.5, 4.6, 0.75, 1, 0.75, { paint: true }); k.cyl('stone', x, T + 1, 4.6, 0.3, 0.55, 0.45, 12, k.tone()); }
  },
  ciudad_oro(k, T) {
    for (const [x, w] of [[-4.0, 1.5], [-1.6, 1.4], [1.6, 1.4], [4.0, 1.5]]) { courses(k, x - w / 2, x + w / 2, 2.1, 0.9, () => T + 3, { y0: T, h: 0.5, len: [0.6, 1.1], paint: () => true }); k.block(x, T + 1.7, 2.6, w * 0.78, 1.9, 0.16, { cut: { f: Math.abs(x) > 3 ? 'd' : 'c' } }); }
    k.block(0, T + 1.5, -3.2, 9.5, 3, 0.9, { skip: 'u', paint: true }); for (const e of [-1, 1]) k.block(e * 4.3, T + 1.5, -0.55, 0.9, 3, 4.6, { skip: 'u', paint: true }); k.block(0, T + 0.02, -0.5, 8, 0.05, 4.4, { tint: DARK, damp: 0 }); k.block(0, T + 3.14, -0.5, 10.2, 0.3, 6.4);
    // A sloping roof faced with carving, gold along its edges, and a low open comb.
    const y0 = T + 3.3, H = 1.7, cz = -0.5; for (let q = 0; q < 4; q++) { const s = q % 2, w0 = s ? 2.95 : 4.9, w1 = s ? 2.3 : 4.25, d0 = s ? 4.9 : 2.95, d1 = s ? 4.25 : 2.3; k.place(0, k.y, k._pz + cz, q); k.frieze('a', w0, H, (u, v, o) => [u * (w0 + (w1 - w0) * v / H) / w0, y0 + v, d0 + (d1 - d0) * v / H + o]); k.box('gilt', 0, y0 + 0.02, d0 + 0.05, w0 * 2 + 0.16, 0.12, 0.12, GOLD); k.box('gilt', 0, y0 + H + 0.02, d1 + 0.12, w1 * 2 + 0.2, 0.14, 0.14, GOLD); }
    k.place(0, k.y, k._pz); k.block(0, y0 + H + 0.12, cz, 8.5, 0.24, 4.6); for (let i = 0; i < 7; i++) { const x = -3 + i, h = 1.9 + (3 - Math.abs(i - 3)) * 0.28; k.block(x, y0 + H + 0.2 + h / 2, cz, 0.42, h, 0.55, { paint: i % 2 === 0 }); k.box('gilt', x, y0 + H + 0.3 + h, cz, 0.6, 0.2, 0.7, GOLD); } k.block(0, y0 + H + 1.1, cz, 6.9, 0.3, 0.5); k.block(0, y0 + H + 1.95, cz, 5.2, 0.3, 0.5);
    k.disc('d', 0, y0 + H + 1.75, cz + 0.42, 1.25, 0.24, 1, [1.2, 1.15, 1.0]);
  },
  templo_luna(k, T) {
    // A round tower fitted to the curve, its windows leaning inwards, and behind it the moon in stone.
    const R = 2.6, H = 3.5; for (const e of [-1, 1]) { drum(k, e * 1.05, -0.65, R, T, H, { batter: 0.25, seg: 12, open: (a) => { const x = e * 1.05 + Math.sin(a) * R, z = -0.65 + Math.cos(a) * R; return x * e < 0.1 || (Math.abs(x) < 0.95 && z > 0); } }); ringOf(12, (a, b) => { const p = (t, q) => [e * 1.05 + Math.sin(t) * q, T + H, -0.65 + Math.cos(t) * q]; k.poly('stone', [p(a, R - 0.2), p(b, R - 0.2), p(b, R - 0.95), p(a, R - 0.95)], [0, 1, 0], k.tone(1.02)); k.poly('stone', [[...p(a, R - 0.95)], [...p(b, R - 0.95)], [p(b, R - 0.95)[0], T, p(b, R - 0.95)[2]], [p(a, R - 0.95)[0], T, p(a, R - 0.95)[2]]], [-Math.sin((a + b) / 2), 0, -Math.cos((a + b) / 2)], k.tone(0.6)); }); }
    for (const e of [-1, 1]) k.hexa([[e * 0.85, T, 1.35], [e * 1.75, T, 1.35], [e * 1.75, T, 2.5], [e * 0.85, T, 2.5]], [[e * 0.72, T + 3.1, 1.45], [e * 1.55, T + 3.1, 1.45], [e * 1.55, T + 3.1, 2.4], [e * 0.72, T + 3.1, 2.4]], { tint: k.tone() }); k.block(0, T + 3.42, 1.93, 3.7, 0.62, 1.1, { c: 0.08 }); k.block(0, T + 0.02, -0.5, 6, 0.05, 3.4, { tint: DARK, damp: 0 });
    for (const e of [-1, 1]) { k.place(0, k.y, k._pz); niche(k, e * 2.75, T + 1.35, 1.42, 0.6, 1.0, 0.3); }
    k.disc('c', 0, T + 5.6, -2.9, 3.1, 0.6, 1, [1.75, 1.8, 1.9], 56); k.block(0, T + 1.3, -3.4, 4.6, 2.6, 0.9, { skip: 'u' }); k.disc('c', 0, T + 5.6, -3.25, 3.1, 0.1, -1, [1.6, 1.65, 1.75], 56); for (const e of [-1, 1]) k.hexa([[e * 2, T, -3.7], [e * 4.4, T, -3.7], [e * 4.4, T, -2.6], [e * 2, T, -2.6]], [[e * 2.2, T + 4.2, -3.5], [e * 3.3, T + 4.2, -3.5], [e * 3.3, T + 4.2, -2.7], [e * 2.2, T + 4.2, -2.7]], { tint: k.tone() });
    for (const e of [-1, 1]) k.block(e * 4.6, T + 0.45, 0.5, 0.7, 0.9, 3.6, { c: 0.1 });
  },
};

// ---- The avenue: the wall of the glyphs with its gate, pillars, and what crosses over the gap ----
function gateWall(k, Y) {
  const { look, r } = k, id = look.id, z = 4.6, B = 1.7, ruin = id === 'xibalba' ? 1 : id === 'templo_sol' ? 0.35 : 0.12, Hs = (x) => { const a = Math.abs(x), n = Math.floor((a - 1.7) / 1.9); return (id === 'templo_luna' ? 4.2 : 4.4) - (a > 13 ? (1 - Math.exp(-(a - 13) * 0.25)) * 2.6 * ruin : 0) - ((n * 7) % 5) * 0.32 * ruin; };
  k.place(0, Y, 0);
  for (const e of [-1, 1]) {
    const x0 = e > 0 ? 2.65 : -38.4, x1 = e > 0 ? 38.4 : -2.65;
    if (id === 'templo_luna') for (const q of [0, 2]) { // fitted stones, and a row of leaning niches
      k.place(0, Y, z, q); const s = q ? -e : e, c = s * 20.5, half = 17.85, N = [5.2, 8.2, 11.2, 14.2, 18, 21, 24, 27, 30, 33]; nicheWall(k, half, 4.2, 1.35, 2.5, N.map((n) => s * n - c).sort((p, q) => p - q), 0.74, (u, v, o) => [c + u, v, 1.1 - v * 0.07 + o], 0.42); k.place(0, Y, 0);
      if (!q) for (let x = x0; x < x1 - 0.1; x += 1.7) k.block(Math.min(x + 0.85, x1 - 0.4), 4.32, z, 1.68, 0.34, 1.95, { skip: 'u', damp: 0.36 });
    } else {
      courses(k, x0, x1, z, B, Hs, { h: 0.5, paint: id === 'ciudad_oro' ? (x, y) => y > 0.5 && y < 2.6 : id === 'templo_sol' ? (x, y) => y > 3.2 : null });
      for (const q of [0, 2]) { k.place(0, Y, z, q); const s = q ? -e : e, L = id === 'xibalba' ? 4.2 : id === 'templo_sol' ? 6.5 : 16; k.frieze(id === 'ciudad_oro' ? 'a' : id === 'templo_sol' ? 'b' : 'a', L, id === 'ciudad_oro' ? 1.3 : 0.95, (u, v, o) => [s * (2.9 + L) + u, (id === 'ciudad_oro' ? 2.75 : id === 'templo_sol' ? 2.1 : 2.35) + v, B / 2 + 0.07 + o], { drop: id === 'xibalba' ? 0.12 : 0.02 }); }
      k.place(0, Y, 0);
    }
  }
  // The gatehouse: jambs 1.65 either side of the middle, and overhead what the city thought should be over a gate.
  if (id === 'templo_luna') { for (const e of [-1, 1]) for (const [w, q] of [[1.05, 0.0], [0.75, 0.55]]) k.hexa([[e * (1.72 + q), 0, z - 1.35 + q * 0.3], [e * (1.72 + q + w), 0, z - 1.35 + q * 0.3], [e * (1.72 + q + w), 0, z + 1.35 - q * 0.3], [e * (1.72 + q), 0, z + 1.35 - q * 0.3]], [[e * (1.5 + q), 4.8, z - 1.2 + q * 0.3], [e * (1.4 + q + w), 4.8, z - 1.2 + q * 0.3], [e * (1.4 + q + w), 4.8, z + 1.2 - q * 0.3], [e * (1.5 + q), 4.8, z + 1.2 - q * 0.3]], { tint: k.tone() }); k.block(0, 5.25, z, 5.6, 0.9, 2.5, { c: 0.1 }); k.place(0, Y, z); for (const q of [0, 2]) { k.place(0, Y, z, q); k.frieze('b', 2.6, 0.62, (u, v, o) => [u, 4.95 + v, 1.27 + o]); } k.place(0, Y, 0); return; }
  for (const e of [-1, 1]) { courses(k, e > 0 ? 1.65 : -2.75, e > 0 ? 2.75 : -1.65, z, 2.4, () => 4.7, { h: 0.52, len: [1.1, 1.2], paint: id === 'ciudad_oro' ? () => true : null }); if (id === 'templo_sol') for (const q of [-1, 1]) { k.place(0, Y, z, q > 0 ? 0 : 2); k.block(q * e * 2.2, 2.35, 1.3, 1.05, 2.3, 0.18, { cut: { f: e > 0 ? 'd0' : 'd1' } }); k.place(0, Y, 0); } }
  k.block(0, 5.05, z, 6.4, 0.66, 2.7, { damp: 0.5 });
  if (id === 'xibalba') { k.hexa([[-2.9, 5.38, z - 1.1], [2.9, 5.38, z - 1.1], [2.9, 5.38, z + 1.1], [-2.9, 5.38, z + 1.1]], [[-1.9, 7.7, z - 0.7], [1.9, 7.7, z - 0.7], [1.9, 7.7, z + 0.7], [-1.9, 7.7, z + 0.7]], { tint: k.tone(0.95) }); for (const q of [0, 2]) { k.place(0, Y, z, q); k.block(0, 6.5, 1.06, 2.1, 2.1, 0.3, { cut: { f: 'c' }, rot: [0, -0.17, 0], tint: k.tone(1.1), damp: 0.3 }); } k.place(0, Y, 0); for (let i = 0; i < 4; i++) k.block(-1.5 + i * 0.95, 7.85 + (i % 2) * 0.1, z, 0.9, 0.4, 1.4, { damp: 0.9 }); }
  if (id === 'templo_sol') { k.disc('c', 0, 7.35, z, 2.15, 0.7, 1, [1.5, 1.45, 1.35], 48); k.disc('c', 0, 7.35, z - 0.05, 2.14, 0.66, -1, [1.5, 1.45, 1.35], 48); for (const e of [-1, 1]) { k.hexa([[e * 1.2, 5.38, z - 0.7], [e * 3.1, 5.38, z - 0.7], [e * 3.1, 5.38, z + 0.7], [e * 1.2, 5.38, z + 0.7]], [[e * 2.05, 6.9, z - 0.55], [e * 2.7, 6.9, z - 0.55], [e * 2.7, 6.9, z + 0.55], [e * 2.05, 6.9, z + 0.55]], { tint: k.tone() }); } }
  if (id === 'ciudad_oro') { for (const q of [0, 2]) { k.place(0, Y, z, q); k.frieze('a', 3.0, 1.35, (u, v, o) => [u, 5.4 + v, 1.15 + o]); k.block(0, 6.1, 1.3, 1.7, 1.7, 0.3, { cut: { f: 'c' }, tint: k.tone(1.1) }); k.box('gilt', 0, 5.36, 1.36, 6.3, 0.1, 0.08, GOLD); } k.place(0, Y, 0); k.block(0, 6.05, z, 5.9, 1.3, 2.25, { skip: 'u' }); k.block(0, 6.9, z, 6.5, 0.32, 2.7); for (let i = 0; i < 5; i++) { k.block(-2.4 + i * 1.2, 7.5, z, 0.5, 0.95, 0.6, { paint: true }); k.box('gilt', -2.4 + i * 1.2, 8.05, z, 0.66, 0.16, 0.76, GOLD); } }
}
function pillar(k, c, i, h0) {
  const { look, r } = k, id = look.id, whole = c.h > 5, e = Math.sign(c.x); k.place(c.x, h0, c.z);
  if (id === 'xibalba') { // stelae: a tall slab of kings and dates, and a round altar before it
    k.block(0, 0.12, 0, 1.9, 0.24, 1.5, { damp: 0.8 }); const H = whole ? 3.9 : Math.max(1.5, c.h), R = [0, r.float(-0.05, 0.05), r.float(-0.07, 0.07)]; k.block(0, 0.2 + H / 2, 0, 1.25, H, 0.55, { rot: R, damp: 0.45, c: 0.06 });
    for (const q of [0, 2]) { k.place(c.x, h0, c.z, q); const n = Math.floor((H - 0.3) / 1.1); for (let j = 0; j < n; j++) k.block(0, 0.85 + j * 1.1, 0.27, 1.0, 1.06, 0.1, { rot: [0, q ? -R[1] : R[1], q ? -R[2] : R[2]], cut: { f: (i + j) % 2 ? 'c' : 'd' }, damp: 0.3 }); } k.place(c.x, h0, c.z); if (!whole) heap(k, e * 1.4, 0, 0.6, 1.0, 9, 0.3);
  } else if (id === 'templo_sol') { // square pillars, a warrior on every side
    k.block(0, 0.2, 0, 1.6, 0.4, 1.6); const H = whole ? 4.2 : Math.min(2.3, c.h); if (whole) { for (const [w, y] of [[1.12, 2.45]]) k.block(0, y, 0, w, 4.1, w, { cut: { f: 'd0', b: 'd1', l: 'd0', r: 'd1' }, tint: k.tone(1.25), c: 0.03 }); k.block(0, 4.68, 0, 1.6, 0.36, 1.6, { paint: true }); k.cyl('stone', 0, 4.86, 0, 0.35, 0.62, 0.4, 12, k.tone()); } else { k.block(0, 0.4 + H / 2, 0, 1.12, H, 1.12, { paint: true }); k.block(e * 1.6, 0.52, 0.3, 1.9, 1.05, 1.05, { cut: { f: 'd0', b: 'd1' }, rot: [0.4, 0, 0.04] }); }
  } else if (id === 'ciudad_oro') { // round columns, red below and gold at the neck
    k.block(0, 0.22, 0, 1.6, 0.44, 1.6); const H = whole ? 4.7 : c.h; drum(k, 0, 0, 0.56, 0.44, H - 0.44, { seg: 2, rows: Math.max(1, Math.round((H - 0.44) / 0.7)), len: [0.3, 0.42], paint: (u, v) => v < 2.2 }); if (whole) { k.cyl('gilt', 0, H - 0.18, 0, 0.6, 0.62, 0.16, 20, GOLD); k.cyl('stone', 0, H, 0, 0.58, 0.82, 0.32, 18, k.tone()); k.block(0, H + 0.5, 0, 1.75, 0.36, 1.75, { cut: { f: 'a', b: 'a' }, paint: true }); } else k.cyl('stone', 0, H - 0.05, 0, 0.55, 0.45, 0.1, 16, k.tone(0.9));
  } else { // standing stones, dressed smooth, each with the moon of its night let into it
    k.block(0, 0.1, 0, 1.7, 0.2, 1.3, { c: 0.07 }); const H = whole ? 3.4 : Math.max(1.3, c.h * 0.8); k.hexa([[-0.6, 0.15, -0.32], [0.6, 0.15, -0.32], [0.6, 0.15, 0.32], [-0.6, 0.15, 0.32]], [[-0.46, H, -0.24], [0.46, H, -0.24], [0.46, H, 0.24], [-0.46, H, 0.24]], { tint: k.tone(1.05) }); if (whole) for (const q of [0, 2]) { k.place(c.x, h0, c.z, q); k.disc('c', 0, 2.55, 0.28, 0.42, 0.08, 1, [1.6, 1.62, 1.7], 24); } k.place(c.x, h0, c.z);
  }
  k.place(0, 0, 0);
}

// ---- Beside the plaza ----
const COURTS = {
  xibalba(k, Y, cell) {
    // The ball court of the lords below: a long alley between two sloping benches, a stone ring high on either wall.
    const X = 27, L = 8.5; for (const [z, q] of [[-8.4, 0], [2.3, 2]]) { k.place(X, Y, z, q); const f = 1.25, D = (u, v) => 0.4 + 0.3 * Math.sin(u) + (v < 0.4 ? 0.3 : 0);
      k.wall(L, 0.9, (u, v, o) => [u, v, f + 1.0 + o], { damp: D }); k.wall(L, 1.6, (u, v, o) => [u, 0.9 + v * 0.42 + o * 0.92, f + 1.0 - v * 0.9 + o * 0.42], { rows: 2, damp: (u, v) => 0.42 + 0.2 * Math.sin(u * 1.3) + v * 0.08 }); k.wall(L, 1.9, (u, v, o) => [u, 1.55 + v, f - 0.42 + o], { damp: D, drop: 0.06 }); k.frieze('b', L, 0.7, (u, v, o) => [u, 0.12 + v, f + 1.04 + o], { drop: 0.1 }); for (let i = 0; i < 12; i++) if (k.r.next() < 0.8) k.block(-L + 0.7 + i * 1.42, 3.6, 0.1, 1.4, 0.34, 1.7, { damp: 0.6 }); k.block(0, 1.7, -0.7, L * 2, 3.4, 1.1, { skip: 'uf' }); for (const e of [-1, 1]) k.block(e * (L - 0.05), 1.0, 0.8, 0.5, 2, 2.6, { damp: 0.6 });
      const n = 18, R = 0.62, ry = 2.75, z0 = f + 0.32; k.block(0, ry, f - 0.12, 0.42, 0.42, 0.5); ringOf(n, (a, b) => { const P = (t, s, x) => [x, ry + Math.sin(t) * s, z0 + Math.cos(t) * s]; for (const x of [-0.13, 0.13]) k.poly('stone', [P(a, 0.27, x), P(b, 0.27, x), P(b, R, x), P(a, R, x)], [x, 0, 0], [1.1, 1.1, 1.05]); k.poly('stone', [P(a, R, -0.13), P(b, R, -0.13), P(b, R, 0.13), P(a, R, 0.13)], [0, Math.sin(a), Math.cos(a)], [0.95, 0.95, 0.9]); k.poly('stone', [P(a, 0.27, -0.13), P(b, 0.27, -0.13), P(b, 0.27, 0.13), P(a, 0.27, 0.13)], [0, -Math.sin(a), -Math.cos(a)], [0.45, 0.45, 0.42]); }); }
    k.place(0, 0, 0); paving(k, 18.5, 35.5, -6, -0.1, Y + 0.02, { drop: 0.12 }); paving(k, 14.4, 18.5, -9.6, 3.6, Y + 0.02, { drop: 0.25 }); paving(k, -17.4, -14.4, -9.6, 3.6, Y + 0.02, { drop: 0.25 });
    // The stair into the water. The rim is broken paving; the shaft is living rock, wet to the waist.
    const p = POOL.xibalba, S = p.r, wide = rimOf(cell); k.place(p.x, 0, p.z); water(k, [[[-S - 1, -S - 1], [S + 1, -S - 1], [S + 1, S + 1], [-S - 1, S + 1]]], p.level);
    const seg = 26, notch = (a) => Math.abs(((a - Math.PI / 2 + Math.PI) % TAU + TAU) % TAU - Math.PI) < 0.3; ringOf(seg, (a, b, i) => { const m = (a + b) / 2, P = (t, q, y) => [Math.sin(t) * q, y, Math.cos(t) * q], j = (t) => S + 0.25 * Math.sin(t * 5) + 0.15 * Math.sin(t * 11 + 1); if (!notch(m)) for (let c = 0; c < 4; c++) { const y0 = p.level - 0.5 + c * 0.55, h = 0.55, q = (j(a) + j(b)) / 2 + 0.55 + k.r.float(-0.12, 0.12) - (c === 3 ? 0.22 : 0); k.block(Math.sin(m) * q, Math.min(y0 + h / 2, Y - 0.24), Math.cos(m) * q, S * TAU / seg * 1.16, h, 1.2, { rot: [m, k.r.float(-0.04, 0.04), k.r.float(-0.03, 0.03)], tint: k.tone(c ? 0.8 : 0.45), damp: c ? 0.75 : 0.95, c: 0.1 }); }
      if (!notch(m)) for (const [q0, q1] of [[S + 0.1, S + 1.35], [S + 1.35, (S + 1.35 + wide) / 2], [(S + 1.35 + wide) / 2, wide]]) { const w = (q0 + q1) / 2, A = 0.008; k.hexa([P(a + A, q0, Y - 0.5), P(b - A, q0, Y - 0.5), P(b - A, q1, Y - 0.5), P(a + A, q1, Y - 0.5)], [P(a + A, q0, Y + 0.05), P(b - A, q0, Y + 0.05), P(b - A, q1, Y + 0.03), P(a + A, q1, Y + 0.03)], { tint: k.tone(0.95) }); } });
    for (let i = 0; i < STEPS; i++) { const y = stepDown(i, Y), x = wide - i * 0.42; k.block(x - 0.18, y - 0.35, 0, 0.5, 0.7, 3.3, { damp: 0.35 + i * 0.05, tint: k.tone(i > 6 ? 0.5 : 0.95) }); } for (const e of [-1, 1]) k.block((S + wide) / 2 - 0.4, Y - 0.6, e * 1.95, wide - S + 1.4, 1.4, 0.6, { damp: 0.7 }), k.block((S + wide) / 2 + 0.1, Y - 0.2, e * 3.3, wide - S, 0.5, 2.2, { damp: 0.45 }); k.place(0, 0, 0);
    for (const e of [-1, 1]) { k.block(p.x + wide + 0.4, Y + 1.0, p.z + e * 2.1, 0.9, 2, 0.9, { cut: { r: 'c', l: 'd' }, damp: 0.5 }); }
  },
  templo_sol(k, Y) {
    // The skull rack. Its base is carved with what stands on it.
    const X = -26, Z = -4; k.place(X, Y, Z); for (let q = 0; q < 4; q++) { k.place(X, Y, Z, q); const w = q % 2 ? 2.5 : 6, d = q % 2 ? 6 : 2.5; k.wall(w, 0.35, (u, v, o) => [u, v, d + o], { rows: 1 }); k.frieze('b', w - 0.12, 1.0, (u, v, o) => [u, 0.35 + v, d - 0.1 + o]); k.wall(w + 0.05, 0.28, (u, v, o) => [u, 1.35 + v, d + 0.04 + o], { rows: 1, paint: true }); }
    k.place(X, Y, Z); k.block(0, 1.55, 0, 11.9, 0.16, 4.9, { damp: 0.15 }); for (let i = 0; i < 6; i++) for (const z of [-1.1, 1.1]) k.cyl('timber', -5 + i * 2, 1.6, z, 0.09, 0.075, 3.4, 8, [0.5, 0.42, 0.34]); for (const z of [-1.1, 1.1]) for (let j = 0; j < 4; j++) { const y = 2.25 + j * 0.78; k.beam('timber', [-5.4, y, z], [5.4, y + k.r.float(-0.04, 0.04), z], 0.06, [0.6, 0.5, 0.4]); for (let i = 0; i < 20; i++) if (k.r.next() < 0.8) skullHead(k, -4.75 + i * 0.5, y, z, 0.36, z > 0 ? 1 : -1); }
    // The hall of the warriors: two ranks of pillars that have lost their roof, and the bench behind.
    k.place(0, Y, 0); for (let i = 0; i < 6; i++) for (const z of [-4.6, -0.6]) { const x = 19 + i * 3.2, low = i % 4 === 2, H = low ? 1.5 : 3.9; k.block(x, 0.12, z, 1.4, 0.24, 1.4); k.block(x, 0.2 + H / 2, z, 0.98, H, 0.98, low ? { paint: true } : { cut: { f: i % 2 ? 'd0' : 'd1', b: 'd0', l: 'd1', r: 'd0' }, tint: k.tone(1.25), c: 0.03 }); if (!low) k.block(x, 4.28, z, 1.35, 0.32, 1.35, { paint: true }); else heap(k, x + 1, 0, z + 0.6, 0.9, 7, 0.25); }
    for (const [a, z] of [[0, -4.6], [3, -4.6], [3, -0.6]]) k.block(19 + a * 3.2 + 1.6, 4.7, z, 4.4, 0.5, 0.8, { paint: true }); courses(k, 17, 37, -8.1, 0.9, (x) => 3.4 + Math.sin(x * 1.3) * 0.8, { h: 0.42 }); k.place(0, Y, -7.4); k.frieze('a', 9.8, 0.7, (u, v, o) => [27 + u, v, 0.5 + o]); k.block(27, 0.78, 0.05, 19.8, 0.18, 1.1, { paint: true }); k.place(0, 0, 0);
    paving(k, 14.4, 37.4, -6.8, 3.6, Y + 0.02, { drop: 0.05 }); paving(k, -37, -14.4, -9.4, 3.6, Y + 0.02, { drop: 0.08, skip: (x, z) => Math.abs(x - X) < 5.6 && Math.abs(z - Z) < 2.1 });
  },
  ciudad_oro(k, Y) {
    // The palace: a long front of doorways under a carved roof, and a square tower to see the road from.
    const X = 28.5, Z = -5.6, W = 9, P = 1.2; for (let q = 0; q < 4; q++) { k.place(X, Y, Z, q); const w = q % 2 ? 3.2 : W, d = q % 2 ? W : 3.2; k.wall(w, P, (u, v, o) => [u, v, d + o], { rows: 2, damp: (u, v) => 0.35 * (1 - v) + 0.1 }); k.box('stone', 0, P + 0.1, d - 0.25, w * 2 + 0.2, 0.2, 0.7, k.tone(1.05)); }
    k.place(X, Y, Z); k.block(0, P + 0.09, 0, W * 2 - 0.6, 0.18, 6, { damp: 0.2 }); for (let i = 0; i < 4; i++) k.block(0, (i + 0.5) * 0.3, 3.2 + (3.5 - i) * 0.38, 6.4, 0.3, 0.44, { skip: 'u' }); const y0 = P + 0.18;
    k.block(0, y0 + 1.25, -1.0, W * 2 - 1.2, 2.5, 0.4, { tint: mul(k.tone(), 0.35), skip: 'u' }); for (let i = 0; i < 7; i++) { const x = -7.8 + i * 2.6; k.block(x, y0 + 1.25, 1.9, 1.0, 2.5, 0.9, { paint: true }); k.block(x, y0 + 1.3, 2.4, 0.84, 1.7, 0.12, { cut: { f: i % 2 ? 'd' : 'c' } }); } for (const e of [-1, 1]) k.block(e * 8, y0 + 1.25, 0.1, 0.8, 2.5, 4, { paint: true }); k.block(0, y0 + 1.25, -1.9, W * 2 - 0.9, 2.5, 0.8, { paint: true });
    k.block(0, y0 + 2.62, 0.05, W * 2 - 0.2, 0.26, 5.4); for (let q = 0; q < 4; q++) { const w = q % 2 ? 2.5 : W - 0.35, d = q % 2 ? W - 0.35 : 2.5; k.place(X, Y, Z, q); k.frieze(q % 2 ? 'b' : 'a', w, 1.35, (u, v, o) => [u * (1 - v * 0.03), y0 + 2.75 + v, d - v * 0.3 + o]); k.box('gilt', 0, y0 + 2.76, d + 0.04, w * 2 + 0.1, 0.09, 0.08, GOLD); k.box('gilt', 0, y0 + 4.12, d - 0.34, w * 2 - 0.5, 0.1, 0.12, GOLD); } k.place(X, Y, Z); k.block(0, y0 + 4.15, 0, W * 2 - 1.4, 0.2, 4.3, { damp: 0.5 });
    const tx = 4.6; for (let s = 0; s < 4; s++) { const h = 2.45, y = y0 + 4.2 + s * h, w = 1.75 - s * 0.12; for (const a of [-1, 1]) for (const b of [-1, 1]) k.block(tx + a * (w - 0.35), y + h / 2 - 0.15, b * (w - 0.35), 0.72, h - 0.3, 0.72, { paint: s % 2 === 0 }); k.block(tx, y + 0.35, 0, w * 2 - 0.5, 0.7, w * 2 - 0.5, { skip: 'u' }); k.block(tx, y + h - 0.16, 0, w * 2 + 0.5, 0.3, w * 2 + 0.5); k.block(tx, y + 1.2, 0, 0.5, 2.0, 0.5, { tint: mul(k.tone(), 0.5) }); }
    { const y = y0 + 4.2 + 4 * 2.45, w = 1.62; k.hexa([[tx - w, y, -w], [tx + w, y, -w], [tx + w, y, w], [tx - w, y, w]], [[tx - 0.5, y + 1.7, -0.5], [tx + 0.5, y + 1.7, -0.5], [tx + 0.5, y + 1.7, 0.5], [tx - 0.5, y + 1.7, 0.5]], { cut: { 0: 'a', 1: 'a', 2: 'a', 3: 'a' }, tint: k.tone(1.05) }); k.box('gilt', tx, y + 1.78, 0, 1.1, 0.2, 1.1, GOLD); k.cyl('gilt', tx, y + 1.88, 0, 0.16, 0.02, 1.0, 10, GOLD); }
    // The round house, on two square steps, a ring of carving under a low dome with its slots for the stars.
    const cx = -27, cz = -3.6; for (let i = 0; i < 2; i++) for (let q = 0; q < 4; q++) { k.place(cx, Y, cz, q); const w = 4.6 - i * 0.55; k.wall(w, 0.6, (u, v, o) => [u, i * 0.6 + v, w + o], { rows: 1 }); if (i) k.block(0, 1.14, 0, w * 2 - 0.05, 0.14, w * 2 - 0.05, { damp: 0.2 }); else k.poly('stone', [[-w, 0.6, w], [w, 0.6, w], [w - 0.7, 0.6, w - 0.7], [-w + 0.7, 0.6, w - 0.7]], [0, 1, 0], k.tone()); }
    k.place(cx, Y, cz); drum(k, 0, 0, 3.3, 1.2, 2.7, { seg: 12, paint: (u, v) => v < 1.6 }); for (let q = 0; q < 4; q++) { k.place(cx, Y, cz, q); const D = q === 1, h = D ? 2.0 : 0.7, y = D ? 1.2 : 2.3, w = D ? 0.55 : 0.3; k.box('timber', 0, y + h / 2, 3.32, w * 2, h, 0.12, [0.03, 0.026, 0.02]); for (const e of [-1, 1]) k.block(e * (w + 0.16), y + h / 2, 3.3, 0.32, h, 0.34, { skip: 'u' }); k.block(0, y + h + 0.14, 3.3, w * 2 + 0.8, 0.3, 0.4); } k.place(cx, Y, cz); ringOf(12, (a, b) => { const m = (a + b) / 2; k.poly('stone', [[Math.sin(a) * 3.0, 1.2, Math.cos(a) * 3.0], [Math.sin(b) * 3.0, 1.2, Math.cos(b) * 3.0], [Math.sin(b) * 3.0, 3.9, Math.cos(b) * 3.0], [Math.sin(a) * 3.0, 3.9, Math.cos(a) * 3.0]], [Math.sin(m), 0, Math.cos(m)], DARK); }); for (const [R, y, h, s] of [[3.5, 3.9, 0.25, 0], [3.38, 4.15, 0.8, 1], [3.55, 4.95, 0.25, 0]]) if (!s) k.cyl('stone', 0, y, 0, R, R, h, 32, k.tone(1.05)); else ringOf(16, (a, b, i) => k.poly('carve', [[Math.sin(a) * R, y, Math.cos(a) * R], [Math.sin(b) * R, y, Math.cos(b) * R], [Math.sin(b) * R, y + h, Math.cos(b) * R], [Math.sin(a) * R, y + h, Math.cos(a) * R]], [Math.sin((a + b) / 2), 0, Math.cos((a + b) / 2)], k.tone(1.05), { exact: true, uv: [[-i * 0.375, 0.502], [-(i + 1) * 0.375, 0.502], [-(i + 1) * 0.375, 0.748], [-i * 0.375, 0.748]] }));
    k.cyl('gilt', 0, 5.18, 0, 3.58, 3.58, 0.08, 32, GOLD); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI / 2, b = (i + 1) / 6 * Math.PI / 2; if (b > 1.5) k.cyl('stone', 0, 5.2 + Math.sin(a) * 2.1, 0, Math.cos(a) * 3.2, 0.5, (1 - Math.sin(a)) * 2.1, 28, k.tone(0.95)); else k.cyl('stone', 0, 5.2 + Math.sin(a) * 2.1, 0, Math.cos(a) * 3.2, Math.cos(b) * 3.2, (Math.sin(b) - Math.sin(a)) * 2.1, 28, k.tone(0.95), false); }
    for (let i = 0; i < 4; i++) { k.place(cx, Y, cz, 1); k.block(0, (i + 0.5) * 0.3, 4.6 + (3.5 - i) * 0.36, 2.6, 0.3, 0.42, { skip: 'u' }); } k.place(0, 0, 0);
    paving(k, 14.4, 37.2, -2.2, 3.6, Y + 0.02, { drop: 0.02 }); paving(k, -22.3, -14.4, -9.6, 3.6, Y + 0.02, { drop: 0.02 });
    // The river, led between stone banks past the only road in.
    const C = CANAL; for (const e of [-1, 1]) { const x0 = e * C.road, x1 = e * (C.end + 14); water(k, [[[x0 - e * 0.4, C.z - C.half - 1], [x1, C.z - C.half - 1], [x1, C.z + C.half + 1], [x0 - e * 0.4, C.z + C.half + 1]]], C.level); for (const s of [-1, 1]) for (let x = C.road + 0.5; x < C.end; x += 1.5) { const z = C.z + s * (C.half + 0.55); k.block(e * (x + 0.72), Y - 0.45, z, 1.48, 1.0, 1.1, { damp: (q) => (q[1] < Y - 0.35 ? 0.85 : 0.3) }); for (let j = 0; j < 2; j++) k.block(e * (x + 0.72), Y - 0.14, z + s * (1.2 + j * 1.25), 1.46, 0.36, 1.22, { damp: 0.45 + j * 0.3 }); if (Math.round(x * 2) % 9 === 0 || x < C.road + 1) k.block(e * (x + 0.72), Y + 0.3, z, 0.8, 0.6, 0.8, { cut: { f: 'c', b: 'c', l: 'd', r: 'd' } }); } }
    for (const e of [-1, 1]) { k.place(0, Y, C.z, e > 0 ? 1 : 3); k.wall(C.half + 0.6, 1.5, (u, v, o) => [u, v - 1.5, C.road + 0.15 + o], { rows: 3, damp: (u, v) => (v < 0.9 ? 0.9 : 0.4) }); k.frieze('b', C.half + 0.5, 0.55, (u, v, o) => [u, 0.1 + v, C.road + 0.2 + o]); k.block(0, 0.34, C.road - 0.15, C.half * 2 + 1.2, 0.68, 0.6); for (const u of [-1, 1]) { k.block(u * (C.half + 0.5), 0.6, C.road - 0.15, 0.95, 1.2, 0.95, { paint: true }); k.box('gilt', u * (C.half + 0.5), 1.26, C.road - 0.15, 1.05, 0.14, 1.05, GOLD); } } k.place(0, 0, 0);
  },
  templo_luna(k, Y) {
    // The pool the moon looks into: a round kerb, and a crescent of white stone standing out of the water.
    const p = POOL.templo_luna, R = p.r - 0.5; k.place(p.x, Y, p.z); drum(k, 0, 0, R, 0, 0.55, { seg: 10, rows: 1 }); ringOf(24, (a, b) => { const P = (t, q, y) => [Math.sin(t) * q, y, Math.cos(t) * q], A = 0.01; k.hexa([P(a + A, R - 0.55, 0.3), P(b - A, R - 0.55, 0.3), P(b - A, R + 0.06, 0.3), P(a + A, R + 0.06, 0.3)], [P(a + A, R - 0.5, 0.62), P(b - A, R - 0.5, 0.62), P(b - A, R, 0.62), P(a + A, R, 0.62)], { tint: k.tone(1.1) }); k.poly('stone', [P(a, R - 0.55, 0), P(b, R - 0.55, 0), P(b, R - 0.55, 0.4), P(a, R - 0.55, 0.4)], [-Math.sin(a), 0, -Math.cos(a)], k.tone(0.5)); });
    const n = 22; for (let i = 0; i < n; i++) water(k, [[[0, 0], ...[i, i + 1].map((j) => [Math.sin(j / n * TAU) * (R - 0.5), Math.cos(j / n * TAU) * (R - 0.5)])]], 0.42);
    for (let i = 0; i < 16; i++) { const a = -2.2 + i / 16 * 4.4, b = -2.2 + (i + 1) / 16 * 4.4, w = (t) => 0.95 * Math.cos(t / 4.4 * Math.PI) ** 0.8 + 0.02, P = (t, s, y) => [Math.sin(t) * (2.5 + s * w(t)) - 0.0, y, Math.cos(t) * (2.5 + s * w(t))]; k.hexa([P(a, -0.5, 0.2), P(b, -0.5, 0.2), P(b, 0.5, 0.2), P(a, 0.5, 0.2)], [P(a, -0.42, 0.66), P(b, -0.42, 0.66), P(b, 0.42, 0.66), P(a, 0.42, 0.66)], { tint: [1.75, 1.8, 1.9] }); }
    k.hexa([[-0.45, 0.1, -0.45], [0.45, 0.1, -0.45], [0.45, 0.1, 0.45], [-0.45, 0.1, 0.45]], [[-0.2, 1.7, -0.16], [0.14, 1.9, -0.16], [0.14, 1.9, 0.14], [-0.2, 1.7, 0.14]], { tint: k.tone(1.1) }); k.place(0, 0, 0);
    // Three gabled houses that lost their thatch, a leaning door in each and niches within.
    for (const [i, x] of [19.5, 27, 34.5].entries()) { const Z = -6, H = 2.5;
      k.place(x, Y, Z); for (const q of [0, 2]) { k.place(x, Y, -8.6, q); const at = (u, v, o) => [u, v, 0.36 - v * 0.04 + o]; if (q) k.wall(3, 2.6, at); else nicheWall(k, 3, 2.6, 0.95, 1.85, [-1.7, 0, 1.7], 0.56, at, 0.3); }
      for (const e of [-1, 1]) for (const q of [1, 3]) { k.place(x + e * 2.7, Y, Z + 0.1, q); k.wall(2.7, 2.5, (u, v, o) => [u, v, 0.35 - v * 0.03 + o]); k.wall(2.66, 2.5, (u, v, o) => [u * (1 - v / 2.62), 2.5 + v, 0.27 - v * 0.03 + o], { course: [0.45, 0.7], damp: 0.3 }); if (q === 1) for (const g of [-1, 1]) for (let i = 0; i < 4; i++) k.block(g * (2.36 - i * 0.62), 2.84 + i * 0.6, 0, 0.86, 0.16, 0.74, { rot: [0, 0, -g * 0.77], damp: 0.5 }); k.block(2.72, 1.25, 0, 0.12, 2.5, 0.66, {}); k.block(-2.72, 1.25, 0, 0.12, 2.5, 0.66, {}); }
      if (i === 1) { k.place(x, Y, Z + 0.1); for (const e of [-1, 1]) k.poly('thatch', [[-3.4, 2.45, e * 3.1], [3.4, 2.45, e * 3.1], [3.4, 5.35, 0], [-3.4, 5.35, 0]], [0, 1, e], [0.95, 0.85, 0.62]); for (const e of [-1, 1]) k.poly('thatch', [[-3.4, 2.4, e * 3.05], [3.4, 2.4, e * 3.05], [3.4, 5.25, 0], [-3.4, 5.25, 0]], [0, -1, -e], [0.35, 0.3, 0.2]); } }
    k.place(0, 0, 0); paving(k, 14.4, 37.4, -8.2, 3.6, Y + 0.02, { drop: 0.03 }); paving(k, -37, -14.4, -9.6, 3.6, Y + 0.02, { drop: 0.03 });
    // Stones that were carried this far and never set, still on their rollers.
    for (const [x, z, a] of [[17.4, 0.6, 0.2], [23.2, 1.1, -0.1], [30.8, 0.4, 0.1]]) { k.block(x, Y + 0.72, z, 2.1, 1.05, 1.15, { rot: [a, 0, 0.02], c: 0.12, damp: 0.5 }); for (let i = 0; i < 4; i++) k.beam('timber', [x - 0.8 + i * 0.52, Y + 0.12, z - 0.9], [x - 0.75 + i * 0.52, Y + 0.12, z + 0.9], 0.18, [0.6, 0.5, 0.36]); }
  },
};

/** Fig roots let down over the tiers, feeling their way from ledge to ledge. */
function figs(k, A, Y, PZ) {
  const { r } = k, bark = [2.1, 2.15, 2.1]; k.place(0, 0, 0);
  const fall = (q, u, from, to, w) => { k.place(0, Y, PZ, q); const pts = [], S = r.float(0, 6); let x = u; for (let i = from; i >= to; i--) { const y1 = (i + 1) * A.rise, e = A.edge(i); pts.push([x, y1 + 0.02 + w * 0.4, e - A.step * 0.75], [x + 0.1, y1 + w * 0.7, e - 0.3], [x + r.float(-0.2, 0.2), y1 - 0.05, e + 0.06 + w * 0.6]); for (let j = 1; j <= 4; j++) { x += Math.sin(S + i * 1.7 + j) * 0.22; pts.push([x, y1 - j / 4.3 * A.rise, e + 0.12 + 0.24 * j / 4 + w * 0.5]); } } k.root(pts, w, w * 0.45, bark, w > 0.14 ? 9 : 6); };
  for (const [q, u, from, to] of [[0, -5.4, 7, 2], [0, 6.8, 5, 0], [1, 1, 7, 5], [1, -3, 8, 5], [3, 2, 8, 5], [2, 0, 8, 1], [2, 5, 6, 0], [0, -11.5, 3, 0]]) for (let j = 0; j < 6; j++) fall(q, u + r.float(-1.5, 1.5), from - (j % 3 === 2 ? 1 : 0), Math.max(0, to + (j % 4 === 3 ? 1 : 0)), j ? r.float(0.05, 0.16) : 0.3);
  k.place(0, Y, PZ); const T = A.top; for (let j = 0; j < 11; j++) { const x0 = -3.4 + r.float(-0.8, 0.8), out = j % 2 ? 1 : -1, pts = [[-2.6 + r.float(-0.3, 0.3), T + 10.6, -1.2], [x0, T + 9.2, -1.2 + out * 0.75]]; for (let i = 1; i < 8; i++) pts.push([x0 - i * 0.16 + Math.sin(i * 1.3 + j) * 0.25, T + 9.2 - i * 0.66, -1.2 + out * (0.72 + i * 0.03)]); pts.push([x0 - 1.4, T + 4.75, -1.2 + out * 1.6], [x0 - 1.5, T + 4.6, out > 0 ? 2.45 : -3.65], [x0 - 1.4, T + 2.4, out > 0 ? 2.75 : -3.85], [x0 - 1.3, T + 0.05, out > 0 ? 2.8 : -3.95]); k.root(pts, r.float(0.09, 0.2), 0.05, bark); } k.place(0, 0, 0);
}

/** Everything of a city that never moves. */
export function layCity(k, { city, ascent, Y, PZ, columns, traps, fires, stelae, cell }) {
  const id = k.look.id, r = k.r; k._pz = PZ; pyramid(k, ascent, Y - 0.3, PZ); k.place(0, Y - 0.3, PZ); TEMPLE[id](k, ascent.top); if (id === 'xibalba') figs(k, ascent, Y - 0.3, PZ);
  gateWall(k, Y); columns.forEach((c, i) => pillar(k, c, i, Y)); k.place(0, 0, 0);
  paving(k, -14.4, 14.4, PZ + ascent.foot - 0.4, 3.6, Y + 0.02, { drop: { xibalba: 0.14, templo_sol: 0.05, ciudad_oro: 0.01, templo_luna: 0.02 }[id], paint: id === 'templo_sol' ? (u, v) => Math.abs(Math.abs(u) - 7) < 0.7 : null });
  const slab = (x, z) => Math.abs(x) < 3.25 && z > 29.7 && z < 36.3; paving(k, -3.2, 3.2, 5.8, 46, Y + 0.018, { drop: id === 'xibalba' ? 0.16 : 0.03, skip: slab }); k.poly('stone', [[-3.3, Y + 0.008, 29.6], [3.3, Y + 0.008, 29.6], [3.3, Y + 0.008, 36.4], [-3.3, Y + 0.008, 36.4]], [0, 1, 0], EARTH); for (const e of [-1, 1]) paving(k, e > 0 ? 3.25 : -13.6, e > 0 ? 13.6 : -3.25, 5.8, 15.9, Y + 0.01, { drop: { xibalba: 0.5, templo_sol: 0.3, ciudad_oro: 0.12, templo_luna: 0.25 }[id] });
  // The gates that hold the traps: broken walls to either side, and pillars where the stone swings.
  for (const w of traps.walls) { const along = w.w > w.d, L = along ? w.w : w.d, S = r.float(0, 6); k.place(w.x, Y, w.z, along ? 0 : 1); courses(k, -L / 2, L / 2, 0, along ? w.d : w.w, (u) => (!along || Math.abs(w.x + u) < 6 ? 3 : { xibalba: 1.6, templo_sol: 2.2, ciudad_oro: 2.8, templo_luna: 2.6 }[id] + Math.sin(u * 1.1 + S) * (id === 'xibalba' ? 0.8 : 0.35)), { h: id === 'templo_luna' ? 0.75 : 0.5, len: id === 'templo_luna' ? [0.9, 1.8] : [0.7, 1.4], paint: id === 'ciudad_oro' ? (x, y) => y < 2 : null }); if (!along) for (const q of [0, 2]) { k.place(w.x, Y, w.z, q + 1); k.frieze({ xibalba: 'a', templo_sol: 'a', ciudad_oro: 'b', templo_luna: 'a' }[id], L / 2 - 0.1, 0.72, (u, v, o) => [u, 2.05 + v, w.w / 2 + 0.05 + o], { drop: id === 'xibalba' ? 0.1 : 0 }); } }
  k.place(0, Y, 0); for (const e of [-1, 1]) for (let i = 0; i < 4; i++) for (const y of [0.9, 1.35]) k.box('timber', e * 3.17, y, 35.4 - i * 1.6, 0.05, 0.16, 0.16, [0.02, 0.02, 0.02]); // the holes the darts come from
  for (const s of traps.stones) { for (const e of [-1, 1]) for (let j = 0; j < 7; j++) k.block(e * 3.85, 0.49 + j * 0.97, s.z, 1.25, 0.96, 1.2, { skip: 'ut', c: k.look.edge, paint: id === 'ciudad_oro' && j < 3, cut: j === 4 ? { f: 'c', b: 'c' } : {} }); k.block(0, 7.1, s.z, 9.4, 0.7, 1.4, { damp: 0.7 }); for (const q of [0, 2]) { k.place(0, Y, s.z, q); k.frieze(id === 'templo_luna' ? 'b' : 'a', 4.6, 0.62, (u, v, o) => [u, 6.8 + v, 0.72 + o]); } k.place(0, Y, 0); }
  for (const f of traps.fires) for (let i = 0; i < 6; i++) { k.block(-2.6 + i * 1.04, 0.05, f.z, 0.8, 0.16, 0.62, { skip: 'u', damp: 0 }); k.box('timber', -2.6 + i * 1.04, 0.135, f.z, 0.5, 0.012, 0.3, [0.015, 0.012, 0.01]); }
  // Altar, fire bowls and the feet of the glyph stones.
  k.block(0, 0.2, -6, 3.8, 0.4, 2.2); k.block(0, 0.75, -6, 2.9, 0.75, 1.5, { skip: 'ut' }); for (const q of [0, 2]) { k.place(0, Y, -6, q); k.frieze({ xibalba: 'b', templo_sol: 'b', ciudad_oro: 'b', templo_luna: 'b' }[id], 1.42, 0.7, (u, v, o) => [u, 0.42 + v, 0.78 + o]); } k.place(0, Y, 0); k.block(0, 1.2, -6, 3.3, 0.18, 1.9, { paint: id === 'templo_sol' });
  for (const s of stelae) k.block(s.x, 0.25, s.z, 1.5, 0.5, 2.6); for (const [x, z] of fires) { k.cyl('stone', x, 0, z, 0.34, 0.26, 1, 12, k.tone()); k.cyl('stone', x, 1, z, 0.3, 0.55, 0.3, 14, k.tone()); }
  k.place(0, 0, 0); COURTS[id](k, Y, cell); k.place(0, 0, 0);
  // What has come down lies where it fell, at the corners and under the broken flights.
  if (id !== 'templo_luna') for (const [q, u, n] of id === 'xibalba' ? [[0, -14, 26], [0, 13.5, 18], [1, 12, 22], [3, -9, 18], [2, 6, 24]] : [[1, 11, 8], [3, -12, 8]]) { const a = onFace(q, u, ascent.out + 1.3); heap(k, a.x, Y - 0.1, a.z + PZ, id === 'xibalba' ? 2.6 : 1.5, n); }
}
/** Where the smoke of a city's fires goes up from. */
export const hearthsOf = (city, A, Y, PZ) => (city.id === 'templo_sol' ? [-1, 1].map((e) => ({ x: e * 4.75, y: Y - 0.3 + A.top + 1.35, z: PZ + 4.6 })) : []);
/** Trees that have taken root on the stones themselves. For foliage.js. */
export function rooted(city, A, Y, PZ) {
  if (city.id !== 'xibalba') return []; const T = Y - 0.3 + A.top, on = (q, u, i, sp, s) => { const a = onFace(q, u, A.edge(i + 1) + 0.7); return { sp, x: a.x, y: Y - 0.3 + (i + 1) * A.rise - 0.15, z: a.z + PZ, s, yaw: u * 1.7 + q, c: [0.95, 1, 0.9, 1] }; };
  return [{ sp: 'tree0', x: -2.6, y: T + 10.1, z: PZ - 1.2, s: 0.5, yaw: 1, c: [0.95, 1, 0.9, 1] }, on(2, 0.5, 6, 'tree1', 0.6), on(1, -4.2, 6, 'tree0', 0.42), on(3, 5.5, 5, 'sapling', 1.6), on(0, -8.5, 5, 'sapling', 1.5)];
}

// ---- The glyph stones ----
const GROUND = { xibalba: [150, 145, 128], templo_sol: [66, 62, 61], ciudad_oro: [188, 150, 100], templo_luna: [150, 151, 150] };
let grain = null;
/** Soft noise at several scales, worked out once for all the glyphs. */
function grainOf(N) {
  if (grain) return grain; const rnd = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
  return grain = [60, 46, 34, 11, 9, 5, 4, 3].map((s) => { const n = Math.ceil(N / s) + 2, G = Float32Array.from({ length: n * n }, (_, i) => rnd(i % n, Math.floor(i / n) + s * 31)), A = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = Math.floor(x / s), j = Math.floor(y / s), f = x / s - i, g = y / s - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), p = j * n + i; A[y * N + x] = (G[p] * (1 - u) + G[p + 1] * u) * (1 - v) + (G[p + n] * (1 - u) + G[p + n + 1] * u) * v; } return A; });
}
/** A glyph cut into the city's own stone: colour and relief, from a drawing in black (cut away) on white. */
export function glyphTextures(scene, id, name, draw) {
  const N = 512, pic = document.createElement('canvas'); pic.width = pic.height = N; const c = pic.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#fff'; c.fillRect(0, 0, N, N); c.filter = 'blur(3px)'; c.translate(N, N); c.rotate(Math.PI); c.scale(N / 256, N / 256); draw(c);
  const src = c.getImageData(0, 0, N, N).data, h = new Float32Array(N * N), G = GROUND[id] || GROUND.xibalba, [S60, S46, S34, S11, S9, S5, S4, S3] = grainOf(N), o = name.length * 7919 % (N * N);
  const A = new DynamicTexture(`glyph_${name}`, N, scene, true), B = new DynamicTexture(`glyphN_${name}`, N, scene, true), a = A.getContext(), b = B.getContext(), ai = a.createImageData(N, N), bi = b.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = src[(y * N + x) * 4] / 255 * 5 + S46[(y * N + x + o) % (N * N)] * 1.3 + S9[(y * N + x + o) % (N * N)] * 0.5 + S3[(y * N + x + o) % (N * N)] * 0.28;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4, at = (u, v) => h[Math.min(N - 1, Math.max(0, y + v)) * N + Math.min(N - 1, Math.max(0, x + u))], dx = (at(1, 0) - at(-1, 0)) * 0.7, dy = (at(0, 1) - at(0, -1)) * 0.7, l = 1 / Math.hypot(dx, dy, 1), cut = 1 - src[i] / 255, k = (0.78 + S60[(y * N + x + o) % (N * N)] * 0.3 + S5[(y * N + x + o) % (N * N)] * 0.14) * (1 - 0.72 * cut), moss = Math.max(0, Math.min(1, (S34[(y * N + x + o) % (N * N)] * 0.6 + S11[(y * N + x + o) % (N * N)] * 0.4 + cut * 0.12 - (id === 'xibalba' ? 0.52 : 0.68)) * 7));
    for (let q = 0; q < 3; q++) ai.data[i + q] = Math.min(255, G[q] * k + ([74, 86, 42][q] * (0.7 + S4[(y * N + x + o) % (N * N)] * 0.5) - G[q] * k) * moss * 0.85); bi.data[i] = 127.5 - dx * l * 127.5; bi.data[i + 1] = 127.5 + dy * l * 127.5; bi.data[i + 2] = l * 127.5 + 127.5; ai.data[i + 3] = bi.data[i + 3] = 255;
  }
  a.putImageData(ai, 0, 0); b.putImageData(bi, 0, 0); A.update(); B.update(); A.anisotropicFilteringLevel = B.anisotropicFilteringLevel = 8; return { a: A, n: B };
}
