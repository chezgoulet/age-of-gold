// Four-crown political simulation. Wars start and end without the player.
// Ports change hands, wealth and defences shift, and special ships physically
// cross the map carrying immigrants, troops, governors and declarations of war.
import { theNation, TheNation } from './nations.js';
import { classFor } from './fleets.js';
import { clamp } from '../core/rng.js';
import { NEMESES } from './content.js';
import { portPosition, toOpenWater } from './geography.js';
import { TIME, WORLD } from './config.js';
import { grieve, overWhat, nextWar, heat, affairsTick } from './affairs.js';
import { serve } from './honours.js';
import { fledgling } from './firstvoyage.js';
import { officer } from './officers.js';

const EMPIRES = ['England', 'France', 'Spain', 'Netherlands'];
/** Politics runs on its own quick clock: so many of its days go by in one night of the captain's. */
export const POLITICS_NIGHT = TIME.secondsPerDay / 4 * TIME.politicsDays;
/** Where ships from home come over the edge of the chart. */
export const EUROPE = { x: WORLD.xMax - 120, z: WORLD.zMax * 0.68 };
const pair = (a, b) => [a, b].sort().join('|');
export const dated = (world, a, b) => !!world.politics.dated?.includes(pair(a, b));

export function initPolitics(era, rng) {
  const reputations = {};
  for (const n of EMPIRES) reputations[n] = 0;
  const wars = (era?.wars || []).map(([a, b]) => [a, b]);
  return {
    reputations,
    wars,
    tension: 0.25,
    lastEventDay: 0, dated: wars.map(([a, b]) => pair(a, b)), // wars that history will end; the rest burn out by themselves
    warHistory: wars.map(([a, b]) => ({ day: 0, year: era?.startYear ?? 1680, a, b, action: 'war' })),
    standings: { ...(era?.strength || {}) },
  };
}

export function factionsAtWar(world, a, b) {
  if (!a || !b || a === b) return false;
  return world.politics.wars.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}

export function declareWar(world, a, b, { dated = false, text = null } = {}) {
  if (!a || !b || a === b) return false;
  if (factionsAtWar(world, a, b)) { if (dated && !world.politics.dated?.includes(pair(a, b))) { (world.politics.dated ||= []).push(pair(a, b)); if (text) world.log(text, 'politics'); } return false; } // a quarrel that has become the real thing
  world.politics.wars.push([a, b]); if (dated) (world.politics.dated ||= []).push(pair(a, b));
  world.politics.tension = clamp(world.politics.tension + 0.2, 0, 1);
  world.politics.warHistory.push({ day: world.time.totalDays, year: world.time.year, a, b, action: 'war' });
  world.events.emit('worldEvent', { text: text || `${TheNation(a)} and ${theNation(b)} are at war, over ${overWhat(world, a, b)}. Every flag is a question now.`, kind: 'war' });
  world.log(text || `${TheNation(a)} declares war on ${theNation(b)}, over ${overWhat(world, a, b)}.`, 'politics'); grieve(world, a, b, 25);
  return true;
}

/** At a peace the towns taken go back to whoever had them, unless the captain took them himself: nobody has asked him. */
function handBack(world, a, b) {
  for (const p of Object.values(world.ports)) {
    const from = p.heldFrom; if (!from || pair(from, p.owner) !== pair(a, b) || world.flags?.atPort === p.id) continue;
    p.heldFrom = null; if (p.playerGovernor) continue; p.owner = p.nation = from; p.governor = officer(p.id, from, world.time.year, p.stage); p.blockade = false; p.history.push({ day: world.time.totalDays, year: world.time.year, owner: from, note: 'Returned at the peace' });
    world.events.emit('worldEvent', { text: `${p.name} goes back to ${theNation(from)}, less the sugar works.`, kind: 'capture', portId: p.id, owner: from }); world.log(`${p.name} is returned to ${theNation(from)}.`, 'politics');
  }
}
export function makePeace(world, a, b, { text = null } = {}) {
  const before = world.politics.wars.length;
  world.politics.wars = world.politics.wars.filter(([x, y]) => !((x === a && y === b) || (x === b && y === a)));
  if (world.politics.wars.length === before) return false;
  world.politics.tension = clamp(world.politics.tension - 0.15, 0, 1); world.politics.dated = (world.politics.dated || []).filter((k) => k !== pair(a, b));
  world.politics.warHistory.push({ day: world.time.totalDays, year: world.time.year, a, b, action: 'peace' });
  world.events.emit('worldEvent', { text: text || `${TheNation(a)} and ${theNation(b)} have made peace.` });
  world.log(text || `${a} and ${b} make peace.`, 'politics'); handBack(world, a, b); grieve(world, a, b, -45);
  return true;
}

