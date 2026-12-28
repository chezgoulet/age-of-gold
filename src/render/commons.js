// What people make of the ground they live on. In a native town: the batey with
// its carved stones, cooking fires, the barbacoa, hammocks, mounded gardens and
// dugouts. At a mission: rows under the hoe, the plaza cross, the oven and the
// graves. Behind a port: its provision grounds. Also the smoke and fire that rise from any hearth.
import { ParticleSystem, Vector3, Color4 } from '@babylonjs/core';
import { puffSheet } from './naval.js';
import { breeze } from './faces.js';

const TAU = Math.PI * 2;
const BARK = [1.5, 1.3, 1.05], DARK = [0.9, 0.76, 0.62], SOIL = [0.1, 0.07, 0.045], ASH = [0.09, 0.085, 0.08], STONE = [1.15, 1.12, 1.05], CUT = [1.7, 1.65, 1.5], BONE = [0.62, 0.56, 0.44];

function fireplace(k, r) { // ring of stones, crossed logs, a pot on three sticks
  k.cyl('cloth', 0, 0.005, 0, 0.62, 0.5, 0.035, 12, ASH);
  for (let i = 0; i < 11; i++) { const a = i / 11 * TAU, s = r.float(0.1, 0.16); k.cyl('rubble', Math.cos(a) * 0.66, -0.02, Math.sin(a) * 0.66, s, s * 0.7, s * 1.35, 6, STONE); }
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.3; k.beam('timber', [Math.cos(a) * 0.62, 0.07, Math.sin(a) * 0.62], [Math.cos(a) * 0.06, 0.2, Math.sin(a) * 0.06], 0.085, i % 2 ? [0.3, 0.25, 0.22] : DARK); }
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; k.beam('timber', [Math.cos(a) * 0.8, 0, Math.sin(a) * 0.8], [Math.cos(a + 3.1) * 0.05, 1.55, Math.sin(a + 3.1) * 0.05], 0.05, BARK); }
  k.beam('timber', [0, 1.5, 0], [0, 0.82, 0], 0.014, BONE);
  k.cyl('ashlar', 0, 0.44, 0, 0.13, 0.25, 0.17, 12, [0.36, 0.2, 0.13], false); k.cyl('ashlar', 0, 0.61, 0, 0.25, 0.19, 0.17, 12, [0.4, 0.22, 0.14], false); k.cyl('ashlar', 0, 0.78, 0, 0.19, 0.22, 0.05, 12, [0.44, 0.25, 0.16]);
}
function log(k, len, thick) { k.cyl('timber', 0, 0, 0, 0.09, 0.09, 0.22, 6, DARK); for (const s of [-1, 1]) k.box('timber', s * len * 0.34, 0.12, 0, 0.16, 0.24, 0.3, DARK); k.beam('timber', [-len / 2, 0.3, 0], [len / 2, 0.3, 0], thick, BARK); }

function barbacoa(k, r) { // green-stick grill with the morning's catch
  for (const x of [-1, 1]) for (const z of [-0.5, 0.5]) k.beam('timber', [x, 0, z], [x, 1.05, z], 0.07, BARK);
  for (const z of [-0.5, 0.5]) k.beam('timber', [-1.15, 0.92, z], [1.15, 0.92, z], 0.055, BARK);
  for (let i = 0; i < 12; i++) k.beam('timber', [-1 + i * 0.18, 0.96, -0.62], [-1 + i * 0.18, 0.96, 0.62], 0.03, DARK);
  for (let i = 0; i < 9; i++) fish(k, -0.88 + i * 0.22, 1.0, r.float(-0.12, 0.12), r.float(0.36, 0.5), false);
  k.cyl('cloth', 0, 0.005, 0, 0.75, 0.6, 0.05, 12, ASH); for (let i = 0; i < 5; i++) k.beam('timber', [-0.6 + i * 0.25, 0.09, -0.35], [-0.45 + i * 0.25, 0.12, 0.35], 0.08, [0.3, 0.25, 0.22]);
}
function fish(k, x, y, z, l, hang) {
  const c = [0.42, 0.4, 0.36], d = [0.2, 0.19, 0.18], P = hang ? (u, v, w) => [x + w, y - u, z + v] : (u, v, w) => [x + v, y + w + 0.03, z - l / 2 + u];
  for (const w of [-0.022, 0.022]) { const n = hang ? [w, 0, 0] : [0, w, 0], q = w > 0 ? d : c; k.poly('cloth', [P(0, 0, 0), P(l * 0.35, 0.075, w), P(l * 0.8, 0.015, 0), P(l * 0.35, -0.075, w)], n, q); k.poly('cloth', [P(l * 0.78, 0, 0), P(l, 0.07, 0), P(l * 0.93, 0, 0), P(l, -0.07, 0)], n, d); }
}
function dryingRack(k, r) {
  for (const x of [-1.5, 1.5]) for (const s of [-1, 1]) k.beam('timber', [x, 0, s * 0.5], [x, 2.05, -s * 0.06], 0.07, BARK);
  for (const y of [1.95, 1.3]) { k.beam('timber', [-1.75, y, 0], [1.75, y, 0], 0.05, BARK); for (let i = 0; i < 13; i++) if (r.next() < 0.85) fish(k, -1.35 + i * 0.225, y - 0.03, 0, r.float(0.3, 0.46), true); }
}

