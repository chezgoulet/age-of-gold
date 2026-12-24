import { describe, it, expect } from 'vitest';
import { buildWaterfront, QUAY } from '../src/render/waterfront.js';
import { Kit } from '../src/render/architecture.js';
import { RNG } from '../src/core/rng.js';
describe('the waterfront', () => {
  for (const id of ['port_royale', 'havana', 'tortuga', 'antigua']) it(`keeps ${id}'s quays full but passable`, () => {
    const k = new Kit(), props = [], f = { add: (...a) => { props.push(a); return f; } }, c = buildWaterfront(k, f, { portId: id }, { wealth: 3 }, new RNG(id, 'quay'));
    expect(props.length).toBeGreaterThan(8); for (const g of k.parts.values()) { expect(g.p.every(Number.isFinite)).toBe(true); expect(Math.max(...g.i)).toBeLessThan(g.p.length / 3); }
    // A captain 0.35 m wide can cross each quay from the town to the water's edge.
    for (const s of [-1, 1]) { const free = (x, z) => x >= QUAY.x0 && x <= QUAY.x1 && z >= QUAY.z0 && z <= QUAY.z1 && !c.some((o) => Math.hypot(o.x - s * x, o.z - z) < o.r + 0.35), seen = new Set(), todo = []; for (let x = 6; x < 19; x += 0.5) if (free(x, 44.5)) todo.push([x, 44.5]);
      let out = false; while (todo.length && !out) { const [x, z] = todo.pop(), key = `${x},${z}`; if (seen.has(key) || !free(x, z)) continue; seen.add(key); if (z > 59) out = true; todo.push([x + 0.5, z], [x - 0.5, z], [x, z + 0.5], [x, z - 0.5]); } expect(out).toBe(true); }
  });
});
