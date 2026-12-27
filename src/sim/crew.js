// Crew simulation: hiring, food, spoilage, wages, morale, specialists and
// mutiny. Morale is a slow variable with role-played causes, not a random
// failure switch.
import { favour } from './honours.js';
import { clamp } from '../core/rng.js';
import { CREW } from './config.js';
import { musterHands, buryHands } from './hands.js';

/** Tired and hungry people fight and work badly. */
export function crewVigour(ship) { return (1 - Math.min(100, ship?.fatigue || 0) * 0.0035) * (ship && ship.food != null && ship.food <= 0.001 ? 0.8 : 1); }
export function tire(ship, n) { if (ship) ship.fatigue = clamp((ship.fatigue || 0) + n, 0, 100); }

/** Forty in the hundred of what was taken at sea goes to the people who took it. */
export function shareDue(ship) { return Math.round((ship?.plunder || 0) * 0.4); }
export function sharePlunder(world) {
  const ship = world.ship, due = shareDue(ship); if (due <= 0) return { ok: false, reason: 'There is nothing to share out' };
  if (world.player.gold < due) return { ok: false, reason: `Need ${due} gold` };
  world.player.gold -= due; const each = due / Math.max(1, ship.crew), lift = clamp(6 + each * 0.35, 6, 35);
  ship.plunder = 0; ship.unshared = 0; for (const h of ship.hands || []) h.loyalty = clamp(h.loyalty + lift * 0.7, 0, 100);
  adjustMorale(world, lift, `Shares paid at the capstan: ${due} gold, about ${Math.max(1, Math.round(each))} a head.`);
  return { ok: true, due, lift };
}

export const SPECIALISTS = [
  { id: 'cooper', name: 'Cooper', hire: 260, wage: 24, desc: 'Halves food spoilage.', effect: { spoilage: 0.5 } },
  { id: 'cook', name: 'Cook', hire: 220, wage: 20, desc: '+10% food efficiency; better meals lift morale.', effect: { morale: 8, food: 0.1 } },
  { id: 'surgeon', name: 'Surgeon', hire: 420, wage: 32, desc: 'Wounded and fevered hands mend 40% faster, and more of them live.', effect: { heal: 0.4 } },
  { id: 'gunner', name: 'Gunner', hire: 480, wage: 36, desc: '+12% reload speed and accuracy.', effect: { reload: 0.12, accuracy: 0.12 } },
  { id: 'navigator', name: 'Navigator', hire: 440, wage: 30, desc: '+8% speed and better windward sailing.', effect: { speed: 0.08, windward: 0.08 } },
  { id: 'carpenter', name: 'Carpenter', hire: 380, wage: 28, desc: 'Repairs hull between fights and limits flooding.', effect: { repair: 0.5, flooding: 0.25 } },
  { id: 'quartermaster', name: 'Quartermaster', hire: 340, wage: 26, desc: 'Better prices ashore (+6% haggle).', effect: { haggle: 0.06 } },
  { id: 'musician', name: 'Musician', hire: 200, wage: 16, desc: 'Sea shanties steadily raise morale.', effect: { morale: 5 } },
];

export const SPECIALIST_BY_ID = new Map(SPECIALISTS.map((s) => [s.id, s]));

export function specialistEffect(ship, key) {
  let total = 0;
  for (const id of Object.keys(ship?.specialists || {})) {
    const s = SPECIALIST_BY_ID.get(id);
    if (s?.effect?.[key]) total += s.effect[key];
  }
  return total;
}

export function maxCrew(ship, modifiers = {}) {
  const base = ship.crewMax || 20;
  return Math.round(base * (1 + (modifiers.crewCap || 0)));
}

