import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { taleOf, hearTale, heardTales, tellsTales, TALE_COUNT } from '../src/sim/tales.js';
import { PORTS } from '../src/sim/content.js';
import { strikeAngle, penetration, resolveBroadside } from '../src/sim/combat.js';
import { RNG } from '../src/core/rng.js';

const make = () => { const w = new World({ seed: 4, eraId: '1680', player: { name: 'T', specialty: 'Navigation', nation: 'England' } }); w.giveStartingShip('brig'); return w; };
describe('tales of the Main', () => {
  it('every settlement has its own story, long enough to be one', () => {
    expect(TALE_COUNT).toBe(PORTS.length); const seen = new Set();
    for (const p of PORTS) { const t = taleOf(p.id); expect(t, p.id).toBeTruthy(); expect(t.text.split(' ').length, p.id).toBeGreaterThan(60); seen.add(t.title); } expect(seen.size).toBe(TALE_COUNT);
  });
  it('lift the crew once, stay in the log, and make a name at the end', () => {
    const w = make(); w.ship.morale = 50; const fame = w.player.fame, port = w.ports.tortuga, a = hearTale(w, port), b = hearTale(w, port);
    expect(a.fresh).toBe(true); expect(b.fresh).toBe(false); expect(w.ship.morale).toBe(53); expect(heardTales(w).length).toBe(1);
    for (const p of PORTS) hearTale(w, w.ports[p.id]); expect(heardTales(w).length).toBe(TALE_COUNT); expect(w.player.fame - fame).toBe(7);
    expect(tellsTales('priest')).toBe(true); expect(tellsTales('guard')).toBe(false);
  });
});
describe('where the shot strikes', () => {
  it('reads the angle from the line of fire', () => { // target heading north
    expect(strikeAngle(0, 0)).toBe('stern'); expect(strikeAngle(Math.PI, 0)).toBe('bow'); expect(strikeAngle(Math.PI / 2, 0)).toBe('square'); expect(strikeAngle(Math.PI / 4, 0)).toBe('glancing'); expect(strikeAngle(undefined, 0)).toBe('square');
  });
  it('punches at close range and bounces off thick oak far away', () => {
    expect(penetration(20, 200, 4)).toBe(1); expect(penetration(180, 200, 32)).toBe(0.6); expect(penetration(180, 200, 32, 'stern')).toBeGreaterThan(penetration(180, 200, 32));
  });
  it('makes a rake worth sailing for, and a slant worth lying at', () => {
    const run = (bearing) => { let hull = 0, crew = 0; const rng = new RNG(9); for (let i = 0; i < 300; i++) { const t = { classId: 'frigate', hull: 1e4, hullMax: 1e4, crew: 1e4, heading: 0, sails: 1 }; const r = resolveBroadside(null, { classId: 'frigate', hull: 1, hullMax: 1 }, t, 'round', { range: 60, shots: 14, rng, bearing }); hull += r.hull; crew += r.crew; } return { hull, crew }; };
    const beam = run(Math.PI / 2), stern = run(0), slant = run(Math.PI / 4);
    expect(stern.crew).toBeGreaterThan(beam.crew * 1.7); expect(stern.hull).toBeGreaterThan(beam.hull * 1.1); expect(slant.hull).toBeLessThan(beam.hull * 0.85);
  });
});
