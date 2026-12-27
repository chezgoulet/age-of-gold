import { describe, it, expect } from 'vitest';
import { LandBattle } from '../src/sim/landbattle.js';
import { StealthState } from '../src/sim/stealth.js';
import { Drill, DRILLS } from '../src/game/drill.js';
import { lessonsHTML } from '../src/game/lessons.js';

const game = (o) => ({ world: { flags: {} }, audio: { sfx() {} }, input: { isDown: () => false }, ...o });
describe('the first landing', () => {
  it('gives the captain time, one order at a time, and is not said twice', () => {
    const b = new LandBattle({ world: { ship: { crew: 80, classId: 'sloop' } }, port: { defense: 2, garrison: 120 }, rng: () => 0.5 }), g = game({ mode: 'land', landBattle: b }), D = new Drill(); const at = b.enemySquads.map((s) => [s.x, s.z]);
    for (let i = 0; i < 3000; i++) { D.card(g, 1 / 30); b.update(1 / 30); } expect(D.at.i).toBe(0); expect(b.enemySquads.map((s) => [s.x, s.z])).toEqual(at); expect(b.time).toBeLessThan(0.1); expect(b.playerSquads.every((s) => s.soldiers === s.maxSoldiers)).toBe(true);
    b.select(1); expect(D.card(g, 0.1).id).toBe('drill_send'); b.order('move', { x: 0, z: 20 }); expect(D.card(g, 0.1).id).toBe('drill_guns'); D.card(g, 0.1); expect(b.mustering).toBe(false); b.bombard(); expect(D.card(g, 0.1).id).toBe('drill_charge'); b.order('charge'); expect(D.card(g, 0.1).id).toBe('drill_gate'); expect(D.card(g, 30)).toBeNull(); expect(g.world.flags.drills.land).toBe(true); expect(D.card(g, 0.1)).toBeNull();
  });
  it('ends the truce when the captain leads them up instead, or opens with the guns', () => {
    for (const act of [(b) => b.playerSquads.forEach((s) => { s.z -= 20; }), (b) => b.bombard()]) {
      const b = new LandBattle({ world: { ship: { crew: 80, classId: 'sloop' } }, port: { defense: 2, garrison: 120 }, rng: () => 0.5 }), g = game({ mode: 'land', landBattle: b }), D = new Drill(); D.card(g, 0.1); expect(b.mustering).toBe(true);
      act(b); for (let i = 0; i < 4; i++) D.card(g, 0.1); expect(b.mustering).toBe(false);
    }
  });
});
describe('the first night ashore', () => {
  it('moves on when a thing is done, or when it has been said long enough', () => {
    const s = new StealthState({ rng: () => 0.5, exit: { x: 0, z: 30 } }), g = game({ mode: 'stealth', stealth: s, charPos: { x: 0, z: 0 } }), D = new Drill(); expect(D.card(g, 0.1).id).toBe('drill_low'); g.input.isDown = () => true; g.portPlayerMoving = true; expect(D.card(g, 1.5).id).toBe('drill_dark'); expect(D.card(g, 41).id).toBe('drill_stone'); s.stoneAt = 4; expect(D.card(g, 0.1).id).toBe('drill_behind'); s.takedowns = 1; expect(D.card(g, 0.1).id).toBe('drill_seen'); expect(D.card(g, 20)).toBeNull();
  });
  it('is all in the log afterwards', () => { const h = lessonsHTML({ flags: {} }); for (const d of [...DRILLS.land, ...DRILLS.stealth]) expect(h).toContain(d.title); expect(h).not.toContain('<p></p>'); expect(h).toContain('Parry'); });
});
