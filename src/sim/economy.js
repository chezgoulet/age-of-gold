// Economy 2.0: per-port supply and demand, war and blockade shocks, player
// price impact, warehouses, and automated AI trade routes. Pure logic; the
// market UI calls buy/sell and renders the results.
import { mend } from './ruin.js';
import { clamp } from '../core/rng.js';
import { ECONOMY, NATIONS, CREW } from './config.js';
import { GOODS, GOOD_BY_ID, PORTS, ITEM_BY_ID, SHIP_BY_ID, DAUGHTERS } from './content.js';

import { settle, goodKnown, yearOf, courseAt } from './settlements.js';
import { shockOn } from './history.js';

const SPECIALTY_BONUS = 2.4;
/** How far beyond the common a place turns this out: 1 for what it only buys. */
const makes = (port, id) => (port.makes ? port.makes[id] || 1 : port.specialty === id ? SPECIALTY_BONUS : 1);

/** Nobody keeps a warehouse of pearls. The dearer the goods, the fewer a town has or wants. */
export const depth = (g) => clamp(70 / g.base, 0.1, 1);

export function initPortState(base, world) {
  const rng = world.rng;
  const course = courseAt(base.id, yearOf(world)) || base, eraStrength = world.era?.strength?.[course.owner] ?? 3;
  const wealth = clamp(course.wealth + rng.float(-0.3, 0.3), 1, 4);
  const state = {
    id: base.id,
    name: base.name,
    nation: base.nation,
    owner: base.nation,
    lat: base.lat, lon: base.lon, coords: base.coords,
    style: base.style, type: base.type, specialty: base.specialty, size: base.size,
    tagline: base.tagline,
    island: base.island,
    governor: base.governor,
    daughterId: base.daughterId,
    tavern: base.tavern,
    wealth: Math.round(wealth), defense: course.defense,
    wealthF: wealth, defenseF: course.defense,
    garrison: Math.round((course.stage === 'colony' ? 30 + course.defense * 40 : Math.min(base.garrison, 60)) * (0.8 + eraStrength * 0.08)),
    fortLevel: course.defense,
    unrest: 0,
    blockade: false,
    siege: 0,
    prosperity: 0.6 + wealth * 0.08,
    market: {},
    warehouse: {},
    warehouseInvested: false,
    suspicion: 0,
    lastVisitDay: 0,
    visited: false,
    history: [{ day: 0, year: world.time.year, owner: course.owner || base.nation, note: 'Founded' }],
    governorMood: 0.5,
    missionsDone: 0,
    taxRate: 0.05,
    isHaven: !!base.isHaven,
    isPort: base.type === 'port',
    specials: [],
  };
  settle(state, world);
  for (const g of GOODS) {
    const rate = makes(state, g.id), produced = rate > 1, shy = rng.float(0.8, 1.4);
    if (!goodKnown(g.id, yearOf(world))) continue;
    const stock = Math.round(
      (ECONOMY.stockPerWealth * wealth + 90) *
      rate * depth(g) *
      rng.float(0.75, 1.25) *
      (g.id === 'food' || g.id === 'cannons' ? 1.3 : 1)
    );
    const demand = produced ? 0.95 - rate * 0.16 : shy;
    state.market[g.id] = { stock, demand, price: 0, target: stock };
  }
  recomputePrices(state, world);
  return state;
}

