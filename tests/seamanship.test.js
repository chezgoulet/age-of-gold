// The parts of sailing and command that live between the big systems.
import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { ShipBody } from '../src/render/ship.js';
import { rigFactor, salvageShip } from '../src/sim/combat.js';
import { crewTick, crewCasualties, crewFightPower, sharePlunder, shareDue, tire } from '../src/sim/crew.js';
import { musterHands, ringleader } from '../src/sim/hands.js';
import { derivedStats } from '../src/sim/player.js';
import { applyDanceResult } from '../src/sim/dance.js';
import { questTick, generateQuest } from '../src/sim/quests.js';
import { QUEST_TEMPLATES, DAUGHTERS } from '../src/sim/content.js';
import { leeOf } from '../src/game/afloat.js';
import { portTick } from '../src/sim/economy.js';
import { RNG } from '../src/core/rng.js';

const world = () => { const w = new World({ seed: 11, eraId: '1680', player: { name: 'T', specialty: 'Gunnery', nation: 'England' } }); w.giveStartingShip('brig'); w.ship.food = 300; return w; };
const run = (set, secs = 40) => { const b = new ShipBody({ heading: 1.6, classId: 'brig' }); Object.assign(b, set); for (let i = 0; i < secs * 20; i++) b.update(0.05, { wind: { dir: 0, speed: 14 } }); return Math.hypot(b.x, b.z); };

describe('seamanship', () => {
  it('slows a ship whose rig is shot away', () => {
    expect(run({ sailPct: 0.4 })).toBeLessThan(run({}) * 0.7); expect(run({ mastDown: true })).toBeLessThan(run({}) * 0.65);
    expect(rigFactor({ sails: 0.3 })).toBeLessThan(0.55); expect(rigFactor({})).toBe(1);
  });
  it('loses wind in the lee of another ship, and only there', () => {
    const me = { x: 0, z: 0, length: 24 }, up = (z, x = 0) => ({ x, z, length: 34 }); // wind from +z
    expect(leeOf(me, up(50), 0)).toBeGreaterThan(0.4); expect(leeOf(me, up(-50), 0)).toBe(0); expect(leeOf(me, up(50, 60), 0)).toBe(0); expect(run({ lee: 1 })).toBeLessThan(run({}) * 0.7);
  });
  it('rewards bracing the yards after a tack', () => {
    const tack = (work) => { const b = new ShipBody({ heading: 1.2, classId: 'brig' }); for (let i = 0; i < 200; i++) b.update(0.05, { wind: { dir: 0, speed: 14 } }); b.heading = -1.2; b.x = b.z = 0; for (let i = 0; i < 200; i++) { b.brace = work && Math.abs(b.trimError || 0) > 0.05 ? Math.sign(b.trimError) : 0; b.update(0.05, { wind: { dir: 0, speed: 14 } }); } return Math.hypot(b.x, b.z); };
    expect(tack(true)).toBeGreaterThan(tack(false) * 1.05);
  });
  it('blows in gusts and sometimes not at all', () => {
    const w = world(), g = []; for (let i = 0; i < 400; i++) { w._simClock += 0.5; w.advanceWeather(0.5); g.push(w.weather.gust); } expect(Math.max(...g)).toBeGreaterThan(0.05); expect(Math.min(...g)).toBeLessThan(-0.05);
    w.weather.storm = 0; w.weather.windSpeed = 14; w.weather.calm = 400; for (let i = 0; i < 300; i++) w.advanceWeather(0.5); expect(w.weather.windSpeed).toBeLessThan(6);
  });
});

describe('the company', () => {
  it('has names, and buries them', () => {
    const w = world(); w.ship.crew = 60; const hands = musterHands(w.ship, w.rng); expect(hands.length).toBe(12); expect(new Set(hands.map((h) => h.name)).size).toBe(12);
    const before = w.modifiers; w.ship.hands = []; expect(before.reload + before.speed + before.crewFight + before.turn).toBeGreaterThan(w.modifiers.reload + w.modifiers.speed + w.modifiers.crewFight + w.modifiers.turn);
    w.ship.hands = hands; crewCasualties(w.ship, 40, new RNG(2)); expect(w.ship.hands.length).toBeLessThan(12); crewTick(w, 1); expect(w.player.log.some((l) => /given to the sea/.test(l.text))).toBe(true); expect(ringleader(w.ship)).toBeTruthy();
  });
  it('fights worse tired and hungry', () => { const s = { crew: 50, morale: 60, food: 5 }, fresh = crewFightPower(s); tire(s, 80); const tired = crewFightPower(s); s.food = 0; expect(tired).toBeLessThan(fresh); expect(crewFightPower(s)).toBeLessThan(tired); });
  it('wants its share of the plunder', () => {
    const w = world(); w.ship.crew = 40; w.player.gold = 9000; w.ship.morale = 50; salvageShip(w, { classId: 'brig', valuable: 4000, cargo: {}, kind: 'pirate', name: 'X' }); expect(shareDue(w.ship)).toBe(1600);
    const kept = structuredClone(w.ship); const gold = w.player.gold; expect(sharePlunder(w).ok).toBe(true); expect(w.player.gold).toBe(gold - 1600); expect(w.ship.morale).toBeGreaterThan(60); expect(sharePlunder(w).ok).toBe(false);
    w.ship = kept; w.ship.unshared = 30; w.ship.morale = 60; w.rng.next = () => 0.99; for (let i = 0; i < 10; i++) crewTick(w, 1); expect(w.ship.morale).toBeLessThan(56);
  });
  it('ages', () => { const at = (age) => derivedStats({ age, specialty: 'Swordfighting', items: {}, skills: [] }, null); expect(at(50).stamina).toBeLessThan(at(30).stamina); expect(at(50).speed).toBeLessThan(at(30).speed); });
});

describe('consequences', () => {
  it('leaves a breached wall down until the masons have been', () => {
    const w = world(), p = w.ports.havana; p.breach = 2; p.breachDay = w.time.totalDays; portTick(p, 60, w); expect(p.breach).toBe(2);
    p.breachDay -= 60; portTick(p, 60, w); expect(p.breach).toBe(0);
  });
  it('makes the ballroom matter to the court, and to the other ladies', () => {
    const w = world(), [a, b] = DAUGHTERS, nation = w.ports[a.port].owner; w.relations[b.id].affection = 60; const rep = w.reputation(nation);
    applyDanceResult(w, a.id, { success: true, affection: 40, grace: 80, info: [] }); expect(w.reputation(nation)).toBeGreaterThan(rep); expect(w.relations[b.id].affection).toBeLessThan(60);
  });
  it('does not pay a bounty because the quarry sailed out of sight', () => {
    const w = world(), q = generateQuest(w, QUEST_TEMPLATES.find((t) => t.type === 'bounty')); q.status = 'active'; q.targetEntityId = 99999; w.quests.active.push(q); w.playerPos = { x: 2000, z: 1400 }; questTick(w, 1);
    expect(w.quests.completed.includes(q)).toBe(false); expect(w.entities.some((e) => e.id === q.targetEntityId)).toBe(true);
  });
});
