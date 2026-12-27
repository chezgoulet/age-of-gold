// What a port is known by from the sea: a breakwater and its beacon, houses on
// stilts, salt pans, a windmill, a wreck, a watchtower. Planned with the town so
// that trees, ships and people keep clear of it.
import { TransformNode } from '@babylonjs/core';
import { RNG } from '../core/rng.js';
import { Kit } from './architecture.js';
import { coastDistance } from './terrain.js';

const MARKS = {
  mole: 'havana cartagena san_juan vera_cruz port_royale martinique barbados santo_domingo puerto_bello campeche',
  stilts: 'orinoco_village darien_village maracaibo mosquito_village gibraltar villa_hermosa',
  salt: 'yucatan_village eleuthera curacao st_martin cumana margarita',
  mill: 'barbados antigua nevis guadeloupe curacao st_kitts santo_domingo trinidad',
  wreck: 'bermuda grand_bahama florida_keys nassau nassau_haven tortuga ile_a_vache roatan_haven pearl_village santa_catalina',
  tower: 'santa_marta coro puerto_cabello santiago rio_de_la_hacha st_augustine port_de_paix petit_goave caracas nombre_de_dios montserrat st_eustatius havana martinique',
};
export const marksOf = (id) => Object.keys(MARKS).filter((k) => MARKS[k].split(' ').includes(id));
/** Sugar comes to a settled place that has grown most of the way, and its windmill and cane fields with it. */
export const sugarAt = (port) => { const size = port.size || 2, built = port.built ?? size; return ['port', undefined].includes(port.type) && built >= Math.min(size, 2) && built >= size * 0.7; };

/** Choose the ground for each landmark. Adds what must be walked round, planted round and sailed round to the layout. */
export function planShore(layout) {
  const t = layout.terra, r = new RNG(layout.portId, 'shore'), H = layout.heightAt, out = [], P = layout.plateau, R = layout.islandRadius;
  layout.clear = [];
  const free = (x, z, pad) => !layout.buildings.some((b) => Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad) && !layout.clear.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + pad);
  const rough = (x, z, e) => { let lo = 1e9, hi = -1e9; for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { const y = H(x + i * e, z + j * e); lo = Math.min(lo, y); hi = Math.max(hi, y); } return { lo, hi, d: hi - lo }; };
  const seek = (ok, score, n = 500) => { let best = null, bs = -1e9; for (let i = 0; i < n; i++) { const a = r.float(0, 6.283), d = r.float(P * 0.9, R * 1.02), x = Math.cos(a) * d, z = Math.sin(a) * d; if (!ok(x, z)) continue; const s = score(x, z); if (s > bs) { bs = s; best = { x, z }; } } return best; };
  const bank = (S, z) => { let x = 20; while (x < R * 1.1 && coastDistance(t, S * x, z) < 3) x += 1; return x; };
  const S = r.next() < 0.5 ? -1 : 1;
  for (const kind of marksOf(layout.portId)) {
    if (kind === 'mill' && layout.sugar === false) continue; if (kind === 'mole' && (layout.bare || (layout.stage || 'grown') !== 'grown')) continue; if (kind === 'tower' && layout.bare) continue; // nobody there to build it
    if (kind === 'mole') {
      const z0 = 100, x0 = bank(S, z0), pts = [];
      for (let i = 0; i <= 9; i++) { const u = i / 9; pts.push({ x: S * (x0 + 3 - (x0 - 45) * u * u), z: z0 + 62 * Math.sin(u * 1.35) }); }
      for (const p of pts.slice(1)) t.stacks.push({ x: p.x, z: p.z, r: 3.4 });
      out.push({ kind, pts });
    } else if (kind === 'stilts') {
      const huts = [];
      for (const s of [S, -S]) for (let i = 0; i < 4; i++) { const z = 67 + i * 11.5 + r.float(-1, 1), b = bank(s, z), x = s * Math.max(22, b - 11 - (i % 2) * 2.5); if (b < R) huts.push({ x, z, yaw: r.int(0, 3), w: r.float(4.6, 6), shore: s * (b + 1.5) }); }
      out.push({ kind, huts });
    } else if (kind === 'salt') {
      const c = seek((x, z) => { const s = coastDistance(t, x, z); return s > 30 && s < 95 && free(x, z, 24) && rough(x, z, 16).d < 3.4; }, (x, z) => -rough(x, z, 16).d * 8 + z * 0.02);
      if (c) { out.push({ kind, ...c, y: rough(c.x, c.z, 16).hi }); layout.clear.push({ ...c, r: 25 }); }
    } else if (kind === 'mill') {
      const c = seek((x, z) => coastDistance(t, x, z) > 34 && Math.hypot(x, z) < P * 1.7 && z < 60 && free(x, z, 9) && rough(x, z, 4).d < 3.2, (x, z) => H(x, z));
      if (c) { out.push({ kind, ...c, y: rough(c.x, c.z, 3).lo }); layout.clear.push({ ...c, r: 19 }); layout.obstacles.push({ x: c.x, z: c.z, w: 7.4, d: 7.4 }); }
    } else if (kind === 'tower') {
      const c = seek((x, z) => { const s = coastDistance(t, x, z); return s > 12 && s < 46 && z > 10 && free(x, z, 8) && rough(x, z, 4).d < 3.5; }, (x, z) => H(x, z) * 2 + z * 0.08);
      if (c) { out.push({ kind, ...c, y: rough(c.x, c.z, 3).lo }); layout.clear.push({ ...c, r: 10 }); layout.obstacles.push({ x: c.x, z: c.z, w: 9.4, d: 9.4, climb: true }); }
    } else if (kind === 'wreck') {
      const z = r.float(82, 98), x = S * (bank(S, z) - 2); out.push({ kind, x, z, lean: S }); layout.clear.push({ x, z, r: 9 });
    }
  }
  return out;
}

