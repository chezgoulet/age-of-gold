import { describe, it, expect } from 'vitest';
import { KIN, party, childhood } from '../src/sim/young.js';
import { WAYS, GAME, inSights } from '../src/sim/wilds.js';
import { RNG } from '../src/core/rng.js';
import fs from 'node:fs';

/** A mother who does as told and one young one, for `secs`; `see(b, m, t)` looks on. */
const day = (kind, dam, secs, see, { state = () => 'feed', at = () => null, seed = 'a' } = {}) => {
  const rng = new RNG(seed, 'kin'), m = { x: 0, z: 0, yaw: 0, timer: 0, way: WAYS[dam], c: { length: 1.2 } }, b = { x: 1.5, z: 0, yaw: 0, way: WAYS[kind], c: { length: 0.55 }, dam: m };
  for (let t = 0; t < secs; t += 1 / 30) { m.state = state(t); if (m.state === 'bolt') { m.z += 9 / 30; } const y = childhood(b, 1 / 30, rng, { trouble: at(t) }); b.yaw = y.head; b.x += Math.sin(y.head) * y.v / 30; b.z += Math.cos(y.head) * y.v / 30; see(b, m, t, y); }
};
describe('mothers and young', () => {
  it('leads with one male and gives young only to the others', () => {
    for (const kind of ['deer', 'pig', 'goat', 'cow']) { const seen = new Set(); for (let i = 0; i < 40; i++) { const p = party(kind, 4, new RNG(`p${i}`, kind)); p.forEach((q) => seen.add(q.kind)); expect(p[0].kind).toBe(kind); for (const q of p) if (q.dam != null) { expect(q.dam).toBeGreaterThan(0); expect(p[q.dam].kind).toBe(KIN[kind].dam || kind); expect(q.kind).toBe(KIN[kind].young); } } expect(seen.has(KIN[kind].young)).toBe(true); }
    expect(party('crab', 3, new RNG('c', 'c')).length).toBe(3);
  });
  it('has a body for every one of them, and none is game', () => { const f = fs.readdirSync('public/assets/world/fauna'); for (const k of Object.values(KIN)) { expect(f).toContain(`${k.body || k.young}.glb`); if (k.dam) expect(f).toContain(`${k.dam}.glb`); expect(GAME[k.young]).toBeUndefined(); } });
  it('spends a day at foot: sucks, plays, sleeps, and never strays', () => {
    for (const [y, d] of [['kid', 'goat'], ['calf', 'cow'], ['fawn', 'doe']]) { const did = new Set(); let far = 0; day(y, d, 400, (b, m, t, q) => { did.add(q.clip); far = Math.max(far, Math.hypot(b.x - m.x, b.z - m.z)); }); for (const c of ['suck', 'gambol', 'lie', 'walk']) expect(did.has(c), `${y} ${c}`).toBe(true); expect(far).toBeLessThan(6.5); }
  });
  it('runs with her, except the fawn, which lies still until it is trodden on', () => {
    let gap = 0; day('calf', 'cow', 6, (b, m, t) => { if (t > 5.9) gap = Math.hypot(b.x - m.x, b.z - m.z); }, { state: (t) => (t > 1 ? 'bolt' : 'idle'), at: () => ({ x: 0, z: -9 }) }); expect(gap).toBeLessThan(26);
    let still = true, ran = false; day('fawn', 'doe', 14, (b, m, t, q) => { if (t > 1.2 && t < 8) still &&= q.clip === 'hide' && q.v === 0; if (t > 8.2 && t < 9) ran ||= q.clip === 'run' && q.v > 5; }, { state: (t) => (t > 1 ? 'bolt' : 'idle'), at: (t) => (t < 8 ? { x: 0, z: -9 } : { x: 1.4, z: 0.6 }) }); expect(still).toBe(true); expect(ran).toBe(true);
  });
  it('lets nobody shoot through a tree', () => { const a = { kind: 'doe', x: 0, z: 20 }; expect(inSights({ x: 0, z: 0 }, 0, [a], 42, () => false)).toBeNull(); expect(inSights({ x: 0, z: 0 }, 0, [a], 42, () => true).beast).toBe(a); });
});
