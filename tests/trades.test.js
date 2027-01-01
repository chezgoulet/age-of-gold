import { describe, it, expect } from 'vitest';
import { localErrand } from '../src/sim/quests.js';
import { World } from '../src/sim/world.js';
import { seasonWind, tradeWind, veerFor, haul } from '../src/sim/trades.js';
import { planVoyage, firstHarbour, fairFor } from '../src/sim/firstvoyage.js';
import { roadstead, avoidIslands, portPosition } from '../src/sim/geography.js';
import { pointOfSail } from '../src/sim/seafight.js';

const deg = (a) => ((a * 180 / Math.PI) % 360 + 360) % 360;
const make = (nation = 'England', seed = 3) => { const w = new World({ seed, eraId: '1680', player: { name: 'A', specialty: 'Navigation', nation }, difficulty: 'normal' }); w.giveStartingShip('sloop'); return w; };

describe('the trade wind', () => {
  it('blows out of the east, more northerly in winter', () => {
    expect(deg(seasonWind(15))).toBeCloseTo(66, 0); expect(deg(seasonWind(195))).toBeCloseTo(100, 0);
    for (let seed = 1; seed < 9; seed++) { const w = make('England', seed); let easterly = 0, n = 0; for (let i = 0; i < 4000; i++) { w.advanceWeather(1); w._simClock = i; if (w.storm > 0.1) continue; n++; const d = deg(w.weather.windDir); if (d > 20 && d < 145) easterly++; } expect(easterly / n).toBeGreaterThan(0.85); }
  });
  it('comes down as a norther ahead of a winter front, and goes back to the east after', () => {
    const w = make(); w.time.day = 20; w.weather.veer = veerFor(w, 0.6); w.weather.storm = w.weather.front = 1; const d = deg(tradeWind(w)); expect(d < 50 || d > 320).toBe(true); w.weather.storm = w.weather.front = 0; expect(deg(tradeWind(w))).toBeGreaterThan(20);
  });
  it('gives a beginner a fair wind to the first port, and nobody else', () => {
    for (const n of ['England', 'France', 'Spain', 'Netherlands']) { const w = make(n); w.homePort = firstHarbour(w, n).id; const v = w.flags.voyage = planVoyage(w, w.homePort); v.step = 'passage'; expect(deg(v.wind)).toBeGreaterThan(19); expect(deg(v.wind)).toBeLessThan(141);
      let p = roadstead(w.ports[v.home]), len = 0, time = 0; const q = roadstead(w.ports[v.dest]); for (let i = 0; i < 40 && Math.hypot(q.x - p.x, q.z - p.z) > 40; i++) { const m = avoidIslands(p.x, p.z, q.x, q.z, v.dest), d = Math.hypot(m.x - p.x, m.z - p.z); if (d < 1) break; len += d; w.playerPos = { x: p.x, z: p.z }; time += d / Math.max(0.05, pointOfSail(Math.atan2(m.x - p.x, m.z - p.z), fairFor(w, 0)).efficiency); p = m; }
      expect(len / time, n).toBeGreaterThan(0.7); v.done = true; expect(fairFor(w, 1)).toBe(1); }
  });
});

describe('work for a new captain', () => {
  it('is never a long beat to windward', () => {
    for (const n of ['England', 'France', 'Spain', 'Netherlands']) for (const seed of [1, 2, 3, 4]) { const w = make(n, seed), id = firstHarbour(w, n).id, q = localErrand(w, id), way = haul(portPosition(w.ports[id]), portPosition(w.ports[q.dest]), seasonWind(1)); expect(way, `${n} ${id} ${q.dest}`).toBeLessThan(4200); expect(w.quests.available[0]).toBe(q); expect(localErrand(w, id)).toBe(q); }
  });
  it('counts a mile to windward as more than two', () => { expect(haul({ x: 0, z: 0 }, { x: 1000, z: 0 }, Math.PI / 2)).toBeGreaterThan(2000); expect(haul({ x: 0, z: 0 }, { x: -1000, z: 0 }, Math.PI / 2)).toBeLessThan(1300); });
});
