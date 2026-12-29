import { describe, it, expect } from 'vitest';
import { Kit } from '../src/render/architecture.js';
import { LAMP, lampPost, lampTurn } from '../src/render/streetlamps.js';

describe('street lamps', () => {
  it('lean over the nearest street, and into the square when there is none near', () => {
    const streets = [{ x0: 0, z0: -20, x1: 0, z1: 20 }];
    expect(lampTurn({ x: 3, z: 5 }, streets)).toBeCloseTo(-Math.PI / 2);
    expect(lampTurn({ x: -3, z: 5 }, streets)).toBeCloseTo(Math.PI / 2);
    expect(lampTurn({ x: 20, z: 50 }, streets, { x: 20, z: 0 })).toBeCloseTo(Math.PI);
  });
  it('hang the glass where the light is, inside its iron frame', () => {
    const k = new Kit(), panes = new Kit(); k.place(10, 2.2, 5, 1); panes.place(10, 2.2, 5, 1); lampPost(k, panes);
    const p = panes.parts.get('lamp').p, mid = [0, 1, 2].map((i) => { let lo = 1e9, hi = -1e9; for (let j = i; j < p.length; j += 3) { lo = Math.min(lo, p[j]); hi = Math.max(hi, p[j]); } return (lo + hi) / 2; });
    expect(mid[0]).toBeCloseTo(10 + LAMP.reach); expect(mid[1]).toBeCloseTo(2.2 + LAMP.y); expect(mid[2]).toBeCloseTo(5);
    expect([...k.parts.values(), ...panes.parts.values()].every((g) => g.p.every(Number.isFinite))).toBe(true);
  });
});
