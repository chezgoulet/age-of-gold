import { describe, it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { sailFoe, bears, reloadTime, captainSkill } from '../src/sim/seafight.js';
import { resolveBroadside } from '../src/sim/combat.js';
import { SHIP_BY_ID } from '../src/sim/content.js';
import { SHIP, DIFFICULTY } from '../src/sim/config.js';
import { RNG } from '../src/core/rng.js';

const make = (cls, x, z, heading, kind, hands) => { const c = SHIP_BY_ID.get(cls); return { classId: cls, shipClass: cls, kind, x, z, heading, speed: 4, hull: c.hull, hullMax: c.hull, crew: c.maxCrew * hands, crewMax: c.maxCrew, sails: 1, length: c.length, guns: c.maxGuns }; };
/** A first-time captain: 'straight' never touches the helm, 'novice' sails clumsily. Both fire when the guns bear. */
function trial(how, mine, theirs, diff, seed) {
  const rng = new RNG(seed), wind = { dir: rng.next() * 6.28, speed: 14 }, an = rng.next() * 6.28, me = make(mine, 0, 0, rng.next() * 6.28, 'nemesis', 0.45), foe = make(theirs, Math.sin(an) * 200, Math.cos(an) * 200, rng.next() * 6.28, 'navy', 0.7), skill = captainSkill(foe, diff), dt = 0.1; let mt = 3, ft = 4;
  for (let t = 0; t < 420; t += dt) {
    if (how === 'novice') sailFoe(me, foe, dt, { wind, skill: 0.1, rng }); else { me.speed = 5; me.x += Math.sin(me.heading) * 5 * dt; me.z += Math.cos(me.heading) * 5 * dt; }
    sailFoe(foe, me, dt, { wind, skill, rng }); mt -= dt; ft -= dt; const d = Math.hypot(foe.x - me.x, foe.z - me.z);
    if (mt <= 0 && d < 234 && bears(me, foe)) { mt = SHIP.reloadSeconds + 2; resolveBroadside(null, me, foe, 'round', { range: d, shots: Math.floor(me.guns / 2), rng, bearing: Math.atan2(foe.x - me.x, foe.z - me.z) }); }
    if (ft <= 0 && d < 234 && bears(foe, me)) { ft = reloadTime(foe, skill, rng); const r = resolveBroadside(null, foe, { ...me }, 'round', { range: d, shots: Math.floor(foe.guns / 2), rng, bearing: Math.atan2(me.x - foe.x, me.z - foe.z), scale: diff.damageTaken, modifiers: { accuracy: (diff.enemyAccuracy - 1) * 0.4 } }); me.hull -= r.hull; me.crew -= r.crew; me.sails = Math.max(0.1, me.sails - r.sails); }
    if (me.hull <= 0 || me.crew <= 1) return { t, won: 0 }; if (foe.hull <= 0 || foe.crew <= 1 || (foe.fleeing && d > 400)) return { t, won: 1 };
  }
  return { t: 420, won: 0.5 };
}
const odds = (how, a, b, d, n = 60) => { let w = 0; const T = []; for (let i = 0; i < n; i++) { const r = trial(how, a, b, DIFFICULTY[d], `d${i}`); w += r.won; T.push(r.t); } T.sort((x, y) => x - y); return { win: w / n, quick: T[n / 10], time: T[n / 2] }; };
describe('difficulty at sea', () => {
  const R = {}; for (const d of ['easy', 'normal', 'hard']) R[d] = { straight: odds('straight', 'brigantine', 'brigantine', d), novice: odds('novice', 'brigantine', 'brigantine', d), over: odds('straight', 'brigantine', 'frigate', d) };
  if (process.env.DIFF_OUT) writeFileSync(process.env.DIFF_OUT, JSON.stringify(R));
  it('lets a beginner who minds the helm beat an equal, except on Dread Pirate', () => { expect(R.easy.novice.win).toBeGreaterThan(0.9); expect(R.normal.novice.win).toBeGreaterThan(0.75); expect(R.hard.novice.win).toBeLessThan(0.6); });
  it('punishes one who never touches it', () => { expect(R.normal.straight.win).toBeLessThan(0.45); });
  it('leaves time to learn from a mistake', () => { expect(R.normal.over.quick).toBeGreaterThan(25); expect(R.easy.over.quick).toBeGreaterThan(R.normal.over.quick); });
});
