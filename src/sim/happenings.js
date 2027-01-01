// What is going on in the square: a crier with the real news, a prize cargo
// under the hammer, crabs with money on them, a dance, a sermon, a drill, a
// story, an areito. Each is worth walking over to, and pays a captain who looks.

import { GOODS } from './content.js';
import { priceFor, cargoFree } from './economy.js';
import { townNews } from './gossip.js';
import { notePrices } from './smuggle.js';
import { adjustMorale } from './crew.js';

export const HAPPENINGS = {
  crier: { name: 'The town crier', last: 100, crowd: 12 }, auction: { name: 'A prize cargo, under the hammer', last: 170, crowd: 13 }, crabs: { name: 'Crab racing', last: 180, crowd: 13 },
  fiddle: { name: 'A dance in the street', last: 170, crowd: 14 }, drill: { name: 'The garrison at drill', last: 120, crowd: 9 }, sermon: { name: 'A sermon out of doors', last: 110, crowd: 12 },
  story: { name: 'A story, already begun', last: 130, crowd: 7 }, areito: { name: 'An areito', last: 160, crowd: 6 },
};
/** How likely each is here at this hour. Nothing at all by night or in a storm. */
export function likely(port, prof, hour, storm = 0) {
  if (storm > 0.5 || hour < 6.5 || hour >= 21.5) return {}; const eve = hour >= 16.5, morn = hour < 10;
  if (prof.folk) return {}; if (prof.isVillage) return eve ? { areito: 3, story: 1 } : { story: 2, areito: 1 }; if (prof.isMission) return eve ? { story: 1, sermon: 1 } : { sermon: 3, story: 1 };
  return { crier: eve ? 1 : 2.4, auction: eve ? 0 : prof.blockade ? 0 : 1 + prof.wealth * 0.5, crabs: prof.isHaven ? 3 : prof.wealth <= 2 ? 1.8 : 0.8, fiddle: eve ? 4 : 0.5, drill: prof.isHaven || eve ? 0 : 0.4 + prof.defense * 0.4 + (prof.atWar ? 1.4 : 0), sermon: prof.isHaven ? 0.3 : morn ? 2 : 0.6 };
}
export function choose(port, prof, hour, rng, { storm = 0, last = null } = {}) {
  const w = Object.entries(likely(port, prof, hour, storm)).filter(([k, v]) => v > 0 && k !== last), sum = w.reduce((n, [, v]) => n + v, 0); if (!sum) return null;
  let x = rng.next() * sum; for (const [k, v] of w) { x -= v; if (x <= 0) return k; } return w.at(-1)[0];
}

// ------------------------------------------------------------ the crier
export function headlines(world, port) { return townNews(world, port).filter((n) => n.topic !== 'daughter').sort((a, b) => b.weight - a.weight).slice(0, 5).map((n) => n.text); }
export const TIP = 8;
/** What he knows and is not paid to shout: the prices at a harbour you have no word from. */
export function askCrier(world, port, rng = world.rng) {
  if (world.player.gold < TIP) return { ok: false, reason: `He would like ${TIP} gold first` };
  const book = world.priceBook || {}, today = world.time.totalDays, far = Object.values(world.ports).filter((p) => p.type === 'port' && p.id !== port.id && !(book[p.id] && today - book[p.id].day < 12) && !world.shunned?.(p.owner));
  if (!far.length) return { ok: false, reason: 'He has told you everything he knows' };
  let best = null; for (const p of far.sort((a, b) => Math.hypot(a.coords.x - port.coords.x, a.coords.z - port.coords.z) - Math.hypot(b.coords.x - port.coords.x, b.coords.z - port.coords.z)).slice(0, 8)) for (const g of GOODS) { const here = priceFor(port, g.id, 'buy'), there = priceFor(p, g.id, 'sell'); if (here && there && (!best || there / here > best.r)) best = { r: there / here, p, g, there }; }
  if (!best) return { ok: false, reason: 'He shrugs. Nothing worth your money.' };
  world.player.gold -= TIP; notePrices(world, best.p.id, true); return { ok: true, port: best.p.id, text: `\u201CThey pay me to shout about the governor. They do not pay me to say that ${best.g.name.toLowerCase()} is ${Math.round(best.there)} a ton in ${best.p.name}, so nobody else has heard it.\u201D` };
}

