// Real-time stealth infiltration: patrols, lantern vision cones, line of sight
// against buildings, sound propagation, disguises and a persistent suspicion
// meter. Used for night entries into hostile ports and prison rescues.
import { clamp } from '../core/rng.js';

export class StealthState {
  constructor({
    world = null, guards = [], obstacles = [], prison = { x: 0, z: -20 },
    exit = { x: 0, z: 30 }, difficulty = 1, disguise = 0, night = true, rng = Math.random, nav = null, lights = null, start = null,
  } = {}) {
    this.world = world;
    this.rng = typeof rng === 'function' ? { next: rng, float: (a, b) => a + rng() * (b - a) } : rng;
    this.difficulty = difficulty;
    this.obstacles = obstacles;
    this.prison = prison;
    this.exit = exit;
    this.night = night;
    this.disguise = disguise;
    this.suspicion = 0;
    this.maxSuspicion = 1;
    this.noise = 0;
    this.time = 0;
    this.status = 'active';
    this.prisonerFreed = false;
    this.takedowns = 0;
    this.guards = guards.map((g, i) => ({
      id: i, x: g.x, z: g.z, heading: g.heading ?? 0,
      patrol: g.patrol || [{ x: g.x, z: g.z }], patrolIndex: 0,
      speed: g.speed ?? 2.4, visionRange: g.visionRange ?? 34, fov: g.fov ?? Math.PI * 0.55,
      state: 'patrol', alertness: 0, knockedOut: false, pause: 0,
      lantern: g.lantern ?? (this.night ? 1 : 0.4),
    }));
    this.lastEvent = null;
    this.events = [];
    this.nav = nav; this.lights = lights;
    // Watchmen begin at the far end of their beats, not on top of the landing.
    if (start) for (const g of this.guards) {
      g.patrol.forEach((p, k) => { if (Math.hypot(p.x - start.x, p.z - start.z) > Math.hypot(g.x - start.x, g.z - start.z) + 1) { g.x = p.x; g.z = p.z; g.patrolIndex = (k + 1) % g.patrol.length; } });
      const p = g.patrol[g.patrolIndex]; if (p) g.heading = Math.atan2(p.x - g.x, p.z - g.z);
    }
  }

  sightRange(g) { return g.visionRange * (this.night ? 0.8 : 1.2) * (0.7 + g.lantern * 0.3); }
  /** How well lit a spot is: 1 under a lamp, 0.35 in the dark. Full light if lamps are unknown. */
  exposure(x, z) {
    if (!this.lights || !this.night) return 1;
    let e = 0.35; for (const l of this.lights) e = Math.max(e, 1 - Math.max(0, Math.hypot(l.x - x, l.z - z) - 3) / 9); return Math.min(1, e);
  }
  /** Step a guard toward a point, around buildings when the ground is known. */
  walk(g, tx, tz, speed, dt, agility = 2.5) {
    let to = { x: tx, z: tz };
    if (this.nav) {
      if (!g.route || !g.goal || Math.hypot(g.goal.x - tx, g.goal.z - tz) > 2 || this.time > (g.routeUntil || 0)) { g.route = this.nav.path(g, { x: tx, z: tz }) || [to]; g.goal = { x: tx, z: tz }; g.routeUntil = this.time + 4; }
      while (g.route.length > 1 && Math.hypot(g.route[0].x - g.x, g.route[0].z - g.z) < 0.9) g.route.shift();
      to = g.route[0] || to;
    }
    const dx = to.x - g.x, dz = to.z - g.z, d = Math.hypot(dx, dz); if (d < 1e-3) return;
    g.heading = turnToward(g.heading, Math.atan2(dx, dz), agility * (this.nav ? 2 : 1) * dt);
    if (this.nav) { const s = Math.min(d, speed * dt); g.x += dx / d * s; g.z += dz / d * s; } else { g.x += Math.sin(g.heading) * speed * dt; g.z += Math.cos(g.heading) * speed * dt; }
  }

  emit(type, data = {}) { this.lastEvent = { type, ...data }; this.events.push(this.lastEvent); if (this.events.length > 30) this.events.shift(); return this.lastEvent; }

