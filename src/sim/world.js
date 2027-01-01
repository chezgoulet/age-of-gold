// The living world: clock, weather, ports, politics, fleets, quests and the
// player. This module owns state only; systems live in sibling modules and the
// renderer never mutates simulation state directly.
import { rewindGraces } from './seafight.js';
import { serve } from './honours.js';
import { seasonWind, turnWind, veerFor } from './trades.js';
import { fleetTick, troubleTick } from './company.js';
import { RNG, clamp, lerp } from '../core/rng.js';
import { sheltered, lingers } from './firstvoyage.js';
import { hurricaneTick, hurricaneForce, hurricaneWind, stormWind } from './hurricane.js';
import { governorTick } from './governors.js';
import { EventBus } from '../core/events.js';
import { TIME, DIFFICULTY, FAME, SAVE_VERSION, RENOWN, LUSTRE } from './config.js';
import {
  PORTS, PORT_BY_ID, ERA_BY_ID, ERAS, SHIPS, SHIP_BY_ID, NEMESES, CITIES,
  TREASURES, FRAGMENTS, DAUGHTERS, GOODS,
} from './content.js';
import { createPlayer, pushLog, ageTick, derivedStats, addFame } from './player.js';
import { initPortState, portTick, recomputePrices } from './economy.js';
import { settleTick, adopt, placeDaughters, unwelcome, goodKnown, yearOf } from './settlements.js';
import { historyTick, chronicle, arrive } from './history.js';
import { placeKin } from './kin.js';
import { fateTick } from './fates.js';
import { shunned, blockadeTick } from './standing.js';
import { initPolitics, politicsTick, factionsAtWar, nemesisTick, spawnSpecial, declareWar } from './politics.js';
import { AIDirector, seaMark } from './ai.js';
import { createQuestLog, questTick, refreshBoard } from './quests.js';
import { salvageShip } from './combat.js';
import { crewTick, jury } from './crew.js';
import { portPosition, avoidIslands, islandReach } from './geography.js';
import { tradeRouteTick } from './economy.js';

export class World {
  constructor({ seed = Date.now() & 0xffffffff, eraId = '1680', player = {}, difficulty = 'normal' } = {}) {
    this.version = SAVE_VERSION;
    this.seed = seed >>> 0;
    this.eraId = ERA_BY_ID.has(eraId) ? eraId : '1680';
    this.era = ERA_BY_ID.get(this.eraId);
    this.difficulty = DIFFICULTY[difficulty] ? difficulty : 'normal';
    this.difficultyData = DIFFICULTY[this.difficulty];
    this.events = new EventBus();
    this.rng = new RNG(this.seed, 'world');
    this.time = { day: 1, year: this.era.startYear, hour: TIME.startHour, totalDays: 0, speed: 1 };
    this.weather = {
      windDir: seasonWind(1) + this.rng.float(-0.35, 0.35), windSpeed: 12, gust: 0,
      cloud: 0.25, storm: 0, rain: 0, lightning: 0, visibility: 1,
      season: 'dry', frontTimer: this.rng.float(600, 1800),
    };
    this.player = createPlayer({ ...player, era: this.era, seed: this.seed });
    this.player.name = player.name || 'Rafael Valdez';
    this.player.specialty = player.specialty || 'Swordfighting';
    this.player.nation = player.nation || 'England';
    this.ports = {};
    for (const p of PORTS) this.ports[p.id] = initPortState(p, this);
    placeDaughters(this); this.politics = initPolitics(this.era, this.rng);
    this.entities = [];
    this.nextEntityId = 1;
    this.quests = createQuestLog(this);
    this.nemesisState = {};
    for (const n of NEMESES) {
      this.nemesisState[n.id] = { id: n.id, defeated: false, captured: false, hunting: false, lastSeen: berth(this, n.port), sightings: 0 };
    }
    this.treasureState = Object.fromEntries(TREASURES.map((t) => [t.id, { found: false }]));
    this.cityState = Object.fromEntries(CITIES.map((c) => [c.id, { discovered: false, cleared: false, fragments: [] }]));
    this.fragmentState = Object.fromEntries(FRAGMENTS.map((f) => [f.id, { found: false }]));
    this.flags = {
      tutorial: {}, introSeen: false, retirementDue: false, forcedRetirement: false,
      inBattle: false, boarded: false, photoMode: false,
    };
    chronicle(this); placeKin(this);
    this.dynasty = { generation: 1, heirs: [] };
    this.relations = {};
    for (const d of DAUGHTERS) this.relations[d.id] = { affection: 0, met: false, danced: 0, gifted: [], married: false, info: [] };
    this.story = { chapter: 0, lastNemesisDay: 0 };
    this.tradeRoutes = []; this.priceBook = {};
    this.playerPos = null;
    this.quests.maps = [];
    this.ai = new AIDirector(this);
    this._lastAgingDay = 0;
    this._lastPoliticsDay = 0;
    this._simClock = 0;
    this.ship = null;
    this.fleet = [];
    this.stats = { started: Date.now(), ticks: 0 };
  }

