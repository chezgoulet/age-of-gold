// What the captain has done, as towns remember it: a landing beaten off, a gaol emptied, a hoard raised, a lost
// city walked in. Each leaves a mark on the place it touched, and the talk of it spreads from there.
import { clamp } from '../core/rng.js';
import { factionsAtWar, spawnSpecial } from './politics.js';
import { CROWNS } from './standing.js';
import { PORTS, SHIP_BY_ID } from './content.js';
import { portPosition } from './geography.js';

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

/** Her fighting strength as a seaman would judge it over the rail: guns, and how much ship is left to carry them. */
const might = (s) => (SHIP_BY_ID.get(s.shipClass || s.classId)?.maxGuns ?? 8) * clamp((s.hull ?? 1) / Math.max(1, s.hullMax || s.hull || 1), 0.15, 1) + (s.crew ?? 20) / 12;
/** Her own people's nearest harbour, where she will run with what she knows. */
function refuge(world, e) {
  let best = null, d = 1e12; for (const p of PORTS) { const port = world.ports[p.id]; if (port?.owner !== e.nation) continue; const at = portPosition(p), q = Math.hypot(at.x - e.x, at.z - e.z); if (q < d) { d = q; best = port; } } return best;
}
/** A ship you fired on has got away. She makes her own harbour and tells them who did it, and the watch there looks harder at strangers. */
export function escaped(world, e) {
  if (!e?.wronged || !CROWNS.includes(e.nation)) return null; const port = refuge(world, e); if (!port) return null;
  port.suspicion = clamp((port.suspicion || 0) + 0.25, 0, 1.5); e.goalPort = port.id; remember(world, 'escaped', port.id, e.name);
  world.log(`${e.name} got away from you, and will carry the tale to ${port.name}.`, 'navy'); return port;
}
/** You have broken off and run. From a stronger ship the hands call it seamanship; from a weaker one they call it something else. */
export function brokeOff(world, e) {
  const ship = world.ship; if (!ship || !e) return null; const odds = might(e) / Math.max(1, might(ship)), was = ship.morale ?? 60, by = odds > 1.25 ? 3 : odds < 0.7 ? -6 : 0;
  ship.morale = clamp(was + by, 0, 100); if (e.kind === 'nemesis') { const port = nearestTown(world, e); if (port) remember(world, 'ran', port.id, e.name); } return { by, odds };
}
function nearestTown(world, e) { let best = null, d = 1e12; for (const p of PORTS) { const port = world.ports[p.id], at = portPosition(p), q = Math.hypot(at.x - e.x, at.z - e.z); if (port && port.type !== 'village' && q < d) { d = q; best = port; } } return best; }

const OFFICIAL = { delivery: 1, bounty: 2, rescue: 2, escort: 3, intercept: 3, hunt: 3, conquest: 4 }; // what a crown thinks a commission is worth; cellars, charts and ruins are no business of hers
const BLAMELESS = new Set(['There is nothing left there to take.', 'Somebody else took the town first.']);
/** A commission kept or broken. Whoever signed it remembers, and so does the harbour. Returns the change in standing. */
export function word(world, q, kept) {
  const port = world.ports[q.origin], worth = OFFICIAL[q.type]; if (!port || !worth || q.envoy || (!kept && BLAMELESS.has(q.failReason))) return 0;
  const by = CROWNS.includes(port.owner) ? (kept ? worth : -(worth + 2)) : 0; if (by) world.addReputation(port.owner, by);
  if (!kept || worth > 1) remember(world, kept ? 'kept' : 'broken', port.id); return by;
}
