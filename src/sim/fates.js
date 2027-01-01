// What becomes of a beaten nemesis. He may be killed, clapped in irons, sold
// back to his own people, handed to his enemies, or let go on his word; and the
// living may come back for you. Also what a captain may ask of a governor's council.
import { theNation, TheNation } from './nations.js';
import { NEMESES, NEMESIS_BY_ID } from './content.js';
import { declareWar, factionsAtWar, spawnSpecial, randomPort } from './politics.js';
import { portPosition } from './geography.js';
import { adjustMorale } from './crew.js';
import { debtTick } from './economy.js';
import { forestall } from './history.js';
import { unsettled, sendSettlers, factorAt, settlementAt } from './settlements.js';
import { favour, serve } from './honours.js';
import { grieve } from './affairs.js';

const EMPIRES = ['England', 'France', 'Spain', 'Netherlands'];
export const isLoose = (st) => !!st && (!st.defeated || !!st.atLarge);

/** Mark a nemesis beaten and in your hands. Returns false if he already was. */
export function captureNemesis(world, id) {
  const st = world.nemesisState[id]; if (!isLoose(st)) return false;
  st.first = !st.defeated; st.defeated = true; st.atLarge = false; st.hunting = false; st.captured = true; st.fate = 'captive'; st.fateDay = world.time.totalDays; st.returnDay = null; (world.flags ||= {}).villainBeaten = world.time.totalDays;
  return true;
}

export const captives = (world) => NEMESES.filter((n) => world.nemesisState[n.id]?.fate === 'captive');
export const ransomFor = (n, st) => Math.round(n.gold * 0.7 * (st?.first === false ? 0.6 : 1) / 100) * 100;

/** What a court pays for the pleasure of hanging him: a good deal less than his friends would, and he does not come back. */
export const headMoney = (n, st) => Math.round(ransomFor(n, st) * 0.3 / 100) * 100;

/** With every port of his nation shut against you, a third party will pass the money across the table, and keep some. */
const BROKER = 0.75;
export const brokered = (world, n) => !Object.values(world.ports).some((p) => p.owner === n.nation && p.type !== 'village' && !world.unwelcome(p));
export const brokerPrice = (n, st) => Math.round(ransomFor(n, st) * BROKER / 100) * 100;

/** Decide his fate: 'killed' | 'captive' | 'ransomed' | 'brokered' | 'tried' | 'paroled'. */
export function decideFate(world, id, fate) {
  const n = NEMESIS_BY_ID.get(id), st = world.nemesisState[id]; if (!n || st?.fate !== 'captive') return { ok: false, reason: 'He is not in your hands.' };
  const cut = fate === 'brokered'; if (cut) fate = 'ransomed';
  if (fate === 'captive') return { ok: true, text: `${n.name} goes below in irons. Somebody will pay for him.` };
  const nation = EMPIRES.includes(n.nation) ? n.nation : null; let text = '', gold = 0;
  st.captured = false; st.fate = fate; st.fateDay = world.time.totalDays; st.atLarge = false;
  if (fate === 'killed') {
    if (nation) world.addReputation(nation, -8); world.awardFame(2, `Killed ${n.name}`); adjustMorale(world, 6, `${n.name} is dead.`);
    text = `${n.name} is dead by your hand.${nation ? ` ${TheNation(nation)} will remember it.` : ''}`;
  } else if (fate === 'ransomed') {
    gold = cut ? brokerPrice(n, st) : ransomFor(n, st); world.player.gold += gold; if (nation) world.addReputation(nation, 6);
    st.returnDay = world.time.totalDays + world.rng.float(150, 320); text = `${gold} gold for ${n.name}, counted twice. He bows, and does not say goodbye.`;
  } else if (fate === 'tried') {
    world.awardFame(4, `Brought ${n.name} to justice`); if (nation) world.addReputation(nation, -5);
    const court = world.ports[world.flags.atPort]?.owner; if (EMPIRES.includes(court) && court !== nation) world.addReputation(court, 8);
    gold = headMoney(n, st); world.player.gold += gold; text = `${n.name} is hanged on a Tuesday, before a large crowd. The clerk counts out ${gold} gold in head money.`;
  } else if (fate === 'paroled') {
    if (nation) world.addReputation(nation, 14); world.awardFame(2, `Spared ${n.name}`); st.keepsWord = world.rng.next() < 0.45;
    st.returnDay = st.keepsWord ? null : world.time.totalDays + world.rng.float(60, 220); text = `${n.name} gives you his word, and a boat. You will learn what the word is worth.`;
  } else { st.captured = true; st.fate = 'captive'; return { ok: false, reason: 'No such fate.' }; }
  world.log(text, 'story'); return { ok: true, text, gold };
}

