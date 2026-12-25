// The ship's company as people: who commands a prize and what comes of it, who
// stands at which post, who is for hire in which tavern, and how a crew comes
// to mutiny, one grievance at a time, with every chance to stop it.
import { clamp, hashString, RNG } from '../core/rng.js';
import { CREW } from './config.js';
import { SHIP_BY_ID, GOODS } from './content.js';
import { TRADES, GIVEN, FAMILY, musterHands, buryHands } from './hands.js';
import { SPECIALISTS, SPECIALIST_BY_ID, adjustMorale, sharePlunder, shareDue, storesDays } from './crew.js';

const day = (w) => w.time.totalDays;
const first = (n) => String(n).split(' ')[0];

// ------------------------------------------------------------ one company, whatever the ship
const OURS = ['hands', 'specialists', 'goldCache', 'plunder', 'unshared', 'owed', 'fallen', 'posts', 'trouble', 'powder', 'shot'];
/** Everybody and everything that belongs to the captain rather than the hull goes with the flag. */
export function carryCompany(from, to, { crew = true } = {}) {
  if (!from || !to || from === to) return; const own = to.hands || [], ownCrew = to.crew || 0;
  for (const k of OURS) { if (from[k] === undefined) continue; to[k] = from[k]; delete from[k]; }
  from.specialists = {}; to.hands = [...(to.hands || []), ...own].slice(0, 24); if (to.master) { to.hands.push(to.master); delete to.master; } delete to.order; delete to.voyage;
  if (crew) {
    const all = (from.crew || 0) + ownCrew, keep = Math.min(prizeCrew(from.classId), Math.max(0, all - 4)); to.crew = Math.min(to.crewMax || all, all - keep); from.crew = all - to.crew;
    to.morale = from.morale ?? 60; to.food = (to.food || 0) + (from.food || 0) * 0.8; from.food = (from.food || 0) * 0.2; to.fatigue = from.fatigue || 0; to.wounded = (to.wounded || 0) + (from.wounded || 0); from.wounded = 0;
  }
  from.hands = []; const next = bestMaster(to); if (from.crew > 0 && next && !from.master) appoint(to, from, next.name);
}

// ------------------------------------------------------------ prizes and their masters
/** The fewest who can sail her at all. */
export const prizeCrew = (classId) => clamp(Math.round((SHIP_BY_ID.get(classId)?.maxCrew || 20) * 0.12), 3, 24);
export const inCompany = (world) => (world.fleet || []).filter((p) => !p.order || p.order === 'company');
export const bestMaster = (ship) => [...(ship?.hands || [])].sort((a, b) => b.skill * 14 + b.loyalty - a.skill * 14 - a.loyalty)[0] || null;
export function appoint(ship, prize, name) {
  const h = (ship.hands || []).find((x) => x.name === name); if (!h) return false;
  if (prize.master) ship.hands.push(prize.master); ship.hands = ship.hands.filter((x) => x !== h); for (const k in ship.posts || {}) if (ship.posts[k] === h.name) delete ship.posts[k]; prize.master = h; return true;
}
/** Send so many over to her, or bring them back. */
export function sendHands(world, prize, n) {
  const s = world.ship; n = Math.round(n); if (n > 0) n = Math.min(n, s.crew - 4, (prize.crewMax || 20) - prize.crew); else n = -Math.min(-n, prize.crew, (s.crewMax || 20) - s.crew); if (!n) return 0;
  s.crew -= n; prize.crew += n; prize.sent = Math.max(0, (prize.sent || 0) + n); return n;
}
/** Can she go anywhere without you? */
export const handled = (p) => !!p.master && p.crew >= prizeCrew(p.classId);

