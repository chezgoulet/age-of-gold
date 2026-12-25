// The dated events: treaties, sacks, wrecks and the yearly silver fleet. Each is
// what happens if the captain does nothing. Those that need a ship send one, so
// it can be met, chased, or beaten to the harbour with a warning; and one whose
// ground has gone from under it (the town is already lost, the war was never
// declared) is quietly dropped. Everything here is told beforehand, by somebody.
import { serve } from './honours.js';
import { clamp } from '../core/rng.js';
import { HISTORY, ERAS } from './content.js';
import { TIME } from './config.js';
import { portPosition } from './geography.js';
import { launch, dated, declareWar, makePeace, factionsAtWar, capturePort, EUROPE } from './politics.js';
import { yearOf, abandon, turnTo, found, settlersLost, courseAt, unsettled } from './settlements.js';
import { ADJECTIVE, theNation, TheNation } from './nations.js';

const LEAD = 1; // years of warning
const CROWN = new Set(['England', 'France', 'Spain', 'Netherlands']);
/** What this world has made of the dates so far. A save from before there were any starts counting from today. */
export const chronicle = (world) => (world.flags.hist ||= { from: yearOf(world), done: {}, heard: {}, warned: {}, plate: null, shocks: [], news: [] });
const nightsOf = (years) => years * TIME.daysPerYear / TIME.calendarPerDay;
const say = (world, text, kind = 'history', portId = null) => { if (!text) return; const c = chronicle(world); c.news.push({ day: world.time.totalDays, text }); if (c.news.length > 6) c.news.shift(); world.events?.emit?.('worldEvent', { text, kind, portId }); world.log?.(text, 'politics'); };

/** Does the world still stand the way this event needs it to? */
export function stands(world, ev) {
  const p = ev.port && world.ports[ev.port]; if (ev.port && !p) return false;
  if (ev.war && !factionsAtWar(world, ...ev.war)) return false;
  if (ev.kind === 'war') return !factionsAtWar(world, ev.a, ev.b) || !dated(world, ev.a, ev.b); if (ev.kind === 'peace') return factionsAtWar(world, ev.a, ev.b) || (ev.also || []).some(([a, b]) => factionsAtWar(world, a, b));
  if (ev.kind === 'take' || ev.kind === 'return') return p.owner === ev.from && p.owner !== ev.by && !p.playerGovernor;
  if (ev.kind === 'sack') return p.owner !== ev.by && !['shore', 'native'].includes(p.stage);
  if (ev.kind === 'empty') return ['colony', 'haven'].includes(p.stage) && !p.playerGovernor && p.owner !== 'Native' && (ev.id !== 'osorio' || p.stage === 'haven') && p.owner !== (ev.to || (ev.id.startsWith('alarcon') || ev.id === 'nassau03' ? 'Spain' : null));
  if (ev.kind === 'haven') return p.stage === 'camp'; if (ev.kind === 'quake') return p.isPort;
  return true;
}
/** What is on its way within the year, soonest first. */
export function forecast(world, lead = LEAD) {
  const y = yearOf(world), c = chronicle(world); return HISTORY.filter((e) => e.y > y && e.y <= y + lead && e.y > c.from && !c.done[e.id] && e.rumour && (stands(world, e) || e.war));
}

// ---- Prices ----
const shock = (world, good, k, years) => { const c = chronicle(world); c.shocks = c.shocks.filter((s) => s.until > world.time.totalDays && s.good !== good); c.shocks.push({ good, k, until: world.time.totalDays + nightsOf(years) }); };
/** Money is tight when a fleet is lost, and cheap where one has just come in. */
export function shockOn(world, port, good) {
  const c = world?.flags?.hist, day = world?.time?.totalDays; if (!c) return 1; let k = 1; for (const s of c.shocks) if (s.good === good && s.until > day) k *= s.k;
  if (port.fair > day) k *= { cloth: 1.45, food: 1.5, guns: 1.25, rum: 1.3, silver: 0.72 }[good] || 1; // forty days of it, and a room costs a thousand pieces of eight
  if (port.owner === 'Spain' && port.isPort && !galleonYear(world.time.year)) k *= { cloth: 1.15, rum: 1.1, guns: 1.1 }[good] || 1; // nothing came out from home
  if (port.sacked > day) k *= { food: 1.45, cloth: 1.3, guns: 1.4, cannons: 1.35, lumber: 1.35 }[good] || 1;
  return k;
}