/** Prisoners pick at their irons, and men who were let go come back stronger. */
export function fateTick(world, days = 1) {
  debtTick(world);
  const s = world.ship;
  for (const n of NEMESES) {
    const st = world.nemesisState[n.id]; if (!st) continue;
    if (st.fate === 'captive') {
      const lax = 0.0012 * (1 + Math.max(0, 50 - (s?.morale ?? 60)) / 20) * ((s?.crew ?? 20) < 15 ? 2 : 1);
      if (world.rng.next() < 1 - (1 - lax) ** days) { st.captured = false; st.fate = 'escaped'; st.returnDay = world.time.totalDays + world.rng.float(30, 120); world.log(`${n.name} has slipped his irons and gone over the side in the night.`, 'danger'); world.events.emit('nemesisEscaped', { nemesis: n }); }
    } else if (st.returnDay != null && world.time.totalDays >= st.returnDay) {
      st.returnDay = null; st.atLarge = true; st.hunting = true; st.grudge = (st.grudge || 0) + 1; world.log(`${n.name} is at sea again, in a new ship, and asking after you.`, 'danger'); world.events.emit('nemesisHunt', { nemesis: n });
    }
  }
}

/** Offers a seat of power will make for the men in your hold. */
export function captiveOffers(world, port) {
  return captives(world).flatMap((n) => {
    const st = world.nemesisState[n.id], home = port.owner === n.nation, foe = !home && EMPIRES.includes(port.owner);
    return home ? [{ id: n.id, name: n.name, fate: 'ransomed', gold: ransomFor(n, st) }] : foe ? [{ id: n.id, name: n.name, fate: 'tried', gold: headMoney(n, st) }, ...(brokered(world, n) ? [{ id: n.id, name: n.name, fate: 'brokered', gold: brokerPrice(n, st) }] : [])] : [];
  });
}

export const FATE_TEXT = {
  killed: (n) => `${n.name} died by your hand.`, captive: (n) => `${n.name} went into your retirement still in irons.`, ransomed: (n) => `You sold ${n.name} back to his friends, and spent it well.`,
  tried: (n) => `${n.name} was hanged by due process of law.`, paroled: (n, st) => (st.keepsWord ? `${n.name} kept the word he gave you, to general astonishment.` : `You let ${n.name} go, which was kinder than wise.`), escaped: (n) => `${n.name} slipped his irons, and is out there still.`,
};

// ---- Council petitions: set the world moving yourself ----
export const PETITIONS = { raid: { gold: 1500, rep: 5 }, troops: { gold: 800, rep: 0 }, settlers: { gold: 1000, rep: 0 }, war: { gold: 4000, rep: 30 }, colony: { gold: 3000, rep: 20 } };
/** Whose business may be done at this table: the owner's, or that of the crown whose man lodges here. */
export const crownAt = (world, port) => (EMPIRES.includes(port?.owner) ? port.owner : factorAt(world, port));

export function rivalOf(world, port) {
  const foes = EMPIRES.filter((e) => e !== port.owner && !factionsAtWar(world, port.owner, e)); if (!foes.length) return null;
  return foes.sort((a, b) => world.reputation(a) - world.reputation(b))[0];
}

export function raidTarget(world, port) {
  const at = portPosition(port), d = (p) => { const q = portPosition(p); return Math.hypot(q.x - at.x, q.z - at.z); };
  return Object.values(world.ports).filter((p) => p.isPort && p.owner !== port.owner && EMPIRES.includes(p.owner)).sort((a, b) => d(a) - d(b) - (factionsAtWar(world, port.owner, a.owner) ? 900 : 0) + (factionsAtWar(world, port.owner, b.owner) ? 900 : 0))[0] || null;
}

/** What a council asks of this captain: less money, and less proof of friendship, as his rank rises. */
export function petitionTerms(world, port, kind) { const c = PETITIONS[kind], f = favour(world, crownAt(world, port)); return c && { gold: Math.round(c.gold * (1 - f.council) / 50) * 50, rep: Math.max(0, c.rep - f.trust) }; }

