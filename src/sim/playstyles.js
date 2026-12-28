// Whole careers, played out by plain captains, as evidence of balance. Nothing is
// given to them: every league takes time, hands eat and are paid, prices recover
// only as fast as they do in play, and every fight, duel and landing is fought by
// the same rules the player fights by, and can be lost.
import { fleetTick, troubleTick, answer, accuse } from './company.js';
import { runOffers, landGoods, dropGoods } from './smuggle.js';
import { World } from './world.js';
import { CREW, SHIP, TIME } from './config.js';
import { KIN_IDS, kinKnown, isHome, kinPlace, bringHome, nemesisYields } from './kin.js';
import { GOODS, GOOD_BY_ID, SHIP_BY_ID, CITIES, NEMESES, NEMESIS_BY_ID } from './content.js';
import { portPosition } from './geography.js';
import { trade, quoteFor, victual, borrow, repay, deposit, withdraw, fortune } from './economy.js';
import { resolveBroadside, resolveBoarding, salvageShip, addPrizeToFleet, sellPrize, repairShip, repairCost, buyShip, canBoard, deedWorth } from './combat.js';
import { capturePort, factionsAtWar } from './politics.js';
import { claimTreasure, LostCityRun, treasureWorldPos, cityWorldPos, knownMaps } from './treasure.js';
import { TRAIL, recoverFragment, termsFor, buyChart, chartForSale, chartAmongPapers, doorOf } from './clues.js';
import { sailFoe, bears, reloadTime, ESCAPE_RANGE } from './seafight.js';
import { DuelState, duelSkill, captainSkillFor } from './duel.js';
import { effectiveLoadout } from './weapons.js';
import { LandBattle } from './landbattle.js';
import { shipwreck, petition, PETITIONS } from './fates.js';
import { crewTick, hireCrew, buyRound, sharePlunder, shareDue, maxCrew } from './crew.js';
import { passNight } from './layup.js';
import { acceptQuest, notifyQuest, refreshBoard, localErrand } from './quests.js';
import { learnSkill } from './player.js';
import { retirementSummary, hallOfFame, endingType } from './player.js';

const SPECIALTY = { trader: 'Wit & Charm', privateer: 'Gunnery', pirate_king: 'Swordfighting', explorer: 'Navigation', governor_maker: 'Medicine' };
/** The tree each captain spends skill points in first. */
const START = { trader: 'port_royale', privateer: 'port_royale', pirate_king: 'tortuga', explorer: 'port_royale', governor_maker: 'port_royale' };
// A merchant who means to keep his cargo carries guns and the hands to serve them.
const TRADERS = ['fluyt', 'galleon', 'treasure_galleon'], FIGHTERS = ['brigantine', 'brig', 'corvette', 'frigate', 'heavy_frigate'];

