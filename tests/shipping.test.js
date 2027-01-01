import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { portPosition } from '../src/sim/world.js';
import { spawnSpecial } from '../src/sim/politics.js';

const sea = () => { const w = new World({ seed: 11, player: { name: 'x', specialty: 'Navigation', nation: 'England' } }); w.giveStartingShip('sloop'); w.playerPos = { ...portPosition(w.ports.tortuga) }; return w; };

describe('ships at sea', () => {
  it('does not whisk a pirate away because she has reached her home port', () => {
    const w = sea(), p = portPosition(w.ports.tortuga), e = w.ai.spawnShip({ kind: 'pirate', nation: 'Pirate', x: p.x + 30, z: p.z, goalPort: 'tortuga' }); const before = w.ports.tortuga.wealthF;
    e.engaged = true; w.flags.inBattle = true; for (let i = 0; i < 60; i++) w.updateShips(1 / 30);
    expect(w.entities.includes(e)).toBe(true); expect(e.alive).toBe(true); expect(w.ports.tortuga.wealthF).toBe(before);
  });
  it('leaves the steering of an engaged ship to the battle', () => {
    const w = sea(), p = w.playerPos, e = w.ai.spawnShip({ kind: 'pirate', nation: 'Pirate', x: p.x + 300, z: p.z + 200 }); e.engaged = true; w.flags.inBattle = true; const at = [e.x, e.z];
    w.ai.update(1); expect([e.x, e.z]).toEqual(at);
  });
  it('still lets errands of state arrive', () => {
    const w = sea(); for (let i = 0; i < 9 && !w.entities.some((q) => q.special); i++) spawnSpecial(w, 'immigrant'); // it may draw a voyage to nowhere
    const e = w.entities.find((q) => q.special); expect(e).toBeTruthy(); const d = portPosition(w.ports[e.goalPort]); e.x = d.x; e.z = d.z; w.updateShips(0.1); expect(e.alive).toBe(false);
  });
  it('has company on the water from the first moment', () => { const w = sea(); w.entities = []; w.ai.update(1 / 60); expect(w.entities.length).toBeGreaterThan(2); expect(w.entities.every((e) => ['merchant', 'smuggler'].includes(e.kind))).toBe(true); });
});
