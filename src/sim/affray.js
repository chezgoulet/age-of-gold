// Drawing steel in somebody else's town. The first blow costs you their good
// opinion; after that the watch comes, and it has to be answered.
import { CROWNS } from './standing.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const AFFRAY = { reach: 1.9, hear: 60, cool: 25, far: 45 };

/** A townsman or a guard has been hit. `guard` counts double. */
export function struck(world, port, { guard = false, shot = false } = {}) {
  const a = (port.affray ||= { heat: 0, day: world.time.totalDays }); if (world.time.totalDays - a.day > 30) a.heat = 0; a.day = world.time.totalDays;
  const first = a.heat === 0; a.heat = Math.min(8, a.heat + 1 + (guard ? 1 : 0) + (shot ? 1 : 0));
  port.suspicion = clamp((port.suspicion || 0) + (guard ? 0.2 : 0.12) + (shot ? 0.06 : 0), 0, 1.5);
  if (CROWNS.includes(port.owner)) world.addReputation(port.owner, -(guard ? 4 : 2) - (shot ? 1 : 0));
  return { first, heat: a.heat, watch: true };
}
/** What the sergeant will take to have seen nothing. */
export const fineFor = (world, port) => Math.max(60, Math.round((port.affray?.heat || 1) * 110 * (1 - (world.modifiers?.bribe || 0)) / 10) * 10);
export function payFine(world, port) { const fee = fineFor(world, port); if (world.player.gold < fee) return { ok: false, reason: 'Not enough gold.' }; world.player.gold -= fee; port.affray = null; return { ok: true, fee }; }
/** Cut your way out, or be put in the cells. */
export function resisted(world, port, won) {
  port.suspicion = clamp((port.suspicion || 0) + 0.3, 0, 1.5); if (CROWNS.includes(port.owner)) world.addReputation(port.owner, won ? -8 : -3);
  if (won) { (port.affray ||= { heat: 0 }).heat = 6; port.affray.day = world.time.totalDays; return null; }
  port.affray = null; const taken = Math.floor(world.player.gold * 0.25); world.player.gold -= taken; return { taken, days: 2 };
}
