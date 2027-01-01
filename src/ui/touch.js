// Hands on the glass: a stick under the left thumb, the orders of the moment under the right, and the open view between
// them to look round with. Everything goes to the game as the same orders a key would give (core/input.js).
import { TOUCH, CONTEXTS, label } from '../core/keymap.js';
import { DEFAULT_BINDINGS } from '../core/input.js';

const REACH = 50, DEAD = 0.14;
/** Where a thumb has pushed the stick: -1 to 1 each way, nothing for a tremble, and never past the rim. */
export function pushOf(dx, dy, reach = REACH) {
  const d = Math.hypot(dx, dy) / reach; if (d < DEAD) return { x: 0, y: 0 }; const k = Math.min(1, d) / d / reach; return { x: dx * k, y: dy * k };
}
/** The order behind a key as the text was written, in this place. */
export const orderOf = (text, context) => (text === 'click' ? 'sendSquad' : (CONTEXTS[context] || []).find((a) => DEFAULT_BINDINGS[a]?.some((c) => label(c) === text)) || null);

/** Buttons that would do nothing just now are put away. */
const WHEN = {
  sail: { attackTown: (g, on) => on.has('attackTown'), feint: (g, on) => on.has('feint') },
  port: { fire: (g) => (g.portCombat?.drawn || 'none') !== 'none', reloadWeapon: (g) => g.portCombat?.drawn === 'firearm' },
  duel: { throwCrate: (g) => !!g.duel?.player.crate, swingRope: (g) => !!g.duel?.player.rope, feint: (g) => !g.duel?.novice || !!g.duel?.coach, kick: (g) => !g.duel?.novice || !!g.duel?.coach, taunt: (g) => !g.duel?.novice || !!g.duel?.coach },
  stealth: { fireWeapon: (g) => !!g.stealth?.runners },
  treasure: { fire: (g) => !!g.hunt?.found, crouch: (g) => !g.hunt?.found, sprint: (g) => !g.hunt?.found, fireWeapon: (g) => !g.hunt?.found, interact: (g) => !g.hunt?.found },
  city: { fire: () => false },
};
export const shown = (context, action, game, offered = new Set()) => !WHEN[context]?.[action] || !!WHEN[context][action](game, offered);
/** Tapped where they stand: the prompt, a company, an order to the boarders, a kind of shot. */
const TAPS = '#hud-prompt.show,.squad,.df-orders span,#shot-selector button';

