import { describe, it, expect } from 'vitest';
import { nightGrade } from '../src/render/sky.js';
describe('night', () => {
  it('leaves the day alone and drains light and colour smoothly after sunset', () => {
    const d = nightGrade(0), n = nightGrade(1); expect(d.env).toBe(1); expect(d.shadows).toBeCloseTo(0); expect(d.saturation).toBe(14); expect(n.env).toBeLessThan(0.4); expect(n.env).toBeGreaterThan(0.15); expect(n.midtones).toBeLessThan(-10);
    for (let i = 1; i <= 20; i++) expect(nightGrade(i / 20).env).toBeLessThan(nightGrade((i - 1) / 20).env);
  });
});
