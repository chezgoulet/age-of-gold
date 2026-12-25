// Honours. A crown keeps count of what a captain does for it, and a governor may
// pay in rank and land what he cannot pay in silver: captain, major, colonel,
// admiral, and then the titles. Rank is worth having. Councils listen for less
// money, prize courts pay better, and men sign on more readily under a great name.
import { clamp } from '../core/rng.js';
import { theNation } from './nations.js';

const CROWNS = ['England', 'France', 'Spain', 'Netherlands'];
export const HONOURS = [
  { id: 'captain', name: 'Captain', need: 6, acres: 50, fame: 2 }, { id: 'major', name: 'Major', need: 16, acres: 100, fame: 2 }, { id: 'colonel', name: 'Colonel', need: 30, acres: 150, fame: 2 }, { id: 'admiral', name: 'Admiral', need: 48, acres: 250, fame: 3 },
  { id: 'baron', name: 'Baron', need: 70, acres: 400, fame: 3 }, { id: 'count', name: 'Count', need: 96, acres: 600, fame: 4 }, { id: 'marquis', name: 'Marquis', need: 128, acres: 800, fame: 5 }, { id: 'duke', name: 'Duke', need: 165, acres: 1200, fame: 7 },
];
const REP = (i) => 5 + i * 6; // a crown gives nothing to a man it does not like
export const roll = (world, nation) => { const h = (world.player.honours ||= {}); return (h[nation] ||= { service: 0, rank: 0, acres: 0 }); };
export const rankWith = (world, nation) => world.player?.honours?.[nation]?.rank || 0;
export const honourOf = (world, nation) => HONOURS[rankWith(world, nation) - 1] || null;
/** What comes next, and what it still wants: service, or only a better opinion of you. */
export function nextHonour(world, nation) { const r = roll(world, nation), h = HONOURS[r.rank]; return h ? { ...h, service: r.service, left: Math.max(0, Math.ceil(h.need - r.service)), rep: REP(r.rank), ready: r.service >= h.need && world.reputation(nation) >= REP(r.rank) } : null; }

/** Something done for a crown. */
export function serve(world, nation, amount, why = '') { if (!CROWNS.includes(nation) || !(amount > 0)) return; const r = roll(world, nation); r.service = Math.round((r.service + amount) * 10) / 10; if (why) r.last = why; }

/** At an audience the governor confers what has been earned, one step at a time. */
export function confer(world, nation) {
  const next = nextHonour(world, nation); if (!next?.ready) return null; const r = roll(world, nation); r.rank++; r.acres += next.acres;
  world.awardFame(next.fame, `Made ${next.name} by ${theNation(nation)}`, 'honour'); world.addReputation(nation, 3); world.log(`${theNation(nation)[0].toUpperCase()}${theNation(nation).slice(1)} makes you ${next.name}, with ${next.acres} acres.`, 'story');
  return { ...next, nation, total: r.acres, perk: PERKS[next.id] };
}
export const PERKS = {
  captain: 'Seamen sign on for a little less in her ports.', major: 'Her councils will hear you for less money.', colonel: 'Her prize courts pay you better.', admiral: 'Her governors will trust you with more.',
  baron: 'You have a title, and tenants.', count: 'Your name opens doors that money did not.', marquis: 'There is nobody out here she would rather please.', duke: 'There is nothing higher to give you. They have looked.',
};
/** What rank is worth, as fractions: hands and councils cheaper, prizes dearer; and how much less a council needs to like you. */
export const favour = (world, nation) => { const r = rankWith(world, nation); return { hands: clamp(r * 0.04, 0, 0.3), council: r < 2 ? 0 : clamp(r * 0.05, 0, 0.4), prize: r < 3 ? 0 : r * 0.08, trust: r < 4 ? 0 : r * 2 }; };
/** The highest a captain has risen anywhere, for the last page. */
export function highest(world) { const h = world.player.honours || {}; return Object.entries(h).filter(([, r]) => r.rank).sort((a, b) => b[1].rank - a[1].rank || b[1].acres - a[1].acres).map(([nation, r]) => ({ nation, ...HONOURS[r.rank - 1], acres: r.acres }))[0] || null; }
export const acresOf = (world) => Object.values(world.player.honours || {}).reduce((s, r) => s + r.acres, 0);
