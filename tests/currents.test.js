import { describe, it, expect } from 'vitest';
import { WORLD } from '../src/sim/config.js';
import { SHIPS, PORTS, ERAS } from '../src/sim/content.js';
import { currentAt, STREAMS, OUTER } from '../src/sim/currents.js';
import { portPosition, landDistance, projectLonLat, roadstead } from '../src/sim/geography.js';
import { classesFor } from '../src/sim/fleets.js';
import { overheard, subjects, BANTER } from '../src/sim/banter.js';
import { availabilityForShipyard } from '../src/sim/economy.js';
import { World } from '../src/sim/world.js';

const game = (eraId = '1680') => { const w = new World({ seed: 5, eraId, player: { nation: 'England' } }); w.giveStartingShip('sloop'); w.ship.crew = 40; w.ship.food = 60; w.ship.morale = 60; return w; };

describe('ocean currents', () => {
  it('turns every hull back before the end of the sea, on all sides', () => {
    const fast = Math.max(...SHIPS.map((s) => s.speed)) * 0.95 * 1.7 * 1.35;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7]]) {
      let x = WORLD.xMax / 2 + dx * WORLD.xMax / 2, z = WORLD.zMax / 2 + dz * WORLD.zMax / 2, far = 0;
      for (let i = 0; i < 6000; i++) { const c = currentAt(x, z); x += (dx * fast + c.x) * 0.05; z += (dz * fast + c.z) * 0.05; far = Math.max(far, c.edge); }
      expect(far).toBeGreaterThan(0.2); expect(far).toBeLessThan(0.999);
    }
    expect(OUTER).toBeGreaterThan(400);
  });
  it('runs the Gulf Stream north past Florida and leaves harbours slack', () => {
    const at = projectLonLat(-79.67, 27), c = currentAt(at.x, at.z); expect(c.name).toBe('Gulf Stream'); expect(c.z).toBeGreaterThan(1);
    for (const s of STREAMS) for (let i = 1; i < s.pts.length; i++) for (let f = 0; f <= 1; f += 0.05) {
      const a = s.pts[i - 1], b = s.pts[i], x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
      expect(-landDistance(x, z), `${s.name} ${Math.round(x)},${Math.round(z)}`).toBeGreaterThan(60);
    }
    for (const q of PORTS) { const a = portPosition(q), h = currentAt(a.x, a.z + 120); expect(Math.hypot(h.x, h.z), q.id).toBeLessThan(0.1); expect(roadstead(q).z).toBeGreaterThan(a.z); }
    expect(STREAMS.length).toBe(2);
  });
});

describe('Bermuda', () => {
  it('lies in the far north-east and is added to older saves', () => {
    const b = portPosition(PORTS.find((p) => p.id === 'bermuda')); for (const p of PORTS) expect(portPosition(p).z).toBeLessThanOrEqual(b.z);
    const w = game(), d = JSON.parse(JSON.stringify(w.serialize())); delete d.ports.bermuda;
    const back = World.deserialize(d); expect(back.ports.bermuda.market.sugar.price).toBeGreaterThan(0);
  });
});

describe('ships of their time', () => {
  it('gives each era its own hulls at sea and in the yards', () => {
    const seen = ERAS.map((e) => { const s = new Set(); for (const k of ['merchant', 'navy', 'pirate', 'smuggler', 'troops', 'governor', 'settlers']) for (const n of ['England', 'France', 'Spain', 'Netherlands', 'Pirate']) { const l = classesFor(k, n, e.startYear); expect(l.length).toBeGreaterThan(0); l.forEach((c) => s.add(c)); } return [...s].sort().join(); });
    expect(new Set(seen).size).toBeGreaterThanOrEqual(5);
    expect(classesFor('navy', 'Spain', 1600)).not.toContain('frigate'); expect(classesFor('navy', 'England', 1680)).toContain('ship_of_the_line');
    for (const e of ERAS) { const w = game(e.id); for (const p of Object.values(w.ports)) if (p.type === 'port') expect(availabilityForShipyard(w, p).length, `${e.id} ${p.id}`).toBeGreaterThan(2); }
  });
});

describe('talk on deck', () => {
  it('speaks to the state of the ship, by name, without repeating itself', () => {
    const w = game(); w.time.hour = 12; w.weather.storm = 0; w.weather.calm = 0; const names = new Set();
    w.ship.food = 1; expect(subjects(w)).toContain('hungry'); w.ship.food = 60; w.weather.storm = 0.9; expect(subjects(w)).toEqual(['storm']);
    const said = []; for (let i = 0; i < BANTER.storm.length; i++) { const t = overheard(w, {}); said.push(t[0].text); t.forEach((l) => names.add(l.name)); expect(t[0].name).not.toBe(t[1]?.name); }
    expect(new Set(said).size).toBe(BANTER.storm.length); expect(names.size).toBeGreaterThan(1);
    w.weather.storm = 0; for (let i = 0; i < 60; i++) for (const l of overheard(w, { deg: 100 })) expect(l.text).not.toMatch(/[{}]|undefined/);
  });
});
