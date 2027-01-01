// The famous names. They can be met in a tavern or on the water, and they can be
// hired two ways: to serve in your ship, or to sail beside you in their own.
import { LEGENDS, SHIP_BY_ID } from './content.js';

export const LEGEND_BY_ID = new Map(LEGENDS.map((l) => [l.id, l]));
export const vesselOf = (l) => l.shipName || l.name;
/** What each is best at, in the trades of the lower deck. */
export const tradeOf = (l) => (l.gunnery > Math.max(l.sword, l.charm + 1) ? 'Gunner' : l.charm >= 7 ? 'Fiddler' : l.sword >= 7 ? 'Fighter' : 'Helmsman');
export const consortPrice = (l) => l.recruitCost + Math.round((SHIP_BY_ID.get(l.ship)?.price || 4000) * 0.4 / 100) * 100;

/** Is this one abroad that year? The names of the last great days all come early, by a generation, so that a career of the 1680s can meet them. */
export const living = (world, l) => !l.years || (world.time.year >= l.years[0] && world.time.year <= l.years[1]);
const done = (world, id) => !!(world.flags[`recruited_${id}`] || world.flags.legendsBeaten?.[id]);
const atSea = (world, id) => (world.entities || []).some((e) => e.alive && e.legendId === id);
/** A legend drinks where there is a tavern: the usual town, or the free port that came before it. */
export function tableOf(world, l) {
  const all = Object.values(world.ports), wet = (p) => !!p && (p.isPort || p.type === 'haven' || p.stage === undefined); if (wet(world.ports[l.port])) return l.port;
  const all2 = LEGENDS.filter((q) => living(world, q)), bars = all.filter((p) => p.type === 'haven' || (p.isPort && p.isHaven)); return (bars[Math.max(0, all2.indexOf(l)) % (bars.length || 1)] || all.find((p) => p.isPort))?.id;
}
export const legendsAshore = (world, portId) => LEGENDS.filter((l) => living(world, l) && tableOf(world, l) === portId && !done(world, l.id) && !atSea(world, l.id));

/** Sign one on. As an officer they join the people you know; as a consort they bring a ship and hands. */
export function signOn(world, id, as = 'officer') {
  const l = LEGEND_BY_ID.get(id); if (!l || done(world, id)) return { ok: false, reason: 'That one has gone to sea.' };
  const cost = as === 'consort' ? consortPrice(l) : l.recruitCost;
  if (as === 'consort' && (world.fleet || []).length >= 8) return { ok: false, reason: 'Fleet is full' };
  if (world.player.gold < cost) return { ok: false, reason: 'Not enough gold.' };
  const hand = { name: l.name, from: world.ports?.[l.port]?.name || l.port, trait: 'has a price on every quay', trade: tradeOf(l), skill: 5, loyalty: 72, legend: l.id };
  world.player.gold -= cost; world.flags[`recruited_${l.id}`] = as;
  if (as === 'consort') {
    const c = SHIP_BY_ID.get(l.ship), crew = Math.round(c.maxCrew * 0.7);
    world.fleet.push({ id: `legend_${l.id}`, classId: c.id, name: vesselOf(l), hull: c.hull, hullMax: c.hull, sails: 1, crew, crewMax: c.maxCrew, cargo: {}, upgrades: [], specialists: {}, morale: 75, food: 20, master: hand, legend: l.id });
  } else (world.ship.hands ||= []).push(hand);
  world.awardFame(l.fame / 4, `Recruited ${l.name}`);
  return { ok: true, legend: l, as };
}

/** Now and then the strange pirate over there is somebody. */
export function legendAfloat(world, spawn, { kind, x, z }) {
  if (kind !== 'pirate' || world.player.fame < 6 || world.rng.next() > 0.14 || world.entities.some((e) => e.alive && e.legendId)) return null;
  const free = LEGENDS.filter((l) => living(world, l) && !done(world, l.id)); if (!free.length) return null;
  return launchLegend(world, spawn, world.rng.pick(free), { x, z });
}
export function launchLegend(world, spawn, l, { x, z }) {
  const c = SHIP_BY_ID.get(l.ship), e = spawn({ kind: 'pirate', nation: 'Pirate', x, z, classId: c.id, name: vesselOf(l) });
  Object.assign(e, { legendId: l.id, crew: Math.round(c.maxCrew * 0.85), valuable: Math.round(l.recruitCost * 0.4), gold: Math.round(l.recruitCost * 0.25) }); return e;
}
/** What he calls across the water, once. */
export function greeting(world, e) { const l = LEGEND_BY_ID.get(e.legendId); if (!l || e.greeted) return null; e.greeted = true; return { name: l.name, text: l.lines[Math.floor(world.rng.next() * l.lines.length)] }; }
/** Sunk or taken: worth a good deal in talk, and never met again. */
export function legendBeaten(world, e) {
  const l = LEGEND_BY_ID.get(e.legendId); if (!l || done(world, l.id)) return null;
  (world.flags.legendsBeaten ||= {})[l.id] = world.time.year; world.awardFame(l.fame / 3, `Beat ${l.name}`); world.log(`You beat ${l.name} on the open sea.`, 'story'); return `You have beaten ${l.name}. They will be telling it in every tavern by the end of the month.`;
}