const FENCED = new Set(Object.values(ECONOMY.contraband).flat());
export function recomputePrices(port, world) {
  for (const g of GOODS) {
    const m = port.market[g.id];
    if (!m) continue;
    const base = g.base;
    const target = m.target || 100;
    const scarcity = clamp(Math.sqrt(target / Math.max(1, m.stock)), 0.45, 3.2);
    const demand = clamp(m.demand * (port.wants?.[g.id] || 1) * shockOn(world, port, g.id), 0.5, 2.6);
    let price = base * scarcity * demand;
    const atWar = world?.politics?.wars?.length > 0;
    const nationAtWar = world?.politics?.wars?.some(([a, b]) => a === port.owner || b === port.owner);
    if (port.blockade) price *= ECONOMY.blockadePriceShock;
    if (nationAtWar && (g.id === 'food' || g.id === 'cannons' || g.id === 'guns')) price *= 1.2;
    if (atWar && (g.id === 'silver' || g.id === 'jewels')) price *= 0.92;
    if (port.nation === 'Pirate' && g.id === 'rum') price *= 0.8;
    if (port.nation === 'Native') { if (g.id === 'maize') price *= 0.7; }
    m.price = Math.max(1, price);
  }
  return port.market;
}

/** What may not be bought or sold openly here. */
export function contrabandAt(port) {
  if (!port || port.type !== 'port' || port.isHaven) return new Set();
  return new Set((ECONOMY.contraband[port.owner] || []).filter((id) => !(port.makes ? port.makes[id] : port.specialty === id)));
}

/** What this captain is asked, or offered: the market price after haggling and the difficulty of the times. */
export function quoteFor(world, port, goodId, side = 'buy') {
  const h = clamp(world?.modifiers?.haggle || 0, 0, 0.35), d = world?.difficultyData?.prices ?? 1, shut = contrabandAt(port).has(goodId), price = shut && side === 'buy' ? 0 : priceFor(port, goodId, side) * (shut ? ECONOMY.underCounter : 1);
  return price ? Math.max(1, Math.round(side === 'buy' ? price * (1 - h) * d : price * (1 + h) / d)) : 0;
}

export function priceFor(port, goodId, side = 'buy') {
  const m = port.market[goodId];
  if (!m) return 0;
  const dues = (port.taxRate ?? 0.05) - 0.05; // harbour dues above or below the usual twentieth
  const mult = side === 'buy' ? ECONOMY.buyMarkup * (1 + dues) : ECONOMY.sellMarkdown * (1 - dues);
  const fenced = side === 'buy' && port.isHaven && FENCED.has(goodId) ? 0.78 : 1; // it was somebody else's last week
  return Math.max(1, Math.round(m.price * mult * fenced));
}

/** Seamen looking for a berth: a quay has only so many, and they take time to drift back. */
export const recruitsAt = (port) => (port.type === 'port' ? 14 : 6) + Math.round(port.wealth * 9);

export function portTick(port, dtGame, world) {
  if (port.breach && world?.time && world.time.totalDays - (port.breachDay || 0) > 45) port.breach = 0; // the masons have been
  if (port.scars?.length && world?.time) mend(port, world.time.totalDays);
  // The simulation is compressed; restock/consume proportional to elapsed days.
  const days = dtGame / 60;
  if (days <= 0) return;
  for (const g of GOODS) {
    const m = port.market[g.id];
    if (!m) continue;
    const rate = makes(port, g.id), produced = rate > 1;
    const target = (ECONOMY.stockPerWealth * port.wealth + 90) * rate * depth(g);
    m.target = target;
    // Other people's ships are working too: a glut is carried off and a want is filled,
    // in weeks rather than days, unless somebody is sitting across the harbour mouth.
    const level = target * (produced ? 0.85 + rate * 0.21 : 1.05 - 0.25 * (m.demand ?? 1)) * (port.blockade ? 0.3 : 1);
    m.stock = clamp(m.stock + (level - m.stock) * (1 - Math.exp(-0.022 * days)), 0, target * 3.5);
    m.price = 0;
  }
  recomputePrices(port, world);
  port.wealthF = clamp(port.wealthF + (port.prosperity - 0.6) * 0.004 * days, 1, 4.6);
  port.wealth = Math.min(4, Math.round(port.wealthF));
  const crowd = recruitsAt(port); port.recruits = Math.min(crowd, (port.recruits ?? crowd) + crowd * 0.04 * days);
  port.suspicion = Math.max(0, port.suspicion - 0.02 * days);
  if (port.blockade && port.unrest < 0.5) port.unrest += 0.01 * days;
  if (!port.blockade) port.unrest = Math.max(0, port.unrest - 0.01 * days);
}

