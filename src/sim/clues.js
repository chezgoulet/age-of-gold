// Following a trail. Every map fragment is held somewhere a captain can walk to:
// a mark in a harbour wall, a dying man, a keeper, a priest. Reading one part
// tells you where to ask for the next, and any three of a set chart their city.
// Buried hoards are found by chart, and every port has a man who sells one.
import { TREASURES, CITIES, FRAGMENTS, PORTS } from './content.js';
import { portPosition } from './geography.js';
import { strangers } from './settlements.js';
import { findFragment, treasureWorldPos, cityWorldPos, GLYPHS, unfoundTreasures } from './treasure.js';

const HOLDERS = [[/harbour wall/, 'wall'], [/dying man/, 'dying'], [/tavern keeper/, 'keeper'], [/governor/, 'governor'], [/priest/, 'priest'], [/harbour master/, 'master']];
const longest = [...PORTS].sort((a, b) => b.name.length - a.name.length);
/** Every fragment, with who holds it and in which town. */
export const TRAIL = FRAGMENTS.map((f) => ({ ...f, holder: HOLDERS.find(([re]) => re.test(f.clue))[1], port: longest.find((p) => f.clue.endsWith(`${p.name}.`)).id }));
/** A clue as things stand: a place with no governor has a cacique or a priest instead. */
export function clueNow(world, f) { const p = world.ports[f.port]; return f.holder !== 'governor' || p.type === 'port' ? f.clue : p.type === 'mission' ? `The last is kept by the priest of ${p.name}.` : `The last is kept by the cacique of ${p.name}.`; }
const BY_ID = new Map(TRAIL.map((f) => [f.id, f]));

const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const held = (world, id) => !!world.fragmentState?.[id]?.found;
const leads = (world) => (world.quests.leads ||= []);

/** Where in town a fragment is asked after: on the quay, in the tavern, the church or the great house. */
export function askAt(f, type) {
  if (f.holder === 'wall' || f.holder === 'master') return 'quay';
  if (type !== 'port') return 'governor';
  return f.holder === 'governor' ? 'governor' : f.holder === 'priest' ? 'church' : 'tavern';
}
export const fragmentsAt = (world, portId, room = null) => TRAIL.filter((f) => f.port === portId && !held(world, f.id) && (!room || askAt(f, world.ports[portId].type) === room));

/** What it takes to be shown this one. */
export function termsFor(world, f) {
  const port = world.ports[f.port], friend = world.reputation(port.owner) >= 20, healer = world.ship?.specialists?.surgeon || (world.modifiers?.heal || 0) >= 0.3;
  if (port.type !== 'port' && !['wall', 'dying'].includes(f.holder)) return { cost: port.type === 'village' ? 60 : 120, ask: 'Ask who has the painted skin', told: strangers(port) ? 'It was keeping the rain off somebody\u2019s powder. He would rather have the money.' : 'It is brought out from the back, wrapped in a better skin.' };
  switch (f.holder) {
    case 'wall': return { cost: 0, ask: 'Read the marks cut in the harbour wall', told: 'Under the weed, cut deep: a third of a map, and a glyph.' };
    case 'dying': return healer ? { cost: 0, ask: 'Take your surgeon to the dying man', told: 'He sleeps easier for your surgeon. Before he does, he presses a folded skin into your hand.' }
      : { cost: 80, ask: 'Buy physic for the dying man and sit with him', told: 'He talks until the candle is done, and leaves you what he was hiding from the priest.' };
    case 'keeper': return { cost: 150, ask: 'Ask the keeper what is nailed behind the bar', told: 'It was taken for a bad debt. He is glad to see the back of it.' };
    case 'priest': return { cost: 100, ask: 'Make a gift to the poor box and ask after the painted skin', told: 'The priest was told to burn it, and could not.' };
    case 'master': return { cost: 120, ask: 'Ask the harbour master about the skin in his strongbox', told: 'He counts the coins twice and turns the key once.' };
    default: return world.shunned?.(port.owner) ? { shut: true, ask: 'The keeper of the painted skin will not receive you', told: '' }
      : friend ? { cost: 0, ask: 'Ask to see the painted skin', told: 'It is given to you as a friend of the house.' } : { cost: 400, ask: 'Make an offer for the painted skin on the wall', told: 'It never did match the curtains.' };
  }
}

/** Write down where a fragment is said to be. */
export function noteLead(world, fragmentId) {
  if (!BY_ID.has(fragmentId) || held(world, fragmentId) || leads(world).includes(fragmentId)) return false;
  leads(world).push(fragmentId); return true;
}
export const knownLeads = (world) => leads(world).filter((id) => !held(world, id)).map((id) => BY_ID.get(id)).filter(Boolean);

/** Take what is held here. Reading one part tells you who has the next. */
export function recoverFragment(world, fragmentId) {
  const f = BY_ID.get(fragmentId);
  if (!f || held(world, f.id)) return { ok: false, reason: 'There is nothing more to learn here' };
  if (world.flags.atPort !== f.port) return { ok: false, reason: `It is held in ${world.ports[f.port].name}` };
  const t = termsFor(world, f);
  if (t.shut) return { ok: false, reason: 'You are not welcome here' };
  if (world.player.gold < t.cost) return { ok: false, reason: `Need ${t.cost} gold` };
  world.player.gold -= t.cost;
  const res = findFragment(world, f.id), next = TRAIL.find((x) => x.chain === f.chain && !held(world, x.id));
  if (next) noteLead(world, next.id);
  return { ...res, told: t.told, glyph: glyphOf(world, f), next: next || null };
}

