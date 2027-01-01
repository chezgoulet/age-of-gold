import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { muster, stations } from '../src/render/shipcrew.js';

// A flat waist 1 m up, a quarterdeck 2.4 m up aft of z = -5 with one steep break between.
const deck = { floorAt: (x, z) => (Math.abs(x) > 3 ? 9 : z < -5 ? 2.4 : 1), clearings: () => { const out = []; for (let z = -11; z < 11; z += 1.7) for (const x of [-1.8, 0, 1.8]) out.push([x, z, deck.floorAt(x, z)]); return out; }, gunPorts: (s) => [[s * 2.9, 1.8, 0], [s * 2.9, 1.8, 4], [s * 2.9, -1.2, 2]] };
describe('hands on deck', () => {
  it('are as many as the crew allows, and never none while a soul is aboard', () => {
    expect(muster(30, 80, 80)).toBeGreaterThan(muster(30, 20, 80)); expect(muster(45, 100, 100)).toBeGreaterThan(muster(15, 100, 100)); expect(muster(15, 1, 100)).toBeGreaterThan(0); expect(muster(60, 500, 100)).toBeLessThanOrEqual(14);
  });
  it('steer from aft, keep apart, and never walk up a wall', () => {
    const s = stations(deck, new RNG(3, 'hands')); expect(s.helm.z).toBeLessThan(-9);
    for (const a of s.stand) for (const b of s.stand) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1.4);
    expect(s.walks.length).toBeGreaterThan(3); for (const [a, b] of s.walks) expect(Math.abs(deck.floorAt(a.x, a.z) - deck.floorAt(b.x, b.z))).toBeLessThan(0.4);
  });
  it('man only the guns they can reach, facing out over the side engaged', () => {
    const { guns } = stations(deck, new RNG(3, 'hands')); expect(guns[1].length).toBe(2); expect(guns[-1].length).toBe(2);
    for (const side of [1, -1]) for (const g of guns[side]) { expect(Math.sign(g.x)).toBe(side); expect(Math.sin(g.yaw)).toBeCloseTo(side); }
  });
});