class Career {
  constructor(style, difficulty, seed) {
    const w = this.w = new World({ seed, eraId: '1680', difficulty, player: { name: `The ${style}`, specialty: SPECIALTY[style], nation: style === 'pirate_king' ? 'Pirate' : 'England' } });
    w.giveStartingShip('sloop'); w.player.gold = w.era?.gold ?? 700; w.ship.crew = 20; for (const n of ['England', 'France', 'Spain', 'Netherlands']) w.politics.reputations[n] = n === w.player.nation ? 25 : w.isHostile(n, w.player.nation) ? -25 : 0; // as the game begins one
    this.style = style; this.at = START[style]; w.flags.atPort = this.at; this.nights = 0; this.clock = 0; this.marks = {}; this.fights = { won: 0, lost: 0, fled: 0 }; this.landings = { won: 0, lost: 0 };
  }
  get over() { return this.w.player.age >= 46 || this.w.player.fame >= 126; }
  /** Too poor, too few or too battered to go looking for trouble. */
  get weak() { const s = this.w.ship; return this.w.player.gold < 700 && (s.hull < s.hullMax * 0.7 || s.crew < s.crewMax * 0.4); }
  get here() { return this.w.ports[this.at]; }
  /** Let time pass: the world turns, the hands eat and are paid. */
  pass(nights) {
    this.clock += nights;
    while (this.clock >= 1) {
      this.clock--; this.nights++; passNight(this.w); this.w.entities = this.w.entities.filter((e) => e.special);
      crewTick(this.w, 1, TIME.calendarPerDay); fleetTick(this.w, 1, TIME.calendarPerDay); const head = troubleTick(this.w, 1);
      if (head?.type === 'deputation' && !answer(this.w, head.id, 'mend').ok) answer(this.w, head.id, 'promise'); if (head?.type === 'robin') accuse(this.w, this.w.rng.pick(head.ring.names));
      if (head?.type === 'mutiny') { this.w.ship.crew = Math.max(4, Math.round(this.w.ship.crew * 0.5)); this.w.player.gold = Math.floor(this.w.player.gold * 0.7); this.w.ship.morale = 45; Object.assign(this.w.ship.trouble, { stage: 0, ring: null, quiet: this.w.time.totalDays + 14 }); this.mutinies = (this.mutinies || 0) + 1; }
      for (const at of [40, 80, 110, 126]) if (this.w.player.fame >= at && !this.marks[at]) this.marks[at] = this.nights;
    }
  }
  leagues(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
  /** Nights to sail so far, at what she makes good over a passage with the wind where it likes. */
  passage(d) { return d / (SHIP_BY_ID.get(this.w.ship.classId).speed * SHIP.knotsToUnits * 0.66 * (1 + (this.w.modifiers.speed || 0)) * TIME.secondsPerDay); }
  sailTo(portId) {
    const p = this.w.ports[portId]; if (!p) return false;
    const d = this.leagues(portPosition(this.here), portPosition(p)); this.voyage(d); if (this.sunk) { this.sunk = false; return false; }
    this.at = portId; this.w.flags.atPort = portId; this.pass(0.3); return true; // a walk ashore, a market, a tavern
  }
  /** Out to a mark at sea and in again to the nearest harbour that will have us. */
  sailOut(pos) { this.voyage(this.leagues(portPosition(this.here), pos)); if (this.sunk) { this.sunk = false; return false; } return true; }
  putIn(pos) { const near = this.friendly().sort((a, b) => this.leagues(portPosition(a), pos) - this.leagues(portPosition(b), pos))[0]; this.voyage(this.leagues(portPosition(near), pos)); if (this.sunk) { this.sunk = false; return; } this.at = near.id; this.pass(0.3); this.w.flags.atPort = near.id; }
  voyage(d) {
    const n = this.passage(d), w = this.w; w.flags.atPort = null; this.pass(n);
    const agg = w.difficultyData.aiAggression ?? 1; if (w.rng.next() < 1 - Math.exp(-0.45 * agg * n)) this.meet(w.rng.next() < 0.6 ? 'pirate' : 'navy');
  }
  friendly() { return Object.values(this.w.ports).filter((p) => p.type === 'port' && !this.w.shunned(p.owner)); }
  /** Something with bad intentions comes over the horizon. */
  meet(kind) {
    const w = this.w, foes = ['Spain', 'France', 'Netherlands', 'England'].filter((n) => w.shunned(n)); if (kind === 'navy' && !foes.length) return;
    const e = w.ai.spawnShip({ kind, nation: kind === 'pirate' ? 'Pirate' : w.rng.pick(foes), x: 0, z: 0 }), cls = SHIP_BY_ID.get(e.shipClass), mine = SHIP_BY_ID.get(w.ship.classId);
    // Outgunned, short of hands or carrying somebody's fortune: run, and fight only if she is caught.
    if (mine.maxGuns < cls.maxGuns * 0.9 || w.ship.crew < w.ship.crewMax * 0.5 || w.ship.hull < w.ship.hullMax * 0.5 || this.style === 'trader') if (this.run(e)) { this.fights.fled++; return; }
    this.fight(e);
  }
  run(e) {
    const w = this.w, c = SHIP_BY_ID.get(w.ship.classId), ec = SHIP_BY_ID.get(e.shipClass), rng = w.rng, an = rng.next() * 6.28, wind = { dir: rng.next() * 6.28, speed: 12 + rng.next() * 8 };
    const me = { shipClass: c.id, kind: 'merchant', x: 0, z: 0, heading: rng.next() * 6.28, speed: 5, hull: w.ship.hull, hullMax: w.ship.hullMax, crew: w.ship.crew, crewMax: w.ship.crewMax, sails: w.ship.sails ?? 1, guns: c.maxGuns, length: c.length, fleeing: true }, it = { ...e, guns: ec.maxGuns, length: ec.length, x: Math.sin(an) * 520, z: Math.cos(an) * 520, heading: an + Math.PI, speed: 5 };
    for (let t = 0; t < 240; t += 0.2) { sailFoe(me, it, 0.2, { wind, skill: 0.6, rng }); sailFoe(it, me, 0.2, { wind, skill: 0.55, rng }); const d = Math.hypot(me.x - it.x, me.z - it.z); if (d < 130) { this.pass(t / TIME.secondsPerDay); return false; } if (d > 760) break; }
    this.pass(0.4); return true;
  }
  /** The whole action: gunnery under sail, then over the side. */
  fight(e, { nemesis = null } = {}) {
    const w = this.w, s = w.ship, c = SHIP_BY_ID.get(s.classId), ec = SHIP_BY_ID.get(e.shipClass), rng = w.rng, D = w.difficultyData, m = w.modifiers;
    const me = Object.assign(Object.create(s), { shipClass: s.classId, kind: 'nemesis', x: 0, z: 0, heading: rng.next() * 6.28, speed: 4, guns: c.maxGuns, length: c.length }); me.hull = s.hull; me.crew = s.crew; me.crewMax = s.crewMax; me.sails = s.sails ?? 1;
    const an = rng.next() * 6.28; Object.assign(e, { classId: e.shipClass, x: Math.sin(an) * 260, z: Math.cos(an) * 260, heading: rng.next() * 6.28, speed: 4, guns: ec.maxGuns, length: ec.length });
    const wind = { dir: rng.next() * 6.28, speed: 12 + rng.next() * 8 }, sk = e.kind === 'nemesis' ? 0.9 : 0.55; let mf = 3, ef = 3, res = 'fled';
    let fought = 0;
    for (let t = 0; t < 420; t += 0.15) {
      fought = t;
      const d = Math.hypot(me.x - e.x, me.z - e.z);
      sailFoe(me, e, 0.15, { wind, skill: 0.6, rng }); sailFoe(e, me, 0.15, { wind, skill: sk, rng }); mf -= 0.15; ef -= 0.15;
      if (mf <= 0 && d < 234 && bears(me, e)) { mf = reloadTime(me, 0.6, rng) * (1 - (m.reload || 0)); resolveBroadside(w, me, e, 'round', { range: d, shots: c.maxGuns / 2, rng, modifiers: m, bearing: Math.atan2(e.x - me.x, e.z - me.z) }); if (e.hull <= 0) { res = 'sunk'; break; } }
      if (ef <= 0 && d < 234 && bears(e, me)) { ef = reloadTime(e, sk, rng); resolveBroadside(w, e, me, 'round', { range: d, shots: ec.maxGuns / 2 * (D.enemyAccuracy ?? 1), scale: D.damageTaken, rng, bearing: Math.atan2(me.x - e.x, me.z - e.z) }); if (me.hull <= 0 || me.crew <= 0) { res = 'lost'; break; } }
      if (d < 60 && e.hull < ec.hull * 0.5 && canBoard(me, e, 20)) { res = 'board'; break; }
      if (me.hull < s.hullMax * 0.22) me.fleeing = true;
      if (d > ESCAPE_RANGE && (e.fleeing || me.fleeing)) { res = 'fled'; break; }
    }
    this.pass((fought + 40) / TIME.secondsPerDay); s.hull = Math.max(1, me.hull); s.crew = Math.max(1, Math.round(me.crew)); s.sails = me.sails; const n = nemesis && NEMESIS_BY_ID.get(nemesis);
    if (res === 'lost') return this.beaten();
    if (res === 'board') {
      this.pass(0.35); // the boarding, the duel, and sorting out what is left
      const b = resolveBoarding(w, s, e, { modifiers: m, rng }); if (!this.duel(captainSkillFor(e), 80 + e.crewMax * 0.3)) { s.crew = Math.max(1, Math.round(s.crew * 0.8)); w.player.stats.duelsLost++; return this.beaten(); }
      w.player.stats.duelsWon++; w.awardFame(3 * deedWorth(w, e), `Boarded ${e.name}`, 'boarded'); s.crew = Math.max(1, s.crew - Math.floor(b.atkLoss * 0.5)); salvageShip(w, e); chartAmongPapers(w, e);
      const prize = addPrizeToFleet(w, { ...e, hull: Math.max(1, e.hull) }); this.prize = prize.ok; res = 'taken';
    } else if (res === 'sunk') salvageShip(w, e); else { this.fights.fled++; return 'fled'; }
    this.fights.won++; if (e.kind !== 'pirate' && e.nation !== 'Pirate') w.addReputation(e.nation, -4);
    if (n) { w.nemesisState[n.id].defeated = true; w.awardFame(8, `Defeated ${n.name}`); nemesisYields(w, n.id); }
    return res;
  }
  beaten() { this.fights.lost++; this.sunk = true; const port = this.friendly()[0] || this.here; shipwreck(this.w, port); this.at = port.id; this.w.flags.atPort = port.id; this.pass(1); return 'lost'; }
  /** A fair hand with a blade: parries two blows in five, and does not lose his temper. */
  duel(skill, hp) {
    const w = this.w, rng = w.rng, du = new DuelState({ player: { skill: duelSkill(w.player, w.modifiers), stamina: w.modifiers.stamina }, enemy: { skill, hp }, difficulty: w.difficultyData.enemyAccuracy, rng: rng.next.bind(rng), loadout: effectiveLoadout(w.player, w.modifiers), modifiers: w.modifiers });
    let cd = 0, answered = false;
    for (let i = 0; i < 5000 && du.active; i++) {
      cd -= 0.05; const e = du.enemy; if (e.attackQueued && e.windup < 0.4 && e.windup > 0 && !answered) { answered = true; const r = rng.next(); if (r < 0.42) { du.setGuard(e.telegraphStance); du.parry(); } else if (r < 0.6) du.dodge(); } if (!e.attackQueued) { answered = false; du.setGuard('mid'); }
      if (cd <= 0 && du.player.stamina > 25) { cd = 0.5 + rng.next() * 0.6; const s = ['high', 'mid', 'low', 'left', 'right'].filter((q) => q !== e.guard); du.attack(s[Math.floor(rng.next() * 4)]); }
      du.update(0.05);
    }
    return du.outcome === 'win';
  }
  land(portId) {
    const w = this.w, port = w.ports[portId], b = new LandBattle({ world: w, port, rng: w.rng, difficulty: w.difficultyData.damageTaken });
    for (let i = 0; i < 9000 && b.status === 'active'; i++) { if (i % 20 === 0) { b.bombard(); for (const s of b.alive('player')) { const f = b.nearestEnemy(s); if (!f) continue; const d = Math.hypot(f.x - s.x, f.z - s.z); b.order(d < 12 ? 'charge' : d < 24 ? 'hold' : 'move', { squadId: s.id, x: f.x, z: f.z }); } } b.update(0.05); }
    const lost = b.playerSquads.reduce((n, q) => n + q.maxSoldiers - q.soldiers, 0); this.pass(0.2 + b.time / TIME.secondsPerDay);
    if (b.status !== 'victory') { this.landings.lost++; w.ship.crew = Math.max(1, Math.floor(w.ship.crew * 0.75)); return false; }
    this.landings.won++; w.ship.crew = Math.max(1, w.ship.crew - Math.round(lost * 0.5)); capturePort(w, portId, w.player.nation, { player: true }); return true;
  }
  /** In port: pay, feed, mend, man, learn, and trade up when the purse allows. */
  refit(ladder, { crew = 1, keep = 400 } = {}) {
    const w = this.w, s = w.ship; if (!w.flags.atPort) return;
    // Working money aboard; the rest ashore, out of the sea's reach.
    const purse = this.style === 'trader' ? 45000 : 20000; if (w.player.gold > purse) deposit(w, w.player.gold - purse); else if (w.player.gold < purse * 0.6 && w.player.banked) withdraw(w, purse - w.player.gold);
    while (w.fleet.length) sellPrize(w, 0);
    if (shareDue(s) > 0) sharePlunder(w);
    if (s.hull < s.hullMax * 0.85 || (s.sails ?? 1) < 0.8) { const n = 0.4 * (1 - s.hull / s.hullMax); if (repairShip(w).ok) this.pass(n); }
    if (w.player.debt && w.player.gold > w.player.debt.owed * 2) repay(w); else if (!w.player.debt && w.player.gold < 250) borrow(w, this.at);
    victual(w, this.at, 90);
    const next = SHIP_BY_ID.get(ladder[ladder.indexOf(s.classId) + 1]); if (next && this.here.wealth >= 2 && w.player.gold > next.price * 1.35 + keep) { buyShip(w, next.id, this.at); while (w.fleet.length) sellPrize(w, 0); }
    refreshBoard(w); const want = Math.round(maxCrew(w.ship, w.modifiers) * crew) - w.ship.crew; for (let i = want; i > 0; i -= 5) if (w.player.gold > 330 + w.ship.crew * CREW.wagesPerCrewPerMonth * 3) hireCrew(w, Math.min(5, i), this.at); else break; // three months' pay in hand
    if (w.ship.morale < 55 && w.player.gold > 300) buyRound(w);
    for (const id of this.skills()) if (w.player.skillPoints > 0) learnSkill(w.player, id);
  }
  skills() { return { trader: ['charm1', 'charm2', 'charm3', 'charm4'], explorer: ['nav1', 'nav2', 'nav3', 'nav4'], privateer: ['gun1', 'gun2', 'gun3', 'gun4'] }[this.style] || ['sword1', 'sword2', 'sword3', 'sword4', 'gun1', 'gun2']; }
}

/** Letters and passengers: what an honest captain with no money does. */
function errand(c) {
  const w = c.w; localErrand(w, c.at); const open = w.quests.available.filter((q) => q.type === 'delivery' && w.ports[q.dest] && !w.shunned(w.ports[q.dest].owner)).sort((a, b) => c.leagues(portPosition(c.here), portPosition(w.ports[a.dest])) - c.leagues(portPosition(c.here), portPosition(w.ports[b.dest])));
  const q = open[0]; if (!q || !acceptQuest(w, q.id).ok) { c.pass(2); refreshBoard(w); return; }
  if (c.sailTo(q.dest)) notifyQuest(w, 'docked', { portId: q.dest });
}
/** Buy where it is cheap, carry it where it is dear, and count the days between. */
function trader(c) {
  const w = c.w;
  c.refit(TRADERS, { crew: 0.6 }); if (c.weak) return errand(c);
  const ports = c.friendly(), cap = SHIP_BY_ID.get(w.ship.classId).cargo; let best = null;
  for (const g of GOODS) { const dear = [...ports].sort((x, y) => (y.market[g.id]?.price || 0) - (x.market[g.id]?.price || 0)), far = dear.slice(0, 9); for (const a of dear.slice(-9)) {
    const buy = quoteFor(w, a, g.id, 'buy'), n = Math.min(cap / g.weight, a.market[g.id]?.stock || 0, w.player.gold * 0.9 / Math.max(1, buy)); if (!buy || n < 5) continue;
    for (const b of far) { if (a === b) continue; const q = Math.min(n, (b.market[g.id]?.stock || 0) * 0.5), gain = q * (quoteFor(w, b, g.id, 'sell') * (1 - 0.0005 * q) - buy * (1 + 0.0015 * q)); if (gain < 50) continue; const t = c.passage(c.leagues(portPosition(c.here), portPosition(a)) + c.leagues(portPosition(a), portPosition(b))) + 0.2; if (!best || gain / t > best.rate) best = { rate: gain / t, a, b, g, q }; }
  } }
  if (!best || (w.player.gold < 600 && c.w.rng.next() < 0.5)) { errand(c); return; }
  if (c.at !== best.a.id && !c.sailTo(best.a.id)) return;
  trade(w, c.at, best.g.id, Math.floor(best.q), 'buy'); if (!c.sailTo(best.b.id)) return;
  for (let i = 0; i < 3 && w.ship.cargo[best.g.id] > 0; i++) trade(w, c.at, best.g.id, w.ship.cargo[best.g.id], 'sell');
}
/** Sell whatever came aboard with the last prize. */
/** What may not be sold by day goes ashore by night, and now and then into the harbour. */
function runGoods(c) {
  for (const o of runOffers(c.w, c.at)) { const each = Math.min(o.tons, o.each * 3 * 2); if (each < 4 || c.w.ship.crew < 12) continue; c.pass(0.4); if (c.w.rng.next() < 0.62) landGoods(c.w, c.at, o.id, each); else { dropGoods(c.w, o.id, each / 2); c.here.suspicion = Math.min(1.5, (c.here.suspicion || 0) + 0.3); } }
}
function sellPlunder(c) { runGoods(c); for (const [g, n] of Object.entries(c.w.ship.cargo)) if (GOOD_BY_ID.get(g) && c.here.market[g]) for (let i = 0; i < 3 && c.w.ship.cargo[g] > 0; i++) trade(c.w, c.at, g, c.w.ship.cargo[g], 'sell'); }
/** Cruise for something worth having and not too big to take. */
function cruise(c, nations, nights = 0.45) {
  const w = c.w, s = w.ship; w.flags.atPort = null; c.pass(nights); const mine = SHIP_BY_ID.get(s.classId).maxGuns; let e = null;
  for (let i = 0; i < 4 && !e; i++) { const x = w.ai.spawnShip({ kind: w.rng.next() < 0.65 ? 'merchant' : w.rng.next() < 0.6 ? 'navy' : 'pirate', nation: w.rng.pick(nations), x: 0, z: 0 }), g = SHIP_BY_ID.get(x.shipClass).maxGuns; if (x.kind === 'pirate') x.nation = 'Pirate'; if (g <= mine * 1.25) e = x; }
  const r = e ? c.fight(e) : null; if (r !== 'lost') { w.flags.atPort = c.at; c.pass(0.12); } c.sunk = false; return r;
}
const enemiesOf = (w) => ['Spain', 'France', 'Netherlands', 'England'].filter((n) => n !== w.player.nation && (factionsAtWar(w, w.player.nation, n) || w.isHostile(n, w.player.nation) || w.shunned(n)));
/** A long peace is bad for business. He puts the case for a war to his own governor, with the money on the table. */
function agitate(c) {
  const w = c.w, n = w.player.nation; if (enemiesOf(w).length || w.player.gold < PETITIONS.war.gold + 1500 || (c.lastPlea && c.nights - c.lastPlea < 12)) return;
  if (w.reputation(n) < PETITIONS.war.rep) return errand(c); // carry the governor's letters until he remembers the name
  const home = c.here.owner === n ? c.here : c.friendly().filter((p) => p.owner === n).sort((a, b) => c.leagues(portPosition(c.here), portPosition(a)) - c.leagues(portPosition(c.here), portPosition(b)))[0]; if (!home || (home !== c.here && !c.sailTo(home.id))) return; c.lastPlea = c.nights; petition(w, home, 'war');
}
/** Nowhere to buy a better ship here? Go where they build them. */
function yard(c) { const w = c.w, next = SHIP_BY_ID.get(FIGHTERS[FIGHTERS.indexOf(w.ship.classId) + 1]); if (!next || c.here.wealth >= 2 || w.player.gold < next.price * 1.5 + 400) return; const p = c.friendly().filter((x) => x.wealth >= 2).sort((a, b) => c.leagues(portPosition(c.here), portPosition(a)) - c.leagues(portPosition(c.here), portPosition(b)))[0]; if (p && c.sailTo(p.id)) c.refit(FIGHTERS); }
function privateer(c) {
  c.refit(FIGHTERS, { crew: 0.85 }); if (c.weak) return errand(c); yard(c); agitate(c); const w = c.w, foes = enemiesOf(w); cruise(c, foes.length ? foes : ['Pirate']); sellPlunder(c);
  hunt(c);
}
/** When the ship is fit for it, go after the men who took your family. */
function hunt(c) {
  const lost = KIN_IDS.find((id) => kinKnown(c.w, id) && !isHome(c.w, id)); // go where he said, and fetch them
  if (lost && !(c.lastFetch && c.nights - c.lastFetch < 15) && c.w.ship.hull > c.w.ship.hullMax * 0.6) {
    c.lastFetch = Math.max(1, c.nights); const at = kinPlace(c.w, lost), p = portPosition(c.w.ports[at]);
    if (!c.w.shunned(c.w.ports[at].owner)) { if (c.sailTo(at)) bringHome(c.w, lost); } else if (c.sailOut(p)) { c.pass(1); bringHome(c.w, lost); c.putIn(p); }
    return;
  }
  const w = c.w, s = w.ship; if (SHIP_BY_ID.get(s.classId).maxGuns < 20 || s.crew < s.crewMax * 0.7 || s.hull < s.hullMax * 0.8 || (c.lastHunt && c.nights - c.lastHunt < 20)) return;
  const n = NEMESES.filter((x) => !w.nemesisState[x.id].defeated && w.player.fame > x.fame).sort((a, b) => a.fame - b.fame)[0]; if (!n) return; c.lastHunt = c.nights; if (!c.sailTo(c.friendly()[0].id)) return;
  const e = w.ai.spawnShip({ kind: 'nemesis', nation: n.nation, x: 0, z: 0, classId: n.flagship, name: n.name, valuable: n.gold }); e.hull = e.hullMax = e.hull * n.strength; e.crew = Math.round(e.crewMax * 0.9);
  c.fight(e, { nemesis: n.id }); c.sunk = false;
}
/** Money from prizes until there are hands enough, then towns. */
function conqueror(c) {
  c.refit(FIGHTERS, { crew: 1 }); if (c.weak) return errand(c); yard(c); agitate(c); const w = c.w, s = w.ship, mine = Object.values(w.ports).filter((p) => p.isPort && p.owner !== w.player.nation && (w.player.nation === 'Pirate' || w.shunned(p.owner) || factionsAtWar(w, w.player.nation, p.owner)));
  const target = mine.filter((p) => s.crew >= 0.42 * p.garrison + 14).sort((a, b) => c.leagues(portPosition(c.here), portPosition(a)) + a.garrison * 8 - c.leagues(portPosition(c.here), portPosition(b)) - b.garrison * 8)[0];
  if (target && s.crew > s.crewMax * 0.75) { const p = portPosition(target); if (c.sailOut(p)) { if (c.land(target.id)) { c.at = target.id; w.flags.atPort = target.id; c.pass(0.2); } else c.putIn(p); } return; }
  const foes = enemiesOf(w); cruise(c, foes.length ? foes : ['Pirate']); sellPlunder(c); hunt(c);
}
/** Charts, painted skins and what they lead to; a little trade to pay for it. */
function explorer(c) {
  const w = c.w, me = () => portPosition(c.here); c.refit(['sloop', 'brigantine', 'corvette'], { crew: 0.6 });
  if (chartForSale(w, c.at) && w.player.gold > chartForSale(w, c.at).price + 300) buyChart(w, c.at);
  const jobs = [];
  for (const m of knownMaps(w)) if (!w.treasureState[m.treasureId]?.found) { const p = treasureWorldPos(m.treasure); jobs.push({ d: c.leagues(me(), p) * 0.8, go: () => { if (c.sailOut(p)) { c.pass(0.15); claimTreasure(w, m.treasure); c.putIn(p); } } }); }
  for (const city of CITIES) { const st = w.cityState[city.id]; if (st?.discovered && !st.cleared && (c.triedCity?.[city.id] ?? -99) < c.nights - 15) { const p = cityWorldPos(city); jobs.push({ d: c.leagues(me(), p) * 0.5, go: () => { (c.triedCity ||= {})[city.id] = c.nights; if (!c.sailOut(p)) return; c.pass(0.25); const run = new LostCityRun(city, { rng: w.rng.next.bind(w.rng), door: doorOf(w, city.id) }); for (let i = 0; i < 3; i++) run.advance(); for (const g of doorOf(w, city.id)) run.attemptGlyph(g); if (c.duel(8 + city.danger * 0.3, run.guardian.maxHp)) { run.defeatGuardian(); run.finish(w); } c.putIn(p); } }); } }
  for (const f of TRAIL) { if (w.fragmentState[f.id]?.found) continue; const prior = TRAIL.filter((x) => x.chain === f.chain && x.part < f.part); if (prior.some((x) => !w.fragmentState[x.id]?.found)) continue; const port = w.ports[f.port]; if (w.shunned(port.owner)) continue; const t = termsFor(w, f); if (t.shut || t.cost > w.player.gold - 200) continue; jobs.push({ d: c.leagues(me(), portPosition(port)) * (1.15 - f.part * 0.1), go: () => { if (c.at === f.port || c.sailTo(f.port)) recoverFragment(w, f.id); } }); }
  const job = jobs.sort((a, b) => a.d - b.d)[0];
  if (job && w.player.gold > 250) job.go(); else trader(c);
}
const PLAY = { trader, privateer, pirate_king: conqueror, governor_maker: conqueror, explorer };

/** One captain's whole life at sea, from two-and-twenty to retirement or the top of the roll. */
export function runPlaystyle(style, difficulty = 'normal', seed = 42) {
  const c = new Career(style, difficulty, seed), w = c.w; let guard = 0;
  while (!c.over && guard++ < 6000) { const n = c.nights + c.clock; PLAY[style](c); if (c.nights + c.clock - n < 0.02) c.pass(0.3); }
  const s = retirementSummary(w), years = (n) => (n == null ? null : +(n / 45).toFixed(1));
  return { style, difficulty, seed, fame: Math.round(w.player.fame), rank: hallOfFame(w.player, w.time.year).rank, title: s.title, ending: s.ending, gold: fortune(w.player), age: w.player.age, nights: c.nights, years40: years(c.marks[40]), years80: years(c.marks[80]), years110: years(c.marks[110]), years126: years(c.marks[126]), ship: w.ship.classId, fights: c.fights, landings: c.landings, mutinies: c.mutinies || 0, stats: { ...w.player.stats } };
}
export function allPlaystyles() { return Object.keys(PLAY); }

export function endingMatrix() {
  const make = () => {
    const w = new World({ seed: 7, eraId: '1680', player: { name: 'Ending QA', nation: 'England' } });
    w.giveStartingShip('sloop');
    return w;
  };
  const endings = {};
  // Revenge + family: all rescued, all nemeses defeated.
  const revenge = make();
  for (const [id, st] of Object.entries(revenge.nemesisState)) st.defeated = true;
  for (const f of Object.values(revenge.player.family)) f.rescued = true;
  revenge.player.fame = 110;
  endings.revenge = retirementSummary(revenge);

  // Family only.
  const family = make();
  for (const f of Object.values(family.player.family)) f.rescued = true;
  family.player.fame = 70;
  endings.family = retirementSummary(family);

  // Romance.
  const romance = make();
  romance.player.marriedTo = 'Isabella';
  romance.player.fame = 60;
  endings.romance = retirementSummary(romance);

  // Ordinary retirement.
  const ordinary = make();
  ordinary.player.fame = 40;
  endings.retirement = retirementSummary(ordinary);

  // Failure.
  const failure = make();
  failure.player.stats.shipLost = true;
  failure.player.fame = 10;
  endings.failure = retirementSummary(failure);
  return endings;
}

export { endingType };
