import { describe, it, expect } from 'vitest';
import { PORTS } from '../src/sim/content.js';
import { generateTownLayout, walkHeightAt } from '../src/render/port.js';
import { frontOf } from '../src/render/townplan.js';

const layouts = PORTS.map((p) => [p, generateTownLayout(p)]);
describe('town plans', () => {
  it('is deterministic', () => { const p = PORTS[0], a = generateTownLayout(p), b = generateTownLayout(p); expect(a.buildings).toEqual(b.buildings); });
  it('varies from town to town', () => {
    const towns = layouts.filter(([, l]) => l.plan.squares.length), key = (l) => l.buildings.filter((b) => !b.house).map((b) => `${b.x | 0},${b.z | 0}`).join();
    expect(new Set(towns.map(([, l]) => l.plan.name)).size).toBe(4); expect(new Set(towns.map(([, l]) => key(l))).size).toBeGreaterThan(towns.length * 0.8);
  });
  it.each(layouts.map(([p, l]) => [p.id, l]))('%s stands on dry level ground with doors you can reach', (id, l) => {
    const B = l.buildings.filter((b) => !b.open);
    for (const a of B) {
      const f = frontOf(a, 0, 1.4); expect(walkHeightAt(l, f.x, f.z), `${a.id} door`).toBeGreaterThan(1.4);
      expect(B.some((b) => b !== a && Math.abs(f.x - b.x) < b.w / 2 && Math.abs(f.z - b.z) < b.d / 2), `${a.id} door blocked`).toBe(false);
      for (const b of B) if (a !== b) expect(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.z - b.z) >= (a.d + b.d) / 2, `${a.id} overlaps ${b.id}`).toBe(true);
      expect(Math.abs(a.x) < a.w / 2 + 2 && a.z + a.d / 2 > 30, `${a.id} on the harbour road`).toBe(false);
    }
    expect(l.houses.length).toBeGreaterThanOrEqual(l.plan.squares.length ? 12 : 6);
  });
});
