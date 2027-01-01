import { describe, expect, it } from 'vitest';
import { gunGeometry, measurePorts, portsFor } from '../src/render/gunports.js';
import { SHIPS } from '../src/sim/content.js';

// A plain slab-sided hull, four metres out on either hand.
const slab = [-1, 1].map((s) => ({ positions: [s * 4, -2, -20, s * 4, -2, 20, s * 4, 9, 20, s * 4, 9, -20], indices: [0, 1, 2, 0, 2, 3] }));
describe('gunports', () => {
  it('gives every armed class guns, no two in one port, and never more than she carries', () => {
    for (const cls of SHIPS) for (const hull of ['fluyt', 'galleon', 'merchant', 'frigate']) {
      const n = Math.min(24, Math.ceil((cls.maxGuns || 0) / 2)), ports = portsFor(hull, n);
      expect(ports.length).toBeLessThanOrEqual(n); if (n) expect(ports.length).toBeGreaterThan(0);
      expect(new Set(ports.map(String)).size).toBe(ports.length);
    }
  });
  it('runs the guns out through the side, not over it or inside it', () => {
    for (const hull of ['fluyt', 'galleon', 'merchant', 'frigate']) {
      const ports = portsFor(hull, 24), g = gunGeometry(hull, ports, measurePorts(hull, slab));
      expect(g.positions.every(Number.isFinite)).toBe(true); expect(g.muzzles[1].length).toBe(ports.length);
      for (const side of [-1, 1]) for (const [x] of g.muzzles[side]) { expect(x).toBeGreaterThan(4.4); expect(x).toBeLessThan(5); }
    }
  });
});
