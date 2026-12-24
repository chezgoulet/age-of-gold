// What a captain can do at the things that stand along a shore: search a wreck,
// climb a tower for the sails in sight, buy salt at the pans and sugar at the
// mill door, and sign fishermen off their own doorsteps.
import { RNG } from '../core/rng.js';
import { NATIONS, SHIP_BY_ID } from './content.js';
import { cargoFree, quoteFor } from './economy.js';
import { giveChart, POINTS } from './clues.js';
import { unfoundTreasures, knownMaps } from './treasure.js';
import { maxCrew } from './crew.js';
import { portPosition } from './geography.js';

const REST = { wreck: 180, salt: 90, mill: 90, stilts: 90 }; // days before there is anything more to be had
const SOURCE = { salt: ['salt', 14, 0.55], mill: ['sugar', 12, 0.65] }; // good, tons, share of the market price
const NAMES = ['Santa Rosalía', 'Good Intent', 'Saint-Malo', 'Vrouw Anna', 'San Telmo', 'Providence', 'Belle Aurore', 'Nuestra Señora del Mar'];
const ENDS = [
  'The last page of her log is about the weather. It says there was none.',
  'Somebody has carved nine names in the sternpost and scratched out six.',
  'Her pumps are still rigged. They were working when she struck.',
  'Her anchor lies forty yards inland, which is a story nobody lived to tell properly.',
  'The master’s cabin has a child’s shoe in it, and a parrot’s perch, and no parrot.',
  'Every knee in her is wormed through. The sea only finished what the owners began.',
];
export const SPOTS = { wreck: 'The wreck', tower: 'The watchtower', mole: 'The beacon', salt: 'The salt pans', mill: 'The sugar mill', stilts: 'The fishers’ houses' };

const key = (portId, kind) => `${portId}:${kind}`;
const used = (world) => (world.flags.landmarks ||= {});
export function landmarkReady(world, portId, kind) { const at = used(world)[key(portId, kind)]; return at == null || !REST[kind] || world.time.totalDays - at >= REST[kind]; }
const spend = (world, portId, kind) => { used(world)[key(portId, kind)] = world.time.totalDays; };

/** Sails in sight from a height, nearest first. A tower sees three times as far as a deck. */
export function sailsInSight(world, portId, reach = 1800) {
  const o = portPosition(world.ports[portId]), far = reach * Math.max(1, world.modifiers?.sight || 1);
  return (world.entities || []).filter((e) => e.alive).map((e) => ({ e, d: Math.hypot(e.x - o.x, e.z - o.z) })).filter((q) => q.d < far).sort((a, b) => a.d - b.d)
    .map(({ e, d }) => ({ id: e.id, d, name: e.name, nation: e.nation, ship: SHIP_BY_ID.get(e.shipClass)?.name || 'sail', point: POINTS[(Math.round(Math.atan2(e.x - o.x, e.z - o.z) / (Math.PI / 4)) + 8) % 8], hunting: e.kind === 'nemesis' || e.kind === 'pirate' }));
}

/** What stands here to be done, and at what price. */
export function landmarkOffer(world, portId, kind) {
  const port = world.ports[portId], ready = landmarkReady(world, portId, kind);
  if (kind === 'wreck') return { ready, ask: ready ? 'search her timbers' : 'picked clean until the next big sea' };
  if (kind === 'tower') return { ready: true, ask: 'climb for a sight of the sea' };
  if (kind === 'mole') return { ready: true, ask: 'ask the keeper what has passed' };
  if (SOURCE[kind]) {
    const [good, tons, share] = SOURCE[kind], g = port.market[good]; if (!g) return { ready: false, ask: 'nobody is working here' };
    const price = Math.max(1, Math.round(quoteFor(world, port, good, 'buy') * share)), qty = Math.max(0, Math.min(tons, Math.floor(cargoFree(world.ship)), Math.floor(world.player.gold / price)));
    return { ready, good, price, qty, cost: price * qty, ask: ready ? `buy ${good} where it is made, ${price}g a ton` : 'sold out until the next making' };
  }
  const berths = Math.max(0, maxCrew(world.ship, world.modifiers) - world.ship.crew), hands = Math.min(4, berths);
  return { ready, hands, ask: ready ? 'ask who would go to sea' : 'the willing have gone already' };
}

