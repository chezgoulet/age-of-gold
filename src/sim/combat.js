// Naval combat: shot selection, damage model, sinking, prizes, boarding
// resolution and fleet management. Ballistic travel is rendered, but every
// hit is resolved here so the simulation stays deterministic.
import { carryCompany } from './company.js';
import { clamp } from '../core/rng.js';
import { SHIP } from './config.js';
import { SHIP_BY_ID, ITEM_BY_ID } from './content.js';
import { crewFightPower, crewCasualties } from './crew.js';

export const SHOT_TYPES = {
  round: { id: 'round', name: 'Round Shot', desc: 'Smashes hull and guns.', hull: 1, sails: 0.15, crew: 0.15, powder: 1 },
  chain: { id: 'chain', name: 'Chain Shot', desc: 'Shreds sails and rigging.', hull: 0.2, sails: 1, crew: 0.3, powder: 0.8 },
  grape: { id: 'grape', name: 'Grape Shot', desc: 'Sweeps the enemy deck.', hull: 0.06, sails: 0.15, crew: 1, powder: 0.7 },
};

/** What her rig can still do: torn canvas and lost masts cost way. */
export function rigFactor(ship) { return (0.3 + 0.7 * clamp(ship?.sails ?? 1, 0, 1)) * (ship?.mastDown ? 0.55 : 1); }

export function shipClassOf(ship) { return SHIP_BY_ID.get(ship?.classId || ship?.shipClass) || SHIP_BY_ID.get('sloop'); }

/** Guns still on their carriages. Something can always be got to bear. */
export function gunsLeft(ship) { const n = shipClassOf(ship).maxGuns; return n ? Math.max(Math.ceil(n * 0.3), n - Math.ceil(ship?.gunsLost || 0)) : 0; }

export function effectiveStats(ship, modifiers = {}, wind = null) {
  const cls = shipClassOf(ship);
  const m = modifiers || {};
  const sailFactor = [0, 0.55, 1][ship?.sailState ?? 2] ?? 1;
  let windFactor = 1;
  if (wind && ship?.heading != null) {
    const rel = Math.abs(normalizeAngle(ship.heading - wind.dir));
    windFactor = 0.55 + 0.45 * Math.cos(rel);
    if (rel > 2.2) windFactor = 0.35;
    windFactor += m.windward || 0;
  }
  const hullFactor = 0.6 + 0.4 * clamp((ship?.hull ?? 100) / Math.max(1, ship?.hullMax ?? 100), 0, 1);
  return {
    speed: cls.speed * SHIP.knotsToUnits * sailFactor * (0.65 + windFactor * 0.35) * (1 + (m.speed || 0)) * hullFactor,
    turn: cls.turn * (1 + (m.turn || 0)) * (0.7 + 0.3 * sailFactor),
    guns: cls.maxGuns,
    crewCap: ship?.crewMax ?? cls.maxCrew,
    cargo: cls.cargo,
    reload: Math.max(1.2, SHIP.reloadSeconds * (1 - (m.reload || 0))),
    accuracy: clamp(0.55 + (m.accuracy || 0), 0.2, 0.98),
    damage: 1 + (m.damage || 0),
  };
}

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** How a ball flying along `bearing` meets a hull lying on `heading`: square on, glancing off the slope of her side, or end to end. */
export function strikeAngle(bearing, heading) {
  if (bearing == null || heading == null) return 'square';
  const c = Math.cos(bearing - heading);
  return c > 0.88 ? 'stern' : c < -0.88 ? 'bow' : Math.abs(c) > 0.62 ? 'glancing' : 'square';
}
// A stern is glass and gingerbread, and nothing behind it stops a ball for the length of the gun deck.
const STRIKE = { square: { hull: 1, crew: 1, guns: 1, oak: 1 }, glancing: { hull: 0.72, crew: 0.8, guns: 0.7, oak: 1.2 }, bow: { hull: 0.9, crew: 1.2, guns: 1.5, oak: 0.8, sweep: 0.25 }, stern: { hull: 1.2, crew: 1.3, guns: 2.2, oak: 0.35, sweep: 0.5 } }; // sweep: men down per ball that runs the deck

