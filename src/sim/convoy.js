// Ships that a commission has put to sea. A merchant under the captain's care
// keeps his company all the way to her port, and draws what such ships draw; a
// courier carries a letter somebody would pay to have stopped, and will not wait.
import { portPosition, islandReach, toOpenWater } from './geography.js';
import { classFor } from './fleets.js';

export const CONVOY = { near: 420, lost: 900, raids: [0.3, 0.65] };
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const find = (world, id) => id != null && world.entities.find((e) => e.id === id && e.alive);

/** She is waiting outside when you come off the quay. */
export function startConvoy(world, q) {
  const p = world.playerPos || { x: 2000, z: 1400 }, to = portPosition(world.ports[q.dest]), d = gap(p, to) || 1, at = toOpenWater({ x: p.x + (to.x - p.x) / d * 110 + 40, z: p.z + (to.z - p.z) / d * 110 });
  const e = world.ai.spawnShip({ kind: 'merchant', nation: world.ports[q.origin].owner, ...at, name: q.targetName, goalPort: q.dest });
  e.convoy = q.id; e.ai.mode = 'convoy'; q.escortEntityId = e.id; q.run = Math.max(400, gap(e, to)); q.raids = 0;
  q.deadlineDays = Math.max(q.deadlineDays, Math.ceil(q.run / 1100) + 6); return e;
}
export function startCourier(world, q) {
  const p = world.playerPos || { x: 2000, z: 1400 }, to = portPosition(world.ports[q.dest]), d = gap(p, to) || 1, out = Math.min(560, d * 0.5), nation = world.ports[q.dest].owner;
  const e = world.ai.spawnShip({ kind: 'navy', nation, ...toOpenWater({ x: p.x + (to.x - p.x) / d * out, z: p.z + (to.z - p.z) / d * out }), classId: classFor('smuggler', nation, world.time.year, world.rng), name: q.targetName, goalPort: q.dest, valuable: 900 });
  e.courier = q.id; e.ai.mode = 'convoy'; q.targetEntityId = e.id; return e;
}
/** The contract is over, one way or another: she is an ordinary ship again. */
export function release(world, q) { for (const e of world.entities) { if (e.convoy !== q.id && e.courier !== q.id) continue; e.convoy = e.courier = null; if (e.ai?.mode === 'convoy') e.ai.mode = e.kind === 'navy' ? 'patrol' : 'trade'; } }

/** Where she steers and how hard, for AIDirector.move. */
export function commissioned(world, e) {
  const to = portPosition(world.ports[e.goalPort]), p = world.playerPos, at = world.flags.atPort, out = { x: to.x, z: to.z, k: 1, port: e.goalPort };
  if (!p) return out;
  if (e.round && world.time.totalDays < e.round.until) { const d = gap(e, to) || 1, s = e.round.side * 700; out.x = e.x + (to.z - e.z) / d * s; out.z = e.z - (to.x - e.x) / d * s; }
  if (e.courier) { out.k = at ? 0 : 0.7; return out; } // nobody sails before you have had a chance to follow
  if (at === e.goalPort) return out; if (at) { out.k = 0; return out; }
  const d = gap(e, p), astern = gap(p, to) > gap(e, to); // you are behind her
  if (astern) out.k = d > CONVOY.lost ? 0 : d > CONVOY.near ? 0.35 : 0.9;
  return out;
}

/** One look at a convoy or a courier. Returns null, { done } or { failed: why }. */
export function convoyTick(world, q) {
  const escort = q.type === 'escort', e = find(world, escort ? q.escortEntityId : q.targetEntityId);
  if (!e) return escort ? { failed: 'The ship you swore to protect was lost.' } : null;
  if (escort) e.convoy = q.id; else if (e.courier !== q.id) return null;
  if (escort && e.robbed) return { failed: `${e.name} was stripped to the ballast in your care.` };
  if (e.ai && !e.struck && e.ai.mode !== 'convoy') { e.ai.mode = 'convoy'; e.ai.foe = null; } if (e.goalPort !== q.dest) e.goalPort = q.dest;
  const port = world.ports[q.dest], to = portPosition(port), left = gap(e, to);
  const now = world.time.totalDays; if (left < (e.best ?? Infinity) - 30) { e.best = left; e.bestDay = now; } else if (now - e.bestDay > 0.25) { e.round = { side: -(e.round?.side || -1), until: now + 0.22 }; e.bestDay = now; } // two islands can turn her back and forth for ever: stand well out and try again
  if (left < islandReach(port) + 130 && !e.engaged) return escort ? { done: true } : { failed: 'The letter was delivered.' };
  if (!escort || world.flags.atPort || !world.playerPos) return null;
  const d = gap(e, world.playerPos), stray = d > CONVOY.lost; if (stray !== !!q.stray) { q.stray = stray; if (stray) world.events.emit('convoy', { text: `${e.name} has lost sight of you.`, bad: true }); }
  if (q.raids < Math.min(CONVOY.raids.length, (q.risk || 2)) && 1 - left / (q.run || left) > CONVOY.raids[q.raids] && d < 1200) {
    q.raids++; const a = Math.atan2(to.x - e.x, to.z - e.z) + world.rng.float(-0.9, 0.9);
    const r = world.ai.spawnShip({ kind: 'pirate', nation: 'Pirate', ...toOpenWater({ x: e.x + Math.sin(a) * 640, z: e.z + Math.cos(a) * 640 }) }); r.ai.mode = 'chase'; r.ai.foe = e.id;
    world.events.emit('convoy', { text: `${e.name} is signalling. A pirate, and coming for her!`, bad: true }); world.log(`Pirates came for ${e.name}.`, 'navy');
  }
  return null;
}