  // ---- Setup ----
  giveStartingShip(classId) {
    const cls = SHIP_BY_ID.get(classId) || SHIP_BY_ID.get('sloop');
    const ship = createShipInstance(cls, this);
    ship.crew = Math.min(this.era.crew, ship.crewMax);
    ship.food = this.era.food;
    this.ship = ship;
    return ship;
  }

  get dateLabel() {
    return `${this.time.day}/${this.time.year}`;
  }

  get atPort() { return this.flags.atPort || null; }
  set atPort(id) { this.flags.atPort = id; }

  // ---- Simulation advance ----
  advance(dtReal, { paused = false } = {}) {
    if (paused || dtReal <= 0) return;
    const speed = this.time.speed || 1;
    const dt = Math.min(dtReal, 0.25);
    this.stats.ticks++;
    this._simClock += dt * speed;
    const prevDay = this.time.totalDays;
    const clock = dt * speed * (this.flags.inBattle ? TIME.battlePace : 1); if (!lingers(this, clock)) this.advanceClock(clock);
    this.advanceWeather(dt * speed);
    if (this._simClock - (this._lastPoliticsDay || 0) > 4) {
      this._lastPoliticsDay = this._simClock;
      politicsTick(this, TIME.politicsDays);
      nemesisTick(this); blockadeTick(this, TIME.politicsDays);
    }
    if (Math.floor(this.time.totalDays) !== this._governedDay) { this._governedDay = Math.floor(this.time.totalDays); governorTick(this); }
    const dayFraction = this.time.totalDays - prevDay;
    for (const port of Object.values(this.ports)) portTick(port, dt * speed, this);
    this.ai.update(dt * speed);
    questTick(this, dt * speed);
    refreshBoard(this);
    this.updateShips(dt * speed);
    if (this.ship && !this.flags.inBattle && !(this._simClock - this._shotAt < 45) && jury(this.ship, dt * speed / TIME.secondsPerDay)) { this.log('Spare canvas bent and the worst holes plugged. She will get us to a yard.', 'crew'); this.events.emit('juryRigged', {}); }
    if (dayFraction > 0 || this._crewAccum == null) {
      this._crewAccum = (this._crewAccum || 0) + dayFraction + Math.min(0.25, dt * speed / TIME.secondsPerDay);
      if (this._crewAccum >= 1) {
        const days = Math.floor(this._crewAccum);
        this._crewAccum -= days;
        crewTick(this, days, TIME.calendarPerDay);
        fleetTick(this, days, TIME.calendarPerDay); const head = troubleTick(this, days); if (head && head.type !== 'mutiny') this.events.emit('trouble', head);
        tradeRouteTick(this, days); fateTick(this, days); historyTick(this); settleTick(this, days);
      }
    }
    this.checkAging();
    this.events.emit('tick', { dt: dt * speed });
  }

  advanceClock(dt) {
    const t = this.time;
    t.hour += (dt / TIME.secondsPerDay) * 24;
    while (t.hour >= 24) {
      t.hour -= 24;
      t.day += TIME.calendarPerDay;
      t.totalDays += 1;
      if (t.day > TIME.daysPerYear) { t.day -= TIME.daysPerYear; t.year += 1; this.onNewYear(); }
      if (t.totalDays % 1 === 0) this.events.emit('day', { day: t.day, year: t.year });
    }
  }

  onNewYear() {
    this.events.emit('newYear', { year: this.time.year });
    pushLog(this, `The year ${this.time.year} dawns. You are ${this.player.age}.`);
  }

