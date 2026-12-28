// Which places are towns, and when. Every port has a dated course in
// data/settlements.json: a wild shore, a hunters' camp, a plantation, a city, a
// ruin. The course is only what would happen if nobody interfered. Settlers have
// to arrive in a ship, towns grow towards their numbers only while they prosper,
// and a place that has gone another way is left to it. The renderer, the chart
// and the panels ask settlementAt(); nothing else should read the dates.
import { clamp } from '../core/rng.js';
import { SETTLEMENTS, PORT_BY_ID, PORTS, DAUGHTERS, DAUGHTER_BY_ID, GOODS } from './content.js';
import { TIME } from './config.js';
import { portPosition, islandReach } from './geography.js';
import { launch } from './politics.js';
import { officer } from './officers.js';
import { shunned, CROWNS } from './standing.js';
import { ADJECTIVE, TheNation } from './nations.js';

const TYPE = { shore: 'village', camp: 'village', native: 'village', mission: 'mission', haven: 'haven', colony: 'port' };
const STYLE = { England: 'english', France: 'french', Spain: 'spanish', Netherlands: 'dutch', Pirate: 'haven', Native: 'native' };
const RANKS = [['settlement', 0], ['village', 250], ['town', 700], ['city', 3000]];
/** Who speaks for a place with no governor. */
const HEAD = { natives: 'The cacique', hunters: 'The oldest hunter', cimarrons: 'The captain of the cimarrons', castaways: 'An old castaway', smugglers: 'A Dutch supercargo', soldiers: 'The sergeant' };
const KNOWN = { coffee: 1650 }; // nobody here had heard of it before
export const yearOf = (world) => world.time.year + (world.time.day - 1) / TIME.daysPerYear;
const NIGHTS = TIME.daysPerYear / TIME.calendarPerDay; // nights in a year

const lastBefore = (list, y) => { let at = null; for (const e of list || []) if (e[0] <= y) at = e; return at; };
const stageOf = (e) => ({ stage: e[1], owner: e[2], wealth: e[3], defense: e[4], people: e[5], ...(e[6] || {}) });
/** Where history would have this place in the given year. */
export function courseAt(id, y) {
  const t = SETTLEMENTS[id]?.t; if (!t) return null; const e = lastBefore(t, y) || t[0], n = t[t.indexOf(e) + 1], out = { ...stageOf(e), index: t.indexOf(e), since: e[0] };
  if (n && n[1] === e[1] && n[2] === e[2]) { const k = clamp((y - e[0]) / (n[0] - e[0]), 0, 1); out.wealth += (n[3] - e[3]) * k; out.defense = Math.round(e[4] + (n[4] - e[4]) * k); out.people += (n[5] - e[5]) * k; }
  return out;
}
const firstColony = (id) => SETTLEMENTS[id]?.t.find((e) => e[1] === 'colony') || null;
/** What the country gives in that year, as {good: how much more than the common}. A colony founded early plants what the first planters planted. */
export function makesAt(id, y, colony = false) { const c = colony && firstColony(id); return { ...(lastBefore(SETTLEMENTS[id]?.goods, c ? Math.max(y, c[0]) : y)?.[1] || {}) }; }
const governorAt = (id, y) => { const c = courseAt(id, y), g = lastBefore(SETTLEMENTS[id]?.gov, y); return g && c && g[0] >= c.since - 40 ? g[1] : null; };
/** Who speaks for the place: the governor history names, or a crown's officer, or whoever is oldest. */
const headOf = (id, e, y) => { const c = courseAt(id, y), own = c && c.owner === e.owner && c.stage === e.stage; return (own && governorAt(id, y)) || (TYPE[e.stage] === 'village' ? HEAD[e.folk || 'natives'] : officer(id, e.owner, y, e.stage)); };
export const goodKnown = (id, y) => !(KNOWN[id] > y);

