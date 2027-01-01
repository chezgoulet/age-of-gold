import { describe, it, expect } from 'vitest';
import { Skies, covering, nearestCover, notice, refuge } from '../src/sim/shelter.js';
import { giveWay, steer } from '../src/sim/steer.js';
import { NavGrid } from '../src/render/townlife.js';
import { overhead, shelters } from '../src/render/cover.js';
import { RNG } from '../src/core/rng.js';

describe('rain in town', () => {
  it('is judged with patience: no flicker as the rain comes and goes', () => {
    const s = new Skies(), r = new RNG('sky', 'x'); let turns = 0, was = s.update(1 / 60, 0, 0); expect(was).toBe('dry');
    for (let t = 0; t < 120; t += 1 / 60) { const storm = t < 60 ? t / 60 * 0.4 : (120 - t) / 60 * 0.4, now = s.update(1 / 60, Math.max(0, storm * 1.2 + (storm ? r.float(-0.1, 0.1) : 0)), storm); if (now !== was) turns++; was = now; }
    expect(turns).toBe(2); expect(was).toBe('dry');
    expect(s.update(9, 1, 0.8)).toBe('storm'); expect(s.update(1, 0.6, 0.5)).toBe('storm'); expect(s.update(1, 0.5, 0.4)).toBe('wet'); expect(s.update(60, 0, 0)).toBe('dry');
  });
  it('leaves a few at work, sends most to cover, and a storm sends nearly all indoors', () => {
    const count = (role, sky) => { const n = { work: 0, cover: 0, indoors: 0 }; for (let i = 0; i < 200; i++) n[refuge(role, i / 200, sky)]++; return n; };
    expect(count('merchant', 'wet').cover).toBeGreaterThan(170); expect(count('dockworker', 'wet').work).toBeGreaterThan(50); expect(count('dockworker', 'wet').work).toBeLessThan(100);
    expect(count('vendor', 'storm').indoors).toBeGreaterThan(180); expect(count('sailor', 'storm').work).toBe(0); for (const sky of ['wet', 'storm']) expect(count('guard', sky).work).toBe(200); expect(count('lady', 'dry').work).toBe(200);
  });
  it('is answered quickly, and trusted slowly when it stops', () => { for (const r of [0.1, 0.5, 0.9]) { expect(notice(r, 'dry', 'wet')).toBeLessThan(8); expect(notice(r, 'wet', 'dry')).toBeGreaterThan(notice(r, 'dry', 'wet')); } });
  it('puts no sack in hands that are full', () => { for (let i = 0; i < 50; i++) { expect(covering('dockworker', i / 50, true)).not.toBe('sack'); expect(covering('guard', i / 50)).toBeNull(); expect(covering('sailor', i / 50)).toBeTruthy(); } });
  it('fills the nearest free place first', () => { const a = { x: 3, z: 0, user: {} }, b = { x: 6, z: 0, user: null }, c = { x: 40, z: 0, user: null }; expect(nearestCover({ x: 0, z: 0 }, [c, a, b])).toBe(b); expect(nearestCover({ x: 0, z: 0 }, [c], 30)).toBeNull(); });
  it('finds standing room only where something hangs overhead', () => {
    const quad = (x0, z0, x1, z1, y) => ({ getVerticesData: () => [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1], getIndices: () => [0, 1, 2, 0, 2, 3] }), b = { x: 0, z: 0, w: 8, d: 6, face: 0, house: true };
    const over = overhead([quad(-4, 3, 4, 5.3, 5.2), quad(-4, -3, 4, 3, 5)], 2.2), out = shelters({ buildings: [b] }, over, { rng: new RNG('c', 'c') });
    expect(over(0, 4)).toBeCloseTo(3, 3); expect(over(0, 8)).toBe(Infinity); expect(out.length).toBeGreaterThan(8); for (const s of out) { expect(s.z).toBeGreaterThan(3.3); expect(s.z).toBeLessThan(5.2); expect(Math.abs(s.yaw)).toBeLessThan(0.4); }
  });
});

describe('people in a street', () => {
  /** Walkers with a place each to get to; returns the nearest any two came and whether all arrived. */
  const street = (folk, secs = 14) => {
    let near = 9; for (let t = 0; t < secs; t += 1 / 60) {
      for (const a of folk) { if (!a.v) continue; const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz); if (d < 0.3) { a.v = 0; a.vx = a.vz = 0; a.there = true; continue; } const rest = folk.filter((o) => o !== a), w = steer(a, dx / d, dz / d, a.v, rest, {}), g = giveWay(a, rest, 1 / 60); a.vx = w.x * a.v * w.slow; a.vz = w.z * a.v * w.slow; a.x += a.vx / 60 + g.x; a.z += a.vz / 60 + g.z; }
      for (const a of folk) for (const b of folk) if (a !== b) near = Math.min(near, Math.hypot(a.x - b.x, a.z - b.z));
    } return { near, done: folk.every((a) => a.there || a.tx == null) };
  };
  it('pass each other head on, crossing, and round a man standing in the way', () => {
    const walk = (x, z, tx, tz, v = 1.3) => ({ x, z, tx, tz, v, vx: 0, vz: 0 });
    let r = street([walk(0, 0, 0, 12), walk(0, 12, 0, 0)]); expect(r.done).toBe(true); expect(r.near).toBeGreaterThan(0.45);
    r = street([walk(0, 0, 0, 12), walk(6, 6, -6, 6)]); expect(r.done).toBe(true); expect(r.near).toBeGreaterThan(0.4);
    r = street([walk(0, 0, 0, 12), { x: 0, z: 6, vx: 0, vz: 0, r: 0.95 }]); expect(r.done).toBe(true); expect(r.near).toBeGreaterThan(0.6);
    r = street([walk(0, 0, 0, 12, 4), { x: 0.1, z: 6, vx: 0, vz: 0 }]); expect(r.done).toBe(true); expect(r.near).toBeGreaterThan(0.4);
  });
  it('go round a performance and not through it', () => {
    const nav = new NavGrid(() => true, { x0: -20, x1: 20, z0: -20, z1: 20 }), ring = { x: 0, z: 0, r: 3 }, a = { x: -12, z: 0.3 }, b = { x: 12, z: 0.3 }; expect(nav.path(a, b).length).toBe(1);
    let at = a, near = 99; for (const p of nav.path(a, b, ring)) { for (let u = 0; u <= 1; u += 0.02) near = Math.min(near, Math.hypot(at.x + (p.x - at.x) * u, at.z + (p.z - at.z) * u)); at = p; } expect(near).toBeGreaterThan(2.9); expect(at).toEqual(b);
    expect(nav.path(a, { x: 0, z: 0 }, ring)).toBeTruthy(); // the performers themselves may
  });
});