export class TouchHud {
  constructor(game, root = document.getElementById('app')) {
    this.g = game; this.input = game.input; this.fingers = new Map(); this.place = null; this.offered = new Set(); this.upright = false;
    this.el = Object.assign(document.createElement('div'), { id: 'touch', className: 'hidden' });
    this.el.innerHTML = '<div id="touch-stick"><i class="base"><b></b></i></div><div id="touch-steps"></div><div id="touch-acts"></div><div id="touch-top"></div><button id="touch-out" aria-label="Leave photo mode">\u2715</button>';
    this.turn = Object.assign(document.createElement('div'), { id: 'turn', className: 'hidden' });
    this.turn.innerHTML = '<div><i></i><h2>Turn your phone sideways</h2><p>There is more sea that way. The game waits for you.</p><button class="btn primary can-fill" data-turn="wide">Full screen</button> <button class="btn" data-turn="on">Play upright</button></div>';
    root.append(this.el, this.turn); const q = (s) => this.el.querySelector(s); this.stick = q('#touch-stick'); this.base = q('.base'); this.knob = q('.base b'); this.acts = q('#touch-acts'); this.steps = q('#touch-steps'); this.top = q('#touch-top');
    this.turn.addEventListener('click', (e) => { const k = e.target.closest('[data-turn]')?.dataset.turn; if (k === 'on') this.upright = true; if (k === 'wide') fillScreen(); });
    q('#touch-out').addEventListener('click', () => { if (this.g.photoMode) this.g.togglePhotoMode(); });
    document.body.classList.toggle('can-fill', !!document.fullscreenEnabled);
    window.addEventListener('pointerdown', (e) => this.down(e), true); window.addEventListener('pointermove', (e) => this.move(e), true);
    for (const k of ['pointerup', 'pointercancel']) window.addEventListener(k, (e) => this.up(e), true);
    root.addEventListener('contextmenu', (e) => { if (this.input.usingTouch && !e.target.closest('input,textarea')) e.preventDefault(); });
    for (const k of ['gesturestart', 'dblclick']) document.addEventListener(k, (e) => { if (this.input.usingTouch) e.preventDefault(); }, { passive: false }); // Safari pinches and double-taps the whole page
  }
  get live() { const g = this.g; return this.input.usingTouch && !!g.world && !!TOUCH[g.mode] && !g.uiPaused && !g.crossing && !g.held; }
  down(e) {
    if (e.pointerType !== 'touch' || !this.live || this.g.photoMode) return;
    const t = e.target, b = t.closest?.('[data-do]'), box = b ? null : t.closest?.(TAPS);
    if (b || box) {
      const kbd = box && (t.closest('kbd') || box.querySelector('kbd')), act = b ? b.dataset.do : kbd && orderOf(kbd.dataset.key || kbd.textContent, this.input.context); if (!act) return;
      e.preventDefault(); const el = b || box;
      if (b?.dataset.how === 'latch') { if (this.input.virtual.has(act)) this.input.release(act); else this.input.press(act); this.paint(); return; }
      if ([...this.fingers.values()].some((f) => f.act === act)) return;
      this.fingers.set(e.pointerId, { act, el }); el.classList.add('down'); this.input.press(act); navigator.vibrate?.(8); return;
    }
    if (t.closest?.('#touch-stick') && ![...this.fingers.values()].some((f) => f.stick)) {
      e.preventDefault(); const r = this.stick.getBoundingClientRect(), pad = REACH + 12, x = Math.max(r.left + pad, Math.min(r.right - 8, e.clientX)), y = Math.max(r.top + 8, Math.min(r.bottom - pad, e.clientY));
      this.fingers.set(e.pointerId, { stick: true, x, y }); this.base.style.left = `${x - r.left}px`; this.base.style.top = `${y - r.top}px`; this.base.classList.add('on'); this.push(e);
    }
  }
  push(e) { const f = this.fingers.get(e.pointerId), p = pushOf(e.clientX - f.x, e.clientY - f.y); Object.assign(this.input.stick, p); this.knob.style.transform = `translate(${p.x * REACH}px,${p.y * REACH}px)`; }
  move(e) { if (this.fingers.get(e.pointerId)?.stick) this.push(e); }
  up(e) { const f = this.fingers.get(e.pointerId); if (!f) return; this.fingers.delete(e.pointerId); if (f.stick) this.rest(); else { f.el.classList.remove('down'); this.input.release(f.act); } }
  rest() { this.input.stick.x = this.input.stick.y = 0; this.knob.style.transform = ''; this.base.classList.remove('on'); this.base.style.left = this.base.style.top = ''; }
  /** Let go of everything. */
  drop() { for (const f of this.fingers.values()) f.el?.classList.remove('down'); this.fingers.clear(); this.rest(); this.input.dropTouch(); }
  /** The buttons for this place, laid out once; what may be pressed now is painted after. */
  build(place) {
    this.drop(); this.place = place; const all = TOUCH[place], b = ([a, t, how = ''], i) => `<button data-do="${a}" data-how="${how}" style="--i:${i}" tabindex="-1">${t}</button>`;
    this.acts.innerHTML = all.filter((x) => !x[2] || x[2] === 'latch').map(b).join(''); this.steps.innerHTML = all.filter((x) => x[2] === 'step').map(b).join(''); this.top.innerHTML = all.filter((x) => x[2] === 'top').map(b).join('');
    this.stick.classList.toggle('hidden', ['dance', 'theatre'].includes(place)); this.el.dataset.place = place;
  }
  /** Which orders the prompt and the quartermaster are talking about. */
  listen() {
    const on = new Set(), take = (root) => { for (const k of root?.querySelectorAll('kbd') || []) { const a = orderOf(k.dataset.key || k.textContent, this.place); if (a) on.add(a); } };
    if (this.g.ui.promptEl.classList.contains('show')) take(this.g.ui.promptEl); this.asked = new Set(on); take(document.getElementById('tutorial-box')); this.offered = on;
  }
  paint() {
    let i = 0;
    for (const n of this.el.querySelectorAll('[data-do]')) {
      const a = n.dataset.do, on = shown(this.place, a, this.g, this.asked); n.classList.toggle('hidden', !on); n.classList.toggle('hot', this.offered.has(a)); n.classList.toggle('held', n.dataset.how === 'latch' && this.input.virtual.has(a));
      if (n.parentElement === this.acts && on) { const k = String(i++); if (n.style.getPropertyValue('--i') !== k) { n.style.setProperty('--i', k); n.dataset.at = k; } else n.dataset.at = k; } // no gaps where a button has been put away
      if (!on && this.input.virtual.has(a) && n.dataset.how === 'latch') this.input.release(a);
    }
  }
  update(dt) {
    const g = this.g, on = this.input.usingTouch; if (on !== this.was) { this.was = on; document.body.classList.toggle('touch', on); if (!on) this.drop(); }
    if (document.body.dataset.place !== g.mode) document.body.dataset.place = g.mode;
    const tall = on && window.innerHeight > window.innerWidth && !this.upright, playing = !!g.world && !['title', 'boot', 'retire'].includes(g.mode); g.held = tall && playing && !g.uiPaused && !g.crossing;
    this.turn.classList.toggle('hidden', !g.held); const live = this.live; this.el.classList.toggle('hidden', !live); this.el.classList.toggle('photo', !!g.photoMode);
    if (!live || g.photoMode) { if (this.fingers.size || this.input.virtual.size) this.drop(); if (!live) return; }
    if (this.place !== g.mode) this.build(g.mode); if ((this._t = (this._t || 0) - dt) > 0) return; this._t = 0.12; this.listen(); this.paint();
  }
}

