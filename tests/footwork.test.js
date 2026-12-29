import { describe, expect, it } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Footwork } from '../src/render/footwork.js';

describe('fencers\u2019 feet', () => {
  const pair = () => { let s = 9; return new Footwork(new Vector3(0, 1, 0), new Vector3(0, 1, 2.2), () => (s = (s * 16807) % 2147483647) / 2147483647); };
  const gap = (f) => Math.hypot(f.at[1].x - f.at[0].x, f.at[1].z - f.at[0].z);
  it('goes in behind a cut and out again, and gives ground when hit', () => {
    const f = pair(); f.wait = [99, 99]; for (let i = 0; i < 90; i++) f.update(1 / 60); const g0 = gap(f); f.lunge(0); let least = 9; for (let i = 0; i < 90; i++) { f.update(1 / 60); least = Math.min(least, gap(f)); } expect(g0 - least).toBeGreaterThan(0.5); expect(least).toBeCloseTo(1.35, 1); expect(Math.abs(gap(f) - g0)).toBeLessThan(0.02);
    f.recoil(1); let most = 0; for (let i = 0; i < 90; i++) { f.update(1 / 60); most = Math.max(most, gap(f)); } expect(most - g0).toBeGreaterThan(0.1);
  });
  it('never closes to touching, never wanders off, never jumps', () => {
    const f = pair(); let was = f.at.map((p) => p.clone());
    for (let i = 0; i < 6000; i++) { if (i % 23 === 0) f.lunge(i % 2, { gap: 1.08 }); if (i % 31 === 0) f.recoil((i + 1) % 2); f.update(1 / 60); expect(gap(f)).toBeGreaterThan(0.99); expect(gap(f)).toBeLessThan(3.2); f.at.forEach((p, k) => { expect(Vector3.Distance(p, was[k])).toBeLessThan(0.2); expect(Math.hypot(p.x, p.z - 1.1)).toBeLessThan(1.7); }); was = f.at.map((p) => p.clone()); }
  });
});