export const CRUISE = 10;
/** How a cruise on her own is likely to go, 0 to 1. The player is shown this in words. */
export function cruiseOdds(p) {
  const c = SHIP_BY_ID.get(p.classId) || {}; if (!handled(p)) return 0;
  return clamp(0.12 + Math.min(1, (c.maxGuns || 4) / 40) * 0.24 + Math.min(1, p.crew / Math.max(1, p.crewMax * 0.7)) * 0.3 + p.master.skill * 0.05 + p.hull / Math.max(1, p.hullMax) * 0.16, 0.05, 0.92);
}
export const oddsWord = (o) => (o <= 0 ? 'She has nobody to sail her' : o < 0.4 ? 'I would not send her' : o < 0.56 ? 'She might do something' : o < 0.72 ? 'A fair chance of something' : 'She will come back rich');
/** What a doubtful master may do with a ship and no captain in sight. */
export const strayRisk = (h) => (!h ? 0 : h.loyalty < 30 ? 0.45 : h.loyalty < 45 ? 0.16 : h.loyalty < 60 ? 0.03 : 0);
export function sendCruising(world, prize) {
  if (!handled(prize)) return { ok: false, reason: `She needs a master and ${prizeCrew(prize.classId)} hands` }; if (prize.hull < prize.hullMax * 0.3) return { ok: false, reason: 'She would not last a week' };
  prize.order = 'cruise'; prize.voyage = { left: day(world), due: day(world) + CRUISE }; prize.x = NaN; world.log(`${prize.name} parts company to cruise, ${prize.master.name} commanding.`, 'navy'); return { ok: true, due: CRUISE };
}
const LETTERS = {
  good: ['Took a {prey} off {place} without firing twice. Her master wept, so we left him his hat.', 'Three days of nothing, then two {prey}s together off {place}. We could only catch the slow one.', 'Lay behind {place} with the topmasts struck, and they sailed right up to us and asked the way.', 'We flew their own flag at them off {place}. I am a little ashamed, and a good deal richer.'],
  thin: ['Weed, gulls, and one fisherman, who sold us his catch at a wicked price. Off {place}, mostly.', 'Chased a {prey} past {place} for two days and she was faster. The hands blame the paint.'],
  bad: ['A guardship came round the point at {place}. We got away. Not all of us did.', 'The {prey} had thirty guns behind painted cloth. I will not be taken in by paint again.'],
};
/** Settle a voyage that has run its time. */
export function homecoming(world, p, rng = world.rng) {
  const c = SHIP_BY_ID.get(p.classId) || {}, odds = cruiseOdds(p), h = p.master, roll = rng.next(), places = Object.values(world.ports).filter((q) => q.type === 'port'), place = rng.pick(places).name, prey = rng.pick(['sloop', 'brig', 'fluyt', 'barque']);
  p.order = 'company'; p.voyage = null; p.x = NaN; const tell = (kind) => rng.pick(LETTERS[kind]).replace('{place}', place).replace('{prey}', prey);
  if (rng.next() < strayRisk(h)) { world.fleet = world.fleet.filter((q) => q !== p); return { kind: 'strayed', ship: p, text: `${p.name} did not come back. A fisherman says ${h.name} is calling himself Captain now, and has painted out your name.` }; }
  if (roll < odds) {
    const gold = Math.round((260 + (c.maxGuns || 4) * 34) * (0.6 + rng.next() * 0.9) * (0.7 + h.skill * 0.12)), share = Math.round(gold * 0.6), good = rng.pick(GOODS.filter((g) => g.id !== 'food' && g.id !== 'cannons')), tons = 2 + Math.floor(rng.next() * 7), room = (c.cargo || 20);
    world.player.gold += share; world.player.stats.goldEarned += share; (p.cargo ||= {})[good.id] = Math.min(room, (p.cargo[good.id] || 0) + tons); h.loyalty = clamp(h.loyalty + 9, 0, 100); if (h.skill < 5 && rng.next() < 0.5) h.skill++; p.hull = Math.max(1, p.hull - p.hullMax * 0.08 * rng.next());
    return { kind: 'good', ship: p, gold: share, good: good.id, tons, text: `\u201C${tell('good')}\u201D ${share} gold is yours after shares, and ${tons} tons of ${good.name.toLowerCase()} lie in her hold.` };
  }
  if (roll < odds + (1 - odds) * 0.5) { h.loyalty = clamp(h.loyalty - 2, 0, 100); return { kind: 'thin', ship: p, text: `\u201C${tell('thin')}\u201D` }; }
  const dead = Math.max(1, Math.round(p.crew * (0.12 + rng.next() * 0.25))); p.crew = Math.max(0, p.crew - dead); p.hull -= p.hullMax * (0.2 + rng.next() * 0.45); h.loyalty = clamp(h.loyalty - 6, 0, 100);
  if (p.hull <= 0) { world.fleet = world.fleet.filter((q) => q !== p); const saved = Math.min(Math.round(p.crew * 0.5), Math.max(0, world.ship.crewMax - world.ship.crew)); world.ship.crew += saved; (world.ship.fallen ||= []).push(h); adjustMorale(world, -5); return { kind: 'lost', ship: p, text: `${p.name} is lost off ${place}. ${saved ? `${saved} of her people are picked up` : 'Nobody is picked up'}. ${h.name} was last seen at the tiller.` }; }
  return { kind: 'bad', ship: p, dead, text: `\u201C${tell('bad')}\u201D ${dead} dead, and she is badly knocked about.` };
}
/** Nights pass for the rest of the fleet: they eat, they are paid, and some of them come home. */
export function fleetTick(world, days = 1, span = 1) {
  const out = [], s = world.ship; if (!s) return out;
  for (const p of [...(world.fleet || [])]) {
    if (p.order === 'cruise') { if (p.voyage && day(world) >= p.voyage.due) { const r = homecoming(world, p); world.log(r.text, 'navy'); world.events.emit('homecoming', r); out.push(r); } continue; }
    const eat = (p.crew || 0) * CREW.foodPerCrewPerDay * days * span; if ((p.food || 0) >= eat) p.food -= eat; else { s.food = Math.max(0, (s.food || 0) - (eat - (p.food || 0))); p.food = 0; } // from her own casks, then from yours
    if (p.master && p.hull < p.hullMax * 0.75) p.hull = Math.min(p.hullMax * 0.75, p.hull + p.hullMax * 0.012 * p.master.skill * days);
  }
  return out;
}
export const fleetWages = (world) => Math.round((world.fleet || []).reduce((n, p) => n + (p.order === 'cruise' ? 0 : (p.crew || 0) * CREW.wagesPerCrewPerMonth), 0)); // a cruiser pays herself

