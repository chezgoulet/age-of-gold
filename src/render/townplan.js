// Town plans. Each settlement gets streets, a square and civic buildings laid
// out in its founders' manner, then houses fill the frontage. Everything that
// dresses or peoples a town reads its positions from here.
import { RNG } from '../core/rng.js';
import { rawHeight, TOWN_Y } from './terrain.js';

/** Local width/depth of a building whose footprint w,d is given in world axes. */
export const localSize = (b) => ((b.face || 0) % 2 ? [b.d, b.w] : [b.w, b.d]);
/** World point `out` metres in front of the door line, `lx` along the facade. */
export function frontOf(b, lx = 0, out = 1.5) {
  const q = (b.face || 0) * Math.PI / 2, c = Math.cos(q), s = Math.sin(q), lz = localSize(b)[1] / 2 + out;
  return { x: b.x + lx * c + lz * s, z: b.z - lx * s + lz * c, yaw: q };
}

const rect = (x, z, w, d) => ({ x, z, w, d });
const PLANS = {
  // Laws of the Indies: a plaza mayor with church and governor on it, and a grid.
  grid: (m, j) => ({
    square: rect(0, -4 + j, 42, 34), streets: [[0, 43, 0, 12, 8], [-72, 19 + j, 72, 19 + j, 5.5], [-70, -30 + j, 70, -30 + j, 5], [-44, 34, -44, -62, 5], [44, 26, 44, -62, 5], [0, -30 + j, 0, -64, 4.5]],
    civic: { governor: [0, -40 + j - 1, 0, 'n'], church: [-32 * m, -8 + j, m > 0 ? 1 : 3], tavern: [28 * m, 6 + j, m > 0 ? 3 : 1], prison: [28 * m, -14 + j, m > 0 ? 3 : 1], market: [8 * m, -8 + j], shipwright: [50 * m, 36, 0], fort: [-60 * m, -48, 0] },
  }),
  // A trading shore: one long street behind the quays, warehouses on it, the church uphill.
  waterfront: (m, j) => ({
    square: rect(-26 * m, 8 + j, 32, 24), streets: [[0, 43, 0, 27, 8], [-80, 26, 80, 26, 7], [0, 26, 0, -48, 6], [-68, -10 + j, 68, -10 + j, 5], [52 * m, 26, 52 * m, -40, 4.5], [-58 * m, 26, -58 * m, -36, 4.5]],
    civic: { governor: [0, -56, 0], church: [-24 * m, -23 + j, 0], tavern: [16 * m, 34.5, 2], prison: [22 * m, -20 + j, 0], market: [-26 * m, 7 + j], shipwright: [50 * m, 38, 0], fort: [-66 * m, -46, 0] },
  }),
  // An avenue of trees climbing from the harbour to a small square before the church.
  avenue: (m, j) => ({
    square: rect(0, -24 + j, 36, 28), square2: rect(25 * m, 14, 28, 18), streets: [[0, 43, 0, -12 + j, 9], [-74, 30, 74, 30, 5], [-72, -4 + j, 72, -4 + j, 5], [-40, 30, -40, -60, 4.5], [46, 30, 46, -60, 4.5], [-66, -26 + j, -18, -26 + j, 4.5], [18, -26 + j, 66, -26 + j, 4.5]], trees: 'avenue',
    civic: { church: [0, -50 + j, 0], governor: [-27 * m, -15 + j, 0], tavern: [12 * m, 23, 2], prison: [30 * m, -36 + j, 0], market: [25 * m, 13], shipwright: [-50 * m, 38, 0], fort: [62 * m, -46, 0] },
  }),
  // Nobody planned this one.
  lanes: (m, j) => ({
    square: rect(-6 * m, 13, 28, 20), dirt: true, streets: [[0, 43, 0, 20, 6], [-6 * m, 5, -6 * m, -20 + j, 4.5], [-6 * m, -20 + j, -46 * m, -20 + j, 4], [-46 * m, -20 + j, -46 * m, 20, 4], [-46 * m, 20, -18 * m, 20, 4], [-6 * m, -8, 38 * m, -8, 4.5], [38 * m, -8, 38 * m, 28, 4.5], [38 * m, 28, 2 * m, 28, 4], [16 * m, -8, 16 * m, -50, 4], [16 * m, -34, 52 * m, -34, 4]],
    civic: { tavern: [14 * m, 14, m > 0 ? 3 : 1], market: [-7 * m, 13], governor: [16 * m, -58, 0], church: [-24 * m, -34, 0], prison: [34 * m, -20, 0], shipwright: [50 * m, 36, 0], fort: [-62 * m, -44, 0] },
  }),
};
const MANNER = { spanish: ['grid'], english: ['waterfront', 'avenue'], dutch: ['waterfront'], french: ['avenue', 'grid'], haven: ['lanes'] };
const SIZE = { governor: [18, 14, 10], church: [12, 18, 12], tavern: [14, 11, 7], prison: [11, 10, 8], shipwright: [15, 11, 7], fort: [22, 18, 9], market: [22, 14, 0] };
const EXTRA = { governor: { roof: 'hip', grand: true }, church: { roof: 'gable', tower: true }, tavern: { roof: 'gable', sign: true }, prison: { roof: 'flat', bars: true }, shipwright: { roof: 'gable' }, fort: { roof: 'flat', fort: true }, market: { open: true } };

