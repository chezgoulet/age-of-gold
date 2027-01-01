import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { MOVES, soften, twist } from '../src/render/cuts.js';
import { Footwork } from '../src/render/footwork.js';

describe('sword cuts', () => {
  it('lets a small turn be and holds a great one', () => { expect(soften(0.1, 0.62)).toBeCloseTo(0.1, 2); expect(soften(3, 0.62)).toBeLessThan(0.63); expect(soften(-3, 1.2)).toBeGreaterThan(-1.21); });
  it('reads a turn about the upright, whatever the lean', () => { const up = new Vector3(0, 1, 0); expect(twist(Quaternion.RotationAxis(up, 0.7), up)).toBeCloseTo(0.7, 5); expect(twist(Quaternion.RotationAxis(up, 5), up)).toBeCloseTo(5 - 2 * Math.PI, 5); });
  it('goes in when the blow does, not when it is threatened, and not at all if he is hit first', () => {
    const run = (hit) => { const f = new Footwork(new Vector3(0, 0, 0), new Vector3(0, 0, 2.2)); f.wait = [99, 99]; f.lunge(1, { wait: 0.5, strike: 0.25 }); const far = []; for (let i = 0; i < 60; i++) { if (hit && i === 10) f.recoil(1); f.update(1 / 60); far.push(f.in[1]); } return far; };
    const a = run(false); expect(Math.abs(a[25])).toBeLessThan(1e-6); expect(Math.max(...a)).toBeGreaterThan(0.15); expect(Math.max(...run(true))).toBeLessThan(0.05);
  });
});

it('begins and ends each move in the guard, and kicks with a leg that can reach', () => {
  for (const [name, m] of Object.entries(MOVES)) for (const t of [0, m.long]) for (const [k, v] of Object.entries(m.at(t))) expect(Math.abs(v), `${name} ${k} at ${t}`).toBeLessThan(0.02);
  expect(MOVES.Kick_Front.at(MOVES.Kick_Front.strike).kick).toBeGreaterThan(0.95);
});