/** What a place is short of, as a multiplier on what it will pay. */
function wantsOf(port, y) {
  const m = port.makes || {}, w = {}, up = (k, ids) => { for (const id of ids) if (!m[id]) w[id] = (w[id] || 1) * k; }, young = port.stage === 'colony' && port.founded && y - port.founded < 6;
  if (port.type === 'village') up(1.25, ['cloth', 'guns']);
  else if (port.owner === 'Spain') up(1.22, ['cloth', 'guns', 'rum']); // two ships a year from Seville, and none of them hurry
  if (m.sugar >= 1.8) up(1.2, ['food', 'lumber', 'hides']); // it does not pay to plant anything you can eat
  if (m.silver >= 1.7) up(1.15, ['food', 'cloth']);
  if (young) up(1.25, ['food', 'guns', 'cloth']);
  if (port.stage === 'colony' && port.owner !== 'Spain' && port.wealth >= 2) up(1.12, ['cocoa', 'silver', 'indigo', 'logwood', 'pearls']); // for the ships going home
  if (port.id === 'curacao') up(1.12, ['cocoa', 'hides', 'tobacco']);
  return w;
}
const top = (makes) => Object.entries(makes).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

/** Read a place's goods for the year, and put any good the world has since heard of on its market. */
export function stockGoods(port, y) {
  port.makes = makesAt(port.id, y, port.stage === 'colony'); port.wants = wantsOf(port, y); port.specialty = top(port.makes); port.goodsYear = Math.floor(y);
}

function dress(port, e, y) {
  const base = PORT_BY_ID.get(port.id); if (!base) return port;
  Object.assign(port, { stage: e.stage, type: TYPE[e.stage] || base.type, isPort: e.stage === 'colony', isHaven: e.stage === 'haven' || (e.stage === 'colony' && !!e.haven), owner: e.owner, nation: e.owner, shared: e.shared || null, folk: TYPE[e.stage] === 'village' ? e.folk || 'natives' : null });
  port.style = e.stage === 'haven' ? 'haven' : e.stage === 'mission' ? 'mission' : port.type === 'village' ? 'native' : e.owner === base.nation ? base.style : STYLE[e.owner] || base.style;
  const tag = lastBefore(SETTLEMENTS[port.id]?.tags, y); port.tagline = tag?.[1] || base.tagline;
  port.governor = headOf(port.id, e, y);
  stockGoods(port, y); port.built = builtFor(port, base); port.rank = rankOf(port);
  return port;
}
/** How much of the full town stands, in the same units as its size. */
function builtFor(port, base = PORT_BY_ID.get(port.id)) { const full = courseAt(port.id, 1680)?.people || port.population || 1; return clamp(Math.round(base.size * Math.sqrt(clamp((port.population || 1) / full, 0, 1)) * 2) / 2, 0.5, base.size); }
function rankOf(port) {
  if (port.type !== 'port') return port.stage; const p = port.population, i = Math.max(0, RANKS.findIndex(([r]) => r === port.rank)); let k = RANKS.length - 1; while (k && p < RANKS[k][1]) k--;
  return k < i && p > RANKS[i][1] * 0.88 ? RANKS[i][0] : RANKS[k][0]; // a town does not stop being one over a bad winter
}

/** Set a new port up as it stood when the career began. */
export function settle(port, world) {
  const y = yearOf(world), c = courseAt(port.id, y); if (!c) return port;
  port.course = c.index; port.population = Math.round(c.people); port.founded = c.stage === 'colony' ? firstColony(port.id)[0] : null;
  return dress(port, c, y);
}
/** A save from before places had dates: leave it the town it was, and let events find it there. */
export function adopt(port, world) {
  const base = PORT_BY_ID.get(port.id); if (!base || port.stage) return port; const y = yearOf(world), c = courseAt(port.id, y);
  port.stage = { port: 'colony', haven: 'haven', mission: 'mission', village: 'native' }[base.type]; port.type = base.type; port.style = base.style; port.isPort = base.type === 'port'; port.isHaven = !!base.isHaven;
  port.course = c?.index ?? 0; port.population = c?.stage === port.stage ? Math.round(c.people) : port.population || 300; port.founded = null; port.shared = null; port.tagline = base.tagline; stockGoods(port, y); port.built = base.size; port.rank = rankOf(port); return port;
}