/** Does the shot go through? 1 = clean through; below that it lodges or bounces. Near guns punch, thick oak resists. */
export function penetration(range, maxRange, armor = 0, angle = 'square') {
  const punch = 1.5 * (1 - 0.8 * clamp(range / Math.max(1, maxRange), 0, 1)), oak = (0.45 + armor / 34) * STRIKE[angle].oak;
  return clamp(punch / oak, 0.6, 1);
}

// Resolve a broadside. `shots` is the number of guns bearing.
export function resolveBroadside(world, shooter, target, shotType = 'round', opts = {}) {
  const type = SHOT_TYPES[shotType] || SHOT_TYPES.round;
  const shooterStats = effectiveStats(shooter, opts.modifiers || {}, opts.wind);
  const targetStats = effectiveStats(target, {}, opts.wind);
  const range = opts.range ?? 100;
  const maxRange = SHIP.cannonRange * (1 + (opts.modifiers?.range || 0));
  const rangeFactor = clamp(1 - range / maxRange, 0.15, 1);
  const accuracy = clamp(shooterStats.accuracy * (0.55 + rangeFactor * 0.6), 0.05, 0.98);
  const count = Math.max(0, Math.floor(opts.shots ?? shooterStats.guns));
  if (count === 0) return { hits: 0, damage: 0, misses: 0, sunk: false };
  let hits = 0, raw = 0, low = 0, rig = 0;
  if (opts.landed) for (const l of opts.landed) { // real shot: what counts is where each ball went in
    hits++; if (l.zone === 'low') low++; if (l.zone === 'rig') rig++;
    raw += (20 + (opts.rng?.float?.(0, 8) ?? 4)) * rangeFactor * (l.zone === 'rig' ? (shotType === 'chain' ? 1 : 0.25) : shotType === 'chain' ? 0.6 : 1);
  } else for (let i = 0; i < count; i++) {
    if ((opts.rng?.next?.() ?? Math.random()) < accuracy) {
      hits++;
      raw += (20 + (opts.rng?.float?.(0, 8) ?? Math.random() * 8)) * rangeFactor;
    }
  }
  const mods = opts.modifiers || {};
  const base = raw * shooterStats.damage * (opts.scale ?? 1)
    * (range < maxRange * 0.25 ? 1 + (mods.pointBlank || 0) : 1)
    * (LINE.has(shipClassOf(shooter).id) ? 1 + (mods.lineDamage || 0) : 1);
  const angle = strikeAngle(opts.bearing, target.heading), through = shotType === 'round' ? penetration(range, maxRange, shipClassOf(target).armor, angle) : 1;
  if (!hits && opts.landed) return { hits: 0, misses: count, damage: 0, sunk: false, hull: 0, sails: 0, crew: 0, destroyedGuns: 0, alight: false, mast: false, angle, through, low, rig };
  const applied = applyDamage(world, target, base, shotType, { ...opts, targetStats, strike: STRIKE[angle], through, hits });
  if (hits && shotType === 'round' && opts.landed) {
    if (low) target.flooding = Math.min(1, (target.flooding || 0) + low * 0.9 / Math.max(6, shipClassOf(target).maxGuns * 0.8)); // holed between wind and water
    if (rig) { target.sails = clamp((target.sails ?? 1) - rig * 0.014, 0, 1); applied.sails += rig * 0.014; if (!target.mastDown && (opts.rng?.next?.() ?? 1) < rig * 0.035) target.mastDown = applied.mast = true; }
  }
  const sunk = (target.hull ?? 1) <= 0;
  const alight = shotType === 'round' && hits > 0 && mods.fire > 0 && !sunk && (opts.rng?.next?.() ?? Math.random()) < mods.fire;
  if (alight) setAlight(target, 10 + mods.fire * 20);
  return {
    hits, misses: count - hits, damage: Math.round(applied.total), sunk,
    hull: Math.round(applied.hull), sails: applied.sails, crew: Math.round(applied.crew),
    destroyedGuns: applied.guns, alight, mast: !!applied.mast, angle, through, low, rig,
  };
}

const LINE = new Set(['ship_of_the_line', 'first_rate', 'war_galleon']);

export function setAlight(ship, seconds) { ship.burning = Math.max(ship.burning || 0, seconds); }

