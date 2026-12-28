// What happens between ships besides gunnery: collisions and ramming, stealing
// each other's wind, things and people in the water, and the fire ship.
import { TransformNode, Vector3 } from '@babylonjs/core';
import { PropField, propsReady } from '../render/dressing.js';
import { createCharacter } from '../render/character.js';
import { buildSimpleShip } from './scenes.js';
import { SHIP_BY_ID, GOOD_BY_ID } from '../sim/content.js';
import { cargoFree } from '../sim/economy.js';
import { setAlight } from '../sim/combat.js';
import { runDown } from '../sim/seafight.js';
import { ride, lie } from '../sim/buoyancy.js';
import { clamp } from '../core/rng.js';

const reachOf = (length, beam, heading, ux, uz) => { // half-extent of a hull along a direction
  const f = Math.sin(heading) * ux + Math.cos(heading) * uz, s = Math.sqrt(Math.max(0, 1 - f * f)); return Math.hypot(length * 0.46 * f, beam * 0.5 * s);
};

/** How much of her wind a ship loses to another lying between her and it, 0..1. */
export function leeOf(me, other, windDir) {
  const dx = other.x - me.x, dz = other.z - me.z, up = dx * Math.sin(windDir) + dz * Math.cos(windDir), across = Math.abs(dx * Math.cos(windDir) - dz * Math.sin(windDir));
  const reach = other.length * 4.5, wide = other.length * 0.55; if (up <= 0 || up > reach || across > wide) return 0;
  return clamp((1 - up / reach) * (1 - across / wide) * 1.6 * Math.min(1.2, other.length / me.length), 0, 1);
}

export class Afloat {
  constructor(game) { this.g = game; this.floats = []; this.rammedAt = -99; this.cool = 0; this.t = 0; this.fire = null; }

  update(dt) {
    const g = this.g, w = g.world, body = g.body; if (!w || !body?.cls) return; this.t += dt; this.cool = Math.max(0, this.cool - dt);
    body.sailPct = w.ship.sails ?? 1; body.mastDown = !!w.ship.mastDown; body.brace = (g.input.isDown('braceRight') ? 1 : 0) - (g.input.isDown('braceLeft') ? 1 : 0);
    const L = body.cls.length, B = body.cls.beam; let lee = 0;
    for (const e of w.entities) {
      if (!e.alive) continue; const dx = e.x - body.x, dz = e.z - body.z, d = Math.hypot(dx, dz) || 0.01; if (d > 260) { e.lee = 0; continue; }
      const c = SHIP_BY_ID.get(e.shipClass) || { length: 24, beam: 6, hull: 100 }, wd = w.weather.windDir;
      lee = Math.max(lee, leeOf({ x: body.x, z: body.z, length: L }, { x: e.x, z: e.z, length: c.length }, wd)); e.lee = leeOf({ x: e.x, z: e.z, length: c.length }, { x: body.x, z: body.z, length: L }, wd);
      if (d > L + c.length) continue;
      const ux = dx / d, uz = dz / d, gap = d - reachOf(L, B, body.heading, ux, uz) - reachOf(c.length, c.beam, e.heading || 0, ux, uz);
      if (gap >= 0) continue;
      const mine = SHIP_BY_ID.get(w.ship.classId)?.hull || 100, share = clamp((c.hull || 100) / ((c.hull || 100) + mine), 0.25, 0.75);
      body.x += ux * gap * share; body.z += uz * gap * share; e.x -= ux * gap * (1 - share); e.z -= uz * gap * (1 - share);
      const closing = body.speed * (Math.sin(body.heading) * ux + Math.cos(body.heading) * uz) - (e.speed || 0) * 0.6 * (Math.sin(e.heading || 0) * ux + Math.cos(e.heading || 0) * uz);
      if (closing > 2.5 && this.cool <= 0 && (g.mode === 'battle' || this.fouled !== e.id || this.t - this.fouledAt > 20)) this.ram(e, c, closing, Math.sin(body.heading) * ux + Math.cos(body.heading) * uz);
      if (closing > 0) body.speed = Math.max(0, body.speed * Math.exp(-dt * 5));
    }
    body.lee = body.lee == null ? lee : body.lee + (lee - body.lee) * Math.min(1, dt * 1.2);
    this.updateFloats(dt); this.updateFireship(dt);
  }

