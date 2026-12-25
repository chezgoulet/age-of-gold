import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { shipTaken, requestLetter, startBlockade, stationSquadrons, blockadeTick } from '../src/sim/standing.js';
import { portTick, priceFor } from '../src/sim/economy.js';
import { portPosition } from '../src/sim/geography.js';

const make = () => { const w = new World({ seed: 9, eraId: '1680', player: { name: 'T', specialty: 'Navigation', nation: 'England' } }); w.giveStartingShip('brig'); w.playerPos = { x: 3400, z: 400 }; for (const n of ['England', 'France', 'Spain', 'Netherlands']) w.politics.reputations[n] = 0; w.politics.wars = []; return w; };
const ship = (nation, kind = 'merchant', o = {}) => ({ nation, kind, shipClass: 'fluyt', x: 0, z: 0, ...o });

describe('standing with the crowns', () => {
  it('turns piracy into closed harbours and hunters', () => {
    const w = make(); expect(w.shunned('Spain')).toBe(false); let said = []; for (let i = 0; i < 6; i++) said.push(...shipTaken(w, ship('Spain')));
    expect(w.reputation('Spain')).toBe(-36); expect(w.shunned('Spain')).toBe(true); expect(said.filter((t) => /price on your head/.test(t)).length).toBe(1); expect(w.ai.isHostileToPlayer(ship('Spain', 'navy'))).toBe(true);
  });
  it('leaves pirate havens and villages open to anyone', () => { const w = make(); expect(w.shunned('Pirate')).toBe(false); expect(w.shunned('Native')).toBe(false); });
  it('pays a privateer for lawful prizes, and thanks him', () => {
    const w = make(); expect(requestLetter(w, 'France').reason).toMatch(/war with nobody/); w.politics.wars = [['France', 'Spain']]; expect(requestLetter(w, 'France').ok).toBe(false); w.addReputation('France', 12); expect(requestLetter(w, 'France').ok).toBe(true); expect(requestLetter(w, 'France').ok).toBe(false);
    w.politics.wars = [['France', 'Spain']]; const g = w.player.gold, r = w.reputation('France'); const said = shipTaken(w, ship('Spain')); expect(w.player.gold).toBeGreaterThan(g); expect(w.reputation('France')).toBe(r + 5); expect(w.reputation('Spain')).toBe(-3); expect(said[0]).toMatch(/Prize court/); expect(w.shunned('Spain')).toBe(true);
    shipTaken(w, ship('France')); expect(w.flags.letterOfMarque).toBeNull();
  });
  it('lets goodwill outrank a war of birth', () => { const w = make(); w.politics.wars = [['England', 'Spain']]; expect(w.shunned('Spain')).toBe(true); w.addReputation('Spain', 30); expect(w.shunned('Spain')).toBe(false); });
  it('makes hunting pirates welcome everywhere', () => { const w = make(); shipTaken(w, ship('Pirate', 'pirate')); expect(w.reputation('France')).toBeGreaterThan(0); });
});

describe('blockades', () => {
  it('starves the town, stands off the harbour, and can be broken', () => {
    const w = make(), p = Object.values(w.ports).find((q) => q.owner === 'France' && q.isPort); w.politics.wars = [['England', 'France']]; portTick(p, 1, w); const before = priceFor(p, 'food'); startBlockade(w, p, 'England'); portTick(p, 1, w); expect(priceFor(p, 'food')).toBeGreaterThan(before * 1.5);
    const at = portPosition(p); stationSquadrons(w, w.ai, at); const squad = w.entities.filter((e) => e.station === p.id); expect(squad.length).toBe(2); stationSquadrons(w, w.ai, at); expect(w.entities.filter((e) => e.station === p.id).length).toBe(2);
    w.playerPos = at; for (let i = 0; i < 1200; i++) w.ai.move(squad[0], 0.1); expect(Math.hypot(squad[0].x - at.x, squad[0].z - at.z)).toBeLessThan(900);
    shipTaken(w, squad[0]); expect(p.blockade).toBe('England'); const r = shipTaken(w, squad[1]); expect(p.blockade).toBe(false); expect(r.join()).toMatch(/blockade of .* is broken/); expect(w.reputation('France')).toBeGreaterThan(10);
  });
  it('comes and goes with the wars', () => {
    const w = make(); w.politics.wars = [['England', 'Spain']]; let seen = 0; for (let i = 0; i < 600; i++) { blockadeTick(w, 0.35); seen = Math.max(seen, Object.values(w.ports).filter((p) => p.blockade).length); } expect(seen).toBeGreaterThan(0); expect(seen).toBeLessThanOrEqual(3); w.politics.wars = []; blockadeTick(w, 0.35); expect(Object.values(w.ports).some((p) => p.blockade)).toBe(false);
  });
});