/** A place that has hardly begun: a few dozen timber houses, and nothing grand yet. */
export const isYoung = (port, size = port.size || 2) => (port.built ?? size) < 2;
/** Settlers put up something smaller first. */
const FIRST = { governor: [12, 9, 6.4], church: [8, 12, 6] };

export function planTown(port, terra, { size = 2, isHaven = false } = {}) {
  const r = new RNG(port.id, 'plan'), m = r.next() < 0.5 ? -1 : 1, manner = isHaven ? 'haven' : port.style, name = r.pick(MANNER[manner] || (size >= 3 ? ['grid', 'waterfront'] : ['waterfront', 'avenue', 'grid']));
  const spec = PLANS[name](m, r.float(-2, 2)), P = terra.plateau, young = isYoung(port, size), buildings = [], squares = [spec.square, spec.square2].filter(Boolean), roam = () => r.float(-5, 5);
  spec.square.w *= r.float(0.86, 1.1); spec.square.d *= r.float(0.88, 1.1);
  const level = (x, z, w, d, tol = 0.14) => [-1, 0, 1].every((a) => [-1, 0, 1].every((b) => Math.abs(rawHeight(terra, x + a * (w / 2 + 0.8), z + b * (d / 2 + 0.8)) - TOWN_Y) < tol));
  // Trim streets to level ground.
  const streets = []; for (const [x0, z0, x1, z1, w] of spec.streets) {
    const L = Math.hypot(x1 - x0, z1 - z0), ok = (t) => { const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; return (Math.abs(x) < 6 && z > 20) || (Math.abs(rawHeight(terra, x, z) - TOWN_Y) < 0.25 && Math.hypot(x, z) < P * 0.93); };
    let a = 0, b = 1; const s = 1 / L; while (a < 0.9 && !ok(a)) a += s; while (b > a && !ok(b)) b -= s; if ((b - a) * L < 8) continue;
    streets.push({ x0: x0 + (x1 - x0) * a, z0: z0 + (z1 - z0) * a, x1: x0 + (x1 - x0) * b, z1: z0 + (z1 - z0) * b, w });
  }
  const over = (x, z, w, d, o, pad) => Math.abs(x - o.x) < (w + o.w) / 2 + pad && Math.abs(z - o.z) < (d + o.d) / 2 + pad;
  const roads = streets.map((s) => rect((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, Math.abs(s.x1 - s.x0) + s.w * (s.x0 === s.x1 ? 1 : 0.2), Math.abs(s.z1 - s.z0) + s.w * (s.z0 === s.z1 ? 1 : 0.2)));
  const step = (b) => { const f = frontOf(b, 0, 1.4); return rect(f.x, f.z, 2.4, 2.4); }; // keep doorsteps open
  const quay = rect(0, 52, 42, 24), clear = (x, z, w, d, gap = 1, face = 0) => level(x, z, w, d) && z > -66 && !over(x, z, w, d, quay, 0.5) && !squares.some((q) => over(x, z, w, d, q, 0.2)) && !roads.some((q) => over(x, z, w, d, q, 0.3)) && !buildings.some((q) => over(x, z, w, d, q, q.open ? 1 : gap) || (!q.open && over(x, z, w, d, step(q), 0.2)))
    && ((s) => !buildings.some((q) => !q.open && over(s.x, s.z, s.w, s.d, q, 0.2)))(step({ x, z, w, d, face }));
  const put = (type, label, x, z, face, W, D, h, extra) => { const b = { id: type, type, label, x, z, w: face % 2 ? D : W, d: face % 2 ? W : D, h, face, ...extra }; buildings.push(b); return b; };

  const label = { governor: 'Governor\u2019s House', church: 'Church', tavern: port.tavern || 'The Tavern', prison: 'Prison', shipwright: 'Shipwright', fort: 'Fort', market: 'Market Square' };
  for (const type of ['market', 'governor', 'church', 'tavern', 'shipwright', 'prison', 'fort']) {
    const [x0, z0, face = 0] = spec.civic[type], x = x0 + (type === 'market' ? 0 : roam()), z = z0 + (type === 'market' ? 0 : roam()), [W, D, h] = (young && FIRST[type]) || SIZE[type]; let best = null;
    if (type === 'market') { put(type, label[type], x, z, 0, W, D, h, EXTRA[type]); continue; }
    // Nearest free, level lot to where the plan wants it (the yard may stand on the foreshore).
    const w = face % 2 ? D : W, d = face % 2 ? W : D, t0 = type === 'church' ? 3 : type === 'fort' ? 2 : 1.4;
    for (let k = 0; k < 900 && !best; k++) { const a = k * 2.399, q = 1.05 * Math.sqrt(k), X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q; if (type === 'shipwright' ? Math.abs(X) > 30 && [-1, 1].every((e) => [-1, 1].every((f) => Math.abs(rawHeight(terra, X + e * w / 2, Z + f * d / 2) - TOWN_Y) < 0.3)) && clear(X, Z, w, d, t0, face) : clear(X, Z, w + (type === 'church' ? 3 : 0), d, t0, face)) best = [X, Z]; }
    const [X, Z] = best || [x, z]; put(type, label[type], X, Z, face, W, D, h, young && type === 'church' ? { roof: 'gable' } : EXTRA[type]);
  }

  // Terraces along every street and round the square, civic frontages first.
  const want = 10 + Math.round((port.built ?? size) * 8), roofs = ['gable', 'hip', 'tile'], fronts = [];
  for (const s of streets) { const v = s.x0 === s.x1, a = v ? Math.min(s.z0, s.z1) : Math.min(s.x0, s.x1), b = v ? Math.max(s.z0, s.z1) : Math.max(s.x0, s.x1); for (const side of [-1, 1]) fronts.push({ v, a, b, at: (v ? s.x0 : s.z0) + side * (s.w / 2), side, near: Math.abs((a + b) / 2) }); }
  for (const q of squares) for (const side of [-1, 1]) { fronts.unshift({ v: true, a: q.z - q.d / 2, b: q.z + q.d / 2, at: q.x + side * q.w / 2, side }); fronts.unshift({ v: false, a: q.x - q.w / 2, b: q.x + q.w / 2, at: q.z + side * q.d / 2, side }); }
  let n = 0; const slots = fronts.map((f) => ({ ...f, t: f.a + r.float(0, 2) }));
  for (let guard = 0; n < want && guard < 2600; guard++) {
    const f = slots[guard % slots.length]; if (f.t > f.b - 4) continue;
    const W = r.float(7, 11.5), D = r.float(6.5, 9.5), back = r.float(0.5, 1.3), c = f.at + f.side * (back + D / 2), t = f.t + W / 2, x = f.v ? c : t, z = f.v ? t : c, face = f.v ? (f.side > 0 ? 3 : 1) : f.side > 0 ? 2 : 0;
    if (Math.hypot(x, z) < P * 0.94 && clear(x, z, f.v ? D : W, f.v ? W : D, 0.7, face)) { put(`house${n}`, 'House', x, z, face, W, D, r.float(4.5, 7.5), { roof: r.pick(roofs), house: true }); n++; f.t += W + (r.next() < 0.22 ? r.float(3, 5) : r.float(0.7, 1.6)); } else f.t += 1.5;
  }

  // Street furniture positions.
  const sq = spec.square, hw = sq.w / 2, hd = sq.d / 2, onRoad = (x, z, p) => roads.some((q) => over(x, z, 0, 0, q, p)), hit = (x, z, p) => buildings.some((b) => over(x, z, 0, 0, b, p)), lanterns = [], trees = [];
  const corner = (k, i) => [sq.x + (i & 1 ? 1 : -1) * (hw - k), sq.z + (i & 2 ? 1 : -1) * (hd - k)];
  for (let i = 0; i < 4; i++) { const [x, z] = corner(1.2, i); if (!hit(x, z, 0.6)) lanterns.push({ x, z }); }
  for (const s of streets) { const v = s.x0 === s.x1, L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0); for (let t = 6, k = 0; t < L - 3; t += 17, k++) { const u = t / L, e = (k % 2 ? 1 : -1) * (s.w / 2 - 0.35), x = s.x0 + (s.x1 - s.x0) * u + (v ? e : 0), z = s.z0 + (s.z1 - s.z0) * u + (v ? 0 : e); if (!hit(x, z, 0.4) && !lanterns.some((l) => Math.hypot(l.x - x, l.z - z) < 9) && !roads.filter((q) => over(x, z, 0, 0, q, -0.6)).length) lanterns.push({ x, z }); } }
  lanterns.sort((a, b) => Math.hypot(a.x, a.z - 24) - Math.hypot(b.x, b.z - 24));
  const market = buildings[0], inMarket = (x, z) => over(x, z, 0, 0, market, 1.6), tree = (x, z) => { if (!hit(x, z, 2) && !inMarket(x, z)) trees.push({ x, z, bed: !spec.dirt }); };
  for (let i = 0; i < 4; i++) tree(...corner(5, i)); if (spec.trees === 'avenue') for (let z = 34; z > -8; z -= 9.5) for (const e of [-1, 1]) { const x = e * 6.6; if (!roads.slice(1).some((q) => over(x, z, 0, 0, q, 1.6)) && !hit(x, z, 1.9)) trees.push({ x, z, bed: false }); }
  const free = (cands) => cands.find(([x, z]) => !hit(x, z, 1.8) && !inMarket(x, z) && !trees.some((t) => Math.hypot(t.x - x, t.z - z) < 3.4) && !(Math.abs(x) < 5.5 && z > sq.z)) || cands[0];
  const w = free([[-0.28 * m, 0.3], [0.3, 0.32], [-0.3, -0.25], [0.3, -0.3], [0.02, 0.05]].map(([a, b]) => [sq.x + a * sq.w, sq.z + b * sq.d])), well = { x: w[0], z: w[1] };
  const far = ([x, z]) => Math.hypot(x - well.x, z - well.z) > 5, st = free([[0.34, 0.12], [-0.36, 0.05], [0.1, 0.38], [-0.12, -0.38]].map(([a, b]) => [sq.x + a * sq.w, sq.z + b * sq.d]).filter(far)), stocks = { x: st[0], z: st[1] };
  const carts = []; for (const s of streets.slice(1)) { const u = r.float(0.2, 0.8), v = s.x0 === s.x1, e = (r.next() < 0.5 ? -1 : 1) * (s.w / 2 - 1), x = s.x0 + (s.x1 - s.x0) * u + (v ? e : 0), z = s.z0 + (s.z1 - s.z0) * u + (v ? 0 : e); if (s.w > 4.4 && !hit(x, z, 0.6)) carts.push([x, z, (v ? 0 : Math.PI / 2) + r.float(-0.25, 0.25)]); }
  // Where people stop to talk: corners of the square and junctions.
  const chats = [[-0.32, 0.1], [0.32, -0.1], [0.05, 0.36], [-0.1, -0.36], [0.2, 0.2]].map(([a, b]) => [sq.x + a * sq.w, sq.z + b * sq.d]).filter(([x, z]) => !inMarket(x, z) && Math.hypot(x - well.x, z - well.z) > 3);
  for (const s of streets) { const u = r.float(0.25, 0.75), v = s.x0 === s.x1, e = s.w / 2 - 1.4; chats.push([s.x0 + (s.x1 - s.x0) * u + (v ? e : 0), s.z0 + (s.z1 - s.z0) * u + (v ? 0 : e)]); } chats.push([6.5, 40]);
  // Patrols walk the streets end to end.
  const beats = streets.map((s) => { const k = 0.08, a = { x: s.x0 + (s.x1 - s.x0) * k, z: s.z0 + (s.z1 - s.z0) * k }, b = { x: s.x1 - (s.x1 - s.x0) * k, z: s.z1 - (s.z1 - s.z0) * k }; return { x: a.x, z: a.z, patrol: [a, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, b, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }] }; });
  const y = 6.5, lines = [[corner(1.2, 0), corner(1.2, 3)], [corner(1.2, 1), corner(1.2, 2)], [corner(1.2, 2), corner(1.2, 3)]].map(([a, b]) => [[a[0], y, a[1]], [b[0], y, b[1]]]);
  const banners = [[-5.4, 38], [5.4, 38], ...[-1, 1].map((e) => { const f = frontOf(buildings.find((b) => b.type === 'governor'), e * 4.5, 2.2); return [f.x, f.z]; })].filter(([x, z]) => !hit(x + 0.8, z, 1.5));
  // Stone underfoot is for towns that have grown into it; before that a square is trodden earth.
  return { name, mirror: m, young, dirt: !!spec.dirt || (port.built ?? size) < 3, square: sq, squares, streets, buildings, lanterns, trees, well, stocks, carts, chats, beats, lines, banners };
}