// ---- The one question everybody else asks ----
const LABEL = { shore: { natives: 'native landing', castaways: 'wild shore', hunters: 'hunting ground', cimarrons: 'cimarron village' }, camp: { hunters: 'hunters\u2019 camp', castaways: 'wreckers\u2019 camp', smugglers: 'smugglers\u2019 landing', soldiers: 'outpost', natives: 'ranch' }, native: 'native village', mission: 'mission', haven: 'pirate haven' };
/** What stands here now: stage, owner, people, walls and what a captain can get done. */
export function settlementAt(world, portId) {
  const p = world.ports?.[portId]; if (!p) return null; const town = p.type === 'port', haven = p.type === 'haven', l = LABEL[p.stage];
  return {
    id: p.id, name: p.name, stage: p.stage || (town ? 'colony' : p.type), rank: p.rank || p.type, label: town ? p.rank || 'town' : (typeof l === 'string' ? l : l?.[p.folk]) || 'village', type: p.type, style: p.style, owner: p.owner, shared: p.shared || null, folk: p.folk || null,
    population: Math.round(p.population || 0), wealth: p.wealth, fort: town ? p.defense : 0, garrison: town || p.type === 'mission' ? p.garrison : 0, built: p.built ?? PORT_BY_ID.get(portId)?.size ?? 2, founded: p.founded || null, once: SETTLEMENTS[portId]?.was || null,
    makes: Object.keys(p.makes || {}), wants: Object.keys(p.wants || {}).filter((k) => p.wants[k] >= 1.2), coming: p.due ? { owner: p.due.owner, year: Math.ceil(p.due.after) } : null,
    services: { market: true, tavern: town || haven, shipwright: town || haven, governor: town, council: haven, church: town || p.type === 'mission', prison: town, factor: factorAt(world, p) },
  };
}
/** Has this place been long enough what it became known as? Its old stories are not told before. */
export function storied(world, port) { const base = PORT_BY_ID.get(port?.id); return !port?.stage || !base || (port.type === base.type && port.owner === base.nation && !(port.founded && yearOf(world) - port.founded < 25)); }
/** Whoever is living here just now, where it is no village of its own people: hunters, castaways, cimarrons, smugglers or soldiers. */
export const strangers = (p) => (p.type === 'village' && p.folk && p.folk !== 'natives' ? p.folk : null);
/** Roofs on a shore nobody has built a town on, or null for a settled place. */
export const hutsAt = (p) => (['shore', 'camp'].includes(p.stage) ? clamp(Math.round((p.population || 20) / 12), 1, 14) : null);
/** The whole look of a place in one string: when it changes, the town has to be built again. */
export const placeKey = (p) => `${p.type}|${p.style}|${p.isHaven ? 1 : 0}|${p.folk || ''}|${p.built ?? ''}|${hutsAt(p) ?? ''}`;

// ---- Friends in harbour ----
/** A shared island: the other crown's quarter takes in its own. */
export function unwelcome(world, port) {
  const no = (n) => (world.shunned ? world.shunned(n) : shunned(world, n)); if (!no(port.owner)) return false; const s = port.shared, mine = s && (world.player.nation === s || world.flags?.letterOfMarque === s);
  return !(mine && !no(s));
}
const FAR = 6000, gap = (a, b) => { const p = portPosition(a), q = portPosition(b); return Math.hypot(p.x - q.x, p.z - q.z); };
/** Where a crown has no town within two nights' sail, its merchants keep a man in the free ports who can sign for it. */
export function factorAt(world, port) {
  const n = world.player?.nation; if (!CROWNS.includes(n) || !port || !(port.type === 'haven' || port.shared === n)) return null;
  return Object.values(world.ports).some((p) => p.isPort && p.owner === n && gap(p, port) < FAR) ? null : n;
}
/** The busiest harbour of a crown that year, where it is not simply the first on the list. */
const SEAT = { 1630: { England: 'st_kitts' }, 1645: { France: 'martinique' }, 1660: { England: 'port_royale', France: 'martinique' }, 1680: { France: 'martinique' } };
/** Where a captain of this flag starts out: her own town, her half of somebody's, or a harbour that asks nothing. A rock in the middle of the Atlantic is no place to begin. */
export function homePort(world, nation) {
  const all = Object.values(world.ports), seat = world.ports[nation === 'Spain' ? 'havana' : SEAT[world.eraId]?.[nation]]; if (seat?.isPort && seat.owner === nation) return seat;
  const busy = (p) => all.some((q) => q !== p && gap(p, q) < FAR && (q.isPort || q.type === 'haven') && !unwelcome(world, q));
  return all.find((p) => p.isPort && p.owner === nation && busy(p)) || all.find((p) => p.isPort && p.shared === nation) || all.find((p) => p.type === 'haven') || all.find((p) => p.isHaven) || all.find((p) => p.isPort && p.owner === nation) || all.find((p) => p.isPort);
}