  advanceWeather(dt) {
    const w = this.weather;
    const r = this.rng;
    // `storm` is what the player feels: the passing front, or a hurricane laid
    // over it. Set the front aside so the eye of the storm can fall calm.
    if (w.storm === w.felt) w.storm = w.front;
    turnWind(this, dt);
    const seasonal = Math.sin((this.time.day / 360) * Math.PI * 2 + 1.2);
    const targetSpeed = clamp(13.5 + seasonal * 3 + Math.sin(this._simClock * 0.01) * 2.5, 9, 30); // the trades hardly fail; when they do it is a calm, and the log says so
    w.calm = Math.max(0, (w.calm || 0) - dt);
    w.windSpeed = lerp(w.windSpeed, w.calm > 0 && !(w.storm > 0.2) ? targetSpeed * 0.22 : Math.max(targetSpeed, stormWind(w.storm)), clamp(dt * (w.storm > 0.2 ? 0.05 : 0.02), 0, 1));
    const g = this._simClock || 0; w.gust = (Math.sin(g * 0.23) * 0.5 + Math.sin(g * 0.57 + 1.3) * 0.32 + Math.sin(g * 1.31 + 4) * 0.18) * (0.12 + (w.storm || 0) * 0.3);
    w.frontTimer -= dt;
    if (w.frontTimer <= 0) {
      const roll = r.next();
      w.frontTimer = r.float(900, 2400);
      if (roll < 0.22 && !sheltered(this)) {
        w.rising = Math.max(w.storm, r.float(0.55, 1)); w.veer = veerFor(this, r.next()); w.cloud = Math.max(w.cloud, 0.6);
        this.events.emit('storm', { intensity: w.rising });
        pushLog(this, 'A storm front gathers on the horizon.', 'weather');
      } else if (roll < 0.5) {
        w.cloud = clamp(r.float(0.4, 0.85), 0, 1);
      } else if (roll < (w.season === 'hurricane' ? 0.66 : 0.58)) {
        w.calm = r.float(120, 300); pushLog(this, 'The wind dies. The sails hang like washing.', 'weather'); this.events.emit('calm', {});
      }
    }
    if (w.rising) { // it comes up over a minute or so, and there is that long to shorten sail
      w.storm = Math.min(w.rising, w.storm + dt * 0.014); w.cloud = Math.max(w.cloud, Math.min(0.9, 0.6 + w.storm * 0.5)); if (w.storm >= w.rising) w.rising = 0;
    }
    if (w.storm > 0) {
      if (!w.rising) w.storm = Math.max(0, w.storm - dt * 0.0015);
      w.rain = clamp(w.storm * 1.2 + r.float(-0.1, 0.1), 0, 1);
      w.lightning = r.next() < dt * 0.02 * w.storm ? 1 : Math.max(0, w.lightning - dt * 0.8);
      if (r.next() < dt * 0.01 * w.storm) this.events.emit('lightning', {});
    } else {
      w.rain = Math.max(0, w.rain - dt * 0.05);
      w.cloud = lerp(w.cloud, 0.22, clamp(dt * 0.004, 0, 1));
    }
    w.front = w.storm;
    hurricaneTick(this, dt, TIME.secondsPerDay);
    const at = this.flags.atPort && this.ports[this.flags.atPort] ? portPosition(this.ports[this.flags.atPort]) : this.playerPos, h = w.hurricane;
    const force = h && at ? hurricaneForce(h, at.x, at.z) : 0;
    if (force > 0.02) {
      if (force > w.storm) { w.storm = force; w.rain = clamp(force * 1.25, 0, 1); w.cloud = Math.max(w.cloud, 0.5 + force * 0.5); }
      const turn = hurricaneWind(h, at.x, at.z) - w.windDir;
      w.windDir += Math.atan2(Math.sin(turn), Math.cos(turn)) * clamp(dt * 0.4 * force, 0, 1);
      w.windSpeed = lerp(w.windSpeed, 12 + force * 32, clamp(dt * 0.25, 0, 1));
    }
    w.force = force; w.felt = w.storm;
    w.visibility = clamp(1 - w.storm * 0.55 - w.rain * 0.25, 0.25, 1);
    w.season = ['dry', 'wet', 'hurricane', 'dry'][Math.floor(((this.time.day - 1) / 90) % 4)] || 'dry';
  }

