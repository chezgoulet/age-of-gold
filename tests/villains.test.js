import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { christen } from '../src/sim/ai.js';
import { makeOff, clockOf, sailFoe } from '../src/sim/seafight.js';
import { nemesisTick } from '../src/sim/politics.js';
const make = () => { const w = new World({ seed: 3, eraId: '1680', player: { name: 'A', nation: 'Spain' } }); w.giveStartingShip('sloop'); w.entities = []; w.playerPos = { x: 14040, z: 5504 }; return w; };
describe('villains and beginners', () => {
  it('takes up nobody\u2019s trail until the first jobs are done', () => {
    const w = make(); w.player.fame = 60; w.flags.voyage = { done: true, over: w.time.totalDays }; const hunted = () => Object.values(w.nemesisState).some((s) => s.hunting);
    for (let i = 0; i < 1500; i++) nemesisTick(w); expect(hunted()).toBe(false); w.player.stats.questsDone = 8; for (let i = 0; i < 1500; i++) nemesisTick(w); expect(hunted()).toBe(true);
  });
  it('sails off with his victory, and stays away', () => {
    const w = make(), st = w.nemesisState.mendoza; st.hunting = true; w.ai.updateNemeses(); const e = w.entities.find((x) => x.nemesisId === 'mendoza'); expect(e).toBeTruthy(); makeOff(e, clockOf(w));
    const d0 = Math.hypot(e.x - w.playerPos.x, e.z - w.playerPos.z); for (let i = 0; i < 3000 && e.alive; i++) w.ai.moveHunter(e, 0.1); expect(e.alive === false || Math.hypot(e.x - w.playerPos.x, e.z - w.playerPos.z) > d0).toBe(true);
    e.alive = true; e.x = w.playerPos.x + 1600; e.z = w.playerPos.z; w.ai.moveHunter(e, 0.1); expect(e.alive).toBe(false); w.entities = []; w.ai.updateNemeses(); expect(w.entities.length).toBe(0); w.time.totalDays += 41; w.ai.updateNemeses(); expect(w.entities.length).toBe(1);
  });
  it('gives no ship a name already on the water', () => { const borne = new Set(['Revenge', 'Merry Christmas']); for (let i = 0; i < 40; i++) expect(borne.has(christen('Pirate', i / 40, borne))).toBe(false); expect(christen('Pirate', 0)).toBe('Revenge'); });
  it('goes round the land to get at you', () => {
    const e = { shipClass: 'sloop', x: 0, z: 0, heading: 0, hull: 100, hullMax: 100, crew: 40, crewMax: 40, sails: 1 }, foe = { x: 0, z: 400, heading: 0, speed: 0 }; for (let i = 0; i < 200; i++) sailFoe(e, foe, 0.1, { wind: { dir: Math.PI, speed: 14 }, rng: { next: () => 0.5 }, via: { x: 400, z: 0 } }); expect(e.x).toBeGreaterThan(40);
  });
});
