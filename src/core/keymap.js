// Which orders can be given where. A key may do different work at sea and ashore,
// so a clash is only a clash inside one of these; and a pad has its own hands for each.
const WALK = ['forward', 'back', 'left', 'right'], SHOT = ['shotRound', 'shotChain', 'shotGrape'], TRIM = ['raiseSails', 'lowerSails', 'braceLeft', 'braceRight'], BOOKS = ['map', 'log', 'photo'];
export const CONTEXTS = {
  sail: ['left', 'right', ...TRIM, 'interact', 'attackTown', 'feint', 'radial', 'timeSkip', ...BOOKS, 'pause'],
  battle: [...WALK, ...TRIM, 'fire', 'crouch', 'interact', ...SHOT, 'radial', 'map', 'pause'],
  port: [...WALK, 'sprint', 'interact', 'lookOver', 'toggleView', 'drawWeapon', 'fireWeapon', 'reloadWeapon', 'fire', ...BOOKS, 'pause'],
  duel: [...WALK, 'fire', 'attackHigh', 'attackMid', 'attackLow', 'attackLeft', 'attackRight', 'parry', 'feint', 'dodge', 'kick', 'pistol', 'throwCrate', 'swingRope', 'taunt', ...SHOT, 'pause'],
  dance: ['danceUp', 'danceDown', 'danceLeft', 'danceRight', 'fire', 'pause'],
  stealth: [...WALK, 'sprint', 'crouch', 'interact', 'throwCrate', 'fireWeapon', 'pause'],
  land: [...SHOT, 'squad4', 'drawWeapon', 'crouch', 'fireWeapon', 'interact', 'fire', 'pause'],
  treasure: [...WALK, 'sprint', 'crouch', 'interact', 'fire', 'fireWeapon', 'pause'],
};
CONTEXTS.city = CONTEXTS.treasure;

/** Standard pad: 0 A, 1 B, 2 X, 3 Y, 4/5 bumpers, 6/7 triggers, 8 back, 9 start, 10/11 stick presses, 12-15 cross up, down, left, right. */
export const PAD = {
  sail: ['interact', 'radial', 'attackTown', 'map', 'braceLeft', 'braceRight', 'lowerSails', 'raiseSails', 'log', 'pause', 'timeSkip', 'photo', 'raiseSails', 'lowerSails', 'feint', 'interact'],
  battle: ['interact', 'crouch', 'fire', 'map', 'lowerSails', 'raiseSails', 'crouch', 'fire', 'radial', 'pause', 'braceLeft', 'braceRight', 'shotChain', 'shotGrape', 'shotRound', 'shotGrape'],
  port: ['interact', 'lookOver', 'fire', 'drawWeapon', 'toggleView', 'reloadWeapon', 'reloadWeapon', 'fireWeapon', 'log', 'pause', 'sprint', 'photo', 'map', 'reloadWeapon', 'toggleView', 'drawWeapon'],
  duel: ['attackLow', 'parry', 'attackMid', 'attackHigh', 'attackLeft', 'attackRight', 'feint', 'pistol', 'shotChain', 'pause', 'swingRope', 'shotRound', 'taunt', 'kick', 'dodge', 'throwCrate'],
  dance: ['fire', 'fire', 'fire', 'fire', null, null, null, null, null, 'pause', null, null, 'danceUp', 'danceDown', 'danceLeft', 'danceRight'],
  stealth: ['interact', 'crouch', 'throwCrate', 'fireWeapon', null, null, 'crouch', 'fireWeapon', null, 'pause', 'sprint', null, null, null, null, null],
  land: ['interact', 'crouch', 'fire', 'fireWeapon', null, null, null, 'drawWeapon', null, 'pause', null, null, 'shotRound', 'shotChain', 'shotGrape', 'squad4'],
  treasure: ['interact', 'crouch', 'fire', 'fireWeapon', null, null, 'crouch', 'fireWeapon', null, 'pause', 'sprint', null, null, null, null, null],
};
PAD.city = PAD.treasure;

const NAMED = { ArrowUp: '\u2191', ArrowDown: '\u2193', ArrowLeft: '\u2190', ArrowRight: '\u2192', Escape: 'Esc', Space: 'Space', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', CapsLock: 'Caps' };
/** What is printed on the key. */
export const label = (code = '') => NAMED[code] || code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ').replace(/^(Shift|Control|Alt|Meta)(Left|Right)$/, (_, k, s) => `${s === 'Right' ? 'R ' : ''}${k === 'Control' ? 'Ctrl' : k}`);

/** Other orders given in the same place with this key. */
export function clashes(bindings, action, code) {
  const near = new Set(Object.values(CONTEXTS).filter((c) => c.includes(action)).flat()); near.delete(action);
  return [...near].filter((a) => bindings[a]?.includes(code));
}

/** The key now printed where the default used to be: `keyFor('R', 'sail', ...)`. Returns the text unchanged if it is not a key of that place. */
export function keyFor(text, context, bindings, defaults) {
  const list = CONTEXTS[context]; if (!list) return text;
  if (text === 'WASD') { const keys = ['forward', 'left', 'back', 'right'].map((a) => label(bindings[a]?.[0])), w = keys.join(''); return w.length <= 4 ? w : keys.join(' '); }
  const a = list.find((x) => defaults[x]?.some((c) => label(c) === text)); if (!a) return text;
  const i = defaults[a].findIndex((c) => label(c) === text), now = bindings[a] || []; return label(now[i] || now[0]) || '\u2014';
}