/** Height of a made surface under foot (mole, stilt deck, plank way, salt pan), or null. */
/** A watchtower's stair winds once round the outside: a rises from a0 through TURN to a landing, then in through the parapet. */
const TURN = 4.4, LANDING = 0.5, TOP = 9.65, STEPS = 48, RIM = 4.75;
const stairFoot = (f) => Math.atan2(f.z, f.x) + 1.15;
function towerDeck(f, x, z) {
  const dx = x - f.x, dz = z - f.z, r = Math.hypot(dx, dz); if (r > RIM) return null;
  const turn = (((Math.atan2(dz, dx) - stairFoot(f)) % 6.28319) + 6.28319) % 6.28319, top = f.y + TOP, WALL = top + 1, door = Math.abs(turn - TURN - LANDING / 2) < 0.2;
  if (r < 0.75) return WALL; if (r < 2.4 || (r < 3.7 && door)) return top;
  if (turn > TURN + LANDING) return r < 3.7 ? WALL : null;
  return r < 3.6 || r > 4.5 ? WALL : f.y + TOP * Math.min(1, Math.ceil(turn / TURN * STEPS) / STEPS);
}
/** Whether a point stands on top of a watchtower. */
export const onTower = (layout, x, z) => (layout.shore || []).some((f) => f.kind === 'tower' && Math.hypot(x - f.x, z - f.z) < 2.6);
/** Stairs and parapets: nobody steps more than half a metre up or down beside a tower, or through its wall. */
export function stairBlocks(layout, from, to, heightAt) {
  if (!(layout.shore || []).some((f) => f.kind === 'tower' && Math.hypot(to.x - f.x, to.z - f.z) < RIM + 1)) return false;
  return Math.abs(heightAt(to.x, to.z) - heightAt(from.x, from.z)) > 0.55;
}
/** Round things on the shore that must be walked about: the hull of a wreck. */
export const shoreBlocks = (layout) => (layout.shore || []).filter((f) => f.kind === 'wreck').flatMap((f) => Array.from({ length: 15 }, (_, i) => { const u = (i - 7) * 1.32; return { x: f.x, z: f.z + u, r: hullBeam(u) + 0.25 }; }));
const HULL = 19, hullBeam = (u) => 3.1 * Math.pow(Math.max(0.03, 1 - Math.pow(Math.abs(u / (HULL / 2)), 2.4)), 0.7);

