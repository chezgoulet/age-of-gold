import { applyDamage } from '../src/sim/combat.js';
import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { Volley, lay, scatter, hullOf, battery, elevationFor, carry, trace } from '../src/sim/gunnery.js';
import { resolveBroadside } from '../src/sim/combat.js';
const HULL = hullOf({ length: 34, beam: 9 });
/** Fire many ten-gun broadsides at a ship crossing at `way`; return the share of balls that strike. */
function rate({ d = 100, way = 0, steady = 0, type = 'round', turnAfter = false, swing = 0, lead = 1, accuracy = 0.55, high = 0 }) {
  const rng = new RNG(5); let hit = 0, n = 0; const zones = {};
  for (let k = 0; k < 60; k++) {
    const foe = { x: d, z: 0, heading: 0, way }, s = scatter({ accuracy, steady }), ports = Array.from({ length: 10 }, (_, i) => [0, 2, (i - 4.5) * 2]), was = { ...foe };
    const v = new Volley({ ports, type, foe, hull: HULL, rng, aim: (p) => { const l = lay(p, turnAfter ? { ...was, x: foe.x, z: foe.z } : foe, type, { lead, y0: 2, hull: HULL, high }); return { ...l, elev: l.elev + swing, scatter: s }; } });
    for (let t = 0; t < 8 && !v.done; t += 1 / 60) { if (turnAfter) { foe.heading += 0.5 / 60; foe.way = Math.max(0, foe.way - 6 / 60); } foe.x += Math.sin(foe.heading) * foe.way / 60; foe.z += Math.cos(foe.heading) * foe.way / 60; v.update(1 / 60, (p) => ({ x: p[0], y: p[1], z: p[2] })); }
    hit += v.landed.length; n += 10; for (const l of v.landed) zones[l.zone] = (zones[l.zone] || 0) + 1;
  }
  return { hits: hit / n, zones };
}
describe('gunnery', () => {
  it('lays a gun so the ball falls where it was meant to', () => {
    for (const d of [40, 120, 240]) for (const type of ['round', 'chain']) { const e = elevationFor(type, 2, d, 1.5); expect(Math.abs(carry(type, e, 2, d).y - 1.5)).toBeLessThan(0.6); }
    expect(elevationFor('round', 2, 240)).toBeGreaterThan(elevationFor('round', 2, 80));
    expect(carry('grape', 0.1, 2, 100).v).toBeLessThan(carry('round', 0.1, 2, 100).v * 0.75);
  });
  it('rewards closing the range, steadying the guns and a level deck', () => {
    const near = rate({ d: 60 }).hits, mid = rate({ d: 110 }).hits, far = rate({ d: 230 }).hits, held = rate({ d: 110, steady: 1 }).hits, off = rate({ d: 110, steady: 1, swing: 0.03 }).hits;
    if (process.env.SHOW) console.log({ near, mid, far, held, off, chain: rate({ d: 110, type: 'chain' }), grape: rate({ d: 50, type: 'grape' }), low: rate({ d: 70, steady: 1, high: -3 }).zones, high: rate({ d: 70, steady: 1, high: 9 }).zones });
    expect(near).toBeGreaterThan(mid); expect(mid).toBeGreaterThan(far); expect(held).toBeGreaterThan(mid + 0.12); expect(off).toBeLessThan(held - 0.25);
    expect(mid).toBeGreaterThan(0.35); expect(mid).toBeLessThan(0.75); expect(far).toBeLessThan(0.4);
  });
  it('needs lead against a moving ship, and a ship that turns away spoils the lay', () => {
    const led = rate({ d: 150, way: 11, steady: 1 }).hits, not = rate({ d: 150, way: 11, steady: 1, lead: 0 }).hits, dodged = rate({ d: 190, way: 11, steady: 1, turnAfter: true }).hits, still = rate({ d: 190, way: 11, steady: 1 }).hits;
    if (process.env.SHOW) console.log({ led, not, dodged, still });
    expect(led).toBeGreaterThan(not + 0.1); expect(still).toBeGreaterThan(dodged);
  });
  it('aims low to hole her and high to cripple her', () => {
    const low = rate({ d: 70, steady: 1, high: -3 }).zones, high = rate({ d: 70, steady: 1, high: 9 }).zones;
    expect(low.low || 0).toBeGreaterThan((low.rig || 0) * 3); expect(high.rig || 0).toBeGreaterThan(high.hull || 0);
    const ship = () => ({ classId: 'frigate', hull: 400, hullMax: 400, sails: 1, crew: 100, heading: 0 }), a = ship(), b = ship(), o = { range: 70, shots: 6, rng: new RNG(2), bearing: Math.PI / 2 };
    resolveBroadside(null, ship(), a, 'round', { ...o, landed: Array(6).fill({ zone: 'low' }) }); resolveBroadside(null, ship(), b, 'round', { ...o, landed: Array(6).fill({ zone: 'rig' }) });
    expect(a.flooding).toBeGreaterThan(0.1); expect(b.flooding || 0).toBe(0); expect(b.sails).toBeLessThan(a.sails); expect(a.hull).toBeLessThan(b.hull);
    const c = ship(); expect(resolveBroadside(null, ship(), c, 'round', { ...o, landed: [] }).hits).toBe(0); expect(c).toEqual(ship());
  });
  it('knows which side bears, and the drawn path agrees with the shot', () => {
    expect(battery({ x: 0, z: 0, heading: 0 }, { x: 50, z: 0 })).toMatchObject({ side: 1, bears: true }); expect(battery({ x: 0, z: 0, heading: 0 }, { x: -50, z: 5 }).side).toBe(-1); expect(battery({ x: 0, z: 0, heading: 0 }, { x: 3, z: 50 }).bears).toBe(false);
    const foe = { x: 120, z: 0, heading: 0, way: 9 }, from = { x: 0, y: 2, z: 0 }; expect(trace(from, lay(from, foe, 'round', { y0: 2, hull: HULL }), 'round', { x: 0, z: 0 }, foe, HULL).hit).toBeTruthy();
    const l = lay(from, foe, 'round', { y0: 2, hull: HULL }); expect(trace(from, { ...l, elev: l.elev - 0.06 }, 'round', { x: 0, z: 0 }, foe, HULL).hit).toBeNull();
  });
});

describe('armour', () => {
  it('counts for other captains, whichever name their class goes by', () => {
    const w = { events: { emit() {} } }, hurt = (key, id) => { const t = { [key]: id, hull: 1000, hullMax: 1000, crew: 50, sails: 1 }; return applyDamage(w, t, 100, 'round', { rng: { next: () => 0.9 } }).hull; };
    expect(hurt('shipClass', 'ship_of_the_line')).toBe(hurt('classId', 'ship_of_the_line')); expect(hurt('shipClass', 'ship_of_the_line')).toBeLessThan(hurt('shipClass', 'sloop') * 0.8);
  });
});
