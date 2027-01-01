import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { makeOff, sated } from '../src/sim/seafight.js';
import { done } from '../src/sim/chases.js';
import { repulsed, gaolbreak, deedsHeard, remember, escaped, brokeOff } from '../src/sim/deeds.js';
import { declareWar } from '../src/sim/politics.js';
import { claimTreasure } from '../src/sim/treasure.js';
import { TREASURES } from '../src/sim/content.js';
import { completeQuest, failQuest } from '../src/sim/quests.js';
import { shipTaken } from '../src/sim/standing.js';
import { portPosition } from '../src/sim/geography.js';
import { townNews } from '../src/sim/gossip.js';

const start = () => { const w = new World({ seed: 9, eraId: '1660', player: { name: 'A', specialty: 'Gunnery', nation: 'England' } }); w.giveStartingShip('sloop'); return w; };
const talk = (w, port) => townNews(w, port).filter((n) => n.topic === 'deed').map((n) => n.text).join(' ');

describe('what the captain does is felt by the world', () => {
  it('a beaten landing thins the garrison, angers its crown, pleases its enemy and brings a transport', () => {
    const w = start(), port = w.ports.havana, men = port.garrison; w.politics.wars = []; declareWar(w, 'France', 'Spain');
    const spain = w.reputation('Spain'), france = w.reputation('France'), r = repulsed(w, 'havana', 0.8);
    expect(port.garrison).toBeLessThan(men * 0.6); expect(w.reputation('Spain')).toBeLessThan(spain); expect(w.reputation('France')).toBeGreaterThan(france);
    expect(r.relief?.goalPort).toBe('havana'); expect(w.entities.some((e) => e.alive && e.special === 'troops' && e.goalPort === 'havana')).toBe(true);
    expect(talk(w, port)).toMatch(/beach/);
  });
  it('a ship you fired on that gets away carries the tale to her own nearest harbour; one that began it does not', () => {
    const w = start(), at = portPosition(w.ports.havana), e = { name: 'Santa Ana', nation: 'Spain', kind: 'merchant', x: at.x + 300, z: at.z, wronged: true };
    const port = escaped(w, e); expect(port.id).toBe('havana'); expect(port.suspicion).toBeGreaterThan(0.2); expect(e.goalPort).toBe('havana'); expect(talk(w, port)).toMatch(/Santa Ana came in/);
    expect(escaped(w, { ...e, wronged: false })).toBe(null); expect(escaped(w, { ...e, nation: 'Pirate' })).toBe(null);
  });
  it('running from a stronger ship heartens the hands, from a weaker one it shames them, and a villain tells of it', () => {
    const run = (e) => { const w = start(); w.ship.morale = 60; const at = portPosition(w.ports.havana); brokeOff(w, { hull: 100, hullMax: 100, x: at.x, z: at.z, ...e }); return [w.ship.morale, w]; };
    expect(run({ shipClass: 'galleon', crew: 200 })[0]).toBeGreaterThan(60); expect(run({ shipClass: 'pinnace', crew: 8, hull: 20 })[0]).toBeLessThan(60);
    const w = run({ shipClass: 'galleon', crew: 200, kind: 'nemesis', name: 'La Venganza' })[1]; expect(talk(w, w.ports.havana)).toMatch(/handsome stern/);
  });
  it('a landing that hurt nobody changes no garrison and calls no help', () => { const w = start(), men = w.ports.havana.garrison, r = repulsed(w, 'havana', 0); expect(w.ports.havana.garrison).toBe(men); expect(r.relief).toBe(null); });
  it('an opened gaol sharpens the watch and is talked of', () => { const w = start(), port = w.ports.cartagena, was = port.suspicion || 0; gaolbreak(w, 'cartagena', 'Tom'); expect(port.suspicion).toBeGreaterThan(was); expect(talk(w, port)).toMatch(/gaol/); });
  it('a hoard enriches the nearest harbour, and the story takes days to reach the next one and is then forgotten', () => {
    const w = start(), t = TREASURES.find((x) => w.ports[x.nearPort]), port = w.ports[t.nearPort], was = port.prosperity; claimTreasure(w, t); expect(port.prosperity).toBeGreaterThan(was); expect(talk(w, port)).toMatch(/spade/);
    const other = Object.values(w.ports).find((p) => p !== port); expect(deedsHeard(w, other, [port]).length).toBe(0); w.time.totalDays += 6; expect(deedsHeard(w, other, [port]).length).toBe(1); w.time.totalDays += 200; expect(deedsHeard(w, port).length).toBe(0);
  });
  it('a commission kept or broken is remembered by the crown that signed it, but not one from a cellar or one nobody could keep', () => {
    const run = (type, kept, why) => { const w = start(), q = { id: 'q', type, origin: 'cartagena', title: 'T', reward: { gold: 1, fame: 1 }, status: 'active' }; w.quests.active.push(q); const was = w.reputation('Spain'); kept ? completeQuest(w, 'q') : failQuest(w, 'q', why); return [Math.sign(w.reputation('Spain') - was), talk(w, w.ports.cartagena)]; };
    expect(run('escort', true)[0]).toBe(1); expect(run('escort', true)[1]).toMatch(/agreed/); expect(run('delivery', false)[0]).toBe(-1); expect(run('delivery', false)[1]).toMatch(/trust/);
    expect(run('smuggle', false)[0]).toBe(0); expect(run('conquest', false, 'Somebody else took the town first.')[0]).toBe(0);
  });
  it('a bounty on enemy sails is paid by the governor who offered it, once per sail and only against his enemies', () => {
    const w = start(), port = w.ports.port_royale, at = portPosition(port); w.politics.wars = []; declareWar(w, 'England', 'Spain'); port.policy = 'privateers'; port.treasury = 1000; w.playerPos = { x: at.x + 500, z: at.z };
    const prize = (nation) => { const gold = w.player.gold, lines = shipTaken(w, { nation, kind: 'merchant', shipClass: 'sloop', x: at.x, z: at.z }); return [w.player.gold - gold, lines.join(' ')]; };
    const [gold, said] = prize('Spain'); expect(gold).toBeGreaterThan(0); expect(said).toMatch(/head money/); expect(port.treasury).toBeLessThan(1000);
    expect(prize('Netherlands')[1]).not.toMatch(/head money/); port.policy = 'levy'; expect(prize('Spain')[1]).not.toMatch(/Port Royale pays/);
  });
  it('a wreck is talked of, by the name of whoever did it', () => { const w = start(); remember(w, 'wreck', 'cartagena', 'La Venganza'); expect(talk(w, w.ports.cartagena)).toMatch(/La Venganza/); });
  it('a trader who has got away goes on to the port she was bound for', () => {
    const w = start(), at = portPosition(w.ports.port_royale); w.playerPos = { x: at.x + 9000, z: at.z }; const e = w.ai.spawnShip({ kind: 'merchant', nation: 'England', x: at.x + 600, z: at.z + 600 }); e.goalPort = 'barbados'; e.ai.mode = 'evade';
    done(e); expect(e.ai.mode).toBe('trade'); e.ai.mode = 'evade'; w.ai.decide(e); expect([e.ai.mode, e.goalPort]).toEqual(['trade', 'barbados']);
  });
  it('a fight with the player and a chase between captains do not tire a ship for each other', () => {
    const w = start(), e = w.ai.spawnShip({ kind: 'navy', nation: 'England', x: 100, z: 100 }); done(e); expect(sated(e, 0)).toBe(false); expect(e.rested).toBeGreaterThan(0);
    const f = w.ai.spawnShip({ kind: 'navy', nation: 'England', x: 100, z: 100 }); makeOff(f, 50000); expect(sated(f, 50001)).toBe(true); expect(f.rested || 0).toBe(0);
  });
  it('deeds are kept in a save', () => { const w = start(); gaolbreak(w, 'cartagena', 'Tom'); const again = World.deserialize(JSON.parse(JSON.stringify(w.serialize()))); expect(again.flags.deeds.length).toBe(1); });
});
