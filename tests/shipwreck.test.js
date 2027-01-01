import { describe, it, expect } from 'vitest';
import { shiftFlag, shipwreck, towPort } from '../src/sim/fates.js';
import { World } from '../src/sim/world.js';
import { portPosition } from '../src/sim/geography.js';
import { settlementAt } from '../src/sim/settlements.js';
import { makeOff } from '../src/sim/seafight.js';
const world = (fleet) => ({ ship: { name: 'Old', hull: 0, hullMax: 400, crew: 50, crewMax: 80, morale: 60, specialists: { surgeon: 1 } }, fleet, player: { gold: 900 }, awardFame() {}, log() {} });
describe('losing the ship', () => {
  it('moves the captain, the swimmers and the specialists to the soundest consort', () => {
    const w = world([{ name: 'A', hull: 50, hullMax: 300, crew: 10, crewMax: 60 }, { name: 'B', hull: 200, hullMax: 300, crew: 10, crewMax: 30 }]), r = shiftFlag(w);
    expect(w.ship.name).toBe('B'); expect(r.saved).toBe(20); expect(w.ship.crew).toBe(30); expect(w.ship.specialists.surgeon).toBe(1); expect(w.fleet.map((p) => p.name)).toEqual(['A']);
  });
  it('leaves a lone captain afloat, poorer and short-handed', () => { const w = world([]); expect(shiftFlag(w)).toBe(null); shipwreck(w, { name: 'Antigua' }); expect(w.ship.hull).toBe(120); expect(w.ship.crew).toBe(25); expect(w.player.gold).toBe(630); });
});
describe('the tow', () => {
  const make = (nation) => new World({ seed: 5, eraId: '1680', player: { name: 'A', nation } });
  it('goes past a deserted town to one with a shipwright and a tavern', () => {
    const w = make('Spain'), at = portPosition(w.ports.nombre_de_dios); expect(settlementAt(w, 'nombre_de_dios').services.shipwright).toBe(false);
    for (const p of Object.values(w.ports)) { const q = portPosition(p), t = towPort(w, q.x, q.z), s = settlementAt(w, t.id).services; expect(s.shipwright && s.tavern).toBe(true); }
    expect(towPort(w, at.x, at.z).id).not.toBe('nombre_de_dios');
  });
});
describe('a grace', () => {
  it('has the same time left to run after a save is opened', () => {
    const w = new World({ seed: 5, eraId: '1680', player: { name: 'A', nation: 'Spain' } }); w._simClock = 5000; const e = w.spawnEntity({ kind: 'pirate', x: 0, z: 0, ai: { mode: 'hunt' } }), f = w.spawnEntity({ kind: 'pirate', x: 0, z: 0, ai: { mode: 'hunt' }, shookOff: 4000 }); makeOff(e, 4900);
    const data = JSON.parse(JSON.stringify(w.serialize())), v = World.deserialize(structuredClone(data)); expect(v.entities.find((x) => x.id === e.id).sated).toBe(200); expect(v.entities.find((x) => x.id === f.id).shookOff).toBeUndefined();
    delete data._simClock; expect(World.deserialize(data).entities.find((x) => x.id === e.id).sated).toBeUndefined();
  });
});
