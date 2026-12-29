// The harbour front. Every port keeps the same pier down the middle, because
// ships berth on it, but what stands either side depends on the place: a royal
// sea gate and stone quays, one long quay and a slip, timber wharves on piles,
// or a bare strand with the cargo on the sand.
import { RNG } from '../core/rng.js';
import { TOWN_Y } from './terrain.js';
import { Kit, board } from './architecture.js';

const ROYAL = ['havana', 'cartagena', 'san_juan', 'santo_domingo', 'vera_cruz', 'puerto_bello', 'campeche', 'martinique'];
const LONG = ['antigua', 'st_eustatius', 'st_martin', 'nevis', 'santiago', 'puerto_cabello', 'santa_marta', 'port_de_paix', 'petit_goave', 'caracas'];
const WHARVES = ['bermuda', 'nassau', 'maracaibo', 'montserrat', 'gibraltar', 'villa_hermosa', 'trinidad', 'cumana', 'margarita', 'santa_catalina', 'eleuthera', 'st_augustine'];
const STRAND = ['tortuga', 'grand_bahama', 'florida_keys', 'nombre_de_dios', 'rio_de_la_hacha', 'coro', 'ile_a_vache', 'roatan_haven', 'nassau_haven'];
export const PIER = { x0: -5.4, x1: 5.4, z0: 38, z1: 84, y: 1.62 };
const GATE_Z = 42.6;
const STEP = { x: 4.28, z: 52.2, d: 2.7, y: 1.94 }; // one tread up from the pier to a quay

/** What a port's waterfront is made of. Decks are the flat ground people can walk on over the water. */
export function planQuays(id, village = false, stage = 'grown') {
  const side = new RNG(id, 'front').next() < 0.5 ? 1 : -1, Y = 2.26;
  const full = ROYAL.includes(id) ? 'royal' : LONG.includes(id) ? 'long' : WHARVES.includes(id) ? 'wharves' : STRAND.includes(id) ? 'strand' : 'quays';
  // A landing on the beach comes first, then timber wharves, and stone when the trade has paid for it.
  const kind = village ? 'jetty' : stage === 'young' ? 'strand' : stage === 'growing' && full !== 'strand' ? 'wharves' : full;
  const deck = (x0, x1, z0, z1, mat, y = Y) => ({ x0, x1, z0, z1, y, mat }), pair = (mat) => [deck(4.9, 19.4, 44, 61, mat), deck(-19.4, -4.9, 44, 61, mat)];
  // The flagship lies along the pier's east side, so anything reaching out over the water goes west.
  const decks = { royal: () => pair('stone'), quays: () => pair('stone'), long: () => [side > 0 ? deck(4.9, 31, 44, 61, 'stone') : deck(-31, -4.9, 44, 61, 'stone')],
    wharves: () => [...pair('wood'), deck(-19.4, -15.2, 61, 82, 'wood')], strand: () => [deck(-15, -4.9, 75.5, 84, 'wood', PIER.y)], jetty: () => [] }[kind]();
  return { kind, side, decks, pier: kind === 'royal' ? 'stone' : 'wood', gate: kind === 'royal' ? { z: GATE_Z, half: 5, w: 2.6, d: 1.9 } : null };
}
/** The gate's piers, for whatever has to walk round them. */
export const gateBlocks = (q) => (q.gate ? [-1, 1].map((s) => ({ x: s * (q.gate.half + q.gate.w / 2), z: q.gate.z, w: q.gate.w + 0.3, d: q.gate.d + 0.3 })) : []);
/** The deck underfoot at a point, if there is one: { y, mat }. */
export function deckAt(layout, x, z) {
  const decks = layout.quay?.decks || [];
  for (const d of decks) if (x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1) return d;
  if (Math.abs(x) >= PIER.x1 || z <= PIER.z0 || z >= PIER.z1) return null;
  const step = Math.abs(x) > STEP.x && Math.abs(z - STEP.z) < STEP.d / 2 && decks.some((d) => d.y > PIER.y && Math.sign(d.x0 + d.x1) === Math.sign(x));
  return { y: step ? STEP.y : PIER.y, mat: layout.quay?.pier || 'wood', pier: true };
}
/** Whether a point is on or near the built waterfront. */
export const byQuay = (layout, x, z, pad = 3) => (Math.abs(x) < PIER.x1 + pad && z > PIER.z0 - pad && z < PIER.z1 + pad) || (layout.quay?.decks || []).some((d) => x > d.x0 - pad && x < d.x1 + pad && z > d.z0 - pad && z < d.z1 + pad);
/** The return-to-ship zone: the whole pier and its decks, all the way out to the flagship's berth, and the landing mark itself. */
export const atDock = (layout, point, x, z) => !!point && (!!deckAt(layout, x, z) || Math.hypot((point.x ?? 0) - x, (point.z ?? 0) - z) < 12);

