import { describe, it, expect } from 'vitest';
import { readMod, applyMod } from '../src/sim/mods.js';
import { SHIPS, SHIP_BY_ID, GOODS, registerContent } from '../src/sim/content.js';
import { World } from '../src/sim/world.js';

const cutter = { id: 'test_cutter', name: 'My <b>Cutter</b>', class: 'Cutter', tier: 1, price: 1200, length: 18, beam: 4.6, draft: 1.4, masts: 1, rig: 'Sloop', maxGuns: 5, maxCrew: 35, cargo: 45, speed: 11.8, turn: 2.1, hull: 180, armor: 3, eraMin: 1600, nations: ['England'], desc: 'x' };
describe('mods', () => {
  it('reads the example in the manual, keeps the good and names the bad', () => { const m = readMod(JSON.stringify({ name: 'Mine', ships: [cutter, { ...cutter, id: 'bad', hull: 'lots' }] })); expect(m).toMatchObject({ ok: true, name: 'Mine', count: 1 }); expect(m.errors).toEqual(['ships/bad: hull']); expect(m.content.ships[0].name).toBe('My bCutter/b'); });
  it('refuses rubbish', () => { for (const t of ['{', '[]', '{}', '{"ports":[{"id":"x"}]}', 'x'.repeat(400001)]) expect(readMod(t).ok).toBe(false); expect(() => registerContent('constructor', [])).toThrow(); expect(readMod('{"goods":[{"id":"silk","name":"Silk","base":90,"weight":1,"__proto__":{"x":1}}]}').content.goods[0].x).toBeUndefined(); });
  it('reach the shops, in a new career and in an old one', () => {
    const old = new World({ seed: 3, player: { name: 'T', nation: 'England' } }).serialize(), n = SHIPS.length; applyMod(readMod(JSON.stringify({ ships: [cutter], goods: [{ id: 'silk', name: 'Silk', base: 90, weight: 1 }] }))); expect(SHIPS.length).toBe(n + 1); applyMod(readMod(JSON.stringify({ ships: [{ ...cutter, price: 5 }] }))); expect(SHIPS.length).toBe(n + 1); expect(SHIP_BY_ID.get('test_cutter').price).toBe(5); expect(GOODS.some((g) => g.id === 'silk')).toBe(true);
    for (const w of [World.deserialize(old), new World({ seed: 4, player: { name: 'T', nation: 'England' } })]) { expect(w.ports.havana.market.silk.price).toBeGreaterThan(0); w.advanceClock(480); w.giveStartingShip('test_cutter'); expect(w.ship.hull).toBe(180); }
  });
});