/** The whole of the glass, and lying down where the phone can be told to. */
export async function fillScreen(doc = document) {
  try { if (doc.fullscreenElement) await doc.exitFullscreen(); else { await doc.documentElement.requestFullscreen({ navigationUI: 'hide' }); await globalThis.screen?.orientation?.lock?.('landscape'); } } catch { /* not every phone allows it */ }
}

const PLACES = [['sail', 'Sailing', 'Steer'], ['battle', 'Sea fight', 'Steer, and aim high or low'], ['port', 'On foot', 'Walk'], ['duel', 'Duel', 'Set your guard'], ['land', 'Land battle', 'Walk'], ['stealth', 'Stealth', 'Walk'], ['treasure', 'Treasure and lost cities', 'Walk'], ['dance', 'Dance', null]];
/** The page of controls for somebody with no keys to press. */
export function touchHTML(says) {
  return `<h3>On the glass</h3><p class="muted">The stick is wherever your left thumb comes down. Drag on the open view to look round. Tap a prompt to do what it says.</p><div class="keys-grid">${PLACES.map(([id, name, stick]) => `<section><h4>${name}</h4>${stick ? `<div class="key-row"><span>${stick}</span><b><kbd data-set>Stick</kbd></b></div>` : ''}${TOUCH[id].filter((b) => b[2] !== 'top').map(([a, t, how]) => `<div class="key-row"><span>${says(id, a)}</span><b><kbd data-set>${t}</kbd></b></div>`).join('')}</section>`).join('')}</div>`;
}
