import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { repulsed, gaolbreak, deedsHeard } from '../src/sim/deeds.js';
import { declareWar } from '../src/sim/politics.js';
import { claimTreasure } from '../src/sim/treasure.js';
import { TREASURES } from '../src/sim/content.js';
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
  it('a landing that hurt nobody changes no garrison and calls no help', () => { const w = start(), men = w.ports.havana.garrison, r = repulsed(w, 'havana', 0); expect(w.ports.havana.garrison).toBe(men); expect(r.relief).toBe(null); });
  it('an opened gaol sharpens the watch and is talked of', () => { const w = start(), port = w.ports.cartagena, was = port.suspicion || 0; gaolbreak(w, 'cartagena', 'Tom'); expect(port.suspicion).toBeGreaterThan(was); expect(talk(w, port)).toMatch(/gaol/); });
  it('a hoard enriches the nearest harbour, and the story takes days to reach the next one and is then forgotten', () => {
    const w = start(), t = TREASURES.find((x) => w.ports[x.nearPort]), port = w.ports[t.nearPort], was = port.prosperity; claimTreasure(w, t); expect(port.prosperity).toBeGreaterThan(was); expect(talk(w, port)).toMatch(/spade/);
    const other = Object.values(w.ports).find((p) => p !== port); expect(deedsHeard(w, other, [port]).length).toBe(0); w.time.totalDays += 6; expect(deedsHeard(w, other, [port]).length).toBe(1); w.time.totalDays += 200; expect(deedsHeard(w, port).length).toBe(0);
  });
  it('deeds are kept in a save', () => { const w = start(); gaolbreak(w, 'cartagena', 'Tom'); const again = World.deserialize(JSON.parse(JSON.stringify(w.serialize()))); expect(again.flags.deeds.length).toBe(1); });
});