/** Fire and flooding work on after the guns fall silent. Returns hull lost. */
export function hullTick(ship, dt) {
  if (!ship || !(ship.hull > 0)) return 0;
  const max = ship.hullMax || ship.hull, before = ship.hull; let lost = 0;
  if (ship.burning > 0) { ship.burning = Math.max(0, ship.burning - dt); lost += max * 0.006 * dt; }
  if (ship.flooding > 0) { lost += max * 0.01 * ship.flooding * dt; ship.flooding = Math.max(0, ship.flooding - 0.03 * dt); }
  ship.hull = Math.max(1, before - lost); // the crew always wins in the end, at a price
  return before - ship.hull;
}

export function applyDamage(world, target, amount, shotType = 'round', opts = {}) {
  const type = SHOT_TYPES[shotType] || SHOT_TYPES.round;
  const out = { hull: 0, sails: 0, crew: 0, guns: 0, total: 0 };
  if (!target || (target.hull ?? 0) <= 0) return out;
  const cls = shipClassOf(target);
  const armor = cls.armor || 0, strike = opts.strike || STRIKE.square, through = opts.through ?? 1;
  const hullDamage = Math.max(1, amount * type.hull * (1 - clamp(armor / 60, 0, 0.55)) * strike.hull * through);
  target.hull = Math.max(0, (target.hull ?? 1) - hullDamage);
  out.hull = hullDamage;
  if (type.sails > 0) {
    const sailDamage = clamp(amount * type.sails * 0.0016, 0, 0.12) * (shotType === 'chain' ? 1 + (opts.modifiers?.chain || 0) : 1);
    target.sails = clamp((target.sails ?? 1) - sailDamage, 0, 1);
    out.sails = sailDamage;
    if ((opts.rng?.next?.() ?? Math.random()) < (shotType === 'chain' ? 0.1 : 0.035) && !target.mastDown) { target.mastDown = true; out.mast = true; }
  }
  if (type.crew > 0) {
    const casualtyMod = 1 - (opts.casualtyReduction || 0), swept = shotType === 'chain' ? 0 : (strike.sweep || 0) * (opts.hits || 0) * casualtyMod;
    const killed = Math.min(target.crew ?? 0, Math.round(swept + amount * type.crew * 0.028 * strike.crew * through * casualtyMod * (shotType === 'grape' ? 1 + (opts.modifiers?.grape || 0) : 1) * (0.6 + (opts.rng?.next?.() ?? Math.random()) * 0.8)));
    target.crew = Math.max(0, (target.crew ?? 0) - killed);
    out.crew = killed;
  }
  if (shotType === 'round') { // the more balls come aboard, the more carriages are knocked over
    const destroyed = Math.min(gunsLeft(target) - Math.ceil(cls.maxGuns * 0.3), Math.floor((opts.hits ?? 2.5) * 0.07 * strike.guns + (opts.rng?.next?.() ?? Math.random())));
    if (destroyed > 0) { target.gunsLost = (target.gunsLost || 0) + destroyed; out.guns = destroyed; }
  }
  if (target.hull <= 0) {
    target.sinking = true;
    target.sinkTimer = 0;
    if (world?.events) world.events.emit('shipSunk', { ship: target });
  }
  out.total = hullDamage + out.crew * 3 + out.sails * 400;
  return out;
}

export function canBoard(attacker, defender, dist) {
  if (!attacker || !defender) return false;
  if (dist > SHIP.grappleRange) return false;
  if ((defender.crew ?? 0) <= 0) return false;
  if ((defender.hull ?? 1) > shipClassOf(defender).hull * 0.8) return false;
  return true;
}

// Crew-vs-crew melee. The player's duel outcome modifies this result.
export function resolveBoarding(world, attacker, defender, { duelVictory = null, modifiers = {}, rng = null, stunned = false } = {}) {
  const r = rng || world.rng;
  const atk = crewFightPower(attacker, modifiers) * (0.85 + r.next() * 0.3);
  const def = crewFightPower(defender, {}) * (0.85 + r.next() * 0.3) * 1.05 * (stunned ? 0.82 : 1);
  const atkLossRatio = clamp(def / Math.max(1, atk + def), 0.08, 0.7);
  const defLossRatio = clamp(atk / Math.max(1, atk + def), 0.08, 0.7);
  const atkLoss = Math.max(0, Math.round((attacker.crew || 0) * atkLossRatio * 0.55));
  const defLoss = Math.max(0, Math.round((defender.crew || 0) * defLossRatio * 0.6));
  crewCasualties(attacker, atkLoss, r);
  defender.crew = Math.max(0, defender.crew - defLoss);
  let captured;
  if (duelVictory === true) captured = true;
  else if (duelVictory === false) captured = false;
  else captured = atk > def && (defender.crew ?? 0) < (attacker.crew ?? 0);
  if (captured) defender.captured = true;
  return { captured, atkLoss, defLoss, atkStrength: Math.round(atk), defStrength: Math.round(def) };
}