export function cargoWeight(ship) {
  let w = 0;
  for (const [id, qty] of Object.entries(ship?.cargo || {})) w += (GOOD_BY_ID.get(id)?.weight ?? 1) * qty;
  return w;
}
export function cargoFree(ship) {
  const cls = SHIP_BY_ID.get(ship?.classId);
  return (cls?.cargo ?? 0) - cargoWeight(ship);
}

// Buy or sell. Returns { ok, qty, gold, reason }.
/** What moving so many does to the price while you are still buying or selling them. */
function slide(m, qty, side) {
  const at = (stock) => clamp(Math.sqrt((m.target || 100) / Math.max(1, stock)), 0.45, 3.2);
  return at(side === 'buy' ? m.stock - qty / 2 : m.stock + qty / 2) / at(m.stock);
}

export function trade(world, portId, goodId, qty, side) {
  const port = world.ports[portId];
  const ship = world.ship;
  const good = GOOD_BY_ID.get(goodId);
  if (!port || !ship || !good) return { ok: false, reason: 'No market' };
  qty = Math.floor(qty);
  if (qty <= 0) return { ok: false, reason: 'Nothing to trade' };
  const m = port.market[goodId];
  if (!m) return { ok: false, reason: 'Not traded here' };
  const player = world.player;
  const unit = quoteFor(world, port, goodId, side);

  if (side === 'buy') {
    if (!world.flags.atPort) return { ok: false, reason: 'Must be in port' };
    if (!unit) return { ok: false, reason: 'Forbidden here, by order of the governor' };
    qty = Math.min(qty, Math.floor(m.stock));
    if (qty <= 0) return { ok: false, reason: 'Out of stock' };
    const free = cargoFree(ship);
    qty = Math.min(qty, Math.floor(free / good.weight));
    if (qty <= 0) return { ok: false, reason: 'Hold is full' };
    const cost = (n) => Math.ceil(n * unit * slide(m, n, 'buy'));
    if (cost(qty) > player.gold) qty = Math.min(qty, Math.floor(player.gold / unit));
    while (qty > 0 && cost(qty) > player.gold) qty--;
    if (qty <= 0) return { ok: false, reason: 'Not enough gold' };
    const total = cost(qty);
    player.gold -= total;
    ship.cargo[goodId] = (ship.cargo[goodId] || 0) + qty;
    ship.costBasis = ship.costBasis || {};
    ship.costBasis[goodId] = (ship.costBasis[goodId] || 0) + total;
    (ship.lots ||= {})[goodId] = { port: portId, day: world.time.totalDays };
    m.stock -= qty;
    // Buying shifts price upward.
    m.price = Math.max(1, m.price * (1 + 0.006 * qty));
    recomputePrices(port, world);
    if (m.stock < m.target * 0.15) port.prosperity = clamp(port.prosperity - 0.01, 0, 1.2);
    world.events?.emit?.('trade', { portId, goodId, qty, side, gold: total });
    return { ok: true, qty, gold: total, price: unit };
  }

  // sell
  const held = ship.cargo[goodId] || 0;
  qty = Math.min(qty, held);
  if (qty <= 0) return { ok: false, reason: 'You have none' };
  // A glutted market pays less.
  const absorbed = Math.min(qty, Math.max(1, Math.floor(m.stock * 0.5)));
  const heldQty = Math.max(1, held);
  ship.costBasis = ship.costBasis || {};
  // Nobody gives more for a thing than they saw you pay for it this week.
  const lot = ship.lots?.[goodId], known = lot?.port === portId && world.time.totalDays - lot.day < 8 ? (ship.costBasis[goodId] || 0) / heldQty * 0.95 : Infinity;
  const total = Math.max(1, Math.floor(absorbed * Math.min(unit * slide(m, absorbed, 'sell'), known)));
  const basis = (ship.costBasis[goodId] || 0) * (absorbed / heldQty);
  ship.costBasis[goodId] = Math.max(0, (ship.costBasis[goodId] || 0) - basis);
  const profit = total - basis;
  player.gold += total;
  player.stats.goldEarned += total;
  player.stats.tradeProfit = (player.stats.tradeProfit || 0) + profit;
  // A merchant's name grows with his ledger, the first thousands fastest.
  const renown = Math.floor(TRADE_RENOWN * Math.sqrt(Math.max(0, player.stats.tradeProfit) / 1000)), before = player.stats.tradeFame || 0;
  if (renown > before) { player.stats.tradeFame = renown; world.awardFame(renown - before, 'Trade profits'); }
  awardWealthMilestones(world);
  ship.cargo[goodId] = held - absorbed;
  if (ship.cargo[goodId] <= 0) delete ship.cargo[goodId];
  m.stock += absorbed;
  m.price = Math.max(1, m.price * (1 - 0.004 * absorbed));
  recomputePrices(port, world);
  port.prosperity = clamp(port.prosperity + absorbed * 0.00005, 0, 1.2);
  world.events?.emit?.('trade', { portId, goodId, qty: absorbed, side, gold: total });
  return { ok: true, qty: absorbed, gold: total, price: unit };
}