  isNight() { return this.time.hour < 6 || this.time.hour >= 19; }

  sunElevation() {
    const h = this.time.hour;
    return Math.sin(((h - 6) / 12) * Math.PI);
  }

  checkAging() {
    const total = this.time.totalDays;
    if (total - (this._lastAgingDay || 0) >= 1) {
      const days = total - (this._lastAgingDay || 0);
      this._lastAgingDay = total;
      const aged = ageTick(this, days);
      if (aged) this.events.emit('aged', { age: this.player.age });
    }
  }

  updateShips(dt) {
    // Non-AI-owned transient ships (special missions) are handled by AIDirector.
    for (const e of this.entities) {
      if (!e.alive) continue;
      if (e.special) {
        if (this.flags.inBattle && e.engaged) continue; // she is busy with the captain
        if (e.spawnedDay != null && this.time.totalDays - e.spawnedDay > 6) { if (e.founds || e.event || e.special === 'treasure') this.applySpecialArrival(e); e.alive = false; continue; } // history does not get lost in the post
        this.advanceSpecial(e, dt);
      }
    }
    // Keep the entity list bounded over long sessions.
    this.entities = this.entities.filter((e) => e.alive);
  }

  advanceSpecial(e, dt) {
    const dest = this.ports[e.goalPort], target = dest ? portPosition(dest) : e.bound;
    if (!target) return;
    const dx = target.x - e.x, dz = target.z - e.z;
    const d = Math.hypot(dx, dz);
    if (d < (dest ? islandReach(dest) + 40 : 60)) {
      if (dest && this.flags.atPort === dest.id && (e.founds || e.event)) return; // she stands off while the captain is ashore there
      this.applySpecialArrival(e);
      e.alive = false;
      return;
    }
    const speed = e.pace || 26;
    const via = dest ? avoidIslands(e.x, e.z, target.x, target.z, dest.id) : seaMark(e, target.x, target.z);
    const vx = via.x - e.x, vz = via.z - e.z, vd = Math.hypot(vx, vz) || 1;
    e.x += (vx / vd) * speed * dt;
    e.z += (vz / vd) * speed * dt;
    e.heading = Math.atan2(vx, vz);
  }

  applySpecialArrival(e) {
    const port = this.ports[e.goalPort];
    if (!port) return; if (arrive(this, e)) { e.arrived = true; return; }
    switch (e.kind) {
      case 'immigrant':
        port.wealthF = Math.min(4.4, port.wealthF + 1); port.wealth = Math.min(4, Math.round(port.wealthF));
        port.population = (port.population || 0) + 60;
        this.events.emit('worldEvent', { text: `Immigrants have landed at ${port.name}. Its wealth rises.` });
        break;
      case 'troops':
        port.defense = Math.min(4, port.defense + 1);
        port.garrison = Math.round(port.garrison * 1.25);
        this.events.emit('worldEvent', { text: `Troop transports have reinforced ${port.name}.` });
        break;
      case 'governor':
        port.wealthF = Math.min(4.4, port.wealthF + 1); port.wealth = Math.min(4, Math.round(port.wealthF));
        port.unrest = Math.max(0, port.unrest - 0.2);
        this.events.emit('worldEvent', { text: `A new governor takes office at ${port.name}. The town prospers.` });
        break;
      case 'war_declaration':
        if (e.foe) declareWar(this, e.nation, e.foe); else this.events.emit('worldEvent', { text: `War is declared in ${port.name}!` });
        break;
      case 'pirate':
        port.wealthF = Math.max(1, port.wealthF - 0.5);
        port.wealth = Math.round(port.wealthF);
        port.defense = Math.max(1, port.defense - 1);
        port.garrison = Math.max(8, port.garrison - 20);
        port.unrest = Math.min(1, port.unrest + 0.25);
        this.events.emit('worldEvent', { text: `Pirates have raided ${port.name}. Its wealth and defences are reduced.` });
        break;
      default: break;
    }
    if (e.patron) serve(this, e.patron, 4, 'paid for ships to come'); e.arrived = true;
  }

