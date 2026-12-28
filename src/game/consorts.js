// The rest of the fleet, in the water. Up to three prizes keep station on the
// captain's bows, and in a fight they sail, shoot, get hurt and go down.
import { ride } from '../sim/buoyancy.js';
import { buildSimpleShip } from './scenes.js';
import { SHIP_BY_ID } from '../sim/content.js';
import { sailFoe, bears, reloadTime } from '../sim/seafight.js';
import { gunsLeft, resolveBroadside } from '../sim/combat.js';
import { inCompany } from '../sim/company.js';
import { minding, sailShown } from '../sim/topmen.js';
import { SHIP } from '../sim/config.js';
import { clamp } from '../core/rng.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const POSTS = [[1.6, 2.2], [1.2, -2.3], [3.3, 3.5]]; // ahead, abeam, in hull lengths: broad on the bows, where the captain can see them

/** Where the i-th ship in company belongs. */
export function stationOf(lead, i, length = 24) {
  const L = Math.max(24, lead.length || 24, length), [back, side] = POSTS[i], s = Math.sin(lead.heading), c = Math.cos(lead.heading);
  return { x: lead.x + s * back * L + c * side * L, z: lead.z + c * back * L - s * side * L };
}
/** One step towards her station. A consort crowds on sail to catch up, and never turns faster than her class. */
export function keepStation(e, lead, i, dt, shoal = null) {
  const cls = SHIP_BY_ID.get(e.classId) || SHIP_BY_ID.get('sloop'), at = stationOf(lead, i, cls.length), dx = at.x - e.x, dz = at.z - e.z, d = Math.hypot(dx, dz);
  let goal = d > 14 ? Math.atan2(dx, dz) : lead.heading; const ahead = dx * Math.sin(lead.heading) + dz * Math.cos(lead.heading);
  if (d < 60 && ahead < 0) goal = lead.heading; // overshot: ease off, don't wheel about
  if (shoal) for (let k = 0; k <= 7; k++) { const a = goal + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.45; if (![20, 42, 64].some((r) => shoal(e.x + Math.sin(a) * r, e.z + Math.cos(a) * r))) { goal = a; break; } }
  const want = clamp(lead.speed + clamp(ahead * 0.09, -3, 7), 0, cls.speed * 1.4);
  e.way = (e.way || 0) + (want - (e.way || 0)) * (1 - Math.exp(-0.8 * dt)); e.speed = e.way;
  e.heading = wrap(e.heading + clamp(wrap(goal - e.heading) * 1.6, -1, 1) * cls.turn * 0.5 * (0.3 + 0.7 * clamp(e.way / 5, 0, 1)) * dt);
  e.x += Math.sin(e.heading) * e.way * dt; e.z += Math.cos(e.heading) * e.way * dt; return d;
}

export class Consorts {
  constructor(game) { this.g = game; this.vis = new Map(); }
  get ships() { return inCompany(this.g.world || {}).slice(0, this.g.renderer?.quality === 'low' ? 1 : 3); }
  /** Those in the fight and fit for it. */
  get line() { return this.g.fleetOrder === 'hold' ? [] : this.ships.filter((p) => Number.isFinite(p.x) && p.hull > p.hullMax * 0.3); }
  setEnabled(v) { for (const s of this.vis.values()) s.root.setEnabled(v); }
  clear() { for (const s of this.vis.values()) s.dispose?.(); this.vis.clear(); }