// ------------------------------------------------------------ the auction
const TAINT = ['The porter wipes his hand on his breeches after moving that cask.', 'There is a smell of wet dog from the bottom tier, and no dog.', 'The seals are new. The casks are not.'];
const FINE = ['The porter is lifting those as if they were heavier than the bill says.', 'Somebody has packed these properly. Somebody loved these.', 'The clerk has written a small number, and looks unhappy about it.'];
const PLAIN = ['Sound casks, dry staves, nothing to remark on.', 'It is what it says it is. That happens.'];
export class Auction {
  constructor(world, port, rng = world.rng) { this.world = world; this.port = port; this.rng = rng; this.n = 0; this.next(); }
  next() {
    const r = this.rng, goods = GOODS.filter((g) => priceFor(this.port, g.id, 'buy') > 0 && g.id !== 'food'), g = r.pick(goods), qty = r.int(4, 12), k = r.next(), state = k < 0.32 ? 'taint' : k < 0.52 ? 'fine' : 'plain', list = Math.round(priceFor(this.port, g.id, 'buy') * qty);
    this.n++; this.good = g; this.qty = qty; this.state = state; this.list = list; this.clue = r.pick(state === 'taint' ? TAINT : state === 'fine' ? FINE : PLAIN); this.looked = false;
    this.price = Math.max(5, Math.round(list * 0.3 / 5) * 5); this.inc = Math.max(5, Math.round(list * 0.06 / 5) * 5); this.holder = null; this.count = 0; this.wait = 3; this.sold = null;
    this.rivals = Array.from({ length: r.int(2, 4) }, (_, i) => ({ i, limit: list * r.float(0.68, 1.14) * (state === 'taint' && r.next() < 0.5 ? 0.6 : 1) }));
  }
  get ask() { return this.holder == null ? this.price : this.price + this.inc; }
  look() { this.looked = true; return this.clue; }
  bid(who = 'you') {
    if (this.sold || this.holder === who) return { ok: false, reason: 'The bid is already yours' };
    if (who === 'you') { if (this.world.player.gold < this.ask) return { ok: false, reason: `You have not got ${this.ask} gold` }; if (cargoFree(this.world.ship) < this.qty * (this.good.weight || 1)) return { ok: false, reason: `There is no room for ${this.qty} tons in your hold` }; }
    this.price = this.ask; this.holder = who; this.count = 0; this.wait = 2.2; return { ok: true, price: this.price };
  }
  /** Time passes; what is said, if anything. */
  tick(dt) {
    this.wait -= dt; if (this.wait > 0) return null;
    if (this.sold) { this.next(); return { say: `Lot ${this.n}! ${this.qty} tons of ${this.good.name.toLowerCase()}, off a prize. Who will start me at ${this.price}?`, type: 'lot' }; }
    const keen = this.rivals.filter((r) => r.i !== this.holder && r.limit >= this.ask);
    if (keen.length && this.rng.next() < 0.8) { const r = this.rng.pick(keen); this.bid(r.i); return { type: 'bid', who: r.i, say: `${this.price}, on my left. Do I hear ${this.ask}?` }; }
    this.count++; this.wait = 2.4; if (this.count < 3) return { type: 'count', say: this.holder == null ? `Nobody? At ${this.price}, it is an insult.` : this.count === 1 ? `Going at ${this.price}...` : `Going, at ${this.price}, and shame on the rest of you...` };
    this.wait = 5; if (this.holder == null) { this.sold = { to: null }; return { type: 'unsold', say: 'Take it away. We will try them again when they are sober.' }; }
    this.sold = { to: this.holder, price: this.price }; return { type: 'sold', to: this.holder, say: this.holder === 'you' ? `Sold, at ${this.price}, to the captain with the hat!` : `Sold, at ${this.price}!`, got: this.holder === 'you' ? this.deliver() : null };
  }
  deliver() {
    const s = this.world.ship, qty = this.state === 'taint' ? Math.max(1, Math.round(this.qty * 0.45)) : this.state === 'fine' ? Math.min(Math.round(this.qty * 1.3), Math.floor(cargoFree(s) / (this.good.weight || 1))) : this.qty;
    this.world.player.gold -= this.price; s.cargo[this.good.id] = (s.cargo[this.good.id] || 0) + qty; (s.costBasis ||= {})[this.good.id] = Math.round(this.price / qty);
    return { good: this.good, qty, price: this.price, text: this.state === 'taint' ? `Salt water in the bottom tier. ${qty} tons of the ${this.qty} are worth carrying.` : this.state === 'fine' ? `They were packed tight: ${qty} tons, not ${this.qty}.` : `${qty} tons of ${this.good.name.toLowerCase()} go down to the boats.` };
  }
}

