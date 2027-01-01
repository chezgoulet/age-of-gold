import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
describe('the trade wind', () => {
  it('blows all the year, and only a calm stops it', () => {
    const w = new World({ seed: 5, eraId: '1680' }); let least = 99;
    for (let i = 0; i < 9000; i++) { w.advance(1); const k = w.weather; if (k.calm > 0) w._quiet = i + 240; if (!(k.calm > 0) && i > (w._quiet || 200)) least = Math.min(least, k.windSpeed); }
    expect(least).toBeGreaterThan(8);
  });
});