/** Fill the stores for so many calendar days at the market's price. The hold is not touched. */
export function victualOffer(world, portId, days = 90) {
  const port = world.ports[portId], ship = world.ship, m = port?.market?.food; if (!m || !ship) return null;
  const thrift = clamp(world.modifiers?.food || 0, 0, 0.5), need = ship.crew * CREW.foodPerCrewPerDay * days * (1 - thrift) * 1.1;
  const tons = Math.min(Math.max(0, Math.ceil(need - (ship.food || 0))), Math.floor(m.stock));
  return { tons, cost: tons * quoteFor(world, port, 'food', 'buy'), days };
}
export function victual(world, portId, days = 90) {
  const o = victualOffer(world, portId, days); if (!o) return { ok: false, reason: 'Nobody here sells provisions' };
  if (!o.tons) return { ok: false, reason: 'The stores are full enough for that' };
  if (world.player.gold < o.cost) return { ok: false, reason: `Need ${o.cost} gold` };
  world.player.gold -= o.cost; world.ship.food = (world.ship.food || 0) + o.tons; world.ship.shortWarned = false;
  const port = world.ports[portId]; port.market.food.stock -= o.tons; recomputePrices(port, world);
  return { ok: true, ...o };
}

// ---- Merchant houses ----
/** What a house here would lend, or why it will not. A better name borrows more. */
export function loanOffer(world, portId) {
  const port = world.ports[portId], p = world.player;
  if (!port || port.type !== 'port') return null;
  if (p.debt) return { owed: p.debt.owed, due: Math.max(0, Math.ceil(p.debt.dueDay - world.time.totalDays)), house: p.debt.house };
  if (world.shunned?.(port.owner) || world.time.totalDays < (world.flags.noCreditUntil || 0)) return { refused: true };
  const sum = 1200 + Math.round((p.fame || 0) * 25 / 50) * 50; return { sum, owed: Math.round(sum * 1.25), nights: 30 };
}
export function borrow(world, portId) {
  const o = loanOffer(world, portId); if (!o?.sum) return { ok: false, reason: 'No house here will lend to you' };
  const port = world.ports[portId]; world.player.gold += o.sum; world.player.debt = { owed: o.owed, dueDay: world.time.totalDays + o.nights, owner: port.owner, house: port.name };
  world.log(`Borrowed ${o.sum} gold in ${port.name}, ${o.owed} to be repaid.`, 'trade'); return { ok: true, ...o };
}
export function repay(world) {
  const d = world.player.debt; if (!d) return { ok: false, reason: 'You owe nobody' };
  if (world.player.gold < d.owed) return { ok: false, reason: `Need ${d.owed} gold` };
  world.player.gold -= d.owed; world.player.debt = null; world.addReputation(d.owner, 2); world.log(`Paid the house in ${d.house}. Your name is good.`, 'trade'); return { ok: true, owed: d.owed };
}
/** Gold left with a house is out of reach of the sea, the enemy and the crew. Any port will honour the paper. */
export function deposit(world, amount) {
  const n = Math.min(Math.floor(amount), world.player.gold); if (n <= 0) return { ok: false, reason: 'There is nothing in the chest to leave' };
  world.player.gold -= n; world.player.banked = (world.player.banked || 0) + n; awardWealthMilestones(world); return { ok: true, gold: n };
}
export function withdraw(world, amount) {
  const n = Math.min(Math.floor(amount), world.player.banked || 0); if (n <= 0) return { ok: false, reason: 'No house holds any money of yours' };
  world.player.banked -= n; world.player.gold += n; return { ok: true, gold: n };
}
export const fortune = (player) => Math.round((player.gold || 0) + (player.banked || 0));