  // ---- Ports & travel ----
  port(id) { return this.ports[id]; }
  nearestPort(x, z, maxDist = Infinity) {
    let best = null, bd = maxDist;
    for (const p of Object.values(this.ports)) {
      const pos = portPosition(p);
      const d = Math.hypot(pos.x - x, pos.z - z);
      if (d < bd) { bd = d; best = p; }
    }
    return best ? { port: best, dist: bd } : null;
  }

  reputation(nation) {
    if (!nation || nation === 'Pirate' || nation === 'Native') return 0;
    return this.politics.reputations[nation] ?? 0;
  }

  isHostile(nation, target = 'England') {
    if (!nation || nation === 'Pirate' || nation === 'Native') return nation === 'Pirate';
    return factionsAtWar(this, nation, target);
  }

  /** True when this flag treats the captain as an enemy, at sea or in harbour. */
  shunned(nation) { return shunned(this, nation); }

  addReputation(nation, delta) {
    if (!nation) return;
    this.politics.reputations[nation] = clamp((this.politics.reputations[nation] ?? 0) + delta, -100, 100);
    this.events.emit('reputation', { nation, value: this.politics.reputations[nation] });
  }

  /** The same of a harbour, where a crown may have only half of it. */
  unwelcome(port) { return unwelcome(this, port); }

  /** `kind` names a routine deed, worth less each time it is repeated. */
  awardFame(amount, reason, kind = null) {
    if (kind && amount) { const r = (this.player.renown ||= {}), n = r[kind] || 0; r[kind] = n + 1; amount = Math.round(amount * 100 / (1 + n / (RENOWN[kind] || 4)) / (amount < 0 ? 1 : 1 + Math.max(0, this.player.fame - LUSTRE.from) / LUSTRE.ease[this.difficulty])) / 100; }
    return addFame(this, amount, reason);
  }

  log(text, kind) { return pushLog(this, text, kind); }

  // ---- Combat helpers ----
  removeEntity(id) {
    const e = this.entities.find((x) => x.id === id);
    if (e) { e.alive = false; e.sunk = true; }
    this.entities = this.entities.filter((x) => x.id !== id);
  }

  spawnEntity(opts) {
    const e = { id: this.nextEntityId++, alive: true, ...opts };
    this.entities.push(e);
    return e;
  }

  // ---- Derived player state ----
  get modifiers() { return derivedStats(this.player, this.ship); }

  // ---- Persistence ----
  serialize() {
    return structuredClone({
      version: SAVE_VERSION,
      seed: this.seed,
      eraId: this.eraId,
      difficulty: this.difficulty,
      time: this.time,
      weather: this.weather,
      player: this.player,
      ports: this.ports,
      politics: this.politics,
      entities: this.entities.filter((e) => e.alive),
      nextEntityId: this.nextEntityId,
      quests: this.quests,
      nemesisState: this.nemesisState,
      treasureState: this.treasureState,
      cityState: this.cityState,
      fragmentState: this.fragmentState,
      flags: this.flags,
      dynasty: this.dynasty,
      relations: this.relations,
      story: this.story,
      ship: this.ship,
      fleet: this.fleet,
      stats: this.stats,
      priceBook: this.priceBook, tradeRoutes: this.tradeRoutes || [],
      _wageClock: this._wageClock || 0,
      _lastAgingDay: this._lastAgingDay,
      _lastPoliticsDay: this._lastPoliticsDay,
      _simClock: this._simClock || 0,
    });
  }

