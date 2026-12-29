import { describe, expect, it } from 'vitest';
import { DUEL_VIEW, DUEL_LOOK } from '../src/render/shipsPhoto.js';
import { FOLDED } from '../src/render/poses.js';
import { ARM_CLEAR } from '../src/render/motion.js';

describe('boarding duel staging and resting arms', () => {
  it('frames both duelists with the deck in view instead of filling the screen', () => {
    expect(DUEL_VIEW.back).toBeGreaterThanOrEqual(3.4);
    expect(DUEL_VIEW.out).toBeGreaterThanOrEqual(1.5);
    expect(DUEL_VIEW.up).toBeGreaterThanOrEqual(2.3);
    // eye-to-player distance (metres) comfortably greater than a character's 1.9 m height
    expect(Math.hypot(DUEL_VIEW.back, DUEL_VIEW.out, DUEL_VIEW.up)).toBeGreaterThan(4.2);
    expect(DUEL_LOOK).toBeGreaterThan(0.4); expect(DUEL_LOOK).toBeLessThanOrEqual(0.65);
  });
  it('lifts the hanging arms on every captured idle and stand clip clear of bulky coats', () => {
    for (const clip of ['idle', 'standProud', 'standOld', 'standStraight', 'standDrunk']) expect(ARM_CLEAR[clip], clip).toBeGreaterThanOrEqual(0.15);
  });
  it('folds the arms across the chest right over left rather than through each other', () => {
    const p = FOLDED.armsFolded.at(0);
    expect(p.r.at[0]).toBeLessThan(-0.06); expect(p.l.at[0]).toBeLessThan(-0.05);
    expect(p.r.at[2]).toBeGreaterThan(p.l.at[2]);
    expect(p.r.at[1] - p.l.at[1]).toBeGreaterThan(0.07);
    // both hands stay within arm's reach of the shoulder (gestures.test holds the same line)
    for (const h of [p.r, p.l]) expect(Math.hypot(h.at[0] - 0.19, h.at[1] - 1.44, h.at[2])).toBeLessThan(0.45);
  });
});
