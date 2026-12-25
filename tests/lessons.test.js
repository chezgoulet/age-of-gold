import { describe, it, expect } from 'vitest';
import { Lessons, LESSONS } from '../src/game/lessons.js';

const game = () => ({ mode: 'sail', body: { x: 0, z: 0, rudder: 0, sailState: 2 }, ui: { currentPanel: null }, audio: { sfx() {} }, world: { flags: {}, time: { totalDays: 0 }, player: { stats: {} }, quests: { active: [], completed: [] } } });

describe('the first voyage', () => {
  it('waits for the captain, however long he takes', () => {
    const g = game(), L = new Lessons(g); for (let i = 0; i < 5000; i++) L.update(); expect(L.now.id).toBe('helm');
    g.body.rudder = 1; L.update(); g.body.rudder = 0; L.update(); expect(L.now.id).toBe('helm'); g.body.sailState = 1; L.update(); expect(L.now.id).toBe('chart');
    g.ui.currentPanel = 'map'; L.update(); expect(L.now.id).toBe('shore'); g.mode = 'port'; L.update(); L.update(); expect(L.now.id).toBe('town');
    g.world.quests.active.push({ objective: 'Go' }); L.update(); expect(L.now.id).toBe('aboard'); g.mode = 'sail'; L.update(); L.update(); expect(L.html()).toContain('Go'); g.world.quests.completed.push({}); L.update(); L.update(); expect(L.html()).toBeNull();
  });
  it('talks of guns only in a fight and swords only in a duel', () => {
    const g = game(), L = new Lessons(g); g.mode = 'battle'; g.guns = { load: { 1: 0, '-1': 0 } }; L.update(); expect(L.now.id).toBe('guns'); g.guns.load[1] = 5; L.update(); expect(L.now.id).toBe('fight'); g.mode = 'duel'; L.update(); L.update(); expect(L.now.id).toBe('duel'); g.mode = 'sail'; L.update(); L.update(); expect(L.told.duel).toBe(true); expect(L.now.id).toBe('helm');
  });
  it('is not read to an old hand', () => { const g = game(); g.world.time.totalDays = 9; const L = new Lessons(g); L.skipFor(g.world); L.update(); expect(L.now).toBeNull(); expect(LESSONS.length).toBe(9); });
});
