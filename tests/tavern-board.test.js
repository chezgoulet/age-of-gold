import { describe, expect, it } from 'vitest';
import { World } from '../src/sim/world.js';
import { tavernBoard, localErrand, createQuestLog } from '../src/sim/quests.js';

const make = (seed, eraId = '1680') => { const w = new World({ seed, eraId, player: { name: 'T', specialty: 'Navigation', nation: 'England' } }); w.giveStartingShip('sloop'); return w; };
describe('work in the taverns', () => {
  it('gives no two jobs the same ship, in any era', () => {
    for (const era of ['1600', '1640', '1680']) for (const seed of [1, 2, 3]) { const w = make(seed, era), l = createQuestLog(w).available.filter((q) => q.targetName && q.type !== 'hunt').map((q) => q.targetName); expect(l.length).toBeGreaterThan(7); expect(new Set(l).size).toBe(l.length); }
  });
  it('pins up five kinds of work, the town\'s own errand first', () => {
    for (const seed of [1, 2, 3, 4]) { const w = make(seed); for (const id of ['port_royale', 'tortuga', 'havana', 'curacao']) { const errand = localErrand(w, id), b = tavernBoard(w, id, errand); expect(b.length).toBe(5); expect(new Set(b.map((q) => q.type)).size).toBe(5); if (errand) expect(b[0].id).toBe(errand.id); } }
  });
  it('differs from one town to the next', () => { const w = make(5), of = (id) => tavernBoard(w, id).map((q) => q.id).join(); expect(of('port_royale')).not.toBe(of('curacao')); });
});
