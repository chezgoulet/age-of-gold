import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { LEGENDS } from '../src/sim/content.js';
import { signOn, legendsAshore, launchLegend, legendBeaten, legendAfloat, greeting, tradeOf, consortPrice } from '../src/sim/legends.js';

const make = () => { const w = new World({ seed: 3, player: { name: 'T', nation: 'England' } }); w.giveStartingShip('sloop'); w.player.gold = 200000; w.playerPos = { x: 2000, z: 1500 }; return w; };
describe('legends', () => {
  it('serve aboard as people, with a trade that tells', () => {
    const w = make(), before = w.modifiers, r = signOn(w, 'morgan', 'officer'); expect(r.ok).toBe(true); const h = w.ship.hands.find((x) => x.legend === 'morgan'); expect(h).toMatchObject({ name: 'Henry Morgan', skill: 5 });
    expect(JSON.stringify(w.modifiers)).not.toBe(JSON.stringify(before)); expect(signOn(w, 'morgan', 'officer').ok).toBe(false); expect(legendsAshore(w, 'port_royale').some((l) => l.id === 'morgan')).toBe(false); expect(World.deserialize(w.serialize()).ship.hands.some((x) => x.legend === 'morgan')).toBe(true);
  });
  it('or bring their own ship, for more money', () => { const w = make(), l = LEGENDS.find((x) => x.id === 'roberts'), g = w.player.gold; expect(signOn(w, 'roberts', 'consort').ok).toBe(true); expect(g - w.player.gold).toBe(consortPrice(l)); expect(w.fleet[0]).toMatchObject({ classId: 'heavy_frigate', master: { name: 'Bartholomew Roberts' } }); w.player.gold = 5; expect(signOn(w, 'kidd').ok).toBe(false); });
  it('have different gifts', () => expect(new Set(LEGENDS.map(tradeOf)).size).toBeGreaterThan(2));
  it('can be met at sea in their own ship, speak once, and are beaten once', () => {
    const w = make(), l = LEGENDS.find((x) => x.id === 'blackbeard'), e = launchLegend(w, (o) => w.ai.spawnShip(o), l, { x: 2400, z: 1500 }); expect(e.shipClass).toBe('ship_of_the_line'); expect(legendsAshore(w, 'nassau').some((x) => x.id === 'blackbeard')).toBe(false);
    expect(l.lines).toContain(greeting(w, e).text); expect(greeting(w, e)).toBeNull(); const f = w.player.fame; expect(legendBeaten(w, e)).toContain('Blackbeard'); expect(w.player.fame).toBeGreaterThan(f); expect(legendBeaten(w, e)).toBeNull(); e.alive = false; expect(legendsAshore(w, 'nassau').some((x) => x.id === 'blackbeard')).toBe(false);
  });
  it('turn up on their own now and then, one at a time, and not for a nobody', () => {
    const w = make(); const go = () => { let n = 0; for (let i = 0; i < 200; i++) if (legendAfloat(w, (o) => w.ai.spawnShip(o), { kind: 'pirate', x: 2400, z: 1500 })) n++; return n; }; w.player.fame = 0; expect(go()).toBe(0); w.player.fame = 30; expect(go()).toBe(1);
  });
});
describe('legends in their time', () => {
  it('has somebody famous abroad in every era, and nobody before their day', () => {
    for (const [era, some, none] of [['1600', 'parker', 'blackbeard'], ['1630', 'jol', 'morgan'], ['1645', 'reyes', 'kidd'], ['1660', 'lolonnais', 'blackbeard'], ['1680', 'blackbeard', 'parker']]) {
      const w = new World({ seed: 3, eraId: era, player: { name: 'T', nation: 'England' } }), here = Object.keys(w.ports).flatMap((id) => legendsAshore(w, id)).map((l) => l.id); expect(here, era).toContain(some); expect(here, era).not.toContain(none);
    }
  });
});
