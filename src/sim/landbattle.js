// Real-time land battle: squad-level command against a town garrison and fort.
// Squads move, engage, take casualties and break; siege guns batter the walls.
// The player can bombard from the ship or lead the landing party ashore.
import { clamp } from '../core/rng.js';
import { SHIP_BY_ID } from './content.js';

let squadSeq = 0;

export const SQUAD_TYPES = {
  boarders: { name: 'Boarders', soldiers: 24, damage: 1.2, morale: 70, speed: 5.5, color: '#c9463f' },
  marines: { name: 'Marines', soldiers: 18, damage: 1.5, morale: 80, speed: 4.6, color: '#4a6fbf' },
  gunners: { name: 'Gunners', soldiers: 14, damage: 2.0, morale: 55, speed: 3.8, color: '#d8b13c' },
  militia: { name: 'Garrison', soldiers: 22, damage: 1.0, morale: 55, speed: 4.2, color: '#8a8a8a' },
};

export class LandBattle {
  constructor({ world, port = null, difficulty = 1, rng = Math.random, nav = null, spawns = null, obstacles = null } = {}) {
    this.nav = nav; this.obstacles = obstacles; this.events = [];
    this.world = world;
    this.port = port;
    this.rng = typeof rng === 'function' ? { next: rng, float: (a, b) => a + rng() * (b - a) } : rng;
    this.difficulty = difficulty;
    this.time = 0;
    this.status = 'active';
    this.selected = 0;
    this.bombardCooldown = 0;
    this.fort = { hp: 300 + (port?.defense || 2) * 120, maxHp: 300 + (port?.defense || 2) * 120, guns: (port?.defense || 2) * 2, fireTimer: 3 };
    const crew = world?.ship?.crew || 40;
    const nSquads = clamp(Math.floor(crew / 22), 2, 4), party = Math.max(16, crew * 0.75); // the rest mind the ship
    this.playerSquads = [];
    for (let i = 0; i < nSquads; i++) {
      const type = i === 0 ? 'boarders' : i === 1 ? 'marines' : 'gunners';
      const spec = SQUAD_TYPES[type];
      this.playerSquads.push(makeSquad('player', { ...spec, soldiers: clamp(Math.round(party * [0.3, 0.27, 0.22, 0.21][i] / [0, 0, 0.57, 0.79, 1][nSquads]), 6, 34) }, -40 + i * 10, 40 - i * 4, i));
    }
    this.enemySquads = [];
    const garrison = clamp(1 + Math.round((port?.garrison || 60) / 70), 2, 5);
    for (let i = 0; i < garrison; i++) {
      this.enemySquads.push(makeSquad('enemy', { ...SQUAD_TYPES.militia, morale: 58 + (port?.defense || 2) * 3, damage: 1 + (port?.defense || 2) * 0.05, soldiers: clamp(Math.round((port?.garrison || 60) * 0.5 / garrison), 10, 30) }, -20 + i * 9, -24 - i * 3, i));
    }
    if (spawns) {
      this.playerSquads.forEach((s, i) => Object.assign(s, spawns.player[i % spawns.player.length], { heading: Math.PI }));
      this.enemySquads.forEach((s, i) => { const p = spawns.enemy[i % spawns.enemy.length]; Object.assign(s, { x: p.x, z: p.z, heading: 0 }); });
    }
    this.log = [];
  }

  /** Is there a clear line between two squads? Always, when the walls are unknown. */
  sees(a, b) { return !!b && !(this.obstacles || []).some((o) => crosses(a.x, a.z, b.x, b.z, o)); }

  squads(side = null) {
    const all = [...this.playerSquads, ...this.enemySquads];
    return side ? all.filter((s) => s.side === side) : all;
  }
  alive(side) { return this.squads(side).filter((s) => s.status === 'active'); }
  select(index) { if (this.playerSquads[index]) this.selected = index; return this.playerSquads[this.selected]; }

  order(type, { squadId = null, x = null, z = null, targetId = null } = {}) {
    const squad = squadId != null ? this.playerSquads.find((s) => s.id === squadId) : this.playerSquads[this.selected];
    if (!squad || squad.status !== 'active') return { ok: false };
    squad.order = { type, x, z, targetId }; squad.route = null; squad.follow = type === 'follow';
    if (type === 'charge') {
      const target = this.enemySquads.find((s) => s.id === targetId) || this.nearestEnemy(squad);
      if (target) { squad.order.x = target.x; squad.order.z = target.z; squad.order.targetId = target.id; }
    }
    this.log.push({ t: this.time, text: `${squad.name}: ${type}` });
    return { ok: true, squad };
  }

  nearestEnemy(squad) {
    const foes = this.squads(squad.side === 'player' ? 'enemy' : 'player').filter((s) => s.status === 'active');
    return foes.sort((a, b) => dist(a, squad) - dist(b, squad))[0] || null;
  }

