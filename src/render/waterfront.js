// What a harbour is for: a crane over the water, tiers of casks, sacks on the
// scales, nets drying, timber for the yard. Laid out on
// whatever quays, wharves or sand the port has.
import { planQuays } from './quays.js';
const Y = 2.26, WOOD = [2.0, 1.75, 1.42], OLD = [1.5, 1.35, 1.15], ROPE = [0.8, 0.66, 0.44], IRON = [1, 1, 1];

const ring = (k, slot, cx, y, z, r, t, n, tint) => { for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832; k.beam(slot, [cx, y + Math.sin(a) * r, z + Math.cos(a) * r], [cx, y + Math.sin(b) * r, z + Math.cos(b) * r], t, tint); } };

export function crane(k, f, x, z) {
  k.box('ashlar', x, Y + 0.16, z, 2.6, 0.32, 2.6, [0.8, 0.76, 0.7], 'u');
  k.box('timber', x, Y + 2.9, z, 0.42, 5.4, 0.42, WOOD, 'u');
  const tip = [x, Y + 6.7, z + 5.6]; k.beam('timber', [x, Y + 4.3, z - 1.6], tip, 0.3, WOOD); k.beam('timber', [x, Y + 1.5, z], [x, Y + 5.55, z + 2.7], 0.24, WOOD); k.beam('timber', [x, Y + 5.5, z], [x, Y + 6.2, z + 4.6], 0.08, OLD);
  for (const s of [-1, 1]) { k.beam('timber', [x + s * 1.1, Y + 0.3, z - 0.9], [x, Y + 2.9, z], 0.2, OLD); k.beam('timber', [x + s * 1.1, Y + 0.3, z + 0.9], [x, Y + 2.2, z], 0.18, OLD); }
  // The treadwheel, walked by two men, winds the fall.
  const wy = Y + 1.95, wx = x - 1.35, wz = z - 0.2;
  for (const s of [-0.45, 0.45]) { ring(k, 'timber', wx + s, wy, wz, 1.6, 0.13, 16, WOOD); for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI; k.beam('timber', [wx + s, wy + Math.sin(a) * 1.55, wz + Math.cos(a) * 1.55], [wx + s, wy - Math.sin(a) * 1.55, wz - Math.cos(a) * 1.55], 0.09, OLD); } }
  for (let i = 0; i < 24; i++) { const a = i / 24 * 6.2832; k.beam('planks', [wx - 0.45, wy + Math.sin(a) * 1.52, wz + Math.cos(a) * 1.52], [wx + 0.45, wy + Math.sin(a) * 1.52, wz + Math.cos(a) * 1.52], 0.2, OLD); }
  k.beam('timber', [wx - 0.8, wy, wz], [x + 0.5, wy, wz], 0.17, WOOD); k.beam('timber', [wx - 0.7, Y + 0.1, wz], [wx - 0.7, wy + 0.1, wz], 0.2, OLD);
  const hy = Y + 2.7; k.beam('thatch', [x, wy + 0.1, wz], [x, Y + 5.6, z + 3.3], 0.045, ROPE); k.beam('thatch', tip, [tip[0], hy + 1, tip[2]], 0.05, ROPE); k.box('timber', tip[0], hy + 0.95, tip[2], 0.16, 0.3, 0.2, OLD); k.beam('iron', [tip[0], hy + 0.8, tip[2]], [tip[0], hy + 0.5, tip[2]], 0.05, IRON);
  for (const [a, b] of [[-0.5, -0.4], [0.5, -0.4], [-0.5, 0.4], [0.5, 0.4]]) k.beam('thatch', [tip[0], hy + 0.52, tip[2]], [tip[0] + a, hy - 0.45, tip[2] + b], 0.03, ROPE);
  k.box('planks', tip[0], hy - 0.5, tip[2], 1.3, 0.1, 1.1, OLD); f.add('chestcrate', tip[0] - 0.05, hy - 0.45, tip[2], 0.2, 1.1);
}
/** Casks on their sides, chocked, each row sitting in the last. */
export function tier(k, f, x, z, n) {
  for (const dz of [0.2, 0.75]) k.box('timber', x, Y + 0.05, z + dz, n * 0.84 + 0.3, 0.1, 0.14, OLD);
  for (let row = 0; row < Math.min(3, n); row++) for (let i = 0; i < n - row; i++) f.add('barrel', x + (i - (n - row - 1) / 2) * 0.84, Y + 0.5 + row * 0.72, z, 0, 1, Math.PI / 2, (i * 1.7 + row) % 6.28);
}
/** A full sack, slumped on its side or stood on end, tied at the neck. Rounded normals: cloth has no corners. */
export function sack(k, x, y, z, s, tint, lie = null) {
  const g = k.part('cloth'), base = g.p.length / 3, SIDES = 18, c = Math.cos(lie || 0), d = Math.sin(lie || 0), seed = x * 7 + z * 5;
  const prof = [[0, 0.015], [0.15, 0], [0.24, 0.035], [0.285, 0.12], [0.3, 0.27], [0.28, 0.42], [0.22, 0.54], [0.12, 0.62], [0.055, 0.655], [0.045, 0.675], [0.07, 0.715], [0.085, 0.755], [0, 0.735]], N = prof.length;
  const at = (i, j) => {
    const [r, h] = prof[j], t = i / SIDES * 6.2832, full = Math.min(1, r * 4), neck = Math.max(0, (h - 0.42) / 0.3);
    const f = 1 + full * (0.04 * Math.sin(t * 3 + seed) + 0.035 * Math.sin(t * 5 + h * 11 + seed * 2)) + neck * (j < N - 1 ? 0.13 : 0) * Math.sin(t * 7 + seed), a = Math.cos(t) * r * f, b = Math.sin(t) * r * f;
    if (lie == null) return [a, h + 0.012 * Math.sin(t * 2 + seed) * full, b];
    // On its side the grain spreads: broad, low and flat beneath, with the ends pulled in.
    const up = a > 0 ? a * 0.72 : Math.max(-0.16, a * 0.72), w = b * 1.16, u = up + 0.16 + 0.018 * Math.sin(h * 14 + seed); return [w * c + h * d, u, -w * d + h * c];
  };
  const middle = lie == null ? [0, 0.3, 0] : [0.33 * d, 0.16, 0.33 * c];
  for (let j = 0; j < N; j++) for (let i = 0; i <= SIDES; i++) {
    const p = at(i, j), e = at(i + 0.5, j), w = at(i - 0.5, j), a = at(i, Math.max(0, j - 1)), b = at(i, Math.min(N - 1, j + 1)), U = [e[0] - w[0], e[1] - w[1], e[2] - w[2]], W = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    let n = [U[1] * W[2] - U[2] * W[1], U[2] * W[0] - U[0] * W[2], U[0] * W[1] - U[1] * W[0]]; const l = Math.hypot(...n);
    if (l < 1e-7) { const q = j ? 1 : -1; n = lie == null ? [0, q, 0] : [d * q, 0, c * q]; } else n = n.map((v) => v / l);
    if (l >= 1e-7 && j < 8 && n[0] * (p[0] - middle[0]) + n[1] * (p[1] - middle[1]) + n[2] * (p[2] - middle[2]) < 0) n = n.map((v) => -v);
    const crease = 1 - 0.3 * Math.max(0, -Math.sin(i / SIDES * 6.2832 * 7 + seed)) * Math.max(0, (prof[j][1] - 0.42) / 0.3), ao = (0.62 + 0.38 * Math.min(1, Math.max(0, p[1]) * 2.6)) * (j === 8 || j === 9 ? 0.5 : crease);
    g.p.push(x + p[0] * s, y + p[1] * s, z + p[2] * s); g.n.push(...n); g.uv.push(i / SIDES * 1.9, prof[j][1] * 1.3); g.c.push(tint[0] * ao, tint[1] * ao, tint[2] * ao, 1);
    if (j && i < SIDES) { const q = base + j * (SIDES + 1) + i, v = SIDES + 1; g.i.push(q, q - v, q + 1, q + 1, q - v, q - v + 1); }
  }
}
// Stacked like bricks, necks outward, each course set in the hollows of the last.
function sacks(k, r, x, z, n) {
  let left = n; for (let row = 0; left > 0; row++) { const across = Math.max(1, 4 - row); for (let q = 0; q < 2 && left > 0; q++) for (let i = 0; i < across && left > 0; i++, left--) { const b = r.float(0.8, 1.15); sack(k, x + (i - (across - 1) / 2) * 0.62 + r.float(-0.04, 0.04), Y + row * 0.36, z + (q ? 0.04 : -0.04), r.float(1.05, 1.2), [0.26 * b, 0.185 * b, 0.10 * b], (q ? 0 : Math.PI) + r.float(-0.15, 0.15)); } }
}
function scales(k, x, z) {
  for (const [dx, dz] of [[-0.8, -0.6], [0.8, -0.6], [0, 0.8]]) k.beam('timber', [x + dx, Y, z + dz], [x, Y + 2.5, z], 0.11, WOOD);
  k.beam('iron', [x, Y + 2.45, z], [x, Y + 2.05, z], 0.04, IRON); k.beam('timber', [x - 1.05, Y + 2.1, z], [x + 1.05, Y + 1.98, z], 0.08, WOOD);
  for (const [s, y] of [[-1, 0.75], [1, 0.62]]) { for (const [a, b] of [[-0.3, -0.3], [0.3, -0.3], [0, 0.35]]) k.beam('iron', [x + s, Y + 2.04, z], [x + s + a, Y + y, z + b], 0.022, IRON); k.box('planks', x + s, Y + y, z, 0.75, 0.06, 0.75, OLD); }
  sack(k, x - 1, Y + 0.78, z, 1, [0.26, 0.185, 0.10]); for (let i = 0; i < 3; i++) k.cyl('iron', x + 0.86 + i * 0.16, Y + 0.65, z, 0.07, 0.06, 0.16 + i * 0.05, 7);
}
/** A net over a rail: a sagging mesh of cord with cork floats along the head. */
export function dryingNet(k, r, x, z, w) {
  const top = 2.2; for (const s of [-1, 0, 1]) k.beam('timber', [x, Y, z + s * w / 2], [x, Y + top + 0.12, z + s * w / 2], 0.12, OLD); k.beam('timber', [x, Y + top, z - w / 2 - 0.25], [x, Y + top, z + w / 2 + 0.25], 0.09, WOOD);
  const N = Math.round(w / 0.24), M = 8, P = (i, j) => { const u = i / N, v = j / M, swag = Math.sin(u * Math.PI * 3) ** 2 * 0.34 * v; return [x + 0.07 + 0.55 * v * v, Y + top + 0.03 - v * (1.72 - swag), z - w / 2 + u * w]; };
  for (let i = 0; i <= N; i++) for (let j = 0; j < M; j++) { k.beam('thatch', P(i, j), P(i, j + 1), 0.016, [0.5, 0.42, 0.3]); if (i < N) k.beam('thatch', P(i, j + 1), P(i + 1, j + 1), 0.016, [0.5, 0.42, 0.3]); }
  for (let i = 0; i <= N; i += 2) { const p = P(i, 0); k.cyl('timber', p[0] + 0.05, p[1] - 0.07, p[2], 0.06, 0.06, 0.1, 7, [1.7, 1.2, 0.75]); }
}
export function coil(k, x, z, r, n = 4) { for (let i = 0; i < n; i++) { const R = r * (1 - i * 0.03 + (i % 2) * 0.05); k.cyl('thatch', x, Y + i * 0.085, z, R, R * 0.97, 0.085, 14, ROPE, i === n - 1); } k.cyl('iron', x, Y + n * 0.085 + 0.004, z, r * 0.42, r * 0.42, 0.004, 12, [0.6, 0.5, 0.4]); }
function anchor(k, x, z) {
  k.beam('iron', [x, Y + 0.14, z - 1.5], [x + 0.35, Y + 0.95, z + 1.2], 0.17, IRON); const c = [x, Y + 0.14, z - 1.5];
  for (const s of [-1, 1]) { const m = [x + s * 0.65, Y + 0.12, z - 1.25], e = [x + s * 1.1, Y + 0.12, z - 0.6]; k.beam('iron', c, m, 0.15, IRON); k.beam('iron', m, e, 0.12, IRON); k.box('iron', e[0] - s * 0.05, Y + 0.14, e[2], 0.34, 0.07, 0.4); }
  k.beam('timber', [x - 0.55, Y + 1.0, z + 1.05], [x + 1.25, Y + 0.85, z + 1.05], 0.24, OLD); ring(k, 'iron', x + 0.4, Y + 1.12, z + 1.42, 0.2, 0.05, 10, IRON);
}
function timber(k, r, x, z) {
  for (const dz of [-1.3, 1.3]) k.box('timber', x, Y + 0.08, z + dz, 1.9, 0.16, 0.2, OLD);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 4 - j; i++) { const b = r.float(0.85, 1.3); k.box('timber', x + (i - (3 - j) / 2) * 0.44, Y + 0.35 + j * 0.39, z + r.float(-0.25, 0.25), 0.4, 0.37, r.float(4, 4.7), [2.3 * b, 1.9 * b, 1.4 * b]); }
}