/** What taking or sinking her is worth in talk, against the size of the ship that did it. */
export function deedWorth(world, enemy) { const a = SHIP_BY_ID.get(enemy.classId || enemy.shipClass)?.maxGuns || 4, b = SHIP_BY_ID.get(world.ship?.classId)?.maxGuns || 4; return clamp(Math.sqrt(a / b), 0.5, 1.6); }

export function salvageShip(world, enemy, { playerWon = true } = {}) {
  const cls = SHIP_BY_ID.get(enemy.classId || enemy.shipClass);
  const gold = Math.round((enemy.valuable ?? (cls?.price ?? 1000) * 0.12) * (playerWon ? 1 : 0));
  const cargo = enemy.cargo || {};
  const loot = { gold, cargo: {}, items: [] };
  if (playerWon) {
    world.player.gold += gold;
    world.player.stats.goldEarned += gold;
    const ship = world.ship; if (ship) ship.plunder = (ship.plunder || 0) + gold;
    for (const [id, qty] of Object.entries(cargo)) {
      const free = SHIP_BY_ID.get(ship.classId).cargo - Object.entries(ship.cargo).reduce((s, [, q]) => s + q, 0);
      const take = Math.min(qty, Math.max(0, free));
      if (take > 0) { ship.cargo[id] = (ship.cargo[id] || 0) + take; loot.cargo[id] = take; }
    }
    if (enemy.kind === 'pirate' || enemy.kind === 'navy' || enemy.kind === 'nemesis') {
      world.player.stats.shipsSunk++;
      world.awardFame(1.5 * deedWorth(world, enemy), `Sank ${enemy.name || 'an enemy ship'}`, 'sunk');
    }
    if (enemy.special === 'immigrant') world.events.emit('worldEvent', { text: 'The immigrant ship is lost. A colony will feel it.' });
  }
  return loot;
}

export function addPrizeToFleet(world, enemy) {
  const cls = SHIP_BY_ID.get(enemy.classId || enemy.shipClass);
  if (!cls) return { ok: false };
  if (world.fleet.length >= 8) return { ok: false, reason: 'Fleet is full' };
  const prize = {
    id: enemy.id || `prize_${world.fleet.length + 1}`,
    classId: enemy.classId || enemy.shipClass,
    name: enemy.name || cls.name,
    hull: Math.max(1, Math.round(enemy.hull ?? cls.hull)),
    hullMax: cls.hull,
    sails: enemy.sails ?? 1,
    crew: Math.max(1, Math.round((enemy.crew ?? cls.maxCrew) * 0.3)),
    crewMax: cls.maxCrew,
    cargo: enemy.cargo || {},
    upgrades: [],
    specialists: {},
    morale: 55, food: 10,
  };
  world.fleet.push(prize);
  world.player.stats.shipsCaptured++;
  world.awardFame(3 * deedWorth(world, enemy), `Took ${prize.name} as a prize`, 'prize');
  world.log(`${prize.name} joins your fleet as a prize.`, 'navy');
  return { ok: true, prize };
}

export function sellPrize(world, index) {
  const prize = world.fleet[index];
  if (!prize) return { ok: false };
  if (prize.order === 'cruise') return { ok: false, reason: 'She is away cruising' };
  const cls = SHIP_BY_ID.get(prize.classId);
  if (prize.master) { (world.ship.hands ||= []).push(prize.master); delete prize.master; } // her people come back to you, as many as there is room for
  world.ship.crew = Math.min(world.ship.crewMax || 99, world.ship.crew + (prize.sent || 0));
  const value = Math.round((cls?.price ?? 1000) * 0.32 * (prize.hull / Math.max(1, prize.hullMax)));
  world.player.gold += value;
  world.fleet.splice(index, 1);
  world.log(`Sold ${prize.name} for ${value} gold.`, 'navy');
  return { ok: true, value };
}

