// Taking a man out of a friendly gaol: a commission may ask for it, and the crown that keeps the keys will mind.
import { TheNation, theNation } from '../sim/nations.js';
import { CROWNS } from '../sim/standing.js';

/** Is there somebody in this gaol the captain is being paid to fetch? */
export const wanted = (world, portId) => world.quests.active.some((q) => q.type === 'rescue' && q.dest === portId);
/** Offered beside the bribe, wherever there is a gaol to break. */
export const offer = (port) => (port.type === 'port' ? `<button class="btn" data-action="start-stealth" data-value="${port.id}">Come back after dark without the money</button><p class="muted">${CROWNS.includes(port.owner) ? `${TheNation(port.owner)} is your friend, and will be less of one.` : 'Your friends here will be less friendly.'}</p>` : '');
/** The door is open and the lock is broken: what a friendly crown makes of it. */
export function offence(world, port) {
  if (!port || !CROWNS.includes(port.owner) || world.shunned(port.owner)) return [];
  world.addReputation(port.owner, -8); const out = [`They know whose boat it was. You stand lower with ${theNation(port.owner)}.`];
  if (world.flags.letterOfMarque === port.owner && world.reputation(port.owner) < 0) { world.flags.letterOfMarque = null; out.push(`${TheNation(port.owner)} tears up your letter of marque.`); }
  return out;
}
