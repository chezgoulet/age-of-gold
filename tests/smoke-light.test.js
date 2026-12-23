import { describe, it, expect } from 'vitest';
import { smokeLight } from '../src/render/naval.js';
const c = (r, g, b) => ({ r, g, b });
describe('powder smoke', () => {
  const noon = smokeLight({ sunColor: c(1, 0.95, 0.86), zenith: c(0.075, 0.215, 0.56), horizon: c(0.5, 0.68, 0.86), night: 0 });
  const dusk = smokeLight({ sunColor: c(0.5, 0.25, 0.1), zenith: c(0.09, 0.12, 0.33), horizon: c(0.9, 0.5, 0.3), night: 0.4 });
  const night = smokeLight({ sunColor: c(0.03, 0.015, 0.006), zenith: c(0.0055, 0.011, 0.03), horizon: c(0.022, 0.04, 0.078), night: 1 });
  it('is white at noon, warm at dusk and dim but not lost at night', () => {
    for (const v of noon) expect(v).toBeCloseTo(1, 1);
    expect(dusk[0]).toBeGreaterThan(dusk[2] * 1.15); expect(dusk[0]).toBeGreaterThan(0.35);
    expect(Math.max(...night)).toBeLessThan(0.35); expect(Math.min(...night)).toBeGreaterThan(0.05);
  });
});
