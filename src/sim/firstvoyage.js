// The first voyage: where it starts, what is carried, and the small rogue at the
// end of it. The quartermaster's words are in game/lessons.js.
import { GOODS, SHIP_BY_ID } from './content.js';
import { portPosition, passage, toOpenWater } from './geography.js';
import { settlementAt, unwelcome, homePort } from './settlements.js';
import { quoteFor, recomputePrices, cargoFree } from './economy.js';

export const SHELTER_DAYS = 12;
export const QUARTERMASTERS = { England: 'Tobias Wren', France: 'Mathurin Le Goff', Spain: 'Lope Arriaga', Netherlands: 'Joost Kuyper' };
/** While the quartermaster is teaching, nobody hunts the captain and no gale is brewed for them, nor for two days after. */
export const sheltered = (world) => { const v = world.flags?.voyage; if (!v || v.left) return false; const now = world.time.totalDays; return v.done ? now - (v.over ?? -9) < 2 : now - v.day < SHELTER_DAYS; };

/** The afternoon waits for a beginner: a first fight in the dark teaches nobody anything. A quarter of an hour of it, at most. */
export const LINGER = 900;
export function lingers(world, dt) { const v = world.flags?.voyage; if (!sheltered(world) || v.done || world.time.hour < 15 || world.time.hour > 17 || (v.held || 0) >= LINGER) return false; v.held = (v.held || 0) + dt; return true; }

const far = (a, b) => { const p = portPosition(a), q = portPosition(b); return Math.hypot(p.x - q.x, p.z - q.z); };
const lets = (world, p) => !unwelcome(world, p) && !!settlementAt(world, p.id)?.services.market;
const town = (world, p) => lets(world, p) && !!settlementAt(world, p.id).services.tavern;
/** Places a short sail away that will trade with the captain, nearest first: towns and free harbours, or villages where there is nothing better. */
export function neighbours(world, home, reach = 2600, onlyTowns = false) {
  const near = Object.values(world.ports).filter((p) => p.id !== home.id && lets(world, p) && far(p, home) < reach).sort((a, b) => far(a, home) - far(b, home)), towns = near.filter((p) => town(world, p));
  return (towns.length || onlyTowns ? towns : near).slice(0, 5).map((port) => ({ port, way: passage(home, port) })).filter((n) => n.way > 250 && n.way < reach * 1.2).sort((a, b) => a.way - b.way);
}
/** The usual harbour of the captain's flag that year, if there is somewhere near it to sail to; or else the first of its places that has. */
export function firstHarbour(world, nation) {
  const seat = homePort(world, nation), all = Object.values(world.ports).filter((p) => p !== seat && town(world, p)), own = [...(town(world, seat) ? [seat] : []), ...all.filter((p) => p.owner === nation)], any = [...own, ...all.filter((p) => p.owner !== nation)];
  for (const [list, reach, towns] of [[own, 1300, true], [own, 2600, true], [any, 2600, true], [own, 2600], [any, 4200]]) { const p = list.find((q) => neighbours(world, q, reach, towns).length); if (p) return p; }
  return seat;
}
/** How the crowns look on a new captain: your own loves you, its enemies do not. */
export function firstStanding(world, nation) {
  for (const n of ['England', 'France', 'Spain', 'Netherlands']) world.politics.reputations[n] = n === nation ? 25 : world.isHostile(n, nation) ? -25 : 0;
  if (world.time.year < 1625 && nation !== 'Spain' && !world.isHostile('Spain', nation)) world.politics.reputations.Spain = -10; // at peace, and still a trespasser
}

/** Plan it: the good that is cheapest here for what it fetches there. The other town really is short of it. */
export function planVoyage(world, homeId) {
  const home = world.ports[homeId], short = neighbours(world, home, 1300, true), mid = short.length ? short : neighbours(world, home), near = mid.length ? mid : neighbours(world, home, 4200); if (!near.length) return null;
  let best = null;
  for (const { port, way } of near) for (const g of GOODS) {
    if (g.id === 'food') continue; const buy = quoteFor(world, home, g.id, 'buy'), sell = quoteFor(world, port, g.id, 'sell');
    if (!buy || !sell || buy > 90 || (home.market[g.id]?.stock || 0) < 24) continue;
    const score = sell / buy - way / 1500; if (!best || score > best.score) best = { port, good: g, buy, score };
  }
  if (!best) return null;
  const m = best.port.market[best.good.id], qty = Math.max(4, Math.min(12, Math.floor(world.player.gold * 0.45 / best.buy), Math.floor(cargoFree(world.ship) / best.good.weight)));
  m.stock = Math.max(qty * 2 + 4, Math.min(m.stock, (m.target || 100) * 0.4));
  for (let i = 0; i < 14 && quoteFor(world, best.port, best.good.id, 'sell') < best.buy * 1.6; i++) { m.demand = Math.min(2.2, (m.demand || 1) + 0.12); m.stock = Math.max(qty * 2 + 4, m.stock * 0.9); recomputePrices(best.port, world); }
  for (let i = 0; i < 30 && quoteFor(world, best.port, best.good.id, 'sell') > best.buy * 2; i++) { m.demand = Math.max(0.5, (m.demand || 1) * 0.94); m.stock *= 1.06; recomputePrices(best.port, world); } // a good first bargain, and not a fortune
  return { home: homeId, dest: best.port.id, good: best.good.id, qty, day: world.time.totalDays, step: 'sails', gold: world.player.gold };
}

/** A pinnace full of tired men, hostile to everybody: a match for whatever the captain has, and a little less. */
export function spawnRogue(world, at, heading = 0) {
  const p = toOpenWater({ x: at.x + Math.sin(heading) * 430, z: at.z + Math.cos(heading) * 430 });
  const e = world.ai.spawnShip({ kind: 'pirate', nation: 'Pirate', classId: 'pinnace', name: 'The Magpie', x: p.x, z: p.z });
  if (!e) return null; e.green = true; const mine = world.ship, crew = Math.max(8, Math.min(24, Math.round((mine?.crew || 24) * 0.7))), guns = SHIP_BY_ID.get(mine?.classId)?.maxGuns || 6;
  e.crew = crew; e.crewMax = Math.round(crew / 0.6); e.hullMax *= Math.max(0.8, Math.min(1.7, guns / 7)); e.hull = e.hullMax; e.gold = 260; return e;
}
