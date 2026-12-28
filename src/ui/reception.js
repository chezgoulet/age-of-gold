// How a governor's house receives a captain: the room is the crown's, the trouble is the town's, and the chair depends on you.
import { PORTS } from '../sim/content.js';

const AT = new Map(PORTS.map((p, i) => [p.id, i]));
const ROOMS = {
  Spain: ['The governor receives you in a room of dark wood and darker politics.', 'There is a crucifix, a map of the Main with the English parts left blank, and a clerk who writes down your boots.', 'You wait an hour beneath a painted king. The chocolate is excellent, and so is the view of the gallows.', 'The shutters are closed against the sun. Somebody behind a screen is copying every word you say.', 'The chairs came from Seville. So did the regulations, which are stacked higher than the chairs.'],
  England: ['There is a hat on the desk and a pair of pistols under it, and both are within reach.', 'The room smells of wet wool, sealing wax and rum. A portrait has been hung to cover a crack.', 'There are unpaid accounts on every chair. A spaniel is asleep on the latest orders from London.', 'The governor has a fever and a bowl of punch, and does business in spite of both.'],
  France: ['The mirror came from Paris and arrived in two pieces. The governor receives you in front of both.', 'A lace cuff, a bad cough, and a table laid for twelve. Nobody else has come.', 'The governor is writing to Paris. It has been the same letter for a year.', 'A parrot in the window says something about the bishop, and is covered with a cloth.'],
  Netherlands: ['The floor has been scrubbed twice today. You are asked to mind it.', 'There are scales on the desk where another man would keep a Bible. The Bible is under the scales.', 'The governor finishes a column of figures before looking up. The total appears to please.'],
};
const YOUNG = ['The governor’s house has a dirt floor and half a roof. The half is pointed out to you.', 'The great hall is a tent, a table and two barrels. A hen has the better barrel.'];
const TROUBLE = {
  blockade: 'There are sails across the harbour mouth, and the governor looks past you at them while you talk.',
  unrest: 'There is a broken window, and a stone on the desk, in use as a paperweight.',
  hungry: 'The silver has been put away, because there is so little to put on it.',
};
export function reception(port, cold, year = 0) {
  const young = port.type === 'port' && (port.population || 0) < 250, rooms = young ? YOUNG : ROOMS[port.owner] || ROOMS.Spain;
  const trouble = port.blockade ? 'blockade' : (port.unrest || 0) >= 0.4 ? 'unrest' : (port.prosperity ?? 0.7) < 0.35 ? 'hungry' : null;
  return [rooms[((AT.get(port.id) ?? 0) + Math.floor(year / 6)) % rooms.length], trouble && TROUBLE[trouble], cold ? 'Your welcome is colder than the wine.' : 'You are offered wine and a chair.'].filter(Boolean);
}
