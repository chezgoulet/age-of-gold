import { describe, it, expect } from 'vitest';
import { generateTownLayout } from '../src/render/port.js';
import { plantIsland, cliffCover, brushAt, brushFor, roomFor } from '../src/render/foliage.js';
import { forestDensity } from '../src/render/terrain.js';
import { hillRise } from '../src/game/game.js';

describe('the woods', () => {
  const layout = generateTownLayout({ id: 'port_royale', size: 5, wealth: 0.8, owner: 'England' }), plan = plantIsland(layout), of = (sp) => plan.filter((p) => p.sp === sp);
  it('have litter, undergrowth, young trees and fallen ones under the canopy', () => {
    for (const [sp, n] of [['litter', 5000], ['aroid', 500], ['sapling', 200], ['fern', 1000], ['log', 12]]) expect(of(sp).length, sp).toBeGreaterThan(n);
    for (const p of [...of('litter'), ...of('log')]) expect(forestDensity(layout.terra, p.x, p.z)).toBeGreaterThan(0.1);
  });
  it('mix six broadleaf kinds, none of them more than half the wood', () => {
    const n = [0, 1, 2, 3, 4, 5].map((i) => of(`tree${i}`).length), all = n.reduce((a, b) => a + b); for (const [i, k] of n.entries()) expect(k, `tree${i}`).toBeGreaterThan(i === 3 ? 5 : 30);
    expect(Math.max(...n) / all).toBeLessThan(0.5); const tall = of('tree1').map((p) => p.sy); expect(Math.max(...tall) - Math.min(...tall)).toBeGreaterThan(0.2);
  });
  it('are planted the same way every visit', () => { expect(plantIsland(layout).length).toBe(plan.length); });
});

describe('the brush', () => {
  const BRUSH = ['heliconia', 'tussock', 'cyathea', 'thicket'], plant = (id) => { const l = generateTownLayout({ id, size: 4, wealth: 0.7, owner: 'Spain' }), all = plantIsland(l); return { l, all, own: all.filter((p) => BRUSH.includes(p.sp)) }; };
  it('closes over open ground, clear of houses, beach and cane', () => {
    for (const id of ['port_royale', 'havana']) {
      const { l, all, own } = plant(id), cane = all.filter((p) => p.sp === 'cane'); expect(own.length, id).toBeGreaterThan(400); expect(own.filter((p) => forestDensity(l.terra, p.x, p.z) < 0.1).length, `${id} open ground`).toBeGreaterThan(100);
      expect(own.filter((p) => !roomFor(l, p.x, p.z) || l.heightAt(p.x, p.z) < 1.6).length, `${id} on a doorstep or a beach`).toBe(0);
      const at = (x, z) => `${Math.floor(x / 2)}:${Math.floor(z / 2)}`, sugar = new Set(cane.map((c) => at(c.x, c.z))); expect(own.filter((p) => sugar.has(at(p.x, p.z))).length, `${id} in the cane`).toBe(0);
    }
  }, 30000);
  it('is grass and thorn on a dry coast', () => { const { own } = plant('coro'); expect(own.length).toBeGreaterThan(50); expect(new Set(own.map((p) => p.sp))).toEqual(new Set(['tussock'])); expect(brushFor(true, 0.9, 1, 3)).toBe('scrub1'); });
  it('dies out under a closed canopy', () => { let open = 0, shade = 0; for (let k = 0; k < 900; k++) { open += brushAt(k * 7.3, k * 3.1, 0); shade += brushAt(k * 7.3, k * 3.1, 1); } expect(shade).toBeLessThan(open * 0.12); });
});

describe('camera on a hillside', () => {
  const at = { x: 0, y: 1.45, z: 0 };
  it('stays put on the flat and climbs when the ground rises behind', () => {
    expect(hillRise(() => 0, at, 0, 9)).toBeLessThan(0.0); // level ground never lifts it
    const up = hillRise((x, z) => Math.max(0, -z * 0.8), at, 0, 9); expect(at.y + Math.tan(up) * 9).toBeGreaterThan(7.2);
    expect(hillRise((x, z) => Math.max(0, -z * 0.8), at, Math.PI, 9)).toBeLessThan(0); // facing the other way it is downhill
  });
});
describe('cliffs', () => {
  const layout = generateTownLayout({ id: 'santiago', size: 5, wealth: 0.8, owner: 'Spain' }), slope = (x, z) => Math.hypot(layout.heightAt(x + 2, z) - layout.heightAt(x - 2, z), layout.heightAt(x, z + 2) - layout.heightAt(x, z - 2)) / 4;
  it('are clothed in scrub, near and far, except where they are sheer', () => {
    for (const distant of [false, true]) { const scrub = plantIsland(layout, { distant }).filter((p) => p.sp.startsWith('scrub')); expect(scrub.length).toBeGreaterThan(distant ? 100 : 500); for (const p of scrub) expect(slope(p.x, p.z)).toBeLessThan(3.4); }
    expect(cliffCover(0, 0, 3.6)).toBe(0); expect(cliffCover(0, 0, 1.2)).toBeGreaterThan(0.3);
  }, 30000);
});
describe('coasts', () => {
  const plant = (id, o) => { const l = generateTownLayout({ id, size: 2, wealth: 0.5, owner: 'Spain' }), n = {}; for (const p of plantIsland(l, o)) n[p.sp] = (n[p.sp] || 0) + 1; return { l, n }; };
  it('wear the country their descriptions promise, near and far', () => {
    for (const distant of [false, true]) {
      const keys = plant('florida_keys', { distant }).n, coro = plant('coro', { distant }).n, sugar = plant('barbados', { distant }).n, high = plant('santa_marta', { distant }).n;
      expect(keys.mangrove).toBeGreaterThan(40); expect(keys.pine).toBeGreaterThan(20); expect(coro.cactus).toBeGreaterThan(20); expect(coro.divi).toBeGreaterThan(20); expect(sugar.cane).toBeGreaterThan(300);
      for (const sp of ['mangrove', 'cactus', 'cane', 'pine']) expect(high[sp]).toBeUndefined();
      expect(coro.aroid).toBeUndefined();
    }
  }, 60000);
  it('keep rocks and mangrove out of the roadstead', () => {
    for (const id of ['florida_keys', 'port_royale', 'coro', 'havana', 'nassau', 'tortuga']) {
      const l = generateTownLayout({ id, size: 3, wealth: 0.5, owner: 'Spain' });
      for (const q of l.seaStacks) expect(Math.abs(q.x) > 90 || q.z < 0).toBe(true);
      for (const p of plantIsland(l).filter((p) => p.sp === 'mangrove')) expect(Math.abs(p.x) >= 95 || p.z <= 0).toBe(true);
    }
  }, 60000);
});
