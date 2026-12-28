import { it, expect } from 'vitest';
import { generateTownLayout } from '../src/render/port.js';
import { plantIsland, carpetAt } from '../src/render/foliage.js';
import { forestDensity } from '../src/render/terrain.js';
import { World } from '../src/sim/world.js';

it('lays low growth in carpets, with worn ground between', () => {
  let lo = 1, hi = 0; for (let x = 0; x < 120; x += 2) for (let z = 0; z < 120; z += 2) { const c = carpetAt(x, z); lo = Math.min(lo, c); hi = Math.max(hi, c); }
  expect(lo).toBeLessThan(0.15); expect(hi).toBeGreaterThan(0.6);
});
it('leaves no wide bare floor under the trees of Tortuga', () => {
  const w = new World({ seed: 5, eraId: '1660', player: { name: 'T', specialty: 'Navigation', nation: 'France' } }), L = generateTownLayout(w.ports.tortuga), low = plantIsland(L).filter((p) => /^(fern|aroid|sapling|heliconia|shrub|thicket|banana)/.test(p.sp)), cell = new Set(low.map((p) => `${Math.floor(p.x / 8)}:${Math.floor(p.z / 8)}`));
  let wood = 0, green = 0; for (let x = -200; x < 200; x += 8) for (let z = -200; z < 200; z += 8) { const y = L.heightAt(x + 4, z + 4); if (y < 3 || forestDensity(L.terra, x + 4, z + 4) < 0.7 || Math.hypot(L.heightAt(x + 8, z + 4) - L.heightAt(x, z + 4), L.heightAt(x + 4, z + 8) - L.heightAt(x + 4, z)) / 8 > 0.8) continue; wood++; if (cell.has(`${Math.floor(x / 8)}:${Math.floor(z / 8)}`)) green++; }
  expect(wood).toBeGreaterThan(100); expect(green / wood).toBeGreaterThan(0.9);
});
