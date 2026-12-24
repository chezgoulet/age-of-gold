// The captain's guns and the enemy's: two batteries that load for themselves,
// a lay that steadies while it is held, and shot that has to get there.
import { Vector3 } from '@babylonjs/core';
import { SHIP } from '../sim/config.js';
import { SHIP_BY_ID } from '../sim/content.js';
import { resolveBroadside, effectiveStats } from '../sim/combat.js';
import { crewCasualties } from '../sim/crew.js';
import { Volley, battery, lay, scatter, trace, hullOf, STEADY } from '../sim/gunnery.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), RUN_OUT = 1.5;
const place = (s, p) => { const c = Math.cos(s.heading), n = Math.sin(s.heading); return { x: s.x + c * p[0] + n * p[2], y: (s.y || 0) + p[1], z: s.z - n * p[0] + c * p[2] }; };
const portsOf = (vis, cls, side) => vis?.gunPorts?.(side) || Array.from({ length: Math.max(1, Math.ceil((cls.maxGuns || 8) / 2)) }, (_, i, a) => [side * cls.beam * 0.5, 1.8, (a.length > 1 ? i / (a.length - 1) - 0.5 : 0) * cls.length * 0.55]);
const spreadOver = (ports, n) => Array.from({ length: n }, (_, i) => ports[n <= ports.length ? Math.floor((i + 0.5) * ports.length / n) : i % ports.length]);
const chasers = (cls, rel, n) => { const end = Math.cos(rel) > 0 ? 1 : -1; return Array.from({ length: n }, (_, i) => [((i % 2) - 0.5) * cls.beam * 0.4, 2.2, end * cls.length * 0.45]); };

/** Guns are laid level with one another, not all on one plank: each takes the part of her that lies opposite. */
const opposite = (from, me, foe, hull) => { const u = ((from.x - me.x) * Math.sin(me.heading) + (from.z - me.z) * Math.cos(me.heading)) * Math.cos(me.heading - foe.heading), k = clamp(u, -hull.half * 0.75, hull.half * 0.75); return { ...foe, x: foe.x + Math.sin(foe.heading) * k, z: foe.z + Math.cos(foe.heading) * k }; };

export class SeaGuns {
  constructor(game) { this.g = game; this.volleys = []; this.load = { 1: 0, [-1]: 0 }; this.full = SHIP.reloadSeconds; this.aim = null; this.braced = false; this.swing = 0; this.mean = 0; }
  reset() { this.volleys = []; this.load[1] = this.load[-1] = 0; this.aim = null; this.braced = false; this.g.naval?.showAim(null); this.g.naval?.syncShot([]); }
  /** Seconds a battery takes to serve: hands, drill and weariness. */
  reloadSeconds() { const w = this.g.world, hands = clamp((w.ship.crew || 1) / Math.max(1, (w.ship.crewMax || 1) * 0.6), 0.5, 1); return Math.max(1.8, SHIP.reloadSeconds * 1.35 * (1 - (w.modifiers.reload || 0)) * (1 + (w.ship.fatigue || 0) * 0.004) / hands); }
  own() { const b = this.g.body; return { x: Math.sin(b.heading) * b.speed, z: Math.cos(b.heading) * b.speed }; }
  foeOf(e) { return { x: e.x, z: e.z, heading: e.heading || 0, way: e.way ?? e.speed ?? 0 }; }

