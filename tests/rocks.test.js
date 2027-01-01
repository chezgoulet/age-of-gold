import { describe, it, expect } from 'vitest';
import { closeHoles } from '../src/render/rocks.js';
describe('scanned rocks', () => {
  it('have their cracks closed and their open base left alone', () => {
    // A cube without its lid, each face with its own corners as a scan has.
    const c = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [0, 4, 7, 3], [1, 2, 6, 5]], p = [], i = [];
    for (const f of faces) { const b = p.length / 3; for (const v of f) p.push(...c[v]); i.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const fill = closeHoles({ positions: p, indices: i }); expect(fill.length).toBe(6); expect(new Set(fill.map((v) => p[v * 3 + 1]))).toEqual(new Set([1]));
    const [a, b, d] = fill.slice(0, 3).map((v) => p.slice(v * 3, v * 3 + 3)), n = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]); expect(n).toBeGreaterThan(0); // faces up, like the faces round it
    const q = p.map((v, k) => (k % 3 === 1 ? 1 - v : v)); expect(closeHoles({ positions: q, indices: i }).length).toBe(0);
  });
});
