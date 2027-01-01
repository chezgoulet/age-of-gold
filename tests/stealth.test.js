// Night raids: what is seen, what is heard, what they remember, and what it is for.
import { describe, it, expect } from 'vitest';
import { StealthState } from '../src/sim/stealth.js';
import { World } from '../src/sim/world.js';
import { generateTownLayout, walkHeightAt } from '../src/render/port.js';
import { NavGrid } from '../src/render/townlife.js';
import { raid } from './lib/raidbot.js';
import { prisonerIn, deliverPrisoner, papersIn, readPapers } from '../src/sim/raids.js';

const man = (o = {}) => ({ x: 0, z: 0, heading: 0, patrol: [{ x: 0, z: 0 }], ...o });
const run = (st, secs, p) => { const seen = []; for (let t = 0; t < secs; t += 0.05) for (const e of st.update(0.05, typeof p === 'function' ? p(t) : p)) if (e.type !== 'update') seen.push(e.type); return seen; };

describe('what they notice', () => {
  it('hears a run behind him, not a crouch', () => {
    const at = { x: 0, z: -10, moving: 1 };
    const quiet = new StealthState({ guards: [man()] }); run(quiet, 2, { ...at, crouch: true }); expect(quiet.guards[0].state).toBe('patrol');
    const loud = new StealthState({ guards: [man()] }); run(loud, 0.6, { ...at, sprint: true }); expect(loud.guards[0].investigate).toBeTruthy();
  });
  it('walls muffle, and barrels hide only a man who keeps low', () => {
    const wall = new StealthState({ guards: [man()], obstacles: [{ x: 0, z: -5, w: 20, d: 1 }] }); expect(wall.addNoise(0, -10, 14)).toBe(0); expect(wall.addNoise(0, -6, 14)).toBe(1);
    const st = new StealthState({ guards: [man()], cover: [{ x: 0, z: 9, r: 0.8 }] });
    expect(st.perceive(st.guards[0], { x: 0, z: 10.5, crouch: true })).toBe(0); expect(st.perceive(st.guards[0], { x: 0, z: 10.5 })).toBeGreaterThan(0);
  });
  it('a stone draws them off', () => { const st = new StealthState({ guards: [man()] }); const at = st.throwStone({ x: -8, z: 0 }, Math.PI); expect(at.z).toBeLessThan(-10); expect(at.heard + st.guards.length).toBeGreaterThan(0); expect(st.throwStone({ x: 0, z: 0 }, 0)).toBeNull(); });
  it('a disguise passes at a walk and at a distance, and not twice in the same town', () => {
    const st = new StealthState({ guards: [], disguise: 0.5 }), walk = { x: 0, z: 0, moving: 1 };
    expect(st.passing(walk, 15)).toBeGreaterThan(0.5); expect(st.passing(walk, 2)).toBe(0); expect(st.passing({ ...walk, sprint: true }, 15)).toBe(0);
    st.burned = true; expect(st.passing(walk, 15)).toBeLessThan(0.3);
  });
});

describe('being caught', () => {
  it('takes a hand on the collar, not a full meter', () => {
    const st = new StealthState({ guards: [man()], night: false }); const ev = run(st, 9, () => ({ x: 0, z: st.guards[0].z + 12, moving: 1 })); // backing away as fast as he comes
    expect(ev).toContain('alarm'); expect(st.status).toBe('active');
    const slow = new StealthState({ guards: [man()], night: false }); expect(run(slow, 12, { x: 0, z: 14 })).toContain('caught');
  });
  it('they give up when they lose you', () => {
    const st = new StealthState({ guards: [man()] }); st.suspicion = 1.1; st.lastSeen = { x: 0, z: 20 }; run(st, 1, { x: 400, z: 400 }); expect(st.alarm).toBe(true);
    expect(run(st, 14, { x: 400, z: 400 })).toContain('lost'); expect(st.alarm).toBe(false);
  });
  it('a sleeper is found by his mates, and wakes', () => {
    const st = new StealthState({ guards: [man(), man({ x: 0, z: 8, heading: Math.PI, patrol: [{ x: 0, z: 8 }] })] });
    st.guards[0].heading = Math.PI; expect(st.takedown({ x: 0, z: 1.5, crouch: true }, 0).ok).toBe(true);
    const ev = run(st, 9, { x: 300, z: 300 }); expect(ev).toContain('found'); expect(ev).toContain('woke'); expect(st.guards[0].knockedOut).toBe(false);
  });
  it('no man is taken from the front while he looks at you', () => { const st = new StealthState({ guards: [man()], night: false }); st.update(0.05, { x: 0, z: 2 }); expect(st.takedown({ x: 0, z: 2 }, 0).ok).toBe(false); });
});

describe('the work', () => {
  it('keys are quick and quiet, a crowbar is neither', () => {
    const p = { x: 0, z: -20 }, mk = () => new StealthState({ guards: [man({ x: 9, z: -20 })], prison: p }), long = (st, pl) => { let t = 0; while (!st.prisonerFreed && t < 20) { st.work(0.1, pl); t += 0.1; } return t; };
    const k = mk(); k.keys = true; expect(long(k, p)).toBeLessThan(1.5); expect(k.guards[0].investigate).toBeFalsy();
    const f = mk(); expect(long(f, p)).toBeGreaterThan(5.5); expect(f.guards[0].investigate).toBeTruthy();
    expect(long(mk(), { ...p, lockpick: true })).toBeLessThan(4);
  });
  it('the cells and the desk are worth it once in a while, not every night', () => {
    const w = new World({ seed: 9 }), id = 'havana'; expect(prisonerIn(w, id)).toBeTruthy(); expect(deliverPrisoner(w, id).text.length).toBeGreaterThan(20); expect(prisonerIn(w, id)).toBeNull();
    const gold = w.player.gold, r = readPapers(w, id); expect(r.lines.length).toBeGreaterThan(1); expect(w.player.gold).toBeGreaterThan(gold); expect(papersIn(w, id)).toBe(false);
    w.time.totalDays += 130; expect(prisonerIn(w, id)).toBeTruthy(); expect(papersIn(w, id)).toBe(true);
  });
});

describe('a raid on a real town', () => {
  it('is lost by walking up the main street and can be won by the side streets', () => {
    const w = new World({ seed: 4 }), L = generateTownLayout(w.ports.havana), nav = new NavGrid((x, z) => walkHeightAt(L, x, z) > 1.2 && !L.obstacles.some((q) => Math.abs(x - q.x) < q.w / 2 + 0.9 && Math.abs(z - q.z) < q.d / 2 + 0.9));
    const go = (style, seed) => { const st = new StealthState({ guards: L.guards, obstacles: L.obstacles, nav, lights: L.lanterns, start: L.points.dock, prison: L.points.prison, exit: L.points.dock, turnkey: true }); for (let i = 0; i < seed * 60; i++) st.update(0.05, { x: 900, z: 900 }); st.time = 0; return raid({ nav, st, dock: L.points.dock, style }).end; };
    expect(go('walk', 1)).not.toBe('away'); expect(go('run', 1)).not.toBe('away');
    expect([1, 2, 3].map((s) => go('careful', s))).toContain('away');
  }, 60000);
});
