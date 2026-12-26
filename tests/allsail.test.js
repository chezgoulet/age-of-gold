import { describe, it, expect } from 'vitest';
import { ALL_SAIL, gather, hindrance } from '../src/sim/allsail.js';
import { byWater, portPosition, roadstead } from '../src/sim/geography.js';
import { World } from '../src/sim/world.js';

const body = { x: 0, z: 0, heading: 0 }, sea = { body, land: -500 };
describe('crowding on sail', () => {
  it('needs sea room, fair weather and nobody hostile', () => { expect(hindrance(sea)).toBe(null); expect(hindrance({ ...sea, land: -60 })).toBe('land'); expect(hindrance({ ...sea, storm: 0.8 })).toBe('gale'); expect(hindrance({ ...sea, foe: true })).toBe('foe'); });
  it('eases for a hull ahead, not for one astern or abeam', () => { expect(hindrance({ ...sea, ships: [{ x: 5, z: 120 }] })).toBe('ship'); expect(hindrance({ ...sea, ships: [{ x: 0, z: -90 }, { x: 90, z: 60 }] })).toBe(null); });
  it('gathers way and loses it faster', () => { let k = 1; for (let i = 0; i < 300; i++) k = gather(k, true, 1 / 60); expect(k).toBeGreaterThan(ALL_SAIL * 0.95); let n = 0; while (k > 1.1) { k = gather(k, false, 1 / 60); n++; } expect(n).toBeLessThan(90); });
});
describe('the distance on the mark', () => {
  it('is measured by water, not over the hill', () => { const w = new World({ seed: 2, eraId: '1680' }), id = Object.keys(w.ports).find((k) => /hacha/.test(k)), a = roadstead(w.ports.maracaibo), b = portPosition(w.ports[id]); expect(byWater(a.x, a.z, id)).toBeGreaterThan(Math.hypot(b.x - a.x, b.z - a.z) * 1.2); });
});