  addNoise(x, z, radius = 18) {
    this.noise = Math.max(this.noise, radius / 20);
    for (const g of this.guards) {
      if (g.knockedOut) continue;
      const d = Math.hypot(g.x - x, g.z - z);
      if (d < radius) {
        g.alertness = Math.max(g.alertness, 0.45);
        g.state = 'suspicious';
        g.investigate = { x, z };
      }
    }
    this.emit('noise', { x, z, radius });
  }

  update(dt, player = {}) {
    if (this.status !== 'active') return this.events.splice(0);
    this.time += dt;
    this.noise = Math.max(0, this.noise - dt * 0.8);
    let seen = false;
    for (const g of this.guards) {
      if (g.knockedOut) continue;
      this.moveGuard(g, dt, player);
      const perception = this.perceive(g, player);
      if (perception > 0) {
        seen = true;
        const rate = perception * (0.5 + this.difficulty * 0.35) * (1 - this.disguise * 0.6);
        this.suspicion = clamp(this.suspicion + rate * dt * 0.9, 0, 1.2);
        g.state = this.suspicion > 0.55 ? 'alert' : 'suspicious';
        g.alertness = clamp(g.alertness + rate * dt, 0, 1);
        if (g.state === 'alert' && !g.shout) {
          g.shout = true;
          this.emit('spotted', { guard: g.id });
        }
      } else {
        g.alertness = Math.max(0, g.alertness - dt * 0.08);
        if (g.alertness < 0.05 && g.state !== 'patrol') { g.state = 'patrol'; g.shout = false; }
      }
    }
    if (!seen) this.suspicion = Math.max(0, this.suspicion - dt * 0.045);
    const distPrison = Math.hypot(player.x - this.prison.x, player.z - this.prison.z);
    if (this.suspicion >= 1) { this.status = 'caught'; this.emit('caught'); }
    this.emit('update', { suspicion: this.suspicion, seen, nearPrison: distPrison < 12 });
    return this.events.splice(0);
  }

  moveGuard(g, dt, player) {
    if (g.state === 'alert' && g.investigate == null) {
      // Alert guards converge on the player's last seen position.
      const tx = player.x, tz = player.z;
      const d = Math.hypot(tx - g.x, tz - g.z);
      if (d > 2) {
        this.walk(g, tx, tz, g.speed * 1.5, dt);
      }
      return;
    }
    if (g.state === 'suspicious' && g.investigate) {
      const d = Math.hypot(g.investigate.x - g.x, g.investigate.z - g.z);
      if (d < 2) { g.investigate = null; g.state = 'patrol'; g.alertness = Math.min(g.alertness, 0.3); return; }
      this.walk(g, g.investigate.x, g.investigate.z, g.speed, dt);
      return;
    }
    // Patrol.
    const target = g.patrol[g.patrolIndex];
    if (!target) return;
    const d = Math.hypot(target.x - g.x, target.z - g.z);
    if (d < 1.2) {
      g.pause = (g.pause || 0) + dt;
      if (g.pause > 1.6) { g.pause = 0; g.patrolIndex = (g.patrolIndex + 1) % g.patrol.length; }
      return;
    }
    this.walk(g, target.x, target.z, g.speed * (this.nav ? 0.62 : 1), dt, 3);
  }

  perceive(g, player) {
    if (player.hidden) return 0;
    const dx = player.x - g.x, dz = player.z - g.z;
    const dist = Math.hypot(dx, dz);
    const range = this.sightRange(g);
    if (dist > range) return 0;
    const angle = Math.atan2(dx, dz);
    let diff = Math.abs(angle - g.heading);
    while (diff > Math.PI) diff = Math.abs(diff - Math.PI * 2);
    if (diff > g.fov / 2) return 0;
    if (this.blocked(g.x, g.z, player.x, player.z)) return 0;
    const crouch = player.crouch ? 0.45 : 1;
    const moving = player.moving ? 1 : 0.75;
    const proximity = clamp(1 - dist / range, 0.15, 1);
    return proximity * crouch * moving * this.exposure(player.x, player.z);
  }

