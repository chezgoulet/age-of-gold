import { describe, it, expect } from 'vitest';
import { SeaGuns } from '../src/game/seaguns.js';
import { sailFoe, bears, reloadTime } from '../src/sim/seafight.js';
import { SHIP_BY_ID } from '../src/sim/content.js';
import { hullTick, gunsLeft, applyDamage, repairCost } from '../src/sim/combat.js';
import { crewTick } from '../src/sim/crew.js';
import { battery } from '../src/sim/gunnery.js';
import { SHIP } from '../src/sim/config.js';
import { World } from '../src/sim/world.js';
import { RNG } from '../src/core/rng.js';

/** A whole battle with the game's own guns, shot and captains; the player's part is taken by a plain, steady hand. */
function battle(mine, his, seed) {
  const rng = new RNG(seed), mc = SHIP_BY_ID.get(mine), hc = SHIP_BY_ID.get(his), wind = { dir: rng.next() * 6.28, speed: 15 }, none = () => {}, dt = 1 / 20;
  const w = { rng, modifiers: {}, difficultyData: {}, weather: { windDir: wind.dir, windSpeed: 15 }, events: { emit: none }, ship: { classId: mine, hull: mc.hull, hullMax: mc.hull, crew: Math.round(mc.maxCrew * 0.8), crewMax: mc.maxCrew, sails: 1, hands: [] } };
  const an = rng.next() * 6.28, b = { x: 0, z: 0, y: 0, heading: 0, speed: 4, heel: 0, cls: mc }, me = { ...w.ship, kind: 'nemesis', shipClass: mine, x: 0, z: 0, heading: 0, speed: 4 };
  const e = { alive: true, kind: 'navy', shipClass: his, x: Math.sin(an) * 170, z: Math.cos(an) * 170, heading: rng.next() * 6.28, speed: 4, hull: hc.hull, hullMax: hc.hull, crew: Math.round(hc.maxCrew * 0.75), crewMax: hc.maxCrew, sails: 1, fireTimer: 4 };
  const g = { world: w, body: b, mode: 'battle', shotType: 'round', input: { isDown: () => false, consume: () => false }, ui: { toast: none }, audio: { sfx: none }, naval: { muzzle: none, splash: none, tear: none, strike: none, syncShot: none, showAim: none, shake: 0 }, aiVisuals: new Map(), broadsideTold: none,
    struckBy(_e, r) { w.ship.hull -= r.hull; w.ship.sails = Math.max(0, w.ship.sails - r.sails); w.ship.gunsLost = (w.ship.gunsLost || 0) + r.destroyedGuns; } }, G = new SeaGuns(g);
  for (let t = 0; t < 400; t += dt) {
    b.heel = Math.sin(t * 0.9) * 0.05; Object.assign(me, { hull: w.ship.hull, sails: w.ship.sails }); sailFoe(me, e, dt, { wind, skill: 0.6, rng }); Object.assign(b, { x: me.x, z: me.z, heading: me.heading, speed: me.speed });
    sailFoe(e, { x: b.x, z: b.z, heading: b.heading, speed: b.speed, length: mc.length, guns: mc.maxGuns }, dt, { wind, skill: 0.55, rng });
    G.update(e, dt); hullTick(e, dt); hullTick(w.ship, dt); const d = Math.hypot(e.x - b.x, e.z - b.z), at = battery(b, e);
    if (at.bears && G.load[at.side] <= 0 && d < 150) G.fire(e, { steady: 0.8 });
    e.fireTimer = Math.max(0, e.fireTimer - dt); if (G.runOut(e, d < SHIP.cannonRange * 0.9 && e.fireTimer <= 0 && bears(e, b), dt)) { e.fireTimer = Math.max(1, reloadTime(e, 0.55, rng) - 1.5); G.enemyFire(e, { skill: 0.55, guns: Math.max(1, Math.floor(gunsLeft(e) / 2)) }); }
    G.fly(dt); if (e.hull <= 0 || e.crew <= 0) return { won: true, t, guns: gunsLeft(e) / hc.maxGuns }; if (w.ship.hull <= 0) return { won: false, t }; 
  }
  return { won: false, t: 400 };
}
const many = (a, b, n = 8) => { const R = Array.from({ length: n }, (_, i) => battle(a, b, `s${i}`)); return { won: R.filter((r) => r.won).length / n, t: R.reduce((s, r) => s + r.t, 0) / n, guns: R.filter((r) => r.won).reduce((s, r) => s + r.guns, 0) / Math.max(1, R.filter((r) => r.won).length) }; };

describe('a fight at sea, gun by gun', () => {
  it('is winnable against an equal, whatever the size, and never a long afternoon', { timeout: 60000 }, () => {
    for (const c of ['sloop', 'frigate', 'ship_of_the_line']) { const r = many(c, c); expect(r.won, c).toBeGreaterThan(0.6); expect(r.t, c).toBeGreaterThan(30); expect(r.t, c).toBeLessThan(150); expect(r.guns, c).toBeLessThan(0.95); }
  });
  it('is no place for a frigate beside a ship of the line', { timeout: 60000 }, () => { expect(many('frigate', 'ship_of_the_line').won).toBeLessThan(0.3); });
  it('knocks guns out, and what is knocked out does not fire until it is mended', () => {
    const s = { classId: 'frigate', hull: 950, hullMax: 950, crew: 100, sails: 1 }; for (let i = 0; i < 80; i++) { s.hull = 950; applyDamage(null, s, 100, 'round', { hits: 10, rng: new RNG(`g${i}`) }); }
    expect(gunsLeft(s)).toBe(9); expect(repairCost(s)).toBeGreaterThan(repairCost({ ...s, gunsLost: 0 }) + 200);
    const w = new World({ seed: 4, player: { name: 'x', specialty: 'Navigation', nation: 'England' } }); w.giveStartingShip('frigate'); w.ship.gunsLost = 3; w.ship.food = 50; crewTick(w, 240, {}); expect(w.ship.gunsLost).toBeLessThan(3);
  });
});
describe('ships in company with strangers', () => {
  it('do not sail through one another', () => {
    const w = new World({ seed: 5, player: { name: 'x', specialty: 'Navigation', nation: 'England' } }); w.giveStartingShip('sloop'); w.playerPos = { x: 5000, z: 3000 }; w.ai.peopled = true; w.ai.spawnClock = -1e9; w.politics.wars = [];
    const a = w.ai.spawnShip({ kind: 'merchant', nation: 'England', x: 5400, z: 3200, classId: 'galleon' }), b = w.ai.spawnShip({ kind: 'merchant', nation: 'England', x: 5400, z: 3200, classId: 'galleon' }); b.x = a.x + 1; b.z = a.z;
    for (let i = 0; i < 600; i++) w.ai.keepApart(1 / 30); expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(20);
  });
});
