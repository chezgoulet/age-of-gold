// Things people built and left in the street: the town well, carts, boats, a
// hull in frame at the yard, net racks, washing lines, tree beds and stocks.
// Same photoscanned surfaces as the architecture, merged into one mesh per surface.
import { RNG } from '../core/rng.js';
import { Kit } from './architecture.js';
import { PropField, heap, FRUIT, PRODUCE } from './dressing.js';
import { localSize } from './townplan.js';
import { byQuay } from './quays.js';
import { furnishCommons, dugout } from './commons.js';
import { coastDistance } from './terrain.js';
import { RIMS, dryLid } from './lid.js';

const Y = 2.2, TAU = Math.PI * 2;
// Tints over a dark scanned timber: sun-bleached, tarred, and fresh-sawn.
const WEATHERED = [2.0, 1.86, 1.62], DARK = [1.1, 0.95, 0.8], PALE = [3.1, 2.75, 2.2];
const PLANK = [0.95, 0.88, 0.78], TARRED = [0.5, 0.42, 0.34];

/** Beds of shade trees in the square; the planting plan and the paving both read this. */
export const shadeTrees = (layout) => layout.plan?.trees || [];

function wheel(k, x, y, z, r, axis) { // spoked cart wheel in the plane across `axis`
  const P = (a, q) => axis === 'x' ? [x, y + Math.sin(a) * q, z + Math.cos(a) * q] : [x + Math.cos(a) * q, y + Math.sin(a) * q, z];
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, b = (i + 1) / 12 * TAU; k.beam('timber', P(a, r), P(b, r), 0.075, DARK); if (i % 2 === 0) k.beam('timber', P(a, 0.05), P(a, r), 0.042, WEATHERED); }
  k.beam('timber', axis === 'x' ? [x - 0.11, y, z] : [x, y, z - 0.11], axis === 'x' ? [x + 0.11, y, z] : [x, y, z + 0.11], 0.17, DARK);
}
function cart(k, tilt) { // two-wheeled, standing on its shafts
  const y = 0.62, L = (z) => y + 0.12 - z * tilt;
  for (const s of [-1, 1]) { wheel(k, s * 0.78, y, 0, 0.6, 'x'); k.beam('timber', [s * 0.5, L(-1.1), -1.1], [s * 0.42, L(2.5), 2.5], 0.085, WEATHERED); }
  k.beam('timber', [-0.8, y, 0], [0.8, y, 0], 0.09, DARK);
  for (let i = 0; i < 7; i++) { const z = -1.05 + i * 0.33; k.beam('timber', [-0.62, L(z) + 0.07, z], [0.62, L(z) + 0.07, z], 0.05, WEATHERED); k.box('planks', 0, L(z) + 0.085, z, 1.26, 0.04, 0.32, PLANK); }
  for (const s of [-1, 1]) { for (const z of [-1.1, -0.35, 0.4, 1.1]) k.beam('timber', [s * 0.62, L(z), z], [s * 0.7, L(z) + 0.5, z], 0.05, WEATHERED); for (const h of [0.26, 0.47]) k.beam('timber', [s * (0.65 + h * 0.08), L(-1.12) + h, -1.12], [s * (0.65 + h * 0.08), L(1.12) + h, 1.12], 0.055, WEATHERED); }
}