// ------------------------------------------------------------ posts
export const POSTS = {
  helm: { name: 'At the helm', trade: 'Helmsman', desc: 'She answers quicker' }, guns: { name: 'Captain of the guns', trade: 'Gunner', desc: 'Faster and straighter broadsides' },
  tops: { name: 'Captain of the tops', trade: 'Topman', desc: 'More way on her, and sail handled smartly' }, boarders: { name: 'Leads the boarders', trade: 'Fighter', desc: 'First over the rail, and the first shot at' },
};
export function setPost(ship, post, name) { const P = (ship.posts ||= {}); for (const k in P) if (P[k] === name) delete P[k]; if (name) P[post] = name; else delete P[post]; }
/** The right hand at a post is worth three of the same hand in the crowd, and the wrong one something still. */
export function postEffects(ship) {
  const out = {}; for (const [k, name] of Object.entries(ship?.posts || {})) { const h = (ship.hands || []).find((x) => x.name === name), P = POSTS[k]; if (!h || !P || h.loyalty < 25) continue; const right = h.trade === P.trade ? 2 : 0.7; for (const [e, v] of Object.entries(TRADES[P.trade])) out[e] = (out[e] || 0) + v * h.skill * right; }
  return out;
}

// ------------------------------------------------------------ specialists for hire
const QUIRK = {
  cooper: ['speaks only to barrels', 'was wrecked twice, and floated both times', 'will not be hurried'], cook: ['has one leg and two recipes', 'salts everything, including the coffee', 'was dismissed from an archbishop\u2019s kitchen'],
  surgeon: ['is sober until noon', 'keeps other people\u2019s teeth', 'trained in Leiden, and mentions it'], gunner: ['is deaf in the left ear', 'names the guns after queens', 'has all his fingers, which is a good sign'],
  navigator: ['trusts the stars, and not the owner of the chart', 'has never once said \u201Cprobably\u201D', 'gets seasick, and is ashamed of it'], carpenter: ['sleeps with an adze', 'apologises to the timber', 'built half the ships in this harbour'],
  quartermaster: ['can count a purse by its sound', 'was a tax farmer, and is sorry', 'has never paid full price for a drink'], musician: ['knows four tunes and is learning a fifth', 'plays best in a gale', 'was asked to leave Havana'],
};
export const GRADES = { green: { k: 0.6, price: 0.55, name: 'Learning the trade' }, able: { k: 1, price: 1, name: 'Knows the trade' }, master: { k: 1.4, price: 2.1, name: 'A master of it' } };
/** Who is sitting in this tavern looking for a berth. They change every few weeks. */
export function forHire(world, portId) {
  const port = world.ports[portId]; if (!port) return []; const t = Math.floor(day(world) / 12), r = new RNG(`${world.seed}:${portId}:${t}`, 'berth'), left = [...SPECIALISTS], n = clamp(2 + Math.round((port.wealth || 1) * 0.6), 2, 5), out = [];
  while (out.length < n && left.length) { const s = left.splice(r.int(0, left.length - 1), 1)[0], u = r.next(), grade = u < 0.34 ? 'green' : u < 0.8 ? 'able' : 'master', G = GRADES[grade]; out.push({ id: s.id, trade: s.name, name: `${r.pick(GIVEN)} ${r.pick(FAMILY)}`, grade, k: G.k, price: Math.round(s.hire * G.price / 10) * 10, wage: Math.round(s.wage * G.price), quirk: r.pick(QUIRK[s.id]), desc: s.desc }); }
  return out.filter((c) => !(world.flags.hired || []).includes(c.name));
}
export function signOn(world, portId, id) {
  const c = forHire(world, portId).find((x) => x.id === id), s = world.ship; if (!c) return { ok: false, reason: 'Nobody of that trade is here this month' }; const old = s.specialists[id];
  if (old && (old.k ?? 1) >= c.k) return { ok: false, reason: `${old.name} is as good, and already aboard` }; if (world.player.gold < c.price) return { ok: false, reason: `Need ${c.price} gold` };
  world.player.gold -= c.price; s.specialists[id] = { name: c.name, k: c.k, wage: c.wage, quirk: c.quirk, hiredDay: day(world) }; (world.flags.hired ||= []).push(c.name); if (world.flags.hired.length > 40) world.flags.hired.shift();
  world.log(`${c.name} signs on as ${c.trade.toLowerCase()}${old ? `, and ${old.name} goes ashore` : ''}. ${c.name.split(' ')[0]} ${c.quirk}.`, 'crew'); world.events.emit('specialist', { id }); return { ok: true, who: c, replaced: old || null };
}

