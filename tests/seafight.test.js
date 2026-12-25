import { describe, it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { sailFoe, bears, reloadTime, wouldRun, ESCAPE_RANGE, drawnClear } from '../src/sim/seafight.js';
import { resolveBroadside } from '../src/sim/combat.js';
import { SHIP_BY_ID } from '../src/sim/content.js';
import { RNG } from '../src/core/rng.js';

const ship = (cls, x, z, heading, kind) => { const c = SHIP_BY_ID.get(cls); return { shipClass: cls, classId: cls, kind, x, z, heading, speed: 4, hull: c.hull, hullMax: c.hull, crew: c.maxCrew * 0.7, crewMax: c.maxCrew, sails: 1, length: c.length, guns: c.maxGuns }; };
/** Two captains, one sea. Returns who won and how it was fought. */
function fight(a, b, sa, sb, seed, limit = 420) {
  const rng = new RNG(seed), wind = { dir: rng.next() * 6.28, speed: 12 + rng.next() * 8 }, S = [[a, b, sa], [b, a, sb]], out = { rakes: 0, volleys: 0, near: 0, still: 0, t: 0, fled: null, closest: 1e9 };
  a.fire = b.fire = 3; const dt = 0.1;
  for (; out.t < limit; out.t += dt) {
    const d = Math.hypot(a.x - b.x, a.z - b.z); out.closest = Math.min(out.closest, d);
    for (const [me, foe, skill] of S) {
      sailFoe(me, foe, dt, { wind, skill, rng }); me.fire -= dt; if (me.speed < 0.6) out.still += dt;
      if (me.fire <= 0 && d < 234 && bears(me, foe)) {
        me.fire = reloadTime(me, skill, rng); out.volleys++;
        const r = resolveBroadside(null, me, foe, 'round', { range: d, shots: Math.floor(me.guns / 2), rng, bearing: Math.atan2(foe.x - me.x, foe.z - me.z) }); if (r.hits && (r.angle === 'stern' || r.angle === 'bow')) out.rakes++;
        if (foe.hull <= 0 || foe.crew <= 0) return { ...out, win: me };
      }
      if (me.fleeing && d > ESCAPE_RANGE) return { ...out, fled: me, win: foe };
    }
  }
  return { ...out, win: null };
}
const series = (ca, cb, sa, sb, n = 60, ka = 'nemesis', kb = 'nemesis') => {
  let wins = 0, t = 0, rakes = 0, vol = 0, still = 0, fled = 0, draws = 0;
  for (let i = 0; i < n; i++) { const r = new RNG(`p${i}`), A = ship(ca, 0, 0, r.next() * 6.28, ka), an = r.next() * 6.28, B = ship(cb, Math.sin(an) * 180, Math.cos(an) * 180, r.next() * 6.28, kb), f = fight(A, B, sa, sb, `f${i}`); wins += f.win === A; draws += !f.win; t += f.t; rakes += f.rakes; vol += f.volleys; still += f.still; fled += !!f.fled; }
  return { win: wins / n, draw: draws / n, time: t / n, rake: rakes / vol, volleys: vol / n, still: still / t, fled: fled / n };
};

describe('ships in battle', () => {
  const rows = { even: series('brig', 'brig', 0.6, 0.6), skill: series('brig', 'brig', 0.95, 0.2), small: series('sloop', 'frigate', 0.9, 0.5), line: series('frigate', 'ship_of_the_line', 0.9, 0.5), trader: series('brigantine', 'merchantman', 0.6, 0.2, 60, 'nemesis', 'merchant') };
  if (process.env.SEAFIGHT_OUT) writeFileSync(process.env.SEAFIGHT_OUT, JSON.stringify(rows, null, 1));
  it('never turn faster than their class allows, and never spin at rest', () => {
    const e = ship('first_rate', 0, 0, 0, 'navy'), foe = ship('sloop', 60, 0, 0, 'pirate'), rng = new RNG(2); e.speed = 0;
    for (let i = 0; i < 300; i++) { const h = e.heading; sailFoe(e, foe, 0.1, { wind: { dir: 1, speed: 14 }, skill: 0.6, rng }); expect(Math.abs(Math.atan2(Math.sin(e.heading - h), Math.cos(e.heading - h)))).toBeLessThan(SHIP_BY_ID.get('first_rate').turn * 0.056); }
  });
  it('are decided, evenly matched, in a few minutes', () => { const r = rows.even; expect(r.win).toBeGreaterThan(0.3); expect(r.win).toBeLessThan(0.7); expect(r.draw).toBeLessThan(0.15); expect(r.time).toBeGreaterThan(40); expect(r.time).toBeLessThan(260); expect(r.still).toBeLessThan(0.1); });
  it('reward the better captain, who finds the stern', () => { expect(rows.skill.win).toBeGreaterThan(rows.even.win + 0.1); expect(rows.even.rake).toBeGreaterThan(0.03); expect(rows.even.rake).toBeLessThan(0.4); });
  it('do not let a sloop shoot down a frigate by standing up to her', () => { expect(rows.small.win).toBeLessThan(0.25); });
  it('see traders run and warships stand', () => { expect(rows.trader.win).toBeGreaterThan(0.8); expect(wouldRun({ kind: 'merchant', hull: 50, hullMax: 100, crew: 9, crewMax: 10 })).toBe(true); expect(wouldRun({ kind: 'navy', hull: 50, hullMax: 100, crew: 9, crewMax: 10 })).toBe(false); expect(wouldRun({ kind: 'nemesis', hull: 5, hullMax: 100 })).toBe(false); });
  it('keep off the land', () => {
    const e = ship('brig', 0, 0, 0, 'navy'), foe = ship('sloop', 0, 300, 0, 'pirate'), rng = new RNG(5), shoal = (x, z) => Math.hypot(x, z - 150) < 60; let bad = 0; foe.speed = 0;
    for (let i = 0; i < 900; i++) { sailFoe(e, foe, 0.1, { wind: { dir: Math.PI, speed: 14 }, skill: 0.5, rng, shoal }); bad += shoal(e.x, e.z); } expect(bad).toBe(0);
  });
});

describe('breaking off', () => {
  it('ends the fight for a captain who outruns her, and only for him', () => {
    const run = (speed) => { const c = {}; let d = 500; for (let t = 0; t < 120; t += 0.05) { d += speed * 0.05; if (drawnClear(c, d, 0.05)) return { t, d }; } return null; };
    const slow = run(3); expect(slow.d).toBeGreaterThan(ESCAPE_RANGE); expect(slow.t).toBeGreaterThan(40);
    expect(run(-2)).toBeNull(); expect(run(0)).toBeNull();
  });
  it('does not mistake two ships closing from far off for a chase given up', () => {
    const c = {}; let d = 780, gone = false; for (let t = 0; t < 60 && d > 100; t += 0.05) { d -= 6 * 0.05; gone ||= drawnClear(c, d, 0.05); } expect(gone).toBe(false);
  });
});
