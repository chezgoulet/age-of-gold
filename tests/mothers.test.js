import { describe, it, expect } from 'vitest';
import { MOTHERS, cowed, defend, roused } from '../src/sim/mothers.js';
import { KIN } from '../src/sim/young.js';
import { shotChance } from '../src/sim/wilds.js';

/** A mother with young at (0, 1), and a captain who moves as `walk(t, foe, b, said)` says, at so many metres a second. */
const meet = (kind, walk, { secs = 20, z = 20, ...o } = {}) => {
  const b = { kind, x: 0, z: 0, yaw: 0, brood: [{ x: 0.5, z: 1 }] }, foe = { x: 0, z }, said = []; let stood = 0;
  for (let t = 0; t < secs; t += 1 / 60) { const w = defend(b, 1 / 60, foe, o); if (w) { b.yaw = w.yaw; b.x += Math.sin(w.yaw) * w.v / 60; b.z += Math.cos(w.yaw) * w.v / 60; if (w.say) said.push([w.say, t]); if (!w.v) stood++; } const v = walk(t, foe, b, said.map((s) => s[0])); foe.x += (v[0] || 0) / 60; foe.z += (v[1] || 0) / 60; }
  return { b, foe, said, words: said.map((s) => s[0]), stood, when: (w) => said.find((s) => s[0] === w)?.[1] };
};
const KINDS = Object.keys(MOTHERS).filter((k) => !MOTHERS[k].bluff);
describe('mothers at bay', () => {
  it('belong to kinds that have young', () => { for (const k of Object.keys(MOTHERS)) expect(KIN[k], k).toBeTruthy(); });
  it('mind their own business while the captain keeps off', () => { for (const k of KINDS) expect(meet(k, () => [0, 0]).words).toEqual([]); });
  it('always warn well before they come, and reach a man who walks on regardless', () => {
    for (const k of KINDS) { const m = meet(k, (t, f) => (f.z > 1.4 ? [0, -2.5] : [0, 0])); expect(m.words.slice(0, 3), k).toEqual(['threat', 'brace', 'charge']); expect(m.when('charge') - m.when('threat')).toBeGreaterThan(2.4); expect(m.words, k).toContain('gore'); }
  });
  it('let a man go who backs away when warned', () => { for (const k of KINDS) { const m = meet(k, (t, f, b, said) => (said.includes('threat') ? [0, 4] : [0, -2.5])); expect(m.words, k).toEqual(['threat']); expect(roused(m.b)).toBe(false); } });
  it('can be sidestepped, and outrun', () => {
    for (const k of KINDS) {
      const side = meet(k, (t, f, b, said) => (said.at(-1) === 'charge' && Math.hypot(b.x - f.x, b.z - f.z) < 3.2 ? [7.5, 0] : said.includes('charge') ? [0, said.includes('spent') ? 6 : 0] : f.z > MOTHERS[k].close ? [0, -2.5] : [0, 0]), { secs: 9 }); expect(side.words, `${k} side`).not.toContain('gore');
      const run = meet(k, (t, f, b, said) => (said.includes('brace') ? [0, 7.5] : f.z > MOTHERS[k].close ? [0, -2.5] : [0, 0]), { secs: 9 }); expect(run.words, `${k} run`).not.toContain('gore');
    }
  });
  it('do not kick a man who is down, only bluff if they are hens, and think better of it after a shot', () => {
    expect(meet('pig', (t, f) => (f.z > 1.4 ? [0, -2.5] : [0, 0]), { spare: true }).words).toEqual(['threat']);
    const hen = meet('hen', (t, f) => (f.z > 1.2 ? [0, -2] : [0, 0])); expect(hen.words).toContain('charge'); expect(hen.words).not.toContain('gore');
    const m = meet('cow', (t, f) => (f.z > 6 ? [0, -3] : [0, 0]), { secs: 6 }); expect(roused(m.b)).toBe(true); cowed(m.b); expect(defend(m.b, 1 / 60, m.foe)).toBeNull();
  });
  it('and a bush makes a poor target of any of them', () => { expect(shotChance('deer', 12, { bushes: 1 })).toBeLessThan(shotChance('deer', 12) * 0.6); expect(shotChance('deer', 12, { bushes: 3 })).toBeGreaterThan(0); });
});