  ram(e, c, closing, bow) {
    const g = this.g, w = g.world, head = bow > 0.8, cls = SHIP_BY_ID.get(w.ship.classId); this.cool = 2.5;
    const force = closing * closing * 0.16 * Math.sqrt((cls?.hull || 100) / 100), toHer = force * (head ? 2.4 : 1), toUs = force * (head ? 0.7 : 1) * Math.sqrt((c.hull || 100) / (cls?.hull || 100));
    e.hull = Math.max(1, e.hull - toHer); e.crew = Math.max(1, e.crew - Math.round(toHer * 0.05)); g.damagePlayer(Math.min(toUs, w.ship.hull * 0.5), 'collision');
    g.naval.shake = 1.2; g.audio.sfx('hit'); g.audio.sfx('board'); if (toHer > e.hullMax * 0.04) this.spill(e, 1);
    if (g.mode === 'battle' && g.combatTarget === e.id) { this.rammedAt = this.t; g.ui.toast(head ? `You drive your bow into ${e.name}!` : `You grind along ${e.name}'s side.`, head ? 'good' : 'info', 2600); } else {
      this.fouled = e.id; this.fouledAt = this.t; // one knock is one knock, however long they lie together
      g.ui.toast(`You run foul of ${e.name}!`, 'bad', 3000); if (head && e.nation && !['Pirate', 'Native'].includes(e.nation) && !w.isHostile(e.nation, w.player.nation)) w.addReputation(e.nation, -3);
    }
  }
  /** Locked together by a collision: the moment to go over the rail. */
  get locked() { return this.t - this.rammedAt < 9; }

  /** Cargo, and sometimes people, knocked into the sea. */
  spill(e, n = 1) {
    const g = this.g, rng = g.world.rng, goods = Object.entries(e.cargo || {}).filter(([, q]) => q > 0);
    for (let i = 0; i < n && this.floats.length < 14; i++) {
      const man = rng.next() < 0.3, a = rng.float(0, Math.PI * 2), r = rng.float(7, 20), f = { x: e.x + Math.cos(a) * r, z: e.z + Math.sin(a) * r, yaw: a, ttl: 150 };
      if (man) f.man = true; else if (goods.length) { const [id, q] = rng.pick(goods); f.good = id; f.qty = Math.max(1, Math.min(q, rng.int(2, 6))); e.cargo[id] -= f.qty; } else f.gold = rng.int(20, 90);
      const root = f.root = new TransformNode('adrift', g.scene);
      if (propsReady()) new PropField().add(!man && i % 2 ? 'crate' : 'barrel', 0, man ? 0.1 : -0.35, man ? 0.55 : 0, 0, 1, man ? 0 : 0.35, man ? Math.PI / 2 : 0.5).build(g.scene, root, 'adrift');
      if (man) { f.person = createCharacter(g.scene, { kind: 'sailor', name: 'castaway' }); f.person.root.parent = root; f.person.root.position.set(0, -1.18, 0); f.person.root.rotationQuaternion = null; }
      this.floats.push(f);
    }
  }
  updateFloats(dt) {
    if (!this.floats.length) return; const g = this.g, w = g.world, wind = w.weather;
    this.floats = this.floats.filter((f) => {
      f.ttl -= dt; f.x -= Math.sin(wind.windDir) * 0.35 * dt; f.z -= Math.cos(wind.windDir) * 0.35 * dt;
      f.yaw += 0.05 * dt; const on = lie((x, z) => g.ocean.sampleHeight(x, z), f.x, f.z, f.yaw, 0.9); f.root.position.set(f.x, f.ttl < 6 ? on.y - (6 - f.ttl) * 0.3 : on.y, f.z); f.root.rotation.set(on.pitch, f.yaw, on.heel); f.person?.update?.(dt, {});
      const near = Math.hypot(f.x - g.body.x, f.z - g.body.z) < g.body.cls.length * 0.5 + 7, slow = g.body.speed < 14;
      if (near && slow) { this.take(f); this.drop(f); return false; }
      if (f.ttl > 0) return true; this.drop(f); return false;
    });
  }
  take(f) {
    const g = this.g, w = g.world, s = w.ship;
    if (f.man) { if (s.crew < s.crewMax) s.crew++; s.morale = Math.min(100, s.morale + 1.5); g.ui.toast('A sailor is hauled aboard, coughing. He signs the articles.', 'good', 3200); } else if (f.good) {
      const n = Math.min(f.qty, Math.max(0, Math.floor(cargoFree(s)))); if (n > 0) s.cargo[f.good] = (s.cargo[f.good] || 0) + n; g.ui.toast(n > 0 ? `Fished out of the sea: ${GOOD_BY_ID.get(f.good)?.name || f.good} \u00d7 ${n}.` : 'The hold is too full to take it in.', n > 0 ? 'gold' : 'bad', 2800);
    } else { w.player.gold += f.gold; s.plunder = (s.plunder || 0) + f.gold; g.ui.toast(`A sea chest, still afloat: ${f.gold} gold.`, 'gold', 2800); }
    g.audio.sfx('splash');
  }
  drop(f) { f.person?.dispose?.(); f.root.dispose(false, false); }