/** Clinker boat lofted from sections, bow at +z. `lie` upturns it on the beach. */
export function boat(k, len, beam, paint, { lie = false, oars = true, slope = [0, 0] } = {}) {
  const N = 12, M = 6, H = 0.72;
  const P = (i, j, s, off = 0) => {
    const t = i / N, u = j / M, fore = Math.max(0, t - 0.55) / 0.45, aft = Math.max(0, 0.3 - t) / 0.3, w = beam / 2 * (1 - fore ** 2.1) * (1 - aft ** 2 * 0.32) + 0.03, sheer = H * (1 + 0.42 * fore ** 2 + 0.2 * aft ** 2), a = u * 1.38;
    const step = (j % 1) * 0, x = s * (w * Math.sin(a) / Math.sin(1.38) + off + step), y = 0.05 + fore ** 3 * 0.3 + (sheer - 0.05) * (1 - Math.cos(a)) / (1 - Math.cos(1.38)), z = (t - 0.5) * len + u * fore * 0.28;
    return [x, (lie ? H * 1.25 - y : y) + x * slope[0] + z * slope[1], z]; // lies along the beach
  };
  for (const s of [-1, 1]) for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const lap = 0.018, c = j === M - 1 ? paint : j % 2 ? PLANK : [0.86, 0.79, 0.7], n = [s, lie ? 0.5 : -0.5, 0];
    k.poly('siding', [P(i, j, s, lap), P(i + 1, j, s, lap), P(i + 1, j + 1, s), P(i, j + 1, s)], n, c);
    if (j) k.poly('siding', [P(i, j, s, -0.01), P(i + 1, j, s, -0.01), P(i + 1, j, s, lap), P(i, j, s, lap)], [0, lie ? 1 : -1, 0], TARRED);
    if (!lie) k.poly('siding', [P(i, j, s, -0.02), P(i + 1, j, s, -0.02), P(i + 1, j + 1, s, -0.02), P(i, j + 1, s, -0.02)], n.map((v) => -v), TARRED);
  }
  for (const s of [-1, 1]) for (let i = 0; i < N; i++) k.beam('timber', P(i, M, s), P(i + 1, M, s), 0.06, DARK);
  for (let j = 0; j < M; j++) for (const n of [-1, 1]) k.poly('planks', [P(0, j, -1), P(0, j, 1), P(0, j + 1, 1), P(0, j + 1, -1)], [0, 0, n], n < 0 ? PLANK : TARRED);
  for (let i = 0; i < N; i++) k.beam('timber', P(i, 0, 0), P(i + 1, 0, 0), 0.08, DARK);
  for (let j = 0; j < M; j++) { k.beam('timber', P(N, j, 0), P(N, j + 1, 0), 0.1, DARK); for (const e of [-1, 1]) k.beam('timber', P(0, j, e), P(0, j + 1, e), 0.055, DARK); } // stem and transom corners: the planks end on them, or daylight shows between
  if (lie) return;
  for (const t of [3, 6, 9]) { const a = P(t, M - 1.6, -1), b = P(t, M - 1.6, 1); k.box('planks', 0, a[1], a[2], b[0] - a[0], 0.045, 0.26, PLANK); }
  if (!slope[1]) k.box('planks', 0, 0.17, 0, beam * 0.5, 0.03, len * 0.62, TARRED);
  if (oars) for (const s of [-1, 1]) { k.beam('timber', [s * 0.24, 0.56 - len * 0.38 * slope[1], -len * 0.38], [s * 0.3, 0.6 + len * 0.3 * slope[1], len * 0.3], 0.05, PALE); k.box('planks', s * 0.3, 0.6 + len * 0.34 * slope[1], len * 0.34, 0.15, 0.03, 0.5, [1.3, 1.22, 1.05]); }
}

/** A hull in frame on the slip: keel, stem, sternpost, ribs, ribbands, shores. */
function hullInFrame(k, len, beam) {
  const H = beam * 0.62, N = 13, K = 0.75;
  const sec = (t) => { const f = Math.max(0, t - 0.6) / 0.4, a = Math.max(0, 0.3 - t) / 0.3; return { w: beam / 2 * (1 - f ** 2.2) * (1 - a ** 2 * 0.45), y0: K + f ** 3 * 1.1 + a ** 2 * 0.7, y1: K + H * (1 + 0.22 * f + 0.28 * a) }; };
  const P = (t, u, s) => { const q = sec(t), a = u * 1.5; return [s * q.w * Math.sin(a), q.y0 + (q.y1 - q.y0) * (1 - Math.cos(a)) / (1 - Math.cos(1.5)), (t - 0.5) * len]; };
  k.beam('timber', [0, K, -len * 0.48], [0, K, len * 0.42], 0.3, PALE);
  k.beam('timber', [0, K, len * 0.42], [0, K + H * 0.7, len * 0.52], 0.28, PALE); k.beam('timber', [0, K + H * 0.7, len * 0.52], [0, K + H * 1.5, len * 0.55], 0.26, PALE); k.beam('timber', [0, K, -len * 0.48], [0, K + H * 1.45, -len * 0.53], 0.28, PALE);
  for (let i = 0; i <= N; i++) for (const s of [-1, 1]) for (let j = 0; j < 6; j++) { const t = 0.04 + i / N * 0.9; k.beam('timber', P(t, j / 6, s), P(t, (j + 1) / 6, s), 0.17 - j * 0.012, i % 3 ? PALE : [2.6, 2.3, 1.9]); }
  for (const s of [-1, 1]) for (const u of [0.42, 0.68, 0.98]) for (let i = 0; i < 10; i++) k.beam('timber', P(0.04 + i * 0.09, u, s * 1.04), P(0.13 + i * 0.09, u, s * 1.04), 0.09, WEATHERED);
  for (const s of [-1, 1]) for (let i = 1; i < 6; i++) { const a = P(i / 6, 0.7, s); k.beam('timber', a, [a[0] + s * 1.6, 0, a[2]], 0.12, DARK); }
  for (let i = 0; i < 6; i++) k.box('timber', 0, K / 2 - 0.08, (i / 5 - 0.5) * len * 0.8, 1.0, K - 0.16, 0.36, DARK); // keel blocks
}

