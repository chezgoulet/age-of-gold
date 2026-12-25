import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { openFire, warning, lawful, PIRATE_AT } from '../src/sim/piracy.js';
import { requestLetter } from '../src/sim/standing.js';

const make = (nation = 'France') => { const w = new World({ seed: 4, eraId: '1660', player: { name: 'T', nation } }); w.giveStartingShip('brig'); w.politics.wars = []; w.playerPos = { x: 3400, z: 1400 }; for (const n of ['England', 'France', 'Spain', 'Netherlands']) w.politics.reputations[n] = n === nation ? 25 : 0; return w; };
const ship = (w, nation, kind = 'merchant', x = 3400) => w.ai.spawnShip({ kind, nation, x, z: 1400 });

describe('attacking a ship at peace', () => {
  it('is remembered by her flag and by the cruisers that saw it', () => {
    const w = make(), e = ship(w, 'Spain'), near = ship(w, 'Spain', 'navy'), far = ship(w, 'Spain', 'navy', 9000), other = ship(w, 'England', 'navy');
    expect(w.ai.isHostileToPlayer(e)).toBe(false); openFire(w, e);
    expect(w.reputation('Spain')).toBe(-6); expect(w.ai.isHostileToPlayer(e)).toBe(true); expect(w.ai.isHostileToPlayer(near)).toBe(true); expect(w.ai.isHostileToPlayer(far)).toBe(false); expect(w.ai.isHostileToPlayer(other)).toBe(false);
  });
  it('tears up the letter of the flag it was signed by, and spares a captain whose letter covers it', () => {
    const w = make(); w.addReputation('England', 20); w.politics.wars = [['England', 'Spain']]; requestLetter(w, 'England');
    expect(lawful(w, 'Spain')).toBe(true); expect(warning(w, ship(w, 'Spain'))).toMatch(/lawful prey/); openFire(w, ship(w, 'Spain')); expect(w.reputation('Spain')).toBe(-2); expect(w.flags.piracies).toBeUndefined();
    const e = ship(w, 'England'); expect(warning(w, e)).toMatch(/waste paper/); expect(openFire(w, e).join()).toMatch(/tears up/); expect(w.flags.letterOfMarque).toBeNull(); expect(w.flags.piracies).toBe(1);
  });
  it('ends with every peaceful governor using the word pirate', () => {
    const w = make(), before = w.reputation('Netherlands'); let said = []; for (let i = 0; i < PIRATE_AT; i++) said = openFire(w, ship(w, 'Spain')); expect(said.join()).toMatch(/pirate/); expect(w.reputation('Netherlands')).toBe(before - 5); expect(w.reputation('France')).toBe(20);
  });
});