  // Segment vs axis-aligned rectangle obstacles.
  blocked(x1, z1, x2, z2) {
    for (const o of this.obstacles) {
      if (segmentIntersectsRect(x1, z1, x2, z2, o)) return true;
    }
    return false;
  }

  takedown(player, guardId = null) {
    if (this.status !== 'active') return { ok: false };
    let g = guardId != null ? this.guards.find((x) => x.id === guardId) : null;
    if (!g) {
      g = this.guards
        .filter((x) => !x.knockedOut)
        .map((x) => ({ g: x, d: Math.hypot(x.x - player.x, x.z - player.z) }))
        .sort((a, b) => a.d - b.d)
        .find((x) => x.d < 4)?.g;
    }
    if (!g || g.knockedOut) return { ok: false, reason: 'No one within reach' };
    const behind = isBehind(g, player);
    if (g.state === 'alert' && !behind) {
      this.suspicion = Math.min(1, this.suspicion + 0.35);
      this.emit('struggle');
      return { ok: false, reason: 'He saw you coming' };
    }
    g.knockedOut = true;
    g.state = 'down';
    this.takedowns++;
    this.emit('takedown', { guard: g.id, lethal: false });
    this.addNoise(player.x, player.z, behind ? 4 : 14);
    return { ok: true, guard: g.id };
  }

  freePrisoner(player) {
    const d = Math.hypot(player.x - this.prison.x, player.z - this.prison.z);
    if (d > 12) return { ok: false, reason: 'The cell is farther on' };
    if (!player.lockpick && this.guards.some((g) => !g.knockedOut && g.state === 'alert')) {
      this.suspicion = Math.min(1, this.suspicion + 0.2);
      return { ok: false, reason: 'The guards are alert' };
    }
    this.prisonerFreed = true; // the watch is still out: you have to get him to the boat
    this.emit('prisonerFreed');
    return { ok: true };
  }

  escape(player) {
    const d = Math.hypot(player.x - this.exit.x, player.z - this.exit.z);
    if (d > 10) return { ok: false, reason: 'The boat is not here' };
    this.status = 'escaped';
    this.emit('escaped');
    return { ok: true };
  }
}

function turnToward(a, b, max) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + clamp(d, -max, max);
}

function isBehind(guard, player) {
  const toPlayer = Math.atan2(player.x - guard.x, player.z - guard.z);
  let diff = Math.abs(toPlayer - guard.heading);
  while (diff > Math.PI) diff = Math.abs(diff - Math.PI * 2);
  return diff > Math.PI * 0.6;
}

function segmentIntersectsRect(x1, z1, x2, z2, r) {
  const minX = r.x - r.w / 2, maxX = r.x + r.w / 2;
  const minZ = r.z - r.d / 2, maxZ = r.z + r.d / 2;
  let t0 = 0, t1 = 1;
  const dx = x2 - x1, dz = z2 - z1;
  const clip = (p, q) => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  return clip(-dx, x1 - minX) && clip(dx, maxX - x1) && clip(-dz, z1 - minZ) && clip(dz, maxZ - z1) && t0 <= t1;
}

// Guard posts for a generated town. `rng` may be a seeded RNG.
export function guardLayoutForTown(town, rng) {
  const guards = [];
  const count = Math.min(10, 3 + Math.floor((town.size || 2) * 1.4));
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const r = 14 + rng.float(4, 30);
    const x = Math.cos(angle) * r, z = Math.sin(angle) * r;
    const patrol = [
      { x, z },
      { x: x + rng.float(-10, 10), z: z + rng.float(-10, 10) },
      { x: Math.cos(angle + 0.6) * r, z: Math.sin(angle + 0.6) * r },
    ];
    guards.push({ x, z, patrol, visionRange: 28 + town.size * 3 });
  }
  return guards;
}

export function buildObstacles(town) {
  return (town.buildings || []).map((b) => ({ x: b.x, z: b.z, w: b.w ?? 6, d: b.d ?? 6 }));
}
