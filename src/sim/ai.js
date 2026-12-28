// Utility-based AI for every ship on the sea. Each captain scores the options
// available right now — trade, raid, hunt, escort, flee, patrol — from its own
// strength, nation politics, the player's reputation and the weather, then
// pursues the best. Ships physically traverse the world and change port stats.
import { sheltered, spares } from './firstvoyage.js';
import { clamp } from '../core/rng.js';
import { AI, NATIONS } from './config.js';
import { course } from './hunters.js';
import { legendAfloat, tableOf, living } from './legends.js';
import { SHIP_BY_ID, NEMESES, NEMESIS_BY_ID, LEGENDS, PORTS } from './content.js';
import { giveWay } from './giveway.js';
import { sated, clockOf, makeOff } from './seafight.js';
import { portPosition, islandReach, avoidIslands, toOpenWater, landDistance, projectLonLat, roadstead } from './geography.js';
import { factionsAtWar, EUROPE } from './politics.js';
import { rigFactor } from './combat.js';
import { shunned, stationSquadrons } from './standing.js';
import { classFor } from './fleets.js';
import { convoy } from './history.js';
import { goodKnown, yearOf } from './settlements.js';
import { commissioned } from './convoy.js';
import { minding, canvasPower } from './topmen.js';
import { prospects, errand, engage, chaseTick, underWind, way } from './chases.js';

/** A captain fresh from beating one villain, or barely afloat, is not found by the next: he gets a chance to reach a yard. */
export const RESPITE = 3; // days, some twelve minutes
export const spent = (w) => w.time.totalDays < Math.max(w.flags.villainBeaten ?? -99, w.flags.shipLost ?? -99) + RESPITE || !!w.ship && w.ship.hull < (w.ship.hullMax || 1) * 0.35;
export const GLOATS = 6; // days a villain who has beaten you leaves you alone: some twenty minutes of play
/** He has won: he draws off, and does not come back while the beaten captain limps home. */
export function triumph(w, e) { makeOff(e, clockOf(w)); const st = w.nemesisState?.[e.nemesisId]; if (st) { st.lostUntil = Math.max(st.lostUntil || 0, w.time.totalDays + GLOATS); st.hunting = false; } } // satisfied, he lets the trail go cold: he may take it up again, or another may
const DEN = 1100; // how near his harbour a villain is found at home
/** Off the beach. Only a ship that is nearly ashore is moved: a pilot's shallow is still water, and pushing her out of it held her there for ever. */
const afloat = (e) => { if (landDistance(e.x, e.z) > -25) toOpenWater(e, 25); };

