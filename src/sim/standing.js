// What the crowns think of a privateer: who opens the harbour, who opens fire,
// what a letter of marque is worth, and the blockades that starve a town in war.
import { SHIP_BY_ID } from './content.js';
import { factionsAtWar, randomPort } from './politics.js';
import { portPosition, islandReach, toOpenWater } from './geography.js';
import { grieve, breakTruce, underTruce } from './affairs.js';
import { serve, favour } from './honours.js';

export const CROWNS = ['England', 'France', 'Spain', 'Netherlands'];
export const LETTER_REP = 10, OUTLAW = -35;
const SQUADRON = { England: ['Dreadnought', 'Swiftsure'], France: ['Le Tonnant', 'La Diligente'], Spain: ['San Felipe', 'La Concepcion'], Netherlands: ['De Zeven Provincien', 'De Haas'] };
const NAME = { Netherlands: 'the Netherlands' }, say = (n) => NAME[n] || n;

/** Does this flag treat the captain as an enemy? Goodwill outranks a war of birth. */
export function shunned(world, nation) {
  if (!CROWNS.includes(nation)) return false;
  const letter = world.flags?.letterOfMarque, rep = world.reputation(nation);
  if (underTruce(world, nation)) return false; if (rep < OUTLAW) return true; if (letter === nation) return false;
  return rep < 20 && (factionsAtWar(world, nation, world.player.nation) || (!!letter && factionsAtWar(world, nation, letter)));
}

const BOUNTY_REACH = 3200;
/** A governor who has offered a bounty on enemy sails this week pays it, if the deed was done off his coast and his chest will bear it. */
export function headMoney(world, e, cls, navy) {
  const at = world.playerPos || e; let best = null, near = BOUNTY_REACH;
  for (const p of Object.values(world.ports)) {
    if (p.policy !== 'privateers' || !CROWNS.includes(p.owner) || p.owner === e.nation || !factionsAtWar(world, p.owner, e.nation) || shunned(world, p.owner)) continue;
    const o = portPosition(p), d = Math.hypot(o.x - at.x, o.z - at.z); if (d < near) { near = d; best = p; }
  }
  if (!best) return null; const gold = Math.round(Math.min((best.treasury || 0) * 0.6, (cls?.price ?? 2000) * (navy ? 0.09 : 0.05)) / 10) * 10; if (gold < 20) return null;
  best.treasury -= gold; world.player.gold += gold; world.player.stats.goldEarned += gold; return { port: best, gold };
}

/** Settle up after a ship is sunk or taken. Returns the lines worth telling the captain. */
export function shipTaken(world, e) {
  const out = [], n = e.nation, letter = world.flags.letterOfMarque, cls = SHIP_BY_ID.get(e.classId || e.shipClass), navy = e.kind === 'navy' || e.special === 'troops';
  if (e.station) lift(world, e, out);
  if (e.kind === 'pirate' || n === 'Pirate') { // everybody's enemy
    const near = world.nearestPort?.(world.playerPos?.x ?? e.x, world.playerPos?.z ?? e.z, 1400)?.port.owner;
    for (const c of CROWNS) world.addReputation(c, c === near ? 4 : 1); serve(world, near, 1.5, 'hunted pirates'); return out;
  }
  if (!CROWNS.includes(n) || e.kind === 'nemesis') return out;
  if (letter === n) { world.flags.letterOfMarque = null; world.addReputation(n, -15); out.push(`${say(n)} tears up your letter of marque.`); }
  const lawful = letter && letter !== n && factionsAtWar(world, letter, n);
  world.addReputation(n, -(navy ? 9 : e.special ? 8 : 6) * (lawful ? 0.5 : 1));
  for (const c of CROWNS) if (c !== n && factionsAtWar(world, c, n)) world.addReputation(c, (navy ? 5 : 3) + (c === letter ? 2 : 0));
  for (const c of CROWNS) if (c !== n && factionsAtWar(world, c, n) && (c === letter || c === world.player.nation)) serve(world, c, (navy ? 4 : 2) * (c === letter ? 1.25 : 1), 'took her enemies\u2019 ships');
  const paid = headMoney(world, e, cls, navy); if (paid) out.push(`${paid.port.name} pays ${paid.gold} gold of head money: her governor put a bounty on enemy sails.`);
  const broken = breakTruce(world, n); if (broken) out.push(broken);
  const flag = letter && letter !== n ? letter : world.player.nation !== n ? world.player.nation : null; if (flag) grieve(world, n, flag, navy ? 9 : 5, `the taking of ${e.name || 'a ship'}`, true); // whoever's paper he carries will be blamed for it
  if (lawful) { const pay = Math.round((cls?.price ?? 2000) * (navy ? 0.12 : 0.07) * (1 + favour(world, letter).prize) / 10) * 10; world.player.gold += pay; out.push(`Prize court: ${say(letter)} pays ${pay} gold for a lawful capture.`); }
  else if (world.reputation(n) < OUTLAW && !world.flags[`outlaw_${n}`]) { world.flags[`outlaw_${n}`] = true; out.push(`${say(n)} has put a price on your head. Her ports are closed to you.`); }
  return out;
}

