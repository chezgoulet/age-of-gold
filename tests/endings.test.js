import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { ruin, failure } from '../src/sim/endings.js';
import { retirementSummary, createHeir } from '../src/sim/player.js';

const make = () => { const w = new World({ seed: 3, player: { name: 'T', nation: 'England' } }); w.giveStartingShip('sloop'); w.player.gold = 5000; return w; };

describe('how a career goes wrong', () => {
  it('asks the question only when there is one', () => {
    const w = make(); expect(ruin(w, 'wreck')).toBeNull(); w.player.gold = 10; expect(ruin(w, 'wreck')).toBe('destitution'); w.player.banked = 4000; expect(ruin(w, 'wreck')).toBeNull();
    w.player.age = 48; expect(ruin(w, 'wreck')).toBe('death'); expect(ruin(w, 'duel')).toBeNull(); w.fleet = [{}]; expect(ruin(w, 'wreck')).toBeNull(); w.player.age = 51; expect(ruin(w, 'duel')).toBe('death'); expect(ruin(w, 'mutiny')).toBe('mutiny');
  });
  it('writes each of them down', () => {
    for (const [k, re] of [['death', /foreign deck/], ['destitution', /debtor/], ['mutiny', /takes the ship/]]) { const w = make(); w.flags.ruin = k; const s = retirementSummary(w); expect(s.ending).toBe('failure'); expect(s.epilogue).toMatch(re); expect(s.heading).not.toBe('The Sun Sets'); }
    const w = make(); expect(retirementSummary(w).epilogue).toBeNull(); expect(retirementSummary(w).heading).toBe('The Sun Sets');
  });
  it('forgives a mutiny once he is somebody again', () => {
    const w = make(); w.flags.marooned = { fame: 4 }; w.player.fame = 4; expect(failure(w)).toBe('mutiny'); w.player.fame = 20; expect(failure(w)).toBeNull(); w.player.fame = 4; w.ship.classId = 'frigate'; expect(failure(w)).toBeNull();
  });
  it('is not inherited', () => { const w = make(); w.flags.ruin = 'death'; createHeir(w, { name: 'U', specialty: 'Medicine', nation: 'England' }); expect(failure(w)).toBeNull(); });
});
