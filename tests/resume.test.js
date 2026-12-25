import { describe, it, expect } from 'vitest';
import { momentOf, keeps, sceneOf, ashore, warnOf, resume } from '../src/game/resume.js';

const game = (o = {}) => { const did = []; return { did, world: { flags: { atPort: null }, entities: [], ports: { havana: { id: 'havana' } }, time: { totalDays: 40 } }, ui: { toast() {} }, enterBattle: (e) => did.push(['battle', e.id]), startStealth: (p) => did.push(['stealth', p]), startLandBattle: (p) => did.push(['land', p]), company: { rising: () => did.push(['rising']) }, watchmen: { enter: () => did.push(['watch']) }, ...o }; };
describe('saving in the middle of things', () => {
  it('knows what a duel is about', () => { const g = game({ mode: 'duel', duelContext: { context: 'rival' } }); expect(momentOf(g)).toBe('dance'); expect(keeps(momentOf(g))).toBe(false); g.duelContext.context = 'boarding'; expect(momentOf(g)).toBe('duel'); expect(keeps(momentOf(g))).toBe(true); expect(warnOf('duel')).toBe('Game saved'); expect(warnOf('city')).not.toBe('Game saved'); });
  it('leaves a captain ashore if that is where he was', () => { const g = game({ mode: 'dance' }); expect(ashore(g)).toBe(false); g.world.flags.atPort = 'havana'; expect(ashore(g)).toBe(true); g.mode = 'battle'; expect(ashore(g)).toBe(false); });
  it('begins a fight, a raid, an assault and a rising again', () => {
    const g = game(); g.world.entities.push({ id: 7, alive: true, engaged: true }); const there = (o) => JSON.parse(JSON.stringify(sceneOf({ ...g, ...o })));
    resume(g, there({ mode: 'battle', combatTarget: 7 })); resume(g, there({ mode: 'stealth', stealthPortId: 'havana' })); resume(g, there({ mode: 'land', landPortId: 'havana' })); resume(g, there({ mode: 'duel', duelContext: { context: 'mutiny' } }));
    expect(g.did).toEqual([['battle', 7], ['stealth', 'havana'], ['land', 'havana'], ['rising']]); expect(g.world.entities[0].engaged).toBe(false); g.did.length = 0; g.world.entities[0].alive = false; resume(g, there({ mode: 'battle', combatTarget: 7 })); expect(g.did).toEqual([]);
  });
  it('does not let a captain sail out of a quarrel with the watch by loading', () => { const g = game({ mode: 'duel', duelContext: { context: 'watch' } }); g.world.flags.atPort = 'havana'; expect(ashore(g)).toBe(true); resume(g, sceneOf(g)); expect(g.did).toEqual([['watch']]); expect(g.world.ports.havana.affray.heat).toBe(6); });
});
