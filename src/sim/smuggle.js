// Running goods ashore by night: who buys what the crown forbids, the string of
// hands who carry it, and the book of prices a trader keeps.
import { clamp } from '../core/rng.js';
import { hashString } from '../core/rng.js';
import { GOODS, GOOD_BY_ID, PORT_BY_ID } from './content.js';
import { contrabandAt, priceFor, holdFor, ladingOf, routeWages } from './economy.js';
import { portPosition } from './geography.js';

const WINDOW = 20; // days a buyer takes to find more money
const win = (world) => Math.floor((world.time?.totalDays || 0) / WINDOW);
const WHO = ['the cooper\u2019s widow', 'a sailmaker with a deep cellar', 'the notary\u2019s brother', 'a baker who bakes very little', 'the sexton', 'a chandler with two sets of books'];

/** Whoever takes delivery here just now: his price over the market, and what is left in his purse. */
export function buyerAt(world, portId) {
  const port = world.ports[portId]; if (!port || port.type !== 'port' || !contrabandAt(port).size) return null;
  const h = hashString(`${world.seed}:${portId}:fence:${win(world)}`), purse = 1300 + Math.round(port.wealth) * 700, spent = port.fence?.win === win(world) ? port.fence.spent : 0;
  return { who: WHO[h % WHO.length], over: 1.75 + (h >> 4) % 60 / 100, left: Math.max(0, purse - spent), purse };
}
export const fencePrice = (world, portId, goodId) => { const b = buyerAt(world, portId); return b ? Math.max(1, Math.round(priceFor(world.ports[portId], goodId, 'sell') * b.over * (1 + clamp(world.modifiers?.haggle || 0, 0, 0.35)))) : 0; };
/** What one man can carry up a beach, in tons of the ledger's kind. */
export const perHand = (goodId) => clamp(Math.round(4 / (GOOD_BY_ID.get(goodId)?.weight || 1)), 2, 8);
/** What could go ashore tonight. A contract is wanted whatever is in the purse. */
export function runOffers(world, portId) {
  const b = buyerAt(world, portId), port = world.ports[portId]; if (!b) return [];
  return [...contrabandAt(port)].map((id) => {
    const held = Math.floor(world.ship?.cargo?.[id] || 0), unit = fencePrice(world, portId, id), q = contractFor(world, portId, id), want = q ? q.qty - (q.progress || 0) : 0;
    const tons = Math.min(held, Math.max(want, Math.floor(b.left / unit))); return { id, name: GOOD_BY_ID.get(id).name, held, unit, tons, open: priceFor(port, id, 'sell'), contract: q || null, each: perHand(id) };
  }).filter((o) => o.held > 0);
}
export const contractFor = (world, portId, goodId) => (world.quests?.active || []).find((q) => q.type === 'smuggle' && q.dest === portId && q.goodId === goodId) || null;

/** So many tons through the cellar door. Returns what was paid, and any contract that filled. */
export function landGoods(world, portId, goodId, tons) {
  const cargo = world.ship.cargo; tons = Math.min(tons, cargo[goodId] || 0); if (tons <= 0) return { tons: 0, gold: 0, filled: null };
  const b = buyerAt(world, portId), unit = fencePrice(world, portId, goodId), q = contractFor(world, portId, goodId), port = world.ports[portId], basis = world.ship.costBasis || (world.ship.costBasis = {});
  const gold = Math.round(q ? unit * tons : Math.min(b.left, unit * tons)), cost = (basis[goodId] || 0) * tons / (cargo[goodId] || 1); basis[goodId] = Math.max(0, (basis[goodId] || 0) - cost);
  port.fence = { win: win(world), spent: b.purse - b.left + (q ? 0 : gold) }; dropGoods(world, goodId, tons); const p = world.player; p.gold += gold; p.stats.goldEarned += gold; p.stats.tradeProfit = (p.stats.tradeProfit || 0) + gold - cost; p.stats.tonsRun = (p.stats.tonsRun || 0) + tons;
  let filled = null; if (q) { q.progress = (q.progress || 0) + tons; if (q.progress >= q.qty) filled = q; }
  return { tons, gold, filled };
}
export function dropGoods(world, goodId, tons) { const c = world.ship.cargo; c[goodId] = Math.max(0, (c[goodId] || 0) - tons); if (c[goodId] < 1e-6) delete c[goodId]; }

