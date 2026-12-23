// Raids and landings on real town ground: nobody walks through walls, watchmen
// can be avoided, and a landing can be won or lost on its merits.
import { describe, it, expect } from 'vitest';
import { generateTownLayout, walkHeightAt } from '../src/render/port.js';
import { NavGrid } from '../src/render/townlife.js';
import { sightTo } from '../src/render/fieldops.js';
import { StealthState } from '../src/sim/stealth.js';
import { LandBattle } from '../src/sim/landbattle.js';
import { World } from '../src/sim/world.js';

const world = new World({ seed: 4 });
const inside = (L, p, pad = 0) => L.obstacles.some((o) => Math.abs(p.x - o.x) < o.w / 2 + pad && Math.abs(p.z - o.z) < o.d / 2 + pad);
const ground = (id) => {
  const L = generateTownLayout(world.ports[id]);
  return { L, nav: new NavGrid((x, z) => walkHeightAt(L, x, z) > 1.2 && !inside(L, { x, z }, 0.5)) };
};
const seeded = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

describe('sight lines', () => {
  it('stop at the first wall', () => {
    const wall = [{ x: 0, z: 10, w: 8, d: 2 }];
    expect(sightTo(wall, 0, 0, 0, 1, 30)).toBeCloseTo(9);
    expect(sightTo(wall, 0, 0, 0, -1, 30)).toBe(30);
    expect(sightTo(wall, 9, 0, 0, 1, 30)).toBe(30);
  });
});

describe('the night watch', () => {
  it('keeps to the streets on its beat, and starts away from the landing', () => {
    for (const id of ['port_royale', 'havana', 'tortuga']) {
      const { L, nav } = ground(id), start = L.points.dock;
      const st = new StealthState({ guards: L.guards, obstacles: L.obstacles, nav, lights: L.lanterns, start, rng: seeded() });
      for (let i = 0; i < 1200; i++) {
        st.update(0.05, { x: 500, z: 500, crouch: true, moving: false });
        if (i > 100) for (const g of st.guards) expect(inside(L, g, -0.2), `${id} guard in a wall`).toBe(false);
      }
    }
  });
  it('sees worse in the dark, and the raid goes on once the prisoner is out', () => {
    const st = new StealthState({ guards: [], lights: [{ x: 0, z: 0 }], prison: { x: 0, z: 0 }, exit: { x: 0, z: 40 } });
    expect(st.exposure(0, 1)).toBe(1); expect(st.exposure(40, 0)).toBeCloseTo(0.35);
    expect(st.freePrisoner({ x: 0, z: 0 }).ok).toBe(true); expect(st.status).toBe('active');
  });
});

describe('landings', () => {
  const fight = (id, crew, garrison, seed) => {
    const { L, nav } = ground(id), rng = seeded(seed), at = (x, z) => nav.pos(nav.nearest(x, z));
    const b = new LandBattle({ world: { ship: { crew, classId: 'brigantine' } }, port: { ...world.ports[id], garrison }, rng, nav, obstacles: L.obstacles,
      spawns: { player: [at(-9, 47), at(9, 47)], enemy: [at(L.points.plaza.x, L.points.plaza.z), at(0, -10), at(-20, 5)] } });
    let stuck = 0;
    for (let i = 0; i < 8000 && b.status === 'active'; i++) {
      if (i % 20 === 0) for (const s of b.alive('player')) { const f = b.nearestEnemy(s); if (!f) continue; const d = Math.hypot(f.x - s.x, f.z - s.z); b.order(d < 12 ? 'charge' : d < 24 && b.sees(s, f) ? 'hold' : 'move', { squadId: s.id, x: f.x, z: f.z }); }
      b.update(0.05); for (const s of b.squads()) if (inside(L, s, -0.3)) stuck++;
    }
    return { b, stuck };
  };
  it('march round the houses, never through them', () => { const { b, stuck } = fight('port_royale', 60, 140, 3); expect(stuck).toBe(0); expect(b.status).not.toBe('active'); });
  it('reward numbers: a strong crew wins and a weak one is thrown back', () => {
    const wins = (crew, gar) => [1, 2, 3, 4, 5, 6].filter((k) => fight('port_royale', crew, gar, k * 101).b.status === 'victory').length;
    expect(wins(120, 210)).toBeGreaterThanOrEqual(5); expect(wins(30, 210)).toBeLessThanOrEqual(1);
  });
  it('last long enough to give orders in', () => { expect(fight('havana', 60, 140, 9).b.time).toBeGreaterThan(25); });
});