function well(k) {
  for (let r = 0; r < 4; r++) for (let i = 0; i < 14; i++) {
    const a = (i + (r % 2) * 0.5) / 14 * TAU, b = a + TAU / 14 * 0.96, g = 0.8 + ((i * 7 + r * 5) % 9) * 0.045, y0 = r * 0.23, y1 = y0 + 0.222, Q = (t, q, y) => [Math.cos(t) * q, y, Math.sin(t) * q], m = (a + b) / 2, c = [g, g * 0.97, g * 0.92];
    k.poly('ashlar', [Q(a, 1.1, y0), Q(b, 1.1, y0), Q(b, 1.1, y1), Q(a, 1.1, y1)], [Math.cos(m), 0, Math.sin(m)], c); k.poly('ashlar', [Q(a, 0.76, y0), Q(b, 0.76, y0), Q(b, 0.76, y1), Q(a, 0.76, y1)], [-Math.cos(m), 0, -Math.sin(m)], [0.35, 0.34, 0.33]);
    if (r === 3) k.poly('ashlar', [Q(a, 0.7, 0.94), Q(b, 0.7, 0.94), Q(b, 1.18, 0.94), Q(a, 1.18, 0.94)], [0, 1, 0], [1.15, 1.12, 1.05]), k.poly('ashlar', [Q(a, 1.18, 0.86), Q(b, 1.18, 0.86), Q(b, 1.18, 0.94), Q(a, 1.18, 0.94)], [Math.cos(m), 0, Math.sin(m)], c);
  }
  k.cyl('iron', 0, 0.32, 0, 0.75, 0.75, 0.01, 14, [0.4, 0.5, 0.6]);
  for (const s of [-1, 1]) { k.beam('timber', [s * 0.98, 0.9, 0], [s * 0.98, 2.5, 0], 0.15, WEATHERED); k.beam('timber', [s * 0.98, 2.05, 0], [s * 0.98, 2.42, 0.55], 0.09, WEATHERED); k.beam('timber', [s * 0.98, 2.05, 0], [s * 0.98, 2.42, -0.55], 0.09, WEATHERED); }
  k.beam('timber', [-1.2, 1.72, 0], [1.28, 1.72, 0], 0.16, DARK); k.beam('timber', [1.28, 1.72, 0], [1.28, 1.42, 0.12], 0.05, DARK); k.beam('timber', [1.28, 1.42, 0.12], [1.52, 1.42, 0.12], 0.05, DARK);
  k.beam('timber', [0.1, 1.68, 0], [0.1, 1.06, 0], 0.028, PALE); k.cyl('planks', 0.1, 0.78, 0, 0.13, 0.17, 0.3, 9, PLANK); for (const s of [-1, 1]) k.poly('shingle', [[-1.35, 2.38, s * 0.98], [1.35, 2.38, s * 0.98], [1.35, 3.12, 0], [-1.35, 3.12, 0]], [0, 0.7, s * 0.7], PLANK), k.poly('planks', [[-1.35, 2.35, s * 0.97], [1.35, 2.35, s * 0.97], [1.35, 3.08, 0], [-1.35, 3.08, 0]], [0, -0.7, -s * 0.7], TARRED);
  for (const s of [-1, 1]) k.poly('planks', [[s * 1.2, 2.4, -0.9], [s * 1.2, 2.4, 0.9], [s * 1.2, 3.08, 0]], [s, 0, 0], PLANK);
}

// A public fountain: stepped octagonal basin, turned pedestal, two bowls.
function fountain(k) {
  const S = [1.05, 1.0, 0.92], WET = [0.62, 0.62, 0.58], WATER = [0.3, 0.42, 0.46];
  k.cyl('ashlar', 0, 0, 0, 2.6, 2.6, 0.16, 8, S);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU, b = (i + 1) / 8 * TAU, m = (a + b) / 2, Q = (t, q, y) => [Math.cos(t) * q, y, Math.sin(t) * q], n = [Math.cos(m), 0, Math.sin(m)], v = n.map((e) => -e);
    k.poly('ashlar', [Q(a, 2.15, 0.16), Q(b, 2.15, 0.16), Q(b, 2.05, 0.72), Q(a, 2.05, 0.72)], n, S);
    k.poly('ashlar', [Q(a, 2.2, 0.72), Q(b, 2.2, 0.72), Q(b, 2.2, 0.84), Q(a, 2.2, 0.84)], n, S);
    k.poly('ashlar', [Q(a, 1.78, 0.84), Q(b, 1.78, 0.84), Q(b, 2.2, 0.84), Q(a, 2.2, 0.84)], [0, 1, 0], [1.15, 1.12, 1.05]);
    k.poly('ashlar', [Q(a, 1.78, 0.2), Q(b, 1.78, 0.2), Q(b, 1.78, 0.84), Q(a, 1.78, 0.84)], v, WET);
  }
  k.cyl('iron', 0, 0.58, 0, 1.8, 1.8, 0.02, 8, WATER);
  k.cyl('ashlar', 0, 0.2, 0, 0.42, 0.24, 0.75, 12, S); k.cyl('ashlar', 0, 0.95, 0, 0.24, 0.2, 0.55, 12, S);
  k.cyl('ashlar', 0, 1.5, 0, 0.24, 0.98, 0.24, 16, S); k.cyl('iron', 0, 1.735, 0, 0.88, 0.88, 0.015, 16, WATER);
  k.cyl('ashlar', 0, 1.74, 0, 0.16, 0.13, 0.55, 10, S); k.cyl('ashlar', 0, 2.29, 0, 0.13, 0.46, 0.15, 14, S); k.cyl('ashlar', 0, 2.44, 0, 0.12, 0.02, 0.4, 10, S);
}