export function randomPort(world, nation) {
  const list = Object.values(world.ports).filter((p) => p.nation === nation && p.isPort);
  if (!list.length) return null;
  return list[Math.floor(world.rng.next() * list.length)];
}

export function politicsTick(world, days = 1) {
  const p = world.politics;
  const rng = world.rng, night = days / POLITICS_NIGHT; // the rates below are for one night; a year is forty-five
  p.tension = clamp(p.tension + rng.gauss(0, 0.03) * days, 0, 1);

  // War and peace. The great wars keep the dates in history.js; this is the quarrelling in between.
  affairsTick(world, night);
  if (rng.next() < 0.009 * night * (0.6 + p.tension) * heat(world)) {
    const [a, b] = nextWar(world) || []; // the sorest quarrel breaks first
    if (a && !factionsAtWar(world, a, b) && p.wars.length < 2 && !world.entities.some((e) => e.alive && e.kind === 'war_declaration')) {
      // War waits on the ship that carries it: stop her, and it never comes.
      const goal = randomPort(world, b);
      if (!goal || !spawnSpecial(world, 'war_declaration', a, null, { goal, foe: b, force: true })) declareWar(world, a, b);
    }
  }
  const loose = p.wars.filter(([a, b]) => !p.dated?.includes(pair(a, b)));
  if (loose.length && rng.next() < 0.012 * night) {
    const [a, b] = loose[Math.floor(rng.next() * loose.length)];
    makePeace(world, a, b);
  }

  // What was taken in a passing quarrel is seldom kept: whoever lost it comes back for it.
  for (const q of Object.values(world.ports)) if (q.heldFrom && q.id !== world.flags?.atPort && !q.playerGovernor && factionsAtWar(world, q.heldFrom, q.owner) && rng.next() < 0.025 * night) capturePort(world, q.id, q.heldFrom, { note: 'Retaken' });

  // Ports change hands.
  for (const [a, b] of p.wars) {
    if (rng.next() > 0.022 * night) continue;
    const targetPort = randomPort(world, rng.next() < 0.5 ? b : a);
    if (!targetPort) continue;
    const attacker = targetPort.nation === a ? b : a;
    // Empires overreach, and a nation down to its last harbours fights for them.
    const held = (n) => Object.values(world.ports).filter((q) => q.owner === n && q.isPort).length;
    const power = (p.standings[attacker] || 3) * 1.2 + rng.float(0, 3) - Math.max(0, held(attacker) - 18) * 0.35;
    const defence = targetPort.defense + targetPort.garrison / 90 + rng.float(0, 2) + Math.max(0, 6 - held(targetPort.nation)) * 0.7;
    if (targetPort.id === world.flags?.atPort) continue;
    // Few towns are worth the men it takes to keep them: the strong places are only robbed.
    if (power > defence && targetPort.wealth < 4) {
      capturePort(world, targetPort.id, attacker, { player: false, note: 'Taken in war' });
    } else {
      targetPort.garrison = Math.max(10, targetPort.garrison - Math.round(rng.float(5, 25)));
      targetPort.unrest = clamp(targetPort.unrest + 0.1, 0, 1);
    }
  }

  // Special ships.
  if (rng.next() < 1.9 * night) {
    const kinds = ['immigrant', 'troops', 'pirate', 'governor', 'immigrant', 'troops'];
    const kind = kinds[Math.floor(rng.next() * kinds.length)];
    spawnSpecial(world, kind);
  }

  // Governor moods drift with port prosperity.
  for (const port of Object.values(world.ports)) {
    port.governorMood = clamp(port.governorMood + (port.prosperity - 0.6) * 0.05 * days + rng.gauss(0, 0.02), 0, 1);
  }

  p.lastEventDay = world.time.totalDays;
}

