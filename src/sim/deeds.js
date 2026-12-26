// What the captain has done, as towns remember it: a landing beaten off, a gaol emptied, a hoard raised, a lost
// city walked in. Each leaves a mark on the place it touched, and the talk of it spreads from there.
import { clamp } from '../core/rng.js';
import { factionsAtWar, spawnSpecial } from './politics.js';
import { CROWNS } from './standing.js';

const KEPT = 12, TALK = 150, TRAVEL = 5; // days a story is told, and days it takes to reach the neighbours

/** Writes a deed down. `portId` is the town it belongs to. */
export function remember(world, kind, portId, name = '') {
  const list = (world.flags.deeds ||= []); list.push({ kind, portId, name, day: world.time.totalDays }); if (list.length > KEPT) list.shift();
}

/** The deeds a town is still talking about: its own at once, a neighbour's when a boat has brought them. */
export function deedsHeard(world, port, neighbours = []) {
  const now = world.time.totalDays, by = new Set(neighbours.map((p) => p.id));
  return (world.flags.deeds || []).filter((d) => now - d.day < TALK && (d.portId === port.id || (by.has(d.portId) && now - d.day >= TRAVEL))).map((d) => ({ ...d, here: d.portId === port.id, town: world.ports[d.portId] }));
}

/** A landing that failed. The dead stay dead on both sides, the crown minds, and it sends for more men by sea, where they can be met. */
export function repulsed(world, portId, fallen = 0) {
  const port = world.ports[portId]; if (!port) return null;
  const owner = port.owner, before = port.garrison || 0, lost = Math.round(before * 0.6 * clamp(fallen, 0, 1));
  port.garrison = Math.max(12, before - lost); port.suspicion = clamp((port.suspicion || 0) + 0.5, 0, 1.5); port.unrest = clamp((port.unrest || 0) + 0.12, 0, 1);
  let relief = null;
  if (CROWNS.includes(owner)) {
    world.addReputation(owner, -12); for (const n of CROWNS) if (n !== owner && factionsAtWar(world, n, owner)) world.addReputation(n, lost > 15 ? 3 : 1);
    if (lost > 15) relief = spawnSpecial(world, 'troops', owner, null, { goal: port, force: true });
  }
  remember(world, 'repulsed', portId);
  world.log(`You were beaten off at ${port.name}. ${lost ? `The garrison buried ${lost}.` : 'The garrison lost nobody worth the name.'}`, 'battle');
  return { lost, relief };
}

/** Somebody has been let out of the gaol by night: the town finds the door open in the morning, alarm or no alarm. */
export function gaolbreak(world, portId, name = '') { const port = world.ports[portId]; if (!port) return; port.suspicion = clamp((port.suspicion || 0) + 0.2, 0, 1.5); remember(world, 'gaol', portId, name); }

/** Gold out of the ground brings diggers, and diggers must eat: the nearest harbour does well out of it. */
export function found(world, kind, port, name) { if (!port) return; port.prosperity = clamp((port.prosperity ?? 0.6) + (kind === 'city' ? 0.12 : 0.04), 0, 1.2); remember(world, kind, port.id, name); }

const OFFICIAL = { delivery: 1, bounty: 2, rescue: 2, escort: 3, intercept: 3, hunt: 3, conquest: 4 }; // what a crown thinks a commission is worth; cellars, charts and ruins are no business of hers
const BLAMELESS = new Set(['There is nothing left there to take.', 'Somebody else took the town first.']);
/** A commission kept or broken. Whoever signed it remembers, and so does the harbour. Returns the change in standing. */
export function word(world, q, kept) {
  const port = world.ports[q.origin], worth = OFFICIAL[q.type]; if (!port || !worth || q.envoy || (!kept && BLAMELESS.has(q.failReason))) return 0;
  const by = CROWNS.includes(port.owner) ? (kept ? worth : -(worth + 2)) : 0; if (by) world.addReputation(port.owner, by);
  if (!kept || worth > 1) remember(world, kept ? 'kept' : 'broken', port.id); return by;
}
