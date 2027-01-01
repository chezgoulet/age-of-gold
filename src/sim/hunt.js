// Finding the place before you dig. A chart gives no cross on the ground, only
// how two landmarks bear from the hoard. Stand where both are true and dig.
import { RNG } from '../core/rng.js';

export const MARKS = {
  cannon: 'the buried cannon', dog: 'the sleeping dog', reef: 'the white reef', whale: 'the whale\u2019s bones', palm: 'the third palm', posts: 'the careening posts',
};
const CLUE = [[/cannon/, 'cannon'], [/sleeping dog/, 'dog'], [/reef/, 'reef'], [/whale/, 'whale'], [/palm/, 'palm'], [/careening/, 'posts']];
const MANY = new Set(['whale', 'posts']);
/** "bears" or "bear", as the landmark is one thing or several. */
export const bears = (kind) => (MANY.has(kind) ? 'bear' : 'bears');
/** The landmark a chart names. */
export const markOf = (treasure) => CLUE.find(([re]) => re.test(treasure.clue))?.[1] || 'cannon';

/** Compass bearing in degrees, clockwise from north. */
export const bearing = (from, to) => (Math.atan2(to.x - from.x, to.z - from.z) * 180 / Math.PI + 360) % 360;
/** Signed difference a - b, -180 to 180. */
export const turnBetween = (a, b) => ((a - b + 540) % 360) - 180;
const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const compassPoint = (deg) => POINTS[Math.round(deg / 22.5) % 16];
export const degrees = (deg) => `${String(Math.round(deg) % 360).padStart(3, '0')}\u00b0`;

/**
 * Lay out one hunt. `coast(x, z)` is metres inland of the waterline (negative at
 * sea), `height` the ground. Returns the hoard, its two landmarks and the landing.
 */
export function planHunt(treasure, coast, height) {
  const r = new RNG(treasure.id, 'hunt'), dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), first = markOf(treasure);
  const flat = (x, z) => Math.abs(height(x + 2, z) - height(x - 2, z)) < 1.4 && Math.abs(height(x, z + 2) - height(x, z - 2)) < 1.4;
  const find = (from, near, far, ok) => { for (let i = 0; i < 4000; i++) { const a = r.float(0, 6.283), d = r.float(near, far), p = { x: from.x + Math.sin(a) * d, z: from.z + Math.cos(a) * d }; if (ok(p)) return p; } return null; };
  const dry = (p) => coast(p.x, p.z) > 5 && height(p.x, p.z) > 0.7 && flat(p.x, p.z), awash = (p) => coast(p.x, p.z) < -5 && coast(p.x, p.z) > -14;
  for (let n = 0; n < 60; n++) {
    const spot = { x: r.float(-26, 26), z: r.float(16, 46) }; if (coast(spot.x, spot.z) < 9 || !dry(spot)) continue;
    const a = find(spot, 15, first === 'reef' ? 46 : 32, first === 'reef' ? awash : dry); if (!a) continue;
    const second = r.pick(Object.keys(MARKS).filter((k) => k !== first && k !== 'reef'));
    const b = find(spot, 15, 32, (p) => { const t = Math.abs(turnBetween(bearing(spot, a), bearing(spot, p))); return dry(p) && t > 55 && t < 125 && dist(p, a) > 16; }); if (!b) continue;
    const landing = find(spot, 20, 48, (p) => { const c = coast(p.x, p.z); return c > 2 && c < 4.5 && dist(p, a) > 9 && dist(p, b) > 9; }); if (!landing) continue;
    return { spot, landing, marks: [{ kind: first, ...a }, { kind: second, ...b }] };
  }
  throw new Error(`no ground to hunt on for ${treasure.id}`);
}

export class Hunt {
  constructor(plan, difficulty = 'normal') { this.plan = plan; this.reach = { easy: 4.5, hard: 2.4 }[difficulty] || 3.3; this.paces = difficulty !== 'hard'; this.tries = 0; this.found = false; }
  /** What the chart says of each landmark, reckoned from the hoard. */
  get chart() { return this.plan.marks.map((m) => ({ kind: m.kind, name: MARKS[m.kind], bearing: bearing(this.plan.spot, m), paces: this.paces ? Math.round(Math.hypot(m.x - this.plan.spot.x, m.z - this.plan.spot.z) / 0.76) : null })); }
  /** The landmark a captain is looking at, if any, and how it bears from where they stand. */
  sighted(pos, facing) {
    let best = null, off = 7; for (const m of this.plan.marks) { const b = bearing(pos, m), d = Math.abs(turnBetween(b, facing)); if (d < off) { off = d; best = { kind: m.kind, name: MARKS[m.kind], bearing: b }; } } return best;
  }
  /** Put the spade in. A miss tells you which landmark is furthest out, and which way to walk. */
  sound(pos) {
    if (Math.hypot(pos.x - this.plan.spot.x, pos.z - this.plan.spot.z) <= this.reach) { this.found = true; return { found: true }; }
    this.tries++;
    const worst = this.plan.marks.map((m) => ({ m, off: turnBetween(bearing(this.plan.spot, m), bearing(pos, m)) })).sort((a, b) => Math.abs(b.off) - Math.abs(a.off))[0], name = MARKS[worst.m.kind];
    if (Math.abs(worst.off) < 8) { const near = Math.hypot(pos.x - worst.m.x, pos.z - worst.m.z) < Math.hypot(this.plan.spot.x - worst.m.x, this.plan.spot.z - worst.m.z); return { found: false, say: `Close, by the bearings. We are a little too ${near ? 'near' : 'far from'} ${name}.` }; }
    return { found: false, say: `Sand, and more sand. By the chart ${name} should bear ${degrees(bearing(this.plan.spot, worst.m))}, and from here ${MANY.has(worst.m.kind) ? 'they bear' : 'it bears'} ${degrees(bearing(pos, worst.m))}.` };
  }
}