/** The day comes round whether you are in port or not. */
export function debtTick(world) {
  const d = world.player?.debt; if (!d || world.time.totalDays < d.dueDay) return;
  if (repay(world).ok) return;
  const took = Math.floor(world.player.gold * 0.6); world.player.gold -= took; world.player.debt = null; world.flags.noCreditUntil = world.time.totalDays + 90; world.addReputation(d.owner, -12);
  world.log(`You could not pay the house in ${d.house}. They took ${took} gold and told everybody.`, 'danger'); world.events?.emit?.('worldEvent', { text: `The house in ${d.house} calls in your debt, and says so in every counting-room on the Main.` });
}

export function investWarehouse(world, portId) {
  const port = world.ports[portId];
  if (!port) return { ok: false, reason: 'No such port' };
  if (port.warehouseInvested) return { ok: false, reason: 'Already invested' };
  const cost = 1200 + port.wealth * 400;
  if (world.player.gold < cost) return { ok: false, reason: 'Not enough gold' };
  world.player.gold -= cost;
  port.warehouseInvested = true;
  port.warehouse = port.warehouse || {};
  world.log(`Invested ${cost} gold in a warehouse at ${port.name}.`, 'trade');
  world.events?.emit?.('invest', { portId, cost });
  return { ok: true, cost };
}

export function warehouseDeposit(world, portId, goodId, qty) {
  const port = world.ports[portId], ship = world.ship;
  if (!port?.warehouseInvested) return { ok: false, reason: 'No warehouse here' };
  qty = Math.min(Math.floor(qty), ship.cargo?.[goodId] || 0);
  const stored = Object.values(port.warehouse).reduce((a, b) => a + b, 0);
  qty = Math.min(qty, ECONOMY.warehouseCapacity - stored);
  if (qty <= 0) return { ok: false, reason: 'Warehouse full' };
  ship.cargo[goodId] -= qty;
  if (ship.cargo[goodId] <= 0) delete ship.cargo[goodId];
  port.warehouse[goodId] = (port.warehouse[goodId] || 0) + qty;
  return { ok: true, qty };
}
export function warehouseWithdraw(world, portId, goodId, qty) {
  const port = world.ports[portId], ship = world.ship;
  if (!port?.warehouseInvested) return { ok: false, reason: 'No warehouse here' };
  const good = GOOD_BY_ID.get(goodId);
  qty = Math.min(Math.floor(qty), port.warehouse[goodId] || 0, Math.floor(cargoFree(ship) / (good?.weight || 1)));
  if (qty <= 0) return { ok: false, reason: 'Nothing to load' };
  port.warehouse[goodId] -= qty;
  if (port.warehouse[goodId] <= 0) delete port.warehouse[goodId];
  ship.cargo[goodId] = (ship.cargo[goodId] || 0) + qty;
  return { ok: true, qty };
}

