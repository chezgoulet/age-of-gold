import { describe, it, expect } from 'vitest';
import { strikeHouse, batter, mend, wallHeight, MOST } from '../src/sim/ruin.js';
import { LandBattle } from '../src/sim/landbattle.js';
import { World } from '../src/sim/world.js';
import { RNG } from '../src/core/rng.js';
const B = [{ id: 'a', x: 0, z: 0, w: 10, d: 8, h: 6, face: 0 }, { id: 'keep', fort: true, x: 30, z: 0, w: 12, d: 12, h: 7 }, { id: 'market', open: true, x: 0, z: 30, w: 14, d: 10, h: 3 }];
describe('houses under fire', () => {
  it('are holed on the side the ball came to, inside the wall and clear of the door', () => {
    for (let k = 0; k < 200; k++) {
      const r = new RNG(`h${k}`), at = { x: r.float(-9, 9), z: r.float(-8, 8) }, s = strikeHouse(B, at, r); if (!s) continue;
      expect(s.b).toBe('a'); expect(Math.abs(s.nx) + Math.abs(s.nz)).toBe(1); expect(s.nx ? Math.abs(s.x) : Math.abs(s.z)).toBe(s.nx ? 5 : 4); expect(Math.abs(s.u)).toBeLessThan(s.w / 2); expect(s.y).toBeLessThan(wallHeight(B[0]));
      if (s.nz === 1 && s.y < 3) expect(Math.abs(s.u)).toBeGreaterThan(s.r + 1);
    }
  });
  it('leaves forts, stalls and empty street alone', () => { const r = new RNG('q'); for (const at of [{ x: 30, z: 8 }, { x: 0, z: 30 }, { x: 80, z: 80 }]) expect(strikeHouse(B, at, r)).toBe(null); });
  it('costs the town, keeps to a limit, and is mended in time', () => {
    const r = new RNG('z'), many = Array.from({ length: 30 }, (_, i) => ({ id: `h${i}`, x: i * 20, z: 0, w: 10, d: 8, h: 6, face: 0 })), port = { prosperity: 1, unrest: 0 }, w = { time: { totalDays: 5 } };
    for (let i = 0; i < 30; i++) batter(w, port, many, { x: i * 20, z: -5 }, r);
    expect(port.scars.length).toBe(MOST); expect(port.prosperity).toBeLessThan(0.8); expect(port.unrest).toBeGreaterThan(0.3);
    mend(port, 20); expect(port.scars.length).toBe(MOST); mend(port, 36); expect(port.scars.length).toBeLessThan(MOST); expect(port.scars.length).toBeGreaterThan(0); mend(port, 200); expect(port.scars.length).toBe(0);
  });
  it('comes of a salvo among them, but not of one on the fort, and survives a save', () => {
    const w = new World({ seed: 3, player: { name: 'x', specialty: 'Navigation', nation: 'England' } }); w.giveStartingShip('brig'); const port = Object.values(w.ports)[0];
    const lb = new LandBattle({ world: w, port, rng: new RNG('lb').next.bind(new RNG('lb')), buildings: B, keep: { x: 30, z: 0 } });
    lb.land({ x: 30, z: 0, guns: 20, onFort: true }); expect(lb.houses).toBe(0); for (let i = 0; i < 4; i++) lb.land({ x: 0, z: 5, guns: 20 }); expect(lb.houses).toBeGreaterThan(0);
    const back = World.deserialize(JSON.parse(JSON.stringify(w.serialize()))); expect(back.ports[port.id].scars).toEqual(port.scars);
  });
});
