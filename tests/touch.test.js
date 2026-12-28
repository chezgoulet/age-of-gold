import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Input, DEFAULT_BINDINGS, livePad } from '../src/core/input.js';
import { CONTEXTS, PAD, STICK, TOUCH, touchFor, padsFrom, givePad, padFor } from '../src/core/keymap.js';
import { pushOf, orderOf, shown } from '../src/ui/touch.js';
import { PadNav } from '../src/ui/padnav.js';
import { KeyCaps } from '../src/ui/keys.js';
import { standBy } from '../src/game/away.js';

/** Just enough of a page: things that listen, and a way to poke them. */
const ear = (more = {}) => { const on = {}; return { ...more, addEventListener: (k, f) => (on[k] ||= []).push(f), fire: (k, e = {}) => (on[k] || []).forEach((f) => f({ preventDefault() {}, ...e })) }; };
let win, doc, canvas, pads, clock; const pad = (o = {}) => ({ connected: true, index: 0, mapping: 'standard', id: 'Xbox', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: (o.on || []).includes(i), value: 0 })), ...o });
const finger = (id, x, y) => ({ pointerType: 'touch', pointerId: id, clientX: x, clientY: y, target: canvas });
beforeEach(() => {
  clock = 5000; pads = []; win = ear({ innerWidth: 800 }); doc = ear(); canvas = ear({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 360 }) });
  vi.stubGlobal('window', win); vi.stubGlobal('document', doc); vi.stubGlobal('navigator', { getGamepads: () => pads }); vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('touch', () => {
  it('has a thumb for every order of every place', () => {
    const byStick = { sail: ['left', 'right'], duel: ['attackHigh', 'attackMid', 'attackLow', 'attackLeft', 'attackRight'], land: [] }, walk = ['forward', 'back', 'left', 'right'];
    for (const [place, list] of Object.entries(CONTEXTS)) { const have = new Set([...TOUCH[place].map((b) => b[0]), ...walk, ...Object.values(STICK[place] || {}), ...(byStick[place] || []), 'photo']); expect(list.filter((a) => !have.has(a)), place).toEqual([]); for (const [a] of TOUCH[place]) expect(list, `${place} ${a}`).toContain(a); expect(TOUCH[place].map((b) => b[0]), place).toContain('pause'); }
  });
  it('has room for what it shows: nine buttons and no more', () => { for (const [place, list] of Object.entries(TOUCH)) expect(list.filter((b) => !b[2] || b[2] === 'latch').length, place).toBeLessThanOrEqual(9); });
  it('looks round with a finger and calls it a tap only when it is one', () => {
    const i = new Input(canvas); i.context = 'land'; canvas.fire('pointerdown', finger(7, 400, 100)); win.fire('pointermove', finger(7, 440, 100)); expect(i.lookDelta(0).dx).toBeGreaterThan(0.1); win.fire('pointerup', finger(7, 440, 100)); expect(i.tap).toBe(null); expect(i.mousePressed(0)).toBe(false);
    canvas.fire('pointerdown', finger(8, 200, 90)); clock += 100; win.fire('pointerup', finger(8, 202, 90)); expect(i.tap.x).toBeCloseTo(0.2525); expect(i.mousePressed(0)).toBe(true); i.endFrame(); expect(i.tap).toBe(null);
  });
  it('keeps two fingers apart', () => { const i = new Input(canvas); canvas.fire('pointerdown', finger(1, 300, 100)); canvas.fire('pointerdown', finger(2, 600, 100)); win.fire('pointermove', finger(2, 700, 100)); expect(i.mouse.dx).toBe(0); win.fire('pointermove', finger(1, 310, 100)); expect(i.mouse.dx).toBeGreaterThan(0); });
  it('is not fooled by the mouse that browsers send after a tap', () => {
    const i = new Input(canvas); win.fire('pointerdown', finger(1, 5, 5)); expect(i.usingTouch).toBe(true); clock += 300; win.fire('mousedown'); canvas.fire('mousedown', { button: 0, target: canvas }); expect(i.usingTouch).toBe(true); expect(i.mousePressed(0)).toBe(false);
    clock += 2000; win.fire('mousedown'); expect(i.usingTouch).toBe(false);
  });
  it('gives the same orders as keys, and holds them while the finger is down', () => {
    const i = new Input(canvas); i.press('fire'); expect(i.isDown('fire')).toBe(true); expect(i.consume('fire')).toBe(true); i.endFrame(); expect(i.isDown('fire')).toBe(true); expect(i.consume('fire')).toBe(false); i.release('fire'); expect(i.isDown('fire')).toBe(false); expect(i.releasedSet.has('fire')).toBe(true);
    i.press('crouch'); i.stick.x = 1; win.fire('blur'); expect(i.isDown('crouch')).toBe(false); expect(i.stick.x).toBe(0); i.enabled = false; i.press('fire'); expect(i.virtual.size).toBe(0);
  });
  it('steers by the stick, and sets a guard with it', () => {
    const i = new Input(canvas); i.stick = pushOf(50, 0); i.update(); expect(i.axis.x).toBe(1); i.context = 'duel'; i.update(); expect(i.isDown('right')).toBe(true); i.stick = pushOf(0, 0); i.update(); expect(i.isDown('right')).toBe(false);
    expect(pushOf(3, 2)).toEqual({ x: 0, y: 0 }); const far = pushOf(300, 400); expect(Math.hypot(far.x, far.y)).toBeCloseTo(1); expect(far.y).toBeCloseTo(0.8);
  });
  it('leaves keyboard and mouse as they were', () => { const i = new Input(canvas); expect(i.usingTouch).toBe(false); win.fire('keydown', { code: 'KeyW' }); expect(i.isDown('forward')).toBe(true); expect(i.axis.y).toBe(0); win.fire('keyup', { code: 'KeyW' }); canvas.fire('mousedown', { button: 0, target: canvas }); expect(i.consumeMouse(0)).toBe(true); });
  it('says what a thumb should press, and never the name of a key', () => {
    expect(touchFor('E', 'sail', DEFAULT_BINDINGS)).toBe('Act'); expect(touchFor('WASD', 'port', DEFAULT_BINDINGS)).toBe('Stick'); expect(touchFor('A', 'sail', DEFAULT_BINDINGS)).toBe('Stick \u25c0'); expect(touchFor('click', 'land', DEFAULT_BINDINGS)).toBe('Send'); expect(touchFor('J', 'duel', DEFAULT_BINDINGS)).toBe('Strike');
    for (const place of Object.keys(CONTEXTS)) for (const a of CONTEXTS[place]) if (TOUCH[place].some((b) => b[0] === a)) expect(orderOf(touchFor, place)).toBe(null); expect(orderOf('E', 'port')).toBe('interact'); expect(orderOf('2', 'land')).toBe('shotChain'); expect(orderOf('Q', 'dance')).toBe(null);
    const caps = Object.create(KeyCaps.prototype); caps.input = { usingTouch: true, usingPad: false, bindings: DEFAULT_BINDINGS, context: 'battle' }; expect(caps.say('Space')).toBe('Fire'); caps.input.usingTouch = false; expect(caps.say('Space')).toBe('Space');
  });
  it('puts away what would do nothing', () => {
    expect(shown('port', 'reloadWeapon', { portCombat: { drawn: 'sword' } })).toBe(false); expect(shown('port', 'fire', { portCombat: { drawn: 'sword' } })).toBe(true); expect(shown('duel', 'throwCrate', { duel: { player: { crate: true } } })).toBe(true); expect(shown('sail', 'attackTown', {}, new Set())).toBe(false); expect(shown('sail', 'attackTown', {}, new Set(['attackTown']))).toBe(true); expect(shown('sail', 'interact', {})).toBe(true);
  });
});

