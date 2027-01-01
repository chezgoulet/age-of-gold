import { comeRound, gather } from '../src/render/townlife.js';
import { inStep } from '../src/render/people.js';
import { Head } from '../src/render/faces.js';
import { describe, expect, it } from 'vitest';
import { afterMove } from '../src/render/character.js';

it('leaves a fighter in his guard after a blow, and a workman at his work', () => {
  for (const m of ['hit', 'hitHead', 'block', 'parry', 'kick', 'swordAttack']) expect(afterMove(m, 'swordIdle')).toBe('swordIdle');
  expect(afterMove('hit', 'pistolIdle')).toBe('pistolIdle'); expect(afterMove('pickUp', 'armsFolded')).toBe('armsFolded'); expect(afterMove('cheer')).toBe('idle'); expect(afterMove('death', 'swordIdle')).toBe(null);
});

describe('bodies with weight', () => {
  it('gathers way over a step or two and eases off before a stop', () => {
    let v = 0, t = 0; while (v < 0.95 && t < 3) { const n = gather(v, 1, 9, 0, 1 / 60); expect(n - v).toBeLessThan(0.05); v = n; t += 1 / 60; } expect(t).toBeGreaterThan(0.3); expect(t).toBeLessThan(0.8);
    expect(gather(1, 1, 0.2, 0, 0.5)).toBeLessThan(0.5); expect(gather(0, 1, 9, Math.PI, 5)).toBeLessThan(0.3); // facing the wrong way he turns first
  });
  it('comes round by the short way, no faster than feet allow', () => {
    expect(comeRound(3, -3, 1 / 60, 3)).toBeGreaterThan(3); let y = 0; for (let i = 0; i < 180; i++) { const n = comeRound(y, 2.5, 1 / 60, 3); expect(n - y).toBeLessThanOrEqual(0.0501); y = n; } expect(y).toBeCloseTo(2.5, 2);
  });
  it('takes up a new gait where the legs already are', () => {
    const legs = new Float32Array(40 * 16); for (let f = 0; f < 40; f++) for (let k = 0; k < 16; k++) legs[f * 16 + k] = Math.sin(f / 20 * Math.PI * 2 + k);
    for (const from of [0, 5, 13]) expect(inStep(legs, from, { start: 20, n: 20 })).toBe(from);
  });
  it('turns a head to whoever speaks, holds it there, and never wrings its neck', () => {
    const h = new Head(7); for (let i = 0; i < 120; i++) h.turn(1 / 60, 0.8, 0.1, true, 'idle'); expect(h.at[0]).toBeGreaterThan(0.5); let was = h.at[0];
    for (let i = 0; i < 3000; i++) { h.turn(1 / 60, i % 700 < 350 ? 2.9 : 1.6, 0, i % 500 < 250, 'talk'); expect(Math.abs(h.at[0])).toBeLessThan(1.05); expect(Math.abs(h.at[0] - was)).toBeLessThan(0.12); was = h.at[0]; }
    const p = h.pack(); expect(p).toBeGreaterThan(0); expect(p).toBeLessThan(32768); expect(Math.fround(p + 0.5) - p).toBe(0.5);
  });
});