export function shoreDeck(layout, x, z) {
  for (const f of layout.shore || []) {
    if (f.kind === 'salt') { if (Math.abs(x - f.x) < 17.6 && Math.abs(z - f.z) < 13.9) return f.y + 0.12; }
    else if (f.kind === 'mole') {
      const e = f.pts[f.pts.length - 1]; if (Math.hypot(x - e.x, z - e.z) < 4.4) return 2.46;
      for (let i = 1; i < f.pts.length; i++) { const a = f.pts[i - 1], b = f.pts[i], dx = b.x - a.x, dz = b.z - a.z, u = ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz); if (u >= -0.05 && u <= 1.05 && Math.hypot(x - a.x - dx * u, z - a.z - dz * u) < 2.2) return 2.17; }
    } else if (f.kind === 'tower') { const y = towerDeck(f, x, z); if (y != null) return y; }
    else if (f.kind === 'stilts') for (let n = 0; n < f.huts.length; n++) {
      const h = f.huts[n], side = h.yaw % 2, W = h.w / 2 + 0.6, D = h.w * 0.41 + 0.6; if (Math.abs(x - h.x) < (side ? D : W) && Math.abs(z - h.z) < (side ? W : D)) return 1.82;
      if (n % 2 === 0) { if (Math.abs(z - h.z) < 0.6 && (x - h.x) * (x - h.shore) < 0) return 1.8; }
      else { const p = f.huts[n - 1], u = (z - p.z) / (h.z - p.z); if (u > 0 && u < 1 && Math.abs(x - p.x - (h.x - p.x) * u) < 0.6) return 1.8; }
    }
  }
  return null;
}
/**
 * Who works at a landmark, and where: each hand has a few posts he moves between in
 * a straight line, the first of them his way home. awake keeps him out after dark.
 */
export function shoreHands(layout) {
  const out = [], face = (x, z, X, Z) => Math.atan2(X - x, Z - z), H = (x, z) => layout.heightAt(x, z);
  for (const f of layout.shore || []) {
    if (f.kind === 'mole') {
      const e = f.pts.at(-1), a = f.pts.at(-2), l = Math.hypot(a.x - e.x, a.z - e.z), ux = (a.x - e.x) / l, uz = (a.z - e.z) / l, at = (u, s) => ({ x: e.x + ux * u - uz * s, z: e.z + uz * u + ux * s }), sea = (p) => face(p.x, p.z, p.x * 0.6, p.z + 200);
      const p = [at(3.4, 0), at(3.5, 1.7), at(5.4, -1.5), at(7, 1.4)];
      out.push({ kind: 'mole', role: 'keeper', awake: true, posts: [{ ...p[0], yaw: Math.atan2(-ux, -uz), state: 'interact' }, { ...p[1], yaw: sea(p[1]), state: 'armsFolded', night: 'workLantern' }, { ...p[2], yaw: sea(p[2]), state: 'idle', night: 'workLantern' }, { ...p[3], yaw: sea(p[3]), state: 'workFix', night: 'armsFolded' }] });
    } else if (f.kind === 'salt') for (let n = 0; n < 3; n++) {
      const cx = f.x + (n - 1) * 11.5, home = { x: f.x + 22, z: f.z + (n - 1) * 2, yaw: 1.57, state: 'idle' };
      out.push({ kind: 'salt', role: 'salter', female: n === 1, posts: [home, ...[[-3, -9], [2.8, 0.6], [-1.5, 8.5], [3.6, 9.6]].map(([x, z], i) => ({ x: cx + x, z: f.z + z, yaw: (i * 2.1 + n) % 6.28, state: ['idle', 'workLantern', 'idle', 'talk'][(i + n) % 4] }))] });
    } else if (f.kind === 'mill') {
      const q = Math.round(Math.atan2(f.x, f.z + 60) / (Math.PI / 2)) * Math.PI / 2, c = Math.cos(q), s = Math.sin(q), at = (x, z) => ({ x: f.x + x * c + z * s, z: f.z - x * s + z * c });
      for (const n of [0, 1]) { const S = n ? -1 : 1; out.push({ kind: 'mill', role: 'miller', posts: [{ ...at(S * 0.6, 4.6), yaw: q + Math.PI, state: 'interact', unload: true }, { ...at(S * 6.5, 6.4), yaw: q + S * 1.57, state: 'workFix', load: true }, { ...at(S * 4.4, 8.2), yaw: q + (n ? 1.2 : -1.2), state: n ? 'armsFolded' : 'talk' }].filter((p) => Math.abs(H(p.x, p.z) - H(f.x, f.z)) < 3) }); }
    } else if (f.kind === 'tower') {
      const a = Math.atan2(f.x, f.z), at = (d, r) => ({ x: f.x + Math.sin(a + d) * r, z: f.z + Math.cos(a + d) * r }), p = [at(0, 6.0), at(0.5, 6.4), at(-0.45, 6.6)];
      out.push({ kind: 'tower', role: 'lookout', awake: true, posts: p.map((q, i) => ({ ...q, yaw: i ? a : a + Math.PI, state: i === 1 ? 'armsFolded' : 'idle', night: i ? 'workLantern' : 'idle' })) });
      out.push({ kind: 'tower', role: 'lookout', awake: true, posts: [at(-0.5, 1.75), at(-1.5, 1.8), at(-1.0, 1.7)].map((q, i) => ({ ...q, yaw: a - [0.4, 1.4, 0.9][i], state: i === 1 ? 'railLean' : 'armsFolded', night: 'workLantern' })) });
    } else if (f.kind === 'stilts') f.huts.forEach((h, n) => {
      if (n % 2) return; const s = Math.sign(h.shore - h.x), near = h.x + s * (h.w * (h.yaw % 2 ? 0.41 : 0.5) + 0.35);
      out.push({ kind: 'stilts', role: 'fisher', female: n % 4 === 2, posts: [{ x: near, z: h.z, yaw: -s * 1.57, state: 'interact' }, { x: near + s * 1.6, z: h.z, yaw: 0, state: 'armsFolded' }, { x: h.shore + s * 2.5, z: h.z, yaw: -s * 1.57, state: 'workFix' }, { x: h.shore + s * 4.2, z: h.z, yaw: s * 1.2, state: 'idle' }] });
    });
  }
  return out;
}
/** Where a captain stands to deal with a landmark. */
export function shoreSpot(f) {
  if (f.kind === 'mole') { const e = f.pts[f.pts.length - 1]; return { x: e.x, z: e.z, r: 5 }; }
  if (f.kind === 'stilts') return { x: f.huts[0].x, z: f.huts[0].z, r: 6 };
  return { x: f.x, z: f.z, r: { wreck: 11, salt: 19, mill: 8, tower: 9 }[f.kind] };
}