// ---- Things that happen ----
const LAIR = { England: ['port_royale', 'barbados', 'st_kitts', 'bermuda'], France: ['tortuga', 'petit_goave', 'martinique', 'st_kitts'], Spain: ['havana', 'santo_domingo', 'cartagena'], Netherlands: ['curacao', 'st_eustatius', 'st_martin'], Pirate: ['tortuga', 'port_royale', 'ile_a_vache', 'roatan_haven', 'petit_goave'] };
const lair = (world, by, not = null) => { const p = (LAIR[by] || []).map((id) => world.ports[id]).find((q) => q && q.id !== not && (by === 'Pirate' ? q.isPort || q.type === 'haven' : q.owner === by && q.isPort)); return p || null; };
const leader = (ev) => ev.who || { England: 'An English squadron', France: 'A French squadron', Spain: 'A Spanish armada', Netherlands: 'A Dutch squadron' }[ev.by] || 'A buccaneer fleet';

/** Set one event going. Returns how it stands: done, missed, sailing or wait. */
export function happen(world, ev) {
  const p = ev.port && world.ports[ev.port]; if (p && world.flags.atPort === p.id) return 'wait'; if (!stands(world, ev)) return 'missed';
  if (ev.kind === 'war') {
    const all = [[ev.a, ev.b], ...(ev.also || [])];
    all.forEach(([a, b], i) => declareWar(world, a, b, { dated: true, text: i ? null : ev.text })); if (ev.text) remember(world, ev.text); return 'done';
  }
  if (ev.kind === 'peace') { let t = ev.text; for (const [a, b] of [[ev.a, ev.b], ...(ev.also || [])]) if (makePeace(world, a, b, { text: t })) t = null; if (ev.text) remember(world, ev.text); return 'done'; }
  if (ev.kind === 'sack' || ev.kind === 'take') {
    const pirate = ev.by === 'Pirate', from = lair(world, ev.by, p.id), who = leader(ev), take = ev.kind === 'take';
    const e = launch(world, { kind: pirate ? 'raiders' : 'armada', nation: ev.by, from, goal: p, name: SHIPS[ev.who] || (pirate ? 'The Bachelor\u2019s Delight' : { England: 'Marston Moor', France: 'Le Jules', Spain: 'Nuestra Señora del Pilar', Netherlands: 'Amsterdam' }[ev.by]), message: `${who} ${/fleet|squadron|armada/.test(who) ? 'is' : 'has a fleet, and is'} standing in for ${p.name}${take ? ', and means to stay' : ''}. Break the flagship and the rest will go home.`, crew: pirate ? 90 : 130, gold: 1800, pace: 15 });
    if (!e) return 'missed'; e.event = ev.id; return 'sailing';
  }
  if (ev.kind === 'return') { capturePort(world, p.id, ev.by, { quiet: true, keep: true }); turnTo(world, p, ev.y + 0.001); say(world, ev.text, 'capture', p.id); return 'done'; }
  if (ev.kind === 'empty') {
    if (chronicle(world).warned[ev.id]) { repel(world, ev, p); return 'stopped'; }
    abandon(world, p, { folk: ev.folk, owner: ev.to || 'Pirate', people: ev.to ? 60 : 25, stage: ev.id === 'osorio' ? 'shore' : 'camp' }); say(world, ev.text, 'capture', p.id); return 'done';
  }
  if (ev.kind === 'haven') { turnTo(world, p, ev.y + 0.001); return 'done'; }
  if (ev.kind === 'quake') { p.population *= 0.3; p.wealthF = Math.max(1, p.wealthF - 1.6); p.wealth = Math.round(p.wealthF); p.defense = Math.min(p.defense, 2); p.garrison = Math.round(p.garrison * 0.4); p.unrest = 0.8; p.stormDay = world.time.totalDays; p.sacked = world.time.totalDays + nightsOf(0.6); say(world, ev.text, 'disaster', p.id); return 'done'; }
  if (ev.kind === 'plate') { const c = chronicle(world), y = Math.floor(ev.y); if (c.robbed === y) return 'missed'; for (const e of world.entities) if (e.special === 'treasure' && e.alive) e.alive = false; c.robbed = y; shock(world, 'silver', 1.3, 0.8); say(world, ev.text); return 'done'; }
  if (ev.kind === 'wreck') { shock(world, ev.good || 'silver', ev.k > 1 ? ev.k : 0.75, 0.8); if (ev.salvage && p?.market.silver) { p.market.silver.stock += 60; (p.makes ||= {}).silver = 1.6; } say(world, ev.text); return 'done'; }
  if (ev.kind === 'panama') { say(world, ev.text); loot(world, ev, world.ports.puerto_bello, 'Morgan'); return 'done'; }
  say(world, ev.text); return 'done';
}
const SHIPS = { 'Henry Morgan': 'Satisfaction', 'Laurens de Graaf': 'Neptune', 'Fran\u00e7ois l\u2019Olonnais': 'Saint-Jean', 'Christopher Myngs': 'Centurion', 'Baron de Pointis': 'Le Sceptre', 'The Sieur de Grammont': 'Le Hardi', 'Cornelis Jol': 'De Otter' };
const remember = (world, text) => { const c = chronicle(world); c.news.push({ day: world.time.totalDays, text }); if (c.news.length > 6) c.news.shift(); };

