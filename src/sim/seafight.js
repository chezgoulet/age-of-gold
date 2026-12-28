// How a captain fights his ship. She obeys the same wind, rudder and momentum as
// the player's: closing, lying broadside to broadside, crossing a stern left
// open, and running for it when the day is lost. Pure logic.
import { clamp } from '../core/rng.js';
import { SHIP } from './config.js';
import { SHIP_BY_ID } from './content.js';
import { rigFactor } from './combat.js';

export const POINTS_OF_SAIL = [
  { name: 'Into the wind', min: 0, max: 22.5, efficiency: 0.08 },
  { name: 'Close hauled', min: 22.5, max: 50, efficiency: 0.42 },
  { name: 'Close reach', min: 50, max: 80, efficiency: 0.68 },
  { name: 'Beam reach', min: 80, max: 110, efficiency: 0.9 },
  { name: 'Broad reach', min: 110, max: 150, efficiency: 1 },
  { name: 'Running', min: 150, max: 180, efficiency: 0.82 },
];
export function pointOfSail(heading, windFrom) {
  const rel = Math.abs(((heading - windFrom + Math.PI * 3) % (Math.PI * 2)) - Math.PI), deg = (rel * 180) / Math.PI;
  return { ...(POINTS_OF_SAIL.find((p) => deg >= p.min && deg < p.max) || POINTS_OF_SAIL[5]), deg, rel };
}