// ------------------------------------------------------------ how it comes to mutiny
/** What they have to complain of, the worst first. */
export function grievances(world) {
  const s = world.ship, m = world.modifiers || {}, out = []; if (!s) return out; const stores = storesDays(s, m);
  if (s.owed > 0) out.push({ id: 'unpaid', weight: 30 + s.owed * 14 }); if (stores < 12) out.push({ id: 'hungry', weight: 60 - stores }); if (shareDue(s) > 60 && s.unshared > 14) out.push({ id: 'unshared', weight: 20 + s.unshared * 0.6 });
  if ((s.fatigue || 0) > 60) out.push({ id: 'weary', weight: s.fatigue * 0.5 }); if ((s.mourned || 0) > 0.25) out.push({ id: 'bled', weight: s.mourned * 70 });
  return out.sort((a, b) => b.weight - a.weight);
}
export const COMPLAINT = {
  unpaid: { say: 'It is the wages, Captain. {n} in the forecastle have families, or say they have. We signed for so much a month, and it is not so much. It is nothing.', mend: 'Pay what is owing', promise: 'You will be paid within the week' },
  hungry: { say: 'It is the bread. There is very little of it, and what there is has other tenants. Nobody hauls well on a story about dinner.', mend: 'Open my own stores to them', promise: 'We will be victualled within the week' },
  unshared: { say: 'It is the plunder. We all saw it come over the side. We have all been thinking about it since, and some of us have started counting.', mend: 'Share it out now', promise: 'There will be a sharing within the week' },
  weary: { say: 'They are tired, Captain. Ned fell asleep standing up, and nobody noticed until he had been at the wheel an hour.', mend: 'Double rum, and a day at easy sail', promise: 'They will have leave ashore within the week' },
  bled: { say: 'It is the dead. There are too many empty hammocks, and we keep hanging them up at night out of habit. They want to know what it was for.', mend: 'Read the names, and send money to their people', promise: 'We will keep out of fights for a week' },
  none: { say: 'It is nothing in particular, Captain. That is the trouble with it. It is everything, a little at a time.', mend: 'A round of rum and a hearing for every man', promise: 'It will be better within the week' },
};
const fixed = { unpaid: (s) => !(s.owed > 0), hungry: (s, w) => storesDays(s, w.modifiers || {}) >= 20, unshared: (s) => shareDue(s) <= 60, weary: (s) => (s.fatigue || 0) < 45, bled: (s) => (s.mourned || 0) < 0.12, none: (s) => s.morale > 44 };
export const mendCost = (world, id) => { const s = world.ship; return { unpaid: Math.round(s.crew * CREW.wagesPerCrewPerMonth * Math.max(1, s.owed || 1)), hungry: 40 + s.crew * 3, unshared: shareDue(s), weary: 30 + s.crew * 2, bled: 80 + s.crew * 2, none: 40 + s.crew * 3 }[id] || 100; };
const lift = (ship, n, who = () => true) => { for (const h of ship.hands || []) if (who(h)) h.loyalty = clamp(h.loyalty + n, 0, 100); };