// ---- Governors' daughters ----
const crownOf = (d) => PORT_BY_ID.get(d.port)?.nation;
export const homeOfDaughter = (world, id) => Object.values(world.ports).find((p) => p.daughterId === id) || null;
const bare = (world, nation) => PORTS.map((b) => world.ports[b.id]).filter((p) => p?.isPort && p.owner === nation && !p.daughterId);
/** Each lives in her own town if her crown has built it; otherwise in the first of its towns with room; otherwise she has not sailed yet. */
export function placeDaughters(world) {
  for (const p of Object.values(world.ports)) p.daughterId = null; const later = [];
  for (const d of DAUGHTERS) { const h = world.ports[d.port]; if (h?.isPort && h.owner === crownOf(d)) h.daughterId = d.id; else later.push(d); }
  for (const d of later) { const h = bare(world, crownOf(d))[0]; if (h) h.daughterId = d.id; }
}
function comeOut(world, port) { // with the settlers, if nobody has met her anywhere else
  if (port.daughterId) return; const d = DAUGHTERS.find((x) => x.port === port.id), at = d && homeOfDaughter(world, d.id); if (!d || (at && world.relations?.[d.id]?.met) || crownOf(d) !== port.owner) return;
  if (at) at.daughterId = null; port.daughterId = d.id;
}
function flee(world, port) { const d = DAUGHTER_BY_ID.get(port.daughterId); port.daughterId = null; if (!d) return; const to = bare(world, port.owner)[0] || Object.values(world.ports).find((p) => p.isPort && !p.daughterId && p !== port); if (to) to.daughterId = d.id; }