export function spawnSpecial(world, kind, nation = null, from = null, { goal: aim = null, foe = null, force = false } = {}) {
  const specials = world.entities.filter((e) => e.alive && e.special);
  if (specials.length >= 12 && !force) return null;
  const rng = world.rng;
  const flag = nation || EMPIRES[Math.floor(rng.next() * EMPIRES.length)], origin = from || randomPort(world, flag) || { id: null, nation: flag };
  const enemies = EMPIRES.filter((n) => n !== origin.nation);
  const goal = aim || (kind === 'pirate'
    ? randomPort(world, enemies[Math.floor(rng.next() * enemies.length)])
    : randomPort(world, origin.nation));
  if (!goal || goal.id === origin.id) return null;
  const start = origin.id ? portPosition(origin) : EUROPE; // a crown with no harbour out here sends from home
  const names = {
    immigrant: 'The Hopewell', troops: 'The King\u2019s Own', pirate: 'The Black Gull',
    governor: 'The Viceroy\u2019s Barge', war_declaration: 'The Post Rider',
  };
  const e = world.spawnEntity({
    kind, nation: kind === 'pirate' ? 'Pirate' : origin.nation,
    shipClass: classFor(kind === 'immigrant' || kind === 'war_declaration' ? 'settlers' : kind, origin.nation, world.time.year, rng),
    name: names[kind] || 'A Strange Sail',
    goalPort: goal.id, originPort: origin.id, foe,
    ...toOpenWater({ x: start.x + rng.float(-30, 30), z: start.z + rng.float(-30, 30) }),
    heading: 0, hull: kind === 'pirate' ? 320 : 200, hullMax: kind === 'pirate' ? 320 : 200,
    crew: kind === 'pirate' ? 55 : 24, crewMax: kind === 'pirate' ? 60 : 40,
    sails: 1, speed: 20, special: kind,
    valuable: kind === 'governor' ? 2500 : kind === 'troops' ? 900 : 400,
    message: {
      immigrant: 'An immigrant ship is carrying settlers to a colony.',
      troops: 'A troop transport is bound for a garrison.',
      pirate: `A pirate raider is stalking ${goal.name}.`,
      governor: 'A new governor is travelling to take office.',
      war_declaration: foe ? `A dispatch ship carries war from ${origin.nation} to ${goal.name}. Stop her, and there is no war.` : 'A dispatch rider carries a declaration of war.',
    }[kind],
    target: null, ai: { mode: 'travel', timer: 0 }, spawnedDay: world.time.totalDays,
  });
  world.events.emit('specialShip', { id: e.id, kind, name: e.name, goal: goal.name, message: e.message });
  return e;
}

/** Put a ship of state to sea on a particular errand. `from` is a port, or null for Europe; `goal` a port, or null to go home. */
export function launch(world, { kind, nation, from = null, goal = null, name = 'A Strange Sail', cls = null, message = '', crew = 40, gold = 400, cargo = null, pace = 26 }) {
  const at = from ? portPosition(from) : EUROPE, rng = world.rng, shipClass = cls || classFor(kind === 'immigrant' ? 'settlers' : kind === 'raiders' ? 'pirate' : kind === 'armada' ? 'navy' : kind, nation, world.time.year, rng);
  if (goal && from?.id === goal.id) return null;
  const hull = { treasure: 900, armada: 620, raiders: 380 }[kind] || 220;
  const e = world.spawnEntity({
    kind, special: kind, nation, shipClass, name, goalPort: goal?.id || null, originPort: from?.id || null, bound: goal ? null : { ...EUROPE }, foe: null, ...toOpenWater({ x: at.x + rng.float(-30, 30), z: at.z + rng.float(-30, 30) }), heading: 0,
    hull, hullMax: hull, crew, crewMax: Math.round(crew * 1.2), sails: 1, speed: pace, pace, valuable: gold, gold: Math.round(gold * 0.4), cargo: cargo || {}, message, target: null, ai: { mode: 'travel', timer: 0 }, spawnedDay: world.time.totalDays,
  });
  world.events.emit('specialShip', { id: e.id, kind, name, goal: goal?.name || 'home', message }); return e;
}