  update(dt) {
    const g = this.g, w = g.world, body = g.body; if (!w || !body?.cls) return; const ships = this.ships, battle = g.mode === 'battle' ? w.entities.find((e) => e.id === g.combatTarget && e.alive) : null;
    for (const [p, v] of this.vis) if (!ships.includes(p)) { v.dispose?.(); this.vis.delete(p); }
    const lead = { x: body.x, z: body.z, heading: body.heading, speed: body.speed, length: body.cls.length }, shoal = (e) => { const deep = 1 + (SHIP_BY_ID.get(e.classId)?.length || 24) * 0.035; return (x, z) => g.shoals(x, z, deep); };
    ships.forEach((e, i) => {
      if (e.hauledOff && e.hull > e.hullMax * 0.6) e.hauledOff = false;
      if (!Number.isFinite(e.x) || Math.hypot(e.x - body.x, e.z - body.z) > 800) { // new to the company, or left behind the horizon
        const at = stationOf(lead, i, SHIP_BY_ID.get(e.classId)?.length); if (g.shoals(at.x, at.z, 3)) { e.x = NaN; this.vis.get(e)?.root.setEnabled(false); return; }
        e.x = at.x; e.z = at.z; e.heading = body.heading; e.way = body.speed; this.vis.get(e)?.root.setEnabled(true);
      }
      let v = this.vis.get(e); if (!v) { v = buildSimpleShip(g.scene, e.classId, { nation: w.player.nation, key: `consort${i}_${Math.round(performance.now())}`, quality: g.renderer.quality, name: e.name }); this.vis.set(e, v); }
      if (battle && this.line.includes(e)) this.fight(e, v, battle, dt, shoal(e)); else keepStation(e, lead, i, dt, shoal(e));
      this.clearView(e, dt); this.fend(e, i, ships);
      const cls = SHIP_BY_ID.get(e.classId) || { draft: 1 }, t = performance.now() / 1000 + i * 3.1;
      if (dt > 0) minding(e, w.weather, dt);
      ride(v, cls, e, dt, g.ocean, w.weather, body.sailState === 0 && !battle ? 0 : 0.85 * (e.canvas ?? 1));
      v.update?.(dt, { time: t, sailState: this.sail(e, battle), windDir: w.weather.windDir, windSpeed: w.weather.windSpeed });
      g.naval.wounds(v, e.hull / Math.max(1, e.hullMax), dt); v.setSailDamage?.(e.sails ?? 1);
    });
  }
  /** She furls with the captain, and otherwise judges the wind for herself. */
  sail(e, battle) { return this.g.body.sailState === 0 && !battle ? 0 : sailShown(e); }
  /** Keep hulls out of one another. */
  fend(e, i, ships) {
    const L = SHIP_BY_ID.get(e.classId)?.length || 24;
    for (const o of [{ ...this.g.body, x: this.g.body.x, z: this.g.body.z, L: this.g.body.cls.length }, ...ships.slice(0, i)]) {
      if (!Number.isFinite(o.x)) continue; const dx = e.x - o.x, dz = e.z - o.z, d = Math.hypot(dx, dz) || 0.1, room = (L + (o.L || SHIP_BY_ID.get(o.classId)?.length || 24)) * 0.36; if (d < room) { e.x += dx / d * (room - d) * 0.2; e.z += dz / d * (room - d) * 0.2; }
    }
  }
  /** No hull between the captain and the lens: she gives way sideways, faster the deeper she is in the view. */
  clearView(e, dt) {
    const cam = this.g.scene?.activeCamera?.globalPosition, b = this.g.body; if (!cam) return;
    const ax = b.x - cam.x, az = b.z - cam.z, len = Math.hypot(ax, az); if (len < 5 || len > 160) return;
    const ux = ax / len, uz = az / len, dx = e.x - cam.x, dz = e.z - cam.z, along = dx * ux + dz * uz, side = dx * uz - dz * ux, L = SHIP_BY_ID.get(e.classId)?.length || 24, room = L * 0.6 + 14;
    if (along < -room || along > len || Math.abs(side) > room) return;
    const push = (side < 0 ? -1 : 1) * (room - Math.abs(side)) * (1 - Math.exp(-1.4 * dt)); e.x += uz * push; e.z -= ux * push;
  }
  fight(e, v, foe, dt, shoal) {
    const g = this.g, w = g.world, c = SHIP_BY_ID.get(foe.shipClass) || {}, d = Math.hypot(foe.x - e.x, foe.z - e.z);
    sailFoe(e, { x: foe.x, z: foe.z, heading: foe.heading || 0, speed: foe.speed || 0, length: c.length, guns: c.maxGuns }, dt, { wind: { dir: w.weather.windDir, speed: w.weather.windSpeed }, skill: e.master ? 0.38 + e.master.skill * 0.09 : 0.3, rng: w.rng, shoal }); e.fleeing = false;
    e.fireTimer = Math.max(0, (e.fireTimer ?? 4) - dt); if (e.fireTimer > 0 || d > SHIP.cannonRange * 0.85 || !bears(e, foe) || !(foe.hull > 0)) return;
    const b = Math.atan2(foe.x - e.x, foe.z - e.z), mx = g.body.x - e.x, mz = g.body.z - e.z, md = Math.hypot(mx, mz); if (md < d && Math.abs(wrap(Math.atan2(mx, mz) - b)) < 0.2 + 14 / md) return; // the captain is in the way
    e.fireTimer = reloadTime(e, e.master ? 0.3 + e.master.skill * 0.09 : 0.25, w.rng); const guns = gunsLeft(e) || 2, hands = clamp(0.5 + (e.crew || 1) / Math.max(1, e.crewMax || 1), 0.4, 1);
    const res = resolveBroadside(w, { ...e }, foe, 'round', { range: d, shots: Math.max(1, Math.round(guns / 2 * hands)), rng: w.rng, bearing: b });
    g.showBroadside(v, g.aiVisuals.get(foe.id), res, { type: 'round', ally: true }); if (res.hits) g.ui.toast(res.angle === 'stern' ? `${e.name} rakes her! ${res.damage} damage.` : `${e.name} fires: ${res.hits} hits, ${res.damage} damage.`, 'good', 1800);
    g.replay?.event('fleet', `${e.name} fires: ${res.damage} damage`); if (foe.hull <= 0) g.onEnemyDefeated(foe, false);
  }
  /** Whom the enemy would rather shoot at: the captain, unless a consort lies much nearer. */
  target(foe) {
    const b = this.g.body; let best = null, bd = Math.hypot(b.x - foe.x, b.z - foe.z) * 0.72;
    for (const e of this.line) { const d = Math.hypot(e.x - foe.x, e.z - foe.z); if (d < bd) { bd = d; best = e; } } return best;
  }
  /** A broadside meant for a consort. */
  struck(e, foe, res) {
    const g = this.g, w = g.world, v = this.vis.get(e); g.showBroadside(g.aiVisuals.get(foe.id), v, res, { ally: true });
    if (e.hull > 0) { if (e.hull < e.hullMax * 0.3 && !e.hauledOff) { e.hauledOff = true; g.ui.toast(`${e.name} is badly mauled and hauls out of the line.`, 'bad', 4200); } return; }
    w.fleet = w.fleet.filter((p) => p !== e); this.vis.delete(e); if (v) { v.sinking = true; g.aiVisuals.set(`lost${e.name}${performance.now()}`, v); g.audio.sfx('founder', { pos: v.root.position }); }
    const saved = Math.min(Math.round((e.crew || 0) * 0.6), Math.max(0, w.ship.crewMax - w.ship.crew)); w.ship.crew += saved; w.ship.morale = Math.max(0, w.ship.morale - 5);
    g.ui.toast(`${e.name} is lost.${saved ? ` ${saved} of her people swim to you.` : ''}`, 'bad', 6000); w.log(`${e.name} was sunk in action against ${foe.name}.`, 'navy'); g.replay?.event('sunk', `${e.name} is lost`);
  }
}