function hammock(k, tint) {
  for (const x of [-1.75, 1.75]) k.beam('timber', [x, 0, 0], [x * 1.04, 1.75, 0], 0.13, BARK);
  const N = 10, M = 4, P = (i, j) => { const u = i / N, v = j / M - 0.5, w = Math.sin(u * Math.PI) ** 0.5 * 0.95, x = -1.3 + u * 2.6; return [x, 1.28 - Math.sin(u * Math.PI) * 0.72 + Math.abs(v) ** 2 * w * 1.1, v * w]; };
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) k.poly('cloth', [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], [0, 1, 0], (i >> 1) % 2 ? tint : [0.62, 0.55, 0.42]);
  for (const s of [-1, 1]) for (const z of [-0.06, 0, 0.06]) k.beam('timber', [s * 1.3, 1.28, z], [s * 1.79, 1.6, 0], 0.016, BONE);
}

/** Upright slab of the ball court; some carry the pecked face of a zemi. */
function slab(k, r, carved) {
  const w = r.float(0.55, 0.9), h = carved ? r.float(1.35, 1.75) : r.float(0.7, 1.3), d = r.float(0.16, 0.26), lean = r.float(-0.07, 0.07), g = r.float(0.75, 1), c = STONE.map((v) => v * g);
  const X = [-w / 2, -w * 0.42, -w * 0.1, w * 0.28, w / 2 * 0.92, w / 2], Y = [0, h * 0.82, h, h * 0.95, h * 0.72, 0], F = X.map((x, i) => [x + lean * Y[i], Y[i] - 0.05]);
  for (const s of [-1, 1]) for (const [a, b, e, f] of [[0, 1, 4, 5], [1, 2, 3, 4]]) k.poly('mossrock', [a, b, e, f].map((i) => [F[i][0], F[i][1], s * d / 2 * (Y[i] ? 0.82 : 1)]), [0, 0, s], c);
  for (let i = 0; i < 5; i++) { const a = F[i], b = F[i + 1], A = d / 2 * (Y[i] ? 0.82 : 1), B = d / 2 * (Y[i + 1] ? 0.82 : 1); k.poly('mossrock', [[a[0], a[1], -A], [b[0], b[1], -B], [b[0], b[1], B], [a[0], a[1], A]], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - h * 0.4, 0], c); }
  if (!carved) return;
  const z = d / 2 * 0.9 + 0.012, y = h * 0.62, arc = (cx, cy, q, a0, a1, n) => { for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * i / n, b = a0 + (a1 - a0) * (i + 1) / n; k.beam('ashlar', [cx + Math.cos(a) * q, cy + Math.sin(a) * q, z], [cx + Math.cos(b) * q, cy + Math.sin(b) * q, z], 0.026, CUT); } };
  arc(0, y, w * 0.33, 0, TAU, 14); for (const s of [-1, 1]) arc(s * w * 0.13, y + 0.06, 0.05, 0, TAU, 7); arc(0, y - 0.05, 0.1, Math.PI * 1.15, Math.PI * 1.85, 5);
  for (let i = 0; i < 7; i++) { const a = 0.35 + i * 0.4; k.beam('ashlar', [Math.cos(a) * w * 0.36, y + Math.sin(a) * w * 0.36, z], [Math.cos(a) * w * 0.44, y + Math.sin(a) * w * 0.44, z], 0.022, CUT); }
}

