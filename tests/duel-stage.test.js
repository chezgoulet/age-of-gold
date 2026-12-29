import { describe, expect, it } from 'vitest';
import { DUEL_VIEW, DUEL_LOOK } from '../src/render/shipsPhoto.js';

describe('boarding duel staging', () => {
  it('frames both duelists with the deck in view instead of filling the screen', () => {
    expect(DUEL_VIEW.back).toBeGreaterThanOrEqual(3.4);
    expect(DUEL_VIEW.out).toBeGreaterThanOrEqual(1.5);
    expect(DUEL_VIEW.up).toBeGreaterThanOrEqual(2.3);
    // eye-to-player distance (metres) comfortably greater than a character's 1.9 m height
    expect(Math.hypot(DUEL_VIEW.back, DUEL_VIEW.out, DUEL_VIEW.up)).toBeGreaterThan(4.2);
    expect(DUEL_LOOK).toBeGreaterThan(0.4); expect(DUEL_LOOK).toBeLessThanOrEqual(0.65);
  });
});