describe('a pad that comes and goes', () => {
  it('lets go of everything when it is pulled out, and says so once', () => {
    const i = new Input(canvas); i.context = 'battle'; pads = [pad({ on: [1] })]; i.update(); expect(i.isDown('crouch')).toBe(true); expect(i.usingPad).toBe(true); pads = [null]; i.update(); expect(i.isDown('crouch')).toBe(false); expect(i.usingPad).toBe(false); expect(i.padLost).toBe(true); i.padLost = false; i.update(); expect(i.padLost).toBe(false);
  });
  it('follows the pad that is in use, not the first in the list', () => { const idle = pad({ index: 0 }), used = pad({ index: 1, on: [0] }); expect(livePad([idle, used])).toBe(used); expect(livePad([idle, pad({ index: 1 })]).index).toBe(1); expect(livePad([{ connected: true, index: 3, buttons: [], axes: [] }])).toBe(null); });
  it('can be given other buttons without losing an order', () => {
    const a = givePad(padsFrom(), 'duel', 'parry', 0); expect(a.duel[0]).toBe('parry'); expect(a.duel[1]).toBe('dodge'); expect(new Set(a.duel.filter(Boolean))).toEqual(new Set(PAD.duel.filter(Boolean))); expect(PAD.duel[0]).toBe('dodge'); expect(givePad(a, 'duel', 'fire', 9)).toBe(a); expect(givePad(a, 'duel', 'pause', 0)).toBe(a);
    const i = new Input(canvas); i.setPad('sail', 'map', 0); expect(padFor('M', 'sail', DEFAULT_BINDINGS, 'xbox', i.pads)).toBe('A'); const c = givePad(padsFrom(), 'city', 'interact', 2); expect(c.city[2]).toBe('interact'); expect(c.city).toBe(c.treasure);
  });
  it('keeps them in the settings, and shrugs off a spoiled list', () => { const kept = JSON.parse(JSON.stringify(givePad(padsFrom(), 'port', 'fire', 0))), i = new Input(canvas); i.load({ pads: kept }); expect(i.pads.port[0]).toBe('fire'); i.load({ pads: { port: ['nonsense'], duel: 4 } }); expect(i.pads.port).toEqual(PAD.port); i.load({ bindings: structuredClone(DEFAULT_BINDINGS) }); expect(i.pads.port).toEqual(PAD.port); });
  it('waits for the button it asked for, and does nothing else with it', () => { const i = new Input(canvas), got = []; pads = [pad({ on: [0] })]; i.update(); i.endFrame(); i.padAsk = (b) => got.push(b); i.update(); expect(got).toEqual([]); pads = [pad()]; i.update(); pads = [pad({ on: [5] })]; i.update(); expect(got).toEqual([5]); expect(i.pressedSet.size).toBe(0); expect(i.padAsk).toBe(null); });
  it('tells B from the order that sits on it, once a press', () => { const i = new Input(canvas); pads = [pad({ on: [1] })]; i.update(); expect(i.padBack).toBe(true); i.update(); expect(i.padBack).toBe(false); pads = []; i.update(); expect(i.padBack).toBe(false); });
  it('has a way out of every place, the theatre too', () => { for (const [place, map] of Object.entries(PAD)) expect(map[9], place).toBe('pause'); expect(PAD.theatre).toContain('shotGrape'); });
  it('turns the leaves of a book with the bumpers', () => {
    const went = [], tab = (n, on) => ({ offsetParent: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 9, height: 9 }), getClientRects: () => [1], classList: { contains: () => on, remove() {}, add() {} }, click: () => went.push(n) }), tabs = [tab('a', false), tab('b', true), tab('c', false)], shownEl = { classList: { contains: () => false }, querySelectorAll: () => tabs }, hidden = { classList: { contains: () => true } };
    const nav = new PadNav({ overlay: shownEl, dialogueEl: hidden, currentPanel: 'log', game: { input: { pad: [] } } }); nav.update(0.016, pad({ on: [5] })); nav.update(0.016, pad()); nav.update(0.016, pad({ on: [4] })); expect(went).toEqual(['c', 'a']);
  });
});

describe('when nobody is there', () => {
  const game = (o) => ({ world: {}, mode: 'sail', opened: 0, openPause() { this.opened++; }, togglePhotoMode() { this.photoMode = false; }, ...o });
  it('pauses a game that is under way, and leaves a page or a title alone', () => { const g = game(); expect(standBy(g)).toBe(true); expect(g.opened).toBe(1); for (const o of [{ uiPaused: true }, { mode: 'title' }, { world: null }]) { const q = game(o); expect(standBy(q)).toBe(false); expect(q.opened).toBe(0); } });
  it('waits for a crossing to be over, and comes out of photo mode', () => { const g = game({ crossing: 'leaving' }); standBy(g); expect(g._standBy).toBe(true); g.crossing = null; g.photoMode = true; expect(standBy(g)).toBe(true); expect(g.photoMode).toBe(false); expect(g._standBy).toBe(false); });
});
