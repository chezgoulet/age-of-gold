import { describe, it, expect } from 'vitest';
import { advance, finish } from '../src/core/steps.js';
import { generateTownLayout } from '../src/render/port.js';
import { plantIsland, plantSteps } from '../src/render/foliage.js';

describe('builds in steps', () => {
  it('stop when their time is up, and finish what they started', () => {
    let n = 0; const work = (function* () { for (let i = 0; i < 50; i++) { const end = performance.now() + 1; while (performance.now() < end); n++; yield; } return 'done'; })();
    expect(advance(work, 5).done).toBe(false); expect(n).toBeLessThan(20); expect(finish(work)).toBe('done'); expect(n).toBe(50);
  });
  it('plant the same island in pieces as in one go', () => {
    const l = generateTownLayout({ id: 'barbados', size: 3, wealth: 0.6, owner: 'England' }), g = plantSteps(l, { distant: true }); let s, pauses = 0; do { s = advance(g, 0); pauses++; } while (!s.done);
    expect(pauses).toBeGreaterThan(20); expect(s.value).toEqual(plantIsland(l, { distant: true }));
  }, 30000);
});
