import { describe, expect, it } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Footwork, STAND, NEAR, FAR } from '../src/render/footwork.js';
import { STEP } from '../src/render/cuts.js';

describe('fencers\u2019 feet', () => {
  const pair = () => { let s = 9; return new Footwork(new Vector3(0, 1, 0), new Vector3(0, 1, 2.2), () => (s = (s * 16807) % 2147483647) / 2147483647); };
  const gap = (f) => Math.hypot(f.at[1].x - f.at[0].x, f.at[1].z - f.at[0].z);
  it('takes one measured step in or out, timed to the Step clips, and stops on its mark', () => {
    const f = new Footwork(new Vector3(0, 1, 0), new Vector3(0, 1, STAND));
    expect(gap(f)).toBeCloseTo(STAND, 6); expect(f.stepping(0)).toBe(false);
    expect(f.step(0, 1)).toBe(true); expect(f.stepping(0)).toBe(true); expect(f.step(1, 1)).toBe(false); expect(f.step(0, 1)).toBe(false);
    const a0 = f.at[0].clone(); f.update(1 / 60); expect(Vector3.Distance(f.at[0], a0)).toBe(0); // root waits for the clip's frame 0
    let moved = 0, maxStep = 0;
    for (let i = 0; i < Math.round(STEP.T * 60) + 2; i++) { const before = f.at[0].clone(); f.update(1 / 60); const d = Vector3.Distance(f.at[0], before); maxStep = Math.max(maxStep, d); moved = Vector3.Distance(f.at[0], a0); }
    expect(moved).toBeCloseTo(STEP.D, 3); expect(gap(f)).toBeCloseTo(STAND - STEP.D, 3); expect(maxStep).toBeLessThan(0.03); expect(f.stepping(0)).toBe(false);
    expect(f.step(0, -1)).toBe(true); for (let i = 0; i < 60; i++) f.update(1 / 60);
    expect(gap(f)).toBeCloseTo(STAND, 3);
    expect(f.lunge(0)).toBe(false); expect(f.recoil(1)).toBe(false);
  });
  it('never closes to touching, never wanders off, never jumps', () => {
    const f = pair(); expect(gap(f)).toBeCloseTo(STAND, 6); const g0 = gap(f);
    // first step brings the gap down to its nearest legal measure
    expect(f.step(0, 1)).toBe(true); for (let i = 0; i < 40; i++) f.update(1 / 60);
    expect(gap(f)).toBeCloseTo(g0 - STEP.D, 3); expect(gap(f)).toBeGreaterThanOrEqual(NEAR - 1e-6);
    expect(f.step(0, 1)).toBe(false); // would close past NEAR
    expect(f.step(0, -1)).toBe(true); for (let i = 0; i < 40; i++) f.update(1 / 60); expect(gap(f)).toBeCloseTo(g0, 3);
    expect(f.step(0, -1)).toBe(true); for (let i = 0; i < 40; i++) f.update(1 / 60);
    expect(gap(f)).toBeCloseTo(g0 + STEP.D, 3); expect(gap(f)).toBeLessThanOrEqual(FAR + 1e-6);
    expect(f.step(0, -1)).toBe(false); // would open past FAR
    const g = pair(); let was = g.at.map((p) => p.clone());
    for (let i = 0; i < 6000; i++) { if (i % 23 === 0) g.step(i % 2, (i % 46) < 23 ? 1 : -1); g.update(1 / 60); expect(gap(g)).toBeGreaterThan(NEAR - 1e-6); expect(gap(g)).toBeLessThan(FAR + 1e-6); g.at.forEach((p, k) => { expect(Vector3.Distance(p, was[k])).toBeLessThan(0.02); expect(Math.hypot(p.x, p.z - 1.1)).toBeLessThan(1.4); }); was = g.at.map((p) => p.clone()); }
  });
  it('aborts a step where it stands if a blow interrupts', () => {
    const f = new Footwork(new Vector3(0, 1, 0), new Vector3(0, 1, STAND)); f.step(1, 1);
    for (let i = 0; i < 12; i++) f.update(1 / 60);
    const at = f.at[1].clone(); f.cancel(1); for (let i = 0; i < 30; i++) f.update(1 / 60);
    expect(Vector3.Distance(f.at[1], at)).toBeLessThan(1e-9); expect(f.stepping(1)).toBe(false);
  });
});
