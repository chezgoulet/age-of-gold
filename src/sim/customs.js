// A customs boarding: the officer comes to the captain, who has to choose.
import { clamp } from '../core/rng.js';
import { ECONOMY } from './config.js';
import { GOOD_BY_ID } from './content.js';

export function customsStop(world, port) {
  if (port.isHaven || port.owner === 'Pirate' || port.owner === 'Native' || port.type === 'village') return null;
  const goods = Object.entries(world.ship?.cargo || {}).filter(([id, n]) => ECONOMY.contraband.includes(id) && n > 0).map(([id, qty]) => ({ id, qty, name: GOOD_BY_ID.get(id)?.name || id, value: Math.round(qty * (port.market[id]?.price || GOOD_BY_ID.get(id)?.base || 10)) }));
  if (!goods.length) return null;
  const risk = clamp(0.22 + goods.length * 0.08 + (port.suspicion || 0) * 0.3 + (port.policy === 'warrant' ? 0.4 : 0), 0, 0.95);
  if (world.rng.next() >= risk) return null;
  const value = goods.reduce((s, g) => s + g.value, 0), tons = goods.reduce((s, g) => s + g.qty, 0), greed = world.rng.float(0.2, 0.95);
  return {
    goods, value, duty: Math.max(40, Math.round(value * 0.35)), bribe: Math.max(30, Math.round(value * (0.12 + greed * 0.12) * (1 - (world.modifiers?.bribe || 0)))), greed,
    // Small parcels hide well; a hold full of powder does not.
    hide: clamp(0.72 - tons * 0.012 + (world.modifiers?.haggle || 0) * 0.5 - (port.suspicion || 0) * 0.25, 0.08, 0.85),
  };
}

export function customsChoice(world, port, stop, choice) {
  const p = world.player, seize = () => { for (const g of stop.goods) delete world.ship.cargo[g.id]; };
  const pay = (n) => { const x = Math.min(p.gold, n); p.gold -= x; port.treasury = (port.treasury || 0) + x; return x; };
  if (choice === 'declare') {
    if (p.gold < stop.duty) { seize(); return { ok: false, text: 'You cannot meet the duty. The cargo goes ashore under guard, and you keep your neck.' }; }
    pay(stop.duty); return { ok: true, text: `Duty paid: ${stop.duty} gold. The officer stamps your papers and wishes you good trading.` };
  }
  if (choice === 'bribe') {
    if (p.gold < stop.bribe) return customsChoice(world, port, stop, 'refuse');
    if (world.rng.next() < 0.25 + stop.greed * 0.7 + (world.modifiers?.bribe || 0) * 0.4) { p.gold -= stop.bribe; return { ok: true, text: `${stop.bribe} gold changes hands in a hymn book. The officer finds nothing but ballast.` }; }
    pay(stop.bribe); seize(); port.suspicion = clamp(port.suspicion + 0.3, 0, 1.5); world.addReputation?.(port.owner, -10);
    return { ok: false, text: 'An honest officer! The coin is evidence now, the cargo is seized, and your name goes in the book.' };
  }
  if (choice === 'hide') {
    if (world.rng.next() < stop.hide) { port.suspicion = clamp(port.suspicion + 0.1, 0, 1.5); return { ok: true, text: 'They sound the casks, tap the bulkheads and go home smelling of bilge. Nothing found.' }; }
    const fine = pay(Math.round(stop.value * 0.5) + 150); seize(); port.suspicion = clamp(port.suspicion + 0.35, 0, 1.5); world.addReputation?.(port.owner, -8);
    return { ok: false, text: `Behind the false bulkhead, of course. The cargo is seized and you are fined ${fine} gold.` };
  }
  port.suspicion = clamp(port.suspicion + 0.25, 0, 1.5); world.addReputation?.(port.owner, -4);
  return { ok: false, leave: true, text: 'You decline the honour. The boats are up and the anchor is home before the whistle blows.' };
}