/** What a seaman asks to sign on here. A great name costs less to serve under. */
export const handPrice = (world, port) => Math.max(8, Math.round((30 + (port?.wealth ?? 2) * 12) * (1 - favour(world, port?.owner).hands)));
export function hireCrew(world, n = 5, portId = world.flags.atPort) {
  const ship = world.ship;
  if (!ship) return { ok: false, reason: 'No ship' };
  const cap = maxCrew(ship, world.modifiers);
  n = Math.min(n, cap - ship.crew);
  if (n <= 0) return { ok: false, reason: 'The ship is already full' };
  const port = world.ports[portId];
  if (port && port.recruits != null) { n = Math.min(n, Math.floor(port.recruits)); if (n <= 0) return { ok: false, reason: 'Nobody else will sign on here this week' }; }
  const cost = n * handPrice(world, port);
  if (world.player.gold < cost) return { ok: false, reason: `Need ${cost} gold` };
  world.player.gold -= cost;
  ship.crew += n; if (port?.recruits != null) port.recruits -= n;
  ship.morale = clamp(ship.morale + 2, 0, 100);
  world.log(`${n} hands signed the articles at ${port?.name ?? 'sea'} for ${cost} gold.`, 'crew');
  world.events.emit('crew', { hired: n, cost });
  return { ok: true, hired: n, cost };
}

export function dismissSpecialist(world, id) {
  if (world.ship?.specialists?.[id]) { delete world.ship.specialists[id]; return { ok: true }; }
  return { ok: false };
}

// Called once per simulated day; returns a list of notable events.
/** `days` are nights at sea; `span` is how many calendar days each one stands for in food and wages. */
/** Calendar days the stores will last, with what the cook can draw from the hold. */
export function storesDays(ship, modifiers = {}) {
  const eat = Math.max(0.001, (ship?.crew || 1) * CREW.foodPerCrewPerDay * (1 - clamp(modifiers.food || 0, 0, 0.5)));
  return Math.floor(((ship?.food || 0) + (ship?.cargo?.food || 0)) / eat);
}

/** Out of the fight, all hands turn to with spare canvas and tarred sailcloth: enough to limp to a yard within a minute or two, and no more. True when it is done. */
export const LIMP = { sails: 0.6, hull: 0.2 };
export function jury(ship, days) {
  const max = ship.hullMax || 1, sails = ship.sails ?? 1; if (sails >= LIMP.sails && ship.hull >= max * LIMP.hull || ship.hull <= 0) return false;
  if (sails < LIMP.sails) ship.sails = Math.min(LIMP.sails, sails + 1.2 * days);
  if (ship.hull < max * LIMP.hull) ship.hull = Math.min(max * LIMP.hull, ship.hull + max * 0.6 * days);
  return (ship.sails ?? 1) >= LIMP.sails && ship.hull >= max * LIMP.hull;
}