export function switchFlagship(world, index) {
  const prize = world.fleet[index];
  if (!prize) return { ok: false };
  const old = world.ship;
  world.fleet.splice(index, 1);
  if (prize.order === 'cruise') { world.fleet.splice(index, 0, prize); return { ok: false, reason: 'She is away cruising' }; }
  carryCompany(old, prize); world.fleet.push(old);
  world.ship = prize;
  world.log(`You take command of ${prize.name}.`, 'navy');
  return { ok: true };
}

export function repairCost(ship) {
  const cls = shipClassOf(ship);
  const missing = clamp(1 - (ship.hull ?? 0) / Math.max(1, ship.hullMax ?? cls.hull), 0, 1);
  return Math.round(cls.hull * 0.7 * missing + Math.ceil(ship.gunsLost || 0) * 18) + 20;
}

export function repairShip(world, ship = world.ship) {
  const cost = repairCost(ship);
  if (world.player.gold < cost) return { ok: false, reason: `Need ${cost} gold` };
  world.player.gold -= cost;
  const cls = shipClassOf(ship);
  ship.hull = cls.hull * (1 + 0.0);
  ship.hullMax = cls.hull;
  ship.sails = 1;
  ship.flooding = 0;
  ship.mastDown = false; ship.gunsLost = 0;
  return { ok: true, cost };
}

export function fitUpgrade(world, itemId) {
  const item = ITEM_BY_ID.get(itemId);
  const ship = world.ship;
  if (!item || item.type !== 'upgrade') return { ok: false, reason: 'Not a ship upgrade' };
  if ((ship.upgrades || []).includes(itemId)) return { ok: false, reason: 'Already fitted' };
  if (world.player.gold < item.price) return { ok: false, reason: 'Not enough gold' };
  world.player.gold -= item.price;
  ship.upgrades = [...(ship.upgrades || []), itemId];
  if (item.effect?.crewCap) ship.crewMax = Math.round(ship.crewMax * (1 + item.effect.crewCap));
  world.log(`Fitted ${item.name} to ${ship.name}.`, 'navy');
  return { ok: true, item };
}

export function buyShip(world, classId, portId = world.flags.atPort) {
  const cls = SHIP_BY_ID.get(classId);
  if (!cls) return { ok: false, reason: 'Unknown ship' };
  const port = world.ports[portId];
  const price = Math.round(cls.price * (1 + (port?.wealth ?? 2) * 0.04));
  if (world.player.gold < price) return { ok: false, reason: `Need ${price} gold` };
  world.player.gold -= price;
  const old = world.ship;
  const newShip = {
    id: `ship_${Math.floor(world.rng.next() * 1e9)}`,
    classId: cls.id, name: cls.name,
    hull: cls.hull, hullMax: cls.hull, sails: 1, sailsMax: 1,
    crew: Math.min(cls.maxCrew, Math.max(old?.crew ?? 10, 10)),
    crewMax: cls.maxCrew, food: old ? 0 : 10, morale: old?.morale ?? 65,
    powder: old?.powder ?? 20, shot: old?.shot ?? 20,
    cargo: old?.cargo ?? {}, upgrades: [], specialists: {},
    gold: 0, sailState: 2, reload: 0, flooding: 0,
  };
  if (old) old.name = `${old.name} (prize)`;
  if (old) { newShip.crew = 0; carryCompany(old, newShip); world.fleet.push(old); }
  world.ship = newShip;
  world.log(`Bought ${cls.name} at ${port?.name ?? 'port'} for ${price} gold.`, 'navy');
  return { ok: true, ship: newShip, price };
}

export function damageReport(ship) {
  const cls = shipClassOf(ship);
  return {
    hull: Math.round(ship.hull), hullMax: ship.hullMax || cls.hull,
    hullPct: Math.round((ship.hull / Math.max(1, ship.hullMax || cls.hull)) * 100),
    sailsPct: Math.round((ship.sails ?? 1) * 100),
    crew: ship.crew, crewMax: ship.crewMax || cls.maxCrew, guns: gunsLeft(ship), gunsMax: cls.maxGuns,
    sinking: !!ship.sinking,
  };
}