function cemi(k) { // three-pointed spirit stone on a carved post, offerings before it
  k.cyl('timber', 0, 0, 0, 0.24, 0.2, 1.1, 8, DARK); for (const y of [0.25, 0.55, 0.85]) k.cyl('timber', 0, y, 0, 0.26, 0.26, 0.07, 8, [1.9, 1.5, 1.1]);
  const T = [0, 1.85, 0], B = [[-0.42, 1.16, 0], [0, 1.12, 0.24], [0.42, 1.16, 0], [0, 1.12, -0.24]]; for (let i = 0; i < 4; i++) { const a = B[i], b = B[(i + 1) % 4]; k.poly('ashlar', [a, b, T], [a[0] + b[0], 0.4, a[2] + b[2]], CUT); }
  for (const s of [-1, 1]) k.cyl('gilt', s * 0.1, 1.38, 0.13, 0.035, 0.02, 0.03, 6); k.cyl('ashlar', 0.3, 0, 0.6, 0.12, 0.2, 0.1, 10, [0.44, 0.25, 0.16]); k.cyl('ashlar', -0.35, 0, 0.65, 0.1, 0.16, 0.12, 10, [0.4, 0.22, 0.14]);
}

/** One bed: a run of earth ridges or round mounds with something growing out of them. */
function garden(k, r, w, d, crop, mounds, sow) {
  const plant = (x, y, z) => sow({ sp: crop, x, y, z, s: r.float(0.75, 1.15), yaw: r.float(0, TAU) }); // drawn with the rest of what grows (SPECIES in foliage.js)
  // Turned earth: uneven in colour, with clods lying where the hoe left them.
  const earth = (v) => { const g = v * r.float(0.8, 1.2); return [0.2 * g, 0.135 * g, 0.09 * g]; }, clod = (x, y, z) => k.cyl('plaster_worn', x, y - 0.02, z, r.float(0.03, 0.075), 0.015, r.float(0.03, 0.06), 5, earth(1.1));
  if (mounds) {
    const R = [0.7, 0.58, 0.42, 0.24, 0.03], Y = [-0.05, 0.05, 0.16, 0.235, 0.265];
    for (let x = -w / 2 + 0.6; x < w / 2; x += 1.25) for (let z = -d / 2 + 0.6; z < d / 2; z += 1.25) {
      const px = x + r.float(-0.12, 0.12), pz = z + r.float(-0.12, 0.12), g = r.float(0.85, 1.12), c = earth(1);
      const N = 11, wob = r.float(0, TAU), at = (i, a) => { const q = R[i] * g * (1 + 0.07 * Math.sin(a * 3 + wob) + 0.04 * Math.sin(a * 7 + wob * 2)); return [px + Math.sin(a) * q, Y[i] * g, pz + Math.cos(a) * q]; };
      for (let i = 0; i < 4; i++) for (let m = 0; m < N; m++) { const a = m / N * TAU, b = (m + 1) / N * TAU, mid = (a + b) / 2, lean = [0.9, 0.6, 0.4, 0.15][i]; k.poly('plaster_worn', [at(i, a), at(i, b), at(i + 1, b), at(i + 1, a)], [Math.sin(mid) * lean, 1, Math.cos(mid) * lean], c.map((v) => v * (0.85 + i * 0.06))); }
      for (let i = 0; i < 16; i++) { const a = r.float(0, TAU), q = r.float(0.12, 0.74); clod(px + Math.sin(a) * q, q > 0.6 ? 0.03 : 0.29 - q * 0.4, pz + Math.cos(a) * q); }
      plant(px - 0.1, 0.25 * g, pz); if (r.next() < 0.6) plant(px + 0.2, 0.21 * g, pz + 0.12);
    }
    return;
  }
  for (let x = -w / 2 + 0.45; x < w / 2; x += 0.9) {
    const n = Math.ceil(d / 0.55), edge = (s, i) => x + s * (0.4 + 0.045 * Math.sin(i * 2.3 + x * 7 + s)), top = (i) => 0.15 + 0.035 * Math.sin(i * 1.7 + x * 5); // a ridge drawn with a hoe, not a ruler
    for (let i = 0; i < n; i++) { const z0 = -d / 2 + d * i / n, z1 = -d / 2 + d * (i + 1) / n; for (const s of [-1, 1]) k.poly('plaster_worn', [[edge(s, i), -0.03, z0], [edge(s, i + 1), -0.03, z1], [x, top(i + 1), z1], [x, top(i), z0]], [s * 0.45, 1, 0], earth(s > 0 ? 1.08 : 0.95)); clod(x + r.float(-0.42, 0.42), 0.05, r.float(z0, z1)); }
    for (let z = -d / 2 + 0.3; z < d / 2; z += crop === 'greens' ? 0.5 : 0.62) if (r.next() < 0.92) plant(x + r.float(-0.05, 0.05), 0.15, z + r.float(-0.08, 0.08));
  }
}
function wattle(k, r, w, d) { // woven fence with a gap for the gate at +z
  const side = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / 0.55); for (let i = 0; i <= n; i++) { const u = i / n, x = a[0] + (b[0] - a[0]) * u, z = a[1] + (b[1] - a[1]) * u; k.beam('timber', [x, 0, z], [x + r.float(-0.04, 0.04), r.float(0.8, 1), z], 0.05, BARK); } for (let h = 0; h < 5; h++) k.beam('timber', [a[0], 0.14 + h * 0.15, a[1]], [b[0], 0.16 + h * 0.15, b[1]], 0.036, h % 2 ? DARK : BARK); };
  const x = w / 2, z = d / 2; side([-x, -z], [x, -z]); side([-x, -z], [-x, z]); side([x, -z], [x, z]); side([-x, z], [-0.75, z]); side([0.75, z], [x, z]);
}

