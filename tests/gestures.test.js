import { describe, expect, it } from 'vitest';
import { GESTURES } from '../src/render/poses.js';
import { TALK } from '../src/render/people.js';

describe('talking with the hands', () => {
  it('begins and ends as people stand, so any gesture can follow any', () => {
    for (const [name, g] of Object.entries(GESTURES)) { expect(TALK).toContain(name); for (const u of [0, 1]) expect(g.at(u).k).toBe(0); expect(g.at(0.5).k).toBe(1); }
  });
  it('asks for nothing an arm cannot reach, and never jumps', () => {
    for (const g of Object.values(GESTURES)) for (const s of ['l', 'r']) { let was = null; for (let u = 0; u <= 1; u += 1 / 120) {
      const h = g.at(u)[s]; if (!h) continue; expect(Math.hypot(h.at[0] - 0.19, h.at[1] - 1.44, h.at[2])).toBeLessThan(0.58); if (was) expect(Math.hypot(...h.at.map((v, i) => v - was[i]))).toBeLessThan(0.03); was = h.at;
    } }
  });
  it('has the plain manner between the others', () => { expect(TALK.filter((t) => t === 'talk').length).toBeGreaterThanOrEqual(2); });
});