/** Do it. Returns what happened, in words fit to be read out. */
export function useLandmark(world, portId, kind, share = 1) {
  const port = world.ports[portId], o = landmarkOffer(world, portId, kind), r = new RNG(portId, `wreck-${Math.floor(world.time.totalDays)}`);
  if (kind === 'tower' || kind === 'mole') {
    const sails = sailsInSight(world, portId).slice(0, 4), foreign = (n) => (NATIONS.includes(n) ? n : n === 'Pirate' ? 'black-flagged' : 'unknown');
    const adjective = { England: 'English', France: 'French', Spain: 'Spanish', Netherlands: 'Dutch' };
    const list = sails.map((s) => `${/^[aeiou]/i.test(adjective[s.nation] || foreign(s.nation)) ? 'an' : 'a'} ${adjective[s.nation] || foreign(s.nation)} ${s.ship.toLowerCase()} to the ${s.point}${s.d < 700 ? ', close in' : ''}`);
    for (const s of sails) (used(world).sails ||= {})[s.id] = world.time.totalDays; // pricked on the chart for a few days
    return { ok: true, sails, text: list.length ? `${kind === 'tower' ? 'The whole roads lie open under you.' : '“I write them all down, Captain. Nobody has ever asked before.”'} There is ${list.length > 1 ? `${list.slice(0, -1).join('; ')}; and ${list.at(-1)}` : list[0]}.` : 'Not a sail on the whole horizon.' };
  }
  if (!o.ready) return { ok: false, text: kind === 'wreck' ? 'She has nothing more to give until a storm turns her over.' : 'Come back when the season has turned.' };
  if (kind === 'wreck') {
    const first = used(world)[key(portId, kind)] == null; spend(world, portId, kind);
    const gold = r.int(60, 190); world.player.gold += gold; world.player.stats.goldEarned += gold;
    const name = NAMES[new RNG(portId, 'wreckname').int(0, NAMES.length - 1)], end = ENDS[new RNG(portId, 'wreckend').int(0, ENDS.length - 1)];
    let chart = null; if (first) { const held = new Set(knownMaps(world).map((m) => m.treasureId)), t = unfoundTreasures(world).filter((x) => !held.has(x.id)); if (t.length && r.next() < 0.45) { chart = r.pick(t); giveChart(world, chart.id); } }
    world.log(`Searched the wreck of the ${name} at ${port.name}: ${gold} gold${chart ? ' and a chart' : ''}.`, 'treasure');
    return { ok: true, gold, chart, text: `${first ? `She was the ${name}. ${end}` : 'The sea has turned her over since you were last here.'} Under the ballast you find ${gold} gold in coin gone green${chart ? ', and, sewn into oilcloth, a chart with a mark on it' : ''}.` };
  }
  if (SOURCE[kind]) {
    if (!o.qty) return { ok: false, text: cargoFree(world.ship) < 1 ? 'There is no room left in the hold.' : 'You have not the coin for a single ton.' };
    if (share < 1) { o.qty = Math.max(1, Math.floor(o.qty * share)); o.cost = o.qty * o.price; }
    const s = world.ship; world.player.gold -= o.cost; s.cargo[o.good] = (s.cargo[o.good] || 0) + o.qty; (s.costBasis ||= {})[o.good] = (s.costBasis[o.good] || 0) + o.cost; spend(world, portId, kind);
    return { ok: true, ...o, text: `${o.qty} tons of ${o.good} go down to the boats for ${o.cost} gold.` };
  }
  if (!o.hands) return { ok: false, text: 'There is no berth left aboard for them.' };
  world.ship.crew += o.hands; spend(world, portId, kind); world.log(`${o.hands} fishers of ${port.name} came aboard.`, 'crew');
  return { ok: true, hands: o.hands, text: o.hands === 1 ? 'One of them looks at the sea, then fetches his knife. He asks no advance.' : `${['', '', 'Two', 'Three', 'Four'][o.hands]} of them look at each other, then at the sea, then fetch their knives. They ask no advance.` };
}
/** Sails marked from a tower stay on the chart for three days. */
export const markedSail = (world, id) => { const at = world.flags?.landmarks?.sails?.[id]; return at != null && world.time.totalDays - at < 3; };
