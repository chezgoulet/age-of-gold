// Work aloft, and the judgement that sends men there. How much canvas a captain
// dares to carry in the wind he has, and how a topman gets from the deck to his
// berth on the yard: which rung his foot is on, and how far along he is. Pure logic.
import { clamp } from '../core/rng.js';
import { galeStrain } from './hurricane.js';

/** The canvas a captain can order: courses in first, then a reef in the topsails, then next to nothing. */
export const LEVELS = [1, 0.75, 0.5, 0.25];
/** What a rig bears without harm at this wind, as in galeStrain. A hurricane wants more off her than that. */
export const safeCanvas = (wind, force = 0) => (force > 0.45 ? 0.25 : 1 - 0.5 * clamp((wind - 24) / 12, 0, 1));

const NERVE = { merchant: 0.1, smuggler: 0.38, navy: 0.32, escort: 0.32, pirate: 0.5, nemesis: 0.72, legend: 0.72 };
const DRIVEN = new Set(['hunt', 'chase', 'flee', 'evade']);
/** How long he will carry on, 0..1: his trade, his own temper, and whether he has somebody to catch or to run from. */
export function daring(e) {
  const own = ((Math.imul((e.id | 0) + 17, 2654435761) >>> 8) % 1000) / 1000;
  return clamp((NERVE[e.kind] ?? 0.2) + (own - 0.5) * 0.5 + (DRIVEN.has(e.ai?.mode) || e.fleeing ? 0.35 : 0), 0, 1);
}
/** The canvas he would choose now. `slack` asks for a kinder wind before he sets more. */
export function canvasFor(e, { windSpeed = 12, force = 0 }, slack = 0) {
  const beaten = (e.sails ?? 1) < 0.5 && windSpeed > 24, nerve = beaten ? 0 : daring(e); // what is left of it teaches him
  const safe = safeCanvas(windSpeed + 1 + slack - nerve * 13, nerve > 0.8 ? 0 : force); return LEVELS.find((l) => l <= safe + 0.1) ?? LEVELS[LEVELS.length - 1];
}
/** Pull she gets from what is set: half the canvas is a good deal more than half the way. */
export const canvasPower = (c = 1) => Math.max(0, c) ** 0.6;
/** What the rig should show for it, on the scale the captain's own sails use: 0 furled, 1 topsails, 2 all plain sail. */
export const sailShown = (e) => (e.ai?.mode === 'struck' ? 0.5 : 2 * (e.canvas ?? 1));

/** One step of a captain's watch on the weather. Returns 'reef', 'make', 'split' or null as it happens. */
export function minding(e, weather, dt) {
  const now = (e.canvas ??= canvasFor(e, weather)), down = canvasFor(e, weather), up = canvasFor(e, weather, 3), want = down < now ? down : up > now ? up : now;
  let news = null;
  if (want !== now) {
    // A careful man has his hands at the clewlines before the squall is on him; a bold one waits to be sure.
    e.reefT = (e.reefT ?? (want < now ? 3 + daring(e) * 22 : 14)) - dt;
    if (e.reefT <= 0) { e.canvas = LEVELS[LEVELS.indexOf(now) + (want < now ? 1 : -1)] ?? want; e.reefT = want < now ? 6 : 14; news = want < now ? 'reef' : 'make'; }
  } else e.reefT = undefined;
  const loss = galeStrain(weather.windSpeed ?? 12, e.canvas) + (weather.force > 0.45 ? Math.max(0, e.canvas - 0.25) * 0.004 : 0), was = e.sails ?? 1;
  if (loss > 0) { e.sails = Math.max(0.25, was - loss * dt); if (was >= 0.6 && e.sails < 0.6) news = 'split'; }
  else if (was < 1 && (weather.windSpeed ?? 12) < 30) e.sails = Math.min(1, was + dt * 0.001); // nobody bends new canvas in a gale
  return news;
}

