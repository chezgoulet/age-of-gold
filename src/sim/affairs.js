// Why crowns go to war, and what a captain can do about it. Each pair of crowns
// keeps a score of injuries: seizures, raids, towns lost, insults carried home.
// The sorest quarrel is the one that breaks, and it breaks for a reason that can
// be read. A captain may feed a quarrel, or carry the paper that ends one.
import { clamp } from '../core/rng.js';
import { factionsAtWar, dated, makePeace } from './politics.js';
import { portPosition } from './geography.js';
import { TheNation, theNation, ADJECTIVE } from './nations.js';
import { serve, honourOf, nextHonour } from './honours.js';
import { failQuest } from './quests.js';

export const CROWNS = ['England', 'France', 'Spain', 'Netherlands'];
const key = (a, b) => [a, b].sort().join('|');
export const PAIRS = CROWNS.flatMap((a, i) => CROWNS.slice(i + 1).map((b) => [a, b]));
const REST = 18, BITTER = 62, UNEASY = 38; // what a quarrel settles to, and where it changes its name

/** What each pair has always had against each other, for when nobody has done anything lately. */
export const OLD = { 'England|France': 'St. Kitts, cut down the middle between them', 'England|Spain': 'whether anybody but Spain may settle here at all', 'England|Netherlands': 'whose ships may carry the sugar', 'France|Spain': 'the western half of Hispaniola', 'France|Netherlands': 'who sells to the French islands', 'Netherlands|Spain': 'the salt pans, and a very long rebellion' };
/** The book of injuries. A save from before there was one opens it at today's page. */
const book = (world) => { const p = world.politics; if (!p.quarrels) { p.quarrels = {}; for (const [a, b] of PAIRS) p.quarrels[key(a, b)] = { sore: factionsAtWar(world, a, b) ? 70 : a === 'Spain' || b === 'Spain' ? 30 : REST, cause: null }; } return p.quarrels; };
export const quarrel = (world, a, b) => book(world)[key(a, b)] || null;
export const mood = (world, a, b) => { if (factionsAtWar(world, a, b)) return 'war'; const s = quarrel(world, a, b)?.sore ?? 0; return s >= BITTER ? 'bitter' : s >= UNEASY ? 'uneasy' : 'quiet'; };

/** One crown has something new to hold against another. `cause` finishes the sentence "at war over ...". */
export function grieve(world, a, b, amount, cause = null, mine = false) {
  if (!CROWNS.includes(a) || !CROWNS.includes(b) || a === b) return null;
  const q = quarrel(world, a, b), was = mood(world, a, b); q.sore = clamp(q.sore + amount, 0, 100); if (cause) q.cause = { text: cause, year: world.time.year, mine };
  if (was !== 'war' && was !== 'bitter' && mood(world, a, b) === 'bitter') { const t = `${TheNation(a)} and ${theNation(b)} are a word away from war${overWhat(world, a, b)}.`; world.log(t, 'politics'); world.events.emit('worldEvent', { text: t, kind: 'quarrel' }); }
  return q;
}
export const overWhat = (world, a, b) => { return `, over ${quarrel(world, a, b)?.cause?.text || OLD[key(a, b)]}`; };