/** The cellar door: a house well up from the boats, the same one until the buyer changes. */
export function cellarDoor(world, portId, doors, dock) {
  const far = doors.map((d) => ({ ...d, away: Math.hypot(d.x - dock.x, d.z - dock.z) })).sort((a, b) => a.away - b.away), fit = far.filter((d) => d.away > 48 && d.away < 100), pool = fit.length ? fit : far.slice(-4);
  return pool.length ? pool[hashString(`${world.seed}:${portId}:door:${win(world)}`) % pool.length] : null;
}

const GAP = 1.5, LOAD = 1.6, CALL = 9;
/** The hands behind you, each with a keg on his shoulder. They go where you went, and stand where you say. */
export class Runners {
  constructor({ nav = null, boat, door, count = 3, each = 4, tons = 12, good = 'rum' }) {
    Object.assign(this, { nav, boat, door, each, good }); this.stock = tons; this.landed = 0; this.lost = 0; this.taken = 0; this.gold = 0; this.holding = false;
    this.hands = Array.from({ length: count }, (_, i) => ({ id: i, x: boat.x + (i % 2 ? 0.7 : -0.7), z: boat.z - 2 - i * 0.9, load: 0, state: 'follow', trail: [], t: 0, v: 0, yaw: Math.PI, low: false }));
    for (const h of this.hands) this.give(h);
  }
  give(h) { const n = Math.min(this.each, this.stock); if (n <= 0 || h.load) return false; this.stock -= n; h.load = n; return true; }
  get out() { return this.hands.filter((h) => h.state !== 'taken'); }
  get carried() { return this.out.reduce((n, h) => n + h.load, 0); }
  get left() { return this.stock + this.carried; }
  safe(h) { return Math.hypot(h.x - this.boat.x, h.z - this.boat.z) < 8; }
  /** Stand fast, or come on. */
  hold(player) { this.holding = !this.holding; for (const h of this.out) { h.trail = []; if (!this.holding && h.state === 'follow') h.trail = this.route(h, player); } return this.holding; }
  route(h, to) { return (this.nav?.path(h, to) || [{ x: to.x, z: to.z }]).slice(); }
  /** They are after us: kegs down, and run for the boat. */
  scatter() { let n = 0; for (const h of this.out) { if (this.safe(h)) continue; n += h.load; h.load = 0; h.state = 'flee'; h.trail = this.route(h, this.boat); } this.lost += n; this.holding = false; return n; }
  take(h) { h.state = 'taken'; const n = h.load; h.load = 0; this.lost += n; this.taken++; return n; }
  near(at, r = 8) { return this.out.filter((h) => h.load && Math.hypot(h.x - at.x, h.z - at.z) < r); }
  update(dt, player) {
    const ev = []; let lead = player;
    for (const h of this.out) {
      h.v = 0; h.low = !!player.crouch || this.holding;
      if (h.state === 'wait') { if (Math.hypot(player.x - this.boat.x, player.z - this.boat.z) < CALL) { h.state = 'follow'; h.trail = []; } else continue; }
      if (h.state === 'follow' && this.safe(h) && !h.load && this.stock > 0) { h.t += dt; if (h.t > LOAD) { h.t = 0; if (this.give(h)) ev.push({ type: 'loaded', hand: h.id }); } }
      if (h.state === 'follow' && !this.holding) { const last = h.trail[h.trail.length - 1] || h; if (Math.hypot(last.x - lead.x, last.z - lead.z) > 0.6) { if (Math.hypot(last.x - lead.x, last.z - lead.z) > 5) h.trail = this.route(h, lead); else h.trail.push({ x: lead.x, z: lead.z }); } }
      const far = Math.hypot(lead.x - h.x, lead.z - h.z), go = h.state === 'flee' || (!this.holding && far > GAP);
      if (go && h.trail.length) {
        const speed = h.state === 'flee' ? 6 : player.crouch ? 2 : h.load ? 4.4 : 5; let left = speed * dt; h.v = speed;
        while (left > 0 && h.trail.length) { const t = h.trail[0], dx = t.x - h.x, dz = t.z - h.z, d = Math.hypot(dx, dz); if (d > 0.05) h.yaw = Math.atan2(dx, dz); if (d <= left) { h.x = t.x; h.z = t.z; left -= d; h.trail.shift(); } else { h.x += dx / d * left; h.z += dz / d * left; left = 0; } }
      }
      if (h.state === 'flee' && (!h.trail.length || this.safe(h))) { h.state = 'wait'; h.v = 0; }
      if (h.state === 'follow') lead = h;
    }
    return ev;
  }
  /** Everything at the door goes down the cellar steps. */
  land() { let n = 0; for (const h of this.near(this.door)) { n += h.load; h.load = 0; } this.landed += n; return n; }
}

