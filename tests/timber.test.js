import { describe, it, expect } from 'vitest';
import { Kit, grainUV } from '../src/render/architecture.js';
const uvs = (k) => { const g = k.parts.get('timber'); return Array.from({ length: g.p.length / 3 }, (_, i) => ({ y: g.p[i * 3 + 1], u: g.uv[i * 2], v: g.uv[i * 2 + 1] })); };
describe('timber grain', () => {
  it('runs along a post, a pole and a tall box, not across them', () => {
    for (const make of [(k) => k.beam('timber', [0, 0, 0], [0, 3, 0], 0.1), (k) => k.cyl('timber', 2, 0, 1, 0.1, 0.08, 3, 8, undefined, false), (k) => k.box('timber', 0, 1.5, 0, 0.2, 3, 0.15, undefined, 'tu')]) {
      const k = new Kit(); make(k); const p = uvs(k);
      for (let f = 0; f < p.length; f += 4) { const q = p.slice(f, f + 4), lo = q.filter((c) => c.y < 1.5), hi = q.filter((c) => c.y > 1.5); expect(Math.abs(hi[0].u - lo[0].u)).toBeCloseTo(3 / 1.8, 1); expect(Math.max(...q.map((c) => c.v)) - Math.min(...q.map((c) => c.v))).toBeLessThan(1 / 29); }
    }
  });
  it('keeps each narrow face inside one strip of the scan', () => {
    for (let i = 0; i < 200; i++) { const g = grainUV(2, 0.1, i * 0.37), a = (1 - g.v1) * 29, b = (1 - g.v0) * 29; expect(Math.floor(a - 0.06)).toBe(Math.floor(b - 0.06)); }
  });
});
