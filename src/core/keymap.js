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
  land: [...SHOT, 'squad4', 'drawWeapon', 'crouch', 'fireWeapon', 'interact', 'fire', 'sendSquad', 'pause'],
  treasure: [...WALK, 'sprint', 'crouch', 'interact', 'fire', 'fireWeapon', 'pause'],
};
CONTEXTS.city = CONTEXTS.treasure;
CONTEXTS.theatre = ['fire', ...SHOT, 'pause'];

/** Standard pad: 0 A, 1 B, 2 X, 3 Y, 4/5 bumpers, 6/7 triggers, 8 back, 9 start, 10/11 stick presses, 12-15 cross up, down, left, right. */
export const PAD = {
  sail: ['interact', 'radial', 'attackTown', 'map', 'braceLeft', 'braceRight', 'lowerSails', 'raiseSails', 'log', 'pause', 'timeSkip', 'photo', 'raiseSails', 'lowerSails', 'feint', 'interact'],
  battle: ['interact', 'crouch', 'fire', 'map', 'lowerSails', 'raiseSails', 'crouch', 'fire', 'radial', 'pause', 'braceLeft', 'braceRight', 'shotChain', 'shotGrape', 'shotRound', 'shotGrape'],
  port: ['interact', 'lookOver', 'fire', 'drawWeapon', 'toggleView', 'reloadWeapon', 'reloadWeapon', 'fireWeapon', 'log', 'pause', 'sprint', 'photo', 'map', 'reloadWeapon', 'toggleView', 'drawWeapon'],
  // The stick sets the line and one button strikes on it, so the five cuts need no buttons of their own.
  duel: ['dodge', 'parry', 'fire', 'kick', 'feint', 'throwCrate', 'swingRope', 'pistol', null, 'pause', null, null, 'shotChain', 'shotGrape', 'shotRound', 'taunt'],
  dance: ['fire', 'fire', 'fire', 'fire', null, null, null, null, null, 'pause', null, null, 'danceUp', 'danceDown', 'danceLeft', 'danceRight'],
  stealth: ['interact', 'crouch', 'throwCrate', 'fireWeapon', null, null, 'crouch', 'fireWeapon', null, 'pause', 'sprint', null, null, null, null, null],
  land: ['interact', 'crouch', 'fire', 'fireWeapon', null, 'sendSquad', null, 'drawWeapon', null, 'pause', null, null, 'shotRound', 'shotChain', 'shotGrape', 'squad4'],
  treasure: ['interact', 'crouch', 'fire', 'fireWeapon', null, null, 'crouch', 'fireWeapon', null, 'pause', 'sprint', null, null, null, null, null],
};
PAD.theatre = ['fire', 'pause', 'fire', null, 'shotRound', 'shotGrape', null, null, null, 'pause', null, null, null, null, 'shotRound', 'shotGrape'];
PAD.city = PAD.treasure;
/** Lost cities are walked with the hands that hunt for treasure. */
export const padPlace = (context) => (context === 'city' ? 'treasure' : PAD[context] ? context : 'sail');
const START = 9; // always the way out, so never given away
/** The captain's own buttons over the ones the game came with. Anything that makes no sense there is dropped. */
export function padsFrom(own = {}) {
  const out = {};
  for (const [place, map] of Object.entries(PAD)) { const mine = own?.[place]; out[place] = Array.isArray(mine) && mine.length === map.length && mine[START] === 'pause' && mine.every((a) => a == null || CONTEXTS[place].includes(a)) && map.every((a) => !a || mine.includes(a)) ? [...mine] : [...map]; }
  out.city = out.treasure; return out;
}
/** Give an order another button in one place. What was on that button goes to the one the order came from, so nothing is ever lost. */
export function givePad(pads, context, action, button) {
  const place = padPlace(context), map = [...pads[place]], from = map.indexOf(action), other = map[button];
  if (button === START || button < 0 || button >= map.length || from < 0 || other === action || action === 'pause') return pads;
  map[button] = action; map[from] = other ?? null; return padsFrom({ ...pads, [place]: map });
}

/** The buttons under the right thumb, place by place, the large one first: [order, what is written on it, how it is worked].
 *  `latch` stays down until it is pressed again; `hud` is already on the screen and is tapped there; `top` sits along the upper edge. */
