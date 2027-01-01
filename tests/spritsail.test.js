import { expect, it } from 'vitest';
import { spritsailRoll } from '../src/render/spritsail.js';

it('rolls the spritsail close under its yard on every hull, closed at both ends', () => {
  for (const hull of ['fluyt', 'galleon', 'merchant', 'frigate']) {
    const { positions: P, normals: N, indices: I } = spritsailRoll(hull), ys = [], ends = [];
    for (let i = 0; i < P.length; i += 3) { ys.push(P[i + 1]); expect(Math.hypot(N[i], N[i + 1], N[i + 2])).toBeLessThan(1.01); }
    expect(P.concat(N).every(Number.isFinite)).toBe(true); expect(Math.max(...I)).toBeLessThan(P.length / 3); expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(1);
    for (let j = 0; j < 14; j++) ends.push([P[j * 3 + 1], P[j * 3 + 2]].join()); expect(new Set(ends).size).toBe(1);
  }
});
