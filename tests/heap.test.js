import { describe, expect, it } from 'vitest';
import { heap } from '../src/render/dressing.js';
describe('fruit in a basket', () => {
  it('lies on what is under it, whatever its size', () => {
    for (const fruit of [{ d: 0.049, h: 0.06, k: 1.35 }, { d: 0.1, h: 0.084, k: 1 }]) {
      const p = heap(fruit, [0.23, 0.17, 0.17]), w = fruit.d * fruit.k; expect(p.length).toBeGreaterThan(8); expect(p.length).toBeLessThan(80);
      for (const q of p.filter((e) => e.n)) expect(p.some((e) => e.n === q.n - 1 && Math.hypot(e.x - q.x, e.z - q.z) < w * 0.75)).toBe(true);
      for (const a of p) for (const b of p) if (a !== b && a.n === b.n) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(w * 0.95);
    }
  });
});