/** Talk that starts a trail: the nearest first mark nobody has read to you yet. */
export function rumourLead(world, portId) {
  const here = portPosition(world.ports[portId]), d = (f) => { const p = portPosition(world.ports[f.port]); return Math.hypot(p.x - here.x, p.z - here.z); };
  const cold = (f) => TRAIL.filter((x) => x.chain === f.chain && world.shunned(world.ports[x.port].owner)).length; // send nobody first to a town that would hang them
  const open = new Set(CITIES.filter((c) => !world.cityState[c.id]?.discovered).map((c) => c.id));
  return TRAIL.filter((f) => f.part === 1 && open.has(f.city) && !held(world, f.id) && f.port !== portId).sort((a, b) => cold(a) - cold(b) || d(a) - d(b))[0] || null;
}
/** A fragment given away in talk: the next wanted on a trail already begun, or the start of a new one. */
export function promisedFragment(world) {
  const started = TRAIL.filter((f) => !held(world, f.id) && TRAIL.some((x) => x.chain === f.chain && held(world, x.id)));
  return started[0] || TRAIL.find((f) => !held(world, f.id)) || null;
}

// ---- The glyph door ----
/** The three symbols that open a city, the same for the whole of a career. */
export function doorOf(world, cityId) {
  const pool = [...GLYPHS], out = []; let h = hash(`${world.seed}:${cityId}`);
  for (let i = 0; i < 3; i++) { out.push(pool.splice(h % pool.length, 1)[0]); h = Math.floor(h / 7) + 17; }
  return out;
}
/** Each part of a map carries one symbol, in the order the priests cut them. */
export const glyphOf = (world, f) => doorOf(world, f.city)[f.part - 1];
/** What the captain's notes say of a door: a symbol, or null where no part has been read. */
export function doorNotes(world, cityId) { return doorOf(world, cityId).map((g, i) => (TRAIL.some((f) => f.city === cityId && f.part === i + 1 && held(world, f.id)) ? g : null)); }

// ---- Charts of buried hoards ----
const mapped = (world, id) => (world.quests.maps || []).some((m) => m.treasureId === id);
/** The one chart on offer in a port this year, or null. */
export function chartForSale(world, portId) {
  const port = world.ports[portId]; if (!port || port.type !== 'port' || world.flags.chartsBought?.[portId] === world.time.year) return null;
  const t = unfoundTreasures(world).filter((x) => !mapped(world, x.id)).sort((a, b) => hash(portId + a.id + world.time.year) - hash(portId + b.id + world.time.year))[0];
  return t ? { treasure: t, price: Math.round(t.gold * 0.2 / 10) * 10 } : null;
}
export function buyChart(world, portId) {
  const offer = chartForSale(world, portId); if (!offer) return { ok: false, reason: 'He has nothing more to sell this year' };
  if (world.player.gold < offer.price) return { ok: false, reason: `Need ${offer.price} gold` };
  world.player.gold -= offer.price; (world.flags.chartsBought ||= {})[portId] = world.time.year; giveChart(world, offer.treasure.id);
  return { ok: true, ...offer };
}
export function giveChart(world, treasureId) {
  const t = TREASURES.find((x) => x.id === treasureId); if (!t || mapped(world, treasureId) || world.treasureState[treasureId]?.found) return false;
  (world.quests.maps ||= []).push({ treasureId, clue: t.clue, nearPort: t.nearPort, day: world.time.totalDays });
  world.player.items.treasure_map = (world.player.items.treasure_map || 0) + 1; return true;
}
/** Papers in a beaten captain's cabin: now and then, somebody else's buried money. */
export function chartAmongPapers(world, enemy) {
  const odds = { pirate: 0.3, nemesis: 0.6, treasure: 0.5 }[enemy?.kind] ?? 0.08; if (world.rng.next() >= odds) return null;
  const t = unfoundTreasures(world).filter((x) => !mapped(world, x.id)); if (!t.length) return null;
  const pick = world.rng.pick(t); giveChart(world, pick.id); return pick;
}

// ---- Sailing directions ----
export const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** "south-east of Havana, half a day's sail" */
export function directions(at) {
  let best = null, bd = Infinity; for (const p of PORTS) { const q = portPosition(p), d = Math.hypot(at.x - q.x, at.z - q.z); if (d < bd) { bd = d; best = { p, q }; } }
  const a = Math.atan2(at.x - best.q.x, at.z - best.q.z), point = POINTS[Math.round(a / (Math.PI / 4) + 8) % 8];
  return { port: best.p.id, point, distance: bd, text: `${point} of ${best.p.name}, ${bd < 850 ? 'close under the land' : bd < 1300 ? 'an hour off the beach' : 'well out to sea'}` };
}
export const hoardDirections = (t) => directions(treasureWorldPos(t));
export const cityDirections = (c) => directions(cityWorldPos(c));