const OLD = [1.05, 0.97, 0.86], GREY = [1.15, 1.12, 1.05], STONE = [0.86, 0.82, 0.74], WET = [0.42, 0.42, 0.36], SALT = [0.92, 0.92, 0.94];

function mole(k, f, detail) {
  const r = new RNG('mole', String(f.pts.length));
  for (let i = 1; i < f.pts.length; i++) {
    const a = f.pts[i - 1], b = f.pts[i], n = 4;
    for (let j = 0; j < n; j++) {
      const u = (j + 0.5) / n, x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u, dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, h = l / n * 0.56, W = 2.5;
      const C = (s, t) => [x + ux * h * t - uz * W * s, z + uz * h * t + ux * W * s], up = 2.15 + r.float(-0.05, 0.05), q = [C(-1, -1), C(1, -1), C(1, 1), C(-1, 1)];
      k.poly('setts', q.map(([X, Z]) => [X, up, Z]), [0, 1, 0], [0.95, 0.92, 0.85]);
      for (const s of [-1, 1]) { const e = [C(s, -1), C(s, 1)], o = [C(s * 1.5, -1), C(s * 1.5, 1)]; k.poly('rubble', [[e[0][0], up, e[0][1]], [e[1][0], up, e[1][1]], [o[1][0], 0.55, o[1][1]], [o[0][0], 0.55, o[0][1]]], [-uz * s, 0.4, ux * s], STONE); const d = [C(s * 2, -1), C(s * 2, 1)]; k.poly('mossrock', [[o[0][0], 0.55, o[0][1]], [o[1][0], 0.55, o[1][1]], [d[1][0], -3, d[1][1]], [d[0][0], -3, d[0][1]]], [-uz * s, 0.4, ux * s], WET); }
      if (detail) for (const s of [-1, 1]) for (let q = 0; q < 3; q++) { const [X, Z] = C(s * r.float(1.45, 2.3), r.float(-1.2, 1.2)), R = r.float(0.45, 1.25), n = r.int(5, 7); k.cyl('mossrock', X, -1.4, Z, R * 1.3, R * r.float(0.35, 0.75), 1.5 + r.float(0, 0.9), n, [0.66, 0.63, 0.56]); }
    }
  }
  const e = f.pts[f.pts.length - 1];
  k.cyl('rubble', e.x, -4, e.z, 6.2, 4.6, 6.2, 18, STONE); k.cyl('coral', e.x, 2.2, e.z, 4.75, 4.75, 0.28, 18, STONE); k.cyl('coral', e.x, 2.3, e.z, 2.3, 1.75, 7.4, 14, [1, 0.97, 0.9]); k.cyl('coral', e.x, 9.7, e.z, 2.35, 2.35, 0.35, 14, STONE);
  for (let i = 0; i < 8; i++) { const a = i * 0.7854; k.cyl('timber', e.x + Math.cos(a) * 1.35, 10, e.z + Math.sin(a) * 1.35, 0.09, 0.09, 1.7, 5, OLD); }
  k.cyl('iron', e.x, 10.05, e.z, 0.35, 0.8, 0.8, 10); k.cyl('slate', e.x, 11.65, e.z, 1.9, 0.08, 1.5, 12, [0.9, 0.9, 0.9]);
  return { x: e.x, y: 11.1, z: e.z };
}