/** Heavy ships going home are the best thing on the sea. */
function loot(world, ev, port, who) {
  const pirate = !CROWN.has(ev.by), e = launch(world, { kind: 'raiders', nation: pirate ? 'Pirate' : ev.by, from: port, goal: lair(world, ev.by || 'Pirate', port.id), name: 'The Fat Friar', message: `${who}\u2019s people are going home from ${port.name}, low in the water.`, crew: 60, gold: 5200, cargo: { silver: 14, cloth: 10 }, pace: 11 });
  if (e) e.laden = true;
}
/** The town was awake. */
function repel(world, ev, port) {
  const mine = chronicle(world).warned[ev.id], text = `${leader(ev)} came for ${port.name} and found the guns run out and the gate shut. ${mine ? 'They know whom to thank.' : 'Nobody stayed to discuss it.'}`;
  port.garrison = Math.max(20, Math.round(port.garrison * 0.85)); if (mine) { world.player.gold += 1500; world.player.stats.goldEarned += 1500; if (CROWN.has(port.owner)) world.addReputation(port.owner, 12); world.awardFame(4, `Saved ${port.name}`, 'fate'); }
  say(world, text, 'history', port.id);
}
/** A fleet of ours has got where it was going. */
export function strike(world, ev, e) {
  const p = world.ports[ev.port], c = chronicle(world); if (!p || !stands(world, ev)) { c.done[ev.id] = 'missed'; return; }
  if (c.warned[ev.id] || ev.fails) { c.done[ev.id] = 'stopped'; repel(world, ev, p); return; }
  c.done[ev.id] = 'done'; const day = world.time.totalDays;
  if (ev.kind === 'take') { const c2 = courseAt(p.id, ev.y + 0.001), rises = p.stage !== 'colony' && c2.stage === 'colony'; capturePort(world, p.id, ev.by, { quiet: true, keep: !!ev.keep, note: `Taken by ${ADJECTIVE[ev.by]} forces` }); if (rises || (c2.owner === ev.by && ev.keep)) { turnTo(world, p, ev.y + 0.001); p.garrison = Math.max(p.garrison, 60); } }
  else {
    const k = ev.mild ? 0.5 : 1; p.wealthF = Math.max(1, p.wealthF - 1.1 * k); p.wealth = Math.max(1, Math.round(p.wealthF)); p.population *= 1 - 0.16 * k; p.defense = Math.max(1, p.defense - 1); p.garrison = Math.max(10, Math.round(p.garrison * (1 - 0.45 * k))); p.unrest = Math.min(1, (p.unrest || 0) + 0.4 * k); p.prosperity = Math.max(0.2, (p.prosperity ?? 0.7) - 0.25 * k); p.sacked = day + nightsOf(0.45);
    for (const id of ['silver', 'jewels', 'pearls', 'cocoa', 'indigo']) if (p.market[id]) p.market[id].stock *= 0.35; if (ev.good) shock(world, ev.good, 1.35, 0.6); if (ev.loot) loot(world, ev, p, ev.who);
  }
  say(world, ev.text || `${leader(ev)} has ${ev.kind === 'take' ? `taken ${p.name}` : `been through ${p.name}, and left the walls`}.`, 'capture', p.id);
}

