// Central input: keyboard, mouse (with pointer-lock look), gamepad and touch.
// Bindings are remappable and persisted by settings.
import { PAD, STICK, clashes, makeOf, padsFrom, givePad } from './keymap.js';

const busy = (p) => p.buttons.some((b) => b.pressed || b.value > 0.5) || p.axes.some((v, i) => i < 4 && Math.abs(v) > 0.4);
let lastPad = null;
/** The pad in the player's hands: the one being worked, or the one worked last. Keyboards and dongles sometimes pass for a second pad. */
export function livePad(list = globalThis.navigator?.getGamepads?.()) {
  const all = [...(list || [])].filter((p) => p?.connected && p.buttons.length > 9), now = all.find(busy) || all.find((p) => p.index === lastPad) || all.find((p) => p.mapping === 'standard') || all[0] || null;
  if (now) lastPad = now.index; return now;
}
const LOOK = 2.1, TAP = 12, QUICK = 380; // a thumb travels less than a mouse; and what counts as a tap, in pixels and milliseconds

export const DEFAULT_BINDINGS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft'],
  crouch: ['ControlLeft', 'KeyC'],
  interact: ['KeyE'],
  toggleView: ['KeyV'],
  drawWeapon: ['KeyQ'],
  fireWeapon: ['KeyF'],
  reloadWeapon: ['KeyR'],
  fire: ['Space'],
  raiseSails: ['KeyR'],
  lowerSails: ['KeyF'],
  braceLeft: ['KeyQ'],
  braceRight: ['KeyZ'],
  map: ['KeyM'],
  log: ['KeyL'],
  radial: ['KeyG'],
  attackTown: ['KeyX'],
  shotRound: ['Digit1'],
  shotChain: ['Digit2'],
  shotGrape: ['Digit3'],
  squad4: ['Digit4'],
  pause: ['Escape'],
  timeSkip: ['KeyT'],
  attackHigh: ['KeyI'],
  attackMid: ['KeyJ'],
  attackLow: ['KeyK'],
  attackLeft: ['KeyU'],
  attackRight: ['KeyO'],
  parry: ['KeyH'],
  feint: ['KeyN'],
  pistol: ['KeyP'],
  kick: ['KeyB'],
  dodge: ['KeyV'],
  throwCrate: ['KeyG'],
  swingRope: ['KeyY'],
  sendSquad: ['KeyG'],
  taunt: ['KeyT'],
  takeDown: ['KeyE'],
  dig: ['KeyE'],
  photo: ['F2'],
  lookOver: ['KeyC'],
  danceUp: ['KeyW', 'ArrowUp'],
  danceDown: ['KeyS', 'ArrowDown'],
  danceLeft: ['KeyA', 'ArrowLeft'],
  danceRight: ['KeyD', 'ArrowRight'],
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.bindings = structuredClone(DEFAULT_BINDINGS);
    this.down = new Set();
    this.pressedSet = new Set();
    this.releasedSet = new Set();
    this.mouse = { dx: 0, dy: 0, wheel: 0, buttons: new Set(), pressed: new Set() };
    this.look = { x: 0, y: 0 };
    this.enabled = true;
    this.pointerLocked = false;
    this.wantLock = false; // set by the game each frame: on foot, with no screen open
    this.sensitivity = 0.0022;
    this.axis = { x: 0, y: 0 };
    this.gamepadConnected = false; this.usingPad = false; this.padMake = 'xbox'; this.tilt = new Set(); // which hand the player is using, and what is printed on it
    this.context = 'sail'; // where the captain is: a pad button means different things at sea and on the dance floor
    this._gpPrev = new Set(); this.pads = padsFrom(); this.padAsk = null; this.padLost = false;
    this.usingTouch = !!globalThis.matchMedia?.('(pointer: coarse) and (hover: none)').matches; this.virtual = new Set(); this.stick = { x: 0, y: 0 }; this.tap = null; this._look = null; this._touchAt = -1e9;
    this._install();
  }
  _install() {
    window.addEventListener('keydown', (e) => {
      this.usingPad = false; if (e.isTrusted !== false && e.code) this._letGo();
      if (!this.enabled) return;
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.down.add(e.code);
      for (const [action, codes] of Object.entries(this.bindings)) if (codes.includes(e.code)) this.pressedSet.add(action);
    });
    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
      for (const [action, codes] of Object.entries(this.bindings)) if (codes.includes(e.code)) this.releasedSet.add(action);
    });
    window.addEventListener('blur', () => { this.down.clear(); this.mouse.buttons.clear(); this.dropTouch(); });

    const isGameCanvas = (e) => e.target === this.canvas;
    window.addEventListener('mousedown', () => { if (this._echo()) return; this.usingPad = false; this._letGo(); }, true);
    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled || this._echo()) return;
      if (isGameCanvas(e) && this.wantLock && !this.pointerLocked && e.button === 0) this.requestLock();
      this.mouse.buttons.add(e.button); this.mouse.pressed.add(e.button);
    });
    window.addEventListener('mouseup', (e) => { this.mouse.buttons.delete(e.button); });
    document.addEventListener('mouseleave', () => { this.mouse.seen = false; });
    window.addEventListener('mousemove', (e) => {
      if (this._echo()) return;
      if (Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0) > 6) this.usingPad = false; // a knock on the desk is not a hand on the mouse
      this.mouse.seen = true; this.mouse.at = e.clientX / Math.max(1, window.innerWidth);
      if (!this.enabled) return;
      if (this.pointerLocked) {
        this.mouse.dx += e.movementX || 0;
        this.mouse.dy += e.movementY || 0;
        this.look.x -= (e.movementX || 0) * this.sensitivity;
        this.look.y -= (e.movementY || 0) * this.sensitivity;
        this.look.y = Math.max(-1.2, Math.min(1.2, this.look.y));
      } else if ((this.mouse.buttons.has(0) || this.mouse.buttons.has(2)) && isGameCanvas(e)) {
        this.mouse.dx += e.movementX || 0;
        this.mouse.dy += e.movementY || 0;
        this.look.x -= (e.movementX || 0) * this.sensitivity * 0.6;
        this.look.y = Math.max(-1.2, Math.min(1.2, this.look.y - (e.movementY || 0) * this.sensitivity * 0.6));
      }
    });
    this.canvas.addEventListener('wheel', (e) => { this.mouse.wheel += Math.sign(e.deltaY); }, { passive: true });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      this.emit('lockchange', this.pointerLocked);
    });
    window.addEventListener('gamepadconnected', () => { this.gamepadConnected = true; });
    window.addEventListener('gamepaddisconnected', () => { this.gamepadConnected = !!livePad(); });
    // A finger anywhere means hands on the glass. On the open view it turns the eye; the stick and the buttons are in ui/touch.js.
    window.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') return; this._touchAt = performance.now(); this.usingTouch = true; this.usingPad = false; }, true);
    for (const k of ['pointerup', 'pointercancel']) window.addEventListener(k, (e) => { if (e.pointerType === 'touch') this._touchAt = performance.now(); }, true);
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' || !this.enabled) return; e.preventDefault(); if (this._look) return;
      this._look = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0, at: performance.now() };
    });
    window.addEventListener('pointermove', (e) => {
      const l = this._look; if (!l || e.pointerId !== l.id) return; const dx = e.clientX - l.x, dy = e.clientY - l.y; l.x = e.clientX; l.y = e.clientY; l.far += Math.hypot(dx, dy);
      this.mouse.dx += dx * LOOK; this.mouse.dy += dy * LOOK;
    });
    for (const k of ['pointerup', 'pointercancel']) window.addEventListener(k, (e) => {
      const l = this._look; if (!l || e.pointerId !== l.id) return; this._look = null; if (k === 'pointercancel' || l.far > TAP || performance.now() - l.at > QUICK) return;
      const r = this.canvas.getBoundingClientRect(); this.tap = { x: (e.clientX - r.left) / Math.max(1, r.width), y: (e.clientY - r.top) / Math.max(1, r.height) }; if (this.context === 'land') this.mouse.pressed.add(0);
    });
  }
  /** Browsers send a mouse after every tap, for pages that know of nothing else. */
  _echo() { return performance.now() - this._touchAt < 900; }
  _letGo() { if (!this.usingTouch) return; this.usingTouch = false; this.dropTouch(); }
  /** Every finger off: nothing stays held down when the page goes away or the buttons change. */
  dropTouch() { for (const a of [...(this.virtual || [])]) this.release(a); if (this.stick) this.stick.x = this.stick.y = 0; this._look = null; }
  /** A button on the glass goes down, and comes up. */
  press(action) { if (!this.enabled) return; this.virtual.add(action); this.pressedSet.add(action); }
  release(action) { if (this.virtual.delete(action)) this.releasedSet.add(action); }
  requestLock() {
    try { this.canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* refused: dragging still works */ }
  }
  releaseLock() { if (document.pointerLockElement) document.exitPointerLock(); }
  emit() {}
  get pad() { const p = this.pads || PAD; return p[this.context] || p.sail; }
  isDown(action) {
    if (!this.enabled) return false;
    const codes = this.bindings[action];
    if (codes?.some((c) => this.down.has(c)) || this.virtual?.has(action)) return true;
    for (const i of this._gpPrev) if (this.pad[i] === action) return true; // a pad button held
    return !!this.tilt?.has(action);
  }
  pressed(action) {
    if (!this.enabled) return false;
    if (this.pressedSet.has(action)) return true;
    const codes = this.bindings[action];
    return codes ? codes.some((c) => this.down.has(c) && this._firstFrame?.has(c)) : false;
  }
  consume(action) {
    if (this.pressedSet.has(action)) { this.pressedSet.delete(action); return true; }
    return false;
  }
  mousePressed(btn = 0) { return this.enabled && this.mouse.pressed.has(btn); }
  consumeMouse(btn = 0) {
    if (this.mouse.pressed.has(btn)) { this.mouse.pressed.delete(btn); return true; }
    return false;
  }
  // Radians of look since the last call: +dx turns right, +dy looks down.
  // Mouse travel uses the player's sensitivity; the right stick is a rate.
  lookDelta(dt = 1 / 60) {
    const s = this.sensitivity || 0.0022;
    const dx = this.mouse.dx * s + (this.axis.lookX || 0) * 2.6 * dt;
    const dy = (this.mouse.dy * s + (this.axis.lookY || 0) * 1.8 * dt) * (this.invertY ? -1 : 1);
    this.mouse.dx = 0; this.mouse.dy = 0;
    return { dx, dy };
  }
  update() {
    // Gamepad
    const gp = livePad(navigator.getGamepads?.()), dz = (v) => (Math.abs(v) < 0.16 ? 0 : v);
    this.axis.x = 0; this.axis.y = 0; this.axis.lookX = 0; this.axis.lookY = 0;
    this.padBack = !!(gp?.buttons[1]?.pressed && !this._gpPrev.has(1)); // B leads out, whatever else it does here
    if (!gp) { // pulled out, or its battery is flat: nothing may stay held down
      for (const i of this._gpPrev) if (this.pad[i]) this.releasedSet.add(this.pad[i]); this._gpPrev.clear(); this.padAsk = null; if (this.usingPad) { this.usingPad = false; this.padLost = true; }
    }
    if (gp) {
      this.axis.x = dz(gp.axes[0] || 0);
      this.axis.lookX = dz(gp.axes[2] || 0); this.axis.lookY = dz(gp.axes[3] || 0);
      this.axis.y = dz(gp.axes[1] || 0);
      const { lookX: lx, lookY: ly } = this.axis;
      if (lx || ly) { this.look.x -= lx * 0.045; this.look.y = Math.max(-1.2, Math.min(1.2, this.look.y - ly * 0.04)); }
      this.pad.forEach((action, idx) => {
        const b = gp.buttons[idx], isDown = b && (b.pressed || b.value > 0.5), ask = this.padAsk;
        if (ask && isDown && !this._gpPrev.has(idx)) { this.padAsk = null; ask(idx); }
        else if (action && isDown && !this._gpPrev.has(idx)) this.pressedSet.add(action);
        if (action && !isDown && this._gpPrev.has(idx)) this.releasedSet.add(action);
        if (isDown) this._gpPrev.add(idx); else this._gpPrev.delete(idx);
      });
      if (this._gpPrev.size || this.axis.x || this.axis.y || lx || ly) { this.usingPad = true; this.padMake = makeOf(gp.id); if (this.usingTouch) this._letGo(); }
    }
    if (this.stick && (this.stick.x || this.stick.y)) { this.axis.x = this.stick.x; this.axis.y = this.stick.y; }
    const way = STICK[this.context], now = new Set(), { x, y } = this.axis;
    if (way && Math.hypot(x, y) > 0.5) { const a = way[Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down']; if (a) now.add(a); }
    for (const a of now) if (!this.tilt?.has(a)) this.pressedSet.add(a);
    for (const a of this.tilt || []) if (!now.has(a)) this.releasedSet.add(a);
    this.tilt = now;
  }
  endFrame() {
    this.pressedSet.clear();
    this.mouse.pressed.clear();
    this.mouse.wheel = 0;
    this.releasedSet.clear(); this.tap = null;
  }
  /** Give an order another button of the pad, in the place it is used. */
  setPad(context, action, button) { this.pads = givePad(this.pads, context, action, button); return this.pads; }
  /** Give an order a new key. An order that loses its only key to it takes the old one in exchange. Returns the orders disturbed. */
  setBinding(action, code) {
    const old = this.bindings[action]?.[0], hit = clashes(this.bindings, action, code);
    for (const a of hit) { const left = this.bindings[a].filter((c) => c !== code); this.bindings[a] = left.length ? left : old && old !== code ? [old] : []; }
    this.bindings[action] = [code]; return hit;
  }
  serialize() { return { bindings: this.bindings, sensitivity: this.sensitivity }; }
  load(data = {}) {
    if (data.bindings) this.bindings = { ...structuredClone(DEFAULT_BINDINGS), ...structuredClone(data.bindings) }; if (this.bindings.photo?.[0] === 'KeyF2') this.bindings.photo = ['F2']; // a key no browser ever sent
    if ('pads' in data) this.pads = padsFrom(data.pads || {});
    if (data.sensitivity) this.sensitivity = data.sensitivity;
  }
}
