import { describe, expect, it } from 'vitest';
import { hostShot, portrait } from '../src/game/converse.js';
import { ofNation, theNation } from '../src/sim/nations.js';

const line = (p, a, b) => { const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z); };
describe('the eye in conversation', () => {
  const face = { x: 0, z: 0 };
  it('sets a portrait on the captain\u2019s side of the face, and keeps him out of it', () => {
    for (let a = 0; a < 6.28; a += 0.4) for (const d of [1.1, 1.6, 2.4]) {
      const c = { x: Math.sin(a) * d, z: Math.cos(a) * d }, e = portrait(face, c), r = Math.hypot(e.x, e.z);
      expect(r).toBeGreaterThan(0.95); expect(r).toBeLessThan(1.4); expect((e.x * c.x + e.z * c.z) / r / d).toBeGreaterThan(0.5); expect(line(c, e, face)).toBeGreaterThan(0.4);
    }
  });
  it('goes to the other side of a wall or a bystander', () => {
    const c = { x: 0, z: 2 }, open = portrait(face, c); expect(open.x).toBeGreaterThan(0);
    expect(portrait(face, c, { solid: (x) => x > 0.3 }).x).toBeLessThan(0); expect(portrait(face, c, { others: [{ x: 0.4, z: 0.6 }] }).x).toBeLessThan(0);
  });
});

describe('nations in a sentence', () => {
  it('takes the right article', () => { expect(ofNation('England')).toBe('an English'); expect(ofNation('Netherlands')).toBe('a Dutch'); expect(theNation('Netherlands')).toBe('the Netherlands'); expect(theNation('Spain')).toBe('Spain'); });
});

describe('a host indoors', () => {
  it('stands in the left of the picture, close enough to read a face', () => {
    const at = { x: 4, y: 0, z: 9, clone() { return { ...this }; } }, c = { root: { getDescendants: () => [], getAbsolutePosition: () => at } }, w = hostShot(c, { x: 1, y: 1.7, z: 4 }, 0.72, 16 / 9);
    expect(Math.hypot(w.eye.x - 4, w.eye.z - 9)).toBeCloseTo(1.75, 2);
    const f = [w.at.x - w.eye.x, w.at.z - w.eye.z], h = [4 - w.eye.x, 9 - w.eye.z], right = (h[0] * f[1] - h[1] * f[0]) / (h[0] * f[0] + h[1] * f[1]) / (Math.tan(0.36) * 16 / 9);
    expect(right).toBeLessThan(-0.4); expect(right).toBeGreaterThan(-0.52);
  });
});
