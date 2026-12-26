import { describe, it, expect } from 'vitest';
import { giveWay, nearestApproach } from '../src/sim/giveway.js';

const meet = (she, him, secs = 60, mode = 'trade') => {
  const e = { ...she, ai: { mode } }, o = { length: 30, ...him }, want = she.heading; let near = 1e9;
  for (let t = 0; t < secs; t += 0.1) { const h = giveWay(e, want, e.speed, 28, o); e.heading += Math.max(-0.05, Math.min(0.05, Math.atan2(Math.sin(h - e.heading), Math.cos(h - e.heading)))); for (const q of [e, o]) { q.x += Math.sin(q.heading) * q.speed * 0.1; q.z += Math.cos(q.heading) * q.speed * 0.1; } near = Math.min(near, Math.hypot(e.x - o.x, e.z - o.z)); }
  return { near, off: Math.abs(e.heading - want), e };
};
describe('ships that give way', () => {
  it('know when two courses will meet', () => { const a = nearestApproach({ x: 0, z: 0, vx: 0, vz: 5 }, { x: 0, z: 100, vx: 0, vz: -5 }); expect(a.d).toBeCloseTo(0); expect(a.t).toBeCloseTo(10); });
  it('pass clear head on, crossing and overtaken, then take up their course again', () => {
    for (const him of [{ x: 3, z: 300, heading: Math.PI, speed: 6 }, { x: 150, z: 150, heading: -Math.PI / 2, speed: 5 }, { x: -2, z: 120, heading: 0, speed: 0 }]) { const r = meet({ x: 0, z: 0, heading: 0, speed: 5 }, him); expect(r.near, JSON.stringify(him)).toBeGreaterThan(38); expect(r.off).toBeLessThan(0.1); }
  });
  it('sheer off when they are foul of somebody, on whichever side they lie', () => {
    for (const x of [-12, 12]) { const r = meet({ x, z: 4, heading: 0, speed: 5 }, { x: 0, z: 0, heading: 0, speed: 5 }, 20); expect(Math.sign(r.e.x)).toBe(Math.sign(x)); expect(Math.abs(r.e.x)).toBeGreaterThan(30); }
  });
  it('do not when they are hunting', () => { expect(meet({ x: 0, z: 0, heading: 0, speed: 5 }, { x: 0, z: 200, heading: Math.PI, speed: 5 }, 30, 'hunt').near).toBeLessThan(5); });
});
