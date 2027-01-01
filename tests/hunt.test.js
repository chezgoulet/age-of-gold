import { describe, it, expect } from 'vitest';
import { TREASURES } from '../src/sim/content.js';
import { planHunt, Hunt, markOf, bearing, turnBetween, compassPoint, MARKS } from '../src/sim/hunt.js';
import { wildTerrain } from '../src/render/setpieces.js';
import { coastDistance, rawHeight } from '../src/render/terrain.js';

const plan = (t) => { const terra = wildTerrain(`dig_${t.id}`, 30); return planHunt(t, (x, z) => coastDistance(terra, x, z), (x, z) => rawHeight(terra, x, z)); };

describe('finding the place to dig', () => {
  it('reads a compass the right way round', () => {
    const o = { x: 0, z: 0 }; expect(bearing(o, { x: 0, z: 5 })).toBe(0); expect(bearing(o, { x: 5, z: 0 })).toBe(90); expect(turnBetween(10, 350)).toBe(20); expect(compassPoint(225)).toBe('SW'); expect(compassPoint(355)).toBe('N');
  });
  it('gives every chart its own landmark, a second to cross it with, and no mark on the ground', () => {
    const kinds = new Set();
    for (const t of TREASURES) { const p = plan(t), [a, b] = p.marks; kinds.add(a.kind); expect(a.kind).toBe(markOf(t)); expect(b.kind).not.toBe(a.kind); expect(MARKS[b.kind]).toBeTruthy();
      expect(Math.hypot(p.landing.x - p.spot.x, p.landing.z - p.spot.z), t.id).toBeGreaterThan(19); }
    expect(kinds.size).toBe(6);
  });
  it('can be solved from the two bearings alone', () => {
    for (const t of TREASURES) {
      const p = plan(t), h = new Hunt(p, 'hard'), [a, b] = h.chart; expect(a.paces).toBe(null);
      let best = null, err = 1e9; for (let x = p.spot.x - 40; x < p.spot.x + 40; x += 0.8) for (let z = p.spot.z - 40; z < p.spot.z + 40; z += 0.8) { const e = Math.abs(turnBetween(bearing({ x, z }, p.marks[0]), Math.round(a.bearing))) + Math.abs(turnBetween(bearing({ x, z }, p.marks[1]), Math.round(b.bearing))); if (e < err) { err = e; best = { x, z }; } }
      expect(h.sound(best).found, t.id).toBe(true);
    }
  });
  it('says which way to go after a wrong hole', () => {
    const p = plan(TREASURES[0]), h = new Hunt(p); const r = h.sound(p.landing); expect(r.found).toBe(false); expect(h.tries).toBe(1); expect(r.say).toMatch(/bear|near|far/);
    expect(h.sighted(p.spot, h.chart[0].bearing + 3).kind).toBe(p.marks[0].kind); expect(h.sighted(p.spot, h.chart[0].bearing + 180)?.kind).not.toBe(p.marks[0].kind);
  });
});