/** One night's worth of muttering. Returns what has come to a head, if anything has. */
export function troubleTick(world, days = 1) {
  const s = world.ship; if (!s) return null; s.mourned = Math.max(0, (s.mourned || 0) - 0.012 * days); musterHands(s, world.rng); const T = (s.trouble ||= { stage: 0, quiet: 0 });
  if (T.promise && day(world) >= T.promise.by) {
    const P = T.promise, ok = fixed[P.id]?.(s, world); T.promise = null; if (ok) { lift(s, 10); adjustMorale(world, 8, 'You said within the week, and it was within the week. That is remembered.'); T.stage = 0; T.quiet = day(world) + 8; return { type: 'kept', id: P.id }; }
    lift(s, -14); adjustMorale(world, -12, 'The week is out, and nothing has come of what you promised.'); T.quiet = 0; T.stage = Math.max(T.stage, 1); return { type: 'broken', id: P.id };
  }
  if (day(world) < (T.quiet || 0) || T.promise) return null;
  if (s.morale > 52 && T.stage) { T.stage = 0; T.ring = null; return null; }
  if ((s.goldCache || 0) >= s.crew * CREW.cacheGoldPerCrew) return null; // nobody burns a bank he has a share in
  const g = grievances(world), k = clamp(1 + (world.modifiers?.mutiny || 0), 0, 1) * (world.difficultyData?.mutiny ?? 1); if (k <= 0) return null;
  if (T.stage === 0 && s.morale < 46 && s.crew >= 8 && s.hands.length >= 2) { T.stage = 1; T.quiet = day(world) + 5; const h = [...s.hands].sort((a, b) => b.loyalty - a.loyalty)[0]; return { type: 'deputation', id: g[0]?.id || 'none', who: h.name }; }
  if (T.stage === 1 && s.morale < 34 && s.hands.length >= 4) { const ring = robin(world); T.stage = 2; T.quiet = day(world) + 5; T.ring = ring; return { type: 'robin', ring }; }
  if ((T.stage >= 2 || s.hands.length < 4) && s.morale < CREW.mutinyThreshold + 4 && world.rng.next() < (0.18 + (1 - s.morale / 24) * 0.4) * days * k) { T.stage = 3; T.quiet = day(world) + 4; world.events.emit('mutiny', { ship: s }); return { type: 'mutiny' }; }
  return null;
}
export function answer(world, id, how) {
  const s = world.ship, T = (s.trouble ||= { stage: 1 });
  if (how === 'mend') {
    const cost = mendCost(world, id); if (world.player.gold < cost) return { ok: false, reason: `Need ${cost} gold` };
    if (id === 'unshared') sharePlunder(world); else world.player.gold -= cost; if (id === 'unpaid') s.owed = 0; if (id === 'hungry') s.food = (s.food || 0) + s.crew * 0.12; if (id === 'weary') s.fatigue = Math.max(0, (s.fatigue || 0) - 45); if (id === 'bled') s.mourned = 0;
    lift(s, 12); adjustMorale(world, 18, 'You heard them out, and did something about it the same day.'); T.stage = 0; T.ring = null; T.quiet = day(world) + 12; return { ok: true, text: 'They go forward again, and after a while somebody laughs.' };
  }
  if (how === 'promise') { T.promise = { id, by: day(world) + 7 }; adjustMorale(world, 6, 'You gave your word, and they took it.'); return { ok: true, text: 'Your word is taken. It will be counted in days.' }; }
  lift(s, -8); adjustMorale(world, -7, 'You sent the deputation forward with nothing.'); return { ok: true, text: 'They touch their hats and go, and nobody says anything at all.' };
}

