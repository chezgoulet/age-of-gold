import { describe, it, expect } from 'vitest';
import { shiftFlag, shipwreck } from '../src/sim/fates.js';
const world = (fleet) => ({ ship: { name: 'Old', hull: 0, hullMax: 400, crew: 50, crewMax: 80, morale: 60, specialists: { surgeon: 1 } }, fleet, player: { gold: 900 }, awardFame() {}, log() {} });
describe('losing the ship', () => {
  it('moves the captain, the swimmers and the specialists to the soundest consort', () => {
    const w = world([{ name: 'A', hull: 50, hullMax: 300, crew: 10, crewMax: 60 }, { name: 'B', hull: 200, hullMax: 300, crew: 10, crewMax: 30 }]), r = shiftFlag(w);
    expect(w.ship.name).toBe('B'); expect(r.saved).toBe(20); expect(w.ship.crew).toBe(30); expect(w.ship.specialists.surgeon).toBe(1); expect(w.fleet.map((p) => p.name)).toEqual(['A']);
  });
  it('leaves a lone captain afloat, poorer and short-handed', () => { const w = world([]); expect(shiftFlag(w)).toBe(null); shipwreck(w, { name: 'Antigua' }); expect(w.ship.hull).toBe(120); expect(w.ship.crew).toBe(25); expect(w.player.gold).toBe(630); });
});