/** Villages and missions keep an open commons; this fills in the same fields. */
export function planCommons(port, buildings, rural) {
  const r = new RNG(port.id, 'commons'), hit = (x, z, p) => buildings.some((b) => Math.abs(x - b.x) < b.w / 2 + p && Math.abs(z - b.z) < b.d / 2 + p), ring = (n, R, p, f = 0) => { const o = []; for (let i = 0; i < n; i++) { const a = f + (i / n) * Math.PI * 2 + r.float(-0.25, 0.25), d = R * r.float(0.8, 1.15), x = Math.cos(a) * d, z = Math.sin(a) * d * 0.9 + 4; if (!hit(x, z, p) && !(Math.abs(x) < 5 && z > 10)) o.push([x, z]); } return o; };
  const [w] = ring(1, 11, 2, 1), beats = Array.from({ length: 5 }, (_, i) => { const a = i / 5 * Math.PI * 2, q = (e, d) => ({ x: Math.cos(a + e) * d, z: Math.sin(a + e) * d }); return { ...q(0, 26), patrol: [q(0, 26), q(0.8, 26), q(-0.4, 32)] }; });
  return { name: 'commons', dirt: true, square: rect(0, 4, 40, 34), squares: [], streets: [{ x0: 0, z0: 43, x1: 0, z1: 6, w: rural === 'mission' ? 5 : 4 }], buildings, lanterns: ring(6, 20, 1).map(([x, z]) => ({ x, z })), trees: ring(4, 21, 3, 0.5).map(([x, z]) => ({ x, z, bed: rural === 'mission' })), well: rural === 'mission' ? { x: w?.[0] ?? -8, z: w?.[1] ?? 14 } : null, stocks: null, carts: ring(1, 18, 2, 2).map(([x, z]) => [x, z, r.float(0, 6)]), chats: ring(7, 14, 1.2).concat([[6.5, 40]]), beats, lines: [], banners: [[-5.4, 36], [5.4, 36]] };
}