const EDGE = [['map', 'Chart', 'top'], ['log', 'Log', 'top'], ['pause', 'Pause', 'top']], REST = [['pause', 'Pause', 'top']];
export const TOUCH = {
  sail: [['interact', 'Act'], ['raiseSails', 'More sail'], ['lowerSails', 'Less sail'], ['attackTown', 'Attack'], ['braceLeft', 'Brace \u25c0'], ['braceRight', 'Brace \u25b6'], ['radial', 'Wheel'], ['timeSkip', 'Wait'], ['feint', 'Run goods'], ...EDGE],
  battle: [['fire', 'Fire'], ['crouch', 'Cover'], ['interact', 'Board'], ['raiseSails', 'More sail'], ['lowerSails', 'Less sail'], ['radial', 'Fleet'], ['braceLeft', 'Brace \u25c0'], ['braceRight', 'Brace \u25b6'], ['shotRound', 'Round', 'hud'], ['shotChain', 'Chain', 'hud'], ['shotGrape', 'Grape', 'hud'], ['map', 'Chart', 'top'], ...REST],
  port: [['interact', 'Act'], ['sprint', 'Run', 'latch'], ['drawWeapon', 'Draw'], ['fire', 'Strike'], ['lookOver', 'Look over'], ['fireWeapon', 'Shoot'], ['reloadWeapon', 'Reload'], ['toggleView', 'Camera'], ...EDGE],
  duel: [['fire', 'Strike'], ['parry', 'Parry'], ['dodge', 'Dodge'], ['pistol', 'Pistol'], ['kick', 'Kick'], ['feint', 'Feint'], ['taunt', 'Taunt'], ['throwCrate', 'Crate'], ['swingRope', 'Swing'], ['shotRound', 'Press on', 'hud'], ['shotChain', 'Close up', 'hud'], ['shotGrape', 'Grenado', 'hud'], ...REST],
  dance: [['fire', 'Meet her eye'], ['danceUp', '\u25b2', 'step'], ['danceDown', '\u25bc', 'step'], ['danceLeft', '\u25c0', 'step'], ['danceRight', '\u25b6', 'step'], ...REST],
  stealth: [['interact', 'Act'], ['crouch', 'Crouch', 'latch'], ['throwCrate', 'Stone'], ['sprint', 'Run', 'latch'], ['fireWeapon', 'Hands'], ...REST],
  land: [['sendSquad', 'Send'], ['drawWeapon', 'Charge'], ['crouch', 'Stand fast'], ['fireWeapon', 'Follow'], ['interact', 'Salvo'], ['fire', 'Strike'], ['shotRound', '1', 'hud'], ['shotChain', '2', 'hud'], ['shotGrape', '3', 'hud'], ['squad4', '4', 'hud'], ...REST],
  treasure: [['interact', 'Act'], ['fire', 'Dig'], ['fireWeapon', 'Shoot'], ['crouch', 'Crouch', 'latch'], ['sprint', 'Run', 'latch'], ...REST],
  theatre: [['fire', 'Stop'], ['shotRound', 'Slow'], ['shotChain', 'Even'], ['shotGrape', 'Fast'], ['pause', 'Leave', 'top']],
};
TOUCH.city = TOUCH.treasure;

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

// What is printed on a pad's buttons, in the standard order. Sony's say something else.
const BUTTONS = { xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS'], sony: ['\u2715', '\u25cb', '\u25a1', '\u25b3', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3'] }, CROSS = ['\u271a\u25b2', '\u271a\u25bc', '\u271a\u25c0', '\u271a\u25b6'];
export const makeOf = (id = '') => (/054c|dualshock|dualsense|playstation|wireless controller/i.test(id) && !/xbox/i.test(id) ? 'sony' : 'xbox');
export const buttonName = (i, make = 'xbox') => (i > 11 ? CROSS[i - 12] : BUTTONS[make][i]) || '';
/** The left stick, where its push counts as an order and not as an amount. */
export const STICK = {
  battle: { up: 'forward', down: 'back' }, duel: { up: 'forward', down: 'back', left: 'left', right: 'right' }, dance: { up: 'danceUp', down: 'danceDown', left: 'danceLeft', right: 'danceRight' },
};
const TILT = { forward: '\u25b2', back: '\u25bc', left: '\u25c0', right: '\u25b6', danceUp: '\u25b2', danceDown: '\u25bc', danceLeft: '\u25c0', danceRight: '\u25b6' };
const CUTS = { I: '\u25b2 ', J: ' ', K: '\u25bc ', U: '\u25c0 ', O: '\u25b6 ' };
/** The pad's button for a key as the text was written, or null when a pad has none for it there. */
export function padFor(text, context, defaults, make = 'xbox', pads = PAD) {
  const list = CONTEXTS[context], map = pads[context]; if (!list || !map) return null;
  if (text === 'WASD') return 'L'; if (text === 'click') return map.includes('sendSquad') ? buttonName(map.indexOf('sendSquad'), make) : null; if (text === '1-4') return '\u271a';
  if (context === 'duel' && CUTS[text]) return `L${CUTS[text]}${buttonName(map.indexOf('fire'), make)}`;
  const a = list.find((x) => defaults[x]?.some((c) => label(c) === text)); if (!a) return null;
  const i = map.indexOf(a); return i >= 0 ? buttonName(i, make) : TILT[a] ? `L${TILT[a]}` : null;
}

/** What a thumb should look for where a key was written: the words on a button, or a push of the stick. Null when there is nothing for it there. */
export function touchFor(text, context, defaults) {
  const list = CONTEXTS[context], map = TOUCH[context]; if (!list || !map) return null;
  if (text === 'WASD') return context === 'dance' ? '\u25c0 \u25b2 \u25bc \u25b6' : 'Stick'; if (text === 'click') return map.some((b) => b[0] === 'sendSquad') ? 'Send' : null; if (text === '1-4') return null;
  if (context === 'duel' && CUTS[text]) return 'Strike';
  const a = list.find((x) => defaults[x]?.some((c) => label(c) === text)); if (!a) return null;
  return map.find((b) => b[0] === a)?.[1] || (TILT[a] ? `Stick ${TILT[a]}` : null);
}