function sag(k, a, b, drop, n, t, tint) { let o = a; const at = (u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - drop * 4 * u * (1 - u), a[2] + (b[2] - a[2]) * u]; for (let i = 1; i <= n; i++) { const p = at(i / n); k.beam('timber', o, p, t, tint); o = p; } return at; }

function washing(k, a, b, r) {
  for (const p of [a, b]) k.beam('timber', [p[0], 0, p[2]], [p[0], p[1] + 0.1, p[2]], 0.1, WEATHERED);
  const at = sag(k, a, b, 0.25, 8, 0.022, PALE), CL = [[0.86, 0.82, 0.72], [0.8, 0.76, 0.66], [0.42, 0.1, 0.08], [0.12, 0.2, 0.34], [0.55, 0.42, 0.2], [0.88, 0.85, 0.78]], L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.floor(L / 1.05);
  const nx = (b[2] - a[2]) / L, nz = -(b[0] - a[0]) / L;
  for (let i = 0; i < n; i++) {
    const u0 = (i + 0.18) / n, u1 = (i + 0.84) / n, h = r.float(0.6, 1.25), c = CL[r.int(0, 5)], G = 12, R = 6, ph = r.float(0, 6), tall = r.float(9, 13);
    // Pinned at the corners, so it hangs in folds that open towards the hem.
    const Q = (gu, gv) => { const t = gu / G, d = gv / R, p = at(u0 + (u1 - u0) * t), w = (Math.sin(t * tall + ph) * 0.05 + Math.sin(t * tall * 0.47 - ph) * 0.045) * (0.25 + d) + 0.05 * d * d; return [p[0] + nx * w, p[1] - 0.01 - h * d - 0.05 * Math.sin(t * Math.PI) * (1 - d * 0.6), p[2] + nz * w]; };
    const N = (gu, gv) => { const e = 0.1, a = Q(gu - e, gv), b = Q(gu + e, gv), t = Q(gu, gv - e), d = Q(gu, gv + e), x = b.map((q, m) => q - a[m]), y = d.map((q, m) => q - t[m]), c = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], l = Math.hypot(...c) * Math.sign(c[0] * nx + c[2] * nz) || 1; return c.map((q) => q / l); };
    for (let g = 0; g < G; g++) for (let v = 0; v < R; v++) { const at4 = [[g, v], [g + 1, v], [g + 1, v + 1], [g, v + 1]]; k.poly('cloth', at4.map((q) => Q(...q)), [nx, 0.1, nz], c, { round: at4.map((q) => N(...q)) }); }
  }
}

function netRack(k, len) {
  for (let i = 0; i <= 2; i++) { const x = (i - 1) * len / 2; k.beam('timber', [x, 0, -0.5], [x, 1.9, 0], 0.09, WEATHERED); k.beam('timber', [x, 0, 0.5], [x, 1.9, 0], 0.09, WEATHERED); }
  k.beam('timber', [-len / 2 - 0.2, 1.88, 0], [len / 2 + 0.2, 1.88, 0], 0.08, WEATHERED);
  // Netting drawn as cords, draped with a slack hem.
  const C = [0.62, 0.52, 0.36], n = Math.floor(len / 0.24), hem = (x) => 0.45 + 0.22 * Math.sin(x * 2.3) + 0.1 * Math.sin(x * 5.1), P = (i, v) => { const x = -len / 2 + i * 0.24, y = 1.86 - (1.86 - hem(x)) * v / 6; return [x + (v % 2) * 0.12, y, 0.1 + 0.1 * Math.sin(v * 0.8 + x)]; };
  for (let i = 0; i < n; i++) for (let v = 0; v < 6; v++) { k.beam('timber', P(i, v), P(i + (v % 2), v + 1), 0.011, C); k.beam('timber', P(i, v), P(i - 1 + (v % 2), v + 1), 0.011, C); }
  for (let i = 0; i < n; i += 3) { const p = P(i, 6); k.cyl('planks', p[0], p[1] - 0.05, p[2], 0.05, 0.05, 0.09, 6, [1.3, 1.22, 1.05]); }
}

function stocks(k) {
  for (const s of [-1, 1]) k.beam('timber', [s * 0.95, 0, 0], [s * 0.95, 1.05, 0], 0.18, DARK);
  k.box('timber', 0, 0.42, 0, 1.75, 0.28, 0.11, WEATHERED); k.box('timber', 0, 0.71, 0, 1.75, 0.27, 0.11, WEATHERED); for (const x of [-0.55, -0.2, 0.2, 0.55]) k.box('iron', x, 0.565, 0, 0.11, 0.1, 0.125); k.box('planks', 0, 0.42, -0.85, 1.7, 0.07, 0.3, PLANK); for (const s of [-1, 1]) k.box('timber', s * 0.7, 0.2, -0.85, 0.1, 0.4, 0.28, DARK);
}