// ---- The silver ----
/** Every year while Seville can manage it, then every second, then when it can. */
export const plateYear = (y) => (y <= 1640 ? true : y <= 1660 ? y % 2 === 0 : y <= 1705 && (y - 1660) % 3 === 0);
/** The silver of Peru needs a fleet of its own, and there is not always one to be had: some twenty-nine sailed for the Main between 1600 and 1650, and nineteen in the fifty years after. */
export const galleonYear = (y) => plateYear(y) && !(y <= 1640 && y % 3 === 2);
const GALLEONS = new Set(['out', 'fair', 'main']);
const LEGS = [
  { d: 34, id: 'out', to: 'cartagena', gold: 2500, cargo: { cloth: 40, guns: 8 }, text: 'The galleons are out from Spain, bound for Cartagena with a year\u2019s cloth.' },
  { d: 98, id: 'fair', from: 'cartagena', to: 'puerto_bello', gold: 5000, cargo: { silver: 14, pearls: 10, cloth: 20 }, text: 'The galleons have left Cartagena for the fair at Puerto Bello.' },
  { d: 138, id: 'flota', from: 'vera_cruz', to: 'havana', gold: 9000, cargo: { silver: 34, indigo: 24 }, text: 'The flota has sailed from Vera Cruz for Havana with New Spain\u2019s silver.' },
  { d: 170, id: 'main', from: 'puerto_bello', to: 'havana', gold: 11000, cargo: { silver: 40, jewels: 4, pearls: 10 }, text: 'The galleons are away from Puerto Bello for Havana with the silver of Peru under hatches.' },
  { d: 216, id: 'home', from: 'havana', to: null, gold: 14000, cargo: { silver: 50, indigo: 16, hides: 10 }, text: 'The whole fleet has cleared from Havana for Spain, up the Florida strait, with the hurricanes behind it.' },
  { d: 250, id: 'spain', to: 'vera_cruz', gold: 2500, cargo: { cloth: 40, rum: 10 }, text: 'The outward flota is in from Spain, bound for Vera Cruz.' },
];
export function plateTick(world) {
  const y = world.time.year, d = world.time.day, c = chronicle(world), from = c.from; if (!plateYear(y)) return;
  for (const [i, L] of LEGS.entries()) {
    if (GALLEONS.has(L.id) && !galleonYear(y)) continue;
    const key = y * 10 + i; if (d < L.d || d > L.d + 24 || (c.plate ||= {})[L.id] === key || y + (L.d - 1) / 360 < from) continue; c.plate[L.id] = key;
    const a = L.from && world.ports[L.from], b = L.to && world.ports[L.to]; if ((a && a.owner !== 'Spain') || (b && b.owner !== 'Spain') || (c.robbed === y && !['out', 'spain'].includes(L.id))) continue; // the road is broken
    const e = launch(world, { kind: 'treasure', nation: 'Spain', from: a || null, goal: b || null, name: ['Nuestra Señora de la Concepción', 'San José', 'Santísima Trinidad', 'Nuestra Señora de las Maravillas'][(y + i) % 4], cls: 'treasure_galleon', message: L.text, crew: 130, gold: L.gold, cargo: { ...L.cargo }, pace: 11 }); if (e) { e.leg = L.id; }
  }
}
/** Two ships of war that never leave her, put on the water once anybody is near enough to see them. */
export function convoy(world, ai, at) {
  for (const e of world.entities) if (e.alive && ['treasure', 'armada', 'raiders'].includes(e.special) && !e.guarded && !e.engaged && Math.hypot(e.x - at.x, e.z - at.z) < 1000) {
    e.guarded = true; const pirate = e.nation === 'Pirate', n = e.special === 'treasure' && e.leg !== 'home' ? 1 : e.laden ? 1 : 2;
    for (let i = 0; i < n; i++) { const g = ai.spawnShip({ kind: pirate ? 'pirate' : 'navy', nation: e.nation, x: e.x + (i ? 120 : -120), z: e.z - 60, goalPort: e.goalPort }); if (g) g.guards = e.id; }
  }
}
/** What anybody on this coast can tell you about the silver. */
export function plateWord(world) {
  const y = world.time.year, d = world.time.day, day = world.time.totalDays; if (world.ports.puerto_bello?.fair > day) return 'The fair is open at Puerto Bello. Silver is stacked in the street like firewood, and a room costs more than a horse. They will buy cloth and flour at any price.';
  if (chronicle(world).robbed === y) return null; if (d > 240 && !plateYear(y)) return plateYear(y + 1) ? 'They say Seville has found the money for a fleet, and that it will be out by the new year.' : null;
  const L = LEGS.find((l) => l.d > d && l.d - d < 75 && l.id !== 'out' && l.id !== 'spain' && (galleonYear(y) || !GALLEONS.has(l.id)));
  if (d < 40 && galleonYear(y)) return 'The galleons are looked for from Spain any week. The whole year\u2019s cloth is in them, so sell yours before they reach Cartagena, and not after.';
  if (!L) return !galleonYear(y) && d < 240 ? 'There are no galleons for the Main this year. Seville cannot find the money, or the masts. From Cuman\u00e1 to Puerto Bello they are wearing curtains, and nobody will ask where the cloth came from.' : null;
  return { fair: 'The galleons are at Cartagena, and go on to Puerto Bello for the fair within the month. Anybody with cloth or flour to sell should be there first.', flota: 'At Vera Cruz they are loading the flota. It will be off for Havana before the month is out.', main: 'The fair at Puerto Bello is nearly done. The galleons will be away to Havana any week, and they will not be sailing light.', home: 'The silver is all at Havana, and the captain-general wants it gone before the hurricanes. It will come out by the Florida strait, all together.' }[L.id];
}