/** Dugout: a single hollowed trunk, square-ended and burnt inside. */
export function dugout(k, len, slope = [0, 0], paddle = true) {
  const N = 12, M = 5, P = (i, j, s, t) => { const e = Math.abs(i / N * 2 - 1), w = (0.42 - t) * (1 - e ** 3.5 * 0.55), a = j / M * 1.5, x = s * w * Math.sin(a), y = 0.04 + t + e ** 4 * 0.22 + (0.5 + e ** 4 * 0.12 - t) * (1 - Math.cos(a)), z = (i / N - 0.5) * (len - t * 2.4); return [x, y + x * slope[0] + z * slope[1], z]; };
  for (const s of [-1, 1]) for (let i = 0; i < N; i++) {
    for (let j = 0; j < M; j++) { k.poly('timber', [P(i, j, s, 0), P(i + 1, j, s, 0), P(i + 1, j + 1, s, 0), P(i, j + 1, s, 0)], [s, -0.6, 0], [1.25, 1.0, 0.76]); k.poly('timber', [P(i, j, s, 0.06), P(i + 1, j, s, 0.06), P(i + 1, j + 1, s, 0.06), P(i, j + 1, s, 0.06)], [-s, 0.6, 0], [0.5, 0.4, 0.32]); }
    k.poly('timber', [P(i, M, s, 0), P(i + 1, M, s, 0), P(i + 1, M, s, 0.06), P(i, M, s, 0.06)], [0, 1, 0], BARK);
  }
  for (const i of [0, N]) for (const s of [-1, 1]) for (let j = 0; j < M; j++) k.poly('timber', [P(i, j, s, 0), P(i, j + 1, s, 0), P(i, M, 0, 0)], [0, 0, i ? 1 : -1], BARK);
  if (paddle) { k.beam('timber', [0.1, 0.46 - len * 0.2 * slope[1], -len * 0.2], [0.16, 0.54 + len * 0.16 * slope[1], len * 0.16], 0.036, BARK); k.poly('planks', [[0.04, 0.55 + len * 0.16 * slope[1], len * 0.16], [0.28, 0.55 + len * 0.16 * slope[1], len * 0.16], [0.24, 0.56 + len * 0.26 * slope[1], len * 0.26], [0.08, 0.56 + len * 0.26 * slope[1], len * 0.26]], [0, 1, 0], [1.2, 1.1, 0.9]); }
}

function torch(k) { k.beam('timber', [0, 0, 0], [0.05, 2.1, 0], 0.09, BARK); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; k.beam('timber', [0.05, 1.85, 0], [0.05 + Math.cos(a) * 0.12, 2.24, Math.sin(a) * 0.12], 0.025, DARK); } k.cyl('thatch', 0.05, 1.98, 0, 0.05, 0.1, 0.24, 7, [0.35, 0.28, 0.2]); }