function bed(k, r) { // stone kerb, with a seat's height all round
  const n = 18; for (let i = 0; i < n; i++) {
    const a = i / n * TAU, b = (i + 1) / n * TAU, m = (a + b) / 2, g = 0.85 + (i * 5 % 7) * 0.04, c = [g, g * 0.97, g * 0.92], Q = (t, q, y) => [Math.cos(t) * q, y, Math.sin(t) * q];
    k.poly('ashlar', [Q(a, r, -0.1), Q(b, r, -0.1), Q(b, r, 0.44), Q(a, r, 0.44)], [Math.cos(m), 0, Math.sin(m)], c); k.poly('ashlar', [Q(a, r - 0.36, 0.44), Q(b, r - 0.36, 0.44), Q(b, r + 0.03, 0.44), Q(a, r + 0.03, 0.44)], [0, 1, 0], c.map((v) => v * 1.15)); k.poly('ashlar', [Q(a, r - 0.36, 0.2), Q(b, r - 0.36, 0.2), Q(b, r - 0.36, 0.44), Q(a, r - 0.36, 0.44)], [-Math.cos(m), 0, -Math.sin(m)], c.map((v) => v * 0.6));
  }
  for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, q = r - 0.34, y = (t) => 0.26 + Math.sin(t * 3 + r) * 0.03; k.poly('plaster_patch', [[0, 0.36, 0], [Math.cos(a) * q, y(a), Math.sin(a) * q], [Math.cos(b) * q, y(b), Math.sin(b) * q]], [0, 1, 0], [0.13, 0.085, 0.055]); } // earth, heaped to the trunk
}

const PAINT = [[0.16, 0.3, 0.36], [0.42, 0.12, 0.09], [0.5, 0.46, 0.36], [0.12, 0.2, 0.13]];

/** Where people sell off the ground on the open side of a square: clear of the harbour road, the market, the well,
 *  the trees, the places people talk, and the ring kept for performers. Each faces the middle of the open ground. */