// ------------------------------------------------------------ the crabs
export const CRABS = [{ name: 'The Archdeacon', color: 'black' }, { name: 'Sweet Lucy', color: 'red' }, { name: 'Old Taxes', color: 'blue' }, { name: 'Leviathan', color: 'yellow' }, { name: 'The Widow', color: 'white' }, { name: 'Second Mate', color: 'green' }];
const LANE = 3.4;
export class CrabRace {
  constructor(rng) { this.rng = rng; this.n = 0; this.next(); }
  next() {
    const r = this.rng, names = [...CRABS]; this.n++; this.phase = 'betting'; this.clock = 24; this.bet = null; this.looked = null; this.winner = null;
    this.field = Array.from({ length: 4 }, () => { const c = names.splice(r.int(0, names.length - 1), 1)[0], k = r.next(); return { ...c, form: r.float(0.85, 1.15), mood: k < 0.25 ? 'fed' : k < 0.5 ? 'lively' : 'usual', x: 0, go: 0, wait: 0 }; });
    // The tout prices what everybody can see, and keeps a sixth of it.
    const w = this.field.map((c) => c.form ** 7), sum = w.reduce((a, b) => a + b, 0); this.field.forEach((c, i) => { c.odds = Math.max(1.4, Math.round(sum / w[i] * 0.84 * 10) / 10); });
  }
  speed(c) { return 0.42 * c.form * (c.mood === 'fed' ? 0.78 : c.mood === 'lively' ? 1.17 : 1); }
  /** You may turn one of them over before each race. */
  look(i) { if (this.looked != null || this.phase !== 'betting') return null; this.looked = i; const c = this.field[i]; return c.mood === 'fed' ? `${c.name} has been fed. There is mango on the claws.` : c.mood === 'lively' ? `${c.name} tries to have your thumb off. There is a good deal of fight in this one.` : `${c.name} looks back at you. A crab, more or less.`; }
  wager(world, i, stake) { if (this.phase !== 'betting' || this.bet) return { ok: false, reason: 'The book is closed' }; if (world.player.gold < stake) return { ok: false, reason: `You have not got ${stake} gold` }; world.player.gold -= stake; this.bet = { i, stake }; return { ok: true }; }
  tick(dt, world = null) {
    if (this.phase === 'betting') { this.clock -= dt; if (this.clock > 0) return null; this.phase = 'running'; return { type: 'off', say: 'They are off! Mind your toes!' }; }
    if (this.phase === 'done') { this.clock -= dt; if (this.clock > 0) return null; this.next(); return { type: 'new', say: `Race ${this.n}! Four honest crabs, and four honest prices!` }; }
    for (const c of this.field) { if (c.wait > 0) { c.wait -= dt; c.go = 0; continue; } c.go = this.speed(c) * (0.65 + this.rng.next() * 0.7); c.x += c.go * dt; if (this.rng.next() < dt * 0.55) c.wait = 0.2 + this.rng.next() * 0.9; }
    const won = this.field.filter((c) => c.x >= LANE).sort((a, b) => b.x - a.x)[0]; if (!won) return null;
    this.phase = 'done'; this.clock = 8; this.winner = this.field.indexOf(won); const hit = this.bet && this.bet.i === this.winner, pay = hit ? Math.round(this.bet.stake * won.odds) : 0; if (pay && world) world.player.gold += pay;
    return { type: 'won', say: `${won.name}! ${won.name} has it, at ${won.odds} to one!`, bet: this.bet, hit: !!hit, pay };
  }
}

// ------------------------------------------------------------ smaller kindnesses, once a visit
const once = (world, port, kind, days = 6) => { const f = ((world.flags.happened ||= {})[port.id] ||= {}); if (f[kind] != null && world.time.totalDays - f[kind] < days) return false; f[kind] = world.time.totalDays; return true; };
export const GIFT = { fiddle: 10, sermon: 20 };
export function takePart(world, port, kind) {
  const cost = GIFT[kind] || 0; if (world.player.gold < cost) return { ok: false, reason: `You have not got ${cost} gold` };
  if (!once(world, port, kind)) return { ok: false, reason: { fiddle: 'They have had your money, and are drinking it', sermon: 'The box remembers you', areito: 'Let the others have a turn', story: 'Nobody tells it twice in a week', drill: 'You have counted them once. They are beginning to count you.' }[kind] };
  world.player.gold -= cost;
  if (kind === 'fiddle') { adjustMorale(world, 4, 'You paid for the music, and your people danced till the fiddler\u2019s arm gave out.'); return { ok: true, text: 'Half your boat\u2019s crew are in it before the coin stops spinning. They will be telling this one all week.' }; }
  if (kind === 'sermon') { world.addReputation(port.owner, 2); return { ok: true, text: 'The coin is heard by the whole congregation, which is what coins are for.' }; }
  if (kind === 'areito') { world.ship.food = (world.ship.food || 0) + 2; adjustMorale(world, 3, 'You danced badly at an areito, and were asked to stay.'); return { ok: true, text: 'You get every step wrong, and an old woman holds your wrist and puts you right. By the end of it nobody is laughing much. They send you off with two tons of cassava bread.' }; }
  if (kind === 'drill') { const men = Math.round(port.garrison || (port.defense || 2) * 60), bad = (port.unrest || 0) > 0.4; return { ok: true, men, text: `You count files while the sergeant counts paces. About ${Math.round(men / 10) * 10} men in the garrison, ${men > 220 ? 'and they load like people who have done it in earnest' : men > 120 ? 'and they load well enough' : 'and half of them shut their eyes to fire'}.${bad ? ' Nobody has been paid. You can hear it in the drum.' : ''}` }; }
  return { ok: true, text: '' };
}
/** Something for an elder to tell: where people went, and did not come back from. */
export function storyFor(world, port, rng) { const T = ['Before the ships, there was a town past the second river with a road made of white stone. My grandmother\u2019s grandmother walked on it. The road is still there. It is only the town that will not be found.', 'The sun was a man once, and lazy. They sent a turtle to wake him. The turtle is still on the way, and that is why the mornings are cool.', 'There was a captain who asked the sea what it wanted. It is the only story we have about a captain, and it is short.', 'Jaguar and Crab agreed to share the beach. Crab got the part with the water on it. Ask Crab who was cheated.']; return T[Math.floor(rng.next() * T.length)]; }