// ---- Coming and going ----
const NEWS = (world, port, text, kind = 'settlement') => { world.events?.emit?.('worldEvent', { text, kind, portId: port.id }); world.log?.(text, 'politics'); };
const LAND = { England: ['a chaplain, a barrel of nails and forty pairs of shoes', 'hoes, muskets and a disagreement about the Sabbath'], France: ['vines that will not live, and brandy that will', 'priests, seed and a very small organ'], Spain: ['a notary, two friars and the plan of a square', 'a gallows and a church bell, in that order'], Netherlands: ['bricks, cheese and a price list', 'account books, already ruled'] };
/** Settlers come ashore. Anybody's place that nobody has built on will do. */
export function found(world, port, owner, { sponsored = false } = {}) {
  if (!port || port.isPort || port.type === 'mission') return false; const y = yearOf(world), c = courseAt(port.id, y), e = c?.stage === 'colony' && c.owner === owner ? c : { stage: 'colony', owner };
  port.population = Math.max(port.population || 0, 110); port.founded = y; port.due = null; port.wealthF = 1.2; port.wealth = 1; port.defense = 1; port.fortLevel = 1; port.garrison = 40; port.unrest = 0; port.prosperity = Math.max(0.68, port.prosperity || 0); port.recruits = 6;
  dress(port, { ...e, haven: e.haven }, y); if (c?.stage !== 'colony') { port.governor = `The ${ADJECTIVE[owner] || owner} commander`; port.tagline = 'A stockade, a cross, some huts, and a great deal of hope.'; }
  port.history.push({ day: world.time.totalDays, year: world.time.year, owner, note: 'Founded' }); comeOut(world, port);
  const l = LAND[owner] || LAND.England; NEWS(world, port, `${TheNation(owner)} has planted a colony at ${port.name}, with ${l[Math.floor(world.rng.next() * l.length)]}.`);
  if (sponsored) { world.addReputation(owner, 12); world.awardFame(6, `Founded ${port.name}`, 'found'); }
  return true;
}
/** A town is emptied: burnt, marched off, or simply given up. What is left is still a place to land. */
export function abandon(world, port, { folk = 'castaways', owner = 'Pirate', people = 25, stage = 'camp' } = {}) {
  if (!port) return false; if (port.isPort) flee(world, port);
  port.population = people; port.blockade = false; port.siege = 0; port.wealthF = port.wealth = 1; port.defense = port.fortLevel = 1; port.garrison = 12; port.unrest = 0; port.breach = 0; port.scars = []; port.shared = null; port.playerGovernor = false; port.policy = null;
  const y = yearOf(world); dress(port, { stage, owner, folk }, y); port.governor = HEAD[folk] || port.governor;
  if (courseAt(port.id, y)?.stage === 'colony') port.tagline = 'Roofless walls, a well, and somebody\u2019s smoke among the trees.';
  port.history.push({ day: world.time.totalDays, year: world.time.year, owner, note: 'Abandoned' }); return true;
}
/** Take on a stage of the dated course as it stands: used by the events in history.js. */
export function turnTo(world, port, y = yearOf(world)) { const c = courseAt(port.id, y); port.course = c.index; if (c.stage === 'colony' && !port.founded) port.founded = y; port.population = Math.max(c.stage === 'colony' ? 100 : 10, Math.round((port.population + c.people) / 2)); return dress(port, c, y); }

/** Shores where a crown might plant something: nobody's town, and somebody once thought it worth having. */
export function unsettled(world, port = null) {
  const at = port && portPosition(port), d = (p) => { const q = portPosition(p); return at ? Math.hypot(q.x - at.x, q.z - at.z) : 0; };
  return Object.values(world.ports).filter((p) => ['shore', 'camp'].includes(p.stage) && firstColony(p.id) && !p.due?.ship).sort((a, b) => d(a) - d(b));
}
/** Send the ship. She has to get there. */
export function sendSettlers(world, port, owner, { from = null, sponsored = false } = {}) {
  const e = launch(world, { kind: 'immigrant', nation: owner, from, goal: port, name: { England: 'The Olive Blossom', France: 'La Petite Notre-Dame', Spain: 'San Isidro', Netherlands: 'De Eendracht' }[owner], message: `A ship full of ${ADJECTIVE[owner]} settlers is bound for ${port.name}, where there is nothing yet.` });
  if (!e) return null; e.founds = owner; e.sponsored = sponsored; (port.due ||= { owner, after: yearOf(world), tries: 0 }).ship = e.id; port.due.owner = owner; return e;
}
/** The settlers were stopped at sea. */
export function settlersLost(world, port) { const d = port?.due; if (!d) return; d.ship = null; d.after = yearOf(world) + 1; if (++d.tries >= 2) { port.due = null; world.log?.(`Nobody will put money into ${port.name} again. It stays as God made it.`, 'politics'); } }