const INCIDENTS = [
  [14, (a, b, t) => `the seizure of ${ADJECTIVE[a]} traders at ${t}`, 'b'], [12, (a, b, t) => `${ADJECTIVE[a]} woodcutters burned out near ${t}`, 'b'], [16, (a, b, t) => `insults to the ${ADJECTIVE[a]} flag at ${t}`, 'b'],
  [10, (a, b, t) => `fishing boats taken off ${t}`, 'b'], [18, (a, b, t) => `${ADJECTIVE[a]} sailors hanged at ${t}`, 'b'], [12, (a, b, t) => `goods run ashore at ${t} by night`, 'a'],
];
/** Every so often something happens that somebody will not forget. Returns its text. */
export function incident(world) {
  const rng = world.rng, [a, b] = rng.pick(PAIRS.filter(([x, y]) => !factionsAtWar(world, x, y))) || []; if (!a) return null;
  const [x, y] = rng.next() < 0.5 ? [a, b] : [b, a], [sore, tell, whose] = rng.pick(INCIDENTS), towns = Object.values(world.ports).filter((p) => p.isPort && p.owner === (whose === 'b' ? y : x)), town = towns.length && rng.pick(towns); if (!town) return null;
  const text = tell(x, y, town.name); grieve(world, x, y, sore, text); (world.politics.incidents ||= []).unshift({ a: x, b: y, text, year: world.time.year }); world.politics.incidents.length = Math.min(8, world.politics.incidents.length); return text;
}
/** Which quarrel breaks next: the sorest is much the likeliest. */
export function nextWar(world) {
  const l = PAIRS.filter(([a, b]) => !factionsAtWar(world, a, b)).map((p) => [p, quarrel(world, ...p).sore ** 2 + 60]), all = l.reduce((s, [, w]) => s + w, 0); let r = world.rng.next() * all; for (const [p, w] of l) if ((r -= w) <= 0) return world.rng.next() < 0.5 ? p : [p[1], p[0]]; return l[0]?.[0] || null;
}
/** How near the peace is to breaking, against an ordinary year: about 0.5 when all is quiet, and 2 or more when it is not. */
export const heat = (world) => 0.35 + Math.max(0, ...PAIRS.filter(([a, b]) => !factionsAtWar(world, a, b)).map((p) => quarrel(world, ...p).sore)) / 50;
/** Injuries fade when nobody adds to them, a night at a time. */
export function affairsTick(world, nights) {
  for (const [a, b] of PAIRS) { const q = quarrel(world, a, b), to = factionsAtWar(world, a, b) ? 70 : a === 'Spain' || b === 'Spain' ? 30 : REST; q.sore += (to - q.sore) * (1 - Math.exp(-nights * 0.028)); if (q.cause && world.time.year - q.cause.year > 6) q.cause = null; }
  if (world.rng.next() < 0.11 * nights) incident(world);
}

// ---- Making peace ----
/** What it costs to be trusted with the paper. A war the histories know about is harder to stop. */
export const envoyTerms = (world, a, b) => (dated(world, a, b) ? { gold: 5000, rep: 40 } : { gold: 2500, rep: 20 });
/** The town to carry it to: the enemy's nearest that has a governor in it. */
export function envoyPort(world, port, foe) { const at = portPosition(port), d = (p) => { const q = portPosition(p); return Math.hypot(q.x - at.x, q.z - at.z); }; return Object.values(world.ports).filter((p) => p.isPort && p.owner === foe).sort((x, y) => d(x) - d(y))[0] || null; }
export const enemiesOf = (world, nation) => CROWNS.filter((c) => c !== nation && factionsAtWar(world, nation, c));
/** Take an envoy aboard. Her harbour will let you in under his flag, whatever she thinks of you. */
export function carryEnvoy(world, port, foe) {
  const a = port?.owner; if (!CROWNS.includes(a) || !factionsAtWar(world, a, foe)) return { ok: false, reason: 'There is no war here to end.' };
  const t = envoyTerms(world, a, foe), to = envoyPort(world, port, foe); if (!to) return { ok: false, reason: `${TheNation(foe)} has nobody out here to sign it.` };
  if (world.reputation(a) < t.rep) return { ok: false, reason: `${TheNation(a)} does not trust you enough for that.` }; if (world.player.gold < t.gold) return { ok: false, reason: 'Peace needs presents, and presents need money.' };
  if (world.quests.active.some((q) => q.envoy)) return { ok: false, reason: 'You already have one envoy aboard, and he eats enough.' }; if (world.quests.active.length >= 6) return { ok: false, reason: 'You already carry six commissions' };
  world.player.gold -= t.gold;
  const q = { id: `q_envoy_${Math.round(world.time.totalDays * 100)}`, template: 'envoy', type: 'delivery', envoy: { from: a, to: foe }, title: 'The Envoy', brief: `A tired gentleman with a sealed box wants to be at ${to.name} before anybody else is killed.`, objective: `Carry the envoy to ${to.name}`, reward: { gold: Math.round(t.gold * 1.4), fame: 0, item: null }, origin: port.id, dest: to.id, risk: 3, status: 'active', acceptedDay: world.time.totalDays, deadlineDays: 40, deadlineDay: world.time.totalDays + 40, progress: 0, turnInPort: to.id };
  world.quests.active.push(q); const text = `The envoy comes aboard with a sealed box and eleven trunks. Land him at ${to.name}, and ${theNation(a)} and ${theNation(foe)} will be at peace. His flag will get you into the harbour.`; world.log(text, 'politics'); return { ok: true, text, quest: q };
}
/** Is there a flag of truce at the masthead that this crown must respect? */
export const underTruce = (world, nation) => !!world.quests?.active?.some((q) => q.envoy && q.envoy.to === nation);
/** Her ship has been taken from under the flag of truce. The errand is over, and so is a good deal of trust. */
export function breakTruce(world, nation) {
  const q = world.quests?.active?.find((e) => e.envoy?.to === nation); if (!q) return null; failQuest(world, q.id, 'You fired on her under a flag of truce.');
  world.addReputation(q.envoy.from, -12); grieve(world, q.envoy.from, nation, 10, 'a broken flag of truce', true); return 'You fired on her under a flag of truce. The envoy asks to be put ashore, anywhere at all.';
}
/** The envoy is ashore, and the paper is signed. */
export function envoyLanded(world, q) {
  const { from: a, to: b } = q.envoy, port = world.ports[q.dest]; if (!factionsAtWar(world, a, b)) return `The war was over before you got here. The envoy unpacks anyway.`;
  const text = `${TheNation(a)} and ${theNation(b)} make peace at ${port?.name}. The paper came out of your boat.`; makePeace(world, a, b, { text }); for (const n of [a, b]) { world.addReputation(n, 14); serve(world, n, 12, 'made a peace'); } world.awardFame(6, `Made peace between ${theNation(a)} and ${theNation(b)}`, 'peace'); return text;
}