function crucifix(k) { // stepped stone foot, tall squared timbers
  [[1.7, 0.28], [1.25, 0.28], [0.8, 0.34]].reduce((y, [q, h]) => { k.box('ashlar', 0, y + h / 2, 0, q * 2, h, q * 2, [0.95, 0.92, 0.85]); return y + h; }, 0);
  k.box('timber', 0, 3.4, 0, 0.26, 5, 0.26, DARK); k.box('timber', 0, 4.8, 0, 2.3, 0.25, 0.24, DARK); k.box('timber', 0, 5.55, 0.02, 0.62, 0.18, 0.05, BARK);
}
function grave(k, r) { k.cyl('cloth', 0, -0.05, 0.75, 0.62, 0.36, 0.2, 9, SOIL.map((v) => v * 1.7)); const h = r.float(0.7, 1.05), l = r.float(-0.08, 0.08); if (r.next() < 0.7) { k.beam('timber', [0, 0, 0], [l, h, 0], 0.09, BARK); k.beam('timber', [l - 0.27, h * 0.72, 0], [l + 0.27, h * 0.72 + l, 0], 0.075, BARK); } else k.box('ashlar', 0, h * 0.4, 0, 0.56, h * 0.8, 0.13, STONE); for (let i = 0; i < 5; i++) { const a = r.float(0, TAU); k.cyl('rubble', Math.cos(a) * 0.5, 0, 0.75 + Math.sin(a) * 0.55, 0.08, 0.05, 0.09, 5, STONE); } }
function oven(k) { // beehive oven on a rubble bench
  k.box('rubble', 0, 0.35, 0, 2.3, 0.7, 2, STONE); const H = [0, 0.32, 0.66, 0.94, 1.12, 1.18], R = [0.9, 0.92, 0.8, 0.55, 0.28, 0.02]; for (let i = 0; i < 5; i++) k.cyl('plaster_worn', 0, 0.7 + H[i], -0.05, R[i], R[i + 1], H[i + 1] - H[i], 14, [0.85, 0.66, 0.5], false);
  k.box('brick', 0, 0.98, 0.86, 0.72, 0.56, 0.14, [0.9, 0.75, 0.65]); k.box('cloth', 0, 0.94, 0.935, 0.44, 0.4, 0.02, [0.012, 0.01, 0.01]); k.beam('timber', [0.95, 0, 1.15], [1.05, 2, 0.85], 0.04, BARK);
}
function hay(k) { const c = [1.25, 1.05, 0.62]; k.cyl('thatch', 0, 0, 0, 1.15, 1.35, 0.9, 14, c, false); k.cyl('thatch', 0, 0.9, 0, 1.35, 0.75, 0.8, 14, c, false); k.cyl('thatch', 0, 1.7, 0, 0.75, 0.05, 0.55, 14, c, false); k.beam('timber', [0, 2, 0], [0, 2.6, 0], 0.07, BARK); }