export function petition(world, port, kind) {
  const c = petitionTerms(world, port, kind), crown = crownAt(world, port); if (!c || !crown || (crown !== port.owner && kind !== 'colony')) return { ok: false, reason: 'There is no council here to ask.' };
  if (world.reputation(crown) < c.rep) return { ok: false, reason: `${TheNation(crown)} does not trust you enough for that.` };
  if (world.player.gold < c.gold) return { ok: false, reason: 'The council would like to see the money first.' };
  const elsewhere = () => { for (let i = 0; i < 12; i++) { const p = randomPort(world, port.owner); if (p && p.id !== port.id) return p; } return null; };
  let e = null, text = '';
  if (kind === 'colony') { const goal = unsettled(world, port)[0]; if (goal) { e = sendSettlers(world, goal, crown, { sponsored: true }); text = `Your name is at the head of the subscription. A shipload of settlers will come out from home for ${goal.name}. See that it gets there.`; } }
  else if (kind === 'raid') { const goal = raidTarget(world, port); if (goal) { e = spawnSpecial(world, 'pirate', port.owner, port, { goal, force: true }); text = `Privateers warp out for ${goal.name} under no flag at all.`; grieve(world, goal.owner, port.owner, 14, `the raid on ${goal.name}`, true); } }
  else if (kind === 'war') { const foe = rivalOf(world, port), goal = foe && randomPort(world, foe); if (goal) { e = spawnSpecial(world, 'war_declaration', port.owner, port, { goal, foe, force: true }); text = `A sealed paper leaves for ${goal.name}. When it arrives, ${theNation(port.owner)} and ${theNation(foe)} are at war.`; } }
  else { const from = elsewhere(); if (from) { e = spawnSpecial(world, kind === 'troops' ? 'troops' : 'immigrant', port.owner, from, { goal: port, force: true }); text = `${kind === 'troops' ? 'A transport' : 'A shipload of settlers'} will sail from ${from.name}. See that it gets here.`; } }
  if (!e) return { ok: false, reason: 'No ship can be found for it this month.' };
  world.player.gold -= c.gold; e.sponsored = true; if (kind !== 'war' && kind !== 'raid') e.patron = crown; world.log(text, 'politics'); return { ok: true, text, entity: e };
}

/** The player has stopped a special ship: the news it carried dies with it. */
export function intercepted(world, e) {
  if (!e?.special) return null; const goal = world.ports[e.goalPort], mine = forestall(world, e); if (mine) return mine;
  if (e.kind === 'war_declaration') { world.politics.tension = Math.max(0, world.politics.tension - 0.1); grieve(world, e.nation, e.foe, -18); world.awardFame(2, 'Stopped a war', 'fate'); const t = `The dispatch bag goes overboard. ${e.nation} and ${e.foe || 'its rival'} stay at peace, and never learn why.`; world.log(t, 'politics'); return t; }
  const t = { pirate: `The raid on ${goal?.name} is broken before it began.`, troops: `${goal?.name} will wait a long time for its garrison.`, immigrant: `${goal?.name} will not see its settlers.`, governor: `${goal?.name} has no new governor, and a good many questions.` }[e.kind];
  if (e.kind === 'pirate' && goal) { world.addReputation(goal.owner, 6); serve(world, goal.owner, 4, 'saved a town'); world.awardFame(1, `Saved ${goal.name}`, 'fate'); } if (t) world.log(t, 'politics'); return t || null;
}

/** The flagship is gone: take over the soundest ship left, with whoever can swim to her. Null when there is none. */
export function shiftFlag(world) {
  const fleet = (world.fleet || []).filter((p) => p.order !== 'cruise'); if (!fleet.length) return null;
  const ship = [...fleet].sort((a, b) => b.hull - a.hull)[0], lost = world.ship;
  const saved = Math.min(Math.round((lost.crew || 0) * 0.6), Math.max(0, (ship.crewMax || 0) - (ship.crew || 0)));
  world.fleet = world.fleet.filter((p) => p !== ship); if (ship.master) { (ship.hands ||= []).push(ship.master); delete ship.master; } ship.crew = Math.max(1, (ship.crew || 0) + saved); ship.morale = Math.max(20, Math.min(ship.morale ?? 55, lost.morale ?? 55) - 8);
  ship.specialists = { ...(ship.specialists || {}), ...(lost.specialists || {}) }; ship.hands = [...(ship.hands || []), ...(lost.hands || [])].slice(0, ship.crew);
  ship.food = Math.max(ship.food || 0, 6); ship.mastDown = false; ship.flooding = 0; ship.sails ??= 1; world.ship = ship;
  world.awardFame(-2, `Lost ${lost.name}`, 'loss'); world.log(`${lost.name} is lost. You shift your flag to ${ship.name}.`, 'navy');
  return { ship, lost, saved };
}
/** No ship left to go to: towed in, poorer and short-handed. */
export function shipwreck(world, port) {
  const s = world.ship; s.hull = s.hullMax * 0.3; s.crew = Math.max(3, Math.floor(s.crew * 0.5)); s.flooding = 0; s.burning = 0; s.sails = Math.max(0.4, s.sails ?? 1);
  world.player.gold = Math.floor(world.player.gold * 0.7); world.awardFame(-2, 'Lost a battle with the sea or the enemy', 'loss'); world.log(`Beaten and towed into ${port?.name || 'harbour'}.`, 'navy');
}
/** Where a beaten ship is towed: the nearest place with a shipwright and a tavern, and a friendly one before an enemy's unless it is much further. */
export function towPort(world, x, z) {
  let best = null, least = Infinity;
  for (const p of Object.values(world.ports)) {
    const can = settlementAt(world, p.id)?.services; if (!can?.shipwright || !can.tavern) continue;
    const at = portPosition(p), d = Math.hypot(at.x - x, at.z - z) * (world.isHostile(p.owner, world.player.nation) ? 2.5 : 1);
    if (d < least) { least = d; best = p; }
  }
  return best;
}
