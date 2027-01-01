// A villain at home lies inside his own harbour's reach: the key that starts a fight must mean him, not the town.
import { describe, it, expect } from 'vitest';
import { atHome } from '../src/game/hail.js';

const game = (d, lair = 'cartagena') => { const fought = []; return { fought, body: { x: 0, z: 0 }, ui: { toast() {} }, input: { consume: (k) => k === 'attackTown' }, isEnemyEntity: () => true, enterBattle: (e) => fought.push(e.name),
  world: { playerPos: { x: 0, z: 0 }, entities: [{ id: 'm', alive: true, kind: 'merchant', name: 'Nearer', x: 5, z: 0 }, { id: 'n', alive: true, kind: 'nemesis', nemesisId: 'raymondo', name: 'El Bar\u00f3n Dorado', x: d, z: 0, lair }] } }; };
describe('a villain at home', () => {
  it('is who the attack key means when he is close', () => { const g = game(150); atHome(g); expect(g.fought).toEqual(['El Bar\u00f3n Dorado']); });
  it('leaves the key to the town when he is far off, or not at home', () => { for (const g of [game(5000), game(150, null)]) { expect(atHome(g)).toBeNull(); expect(g.fought).toEqual([]); } });
});