  bombard() {
    if (this.bombardCooldown > 0) return { ok: false, reason: 'The guns are reloading' };
    const shipGuns = this.world?.ship ? Math.max(4, SHIP_BY_ID.get(this.world.ship.classId)?.maxGuns || 0) : 0;
    if (!shipGuns) return { ok: false, reason: 'No ship in range' };
    this.bombardCooldown = 12;
    const dmg = Math.round((30 + shipGuns * 2) * (0.8 + this.rng.next() * 0.4));
    this.fort.hp = Math.max(0, this.fort.hp - dmg);
    this.log.push({ t: this.time, text: `Naval bombardment: ${dmg} damage to the fort` }); this.events.push({ type: 'bombard' });
    for (const s of this.alive('enemy')) s.morale = Math.max(1, s.morale - 2);
    this.checkOutcome();
    return { ok: true, damage: dmg };
  }

  update(dt) {
    if (this.status !== 'active') return this.events.splice(0);
    this.time += dt;
    this.bombardCooldown = Math.max(0, this.bombardCooldown - dt);
    for (const s of this.squads()) {
      if (s.status !== 'active') continue;
      this.updateSquad(s, dt);
    }
    // Fort guns.
    this.fort.fireTimer -= dt;
    if (this.fort.fireTimer <= 0 && this.fort.hp > 0) {
      this.fort.fireTimer = 6 + this.rng.float(0, 3);
      const targets = this.alive('player');
      if (targets.length) {
        const t = targets[Math.floor(this.rng.next() * targets.length)];
        const dmg = Math.round(this.rng.float(0, 1.6) * (1 + (this.port?.defense || 2) * 0.15) * this.difficulty * (0.3 + 0.7 * this.fort.hp / this.fort.maxHp));
        this.applyCasualties(t, dmg, 0.8);
        this.log.push({ t: this.time, text: `Fort guns hit ${t.name}` }); this.events.push({ type: 'fort', target: t });
      }
    }
    if (this.nav) this.garrisonThinks(dt);
    this.checkOutcome();
    return this.events.splice(0);
  }

  /** The garrison holds its posts, but falls on anyone who comes close, and sends help. */
  garrisonThinks(dt) {
    if ((this._think = (this._think || 0) - dt) > 0) return; this._think = 1.5;
    const rested = this.alive('enemy').filter((s) => s.order.type === 'hold' || s.order.type === 'move').sort((a, b) => dist(a, this.nearestEnemy(a) || a) - dist(b, this.nearestEnemy(b) || b));
    const sent = new Set(rested.slice(0, 2 + Math.floor(this.time / 20))); // the rest keep their posts until needed
    for (const s of this.alive('enemy')) {
      const foe = this.nearestEnemy(s); if (!foe) continue; const d = dist(s, foe);
      if (d < 15 && s.morale > 25) s.order = { type: 'charge', x: foe.x, z: foe.z, targetId: foe.id };
      else if (d < s.range && this.sees(s, foe)) s.order = { type: 'hold' };
      else if (this.time > 8 && d < 90 && sent.has(s)) s.order = { type: 'move', x: foe.x, z: foe.z };
    }
  }

  updateSquad(s, dt) {
    const foes = this.squads(s.side === 'player' ? 'enemy' : 'player').filter((x) => x.status === 'active');
    let target = s.order.targetId ? foes.find((f) => f.id === s.order.targetId) : null;
    if (!target) target = this.nearestEnemy(s);
    const targetDist = target ? dist(s, target) : Infinity;

    if (s.order.type === 'hold' && s.order.x == null) {
      // Hold position, fire if in range.
      if (target && targetDist < s.range) this.exchangeFire(s, target, dt);
      return;
    }
    if (s.order.type === 'move' || s.order.type === 'charge' || s.order.x != null) {
      const tx = s.order.x ?? target?.x, tz = s.order.z ?? target?.z;
      if (tx != null) {
        const d = Math.hypot(tx - s.x, tz - s.z);
        if (d > 2.5) this.moveToward(s, tx, tz, dt);
      }
    }
    if (s.order.type === 'charge' && target) { s.order.x = target.x; s.order.z = target.z; }
    if (target && targetDist < s.range) this.exchangeFire(s, target, dt);
    if (s.order.type === 'charge' && target && targetDist < 4) {
      // Melee shock.
      s.meleeTimer = (s.meleeTimer || 0) - dt;
      if (s.meleeTimer <= 0) {
        s.meleeTimer = 2;
        const dmg = this.toll(target, (0.2 + s.soldiers * 0.029) * s.damage * (0.5 + s.morale / 140));
        this.applyCasualties(target, dmg, 1.3);
        this.events.push({ type: 'melee', squad: s, target });
        this.log.push({ t: this.time, text: `${s.name} charges ${target.name}` });
      }
    }
  }

