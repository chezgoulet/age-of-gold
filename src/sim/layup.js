// Between voyages. A captain pays off the hands, careens the ship and sits out a
// season ashore while the Main gets on without him: wars turn, towns rise and
// fall, debts and commissions lapse, prisoners and rivals see to themselves.
import { clamp } from '../core/rng.js';
import { TIME, PLAYER } from './config.js';
import { politicsTick, nemesisTick, POLITICS_NIGHT } from './politics.js';
import { historyTick } from './history.js';
import { settleTick } from './settlements.js';
import { governorTick } from './governors.js';
import { blockadeTick } from './standing.js';
import { fateTick } from './fates.js';
import { portTick, tradeRouteTick } from './economy.js';
import { questTick } from './quests.js';
import { shareDue, sharePlunder } from './crew.js';

export const LAYUPS = { season: { nights: 11, label: 'three months' }, year: { nights: PLAYER.daysPerYear, label: 'a year' } };

/** One night of the world going about its business, with nobody watching. */
export function passNight(world) {
  world.advanceClock(TIME.secondsPerDay);
  for (let i = 0; i < 2; i++) { politicsTick(world, POLITICS_NIGHT / 2); blockadeTick(world, 0.6); }
  for (const e of world.entities) if (e.alive && e.special && world.rng.next() < 0.4) { if (e.founds || e.event || e.special === 'treasure' || world.rng.next() < 0.75) world.applySpecialArrival(e); e.alive = false; } // some never arrive
  world.entities = world.entities.filter((e) => e.alive);
  nemesisTick(world); governorTick(world); fateTick(world, 1); historyTick(world); settleTick(world, 1); questTick(world, 0); tradeRouteTick(world, 1); world.checkAging();
  for (const p of Object.values(world.ports)) portTick(p, TIME.secondsPerDay, world);
}

/** What it costs: board for the captain and hands, and the yard's bill. */
export function layUpCost(world, kind) {
  const L = LAYUPS[kind], s = world.ship; if (!L || !s) return 0; const crowns = [...(world.fleet || []), s];
  const yard = crowns.reduce((a, x) => a + Math.max(0, (x.hullMax || 0) - (x.hull || 0)) * 2, 0);
  return Math.round((150 + s.crew * 3 * (L.nights / 11) + yard) / 10) * 10;
}

export function layUp(world, kind) {
  const L = LAYUPS[kind], s = world.ship, cost = layUpCost(world, kind); if (!L || !s) return { ok: false, reason: 'There is no ship to lay up.' };
  const due = shareDue(s); if (world.player.gold < cost + due) return { ok: false, reason: `You would need ${cost + due} gold${due ? ', with the crew\u2019s shares' : ''}.` };
  if (due) sharePlunder(world); world.player.gold -= cost;
  const from = { gold: world.player.gold, age: world.player.age, owners: Object.fromEntries(Object.values(world.ports).map((p) => [p.id, p.owner])), at: world.player.log.length };
  const news = [], flags = [], old = world.player.log.at(-1), sum = (k) => (world.tradeRoutes || []).reduce((a, r) => a + r[k], 0), routes = { runs: -sum('runs'), gold: -sum('profit') }; // what his own ships brought in, told as one sum
  // Passing traffic is long gone by the time he sails again.
  world.entities = world.entities.filter((e) => e.kind === 'nemesis' ? false : e.special);
  for (let d = 0; d < L.nights; d++) {
    passNight(world);
  }
  routes.runs += sum('runs'); routes.gold += sum('profit'); if (from.age < 36 && world.player.age >= 36) flags.push('You are 36. Your sword arm is not what it was.');
  world.entities = world.entities.filter((e) => e.special); for (const p of Object.values(world.ports)) p.suspicion = 0;
  for (const x of [s, ...(world.fleet || [])]) if (x.hullMax) x.hull = x.hullMax;
  Object.assign(s, { sails: 1, fatigue: 0, mastDown: false, gunsLost: 0, jury: 0, unshared: 0 }); s.crew = Math.min(s.crewMax || s.crew, s.crew + Math.floor(s.wounded || 0)); s.wounded = 0;
  s.morale = clamp(Math.max(s.morale, 72), 0, 100); s.food = Math.max(s.food || 0, Math.ceil(s.crew / 10));
  const log = world.player.log, start = old ? log.lastIndexOf(old) + 1 : 0;
  for (const p of Object.values(world.ports)) if (from.owners[p.id] !== p.owner) flags.push(`${p.name} flies the ${{ England: 'English', France: 'French', Spain: 'Spanish', Netherlands: 'Dutch', Pirate: 'black', Native: 'islanders\u2019' }[p.owner] || p.owner} flag now.`);
  for (const l of log.slice(start)) if (['politics', 'danger', 'story', 'quest'].includes(l.kind) && !/changes hands/.test(l.text)) (l.kind === 'quest' ? flags : news).push(l.text); // his own affairs come before the world's
  world._lastPoliticsDay = world._simClock;
  return { ok: true, cost, due, nights: L.nights, label: L.label, aged: world.player.age - from.age, earned: world.player.gold - from.gold, routes, news: [...new Set([...flags.slice(0, 5), ...news.slice(-(9 - Math.min(5, flags.length)))])] };
}