/** A ship is named in the tongue of the people who launched her. Enough of each that a long voyage does not keep meeting the same ones. */
const NAMES = {
  England: ['Sea Sprite', 'Morning Star', 'Wandering Gull', 'Lucky Martha', 'Fair Wind', 'Cormorant', 'Kestrel', 'Crown and Anchor', 'Good Intent',
    'Speedwell', 'Providence', 'Prosperous', 'Hopewell', 'Mary Rose', 'Swallow', 'Content', 'Endeavour', 'Bonaventure', 'Blessing', 'Unity', 'Dolphin', 'Golden Fleece', 'Society', 'Katherine', 'True Love', 'Recovery'],
  France: ['Le Soleil', 'La Bonne Aventure', 'Le Cormoran', 'La Belle Marie', 'Le Saint-Louis', 'L\u2019Espérance', 'La Mouette', 'Le Dauphin',
    'La Fortune', 'Le Saint-Esprit', 'La Sainte-Anne', 'Le Lion', 'La Perle', 'L\u2019Aimable', 'Le Griffon', 'La Colombe', 'Le Triton', 'La Notre-Dame', 'Le Saint-Pierre', 'La Fidèle', 'L\u2019Aurore', 'Le Faucon', 'La Subtile'],
  Spain: ['Santa Ana', 'San Cristóbal', 'Nuestra Señora', 'San José', 'La Candelaria', 'Santa Rosalía', 'El Gavilán', 'San Telmo',
    'Nuestra Señora del Rosario', 'San Juan Bautista', 'Santa Bárbara', 'San Antonio', 'La Concepción', 'Santa Catalina', 'San Felipe', 'El Santo Cristo', 'La Trinidad', 'San Francisco', 'Santa Clara', 'La Soledad', 'San Ignacio', 'Santa Teresa', 'El Rosario', 'San Martín'],
  Netherlands: ['De Vergulde Draeck', 'De Zeemeeuw', 'Vrouw Anna', 'De Hoop', 'Het Witte Paard', 'De Eendracht', 'De Goede Vrouw', 'Sint Joris',
    'De Vrijheid', 'De Zwarte Leeuw', 'Het Wapen van Hoorn', 'De Liefde', 'De Fortuin', 'De Gouden Zon', 'Sint Pieter', 'De Prins Willem', 'De Vliegende Hert', 'Maria', 'De Haas', 'De Eenhoorn', 'De Neptunus', 'De Zwaan', 'De Roode Haan'],
  Pirate: ['Revenge', 'Black Tern', 'Sea Wolf', 'Gilded Drake', 'Pearl Diver', 'Merry Christmas', 'Second Helping', 'Bachelor\u2019s Delight',
    'Night Rambler', 'Fancy', 'Flying Horse', 'Ranger', 'Good Fortune', 'Batchelor\u2019s Adventure', 'Scowerer', 'Most Holy Trinity', 'Blessing of Tortuga', 'Mayflower', 'Rover', 'Snap Dragon', 'Little Ranger', 'Cutlass', 'Black Joke'],
};
/** A name from her own country, and not one already borne by a ship of yours or one in sight while there is another to give. */
export const christen = (nation, roll, borne = new Set()) => { const all = NAMES[nation] || NAMES.Pirate, l = all.filter((n) => !borne.has(n)), from = l.length ? l : all; return from[Math.floor(roll * from.length)]; };
export const borneNow = (w) => new Set([w.ship, ...(w.fleet || []), ...w.entities.filter((e) => e.alive)].map((s) => s?.name).filter(Boolean));
/** Traders and passenger ships run from an enemy. They never begin a fight; whether there is one is the captain's choice. */
export const seeksFight = (e) => !['merchant', 'smuggler', 'immigrant', 'governor', 'treasure', 'war_declaration'].includes(e.kind);

/** The way to somewhere that is no harbour. Finding it is dear, so the next mark is kept until it is reached or the end has moved. */
export function seaMark(e, tx, tz) {
  const m = e.mark; if (m && m.n-- > 0 && Math.hypot(m.x - e.x, m.z - e.z) > 60 && Math.hypot(m.tx - tx, m.tz - tz) < 150) return m.last ? { x: tx, z: tz } : m;
  const v = avoidIslands(e.x, e.z, tx, tz); return (e.mark = { x: v.x, z: v.z, tx, tz, n: 400, last: v.x === tx && v.z === tz });
}

export class AIDirector {
  constructor(world) {
    this.world = world;
    this.spawnClock = 0;
    this.thinkClock = 0;
    this.encounterCooldown = 45; // from the first moment, not the first tick: a career opened beside an enemy must not begin in his guns
  }