const FACE = [0.8, 0.76, 0.68], PILE = [0.75, 0.68, 0.6];
const pile = (k, x, z, top, detail) => { k.cyl('timber', x, -5, z, 0.24, 0.21, top + 5, 8, PILE); if (detail) for (let r = 0; r < 3; r++) k.cyl('thatch', x, top - 0.45 + r * 0.09, z, 0.27, 0.27, 0.08, 8, [0.75, 0.62, 0.42]); };
function planking(k, rng, d, detail) {
  const w = d.x1 - d.x0, cx = (d.x0 + d.x1) / 2, cz = (d.z0 + d.z1) / 2, D = d.z1 - d.z0, n = Math.max(1, Math.round(w / 5)), span = w / n;
  if (!detail) k.box('pier', cx, d.y - 0.1, cz, w, 0.2, D);
  else for (let i = 0; i < n; i++) for (let z = d.z0 + 0.15; z < d.z1; z += 0.31) { const g = rng.float(0.75, 1.15); board(k, d.x0 + (i + 0.5) * span + rng.float(-0.03, 0.03), d.y + rng.float(-0.012, 0.012), z, span + rng.float(-0.02, 0.06), 0.09, 0.285, [g * 1.9, g * 1.75, g * 1.55], rng); }
  for (let i = 0; i <= n; i++) { // joists, and a row of piles under each
    const x = Math.min(d.x1 - 0.2, Math.max(d.x0 + 0.2, d.x0 + i * span)), edge = i === 0 || i === n; k.box('timber', x, d.y - 0.26, cz, 0.28, 0.32, D);
    for (let z = d.z0 + 0.4, j = 0; z < d.z1 + 0.1; z += Math.max(3.2, (D - 0.8) / Math.round((D - 0.8) / 4.4)), j++) { pile(k, x, Math.min(z, d.z1 - 0.2), edge && j % 2 ? d.y + 0.75 : d.y - 0.1, detail && edge && j % 2); if (detail && i < n) k.beam('timber', [x, -0.5, z], [x + span, d.y - 0.45, z], 0.15, [0.7, 0.62, 0.54]); }
  }
  k.box('timber', cx, d.y - 0.12, d.z1 + 0.06, w + 0.2, 0.34, 0.16, [1.2, 1.05, 0.9]);
}
function masonry(k, d) {
  const w = d.x1 - d.x0 + 0.4, cx = (d.x0 + d.x1) / 2, cz = (d.z0 + d.z1) / 2, D = d.z1 - d.z0, y = d.y;
  k.box('setts', cx, y - 0.96, cz, w, 1.92, D, [0.95, 0.9, 0.82], 'u'); k.box('ashlar', cx, -1.2, d.z1 - 0.2, w + 0.3, 6.7, 0.9, FACE); k.box('ashlar', cx, y - 0.02, d.z1 - 0.2, w + 0.4, 0.14, 1.1);
  for (const x of [d.x0, d.x1]) if (Math.abs(x) > 6) { k.box('ashlar', x, -1.2, cz + 0.5, 0.7, 6.7, D - 1.4, FACE); k.box('ashlar', x, y - 0.02, cz + 0.5, 0.86, 0.12, D - 1.4); }
  for (let x = d.x0 + 1.5; x < d.x1 - 0.8; x += 3.6) { k.cyl('iron', x, y + 0.04, d.z1 - 0.4, 0.21, 0.15, 0.48, 16); k.cyl('iron', x, y + 0.52, d.z1 - 0.4, 0.15, 0.22, 0.07, 16); k.cyl('iron', x, y + 0.59, d.z1 - 0.4, 0.22, 0.17, 0.09, 16); }
}
// A round-headed arch in a rendered wall, with a stone ring, cornice, finials and a bell over it.
function seaGate(k, g, tint) {
  const N = 14, R = g.half, rise = 3.0, spring = 5.6, top = 9.7, W = g.half + g.w, zf = g.z + g.d / 2, zb = g.z - g.d / 2;
  const P = (a, r = 0) => [Math.cos(a) * (R + r), spring + Math.sin(a) * (rise + r)];
  for (const s of [-1, 1]) {
    const x = s * (R + g.w / 2); k.box('plaster', x, (1.4 + top) / 2, g.z, g.w, top - 1.4, g.d, tint, 'u'); k.box('ashlar', x, 2.1, g.z, g.w + 0.3, 1.7, g.d + 0.3); k.box('ashlar', x, spring, g.z, g.w + 0.24, 0.3, g.d + 0.24);
    for (const e of [-1, 1]) for (let i = 0; i < 9; i++) k.box('ashlar', x + e * (g.w / 2 - (i % 2 ? 0.17 : 0.25)), 3.2 + i * 0.78, g.z, i % 2 ? 0.4 : 0.56, 0.7, g.d + 0.1);
    k.box('ashlar', x, top + 0.62, g.z, 0.9, 0.6, 0.9); k.cyl('ashlar', x, top + 0.9, g.z, 0.42, 0.04, 1.5, 8); // finial
    k.box('rubble', s * (W + 2), 2.6, g.z, 4, 2.4, 1.0, [0.92, 0.88, 0.8], 'u'); k.box('ashlar', s * (W + 2), 3.86, g.z, 4.1, 0.16, 1.2);
  }
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI, b = (i + 1) / N * Math.PI, p = P(a), q = P(b), p1 = P(a, 0.62), q1 = P(b, 0.62), sh = 0.86 + 0.14 * (i % 2);
    for (const [z, n] of [[zf, 1], [zb, -1]]) {
      k.poly('plaster', [[p[0], p[1], z], [q[0], q[1], z], [q[0], top, z], [p[0], top, z]], [0, 0, n], tint);
      k.poly('ashlar', [[p[0], p[1], z + n * 0.08], [q[0], q[1], z + n * 0.08], [q1[0], q1[1], z + n * 0.08], [p1[0], p1[1], z + n * 0.08]], [0, 0, n], [sh, sh, sh]);
      k.poly('ashlar', [[p1[0], p1[1], z], [q1[0], q1[1], z], [q1[0], q1[1], z + n * 0.08], [p1[0], p1[1], z + n * 0.08]], [Math.cos((a + b) / 2), Math.sin((a + b) / 2), 0]);
    }
    k.poly('ashlar', [[p[0], p[1], zb - 0.08], [q[0], q[1], zb - 0.08], [q[0], q[1], zf + 0.08], [p[0], p[1], zf + 0.08]], [-Math.cos((a + b) / 2), -Math.sin((a + b) / 2), 0], [sh * 0.8, sh * 0.8, sh * 0.8]);
  }
  k.box('ashlar', 0, top + 0.1, g.z, W * 2 + 0.7, 0.28, g.d + 0.7); k.box('ashlar', 0, top - 0.16, g.z, W * 2 + 0.4, 0.24, g.d + 0.4);
  // The bell gable, stepped, and the king's arms below it.
  for (const s of [-1, 1]) { k.box('plaster', s * 1.25, top + 1.5, g.z, 0.9, 2.5, 0.9, tint); k.box('ashlar', s * 2.3, top + 0.7, g.z, 1.2, 0.9, 0.8); k.cyl('ashlar', s * 2.5, top + 1.15, g.z, 0.24, 0.03, 0.8, 8); }
  k.box('ashlar', 0, top + 2.85, g.z, 3.7, 0.24, 1.15); k.poly('plaster', [[-1.7, top + 2.97, g.z + 0.4], [1.7, top + 2.97, g.z + 0.4], [0, top + 4.0, g.z + 0.4]], [0, 0, 1], tint); k.poly('plaster', [[-1.7, top + 2.97, g.z - 0.4], [1.7, top + 2.97, g.z - 0.4], [0, top + 4.0, g.z - 0.4]], [0, 0, -1], tint);
  for (const s of [-1, 1]) k.poly('ashlar', [[s * 1.85, top + 2.95, g.z - 0.5], [s * 1.85, top + 2.95, g.z + 0.5], [0, top + 4.12, g.z + 0.5], [0, top + 4.12, g.z - 0.5]], [s * 0.5, 1, 0]);
  k.box('iron', 0, top + 4.7, g.z, 0.07, 1.2, 0.07); k.box('iron', 0, top + 4.85, g.z, 0.6, 0.07, 0.07);
  k.box('timber', 0, top + 2.55, g.z, 1.7, 0.16, 0.2); k.cyl('iron', 0, top + 1.55, g.z, 0.46, 0.24, 0.75, 14, [2.1, 1.5, 0.7]); k.cyl('iron', 0, top + 2.3, g.z, 0.24, 0.06, 0.16, 14, [2.1, 1.5, 0.7]);
  k.box('ashlar', 0, 8.95, zf + 0.12, 1.1, 1.15, 0.2, [1.1, 1.05, 0.95]); k.box('painted', 0, 8.98, zf + 0.24, 0.72, 0.8, 0.06, [0.5, 0.08, 0.06]);
}

