import { describe, it, expect } from 'vitest';
import { FFTOcean } from '../src/render/ocean.js';
import { furnishCommons } from '../src/render/commons.js';
import { Kit } from '../src/render/architecture.js';
import { appetite } from '../src/render/townlife.js';
import { RNG } from '../src/core/rng.js';

// The sea without its GPU half.
function sea(speed) {
  const o = Object.create(FFTOcean.prototype); Object.assign(o, { tile: 620, res: 64, rng: new RNG('ocean'), wind: { dir: 0.8, speed }, worldHeight: new Float32Array(4096) });
  o._allocSpectrum(); o._initSpectrum(); o._normalise(); o._evolve(3); o._fft2(o.sre, o.sim, true);
  for (let i = 0; i < 4096; i++) o.worldHeight[i] = o.sre[i] / 4096 * o.gain; return o;
}
const spread = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);

describe('the sea', () => {
  it('is made of swells, not a checkerboard of neighbouring peaks', () => {
    for (const speed of [9, 20, 32]) {
      const H = sea(speed).worldHeight; let c = 0, v = 0; for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const h = H[y * 64 + x]; c += h * H[y * 64 + (x + 1) % 64]; v += h * h; }
      expect(c / v, `${speed} kn`).toBeGreaterThan(0.1);
    }
  });
  it('keeps the height the wind asked for once sampled under a hull', () => {
    const o = sea(32), r = new RNG('s'), H = Array.from({ length: 1500 }, () => o._field(r.float(0, 620), r.float(0, 620), 620)); expect(spread(H)).toBeGreaterThan(0.7); expect(spread(H)).toBeLessThan(1.4);
  });
});

describe('village and mission commons', () => {
  const lay = (isVillage) => {
    const layout = { portId: 'x', isVillage, isMission: !isVillage, plateau: 70, lanterns: [{ x: 20, z: 20 }], buildings: [{ type: 'church', x: 0, z: -27, w: 13, d: 22 }, { type: 'shaman', x: 25, z: -10, w: 9, d: 9 }] };
    const clutter = [], seats = [], k = new Kit(), free = (x, z, r) => !layout.buildings.some((b) => Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r) && !(Math.abs(x) < 3 + r && z > -8);
    return { clutter, seats, k, layout, ...furnishCommons(k, layout, new RNG('x', 'c'), { heightAt: () => 2.2, free, clutter, seats }) };
  };
  it('gives a village its batey, fires, gardens and work', () => {
    const v = lay(true); expect(v.court).toBeTruthy(); expect(v.hearths.filter((h) => h.fire >= 1).length).toBeGreaterThan(1); expect(v.torches).toBeDefined();
    for (const t of ['court', 'plant', 'chat']) expect(v.spots.some((s) => s.type === t), t).toBe(true); expect(v.seats.length).toBeGreaterThan(5);
  });
  it('grows a port its food behind the last houses, clear of road and buildings', () => {
    const layout = { portId: 'x', isTown: true, plateau: 95, buildings: [{ type: 'church', x: 0, z: -27, w: 13, d: 22 }] }, clutter = [], free = (x, z, r) => !layout.buildings.some((b) => Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r) && !(Math.abs(x) < 3 + r && z > -8);
    const g = furnishCommons(new Kit(), layout, new RNG('x', 'g'), { heightAt: () => 2.2, free, clutter, seats: [] }); expect(g.beds.length).toBeGreaterThan(3); expect(g.spots.every((s) => s.type === 'plant')).toBe(true);
    for (const b of g.beds) { expect(Math.hypot(b.x, b.z)).toBeGreaterThan(30); expect(free(b.x, b.z, 2)).toBe(true); }
  });
  it('gives a mission its cross, oven, graves and fields, and keeps the road open', () => {
    const m = lay(false); expect(m.spots.some((s) => s.type === 'church')).toBe(true); expect(m.spots.filter((s) => s.type === 'plant').length).toBeGreaterThan(2);
    for (const c of m.clutter) expect(Math.abs(c.x) > 2.4 || c.z < 0, `${c.x},${c.z}`).toBe(true);
    for (const p of m.k.parts.values()) for (const v of p.p) if (!Number.isFinite(v)) throw new Error('bad vertex');
  });
  it('draws islanders to the ball court, most of all in the evening', () => { expect(appetite('native', 'court', 19)).toBeGreaterThan(appetite('native', 'court', 11)); expect(appetite('native', 'court', 2)).toBe(0); });
});

describe('the pier head', () => {
  it('never drops a walker below the shore it crosses', async () => {
    const { generateTownLayout, walkHeightAt, islandHeightAt } = await import('../src/render/port.js'); const { World } = await import('../src/sim/world.js');
    const w = new World({ seed: 5, player: { name: 'x', specialty: 'Navigation', nation: 'England' } }), layout = generateTownLayout(w.ports.antigua, w);
    for (let z = 30; z < 56; z++) expect(walkHeightAt(layout, 0, z), `z ${z}`).toBeGreaterThanOrEqual(islandHeightAt(layout, 0, z) - 1e-6);
    expect(walkHeightAt(layout, 0, 75)).toBeCloseTo(1.62, 2);
  });
});