const TONGUE = { 'Saint-Malo': 'French', 'La Rochelle': 'French', Tortuga: 'French', Seville: 'Spanish', 'C\u00e1diz': 'Spanish', Campeche: 'Spanish', 'the Mosquito Coast': 'Spanish', Bristol: 'English', Plymouth: 'English', Cork: 'English', Cardiff: 'English', 'Port Royale': 'English' };
const INK = { Gunner: 'There is powder in the creases of the paper.', Topman: 'It was folded small enough to go aloft in a cap, and it smells of tar.', Fighter: 'The pen went through in two places. That is a hand used to something heavier.', Helmsman: 'It was written by the light of the binnacle: there is lamp oil on it, and the lines run true north.', Loblolly: 'The ink is thin and brown. It came out of the surgeon\u2019s chest.', Fiddler: 'The lines scan. Somebody could not help it.' };
const WORK = ['at the pumps', 'mending the foresail', 'in the sick berth', 'out on the main yard'];
/** What the paper and the galley can tell you. Every clue is true; no single one is enough if it can be helped, and all of them fit one name only. */
export function robinClues(lead, names, rng) {
  const about = [{ text: INK[lead.trade], fits: (h) => h.trade === lead.trade }, { text: TONGUE[lead.from] ? `It is spelled the way the ${TONGUE[lead.from]} spell, which is to say with confidence.` : 'Whoever wrote it learned letters somewhere that is neither England, France nor Spain.', fits: (h) => TONGUE[h.from] === TONGUE[lead.from] }, lead.skill >= 3 ? { text: 'It is an old hand\u2019s work. No youngster knows the articles by number.', fits: (h) => h.skill >= 3 } : { text: 'Whoever wrote it has not been long at the trade. They call the capstan \u201Cthat winding thing\u201D.', fits: (h) => h.skill < 3 }];
  const out = []; let left = names; const use = (c) => { out.push(c.text); left = left.filter(c.fits); };
  const alibi = () => { const free = left.filter((h) => h !== lead).slice(0, 2), where = WORK[out.length % WORK.length]; use({ text: `${free.map((h) => h.name).join(' and ')} ${free.length > 1 ? 'were both' : 'was'} ${where} when it was nailed up.`, fits: (h) => !free.includes(h) }); };
  about.sort(() => rng.next() - 0.5);
  for (let i = 0; i < 2; i++) { for (const c of about) { const n = left.filter(c.fits).length; if (left.length > 1 && n < left.length && (n > 1 || out.length)) use(c); } if (!out.length) alibi(); }
  while (left.length > 1) alibi();
  return out;
}
/** A paper signed in a ring, so that no name comes first. */
export function robin(world) {
  const s = world.ship, r = world.rng, hands = [...s.hands].sort((a, b) => a.loyalty - b.loyalty), n = clamp(hands.filter((h) => h.loyalty < 50).length, 4, 6), names = hands.slice(0, n), lead = names[Math.floor(r.next() * Math.min(3, names.length))];
  return { names: names.map((h) => h.name).sort(() => r.next() - 0.5), lead: lead.name, clues: robinClues(lead, names, r) };
}
/** Name the one who began it. Being wrong is worse than doing nothing. */
export function accuse(world, name, how = 'talk') {
  const s = world.ship, T = s.trouble || {}, R = T.ring; if (!R) return { ok: false }; const right = name === R.lead, h = s.hands.find((x) => x.name === name); T.ring = null; T.quiet = day(world) + 6;
  if (!right) { if (h) h.loyalty = clamp(h.loyalty - 30, 0, 100); lift(s, -8); adjustMorale(world, -10, `You named ${name} for the round robin, and it was not ${name}.`); return { ok: true, right, text: `${first(name)} stares at you. \u201CI only signed it, Captain. I was the last.\u201D By the evening everybody knows who you thought it was.` }; }
  if (how === 'talk') { h.loyalty = Math.max(h.loyalty, 62); lift(s, 8); adjustMorale(world, 16, `You spoke to ${name} alone, and the paper went into the galley fire.`); T.stage = 0; T.quiet = day(world) + 14; return { ok: true, right, text: `It takes an hour and most of a bottle. ${first(name)} wanted to be asked, more than anything. The paper goes into the galley fire.` }; }
  s.hands = s.hands.filter((x) => x !== h); s.crew = Math.max(1, s.crew - 1); lift(s, -3); adjustMorale(world, 5, `${name} was put over the side in a boat with a week\u2019s bread.`); T.stage = 1; T.quiet = day(world) + 10; return { ok: true, right, text: `${name} goes over the side into a boat with a week\u2019s bread. Nobody cheers. Nobody else writes anything, either.` };
}