/** Lay out the waterfront. Returns the round obstacles people must walk about. */
export function buildWaterfront(k, f, layout, prof, r, heightAt = null) {
  const clutter = [], quay = layout.quay || planQuays(layout.portId), rich = prof.wealth ?? 2, lay = (x, z, rad) => clutter.push({ x, z, r: rad });
  if (quay.kind === 'strand') { // no quay to work from: everything comes up the beach
    const on = (x, z, rad, fn) => { const y = heightAt?.(x, z) ?? Y; if (y < 0.9) return; k.place(x, y - Y - 0.03, z); fn(); lay(x, z, rad); }, s = quay.side;
    on(s * 12, 46, 1.4, () => sacks(k, r, 0, 0, 7 + rich * 2)); on(s * 16.5, 47.5, 1.2, () => scales(k, 0, 0)); on(s * 22, 45, 2.2, () => timber(k, r, 0, 0)); on(s * 9, 49.5, 1.6, () => anchor(k, 0, 0));
    for (const [x, z] of [[12, 48], [18, 46], [24.5, 47]]) { on(-s * x, z, 0.9, () => dryingNet(k, r, 0, 0, 4.4)); for (const d of [-1.6, 1.6]) lay(-s * x, z + d, 0.8); } on(-s * 9.4, 49, 0.8, () => coil(k, 0, 0, 0.6, 4));
    for (let i = 0; i < 9; i++) { const x = s * (13 + (i % 3) * 0.9 + (i > 5 ? 0.5 : 0)), z = 42.4 + Math.floor(i / 3) * 0.9; f.add(i === 4 ? 'chestcrate' : 'barrel', x, heightAt?.(x, z) ?? Y, z, i * 1.3); } lay(s * 14, 43.3, 1.9);
    k.place(0, 0, 0); return clutter;
  }
  // The working half and the drying half: either side of the pier, or end to end on one long quay.
  const s = quay.kind === 'long' ? quay.side : r.next() < 0.5 ? 1 : -1, o = quay.kind === 'long' ? (x) => s * (x + 11.8) : (x) => -s * x;
  k.place(0, 0, 0);
  crane(k, f, s * 13.2, 57); lay(s * 13.2, 57, 1.5); lay(s * 13.2 - 1.35, 56.8, 1.5);
  tier(k, f, s * 16.4, 46, rich >= 2 ? 5 : 3); for (const d of [-1.3, 0, 1.3]) lay(s * 16.4 + d, 46.4, 0.9);
  sacks(k, r, s * 8.6, 47, 8 + rich * 3); lay(s * 8.6, 47, 1.35); scales(k, s * 8.4, 51); lay(s * 8.4, 51, 1.15);
  dryingNet(k, r, o(17.8), 55.2, 6); for (const d of [-2.2, 0, 2.2]) lay(o(17.6), 55.2 + d, 0.8);
  timber(k, r, o(17), 47.4); for (const d of [-1.5, 0, 1.5]) lay(o(17), 47.4 + d, 1.05);
  anchor(k, o(8.2), 55.8); lay(o(8.2), 55.6, 1.3); coil(k, o(10.4), 57.6, 0.62, 5); coil(k, o(11.4), 56.4, 0.45, 3); lay(o(10.6), 57.3, 0.85);
  return clutter;
}
