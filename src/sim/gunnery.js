// Shot in flight. Every ball leaves its own port, falls, slows in the air and
// either meets a moving hull or goes into the sea. Pure logic: the renderer
// only draws where the balls are.
import { SHIP } from './config.js';

// Muzzle speed is slower than life so that a captain can see, and dodge, the fall of shot.
export const BALLISTICS = { round: { v: 125, drag: 0.0011 }, chain: { v: 105, drag: 0.0022 }, grape: { v: 115, drag: 0.0055 } };
export const TRAVERSE = 0.8, MAX_ELEVATION = 0.3, STEADY = 1.6;
const G = SHIP.gravity, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Height and time of a ball when it has gone `d` metres; null if it is in the sea before that. */
export function carry(type, elev, y0, d) {
  const b = BALLISTICS[type] || BALLISTICS.round, h = 1 / 40; let vx = Math.cos(elev) * b.v, vy = Math.sin(elev) * b.v, x = 0, y = y0, t = 0;
  while (x < d && t < 7) { const v = Math.hypot(vx, vy); vx -= b.drag * v * vx * h; vy -= (G + b.drag * v * vy) * h; x += vx * h; y += vy * h; t += h; if (y < -30) return null; }
  return x >= d ? { y, t, v: Math.hypot(vx, vy) } : null;
}
/** The elevation that puts a ball at height `y` at `d` metres. */
export function elevationFor(type, y0, d, y = 1.5) {
  let lo = -0.25, hi = MAX_ELEVATION;
  for (let i = 0; i < 13; i++) { const m = (lo + hi) / 2, c = carry(type, m, y0, d); if (c && c.y > y) hi = m; else lo = m; }
  return (lo + hi) / 2;
}
/** Which side a foe lies on (1 starboard, -1 port), and whether that battery can be trained on it. */
export function battery(me, foe) {
  const rel = wrap(Math.atan2(foe.x - me.x, foe.z - me.z) - me.heading), side = rel >= 0 ? 1 : -1;
  return { rel, side, bears: Math.abs(Math.abs(rel) - Math.PI / 2) <= TRAVERSE };
}
/** Where a hull is struck: along her length, and how high a gunner should aim. */
export const hullOf = (cls = {}) => { const length = cls.length || 24, beam = cls.beam || length * 0.25; return { half: length * 0.47, beam: beam * 0.5, deck: 1.6 + length * 0.07, rig: length * 0.85 }; };
export const aimHeight = (type, hull, high = 0) => clamp((type === 'chain' ? hull.rig * 0.4 : type === 'grape' ? hull.deck * 0.85 : hull.deck * 0.5) + high, 0.2, hull.rig * 0.7);

/**
 * Lay a gun: the yaw and elevation that carry a ball from `from` to `foe`.
 * `lead` is how much of the enemy's movement the gunner allows for (1 = all).
 */
export function lay(from, foe, type, { lead = 1, high = 0, own = { x: 0, z: 0 }, y0 = 2, hull = hullOf() } = {}) {
  const vx = Math.sin(foe.heading) * (foe.way || 0) * lead - own.x, vz = Math.cos(foe.heading) * (foe.way || 0) * lead - own.z, y = aimHeight(type, hull, high);
  let x = foe.x, z = foe.z, elev = 0;
  for (let i = 0; i < 2; i++) { const d = Math.max(4, Math.hypot(x - from.x, z - from.z) - hull.beam); elev = elevationFor(type, y0, d, y); const t = carry(type, elev, y0, d)?.t ?? d / 80; x = foe.x + vx * t; z = foe.z + vz * t; }
  return { yaw: Math.atan2(x - from.x, z - from.z), elev };
}
/** Scatter of a gun in radians: practised, rested and steady crews shoot closer. */
export const scatter = ({ accuracy = 0.55, steady = 0 } = {}) => { const k = clamp(0.55 / Math.max(0.2, accuracy), 0.5, 2) * (1 - 0.55 * clamp(steady, 0, 1)); return { yaw: 0.115 * k, elev: 0.03 * k }; };