/** The night itself: who stands on which side of the mainmast. */
export class Rising {
  constructor(world) {
    this.world = world; const s = world.ship, hands = musterHands(s, world.rng); this.lead = [...hands].sort((a, b) => a.loyalty - b.loyalty)[0] || { name: 'Somebody', trade: 'Topman', trait: 'has had enough', loyalty: 0 }; this.words = 2; this.said = []; this.log = [];
    this.sides = hands.filter((h) => h !== this.lead).map((h) => ({ h, with: h.loyalty >= 52, wavers: h.loyalty >= 10 && h.loyalty < 52 })); this.pick = [...this.sides].filter((x) => x.wavers).sort((a, b) => b.h.loyalty - a.h.loyalty).slice(0, 4);
  }
  /** Of the whole company, how much is yours. */
  get share() { const n = this.sides.length || 1, m = clamp((this.world.ship.morale || 0) / 100, 0, 1); return clamp(this.sides.filter((x) => x.with).length / n * 0.8 + m * 0.3 + (this.world.modifiers?.charm || 0) * 0.1, 0, 1); }
  /** What would move each waverer: something true about them. Of three things to say, one fits. */
  appeals(name) {
    const x = this.sides.find((q) => q.h.name === name); if (!x) return []; const h = x.h, others = this.sides.filter((q) => q !== x).map((q) => q.h), lie = (k) => others.map((o) => o[k]).find((v) => v !== h[k]) || (k === 'from' ? 'Bristol' : 'Topman');
    const trade = { Gunner: 'Who taught this ship to shoot straight?', Topman: 'Who went out on the yard when nobody else would?', Fighter: 'Who was first over the rail, beside me?', Helmsman: 'Who held her head up all that night?', Loblolly: 'How many of these are alive because of you?', Fiddler: 'Who will play for them when I am gone?' };
    const o = [{ text: `\u201C${trade[h.trade]}\u201D`, right: true }, { text: `\u201C${trade[lie('trade')]}\u201D`, right: false }, { text: '\u201CGet below, or hang with the rest.\u201D', right: false }], k = hashString(h.name) % 3; return [...o.slice(k), ...o.slice(0, k)];
  }
  appeal(name, right) {
    const x = this.sides.find((q) => q.h.name === name); if (!x || this.words <= 0 || this.said.includes(name)) return null; this.words--; this.said.push(name); x.with = !!right; x.wavers = false; x.h.loyalty = clamp(x.h.loyalty + (right ? 24 : -18), 0, 100);
    const t = right ? `${x.h.name} looks at the deck, and then walks across it, and stands beside you.` : `${x.h.name} spits. \u201CThat was never me, Captain. You do not even know which of us is which.\u201D`; this.log.push(t); return t;
  }
  /** Six in ten of them behind you, and there is nobody left to fight. */
  get broken() { return this.share >= 0.62; }
  /** A ringleader with the whole deck behind him fights better, and one without it worse. */
  get foe() { return clamp(7.4 - this.share * 4.5, 3, 7.5); }
  settle(how) {
    const w = this.world, s = w.ship, T = (s.trouble ||= {}), against = this.sides.filter((x) => !x.with).map((x) => x.h); T.stage = 0; T.ring = null; T.quiet = day(w) + 14; w.player.stats.mutinies = (w.player.stats.mutinies || 0) + 1;
    if (how === 'broken') { this.lead.loyalty = 40; adjustMorale(w, Math.max(0, 48 - s.morale), 'The mutiny stopped in the middle of the deck, for want of people.'); return { kind: how, text: `${this.lead.name} looks behind him, and there is nobody there. He lays the cutlass on the capstan himself.` }; }
    if (how === 'won') { s.hands = s.hands.filter((h) => h !== this.lead); s.crew = Math.max(1, s.crew - 1); adjustMorale(w, Math.max(0, 46 - s.morale), `You fought ${this.lead.name} by lantern light, and the rest went back to their hammocks.`); return { kind: how, text: 'The rest go below one at a time, not looking at each other.' }; }
    const gone = Math.max(1, Math.round(s.crew * (1 - this.share) * 0.9)); w.player.gold = Math.floor(w.player.gold * 0.5); s.goldCache = 0; const boat = inCompany(w).at(-1) || null;
    if (boat) { w.fleet = w.fleet.filter((p) => p !== boat); s.hands = s.hands.filter((h) => !against.includes(h) && h !== this.lead); s.crew = Math.max(3, s.crew - gone); adjustMorale(w, Math.max(0, 45 - s.morale)); return { kind: 'parted', ship: boat.name, gone, text: `${gone} of them go over to the ${boat.name} with half the gold, and stand away to the south. The ones who are left are yours.` }; }
    w.player.stats.mutinied = (w.player.stats.mutinied || 0) + 1; return { kind: 'marooned', text: `They leave you a bottle, a compass and a beach. The ship goes over the horizon with ${this.lead.name} at the wheel.` };
  }
}
/** Put ashore: a hulled sloop, a handful who would not sail without you, and everything to do again. */
export function maroon(world, rising) {
  const c = SHIP_BY_ID.get('sloop') || SHIP_BY_ID.get('pinnace'), loyal = rising.sides.filter((x) => x.with).map((x) => x.h), old = world.ship;
  world.ship = { id: `ship_${Math.floor(world.rng.next() * 1e9)}`, classId: c.id, name: 'Second Chance', hull: Math.round(c.hull * 0.55), hullMax: c.hull, sails: 0.8, sailsMax: 1, crew: Math.max(6, loyal.length + 5), crewMax: c.maxCrew, food: 6, morale: 62, powder: 10, shot: 10, cargo: {}, costBasis: {}, upgrades: [], specialists: {}, hands: loyal, gold: 0, sailState: 2, reload: 0, flooding: 0, trouble: { stage: 0, quiet: day(world) + 20 } };
  world.awardFame(-6, `Lost ${old.name} to her own crew`); world.flags.marooned = { fame: world.player.fame, year: world.time.year }; world.log(`${old.name} was taken by her own crew. You begin again in a sloop called Second Chance.`, 'crew'); return world.ship;
}

/** People struck down are felt in proportion to how many are left to feel it. */
export function mourn(ship, lost) { if (ship && lost > 0) ship.mourned = clamp((ship.mourned || 0) + lost / Math.max(6, (ship.crew || 0) + lost), 0, 1); }