  static deserialize(data) {
    const w = Object.create(World.prototype);
    Object.assign(w, {
      version: SAVE_VERSION, seed: data.seed, eraId: data.eraId, difficulty: data.difficulty || 'normal',
      era: ERA_BY_ID.get(data.eraId) || ERAS[ERAS.length - 1],
      events: new EventBus(),
      rng: new RNG(data.seed, 'world'),
      time: data.time, weather: data.weather, player: data.player,
      ports: data.ports, politics: data.politics,
      entities: data.entities || [], nextEntityId: data.nextEntityId || 1,
      quests: data.quests, nemesisState: data.nemesisState, treasureState: data.treasureState,
      cityState: data.cityState, fragmentState: data.fragmentState, flags: data.flags,
      dynasty: data.dynasty, relations: data.relations, story: data.story || { chapter: 0, lastNemesisDay: 0 },
      ship: data.ship, fleet: data.fleet || [], stats: data.stats || { ticks: 0 },
      priceBook: data.priceBook || {}, tradeRoutes: data.tradeRoutes || [], _wageClock: data._wageClock || 0, difficultyData: DIFFICULTY[data.difficulty || 'normal'],
      playerPos: null,
      _lastAgingDay: data._lastAgingDay || 0, // Measured on the simulation clock, which restarts at zero with each load.
      _lastPoliticsDay: 0,
      _simClock: 0,
    });
    rewindGraces(w.entities, data._simClock);
    w.ai = new AIDirector(w);
    w.quests.maps = w.quests.maps || [];
    // Normalise arms/equipment on older saves (keeping legacy data usable).
    if (w.player) {
      if (!w.player.items || Array.isArray(w.player.items) || typeof w.player.items !== 'object') w.player.items = {};
      w.player.equipped = { weapon: null, firearm: null, disguise: null, instrument: null, ...(w.player.equipped || {}) };
      w.player.discoveredWeapons = Array.from(new Set([...(w.player.discoveredWeapons || []), ...Object.keys(w.player.items)]));
      w.player.weaponsFound = w.player.weaponsFound || 0;
      if (!w.player.equipped.weapon && w.player.items.cutlass) w.player.equipped.weapon = 'cutlass';
      if (!w.player.equipped.firearm && w.player.items.flintlock_pistol) w.player.equipped.firearm = 'flintlock_pistol';
    }
    // Rehydrate static references so ports keep their geography after mods/saves.
    for (const [id, p] of Object.entries(w.ports)) {
      const base = PORT_BY_ID.get(id);
      if (base) Object.assign(p, { lat: base.lat, lon: base.lon, coords: base.coords, island: base.island, size: base.size });
    }
    for (const p of Object.values(w.ports)) adopt(p, w); // from before places had dates: they stay the towns they were
    chronicle(w);
    for (const p of PORTS) w.ports[p.id] ||= initPortState(p, w); // ports charted since the save was made
    for (const p of Object.values(w.ports)) for (const g of GOODS) if (p.market && !p.market[g.id] && goodKnown(g.id, yearOf(w))) { p.market[g.id] = { stock: 60, demand: 1, price: g.base, target: 60 }; recomputePrices(p, w); } // and goods a mod has brought
    return w;
  }
}

/** Somewhere a wanted man could put in: his usual harbour, if there is one yet. */
function berth(world, id) { const p = world.ports[id]; if (p?.isPort || p?.type === 'haven') return id; return (Object.values(world.ports).find((q) => q.type === 'haven') || Object.values(world.ports).find((q) => q.isPort))?.id || id; }

export function createShipInstance(cls, world) {
  const mods = world?.modifiers || {};
  const crewCap = Math.round(cls.maxCrew * (1 + (mods.crewCap || 0)));
  return {
    id: `ship_${Math.floor((world?.rng?.next?.() ?? Math.random()) * 1e9)}`,
    classId: cls.id,
    name: `${cls.name}${cls.id === 'sloop' ? ' \u2014 Resolute' : ''}`,
    hull: cls.hull, hullMax: cls.hull,
    sails: 1, sailsMax: 1,
    crew: Math.min(crewCap, Math.round(cls.maxCrew * 0.5)),
    crewMax: crewCap,
    food: 20, morale: 70, powder: 30, shot: 40,
    cargo: {}, costBasis: {}, upgrades: [], specialists: {},
    gold: 0, prizeCrew: 0,
    sailState: 2, // 0 furled, 1 fighting sail, 2 full
    reload: 0, fire: 0, flooding: 0,
  };
}

export { portPosition };

export function entityPosition(e) { return { x: e.x, z: e.z }; }

export function worldTimeString(world) {
  const h = Math.floor(world.time.hour);
  const m = Math.floor((world.time.hour - h) * 60);
  const phase = h < 5 ? 'Night' : h < 8 ? 'Dawn' : h < 18 ? 'Day' : h < 21 ? 'Dusk' : 'Night';
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} ${phase}`;
}

export function serializableShip(ship) { return JSON.parse(JSON.stringify(ship)); }

export { salvageShip };