// ---- Arrivals and interceptions ----
/** Ours to settle? Returns true if this ship's business has been dealt with. */
export function arrive(world, e) {
  if (e.founds) { const p = world.ports[e.goalPort]; if (p?.due) p.due.ship = null; found(world, p, e.founds, { sponsored: e.sponsored }); return true; }
  if (e.event) { const ev = HISTORY.find((x) => x.id === e.event); if (ev) strike(world, ev, e); return true; }
  if (e.special === 'treasure') {
    const p = world.ports[e.goalPort], day = world.time.totalDays; if (!p) return true;
    for (const [id, n] of Object.entries(e.cargo || {})) if (p.market[id]) p.market[id].stock += n;
    if (e.leg === 'fair') { p.fair = day + nightsOf(70 / 360); if (p.market.silver) p.market.silver.stock += 160; world.events?.emit?.('policy', { portId: p.id, text: 'The fair is open at Puerto Bello.' }); } else p.prosperity = Math.min(1.2, (p.prosperity ?? 0.7) + 0.05);
    return true;
  }
  return e.special === 'raiders' || e.special === 'armada';
}
/** The captain has stopped one of these. The line to tell him, or null if it was nothing of ours. */
export function forestall(world, e) {
  const c = chronicle(world), p = world.ports[e.goalPort], out = (t) => { world.log?.(t, 'politics'); return t; };
  if (e.founds) { settlersLost(world, p); world.addReputation(e.founds, -4); return out(`${p.name} will have to wait for its colony. They had brought a bell.`); }
  if (e.event) { const ev = HISTORY.find((x) => x.id === e.event); c.done[e.event] = 'stopped'; if (CROWN.has(p.owner)) world.addReputation(p.owner, 14); world.awardFame(5, `Turned back ${ev?.who || 'a fleet'}`, 'fate'); return out(`The flagship has struck and the rest have scattered. ${p.name} will never know how close it was, unless you tell them. You will probably tell them.`); }
  if (e.special === 'treasure') {
    if (['out', 'spain'].includes(e.leg)) return out('The hold is full of Rouen cloth, and half of New Spain will be wearing last year\u2019s breeches.');
    c.robbed = world.time.year; shock(world, 'silver', 1.3, 0.8); world.awardFame(8, 'Took the silver fleet', 'plate'); return out('A treasure galleon of the plate fleet. The hands have stopped cheering and are just looking at it. There will be bells rung for this, in the wrong countries.');
  }
  if (e.laden) return out('Somebody else\u2019s plunder, already sorted. That is good of them.');
  return null;
}

