// The key list in the controls screen, and the keys printed in every hint.
import { DEFAULT_BINDINGS } from '../core/input.js';
import { label, keyFor, padFor, touchFor, buttonName, PAD } from '../core/keymap.js';
import { touchHTML } from './touch.js';

const GROUPS = [
  ['Sailing', [['left', 'Steer to port'], ['right', 'Steer to starboard'], ['raiseSails', 'Raise sails'], ['lowerSails', 'Lower sails'], ['braceLeft', 'Brace yards to port'], ['braceRight', 'Brace yards to starboard'], ['interact', 'Go ashore, board, talk'], ['attackTown', 'Attack a ship or a town'], ['timeSkip', 'Wait an hour'], ['radial', 'Captain\u2019s wheel, or fleet orders']]],
  ['Sea fight', [['fire', 'Lay and fire the guns, or strike'], ['shotRound', 'Round shot, or first squad'], ['shotChain', 'Chain shot, or second squad'], ['shotGrape', 'Grape shot, or third squad'], ['squad4', 'Fourth squad'], ['crouch', 'Take cover, creep, or hold']]],
  ['On foot', [['forward', 'Walk forward'], ['back', 'Walk back'], ['sprint', 'Run'], ['toggleView', 'First or third person'], ['drawWeapon', 'Draw sword'], ['fireWeapon', 'Shoot'], ['reloadWeapon', 'Reload'], ['lookOver', 'Look somebody over']]],
  ['Duel', [['attackHigh', 'Cut high'], ['attackMid', 'Thrust'], ['attackLow', 'Cut low'], ['attackLeft', 'Cut left'], ['attackRight', 'Cut right'], ['parry', 'Parry'], ['feint', 'Feint, or run goods in'], ['dodge', 'Dodge'], ['kick', 'Kick'], ['pistol', 'Pistol'], ['throwCrate', 'Throw a crate, or a stone'], ['sendSquad', 'Send a squad where you point'], ['swingRope', 'Swing from the rigging'], ['taunt', 'Taunt']]],
  ['Dance', [['danceUp', 'Step forward'], ['danceDown', 'Step back'], ['danceLeft', 'Step left'], ['danceRight', 'Step right']]],
  ['Books and menus', [['map', 'Chart'], ['log', 'Log'], ['photo', 'Photo mode'], ['pause', 'Pause']]],
];

