import { describe, it, expect } from 'vitest';
import { skirt, standsClear } from '../src/sim/skirt.js';

const G = 0.35;
const walk = (obstacles, from, dir, secs = 6, clutter = []) => {
  const pos = { ...from }, memo = {}, step = 5.2 / 60, clear = standsClear(obstacles, clutter, G);
  for (let t = 0; t < secs * 60; t++) {
    const dx = dir.x * step, dz = dir.z * step, r = skirt(clear, pos, dx, dz, memo); let x = pos.x + (r ? r.x : dx), z = pos.z + (r ? r.z : dz);
    for (const o of obstacles) { const hw = o.w / 2 + G, hd = o.d / 2 + G, ox = x - o.x, oz = z - o.z; if (Math.abs(ox) < hw && Math.abs(oz) < hd) { if (Math.abs(ox) / hw > Math.abs(oz) / hd) x = o.x + Math.sign(ox || 1) * hw; else z = o.z + Math.sign(oz || 1) * hd; } }
    for (const c of clutter) { const ox = x - c.x, oz = z - c.z, d = Math.hypot(ox, oz), R = c.r + 0.35; if (d < R && d > 1e-4) { x = c.x + ox / d * R; z = c.z + oz / d * R; } }
    pos.x = x; pos.z = z;
  }
  return pos;
};

describe('walking into things', () => {
  const trestle = { x: 0, z: 5, w: 3, d: 0.6 };
  it('goes round a trestle met square on, by the nearer end', () => { const a = walk([trestle], { x: 0.4, z: 0 }, { x: 0, z: 1 }); expect(a.z).toBeGreaterThan(10); expect(a.x).toBeGreaterThan(1); expect(walk([trestle], { x: -0.4, z: 0 }, { x: 0, z: 1 }).x).toBeLessThan(-1); });
  it('works from every side', () => { for (const [x, z] of [[1, 0], [-1, 0], [0, -1]]) { const o = { x: x * 5, z: z * 5, w: 2, d: 2 }, a = walk([o], { x: 0, z: 0 }, { x, z }); expect(a.x * x + a.z * z).toBeGreaterThan(10); } });
  it('turns back when the nearer end is against a house', () => { const house = { x: 7, z: 5, w: 11, d: 11 }, a = walk([trestle, house], { x: 0.6, z: 0 }, { x: 0, z: 1 }, 10); expect(a.z).toBeGreaterThan(8); });
  it('is not held in the notch between two stakes', () => { const stakes = [0, 1, 2, 3, 4].map((i) => ({ x: 3.1 + i * 0.75, z: 5, r: 0.5 })); for (const x of [3.5, 4.2, 4.6, 5.7]) expect(walk([], { x, z: 0 }, { x: 0, z: 1 }, 6, stakes).z, x).toBeGreaterThan(10); });
  it('is still stopped by a wall', () => { const a = walk([{ x: 0, z: 5, w: 20, d: 1 }], { x: 1, z: 0 }, { x: 0, z: 1 }); expect(a.z).toBeLessThan(5); expect(a.x).toBeCloseTo(1); });
});