  /** Once a frame. The deck rolls; a gun fired off the level throws high or low. */
  update(enemy, dt) {
    const g = this.g, b = g.body, inp = g.input;
    this.mean += (b.heel - this.mean) * (1 - Math.exp(-dt * 0.5)); this.swing = clamp((b.heel - this.mean) * 0.22, -0.03, 0.03);
    this.braced = !!inp.isDown('crouch');
    if (!this.braced) for (const s of [1, -1]) this.load[s] = Math.max(0, this.load[s] - dt);
    if (this.braced && this.aim) this.aim = null;
    if (inp.consume('fire')) {
      const at = battery(b, enemy);
      if (this.braced) g.ui.toast('All hands are down behind the bulwarks. Release them to serve the guns.', 'bad', 1500);
      else if (this.load[at.side] > 0) g.ui.toast(`The ${at.side > 0 ? 'starboard' : 'port'} guns are loading.${this.load[-at.side] <= 0 ? ' Your other side is ready: bring her about.' : ''}`, 'bad', 1400);
      else this.aim = { t: 0, high: 0, yaw: 0 };
    }
    if (this.aim) {
      const a = this.aim; a.t += dt; const look = inp.lookDelta(dt); a.yaw = clamp(a.yaw + look.dx * 0.45, -0.3, 0.3);
      a.high = clamp(a.high - look.dy * 22 + ((inp.isDown('forward') ? 1 : 0) - (inp.isDown('back') ? 1 : 0)) * dt * 7, -4, 16);
      if (!inp.isDown('fire')) { this.aim = null; g.naval.showAim(null); this.fire(enemy, { steady: clamp(a.t / STEADY, 0, 1), high: a.high, yaw: a.yaw }); } else this.draw(enemy, a);
    } else g.naval.showAim(null);
  }
  /** What the gunner would do now, for one gun. */
  layFrom(p, enemy, { steady = 0, high = 0, yaw = 0 }) {
    const g = this.g, hull = hullOf(SHIP_BY_ID.get(enemy.shipClass || enemy.classId)), l = lay(p, opposite(p, g.body, this.foeOf(enemy), hull), g.shotType || 'round', { lead: 0.6 + 0.4 * steady, high, own: this.own(), y0: p.y, hull });
    return { yaw: l.yaw + yaw, elev: l.elev + this.swing * battery(g.body, enemy).side * -1 };
  }
  draw(enemy, a) {
    const g = this.g, cls = g.body.cls, at = battery(g.body, enemy), hull = hullOf(SHIP_BY_ID.get(enemy.shipClass || enemy.classId)), steady = clamp(a.t / STEADY, 0, 1);
    const ports = at.bears ? spreadOver(portsOf(g.playerVisual, cls, at.side), 5) : chasers(cls, at.rel, 2);
    const paths = ports.map((q) => { const p = place(g.body, q); return trace(p, this.layFrom(p, enemy, { steady, high: a.high, yaw: a.yaw }), g.shotType || 'round', this.own(), this.foeOf(enemy), hull); });
    this.sure = paths.filter((p) => p.hit).length / paths.length; g.naval.showAim(paths, steady);
  }
  /** Let the battery go. `how` is how well it was laid; the scripts call it with none. */
  fire(enemy, how = {}) {
    const g = this.g, w = g.world, b = g.body, cls = b.cls, m = w.modifiers, type = g.shotType || 'round', at = battery(b, enemy), d = Math.hypot(enemy.x - b.x, enemy.z - b.z);
    if (this.load[at.side] > 0) { g.ui.toast('The guns are reloading.', 'bad', 1200); return false; }
    if (d > SHIP.cannonRange * (1 + (m.range || 0))) { g.ui.toast('Out of range.', 'bad', 1000); return false; }
    const guns = cls.maxGuns || 6, n = at.bears ? Math.max(1, Math.floor(guns / 2)) : Math.max(1, Math.floor(guns / (m.rolling ? 3 : 4) / 1.5));
    const ports = at.bears ? spreadOver(portsOf(g.playerVisual, cls, at.side), n) : chasers(cls, at.rel, n);
    const s = scatter({ accuracy: effectiveStats({ ...w.ship, heading: b.heading }, m, { dir: w.weather.windDir }).accuracy, steady: how.steady ?? 0.4 });
    this.full = this.load[at.side] = at.bears ? this.reloadSeconds() : this.reloadSeconds() * 0.6;
    if (!at.bears) g.ui.toast('Poor angle: only the chase guns bear.', 'bad', 1400);
    this.volleys.push(new Volley({ ports, type, foe: enemy, hull: hullOf(SHIP_BY_ID.get(enemy.shipClass || enemy.classId)), own: this.own(), rng: w.rng, aim: (p) => ({ ...this.layFrom(p, enemy, { steady: 0.4, ...how }), scatter: s }),
      data: { mine: true, enemy, range: d, bearing: Math.atan2(enemy.x - b.x, enemy.z - b.z), n, muzzle: (q) => place(g.body, q), side: at.bears ? at.side : 0 } }));
    return true;
  }
  /** The enemy runs out her guns, and a moment later they speak. That moment belongs to you. */
  enemyFire(enemy, { skill, accuracy = 1, guns }) {
    const g = this.g, w = g.world, b = g.body, cls = SHIP_BY_ID.get(enemy.shipClass) || SHIP_BY_ID.get('sloop'), at = battery(enemy, b), d = Math.hypot(b.x - enemy.x, b.z - enemy.z);
    const armed = !['merchant', 'settlers', 'immigrant'].includes(enemy.kind);
    const type = armed && d < 62 && w.ship.crew > enemy.crew * 0.8 && w.rng.next() < skill ? 'grape' : armed && d > 110 && (w.ship.sails ?? 1) > 0.55 && w.rng.next() < skill * 0.5 ? 'chain' : 'round';
    const s = scatter({ accuracy: clamp(0.55 * accuracy, 0.2, 0.9), steady: skill * 0.35 }), hull = hullOf(b.cls), foe = { get x() { return b.x; }, get z() { return b.z; }, get heading() { return b.heading; } };
    const now = () => ({ x: b.x, z: b.z, heading: b.heading, way: b.speed }), own = { x: Math.sin(enemy.heading) * (enemy.way || 0), z: Math.cos(enemy.heading) * (enemy.way || 0) }, y = () => g.aiVisuals.get(enemy.id)?.root.position.y || 0;
    // She lays by what you were doing when the order was given: a turn made now spoils it.
    const seen = now();
    this.volleys.push(new Volley({ ports: spreadOver(portsOf(g.aiVisuals.get(enemy.id), cls, at.side), guns), type, foe, hull, own, rng: w.rng, aim: (p) => ({ ...lay(p, opposite(p, enemy, { ...seen, x: b.x, z: b.z }, hull), type, { lead: 0.55 + 0.45 * skill, own, y0: p.y, hull }), scatter: s }),
      data: { enemy, range: d, bearing: Math.atan2(b.x - enemy.x, b.z - enemy.z), n: guns, muzzle: (q) => place({ x: enemy.x, z: enemy.z, y: y(), heading: enemy.heading }, q), side: at.side } }));
  }
  /** True when she may fire: her ports have been open long enough. */
  runOut(enemy, ready, dt) {
    if (!ready) { enemy.runOut = 0; return false; }
    if (!enemy.runOut) { enemy.runOut = 1e-3; this.g.audio.sfx('creak'); }
    enemy.runOut += dt; if (enemy.runOut < RUN_OUT) return false; enemy.runOut = 0; return true;
  }

