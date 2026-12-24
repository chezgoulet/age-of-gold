import { describe, it, expect } from 'vitest';
import lore from '../src/data/lore.json';
import { World } from '../src/sim/world.js';
import { PORTS } from '../src/sim/content.js';
import { RNG } from '../src/core/rng.js';
import { townNews, townLine, townTalk, townName } from '../src/sim/gossip.js';
import { declareWar } from '../src/sim/politics.js';
import { NavGrid, appetite, townSpots } from '../src/render/townlife.js';
import { toolFor, pieceFor } from '../src/render/tools.js';
import { generateTownLayout, walkHeightAt } from '../src/render/port.js';
import { townProfile, ROLE_BEHAVIOUR } from '../src/sim/towns.js';

const world = new World({ seed: 5 });

describe('hands at work', () => {
  it('hold the tool for the job, and put it down to walk', () => {
    const yard = { type: 'yard', state: 'workChop' }, bench = { type: 'yard', state: 'workFix' }, post = { type: 'post', state: 'workFix' };
    expect(toolFor('carpenter', yard, 'workChop')).toBe('hatchet'); expect(toolFor('blacksmith', yard, 'workChop')).toBe('hammer'); expect(toolFor('carpenter', bench, 'workFix')).toBe('hammer');
    expect(toolFor('carpenter', yard, 'walk', true)).toBe(null); expect(toolFor('salter', post, 'workCarry', true)).toBe('rake'); expect(toolFor('salter', { type: 'home' }, 'interact')).toBe(null);
    expect(pieceFor(yard)).toBe('trestle'); expect(pieceFor(bench)).toBe('plank'); expect(pieceFor(post, 'fisher')).toBe('net'); expect(pieceFor(post, 'miller')).toBe(null);
  });
  it('find room in the yard clear of the lumber', () => {
    for (const p of PORTS.filter((q) => q.type === 'port').slice(0, 14)) {
      const l = generateTownLayout(p); l.clutter = [{ x: l.points.shipwright?.x || 0, z: (l.points.shipwright?.z || 0) + 1, r: 1.2 }];
      const nav = new NavGrid((x, z) => walkHeightAt(l, x, z) > 1.2 && !l.obstacles.some((o) => Math.abs(x - o.x) < o.w / 2 + 0.35 && Math.abs(z - o.z) < o.d / 2 + 0.35)), yard = townSpots(l, townProfile(p), [], nav, new RNG(p.id)).filter((s) => s.type === 'yard');
      for (const s of yard) for (const c of l.clutter) expect(Math.hypot(s.x - c.x, s.z - c.z), p.id).toBeGreaterThan(c.r);
    }
  });
});

describe('street talk', () => {
  it('gives every settlement its own lore and every trade something to say', () => {
    for (const p of PORTS) expect(lore.ports[p.id]?.length, p.id).toBeGreaterThanOrEqual(2);
    for (const r of Object.keys(ROLE_BEHAVIOUR)) if (!['governor', 'daughter'].includes(r)) expect(lore.trades[r]?.length, r).toBeGreaterThan(0);
  });
  it('reports the running simulation', () => {
    const w = new World({ seed: 9 }), port = Object.values(w.ports).find((p) => p.owner === 'France' && p.isPort);
    w.politics.wars = []; expect(townNews(w, port).some((n) => n.topic === 'war')).toBe(false);
    declareWar(w, 'France', 'Spain'); expect(townNews(w, port).some((n) => n.topic === 'war' && /Spain/.test(n.text))).toBe(true);
    port.blockade = true; expect(townNews(w, port).some((n) => n.topic === 'blockade')).toBe(true);
  });
  it('always produces finished sentences', () => {
    const rng = new RNG(1, 'talk');
    for (const p of Object.values(world.ports)) for (let i = 0; i < 12; i++) for (const s of [townLine(world, p, 'sailor', rng), ...townTalk(world, p, rng), townName(p.owner, i % 2, i)]) { expect(s).toBeTruthy(); expect(s).not.toMatch(/undefined|null|NaN|\[object/); }
  });
});

describe('daily round', () => {
  it('works by day, drinks in the evening and sleeps at night', () => {
    expect(appetite('vendor', 'stall', 10)).toBeGreaterThan(appetite('vendor', 'tavern', 10));
    expect(appetite('merchant', 'home', 2)).toBeGreaterThan(appetite('merchant', 'tavern', 2));
    expect(appetite('drunk', 'tavern', 23)).toBeGreaterThan(appetite('drunk', 'home', 23));
    expect(appetite('sailor', 'cargo', 12, 0.9)).toBe(0); expect(appetite('sailor', 'home', 12, 0.9)).toBeGreaterThan(0);
  });
  it.each(['tortuga', 'havana', 'port_royale', 'darien_village', 'mission_san_luis', 'roatan_haven'])('%s: people can walk between everything there is to do', (id) => {
    const port = world.ports[id], layout = generateTownLayout(PORTS.find((p) => p.id === id)), prof = townProfile(port, world);
    const hits = (x, z, pad) => layout.obstacles.some((o) => Math.abs(x - o.x) < o.w / 2 + pad && Math.abs(z - o.z) < o.d / 2 + pad);
    const nav = new NavGrid((x, z) => walkHeightAt(layout, x, z) > 1.2 && !hits(x, z, 0.35)), spots = townSpots(layout, prof, [], nav, new RNG(1, 'x'));
    expect(spots.length).toBeGreaterThan(14);
    const from = spots.find((s) => s.type === 'chat'); let lost = 0;
    for (const s of spots) { const p = nav.path(from, s); if (!p) { lost++; continue; } let at = from; for (const n of p.slice(0, -1)) { expect(nav.free(n.x, n.z)).toBe(true); at = n; } expect(Math.hypot((p.at(-1) || at).x - s.x, (p.at(-1) || at).z - s.z)).toBeLessThan(8); }
    expect(lost / spots.length).toBeLessThan(0.1);
  });
});