  /** No two hulls in one piece of water: whoever is lighter gives way. Ships in the player's fight are steered by the fight. */
  keepApart(dt) {
    const s = this.world.entities.filter((e) => e.alive && !e.sunk), len = (e) => SHIP_BY_ID.get(e.shipClass)?.length || 24;
    for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) {
      const a = s[i], b = s[j], dx = b.x - a.x, dz = b.z - a.z; if (Math.abs(dx) > 60 || Math.abs(dz) > 60) continue;
      const A = len(a), B = len(b), room = (A + B) * 0.36, d = Math.hypot(dx, dz); if (d >= room) continue;
      const ux = d > 0.1 ? dx / d : 1, uz = d > 0.1 ? dz / d : 0, push = Math.min(room - d, (2 + (room - d) * 0.8) * dt), fa = a.engaged ? 0 : b.engaged ? 1 : B / (A + B), fb = b.engaged ? 0 : 1 - fa;
      a.x -= ux * push * fa; a.z -= uz * push * fa; b.x += ux * push * fb; b.z += uz * push * fb;
    }
  }

  update(dt) {
    const w = this.world;
    this.spawnClock += dt;
    this.thinkClock += dt;
    this.encounterCooldown = Math.max(0, (this.encounterCooldown || 0) - dt);
    const player = w.ship ? w.playerPos || { x: 0, z: 0 } : null;

    // A sea with nobody on it is a bad first impression.
    if (player && !this.peopled) { this.peopled = true; if (!w.entities.some((e) => e.alive)) for (let i = 0; i < 5; i++) this.spawnAmbient(player, true); this.encounterCooldown = Math.max(this.encounterCooldown, 45); }
    // Spawn ambient shipping around the player, capped.
    const ambient = w.entities.filter((e) => e.alive && !e.special && e.kind !== 'nemesis');
    if (this.spawnClock > 12 && ambient.length < Math.min(AI.maxShips, 18) && player) {
      this.spawnClock = 0;
      this.spawnAmbient(player);
    }

    if (player && this.thinkClock > AI.thinkInterval) { stationSquadrons(w, this, player); convoy(w, this, player); }
    // Periodic decisions (staggered to spread cost).
    if (this.thinkClock > AI.thinkInterval) {
      this.thinkClock = 0;
      for (const e of w.entities) {
        if (e.alive && !e.special && e.kind !== 'nemesis' && !e.convoy && !e.courier) this.decide(e);
      }
      this.updateNemeses();
    }

    for (const e of w.entities) if (e.alive && e.shipClass) { const news = minding(e, w.weather, dt); if (news) w.events.emit('sailHandled', { entity: e, news }); }
    chaseTick(w, dt);
    for (const e of w.entities) {
      if (!e.alive) continue;
      if (e.special) continue; // world.advanceSpecial owns special traffic
      if (e.engaged && w.flags?.inBattle && (e.kind !== 'nemesis' || e.inFight)) continue; // the battle steers her
      if (e.kind === 'nemesis') { this.moveHunter(e, dt); continue; }
      this.move(e, dt);
    }
    this.keepApart(dt);

    // Cull far ships.
    if (player) {
      w.entities = w.entities.filter((e) => e.alive && (!e.special && e.kind !== 'nemesis'
        ? Math.hypot(e.x - player.x, e.z - player.z) < AI.despawnRadius || e.engaged || e.convoy || e.courier
        : true));
    }
  }

  spawnAmbient(player, peaceful = false) {
    const w = this.world;
    const r = w.rng;
    const roll = r.next();
    let kind;
    if (roll < 0.46) kind = 'merchant';
    else if (peaceful) kind = roll < 0.75 ? 'merchant' : 'smuggler';
    else if (roll < 0.68) kind = 'navy';
    else if (roll < 0.84) kind = 'pirate';
    else kind = 'smuggler';
    // Who is about depends on whose coast it is, and on the year.
    const { nation, goal, from, out } = this.traffic(player, kind);
    const angle = r.float(0, Math.PI * 2);
    const dist = r.float(450, 1100);
    const { x, z } = toOpenWater({ x: player.x + Math.cos(angle) * dist, z: player.z + Math.sin(angle) * dist });
    const famous = legendAfloat(w, (o) => this.spawnShip(o), { kind, x, z }); if (famous) return famous;
    const e = this.spawnShip({ kind, nation, x, z, goalPort: goal, cargo: from ? this.lading(from, kind) : null });
    if (out && e) { e.goalPort = null; e.bound = { ...EUROPE }; e.out = true; } // a planter's ship, going home full
    return e;
  }

  /** One ship's errand: her flag, the port that loaded her and the port that wants it. */
  traffic(at, kind) {
    const w = this.world, r = w.rng, y = yearOf(w), d = (p) => { const q = portPosition(p); return Math.hypot(q.x - at.x, q.z - at.z); }, pick = (l) => { const s = l.map((p) => (0.4 + p.wealth) / (500 + d(p))); let t = r.next() * s.reduce((a, b) => a + b, 0); return l[s.findIndex((x) => (t -= x) <= 0)] || l[0]; };
    if (kind === 'pirate') return { nation: 'Pirate' };
    const near = Object.values(w.ports).filter((p) => d(p) < 4500), towns = near.filter((p) => p.isPort), local = w.nearestPort(at.x, at.z, 900)?.port;
    if (local?.stage === 'native' && r.next() < 0.45) return { nation: 'Native' };
    if (!towns.length) return { nation: local?.nation && local.nation !== 'Pirate' && !local.folk ? local.nation : 'Spain' };
    const shut = towns.filter((p) => p.owner === 'Spain'), crowns = ['Netherlands', 'England', 'France'];
    if (kind === 'smuggler' && shut.length && r.next() < 0.75) { const to = pick(shut); return { nation: r.next() < (y < 1690 ? 0.6 : 0.4) ? 'Netherlands' : crowns[1 + Math.floor(r.next() * 2)], goal: to.id }; } // cloth in by night, cocoa and hides out
    const a = pick(towns); if (kind !== 'merchant') return { nation: a.owner };
    // The Dutch carried everybody's sugar until the English and then the French made it a crime.
    const hauler = a.owner !== 'Spain' && y > 1625 && r.next() < (a.owner === 'England' ? (y < 1652 ? 0.5 : 0.08) : a.owner === 'France' ? (y < 1665 ? 0.55 : 0.12) : 0) ? 'Netherlands' : a.owner;
    if (a.owner !== 'Spain' && r.next() < 0.35) return { nation: hauler, from: a, goal: a.id, out: true };
    const want = Object.values(w.ports).filter((p) => p !== a && p.owner === a.owner && (p.isPort || p.type === 'mission')).sort((p, q) => d(p) - d(q)).slice(0, 5); const b = want.length ? pick(want) : a;
    return { nation: hauler, from: a, goal: b.id };
  }
  /** What she loaded: mostly what the place makes. */
  lading(port, kind) {
    const r = this.world.rng, m = Object.entries(port.makes || {}); if (!m.length || kind !== 'merchant') return this.randomCargo(kind, r);
    let t = r.next() * m.reduce((a, [, v]) => a + v, 0); const [good] = m.find(([, v]) => (t -= v) <= 0) || m[0]; return { [good]: Math.floor(r.float(8, 45) * (['silver', 'pearls', 'jewels'].includes(good) ? 0.35 : 1)) };
  }

  spawnShip({ kind = 'merchant', nation = 'Spain', x, z, classId = null, name = null, goalPort = null, valuable = null, cargo = null }) {
    const w = this.world;
    const r = w.rng;
    const cls = SHIP_BY_ID.get(classId || classFor(kind, nation, this.world.time.year, r)) || SHIP_BY_ID.get('fluyt');
    const crewCap = cls.maxCrew;
    const goal = goalPort || this.pickPort(nation, x, z)?.id;
    const e = w.spawnEntity({
      kind, nation, shipClass: cls.id, name: name || (cls.id === 'war_canoe' ? 'War Canoe' : christen(kind === 'pirate' ? 'Pirate' : nation, r.next(), borneNow(w))),
      x, z, heading: r.float(0, Math.PI * 2),
      hull: cls.hull, hullMax: cls.hull,
      sails: 1, crew: Math.max(8, Math.round(crewCap * r.float(0.45, 0.85))), crewMax: crewCap,
      cargo: cargo || this.randomCargo(kind, r),
      valuable: valuable ?? Math.round(cls.price * r.float(0.06, 0.22)),
      gold: Math.round(cls.price * r.float(0.08, 0.3)),
      goalPort: goal, homePort: goal,
      speed: cls.speed * 0.9,
      ai: { mode: kind === 'merchant' || kind === 'smuggler' ? 'trade' : kind === 'navy' ? 'patrol' : 'raid', timer: r.float(5, 30) },
      engaged: false,
    });
    return e;
  }

  randomCargo(kind, r) {
    const y = yearOf(this.world), pool = kind === 'merchant' ? ['cloth', 'food', 'hides', 'tobacco', 'spices', 'silver', ...(y > 1640 ? ['sugar', 'sugar', 'cocoa'] : []), ...(y > 1665 ? ['logwood'] : [])]
      : kind === 'smuggler' ? ['rum', 'guns', 'spices', 'cloth']
        : kind === 'pirate' ? ['rum', 'jewels', 'sugar', 'silver']
          : ['food', 'guns', 'cannons'];
    const good = pool.filter((g) => goodKnown(g, y))[Math.floor(r.next() * pool.length)] || pool[0];
    return { [good]: Math.floor(r.float(8, 45)) };
  }

  pickPort(nation, x, z) {
    const w = this.world;
    let list = Object.values(w.ports).filter((p) => p.isPort && (nation === 'Pirate' ? true : p.nation === nation));
    if (!list.length) list = Object.values(w.ports).filter((p) => (nation === 'Native' ? p.stage === 'native' : p.type === 'haven' || p.shared === nation)); // a flag with no town out here trades where it is let in
    if (!list.length) return null;
    let best = list[0], bd = Infinity;
    for (const p of list) {
      const pos = portPosition(p);
      const d = Math.hypot(pos.x - x, pos.z - z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  decide(e) {
    const w = this.world; if (sated(e, clockOf(w))) { e.ai.mode = 'flee'; return; } if (e.green) { e.ai.mode = 'hunt'; return; } // the Magpie comes to be caught
    const player = w.player;
    const px = w.playerPos?.x ?? 0, pz = w.playerPos?.z ?? 0;
    const dist = Math.hypot(e.x - px, e.z - pz);
    const hostile = this.isHostileToPlayer(e);
    const strength = (SHIP_BY_ID.get(e.shipClass)?.maxGuns || 4) * e.crew / Math.max(1, e.crewMax);
    const playerStrength = (SHIP_BY_ID.get(w.ship?.classId)?.maxGuns || 4) * (w.ship?.crew || 0) / Math.max(1, w.ship?.crewMax || 1);
    const storm = w.weather.storm;

    const scores = [];
    scores.push({ mode: 'trade', score: (e.kind === 'merchant' || e.kind === 'smuggler') ? 1.2 + e.ai.timer * 0.01 : 0.1 });
    scores.push({ mode: 'patrol', score: e.kind === 'navy' ? 0.9 : 0.1 });
    scores.push({ mode: 'raid', score: e.kind === 'pirate' ? 1.1 + (w.politics.wars.length * 0.1) : 0.15 });
    // Hunting the player is a utility decision, not a scripted aggro.
    const eager = w.difficultyData?.aiAggression ?? 1;
    if (hostile && dist < 900 * (1 - Math.min(0.8, w.modifiers?.evasion || 0))) {
      const odds = playerStrength > 0 ? strength / playerStrength : 2;
      if (e.kind === 'merchant' || e.kind === 'smuggler') { if (dist < 340 && odds < 1.6) scores.push({ mode: 'flee', score: 1.75 }); } // a trader has a cargo to think of
      else if ((!sheltered(w) && !spares(w, e) && !(this.encounterCooldown > 0)) || e.green) scores.push({ mode: 'hunt', score: (0.6 + Math.min(1.5, odds) * 0.8) * eager + (player.fame / 126) * 0.5 - storm * 0.3 - (dist / 900) * 0.5 });
      if (odds < 0.5) scores.push({ mode: 'flee', score: 1.6 - odds });
    }
    if (e.hull < e.hullMax * 0.35) scores.push({ mode: 'flee', score: 2.0 });
    if (e.kind === 'navy' && w.politics.wars.length) scores.push({ mode: 'raid', score: 0.7 });
    for (const p of prospects(w, e, storm)) scores.push(p); // the rest of the world has its own quarrels
    if (e.ai.mode === 'struck') return;
    let best = scores.reduce((a, b) => (b.score > a.score ? b : a));
    if (best.foe !== e.ai.foe) { e.ai.foe = best.foe ?? null; }
    if (best.mode !== e.ai.mode) {
      e.ai.mode = best.mode;
      e.ai.timer = 20 + w.rng.float(0, 30);
      if (best.mode === 'trade' || best.mode === 'patrol' || best.mode === 'raid') {
        const targetNation = best.mode === 'raid' ? this.enemyNation(e.nation) : e.nation;
        const p = this.pickPort(targetNation === 'Pirate' ? 'Pirate' : targetNation, e.x, e.z);
        if (p && !(best.mode === 'trade' && w.ports[e.goalPort])) e.goalPort = p.id; // a trader who has shaken off trouble goes on to where the cargo is wanted
      }
    }
    e.ai.timer -= AI.thinkInterval;
  }

  isHostileToPlayer(e) {
    const w = this.world;
    if (e.kind === 'pirate' || e.wronged) return true; // she has been fired on
    if (!e.nation || e.nation === 'Pirate') return false;
    return shunned(w, e.nation);
  }

  enemyNation(nation) {
    const w = this.world;
    const war = w.politics.wars.find(([a, b]) => a === nation || b === nation);
    if (war) return war[0] === nation ? war[1] : war[0];
    return NATIONS.filter((n) => n !== nation && n !== 'Native')[0];
  }

  move(e, dt) {
    const w = this.world;
    const pos = w.playerPos || { x: 0, z: 0 };
    const cls = SHIP_BY_ID.get(e.shipClass) || SHIP_BY_ID.get('sloop');
    const baseSpeed = cls.speed * 0.9;
    let tx, tz, speedMult = 1;
    if (e.ai.mode === 'struck') { e.speed = 0; return; }
    if (engage(w, e, dt)) return;
    const job = e.convoy || e.courier ? commissioned(w, e) : ['chase', 'evade', 'escort', 'shelter'].includes(e.ai.mode) ? errand(w, e, dt) : null; e.ai.mode ||= e.kind === 'navy' ? 'patrol' : e.kind === 'pirate' ? 'raid' : 'trade';
    const bound = !job && !['hunt', 'flee'].includes(e.ai.mode) && !(e.station && w.ports[e.station]); // for a port, and not after a ship: the pilot would take her to the port instead
    if (job) { tx = job.x; tz = job.z; speedMult = job.k; }
    else if (e.ai.mode === 'hunt' || e.ai.mode === 'flee') {
      const dx = e.x - pos.x, dz = e.z - pos.z;
      const d = Math.hypot(dx, dz) || 1;
      if (e.ai.mode === 'hunt') { tx = pos.x; tz = pos.z; }
      else { tx = e.x + (dx / d) * 600; tz = e.z + (dz / d) * 600; }
    } else if (e.station && w.ports[e.station]) { // beating up and down before a blockaded harbour
      const p = w.ports[e.station], q = portPosition(p), a = Math.atan2(e.z - q.z, e.x - q.x) + 0.45, r = islandReach(p) + 170;
      tx = q.x + Math.cos(a) * r; tz = q.z + Math.sin(a) * r; speedMult = 0.45;
    } else {
      const goal = e.goalPort && w.ports[e.goalPort], lead = e.guards && w.entities.find((q) => q.id === e.guards && q.alive && !q.engaged);
      if (lead) { const s = Math.sin(lead.heading || 0), c = Math.cos(lead.heading || 0), side = e.id % 2 ? 1 : -1; tx = lead.x + c * side * 95 - s * 25; tz = lead.z - s * side * 95 - c * 25; speedMult = clamp((lead.pace || 11) * (Math.hypot(tx - e.x, tz - e.z) > 40 ? 1.5 : 1) / (baseSpeed * 0.8), 0.4, 3); }
      else if (e.out) { tx = e.bound.x; tz = e.bound.z; if (Math.hypot(tx - e.x, tz - e.z) < 90) { e.alive = false; return; } }
      else if (!goal) {
        const p = this.pickPort(e.nation === 'Pirate' ? 'Pirate' : e.nation, e.x, e.z);
        if (p) e.goalPort = p.id;
        return;
      } else {
      const gp = portPosition(goal);
      // Wander slightly so routes are not straight lines.
      const wobble = Math.sin(w.time.totalDays * 0.4 + e.id) * 60;
      tx = gp.x + wobble; tz = gp.z + wobble * 0.6;
      const d = Math.hypot(tx - e.x, tz - e.z);
      if (d < islandReach(goal) + 110) {
        this.arriveAtPort(e, goal);
        const next = this.pickPort(e.nation === 'Pirate' ? 'Pirate' : e.nation, e.x, e.z);
        if (next && next.id === goal.id) {
          // pick a different destination
          const list = Object.values(w.ports).filter((p) => p.isPort && p.nation === goal.nation);
          if (list.length) e.goalPort = list[Math.floor(w.rng.next() * list.length)].id;
        } else if (next) e.goalPort = next.id;
      }
      }
    }
    const via = !job && (e.guards || e.out || !bound) ? seaMark(e, tx, tz) : avoidIslands(e.x, e.z, tx, tz, job ? job.port : e.goalPort);
    const dx = via.x - e.x, dz = via.z - e.z;
    const desired = giveWay(e, underWind(w, e, Math.atan2(dx, dz)), e.speed || baseSpeed, cls.length || 24, w.underWay && w.playerPos && Math.hypot(w.underWay.x - w.playerPos.x, w.underWay.z - w.playerPos.z) < 40 ? w.underWay : null);
    let diff = desired - e.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const turnRate = 0.35 + cls.turn * 0.2;
    e.heading += clamp(diff, -turnRate * dt, turnRate * dt);
    const stormPenalty = (1 - w.weather.storm * 0.15) * canvasPower(e.canvas); // a head sea, and what she dares to carry in it
    const speed = baseSpeed * speedMult * stormPenalty * rigFactor(e) * way(w, e) * (w.weather.calm > 0 ? 0.55 : 1);
    e.x += Math.sin(e.heading) * speed * dt;
    e.z += Math.cos(e.heading) * speed * dt;
    afloat(e);
    e.speed = speed;
  }

  arriveAtPort(e, port) {
    const w = this.world;
    if (e.ai.mode === 'trade' && port.blockade) { e.ai.timer = 10; return; } // turned back at the harbour mouth
    if (e.ai.mode === 'trade' && e.cargo) {
      for (const [id, qty] of Object.entries(e.cargo)) {
        if (port.market[id]) port.market[id].stock += qty;
      }
      port.prosperity = Math.min(1.2, port.prosperity + 0.002);
      e.cargo = this.lading(port, 'merchant');
    }
    if (e.ai.mode === 'raid') {
      port.wealthF = Math.max(1, port.wealthF - 0.08);
      port.wealth = Math.round(port.wealthF);
      port.unrest = Math.min(1, port.unrest + 0.05);
      port.garrison = Math.max(8, port.garrison - 4);
      if (w.rng.next() < 0.15 && port.defense > 1) {
        port.defense = Math.max(1, port.defense - 1);
        w.events.emit('worldEvent', { text: `Pirates have battered the defences of ${port.name}.` });
      }
      e.cargo = this.randomCargo('pirate', w.rng);
    }
    if (e.hullMax && !port.blockade) { e.hull = e.hullMax; e.sails = 1; e.mastDown = false; e.gunsLost = 0; e.crew = Math.max(e.crew || 0, Math.round((e.crewMax || 20) * 0.6)); e.robbed = false; } // a yard, and a tavern full of hands
    // NPC trade also changes prices.
    e.ai.timer = 10;
  }

  updateNemeses() {
    const w = this.world;
    for (const [id, st] of Object.entries(w.nemesisState)) {
      if (st.defeated && !st.atLarge) continue;
      const n = NEMESIS_BY_ID.get(id);
      if (!n) continue;
      const active = w.entities.find((e) => e.alive && e.kind === 'nemesis' && e.nemesisId === id);
      if (active?.lair && st.hunting) active.lair = null;
      // The talk is that he was seen in some port: a captain who goes and looks finds him riding off it, and may leave him be.
      const den = !st.hunting && !active && w.playerPos && !sheltered(w) && !w.flags.inBattle && !w.entities.some((e) => e.alive && e.lair) && w.ports[st.lastSeen], off = den && roadstead(den);
      if (off && Math.hypot(off.x - w.playerPos.x, off.z - w.playerPos.z) < DEN) { this.spawnNemesis(n, st, toOpenWater({ x: off.x + 160, z: off.z + 420 }), den.id); continue; }
      if (st.hunting && !active && w.playerPos && !sheltered(w) && !spent(w) && !(st.lostUntil > w.time.totalDays)) {
        const angle = w.rng.float(0, Math.PI * 2);
        const dist = 700 + w.rng.float(0, 200);
        this.spawnNemesis(n, st, { x: w.playerPos.x + Math.cos(angle) * dist, z: w.playerPos.z + Math.sin(angle) * dist });
      }
    }
  }
  /** He comes in sight. `lair` is the port he is riding off, when it is he who has been found. */
  spawnNemesis(n, st, at, lair = null) {
    const w = this.world, cls = SHIP_BY_ID.get(n.flagship), might = n.strength * (1 + 0.12 * (st.grudge || 0)); // a man with a grudge refits
    const e = w.spawnEntity({
      kind: 'nemesis', nemesisId: n.id, nation: n.nation, shipClass: n.flagship, name: n.flagshipName || cls.name, x: at.x, z: at.z,
      heading: 0, hull: cls.hull * might, hullMax: cls.hull * might, sails: 1, crew: Math.round(cls.maxCrew * 0.9), crewMax: cls.maxCrew,
      valuable: n.gold, gold: n.gold, cargo: { silver: 20, jewels: 4 }, speed: cls.speed, ai: { mode: 'hunt', timer: 999 }, engaged: true, cannotFlee: true, lair, waiting: !!lair,
    });
    w.events.emit('nemesisNear', { nemesis: n, entity: e }); w.log(lair ? `${n.name} is lying off ${w.ports[lair].name}.` : `${n.name} has found you. ${n.taunt || ''}`, 'danger'); return e;
  }

  moveHunter(e, dt) {
    const w = this.world;
    const pos = w.playerPos || { x: 0, z: 0 };
    if (!e.lair && w.nemesisState[e.nemesisId]?.lostUntil > w.time.totalDays) e.sated = Math.max(e.sated || 0, clockOf(w) + 1);
    const had = sated(e, clockOf(w)), away = Math.atan2(e.x - pos.x, e.z - pos.z); // he has had his victory, and stands off with it
    if (had && Math.hypot(e.x - pos.x, e.z - pos.z) > 1500) { e.alive = false; const st = w.nemesisState[e.nemesisId]; if (st) st.lostUntil = w.time.totalDays + GLOATS; return; }
    const to = had ? { x: e.x + Math.sin(away) * 900, z: e.z + Math.cos(away) * 900 } : course(w, e, pos); e.waiting = to.waiting; if (to.gone) { e.alive = false; const st = w.nemesisState[e.nemesisId]; if (st && !e.lair) st.lostUntil = w.time.totalDays + 3; return; }
    if (e.pounced) { e.pounced = false; w.log(`${NEMESIS_BY_ID.get(e.nemesisId).name} has seen enough, and is coming down on you.`, 'danger'); w.events.emit('nemesisPounces', { nemesis: NEMESIS_BY_ID.get(e.nemesisId) }); }
    if (!(e.pilot?.t > 0)) { const v = avoidIslands(e.x, e.z, to.x, to.z); e.pilot = v.x === to.x && v.z === to.z ? { t: 0.5 } : { t: 1.2, x: v.x, z: v.z }; } e.pilot.t -= dt; // round the headland, not through it
    const d = Math.hypot(to.x - e.x, to.z - e.z) || 1, dx = (e.pilot.x ?? to.x) - e.x, dz = (e.pilot.z ?? to.z) - e.z;
    const desired = Math.atan2(dx, dz);
    let diff = desired - e.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    e.heading += clamp(diff, -0.5 * dt, 0.5 * dt);
    const speed = (SHIP_BY_ID.get(e.shipClass)?.speed || 8) * 0.85 * rigFactor(e) * canvasPower(e.canvas);
    if (d > (e.waiting ? 20 : 70) || e.pilot.x != null) {
      e.x += Math.sin(e.heading) * speed * dt;
      e.z += Math.cos(e.heading) * speed * dt;
      afloat(e);
    }
    e.speed = speed;
  }
}

// Public helpers used by quests, governors and the world map.
export function spawnEncounter(world, { kind = 'merchant', nation = 'Spain', distance = 260, bearing = null } = {}) {
  const pos = world.playerPos || { ...projectLonLat(-75, 15) };
  const angle = bearing ?? world.rng.float(0, Math.PI * 2);
  const { x, z } = toOpenWater({ x: pos.x + Math.cos(angle) * distance, z: pos.z + Math.sin(angle) * distance });
  return world.ai.spawnShip({ kind, nation, x, z });
}

export function spawnNemesisAt(world, nemesisId, { distance = 700 } = {}) {
  const st = world.nemesisState[nemesisId];
  if (!st || (st.defeated && !st.atLarge)) return null;
  st.hunting = true;
  world.ai.updateNemeses();
  return world.entities.find((e) => e.kind === 'nemesis' && e.nemesisId === nemesisId) || null;
}

export function nearbyShips(world, radius = 500) {
  const pos = world.playerPos || { x: 0, z: 0 };
  return world.entities
    .filter((e) => e.alive && Math.hypot(e.x - pos.x, e.z - pos.z) < radius)
    .sort((a, b) => Math.hypot(a.x - pos.x, a.z - pos.z) - Math.hypot(b.x - pos.x, b.z - pos.z));
}

export const legendAtPort = (world, portId) => LEGENDS.filter((l) => living(world, l) && tableOf(world, l) === portId);