export function crewTick(world, days = 1, span = 1) {
  const ship = world.ship;
  if (!ship) return [];
  const events = [];
  const crew = Math.max(0, ship.crew);
  const modifiers = world.modifiers;
  const thrift = clamp(modifiers.food || 0, 0, 0.5);
  const spoilageRate = CREW.spoilagePerDay * (1 - clamp(modifiers.spoilage || 0, 0, 0.85));
  const eat = crew * CREW.foodPerCrewPerDay * (1 - thrift) * days * span;
  // Provisions in the hold are provisions: the cook broaches a cask when the stores run low.
  if ((ship.food || 0) < eat * 2 && ship.cargo?.food > 0) {
    const draw = Math.min(ship.cargo.food, Math.max(1, Math.ceil(eat * 4))), basis = ship.costBasis?.food;
    if (basis) ship.costBasis.food = basis * (1 - draw / ship.cargo.food);
    ship.cargo.food -= draw; if (ship.cargo.food <= 0) delete ship.cargo.food; ship.food = (ship.food || 0) + draw;
  }
  const food = ship.food || 0;
  ship.food = Math.max(0, food - eat);
  if (ship.food > 0) ship.food = Math.max(0, ship.food - ship.food * spoilageRate * days);
  const hungry = ship.food <= 0.001 && crew > 0;

  const left = storesDays(ship, modifiers);
  if (left > 60) ship.shortWarned = false;
  else if (!ship.shortWarned && crew > 0) { ship.shortWarned = true; world.log(`The cook reports stores for ${left} days.`, 'crew'); world.events.emit('stores', { days: left }); }

  // Wages are paid in arrears, monthly.
  world._wageClock = (world._wageClock || 0) + days * span;
  if (world._wageClock >= 30) {
    world._wageClock -= 30;
    const wage = Math.round(crew * CREW.wagesPerCrewPerMonth + Object.entries(ship.specialists || {}).reduce((s, [id, e]) => s + (e?.wage ?? SPECIALIST_BY_ID.get(id)?.wage ?? 0), 0) + (world.fleet || []).reduce((n, p) => n + (p.order === 'cruise' ? 0 : (p.crew || 0) * CREW.wagesPerCrewPerMonth), 0)); // everybody who draws pay, in every ship
    if (world.player.gold >= wage) {
      world.player.gold -= wage; ship.owed = 0;
      events.push({ type: 'wages', gold: wage });
    } else {
      ship.morale = clamp(ship.morale - 12, 0, 100); ship.owed = (ship.owed || 0) + 1;
      events.push({ type: 'unpaid', gold: wage });
      world.log('The crew went unpaid this month. They are not pleased.', 'crew');
    }
  }

  // Morale.
  let moraleDelta = 0;
  if (hungry) moraleDelta -= 2.5 * days;
  else if (ship.food < crew * CREW.foodPerCrewPerDay * 5 * span) moraleDelta -= 0.4 * days;
  if (ship.morale < 40) moraleDelta -= 0.15 * days;
  if (ship.goldCache && ship.goldCache >= crew * CREW.cacheGoldPerCrew) moraleDelta += 0.25 * days;
  const musician = ship.specialists?.musician;
  if (musician) moraleDelta += 0.15 * days;
  if (!hungry && ship.morale < 60 && !(ship.owed > 0) && !(ship.unshared > 20)) moraleDelta += 0.7 * days; // fed and paid, men get over most things
  ship.morale = clamp(ship.morale + moraleDelta + (modifiers.morale || 0) * 0.02 * days, 0, 100);

  // How a sour ship comes to mutiny, step by step, is in company.js (troubleTick).

  // Sleep, shore and shares.
  tire(ship, (world.flags?.atPort ? -40 : -12) * days);
  if (ship.plunder > 0) { ship.unshared = (ship.unshared || 0) + days; if (ship.unshared > 20) ship.morale = clamp(ship.morale - Math.min(1.2, ship.plunder / Math.max(1, crew) / 60) * days, 0, 100); }
  for (const h of musterHands(ship, world.rng)) h.loyalty = clamp(h.loyalty + (ship.morale - 50) * 0.02 * days, 0, 100);
  if (ship.fallen?.length) { const f = ship.fallen.splice(0); world.log(`Sewn into their hammocks and given to the sea: ${f.map((h) => `${h.name} of ${h.from}, ${h.trade.toLowerCase()}`).join('; ')}.`, 'crew'); }
  if (world.flags?.atPort && ship.morale < 40) { const gone = (ship.hands || []).find((h) => h.loyalty < 15); if (gone && ship.crew > 4) { ship.hands = ship.hands.filter((h) => h !== gone); ship.crew--; world.log(`${gone.name} went ashore and did not come back.`, 'crew'); } }
  if (ship.gunsLost > 0) ship.gunsLost = Math.max(0, ship.gunsLost - days * 1.5 * (1 + (modifiers.repair || 0))); // the carpenter gets them back on their carriages
  if (ship.mastDown) { ship.jury = (ship.jury || 0) + days * (1 + (modifiers.repair || 0)); if (ship.jury >= 1) { ship.mastDown = false; ship.jury = 0; world.log('A jury mast is stepped. She will do until a yard can see to her.', 'crew'); } }
  if ((ship.sails ?? 1) < 0.8) ship.sails = Math.min(0.8, ship.sails + 0.06 * days);

  // The sick berth: wounded and fevered hands mend a few at a time, more of them under a good surgeon.
  const heal = Math.max(0, modifiers.heal || 0);
  if (ship.wounded > 0) {
    const out = Math.min(ship.wounded, Math.max(0.5, ship.wounded * 0.14) * (1 + heal) * days);
    ship.wounded -= out; if (ship.wounded < 0.05) ship.wounded = 0;
    ship._mending = (ship._mending || 0) + out * clamp(0.6 + heal * 0.35, 0, 1);
    const back = Math.min(Math.floor(ship._mending), Math.max(0, (ship.crewMax || 20) - ship.crew));
    ship._mending -= Math.floor(ship._mending); if (back > 0) { ship.crew += back; events.push({ type: 'healed', count: back }); }
  }
  // Fever finds crowded, hungry and miserable ships first.
  if (crew > 6 && !modifiers.epidemic) {
    const risk = 0.006 * (hungry ? 3 : 1) * (ship.morale < 40 ? 1.8 : 1) * (world.flags?.atPort ? 1.5 : 1) * clamp(1 - (modifiers.disease || 0), 0, 1) * days;
    if (world.rng.next() < risk) {
      const sick = Math.max(1, Math.round(crew * 0.12)); ship.crew = Math.max(1, ship.crew - sick); ship.wounded = (ship.wounded || 0) + sick;
      events.push({ type: 'fever', count: sick }); world.log(`Fever below decks. ${sick} hands are in the sick berth.`, 'crew');
    }
  }
  // A carpenter keeps her patched at sea, short of what a yard can do.
  if (modifiers.repair && ship.hullMax && ship.hull < ship.hullMax * 0.85) ship.hull = Math.min(ship.hullMax * 0.85, ship.hull + ship.hullMax * 0.06 * modifiers.repair * days);
  return events;
}