function stilts(k, f) {
  f.huts.forEach((h, n) => {
    k.place(h.x, 0, h.z, h.yaw); const W = h.w, D = h.w * 0.82, y = 1.75, T = 2.1;
    for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) k.cyl('timber', x * W / 2, -5, z * D / 2, 0.13, 0.11, 6.8 + (Math.abs(x) && Math.abs(z) ? T : 0), 6, OLD);
    k.box('planks', 0, y, 0, W + 1.5, 0.12, D + 1.5, GREY);
    for (const z of [-1, 1]) k.beam('timber', [-W / 2 - 0.6, y - 0.12, z * D / 2], [W / 2 + 0.6, y - 0.12, z * D / 2], 0.16, OLD);
    // Half walled with cane, open to the breeze; hammocks inside.
    k.box('thatch', 0, y + T * 0.45, -D / 2, W, T * 0.9, 0.08, [0.95, 0.85, 0.66]); k.box('thatch', -W / 2, y + T * 0.45, 0, 0.08, T * 0.9, D, [0.95, 0.85, 0.66]); k.box('thatch', W / 2, y + 0.45, 0, 0.08, 0.8, D, [0.9, 0.8, 0.62]);
    for (const x of [-0.25, 0.25]) for (let i = 0; i < 5; i++) { const g = (q) => [x * W + q * 0.01, y + 1.45 - 0.75 * Math.sin(q * Math.PI / 5), -D / 2 + 0.1 + (D - 0.2) * q / 5]; k.beam('cloth', g(i), g(i + 1), i === 0 || i === 4 ? 0.12 : 0.42, [1.0, 0.72, 0.5]); }
    const e = W / 2 + 0.75, d = D / 2 + 0.7, b = y + T - 0.25, t = y + T + 1.9, g = W * 0.2; // hipped thatch, ragged at the eave
    for (const s of [-1, 1]) { k.poly('thatch', [[-e, b, s * d], [e, b, s * d], [g, t, 0], [-g, t, 0]], [0, 0.6, s]); k.poly('thatch', [[s * e, b, -d], [s * e, b, d], [s * g, t, 0]], [s, 0.6, 0]); k.poly('thatch', [[-e, b, s * d], [e, b, s * d], [e, b - 0.28, s * d], [-e, b - 0.28, s * d]], [0, 0, s], [0.7, 0.64, 0.5]); k.poly('thatch', [[s * e, b, -d], [s * e, b, d], [s * e, b - 0.28, d], [s * e, b - 0.28, -d]], [s, 0, 0], [0.7, 0.64, 0.5]); }
    k.place(0, 0, 0); // a plank way to the bank, and a ladder down to the water
    const s = Math.sign(h.shore - h.x), from = h.x + s * (W / 2 + 0.4);
    if (n % 2 === 0) { const L = Math.abs(h.shore - from), m = Math.ceil(L / 2.4); k.box('planks', (from + h.shore) / 2, y - 0.02, h.z, L, 0.1, 1.15, GREY); for (let i = 0; i <= m; i++) for (const q of [-0.5, 0.5]) k.cyl('timber', from + s * L * i / m, -3.5, h.z + q, 0.08, 0.07, 5.2 + (i % 2 ? 0.8 : 0), 5, OLD); }
    else { const p = f.huts[n - 1]; k.beam('planks', [h.x, y, h.z], [p.x, y, p.z], 0.7, GREY); }
    const fx = h.x - s * (W / 2 + 0.9); for (const q of [-0.25, 0.25]) k.beam('timber', [fx, y + 0.1, h.z + q], [fx - s * 0.7, -1.4, h.z + q], 0.07, OLD); for (let i = 0; i < 6; i++) k.beam('timber', [fx - s * 0.12 * i, y - 0.25 - i * 0.42, h.z - 0.25], [fx - s * 0.12 * i, y - 0.25 - i * 0.42, h.z + 0.25], 0.05, OLD);
  });
}