// ---- Automated trade routes (AI captains) ----
export function createTradeRoute(world, { from, to, goodId, shipClass = 'fluyt', captain = 'Captain Hale' }) {
  const fromPort = world.ports[from], toPort = world.ports[to];
  if (!fromPort || !toPort) return { ok: false, reason: 'Unknown port' };
  const cls = SHIP_BY_ID.get(shipClass);
  const cost = (cls?.price ?? 3000) * 0.8;
  if (world.player.gold < cost) return { ok: false, reason: `Need ${Math.round(cost)} gold to buy a ship for the route` };
  world.player.gold -= cost;
  world.tradeRoutes = world.tradeRoutes || [];
  const route = {
    id: `route_${world.tradeRoutes.length + 1}`,
    from, to, goodId, shipClass, captain,
    qty: holdFor(goodId, shipClass),
    runs: 0, profit: 0, active: true, lastRunDay: world.time.totalDays,
  };
  world.tradeRoutes.push(route);
  world.log(`${captain} will run ${goodId} from ${fromPort.name} to ${toPort.name}.`, 'trade');
  return { ok: true, route, cost };
}

/** Freight a hired captain can fill for you: sixteen units or about nine hundred gold's worth, the rest of the hold being other people's. One passage carries no more than one quay can spare and the other wants, whatever the hold would take. And what it costs in wages. */
export const holdFor = (goodId, shipClass = 'fluyt') => Math.min(16, Math.floor((SHIP_BY_ID.get(shipClass)?.cargo ?? 100) / 2 / (GOOD_BY_ID.get(goodId)?.weight || 1)));
export const ladingOf = (from, to, goodId, qty) => Math.max(1, Math.round(Math.min(qty, 16, 900 / Math.max(1, priceFor(from, goodId, 'buy')), (from.market[goodId]?.stock || 0) * 0.08, (to.market[goodId]?.target || 0) * 0.04)));
export const routeWages = (qty) => Math.round(qty * 0.8 + 40);
const ROUTE_LOSS = 0.05;
export function tradeRouteTick(world, days) {
  const routes = world.tradeRoutes || [];
  for (const r of routes) {
    if (!r.active) continue;
    if (world.time.totalDays - r.lastRunDay < 10) continue;
    r.lastRunDay = world.time.totalDays;
    const from = world.ports[r.from], to = world.ports[r.to];
    if (!from || !to) continue;
    if (contrabandAt(from).has(r.goodId) || contrabandAt(to).has(r.goodId)) { r.runs++; r.note = 'Lying idle: the goods are forbidden now'; continue; }
    const n = ladingOf(from, to, r.goodId, r.qty);
    if (world.rng.next() < ROUTE_LOSS) { // the sea takes its share of other people's captains too: the lading she had, not the hold she might have filled
      const loss = Math.min(world.player.gold, Math.round(priceFor(from, r.goodId, 'buy') * n)); world.player.gold -= loss; r.profit -= loss; r.runs++; r.note = 'Plundered on the last run'; world.log(`${r.captain} was plundered off ${to.name}. It cost you ${loss} gold.`, 'trade'); world.events?.emit?.('routeLoss', { route: r, loss }); continue;
    }
    r.note = null;
    const buy = priceFor(from, r.goodId, 'buy');
    const sell = priceFor(to, r.goodId, 'sell');
    const gross = Math.max(0, (sell - buy) * n);
    const wages = routeWages(r.qty);
    const profit = Math.round(gross - wages);
    r.runs++;
    r.profit += profit;
    world.player.gold = Math.max(0, world.player.gold + profit);
    world.player.stats.goldEarned += Math.max(0, profit);
    if (profit > 0) world.events?.emit?.('routeProfit', { route: r, profit });
    // The route itself moves prices.
    to.market[r.goodId] && (to.market[r.goodId].stock += n);
    from.market[r.goodId] && (from.market[r.goodId].stock -= Math.min(n, from.market[r.goodId].stock));
    recomputePrices(from, world); recomputePrices(to, world);
  }
}