// ------------------------------------------------------------ the price book
/** What things fetched when you were last there, or when somebody told you. */
export function notePrices(world, portId, heard = false) {
  const port = world.ports[portId]; if (!port || port.type !== 'port') return; const book = (world.priceBook ||= {}), day = world.time.totalDays; if (heard && book[portId] && day - book[portId].day < 12) return;
  const bad = contrabandAt(port); book[portId] = { day, heard, sell: Object.fromEntries(GOODS.map((g) => [g.id, bad.has(g.id) ? 0 : priceFor(port, g.id, 'sell')])), buy: Object.fromEntries(GOODS.map((g) => [g.id, bad.has(g.id) ? 0 : priceFor(port, g.id, 'buy')])) };
}
/** A morning on the quay: your own prices, and the masters in from the two nearest harbours. */
export function askPrices(world, portId) {
  const here = portPosition(PORT_BY_ID.get(portId)); notePrices(world, portId);
  Object.values(world.ports).filter((p) => p.type === 'port' && p.id !== portId).map((p) => ({ id: p.id, d: Math.hypot(portPosition(p).x - here.x, portPosition(p).z - here.z) })).sort((a, b) => a.d - b.d).slice(0, 3).forEach((p) => notePrices(world, p.id, true));
}
/** The best place in the book to carry a thing to, or to have bought it. */
export function bestKnown(world, goodId, here, side = 'sell') {
  let best = null; for (const [id, e] of Object.entries(world.priceBook || {})) { const price = e[side][goodId]; if (id === here || !price || world.shunned?.(world.ports[id]?.owner)) continue; if (!best || (side === 'sell' ? price > best.price : price < best.price)) best = { port: world.ports[id], id, price, age: Math.max(0, Math.round(world.time.totalDays - e.day)), heard: e.heard }; }
  return best;
}
/** Runs worth a hired captain's while, out of your own book. */
export function knownRoutes(world, limit = 6) {
  const book = Object.entries(world.priceBook || {}).filter(([id]) => !world.shunned?.(world.ports[id]?.owner)), out = [];
  for (const [a, x] of book) for (const [b, y] of book) { if (a === b) continue; let top = null; for (const g of GOODS) { const buy = x.buy[g.id], sell = y.sell[g.id]; if (!buy || !sell) continue; const qty = holdFor(g.id), run = Math.round((sell - buy) * ladingOf(world.ports[a], world.ports[b], g.id, qty) - routeWages(qty)); if (!top || run > top.run) top = { from: a, to: b, good: g, gain: sell - buy, run }; } if (top?.run > 0) out.push(top); }
  const seen = {}; return out.sort((p, q) => q.run - p.run).filter((r) => (seen[r.good.id] = (seen[r.good.id] || 0) + 1) <= 2).slice(0, limit);
}
