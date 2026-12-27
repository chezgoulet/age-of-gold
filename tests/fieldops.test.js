// Raids and landings on real town ground: nobody walks through walls, watchmen
// can be avoided, and a landing can be won or lost on its merits.
import { describe, it, expect } from 'vitest';
import { generateTownLayout, walkHeightAt } from '../src/render/port.js';
import { NavGrid } from '../src/render/townlife.js';
import { sightTo } from '../src/render/fieldops.js';
import { StealthState } from '../src/sim/stealth.js';
import { LandBattle } from '../src/sim/landbattle.js';
import { World } from '../src/sim/world.js';
import { fightOut } from './lib/landbot.js';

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
  const field = (id, crew, seed, captain) => {
    const { L, nav } = ground(id), at = (p) => nav.pos(nav.nearest(p.x, p.z)); let stuck = 0;
    const b = new LandBattle({ world: { ship: { crew, classId: 'brigantine' } }, port: world.ports[id], rng: seeded(seed), nav, obstacles: L.obstacles, keep: at(L.points.fort),
      spawns: { player: [[-9, 47], [9, 47], [-14, 54], [14, 54]].map(([x, z]) => at({ x, z })), enemy: [L.points.plaza, L.points.governor, { x: -20, z: 5 }, { x: 20, z: 5 }, L.points.fort].map(at) } });
    const step = b.update.bind(b); b.update = (dt) => { const r = step(dt); for (const s of b.squads()) if (inside(L, s, -0.3)) stuck++; return r; };
    return { b: fightOut(b, captain), stuck };
  };
  const wins = (id, crew, captain) => [1, 2, 3, 4].filter((k) => field(id, crew, k * 91, captain).b.status === 'victory').length;
  it('march round the houses, never through them', () => { expect(field('cartagena', 70, 3, 'ground').stuck).toBe(0); });
  it('are won by using the ground, not by shouting charge, nor from the beach', () => {
    expect(wins('havana', 70, 'ground')).toBeGreaterThanOrEqual(3); expect(wins('havana', 70, 'charge')).toBeLessThanOrEqual(1); expect(wins('havana', 70, 'beach')).toBe(0); expect(wins('tortuga', 40, 'beach')).toBe(0);
  }, 60000);
  it('make a blind charge dear at any guarded town, however many you bring', () => {
    for (const id of ['antigua', 'havana', 'port_royale']) { expect(wins(id, 80, 'charge'), id).toBeLessThanOrEqual(1); expect(wins(id, 80, 'ground'), id).toBeGreaterThanOrEqual(3); }
  }, 60000);
  it('hold a volley for a charge while steady, and have none once shaken', () => {
    const volley = (morale) => { const b = new LandBattle({ world: { ship: { crew: 80, classId: 'brigantine' } }, port: { defense: 3, garrison: 160 }, rng: () => 0.5 }), a = b.playerSquads[0], t = b.enemySquads[0]; Object.assign(t, { x: 0, z: 0, heading: 0, still: 5, morale }); Object.assign(a, { x: 0, z: 10 }); const n = a.soldiers; b.receive(t, a); return n - a.soldiers; };
    expect(volley(65)).toBeGreaterThanOrEqual(3); expect(volley(30)).toBe(0);
  });
  it('still need men enough', () => { expect(wins('havana', 40, 'ground')).toBeLessThanOrEqual(1); expect(wins('havana', 110, 'ground')).toBeGreaterThanOrEqual(3); }, 60000);
  it('last long enough to give orders in', () => { expect(field('havana', 70, 91, 'ground').b.time).toBeGreaterThan(60); });
  it('reward a flank and punish the open', () => {
    const b = new LandBattle({ world: { ship: { crew: 60 } }, port: world.ports.havana, obstacles: [{ x: 0, z: 0, w: 6, d: 6 }] }), a = b.playerSquads[0], t = b.enemySquads[0];
    expect(b.coverAt(4, 0)).toBe(0.5); expect(b.coverAt(20, 0)).toBe(0); Object.assign(t, { x: 0, z: 0, heading: 0 }); Object.assign(a, { x: 0, z: 10 }); expect(b.flanked(a, t)).toBe(false); Object.assign(a, { x: 10, z: 0 }); expect(b.flanked(a, t)).toBe(true);
  });
});