export function pitches(layout, prof, free = () => true) {
  const plan = layout.plan, sq = plan?.square, want = [0, 1, 3, 5, 8][Math.min(4, Math.round(prof.wealth || 0))]; if (!sq || layout.isVillage || layout.isMission || !want) return [];
  const r = new RNG(layout.portId, 'pitches'), market = layout.buildings.find((b) => b.open), stage = { x: 3, z: sq.z + sq.d * 0.24 }, out = [], cands = [];
  for (let x = sq.x - sq.w / 2 + 2.6; x <= sq.x + sq.w / 2 - 2.6; x += 1.3) for (let z = sq.z - sq.d * 0.1; z <= sq.z + sq.d / 2 - 2.4; z += 1.3) cands.push({ x: x + r.float(-0.4, 0.4), z: z + r.float(-0.4, 0.4), k: r.next() });
  const off = (c, p, d) => !p || Math.hypot(c.x - p.x, c.z - p.z) > d;
  for (const c of cands.sort((a, b) => a.k - b.k)) {
    if (out.length >= want) break;
    if (Math.abs(c.x) < 5.2 || !off(c, stage, 7) || !off(c, plan.well, 5.6) || !off(c, plan.stocks, 3.6) || (market && Math.abs(c.x - market.x) < market.w / 2 + 3 && Math.abs(c.z - market.z) < market.d / 2 + 3)) continue;
    if (plan.trees.some((t) => !off(c, t, 4)) || plan.chats.some(([x, z]) => !off(c, { x, z }, 2.8)) || plan.lanterns.some((l) => !off(c, l, 2)) || out.some((o) => !off(c, o, 4.6)) || !free(c.x, c.z, 2.4)) continue;
    out.push({ x: c.x, z: c.z, yaw: Math.atan2(sq.x - c.x, sq.z + sq.d * 0.15 - c.z) + r.float(-0.3, 0.3), kind: ['fruit', 'pots', 'fruit', 'baskets'][out.length % 4], shade: out.length % 3 === 0 });
  }
  return out;
}
const CLOTHS = [[0.3, 0.08, 0.05], [0.34, 0.29, 0.2], [0.07, 0.11, 0.18], [0.32, 0.2, 0.07], [0.14, 0.17, 0.09]];
function pitch(k, f, o, r, i) {
  const c = Math.cos(o.yaw), s = Math.sin(o.yaw), add = (id, x, y, z, yaw = 0, size = 1, tilt = 0) => f.add(id, o.x + x * c + z * s, o.y + y, o.z - x * s + z * c, o.yaw + yaw, size, tilt);
  // The cloth, rucked where it has been walked on and pulled about.
  const W = 1.15, D = 0.8, G = 10, tint = CLOTHS[i % CLOTHS.length], P = (a, b) => { const x = (a / G * 2 - 1) * W, z = (b / G * 2 - 1) * D; return [x + Math.sin(b * 1.3 + i) * 0.03, 0.03 + Math.max(0, Math.sin(a * 1.7 + b * 0.8 + i * 2)) * 0.022, z + Math.sin(a * 1.1 + i) * 0.03]; };
  for (let a = 0; a < G; a++) for (let b = 0; b < G; b++) k.poly('cloth', [P(a, b), P(a + 1, b), P(a + 1, b + 1), P(a, b + 1)], [0, 1, 0], b === 1 || b === G - 2 ? tint.map((v) => v * 0.4 + 0.12) : tint);
  if (o.kind === 'fruit') for (let j = 0; j < 6; j++) {
    const x = (j % 3 - 1) * 0.72 + r.float(-0.06, 0.06), z = j < 3 ? -0.36 : 0.34, tall = (j + i) % 2, good = PRODUCE[(i * 2 + j) % 5]; add(tall ? 'hamper' : 'basket', x, 0.04, z, 0, tall ? 1.5 : 1.55);
    for (const p of heap(FRUIT[good], tall ? [0.165, 0.12, 0.25] : [0.23, 0.17, 0.17])) add(good, x + p.x, 0.04 + p.y, z + p.z, r.float(0, TAU), FRUIT[good].k * r.float(0.94, 1.08), r.float(-0.5, 0.5));
  }
  else if (o.kind === 'pots') for (let j = 0; j < 9; j++) add(['pot', 'jug', 'bowl'][(j + i) % 3], (j % 3 - 1) * 0.7 + r.float(-0.08, 0.08), 0.04, (Math.floor(j / 3) - 1) * 0.5 + r.float(-0.06, 0.06), r.float(0, TAU), r.float(1.1, 1.5));
  else for (let j = 0; j < 8; j++) add(j % 3 === 1 ? 'hamper' : 'basket', (j % 4 - 1.5) * 0.56, 0.04, j < 4 ? -0.34 : 0.34, r.float(-0.5, 0.5), r.float(1.3, 1.8));
  add('hamper', -1.75, 0, -0.75, 0.3, 2); if (i % 2) add('chestcrate', 1.8, 0, -0.8, 0.2, 1);
  if (!o.shade) return;
  // A sail on four poles, higher in front, bellying a little.
  const X = 1.55, Z0 = -1.5, Z1 = 1.05, top = (a, b) => [(a / 8 * 2 - 1) * X, 2.15 + b / 8 * 0.35 - 0.2 * Math.sin(a / 8 * Math.PI) * Math.sin(b / 8 * Math.PI), Z0 + (Z1 - Z0) * b / 8];
  for (const [x, z, h] of [[-X, Z0, 2.2], [X, Z0, 2.2], [-X, Z1, 2.55], [X, Z1, 2.55]]) k.beam('timber', [x, 0, z], [x, h, z], 0.075, WEATHERED);
  for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) { const q = [top(a, b), top(a + 1, b), top(a + 1, b + 1), top(a, b + 1)]; k.poly('cloth', q, [0, 1, 0], [0.4, 0.35, 0.26]); k.poly('cloth', q.map(([x, y, z]) => [x, y - 0.012, z]), [0, -1, 0], [0.3, 0.26, 0.19]); }
}