/** Lay out a village or mission commons. `free` answers for walls, the road and clutter already down. */
export function furnishCommons(k, layout, r, { heightAt, free, clutter, seats }) {
  const out = { hearths: [], torches: [], spots: [], beds: [], crops: [] }, q = (yaw) => yaw / (Math.PI / 2);
  const open = (x, z, pad) => free(x, z, pad) && !clutter.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + pad);
  const at = (o, lx, lz) => { const c = Math.cos(o.yaw), s = Math.sin(o.yaw); return { x: o.x + lx * c + lz * s, z: o.z - lx * s + lz * c }; };
  /** Find level, empty ground for a w × d rectangle between two radii. */
  const site = (w, d, r0, r1, { yaws = null, sector = null } = {}) => {
    for (let i = 0; i < 220; i++) {
      const a = sector ? sector[0] + r.float(-sector[1], sector[1]) : r.float(0, TAU), R = r.float(r0, r1), o = { x: Math.sin(a) * R, z: Math.cos(a) * R * 0.95 + 3, yaw: yaws ? yaws[i % yaws.length] : r.float(0, TAU) }, h = heightAt(o.x, o.z); let ok = h > 1.6;
      for (let x = -w / 2; ok && x <= w / 2 + 0.01; x += w / Math.ceil(w / 1.6)) for (let z = -d / 2; ok && z <= d / 2 + 0.01; z += d / Math.ceil(d / 1.6)) { const p = at(o, x, z); ok = open(p.x, p.z, 0.6) && Math.abs(heightAt(p.x, p.z) - h) < 0.35; }
      if (ok) return o;
    }
    return null;
  };
  const put = (o, lx, lz, yaw, fn, rad) => { const p = at(o, lx, lz); k.place(p.x, heightAt(p.x, p.z), p.z, q(o.yaw + yaw)); fn(); if (rad) clutter.push({ x: p.x, z: p.z, r: rad }); return p; };
  const spot = (type, o, lx, lz, yaw, state, x = {}) => out.spots.push({ type, ...at(o, lx, lz), yaw: o.yaw + yaw, state, ...x });
  const beds = (crops, n, r0, r1, mounds, fenced) => {
    for (let i = 0; i < n; i++) {
      const w = mounds ? 6.4 : 5.6, d = mounds ? 5.2 : 6.6, o = site(w + 1.6, d + 1.6, r0, r1, { yaws: mounds ? null : [0, Math.PI / 2, Math.PI] }); if (!o) continue;
      put(o, 0, 0, 0, () => { garden(k, r, w, d, crops[i % crops.length], mounds, (p) => { const q2 = at(o, p.x, p.z); out.crops.push({ ...p, ...q2, y: heightAt(o.x, o.z) + p.y - 0.03 }); }); if (fenced) wattle(k, r, w + 1, d + 1); }); out.beds.push({ x: o.x, z: o.z, r: Math.hypot(w, d) / 2 });
      for (const [x, z] of [[-w / 4, -d / 4], [w / 4, -d / 4], [-w / 4, d / 5], [w / 4, d / 5]]) clutter.push({ ...at(o, x, z), r: w / 3.3 });
      if (fenced) spot('plant', o, 0, d / 2 + 1.15, Math.PI, 'workFix', { long: true });
      else for (const s of [-1, 1]) spot('plant', o, s * (w / 2 + 0.75), s * d * 0.2, -s * Math.PI / 2, s > 0 ? 'workHarvest' : 'workPlant', { long: true });
    }
  };
  const camp = (o, cook) => {
    put(o, 0, 0, 0, () => fireplace(k, r), 0.85); out.hearths.push({ x: o.x, y: heightAt(o.x, o.z) + 0.2, z: o.z, fire: 1 });
    for (const a of [0.9, 3.0, 5.0]) { const L = 1.7, p = put(o, Math.sin(a) * 2.1, Math.cos(a) * 2.1, a, () => log(k, L, 0.27), 0.45); for (const s of [-0.42, 0.42]) seats.push({ x: p.x + Math.cos(o.yaw + a) * s, z: p.z - Math.sin(o.yaw + a) * s, yaw: o.yaw + a + Math.PI, bench: true }); }
    if (cook) spot('plant', o, 0, -1.35, 0, 'workFix', { long: true });
  };

  if (layout.isTown) {
    // Provision grounds behind the last houses: a port eats what is grown within a walk of it, and a big one keeps more under the hoe.
    beds(['greens', 'cassava', 'greens', 'maize', 'greens'], 5, 36, 66, false, true); // where townsfolk walk (NavGrid ends at seventy metres)
    beds(['maize', 'cassava', 'greens'], 3, layout.plateau * 0.72, layout.plateau * 0.99, false, true);
    { const o = site(3.2, 3.2, layout.plateau * 0.6, layout.plateau * 0.95); if (o) put(o, 0, 0, 0, () => hay(k), 1.35); }
    return out;
  }
  if (layout.folk) {
    // Somebody else's fires: beef smoking on green sticks, hides pegged out, hammocks where there is shade.
    const beef = layout.folk === 'hunters' || layout.folk === 'cimarrons' ? 3 : 1;
    for (let i = 0; i < (layout.few ? 2 : 3); i++) { const o = site(5.4, 5.4, 7, 26); if (o) camp(o, i === 0); }
    for (let i = 0; i < beef; i++) { const o = site(2.6, 2.4, 9, 28); if (o) { put(o, 0, 0, 0, () => barbacoa(k, r), 1.1); out.hearths.push({ x: o.x, y: heightAt(o.x, o.z) + 0.3, z: o.z, fire: 0.35, smoke: 1.8 }); if (!i) spot('plant', o, 0, 1.6, Math.PI, 'interact', { long: true }); } }
    for (let i = 0; i < beef + 1; i++) { const o = site(3.6, 1.6, 10, 34); if (o) put(o, 0, 0, 0, () => dryingRack(k, r), 1.2); }
    for (let i = 0; i < 4; i++) { const o = site(3.8, 1.4, 10, 30); if (o) { put(o, 0, 0, 0, () => hammock(k, [[0.42, 0.1, 0.06], [0.1, 0.17, 0.26], [0.45, 0.3, 0.08]][i % 3])); for (const x of [-1.2, 0, 1.2]) clutter.push({ ...at(o, x, 0), r: 0.6 }); } }
    if (layout.folk === 'cimarrons') beds(['maize', 'cassava', 'maize'], 4, 20, layout.plateau * 0.8, true, false);
  } else if (layout.isVillage) {
    // The batey: earth court between two files of standing stones.
    const c = site(11, 17, 8, 24, { yaws: [0, Math.PI / 2] }); out.court = c;
    if (c) {
      for (const s of [-1, 1]) for (let i = 0; i < 9; i++) put(c, s * 4.7, -7.2 + i * 1.8 + r.float(-0.15, 0.15), -s * Math.PI / 2 + r.float(-0.08, 0.08), () => slab(k, r, i % 3 === 1), 0.42);
      for (let i = 0; i < 4; i++) put(c, -2.4 + i * 1.6, -8.3, 0, () => slab(k, r, i === 1 || i === 2), 0.42);
      for (const [x, z, st] of [[-1.6, -3, 'cheer'], [1.8, -1, 'dance'], [-0.8, 2.6, 'cheer'], [2, 4.4, 'talk']]) spot('court', c, x, z, Math.atan2(-x, -z), st);
      for (const s of [-1, 1]) for (const z of [-4, 0.5, 5]) spot('court', c, s * 5.9, z, -s * Math.PI / 2, z ? 'armsFolded' : 'talk');
    }
    for (let i = 0; i < 3; i++) { const o = site(5.4, 5.4, 9, 30); if (o) camp(o, true); }
    { const o = site(2.6, 2.4, 10, 28); if (o) { put(o, 0, 0, 0, () => barbacoa(k, r), 1.1); out.hearths.push({ x: o.x, y: heightAt(o.x, o.z) + 0.3, z: o.z, fire: 0.35, smoke: 1.5 }); spot('plant', o, 0, 1.6, Math.PI, 'interact', { long: true }); } }
    for (let i = 0; i < 2; i++) { const o = site(3.6, 1.6, 12, 34); if (o) put(o, 0, 0, 0, () => dryingRack(k, r), 1.2); }
    for (let i = 0; i < 4; i++) { const o = site(3.8, 1.4, 12, 34); if (o) { put(o, 0, 0, 0, () => hammock(k, [[0.42, 0.1, 0.06], [0.1, 0.17, 0.26], [0.45, 0.3, 0.08]][i % 3])); for (const x of [-1.2, 0, 1.2]) clutter.push({ ...at(o, x, 0), r: 0.6 }); } }
    { const sh = layout.buildings.find((b) => b.type === 'shaman'), o = sh && [[0, 1], [1, 0], [-1, 0], [0, -1]].map(([a, b]) => ({ x: sh.x + a * (sh.w / 2 + 1.8), z: sh.z + b * (sh.d / 2 + 1.8), yaw: Math.atan2(a, b) })).find((p) => open(p.x, p.z, 0.7)); if (o) { put(o, 0, 0, 0, () => cemi(k), 0.55); spot('chat', o, 0, 1.6, Math.PI, 'idle'); } }
    beds(['cassava', 'maize', 'cassava', 'greens'], 5, 20, layout.plateau * 0.92, true, false);
  } else {
    { const o = site(3.8, 3.8, 6, 17, { yaws: [0] }); if (o) { put(o, 0, 0, 0, () => crucifix(k), 1.9); spot('church', o, 0, 2.5, Math.PI, 'idle'); spot('church', o, -1.3, 2.7, Math.PI - 0.3, 'armsFolded'); } }
    { const o = site(3.4, 3.4, 10, 26, { yaws: [0] }); if (o) { put(o, 0, 0, 0, () => oven(k), 1.35); out.hearths.push({ x: o.x, y: heightAt(o.x, o.z) + 1.95, z: o.z, fire: 0, smoke: 1 }); spot('plant', o, 0, 1.8, Math.PI, 'interact', { long: true }); } }
    { const ch = layout.buildings.find((b) => b.type === 'church'); if (ch) for (const s of [-1, 1]) { const o = { x: ch.x + s * (ch.w / 2 + 6.4), z: ch.z, yaw: 0 }; let n = 0; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const p = at(o, -3.4 + i * 2.2, -5 + j * 3); if (n < 11 && r.next() < 0.85 && open(p.x, p.z, 0.9) && heightAt(p.x, p.z) > 1.6) { put(o, -3.4 + i * 2.2, -5 + j * 3, r.float(-0.08, 0.08), () => grave(k, r), 0.5); n++; } } if (n > 5) break; } }
    for (let i = 0; i < 2; i++) { const o = site(3.2, 3.2, 16, 36); if (o) put(o, 0, 0, 0, () => hay(k), 1.35); }
    { const o = site(5.4, 5.4, 12, 30); if (o) camp(o, false); }
    beds(['maize', 'greens', 'cassava', 'greens', 'maize'], 6, 15, layout.plateau * 0.92, false, true);
  }
  if (layout.isVillage) for (const l of layout.lanterns || []) if (open(l.x, l.z, 0.4)) { k.place(l.x, heightAt(l.x, l.z), l.z, 0); torch(k); clutter.push({ x: l.x, z: l.z, r: 0.2 }); out.hearths.push({ x: l.x + 0.05, y: heightAt(l.x, l.z) + 2.25, z: l.z, fire: 0.3, smoke: 0.15, night: true }); }
  return out;
}

