// Which hulls are on the water. The Spanish Main of 1600 is a sea of galleons,
// caravels and pinnaces; frigates, brigs and ships of the line come with the
// decades, and each crown builds what it knows.
import { SHIPS, SHIP_BY_ID } from './content.js';

const KIND_CLASS = {
  merchant: ['fluyt', 'merchantman', 'barque', 'pinnace', 'hoy', 'caravel', 'carrack'],
  navy: ['frigate', 'corvette', 'brig', 'ship_of_the_line', 'privateer', 'war_galleon', 'galleon', 'war_pinnace'],
  pirate: ['schooner', 'brigantine', 'sloop', 'xebec', 'pinnace', 'caravel'],
  smuggler: ['lugger', 'bermuda_sloop', 'cutter', 'ketch', 'felucca'],
  troops: ['brig', 'war_galleon', 'galleon', 'privateer', 'barque'],
  governor: ['frigate', 'galleon', 'privateer', 'fluyt'],
  settlers: ['fluyt', 'merchantman', 'barque', 'carrack', 'galleon'],
};
// Old-fashioned hulls leave these trades once newer ones are common.
const GONE = { pirate: { pinnace: 1645, caravel: 1630 }, merchant: { caravel: 1660, carrack: 1645 }, navy: { war_pinnace: 1645, galleon: 1660 } };

/** The classes a crown would send on this errand in this year. Never empty. */
export function classesFor(kind, nation, year) {
  const of = KIND_CLASS[kind] || KIND_CLASS.merchant, now = SHIPS.filter((s) => of.includes(s.id) && s.eraMin <= year && !(GONE[kind]?.[s.id] <= year));
  const own = now.filter((s) => s.nations.includes(nation)); // a pirate sails whatever they took
  return (own.length && kind !== 'pirate' ? own : now.length ? now : SHIPS.filter((s) => s.id === 'fluyt')).map((s) => s.id);
}
const COMMON = [1, 1, 1, 0.9, 0.55, 0.25]; // by tier: a crown has many brigs and few great ships
export function classFor(kind, nation, year, rng) {
  const l = classesFor(kind, nation, year), w = l.map((id) => COMMON[SHIP_BY_ID.get(id).tier] ?? 1); let t = rng.next() * w.reduce((a, b) => a + b, 0);
  return l[w.findIndex((x) => (t -= x) <= 0)] || l[0];
}