export function bestTradeGoods(world, portId, limit = 3) {
  const port = world.ports[portId];
  if (!port) return [];
  return GOODS
    .map((g) => ({ good: g, price: priceFor(port, g.id, 'buy'), stock: port.market[g.id].stock }))
    .filter((x) => x.stock > 4)
    .sort((a, b) => (a.price / a.good.base) - (b.price / b.good.base))
    .slice(0, limit);
}

// Demand report for the market UI: where a good sells dearest.
export function bestSellPorts(world, goodId, limit = 4) {
  return Object.values(world.ports)
    .map((p) => ({ port: p, price: priceFor(p, goodId, 'sell') }))
    .sort((a, b) => b.price - a.price)
    .slice(0, limit);
}

const TRADE_RENOWN = 1.25;
export const WEALTH_MILESTONES = [10000, 50000, 150000, 400000, 1000000, 2500000];
const WEALTH_FAME = [2, 4, 6, 10, 14, 18];

export function awardWealthMilestones(world) {
  const p = world.player;
  p.stats.wealthAwards = p.stats.wealthAwards || [];
  let gained = 0;
  for (let i = 0; i < WEALTH_MILESTONES.length; i++) {
    if (fortune(p) >= WEALTH_MILESTONES[i] && !p.stats.wealthAwards.includes(WEALTH_MILESTONES[i])) {
      p.stats.wealthAwards.push(WEALTH_MILESTONES[i]);
      gained += WEALTH_FAME[i];
    }
  }
  if (gained) world.awardFame(gained, `A fortune of ${fmtShort(fortune(p))} gold`);
  return gained;
}

function fmtShort(n) { return n >= 1000 ? `${Math.round(n / 1000)}k` : String(n); }

export function availabilityForShipyard(world, port) {
  const year = world.time.year;
  return [...SHIP_BY_ID.values()]
    .filter((s) => s.eraMin <= year && s.nations.some((n) => n === port.owner || n === port.nation || n === 'all'))
    .sort((a, b) => a.price - b.price);
}

export function itemStock(port) {
  // Ports with wealth 3-4 stock the finer things.
  const rngish = (id) => (Math.abs(hashCode(port.id + id)) % 100) / 100;
  return [...ITEM_BY_ID.values()].filter((i) => {
    if (i.type === 'map' || i.type === 'treasure' || i.unique) return false;
    if (i.price > 2000) return port.wealth >= 3;
    if (i.price > 800) return port.wealth >= 2 || rngish(i.id) > 0.5;
    return rngish(i.id) > 0.25;
  });
}

/** What the chandler has on the counter: tools, instruments, disguises and presents. */
export function sundriesStock(port) {
  return itemStock(port).filter((i) => ['tool', 'instrument', 'disguise', 'social', 'curio', 'gift'].includes(i.type) || i.id === 'grenado');
}

export function buyItem(world, portId, itemId) {
  const port = world.ports[portId], item = port && sundriesStock(port).find((i) => i.id === itemId), p = world.player;
  if (!item) return { ok: false, reason: 'Not sold here' };
  if (p.items[itemId] > 0 && !['gift', 'weapon'].includes(item.type)) return { ok: false, reason: 'You already own one' };
  if (p.gold < item.price) return { ok: false, reason: 'Not enough gold' };
  p.gold -= item.price; p.items[itemId] = (p.items[itemId] || 0) + 1;
  return { ok: true, item };
}

function hashCode(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}

export function daughtersForPort(portId) {
  return DAUGHTERS.filter((d) => d.port === portId);
}

export function neutralNations() { return NATIONS.filter((n) => n !== 'Pirate' && n !== 'Native'); }
