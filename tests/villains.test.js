import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { GLOATS, RESPITE, christen, triumph } from '../src/sim/ai.js';
import { LIMP } from '../src/sim/crew.js';
import { captureNemesis } from '../src/sim/fates.js';
import { makeOff, clockOf, sailFoe, sated, REST } from '../src/sim/seafight.js';
import { nemesisTick } from '../src/sim/politics.js';
const make = () => { const w = new World({ seed: 3, eraId: '1680', player: { name: 'A', nation: 'Spain' } }); w.giveStartingShip('sloop'); w.entities = []; w.playerPos = { x: 14040, z: 5504 }; return w; };
describe('a captain fresh from a fight', () => {
  const beaten = () => { const w = make(); w.ship.hull = w.ship.hullMax * 0.02; w.ship.sails = 0.31; return w; };
  it('is patched up enough to limp home in a minute or two, and no more', () => {
    const w = beaten(); let told = 0; w.events.on('juryRigged', () => told++); for (let i = 0; i < 90 * 4; i++) w.advance(0.25);
    expect(w.ship.sails).toBeCloseTo(LIMP.sails, 1); expect(w.ship.hull / w.ship.hullMax).toBeCloseTo(LIMP.hull, 1); expect(told).toBe(1); for (let i = 0; i < 400; i++) w.advance(0.25); expect(w.ship.hull / w.ship.hullMax).toBeLessThan(0.22); expect(told).toBe(1);
  });
  it('gets no such help while the guns are firing', () => { const w = beaten(); w.flags.inBattle = true; for (let i = 0; i < 200; i++) w.advance(0.25); expect(w.ship.sails).toBeLessThan(0.35); });
  it('nor under a fort, until it has left off', () => { const w = beaten(); w._shotAt = w._simClock; for (let i = 0; i < 100; i++) w.advance(0.25); expect(w.ship.sails).toBeLessThan(0.35); for (let i = 0; i < 400; i++) w.advance(0.25); expect(w.ship.sails).toBeGreaterThan(0.5); });
  it('is left alone by the man who sank him until the days are out', () => {
    const w = make(), st = w.nemesisState.mendoza; st.hunting = true; w.ai.updateNemeses(); const e = w.entities.find((x) => x.nemesisId === 'mendoza'); triumph(w, e); expect(st.hunting).toBe(false); e.sated = 0; e.x = w.playerPos.x + 300; e.z = w.playerPos.z; w.ai.moveHunter(e, 0.1); expect(sated(e, clockOf(w))).toBe(true);
    w.time.totalDays += GLOATS + 1; e.sated = 0; w.ai.moveHunter(e, 0.1); expect(sated(e, clockOf(w))).toBe(false);
  });
  it('is not found by the next villain at once', () => {
    const w = make(), ids = Object.keys(w.nemesisState); captureNemesis(w, ids[0]); w.nemesisState[ids[1]].hunting = true; const out = () => w.entities.some((e) => e.alive && e.nemesisId === ids[1]);
    w.ai.updateNemeses(); expect(out()).toBe(false); w.time.totalDays += RESPITE + 1; w.ship.hull = w.ship.hullMax * 0.1; w.ai.updateNemeses(); expect(out()).toBe(false); w.ship.hull = w.ship.hullMax; w.ai.updateNemeses(); expect(out()).toBe(true);
  });
});
describe('who takes up the trail', () => {
  it('is one villain at a time, and not every few minutes', () => {
    let nights = 0; for (let k = 0; k < 40; k++) { const w = new World({ seed: 100 + k, eraId: '1680', player: { name: 'A', nation: 'England' } }); w.player.fame = 60; w.player.stats.questsDone = 9; let i = 0; while (i < 6000 && !Object.values(w.nemesisState).some((s) => s.hunting)) { nemesisTick(w); i++; } nights += i * 4 / 240; for (let j = 0; j < 3000; j++) nemesisTick(w); expect(Object.values(w.nemesisState).filter((s) => s.hunting).length).toBe(1); }
    expect(nights / 40).toBeGreaterThan(1); expect(nights / 40).toBeLessThan(10);
  });
});
describe('the peace after a fight', () => {
  it('keeps pirates off a captain who has just fought, and no longer', () => {
    const w = make(); w.flags.voyage = null; w.player.stats.questsDone = 9; const e = w.ai.spawnShip({ kind: 'pirate', nation: 'Pirate', x: w.playerPos.x + 200, z: w.playerPos.z }); e.crew = e.crewMax; w.ship.crew = 6;
    w.ai.encounterCooldown = REST.won; w.ai.decide(e); expect(e.ai.mode).not.toBe('hunt'); w.ai.encounterCooldown = 0; w.ai.decide(e); expect(e.ai.mode).toBe('hunt');
  });
  it('sends no villain after a captain who has just lost a ship', () => { const w = make(); w.nemesisState.mendoza.hunting = true; w.flags.shipLost = w.time.totalDays; w.ai.updateNemeses(); expect(w.entities.length).toBe(0); });
});
describe('villains and beginners', () => {
  it('takes up nobody\u2019s trail until the first jobs are done', () => {
    const w = make(); w.player.fame = 60; w.flags.voyage = { done: true, over: w.time.totalDays }; const hunted = () => Object.values(w.nemesisState).some((s) => s.hunting);
    for (let i = 0; i < 1500; i++) nemesisTick(w); expect(hunted()).toBe(false); w.player.stats.questsDone = 8; for (let i = 0; i < 1500; i++) nemesisTick(w); expect(hunted()).toBe(true);
  });
  it('sails off with his victory, and stays away', () => {
    const w = make(), st = w.nemesisState.mendoza; st.hunting = true; w.ai.updateNemeses(); const e = w.entities.find((x) => x.nemesisId === 'mendoza'); expect(e).toBeTruthy(); makeOff(e, clockOf(w));
    const d0 = Math.hypot(e.x - w.playerPos.x, e.z - w.playerPos.z); for (let i = 0; i < 3000 && e.alive; i++) w.ai.moveHunter(e, 0.1); expect(e.alive === false || Math.hypot(e.x - w.playerPos.x, e.z - w.playerPos.z) > d0).toBe(true);
    e.alive = true; e.x = w.playerPos.x + 1600; e.z = w.playerPos.z; w.ai.moveHunter(e, 0.1); expect(e.alive).toBe(false); w.entities = []; w.ai.updateNemeses(); expect(w.entities.length).toBe(0); w.time.totalDays += GLOATS + 1; w.ai.updateNemeses(); expect(w.entities.length).toBe(1);
  });
  it('gives no ship a name already on the water', () => { const borne = new Set(['Revenge', 'Merry Christmas']); for (let i = 0; i < 40; i++) expect(borne.has(christen('Pirate', i / 40, borne))).toBe(false); expect(christen('Pirate', 0)).toBe('Revenge'); });
  it('goes round the land to get at you', () => {
    const e = { shipClass: 'sloop', x: 0, z: 0, heading: 0, hull: 100, hullMax: 100, crew: 40, crewMax: 40, sails: 1 }, foe = { x: 0, z: 400, heading: 0, speed: 0 }; for (let i = 0; i < 200; i++) sailFoe(e, foe, 0.1, { wind: { dir: Math.PI, speed: 14 }, rng: { next: () => 0.5 }, via: { x: 400, z: 0 } }); expect(e.x).toBeGreaterThan(40);
  });
});
