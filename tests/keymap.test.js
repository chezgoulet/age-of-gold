import { describe, it, expect } from 'vitest';
import { Input, DEFAULT_BINDINGS } from '../src/core/input.js';
import { CONTEXTS, PAD, keyFor, clashes, label } from '../src/core/keymap.js';
import { nextTo } from '../src/ui/padnav.js';

const input = () => { const i = Object.create(Input.prototype); i.bindings = structuredClone(DEFAULT_BINDINGS); i.pressedSet = new Set(); i.releasedSet = new Set(); i.down = new Set(); i.axis = {}; i._gpPrev = new Set(); i.look = { x: 0, y: 0 }; i.enabled = true; i.context = 'sail'; return i; };
const pad = (...on) => ({ connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: on.includes(i), value: 0 })) });

describe('keys', () => {
  it('sends photo mode a key that browsers know', () => { expect(DEFAULT_BINDINGS.photo).toEqual(['F2']); const i = input(); i.load({ bindings: { ...structuredClone(DEFAULT_BINDINGS), photo: ['KeyF2'] } }); expect(i.bindings.photo).toEqual(['F2']); });
  it('can be changed without stealing the same key from another place', () => {
    const i = input(); i.setBinding('raiseSails', 'KeyI'); expect(i.bindings.raiseSails).toEqual(['KeyI']); expect(i.bindings.attackHigh).toEqual(['KeyI']); // sailing and duelling share a hand, not a moment
    const hit = i.setBinding('raiseSails', 'KeyF'); expect(hit).toEqual(['lowerSails']); expect(i.bindings.lowerSails).toEqual(['KeyI']); expect(i.bindings.fireWeapon).toEqual(['KeyF']);
    i.setBinding('fire', 'KeyA'); expect(i.bindings.left).toEqual(['ArrowLeft']);
  });
  it('have no clashes as shipped', () => { for (const [name, list] of Object.entries(CONTEXTS)) for (const a of list) for (const code of DEFAULT_BINDINGS[a]) expect(clashes(DEFAULT_BINDINGS, a, code).filter((b) => list.includes(b)), `${name} ${a} ${code}`).toEqual([]); });
  it('are printed as they are bound', () => {
    const i = input(); i.setBinding('raiseSails', 'KeyI'); expect(keyFor('R', 'sail', i.bindings, DEFAULT_BINDINGS)).toBe('I'); expect(keyFor('R', 'port', i.bindings, DEFAULT_BINDINGS)).toBe('R'); expect(keyFor('Ctrl', 'battle', i.bindings, DEFAULT_BINDINGS)).toBe('Ctrl'); expect(keyFor('click', 'land', i.bindings, DEFAULT_BINDINGS)).toBe('click');
    i.setBinding('forward', 'KeyZ'); expect(keyFor('WASD', 'port', i.bindings, DEFAULT_BINDINGS)).toBe('ZASD'); expect(label('Digit1') + label('ShiftLeft') + label('ArrowUp')).toBe('1Shift\u2191');
  });
});

describe('gamepad', () => {
  it('gives every order of a fight a button, and only orders of that place', () => {
    for (const [name, map] of Object.entries(PAD)) for (const a of map) if (a) expect(CONTEXTS[name], `${name} ${a}`).toContain(a);
    for (const a of ['attackHigh', 'attackMid', 'attackLow', 'attackLeft', 'attackRight', 'parry', 'feint', 'kick', 'dodge', 'pistol', 'throwCrate', 'swingRope', 'taunt']) expect(PAD.duel).toContain(a);
    for (const a of ['fire', 'shotRound', 'shotChain', 'shotGrape', 'interact', 'crouch']) expect(PAD.battle).toContain(a); expect(PAD.sail).toContain('attackTown');
  });
  it('reads one button as different orders in different places', () => {
    const i = input(), g = globalThis.navigator; let now = pad(12); Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [now] }, configurable: true });
    i.context = 'dance'; i.update(); expect(i.consume('danceUp')).toBe(true); expect(i.isDown('danceUp')).toBe(true); i.update(); expect(i.consume('danceUp')).toBe(false); now = pad(); i.update(); expect(i.isDown('danceUp')).toBe(false);
    i.context = 'duel'; now = pad(12); i.update(); expect(i.consume('taunt')).toBe(true); Object.defineProperty(globalThis, 'navigator', { value: g, configurable: true });
  });
  it('walks menus in the direction pressed', () => { const r = (left, top) => ({ el: `${left},${top}`, rect: { left, top, width: 80, height: 20 } }), l = [r(0, 40), r(200, 0), r(0, 80), r(200, 40)]; const from = { left: 0, top: 0, width: 80, height: 20 }; expect(nextTo(from, l, 'down').el).toBe('0,40'); expect(nextTo(from, l, 'right').el).toBe('200,0'); expect(nextTo(from, l, 'up')).toBeNull(); });
});