  /** Shot in the air: fly it, show it, and count what strikes. */
  fly(dt) {
    const g = this.g, fx = g.naval; if (!this.volleys.length) { if (this._drawn) { fx.syncShot([]); this._drawn = false; } return; }
    for (const v of this.volleys) for (const e of v.update(dt, v.data.muzzle)) {
      if (e.kind === 'fired') { const p = new Vector3(e.at.x, e.at.y, e.at.z); fx.muzzle(p, new Vector3(Math.sin(e.yaw), 0.06, Math.cos(e.yaw))); if (e.i % 3 === 0) g.audio.sfx('cannon', { pos: p }); if (v.data.mine) fx.shake = Math.min(1, fx.shake + 0.22); }
      else if (e.kind === 'splash') { const p = new Vector3(e.at.x, 0.1, e.at.z); fx.splash(p); if (!v.wet) { v.wet = true; g.audio.sfx('splash', { pos: p }); } }
      else { const p = new Vector3(e.at.x, e.at.y, e.at.z), l = Math.hypot(e.vx, e.vz) || 1; if (e.zone === 'rig') fx.tear(p); else fx.strike(p, new Vector3(-e.vx / l, 0, -e.vz / l), v.type === 'grape'); v.heard = (v.heard || 0) + 1; if (v.heard < 4) g.audio.sfx('hit', { pos: p }); if (!v.data.mine) fx.shake = Math.min(1.3, fx.shake + (e.zone === 'rig' ? 0.2 : 0.5)); }
    }
    fx.syncShot(this.volleys); this._drawn = true;
    const over = this.volleys.filter((v) => v.done); if (!over.length) return; this.volleys = this.volleys.filter((v) => !v.done);
    for (const v of over) if (g.mode === 'battle' && v.data.enemy.alive) (v.data.mine ? this.strikeHer(v) : this.strikeMe(v));
  }
  strikeHer(v) {
    const g = this.g, w = g.world, b = g.body, { enemy, range, bearing, n } = v.data;
    const res = resolveBroadside(w, { ...w.ship, heading: b.heading, sailState: b.sailState, gunsLost: 0 }, enemy, v.type, { range, shots: n, landed: v.landed, rng: w.rng, modifiers: w.modifiers, bearing, wind: { dir: w.weather.windDir } });
    g.broadsideTold(enemy, res, v.type, n);
  }
  strikeMe(v) {
    const g = this.g, w = g.world, { enemy, range, bearing, n } = v.data, cover = this.braced ? 0.7 : 0;
    const res = resolveBroadside(w, { ...enemy, crewMax: SHIP_BY_ID.get(enemy.shipClass)?.maxCrew }, { ...w.ship, heading: g.body.heading, sailState: g.body.sailState }, v.type, { range, shots: n, landed: v.landed, bearing, rng: w.rng, scale: (w.difficultyData?.damageTaken ?? 1) * (this.braced ? 0.6 : 1), casualtyReduction: 1 - (1 - (w.modifiers.casualty || 0)) * (1 - cover) });
    res.braced = this.braced; res.crewLost = crewCasualties(w.ship, res.crew, w.rng); g.struckBy(enemy, res, v.type, n);
  }
}
