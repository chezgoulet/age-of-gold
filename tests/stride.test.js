import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { STRIDE } from '../src/render/people.js';
import { GAITS } from '../src/render/gait.js';

describe('feet keep time with the ground', () => {
  it('knows the ground speed of every gait, slowest to fastest', () => {
    expect(STRIDE.crouchWalk).toBeLessThan(STRIDE.walk); for (const g of ['wheel', 'workCarry']) expect(STRIDE[g]).toBe(STRIDE.walk); // the same legs under a load
    expect(STRIDE.walk).toBeLessThan(STRIDE.run); expect(STRIDE.run).toBeLessThan(STRIDE.sprint);
  });
  it('gives the captain gaits natural ground speeds and cadence-locked strides', () => {
    for (const gait of ['walk', 'run', 'sprint']) {
      const g = GAITS[gait];
      expect(g.speed / g.cadence).toBeGreaterThan(0.5); // stride length in metres, speed / steps per second
      expect(g.frames / 30).toBeCloseTo(2 / g.cadence, 9);
    }
    for (const gait of ['run', 'sprint']) expect(STRIDE[gait]).toBe(GAITS[gait].speed);
    expect(GAITS.walk.speed).toBeGreaterThan(STRIDE.walk); // the captain's own stride is longer than the crowd walk clip
  });
  it('lets town life, not the crowd, decide what its people are doing', () => {
    expect(readFileSync('src/render/townlife.js', 'utf8')).toMatch(/character\.auto = false/);
  });
});
