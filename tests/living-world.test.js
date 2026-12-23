import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { HURRICANE, hurricaneForce, hurricaneWind, hurricaneTick, hurricaneStrain } from '../src/sim/hurricane.js';
import { decidePolicy, governorTick, POLICIES } from '../src/sim/governors.js';
import { customsStop, customsChoice } from '../src/sim/customs.js';
import { portPosition } from '../src/sim/geography.js';

const world = (seed = 7) => { const w = new World({ seed }); w.giveStartingShip('sloop'); return w; };

describe('hurricanes', () => {
  const h = { name: 'Test', x: 0, z: 0, power: 1, course: -1.3, age: 0, hit: {} };
  it('is calm in the eye, worst at the wall and nothing beyond its reach', () => {
    expect(hurricaneForce(h, 0, 0)).toBeLessThan(0.1);
    expect(hurricaneForce(h, HURRICANE.wall, 0)).toBeCloseTo(1, 1);
    expect(hurricaneForce(h, 700, 0)).toBeGreaterThan(0.2);
    expect(hurricaneForce(h, HURRICANE.reach, 0)).toBe(0);
  });
  it('turns anticlockwise, as northern storms do', () => {
    // East of the eye it blows from the south; north of it, from the east.
    const from = (x, z) => { const a = hurricaneWind(h, x, z); return [Math.sin(a), Math.cos(a)]; };
    expect(from(500, 0)[1]).toBeLessThan(-0.8);
    expect(from(0, 500)[0]).toBeGreaterThan(0.8);
  });
  it('comes only in season, crosses westward and blows out', () => {
    const w = world(); w.weather.season = 'dry';
    for (let i = 0; i < 400; i++) hurricaneTick(w, 240, 240);
    expect(w.weather.hurricane).toBeFalsy();
    w.weather.season = 'hurricane'; let n = 0; while (!w.weather.hurricane && n++ < 400) hurricaneTick(w, 240, 240);
    const x0 = w.weather.hurricane.x; for (let i = 0; i < 12; i++) hurricaneTick(w, 60, 240);
    expect(w.weather.hurricane.x).toBeLessThan(x0 - 1500);
    w.weather.season = 'dry'; for (let i = 0; i < 400 && w.weather.hurricane; i++) hurricaneTick(w, 60, 240);
    expect(w.weather.hurricane).toBeNull();
  });
  it('wrecks a town in its path once', () => {
    const w = world(), p = w.ports.martinique || Object.values(w.ports)[0], at = portPosition(p), before = p.prosperity;
    w.weather.hurricane = { ...h, x: at.x, z: at.z, hit: {} }; hurricaneTick(w, 1, 240);
    const after = p.prosperity; expect(after).toBeLessThan(before); hurricaneTick(w, 1, 240); expect(p.prosperity).toBe(after);
  });
  it('lets the sky clear in the eye and clear again afterwards', () => {
    const w = world(); w.weather.season = 'dry'; w.weather.frontTimer = 1e9; w.playerPos = { x: 5000, z: 3000 };
    w.weather.hurricane = { ...h, x: 5000 - HURRICANE.wall, z: 3000, hit: {} }; w.advanceWeather(0.01); expect(w.weather.storm).toBeGreaterThan(0.8);
    w.weather.hurricane.x = 5000; w.weather.hurricane.z = 3000; w.advanceWeather(0.01); expect(w.weather.storm).toBeLessThan(0.15);
    w.weather.hurricane = null; w.advanceWeather(0.01); expect(w.weather.storm).toBeLessThan(0.01);
  });
  it('punishes canvas', () => { expect(hurricaneStrain(1, 1).hull).toBeGreaterThan(hurricaneStrain(1, 0).hull * 3); expect(hurricaneStrain(0.3, 1).hull).toBe(0); });
  it('survives a save', () => { const w = world(); w.weather.hurricane = { ...h }; expect(World.deserialize(w.serialize()).weather.hurricane.name).toBe('Test'); });
});

