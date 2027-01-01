// Real-time stealth infiltration: patrols, lantern vision cones, line of sight
// against buildings and low cover, footsteps that carry, disguises, a hue and
// cry with a chase, and a town that remembers. Used for night entries into
// hostile ports and prison rescues.
import { clamp } from '../core/rng.js';

export class StealthState {
  constructor({
    world = null, guards = [], obstacles = [], prison = { x: 0, z: -20 },
    exit = { x: 0, z: 30 }, difficulty = 1, disguise = 0, night = true, rng = Math.random, nav = null, lights = null, start = null, cover = null, wary = 0, burned = false, turnkey = false, desk = null,
  } = {}) {
    this.world = world;
    this.rng = typeof rng === 'function' ? { next: rng, float: (a, b) => a + rng() * (b - a) } : rng;
    this.difficulty = difficulty;
    this.obstacles = obstacles;
    this.prison = prison;
    this.exit = exit;
    this.night = night;
    this.disguise = disguise;
    this.wary = clamp(wary, 0, 1.5); this.burned = burned; this.cover = cover; this.desk = desk;
    this.floor = this.wary * 0.12; // a town that has been robbed before never quite settles
    this.suspicion = this.wary * 0.2;
    this.alarm = false; this.lost = 0; this.lastSeen = null; this.keys = false; this.papers = false; this.job = null; this.stoneAt = -9; this.stride = 0;
    this.maxSuspicion = 1;
    this.noise = 0;
    this.time = 0;
    this.status = 'active';
    this.prisonerFreed = false;
    this.takedowns = 0;
    // The turnkey walks up and down before the gaol with the keys at his belt.
    if (turnkey) { const at = (x, z) => { const c = nav ? nav.nearest(x, z) : -1; return c >= 0 ? nav.pos(c) : { x, z }; }, a = at(prison.x, prison.z), b = [[9, 0], [-9, 0], [0, 9]].map(([x, z]) => at(prison.x + x, prison.z + z)).sort((p, q) => Math.hypot(q.x - a.x, q.z - a.z) - Math.hypot(p.x - a.x, p.z - a.z))[0]; guards = [...guards, { x: a.x, z: a.z, patrol: [a, b], visionRange: 22, fov: Math.PI * 0.42, turnkey: true }]; }
    this.guards = guards.map((g, i) => ({
      id: i, x: g.x, z: g.z, heading: g.heading ?? 0,
      patrol: g.patrol || [{ x: g.x, z: g.z }], patrolIndex: 0,
      speed: g.speed ?? 2.4, visionRange: g.visionRange ?? 34, fov: g.fov ?? Math.PI * 0.55,
      state: 'patrol', alertness: 0, knockedOut: false, pause: 0, turnkey: !!g.turnkey, sees: false, look: 0,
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

  sightRange(g) { return g.visionRange * (this.night ? 0.8 : 1.2) * (0.7 + g.lantern * 0.3) * (1 + this.wary * 0.1); }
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

  /** A sound that brings watchmen to look. Walls swallow half of it. */
  addNoise(x, z, radius = 18, quiet = false) {
    this.noise = Math.max(this.noise, radius / 20); let heard = 0;
    for (const g of this.guards) {
      if (g.knockedOut) continue;
      const d = Math.hypot(g.x - x, g.z - z);
      if (d < radius * (this.blocked(g.x, g.z, x, z) ? 0.5 : 1)) {
        heard++; g.alertness = Math.max(g.alertness, 0.45); g.look = 0;
        if (g.state === 'patrol') g.state = 'suspicious';
        g.investigate = { x, z };
      }
    }
    if (!quiet || heard) this.emit('noise', { x, z, radius, heard });
    return heard;
  }
  /** How far a footfall carries: a run is heard down the street, a crouch by nobody. */
  footfall(player) { return !player.moving || player.crouch ? 0 : player.sprint ? 14 : 5; }
  /** What a disguise is worth just now: nothing at a run, at a crouch, at arm's length, or with a prisoner in tow. */
  passing(player, d = 99) {
    if (this.disguise <= 0 || this.alarm || this.prisonerFreed || player.sprint || player.crouch || this.job || d < 4) return 0;
    return Math.min(0.85, this.disguise * 1.5) * (this.burned ? 0.3 : 1);
  }
  /** A pebble over their heads: everyone near where it lands goes to look. */
  throwStone(player, heading, far = 15) {
    if (this.time - this.stoneAt < 3) return null; this.stoneAt = this.time;
    let d = far; for (let k = 1; k <= far; k++) if (this.blocked(player.x, player.z, player.x + Math.sin(heading) * k, player.z + Math.cos(heading) * k)) { d = Math.max(1, k - 0.6); break; }
    const at = { x: player.x + Math.sin(heading) * d, z: player.z + Math.cos(heading) * d };
    at.heard = this.addNoise(at.x, at.z, 15); return at;
  }

  update(dt, player = {}) {
    if (this.status !== 'active') return this.events.splice(0);
    this.time += dt;
    this.noise = Math.max(0, this.noise - dt * 0.8);
    // Footsteps.
    for (const e of this.runners?.update(dt, player) || []) this.emit(e.type, e);
    const carry = this.footfall(player); this.stride += dt;
    if (this.runners && this.stride > 0.44) for (const h of this.runners.out) if (h.v > 3 && h.load && h.state === 'follow' && !this.runners.safe(h)) this.addNoise(h.x, h.z, 6, true); // a man under a keg treads heavily
    if (carry && this.stride > 0.45) { this.stride = 0; if (this.passing(player) < 0.3 || player.sprint) this.addNoise(player.x, player.z, carry, true); }
    let seen = false;
    for (const g of this.guards) {
      if (g.knockedOut) { if (this.time > g.wakes) this.rouse(g); continue; }
      this.moveGuard(g, dt, player);
      let perception = this.perceive(g, player), dist = Math.hypot(player.x - g.x, player.z - g.z), hand = null;
      for (const h of this.runners?.out || []) { if (this.runners.safe(h)) continue; const p = this.perceive(g, { x: h.x, z: h.z, crouch: h.low, moving: h.v > 0 }) * (h.load ? 0.9 : 0.75); if (p > perception) { perception = p; hand = h; } }
      const prey = g.prey = hand || player; if (hand) dist = Math.hypot(hand.x - g.x, hand.z - g.z);
      g.sees = perception > 0;
      if (g.sees) {
        seen = true; this.lastSeen = { x: prey.x, z: prey.z };
        const rate = perception * (0.5 + this.difficulty * 0.35) * (hand ? 1 : 1 - this.passing(player, dist)) * (1 + this.wary * 0.35);
        this.suspicion = clamp(this.suspicion + rate * dt * 0.9, 0, 1.2);
        g.state = this.alarm || this.suspicion > 0.65 ? 'alert' : 'suspicious';
        g.alertness = clamp(g.alertness + rate * dt, 0, 1);
        if (g.state === 'alert' && !g.shout) { g.shout = true; this.emit('spotted', { guard: g.id }); }
        // It takes a hand on the collar to be caught.
        g.grip = g.state === 'alert' && dist < 1.8 ? (g.grip || 0) + dt : 0;
        if (g.grip > 0.7 && hand) { g.grip = 0; g.state = 'suspicious'; g.look = 0; this.emit('handTaken', { hand: hand.id, tons: this.runners.take(hand) }); }
        else if (g.grip > 0.7) { this.status = 'caught'; this.emit('caught', { guard: g.id }); return this.events.splice(0); }
      } else {
        g.alertness = Math.max(0, g.alertness - dt * 0.08);
        if (!this.alarm && g.alertness < 0.05 && g.state !== 'patrol') { g.state = 'patrol'; g.shout = false; g.investigate = null; }
        else if (!this.alarm && g.state === 'alert' && this.suspicion < 0.6) g.state = 'suspicious';
      }
      // A man lying in the street wants explaining.
      for (const b of this.guards) if (b.knockedOut && !b.found && Math.hypot(b.x - g.x, b.z - g.z) < 11 && this.inView(g, b.x, b.z) && !this.blocked(g.x, g.z, b.x, b.z)) {
        b.found = true; b.wakes = Math.min(b.wakes, this.time + 6); this.suspicion = Math.min(0.95, this.suspicion + 0.3); g.alertness = 0.8; if (g.state === 'patrol') g.state = 'suspicious'; g.investigate = { x: b.x, z: b.z }; this.emit('found', { guard: b.id });
      }
    }
    if (this.suspicion >= 1 && !this.alarm) { this.alarm = true; this.lost = 0; this.emit('alarm', { dropped: this.runners?.scatter() || 0 }); }
    if (this.alarm) {
      this.lost = seen ? 0 : this.lost + dt; this.suspicion = 1;
      if (this.lost > 12) { this.alarm = false; this.suspicion = 0.5; for (const g of this.guards) if (!g.knockedOut) { g.state = 'patrol'; g.alertness = 0; g.investigate = null; g.shout = false; } this.emit('lost'); }
    } else if (!seen) this.suspicion = Math.max(Math.min(this.floor, this.suspicion), this.suspicion - dt * 0.045);
    this.emit('update', { suspicion: this.suspicion, seen });
    return this.events.splice(0);
  }
  rouse(g) { g.knockedOut = false; g.found = false; g.state = 'suspicious'; g.alertness = 0.7; g.investigate = this.lastSeen || { x: g.x, z: g.z }; this.suspicion = Math.min(0.95, this.suspicion + 0.15); this.emit('woke', { guard: g.id }); }
  inView(g, x, z) { let d = Math.abs(Math.atan2(x - g.x, z - g.z) - g.heading) % (Math.PI * 2); if (d > Math.PI) d = Math.PI * 2 - d; return d <= g.fov / 2; }

  moveGuard(g, dt, player) {
    const go = (at, near, speed) => { const d = Math.hypot(at.x - g.x, at.z - g.z); if (d <= near) return false; this.walk(g, at.x, at.z, speed, dt); return true; };
    const search = () => { g.look += dt; g.heading += Math.sin(g.look * 1.7) * dt * 1.5; };
    if (this.alarm && this.lastSeen) { if (go(g.sees ? g.prey || player : this.lastSeen, g.sees ? 1 : 2.5 + (g.id % 4), 6.2)) g.look = 0; else search(); return; }
    if (g.sees) { // he stops, holds up the lantern, and comes over if he likes it no better
      g.heading = turnToward(g.heading, Math.atan2((g.prey || player).x - g.x, (g.prey || player).z - g.z), 3.5 * dt);
      if (g.state === 'alert') go(g.prey || player, 1, 4.6); return;
    }
    if (g.state === 'alert' && this.lastSeen && !g.investigate) { g.investigate = { ...this.lastSeen }; g.look = 0; }
    if (g.investigate) {
      if (go(g.investigate, 1.8, g.speed)) return;
      search(); if (g.look > 3.5) { g.investigate = null; g.look = 0; if (g.state !== 'alert') g.state = 'patrol'; g.alertness = Math.min(g.alertness, 0.3); } return;
    }
    const target = g.patrol[g.patrolIndex]; if (!target) return;
    if (Math.hypot(target.x - g.x, target.z - g.z) < 1.2) {
      g.pause += dt; if (g.pause > (g.turnkey ? 7 : 2.4)) { g.pause = 0; g.patrolIndex = (g.patrolIndex + 1) % g.patrol.length; }
      return;
    }
    this.walk(g, target.x, target.z, g.speed * (this.nav ? 0.62 : 1) * (g.turnkey ? 0.7 : 1), dt, 3);
  }

  perceive(g, player) {
    if (player.hidden) return 0;
    const dist = Math.hypot(player.x - g.x, player.z - g.z), range = this.sightRange(g);
    if (dist > range || !this.inView(g, player.x, player.z)) return 0;
    if (this.blocked(g.x, g.z, player.x, player.z) || (player.crouch && dist > 2.2 && this.covered(g.x, g.z, player.x, player.z))) return 0;
    const crouch = player.crouch ? 0.45 : 1;
    const moving = player.moving ? 1 : 0.75;
    const proximity = clamp(1 - dist / range, 0.15, 1);
    return proximity * crouch * moving * Math.max(this.exposure(player.x, player.z), clamp(1.3 - dist / 7, 0, 1)); // his own lantern lights what is near him
  }
  /** Barrels, carts and stalls hide a man who keeps his head down behind them. */
  covered(x1, z1, x2, z2) {
    const dx = x2 - x1, dz = z2 - z1, L = dx * dx + dz * dz; if (!this.cover || L < 0.01) return false;
    for (const c of this.cover) {
      if (c.r < 0.45) continue; const t = ((c.x - x1) * dx + (c.z - z1) * dz) / L; if (t <= 0 || t >= 1 || (1 - t) * (1 - t) * L > 9) continue; // close behind it, not across the square
      if (Math.hypot(x1 + dx * t - c.x, z1 + dz * t - c.z) < c.r) return true;
    }
    return false;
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
    const g = guardId != null ? this.guards.find((x) => x.id === guardId) : this.reach(player);
    if (!g || g.knockedOut) return { ok: false, reason: 'No one within reach' };
    const behind = isBehind(g, player);
    if (!behind && (g.sees || g.state === 'alert' || this.perceive(g, player) > 0)) {
      this.suspicion = Math.min(1, this.suspicion + 0.35); g.state = 'alert'; g.alertness = 1;
      this.emit('struggle');
      return { ok: false, reason: 'He saw you coming' };
    }
    g.knockedOut = true; g.found = false; g.wakes = this.time + 75;
    g.state = 'down'; g.sees = false;
    this.takedowns++;
    const keys = g.turnkey && !this.keys; if (keys) this.keys = true;
    this.emit('takedown', { guard: g.id, lethal: false });
    this.addNoise(player.x, player.z, behind ? 4 : 9);
    return { ok: true, guard: g.id, keys };
  }
  /** The nearest watchman within arm's reach. */
  reach(player, far = 2.4) { let best = null, bd = far; for (const g of this.guards) { const d = Math.hypot(g.x - player.x, g.z - player.z); if (!g.knockedOut && d < bd) { bd = d; best = g; } } return best; }
  isBehind(g, player) { return isBehind(g, player); }

  /** What there is to do where he stands: the cell door, the governor's desk, or nothing. */
  task(player) {
    const at = (p, r) => p && Math.hypot(player.x - p.x, player.z - p.z) < r;
    if (!this.prisonerFreed && !this.empty && at(this.prison, 3.6)) return { id: 'lock', how: this.keys ? 'keys' : player.lockpick ? 'picks' : 'force', time: this.keys ? 1.2 : player.lockpick ? 3.5 : 6 };
    if (this.runners && at(this.runners.door, 3.6) && this.runners.near(this.runners.door).length) return { id: 'cellar', how: 'knock', time: 2.4 };
    if (!this.papers && at(this.desk, 3.6)) return { id: 'desk', how: 'read', time: 4 };
    return null;
  }
  /** Keep at it; letting go, or being chased, means starting again. */
  work(dt, player) {
    const t = this.task(player); if (!t || this.status !== 'active') { this.job = null; return null; }
    if (this.alarm && this.lost < 3) { this.job = null; return { ...t, u: 0, reason: 'Not with the watch at your heels' }; }
    if (this.job?.id !== t.id) this.job = { id: t.id, t: 0, bang: 0 };
    const j = this.job; j.t += dt;
    if (t.how === 'force' && (j.bang -= dt) <= 0) { j.bang = 1.3; this.addNoise(player.x, player.z, 13); this.emit('bang'); }
    if (j.t >= t.time) { this.job = null; if (t.id === 'lock') this.freePrisoner(player); else if (t.id === 'cellar') this.emit('landed', { tons: this.runners.land() }); else { this.papers = true; this.emit('papers'); } return { ...t, u: 1, done: true }; }
    return { ...t, u: j.t / t.time };
  }

  freePrisoner(player) {
    const d = Math.hypot(player.x - this.prison.x, player.z - this.prison.z);
    if (d > 12) return { ok: false, reason: 'The cell is farther on' };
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
