import { describe, it, expect } from 'vitest';
import { buildWaterfront } from '../src/render/waterfront.js';
import { planQuays, deckAt, gateBlocks, atDock, PIER } from '../src/render/quays.js';
import { Kit } from '../src/render/architecture.js';
import { generateTownLayout, walkHeightAt } from '../src/render/port.js';
import { PORTS } from '../src/sim/content.js';
import { RNG } from '../src/core/rng.js';

describe('the waterfront', () => {
  it('is not the same at every port', () => {
    const kinds = {}; for (const p of PORTS) { const q = planQuays(p.id, p.type === 'village' || p.type === 'mission'); (kinds[q.kind] ||= []).push(p.id); }
    for (const k of ['royal', 'quays', 'long', 'wharves', 'strand', 'jetty']) expect(kinds[k]?.length, k).toBeGreaterThan(3);
  });
  it('leaves the flagship her berth on the east side of the pier', () => {
    for (const p of PORTS) for (const d of planQuays(p.id).decks) if (d.x0 > 0) expect(d.z1, p.id).toBeLessThanOrEqual(61);
  });
  it('keeps the landmarks on the shore clear of the quays', () => {
    for (const p of PORTS) { const l = generateTownLayout(p); for (const f of l.shore) for (const h of f.huts || f.houses || (f.pts ? [] : [f])) if (Number.isFinite(h.x)) for (const d of l.quay.decks) {
      const gap = Math.hypot(Math.max(d.x0 - h.x, 0, h.x - d.x1), Math.max(d.z0 - h.z, 0, h.z - d.z1)); expect(gap, `${p.id} ${f.kind}`).toBeGreaterThan(4); } }
  });
  it('keeps the way back to the ship open all along the dock, not just at the landing mark', () => {
    for (const p of PORTS) {
      const l = generateTownLayout(p), dock = l.points.dock, far = PIER.z1 - 1;
      expect(atDock(l, dock, dock.x, dock.z), p.id).toBe(true);
      expect(far - dock.z, `${p.id} pier runs beyond the junction`).toBeGreaterThan(12);
      for (const z of [(dock.z + far) / 2, far]) {
        expect(deckAt(l, 0, z), `${p.id} pier at ${z}`).toBeTruthy();
        expect(atDock(l, dock, 0, z), `${p.id} return zone at ${z}`).toBe(true);
      }
    }
  });
  it('gives villages no quay to stand on in thin air', () => {
    const l = generateTownLayout(PORTS.find((p) => p.type === 'village')); expect(deckAt(l, 12, 60)).toBe(null); expect(walkHeightAt(l, 12, 64)).toBeLessThan(0.5);
  });
  it('lets a captain walk from the pier to every deck and the town, past the cargo and through the gate', () => {
    for (const p of PORTS) {
      const l = generateTownLayout(p), k = new Kit(), props = [], f = { add: (...a) => { props.push(a); return f; } }, town = !l.isVillage && !l.isMission;
      const c = town ? buildWaterfront(k, f, l, { wealth: p.wealth }, new RNG(p.id, 'quay'), l.heightAt) : [];
      if (town) expect(props.length, p.id).toBeGreaterThan(8);
      for (const g of k.parts.values()) { expect(g.p.every(Number.isFinite)).toBe(true); expect(Math.max(...g.i)).toBeLessThan(g.p.length / 3); }
      const gates = gateBlocks(l.quay), free = (x, z) => Math.abs(x) < 34 && z > 38 && z < 84 && (deckAt(l, x, z) || walkHeightAt(l, x, z) > 0.4) && !c.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.35) && !gates.some((b) => Math.abs(b.x - x) < b.w / 2 + 0.35 && Math.abs(b.z - z) < b.d / 2 + 0.35);
      const seen = new Set(), todo = [[0, 50]]; while (todo.length) { const [x, z] = todo.pop(), key = `${x},${z}`; if (seen.has(key) || !free(x, z)) continue; seen.add(key); todo.push([x + 0.5, z], [x - 0.5, z], [x, z + 0.5], [x, z - 0.5]); }
      const reached = (t) => [...seen].some((s) => t(...s.split(',').map(Number)));
      expect(reached((x, z) => z < 39 && Math.abs(x) < 3), `${p.id} town`).toBe(true);
      for (const d of l.quay.decks) expect(reached((x, z) => x > d.x0 && x < d.x1 && z > d.z1 - 1.5 && z <= d.z1), `${p.id} deck ${d.x0}`).toBe(true);
    }
  });
});