// ---- What may be done about it ----
/** Something this governor would give a great deal to know. */
export function warningFor(world, port) { const c = chronicle(world); return forecast(world).find((e) => e.port === port.id && c.heard[e.id] && !c.warned[e.id] && (e.kind === 'sack' || e.kind === 'take' || (e.kind === 'empty' && e.id !== 'osorio')) && stands(world, e)) || HISTORY.find((e) => e.port === port.id && c.done[e.id] === 'sailing' && c.heard[e.id] && !c.warned[e.id]) || null; }
export function warn(world, portId) {
  const p = world.ports[portId], ev = p && warningFor(world, p); if (!ev) return { ok: false, reason: 'You have nothing to tell him that he does not know.' };
  chronicle(world).warned[ev.id] = 1; p.garrison = Math.min(600, Math.round(p.garrison * 1.35) + 20); p.defense = Math.min(4, p.defense + 1); if (CROWN.has(p.owner)) { world.addReputation(p.owner, 4); serve(world, p.owner, 5, 'brought a warning'); }
  const text = 'He asks who else knows. Then he rings for his secretary, his armourer and a bottle, in that order. If they do come, he says, he will not forget who told him.'; world.log(`You warned ${p.name}.`, 'politics'); return { ok: true, text };
}
/** One thing worth knowing, for a captain who sits down in a tavern. Hearing it is what lets him act on it. */
export function tavernWord(world, port) {
  const c = chronicle(world), l = forecast(world), at = portPosition(port), far = (e) => { const p = world.ports[e.port]; if (!p) return 2500; const q = portPosition(p); return Math.hypot(q.x - at.x, q.z - at.z); };
  const e = l.sort((a, b) => (c.heard[a.id] ? 1 : 0) - (c.heard[b.id] ? 1 : 0) || far(a) - far(b))[0]; if (!e) return null; c.heard[e.id] = 1; return e.rumour;
}
/** Talk of colonies: who is signing on for where. */
export function planters(world) {
  const y = yearOf(world); for (const p of Object.values(world.ports)) {
    if (p.due?.ship) return `There is a ship on her way to ${p.name} with ${ADJECTIVE[p.due.owner] || ''} planters aboard, and not one of them has ever planted anything.`;
    const c = courseAt(p.id, y + 0.7); if (c?.stage === 'colony' && ['shore', 'camp'].includes(p.stage) && c.since > y && c.owner !== 'Spain') return `They are signing on settlers for ${p.name}, in ${{ England: 'London', France: 'Dieppe', Netherlands: 'Flushing' }[c.owner] || 'the old country'}. Seven years\u2019 work, and then ten acres of it is yours, if you are alive.`;
  } return null;
}
/** History for the street: what is coming, and what has lately been. */
export function historyNews(world, port) {
  if (!world.flags) return []; const out = [], c = chronicle(world), day = world.time.totalDays;
  for (const e of forecast(world).slice(0, 3)) out.push({ topic: 'history', weight: e.port === port.id ? 3 : 1.8, text: e.rumour });
  for (const n of c.news.slice(-3)) if (day - n.day < 14) out.push({ topic: 'history', weight: 1.8, text: n.text });
  for (const t of [plateWord(world), planters(world)]) if (t) out.push({ topic: 'history', weight: 1.6, text: t });
  if (port.sacked > day) out.push({ topic: 'history', weight: 4, text: 'They took the bell, the spoons and the notary. We have had an offer to return the notary.' });
  return out;
}

/** One night of history. */
export function historyTick(world) {
  const y = yearOf(world), c = chronicle(world);
  for (const ev of HISTORY) { if (ev.y <= c.from || ev.y > y || c.done[ev.id]) continue; const r = happen(world, ev); if (r !== 'wait') c.done[ev.id] = r; else if (y > ev.y + 1) c.done[ev.id] = 'missed'; }
  plateTick(world);
  if (c.year !== world.time.year) { c.year = world.time.year; const era = [...ERAS].sort((a, b) => a.startYear - b.startYear).filter((e) => e.startYear <= c.year).at(-1); if (era) world.politics.standings = { ...era.strength }; }
}
export { unsettled, EUROPE };
