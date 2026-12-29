import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { STRIDE } from '../src/render/people.js';

describe('feet keep time with the ground', () => {
  it('knows the ground speed of every gait, slowest to fastest', () => {
    expect(STRIDE.crouchWalk).toBeLessThan(STRIDE.walk); for (const g of ['wheel', 'workCarry']) expect(STRIDE[g]).toBe(STRIDE.walk); // the same legs under a load
    expect(STRIDE.walk).toBeLessThan(STRIDE.run); expect(STRIDE.run).toBeLessThan(STRIDE.sprint);
  });
  it('plays the captain\u2019s jog and sprint near their natural rate', () => {
    for (const [v, gait] of [[5.2, 'run'], [5.2 * 1.65, 'sprint']]) { const rate = v / (STRIDE[gait] * 1.056); expect(rate).toBeGreaterThan(0.75); expect(rate).toBeLessThan(1.25); }
  });
  it('lets town life, not the crowd, decide what its people are doing', () => {
    expect(readFileSync('src/render/townlife.js', 'utf8')).toMatch(/character\.auto = false/);
  });
});
