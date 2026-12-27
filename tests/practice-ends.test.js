import { describe, it, expect } from 'vitest';
import { startPractice } from '../src/game/practice.js';

const captain = () => {
  const calls = []; let stage = null;
  const g = { mode: 'port', world: { flags: {} }, lessons: { name: 'Tobias Wren' }, charPos: { x: 0, z: 0 }, resolveWalkCollision: (p) => p, audio: { setMode() {} }, ui: { toast() {} },
    playerChar: { root: { position: { x: 0, y: 0, z: 0, clone() { return { ...this }; } }, rotation: { y: 0 }, setEnabled() {} } }, holsterPortWeapon: () => calls.push('sheathed'), startDuelMode: (o) => { stage = o; } };
  return { g, calls, end: () => stage.onEnd() };
};

describe('the end of a fencing lesson', () => {
  it('leaves the sword sheathed and forgives a late blow', () => {
    const { g, calls, end } = captain(); expect(startPractice(g)).toBe(true); calls.length = 0; end();
    expect(calls).toEqual(['sheathed']); expect(g.atEase).toBeGreaterThan(0.5); expect(g.atEase).toBeLessThan(2); expect(g.mode).toBe('port');
  });
});
