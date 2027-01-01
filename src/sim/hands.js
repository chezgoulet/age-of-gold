// The people in the crew. A ship's company is mostly a number, but the old hands
// have names, trades and opinions, and it matters when one of them is lost.
export const GIVEN = ['Tom', 'Will', 'Ned', 'Jory', 'Mateo', 'Luis', 'Pierre', 'Jacques', 'Kwame', 'Kofi', 'Dirk', 'Hendrik', 'Moll', 'Nan', 'Bess', 'In\u00e9s', 'Cato', 'Owen', 'Finn', 'Tariq', 'Diego', 'Marguerite', 'Abel', 'Silas', 'Joost', 'Amara'];
export const FAMILY = ['Pike', 'Carrow', 'Tregear', 'Salt', 'Ortega', 'Vidal', 'Leclerc', 'Moreau', 'Mensah', 'Boateng', 'de Wit', 'Visser', 'Flood', 'Harker', 'Quill', 'Navarro', 'Rees', 'Doyle', 'Haddad', 'Fuentes', 'Roux', 'Thorne', 'Marsh', 'Smit', 'Diallo', 'Kemp'];
const FROM = ['Bristol', 'Plymouth', 'Cork', 'Saint-Malo', 'La Rochelle', 'Seville', 'C\u00e1diz', 'Amsterdam', 'the Gold Coast', 'Senegal', 'Port Royale', 'Tortuga', 'Campeche', 'Algiers', 'Cardiff', 'the Mosquito Coast'];
const TRAIT = ['sings on watch', 'never sleeps before a landfall', 'owes money in three ports', 'whittles saints', 'counts sharks', 'was a priest once', 'will not sail on a Friday', 'has the best eyes aboard', 'laughs in a gale', 'keeps a rat called Admiral', 'writes letters for the others', 'remembers every slight'];
/** What each point of skill in a trade is worth to the ship. */
export const TRADES = {
  Gunner: { reload: 0.006, accuracy: 0.004 }, Topman: { speed: 0.004, sailSpeed: 0.012 }, Fighter: { crewFight: 0.012 },
  Helmsman: { turn: 0.012 }, Loblolly: { heal: 0.02 }, Fiddler: { morale: 0.8 },
};
const NAMES = Object.keys(TRADES);

export function makeHand(rng, taken = new Set()) {
  let name, n = 0; do name = `${rng.pick(GIVEN)} ${rng.pick(FAMILY)}`; while (taken.has(name) && ++n < 20);
  return { name, from: rng.pick(FROM), trait: rng.pick(TRAIT), trade: rng.pick(NAMES), skill: 1 + Math.floor(rng.next() ** 2 * 3), loyalty: Math.round(rng.float(45, 70)) };
}

/** Keep the roll in step with the ship: roughly one known face in five, at most sixteen. */
export function musterHands(ship, rng) {
  if (!ship) return []; const hands = ship.hands ||= [], want = Math.min(16, Math.ceil((ship.crew || 0) / 5));
  const taken = new Set(hands.map((h) => h.name)); while (hands.length < want) { const h = makeHand(rng, taken); taken.add(h.name); hands.push(h); }
  return hands;
}

export function handEffects(ship) {
  const out = {};
  for (const h of ship?.hands || []) { if (h.loyalty < 25) continue; for (const [k, v] of Object.entries(TRADES[h.trade] || {})) out[k] = (out[k] || 0) + v * h.skill; } // the sullen do the least they can
  return out;
}

/** Of `lost` casualties among `crew`, which were people you knew? */
export function buryHands(ship, lost, crew, rng = { next: Math.random }) {
  if (!ship.hands?.length || !crew) return []; const p = Math.min(0.9, lost / crew * 0.7), dead = ship.hands.filter(() => rng.next() < p);
  if (dead.length) { ship.hands = ship.hands.filter((h) => !dead.includes(h)); (ship.fallen ||= []).push(...dead); }
  return dead;
}

/** A won fight teaches somebody something. */
export function seasonHand(ship, rng) { const h = ship?.hands?.length ? rng.pick(ship.hands) : null; if (!h) return null; if (h.skill < 5) h.skill++; h.loyalty = Math.min(100, h.loyalty + 6); return h; }

export const ringleader = (ship) => [...(ship?.hands || [])].sort((a, b) => a.loyalty - b.loyalty)[0] || null;
