// Two surfaces close together, thirteen kilometres from the middle of the map: the nearer has to win.
import { describe, it, expect } from 'vitest';
import { Matrix, Vector3 } from '@babylonjs/core';
import { boundless } from '../src/render/depth.js';

const f = Math.fround;
/** Depth as a graphics card finds it: every step rounded to single precision. */
const depth = (M, p) => { const c = (k) => f(f(f(f(M.m[k] * p.x) + f(M.m[4 + k] * p.y)) + f(M.m[8 + k] * p.z)) + M.m[12 + k]); return c(2) / c(3); };
describe('depth far from the middle of the map', () => {
  it('puts the nearer of two surfaces in front from every side', () => {
    const lens = Matrix.PerspectiveFovLH(0.9, 1.78, 0.4, 12000, true), wide = new Matrix(); boundless(lens, 0.4, true, wide); const wrong = { old: 0, now: 0 }; let n = 0;
    for (let a = 0; a < 6.28; a += 0.05) for (let k = 0; k < 20; k++) {
      const at = new Vector3(12983.4 + k * 0.137, 3.2, 7306.1 - k * 0.091), way = new Vector3(Math.sin(a), 0, Math.cos(a)), eye = at.subtract(way.scale(9)), view = Matrix.LookAtLH(eye, at, Vector3.Up());
      const r = (v) => ({ x: f(v.x), y: f(v.y), z: f(v.z) }), near = r(at.subtract(way.scale(0.006))), far = r(at); n++;
      for (const [key, P] of [['old', lens], ['now', wide]]) { const M = view.multiply(P); if (!(depth(M, near) < depth(M, far))) wrong[key]++; }
    }
    expect(wrong.now).toBe(0); expect(wrong.old).toBeGreaterThan(n * 0.02);
  });
});
