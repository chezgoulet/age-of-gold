import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { roadstead } from '../src/sim/geography.js';
import { course, tempted, WAYS } from '../src/sim/hunters.js';

const make = () => { const w = new World({ seed: 3, player: { name: 'T', nation: 'England' } }); w.giveStartingShip('brig'); w.player.gold = 500; w.ship.cargo = {}; w.ship.crew = w.ship.crewMax; w.playerPos = { x: 0, z: 0 }; return w; };
describe('enemies with habits', () => {
  it('the hunter comes straight on', () => { const w = make(); expect(course(w, { nemesisId: 'montalban', x: 800, z: 0 }, w.playerPos)).toMatchObject({ x: 0, z: 0, waiting: false }); });
  it('the raider watches from out of range until there is something to take', () => {
    const w = make(), e = { nemesisId: 'raymondo', x: 800, z: 0 }; let c = course(w, e, w.playerPos); expect(c.waiting).toBe(true); expect(Math.hypot(c.x, c.z)).toBeCloseTo(WAYS.shadow, 0); e.waiting = true;
    w.player.gold = 9000; expect(tempted(w)).toBe(true); c = course(w, e, w.playerPos); expect(c).toMatchObject({ x: 0, waiting: false }); expect(e.pounced).toBe(true); w.player.gold = 0; w.ship.hull = w.ship.hullMax * 0.3; expect(tempted(w)).toBe(true);
  });
  it('the raider turns when he is run down, or when you carry a warrant for him', () => {
    const w = make(), e = { nemesisId: 'raymondo', x: 300, z: 0, waiting: true }; expect(course(w, e, w.playerPos).waiting).toBe(false); const f = { nemesisId: 'raymondo', x: 800, z: 0 }; expect(course(w, f, w.playerPos).waiting).toBe(true); w.quests.active.push({ id: 'q', type: 'hunt', targetNemesis: 'raymondo' }); expect(course(w, f, w.playerPos).waiting).toBe(false);
  });
  it('the patrol holds its water and gives up a captain who leaves it', () => {
    const w = make(), e = { nemesisId: 'mendoza', x: 750, z: 0 }; expect(course(w, e, { x: 0, z: 0 }).waiting).toBe(true); expect(course(w, e, { x: 300, z: 0 }).waiting).toBe(false); expect(course(w, e, { x: -400, z: 0 }).waiting).toBe(true); expect(course(w, e, { x: -1600, z: 0 }).gone).toBe(true);
  });
  it('and the sea runs it', () => {
    const w = make(), n = w.nemesisState.mendoza; w.playerPos = { x: 14040, z: 5504 }; n.hunting = true; w.ai.updateNemeses(); const e = w.entities.find((x) => x.nemesisId === 'mendoza'); expect(e).toBeTruthy(); w.ai.moveHunter(e, 0.1); w.playerPos = { x: 20500, z: 5504 }; w.ai.moveHunter(e, 0.1); expect(e.alive).toBe(false); w.entities = []; w.ai.updateNemeses(); expect(w.entities.length).toBe(0);
  });
  it('a villain is found where the talk puts him, and waits to be challenged', () => {
    const w = make(), at = roadstead(w.ports[w.nemesisState.raymondo.lastSeen]); w.player.gold = 9000; w.playerPos = { x: at.x + 3000, z: at.z }; w.ai.updateNemeses(); expect(w.entities.some((e) => e.nemesisId)).toBe(false);
    w.playerPos = { x: at.x, z: at.z }; w.ai.updateNemeses(); const e = w.entities.find((x) => x.nemesisId === 'raymondo'); expect(e.lair).toBe(w.nemesisState.raymondo.lastSeen); expect(course(w, e, w.playerPos)).toMatchObject({ waiting: true, gone: false });
    for (let i = 0; i < 600; i++) w.ai.moveHunter(e, 0.1); expect(Math.hypot(e.x - at.x, e.z - at.z)).toBeLessThan(800); e.inFight = true; expect(course(w, e, w.playerPos).waiting).toBe(false);
    e.inFight = false; w.nemesisState.raymondo.hunting = true; w.ai.updateNemeses(); expect(e.lair).toBeFalsy(); expect(w.entities.filter((x) => x.nemesisId === 'raymondo').length).toBe(1);
    const v = make(); v.playerPos = { x: at.x, z: at.z }; for (const s of Object.values(v.nemesisState)) s.lastSeen = w.nemesisState.raymondo.lastSeen; v.ai.updateNemeses(); expect(v.entities.filter((x) => x.lair).length).toBe(1); // one villain to a harbour
  });
});
