import { describe, it, expect } from 'vitest';
import { behindHills } from '../src/render/horizon.js';

describe('what a hill hides', () => {
  const eye = { x: 0, y: 4, z: 0 }, isle = { x: 0, z: 1800, r: 350, top: 90 }, ridge = (h, half = 1e9) => (x, z) => (z > 150 && z < 260 && Math.abs(x) < half ? h : 2);
  it('hides an island behind a high ridge, and not behind a low one', () => { expect(behindHills(ridge(60), eye, isle)).toBe(true); expect(behindHills(ridge(9), eye, isle)).toBe(false); });
  it('shows one that looks out past the end of the hill', () => expect(behindHills(ridge(60, 20), eye, isle)).toBe(false));
  it('shows it again from the top of a tower, or from close to', () => { expect(behindHills(ridge(60), { x: 0, y: 75, z: 0 }, isle)).toBe(false); expect(behindHills(ridge(60), eye, { ...isle, z: 500 })).toBe(false); });
});