function salt(k, f, H) {
  const r = new RNG('salt', String(Math.round(f.x))), y = f.y + 0.12, w = 11.5, d = 9;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const x = f.x + i * w, z = f.z + j * d, stage = (i + 1 + (j + 1) * 2) % 4; // brine, blush, crust, raked
    k.box('plaster', x, y - 1.6, z, w, 3.2, d, [[0.74, 0.74, 0.74], [0.66, 0.36, 0.33], [0.34, 0.46, 0.45], [0.6, 0.56, 0.5]][stage]);
    if (stage === 0 || stage === 3) for (let q = 0; q < 4; q++) { const R = r.float(0.6, 1.25), hx = x + r.float(-3.6, 3.6), hz = z + r.float(-2.6, 2.6); k.cyl('plaster', hx, y - 0.05, hz, R, R * 0.12, R * 0.95, 10, SALT); }
  }
  for (let i = -1; i <= 2; i++) k.box('mossrock', f.x + (i - 0.5) * w, y - 1.45, f.z, 0.62, 3.5, d * 3 + 0.6, [0.95, 0.88, 0.76]);
  for (let j = -1; j <= 2; j++) k.box('mossrock', f.x, y - 1.46, f.z + (j - 0.5) * d, w * 3 + 0.6, 3.5, 0.62, [0.95, 0.88, 0.76]);
  const sx = f.x + w * 1.5 + 3.4, sy = H(sx, f.z); for (let q = 0; q < 3; q++) k.cyl('plaster', sx + (q - 1) * 0.4, sy - 0.3, f.z + (q - 1) * 4, 2.1, 0.2, 2.3, 14, SALT); // the great heaps wait for a ship
}

function mill(k, f, scene, parent, id, detail) {
  const y = f.y - 0.4, H = 9.4; k.cyl('rubble', f.x, y, f.z, 3.5, 2.45, H, 18, [0.95, 0.92, 0.86]); k.cyl('ashlar', f.x, y + H, f.z, 2.75, 2.75, 0.3, 18, STONE); k.cyl('thatch', f.x, y + H + 0.3, f.z, 2.8, 0.1, 2.7, 16, [0.85, 0.78, 0.62]);
  const a = Math.atan2(f.x, f.z + 60), q = Math.round(a / (Math.PI / 2)); k.place(f.x, 0, f.z, q); // faces the wind off the sea
  k.box('ashlar', 0, y + 1.5, 3.05, 1.9, 3.1, 1.1, STONE); k.box('timber', 0, y + 1.35, 3.62, 1.3, 2.6, 0.06, [0.5, 0.42, 0.34]); k.box('timber', 0, y + 5.4, 2.85, 0.8, 1.0, 0.2, [0.3, 0.26, 0.22]);
  k.beam('timber', [0, y + H + 0.9, -1.5], [0, y + H + 0.9, 4.0], 0.42, OLD); k.place(0, 0, 0);
  const hub = new TransformNode(`mill_${id}`, scene); hub.parent = parent; const c = Math.cos(q * Math.PI / 2), s = Math.sin(q * Math.PI / 2); hub.position.set(f.x + s * 3.9, y + H + 0.9, f.z + c * 3.9); hub.rotation.y = q * Math.PI / 2;
  const v = new Kit(), L = 7.6; // four lattice arms, each with its cloth half reefed
  for (let i = 0; i < 4; i++) {
    const A = i * Math.PI / 2, C = Math.cos(A), Q = Math.sin(A), p = (u, w, z = 0) => [C * u - Q * w, Q * u + C * w, z];
    v.beam('timber', p(0, 0), p(L, 0), 0.2, OLD); if (detail) { for (let b = 0; b <= 9; b++) v.beam('timber', p(1.6 + b * 0.66, 0), p(1.6 + b * 0.66, 1.5, 0.12), 0.06, OLD); v.beam('timber', p(1.6, 1.5, 0.12), p(L, 1.5, 0.12), 0.06, OLD); v.beam('timber', p(1.6, 0.75, 0.06), p(L, 0.75, 0.06), 0.05, OLD); }
    const cloth = [p(2.2, 0.1, 0.1), p(L - 0.1, 0.1, 0.1), p(L - 0.1, 1.45, 0.2), p(2.2, 1.45, 0.2)]; v.poly('cloth', cloth, [0, 0, 1], [0.62, 0.57, 0.47]); v.poly('cloth', cloth.map(([X, Y, Z]) => [X, Y, Z - 0.02]), [0, 0, -1], [0.56, 0.51, 0.42]);
  }
  v.build(scene, hub, `millsail_${id}`); hub.metadata = { noMerge: true }; for (const m of hub.getChildMeshes()) m.metadata = { ...(m.metadata || {}), noMerge: true };
  return hub;
}

