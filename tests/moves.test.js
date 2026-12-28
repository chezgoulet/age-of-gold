import { expect, it } from 'vitest';
import { afterMove } from '../src/render/character.js';

it('leaves a fighter in his guard after a blow, and a workman at his work', () => {
  for (const m of ['hit', 'hitHead', 'block', 'parry', 'kick', 'swordAttack']) expect(afterMove(m, 'swordIdle')).toBe('swordIdle');
  expect(afterMove('hit', 'pistolIdle')).toBe('pistolIdle'); expect(afterMove('pickUp', 'armsFolded')).toBe('armsFolded'); expect(afterMove('cheer')).toBe('idle'); expect(afterMove('death', 'swordIdle')).toBe(null);
});
