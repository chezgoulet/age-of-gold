// A fort does not wait for a landing. It fires on any flag it is at war with,
// and on pirates, once they are near enough and it can see them.
import { portPosition, islandReach } from './geography.js';
import { unwelcome } from './settlements.js';
import { factionsAtWar } from './politics.js';

export const FORT = { reach: 170, dark: 60, every: 11, warn: 6 };

/** How far out from the shore this fort can hurt somebody just now. Zero when it has no guns. */
export const reachOf = (world, port) => (!(port.fortLevel > 0) || world.flags.burned?.[port.id] || !port.isPort || port.owner === 'Pirate' ? 0 : (world.isNight() || world.weather.storm > 0.4 ? FORT.dark : FORT.reach) * (0.8 + port.fortLevel * 0.1));
/** Distance from the edge of the town's own water to a ship. */
export function offing(port, at) { const p = portPosition(port); return Math.hypot(at.x - p.x, at.z - p.z) - islandReach(port, Math.atan2(at.z - p.z, at.x - p.x)); }
export function enemyOfTown(world, port, e) { return !e.engaged && !e.special && !e.convoy && e.nation !== port.owner && (e.kind === 'pirate' || (e.kind === 'navy' && factionsAtWar(world, port.owner, e.nation))); }

/** One shoot: how many guns, and how many balls strike. A ship under way is hard to hit. */
export function salvo(world, port, { range, speed = 0, rng = world.rng }) {
  const guns = 2 + port.fortLevel, far = Math.min(1, Math.max(0, range) / Math.max(1, FORT.reach)), chance = Math.max(0.05, 0.42 - far * 0.24 - Math.min(0.16, speed * 0.018)); let hits = 0;
  for (let i = 0; i < guns; i++) if (rng.next() < chance) hits++; return { guns, hits, damage: hits * (5 + port.fortLevel * 1.5) };
}

/** Which forts fire this tick, at whom. The first shot at the captain is a warning across his bows. */
export function fortTick(world, at, dt, { playerIn = true } = {}) {
  const out = []; if (!at) return out; const F = (world._forts ||= {});
  for (const port of Object.values(world.ports)) {
    const p = portPosition(port); if (Math.abs(p.x - at.x) > 1400 || Math.abs(p.z - at.z) > 1400) continue; const reach = reachOf(world, port); if (!reach) continue;
    const f = F[port.id] ||= { t: 0, warned: -1e9 }; f.t = Math.max(0, f.t - dt); if (f.t > 0) continue;
    const near = offing(port, at);
    if (playerIn && near < reach && unwelcome(world, port)) {
      const now = world.time.totalDays, warn = now - f.warned > 1; f.warned = now; f.t = warn ? FORT.warn : FORT.every; out.push({ port, at, player: true, warn, range: near }); continue;
    }
    const e = (world.entities || []).find((q) => q.alive && !q.sunk && enemyOfTown(world, port, q) && offing(port, q) < reach); if (e) { f.t = FORT.every; out.push({ port, at: e, entity: e, range: offing(port, e) }); }
  }
  return out;
}