// ------------------------------------------------------------------ the climb
/** Strides on the ratlines, metres a foot rises each time: he runs up close ones foot over foot, and gathers both feet on wide ones. */
export const STRIDES = [{ rise: 0.56 }, { rise: 0.66 }, { rise: 0.78 }, { rise: 0.44, gather: true }, { rise: 0.52, gather: true }, { rise: 0.61, gather: true }];
export const PLANTED = 0.6; // share of each stride a foot stands still on its rung
/** Where a foot is above its lowest, u of the way through its stride: borne down as he rises, then up to the next rung. */
export function tread(u, rise) { u -= Math.floor(u); if (u < PLANTED) return rise * (PLANTED - u); const k = (u - PLANTED) / (1 - PLANTED); return rise * PLANTED * k * k * (3 - 2 * k); }
/** Height of the leading foot above the soles' baseline as it lands. */
export const landing = (s) => s.rise * PLANTED + (s.gather ? s.rise / 2 : 0);
/** Which stride suits rungs so far apart, for a man of this size. */
export function strideFor(gap, size = 1) {
  const g = gap / size; let best = 0, bd = 9; STRIDES.forEach((s, i) => { const d = Math.abs((s.gather ? s.rise : s.rise / 2) - g) + (s.gather === g > 0.4 ? 0 : 0.02); if (d < bd) { bd = d; best = i; } }); return best;
}
/** Rung number, with fractions, at a height; `rungs` rise. Beyond either end the last gap is carried on. */
export function rungAt(rungs, y) {
  const n = rungs.length - 1; let i = 0; while (i < n - 1 && rungs[i + 1] < y) i++; return i + (y - rungs[i]) / (rungs[i + 1] - rungs[i]);
}
/** How far through his stride he is with his soles at this height, so that every planted foot is on a rung. */
export function climbPhase(rungs, y, stride, size = 1, scale = 1) { const r = rungAt(rungs, y + landing(stride) * size / scale) / (stride.gather ? 1 : 2); return r - Math.floor(r); }
/** Ratlines close enough to step on: where a big ship has them wide apart, another is seized on between. */
export function closeRungs(rungs, scale, most = 0.62) { const out = []; rungs.forEach((y, i) => { if (i && (y - rungs[i - 1]) * scale > most) out.push((y + rungs[i - 1]) / 2); out.push(y); }); return out; }

const PACE = { mount: 1.3, climb: 0.82, step: 0.8, shift: 0.62 };
/** A man's way aloft: legs of a road with lengths in metres, walked out to his work and home again. */
export class Errand {
  constructor(legs, { delay = 0, spry = 1, work = 9 } = {}) { this.legs = legs; this.i = 0; this.s = 0; this.dir = 1; this.delay = delay; this.spry = spry; this.work = this.spell = work; this.at = 'going'; }
  get leg() { return this.legs[this.i]; }
  /** Moves him on. at: 'going', 'working', 'coming' or 'home'. */
  update(dt) {
    if (this.delay > 0) { this.delay -= dt; return this.at; }
    if (this.at === 'working') { if ((this.work -= dt) <= 0) { this.at = 'coming'; this.dir = -1; } return this.at; }
    if (this.at === 'home') return this.at;
    let left = dt * this.spry;
    while (left > 0) {
      const l = this.leg, pace = PACE[l.kind] * (this.dir < 0 && l.kind === 'climb' ? 1.12 : 1), room = this.dir > 0 ? l.len - this.s : this.s, go = Math.min(room, left * pace);
      this.s += go * this.dir; left -= go / pace; if (go < room) break;
      if (this.dir > 0) { if (this.i === this.legs.length - 1) { this.at = 'working'; this.work = this.spell; break; } this.i++; this.s = 0; } else { if (this.i === 0) { this.at = 'home'; break; } this.i--; this.s = this.leg.len; }
    }
    return this.at;
  }
  /** Called back to the yard before he has reached the deck. */
  again(work = this.spell) { this.spell = work; if (this.at === 'coming' || this.at === 'home') { this.at = 'going'; this.dir = 1; } else if (this.at === 'working') this.work = work; }
}
/** Who goes where: hands shared out over the yards, turn about to either side, the first man out to the yardarm. */
export function watchBill(hands, yards) {
  const out = [], n = yards.length; if (!n) return out;
  for (let k = 0; k < hands; k++) { const yard = yards[k % n], turn = Math.floor(k / n); out.push({ yard, side: (turn + (k % n)) % 2 ? -1 : 1, rank: Math.floor(turn / 2) }); }
  return out;
}
/** Metres out from the mast of the r-th man of `of` on one side of a yard so long. */
export const berth = (half, rank, of, near = 0.8) => { const out = Math.max(near, half * 0.82), gap = Math.max(0.8, (out - near) / Math.max(1, of)); return Math.max(near, out - rank * gap); };
/** What each square sail shows (0 set, 1 furled) with so much sail ordered; `level` counts up from the deck, `of` how many her mast crosses. */
export function furlOf(sail, level, of) {
  const s = clamp(sail, 0, 2); if (level === 0 && of > 1) return s >= 1 ? 2 - s : 1; // courses come in first
  if (level === 2) return s >= 1.5 ? (2 - s) * 2 : 1; // and the topgallants with them
  return s >= 1 ? 0.12 * (2 - s) : s >= 0.5 ? 0.12 + (1 - s) * 0.76 : 0.5 + (0.5 - s); // topsails are reefed, and last to go
}