/** Is this step one that people simply drift into, with no ship and no war? */
const drifts = (a, b) => a.stage !== 'colony' && b.stage !== 'colony' && b.folk !== 'soldiers' && a.folk !== 'soldiers';
/** One night, or several, of towns growing and shrinking. */
export function settleTick(world, nights = 1) {
  const y = yearOf(world), here = world.flags?.atPort;
  for (const p of Object.values(world.ports)) {
    const S = SETTLEMENTS[p.id]; if (!S || !p.stage) continue; const base = PORT_BY_ID.get(p.id);
    if (p.id !== here) {
      while (S.t[p.course + 1]?.[0] <= y) {
        const a = stageOf(S.t[p.course]), b = stageOf(S.t[p.course + 1]); p.course++;
        if (p.stage !== a.stage || (p.owner !== a.owner && p.owner !== b.owner)) continue; // it has gone its own way
        if (a.stage === b.stage && a.owner === b.owner) { p.isHaven = b.stage === 'haven' || !!b.haven; p.shared = b.shared || null; p.folk = p.type === 'village' ? b.folk || 'natives' : null; }
        else if (drifts(a, b)) { p.population = Math.max(p.population, b.people * 0.7); dress(p, b, y); if (['haven', 'mission'].includes(b.stage)) NEWS(world, p, b.stage === 'mission' ? `Two friars have built a church at ${p.name}. They have hung the bell in a tree until there is a tower.` : `The Brethren have a harbour of their own at ${p.name}. There is a council, of a kind, and a tavern, of the usual kind.`); }
        else if (b.stage === 'colony' && a.stage !== 'haven' && a.owner !== 'Spain') p.due = { owner: b.owner, after: y, tries: 0, ship: null };
      }
      if (p.due) {
        if (p.isPort) p.due = null; else if (y >= p.due.after && !world.entities.some((e) => e.alive && e.id === p.due.ship)) sendSettlers(world, p, p.due.owner);
      }
      if (p.goodsYear !== Math.floor(y)) { stockGoods(p, y); const c = courseAt(p.id, y); if (!p.playerGovernor) p.governor = headOf(p.id, p, y); if (c.stage === p.stage && c.owner === p.owner) p.shared = c.shared || null; if (c.stage === p.stage && c.owner === p.owner) { const tag = lastBefore(S.tags, y); p.tagline = tag?.[1] || base.tagline; } }
    }
    const c = courseAt(p.id, y), on = c.stage === p.stage && c.owner === p.owner, mood = clamp(0.62 + (p.prosperity ?? 0.7) * 0.45 - (p.blockade ? 0.2 : 0) - (p.unrest || 0) * 0.15, 0.4, 1.3);
    const people = (on ? c.people : p.stage === 'colony' ? Math.max(180, Math.min(c.people, 900)) : c.people || 40) * mood, k = 1 - Math.exp(-1.1 * nights / NIGHTS);
    p.population = Math.max(3, p.population + (people - p.population) * k);
    {
      const w = on ? c.wealth : p.isPort ? 2 : 1; p.wealthF = clamp(p.wealthF + (w - p.wealthF) * (1 - Math.exp(-1.4 * nights / NIGHTS)), 1, 4.6); p.wealth = Math.max(1, Math.min(4, Math.round(p.wealthF)));
      if (on && p.defense > c.defense && world.rng.next() < 0.03 * nights) { p.defense--; p.fortLevel = p.defense; } // guns rust, and are sold
      if (on && p.defense < c.defense && p.unrest < 0.4 && world.rng.next() < 0.03 * nights) { p.defense++; p.fortLevel = p.defense; world.events?.emit?.('policy', { portId: p.id, text: `The new walls at ${p.name} are finished. They have only fallen down once.` }); }
    }
    if (p.type === 'port') {
      const was = p.rank, r = rankOf(p); if (r !== was) { p.rank = r; const up = RANKS.findIndex(([x]) => x === r) > RANKS.findIndex(([x]) => x === was); NEWS(world, p, up ? { village: `${p.name} has a street now, and somebody has fallen down drunk in it. It is a village.`, town: `They are calling ${p.name} a town. There is a second tavern, and it is already the bad one.`, city: `${p.name} is a city now, with a smell to prove it.` }[r] : `Half the shutters in ${p.name} are nailed up. People are going where the money is.`); }
    }
    if (p.id !== here) p.built = builtFor(p, base);
    for (const g of GOODS) if (!p.market[g.id] && goodKnown(g.id, y)) p.market[g.id] = { stock: 12, demand: world.rng.float(0.8, 1.4), price: g.base, target: 90 }; // the world has heard of something new
  }
}
/** Pull a wandering point clear of the island it was launched from. */
export const offing = (port, a = 0) => { const q = portPosition(port), r = islandReach(port) + 70; return { x: q.x + Math.cos(a) * r, z: q.z + Math.sin(a) * r }; };
