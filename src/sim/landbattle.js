// Real-time land battle: squad-level command against a town garrison and fort.
// What decides it is ground and timing: walls and carts are cover, a squad taken
// in flank breaks early, a charge into steady muskets is murder and a charge
// into shaken men ends the matter. The field gun and the ship's few salvos go
// where the captain points, and men stand better where they can see the captain.
import { clamp } from '../core/rng.js';
import { SHIP_BY_ID } from './content.js';
import { batter } from './ruin.js';

let squadSeq = 0;

export const SQUAD_TYPES = {
  boarders: { name: 'Boarders', soldiers: 24, damage: 1.2, morale: 70, speed: 5.5, color: '#c9463f' },
  marines: { name: 'Marines', soldiers: 18, damage: 1.5, morale: 80, speed: 4.6, color: '#4a6fbf' },
  gunners: { name: 'Gun crew', soldiers: 14, damage: 0.7, morale: 60, speed: 3.2, gun: true, color: '#d8b13c' },
  militia: { name: 'Garrison', soldiers: 22, damage: 1.0, morale: 55, speed: 4.2, color: '#8a8a8a' },
};

export const STEADY = 45; // nerve enough to wait for the whites of their eyes
const HELD = 0.22;

export class LandBattle {
  constructor({ world, port = null, difficulty = 1, rng = Math.random, nav = null, spawns = null, obstacles = null, clutter = null, keep = null, buildings = null } = {}) {
    this.buildings = buildings; this.houses = 0;
    this.nav = nav; this.obstacles = obstacles; this.clutter = clutter; this.keep = keep; this.events = []; this.captain = null; this.salvos = 3; this.incoming = []; this.storm = 0;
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
      const type = i === 0 ? 'boarders' : i === nSquads - 1 ? 'gunners' : 'marines'; // somebody always hauls the gun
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
      this.enemySquads.forEach((s, i) => { const p = spawns.enemy[i % spawns.enemy.length]; const q = this.coverSpot(p.x, p.z, 9) || p; Object.assign(s, { x: q.x, z: q.z, heading: 0 }); });
    }
    this.log = [];
  }

  /** Is there a clear line between two squads? Always, when the walls are unknown. */
  sees(a, b) { return !!b && !(this.obstacles || []).some((o) => crosses(a.x, a.z, b.x, b.z, o)); }

  /** Known to be there only while the captain or a squad has eyes on it. */
  spotted(q) { return [this.captain, ...this.alive('player')].some((e) => e && dist(e, q) < 90 && this.sees(e, q)); }

  /** 0 in the open, up to 0.5 hard against a wall, 0.3 behind barrels and carts. */
  coverAt(x, z) {
    let c = 0;
    for (const o of this.obstacles || []) { const d = Math.hypot(Math.max(0, Math.abs(x - o.x) - o.w / 2), Math.max(0, Math.abs(z - o.z) - o.d / 2)); if (d < 3.4) { c = 0.5; break; } }
    if (!c) for (const o of this.clutter || []) if (Math.hypot(x - o.x, z - o.z) < o.r + 2) { c = 0.3; break; }
    return c;
  }
  /** The best standing ground near a point, for anyone sent there. */
  coverSpot(x, z, r = 5) {
    if (!this.nav) return null; let best = null, bs = -1;
    for (let dx = -r; dx <= r; dx += 1.5) for (let dz = -r; dz <= r; dz += 1.5) { const d = Math.hypot(dx, dz); if (d > r || !this.nav.free(x + dx, z + dz)) continue; const v = this.coverAt(x + dx, z + dz) - d * 0.03; if (v > bs) { bs = v; best = { x: x + dx, z: z + dz }; } }
    return best;
  }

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

  /** Three salvos from the ship, on a point the captain chooses. The shot does not ask whose side a man is on. */
  bombard(at = null) {
    if (this.salvos <= 0) return { ok: false, reason: 'She has no more shot to spare' };
    if (this.bombardCooldown > 0) return { ok: false, reason: 'The guns are reloading' };
    const guns = this.world?.ship ? Math.max(4, SHIP_BY_ID.get(this.world.ship.classId)?.maxGuns || 0) : 0;
    if (!guns) return { ok: false, reason: 'No ship in range' };
    this.bombardCooldown = 20; this.salvos--; this.mustering = false;
    const keep = this.keep || { x: 0, z: -40 }, p = at || keep, onFort = !at || Math.hypot(p.x - keep.x, p.z - keep.z) < 16;
    this.incoming.push({ x: p.x, z: p.z, t: 1.8, guns, onFort }); this.events.push({ type: 'bombard', at: { x: p.x, z: p.z }, onFort });
    return { ok: true, onFort, left: this.salvos };
  }
  /** Shot that finds a house instead of a man. */
  wreck(at, spread = 0) {
    if (!this.buildings) return null; const p = { x: at.x + (this.rng.next() - 0.5) * spread, z: at.z + (this.rng.next() - 0.5) * spread };
    const s = batter(this.world, this.port, this.buildings, p, this.rng); if (s) { this.houses++; this.events.push({ type: 'house', scar: s, fire: this.rng.next() < 0.4 }); } return s;
  }
  land(shell) {
    const { guns } = shell; let hit = 0;
    if (!shell.onFort) for (let i = 0, n = 1 + Math.floor(guns / 9); i < Math.min(4, n); i++) this.wreck(shell, 15);
    if (shell.onFort) { // she can knock the parapet about, but not reach the foot of the wall
      const floor = this.fort.maxHp * 0.35, dmg = Math.round((60 + guns * 3) * (0.8 + this.rng.next() * 0.4)); if (this.fort.hp > floor) this.fort.hp = Math.max(floor, this.fort.hp - dmg);
    }
    for (const s of this.squads()) {
      const d = Math.hypot(s.x - shell.x, s.z - shell.z); if (s.status !== 'active' || d > 11) continue;
      const n = this.toll(s, (2 + guns * 0.16) * (1 - d / 14) * (1 - this.coverAt(s.x, s.z) * 0.8)); hit += n; this.applyCasualties(s, n, 1.6); s.morale = Math.max(1, s.morale - 9 * (1 - d / 14)); s.shaken = this.time + 5;
    }
    this.events.push({ type: 'shells', x: shell.x, z: shell.z, hit });
  }

  update(dt) {
    if (this.status !== 'active') return this.events.splice(0);
    this.time += dt;
    this.bombardCooldown = Math.max(0, this.bombardCooldown - dt);
    for (const q of this.incoming) q.t -= dt; for (const q of this.incoming.filter((e) => e.t <= 0)) this.land(q); this.incoming = this.incoming.filter((e) => e.t > 0);
    for (const s of this.squads()) {
      if (s.status !== 'active' || (this.mustering && s.side === 'enemy')) continue;
      s.cover = this.coverAt(s.x, s.z); const px = s.x, pz = s.z;
      this.updateSquad(s, dt);
      s.still = Math.hypot(s.x - px, s.z - pz) > 0.2 * dt ? 0 : (s.still || 0) + dt;
      // Men steady when nobody is shooting at them, and quicker with the captain among them.
      const led = s.side === 'player' && this.captain && Math.hypot(this.captain.x - s.x, this.captain.z - s.z) < 11; s.led = led;
      if (this.time > (s.hitAt || -9) + 4 || led) s.morale = Math.max(s.morale, Math.min(s.nerve * (0.4 + 0.6 * s.soldiers / s.maxSoldiers), s.morale + (led ? 1.8 : 0.9) * dt)); // but never as bold as before the losses
    }
    // Fort guns.
    if (this.mustering) { this.time -= dt; return this.events.splice(0); }
    this.fort.fireTimer -= dt;
    if (this.fort.fireTimer <= 0 && this.fort.hp > 0) {
      this.fort.fireTimer = 6 + this.rng.float(0, 3);
      const targets = this.alive('player').filter((q) => !this.keep || Math.hypot(q.x - this.keep.x, q.z - this.keep.z) < 85);
      if (targets.length) {
        const t = targets[Math.floor(this.rng.next() * targets.length)];
        const dmg = Math.round(this.rng.float(0, 1.6) * (1 + (this.port?.defense || 2) * 0.15) * this.difficulty * (0.3 + 0.7 * this.fort.hp / this.fort.maxHp) * (1 - (t.cover || 0)));
        this.applyCasualties(t, dmg, 0.8);
        this.log.push({ t: this.time, text: `Fort guns hit ${t.name}` }); this.events.push({ type: 'fort', target: t }); if (this.rng.next() < 0.3) this.wreck(t, 12); // they do not spare their own street
      }
    }
    if (this.nav) this.garrisonThinks(dt);
    // Men on the fort's own doorstep with nobody left to stop them will have the gate open.
    const k = this.keep, foot = k && this.alive('player').some((q) => Math.hypot(q.x - k.x, q.z - k.z) < 13), held = k && this.alive('enemy').some((q) => Math.hypot(q.x - k.x, q.z - k.z) < 22);
    this.storm = clamp(this.storm + (foot && !held ? dt : -dt), 0, 10);
    this.checkOutcome();
    return this.events.splice(0);
  }

  /** The garrison holds its posts, but falls on anyone who comes close, and sends help. */
  garrisonThinks(dt) {
    if ((this._think = (this._think || 0) - dt) > 0) return; this._think = 1.5;
    const near = (s) => dist(s, this.nearestEnemy(s) || s), rested = this.alive('enemy').sort((a, b) => near(a) - near(b)), sent = new Set(rested.slice(0, 2 + Math.floor(this.time / 45))); // the rest keep their posts until needed
    for (const s of this.alive('enemy')) {
      const foe = this.nearestEnemy(s); if (!foe) continue; const d = dist(s, foe), sees = d < s.range && this.sees(s, foe);
      if (s.morale < 24 && d < 26 && this.keep && dist(s, this.keep) > 14) { s.order = { type: 'move', x: this.keep.x, z: this.keep.z }; continue; } // shaken: back on the fort
      if (d < 13 && s.morale > 45 && (foe.morale < 45 || foe.gun || s.soldiers > foe.soldiers * 1.3)) s.order = { type: 'charge', x: foe.x, z: foe.z, targetId: foe.id };
      else if (sees) { if (s.order.type !== 'hold') s.order = { type: 'hold' }; }
      else if (this.time > 10 && d < 90 && sent.has(s)) { const q = this.coverSpot(foe.x + (s.x - foe.x) / d * Math.min(d, 20), foe.z + (s.z - foe.z) / d * Math.min(d, 20), 7) || foe; if (s.order.type !== 'move' || Math.hypot(s.order.x - s.x, s.order.z - s.z) < 3 || this.time > (s.rethink || 0)) { s.rethink = this.time + 7; s.order = { type: 'move', x: q.x, z: q.z }; } }
    }
  }

  updateSquad(s, dt) {
    const foes = this.squads(s.side === 'player' ? 'enemy' : 'player').filter((x) => x.status === 'active');
    let target = s.order.targetId ? foes.find((f) => f.id === s.order.targetId) : null;
    if (!target) target = this.nearestEnemy(s);
    const targetDist = target ? dist(s, target) : Infinity;

    if (s.order.type === 'hold' && s.order.x == null) {
      // Hold position, fire if in range.
      if (s.gun) this.workGun(s, dt); if (target && targetDist < s.range) this.exchangeFire(s, target, dt);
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
    if (s.order.type === 'charge' && target && targetDist < 13) this.receive(target, s);
    if (target && targetDist < s.range) this.exchangeFire(s, target, dt);
    if (s.gun) this.workGun(s, dt);
    if (s.order.type === 'charge' && target && targetDist < 4) {
      // Melee shock.
      s.meleeTimer = (s.meleeTimer || 0) - dt;
      if (s.meleeTimer <= 0) {
        s.meleeTimer = 2;
        // Cold steel finishes men who are already looking over their shoulders.
        const dmg = this.toll(target, (0.2 + s.soldiers * 0.034) * s.damage * (0.5 + s.morale / 140) * (0.45 + 1.1 * (1 - target.morale / 100)) * (this.flanked(s, target) ? 1.5 : 1));
        this.applyCasualties(target, dmg, 1.4); target.morale = Math.max(0, target.morale - (target.morale < 40 ? 9 : 2)); if (target.morale <= 0) this.applyCasualties(target, 0);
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

  /** Taken from the side or behind: the target is facing somebody else. */
  flanked(s, target) { let d = Math.abs(Math.atan2(s.x - target.x, s.z - target.z) - target.heading) % (Math.PI * 2); if (d > Math.PI) d = Math.PI * 2 - d; return d > 1.25; }

  /** Steady men keep one volley back for whoever runs at them. Shaken, flanked or on the march, they have none to give. */
  receive(s, foe) {
    if (this.mustering || s.gun || s.status !== 'active' || foe.status !== 'active' || this.time < (s.heldAt || 0) || s.morale < STEADY || (s.still || 0) < 0.4 || s.order.type === 'charge' || this.flanked(foe, s) || !this.sees(s, foe)) return;
    s.heldAt = this.time + 7; s.fireTimer = 3.4; const n = this.toll(foe, s.soldiers * HELD * s.damage * (0.4 + s.morale / 125) * (0.8 + this.rng.next() * 0.4));
    foe.morale = Math.max(1, foe.morale - s.soldiers * 0.55); this.applyCasualties(foe, n, 1.5);
    this.events.push({ type: 'volley', squad: s, target: foe, held: true }); this.log.push({ t: this.time, text: `${s.name} holds fire, then gives ${foe.name} the lot (${n})` });
  }

  exchangeFire(s, target, dt) {
    if (this.mustering) return; // nobody opens fire until the first order is given
    s.fireTimer = (s.fireTimer || 0) - dt;
    if (s.fireTimer > 0 || s.gun || !this.sees(s, target)) return;
    s.fireTimer = 3.4 + this.rng.next() * 0.6;
    const d = dist(s, target), flank = this.flanked(s, target), onset = target.order.type === 'charge' && d < 12, moving = (s.still || 0) < 0.4;
    // Musketry: most shots miss, fewer the closer you stand; steady men shoot straighter, men on the march hardly at all.
    const aim = 0.03 * s.damage * (0.5 + s.morale / 140) * (1.35 - 0.95 * d / s.range) * (1 - (target.cover || 0)) * (moving ? 0.35 : 1) * (flank ? 1.45 : 1) * (onset ? 2.2 : 1);
    const casualties = this.toll(target, s.soldiers * aim * (0.75 + this.rng.next() * 0.5));
    target.hitAt = this.time; target.morale = Math.max(1, target.morale - (flank ? 2.6 : 1.3) * s.soldiers / 20); // even a miss tells
    this.applyCasualties(target, casualties, flank ? 1.7 : 1); if (flank && casualties) this.events.push({ type: 'flank', squad: s, target });
    this.events.push({ type: 'volley', squad: s, target }); s.heading = Math.atan2(target.x - s.x, target.z - s.z);
    this.log.push({ t: this.time, text: `${s.name} fires on ${target.name} (${casualties})` });
  }

  /** The field piece: nothing on the move, grape at close quarters, round shot at a distance or at the wall. */
  workGun(s, dt) {
    if (this.mustering) return;
    s.gunTimer = Math.max(0, (s.gunTimer ?? 2) - dt); s.ready = (s.still || 0) > 2 && s.gunTimer <= 0; if (!s.ready) return;
    const far = 62, k = this.keep, foes = this.alive('enemy').filter((f) => dist(f, s) < far && this.sees(s, f)).sort((a, b) => dist(a, s) - dist(b, s)), foe = foes[0];
    if (foe) {
      const d = dist(foe, s), grape = d < 26, n = this.toll(foe, (grape ? 3.4 : 1.7) * (0.75 + this.rng.next() * 0.5) * (1 - (foe.cover || 0) * (grape ? 0.8 : 0.4)) * clamp(s.soldiers / 6, 0.3, 1));
      this.applyCasualties(foe, n, 1.7); foe.morale = Math.max(1, foe.morale - 4); s.gunTimer = 7.5; s.heading = Math.atan2(foe.x - s.x, foe.z - s.z); this.events.push({ type: 'gun', squad: s, at: { x: foe.x, z: foe.z }, grape }); if (!grape && this.rng.next() < 0.4) this.wreck(foe, 8); return;
    }
    if (k && this.fort.hp > 0 && dist(k, s) < far) {
      this.fort.hp = Math.max(0, this.fort.hp - Math.round((34 + this.rng.next() * 16) * clamp(s.soldiers / 6, 0.3, 1))); s.gunTimer = 6; s.heading = Math.atan2(k.x - s.x, k.z - s.z); this.events.push({ type: 'gun', squad: s, at: { x: k.x, z: k.z - 3 }, wall: true });
    }
  }

  /** Whole men from fractional losses, carrying the remainder. */
  toll(squad, n) { const t = (squad.owed || 0) + n, whole = Math.floor(t); squad.owed = t - whole; return whole; }

  applyCasualties(squad, n, moraleHit = 1) {
    if (squad.status !== 'active') return; // they have run already
    squad.soldiers = Math.max(0, squad.soldiers - n); if (n > 0) squad.hitAt = this.time;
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
    else if (this.storm >= 8) { this.status = 'victory'; this.result = 'Your men have the gate open. The fort is yours.'; }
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
    morale: spec.morale, nerve: spec.morale, gun: !!spec.gun, cover: 0, still: 0, damage: spec.damage, speed: spec.speed, range: side === 'player' ? 34 : 32,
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