  moveToward(s, tx, tz, dt) {
    if (this.nav) {
      if (!s.route || Math.hypot(s.goal.x - tx, s.goal.z - tz) > 3 || this.time > s.routeUntil) { s.route = this.nav.path(s, { x: tx, z: tz }) || []; s.goal = { x: tx, z: tz }; s.routeUntil = this.time + 5; }
      while (s.route.length > 1 && Math.hypot(s.route[0].x - s.x, s.route[0].z - s.z) < 1.2) s.route.shift();
      if (!s.route.length) return; tx = s.route[0].x; tz = s.route[0].z;
    }
    const d = Math.hypot(tx - s.x, tz - s.z) || 1;
    s.heading = Math.atan2(tx - s.x, tz - s.z);
    s.x += (tx - s.x) / d * s.speed * dt;
    s.z += (tz - s.z) / d * s.speed * dt;
  }

  exchangeFire(s, target, dt) {
    if (!this.sees(s, target)) return;
    s.fireTimer = (s.fireTimer || 0) - dt;
    if (s.fireTimer > 0) return;
    s.fireTimer = 3.4 + this.rng.next() * 0.6;
    // Musketry: most shots miss, fewer the closer you stand; steady men shoot straighter.
    const aim = 0.03 * (target.order.type === 'hold' ? 0.8 : 1) * s.damage * (0.5 + s.morale / 140) * (1.35 - 0.95 * dist(s, target) / s.range);
    const casualties = this.toll(target, s.soldiers * aim * (0.75 + this.rng.next() * 0.5));
    this.applyCasualties(target, casualties, 1);
    this.events.push({ type: 'volley', squad: s, target }); s.heading = Math.atan2(target.x - s.x, target.z - s.z);
    this.log.push({ t: this.time, text: `${s.name} fires on ${target.name} (${casualties})` });
  }

  /** Whole men from fractional losses, carrying the remainder. */
  toll(squad, n) { const t = (squad.owed || 0) + n, whole = Math.floor(t); squad.owed = t - whole; return whole; }

  applyCasualties(squad, n, moraleHit = 1) {
    squad.soldiers = Math.max(0, squad.soldiers - n);
    squad.morale = clamp(squad.morale - n * (62 / squad.maxSoldiers) * moraleHit * (squad.side === 'player' ? this.difficulty : 1 / this.difficulty), 0, 100);
    if (squad.soldiers <= 0 || squad.morale <= 0) {
      squad.status = 'routed';
      squad.soldiers = Math.max(0, squad.soldiers);
      this.log.push({ t: this.time, text: `${squad.name} breaks and runs` }); this.events.push({ type: 'rout', squad });
      // Seeing friends run shakes one side and heartens the other.
      for (const o of this.squads()) if (o !== squad && o.status === 'active') o.morale = clamp(o.morale + (o.side === squad.side ? -5 : 4), 1, 100);
    }
  }

  checkOutcome() {
    const playerAlive = this.alive('player').length;
    const enemyAlive = this.alive('enemy').length;
    if (this.fort.hp <= 0 && enemyAlive === 0) { this.status = 'victory'; this.result = 'The town is taken.'; }
    else if (this.fort.hp <= 0) { this.status = 'victory'; this.result = 'The fort is breached; the garrison throws down its arms.'; }
    else if (playerAlive === 0) { this.status = 'defeat'; this.result = 'Your landing party is broken. Back to the boats.'; }
    else if (enemyAlive === 0) { this.status = 'victory'; this.result = 'The garrison breaks. The fort opens its gates.'; }
  }

  summary() {
    return {
      status: this.status,
      result: this.result,
      fortHp: Math.round(this.fort.hp),
      fortMax: this.fort.maxHp,
      playerSquads: this.playerSquads.map((s) => ({ name: s.name, soldiers: s.soldiers, morale: Math.round(s.morale), status: s.status })),
      enemySquads: this.enemySquads.map((s) => ({ name: s.name, soldiers: s.soldiers, morale: Math.round(s.morale), status: s.status })),
    };
  }
}

function makeSquad(side, spec, x, z, i) {
  squadSeq++;
  return {
    id: `sq_${squadSeq}`, side, name: `${spec.name} ${String.fromCharCode(65 + i)}`,
    x, z, heading: 0, soldiers: spec.soldiers, maxSoldiers: spec.soldiers,
    morale: spec.morale, damage: spec.damage, speed: spec.speed, range: side === 'player' ? 34 : 30,
    color: spec.color, status: 'active', order: { type: 'hold' }, fireTimer: 0,
  };
}

function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

function crosses(x1, z1, x2, z2, r) {
  let t0 = 0, t1 = 1;
  for (const [p, d, lo, hi] of [[x1, x2 - x1, r.x - r.w / 2, r.x + r.w / 2], [z1, z2 - z1, r.z - r.d / 2, r.z + r.d / 2]]) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
    const a = (lo - p) / d, b = (hi - p) / d; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
  }
  return t0 <= t1;
}