export function capturePort(world, portId, newOwner, { player = false, note = '', quiet = false, keep = false } = {}) {
  const port = world.ports[portId];
  if (!port) return null;
  const old = port.owner;
  port.owner = newOwner; port.shared = port.shared === newOwner ? null : port.shared;
  port.heldFrom = player || keep || !EMPIRES.includes(old) || !EMPIRES.includes(newOwner) ? null : port.heldFrom === newOwner ? null : port.heldFrom || old; // what a peace may undo
  port.nation = newOwner; port.blockade = false; if (newOwner !== old) port.governor = officer(portId, newOwner, world.time.year, port.stage); // his predecessor left by the back gate
  port.wealth = Math.max(1, port.wealth - 1);
  port.wealthF = Math.max(1, port.wealthF - 1);
  port.defense = Math.max(1, port.defense - (player ? 1 : 2));
  port.fortLevel = port.defense;
  port.garrison = Math.round(60 + port.defense * 30);
  port.unrest = 0.5;
  port.history.push({ day: world.time.totalDays, year: world.time.year, owner: newOwner, note: note || (player ? 'Taken by the player' : 'Taken in war') });
  if (port.history.length > 30) port.history.shift();
  if (!quiet) world.events.emit('worldEvent', {
    text: `${port.name} has fallen to ${newOwner}.`, kind: 'capture', portId, owner: newOwner, old,
  });
  if (EMPIRES.includes(old)) grieve(world, old, newOwner, 22, `the loss of ${port.name}`, player); if (player) serve(world, newOwner, 12 + port.defense * 2, `took ${port.name}`);
  if (!quiet) world.log(`${port.name} changes hands: ${old} → ${newOwner}.`, 'politics');
  if (player) {
    world.player.stats.portsTaken++;
    // Somebody has to stay and hold it, and every crown that hears of it looks to its walls.
    if (world.ship) { const stay = Math.min(Math.round(8 + port.defense * 4), Math.max(0, world.ship.crew - 8)); world.ship.crew -= stay; if (stay) world.log(`${stay} hands stay behind to hold ${port.name}.`, 'crew'); }
    port.recruits = 0;
    for (const q of Object.values(world.ports)) if (q.isPort && q.owner !== newOwner && q !== port) q.garrison = Math.min(420, Math.round(q.garrison * (q.owner === old ? 1.16 : 1.07)) + 2);
    world.awardFame(8 * (0.6 + port.defense * 0.2), `Captured ${port.name}`, 'port');
    if (EMPIRES.includes(old)) { world.addReputation(old, -25); for (const n of EMPIRES) if (n !== old && n !== newOwner && factionsAtWar(world, n, old)) world.addReputation(n, 6); }
    if (world.player.nation === newOwner) {
      world.addReputation(newOwner, 10);
      if ((world.player.fame || 0) >= 50 && !port.playerGovernor) {
        port.playerGovernor = true;
        world.player.governorships = (world.player.governorships || 0) + 1;
        world.player.stats.governorships = world.player.governorships;
        world.awardFame(12, `Made governor of ${port.name}`, 'governor');
        world.log(`The Crown names you governor of ${port.name}.`, 'story');
        world.events.emit('worldEvent', { text: `You are named governor of ${port.name}.`, kind: 'governorship' });
      }
    }
  }
  return port;
}

export function ownerColor(world, portId) {
  const owner = world.ports[portId]?.owner;
  return { England: '#c9463f', France: '#4a6fbf', Spain: '#d8b13c', Netherlands: '#e08a3c', Pirate: '#6c6c6c', Native: '#5f8a4c' }[owner] || '#888';
}

export function diplomaticSummary(world) {
  return {
    wars: world.politics.wars.map(([a, b]) => `${a} vs ${b}`),
    tension: world.politics.tension,
    reputations: { ...world.politics.reputations },
    standings: { ...world.politics.standings },
  };
}

// The story nemeses move around the map and hunt the player when strong enough.
export const TRAIL = 0.003; // each few seconds, for each villain: some six days between one taking up the trail and the next, and only one at a time
export function nemesisTick(world) {
  const p = world.player;
  for (const n of NEMESES) {
    const st = world.nemesisState[n.id];
    if (!st || (st.defeated && !st.atLarge)) continue;
    if (world.rng.next() < 0.02) {
      st.lastSeen = randomPort(world, n.nation)?.id || st.lastSeen;
      st.sightings++;
    }
    // Hunt the player once they are notorious enough and near the nemesis port.
    if (!st.hunting && p.fame > (n.fame || 12) && !fledgling(world) && !NEMESES.some((o) => world.nemesisState[o.id]?.hunting) && world.rng.next() < TRAIL) {
      st.hunting = true;
      world.events.emit('nemesisHunt', { nemesis: n });
      world.log(`${n.name} has taken up your trail.`, 'danger');
    }
  }
}