export function requestLetter(world, nation) {
  if (!CROWNS.includes(nation)) return { ok: false, reason: 'There is no crown here to sign one.' };
  if (!world.politics.wars.some((w) => w.includes(nation))) return { ok: false, reason: `${say(nation)[0].toUpperCase()}${say(nation).slice(1)} is at war with nobody, for once, so there is nothing to sign.${world.politics.wars[0] ? ` Try the governors of ${say(world.politics.wars[0][0])}.` : ''}` };
  if (world.flags.letterOfMarque === nation) return { ok: false, reason: 'You already sail under this letter.' };
  if (world.reputation(nation) < LETTER_REP) return { ok: false, reason: `The governor would want to know you better first (${LETTER_REP} reputation).` };
  const old = world.flags.letterOfMarque; world.flags.letterOfMarque = nation; world.addReputation(nation, 3); if (old) world.addReputation(old, -8);
  return { ok: true, text: `You sail under a letter of marque from ${say(nation)}. Her enemies are your lawful prey, and her prize courts will pay.${old ? ` ${say(old)} is not pleased.` : ''}` };
}

export function pardon(world, nation) { delete world.flags[`outlaw_${nation}`]; }

// ---- Blockades ----
export function blockadeTick(world, days) {
  const rng = world.rng, wars = world.politics.wars, shut = Object.values(world.ports).filter((p) => p.blockade);
  for (const p of shut) {
    if (!factionsAtWar(world, p.blockade, p.owner) || rng.next() < 0.018 * days) { const by = p.blockade; p.blockade = false; clear(world, p); world.events.emit('policy', { portId: p.id, text: `The ${{ England: 'English', France: 'French', Spain: 'Spanish', Netherlands: 'Dutch' }[by] || ''} squadron has gone from ${p.name}. The harbour is open.` }); }
  }
  if (shut.length >= 3 || !wars.length || rng.next() > 0.05 * days) return;
  const [a, b] = wars[Math.floor(rng.next() * wars.length)], flip = rng.next() < 0.5, by = flip ? a : b, p = randomPort(world, flip ? b : a);
  const green = (world.player.stats?.questsDone || 0) < 4 && (p?.id === world.flags.atPort || p?.id === world.homePort || world.quests?.active?.some((q) => q.dest === p?.id)); // not across a beginner's first errands
  if (p && !p.blockade && !green) startBlockade(world, p, by);
}

export function startBlockade(world, port, by) {
  port.blockade = by; port.squadron = 2; grieve(world, port.owner, by, 6, `the blockade of ${port.name}`); world.events.emit('policy', { portId: port.id, text: `${say(by)} has blockaded ${port.name}. Nothing goes in, and prices are climbing.` });
  world.log(`${say(by)} blockades ${port.name}.`, 'politics');
}

const clear = (world, port) => { for (const e of world.entities) if (e.station === port.id && !e.engaged) { e.station = null; e.goalPort = null; } };

function lift(world, e, out) {
  const p = world.ports[e.station]; if (!p?.blockade) return; p.squadron = Math.max(0, (p.squadron ?? 1) - 1); if (p.squadron) return;
  p.blockade = false; world.addReputation(p.owner, 12); serve(world, p.owner, 9, 'broke a blockade'); world.player.gold += 1500; world.awardFame(2, `Broke the blockade of ${p.name}`, 'blockade'); out.push(`The blockade of ${p.name} is broken. The governor sends 1,500 gold and a good deal of wine.`); world.log(`You broke the blockade of ${p.name}.`, 'politics');
}

/** Put the blockading squadron on station once the player is near enough to meet it. */
export function stationSquadrons(world, ai, at) {
  for (const p of Object.values(world.ports)) {
    if (!p.blockade) continue; const q = portPosition(p); if (Math.hypot(q.x - at.x, q.z - at.z) > 1100) continue;
    const here = world.entities.filter((e) => e.alive && e.station === p.id).length;
    for (let i = here; i < (p.squadron ?? 2); i++) { const a = i * Math.PI + 0.6, r = islandReach(p) + 170, o = toOpenWater({ x: q.x + Math.cos(a) * r, z: q.z + Math.sin(a) * r }); const e = ai.spawnShip({ kind: 'navy', nation: p.blockade, x: o.x, z: o.z, classId: i ? 'corvette' : 'frigate', name: SQUADRON[p.blockade]?.[i % 2] }); if (e) e.station = p.id; }
  }
}
