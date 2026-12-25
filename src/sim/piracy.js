// Firing on a flag that has done you no harm. The commission that makes a taking
// lawful, what it costs without one, and who comes to see what the noise was.
import { factionsAtWar } from './politics.js';
import { CROWNS } from './standing.js';
import { theNation, TheNation } from './nations.js';
import { failQuest } from './quests.js';

export const HAIL_RANGE = 250, PIRATE_AT = 3;

/** Does the captain's letter cover this flag? */
export function lawful(world, nation) { const l = world.flags.letterOfMarque; return !!l && l !== nation && factionsAtWar(world, l, nation); }

/** What the mate says before you do it. */
export function warning(world, e) {
  if (e.convoy) return `${e.name} sails in your care. Fire on her, and the contract is gone.`;
  if (world.flags.letterOfMarque === e.nation) return `You hold a letter of marque from ${theNation(e.nation)}. Fire on ${e.name}, and it is waste paper.`;
  if (!CROWNS.includes(e.nation)) return `${e.name} has done you no harm.`;
  if (e.nation === world.player.nation) return `${e.name} flies your own flag. ${TheNation(e.nation)} will call it piracy.`;
  return lawful(world, e.nation) ? `${e.name} is lawful prey under your letter, but ${theNation(e.nation)} will remember it.` : `${e.name} is not your enemy. ${TheNation(e.nation)} will call it piracy.`;
}

/** The first gun. Settles what the attack alone costs; shipTaken (standing.js) settles the rest if she is beaten. */
export function openFire(world, e) {
  const out = [], n = e.nation; e.wronged = true;
  if (e.convoy) { const q = e.convoy; e.convoy = null; failQuest(world, q, 'You fired on her yourself.'); }
  if (!CROWNS.includes(n)) return out;
  for (const o of world.entities) if (o !== e && o.alive && o.kind === 'navy' && o.nation === n && Math.hypot(o.x - e.x, o.z - e.z) < 700) o.wronged = true; // her friends have eyes
  if (world.flags.letterOfMarque === n) { world.flags.letterOfMarque = null; world.addReputation(n, -15); out.push(`${TheNation(n)} tears up your letter of marque.`); }
  if (lawful(world, n)) { world.addReputation(n, -2); return out; }
  world.addReputation(n, n === world.player.nation ? -10 : -6);
  const k = world.flags.piracies = (world.flags.piracies || 0) + 1;
  if (k % PIRATE_AT === 0) {
    for (const c of CROWNS) if (c !== n && !factionsAtWar(world, c, n)) world.addReputation(c, -5);
    out.push('They are calling you a pirate now, in every harbour that is at peace.'); world.log('The governors have begun to use the word pirate.', 'politics');
  }
  return out;
}
