// The second half of a lost city: the pyramid behind the altar. Its great stair
// has fallen in places, so the way up leaves it, runs round the ledges, over
// stones that will not bear a dawdler, and climbs by the vines. At the top is a
// mechanism, different in every city, and what it guards. Pure logic; places
// are measured from the middle of the pyramid, z towards the avenue.
import { RNG } from '../core/rng.js';

export const TIERS = 7, RISE = 2.5, STEP_IN = 2.05, OUT = 17.45, FOOT = OUT + STEP_IN, STAIR = 3.2;
export const TOP = TIERS * RISE;
const UP = 0.95, DOWN = 2.0, HOLD = 0.45, SECONDS = 2.4;
export const edge = (tier) => OUT - STEP_IN * tier; // how far out ledge number `tier` reaches
/** A place on one of the four faces: `u` along it, `p` out from the middle. Face 0 looks down the avenue. */
export const onFace = (q, u, p) => [{ x: u, z: p }, { x: p, z: -u }, { x: -u, z: -p }, { x: -p, z: u }][q];
export const faceOf = (x, z) => (Math.abs(z) >= Math.abs(x) ? (z >= 0 ? { q: 0, u: x, p: z } : { q: 2, u: -x, p: -z }) : x >= 0 ? { q: 1, u: -z, p: x } : { q: 3, u: z, p: -x });

const BROKEN = { 3: [3], 4: [2, 4], 5: [2, 3, 5] };
export const LOCKS = { xibalba: 'chimes', templo_sol: 'bowls', ciudad_oro: 'weights', templo_luna: 'moons' };
export const RELICS = { xibalba: 'owl_of_xibalba', templo_sol: 'mirror_of_the_sun', ciudad_oro: 'golden_weights', templo_luna: 'tide_stone' };
export const STANDS = [-3.8, -1.7, 1.7, 3.8].map((x) => ({ x, z: 3.35 }));

export function planAscent(city) {
  const r = new RNG(city.id, 'ascent'), broken = BROKEN[city.danger] || BROKEN[3], vines = [], loose = [];
  for (const f of broken) { // flight f is gone: from ledge f-1, round to a vine, and up it to ledge f
    const e = r.next() < 0.5 ? 1 : -1, q = e > 0 ? 1 : 3, far = edge(f) - 2.6, u = -e * r.float(-far * 0.5, far * 0.1);
    vines.push({ flight: f, q, u });
    // The short way round has a stretch that will not bear a dawdler. The long way, behind, is sound.
    loose.push({ ledge: f - 1, q, u: -e * (edge(f - 1) - 3.3), half: 1.25 });
  }
  return { broken, vines, loose };
}