  /** Send a prize down on the enemy with a slow match in her magazine. */
  launch(prize, enemy) {
    const g = this.g, a = g.body.heading + Math.PI * 0.8, vis = buildSimpleShip(g.scene, prize.classId, { nation: g.world.player.nation, key: `fireship${Math.round(this.t * 10)}`, quality: g.renderer.quality });
    const there = Number.isFinite(prize.x) && Math.hypot(prize.x - g.body.x, prize.z - g.body.z) < 800;
    this.fire = { vis, x: there ? prize.x : g.body.x + Math.sin(a) * 45, z: there ? prize.z : g.body.z + Math.cos(a) * 45, heading: there ? prize.heading ?? g.body.heading : g.body.heading, speed: there ? prize.way || 0 : g.body.speed * 0.6, classId: prize.classId, hull: 0.6, hullMax: 1, sails: 1, enemy, name: prize.name, t: 0 }; g.ui.toast(`${prize.name} is cast loose with her helm lashed.`, 'info', 3000);
  }
  updateFireship(dt) {
    const f = this.fire, g = this.g; if (!f) return; f.t += dt; const e = f.enemy, dx = e.x - f.x, dz = e.z - f.z, d = Math.hypot(dx, dz), c = SHIP_BY_ID.get(e.shipClass) || { beam: 6 };
    const gone = !e.alive || g.mode !== 'battle', hit = d < c.beam + 7;
    if (!hit && !gone) runDown(f, e, dt);
    ride(f.vis, SHIP_BY_ID.get(f.classId) || { length: 20, beam: 5, draft: 1.5 }, f, dt, g.ocean, g.world.weather); f.vis.update?.(dt, { time: this.t, sailState: 2, windDir: g.world.weather.windDir, windSpeed: g.world.weather.windSpeed }); g.naval.wounds(f.vis, Math.max(0.02, 0.45 - f.t * 0.13), dt); // the fire takes hold as she goes
    if (!hit && !gone) return;
    f.vis.sinking = true; g.aiVisuals.set(`fire${f.name}${this.t}`, f.vis); this.fire = null; if (!hit) return;
    setAlight(e, 25); e.hull = Math.max(0, e.hull - e.hullMax * 0.3); e.crew = Math.max(0, Math.round(e.crew * 0.75));
    const at = new Vector3((f.x + e.x) / 2, 2.5, (f.z + e.z) / 2); for (let i = 0; i < 6; i++) g.naval.strike(at.add(new Vector3(Math.random() * 8 - 4, Math.random() * 4, Math.random() * 8 - 4)), new Vector3(0, 1, 0), false);
    g.audio.sfx('cannon'); g.naval.shake = 1.4; g.ui.banner(`${f.name} goes up alongside ${e.name}!`); this.spill(e, 3); if (e.hull <= 0) g.onEnemyDefeated(e, false);
  }
  clear() { for (const f of this.floats) this.drop(f); this.floats = []; this.fire?.vis.dispose?.(); this.fire = null; }
}