/** Smoke and flame over every hearth in a town; one pair of systems serves them all. */
export class Hearths {
  constructor(scene, root, points, quality = 'high') {
    this.root = root; this.points = points; this.night = false; this.active = []; this.tick = 0; if (!points.length || quality === 'low') return;
    const tex = puffSheet(scene), make = (name, cap, life, size, color, add) => {
      const p = new ParticleSystem(name, cap, scene); let cur = null; p.particleTexture = tex; p.emitter = Vector3.Zero(); p.blendMode = add ? ParticleSystem.BLENDMODE_ADD : ParticleSystem.BLENDMODE_STANDARD;
      p.isAnimationSheetEnabled = true; p.spriteCellWidth = p.spriteCellHeight = 256; p.startSpriteCellID = 0; p.endSpriteCellID = 15; p.spriteCellChangeSpeed = 0; p.spriteRandomStartCell = true;
      p.minLifeTime = life[0]; p.maxLifeTime = life[1]; p.maxInitialRotation = 6.28; p.minAngularSpeed = -0.4; p.maxAngularSpeed = 0.4; p.minEmitPower = p.maxEmitPower = 1; p.updateSpeed = 1 / 60; p.gravity = Vector3.Zero();
      for (const s of size) p.addSizeGradient(...s); for (const [t, c] of color) p.addColorGradient(t, new Color4(...c));
      const J = (v) => (Math.random() - 0.5) * v;
      p.startPositionFunction = (_w, pos) => { cur = this.pick(add); const o = this.root.position, j = add ? 0.32 * Math.min(1, cur.fire * 1.4) : 0.18; pos.copyFromFloats(o.x + cur.x + J(j), o.y + cur.y + (add ? 0 : cur.fire ? 0.35 : 0), o.z + cur.z + J(j)); };
      p.startDirectionFunction = (_w, dir) => { const w = add ? 1.5 : 11; dir.copyFromFloats(breeze[0] * w + J(0.2), add ? 0.65 + Math.random() * 0.7 * Math.min(1, cur.fire + 0.3) : 0.8 + Math.random() * 0.5, breeze[1] * w + J(0.2)); };
      p.renderingGroupId = 1; p.emitRate = 0; p.start(); return p;
    };
    this.smoke = make('hearthSmoke', 420, [3.5, 7.5], [[0, 0.18, 0.35], [0.3, 0.8, 1.3], [1, 2.4, 4]], [[0, [0.5, 0.49, 0.48, 0]], [0.08, [0.5, 0.49, 0.48, 0.42]], [0.5, [0.6, 0.6, 0.6, 0.2]], [1, [0.7, 0.7, 0.72, 0]]], false);
    this.flame = make('hearthFire', 220, [0.25, 0.6], [[0, 0.2, 0.36], [0.4, 0.22, 0.42], [1, 0.05, 0.12]], [[0, [1.8, 0.85, 0.28, 0.7]], [0.5, [1.3, 0.42, 0.08, 0.5]], [1, [0.3, 0.05, 0.01, 0]]], true); this.tex = tex;
  }
  pick(add) { const L = this.active, w = (p) => (add ? p.fire : p.smoke ?? 1); let t = 0; for (const p of L) t += w(p); t *= Math.random(); for (const p of L) if ((t -= w(p)) <= 0) return p; return L[L.length - 1] || this.points[0]; }
  update(dt, night, camera) {
    if (!this.smoke || (this.tick -= dt) > 0) return; this.tick = 0.4;
    const o = this.root.position, c = camera?.position; this.active = !c || !this.root.isEnabled() ? [] : this.points.filter((p) => (!p.night || night)).map((p) => [Math.hypot(o.x + p.x - c.x, o.z + p.z - c.z), p]).filter((e) => e[0] < 260).sort((a, b) => a[0] - b[0]).slice(0, 12).map((e) => e[1]);
    const S = this.active.reduce((a, p) => a + (p.smoke ?? 1), 0), F = this.active.reduce((a, p) => a + p.fire, 0);
    this.smoke.emitRate = Math.min(70, S * 9); this.flame.emitRate = Math.min(200, F * 42);
    if (!!night !== this.night) { this.night = !!night; const k = night ? 0.12 : 1; for (const g of this.smoke.getColorGradients()) { g.day ??= g.color1.clone(); g.color1.r = g.day.r * k; g.color1.g = g.day.g * k; g.color1.b = g.day.b * k; } }
  }
  dispose() { this.smoke?.dispose(false); this.flame?.dispose(false); this.tex?.dispose(); }
}