/** Does the step from a to b pass through the foe? Tested in her own frame, hull first and then the rigging. */
export function meets(a, b, foe, hull, type, roll) {
  const c = Math.cos(foe.heading), s = Math.sin(foe.heading), L = (p) => { const x = p.x - foe.x, z = p.z - foe.z; return [x * c - z * s, p.y, x * s + z * c]; }, p = L(a), q = L(b);
  const box = (lo, hi) => { let t0 = 0, t1 = 1; for (let i = 0; i < 3; i++) { const d = q[i] - p[i]; if (Math.abs(d) < 1e-9) { if (p[i] < lo[i] || p[i] > hi[i]) return null; continue; } let u = (lo[i] - p[i]) / d, v = (hi[i] - p[i]) / d; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return null; } return t0; };
  let t = box([-hull.beam, -0.4, -hull.half], [hull.beam, hull.deck, hull.half]), zone = 'hull';
  if (t == null) { // canvas is mostly air to a ball, less so to a bar on a chain
    t = box([-hull.beam * 0.35, hull.deck, -hull.half * 0.7], [hull.beam * 0.35, hull.rig, hull.half * 0.8]); zone = 'rig';
    if (t == null || roll > (type === 'chain' ? 0.75 : 0.4)) return null;
  }
  const at = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
  if (zone === 'hull' && at.y < 1) zone = 'low';
  return { zone, at, along: (p[2] + (q[2] - p[2]) * t) / hull.half };
}

/** One broadside, from the first port to the last splash. */
export class Volley {
  constructor({ ports, type = 'round', foe, hull, own = { x: 0, z: 0 }, rng, aim, gap = 0.075, data = null }) {
    Object.assign(this, { type, foe, hull, data, landed: [], fired: 0, t: 0, own, rng, aim, ports, gap }); this.balls = []; this.order = ports.map((_, i) => i * gap + rng.next() * 0.05);
  }
  get done() { return this.fired >= this.ports.length && !this.balls.length; }
  /** `muzzle(i)` gives gun i's present place {x,y,z}; returns what happened this step. */
  update(dt, muzzle) {
    const ev = [], b = BALLISTICS[this.type] || BALLISTICS.round; this.t += dt;
    while (this.fired < this.ports.length && this.order[this.fired] <= this.t) {
      const i = this.fired++, p = muzzle(this.ports[i], i), a = this.aim(p, i); if (!p || !a) continue;
      const yaw = a.yaw + this.rng.gauss(0, a.scatter.yaw), el = a.elev + this.rng.gauss(0, a.scatter.elev), h = Math.cos(el) * b.v;
      this.balls.push({ id: i, x: p.x, y: p.y, z: p.z, vx: Math.sin(yaw) * h + this.own.x, vy: Math.sin(el) * b.v, vz: Math.cos(yaw) * h + this.own.z, roll: this.rng.next(), age: 0 }); ev.push({ kind: 'fired', at: p, yaw, i });
    }
    const n = Math.max(1, Math.ceil(dt * 60)), h = dt / n;
    for (let k = 0; k < n; k++) this.balls = this.balls.filter((o) => {
      const was = { x: o.x, y: o.y, z: o.z }, v = Math.hypot(o.vx, o.vy, o.vz), d = b.drag * v; o.vx -= d * o.vx * h; o.vz -= d * o.vz * h; o.vy -= (G + d * o.vy) * h; o.x += o.vx * h; o.y += o.vy * h; o.z += o.vz * h; o.age += h;
      const m = this.foe && meets(was, o, this.foe, this.hull, this.type, o.roll);
      if (m) { this.landed.push(m); ev.push({ kind: 'hit', ...m, vx: o.vx, vz: o.vz, i: o.id }); return false; }
      if (o.y < 0 || o.age > 7) { ev.push({ kind: 'splash', at: { x: o.x, y: 0, z: o.z }, i: o.id }); return false; }
      return true;
    });
    return ev;
  }
}

/** The path a perfectly laid ball would take, for drawing, and whether it strikes a foe who holds her course. */
export function trace(from, aim, type, own, foe, hull, step = 0.05) {
  const b = BALLISTICS[type] || BALLISTICS.round, h = Math.cos(aim.elev) * b.v, f = foe && { ...foe }, o = { ...from }, path = [{ ...from }]; let vx = Math.sin(aim.yaw) * h + own.x, vz = Math.cos(aim.yaw) * h + own.z, vy = Math.sin(aim.elev) * b.v;
  for (let t = 0; t < 6; t += step) {
    const was = { ...o }, v = Math.hypot(vx, vy, vz), d = b.drag * v; vx -= d * vx * step; vz -= d * vz * step; vy -= (G + d * vy) * step; o.x += vx * step; o.y += vy * step; o.z += vz * step;
    if (f) { f.x += Math.sin(f.heading) * (f.way || 0) * step; f.z += Math.cos(f.heading) * (f.way || 0) * step; const m = meets(was, o, f, hull, type, 0); if (m) { path.push(m.at); return { path, hit: m.zone }; } }
    path.push({ ...o }); if (o.y < 0) break;
  }
  return { path, hit: null };
}