/** Build everything. Returns obstacle circles and the seats round the tree beds. */
export function furnishTown(scene, layout, parent, prof, { heightAt, free }) {
  const k = new Kit(), r = new RNG(layout.portId, 'furnish'), clutter = [], seats = [], q = (y) => y / (Math.PI / 2);
  const put = (x, z, yaw, fn, rad, y = null) => { if (rad && !free(x, z, rad)) return false; k.place(x, y ?? heightAt(x, z), z, q(yaw)); fn(); if (rad) clutter.push({ x, z, r: rad }); return true; };
  for (const t of shadeTrees(layout)) {
    if (!t.bed) { clutter.push({ x: t.x, z: t.z, r: 0.6 }); continue; }
    put(t.x, t.z, 0, () => bed(k, 1.55), 0, Y); clutter.push({ x: t.x, z: t.z, r: 1.55 });
    for (let i = 0; i < 3; i++) { const a = 0.6 + i * 2.1 + r.float(-0.3, 0.3); seats.push({ x: t.x + Math.sin(a) * 1.5, z: t.z + Math.cos(a) * 1.5, yaw: a, bench: true }); }
  }
  const plan = layout.plan; if (plan.well) { const grand = !layout.isVillage && !layout.isMission && !plan.dirt && prof.wealth >= 3; put(plan.well.x, plan.well.z, 0.3, () => (grand ? fountain : well)(k), 0, Y); clutter.push({ x: plan.well.x, z: plan.well.z, r: grand ? 2.65 : 1.2 }); }
  const by = (t) => layout.buildings.find((b) => b.type === t), town = !layout.isVillage && !layout.isMission;
  const tilled = (x, z, pad) => free(x, z, pad) && coastDistance(layout.terra, x, z) > 40 && !(Math.abs(x) < 60 && Math.abs(z + 72) < 3 + pad) && !((layout.trodden?.(x, z) || 0) > 0.2); // not in sand, under the town wall or across a path
  const rural = furnishCommons(k, town ? { ...layout, isTown: true } : layout, town ? new RNG(layout.portId, 'grounds') : r, { heightAt, free: town ? tilled : free, clutter, seats }); // (a port's have dice of their own, so nothing else in it moves)
  if (!layout.isVillage) for (const [x, z, yaw] of plan.carts.slice(0, 2 + Math.min(3, prof.wealth || 2))) put(x, z, yaw, () => cart(k, 0.2), 1.3);
  if (town && plan.stocks) put(plan.stocks.x, plan.stocks.z, 0.5, () => stocks(k), 1.1);
  const wares = new PropField(), open = (x, z, rad) => free(x, z, rad) && !clutter.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + rad), sell = new RNG(layout.portId, 'wares');
  if (town) pitches(layout, prof, open).forEach((o, i) => {
    o.y = heightAt(o.x, o.z); k.place(o.x, o.y, o.z, q(o.yaw)); pitch(k, wares, o, sell, i); clutter.push({ x: o.x, z: o.z, r: 1.15 });
    const at = (lx, lz) => ({ x: o.x + lx * Math.cos(o.yaw) + lz * Math.sin(o.yaw), z: o.z - lx * Math.sin(o.yaw) + lz * Math.cos(o.yaw) });
    rural.spots.push({ type: 'stall', ...at(0, -1.75), yaw: o.yaw, state: 'talk', long: true }, { type: 'shop', ...at(-0.5, 1.8), yaw: o.yaw + Math.PI - 0.2, state: 'talk' }, { type: 'shop', ...at(0.6, 1.8), yaw: o.yaw + Math.PI + 0.2, state: 'interact' });
  });
  const yard = by('shipwright');
  if (yard) { // a small vessel on the stocks beside the yard, if the ground allows
    for (const [dx, dz, yaw] of [[1, 17, 1.35], [-16, 4, 0.1], [15, 6, 0.2]]) { const x = yard.x + dx, z = yard.z + dz, y = Math.min(...[-5, 0, 5].map((d) => heightAt(x + Math.sin(yaw) * d, z + Math.cos(yaw) * d))); if (y > 0.9 && y < 3.2 && free(x, z, 3.4)) { put(x, z, yaw, () => hullInFrame(k, 13, 4.4), 0, y); for (const d of [-4.5, 0, 4.5]) clutter.push({ x: x + Math.sin(yaw) * d, z: z + Math.cos(yaw) * d, r: 2.9 }); break; } }
    const [tx, tz] = [yard.x - 10, yard.z + 1.5]; put(tx, tz, 0.1, () => { for (let j = 0; j < 4; j++) for (let i = 0; i < 6 - j; i++) k.beam('timber', [(i - (5 - j) / 2) * 0.36, 0.17 + j * 0.31, -2.1], [(i - (5 - j) / 2) * 0.36, 0.17 + j * 0.31, 2.1 + (i * 7 % 3) * 0.2], 0.31, [2.6 + (i % 3) * 0.3, 2.4, 1.95]); }, 2);
  }
  // Washing between the houses.
  let lines = 0; for (const b of layout.buildings) {
    if (!b.house || lines > 6 || r.next() < 0.45) continue; const f = (b.face || 0) * Math.PI / 2, c = Math.cos(f), s = Math.sin(f), [W, D] = localSize(b), lx = W / 2 + 2.1, x = b.x + lx * c, z = b.z - lx * s;
    if (put(x, z, f, () => washing(k, [0, 2.05, -D * 0.42], [0, 2.05, D * 0.42], r), 0.9)) lines++;
  }
  // The strand: boats drawn up, nets drying. Walk each bearing out to the tide line.
  for (let i = 0, n = 0; i < 26 && n < (layout.isVillage ? 7 : 6); i++) {
    const a = r.float(-1.25, 1.25), sx = Math.sin(a), sz = Math.cos(a); if (Math.abs(sx) < 0.36) continue;
    let d = 30; while (d < 260 && heightAt(sx * d, sz * d) > 1.15) d += 1.2; const x = sx * d, z = sz * d, y = heightAt(x, z); if (y < 0.35 || y > 1.7 || (Math.abs(x) < 24 && z > 40) || byQuay(layout, x, z, 5)) continue;
    if (n % 3 === 2) { put(x - sx * 3, z - sz * 3, a, () => netRack(k, 4.2), 1.8) && n++; continue; }
    const lie = r.next() < 0.3, yaw = a + r.float(-0.5, 0.5), fx = Math.sin(yaw), fz = Math.cos(yaw), g = (dx, dz) => (heightAt(x + dx, z + dz) - heightAt(x - dx, z - dz)) / 2;
    const tilt = [g(fz * 0.8, -fx * 0.8) / 0.8, g(fx * 2, fz * 2) / 2]; if (layout.isVillage) { put(x, z, yaw, () => dugout(k, r.float(5, 7.5), tilt), 1.6, Math.min(y, (heightAt(x + fx * 2.6, z + fz * 2.6) + heightAt(x - fx * 2.6, z - fz * 2.6)) / 2) - 0.13) && n++; continue; }
    put(x, z, yaw, () => boat(k, r.float(4, 5.2), r.float(1.45, 1.75), PAINT[r.int(0, 3)], { lie, slope: [g(fz * 0.8, -fx * 0.8) / 0.8, g(fx * 2, fz * 2) / 2] }), 1.9, y) && n++;
  }
  // Beside a long quay the beach is left open for a slip, with a boat hauled up on it.
  if (layout.quay?.kind === 'long') {
    const x = -layout.quay.side * 14, za = 47, zb = 63, ya = heightAt(x, za) + 0.12, yb = -0.7, at = (z) => ya + (yb - ya) * (z - za) / (zb - za), w = [1.25, 1.1, 0.95]; k.place(0, 0, 0);
    for (const s of [-1.1, 1.1]) { k.beam('timber', [x + s, ya + 0.16, za], [x + s, yb + 0.16, zb], 0.26, w); for (let z = za + 1; z < zb; z += 3) k.cyl('timber', x + s, at(z) - 1.6, z, 0.15, 0.15, 1.6, 7, w); }
    for (let z = za + 0.5; z < zb; z += 1.1) k.beam('timber', [x - 1.7, at(z), z], [x + 1.7, at(z), z], 0.18, w);
    for (const s of [-1.6, 1.6]) k.cyl('timber', x + s, ya - 0.6, za - 1.4, 0.16, 0.14, 1.9, 8, w); k.cyl('timber', x, ya + 0.1, za - 1.4, 0.2, 0.2, 0.9, 10, w); k.beam('timber', [x - 1.8, ya + 0.85, za - 1.4], [x + 1.8, ya + 0.85, za - 1.4], 0.3, w); k.beam('thatch', [x, ya + 0.85, za - 1.2], [x, at(50) + 0.75, 50], 0.05, [0.8, 0.66, 0.44]);
    k.place(x, at(52.4) + 0.3, 52.4); boat(k, 5.2, 1.75, PAINT[r.int(0, 3)], { oars: false, slope: [0, (yb - ya) / (zb - za)] }); for (const z of [47, 49, 51, 53, 55]) clutter.push({ x, z, r: 1.7 });
  }
  // Driftwood: silvered limbs with a kink and a few snapped branches.
  for (const f of layout.flotsam || []) {
    const y = heightAt(f.x, f.z); if (y < 0.1 || !free(f.x, f.z, 0.5)) continue; k.place(f.x, y, f.z, q(f.yaw)); let p = [0, 0.12, -1.3 * f.s], d = 0; const c = [2.7, 2.55, 2.3];
    for (let i = 0; i < 6; i++) { d += r.float(-0.35, 0.35); const w = 0.12 * (1 - i * 0.13) * f.s, n = [p[0] + Math.sin(d) * 0.45, Math.max(0.05, p[1] + r.float(-0.05, 0.08)), p[2] + Math.cos(d) * 0.45 * f.s]; k.beam('timber', p, n, w * 2, c); if (r.next() < 0.45) { const s = r.next() < 0.5 ? -1 : 1; k.beam('timber', n, [n[0] + s * r.float(0.25, 0.6), n[1] + r.float(0.05, 0.4), n[2] + r.float(0, 0.4)], w * 0.8, c); } p = n; }
  }
  const meshes = [...k.build(scene, parent, `furnish_${layout.portId}`), ...wares.build(scene, parent, `wares_${layout.portId}`)];
  // Afloat at the pier; returned separately so the swell can rock them.
  const afloat = (layout.isVillage ? [] : [[8.6, 66, 0.1], [9.4, 74, -0.15], [-8.8, 70, 3.0]]).map(([x, z, yaw], i) => { const b = new Kit(); boat(b, 5, 1.7, PAINT[(i + r.int(0, 3)) % 4]); const meshes = b.build(scene, parent, `skiff_${layout.portId}_${i}`); for (const m of meshes) m.metadata = { ...(m.metadata || {}), noMerge: true, afloat: true }; meshes.push(dryLid(scene, parent, RIMS.boat(5, 1.7), `skiffLid_${i}`)); return { x, z, yaw, meshes }; });
  return { meshes, clutter, seats, afloat, hearths: rural.hearths, spots: rural.spots, beds: rural.beds, crops: rural.crops };
}
