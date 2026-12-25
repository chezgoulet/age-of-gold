// The key list in the controls screen, and the keys printed in every hint.
import { DEFAULT_BINDINGS } from '../core/input.js';
import { label, keyFor } from '../core/keymap.js';

const GROUPS = [
  ['Sailing', [['left', 'Steer to port'], ['right', 'Steer to starboard'], ['raiseSails', 'Raise sails'], ['lowerSails', 'Lower sails'], ['braceLeft', 'Brace yards to port'], ['braceRight', 'Brace yards to starboard'], ['interact', 'Go ashore, board, talk'], ['attackTown', 'Attack a ship or a town'], ['timeSkip', 'Wait an hour'], ['radial', 'Captain\u2019s wheel, or fleet orders']]],
  ['Sea fight', [['fire', 'Lay and fire the guns, or strike'], ['shotRound', 'Round shot, or first squad'], ['shotChain', 'Chain shot, or second squad'], ['shotGrape', 'Grape shot, or third squad'], ['squad4', 'Fourth squad'], ['crouch', 'Take cover, creep, or hold']]],
  ['On foot', [['forward', 'Walk forward'], ['back', 'Walk back'], ['sprint', 'Run'], ['toggleView', 'First or third person'], ['drawWeapon', 'Draw sword'], ['fireWeapon', 'Shoot'], ['reloadWeapon', 'Reload'], ['lookOver', 'Look somebody over']]],
  ['Duel', [['attackHigh', 'Cut high'], ['attackMid', 'Thrust'], ['attackLow', 'Cut low'], ['attackLeft', 'Cut left'], ['attackRight', 'Cut right'], ['parry', 'Parry'], ['feint', 'Feint, or run goods in'], ['dodge', 'Dodge'], ['kick', 'Kick'], ['pistol', 'Pistol'], ['throwCrate', 'Throw a crate, or a stone'], ['swingRope', 'Swing from the rigging'], ['taunt', 'Taunt']]],
  ['Dance', [['danceUp', 'Step forward'], ['danceDown', 'Step back'], ['danceLeft', 'Step left'], ['danceRight', 'Step right']]],
  ['Books and menus', [['map', 'Chart'], ['log', 'Log'], ['photo', 'Photo mode'], ['pause', 'Pause']]],
];

export function keysHTML(input, waiting = null) {
  const keys = (a) => (waiting === a ? 'Press a key' : input?.bindings?.[a]?.length ? input.bindings[a].map((c) => `<kbd data-set>${label(c)}</kbd>`).join(' ') : 'No key');
  return `<h3>Change a key</h3><p class="muted">Press a button, then the key you want. Esc leaves it as it was.</p><div class="keys-grid">${GROUPS.map(([name, list]) => `<section><h4>${name}</h4>${list.map(([a, what]) => `<div class="key-row"><span>${what}</span><button class="btn small ${waiting === a ? 'primary' : ''}" data-action="bind-key" data-value="${a}">${keys(a)}</button></div>`).join('')}</section>`).join('')}</div>
    <div class="actions"><button class="btn small" data-action="reset-bindings">Reset bindings</button></div>`;
}
export const nameOf = (action) => GROUPS.flatMap((g) => g[1]).find((r) => r[0] === action)?.[1] || action;

/** Hear the next key and nothing else does. `done(code)`, or `done(null)` for Escape. Returns a way to stop listening. */
export function listenForKey(done, root = window) {
  const hear = (e) => { e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return; stop(); done(e.code === 'Escape' || !e.code ? null : e.code); };
  const stop = () => root.removeEventListener('keydown', hear, true); root.addEventListener('keydown', hear, true); return stop;
}

/** Every <kbd> on the page shows the key that is really bound, whatever the text was written with. */
export class KeyCaps {
  constructor(input, root = document.body) { this.input = input; this.root = root; this.eyes = new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.nodeType === 1) this.set(n); }); this.eyes.observe(root, { childList: true, subtree: true }); }
  set(el) { for (const k of el.matches('kbd') ? [el] : el.querySelectorAll('kbd')) { if (k.dataset.set != null) continue; const was = (k.dataset.key ||= k.textContent), now = keyFor(was, k.closest('[data-keys]')?.dataset.keys || this.input.context, this.input.bindings, DEFAULT_BINDINGS); if (k.textContent !== now) k.textContent = now; } }
  refresh() { this.set(this.root); }
}
