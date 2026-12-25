// The first voyage: where it starts, what is carried, and the small rogue at the
// end of it. The quartermaster's words are in game/lessons.js.
import { GOODS } from './content.js';
import { portPosition, passage, toOpenWater } from './geography.js';
import { quoteFor, recomputePrices, cargoFree } from './economy.js';

export const SHELTER_DAYS = 12;
export const QUARTERMASTERS = { England: 'Tobias Wren', France: 'Mathurin Le Goff', Spain: 'Lope Arriaga', Netherlands: 'Joost Kuyper' };
/** While the quartermaster is teaching, nobody hunts the captain and no gale is brewed for them, nor for two days after. */
export const sheltered = (world) => { const v = world.flags?.voyage; if (!v || v.left) return false; const now = world.time.totalDays; return v.done ? now - (v.over ?? -9) < 2 : now - v.day < SHELTER_DAYS; };

/** The afternoon waits for a beginner: a first fight in the dark teaches nobody anything. A quarter of an hour of it, at most. */
export const LINGER = 900;
export function lingers(world, dt) { const v = world.flags?.voyage; if (!sheltered(world) || v.done || world.time.hour < 15 || world.time.hour > 17 || (v.held || 0) >= LINGER) return false; v.held = (v.held || 0) + dt; return true; }

const far = (a, b) => { const p = portPosition(a), q = portPosition(b); return Math.hypot(p.x - q.x, p.z - q.z); };
const open = (world, p) => p.isPort && p.owner !== 'Native' && !world.shunned(p.owner);
/** Friendly harbours a short sail away, nearest first. */
export function neighbours(world, home, reach = 2600) {
  return Object.values(world.ports).filter((p) => p.id !== home.id && open(world, p) && far(p, home) < reach).sort((a, b) => far(a, home) - far(b, home)).slice(0, 5)
    .map((port) => ({ port, way: passage(home, port) })).filter((n) => n.way > 250 && n.way < reach * 1.5).sort((a, b) => a.way - b.way);
}
/** A harbour of the captain's own nation with somewhere friendly to sail to. */
export function firstHarbour(world, nation) {
  const own = Object.values(world.ports).filter((p) => p.isPort && p.owner === nation);
  return own.find((p) => neighbours(world, p, 1300).length) || own.find((p) => neighbours(world, p).length) || own[0] || Object.values(world.ports).find((p) => p.isPort);
}

/** Plan it: the good that is cheapest here for what it fetches there. The other town really is short of it. */
export function planVoyage(world, homeId) {
  const home = world.ports[homeId], short = neighbours(world, home, 1300), near = short.length ? short : neighbours(world, home); if (!near.length) return null;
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
  return { home: homeId, dest: best.port.id, good: best.good.id, qty, day: world.time.totalDays, step: 'sails', gold: world.player.gold };
}

/** A pinnace with two dozen tired men in her: hostile to everybody, and beatable by anybody. */
export function spawnRogue(world, at, heading = 0) {
  const p = toOpenWater({ x: at.x + Math.sin(heading) * 430, z: at.z + Math.cos(heading) * 430 });
  const e = world.ai.spawnShip({ kind: 'pirate', nation: 'Pirate', classId: 'pinnace', name: 'The Magpie', x: p.x, z: p.z });
  if (!e) return null; e.green = true; e.crew = 24; e.hullMax *= 1.7; e.hull = e.hullMax; e.gold = 260; return e;
}
