import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { layUp, layUpCost } from '../src/sim/layup.js';
import { createTradeRoute } from '../src/sim/economy.js';
import { crewTick } from '../src/sim/crew.js';
import { PLAYER, TIME, dateParts } from '../src/sim/config.js';
import { captureNemesis } from '../src/sim/fates.js';

const make = (seed = 3) => { const w = new World({ seed, eraId: '1680', player: { name: 'T', specialty: 'Navigation', nation: 'England' } }); w.giveStartingShip('brig'); w.playerPos = { x: 3400, z: 400 }; w.player.gold = 500000; w.ship.crew = 50; return w; };

describe('the calendar', () => {
  it('keeps the date and the captain\u2019s age in step', () => {
    const w = make(), y = w.time.year; for (let i = 0; i < PLAYER.daysPerYear * 5; i++) { w.advanceClock(TIME.secondsPerDay); w.checkAging(); }
    expect(w.time.year - y).toBe(5); expect(w.player.age).toBe(PLAYER.startAge + 5); expect(dateParts(w).day).toBeLessThanOrEqual(30);
  });
  it('feeds twenty hands for a month on a ton, by the calendar', () => {
    const w = make(); w.ship.crew = 20; w.ship.food = 10; w.rng.next = () => 0.99; w.modifiers.spoilage = 0; const nights = 30 / TIME.calendarPerDay; crewTick(w, nights, TIME.calendarPerDay); expect(10 - w.ship.food).toBeGreaterThan(0.95); expect(10 - w.ship.food).toBeLessThan(1.6);
  });
});

describe('laying up', () => {
  it('spends the money, mends the ship and moves the world on', () => {
    const w = make(); w.ship.hull = 10; w.ship.morale = 30; w.ship.plunder = 5000; const c = layUpCost(w, 'year'), g = w.player.gold, r = layUp(w, 'year');
    expect(r.ok).toBe(true); expect(r.aged).toBe(1); expect(r.due).toBe(2000); expect(w.player.gold).toBeLessThanOrEqual(g - c - 2000 + 1); expect(w.ship.hull).toBe(w.ship.hullMax); expect(w.ship.morale).toBeGreaterThanOrEqual(72); expect(r.news.length).toBeGreaterThan(0); expect(w.entities.filter((e) => !e.special).length).toBe(0);
  });
  it('tells him what his own ships earned, and once which commissions were lost', () => {
    const w = make(); createTradeRoute(w, { from: 'santiago', to: 'port_royale', goodId: 'hides' }); const q = w.quests.available[0]; w.quests.active.push({ ...q, deadlineDay: 3, status: 'active' }); const r = layUp(w, 'year');
    expect(r.routes.runs).toBeGreaterThan(0); expect(r.routes.runs).toBe(w.tradeRoutes[0].runs); expect(r.routes.gold).toBe(w.tradeRoutes[0].profit); expect(r.news.filter((n) => n.includes(q.title)).length).toBe(1); expect(r.news.length).toBeLessThanOrEqual(9);
  });
  it('is refused to a captain who cannot pay', () => { const w = make(); w.player.gold = 10; expect(layUp(w, 'season').ok).toBe(false); });
  it('lets commissions lapse and tells him so', () => { const w = make(); const q = w.quests.available[0]; w.quests.active.push({ ...q, deadlineDay: 3, status: 'active' }); let lost = 0; w.events.on('questFailed', () => lost++); layUp(w, 'season'); expect(lost).toBe(1); });
  it('carries a whole career to retirement and then the last watch, with every crown still standing', () => {
    const fates = [];
    for (const seed of [1, 2]) {
      const w = make(seed); captureNemesis(w, 'mendoza'); const ages = []; w.events.on('aged', ({ age }) => ages.push(age)); for (let i = 0; i < 38; i++) expect(layUp(w, 'year').ok).toBe(true);
      expect(w.player.age).toBe(60); expect(ages).toContain(46); expect(w.flags.forcedRetirement).toBe(true);
      const held = (n) => Object.values(w.ports).filter((p) => p.owner === n && p.isPort).length; for (const n of ['England', 'France', 'Spain', 'Netherlands']) expect(held(n), n).toBeGreaterThan(0);
      expect(Object.values(w.ports).reduce((a, p) => a + p.wealth, 0) / Object.keys(w.ports).length).toBeGreaterThan(1.2); fates.push(w.nemesisState.mendoza.fate);
    }
    expect(fates.some((f) => f !== 'captive')).toBe(true); // no hold keeps every man for a lifetime
  });
});

describe('the heir', () => {
  it('gets a sound sloop, the family he was born to, and none of the old man\u2019s prisoners', async () => {
    const { createHeir } = await import('../src/sim/player.js'); const w = make(); w.player.family.sister.rescued = true; captureNemesis(w, 'mendoza'); w.flags.letterOfMarque = 'France';
    createHeir(w, { name: 'T II', specialty: 'Navigation', nation: 'England' });
    expect(w.ship.classId).toBe('sloop'); expect(w.ship.hull).toBeGreaterThan(50); expect(w.ship.hull).toBe(w.ship.hullMax); expect(w.ship.crew).toBeLessThanOrEqual(w.ship.crewMax);
    expect(w.player.family.sister.rescued).toBe(true); expect(w.nemesisState.mendoza.fate).toBe('escaped'); expect(w.flags.letterOfMarque).toBeNull();
  });
});