export function keysHTML(input, waiting = null) {
  const keys = (a) => (waiting === a ? 'Press a key' : input?.bindings?.[a]?.length ? input.bindings[a].map((c) => `<kbd data-set>${label(c)}</kbd>`).join(' ') : 'No key');
  return `<h3>Change a key</h3><p class="muted">Press a button, then the key you want. Esc leaves it as it was.</p><div class="keys-grid">${GROUPS.map(([name, list]) => `<section><h4>${name}</h4>${list.map(([a, what]) => `<div class="key-row"><span>${what}</span><button class="btn small ${waiting === a ? 'primary' : ''}" data-action="bind-key" data-value="${a}">${keys(a)}</button></div>`).join('')}</section>`).join('')}</div>
    <div class="actions"><button class="btn small" data-action="reset-bindings">Reset bindings</button></div>`;
}
// The same order is a different deed in some places.
const HERE = {
  battle: { crouch: 'Take cover', interact: 'Board', radial: 'Fleet orders', fire: 'Lay and fire the guns', shotRound: 'Round shot', shotChain: 'Chain shot', shotGrape: 'Grape shot' }, port: { interact: 'Talk, enter', fire: 'Strike or shoot' },
  duel: { fire: 'Strike on that line', feint: 'Feint', shotRound: 'Press', shotChain: 'Close up, or steady', shotGrape: 'Throw a grenado', throwCrate: 'Throw a crate' }, dance: { fire: 'Meet the eye' },
  land: { interact: 'Bombard', crouch: 'Hold', fire: 'Strike', fireWeapon: 'Follow me', drawWeapon: 'Charge', shotRound: 'First squad', shotChain: 'Second squad', shotGrape: 'Third squad', sendSquad: 'Send a squad where you point' }, stealth: { interact: 'Take down, work a lock, board', crouch: 'Creep', throwCrate: 'Throw a stone', fireWeapon: 'Hands stand fast, or come on' },
  treasure: { interact: 'Try the ground, press a glyph', crouch: 'Creep', fire: 'Dig', fireWeapon: 'Shoot' }, theatre: { fire: 'Stop, or go on', shotRound: 'Slow', shotChain: 'Even pace', shotGrape: 'Fast' },
  sail: { radial: 'Captain\u2019s wheel', feint: 'Run goods in' },
};
/** What each button of the pad does, place by place. */
export function padHTML(make, pads = PAD, waiting = null) {
  const place = [['sail', 'Sailing', 'Steer'], ['battle', 'Sea fight', 'Steer, and aim high or low'], ['port', 'On foot', 'Walk'], ['duel', 'Duel', 'Set your guard'], ['land', 'Land battle', 'Walk'], ['stealth', 'Stealth', 'Walk'], ['treasure', 'Treasure and lost cities', 'Walk'], ['dance', 'Dance', 'The steps']];
  return `<h3>Gamepad</h3><p class="muted">In menus the cross or the left stick chooses, ${buttonName(0, make)} presses and ${buttonName(1, make)} goes back. The right stick looks round and aims, and scrolls a long page. ${buttonName(4, make)} and ${buttonName(5, make)} turn the leaves of a book. Choose an order here, then press the button it should have; ${buttonName(9, make)} leaves it as it was.</p><div class="keys-grid">${place.map(([id, name, stick]) => {
    const by = new Map(); pads[id].forEach((a, i) => { if (a) by.set(a, [...(by.get(a) || []), i]); });
    return `<section><h4>${name}</h4><div class="key-row"><span>${stick}</span><b><kbd data-set>L</kbd></b></div>${[...by].map(([a, l]) => `<div class="key-row"><span>${says(id, a)}</span>${a === 'pause' ? `<b><kbd data-set>${buttonName(9, make)}</kbd></b>` : `<button class="btn small ${waiting === `${id}:${a}` ? 'primary' : ''}" data-action="bind-pad" data-value="${id}:${a}">${waiting === `${id}:${a}` ? 'Press a button' : l.map((i) => `<kbd data-set>${buttonName(i, make)}</kbd>`).join(' ')}</button>`}</div>`).join('')}</section>`; }).join('')}</div>
    <div class="actions"><button class="btn small" data-action="reset-pads">Reset gamepad buttons</button></div>`;
}
/** What an order does in that place. */
const says = (id, a) => HERE[id]?.[a] || nameOf(a);
export const glassHTML = () => touchHTML(says);
export const nameOf = (action) => GROUPS.flatMap((g) => g[1]).find((r) => r[0] === action)?.[1] || action;

/** Hear the next key and nothing else does. `done(code)`, or `done(null)` for Escape. Returns a way to stop listening. */
export function listenForKey(done, root = window) {
  const hear = (e) => { e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return; stop(); done(e.code === 'Escape' || !e.code ? null : e.code); };
  const stop = () => root.removeEventListener('keydown', hear, true); root.addEventListener('keydown', hear, true); return stop;
}

/** Every <kbd> on the page shows the key that is really bound, whatever the text was written with. */
export class KeyCaps {
  constructor(input, root = document.body) { this.input = input; this.root = root; this.eyes = new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.nodeType === 1) this.set(n); }); this.eyes.observe(root, { childList: true, subtree: true }); }
  /** What the player should press, for text that is not a hint with keys drawn in it. */
  say(was, place = this.input.context, pad = this.input.usingPad, touch = this.input.usingTouch) { return (pad && padFor(was, place, DEFAULT_BINDINGS, this.input.padMake, this.input.pads)) || (touch && touchFor(was, place, DEFAULT_BINDINGS)) || keyFor(was, place, this.input.bindings, DEFAULT_BINDINGS); }
  set(el) { for (const k of el.matches('kbd') ? [el] : el.querySelectorAll('kbd')) { if (k.dataset.set != null) continue; const was = (k.dataset.key ||= k.textContent), place = k.dataset.place || k.closest('[data-keys]')?.dataset.keys || this.input.context, board = k.closest('[data-board]'), now = this.say(was, place, this.input.usingPad && !board, this.input.usingTouch && !board); if (k.textContent !== now) k.textContent = now; } }
  refresh() { this.set(this.root); }
  /** Once a frame: when the player puts down the keyboard and picks up a pad, every hint changes with them. */
  follow() { const hand = this.input.usingPad ? this.input.padMake : this.input.usingTouch ? 'touch' : 'keys'; if (hand === this.hand) return false; this.hand = hand; this.refresh(); return true; }
}