export class Ascent {
  constructor(city, { rng = Math.random, relicTaken = false } = {}) {
    this.city = city; this.plan = planAscent(city); this.h = 0; this.fallen = new Set(); this.held = 0; this.climb = null; this.taken = relicTaken;
    this.lock = new SummitLock(LOCKS[city.id] || 'bowls', rng); if (relicTaken) this.lock.solved = true;
  }
  /** Height of the masonry at a place, from the pavement. */
  height(x, z) {
    const p = Math.max(Math.abs(x), Math.abs(z)); let h = 0;
    for (let i = TIERS - 1; i >= 0; i--) if (p <= edge(i)) { h = (i + 1) * RISE; break; }
    if (Math.abs(x) <= STAIR && z > 0 && z < FOOT) { const f = Math.floor((FOOT - z) / STEP_IN); if (f < TIERS && !this.plan.broken.includes(f)) h = Math.max(h, Math.min(TOP, (FOOT - z) / STEP_IN * RISE)); }
    return h;
  }
  /** What a lens would run into: the stones, and the temple on top. */
  mass(x, z) { return Math.abs(x) < 5.5 && z < 2.9 && z > -4.2 ? TOP + 4.6 : this.height(x, z); }
  /** Whether a place belongs to the pyramid, for somebody who is on it or at the foot of its stair. */
  holds(from, to) { return this.h > 0.01 || (Math.abs(to.x) <= STAIR && to.z < FOOT && from.z > OUT + 0.4); }
  looseAt(x, z, ledge) { const f = faceOf(x, z); return this.plan.loose.findIndex((s) => s.ledge === ledge && s.q === f.q && Math.abs(f.u - s.u) < s.half && f.p > edge(ledge + 1) && f.p <= edge(ledge)); }
  solid(x, z) {
    if (this.h < TOP - 0.6) { const i = this.looseAt(x, z, Math.round(this.h / RISE) - 1); return i >= 0 && this.fallen.has(i); }
    if (Math.abs(x) < 5.2 && z < 2.55 && z > -3.9 && !(this.lock.solved && Math.abs(x) < 0.7 && z > 1.4)) return true; // the temple
    return STANDS.some((s) => Math.hypot(x - s.x, z - s.z) < 0.62);
  }
  /** One step of a walk over the stones: up a stair, down off its side, never over an edge. */
  walk(from, to) {
    const ok = (x, z) => { if (this.solid(x, z)) return false; const d = this.height(x, z) - this.h; return d <= UP && d >= -DOWN; };
    const go = [[to.x, to.z], [to.x, from.z], [from.x, to.z]].find(([x, z]) => ok(x, z)); if (!go) return { x: from.x, z: from.z };
    this.h = this.height(go[0], go[1]); return { x: go[0], z: go[1] };
  }
  /** The vine within reach, and which way it goes from here. */
  vineAt(pos) {
    for (const v of this.plan.vines) for (const up of [true, false]) {
      const a = onFace(v.q, v.u, up ? edge(v.flight) + 0.75 : edge(v.flight) - 0.55), level = (up ? v.flight : v.flight + 1) * RISE;
      if (Math.abs(this.h - level) < 0.3 && Math.hypot(pos.x - a.x, pos.z - a.z) < 1.35) return { v, up };
    }
    return null;
  }
  grab(pos) {
    const at = this.vineAt(pos); if (!at || this.climb) return false; const { v, up } = at, foot = onFace(v.q, v.u, edge(v.flight) + 0.5), head = onFace(v.q, v.u, edge(v.flight) - 0.75);
    this.climb = { t: 0, up, foot, head, base: v.flight * RISE, from: { x: pos.x, z: pos.z }, q: v.q }; return true;
  }
  standAt(pos) { if (this.h < TOP - 0.6) return -1; let best = -1, bd = 1.7; STANDS.forEach((s, i) => { const d = Math.hypot(pos.x - s.x, pos.z - s.z); if (d < bd) { bd = d; best = i; } }); return best; }
  relicAt(pos) { return this.lock.solved && !this.taken && this.h >= TOP - 0.6 && Math.hypot(pos.x, pos.z - 2.2) < 2; }
  nearLoose(pos) { const f = faceOf(pos.x, pos.z), L = Math.round(this.h / RISE) - 1; return this.plan.loose.some((s, i) => s.ledge === L && !this.fallen.has(i) && s.q === f.q && Math.abs(f.u - s.u) < s.half + 2.2); }
  /** Climbing hands and stones giving way. Moves `pos` and returns what happened. */
  update(dt, pos) {
    const c = this.climb;
    if (c) {
      c.t = Math.min(1, c.t + dt / SECONDS); const k = c.up ? c.t : 1 - c.t, near = Math.min(1, c.t / 0.12), rise = Math.min(1, Math.max(0, (k - 0.08) / 0.77)), over = Math.max(0, (k - 0.82) / 0.18), at = { x: c.foot.x + (c.head.x - c.foot.x) * over, z: c.foot.z + (c.head.z - c.foot.z) * over };
      pos.x = c.from.x + (at.x - c.from.x) * near; pos.z = c.from.z + (at.z - c.from.z) * near; this.h = c.base + RISE * rise;
      if (c.t >= 1) { this.h = c.base + (c.up ? RISE : 0); this.climb = null; return [{ kind: 'arrived', up: c.up }]; } return [];
    }
    const L = Math.round(this.h / RISE) - 1, i = Math.abs(this.h - (L + 1) * RISE) < 0.05 ? this.looseAt(pos.x, pos.z, L) : -1;
    if (i < 0 || this.fallen.has(i)) { this.held = 0; return []; }
    const first = !this.held; this.held += dt; if (this.held < HOLD) return first ? [{ kind: 'crack', slab: i }] : [];
    const f = faceOf(pos.x, pos.z); this.held = 0; this.fallen.add(i); this.h = L * RISE; Object.assign(pos, onFace(f.q, f.u, edge(L - 1) - 0.7)); return [{ kind: 'fall', slab: i, hit: 14 }];
  }
}

/** Four stands before the temple, and what each city does with them. */
export class SummitLock {
  constructor(kind, rng = Math.random) {
    const next = typeof rng === 'function' ? rng : () => rng.next(), pick = (n) => Math.floor(next() * n), mix = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = pick(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    this.kind = kind; this.solved = false; this.moves = 0;
    if (kind === 'bowls') { this.state = [1, 1, 1, 1]; const [a, b] = mix([0, 1, 2, 3]); this._bowl(a); this._bowl(b); }
    if (kind === 'moons') { this.state = [0, 1, 2, 3]; do for (let i = 0; i < 4; i++) for (let n = pick(4); n > 0; n--) this._moon(i); while (this._full()); }
    if (kind === 'weights') { this.sizes = mix([2, 3, 5, 9]); this.target = [8, 10, 11, 12, 14][pick(5)]; this.state = [0, 0, 0, 0]; }
    if (kind === 'chimes') { this.sizes = mix([1, 2, 3, 4]); this.state = [0, 0, 0, 0]; } // 4 is the longest stone, and the deepest voice
  }
  _bowl(i) { for (const j of [i - 1, i, i + 1]) if (j >= 0 && j < 4) this.state[j] ^= 1; }
  _moon(i) { for (const j of [i, i + 1]) if (j < 4) this.state[j] = (this.state[j] + 1) % 4; }
  _full() { return this.kind === 'moons' ? this.state.every((v, i) => v === i) : this.state.every(Boolean); }
  /** How far the balance leans: under nought when the pan of stones is too light. */
  get lean() { return this.kind === 'weights' ? this.state.reduce((n, on, i) => n + (on ? this.sizes[i] : 0), 0) - this.target : 0; }
  press(i) {
    if (this.solved || !(i >= 0 && i < 4)) return { ok: false }; this.moves++; let good = true;
    if (this.kind === 'bowls') this._bowl(i);
    if (this.kind === 'moons') this._moon(i);
    if (this.kind === 'weights') this.state[i] ^= 1;
    if (this.kind === 'chimes') { const due = 4 - this.state.reduce((a, b) => a + b, 0); good = !this.state[i] && this.sizes[i] === due; if (good) this.state[i] = 1; else this.state = [0, 0, 0, 0]; }
    this.solved = this.kind === 'weights' ? this.lean === 0 : this._full(); return { ok: true, good, solved: this.solved };
  }
}