describe('governors', () => {
  const ready = (w, id = 'havana') => { const p = w.ports[id]; Object.assign(p, { treasury: 2000, taxRate: 0.05, unrest: 0, defense: 4, garrison: 200, prosperity: 0.8, policy: null }); return p; };
  it('answers the state of the town', () => {
    const w = world(); w.politics.wars = []; w.entities = []; const p = ready(w);
    p.market.food.stock = 0; p.unrest = 0.6; expect(decidePolicy(w, p)).toBe('relief');
    p.market.food.stock = p.market.food.target * 2; p.unrest = 0; p.defense = 1; w.politics.wars = [['Spain', 'England']]; expect(decidePolicy(w, p)).toBe('fortify');
    p.defense = 4; w.politics.wars = []; w.politics.reputations.Spain = -80; w.player.fame = 90; p.treasury = 10; expect(['warrant', 'tax']).toContain(decidePolicy(w, p));
  });
  it('never spends what it has not got', () => { const w = world(); for (let d = 0; d < 120; d++) { w.time.totalDays = d; governorTick(w); } for (const p of Object.values(w.ports)) if (p.treasury != null) expect(p.treasury).toBeGreaterThanOrEqual(0); });
  it('uses a range of policies over a year and keeps towns within bounds', () => {
    const w = world(), seen = new Set(); w.events.on('policy', ({ id }) => seen.add(id));
    for (let d = 0; d < 360; d++) { w.time.totalDays = d; governorTick(w); w.entities.length = 0; }
    expect(seen.size).toBeGreaterThanOrEqual(5); for (const id of seen) expect(POLICIES[id]).toBeTruthy();
    for (const p of Object.values(w.ports)) { expect(p.unrest).toBeLessThanOrEqual(1); expect(p.defense).toBeLessThanOrEqual(4); expect(p.taxRate).toBeLessThanOrEqual(0.161); }
  });
});

describe('customs', () => {
  const caught = () => { const w = world(), p = w.ports.havana; w.ship.cargo = { guns: 10, sugar: 5 }; p.suspicion = 1.5; p.policy = 'warrant'; let s = null; for (let i = 0; i < 60 && !s; i++) s = customsStop(w, p); return [w, p, s]; };
  it('looks only for contraband, and never in a haven', () => {
    const w = world(); w.ship.cargo = { sugar: 20 }; for (let i = 0; i < 50; i++) expect(customsStop(w, w.ports.havana)).toBeNull();
    w.ship.cargo = { guns: 20 }; const haven = Object.values(w.ports).find((p) => p.isHaven); for (let i = 0; i < 50; i++) expect(customsStop(w, haven)).toBeNull();
  });
  it('takes duty and leaves the cargo', () => { const [w, p, s] = caught(); w.player.gold = 99999; expect(customsChoice(w, p, s, 'declare').ok).toBe(true); expect(w.player.gold).toBe(99999 - s.duty); expect(w.ship.cargo.guns).toBe(10); });
  it('seizes contraband alone when the duty cannot be met', () => { const [w, p, s] = caught(); w.player.gold = 0; expect(customsChoice(w, p, s, 'declare').ok).toBe(false); expect(w.ship.cargo.guns).toBeUndefined(); expect(w.ship.cargo.sugar).toBe(5); });
  it('lets a captain refuse and leave', () => { const [w, p, s] = caught(); const r = customsChoice(w, p, s, 'refuse'); expect(r.leave).toBe(true); expect(w.ship.cargo.guns).toBe(10); });
  it('never drives gold negative', () => { for (const c of ['bribe', 'hide']) for (let i = 0; i < 20; i++) { const [w, p, s] = caught(); w.player.gold = i * 12; customsChoice(w, p, s, c); expect(w.player.gold).toBeGreaterThanOrEqual(0); } });
});

it('politics keeps moving after a long career is loaded', () => {
  const w = world(); w._lastPoliticsDay = 90000; const l = World.deserialize(w.serialize()); for (let i = 0; i < 60; i++) l.advance(0.1); expect(l._lastPoliticsDay).toBeGreaterThan(3); expect(l._lastPoliticsDay).toBeLessThan(10);
});