/** Of the hands struck down, some are dead and some are carried below to mend. */
export function crewCasualties(ship, lost, rng) {
  const n = Math.min(ship?.crew || 0, Math.max(0, Math.round(lost))); if (!n) return 0;
  buryHands(ship, n, ship.crew, rng); ship.crew -= n; ship.wounded = (ship.wounded || 0) + n * 0.45; ship.mourned = Math.min(1, (ship.mourned || 0) + n / Math.max(6, ship.crew + n)); return n;
}

export function adjustMorale(world, delta, reason) {
  if (!world.ship) return;
  world.ship.morale = clamp(world.ship.morale + delta, 0, 100);
  if (reason) world.log(reason, 'crew');
  world.events.emit('morale', { value: world.ship.morale, delta });
}

export function buyRound(world, cost = 120) {
  if (world.player.gold < cost) return { ok: false, reason: 'Not enough gold' };
  world.player.gold -= cost;
  adjustMorale(world, 10, 'A round of rum for the crew.');
  return { ok: true };
}

export function setGoldCache(world, amount) {
  const ship = world.ship;
  if (!ship) return { ok: false };
  amount = Math.max(0, Math.floor(amount)); const delta = amount - (ship.goldCache || 0);
  if (delta > 0 && world.player.gold < delta) return { ok: false, reason: 'Not enough gold' };
  world.player.gold -= delta; // taking it out puts it back in your pocket
  ship.goldCache = amount;
  return { ok: true, cache: amount };
}

export function crewFightPower(ship, modifiers = {}) {
  const crew = ship?.crew || 0;
  const morale = ship?.morale ?? 50;
  return crew * (0.5 + morale / 100) * (1 + (modifiers.crewFight || 0)) * crewVigour(ship);
}

export function crewReport(ship, modifiers = {}) {
  const spec = Object.keys(ship?.specialists || {});
  return {
    crew: ship?.crew ?? 0,
    max: maxCrew(ship, modifiers),
    morale: Math.round(ship?.morale ?? 0),
    food: +(ship?.food ?? 0).toFixed(1),
    foodDays: storesDays(ship, modifiers),
    specialists: spec,
    mutinyRisk: ship && ship.morale < CREW.mutinyThreshold ? 'high' : ship && ship.morale < 45 ? 'brewing' : 'low',
    wages: Math.round((ship?.crew || 0) * CREW.wagesPerCrewPerMonth),
  };
}
