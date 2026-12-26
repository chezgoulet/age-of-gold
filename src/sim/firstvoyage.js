// The first voyage: where it starts, what is carried, and the small rogue at the
// end of it. The quartermaster's words are in game/lessons.js.
import { GOODS, SHIP_BY_ID } from './content.js';
import { portPosition, passage, toOpenWater, roadstead, avoidIslands } from './geography.js';
import { pointOfSail } from './seafight.js';
import { settlementAt, unwelcome, homePort } from './settlements.js';
import { quoteFor, recomputePrices, cargoFree } from './economy.js';

export const SHELTER_DAYS = 12;
export const QUARTERMASTERS = { England: 'Tobias Wren', France: 'Mathurin Le Goff', Spain: 'Lope Arriaga', Netherlands: 'Joost Kuyper' };
/** While the quartermaster is teaching, nobody hunts the captain and no gale is brewed for them, nor for two days after. */
export const sheltered = (world) => { const v = world.flags?.voyage; if (!v || v.left) return false; const now = world.time.totalDays; return v.done ? now - (v.over ?? -9) < 2 : now - v.day < SHELTER_DAYS; };

/** The afternoon waits for a beginner: a first fight in the dark teaches nobody anything. A quarter of an hour of it, at most. */
export const LINGER = 900;
/** For the first few jobs after the voyage nothing goes looking for a captain it could easily sink. He may still pick the fight himself. */
export const fledgling = (world) => { const v = world.flags?.voyage; return !!v?.done && !v.left && (world.player?.stats?.questsDone || 0) < 8 && world.time.totalDays - (v.over ?? 0) < 120; };
const gunsOf = (id) => SHIP_BY_ID.get(id)?.maxGuns || 4;
export const spares = (world, e) => !e.green && e.kind !== 'nemesis' && !e.wronged && fledgling(world) && gunsOf(e.shipClass || e.classId) > gunsOf(world.ship?.classId) * 0.7;
export function lingers(world, dt) { const v = world.flags?.voyage; if (!sheltered(world) || v.done || world.time.hour < 15 || world.time.hour > 17 || (v.held || 0) >= LINGER) return false; v.held = (v.held || 0) + dt; return true; }

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), KIND = 65 * Math.PI / 180;
/** Of all the winds the trade might be that week, the one that makes the shortest work of the way there, corners and all. */
export function kindWind(home, dest) {
  let p = roadstead(home), best = null; const q = roadstead(dest), legs = [];
  for (let i = 0; i < 40 && Math.hypot(q.x - p.x, q.z - p.z) > 40; i++) { const m = avoidIslands(p.x, p.z, q.x, q.z, dest.id), d = Math.hypot(m.x - p.x, m.z - p.z); if (d < 1) break; legs.push([Math.atan2(m.x - p.x, m.z - p.z), d]); p = m; }
  for (let deg = 20; deg <= 140; deg += 5) { const wind = deg * Math.PI / 180, took = legs.reduce((s, [h, d]) => s + d / Math.max(0.08, pointOfSail(h, wind).efficiency), 0) * (1 + Math.abs(deg - 80) / 600); if (!best || took < best.took) best = { wind, took }; }
  return best.wind;
}
/** The wind a beginner gets: off the bow on the way in to the first harbour, and then the best trade for the first passage, easing off the bow at every corner. */
export const teachingWind = (world) => { const v = world.flags?.voyage; return !!v && !v.done && !v.left && sheltered(world); };
export function fairFor(world, wind) {
  const v = world.flags?.voyage; if (!v || v.done || v.left || !sheltered(world) || !v.home || !v.dest) return wind;
  const at = world.playerPos, going = v.step === 'passage' && !world.flags.atPort; let to = null;
  if (['tavern', 'market', 'chart', 'passage'].includes(v.step)) { wind = v.wind ?? wind; if (going && at) { const q = roadstead(world.ports[v.dest]); to = avoidIslands(at.x, at.z, q.x, q.z, v.dest); } } // the way out of a harbour has corners in it
  else if (['sails', 'helm', 'shore'].includes(v.step)) to = portPosition(world.ports[v.home]);
  if (!to || !at) return wind; const off = wrap(wind - Math.atan2(to.x - at.x, to.z - at.z)); return Math.abs(off) >= KIND ? wind : wind + (off < 0 ? -1 : 1) * (KIND - Math.abs(off));
}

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
  const TEN = world.player.gold * 0.055; let best = null; // ten of it should leave something in the purse
  for (const dear of [TEN, 90]) if (!best) for (const { port, way } of near) for (const g of GOODS) {
    if (g.id === 'food') continue; const buy = quoteFor(world, home, g.id, 'buy'), sell = quoteFor(world, port, g.id, 'sell');
    if (!buy || !sell || buy > dear || (home.market[g.id]?.stock || 0) < 24) continue;
    const score = sell / buy - way / 1000; if (!best || score > best.score) best = { port, good: g, buy, score };
  }
  if (!best) return null;
  const m = best.port.market[best.good.id], qty = Math.max(4, Math.min(12, Math.floor(world.player.gold * 0.45 / best.buy), Math.floor(cargoFree(world.ship) / best.good.weight)));
  m.stock = Math.max(qty * 2 + 4, Math.min(m.stock, (m.target || 100) * 0.4));
  for (let i = 0; i < 14 && quoteFor(world, best.port, best.good.id, 'sell') < best.buy * 1.6; i++) { m.demand = Math.min(2.2, (m.demand || 1) + 0.12); m.stock = Math.max(qty * 2 + 4, m.stock * 0.9); recomputePrices(best.port, world); }
  for (let i = 0; i < 30 && quoteFor(world, best.port, best.good.id, 'sell') > best.buy * 2; i++) { m.demand = Math.max(0.5, (m.demand || 1) * 0.94); m.stock *= 1.06; recomputePrices(best.port, world); } // a good first bargain, and not a fortune
  return { home: homeId, dest: best.port.id, good: best.good.id, qty, day: world.time.totalDays, step: 'sails', gold: world.player.gold, wind: kindWind(home, best.port) };
}

/** A pinnace full of tired men, hostile to everybody: a match for whatever the captain has, and a little less. */
export function spawnRogue(world, at, heading = 0) {
  const p = toOpenWater({ x: at.x + Math.sin(heading) * 430, z: at.z + Math.cos(heading) * 430 });
  const e = world.ai.spawnShip({ kind: 'pirate', nation: 'Pirate', classId: 'pinnace', name: 'The Magpie', x: p.x, z: p.z });
  if (!e) return null; e.green = true; const mine = world.ship, crew = Math.max(8, Math.min(24, Math.round((mine?.crew || 24) * 0.7))), guns = SHIP_BY_ID.get(mine?.classId)?.maxGuns || 6;
  e.crew = crew; e.crewMax = Math.round(crew / 0.6); e.hullMax *= Math.max(0.8, Math.min(1.7, guns / 7)); e.hull = e.hullMax; e.gold = 260; return e;
}