function tower(k, f) {
  const y = f.y - 0.5; k.cyl('rubble', f.x, y, f.z, 3.4, 2.85, 9.2, 18, [0.95, 0.91, 0.84]); k.cyl('ashlar', f.x, y + 9.15, f.z, 2.8, 3.35, 0.55, 18, STONE); k.cyl('rubble', f.x, y + 9.7, f.z, 3.35, 3.35, 0.45, 18, [0.95, 0.91, 0.84]);
  const foot = stairFoot(f), door = foot + TURN + LANDING / 2;
  // The stair: solid masonry, a tread to each step and a kerb to keep a boot from the edge.
  const at = (a, r, h) => [f.x + Math.cos(a) * r, h, f.z + Math.sin(a) * r], base = f.y - 1.5;
  const wedge = (a, b, h, tint) => {
    const m = (a + b) / 2, out = [Math.cos(m), 0, Math.sin(m)], K = 0.85, w = [0.95, 0.91, 0.84];
    k.poly('setts', [at(a, 2.7, h), at(a, 4.62, h), at(b, 4.62, h), at(b, 2.7, h)], [0, 1, 0], tint);
    k.poly('rubble', [at(a, 4.88, base), at(b, 4.88, base), at(b, 4.88, h + K), at(a, 4.88, h + K)], out, w);
    k.poly('rubble', [at(a, 4.6, h), at(b, 4.6, h), at(b, 4.6, h + K), at(a, 4.6, h + K)], out.map((v) => -v), w);
    k.poly('ashlar', [at(a, 4.56, h + K), at(a, 4.94, h + K), at(b, 4.94, h + K), at(b, 4.56, h + K)], [0, 1, 0], STONE);
    return m;
  };
  for (let i = 0; i < STEPS; i++) {
    const a = foot + i / STEPS * TURN, b = foot + (i + 1) / STEPS * TURN, h = f.y + (i + 1) / STEPS * TOP; wedge(a, b, h, [0.95, 0.9, 0.82]); const back = [Math.sin(a), 0, -Math.cos(a)], lo = h - TOP / STEPS;
    k.poly('ashlar', [at(a, 2.7, lo), at(a, 4.62, lo), at(a, 4.62, h), at(a, 2.7, h)], back, STONE); k.poly('ashlar', [at(a, 4.6, lo), at(a, 4.88, lo), at(a, 4.88, h + 0.85), at(a, 4.6, h + 0.85)], back, STONE);
  }
  for (let i = 0; i < 4; i++) wedge(foot + TURN + i / 4 * LANDING, foot + TURN + (i + 1) / 4 * LANDING, f.y + TOP, [0.95, 0.9, 0.82]);
  const end = foot + TURN + LANDING, over = [-Math.sin(end), 0, Math.cos(end)]; k.poly('rubble', [at(end, 2.7, base), at(end, 4.88, base), at(end, 4.88, f.y + TOP), at(end, 2.7, f.y + TOP)], over, [0.95, 0.91, 0.84]);
  k.beam('ashlar', at(end - 0.03, 2.9, f.y + TOP + 0.42), at(end - 0.03, 4.8, f.y + TOP + 0.42), 0.84 / 2 + 0.42, STONE);
  for (let i = 0; i < 9; i++) { const a = door + (i + 0.5) * 0.698; k.cyl('rubble', f.x + Math.cos(a) * 2.95, y + 10.1, f.z + Math.sin(a) * 2.95, 0.5, 0.46, 0.85, 6, [0.95, 0.91, 0.84]); }
  // Loopholes: a stone surround with the dark behind it, clear of the stair and seen above it.
  for (const [turn, h] of [[5.6, 2.6], [5.75, 6.4], [0.7, 5.2], [2.0, 7.6]]) {
    const a = stairFoot(f) + turn, R = 3.4 - 0.55 * (h + 0.5) / 9.2, o = [Math.cos(a), 0, Math.sin(a)], on = (u, v, r) => [f.x + o[0] * r - o[2] * u, f.y + h + v, f.z + o[2] * r + o[0] * u];
    k.poly('timber', [on(-0.17, -0.5, R + 0.04), on(0.17, -0.5, R + 0.04), on(0.17, 0.5, R + 0.04), on(-0.17, 0.5, R + 0.04)], o, [0.03, 0.03, 0.03]);
    for (const s of [-1, 1]) k.beam('ashlar', on(s * 0.29, -0.62, R - 0.02), on(s * 0.29, 0.62, R - 0.02), 0.25, STONE);
    for (const v of [-0.62, 0.62]) k.beam('ashlar', on(-0.44, v, R + (v < 0 ? 0.04 : 0)), on(0.44, v, R + (v < 0 ? 0.04 : 0)), 0.25, STONE);
  }
  k.cyl('iron', f.x, y + 10.1, f.z, 0.16, 0.16, 1.5, 6); k.cyl('iron', f.x, y + 11.5, f.z, 0.3, 0.62, 0.55, 8); return { x: f.x, y: y + 12.2, z: f.z }; // cresset, lit when a sail is seen
}