// ---- What is going on ----
/** Everything a captain might act on, best first. */
export function chances(world) {
  const out = [], add = (rank, text, port = null) => out.push({ rank, text, port: port?.id || null }), letter = world.flags.letterOfMarque;
  for (const [a, b] of PAIRS) { const m = mood(world, a, b); if (m === 'bitter') add(4, `${TheNation(a)} and ${theNation(b)} are close to war. One more seizure would do it, and so would a sealed paper from a council.`); }
  for (const [a, b] of world.politics.wars) {
    if (letter !== a && letter !== b) add(3, `${TheNation(a)} and ${theNation(b)} are at war. Either will sign a letter of marque, and pay for the other\u2019s ships.`);
    const n = [a, b].find((x) => world.reputation(x) >= envoyTerms(world, a, b).rep); if (n) add(5, `A governor of ${theNation(n)} would trust you with an envoy, and this war could be ended.`);
  }
  for (const p of Object.values(world.ports)) if (p.blockade) add(6, `${TheNation(p.blockade)} blockades ${p.name}. Prices are climbing inside. Drive off the squadron and ${theNation(p.owner)} pays 1,500 gold.`, p);
  for (const e of world.entities) { if (!e.alive || !e.special) continue; const to = world.ports[e.goalPort]; if (!to) continue; const t = { war_declaration: e.foe && `A dispatch ship is carrying a war to ${to.name}. Stop her, and it never comes.`, troops: `Troops of ${theNation(e.nation)} are bound for ${to.name}. Her walls will be stronger when they land.`, governor: `A new governor is on his way to ${to.name}, with his silver.`, pirate: `Raiders are making for ${to.name}. The town would pay to know it.`, immigrant: `Settlers are bound for ${to.name}. It will be a richer town for them.` }[e.special]; if (t) add(e.special === 'war_declaration' ? 7 : e.special === 'pirate' ? 5 : 2, t, to); }
  return out.sort((a, b) => b.rank - a.rank).slice(0, 7);
}
export function crownsReport(world) {
  return CROWNS.map((nation) => { const towns = Object.values(world.ports).filter((p) => p.isPort && p.owner === nation); return { nation, towns: towns.length, rich: towns.filter((p) => p.wealth >= 3).length, strength: Math.round((world.politics.standings?.[nation] || 3) * 10) / 10, rep: Math.round(world.reputation(nation)), wars: enemiesOf(world, nation), honour: honourOf(world, nation), next: nextHonour(world, nation), shunned: world.shunned(nation) }; });
}
