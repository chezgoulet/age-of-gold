// Central input: keyboard, mouse (with pointer-lock look), and gamepad.
// Bindings are remappable and persisted by settings.
import { PAD, STICK, clashes, makeOf } from './keymap.js';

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
    this._gpPrev = new Set();
    this._install();
  }
  _install() {
    window.addEventListener('keydown', (e) => {
      this.usingPad = false;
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
    window.addEventListener('blur', () => { this.down.clear(); this.mouse.buttons.clear(); });

    const isGameCanvas = (e) => e.target === this.canvas;
    window.addEventListener('mousedown', () => { this.usingPad = false; }, true);
    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (isGameCanvas(e) && this.wantLock && !this.pointerLocked && e.button === 0) this.requestLock();
      this.mouse.buttons.add(e.button); this.mouse.pressed.add(e.button);
    });
    window.addEventListener('mouseup', (e) => { this.mouse.buttons.delete(e.button); });
    document.addEventListener('mouseleave', () => { this.mouse.seen = false; });
    window.addEventListener('mousemove', (e) => {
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
    window.addEventListener('gamepaddisconnected', () => { this.gamepadConnected = false; });
  }
  requestLock() {
    try { this.canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* refused: dragging still works */ }
  }
  releaseLock() { if (document.pointerLockElement) document.exitPointerLock(); }
  emit() {}
  get pad() { return PAD[this.context] || PAD.sail; }
  isDown(action) {
    if (!this.enabled) return false;
    const codes = this.bindings[action];
    if (codes?.some((c) => this.down.has(c))) return true;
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
    const pads = navigator.getGamepads?.() || [];
    const gp = pads.find((p) => p && p.connected);
    this.axis.x = 0; this.axis.y = 0; this.axis.lookX = 0; this.axis.lookY = 0;
    if (!gp) this.tilt?.clear();
    if (gp) {
      const dz = (v) => (Math.abs(v) < 0.16 ? 0 : v);
      this.axis.x = dz(gp.axes[0] || 0);
      this.axis.lookX = dz(gp.axes[2] || 0); this.axis.lookY = dz(gp.axes[3] || 0);
      this.axis.y = dz(gp.axes[1] || 0);
      const lx = dz(gp.axes[2] || 0), ly = dz(gp.axes[3] || 0);
      if (lx || ly) { this.look.x -= lx * 0.045; this.look.y = Math.max(-1.2, Math.min(1.2, this.look.y - ly * 0.04)); }
      this.pad.forEach((action, idx) => {
        const b = gp.buttons[idx], isDown = b && (b.pressed || b.value > 0.5);
        if (action && isDown && !this._gpPrev.has(idx)) this.pressedSet.add(action);
        if (action && !isDown && this._gpPrev.has(idx)) this.releasedSet.add(action);
        if (isDown) this._gpPrev.add(idx); else this._gpPrev.delete(idx);
      });
      const way = STICK[this.context], now = new Set(), { x, y } = this.axis;
      if (way && Math.hypot(x, y) > 0.5) { const a = way[Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down']; if (a) now.add(a); }
      for (const a of now) if (!this.tilt?.has(a)) this.pressedSet.add(a);
      for (const a of this.tilt || []) if (!now.has(a)) this.releasedSet.add(a);
      this.tilt = now;
      if (this._gpPrev.size || x || y || lx || ly) { this.usingPad = true; this.padMake = makeOf(gp.id); }
    }
  }
  endFrame() {
    this.pressedSet.clear();
    this.mouse.pressed.clear();
    this.mouse.wheel = 0;
    this.releasedSet.clear();
  }
  /** Give an order a new key. An order that loses its only key to it takes the old one in exchange. Returns the orders disturbed. */
  setBinding(action, code) {
    const old = this.bindings[action]?.[0], hit = clashes(this.bindings, action, code);
    for (const a of hit) { const left = this.bindings[a].filter((c) => c !== code); this.bindings[a] = left.length ? left : old && old !== code ? [old] : []; }
    this.bindings[action] = [code]; return hit;
  }
  serialize() { return { bindings: this.bindings, sensitivity: this.sensitivity }; }
  load(data = {}) {
    if (data.bindings) this.bindings = { ...structuredClone(DEFAULT_BINDINGS), ...structuredClone(data.bindings) }; if (this.bindings.photo?.[0] === 'KeyF2') this.bindings.photo = ['F2']; // a key no browser ever sent
    if (data.sensitivity) this.sensitivity = data.sensitivity;
  }
}