function wreck(k, f, H) {
  const L = HULL, T = f.lean * 0.34, by = Math.min(0.9, H(f.x, f.z)) - 1.3, P = (u, w, h) => { const X = w * Math.cos(T) - h * Math.sin(T), Y = w * Math.sin(T) + h * Math.cos(T); return [f.x + X, by + Y, f.z + u]; };
  const beam = hullBeam, sheer = (u) => 3.6 + 1.5 * Math.pow(u / (L / 2), 2), W = [1.5, 1.42, 1.3];
  for (let i = 0; i < 10; i++) k.beam('timber', P(-L / 2 + i * L / 10, 0, 0.2), P(-L / 2 + (i + 1) * L / 10, 0, 0.2), 0.5, W);
  for (let i = 1; i < 17; i++) { // ribs, more broken towards the stern
    const u = -L / 2 + i * L / 17, B = beam(u); for (const s of [-1, 1]) { const top = sheer(u) * (s === Math.sign(f.lean) ? 0.96 : [1, 0.55, 0.85, 0.35, 0.7][i % 5]); let q = P(u, 0, 0.2); for (let j = 1; j <= 5; j++) { const h = top * j / 5, w = B * Math.pow(Math.min(1, h / 2.2 + 0.12), 0.5), n = P(u, s * w, h); k.beam('timber', q, n, 0.24, W); q = n; } }
  }
  for (const s of [-1, 1]) for (let j = 0; j < 9; j++) { if ((j * 7 + (s > 0 ? 3 : 0)) % 4 === 0) continue; const h = 0.5 + j * 0.36, a = 1 + (j * 5) % 4, b = 16 - (j * 3 + (s > 0 ? 2 : 5)) % 8; for (let i = a; i < b; i++) { const v = (n) => { const u = -L / 2 + n * L / 17; return P(u, s * (beam(u) * Math.pow(Math.min(1, h / 2.2 + 0.12), 0.5) + 0.14), h); }; k.beam('timber', v(i), v(i + 1), 0.3, [1.7, 1.6, 1.45]); } }
  k.beam('timber', P(-1, 0, 0.6), P(-2.2, 0.5, 6.4), 0.5, W); k.beam('timber', P(-2.2, 0.5, 6.4), P(2.4, 3.9, 2.2), 0.4, W); k.beam('timber', P(L / 2 - 0.9, 0, 0.2), P(L / 2 - 0.1, 0, 3), 0.45, W); k.beam('timber', P(L / 2 - 0.1, 0, 3), P(L / 2 + 0.9, 0, 5), 0.42, W); for (const s of [-1, 1]) k.beam('timber', P(L / 2 - 0.1, 0, 3.4), P(L / 2 - 2.4, s * beam(L / 2 - 2.4) * 0.9, 3.1), 0.28, W);
}

/** Build what planShore chose. fires are where the night lamps burn. */
export function buildShore(scene, layout, parent, { detail = 2 } = {}) {
  const k = new Kit().place(0, 0, 0), fires = [], hubs = [], H = layout.heightAt;
  for (const f of layout.shore || []) {
    if (f.kind === 'mole') fires.push(mole(k, f, detail)); else if (f.kind === 'stilts') stilts(k, f); else if (f.kind === 'salt') salt(k, f, H);
    else if (f.kind === 'mill') hubs.push(mill(k, f, scene, parent, layout.portId, detail)); else if (f.kind === 'tower') fires.push(tower(k, f)); else if (f.kind === 'wreck') wreck(k, f, H);
  }
  const meshes = k.build(scene, parent, `shore_${layout.portId}`);
  return { meshes, fires, update(dt, wind = 8) { for (const h of hubs) h.rotation.z += dt * Math.min(1.5, 0.15 + wind * 0.06); } };
}
