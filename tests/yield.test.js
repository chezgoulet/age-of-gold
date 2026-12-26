import { describe, it, expect } from 'vitest';
import { givesUp, sailFoe, makeOff, sated } from '../src/sim/seafight.js';

const held = (e, d, secs = 60) => { for (let t = 0; t < secs; t += 0.1) if (givesUp(e, d, 0.1, 260)) return t; return null; };
const beaten = (o = {}) => ({ kind: 'pirate', fleeing: true, hull: 12, hullMax: 100, crew: 30, crewMax: 40, ...o });
describe('a beaten ship', () => {
  it('gives up when she cannot shake off her pursuer, and sooner the closer he is', () => { const far = held(beaten(), 200), near = held(beaten(), 80); expect(far).toBeLessThan(25); expect(near).toBeLessThan(far); });
  it('does not while she is drawing away, still sound, or sworn to kill you', () => { expect(held(beaten(), 400)).toBe(null); expect(held(beaten({ hull: 60 }), 100)).toBe(null); expect(held(beaten({ fleeing: false }), 100)).toBe(null); expect(held(beaten({ kind: 'nemesis' }), 100)).toBe(null); });
  it('says so once, and lies still', () => { const e = beaten({ shipClass: 'sloop', x: 0, z: 0, heading: 0, way: 8 }); held(e, 80); expect(e.yielded).toBe(true); expect(givesUp(e, 80, 1, 260)).toBe(false); for (let i = 0; i < 400; i++) sailFoe(e, { x: 0, z: -80, heading: 0, speed: 5 }, 0.05, { wind: { dir: 1, speed: 12 }, rng: { next: () => 0.5 } }); expect(e.speed).toBeLessThan(0.1); });
});
describe('a ship that has thrown you off her deck', () => {
  it('makes off with your purse and leaves you be for a good while', () => { const e = { ai: { mode: 'hunt' } }; expect(sated(e, 10)).toBe(false); makeOff(e, 10); expect(e.ai.mode).toBe('flee'); expect(sated(e, 300)).toBe(true); expect(sated(e, 311)).toBe(false); });
});