/** Seconds at sea before anybody new picks a fight with the player: after one is won, got clear of, lost, or lost with the ship. The captain may always start one sooner. */
export const REST = { won: 300, clear: 120, beaten: 300, sunk: 480 };
export const ESCAPE_RANGE = 620;
/** Seconds of clear water, with the gap still opening, before a chase is given up; and how long she leaves you alone. */
export const HEELS = { hold: 8, far: 1150, peace: 75 };
/** One tick of running from a fight. `clear` is {t, d}; true when she has been left behind. */
export function drawnClear(clear, dist, dt) {
  const opening = dist > (clear.d ?? dist) + 0.0005; clear.d = dist;
  if (dist <= ESCAPE_RANGE) clear.t = 0; else clear.t = Math.max(0, (clear.t || 0) + (opening ? dt : -dt));
  return dist > HEELS.far || clear.t >= HEELS.hold;
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const TIMID = new Set(['merchant', 'smuggler', 'settlers', 'immigrant', 'treasure', 'escort_target']);

/** 0 = a grocer with a compass, 1 = a master. */
export function captainSkill(e, difficulty = {}) {
  const base = e.green ? 0.15 : e.kind === 'nemesis' ? 0.9 : e.kind === 'navy' ? 0.62 : e.kind === 'pirate' ? 0.55 : TIMID.has(e.kind) ? 0.2 : 0.45;
  return clamp(base * (0.55 + 0.45 * (difficulty.aiAggression ?? 1)), 0.05, 1);
}
/** Is the day lost? A trader thinks so long before a man-of-war does; a sworn enemy never does. */
export function wouldRun(e) {
  if (e.cannotFlee || e.kind === 'nemesis') return false;
  const hull = e.hull / Math.max(1, e.hullMax || e.hull), crew = (e.crew ?? 1) / Math.max(1, e.crewMax || e.crew || 1);
  return TIMID.has(e.kind) ? hull < 0.62 || crew < 0.5 : hull < 0.28 || crew < 0.25;
}
const PRESSED = 18;
/** A beaten ship that cannot shake off her pursuer hauls down her colours sooner or later. True on the moment she does. */
export function givesUp(e, d, dt, range) {
  if (e.yielded || !e.fleeing || e.kind === 'nemesis' || e.green || e.hull > (e.hullMax || e.hull) * 0.35 && (e.crew ?? 1) > (e.crewMax || 1) * 0.3) return false;
  e.pressed = Math.max(0, (e.pressed || 0) + (d < range ? dt * (d < range * 0.5 ? 1.6 : 1) : -dt * 0.4)); if (e.pressed < PRESSED) return false; e.yielded = true; return true;
}
export const bears = (e, foe) => { const off = Math.abs(wrap(Math.atan2(foe.x - e.x, foe.z - e.z) - (e.heading || 0))); return off > Math.PI * 0.27 && off < Math.PI * 0.75; };

function plan(e, foe, d, b, { skill, rng, wind, want }) {
  e.think = 1 + rng.next() * (3.4 - 2.2 * skill);
  if (e.fleeing) return 'run';
  if (d > want * 2.1) return 'close';
  const abaft = Math.cos(b + Math.PI - foe.heading) < 0.15; // she lies behind his beam
  if (abaft && foe.speed < 7 && d < want * 1.9 && rng.next() < skill * 0.8) { e.think = 5; return 'rake'; }
  // Choose which side to show: the shorter turn, the kinder wind, and no dithering.
  let best = -9;
  for (const s of [1, -1]) {
    const h = b + s * Math.PI / 2, score = pointOfSail(h, wind.dir).efficiency - Math.abs(wrap(h - e.heading)) / Math.PI * 1.3 + (s === e.sideSign ? 0.35 : 0);
    if (score > best) { best = score; e.sideSign = s; }
  }
  return 'beam';
}

/** Sail one step. `foe` is {x, z, heading, speed, length, guns}; `shoal(x, z)` is true where she would ground. */
export function sailFoe(e, foe, dt, { wind, skill = 0.5, rng, shoal = null, via = null }) {
  const cls = SHIP_BY_ID.get(e.shipClass || e.classId) || SHIP_BY_ID.get('sloop'), dx = foe.x - e.x, dz = foe.z - e.z, d = Math.hypot(dx, dz) || 0.01, b = Math.atan2(dx, dz);
  e.heading ??= 0; e.way ??= Math.min(e.speed || 0, cls.speed); e.sideSign ||= 1;
  if (e.yielded) { e.way *= Math.exp(-0.35 * dt); e.speed = e.way; e.x += Math.sin(e.heading) * e.way * dt; e.z += Math.cos(e.heading) * e.way * dt; return e; }
  const want = clamp(72 + ((foe.guns || 8) - cls.maxGuns) * 1.1, 55, 125);
  if (!e.fleeing && wouldRun(e)) { e.fleeing = true; e.think = 0; }
  e.think = (e.think ?? 0) - dt; if (e.think <= 0 || !e.plan) e.plan = plan(e, foe, d, b, { skill, rng, wind, want });
  let goal = e.heading, drive = 1;
  const reach = (base, spread) => { let g = base, best = -9; for (let k = -spread; k <= spread; k++) { const h = base + k * 0.28, s = pointOfSail(h, wind.dir).efficiency * Math.cos(k * 0.28) - Math.abs(wrap(h - e.heading)) * 0.06; if (s > best) { best = s; g = h; } } return g; };
  if (e.plan === 'run') goal = reach(b + Math.PI, 4);
  else if (e.plan === 'close') goal = reach(b, 4) + (d < want * 3 ? e.sideSign * 0.35 : 0);
  else if (e.plan === 'rake') {
    const off = want * 0.55 + (foe.length || 24) * 0.5, ax = foe.x - Math.sin(foe.heading) * off - e.x, az = foe.z - Math.cos(foe.heading) * off - e.z;
    goal = Math.hypot(ax, az) > 34 ? Math.atan2(ax, az) : foe.heading + (Math.cos(e.heading - foe.heading - Math.PI / 2) > 0 ? 1 : -1) * Math.PI / 2;
  } else {
    const lean = clamp((d - want) / want, -0.9, 1) * 0.75; goal = b + e.sideSign * (Math.PI / 2 - lean);
    drive = Math.cos(b - e.heading) < -0.25 ? 0.55 : 1; // foe dropping astern: back a topsail and wait for him
  }
  if (via && !e.fleeing) { goal = Math.atan2(via.x - e.x, via.z - e.z); drive = 1; } // land between them: round it, and not up against it
  { // no ship sails into the wind's eye: fall off to the nearer tack
    const rel = wrap(goal - wind.dir); if (Math.abs(rel) < 0.62) goal = wind.dir + (Math.abs(rel) < 0.12 ? Math.sign(wrap(e.heading - wind.dir)) || 1 : Math.sign(rel)) * 0.62;
  }
  const room = (cls.length + (foe.length || 24)) * 0.6 + 6;
  if (d < room && Math.cos(b - e.heading) > 0.2) goal = b + (wrap(e.heading - b) >= 0 ? 1 : -1) * 1.8; // not through him
  if (shoal) {
    const ahead = (h, r) => { for (let q = r; q > 10; q -= 18) if (shoal(e.x + Math.sin(h) * q, e.z + Math.cos(h) * q)) return true; return false; };
    if (ahead(goal, 84) || ahead(e.heading, 48)) for (let k = 1; k <= 9; k++) { const s = e.shoalSign ||= 1, a = goal + s * k * 0.34, o = goal - s * k * 0.34; if (!ahead(a, 84)) { goal = a; break; } if (!ahead(o, 84)) { goal = o; e.shoalSign = -s; break; } }
  }
  const eff = pointOfSail(e.heading, wind.dir).efficiency, hull = clamp(0.5 + 0.5 * e.hull / Math.max(1, e.hullMax || e.hull), 0.35, 1);
  const top = cls.speed * 0.95 * eff * drive * (e.canvas ?? 1) * rigFactor(e) * clamp((wind.speed ?? 12) / 16, 0.35, 1.7) * hull * (1 - 0.45 * (e.lee || 0)) * (0.86 + 0.12 * skill);
  e.way += (top - e.way) * (1 - Math.exp(-(top > e.way ? 0.55 : 0.9) * dt));
  const rate = cls.turn * (0.35 + 0.65 * clamp(e.way / (cls.speed * 0.8), 0, 1)) * 0.55 * (0.75 + 0.25 * skill);
  e.heading = wrap(e.heading + clamp(wrap(goal - e.heading) * 2.2, -1, 1) * rate * dt); e.speed = e.way;
  e.x += Math.sin(e.heading) * e.way * dt; e.z += Math.cos(e.heading) * e.way * dt;
  return e;
}
/** Seconds until she can fire again: drill, and hands left to serve the guns. */
export const reloadTime = (e, skill, rng) => SHIP.reloadSeconds * (1.35 - 0.35 * skill + rng.next() * 0.5) * (1 + 0.5 * (1 - clamp((e.crew ?? 1) / Math.max(1, e.crewMax || e.crew || 1), 0, 1)));

/** Seconds of play. The calendar runs eight days to one of the captain's, so a grace of so many seconds is never counted in days. */
export const clockOf = (world) => world._simClock || 0;
const SATED = 300;
/** She has thrown the captain off her deck and has his purse: she makes off with it, and does not come back for his boots. */
export function makeOff(e, now) { e.sated = now + SATED; if (e.ai) { e.ai.mode = 'flee'; e.ai.timer = 60; } }
export const sated = (e, now) => e.sated > now;
/** The clock starts again at nought with each load: what was left of a grace is kept, and one from before clocks were saved is dropped. */
export function rewindGraces(entities, then) {
  for (const e of entities) for (const k of ['sated', 'shookOff', 'repelled']) if (e[k] != null) { const left = e[k] - then; if (left > 0) e[k] = left; else delete e[k]; }
}

/** A fire ship, helm lashed and match lit: gathers way, comes round as a ship must, and loses way in the turn, so she cannot circle her mark for ever. */
export function runDown(f, to, dt) {
  const off = Math.atan2(Math.sin(Math.atan2(to.x - f.x, to.z - f.z) - f.heading), Math.cos(Math.atan2(to.x - f.x, to.z - f.z) - f.heading)), top = (17 + f.t * 1.5) * (0.3 + 0.7 * Math.max(0, Math.cos(off)));
  f.heading += clamp(off * 1.6, -1, 1) * (0.5 + f.t * 0.05) * dt; f.speed += (top - f.speed) * (1 - Math.exp(-0.9 * dt));
  f.x += Math.sin(f.heading) * f.speed * dt; f.z += Math.cos(f.heading) * f.speed * dt; return f;
}