/** Pier, quays, wharves and gate. What it builds, deckAt() stands on. */
export function buildHarbour(scene, layout, parent, { detail = 2 } = {}) {
  const k = new Kit().place(0, 0, 0), rng = new RNG(layout.portId, 'pier'), top = 1.6, q = layout.quay;
  if (q.pier === 'stone') {
    k.box('setts', 0, -1.6, 63.6, 9.6, 6.44, 40.6, [0.95, 0.9, 0.82], 'u');
    for (const s of [-1, 1]) { k.box('ashlar', s * 4.72, -1.7, 63.7, 0.5, 6.7, 40.6, FACE); for (let z = 47.6; z < 84; z += 4.8) k.box('ashlar', s * 4.95, -2.2, z, 0.5, 6.2, 1.1, [0.74, 0.7, 0.62]); }
    k.box('ashlar', 0, -1.7, 83.8, 9.9, 6.7, 0.5, FACE);
    for (let z = 45; z <= 84; z += 4.8) for (const s of [-1, 1]) { k.cyl('iron', s * 4.5, top, z, 0.2, 0.14, 0.5, 14); k.cyl('iron', s * 4.5, top + 0.5, z, 0.14, 0.21, 0.07, 14); k.cyl('iron', s * 4.5, top + 0.57, z, 0.21, 0.16, 0.09, 14); }
  } else {
    if (detail) for (let z = 43.6; z < 83.8; z += 0.31) { const w = 9.4 + rng.float(-0.25, 0.35), g = rng.float(0.75, 1.15); board(k, rng.float(-0.06, 0.06), top + 0.005 + rng.float(-0.012, 0.012), z, w, 0.09, 0.285, [g * 1.9, g * 1.75, g * 1.55], rng); }
    else k.box('pier', 0, top - 0.1, 64, 9.4, 0.2, 40);
    for (const x of [-4, 0, 4]) k.box('timber', x, top - 0.24, 63.7, 0.28, 0.3, 40.4);
    for (let z = 45, i = 0; z <= 84; z += 4.8, i++) for (const s of [-1, 1]) {
      const open = deckAt(layout, s * 5.6, z)?.y === PIER.y; // a wharf at the same height runs straight on
      k.cyl('timber', s * 4.55, -5, z, 0.24, 0.21, open ? 6.4 : 7.4 + (i % 2 ? 0 : 0.35), 8, PILE);
      if (detail) { k.beam('timber', [s * 4.5, -0.6, z], [-s * 4.5, 1.2, z], 0.16, [0.7, 0.62, 0.54]); if (!open) for (let r = 0; r < 3; r++) k.cyl('thatch', s * 4.55, 1.75 + r * 0.09, z, 0.27, 0.27, 0.08, 8, [0.75, 0.62, 0.42]); }
    }
  }
  for (const d of q.decks) { const e = { ...d }; if (d.y > PIER.y) { const s = Math.sign(d.x0 + d.x1), w = 4.9 - STEP.x; if (Math.min(Math.abs(d.x0), Math.abs(d.x1)) < 5) k.box(q.pier === 'stone' ? 'ashlar' : 'planks', s * (STEP.x + w / 2), (STEP.y + 1.5) / 2, STEP.z, w, STEP.y - 1.5, STEP.d, q.pier === 'stone' ? [1, 1, 1] : [1.9, 1.7, 1.45]); } (d.mat === 'stone' ? masonry : (K, D) => planking(K, rng, D, detail))(k, e); }
  if (q.gate) seaGate(k, q.gate, [[0.93, 0.86, 0.72], [0.9, 0.72, 0.5], [0.88, 0.8, 0.7]][rng.int(0, 2)]);
  k.poly('setts', [[-4.6, top, 45.2], [4.6, top, 45.2], [4.6, TOWN_Y - 0.08, 41.8], [-4.6, TOWN_Y - 0.08, 41.8]], [0, 1, 0]);
  return k.build(scene, parent, `harbour_${layout.portId}`);
}
